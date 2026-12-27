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
      person.bio = next.join('\n\n');
      person.introParagraphs = next.length;
      return;
    }
    const previous = paragraphs(person.bio);
    const fresh = [...new Set(next)].filter(paragraph => !previous.includes(paragraph));
    if (!fresh.length) return;
    // Keep the existing opener above any intervening books and family stories.
    person.introParagraphs = fresh.length + (person.introParagraphs || (previous.length ? 1 : 0));
    person.bio = [...fresh,...previous].join('\n\n');
  }

  function appendEvents(person, post, sources) {
    person.events ??= [];
    for (const item of rows(post.events)) {
      const body = text(item?.text), title = text(item?.title) || post.title;
      const date = eventDate(item?.date);
      if (!body || person.events.some(e => e[0] === date && e[2] === body)) continue;
      const metadata = {kind:'Personal', title};
      if (sources.length) metadata.src = sources[0][1];
      if (sources.length > 1) metadata.caption = 'Read the main article';
      person.events.push([date,'',body,metadata]);
    }
  }

  function photograph(person, post, source) {
    const {width:w, height:h, caption} = post.photo || {};
    if (![w,h].every(d => Number.isInteger(d) && d > 0 && d <= 65535) || !text(caption)) return null;
    const key = 'update-' + post.id;
    // A caption can describe an occasion without identifying a specific face.
    // Use a related photo until someone marks a position in the viewer.
    return {
      key, ref:post.id.slice(0,18), type:'Photos', ids:[person.id], w, h,
      img:key + '.jpg', mime:'image/jpeg', title:post.title, text:text(caption),
      date:'', city:'', context:true, contextLabel:'Related photo', faces:{},
      credit:source?.[0] || 'Family photograph',
      url:source?.[1] || '/api/updates?photo=' + post.id
    };
  }

  function merge(data, posts) {
    if (!posts.length) return;
    const people = new Map(data.people.filter(p => p.ref).map(p => [p.ref,p]));
    const seen = new Set(), issues = new Map();
    const refreshed = new Set(data.updates?.updated), added = new Set(data.updates?.records);
    for (const post of posts) {
      if (!post || !modes.has(post.mode) || !text(post.title) || !text(post.summary)) continue;
      const person = people.get(post.person);
      if (!person) continue;
      if (typeof post.id !== 'string' || !/^[a-f0-9]{32}$/.test(post.id) || seen.has(post.id)) continue;
      const published = Date.parse(text(post.published));
      if (!Number.isFinite(published)) continue;
      seen.add(post.id);
      const sources = citations(post);
      updateBio(person, post);
      appendEvents(person, post, sources);
      const photo = photograph(person, post, sources[0]);
      person.sources ??= [];
      if (!sources.length && post.mode !== 'links') {
        const credit = photo ? 'Family photograph' : post.mode === 'edit' ? 'Family revision' : 'Family account';
        sources.push([credit + ' · ' + post.title,'']);
      }
      for (const [label,url] of sources) {
        if (!person.sources.some(([l,u]) => url ? u === url : l === label)) person.sources.push([label,url]);
      }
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
      issue.stories.unshift([post.title,post.summary,[person.id]]);
      if (photo) {
        data.art.push(photo);
        issue.new.unshift(photo.key);
        added.add(photo.key);
      }
    }
    data.journal = [...Array.from(issues.values()).reverse(), ...rows(data.journal)];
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
