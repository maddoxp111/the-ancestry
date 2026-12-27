'use strict';
const dns=require('node:dns').promises;
const http=require('node:http'),https=require('node:https');
const {isIP}=require('node:net');
const {isValid,parse}=require('ipaddr.js');
const {problem}=require('./security');
const zlib=require('node:zlib');
const {pipeline}=require('node:stream/promises');
const denied='Use a public HTTP or HTTPS page without sign-in or private network addresses.';
const unreadable='The site did not return a readable public page. Try a public share link or paste the text into a note.';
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
async function download(input,picture=false){
  let url=safeURL(input);
  const signal=AbortSignal.timeout(20000);
  for(let hop=0;hop<=5;hop++){
    const ip=await publicAddress(url.hostname.replace(/^\[|\]$/g,''));
    // Each redirect gets a fresh check. Pin the validated address for this connection,
    // preserving the original host for TLS and never forwarding credentials.
    const response=await new Promise((resolve,reject)=>{
      const req=(url.protocol==='https:'?https:http).get(url,{
        agent:false,signal,family:ip.family,autoSelectFamily:false,
        lookup:(name,options,cb)=>cb(null,ip.address,ip.family),
        headers:{'User-Agent':'FamilyArchiveReader/1.0','Accept':picture?'image/jpeg,image/webp,image/png,image/avif':'text/html,application/xhtml+xml,application/pdf,text/plain,image/*;q=0.8','Accept-Encoding':'gzip, deflate, br'}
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
    if(statusCode!==200){response.destroy();throw problem(unreadable)}
    const type=(headers['content-type']||'').split(';')[0].toLowerCase().trim();
    const image=/^image\/(jpeg|jpg|webp|png|avif|gif)$/.test(type);
    if(!image&&(picture||!['text/html','application/xhtml+xml','application/pdf','text/plain'].includes(type))){response.destroy();throw problem(unreadable)}
    const limit=image||type==='application/pdf'?9*1024*1024:4*1024*1024;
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
    return {url:url.href,type,image,buffer:Buffer.concat(chunks)};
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
function page({url,buffer}){
  const $=require('cheerio').loadBuffer(buffer);
  const prop=key=>$('meta[property="'+key+'"],meta[name="'+key+'"]').first().attr('content');
  const title=clean(prop('og:title')||$('title').first().text()||$('h1').first().text(),180);
  const description=clean(prop('og:description')||prop('description'),1600);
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
  const extra=[];
  $('script[type="application/ld+json"]').slice(0,12).each((_,el)=>{
    try{
      const entry=JSON.parse($(el).text());
      const list=Array.isArray(entry)?entry:entry?.['@graph']||[entry];
      for(const item of list.slice(0,40)){
        if(!item||typeof item!=='object')continue;
        for(const key of ['headline','name','datePublished','description','articleBody','caption','sport','startDate','endDate','transcript']){
          if(typeof item[key]==='string')extra.push(clean(item[key],12000));
        }
        const images=[item.image,item.thumbnailUrl].flat();
        for(const pic of images)add(typeof pic==='string'?pic:pic?.url,pic?.caption);
      }
    }catch{}
  });
  $('script,style,noscript,iframe,template,svg,nav,footer,form,aside,[hidden],[aria-hidden=true],.advertisement,.comments').remove();
  const body=$('article').first().length?$('article').first():$('main').first().length?$('main').first():$('body');
  body.find('img').each((_,el)=>{
    const im=$(el);
    if((+im.attr('width')||500)<70||(+im.attr('height')||500)<60)return;
    add(im.attr('data-src')||im.attr('data-lazy-src')||im.attr('src'),[im.attr('alt'),im.closest('figure').find('figcaption').text(),im.attr('title')].filter(Boolean).join(' '));
  });
  body.find('p,div,article,li,tr,td,th,br,h1,h2,h3,h4,section').each((_,el)=>$(el).append(' '));
  const visible=clean(body.text(),42000);
  if(visible.length<550&&/sign in to (?:view|continue|access)|log in to (?:see|watch|access)|access denied|checking your browser|verify you are human|subscribe to continue/i.test(visible+' '+title))throw problem(unreadable);
  const text=[...new Set([description,visible,...extra].filter(Boolean))].join('\n').slice(0,47000);
  return {url,title,text,images};
}
async function readSource(input){
  try{
    const resource=await download(input);
    const {url,type,buffer,image}=resource;
    if(image)return {url,title:'Photograph',text:'',images:[{url,caption:''}]};
    if(type==='text/plain')return {url,title:'Text source',text:clean(buffer.toString(),47000),images:[]};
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
  }catch(err){if(err.publicMessage)throw err;throw problem(unreadable)}
}
module.exports={safeURL,readSource,readImage,normalizePhoto,dataURL,page};
