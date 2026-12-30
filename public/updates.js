// Replay published work against a fresh archive before the search, album and
// timeline indexes are built. Drafts and input notes never enter this layer.
(() => {
  'use strict';
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const dayOfIssue = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago' });
  const text = value => typeof value === 'string' ? value.trim() : '';
  const paragraphs = value => text(value).split(/\n+/).map(p => p.trim()).filter(Boolean);
  const rows = value => Array.isArray(value) ? value : [];
  const modes = new Set(['note','links','photo','edit']);

  function eventDate(value) {
    const raw = Number.isInteger(value) ? String(value) : text(value);
    if (!raw || !/\b[1-9]\d{3}\b/.test(raw)) return '';
    const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(raw);
    if (!iso) return raw;
    const [,year,month,day] = iso;
    // A month need not have a day. Never use the submission date for a memory.
    if (!months[month-1] || day && (+day < 1 || +day > new Date(Date.UTC(+year, +month, 0)).getUTCDate())) return '';
    return months[month-1] + (day ? ' ' + Number(day) + ', ' : ' ') + year;
  }

  function citations(post) {
    const found = new Map();
    for (const entry of rows(post.sources)) {
      try {
        const url = new URL(text(entry?.url));
        if (!['http:','https:'].includes(url.protocol) || url.username || url.password) continue;
        if (!found.has(url.href)) found.set(url.href, text(entry.title) || url.hostname);
      } catch { /* A broken citation must not break an otherwise valid entry. */ }
    }
    return Array.from(found, ([url,label]) => [label,url]);
  }

  function updateBio(person, post) {
    const next = paragraphs(post.bio);
    if (!next.length) return;
    if (post.mode === 'edit') {
      const before = person.bio;
      person.bio = next.join('\n\n');
      person.introParagraphs = next.length;
      return before !== person.bio;
    }
    const previous = paragraphs(person.bio);
    const fresh = [...new Set(next)].filter(paragraph => !previous.includes(paragraph));
    if (!fresh.length) return;
    // Keep the existing opener above any intervening books and family stories.
    person.introParagraphs = fresh.length + (person.introParagraphs || (previous.length ? 1 : 0));
    person.bio = [...fresh,...previous].join('\n\n');
    return true;
  }

  function appendEvents(person, post, sources) {
    person.events ??= [];
    for (const item of rows(post.events)) {
      const body = text(item?.text), title = text(item?.title) || post.title;
      const date = eventDate(item?.date);
      if (!body || person.events.some(e => e[0] === date && e[2] === body)) continue;
      const kind = ['Education','Work','Community','Sports','Military'].includes(item.kind) ? item.kind : 'Personal';
      const metadata = {kind, title};
      if (item.art) metadata.art = item.art;
      if (rows(item.extraArt).length) metadata.extraArt = item.extraArt;
      const clip = item.source && sources.find(s => s[1] === item.source);
      if (clip) {
        metadata.src = clip[1];
        metadata.caption = clip[1].includes('hudl.com/video/') ? 'View the highlight' : clip[0];
      } else if (sources.length) {
        metadata.src = sources[0][1];
        if (sources.length > 1) metadata.caption = 'View main source';
      }
      person.events.push([date,text(item.city),body,metadata]);
    }
  }

  function photograph(person, post, source, people) {
    const {width:w, height:h, caption} = post.photo || {};
    if (![w,h].every(d => Number.isInteger(d) && d > 0 && d <= 65535) || !text(caption)) return null;
    const key = 'update-' + post.id;
    const faces={},ids=new Set([person.id]);
    // The subject of a story need not be pictured. Only family-confirmed
    // positions add a face and count the photograph in a personal album.
    for(const mark of rows(post.photo.positions)){
      const p=people.get(mark?.person),box=mark?.box;
      if(!p||!Array.isArray(box)||box.length!==4||
        !box.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
        !box[2]||!box[3]||box[0]+box[2]>1.000001||box[1]+box[3]>1.000001)continue;
      faces[p.id]=box;ids.add(p.id);
    }
    return {
      key, ref:post.id.slice(0,18), type:'Photos', ids:[...ids], w, h,
      img:key + '.jpg', mime:'image/jpeg', title:post.title, text:text(caption),
      date:eventDate(post.photo.year), city:'', faces,
      ...(Object.keys(faces).length?{}:{context:true,contextLabel:'Related photo'}),
      credit:source?.[0] || 'Family photograph',
      url:source?.[1] || '/api/updates?photo=' + post.id
    };
  }

  // A short fact updates the profile and any book that introduces its subject.
  // A narrative also gets a page of its own. Rebuild from the published feed on
  // every unlock so undo removes the chapter, its references and its picture.
  const normalize = s => text(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function collectStory(changes, person, post, photo, sources, changed) {
    const title = text(post.chapter?.title), body = text(post.chapter?.text);
    if (!changed && (!title || !body)) return;
    const record = changes.get(person.id) || {person,pages:[]};
    changes.set(person.id,record);
    record.updated = post.published;
    if (post.mode === 'edit' && changed) {
      // An explicit rewrite supersedes claims omitted from the new text.
      // Keep chapters whose supporting passages survived the edit intact.
      const revised = normalize(person.bio);
      record.pages = record.pages.filter(page => page.passage && revised.includes(page.passage));
    }
    if (!title || !body) return;
    const signature = normalize(body);
    if (!signature || record.pages.some(page => normalize(page.text) === signature) ||
        rows(person.chapters).some(page => normalize(page.text) === signature)) return;
    record.pages.push({id:person.id, title, text:body, references:sources, key:photo?.key||post.chapter?.key, posted:post.published,
      postId:post.id, passage:normalize(post.bio), summary:text(post.summary)});
  }

  // The display sequence can change, including when a contribution is
  // withdrawn. The original link for each remaining chapter stays fixed.
  function arrange(book) {
    if (!Array.isArray(book.order)) return;
    const positions = new Map(book.order.map((name,i)=>[name,i]));
    const slots = new Map((book.linkOrder || book.order).map((name,i)=>[name,i+1]));
    const name = page => page.postId || page.title;
    const pos = page => positions.get(name(page)) ?? positions.size;
    book.pages.sort((a,b)=>pos(a)-pos(b));
    book.slots = book.pages.map(page => slots.get(name(page)) ?? null);
  }

  function refreshBooks(data, changes) {
    if (!changes.size) return;
    const volumes = rows(data.storyBooks);
    const lives = new Map();
    for (const book of volumes) {
      // A single-subject memoir can grow. Keep themed anthologies and books
      // about a person's relatives in their original editorial order.
      // A family volume has an explicit cast independent of page ownership.
      if (book.family || book.members?.length>1) continue;
      const subjects = new Set(book.pages.map(page => Array.isArray(page) ? page[0] : page.id));
      if (subjects.size !== 1) continue;
      const id = subjects.values().next().value, record = changes.get(id);
      if (!record) continue;
      book.subject = id;
      if (book.topic === 'Life stories' || (book.topic === 'A life' && !lives.has(id))) lives.set(id,book);
    }
    for (const {person,pages,updated} of changes.values()) {
      if (!pages.length) continue;
      let book = lives.get(person.id);
      if (!book) {
        book = {ref:'life'+person.ref, title:person.name, subject:person.id, topic:'Life stories',
          sub:pages[0].summary, pages:[]};
        volumes.push(book);
      }
      const existing = new Set(book.pages.filter(page => page.text).map(page => normalize(page.text)));
      const additions = pages.filter(page => !existing.has(normalize(page.text)));
      if (!additions.length) continue;
      book.revised = updated;
      for (const {passage,summary,...page} of additions) book.pages.push(page);
      arrange(book);
    }
    if (volumes.length) data.storyBooks = volumes;
  }

  /* linked scans */
  function pageCopies(post,person,people) {
    const scans=[];
    for(const item of rows(post.scans)){
      if(!item||!/^[a-f0-9]{32}$/.test(item.id)||!Number.isInteger(item.page)||item.page<1||
        ![item.width,item.height].every(n=>Number.isInteger(n)&&n>0&&n<=3650))continue;
      const key='sheet-'+item.id;
      const ids=new Set([person.id]),readings=[];
      for(const mark of rows(item.marks)){
        const relative=people.get(mark.person);
        const b=mark.box;
        if(!relative||!Array.isArray(b)||b.length!==4||!b.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||!b[2]||!b[3]||b[0]+b[2]>1.000001||b[1]+b[3]>1.000001)continue;
        const number=readings.filter(q=>q.id===relative.id).length+1;
        ids.add(relative.id);
        readings.push({id:relative.id,label:relative.name+(number>1?' · '+number:''),box:b});
      }
      scans.push({key,ref:item.id.slice(0,18),type:'Documents',ids:[...ids],w:item.width,h:item.height,
        img:key+'.jpg',mime:'image/jpeg',url:'/api/updates?scan='+item.id,credit:'Family archive · Page '+item.page,
        title:text(post.title)+' · Page '+item.page,text:text(post.summary),date:'',city:'',
        ...(readings.length?{readings}:{})});
    }
    if(scans.length>1)scans[0].seriesLinks=[[text(post.title),scans.map(v=>v.key)]];
    return scans;
  }

  function merge(data, posts) {
    for (const book of rows(data.storyBooks)) arrange(book);
    if (!posts.length) return;
    const people = new Map(data.people.filter(p => p.ref).map(p => [p.ref,p]));
    const seen = new Set(), issues = new Map(), changes = new Map();
    const refreshed = new Set(data.updates?.updated), added = new Set(data.updates?.records);
    for (const raw of posts) {
      const post = raw && data.reviewedPosts ? window.archiveEdition.review(data.reviewedPosts,raw) : raw;
      if (!post || !modes.has(post.mode) || !text(post.title) || !text(post.summary)) continue;
      const person = people.get(post.person);
      if (!person) continue;
      if (typeof post.id !== 'string' || !/^[a-f0-9]{32}$/.test(post.id) || seen.has(post.id)) continue;
      const published = Date.parse(text(post.published));
      if (!Number.isFinite(published)) continue;
      seen.add(post.id);
      const sources = citations(post);
      const changed = updateBio(person, post);
      const scans = pageCopies(post,person,people);
      const photo = photograph(person, post, sources[0], people);
      const eventPost=scans.length?{...post,events:rows(post.events).map(item=>{
        const links=Array.from(new Set([item.art,...rows(item.extraArt),...scans.map(v=>v.key)].filter(Boolean)));
        return {...item,art:links[0],extraArt:links.slice(1)};
      })}:post;
      appendEvents(person, eventPost, sources);
      for(const a of scans)sources.push([a.title,a.url]);
      person.sources ??= [];
      if (!sources.length && post.mode !== 'links') {
        const credit = photo ? 'Family photograph' : post.mode === 'edit' ? 'Family revision' : 'Family account';
        sources.push([credit + ' · ' + post.title,'']);
      }
      for (const [label,url] of sources) {
        if (!person.sources.some(([l,u]) => url ? u === url : l === label)) person.sources.push([label,url]);
      }
      collectStory(changes,person,post,photo||scans[0],sources,changed);
      refreshed.add(person.id);
      const day = dayOfIssue.format(published);
      let issue = issues.get(day);
      if (!issue) {
        issue = {title:person.name, stories:[], added:[], changed:[], new:[]};
        issues.set(day,issue);
      }
      issue.when = post.published;
      if (!issue.changed.includes(person.id)) issue.changed.push(person.id);
      if (issue.changed.length > 1) issue.title = 'Family updates';
      issue.stories.unshift([post.title,post.summary,photo?.ids||[person.id],post.id]);
      for(const a of scans){
        data.art.push(a);issue.new.unshift(a.key);added.add(a.key);
        for(const id of a.ids){
          if(!issue.changed.includes(id))issue.changed.push(id);
          refreshed.add(id);
        }
      }
      if (photo) {
        data.art.push(photo);
        for(const [id,box] of Object.entries(photo.faces)){
          if(!issue.changed.includes(id))issue.changed.push(id);
          refreshed.add(id);
          // Fill an empty portrait slot, never replace an existing choice.
          data.photos??={};
          if(data.photos[id])continue;
          const [x,y,w,h]=box,W=photo.w,H=photo.h;
          const side=Math.max(1,Math.min(W,H,Math.max(w*W,h*H)*1.5));
          const start=(n,s)=>Math.max(0,Math.min(s-side,s*n-side/2));
          const frame=[start(x+w/2,W),start(y+h/2,H),side,W,H];
          data.photos[id]={img:photo.img,origin:photo.url,frame};
        }
        issue.new.unshift(photo.key);
        added.add(photo.key);
      }
    }
    refreshBooks(data,changes);
    data.journal = [...issues.values(), ...rows(data.journal)].sort((a,b)=>Date.parse(b.when)-Date.parse(a.when));
    data.updates = {...data.updates, updated:[...refreshed], records:[...added]};
  }

  window.applyUpdates = async data => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/updates', {
        credentials:'same-origin', cache:'no-store', redirect:'error', signal:controller.signal
      });
      if (!response.ok) throw Error('Updates unavailable');
      const payload = await response.json();
      if (!Array.isArray(payload?.posts) || typeof payload.revision !== 'string') throw Error('Invalid updates');
      merge(data, payload.posts);
      return payload.revision;
    } finally { clearTimeout(timer); }
  };
})();
