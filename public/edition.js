/* This edition travels inside the encrypted archive. No private details or
   authentication data belong in this shared loader. */
(function(root){
  'use strict';
  // Only reviewed pairs sharing a source. All indices refer to the unabridged
  // base timeline. Check every pair before removing either row from the view.
  function mergeEvents(rows,pairs,links,citations){
    const changes=new Map();
    const reject=()=>{throw Error('Reviewed event pair changed')};
    const matches=(row,saved)=>{
      if(!Array.isArray(row)||!Array.isArray(saved)||row.length!==4||saved.length!==4||
         row[0]!==saved[0]||row[1]!==saved[1]||row[2]!==saved[2])return false;
      const a=row[3],b=saved[3];
      return a&&b&&Object.keys(a).length===Object.keys(b).length&&
        Object.keys(a).every(key=>Object.hasOwn(b,key)&&a[key]===b[key]);
    };
    for(const {indices,originals,after} of pairs){
      if(indices?.length!==2||originals?.length!==2||indices[0]>=indices[1]||
         !Array.isArray(after)||after.length!==4||!after[2]||!after[3]?.title)reject();
      const meta=after[3],art=[];
      for(const [n,index] of indices.entries()){
        const row=rows[index];
        if(!Number.isInteger(index)||changes.has(index)||!matches(row,originals[n]))reject();
        const old=row[3];
        if(!old.src||old.src!==meta.src||old.vital||old.extraArt||
           (old.caption&&old.caption!==meta.caption)||
           links.some(v=>v.date===row[0]&&v.title===old.title))reject();
        if(old.art)art.push(old.art);
      }
      const kept=[meta.art,...(meta.extraArt||[])].filter(Boolean);
      if(!originals.some(v=>v[0]===after[0])||!originals.some(v=>v[1]===after[1])||
         !citations.some(([name,url])=>url===meta.src&&name===meta.caption)||
         kept.length!==art.length||kept.some((k,i)=>art[i]!==k))reject();
      changes.set(indices[0],after);
      changes.set(indices[1],null);
    }
    return rows.map((row,i)=>changes.has(i)?changes.get(i):row).filter(row=>row!==null);
  }
  function apply(data, edition){
    if (!data.edition || edition.base!==data.edition) throw Error('Edition mismatch');
    if(edition.additions?.length){
      const ids=new Set(data.people.map(p=>p.id));
      const refs=new Set(data.people.map(p=>p.ref));
      const nodes=edition.graph?.nodes;
      for(const p of edition.additions){
        if(!p.id||!p.ref||ids.has(p.id)||refs.has(p.ref)||!nodes?.[p.id])
          throw Error('Inconsistent directory addition');
        ids.add(p.id);
        refs.add(p.ref);
      }
      if(!Array.isArray(edition.surnames)||ids.size!==Object.keys(nodes).length)
        throw Error('Incomplete family index');
      data.people.push(...edition.additions);
      data.graph=edition.graph;
      data.surnames=edition.surnames;
    }
    const people=new Map(data.people.map(p=>[p.id,p]));
    for(const [id,fields] of Object.entries(edition.profiles)){
      const p=people.get(id);
      if(!p)throw Error('Profile unavailable');
      const {events=[],sources=[],chapters=[],eventLinks=[],eventCorrections=[],eventMerges=[],chapterCorrections=[],...rest}=fields;
      Object.assign(p,rest);
      // Apply a correction only to the original entry it was reviewed against.
      // This keeps its timeline position, citations and links intact.
      for(const {index,date,text,after} of eventCorrections){
        const original=p.events?.[index];
        if(!original||original[0]!==date||original[2]!==text||!Array.isArray(after))
          throw Error('Source event changed');
        p.events[index]=after;
      }
      if(eventMerges.length)p.events=mergeEvents(p.events,eventMerges,eventLinks,[...(p.sources||[]),...sources]);
      if(events.length)p.events=[...(p.events||[]),...events];
      for(const link of eventLinks){
        const event=p.events.find(e=>e[0]===link.date&&e[3]?.title===link.title);
        if(event&&!event[3].art)event[3].art=link.art;
      }
      if(sources.length)p.sources=[...(p.sources||[]),...sources];
      for(const {index,title,text,after} of chapterCorrections){
        const original=p.chapters?.[index];
        if(!original||original.title!==title||original.text!==text||!after?.text||!after?.title)
          throw Error('Source chapter changed');
        p.chapters[index]={...original,...after};
      }
      if(chapters.length)p.chapters=[...(p.chapters||[]),...chapters];
    }
    data.art.push(...edition.art);
    // A better scan keeps the original record key, links and album position.
    // Coordinates belong to a particular scan and cannot be carried across crops.
    if(edition.scans?.length){
      const byKey=new Map(data.art.map(a=>[a.key,a]));
      for(const scan of edition.scans){
        const item=byKey.get(scan.key);
        if(!item||item.img!==scan.previous||!scan.img||!(scan.w>0&&scan.h>0))
          throw Error('Source photograph changed');
        const {img,mime,w,h,url,credit}=item;
        const old=[{img,mime,w,h,url,credit},...(item.earlierScans||[])];
        const layout=['small','previewRegion','region','regionLabel','faces','turns','readings',
          'readingTitle','printedNames','nameOnPage','excerpt','alignLeft'];
        for(const field of layout)delete item[field];
        for(const field of [...layout,'img','mime','w','h','url','credit','text','date','contextNote']){
          if(Object.hasOwn(scan,field))item[field]=scan[field];
        }
        item.earlierScans=old;
      }
    }
    if(edition.artEdits){
      const records=new Map(data.art.map(item=>[item.key,item]));
      for(const [key,patch] of Object.entries(edition.artEdits)){
        const item=records.get(key);
        if(!item)throw Error('Source record unavailable');
        // A new reading may connect another person to an existing document.
        // Retain every previous association, including family confirmations.
        if(Object.hasOwn(patch,'extraPeople')){
          if(!Array.isArray(patch.extraPeople)||!patch.extraPeople.every(id=>people.has(id)))
            throw Error('Document refers to an unknown profile');
          item.ids=[...new Set([...(item.ids||[]),...patch.extraPeople])];
        }
        if(Object.hasOwn(patch,'mapContext')){
          if(item.type!=='Maps'||!Array.isArray(patch.mapContext)||!patch.mapContext.every(id=>item.ids.includes(id)))
            throw Error('Map refers to an unknown profile');
          item.mapContext=patch.mapContext;
        }
        for(const field of ['title','text','readingTitle','readings','region','regionLabel','printedNames','date','credit']){
          if(Object.hasOwn(patch,field))item[field]=patch[field];
        }
      }
    }
    Object.assign(data.photos,edition.photos||{});
    const books=[];
    for(const book of data.storyBooks){
      if(Object.hasOwn(edition.redirects,book.ref))continue;
      books.push({...book,...edition.books[book.ref]});
    }
    data.storyBooks=[...edition.newBooks,...books];
    data.bookRedirects=edition.redirects;
    const issues=[...(edition.issues||[]),edition.current,edition.followup,edition.issue].filter(Boolean);
    data.journal=[...issues,...data.journal];
    if(edition.additions?.length)data.updates.people=[...new Set([...edition.additions.map(p=>p.id),...data.updates.people])];
    data.updates.updated=[...new Set([...issues.flatMap(i=>i.changed),...data.updates.updated])];
    data.updates.records=[...new Set([...issues.flatMap(i=>i.new),...data.updates.records])];
    data.reviewedPosts=edition.postEdits;
    return data;
  }
  // Every refinement belongs to a specific publication. Undo or a new
  // publication of the same job must never revive the earlier text.
  function review(index, post){
    const item=index?.[post.id];
    if(!item||item.published!==post.published||item.person!==post.person)return post;
    return {...post,...item.fields};
  }
  const edition={apply,review};
  if(typeof module==='object'&&module.exports)module.exports=edition;
  else root.archiveEdition=edition;
})(globalThis);
