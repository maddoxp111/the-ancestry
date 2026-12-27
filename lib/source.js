'use strict';
const fetcher=require('./fetcher');
const {collectHudl,isHudl}=require('./hudl');
const {urlKey}=require('./facts');
const {problem}=require('./security');

function cleanedURL(raw){
  const u=fetcher.safeURL(raw);
  if([...u.searchParams.keys()].some(k=>/token|secret|authorization|credential|password|signature|api[_-]?key|authkey|session|^sig$/i.test(k))||/\bsk-[\w-]{16,}/i.test(u.href))
    throw problem('Remove credentials from your link before submitting it.');
  for(const k of [...u.searchParams.keys()])if(/^(?:utm_.*|fbclid|gclid|trk|trackingId|igsh|igshid|mc_cid|mc_eid)$/i.test(k))u.searchParams.delete(k);
  return u.href;
}
function groupLinks(rows){
  const out=new Map();
  for(const row of rows){
    const url=cleanedURL(row),key=urlKey(url);
    if(!out.has(key))out.set(key,url);
  }
  return [...out.values()];
}
async function readSource(raw){
  const url=cleanedURL(raw);
  if(isHudl(url))return collectHudl(url,fetcher.download);
  const entry=await fetcher.readSource(url);
  return entry;
}
module.exports={cleanedURL,groupLinks,readSource};
