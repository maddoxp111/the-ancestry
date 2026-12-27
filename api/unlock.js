'use strict';
const {credential,setSession,guard,logout,route,problem}=require('../lib/security');
module.exports=route(async(req,res)=>{
  const {action,code}=req.body;
  if(action==='logout'){logout(res);return res.status(200).json({ok:true})}
  const key=process.env.ARCHIVE_KEY;
  if(!key)throw problem('The archive is unavailable.',503);
  if(action==='resume')guard(req,res,'family');
  else{
    credential(req,'family',code);
    setSession(res,'family');
  }
  res.status(200).json({key});
});
