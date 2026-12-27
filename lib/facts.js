'use strict';
const {createHash}=require('node:crypto');
const {profileKey}=require('./hudl');
const {problem}=require('./security');
const fold=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function urlKey(raw){
  if(!raw)return '';
  const profile=profileKey(raw);
  if(profile)return profile;
  const u=new URL(raw);
  const domain=u.hostname.replace(/^(?:www|mobile|m)\./,'');
  const post=u.pathname.match(/\/status(?:es)?\/(\d+)/i);
  if(post&&['x.com','twitter.com'].includes(domain))return 'x:'+post[1];
  const media=u.pathname.match(/^\/(?:p|reels?|tv)\/([^/]+)/i);
  if(media&&domain==='instagram.com')return 'instagram:'+media[1];
  const work=u.pathname.match(/^\/in\/([^/]+)/i);
  if(work&&domain==='linkedin.com')return 'linkedin:'+work[1].toLowerCase();
  for(const k of [...u.searchParams.keys()]){
    if(/^(?:utm_.*|gclid|fbclid|trk|trackingId|igsh|igshid|si|ref_src|mc_cid|mc_eid)$/i.test(k))u.searchParams.delete(k);
  }
  u.searchParams.sort();
  return domain+u.pathname.replace(/\/+$/,'')+u.search;
}
const digest=value=>createHash('sha256').update(fold(value)).digest('hex');
const adminNoise=/\b(?:joined|registered (?:for|on|with)|signed up (?:for|on)|created (?:an? |(?:his|her|their) )?(?:account|profile) (?:on|with))\s+(?:the )?(?:hudl|linkedin|instagram|facebook|twitter|tiktok|youtube|x\.com)\b|\b(?:hudl|linkedin|instagram|twitter|facebook|tiktok|youtube) (?:member since|registration|join date|account (?:created|creation|registration))\b/i;
function trivial(j){
  const r=j?.result;
  return !!(r&&j.mode==='links'&&adminNoise.test(r.bio+' '+r.title+' '+r.summary+' '+r.events.map(e=>e.title+' '+e.text).join(' '))&&
    r.events.every(e=>adminNoise.test(e.title+' '+e.text))&&!r.photo);
}
function replaces(job,old,id){
  return job.mode==='links'&&old.status==='published'&&old.result.person===id&&trivial(old)&&urlKey(job.url)===urlKey(old.url);
}
function duplicate(){
  const e=problem('This information is already in the archive. No new entry was published.',409);
  e.duplicate=true;
  return e;
}
const ignored=new Set('the of a at in is on for an by to with as and from it was had that this he she his her their they recorded against versus vs during game team posted'.split(' '));
const numbers='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const tokens=text=>fold(text).split(' ').filter(t=>t&&!ignored.has(t)).map(w=>numbers.includes(w)?String(numbers.indexOf(w)):w);
const nums=s=>tokens(s).filter(w=>/^\d+$/.test(w)).sort().join(' ');
function similar(a,b,threshold=.83){
  if(!a||!b)return false;
  if(fold(a)===fold(b))return true;
  const x=new Set(tokens(a)),y=new Set(tokens(b));
  if(Math.min(x.size,y.size)<4||nums(a)!==nums(b))return false;
  let matches=0;
  for(const word of x)if(y.has(word))matches++;
  return matches/Math.max(x.size,y.size)>=threshold;
}
// Day and month precision stay distinct. Do not coerce a bare year to Jan 1.
function eventDateKey(date){
  const input=String(date||'').trim();
  const numeric=/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(input);
  if(numeric)return [numeric[1],+numeric[2],numeric[3]?+numeric[3]:''].join('-');
  const written=/^([a-z]+)\.?\s+(?:(\d{1,2})(?:st|nd|rd|th)?,?\s+)?(\d{4})$/i.exec(input);
  if(!written)return fold(date);
  const month='january february march april may june july august september october november december'.split(' ')
    .findIndex(m=>written[1].length>=3&&m.startsWith(written[1].toLowerCase()))+1;
  return month?[written[3],month,written[2]?+written[2]:''].join('-'):fold(date);
}
function sameEvent(a,b){
  const when=eventDateKey(a.date),then=eventDateKey(b.date);
  // Distinct dates matter even for identical opponents and statistics.
  if(when&&then&&when!==then)return false;
  if(similar(a.text,b.text,.76)||similar(a.title+' '+a.text,b.title+' '+b.text,.75))return true;
  if(when&&when===then&&nums(a.title+' '+a.text)===nums(b.title+' '+b.text)&&
     similar(a.title,b.title)&&tokens(a.title).length>=2)return true;
  return false;
}
function filterResult(result,profile,mode,history){
  const paragraphs=String(profile.bio||'').split(/\n+/).map(t=>t.trim()).filter(Boolean);
  const known=new Set(history.flatMap(p=>p.keys||[]));
  const events=[];
  for(const item of result.events){
    if((profile.events||[]).some(e=>sameEvent(e,item))||events.some(e=>sameEvent(e,item)))continue;
    events.push(item);
  }
  result.events=events;
  if(mode==='edit'){
    if(profile.bio?.trim()===result.bio.trim()&&!events.length)throw duplicate();
    return;
  }
  const sentences=s=>s.split(/(?<=[.!?])\s+(?=[A-Z“‘])(?<!\b(?:Dr|Mrs|Mr|Ms|St|Jr|Sr)\. )/u);
  const knownSentences=paragraphs.flatMap(sentences);
  const newParts=[];
  for(const text of result.bio.split(/\n+/).map(t=>t.trim()).filter(Boolean)){
    if(paragraphs.concat(newParts).some(p=>fold(text)===fold(p)))continue;
    const add=[];
    for(const sentence of sentences(text)){
      if(knownSentences.some(prev=>similar(prev,sentence)))continue;
      knownSentences.push(sentence);
      add.push(sentence);
    }
    if(add.length)newParts.push(add.join(' '));
  }
  result.bio=newParts.join('\n\n');
  const noNewFacts=result.keys?.length>0&&result.keys.every(key=>known.has(key));
  const sameStory=history.some(p=>similar(p.summary,result.summary)||similar(p.bio,result.bio));
  if(result.photo&&result.imageDigest&&history.some(p=>p.imageDigest===result.imageDigest))delete result.photo;
  if(!result.photo&&(!result.bio||noNewFacts||(!events.length&&sameStory)))throw duplicate();
  if(result.chapter&&history.some(p=>p.chapter&&similar(p.chapter.text,result.chapter.text)))delete result.chapter;
}
module.exports={fold,urlKey,digest,adminNoise,trivial,replaces,duplicate,similar,sameEvent,filterResult};
