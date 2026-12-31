'use strict';
// Family inbox originals stay encrypted and separate from published copies.
// Each part fits in a single request including base64 and the field names.
const {createHash}=require('node:crypto');
const {problem}=require('./security');
const db=require('./store');
const CHUNK=3000000,MAX=8*CHUNK,DAY=86400000;
const types=new Set(['application/pdf','image/jpeg','image/png','image/webp']);
const id=x=>typeof x==='string'&&/^[0-9a-f]{32}$/.test(x);
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const supported=(type,bytes)=>{
  const h=bytes.subarray(0,12).toString('hex');
  return type==='application/pdf'?h.startsWith('255044462d'):
    type==='image/jpeg'?h.startsWith('ffd8ff'):
    type==='image/png'?h.startsWith('89504e470d0a1a0a'):
    type==='image/webp'&&h.startsWith('52494646')&&h.endsWith('57454250');
};
function unpack(encoded,expected){
  if(typeof encoded!=='string'||!encoded.length||encoded.length>4000000||
    (expected&&encoded.length!==4*Math.ceil(expected/3)))throw problem('The file part is the wrong size. Select the file again.');
  const raw=Buffer.from(encoded,'base64');
  if(!raw.length||raw.length>CHUNK||expected&&raw.length!==expected||raw.toString('base64')!==encoded)
    throw problem('This file part is unreadable. Select the file again.');
  return raw;
}
function attachment(value){
  if(!value)return null;
  if(typeof value!=='string'||value.length>4000100)throw problem('Choose a smaller file or refresh to send a large original.');
  const comma=value.indexOf(','),type=value.substring(5,comma-7);
  if(comma<0||!types.has(type)||value.slice(0,comma)!=='data:'+type+';base64')throw problem('Choose a JPEG, PNG, WebP or PDF.');
  const bytes=unpack(value.slice(comma+1));
  if(!supported(type,bytes))throw problem('This attachment could not be recognized. Check its file type.');
  return {type,bytes};
}
function clean(x,n){
  if(x==null)return '';
  if(typeof x!=='string'||x.length>n)throw problem('Check the length of your entry.');
  return x.trim();
}
function fields(q,type){
  const name=clean(q.name,100),person=clean(q.person,240),note=clean(q.note,5000),link=clean(q.link,2000);
  if(!name)throw problem('Please tell the editor who is sending this.');
  if(link){
    let u;
    try{u=new URL(link)}catch{}
    if(!u||u.protocol!=='https:'||u.username||u.password||/[\u0000-\u001f]/.test(link)||
      [...u.searchParams.keys()].some(k=>/^(?:password|cookie|authorization|session|access_token|api_key|token|id_token|refresh_token)$/i.test(k)))
      throw problem('Use a secure https link without passwords or account credentials.');
  }
  const kind=q.kind==='photo'&&type!=='application/pdf'?'photo':'document';
  const label=type?clean(q.filename,255).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\]/g,'').slice(0,180):'';
  return {name,person,note,link,kind,...label&&{filename:label}};
}
// Preserve the old fingerprint so that resending an earlier original is safe.
// Renaming a file doesn't make it a new record. Amended notes stay distinct.
const fingerprint=({name,person,note,link,kind})=>createHash('sha256').update(JSON.stringify([name,person,note,link,kind]));
const busy=()=>problem('The family inbox is busy. Please try later.',429);
const expired=()=>problem('This upload expired. Press retry to start it again.',410);
const capacity=d=>{
  if((d.contributions||[]).length>=750||
    (d.contributions||[]).filter(x=>Date.now()-Date.parse(x.created)<3600000).length>=100)throw busy();
};
const acknowledge=(duplicate=false)=>({ok:true,duplicate});
function accept(d,item){
  const rows=d.contributions??=[];
  if(rows.some(x=>x.digest===item.digest))return false;
  capacity(d);
  rows.unshift(item);return true;
}
async function submit(q){
  const file=attachment(q.file),type=file?.type||'',input=fields(q,type);
  if(!file&&!input.link&&!input.note)throw problem('Add a file, a link or a family note.');
  const digest=fingerprint(input).update(file?.bytes||'').digest('hex');
  const item={...input,id:db.id(),digest,type,size:file?.bytes.length||0,created:new Date().toISOString()};
  if(file){
    // Avoid paying for a second blob on a routine retry.
    const {data}=await db.getState();
    await sweep(data).catch(()=>{});
    if(data.contributions?.some(x=>x.digest===digest))return acknowledge(true);
    capacity(data);
    await db.putImage(item.id,file.bytes);
  }
  let accepted;
  try{accepted=await db.transact(data=>accept(data,item))}
  catch(e){
    // A transient error can occur after a successful conditional write.
    if(file)try{
      const {data}=await db.getState();
      if(!data.contributions?.some(x=>x.id===item.id))await db.eraseImage(item.id);
    }catch{}
    throw e;
  }
  if(!accepted&&file)await db.eraseImage(item.id).catch(()=>{});
  return acknowledge(!accepted);
}
function partLength(t,n){
  if(!Number.isInteger(n)||n<0||n>=t.parts.length)throw problem('Choose a valid file part.');
  return Math.min(CHUNK,t.size-n*CHUNK);
}
const fresh=t=>t&&t.created>Date.now()-DAY;
const active=(data,token)=>data.transfers?.find(t=>t.token===token);
function current(data,token){
  const t=active(data,token);
  if(!fresh(t))throw expired();
  return t;
}
function retire(d,t){
  d.transfers=d.transfers.filter(v=>v.token!==t.token);
  (d.discards??=[]).push({token:t.token,parts:t.parts});
}
// Only unused parts whose reservation has been atomically removed may be
// deleted. A part of an accepted submission never enters this list.
async function cleanParts(list){
  const done=[];
  for(const row of list.slice(0,4)){
    const results=await Promise.allSettled(row.parts.map(k=>db.eraseImage(k)));
    if(results.every(x=>x.status==='fulfilled'))done.push(row.token);
  }
  if(done.length)await db.transact(d=>{
    d.discards=(d.discards||[]).filter(t=>!done.includes(t.token));
    return true;
  });
}
async function sweep(data){
  const old=data.transfers?.some(t=>!fresh(t));
  if(!old&&!data.discards?.length)return;
  const list=old?await db.transact(d=>{
    for(const t of d.transfers||[])if(!fresh(t))retire(d,t);
    return d.discards||[];
  }):data.discards;
  await cleanParts(list);
}
async function begin(q){
  const {type,size,checksum}=q;
  if(!types.has(type)||!Number.isSafeInteger(size)||size<=CHUNK||size>MAX||!hash(checksum))
    throw problem('Choose a JPEG, PNG, WebP or PDF of up to 24 MB.');
  const input=fields(q,type);
  const proof=fingerprint(input).update(JSON.stringify([type,size,checksum])).digest('hex');
  const prior=(await db.getState()).data;
  await sweep(prior).catch(()=>{});
  const t={type,size,checksum,proof,created:Date.now(),token:db.id(),parts:Array.from({length:Math.ceil(size/CHUNK)},()=>db.id())};
  const added=await db.transact(d=>{
    if(d.contributions?.some(v=>v.proof===proof))return false;
    capacity(d);
    if((d.transfers||[]).length>=16||(d.discards||[]).length>=32)throw busy();
    (d.transfers??=[]).push(t);return true;
  });
  return added?{ok:true,upload:t.token,partSize:CHUNK,partCount:t.parts.length}:acknowledge(true);
}
async function part(q){
  const {upload,number}=q;
  const t=current((await db.getState()).data,upload),length=partLength(t,number);
  const raw=unpack(q.data,length),k=t.parts[number];
  if(number===0&&!supported(t.type,raw))throw problem('The beginning of this file does not match its type.');
  // Immutable random keys make simultaneous retries safe. Only accept a
  // preexisting part if it contains the exact same bytes.
  try{await db.putImage(k,raw)}
  catch(e){
    const prior=await db.getImage(k);
    if(!prior)throw e;
    if(!raw.equals(prior))throw problem('This part belongs to a different file. Start a new upload.',409);
  }
  // Cancellation may have raced the write. Published parts stay intact.
  const {data}=await db.getState();
  if(!active(data,upload)&&!data.contributions?.some(r=>r.parts?.includes(k))){
    await db.eraseImage(k).catch(()=>{});throw expired();
  }
  return {ok:true,number};
}
async function finish(q){
  const token=q.upload,{data}=await db.getState();
  if(data.contributions?.some(v=>v.receipt===token))return acknowledge(true);
  const t=current(data,token),input=fields(q,t.type);
  if(fingerprint(input).update(JSON.stringify([t.type,t.size,t.checksum])).digest('hex')!==t.proof)
    throw problem('The details changed. Start this file again.',409);
  const sum=createHash('sha256'),key=fingerprint(input);
  for(let n=0;n<t.parts.length;n+=2){
    const pair=await Promise.all(t.parts.slice(n,n+2).map(k=>db.getImage(k)));
    for(const [j,raw] of pair.entries()){
      if(!raw||raw.length!==partLength(t,n+j))throw problem('An upload part is missing. Retry this file.',409);
      if(n+j===0&&!supported(t.type,raw))throw problem('Could not verify the file type.');
      key.update(raw);sum.update(raw);
    }
  }
  if(sum.digest('hex')!==t.checksum)throw problem('The copy differs from the original. Retry this file.',409);
  const item={...input,id:db.id(),type:t.type,size:t.size,parts:t.parts,receipt:token,proof:t.proof,
    digest:key.digest('hex'),created:new Date().toISOString()};
  const result=await db.transact(d=>{
    if(d.contributions?.some(v=>v.receipt===token))return false;
    const transfer=current(d,token);
    if(!accept(d,item)){retire(d,transfer);return {discard:transfer}}
    d.transfers=d.transfers.filter(v=>v.token!==token);return true;
  });
  if(result?.discard)await cleanParts([result.discard]).catch(()=>{});
  return acknowledge(result!==true);
}
async function cancel(q){
  const t=await db.transact(d=>{
    const value=active(d,q.upload);
    if(!value)return false;
    retire(d,value);return value;
  });
  if(t)await cleanParts([t]).catch(()=>{});
  return {ok:true};
}
async function download(q,res){
  const item=(await db.getState()).data.contributions?.find(x=>x.id===q.id);
  if(!item?.type)throw problem('No attachment was found.',404);
  let k=item.id;
  if(item.parts){
    if(q.number==null)throw problem('Refresh the editor to open this large file.',409);
    partLength(item,q.number);k=item.parts[q.number];
  }else if(q.number!=null)throw problem('This original has only one part.');
  const raw=await db.getImage(k);
  if(!raw||raw.length!==(item.parts?partLength(item,q.number):item.size))throw problem('This attachment is unavailable.',404);
  res.setHeader('Content-Type',item.parts?'application/octet-stream':item.type);
  res.setHeader('Content-Disposition','attachment; filename="family-record.'+(item.parts?'part':item.type.split('/')[1])+'"');
  return res.status(200).end(raw);
}
const actions=new Map([['submit',submit],['begin',begin],['part',part],['finish',finish],['discard',cancel]]);
async function receive(q){
  if(!['submit','begin'].includes(q.action)&&!id(q.upload))throw problem('Invalid upload.');
  return actions.get(q.action)(q);
}
module.exports={canSend:action=>actions.has(action),receive,download};
