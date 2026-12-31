'use strict';
(() => {
 const $ = id => document.getElementById(id);
 const dialog = $('details');
 const body = $('body');
 const modes = [...document.querySelectorAll('[data-mode]')];
 const labels = {links:'Source link',note:'Family note',edit:'Biography edit',photo:'Family photo'};
 const states = {
  waiting:['Waiting for key','key'], queued:['Queued','time'], working:['Processing','spark'],
  source:['Needs source','upload'], review:['Needs review','warn'], published:['Published','tick'], failed:['Failed','warn'], duplicate:['Already covered','tick'], undone:['Undone','back']
 };
 const openStates = ['waiting','working','queued'];
 const variants = {
  links:['Context','Names, dates or details that help identify the right person','For a batch, this context applies to every link.',3],
  note:['Family note','Describe what happened, when it happened and any details to preserve. You can also paste an excerpt here.','AI turns the note into a profile update and relevant timeline entries.',7],
  edit:['Editing instructions','Describe the correction or how the biography should change. Include any facts the editor should keep.','Use this for corrections to the biography. Check the existing text first if needed.',6],
  photo:['Photo details','Describe the person, place and occasion. Include a date if you know it.','AI writes the caption from your description. Identify people by name.',4]
 };
 function el(tag,cls='',text=''){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==''&&text!=null)node.textContent=text;
  return node;
 }
 function icon(id,cls='icon'){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class',cls);
  svg.setAttribute('aria-hidden','true');
  const use=document.createElementNS(svg.namespaceURI,'use');
  use.setAttribute('href','#'+id);
  svg.append(use);
  return svg;
 }
 function button(label,cls,fn,ic){
  const b=el('button',cls,label);
  b.type='button';
  if(ic)b.prepend(icon(ic));
  b.addEventListener('click',fn);
  return b;
 }
 function webAddress(value){
  try{
   const u=new URL(value);
   return /^https?:$/.test(u.protocol)&&!u.username&&!u.password&&u.hostname?u:null;
  }catch{return null}
 }
 function link(label,url){
  const u=webAddress(url);
  if(!u)return el('span','',label);
  const a=el('a','source-link',label||u.hostname);
  a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';
  return a;
 }
 function error(id,message=''){
  const node=$(id);
  node.textContent=message;
  node.hidden=!message;
  if(message)node.scrollIntoView({block:'nearest'});
 }
 let toastTimer;
 function toast(message,activity=false){
  const t=$('toast');
  clearTimeout(toastTimer);
  t.replaceChildren(el('span','',message));
  if(activity)t.append(button('View','',()=>{
   t.hidden=true;
   $('activity').scrollIntoView({block:'start'});
   $('filter').focus({preventScroll:true});
  }));
  t.hidden=false;
  toastTimer=setTimeout(()=>{t.hidden=true},activity?7000:4100);
 }
 const cleanText=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 let profiles=[],directory=new Map(),jobs=[],model='',configured=false,storageReady=false;
 let signedIn=false,generation=0,mode='links',pending=false,uploading=false;
 let pollTimer,pollVersion=0,dialogVersion=0,dialogBusy=false,currentJob=null,limit=20,photoVersion=0,bioVersion=0,screenVersion=0,preparing=false;
 const blankDraft=()=>({text:'',person:'',query:'',links:'',photo:'',photoYear:'',positions:[],sourceText:'',screens:[],sourceKind:'',sourceInfo:'',resume:''});
 let incoming=null;
 const drafts={};
 for(const name of Object.keys(labels))drafts[name]=blankDraft();

 // Never persist the password, key, archive roster or private submissions in web storage.
 async function request(action,data={}){
  const epoch=generation;
  let response;
  try{
   response=await fetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({action,...data})});
  }catch{throw new Error('Connection interrupted. Check Activity before sending the same update again.')}
  const result=await response.json().catch(()=>null);
  if(epoch!==generation)throw new Error('Your session changed. Sign in again.');
  if(!response.ok||!result||result.error){
   if(response.status===401&&action!=='login'){
    lock(signedIn?'Sign in again to continue.':'');
   }
   const message=action==='login'&&response.status===401?'That password didn’t match. Try again.':
    response.status===429?'Please wait a minute and try again.':
    typeof result?.error==='string'?result.error:
    response.status===413?'That submission is too large. Try a smaller file or fewer links.':'The archive did not respond. Try again shortly.';
   throw Object.assign(new Error(message),{status:response.status});
  }
  return result;
 }

 // Search is local after sign-in. An explicit pick, not just typed text, determines the profile.
 function createPicker(mount,id,changed){
  const root=el('div','picker');
  const line=el('div','label-line');
  const label=el('label','','Person');label.htmlFor=id;
  const helper=el('span','meta');
  line.append(label,helper);
  const wrap=el('div','picker-input'),field=el('input'),list=el('div','options');
  const info=el('p','help');
  info.id=id+'-info';
  field.id=id;field.type='text';field.autocomplete='off';field.spellcheck=false;
  field.setAttribute('role','combobox');
  field.setAttribute('aria-autocomplete','list');
  field.setAttribute('aria-expanded','false');
  field.setAttribute('aria-describedby',info.id);
  list.id=id+'-options';list.hidden=true;
  list.setAttribute('role','listbox');list.setAttribute('aria-label','Matching profiles');
  field.setAttribute('aria-controls',list.id);
  let selected='',hits=[],index=-1,optional=false,hint='';
  const clear=button('','round',()=>{
   set('');changed();field.focus();show();
  },'close');
  clear.setAttribute('aria-label','Clear person');
  wrap.append(icon('member'),field,clear);
  root.append(line,wrap,list);mount.append(root,info);
  function hide(){
   index=-1;hits=[];
   field.setAttribute('aria-expanded','false');field.removeAttribute('aria-activedescendant');
   list.hidden=true;list.replaceChildren();
  }
  function styles(){
   clear.hidden=!field.value;
   wrap.classList.toggle('chosen',!!selected);
   const person=directory.get(selected);
   info.textContent=person?person.info||'':hint;
   info.hidden=!info.textContent;
  }
  function set(person,query=''){
   hide();
   selected=directory.has(person)?person:'';
   field.value=directory.get(selected)?.name||query;
   styles();
  }
  function pick(i){
   if(!hits[i])return;
   const next=hits[i].id;
   set(next);changed();field.focus({preventScroll:true});
  }
  function activate(i){
   if(!hits.length)return;
   index=(i+hits.length)%hits.length;
   for(const [n,row] of [...list.children].entries()){
    row.setAttribute('aria-selected',String(n===index));
    if(n===index){
     field.setAttribute('aria-activedescendant',row.id);
     row.scrollIntoView({block:'nearest'});
    }
   }
  }
  function show(){
   const raw=selected?'':cleanText(field.value),words=raw.split(/\s+/).filter(Boolean);
   const weighted=profiles.filter(p=>words.every(w=>p.search.includes(w)));
   const score=p=>p.simple===raw?0:p.simple.startsWith(raw)?1:p.simple.includes(raw)?2:3;
   if(raw)weighted.sort((a,b)=>score(a)-score(b));
   hits=weighted.slice(0,60);
   index=-1;list.replaceChildren();
   field.setAttribute('aria-expanded','true');field.removeAttribute('aria-activedescendant');
   for(const [i,p] of hits.entries()){
    const row=el('div'),copy=el('span','option-copy',p.name);
    row.id=id+'-opt-'+i;row.setAttribute('role','option');row.setAttribute('aria-selected','false');
    if(p.info)copy.append(el('small','',p.info));
    const initials=p.name.split(/\s+/).filter(Boolean);
    row.append(el('span','initial',((initials[0]?.[0]||'')+(initials.length>1?initials.at(-1)[0]:'')).toUpperCase()),copy);
    row.onmousedown=e=>e.preventDefault();
    row.onclick=()=>pick(i);
    list.append(row);
   }
   if(!hits.length)list.append(el('p','help','No matching profile. Try a different spelling.'));
   if(weighted.length>hits.length)list.append(el('p','help','Keep typing to narrow the results.'));
   const rect=wrap.getBoundingClientRect();
   list.classList.toggle('above',window.innerHeight-rect.bottom<240&&rect.top>285);
   list.hidden=false;list.scrollTop=0;
  }
  field.oninput=()=>{selected='';styles();changed();show()};
  field.onfocus=()=>{if(!selected)show();else field.select()};
  field.onclick=()=>{if(list.hidden){if(selected)field.select();show()}};
  field.onkeydown=e=>{
   if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();hide();return}
   if(e.key==='Tab'){hide();return}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();if(list.hidden)show();
    activate(e.key==='ArrowDown'?index+1:index<0?hits.length-1:index-1);return;
   }
   if(e.key==='Enter'&&!list.hidden){
    e.preventDefault();
    if(index>=0)pick(index);
    else if(hits.length===1)pick(0);
    else if(hits.length)activate(0);
   }
  };
  field.onblur=()=>setTimeout(()=>{if(document.activeElement!==field)hide()},160);
  function options(opts){
   optional=opts.optional;
   hint=opts.help||'';
   label.textContent=opts.label||'Person';
   helper.textContent=optional?'Optional':'Required';
   field.placeholder=opts.placeholder||(optional?'Match each link automatically':'Search by name');
   field.setAttribute('aria-required',String(!optional));
   styles();
  }
  function validate(){
   if(!selected&&(!optional||field.value.trim())){
    field.focus();show();throw new Error(optional?'Select a matching profile or clear the field to match automatically.':'Select a person from the list first.');
   }
   return selected;
  }
  return {set,options,validate,field,hide,get value(){return selected}};
 }
 const target=createPicker($('target'),'person',()=>{hideBio();drafts[mode].person=target.value;if(mode==='photo'){photoPicker.set('');drawPositions()}buttons()});

 function closeDialog(){
  dialogVersion++;currentJob=null;dialogBusy=false;
  dialog.close();body.replaceChildren();$('dismiss').disabled=false;
 }
 function lock(message=''){
  if(signedIn){incoming=null;$('clip-waiting').hidden=true}
  signedIn=false;screenVersion++;preparing=false;generation++;pollVersion++;photoVersion++;bioVersion++;
  clearTimeout(pollTimer);clearTimeout(toastTimer);$('toast').hidden=true;
  closeDialog();
  directory.clear();profiles=[];jobs=[];model='';configured=false;storageReady=false;pending=false;uploading=false;
  for(const name of Object.keys(labels))drafts[name]=blankDraft();
  $('feed').replaceChildren();$('editor').hidden=true;$('loading').hidden=true;$('gate').hidden=false;
  $('login').reset();$('password').type='password';$('show-pass').textContent='Show';$('show-pass').setAttribute('aria-pressed','false');
  $('filter').value='all';$('refresh').disabled=false;limit=20;
  $('links-input').value='';$('context').value='';$('photo-input').value='';
  error('feed-error');error('login-error',message);
  switchMode('links',false);
 }
 async function start(){
  const epoch=generation;
  try{
   const data=await request('status');
   if(!Array.isArray(data.people))throw new Error('The profile index is unavailable. Please try again.');
   profiles=data.people.map(p=>({...p,simple:cleanText(p.name),search:cleanText(p.name+' '+(p.info||''))}));
   directory=new Map(profiles.map(p=>[p.id,p]));
   signedIn=true;storageReady=data.storage!==false;
   $('loading').hidden=true;$('gate').hidden=true;$('editor').hidden=false;
   applyState(data);switchMode('links',false);receiveClip();schedule();
   const jobLink=/^#job-([0-9a-f]{32})$/.exec(location.hash);
   const guide=location.hash==='#clipper';
   if(jobLink||guide){
    history.replaceState(null,'',location.pathname);
    if(guide)clipGuide();
    else if(jobs.some(job=>job.id===jobLink[1]))showJob(jobLink[1]);
    else toast('This import is no longer in Activity.');
   }
  }catch(e){
   if(epoch===generation)lock(e.status===401?'':e.message);
  }
 }
 $('show-pass').onclick=()=>{
  const input=$('password'),show=input.type==='password';
  input.type=show?'text':'password';$('show-pass').textContent=show?'Hide':'Show';
  $('show-pass').setAttribute('aria-pressed',String(show));
 };
 $('login').onsubmit=async ev=>{
  ev.preventDefault();
  const submit=ev.currentTarget.querySelector('[type=submit]');
  if(submit.disabled)return;
  submit.disabled=true;error('login-error');
  const password=$('password').value;
  $('password').value='';
  try{
   await request('login',{password});
   $('gate').hidden=true;$('loading').hidden=false;
   await start();
  }catch(e){error('login-error',e.message);$('password').focus()}
  finally{submit.disabled=false}
 };
 $('signout').onclick=async()=>{
  if(pending||dialogBusy)return;
  if(!confirm('Sign out of the editor and family archive in this browser? Unsent drafts will be cleared.'))return;
  $('signout').disabled=true;
  try{
   await request('logout');
   try{localStorage.setItem('archive-lock',String(Date.now()))}catch{}
   lock();
  }
  catch(e){if(signedIn)toast(e.message)}
  finally{$('signout').disabled=false}
 };

 function buttons(){
  $('fields').disabled=pending;
  $('submit').disabled=pending||uploading||preparing||!storageReady||!$('game-panel').hidden;
  for(const tab of modes)tab.disabled=pending;
  $('settings').disabled=pending;$('connect').disabled=pending;
  $('signout').disabled=pending;
  const label={links:'Send to AI',note:'Send to AI',edit:'Send edit to AI',photo:'Send photo to AI'};
  const count=links().length;
  $('read-file').disabled=preparing;
  $('clip-guide').disabled=preparing;
  $('source-text').readOnly=preparing;
  $('source-summary').hidden=!drafts.links.sourceInfo;
  $('source-summary').textContent=drafts.links.sourceInfo;
  $('attach').disabled=preparing||drafts.links.screens.length>=4||!$('game-panel').hidden;
  $('pick-highlight').disabled=$('attach').disabled;
  const n=count-new Set(links().map(linkGroup)).size;
  $('combined').hidden=!n;
  $('combined').textContent=n?'These links include multiple views of the same profile. They will be read together.':'';
  $('screen-count').textContent=preparing?'Preparing…':drafts.links.screens.length?drafts.links.screens.length+' / 4':'Up to 4';
  $('check-links').hidden=!count||count>30||mode!=='links';
  $('cta').textContent=pending?'Queuing…':uploading&&mode==='photo'?'Preparing…':!configured?'Queue update':mode==='links'&&count>1?'Send '+count+' links':label[mode];
  $('count').textContent=count?count+' / 30':'Up to 30';
  $('count').classList.toggle('invalid',count>30);
  $('show-bio').disabled=!target.value;
 }
 function hideBio(){
  bioVersion++;
  $('existing').hidden=true;$('existing').textContent='';
  $('show-bio').setAttribute('aria-expanded','false');$('show-bio').textContent='View current biography';
 }
 // Marks come exclusively from the editor. They are sent as relative
 // coordinates and profile references, separate from AI-authored text.
 const photoPicker=createPicker($('also-in-frame'),'in-frame',()=>drawPositions());
 photoPicker.options({optional:true,label:'Mark another person',placeholder:'Search the family'});
 const focusPerson=()=>photoPicker.value||(photoPicker.field.value.trim()?'':target.value);
 const photoArea=$('mark-picture'),preview=$('preview'),areaSize=$('mark-size');
 const clamp=(v,max=1)=>Math.max(0,Math.min(v,max));
 function drawPositions(){
  const id=focusPerson();
  const name=directory.get(id)?.name;
  const entries=drafts.photo.positions,selected=entries.find(q=>q.person===id);
  $('mark-ready').textContent=name?(selected?'Adjusting the label for ':'Tap the photo to mark ')+name+'.':'Choose a name before marking a face.';
  photoArea.setAttribute('aria-label',name?'Position the label for '+name:'Select a person to place a label');
  areaSize.disabled=!id;
  if(selected&&preview.naturalWidth){
   areaSize.value=Math.round(100*selected.box[2]*preview.naturalWidth/Math.min(preview.naturalWidth,preview.naturalHeight));
  }
  const boxes=$('photo-boxes'),list=$('marked-people');boxes.replaceChildren();list.replaceChildren();
  for(const entry of entries){
   const [x,y,w,h]=entry.box,p=directory.get(entry.person);
   if(!p)continue;
   const marker=el('span',entry.person===id?'selected':'');
   Object.assign(marker.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
   boxes.append(marker);
   const row=el('div');
   const pick=button(p.name,'text',()=>{
    photoPicker.set(entry.person===target.value?'':entry.person);drawPositions();photoArea.focus();
   });
   pick.setAttribute('aria-pressed',String(id===entry.person));
   const remove=button('Remove','text',()=>{
    drafts.photo.positions=entries.filter(item=>item.person!==entry.person);drawPositions();photoArea.focus();
   });
   remove.setAttribute('aria-label','Remove label for '+p.name);row.append(pick,remove);list.append(row);
  }
 }
 function position(x,y){
  const person=focusPerson(),{naturalWidth:w,naturalHeight:h}=preview;
  if(!person||!w||!h||pending||mode!=='photo')return;
  const side=Math.min(w,h)*Number(areaSize.value)/100;
  const dx=side/w,dy=side/h;
  const box=[clamp(x-dx/2,1-dx),clamp(y-dy/2,1-dy),dx,dy];
  const list=drafts.photo.positions,tag=list.find(q=>q.person===person);
  if(tag)tag.box=box;else list.push({person,box});
  drawPositions();
 }
 photoArea.onclick=e=>{
  if(!focusPerson()){photoPicker.field.focus();return}
  const rect=preview.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  if(e.detail===0){if(!drafts.photo.positions.some(t=>t.person===focusPerson()))position(.5,.5);return}
  position((e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height);
 };
 function moveMark(dx,dy,resize=false){
  const tag=drafts.photo.positions.find(q=>q.person===focusPerson());
  if(!tag&&resize)return;
  const [x,y,w,h]=tag?.box||[.5,.5,0,0];
  position(x+w/2+dx,y+h/2+dy);
 }
 photoArea.onkeydown=e=>{
  const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(!Object.hasOwn(steps,e.key))return;
  e.preventDefault();moveMark(...steps[e.key].map(x=>x*(e.shiftKey ? .04 : .008)));
 };
 areaSize.oninput=()=>moveMark(0,0,true);
 $('photo-year').oninput=()=>drafts.photo.photoYear=$('photo-year').value.trim();
 preview.onload=drawPositions;
 function photoView(){
  const photo=drafts.photo.photo;
  $('album-placement').hidden=!photo;
  $('photo-field').classList.toggle('has-photo',!!photo);
  $('photo-year').value=drafts.photo.photoYear;
  photoPicker.set('');areaSize.value=18;
  if(photo)preview.src=photo;else preview.removeAttribute('src');
  drawPositions();
  $('photo-label').textContent=uploading?'Preparing your photo…':photo?'Choose another photo':'Choose a photo or drop it here';
 }
 function switchMode(next,save=true){
  if(pending)return;
  closeGameStill();
  resetReport();
  if(save){
   const old=drafts[mode];
   old.text=$('context').value;old.person=target.value;old.query=target.field.value;
   if(mode==='links')old.links=$('links-input').value;
  }
  hideBio();error('compose-error');
  mode=next;
  const draft=drafts[mode];
  for(const tab of modes)tab.setAttribute('aria-pressed',String(tab.dataset.mode===mode));
  $('link-field').hidden=mode!=='links';$('photo-field').hidden=mode!=='photo';$('bio-field').hidden=mode!=='edit';
  $('links-input').value=drafts.links.links;
  $('source-text').value=drafts.links.sourceText;
  $('links-input').rows=drafts.links.sourceText?2:4;
  $('source-text').rows=drafts.links.sourceText?8:5;
  if(!drafts.links.screens.length&&!drafts.links.sourceText)$('extra').open=false;
  drawScreens();
  personRequirement();
  target.set(draft.person,draft.query);
  const [caption,placeholder,tip,rows]=variants[mode];
  $('context-label').textContent=caption;$('context-meta').textContent=mode==='links'?'Optional':'Required';
  $('context').placeholder=placeholder;$('context').value=draft.text;$('context').rows=rows;
  $('context-help').textContent=tip;
  photoView();buttons();
 }
 $('show-bio').onclick=async()=>{
  if(!$('existing').hidden){hideBio();return}
  if(!target.value)return;
  const stamp=++bioVersion;
  $('existing').hidden=false;$('existing').textContent='Opening biography…';
  $('show-bio').textContent='Hide biography';$('show-bio').setAttribute('aria-expanded','true');
  try{
   const result=await request('person',{person:target.value});
   if(stamp===bioVersion)$('existing').textContent=result.bio||'This profile has no biography yet.';
  }catch(e){if(stamp===bioVersion)$('existing').textContent=e.message}
 };
 for(const tab of modes)tab.onclick=()=>switchMode(tab.dataset.mode);
 function clearDraft(){
  if(mode==='photo'){photoVersion++;uploading=false;$('photo-input').value=''}
  if(mode==='links'){screenVersion++;preparing=false;$('screens').value='';$('doc-file').value=''}
  drafts[mode]=blankDraft();
  switchMode(mode,false);
 }
 $('compose').onreset=e=>{e.preventDefault();clearDraft()};
 const links=()=>[...new Set($('links-input').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];
 function linkGroup(raw){
  const u=webAddress(raw);
  if(!u)return raw;
  const id=/^\/(?:profile)\/(\d+)(?:\/|$)/i.exec(u.pathname);
  if(/^(?:www\.|m\.)?hudl\.com$/i.test(u.hostname)&&id)return 'hudl:'+id[1];
  return raw;
 }
 function hasEvidence(){return !!(drafts.links.sourceText.trim()||drafts.links.screens.length)}
 function personRequirement(){
  target.options({optional:mode==='links'&&!hasEvidence(),help:mode==='links'?(hasEvidence()?'Choose the person shown in your source.':'For namesakes, choose a person. Your selection applies to all links.'):''});
 }
 function openExtra(){
  $('extra').open=true;
  $('source-text').focus();
 }
 function canResume(j){
  return j.mode==='links'&&j.url&&['source','failed'].includes(j.status)&&!j.hasText&&!j.screenCount&&!j.result;
 }
 function sameSource(a,b){
  const key=raw=>{
   const u=webAddress(raw);
   if(!u)return '';
   const domain=u.hostname.replace(/^(www|m|mobile)\./,'');
   let path=u.pathname.replace(/\/+$/,'');
   if(domain==='linkedin.com'&&/^\/in\/[^/]+/i.test(path))return domain+path.split('/').slice(0,3).join('/').toLowerCase();
   if(domain==='instagram.com'&&/^\/(?:p|reel)\//.test(path))return domain+path;
   if(['x.com','twitter.com'].includes(domain)&&/\/status\/\d+/.test(path))return 'post:'+path.match(/\/status\/(\d+)/)[1];
   for(const k of [...u.searchParams.keys()])if(/^(?:utm_.*|fbclid|gclid|trk|igsh|igshid|trackingid)$/i.test(k))u.searchParams.delete(k);
   u.searchParams.sort();
   return domain+path+u.search;
  };
  const first=key(a);
  return !!first&&first===key(b);
 }
 function resumeJob(job){
  if(pending||preparing||uploading)return false;
  const previous=mode==='links'?$('links-input').value||$('context').value:drafts.links.links||drafts.links.text;
  if((previous||hasEvidence())&&!confirm('Replace your unsent link draft?'))return false;
  closeDialog();
  if(mode!=='links')switchMode('links');
  drafts.links={...blankDraft(),links:job.url,person:job.person||'',text:job.context||'',resume:canResume(job)?job.id:''};
  switchMode('links',false);
  $('compose').scrollIntoView({block:'start'});
  return true;
 }
 function clipGuide(){
  openDialog('Browser clipper');
  const install=el('a','primary clip-download','Download clipper for Chrome or Edge');
  install.href='/ancestors-clipper.zip';
  install.download='ancestors-clipper.zip';
  install.prepend(icon('links'));
  const steps=el('ol','clip-steps');
  for(const s of [
   'Download the ZIP and extract it on your computer.',
   'Open chrome://extensions or edge://extensions, enable Developer mode, then choose Load unpacked. Select the extracted folder containing manifest.json.',
   'Open a page you have permission to share. Expand the sections you want, or highlight specific text. Open The Ancestors clipper from Extensions.',
   'Review the selection and send it to the editor. Check the person, then choose Send to AI. An existing blocked link will be matched when possible.'
  ])steps.append(el('li','',s));
  body.append(install,steps,
   el('p','notice','The clipper reads only when you open it. It does not collect cookies or credentials. Check the text for private information.'),
   el('h3','','On a phone or tablet'),
   el('p','help','Save the page as a PDF using the browser’s Print or Share menu. On LinkedIn, use Save to PDF if available. Choose Import file here to review the text.'));
 }
 $('clip-guide').onclick=clipGuide;
 function receiveClip(){
  if(!incoming||!signedIn||pending||preparing||mode!=='links')return;
  const clip=incoming;
  incoming=null;
  $('clip-waiting').hidden=true;
  const matches=jobs.filter(j=>canResume(j)&&sameSource(j.url,clip.url));
  const previous=matches.length===1?matches[0]:null;
  const person=previous?.person||'';
  const d=drafts.links={...blankDraft(),links:previous?.url||clip.url,person,text:previous?.context||'',
   sourceText:clip.text,sourceKind:'clip',resume:previous?.id||''};
  d.sourceInfo=(previous?'Matched an import in Activity. ':'')+
   (clip.kind==='selection'?'Selected text':'Page text')+' from '+new URL(clip.url).hostname+
   ' is ready. Review the text and '+(person?'confirm the selected person.':'choose a person.');
  switchMode('links',false);
  $('extra').open=true;
  $('compose').scrollIntoView({block:'start'});
 }
 // An isolated content script dispatches only after the user has previewed the
 // text. The URL fragment is an empty signal. Keep the payload in memory only.
 if(location.hash==='#clip'){
  document.addEventListener('ancestors-clip',e=>{
   if(location.hash!=='#clip'||!e.cancelable||incoming||typeof e.detail!=='string'||e.detail.length>320000||
      preparing||pending||mode!=='links'||hasEvidence()||$('links-input').value||$('context').value||target.value)return;
   let clip;
   try{clip=JSON.parse(e.detail)}catch{return}
   if(!clip||typeof clip.url!=='string'||clip.url.length>2300||typeof clip.text!=='string'||
      !clip.text.trim()||clip.text.length>48000||!['selection','page'].includes(clip.kind))return;
   const u=webAddress(clip.url);
   if(!u||u.host===location.host||u.port||u.hash||!u.hostname.includes('.')||
     [...u.searchParams.keys()].some(k=>/token|secret|credential|password|signature|auth|api[_-]?key|session|^sig$/i.test(k))||
     /\bsk-[\w-]{16,}|\b(?:api[_ -]?key|password|authorization)\s*[:=]/i.test(clip.text))return;
   incoming={url:u.href,text:clip.text.trim(),kind:clip.kind};
   e.preventDefault();
   history.replaceState(null,'',location.pathname);
   $('clip-waiting').hidden=false;
   receiveClip();
  });
 }
 function documentType(file){
  const ext=file?.name?.toLowerCase().split('.').pop();
  return ({pdf:'pdf',txt:'txt',html:'html',htm:'html'})[ext]||({'application/pdf':'pdf','text/html':'html','text/plain':'txt'})[file?.type]||'';
 }
 // Large PDF originals stay on the editor's device. Only their text passes
 // through the same cleanup and privacy checks used for smaller imports.
 async function readLargePdf(file,valid){
  const pdf=await import('/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs';
  const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
   useSystemFonts:false,disableFontFace:true,useWorkerFetch:false,disableRange:true,enableXfa:false,
   disableAutoFetch:true,disableStream:true,useWasm:false,maxImageSize:50000000,verbosity:0});
  const parts=[];
  let remaining=512000,pages=0,more=false;
  try{
   const doc=await task.promise;
   for(let n=1;n<=Math.min(48,doc.numPages)&&remaining>0;n++){
    if(!valid())return;
    const page=await doc.getPage(n);
    try{
     let right=null,baseline=null;
     const reader=page.streamTextContent().getReader();
     try{
      while(remaining>0){
       if(!valid()){await reader.cancel();return}
       const {done,value}=await reader.read();
       if(done)break;
       for(const item of value.items){
        if(typeof item.str!=='string')continue;
        remaining-=item.str.length+1;
        if(remaining<0)break;
        const [x,y]=item.transform.slice(4);
        if(baseline!==null&&(Math.abs(y-baseline)>3||x-right>24))parts.push('\n');
        else if(right!==null&&x-right>1)parts.push(' ');
        parts.push(item.str);
        right=x+item.width;baseline=y;
        if(item.hasEOL){parts.push('\n');right=baseline=null}
       }
      }
      if(remaining<=0)await reader.cancel()
     }finally{reader.releaseLock()}
     parts.push('\n\n');pages++
    }finally{page.cleanup()}
   }
   more=pages<doc.numPages||remaining<=0
  }catch(e){
   if(e.name==='PasswordException')throw Error('Open an unlocked PDF, or use a screenshot.');
   throw Error('Could not read this PDF. Open Review pages for a scan, or use a screenshot.')
  }finally{await task.destroy()}
  if(!valid())return;
  const text=parts.join('').trim();
  if(!text)throw Error('There’s no text layer. Use Review pages in the inbox, or add screenshots of the pages you need.');
  return {file:new Blob([text],{type:'text/plain'}),pages,more}
 }
 async function loadFile(file){
  if(!file||mode!=='links'||preparing||pending||!signedIn)return;
  const type=documentType(file);
  if(!['pdf','txt','html'].includes(type))return error('compose-error','Choose a PDF, text file or saved HTML page.');
  if(!file.size||file.size>(type==='pdf'?24000000:3000000))return error('compose-error','Use a PDF up to 24 MB, or text or HTML up to 3 MB.');
  if(links().length>1)return error('compose-error','Use one link at a time with a saved document.');
  const d=drafts.links,id=++screenVersion;
  const previous=d.sourceInfo;
  preparing=true;d.sourceInfo='Reading the file…';buttons();error('compose-error');
  try{
   const local=type==='pdf'&&file.size>3000000?await readLargePdf(file,()=>id===screenVersion&&signedIn):null;
   if(id!==screenVersion||!signedIn)return;
   const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(new Error('This file could not be opened.'));
    reader.readAsDataURL(local?.file||file);
   });
   if(id!==screenVersion||!signedIn)return;
   const doc=await request('document',{type:local?'txt':type,data});
   if(local){doc.pages=local.pages;doc.truncated=!!(doc.truncated||local.more)}
   if(id!==screenVersion||!signedIn)return;
   const value=String(doc.text||'').trim();
   if(!value)throw new Error('No readable text was found. Try a screenshot.');
   const combined=[d.sourceText.trim(),value].filter(Boolean).join('\n\n');
   if(d.sourceText.includes(value))throw new Error('This document is already included.');
   if(combined.length>48000)throw new Error('There is too much text for one submission. Shorten the existing text or use a smaller file.');
   d.sourceText=combined;
   d.sourceKind='document';
   d.sourceInfo=type.toUpperCase()+' · '+doc.pages+' '+(doc.pages===1?'page':'pages')+' · '+value.split(/\s+/).length.toLocaleString()+' words added. '+
    (doc.truncated?'Only the first part fit. Check the ending before sending.':'Review the text before sending.');
   $('source-text').value=d.sourceText;
   $('source-text').rows=8;
   $('extra').open=true;
   $('links-input').rows=2;
   if(mode==='links'){$('source-summary').scrollIntoView({block:'nearest'});personRequirement()}
  }catch(e){
   if(id===screenVersion){d.sourceInfo=previous;error('compose-error',e.message)}
  }finally{if(id===screenVersion){preparing=false;buttons()}}
 }
 $('read-file').onclick=()=>$('doc-file').click();
 $('doc-file').onchange=e=>{const file=e.target.files[0];e.target.value='';loadFile(file)};
 $('link-field').ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('link-field').classList.add('drag-file')}};
 $('link-field').ondragleave=()=>$('link-field').classList.remove('drag-file');
 $('link-field').ondrop=e=>{
  $('link-field').classList.remove('drag-file');
  if(!e.dataTransfer.files.length)return;
  e.preventDefault();
  if(e.dataTransfer.files.length!==1)return error('compose-error','Drop one document at a time.');
  const file=e.dataTransfer.files[0];
  if(file.type.startsWith('image/')){$('extra').open=true;addScreens([file]);return}
  loadFile(file);
 };

 function drawScreens(){
  $('screen-list').replaceChildren();
  drafts.links.screens.forEach((src,i)=>{
   const img=el('img');
   img.src=src;img.alt='Source screenshot '+(i+1);
   const remove=button('Remove','',()=>{
    drafts.links.screens.splice(i,1);
    drawScreens();personRequirement();buttons();
   });
   remove.setAttribute('aria-label','Remove screenshot '+(i+1));
   remove.prepend(img);
   $('screen-list').append(remove);
  });
 }
 $('source-text').oninput=()=>{
  drafts.links.sourceText=$('source-text').value;
  if(!drafts.links.sourceText.trim()){
   drafts.links.sourceInfo='';drafts.links.sourceKind='';
  }
  personRequirement();buttons();
 };
 // User-selected files stay in this browser. Never resolve a remote video
 // URL here or in the worker. The existing screenshot uploader sees one
 // still only after the editor checks it and chooses “Attach this frame”.
 function bindGameStill(){
  const input=$('local-highlight'),panel=$('game-panel'),open=$('pick-highlight'),keep=$('keep-frame');
  const problem='This clip could not be read here. Try an MP4 or attach a screenshot.';
  let active=null,version=0;
  function close(){
   ++version;
   if(active){
    const {video,url,timer}=active;active=null;clearTimeout(timer);
    video.pause();video.removeAttribute('src');video.load();video.remove();
    URL.revokeObjectURL(url);
   }
   panel.hidden=true;keep.disabled=true;input.value='';
  }
  function fail(message){close();error('compose-error',message);buttons()}
  const allowed=()=>signedIn&&mode==='links'&&!pending&&!preparing&&drafts.links.screens.length<4;
  open.onclick=()=>{if(allowed())input.click()};
  $('drop-frame').onclick=()=>{close();buttons();open.focus()};
  input.onchange=async()=>{
   const file=input.files[0];input.value='';
   if(!file||!allowed())return;
   close();error('compose-error');
   const id=version;
   if(!(file instanceof File)||file.size<12||file.size>160*1024*1024||!/^video\/(mp4|quicktime|webm)$/i.test(file.type))
    return fail('Choose a saved MP4, MOV or WebM file up to 160 MB.');
   try{
    const head=Array.from(new Uint8Array(await file.slice(0,12).arrayBuffer()));
    if(id!==version||!allowed())return;
    if(String.fromCharCode(...head.slice(4,8))!=='ftyp'&&head.slice(0,4).join()!=='26,69,223,163')return fail(problem);
    const video=document.createElement('video');
    video.controls=true;video.playsInline=true;video.preload='auto';video.muted=true;
    video.disableRemotePlayback=true;video.setAttribute('aria-label','Preview a local highlight');
    const url=URL.createObjectURL(file);
    active={video,url,timer:setTimeout(()=>{if(id===version)fail(problem)},18000)};
    const ready=()=>{
     if(id!==version||video.seeking||video.readyState<2)return;
     clearTimeout(active.timer);keep.disabled=!allowed();
    };
    video.onerror=()=>{if(id===version)fail(problem)};
    video.onseeking=()=>{if(id===version)keep.disabled=true};
    video.onloadedmetadata=()=>{
     if(id!==version)return;
     if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth||!video.videoHeight||video.videoWidth*video.videoHeight>16000000)
      return fail(problem);
     // Typical automated basketball recaps end in a player box score, then a logo.
     video.currentTime=video.duration>5?video.duration-4.35:video.duration/2;
    };
    video.onseeked=video.onloadeddata=ready;
    panel.prepend(video);panel.hidden=false;buttons();
    video.src=url;
   }catch{if(id===version)fail(problem)}
  };
  keep.onclick=async()=>{
   if(!active||!allowed()||keep.disabled)return;
   const id=version,{video}=active;
   if(video.seeking||video.readyState<2)return;
   video.pause();keep.disabled=true;
   try{
    const ratio=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(video.videoWidth*ratio));canvas.height=Math.max(1,Math.round(video.videoHeight*ratio));
    canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,canvas.width,canvas.height);
    const still=await new Promise(done=>canvas.toBlob(done,'image/jpeg',.95));
    if(id!==version||!allowed())return;
    if(!still||still.type!=='image/jpeg')return fail(problem);
    close();
    await addScreens([new File([still],'game-still.jpg',{type:'image/jpeg'})]);
    if(signedIn&&mode==='links')open.focus();
   }catch{if(id===version)fail(problem)}
  };
  window.addEventListener('pagehide',close);
  return close;
 }
 const closeGameStill=bindGameStill();
 $('attach').onclick=()=>$('screens').click();
 async function addScreens(files){
  if(preparing||pending||mode!=='links'||!signedIn||!files.length)return;
  const index=++screenVersion;
  preparing=true;buttons();error('compose-error');
  try{
   const draft=drafts.links;
   if(draft.screens.length+files.length>4)throw new Error('Choose up to four screenshots in total.');
   const next=draft.screens.slice();
   for(const file of files)next.push(await resize(file,855000));
   if(index!==screenVersion)return;
   draft.screens=next;
   drawScreens();personRequirement();
  }catch(e){if(index===screenVersion)error('compose-error',e.message)}
  finally{if(index===screenVersion){preparing=false;buttons()}}
 }
 $('screens').onchange=e=>{const files=[...e.target.files];e.target.value='';addScreens(files)};
 $('compose').addEventListener('paste',e=>{
  if(mode!=='links'||!e.clipboardData?.files?.length)return;
  const docs=[...e.clipboardData.files].filter(f=>documentType(f));
  if(docs.length===1){e.preventDefault();loadFile(docs[0]);return}
  const files=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));
  if(files.length){e.preventDefault();$('extra').open=true;addScreens(files)}
 });
 let checkNumber=0;
 function resetReport(){
  checkNumber++;
  $('check-links').disabled=false;
  $('link-report').replaceChildren()
 }
 $('links-input').oninput=()=>{resetReport();buttons()};
 $('check-links').onclick=async()=>{
  const rows=[...new Map(links().map(s=>[linkGroup(s),s])).values()];
  if(!rows.length||rows.length>30||pending)return;
  if(rows.some(x=>!webAddress(x)))return error('compose-error','Use a complete URL on each line.');
  error('compose-error');
  resetReport();
  const version=checkNumber,out=$('link-report');
  $('check-links').disabled=true;
  const hints=rows.map((url,i)=>el('article','',(i+1)+'. '+webAddress(url).hostname+' · Checking…'));
  out.append(el('p','help','Checking public access only. Nothing is saved or sent to AI.'),...hints);
  let next=0;
  const check=async()=>{
   while(next<rows.length&&checkNumber===version){
    const index=next++,entry=hints[index],url=rows[index];
    try{
     const result=await request('inspect',{url});
     if(version!==checkNumber)return;
     entry.replaceChildren(el('strong','',(index+1)+'. '+(result.title||webAddress(url).hostname)));
     entry.append(el('p','help',result.words.toLocaleString()+' readable words · '+result.images+' possible '+(result.images===1?'photo':'photos')));
     if(result.pages>1)entry.append(el('p','help',result.pages+' related pages checked together.'));
     if(result.highlights?.length){
      const list=el('ul');
      for(const title of result.highlights)list.append(el('li','',title));
      entry.append(list);
     }
     if(result.excerpt){
      const detail=el('details');
      detail.append(el('summary','','Preview text'),el('p','help',result.excerpt));entry.append(detail)
     }
     if(result.words<35&&!result.highlights?.length)entry.append(el('p','help needs-note','Very little text is available. Attach details from the page if needed.'));
    }catch(e){
     if(version===checkNumber){
      entry.replaceChildren(el('span','needs-note',(index+1)+'. '+webAddress(url).hostname+' · '+e.message));
      if(rows.length===1){
       entry.append(button('Import saved file','text',()=>$('doc-file').click(),'upload'),button('Add text or screenshots','text',openExtra));
      }
     }
    }
   }
  };
  await Promise.all([check(),check()]);
  if(checkNumber===version)$('check-links').disabled=false
 };
 $('compose').onsubmit=async e=>{
  e.preventDefault();
  if(!signedIn||pending||uploading||preparing||!storageReady)return;
  error('compose-error');
  const epoch=generation;
  try{
   const rows=mode==='links'?links():[];
   const context=$('context').value.trim();
   if(mode==='links'){
    if((!rows.length&&!hasEvidence())||rows.length>30){
     $('links-input').focus();throw new Error('Paste a link, import a saved page or add source material.');
    }
    const bad=rows.findIndex(s=>!webAddress(s)||/\s/.test(s));
    if(bad!==-1){$('links-input').focus();throw new Error('Check link '+(bad+1)+'. Use a complete public URL beginning with https:// or http://.')}
   }
   if(mode==='links'&&!$('game-panel').hidden)throw new Error('Attach the selected frame or cancel the preview first.');
   if(mode==='links'&&hasEvidence()&&rows.length>1)throw new Error('Use one link at a time with page text or screenshots.');
   const person=target.validate();
   if(mode==='photo'&&!drafts.photo.photo)throw new Error('Choose a photo first.');
   if(mode==='photo'){
    const {photoYear,positions}=drafts.photo;
    if(photoYear&&(!/^[1-9][0-9]{3}$/.test(photoYear)||Number(photoYear)>new Date().getFullYear())){
     $('photo-year').focus();throw new Error('Enter a four-digit year no later than this year or leave it blank.');
    }
    const other=photoPicker.validate();
    if(other&&!positions.some(t=>t.person===other)){
     photoArea.focus();throw new Error('Tap the photo to mark the additional person or clear their name.');
    }
   }
   if((mode!=='links'&&!context)||context.length>8000){
    $('context').focus();throw new Error('Enter up to 8,000 characters in the text field.');
   }
   pending=true;buttons();
   const material={};
   if(mode==='links'&&hasEvidence()){
    const d=drafts.links;
    Object.assign(material,{sourceText:d.sourceText.trim(),sourceKind:d.sourceKind,screenshots:d.screens});
    const previous=jobs.find(j=>j.id===d.resume);
    if(previous&&canResume(previous)&&(!previous.person||person===previous.person)&&rows[0]&&sameSource(previous.url,rows[0]))material.resume=previous.id;
   }
   const data=await request('submit',{mode,person,links:rows,context,...material,...(mode==='photo'?{photo:drafts.photo.photo,photoYear:drafts.photo.photoYear,positions:drafts.photo.positions}:{})});
   pending=false;clearDraft();limit=20;$('filter').value='all';
   const total=data.ids?.length||rows.length||1;
   toast((total===1?'Update queued.':total+' updates queued.')+(data.combined?' Repeat links combined.':'')+(configured?' You can leave this page.':' Connect your API key to start.'),true);
   if(data.jobs)applyState(data);
   await refresh();
  }catch(err){if(epoch===generation)error('compose-error',err.message)}
  finally{if(epoch===generation){pending=false;buttons()}}
 };

 async function resize(file,maxBytes=1800000){
  if(!file||!/^image\/(?:jpeg|webp|png|avif|heic|heif)$/i.test(file.type))throw new Error('Choose a photograph in JPEG, PNG or another supported image format.');
  if(file.size>32*1024*1024)throw new Error('Choose a photo smaller than 32 MB.');
  const img=new Image(),url=URL.createObjectURL(file);
  try{
   img.src=url;
   try{await img.decode()}catch{throw new Error('This browser could not read the image. Try JPEG or PNG.')}
   const size=Math.max(img.naturalHeight,img.naturalWidth);
   if(!size)throw new Error('The image has no dimensions.');
   for(const edge of [1600,1280,960]){
    const scale=Math.min(1,edge/size);
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const draw=canvas.getContext('2d',{alpha:false});
    draw.fillStyle='#fff';draw.fillRect(0,0,canvas.width,canvas.height);
    draw.drawImage(img,0,0,canvas.width,canvas.height);
    const text=canvas.toDataURL('image/jpeg',.88);
    if(text.startsWith('data:image/jpeg;base64,')&&text.length<maxBytes)return text;
   }
   throw new Error('This image is too large. Try a smaller copy.');
  }finally{URL.revokeObjectURL(url)}
 }
 async function chooseFile(file){
  if(!file||pending||!signedIn)return;
  const tag=++photoVersion;
  uploading=true;drafts.photo.photo='';drafts.photo.positions=[];drafts.photo.photoYear='';photoView();buttons();error('compose-error');
  try{
   const photo=await resize(file);
   if(tag===photoVersion)drafts.photo.photo=photo;
  }catch(err){if(tag===photoVersion)error('compose-error',err.message)}
  finally{if(tag===photoVersion){uploading=false;photoView();buttons()}}
 }
 const drop=$('photo-field').querySelector('.drop');
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')};
 drop.ondragleave=()=>drop.classList.remove('drag');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');chooseFile(e.dataTransfer.files[0])};
 $('photo-input').onchange=e=>{const f=e.target.files[0];e.target.value='';chooseFile(f)};

 function statePill(status){
  const [text,ic]=states[status]||['Unknown','warn'];
  const node=el('span','state '+status,text);
  node.prepend(icon(ic));return node;
 }
 function localDate(value,full=false){
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return '';
  return date.toLocaleString(undefined,{month:'short',day:'numeric',...(full||date.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{}),hour:'numeric',minute:'2-digit'});
 }
 function heading(job,full=false){
  const node=el('span','job-heading');
  const when=job.updated||job.created;
  const time=el('time','',localDate(when,full));
  if(when)time.dateTime=when;
  node.append(statePill(job.status),time);return node;
 }
 const subject=j=>directory.get(j.result?.person)||directory.get(j.person);
 const titleOf=j=>j.result?.title||subject(j)?.name||webAddress(j.url)?.hostname||labels[j.mode];
 function renderFeed(){
  const filter=$('filter').value;
  const activeId=document.activeElement?.dataset.job;
  const visible=jobs.filter(j=>filter==='all'||(filter==='open'?openStates.includes(j.status):filter===j.status));
  const frag=document.createDocumentFragment();
  $('feed-count').textContent=visible.length+' '+(visible.length===1?'update':'updates');
  for(const job of visible.slice(0,limit)){
   const row=button('','job',()=>showJob(job.id));
   row.dataset.job=job.id;
   const copy=el('span','job-copy'),person=subject(job),title=titleOf(job);
   const secondary=[person?.name,webAddress(job.url)?.hostname,!job.url&&labels[job.mode]].filter(v=>v&&v!==title).join(' · ');
   copy.append(heading(job),el('strong','',title));
   if(secondary)copy.append(el('small','',secondary));
   row.append(copy,icon('right'));frag.append(row);
  }
  if(!visible.length){
   const blank=el('div','blank');
   blank.append(icon('post','illustration'),el('h3','',jobs.length?'No matching updates':'No updates yet'),
    el('p','',jobs.length?'Try another filter to see more activity.':'Send a link, note, edit or photo. Follow its progress and read the finished story here.'));
   frag.append(blank);
  }
  $('feed').replaceChildren(frag);$('more').hidden=visible.length<=limit;
  if(activeId)[...$('feed').children].find(row=>row.dataset.job===activeId)?.focus({preventScroll:true});
 }
 function applyState(data){
  if(typeof data.configured==='boolean')configured=data.configured;
  if(typeof data.storage==='boolean')storageReady=data.storage;
  if(data.model)model=data.model;
  $('key-dot').classList.toggle('good',configured);
  $('settings').title=configured?'AI settings · Connected':'AI settings · Connect OpenAI';
  $('setup').hidden=storageReady&&configured;
  $('setup-heading').textContent=storageReady?'Connect OpenAI':'Storage is unavailable';
  $('setup-copy').textContent=storageReady?'You can queue updates now. Processing begins when you add your API key.':'Submissions are paused until private storage is connected.';
  $('connect').hidden=!storageReady;
  if(Array.isArray(data.jobs)){
   const next=[...data.jobs].sort((a,b)=>new Date(b.created)-new Date(a.created));
   const before=jobs.find(j=>j.id===currentJob);
   const after=next.find(j=>j.id===currentJob);
   const same=jobs.length===next.length&&jobs.every((j,i)=>j.id===next[i].id&&j.status===next[i].status&&j.updated===next[i].updated);
   jobs=next;
   if(!same||!$('feed').childElementCount)renderFeed();
   if(currentJob&&!dialogBusy){
    if(!after){closeDialog();toast('That submission is no longer available.')}
    else if(before?.status!==after.status)showJob(after.id);
   }
  }
  buttons();
 }
 function schedule(){
  clearTimeout(pollTimer);
  if(!signedIn||document.hidden)return;
  const active=jobs.some(j=>j.status==='queued'||j.status==='working');
  pollTimer=setTimeout(refresh,active?8500:55000);
 }
 async function refresh(){
  clearTimeout(pollTimer);
  if(!signedIn)return;
  const index=++pollVersion;
  $('refresh').disabled=true;
  try{
   const data=await request('jobs');
   if(index===pollVersion){applyState(data);error('feed-error')}
  }catch(e){if(index===pollVersion)error('feed-error',e.message)}
  finally{if(index===pollVersion){$('refresh').disabled=false;schedule()}}
 }
 $('refresh').onclick=refresh;
 $('filter').onchange=()=>{limit=20;renderFeed()};
 $('more').onclick=()=>{limit+=20;renderFeed()};
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)clearTimeout(pollTimer);
  else if(signedIn)refresh();
 });
 window.addEventListener('storage',e=>{
  if(e.key==='archive-lock'){lock();location.reload()}
 });
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 window.addEventListener('pagehide',e=>{if(e.persisted)lock()});

 function openDialog(title,id=null){
  dialogVersion++;currentJob=id;
  $('dialog-title').textContent=title;
  body.replaceChildren();error('dialog-error');
  dialogBusy=false;$('dismiss').disabled=false;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
 }
 $('dismiss').onclick=closeDialog;
 dialog.oncancel=e=>{e.preventDefault();if(!dialogBusy)closeDialog()};
 dialog.onclick=e=>{
  if(e.target!==dialog||dialogBusy)return;
  const box=dialog.getBoundingClientRect();
  if(e.clientX<box.left||e.clientY<box.top||e.clientX>box.right||e.clientY>box.bottom)closeDialog();
 };
 async function change(action,payload,message){
  if(dialogBusy||!signedIn)return;
  const stamp=dialogVersion;
  dialogBusy=true;error('dialog-error');
  $('dismiss').disabled=true;
  const controls=[...body.querySelectorAll('button,input')].filter(btn=>!btn.disabled);
  controls.forEach(btn=>btn.disabled=true);
  const progress=el('p','help',action==='configure'?'Checking the API key and model…':'Saving changes…');
  progress.setAttribute('role','status');body.append(progress);
  try{
   const data=await request(action,payload);
   if(stamp!==dialogVersion)return;
   if(action==='configure'||action==='forgetKey')configured=action==='configure';
   closeDialog();
   applyState(data);toast(message);await refresh();
  }catch(e){
   if(stamp!==dialogVersion)return;
   controls.forEach(btn=>btn.disabled=false);
   progress.remove();dialogBusy=false;$('dismiss').disabled=false;
   error('dialog-error',e.message);
  }
 }
 function settings(){
  if(!signedIn||pending||dialogBusy)return;
  openDialog('AI settings');
  const meta=el('div','model'),description=el('span');
  description.append(el('strong','',model||'OpenAI'),el('span','meta',configured?'API key connected':'API key required'));
  meta.append(icon('spark'),description);
  const form=el('form'),field=el('div'),label=el('label','',configured?'Replace OpenAI API key':'OpenAI API key');
  const key=el('input');
  key.type='password';key.id='api-key';key.autocomplete='off';key.spellcheck=false;
  key.required=true;key.placeholder='Paste your OpenAI API key';label.htmlFor=key.id;
  field.append(label,key);
  const queue=jobs.filter(j=>j.status==='waiting').length;
  const actions=el('div','dialog-actions');
  const save=el('button','primary',configured?'Replace key':'Connect key');save.type='submit';
  save.disabled=!storageReady;
  actions.append(save);
  if(configured)actions.append(button('Disconnect','text danger',()=>{
   if(confirm('Remove the saved API key? New updates will wait for a key.'))change('forgetKey',{},'API key disconnected.');
  }));
  const how=el('p','help','The key is sent to this site’s server and stored encrypted. It is never shown again. OpenAI bills API usage separately from ChatGPT subscriptions.');
  form.append(field,how);
  if(!storageReady)form.append(el('p','error','Private storage is unavailable. Try again later.'));
  else if(!configured||queue)form.append(el('p','help',queue?'Connecting will start '+queue+' waiting '+(queue===1?'update.':'updates.'):'Connecting this key starts any waiting updates automatically.'));
  form.append(actions);
  form.onsubmit=e=>{
   e.preventDefault();
   if(!key.value.trim()||dialogBusy||!storageReady)return;
   const secret=key.value.trim();key.value='';
   change('configure',{key:secret},'OpenAI connected.');
  };
  body.append(meta,form);
  key.focus({preventScroll:true});
 }
 $('connect').onclick=settings;$('settings').onclick=settings;

 function piece(label,...children){
  const sec=el('section','piece');
  sec.append(el('div','smallcaps',label),...children);body.append(sec);
 }
 function fold(title,text){
  const node=el('details');
  node.append(el('summary','',title),el('p','chapter-copy',text));body.append(node);
 }
 function showJob(id){
  if(dialogBusy)return;
  const job=jobs.find(j=>j.id===id);
  if(!job)return;
  openDialog(labels[job.mode]||'Update',id);
  const result=job.result,who=subject(job);
  body.append(heading(job,true));
  if(who){
   const a=el('a','profile-link',who.name);
   a.href='/#p-'+encodeURIComponent(who.id);a.rel='noopener noreferrer';a.target='_blank';a.append(icon('out'));
   piece('Profile',a);
  }
  if(job.status==='source')body.append(el('p','notice',/No usable public excerpt/i.test(job.error)?job.error:'This link needs a readable source. Open the page and send it with the browser clipper, or import a saved PDF, text or HTML file.'));
  else if(job.error)body.append(el('p',job.status==='failed'?'error':'notice',job.error));
  if(job.status==='waiting'){
   const wrap=el('div','piece');
   wrap.append(el('p','','Processing will start when an OpenAI key is connected.'),button('AI settings','pill',settings,'key'));
   body.append(wrap);
  }else if(['queued','working'].includes(job.status)){
   body.append(el('p','help','This update will continue in the background. You can close this page.'));
  }else if(job.status==='review'&&!job.error){
   body.append(el('p','notice','This update has not been shared. Verify the person and facts before publishing.'));
  }
  if(job.url)piece('Submitted link',link(job.url,job.url));
  if(job.context)fold('Original note',job.context);
  if(result?.searchExcerpt)fold('Public search excerpt',result.searchExcerpt);
  if(job.sourceKind)body.append(el('p','help',job.sourceKind==='clip'?'Clipped from a browser':'Imported from a saved file'));
  if(job.screenCount||job.hasText)body.append(el('p','help','Private source material attached'+(job.screenCount?' · '+job.screenCount+' screenshot'+(job.screenCount===1?'':'s'):'')+(job.hasText?' · Page text':'')));
  if(job.mode==='links'&&job.url&&!openStates.includes(job.status)&&!job.replaced){
   const attach=['source','failed','review'].includes(job.status);
   if(attach){
    const box=el('div','recover-options');
    box.append(button('Import saved file','pill',()=>{if(resumeJob(job))$('doc-file').click()},'upload'),
     button('Browser clipper','text',clipGuide,'links'),
     button('Add text or screenshots','text',()=>{if(resumeJob(job))openExtra()}));
    body.append(box);
   }else body.append(button('Check source for updates','pill',()=>{if(resumeJob(job))$('links-input').focus()},'reload'));
  }
  if(result){
   if(result.title)body.append(el('h3','',result.title));
   if(result.summary)piece('What’s new',el('p','',result.summary));
   if(result.bio)fold(job.mode==='edit'?'Edited biography':'Biography',result.bio);
   if(result.chapter?.text)fold('Book chapter · '+result.chapter.title,result.chapter.text);
   if(result.events?.length){
    const ul=el('ul');
    for(const event of result.events){
     const li=el('li');
     li.append(el('strong','',[event.date,event.title].filter(Boolean).join(' · ')));
     if(event.text)li.append(el('div','',event.text));
     ul.append(li);
    }
    piece('Timeline',ul);
   }
   if(result.sources?.length){
    const ul=el('ul');
    for(const source of result.sources){
     if(!source.url)continue;
     const li=el('li');li.append(link(source.title,source.url));ul.append(li);
    }
    if(ul.childElementCount)piece('Sources',ul);
   }
  }
  if(result?.photo||job.mode==='photo'){
   const photo=el('img','job-photo');
   photo.alt='Photo for this update';
   photo.onerror=()=>{photo.replaceWith(el('p','help','Photo preview unavailable.'))};
   photo.src='/api/updates?photo='+encodeURIComponent(job.id)+'&preview=1';
   const marked=(result?.photo?.positions||[]).map(t=>directory.get(t.person)?.name).filter(Boolean);
   const labels=[result?.photo?.year,marked.length?'In the photo · '+marked.join(', '):''].filter(Boolean).join(' · ');
   piece('Photo',photo,el('p','help',result?.photo?.caption||''),el('p','help',labels));
  }
  const actions=el('div','dialog-actions');
  if(job.status==='published'){
   actions.append(button('Undo publication','pill',()=>{
    if(confirm('Remove this update from the family archive?'))change('undo',{id},'Publication undone.');
   },'back'));
  }else{
   if(job.status==='review'&&result){
    actions.append(button('Publish','primary',()=>{
     if(confirm('Publish the AI-written update to the family archive? Confirm the person, facts and any private details first.'))change('publish',{id},'Published to the archive.');
    },'tick'));
   }
   if(job.status==='queued'&&Date.now()-Date.parse(job.updated)>180000){
    actions.append(button('Retry delayed update','pill',()=>change('retry',{id},'Update requeued.'),'reload'));
   }
   if(!job.replaced&&['source','failed','review','waiting','undone'].includes(job.status)){
    const area=el('div');
    body.append(area);
    const retry=createPicker(area,'retry-person',()=>{
     error('dialog-error');
     const publish=actions.querySelector('.primary');
     if(publish)publish.disabled=retry.value!==result.person;
    });
    retry.options({label:'Profile for retry',optional:job.mode==='links',help:'Choose another profile to rerun the AI with the same input.'});
    retry.set(job.person||who?.id||'');
    actions.append(button(job.status==='source'?'Retry link':'Retry','pill',()=>{
     try{
      const person=retry.validate();
      if(job.status==='review'&&result&&!confirm('Replace this draft with another AI attempt?'))return;
      change('retry',{id,person},'Update requeued.');
     }catch(e){error('dialog-error',e.message)}
    },'reload'));
   }
   const stop=['working','queued'].includes(job.status);
   actions.append(button(stop?'Cancel update':'Delete','text danger',()=>{
    if(confirm(stop?'Cancel and remove this update? AI work already started may still be billed.':'Permanently delete this submission and its draft?'))change('remove',{id},'Submission removed.');
   }));
  }
  body.append(actions);
 }
 // Opening an inbox item only prepares a draft. Keep submission under editor control.
 window.familyInboxProfiles=()=>signedIn?profiles.map(({id,name,info})=>({id,name,info:info||''})):[];
 window.receiveFamilyRecord=async (record,file,pageNumber=0,useLink=false)=>{
  if(!signedIn||pending||preparing||uploading)throw Error('Finish the current operation first.');
  const next=useLink?'links':!file?'note':record.kind==='photo'?'photo':'links';
  const d=drafts[next];
  if(pageNumber&&d.inboxId===record.id&&next==='links'&&d.screens.length){
   if(d.screens.length>=4)throw Error('The draft already includes four pages. Send it before adding another.');
   switchMode(next);$('extra').open=true;
   const n=d.screens.length;
   await addScreens([file]);
   if(d.screens.length!==n+1)throw Error('Could not prepare this page. Check the draft before continuing.');
   $('context').scrollIntoView({block:'center'});return
  }
  if((next===mode&&$('context').value.trim())||d.text||d.resume||d.photo||d.sourceText||d.screens.length||d.links||
    (next==='links'&&$('links-input').value.trim()))throw Error('Please finish or clear the existing draft in this tab first.');
  switchMode(next);
  target.set('');
  d.person='';d.query='';
  d.text=[record.person,record.note].filter(Boolean).join('\n\n');
  $('context').value=d.text;
  if(next==='links'){
   $('extra').open=true;
   if(useLink){
    if(!webAddress(record.link))throw Error('Choose a public link.');
    d.links=record.link;$('links-input').value=record.link;personRequirement();
   }else{
    if(file.type==='application/pdf')await loadFile(file);else await addScreens([file]);
    if(!signedIn||mode!==next)return;
    if(!d.sourceText&&!d.screens.length){
     d.text='';$('context').value='';buttons();
     throw Error($('compose-error').textContent.trim()||'Could not prepare the original. Try Review pages for a scan.')
    }
   }
   if(pageNumber){
    if(!d.screens.length)throw Error('Could not prepare this page. Check the draft before continuing.');
    d.inboxId=record.id
   }
  }else if(next==='photo'){
   await chooseFile(file);
   if(!signedIn||mode!==next)return;
   if(!d.photo){d.text='';$('context').value='';buttons();throw Error('Could not prepare the photograph. Download the original and try a smaller copy.')}
  }
  buttons();$('context').scrollIntoView({block:'center'});target.field.focus({preventScroll:true})
 };

 start();
})();
