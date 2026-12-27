'use strict';
const dns=require('node:dns').promises;
const http=require('node:http'),https=require('node:https');
const {isIP}=require('node:net');
const {isValid,parse}=require('ipaddr.js');
const {problem}=require('./security');
const social=require('./social');
const zlib=require('node:zlib');
const {pipeline}=require('node:stream/promises');
const denied='Use a public HTTP or HTTPS page without sign-in or private network addresses.';
const unreadable='The site did not return a readable public page. Try a public share link or include relevant text or a screenshot with the link.';
const clean=(v,n=600)=>String(v||'').replace(/[\x00-\x1f\x7f\s]+/g,' ').trim().slice(0,n);
function routable(ip){
  if(!isValid(ip))return false;
  const addr=parse(ip);
  if(addr.range()!=='unicast')return false;
  if(addr.kind()==='ipv6')return addr.match(parse('2000::'),3)&&!addr.match(parse('2001::'),23)&&!addr.match(parse('3fff::'),20);
  return !addr.match(parse('192.0.0.0'),24);
}
function safeURL(value){
  let u;
  try{u=new URL(String(value))}catch{throw problem(denied)}
  const host=u.hostname.replace(/^\[|\]$/g,'').replace(/\.$/,'');
  if(!['http:','https:'].includes(u.protocol)||!host||u.username||u.password||u.port||u.href.length>2300||
    (isIP(host)?!routable(host):!host.includes('.')||/(^|\.)(localhost|local|internal|intranet|home|lan|onion|invalid|test|example|arpa)$/i.test(host)))throw problem(denied);
  if([...u.searchParams.keys()].some(k=>/^(?:access_token|auth_token|api[_-]?key|password|session(?:id)?|secret|x-amz-credential|x-amz-signature)$/i.test(k)))throw problem('Use a shareable link without private credentials.');
  u.hash='';
  return u;
}
async function publicAddress(host){
  let timer;
  try{
    const answers=await Promise.race([dns.lookup(host,{all:true,verbatim:false}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(problem(unreadable)),5000)})]);
    if(!answers.length||answers.some(a=>!routable(a.address)))throw problem(denied);
    return answers.find(a=>a.family===4)||answers[0];
  }finally{clearTimeout(timer)}
}
async function download(input,picture=false,embed=false){
  let url=safeURL(input);
  const signal=AbortSignal.timeout(embed?8000:20000);
  for(let hop=0;hop<=5;hop++){
    if(embed&&(url.origin!=='https://publish.x.com'||url.pathname!=='/oembed'))throw problem(denied);
    const ip=await publicAddress(url.hostname.replace(/^\[|\]$/g,''));
    // Each redirect gets a fresh check. Pin the validated address for this connection,
    // preserving the original host for TLS and never forwarding credentials.
    const response=await new Promise((resolve,reject)=>{
      const req=(url.protocol==='https:'?https:http).get(url,{
        agent:false,signal,family:ip.family,autoSelectFamily:false,
        lookup:(name,options,cb)=>cb(null,ip.address,ip.family),
        headers:{'User-Agent':'FamilyArchiveReader/1.0','Accept':embed?'application/json':picture?'image/jpeg,image/webp,image/png,image/avif':'text/html,application/xhtml+xml,application/pdf,text/plain,image/*;q=0.8','Accept-Encoding':'gzip, deflate, br'}
      },resolve);
      req.on('error',reject);
    });
    const {statusCode,headers}=response;
    if([301,302,303,307,308].includes(statusCode)&&headers.location){
      response.destroy();
      const next=safeURL(new URL(headers.location,url));
      if(url.protocol==='https:'&&next.protocol!=='https:')throw problem(denied);
      url=next;
      continue;
    }
    if(statusCode!==200){
      response.destroy();
      const site=social.provider(url);
      if(site&&!picture&&!embed)throw social.blocked(site,statusCode);
      throw problem(unreadable);
    }
    const type=(headers['content-type']||'').split(';')[0].toLowerCase().trim();
    const image=/^image\/(jpeg|jpg|webp|png|avif|gif)$/.test(type);
    if(embed?type!=='application/json':!image&&(picture||!['text/html','application/xhtml+xml','application/pdf','text/plain'].includes(type))){response.destroy();throw problem(unreadable)}
    const limit=embed?96*1024:image||type==='application/pdf'?9*1024*1024:4*1024*1024;
    if(+headers['content-length']>limit){response.destroy();throw problem('That file is too large. Paste an excerpt or upload a smaller photo.')}
    const chunks=[];let size=0;
    const enc=headers['content-encoding'];
    const unzip=enc==='gzip'?zlib.createGunzip():enc==='deflate'?zlib.createInflate():enc==='br'?zlib.createBrotliDecompress():null;
    await pipeline(response,...(unzip?[unzip]:[]),async stream=>{
      for await(const piece of stream){
        size+=piece.length;
        if(size>limit)throw problem('Page too large. Paste an excerpt into a note.');
        chunks.push(piece);
      }
    },{signal});
    const charset=/charset\s*=\s*["']?([\w.-]{1,40})/i.exec(headers['content-type'])?.[1];
    return {url:url.href,type,image,buffer:Buffer.concat(chunks),charset};
  }
  throw problem(unreadable);
}
async function normalizePhoto(bytes){
  try{
    if(!Buffer.isBuffer(bytes)||bytes.length<25||bytes.length>9*1024*1024)throw Error();
    const sharp=require('sharp');
    const photo=sharp(bytes,{failOn:'error',limitInputPixels:30000000});
    const meta=await photo.metadata();
    if(!['jpeg','png','webp','heif','gif'].includes(meta.format)||Math.min(meta.width,meta.height)<45)throw Error();
    const {data,info}=await photo.rotate().resize(1600,1600,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:85}).toBuffer({resolveWithObject:true});
    return {bytes:data,width:info.width,height:info.height};
  }catch{throw problem('Use a smaller, readable JPEG, PNG or WebP photograph.')}
}
const dataURL=bytes=>'data:image/jpeg;base64,'+bytes.toString('base64');
async function readImage(input){
  try{return dataURL((await normalizePhoto((await download(input,true)).buffer)).bytes)}
  catch{throw problem('The photo could not be read. Upload an accessible copy instead.')}
}
const listOf=v=>Array.isArray(v)?v.slice(0,40):v==null?[]:[v];
function structured($,site,url,add){
  // Read only named public schema.org fields. Do not include contact info,
  // account dates, arbitrary hydration data, suggestions or discussion threads.
  const facts=[];
  const path=new URL(url).pathname.replace(/\/+$/,'');
  const profile=site==='LinkedIn'&&/^\/(?:in|pub|company|school)\//.test(path);
  const ids=new Map();
  const resolve=entry=>ids.get(entry?.['@id'])||entry;
  const names=items=>listOf(items).map(row=>typeof row==='string'?row:resolve(row)?.name).filter(n=>typeof n==='string'&&!/^https?:/i.test(n)).map(n=>clean(n,260)).join(', ');
  const push=(label,text)=>{if(text&&facts.length<280)facts.push(label+text)};
  function item(row,nested=false){
    if(!row||typeof row!=='object'||facts.length>=280)return;
    const types=listOf(row['@type']);
    if(types.some(t=>['BreadcrumbList','WebSite','Comment','ItemList','WPFooter','SiteNavigationElement'].includes(t)))return;
    if(profile&&types.includes('SocialMediaPosting'))return;
    if(site==='LinkedIn'&&typeof row.url==='string'){
      let ref;
      try{ref=new URL(row.url,url).pathname.replace(/\/+$/,'')}catch{return}
      // Some structured graphs also contain people or posts recommended below
      // the requested profile. Avoid mixing in a different subject.
      if(/^\/(?:in|pub)(?:\/|$)/.test(path)&&types.includes('Person')&&/^\/(?:in|pub)\//.test(ref)&&ref.toLowerCase()!==path.toLowerCase())return;
      if(path.startsWith('/posts/')&&types.includes('SocialMediaPosting')&&ref.startsWith('/posts/')&&ref!==path)return;
    }
    if(!nested)for(const target of listOf(row.mainEntity))item(target,true);
    for(const key of ['headline','name','description','articleBody','caption','sport','transcript','text']){
      if(typeof row[key]==='string')push('',clean(row[key],12000));
    }
    if(!profile&&!types.includes('ProfilePage')&&!types.includes('Person')){
      if(typeof row.datePublished==='string')push('Published ',clean(row.datePublished,64));
      if(types.includes('SocialMediaPosting'))push('Posted by ',names(row.author));
    }
    if(!types.includes('Person')&&!types.includes('ProfilePage')){
      for(const key of ['startDate','endDate'])if(typeof row[key]==='string')push(key==='startDate'?'Start ':'End ',clean(row[key],64));
    }
    if(types.includes('Person')||types.includes('ProfilePage')||nested){
      for(const [key,label] of Object.entries({jobTitle:'Role',worksFor:'Employer',alumniOf:'Education',memberOf:'Member of',affiliation:'Affiliation',hasOccupation:'Occupation',hasCredential:'Credential',award:'Award'})){
        for(const entry of listOf(row[key])){
          const position=names(entry?.roleName||entry?.jobTitle);
          const name=names(entry?.[key]||entry);
          const detail=[position,name].filter(Boolean).join(' · ');
          if(!detail)continue;
          const from=typeof entry?.startDate==='string'?' from '+clean(entry.startDate,64):'';
          const until=typeof entry?.endDate==='string'?' until '+clean(entry.endDate,64):'';
          push(label+' · ',detail+from+until);
        }
      }
    }
    for(const pic of [...listOf(row.image),...listOf(row.thumbnailUrl)])add(typeof pic==='string'?pic:pic?.url||pic?.contentUrl,pic?.caption);
  }
  $('script[type="application/ld+json"]').slice(0,12).each((_,el)=>{
    try{
      const json=JSON.parse($(el).text());
      for(const doc of listOf(json)){
        const rows=listOf(doc?.['@graph']||doc);
        ids.clear();
        for(const row of rows)if(typeof row?.['@id']==='string'&&row.name)ids.set(row['@id'],row);
        for(const row of rows)item(row);
      }
    }catch{ /* Fall back to the public page content. */ }
  });
  return facts;
}
function page({url,buffer,charset}){
  const site=social.provider(url);
  const $=require('cheerio').loadBuffer(buffer,{encoding:{defaultEncoding:'utf8',transportLayerEncodingLabel:charset}});
  const prop=key=>$('meta[property="'+key+'"],meta[name="'+key+'"]').first().attr('content');
  const title=clean(prop('og:title')||prop('twitter:title')||$('title').first().text()||$('h1').first().text(),180);
  if(site&&social.isGate(url,title))throw social.blocked(site,'gate');
  if(!site&&(/^(?:just a moment|checking your browser|access denied|verify (?:you are|you.re) human|log ?in (?:to|or)|sign ?in to)\b/i.test(title)||
    ($('form input[type=password]').length&&/(?:log ?in|sign ?in|register|join now)\b/i.test(title))))throw problem(unreadable);
  const descriptions=['og:description','description','twitter:description'].map(key=>clean(prop(key),3000));
  const images=[],seen=new Map();
  function add(src,caption){
    if(!src)return;
    try{
      const u=safeURL(new URL(src,url)).href;
      // A publisher may point to the same photo in metadata and later in
      // a named figure. Keep the figure's evidence when those URLs coincide.
      const text=clean(caption,440),previous=seen.get(u);
      if(previous){
        if(text&&!previous.caption.includes(text))
          previous.caption=clean(text+' '+previous.caption,440);
        return;
      }
      if(images.length>=24||/\b(?:sprite|logo|placeholder|icon|tracking|pixel|favicon|advertisement)\b/i.test(u))return;
      const item={url:u,caption:text};
      seen.set(u,item);images.push(item);
    }catch{}
  }
  add(prop('og:image:secure_url')||prop('og:image')||prop('twitter:image'),prop('og:image:alt')||prop('twitter:image:alt'));
  const extra=structured($,site,url,add);
  const published=prop('article:published_time');
  if(published&&/^\d{4}-\d{2}-\d{2}(?:\b|T)/.test(published)&&prop('og:type')!=='profile')extra.push('Published '+published.slice(0,10));
  $('script,style,noscript,iframe,template,svg,nav,footer,form,aside,[hidden],[aria-hidden=true],.advertisement,.comments').remove();
  const body=social.mainContent($,site,url);
  body.find('img').each((_,el)=>{
    const im=$(el);
    if((+im.attr('width')||500)<70||(+im.attr('height')||500)<60)return;
    add(im.attr('data-src')||im.attr('data-lazy-src')||im.attr('src'),[im.attr('alt'),im.closest('figure').find('figcaption').text(),im.attr('title')].filter(Boolean).join(' '));
  });
  body.find('br').replaceWith(' ');
  body.find('p,div,article,li,tr,td,th,dt,dd,time,h1,h2,h3,h4,section').each((_,el)=>$(el).prepend(' ').append(' '));
  const visible=clean(body.text(),42000);
  if(!site&&visible.length<550&&/sign in to (?:view|continue|access)|log in to (?:see|watch|access)|access denied|checking your browser|verify you are human|subscribe to continue/i.test(visible+' '+title))throw problem(unreadable);
  const parts=[...descriptions,visible,...extra].map(line=>social.cleanSocial(site,line)).filter(Boolean);
  const text=[...new Set(parts)].join('\n').slice(0,47000);
  if(!social.useful(site,title,text))throw social.blocked(site);
  return {url,title,text,images};
}
async function readSource(input){
  const source=safeURL(input);
  const site=social.provider(source);
  try{
    if(site==='X'){
      const post=await social.publicPost(source,download).catch(()=>null);
      if(post)return post;
    }
    const resource=await download(source);
    const {url,type,buffer,image}=resource;
    if(site&&social.provider(url)!==site)throw social.blocked(site);
    if(site&&social.isGate(url,''))throw social.blocked(site,'gate');
    if(image)return {url,title:'Photograph',text:'',images:[{url,caption:''}]};
    if(type==='text/plain'){
      const text=social.cleanSocial(site,clean(buffer.toString(),47000));
      if(!social.useful(site,'Text source',text))throw social.blocked(site);
      return {url,title:'Text source',text,images:[]};
    }
    if(type==='application/pdf'){
      const {getDocumentProxy}=await import('unpdf');
      const pdf=await getDocumentProxy(new Uint8Array(buffer),{isEvalSupported:false,disableFontFace:true,useSystemFonts:false});
      const chunks=[];
      try{
        for(let n=1;n<=Math.min(48,pdf.numPages)&&chunks.join('').length<47000;n++){
          const page=await pdf.getPage(n);
          const text=await page.getTextContent();
          chunks.push(clean(text.items.map(v=>v.str||'').join(' '),18000));
          page.cleanup();
        }
      }finally{await pdf.loadingTask.destroy()}
      const text=chunks.join('\n').trim().slice(0,47000);
      if(!text)throw problem('No readable text was found in this PDF. Paste the text into a note.');
      return {url,title:'PDF document',text,images:[]};
    }
    return page(resource);
  }catch(err){
    if(site&&(!err.publicMessage||err.publicMessage===unreadable))throw social.blocked(site);
    if(err.publicMessage)throw err;
    throw problem(unreadable)
  }
}
module.exports={safeURL,readSource,readImage,normalizePhoto,dataURL,page,download};
