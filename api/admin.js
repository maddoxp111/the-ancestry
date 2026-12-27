'use strict';
const {route,credential,setSession,logout,guard,sign,problem}=require('../lib/security');
const archive=require('../lib/archive');
const db=require('../lib/store');
const {safeURL,normalizePhoto,readSource}=require('../lib/fetcher');
const {verifyKey}=require('../lib/research');
const {MODEL,stamp,detail,prepare,update,removeOld,publish,valid}=require('../lib/work');
const {dispatch,queue,topic}=require('../lib/dispatch');
const clean=v=>typeof v==='string'?v.trim():'';
function pick(value,optional=false){
  const ref=clean(value);
  if(optional&&!ref)return '';
  if(!archive.directory().profiles.has(ref))throw problem('Choose a person in the archive.');
  return ref;
}
const enabled=async()=>!!await db.getKey();
async function submission(input){
  const {mode}=input;
  if(!['links','note','edit','photo'].includes(mode))throw problem('Select the kind of update to make.');
  const person=pick(input.person,mode==='links'),context=clean(input.context);
  if(context.length>8000||(!context&&mode!=='links'))throw problem('Provide up to 8,000 characters of context.');
  if(/\bsk-[\w-]{18,}|\bpassword\s*[:=]|\bapi[_ -]?key\s*[:=]/i.test(context))throw problem('Remove passwords and API keys from the note.');
  let urls=[''];
  if(mode==='links'){
    if(!Array.isArray(input.links)||!input.links.length||input.links.length>30)throw problem('Paste 1 to 30 public links.');
    urls=[...new Set(input.links.map(s=>safeURL(clean(s)).href))];
  }
  const ready=await enabled();
  const jobs=urls.map(url=>({id:db.id(),created:stamp(),mode,url,context,person}));
  let photo;
  if(mode==='photo'){
    if(typeof input.photo!=='string'||input.photo.length>3000000||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(input.photo))throw problem('Choose a smaller JPEG photograph.');
    const {bytes,width,height}=await normalizePhoto(Buffer.from(input.photo.split(',')[1],'base64'));
    photo=db.id();await db.putImage(photo,bytes);
    jobs[0].inputPhoto=photo;jobs[0].inputSize={width,height};
  }
  let accepted;
  try{
    accepted=await db.transact(data=>{
      const pending=jobs.filter(j=>!data.jobs.some(old=>{
        if(['failed','undone'].includes(old.status)||old.mode!==j.mode||old.person!==person)return false;
        return j.url?old.url===j.url:mode!=='photo'&&old.context===context;
      }));
      if(!pending.length)throw problem('That update already exists. Open Activity to review it or retry it.',409);
      const tasks=pending.map(job=>prepare(job,ready));
      data.jobs.push(...pending);
      return tasks;
    });
  }catch(error){
    if(photo&&error.status===409)await removeOld(photo);
    throw error;
  }
  if(ready)await dispatch(accepted);
  return {ok:true,ids:accepted.map(t=>t.id)};
}
async function releaseWaiting(){
  const tasks=await db.transact(data=>{
    const jobs=data.jobs.filter(j=>j.status==='waiting');
    return jobs.length?jobs.map(j=>prepare(j,true)):false;
  });
  if(tasks)await dispatch(tasks);
}
async function change(input){
  const {id,action}=input;
  if(!valid(id))throw problem('Invalid update.');
  const ready=action==='retry'&&await enabled();
  const out=await db.transact(data=>{
    const j=data.jobs.find(j=>j.id===id);
    if(!j)throw problem('That update has already been removed.',404);
    if(action==='publish'){
      if(j.status!=='review')throw problem('This item is no longer waiting for review.',409);
      publish(data,j);
    }else if(action==='undo'){
      if(j.status!=='published')throw problem('This update is no longer published.',409);
      if(archive.active(data).some(x=>x.mode==='edit'&&x.result.person===j.result.person&&x.published>j.published))throw problem('Undo the more recent biography edit first. It includes this update.',409);
      update(j,'undone');data.revision=db.id();
    }else if(action==='retry'){
      if(!['waiting','failed','review','undone'].includes(j.status))throw problem('This update is already running or published.',409);
      if(input.person!==undefined)j.person=pick(input.person,j.mode==='links');
      const old=j.outputPhoto;
      delete j.outputPhoto;delete j.result;delete j.published;delete j.claim;
      j.tries=0;
      const task=prepare(j,ready);
      return {erase:[old],tasks:ready?[task]:[]};
    }else if(action==='remove'){
      if(j.status==='published')throw problem('Undo the published update before deleting it.',409);
      data.jobs=data.jobs.filter(x=>x.id!==id);
      return {erase:[j.outputPhoto,j.inputPhoto]};
    }else throw problem('Unknown action.');
    return {};
  });
  if(out.erase)await Promise.all(out.erase.map(removeOld));
  if(out.tasks)await dispatch(out.tasks);
}
async function status(full){
  const response={model:MODEL,storage:db.available(),jobs:[],configured:false};
  if(full)response.people=archive.directory().index;
  if(!response.storage)return response;
  let [{data},ready]=await Promise.all([db.getState(),enabled()]);
  const stalled=j=>(['working','queued'].includes(j.status)&&Date.now()-Date.parse(j.updated)>600000);
  if(data.jobs.some(stalled)){
    const next=await db.transact(dbState=>{
      let any=false;
      for(const job of dbState.jobs.filter(stalled)){
        update(job,'failed','The background process stopped before saving. Retry this update.');any=true;
      }
      return any&&dbState;
    });
    if(next)data=next;
  }
  response.configured=ready;
  response.jobs=data.jobs.slice().reverse().map(detail);
  return response;
}
module.exports=route(async(req,res)=>{
  const item=req.body,action=item.action;
  const ok=(value={ok:true})=>res.status(200).json(value);
  if(action==='login'){
    credential(req,'admin',item.password);
    setSession(res,'admin');setSession(res,'family');return ok();
  }
  if(action==='logout'){logout(res);return ok()}
  guard(req,res,'admin');
  if(action==='status'||action==='jobs')return ok(await status(action==='status'));
  if(action==='person')return ok({bio:archive.person(pick(item.person),(await db.getState()).data).bio});
  if(action==='inspect'){
    const page=await readSource(safeURL(clean(item.url)).href);
    const words=page.text.trim().split(/\s+/).filter(Boolean).length;
    return ok({title:page.title,words,images:page.images.length,excerpt:page.text.slice(0,700)});
  }
  if(action==='submit')return ok(await submission(item));
  if(action==='configure'){
    const key=clean(item.key);
    if(!/^sk-[A-Za-z0-9_.-]{15,508}$/.test(key))throw problem('Enter a valid OpenAI API key.');
    await verifyKey(key,MODEL);
    await db.setKey(key);
    await releaseWaiting();
    return ok();
  }
  if(action==='forgetKey'){await db.setKey('');return ok()}
  // Self-test the private store and queue transport without sending content to the model.
  if(action==='testQueue'){
    const nonce=db.id();
    await db.transact(data=>{data.probe={nonce,ok:false}});
    await queue.send(topic,{nonce,probe:sign('probe',nonce)},{retentionSeconds:600});
    return ok();
  }
  if(action==='queueStatus')return ok({ok:(await db.getState()).data.probe?.ok===true});
  await change(item);
  return ok();
});
