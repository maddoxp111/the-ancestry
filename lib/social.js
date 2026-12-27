'use strict';

// Only use information the publisher exposes on a public page or public post.
// A preview card can carry the caption even when the rest of the page needs JS.
const {problem}=require('./security');
const compact=(value,max=12000)=>typeof value==='string'?value.replace(/[\u0000-\u001f\s]+/g,' ').trim().slice(0,max):'';

function provider(input){
  let host;
  try{host=new URL(input).hostname.replace(/\.$/,'')}catch{return ''}
  if(/(^|\.)linkedin\.com$/.test(host))return 'LinkedIn';
  if(/(^|\.)instagram\.com$/.test(host))return 'Instagram';
  if(/(^|\.)(x|twitter)\.com$/.test(host))return 'X';
  return '';
}
function blocked(site,status){
  const why=status===999||status===403?' blocked automated access.':
    status===401||status==='gate'?' requires sign-in or restricts access to this page.':
    status===429?' is limiting requests. Try later.':
    status===404?' did not find a public page at this address.':
    ' did not share readable public content.';
  const action=site==='LinkedIn'?'Add the relevant experience or education text, or a screenshot, with this link.':
    'Try a direct public post or add the relevant text or a screenshot with the link.';
  return problem(site+why+' '+action);
}
const restricted=/\b(?:private (?:profile|account)|(?:this |the )?(?:profile|account|post|content) (?:is|has been) (?:protected|private|suspended|unavailable|removed|deleted|restricted)|(?:these |this user.s )?(?:posts|tweets) are protected|only (?:approved|confirmed) followers|this (?:page|content|post) isn.t available|page (?:not found|unavailable)|account suspended|post (?:has been|was) deleted|you.re unable to view this profile|access to this (?:profile|account) is restricted)\b/i;
function isGate(input,title){
  return /^\/(?:accounts\/login|login|authwall|signup|checkpoint|challenge|i\/flow\/login|uas\/login)(?:\/|$)/i.test(new URL(input).pathname)||
    /^(?:sign ?in\b|log ?in\b|join linkedin|(?:linkedin|instagram|x)[: |–-]+(?:log ?in|sign ?in|join)|register\b|just a moment|security (check|verification)|access denied|page not found|something went wrong)/i.test(title)||
    restricted.test(title);
}

// X publishes text for embeddable individual posts. Never forward URL parameters,
// account cookies, link tokens, or a URL supplied by the page to this endpoint.
function status(input){
  if(provider(input)!=='X')return;
  const url=new URL(input);
  if(!/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/.test(url.hostname))return;
  const parts=/^\/([A-Za-z0-9_]{1,15}|i\/web)\/status(?:es)?\/(\d{1,22})(?:\/(?:photo|video)\/\d+)?\/?$/.exec(url.pathname);
  if(parts)return {path:parts[1]+'/status/'+parts[2],id:parts[2]};
}
async function publicPost(input,download){
  const ref=status(input);
  if(!ref)return;
  const endpoint=new URL('https://publish.x.com/oembed');
  endpoint.search=new URLSearchParams({url:'https://twitter.com/'+ref.path,omit_script:'true',dnt:'true',hide_thread:'true'});
  const {buffer}=await download(endpoint.href,false,true);
  const item=JSON.parse(buffer.toString('utf8'));
  if(typeof item?.html!=='string'||status(item.url)?.id!==ref.id)return;
  const $=require('cheerio').load(item.html);
  $('script,style,iframe').remove();
  const quote=$('blockquote.twitter-tweet').first();
  quote.find('br').replaceWith(' ');
  const body=compact(quote.find('p').first().text()).replace(/(?:https?:\/\/\S+|pic\.twitter\.com\/\S+)/gi,'').trim();
  if(!body||restricted.test(body))return;
  const link=quote.find('a').toArray().find(el=>status($(el).attr('href'))?.id===ref.id);
  const when=link?compact($(link).text(),80):'';
  const author=compact(item.author_name,130);
  const title=author?author+' on X':'Post on X';
  return {url:'https://x.com/'+status(item.url).path,title,
    text:[author,when&&'Published '+when,body].filter(Boolean).join('\n'),images:[]};
}

