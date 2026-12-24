const form=document.querySelector('#access'),message=document.querySelector('#message');
async function readSealed(path,key) {
  const response=await fetch('/records/'+path,{cache:'no-cache'});
  if(!response.ok)throw Error('File unavailable');
  const bytes=new Uint8Array(await response.arrayBuffer());
  return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
}
async function openArchive(keyString){
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(keyString),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);
 const data=JSON.parse(new TextDecoder().decode(await readSealed('collection.bin',key)));
 const cache=new Map();
 async function load(item){
  if(!cache.has(item.img)){
   let path=item.img;
   cache.set(path,readSealed(path,key).then(buf=>URL.createObjectURL(new Blob([buf],{type:item.mime}))).catch(err=>{cache.delete(path);throw err}));
  }
  return cache.get(item.img)
 }
 const media=[...Object.values(data.photos),...data.art];
 const lookup=new Map(media.map(item=>[item.img,item]));
 const seen=new WeakSet();
 function updateImages(){
  document.querySelectorAll('img[data-asset],image[data-asset]').forEach(node=>{
   if(seen.has(node))return;
   seen.add(node);
   const item=lookup.get(node.dataset.asset);
   if(!item)return;
   load(item).then(url=>node.setAttribute(node.localName==='image'?'href':'src',url)).catch(()=>node.setAttribute('aria-label','Image unavailable. Open the original source to view.'));
  });
 }
 window.DATA=Object.assign(data,window.MAPS);
 const script=document.createElement('script');script.src='/family.js';
 await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.body.append(script)});
 new MutationObserver(updateImages).observe(document.body,{childList:true,subtree:true});
 document.querySelector('#entry').remove();
 updateImages();
}
form.onsubmit=async e=>{
 e.preventDefault();
 const btn=form.querySelector('button');btn.disabled=true;message.textContent='Opening the archive…';
 try{
  const res=await fetch('/api/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:form.elements.code.value.trim()})});
  if(!res.ok){message.textContent=res.status===401?'That code didn’t match. Please try again.':res.status===429?'Please wait a minute before trying again.':'The archive is temporarily unavailable.';return}
  form.reset();await openArchive((await res.json()).key)
 }catch{message.textContent='Couldn’t load the archive. Check your connection and retry.'}
 finally{btn.disabled=false}
}
