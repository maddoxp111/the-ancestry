'use strict';
const {route,credential,setSession,logout,guard,sign,problem}=require('../lib/security');
const archive=require('../lib/archive');
const db=require('../lib/store');
const {normalizePhoto}=require('../lib/fetcher');
const {readDocument}=require('../lib/documents');
const {cleanedURL,groupLinks,readSource}=require('../lib/source');
const {urlKey,fold}=require('../lib/facts');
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
// Validate only explicit editor labels. The AI never selects people, dates
// or coordinates for the shared photo index.
function placement(input){
  const year=clean(input.photoYear);
  if(year&&(!/^[1-9][0-9]{3}$/.test(year)||Number(year)>new Date().getUTCFullYear()))
    throw problem('Enter a valid year for the photo.');
  const raw=input.positions??[],seen=new Set();
  if(!Array.isArray(raw)||raw.length>archive.directory().profiles.size)throw problem('Check the photo labels.');
  const positions=raw.map(item=>{
    const person=pick(item?.person),box=item?.box;
    if(seen.has(person)||!Array.isArray(box)||box.length!==4||
       !box.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
       !box[2]||!box[3]||box[0]+box[2]>1.000001||box[1]+box[3]>1.000001)
      throw problem('Check the selected people and their positions in the photo.');
    seen.add(person);
    return {person,box};
  });
  return {...(year?{year}:{}),...(positions.length?{positions}:{})};
}
async function submission(input){
  const {mode}=input;
  if(!['links','note','edit','photo'].includes(mode))throw problem('Select the kind of update to make.');
  const person=pick(input.person,mode==='links'),context=clean(input.context);
  if(context.length>8000||(!context&&mode!=='links'))throw problem('Provide up to 8,000 characters of context.');
  if(/\bsk-[\w-]{18,}|\bpassword\s*[:=]|\bapi[_ -]?key\s*[:=]/i.test(context))throw problem('Remove passwords and API keys from the note.');
  let urls=[''];
  const sourceText=clean(input.sourceText);
  const screenshots=input.screenshots??[];
  if(!Array.isArray(screenshots)||screenshots.length>4||screenshots.some(img=>typeof img!=='string'||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(img))||
    screenshots.reduce((sum,i)=>sum+i.length,0)>3500000)throw problem('Attach up to four smaller screenshots.');
  const supplied=!!(sourceText||screenshots.length);
  const sourceKind=supplied&&['document','clip'].includes(input.sourceKind)?input.sourceKind:'';
  const resume=clean(input.resume);
  if(resume&&(!valid(resume)||!supplied))throw problem('Reopen this import and include its source.');
  if(sourceText.length>48000||/\bsk-[\w-]{16,}|\b(?:api[_ -]?key|password|authorization)\s*[:=]/i.test(sourceText))throw problem('Use up to 48,000 characters and remove any credentials from your source.');
  if(supplied&&(mode!=='links'||!person||input.links?.length>1))throw problem('Choose a person and use at most one link with a supplied source.');
  if(mode==='links'){
    if(!Array.isArray(input.links)||(!input.links.length&&!supplied)||input.links.length>30)throw problem('Include source material or up to 30 public links.');
    if(input.links.length)urls=groupLinks(input.links.map(clean));
  }
  const ready=await enabled();
  const jobs=urls.map(url=>({id:db.id(),created:stamp(),mode,url,context,person}));
  let photo;
  if(mode==='photo'){
    if(typeof input.photo!=='string'||input.photo.length>3000000||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(input.photo))throw problem('Choose a smaller JPEG photograph.');
    const labels=placement(input);
    const {bytes,width,height}=await normalizePhoto(Buffer.from(input.photo.split(',')[1],'base64'));
    photo=db.id();await db.putImage(photo,bytes);
    jobs[0].inputPhoto=photo;jobs[0].inputSize={width,height,...labels};
  }
  const screens=[];
  let accepted;
  try{
    if(supplied){
      for(const raw of screenshots){
        const {bytes}=await normalizePhoto(Buffer.from(raw.split(',')[1],'base64'));
        const id=db.id();await db.putImage(id,bytes);screens.push(id);
      }
      Object.assign(jobs[0],{sourceText,screens,sourceKind});
    }
    accepted=await db.transact(data=>{
      const pending=jobs.filter(j=>!data.jobs.some(old=>{
        if(['failed','source','undone','duplicate'].includes(old.status)||old.mode!==j.mode)return false;
        if(mode==='links'&&!j.url)return !old.url&&old.person===person&&sourceText&&!screens.length&&fold(old.sourceText)===fold(sourceText);
        if(j.url){
          if(old.status==='published'||urlKey(old.url)!==urlKey(j.url))return false;
          if(person&&old.person&&person!==old.person)return false;
          if(old.status==='review'&&supplied)return false;
          return true;
        }
        if(old.person!==person||mode==='photo')return false;
        return mode==='edit'?old.status!=='published'&&old.context===context:fold(old.context)===fold(context);
      }));
      if(!pending.length)throw problem('That update already exists. Open Activity to review it or retry it.',409);
      if(resume){
        // Reuse the blocked row, and check its owner and source again inside
        // the transaction. Do not replace a newly completed or reviewed job.
        const i=data.jobs.findIndex(j=>j.id===resume),prior=data.jobs[i];
        if(!prior||prior.mode!=='links'||!prior.url||!['source','failed'].includes(prior.status)||
           prior.sourceText||prior.screens?.length||prior.result||prior.outputPhoto||
           (prior.person&&prior.person!==person)||urlKey(prior.url)!==urlKey(pending[0].url))
          throw problem('That import changed. Reopen it from Activity before adding a source.',409);
        data.jobs.splice(i,1);
        pending[0].id=prior.id;
      }
      const tasks=pending.map(job=>prepare(job,ready));
      data.jobs.push(...pending);
      return tasks;
    });
  }catch(error){
    await Promise.all([photo,...screens].filter(Boolean).map(removeOld));
    throw error;
  }
  if(ready)await dispatch(accepted);
  return {ok:true,ids:accepted.map(t=>t.id),combined:mode==='links'?Math.max(0,input.links.length-accepted.length):0};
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
      const delayed=j.status==='queued'&&Date.now()-Date.parse(j.updated)>180000;
      if(!delayed&&!['waiting','failed','source','review','undone'].includes(j.status))throw problem('This update is already running or published.',409);
      if(input.person!==undefined)j.person=pick(input.person,j.mode==='links');
      if(j.mode==='links'&&data.jobs.some(x=>x!==j&&x.mode==='links'&&['waiting','working','queued'].includes(x.status)&&urlKey(x.url)===urlKey(j.url)&&(!x.person||!j.person||x.person===j.person)))throw problem('This source is already being processed.',409);
      const old=j.outputPhoto;
      delete j.outputPhoto;delete j.result;delete j.published;delete j.claim;
      j.tries=0;
      const task=prepare(j,ready);
      return {erase:[old],tasks:ready?[task]:[]};
    }else if(action==='remove'){
      if(j.status==='published')throw problem('Undo the published update before deleting it.',409);
      data.jobs=data.jobs.filter(x=>x.id!==id);
      return {erase:[j.outputPhoto,j.inputPhoto,...(j.screens||[])]};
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
  if(action==='document'){
    // Extract only. Nothing is retained, searched or sent to the model here.
    const {text,pages,truncated}=await readDocument({type:item.type,data:item.data});
    return ok({text,pages,truncated:!!truncated});
  }
  if(action==='inspect'){
    const page=await readSource(cleanedURL(clean(item.url)));
    const words=page.text.trim().split(/\s+/).filter(Boolean).length;
    return ok({title:page.title,words,images:page.images.length,excerpt:page.text.slice(0,1100),
      pages:page.scanned||[...new Set([page.url,...(page.related||[]).map(p=>p.url)])].filter(Boolean).length,
      highlights:(page.highlights||[]).map(h=>h.title).slice(0,12)});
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
