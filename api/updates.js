'use strict';
const sheets=require('../lib/sheets');
const {guard,route,problem}=require('../lib/security');
const {getState,getImage}=require('../lib/store');
const {posts}=require('../lib/archive');
module.exports=route(async(req,res)=>{
  const query=new URL(req.url,'https://archive.invalid').searchParams;
  const preview=query.get('preview')==='1';
  guard(req,res,preview?'admin':'family');
  const {data}=await getState();
  if(query.has('scan')){
    const id=query.get('scan');
    if(!sheets.validId(id)||!sheets.visible(data).has(id))throw problem('Scan not available.',404);
    const bytes=await getImage(id);
    if(!bytes)throw problem('Scan not available.',404);
    res.setHeader('Content-Type','image/jpeg');
    res.setHeader('Content-Disposition','inline; filename="archive-page.jpg"');
    return res.status(200).end(bytes);
  }
  const id=query.get('photo');
  if(id!==null){
    const j=data.jobs.find(r=>r.id===id);
    const name=j?.outputPhoto||j?.inputPhoto;
    if(!name||(!preview&&(j.status!=='published'||!j.result?.photo)))throw problem('Photo not available.',404);
    const bytes=await getImage(name);
    if(!bytes)throw problem('Photo not available.',404);
    res.setHeader('Content-Type','image/jpeg');
    return res.status(200).end(bytes);
  }
  if(query.get('revision')==='1')return res.status(200).json({revision:data.revision});
  return res.status(200).json({revision:data.revision,posts:sheets.withSheets(data,posts(data))});
},'GET');
