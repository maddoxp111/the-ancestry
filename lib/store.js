'use strict';
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const {setTimeout:pause}=require('node:timers/promises');
const {key,problem}=require('./security');
const blob=require('@vercel/blob');
const path=name=>'journal-v1/'+name+'.bin';
// Compressed responses can carry weak HTTP validators even though private
// writes require the strong storage ETag. Ask for the original bytes.
const privateRead={access:'private',useCache:false,headers:{'Accept-Encoding':'identity'}};
const privateWrite={access:'private',addRandomSuffix:false,contentType:'application/octet-stream'};
const available=()=>!!(process.env.BLOB_READ_WRITE_TOKEN||process.env.BLOB_STORE_ID);
const id=()=>randomBytes(16).toString('hex');
function seal(name,raw){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key('data/'+name),iv);
  const out=Buffer.concat([cipher.update(raw),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),out]);
}
function open(name,raw){
  const cipher=createDecipheriv('aes-256-gcm',key('data/'+name),raw.subarray(0,12));
  cipher.setAuthTag(raw.subarray(12,28));
  return Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()]);
}
async function read(name,attempt=0){
  if(!available())throw problem('The private family store is not connected.',503);
  let r;
  try{r=await blob.get(path(name),privateRead)}
  catch(e){if(e instanceof blob.BlobNotFoundError)return null;throw e}
  if(!r)return null;
  if(r.statusCode!==200||!r.stream)throw problem('The private store could not be read.',503);
  const raw=Buffer.from(await new Response(r.stream).arrayBuffer());
  let etag=r.blob.etag;
  if(!name.startsWith('photos/')&&(!etag||etag.startsWith('W/'))){
    // Some intermediaries still re-encode data. Never pair old bytes with a
    // newer ETag. A mismatched version must restart the entire read.
    const meta=await blob.head(path(name));
    if(!meta.etag||meta.etag.startsWith('W/')||etag!=='W/'+meta.etag||meta.size!==raw.length){
      if(attempt<2)return read(name,attempt+1);
      throw problem('This entry changed while opening it. Try again.',503);
    }
    etag=meta.etag;
  }
  return {content:open(name,raw),etag};
}
async function save(name,bytes,etag){
  await blob.put(path(name),seal(name,bytes),{...privateWrite,...(etag?{ifMatch:etag,allowOverwrite:true}:{allowOverwrite:false})});
}
async function getState(){
  const row=await read('activity');
  return row?{data:JSON.parse(gunzipSync(row.content)),etag:row.etag}:{data:{revision:'initial',jobs:[]}};
}
// Conditional writes keep a concurrent worker, correction or undo from being lost.
// Transforms are synchronous and side-effect free, so a conflicting write can be replayed.
async function transact(fn){
  for(let n=0;n<10;n++){
    const {data,etag}=await getState();
    const answer=fn(data);
    if(answer===false)return false;
    try{
      await save('activity',gzipSync(JSON.stringify(data)),etag);
      return answer;
    }catch(err){
      if(!(err instanceof blob.BlobPreconditionFailedError||err instanceof blob.BlobServiceRateLimited||/already exists|precondition|too many requests/i.test(err.message)))throw err;
      await pause(Math.min(2500,220*2**n)+Math.random()*370);
    }
  }
  throw problem('Other stories are being saved. Try again in a moment.',503);
}
async function getKey(){
  if(process.env.OPENAI_API_KEY)return process.env.OPENAI_API_KEY;
  const v=await read('access');
  return v?v.content.toString():'';
}
async function setKey(value){
  if(process.env.OPENAI_API_KEY)throw problem('The deployment manages this key. Update it in Vercel settings.');
  if(value){
    const row=await read('access');
    await save('access',Buffer.from(value),row?.etag);
  }else await blob.del(path('access'));
}
const getImage=async name=>(await read('photos/'+name))?.content;
const putImage=(name,bytes)=>save('photos/'+name,bytes);
const eraseImage=name=>blob.del(path('photos/'+name));
module.exports={getState,transact,available,id,getKey,setKey,getImage,putImage,eraseImage};
