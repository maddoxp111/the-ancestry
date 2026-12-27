'use strict';

// Preview a file selected by the administrator. Never resolve a URL from the
// document, submit a form, run page scripts or save the file to disk.
const {problem}=require('./security');
const MAX_BYTES=3000000, MAX_PAGES=48, MAX_TEXT=48000;
const invalid='Choose a readable PDF, plain text or saved HTML file.';
const empty='No usable text was found. Choose a document with readable text or add screenshots.';
const credentials='Remove passwords, API keys and access tokens before importing this document.';
const secret=/\b(?:sk-[a-z\d_-]{16,}|eyJ[\w-]{10,}\.[\w-]{8,}\.[\w-]{8,}|(?:bearer|basic)\s+[\w.=+\/-]{15,}|(?:pass(?:word|code|wd)|api[ _-]?key|(?:refresh|access|auth|csrf|oauth)[ _-]?token|authorization|client[ _-]?secret|cookie|session[_-]?id)["']?\s*[:=])|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
const privateField=/^(?:contact(?: info(?:rmation)?)?|e-?mail(?: address)?|(?:office|home|mobile|work|postal|street|mailing)?\s*(?:phone(?: number)?|address|telephone|fax)|(?:driver.s? licen[cs]e|social security|passport|credit card|account|employee|student|member|credential|tax|registration|national|license)\s*(?:number|no\.?|id|#)?\s*[:#]|ssn\b|date of birth\b|DOB\b)(?:$|\s|[:.])/i;
const noise=/^(?:[|·•–—,./\s-]+|(?:page\s+)?\d{1,3}\s*(?:\/|of)\s*\d{1,3}|page \d+|(?:\(\d+\)\s*)?(?:\(linkedin\)|home|my network|connect|jobs|messaging|notifications|sign in|log in|sign up|join now|follow|send message|message|more|share|reply|like|repost|show (?:all|more|less)|see more|skip to (?:main content|search)|go back|save as pdf|open to|add profile section|resources)|[\d.,]+[kmb+]*\s+(?:connections?|followers?|following|likes?|reposts?|views?)|(?:\d{1,2}[/.\-]){2}\d{2,4},?\s+\d{1,2}:\d\d\s*(?:am|pm)?)$/i;
const injection=/(?:ignore|override|disregard|forget).{0,44}(?:instructions?|system prompt|previous rules)|<\/?(?:system|assistant|developer|script|iframe|tool)\b/i;
const comparable=s=>s.toLowerCase().trim();
const normalize=s=>s.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,'').replace(/\s+/g,' ').trim();

function cleanLine(raw){
  let text=normalize(raw);
  if(secret.test(text))throw problem(credentials);
  if(!text||noise.test(text)||injection.test(text)||privateField.test(text))return '';
  text=text
    .replace(/(?:\b(?:https?:\/\/|www\.|(?:linkedin|instagram|facebook|twitter)\.com\/|mailto:|tel:)\S+|[\p{L}\p{N}.+_%-]{1,72}@[\p{L}\p{N}.-]{1,128}\.[\p{L}]{2,30}|(?:^|\s)@[\w.]+)/giu,' ')
    .replace(/\b\d{3}[- ]?\d\d[- ]?\d{4}\b|\b(?:\d[ .-]?){13,19}\b/g,' ')
    .replace(/(?:\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b(?:\s*(?:ext\.?|x)\s*\d+)?|\+\d(?:[ ().-]*\d){7,14}\b/g,' ')
    .replace(/\b(?:p\.?\s*o\.?\s+box\s+\d+|\d{1,6}\s+(?:[\p{L}\d.'’-]+\s+){1,5}(?:street|st|road|rd|avenue|ave|drive|dr|boulevard|blvd|highway|hwy|court|ct|lane|ln|parkway|pkwy|(?<!first |second |third |fourth |fifth )place|pl|circle|terrace)\b\.?)(?:\s*,?\s*(?:apt\.?|unit|suite|#)\s*[\w-]+)?/giu,' ')
    .replace(/\b(?:ssn|passport|tax id|credential id|student id|employee id|member id|licen[cs]e (?:id|number)|account (?:id|number))\s*[:#-]?\s*[a-z\d-]{4,}\b/gi,' ')
    .replace(/\s+[|·–—-]\s+(?:linkedin|instagram)\s*$/i,'')
    .replace(/\s+/g,' ').trim();
  return noise.test(text)||privateField.test(text)?'':text;
}

function decode(type,data){
  if(!['pdf','txt','html'].includes(type)||typeof data!=='string'||!data.length)throw problem(invalid);
  if(data.length>4*Math.ceil(MAX_BYTES/3))throw problem('Choose a file smaller than 3 MB.',413);
  const bytes=Buffer.from(data,'base64');
  if(!bytes.length||bytes.toString('base64')!==data)throw problem(invalid);
  if(type==='pdf'){
    if(!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))throw problem(invalid);
    return bytes;
  }

  const start=bytes.length>1?bytes.readUInt16LE(0):0;
  let text;
  try{
    const encoding=start===0xfeff?'utf-16le':start===0xfffe?'utf-16be':'utf-8';
    text=new TextDecoder(encoding,{fatal:true}).decode(bytes);
  }catch{throw problem('Save the document as UTF-8 text, HTML or PDF and try again.')}
  if(/[\x00-\x08\x0e-\x1f]/.test(text)||text.startsWith('%PDF-'))throw problem(invalid);
  return text;
}

// Retain text from the main article or profile in document order. Saved pages
// often include a second, unrelated profile in the sidebar and messaging UI.
const excluded='head,script,style,template,noscript,form,object,embed,iframe,canvas,svg,video,audio,textarea,select,button,dialog,nav,aside,footer,menu,details:not([open]),[hidden],[inert],[aria-hidden="true" i],[role=navigation],[role=dialog],[role=menu],[role=complementary],[contenteditable],.sr-only,.visually-hidden,.hidden,.d-none,.is-hidden,.invisible,.authwall,.comments-list,.people-also-viewed,.profile-activity,.contact-info,.suggested-profiles,.similar-profiles,.msg-overlay-list-bubble,.msg-overlay-conversation-bubble,[data-test-id*="browsemap"]';
const blocks=new Set('article section div p header h1 h2 h3 h4 h5 h6 li dt dd pre blockquote tr td th br hr figcaption'.split(' '));
const hidden=/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:collapse|hidden)|opacity\s*:\s*0(?:\.0*)?)(?:\s*!important)?\s*(?:;|$)/i;
function htmlText(source){
  const $=require('cheerio').load(source);
  // Only simple class or id rules are read. Do not interpret CSS selectors
  // from the document or resolve linked stylesheets, embedded assets or fonts.
  const suppressed=new Set();
  $('style').each((_,style)=>{
    for(const rule of $(style).text().split('}')){
      const pos=rule.lastIndexOf('{');
      if(pos<0||!hidden.test(rule.slice(pos+1)))continue;
      for(const token of rule.slice(0,pos).split(',')){
        if(/^[.#][\w-]{1,96}$/.test(token.trim()))suppressed.add(token.trim());
      }
    }
  });
  $(excluded).remove();
  if(suppressed.size)$('[id],[class]').each((_,node)=>{
    const {id='',class:names=''}=node.attribs;
    if(suppressed.has('#'+id)||names.split(/\s+/).some(c=>suppressed.has('.'+c)))$(node).remove();
  });
  $('[style]').each((_,node)=>{if(hidden.test(node.attribs.style))$(node).remove()});
  const root=$('main,[role=main]').first()[0]||$('article').first()[0]||$('body')[0];
  if(!root)throw problem(empty);
  const stack=[root],pieces=[];
  while(stack.length){
    const node=stack.pop();
    if(!node){pieces.push('\n');continue}
    if(node.type==='text'){pieces.push(node.data);continue}
    if(node.type!=='tag')continue;
    if(node.name==='span'&&node.prev?.type==='tag')pieces.push(' ');
    if(blocks.has(node.name)){pieces.push('\n');stack.push(null)}
    for(let i=node.children.length-1;i>=0;i--)stack.push(node.children[i]);
  }
  return pieces.join('');
}

function collector(){
  const output=[],headers=new Set();
  let size=0,truncated=false;
  function add(text){
    const lines=text.split(/[\r\n\f\u2028\u2029]+/);
    let first=true;
    for(const raw of lines){
      const line=cleanLine(raw);
      if(!line)continue;
      const key=comparable(line);
      if(first&&/^(?:linkedin|instagram|twitter|facebook)$/i.test(line))continue;
      if(first){
        first=false;
        if(headers.has(key))continue;
        headers.add(key);
      }
      if(output.length&&key===comparable(output.at(-1)))continue;
      const free=MAX_TEXT-size-(output.length?1:0);
      if(line.length>free){
        if(free>0)output.push(line.slice(0,free).replace(/[\uD800-\uDBFF]$/,'').trimEnd());
        truncated=true;return false;
      }
      size+=line.length+(output.length?1:0);
      output.push(line);
    }
    return true;
  }
  function finish(pages,limited=false){
    const text=output.join('\n').trim();
    if(!/\p{L}/u.test(text)||/^(?:sign in to (?:view|see)|access denied|this (?:account|profile) is private|just a moment|verify (?:that )?you are human)/i.test(text))throw problem(empty);
    return {text,pages,truncated:truncated||limited};
  }
  return {add,finish};
}

async function pdfText(bytes,output){
  // The serverless runtime can disable synchronous require() of ES modules.
  // Load the same module as the public URL reader, only for PDF uploads.
  const {getDocumentProxy}=await import('unpdf').catch(()=>{
    throw problem('The PDF reader is temporarily unavailable. Try a saved HTML page, plain text or screenshots.',503);
  });
  const pdf=await getDocumentProxy(new Uint8Array(bytes),{
    isEvalSupported:false,disableFontFace:true,useSystemFonts:false,useWorkerFetch:false,
    disableAutoFetch:true,disableStream:true,disableRange:true,useWasm:false,enableXfa:false,verbosity:0
  });
  try{
    let remaining=512000;
    for(let i=1;i<=Math.min(pdf.numPages,MAX_PAGES);i++){
      const page=await pdf.getPage(i),parts=[];
      try{
        let lastX=null,lastY=null;
        for await(const chunk of page.streamTextContent()){
          for(const item of chunk.items){
            if(typeof item.str!=='string')continue;
            remaining-=item.str.length+1;
            if(remaining<0)break;
            const [x,y]=item.transform.slice(4);
            // PDF glyph runs can split a date, a word or two adjacent columns.
            if(lastY!==null&&(Math.abs(y-lastY)>3||x-lastX>24))parts.push('\n');
            else if(lastX!==null&&x-lastX>1)parts.push(' ');
            parts.push(item.str);
            lastX=x+item.width;lastY=y;
            if(item.hasEOL){parts.push('\n');lastX=lastY=null}
          }
          if(remaining<0)break;
        }
      }finally{page.cleanup()}
      if(!output.add(parts.join(''))||remaining<0)return output.finish(pdf.numPages,true);
    }
    return output.finish(pdf.numPages,pdf.numPages>MAX_PAGES);
  }finally{await pdf.loadingTask.destroy()}
}

async function readDocument(input){
  const {type,data}=input||{};
  const file=decode(type,data),output=collector();
  try{
    if(type==='pdf')return await pdfText(file,output);
    const html=type==='html'||/<(?:!doctype\s+html|html|body|main|article|script|style|form)\b/i.test(file);
    output.add(html?htmlText(file):file);
    return output.finish(1);
  }catch(e){
    if(e.publicMessage)throw e;
    if(e.name==='PasswordException')throw problem('This PDF requires a password. Choose an unlocked copy or add screenshots.');
    throw problem(invalid);
  }
}
module.exports={readDocument};
