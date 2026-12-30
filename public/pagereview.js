/* PDF.js (Mozilla, 6.5.438, Apache-2.0, see /pdflicense.txt) is only loaded on the editor's device, on demand. */
(()=>{
 'use strict';
 const make=(tag,txt='',cls='')=>{const el=document.createElement(tag);el.textContent=txt;if(cls)el.className=cls;return el};
 const action=(label,fn,kind='')=>{const btn=make('button',label,'gift-button '+kind);btn.type='button';btn.onclick=fn;return btn};
 const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 // All transforms and covers are applied to a separate canvas. The source file
 // remains private. The family never receives the PDF, a CSS mask or an overlay.
 async function pages(file){
  if(file.type==='application/pdf'){
   const pdf=await import('/pdf.min.mjs');
   pdf.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs';
   const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,
    useSystemFonts:true,useWorkerFetch:false,useWasm:false,disableAutoFetch:true,disableStream:true,maxImageSize:50000000});
   let doc;
   try{doc=await task.promise}catch{await task.destroy();throw Error('Could not open this PDF. Check for a password or download a fresh copy.')}
   return {count:doc.numPages,close:()=>task.destroy(),async draw(n,canvas){
    const pg=await doc.getPage(n),plain=pg.getViewport({scale:1});
    const view=pg.getViewport({scale:Math.min(5,2750/Math.max(plain.width,plain.height))});
    canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    await pg.render({canvasContext:ctx,viewport:view,background:'white',annotationMode:pdf.AnnotationMode.ENABLE}).promise;
    pg.cleanup();
   }};
  }
  const img=await createImageBitmap(file);
  return {count:1,close:()=>img.close(),async draw(_,canvas){
   const scale=Math.min(1,2750/Math.max(img.width,img.height));
   canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
   const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  }};
 }
 function choose(slot,options,hint,callback){
  const input=make('input');input.type='search';input.autocomplete='off';input.placeholder=hint;input.setAttribute('aria-label',hint);
  const list=make('div','','sheet-options'),current=make('div','','sheet-choice');
  const replace=action('Change',()=>{current.hidden=true;input.hidden=false;callback(null);input.value='';input.focus()});
  function draw(){
   const q=norm(input.value);const hits=options.filter(s=>norm(s.title+' '+s.info).includes(q)).slice(0,10);
   list.replaceChildren();
   for(const item of hits){
    const opt=action(item.title,()=>{
     const chosen=make('span',item.title);chosen.append(make('small',item.info));
     current.replaceChildren(chosen,replace);current.hidden=false;input.hidden=true;list.replaceChildren();callback(item.raw)
    });
    opt.append(make('small',item.info));list.append(opt)
   }
   if(!hits.length)list.append(make('small',options.length?'No results. Try a shorter name.':'There are no published updates yet. Prepare a draft first.'));
  }
  input.oninput=draw;input.onfocus=draw;
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();list.querySelector('button')?.click()}};
  current.hidden=true;slot.append(input,list,current)
 }
 async function renderCopy(canvas){
  for(const quality of [.92,.84,.72,.62]){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
   if(blob?.size&&blob.size<=2860000)return blob;
  }
  throw Error('This page needs a smaller scan. Please choose a lower-resolution copy.')
 }
 window.reviewSheet=async({item,file,profiles,stories,refresh,request,bring})=>{
  const previous=document.querySelector('#sheet-preview');
  if(previous)return;
  const dialog=make('dialog','','gift-box sheet-preview');dialog.id='sheet-preview';
  dialog.setAttribute('aria-labelledby','sheet-heading');
  dialog.innerHTML=`<header class="sheet-heading"><div><div class="gift-over">Family inbox &nbsp; / &nbsp; Private original</div>
   <h2 id="sheet-heading"></h2></div><button class="gift-button" type="button" data-close>Close</button></header>
   <div class="sheet-main"><section class="sheet-bed" aria-label="Page preview">
    <div class="gift-row sheet-pages"><button type="button" data-prev aria-label="Previous page" class="gift-button">←</button>
    <label>Page <select aria-label="Page number"></select></label><span data-count></span>
    <button type="button" data-next aria-label="Next page" class="gift-button">→</button>
    <button type="button" data-enlarge class="gift-button">Enlarge</button></div>
    <div class="sheet-scroll"><div class="sheet-paper"><canvas aria-label="Page with covers applied"></canvas><div class="sheet-marks"></div></div></div>
   </section><aside class="sheet-side">
    <div class="sheet-feedback" role="status" aria-live="polite">Opening the page on this device…</div>
    <fieldset disabled><legend>Prepare this page</legend>
     <div class="gift-row sheet-mode"><button type="button" class="gift-button" data-tool="view" aria-pressed="true">View</button>
      <button type="button" class="gift-button" data-tool="hide" aria-pressed="false">Cover details</button>
      <button type="button" class="gift-button" data-tool="mark" aria-pressed="false">Mark a name</button></div>
     <p data-help></p><div data-person hidden></div>
     <div class="gift-row"><button type="button" data-undo class="gift-button">Undo</button><small data-total></small></div>
     <button type="button" class="gift-button gift-solid" data-draft>Use page in AI draft</button>
     <small>Check the source and select a person in the editor. Sending the draft is a separate step.</small>
     <details><summary>Attach to a published story</summary>
      <p>Choose the AI update for this record. This copy will appear in the family archive and the story’s sources. Marked names will also link to the page.</p>
      <div data-stories></div>
      <label class="sheet-check"><input type="checkbox"> I checked the names and covered private information. This page is ready for the family.</label>
      <button class="gift-button gift-solid" type="button" data-share disabled>Share this page</button>
     </details>
     <small>The original file stays in the editor’s inbox. Only the current page is copied. Covers are permanent on that copy.</small>
    </fieldset>
   </aside></div>`;
  const $=s=>dialog.querySelector(s),say=msg=>$('.sheet-feedback').textContent=msg;
  $('#sheet-heading').textContent=item.person||'Review a document';document.body.append(dialog);
  const source=make('canvas'),canvas=$('canvas'),paper=$('.sheet-paper'),mask=$('.sheet-marks'),page=$('select'),check=$('.sheet-check input');
  let busy=false,reader,number=1,story,person,tool='view',drag=null,stamp=0,shared=false;
  const byId=new Map(profiles.map(v=>[v.id,v])),history={},dirty=new Set();
  const historyNow=()=>history[number]??=[];
  const ok=()=>{check.checked=false;$('[data-share]').disabled=true};
  function controls(){
   $('fieldset').disabled=busy||!reader;
   $('[data-prev]').disabled=busy||!reader||number<=1;
   $('[data-next]').disabled=busy||!reader||number>=reader.count;
   page.disabled=busy||!reader;
   $('[data-undo]').disabled=!historyNow().length;
   $('[data-share]').disabled=busy||!story||!check.checked||shared;
   $('[data-close]').disabled=busy;
  }
  function move(x,b){Object.assign(x.style,{left:b[0]*100+'%',top:b[1]*100+'%',width:b[2]*100+'%',height:b[3]*100+'%'})}
  function paint(){
   const c=canvas.getContext('2d');c.drawImage(source,0,0);mask.replaceChildren();
   const entries=historyNow();let count=0;
   for(const a of entries){
    const [x,y,w,h]=a.box;
    if(!a.person){c.fillStyle='#101514';c.fillRect(Math.floor(x*canvas.width)-1,Math.floor(y*canvas.height)-1,Math.ceil(w*canvas.width)+3,Math.ceil(h*canvas.height)+3)}
    else {count++;const tag=make('span',byId.get(a.person)?.name,'sheet-tag');move(tag,a.box);mask.append(tag)}
   }
   $('[data-total]').textContent=(entries.length-count)+' covered · '+count+' marked';ok();controls()
  }
  function change(t){
   tool=t;drag=null;
   for(const e of dialog.querySelectorAll('[data-tool]'))e.setAttribute('aria-pressed',String(t===e.dataset.tool));
   $('[data-person]').hidden=t!=='mark';
   $('[data-help]').textContent=t==='hide'?'Drag over each number, signature or other detail that should stay private. A dark rectangle will cover it.':
    t==='mark'?'Choose the relative, then drag around their name. Family members can tap the name to zoom in.':'Check the full page for account numbers, addresses and other private details before using it.';
   paper.classList.toggle('sheet-draw',t!=='view');
  }
  for(const e of dialog.querySelectorAll('[data-tool]'))e.onclick=()=>change(e.dataset.tool);
  const clamp=n=>Math.max(0,Math.min(1,n));
  function at(ev){const r=canvas.getBoundingClientRect();return [clamp((ev.clientX-r.left)/r.width),clamp((ev.clientY-r.top)/r.height)]}
  function rectangle(ev){const [x,y]=at(ev),[a,b]=drag.start;return [Math.min(a,x),Math.min(b,y),Math.abs(a-x),Math.abs(b-y)]}
  paper.onpointerdown=ev=>{
   if(tool==='view'||busy||drag||ev.button!==0||!reader)return;
   if(tool==='mark'&&!person){say('Choose a relative to mark.');return}
   const frame=make('div','','sheet-frame '+tool);mask.append(frame);
   drag={id:ev.pointerId,start:at(ev),frame};paper.setPointerCapture(ev.pointerId);ev.preventDefault()
  };
  paper.onpointermove=ev=>{if(drag?.id===ev.pointerId)move(drag.frame,rectangle(ev))};
  paper.onpointercancel=ev=>{if(drag?.id===ev.pointerId){drag.frame.remove();drag=null}};
  paper.onpointerup=ev=>{
   if(drag?.id!==ev.pointerId)return;const box=rectangle(ev);drag.frame.remove();drag=null;
   if(box[2]<.003||box[3]<.003){say('Drag a little further to make a box.');return}
   if(tool==='mark'&&historyNow().filter(q=>q.person).length>=12){say('You can mark up to twelve names.');return}
   historyNow().push({box,person:tool==='mark'?person.id:null});dirty.add(number);paint();say(tool==='mark'?'Marked '+person.name+'.':'Detail covered on this copy.')
  };
  $('[data-undo]').onclick=()=>{historyNow().pop();dirty.add(number);paint();say('Last change removed.')};
  $('[data-enlarge]').onclick=e=>{const on=paper.classList.toggle('sheet-large');e.target.textContent=on?'Fit':'Enlarge'};
  const close=()=>{if(!busy&&(!dirty.size||confirm('Close and discard unsaved marks and covers?')))dialog.close()};
  $('[data-close]').onclick=close;dialog.oncancel=e=>{e.preventDefault();close()};
  const signout=new MutationObserver(()=>{if(document.getElementById('editor').hidden)dialog.close()});
  signout.observe(document.getElementById('editor'),{attributes:true,attributeFilter:['hidden']});
  dialog.onclose=()=>{stamp++;signout.disconnect();reader?.close();canvas.width=source.width=0;dialog.remove()};
  dialog.showModal();controls();
  async function display(n){
   if(!reader||busy)return;
   busy=true;controls();const j=++stamp;number=n;page.value=String(n);change('view');ok();say('Opening page '+n+'…');
   try{
    await reader.draw(n,source);if(stamp!==j)return;
    canvas.width=source.width;canvas.height=source.height;paint();
    $('.sheet-scroll').scrollTo(0,0);shared=!!item.sheets?.some(s=>s.page===n);
    say(shared?'A copy of this page is already attached. Remove that copy from the inbox to replace it.':'Page '+n+' of '+reader.count+' · Private preview');
    busy=false;controls();
   }catch{if(stamp===j){reader?.close();reader=null;busy=false;controls();canvas.width=0;say('Unable to render the page safely. Please use a JPG or PNG scan.')}}
  }
  page.onchange=()=>display(Number(page.value));$('[data-prev]').onclick=()=>display(number-1);$('[data-next]').onclick=()=>display(number+1);
  choose($('[data-person]'),profiles.map(p=>({title:p.name,info:p.info,raw:p})),'Find a relative',p=>{person=p});
  choose($('[data-stories]'),stories.map(p=>({title:p.title,info:[byId.get(p.person)?.name,new Date(p.published).toLocaleDateString()].filter(Boolean).join(' · '),raw:p})),'Find a story or person',p=>{story=p;ok()});
  check.onchange=controls;
  async function use(publish){
   if(busy||!reader||!dialog.open||publish&&(!check.checked||!story||shared))return;
   busy=true;controls();say('Preparing a clean copy…');
   try{
    const blob=await renderCopy(canvas);
    if(!dialog.open)return;
    if(!publish){
     await window.receiveFamilyRecord(item,new File([blob],'page-'+number+'.jpg',{type:'image/jpeg'}),number);
     dirty.delete(number);if(!dirty.size)dialog.close();else say('Added this page to the draft. Other marked pages are still open.');
    }else{
     const marks=historyNow().filter(m=>m.person);
     const response=await request('sharePage',{id:item.id,page:number,job:story.id,person:story.person,published:story.published,
       confirmed:true,marks,image:await bring(blob)});
     shared=!response.duplicate;dirty.delete(number);
     say(response.duplicate?'This copy is already in the archive.':'Page '+number+' is now attached. Reopen the family site to see it.');
     if(shared)(item.sheets??=[]).push({page:number});ok();await refresh()
    }
   }catch(err){say(err.message||'Could not prepare this page.')}
   finally{busy=false;controls()}
  }
  $('[data-draft]').onclick=()=>use(false);$('[data-share]').onclick=()=>use(true);
  try{
   const f=await file();if(!dialog.open)return;
   reader=await pages(f);if(!dialog.open){reader.close();return}
   for(let i=1;i<=Math.min(2000,reader.count);i++)page.append(new Option(i,i));
   $('[data-count]').textContent='of '+reader.count;await display(1);
  }catch(e){say('Cannot open this preview. '+e.message+' You can still download the original.');controls()}
 };
})();
