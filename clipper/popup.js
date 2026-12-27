'use strict';
const $ = id => document.getElementById(id);
const editor = 'https://the-ancestry.vercel.app/admin';
let source=null, opening=false;

function notice(text='',warn=false){
  $('notice').textContent=text;
  $('notice').hidden=!text;
  $('notice').classList.toggle('warn',warn);
}
function refresh(){
  const text=$('text').value.trim();
  const count=text.match(/\S+/gu)?.length || 0;
  $('count').textContent=count.toLocaleString()+' '+(count===1?'word':'words');
  $('send').disabled=$('copy').disabled=!text||opening;
  $('text').readOnly=opening;
  $('copy-link').disabled=opening;
  $('cta').textContent=opening?'Opening…':'Open draft';
}
function unavailable(reason){
  $('loading').hidden=$('preview').hidden=true;
  $('unavailable').hidden=false;
  $('reason').textContent=reason;
}
async function preview(){
  try{
    const [active]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!active?.id||!/^https?:\/\//.test(active.url||''))throw Error();
    const [row]=await chrome.scripting.executeScript({
      target:{tabId:active.id,frameIds:[0]},world:'ISOLATED',func:readVisibleSource
    });
    const page=row?.result;
    if(page?.reason)return unavailable(page.reason);
    if(!page?.text||!page.url)throw Error();
    source=page;
    $('unavailable').hidden=true;
    $('kind').textContent=page.kind==='selection'?'Selected text':'Visible page text';
    $('url').title=$('url').textContent=page.url;
    $('text').value=page.text;
    if(page.clipped)notice('This is an excerpt. Select a shorter passage if the details you need are missing.',true);
    $('preview').hidden=false;
    $('loading').hidden=true;
    refresh();
  }catch{
    unavailable('This page cannot be clipped. Open a readable webpage and use the toolbar button there.');
  }
}
async function copy(link=false){
  if(!source || opening)return;
  try{
    await navigator.clipboard.writeText(link?source.url:$('text').value.trim());
    notice(link?'Source link copied.':'Text copied. Paste it under Page text and screenshots in the editor.');
  }catch{
    if(link){
      const selection=getSelection();
      selection.selectAllChildren($('url'));
    }else $('text').select();
    notice('Use Ctrl+C or ⌘C to copy the selection.');
  }
}
async function openDraft(){
  if(!source||opening||!$('text').value.trim())return;
  const clip={url:source.url,title:source.title,text:$('text').value.trim(),kind:source.kind};
  if(/\bsk-[\w-]{15,}|\b(?:api[_ -]?key|password|secret|authorization)\s*[:=]/i.test(clip.text)){
    notice('Remove any keys or passwords before continuing.',true);
    return;
  }
  opening=true;
  notice();refresh();
  try{
    // Creating an inactive tab keeps the popup open. No clip data travels in a
    // URL, a network request, extension storage or a background process.
    const tab=await chrome.tabs.create({url:editor+'#clip',active:false});
    const send=message=>chrome.tabs.sendMessage(tab.id,message,{frameId:0});
    const until=Date.now()+16000;
    let ready=false;
    while(Date.now()<until){
      await new Promise(resolve=>setTimeout(resolve,180));
      if(await send({type:'ready'}).catch(()=>false)){ready=true;break}
    }
    if(!ready||!(await send({type:'deliver',clip})))throw Error();
    await chrome.tabs.update(tab.id,{active:true});
    window.close();
  }catch{
    notice('The editor could not accept the draft. Copy the source link and text into the editor instead.',true);
    opening=false;refresh();
  }
}
$('close').onclick=()=>window.close();
$('editor').onclick=()=>chrome.tabs.create({url:editor});
$('text').oninput=()=>{notice();refresh()};
$('copy-link').onclick=()=>copy(true);
$('copy').onclick=()=>copy();
$('send').onclick=openDraft;
preview();
