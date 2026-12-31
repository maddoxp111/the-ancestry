'use strict';
// Only an editor-approved image tied to a currently published edition of an
// AI post is visible to family readers. Originals and sender details stay separate.
const {createHash}=require('node:crypto');
const {problem}=require('./security');
const archive=require('./archive');
const db=require('./store');
const validId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const fail=()=>problem('This version of the story is no longer published. Refresh the inbox and choose another.',409);
function published(data){
  return new Map(archive.active(data).map(j=>{
    const r=archive.reviewed(j);
    return [j.id,{id:j.id,person:r.person,title:r.title,published:j.published}];
  }));
}
const available=(q,posts)=>{
  const post=posts.get(q.job);
  return post&&post.published===q.published&&post.person===q.person;
};
function visible(data){
  const result=new Map();
  if(!data.contributions?.some(c=>c.sheets?.length))return result;
  const posts=published(data);
  for(const c of data.contributions)for(const s of c.sheets||[]){
    if(!available(s,posts))continue;
    const {id,width,height,page,marks}=s;
    result.set(id,{id,width,height,page,marks,job:s.job});
  }
  return result;
}
function withSheets(data,posts){
  const byId=new Map(posts.map(p=>[p.id,p]));
  for(const {job,...sheet} of visible(data).values()){
    const p=byId.get(job);
    if(p)(p.scans??=[]).push(sheet);
  }
  return posts;
}
function inbox(data){
  const posts=published(data);
  return {
    items:(data.contributions||[]).map(({name,person,note,link,filename,kind,type,size,id,created,reviewed,parts,sheets=[]})=>({
      name,person,note,link,filename,kind,type,size,id,created,reviewed,...parts&&{partCount:parts.length},
      sheets:sheets.map(({id,page,job,person,published})=>({id,page,job,person,active:!!available({job,person,published},posts)}))})),
    stories:Array.from(posts.values()).reverse()
  };
}
function checkMarks(marks){
  if(!Array.isArray(marks)||marks.length>12)throw problem('Mark up to twelve names per page.');
  return marks.map(row=>{
    if(!row||typeof row.person!=='string'||!archive.directory().profiles.has(row.person))throw problem('Choose a relative from the list.');
    const b=row.box;
    if(!Array.isArray(b)||b.length!==4||!b.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||b[2]<.003||b[3]<.003||
      b[0]+b[2]>1.000001||b[1]+b[3]>1.000001)throw problem('Mark an area within this page.');
    return {person:row.person,box:b};
  });
}
async function copy(raw){
  if(typeof raw!=='string'||raw.length>3900000||!/^data:image\/jpeg;base64,/.test(raw))throw problem('Open the page again to create a JPEG preview.');
  const bytes=Buffer.from(raw.slice(23),'base64');
  if(bytes.length>2900000||bytes.length<120||!bytes.subarray(0,3).equals(Buffer.from([255,216,255])))throw problem('The page is too large or unreadable.');
  // Flatten to one image and remove any file metadata. Never forward the uploaded bytes.
  const sharp=require('sharp');
  try{
    const pic=sharp(bytes,{limitInputPixels:12500000,failOn:'warning',pages:1});
    const meta=await pic.metadata();
    if(meta.format!=='jpeg'||!meta.width||!meta.height||Math.max(meta.width,meta.height)>3650)throw Error();
    const {data,info}=await pic.rotate().resize(3000,3000,{fit:'inside',withoutEnlargement:true})
      .jpeg({quality:90,chromaSubsampling:'4:4:4'}).toBuffer({resolveWithObject:true});
    if(data.length>4080000)throw Error();
    return {data,width:info.width,height:info.height};
  }catch{throw problem('Could not make a clean copy of this page. Try a smaller scan.');}
}
function findItem(data,id){
  const item=data.contributions?.find(x=>x.id===id);
  if(!item?.type||item.kind!=='document')throw problem('Choose a document in the family inbox.',404);
  return item;
}
async function attach(q){
  if(q.confirmed!==true||!validId(q.job)||!Number.isInteger(q.page)||q.page<1||q.page>2000)throw problem('Check this page and its story before sharing.');
  const marks=checkMarks(q.marks||[]);
  const {data:initial}=await db.getState(),item=findItem(initial,q.id);
  if(item.type!=='application/pdf'&&q.page!==1)throw problem('A photograph only has one page.');
  if(!available(q,published(initial)))throw fail();
  const {data,width,height}=await copy(q.image);
  const hash=createHash('sha256').update(data).digest('hex');
  const record={id:db.id(),width,height,marks,hash,job:q.job,person:q.person,published:q.published,page:q.page};
  await db.putImage(record.id,data);
  let state;
  try{
    state=await db.transact(book=>{
      const entry=findItem(book,q.id),stories=published(book);
      if(!available(q,stories))throw fail();
      if(entry.sheets?.some(s=>s.page===q.page)||book.contributions.some(c=>c.sheets?.some(s=>s.hash===hash)))return false;
      if((entry.sheets?.length||0)>=40)throw problem('This file already has forty pages in the archive.');
      (entry.sheets??=[]).push(record);
      entry.sheets.sort((a,b)=>a.page-b.page);
      entry.reviewed=true;
      book.revision=db.id();
      return true;
    });
  }catch(err){
    // An interrupted Blob write may have committed. Never delete a referenced copy.
    try{const current=await db.getState();if(!current.data.contributions?.some(x=>x.sheets?.some(s=>s.id===record.id)))await db.eraseImage(record.id);}catch{}
    throw err;
  }
  if(!state)await db.eraseImage(record.id);
  return {ok:true,duplicate:!state};
}
async function remove(q){
  if(!validId(q.sheet))throw problem('Choose a published page.');
  const id=await db.transact(data=>{
    const c=findItem(data,q.id);
    const n=c.sheets?.findIndex(s=>s.id===q.sheet);
    if(!(n>=0))throw problem('This page has already been removed.',404);
    c.sheets.splice(n,1);
    data.revision=db.id();
    return q.sheet;
  });
  await db.eraseImage(id);
  return {ok:true};
}
module.exports={inbox,attach,remove,visible,withSheets,validId};
