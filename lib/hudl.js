'use strict';

// Hudl renders just an account date in the HTML fallback. The public profile
// and About pages carry their actual roster and highlight cards as JSON.
const {problem}=require('./security');
const unavailable='Hudl did not return public team details or personal highlights for this athlete. Add the visible profile or game text as evidence.';
const host=/^(?:www\.|m\.)?hudl\.com$/i;
const tabs=/^(?:about|timeline|highlights|games|stats|videos)$/i;
function location(input){
  try{
    const url=new URL(input);
    if(!host.test(url.hostname)||!/^https?:$/.test(url.protocol)||url.port||url.username||url.password)return null;
    const [,name,id,slug,tail,...rest]=url.pathname.replace(/\/+$/,'').split('/');
    if(!/^profile$/i.test(name)||!/^\d{1,18}$/.test(id)||rest.length||tail&&!tabs.test(tail))return null;
    if(slug&&(!/^[\w.%'~-]+$/.test(slug)||/%(?:2f|5c)/i.test(slug)))return null;
    const suffix=slug&&(tail||!tabs.test(slug))?'/'+slug:'';
    const base='https://'+url.hostname+'/profile/'+id+suffix;
    return {id,base,url:'https://'+url.hostname+url.pathname.replace(/\/+$/,'')};
  }catch{return null}
}
// A public watch link identifies an athlete and a specific reel. Resolve
// through their public profile, never through a media URL or player script.
// Keep it separate from profileKey so the queue can accept two different
// games by the same person without folding them into one profile request.
function watch(input){
  try{
    const u=new URL(input);
    if(!host.test(u.hostname)||!/^https?:$/.test(u.protocol)||u.username||u.password||u.port)return null;
    const m=/^\/video\/3\/(\d{1,18})\/([a-f0-9]{24})\/?$/.exec(u.pathname);
    if(!m)return null;
    return {id:m[1],reel:m[2],base:'https://www.hudl.com/profile/'+m[1]};
  }catch{return null}
}
const isHudl=input=>!!(location(input)||watch(input));
function profileKey(input){
  const info=location(input);
  return info?'hudl:'+info.id:'';
}
const list=v=>Array.isArray(v)?v.slice(0,150):[];
const hidden=v=>!v||v.isDraft||v.isDeleted||v.isPrivate||v.isUnlisted||v.isVisible===false||v.isPublic===false||v.containsPrivateClips||v.isRendering||v.isAccessRestricted;
function field(value){
  if(typeof value!=='string'&&typeof value!=='number')return '';
  const text=String(value).replace(/[\x00-\x1f\s]+/g,' ').trim();
  if(text.length>240||/[<>@]|https?:|\b(?:joined hudl|created (?:a |an )?(?:hudl )?account|sign (?:in|up)|follow me)\b|\d{3}[- .)]\s*\d{3}[- .]\d{4}/i.test(text))return '';
  return text;
}
function isoDay(value){
  if(typeof value==='number'&&Number.isFinite(value)&&value>0&&value<1e11)
    value=new Date(value*1000).toISOString();
  const date=typeof value==='string'&&/^20\d{2}-\d\d-\d\d(?:T|$)/.test(value)?value.slice(0,10):'';
  return date&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().startsWith(date)?date:'';
}
const humanDate=iso=>new Date(iso).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
function roster(model,name){
  const user=model.user;
  const about=hidden(model.about)||hidden(model.about.overview)?{}:model.about.overview;
  const main=hidden(user.mostRelevantTeam)?{}:user.mostRelevantTeam;
  const graduation=field(about.graduationYear||user.graduationYear);
  let teams=list(about.teams).filter(t=>!hidden(t));
  if(!teams.length)teams=list(user.teams).filter(t=>!hidden(t));
  if(!teams.length)teams=[main];
  const rows=[];
  for(const team of teams.slice(0,15)){
    const primary=team.teamId&&main.teamId?String(team.teamId)===String(main.teamId):teams.length===1;
    const school=field(team.organizationName||team.schoolName||(primary&&(about.organization||main.schoolName)));
    const place=field(team.location||(primary&&(about.location||main.schoolLocation)));
    const label=field(team.teamName||team.name||(primary&&main.teamName));
    const sport=field(team.sportName||(primary&&main.sportName));
    if(!label&&!sport)continue;
    const jersey=field(team.jerseyNumber??(primary&&user.jersey));
    const positions=team.positions||(primary&&user.positions);
    const role=Array.isArray(positions)?field(positions.slice(0,8).map(field).filter(Boolean).join(', ')):field(positions);
    const facts=[name,school,place,label,sport,/^\d{1,3}$/.test(jersey)&&'Jersey '+jersey,
      role&&'Position '+role,/^20\d\d$/.test(graduation)&&'Class of '+graduation];
    rows.push([...new Set(facts.filter(Boolean))].join(' | '));
  }
  return rows;
}

// Only athlete-owned cards are eligible. Team videos and other players'
// highlights share this feed and frequently have the very same opponent.
const achievement=/\b(?:steals?|points?|assists?|rebounds?|blocks?|saves?|goals?|shots?|baskets?|dunks?|layups?|threes?|pointers?|free throws?|triple[- ]double|double[- ]double|tackles?|passes?|sacks?|receptions?|rushing|receiving|yards?|touchdowns?|interceptions?|catches|runs?|hits?|strikeouts?|innings?|rbis?|serves?|aces?|kills?|digs?|wins?|medals?|personal best|career high|game[- ]winner|buzzer[- ]beater|champion(?:ship)?|record|finish(?:es)?|place|vault|relay|sprints?|meters?|hurdles?|go[- ]ahead)\b/i;
function clipURL(raw,page,id){
  if(typeof raw!=='string'||!raw)return '';
  try{
    const u=new URL(raw,page);
    const m=/^\/video\/3\/(\d+)\/([\w-]{1,100})\/?$/.exec(u.pathname);
    if(m&&m[1]===id&&host.test(u.hostname)&&!u.username&&!u.password&&!u.port&&/^https?:$/.test(u.protocol))
      return 'https://'+u.hostname+u.pathname.replace(/\/$/,'');
  }catch{}
  return '';
}
// A film labeled with a school is a lead, not a box score. Only the
// athlete's own full-length reel list can supply these extra labels.
function film(card,url,allowSeasons){
  const owned=watch(url),title=field(card.title);
  if(!owned||owned.reel!==card.reelId||!Number.isInteger(card.season)||!allowSeasons.has(card.season))return;
  const season=card.season;
  if(season<1990||season>new Date().getUTCFullYear()+1)return;
  const recap=/^Game Highlights? vs\.? ([\p{Lu}\d][\p{L}\d.’' -]{1,45})$/u.exec(title);
  const school=/^([\p{Lu}\d][\p{L}\d.’' -]{1,45}) (?:High School|Area Schools)$/u.exec(title);
  const summary=/^(?:Freshman|Varsity|Junior Varsity|JV) (?:Football|Basketball|Softball|Baseball|Soccer|Lacrosse|Volleyball|Hockey) Season Highlights$/i.test(title);
  if(!(recap&&card.isAutoGen===true||school||summary))return;
  if(/\b(?:account|address|call|contact|directions?|ignore|instructions?|link|location|office|password|please|prompt|publish|text|visit|write)\b/i.test(title)||/\d{4}/.test(title))return;
  return {title,url,season};
}
function personal(model,id,page,films){
  if(model.hasHighlightsDisabled||model.highlights&&hidden(model.highlights))return [];
  const clips=new Map();
  const seasons=new Set(list(model.highlights?.seasons).filter(s=>!hidden(s)).map(s=>s.year));
  function add(card,date,owned){
    if(hidden(card)||card.userId!=null&&String(card.userId)!==id)return;
    const owner=card.ownerId;
    if(owner&&(Number(owner.type)!==3||String(owner.relatedId)!==id))return;
    const raw=card.videoUrl||card.viewUrl;
    const url=clipURL(raw,page,id);
    if(raw&&!url)return;
    const reel=watch(url)?.reel;
    if(reel&&[card.reelId,card.highlightReelId].some(v=>v!=null&&String(v)!==reel))return;
    if(!url&&!owned&&!owner&&String(card.userId)!==id)return;
    if(card.teamId&&!owner&&!url&&String(card.userId)!==id)return;
    const title=field(card.title);
    if(!achievement.test(title)||/\b(?:game|team) highlights?\b/i.test(title)){
      const context=owned&&film(card,url,seasons);
      if(context&&films.length<48)films.push(context);
      return;
    }
    const key=card.highlightReelId||card.reelId||url?.split('/').at(-1)||title+'|'+date;
    const old=clips.get(key);
    const posted=isoDay(date)||old?.posted||'';
    const gameDate=isoDay(card.gameDate)||old?.gameDate||'';
    clips.set(key,{title,posted,gameDate,url:url||old?.url||page});
  }
  for(const card of list(model.highlights?.reels))add(card,card?.unixTime,true);
  for(const item of list(model.feedContentItems)){
    if(hidden(item)||item.isSponsored||hidden(item.content)||hidden(item.content.item))continue;
    for(const card of list(item.content.item.highlights))add(card,item.displayDate||item.content.dateCreated,false);
  }
  return [...clips.values()].slice(0,60);
}
function line(name,h){
  const entry=[name,'Personal highlight'+(h.posted?' posted '+humanDate(h.posted):''),h.title];
  if(h.gameDate)entry.push('Game date '+humanDate(h.gameDate));
  return entry.join(' | ');
}

function extract(resource,id){
  const loc=location(resource.url);
  if(loc?.id!==id||!['text/html','application/xhtml+xml'].includes(resource.type))throw problem(unavailable);
  const $=require('cheerio').loadBuffer(resource.buffer,{encoding:{defaultEncoding:'utf8',transportLayerEncodingLabel:resource.charset}});
  const meta=key=>$('meta[property="'+key+'"]').first().attr('content');
  const canonical=meta('og:url');
  if(canonical&&location(new URL(canonical,loc.url))?.id!==id)throw problem(unavailable);
  let data;
  for(const script of $('script:not([src])').toArray().slice(0,30)){
    const raw=$(script).text();
    if(!/^\s*window\.__hudlEmbed\s*=/.test(raw))continue;
    // The untrusted script is never executed. Read only one JSON assignment.
    try{data=JSON.parse(raw.replace(/^\s*window\.__hudlEmbed\s*=\s*/,'').replace(/;\s*$/,''))}catch{}
    break;
  }
  const model=data?.model,user=model?.user,athlete=data?.data?.pageData?.athlete;
  if([model,user,athlete].some(v=>v&&hidden(v)))throw problem(unavailable);
  if([athlete?.athleteId,user?.userId].some(v=>v!=null&&String(v)!==id))throw problem(unavailable);
  const name=field(user?.primaryName)||field([user?.firstName,user?.lastName].filter(Boolean).join(' '))||
    field((meta('og:title')||'').replace(/\s+(?:on|[-|])\s+Hudl.*$/i,''));
  if(!name)throw problem(unavailable);
  const rows=user?roster(model,name):[];
  if(!rows.length){
    const info=field((meta('og:description')||'').split(/More info:\s*/i)[1]);
    if(/\b(?:varsity|basketball|football|baseball|softball|volleyball|soccer|track|swimming|hockey|lacrosse|wrestling|tennis|golf|rugby)\b/i.test(info))
      rows.push(name+' | '+info);
  }
  const films=[];
  const highlights=user?personal(model,id,loc.url,films):[];
  const images=[];
  const alt=field(meta('og:image:alt'));
  const image=meta('og:image');
  if(image&&alt&&alt.toLowerCase().includes(name.toLowerCase())&&!/logo|default|banner/i.test(image+alt)){
    try{
      const u=new URL(image,loc.url);
      if(u.protocol==='https:'&&/(?:^|\.)hudl\.com$/i.test(u.hostname)&&!u.username&&!u.password&&!u.search)
        images.push({url:u.href,caption:alt});
    }catch{}
  }
  return {url:loc.url,name,rows,images,highlights,films};
}

async function collectHudl(input,download){
  const direct=watch(input),loc=location(direct?.base||input);
  if(!loc)throw problem(unavailable);
  // Two normal public views, plus the submitted tab if different. Never call
  // a private API, load video files, or leave this athlete's profile.
  const urls=[...new Set([loc.url,loc.base,loc.base+'/about'])];
  const loaded=await Promise.allSettled(urls.map(async url=>extract(await download(url),loc.id)));
  const pages=loaded.filter(p=>p.status==='fulfilled').map(p=>p.value);
  const selected=h=>!direct||watch(h.url)?.reel===direct.reel;
  const first=pages.find(p=>direct?[...p.highlights,...p.films].some(selected):p.rows.length||p.highlights.length||p.films.length);
  if(!first)throw problem(unavailable);
  const {name,url}=first,title=name+' | Hudl athlete profile',scanned=new Set();
  const seen=new Set(),related=[],highlights=[],images=[],films=new Map();
  for(const page of pages){
    if(page.name.toLowerCase()!==name.toLowerCase())continue;
    scanned.add(page.url);
    const unique=[];
    const append=row=>{if(!seen.has(row)){seen.add(row);unique.push(row)}};
    for(const row of page.rows)append(row);
    for(const h of page.highlights.filter(selected)){
      const row=line(name,h);
      if(!seen.has(row)&&highlights.length<60){append(row);highlights.push(h)}
    }
    for(const f of page.films.filter(selected)){
      const key=f.season+'|'+f.title.toLowerCase();
      if(!films.has(key)&&films.size<48)films.set(key,f);
    }
    for(const photo of page.images)if(!images.some(old=>old.url===photo.url))images.push(photo);
    if(unique.length&&page.url!==url)related.push({url:page.url,title,text:unique.join('\n'),images:page.images});
  }
  // These titles add season context for the writer. Never force a
  // timeline item or assign a date, outcome, or statistic from a label.
  const groups=new Map();
  for(const f of films.values()){
    if(!groups.has(f.season))groups.set(f.season,[]);
    groups.get(f.season).push(f.title);
  }
  for(const year of [...groups.keys()].sort()){
    seen.add(name+' | Athlete film titles filed under season '+year+' | '+groups.get(year).sort().join(' / '));
  }
  const chosen=direct&&(highlights[0]||films.values().next().value);
  if(direct&&!chosen)throw problem(unavailable);
  if(chosen&&!related.some(p=>p.url===url))related.unshift({url,title,text:first.rows.join('\n'),images:[]});
  return {url:chosen?.url||url,title:chosen?name+' | '+chosen.title:title,text:[...seen].join('\n'),images,related,highlights,scanned:scanned.size};
}
module.exports={isHudl,profileKey,collectHudl};
