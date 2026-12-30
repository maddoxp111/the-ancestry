'use strict';
const sheets=require('../lib/sheets');
// Private family inbox. Submissions are separate from AI jobs and public posts.
const {guard,route,problem}=require('../lib/security');
const db=require('../lib/store');
const {createHash}=require('node:crypto');
const clean=(x,n)=>{
  if(x==null)return '';
  if(typeof x!=='string'||x.length>n)throw problem('Check the length of your entry.');
  return x.trim();
};
function attachment(raw){
  if(!raw)return null;
  const match=typeof raw==='string'&&raw.length<=4000100&&raw.match(/^data:(application\/pdf|image\/jpeg|image\/png|image\/webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if(!match)throw problem('Choose a JPEG, PNG, WebP or PDF under 3 MB.');
  const [,type,data]=match,bytes=Buffer.from(data,'base64');
  const header=bytes.subarray(0,12).toString('hex');
  const ok=type==='application/pdf'?header.startsWith('255044462d'):
    type==='image/jpeg'?header.startsWith('ffd8ff'):
    type==='image/png'?header.startsWith('89504e470d0a1a0a'):
    header.startsWith('52494646')&&header.endsWith('57454250');
  if(!ok||bytes.length>3000000||bytes.toString('base64')!==data)throw problem('This attachment is too large or could not be recognized.');
  return {type,bytes};
}
module.exports=route(async(req,res)=>{
  const q=req.body,action=q.action;
  guard(req,res,action==='submit'?'family':'admin');
  if(action==='submit'){
    const name=clean(q.name,100),person=clean(q.person,240),note=clean(q.note,5000),link=clean(q.link,2000);
    if(!name)throw problem('Please tell the editor who is sending this.');
    if(link){
      let u;
      try{u=new URL(link)}catch{}
      if(!u||u.protocol!=='https:'||u.username||u.password||[...u.searchParams.keys()].some(k=>/^(password|cookie|authorization|session|access_token|api_key)$/i.test(k)))throw problem('Use a secure https link without passwords or account credentials.');
    }
    const file=attachment(q.file);
    if(!file&&!link&&!note)throw problem('Add a file, a link or a family note.');
    const kind=q.kind==='photo'&&file?.type!=='application/pdf'?'photo':'document';
    const digest=createHash('sha256').update(JSON.stringify([name,person,note,link,kind])).update(file?.bytes||'').digest('hex');
    const item={id:db.id(),name,person,note,link,kind,digest,type:file?.type||'',size:file?.bytes.length||0,created:new Date().toISOString()};
    if(file)await db.putImage(item.id,file.bytes);
    const accepted=await db.transact(data=>{
      const all=data.contributions??=[];
      if(all.some(x=>x.digest===digest))return false;
      if(all.length>=750||all.filter(x=>Date.now()-Date.parse(x.created)<3600000).length>=100)
        return 'busy';
      all.unshift(item);return true;
    });
    if(accepted!==true&&file)await db.eraseImage(item.id);
    if(accepted==='busy')throw problem('The family inbox is busy. Please try later.',429);
    return res.status(200).json({ok:true,duplicate:accepted===false});
  }
  if(action==='list'){
    const {data}=await db.getState();
    return res.status(200).json(sheets.inbox(data));
  }
  if(!/^[a-f0-9]{32}$/.test(q.id||''))throw problem('Choose an item.');
  if(action==='sharePage')return res.status(200).json(await sheets.attach(q));
  if(action==='removePage')return res.status(200).json(await sheets.remove(q));
  if(action==='review'){
    await db.transact(data=>{
      const item=data.contributions?.find(x=>x.id===q.id);
      if(!item)throw problem('This contribution is unavailable.',404);
      item.reviewed=q.reviewed===true;
    });
    return res.status(200).json({ok:true});
  }
  if(action!=='get')throw problem('Unknown action.');
  const {data}=await db.getState();
  const item=data.contributions?.find(x=>x.id===q.id);
  if(!item?.type)throw problem('No attachment was found.',404);
  const raw=await db.getImage(item.id);
  if(!raw)throw problem('This attachment is unavailable.',404);
  res.setHeader('Content-Type',item.type);
  res.setHeader('Content-Disposition','attachment; filename="family-record.'+item.type.split('/')[1]+'"');
  return res.status(200).end(raw);
});
