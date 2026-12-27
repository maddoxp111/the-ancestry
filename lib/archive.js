'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createDecipheriv}=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const {problem}=require('./security');
const edition=require('../public/edition');
let catalog;
function unseal(encoded){
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from(process.env.ARCHIVE_KEY,'base64'),encoded.subarray(0,12));
  decipher.setAuthTag(encoded.subarray(-16));
  return Buffer.concat([decipher.update(encoded.subarray(12,-16)),decipher.final()]);
}
function directory(){
  if(catalog)return catalog;
  // Keep paths literal here. A directory expression can make the server
  // bundler trace every photograph and PDF in the static archive.
  const collection=JSON.parse(gunzipSync(unseal(fs.readFileSync(path.join(process.cwd(),'public','records','compact.bin')))));
  if(collection.edition){
    edition.apply(collection,JSON.parse(unseal(fs.readFileSync(path.join(process.cwd(),'public','records','edition.bin')))));
  }
  const {people,reviewedPosts}=collection;
  const profiles=new Map(),byId=new Map(people.map(p=>[p.id,p.name]));
  const index=people.map(p=>{
    const name=p.name,id=p.ref;
    const info=[p.alias,p.maiden,p.hometown||p.place,p.born&&String(p.born).match(/\d{4}/)?.[0],(p.parents||[]).map(k=>byId.get(k)).filter(Boolean).join(' & ')].filter(Boolean).join(' · ').slice(0,210);
    const events=(p.events||[]).map(e=>({date:e[0]||'',title:e[3]?.title||'',text:e[2]||''}));
    profiles.set(id,{id,name,info,bio:p.bio||'',events});
    return {id,name,info};
  });
  catalog={profiles,index,reviewedPosts};
  return catalog;
}
function active(data){
  return data.jobs.filter(j=>j.status==='published'&&j.result).sort((a,b)=>a.published.localeCompare(b.published));
}
function reviewed(job){
  if(job.status!=='published'||!job.result)return job.result;
  return edition.review(module.exports.directory().reviewedPosts,{...job.result,id:job.id,published:job.published});
}
function posts(data){
  return active(data).map(j=>{
    const {title,summary,person,bio,events,photo,sources,chapter}=reviewed(j);
    return {id:j.id,published:j.published,mode:j.mode,person,title,summary,bio,events,photo,sources,chapter};
  });
}
function person(id,data){
  const base=directory().profiles.get(id);
  if(!base)throw problem('Choose a person from the family list.');
  let bio=base.bio;
  const events=base.events.slice();
  for(const j of active(data)){
    const r=reviewed(j);
    if(r.person!==id)continue;
    if(r.bio)bio=j.mode==='edit'?r.bio:r.bio+'\n\n'+bio;
    events.push(...r.events);
  }
  return {...base,events,bio};
}
function fingerprint(data,id){
  return active(data).filter(j=>j.result.person===id).map(j=>j.id).join('.');
}
module.exports={directory,person,active,posts,fingerprint,reviewed};
