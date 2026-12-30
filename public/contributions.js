(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
 function button(label,fn,cls=''){
  const b=node('button',label,'gift-button '+cls);b.type='button';b.onclick=fn;return b
 }
 async function request(action,values={}){
  const r=await fetch('/api/contributions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values}),cache:'no-store'});
  if(!r.ok){const v=await r.json().catch(()=>({}));throw Error(v.error||(r.status===413?'File too large. Use a Drive link instead.':'Could not reach the family inbox. Please try again.'))}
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
 function send(defaultName=''){
  if($('family-gift'))return;
  const dialog=node('dialog');dialog.id='family-gift';dialog.className='gift-box';
  dialog.innerHTML=`<form class="gift-inner"><div class="gift-over">The Ancestors &nbsp; / &nbsp; Family archive</div>
   <h2>Share with the family</h2><p>Send a record, a photograph or a memory to the archive editor. Only the editor can open your submission until it’s reviewed.</p>
   <label>Your name<input name="sender" autocomplete="name" required maxlength="100"></label>
   <label>Who is this about?<input name="subject" maxlength="240" placeholder="Names as you know them"></label>
   <fieldset><legend>What are you sharing?</legend><label><input type="radio" name="kind" value="document" checked> Record or story</label><label><input type="radio" name="kind" value="photo"> Album photos</label></fieldset>
   <label>Attach files<input name="files" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp"></label>
   <small>PDF, JPEG, PNG or WebP. Up to 3 MB per file. Larger images can be resized on this device. For larger PDFs or whole albums, share a private Drive folder with the editor and paste its link below.</small>
   <div data-resize hidden><label class="gift-small"><input type="checkbox" name="resize"> Send smaller JPEG copies of images over 3 MB. My originals stay on my device.</label></div>
   <label>Google Drive, Ancestry or another source<input name="link" type="url" placeholder="https://" maxlength="2000"></label>
   <label>Details<textarea name="note" rows="3" maxlength="5000" placeholder="What happened? Who is pictured, from left to right? Include a date or place if known."></textarea></label>
   <small>Only share material you have permission to contribute. Cover sensitive numbers on certificates. Never include passwords.</small>
   <p role="status" aria-live="polite"></p>
   <div class="gift-row"><button type="submit" class="gift-button gift-solid">Send to editor</button><button type="button" class="gift-button" data-cancel>Cancel</button></div></form>`;
  document.body.append(dialog);
  const f=dialog.querySelector('form'),els=f.elements,status=f.querySelector('[role=status]'),row=f.querySelector('.gift-row');
  els.subject.value=defaultName;
  const picker=els.files,resize=f.querySelector('[data-resize]'),imageFile=x=>/^(?:image\/(?:jpeg|png|webp))$/.test(x.type);
  const large=x=>x.size>3000000;
  picker.onchange=()=>{
   const big=Array.from(picker.files).filter(large);
   resize.hidden=!big.some(imageFile);els.resize.checked=false;
   status.textContent=big.some(x=>!imageFile(x)||x.size>35000000)?'Use a private link for PDFs over 3 MB or images over 35 MB.':
     big.length?'Choose smaller copies above or provide a private link instead.':''
  };
  f.querySelector('[data-cancel]').onclick=()=>dialog.close();
  let busy=false;
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>dialog.remove();dialog.showModal();
  f.onsubmit=async ev=>{
   ev.preventDefault();if(busy)return;
   const files=Array.from(els.files.files),data={name:els.sender.value.trim(),person:els.subject.value.trim(),link:els.link.value.trim(),kind:els.kind.value,note:els.note.value.trim()};
   if(!files.length&&!data.note&&!data.link){status.textContent='Choose a file, add a link or write a note.';return}
   if(files.some(x=>!x.size||x.size>35000000||large(x)&&!imageFile(x))){status.textContent='Remove empty files, images over 35 MB and PDFs over 3 MB. You can paste a Drive link instead.';return}
   if(files.some(large)&&!els.resize.checked){status.textContent='Choose smaller copies above or use a Drive link.';els.resize.focus();return}
   if(!files.length)files.push(null);
   let done=0,dupes=0;busy=true;
   for(const el of els)el.disabled=true;
   try{
    for(const file of files){
     status.textContent='Sending '+(done+1)+' of '+files.length+'…';
     const result=await request('submit',{...data,file:file?await bring(await smaller(file)):''});
     done++;if(result.duplicate)dupes++
    }
    const title=node('h2',dupes===done?'Already received':'Sent to the editor');
    row.replaceChildren(button('Done',()=>dialog.close(),'gift-solid'),button('Send another',()=>{dialog.remove();send(defaultName)}));
    f.replaceChildren(title,node('p',(done-dupes)+' new · '+dupes+' already in the inbox. The editor can now review the material and connect it to the right relatives.'),row);
    row.firstChild.focus()
   }catch(e){status.textContent=(done?done+' received. You can retry the selection safely. ':'')+e.message}
   finally{busy=false;for(const el of els)el.disabled=false}
  }
 }
 function inbox(){
  const box=$('gift-list'),status=$('gift-status'),toggle=$('gift-toggle');let seq=0;
  async function refresh(){
   const n=++seq;status.textContent='Opening the inbox…';box.replaceChildren();
   try{
    const {items,stories=[]}=await request('list');
    if(n!==seq||$('editor').hidden)return;
    const count=items.filter(q=>!q.reviewed).length;
    status.textContent=items.length?count+' to review · '+items.length+' total':'Nothing in the inbox yet.';
    for(const q of items.sort((a,b)=>Number(!!a.reviewed)-Number(!!b.reviewed))){
     const art=node('article',null,'gift-card'),line=node('div',null,'gift-row'),note=node('small');
     art.append(node('small',(q.reviewed?'Reviewed':'New')+' · '+new Date(q.created).toLocaleDateString()+' · '+q.name),
       node('h3',q.person||'Family contribution'),node('p',q.note));
     if(q.link){const a=node('a','Open shared source ↗','gift-button');a.href=q.link;a.target='_blank';a.rel='noreferrer noopener';line.append(a)}
     const file=async()=>{const blob=await request('get',{id:q.id});return new File([blob],'family-record.'+q.type.split('/')[1],{type:q.type})};
     function action(label,fn){const b=button(label,async()=>{b.disabled=true;try{await fn()}catch(e){note.textContent=e.message}finally{b.disabled=false}});line.append(b)}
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
      await window.receiveFamilyRecord(q,f);
      note.textContent='Check the person and source in the editor before sending.'
     });
     action(q.reviewed?'Return to inbox':'Mark reviewed',async()=>{await request('review',{id:q.id,reviewed:!q.reviewed});await refresh()});
     art.append(line,note);box.append(art)
    }
   }catch(e){status.textContent=e.message}
  }
  toggle.onclick=()=>{const pane=$('gift-pane');pane.hidden=!pane.hidden;toggle.setAttribute('aria-expanded',String(!pane.hidden));if(!pane.hidden)refresh()};
  $('gift-reload').onclick=refresh;
  new MutationObserver(()=>{if($('editor').hidden){seq++;box.replaceChildren();status.textContent='';$('gift-pane').hidden=true;toggle.setAttribute('aria-expanded','false')}}).observe($('editor'),{attributes:true,attributeFilter:['hidden']})
 }
 if($('gift-toggle')){inbox();return}
 // A reader may contribute a source without leaving the current guide.
 window.shareFamilyRecord=subject=>send(typeof subject==='string'?subject.slice(0,240):'');
 let wanted=new URLSearchParams(location.search).get('contribute')==='1';
 function attach(){
  if(!window.DATA||$('entry'))return;
  if(wanted){wanted=false;send()}
  for(const block of document.querySelectorAll('.memo-callout,.notebook-open')){
   const parent=block.matches('.memo-callout')?block:block.parentElement;
   if(block.nextElementSibling?.classList.contains("gift-open"))continue;
   if(!parent||parent.querySelector('.gift-open'))continue;
   const id=block.querySelector('[data-act^="newMemo:"]')?.dataset.act.split(':')[1];
   const name=id?window.DATA.people.find(p=>p.id===id)?.name:'';
   const btn=button('Share a record',()=>send(name||''),'gift-open');
   if(block.matches('.memo-callout'))block.after(btn);else parent.append(btn);
   if(block.matches('.memo-callout'))btn.style.marginTop='10px'
  }
 }
 let frame;
 new MutationObserver(()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;attach()})}).observe(document.body,{childList:true,subtree:true});
 attach()
})();