// Select source material before flattening the page. Keep all experience and
// education sections, without recommendations, replies, marketing or suggested profiles.
function mainContent($,site,url){
  const path=new URL(url).pathname;
  if(site){
    if(restricted.test($('main').length?$('main').first().text():$('body').text()))throw blocked(site,'gate');
    $('header nav,[role=dialog],[role=navigation],.authwall,.sign-in-modal,.join-form,.show-more-less-text__button,'+
      '.contextual-sign-in-modal,.comments-list,.social-actions,.people-also-viewed,.browsemap,.related-pages,'+
      '.similar-pages,.recommended-jobs,.aside-section,.profile-preview-card,[data-test-id*="browsemap"],'+
      '[data-test-id*="people-also-viewed"],[data-testid="socialContext"]').remove();
  }
  if(site==='LinkedIn'){
    if(/^\/(?:in|pub|school|company)\//i.test(path)){
      $('.updates,.suggested-profiles,.profile-activity,.activity,.similar-companies,.recommendations,.contact-info').remove();
      const main=$('main').first();
      if(main.length)return main;
    }else{
      const article=$('article,.main-feed-activity-card,[data-test-id="main-feed-activity-card"]').first();
      if(article.length)return article;
    }
  }
  if(site==='Instagram'||site==='X'){
    const article=$('article').first();
    // A generic social app shell consists mostly of login and language menus.
    if(!article.length&&site==='X')return $('[data-testid="tweetText"]').first();
    return article;
  }
  return $('article').first().length?$('article').first():$('main').first().length?$('main').first():$('body');
}

function cleanSocial(site,line){
  if(!site)return line;
  if(/^(?:see (?:all|more|instagram)|login|sign up|welcome (?:back|to)|sign in to|join (?:now|linkedin)|log in to|create an account|there.s a new post|javascript is not available|don.t miss what.s happening|simple, fun & creative|make the most of your professional life|from breaking news|social networking|something went wrong|new to (?:linkedin|x)|find people you know|join a community of|to view this (?:post|profile)|we.ve detected that javascript)\b/i.test(line))return '';
  if(/^view .{0,90}(?:profile on linkedin|professional profile)/i.test(line))return '';
  if(site==='Instagram'){
    line=line.replace(/^(?:[\d.,]+[KMB+]*\s+(?:likes?|comments?|followers?|following|posts?|views?)\s*(?:,\s*|[-–—]\s*))+/i,'');
    if(/^(?:see instagram|see all|follow |discover |instagram (?:photos|is|makes))|\b(?:this account is private|log in to see|more on instagram)\b/i.test(line))return '';
  }
  return line.replace(/\b\d[\d.,]{0,18}[KMB]?\+?\s+(?:followers?(?: on LinkedIn)?|following|connections?|comments?|likes?|reposts?)\b\.?/gi,' ')
    .replace(/^(?:joined|member since)\s+(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+)?(?:19|20)\d{2}\.?$/i,' ')
    .replace(/\b(?:forgot password|join linkedin to view profile|to view full profile|new to linkedin|continue with google|continue with apple)\b/gi,' ')
    .replace(/\b(?:sign in|log in|join now|sign up|view full profile|see more|show (?:more|less)|join to view (?:full )?profile)\b/gi,' ')
    .replace(/\s+/g,' ').trim();
}

// Do not pass interstitials, follower counts or empty profiles to the writer.
function useful(site,title,text){
  if(!site)return true;
  const label=title.split(/\s+[|•]| on (?:X|Instagram)\b/i)[0];
  const value=(label?text.split(label).join(' '):text)
    .replace(/^(?:Published |Posted by ).*$/gm,' ')
    .replace(/\b(?:linkedin|instagram|twitter|profile|post|photos and videos|currently unavailable)\b|@[\w.]+|https?:\/\/\S+/gi,' ');
  return (value.match(/\p{L}/gu)||[]).length>=8&&!restricted.test(text);
}

module.exports={provider,blocked,isGate,publicPost,mainContent,cleanSocial,useful};
