(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
 function button(label,fn,cls=''){
  const b=node('button',label,'gift-button '+cls);b.type='button';b.onclick=fn;return b
 }
 async function request(action,values={}){
  const r=await fetch('/api/contributions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values}),cache:'no-store'});
  if(!r.ok){const v=await r.json().catch(()=>({}));throw Object.assign(Error(v.error||(r.status===413?'File too large. Use a Drive link instead.':'Could not reach the family inbox. Please try again.')),{status:r.status})}
  return action==='get'?r.blob():r.json()
 }
 function bring(file){
  return new Promise((resolve,reject)=>{
   const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read this file.'));r.readAsDataURL(file)
  })
 }
 async function smaller(file){
  if(!file||file.size<=3000000)return file;
  const img=await createImageBitmap(file).catch(()=>null);
  if(!img)throw Error('The large image could not be opened on this device. Use a smaller file or a Drive link.');
  const c=node('canvas');
  try{
   for(const edge of [2800,2300,1850]){
    const scale=Math.min(1,edge/Math.max(img.width,img.height));
    c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
    const ctx=c.getContext('2d',{alpha:false});
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
    const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.89));
    if(blob?.size&&blob.size<3000000)return blob
   }
   throw Error('Could not fit this photo into 3 MB. Send its Drive link instead.')
  }finally{img.close();c.width=0}
 }
 const fileSize=n=>n<1000000?Math.max(1,Math.ceil(n/1000))+' KB':(n/1e6).toLocaleString(undefined,{maximumFractionDigits:2})+' MB';
 const photoType=f=>/^image\/(?:jpeg|png|webp)$/.test(f.type);
 const checksum=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
 const discard=entry=>{
  const last=entry.ticket;entry.ticket=null;
  if(last)request('discard',{upload:last.upload}).catch(()=>{})
 };
 async function postEntry(entry,details,resize,report){
  let file=entry.file;
  if(!file||entry.source)return request('submit',details);
  if(resize&&photoType(file)&&file.size>3000000){
   report('Making a smaller copy…');
   file=entry.copy??=await smaller(file);
  }
  const filename=file===entry.file?file.name:entry.file.name.replace(/\.[^.]+$/,'')+'.jpg';
  const meta={...details,filename:filename.slice(0,255)};
  if(file.size<=3000000){
   discard(entry);report('Sending…');
   return request('submit',{...meta,file:await bring(file)})
  }
  const args={...meta,size:file.size,type:file.type};
  const spec=JSON.stringify(args);
  if(entry.ticket&&entry.ticket.spec!==spec)discard(entry);
  if(!entry.ticket){
   report('Checking the original…');
   if(!crypto.subtle)throw Error('Use a secure browser or share a private Drive link.');
   const digest=entry.digest??=await checksum(file);
   const q=await request('begin',{...args,checksum:digest});
   if(q.duplicate)return q;
   if(!q.upload||q.partSize!==3000000||q.partCount!==Math.ceil(file.size/q.partSize))throw Error('Refresh the page to start this upload.');
   entry.ticket={...q,spec,next:0}
  }
  const ticket=entry.ticket;
  try{
   while(ticket.next<ticket.partCount){
    const offset=ticket.next*ticket.partSize;
    report('Sending part '+(ticket.next+1)+' of '+ticket.partCount+'…');
    const data=(await bring(file.slice(offset,offset+ticket.partSize))).split(',')[1];
    await request('part',{upload:ticket.upload,number:ticket.next,data});
    ticket.next++
   }
   report('Verifying the whole file…');
   const ack=await request('finish',{...meta,upload:ticket.upload});
   entry.ticket=null;return ack
  }catch(err){
   if([400,409,410].includes(err.status))discard(entry);
   throw err
  }
 }
 function send(defaultName='',originalRef=''){
  if($('family-gift'))return;
  const dialog=node('dialog');dialog.id='family-gift';dialog.className='gift-box';dialog.setAttribute('aria-labelledby','gift-title');
  dialog.innerHTML=`<form class="gift-inner"><header>
   <div class="gift-over">The Ancestors &nbsp; / &nbsp; Family archive</div>
   <h2 id="gift-title">Share with the family</h2>
   <p>Send photographs, records or a memory. Only the editor can open your submission until it’s reviewed.</p>
   </header>
   <div class="gift-who">
    <label>Your name<input name="sender" autocomplete="name" required maxlength="100"></label>
    <label>Who is this about?<input name="subject" maxlength="240" placeholder="One or more names"></label>
   </div>
   <fieldset><legend>What are you sharing?</legend><label><input type="radio" name="kind" value="document" checked> Record or story</label><label><input type="radio" name="kind" value="photo"> Album photos</label></fieldset>
   <div class="gift-attach">
    <label class="gift-picker"><span data-pick>Select files</span><input name="files" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.pdf"></label>
    <small>PDF, JPEG, PNG or WebP<br><span>Up to 24 MB each</span></small>
   </div>
   <div data-tray hidden>
    <div class="gift-catalog"><strong data-count></strong><small>Edit names and notes for each item.</small></div>
    <div class="gift-entries"></div>
   </div>
   <div data-resize hidden><label class="gift-small"><input type="checkbox" name="resize"> Send smaller JPEG copies of images over 3 MB. My originals stay on my device.</label></div>
   <div class="gift-links">
    <label for="gift-urls">Google Drive, Ancestry or other sources</label>
    <textarea name="link" id="gift-urls" inputmode="url" rows="2" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="Paste a link or a list of links" aria-describedby="gift-link-hint"></textarea>
    <small id="gift-link-hint">One link can credit all attached files. Paste several links, one per line, to send them separately. For a private folder, give the editor access in Drive too.</small>
    <button class="gift-button gift-queue" type="button" data-list-links hidden>List links separately</button>
   </div>
   <label>Details for the editor<textarea name="note" rows="3" maxlength="5000" placeholder="Who is pictured, from left to right? Add a date, place, page number or memory."></textarea></label>
   <small>Only share material you have permission to contribute. Cover sensitive numbers on certificates. Never include passwords.</small>
   <div class="gift-invite" hidden><button type="button" class="gift-button" data-invite>Copy invitation for this person</button><small>The link opens this form with the person’s name filled in. Family access is still required.</small></div>
   <footer class="gift-controls"><p role="status" aria-live="polite"></p>
   <div class="gift-row"><button type="submit" class="gift-button gift-solid">Send to editor</button><button type="button" class="gift-button" data-cancel>Cancel</button></div></footer></form>`;
  document.body.append(dialog);
  const f=dialog.querySelector('form'),els=f.elements,status=f.querySelector('[role=status]'),row=f.querySelector('.gift-row');
  els.subject.value=defaultName;
  const invite=f.querySelector('.gift-invite');
  const matching=()=>{const ref=/^[a-f0-9]{18}$/.test(originalRef)?originalRef:'';
   const candidates=window.DATA?.people?.filter(v=>v.name===els.subject.value.trim()&&(!ref||v.ref===ref))||[];
   return candidates.length===1&&/^[a-f0-9]{18}$/.test(candidates[0].ref)?candidates[0].ref:''
  };
  invite.hidden=!matching();
  els.subject.addEventListener('input',()=>{invite.hidden=!matching()});
  invite.querySelector('button').onclick=async()=>{
   const ref=matching();if(!ref)return;
   const dest=location.origin+'/?contribute=1#for-'+ref;
   try{await navigator.clipboard.writeText(dest);report('Invitation copied. Send the family code separately.','ok')}
   catch{prompt('Copy this invitation. Family access is still required.',dest)}
  };
  const picker=els.files,tray=f.querySelector('[data-tray]'),entries=f.querySelector('.gift-entries'),resize=f.querySelector('[data-resize]');
  const submit=row.firstElementChild,stop=row.querySelector('[data-cancel]'),attach=f.querySelector('.gift-attach');
  const files=[];
  let busy=false,complete=false;
  const unsent=()=>files.some(x=>!x.done)||!!els.note?.value.trim()||!!els.link?.value.trim();
  const warn=e=>{if(busy||(!complete&&unsent())){e.preventDefault();e.returnValue=''}};
  window.addEventListener('beforeunload',warn);
  const report=(s,kind='')=>{status.textContent=s;status.dataset.tone=kind};
  const lock=on=>{
   busy=on;
   for(const el of els)el.disabled=on||!!el.closest('.gift-entry[data-sent]');
   attach.classList.toggle('gift-busy',on);
   f.setAttribute('aria-busy',String(on));
   if(complete)window.removeEventListener('beforeunload',warn)
  };
  const update=()=>{
   const pending=files.filter(x=>!x.done),hadSuccess=pending.length!==files.length;
   const count=files.length;
   tray.hidden=!count;
   const sources=files.filter(x=>x.source).length,n=count-sources;
   f.querySelector('[data-count]').textContent=[n?n+(n===1?' file':' files'):'',sources?sources+(sources===1?' link':' links'):''].filter(Boolean).join(' · ');
   f.querySelector('[data-pick]').textContent=count?'Add files':'Select files';
   resize.hidden=!pending.some(x=>photoType(x.file)&&x.file.size>3000000);
   submit.textContent=hadSuccess&&!pending.length?'Done':pending.some(x=>x.failed)?(sources?'Retry unsent items':'Retry unsent files'):'Send to editor';
   stop.hidden=hadSuccess&&!pending.length;
   stop.textContent=hadSuccess?'Close':'Cancel'
  };
  const release=entry=>{
   if(entry.url){URL.revokeObjectURL(entry.url);entry.url=null}
   entry.copy=null;discard(entry)
  };
  const remove=entry=>{
   if(busy||entry.done)return;
   release(entry);entry.card.remove();files.splice(files.indexOf(entry),1);
   report('');update();picker.focus()
  };
  function add(file,source=''){
   if(source)file={name:source,type:'text/uri-list',size:0};
   const image=photoType(file),entry={file,source};
   const card=entry.card=node('article',null,'gift-entry'),top=node('div',null,'gift-entry-top');
   const thumb=node('div',image?'':source?'Link':'PDF','gift-thumb');
   if(image){
    const img=node('img');img.loading='lazy';img.alt='';img.src=entry.url=URL.createObjectURL(file);
    img.onerror=()=>{thumb.textContent='Image'};thumb.append(img)
   }
   const desc=node('div'),name=node('strong',file.name),msg=entry.msg=node('small','Ready','gift-entry-state');
   if(source){
    const u=new URL(source);
    name.textContent=u.hostname+(u.pathname==='/'?'':u.pathname);
    desc.append(name,msg)
   }else desc.append(name,node('small',fileSize(file.size)),msg);
   const del=button('Remove',()=>remove(entry),'gift-remove');del.setAttribute('aria-label','Remove '+file.name);
   top.append(thumb,desc,del);card.append(top);
   const edit=node('details'),summary=node('summary','Names and notes');
   edit.append(summary);card.append(edit);
   const field=(tag,text,max,placeholder)=>{
    const label=node('label',text),control=node(tag);
    if(max)control.maxLength=max;if(placeholder)control.placeholder=placeholder;
    if(tag==='textarea')control.rows=2;
    label.append(control);edit.append(label);return control
   };
   if(source)edit.append(node('small',source,'gift-url'));
   entry.who=field('input',source?'Who is this link about?':'Who is in this file?',240,'Use the names above');
   entry.note=field('textarea',source?'Note for this link':'Note for this file',2500,'Names, date, occasion or page number');
   if(image||source){
    entry.kind=field('select',source?'Use this link as':'Use this image as');
    for(const [k,s]of [['','Use the choice above'],['photo','Album photo'],['document','Scanned record']])entry.kind.add(new Option(s,k))
   }
   edit.oninput=()=>{
    summary.textContent=entry.who.value.trim()||entry.note.value.trim()||entry.kind?.value?'Edit names and notes':'Names and notes'
   };
   entries.append(card);files.push(entry)
  }
  const listButton=f.querySelector('[data-list-links]');
  const urlRows=()=>els.link.value.trim().split(/\s+/u).filter(Boolean);
  els.link.oninput=()=>{
   const count=urlRows().length;
   listButton.hidden=count===0;
   listButton.textContent=count>1?'Review '+count+' links separately':'Add as a separate link'
  };
  function listLinks(explicit){
   const list=urlRows();
   if(!list.length)return true;
   const checked=[],prior=new Set(files.filter(e=>e.source).map(e=>new URL(e.source).href));
   let duplicate=0;
   for(const [n,value]of list.entries()){
    let u;
    try{u=new URL(value)}catch{}
    if(!u||!/^https:\/\//i.test(value)||value.length>2000||u.username||u.password||
     [...u.searchParams.keys()].some(k=>/^(?:password|cookie|authorization|session|access_token|api_key|token|id_token|refresh_token)$/i.test(k))){
     report('Check link '+(n+1)+'. Use an https link without passwords or login tokens.');els.link.focus();return false
    }
    if(prior.has(u.href)){duplicate++;continue}
    checked.push(value);prior.add(u.href)
   }
   if(!explicit&&list.length===1&&!duplicate&&!files.some(e=>e.source))return true;
   for(const u of checked)add(null,u);
   els.link.value='';listButton.hidden=true;
   update();
   report([checked.length?checked.length+' added.':'',duplicate?duplicate+' already selected.':''].filter(Boolean).join(' '),'ok');
   if(explicit&&checked.length)files[files.length-checked.length].card.querySelector('summary').focus();
   return true
  }
  listButton.onclick=()=>{if(!busy)listLinks(true)};
  async function select(input){
   if(busy||!input.length)return;
   lock(true);
   let skipped=0,invalid=0,tooBig=0,added=0;
   try{
    for(let file of input){
     if(!file.type){
      const type={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',pdf:'application/pdf'}[file.name.split('.').pop().toLowerCase()];
      if(typeof type==='string')file=new File([file],file.name,{type,lastModified:file.lastModified})
     }
     if(!file.size||(!photoType(file)&&file.type!=='application/pdf')){invalid++;continue}
     if(file.size>(photoType(file)?35000000:24000000)){tooBig++;continue}
     // Different phones often create different pictures with identical names.
     // Only suppress a repeat after comparing the contents.
     const match=files.filter(x=>x.file.size===file.size&&x.file.type===file.type);
     if(match.length&&crypto.subtle){
      const h=await checksum(file);let same=false;
      for(const old of match)if((old.digest??=await checksum(old.file))===h){same=true;break}
      if(same){skipped++;continue}
     }
     add(file);added++
    }
    const notes=[];
    if(added)notes.push(added+' added.');
    if(skipped)notes.push(skipped+' already selected.');
    if(invalid)notes.push(invalid+' empty or unsupported. Use JPEG, PNG, WebP or PDF.');
    if(tooBig)notes.push(tooBig+' too large. Use a Drive link for PDFs over 24 MB or images over 35 MB.');
    if(files.some(e=>!e.done&&e.file.size>24000000)&&!els.resize.checked)notes.push('For images over 24 MB, choose smaller copies or use a private link.');
    report(notes.join(' '),invalid||tooBig?'':'ok')
   }catch{report('A file could not be read. Check the list and try again.')}
   finally{lock(false);update()}
  }
  picker.onchange=()=>{const picks=Array.from(picker.files);picker.value='';select(picks)};
  for(const type of ['dragover','dragleave','drop'])dialog.addEventListener(type,e=>{
   if(!e.dataTransfer?.types?.includes('Files'))return;
   e.preventDefault();attach.classList.toggle('gift-drag',type==='dragover');
   if(type==='drop')select(Array.from(e.dataTransfer.files))
  });
  const close=()=>{if(busy)return;if(!complete&&unsent()&&!confirm('Close without sending the remaining items? Anything already received will stay in the inbox.'))return;dialog.close()};
  stop.onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close()};
  dialog.onclose=()=>{window.removeEventListener('beforeunload',warn);for(const q of files)release(q);dialog.remove()};
  dialog.showModal();
  const describe=entry=>{
   const note=[els.note.value.trim(),entry.note?.value.trim()].filter(Boolean).join('\n\n');
   const who=entry.who?.value.trim()||els.subject.value.trim();
   return {name:els.sender.value.trim(),person:who,link:entry.source||els.link.value.trim(),kind:entry.file?.type==='application/pdf'?'document':entry.kind?.value||els.kind.value,note}
  };
  f.onsubmit=async ev=>{
   ev.preventDefault();if(busy)return;
   if(!listLinks(false))return;
   const data=describe({});
   if(!data.name){report('Enter your name.');els.sender.focus();return}
   if(!files.length&&!data.note&&!data.link){report('Choose a file, add a link or write a note.');return}
   if(data.link&&!/^https:\/\//i.test(data.link)){report('Use a secure link starting with https.');els.link.focus();return}
   const pending=files.length?files.filter(x=>!x.done):[{}];
   if(!pending.length){dialog.close();return}
   const long=pending.find(x=>describe(x).note.length>5000);
   if(long){report('Shorten the shared note or the note for '+long.file.name+'. The combined limit is 5,000 characters.');return}
   if(pending.some(x=>x.file?.size>24000000)&&!els.resize.checked){report('Choose smaller copies for images over 24 MB or use a Drive link.');els.resize.focus();return}
   const resize=els.resize.checked;
   lock(true);
   try{
    for(const [index,entry]of pending.entries()){
     const line='Sending '+(index+1)+' of '+pending.length;
     const progress=message=>{if(entry.msg)entry.msg.textContent=message;report(line+' · '+message,'ok')};
     entry.failed=false;
     try{
      if(entry.card)entry.card.removeAttribute('data-error');
      progress('Keep this page open.');
      const answer=await postEntry(entry,describe(entry),resize,progress);
      if(!answer.ok)throw Error('The editor could not confirm receipt.');
      entry.done=true;entry.duplicate=!!answer.duplicate;
      if(entry.card){
       entry.card.dataset.sent='yes';entry.card.querySelector('details').open=false;
       entry.msg.textContent=entry.duplicate?'Already received':'Received';
       discard(entry)
      }
     }catch(e){
      if(!entry.card)throw e;
      entry.failed=true;entry.card.dataset.error='yes';entry.msg.textContent=e.message;
      if([401,403,429].includes(e.status))break
     }
    }
    const all=files.length?files:pending,done=all.filter(x=>x.done),duplicates=done.filter(x=>x.duplicate).length;
    if(done.length!==all.length){
     const failed=all.find(x=>x.failed);
     const left=all.length-done.length;
     update();report(done.length+' received · '+left+' left. '+(failed?.msg.textContent||'Please try again.')+(files.some(x=>x.source)?' Only unsent items will be retried.':' Only unsent files will be retried.'));
     return
    }
    complete=true;
    const title=node('h2',duplicates===done.length?'Already received':'Sent to the editor');title.id='gift-title';
    const receipt=node('div',null,'gift-receipt');
    for(const entry of done){
     if(!entry.file)continue;
     const name=node('span',entry.file.name);
     const detail=node('small',entry.duplicate?'Already received':entry.source?'Link':entry.copy?'Smaller copy':'Original');
     const line=node('div');line.append(name,detail);receipt.append(line);
     release(entry)
    }
    row.replaceChildren(button('Done',()=>dialog.close(),'gift-solid'),button('Send another',()=>{
     window.removeEventListener('beforeunload',warn);dialog.onclose=null;dialog.close();dialog.remove();send(defaultName,originalRef)
    }));
    f.replaceChildren(node('div','The Ancestors   /   Family archive','gift-over'),title,node('p',(done.length-duplicates)+' new · '+duplicates+' already in the inbox. The editor can now review the material and connect it to the right relatives.'),receipt,row);
    dialog.scrollTop=0
   }catch(e){report(e.message)}
   finally{lock(false);if(complete)row.firstChild.focus({preventScroll:true})}
  }
 }
 function inbox(){
  const box=$('gift-list'),status=$('gift-status'),toggle=$('gift-toggle'),pane=$('gift-pane');
  let seq=0,items=[],stories=[];
  const bar=node('div',null,'gift-filter');
  bar.innerHTML=`<label>Find a contribution<input type="search" placeholder="Sender, person, file or note" autocomplete="off"></label>
   <label>Review<select><option value="any">All items</option><option value="new">New</option><option value="done">Reviewed</option></select></label>
   <label>Type<select><option value="any">All types</option><option value="document">Scans</option><option value="photo">Photos</option><option value="link">Links</option><option value="note">Notes</option></select></label>`;
  bar.hidden=true;box.before(bar);
  const search=bar.querySelector('input'),[state,type]=bar.querySelectorAll('select');
  const norm=text=>String(text||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  const share=button('Copy invitation link',async()=>{
   const link=location.origin+'/?contribute=1';
   try{await navigator.clipboard.writeText(link);share.textContent='Link copied';setTimeout(()=>{share.textContent='Copy invitation link'},2500)}
   catch{prompt('Copy this invitation link. Relatives still need family access.',link)}
  });
  toggle.parentElement.append(share);
  function filter(){
   let count=0,visible=0;
   const terms=norm(search.value).split(/\s+/).filter(Boolean);
   for(const [i,q] of items.entries()){
    if(!q.reviewed)count++;
    const ok=state.value==='any'||(state.value==='done')===!!q.reviewed;
    const kind=type.value==='any'||(type.value==='link'?q.link:type.value==='note'?!q.type&&q.note:q.type&&type.value===q.kind);
    const text=norm([q.name,q.person,q.note,q.filename,q.type,q.link].join(' '));
    const shown=!!(ok&&kind&&terms.every(t=>text.includes(t)));
    box.children[i].hidden=!shown;if(shown)visible++
   }
   status.textContent=items.length?(visible===items.length?count+' to review · '+items.length+' total':visible+' of '+items.length+' shown · '+count+' to review'):'Nothing in the inbox yet.'
  }
  search.oninput=state.onchange=type.onchange=()=>{filter();box.scrollTop=0};
  function reset(){
   items=[];stories=[];box.replaceChildren();bar.hidden=true;status.textContent='';
  }
  async function refresh(){
   const n=++seq,scroll=box.scrollTop;
   reset();status.textContent='Opening the inbox…';
   try{
    const response=await request('list');
    if(n!==seq||$('editor').hidden||pane.hidden)return;
    stories=response.stories||[];
    items=response.items.sort((a,b)=>Number(!!a.reviewed)-Number(!!b.reviewed));
    for(const q of items){
     const art=node('article',null,'gift-card'),line=node('div',null,'gift-row'),note=node('small');
     note.setAttribute('role','status');
     art.append(node('small',(q.reviewed?'Reviewed':'New')+' · '+new Date(q.created).toLocaleDateString()+' · '+q.name),
       node('h3',q.person||'Family contribution'));
     if(q.type){
      const info=[q.filename||q.type.split('/')[1].toUpperCase(),q.size?fileSize(q.size):null,q.kind==='photo'?'Album photo':'Document'];
      art.append(node('div',info.filter(Boolean).join(' · '),'gift-file-name'))
     }
     if(q.note)art.append(node('p',q.note));
     if(q.link){
      const a=node('a','Open shared source ↗','gift-button');
      a.href=q.link;
      if(a.protocol==='https:'){a.target='_blank';a.rel='noreferrer noopener';line.append(a)}
     }
     function current(){
      if(n!==seq||$('editor').hidden||pane.hidden)throw Error('Open the inbox to continue.')
     }
     const file=async()=>{
      const parts=[];
      current();
      if(q.partCount){
       for(let number=0;number<q.partCount;number++){
        current();
        note.textContent='Opening part '+(number+1)+' of '+q.partCount+'…';
        parts.push(await request('get',{id:q.id,number}))
       }
      }else parts.push(await request('get',{id:q.id}));
      current();
      const suffix=q.type.split('/')[1];
      const stem=q.filename?.replace(/\.[^.]*$/,'').replace(/[.\s]+$/,'').replace(/[\x00-\x1f\/:*?"<>|\\]/g,'-')||'family-record';
      const original=new File(parts,stem+'.'+suffix,{type:q.type});
      if(q.size&&original.size!==q.size)throw Error('The download was interrupted. Try again.');
      note.textContent='';return original
     };
     function action(label,fn){
      const b=button(label,async()=>{
       const all=[...art.querySelectorAll('button')];
       for(const btn of all)btn.disabled=true;
       try{current();note.textContent='';await fn()}catch(e){note.textContent=e.message}
       finally{for(const btn of all)btn.disabled=false}
      });
      line.append(b)
     }
     if(q.type&&q.kind==='document'&&window.reviewSheet){
      action('Review pages',()=>window.reviewSheet({item:q,file,profiles:window.familyInboxProfiles(),stories,refresh,request,bring}));
      for(const s of q.sheets||[]){
       const row=node('div',null,'gift-row sheet-saved');
       const post=stories.find(p=>p.id===s.job);
       row.append(node('span','Page '+s.page+' · '+(s.active&&post?post.title:'Hidden from the archive')));
       const remove=button('Remove copy',async()=>{
        if(!confirm('Remove this page from the family archive? The editor will keep the original.'))return;
        remove.disabled=true;
        try{await request('removePage',{id:q.id,sheet:s.id});await refresh()}catch(e){note.textContent=e.message;remove.disabled=false}
       });
       row.append(remove);art.append(row)
      }
     }
     if(q.type)action('Download '+q.type.split('/')[1].toUpperCase(),async()=>{
      const f=await file(),url=URL.createObjectURL(f),a=node('a');a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
     });
     if(q.type||q.note)action(q.type==='application/pdf'?'Import PDF text':'Prepare AI draft',async()=>{
      note.textContent='Preparing…';
      const f=q.type?await file():null;
      current();await window.receiveFamilyRecord(q,f);
      note.textContent='Check the person and source in the editor before sending.'
     });
     if(q.link){
      const u=new URL(q.link);
      const privateLink=/^(?:drive|docs|photos)\.google\.com$|^(?:www\.)?(?:dropbox\.com|icloud\.com|1drv\.ms|onedrive\.live\.com)$/i.test(u.hostname)||
       [...u.searchParams.keys()].some(k=>/token|secret|credential|password|signature|auth|api[_-]?key|session|^sig$/i.test(k));
      if(!privateLink&&u.protocol==='https:')action('Use public link',async()=>{
       if(!confirm('Is this a public page? A shared folder or private invitation should stay in the inbox.'))return;
       await window.receiveFamilyRecord(q,null,0,true);
       note.textContent='Review the link before sending to AI.'
      });
     }
     action(q.reviewed?'Return to inbox':'Mark reviewed',async()=>{await request('review',{id:q.id,reviewed:!q.reviewed});await refresh()});
     art.append(line,note);box.append(art)
    }
    bar.hidden=!items.length;filter();box.scrollTop=scroll
   }catch(e){if(n===seq){reset();status.textContent=e.message}}
  }
  toggle.onclick=()=>{
   pane.hidden=!pane.hidden;toggle.setAttribute('aria-expanded',String(!pane.hidden));
   if(!pane.hidden)refresh();else{seq++;reset()}
  };
  $('gift-reload').onclick=refresh;
  new MutationObserver(()=>{if($('editor').hidden){seq++;reset();search.value='';type.value=state.value='any';pane.hidden=true;toggle.setAttribute('aria-expanded','false')}}).observe($('editor'),{attributes:true,attributeFilter:['hidden']})
 }
 if($('gift-toggle')){inbox();return}
 // A reader may contribute a source without leaving the current guide.
 window.shareFamilyRecord=subject=>send(typeof subject==='string'?subject.slice(0,240):'');
 let wanted=new URLSearchParams(location.search).get('contribute')==='1';
 function attach(){
  if(!window.DATA||$('entry'))return;
  if(wanted){
   wanted=false;
   const ref=location.hash.match(/^#for-([a-f0-9]{18})$/)?.[1];
   const person=ref&&window.DATA.people?.find(v=>v.ref===ref);
   send(person?.name||'',person?.ref||'')
  }
  for(const block of document.querySelectorAll('.memo-callout,.notebook-open')){
   const parent=block.matches('.memo-callout')?block:block.parentElement;
   if(block.nextElementSibling?.classList.contains("gift-open"))continue;
   if(!parent||parent.querySelector('.gift-open'))continue;
   const id=block.querySelector('[data-act^="newMemo:"]')?.dataset.act.split(':')[1];
   const person=id&&window.DATA.people.find(p=>p.id===id);
   const btn=button('Share a record',()=>send(person?.name||'',person?.ref||''),'gift-open');
   if(block.matches('.memo-callout'))block.after(btn);else parent.append(btn);
   if(block.matches('.memo-callout'))btn.style.marginTop='10px'
  }
 }
 window.addEventListener('hashchange',()=>{
  if(!/^#for-[a-f0-9]{18}$/.test(location.hash)||new URLSearchParams(location.search).get('contribute')!=='1')return;
  // Keep an in-progress submission intact when the reader navigates.
  if($('family-gift'))return;
  wanted=true;attach()
 });
 let frame;
 new MutationObserver(()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;attach()})}).observe(document.body,{childList:true,subtree:true});
 attach()
})();
