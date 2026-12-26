// Live family contributions never leave the browser unless a file is exported.
// Independent Web Crypto keys separate stored entries, export files and photo labels.
async function openMemoryStore(raw){
  const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
  const root=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);
  const derive=kind=>crypto.subtle.deriveKey({
    name:'HKDF',hash:'SHA-256',salt:encoder.encode('family notebook, v1'),info:encoder.encode(kind)
  },root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const [dataKey,fileKey]=await Promise.all([derive('local'),derive('export')]);
  const magic='Ancestors-v1';
  async function seal(obj,key,context){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(context)},key,encoder.encode(JSON.stringify(obj)));
    const bytes=new Uint8Array(12+body.byteLength);
    bytes.set(iv);
    bytes.set(new Uint8Array(body),12);
    return bytes
  }
  async function unseal(bytes,key,context){
    const body=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:encoder.encode(context)},key,bytes.subarray(12));
    return JSON.parse(decoder.decode(body))
  }
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('ancestors-notebook',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('entries',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Notebook blocked'))
  });
  db.onversionchange=()=>db.close();
  // A version stamp lets two tabs add entries independently. A stale edit can
  // never overwrite a version made in the other tab.
  const seen=new Map();
  const records=await new Promise((resolve,reject)=>{
    const tx=db.transaction('entries');
    const request=tx.objectStore('entries').getAll();
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error)
  });
  const items=[];
  let errors=0;
  for(const {id,version,data} of records){
    try{
      const value=await unseal(data,dataKey,id+'/'+version);
      if(value.id!==id)throw new Error('Unexpected record');
      seen.set(id,version);
      items.push(value)
    }catch{errors++}
  }
  async function change(save,remove=[]){
    const ids=[...save.map(o=>o.id),...remove];
    if(new Set(ids).size!==ids.length)throw new Error('Duplicate change');
    const edits=new Map();
    for(const o of save){
      const version=crypto.randomUUID();
      const data=await seal(o,dataKey,o.id+'/'+version);
      edits.set(o.id,{id:o.id,version,data})
    }
    await new Promise((resolve,reject)=>{
      let conflict=false;
      const tx=db.transaction('entries','readwrite'),store=tx.objectStore('entries');
      tx.onabort=()=>reject(conflict?new Error('Stale entry'):tx.error);
      tx.oncomplete=resolve;
      for(const id of ids){
        const req=store.get(id);
        req.onsuccess=()=>{
          if(conflict)return;
          if(req.result?.version!==seen.get(id)){conflict=true;tx.abort();return}
          if(edits.has(id))store.put(edits.get(id));
          else store.delete(id)
        }
      }
    });
    for(const [id,item] of edits)seen.set(id,item.version);
    for(const id of remove)seen.delete(id)
  }
  return {
    items,errors,change,
    async pack(entries){
      const data=await seal(entries,fileKey,magic);
      return new Blob([magic,data],{type:'application/octet-stream'})
    },
    async unpack(file){
      if(await file.slice(0,magic.length).text()!==magic)throw new Error('Unexpected file');
      return unseal(new Uint8Array(await file.slice(magic.length).arrayBuffer()),fileKey,magic)
    }
  }
}
