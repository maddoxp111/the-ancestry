'use strict';
const {sign,same,problem}=require('./security');
const {createHash}=require('node:crypto');
const db=require('./store');
const archive=require('./archive');
const {readSource}=require('./source');
const {readImage,normalizePhoto,dataURL}=require('./fetcher');
const {replaces,filterResult,duplicate}=require('./facts');
const {research}=require('./research');
const MODEL='gpt-6-luna';
const stamp=()=>new Date().toISOString();
const valid=value=>typeof value==='string'&&/^[0-9a-f]{32}$/.test(value);
const leaseMs=270000;
function visibleState(job){
  if(job.mode==='links'&&job.status==='failed'&&/did not return a readable public page|blocked automated access|did not share readable|requires sign-in/i.test(job.error))return 'source';
  return job.status;
}
function publishedView(job){
  const {id,published,...fields}=archive.reviewed(job);
  return fields;
}
const detail=job=>({
  id:job.id,mode:job.mode,status:visibleState(job),sourceKind:job.sourceKind||'',created:job.created,updated:job.updated,
  person:job.result?.person||job.person,url:job.url,context:job.context,error:job.error||'',result:job.status==='published'&&job.result?publishedView(job):job.result,screenCount:job.screens?.length||0,hasText:!!job.sourceText,replaced:!!job.supersededBy
});
function update(j,status,message=''){
  Object.assign(j,{status,updated:stamp(),error:message});
}
function comparable(data,job,id){
  // A refresh may replace legacy registration-only entries. Do not feed those
  // entries back into the biography as if registration were a life event.
  const view={jobs:data.jobs.filter(x=>!replaces(job,x,id))};
  const prior=archive.active(view).filter(x=>x.result.person===id).map(x=>archive.reviewed(x));
  return {view,prior};
}
function check(data,j){
  const id=j.result.person;
  const {view,prior}=comparable(data,j,id);
  // Retain new writing but avoid republishing a photograph that is
  // already in this person's album through a different family member.
  if(j.result.imageDigest&&j.result.photo&&archive.active(view).some(old=>
    old.result.photo&&old.result.imageDigest===j.result.imageDigest&&
    (old.result.person===id||old.result.photo.positions?.some(mark=>mark.person===id))))delete j.result.photo;
  if(j.result.sourceDigest&&prior.some(p=>p.sourceDigest===j.result.sourceDigest))throw duplicate();
  filterResult(j.result,archive.person(id,view),j.mode,prior);
}
function publish(data,j){
  if(!j.result||!j.result.title||!j.result.person)throw problem('This draft has no verified content.');
  if(j.mode==='edit'&&j.base!==archive.fingerprint(data,j.result.person))throw problem('The biography changed. Retry the edit against the latest version.',409);
  check(data,j);
  const latest=archive.active(data).at(-1);
  for(const old of data.jobs){
    if(replaces(j,old,j.result.person)){
      old.supersededBy=j.id;update(old,'undone','Replaced by the corrected profile import.');
    }
  }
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
    const input={mode:job.mode,created:job.created,person:job.person,context:job.context,url:job.url,sourceText:job.sourceText,sourceKind:job.sourceKind};
    if(job.screens?.length){
      input.screens=[];
      for(const id of job.screens){
        const bytes=await db.getImage(id);
        if(!bytes)throw problem('Attach the source screenshots again.');
        input.screens.push(dataURL(bytes));
      }
    }
    if(job.inputPhoto){
      const raw=await db.getImage(job.inputPhoto);
      if(!raw)throw problem('The uploaded photo was unavailable. Submit it again.');
      input.photo=dataURL(raw);
      if(job.inputSize?.year)input.context+='\nThe family dated this photograph to '+job.inputSize.year+'.';
    }
    result=await research({job:input,people:archive.directory().index,person:async id=>{
      const {view,prior}=comparable(state,job,id);
      const profile=await archive.person(id,view);
      return {...profile,prior};
    },apiKey:key,model:MODEL,readSource,readImage});
    if(!archive.directory().profiles.has(result.person)||!result.title||!result.summary||!Array.isArray(result.events))throw problem('There was no supported profile update.');
    review=result.review;
    delete result.review;
    if(result.photo?.data){
      result.imageDigest=createHash('sha256').update(result.photo.data).digest('hex');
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
      update(current,e.duplicate?'duplicate':e.needsSource?'source':'failed',e.publicMessage||'The import could not finish. Check the source or try again.');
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
    }else{
      try{
        if(review){check(data,current);update(current,'review',review)}
        else publish(data,current);
      }catch(e){
        if(!e.duplicate)throw e;
        delete current.result;delete current.outputPhoto;
        update(current,'duplicate',e.publicMessage);
        return null;
      }
    }
    if(!current.result?.photo&&newImage){delete current.outputPhoto;return null}
    return true;
  });
  if(!saved)await removeOld(newImage);
}
module.exports={MODEL,valid,stamp,update,detail,prepare,publish,run,message,isMessage,removeOld};
