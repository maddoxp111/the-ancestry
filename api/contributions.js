'use strict';
const sheets=require('../lib/sheets');
// Private family inbox. Submissions are separate from AI jobs and public posts.
const {guard,route,problem}=require('../lib/security');
const db=require('../lib/store');
const drop=require('../lib/drop');
module.exports=route(async(req,res)=>{
  const q=req.body,action=q.action;
  const family=drop.canSend(action);
  guard(req,res,family?'family':'admin');
  if(family)return res.status(200).json(await drop.receive(q));
  if(action==='list'){
    const {data}=await db.getState();
    return res.status(200).json(sheets.inbox(data));
  }
  if(typeof q.id!=='string'||!/^[a-f0-9]{32}$/.test(q.id||''))throw problem('Choose an item.');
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
  return drop.download(q,res);
});
