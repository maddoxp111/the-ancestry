'use strict';
const {sign,same,problem}=require('./security');
const db=require('./store');
const archive=require('./archive');
const {readSource,readImage,normalizePhoto,dataURL}=require('./fetcher');
const {research}=require('./research');
const MODEL='gpt-6-luna';
const stamp=()=>new Date().toISOString();
const valid=value=>typeof value==='string'&&/^[0-9a-f]{32}$/.test(value);
const leaseMs=270000;
const detail=job=>({
  id:job.id,mode:job.mode,status:job.status,created:job.created,updated:job.updated,
  person:job.result?.person||job.person,url:job.url,context:job.context,error:job.error||'',result:job.result
});
function update(j,status,message=''){
  Object.assign(j,{status,updated:stamp(),error:message});
}
function publish(data,j){
  if(!j.result||!j.result.title||!j.result.person)throw problem('This draft has no verified content.');
  if(j.mode==='edit'&&j.base!==archive.fingerprint(data,j.result.person))throw problem('The biography changed. Retry the edit against the latest version.',409);
  const latest=archive.active(data).at(-1);
  j.published=new Date(Math.max(Date.now(),(latest?Date.parse(latest.published):0)+1)).toISOString();
  data.revision=db.id();update(j,'published');
}
function prepare(j,enabled){
  j.attempt=db.id();
  update(j,enabled?'queued':'waiting');
  return {id:j.id,attempt:j.attempt};
}
const proof=(id,attempt)=>sign('job',id+'|'+attempt);
const message=({id,attempt})=>({id,attempt,proof:proof(id,attempt)});
const isMessage=m=>valid(m?.id)&&valid(m?.attempt)&&same(m.proof,proof(m.id,m.attempt));
function sameJob(d,m){return d.jobs.find(x=>x.id===m.id&&x.attempt===m.attempt)}
async function removeOld(name){if(name)await db.eraseImage(name).catch(()=>{})}
async function run(m){
  if(!isMessage(m))return;
  const key=await db.getKey();
  const claim=db.id();
  const state=await db.transact(data=>{
    const job=sameJob(data,m);
    if(!job||!['queued','working'].includes(job.status))return false;
    if(!key){update(job,'waiting');return null}
    if(job.status==='working'&&Date.now()-Date.parse(job.updated)<leaseMs)throw problem('A worker already has this story.',409);
    if((job.tries||0)>=3){update(job,'failed','Processing did not finish. Check the source and retry.');return null}
    job.tries=(job.tries||0)+1;
    job.claim=claim;
    update(job,'working');
    return data;
  });
  if(!state)return;
  const job=sameJob(state,m);
  const isOwner=j=>j&&j.claim===claim&&j.status==='working';
  let result,newImage,review;
  try{
    const input={mode:job.mode,created:job.created,person:job.person,context:job.context,url:job.url};
    if(job.inputPhoto){
      const raw=await db.getImage(job.inputPhoto);
      if(!raw)throw problem('The uploaded photo was unavailable. Submit it again.');
      input.photo=dataURL(raw);
    }
    result=await research({job:input,people:archive.directory().index,person:id=>archive.person(id,state),apiKey:key,model:MODEL,readSource,readImage});
    if(!archive.directory().profiles.has(result.person)||!result.title||!result.summary||!Array.isArray(result.events))throw problem('There was no supported profile update.');
    review=result.review;
    delete result.review;
    if(result.photo?.data){
      if(job.inputPhoto){
        result.photo={caption:result.photo.caption,...job.inputSize};
      }else{
        try{
          const {bytes,width,height}=await normalizePhoto(Buffer.from(result.photo.data.split(',')[1],'base64'));
          const name=db.id();
          await db.putImage(name,bytes);
          newImage=name;
          result.photo={caption:result.photo.caption,width,height};
        }catch{delete result.photo}
      }
    }else delete result.photo;
  }catch(e){
    await db.transact(data=>{
      const current=sameJob(data,m);
      if(!isOwner(current))return false;
      update(current,'failed',e.publicMessage||'The import could not finish. Check the source or try again.');
    });
    return;
  }
  const saved=await db.transact(data=>{
    const current=sameJob(data,m);
    if(!isOwner(current))return false;
    current.result=result;
    current.outputPhoto=newImage;
    current.base=archive.fingerprint(state,result.person);
    if(current.mode==='edit'&&current.base!==archive.fingerprint(data,result.person)){
      update(current,'failed','The profile changed while the edit was running. Retry with its current text.');
    }else if(review)update(current,'review',review);
    else publish(data,current);
    return true;
  });
  if(!saved)await removeOld(newImage);
}
module.exports={MODEL,valid,stamp,update,detail,prepare,publish,run,message,isMessage,removeOld};
