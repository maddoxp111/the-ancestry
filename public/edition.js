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
    if(edition.areas){
      const markers=data.areaSources??={};
      for(const [place,[point,source,code]] of Object.entries(edition.areas)){
        if(!place||typeof place!=='string'||place in data.coords||
           !Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)||
           Math.abs(point[0])>180||Math.abs(point[1])>=85||
           !['counties','place','cousubs','geo','usgs'].includes(source)||
           typeof code!=='string'||!code.trim())throw Error('Invalid area reference');
        data.coords[place]=point;
        markers[place]=[source,code];
      }
      for(const [label,area] of Object.entries(edition.atlasNames||{})){
        if(!Object.hasOwn(data.coords,area)||label in data.placeNames||label in data.coords)
          throw Error('Inconsistent place label');
        data.placeNames[label]=area;
      }
    }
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
      const {events=[],sources=[],chapters=[],eventLinks=[],eventCorrections=[],eventMerges=[],chapterCorrections=[],sourceCorrections=[],...rest}=fields;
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
      // Correct only a matching citation. Keep its position and its URL.
      for(const {index,label,url,replacement} of sourceCorrections){
        const row=p.sources?.[index];
        if(!row||row[0]!==label||row[1]!==url||typeof replacement!=='string'||!replacement.trim())
          throw Error('Source citation changed');
        p.sources[index]=[replacement,...row.slice(1)];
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
        // A caption can establish who was in a group without specifying
        // which face belongs to a person. Keep the picture in the album.
        // A newly located caption can add another labelled person to a
        // known photograph. Never move another label in the process.
        if(Object.hasOwn(patch,'captionPositions')){
          if(!item.faces||item.readings||!Array.isArray(patch.captionPositions))
            throw Error('Expected a labelled photograph');
          for(const {id,box} of patch.captionPositions){
            if(!item.ids.includes(id)||Object.hasOwn(item.faces,id)||
               !Array.isArray(box)||box.length!==4||!box.every(v=>Number.isFinite(v)&&v>=0)||
               !box[2]||!box[3]||box[0]+box[2]>1||box[1]+box[3]>1)
              throw Error('Photo identification changed');
            item.faces[id]=box
          }
        }
        if(Object.hasOwn(patch,'groupViews')){
          for(const {id,previous,previousNote,box,label} of patch.groupViews){
            const before=item.faces?.[id];
            if(!item.ids.includes(id)||!before||!Array.isArray(previous)||previous.length!==4||
              before.some((x,j)=>x!==previous[j])||!Array.isArray(box)||box.length!==4||
              !box.every(x=>Number.isFinite(x)&&x>=0)||box[2]<=0||box[3]<=0||
              box[0]+box[2]>1||box[1]+box[3]>1||typeof label!=='string'||!label.trim())
              throw Error('Source photograph changed');
            item.faces[id]=box;
            (item.groupLabels??={})[id]=label;
            if(item.ids.length===1&&previousNote&&item.tagNote===previousNote)
              delete item.tagNote;
          }
        }
        if(Object.hasOwn(patch,'seriesLinks')){
          const links=patch.seriesLinks;
          if(!Array.isArray(links)||links.some(group=>{
            if(!Array.isArray(group)||group.length!==2)return true;
            const [title,keys]=group;
            return typeof title!=='string'||!title.trim()||!Array.isArray(keys)||keys.length<2||
              !keys.includes(key)||new Set(keys).size!==keys.length||
              keys.some(k=>!records.get(k)?.img||records.get(k).indexEntry)
          }))throw Error('Invalid record group');
          item.seriesLinks=[...(item.seriesLinks||[]),...links];
        }
        if(Object.hasOwn(patch,'mapContext')){
          if(item.type!=='Maps'||!Array.isArray(patch.mapContext)||!patch.mapContext.every(id=>item.ids.includes(id)))
            throw Error('Map refers to an unknown profile');
          item.mapContext=patch.mapContext;
        }
        for(const field of ['title','text','readingTitle','readings','region','regionLabel','printedNames','date','credit','nameOnPage','pairedNames']){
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
    data.readingLists=edition.readingLists||[];
    data.picturePairs=edition.picturePairs||[];
    // Preserve the indices of the existing school and family editions.
    if(edition.papers?.length){
      const added=edition.papers.filter(p=>/^[a-f0-9]{18}$/.test(p.ref)&&
        Array.isArray(p.chunks)&&p.chunks.length&&p.chunks.every(k=>/^[a-f0-9]{18}\.bin$/.test(k))&&
        Number.isSafeInteger(p.size)&&p.size>0&&Number.isInteger(p.pages)&&p.pages>0);
      data.editions=[...(data.editions||[]),...added];
    }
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
