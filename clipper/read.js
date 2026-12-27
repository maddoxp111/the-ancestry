'use strict';

// Called once by the toolbar popup in the active tab's isolated world. No
// listeners, form values, raw HTML, page scripts, embedded frames or accounts.
function readVisibleSource() {
  const stop = reason => ({reason});
  const unavailable = 'Open an article, public post or profile you have permission to share.';
  const url = new URL(location.href);
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { return stop(unavailable); }
  if (window !== window.top || !/^https?:$/.test(url.protocol) || url.port ||
      url.username || url.password || !host.includes('.') || /[\x00-\x1f@]/.test(path) ||
      /^(?:\d+\.){3}\d+$|\.(?:internal|local|lan|localhost|onion|test|invalid|example|home|arpa)$/.test(host) ||
      /^(?:accounts?|mail|webmail|inbox|chat|banking|vault|passwords|payments|wallet|id|auth|login|sso)\./.test(host) ||
      /(^|\.)(?:the-ancestry\.vercel\.app|gmail\.com|outlook\.(?:live\.com|com|office\.com)|proton\.me|messenger\.com|discord\.com|slack\.com|telegram\.org|whatsapp\.com|1password\.com|bitwarden\.com)$/.test(host) ||
      /\/(?:compose|chat|messages?|messaging|direct|inbox|dms?|settings|mail|passwords?|security|credentials|tokens?|oauth2?|auth|authwall|login|log-in|signin|sign-in|accounts?|billing|banking|payments?|checkout|wallet|admin|invite|reset|recovery|private|notifications?|api[-_]?keys?)(?:\/|$)/i.test(path) ||
      /[a-zA-Z0-9_-]{64,}|\bsk-[\w-]{15,}/i.test(path) ||
      [...url.searchParams.keys()].some(k=>/(?:token|secret|password|signature|session|auth|credential|key|^sig$)/i.test(k))) return stop(unavailable);

  const linkedIn = /(?:^|\.)linkedin\.com$/.test(host);
  const instagram = /(?:^|\.)instagram\.com$/.test(host);
  const socialPost = /(?:^|\.)(?:x|twitter)\.com$/.test(host);
  if (linkedIn && !/^\/(?:in|pub|posts|pulse|company|school|feed\/update)\/.+/i.test(path) ||
      (instagram || socialPost) && path === '/' ||
      socialPost && /^\/(?:i|home|explore|search)(?:\/|$)/.test(path)) return stop(unavailable);

  // Never carry over a location fragment or unreviewed query string.
  for (const k of [...url.searchParams.keys()]) {
    if (!/^(?:id|v|p|story_fbid|fbid|article|video_id)$/.test(k) ||
        !/^[\w-]{1,36}$/.test(url.searchParams.get(k))) url.searchParams.delete(k);
    else url.searchParams.set(k,url.searchParams.get(k));
  }
  url.hash = '';
  if (url.href.length > 2200) return stop(unavailable);

  const visible = el => el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) &&
    el.getClientRects().length > 0;
  const field = 'textarea,input,select,[contenteditable]:not([contenteditable=false]),[role=textbox],[role=searchbox]';
  if (document.activeElement?.closest(field) ||
      [...document.querySelectorAll('[aria-modal=true],dialog[open],.authwall,.sign-in-modal')].some(visible) ||
      [...document.querySelectorAll('input[type=password]')].some(visible)) return stop(unavailable);
  const selection = window.getSelection();
  const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
  const first = selector => [...document.querySelectorAll(selector)].find(visible);
  const main = first('main,[role=main]');
  const article = first('article,[role=article]');
  const whole = linkedIn ? main || article : socialPost || instagram ? article || main : article || main;
  const root = range ? document.body : whole || document.body;
  if (!root || !visible(root)) return stop(unavailable);
  if (!range && !whole && (linkedIn || socialPost || instagram))
    return stop('Select the passage you want on the page, then open the clipper again.');

  const ignore = [
    field, 'script,template,style,noscript,svg,iframe,form,nav,aside,footer,button,dialog,canvas,object',
    '[hidden],[inert],[aria-hidden=true],[role=dialog],[role=navigation],[role=menu],[role=button],[role=alert]',
    '[aria-label*="message" i], [aria-label*="chat" i], [aria-label*="inbox" i], [aria-label*="contact info" i]',
    '.sr-only,.visually-hidden,.screen-reader-text,.contact-info,.msg-overlay-container,.msg-conversations-container',
    '.comments,.comment-list,.comments-list,.people-also-viewed,.related-pages,.recommended-jobs,.profile-activity,.social-actions',
    '[class*="messaging-"],[class*="msg-overlay"],[data-testid="DMDrawer"],[data-testid="sidebarColumn"]'
  ].join(',');
  const invalidInput = 'Select the article text outside any forms, messages or private panels and try again.';
  if (root.closest(ignore)) return stop(invalidInput);

  const skip = NodeFilter.FILTER_REJECT, keep = NodeFilter.FILTER_ACCEPT;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (range && !range.intersectsNode(node)) return skip;
      if (node.nodeType === Node.TEXT_NODE) return keep;
      // Some professional profiles present a visible label and a separate
      // accessibility copy. Keep the painted label, never the hidden copy.
      const label=linkedIn && node.matches('span[aria-hidden=true]') &&
        node.nextElementSibling?.matches('.visually-hidden,.sr-only');
      if (!label && node.matches(ignore)) return skip;
      const style = getComputedStyle(node);
      if (style.display==='contents') return NodeFilter.FILTER_SKIP;
      if (!visible(node) || (style.position==='absolute' && node.getBoundingClientRect().right<=0) ||
          style.clipPath==='inset(50%)' || style.fontSize==='0px' ||
          style.color==='rgba(0, 0, 0, 0)' || style.clip !== 'auto' ||
          (node.offsetWidth<=1 && node.offsetHeight<=1 && style.overflow==='hidden')) return skip;
      if (node.tagName === 'BR') return keep;
      return NodeFilter.FILTER_SKIP;
    }
  });
  const lines=[];
  let block=null, length=0, clipped=false, count=0;
  const blockSelector='article,main,section,div,p,li,dd,dt,td,tr,th,h1,h2,h3,h4,h5,h6,blockquote,pre,figcaption';
  for(let node; (node=walker.nextNode());) {
    if (++count>25000 || length>74000) {clipped=true;break}
    if (node.nodeType !== Node.TEXT_NODE) {block=null;continue}
    const text=node.data.slice(range?.startContainer===node ? range.startOffset : 0,
      range?.endContainer===node ? range.endOffset : undefined).replace(/[\s\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/gu,' ').trim();
    if(!text)continue;
    const item=node.parentElement.closest(blockSelector) || node.parentElement;
    if (item===block && lines.length) lines[lines.length-1]+=' '+text;
    else lines.push(text);
    block=item;
    length+=text.length+1;
  }
  const cleaned=[];
  const seen=new Set();
  for(const text of lines) {
    if (/\b(?:sk-[\w-]{12,}|bearer\s+[\w.-]{12,}|(?:password|passcode|secret|auth token|api[ -]?key|recovery code|social security number)\s*[:=])|\b\d{3}-\d{2}-\d{4}\b|\b(?:\d[ -]*){13,19}\b/i.test(text)) return stop(invalidInput);
    if (/^(?:send message|follow|contact info|connect|message|sign in|log in|show all.*|see more|see less|show more|more|like|share|comment|repost|\d[\d.,KMB+ ]* (?:connections?|followers?|comments?|views?|likes?))$/i.test(text))continue;
    if(!range && linkedIn && /^(?:related profiles|people also viewed|people you may know|other similar profiles|more profiles for you)$/i.test(text))break;
    const line=text.replace(/https?:\/\/\S+|\S+@\S+\.\S+|(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/gi,' ').replace(/ +/g,' ').trim();
    if(!line || (!range && (line===cleaned.at(-1) || (line.length>80 && seen.has(line)))))continue;
    cleaned.push(line);seen.add(line);
  }
  const text=cleaned.join('\n');
  if(!text || !/[\p{L}\p{N}]/u.test(text)) return stop('No readable text was found. Select a visible passage and reopen the clipper.');
  return {url:url.href,title:host,text:text.slice(0,48000),kind:range?'selection':'page',clipped:clipped||text.length>48000};
}
