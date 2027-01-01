const form=document.querySelector('#access'),message=document.querySelector('#message');
async function readSealed(path,key,signal) {
  const response=await fetch('/records/'+path,{cache:'no-cache',signal});
  if(!response.ok)throw Error('File unavailable');
  const bytes=new Uint8Array(await response.arrayBuffer());
  return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
}
async function readCollection(key){
  if(typeof DecompressionStream==='function'){
    try{
      const input=await readSealed('compact.bin',key);
      const stream=new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip'));
      return await new Response(stream).json()
    }catch{
      // Older cached clients and incomplete transfers can use the full edition.
    }
  }
  const backup=JSON.parse(new TextDecoder().decode(await readSealed('collection.bin',key)));
  if(backup.format!=='parts-v1')return backup;
  if(!Array.isArray(backup.chunks)||!backup.chunks.every(name=>/^[a-f0-9]{18}\.bin$/.test(name)))throw Error('Invalid archive');
  const parts=await Promise.all(backup.chunks.map(name=>readSealed(name,key)));
  const json=new Blob(parts);
  if(json.size!==backup.size)throw Error('Incomplete archive');
  return JSON.parse(await json.text())
}
// Personal photo labels stay in this browser. They use a separate key derived
// after unlock, and storage contains only authenticated, encrypted values.
async function enableLocalEntries(raw,data,name,prop,save){
 const text=new TextEncoder(),parameters={name:'HKDF',hash:'SHA-256',salt:text.encode('private gallery, v1'),info:text.encode(name)};
 const secret=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);
 const vaultKey=await crypto.subtle.deriveKey(parameters,secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 let previous=localStorage.getItem(name);
 if(previous){
  const bytes=Uint8Array.from(atob(previous),c=>c.charCodeAt(0));
  const contents=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},vaultKey,bytes.subarray(12));
  data[prop]=JSON.parse(new TextDecoder().decode(contents))
 }
 window[save]=async labels=>{
  const iv=crypto.getRandomValues(new Uint8Array(12)),body=text.encode(JSON.stringify(labels));
  const result=await crypto.subtle.encrypt({name:'AES-GCM',iv},vaultKey,body);
  const joined=new Uint8Array(12+result.byteLength);joined.set(iv);joined.set(new Uint8Array(result),12);
  let b='';for(let i=0;i<joined.length;i+=16384)b+=String.fromCharCode(...joined.subarray(i,i+16384));
  if(localStorage.getItem(name)!==previous)throw new Error('Reload before making changes in a second tab.');
  const updated=Object.keys(labels).length?btoa(b):null;
  if(updated)localStorage.setItem(name,updated);else localStorage.removeItem(name);
  previous=updated
 }
}
// A shareable reading copy of one index entry. Source fields stay encrypted
// with the collection. The browser draws and exports only the requested row.
async function indexImage(item,small){
 const {line,part,fields}=item.indexEntry;
 const [number,first,middle,last,suffix,sex,mother,date,place]=fields;

 const box=document.createElement('canvas'),scale=small?.3:1;
 box.width=item.w*scale;box.height=item.h*scale;
 const ctx=box.getContext('2d');
 if(!ctx)throw Error('Canvas unavailable');
 ctx.scale(scale,scale);
 if(document.fonts)await Promise.all([document.fonts.load('48px Caslon'),document.fonts.load('600 30px DM')]).catch(()=>{});
 const ink='#233b32',quiet='#535e54',paper='#fffdf5',gold='#8c662e';
 function fill(c,x,y,w,h){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 function label(text,x,y,w,size,color=ink,face='600 {n}px DM,sans-serif',side='left'){
  ctx.fillStyle=color;ctx.textAlign=side;
  do{ctx.font=face.replace('{n}',String(size--))}while(ctx.measureText(text).width>w&&size>19);
  ctx.fillText(text,x,y,w)
 }
 const title='{n}px Caslon, Georgia, serif';
 const mono='{n}px monospace';

 fill(paper,0,0,item.w,item.h);fill(ink,0,0,item.w,18);
 fill(ink,72,185,1536,3);
 if(item.indexEntry.kind==='service'||item.indexEntry.kind==='marriage'){
  const {kind,part,headings}=item.indexEntry,service=kind==='service';
  const pretty=value=>/^\d{4}-\d\d-\d\d$/.test(value)?new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',day:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')):value||'—';
  label(service?'Years of service':'Texas marriages',72,131,985,86,ink,title);
  label(service?'VETERANS AFFAIRS    /    BIRLS':'MARRIAGE INDEX    /    TEXAS',1608,107,582,30,gold,undefined,'right');
  if(service){
   label('NAME AS INDEXED',72,260,905,25,quiet);
   fill('#e2eadb',65,287,888,101);
   label(fields.slice(0,4).filter(Boolean).join(' '),88,360,842,65,ink,title);
   for(let j=0;j<2;j++){
    const x=986+324*j;
    label(headings[j+4].toUpperCase(),x,260,282,25,quiet);
    label(pretty(fields[j+4]),x,353,300,42,ink,title)
   }
   const n=(fields.length-6)/3;
   const xs=[72,560,1120],ws=[454,512,486];
   ['BRANCH','ENTRY DATE','RELEASE DATE'].forEach((s,j)=>label(s,xs[j],481,ws[j],26,quiet));
   for(let i=0;i<n;i++){
    const y=n===1?644:552+96*i;
    fill('#c5c8bb',72,n===1?532:y-62,1536,2);
    for(let j=0;j<3;j++)label(pretty(fields[i*3+j+6]),xs[j],y,ws[j],n===1?61:45,ink,title)
   }
  }else{
   for(let j=0;j<2;j++){
    const x=72+j*785;
    label(headings[j].toUpperCase(),x,266,743,26,quiet);
    fill('#f1e8ce',x-6,303,754,105);
    label(fields[j],x+20,379,708,66,ink,title)
   }
   field('DATE OF MARRIAGE',item.date,72,543,742);
   field('COUNTY IN THE INDEX',fields[3],857,543,742);
   label('Date as entered    '+fields[2],72,705,940,29,quiet);
  }
  fill('#efeee5',0,811,1680,179);
  label(service?'U.S. DEPARTMENT OF VETERANS AFFAIRS    /    RECLAIM THE RECORDS':'TEXAS DEPARTMENT OF STATE HEALTH SERVICES    /    VITAL STATISTICS',72,870,1536,25,quiet);
  label(part+'     ·     Row '+line.toLocaleString('en-US'),72,940,1535,39,ink,mono);
  label(service?'Selected fields from the VA index. Row count includes the header.':'Selected fields from the state marriage index. The certificate is held separately.',72,1071,1245,26,quiet);
  label('Reading copy',1608,1072,322,28,gold,undefined,'right');
  return new Promise((resolve,reject)=>box.toBlob(blob=>blob?resolve(blob):reject(Error('Extract unavailable')),'image/png'))
 }
 if(item.indexEntry.kind==='army'){
  // Lay out selected fields for reading. No signatures, seals, facsimile
  // styling, service numbers or personal measurements are reconstructed.
  const {station,origin,caution}=item.indexEntry;
  const [name,rawDate,code,year,place]=fields;
  label('Army enlistments',72,131,900,86,ink,title);
  label(caution?'POSSIBLE MATCH   /   DATA EXTRACT':'DATA EXTRACT   /   1938–1946',1608,107,630,30,gold,undefined,'right');
  label('NAME IN THE FILE',72,267,860,27,quiet);
  label('ARMY ENTRY DATE',980,267,623,27,quiet);
  fill('#e2eadb',65,302,867,102);fill('#e2eadb',964,302,644,102);
  label(name,87,377,825,65,ink,title);
  label(item.date,984,377,600,68,ink,title);
  field('ENLISTMENT STATION',station,72,495,880);
  field('STATION CODE',code,1030,495,260);
  field('DATE CODE',rawDate,1355,495,258);
  fill('#c5c8bb',72,618,1536,2);
  field('BIRTH YEAR','19'+year,72,687,315);
  field('NATIVITY CODE',place,457,687,300);
  field('BIRTHPLACE AS CODED',origin,858,687,750);
  fill('#efeee5',0,811,1680,179);
  label('NATIONAL ARCHIVES    /    CATALOG 1263923',72,872,1480,24,quiet);
  label('ASNEF.FIN.DAT     ·     Record '+line.toLocaleString('en-US'),72,940,1535,40,ink,mono);
  label('Selected fields from the electronic file. Dates use day, month, year.',72,1072,1200,27,quiet);
  label('Reading copy',1608,1072,374,28,gold,undefined,'right');
  return new Promise((resolve,reject)=>box.toBlob(blob=>blob?resolve(blob):reject(Error('Extract unavailable')),'image/png'))
 }
 const [y,m,d]=date.split('-').map(Number);
 const dateText=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',day:'numeric',timeZone:'UTC'}).format(Date.UTC(y,m-1,d));
 label('Ohio Birth Index',72,131,850,86,ink,title);
 label('INDEX EXTRACT    /    '+part.replace('-','–'),1608,107,640,30,gold,undefined,'right');
 const name=[first,middle,last,suffix].filter(Boolean).join(' ');
 label('CHILD’S NAME AS INDEXED',72,267,818,27,quiet);
 label('DATE OF BIRTH',955,267,623,27,quiet);
 fill('#fbe78b',65,302,830,102);fill('#fbe78b',946,302,662,102);
 label(name,87,377,783,70,ink,title);
 label(dateText,968,377,618,70,ink,title);
 function field(key,value,x,y,w){
  label(key,x,y,w,25,quiet);
  label(value||'—',x,y+64,w,43,ink)
 }
 field('CITY OF BIRTH',place,72,500,570);
 field('MOTHER’S MAIDEN NAME',mother,733,500,595);
 field('SEX',sex,1435,500,105);
 fill('#c5c8bb',72,618,1536,2);
 field('STATE FILE NUMBER',number,72,688,556);
 field('SOURCE FILE',part+'.csv',733,688,520);
 field('ROW',line.toLocaleString('en-US'),1325,688,279);
 fill('#efeee5',0,811,1680,180);
 label('ORIGINAL ROW   /   NINE FIELDS IN SOURCE ORDER',72,875,1480,24,quiet);
 label(fields.join(','),72,941,1536,32,ink,mono);
 label('Reclaim the Records    ·    Internet Archive    ·    Row count includes the header',72,1072,1130,26,quiet);
 label('Not a birth certificate',1608,1072,374,28,gold,undefined,'right');
 return new Promise((resolve,reject)=>box.toBlob(blob=>blob?resolve(blob):reject(Error('Extract unavailable')),'image/png'))
}

// The compressed supplement and the full, backwards-compatible one are
// independently sealed. A different release or a failed transfer falls
// back to the full supplement. Apply exactly one, after both reads finish.
async function readSupplement(key,release){
 const name=document.querySelector('meta[name="archive-supplement"]')?.content;
 if(release&&/^[a-f0-9]{18}\.bin$/.test(name||'')&&typeof DecompressionStream==='function'){
  try{
   const input=await readSealed(name,key);
   const stream=new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip'));
   const packed=await new Response(stream).json();
   if(packed.release===release&&packed.patch?.base)return packed.patch
  }catch{
   // A stale CDN response, damaged file, or missing stream support can
   // still use the same authenticated data that older readers request.
  }
 }
 return JSON.parse(new TextDecoder().decode(await readSealed('edition.bin',key)))
}

async function openArchive(keyString){
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(keyString),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);
 const release=document.querySelector('meta[name="archive-edition"]')?.content;
 const [data,extra]=await Promise.all([readCollection(key),readSupplement(key,release)]);
 window.archiveEdition.apply(data,extra);
 if(release)data.edition=release;
 try{data.sharedRevision=await window.applyUpdates(data)}
 catch{data.sharedRevision=null}

 try{
  window.memoryStore=await openMemoryStore(Uint8Array.from(atob(keyString),c=>c.charCodeAt(0)))
 }catch{window.memoryStore=null}
 const rawKey=Uint8Array.from(atob(keyString),c=>c.charCodeAt(0));
 try{await enableLocalEntries(rawKey,data,'ancestors:photo-labels:1','personalLabels','storePhotoLabels')}catch{data.readOnlyLabels=true}
 try{await enableLocalEntries(rawKey,data,'ancestors:bookmarks:1','bookmarks','storeBookmarks')}catch{data.bookmarks={}}
 try{await enableLocalEntries(rawKey,data,'ancestors:reading:1','readingPositions','storeReadingPositions')}catch{data.readingPositions={}}
 if(data.editions?.length){
  window.fetchEdition=async (index,onProgress,signal)=>{
   const item=data.editions[index],parts=Array(item.chunks.length);
   let next=0,received=0;
   async function worker(){
    while(next<parts.length){
     const i=next++;
     for(let attempt=0;attempt<3;attempt++){
      if(signal.aborted)throw new DOMException('Canceled','AbortError');
      try{parts[i]=await readSealed(item.chunks[i],key,signal);break}
      catch(e){
       if(attempt===2||signal.aborted)throw e;
       await new Promise(done=>setTimeout(done,500*(attempt+1)));
      }
     }
     received+=parts[i].byteLength;
     onProgress(received/item.size)
    }
   }
   await Promise.all(Array.from({length:Math.min(3,parts.length)},worker));
   if(received!==item.size)throw Error('Incomplete PDF');
   return new Blob(parts,{type:'application/pdf'})
  }
 }
 const cache=new Map();
 function formattedEntry(item,small=false){
  const id=item.img+(small?'#small':'');
  if(!cache.has(id))cache.set(id,indexImage(item,small).then(blob=>URL.createObjectURL(blob)).catch(err=>{cache.delete(id);throw err}));
  return cache.get(id)
 }
 async function load(item){
  if(item.indexEntry)return formattedEntry(item);
  if(!cache.has(item.img)){
   let path=item.img;
   /* linked scans */
   const shared=/^(update|sheet)-([a-f0-9]{32})[.]jpg$/.exec(path);
   const bytes=shared?fetch('/api/updates?'+(shared[1]==='sheet'?'scan':'photo')+'='+shared[2],{cache:'no-store'}).then(r=>{
    if(!r.ok)throw Error('Photo unavailable');
    return r.arrayBuffer()
   }):readSealed(path,key);
   cache.set(path,bytes.then(buf=>URL.createObjectURL(new Blob([buf],{type:item.mime}))).catch(err=>{cache.delete(path);throw err}));
  }
  return cache.get(item.img)
 }
 // Optional browsing copies keep the whole source frame. Never use them for
 // inspection, download or printing. A failed preview falls back to its scan.
 const previews=new Map();
 const safeBatch=path=>/^[a-f0-9]{18}[.]bin$/.test(path);
 for(const [path,items] of Object.entries(extra.previewBatches||{})){
  if(!safeBatch(path)||!items||typeof items!=='object')continue;
  for(const [source,slice] of Object.entries(items)){
   if(!safeBatch(source)||source===path||!Array.isArray(slice)||slice.length!==2)continue;
   const [offset,length]=slice;
   if(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(length)&&length>0&&offset+length<=4*1024*1024)
    previews.set(source,[path,offset,length])
  }
 }
 const batches=new Map();
 function smallImage(item){
  if(item.indexEntry)return formattedEntry(item,true);
  const [path,offset,length]=item.small||previews.get(item.img);
  const id=path+'#'+offset;
  if(!cache.has(id)){
   if(!batches.has(path)){
    batches.set(path,readSealed(path,key).then(buffer=>new Blob([buffer])).catch(err=>{batches.delete(path);throw err}));
   }
   cache.set(id,batches.get(path).then(batch=>{
    if(batch.size<offset+length)throw Error('Bad preview size');
    return URL.createObjectURL(batch.slice(offset,offset+length,'image/webp'))
   }).catch(()=>{cache.delete(id);return load(item)}))
  }
  return cache.get(id)
 }
 const media=[...Object.values(data.photos),...data.art,...data.art.flatMap(a=>a.earlierScans||[]),...Object.values(data.volumes||{}).flatMap(x=>x.pages)];
 const lookup=new Map(media.map(item=>[item.img,item]));
 const seen=new WeakSet();
 const observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
   observer.unobserve(e.target);
   showMedia(e.target);
  }
 },{rootMargin:'170px 0px'});
 const atSource=new WeakSet();
 async function showMedia(node,forPrint=false){
  if(!node.isConnected)return;
  const item=lookup.get(node.dataset.asset);
  if(!item)return;
  const message=node.closest('.picture')?.querySelector('.scan-status');
  try {
   const preview=previews.has(item.img);
   const full=node.closest('#photo,#printing,.book,.folio,.pair-surface')&&!node.matches('.album-paper-picture')||
    (!item.small&&!item.indexEntry&&!preview)||node.localName==='image'&&item.previewRegion||
    preview&&(forPrint||node.closest('.sb-leaf:not(.sb-whole) .sb-photo'));
   if(full)atSource.add(node);
   const src=await (full?load(item):smallImage(item));
   if(!node.isConnected||(!full&&atSource.has(node)))return;
   node.setAttribute(node.localName==='image'?'href':'src',src);
   if(message)message.hidden=true;
  }catch{
   const notice='This image is unavailable. Open the original source to view it.';
   node.setAttribute('aria-label',notice);
   if(message)message.textContent=notice;
   else node.alt='Image unavailable';
  }
 }
 function updateImages(el=document){
  const candidates=el.nodeType===1&&el.matches('[data-asset]')?[el]:el.querySelectorAll('[data-asset]');
  candidates.forEach(node=>{
   if(seen.has(node))return;
   seen.add(node);
   if(node.closest('.duo-results,.pair-options,.sb-page,.sb-strip,.town-images,.archive,.family-page,.saved-page,.chapter-page,#release-results,#school-pages,#panel,#start-results,#cards,#hits,.pick-options,.book,.read-story,.notes')&&!node.closest('#printing'))observer.observe(node);
   else showMedia(node);
  });
 }
 window.preparePrint=async root=>{
  const nodes=Array.from(root.querySelectorAll('img[data-asset],image[data-asset]'));
  await Promise.allSettled(nodes.map(async node=>{
   // A lazy, off-screen image can stay undecoded for the entire print job.
   if(node.localName==='img')node.loading='eager';
   observer.unobserve(node);
   seen.add(node);
   await showMedia(node,true);
   if(node.decode)await node.decode();
  }));
  await document.fonts.ready;
 };
 window.DATA=Object.assign(data,window.MAPS);
 const script=document.createElement('script');script.src='/family.js';
 await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.body.append(script)});
 new MutationObserver(mutations=>{
  for(const m of mutations)for(const node of m.removedNodes){
   if(node.nodeType===1){observer.unobserve(node);node.querySelectorAll('[data-asset]').forEach(el=>observer.unobserve(el))}
  }
  for(const m of mutations)for(const node of m.addedNodes)if(node.nodeType===1)updateImages(node);
 }).observe(document.body,{childList:true,subtree:true});
 document.querySelector('#entry').remove();
 if(data.sharedRevision===null)window.notify?.('Shared updates could not load. The original archive is available.');
 updateImages();
}
async function authenticate(payload){
 const response=await fetch('/api/unlock',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(!response.ok){
  if(response.status===401&&payload.action==='resume')return;
  message.textContent=response.status===401?'That code didn’t match. Please try again.':response.status===429?'Please wait a minute before trying again.':'The archive is temporarily unavailable.';
  return;
 }
 const {key}=await response.json();
 if(!key)return;
 form.reset();
 message.textContent='Opening the archive…';
 await openArchive(key)
}
let opening=false;
async function enter(payload){
 if(opening)return;
 opening=true;
 const button=form.querySelector('button');
 form.classList.add('checking');button.disabled=true;
 message.textContent=payload.action?'Checking this device…':'Opening the archive…';
 try{
  await authenticate(payload);
  if(message.textContent==='Checking this device…')message.textContent=''
 }catch{message.textContent='Couldn’t load the archive. Check your connection and retry.'}
 finally{opening=false;form.classList.remove('checking');button.disabled=false}
}
form.onsubmit=event=>{
 event.preventDefault();
 return enter({code:form.elements.code.value.trim()})
};
window.lockFamilyArchive=async()=>{
 try{
  const r=await fetch('/api/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});
  if(!r.ok)throw Error();
  try{localStorage.setItem('archive-lock',String(Date.now()))}catch{}
  location.replace('/');
 }catch{window.notify?.('Couldn’t sign out. Check your connection and try again.')}
};
window.addEventListener('storage',e=>{if(e.key==='archive-lock')location.reload()});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
enter({action:'resume'});
