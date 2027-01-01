'use strict';
const $=s=>document.querySelector(s),stage=$('#stage'),panel=$('#panel'),pop=$('#pop'),tip=$('#tip');
const {people,icons,art,photos}=DATA,P=Object.fromEntries(people.map(p=>[p.id,p]));
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'), year=x=>String(x||'').match(/\d{4}/)?.[0]||'', dates=p=>[p.born||'',p.died||''].filter(Boolean).join(' – '),life=p=>(p.born?.startsWith('c.')?'c. ':'')+(p.died?(p.born?year(p.born)+' – ':'d. ')+(/^(?:before |after |by |in |c\.)/i.test(p.died)?p.died:year(p.died)||p.died):p.born?(p.born.startsWith('c.')?p.born.slice(3):'b. '+year(p.born)):''),initial=p=>p.name.split(' ').filter(w=>/[a-z]/i.test(w)&&!['Jr.','Sr.','III','Jr','Sr','II'].includes(w)).map(w=>w.replace(/[^a-zÀ-ÿ]/ig,'')[0]).filter(Boolean).filter((_,i,a)=>!i||i===a.length-1).join(''),first=p=>p.name.split(' ')[0];
const ends=x=>x.filter(Boolean).join(' · '),icon=(n,w=18)=>n?'<svg aria-hidden="true" class="icon" width="'+w+'" height="'+w+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[n]+'</svg>':'';
const b=(act,label='',ic='',cls='',title='')=>`<button type="button" class="${cls}" data-act="${act}" ${title?'title="'+esc(title)+'" aria-label="'+esc(title)+'"':''}>${icon(ic)}${label}</button>`;
const link=(label,url)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="source">${esc(label)}${icon('arrow-up-right',16)}</a>`;
const customPortraits=new Map();
const portraitFor=id=>customPortraits.get(id)||photos[id];
function portraitImage(photo,w,h){
 const dims=' width="'+w+'" height="'+h+'"';
 if(photo.memory)return '<image'+dims+(photo.img?' href="'+esc(photo.img)+'"':' data-local-picture="'+esc(photo.memory)+'"')+'/>';
 return '<image data-asset="'+photo.img+'"'+dims+'/>'
}
function portraitWindow(photo,attrs){
 const [x,y,size,w,h]=photo.frame;
 return '<svg '+attrs+' viewBox="'+[x,y,size,size].join(' ')+'" overflow="hidden" aria-hidden="true">'+portraitImage(photo,w,h)+'</svg>'
}
function avatar(p,cls=''){
 const photo=portraitFor(p.id);
 const attrs='data-avatar="'+esc(p.id)+'" data-size="'+esc(cls)+'" class="medal '+esc(cls)+'"';
 if(photo?.frame)return portraitWindow(photo,attrs);
 return photo?`<img ${attrs} style="object-fit:cover;object-position:50% 22%" alt="" data-asset="${photo.img}">`:`<span ${attrs} style="background:${color(p)}">${initial(p)}</span>`
}
let root='',me='',tab='start',layout='everyone',choosing=true,back=[],current='',zoomApi=null,selectedBranch='',timelineType='All',archiveType='All',timer,toastTimer;
const palette=['#e1bb9d','#cfb9ca','#adcbc0','#aec9df'],color=p=>palette[['P','T','W','H'].indexOf(p.branch)]||'#dfd3bc';
const nav=[['tree','Tree','network'],['people','People','users-round'],['archive','Archive','images'],['timeline','Timeline','history'],['places','Places','map-pin'],['book','Book','book-open']];
function unique(a){return [...new Set(a.filter(Boolean))]}
// Families do not change during a visit. Build reverse links in directory
// order so that ties between equally short paths stay deterministic.
const partnerOf=new Map(),lineages=new Map(),pathsFrom=new Map(),paternalIds=new Set(),maternalIds=new Set();
for(const p of people){p.parents??=[];p.children=[];partnerOf.set(p.id,[])}
for(const p of people){
 if(p.parents[0])paternalIds.add(p.parents[0]);
 if(p.parents[1])maternalIds.add(p.parents[1]);
 for(const id of unique(p.parents))P[id]?.children.push(p.id);
 for(const id of p.spouses||[])partnerOf.get(id)?.push(p.id)
}
for(const p of people){
 p.events??=[];p.sources??=[];
 p.partners=unique([...(p.spouses||[]),...partnerOf.get(p.id),...p.children.flatMap(i=>P[i].parents)]).filter(i=>i!==p.id&&P[i]);
 p.sibs=unique([...p.parents.filter(Boolean).flatMap(i=>P[i].children),...(p.siblings||[])]).filter(i=>i!==p.id&&P[i])
}
function ancestors(id){
 if(lineages.has(id))return lineages.get(id);
 const a=new Map([[id,[id]]]);
 for(const [i,path] of a)for(const par of P[i].parents)if(par&&!a.has(par))a.set(par,[...path,par]);
 lineages.set(id,a);return a
}
function route(a,z){
 if(!P[a]||!P[z])return [];
 // Complete each level before using it. Two shortest paths may have the
 // same length but different evidence. A cached partial level must not
 // give a different relationship when the visitor switches viewpoints.
 let walk=pathsFrom.get(a);
 if(!walk){
  if(pathsFrom.size>=6)pathsFrom.delete(pathsFrom.keys().next().value);
  walk={seen:new Map([[a,[a]]]),ranks:new Map([[a,[0,0]]]),ids:[a],next:0};pathsFrom.set(a,walk)
 }else{pathsFrom.delete(a);pathsFrom.set(a,walk)}
 const {seen,ids,ranks}=walk;
 while(walk.next<ids.length){
  const id=ids[walk.next],path=seen.get(id);
  if(seen.has(z)&&path.length>=seen.get(z).length)break;
  walk.next++;
  const p=P[id],[doubt,indirect]=ranks.get(id);
  const immediate=[...p.parents,...p.children,...p.partners];
  for(const i of [...immediate,...p.sibs,...Object.keys(p.otherKin||{})]){
   if(!i)continue;
   const prev=seen.get(i);
   if(prev&&prev.length<=path.length)continue;
   // Prefer a documented path when there is one of equal length, then
   // a parent or spouse over a jump through a sibling. Never use a
   // longer route to hide a disputed parent.
   const uncertainty=doubt+Number(!!P[i].uncertain)+Number(possibleStep(id,i));
   const jumps=indirect+Number(!immediate.includes(i));
   if(prev){
    const [old,other]=ranks.get(i);
    if(old<uncertainty||old===uncertainty&&other<=jumps)continue;
   }else ids.push(i);
   ranks.set(i,[uncertainty,jumps]);seen.set(i,[...path,i])
  }
 }
 return seen.get(z)||[]
}
function half(a,z){
 const x=P[a],y=P[z],a1=x.parents.filter(Boolean),a2=y.parents.filter(Boolean);
 return (x.halfSiblings||[]).includes(z)||(y.halfSiblings||[]).includes(a)||(a1.length===2&&a2.length===2&&a1.filter(i=>a2.includes(i)).length===1)
}
// A disputed parent may have many independently documented relationships.
// Keep the uncertainty attached to this parent-child pair only.
const unresolvedLink=(a,b)=>!!(a&&b&&(P[a]?.uncertainParents?.includes(b)||P[b]?.uncertainParents?.includes(a)));
function possibleStep(a,b){
 if(unresolvedLink(a,b))return true;
 if(!a||!b||!P[a].sibs.includes(b)||(!P[a].uncertainParents&&!P[b].uncertainParents))return false;
 const shared=P[a].parents.filter(i=>i&&P[b].parents.includes(i));
 return !!shared.length&&shared.every(i=>unresolvedLink(a,i)||unresolvedLink(b,i))
}
function possibleRoute(a,z){
 const seq=route(a,z);
 return seq.some((id,n)=>P[id].uncertain||n>0&&possibleStep(seq[n-1],id))
}
const tentative=(p)=>p.uncertain?' · Possible match':'';
const flag=p=>p.uncertain?'<span class="flag">Possible match</span>':'';
function label(p){return esc(p.name)+flag(p)}
function kin(a,z){
 const s=familyRole(a,z);
 return a&&a!==z&&s&&possibleRoute(a,z)?'possible '+s.toLowerCase():s
}
function partnerRole(a,z){
 const x=P[a],y=P[z];
 const k=x.relationships?.[z]||y.relationships?.[a];
 if(k==='divorced')return 'Former spouse';
 if(k==='married')return y.sex==='M'?'Husband':y.sex==='F'?'Wife':'Spouse';
 return 'Partner or co-parent'
}
function familyRole(a,z){
 if(!a||!z)return '';if(a===z)return 'Self';
 const A=ancestors(a),Z=ancestors(z),shared=[...A.keys()].filter(i=>Z.has(i)).sort((i,j)=>A.get(i).length+Z.get(i).length-A.get(j).length-Z.get(j).length);
 const p=P[z],male=p.sex==='M'||(!p.sex&&paternalIds.has(z)),female=p.sex==='F'||(!p.sex&&maternalIds.has(z)),role=(m,f,n)=>male?m:female?f:n;
 if(P[a].otherKin?.[z])return P[a].otherKin[z];if(P[a].partners.includes(z))return partnerRole(a,z);
 if(!shared.length){
  const x=P[a],parents=x.parents.filter(Boolean),siblings=x.sibs;
  const married=(q,i)=>q.relationships?.[i]==='married'||P[i].relationships?.[q.id]==='married';
  if(siblings.includes(z))return (half(a,z)?'half-':'')+role('brother','sister','sibling');
  if(parents.some(i=>married(P[i],z)))return role('stepfather','stepmother','stepparent');
  if(parents.some(i=>P[i].relationships?.[z]==='divorced'))return 'parent’s former spouse';
  if(x.partners.some(i=>married(x,i)&&P[i].children.includes(z)))return role('stepson','stepdaughter','stepchild');
  if(x.partners.some(i=>x.relationships?.[i]==='divorced'&&P[i].children.includes(z)))return role('son','daughter','child')+' of a former spouse';
  if(x.partners.some(i=>married(x,i)&&P[i].parents.includes(z)))return role('father-in-law','mother-in-law','parent-in-law');
  if(x.children.some(i=>married(P[i],z)))return role('son-in-law','daughter-in-law','child’s spouse');
  if(siblings.some(i=>married(P[i],z))||x.partners.some(i=>married(x,i)&&P[i].sibs.includes(z)))return role('brother-in-law','sister-in-law','sibling by marriage');
  const older=parents.flatMap(i=>P[i].sibs);
  if(older.some(i=>married(P[i],z)))return role('uncle by marriage','aunt by marriage','relative by marriage');
  if(older.some(i=>P[i].children.some(j=>p.children.includes(j))))return role('father','mother','parent')+' of a first cousin';
  if(siblings.some(i=>P[i].children.some(j=>p.children.includes(j))))return role('father','mother','parent')+' of a niece or nephew';
  if(x.children.some(i=>P[i].children.some(j=>p.children.includes(j))))return role('father','mother','parent')+' of a grandchild';
  if(x.partners.some(i=>P[i].sibs.some(j=>P[j].children.includes(z))))return role('nephew','niece','sibling’s child')+' on a partner’s side';
  return route(a,z).length?'By marriage or extended family':'Connection under review'
 }
 let key=shared[0],u=A.get(key).length-1,d=Z.get(key).length-1;
 let great=n=>n<=0?'':n===1?'great-':n===2?'great-great-':n+'× great-';
 if(!u)return great(d-2)+(d>1?'grand':'')+role('son','daughter','child');
 if(!d)return great(u-2)+(u>1?'grand':'')+role('father','mother','parent');
 if(u+d===2)return (half(a,z)?'half-':'')+role('brother','sister','sibling');
 const halfLink=half(A.get(key)[u-1],Z.get(key)[d-1]);
 if(d===1)return great(u-2)+(halfLink?'half-':'')+role('uncle','aunt','parent’s sibling');
 if(u===1)return great(d-2)+(halfLink?'half-':'')+role('nephew','niece','sibling’s child');
 let n=Math.min(u,d)-1,r=Math.abs(u-d);return (halfLink?'half ':'')+(halfLink&&n===1?'first':n+(['th','st','nd','rd'][n>10&&n<14?0:n%10]||'th'))+' cousin'+(r?', '+(r===1?'once':r===2?'twice':r+' times')+' removed':'')
}
function notify(s){clearTimeout(toastTimer);$('#toast').textContent=s;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,3200)}
function oak(){
 let seed=19,rnd=()=>((seed=seed*16807%2147483647)/2147483647),s='';
 function limb(x,y,t,l,k){let X=x+Math.sin(t)*l,Y=y-Math.cos(t)*l;
 s+='<path d="M'+x+' '+y+' Q'+(x+(X-x)*.35+(rnd()-.5)*3)+' '+(y+(Y-y)*.6)+' '+X+' '+Y+'" stroke-width="'+(.7+k*k*.16)+'"/>';
 if(k>0){limb(X,Y,t-.28-rnd()*.52,l*.77,k-1);limb(X,Y,t+.28+rnd()*.52,l*.78,k-1)}else{for(let j=0;j<3;j++)s+='<ellipse stroke="none" fill="currentColor" rx="2.1" ry="3.6" transform="translate('+(X+rnd()*7-3.5)+' '+(Y+rnd()*6-3)+') rotate('+rnd()*180+')"/>'}}
 for(let i=-2;i<3;i++)limb(50,66,i*.52,i===0?16:14,4);
 return '<svg class="oak" viewBox="0 0 100 100" stroke="currentColor" fill="none" stroke-linecap="round" aria-hidden="true">'+s+'<path fill="currentColor" d="M46 58Q50 79 35 83L15 86 Q40 85 46 82L40 90L50 84L59 89L55 83L83 86Q50 82 54 59Z"/></svg>'
}
const logo=oak();
function chrome(){
 document.body.dataset.page=tab;
 $('#top').innerHTML=b('home',logo+'The Ancestors','','logo')+'<div class="hflex">'+archiveNews.button()+b('search','<span class="desk">Search</span><span class="key">⌘ K</span>','search','pill','Search family')+b('theme','',document.body.classList.contains('dark')?'sun':'moon','pill round','Switch theme')+b('identify','<span class="desk">'+(me?esc(first(P[me])):'Guest')+'</span><span class="desk">'+icon('chevron-down',14)+'</span>','user-round','pill','Choose your viewpoint')+'</div>';
 const branch=familyView.reading()||treeIndex.reading();document.body.classList.toggle('family-layout',branch);
 let t=tab==='tree'&&!branch,m=tab==='places';
 $('#dock').innerHTML='<nav class="nav" aria-label="Main">'+nav.map(([i,n,k])=>b('tab:'+i,n,k,i===tab?'active':'')).join('')+'</nav>'+((t||m)?'<div class="tools">'+(t?b('settings',(layout==='fan'?'Fan chart':layout==='pedigree'?'Pedigree':layout==='everyone'?'Everyone':'Descendants')+icon('chevron-down',14),'settings-2','','Chart options')+'<i class="sep"></i>':'')+b('out','','minus','square','Zoom out')+b('fit','100%','','','Reset view').replace('type="button"','id="zoom"')+b('in','','plus','square','Zoom in')+'<i class="sep"></i>'+b('fit','','scan','square','Fit to screen')+(t?b('poster','','printer','square','Print or save chart'):'')+'</div>':tab==='book'?'<div class="book-tools">'+b('tab:book','Library','library','choice')+bookmarks.badge()+b('print','Print &amp; PDF','printer','choice')+'</div>':'')
}
function render(){clearInterval(timer);timer=null;zoomApi=null;tip.hidden=true;chrome();stage.innerHTML='';({tree,people:directory,archive,timeline,places,book})[tab]()}
function hide(){lifeReader.close(false);panel.onscroll=null;panel.hidden=$('#scrim').hidden=true;current='';back=[];if(pop.open)pop.close();tip.hidden=true}
function go(id){if(layout==='family'||layout==='index')return familyView.open(id);if(layout==='everyone')return showInFamily(id);root=id;tab='tree';choosing=false;layout=!P[id].parents.some(Boolean)?(P[id].children.length?'desc':'everyone'):'fan';hide();render()}
function modal(title,inner){pop.className='';pop.innerHTML='<div class="bar"><h2>'+title+'</h2>'+b('closepop','','x','round','Close')+'</div><div class="inset">'+inner+'</div>';if(!pop.open)pop.showModal();pop.scrollTop=0}
function heading(k,t,desc='',extra=''){return '<div class="heading"><div><div class="kicker">'+k+'</div><h1>'+t+'</h1>'+(desc?'<p>'+desc+'</p>':'')+'</div>'+extra+'</div>'}
async function output(){
 const container=$('#printing');
 if(window.preparePrint){
  const toast=$('#toast');
  toast.textContent='Preparing pages…';toast.hidden=false;
  try{await window.preparePrint(container)}finally{toast.hidden=true}
 }
 await document.fonts.ready;
 window.print()
}
async function shareSite(id=''){
 const person=P[id];
 const url=location.origin+'/'+(person?.ref?'#p-'+person.ref:'');
 try{
  if(navigator.share){await navigator.share({title:'The Ancestors',url});return}
  await navigator.clipboard.writeText(url);
  modal('Link copied','<p>'+(person?'After entering the family code, relatives will see this profile.':'The link opens the locked site.')+' Share the code privately.</p>')
 }catch(e){
  if(e.name!=='AbortError')modal('Share the site','<p>Share this link with family members and send the code separately.</p><input aria-label="Site link" readonly value="'+esc(url)+'">')
 }
}
function page(html){stage.innerHTML='<div class="page"><div class="wrap">'+html+'</div></div>'}
function row(id,sub='',action='person'){let p=P[id];return b(action+':'+id,avatar(p)+'<span>'+label(p)+'<small>'+esc(sub||ends([life(p),p.place]))+'</small></span>'+icon('chevron-right',16),'','row')}
function field(id,label){return '<label class="field">'+icon('search')+'<input type="search" autocomplete="off" aria-label="'+label+'" id="'+id+'" placeholder="'+label+'"></label>'}
function match(x,q){return x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}
function matching(q){return nameMatches(q)}
// Search and sort the full collection before drawing. A long list can
// contain tens of thousands of entries. Load the following rows ahead of
// the scroll position. Plain buttons also work with a screen reader.
const streamList=(()=>{
 const sessions=new WeakMap();
 function append(container,source,draw,empty,retain=0,batch=72){
  if(!container)return;
  sessions.get(container)?.disconnect();
  container.replaceChildren();
  if(!source.length){container.innerHTML=empty;return}
  let n=0,last,observer;
  function more(focus){
   if(last){
    if(last.parentNode!==container)return;
    observer?.unobserve(last);
    last.remove()
   }
   const from=n,end=Math.min(source.length,Math.max(n+batch,retain));
   let html='';
   for(;n<end;n++)html+=draw(source[n],n);
   container.insertAdjacentHTML('beforeend',html);
   if(focus)container.children[from]?.focus({preventScroll:true});
   if(n===source.length){observer?.disconnect();return}
   last=document.createElement('button');last.type='button';
   last.className='choice stream-next';
   last.textContent='More results · '+(source.length-n).toLocaleString('en-US')+' remaining';
   last.onclick=e=>{e.stopPropagation();more(true)};
   container.appendChild(last);
   observer?.observe(last)
  }
  if(source.length>batch&&typeof IntersectionObserver==='function'){
   let root=container;
   while(root&&!/auto|scroll/.test(getComputedStyle(root).overflowY))root=root.parentElement;
   observer=new IntersectionObserver(entries=>{
    for(const e of entries)if(e.target===last&&e.isIntersecting&&e.target.isConnected){
     more(document.activeElement===last)
    }
   },{root,rootMargin:'1200px 0px'});
   sessions.set(container,observer)
  }
  more(false)
 }
 return append
})();

function search(id=false){
 if(!id)return searchFamily();
 modal(id?'Who’s exploring?':'Search the family',(id?'<p class="sub">Choose yourself to see how you’re related to each person. This sets your view on this device.</p><div class="share-actions">'+b('share','Share site','share-2','pill')+'<a class="archive-admin" href="/admin">Admin</a>'+b('lock','Lock archive','x','pill')+'</div>'+b('guest',icon('user-round')+'<span>Explore as a guest<small>Browse the whole family</small></span>'+icon('chevron-right'),'','row')+'<br>':'')+field('query','Search by name, year or place')+'<div id="hits"></div>');
 const input=$('#query');function update(){let a=input.value?matching(input.value):unique([...(DATA.prominent||[]),...matching('').map(p=>p.id)]).map(i=>P[i]).filter(Boolean);
 streamList($('#hits'),a,p=>row(p.id,nameDetails(p,ends([life(p),p.place,p.alias])),id?'view':'person'),'<p class="summary">No matches. Try a birth surname or another spelling.</p>');$('#hits').scrollTop=0}
 input.oninput=update;input.onkeydown=e=>pickFromResults(input,$('#hits'),e);update();input.focus({preventScroll:true})
}
const newPeople=new Set(DATA.updates?.people||[]), refreshedPeople=new Set(DATA.updates?.updated||[]);
let peopleCondition='';
function recentGeneration(p){
 // Keep an undated younger generation together even if only a parent's
 // or grandparent's dates have been recorded. Never assign a guessed year.
 const recent=q=>Number(year(q.born))>=1920||Number(year(q.died))>=1980||(
  !year(q.died)&&!year(q.born)&&q.events.some(e=>Number(year(e[0]))>=1980&&e[3]?.kind!=='Records'));
 if(recent(p))return true;
 if(year(p.born)||year(p.died))return false;
 const adjacent=unique([...p.parents,...p.partners,...p.sibs,...p.children,...Object.keys(p.otherKin||{})]);
 return adjacent.some(i=>recent(P[i])||P[i].parents.some(j=>j&&recent(P[j])))
}
function directory(){
 page(heading(people.length+' profiles','Family directory','',field('filter','Search people or places'))+'<div id="branches" class="filters"></div><div id="who-updated" class="collection-toggle"></div><p class="sub" id="people-help" hidden></p><div id="cards" class="cards"></div>');
 const close=me?new Map([[me,{degree:0}],...nearFamily(P[me])]):null;
 if(close)for(const [i,v]of [...close])if(v.degree===1||P[me].parents.some(j=>j&&P[j].sibs.includes(i))){
  for(const j of P[i].partners)if(!close.has(j))close.set(j,{degree:v.degree+1});
 }
 if(!close&&peopleCondition==='close')peopleCondition='';
 const sets={new:newPeople,updated:refreshedPeople,close,recent:new Set(people.filter(recentGeneration).map(p=>p.id))};
 function update(){
  let items=matching($('#filter').value).filter(p=>(!selectedBranch||p.branch===selectedBranch||p.branches?.includes(selectedBranch)||p.branch==='Both')&&(!peopleCondition||sets[peopleCondition].has(p.id)));
  if(peopleCondition==='close'&&!$('#filter').value.trim())items.sort((a,b)=>close.get(a.id).degree-close.get(b.id).degree);
  streamList($('#cards'),items,p=>row(p.id,nameDetails(p,ends([life(p),me?kin(me,p.id):p.place||p.alias]))),'<p>No profiles match those filters. '+b('resetPeople','Clear filters','x','choice')+'</p>');
  const options=[['','All profiles'],['close','Close family'],['recent','Recent generations'],['new','New profiles'],['updated','Updated']].filter(([k])=>!k||sets[k]?.size);
  $('#who-updated').innerHTML=options.map(([k,v])=>'<button type="button" data-act="peopleUpdate:'+k+'" aria-pressed="'+(peopleCondition===k)+'">'+v+'</button>').join('');
  $('#branches').innerHTML=DATA.branches.map(([i,n])=>b('branch:'+i,n,'',selectedBranch===i?'solid':'')).join('')+'<span class="sub">'+items.length+(items.length===1?' person':' people')+'</span>';
  const help=peopleCondition==='close'?P[me].name+' and close relatives, including grandparents, first cousins and partners.':peopleCondition==='recent'?'Born since 1920 or alive in 1980 or later, plus close relatives whose dates are still unknown.':'';
  $('#people-help').hidden=!help;$('#people-help').textContent=help;
 }
 $('#filter').oninput=update;update()
}
function openPanel(html){lifeReader.close(false);if(pop.open&&!writingLabels)pop.close();panel.innerHTML='<div class="bar">'+(back.length?b('back','Back','chevron-left','choice'):'<span class="kicker">The Ancestors</span>')+'<div class="hflex">'+(P[current]?bookmarks.profile(P[current]):'')+(P[current]?b('printPerson:'+current,'','printer','round','Print or save this profile'):'')+(P[current]?.ref?b('share:'+current,'','share-2','round','Share this profile'):'')+b('close','','x','round','Close panel')+'</div>'+'</div><div class="inset">'+html+'</div>';panel.hidden=$('#scrim').hidden=false;panel.scrollTop=0;if(!writingLabels)panel.querySelector('[data-act=close]').focus({preventScroll:true})}

function everyone(){
 const {nodes,unions}=DATA.graph;
 let links='',cards='';
 const vertex=(id,dx=0)=>[nodes[id][0]+dx,nodes[id][1]];
 const edge=(from,to,soft=false)=>{
  const [x,y]=from,[X,Y]=to,mid=x+(X-x)*.5;
  const path='M'+x+' '+y+'C'+mid+' '+y+' '+mid+' '+Y+' '+X+' '+Y;
  return '<path d="'+path+'" stroke="'+(soft?'var(--accent)':'var(--mid)')+'" stroke-width="1.7" stroke-linecap="round" fill="none" opacity=".63" '+(soft?'stroke-dasharray="5 4"':'')+'/>'
 };
 for(const [parents,children] of unions){
  const n=parents.map(i=>vertex(i,110)),x=n[0][0],ys=n.map(a=>a[1]);
  const joint=[x+29,(Math.min(...ys)+Math.max(...ys))*.5];
  const independent=children.filter(kid=>parents.some(i=>unresolvedLink(kid,i)));
  if(!children.length||children.length>independent.length||parents.length>1&&P[parents[0]].spouses?.includes(parents[1])){
   for(let [j,pt] of n.entries())links+=edge(pt,joint,P[parents[j]].uncertain);
   if(n.length>1)links+='<circle cx="'+joint[0]+'" cy="'+joint[1]+'" r="3.75" fill="var(--mid)"/>';
  }
  for(const kid of children){
   if(!independent.includes(kid)){links+=edge(joint,vertex(kid,-110),P[kid].uncertain);continue}
   for(const [j,parent] of parents.entries()){
    const y=parents.length===1?0:j===0?-10:10;
    const end=vertex(kid,-110);end[1]+=y;
    const open=unresolvedLink(parent,kid);
    const info=P[parent].name+(open?' · possible parent of ':' · parent of ')+P[kid].name;
    links+='<g data-link="'+parent+'~'+kid+'"><title>'+esc(info)+'</title>'+edge(n[j],end,open||P[parent].uncertain||P[kid].uncertain)+'</g>'
   }
  }
 }
 for(const [from,to,role,detail] of DATA.graph.collateral||[]){
  const a=vertex(from,110),b=vertex(to,-110);
  const c=(a[0]+b[0])/2,d=(a[1]+b[1])/2,labelWidth=Math.max(70,role.length*7+12);
  links+='<g><title>'+esc(P[from].name+' · '+(detail||role)+' · '+P[to].name)+'</title>'+edge(a,b).replace('stroke-width="1.7"','stroke-width="2.3" stroke-dasharray="1 6"')+'<rect x="'+(c-labelWidth/2)+'" y="'+(d-11)+'" width="'+labelWidth+'" height="22" rx="10" fill="var(--paper)" stroke="var(--mid)"/><text x="'+c+'" y="'+(d+4)+'" text-anchor="middle" font-size="12" fill="var(--ink)">'+esc(role)+'</text></g>'
 }
 for(const group of DATA.graph.peers||[]){
  const xx=nodes[group[0]][0]+137,ys=group.map(id=>nodes[id][1]),mid=(ys[0]+ys.at(-1))/2;
  links+='<g><title>Same generation · parent connections open</title><path d="M'+xx+' '+ys[0]+'V'+ys.at(-1)+ys.map(y=>'M'+xx+' '+y+'h-27').join('')+'" fill="none" stroke="var(--mid)" stroke-dasharray="2 5" stroke-width="2.2"/><text transform="translate('+(xx+17)+' '+mid+') rotate(90)" text-anchor="middle" fill="var(--mid)" font-size="13">Same generation</text></g>'
 }
 const [x,X]=d3.extent(Object.values(nodes),p=>p[0]),[y,Y]=d3.extent(Object.values(nodes),p=>p[1]);
 for(const [id,[u,v]] of Object.entries(nodes)){
  const p=P[id],spot=id===root,fill=color(p),status=p.uncertain?' ?':'';
  const name=(p.name+status).trim(),font=Math.min(16,362/name.length);
  const yr=life(p)||p.place||'';
  const a=yr?'<text y="19" opacity=".76" font-size="12">'+esc(yr)+'</text>':'';
  cards+='<g class="person graph-card" role="button" tabindex="0" data-act="person:'+id+'" data-id="'+id+'" transform="translate('+u+' '+v+')" text-anchor="middle" aria-label="'+esc(p.name+tentative(p))+'">'+(spot?'<rect x="-115" y="-39" width="230" height="78" rx="17" fill="none" stroke="var(--ink)" stroke-width="3.5"/>':'')+'<rect x="-110" y="-34" width="220" height="68" rx="13" fill="'+fill+'" '+(p.uncertain?'class="provisional"':'')+'/><text font-family="Caslon" font-size="'+font+'" y="'+(yr?-4:5)+'">'+esc(name)+'</text>'+a+'</g>';
 }
 return [links+cards,[x-142,y-76,X-x+320,Y-y+152]]
}
function showInFamily(id){
 root=id;layout='everyone';choosing=false;tab='tree';hide();render();focusCard(id)
}
function focusCard(id){
 const node=$('#scene [data-id="'+id+'"]'),svg=$('#chart');
 if(!node||!svg)return;
 const rect=node.getBBox(),parent=node.parentNode.getScreenCTM(),trans=parent.inverse().multiply(node.getScreenCTM());
 const center=new DOMPoint(rect.x+rect.width/2,rect.y+rect.height/2).matrixTransform(trans);
 const width=svg.clientWidth,height=svg.clientHeight;
 const z=Math.max(.03,Math.min(Math.max(1,width*.27)/(rect.width||1),Math.max(1,height*.24)/(rect.height||1),layout==='everyone'?1.35:6));
 const k=Math.max(layout==='everyone'?Math.min(.84,width/605):0,z);
 const t=d3.zoomIdentity.translate(width/2-center.x*k,height*.46-center.y*k).scale(k);
 d3.select(svg).transition().duration(matchMedia('(prefers-reduced-motion: reduce)').matches?0:360).call(zoomApi.behavior.transform,t)
}

const rad=d=>d*Math.PI/180,pt=(r,a)=>[r*Math.sin(rad(a)),-r*Math.cos(rad(a))];
const arc=(r,a,b)=>'M'+pt(r,a)+' A'+r+' '+r+' 0 '+Number(b-a>180)+' 1 '+pt(r,b);
const sector=(r,R,a,b)=>arc(R,a,b)+' L'+pt(r,b)+' A'+r+' '+r+' 0 '+Number(b-a>180)+' 0 '+pt(r,a)+' Z';
function viewport(svg,group,box,extra=0,custom=null){
 let w=svg.clientWidth,h=svg.clientHeight,top=document.getElementById('top').offsetHeight,bottom=$('#dock').offsetHeight;
 if(custom)[top,bottom]=custom;
 let [x,y,W,H]=box,fit=Math.min((w-20)/W,(h-top-bottom-extra)/H);
 fit=Math.max(.001,fit);let base=d3.zoomIdentity.translate(w/2-(x+W/2)*fit,top+(h-top-bottom-extra)/2-(y+H/2)*fit).scale(fit);
 const zoom=d3.zoom().scaleExtent([fit*.35,Infinity]).on('zoom',e=>{group.setAttribute('transform',e.transform);if(svg.id!=='photo'&&$('#zoom'))$('#zoom').textContent=Math.round(e.transform.k/fit*100)+'%';tip.hidden=true});
 const sel=d3.select(svg).call(zoom).call(zoom.transform,base);
 let control=(n=0)=>{const dest=sel.transition().duration(matchMedia('(prefers-reduced-motion: reduce)').matches?0:220);if(n)dest.call(zoom.scaleBy,n);else dest.call(zoom.transform,base)}
 control.behavior=zoom;return control
}
function fan(){
 let svg='',defs='',gaps='',guide='',a0=-107,width=214,R=0;
 const radius=g=>[0,124,302,464,610,739,851,953,1041,1119,1190][g+1]||1190+(g-9)*67;
 const tiers=[],grand=[];
 function build(id,g=0,child=null){
  if(!id)return {weight:g<3?16:1.14,empty:true};
  const p=P[id],kids=p.parents.some(Boolean)||g<2?[0,1].map(n=>build(p.parents[n],g+1,id)):[];
  const small=g===1?68:g===2?31:((p.born||p.died)?51.85:39.5)*180/(Math.PI*radius(Math.max(1,g-1)));
  const weight=Math.max(small,kids.reduce((sum,c)=>sum+c.weight,0));
  return {id,g,kids,weight,maybe:unresolvedLink(child,id)}
 }
 function position(node,a,span,side=0,slot=0){
  const {id,g,kids}=node;
  if(g){tiers.push({g,id,a,span,side,slot,maybe:node.maybe});R=Math.max(R,radius(g))}
  if(g===2)grand[side]={a,span,id};
  if(!kids?.length)return;
  let left=kids[0].weight/(kids[0].weight+kids[1].weight);
  if(g===0)left=Math.min(.595,Math.max(.405,.1+.8*left));
  else if(g===1)left=Math.min(.707,Math.max(.293,.075+.85*left));
  else if(kids.some(c=>c.empty))left=Math.max(.055,Math.min(.945,left));
  let len=span*left;
  position(kids[0],a,len,g===1?slot*2:side,0);
  position(kids[1],a+len,span-len,g===1?slot*2+1:side,1)
 }
 position(build(root),a0,width);
 for(let {id,g,a,span,side,slot,maybe} of tiers){
  let p=P[id],m=a+span/2,r=radius(g-1),r2=radius(g),w=r2-r;
  let fill=g===1?['#d9bb9e','#9cbbaf'][slot]:palette[side];
  let tint=g===1?0:g===2?.055:g===3?.18:Math.min(.56,.245+(g-4)*.034)+(slot?.065:0);
  let bg=d3.interpolateRgb(fill,'#fffdf7')(tint);
  let shape=sector(r,r2,a,a+span);
  if(!id){gaps+='<path d="'+shape+'" fill="'+bg+'" opacity=".36" stroke="var(--paper)" stroke-width="1.7"/>';continue}
  let [x,y]=pt((r+r2)/2,m),wide=g<3,angle=wide?0:m+(m<0?90:-90);
  const chord=rad(span)*(r+5);
  let font=g===1?28:g===2?25:g===3?22:g<6?20:g<8?17:14.5;
  if(g===1)y+=15;
  let names=p.chart||p.name.replace(/\s*\(.*?\)/g,'').replace(/\s+(Sr\.?|Jr\.?|II|III)$/,'').trim(),parts=names.split(' ');
  let l1=parts.length>1?parts[0]:names,l2=parts.length>1?parts.slice(1).join(' '):'';
  if(parts.length>=3&&g>1)l2=p.maiden||parts.at(-1);
  if(g===1&&parts.length>=3){l2=parts.at(-1);l1=parts.slice(0,-1).join(' ')}
  if(p.uncertain||maybe){if(l2)l2+=' ?';else l1+=' ?'}
  let yrs=life(p),maxw=wide?(g===1?198:160):w-9;
  if(!wide)font=Math.max(.1,Math.min(font,(chord-4)/(yrs?3.3:2.35)));
  function line(text,Y,size,font='Caslon'){let len=[...text].reduce((n,i)=>n+('iltI. '.includes(i)?.29:'mWMw'.includes(i)?.91:.57),0);return '<text y="'+Y+'" font-family="'+font+'" font-size="'+Math.min(size,maxw/Math.max(1,len))+'" '+(font==='DM'?'opacity=".78"':'')+'>'+esc(text)+'</text>'}
  let label=line(l1,(l2?-.28:.28)*font-(yrs?.45*font:0),font)+(l2?line(l2,(yrs?.42:.9)*font,font):'')+(yrs?line(yrs,(l2?1.57:1.05)*font,font*.78,'DM'):'');
  svg+='<g class="branch" role="button" tabindex="0" data-act="person:'+id+'" data-id="'+id+'" aria-label="'+esc(p.name+tentative(p)+(maybe?' · possible parent':''))+'"><path '+(p.uncertain||maybe?'class="provisional" ':'')+'d="'+shape+'" fill="'+bg+'" stroke="var(--paper)" stroke-width="'+Math.min(2.1,chord*.065)+'"/><g text-anchor="middle" transform="translate('+x+','+y+') rotate('+angle+')">'+label+'</g></g>';
 }
 let outer=R+27;
 for(let i=0;i<4;i++){if(!grand[i]?.id)continue;
 let {a,span,id}=grand[i],p=P[id];outer=Math.max(radius(2),...tiers.filter(t=>t.side===i).map(t=>radius(t.g)))+36;
 let label=p.surname||p.maiden||p.chart?.split(' ').at(-1)||p.name.split(' ').at(-1);
 defs+='<path id="letter'+i+'" d="'+arc(outer,a,a+span)+'"/>';guide+='<text class="guide" style="font-size:'+Math.max(15,R/65)+'px" text-anchor="middle"><textPath href="#letter'+i+'" startOffset="50%">'+esc(label.toUpperCase())+'</textPath></text>';
 for(let f of [[1,span*.28],[span*.72,span-1]])guide+='<path d="'+arc(outer-5,a+f[0],a+f[1])+'" fill="none" stroke="var(--hair)" stroke-width="1.3"/>'
 }
 let p=P[root],name=p.name;
 const med='<g id="fan-avatar">'+fanPortrait(p)+'</g>';
 let hub='<g transform="scale(1.32)" class="person" tabindex="0" role="button" aria-label="'+esc(name)+'" data-id="'+root+'" data-act="person:'+root+'" text-anchor="middle"><circle r="78" fill="var(--paper)"/><circle r="61" fill="var(--panel)" stroke="var(--hair)" stroke-width="1.5"/>'+med+'<text y="99" style="fill:var(--ink)" font-family="Caslon" font-size="'+Math.min(27,480/name.length)+'">'+esc(name)+'</text><text y="126" style="fill:var(--mid)" font-size="16">'+esc(ends([life(p),p.place?.split(',')[0]]))+'</text></g>';
 let bounds=[[0,185],[-285,0],[285,0]];
 for(const {g,a,span} of tiers)for(let m=a;m<a+span+1;m+=Math.min(span||2,2))bounds.push(pt(radius(g),m));
 for(const g of grand.filter(Boolean))for(let m=g.a;m<g.a+g.span+1;m+=2)bounds.push(pt(Math.max(radius(2),...tiers.filter(t=>t.side===grand.indexOf(g)).map(t=>radius(t.g)))+48,m));
 const [x0,x1]=d3.extent(bounds,p=>p[0]),[y0,y1]=d3.extent(bounds,p=>p[1]);
 let extent=Math.max(Math.abs(x0),Math.abs(x1))+24;
 return ['<defs>'+defs+'</defs>'+gaps+svg+guide+hub,[-extent,y0-30,2*extent,y1-y0+60]]
}
function pedigree(){
 let desc=layout==='desc';
 function nodes(id,n=1,trail=[]){let p=P[id];return {id,children:(desc?p.children:p.parents).filter(i=>i&&!trail.includes(i)).map(i=>nodes(i,n+1,[...trail,id]))}}
 let h=d3.hierarchy(nodes(root));d3.tree().nodeSize([228,146]).separation((a,b)=>a.parent===b.parent?1:1.15)(h);let dir=desc?1:-1;
 let lines=h.links().map(({source:s,target:t})=>'<path '+(unresolvedLink(s.data.id,t.data.id)?'stroke-dasharray="5 4" data-link="'+s.data.id+'~'+t.data.id+'" ':'')+'d="M'+s.x+' '+s.y*dir+'V'+(s.y+t.y)*dir/2+'H'+t.x+'V'+t.y*dir+'" fill="none" stroke="var(--mid)" opacity=".6" stroke-width="1.5"/>').join('');
 let cards=h.descendants().map(n=>{let p=P[n.data.id],ambiguous=p.uncertain||unresolvedLink(n.parent?.data.id,p.id);return '<g role="button" class="person" tabindex="0" transform="translate('+n.x+','+n.y*dir+')" data-id="'+p.id+'" data-act="person:'+p.id+'"><rect '+(ambiguous?'class="provisional" ':'')+'x="-104" y="-42" rx="13" width="208" height="84" fill="'+color(p)+'"/><text text-anchor="middle" font-size="'+Math.min(17,325/p.name.length)+'" font-family="Caslon" y="-2">'+esc(p.name+(ambiguous?' ?':''))+'</text><text text-anchor="middle" font-size="13" y="21">'+esc(life(p)||kin(root,p.id))+'</text></g>'}).join('');
 let [x,X]=d3.extent(h.descendants(),n=>n.x),y=h.height*146;return [lines+cards,[x-120,desc?-55:-y-55,Math.max(525,X-x+240),Math.max(300,y+110)].map((v,i)=>i===0&&X-x+240<525?(x+X-525)/2:i===1&&y+110<300?y*dir/2-150:v)]
}
function lineageDepth(id,desc,reviewed=false){
 if(!id)return 0;
 const p=P[id];if(reviewed&&p.uncertain)return 0;
 return 1+Math.max(0,...(desc?p.children:p.parents).filter(i=>i&&(!reviewed||!unresolvedLink(id,i))).map(i=>lineageDepth(i,desc,reviewed)))
}
function visibleSummary(){
 const all=layout==='everyone',down=layout==='desc',levels=lineageDepth(root,down),clear=lineageDepth(root,down,true);
 return all?people.length+' people · All relatives':levels+' generation'+(levels===1?'':'s')+(clear<levels?' incl. possible links':' in view')
}
function chartGuide(){
 const nodes=new Set(Array.from(document.querySelectorAll('#scene [data-id]')).map(e=>e.dataset.id));
 const down=layout==='desc',all=layout==='everyone',depth=lineageDepth(root,down),clear=lineageDepth(root,down,true);
 let info=all?'Everyone includes all '+people.length+' people in the archive. Parents appear to the left of their children. Couples and co-parents meet at a dot.':esc(P[root].name)+' is the starting point for '+nodes.size+' distinct '+(nodes.size===1?'person':'people')+' across '+depth+' '+(depth===1?'generation':'generations')+'. '+(clear&&clear<depth?'The longest line with no tentative matches marked covers '+clear+' generations, counting the person at the center. ':'')+(layout==='fan'?'Each ring adds a generation. The wider branches have more known ancestors. Pale spaces leave room for missing names.':'');
 modal('Reading the tree','<p>'+info+'</p><h4>Other relatives</h4><p>A line labeled with a family role links relatives when a source gives the relationship but leaves a generation unclear.</p><h4>Possible links</h4><p>A question mark or dotted line marks a person or relationship that still needs evidence. When a child has separate lines to each parent, only the dotted connection is in question. Any line that runs through a possible link is tentative, even when the older records are well documented.</p><h4>Exploring</h4><p>Pinch or scroll to zoom and drag to move. Tap any name for its profile. Use the fit button to see the whole chart again.</p>'+b('settings','See all layouts','settings-2','pill'))
}
function tree(){
 if(layout==='index')return treeIndex.paint();
 if(layout==='family')return familyView.paint();
 let [content,box]=layout==='fan'?fan():layout==='everyone'?everyone():pedigree();
 stage.innerHTML='<svg id="chart" aria-label="Interactive family tree" class="canvas"><g id="scene">'+content+'</g></svg><div class="intro">'+(choosing?'<div class="hflex">'+b('guest','Continue as guest')+b('identify','Choose yourself','user-round')+'</div>':'<div class="hflex">'+b('person:'+root,'View profile','circle-user-round')+b('search','Change center','focus')+'</div>')+'</div>';
 $('#scene').dataset.box=box.join(' ');
 stage.insertAdjacentHTML('beforeend',familyView.controls());
 if(layout==='everyone')$('.intro').innerHTML=!root?'<div class="hflex">'+b('search','Find a person','search')+b('identify','Choose yourself','user-round')+'</div>':'<div class="hflex">'+b('focusHere','Zoom to '+esc(first(P[root])),'focus')+(choosing?b('identify','Choose yourself','user-round'):b('person:'+root,'View profile','circle-user-round'))+'</div>';
 let compact=matchMedia('(max-width:640px) and (min-height:670px)').matches;
 stage.insertAdjacentHTML('beforeend',b('chartGuide',visibleSummary(),'','tree-info kicker'));
 if(compact){
 const g=(P[root]?.parents||[]).flatMap(i=>i?[P[i].parents[0],P[i].parents[1]]:[null,null]);
 stage.insertAdjacentHTML('beforeend',(layout==='fan'&&g.some(Boolean)?'<div class="branchkeys">'+g.map((i,n)=>i?b('center:'+i,'<i style="background:'+palette[n]+'"></i>'+esc(P[i].chart?.split(' ').at(-1)||first(P[i]))+icon('chevron-right',14)):'').join('')+'</div>':''))
 }
 const offset=Math.max($('.view-switch').getBoundingClientRect().bottom,$('.tree-info').getBoundingClientRect().bottom);
 zoomApi=viewport($('#chart'),$('#scene'),box,compact&&$('.branchkeys')?157:50,[compact?157:Math.max($('#top').offsetHeight,offset+6),$('#dock').offsetHeight]);
}
function settings(){
 modal('Tree settings','<h4>Layout</h4>'+[['index','Surname index','Find a person or browse every family name'],['family','Family','Follow the parents, siblings, partners and children around one person'],['everyone','Everyone','All '+people.length+' people, including siblings, partners and cousins'],['fan','Fan chart','Ancestors grouped by family line'],['pedigree','Pedigree','Parents above their children'],['desc','Descendants','Children below their parents']].map(([i,n,d])=>b('layout:'+i,icon(i==='fan'?'fan':i==='desc'||i==='everyone'?'network':'git-fork')+'<span>'+n+'<small>'+d+'</small></span>'+(layout===i?icon('check'):''),'','row')).join('')+'<p class="sub summary">Every recorded generation is included. Question marks indicate possible matches. Drag to move the chart, pinch or scroll to zoom.</p>');
}
function poster(){
 let s=$('#scene').cloneNode(true),box=s.dataset.box;s.removeAttribute('transform');s.removeAttribute('id');
 const all=layout==='everyone',down=layout==='desc',tag=all?people.length+' people':esc(P[root].name);
 const title=down?'Descendants':all?'The complete tree':layout==='fan'?'Ancestry fan':'Pedigree';
 const item=all?'':lineageDepth(root,down)+' generations';
 const levels=all?'All '+DATA.depth+' generations':item;
 $('#printing').innerHTML='<div class="poster"><div class="poster-heading"><div>'+logo+'</div><div><h2>The Ancestors</h2><p>'+ends([tag,title])+'</p></div></div><svg class="poster-diagram" width="100%" viewBox="'+box+'">'+s.outerHTML+'</svg><div class="poster-footer"><span>'+levels+' including possible links</span><div>'+(DATA.branches||[]).slice(1).map(([k,title])=>'<span><i style="background:'+color({branch:k})+'"></i>'+esc(title)+'</span>').join('')+'</div><span>? &nbsp; Possible match</span></div></div>';return output()
}

function fanPortrait(p){
 const portrait=portraitFor(p.id);
 let med=portrait?'<clipPath id="face"><circle r="55"/></clipPath><image data-asset="'+portrait.img+'" x="-55" y="-55" width="110" height="110" preserveAspectRatio="xMidYMin slice" clip-path="url(#face)"/>':'<circle r="54" fill="'+color(p)+'"/><text y="12" font-family="Caslon" font-size="37">'+initial(p)+'</text>';
 if(portrait?.frame){
  const ph=portrait,[x,y,side,w,h]=ph.frame;
  med='<defs><pattern id="face" width="1" height="1" viewBox="'+[x,y,side,side].join(' ')+'">'+portraitImage(ph,w,h)+'</pattern></defs><circle r="55" fill="url(#face)"/>';
 }
 return med
}

const recordIndex=new Map(people.map(p=>[p.id,[]]));
for(const record of art)for(const id of new Set(record.ids))recordIndex.get(id)?.push(record);
const recordByKey=new Map(art.map((a,i)=>[a.key,i]));
const ordinalWord=/^(?:c\.|around|about|before|after|by |estimated|probably)/i;
// A boundary from an obituary is evidence of sequence, not a dated event.
// Keep it visible in the register and undated section without treating it
// as a known anniversary, age at death or day to put on a relative's calendar.
const boundedDate=raw=>/^(?:before|after|by|in infancy|in childhood)\b/i.test(String(raw||'').trim());
const asYear=date=>boundedDate(date)?0:Number(year(date))||0;
function sortDate(raw){
 const y=asYear(raw);
 if(!y)return 99999999;
 const m=String(raw).match(/(January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+(\d{1,2})\b)?/i);
 if(!m){const season=String(raw).match(/^(winter|spring|summer|fall|autumn)\b/i);return y*10000+(season?({winter:100,spring:300,summer:600,fall:900,autumn:900})[season[0].toLowerCase()]:0)}
 return y*10000+('jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[1].slice(0,3).toLowerCase())+1)*100+Number(m[2]||0)
}
function groupsFor(p,extended=false){
 const r=new Map();
 for(const i of p.partners){
  const role=partnerRole(p.id,i);
  if(!r.has(role))r.set(role,[]);
  r.get(role).push(i)
 }
 const other=new Map();
 for(const [id,rel]of Object.entries(p.otherKin||{})){
  if(p.sibs.includes(id)||p.parents.includes(id)||p.children.includes(id)||p.partners.includes(id))continue;
  if(!other.has(rel))other.set(rel,[]);
  other.get(rel).push(id)
 }
 const groups=[['Parents',p.parents.filter(Boolean)],...r,['Children',p.children],['Siblings',p.sibs],...other];
 if(!extended)return groups;
 const seen=new Set([p.id,...groups.flatMap(x=>x[1])]);
 function append(label,ids){
  const list=unique(ids).filter(id=>!seen.has(id));
  if(list.length){groups.push([label,list]);for(const id of list)seen.add(id)}
 }
 const parents=p.parents.filter(Boolean),older=parents.flatMap(id=>P[id].sibs);
 append('Grandparents',parents.flatMap(id=>P[id].parents));
 append('Aunts and uncles',older);
 append('First cousins',older.flatMap(id=>P[id].children));
 append('Nieces and nephews',p.sibs.flatMap(id=>P[id].children));
 append('Grandchildren',p.children.flatMap(id=>P[id].children));
 return groups
}
function nearFamily(p){
 const circle=new Map();
 function add(ids,m,f,n,degree=1){
  for(let id of ids){
   if(!id||id===p.id||circle.has(id))continue;
   const q=P[id],rel=q.sex==='M'?m:q.sex==='F'?f:n;
   circle.set(id,{rel,degree})
  }
 }
 add(p.parents,'father','mother','parent');
 add(p.children,'son','daughter','child');
 for(let id of p.sibs){
  const h=half(p.id,id)?'half-':'';
  add([id],h+'brother',h+'sister',h+'sibling')
 }
 for(const i of p.partners)if(!circle.has(i))circle.set(i,{rel:partnerRole(p.id,i).toLowerCase(),degree:1});
 for(const [i,rel] of Object.entries(p.otherKin||{}))if(!circle.has(i))circle.set(i,{rel:rel.toLowerCase(),degree:2});
 for(let id of p.parents.filter(Boolean)){
  const x=P[id];
  add(x.parents,'grandfather','grandmother','grandparent',2);
  for(const i of x.sibs){
   const prefix=half(id,i)?'half-':'';
   add([i],prefix+'uncle',prefix+'aunt',prefix+'parent’s sibling',2)
  }
  for(const i of x.partners)if(!p.parents.includes(i)&&x.spouses?.includes(i)){
   const type=x.relationships?.[i]||P[i].relationships?.[id];
   if(type==='married')add([i],'stepfather','stepmother','stepparent',2);
   else if(!circle.has(i))circle.set(i,{rel:type==='divorced'?'parent’s former spouse':'parent’s partner',degree:2})
  }
 }
 for(let id of p.children)add(P[id].children,'grandson','granddaughter','grandchild',2);
 for(let id of p.sibs)add(P[id].children,'nephew','niece','sibling’s child',2);
 // One entry per cousin, even when siblings share both parents.
 for(const id of p.parents.filter(Boolean))for(const sibling of P[id].sibs){
  const rel=half(id,sibling)?'half first cousin':'first cousin';
  add(P[sibling].children,rel,rel,rel,3)
 }
 return circle
}
function phrasing(p,when,action){
 const approx=ordinalWord.test(when)||boundedDate(when),d=approx?String(when).replace(/^c\.\s*/i,'around ').replace(/^(Before|After|About|Around) /,s=>s.toLowerCase()):when;
 return p.name+' '+action+' '+(approx?'':/^[A-Za-z]+ \d{1,2}, /.test(when)?'on ':'in ')+d
}
function displayDate(d){return String(d||'').replace(/^c\.\s*/,'About ')}
function eventTitle(desc){
 if(/divorce|dissolution of/i.test(desc))return 'Divorce';
 if(/\bfootball|\bbasketball|\bvolleyball|\btennis|\bchampionship|\ball-star|\bathletic|\bteam\b/i.test(desc))return 'Sports';
 if(/(?:married|marriage|wedding|wed |weds |wedding|bride|husband and wife)/i.test(desc))return 'Marriage';
 if(/baptis|baptiz|christen/i.test(desc))return 'Baptism';
 if(/census|enumerat/i.test(desc))return 'Census';
 if(/\b(?:deed|land|acre|farm|homestead)/i.test(desc))return 'Land and home';
 if(/graduat|school|student|studied|college|yearbook|degree/i.test(desc))return 'Education';
 if(/\b(?:war\b|military|veteran|division|navy|army|enlist|regiment|muster)/i.test(desc))return 'Service';
 if(/church|congregation/i.test(desc))return 'Church';
 if(/settled|moved|sailed|arrived|immigra/i.test(desc))return 'A new home';
 if(/worked|employ|hired|practic|elected|appoint|manager|career|promoted/i.test(desc))return 'Work';
 if(/obituary|died|buried|funeral|death/i.test(desc))return 'Remembrance';
 return 'Life event'
}
const logs=new Map(),ownLogs=new Map();
// Several people can share one researched entry, such as a pair of twins.
// Resolve only explicit person, year and event links supplied by an editor.
function recordedVital(row,id,action){
 return (row.relativeVital?.id===id&&row.relativeVital.action===action)||
   row.relativeVitals?.some(v=>v.id===id&&v.action===action)
}
function eventRelatives(e){
 return e.who?unique([e.who,...(e.also||[])]).filter(i=>P[i]):[]
}
function chronology(p,personalOnly=false){
 const cache=personalOnly===true?ownLogs:logs;
 if(cache.has(p.id))return cache.get(p.id);
 const rows=[],focal=first(p),born=asYear(p.born),died=asYear(p.died),lastKnown=boundedDate(p.died)&&!/^(after) /i.test(p.died)?Number(year(p.died)):0;
 const put=(when,kind,title,text,loc='',extra={})=>{
  const y=asYear(when);
  rows.push({when,kind,title,text,loc,y,sort:sortDate(when),...extra})
 };
 const birth=p.events.find(x=>x[3]?.vital==='Birth'),death=p.events.find(x=>x[3]?.vital==='Death');
 // Some memorials describe a birth and death in one account. Only combine
 // these when an editor has verified the whole date and marked the event.
 const sharedDay=birth?.[3].sameDayDeath===true&&!death&&p.born===p.died&&
  p.born===birth[0]&&sortDate(p.born)%100>0;
 if(p.born&&!birth)put(p.born,'Personal','Birth',p.birthText||phrasing(p,p.born,'was born')+(p.place?' in '+p.place:'')+'.',p.place,{src:p.birthSrc,sort:sortDate(p.born)-.1});
 for(let [date,loc,body,meta] of p.events){
  if(!body)continue;
  if(born&&asYear(date)===born&&!meta&&/^(?:Born\b)/i.test(body)&&body.length<75&&(!loc||loc===p.place))continue;
  const item=meta||{};
  if(item.vital==='Birth'&&meta===birth?.[3]||item.vital==='Death'&&meta===death?.[3]){
   const title=sharedDay&&meta===birth?.[3]?'Birth and death':item.vital;
   put(date,'Personal',title,body,loc||(item.vital==='Birth'?p.place:p.deathPlace),{...item,kind:'Personal',title,sort:sortDate(date)+(item.vital==='Birth'?-.1:.2)});continue
  }
  put(date,item.kind||'Personal',item.title||eventTitle(body),body,loc,item)
 }
 if(p.died&&!death&&!sharedDay)put(p.died,'Personal',boundedDate(p.died)?'What is known about the date of death':'Death',p.deathText||phrasing(p,p.died,'died')+(p.deathPlace?' in '+p.deathPlace:'')+'.',p.deathPlace,{src:p.deathSrc,sort:sortDate(p.died)+(/^before /i.test(p.died)?-.2:sortDate(p.died)%10000?.2:1299)});
 for(const a of recordIndex.get(p.id)||[]){
  if(a.type==='Places'||!a.date||a.mapContext?.includes(p.id))continue;
  if(a.indexEntry&&p.indexKey===a.key){
   const event=rows.find(e=>e.title==='Birth'||e.title==='Birth and death');
   if(event){
    if(event.key&&event.key!==a.key)event.extraArt=unique([...(event.extraArt||[]),a.key]);
    else event.key=a.key;
    if(event.src===a.indexEntry.link)event.src='';
    continue
   }
  }
  const gallery=rows.find(e=>e.extraArt?.includes(a.key));
  if(gallery)continue;
  const existing=rows.find(e=>e.art===a.key)||rows.find(e=>e.y===asYear(a.date)&&!e.key&&(
   (a.type==='Census'&&(e.title==='Census'||/census|enumerator/i.test(e.text)))||
   (a.type!=='Photos'&&e.src&&e.src===a.url&&sortDate(e.when)===sortDate(a.date))));
  if(existing){existing.key=a.key;continue}
  put(a.date,'Records',a.title,a.text,a.city,{key:a.key})
 }
 for(const a of p.externalPhotos||[]){
  const other=rows.find(e=>e.src===a.source);
  if(other)other.caption='Open photograph';
  else if(!a.guide)put(a.year,'Records',a.title,a.caption,'',{src:a.source,caption:'Open photograph'})
 }
 for(const notice of p.notices||[])put(notice.when,'Records',notice.title,notice.text,notice.loc||'',{src:notice.src});
 if(personalOnly!==true)for(const [id,{rel,degree}]of nearFamily(p)){
  const q=P[id];
  const relation=(p.uncertain||q.uncertain||possibleStep(p.id,id)||degree>1&&possibleRoute(p.id,id)?'possible ':'')+rel;
  const who=focal+'’s '+relation+', '+q.name;
  const sibling=p.sibs.includes(id);
  function record(date,action,loc){
   let y=asYear(date);if(!y)return;
   if(degree>1&&((born&&y<born)||(died&&y>died)||(lastKnown&&y>=lastKnown)||(!born&&!died)))return;
   if(degree>1&&action==='birth'&&!/(?:grandchild|granddaughter|grandson|niece|nephew|sibling’s child|cousin)/.test(rel))return;
   if(degree===1&&action==='birth'&&p.parents.includes(id))return;
   if(born&&y>born+112||died&&y<died-120)return;
   if(!born&&died&&action==='birth'&&y>died+1)return;
   const t=action==='birth'?'Birth':'Death',qdate=action==='birth'?q.born:q.died;
   const sentence=phrasing({...q,name:who+','},qdate,action==='birth'?'was born':'died')+(loc?' in '+loc:'')+'.';
   const terms=action==='birth'?/\bborn\b|welcomed|\bbirth\b|\bwas delivered\b/i:/\bdied\b|\bdeath\b|\bloss of\b|lost (?:his|her|their)|passed away/i;
   const isSameDay=e=>sortDate(e.when)===sortDate(qdate)&&sortDate(qdate)%100!==0;
   // Preserve a researched account of a vital event and its document, and
   // connect the relative on that entry instead of repeating a short line.
   // An editor can link a researched account directly to the relative it
   // concerns. This also works when only a year or a nickname is printed.
   // Keep the action and year separate so that a birth and death in the
   // same year can both have entries.
   const known=rows.find(e=>e.y===y&&recordedVital(e,id,action))||rows.find(e=>{
    if(e.y!==y||e.who||e.kind==='Games'||e.kind==='Records')return false;
    if(e.relativeVital||e.relativeVitals)return false;
    const combined=e.title+' '+e.text;
    if(!terms.test(combined)||!combined.includes(first(q)))return false;
    if(isSameDay(e))return true;
    return String(e.when)===String(qdate)&&(combined.includes(q.name)||combined.includes(q.name.split(' ').slice(0,2).join(' ')))
   });
   if(known){
    if(!known.who){known.who=id;known.rel=relation}
    else if(known.who!==id)known.also=unique([...(known.also||[]),id]);
    return
   }
   put(date,'Family',t+' of '+relation,sentence,loc,{src:action==='birth'?q.birthSrc:q.deathSrc,who:id,rel:relation,echo:true})
  }
  if(q.born)record(q.born,'birth',q.place);
  else if(degree===1&&(sibling||p.children.includes(id)))put('','Family','Birth date unrecorded',q.name+' is recorded as '+focal+'’s '+relation+'.','',{who:id,rel:relation,echo:true});
  if(q.died)record(q.died,'death',q.deathPlace);
  if(degree===1){
   for(const [dt,l,body,meta] of q.events){
    const y=asYear(dt);
    if(!y||born&&y<born||died&&y>died||born&&y>born+112)continue;
    if(!meta?.familyEvent&&!/\b(graduated|graduation|married|wedding|military service|enlisted|retired|commissioned|medal|elected|college degree|drafted into|high school senior|won the|crowned|signed the constitution)\b/i.test(body))continue;
    if(rows.some(e=>e.y===y&&(e.text===body||e.kind==='Family'&&e.src&&e.src===meta?.src||body.includes(p.name)||e.text.includes(q.name)&&!meta?.familyEvent)))continue;
    if(/\b(his|her) parents\b|\b(wife|husband|mother|father|brother|sister|child) (?:died|married|worked)\b/i.test(body)&&!meta?.familyEvent)continue;
    put(dt,'Family',q.name+' · '+relation,body,l,{who:id,rel:relation,src:meta?.src,key:recordByKey.has(meta?.art)?meta.art:null,echo:true})
   }
  }
 }
 notebook.contribute(p,put);
 for(const item of p.memories||[])put('','Personal',item.title,item.text,item.loc||'',item);
 for(const g of p.games||[]){
  const matchup=g.team+' vs. '+g.opponent;
  const same=(g.anchor&&rows.find(e=>!e.echo&&!e.game&&e.when===g.when&&e.title===g.anchor.title&&e.src===g.anchor.primary))||
   (g.art&&rows.find(e=>e.art===g.art&&e.when===g.when&&!e.game&&!e.echo));
  if(same){same.game=g;same.inferred=g.inferred||same.inferred;continue}
  put(g.when,'Games',matchup,ends([g.result,g.points!=null?g.points+' points':'',g.detail||'']),g.venue,{game:g,src:g.src,sort:g.sort??(sortDate(g.when)+.5),inferred:g.inferred,key:g.art})
 }
 for(const row of rows){
  // An author can link an event beyond the circle of relatives whose
  // milestones are automatically added. Keep the event in place and make
  // every named relative reachable, including in a personal timeline.
  if(!row.echo&&(row.relativeVital||row.relativeVitals)){
   const refs=[row.relativeVital,...(row.relativeVitals||[])].filter(Boolean);
   for(const {id,action} of refs){
    const target=P[id],date=action==='birth'?target?.born:action==='death'?target?.died:null;
    if(!date||id===p.id||!row.y||asYear(date)!==row.y)continue;
    if(!row.who){row.who=id;row.rel=kin(p.id,id)||'relative'}
    else if(row.who!==id)row.also=unique([...(row.also||[]),id])
   }
  }
  if(row.echo&&row.who&&row.title.startsWith('Birth of ')&&P[row.who]?.indexKey){
   const index=art[recordByKey.get(P[row.who].indexKey)];
   if(index&&row.src===index.indexEntry?.link){row.key=index.key;row.src=''}
  }
  if(!row.key&&recordByKey.has(row.art))row.key=row.art;
  // Secondary sources refer to a specific edition of one event. If an
  // editor removes or replaces it, its source links disappear with it.
  if(!row.echo&&p.eventSources?.length){
   const more=p.eventSources.find(entry=>entry.date===row.when&&entry.title===row.title&&entry.primary===row.src);
   if(more)row.relatedSources=more.links.filter(([label,url])=>label&&/^https:\/\//.test(url)&&url!==row.src)
  }
  if(boundedDate(row.when)){row.sort=99999999;row.y=0}
  if(!row.y)row.period='Date unknown';
  else if(born&&row.y<born)row.period='Before birth';
  else if(died&&row.y>died||lastKnown&&row.y>lastKnown)row.period='Later family history';
  else row.period=''
 }
 rows.sort((a,b)=>a.sort-b.sort);
 cache.set(p.id,rows);return rows
}
// Combine personal accounts from the surrounding family only when requested.
// Start from each person's own records. Inherited family entries are never
// copied again. A document shared by several people stays a single entry.
function familyChronology(p){
 const rows=chronology(p).slice();
 const seen=new Map(),documents=new Set();
 const fingerprint=e=>e.memo?'memory|'+e.memo:e.game?['game',e.sort,e.title,e.game.result].join('|'):[e.sort,e.text].join('|');
 const remember=e=>{seen.set(fingerprint(e),e);if(e.key)documents.add(e.key)};
 for(const e of rows)remember(e);
 const born=asYear(p.born),died=asYear(p.died);
 for(const [id,{rel,degree}]of nearFamily(p)){
  const q=P[id];
  const relative=(p.uncertain||q.uncertain||possibleStep(p.id,id)||degree>1&&possibleRoute(p.id,id)?'possible ':'')+rel;
  for(const e of chronology(q)){
   if(e.echo||seen.has(fingerprint(e)))continue;
   const natal=e.title==='Birth'||e.title==='Birth and death',vital=natal||e.title==='Death'||e.title==='Approximate time of death';
   if(vital&&rows.some(x=>x.y===e.y&&recordedVital(x,id,natal?'birth':'death')))continue;
   if(vital&&rows.some(x=>x.who===id&&x.y===e.y&&(natal?/birth|born|welcomed/i:/death|died|loss of|passed away/i).test(x.title+' '+x.text)))continue;
   if(e.key&&e.kind==='Records'&&documents.has(e.key)&&!e.src)continue;
   const period=!e.y?'Date unknown':born&&e.y<born?'Before birth':died&&e.y>died?'Later family history':'';
   const row={...e,period,who:id,rel:relative,echo:true,expanded:true};
   rows.push(row);remember(row)
  }
 }
 return rows.sort((a,b)=>a.sort-b.sort)
}
// One result per dated game, even where the photo or the reporting has
// already earned the game a full entry in a person's life story.
function seasonRows(p){
 const groups=new Map();
 for(const g of p.games||[]){
  if(!g.season)continue;
  if(!groups.has(g.season))groups.set(g.season,[]);
  groups.get(g.season).push(g)
 }
 return Array.from(groups,([label,games])=>{
  const byDate=games.slice().sort((a,b)=>sortDate(a.when)-sortDate(b.when));
  const wins=games.filter(g=>g.result.startsWith('Won')).length;
  const losses=games.filter(g=>g.result.startsWith('Lost')).length;
  const entry=games[0];
  return {label,games:byDate,wins,losses,total:games.length,partial:entry.partial,source:entry.schedule,league:entry.league,table:entry.standings}
 }).sort((a,b)=>sortDate(b.games[0].when)-sortDate(a.games[0].when))
}
function seasonMenu(p,groups){
 if(!groups.length)return '';
 const rows=groups.map(({label,games,wins,losses,total,partial,source,league,table})=>{
  const record=partial?total+' results':wins+'–'+losses;
  const stripe=games.map(g=>'<i class="'+(g.result.startsWith('Won')?'won':'lost')+'" title="'+esc(ends([g.when,g.opponent,g.result]))+'"></i>').join('');
  const more=(league?link(league,table):'')+(source?link('Schedule',source):'');
  return '<div class="season-row"><button type="button" data-season="'+esc(label)+'" aria-pressed="false"><span>'+esc(label)+'</span>'+
   '<b>'+esc(record)+'</b><span class="result-streak" aria-hidden="true">'+stripe+'</span></button>'+
   (more?'<div class="season-links">'+more+'</div>':'')+'</div>'
 }).join('');
 return '<details class="season-picker"><summary>'+icon('calendar-days',16)+'<span>Team results by season</span>'+icon('chevron-down',14)+'</summary>'+
  '<div class="season-intro">Choose a season to see its games in the timeline. Team records cover wins and losses. Individual plays appear where a source credits '+esc(first(p))+'.</div>'+
  '<div class="season-key"><i class="won"></i> Win <i class="lost"></i> Loss <span>Earliest first</span></div>'+rows+'</details>'
}
function bookTable(t){
 if(!t||!Array.isArray(t.columns)||!Array.isArray(t.rows)||!t.rows.length)return '';
 const cells=t.columns.map(v=>'<th scope="col">'+esc(String(v))+'</th>').join('');
 const body=t.rows.map(row=>'<tr>'+row.map((v,n)=>(n?'<td>':'<th scope="row">')+esc(String(v))+(n?'</td>':'</th>')).join('')+'</tr>').join('');
 return '<div class="book-table"><table><caption>'+esc(t.title)+'</caption><thead><tr>'+cells+'</tr></thead><tbody>'+body+'</tbody></table>'+(t.note?'<small>'+esc(t.note)+'</small>':'')+'</div>'
}
function gameQuarters(g){
 if(!g?.quarters)return '';
 const [us,them]=g.quarters;
 const score=points=>points.reduce((a,b)=>a+b,0);
 return '<details class="quarter-scores"><summary>Points by quarter</summary>'+bookTable({
  columns:['Team',...us.map((v,n)=>n<4?'Q'+(n+1):n===4?'OT':'OT'+(n-3)),'End'],
  rows:[[g.team,...us,score(us)],[g.opponent,...them,score(them)]], title:ends([g.when,g.sport])
 })+'</details>'
}
function periodSummary(g){
 if(!g.periods)return '';
 const [a,b]=g.periods;
 return a.map((v,k)=>(k===0?'1st half':k===1?'2nd half':k===2?'OT':'OT '+(k-1))+' '+v+'–'+b[k]).join(' · ')
}
function gameSources(g){
 if(!g.boxscore&&!g.press)return '';
 return '<div class="score-details">'+(g.boxscore?'<span>'+esc(periodSummary(g))+'</span>'+link('Box score',g.boxscore):'')+(g.press?link('Press conference',g.press):'')+'</div>'
}
function renderYears(p,rows,scores=true){
 let last=0,previousPeriod=null,html='';
 for(const e of rows){
  if(e.period!==previousPeriod){if(e.period)html+='<h4 class="period"'+(!e.y?' id="life-0"':'')+'>'+e.period+'</h4>';previousPeriod=e.period;last=0}
  if(e.y&&last!==e.y){
   let y=asYear(p.born),age=e.y-y,tag=y&&age>0&&age<113&&!e.period&&!(p.died||'').startsWith('before ')?'Age '+(ordinalWord.test(p.born)?'about ':'')+age+' that year':'';
   if(e.y===asYear(p.died)&&age>0)tag='';
   html+='<h3 class="lifeyear" id="life-'+e.y+'">'+e.y+(tag?'<small>'+tag+'</small>':'')+yearPictureLink(p,e.y)+'</h3>';last=e.y
  }
  const stamp=e.when&&String(e.y)!==String(e.when)?(e.inferred?'Around ':'')+displayDate(e.when):'';
  if(e.expanded)html+=b('person:'+e.who,esc(ends([P[e.who].name,e.rel]))+icon('chevron-right',14),'','family-origin');
  if(e.kind==='Games'&&e.game){
   const g=e.game,win=g.result.startsWith('Won'),no=g.art?recordByKey.get(g.art):null;
   const details=ends([g.venue,g.points!=null?g.points+' points':'',g.detail||'']);
   const clipping=no!=null?b('artifact:'+no,icon('file-text',13)+'View clipping','','score-clip'):'';
   html+='<div class="game-row"><div><span class="sub">'+esc(ends([(g.inferred?'Around ':'')+g.when,g.exhibition?'Exhibition':'',g.role]))+'</span><div class="game-heading">'+esc(e.title)+'</div><small>'+esc(details)+'</small>'+clipping+gameSources(g)+gameQuarters(g)+'</div><a class="result '+(win?'win':'')+'" target="_blank" rel="noopener noreferrer" title="Game source" href="'+esc(g.src)+'">'+esc(g.result)+icon('arrow-up-right',12)+'</a></div>';continue
  }
  const ix=e.key?recordByKey.get(e.key):undefined,a=art[ix];
  const g=e.game;
  const box=g&&scores?'<div class="match-result"><div><strong>'+esc(g.team+' vs. '+g.opponent)+'</strong><small>'+esc(ends([g.role,g.points!=null?g.points+' points':'',g.detail||'']))+'</small></div><a class="result '+(g.result.startsWith('Won')?'win':'')+'" target="_blank" rel="noopener noreferrer" title="Game source" href="'+esc(g.src)+'">'+esc(g.result)+icon('arrow-up-right',12)+'</a></div>':'';
  html+='<div class="life-row"><div class="sub">'+esc(ends([stamp,g?(g.sport||'Basketball'):e.kind,e.loc]))+'</div><div class="life-title">'+esc(e.title)+'</div><p>'+esc(e.text)+'</p>'+box+(scores?gameQuarters(g):'');
  if(e.memo)html+=b('readMemo:'+e.memo+'~'+p.id,esc(ends(['On this device',e.by]))+icon('chevron-right',14),'book-open','choice memo-life');
  for(const record of [a,...(e.extraArt||[]).map(k=>art[recordByKey.get(k)])]){
   if(!record)continue;
   const i=recordByKey.get(record.key);
   const act=photoFor(record,p.id)?'focusPhoto:'+i+'~'+p.id:subjectView(record,p.id)&&record.readings?'readHere:'+i+'~'+p.id:'artifact:'+i;
   html+=b(act,'<img loading="lazy" data-asset="'+record.img+'" alt=""><span>'+esc(record.title)+'</span>'+icon('chevron-right',16),'','row inset-record')
  }
  if(e.who&&!e.expanded)for(const id of eventRelatives(e))html+=b('person:'+id,esc(P[id].name)+icon('chevron-right',13),'','family-go');
  if(e.src)html+=listenGuideButton(e.src);
  if(e.src&&(!scores||g?.src!==e.src))html+=link(e.caption||(e.src.includes('ancestors.familysearch.org')?'FamilySearch profile':'View source'),e.src);
  const supporting=e.relatedSources?.filter(([,url])=>!scores||url!==g?.src);
  if(supporting?.length){
   html+='<div class="event-support">'+supporting.map(([label,url,note])=>'<div>'+link(label,url)+(note?'<span>'+esc(note)+'</span>':'')+'</div>').join('')+'</div>'
  }
  html+='</div>'
 }
 return html||'<p class="sub summary">No entries match this search.</p>'
}
// An imported event belongs to the relative who supplied it. A person's own
// entry can mention somebody else without changing its attribution.
function timelineOwner(p,e){return e.echo&&P[e.who]?e.who:p.id}
function timelinePeople(p,all){
 const owners=new Map();
 for(const e of all){
  const id=timelineOwner(p,e),row=owners.get(id)||{name:P[id].name,rel:id===p.id?'':e.rel,count:0};
  row.count++;owners.set(id,row)
 }
 if(owners.size<2)return '';
 const list=[...owners].sort(([i,a],[j,b])=>i===p.id?-1:j===p.id?1:a.name.localeCompare(b.name));
 return '<label class="life-person"><span>Entries about</span><select id="life-person"><option value="">Everyone in this timeline</option>'+
  list.map(([id,{name,rel,count}])=>'<option value="'+esc(id)+'">'+esc(ends([name,rel,yearCount(count)]))+'</option>').join('')+'</select></label>'
}
function lifeSection(p,all,extended=false){
 if(!all.length)return '<section id="storyyears" class="profile-block"><h3>Life events</h3><p class="sub summary">The family has not added any dated events for '+esc(first(p))+' yet.</p>'+(nearFamily(p).size?'<label class="include-kin"><input type="checkbox" id="morekin"><span>Include relatives’ full timelines</span></label>':'')+'</section>';
 const kinds=unique(all.flatMap(e=>e.game?[e.kind,'Games']:[e.kind]));const periods=[...new Set(all.map(x=>x.y))];
 const kinOnly=all.every(row=>row.echo);
 const groups=seasonRows(p);
 const choices=groups.map(g=>'<option value="season:'+esc(g.label)+'">'+esc(g.label)+'</option>').join('');
 return '<section id="storyyears" class="profile-block"><div class="section-title"><h3>'+(kinOnly?'Family timeline':'Life events')+'</h3><span class="sub" id="matched" role="status">'+yearCount(all.length)+'</span></div>'+
 '<div class="sub summary">'+(kinOnly?'These events belong to '+esc(first(p))+'’s relatives. No personal dates have been confirmed for '+esc(first(p))+' yet.':periods.some(Boolean)?'Choose a year to see what else happened in the family. Some dates are approximate.':'These entries have no recorded dates.')+'</div>'+
 (nearFamily(p).size?'<label class="include-kin"><input type="checkbox" id="morekin"'+(extended?' checked':'')+'><span>Include relatives’ full timelines</span></label>':'')+
 (extended||kinOnly?timelinePeople(p,all):'')+seasonMenu(p,groups)+
 '<div class="life-tools">'+field('lifesearch','Search the timeline')+'<select id="eventkind" aria-label="Filter personal timeline"><option>All events</option>'+(kinds.includes('Games')?'<option>Hide scores</option>':'')+''+kinds.map(k=>'<option>'+esc(k)+'</option>').join('')+choices+'</select></div>'+
 (periods.some(Boolean)?'<div class="life-calendar">'+yearFilter('lifeyearfilter',all,p)+'<button id="resetLife" type="button" class="choice" hidden>'+icon('x',15)+'Clear filters</button></div>':'')+
 (periods.length>2?'<div class="year-jumps" id="year-jumps"></div>':'')+
 '<div id="share-life"></div><div id="profile-years"></div></section>'
}
function bindYears(p,all,restore){
 const field=$('#lifesearch'),kind=$('#eventkind'),selected=$('#lifeyearfilter'),clear=$('#resetLife');
 const kinToggle=$('#morekin'),owner=$('#life-person');
 if(kinToggle)kinToggle.onchange=()=>{
  const extended=kinToggle.checked;
  const entries=extended?familyChronology(p):chronology(p);
  const state={query:field?.value,kind:kind?.value,year:selected?.value,owner:owner?.value};
  $('#storyyears').outerHTML=lifeSection(p,entries,extended);
  bindYears(p,entries,state);
  $('#morekin')?.focus({preventScroll:true})
 };
 if(!field||!kind)return;
 field.value=restore?.query||'';kind.value=restore?.kind||'All events';
 if(kind.selectedIndex<0)kind.selectedIndex=0;
 if(owner){
  owner.value=restore?.owner||'';
  if(owner.selectedIndex<0)owner.selectedIndex=0;
  owner.onchange=update
 }
 function update(){
  const y=selected?.value||'';
  const person=owner?.value||'';
  const series=person?all.filter(e=>timelineOwner(p,e)===person):all;
  if(selected&&owner&&selected.dataset.forPerson!==person){
   const byYear=new Map();
   for(const e of series)byYear.set(e.y,(byYear.get(e.y)||0)+1);
   for(const opt of selected.options){
    if(opt.value==='')continue;
    const qty=byYear.get(Number(opt.value));
    opt.textContent=(opt.value==='0'?'Undated':opt.value)+(qty?' · '+yearCount(qty):'')
   }
   selected.dataset.forPerson=person
  }
  const filtered=yearResults(series,y);
  const season=kind.value.startsWith('season:')?kind.value.slice(7):'';
  for(const el of document.querySelectorAll('#storyyears [data-season]'))el.setAttribute('aria-pressed',String(el.dataset.season===season));
  const rows=filtered.filter(e=>(season?e.game?.season===season&&timelineOwner(p,e)===p.id:kind.value==='All events'||e.kind===kind.value||kind.value==='Games'&&e.game||kind.value==='Hide scores'&&e.kind!=='Games')&&matchEvents(e,field.value));
  $('#matched').textContent=yearCount(rows.length);
  const share=$('#share-life');
  if(share)share.innerHTML=y&&p.ref&&!kinToggle?.checked&&!person&&!field.value&&kind.value==='All events'?
   b('shareYear',y==='0'?'Share undated events':'Share '+esc(y)+' in the timeline','share-2','choice'):'';
  if(clear)clear.hidden=!y&&!person&&!field.value&&kind.value==='All events';
  const blank=y&&y!=='0'&&!filtered.length?'<p class="empty-time">No dated entry for '+esc(first(P[person]||p))+' in '+y+' has been found yet.</p>':'';
  const also=kind.value==='All events'&&!field.value&&!person?contextForYear(p,y,all):'';
  $('#profile-years').innerHTML=(blank||renderYears(p,rows,kind.value!=='Hide scores'))+also;
  const bar=$('#year-jumps');
  if(bar){
   const yrs=[...new Set(rows.map(e=>e.y))];
   bar.hidden=yrs.length<2;bar.innerHTML=yrs.map(y=>b('jump:life-'+y,y?String(y):'Undated')).join('')
  }
 }
 const sync=setupYear('lifeyearfilter',update,restore?.year);
 if(clear)clear.onclick=()=>{field.value='';kind.value='All events';selected.value='';if(owner)owner.value='';sync();update()};
 for(const btn of document.querySelectorAll('#storyyears [data-season]')){
  btn.onclick=()=>{
   const key='season:'+btn.dataset.season;
   field.value='';kind.value=kind.value===key?'All events':key;
   if(selected)selected.value='';
   if(owner)owner.value='';
   sync();update();
   if(kind.value===key){
    const target=$('#storyyears .life-tools');
    if(target){target.id='life-tools';jump('life-tools');kind.focus({preventScroll:true})}
   }
  }
 }
 field.oninput=kind.onchange=update;update()
}
function jump(id){
 const item=document.getElementById(id);
 if(!item||!panel.contains(item))return;
 const gap=$('#panel .bar').offsetHeight+($('#panel .quick-links')?.offsetHeight||0)+8;
 // Long profiles can span hundreds of screens. Jump directly past distant
 // content so intermediate rows never trigger large image downloads.
 const dy=item.getBoundingClientRect().top-panel.getBoundingClientRect().top-gap;
 const smooth=Math.abs(dy)<panel.clientHeight*2&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 panel.scrollTo({top:panel.scrollTop+dy,behavior:smooth?'smooth':'instant'})
}

// One year selector for a life or the whole family. Years without recorded events remain selectable.
function yearFilter(name,rows,person){
 const dated=rows.map(r=>r.y).filter(y=>y>0);
 if(!dated.length)return '';
 const born=asYear(person?.born),died=asYear(person?.died),now=new Date().getFullYear();
 const spanEnd=died||(person?.died?Number(year(person.died)):0)||(!person?.died&&born&&now-born>=0&&now-born<105?now:0);
 const from=Math.min(...dated, born||Infinity),to=Math.max(...dated,spanEnd);
 const counts=new Map();
 for(const row of rows)counts.set(row.y,(counts.get(row.y)||0)+1);
 const options=['<option value="">All years</option>'];
 for(let y=from;y<=to;y++){
  const n=counts.get(y);
  options.push('<option value="'+y+'">'+y+(n?' · '+n+(n===1?' event':' events'):'')+'</option>');
 }
 if(counts.get(0))options.push('<option value="0">Undated</option>');
 return '<div class="yr-select" id="'+name+'-nav"><button type="button" class="yr-minus" aria-label="Previous year">'+icon('chevron-left',16)+'</button><label>'+icon('calendar-days',16)+'<select id="'+name+'" aria-label="'+(person?'Year of life':'Year in family history')+'">'+options.join('')+'</select></label><button type="button" class="yr-plus" aria-label="Next year">'+icon('chevron-right',16)+'</button></div>'
}
function setupYear(name,refresh,initial){
 const el=$('#'+name);if(!el)return ()=>{};
 const wrap=el.closest('.yr-select'),prev=wrap.querySelector('.yr-minus'),next=wrap.querySelector('.yr-plus');
 function sync(){
  prev.disabled=el.selectedIndex===1;
  next.disabled=el.selectedIndex===el.options.length-1;
 }
 const change=()=>{sync();refresh()};
 function step(n){
  el.selectedIndex=el.selectedIndex===0?(n===-1?el.options.length-1:1):el.selectedIndex+n;
  change()
 }
 prev.onclick=()=>step(-1);next.onclick=()=>step(1);
 if(initial!=null)el.value=String(initial);
 if(el.selectedIndex<0)el.selectedIndex=0;
 el.onchange=change;
 sync();return sync
}
function yearResults(rows,y){
 return y===''?rows:rows.filter(e=>e.y===+y)
}
function yearCount(n){return n.toLocaleString('en-US')+(n===1?' event':' events')}
// Keep the collection and family timeline independent. Filters are local
// to the selected viewpoint and can never change the underlying collection.
const filtersFor=()=>{
 let branch='',order='',period='',close;
 const reset=()=>{branch=order=period='';close=null};
 const active=()=>!!(branch||order||period);
 const inFamily=i=>{
  if(!branch)return true;
  if(!P[i])return false;
  if(branch==='near'){
   if(!P[me])return false;
   if(!close)close=new Set([me,...nearFamily(P[me]).keys()]);
   return close.has(i)
  }
  return P[i].branch===branch||P[i].branches?.includes(branch)||P[i].branch==='Both'
 };
 const inPeriod=date=>!period||String(Math.floor(asYear(date)/10)*10)===period;
 const compare=(a,z)=>{
  if(!order)return 0;
  if(!a||!z)return a?-1:z?1:0;
  return order==='latest'?z-a:a-z
 };
 const controls=(name,dates)=>{
  const select=(label,field,items,selected)=>'<select id="'+name+'-'+field+'" aria-label="'+label+'"'+(selected?' class="active-filter"':'')+'>'+items.map(([v,t])=>'<option value="'+esc(v)+'"'+(selected===v?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>';
  const families=[['','All branches'],...(me?[['near','Close family']]:[]),...DATA.branches.filter(([k])=>k)];
  const years=dates&&unique(dates.map(s=>Math.floor(asYear(s)/10)*10)).sort((a,b)=>b-a);
  return '<div class="explore-controls" role="group" aria-label="'+(dates?'Archive':'Timeline')+' filters">'+select('Family branch','family',families,branch)+
    (years?select('Decade','period',[['','All decades'],...years.map(y=>[String(y),y+'s']),['0','Undated']],period):'')+
    select('Sort by date','order',dates?[['','Archive order'],['latest','Newest first'],['earliest','Oldest first']]:[['','Oldest first'],['latest','Newest first']],order)+'</div>'
 };
 function bind(name,update){
  for(const id of ['family','order','period']){
   const el=$('#'+name+'-'+id);if(!el)continue;
   el.onchange=()=>{
    if(id==='family')branch=el.value;
    if(id==='order')order=el.value;
    if(id==='period')period=el.value;
    el.classList.toggle('active-filter',!!el.value);
    update()
   }
  }
 }
 return {controls,bind,reset,active,inFamily,inPeriod,compare,sorted:()=>!!order,selected:()=>!!branch}
};
const timelineScope=filtersFor(),recordScope=filtersFor();
const itemKeywords=new WeakMap();
function containsTerms(item,words,source){
 if(!words.length)return true;
 if(!itemKeywords.has(item))itemKeywords.set(item,cleanWords(source()));
 return wordMatch(itemKeywords.get(item),words)
}
function eventMatch(row,q){
 const terms=Array.isArray(q)?q:termsFor(q);
 return containsTerms(row,terms,()=>[row.person,row.when,row.y||'undated',row.kind,row.rel,row.title,row.text,row.loc,row.game?.role,row.game?.opponent,row.game?.team,row.game?.result,row.game?.season,row.game?.detail,row.game?.sport,...eventRelatives(row).map(id=>P[id].name)].join(' '))
}
const matchEvents=eventMatch;
function contextForYear(p,y,all){
 if(!y||y==='0')return '';
 const yr=+y;
 const entries=calendarIndex().filter(e=>e.y===yr&&e.id!==p.id&&e.kind!=='Games'&&!all.some(r=>r.y===yr&&(r.text===e.text||r.key&&r.key===e.key||r.who===e.id&&r.title.startsWith(e.title))));
 const byPerson=new Map();
 for(const e of entries){
  if(!byPerson.has(e.id))byPerson.set(e.id,[]);
  byPerson.get(e.id).push(e)
 }
 if(!entries.length)return '';
 const near=nearFamily(p);
 const ids=[...byPerson.keys()].sort((a,b)=>(near.get(a)?.degree||3)-(near.get(b)?.degree||3));
 return '<section class="around-year"><h4>Elsewhere in the family in '+yr+'</h4><p class="sub">Open a name to read that year in their life.</p>'+
  ids.map(i=>{
    const q=P[i],r=near.get(i),ev=byPerson.get(i),e=ev[0];
    const relationship=r?(p.uncertain||q.uncertain||possibleStep(p.id,q.id)?'Possible ':'')+r.rel:'';
    return b('dated:'+i+'~'+yr,avatar(q)+'<span><strong>'+label(q)+'</strong><small>'+esc(ends([relationship,e.title,ev.length>1?'+'+(ev.length-1)+' more':'']))+'</small></span>'+icon('chevron-right',16),'','around-link')
  }).join('')+'</section>'
}
// A profile interleaves its own events with relatives’ milestones.
function eventRow(id,n,y){
 const list=chronology(P[id]).filter(e=>y==null||e.y===+y);
 const target=list.filter(e=>!e.echo)[n];
 return target&&panel.querySelectorAll('#profile-years .life-row,#profile-years .game-row')[list.indexOf(target)]
}
function openDated(s){
 const [id,yr,ordinal]=s.split('~');
 profile(id);
 const el=$('#lifeyearfilter');
 if(el){el.value=yr;el.onchange()}
 if(ordinal!==undefined){
  const target=eventRow(id,+ordinal,yr);
  if(target){focusLookup(target,[],panel,false);return}
 }
 jump('storyyears')
}
// One event may appear in many accounts. Never discard a timeline row.
// A shared card is built only after applying the visitor's filters. Each
// name still opens the exact row and supporting material in that profile.
function markCommonEvents(items){
 const known=new Map();
 let token=0;
 for(const e of items){
  const source=e.src||e.key;
  if(!e.y||!e.when||e.game||e.vital||e.echo||!source||!e.text||
     e.type==='Births'||e.type==='Deaths'||e.type==='Games')continue;
  const text=e.sharedText||e.text;
  const id=JSON.stringify([source,e.when,e.loc,e.type,e.kind,e.title,text,!!e.inferred]);
  const first=known.get(id);
  if(!first){known.set(id,e);continue}
  if(first.id===e.id)continue;
  first.commonEvent??=++token;
  e.commonEvent=first.commonEvent;
 }
}
const townSessions=new WeakMap();
function combinedEntries(rows,places=false){
 if(places&&townSessions.has(rows))return townSessions.get(rows);
 const groups=new Map(),packed=[];
 for(let j=0;j<rows.length;j++){
  const item=rows[j],e=places?item.event:item,group=e.commonEvent;
  if(group){
   const card=groups.get(group);
   if(card&&!card.related.some(m=>m.e.id===e.id)){
    card.related.push({e,j});
    continue
   }
   if(!card){
    const first={...item,related:[{e,j}],at:j};
    groups.set(group,first);packed.push(first);continue
   }
  }
  packed.push(places?{...item,at:j}:item)
 }
 if(places)townSessions.set(rows,packed);
 return packed
}
function placeEntries(g){return combinedEntries(g.events,true)}
function linkedTimelines(group,places=false){
 const names=group.map(({e,j})=>{
  const who=P[e.id],title='Open '+who.name+'’s timeline at '+e.when;
  return b(places?'townEvent:'+j:'dated:'+e.id+'~'+e.y+'~'+e.ordinal,
    '<i aria-hidden="true" style="background:'+color(who)+'"></i><span>'+label(who)+'</span>','','shared-name',title)
 }).join('');
 return '<div class="joint-names"><small>'+icon('users-round',15)+' In '+group.length+' timelines</small><div>'+names+'</div></div>'
}
function jointEvent(e){
 const time=(e.inferred?'Around ':'')+displayDate(e.when);
 const heading=ends([time&&time!==String(e.y)?time:'',e.loc]);
 return '<article class="event joint-event" tabindex="-1"><div class="yr">'+esc(e.y||'Undated')+'</div><div class="story">'+
   '<h3>'+esc(e.title)+'</h3>'+(heading?'<div class="date-note">'+esc(heading)+'</div>':'')+esc(e.sharedText||e.text)+linkedTimelines(e.related)+'</div></article>'
}

let globalEvents;
function calendarIndex(){
 if(globalEvents)return globalEvents;
 const items=[];
 for(const p of people){
  const byYear=new Map();
  for(const e of chronology(p,true)){
   const ordinal=byYear.get(e.y)||0;
   byYear.set(e.y,ordinal+1);
   if(e.echo)continue;
   const anniversary=Number(exactDay(e))%10000;
   const month=anniversary?Math.floor(anniversary/100):calendarMonths.indexOf(String(e.when||'').split(' ')[0])+1;
   const type=e.game?'Games':(e.title==='Birth'||e.title==='Birth and death')?'Births':(e.title==='Death'||e.title==='Approximate time of death')?'Deaths':e.kind==='Records'?'Records':'Stories';
   items.push({...e,id:p.id,type,ordinal,month,anniversary,person:[p.name,p.alias,p.maiden,...(p.aliases||[])].join(' ')})
  }
 }
 markCommonEvents(items);
 globalEvents=items.sort((a,b)=>a.sort-b.sort);
 return globalEvents
}
let globalYear='',globalQuery='';
// Month and day work independently of the year so distant generations
// can be compared. Never treat a season or estimated date as an anniversary.
let globalMonth=0,globalDay=0;
const calendarMonths=['January','February','March','April','May','June','July','August','September','October','November','December'];
function dayControls(){
 return '<div class="day-tools"><div class="day-choices"><select id="family-month" aria-label="Month in family history"><option value="0">All months</option>'+calendarMonths.map((name,i)=>'<option value="'+(i+1)+'">'+name+'</option>').join('')+'</select>'+
 '<select id="family-day" aria-label="Day of the month"></select></div><button type="button" id="today" class="choice" title="This month and day across all years">'+icon('calendar-days',16)+'On this day</button></div>'
}
function setupDay(refresh,resetYear){
 const month=$('#family-month'),day=$('#family-day'),today=$('#today');
 function sync(){
  const max=[0,31,29,31,30,31,30,31,31,30,31,30,31][globalMonth];
  const current=new Date();
  if(!globalMonth||globalDay>max)globalDay=0;
  month.value=String(globalMonth);
  day.innerHTML='<option value="0">All days</option>'+Array.from({length:max},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'</option>').join('');
  day.value=String(globalDay);
  day.disabled=!max;
  today.setAttribute('aria-pressed',String(!globalYear&&globalMonth===current.getMonth()+1&&globalDay===current.getDate()))
 }
 month.onchange=()=>{globalMonth=+month.value;sync();refresh()};
 day.onchange=()=>{globalDay=+day.value;sync();refresh()};
 today.onclick=()=>{
  const current=new Date();
  if(!globalYear&&globalMonth===current.getMonth()+1&&globalDay===current.getDate()){
   globalMonth=globalDay=0
  }else{
   globalMonth=current.getMonth()+1;globalDay=current.getDate();resetYear()
  }
  sync();refresh()
 };
 sync();return sync
}
function fitsDay(e){
 if(!globalMonth)return true;
 if(globalDay)return e.anniversary===globalMonth*100+globalDay;
 return e.month===globalMonth
}
function timeline(){
 const items=calendarIndex();
 page('<div class="timeline">'+heading('Through the years','Family timeline','',field('eventquery','Person, event or place'))+
  '<div class="time-heading">'+filteredBar(['All','Stories','Births','Deaths','Records','Games'],timelineType,'timeType')+yearFilter('globalyear',items)+'</div>'+dayControls()+timelineScope.controls('chron')+
  '<div class="time-matches sub" role="status"></div><div id="events"></div></div>');
 const query=$('#eventquery'),yr=$('#globalyear');
 query.value=globalQuery;
 function update(){
  globalQuery=query.value;globalYear=yr.value;
  const terms=termsFor(globalQuery);
  const matches=items.filter(e=>timelineScope.inFamily(e.id)&&fitsDay(e)&&(timelineType==='All'||timelineType===e.type||timelineType==='Deaths'&&e.title==='Birth and death'||timelineType==='Stories'&&e.game&&e.kind!=='Games')&&eventMatch(e,terms));
  const grouped=combinedEntries(matches),rows=yearResults(grouped,globalYear);
  if(timelineScope.sorted())rows.sort((a,b)=>timelineScope.compare(a.y&&a.sort,b.y&&b.sort));
  const count=unique(yearResults(matches,globalYear).map(e=>e.id)).length;
  const counts=new Map();
  for(const e of grouped)counts.set(e.y,(counts.get(e.y)||0)+1);
  for(const o of yr.options){
   if(!o.value)continue;
   const n=counts.get(+o.value)||0;
   const label=(o.value==='0'?'Undated':o.value)+(n?' · '+yearCount(n):'');
   if(o.textContent!==label)o.textContent=label
  }
  const hint=globalMonth?calendarMonths[globalMonth-1]+(globalDay?' '+globalDay:'')+' · ':'';
  $('.time-matches').innerHTML='<span>'+hint+yearCount(rows.length)+' · '+count.toLocaleString('en-US')+(count===1?' person':' people')+'</span>'+((timelineScope.active()||globalQuery||globalMonth||globalYear!==''||timelineType!=='All')?b('clearTime','Clear filters','x','choice'):'');
  streamList($('#events'),rows,e=>{
   if(e.related?.length>1)return jointEvent(e);
   const p=P[e.id],date=(e.inferred?'Around ':'')+displayDate(e.when);
   const details=ends([date&&date!==String(e.y)?date:'',e.title==='Birth and death'?e.title:e.type==='Births'||e.type==='Deaths'?'':e.title,e.loc,e.game&&e.kind!=='Games'?e.game.result:'']);
   return b('dated:'+e.id+'~'+e.y+'~'+e.ordinal,'<div class="yr">'+(e.y||'Undated')+'</div><div class="story"><h3>'+label(p)+'</h3>'+(details?'<div class="date-note">'+esc(details)+'</div>':'')+esc(e.text)+'</div>','','event')
  },'<p class="empty-time">No entries match these filters.</p>');
 }
 const refreshYear=setupYear('globalyear',()=>{globalYear=yr.value;refreshDay();update()},globalYear);
 const refreshDay=setupDay(update,()=>{yr.value=globalYear='';refreshYear()});
 timelineScope.bind('chron',update);query.oninput=update;update()
}
function clearTime(){
 timelineScope.reset();
 globalYear=globalQuery='';globalMonth=globalDay=0;timelineType='All';timeline()
}

// A catalog may let readers consult the original but not republish it. Each
// shared catalog item has one search result and belongs to every named album.
const guideByURL=new Map(),linkedPhotos=[];
for(const p of people){
 for(const x of p.externalPhotos||[]){
  const prior=x.guide&&guideByURL.get(x.source);
  if(prior){if(!prior.people.includes(p.id))prior.people.push(p.id);continue}
  const item={...x,person:p.id,people:[p.id],external:true,date:x.year,text:x.caption};
  if(x.guide)guideByURL.set(x.source,item);
  linkedPhotos.push(item)
 }
}
function guideNames(a,fn=p=>p.name){return a.people.map(id=>fn(P[id])).join(' · ')}
function findAtLibrary(a){
 if(!a.guide)return '';
 const points=(a.spots||[]).filter(k=>a.people.includes(k.id)&&k.box?.length===4);
 // This little key is deliberately a plain diagram, never a facsimile of the photograph.
 const pins=points.map(({id,box:[x,y,w,h]},i)=>{
  const u=Math.min(111,Math.max(9,Math.round((x+w/2)*120)));
  const v=Math.min(75,Math.max(9,Math.round((y+h/2)*84)));
  return '<g transform="translate('+u+' '+v+')"><circle r="8"/><text y="3.5" text-anchor="middle">'+(i+1)+'</text></g>'
 }).join('');
 const legend=points.map(({id},i)=>'<span><b>'+(i+1)+'</b>'+esc(first(P[id]))+'</span>').join('');
 return '<span class="catalog-position">'+(pins?'<span class="catalog-map"><svg viewBox="0 0 120 84" aria-hidden="true"><path d="M40,0V84M80,0V84M0,28H120M0,56H120"/>'+pins+'</svg><span>'+legend+'</span></span>':'')+
  '<span class="catalog-directions">'+esc(a.position)+'</span></span>'
}
function openPhotoLink(a,grid=false){
 const names=grid?guideNames(a):'';
 const content='<span class="archive-heading">'+icon('images',20)+icon('arrow-up-right',18)+'</span><span class="kicker">'+esc(ends([a.date,names]))+'</span><strong>'+esc(a.title)+'</strong>'+findAtLibrary(a)+'<small>'+esc(a.credit)+'</small>';
 return '<a target="_blank" rel="noopener noreferrer" class="linked-picture'+(a.guide?' catalog-picture':'')+'" title="'+esc('Open photograph at '+a.credit)+'" href="'+esc(a.source)+'">'+content+'</a>'
}
function bookReference(label,url,print){
 const guide=guideByURL.get(url);
 if(!guide)return url?link(label,url):'<span>'+esc(label)+'</span>';
 if(print)return '<div class="catalog-print">'+link(label,url)+'<br>'+esc(guide.position)+'</div>';
 return '<a class="catalog-book" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" title="'+esc(label)+'"><span class="catalog-title">'+icon('images',17)+'<strong>'+esc(guide.title)+'</strong>'+icon('arrow-up-right',16)+'</span>'+findAtLibrary(guide)+'<small>'+esc(ends([guide.date,guide.credit]))+'</small></a>'
}
function isPhoto(a){return a.type==='Photos'||a.photo===true}
const albumsByPerson=new Map();
function familyAlbum(p){
 if(albumsByPerson.has(p.id))return albumsByPerson.get(p.id);
 const circle=nearFamily(p),seen=new Set(),subjects=[],choices=[],related=[],maybes=[];
 const sorted=rows=>rows.sort((a,b)=>sortDate(a.date)-sortDate(b.date));
 const permitted=a=>!DATA.hideRelated?.[p.id]?.includes(a.key);
 const take=a=>{if(!permitted(a))return false;const key=a.img||a.source;if(seen.has(key))return false;seen.add(key);return true};
 const group=(id,rel)=>{
  const docs=recordIndex.get(id)||[];
  // A group photograph belongs to every tagged person's filter. The unfiltered
  // gallery still shows it once, under the closest relative in this profile.
  const complete=sorted([...new Map(docs.filter(a=>isPhoto(a)&&photoFor(a,id)&&permitted(a)).map(a=>[a.img||a.source,a])).values()]);
  if(complete.length)choices.push({id,rel,images:complete});
  const images=complete.filter(take);
  if(images.length)subjects.push({id,rel,images});
  for(const a of docs){
   if(!isPhoto(a))continue;
   if(isPictured(a,id)&&unsurePosition(a,id))maybes.push(a);
   else if(!isPictured(a,id))related.push(a)
  }
  related.push(...linkedPhotos.filter(a=>a.people.includes(id)&&(!a.guide||id!==p.id)))
 };
 group(p.id,'');
 const catalogs=sorted(linkedPhotos.filter(a=>a.guide&&a.people.includes(p.id)&&take(a)));
 if(catalogs.length){const row={id:'@library',label:'At the library',images:catalogs};subjects.push(row);choices.push(row)}
 const relatedHere=sorted((recordIndex.get(p.id)||[]).filter(a=>isPhoto(a)&&!isPictured(a,p.id)&&take(a)));
 if(relatedHere.length){const item={id:'@profile',label:'Related photographs',images:relatedHere};subjects.push(item);choices.push(item)}
 for(const [id,{rel}] of circle)group(id,(p.uncertain||P[id].uncertain||possibleStep(p.id,id)?'possible ':'')+rel);
 const own=subjects.find(x=>x.id===p.id)?.images||[];
 for(const [id,label,rows] of [['@possible','Possible identifications',maybes],['@related','Groups, places and memorials',related]]){
  const images=sorted(rows.filter(take));if(images.length){subjects.push({id,label,images});choices.push({id,label,images})}
 }
 const album={subjects,choices,all:subjects.flatMap(x=>x.images),own,catalogs};
 albumsByPerson.set(p.id,album);return album
}
function photoJump(a,id){
 const i=recordByKey.get(a.key);
 return isPictured(a,id)?b('focusPhoto:'+i+'~'+id,groupLabel(a,id)?'Show the group':'Find '+esc(first(P[id])),'focus','tag-link small-jump','Find '+P[id].name+' in this photo'):''
}
function albumRows(album,value){
 const row=value&&album.choices.find(x=>x.id===value);
 return row?[row]:album.subjects
}
function photoGrid(p,rows,shot){
 return rows.map(({id,rel,images,label})=>'<section class="subject" data-subject="'+esc(id)+'">'+(rel?b('person:'+id,'<span>'+esc(P[id].name)+'<small>'+esc(rel)+'</small></span>'+icon('chevron-right',16),'','album-heading'):'<h4>'+esc(label||p.name)+'</h4>')+
 '<div class="photo-wall">'+images.map(a=>'<figure>'+shot(a)+(id[0]==='@'?'':photoJump(a,id))+'<figcaption>'+esc(a.text)+'</figcaption></figure>').join('')+'</div></section>').join('')
}
// Keep the children and relatives visible even when an individual has no portrait.
function familyPreview(p,album){
 const entries=album.choices.filter(g=>P[g.id]&&g.id!==p.id&&g.images.length);
 const nearby=nearFamily(p);
 const tiles=entries.map(g=>{
  const person=P[g.id],rel=nearby.get(g.id)?.rel||g.rel;
  const row=g.images.slice().sort((a,b)=>Number(b.img===photos[g.id]?.img)-Number(a.img===photos[g.id]?.img)||(b.feature||0)-(a.feature||0))[0];
  const name=person.name;
  const label=rel?rel[0].toUpperCase()+rel.slice(1):'Relative';
  const artNumber=recordByKey.get(row.key);
  if(!photoFor(row,g.id)||artNumber==null)return '';
  const frame=portraitCrop(row,g.id,1.62);
  return b('focusPhoto:'+artNumber+'~'+g.id,portraitWindow({img:row.img,frame},'class="snap-thumb" aria-hidden="true"')+
   '<span><strong>'+esc(label)+'</strong>'+esc(name)+'</span>','','photo-tile kin-photo','Find '+name+' in the photograph')
 }).join('');
 if(!tiles)return '';
 return '<div class="snapstrip"><div class="kicker">'+icon('images',15)+'Family portraits</div>'+b('jump:storypics','Album '+icon('chevron-right',15),'','choice')+'</div>'+
  '<p class="kin-guide">These pictures show '+esc(first(p))+'’s relatives. Select a portrait to find them in the original.</p><div class="snapshots kin-shots">'+tiles+'</div>'
}
function familyPaths(p){
 const close=nearFamily(p);
 if(!close.size)return '';
 const rows=Array.from(close,([i,{rel,degree}])=>{
  const possible=p.uncertain||P[i].uncertain||possibleStep(p.id,i)||degree>1&&possibleRoute(p.id,i);
  return b('person:'+i,'<span>'+esc(P[i].name)+'</span><small>'+esc((possible?'Possible ':'')+rel)+'</small>','','kin-link')
 }).join('');
 // This list is derived for every subject. The reader’s identity only affects
 // the viewpoint line above it, never the family members included here.
 return '<details class="kin-near"'+(!p.events.length||close.size<=8?' open':'')+'><summary><span class="kicker">Family connections</span><span>'+close.size+icon('chevron-down',15)+'</span></summary><div class="kin-lines">'+rows+'</div></details>'
}
// Personal timeline entries that fall between dated photographs belong to
// the album's reader too. Never turn the subject of a record into a face.
function storiesBetween(p,album){
 const pictured=new Set(album.own.map(a=>asYear(a.date)).filter(Boolean));
 const localPhotos=new Set(chronology(p).filter(e=>e.memo&&e.image).map(e=>e.y));
 const years=new Map();
 for(const e of chronology(p)){
  if(e.echo||!e.y||e.period||pictured.has(e.y)||localPhotos.has(e.y))continue;
  const a=art[recordByKey.get(e.key)];
  if(a&&isPhoto(a)&&e.kind==='Records')continue;
  const slot=years.get(e.y)||{stories:[],records:new Map()};
  if(a&&!isPhoto(a))slot.records.set(a.key,a);
  slot.stories.push(e);years.set(e.y,slot)
 }
 if(!years.size)return '';
 const title=pictured.size?'Years without a dated photo':'Years in the records';
 const lines=[...years].sort(([a],[b])=>a-b).map(([y,group])=>{
  const {stories,records}=group;
  const lead=stories.find(e=>e.kind!=='Records')||stories[0];
  const extra=stories.length-1;
  const heading='<strong>'+y+'</strong><span>'+esc(lead.title)+(extra?'<small>'+extra+' more '+(extra===1?'entry':'entries')+'</small>':'')+'</span>'+icon('chevron-right',15);
  return '<li>'+b('dated:'+p.id+'~'+y,heading,'','year-story','Open '+y+' in the timeline for '+p.name)+
   [...records.values()].map(a=>{
    const i=recordByKey.get(a.key);
    const act=subjectView(a,p.id)?'readHere:'+i+'~'+p.id:'artifact:'+i;
    return b(act,'<img loading="lazy" data-asset="'+a.img+'" alt=""><span>'+esc(a.title)+'</span>'+icon('arrow-up-right',13),'','year-record','Read '+a.title)
   }).join('')+'</li>'
 }).join('');
 return '<details class="year-records"'+(years.size<=14?' open':'')+'><summary>'+esc(title)+' <span>'+years.size+'</span></summary>'+
  '<p class="kin-guide">Open a year in '+esc(first(p))+'’s timeline or read a document below it.</p><ul>'+lines+'</ul></details>'
}
function photoYears(p,album){
 const years=new Map();
 for(const a of album.own){
  const y=year(a.date);
  if(!y||!photoFor(a,p.id))continue;
  if(!years.has(y))years.set(y,[]);
  years.get(y).push(a)
 }
 if(years.size<2)return '';
 return '<div class="photo-years"><div class="kicker">'+esc(first(p))+' through the years</div>'+
  '<p class="kin-guide">Choose a year to see all the photos from it. Some dates mark publication.</p><div class="snapshots year-shots">'+
  [...years].sort(([a],[b])=>a-b).map(([y,group])=>{
   const row=group[0],amount=group.length+' photo'+(group.length===1?'':'s');
   const frame=portraitCrop(row,p.id,1.9);
   return b('browsePhotos:'+p.id+'~'+y,portraitWindow({img:row.img,frame},'class="snap-thumb" aria-hidden="true"')+
    '<span><strong>'+esc(y)+'</strong> '+amount+'</span>','','photo-tile year-photo','See '+amount+' of '+p.name+' in '+y)
  }).join('')+'</div></div>'
}
function familyPictures(p,album,shot){
 if(!album.all.length){
  const own=notebook.gallery(p);
  return own?'<section id="storypics" class="profile-block"><h3>Family album</h3>'+own+'</section>':''
 }
 const filter=albumFilters(p,album);
 const n=album.own.length;
 return '<section id="storypics" class="profile-block"><div class="album-print-heading"><h3>Family album</h3>'+b('printAlbum:'+p.id,'Print photos','printer','pill')+'</div><p class="sub summary">'+
 (n?'<strong>'+n+' '+(n===1?'photo':'photos')+' of '+esc(first(p))+'.</strong> ':'')+(album.catalogs.length?'<button type="button" class="catalog-jump">'+album.catalogs.length+' at the library</button> with notes on where to look. ':'')+'Open a picture and tap a name to zoom in. Choose a relative to see every photo of them, including shared pictures.</p>'+photoYears(p,album)+storiesBetween(p,album)+filter+
 '<div class="personal-album">'+notebook.gallery(p)+'</div><div id="family-gallery">'+photoGrid(p,album.subjects,shot)+'</div></section>'
}
// Gallery choices are relative to the open profile. Shared views use only
// public opaque references. Local memories and personal labels stay local.
function photoYear(a){return year(a.date||a.year)||'0'}
function picturesFrom(album,subject='',when=''){
 const rows=albumRows(album,subject);
 return !when?rows:rows.map(r=>({...r,images:r.images.filter(a=>photoYear(a)===when)})).filter(r=>r.images.length)
}
function albumFilters(p,album){
 const multiple=album.choices.length>1;
 const pick='<select id="picture-subject" aria-label="Filter pictures by relative"'+(multiple?'':' hidden')+'><option value="">Entire family album ('+album.all.length+')</option>'+
  album.choices.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label||P[x.id].name)+' ('+x.images.length+')</option>').join('')+'</select>';
 return '<section id="photo-filter" aria-label="Browse the family album">'+
  '<div class="album-tools"><div class="kicker">Browse photos</div>'+
  (p.ref?b('shareAlbum','Share album','share-2','choice'):'')+'</div>'+
  '<div class="life-tools">'+pick+'<div class="yr-select" id="picture-year-nav">'+
  '<button type="button" class="yr-minus" aria-label="Previous photo year">'+icon('chevron-left',16)+'</button><label>'+icon('calendar-days',16)+
  '<select id="picture-year" aria-label="Photo year"></select></label><button type="button" class="yr-plus" aria-label="Next photo year">'+icon('chevron-right',16)+'</button></div></div>'+
  '<div class="album-results"><span id="photo-count" role="status"></span><button type="button" class="choice" id="clear-album" hidden>'+icon('x',15)+'Clear filters</button></div>'+
  '<div id="photo-to-life"></div>'+recordPair.album(p.id)+'</section>'
}
function bindAlbum(p,album,shot,value='',when=''){
 const select=$('#picture-subject'),years=$('#picture-year');
 if(!select||!years)return;
 const clear=$('#clear-album'),holder=$('#family-gallery'),counter=$('#photo-count'),life=$('#photo-to-life');
 function show(redraw=true){
  const subject=select.value,y=years.value,rows=picturesFrom(album,subject,y);
  const count=rows.reduce((n,r)=>n+r.images.length,0);
  if(redraw)holder.innerHTML=photoGrid(p,rows,shot);
  counter.textContent=count+(count===1?' picture':' pictures')+(y==='0'?' without a date':y?' from '+y:'');
  clear.hidden=!subject&&!y;
  const who=P[subject]||p;
  const entries=Number(y)&&chronology(who).filter(e=>e.y===Number(y));
  const lead=entries&&(entries.find(e=>!e.echo&&e.kind!=='Records')||entries.find(e=>!e.echo)||entries[0]);
  life.innerHTML=lead?b('albumLife:'+who.id+'~'+y,'<span><small>'+esc(first(who))+' in '+esc(y)+'</small>'+esc(lead.title)+'</span>'+icon('chevron-right',16),'history','year-bridge','Open '+who.name+'’s timeline for '+y):'';
  for(const tile of panel.querySelectorAll('.year-photo[data-act]')){
   tile.setAttribute('aria-pressed',String(subject===p.id&&y===tile.dataset.act.split('~')[1]))
  }
  const memo=$('#storypics>.personal-album');
  if(memo)memo.hidden=!!(subject||y)
 }
 function resetYears(preferred,redraw=true){
  const dates=new Map();
  for(const row of albumRows(album,select.value))for(const a of row.images){
   const y=photoYear(a);
   dates.set(y,(dates.get(y)||0)+1)
  }
  years.innerHTML='<option value="">All years</option>'+[...dates].sort(([a],[b])=>(+a||Infinity)-(+b||Infinity))
   .map(([y,n])=>'<option value="'+y+'">'+(y==='0'?'Undated':y)+' · '+n+'</option>').join('');
  setupYear('picture-year',show,preferred);
  $('#picture-year-nav').hidden=dates.size===1&&dates.has('0')&&!years.value;
  show(redraw)
 }
 function set(subject,when,scroll=true){
  select.value=subject||'';
  if(select.selectedIndex<0)select.selectedIndex=0;
  resetYears(when);
  if(scroll){
   jump('photo-filter');
   (years.closest('[hidden]')?select:years).focus({preventScroll:true})
  }
  return select.value===(subject||'')&&years.value===(when||'')
 }
 select.onchange=()=>resetYears(years.value);
 clear.onclick=()=>{set('','',false);(select.hidden?years:select).focus({preventScroll:true})};
 const catalog=$('#storypics .catalog-jump');
 if(catalog)catalog.onclick=()=>set('@library','');
 $('#photo-filter').choose=set;
 if(value||when)set(value,when,false);
 else resetYears('',false)
}
function browsePhotos(value){
 const [id,y]=value.split('~');
 if(!P[id]||!current)return;
 const filter=$('#photo-filter');
 if(filter?.choose&&!filter.choose(id,y||''))notify('The label or date has changed. Showing the available pictures.')
}
function albumLife(value){
 const [id,y]=value.split('~');
 if(id!==current){openDated(value);return}
 if($('#morekin')?.checked){$('#morekin').checked=false;$('#morekin').onchange()}
 $('#resetLife')?.click();
 const pick=$('#lifeyearfilter');
 if(!pick)return;
 pick.value=y;pick.onchange();jump('storyyears');pick.focus({preventScroll:true})
}
function yearPictureLink(p,y){
 if(!y)return '';
 const group=familyAlbum(p).own.filter(a=>photoYear(a)===String(y));
 if(!group.length)return '';
 return b('browsePhotos:'+p.id+'~'+y,group.length+(group.length===1?' photo':' photos'),'images','choice year-pictures','See photos of '+p.name+' in '+y)
}
const albumGroups=['library','profile','possible','related'];
async function sharePeriod(mode){
 const person=P[current];
 if(!person?.ref)return;
 const album=mode==='album',y=$(album?'#picture-year':'#lifeyearfilter')?.value;
 const subject=album?$('#picture-subject')?.value:'',key=subject?(P[subject]?.ref||subject.slice(1)):'all';
 const fragment=album?'album-'+person.ref+'.'+key+(y?'.'+y:''):'year-'+person.ref+'.'+y;
 const url=location.origin+'/#'+fragment;
 const hint=album?'The link opens these album filters. Personal label changes and local memories stay on this device.':'The link opens the full year. Search terms and other filters stay on this device.';
 try{
  if(navigator.share){await navigator.share({title:'The Ancestors',url});return}
  await navigator.clipboard.writeText(url);
  modal('Link copied','<p>'+hint+'</p><p class="sub">Relatives need the family code. Share it separately.</p>')
 }catch(e){
  if(e.name!=='AbortError')modal(album?'Share this album':'Share this year','<p>'+hint+'</p><p class="sub">Send the family code separately.</p><input aria-label="Family link" readonly value="'+esc(url)+'">')
 }
}
function openPeriodLink(hash){
 const album=/^#album-([0-9a-f]{18})\.([a-z0-9]+)(?:\.(\d{4}|0))?$/.exec(hash);
 const date=/^#year-([0-9a-f]{18})\.(\d{4}|0)$/.exec(hash);
 if(!album&&!date)return false;
 const rootId=labelPeople.get((album||date)[1]);
 if(!P[rootId]){notify('This profile is unavailable. Search the directory by name.');return true}
 familyView.reset();familyView.open(rootId,false);profile(rootId);
 if(album){
  const code=album[2],subject=code==='all'?'':albumGroups.includes(code)?'@'+code:labelPeople.get(code),filter=$('#photo-filter');
  if(subject==null||!filter?.choose||!filter.choose(subject,album[3]||'')){
   if(filter)jump('photo-filter');
   notify('That album selection is unavailable. Check the published dates and labels.')
  }
 }else{
  const pick=$('#lifeyearfilter');
  if(pick&&Array.from(pick.options).some(o=>o.value===date[2]))albumLife(rootId+'~'+date[2]);
  else{jump('storyyears');notify('That year is unavailable. Showing the complete timeline.')}
 }
 return true
}
function dateIndex(p,print=false){
 return (p.dateIndexes||[]).map(({title,hint,rows})=>{
  const years=rows.map(([year,entries])=>{
   const links=entries.map(([day,url])=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc([title,day,year].join(' '))+'">'+esc(day)+'</a>');
   if(print)return '<div><strong>'+esc(year)+'</strong> · '+links.join(' · ')+'</div>';
   return '<details><summary>'+esc(year)+'<span>'+entries.length+' records</span></summary><div>'+links.join('')+'</div></details>'
  });
  return '<section class="date-index'+(print?' register-sources':'')+'"><h3>'+esc(title)+'</h3><p class="sub">'+esc(hint)+'</p>'+years.join('')+'</section>'
 }).join('')
}
// A quiet reading view of the current biography. Section openings are anchored
// to text, so a new account at the top can't shift a picture to a different year.
const lifeReader=(()=>{
 let session=null,scale=1;
 const byRef=key=>key&&art[recordByKey.get(key)];
 const split=p=>(p.bio||'').split(/\n+/).map(s=>s.trim()).filter(Boolean);
 const rootUrl=()=>location.origin+'/';
 const words=parts=>parts.reduce((n,h)=>n+h.text.reduce((m,s)=>m+s.split(/\s+/).length,0),0);
 function contents(p){
  const text=split(p),points=new Map();
  for(const part of p.lifeBook?.parts||[]){
   const n=text.findIndex(line=>line.startsWith(part.start));
   if(n<0||points.has(n)||text.some((line,j)=>j!==n&&line.startsWith(part.start)))continue;
   const pic=byRef(part.key);
   points.set(n,{title:part.title||'',caption:part.caption||'',art:pic?.ids?.includes(p.id)?pic:null,focus:part.focus,ref:part.ref})
  }
  const sections=[];
  for(const [n,t] of text.entries()){
   if(!n||points.has(n))sections.push({...points.get(n),text:[]});
   sections.at(-1).text.push(t)
  }
  if(p.familyHistory?.length)sections.push({title:'Family history',text:p.familyHistory.slice(),ref:'family'});
  if(!points.size&&sections.length){
   const own=(recordIndex.get(p.id)||[]).filter(a=>isPhoto(a)&&!a.context&&!a.inscription&&photoFor(a,p.id)&&!DATA.hideRelated?.[p.id]?.includes(a.key));
   const image=own.find(a=>photos[p.id]?.img===a.img)||own.find(a=>a.feature)||own[0];
   if(image)sections[0].art=image
  }
  const title=points.size?p.lifeBook?.title:'';
  const count=sections.filter(s=>s.art?.img).length;
  return {sections,title,count,time:Math.max(1,Math.round(words(sections)/205))}
 }
 function door(p){
  const {title,count,time}=contents(p);
  const sub=ends([time+' min read',count?count+(count===1?' illustration':' illustrations'):'']);
  return b('readLife:'+p.id,'<span><strong>'+esc(title||'Read the biography')+'</strong><small>'+esc(ends([title?'Read the biography':'Reader view',sub]))+'</small></span>'+icon('chevron-right',17),'book-open','life-door','Read '+p.name+'’s biography')
 }
 function plate(p,section,print){
  const a=section.art;
  if(!a?.img)return '';
  const n=recordByKey.get(a.key),id=section.focus||p.id,reading=a.readings&&subjectView(a,id),face=isPhoto(a)&&photoFor(a,id)&&!a.context&&!a.inscription;
  const action=face?'focusPhoto:'+n+'~'+id:reading?'readHere:'+n+'~'+id:'artifact:'+n;
  const name=section.caption||a.title;
  const call=face?(groupLabel(a,id)?'Open the group photograph':'Find '+first(P[id])):reading?'Read the marked passage':a.indexEntry?'Open the index extract':'Open the record';
  const image='<img data-asset="'+esc(a.img)+'" width="'+a.w+'" height="'+a.h+'" alt="'+esc(a.title)+'">';
  const meta=esc(ends([a.date,a.city]));
  const here=a.ref?recordURL(a,face&&!ownPosition(a,id)||reading?id:'',rootUrl()):'';
  return '<figure class="life-plate">'+(print?(here?'<a href="'+esc(here)+'">'+image+'</a>':image):b(action,image+'<span>'+icon(face||reading?'focus':'images',15)+esc(call)+'</span>','','life-original',call+' · '+a.title))+
   '<figcaption>'+esc(name)+(meta?'<small>'+meta+'</small>':'')+
   (print?'<small>'+(a.url?'<a href="'+esc(a.url)+'">'+esc(a.credit||'Source')+'</a>':esc(a.credit))+'</small>':'')+'</figcaption></figure>'
 }
 function headline(p,bk){
  return '<header class="life-front"><div class="kicker">The Ancestors &nbsp; · &nbsp; Biography</div><h1>'+esc(bk.title||p.name)+'</h1>'+
   (bk.title?'<div class="life-byline">'+esc(p.name)+'</div>':'')+
   '<div class="life-dates">'+esc(ends([life(p),bk.sections.length>1?bk.sections.length+' sections':'',bk.time+' min read']))+'</div>'+
   (p.uncertain||p.dateNote?'<aside>'+esc(ends([p.uncertain?p.note||'This identification is tentative.':'',p.dateNote]))+'</aside>':'')+'</header>'
 }
 function body(p,bk,print=false){
  const chapters=bk.sections.map((s,n)=>{
   const photo=plate(p,s,print);
   return '<section tabindex="-1" data-verse="'+n+'" class="life-part'+(photo?' with-plate':'')+'"><div class="life-write">'+
    (s.title?'<h2>'+esc(s.title)+'</h2>':'')+s.text.map(t=>'<p>'+esc(t)+'</p>').join('')+
    '</div>'+photo+'</section>'
  }).join('');
  return '<article class="life-article">'+headline(p,bk)+chapters+'</article>'
 }
 function index(onlyIllustrated=false,start='',top=0,focusId=''){
  if(session)close();
  modal('Biographies','<div class="life-index">'+field('life-find','Name, place or section title')+
   '<div class="life-choose">'+b('lifeFilter:all','Everyone','','choice')+b('lifeFilter:edited','Illustrated lives','','choice')+'</div>'+
   '<div class="sub" role="status" id="life-total"></div><div id="life-hits"></div></div>');
  const input=$('#life-find'),items=$('#life-hits'),counter=$('#life-total');
  let filter=onlyIllustrated===true?'edited':'all';
  input.value=start;
  function refresh(){
   const q=input.value.trim(),tokens=termsFor(q);
   const matches=q?matching(q):unique([me,...(DATA.prominent||[]),...matching('').map(p=>p.id)]).map(i=>P[i]).filter(Boolean);
   if(tokens.length){
    const included=new Set(matches);
    for(const p of people){
     if(!p.lifeBook||included.has(p))continue;
     const text=cleanWords([publicNames(p),p.lifeBook.title,...p.lifeBook.parts.map(part=>part.title)].join(' '));
     if(tokens.every(token=>text.includes(token)))matches.push(p)
    }
   }
   const list=filter==='all'?matches:matches.filter(p=>p.lifeBook?.parts?.some(s=>s.key)&&contents(p).count);
   counter.textContent=list.length.toLocaleString('en-US')+(list.length===1?' biography':' biographies');
   streamList(items,list,p=>row(p.id,nameDetails(p,ends([life(p),p.lifeBook?.title||p.place])),'readLife'),'<p class="sub">Try a birth surname or a different spelling.</p>',0,36);
   items.scrollTop=0;
   pop.querySelectorAll('.life-choose button').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.act==='lifeFilter:'+filter)))
  }
  for(const btn of pop.querySelectorAll('.life-choose button'))btn.onclick=()=>{filter=btn.dataset.act.split(':')[1];refresh()};
  input.oninput=refresh;input.onkeydown=e=>pickFromResults(input,items,e);refresh();
  input.focus({preventScroll:true});
  items.issueReturn=id=>{const text=input.value,scroll=items.scrollTop,edited=filter==='edited';return ()=>index(edited,text,scroll,id)};
  if(focusId){
   // The directory is virtualized. Restore the cursor by identity, even far down the list.
   requestAnimationFrame(()=>{
    let attempts=0;
    function settle(){
     if(!items.isConnected)return;
     const row=[...items.querySelectorAll('button')].find(el=>el.dataset.act==='readLife:'+focusId);
     if(row){items.scrollTop=top;row.focus({preventScroll:true});return}
     if(top>items.scrollHeight-items.clientHeight&&attempts++<100){items.scrollTop=items.scrollHeight;requestAnimationFrame(settle)}
    }
    settle()
   })
  }
 }
 function position(){
  if(!session)return;
  const {pick,parts,rail}=session;
  const cutoff=panel.getBoundingClientRect().top+rail.offsetHeight+12;
  let n=0;
  while(n+1<parts.length&&parts[n+1].getBoundingClientRect().top<=cutoff)n++;
  if(panel.scrollTop>0&&panel.scrollTop+panel.clientHeight>=panel.scrollHeight-2)n=parts.length-1;
  if(session.target&&Math.abs(session.target.at-panel.scrollTop)<2)n=session.target.n;
  else session.target=null;
  if(pick.selectedIndex!==n)pick.selectedIndex=n;
  const mark=session.mark;
  if(mark){
   const key='l'+session.p.ref+(session.bk.sections[n]?.ref?'~'+session.bk.sections[n].ref:'');
   if(mark.dataset.key!==key){
    mark.dataset.key=key;
    mark.innerHTML=bookmarks.button(key,true);
    mark.setAttribute('aria-label',session.bk.sections[n].title||session.p.name);
   }
  }
  session.prev.disabled=n<=0;
  session.next.disabled=n>=parts.length-1;
  rail.style.setProperty('--place',Math.min(100,100*panel.scrollTop/Math.max(1,panel.scrollHeight-panel.clientHeight))+'%')
 }
 function go(n,focus=false){
  if(!session)return;
  const {rail,parts}=session;
  const target=parts[n];
  if(!target)return;
  const off=target.getBoundingClientRect().top-panel.getBoundingClientRect().top-rail.offsetHeight;
  panel.scrollTo({top:n?panel.scrollTop+off:0,behavior:'instant'});
  session.target={at:panel.scrollTop,n};
  position();
  if(focus)target.focus({preventScroll:true})
 }
 function close(restore=true){
  if(!session)return;
  const {view,prior,top,trigger}=session;
  session=null;view.remove();panel.classList.remove('reading-life');
  panel.removeAttribute('aria-label');panel.onscroll=prior;
  panel.scrollTop=top;
  if(restore&&trigger?.isConnected)trigger.focus({preventScroll:true})
 }
 function open(id,part=''){
  if(!P[id])return;
  const previous=pop.open?archiveNews.remember()||$('#life-hits')?.issueReturn?.(id):null;
  if(pop.open)pop.close();
  if(session)close(false);
  if(current!==id||panel.hidden)profile(id);
  const p=P[id],bk=contents(p),all=bk.sections;
  if(!all.length)return;
  const view=document.createElement('div');
  view.className='life-sheets';
  view.innerHTML='<div class="life-rail">'+
   '<div class="life-tools-top">'+(previous?b('returnLife','Back','chevron-left','choice','Return to the list'):b('exitLife','Profile','chevron-left','choice'))+'<span aria-hidden="true">'+esc(p.name)+'</span><div>'+
   b('sizeLife','Aa','','round','Change reading size')+(p.ref?'<span role="group" class="life-save"></span>':'')+(p.ref?b('linkLife','','share-2','round','Share this biography'):'')+
   b('paperLife','','printer','round','Print this biography or save as PDF')+b('close','','x','round','Close biography and profile')+'</div></div>'+
   '<div class="life-turn"'+(all.length<2?' hidden':'')+'><button type="button" id="previous-part" aria-label="Previous section">'+icon('chevron-left',16)+'</button>'+
   '<select id="life-contents" aria-label="Biography sections">'+all.map((s,n)=>'<option value="'+n+'">'+(n+1)+' · '+esc(s.title||(n?'Family history':'Opening'))+'</option>').join('')+'</select>'+
   '<button type="button" id="next-part" aria-label="Next section">'+icon('chevron-right',16)+'</button></div></div>'+
   body(p,bk)+'<footer class="life-after"><div class="kicker">Continue exploring</div><div>'+(previous?b('exitLife','Profile','user-round','pill'):'')+b('finishLife:storysources','Sources','file-text','pill')+
   (p.chapters?.length?b('finishLife:chapter-0',p.chapters.length+(p.chapters.length===1?' related chapter':' related chapters'),'book-open','pill'):'')+
   b('finishLife:storyyears','Life events','history','pill')+b('lifeIndex','All biographies','users-round','pill')+'</div></footer>';
  const parts=[...view.querySelectorAll('.life-part')],pick=view.querySelector('select'),rail=view.querySelector('.life-rail');
  const prev=view.querySelector('#previous-part'),next=view.querySelector('#next-part');
  const trigger=panel.querySelector('.life-door');
  session={p,bk,view,parts,pick,rail,prev,next,trigger,previous,mark:view.querySelector('.life-save'),prior:panel.onscroll,top:panel.scrollTop};
  panel.onscroll=null;
  view.dataset.size=String(scale);
  panel.classList.add('reading-life');panel.setAttribute('aria-label','Biography of '+p.name);
  panel.append(view);panel.scrollTop=0;
  pick.onchange=()=>go(pick.selectedIndex);
  prev.onclick=()=>go(pick.selectedIndex-1);
  next.onclick=()=>go(pick.selectedIndex+1);
  panel.onscroll=position;
  view.querySelector('.life-tools-top button').focus({preventScroll:true});
  const start=all.findIndex(s=>part&&s.ref===part);
  go(Math.max(0,start));
  if(part&&start<0)notify('This section changed. The biography opens at the beginning.')
 }
 function step(key){
  if(!session)return false;
  if(key==='Escape'){close();return true}
  if(document.activeElement?.tagName==='SELECT')return false;
  if(key==='ArrowLeft'||key==='ArrowRight'){go(session.pick.selectedIndex+(key==='ArrowLeft'?-1:1));return true}
  return false
 }
 function resize(){
  if(!session)return;
  const who=session.parts[session.pick.selectedIndex];
  const offset=who.getBoundingClientRect().top;
  scale=scale===3?1:scale+1;
  session.view.dataset.size=String(scale);
  panel.scrollTop+=who.getBoundingClientRect().top-offset;
  session.target={at:panel.scrollTop,n:session.pick.selectedIndex};
  position()
 }
 async function share(){
  if(!session)return;
  const {bk,p,pick}=session;
  const active=bk.sections[pick.selectedIndex];
  const ref=active.ref&&pick.selectedIndex?'.'+active.ref:'';
  const url=rootUrl()+'#life-'+p.ref+ref;
  try{
   if(navigator.share){await navigator.share({title:'The Ancestors',url});return}
   await navigator.clipboard.writeText(url);
   modal('Link copied','<p>The link opens '+(ref?'this section of ':'')+'the biography after family sign-in. Send the code separately.</p>')
  }catch(e){
   if(e.name!=='AbortError')modal('Share this biography','<p>Share this link with family and send the code separately.</p><input aria-label="Biography link" readonly value="'+esc(url)+'">')
  }
 }
 function print(){
  if(!session)return;
  const {p,bk}=session;
  const url=rootUrl()+'#p-'+p.ref;
  $('#printing').innerHTML='<div class="life-paper">'+body(p,bk,true)+
   '<p class="life-imprint">The Ancestors · Family copy'+(p.ref?' · <a href="'+esc(url)+'">Read the complete profile and sources</a>':'')+'<br>Online records require the family code.</p></div>';
  return output()
 }
 function direct(hash){
  if(hash==='#biographies'||hash==='#illustrated'){index(hash==='#illustrated');return true}
  const match=/^#life-([0-9a-f]{18})(?:\.([a-f0-9]{18}|family))?$/.exec(hash);
  if(!match)return false;
  const id=labelPeople.get(match[1]);
  if(!id)notify('This biography could not be found. Search the directory by name.');
  else open(id,match[2]||'');
  return true
 }
 return {contents,door,step,close,direct,active:()=>!!session,actions:{
  readLife:id=>open(id),lifeIndex:()=>index(),lifeEdited:()=>index(true),exitLife:()=>close(),sizeLife:resize,linkLife:share,paperLife:print,
  returnLife:()=>{const previous=session?.previous;close(false);previous?.()},
  finishLife:target=>{close(false);jump(target);panel.querySelector('#'+target)?.setAttribute('tabindex','-1');panel.querySelector('#'+target)?.focus({preventScroll:true})}
 }}
})();

function profileState(){return {id:current,top:panel.scrollTop,query:$('#lifesearch')?.value,kind:$('#eventkind')?.value,year:$('#lifeyearfilter')?.value,expanded:$('#morekin')?.checked,owner:$('#life-person')?.value,subject:$('#picture-subject')?.value,photoDate:$('#picture-year')?.value}}
function profile(id,push=true,restore=null){
 lifeReader.close(false);
 if(!P[id])return;
 if(current&&current!==id&&push)back.push(profileState());
 current=id;const p=P[id],ref=me,role=kin(ref,id),rel=ref&&ref!==id,regular=chronology(p),all=restore?.expanded?familyChronology(p):regular;
 const album=familyAlbum(p),records=recordIndex.get(id)||[],imageItems=album.own,others=records.filter(x=>!isPhoto(x)||(!isPictured(x,id)&&!x.context));
 const regionAction=a=>a.readings&&subjectView(a,id)?'readHere:'+recordByKey.get(a.key)+'~'+id:'artifact:'+recordByKey.get(a.key);
 const recordButton=a=>b(regionAction(a),'<img loading="lazy" data-asset="'+a.img+'" alt=""><span>'+esc(a.title)+'<small>'+esc(ends([a.date,a.city]))+'</small></span>'+icon(a.readings&&subjectView(a,id)?'focus':'chevron-right',16),'','row inset-record');
 const shot=a=>a.external?openPhotoLink(a):b('album:'+recordByKey.get(a.key),'<img '+(a.alignLeft?'class="left-photo" ':'')+'loading="lazy" data-asset="'+a.img+'" alt="'+esc(a.title)+'"><span>'+esc((a.context?(a.contextLabel||'Group')+' · ':a.tagNote||a.possibleFaces?.length?'Possible · ':'')+(a.date||(a.context?'Undated':'Portrait')))+'</span>','','photo-tile',a.title);
 const portrait=portraitFor(id);
 const pimages=portrait?records.find(a=>a.img===portrait.img&&isPictured(a,id)):null;
 const action=portrait?.memory?'readMemo:'+portrait.memory+'~'+id:pimages?'focusPhoto:'+recordByKey.get(pimages.key)+'~'+(portrait.view||id):'';
 const face=portraitPicker.header(p,action?b(action,avatar(p,'big'),'','profile-picture','Open portrait'):avatar(p,'big'));
 let html='<section id="storyhead" class="center">'+face+'<h2>'+esc(p.name)+'</h2>'+flag(p)+'<div class="summary sub">'+esc(ends([p.born?'Born '+displayDate(p.born):'',p.place,p.died?'Died '+displayDate(p.died):''])||(!p.alias&&!p.maiden?searchHint(p):''))+(p.alias?'<br>'+esc(p.alias):p.maiden?'<br>Birth surname · '+esc(p.maiden):'')+(p.hometown?'<br>Hometown · '+esc(p.hometown):'')+'</div>'+
 (rel?'<div class="kinship">'+(role==='Family of the same generation'?'Same generation as ':esc(role.charAt(0).toUpperCase()+role.slice(1))+' of ')+esc(P[ref].name)+'</div>':'<div class="sub">'+(me?'Your viewpoint':'Guest view')+'</div>')+
 '<div class="actions">'+b('center:'+id,'Center tree','focus','pill solid')+b('allAt:'+id,'Find in Everyone','network','pill')+(rel?b('route:'+id,'Connection','route','pill'):b('compare:'+id,'Compare','route','pill'))+'</div></section>';
 const controls=[['storybio','Biography'],['storyyears',(regular.length&&regular.every(e=>e.echo)?'Timeline':'Life events')+'<span class="tab-count"> '+regular.length+'</span>'],...(album.all.length||notebook.hasPhoto(p)?[['storypics','Album'+(imageItems.length?'<span class="tab-count"> '+imageItems.length+'</span>':'')]]:[]),['storyfamily','Family'],['storysources','Sources']];
 html+='<nav class="quick-links" aria-label="Profile sections">'+controls.map(([key,title])=>b('jump:'+key,title)).join('')+'</nav>';
 html+=evidence.profileLink(p);
 if(p.dateNote)html+='<div class="ev-note sub">'+esc(p.dateNote)+'</div>';
 if(p.uncertain)html+='<div class="ev-note sub">'+esc(p.note||'This possible identification is still being checked.')+'</div>';
 const chapters=p.chapters||[];
 const index=chapters.length>=3?'<div class="chapter-index"><select id="choose-chapter" aria-label="Jump to a biography chapter"><option value="">'+chapters.length+(p.familyChapters?' family stories':' chapters')+'</option>'+chapters.map((c,n)=>'<option value="chapter-'+n+'">'+(n+1)+'. '+esc(c.title)+'</option>').join('')+'</select></div>':'';
 const paragraphs=esc(p.bio).split(/\n+/).filter(Boolean),personal=notebook.prominent(p);
 html+='<section class="bio" id="storybio"><div class="chapter-top"><h3>'+(personal?esc(first(p))+'’s story':'Biography')+'</h3>'+(personal?'':index)+'</div>'+lifeReader.door(p)+'<div class="content story-intro"><p>'+paragraphs.slice(0,p.introParagraphs||1).join('</p><p>')+'</p></div>';
 html+=storyShelf.recent(id);
 if(personal)html+=notebook.section(p)+'<div class="chapter-top family-begin"><h3>Family history</h3>'+index+'</div>';
 if(paragraphs.length>(p.introParagraphs||1)||chapters.length||p.familyHistory?.length){
  html+=b('jump:storycontinuation',(p.familyChapters?'Read family stories ':'Continue reading ')+icon('chevron-down',15),'','choice story-continue')
 }
 html+=storyShelf.fromProfile(id);
 if(p.townViews?.length){
  html+='<div class="town-lead"><span class="kicker">Hometown · '+esc(p.hometown)+'</span><div class="town-images">'+p.townViews.map(k=>{
   const i=recordByKey.get(k),a=art[i];
   return b('artifact:'+i,'<img data-asset="'+a.img+'" alt=""><span>'+esc(a.title)+'</span>','','town-card','View '+a.title)
  }).join('')+'</div></div>'
 }
 html+='</section><aside class="profile-highlights" aria-label="Photographs and connections">';
 const maybes=records.filter(a=>isPhoto(a)&&isPictured(a,id)&&unsurePosition(a,id));
 const previousShots=album.subjects.find(row=>row.id==='@profile')?.images||[];
 if(imageItems.length||maybes.length||previousShots.length){
  const featured=(a,c)=>(c.feature||0)-(a.feature||0);
  const firstShots=[...imageItems.slice().sort(featured),...maybes.sort(featured),...previousShots];
  const heading=imageItems.length?imageItems.length+' '+(imageItems.length===1?'photo':'photos')+' of '+first(p)+(maybes.length?' · '+maybes.length+' possible':''):maybes.length?'Possible matches':'Related photographs';
  html+='<div class="snapstrip"><div class="kicker">'+icon('images',15)+esc(heading)+'</div>'+b('jump:storypics','Family album '+icon('chevron-right',15),'','choice')+'</div><div class="snapshots">'+firstShots.map(a=>{
   if(!isPictured(a,id))return shot(a);
   const frame=portraitCrop(a,id,1.62),tentative=unsurePosition(a,id);
   return b('focusPhoto:'+recordByKey.get(a.key)+'~'+id,portraitWindow({img:a.img,frame},'class="snap-thumb" aria-hidden="true"')+'<span>'+esc(tentative?'Possible':year(a.date)||'Undated')+'</span>','','photo-tile'+(tentative?' possible-thumb':''),(tentative?'Possible · ':'')+a.title)
  }).join('')+'</div>'
 }
 if(!imageItems.length&&!maybes.length&&!previousShots.length)html+=familyPreview(p,album);
 html+=familyView.peek(p)+familyPaths(p)+familyReader.entry(id)+schoolDays.entry(id)+recordingEntry(id)+(personal?'':notebook.section(p));
 html+='</aside><section class="bio" aria-label="'+(p.familyChapters?'Family stories':'Life story')+'"><div id="storycontinuation" class="content">'+paragraphs.slice(p.introParagraphs||1).map(s=>'<p>'+s+'</p>').join('')+'</div>';
 if(p.familyChapters&&chapters.length)html+='<h3 class="family-stories">Family stories</h3>';
 for(const [n,section] of chapters.entries()){
  html+='<h4 id="chapter-'+n+'">'+esc(section.title)+'</h4><div class="content">'+section.text.split(/\n+/).filter(Boolean).map(s=>'<p>'+esc(s)+'</p>').join('')+'</div>';
  if(section.src)html+=listenGuideButton(section.src);
  if(section.key&&recordByKey.has(section.key))html+=recordButton(art[recordByKey.get(section.key)])
  else if(section.src&&/^https?:\/\//.test(section.src))html+=link((p.sources||[]).find(s=>s[1]===section.src)?.[0]||'Read the source',section.src)
 }
 if(p.familyHistory?.length)html+='<h4>Family history</h4><div class="content">'+p.familyHistory.map(s=>'<p>'+esc(s)+'</p>').join('')+'</div>';
 html+='</section>'+lifeSection(p,all,restore?.expanded);
 html+=familyPictures(p,album,shot);
 html+='<section id="storyfamily" class="profile-block"><div class="section-title"><h3>Family</h3>'+b('compare:'+id,'Compare people','route','choice')+'</div>'+pairShortcut(p);
 const near=nearFamily(p);
 for(let [t,g] of groupsFor(p,true))if(g.length)html+='<h4>'+esc(t)+'</h4>'+g.map(i=>{
  const role=near.get(i)?.rel||'';
  let bridge='';
  if(t==='First cousins'||t==='Nieces and nephews'){
   const side=P[i].parents.filter(j=>j&&(t==='First cousins'?p.parents.some(k=>k&&P[k].sibs.includes(j)):p.sibs.includes(j)));
   if(side.length)bridge='Child of '+side.map(j=>P[j].name).join(' and ')
  }
  return row(i,ends([unresolvedLink(id,i)?(p.parents.includes(i)?'Possible parent':'Possible child'):'',t==='Siblings'&&half(id,i)?'Half-sibling':t==='First cousins'&&role==='half first cousin'?'Half first cousin':'',bridge,life(P[i]),P[i].place]))
 }).join('');
 html+='</section><section id="storysources" class="profile-block">';
 if(p.note&&!p.uncertain)html+='<h3>Notes on the records</h3><p class="sub ev-note">'+esc(p.note)+'</p>';
 if(others.length)html+='<h3>In the archive</h3>'+others.map(recordButton).join('');
 html+=dateIndex(p);
 html+='<h3 class="source-title">Sources</h3>'+(p.family?'<p class="sub">Family recollections</p>':'')+p.sources.map(([l,u])=>u?link(l,u):'<p class="sub">'+esc(l)+'</p>').join('')+(portrait?.origin?link('Portrait credit',portrait.origin):portrait?.memory?'<p class="sub">Portrait from a memory on this device</p>':'')+
 '<p class="sub summary">Family events come from linked relatives’ profiles. Select a name in the timeline to review that person’s sources.</p>'+b('view:'+id,'Explore as '+esc(first(p)),'user-round','pill summary')+'</section>';
 openPanel(html);notebook.showImages(panel);bindYears(p,all,restore);bindAlbum(p,album,shot,restore?.subject,restore?.photoDate);
 const paired=$('#shared-relative');
 if(paired)paired.onchange=()=>{
  const other=paired.value;paired.value='';
  if(other&&P[other])together(id,other,{mode:'shared'})
 };
 const pick=$('#choose-chapter');
 if(pick)pick.onchange=()=>{if(pick.value){jump(pick.value);pick.selectedIndex=0}};
 const sections=controls.map(([key])=>document.getElementById(key)),tabs=[...panel.querySelectorAll('.quick-links button')];
 let prev=-1;
 panel.onscroll=()=>{
  let n=0;for(let i=0;i<sections.length;i++)if(sections[i].getBoundingClientRect().top<135)n=i;
  if(panel.scrollHeight-panel.scrollTop-panel.clientHeight<3)n=tabs.length-1;
  if(n===prev)return;prev=n;
  tabs.forEach((btn,j)=>btn.classList.toggle('current',j===n));
  const bar=panel.querySelector('.quick-links');
  if(bar&&tabs[n])bar.scrollLeft=Math.max(0,tabs[n].offsetLeft-bar.clientWidth/2+tabs[n].offsetWidth/2)
 };
 panel.onscroll();
 if(restore)panel.scrollTop=restore.top
}
function compare(id){
 modal('Compare two people','<p class="sub summary">Choose someone to compare timelines with '+esc(P[id].name)+' and see how they’re related.</p>'+field('pair-name','Find another person')+'<div id="hits"></div>');
 const input=$('#pair-name');
 function update(){streamList($('#hits'),matching(input.value).filter(x=>x.id!==id),x=>row(x.id,nameDetails(x,ends([life(x),x.place])),'compareTo'),'<p class="sub">No matching person</p>')}
 input.oninput=update;input.onkeydown=e=>{if(e.key==='Enter')$('#hits button')?.click()};update();input.focus()
}
function connection(id,from=me){
 if(!P[from])return compare(id);
 const ids=route(from,id),word=kin(from,id);
 modal('Family connection','<p class="summary">'+esc(P[id].name)+' · '+esc(word)+' of '+esc(P[from].name)+'</p><button type="button" class="pill solid pair-open" id="pair-open">'+icon('history',17)+'Compare timelines</button>'+ids.map((i,n)=> (n?'<div class="sub" style="margin-left:28px;border-left:1px solid var(--hair);padding:5px 14px">'+(possibleStep(ids[n-1],i)?'Possible ':'')+(P[ids[n-1]].parents.includes(i)?'Parent':P[ids[n-1]].children.includes(i)?'Child':P[ids[n-1]].sibs.includes(i)?half(ids[n-1],i)?'Half-sibling':'Sibling':esc(P[ids[n-1]].otherKin?.[i]||partnerRole(ids[n-1],i)))+'</div>':'')+row(i)).join('')+(current?b('compare:'+current,'Compare another person','route','pill summary'):''))
 const open=$('#pair-open');open.hidden=id===from;open.onclick=()=>together(from,id);
 if(id!==from&&sharedRecords(from).has(id)){
  const show=document.createElement('button');
  show.type='button';show.className='pill pair-open compare-shared';show.innerHTML=icon('images',16)+'Shared items';
  open.after(show);show.onclick=()=>together(from,id,{mode:'shared'})
 }
}
// Only confirmed sitters count toward a shared photograph. A relative may
// be linked to someone else's picture in the collection for family context.
function sharedRecords(id){
 const results=new Map();
 const entry=i=>{
  if(!results.has(i))results.set(i,{pictures:[],documents:[],books:[]});
  return results.get(i)
 };
 art.forEach((a,n)=>{
  const picture=isPhoto(a);
  if(picture&&(!photoFor(a,id)||a.context||a.inscription))return;
  if(!picture&&!a.ids.includes(id))return;
  const group=picture?subjectIds(a).filter(i=>photoFor(a,i)):unique(a.ids);
  for(const i of group)if(P[i]&&i!==id)entry(i)[picture?'pictures':'documents'].push(n)
 });
 for(const {q,ids} of storyShelf.volumeList(id)){
  for(const i of ids)if(i!==id)entry(i).books.push(q)
 }
 return results
}
function sharedLabel(a){
 return ends([a.pictures.length&&a.pictures.length+(a.pictures.length===1?' photo':' photos'),
  a.documents.length&&a.documents.length+(a.documents.length===1?' record':' records'),
  a.books.length&&a.books.length+(a.books.length===1?' book':' books')])
}
function pairShortcut(p){
 const list=[...sharedRecords(p.id)].sort(([a],[b])=>P[a].name.localeCompare(P[b].name));
 if(!list.length)return '';
 const options=list.map(([id,x],n)=>{
  const same=list[n-1]?.[0]&&P[list[n-1][0]].name===P[id].name||list[n+1]?.[0]&&P[list[n+1][0]].name===P[id].name;
  return '<option value="'+esc(id)+'">'+esc(ends([P[id].name,same?life(P[id]):'',sharedLabel(x)]))+'</option>'
 });
 return '<label class="pair-pick"><span>'+icon('images',17)+' Shared with '+esc(first(p))+'</span><select id="shared-relative"><option value="">Choose a relative</option>'+options.join('')+'</select></label>'
}
function sharedCollection(from,id){
 const row=sharedRecords(from).get(id)||{pictures:[],documents:[],books:[]};
 const sections=[['pictures','Photos together'],['documents','Records linked to both'],['books','Books featuring both']];
 const out=[];
 const byTime=(a,b)=>(asYear(art[a].date)?sortDate(art[a].date):1e12)-(asYear(art[b].date)?sortDate(art[b].date):1e12);
 const details=a=>ends([a.title,a.date,a.city,a.text,a.credit,...a.ids.map(i=>P[i]?.name)]);
 for(const [type,title] of sections){
  const cards=type==='books'?row.books.map(q=>{
   const chapter=storyShelf.bothPages(q,from,id);
   return {q,chapter,text:ends([q.title,q.sub,...chapter.map(c=>c.title)])}
  }):row[type].sort(byTime).map(n=>({n,a:art[n],text:details(art[n])}));
  if(cards.length)out.push({title,type,cards,value:String(sections.findIndex(s=>s[0]===type)+1)})
 }
 function choices(){
  return '<option value="">All items</option>'+out.map(({value,type,cards})=>'<option value="'+value+'">'+({pictures:'Photos',documents:'Records',books:'Books'})[type]+' ('+cards.length+')</option>').join('')
 }
 function book({q,chapter}){
  const links=chapter.map(c=>'<button type="button" data-book="'+esc(c.key)+'" class="same-part">'+
   icon('book-open',15)+'<span>'+esc(c.title)+'</span>'+icon('chevron-right',15)+'</button>').join('');
  return '<article class="same-book"><button type="button" data-book="'+esc(q.ref)+'"><span><strong>'+esc(q.title)+'</strong><small>'+esc(q.sub)+'</small></span>'+icon('chevron-right',17)+'</button>'+links+'</article>'
 }
 function documentCard({a,n}){
  const targets=[from,id].map((i,k)=>{
   const key=subjectView(a,i)?.key||printViews(a).find(v=>v.id===i)?.key;
   if(!key)return '';
   const name=first(P[from])===first(P[id])?P[i].name:first(P[i]);
   return '<button type="button" class="same-person p'+k+'" data-doc="'+n+'" data-find="'+esc(key)+'" aria-label="'+esc('Find '+P[i].name+' in '+a.title)+'">'+icon('focus',15)+esc(name)+'</button>'
  }).join('');
  return '<article class="same-record"><button type="button" class="same-open" data-doc="'+n+'"><img loading="lazy" data-asset="'+esc(a.img)+'" alt=""><span><small>'+esc(ends([a.date,a.city]))+'</small><strong>'+esc(a.title)+'</strong></span></button>'+(targets?'<div>'+targets+'</div>':'')+'</article>'
 }
 function render(q,filter){
  const words=termsFor(q);let text='';const files=[];let total=0;
  for(const {cards,title,type,value} of out){
   if(filter&&value!==filter)continue;
   const items=cards.filter(x=>!words.length||wordMatch(cleanWords(x.text),words));
   if(!items.length)continue;
   for(const x of items)if(x.a)files.push(x.n);
   total+=items.length;
   text+='<section class="same-section"><h3>'+esc(title)+' <span>'+items.length+'</span></h3><div class="same-'+(type==='books'?'shelf':'grid')+'">'+
    items.map(type==='books'?book:documentCard).join('')+'</div></section>'
  }
  return {text:text||'<p class="empty-pair">'+(out.length?'No shared items match these filters.':'These two have no confirmed photographs, linked records or books in common yet. Compare their timelines by year or select Connection to trace their relationship.')+'</p>',files,total}
 }
 return {render,choices,available:out.length,label:sharedLabel(row),tip:
   row.pictures.length?'Tap a name to zoom in. Only photos with both people identified are included.':
   row.documents.length?'These records are linked to both people. Tap a name to find a marked entry.':
   row.books.length?'Open a book or go straight to a chapter featuring both people.':''}
}

// Compare real events in two lives. A date counts as shared only when both
// records name the full day and neither one uses an inferred date.
function exactDay(e){
 if(!e.y || e.inferred || !/^(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}$/.test(e.when||''))return '';
 return String(sortDate(e.when))
}
function together(from,id,state={}){
 const pair=[P[from],P[id]];
 if(!pair.every(Boolean)||from===id)return;
 const lists=pair.map(p=>chronology(p));
 const days=lists.map(list=>new Set(list.map(exactDay).filter(Boolean)));
 const shared=new Set([...days[0]].filter(k=>days[1].has(k)));
 const ages=pair.map(p=>asYear(p.born));
 const allowAge=ages.every(Boolean);
 const avatarLink=(p,k)=>b('person:'+p.id,avatar(p)+'<span>'+esc(p.name)+'<small>'+esc(ends([life(p),tentative(p)?'Possible match':'']))+'</small></span>','','pair-who p'+k,'Read about '+p.name);
 const backBtn='<button id="pair-route" type="button">'+icon('chevron-left',16)+'Connection</button>';
 const views='<div class="pair-views" role="group" aria-label="Compare timelines or browse shared items">'+[['year','By year'],...(allowAge?[['age','By age']]:[]),['day','Same day'],['shared','Shared']].map(([k,t])=>'<button type="button" data-view="'+k+'" aria-pressed="false">'+t+'</button>').join('')+'</div>';
 modal('Two lives','<div class="pair-main"><section class="pair-head">'+
 '<div class="pair-both">'+pair.map(avatarLink).join('')+'</div>'+
 '<div class="pair-modes">'+views+backBtn+'</div>'+
 '<div class="pair-controls">'+field('paired-search','Search both')+'<select id="pair-period" aria-label="Select a period"></select></div>'+
 '<div class="pair-status"><span id="pair-count" role="status"></span><button type="button" id="resetpair">Clear filters</button></div></section>'+
 '<div class="sub" id="pair-help"></div><div id="pair-result"></div></div>');
 pop.className='two-lives';
 let mode=state.mode==='day'||state.mode==='shared'||(state.mode==='age'&&allowAge)?state.mode:'year',blocks,records=[],collection;
 if(pair.every(p=>p.ref)){
  const share=document.createElement('button');
  share.type='button';share.className='pair-share';
  share.innerHTML=icon('share-2',16)+'Share';share.setAttribute('aria-label','Share this comparison');
  const bar=pop.querySelector('.bar');
  bar.insertBefore(share,bar.lastElementChild);
  const note=document.createElement('div');
  note.className='pair-message';note.hidden=true;note.setAttribute('role','status');
  $('.pair-head').appendChild(note);
  let dismiss;
  share.onclick=async()=>{
   const url=location.origin+'/#t-'+pair.map(p=>p.ref).join('.')+'.'+mode+(period.value?'.'+period.value:'');
   if(navigator.share){
    try{await navigator.share({title:'The Ancestors',url});return}
    catch(e){if(e.name==='AbortError')return}
   }
   if(!bar.isConnected)return;
   clearTimeout(dismiss);note.hidden=false;
   try{
    await navigator.clipboard.writeText(url);
    note.textContent='Link copied. Relatives will need the family code.'+(input.value.trim()?' Search words stay private.':'');
    dismiss=setTimeout(()=>note.hidden=true,5500)
   }catch{
    note.innerHTML='Copy this link. Send the family code separately.<input aria-label="Comparison link" readonly value="'+esc(url)+'">';
    note.querySelector('input').select()
   }
  }
 }
 const period=$('#pair-period'),input=$('#paired-search'),results=$('#pair-result');
 const self=$('.pair-main'),scroll=self.parentElement,reset=$('#resetpair');
 $('#pair-route').onclick=()=>connection(id,from);
 input.value=state.q||'';
 function key(e,k){
  if(mode==='day')return shared.has(exactDay(e))?+exactDay(e):null;
  if(mode==='age'){
   const age=e.y-ages[k];
   if(!e.y||age<0||e.period)return null;
   return age
  }
  return e.y||0
 }
 const heading=(n,rows)=>{
  if(mode==='day')return displayDate(rows[0][0].when);
  if(mode==='age')return n?'Age '+n:'Birth year';
  return n||'Undated'
 };
 function index(initial){
  input.placeholder=mode==='shared'?'Find an item':'Search both';
  period.setAttribute('aria-label',mode==='shared'?'Type of shared item':'Select a period');
  if(mode==='shared'){
   collection=sharedCollection(from,id);
   period.innerHTML=collection.choices();period.disabled=!collection.available;
   if(initial!=null)period.value=String(initial);
   if(period.selectedIndex<0)period.selectedIndex=0;
   for(const el of self.querySelectorAll('[data-view]'))el.setAttribute('aria-pressed',String(el.dataset.view===mode));
   $('#pair-help').textContent=collection.tip;
   draw();return
  }
  const by=new Map();
  lists.forEach((list,k)=>list.forEach(e=>{
   const group=key(e,k);
   if(group==null)return;
   if(!by.has(group))by.set(group,[[],[]]);
   by.get(group)[k].push(e);
  }));
  blocks=[...by.entries()].sort(([x],[y])=>mode==='year'?(x||1e6)-(y||1e6):x-y);
  period.innerHTML='<option value="">'+({year:'All years',day:'All shared dates',age:'All ages'})[mode]+'</option>'+blocks.map(([n,rows])=>'<option value="'+n+'">'+esc(heading(n,rows))+'</option>').join('');
  period.disabled=!blocks.length;
  if(initial!=null)period.value=String(initial);
  if(period.selectedIndex<0)period.selectedIndex=0;
  for(const el of self.querySelectorAll('[data-view]'))el.setAttribute('aria-pressed',String(el.dataset.view===mode));
  $('#pair-help').textContent=mode==='age'?'Ages show the year each person turned that age. Birth years may be approximate.':mode==='day'?'Both timelines have an entry on each of these dates. A shared date doesn’t mean they were together.':'';
  draw()
 }
 function rowHtml(e,k){
  const g=e.game,item=e.key?recordByKey.get(e.key):undefined;
  const date=(e.inferred?'Around ':'')+displayDate(e.when||'');
  let meta=ends([mode==='day'?'':date,g?g.sport||'Basketball':e.kind,e.loc||g?.venue]);
  let extra=g?ends([g.result,g.points!=null?g.points+' pts':'',g.detail,g.role]):'';
  let actions='';
  if(item!=null){
   records.push(item);
   actions='<button type="button" class="pair-record" data-doc="'+item+'">'+icon(isPhoto(art[item])?'images':'file-text',14)+esc(art[item].title)+'</button>'
  }else if(e.src||g?.src)actions=link('View source',e.src||g.src);
  return '<article class="pair-event p'+k+'"><div class="pair-person">'+esc(pair[k].name)+'</div>'+
    '<div class="sub">'+esc(meta)+'</div><strong>'+esc(e.title)+'</strong>'+
    (e.text&&e.kind!=='Games'?'<p>'+esc(e.text)+'</p>':'')+
    (g?'<div class="pair-score">'+(e.kind!=='Games'?esc(g.team+' vs. '+g.opponent)+' · ':'')+esc(extra)+'</div>':'')+actions+'</article>'
 }
 function draw(){
  const q=input.value.trim(),filter=period.value;
  if(mode==='shared'){
   const {text,files,total}=collection.render(q,filter);
   records=files;results.innerHTML=text;
   $('#pair-count').textContent=filter||q?total+(total===1?' item':' items'):(collection.label||'0 items');
   reset.hidden=!q&&!filter;scroll.scrollTop=0;return
  }
  records=[];let n=0,ret='',periods=0;
  for(const [group,rows] of blocks){
   if(filter!==''&&+filter!==group)continue;
   let cards=rows.map((list,k)=>list.filter(e=>!q||matchEvents(e,q)||match(pair[k].name,q)));
   if(!cards[0].length&&!cards[1].length)continue;
   // Keep the other side visible when searching for an event on a shared day.
   if(mode==='day')cards=rows;
   n+=cards[0].length+cards[1].length;periods++;
   ret+='<section class="pair-period"><h3>'+esc(heading(group,rows))+'</h3><div class="pair-rows">'+cards.map((list,k)=>'<div class="pair-column p'+k+'" aria-label="'+esc(pair[k].name)+'">'+(list.length?list.map(e=>rowHtml(e,k)).join(''):'<p class="empty-side sub">No matching entries</p>')+'</div>').join('')+'</div></section>'
  }
  const label=mode==='day'?(periods===1?'1 shared date':periods+' shared dates'):(mode==='age'?periods+(periods===1?' age':' ages'):periods+(periods===1?' year':' years'));
  $('#pair-count').textContent=ends([yearCount(n),label]);
  reset.hidden=!q&&!filter&&mode==='year';
  results.innerHTML=ret||'<p class="empty-pair">'+(mode==='day'&&!shared.size?'There are no exact dates shared by these two timelines. Try comparing their years.':'No entries match these filters.')+'</p>';
  scroll.scrollTop=0;
  records=[...new Set(records)];
 }
 self.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>{mode=btn.dataset.view;index()});
 period.onchange=draw;input.oninput=draw;
 reset.onclick=()=>{input.value='';if(mode!=='shared')mode='year';index();input.focus({preventScroll:true})};
 results.onclick=ev=>{
  const el=ev.target.closest('[data-doc],[data-book]');if(!el)return;
  const before={mode,q:input.value,period:period.value,y:scroll.scrollTop,doc:+el.dataset.doc,anchor:current,book:el.dataset.book,find:el.dataset.find};
  if(before.book){
   storyShelf.open(before.book,{pair:{from,id,before},profile:current?profileState():null});return
  }
  artifact(before.doc,records);
  if(before.find)findFace(before.find,true);
  pop.addEventListener('close',()=>{
   if(!pop.open&&pop.className==='viewer'&&before.anchor===current)together(from,id,before)
  },{once:true})
 };
 index(state.period);
 if(state.y!=null){
  const prior=[...results.querySelectorAll('[data-book],[data-doc]')].find(el=>state.book?el.dataset.book===state.book:+el.dataset.doc===state.doc&&el.dataset.find===state.find);
  prior?.focus({preventScroll:true});
  scroll.scrollTop=state.y
 }else $('#pair-route').focus({preventScroll:true})
}

// Each position is relative to the original photograph and is independent of the viewing angle.
const photoOriginals=new WeakMap(),labelPeople=new Map(people.map(p=>[p.ref||p.id,p.id])),publishedPortraits={...photos};
let privateTags=DATA.personalLabels||{},tagDraft=null,writingLabels=false;
const photoRef=a=>a.ref||a.key,memberRef=id=>P[id].ref||id;
function labelChanges(a){return privateTags[photoRef(a)]||{}}
function ownPosition(a,id){return !!labelChanges(a)[memberRef(id)]}
function unsurePosition(a,id){
 return !ownPosition(a,id)&&!!(a.tagNote||a.possibleFaces?.includes(id)||a.title.startsWith('Possible ')||P[id]?.uncertain)
}
function groupLabel(a,id){
 return a?.groupLabels?.[id]&&!ownPosition(a,id)?a.groupLabels[id]:''
}
function canCrop(a,id){return photoFor(a,id)&&!groupLabel(a,id)}
function isPictured(a,id){return !!a.faces?.[id]&&!a.inscription}
function photoFor(a,id){return isPictured(a,id)&&!unsurePosition(a,id)}
function subjectIds(a){return Object.keys(a.faces||{}).filter(id=>P[id]).sort((i,j)=>(a.faces[i][0]+a.faces[i][2]/2)-(a.faces[j][0]+a.faces[j][2]/2))}
function portraitCrop(a,id,margin=1.42){
 if(groupLabel(a,id)){
  const size=Math.max(a.w,a.h);
  return [(a.w-size)/2,(a.h-size)/2,size,a.w,a.h]
 }
 const [x,y,w,h]=a.faces[id],W=a.w,H=a.h,side=Math.max(1,Math.min(Math.min(W,H)*1.22,Math.max(w*W,h*H)*margin));
 const start=(v,m)=>side>m?(m-side)/2:Math.max(0,Math.min(m-side,v*m-side/2));
 return [start(x+w/2,W),start(y+h/2,H),side,W,H]
}
function updatePortrait(id,rows){
 const original=publishedPortraits[id],cover=original&&rows.find(x=>x.img===original.img);
 if(original&&(!cover||canCrop(cover,id)&&!ownPosition(cover,id))){photos[id]=original;return}
 const record=cover&&canCrop(cover,id)?cover:rows.filter(x=>isPhoto(x)&&canCrop(x,id)).sort((a,b)=>(b.feature||0)-(a.feature||0)||b.h-a.h)[0];
 if(record)photos[id]={img:record.img,origin:record.url,frame:portraitCrop(record,id)};
 else delete photos[id]
}
function applyTags(a){
 if(!photoOriginals.has(a))photoOriginals.set(a,{ids:a.ids.slice(),faces:{...a.faces},context:a.context});
 const original=photoOriginals.get(a),before=new Set(a.ids);
 const next={...original.faces},links=new Set(original.ids);
 for(const [ref,box] of Object.entries(labelChanges(a))){
  const id=labelPeople.get(ref);if(!id)continue;
  if(box===null){delete next[id];continue}
  if(!Array.isArray(box)||box.length!==4||box.some(v=>!Number.isFinite(v)||v<0||v>1)||box[2]===0||box[3]===0||box[0]+box[2]>1.00001||box[1]+box[3]>1.00001)continue;
  next[id]=box;links.add(id)
 }
 itemKeywords.delete(a);a.faces=next;a.ids=[...links];a.context=!!a.inscription||!Object.keys(next).length;
 for(const i of new Set([...before,...links])){
  const rows=recordIndex.get(i);if(!rows)continue;
  if(links.has(i)&&!rows.includes(a))rows.push(a);
  else if(!links.has(i)&&rows.includes(a))rows.splice(rows.indexOf(a),1)
  updatePortrait(i,rows)
 }
 albumsByPerson.clear()
}
for(const a of art)if(isPhoto(a)&&!a.inscription&&privateTags[photoRef(a)])applyTags(a);

// Artwork can use two different photographs of the same relative. Count that
// person once in the album. Give each appearance its own target in the viewer.
function subjectViews(a,id){
 const box=a?.faces?.[id];
 if(!box)return [];
 const caption=groupLabel(a,id);
 if(caption)return [{key:id,id,label:caption,box}];
 if(ownPosition(a,id)||!a.otherViews?.[id]?.length)return [{key:id,id,label:'',box}];
 return [{key:id,id,label:a.mainView?.[id]||'First picture',box},
  ...a.otherViews[id].map((entry,n)=>({...entry,id,key:id+'~'+(n+1)}))]
}
// A name on a register, a column of figures or a district on a historical
// map can be highlighted without counting as a portrait of that person.
function readingViews(a){
 const seen=new Map();
 return (a?.readings||[]).map(({id,box,label,group=[]})=>{
  const n=seen.get(id)||0;
  seen.set(id,n+1);
  return {key:id+(n?'~'+n:''),id,label,box,group,reading:true,map:a.type==='Maps'}
 })
}
function zoomArea(view){
 if(!view.reading)return portraitArea(view.box);
 const [x,y,w,h]=view.box;
 if(view.map){
  const scale=2.7;
  return [x-w*(scale-1)/2,y-h*(scale-1)/2,w*scale,h*scale]
 }
 const dx=Math.min(w*.12,.043),dy=Math.min(.06,Math.max(h*.14,w*.18));
 const left=Math.max(x-dx,0),top=Math.max(y-dy,0);
 return [left,top,Math.min(1,x+w+dx)-left,Math.min(1,y+h+dy)-top]
}
// These boxes point at a name printed in a caption, never a face.
function printViews(a){
 return (a?.printedNames||[]).map(({id,box,label},i)=>({id,box,label,key:id+'~print'+(i+1),reading:true,printed:true}))
}
function printChips(a){
 return printViews(a).map(({id,key,label})=>'<button type="button" aria-pressed="false" data-act="findFace:'+esc(key)+'" aria-label="'+esc((a.textRegions?'Read on the page for ':'Find the printed name of ')+P[id].name+' · '+label)+'">'+icon('book-open',15)+esc(label)+'</button>').join('')
}
function printControls(a){
 if(!a.printedNames&&!a.nameOnPage)return '';
 if(a.nameOnPage){
  const [key,id,target]=a.nameOnPage;
  return b('printedPage:'+recordByKey.get(key)+'~'+id+(target?'~'+target:''),'Read '+esc(first(P[id]))+(a.nameOnPage[3]==='caption'?'’s name in the caption':'’s name on the full page'),'book-open','action-print')
 }
 return '<div class="sitter printed"><div class="kicker">'+(a.textRegions?'Read on the page':'Find the printed name')+'</div><div class="people-in-photo">'+printChips(a)+'</div></div>'
}
function openPrintedPage(arg){
 const [n,id,suffix]=arg.split('~'),a=art[recordNumber];
 if(!a.nameOnPage||art[n]?.key!==a.nameOnPage[0]||id!==a.nameOnPage[1])return;
 const key=suffix?id+'~'+suffix:id;
 companions.follow(+n);
 if(recordNumber===+n&&selectedView(art[recordNumber])?.key!==key)findFace(key,true)
}
// Curated links between two documents or between a roster and its group photograph.
// Keep each direction anchored to the exact person and row, even when
// several names belong to a single portrait or appear twice on a roster.
function pagePairLinks(a){
 if(!a.pairedNames?.length)return '';
 const match=a.pairedNames.map(([k,,key])=>subjectView(art[recordByKey.get(k)],key));
 const head=match.every(v=>v?.reading)?(a.readings?'Find the same person in another record':'Read the printed name'):
  match.every(v=>v&&!v.reading)?'Find the matching photograph':'Follow a name';
 const buttons=a.pairedNames.map(([dest,id,key,detail],j)=>{
  const other=art[recordByKey.get(dest)],subject=other&&subjectView(other,key);
  if(!other||!subject||subject.id!==id||!P[id])return '';
  const label=P[id].name+(detail?' · '+detail:'');
  return '<button type="button" data-act="goPair:'+j+'" aria-label="'+esc(head+' · '+label)+'">'+
   icon(subject.reading?'book-open':'image',15)+esc(label)+'</button>'
 }).join('');
 return buttons?'<div class="sitter linked-caption"><div class="kicker">'+head+'</div><div class="people-in-photo">'+buttons+'</div></div>':''
}
function openPagePair(value){
 if(tagDraft||writingLabels)return;
 const row=art[recordNumber]?.pairedNames?.[Number(value)];
 if(!row)return;
 const [dest,id,key]=row,n=recordByKey.get(dest);
 if(!Number.isInteger(n)||subjectView(art[n],key)?.id!==id)return;
 companions.follow(n,true);
 if(recordNumber!==n)return;
 if(selectedView(art[n])?.key!==key)findFace(key,true);
 const selected=Array.from(pop.querySelectorAll('#photo-labels .sitter button')).find(x=>x.dataset.act==='findFace:'+key);
 if(selected){
  selected.focus({preventScroll:true});
  // The notes have a sticky action bar. Reserve its actual height when
  // exposing the selected line on return from another page.
  const notes=selected.closest('.notes'),bar=notes?.querySelector('.bar');
  if(notes&&bar){
   const b=selected.getBoundingClientRect(),start=bar.getBoundingClientRect().bottom,
    end=notes.getBoundingClientRect().bottom;
   if(b.top<start+5||b.bottom>end-5)notes.scrollTop+=(b.top+b.bottom-start-end)/2
  }
 }
}
function subjectView(a,key){
 if(!key)return;
 if(a?.printedNames&&key.includes('~print'))return printViews(a).find(v=>v.key===key);
 if(a?.readings){
  const views=readingViews(a);
  return views.find(v=>v.key===key)||views.find(v=>v.group.includes(key))
 }
 const [id]=key.split('~');
 return P[id]&&subjectViews(a,id).find(item=>item.key===key)
}
function selectedView(a){
 const key=pop.querySelector('.sitter [aria-pressed="true"]')?.dataset.act.split(':')[1];
 return subjectView(a,key)
}
function relatedView(view,next){
 if(!view)return;
 for(const id of [view.id,...(view.group||[])]){
  if(subjectView(next,id)){findFace(id,true);return}
 }
}
function subjectChips(a,short=false){
 if(a.readings)return readingViews(a).map(({key,label})=>'<button type="button" aria-pressed="false" data-act="findFace:'+esc(key)+'" aria-label="'+esc(readingTitle(a)+' · '+label)+'">'+esc(label)+'</button>').join('');
 const group=subjectIds(a),given=group.map(id=>first(P[id]));
 return group.map((id,n)=>{
  const note=ownPosition(a,id)?'My label':unsurePosition(a,id)?'Possible':'';
  const name=short&&given.indexOf(given[n])===given.lastIndexOf(given[n])?given[n]:P[id].name;
  return subjectViews(a,id).map(({key,label})=>{
   const suffix=label?' · '+label:'';
   const full=esc((note?note+' · ':'')+(a.inscription?'Find inscription for ':'Find in photo · ')+P[id].name+suffix);
   return '<button type="button" aria-pressed="false" data-act="findFace:'+esc(key)+'" title="'+full+'" aria-label="'+full+'">'+(note?'<small>'+esc(note)+'</small>':'')+esc(name+suffix)+'</button>'
  }).join('')
 }).join('')
}
function readingTitle(a){
 return a.readings?(a.readingTitle||(a.type==='Maps'?'Find on map':'Find on page')):a.inscription?'Find inscription':'Find in photo'
}
function labelButtons(a){
 const chips=subjectChips(a);
 return chips?'<div class="sitter"><div class="kicker">'+icon('focus',16)+esc(readingTitle(a))+'</div><div class="people-in-photo">'+chips+'</div></div>':''
}
function labelsForRecord(a){
 const hasNames=!!(subjectIds(a).length||a.readings?.length),modified=Object.keys(labelChanges(a)).length;
 if(!isPhoto(a)&&!hasNames)return '';
 const edit=isPhoto(a)&&!a.inscription;
 const note=modified?'Your labels are private to this browser. The original caption is preserved.':a.tagNote||(!hasNames&&a.context? a.contextNote&&a.contextNote.length>30?a.contextNote:'':'');
 const contextButton=!hasNames&&a.region&&a.regionLabel?b('locate',esc(a.regionLabel),'focus','pill'):''; 
 const mentions=edit&&!a.context?unique(a.ids||[]).filter(id=>P[id]&&!isPictured(a,id)&&!labelChanges(a)[memberRef(id)]):[];
 const about=mentions.length?'<div class="record-mentions"><div class="kicker">Mentioned in this record</div>'+mentions.map(i=>b('person:'+i,esc(P[i].name),'','choice')).join('')+'</div>':'';
 return '<div id="photo-labels">'+labelButtons(a)+about+oneQuestion(a)+contextButton+printControls(a)+pagePairLinks(a)+(note?'<div class="label-hint">'+esc(note)+'</div>':'')+
 (edit?'<div class="label-links">'+b('startTag',hasNames?'Add or fix a label':'Identify someone',hasNames?'settings-2':'user-round','tag-link')+(modified?b('copyTags','Copy changes','copy','tag-link'):'')+'</div>':'')+
 '<div class="tag-status" aria-live="polite"></div></div>'
}
function fullPhotoNames(a){
 const main=subjectChips(a,true)||a.region&&a.regionLabel&&isPhoto(a)&&b('locate',esc(a.regionLabel),'focus','pill');
 const labels=(main||'')+printChips(a);
 return labels?'<div class="wide-labels sitter"><div class="people-in-photo" aria-label="'+esc(readingTitle(a))+'">'+labels+'</div></div>':''
}
function keepPhotoNameVisible(){
 const button=$('#viewer.expanded .wide-labels button[aria-pressed="true"]');
 if(!button)return;
 const row=button.parentElement,b=button.getBoundingClientRect(),r=row.getBoundingClientRect();
 row.scrollLeft+=b.left+b.width/2-r.left-r.width/2
}
function clearFace(){
 $('#sitter-frame')?.remove();$('#sitter-shade')?.remove();
 pop.querySelectorAll('.sitter button').forEach(el=>el.setAttribute('aria-pressed','false'));
 const status=$('#on-picture-name');if(status){status.hidden=true;status.textContent=''}
}
function frameSubject(a,position,caption,preview=false){
 const sheet=$('#scan-sheet');if(!sheet)return;
 $('#sitter-frame')?.remove();$('#sitter-shade')?.remove();
 const [u,v,w,h]=position,x=a.w*u,y=a.h*v,W=a.w*w,H=a.h*h;
 const node=(element,attrs)=>{
  const e=document.createElementNS('http://www.w3.org/2000/svg',element);
  for(const [k,val]of Object.entries(attrs))e.setAttribute(k,val);
  sheet.appendChild(e)
 };
 node('path',{id:'sitter-shade',d:'M0,0H'+a.w+'V'+a.h+'H0Z M'+x+','+y+'h'+W+'v'+H+'h-'+W+'Z','fill-rule':'evenodd',fill:'#111b18','fill-opacity':preview?.32:.23,'pointer-events':'none'});
 node('rect',{id:'sitter-frame',x,y,width:W,height:H,rx:Math.min(W,H)*.09,fill:'none',stroke:'#ffedb9','stroke-width':2.4,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
 const status=$('#on-picture-name');
 if(status){status.textContent=caption;status.hidden=false}
}
function findFace(key,instant=false){
 const a=art[recordNumber],subject=subjectView(a,key);
 if(!subject||!$('#scan-sheet')||tagDraft)return;
 const {id,box:position,label}=subject;
 const buttons=[...pop.querySelectorAll('.sitter button')].filter(el=>el.dataset.act==='findFace:'+subject.key);
 if(buttons.some(el=>el.getAttribute('aria-pressed')==='true')){
  clearFace();if(a.previewRegion&&a.region)locate();else resetPicture();return
 }
 clearFace();buttons.forEach(el=>el.setAttribute('aria-pressed','true'));
 keepPhotoNameVisible();
 frameSubject(a,position,subject.reading?(subject.printed?'In print · ':'')+label:(unsurePosition(a,id)?'Possible · ':'')+P[id].name+(label?' · '+label:''));
 locate(instant===true,zoomArea(subject));
}
function pointOnImage(ev){
 const sheet=$('#scan-sheet'),a=art[recordNumber];
 if(!sheet||!a)return null;
 const transform=sheet.getScreenCTM();if(!transform)return null;
 const p=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(transform.inverse());
 const x=p.x/a.w,y=p.y/a.h;
 return x<0||x>1||y<0||y>1?null:[x,y,Math.hypot(transform.a,transform.b)]
}
function bindSubjects(a,svg){
 const sheet=$('#scan-sheet');if(!sheet)return;
 const targets=()=>a.readings?readingViews(a).map(({key,box})=>[key,...box]):subjectIds(a).flatMap(id=>subjectViews(a,id).map(({key,box})=>[key,...box]));
 let boxes=targets();
 function near(point){
  if(!point)return '';
  const [px,py,k]=point;let best='',r=1e9;
  for(const [id,x,y,w,h] of boxes){
   const dx=Math.abs(px-x-w/2),dy=Math.abs(py-y-h/2);
   if(dx>Math.max(10/a.w/k,w*.56)||dy>Math.max(10/a.h/k,h*.56))continue;
   const d=Math.hypot(dx*a.w,dy*a.h);if(d<r){best=id;r=d}
  }
  return best
 }
 let previous='';
 function clearHover(){
  $('#hovered-person')?.remove();previous='';svg.style.cursor=''
 }
 svg.onpointerleave=clearHover;
 svg.onpointermove=e=>{
  if(e.pointerType==='touch'||e.buttons||tagDraft){clearHover();return}
  const id=near(pointOnImage(e));if(id===previous)return;
  clearHover();if(!id)return;previous=id;svg.style.cursor='zoom-in';
  const position=subjectView(a,id);if(!position)return;
  const [x,y,w,h]=position.box;
  const box=document.createElementNS('http://www.w3.org/2000/svg','rect');
  for(const [key,v]of Object.entries({id:'hovered-person',x:x*a.w,y:y*a.h,width:w*a.w,height:h*a.h,rx:Math.min(w*a.w,h*a.h)*.1,fill:'#fff1c622',stroke:'#fff4cb','vector-effect':'non-scaling-stroke','stroke-width':1.8,'pointer-events':'none'}))box.setAttribute(key,v);
  sheet.appendChild(box)
 };
 svg.onclick=e=>{
  if(!svg.isConnected||e.defaultPrevented)return;
  const point=pointOnImage(e);clearHover();
  if(tagDraft){if(tagDraft.id&&point)setTagPosition(point);return}
  boxes=targets();const id=near(point);if(id)findFace(id)
 }
}
function tagStatus(message){
 const status=$('.tag-status');
 if(status)status.textContent=message
}
function startTag(replacing=''){
 const a=art[recordNumber];if(!a||!isPhoto(a)||a.inscription||writingLabels)return;
 if(!a.faces?.[replacing])replacing='';
 if($('#viewer')?.classList.contains('expanded'))expandPicture(false);
 $('#viewer').classList.remove('placing');clearFace();resetPicture();
 tagDraft={a,id:'',box:null,replacing};
 const draft=$('#photo-labels'),names=subjectIds(a);
 draft.innerHTML='<div class="tag-panel"><div class="tag-head"><strong>'+(replacing?'Replace '+esc(P[replacing].name):'Who is in this photo?')+'</strong>'+b('cancelTag','','x','round','Close label editor')+'</div>'+
 '<div class="sub">Only saved in this browser. Use Copy changes to pass a correction to the family.</div>'+
 (replacing?b('startTag','Back to all labels','chevron-left','tag-link'):names.length?'<div class="tag-existing">'+names.map(i=>'<div>'+b('editTag:'+i,esc(P[i].name),'focus','tag-link')+b('replaceTag:'+i,'Rename','','tag-link','Change who is labeled as '+P[i].name)+b('hideTag:'+i,'Remove','','tag-link','Remove label for '+P[i].name)+'</div>').join('')+'</div>':'')+
 field('tag-query','Search the family')+'<div id="tag-people"></div>'+
 (Object.keys(labelChanges(a)).length?b('resetTags','Restore published labels','rotate-ccw','tag-link'):'')+
 '<div class="tag-status" role="status"></div></div>';
 const input=$('#tag-query');
 input.oninput=()=>{
  const q=input.value.trim();
  const found=q?matching(q).filter(p=>!replacing||!names.includes(p.id)):unique([current,...a.ids]).filter(i=>P[i]&&!names.includes(i)).map(i=>P[i]);
  $('#tag-people').innerHTML=found.map(p=>b('editTag:'+p.id,avatar(p)+'<span>'+esc(p.name)+'<small>'+esc(nameDetails(p,ends([life(p),p.place])))+'</small></span>','','tag-choice')).join('')||(q?'<p class="sub">No match in this tree.</p>':'')
 };
 input.oninput();draft.scrollIntoView({block:'nearest'});
 if(replacing){frameSubject(a,a.faces[replacing],P[replacing].name,true);input.focus({preventScroll:true})}
}
function editTag(id){
 if(!tagDraft||!P[id]||writingLabels)return;
 const {a,replacing}=tagDraft;
 if(replacing&&a.faces?.[id])return;
 tagDraft.id=id;tagDraft.box=a.faces?.[replacing||id]?.slice()||null;
 const draft=$('#photo-labels'),size=tagDraft.box?Math.max(tagDraft.box[2]*a.w,tagDraft.box[3]*a.h):Math.min(a.w,a.h)*.16;
 draft.innerHTML='<div class="tag-panel"><div class="tag-head"><strong>'+esc(P[id].name)+'</strong>'+b('cancelTag','','x','round','Cancel label')+'</div>'+
 '<p class="label-hint">'+(replacing?'Replaces '+esc(P[replacing].name)+' in the same spot. Tap the photo to move the frame if needed.':'Tap the center of their face in the photo. You can move the frame by tapping again.')+'</p>'+
 '<label class="tag-size">Frame size<input type="range" min="1" max="100" step=".25" value="'+Math.max(1,Math.min(100,size/Math.min(a.w,a.h)*100))+'" id="tag-scale"></label>'+
 '<div class="label-links">'+b('startTag','Back','chevron-left','tag-link')+b('saveTag','Save on this device','check','pill solid')+'</div><div class="tag-status" role="status"></div></div>';
 $('#viewer').classList.add('placing');
 $('#tag-scale').oninput=()=>{if(tagDraft?.box){const [x,y,w,h]=tagDraft.box;setTagPosition([x+w/2,y+h/2])}};
 if(tagDraft.box)frameSubject(a,tagDraft.box,P[id].name,true);
 else{const status=$('#on-picture-name');status.textContent='Tap the photo to place the frame';status.hidden=false}
 draft.scrollIntoView({block:'nearest'})
}
function setTagPosition([x,y]){
 if(!tagDraft?.id)return;
 const {a,id}=tagDraft,length=Math.min(a.w,a.h)*Number($('#tag-scale').value)/100,w=length/a.w,h=length/a.h;
 const limit=(v,m)=>Math.min(1-m,Math.max(0,v-m/2));
 tagDraft.box=[limit(x,w),limit(y,h),w,h].map(n=>+n.toFixed(6));frameSubject(a,tagDraft.box,P[id].name,true)
}
function cancelTag(){
 if(writingLabels)return;
 const el=$('#photo-labels');if(!el)return;
 tagDraft=null;$('#viewer').classList.remove('placing');clearFace();el.outerHTML=labelsForRecord(art[recordNumber]);
 resetPicture()
}
async function writeTags(change,focus=''){
 if(!tagDraft||writingLabels)return;
 const {a}=tagDraft,index=recordNumber,ref=photoRef(a),updated={...privateTags};
 if(Object.keys(change).length)updated[ref]=change;else delete updated[ref];
 if(DATA.readOnlyLabels||!window.storePhotoLabels&&a.ref){tagStatus('This browser cannot store labels. Allow site storage and reopen the archive.');return}
 writingLabels=true;
 try{
  if(window.storePhotoLabels)await window.storePhotoLabels(updated);
  privateTags=updated;applyTags(a);portraitPicker.reload(true);
  if(tab==='archive')archive();
  if(!panel.hidden&&P[current]){
   const old={top:panel.scrollTop,query:$('#lifesearch')?.value,kind:$('#eventkind')?.value,year:$('#lifeyearfilter')?.value,expanded:$('#morekin')?.checked,subject:$('#picture-subject')?.value,photoDate:$('#picture-year')?.value};
   if(old.subject&&!familyAlbum(P[current]).choices.some(x=>x.id===old.subject))old.subject='';
   profile(current,false,old)
  }
  if(index===recordNumber&&pop.open&&$('#viewer')){
   const all=viewerIds;artifact(index,all);
   if(focus)findFace(focus,true);
   tagStatus(Object.keys(change).length?'Saved in this browser.':'Published labels restored.');
  }
 }catch{
  tagStatus('Could not save here. Check site storage or reload to pick up changes from another tab.')
 }finally{writingLabels=false}
}
function saveTag(){
 if(!tagDraft?.id||!tagDraft.box){tagStatus('Tap the photograph to choose a spot first.');return}
 const {a,id,box,replacing}=tagDraft;
 const changes=replacing?withoutTag(a,replacing):labelChanges(a);
 writeTags({...changes,[memberRef(id)]:box},id)
}
function withoutTag(a,id){
 const entries={...labelChanges(a)};
 if(photoOriginals.get(a)?.faces[id]||!photoOriginals.has(a)&&a.faces?.[id])entries[memberRef(id)]=null;else delete entries[memberRef(id)];
 return entries
}
function hideTag(id){
 if(!tagDraft||!P[id])return;
 writeTags(withoutTag(tagDraft.a,id))
}
async function copyTags(){
 const a=art[recordNumber],items=Object.entries(labelChanges(a));
 const info=['The Ancestors · photo labels',a.title,a.ref?location.origin+'/#r-'+a.ref:a.key,
  ...items.map(([ref,box])=>{const id=labelPeople.get(ref);return (id?P[id].name:ref)+' · '+(box?box.join(', '):'remove label')})].join('\n');
 try{await navigator.clipboard.writeText(info);tagStatus('Changes copied. Send them privately for review.')}
 catch{const status=$('.tag-status');if(!status)return;status.innerHTML='<textarea readonly aria-label="Label corrections">'+esc(info)+'</textarea>';status.firstChild.select()}
}
const photoActions={startTag,editTag,cancelTag,hideTag,replaceTag:startTag,saveTag,copyTags,resetTags:()=>writeTags({})};

// Suggestions come from captions and family albums. Only a relative's own saved box can turn a suggestion into a local label.
const helpType='Help identify';
const helpPictures=art.filter(a=>a.inquiry).sort((a,b)=>a.inquiry.order-b.inquiry.order);
const helpSubjects=unique(helpPictures.map(a=>a.inquiry.about));
let helpPerson='';
const changedPhotos=()=>art.filter(a=>isPhoto(a)&&Object.keys(labelChanges(a)).length);
function relevantPhotos(){return helpPictures.filter(a=>!helpPerson||a.inquiry.about===helpPerson)}
function helpDone(a){
 return a.inquiry.group?subjectIds(a).some(id=>ownPosition(a,id)):ownPosition(a,a.inquiry.about)
}
function labelLink(id=''){
 return (DATA.site||location.origin+'/')+'#identify'+(id&&P[id]?.ref?'-'+P[id].ref:'')
}
function openPhotoHelp(id=''){
 hide();archivePerson=archiveQuery='';onlyRecent=false;tab='archive';archiveType=helpType;recordScope.reset();
 helpPerson=helpSubjects.includes(id)?id:'';render()
}
function helpEntry(){
 if(!helpPictures.length)return '';
 return b('photoHelp','Help identify <span>'+helpPictures.length+'</span>','focus','help-archive','Photographs the family can help identify')
}
function helpControls(){
 if(archiveType!==helpType)return '';
 const group=relevantPhotos(),done=group.filter(helpDone).length;
 const options=helpSubjects.map(id=>'<option value="'+esc(id)+'"'+(helpPerson===id?' selected':'')+'>'+esc(P[id].name)+' ('+helpPictures.filter(x=>x.inquiry.about===id).length+')</option>').join('');
 return '<div class="help-photos"><div class="help-intro">'+
 '<label><select aria-label="Pictures connected to" id="help-subject"><option value="">All families ('+helpPictures.length+')</option>'+options+'</select></label>'+
 '<div class="help-foot">'+b('passPhotoHelp','Copy photo list link','link','tag-link')+
 (changedPhotos().length?b('allLabels','Review my changes ('+changedPhotos().length+')','check','tag-link'):'')+
 '<span class="sub">'+(done?done+' of '+group.length+' with your labels · ':'')+'Labels stay in this browser.</span></div></div><div id="help-status" role="status"></div></div>'
}
function bindPhotoHelp(){
 const select=$('#help-subject');
 if(select)select.onchange=()=>{helpPerson=select.value;archiveQuery='';archive();$('#help-subject')?.focus({preventScroll:true})}
}
function helpCard(i){
 const a=art[i],q=a.inquiry;
 const has=helpDone(a);
 const line=q.group?'Connected to '+P[q.about].name:P[q.about].name;
 const text=has?'Labeled here · '+subjectIds(a).map(id=>P[id].name).join(', '):line;
 const r=a.previewRegion;
 const style=r?' style="object-position:'+Math.round(100*(r[0]+r[2]/2))+'% '+Math.round(100*(r[1]+r[3]/2))+'%"':'';
 return b('artifact:'+i,'<img loading="lazy" data-asset="'+a.img+'" alt=""'+style+'><div class="kicker">'+esc(a.date)+'</div><h3>'+esc(q.title)+'</h3><span class="archive-names">'+icon(has?'check':'focus',16)+esc(text)+'</span>','','artifact photograph help-card')
}
function oneQuestion(a){
 if(!a.inquiry||helpDone(a))return '';
 const q=a.inquiry,id=q.about;
 return '<div class="help-question"><p>'+esc(q.question)+'</p>'+
 (q.group?'':b('placeSuggested:'+id,'Place '+esc(first(P[id])),'focus','tag-link'))+'</div>'
}
function placeSuggested(id){
 const a=art[recordNumber];if(!a?.inquiry||a.inquiry.about!==id||writingLabels)return;
 startTag();if(tagDraft?.a===a)editTag(id)
}
async function passPhotoHelp(){
 const url=labelLink(helpPerson),s=$('#help-status');
 try{await navigator.clipboard.writeText(url);s.textContent='Link copied. It opens the full set for this family. Relatives will need the family code.'}
 catch{s.innerHTML='<label>Copy this private link<input readonly value="'+esc(url)+'"></label>';s.querySelector('input').select()}
}
function showAllLabels(){
 const rows=changedPhotos();
 const list=rows.map(a=>{
  const labels=Object.entries(labelChanges(a)).map(([ref,box])=>{
   const id=labelPeople.get(ref),name=P[id]?.name||'Unknown name';
   return name+' · '+(box?box.join(', '):'remove label')
  });
  return [a.title,a.ref?(DATA.site||location.origin+'/')+'#r-'+a.ref:a.key,...labels].join('\n')
 });
 modal('Review my changes','<p>These are all the photo labels changed in this browser. You can copy this list for a private family message. It includes names, links and frame positions.</p>'+
 '<textarea id="all-label-changes" readonly aria-label="All photo label changes">'+esc(list.join('\n\n'))+'</textarea><div class="help-foot">'+b('copyAllLabels','Copy all changes','copy','pill solid')+'<span id="copy-label-status" role="status"></span></div>')
}
async function copyAllLabels(){
 const area=$('#all-label-changes'),s=$('#copy-label-status');if(!area)return;
 try{await navigator.clipboard.writeText(area.value);s.textContent='Copied. Share privately.'}
 catch{area.select();s.textContent='Selected. Use Copy on your device.'}
}
const pictureHelpActions={photoHelp:openPhotoHelp,passPhotoHelp,placeSuggested,allLabels:showAllLabels,copyAllLabels};

// External recordings have their own catalogue. They are opened at their publisher,
// so opening a profile never contacts a podcast or video platform.
const recordings=DATA.recordings||[],recordedPeople=new Map();
const recordingSubjects=f=>f.mentions?f.ids.concat(f.mentions):f.ids;
for(const item of recordings)for(const i of recordingSubjects(item)){
 if(!recordedPeople.has(i))recordedPeople.set(i,[]);
 recordedPeople.get(i).push(item)
}
function recordingEntry(id){
 const list=id?recordedPeople.get(id):recordings;
 if(!list?.length)return '';
 const name=id?'listen:'+id:'listen';
 const primary=list.find(f=>f.featured&&f.ids.includes(id))||list.find(f=>f.ids.includes(id))||list[0];
 const count=list.length+' '+(list.length===1?'recording':'recordings');
 if(!id)return b(name,'Listen &amp; watch <span>'+list.length+'</span>','play','listen-archive','Listen and watch · '+count);
 const card=primary.image&&art[recordByKey.get(primary.image)];
 const visual=card?'<img loading="lazy" alt="" data-asset="'+esc(card.img)+'">':'';
 return b(name,'<span class="listen-image">'+visual+icon('play',17)+'</span><span class="listen-copy"><strong>Listen &amp; watch'+(list.length>1?' · '+list.length:'')+'</strong><small>'+esc((primary.mentions?.includes(id)?'Mentioned in · ':'')+primary.title)+'</small></span>'+icon('chevron-right',16),'','listen-profile','Listen and watch · '+P[id].name+' · '+count)
}
const keyedTalks=new Map(recordings.flatMap((f,i)=>f.moments?.length?[f.url,...(f.otherSources||[])].map(url=>[url,i]):[]));
function listenGuideButton(src){
 const index=keyedTalks.get(src);
 if(index==null)return '';
 return b('listenGuide:'+index,'Listening guide'+icon('chevron-right',14),'play','chapter-listen')
}
function listenGuide(index){
 const row=recordings[Number(index)];
 if(!row?.moments)return;
 openRecordings(recordingSubjects(row).includes(current)?current:'',row)
}
function timeNotes(f,opened){
 if(!f.moments?.length)return '';
 const items=f.moments.map(([time,title,detail])=>'<li><span class="listen-stamp">'+esc(time)+'</span><div><strong>'+esc(title)+'</strong> '+esc(detail)+'</div></li>').join('');
 return '<details class="listen-notes"'+(opened?' open':'')+'><summary>Listening guide <span>'+f.moments.length+' moments</span>'+icon('chevron-down',15)+'</summary><ol>'+items+'</ol><div class="sub">Use the times in your podcast player. Ads can shift the timing.</div></details>'
}
function openRecordings(id,focus=null){
 const names=[...recordedPeople.keys()].sort((a,b)=>P[a].name.localeCompare(P[b].name));
 const sorted=recordings.slice().sort((a,b)=>Number(b===focus)-Number(a===focus)||Number(b.featured)-Number(a.featured)||sortDate(a.when)-sortDate(b.when));
 const selector=(what,label,all,options)=>'<select id="listen-'+what+'" aria-label="'+label+'"><option value="">'+all+'</option>'+options.map(([key,name])=>'<option value="'+esc(key)+'">'+esc(name)+'</option>').join('')+'</select>';
 modal('Listen &amp; watch','<div class="listen-filters">'+field('listen-query','Search recordings')+
 '<div>'+selector('name','Family member','Everyone',names.map(i=>[i,P[i].name]))+selector('category','Type of recording','All formats',[['Audio','Audio'],['Film','Film']])+'</div></div>'+
 '<div class="listen-meta"><span id="listen-total" aria-live="polite"></span><span>Opens on the publisher’s site</span></div><div id="listen-results"></div>');
 pop.className='listening';
 const search=$('#listen-query'),relative=$('#listen-name'),format=$('#listen-category'),results=$('#listen-results'),total=$('#listen-total');
 relative.value=recordedPeople.has(id)?id:'';
 function update(){
  const words=search.value.trim().split(/\s+/).filter(Boolean);
  const matches=sorted.filter(f=>{
   if(relative.value&&!recordingSubjects(f).includes(relative.value)||format.value&&f.kind!==format.value)return false;
   const blob=[f.title,f.when,f.text,f.credit,f.note,f.cue,...(f.moments||[]).flat(),...recordingSubjects(f).map(i=>publicNames(P[i]))].join(' ');
   return words.every(w=>match(blob,w))
  });
  total.textContent=matches.length+' '+(matches.length===1?'recording':'recordings');
  results.innerHTML=matches.map(f=>{
   const action=f.kind==='Film'?'Watch':'Listen';
   const cue=f.cue?' · '+(f.cue.includes('–')?'Segment ':'Start at ')+f.cue:'';
   const related=f.ids.filter(i=>i!==relative.value||!!f.mentions);
   const names=related.map(i=>b('person:'+i,esc(P[i].name),'','listen-person')).join('');
   const people=(f.mentions||[]).map(i=>b('person:'+i,esc(P[i].name),'','listen-person')).join('');
   return '<article class="listen-item"><div class="kicker">'+esc(ends([f.when,f.kind,f.length]))+'</div>'+
    '<h3>'+esc(f.title)+'</h3><div class="listen-source">'+esc(f.credit)+'</div><p>'+esc(f.text)+'</p>'+
    '<div class="listen-tools"><a class="pill solid" target="_blank" rel="noopener noreferrer" href="'+esc(f.url)+'" aria-label="'+esc(action+' · '+f.title+' · '+f.credit)+'">'+icon('play',14)+esc(action+cue)+icon('arrow-up-right',14)+'</a>'+(f.note?'<small>'+esc(f.note)+'</small>':'')+'</div>'+
    timeNotes(f,f===focus||!!words.length&&matches.length===1)+
    (names?'<div class="listen-people">'+(people?'<span>Speaking</span>':'')+names+'</div>':'')+
    (people?'<div class="listen-people"><span>Mentioned</span>'+people+'</div>':'')+'</article>'
  }).join('')||'<p class="sub listen-empty">No recordings match. Try a name, a year or the name of a show.</p>';
  pop.scrollTop=0
 }
 search.oninput=relative.onchange=format.onchange=update;
 update()
}

// Index the original archive items. An annual may also be filed as a
// photograph, a roster, or a page in a book. Keep its record link intact.
const schoolDays=(()=>{
 const items=art.map((a,i)=>a.school?i:-1).filter(i=>i>=0);
 const affiliations=s=>[s.school,...s.also||[]];
 const schools=unique(items.flatMap(i=>affiliations(art[i].school))).sort((a,b)=>a.localeCompare(b));
 const types=unique(items.map(i=>art[i].school.group)).sort((a,b)=>a==='Yearbooks'?-1:b==='Yearbooks'?1:a.localeCompare(b));
 const dated=i=>art[i].school.edition||year(art[i].date)||'Undated';
 const onPage=a=>unique([...a.ids,...subjectIds(a)]).filter(id=>P[id]);
 const itemCount=n=>n.toLocaleString()+(n===1?' item':' items');
 const related=id=>items.filter(i=>onPage(art[i]).includes(id));
 const ord=(a,b)=>Number(dated(b))-Number(dated(a))||sortDate(art[b].date)-sortDate(art[a].date)||a-b;
 const logo=(key,v,cls='')=>'<span class="school-icon '+cls+'">'+icon(key,v)+'</span>';
 let state=null,range=[],focusIndex=-1;
 function entry(id){
  if(!items.length)return '';
  if(!id)return b('schoolDays','School days <span>'+items.length.toLocaleString()+'</span>','library','school-archive','School days · '+itemCount(items.length));
  const rows=related(id);
  if(!rows.length)return '';
  const annual=rows.filter(i=>art[i].school.group==='Yearbooks').length;
  const count=rows.filter(i=>photoFor(art[i],id)).length;
  const sub=ends([itemCount(rows.length),annual?annual+(annual===1?' from a yearbook':' from yearbooks'):'',count?count+(count===1?' photo':' photos'):'']);
  return b('schoolDays:'+id,logo('library',19)+'<span><strong>School days</strong><small>'+esc(sub)+'</small></span>'+icon('chevron-right',16),'','school-profile','School days · '+P[id].name+' · '+sub)
 }
 const select=(id,label,first,pairs)=>'<select id="school-'+id+'" aria-label="'+esc(label)+'"><option value="">'+esc(first)+'</option>'+pairs.map(([key,name])=>'<option value="'+esc(key)+'">'+esc(name)+'</option>').join('')+'</select>';
 function guide(p){
  const info=p?.schoolGuide;
  if(!info)return '';
  const idx=DATA.editions?.findIndex(x=>x.title===info.album)??-1;
  const guide='<details id="school-guide"><summary>'+icon('book-open',17)+'<span>'+esc(info.title)+'</span>'+icon('chevron-down',16)+'</summary><p>'+esc(info.intro)+'</p>'+info.entries.map(a=>'<div class="school-reference"><strong>'+esc(a[0])+'</strong><div>'+esc(a[1])+' '+link(a[2],a[3])+'</div></div>').join('')+'</details>';
  if(idx<0)return guide;
  const doc=DATA.editions[idx];
  return guide+b('schoolPDF:'+idx,'<span>'+esc(doc.title)+'<small>Illustrated album · '+doc.pages+' pages · PDF</small></span>'+icon('download',16),'book-open','school-book')
 }
 function open(id,prior=null){
  const ids=unique(items.flatMap(i=>onPage(art[i]))).sort((a,b)=>P[a].name.localeCompare(P[b].name));
  const people=ids.map((v,n)=>[v,ends([P[v].name,[ids[n-1],ids[n+1]].some(i=>P[i]?.name===P[v].name)?life(P[v]):''])]);
  const options=x=>x.map(p=>[p,p]);
  const filters='<div class="school-controls">'+field('school-query','Find a name, team or year')+
   select('institution','School or university','All schools',options(schools))+select('person','Family member','Everyone',people)+
   select('type','School publication type','All materials',options(types))+'</div>';
  modal('School days',filters+'<div class="school-options"><label><input type="checkbox" id="school-pictures"> Identified in photos</label><button type="button" id="school-clear">Clear filters</button></div>'+
   '<aside id="school-reference"></aside><div class="school-summary"><span id="school-total" role="status"></span><button type="button" id="school-print">'+icon('printer',16)+' Print</button></div>'+
   '<p class="school-explain">School pages can include opponents, teachers and relatives. The names below a photo identify people you can zoom in on.</p><div id="school-pages"></div>');
  pop.className='school-days';
  const person=$('#school-person'),inst=$('#school-institution'),type=$('#school-type'),query=$('#school-query'),pics=$('#school-pictures'),pages=$('#school-pages'),info=$('#school-reference');
  const print=$('#school-print'),clear=$('#school-clear');
  const initial=prior||{id};
  person.value=ids.includes(initial.id)?initial.id:'';
  inst.value=initial.inst||'';type.value=initial.type||'';query.value=initial.query||'';pics.checked=!!initial.pics;
  const searchCache=new Map();
  function corpus(i){
   if(!searchCache.has(i)){
    const a=art[i],s=a.school;
    searchCache.set(i,[a.title,a.text,a.date,a.city,a.credit,s.group,s.edition,s.book,...affiliations(s),...onPage(a).map(v=>publicNames(P[v]))].join(' '))
   }
   return searchCache.get(i)
  }
  function update(){
   state={id:person.value,inst:inst.value,type:type.value,query:query.value,pics:pics.checked};
   const words=state.query.trim().split(/\s+/).filter(Boolean);
   range=items.filter(i=>{
    const a=art[i],s=a.school;
    if(state.type&&s.group!==state.type||state.inst&&!affiliations(s).includes(state.inst))return false;
    if(state.id&&!onPage(a).includes(state.id))return false;
    if(state.pics&&!(state.id?photoFor(a,state.id):subjectIds(a).some(member=>photoFor(a,member))))return false;
    return words.every(q=>match(corpus(i),q))
   }).sort(ord);
   const expanded=info.dataset.person===state.id&&$('#school-guide')?.open;
   info.dataset.person=state.id;info.innerHTML=guide(P[state.id]);
   if(expanded&&$('#school-guide'))$('#school-guide').open=true;
   const n=range.length,count=range.filter(i=>art[i].school.group==='Yearbooks').length;
   $('#school-total').textContent=ends([itemCount(n),count&&!state.type?count+' from yearbooks':'']);
   print.hidden=!n;
   clear.hidden=!Object.values(state).some(Boolean);
   let previous='';
   pages.innerHTML=range.map(i=>{
    const a=art[i],s=a.school,annual=dated(i),showHeading=annual!==previous;
    previous=annual;
    const pictured=subjectIds(a).filter(v=>isPictured(a,v));
    const names=pictured.map(v=>(unsurePosition(a,v)?'Possible · ':'')+P[v].name).join(', ');
    const credit=ends([s.book,s.school]);
    const yr=s.edition&&s.edition!==year(a.date)?ends([a.date,s.edition+' edition']):a.date;
    const picture='<img loading="lazy" data-asset="'+esc(a.img)+'" alt="">';
    const tag=names?'<span class="school-names">'+icon('focus',13)+esc(names)+'</span>':'';
    const card='<span class="school-preview'+(isPhoto(a)?' is-picture':'')+'">'+picture+'</span>'+
      '<span class="school-caption"><span class="school-date">'+esc(ends([yr,s.group]))+'</span><strong>'+esc(a.title)+'</strong><small>'+esc(credit)+'</small>'+tag+'</span>';
    return (showHeading?'<h3 class="school-year">'+esc(annual)+'</h3>':'')+
      b('schoolPage:'+i,card,'','school-card')
   }).join('')||'<p class="school-none">No matches. Try another spelling or clear a filter.</p>';
   pop.scrollTop=0
  }
  person.onchange=inst.onchange=type.onchange=pics.onchange=query.oninput=update;
  clear.onclick=()=>{person.value=inst.value=type.value=query.value='';pics.checked=false;update();query.focus({preventScroll:true})};
  print.onclick=()=>{
   if(!range.length)return;
   const title=ends(['School days',P[state.id]?.name,state.inst,state.type]);
   pop.close();
   $('#printing').innerHTML='<div class="folio">'+printedAlbum(range.map(i=>art[i]),'',true,title)+'</div>';
   return output()
  };
  update();
  if(prior){
   if(prior.expanded&&$('#school-guide'))$('#school-guide').open=true;
   const anchor=$('[data-act="schoolPage:'+focusIndex+'"]');
   pop.scrollTop=prior.scroll||0;
   if(anchor){
    anchor.focus({preventScroll:true});
    const rect=anchor.getBoundingClientRect(),frame=pop.getBoundingClientRect();
    if(rect.bottom<frame.top+65||rect.top>frame.bottom)anchor.scrollIntoView({block:'center'})
   }
  }
 }
 function page(n){
  const i=Number(n);
  if(!state||!range.includes(i))return;
  state.scroll=pop.scrollTop;state.expanded=$('#school-guide')?.open;
  focusIndex=i;
  artifact(i,range);
  if(state.id&&isPictured(art[i],state.id))findFace(state.id,true)
 }
 function back(){if(state){focusIndex=recordNumber;open('',state)}}
 function volume(n){
  if(!state||!DATA.editions?.[n])return;
  state.scroll=pop.scrollTop;state.expanded=$('#school-guide')?.open;
  downloadEdition(Number(n),b('schoolReturn','Back to school days','chevron-left','choice'))
 }
 function resumeVolume(){
  if(!state)return;
  focusIndex=-1;open('',state);
  $('.school-book')?.focus({preventScroll:true})
 }
 function returnLink(ids){return ids===range&&state?b('schoolBack','Back to school days','chevron-left','atlas-back'):''}
 return {entry,returnLink,actions:{schoolDays:open,schoolPage:page,schoolBack:back,schoolPDF:volume,schoolReturn:resumeVolume}}
})();

// Links between scans use the archive’s stable item keys. They never confer a
// personal tag. Keep the original album/search range, face and reading place.
const companions=(()=>{
 const sets=[],byIndex=new Map(),origins=new WeakMap();
 // Later installments attach each group once, on its first source.
 const groups=[...(DATA.sequences||[]),...art.flatMap(a=>a.seriesLinks||[])];
 for(const [title,keys] of groups){
  const ids=keys.map(key=>recordByKey.get(key)).filter(Number.isInteger);
  if(ids.length<2)continue;
  const n=sets.push({title,ids})-1;
  for(const i of ids){if(!byIndex.has(i))byIndex.set(i,[]);byIndex.get(i).push(n)}
 }
 // A link between two individual lines must work even when the
 // documents come from different volumes. Give an otherwise ungrouped
 // pair its own range so the viewer can return to the original search.
 for(let i=0;i<art.length;i++){
  for(const [k,who,key] of art[i].pairedNames||[]){
   const j=recordByKey.get(k);
   if(!Number.isInteger(j)||j===i||!P[who]||subjectView(art[j],key)?.id!==who)continue;
   if(byIndex.get(i)?.some(n=>sets[n].ids.includes(j)))continue;
   const ids=[i,j],n=sets.push({title:'Compare the two records',ids})-1;
   for(const v of ids){if(!byIndex.has(v))byIndex.set(v,[]);byIndex.get(v).push(n)}
  }
 }
 function links(i){
  const group=byIndex.get(i);
  if(!group)return '';
  const used=new Set([i]),blocks=[];
  for(const n of group){
   const {title,ids}=sets[n],others=ids.filter(j=>!used.has(j));
   if(!others.length)continue;
   others.forEach(j=>used.add(j));
   const list=others.map(j=>{
    const a=art[j];
    return '<button type="button" data-act="companion:'+n+'~'+j+'"><img alt="" loading="lazy" data-asset="'+esc(a.img)+'"><span>'+esc(a.title)+'<small>'+esc(a.date)+'</small></span>'+icon('chevron-right',14)+'</button>'
   }).join('');
   blocks.push('<details'+(blocks.length===0&&others.length<=3?' open':'')+'><summary>'+icon('chevron-right',15)+'<span>'+esc(title)+'</span><span class="related-count">'+others.length+'</span></summary><div>'+list+'</div></details>')
  }
  return blocks.length?'<section class="companion-list" aria-label="Related records"><h4>Related records</h4>'+blocks.join('')+'</section>':''
 }
 function controls(range){
  if(!origins.has(range))return '';
  return b('returnRecord','Back to previous record','chevron-left','companion-back')
 }
 function sheets(a){
  if(!a?.printSides)return '';
  const {front,back}=a.printSides,reverse=a.key===back,original=a.key===front;
  const face=b('flipPrint:front',reverse?'See front':'Full print','image','press-front');
  const verso=b('flipPrint:back','Turn over','copy','press-back');
  return '<div class="press-turn" role="group" aria-label="Original newspaper print">'+
   (original||reverse?'<span>'+esc(reverse?'Back of print':'Front of print')+'</span>':'')+
   (reverse?face:original?verso:verso+face)+'</div>'
 }
 function flipPrint(side){
  const a=art[recordNumber],s=a?.printSides;
  if(!s||!['front','back'].includes(side)||tagDraft||writingLabels)return;
  const dest=recordByKey.get(s[side]);
  if(!Number.isInteger(dest)||dest===recordNumber)return;
  const notes=$('#viewer .notes');
  let range=viewerIds;
  // Use one reversible trip per physical print. Page turns never build a
  // stack of duplicate history entries or lose the original search range.
  if(origins.get(range)?.sides!==s.front){
   range=[recordByKey.get(s.front),recordByKey.get(s.back)];
   origins.set(range,{ids:viewerIds,i:recordNumber,view:selectedView(a)?.key,top:notes.scrollTop,
     expanded:Array.from(notes.querySelectorAll('.companion-list details')).map(d=>d.open),sides:s.front})
  }
  artifact(dest,range);
  $('#viewer .press-turn button')?.focus({preventScroll:true});
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   $('#photo').animate([{opacity:.35,transform:'perspective(920px) rotateY('+(side==='back'?'-14':'14')+'deg)'},{opacity:1,transform:'none'}],{duration:255,easing:'ease-out'})
  }
 }
 function open(key){
  if(tagDraft||writingLabels)return;
  const [n,j]=key.split('~').map(Number),ids=sets[n]?.ids;
  if(!ids?.includes(j)||!ids.includes(recordNumber))return;
  const view=selectedView(art[recordNumber]),notes=$('#viewer .notes');
  // New range for each trip. Browsing the subset with ← and → never loses
  // the original menu, even after visiting a second, overlapping group.
  const next=ids.slice();
  origins.set(next,{ids:viewerIds,i:recordNumber,view:view?.key,top:notes.scrollTop,
   expanded:Array.from(notes.querySelectorAll('.companion-list details')).map(d=>d.open)});
  artifact(j,next);
  relatedView(view,art[j]);
  $('#viewer .companion-back')?.focus({preventScroll:true})
 }
 function previous(){
  const saved=origins.get(viewerIds);if(!saved||tagDraft||writingLabels)return;
  const from=recordNumber;
  artifact(saved.i,saved.ids);
  if(saved.view&&subjectView(art[saved.i],saved.view))findFace(saved.view,true);
  const notes=$('#viewer .notes');
  notes.querySelectorAll('.companion-list details').forEach((d,n)=>{d.open=!!saved.expanded[n]});
  notes.scrollTop=saved.top;
  const btn=saved.sides?notes.querySelector('.press-turn button'):notes.querySelector('.companion-list [data-act$="~'+from+'"]');
  if(btn?.getClientRects().length)btn.focus({preventScroll:true})
 }
 function follow(i,reversible=false){
  if(reversible&&origins.get(viewerIds)?.i===i)return previous();
  const n=(byIndex.get(recordNumber)||[]).find(k=>sets[k].ids.includes(i));
  if(Number.isInteger(n))open(n+'~'+i)
 }
 return {links,controls,follow,sheets,related:i=>Array.from(new Set((byIndex.get(i)||[]).flatMap(n=>sets[n].ids))),actions:{companion:open,returnRecord:previous,flipPrint}}
})();

const filteredBar=(a,x,key)=>'<div class="filters">'+a.map(n=>b(key+':'+n,n,'',n===x?'solid':'')).join('')+'</div>';
let archiveQuery='',recordList=[],onlyRecent=false,archivePerson='';
const guidanceType='Guided records';
const recordNames=a=>unique((a.readings||[]).flatMap(m=>[m.id,...(m.group||[])]));
const recentIds=new Set(DATA.updates?.records||[]);
function recentControl(){
 if(!recentIds.size)return '';
 const count=art.filter(x=>recentIds.has(x.key)&&isPhoto(x)).length;
 return '<div class="archive-additions"><button type="button" data-act="recentOnly" aria-pressed="'+onlyRecent+'"><span aria-hidden="true">'+icon('check',14)+'</span>Recently added</button><span class="sub">'+recentIds.size+' new items, including '+count+' photos</span></div>'
}
function archiveFilters(){
 const list=['All','Photos','People in photos','Groups and places','Memorial photos',...(helpPictures.length?[helpType]:[]),...(art.some(x=>x.readings?.length)?[guidanceType]:[]),...unique(art.map(x=>x.type)).filter(n=>n!=='Photos'),...(linkedPhotos.length?['Photo links']:[])];
 const main=['All','Photos',guidanceType,'Yearbooks','Census','Newspapers','Birth index'].filter(i=>list.includes(i));
 const more=(id,front)=>{
  const categories=list.filter(i=>!front.includes(i)).sort((a,b)=>a.localeCompare(b));
  const active=categories.includes(archiveType);
  return '<select id="'+id+'" aria-label="More archive categories"'+(active?' class="solid"':'')+'><option disabled value="">More types</option>'+categories.map(k=>'<option'+(k===archiveType?' selected':'')+'>'+esc(k)+'</option>').join('')+'</select>'
 };
 return '<div class="filters archive-types">'+main.map(k=>b('archiveType:'+k,k,'',archiveType===k?'solid':'')).join('')+more('mobile-kind',main.slice(0,2))+more('desktop-kind',main)+'</div>'
}
function picturedFilter(){
 if(archiveType===guidanceType){
  const byPerson=new Map();
  for(const a of art){
   if(!a.readings||onlyRecent&&!recentIds.has(a.key))continue;
   for(const id of recordNames(a))byPerson.set(id,(byPerson.get(id)||0)+1);
  }
  if(!byPerson.has(archivePerson))archivePerson='';
  const options=[...byPerson].sort(([a],[b])=>P[a].name.localeCompare(P[b].name)).map(([id,n])=>{
   return '<option value="'+esc(id)+'"'+(archivePerson===id?' selected':'')+'>'+esc(P[id].name)+' ('+n+')</option>'
  });
  return '<label class="pictured-filter">'+icon('focus',17)+'<span>Find on the page</span><select id="pictured" aria-label="Find a person in guided records"><option value="">Everyone ('+byPerson.size+')</option>'+options.join('')+'</select></label>'
 }
 if(!['Photos','People in photos'].includes(archiveType)){archivePerson='';return ''}
 const counts=new Map();
 for(const a of art){
  if(!isPhoto(a)||a.context||onlyRecent&&!recentIds.has(a.key))continue;
  for(const id of subjectIds(a)){
   const count=counts.get(id)||[0,0];count[unsurePosition(a,id)?1:0]++;counts.set(id,count)
  }
 }
 if(!counts.has(archivePerson))archivePerson='';
 const ids=[...counts.keys()].sort((a,b)=>P[a].name.localeCompare(P[b].name)||year(P[a].born).localeCompare(year(P[b].born)));
 const options=ids.map((id,i)=>{
  const [known,possible]=counts.get(id),p=P[id],extra=[ids[i-1],ids[i+1]].some(j=>P[j]?.name===p.name)?life(p):'';
  const label=ends([p.name,extra])+' ('+(known+possible)+')';
  return '<option value="'+esc(id)+'"'+(archivePerson===id?' selected':'')+'>'+esc(label)+'</option>'
 });
 return '<label class="pictured-filter">'+icon('focus',17)+'<span>Find in photos</span><select id="pictured" aria-label="Find someone in photographs"><option value="">Everyone pictured ('+ids.length+')</option>'+options.join('')+'</select></label>'
}
function archive(){
 const total=art.length+linkedPhotos.length;
 if(archiveType!==helpType)helpPerson='';
 const searchField=field('recordquery','Search by name, date or place');
 const intro=archiveType===helpType
  ?heading('Family archive · '+helpPictures.length+' photographs','Who do you recognize?','Open a photo to place a name. A roster can tell us who was on a team, but not where someone sat.',searchField)
  :archiveType===guidanceType?heading('Family archive','Guided records','Choose a relative to open a marked passage. On maps, select a family to find their district.',searchField)
  :heading(total+' items','Family archive','Open a record to see the source and the people it mentions.',searchField);
 page(intro+archiveFilters()+picturedFilter()+(archiveType===helpType?'':recordScope.controls('record',[...art,...linkedPhotos].map(a=>a.date)))+(archiveType===helpType?helpControls():'<div class="archive-extras">'+recentControl()+schoolDays.entry()+recordingEntry()+recordPair.entry()+notebook.archive()+helpEntry()+'</div>')+'<div class="record-count sub" role="status"></div><div class="archive"></div>');
 for(const menu of [$('#mobile-kind'),$('#desktop-kind')]){
  if(!menu.classList.contains('solid'))menu.value='';
  menu.onchange=()=>{actions.archiveType(menu.value);$('#'+menu.id)?.focus({preventScroll:true})}
 }
 bindPhotoHelp();const input=$('#recordquery');input.value=archiveQuery;
 const persons=$('#pictured');
 if(persons)persons.onchange=()=>{archivePerson=persons.value;input.oninput()};
 input.oninput=()=>{
  archiveQuery=input.value;const words=termsFor(archiveQuery);
  recordList=art.map((_,i)=>i).filter(i=>{
   const x=art[i];
   if(archiveType===helpType){const q=x.inquiry;return !!q&&(!helpPerson||helpPerson===q.about)&&match([P[q.about].name,q.title,q.question,x.title,x.date,x.text,x.city].join(' '),archiveQuery)}
   if(!recordScope.inPeriod(x.date)||recordScope.selected()&&!x.ids.some(recordScope.inFamily))return false;
   if(archiveType===guidanceType){
    if(!x.readings||archivePerson&&!recordNames(x).includes(archivePerson))return false
   }else if(archivePerson&&!isPictured(x,archivePerson))return false;
   return (!onlyRecent||recentIds.has(x.key))&&(archiveType==='All'||archiveType===guidanceType||archiveType===x.type||archiveType==='Yearbooks'&&x.school?.group==='Yearbooks'||archiveType==='Photos'&&isPhoto(x)||archiveType==='People in photos'&&isPhoto(x)&&!x.context||archiveType==='Groups and places'&&isPhoto(x)&&x.context&&!x.inscription||archiveType==='Memorial photos'&&x.inscription)&&(archiveType==='People in photos'?wordMatch(cleanWords([x.title,x.text,x.date,x.credit,x.city,...subjectIds(x).map(j=>publicNames(P[j]))].join(' ')),words):containsTerms(x,words,()=>[x.title,x.text,x.date,x.credit,x.city,...(x.readings||[]).map(v=>v.label),x.school?.school,x.school?.book,x.school?.edition,...(x.school?.also||[]),...(x.indexEntry?.fields||[]),...x.ids.map(j=>publicNames(P[j]))].join(' ')))
  });
  const extra=onlyRecent||archivePerson?[]:linkedPhotos.filter(x=>['Photo links','All','Photos'].includes(archiveType)&&recordScope.inPeriod(x.date)&&x.people.some(i=>recordScope.inFamily(i))&&containsTerms(x,words,()=>[guideNames(x,publicNames),x.date,x.title,x.caption,x.credit,x.city,x.position].join(' ')));
  if(archiveType===helpType)recordList.sort((a,b)=>art[a].inquiry.order-art[b].inquiry.order);
  if(onlyRecent&&archiveType==='All')recordList.sort((a,b)=>Number(isPhoto(art[b]))-Number(isPhoto(art[a])));
  if(archivePerson)recordList.sort((a,b)=>Number(unsurePosition(art[a],archivePerson))-Number(unsurePosition(art[b],archivePerson))||sortDate(art[a].date)-sortDate(art[b].date));
  let shown=recordList.concat(extra);
  if(archiveType!==helpType&&recordScope.sorted()){
   const dates=new Map(shown.map(v=>{const d=typeof v==='number'?art[v].date:v.date;return [v,asYear(d)&&sortDate(d)]}));
   shown.sort((x,y)=>recordScope.compare(dates.get(x),dates.get(y)));
   recordList=shown.filter(v=>typeof v==='number')
  }
  const count=shown.length;
  let line=archiveType===helpType?count+' '+(count===1?'photograph':'photographs'):count+' of '+total+' items';
  if(archiveType===guidanceType){
   line=count+(count===1?' record':' records')+(archivePerson?' for '+first(P[archivePerson]):'')
  }else if(archivePerson){
   const n=recordList.filter(i=>photoFor(art[i],archivePerson)).length;
   line=ends([n+' '+(n===1?'photo':'photos')+' of '+first(P[archivePerson]),count>n?(count-n)+' possible':''])
  }
  $('.record-count').innerHTML=count===total&&!recordScope.active()&&!archiveQuery?'':esc(line)+' '+b('resetArchive','Clear filters','x','choice');
  streamList($('.archive'),shown,i=>{
   if(typeof i!=='number')return openPhotoLink(i,true);
   if(archiveType===helpType)return helpCard(i);
   const x=art[i];
   const names=x.readings?[x.readings.length===1?x.readings[0].label:x.readings.length+(x.type==='Maps'?' map details':' highlights')]:isPhoto(x)&&!x.inscription?subjectIds(x).map(id=>(unsurePosition(x,id)?'Possible · ':'')+P[id].name):[];
   return b((archivePerson?'picturedRecord:':'artifact:')+i,'<img loading="lazy" data-asset="'+x.img+'" alt=""><div class="kicker">'+esc(ends([x.date,x.city]))+'</div><h3>'+esc(x.title)+'</h3>'+(names.length?'<span class="archive-names">'+icon('focus',15)+esc(names.join(', '))+'</span>':''),'','artifact'+(isPhoto(x)?' photograph':'')) 
  },'<p>No records found. Try another spelling or date.</p>',0,36)
 };
 recordScope.bind('record',input.oninput);
 input.oninput()
}
function picturedRecord(i){
 artifact(+i,recordList);
 if(archivePerson)findFace(archivePerson,true)
}
let viewerIds=[];
function openAlbum(i){
 const filter=$('#picture-subject')?.value;
 const album=familyAlbum(P[current]),photos=album.subjects;
 const filtered=picturesFrom(album,filter,$('#picture-year')?.value).flatMap(s=>s.images.filter(a=>!a.external).map(a=>recordByKey.get(a.key)));
 const range=filtered.includes(i)?filtered:photos.flatMap(s=>s.images.filter(a=>!a.external).map(a=>recordByKey.get(a.key)));
 artifact(i,range)
}
function focusPhoto(key){
 const [num,id,view]=key.split('~');
 const i=+num;
 if(!art[i]||!P[id])return;
 // A name can open a photo directly from a book, a saved item or a
 // shared link. In those cases the current profile need not be related.
 const item=art[i];
 const match=pid=>pid&&P[pid]&&familyAlbum(P[pid]).choices.find(s=>s.id===id&&s.images.includes(item));
 const group=match(current)||(id!==current&&match(id));
 let sequence;
 if(group){
  const y=$('#picture-year')?.value;
  const chosen=$('#picture-subject')?.value;
  const inAlbum=panel.contains(document.activeElement)&&document.activeElement.closest('#family-gallery');
  sequence=y&&(!chosen||chosen===id)&&photoYear(item)===y&&inAlbum?group.images.filter(a=>photoYear(a)===y):group.images
 }
 else if(isPictured(item,id)&&unsurePosition(item,id))
  sequence=(recordIndex.get(id)||[]).filter(a=>isPictured(a,id)&&unsurePosition(a,id));
 else if(isPhoto(item)&&photoFor(item,id))
  sequence=(recordIndex.get(id)||[]).filter(a=>isPhoto(a)&&photoFor(a,id));
 const range=(sequence||[]).map(a=>recordByKey.get(a.key)).filter(Number.isInteger);
 artifact(i,range.includes(i)?range:[i]);
 findFace(view?id+'~'+view:id,true)
}
function readHere(value){
 const [i,id]=value.split('~'),item=art[+i];
 if(!item||!P[id])return;
 const ids=(recordIndex.get(id)||[]).filter(a=>subjectView(a,id)&&a.readings).map(a=>recordByKey.get(a.key));
 if(!ids.includes(+i))return;
 ids.sort((i,j)=>sortDate(art[i].date)-sortDate(art[j].date));
 artifact(+i,ids);
 findFace(id,true)
}
function stepRecord(dir){
 if(tagDraft||writingLabels)return;
 const ids=viewerIds;
 if(ids.length<2)return;
 const active=selectedView(art[recordNumber]);
 const index=ids[(ids.length+ids.indexOf(recordNumber)+dir)%ids.length];
 artifact(index,ids,$('#viewer')?.classList.contains('expanded'));
 relatedView(active,art[index])
}
let pictureZoom,recordNumber;
// Keep source coordinates unchanged so every labeled region follows a quarter-turn.
let imageTurns=0, imageFitted=null;
function imageSpace(a,box=[0,0,1,1]){
 let [x,y,w,h]=box,W=a.w,H=a.h;
 for(let j=0;j<imageTurns;j++){
  [x,y,w,h]=[y,1-x-w,h,w];
  [W,H]=[H,W]
 }
 return [x*W,y*H,w*W,h*H]
}
function fitPicture(turn=false){
 const a=art[recordNumber],svg=$('#photo'),sheet=$('#scan-sheet');
 if(!a||!sheet||!svg)return;
 d3.select(svg).interrupt();
 if(turn)imageTurns=(imageTurns+1)%4;
 const moves=['','translate(0 '+a.w+') rotate(-90)','translate('+a.w+' '+a.h+') rotate(180)','translate('+a.h+' 0) rotate(90)'];
 sheet.setAttribute('transform',moves[imageTurns]);
 const strap=$('#viewer.expanded .wide-labels');
 pictureZoom=viewport(svg,$('#negative'),imageSpace(a),0,[strap?57:8,svg.clientHeight<470?61:79]);
 imageFitted=d3.zoomTransform(svg);
 const person=selectedView(a);
 if(person)locate(true,zoomArea(person));
 else if(svg.dataset.region==='yes'&&a.region)locate(true);
 if(svg.dataset.region==='yes'||person)imageFitted=d3.zoomTransform(svg)
 if(strap)keepPhotoNameVisible()
}
function portraitArea(position){
 const [x,y,w,h]=position,u=Math.max(w,Math.min(.88,w*1.89)),v=Math.max(h,Math.min(.88,h*1.89));
 return [Math.max(0,Math.min(1-u,x+(w-u)/2)),Math.max(0,Math.min(1-v,y+(h-v)/2)),u,v]
}
function expandPicture(expand=!$('#viewer')?.classList.contains('expanded')){
 const view=$('#viewer');
 if(!view)return;
 const toggle=view.querySelector('[data-act="picexpand"]'),label=expand?'Show caption':'Enlarge viewer';
 view.classList.toggle('expanded',expand);
 toggle.innerHTML=icon(expand?'minimize-2':'expand');
 toggle.setAttribute('aria-label',label);toggle.title=label;
 toggle.setAttribute('aria-pressed',String(expand));
 fitPicture()
}
function resetPicture(){
 clearFace();
 $('#photo').dataset.region='no';
 fitPicture()
}
function recordURL(a,focus='',base=location.origin+'/'){
 const view=subjectView(a,focus),id=view?.id,which=view?.key.split('~')[1];
 const person=id&&P[id]?.ref&&!ownPosition(a,id)?'.'+P[id].ref+(which?'.'+which:''):'';
 return base+'#r-'+a.ref+person
}
async function shareRecord(){
 const a=art[recordNumber],bar=$('#viewer .share-note');
 if(!a?.ref||!bar)return;
 const view=selectedView(a),focus=view?.id;
 const url=recordURL(a,view?.key);
 if(navigator.share){
  try{await navigator.share({title:'The Ancestors',url});return}
  catch(e){if(e.name==='AbortError')return}
 }
 if(!bar.isConnected)return;
 bar.hidden=false;
 try{
  await navigator.clipboard.writeText(url);
  bar.textContent=(focus&&ownPosition(a,focus)?'Photo link copied. Your label stays on this device.':focus?'Highlight link copied.':'Link copied.')+' Relatives will need the family code.';
  setTimeout(()=>bar.hidden=true,5000)
 }catch{
  bar.innerHTML='Copy this private link. Send the family code separately.<input aria-label="Private link" readonly value="'+esc(url)+'">';
  bar.querySelector('input').select()
 }
}
function bindPicture(i){
 const item=art[i],svg=$('#photo'),img=svg.querySelector('image'),save=$('#save-scan');
 function ready(){
  const href=img.getAttribute('href');
  if(!href||!href.startsWith('blob:')&&!href.startsWith('data:'))return false;
  const type=item.mime||href.slice(5).split(';')[0];
  const ext=({'image/jpeg':'jpg','image/webp':'webp','image/png':'png','image/avif':'avif','image/gif':'gif'})[type]||'jpg';
  save.href=href;
  save.download=[year(item.date),item.title].filter(Boolean).join(' - ').replace(/[^\p{L}\p{N} ,.’_-]/gu,'').trim().slice(0,112)+'.'+ext;
  save.hidden=false;return true
 }
 if(!ready()){
  const changes=new MutationObserver(()=>{if(ready()||!svg.isConnected)changes.disconnect()});
  changes.observe(img,{attributes:true,attributeFilter:['href']});
 }
 // Swipe the caption or the fitted image to turn a page. Keep panning available when zoomed in.
 const picture=$('.picture'),notes=$('.notes');
 const fitted=()=>{const t=d3.zoomTransform(svg),initial=imageFitted;return Math.abs(t.k-initial.k)<.0001&&Math.abs(t.x-initial.x)<2&&Math.abs(t.y-initial.y)<2};
 let start=null;
 function begin(e){
  const touch=e.touches[0];
  if(e.touches.length!==1||e.target.closest('a,button,input,select')||e.currentTarget===picture&&!fitted()){start=null;return}
  start={x:touch.clientX,y:touch.clientY,time:performance.now()}
 }
 function end(e){
  const first=start;start=null;
  if(!first||!e.changedTouches.length||e.touches.length||performance.now()-first.time>650)return;
  const dx=e.changedTouches[0].clientX-first.x,dy=e.changedTouches[0].clientY-first.y;
  if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*2&&viewerIds.length>1)stepRecord(dx<0?1:-1)
 }
 for(const node of [picture,notes]){
  node.addEventListener('touchstart',begin,{passive:true,capture:true});
  node.addEventListener('touchend',end,{passive:true,capture:true});
  node.addEventListener('touchcancel',()=>start=null,{passive:true,capture:true});
 }
}
function earlierScans(a){
 if(!a.earlierScans?.length)return '';
 const prints=a.earlierScans.map(s=>'<figure><img data-asset="'+esc(s.img)+'" alt="'+esc('Earlier scan of '+a.title)+'" width="'+s.w+'" height="'+s.h+'"><figcaption>'+esc(s.credit)+(s.url?link('Earlier source',s.url):'')+'</figcaption></figure>');
 return '<details class="earlier-scans"><summary>'+icon('images',18)+'<span>'+(prints.length===1?'Earlier scan':'Earlier scans')+'</span>'+icon('chevron-down',15)+'</summary>'+prints.join('')+'</details>'
}
// The family name people know can differ from a recorded name. Keep
// the profile, a faithful index transcription and competing accounts together.
const evidence=(()=>{
 let deck=[],home=null;
 const armyFields=['Name','Date code (DDMMYY)','Station code','Birth year (YY)','Nativity code','Residence code','Grade as entered','Branch as entered','Civilian occupation code'];
 const pick=id=>art[recordByKey.get(P[id]?.indexKey)];
 function profileLink(p){
  const a=pick(p.id),c=a?.indexEntry;
  const controls=c?[b('showIndex:'+p.id,c.evidence?.length?'Compare birth records':c.conflict?'Review possible birth entry':'Ohio birth index','file-text','choice')]:[];
  for(const item of recordIndex.get(p.id)||[]){
   const entry=item.indexEntry;
   if(!entry||item===a)continue;
   const text=entry.kind==='service'?'Service dates':entry.kind==='army'?(entry.caution?'Possible Army entry':'Army entry'):entry.kind==='marriage'?'Marriage index':'';
   if(text)controls.push(b('seeIndex:'+recordByKey.get(item.key),text,'file-text','choice'))
  }
  return controls.length?'<div class="index-action">'+controls.join('')+'</div>':''
 }
 function openIndex(id){return showRecord(pick(id))}
 function showRecord(a){
  if(!a?.indexEntry)return;
  const start=recordByKey.get(a.key);
  const proof=(a.indexEntry.evidence||[]).map(x=>recordByKey.get(x.key));
  home=start;
  deck=unique([start,...proof].map(i=>i==null?null:String(i))).map(Number);
  artifact(start,deck)
 }
 function read(n){
  const a=art[recordNumber],row=a.indexEntry?.evidence?.[+n];
  if(!row||!recordByKey.has(row.key))return;
  const dest=recordByKey.get(row.key);
  if(a!==art[home]||viewerIds!==deck){
   home=recordNumber;
   deck=[home,...new Set(a.indexEntry.evidence.map(q=>recordByKey.get(q.key)).filter(j=>j!=null))]
  }
  artifact(dest,deck);
  if(row.focus)findFace(row.focus,true)
 }
 function show(a,inset){
  if(viewerIds===deck&&home!=null&&a!==art[home]){
   if(home!==recordNumber)inset.insertAdjacentHTML('afterbegin',b('backIndex',({army:'Back to Army entry',service:'Back to service record',marriage:'Back to marriage entry'})[art[home]?.indexEntry?.kind]||'Back to birth entry','chevron-left','atlas-back'));
  }
  if(!a.indexEntry)return;
  const entry=a.indexEntry,save=$('#save-scan');
  save.title='Save index extract as PNG';save.setAttribute('aria-label',save.title);
  const source=inset.querySelector('a.source');
  const special=entry.kind==='service'||entry.kind==='marriage';
  const military=entry.kind==='army';
  const labels=special?entry.headings:military?armyFields.slice(0,entry.fields.length):['State file number','Child’s first name','Middle name','Last name','Suffix','Sex','Mother’s maiden name','Date of birth','City of birth'];
  const rows=labels.map((l,i)=>'<div><dt>'+esc(l)+'</dt><dd>'+esc(military?entry.fields[i].replaceAll(' ',' ')||'—':entry.fields[i]||'—')+'</dd></div>').join('');
  const proof=(entry.evidence||[]).map(({key,label,text,url},j)=>{
   const mark='<span><strong>'+esc(label)+'</strong><span>'+esc(text)+'</span></span>';
   if(key&&recordByKey.has(key))return b('evidenceRead:'+j,mark+icon('chevron-right',17),'','proof-line');
   if(url)return '<a class="proof-line" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+mark+icon('arrow-up-right',17)+'</a>';
   return '<div class="proof-line">'+mark+'</div>'
  }).join('');
  const proofBlock=proof?'<section class="proof-set"><h3>Compare the records</h3>'+proof+'</section>':'';
  if(special){
   const service=entry.kind==='service';
   const fields='<details class="indexed-fields"><summary>See the selected fields</summary><dl>'+rows+'</dl>'+
    '<div class="sub">'+esc(entry.part)+' · Row '+entry.line.toLocaleString('en-US')+(service?', counting the header.':' from the state file.')+' A dash marks an empty field.</div>'+
    b('saveRow','Save selected fields','download','choice')+'</details>';
   const note=service?'The VA index lists dates for up to three periods of service. They may cover only part of a career. The dates alone do not establish a posting, rank or deployment.':'This reading copy shows two names, the marriage date and the county in the Texas index. A certified marriage record is held separately by the county.';
   source.insertAdjacentHTML('beforebegin',proofBlock+fields+'<p class="sub">'+esc(note)+'</p>');
   source.innerHTML=(service?'View the VA index collection':'Open Texas marriage indexes')+icon('arrow-up-right',14);
   return
  }
  if(military){
   const references=(entry.notes||[]).map(([label,url])=>link(label,url)).join('');
   const copy='<details class="indexed-fields"><summary>See the Army codes</summary><dl>'+rows+'</dl>'+
    '<div class="sub">Record '+entry.line.toLocaleString('en-US')+' in ASNEF.FIN.DAT, counting from one. Blank spaces in the codes follow the National Archives file. Service numbers are omitted.</div>'+
    b('saveRow','Save selected fields','download','choice')+'</details>';
   source.insertAdjacentHTML('beforebegin',proofBlock+copy+
    '<p class="sub">This reading copy shows selected data from digitized Army cards. A date may mark enlistment, induction or reenlistment. It does not show a unit or overseas assignment.</p>'+
    '<div class="army-docs">'+references+link('Full data file · 185 MB ZIP',entry.link)+'</div>');
   source.innerHTML='Open National Archives catalog'+icon('arrow-up-right',14);
   return
  }
  source.insertAdjacentHTML('beforebegin',proofBlock+'<details class="indexed-fields"><summary>See the original fields</summary><dl>'+rows+'</dl><div class="sub">Row '+entry.line.toLocaleString('en-US')+', counting the header. A dash marks an empty field.</div>'+b('saveRow','Save row as CSV','download','choice')+' '+link('Full '+esc(entry.part.replace('-','–'))+' CSV'+(entry.mb?' · '+entry.mb+' MB':''),entry.link)+'</details><p class="sub">This image is a reading copy of a public index entry. The original birth certificate is held separately.</p>');
  source.innerHTML='View index collection'+icon('arrow-up-right',14)
 }
 function exportRow(){
  const e=art[recordNumber]?.indexEntry;if(!e)return;
  const header='STATE FILE NUMBER,CHILD FIRST NAME,CHILD MIDDLE NAME,CHILD LAST NAME,CHILD SUFFIX,CHILD SEX,MOTHER MAIDEN NAME,DATE OF BIRTH,CITY OF BIRTH';
  const military=e.kind==='army';
  const special=e.kind==='service'||e.kind==='marriage';
  function csvLine(values){
   return values.map(v=>{
    const cell=String(v??'').replaceAll('"','""');
    return '"'+(/^[\s]*[=+@-]/.test(cell)?"'":'')+cell+'"'
   }).join(',')+'\r\n'
  }
  const csv=special?csvLine(e.headings)+csvLine(e.fields):military?armyFields.slice(0,e.fields.length).join(',')+'\r\n'+e.fields.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')+'\r\n':header+'\r\n'+e.fields.join(',')+'\r\n';
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=special?(e.kind==='service'?'VA-service-':'Texas-marriage-')+e.line+'.csv':military?'Army-entry-'+e.line+'.csv':'Ohio-birth-index-'+e.fields[0]+'.csv';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)
 }
 return {profileLink,show,actions:{showIndex:openIndex,seeIndex:n=>showRecord(art[+n]),evidenceRead:read,backIndex:()=>{if(home!=null&&viewerIds===deck)artifact(home,deck)},saveRow:exportRow}}
})();

function artifact(i,ids=null,expanded=false){
 viewerIds=ids||(tab==='archive'&&panel.hidden&&recordList.includes(i)?recordList:art.map((_,idx)=>idx));
 let a=art[i];recordNumber=i;tagDraft=null;
 pop.className='viewer';pop.innerHTML='<div id="viewer"><div class="picture"><span class="scan-status" '+(window.preparePrint?'':'hidden')+' role="status">Loading image…</span><svg class="canvas" id="photo"><g id="negative"><g id="scan-sheet"><image data-asset="'+a.img+'" width="'+a.w+'" height="'+a.h+'"/></g></g></svg><div id="on-picture-name" role="status" hidden></div>'+fullPhotoNames(a)+'<div class="view-size">'+b('picexpand','','expand','round','Enlarge viewer')+b('closepop','','x','round exit-picture','Close image')+'</div><div class="tools">'+b('prev','','chevron-left','square','Previous record')+b('picout','','minus','square','Zoom out')+b('picfit','','scan','square','Fit image')+b('picin','','plus','square','Zoom in')+b('turn','', 'rotate-ccw','square','Rotate left')+b('next','','chevron-right','square','Next record')+'</div></div><div class="notes"><div class="bar"><span class="kicker">'+(viewerIds.indexOf(i)+1)+' / '+viewerIds.length+' · '+esc(a.type)+'</span><a class="save-scan" id="save-scan" title="Save original image" aria-label="Save original image" hidden>'+icon('download',17)+'<span>Save</span></a>'+(a.ref?b('shareRecord','','share-2','round share-record',isPhoto(a)?'Share photograph':'Share record'):'')+b('closepop','','x','round','Close')+'</div><div role="status" class="share-note" hidden></div><div class="inset"><div class="sub">'+esc(ends([a.date,a.city]))+'</div><h2>'+esc(a.title)+'</h2>'+labelsForRecord(a)+'<p>'+esc(a.text)+'</p>'+(a.region&&!a.excerpt&&!(isPhoto(a)&&!subjectIds(a).length&&a.regionLabel)?b('locate',esc(a.regionLabel||(a.previewRegion?'Find photograph':'Find the family')),'focus','pill'):'')+(a.previewRegion&&a.region?b('picfit','Full page','scan','pill full-page'):'')+'<p class="sub">'+esc(a.credit)+'</p>'+link('View original source',a.url)+companions.links(i)+storyShelf.atSource(a)+(a.ids.length?'<h4>'+'Related profiles'+'</h4>'+a.ids.filter(id=>P[id]).map(id=>row(id,isPhoto(a)?(isPictured(a,id)?(unsurePosition(a,id)?'Possible identification':groupLabel(a,id)?'Named in the group caption':'Pictured'):a.inscription&&a.faces?.[id]?'Named on the marker':'Related to this record'):'')).join(''):'')+'</div></div></div>';
 pop.querySelector('.notes .inset').insertAdjacentHTML('beforeend','<div class="archive-bookmark">'+bookmarks.record(a)+'<small id="bookmark-status" role="status"></small></div>');
 if(viewerIds===placeSlides&&mapReturn)pop.querySelector('.notes .inset').insertAdjacentHTML('afterbegin',b('resumeTown','Back to place','chevron-left','atlas-back'));
 const backToEdition=archiveNews.returnLink(viewerIds);
 if(backToEdition)pop.querySelector('.notes .inset').insertAdjacentHTML('afterbegin',backToEdition);
 evidence.show(a,pop.querySelector('.notes .inset'));
 pop.querySelector('.notes .inset h2').insertAdjacentHTML('afterend',recordPair.button(a));
 const fromRecord=companions.controls(viewerIds);
 if(a.printSides)pop.querySelector('.notes .inset h2').insertAdjacentHTML('afterend',companions.sheets(a));
 if(a.earlierScans)pop.querySelector('.notes .inset .source')?.insertAdjacentHTML('afterend',earlierScans(a));
 if(fromRecord)pop.querySelector('.notes .inset').insertAdjacentHTML('afterbegin',fromRecord);
 const toSchool=schoolDays.returnLink(viewerIds);
 if(toSchool)pop.querySelector('.notes .inset').insertAdjacentHTML('afterbegin',toSchool);
 if(viewerIds===lookupRange)pop.querySelector('.notes .inset').insertAdjacentHTML('afterbegin',returnSearch());
 if(!pop.open)pop.showModal();pop.scrollTop=0;
 imageTurns=a.turns||0;
 if(viewerIds.length===1)pop.querySelectorAll('[data-act="prev"],[data-act="next"]').forEach(el=>el.hidden=true);
 $('#photo').setAttribute('aria-label',a.title);
 $('#photo').setAttribute('role','img');
 $('#photo').dataset.region=a.previewRegion&&a.region&&!(a.inquiry&&tab==='archive'&&archiveType===helpType&&viewerIds===recordList)?'yes':'no';
 expandPicture(expanded);
 bindPicture(i);bindSubjects(a,$('#photo'));
}
function locate(instant=false,bounds=null){
 if(!bounds)clearFace();
 const a=art[recordNumber],svg=$('#photo'),g=$('#negative');
 if(!a||!(bounds||a.region)||!svg||!g)return;
 if(!bounds)svg.dataset.region='yes';
 const [x,y,w,h]=imageSpace(a,bounds||a.region);
 const top=bounds?($('#viewer.expanded .wide-labels')?57:35):6,foot=svg.clientHeight<470?61:76;
 const scale=Math.min((svg.clientWidth-14)/w,Math.max(32,svg.clientHeight-top-foot)/h);
 let t=d3.zoomIdentity.translate(svg.clientWidth/2-(x+w/2)*scale,(svg.clientHeight+top-foot)/2-(y+h/2)*scale).scale(scale);
 let target=d3.select(svg).interrupt();
 if(instant!==true&&!matchMedia('(prefers-reduced-motion: reduce)').matches)target=target.transition().duration(290);
 target.call(pictureZoom.behavior.transform,t)
}
// Each occurrence stays attached to its profile. A shared document belongs
// in one place gallery even when several people appear on the same sheet.
let mapIndex=null,mapResults=null,mapReturn=null,placeSlides=[];
function atlasFold(value){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
}
function atlasLocation(s){
 if(!s||/^(?:home|away|neutral(?: court)?|tba)$/i.test(s))return '';
 return DATA.placeNames?.[s]||s
}
function gazetteer(){
 if(mapIndex)return mapIndex;
 const groups=new Map();
 function group(name){
  if(!groups.has(name))groups.set(name,{name,point:DATA.coords[name],events:[],scans:[]});
  return groups.get(name)
 }
 for(const event of calendarIndex()){
  const i=recordByKey.get(event.key),doc=art[i];
  const loc=atlasLocation(event.loc)||(!event.game&&event.kind==='Records'?atlasLocation(doc?.city):'');
  if(!loc)continue;
  const g=group(loc);
  g.events.push({event,i,year:event.y,terms:atlasFold(ends([event.person,event.when,event.title,event.text,event.loc,event.game?.opponent,event.game?.team]))})
 }
 art.forEach((a,i)=>{
  const loc=atlasLocation(a.city);
  if(!loc)return;
  group(loc).scans.push({i,year:asYear(a.date),terms:atlasFold(ends([a.title,a.date,a.city,a.text,a.ids.map(id=>P[id]?.name).join(' ')]))})
 });
 mapIndex=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'en'));
 mapIndex.forEach((g,index)=>{
  g.index=index;
  g.search=atlasFold(g.name);
  g.scans.sort((a,b)=>sortDate(art[a.i].date)-sortDate(art[b.i].date));
  g.years=[...g.events,...g.scans].map(o=>o.year).filter(Boolean).sort((a,b)=>a-b)
 });
 return mapIndex
}
function mapTally(rows){
 if(rows.length&&rows[0].volumes)return townBookTally(rows);
 let events=0,records=0;
 for(const g of rows){events+=placeEntries(g).length;records+=g.scans.length}
 return ends([events?yearCount(events):'',records?records.toLocaleString('en-US')+(records===1?' record':' records'):''])
}
function placeYears(g){
 const yrs=g.years;
 return yrs.length?yrs[0]+(yrs.at(-1)===yrs[0]?'':'–'+yrs.at(-1)):'Undated'
}
function places(){
 const all=gazetteer(),years=Array.from(new Set(all.flatMap(g=>g.years))).sort((a,b)=>a-b);
 const start=years[0],end=years.at(-1);
 stage.innerHTML='<svg class="canvas" id="map" aria-label="Locations in family history" style="background:var(--water,#e3ebea)"><g id="land"></g><g id="marks"></g></svg>'+
 '<div class="floating mapControl"><div class="hflex">'+b('play','','play','round','Play places through time')+
 '<input type="range" id="when" aria-label="Show events through year" min="'+start+'" max="'+end+'" value="'+end+'"><button id="through" data-act="allYears">All years</button>'+
 b('placeList','<span>Places</span>','list','place-open','Find a place or person')+'</div></div>'+
 '<button id="map-summary" class="floating" data-act="placeList">'+icon('search',15)+'<span></span></button>';
 const svg=$('#map'),w=svg.clientWidth,h=svg.clientHeight,input=$('#when');
 const geo=d3.geoMercator().scale(235).translate([740,480]),path=d3.geoPath(geo),c=DATA.world,us=DATA.states;
 $('#land').innerHTML='<path d="'+path(topojson.feature(c,c.objects.land))+'" fill="var(--paper)"/><path d="'+path(topojson.mesh(c,c.objects.countries,(a,b)=>a!==b))+'" stroke="var(--hair)" vector-effect="non-scaling-stroke" fill="none"/><path d="'+path(topojson.mesh(us,us.objects.states,(a,b)=>a!==b))+'" stroke="var(--hair)" vector-effect="non-scaling-stroke" fill="none"/>';
 const points=all.map(g=>g.point?geo(g.point):null),xy=points.filter(Boolean);
 const [x,X]=d3.extent(xy,p=>p[0]),[y,Y]=d3.extent(xy,p=>p[1]);
 const top=$('.mapControl').getBoundingClientRect().bottom+46,btm=$('#dock').getBoundingClientRect().top-18;
 const middle=btm>top?(top+btm)/2:h/2;
 const baseScale=Math.max(.12,Math.min((w-83)/(X-x+28),Math.max(95,btm-top-51)/(Y-y+28)));
 const centre=(nx,ny,k)=>d3.zoomIdentity.translate(w/2-nx*k,middle-ny*k).scale(k);
 const base=centre((x+X)/2,(y+Y)/2,baseScale);
 let trans=base,shown=all,frame=null;
 function update(){
  frame=null;
  const clusters=[],bySquare=new Map();
  const cell=(u,v)=>Math.floor(u/46)+','+Math.floor(v/46);
  for(let g of shown){
   if(!points[g.index])continue;
   let [u,v]=trans.apply(points[g.index]);
   if(u<-66||u>w+66||v<-60||v>h+60)continue;
   let found=null;
   for(let i=-1;i<=1&&!found;i++)for(let j=-1;j<=1&&!found;j++){
    const near=bySquare.get(cell(u+46*i,v+46*j));
    if(near)found=near.find(m=>(m.u-u)**2+(m.v-v)**2<2116)
   }
   if(!found){
    found={u,v,items:[],count:0};clusters.push(found);
    let key=cell(u,v);
    if(!bySquare.has(key))bySquare.set(key,[]);
    bySquare.get(key).push(found)
   }
   found.items.push(g);
   found.count+=placeEntries(g).length||g.scans.length
  }
  let html='';
  clusters.sort((a,b)=>b.count-a.count);
  const labels=[];
  for(const [i,m] of clusters.entries()){
   m.items.sort((a,b)=>(b.events.length+b.scans.length)-(a.events.length+a.scans.length));
   const item=m.items[0],first=item.name.split(',')[0],others=m.items.length-1;
   const title=first+(others?' +'+others:'');
   const r=Math.min(24,12+Math.sqrt(m.count)*1.55);
   const edge=Math.min(119,3.8*title.length+6);
   const ly=m.v+r+18,lx=Math.max(edge,Math.min(w-edge,m.u));
   const crowded=labels.some(([px,py,ex])=>Math.abs(lx-px)<edge+ex&&Math.abs(ly-py)<22)||clusters.some(q=>q!==m&&Math.abs(ly-q.v)<28&&Math.abs(lx-q.u)<edge+22);
   const a11y=ends([item.name,others?others+(others===1?' other place':' other places'):'',mapTally(m.items)]);
   html+='<g class="pin" role="button" tabindex="0" aria-label="'+esc(a11y)+'" data-act="cluster:'+i+'" transform="translate('+m.u+','+m.v+')"><title>'+esc(a11y)+'</title><circle r="'+r+'" fill="#314e43" stroke="#fffdf7" stroke-width="2"/><text text-anchor="middle" fill="white" y="4" font-size="'+(m.count>=10000?11:12)+'">'+m.count+'</text>'+
   (!crowded?'<text x="'+(lx-m.u)+'" y="'+(ly-m.v)+'" text-anchor="middle" class="maptext">'+esc(title)+'</text>':'')+'</g>';
   if(!crowded)labels.push([lx,ly,edge])
  }
  $('#marks').innerHTML=html;stage.clusters=clusters;
 }
 function showYear(){
  const yr=+input.value;
  $('#through').textContent=yr===end?'All years':yr;
  shown=yr===end?all:all.flatMap(g=>{
   if(!g.years.length||g.years[0]>yr)return [];
   const thru=e=>e.year&&e.year<=yr;
   return [{...g,events:g.events.filter(thru),scans:g.scans.filter(thru),years:g.years.filter(y=>y<=yr)}]
  });
  stage.placeList=shown;
  $('#map-summary span').textContent=shown.length.toLocaleString('en-US')+(shown.length===1?' place':' places')+' · '+yearCount(shown.reduce((n,g)=>n+placeEntries(g).length,0));
  update()
 }
 const zoom=d3.zoom().scaleExtent([Math.min(.12,baseScale),1300]).on('zoom',e=>{
  trans=e.transform;$('#land').setAttribute('transform',trans);$('#zoom').textContent=Math.round(trans.k/baseScale*100)+'%';
  if(!frame)frame=requestAnimationFrame(()=>{if(svg.isConnected)update()})
 });
 const sel=d3.select(svg).call(zoom).call(zoom.transform,base);
 const move=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?sel.interrupt():sel.transition().duration(365);
 zoomApi=n=>n?move().call(zoom.scaleBy,n):move().call(zoom.transform,base);
 stage.recenter=t=>sel.call(zoom.transform,t);
 stage.fly=i=>{
  if(!points[i])return;
  const [nx,ny]=points[i];
  const k=Math.min(1100,Math.max(49,trans.k));
  move().call(zoom.transform,centre(nx,ny,k));
 };
 function stop(){
  clearInterval(timer);timer=null;
  const p=$('[data-act="play"]');if(p){p.innerHTML=icon('play');p.setAttribute('aria-label','Play places through time')}
 }
 stage.stopPlaces=stop;
 input.oninput=()=>{stop();showYear()};
 $('[data-act="play"]').onclick=()=>{
  if(timer){stop();return}
  if(+input.value===end)input.value=start;
  showYear();
  $('[data-act="play"]').innerHTML=icon('pause');$('[data-act="play"]').setAttribute('aria-label','Pause places');
  timer=setInterval(()=>{input.value=years.find(y=>y>+input.value)||end;showYear();if(+input.value===end)stop()},650)
 };
 $('[data-act="allYears"]').onclick=()=>{stop();input.value=end;showYear()};
 showYear()
}
function findBookTowns(groups,terms){
 const phrase=terms.join(' ');
 const exact=terms.length>1&&DATA.storyBooks?.some(q=>atlasFold(q.title)===phrase);
 return groups.flatMap(g=>{
  const extra=terms.filter(t=>!g.search.includes(t));
  const volumes=storyShelf.townBooks(g,exact?[]:extra).filter(v=>!exact||atlasFold(v.title)===phrase);
  if(!volumes.length)return [];
  const keys=new Set(volumes.flatMap(b=>b.rows.map(row=>row.item.key)));
  const scans=g.scans.filter(({i})=>keys.has(art[i].key));
  return [{...g,events:[],scans,years:scans.map(s=>s.year).filter(Boolean).sort((a,b)=>a-b),volumes}]
 })
}
function townBookTally(groups){
 const books=new Set(),chapters=new Set();
 for(const g of groups)for(const book of g.volumes){
  books.add(book.ref);
  for(const row of book.rows)chapters.add(row.key)
 }
 const total=(rows,one)=>rows.size.toLocaleString('en-US')+' '+one+(rows.size===1?'':'s');
 return ends([total(books,'book'),total(chapters,'chapter')])
}
function renderTownChapters(el,volumes,inBook,restore){
 const count=volumes.reduce((s,b)=>s+b.rows.length,0);
 const key=v=>v.rows.map(row=>row.text).join(' ');
 const detail=volumes.map(v=>[v,key(v)]);
 const hint='Chapters illustrated by records from this place. The location on a record can be different from where someone lived.';
 const input=volumes.length>5?'<label class="map-filter">'+icon('search',18)+'<input type="search" id="atlas-book-filter" placeholder="Title, person or record" aria-label="Search these books"></label>':'';
 el.className='atlas-books';
 el.innerHTML='<p class="atlas-hint">'+hint+'</p>'+input+'<div class="atlas-book-count sub" role="status"></div><div class="atlas-book-list"></div>';
 const list=el.querySelector('.atlas-book-list'),size=el.querySelector('.atlas-book-count');
 const find=el.querySelector('input');
 function display(){
  const terms=atlasFold(find?.value).split(' ').filter(Boolean);
  const phrase=terms.join(' ');
  const exact=terms.length>1?detail.filter(([v])=>atlasFold(v.title)===phrase):[];
  const match=exact.length?exact:detail.filter(([,text])=>terms.every(t=>text.includes(t)));
  const shown=match.reduce((n,[v])=>n+v.rows.length,0);
  size.textContent=(terms.length?shown+' of ':'')+count+(count===1?' chapter':' chapters');
  list.innerHTML=match.map(([v])=>{
   const open=restore?.opened?restore.opened.includes(v.ref):match.length<=3||v.rows.length===1;
   const label=v.rows.length===1?'Chapter '+v.rows[0].n:v.rows.length+' chapters';
   const heading='<span class="atlas-book-title"><small>'+esc(label)+'</small><strong>'+esc(v.title)+'</strong></span>';
   const image='<img data-asset="'+esc(v.rows[0].item.img)+'" alt="" width="48" height="60" loading="lazy">';
   const rows=v.rows.map(row=>{
    const meta=ends([row.item.date,row.item.title]);
    const text='<span><strong>'+esc(row.n+' · '+row.name)+'</strong><small>'+esc(meta)+'</small></span>';
    if(inBook)return '<a class="atlas-chapter" href="/#s-'+esc(row.key)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('Read '+row.name+' in a new tab')+'">'+text+icon('arrow-up-right',17)+'</a>';
    return b('townChapter:'+row.key,text+icon('chevron-right',17),'','atlas-chapter','Read '+row.name+' in '+v.title)
   }).join('');
   return '<details class="atlas-volume" data-volume="'+esc(v.ref)+'"'+(open?' open':'')+'><summary>'+image+heading+icon('chevron-down',18)+'</summary>'+rows+'</details>'
  }).join('')||'<p class="empty">No books match this search.</p>'
 }
 if(find){find.value=restore?.bookQuery||'';find.oninput=()=>{restore=null;display()}}
 display()
}
function townChapter(key){
 if(mapResults?.inReader||!mapReturn||!storyShelf.parse(key)?.k)return;
 const g=mapResults.results[mapReturn.n];
 if(!g||!storyShelf.townBooks(g).some(b=>b.rows.some(o=>o.key===key)))return;
 const before={...mapReturn,act:'townChapter:'+key,view:'books',scroll:pop.scrollTop,
  opened:[...pop.querySelectorAll('[data-volume][open]')].map(e=>e.dataset.volume),
  bookQuery:$('#atlas-book-filter')?.value||''};
 const subset=mapResults.items===stage.placeList?null:new Set(mapResults.items.map(v=>v.index));
 const id=g.index,year=$('#when').value,t=d3.zoomTransform($('#map'));
 const resume=()=>{
  actions.tab('places');
  const slider=$('#when');
  slider.value=year;slider.oninput();
  stage.recenter?.(t);
  const items=subset?stage.placeList.filter(v=>subset.has(v.index)):stage.placeList;
  const results=mapFilter(items,before.query,before.kind);
  const n=results.findIndex(o=>o.index===id);
  if(n<0){placeList(stage.placeList);return}
  mapResults={results,items,query:before.query,kind:before.kind};
  openTown(n,before)
 };
 storyShelf.open(key,{town:resume})
}
function mapFilter(groups,q,which){
 const terms=atlasFold(q).split(' ').filter(Boolean);
 if(which==='Books')return findBookTowns(groups,terms);
 if(!terms.length&&!which)return groups;
 return groups.flatMap(g=>{
  const extra=terms.filter(t=>!g.search.includes(t));
  const ok=o=>extra.every(t=>o.terms.includes(t));
  const events=which==='Records'||which==='Photos'?[]:g.events.filter(o=>ok(o)&&(!which||which==='Events'||o.event.type===which));
  const scans=which&&which!=='Records'&&which!=='Photos'?[]:g.scans.filter(o=>ok(o)&&(which!=='Photos'||isPhoto(art[o.i])));
  if(!events.length&&!scans.length)return [];
  return [{...g,events,scans,years:[...events,...scans].map(o=>o.year).filter(Boolean).sort((a,b)=>a-b)}]
 })
}
function placeList(items,restore=null){
 stage.stopPlaces?.();
 const subset=items!==stage.placeList,yr=$('#through').textContent;
 const allYears=yr==='All years';
 const title=subset?'Explore this area':'Places';
 const hint=subset?b('placeList','All places','chevron-left','atlas-back'):'';
 const tools='<label class="map-filter">'+icon('search',18)+'<input id="map-key" type="search" placeholder="Place, person, year or event" autocomplete="off" aria-label="Search these places"></label>'+
 '<select class="map-kind" id="map-kind" aria-label="Show matching content">'+[['','Everything'],['Events','Timeline'],['Births','Births'],['Deaths','Deaths'],['Games','Games'],['Records','Archive'],['Photos','Photos'],['Books','Books']].map(([v,label])=>'<option value="'+v+'">'+label+'</option>').join('')+'</select>';
 modal(title,hint+'<div class="atlas-filters">'+tools+'</div><div id="atlas-quantity" role="status" class="sub"></div>'+
 '<div id="atlas-hits"></div><p class="atlas-hint">Pins group nearby locations. Numbers count timeline entries, or records where there is no dated entry. A city, county or country marks the area named in a source. A game may be a team result. A record’s location doesn’t always mean everyone named in it was there.</p>');
 pop.className='atlas-dialog';
 const input=$('#map-key'),kind=$('#map-kind');
 input.value=restore?.query||'';kind.value=restore?.kind||'';
 function draw(){
  input.placeholder=kind.value==='Books'?'Place, title, person or record':'Place, person, year or event';
  const results=mapFilter(items,input.value,kind.value);
  mapResults={items,results,query:input.value,kind:kind.value};
  const number=results.length;
  $('#atlas-quantity').textContent=ends([number.toLocaleString('en-US')+(number===1?' place':' places'),mapTally(results),allYears?'':'Through '+yr]);
  $('#atlas-hits').innerHTML=results.map((g,n)=>{
   const place=g.point?'map-pin':'globe-2';
   const heading='<strong>'+esc(g.name)+'</strong><small>'+esc(ends([placeYears(g),mapTally([g])]))+'</small>';
   return b('town:'+n,'<span>'+heading+'</span>'+icon('chevron-right',16),place,'atlas-result')
  }).join('')||'<div class="empty">No places match these filters. '+b('atlasClear','Clear filters','','pill')+'</div>';
  pop.scrollTop=0
 }
 input.oninput=draw;kind.onchange=draw;
 input.onkeydown=e=>{if(e.key==='Enter'&&mapResults.results.length===1){e.preventDefault();openTown(0)}};
 draw();
 if(restore){pop.scrollTop=restore.top||0;pop.querySelector('[data-act="town:'+restore.n+'"]')?.focus({preventScroll:true})}
 if(!restore&&items.length===1)openTown(0)
}
function areaSource(name){
 const info=DATA.areaSources?.[name];
 if(!info)return '';
 const [type,code]=info;
 let origin;
 if(type==='geo'){
  origin=link('GeoNames','https://www.geonames.org/'+encodeURIComponent(code)+'/')+' · '+link('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/');
 }else if(type==='usgs'){
  const doc=art[recordByKey.get(code)];
  if(doc?.url)origin=link('USGS map'+(doc.date?' · '+doc.date:''),doc.url);
 }else{
  origin=link('U.S. Census Bureau · 2024 Gazetteer','https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.2024.html');
 }
 return origin?'<div class="atlas-basis"><span>General area</span>'+origin+'</div>':''
}
function openTown(n,restore=null){
 let {items,results,query,kind}=mapResults;
 const g=results[n];
 if(!g)return;
 let top=restore?.top??pop.scrollTop;
 const volumes=storyShelf.townBooks(g);
 const toggle=restore?.view||(kind==='Books'&&volumes.length?'books':g.events.length?'events':'scans');
 const inBook=mapResults.inReader;
 const through=inBook?'All years':$('#through').textContent;
 mapReturn={n,top,items,query,kind,view:toggle};
 const prefix=inBook?b('closepop','Back to book','chevron-left','atlas-back'):b('placeBack',items===stage.placeList?'Places':'This area','chevron-left','atlas-back')+
 (g.point?b('placeZoom:'+g.index,'Show on map','focus','atlas-back'):'');
 const mk=(tab,label,count)=>'<button type="button" data-act="placeView:'+tab+'" aria-pressed="'+(toggle===tab)+'">'+label+' <small>'+count.toLocaleString('en-US')+'</small></button>';
 const buttons='<div class="atlas-tabs">'+(g.events.length?mk('events','Timeline',placeEntries(g).length):'')+(g.scans.length?mk('scans','Archive',g.scans.length):'')+(volumes.length?mk('books','Books',volumes.length):'')+'</div>';
 const filtered=(query||kind)?b('allTown:'+g.index,'Clear filters','','atlas-back'):'';
 const about=ends([placeYears(g),through==='All years'?'':'Through '+through,query?'“'+query+'”':'']);
 modal(esc(g.name),'<div class="atlas-links">'+prefix+'</div><div class="sub atlas-when"><span>'+esc(about)+'</span>'+filtered+'</div>'+areaSource(g.name)+buttons+'<div id="atlas-entries"></div>');
 pop.className='atlas-dialog town-dialog';
 const target=$('#atlas-entries');
 placeSlides=g.scans.map(o=>o.i);
 if(toggle==='books'){renderTownChapters(target,volumes,inBook,restore)}else if(toggle==='scans'){
  target.className='atlas-shelf';
  target.innerHTML=g.scans.map(({i})=>{
   const a=art[i];
   return b('placeScan:'+i,'<img loading="lazy" data-asset="'+a.img+'" alt=""><span>'+esc(a.title)+'</span><small>'+esc(ends([a.date,a.type]))+'</small>','','atlas-scan')
  }).join('')
 }else{
  let prev=null;
  target.innerHTML=placeEntries(g).map(({event:e,i,related,at:j})=>{
   const y=e.y||'Undated';
   const part=prev===y?'':'<h3 class="map-year">'+esc(y)+'</h3>';prev=y;
   const doc=art[i];
   const text=e.game?ends([e.game.result,e.game.team,e.game.detail]):e.text;
   const who=P[e.id];
   const label=ends([who.name,e.when||'',e.kind]);
   const open=b('townEvent:'+j,'<span class="atlas-credit">'+esc(label)+'</span><strong>'+esc(e.title)+'</strong>'+(text?'<span class="atlas-body">'+esc(text)+'</span>':'')+'<small>Open timeline '+icon('arrow-right',13)+'</small>','','town-event');
   const doclink=doc?b('placeScan:'+i,esc(doc.title),isPhoto(doc)?'images':'file-text','atlas-document'):'';
   if(related?.length>1){
    const docs=[...new Set(related.map(({j})=>g.events[j].i).filter(k=>k!=null))].map(k=>
       b('placeScan:'+k,esc(art[k].title),isPhoto(art[k])?'images':'file-text','atlas-document')).join('');
    return part+'<article class="town-entry"><div class="town-joint"><span class="atlas-credit">'+esc(ends([e.when,e.kind]))+'</span>'+
      '<strong>'+esc(e.title)+'</strong><span class="atlas-body">'+esc(e.sharedText||text)+'</span>'+
      linkedTimelines(related,true)+'</div>'+docs+'</article>'
   }
   return part+'<article class="town-entry">'+open+doclink+'</article>'
  }).join('');
  placeSlides=Array.from(new Set(g.events.filter(e=>e.i!=null).map(e=>e.i)))
 }
 if(restore?.scroll!=null){
  pop.scrollTop=restore.scroll;
  if(restore.act)pop.querySelector('[data-act="'+restore.act+'"]')?.focus({preventScroll:true})
 }
}
function placeScan(i){
 mapReturn.scroll=pop.scrollTop;
 mapReturn.act='placeScan:'+i;
 artifact(i,placeSlides)
}
const atlasActions={
 townChapter,
 town:i=>openTown(+i),
 placeZoom:i=>{pop.close();stage.fly(+i)},
 placeBack:()=>placeList(mapReturn.items,mapReturn),
 placeView:v=>openTown(mapReturn.n,{...mapReturn,view:v,scroll:0}),
 placeScan:i=>placeScan(+i),
 townEvent:j=>{
  const {event:e}=mapResults.results[mapReturn.n].events[+j];
  pop.close();
  if(e.y)openDated([e.id,e.y,e.ordinal].join('~'));else profile(e.id)
 },
 allTown:i=>placeList(stage.placeList.filter(g=>g.index===+i)),
 atlasClear:()=>{$('#map-key').value='';$('#map-kind').value='';$('#map-key').oninput();$('#map-key').focus()},
 resumeTown:()=>openTown(mapReturn.n,mapReturn)
};

function bookHtml(){
 let who=i=>P[i]?b(DATA.narrative[0]+i,esc(P[i].name)):DATA.narrative[1],photo=x=>{let i=art.findIndex(a=>a.key===x);if(i<0)return DATA.narrative[2];let a=art[i];return DATA.narrative[3]+i+DATA.narrative[4]+a.img+DATA.narrative[5]+esc(a.title)+DATA.narrative[6]+esc(ends([a.title,a.date,a.credit]))+DATA.narrative[7]};
 const pair=(a,c)=>DATA.narrative[8]+photo(a)+photo(c)+DATA.narrative[9];
 return DATA.narrative[10]+logo+DATA.narrative[11]+
 DATA.narrative[12]+b(DATA.narrative[13],DATA.narrative[14],DATA.narrative[15],DATA.narrative[16])+b(DATA.narrative[17],DATA.narrative[18],DATA.narrative[19],DATA.narrative[20])+DATA.narrative[21]+
 DATA.narrative[22]+who(DATA.narrative[23])+DATA.narrative[24]+pair(DATA.narrative[25],DATA.narrative[26])+
 DATA.narrative[27]+who(DATA.narrative[28])+DATA.narrative[29]+pair(DATA.narrative[30],DATA.narrative[31])+
 DATA.narrative[32]+photo(DATA.narrative[33])+DATA.narrative[34]+
 DATA.narrative[35]+
 DATA.narrative[36]+pair(DATA.narrative[37],DATA.narrative[38])+
 DATA.narrative[39]+photo(DATA.narrative[40])+
 DATA.narrative[41]+who(DATA.narrative[42])+DATA.narrative[43]+pair(DATA.narrative[44],DATA.narrative[45])+
 DATA.narrative[46]+who(DATA.narrative[47])+DATA.narrative[48]+pair(DATA.narrative[49],DATA.narrative[50])+
 DATA.narrative[51]+photo(DATA.narrative[52])+
 DATA.narrative[53]+who(DATA.narrative[54])+DATA.narrative[55]+pair(DATA.narrative[56],DATA.narrative[57])+
 DATA.narrative[58]+photo(DATA.narrative[59])+
 DATA.narrative[60]+photo(DATA.narrative[61])+
 DATA.narrative[62]+photo(DATA.narrative[63])+
 DATA.narrative[64]+
 DATA.narrative[65]+
 DATA.narrative[66]+who(DATA.narrative[67])+DATA.narrative[68]+photo(DATA.narrative[69])+
 DATA.narrative[70]+
 DATA.narrative[71]+pair(DATA.narrative[72],DATA.narrative[73])+
 DATA.narrative[74]+who(DATA.narrative[75])+DATA.narrative[76]+
 DATA.narrative[77]+who(DATA.narrative[78])+DATA.narrative[79]+photo(DATA.narrative[80])+
 DATA.narrative[81]+who(DATA.narrative[82])+DATA.narrative[83]+
 DATA.narrative[84]+
 DATA.narrative[85]+
 photo(DATA.narrative[86])+
 DATA.narrative[87]+who(DATA.narrative[88])+DATA.narrative[89]+who(DATA.narrative[90])+DATA.narrative[91]+who(DATA.narrative[92])+DATA.narrative[93]+who(DATA.narrative[94])+DATA.narrative[95]+
 DATA.narrative[96]+
 DATA.narrative[97]+who(DATA.narrative[98])+DATA.narrative[99]+who(DATA.narrative[100])+DATA.narrative[101]+pair(DATA.narrative[102],DATA.narrative[103])+pair(DATA.narrative[104],DATA.narrative[105])+
 DATA.narrative[106]+who(DATA.narrative[107])+DATA.narrative[108]+pair(DATA.narrative[109],DATA.narrative[110])+
 DATA.narrative[111]+who(DATA.narrative[112])+DATA.narrative[113]+pair(DATA.narrative[114],DATA.narrative[115])+
 DATA.narrative[116]+photo(DATA.narrative[117])+
 DATA.narrative[118]+who(DATA.narrative[119])+DATA.narrative[120]+
 DATA.narrative[121]+who(DATA.narrative[122])+DATA.narrative[123]+who(DATA.narrative[124])+DATA.narrative[125]+who(DATA.narrative[126])+DATA.narrative[127]+who(DATA.narrative[128])+DATA.narrative[129]+who(DATA.narrative[130])+DATA.narrative[131]+who(DATA.narrative[132])+DATA.narrative[133]+who(DATA.narrative[134])+DATA.narrative[135]+who(DATA.narrative[136])+DATA.narrative[137]+pair(DATA.narrative[138],DATA.narrative[139])+
 DATA.narrative[140]+who(DATA.narrative[141])+DATA.narrative[142]+who(DATA.narrative[143])+DATA.narrative[144]+pair(DATA.narrative[145],DATA.narrative[146])+
 DATA.narrative[147]+pair(DATA.narrative[148],DATA.narrative[149])+
 DATA.narrative[150]+who(DATA.narrative[151])+DATA.narrative[152]+pair(DATA.narrative[153],DATA.narrative[154])+
 DATA.narrative[155]+who(DATA.narrative[156])+DATA.narrative[157]+pair(DATA.narrative[158],DATA.narrative[159])+
 DATA.narrative[160]+who(DATA.narrative[161])+DATA.narrative[162]+photo(DATA.narrative[163])+
 DATA.narrative[164]+who(DATA.narrative[165])+DATA.narrative[166]+who(DATA.narrative[167])+DATA.narrative[168]+photo(DATA.narrative[169])+
 DATA.narrative[170]+pair(DATA.narrative[171],DATA.narrative[172])+
 DATA.narrative[173]+who(DATA.narrative[174])+DATA.narrative[175]+photo(DATA.narrative[176])+
 DATA.narrative[177]+who(DATA.narrative[178])+DATA.narrative[179]+who(DATA.narrative[180])+DATA.narrative[181]+pair(DATA.narrative[182],DATA.narrative[183])+
 DATA.narrative[184]+who(DATA.narrative[185])+DATA.narrative[186]+
 DATA.narrative[187]+photo(DATA.narrative[188])+
 DATA.narrative[189]+photo(DATA.narrative[190])+
 DATA.narrative[191]+who(DATA.narrative[192])+DATA.narrative[193]+who(DATA.narrative[194])+DATA.narrative[195]+who(DATA.narrative[196])+DATA.narrative[197]+
 DATA.narrative[198]+who(DATA.narrative[199])+DATA.narrative[200]+who(DATA.narrative[201])+DATA.narrative[202]+who(DATA.narrative[203])+DATA.narrative[204]+photo(DATA.narrative[205])+
 DATA.narrative[206]+who(DATA.narrative[207])+DATA.narrative[208]+pair(DATA.narrative[209],DATA.narrative[210])+
 DATA.narrative[211]+
 DATA.narrative[212]+
 DATA.narrative[213]+who(DATA.narrative[214])+DATA.narrative[215]+who(DATA.narrative[216])+DATA.narrative[217]+photo(DATA.narrative[218])+
 DATA.narrative[219]+pair(DATA.narrative[220],DATA.narrative[221])+
 DATA.narrative[222]+who(DATA.narrative[223])+DATA.narrative[224]+pair(DATA.narrative[225],DATA.narrative[226])+
 DATA.narrative[227]+who(DATA.narrative[228])+DATA.narrative[229]+photo(DATA.narrative[230])+
 DATA.narrative[231]+
 DATA.narrative[232]+who(DATA.narrative[233])+DATA.narrative[234]+who(DATA.narrative[235])+DATA.narrative[236]+
 DATA.narrative[237]+who(DATA.narrative[238])+DATA.narrative[239]+who(DATA.narrative[240])+DATA.narrative[241]+
 DATA.narrative[242]+
 DATA.narrative[243]+who(DATA.narrative[244])+DATA.narrative[245]+who(DATA.narrative[246])+DATA.narrative[247]+photo(DATA.narrative[248])+
 DATA.narrative[249]+
 DATA.narrative[250]+photo(DATA.narrative[251])+
 DATA.narrative[252]+who(DATA.narrative[253])+DATA.narrative[254]+photo(DATA.narrative[255])+
 DATA.narrative[256]+photo(DATA.narrative[257])+
 DATA.narrative[258]+who(DATA.narrative[259])+DATA.narrative[260]+pair(DATA.narrative[261],DATA.narrative[262])+
 DATA.narrative[263]+who(DATA.narrative[264])+DATA.narrative[265]+who(DATA.narrative[266])+DATA.narrative[267]+pair(DATA.narrative[268],DATA.narrative[269])+
 DATA.narrative[270]+who(DATA.narrative[271])+DATA.narrative[272]+pair(DATA.narrative[273],DATA.narrative[274])+
 DATA.narrative[275]+pair(DATA.narrative[276],DATA.narrative[277])+
 DATA.narrative[278]+pair(DATA.narrative[279],DATA.narrative[280])+
 DATA.narrative[281]+who(DATA.narrative[282])+DATA.narrative[283]+photo(DATA.narrative[284])+
 DATA.narrative[285]+photo(DATA.narrative[286])+
 DATA.narrative[287]+pair(DATA.narrative[288],DATA.narrative[289])+
 DATA.narrative[290]+
 DATA.narrative[291]+photo(DATA.narrative[292])+
 DATA.narrative[293]+photo(DATA.narrative[294])+
 DATA.narrative[295]+pair(DATA.narrative[296],DATA.narrative[297])+
 DATA.narrative[298]+who(DATA.narrative[299])+DATA.narrative[300]+photo(DATA.narrative[301])+
 DATA.narrative[302]+who(DATA.narrative[303])+DATA.narrative[304]+
 DATA.narrative[305]+photo(DATA.narrative[306])+
 DATA.narrative[307]+pair(DATA.narrative[308],DATA.narrative[309])+
 DATA.narrative[310]+photo(DATA.narrative[311])+
 DATA.narrative[312]+who(DATA.narrative[313])+DATA.narrative[314]+who(DATA.narrative[315])+DATA.narrative[316]+who(DATA.narrative[317])+DATA.narrative[318]+photo(DATA.narrative[319])+
 DATA.narrative[320]+who(DATA.narrative[321])+DATA.narrative[322]+
 DATA.narrative[323]+pair(DATA.narrative[324],DATA.narrative[325])+
 DATA.narrative[326]+photo(DATA.narrative[327])+
 DATA.narrative[328]+who(DATA.narrative[329])+DATA.narrative[330]+
 DATA.narrative[331]+pair(DATA.narrative[332],DATA.narrative[333])+
 DATA.narrative[334]+who(DATA.narrative[335])+DATA.narrative[336]+
 DATA.narrative[337]+pair(DATA.narrative[338],DATA.narrative[339])+
 DATA.narrative[340]+who(DATA.narrative[341])+DATA.narrative[342]+
 DATA.narrative[343]+who(DATA.narrative[344])+DATA.narrative[345]+photo(DATA.narrative[346])+
 DATA.narrative[347]+who(DATA.narrative[348])+DATA.narrative[349]+pair(DATA.narrative[350],DATA.narrative[351])+
 DATA.narrative[352]+who(DATA.narrative[353])+DATA.narrative[354]+who(DATA.narrative[355])+DATA.narrative[356]+who(DATA.narrative[357])+DATA.narrative[358]+photo(DATA.narrative[359])+
 DATA.narrative[360]+photo(DATA.narrative[361])+
 DATA.narrative[362]+who(DATA.narrative[363])+DATA.narrative[364]+pair(DATA.narrative[365],DATA.narrative[366])+
 DATA.narrative[367]+who(DATA.narrative[368])+DATA.narrative[369]+who(DATA.narrative[370])+DATA.narrative[371]+
 DATA.narrative[372]+photo(DATA.narrative[373])+
 DATA.narrative[374]+
 DATA.narrative[375]+pair(DATA.narrative[376],DATA.narrative[377])+
 DATA.narrative[378]+who(DATA.narrative[379])+DATA.narrative[380]+who(DATA.narrative[381])+DATA.narrative[382]+pair(DATA.narrative[383],DATA.narrative[384])+
 DATA.narrative[385]+who(DATA.narrative[386])+DATA.narrative[387]+who(DATA.narrative[388])+DATA.narrative[389]+
 DATA.narrative[390]+who(DATA.narrative[391])+DATA.narrative[392]+pair(DATA.narrative[393],DATA.narrative[394])+
 DATA.narrative[395]+who(DATA.narrative[396])+DATA.narrative[397]+pair(DATA.narrative[398],DATA.narrative[399])+
 DATA.narrative[400]+who(DATA.narrative[401])+DATA.narrative[402]+photo(DATA.narrative[403])+
 DATA.narrative[404]+who(DATA.narrative[405])+DATA.narrative[406]+who(DATA.narrative[407])+DATA.narrative[408]+photo(DATA.narrative[409])+
 DATA.narrative[410]+pair(DATA.narrative[411],DATA.narrative[412])+
 DATA.narrative[413]+pair(DATA.narrative[414],DATA.narrative[415])+
 DATA.narrative[416]+who(DATA.narrative[417])+DATA.narrative[418]+
 DATA.narrative[419]+who(DATA.narrative[420])+DATA.narrative[421]+who(DATA.narrative[422])+DATA.narrative[423]+pair(DATA.narrative[424],DATA.narrative[425])+
 DATA.narrative[426]+who(DATA.narrative[427])+DATA.narrative[428]+photo(DATA.narrative[429])+
 DATA.narrative[430]+pair(DATA.narrative[431],DATA.narrative[432])+
 DATA.narrative[433]+
 DATA.narrative[434]+who(DATA.narrative[435])+DATA.narrative[436]+pair(DATA.narrative[437],DATA.narrative[438])+
 DATA.narrative[439]+pair(DATA.narrative[440],DATA.narrative[441])+
 DATA.narrative[442]+
 DATA.narrative[443]+who(DATA.narrative[444])+DATA.narrative[445]+pair(DATA.narrative[446],DATA.narrative[447])+
 DATA.narrative[448]+who(DATA.narrative[449])+DATA.narrative[450]+who(DATA.narrative[451])+DATA.narrative[452]+photo(DATA.narrative[453])+
 DATA.narrative[454]+photo(DATA.narrative[455])+
 DATA.narrative[456]+pair(DATA.narrative[457],DATA.narrative[458])+
 DATA.narrative[459]+
 DATA.narrative[460]+pair(DATA.narrative[461],DATA.narrative[462])+
 DATA.narrative[463]+pair(DATA.narrative[464],DATA.narrative[465])+
 DATA.narrative[466]+who(DATA.narrative[467])+DATA.narrative[468]+
 photo(DATA.narrative[469])+
 DATA.narrative[470]+photo(DATA.narrative[471])+
 DATA.narrative[472]+who(DATA.narrative[473])+DATA.narrative[474]+
 DATA.narrative[475]+photo(DATA.narrative[476])+
 DATA.narrative[477]+pair(DATA.narrative[478],DATA.narrative[479])+
 DATA.narrative[480]+who(DATA.narrative[481])+DATA.narrative[482]+
 DATA.narrative[483]+pair(DATA.narrative[484],DATA.narrative[485])+
 DATA.narrative[486]+
 DATA.narrative[487]+who(DATA.narrative[488])+DATA.narrative[489]+who(DATA.narrative[490])+DATA.narrative[491]+pair(DATA.narrative[492],DATA.narrative[493])+
 DATA.narrative[494]+pair(DATA.narrative[495],DATA.narrative[496])+
 DATA.narrative[497]+photo(DATA.narrative[498])+
 DATA.narrative[499]+who(DATA.narrative[500])+DATA.narrative[501]+pair(DATA.narrative[502],DATA.narrative[503])+
 DATA.narrative[504]+photo(DATA.narrative[505])+
 DATA.narrative[506]+who(DATA.narrative[507])+DATA.narrative[508]+photo(DATA.narrative[509])+
 DATA.narrative[510]+photo(DATA.narrative[511])+
 DATA.narrative[512]+pair(DATA.narrative[513],DATA.narrative[514])+
 DATA.narrative[515]+who(DATA.narrative[516])+DATA.narrative[517]+who(DATA.narrative[518])+DATA.narrative[519]+pair(DATA.narrative[520],DATA.narrative[521])+
 DATA.narrative[522]+photo(DATA.narrative[523])+
 DATA.narrative[524]+who(DATA.narrative[525])+DATA.narrative[526]+pair(DATA.narrative[527],DATA.narrative[528])+
 DATA.narrative[529]+
 DATA.narrative[530]+pair(DATA.narrative[531],DATA.narrative[532])+
 DATA.narrative[533]+who(DATA.narrative[534])+DATA.narrative[535]+photo(DATA.narrative[536])+
 DATA.narrative[537]+pair(DATA.narrative[538],DATA.narrative[539])+
 DATA.narrative[540]+pair(DATA.narrative[541],DATA.narrative[542])+
 DATA.narrative[543]+photo(DATA.narrative[544])+
 DATA.narrative[545]+who(DATA.narrative[546])+DATA.narrative[547]+pair(DATA.narrative[548],DATA.narrative[549])+
 DATA.narrative[550]+pair(DATA.narrative[551],DATA.narrative[552])+
 DATA.narrative[553]+who(DATA.narrative[554])+DATA.narrative[555]+who(DATA.narrative[556])+DATA.narrative[557]+pair(DATA.narrative[558],DATA.narrative[559])+pair(DATA.narrative[560],DATA.narrative[561])+
 DATA.narrative[562]+who(DATA.narrative[563])+DATA.narrative[564]+pair(DATA.narrative[565],DATA.narrative[566])+
 DATA.narrative[567]+photo(DATA.narrative[568])+
 DATA.narrative[569]+photo(DATA.narrative[570])+
 DATA.narrative[571]+photo(DATA.narrative[572])+
 DATA.narrative[573]+photo(DATA.narrative[574])+
 DATA.narrative[575]+pair(DATA.narrative[576],DATA.narrative[577])+
 DATA.narrative[578]+
 DATA.narrative[579]+photo(DATA.narrative[580])+DATA.narrative[581]+who(DATA.narrative[582])+DATA.narrative[583]+photo(DATA.narrative[584])+
 DATA.narrative[585]+photo(DATA.narrative[586])+
 DATA.narrative[587]+who(DATA.narrative[588])+DATA.narrative[589]+pair(DATA.narrative[590],DATA.narrative[591])+
 DATA.narrative[592]+who(DATA.narrative[593])+DATA.narrative[594]+pair(DATA.narrative[595],DATA.narrative[596])+
 DATA.narrative[597]+who(DATA.narrative[598])+DATA.narrative[599]+who(DATA.narrative[600])+DATA.narrative[601]+who(DATA.narrative[602])+DATA.narrative[603]+photo(DATA.narrative[604])+
 DATA.narrative[605]+who(DATA.narrative[606])+DATA.narrative[607]+photo(DATA.narrative[608])+
 DATA.narrative[609]+
 DATA.narrative[610]+who(DATA.narrative[611])+DATA.narrative[612]+who(DATA.narrative[613])+DATA.narrative[614]+photo(DATA.narrative[615])+
 DATA.narrative[616]+who(DATA.narrative[617])+DATA.narrative[618]+photo(DATA.narrative[619])+
 DATA.narrative[620]+who(DATA.narrative[621])+DATA.narrative[622]+who(DATA.narrative[623])+DATA.narrative[624]+photo(DATA.narrative[625])+
 DATA.narrative[626]+who(DATA.narrative[627])+DATA.narrative[628]+pair(DATA.narrative[629],DATA.narrative[630])+
 DATA.narrative[631]+pair(DATA.narrative[632],DATA.narrative[633])+
 DATA.narrative[634]+who(DATA.narrative[635])+DATA.narrative[636]+pair(DATA.narrative[637],DATA.narrative[638])+pair(DATA.narrative[639],DATA.narrative[640])+
 DATA.narrative[641]+pair(DATA.narrative[642],DATA.narrative[643])+
 DATA.narrative[644]+
 DATA.narrative[645]+who(DATA.narrative[646])+DATA.narrative[647]+photo(DATA.narrative[648])+
 DATA.narrative[649]+who(DATA.narrative[650])+DATA.narrative[651]+pair(DATA.narrative[652],DATA.narrative[653])+pair(DATA.narrative[654],DATA.narrative[655])+
 DATA.narrative[656]+
 DATA.narrative[657]+who(DATA.narrative[658])+DATA.narrative[659]+photo(DATA.narrative[660])+
 DATA.narrative[661]+photo(DATA.narrative[662])+
 DATA.narrative[663]+who(DATA.narrative[664])+DATA.narrative[665]+
 DATA.narrative[666]+who(DATA.narrative[667])+DATA.narrative[668]+photo(DATA.narrative[669])+
 DATA.narrative[670]+
 DATA.narrative[671]+who(DATA.narrative[672])+DATA.narrative[673]+photo(DATA.narrative[674])+
 DATA.narrative[675]+
 DATA.narrative[676]+who(DATA.narrative[677])+DATA.narrative[678]+photo(DATA.narrative[679])+
 DATA.narrative[680]+photo(DATA.narrative[681])+
 DATA.narrative[682]+who(DATA.narrative[683])+DATA.narrative[684]+photo(DATA.narrative[685])+
 DATA.narrative[686]+who(DATA.narrative[687])+DATA.narrative[688]+photo(DATA.narrative[689])+
 DATA.narrative[690]+pair(DATA.narrative[691],DATA.narrative[692])+
 DATA.narrative[693]+who(DATA.narrative[694])+DATA.narrative[695]+pair(DATA.narrative[696],DATA.narrative[697])+
 DATA.narrative[698]+
 DATA.narrative[699]+who(DATA.narrative[700])+DATA.narrative[701]+pair(DATA.narrative[702],DATA.narrative[703])+
 DATA.narrative[704]+photo(DATA.narrative[705])+
 DATA.narrative[706]+who(DATA.narrative[707])+DATA.narrative[708]+pair(DATA.narrative[709],DATA.narrative[710])+
 DATA.narrative[711]+
 DATA.narrative[712]+
 DATA.narrative[713]+who(DATA.narrative[714])+DATA.narrative[715]+pair(DATA.narrative[716],DATA.narrative[717])+
 DATA.narrative[718]+who(DATA.narrative[719])+DATA.narrative[720]+who(DATA.narrative[721])+DATA.narrative[722]+pair(DATA.narrative[723],DATA.narrative[724])+
 DATA.narrative[725]+who(DATA.narrative[726])+DATA.narrative[727]+photo(DATA.narrative[728])+
 DATA.narrative[729]+photo(DATA.narrative[730])+
 DATA.narrative[731]+who(DATA.narrative[732])+DATA.narrative[733]+pair(DATA.narrative[734],DATA.narrative[735])+
 DATA.narrative[736]+pair(DATA.narrative[737],DATA.narrative[738])+
 DATA.narrative[739]+who(DATA.narrative[740])+DATA.narrative[741]+who(DATA.narrative[742])+DATA.narrative[743]+
 DATA.narrative[744]+who(DATA.narrative[745])+DATA.narrative[746]+who(DATA.narrative[747])+DATA.narrative[748]+who(DATA.narrative[749])+DATA.narrative[750]+who(DATA.narrative[751])+DATA.narrative[752]+pair(DATA.narrative[753],DATA.narrative[754])+
 DATA.narrative[755]+pair(DATA.narrative[756],DATA.narrative[757])+
 DATA.narrative[758]+who(DATA.narrative[759])+DATA.narrative[760]+who(DATA.narrative[761])+DATA.narrative[762]+photo(DATA.narrative[763])+
 DATA.narrative[764]+pair(DATA.narrative[765],DATA.narrative[766])+
 DATA.narrative[767]+photo(DATA.narrative[768])+
 DATA.narrative[769]+who(DATA.narrative[770])+DATA.narrative[771]+who(DATA.narrative[772])+DATA.narrative[773]+
 DATA.narrative[774]+photo(DATA.narrative[775])+
 DATA.narrative[776]+photo(DATA.narrative[777])+
 DATA.narrative[778]+who(DATA.narrative[779])+DATA.narrative[780]+who(DATA.narrative[781])+DATA.narrative[782]+
 DATA.narrative[783]+who(DATA.narrative[784])+DATA.narrative[785]+pair(DATA.narrative[786],DATA.narrative[787])+
 DATA.narrative[788]+who(DATA.narrative[789])+DATA.narrative[790]+
 DATA.narrative[791]+who(DATA.narrative[792])+DATA.narrative[793]+who(DATA.narrative[794])+DATA.narrative[795]+who(DATA.narrative[796])+DATA.narrative[797]+pair(DATA.narrative[798],DATA.narrative[799])+
 DATA.narrative[800]+who(DATA.narrative[801])+DATA.narrative[802]+who(DATA.narrative[803])+DATA.narrative[804]+photo(DATA.narrative[805])+
 DATA.narrative[806]+who(DATA.narrative[807])+DATA.narrative[808]+photo(DATA.narrative[809])+
 DATA.narrative[810]+who(DATA.narrative[811])+DATA.narrative[812]+who(DATA.narrative[813])+DATA.narrative[814]+photo(DATA.narrative[815])+
 DATA.narrative[816]+who(DATA.narrative[817])+DATA.narrative[818]+pair(DATA.narrative[819],DATA.narrative[820])+
 DATA.narrative[821]+who(DATA.narrative[822])+DATA.narrative[823]+who(DATA.narrative[824])+DATA.narrative[825]+who(DATA.narrative[826])+DATA.narrative[827]+pair(DATA.narrative[828],DATA.narrative[829])+
 DATA.narrative[830]+
 DATA.narrative[831]+who(DATA.narrative[832])+DATA.narrative[833]+photo(DATA.narrative[834])+
 DATA.narrative[835]+who(DATA.narrative[836])+DATA.narrative[837]+
 DATA.narrative[838]+who(DATA.narrative[839])+DATA.narrative[840]+pair(DATA.narrative[841],DATA.narrative[842])+
 DATA.narrative[843]+who(DATA.narrative[844])+DATA.narrative[845]+photo(DATA.narrative[846])+
 DATA.narrative[847]+who(DATA.narrative[848])+DATA.narrative[849]+pair(DATA.narrative[850],DATA.narrative[851])+
 DATA.narrative[852]+pair(DATA.narrative[853],DATA.narrative[854])+
 DATA.narrative[855]+who(DATA.narrative[856])+DATA.narrative[857]+who(DATA.narrative[858])+DATA.narrative[859]+who(DATA.narrative[860])+DATA.narrative[861]+who(DATA.narrative[862])+DATA.narrative[863]+photo(DATA.narrative[864])+
 DATA.narrative[865]+
 DATA.narrative[866]+who(DATA.narrative[867])+DATA.narrative[868]+pair(DATA.narrative[869],DATA.narrative[870])+
 DATA.narrative[871]+who(DATA.narrative[872])+DATA.narrative[873]+
 DATA.narrative[874]+who(DATA.narrative[875])+DATA.narrative[876]+photo(DATA.narrative[877])+
 DATA.narrative[878]+
 DATA.narrative[879]+who(DATA.narrative[880])+DATA.narrative[881]+who(DATA.narrative[882])+DATA.narrative[883]+pair(DATA.narrative[884],DATA.narrative[885])+
 DATA.narrative[886]+who(DATA.narrative[887])+DATA.narrative[888]+who(DATA.narrative[889])+DATA.narrative[890]+pair(DATA.narrative[891],DATA.narrative[892])+
 DATA.narrative[893]+
 DATA.narrative[894]+who(DATA.narrative[895])+DATA.narrative[896]+who(DATA.narrative[897])+DATA.narrative[898]+who(DATA.narrative[899])+DATA.narrative[900]+photo(DATA.narrative[901])+
 DATA.narrative[902]+who(DATA.narrative[903])+DATA.narrative[904]+who(DATA.narrative[905])+DATA.narrative[906]+photo(DATA.narrative[907])+
 DATA.narrative[908]+photo(DATA.narrative[909])+
 DATA.narrative[910]+who(DATA.narrative[911])+DATA.narrative[912]+pair(DATA.narrative[913],DATA.narrative[914])+
 DATA.narrative[915]+who(DATA.narrative[916])+DATA.narrative[917]+who(DATA.narrative[918])+DATA.narrative[919]+photo(DATA.narrative[920])+
 DATA.narrative[921]+
 DATA.narrative[922]+pair(DATA.narrative[923],DATA.narrative[924])+
 DATA.narrative[925]+who(DATA.narrative[926])+DATA.narrative[927]+who(DATA.narrative[928])+DATA.narrative[929]+who(DATA.narrative[930])+DATA.narrative[931]+who(DATA.narrative[932])+DATA.narrative[933]+photo(DATA.narrative[934])+
 DATA.narrative[935]+pair(DATA.narrative[936],DATA.narrative[937])+
 DATA.narrative[938]+who(DATA.narrative[939])+DATA.narrative[940]+who(DATA.narrative[941])+DATA.narrative[942]+who(DATA.narrative[943])+DATA.narrative[944]+who(DATA.narrative[945])+DATA.narrative[946]+pair(DATA.narrative[947],DATA.narrative[948])+
 DATA.narrative[949]+photo(DATA.narrative[950])+
 DATA.narrative[951]+pair(DATA.narrative[952],DATA.narrative[953])+
 DATA.narrative[954]+who(DATA.narrative[955])+DATA.narrative[956]+pair(DATA.narrative[957],DATA.narrative[958])+
 DATA.narrative[959]+who(DATA.narrative[960])+DATA.narrative[961]+who(DATA.narrative[962])+DATA.narrative[963]+pair(DATA.narrative[964],DATA.narrative[965])+
 DATA.narrative[966]+who(DATA.narrative[967])+DATA.narrative[968]+photo(DATA.narrative[969])+
 DATA.narrative[970]+who(DATA.narrative[971])+DATA.narrative[972]+who(DATA.narrative[973])+DATA.narrative[974]+pair(DATA.narrative[975],DATA.narrative[976])+
 DATA.narrative[977]+pair(DATA.narrative[978],DATA.narrative[979])+
 DATA.narrative[980]+who(DATA.narrative[981])+DATA.narrative[982]+who(DATA.narrative[983])+DATA.narrative[984]+who(DATA.narrative[985])+DATA.narrative[986]+photo(DATA.narrative[987])+
 DATA.narrative[988]+who(DATA.narrative[989])+DATA.narrative[990]+who(DATA.narrative[991])+DATA.narrative[992]+
 DATA.narrative[993]+who(DATA.narrative[994])+DATA.narrative[995]+who(DATA.narrative[996])+DATA.narrative[997]+pair(DATA.narrative[998],DATA.narrative[999])+
 DATA.narrative[1000]+
 DATA.narrative[1001]+pair(DATA.narrative[1002],DATA.narrative[1003])+
 DATA.narrative[1004]+who(DATA.narrative[1005])+DATA.narrative[1006]+pair(DATA.narrative[1007],DATA.narrative[1008])+
 DATA.narrative[1009]+pair(DATA.narrative[1010],DATA.narrative[1011])+
 DATA.narrative[1012]+pair(DATA.narrative[1013],DATA.narrative[1014])+
 DATA.narrative[1015]+who(DATA.narrative[1016])+DATA.narrative[1017]+pair(DATA.narrative[1018],DATA.narrative[1019])+
 DATA.narrative[1020]+pair(DATA.narrative[1021],DATA.narrative[1022])+
 DATA.narrative[1023]+who(DATA.narrative[1024])+DATA.narrative[1025]+pair(DATA.narrative[1026],DATA.narrative[1027])+
 DATA.narrative[1028]+photo(DATA.narrative[1029])+
 DATA.narrative[1030]+photo(DATA.narrative[1031])+
 DATA.narrative[1032]+who(DATA.narrative[1033])+DATA.narrative[1034]+
 DATA.narrative[1035]+who(DATA.narrative[1036])+DATA.narrative[1037]+photo(DATA.narrative[1038])+
 DATA.narrative[1039]+photo(DATA.narrative[1040])+
 DATA.narrative[1041]+photo(DATA.narrative[1042])+
 DATA.narrative[1043]+who(DATA.narrative[1044])+DATA.narrative[1045]+pair(DATA.narrative[1046],DATA.narrative[1047])+
 DATA.narrative[1048]+
 DATA.narrative[1049]+
 DATA.narrative[1050]+who(DATA.narrative[1051])+DATA.narrative[1052]+pair(DATA.narrative[1053],DATA.narrative[1054])+
 DATA.narrative[1055]+
 DATA.narrative[1056]+who(DATA.narrative[1057])+DATA.narrative[1058]+pair(DATA.narrative[1059],DATA.narrative[1060])+
 DATA.narrative[1061]+who(DATA.narrative[1062])+DATA.narrative[1063]+
 DATA.narrative[1064]+who(DATA.narrative[1065])+DATA.narrative[1066]+photo(DATA.narrative[1067])+
 DATA.narrative[1068]+pair(DATA.narrative[1069],DATA.narrative[1070])+
 DATA.narrative[1071]+who(DATA.narrative[1072])+DATA.narrative[1073]+who(DATA.narrative[1074])+DATA.narrative[1075]+who(DATA.narrative[1076])+DATA.narrative[1077]+who(DATA.narrative[1078])+DATA.narrative[1079]+pair(DATA.narrative[1080],DATA.narrative[1081])+
 DATA.narrative[1082]+who(DATA.narrative[1083])+DATA.narrative[1084]+photo(DATA.narrative[1085])+
 DATA.narrative[1086]+who(DATA.narrative[1087])+DATA.narrative[1088]+photo(DATA.narrative[1089])+
 DATA.narrative[1090]+
 DATA.narrative[1091]+pair(DATA.narrative[1092],DATA.narrative[1093])+
 DATA.narrative[1094]+who(DATA.narrative[1095])+DATA.narrative[1096]+photo(DATA.narrative[1097])+
 DATA.narrative[1098]+who(DATA.narrative[1099])+DATA.narrative[1100]+who(DATA.narrative[1101])+DATA.narrative[1102]+who(DATA.narrative[1103])+DATA.narrative[1104]+photo(DATA.narrative[1105])+
 DATA.narrative[1106]+photo(DATA.narrative[1107])+
 DATA.narrative[1108]+who(DATA.narrative[1109])+DATA.narrative[1110]+photo(DATA.narrative[1111])+
 DATA.narrative[1112]+who(DATA.narrative[1113])+DATA.narrative[1114]+photo(DATA.narrative[1115])+
 DATA.narrative[1116]+who(DATA.narrative[1117])+DATA.narrative[1118]+photo(DATA.narrative[1119])+
 DATA.narrative[1120]+who(DATA.narrative[1121])+DATA.narrative[1122]+who(DATA.narrative[1123])+DATA.narrative[1124]+pair(DATA.narrative[1125],DATA.narrative[1126])+
 DATA.narrative[1127]+who(DATA.narrative[1128])+DATA.narrative[1129]+photo(DATA.narrative[1130])+
 DATA.narrative[1131]+who(DATA.narrative[1132])+DATA.narrative[1133]+who(DATA.narrative[1134])+DATA.narrative[1135]+pair(DATA.narrative[1136],DATA.narrative[1137])+
 DATA.narrative[1138]+who(DATA.narrative[1139])+DATA.narrative[1140]+who(DATA.narrative[1141])+DATA.narrative[1142]+who(DATA.narrative[1143])+DATA.narrative[1144]+pair(DATA.narrative[1145],DATA.narrative[1146])+
 DATA.narrative[1147]+who(DATA.narrative[1148])+DATA.narrative[1149]+who(DATA.narrative[1150])+DATA.narrative[1151]+who(DATA.narrative[1152])+DATA.narrative[1153]+pair(DATA.narrative[1154],DATA.narrative[1155])+photo(DATA.narrative[1156])+
 DATA.narrative[1157]+who(DATA.narrative[1158])+DATA.narrative[1159]+who(DATA.narrative[1160])+DATA.narrative[1161]+photo(DATA.narrative[1162])+
 DATA.narrative[1163]+who(DATA.narrative[1164])+DATA.narrative[1165]+who(DATA.narrative[1166])+DATA.narrative[1167]+pair(DATA.narrative[1168],DATA.narrative[1169])+pair(DATA.narrative[1170],DATA.narrative[1171])+
 DATA.narrative[1172]+who(DATA.narrative[1173])+DATA.narrative[1174]+who(DATA.narrative[1175])+DATA.narrative[1176]+pair(DATA.narrative[1177],DATA.narrative[1178])+
 DATA.narrative[1179]+who(DATA.narrative[1180])+DATA.narrative[1181]+pair(DATA.narrative[1182],DATA.narrative[1183])+pair(DATA.narrative[1184],DATA.narrative[1185])+
 DATA.narrative[1186]+who(DATA.narrative[1187])+DATA.narrative[1188]+who(DATA.narrative[1189])+DATA.narrative[1190]+pair(DATA.narrative[1191],DATA.narrative[1192])+
 DATA.narrative[1193]+who(DATA.narrative[1194])+DATA.narrative[1195]+who(DATA.narrative[1196])+DATA.narrative[1197]+pair(DATA.narrative[1198],DATA.narrative[1199])+pair(DATA.narrative[1200],DATA.narrative[1201])+
 DATA.narrative[1202]+photo(DATA.narrative[1203])+DATA.narrative[1204]+photo(DATA.narrative[1205])+
 DATA.narrative[1206]+who(DATA.narrative[1207])+DATA.narrative[1208]+
 DATA.narrative[1209]+who(DATA.narrative[1210])+DATA.narrative[1211]+
 DATA.narrative[1212]+who(DATA.narrative[1213])+DATA.narrative[1214]+photo(DATA.narrative[1215])+
 DATA.narrative[1216]+pair(DATA.narrative[1217],DATA.narrative[1218])+
 DATA.narrative[1219]+pair(DATA.narrative[1220],DATA.narrative[1221])+
 DATA.narrative[1222]+photo(DATA.narrative[1223])+
 DATA.narrative[1224]+pair(DATA.narrative[1225],DATA.narrative[1226])+
 DATA.narrative[1227]+pair(DATA.narrative[1228],DATA.narrative[1229])+
 DATA.narrative[1230]+photo(DATA.narrative[1231])+
 DATA.narrative[1232]+who(DATA.narrative[1233])+DATA.narrative[1234]+pair(DATA.narrative[1235],DATA.narrative[1236])+
 DATA.narrative[1237]+pair(DATA.narrative[1238],DATA.narrative[1239])+
 DATA.narrative[1240]+photo(DATA.narrative[1241])+
 DATA.narrative[1242]+photo(DATA.narrative[1243])+
 DATA.narrative[1244]+photo(DATA.narrative[1245])+
 DATA.narrative[1246]+who(DATA.narrative[1247])+DATA.narrative[1248]+pair(DATA.narrative[1249],DATA.narrative[1250])+
 DATA.narrative[1251]+pair(DATA.narrative[1252],DATA.narrative[1253])+
 DATA.narrative[1254]+pair(DATA.narrative[1255],DATA.narrative[1256])+
 DATA.narrative[1257]+who(DATA.narrative[1258])+DATA.narrative[1259]+photo(DATA.narrative[1260])+
 DATA.narrative[1261]+
 DATA.narrative[1262]+pair(DATA.narrative[1263],DATA.narrative[1264])+
 DATA.narrative[1265]+who(DATA.narrative[1266])+DATA.narrative[1267]+pair(DATA.narrative[1268],DATA.narrative[1269])+
 DATA.narrative[1270]+pair(DATA.narrative[1271],DATA.narrative[1272])+
 DATA.narrative[1273]+photo(DATA.narrative[1274])+
 DATA.narrative[1275]+who(DATA.narrative[1276])+DATA.narrative[1277]+pair(DATA.narrative[1278],DATA.narrative[1279])+
 DATA.narrative[1280]+photo(DATA.narrative[1281])+
 DATA.narrative[1282]+pair(DATA.narrative[1283],DATA.narrative[1284])+
 DATA.narrative[1285]+who(DATA.narrative[1286])+DATA.narrative[1287]+pair(DATA.narrative[1288],DATA.narrative[1289])+
 DATA.narrative[1290]+who(DATA.narrative[1291])+DATA.narrative[1292]+pair(DATA.narrative[1293],DATA.narrative[1294])+
 DATA.narrative[1295]+
 DATA.narrative[1296]+pair(DATA.narrative[1297],DATA.narrative[1298])+
 DATA.narrative[1299]+pair(DATA.narrative[1300],DATA.narrative[1301])+
 DATA.narrative[1302]+
 DATA.narrative[1303]+pair(DATA.narrative[1304],DATA.narrative[1305])+
 DATA.narrative[1306]+
 DATA.narrative[1307]+photo(DATA.narrative[1308])+
 DATA.narrative[1309]+photo(DATA.narrative[1310])+
 DATA.narrative[1311]+pair(DATA.narrative[1312],DATA.narrative[1313])+
 DATA.narrative[1314]+pair(DATA.narrative[1315],DATA.narrative[1316])+
 DATA.narrative[1317]+photo(DATA.narrative[1318])+
 DATA.narrative[1319]+pair(DATA.narrative[1320],DATA.narrative[1321])+
 DATA.narrative[1322]+who(DATA.narrative[1323])+DATA.narrative[1324]+who(DATA.narrative[1325])+DATA.narrative[1326]+
 DATA.narrative[1327]+photo(DATA.narrative[1328])+
 DATA.narrative[1329]+pair(DATA.narrative[1330],DATA.narrative[1331])+
 DATA.narrative[1332]+pair(DATA.narrative[1333],DATA.narrative[1334])+
 DATA.narrative[1335]+who(DATA.narrative[1336])+DATA.narrative[1337]+
 DATA.narrative[1338]+
 DATA.narrative[1339]+who(DATA.narrative[1340])+DATA.narrative[1341]+
 DATA.narrative[1342]+
 DATA.narrative[1343]+
 DATA.narrative[1344]+link(DATA.narrative[1345],DATA.narrative[1346])+link(DATA.narrative[1347],DATA.narrative[1348])+DATA.narrative[1349]+
 DATA.narrative[1350]+photo(DATA.narrative[1351])+
 DATA.narrative[1352]+who(DATA.narrative[1353])+DATA.narrative[1354]+
 DATA.narrative[1355]+who(DATA.narrative[1356])+DATA.narrative[1357]+photo(DATA.narrative[1358])+
 DATA.narrative[1359]+who(DATA.narrative[1360])+DATA.narrative[1361]+who(DATA.narrative[1362])+DATA.narrative[1363]+photo(DATA.narrative[1364])+
 DATA.narrative[1365]+photo(DATA.narrative[1366])+
 DATA.narrative[1367]+pair(DATA.narrative[1368],DATA.narrative[1369])+
 DATA.narrative[1370]+photo(DATA.narrative[1371])+
 DATA.narrative[1372]+photo(DATA.narrative[1373])+
 DATA.narrative[1374]+
 DATA.narrative[1375]+pair(DATA.narrative[1376],DATA.narrative[1377])+
 DATA.narrative[1378]+pair(DATA.narrative[1379],DATA.narrative[1380])+
 DATA.narrative[1381]+
 DATA.narrative[1382]+
 DATA.narrative[1383]+
 DATA.narrative[1384]+link(DATA.narrative[1385],DATA.narrative[1386])+DATA.narrative[1387]+
 DATA.narrative[1388]+who(DATA.narrative[1389])+DATA.narrative[1390]+pair(DATA.narrative[1391],DATA.narrative[1392])+
 DATA.narrative[1393]+
 DATA.narrative[1394]+photo(DATA.narrative[1395])+
 DATA.narrative[1396]+who(DATA.narrative[1397])+DATA.narrative[1398]+pair(DATA.narrative[1399],DATA.narrative[1400])+
 DATA.narrative[1401]+
 DATA.narrative[1402]+link(DATA.narrative[1403],DATA.narrative[1404])+link(DATA.narrative[1405],DATA.narrative[1406])+DATA.narrative[1407]+
 DATA.narrative[1408]+pair(DATA.narrative[1409],DATA.narrative[1410])+
 DATA.narrative[1411]+photo(DATA.narrative[1412])+
 DATA.narrative[1413]+photo(DATA.narrative[1414])+
 DATA.narrative[1415]+pair(DATA.narrative[1416],DATA.narrative[1417])+
 DATA.narrative[1418]+pair(DATA.narrative[1419],DATA.narrative[1420])+
 DATA.narrative[1421] +
 DATA.narrative[1422]+pair(DATA.narrative[1423],DATA.narrative[1424])+
 DATA.narrative[1425]+photo(DATA.narrative[1426])+
 DATA.narrative[1427]+pair(DATA.narrative[1428],DATA.narrative[1429])+
 DATA.narrative[1430]+photo(DATA.narrative[1431])+
 DATA.narrative[1432]+who(DATA.narrative[1433])+DATA.narrative[1434]+
 DATA.narrative[1435]+who(DATA.narrative[1436])+DATA.narrative[1437]+who(DATA.narrative[1438])+DATA.narrative[1439]+who(DATA.narrative[1440])+DATA.narrative[1441]+who(DATA.narrative[1442])+DATA.narrative[1443]+pair(DATA.narrative[1444],DATA.narrative[1445])+
 DATA.narrative[1446]+pair(DATA.narrative[1447],DATA.narrative[1448])+
 DATA.narrative[1449]+who(DATA.narrative[1450])+DATA.narrative[1451]+pair(DATA.narrative[1452],DATA.narrative[1453])+
 DATA.narrative[1454]+who(DATA.narrative[1455])+DATA.narrative[1456]+who(DATA.narrative[1457])+DATA.narrative[1458]+photo(DATA.narrative[1459])+
 DATA.narrative[1460]+pair(DATA.narrative[1461],DATA.narrative[1462])+
 DATA.narrative[1463]+
 DATA.narrative[1464]+pair(DATA.narrative[1465],DATA.narrative[1466])+
 DATA.narrative[1467]+
 DATA.narrative[1468]+who(DATA.narrative[1469])+DATA.narrative[1470]+pair(DATA.narrative[1471],DATA.narrative[1472])+
 DATA.narrative[1473]+who(DATA.narrative[1474])+DATA.narrative[1475]+
 DATA.narrative[1476]+
 DATA.narrative[1477]+photo(DATA.narrative[1478])+
 DATA.narrative[1479]+
 DATA.narrative[1480]+who(DATA.narrative[1481])+DATA.narrative[1482]+who(DATA.narrative[1483])+DATA.narrative[1484]+
 DATA.narrative[1485]+
 DATA.narrative[1486]+who(DATA.narrative[1487])+DATA.narrative[1488]+
 DATA.narrative[1489]+
 DATA.narrative[1490]+link(DATA.narrative[1491],DATA.narrative[1492])+DATA.narrative[1493]+
 pairedBook.pages(who)+
 DATA.narrative[1494]+
 DATA.narrative[1495]
}
function recordGuide(){
 let grouped=unique(art.map(a=>a.type)).sort((x,y)=>x.localeCompare(y));
 return DATA.narrative[1496]+
 grouped.map(kind=>DATA.narrative[1497]+esc(kind)+DATA.narrative[1498]+art.filter(a=>a.type===kind).sort((a,b)=>sortDate(a.date)-sortDate(b.date)).map(a=>DATA.narrative[1499]+a.key+DATA.narrative[1500]+(a.url?link(a.title,a.url):esc(a.title))+DATA.narrative[1501]+esc(ends([a.date,a.city,a.credit]))+DATA.narrative[1502]).join(DATA.narrative[1503])+DATA.narrative[1504]).join(DATA.narrative[1505])+DATA.narrative[1506]
}
const codeNumber=n=>String(n).padStart(2,DATA.narrative[1507]);
function book(){library.home()}
function readChapter(i){
 if(i==='top')return library.home();
 library.open(i)
}
function printedAlbum(images,id='',standalone=false,schoolTitle=''){
 const seen=new Set();
 const pages=images.filter(item=>{
  const ref=item.img||item.source;
  if(!ref||seen.has(ref))return false;
  seen.add(ref);return true
 }).sort((a,b)=>(year(a.date)?sortDate(a.date):Infinity)-(year(b.date)?sortDate(b.date):Infinity));
 if(!pages.length)return '';
 const title=schoolTitle||(id?P[id].name+' · Photographs':'Family photographs');
 let html='<section class="album-print '+(standalone?'album-only':'')+'" id="photographs"><h2>'+esc(title)+'</h2><p class="album-intro">'+pages.length+' '+(schoolTitle?(pages.length===1?'record':'records'):(pages.length===1?'picture':'pictures'))+' in date order. Select a linked name to find that person in the online archive. Relatives will need the family code. Select the credit to visit the original source.</p>';
 const figure=item=>{
  const caption=esc(ends([item.text||item.caption,item.guide?item.position:'']));
  const credit=esc(item.credit||'View source');
  const content=item.img?'<img class="album-paper-picture" data-asset="'+item.img+'" alt="'+esc(item.title)+'">':'<div class="album-remote">'+icon('images',26)+'<br>View at the original archive</div>';
  const href=item.url||item.source;
  const people=(item.guide?item.people:subjectIds(item)).map(id=>{
   const name=esc((unsurePosition(item,id)?'Possible · ':'')+P[id].name);
   if(!item.ref||!DATA.site||ownPosition(item,id))return name;
   return '<a href="'+esc(recordURL(item,id,DATA.site))+'">'+name+'</a>'
  });
  const byName=people.length?'<div class="paper-names">'+(item.inscription?'Inscription':'Find in photo')+' · '+people.join(', ')+'</div>':'';
  return '<figure>'+content+'<figcaption><small>'+esc(ends([item.date,item.city,item.context?(item.contextLabel||'Group photograph'):'']))+'</small><h4>'+esc(item.title)+'</h4>'+byName+'<div>'+caption+'</div><footer>'+(href?'<a href="'+esc(href)+'">'+credit+'</a>':credit)+'</footer></figcaption></figure>'
 };
 for(let i=0;i<pages.length;i+=2)html+='<div class="album-pair">'+pages.slice(i,i+2).map(figure).join('')+'</div>';
 return html+'</section>'
}
function printPictures(id=''){
 if(pop.open)pop.close();
 const chosen=$('#picture-subject')?.value;
 const items=id?picturesFrom(familyAlbum(P[id]),chosen,$('#picture-year')?.value).flatMap(row=>row.images):[...art.filter(isPhoto),...linkedPhotos];
 if(!items.length){notify('There are no pictures to print.');return}
 const subject=chosen||(!id?'':familyAlbum(P[id]).subjects.length===1?familyAlbum(P[id]).subjects[0].id:'');const lead=P[subject]?subject:subject?id:'';
 $('#printing').innerHTML='<div class="folio">'+printedAlbum(items,lead,true)+'</div>';
 return output()
}

// Private reading copies. A shared link opens the description, never an automatic download.
const printCopies=(DATA.editions||[]).filter(doc=>doc.group&&/^[a-f0-9]{18}$/.test(doc.ref));
const printSize=doc=>doc.pages.toLocaleString()+(doc.pages===1?' page':' pages')+' · '+Math.max(.1,Math.round(doc.size/104857.6)/10)+' MB';
const printCover=doc=>doc.cover?.startsWith('data:image/webp;base64,')?'<img src="'+esc(doc.cover)+'" alt="">':icon('book-open',22);
function printRelated(kind,ref){
 if(!window.fetchEdition||!ref)return '';
 const matches=printCopies.filter(a=>a[kind]?.includes(ref));
 if(kind==='people')return matches.map(a=>b('printGuide:'+a.ref,icon('file-text',16)+'<span>'+esc(a.title)+'<small>PDF · '+printSize(a)+'</small></span>'+icon('chevron-right',15),'','sb-direct')).join('');
 return matches.map(a=>b('printGuide:'+a.ref,'<span>'+esc(a.title)+'<small>PDF · '+printSize(a)+'</small></span>'+icon('chevron-right',17),'file-text','print-related')).join('')
}
function printGuide(key){
 const doc=printCopies.find(a=>a.ref===key);
 if(!doc||!window.fetchEdition)return false;
 const lists=(DATA.readingLists||[]).filter(v=>doc.lists.includes(v.ref));
 modal(esc(doc.title),'<div class="print-guide"><div class="print-info">'+printCover(doc)+
  '<div><div class="kicker">'+esc(doc.group)+'</div><p>'+esc(doc.desc)+'</p><small>'+printSize(doc)+'</small></div></div>'+
  '<p class="summary sub">Keep this PDF in the family. You can also share a link that asks for the family code.</p>'+
  '<div class="print-choices">'+b('pdf:'+DATA.editions.indexOf(doc),'Download PDF','download','pill solid')+b('printShare:'+doc.ref,'Share link','share-2','choice')+'</div>'+
  (window.shareFamilyRecord?b('printContribute:'+doc.ref,icon('plus',17)+'<span>Share a record<small>Send the editor a document, photo or link</small></span>'+icon('chevron-right',15),'','sb-direct guide-send'):'')+
  (lists.length?'<div class="kicker">Related reading</div>'+lists.map(v=>b('printList:'+v.ref,icon('library',17)+'<span>'+esc(v.title)+'</span>'+icon('chevron-right',15),'','sb-direct')).join(''):'')+
  b('editions','All family PDFs','chevron-left','choice')+'</div>');
 return true
}
function showEditions(){
 modal('Family PDFs','<p class="summary sub">These files include private family information. Keep saved copies within the family.</p>'+
 (printCopies.length?'<div class="print-shelf">'+printCopies.map(doc=>b('printGuide:'+doc.ref,printCover(doc)+
 '<span><small>'+esc(doc.group)+'</small><strong>'+esc(doc.title)+'</strong><small>'+printSize(doc)+'</small></span>'+icon('chevron-right',16),'','print-tile')).join('')+'</div><div class="kicker">Complete volumes and albums</div>':'')+
 DATA.editions.map((a,i)=>printCopies.includes(a)?'':b('pdf:'+i,'<span>'+esc(a.title)+'<small>'+esc(a.desc)+'</small><small>'+printSize(a)+'</small></span>'+icon('download',17),a.ic,'row')).join('')+
 b('print','Print options','printer','pill'))
}
async function downloadEdition(index,originButton=''){
 const doc=DATA.editions[index];
 if(!doc||!window.fetchEdition)return;
 modal(esc(doc.title),'<div class="pdf-result"><p class="summary" role="status" id="pdf-state">Opening private copy…</p><progress aria-label="Downloading PDF" value="0" max="100"></progress><div id="pdf-file"></div></div>'+(originButton||b('editions','Other editions','chevron-left','choice')));
 const progress=$('.pdf-result progress'),state=$('#pdf-state'),file=$('#pdf-file');
 const request=new AbortController();
 const cancel=()=>request.abort();
 pop.addEventListener('close',cancel,{once:true});
 const observer=new MutationObserver(()=>{if(!state.isConnected){cancel();observer.disconnect()}});
 observer.observe(pop,{childList:true});
 try{
  const blob=await window.fetchEdition(index,fraction=>{
   progress.value=Math.round(100*fraction);state.textContent='Preparing PDF · '+progress.value+'%'
  },request.signal);
  if(!state.isConnected||!pop.open||request.signal.aborted)return;
  const link=document.createElement('a');
  link.className='pill solid';link.download=doc.title+'.pdf';
  const url=link.href=URL.createObjectURL(blob);
  link.innerHTML=icon('download',17)+'Save PDF';
  progress.remove();
  state.textContent='Your copy is ready. If the download didn’t start, select Save PDF.';
  file.append(link);
  if(printCopies.includes(doc))file.insertAdjacentHTML('beforeend',b('printGuide:'+doc.ref,'About this PDF','file-text','choice'));
  link.click();
  const cleanup=()=>{setTimeout(()=>URL.revokeObjectURL(url),60000)};
  pop.addEventListener('close',cleanup,{once:true})
 }catch(e){
  if(!state.isConnected||request.signal.aborted)return;
  request.abort();progress.remove();state.textContent='The PDF didn’t finish downloading. Check your connection and try again.';
  file.innerHTML=b((originButton?'schoolPDF:':'pdf:')+index,'Try again','download','pill')
 }finally{
  pop.removeEventListener('close',cancel);
  observer.disconnect()
 }
}
function printOptions(){
 const qty=people.length;
 modal('Print or save a PDF',(DATA.editions?.length&&window.fetchEdition?b('editions','Download a PDF','download','pill solid')+'<p class="summary sub">Or print an edition below. Keep copies within the family.</p>':'<p class="sub summary">Select an edition, then choose your printer or Save as PDF. These copies include private family details.</p>')+
 b('edition:stories','<span>Family stories<small>Illustrated chapters and the record guide</small></span>'+icon('chevron-right',16),'book-open','row')+
 b('printAlbum','<span>Family photographs<small>Pictures, captions and original credits in date order</small></span>'+icon('chevron-right',16),'images','row')+
 b('edition:profiles','<span>Biographies<small>All '+qty+' people, their relatives, profiles and sources</small></span>'+icon('chevron-right',16),'users-round','row')+
 b('edition:full','<span>Complete family book<small>All stories, biographies, timelines, photographs, sources and game results. Over a thousand pages.</small></span>'+icon('chevron-right',16),'printer','row')+
 '<p class="summary sub">For one person, choose the printer icon at the top of their profile.</p>')
}
function paragraphs(text=''){return text.split(/\n+/).filter(Boolean).map(x=>'<p>'+esc(x)+'</p>').join('')}
function bookName(id,single=false){
 const p=P[id];
 return (single?'<span>':'<a href="#page-'+id+'">')+esc(p.name)+(p.uncertain?' ?':'')+(single?'</span>':'</a>')
}
function registerEntry(p,full,single){
 let intro='<div class="register-top">'+(portraitFor(p.id)?avatar(p):'')+'<div><div class="running-label">'+(p.uncertain?'Possible match':'Family register')+'</div><h2>'+esc(p.name)+'</h2><div class="register-meta">'+esc(ends([p.born?'Born '+displayDate(p.born):'',p.place,p.died?'Died '+displayDate(p.died):'',p.deathPlace]))+'</div></div></div>';
 let also=unique([...(p.alias||'').split(' · '),...(p.aliases||[])]).filter(a=>a&&a!==p.name);
 if(also.length)intro+='<div class="register-alias">'+esc(also.join(' · '))+'</div>';
 if(p.note||p.dateNote)intro+='<aside>'+esc([p.note,p.dateNote].filter(Boolean).join(' '))+'</aside>';
 let story=paragraphs(p.bio)+(p.familyChapters&&p.chapters?.length?'<h3 class="journal-title">Family stories</h3>':'')+(p.chapters||[]).map(x=>'<h3>'+esc(x.title)+'</h3>'+paragraphs(x.text)).join('')+
 (p.familyHistory?.length?'<h3>Family history</h3>'+p.familyHistory.map(s=>paragraphs(s)).join(''):'');
 let relations=groupsFor(p).filter(([_k,ids])=>ids.length);
 let relatives=relations.length?'<div class="register-links">'+relations.map(([key,ids])=>'<div><strong>'+key+'</strong> '+ids.map(i=>bookName(i,single)+(unresolvedLink(p.id,i)?' (possible link)':'')+(key==='Siblings'&&half(p.id,i)?' (half)':'')).join(', ')+'</div>').join('')+'</div>':'';
 const timeline=full?chronology(p).filter(e=>e.kind!=='Games'):[];
 let periods='',lastperiod='',yr=0;
 if(timeline.length){
  periods='<h3 class="journal-title">'+(timeline.every(e=>e.echo)?'Family timeline':'Life events')+'</h3>';
  for(const e of timeline){
   const item=e.key?art[recordByKey.get(e.key)]:null,src=e.src||item?.url;
   const label='<b>'+esc(e.title)+'</b>';
   const support=(e.relatedSources||[]).map(([label,url,note])=>'<div class="place"><a href="'+esc(url)+'">'+esc(label)+'</a>'+(note?' · '+esc(note):'')+'</div>').join('');
   const relation=e.who&&!single?eventRelatives(e).map(id=>'<a href="#page-'+id+'">'+esc(P[id].name)+'</a>').join(' · '):'';
   if(e.period&&lastperiod!==e.period)periods+='<div class="print-period">'+esc(e.period)+'</div>';
   lastperiod=e.period;
   let stamp=(e.inferred?'Around ':'')+displayDate(e.when||'');
   periods+='<div class="journal-line"><span class="when">'+(yr===e.y&&stamp===String(e.y)?'':esc(stamp))+'</span><div><div class="place">'+esc(ends([e.kind,e.loc]))+'</div>'+(src?'<a href="'+esc(src)+'">'+label+'</a>':label)+'<div>'+esc(e.text)+'</div>'+support+relation+'</div></div>';
   yr=e.y
  }
 }
 const citations=unique([...(p.externalPhotos||[]).map(a=>'<a href="'+esc(a.source)+'">'+esc(ends([a.title,a.year,a.credit]))+'</a>'),...(p.family?['Family recollections']:[]),...p.sources.map(([t,url])=>url?'<a href="'+esc(url)+'">'+esc(t)+'</a>':esc(t)),...((recordIndex.get(p.id)||[]).map(a=>'<a href="'+esc(a.url)+'">'+esc(ends([a.title,a.date]))+'</a>'))]);
 const refs=citations.length?'<div class="register-sources"><h3>Sources and records</h3>'+citations.join(' · ')+'</div>':'';
 const compact=(!full&&story.length+relatives.length+intro.length<1900)||full&&timeline.length<=3&&story.length<830;
 return '<article class="register-entry '+(compact?'keep':'')+'" id="page-'+p.id+'">'+intro+story+relatives+periods+dateIndex(p,true)+refs+'</article>'
}
function scoreRegister(p){
 let team='',rows='';
 const dates=g=>g.sort??sortDate(g.when);
 for(const g of [...p.games].sort((a,b)=>dates(a)-dates(b))){
  const role=g.teamOnly!=null?'College seasons':g.role;
  if(ends([g.team,g.sport||'Basketball',role])!==team){team=ends([g.team,g.sport||'Basketball',role]);rows+='<tr class="score-team"><th colspan="4">'+esc(team)+'</th></tr>'}
  rows+='<tr><td>'+esc((g.inferred?'c. ':'')+g.when)+'</td><td><a href="'+esc(g.src)+'">'+esc(g.opponent)+'</a>'+(g.exhibition?' *':'')+(g.boxscore?'<br><a href="'+esc(g.boxscore)+'">Box score</a>':'')+'</td><td>'+esc(g.venue)+'</td><td>'+esc(ends([g.result,g.points!=null?g.points+' pts':'',periodSummary(g),g.detail||'',g.teamOnly!=null?g.role:'']))+'</td></tr>'
 }
 return '<section class="scorebook" id="games-'+p.id+'"><h2>'+esc(p.name)+' · Game log</h2><p>Team results come from season schedules. A team score alone does not establish a player’s appearance. Individual performances are identified in the reporting. Coaching results follow the staff assignments listed in the biography. An asterisk indicates an exhibition. '+(p.games.some(x=>x.inferred)?'Dates with “c.” are estimated from the following newspaper edition. Points in the last column refer to the player. ':'')+'Each opponent links to a schedule, recap or box score.</p><table><thead><tr><th>Date</th><th>Opponent</th><th>Venue</th><th>Result</th></tr></thead><tbody>'+rows+'</tbody></table></section>'
}
function printBook(mode='full',id=''){
 if(pop.open)pop.close();
 const single=!!P[id],full=mode==='full',stories=!single&&mode!=='profiles',profiles=mode!=='stories';
 const group=single?[P[id]]:matching('');
 const games=full&&profiles?group.filter(p=>p.games?.length):[];
 const outputNode=$('#printing');
 let html=single?'':'<div class="folio-cover">'+logo+'<div class="running-label">Family edition</div><h1>The Ancestors</h1><div class="edition">'+esc((DATA.branches||[]).slice(1).map(x=>x[1]).join(' · '))+'</div><div class="cover-foot">'+(full?'Stories, biographies and family records':profiles?'The family register':'An illustrated family history')+'<div>'+people.length+' people &nbsp; · &nbsp; '+art.length+' archive items</div></div></div>';
 if(!single)html+='<div class="paper-index" id="paper-index"></div>';
 if(stories)html+=bookHtml().replace(/id="book-contents"/,'');
 if(profiles&&!single)html+='<section class="register-index" id="register-index"><h2>Family register</h2><p>Profiles are listed by first name. A question mark identifies a possible family connection. In the digital edition, choose a name to turn to that profile.</p><div class="person-list">'+group.map(p=>'<div>'+bookName(p.id)+(p.born?' <small>'+esc(year(p.born))+'</small>':'')+'</div>').join('')+'</div></section>';
 if(profiles)html+='<section class="register">'+group.map(p=>registerEntry(p,full,single)).join('')+'</section>';
 const album=full?printedAlbum(single?[...(recordIndex.get(id)||[]).filter(isPhoto),...linkedPhotos.filter(a=>a.people.includes(id))]:[...art.filter(isPhoto),...linkedPhotos],id):'';
 html+=album+games.map(scoreRegister).join('');
 if(stories)html+=recordGuide();
 outputNode.innerHTML='<div class="folio '+(single?'single':'')+'">'+html+'</div>';
 if(!single){
  const body=outputNode.querySelector('.book'),contents=[];
  if(body){
   body.querySelector('header').remove();
   body.querySelector('.actions').remove();
   for(const node of body.querySelectorAll('button[data-act^="person:"]')){
    const id=node.dataset.act.split(':')[1];node.outerHTML=bookName(id,!profiles)
   }
   for(const node of body.querySelectorAll('button[data-act^="artifact:"]')){
    const a=art[Number(node.dataset.act.split(':')[1])];
    node.outerHTML='<a href="'+esc(a.url)+'">'+node.innerHTML+'</a>'
   }
   body.querySelectorAll('h2').forEach((h,i)=>{h.id='paper-chapter-'+i;contents.push([h.id,h.textContent])})
  }
  if(profiles)contents.push(['register-index','Register of '+group.length+' people']);
  if(album)contents.push(['photographs','Family photographs']);
  for(const p of games)contents.push(['games-'+p.id,p.name+' · '+p.games.length+' game results']);
  if(stories)contents.push(['record-guide','Record guide']);
  if(contents.length>1)outputNode.querySelector('.paper-index').innerHTML='<h2>Contents</h2>'+contents.map(([target,title],i)=>'<a href="#'+target+'"><span>'+codeNumber(i+1)+'</span>'+esc(title)+'</a>').join('')+'<p>Dates may be approximate. Published genealogies, family recollections and original documents sometimes disagree. Possible matches are marked. Keep this family edition private.</p>';
  else outputNode.querySelector('.paper-index').remove()
 }
 return output()
}

function start(){
 hide();familyView.reset();library.reset();document.body.classList.remove('family-layout');tab='start';me='';root='';choosing=true;layout='everyone';
 document.body.dataset.page='start';$('#top').innerHTML=$('#dock').innerHTML='';
 stage.innerHTML='<div class="start-wrap">'+archiveNews.stamp()+'<div class="start-main"><section class="start-summary">'+logo+'<div class="kicker">The Ancestors</div><h1>Who’s exploring?</h1><p>Choose your name to see how you’re related to everyone. Guests can explore the same complete family tree.</p>'+b('guest','Explore as a guest','network','pill solid')+'<div class="start-count sub">'+people.length+' people &nbsp; · &nbsp; '+DATA.depth+' generations including possible links</div></section><section class="start-search"><h2>Find yourself</h2>'+field('yourname','Search by name or place')+'<div id="start-results"></div></section></div><div class="start-tools">'+b('theme','','moon','round','Switch theme')+'<a class="archive-admin" href="/admin">Admin</a>'+b('lock','Lock archive','x','choice')+'</div></div>';
 const input=$('#yourname'),list=$('#start-results');
 const preferred=DATA.prominent||[];
 function update(){
  let items=input.value.trim()?matching(input.value):unique([...preferred,...matching('').map(p=>p.id)]).map(i=>P[i]).filter(Boolean);
  streamList(list,items,p=>row(p.id,nameDetails(p,ends([life(p),p.place||p.alias])),'view'),'<p class="sub summary">No match. Try a birth surname or a different spelling, or explore as a guest.</p>');
  list.scrollTop=0
 }
 input.oninput=update;input.onkeydown=e=>pickFromResults(input,list,e);update()
}
function chooseView(id){
 const initial=tab==='start';
 // A shared link is an initial destination, never a saved identity. An
 // explicit return home or change of reader gets a clean set of filters.
 if(!initial&&location.hash)history.replaceState(history.state,'',location.pathname+location.search);
 if(me!==id)storyShelf.resetGuest();
 me=id;choosing=false;peopleCondition=selectedBranch='';hide();
 archiveQuery=archivePerson=helpPerson=globalYear=globalQuery='';
 globalMonth=globalDay=0;onlyRecent=false;archiveType=timelineType='All';recordScope.reset();timelineScope.reset();
 lookupLast=lookupRange=undefined;mapReturn=null;placeSlides=[];
 familyView.reset();library.reset();
 treeIndex.reset();
 if(id){layout='family';familyView.open(id,false)}
 else{root='';layout='index';tab='tree';render()}
 if(initial){openSharedProfile();setTimeout(warmLookups,250)}
}
function changeLayout(next){
 if(next==='index')return treeIndex.open();
 if(!root&&next!=='everyone'){
  modal('Whose tree would you like to see?','<p class="sub summary">Pick a person as the center. You’ll still be exploring as a guest.</p>'+field('centerquery','Find a person')+'<div id="hits"></div>');
  const q=$('#centerquery');
  const update=()=>{streamList($('#hits'),matching(q.value),p=>row(p.id,nameDetails(p,ends([life(p),p.place])),'selectCenter'),'<p class="sub">No matching person</p>')};
  window.nextLayout=next;q.oninput=update;q.onkeydown=e=>pickFromResults(q,$('#hits'),e);update();q.focus();return
 }
 if(next==='family'){familyView.reset();library.reset();return familyView.open(root,false)}
 layout=next;hide();render()
}
function selectCenter(id){root=id;changeLayout(window.nextLayout||'fan')}

// Full-text index stays in the unlocked browser session. Nothing typed is sent to a service.
function cleanWords(x){
 const src=String(x||'').toLowerCase().replace(/[’‘']/g,'');
 if(!/[^\x00-\x7f]/.test(src))return src.replace(/[^a-z0-9]+/g,' ').trim();
 return src.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
const termsFor=x=>[...new Set(cleanWords(x).split(' ').filter(Boolean))];
const wordMatch=(text,terms)=>terms.every(t=>text.includes(t));
const publicNames=p=>[p.name,p.alias,p.maiden,p.chart,...(p.aliases||[])].filter(Boolean).join(' ');
// When people share a name, the names of their relatives are often more useful than a year.
const nameHints=new Map(),similarNames=new Map();
function surnamePair(p){
 const parts=cleanWords(p.name).split(' ').filter(x=>!['sr','jr','ii','iii','iv'].includes(x));
 return parts.length<2?parts[0]:parts[0]+' '+parts.at(-1)
}
for(const person of people){
 const pair=surnamePair(person);
 if(!similarNames.has(pair))similarNames.set(pair,[]);
 similarNames.get(pair).push(person.id)
}
function searchHint(p){
 if(nameHints.has(p.id))return nameHints.get(p.id);
 const twins=similarNames.get(surnamePair(p)).length>1;
 const names=ids=>unique(ids).filter(i=>i&&P[i]).map(i=>P[i].name);
 let tip='';
 if(twins||!(life(p)||p.place||p.alias)){
  const mate=(p.spouses||[]).find(i=>P[i]&&(p.relationships?.[i]||P[i].relationships?.[p.id])==='married');
  const parents=names(p.parents),children=names(p.children);
  const role=(m,f,g)=>p.sex==='M'?m:p.sex==='F'?f:g;
  const relative=Object.entries(p.otherKin||{}).find(([i,rel])=>P[i]&&rel.match(/^Grand(mother|father|parent)$/i));
  if(mate&&P[mate].name!==p.name)tip='Married to '+P[mate].name;
  else if(parents.length)tip=role('Son','Daughter','Child')+' of '+parents.join(' and ');
  else if(children.length)tip=role('Father','Mother','Parent')+' of '+children[0]+(children.length===2?' and '+children[1]:children.length>2?' and '+(children.length-1)+' others':'');
  else if(relative)tip='Grandchild of '+P[relative[0]].name;
  else if(names(p.partners).length)tip='Listed with '+names(p.partners)[0];
  else if(names(p.sibs).length)tip=role('Brother','Sister','Sibling')+' of '+names(p.sibs)[0];
  else if(p.events.length&&p.events[0][0])tip=ends([p.events[0][0],p.events[0][3]?.title])
 }
 nameHints.set(p.id,tip);return tip
}
function nameDetails(p,details){
 const hint=searchHint(p);
 return ends([hint,p.hometown,details&&hint!==details?details:''])
}
function pickFromResults(input,container,event){
 if(event.isComposing||!['ArrowDown','Enter'].includes(event.key))return;
 const target=container.querySelector('button');
 if(!target)return;
 event.preventDefault();
 const id=target.dataset.act?.split(':')[1],name=P[id]&&surnamePair(P[id]);
 const shared=target.nextElementSibling?.dataset.act?.split(':')[1];
 if(event.key==='ArrowDown'||!input.value.trim()||P[shared]&&name===surnamePair(P[shared]))target.focus();
 else target.click()
}
let nameIndex;
function nameMatches(q){
 if(!nameIndex)nameIndex=people.map(p=>({p,name:cleanWords(p.name),label:cleanWords(publicNames(p)),hint:cleanWords(searchHint(p)),other:cleanWords([p.place,p.hometown,p.born,p.died,p.deathPlace,...p.events.map(e=>e[1])].join(' '))})).sort((a,b)=>a.p.name.localeCompare(b.p.name));
 const words=termsFor(q),phrase=cleanWords(q);
 if(!words.length)return nameIndex.map(x=>x.p);
 const ranks=[[],[],[],[],[],[],[]];
 for(const {p,name,label,other,hint} of nameIndex){
  if(!words.every(t=>label.includes(t)||other.includes(t))){
   if(hint&&words.length>=3&&surnamePair(p).split(' ').every(t=>words.includes(t))&&words.every(t=>label.includes(t)||other.includes(t)||hint.includes(t)))ranks[6].push(p);
   continue
  }
  // A surname query should show that household ahead of people who share it as a first name.
  const exactSurname=words.length===1&&surnamePair(p).split(' ').at(-1)===phrase;
  const tier=name===phrase?0:exactSurname?1:name.startsWith(phrase)?2:wordMatch(name,words)?3:wordMatch(label,words)?4:5;
  ranks[tier].push(p)
 }
 if(ranks[1].length>1){
  const order=new Map((DATA.prominent||[]).map((id,i)=>[id,i]));
  ranks[1].sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity))
 }
 return ranks.flat()
}
let textIndex,lookupLast,lookupRange;
const lookupGroups=['People','Biographies','Events','Archive','Book'];
let indexJob;
function makeIndex(){
 if(!indexJob)indexJob=assembleIndex();
 while(!textIndex)indexJob.next();
 return textIndex
}
function warmLookups(){
 if(textIndex)return;
 if(!indexJob)indexJob=assembleIndex();
 const start=performance.now();
 do{indexJob.next()}while(!textIndex&&performance.now()-start<12);
 if(!textIndex)setTimeout(warmLookups,35)
}
function* assembleIndex(){
 let i=0;
 const bios=[],times=[],docs=[],stories=[];
 function add(group,where,title,sub,body,more=''){
  body=(body||'').replace(/\s+/g,' ').trim();
  const label=cleanWords(title+' '+sub);
  const all=label+' '+cleanWords(body+' '+more);
  group.push({...where,title,sub,body,label,all})
 }
 for(const p of people){
  if(++i%12===0)yield;
  const names=publicNames(p);
  add(bios,{id:p.id,n:-1},p.name,'Biography',p.bio,names);
  for(const [n,c]of (p.chapters||[]).entries())add(bios,{id:p.id,n},c.title,p.name,c.text,names);
  if(p.familyHistory?.length)add(bios,{id:p.id,n:-2},'Family history',p.name,p.familyHistory.join(' '),names);
  if(p.note)add(bios,{id:p.id,n:-3},'About the records',p.name,p.note,names);
  if(p.dateNote)add(bios,{id:p.id,n:-4},'About the dates',p.name,p.dateNote,names);
  for(const [n,e]of chronology(p,true).entries()){
   if(e.echo)continue;
   if(++i%80===0)yield;
   const g=e.game;
   const game=g?ends([g.team+' vs. '+g.opponent,g.result,g.points!=null?g.points+' points':'',g.detail,g.role,g.venue]):'';
   add(times,{id:p.id,n,stamp:e.sort},e.title,ends([p.name,e.when]),ends([e.text,game,e.loc]),names+' '+e.kind)
  }
 }
 times.sort((a,b)=>a.stamp-b.stamp);
 for(const [n,a]of art.entries()){
  if(++i%50===0)yield;
  const peopleOnPage=a.ids.filter(k=>P[k]);
  add(docs,{n},a.title,ends([a.date,a.city,a.type]),ends([a.text,a.credit,a.school?.school,a.school?.book,a.school?.edition,...(a.school?.also||[]),peopleOnPage.map(k=>P[k].name).join(', ')]),peopleOnPage.map(k=>publicNames(P[k])).join(' '))
 }
 for(const a of linkedPhotos)add(docs,{extra:a},a.title,ends([a.date,guideNames(a)]),ends([a.caption,a.credit,a.position]),ends([guideNames(a,publicNames),a.city]));
 // Inert templates let us index the family book without fetching its images.
 yield;
 const raw=document.createElement('template');raw.innerHTML=bookHtml();
 for(const [n,head]of raw.content.querySelectorAll('.book h2').entries()){
  const parts=[];
  for(let el=head.nextElementSibling;el&&el.tagName!=='H2'&&!el.classList.contains('book-resources');el=el.nextElementSibling)parts.push(el.textContent);
  add(stories,{n},head.textContent,'Chapter '+(n+1),parts.join(' '))
 }
 familyReader.index(add,stories);pageBooks.index(add,stories);storyShelf.index(add,stories);
 textIndex=[null,bios,times,docs,stories];
 return textIndex
}
function lookupMatches(q){
 const phrase=cleanWords(q),words=termsFor(q);
 const persons=nameMatches(q);
 if(!words.length){
  const firstPeople=DATA.prominent||[];
  return [unique([...firstPeople,...persons.map(p=>p.id)]).map(k=>P[k]).filter(Boolean),[],[],[],[]]
 }
 return makeIndex().map((group,n)=>{
  if(!n)return persons;
  const ranks=[[],[],[],[]];
  for(const hit of group){
   if(!wordMatch(hit.all,words))continue;
   ranks[hit.label.includes(phrase)?0:wordMatch(hit.label,words)?1:hit.all.includes(phrase)?2:3].push(hit)
  }
  return ranks.flat()
 })
}
// Map folded words to display offsets, preserving original accents, apostrophes and punctuation.
function highlights(s,words){
 const ranges=[];
 for(const m of s.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’‘]*/gu)){
  const key=cleanWords(m[0]);
  const word=words.find(t=>key.includes(t));
  if(word)ranges.push([m.index,m.index+m[0].length,word])
 }
 return ranges
}
function excerpt(s,words,snippet=false){
 const ranges=highlights(s,words);
 let lo=0,hi=s.length;
 if(snippet&&hi>164){
  let center=ranges[0]?.[0]||0;
  if(words.length>1&&ranges.length>1){
   let max=-1,region=0;
   const freq=new Map();
   for(const r of ranges)freq.set(r[2],(freq.get(r[2])||0)+1);
   const nearby=new Map();
   for(let left=0,right=0;left<ranges.length;left++){
    while(right<ranges.length&&ranges[right][1]-ranges[left][0]<136){
     const key=ranges[right++][2];
     if(!nearby.has(key))region+=1+1/freq.get(key);
     nearby.set(key,(nearby.get(key)||0)+1)
    }
    if(region>max&&right>left){max=region;center=(ranges[left][0]+ranges[right-1][1])/2}
    const key=ranges[left][2];
    if(nearby.get(key)===1){nearby.delete(key);region-=1+1/freq.get(key)}
    else if(nearby.has(key))nearby.set(key,nearby.get(key)-1);
    else right=left+1
   }
  }
  lo=Math.min(s.length-143,Math.max(0,Math.floor(center)-73));
  if(lo>0)lo=Math.max(s.lastIndexOf(' ',lo)+1,lo-15);
  hi=Math.min(hi,lo+162);
  if(hi<s.length)hi=Math.max(s.lastIndexOf(' ',hi),hi-15)
 }
 let res=lo?'…':'',from=lo;
 for(const [start,end]of ranges){
  if(end<=lo)continue;
  if(start>=hi)break;
  res+=esc(s.slice(from,Math.max(from,start)))+'<mark>'+esc(s.slice(Math.max(start,lo),Math.min(end,hi)))+'</mark>';
  from=end
 }
 return res+esc(s.slice(from,hi))+(hi<s.length?'…':'')
}
function searchFamily(previous=null){
 modal('Search the family',field('query','Names, stories, dates or places')+'<div id="searchscopes"></div><div id="searchstatus" class="sub" role="status"></div><div id="hits" tabindex="-1"></div>');
 pop.className='family-search';
 const fieldQ=$('#query'),choices=$('#searchscopes'),count=$('#searchstatus'),list=$('#hits');
 let matches,words,scope=previous?.scope||0,picked=!!previous,pending;
 fieldQ.value=previous?.value||'';
 function display(restore=false){
  const set=matches[scope];
  choices.hidden=!words.length;
  if(!choices.hidden){
   choices.innerHTML=lookupGroups.map((t,k)=>'<button type="button" aria-pressed="'+(k===scope)+'"><span>'+t+'</span><small>'+matches[k].length.toLocaleString()+'</small></button>').join('');
   [...choices.children].forEach((btn,k)=>btn.onclick=()=>{picked=true;scope=k;display();choices.children[k].focus({preventScroll:true})})
  }
  count.textContent=!words.length?'Choose a person or search across the whole collection.':set.length?set.length.toLocaleString()+' '+(set.length===1?'match':'matches')+' in '+lookupGroups[scope].toLowerCase():'No matches in '+lookupGroups[scope].toLowerCase()+'.';
  streamList(list,set,(v,i)=>{
   if(!scope)return row(v.id,nameDetails(v,ends([life(v),v.place,v.alias])),'person');
   const inner=(scope===3&&!v.extra?'<img alt="" loading="lazy" data-asset="'+art[v.n].img+'">':'')+'<span><small>'+excerpt(v.sub,words)+'</small><strong>'+excerpt(v.title,words)+'</strong><span class="lookup-preview">'+excerpt(v.body,words,true)+'</span></span>'+icon(v.extra?'arrow-up-right':'chevron-right',15);
   return v.extra?'<a href="'+esc(v.extra.source)+'" target="_blank" rel="noopener noreferrer" class="lookup-row">'+inner+'</a>':'<button type="button" class="lookup-row">'+inner+'</button>'
  },'<p class="sub summary">Try another spelling, fewer words or a different section.</p>',restore?(previous.chosen||0)+18:0);
  list.scrollTop=restore?previous.top:0;
  if(restore&&previous.chosen!=null)list.children[previous.chosen]?.focus({preventScroll:true});
 }
 function refresh(restore=false){
  if(!pop.open||!fieldQ.isConnected)return;
  words=termsFor(fieldQ.value);matches=lookupMatches(fieldQ.value);
  if(!words.length){scope=0;picked=false}
  else if(!picked)scope=Math.max(0,matches.findIndex(x=>x.length));
  display(restore);pending=null
 }
 fieldQ.oninput=()=>{clearTimeout(pending);pending=setTimeout(refresh,100)};
 fieldQ.onkeydown=e=>{
  if(e.isComposing||!['Enter','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  if(pending){clearTimeout(pending);refresh()}
  const item=list.querySelector('button,a');
  const same=!scope&&matches[0].length>1&&surnamePair(matches[0][0])===surnamePair(matches[0][1]);
  if(e.key==='Enter'&&!same)item?.click();else item?.focus()
 };
 list.onkeydown=e=>{
  if(!['ArrowDown','ArrowUp'].includes(e.key))return;
  const el=e.target.closest('button,a');if(!el)return;
  e.preventDefault();
  if(e.key==='ArrowDown'){
   const next=el.nextElementSibling;
   if(next?.classList.contains('stream-next'))next.click();
   else next?.focus()
  }
  else (el.previousElementSibling||fieldQ).focus()
 };
 list.onclick=e=>{
  const el=e.target.closest('button,a');if(!el||el.tagName==='A')return;
  e.stopPropagation();
  if(pending){clearTimeout(pending);refresh();return}
  const chosen=Array.prototype.indexOf.call(list.children,el);
  const hit=matches[scope][chosen];
  if(!hit)return;
  lookupLast={top:list.scrollTop,value:fieldQ.value,scope,chosen};
  openLookupResult(scope,hit,matches[scope],words)
 };
 refresh(!!previous);if(!previous)fieldQ.focus({preventScroll:true})
}
const returnSearch=()=>b('searchBack','Results','chevron-left','pill lookup-back','Back to search results');
function openLookupResult(scope,hit,set,words){
 if(scope===3){
  lookupRange=set.filter(v=>!v.extra).map(v=>v.n);
  artifact(hit.n,lookupRange);return
 }
 if(scope===4){
  if(hit.memoir){storyShelf.open(hit.memoir,'search');return}
  if(hit.volume){pageBooks.open(hit.volume+'.'+(hit.n+1),'search');return}
  if(hit.album){familyReader.open(hit.n+1,true);return}
  library.open(hit.n,false,words);
  return
 }
 profile(hit.id);
 const head=panel.querySelector('.bar');
 if(head.firstElementChild.classList.contains('kicker'))head.firstElementChild.outerHTML=returnSearch();
 else head.insertAdjacentHTML('afterbegin',returnSearch());
 if(!scope)return;
 let dest;
 if(scope===2)dest=eventRow(hit.id,hit.n);
 else if(hit.n>=0)dest=panel.querySelector('#chapter-'+hit.n);
 else if(hit.n===-1)dest=panel.querySelector('.bio .chapter-top');
 else if(hit.n===-2)dest=panel.querySelector('.bio h4:not([id])');
 else dest=panel.querySelectorAll('.ev-note')[hit.n===-3&&P[hit.id].dateNote?1:0];
 if(dest)focusLookup(dest,words,panel,false)
}
function focusLookup(dest,words,area,reading){
 const candidates=[dest];
 if(reading){
  for(let el=dest.nextElementSibling;el&&el.tagName!=='H2'&&!el.classList.contains('book-resources');el=el.nextElementSibling)candidates.push(el)
 }else if(dest.nextElementSibling?.classList.contains('content'))candidates.push(...dest.nextElementSibling.children);
 const best=candidates.map(el=>({el,n:words.filter(t=>cleanWords(el.textContent).includes(t)).length})).sort((a,b)=>b.n-a.n)[0].el;
 best.classList.add('found-passage');best.tabIndex=-1;
 const move=()=>{
  if(!area.contains(best))return;
  const gap=reading?48:panel.querySelector('.bar').offsetHeight+(panel.querySelector('.quick-links')?.offsetHeight||0)+(best.matches('.content p')&&best===best.parentElement.firstElementChild?68:34);
  area.scrollTop+=best.getBoundingClientRect().top-area.getBoundingClientRect().top-gap;
 };
 move();best.focus({preventScroll:true});
 requestAnimationFrame(()=>{move();requestAnimationFrame(move)})
}

// Family recollections are a separate, reversible layer on this device.
// Names are looked up from the archive again when opening an encrypted file.
const notebook=(()=>{
 const store=window.memoryStore, entries=new Map();
 const validMember=id=>typeof id==='string'&&Object.hasOwn(P,id);
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
 let skipped=store?.errors||0,draft=null,waiting=false,incoming=null,lastPage='';
 const ordered=items=>[...items].sort((a,b)=>sortDate(when(b)||'0000')-sortDate(when(a)||'0000')||b.changed-a.changed);
 // A shared recollection does not imply that everyone in it is pictured.
 const peopleIn=o=>unique([o.person,...(o.also||[]),...o.tags.map(t=>t.id)]);
 const albumPhoto=(o,id)=>o.image&&(o.person===id||o.tags.some(t=>t.id===id));
 const articles=id=>DATA.clippings?.[id]||[];
 const articleFor=o=>o.sourceKey&&articles(o.person).find(a=>a.key===o.sourceKey);
 const cited=a=>a?'<div class="memo-citation">'+link(a.headline,a.url)+'<small>'+esc(a.paper+' · Published '+a.date)+'</small></div>':'';
 const savedArticle=(id,a)=>forPerson(id).find(o=>o.person===id&&o.sourceKey===a.key);
 const forPerson=id=>ordered([...entries.values()].filter(o=>peopleIn(o).includes(id)));
 function when(o){
  if(!o.year)return '';
  if(!o.month)return String(o.year);
  return calendarMonths[o.month-1]+(o.day?' '+o.day+', ':' ')+o.year
 }
 function validDate(y,m,d){
  return [y,m,d].every(Number.isInteger)&&(!y||y>=1000&&y<=9999)&&m>=0&&m<=12&&d>=0&&(!m||y>0)&&(!d||m&&d<=new Date(y,m,0).getDate())
 }
 function validate(o){
  if(!o||o.format!==1||typeof o.id!=='string'||!uuid.test(o.id)||!validMember(o.person)||!Number.isSafeInteger(o.changed)||o.changed<=0||
     !['title','body','author','image'].every(k=>typeof o[k]==='string')||!o.title.trim()||!validDate(o.year,o.month,o.day)||!Array.isArray(o.tags))throw Error('Invalid entry');
  if(o.also!==undefined&&(!Array.isArray(o.also)||!o.also.every(validMember)||o.also.includes(o.person)||new Set(o.also).size!==o.also.length))throw Error('Invalid links');
  if(o.sourceKey!==undefined&&(typeof o.sourceKey!=='string'||!/^[a-z0-9]{1,24}$/.test(o.sourceKey)))throw Error('Invalid reference');
  if(o.image){
   if(!o.image.startsWith('data:image/jpeg;base64,')||!Number.isInteger(o.width)||!Number.isInteger(o.height)||Math.max(o.width,o.height)>2304||Math.min(o.width,o.height)<1)throw Error('Invalid photo');
  }else if(o.tags.length||!o.body.trim())throw Error('Incomplete entry');
  const ids=new Set();
  for(const t of o.tags){
   if(!t||!validMember(t.id)||ids.has(t.id)||![t.x,t.y,t.size].every(n=>Number.isFinite(n)&&n>=0&&n<=1)||t.size<.02)throw Error('Invalid tag');
   ids.add(t.id)
  }
  return o
 }
 for(const o of store?.items||[]){
  try{entries.set(validate(o).id,o)}catch{skipped++}
 }
 if(store)store.items.length=0;
 function contribute(p,put){
  for(const o of forPerson(p.id)){
   put(when(o),'Memories',o.title,o.body,'',{memo:o.id,by:o.author,ownDevice:true,image:!!albumPhoto(o,p.id)})
  }
 }
 function archive(){
  return typeof store==='undefined'?'':b('notebook','Family memories<span>'+entries.size+'</span>','book-open','notebook-open')
 }
 function gallery(p){
  const photos=forPerson(p.id).filter(o=>albumPhoto(o,p.id));
  if(!photos.length)return '';
  return '<section class="device-album"><div class="kicker">Photos on this device</div><div class="device-grid">'+photos.map(o=>tile(o,p.id)).join('')+'</div></section>'
 }
 function tile(o,id=''){
  const thumb=o.image?'<img class="memo-thumb" loading="lazy" alt="" data-local-picture="'+o.id+'">':icon('book-open',22);
  return b('readMemo:'+o.id+'~'+id,thumb+'<span><strong>'+esc(o.title)+'</strong><small>'+esc(ends([when(o),o.author||P[o.person].name]))+'</small></span>'+icon('chevron-right',15),'','memo-row')
 }
 function showImages(root){
  for(const img of root.querySelectorAll('[data-local-picture]')){
   const o=entries.get(img.dataset.localPicture);
   if(o?.image)img.setAttribute(img.localName==='image'?'href':'src',o.image)
  }
 }
 function prominent(p){return p.familyChapters&&!!p.hometown}
 function personalSection(p){
  const mine=forPerson(p.id),total=articles(p.id).length;
  const left=articles(p.id).filter(a=>!savedArticle(p.id,a)).length;
  const leads=total?b('articleList:'+p.id,icon('file-text',16)+'<span>Newspaper matches <small>'+(left?left+' unverified':'Saved here')+'</small></span>'+icon('chevron-right',15),'','memo-leads'):'';
  const memories=mine.map(o=>{
   const body=o.body.trim(),excerpt=body.length>260?body.slice(0,257).replace(/\s+\S*$/,'')+'…':body;
   return '<article class="memo-story-card">'+b('readMemo:'+o.id+'~'+p.id,
    '<small>'+esc(ends([when(o),o.author,articleFor(o)?.paper,'This device']))+'</small>'+
    '<strong>'+esc(o.title)+icon('chevron-right',16)+'</strong>'+
    (o.image?'<img loading="lazy" data-local-picture="'+o.id+'" alt="">':'')+
    (body?'<span>'+esc(excerpt)+'</span>':''),'','memo-excerpt')+'</article>'
  }).join('');
  return '<section id="device-stories" class="memo-personal"><div class="memo-heading"><span class="kicker">'+esc(first(p))+'’s memories</span>'+
   (store?b('memoryFile:'+p.id,'Files','archive','choice','Import or export memories'):'')+'</div>'+
   memories+(store?'<div class="memo-tools">'+b('newMemo:'+p.id,'Story','plus','pill solid','Add a story')+b('newMilestone:'+p.id,'Life event','calendar-days','pill','Add a life event')+b('newPortrait:'+p.id,'Portrait','image','pill','Add a portrait')+'</div>'+
   '<p class="memo-hint">Saved in this browser. Use Files to share an encrypted copy.</p>':'')+leads+'</section>'
 }
 function articleList(id){
  if(!validMember(id)||!articles(id).length)return;
  const p=P[id];
  sheet('Newspaper matches','<div class="memo-warning"><div class="kicker">Unverified · '+esc(p.name)+'</div>'+
   '<p>'+esc(articles(id).length===1?'This report uses the same name in coverage of '+p.hometown+'. It does not identify the family.':'These reports use the same name in coverage of '+p.hometown+'. They do not identify the family. Each could describe a different person.')+'</p></div>'+
   '<p class="sub">Only save a story you can confirm. Dates below refer to publication.</p>'+
   articles(id).map(a=>{
    const saved=savedArticle(id,a);
    return '<article class="memo-clipping"><div class="kicker">'+esc(a.topic+' · '+a.date)+'</div><h3>'+esc(a.title)+'</h3>'+
     '<p>'+esc(a.body)+'</p>'+cited(a)+(saved?b('readMemo:'+saved.id+'~'+id,'View saved memory','check','pill'):
      store?b('articleDraft:'+id+'~'+a.key,'Review for this profile','file-text','pill'):'')+'</article>'
   }).join(''),'memo-reader')
 }
 function articleDraft(value){
  const [id,key]=value.split('~'),a=articles(id).find(x=>x.key===key);
  if(!a||!validMember(id))return;
  const saved=savedArticle(id,a);
  if(saved){open(saved.id+'~'+id);return}
  edit(id,null,false,a)
 }
 function section(p){
  if(prominent(p))return personalSection(p);
  if(typeof store==='undefined')return '';
  const mine=forPerson(p.id);
  return '<section id="device-stories"><div class="memo-callout">'+b('newMemo:'+p.id,'Add a memory','plus','pill memo-add')+
   b('notebook',mine.length?mine.length+' on this device':'Your memories','book-open','choice')+'</div>'+
   (mine.length?'<div class="memo-cards">'+mine.map(o=>tile(o,p.id)).join('')+'</div>':'')+'</section>'
 }
 function sheet(title,html,cls=''){
  if(draft||waiting)return;
  modal(title,html);
  pop.className='notebook '+cls;
  showImages(pop)
 }
 function alertBox(){
  return '<p class="memo-message" role="status" hidden></p>'
 }
 function feedback(s){
  const el=pop.querySelector('.memo-message');
  if(el){el.textContent=s;el.hidden=false;el.scrollIntoView({block:'nearest'})}
  else notify(s)
 }
 function availability(){
  if(store)return true;
  sheet('Family memories','<p>This browser could not open encrypted storage. Try a normal browsing window with site storage enabled. The shared archive is still available.</p>');
  return false
 }
 const notice='These memories are encrypted in this browser. Anyone who unlocks the archive here can read them. They do not sync automatically. Save a file before clearing browser data.';
 function panelHome(){
  if(!availability())return;
  lastPage='library';
  sheet('Family memories','<p class="sub memo-notice">'+notice+'</p>'+
   (skipped?'<p class="memo-message">Some entries from another edition could not be opened. The originals remain on this device.</p>':'')+
   '<div class="memo-toolbar">'+b('chooseMemo','Add a memory','plus','pill solid')+b('importMemo','Open file','archive','pill')+(entries.size?b('exportMemos','Export all','download','pill'):'')+'</div>'+alertBox()+
   '<input id="story-file" type="file" hidden>'+
   (entries.size?field('memo-search','Find a name or memory')+'<section class="memo-cards" id="library-results"></section>':
   '<div class="empty-memo">'+icon('book-open',34)+'<h3>What do you remember?</h3><p>Add a photograph, a favorite saying or a moment you shared. You can add more people to a photo by tapping where they are.</p></div>'));
  const input=$('#memo-search'),out=$('#library-results');
  if(input){
   const list=ordered(entries.values());
   input.oninput=()=>{
    const words=termsFor(input.value);
    const hits=list.filter(o=>{
     if(!words.length)return true;
     const text=cleanWords([o.title,o.body,o.author,when(o),...peopleIn(o).map(i=>P[i].name)].join(' '));
     return words.every(term=>text.includes(term))
    });
    out.innerHTML=hits.map(o=>tile(o)).join('')||'<p class="sub">No memories match that search.</p>';
    showImages(out)
   };input.oninput()
  }
  $('#story-file').onchange=previewFile
 }
 function choose(){
  if(!availability())return;
  sheet('Who is it about?',field('memo-name','Find a person')+'<div id="who-memory"></div>');
  const input=$('#memo-name'),list=$('#who-memory');
  input.oninput=()=>{
   list.innerHTML=matching(input.value).map(p=>row(p.id,nameDetails(p,ends([life(p),p.place])),'newMemo')).join('')||'<p>No matching person.</p>'
  };
  input.oninput();input.focus()
 }
 function closeGuard(){
  if(waiting)return false;
  if(draft?.dirty&&!confirm('Discard the changes to this memory?'))return false;
  draft=null;incoming=null;return true
 }
 function close(){
  if(!closeGuard())return false;
  pop.close();return true
 }
 function mark(){
  if(draft)draft.dirty=true
 }
 function edit(id,existing,portrait=false,article=null,event=false){
  if(!availability()||!validMember(id)||waiting||draft)return;
  const p=P[id],o=existing?{...existing,tags:existing.tags.map(t=>({...t}))}:{format:1,id:crypto.randomUUID(),person:id,title:'',body:'',author:'',year:0,month:0,day:0,image:'',tags:[]};
  const name=esc(first(p));
  if(portrait)o.title='Portrait of '+p.name;
  if(article)Object.assign(o,{sourceKey:article.key,title:article.title,body:article.body,year:article.year});
  const siblings=unique([...(p.sibs||[]),...(o.also||[])]);
  const linked=!portrait&&!o.sourceKey&&siblings.length?'<fieldset class="memo-siblings"><legend>Also add this memory to <small>Optional</small></legend><div>'+
   siblings.map(i=>'<label><input type="checkbox" name="also" value="'+esc(i)+'"'+(o.also?.includes(i)?' checked':'')+'>'+esc(P[i].name)+'</label>').join('')+
   '</div><small>Only select siblings who share this memory. Label people in a photo separately.</small></fieldset>':'';
  sheet(portrait?'Add a portrait':existing?'Edit memory':article?'Review the match':event?'Add a life event':'Add a memory',
   '<form id="memory-form"><div class="memo-about">'+avatar(p)+'<div><div class="kicker">About</div><strong>'+esc(p.name)+'</strong></div></div>'+
   cited(articleFor(o))+(article?'<div class="memo-warning"><label><input id="verify-article" type="checkbox" required><span>I know this article refers to '+esc(p.name)+' in this family.</span></label><p>The event year is filled in. Add a month or day only if known.</p></div>':'')+
   '<label>Title<input id="memo-title" placeholder="A moment you remember" autocomplete="off" required></label>'+
   '<fieldset class="memo-date"><legend>When <small>'+(event?'Year required':'Optional')+'</small></legend><div>'+
   '<input id="memo-year" aria-label="Year" inputmode="numeric" maxlength="4" pattern="[1-9][0-9]{3}" placeholder="Year"'+(event?' required':'')+'>'+
   '<select aria-label="Month" id="memo-month"><option value="">Month</option>'+calendarMonths.map((m,i)=>'<option value="'+(i+1)+'">'+m+'</option>').join('')+'</select>'+
   '<input aria-label="Day" id="memo-day" inputmode="numeric" maxlength="2" placeholder="Day"></div></fieldset>'+
   '<label>Story<textarea id="memo-body" rows="5" placeholder="What would you like the family to remember about '+name+'?"></textarea></label>'+
   '<label>Told by <small>Optional</small><input id="memo-by" placeholder="A name or source" autocomplete="off"></label>'+linked+
   '<div class="memo-photo-tools">'+b('choosePhoto','Add photo','image','pill')+b('clearPhoto','Remove photo','x','choice')+'</div><input type="file" id="memo-file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" hidden>'+
   '<div id="memo-photo-panel"></div><p class="memo-notice sub">'+notice+'</p>'+alertBox()+
   '<div class="memo-actions">'+b('closepop','Cancel','','choice')+'<button type="submit" id="save-memory" class="pill solid">'+icon('check',16)+'Save memory</button></div></form>');
  draft={o,dirty:false,target:id,revision:0,portrait};
  for(const [key,value] of Object.entries({title:o.title,year:o.year||'',month:o.month||'',day:o.day||'',body:o.body,by:o.author}))$('#memo-'+key).value=value;
  const form=$('#memory-form');
  if(article){
   const agree=$('#verify-article'),submit=$('#save-memory');
   submit.disabled=true;
   agree.onchange=()=>{submit.disabled=!!draft?.readingPhoto||!agree.checked}
  }else if(event){
   $('#memo-title').placeholder='A milestone or achievement';
   $('#save-memory').innerHTML=icon('check',16)+'Save life event'
  }
  form.addEventListener('input',mark);
  form.onsubmit=save;
  $('#memo-file').onchange=photoChosen;
  if(portrait){
   const lead=$('.memo-about'),tools=$('.memo-photo-tools'),picture=$('#memo-photo-panel');
   lead.after(tools,picture);
   lead.insertAdjacentHTML('afterend','<p class="sub">Choose a photo, then tap '+name+' to frame the portrait. The full photo will also go into your family memories on this device.</p>');
   $('#save-memory').innerHTML=icon('check',16)+'Save portrait'
  }
  renderPhotoEditor();
  if(portrait)$('#memo-file').click()
 }
 function jpegData(file){
  return new Promise((resolve,reject)=>{
   if(!file||!/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type)){reject(Error('Unsupported image'));return}
   const img=new Image(),url=URL.createObjectURL(file);
   img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Photo could not be read'))};
   img.onload=()=>{
    URL.revokeObjectURL(url);
    try{
     const ratio=Math.min(1,2304/Math.max(img.naturalWidth,img.naturalHeight));
     const canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
     canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
     const ctx=canvas.getContext('2d');
     ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
     ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const result={image:canvas.toDataURL('image/jpeg',.9),width:canvas.width,height:canvas.height};
     if(!result.image.startsWith('data:image/jpeg;base64,'))throw Error('Image could not be saved');
     resolve(result)
    }catch(e){reject(e)}
   };
   img.src=url
  })
 }
 async function photoChosen(e){
  const file=e.target.files?.[0];
  e.target.value='';
  if(!file||!draft)return;
  const state=draft,revision=++state.revision;
  state.readingPhoto=true;
  $('#save-memory').disabled=true;
  try{
   const photo=await jpegData(file);
   if(draft!==state||revision!==state.revision)return;
   Object.assign(state.o,photo,{tags:[]});
   state.target=state.o.person;
   mark();renderPhotoEditor();
   $('#memo-photo-panel').scrollIntoView({block:'nearest'})
  }catch{if(draft===state)feedback('Your browser could not open this photo. Try a JPEG, PNG or WebP image.')}
  finally{if(draft===state&&revision===state.revision){state.readingPhoto=false;$('#save-memory').disabled=$('#verify-article')?.checked===false}}
 }
 function clearPhoto(){
  if(!draft||waiting)return;
  draft.revision++;Object.assign(draft.o,{image:'',tags:[]});delete draft.o.width;delete draft.o.height;
  draft.readingPhoto=false;$('#save-memory').disabled=$('#verify-article')?.checked===false;mark();renderPhotoEditor()
 }
 function renderPhotoEditor(){
  const {o}=draft,box=$('#memo-photo-panel');
  $('[data-act="clearPhoto"]').hidden=!o.image;
  $('[data-act="choosePhoto"]').innerHTML=icon('image',16)+(o.image?'Change photo':'Add photo');
  box.innerHTML='';
  if(!o.image)return;
  box.innerHTML='<div class="memo-tag-top"><strong>Who’s in the photo?</strong><p class="sub" id="tag-where" aria-live="polite"></p></div>'+
   '<div class="memo-place" tabindex="0" role="button" aria-label="Mark a person. Tap the photo, or press Enter to start at the center and use the arrow keys to move."><img alt="Your photograph"><div class="memo-marks"></div></div>'+
   '<div class="memo-tags" id="marked-people"></div><div id="mark-tool"></div>'+
   field('memo-tag-name','Find a person to mark')+'<div id="memo-tag-results"></div>'+
   (draft.portrait?'<div id="memo-preview" class="memo-preview" hidden></div>':'<p class="sub">You can leave places and keepsakes unmarked. The saved copy has no location metadata and is up to 2,304 pixels on its longest side.</p>');
  const photo=box.querySelector('.memo-place'),img=photo.querySelector('img'),q=$('#memo-tag-name');
  img.src=o.image;img.draggable=false;
  function place(x,y){
   const id=draft.target;
   if(!id||waiting)return;
   let point=o.tags.find(t=>t.id===id);
   if(!point){point={id,size:.2};o.tags.push(point)}
   point.x=Math.max(0,Math.min(1,x));point.y=Math.max(0,Math.min(1,y));
   mark();markers()
  }
  photo.onclick=e=>{
   const r=img.getBoundingClientRect();
   if(r.width&&r.height)place((e.clientX-r.x)/r.width,(e.clientY-r.y)/r.height)
  };
  photo.onkeydown=e=>{
   const mv={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1],Enter:[0,0],' ':[0,0]}[e.key];
   if(!mv)return;
   e.preventDefault();e.stopPropagation();
   const tag=o.tags.find(t=>t.id===draft.target),step=e.shiftKey?.05:.01;
   place((tag?.x??.5)+step*mv[0],(tag?.y??.5)+step*mv[1])
  };
  q.oninput=()=>{
   $('#memo-tag-results').innerHTML=q.value.trim()?matching(q.value).map(person=>row(person.id,nameDetails(person,ends([life(person),person.place])),'markMemo')).join('')||'<p>No matching names.</p>':''
  };
  q.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#memo-tag-results button')?.click()}};
  markers()
 }
 function previewFrame(){
  const el=$('#memo-preview');
  if(!el||!draft)return;
  const o=draft.o,render=portraitPicker.preview(o,o.person);
  el.hidden=!render;
  if(render){
   el.innerHTML=render+'<div><div class="kicker">Portrait preview</div><strong>'+esc(P[o.person].name)+'</strong></div>';
   el.querySelector('image').setAttribute('href',o.image)
  }
 }
 function markers(){
  if(!draft)return;
  const {target,o}=draft,selected=o.tags.find(t=>t.id===target);
  $('#tag-where').textContent='Tap '+P[target].name+' in the picture. You can also search for another person.';
  $('.memo-marks').innerHTML=o.tags.map(t=>{
   const size=t.size*Math.min(o.width,o.height);
   return '<i class="'+(t.id===target?'selected':'')+'" style="left:'+t.x*100+'%;top:'+t.y*100+'%;width:'+size/o.width*100+'%;height:'+size/o.height*100+'%"></i>'
  }).join('');
  $('#marked-people').innerHTML=unique([o.person,...o.tags.map(t=>t.id),target]).map(id=>b('markMemo:'+id,esc(P[id].name),o.tags.some(t=>t.id===id)?'check':'focus','pill'+(id===target?' solid':''))).join('');
  $('#mark-tool').innerHTML=selected?'<label>Frame size<input id="memo-scale" type="range" min="2" max="100" step="1" value="'+Math.round(selected.size*100)+'"></label>'+b('unmarkMemo','Remove label','x','choice'):'';
  previewFrame();
  if(selected)$('#memo-scale').oninput=e=>{
   selected.size=Number(e.target.value)/100;
   const mark=$('.memo-marks i.selected'),size=selected.size*Math.min(o.width,o.height);
   mark.style.width=size/o.width*100+'%';mark.style.height=size/o.height*100+'%';markDirty();previewFrame()
  }
  function markDirty(){draft.dirty=true}
 }
 function tag(id){
  if(!draft||!validMember(id)||waiting)return;
  draft.target=id;$('#memo-tag-name').value='';$('#memo-tag-results').innerHTML='';markers();
  $('.memo-place').focus({preventScroll:true});$('.memo-place').scrollIntoView({block:'center'})
 }
 function changed(){
  portraitPicker.reload(true);
  logs.clear();ownLogs.clear();globalEvents=null;textIndex=null;indexJob=null;
  if(current&&!panel.hidden){
   const at=panel.scrollTop;
   profile(current,false);
   panel.scrollTop=at
  }
  const badge=$('.notebook-open span');if(badge)badge.textContent=String(entries.size);
  if(tab==='timeline')timeline();
  setTimeout(warmLookups,120)
 }
 function errorText(e){
  if(e?.message==='Stale entry')return 'This entry changed in another tab. Reopen the archive to see the latest copy.';
  if(e?.name==='QuotaExceededError')return 'This browser is out of space. Try a smaller photo, or export your saved memories before making room.';
  return 'Couldn’t save on this device. Please check your browser’s storage settings.'
 }
 async function write(save,remove=[]){
  if(waiting)return false;
  waiting=true;
  const el=pop.querySelector('.inset');el.inert=true;
  try{
   await store.change(save,remove);
   for(const o of save)entries.set(o.id,o);
   for(const id of remove)entries.delete(id);
   return true
  }catch(e){feedback(errorText(e));return false}
  finally{el.inert=false;waiting=false}
 }
 async function save(e){
  e.preventDefault();
  if(!draft||waiting||$('#save-memory').disabled)return;
  const value=id=>$('#memo-'+id).value.trim();
  const y=value('year'),m=value('month'),d=value('day');
  if(!validDate(+y,+m,+d)||d&&!/^\d{1,2}$/.test(d)||d&&+d===0){feedback('Enter a valid year, or add a month and day that go together.');return}
  const o={...draft.o,title:value('title'),author:value('by'),body:value('body'),year:+y,month:+m,day:+d,changed:Date.now()};
  if(pop.querySelector('.memo-siblings'))o.also=[...pop.querySelectorAll('input[name="also"]:checked')].map(el=>el.value);
  if(!o.title){feedback('Give the memory a title.');return}
  if(draft.portrait){
   if(!o.image){feedback('Choose a photo first.');return}
   if(!o.tags.some(t=>t.id===o.person)){feedback('Tap '+P[o.person].name+' in the photo to set the portrait.');tag(o.person);return}
  }
  if(!o.body&&!o.image){feedback('Add a story or a photo to this memory.');return}
  try{validate(o)}catch{feedback('Check the date and photo before saving.');return}
  const portrait=draft.portrait;
  if(await write([o])){
   let set=false;
   if(portrait){
    waiting=true;
    try{await portraitPicker.setFromMemory(o.person,o.id);set=true}
    catch{}finally{waiting=false}
   }
   draft=null;pop.close();changed();
   if(!current||!peopleIn(o).includes(current))profile(o.person);
   if(set){panel.scrollTop=0;notify('Portrait saved in this browser')}
   else{jump('device-stories');notify(portrait?'Photo saved. Reopen the archive to choose it as a portrait.':'Saved on this device')}
  }
 }
 const sourceOf=o=>ends([when(o),o.author?'Told by '+o.author:'','On this device']);
 function open(value){
  const [key,from]=value.split('~');
  const o=entries.get(key);
  if(!o||draft||waiting)return;
  lastPage=from?'profile':'library';
  const list=o.tags.slice().sort((a,b)=>a.x-b.x);
  sheet('Family memory','<article class="memo-reading"><h3>'+esc(o.title)+'</h3><p class="sub">'+esc(sourceOf(o))+'</p>'+
   (o.image?'<div class="memo-zoom"><svg role="img" aria-label="'+esc(o.title)+'"><image x="0" y="0" width="'+o.width+'" height="'+o.height+'"></image></svg></div>'+
    '<div class="memo-tags">'+b('memoFull','Full photo','maximize-2','pill solid')+list.map(t=>b('memoFocus:'+t.id,esc(P[t.id].name),'focus','pill')).join('')+'</div>':'')+
   '<p class="memo-prose">'+esc(o.body)+'</p>'+cited(articleFor(o))+'<div class="kicker">Linked profiles</div>'+peopleIn(o).map(id=>row(id,life(P[id]),'memoPerson')).join('')+
   '<div class="memo-toolbar">'+b('modifyMemo:'+key,'Edit','file-text','pill')+b('exportMemos:'+key,'Export','download','pill')+
   b('deleteMemo:'+key,'Delete','','choice')+'</div>'+alertBox()+b('notebook','All memories on this device','chevron-left','choice')+'</article>','memo-reader');
  if(!o.image)return;
  const svg=$('.memo-zoom svg'),photo=svg.querySelector('image');
  photo.setAttribute('href',o.image);
  const zoom=d3.zoom().scaleExtent([.01,200]).on('zoom',e=>photo.setAttribute('transform',e.transform));
  d3.select(svg).call(zoom);
  function focus(id){
   if(!svg.isConnected)return;
   const chosen=o.tags.find(t=>t.id===id);
   const w=svg.clientWidth,h=svg.clientHeight;
   const base=Math.min(w/o.width,h/o.height);
   const scale=chosen?Math.max(base,Math.min(w,h)/Math.min(o.width,o.height)/chosen.size/1.6):base;
   const x=(chosen?.x??.5)*o.width,y=(chosen?.y??.5)*o.height;
   const dx=w>o.width*scale?(w-o.width*scale)/2:Math.max(w-o.width*scale,Math.min(0,w/2-x*scale));
   const dy=h>o.height*scale?(h-o.height*scale)/2:Math.max(h-o.height*scale,Math.min(0,h/2-y*scale));
   d3.select(svg).call(zoom.transform,d3.zoomIdentity.translate(dx,dy).scale(scale));
   for(const el of pop.querySelectorAll('.memo-tags button')){
    const on=el.dataset.act===(chosen?'memoFocus:'+id:'memoFull');
    el.classList.toggle('solid',on);el.setAttribute('aria-pressed',String(on))
   }
  }
  pop.querySelector('[data-act="memoFull"]').onclick=()=>focus('');
  for(const el of pop.querySelectorAll('[data-act^="memoFocus:"]'))el.onclick=()=>focus(el.dataset.act.slice(10));
  focus('');
  if(from&&list.length>1&&list.some(t=>t.id===from))focus(from)
 }
 async function remove(id){
  const o=entries.get(id);if(!o||!confirm('Remove this memory from this device? Exported copies will stay intact.'))return;
  if(await write([],[id])){
   pop.close();changed();
   if(lastPage==='library')panelHome();
   notify('Removed from this device')
  }
 }
 function memoryFile(id){
  if(!validMember(id)||!availability())return;
  const mine=forPerson(id);
  lastPage='file';
  sheet('Memory files','<h3>'+esc(P[id].name)+'</h3><p class="sub">'+notice+'</p>'+
   (mine.length?'<p>Export includes these stories, full photos and links to other people in each memory.</p><div class="memo-review">'+mine.map(o=>'<article><strong>'+esc(o.title)+'</strong><small>'+esc(peopleIn(o).map(i=>P[i].name).join(', '))+'</small></article>').join('')+'</div>':'')+
   '<div class="memo-toolbar">'+(mine.length?b('exportProfile:'+id,'Export '+mine.length+(mine.length===1?' memory':' memories'),'download','pill solid'):'')+b('importMemo','Open file','archive','pill')+'</div>'+
   '<input id="story-file" type="file" hidden><p class="sub">Open a family .ancestors file to review its contents before importing.</p>'+alertBox()+
   b('notebook','All memories on this device','book-open','choice'));
  $('#story-file').onchange=previewFile
 }
 async function send(id,profileId){
  if(!entries.size||waiting)return;
  const rows=profileId?forPerson(profileId):id?[entries.get(id)]:[...entries.values()];
  if(!rows[0])return;
  try{
   const file=await store.pack(rows),url=URL.createObjectURL(file);
   const a=document.createElement('a');a.href=url;a.download='Family memories.ancestors';
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
   feedback('Keep this file private. A relative with archive access can use Family memories → Open file to read a copy.')
  }catch{feedback('The export could not be created. Try exporting a single entry.')}
 }
 async function previewFile(e){
  const field=e.target,file=field.files?.[0];field.value='';
  if(!file||waiting)return;
  try{
   const rows=await store.unpack(file);
   if(!Array.isArray(rows)||!rows.length)throw Error();
   const fresh=[],seen=new Set();
   let conflict=0;
   for(const o of rows){
    validate(o);
    if(seen.has(o.id))throw Error();
    seen.add(o.id);
    if(entries.has(o.id)){
     if(entries.get(o.id).changed!==o.changed)conflict++;
     continue
    }
    if(o.image){
     const img=new Image();img.src=o.image;
     await img.decode();
     if(img.naturalWidth!==o.width||img.naturalHeight!==o.height)throw Error()
    }
    fresh.push(o)
   }
   if(!field.isConnected||!pop.open)return;
   incoming=fresh;
   const existing=rows.length-fresh.length;
   const summary=fresh.length?'Import '+fresh.length+' new '+(fresh.length===1?'memory':'memories')+' into this browser?':
    rows.length===1?'This memory is already on this device.':'These memories are already on this device.';
   const differences=conflict===1?'One entry differs from your saved copy. ':conflict?conflict+' entries differ from your saved copies. ':'';
   sheet('Review memories','<p>'+summary+'</p>'+
    (existing?'<p class="sub">'+(fresh.length?existing+' already saved here. ':'')+differences+(existing===1?'Your saved version will be kept.':'Your saved versions will be kept.')+'</p>':'')+
    '<div class="memo-review">'+fresh.map(o=>'<article><strong>'+esc(o.title)+'</strong><small>'+esc(ends([peopleIn(o).map(id=>P[id].name).join(', '),when(o),o.author]))+'</small>'+
    (o.image?'<img alt="">':'')+'<p class="memo-prose">'+esc(o.body)+'</p>'+cited(articleFor(o))+'</article>').join('')+'</div>'+
    alertBox()+'<div class="memo-actions">'+b('notebook',fresh.length?'Cancel':'Back','','choice')+(fresh.length?b('confirmMemos','Import memories','check','pill solid'):'')+'</div>');
   fresh.forEach((o,n)=>{if(o.image)pop.querySelectorAll('.memo-review article')[n].querySelector('img').src=o.image})
  }catch{if(field.isConnected&&pop.open)feedback('This file could not be opened. Choose an intact .ancestors file from this family archive.')}
 }
 async function accept(){
  if(!incoming?.length||waiting)return;
  const added=incoming.slice();
  if(await write(added)){
   incoming=null;changed();
   if(lastPage==='file'&&current&&added.some(o=>peopleIn(o).includes(current))){
    pop.close();jump('device-stories');notify('Memories imported on this device');return
   }
   panelHome();
   feedback('Imported '+added.length+(added.length===1?' memory.':' memories.'))
  }
 }
 pop.addEventListener('cancel',e=>{
  if(pop.classList.contains('notebook')){e.preventDefault();close()}
 });
 window.addEventListener('beforeunload',e=>{
  if(draft?.dirty||waiting){e.preventDefault();e.returnValue=''}
 });
 const hasPhoto=p=>forPerson(p.id).some(o=>albumPhoto(o,p.id));
 const tagged=id=>forPerson(id).filter(o=>o.image&&o.tags.some(t=>t.id===id));
 return {archive,contribute,section,prominent,gallery,hasPhoto,showImages,close,canSave:()=>!!store,tagged,actions:{
  newMilestone:id=>edit(id,null,false,null,true),memoryFile,exportProfile:id=>send('',id),articleList,articleDraft,
  newPortrait:id=>edit(id,null,true),
  notebook:()=>{incoming=null;panelHome()},newMemo:id=>edit(id),chooseMemo:choose,readMemo:open,
  memoPerson:id=>{pop.close();profile(id)},modifyMemo:id=>{const o=entries.get(id);if(o)edit(o.person,o)},
  deleteMemo:remove,exportMemos:send,importMemo:()=>$('#story-file')?.click(),confirmMemos:accept,
  choosePhoto:()=>$('#memo-file')?.click(),clearPhoto,markMemo:tag,unmarkMemo:()=>{
   if(draft&&!waiting){draft.o.tags=draft.o.tags.filter(t=>t.id!==draft.target);mark();markers()}
  }
 }}
})();

// Only the opaque record and person references enter the encrypted preferences.
// Images in the family collection and the local notebook remain separate.
const portraitPicker=(()=>{
 const field='$portraits', prepared=new Map();
 const choices=()=>privateTags[field]||{};
 const available=()=>!!window.storePhotoLabels&&!DATA.readOnlyLabels;
 let busy=false;
 function cleanup(){
  for(const v of prepared.values())URL.revokeObjectURL(v.img);
  prepared.clear()
 }
 function makeLocal(o,id,live=true){
  const t=o?.tags.find(a=>a.id===id);
  if(!t||!o.image)return null;
  const w=o.width,h=o.height,size=t.size*Math.min(w,h);
  const frame=portraitCrop({faces:{[id]:[t.x-size/2/w,t.y-size/2/h,size/w,size/h]},w,h},id);
  if(!live)return {frame,memory:o.id};
  if(!prepared.has(o.id)){
   const raw=atob(o.image.split(',')[1]),bytes=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
   prepared.set(o.id,{img:URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}))})
  }
  return {frame,memory:o.id,img:prepared.get(o.id).img}
 }
 function selected(id,value){
  if(value?.source==='memory'){
   const entry=notebook.tagged(id).find(o=>o.id===value.key);
   if(!entry)return;
   try{return makeLocal(entry,id)}catch{return}
  }
  if(value?.source!=='album')return;
  const photo=(recordIndex.get(id)||[]).find(a=>photoRef(a)===value.key&&isPhoto(a)&&canCrop(a,id));
  if(!photo)return;
  const slot=Number.isInteger(value.view)?value.view:0;
  const view=subjectViews(photo,id)[slot];
  if(view)return {img:photo.img,origin:photo.url,key:photo.key,view:view.key,frame:portraitCrop({w:photo.w,h:photo.h,faces:{[id]:view.box}},id)}
 }
 function reload(redraw=false){
  const before=new Set(customPortraits.keys());
  customPortraits.clear();cleanup();
  for(const [ref,choice]of Object.entries(choices())){
   const id=labelPeople.get(ref);
   if(!id)continue;
   const item=selected(id,choice);
   if(item)customPortraits.set(id,item)
  }
  if(!redraw)return;
  for(const id of customPortraits.keys())before.add(id);
  // Update search results and tree labels in place, without changing filters or zoom.
  if(!before.size)return;
  for(const el of document.querySelectorAll('[data-avatar]')){
   const id=el.dataset.avatar;
   if(before.has(id))el.outerHTML=avatar(P[id],el.dataset.size||'')
  }
  const hub=$('#fan-avatar');
  if(hub&&before.has(root))hub.innerHTML=fanPortrait(P[root])
 }
 async function store(id,value){
  if(!available()||busy||writingLabels)throw Error('Unavailable');
  const next={...privateTags},picks={...choices()},key=memberRef(id);
  if(value)picks[key]=value;else delete picks[key];
  if(Object.keys(picks).length)next[field]=picks;else delete next[field];
  busy=true;
  try{await window.storePhotoLabels(next);privateTags=next;reload(true)}
  finally{busy=false}
 }
 function header(p,face){
  if(!available())return face;
  const id=p.id,visible=portraitFor(id),hasChoice=notebook.canSave()||!!choices()[memberRef(id)]||(recordIndex.get(id)||[]).some(x=>isPhoto(x)&&photoFor(x,id));
  if(!hasChoice)return face;
  const label=(visible?'Choose a portrait for ':'Add a portrait for ')+p.name;
  if(!visible)return b('pickPortrait:'+id,face+'<span class="edit-round">'+icon('plus',18)+'</span>','','profile-art no-photo',label);
  return '<span class="profile-art">'+face+b('pickPortrait:'+id,'','image','edit-round',label)+'</span>'
 }
 function list(id){
  const options=[];
  for(const o of notebook.tagged(id)){
   const thumb=makeLocal(o,id,false);
   if(thumb)options.push({value:{source:'memory',key:o.id},title:o.title,year:'This device',html:portraitWindow(thumb,'class="medal"')})
  }
  const picked=new Set();
  for(const a of (recordIndex.get(id)||[]).filter(x=>isPhoto(x)&&canCrop(x,id)).sort((a,b)=>sortDate(b.date)-sortDate(a.date))){
   for(const [index,view]of subjectViews(a,id).entries()){
    const uniqueKey=a.img+'|'+view.box.join();
    if(picked.has(uniqueKey))continue;
    picked.add(uniqueKey);
    const value={source:'album',key:photoRef(a),view:index};
    const item=selected(id,value);
    if(!item)continue;
    options.push({value,title:ends([a.title,view.label]),year:year(a.date)||'Undated',html:portraitWindow(item,'class="medal"')})
   }
  }
  return options
 }
 function open(id){
  if(!P[id]||busy||!available())return;
  const p=P[id],options=list(id),chosen=choices()[memberRef(id)];
  const currentChoice=options.findIndex(x=>x.value.source===chosen?.source&&x.value.key===chosen.key&&x.value.view===chosen.view);
  const mine=customPortraits.has(id);
  const add=notebook.canSave()?b('newPortrait:'+id,'Add photo','image','pill solid'):'';
  const reset=chosen?b('restorePortrait:'+id,'Use default','rotate-ccw','choice'):'';
  const intro=options.length?'Choose a tagged photo. You can change it again at any time.':'Add a family photo and tap '+esc(first(p))+' in the picture. You can mark more than one person.';
  modal('Profile picture','<div class="pick-lead">'+avatar(p)+'<div><h3>'+esc(p.name)+'</h3><p class="sub">'+intro+'</p></div></div>'+
   '<div class="pick-actions">'+add+reset+'</div><p class="pick-info">Your choice is saved in this browser. Other relatives keep their own settings.</p>'+
   '<div class="pick-feedback" role="status" hidden></div>'+
   (options.length?'<div class="pick-options">'+options.map((o,n)=>'<button type="button" class="pick-item" aria-pressed="'+(n===currentChoice&&mine)+'" data-pick="'+n+'" title="'+esc(o.title)+'" aria-label="'+esc(ends([o.year,o.title]))+'">'+o.html+'<span>'+esc(o.year)+'</span>'+(n===currentChoice&&mine?icon('check',16):'')+'</button>').join('')+'</div>':''));
  pop.className='portrait-pick';
  notebook.showImages(pop);
  for(const btn of pop.querySelectorAll('[data-pick]'))btn.onclick=()=>save(id,options[+btn.dataset.pick].value)
 }
 async function save(id,value){
  if(busy||!P[id])return;
  const target=pop.querySelector('.inset');
  if(!target)return;
  target.inert=true;
  try{
   await store(id,value);
   if(!target.isConnected)return;
   pop.close();
   if(current===id&&!panel.hidden)profile(id,false);
   notify(value?'Portrait saved in this browser':'Default portrait restored')
  }catch{
   const msg=target.querySelector('.pick-feedback');
   if(msg){msg.hidden=false;msg.textContent='This change could not be saved. Check browser storage or reload if another tab changed the album.'}
  }finally{target.inert=false}
 }
 function preview(o,id){
  const entry=makeLocal(o,id,false);
  if(!entry)return '';
  const [x,y,s,w,h]=entry.frame;
  return '<svg class="medal" viewBox="'+[x,y,s,s].join(' ')+'" overflow="hidden" aria-hidden="true"><image width="'+w+'" height="'+h+'"/></svg>'
 }
 reload();
 return {reload,header,preview,setFromMemory:(id,key)=>store(id,{source:'memory',key}),actions:{pickPortrait:open,restorePortrait:id=>save(id,null)}}
})();

// The on-screen album reuses the keyed photographs, profiles and recordings.
// A single scroll area keeps the reader’s place when a source or profile opens.
const familyReader=(()=>{
 const work=DATA.albumText;
 if(!work)return {home:()=>'',entry:()=>'',index:()=>{},actions:{}};
 const pages=work.pages;
 const lookup=k=>art[recordByKey.get(k)];
 const records=unique(pages.flatMap(p=>p.contents.filter(x=>x[0]==='pictures').flatMap(x=>x[1].map(y=>y[0])))).map(k=>recordByKey.get(k));
 const download=()=>DATA.editions?.findIndex(x=>x.title===work.title)??-1;
 let frame=null,sections=[],picker,active=1,sourceId='',fromSearch=false,returnArea='';
 const pageLabel=i=>String(i).padStart(2,'0');
 const img=(rec,crop=null)=>{
  if(crop){
   const [x,y,u,v]=crop,view=[x*rec.w,y*rec.h,(u-x)*rec.w,(v-y)*rec.h].join(' ');
   return '<svg role="img" viewBox="'+view+'" aria-label="'+esc(rec.title)+'"><image data-asset="'+esc(rec.img)+'" width="'+rec.w+'" height="'+rec.h+'"/></svg>'
  }
  return '<img loading="lazy" data-asset="'+esc(rec.img)+'" width="'+rec.w+'" height="'+rec.h+'" alt="'+esc(rec.title)+'">'
 };
 function home(){
  return '<div class="read-feature">'+b('familyRead:1','<img data-volume="table" alt=""><span><small>Illustrated album · '+pages.length+' pages</small><strong>'+esc(work.title)+'</strong><span>'+esc(work.subtitle)+'</span><em>Read the album '+icon('chevron-right',15)+'</em></span>','','read-cover')+'</div>'
 }
 function entry(id){
  const pg=work.people[id];
  if(!pg||frame?.isConnected)return '';
  const title=pages[pg-1].title;
  return b('familyRead:'+pg,'<span class="read-medal">'+icon('book-open',18)+'</span><span><strong>'+esc(title)+'</strong><small>'+esc(work.title)+' · Page '+pg+'</small></span>'+icon('chevron-right',16),'','read-profile','Read '+title+' in '+work.title)
 }
 function index(add,group){
  for(const [j,p] of pages.entries()){
   const text=p.contents.flatMap(([kind,v,u,desc])=>{
    if(kind==='pictures')return v.map(([k])=>lookup(k).title);
    if(kind==='targets')return v.map(([label])=>label);
    if(kind==='household')return p.household.flat().map(i=>publicNames(P[i]));
    if(kind==='audio')return [v,u,desc];
    return kind==='index'?[u]:[v]
   }).join(' ');
   add(group,{n:j,album:true},p.title,work.title+' · Page '+(j+1),text,[p.cat,p.sub,...p.people.map(([n,i])=>publicNames(P[i]))].join(' '))
  }
 }
 const relative=(id,name)=>b('person:'+id,esc(name||P[id].name),'','read-relative',P[id].name);
 function familyPage(p){
  const [gp,left,children,right,cousin]=p.household;
  const members=ids=>ids.map(i=>relative(i)).join('');
  const side=(parents,kids)=>'<section><div>'+members(parents)+'</div><div>'+members(kids)+'</div></section>';
  return '<div class="read-house"><div class="read-house-top">'+members(gp)+'</div><div class="read-columns">'+side(left,children)+side(right,cousin)+'</div></div>'
 }
 function gallery(row){
  return '<div class="read-images count-'+row.length+'">'+row.map(([k,id,crop])=>{
   const rec=lookup(k),target=recordByKey.get(k),small=rec.w<319&&row.length===1;
   return '<figure class="'+(small?'narrow':'')+'">'+b('readPlate:'+target+(id?'~'+id:''),img(rec,crop),'','read-plate','Open '+rec.title)+
    '<figcaption>'+esc(rec.title)+(rec.date&&rec.date!=='Undated'?' · '+esc(rec.date):'')+'</figcaption></figure>'
  }).join('')+'</div>'
 }
 function showBlock(p,[key,v,t,n,index]){
  switch(key){
   case 'pictures':return gallery(v);
   case 'index':return b('readJump:'+v,'<span>'+pageLabel(v)+'</span>'+esc(t)+icon('chevron-right',16),'','read-index');
   case 'targets':return '<div class="read-targets">'+v.map(([name,k,id])=>b('readPlate:'+recordByKey.get(k)+'~'+id,esc(name),'focus','pill','Find '+name+' in this photo')).join('')+'</div>';
   case 'tag':case 'year':return '<h3 class="kicker">'+esc(v)+'</h3>';
   case 'audio':return b('listenGuide:'+index,'<span class="read-time">'+esc(t)+'</span><span><strong>'+esc(v)+'</strong><small>'+esc(n)+'</small></span>'+icon('chevron-right',15),'','read-audio');
   case 'quote':return '<blockquote>'+esc(v)+'</blockquote>';
   case 'household':return familyPage(p);
   case 'caption':return '<p class="read-note">'+esc(v)+'</p>';
   default:return v.split(/\n+/).filter(Boolean).map(line=>'<p>'+esc(line)+'</p>').join('')
  }
 }
 function chapter(p,i){
  const header='<div class="read-meta"><span class="kicker">'+esc(p.cat||'Family album')+'</span><span class="read-folio">'+b('folioFromAlbum:'+i,'','book-open','round','Show printed page '+i)+bookmarks.button('a'+i,true)+b('shareFolio:'+i,'','share-2','round','Share page '+i)+pageLabel(i)+'</span></div>';
  const subj=i===1?'<h1>'+esc(work.title)+'</h1>':'<h2>'+esc(p.title)+'</h2>';
  const marked=p.people.length?'<div class="read-names">'+p.people.map(([label,id])=>relative(id,label)).join('')+'</div>':'';
  const refs=p.sources.length?'<details class="read-ref"><summary>'+icon('library',16)+' Sources ('+p.sources.length+') '+icon('chevron-down',15)+'</summary>'+
   p.sources.map(([label,url,j])=>'<div>'+link(label,url)+(j!=null&&recordings[j].moments?.length?b('listenGuide:'+j,'Listening guide','play','choice'):'')+'</div>').join('')+'</details>':'';
  return '<section class="read-spread" id="read-part-'+i+'" data-folio="'+i+'" tabindex="-1">'+header+subj+(p.sub?'<div class="read-sub">'+esc(p.sub)+'</div>':'')+p.contents.map(x=>showBlock(p,x)).join('')+marked+refs+'</section>'
 }
 function updatePage(n){
  active=n;picker.value=String(n);
  const before=frame.querySelector('[data-act="readFlip:prev"]'),after=frame.querySelector('[data-act="readFlip:next"]');
  before.disabled=n<=1;after.disabled=n>=pages.length;
  frame.style.setProperty('--read-progress',(n/pages.length)*100+'%')
 }
 function jump(n,focus=true){
  n=Number(n);if(!frame?.isConnected||!sections[n-1])return;
  updatePage(n);
  const top=sections[n-1].offsetTop-frame.querySelector('.read-band').offsetHeight;
  frame.scrollTop=Math.max(0,top);
  if(focus)sections[n-1].focus({preventScroll:true})
 }
 function open(pg=1,search=false,fromArea=''){
  returnArea=fromArea;
  const from=current;
  hide();tab='book';chrome();clearInterval(timer);timer=null;zoomApi=null;
  sourceId=from;fromSearch=search;
  const idx=download();
  const jumpButtons=b('readFlip:prev','','chevron-left','round','Previous page')+
   '<label class="read-selector"><select id="read-choose" aria-label="Album page">'+pages.map((p,j)=>'<option value="'+(j+1)+'">'+pageLabel(j+1)+' / '+pages.length+'   '+esc(p.title)+'</option>').join('')+'</select></label>'+
   b('readFlip:next','','chevron-right','round','Next page');
  const shelfBack=b('readExit',fromArea==='saved'?'Saved':search?'Search':from?'Profile':'Book','chevron-left','choice read-back');
  const pdf=idx>=0&&window.fetchEdition?b('pdf:'+idx,'<span>PDF</span>','download','read-file round','Save '+work.title+' as a PDF'):'';
  stage.innerHTML='<div class="page read-wrap"><div class="read-band"><div class="read-bar">'+shelfBack+jumpButtons+pdf+'</div><div class="read-progress"></div></div><article class="read-story">'+
   pages.map((p,j)=>chapter(p,j+1)).join('')+'<div class="read-end">'+b('readJump:2','Contents','book-open','pill')+b('tab:book','Family book','library','pill')+'</div></article></div>';
  frame=$('.read-wrap');picker=$('#read-choose');sections=[...frame.querySelectorAll('.read-spread')];
  picker.onchange=()=>jump(picker.value,false);
  const rail=frame.querySelector('.read-band');
  let ticking=false;
  const area=frame;
  frame.onscroll=()=>{
   if(ticking)return;
   ticking=true;
   requestAnimationFrame(()=>{
    ticking=false;if(!area.isConnected||frame!==area)return;
    const top=area.scrollTop+rail.offsetHeight+54;
    let i=0;while(i<sections.length-1&&sections[i+1].offsetTop<=top)i++;
    if(i+1!==active)updatePage(i+1)
   })
  };
  frame.onkeydown=ev=>{
   if(!panel.hidden||pop.open||['SELECT','INPUT','TEXTAREA'].includes(ev.target.tagName)||ev.metaKey||ev.altKey||ev.ctrlKey)return;
   const dir=ev.key==='ArrowRight'?1:ev.key==='ArrowLeft'?-1:0;
   if(dir){ev.preventDefault();jump(active+dir)}
  };
  jump(pg)
 }
 function leave(){
  if(returnArea==='saved'){bookmarks.home();return}
  if(fromSearch){searchFamily(lookupLast);return}
  if(P[sourceId]){profile(sourceId);return}
  actions.tab('book')
 }
 function plate(value){
  const [i,id]=value.split('~');if(!art[+i])return;
  artifact(+i,records);if(id&&subjectView(art[+i],id))findFace(id,true)
 }
 return {entry,home,index,open,actions:{familyRead:open,readJump:jump,readFlip:v=>jump(active+(v==='prev'?-1:1),false),readPlate:plate,readExit:leave}}
})();

/* A release contains changed profile identifiers and new record keys.
   The list, stories and names all live in the encrypted collection. */
const archiveNews=(()=>{
 const issues=DATA.journal||[];
 const format=(iso,short=false)=>{
  const opts={timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'};
  if(!short)opts.year='numeric';
  return new Intl.DateTimeFormat('en-US',opts).format(new Date(iso)).replace(/,? at /,' · ').replace(/, (\d+:)/,' · $1')
 };
 let edition=0,filter='highlights',q='',group=[],lastCheck=Date.now(),pending=null,status='';
 function stamp(){
  if(!issues.length)return '';
  const when=issues[0].when;
  return '<div class="release-stamp"><span>Updated </span><time datetime="'+esc(when)+'">'+esc(format(when,true))+'</time></div>'
 }
 function button(){
  if(!issues.length)return '';
  return b('news','<span class="desk">'+(status==='new'?'Update ready':'What’s new')+'</span>','history','pill release-trigger'+(status==='new'?' has-news':''),status==='new'?'An update is ready':'What’s new')
 }
 function message(){
  const copy={checking:'Checking for updates…',current:'You have the latest edition.',new:'A new edition is ready. Reload to read the latest stories.',unavailable:'Couldn’t check just now. Your open edition is still available.'};
  const reload=status==='new';
  return '<span role="status">'+esc(copy[status]||'')+'</span>'+(reload?b('reloadEdition','Reload','', 'pill solid'):b('checkEdition',status==='unavailable'?'Try again':'Check for updates','','choice'))
 }
 function repaint(){
  const spot=$('#edition-status');
  if(spot)spot.innerHTML=message();
  const trigger=$('.release-trigger');
  if(trigger&&status==='new'&&!trigger.classList.contains('has-news'))trigger.outerHTML=button()
 }
 // Never interrupt reading or reload a tab while someone is editing a memory.
 async function check(){
  if(!DATA.edition||!/^https?:$/.test(location.protocol)||pending||status==='new')return;
  lastCheck=Date.now();status='checking';repaint();
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  pending=fetch('/',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal});
  try{
   const response=await pending;
   if(!response.ok)throw Error();
   const marker=/<meta name="archive-edition" content="([a-f0-9]{24})">/.exec(await response.text());
   status=!marker?'unavailable':marker[1]===DATA.edition?'current':'new';
   if(status==='current'&&DATA.sharedRevision!==undefined){
    const live=await fetch('/api/updates?revision=1',{cache:'no-store',signal:controller.signal});
    if(!live.ok)status='unavailable';
    else if((await live.json()).revision!==DATA.sharedRevision)status='new'
   }
  }catch{status='unavailable'}
  finally{clearTimeout(timeout);pending=null;repaint()}
 }
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&Date.now()-lastCheck>60*1000)check()
 });
 function open(reset=true){
  if(reset&&Date.now()-lastCheck>30000)check();
  if(!issues.length||tab==='start')return;
  if(reset){edition=0;filter='highlights';q=''}
  const issue=issues[edition],choices=issues.map((e,i)=>'<option value="'+i+'" '+(edition===i?'selected':'')+'>'+esc((i||innerWidth<=375?'':'Latest · ')+format(e.when))+'</option>').join('');
  const checkButton=DATA.edition&&/^https?:$/.test(location.protocol)?'<div id="edition-status">'+message()+'</div>':'';
  modal('What’s new','<div class="releases"><label for="release-time">Archive edition</label><select id="release-time">'+choices+'</select>'+checkButton+
   '<h3>'+esc(issue.title)+'</h3>'+(edition===0?'<div class="news-tools">'+
    (printCopies.length&&window.fetchEdition?b('editions','<span>Family PDFs<small>'+printCopies.length+' guides and collections</small></span>','download','choice print-news'):'')+
    (window.shareFamilyRecord?b('sendFamilyRecord','<span>Share a record<small>Photos and PDFs up to 24 MB each</small></span>','plus','choice print-news'):'')+
   '</div>':'')+'<div class="release-groups"></div><div class="release-content"></div></div>');
  pop.className='release-dialog';
  $('#release-time').onchange=ev=>{edition=+ev.target.value;filter='highlights';q='';open(false);$('#release-time').focus({preventScroll:true})};
  refresh()
 }
 function refresh(){
  const issue=issues[edition],spot=$('.release-content');
  if(!spot)return;
  const photos=issue.new.filter(k=>isPhoto(art[recordByKey.get(k)]));
  const lives=(issue.lives||[]).filter(id=>P[id]?.lifeBook);
  const choices=[['highlights','Highlights'],['lives','Illustrated lives',lives.length],['edits','Updated books',issue.reprints?.length||0],['added','New people',issue.added.length],['changed','Updated profiles',issue.changed.length],['new','New records',issue.new.length],['photos','Photos',photos.length]];
  $('.release-groups').innerHTML=choices.filter(([,n,l])=>l!==0).map(([i,n,l])=>'<button type="button" data-act="newsFilter:'+i+'" aria-pressed="'+(filter===i)+'">'+esc(n)+(l?' <span>'+l+'</span>':'')+'</button>').join('');
  if(filter==='edits'){
   spot.innerHTML=storyShelf.reprints(issue.reprints);
   return
  }
  if(filter==='highlights'){
   const families=lives.length?'<section class="release-story new-biographies"><h4>Illustrated biographies</h4><p>Read a life in sections, with related photographs and original documents alongside the story.</p>'+lives.slice(0,3).map(id=>row(id,P[id].lifeBook.title,'readLife')).join('')+(lives.length>3?b('newsFilter:lives','See all '+lives.length+' in this edition','book-open','choice'):'')+'</section>':'';
   spot.innerHTML=(issue.guide?b('printGuide:'+issue.guide,icon('book-open',16)+'<span>Open the illustrated guide</span>','','sb-direct'):'')+((issue.comparisons||edition===0)?recordPair.news():'')+families+storyShelf.arrivals(issue.when)+(edition===0?storyShelf.lists.entry('news'):'')+issue.stories.map(([title,body,ids,post,bookRef])=>'<section class="release-story"><h4>'+esc(title)+'</h4><p>'+esc(body)+'</p><div class="release-links">'+ids.map(i=>b('person:'+i,avatar(P[i])+'<span>'+esc(P[i].name)+'</span>','','release-person')).join('')+storyShelf.news(post,bookRef)+'</div></section>').join('');
   return
  }
  const media=filter==='new'||filter==='photos',keys=new Set(filter==='photos'?photos:filter==='lives'?lives:issue[filter]);
  spot.innerHTML=field('release-query',media?'Search records or names':'Search these profiles')+'<div id="release-results"></div>';
  const search=$('#release-query'),result=$('#release-results');
  search.value=q;
  function show(){
   q=search.value;
   if(media){
    const words=termsFor(q);
    group=[...keys].map(k=>recordByKey.get(k)).filter(i=>{
     if(!words.length)return true;
     const a=art[i],line=cleanWords([a.title,a.date,a.city,a.type,...a.ids.map(id=>publicNames(P[id]))].join(' '));
     return words.every(w=>line.includes(w))
    });
    result.innerHTML=group.map(i=>{
     const a=art[i];
     return b('newsRecord:'+i,'<img loading="lazy" data-asset="'+esc(a.img)+'" alt=""><span>'+esc(a.title)+'<small>'+esc(ends([a.date,a.city,a.type]))+'</small></span>'+icon('chevron-right',16),'','row release-item')
    }).join('')||'<p class="sub summary">No matching records in this edition.</p>'
   }else{
    result.innerHTML=matching(q).filter(p=>keys.has(p.id)).map(p=>filter==='lives'?row(p.id,p.lifeBook.title,'readLife'):row(p.id,nameDetails(p,ends([life(p),p.place||p.alias])))).join('')||'<p class="sub summary">No matching profiles in this edition.</p>'
   }
  }
  search.oninput=show;show();
  search.onkeydown=ev=>pickFromResults(search,result,ev)
 }
 function remember(){
  if(!pop.open||!pop.classList.contains('release-dialog'))return;
  const selected=edition,choice=filter,offset=pop.scrollTop,search=q;
  const action=document.activeElement?.dataset?.act;
  return ()=>{
   edition=selected;filter=choice;q=search;open(false);pop.scrollTop=offset;
   if(action)Array.from(pop.querySelectorAll('[data-act]')).find(node=>node.dataset.act===action)?.focus({preventScroll:true})
  }
 }
 return {stamp,button,remember,actions:{news:()=>open(),checkEdition:check,newsFilter:f=>{filter=f;q='';refresh();$('.release-groups [aria-pressed=true]')?.focus({preventScroll:true})},newsRecord:i=>artifact(+i,group),newsReturn:()=>{const i=recordNumber;open(false);$('[data-act="newsRecord:'+i+'"]')?.focus()}},returnLink:ids=>ids===group?b('newsReturn','Back to updates','chevron-left','atlas-back'):''}
})();

// A local tree can move from person to person without changing the reader’s identity.
const familyView=(()=>{
 let history=[],position=0;
 const reading=()=>tab==='tree'&&layout==='family';
 const familyName=id=>P[id].name;
 function reset(){history=[];position=0}
 function open(id,remember=true){
  if(!P[id])return;
  if(remember&&reading()&&root&&root!==id){
   history.push({id:root,y:$('.family-page')?.scrollTop||0})
  }else if(remember&&!reading())reset();
  if(remember)position=0;
  root=id;layout='family';tab='tree';choosing=false;hide();render();
 }
 function previous(){
  const last=history.pop();
  if(last){position=last.y;open(last.id,false)}
 }
 function choose(id,section='storybio'){
  profile(id);
  if(section!=='storybio')requestAnimationFrame(()=>jump(section))
 }
 function controls(){
  const selected=layout==='index'||layout==='family'||layout==='everyone'?layout:'fan';
  const buttons=[['index','Index','list'],['family','Family','users-round'],['fan','Ancestry','fan'],['everyone','Everyone <span class="view-count">'+people.length+'</span>','network']];
  return '<nav aria-label="Tree views" class="view-switch">'+buttons.map(([value,title,ic])=>b('layout:'+value,title,ic,selected===value?'on':'').replace('<button ','<button aria-pressed="'+(selected===value)+'" ')).join('')+'</nav>'
 }
 function connections(p){
  const links=groupsFor(p,true);
  const seen=new Set([p.id,...links.flatMap(x=>x[1])]);
  const extra=Array.from(nearFamily(p).keys()).filter(x=>!seen.has(x));
  if(extra.length)links.push(['Other family',extra]);
  const priority=['Parents','Siblings','Grandparents','First cousins','Aunts and uncles','Nieces and nephews','Grandchildren','Other family'];
  const order=k=>k==='Parents'?0:k==='Children'?2:priority.includes(k)?priority.indexOf(k)+3:1;
  return links.filter(x=>x[1].length).sort((a,b)=>order(a[0])-order(b[0]))
 }
 function close(p,other,group,r){
  const q=P[other],who=r.get(other)?.rel||'';
  const maybe=!!(p.uncertain||q.uncertain||possibleStep(p.id,other)||r.get(other)?.degree>1&&possibleRoute(p.id,other));
  let note=maybe?'Possible '+(who||'relative'):who;
  let via='';
  if(group==='First cousins'||group==='Nieces and nephews'){
   via=q.parents.filter(k=>k&&(group==='First cousins'?p.parents.some(i=>i&&P[i].sibs.includes(k)):p.sibs.includes(k))).map(i=>first(P[i])).join(' & ');
   if(via)note=(maybe?'Possible link · ':'')+'Child of '+via
  }else if(group==='Grandparents'){
   via=p.parents.filter(k=>k&&P[k].parents.includes(other)).map(k=>first(P[k])).join(' & ');
   if(via)note=(maybe?'Possible link · ':'')+'Through '+via
  }
  const date=life(q);
  const label=esc(ends([note?note[0].toUpperCase()+note.slice(1):'',date]));
  const tile=b('familyCenter:'+other,avatar(q,'branch-portrait')+'<span><strong>'+esc(q.name)+'</strong>'+(label?'<small>'+label+'</small>':'')+'</span>','','family-face','View family of '+q.name);
  return '<div class="family-item'+(maybe?' uncertain-link':'')+'">'+tile+b('person:'+other,'','chevron-right','family-jump','Read profile of '+q.name)+'</div>'
 }
 function groups(p){
  const list=connections(p),near=nearFamily(p);
  return list.map(([group,ids])=>{
   const special=group==='Parents'||group==='Children'||group==='Siblings';
   return '<section class="family-band'+(special?' family-near':'')+'"><h3>'+esc(group)+'<small>'+ids.length+'</small></h3><div class="family-rows">'+ids.map(i=>close(p,i,group,near)).join('')+'</div></section>'
  }).join('')
 }
 function albumBlock(p){
  const collection=familyAlbum(p);
  if(!collection.all.length)return '';
  let items=[],caption='';
  if(collection.own.length){
   caption='Photos of '+first(p);
   items=collection.own.map(a=>[p.id,a]);
  }else{
   caption='Family portraits';
   for(const row of collection.choices){
    if(P[row.id]&&row.id!==p.id&&row.images.length)items.push([row.id,row.images[0]]);
   }
  }
  if(!items.length)return '';
  const portraits=items.map(([id,a])=>{
   const tile=portraitWindow({img:a.img,frame:portraitCrop(a,id,1.32)},'class="family-still"');
   const line=p.id===id?(year(a.date)||'Undated'):first(P[id]);
   return b('focusPhoto:'+recordByKey.get(a.key)+'~'+id,tile+'<small>'+esc(line)+'</small>','','family-slide','Find '+P[id].name+' · '+a.title);
  }).join('');
  return '<div class="family-reel"><div class="family-bar"><h3>'+esc(caption)+'</h3>'+b('familyAlbumAt:'+p.id,'Album '+icon('chevron-right',14),'','choice')+'</div><div class="family-shots">'+portraits+'</div></div>'
 }
 function header(p){
  const role=me&&p.id!==me?kin(me,p.id):'';
  const name=role?(role==='Family of the same generation'?'Same generation as ':role[0].toUpperCase()+role.slice(1)+' of ')+familyName(me):me?'Your viewpoint':'Family tree';

  const ownEvents=p.events.length||(p.games||[]).length;
  const lead=p.bio.trim().split(/\n+/)[0];
  const stats=ends([life(p),p.place,p.maiden?'Birth surname · '+p.maiden:'']);
  return '<article class="family-feature"><div class="family-ident">'+b('person:'+p.id,avatar(p,'family-medal'),'','family-open','Read '+p.name+'’s biography')+
    '<div><div class="family-relation">'+esc(name)+'</div><h1>'+esc(p.name)+'</h1>'+flag(p)+(stats?'<p class="sub">'+esc(stats)+'</p>':'')+'</div></div>'+
    '<div class="family-lead">'+esc(lead)+'</div>'+
    '<div class="family-actions">'+b('person:'+p.id,'View profile','book-open','pill solid')+
    b('familyLife:'+p.id,ownEvents?'Life events':'Family timeline','history','pill')+
    (me&&me!==p.id?b('route:'+p.id,'Connection','route','pill'):'')+'</div>'+
    albumBlock(p)+b('branchFromTree:'+p.id,'Read a branch book'+icon('chevron-right',16),'book-open','branch-family-open')+'</article>'
 }
 function paint(){
  const p=P[root];if(!p)return;
  const prior=history.at(-1);
  const back=prior?b('familyBack',esc(first(P[prior.id])),'chevron-left','choice family-prev','Back to '+P[prior.id].name):'';
  const home=me&&root!==me?b('familyCenter:'+me,'My family','home','choice'):'';
  const actions='<div class="family-tools">'+back+home+b('search','Find a person','search','choice')+b('settings','Layouts','settings-2','choice')+(p.ref?b('shareBranch:'+root,'','share-2','choice','Share this family tree'):'')+'</div>';
  stage.innerHTML=controls()+'<div id="scene" class="family-page page" tabindex="-1"><div class="family-wrap">'+actions+
    '<div class="family-columns"><div class="family-summary">'+header(p)+'</div>'+
    '<div class="family-linked"><div class="family-key"><span>'+icon('focus',16)+' Select a name to follow its branch</span><span>'+icon('chevron-right',14)+' Profile</span></div>'+groups(p)+
    '<div class="family-end">'+b('layout:everyone','Explore everyone','network','pill')+b('layout:fan','Ancestry','fan','pill')+'</div></div></div></div></div>';
  const frame=$('.family-page');frame.scrollTop=position;
  frame.onscroll=()=>{position=frame.scrollTop};
  notebook.showImages(frame)
 }
 function peek(p){
  return '<div class="family-quick">'+b('familyCenter:'+p.id,'Explore family tree '+icon('chevron-right',16),'network','choice')+'</div>'
 }
 return {reading,controls,paint,open,reset,peek,connections,actions:{familyCenter:open,familyBack:previous,familyLife:id=>choose(id,'storyyears'),familyAlbumAt:id=>choose(id,'storypics')}}
})();

// Bookmarks are kept separately for every viewpoint on this browser.
// There are no accounts. A guest's list lasts only until the page closes.
const bookmarks=(()=>{
 const lists=DATA.bookmarks||{},personKeys=new Map(),recordKeys=new Map();
 for(const p of people)personKeys.set(p.ref||p.id,p);
 art.forEach((a,n)=>{recordKeys.set(a.ref||a.key,n);for(const k of a.aliases||[])recordKeys.set(k,n)});
 const keyFor=()=>me?(P[me].ref||me):'guest';
 let busy=false,entries=[],chapters=[],mixed=[];
 const currentList=()=>lists[keyFor()]||[];
 const saved=token=>currentList().includes(token);
 const iconMark=on=>'<svg class="icon saved-sign" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.7" fill="'+(on?'currentColor':'none')+'" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.6L5 21V4a1 1 0 0 1 1-1Z"/></svg>';
 const slug=t=>cleanWords(t).replace(/\s+/g,'_');
 function button(key,small=false){
  const on=saved(key),label=on?'Remove bookmark':'Add bookmark';
  return '<button type="button" data-act="markItem:'+esc(key)+'" class="bookmark-control '+(small?'round':'with-caption')+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+on+'">'+iconMark(on)+(small?'':'<span>'+(on?'Saved':'Bookmark')+'</span>')+'</button>'
 }
 function badge(){
  const total=currentList().length;
  return b('saved',iconMark(total)+'<span>Saved'+(total?' · '+total:'')+'</span>','','pill saved-badge','Open saved items')
 }
 function refresh(key){
  for(const el of document.querySelectorAll('.bookmark-control')){
   if(el.dataset.act!=='markItem:'+key)continue;
   const isFocused=el===document.activeElement;
   const wrapper=document.createElement('div');wrapper.innerHTML=button(key,el.classList.contains('round'));
   const next=wrapper.firstElementChild;el.replaceWith(next);
   if(isFocused)next.focus({preventScroll:true})
  }
  for(const el of document.querySelectorAll('.saved-badge'))el.outerHTML=badge()
 }
 async function toggle(token){
  if(!token||busy)return;
  const which=keyFor(),was=saved(token),next=was?currentList().filter(t=>t!==token):[token,...currentList()];
  const copy={...lists,[which]:next};
  busy=true;
  try{
   if(which!=='guest'&&window.storeBookmarks){
    const persisted={...copy};delete persisted.guest;
    await window.storeBookmarks(persisted)
   }
   lists[which]=next;
   refresh(token);
   const hint=was?'Bookmark removed':which==='guest'||!window.storeBookmarks?'Saved for this visit':'Saved in Book on this device';
   if(pop.open&&$('#bookmark-status'))$('#bookmark-status').textContent=hint;else notify(hint);
   if($('.saved-page')){
    const stageFrame=$('.saved-page'),top=stageFrame.scrollTop,filter=$('#saved-type').value;
    draw(filter);stageFrame.scrollTop=top
   }
  }catch{
   const msg='Could not save here. Reload to get the latest bookmarks on this device.';
   if(pop.open&&$('#bookmark-status'))$('#bookmark-status').textContent=msg;else notify(msg)
  }finally{busy=false}
 }
 function get(token){
  const kind=token[0],id=token.slice(1);
  if(kind==='s'){const page=storyShelf.mark(id);if(page)return page}
  if(kind==='k'){const page=branchBooks.saved(id);if(page)return page}
  if(kind==='v'){const page=pageBooks.mark(id);if(page)return page}
  if(kind==='l'){
   const [ref,anchor]=id.split('~');
   const person=personKeys.get(ref);
   if(person){
    const bk=lifeReader.contents(person),part=anchor&&bk.sections.find(s=>s.ref===anchor);
    return {label:'Biographies',title:part?.title||bk.title||person.name,inline:avatar(person),hint:ends([person.name,part&&bk.title||'']),open:()=>lifeReader.direct('#life-'+ref+(anchor?'.'+anchor:''))}
   }
  }
  if(kind==='p'){
   const p=personKeys.get(id);
   if(p)return {label:'People',title:p.name,inline:avatar(p),hint:life(p)||searchHint(p),open:()=>profile(p.id)}
  }else if(kind==='r'){
   const n=recordKeys.get(id),r=art[n];
   if(r)return {label:'Archive',title:r.title,inline:'<img data-asset="'+esc(r.img)+'" alt="" loading="lazy">',hint:ends([r.date,r.city]),number:n,open:()=>artifact(n,mixed)}
  }else if(kind==='c'){
   const n=chapters.findIndex(t=>slug(t)===id);
   if(n>=0)return {label:'Chapters',title:chapters[n],inline:icon('book-open'),hint:'Chapter '+(n+1),open:()=>library.open(n,true)}
  }else if(kind==='a'){
   const p=DATA.albumText?.pages[+id-1];
   if(p)return {label:'Album',title:p.title,inline:icon('images'),hint:DATA.albumText.title+' · Page '+id,open:()=>familyReader.open(+id,false,'saved')}
  }
  return {label:'Unavailable',title:'Record unavailable in this edition',hint:'Remove this bookmark or check for updates.',inline:icon('info')}
 }
 function draw(filter){
  const dest=$('#saved-list');if(!dest)return;
  entries=currentList().map(token=>({...get(token),token}));
  const show=entries.filter(row=>filter==='All'||row.label===filter);
  mixed=show.map(e=>e.number).filter(n=>Number.isInteger(n));
  $('#saved-total').textContent=show.length+' '+(show.length===1?'bookmark':'bookmarks');
  dest.innerHTML=show.map(e=>'<div class="saved-row">'+
   b('openSaved:'+entries.indexOf(e),e.inline+'<span>'+esc(e.title)+'<small>'+esc(ends([e.label,e.hint]))+'</small></span>','','row')+
   button(e.token,true)+'</div>').join('')||'<div class="saved-empty">'+iconMark(false)+'<h3>'+(entries.length?'No bookmarks in this section':'Keep a place in the family history')+'</h3><p>'+(entries.length?'Try another section.':'Use the bookmark icon on a profile, archive record, chapter or album page. Come back here to read it again.')+'</p>'+
   (entries.length?b('saved','Show everything','list','pill'):b('tab:book','Browse the book','book-open','pill'))+'</div>'
 }
 function home(){
  hide();tab='book';clearInterval(timer);timer=null;zoomApi=null;chrome();
  if(!chapters.length)library.catalog();
  const text=me&&window.storeBookmarks?
   'This list is encrypted on this device. Anyone who unlocks the archive here and selects '+P[me].name+' can open it.':'This list is available during this visit and clears when the page reloads.';
  stage.innerHTML='<div class="page saved-page"><div class="wrap saved-wrap">'+b('tab:book','Family library','chevron-left','choice')+
   heading('Bookmarks',me?'Saved for '+esc(first(P[me])):'Saved this visit',esc(text))+
   '<div class="saved-opts"><span id="saved-total"></span><select id="saved-type" aria-label="Filter bookmarks">'+['All','People','Biographies','Archive','Chapters','Album','Books'].map(k=>'<option>'+k+'</option>').join('')+'</select></div><div id="saved-list"></div></div></div>';
  $('#saved-type').onchange=e=>draw(e.target.value);draw('All')
 }
 return {button,badge,home,setChapters:t=>{chapters=t},chapter:s=>button('c'+slug(s)),record:a=>button('r'+(a.ref||a.key)),profile:p=>button('p'+(p.ref||p.id),true),actions:{saved:home,openSaved:i=>entries[i]?.open?.(),markItem:toggle}}
})();

// The same essays appear in the searchable book, downloads and the reading view.
const pairedBook=(()=>{
 const work=DATA.paired;
 function pages(who){
  return work.stories.map((s,i)=>{
   const records=s.records.map(({key,ids,caption})=>{
    const n=recordByKey.get(key),a=art[n];
    const img='<img data-asset="'+esc(a.img)+'" alt="'+esc(a.title)+'" width="'+a.w+'" height="'+a.h+'">';
    return '<figure>'+b('artifact:'+n,img,'','','Open '+a.title)+'<figcaption>'+esc(caption)+'</figcaption><small>'+esc(a.credit)+'</small></figure>'
   }).join('');
   const names=unique(s.records.flatMap(r=>r.ids)).map(id=>who(id)).join(' · ');
   const kicker=esc(work.title)+' · '+String(i+1).padStart(2,'0')+' / '+work.stories.length;
   return '<h2>'+esc(s.title)+'</h2><div class="pair-kicker" data-pair="'+esc(s.id)+'"><span>'+kicker+'</span><span>'+esc(s.kicker)+'</span></div>'+
    paragraphs(s.text)+'<div class="book-pair pairing">'+records+'</div><p class="pair-people">'+names+'</p>'
  }).join('')
 }
 function tile(){
  if(!work?.stories.length)return '';
  const images=work.stories[0].records.map((r,n)=>{
   const a=art[recordByKey.get(r.key)];
   return '<img width="'+a.w+'" height="'+a.h+'" alt="" data-asset="'+esc(a.img)+'">'
  }).join('');
  return b('pairedIndex','<span class="pair-sample">'+images+'</span><span class="pair-banner"><span class="kicker">Illustrated collection</span><strong>'+esc(work.title)+'</strong><span>'+esc(work.intro)+'</span></span>'+icon('chevron-right',19),'','pair-tile')
 }
 function index(){
  const catalog=library.catalog();
  const cards=work.stories.map((s,i)=>{
   const n=catalog.findIndex(c=>c.name===s.title);
   const pics=s.records.map(({key})=>{
    const a=art[recordByKey.get(key)];
    return '<img data-asset="'+a.img+'" width="'+a.w+'" height="'+a.h+'" loading="lazy" alt="">'
   }).join('');
   return b('pairOpen:'+n,'<span class="pair-thumbs">'+pics+'</span><span><small>'+esc(s.kicker)+'</small><strong>'+esc(s.title)+'</strong></span>'+icon('chevron-right',15),'','pair-choice')
  }).join('');
  modal(work.title,'<p class="pair-copy">'+esc(work.intro)+'</p><div class="pair-menu">'+cards+'</div>');
  pop.classList.add('pair-list')
 }
 return {tile,pages,index,actions:{pairedIndex:index,pairOpen:n=>{pop.close();library.open(+n)}}}
})();

// Chapters in the on-screen library and in the complete printed history
// use a single manuscript. The chapter index is built from inert markup.
const library=(()=>{
 let volumes=[],query='',shown=[],savedScroll=0,scale=1,where=-1,area='',pool=[],previous='',reduced=false;
 function catalog(){
  if(volumes.length)return volumes;
  const template=document.createElement('template');
  template.innerHTML=bookHtml();
  const headings=Array.from(template.content.querySelectorAll('.book h2'));
  for(const [n,h] of headings.entries()){
   const wrap=document.createElement('template');
   let text=[],ids=[],keys=[];
   for(let el=h.nextElementSibling;el&&el.tagName!=='H2'&&!el.classList.contains('book-resources');el=el.nextElementSibling){
    wrap.content.append(el.cloneNode(true));text.push(el.textContent);
    for(const act of el.querySelectorAll('[data-act]')){
     const [op,value]=act.dataset.act.split(':');
     if(op==='person'&&P[value])ids.push(value);
     if(op==='artifact'&&art[+value]){const rec=art[+value];keys.push(rec.key);ids.push(...rec.ids)}
    }
   }
   const name=h.textContent;
   const people=unique(ids).filter(id=>P[id]);
   const names=people.flatMap(i=>publicNames(P[i]));
   volumes.push({n,name,html:wrap.innerHTML,keys,people,words:cleanWords([name,...text,...names].join(' '))})
  }
  bookmarks.setChapters(volumes.map(v=>v.name));
  return volumes
 }
 function reset(){storyShelf.reset();query='';shown=[];savedScroll=0;where=-1;area='';pool=[]}
 function prepare(){
  hide();tab='book';clearInterval(timer);timer=null;zoomApi=null;tip.hidden=true;chrome()
 }
 function goTo(n){
  const frame=$('.library-page');if(frame)savedScroll=frame.scrollTop;
  open(n)
 }
 function random(){
  const set=shown.length?shown:catalog();
  if(!pool.length)pool=set.map(c=>c.n);
  let at=Math.floor(Math.random()*pool.length);
  if(pool[at]===where&&pool.length>1)at=(at+1)%pool.length;
  goTo(pool.splice(at,1)[0])
 }
 const name=n=>String(n+1).padStart(2,'0');
 function list(){
  const results=$('#chapter-list');if(!results)return;
  const words=termsFor(query);
  shown=catalog().filter(c=>words.every(w=>c.words.includes(w)));
  pool=[];
  $('#library-count').textContent=shown.length+' '+(shown.length===1?'chapter':'chapters');
  $('#library-clear').hidden=!query;
  $('#library-draw').disabled=!shown.length;
  results.innerHTML=shown.map(c=>b('openStory:'+c.n,'<span>'+name(c.n)+'</span><strong>'+esc(c.name)+'</strong>'+icon('chevron-right',15),'','chapter-row')).join('')||
    '<p class="sub library-empty">No chapters found. '+b('clearLibrary','Show all chapters','','choice')+' or '+b('search','search the full family archive','','choice')+'.</p>'
 }
 function cover(){
  const v=DATA.volumes.two;
  return '<div class="read-feature">'+b('folioOpen:two.1',
   '<img data-volume="two" alt=""><span><small>School album · '+v.pages.length+' pages</small><strong>'+esc(v.title)+'</strong><span>Two schools, a shared graduation year and the records of a Toledo family.</span><em>Read the book '+icon('chevron-right',15)+'</em></span>','','read-cover')+'</div>'
 }
 function home(restore=false){
  catalog();
  where=-1;area='';
  stage.innerHTML='<div class="page library-page"><main class="library-wrap">'+
   '<header class="library-title"><div><div class="kicker">The Ancestors</div><h1>Family library</h1></div>'+
   '<div class="library-metrics">'+storyShelf.metrics()+' <span>·</span> '+b('lifeIndex',people.length.toLocaleString('en-US')+' biographies'+icon('chevron-right',14),'','life-open-index','Browse all biographies')+'</div></header>'+storyShelf.banner()+
   '<div class="library-features">'+familyReader.home()+cover()+'</div>'+storyShelf.tile()+branchBooks.tile()+pairedBook.tile()+
   '<div class="library-shortcuts">'+b('lifeEdited','Illustrated lives','book-open','choice')+b('readAll','Read all','book-open','choice')+
   b('libraryGuide','Record guide','file-text','choice')+b('sources','Sources','info','choice')+(window.fetchEdition?b('editions','Family PDFs','download','choice'):'')+'</div>'+
   '<section id="book-contents"><div class="library-heading"><div><h2>Collected chapters</h2><span id="library-count" class="sub" aria-live="polite"></span></div>'+
   b('randomStory','Surprise me','compass','pill').replace('<button','<button id="library-draw"')+'</div>'+
   '<div class="library-filter">'+field('chapter-search','Chapter, name, year or place')+b('clearLibrary','','x','round','Clear search').replace('<button','<button id="library-clear" hidden')+'</div>'+
   '<div id="chapter-list"></div></section></main></div>';
  for(const node of stage.querySelectorAll('img[data-volume]'))node.src=DATA.covers[node.dataset.volume];
  const input=$('#chapter-search');
  input.value=query;
  input.oninput=()=>{query=input.value;list()};
  input.onkeydown=e=>{if(e.key==='Enter'&&shown.length)goTo(shown[0].n)};
  list();
  const frame=$('.library-page');
  if(restore)frame.scrollTop=savedScroll;
  else savedScroll=0;
  frame.onscroll=()=>{if(frame.isConnected)savedScroll=frame.scrollTop}
 }
 function returnHome(){
  if(area==='saved'){bookmarks.home();return}
  if(area==='search'){searchFamily(lookupLast);return}
  const n=where;
  prepare();home(true);
  if(n>=0)$('[data-act="openStory:'+n+'"]')?.focus({preventScroll:true})
 }
 function textButton(){
  return b('readerSize','Aa','','round font-setting','Change reading size')
 }
 function changeSize(){
  scale=scale===1?1.15:scale===1.15?1.32:1;
  const root=$('.reading-copy');if(!root)return;
  root.style.setProperty('--reading-scale',scale);
  notify('Text size '+Math.round(scale*100)+'%')
 }
 function open(n,saved=false,searchWords=null){
  n=Number(n);const c=catalog()[n];if(!c)return;
  const frame=$('.library-page');
  if(frame)savedScroll=frame.scrollTop;
  if(saved===true)area='saved';
  else if(searchWords)area='search';
  else if(saved!=='turn')area='';
  prepare();where=n;
  const heading='<header class="story-heading"><div class="kicker">Chapter '+name(n)+' of '+volumes.length+'</div><div class="story-controls">'+
    bookmarks.chapter(c.name)+b('shareChapter:'+(n+1),'','share-2','round','Share this chapter')+'</div></header>';
  const picker='<select id="story-select" aria-label="Choose chapter">'+volumes.map(r=>'<option value="'+r.n+'"'+(r.n===n?' selected':'')+'>'+name(r.n)+' · '+esc(r.name)+'</option>').join('')+'</select>';
  const bar='<nav class="story-toolbar" aria-label="Chapters">'+b('libraryBack',area==='saved'?'Saved':area==='search'?'Results':'Library','chevron-left','choice')+picker+textButton()+'</nav>';
  const flip=(dir,i)=>{
   if(!volumes[i])return '';
   const iconName=dir==='Previous'?'chevron-left':'chevron-right';
   return b('bookTurn:'+i,'<span><small>'+dir+'</small><strong>'+esc(volumes[i].name)+'</strong></span>',iconName,'story-turn')
  };
  stage.innerHTML='<div class="page chapter-page">'+bar+'<article class="book reading-copy" style="--reading-scale:'+scale+'">'+heading+
   '<h2 id="book-chapter-'+n+'">'+esc(c.name)+'</h2>'+c.html+'</article>'+
   '<div class="story-bottom">'+flip('Previous',n-1)+flip('Next',n+1)+'</div></div>';
  const current=$('.chapter-page');
  const series=$('.pair-kicker');
  if(series)series.firstElementChild.outerHTML=b('pairedIndex',esc(series.firstElementChild.textContent)+icon('chevron-down',15),'','choice series-index');
  $('#story-select').onchange=e=>open(e.target.value,'turn');
  current.tabIndex=-1;
  current.focus({preventScroll:true});
  current.onkeydown=e=>{
   if(pop.open||!panel.hidden||e.metaKey||e.ctrlKey||e.altKey||e.target.closest('input,select,textarea,button,a'))return;
   const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
   if(step){e.preventDefault();open(n+step,'turn')}
  };
  if(searchWords)focusLookup($('.reading-copy h2'),searchWords,current,true)
 }
 function all(guide){
  prepare();area='';where=-1;
  stage.innerHTML='<div class="page chapter-page reading-long"><nav class="story-toolbar">'+b('libraryBack','Library','chevron-left','choice')+'<span>'+(guide?'Record guide':'Family history')+'</span>'+textButton()+'</nav>'+
    (guide?'<article class="book reading-copy">'+recordGuide()+'</article>':bookHtml())+'</div>';
  const body=$('.chapter-page .book');body.classList.add('reading-copy');body.style.setProperty('--reading-scale',scale);
  if(!guide){
   body.querySelector('.actions')?.remove();
   for(const [i,h] of body.querySelectorAll('h2').entries()){
    h.id='book-chapter-'+i;
    if(catalog()[i])h.insertAdjacentHTML('beforebegin','<div class="read-continuous">'+b('openStory:'+i,'Chapter '+name(i),'book-open','choice')+bookmarks.chapter(h.textContent)+'</div>')
   }
   body.querySelector('.book-resources').innerHTML=b('libraryGuide','Open record guide','library','pill');
  }
 }
 async function share(fragment){
  const url=location.origin+'/#'+fragment;
  try{
   if(navigator.share){await navigator.share({title:'The Ancestors',url});return}
   await navigator.clipboard.writeText(url);notify('Link copied. Share the family code separately.')
  }catch(err){
   if(err.name!=='AbortError')modal('Share this page','<p>Share the link with your family. Send the code separately.</p><input readonly aria-label="Page link" value="'+esc(url)+'">')
  }
 }
 return {catalog,open,home,reset,share,actions:{
  openStory:goTo,randomStory:random,bookTurn:n=>open(n,'turn'),readerSize:changeSize,libraryBack:returnHome,readAll:()=>all(false),libraryGuide:()=>all(true),shareChapter:n=>share('b-'+n),shareFolio:n=>share('a-'+n),shareBranch:id=>P[id]?.ref&&share('f-'+P[id].ref),
  clearLibrary:()=>{query='';$('#chapter-search').value='';list();$('#chapter-search').focus()}
 }}
})();

// A reading copy of the printed books, with all page links retained.
// Each page is requested from the protected image store only when opened.
const pageBooks=(()=>{
 const works=DATA.volumes||{}, formats=['single','spread'];
 const own=(object,key)=>Object.hasOwn(object,key);
 const parse=key=>{
  const m=/^(two|table)\.(\d{1,2})$/.exec(key||'');
  if(!m||!own(works,m[1]))return;
  const volume=works[m[1]],number=+m[2],page=volume.pages[number-1];
  if(page)return {volume,number,page,id:m[1]}
 };
 const label=n=>String(n).padStart(2,'0');
 const markLink=(key,title,ic,txt='')=>b(key,txt,ic,'round',title);
 let current='',idx=1,from='',style='',scale=1,lit=false,full=false,side='',columns=1,book,linkSet=[],curtain,observer,trail=[];
 const volumeKey=n=>current+'.'+n;
 const last=()=>book.pages.length;
 const activePage=()=>book.pages[idx-1];
 const beginning=()=>columns===1||idx===1?idx:idx-(idx%2);
 function visible(){
  const n=beginning();
  return columns===2&&n>1&&n<last()?[n,n+1]:[n]
 }
 function navigate(dir){
  const group=visible();
  if(dir>0)go(group.at(-1)+1);
  else if(group[0]>1)go(columns===2?Math.max(1,group[0]-2):group[0]-1)
 }
 function index(add,group){
  const volume=works.two;
  if(!volume)return;
  for(const [n,p] of volume.pages.entries())add(group,{volume:'two',n},p.title,volume.title+' · Page '+(n+1),p.text.join(' '),p.links.map(k=>k[6]).join(' '))
 }
 function jump(key){
  const next=parse(key);
  if(!next)return;
  if(next.id!==current||!$('.folio'))return open(key);
  go(next.number)
 }
 function go(n,keep=false){
  if(!book.pages[n-1]||n===idx&&!keep)return;
  if(!keep&&idx!==n)trail.push(idx);
  idx=n;scale=1;
  if(side==='find'&&curtain.clientWidth<910)side='';
  draw()
 }
 function back(){
  if(trail.length)go(trail.pop(),true)
 }
 function setScale(amount,at){
  const view=$('.folio-window'),paper=$('.folio-surface');
  if(!view||!paper)return;
  const rect=paper.getBoundingClientRect(),frame=view.getBoundingClientRect();
  const x=at?at.x-frame.left:view.clientWidth/2,y=at?at.y-frame.top:view.clientHeight/2;
  const px=(x+frame.left-rect.left)/rect.width,py=(y+frame.top-rect.top)/rect.height;
  scale=Math.max(1,Math.min(amount,4));
  size();
  view.scrollLeft=px*paper.offsetWidth-x+12;
  view.scrollTop=py*paper.offsetHeight-y+12;
  if(scale===1){view.scrollTo(0,0)}
 }
 function size(){
  const view=$('.folio-window'),paper=$('.folio-surface');
  if(!view||!paper)return;
  const w=view.clientWidth-24,h=view.clientHeight-24;
  const width=Math.max(100,Math.min(Math.floor(w/visible().length),Math.floor(h*17/22)));
  // Stay readable on short, wide screens and allow vertical scrolling.
  const adjusted=Math.max(width,Math.min(255,Math.floor(w/visible().length)));
  paper.style.setProperty('--leaf',Math.round(adjusted*scale)+'px');
  $('#folio-zoom').textContent=Math.round(100*scale)+'%';
  $('.folio-window').classList.toggle('closer',scale>1);
  $('#folio-smaller').disabled=scale<=1;
  $('#folio-larger').disabled=scale>=4;
 }
 function linkButton(row,text=false){
  const [x,y,w,h,kind,value,label]=row;
  const num=linkSet.push(row)-1;
  const attrs=text?'class="folio-jump"':'class="folio-point" style="top:'+y+'%;left:'+x+'%;width:'+w+'%;height:'+h+'%"';
  const title=' title="'+esc(label)+'" aria-label="'+esc(label)+'"';
  const suffix=kind==='source'?'arrow-up-right':kind==='person'?'circle-user-round':kind==='record'?'archive':kind==='go'?'book-open':'library';
  const html=text?icon(suffix,17)+'<span>'+esc(label)+'</span>':'';
  if(kind==='source')return '<a '+attrs+' href="'+esc(value)+'" rel="noopener noreferrer" target="_blank"'+title+'>'+html+'</a>';
  return '<button type="button" '+attrs+title+' data-act="folioLink:'+num+'">'+html+'</button>'
 }
 function follow(n){
  const link=linkSet[n];if(!link)return;
  const [kind,value]=link.slice(4);
  if(kind==='go'){side='';go(value,true);return}
  if(kind==='book'){exit();return}
  if(kind==='person'){profile(value);return}
  if(kind==='record'){
   const [key,id]=value,i=recordByKey.get(key);
   if(!art[i])return;
   artifact(i);
   if(id&&subjectView(art[i],id))findFace(id,true);
  }
 }
 function pageMarkup(n){
  const page=book.pages[n-1],key=volumeKey(n);
  const pins=page.links.map(l=>linkButton(l)).join('');
  return '<section class="folio-leaf" aria-label="Page '+n+'">'+
   '<img data-asset="'+esc(page.img)+'" width="612" height="792" draggable="false" alt="'+esc(page.title)+'. Use Read text for this page’s text and links.">'+
   '<div class="folio-pins">'+pins+'</div></section>'
 }
 function bar(n){
  return '<div class="folio-tab"'+(n===idx?' aria-current="page"':'')+'>'+
   b('folioText:'+n,'<span>'+label(n)+'</span><strong>'+esc(book.pages[n-1].title)+'</strong>','','folio-cap','Read text for page '+n)+
   bookmarks.button('v'+volumeKey(n),true)+markLink('folioShare:'+n,'Share page '+n,'share-2')+'</div>'
 }
 function panelText(){
  const now=activePage(),seen=new Set();
  const links=now.links.filter(l=>{
   const k=l[4]+JSON.stringify(l[5]);
   if(seen.has(k)||l[4]==='book'||l[4]==='go'&&l[5]===2)return false;
   seen.add(k);return true
  });
  return '<div class="folio-reading"><span class="kicker">'+esc(book.title)+' · '+label(idx)+'</span><h2>'+esc(now.title)+'</h2>'+
   now.text.map(s=>'<p>'+esc(s)+'</p>').join('')+
   (links.length?'<h3>On this page</h3>'+links.map(l=>linkButton(l,true)).join(''):'')+
   (idx<last()?b('folioText:'+(idx+1),'Read next page','chevron-right','pill'):'')+'</div>'
 }
 let findValue='';
 function find(){
  const node=$('#folio-matches');if(!node)return;
  const words=termsFor(findValue);
  const found=[];
  for(const [j,p]of book.pages.entries()){
   const item=cleanWords([p.title,...p.text,...p.links.filter(s=>s[4]==='person'||s[4]==='record').map(k=>k[6])].join(' '));
   if(words.every(q=>item.includes(q)))found.push(j+1)
  }
  node.innerHTML='<div class="sub" role="status">'+found.length+' '+(found.length===1?'page':'pages')+'</div>'+
   found.map(j=>b('folioGo:'+j,'<span>'+label(j)+'</span><strong>'+esc(book.pages[j-1].title)+'</strong>','','folio-pick'+(idx===j?' selected':''))).join('')+
   (found.length?'':'<p>Try a surname, school or year.</p>')
 }
 function setSide(next){
  side=side===next?'':next;draw();
  if(side==='find')$('#folio-query')?.focus()
 }
 function readText(n){
  side='text';go(+n,true);
  $('.folio-side')?.focus({preventScroll:true})
 }
 function setColumns(){
  const pair=curtain.clientWidth>=800&&curtain.clientHeight>=394&&!(side&&curtain.clientWidth<1110);
  const next=style==='single'?1:style==='spread'&&curtain.clientWidth>584?2:pair?2:1;
  const changed=next!==columns;
  columns=next;return changed
 }
 function draw(){
  if(!curtain?.isConnected)return;
  setColumns();
  const main=$('.folio-body'),rail=$('.folio-heading'),group=visible();
  const value=group.map(n=>label(n)).join(' – ');
  linkSet=[];
  curtain.classList.toggle('folio-full',full);
  curtain.classList.toggle('folio-lit',lit);
  curtain.dataset.side=side;
  curtain.dataset.columns=columns;
  const returnTo=from==='saved'?'Saved':from==='search'?'Results':from==='album'?'Album':'Library';
  const documentIndex=DATA.editions?.findIndex(ed=>ed.title===book.title)??-1;
  const download=documentIndex>=0&&window.fetchEdition?markLink('pdf:'+documentIndex,'Download PDF','download'):'';
  const toggle=(name,caption,iconName,on)=>markLink(name,caption,iconName).replace('<button','<button aria-pressed="'+!!on+'"');
  rail.innerHTML=b('folioExit',returnTo,'chevron-left','choice folio-back')+
   '<div class="folio-name"><strong>'+esc(book.title)+'</strong><small>'+last()+' pages</small></div>'+
   '<div class="folio-buttons">'+
   (current==='table'?markLink('folioFlow','Read as a scrolling album','rows-3'):'')+
   toggle('folioFind','Find a page','search',side==='find')+
   toggle('folioRead','Read text','file-text',side==='text')+
   toggle('folioLinks',lit?'Hide links':'Show links','link-2',lit)+
   (curtain.clientWidth>584?toggle('folioColumns',columns===1?'Show two pages':'Show one page','book-open',columns===2):'')+
   download+toggle('folioFull',full?'Exit full screen':'Full screen',full?'minimize-2':'maximize-2',full)+'</div>';
  const detail=!side?'':'<aside class="folio-side" tabindex="-1"><div class="folio-side-head"><span>'+
   (side==='find'?'Find a page':'Page text')+'</span>'+markLink('folioClose','Close panel','x')+
   '</div>'+(side==='text'?panelText():field('folio-query','Search this book')+'<div id="folio-matches"></div>')+'</aside>';
  main.innerHTML='<section class="folio-visual"><div class="folio-window" tabindex="0" aria-label="Printed pages">'+
    '<div class="folio-surface">'+group.map(pageMarkup).join('')+'</div></div>'+
    '<div class="folio-tabs">'+group.map(bar).join('')+'</div></section>'+detail;
  const turn=(dir,on,caption)=>markLink('folioMove:'+dir,caption,dir==='prev'?'chevron-left':'chevron-right').replace('<button',on?'<button':'<button disabled');
  $('.folio-bottom').innerHTML='<div class="folio-turns">'+
   turn('prev',group[0]>1,'Previous page')+
   '<label class="folio-picker"><span aria-live="polite">'+value+' <i>/</i> '+last()+icon('chevron-down',14)+'</span>'+
   '<select id="folio-page" aria-label="Choose page">'+book.pages.map((p,i)=>'<option value="'+(i+1)+'"'+(idx===i+1?' selected':'')+'>'+label(i+1)+' · '+esc(p.title)+'</option>').join('')+'</select></label>'+
   turn('next',group.at(-1)<last(),'Next page')+'</div>'+
   '<div class="folio-zooms">'+markLink('folioLess','Zoom out','minus').replace('<button','<button id="folio-smaller"')+
   b('folioFit','','','folio-fit','Fit to page').replace('<button','<button id="folio-zoom"')+
   markLink('folioMore','Zoom in','plus').replace('<button','<button id="folio-larger"')+'</div>';
  $('#folio-page').onchange=event=>{const n=+event.target.value;side='';go(n,true)};
  $('.folio-meter').style.width=(group.at(-1)/last()*100)+'%';
  if(side==='find'){
   const input=$('#folio-query');
   input.value=findValue;input.oninput=()=>{findValue=input.value;find()};
   input.onkeydown=e=>{if(e.key==='Enter')$('#folio-matches button')?.click()};
   find()
  }
  gestures($('.folio-window'));size();
  curtain.focus({preventScroll:true})
 }
 function gestures(el){
  let start=null,skip=false;
  el.addEventListener('touchstart',evt=>{
   start=evt.touches.length===1?evt.touches[0]:null;
   skip=false
  },{passive:true});
  el.addEventListener('touchend',evt=>{
   if(!start||scale>1||evt.touches.length)return;
   const finger=evt.changedTouches[0],dx=finger.clientX-start.clientX,dy=finger.clientY-start.clientY;
   if(Math.abs(dx)>50&&Math.abs(dx)>2*Math.abs(dy)){
    skip=true;navigate(dx<0?1:-1)
   }
   start=null
  },{passive:true});
  el.addEventListener('click',evt=>{if(skip){evt.preventDefault();evt.stopPropagation()}},true);
  el.ondblclick=e=>{if(!e.target.closest('a,button'))setScale(scale===1?2:1,e)};
  let drag;
  el.onpointerdown=e=>{
   if(scale===1||e.button!==0||e.pointerType!=='mouse')return;
   drag=[e.clientX,e.clientY,el.scrollLeft,el.scrollTop];skip=false
  };
  el.onpointermove=e=>{
   if(!drag||!e.buttons)return;
   const dx=e.clientX-drag[0],dy=e.clientY-drag[1];
   if(Math.abs(dx)+Math.abs(dy)>5){el.setPointerCapture(e.pointerId);skip=true}
   if(skip){el.scrollLeft=drag[2]-dx;el.scrollTop=drag[3]-dy}
  };
  el.onpointerup=el.onpointercancel=()=>{drag=null}
 }
 function open(key,area=''){
  const obj=parse(key);if(!obj)return;
  hide();tab='book';clearInterval(timer);timer=null;zoomApi=null;tip.hidden=true;chrome();
  book=obj.volume;idx=obj.number;current=obj.id;from=area;trail=[];scale=1;style='';side='';full=false;lit=false;findValue='';
  if(observer)observer.disconnect();
  stage.innerHTML='<section class="page folio" tabindex="-1" aria-label="'+esc(book.title)+'"><header class="folio-heading"></header><div class="folio-body"></div><footer class="folio-bottom"></footer><div class="folio-meter"></div></section>';
  curtain=$('.folio');
  curtain.onkeydown=e=>{
   if(!panel.hidden||pop.open||e.metaKey||e.ctrlKey||e.altKey)return;
   if(e.key==='Escape'){
    e.stopPropagation();e.preventDefault();
    if(side){side='';draw()}else if(full)setFull();else exit();return
   }
   if(e.target.closest('input,select,textarea'))return;
   const dir=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
   if(dir){e.preventDefault();navigate(dir)}
   if(e.key==='Home'){e.preventDefault();go(1)}
   if(e.key==='End'){e.preventDefault();go(last())}
   if(['+','='].includes(e.key))setScale(scale*1.4);
   if(e.key==='-')setScale(scale/1.4);
   if(e.key==='0')setScale(1)
  };
  draw();
  let width=curtain.clientWidth;
  observer=new ResizeObserver(()=>{
   if(!curtain?.isConnected){observer.disconnect();return}
   if(setColumns()||width!==curtain.clientWidth){
    width=curtain.clientWidth;draw()
   }else size()
  });
  observer.observe(curtain)
 }
 function setFull(){full=!full;draw()}
 function exit(){
  if(from==='saved'){bookmarks.home();return}
  if(from==='search'){searchFamily(lookupLast);return}
  if(from==='album'){familyReader.open(idx);return}
  actions.tab('book')
 }
 function mark(id){
  const found=parse(id);
  if(found)return {label:'Books',title:found.page.title,inline:icon('book-open'),hint:found.volume.title+' · Page '+found.number,open:()=>open(id,'saved')}
 }
 return {open,parse,index,mark,actions:{
  folioOpen:key=>open(key),folioFromAlbum:n=>open('table.'+n,'album'),folioExit:exit,folioMove:dir=>navigate(dir==='prev'?-1:1),folioGo:n=>{side='';go(+n,true)},folioText:readText,folioRead:()=>setSide('text'),folioLinks:()=>{lit=!lit;curtain.classList.toggle('folio-lit',lit);const ctrl=$('[data-act="folioLinks"]');ctrl.setAttribute('aria-pressed',lit);ctrl.title=lit?'Hide links':'Show links';ctrl.setAttribute('aria-label',ctrl.title)},
  folioFind:()=>setSide('find'),folioClose:()=>setSide(side),folioLink:follow,folioColumns:()=>{style=columns===1?'spread':'single';scale=1;draw()},
  folioLess:()=>setScale(scale/1.4),folioMore:()=>setScale(scale*1.4),folioFit:()=>setScale(1),folioFull:setFull,folioShare:n=>library.share('v-'+volumeKey(n)),folioFlow:()=>familyReader.open(idx)
 }}
})();

// The collection is shared across viewpoints. Published chapters keep their
// own page keys so that undo never redirects a bookmark to another story.
const storyShelf=(()=>{
 const data=DATA.storyBooks||[];
 const release=q=>Date.parse(q.released)||0;
 const latestRelease=data.reduce((date,q)=>Math.max(date,release(q)),0);
 // Group same-day arrivals so a second edition doesn't hide the first.
 const issueDay=t=>Math.floor(t/86400000);
 const isNew=q=>latestRelease>0&&issueDay(release(q))===issueDay(latestRelease);
 const additions=data.filter(isNew).length;
 const published=q=>Math.max(release(q),Date.parse(q.revised)||0);
 const shelf=new Map(data.map((q,i)=>[q.ref,{...q,i}])
  .sort(([,a],[,b])=>published(b)-published(a)));
 const lookup=k=>art[recordByKey.get(k)];
 const parts=q=>q.pages.map(page=>{
  if(Array.isArray(page)){const [id,j]=page;return {id,p:P[id],c:{...P[id].chapters[j],id}}}
  return {id:page.id,p:P[page.id],c:page}
 });
 // A chapter can live in one profile and tell another person's story.
 // Index editorial subjects separately from the location of a chapter.
 const byPerson=new Map(),byPost=new Map(),latest=new Map();
 const members=q=>unique(q.members||parts(q).flatMap(({id,c})=>c.people?.length?c.people:[id])).filter(i=>P[i]);
 const familyBooks=[...shelf.values()].filter(q=>q.wholeFamily);
 const pageMembers=c=>unique(c.people?.length?c.people:[c.id]).filter(i=>P[i]);
 function participants(ids,print=false){
  const names=ids.filter(i=>P[i]);
  if(print)return '<em>'+names.map(i=>esc(P[i].name)).join(' · ')+'</em>';
  return '<div class="sb-people">'+names.map(i=>b('person:'+i,avatar(P[i])+'<span>'+esc(P[i].name)+'</span>'+icon('chevron-right',14),'','sb-subject')).join('')+'</div>'
 }
 function cast(q,print=false){
  const ids=members(q);
  if(ids.length<2)return '';
  return '<section class="sb-cast"><div class="kicker">In this book</div>'+participants(ids,print)+'</section>'
 }
 function common(){
  const links=familyBooks;
  return !links.length?'':'<section class="sb-community"><div class="kicker">For the whole family</div>'+links.map(q=>b('sbOpen:'+q.ref,icon('book-open',16)+'<span>'+esc(q.title)+'</span>'+icon('chevron-right',15),'','sb-direct')).join('')+'</section>'
 }
 function readTime(q){
  const words=termCount(q);
  return Math.max(1,Math.round(words/210))+' min read'
 }
 for(const q of shelf.values())q.pages.forEach((c,i)=>{
  if(!c.postId)return;
  const entry={chapter:c,book:q,key:token(q,i+1)};
  byPost.set(c.postId,entry);
  if(!latest.has(c.id)||(Date.parse(c.posted)||0)>=(Date.parse(latest.get(c.id).chapter.posted)||0))latest.set(c.id,entry)
 });
 for(const q of shelf.values())for(const id of members(q)){
  if(!byPerson.has(id))byPerson.set(id,[]);
  byPerson.get(id).push(q)
 }
 for(const [id,items] of byPerson){
  const priority=q=>q.subject===id||members(q).length===1?0:q.wholeFamily?2:1;
  items.sort((a,b)=>priority(a)-priority(b))
 }
 function arrivals(when){
  const stamp=Date.parse(when),n=stamp?data.filter(q=>release(q)===stamp).length:0;
  return n?b('sbEdition:'+stamp,'Browse '+n+(n===1?' book':' books')+' in this update','book-open','pill solid'):''
 }
 // A link to an entire collection, or to a page with several different
 // clippings, is insufficient for matching an illustration to a chapter.
 let byImage,byChapter;
 function buildSourceLinks(){
  if(byImage)return;
  byImage=new Map();byChapter=new Map();
  const byURL=new Map();
  for(const item of art){
   if(!item.url?.startsWith('https://'))continue;
   byURL.set(item.url,byURL.has(item.url)?null:item)
  }
  for(const q of shelf.values()){
   parts(q).forEach(({c},j)=>{
    const key=token(q,j+1),ids=pageMembers(c);
    const links=new Set();
    const show=(a,direct)=>{
     if(!byImage.has(a.key))byImage.set(a.key,[]);
     byImage.get(a.key).push({q,c,n:j+1,key,direct})
    };
    const illustration=lookup(c.key);
    if(illustration)show(illustration,true);
    for(const url of [c.src,...(c.references||[]).map(pair=>pair[1])]){
     const a=byURL.get(url);
     if(!a||a===illustration||a.indexEntry||links.has(a)||!ids.some(id=>a.ids.includes(id)))continue;
     links.add(a);
     show(a,false)
    }
    if(links.size)byChapter.set(key,[...links])
   })
  }
 }
 function atSource(a){
  buildSourceLinks();
  const rows=byImage.get(a.key);
  if(!rows?.length)return '';
  const label='Read alongside · '+rows.length+(rows.length===1?' chapter':' chapters');
  const row=({q,c,key,n,direct})=>{
   const desc=direct?'Shown in this chapter':'From a source cited here';
   return '<details class="source-reading"><summary><span><small>'+esc(q.title)+' · Ch. '+n+'</small><strong>'+esc(c.title)+'</strong></span>'+icon('chevron-down',16)+'</summary>'+
    '<div class="source-reading-text"><small>'+desc+'</small>'+c.text.split(/\n+/).filter(Boolean).map(t=>'<p>'+esc(t)+'</p>').join('')+
    '<a target="_blank" rel="noopener noreferrer" class="choice" href="/#s-'+esc(key)+'">Open book in new tab '+icon('arrow-up-right',14)+'</a></div></details>'
  };
  return '<details class="source-chapters"><summary>'+icon('book-open',17)+'<strong>'+esc(label)+'</strong>'+icon('chevron-down',16)+'</summary>'+
   [...rows].sort((x,y)=>Number(y.direct)-Number(x.direct)).map(row).join('')+'</details>'
 }
 function fromChapter(q,n){
  buildSourceLinks();
  const key=token(q,n),items=byChapter.get(key);
  if(!items)return '';
  return '<details class="chapter-docs"><summary>'+icon('images',16)+'<strong>'+(items.length===1?'1 related item':items.length+' related items')+' in the archive</strong>'+icon('chevron-down',16)+'</summary>'+
   '<small>From sources cited in this chapter</small>'+items.map((a,index)=>{
    const text='<span><strong>'+esc(a.title)+'</strong><small>'+esc(ends([a.type,a.date,a.city]))+'</small></span>';
    return b('sbSource:'+key+'~'+index,'<img data-asset="'+esc(a.img)+'" width="46" height="58" alt="">'+text+icon('chevron-right',17),'','source-card')
   }).join('')+'</details>'
 }
 function openSource(value){
  const [key,index]=value.split('~'),items=byChapter?.get(key),a=items?.[+index],hit=parse(key);
  if(!a||!hit?.k)return;
  const {c}=parts(hit.q)[hit.k-1];
  const list=items.map(item=>recordByKey.get(item.key));
  const id=pageMembers(c).find(id=>subjectView(a,id));
  artifact(list[+index],list);
  if(id)findFace(id,true)
 }
 // Each revision stores the original link slot, not the current page order.
 function reprints(rows){
  return (rows||[]).map(([ref,chapters])=>{
   const q=shelf.get(ref);if(!q)return '';
   const buttons=chapters.map(([slot,fresh])=>{
    const key=ref+'.'+slot,hit=parse(key);
    if(!hit?.k)return '';
    const {c}=parts(q)[hit.k-1];
    const label=fresh?'New chapter':'Revised';
    return b('sbOpen:'+key,'<span><small>'+label+' · '+hit.k+'</small>'+esc(c.title)+'</span>'+icon('chevron-right',16),'','reprint-link')
   }).join('');
   return '<section class="release-story reprint-item"><div class="reprint-heading"><h4>'+esc(q.title)+'</h4>'+b('sbOpen:'+ref,'Contents','book-open','choice')+'</div>'+buttons+'</section>'
  }).join('')
 }
 function news(post,bookRef){
  if(bookRef&&shelf.has(bookRef))return b('sbOpen:'+bookRef,'Read book','book-open','pill','Read '+shelf.get(bookRef).title);
  const entry=byPost.get(post);
  return entry?b('sbOpen:'+entry.key,'Read chapter','book-open','pill','Read '+entry.chapter.title):''
 }
 function recent(id){
  const entry=latest.get(id);
  return entry?b('sbOpen:'+entry.key,'<span><small>Latest chapter</small>'+esc(entry.chapter.title)+'</span>'+icon('chevron-right',15),'book-open','sb-direct sb-latest'):''
 }
 function index(add,stories){
  for(const q of shelf.values())parts(q).forEach(({p,c},n)=>{
   const people=pageMembers(c);
   add(stories,{memoir:token(q,n+1)},c.title,ends(unique([q.title,...people.map(i=>P[i].name)])),c.text,people.map(i=>publicNames(P[i])).join(' '))
  })
 }
 function fromProfile(id){return personalBooks(id)+common()}
 function personalBooks(id){
  const books=(byPerson.get(id)||[]).filter(q=>!q.wholeFamily);
  if(!books.length){
   const p=P[id];
   if(p.uncertain||(p.chapters?.length>=3&&p.events.length>=5))return '';
   const picks=[],seen=new Set();
   for(const [who,r] of nearFamily(p)){
    if(P[who]?.uncertain||possibleStep(id,who)||r.degree>1&&possibleRoute(id,who))continue;
    const q=(byPerson.get(who)||[]).find(q=>!seen.has(q.ref)&&members(q).length===1&&members(q)[0]===who);
    if(!q)continue;
    seen.add(q.ref);
    picks.push(b('sbOpen:'+q.ref,icon('book-open',16)+'<span>'+esc(q.title)+'<small>'+esc(ends([r.rel,P[who].name]))+'</small></span>'+icon('chevron-right',15),'','sb-direct'));
    if(picks.length===2)break
   }
   return picks.length?'<section class="sb-links"><div class="kicker">Books about '+esc(first(p))+'’s relatives</div>'+picks.join('')+'</section>':''
  }
  return '<section class="sb-links" aria-label="Books about '+esc(P[id].name)+'"><div class="kicker">'+(books.length===1?'In the library':books.length+' books in the library')+'</div>'+printRelated('people',id)+books.map(q=>b('sbOpen:'+q.ref,icon('book-open',16)+'<span>'+esc(q.title)+'</span>'+icon('chevron-right',15),'','sb-direct')).join('')+'</section>'
 }
 function related(id){
  const books=byPerson.get(id)||[];
  if(books.length)modal('Books · '+esc(P[id].name),'<div class="sb-related">'+books.map(q=>b('sbOpen:'+q.ref,icon('book-open',18)+'<span>'+esc(q.title)+'<small>'+count(q)+'</small></span>'+icon('chevron-right',16),'','sb-direct')).join('')+'</div>')
 }
 const picture=q=>lookup(q.coverKey)||parts(q).map(x=>lookup(x.c.key)).find(Boolean);
 const count=q=>q.pages.length+(q.pages.length===1?' chapter':' chapters');
 let editionTime=0,needle='',category='',newOnly=false,top=0,last='',num=0,scale=1,origin='';
 // A position is a chapter identifier, not an array index into the
 // collection. Published chapters have stable tokens across releases.
 const reading=(()=>{
  const saved=DATA.readingPositions||{};
  let transient={},pending=Promise.resolve(),writable=!!window.storeReadingPositions;
  const owner=()=>P[me]?.ref;
  function entries(){return (owner()?saved[owner()]:transient)||{}}
  function item(q){
   const state=entries()[q.ref];
   const target=state&&parse(state.key);
   if(!target?.k||target.q.ref!==q.ref)return;
   return {...state,k:target.k,done:!!state.done&&state.length===q.pages.length}
  }
  function set(q,next){
   const who=owner(),values={...entries()};
   if(next)values[q.ref]=next;else delete values[q.ref];
   if(!who){transient=values;return}
   if(Object.keys(values).length)saved[who]=values;
   else delete saved[who];
   if(!writable)return;
   pending=pending.then(async()=>{
    if(writable)await window.storeReadingPositions(saved)
   }).catch(()=>{
    writable=false;
    notify('Reading positions are temporary. Reload before saving again on this device.')
   })
  }
  function visit(q,k){
   if(!k||!q.pages[k-1])return;
   const previous=item(q),key=token(q,k);
   if(previous?.key===key&&previous.length===q.pages.length&&previous.time===latest()?.state.time)return;
   set(q,{key,time:Date.now(),done:!!previous?.done,length:q.pages.length})
  }
  function progress(q){
   const placed=item(q);
   if(!placed)return '';
   return '<span class="sb-position">'+(placed.done?'Finished':'Chapter '+placed.k+' of '+q.pages.length)+'</span>'
  }
  function latest(){
   let best;
   for(const ref of Object.keys(entries())){
    const q=shelf.get(ref),state=q&&item(q);
    if(state&&!state.done&&(!best||state.time>best.state.time))best={q,state}
   }
   return best
  }
  function button(q){
   const pos=item(q);
   return (pos&&!pos.done?b('sbTurn:'+pos.k,'Continue chapter '+pos.k,'book-open','pill solid'):'')+
    b('sbTurn:1',pos?'Read from start':'Start reading','book-open',pos&&!pos.done?'choice sb-whole-btn':'pill solid')
  }
  function banner(){
   const found=latest();
   if(!found)return '';
   const {q,state}=found;
   const note=me&&writable?'On this device':'This visit';
   return '<aside class="sb-resume">'+b('sbResume:'+state.key,
    '<span class="sb-flag">'+icon('book-open',21)+'</span><span class="sb-carry"><small>Continue reading · '+note+'</small><strong>'+esc(q.title)+'</strong><span>Chapter '+state.k+' of '+q.pages.length+' · '+esc(parts(q)[state.k-1].c.title)+'</span></span>'+icon('chevron-right',17),'','sb-carry-on')+
    b('sbRemove:'+q.ref,'','x','round','Forget this position')+'</aside>'
  }
  function complete(q){
   return '<div class="sb-finish">'+b('sbDone:'+q.ref,item(q)?.done?'Finished · Undo':'Mark as finished','book-open','choice')+'</div>'
  }
  function manage(){
   const scope=me&&writable?'Positions are stored on this device under '+esc(P[me].name)+'. Anyone who chooses this viewpoint on this device can see them.':'Reading positions last for this visit.';
   const books=Object.keys(entries()).map(ref=>shelf.get(ref)).filter(q=>q&&item(q)).sort((a,b)=>item(b).time-item(a).time);
   modal('Reading history','<p class="sub">'+scope+' Removing a position leaves saved bookmarks alone.</p>'+
    (!books.length?'<p>No books started yet.</p>':books.map(q=>{
     const s=item(q);
     return '<div class="sb-log">'+b('sbResume:'+s.key,'<span>'+esc(q.title)+'<small>'+(s.done?'Finished':'Chapter '+s.k+' of '+q.pages.length)+'</small></span>','','sb-direct')+
      b('sbForget:'+q.ref,'','x','round','Remove '+q.title)+'</div>'
    }).join('')+b('sbClear','Clear reading history','','choice summary')))
  }
  function refresh(){
   const tray=$('.sb-resume');
   if(tray)tray.outerHTML=banner();
   if($('#sb-grid'))list();
   for(const cell of stage.querySelectorAll('.sb-strip .sb-card')){
    const q=shelf.get(cell.dataset.act.split(':')[1]);
    if(q)cell.outerHTML=card(q)
   }
  }
  function toggle(ref){
   const q=shelf.get(ref);if(!q)return;
   const s=item(q);
   set(q,{key:token(q,q.pages.length),time:Date.now(),done:!s?.done,length:q.pages.length});
   const foot=$('.sb-finish');if(foot){foot.outerHTML=complete(q);$('.sb-finish button')?.focus({preventScroll:true})}
   notify(s?.done?'Back in progress':'Book marked as finished')
  }
  function observe(q,area){
   const sections=[...area.querySelectorAll('.sb-whole>.sb-whole-chapter')];
   if(!sections.length)return;
   let current=0,queued=false;
   const check=()=>{
    queued=false;
    if(!area.isConnected||!panel.hidden||pop.open)return;
    const limit=area.getBoundingClientRect().top+area.clientHeight*.5;
    let k=1;
    for(let j=0;j<sections.length;j++)if(sections[j].getBoundingClientRect().top<=limit)k=j+1;
    if(k!==current){current=k;visit(q,k)}
   };
   area.addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(check)}},{passive:true});
   check()
  }
  return {item,visit,button,banner,progress,complete,observe,resetGuest:()=>{transient={}},actions:{
   sbResume:t=>open(t,$('.library-page')?'library':''),
   sbRemove:r=>{const q=shelf.get(r);if(q){set(q);refresh()}},
   sbForget:r=>{const q=shelf.get(r);if(q){set(q);refresh();manage()}},
   sbHistory:manage,sbDone:toggle,
   sbClear:()=>modal('Clear reading history?','<p>This removes the chapter positions and finished marks for this viewpoint on this device. Bookmarks will stay saved.</p>'+b('sbClearYes','Clear history','','pill solid')+b('sbHistory','Cancel','','choice')),
   sbClearYes:()=>{for(const r of Object.keys(entries()))set({ref:r});refresh();pop.close();notify('Reading history cleared')}
  }}
 })();
 const metrics=()=>data.length.toLocaleString('en-US')+' memoirs <span>·</span> '+data.reduce((n,q)=>n+q.pages.length,0).toLocaleString('en-US')+' chapters';
 let family='',order='',status='',neighbours=null;
 // Dates and places follow an editor's route only when the book has one.
 // Other books get an index of locations printed with their illustrations.
 let mapsOnly=false;
 const mapItems=new Map(),mapStops=new Map();
 let landMesh,borders,stateLines,activeMap;
 const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<85;
 function mapList(q){
  if(mapItems.has(q.ref))return mapItems.get(q.ref);
  const route=Array.isArray(q.trip)&&q.trip.length>=2;
  const rows=[],chapters=parts(q);
  if(route){
   for(const part of q.trip){
    const hit=parse(q.ref+'.'+part.slot),item=lookup(part.key);
    if(!hit?.k||hit.q.ref!==q.ref||!validPoint(part.point)||!item)continue;
    rows.push({...part,n:hit.k,item})
   }
  }else{
   const spots=new Map();
   for(const [j,{c}] of chapters.entries()){
    const item=lookup(c.key);
    if(!item||item.indexEntry?.uncertain||item.indexEntry?.possible||item.possible||item.uncertain||!item.city)continue;
    const place=atlasLocation(item.city),point=DATA.coords?.[place];
    if(!validPoint(point))continue;
    const key=place.toLocaleLowerCase();
    if(!spots.has(key))spots.set(key,{place,point,n:j+1,item,links:[]});
    spots.get(key).links.push({n:j+1,item})
   }
   rows.push(...spots.values())
  }
  const valid=new Set(rows.map(r=>r.point.join(','))).size>=2;
  const result=valid?rows:[];
  mapItems.set(q.ref,result);return result
 }
 // A town gets a chapter link only when the chapter actually illustrates
 // an item in this selection. An author's birthplace and other mentions
 // of a town in the prose don't add a book to that town.
 let townIndex;
 function illustrated(){
  if(townIndex)return townIndex;
  const index=new Map();
  for(const q of shelf.values()){
   for(const [j,{c}] of parts(q).entries()){
    const item=lookup(c.key);
    if(!hasTown(item))continue;
    const key=token(q,j+1);
    const place=atlasLocation(item.city);
    const entry={key,place,item,book:q.ref,title:q.title,n:j+1,name:c.title,
     text:atlasFold(ends([q.title,q.sub,c.title,item.date,item.title,...pageMembers(c).map(i=>publicNames(P[i]))]))};
    if(!index.has(item.key))index.set(item.key,[]);
    index.get(item.key).push(entry)
   }
  }
  townIndex=index;return index
 }
 function hasTown(item){
  return !!(item&&atlasLocation(item.city)&&!item.indexEntry?.caution&&!item.indexEntry?.uncertain&&!item.indexEntry?.possible&&!item.possible&&!item.uncertain)
 }
 function townBooks(g,words=[]){
  if(g.volumes)return g.volumes;
  const byBook=new Map(),index=illustrated();
  for(const {i} of g.scans){
   for(const row of index.get(art[i]?.key)||[]){
    if(g.name!==row.place||!words.every(t=>row.text.includes(t)))continue;
    if(!byBook.has(row.book))byBook.set(row.book,{title:row.title,ref:row.book,rows:[]});
    byBook.get(row.book).rows.push(row)
   }
  }
  const list=[...byBook.values()];
  for(const book of list)book.rows.sort((a,b)=>a.n-b.n);
  list.sort((a,b)=>a.title.localeCompare(b.title,'en'));
  return list
 }
 function inTown(item,compact=false){
  if(!hasTown(item))return '';
  const i=recordByKey.get(item.key);
  if(i==null)return '';
  const name=atlasLocation(item.city);
  const txt=compact?'Explore this place':'More from '+esc(name);
  return b('sbTown:'+i,'<span>'+txt+'</span>'+icon('chevron-right',15),'map-pin','choice chapter-place','Explore '+name+' in Places')
 }
 function seeTown(i){
  const item=art[+i];
  if(!hasTown(item))return;
  const group=gazetteer().find(g=>g.name===atlasLocation(item.city));
  if(!group)return;
  mapResults={items:[group],results:[group],query:'',kind:'',inReader:true};
  openTown(0)
 }
 const hasMap=q=>mapList(q).length>1;
 const mapCount=()=>[...shelf.values()].filter(hasMap).length;
 function panelMap(q,n,print=false){
  if(!hasMap(q))return '';
  const rows=mapList(q),heading=q.mapTitle||'Places in the records';
  let idx=mapStops.get(q.ref)??0;
  if(n&&!rows[idx]?.links?.some(x=>x.n===n)&&rows[idx]?.n!==n){
   const hit=rows.findIndex(stop=>stop.n===n||stop.links?.some(x=>x.n===n));
   if(hit<0)return '';
   idx=hit
  }
  if(print)return '<section class="sb-paper-map"><h2>'+esc(heading)+'</h2>'+mapImage(q,rows,610,-1,true)+
    '<ol>'+rows.map(r=>'<li>'+esc(ends([r.when,r.place,'Ch. '+(r.links||[r]).map(i=>i.n).join(', ')]))+(r.note?'<span>'+esc(r.note)+'</span>':'')+'</li>').join('')+'</ol></section>';
  return '<details class="sb-map" data-initial="'+idx+'"'+(!n&&q.trip?' open':'')+'>'+
   '<summary>'+icon('map',17)+'<span>'+esc(heading)+'</span><small>'+rows.length+(q.trip?' stops':' places')+'</small>'+icon('chevron-down',15)+'</summary>'+
   '<div class="sb-map-body"></div></details>'
 }
 function placePins(points,w,h,delta){
  const marks=[];
  for(const [x,y] of points){
   let best,penalty=Infinity;
   for(let t=0;t<360;t++){
    const dist=t?delta*.32*Math.sqrt(t):0,angle=t*2.39996322973;
    const px=Math.max(20,Math.min(w-20,x+dist*Math.cos(angle)));
    const py=Math.max(20,Math.min(h-20,y+dist*Math.sin(angle)));
    const gap=d3.min(marks,m=>Math.hypot(m[0]-px,m[1]-py))??Infinity;
    const score=Math.hypot(px-x,py-y)+20*Math.max(0,delta-gap);
    if(score<penalty){best=[px,py];penalty=score}
    if(score===0||dist>penalty+delta)break
   }
   marks.push(best)
  }
  return marks
 }
 // Detail is local and optional. The worldwide map remains available offline.
 const regions=[[-96,23,-66,51],[-69,17,-62,21]];
 let regional,detailRequest;
 function closeView(rows){
  return rows.length>1&&regions.some(([w,s,e,n])=>rows.every(({point:[lon,lat]})=>lon>w&&lon<e&&lat>s&&lat<n))
 }
 function requestDetail(rows){
  if(!closeView(rows))return Promise.resolve();
  return detailRequest??=fetch('/regional.json').then(r=>r.ok?r.json():null).then(d=>{
   if(!d)return;
   const unpack=a=>{
    const points=[];let x=0,y=0;
    for(let j=0;j<a.length;j+=2)points.push([(x+=a[j])/1e4,(y+=a[j+1])/1e4]);
    return points
   };
   regional={
    islands:{type:'MultiPolygon',coordinates:d.islands.map(g=>g.map(unpack))},
    coast:{type:'MultiPolygon',coordinates:d.coast.map(g=>g.map(unpack))},
    county:{type:'MultiLineString',coordinates:d.county.map(unpack)}
   }
  }).catch(()=>{detailRequest=null})
 }
 function mapLabels(rows,marks,w,h,print,meridian){
  const half=print?11:17,block=marks.map(([x,y])=>[x-half,y-half,x+half,y+half]),seen=new Set();
  if(meridian>0)block.push([meridian-20,0,meridian+20,19]);
  const output=[];
  for(const [i,row] of rows.entries()){
   let label=row.place.split(',')[0];
   if(label.length>24||seen.has(label))continue;
   seen.add(label);
   const [x,y]=marks[i],length=Math.ceil(label.length*6.35)+4;
   const pad=print?17:22;
   for(const [x0,y0]of [[x+pad,y],[x-pad-length,y],[x-length/2,y+pad+6],[x-length/2,y-pad-6]]){
    const l=x0-2,r=x0+length+2,t=y0-9,b=y0+9;
    if(l<4||r>w-4||t<3||b>h-3||block.some(([a,c,d,e])=>a<=r&&d>=l&&c<=b&&e>=t))continue;
    output.push('<text class="sb-place-name" x="'+(x0+length/2).toFixed(1)+'" y="'+(y0+4).toFixed(1)+'" text-anchor="middle">'+esc(label)+'</text>');
    block.push([l,t,r,b]);break
   }
  }
  return output.join('')
 }
 function mapImage(q,rows,width,active,print=false){
  const w=Math.max(194,Math.round(width)),h=Math.round(Math.max(184,Math.min(329,w*.54,print?240:329)));
  // Split at the largest unoccupied longitude gap. Both sides of the
  // international date line then fit on a single Pacific chart.
  const coords=rows.map(r=>r.point),xs=coords.map(p=>p[0]).sort((a,b)=>a-b);
  let largest=-1,angle=0;
  xs.forEach((x,i)=>{
   const gap=(xs[i+1]??xs[0]+360)-x;
   if(gap>largest){largest=gap;angle=(x+gap/2+360)%360-180}
  });
  const projection=d3.geoMercator().rotate([-angle,0]).center([0,0]).scale(1).translate([0,0]);
  const pts=coords.map(projection),[l,r]=d3.extent(pts,p=>p[0]),[t,d]=d3.extent(pts,p=>p[1]);
  const floor=coords.every(([lon,lat])=>lon>-69&&lon<-62&&lat>17&&lat<21) ? .001 : .007;
  const scale=Math.min((w-90)/Math.max(floor,r-l),(h-90)/Math.max(floor,d-t));
  projection.scale(scale).translate([w/2-scale*(l+r)/2,h/2-scale*(t+d)/2]).clipExtent([[0,0],[w,h]]);
  const line=d3.geoPath(projection),cw=DATA.world,us=DATA.states;
  landMesh??=topojson.feature(cw,cw.objects.land);
  borders??=topojson.mesh(cw,cw.objects.countries,(a,b)=>a!==b);
  stateLines??=topojson.mesh(us,us.objects.states,(a,b)=>a!==b);
  const zone=regional?regions.findIndex(([w0,s0,e0,n0])=>[[0,0],[w,h]].every(c=>{
   const [lon,lat]=projection.invert(c);
   return lon>=w0&&lon<=e0&&lat>=s0&&lat<=n0
  })):-1;
  const zoned=zone>=0;
  const gridUnit=[.01,.02,.05,.1,.2,.5,1,2,5,10,15,30].find(u=>u*scale*Math.PI/180>=38)||45;
  const g=[],centerLat=projection.invert([w/2,h/2])[1],centerLon=projection.invert([w/2,h/2])[0];
  for(let j=-10;j<=10;j++){
   const lon=Math.round(centerLon/gridUnit)*gridUnit+j*gridUnit,lat=Math.round(centerLat/gridUnit)*gridUnit+j*gridUnit;
   const x=projection([lon,0])[0],y=projection([0,Math.max(-84,Math.min(84,lat))])[1];
   if(x>0&&x<w)g.push('M'+x.toFixed(2)+',0V'+h);
   if(y>0&&y<h&&Math.abs(lat)<84)g.push('M0,'+y.toFixed(2)+'H'+w)
  }
  const points=coords.map(projection),marks=placePins(points,w,h,print?26:w<395?36:40);
  const path=(cls,s)=>s?'<path class="'+cls+'" d="'+s+'"/>':'';
  const usa=coords.some(([x,y])=>x>=-171&&x<=-60&&y>=18&&y<=75);
  const route=q.trip?path('sb-route',line({type:'LineString',coordinates:coords})):'';
  const wrap=q.trip&&xs.at(-1)-xs[0]>180,meridian=projection([180,0])[0];
  const dateMark=wrap&&meridian>14&&meridian<w-14?'<path class="sb-date" d="M'+meridian+',0V'+h+'"/><text x="'+meridian+'" y="14" class="sb-date-text" text-anchor="middle">180°</text>':'';
  const leaders=marks.map(([x,y],i)=>{
   const [a,c]=points[i];
   if(Math.hypot(x-a,y-c)<10)return '';
   return '<path class="sb-pin-line" d="M'+a+','+c+'L'+x+','+y+'"/><circle class="sb-pin-dot" cx="'+a+'" cy="'+c+'" r="3"/>'
  }).join('');
  const pins=marks.map(([x,y],i)=>{
   if(print)return '<g class="sb-paper-pin" transform="translate('+x+','+y+')"><circle r="10"/><text y="4" text-anchor="middle">'+(i+1)+'</text></g>';
   const row=rows[i];
   return '<button type="button" class="sb-map-pin" style="left:'+(100*x/w).toFixed(3)+'%;top:'+(100*y/h).toFixed(3)+'%" aria-pressed="'+(i===active)+'" title="'+esc(row.place)+'" aria-label="'+esc(ends([i+1,row.place,row.when]))+'" data-pin="'+i+'"><span>'+(i+1)+'</span></button>'
  }).join('');
  return '<div class="sb-chart" style="aspect-ratio:'+w+'/'+h+'"><svg aria-hidden="true" viewBox="0 0 '+w+' '+h+'">'+
   path('sb-coast',line(zoned?(zone===1?regional.islands:regional.coast):landMesh))+
   (zone===0&&scale>3800?path('sb-county',line(regional.county)):'')+
   (usa?path('sb-border sb-state',line(stateLines)):'')+
   (zoned||scale>2900?'':path('sb-border',line(borders)))+
   path('sb-grid-lines',g.join(''))+dateMark+route+leaders+mapLabels(rows,marks,w,h,print,dateMark?meridian:-1)+(print?pins:'')+'</svg>'+(print?'':pins)+'</div>'
 }
 function mapDetails(q,row){
  const links=row.links||[row];
  return '<div class="sb-station" aria-live="polite" aria-atomic="true"><span class="kicker">'+esc(ends([row.when||'',row.links?'Records from':'']))+'</span>'+
   '<strong>'+esc(row.place)+'</strong>'+(row.note?'<span class="sb-step-note">'+esc(row.note)+'</span>':'')+
   (links.some(x=>atlasLocation(x.item?.city)===row.place)?inTown(links.find(x=>atlasLocation(x.item?.city)===row.place).item,true):'')+'</div>'+
   '<div class="sb-map-links">'+links.map(({n,item},j)=>{
    const title=parts(q)[n-1].c.title,match=n===num;
    return '<div><button type="button" class="choice" data-record="'+j+'" title="'+esc(item.title)+'">'+icon('scan',14)+'<span>'+esc(row.links?ends([item.date,item.title]):'View record')+'</span></button>'+
     (match?'<span class="sb-map-here">This chapter</span>':b('sbTurn:'+n,'<span>Ch. '+n+' · '+esc(title)+'</span>'+icon('chevron-right',14),'','choice'))+'</div>'
   }).join('')+'</div>'
 }
 function mountMap(q){
  activeMap?.disconnect();activeMap=null;
  const shell=$('.sb-reader .sb-map');if(!shell)return;
  const rows=mapList(q),box=shell.querySelector('.sb-map-body');
  let current=+shell.dataset.initial||0,w=0;
  const controls=()=>'<div class="sb-places"><button type="button" class="round" data-go="-1" aria-label="Previous place">'+icon('chevron-left',18)+'</button>'+
   '<select aria-label="Choose a place">'+rows.map(({place},i)=>'<option value="'+i+'">'+esc((i+1)+'. '+place)+'</option>').join('')+'</select>'+
   '<button type="button" class="round" data-go="1" aria-label="Next place">'+icon('chevron-right',18)+'</button></div>';
  const select=idx=>{
   current=(idx+rows.length)%rows.length;
   mapStops.set(q.ref,current);
   box.querySelector('select').value=String(current);
   box.querySelectorAll('[data-pin]').forEach(node=>node.setAttribute('aria-pressed',String(+node.dataset.pin===current)));
   box.querySelector('.sb-place-info').innerHTML=mapDetails(q,rows[current]);
  };
  function draw(){
   if(!shell.isConnected||!shell.open||!box.clientWidth||box.clientWidth===w)return;
   w=box.clientWidth;
   if(!regional&&closeView(rows)){
    requestDetail(rows).then(()=>{
     if(regional&&shell.isConnected&&shell.open){w=0;draw()}
    })
   }
   if(box.querySelector('.sb-chart')){
    box.querySelector('.sb-chart').outerHTML=mapImage(q,rows,w,current)
   }else{
    box.innerHTML=mapImage(q,rows,w,current)+controls()+'<div class="sb-place-info"></div><div class="sb-map-note">'+
      (q.trip?'Lines connect selected stops. Positions between them are approximate.':'Each place comes from an illustration’s location. The numbers follow chapter order.')+'</div>';
    select(current)
   }
  }
  box.onchange=e=>{if(e.target.matches('select'))select(+e.target.value)};
  box.onclick=e=>{
   const t=e.target.closest('button');if(!t)return;
   if(t.hasAttribute('data-go'))select(current+Number(t.dataset.go));
   if(t.hasAttribute('data-pin'))select(+t.dataset.pin);
   if(t.hasAttribute('data-record')){
    const row=rows[current],link=(row.links||[row])[+t.dataset.record];
    const id=pageMembers(parts(q)[link.n-1].c).find(i=>subjectView(link.item,i));
    artifact(recordByKey.get(link.item.key),unique(rows.flatMap(r=>(r.links||[r]).map(e=>recordByKey.get(e.item.key)))));
    const focus=link.highlight!=null?readingViews(link.item)[link.highlight]?.key:subjectView(link.item,id)?.key;
    if(focus&&selectedView(link.item)?.key!==focus)findFace(focus,true)
   }
  };
  shell.ontoggle=draw;
  activeMap=new ResizeObserver(draw);activeMap.observe(box);draw()
 }
 function homeView(){family=order=status='';neighbours=null;mapsOnly=false}
 function bookTopic(topic){
  return ({'Life stories':'A life','Family life':'Family stories','Life chapters':'A life'})[topic]||topic
 }
 function familyMatches(q){
  if(!family||q.wholeFamily)return true;
  if(family==='near'&&P[me]){
   if(!neighbours)neighbours=new Set([me,...nearFamily(P[me]).keys()]);
   return members(q).some(i=>neighbours.has(i))
  }
  return members(q).some(i=>P[i].branch===family||P[i].branches?.includes(family)||P[i].branch==='Both')
 }
 function optionSelect(id,label,options,state){
  return '<select id="'+id+'" aria-label="'+label+'">'+options.map(([value,name])=>'<option value="'+esc(value)+'"'+(state===value?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select>'
 }
 function selectors(types){
  return optionSelect('sb-category','Subject',[['','All subjects'],...types.map(t=>[t,t])],category)+
   optionSelect('sb-family','Family branch',[['','All branches'],...(me?[['near','Close family']]:[]),...DATA.branches.filter(([k])=>k)],family)+
   optionSelect('sb-order','Order books',[['','Latest first'],['az','Title A–Z'],['long','Longest first'],['short','Shortest first']],order)+
   optionSelect('sb-status','Reading status',[['','All books'],['new','Not started'],['active','In progress'],['done','Finished']],status)
 }
 function termCount(q){return q.termCount??=parts(q).reduce((total,{c})=>total+c.text.trim().split(/\s+/).length,0)}
 // Editors select a sequence of existing volumes. A person who belongs to
 // one volume is never silently added to every other book on the list.
 const lists=(()=>{
  const byId=new Map(),byBook=new Map();
  for(const row of DATA.readingLists||[]){
   if(!/^[a-f0-9]{18}$/.test(row.ref)||byId.has(row.ref))continue;
   const items=row.entries.map(([id,why])=>({q:shelf.get(id),why})).filter(t=>t.q);
   if(items.length<2)continue;
   const v={...row,items};
   byId.set(v.ref,v);
   for(const {q} of items){
    if(!byBook.has(q.ref))byBook.set(q.ref,[]);
    byBook.get(q.ref).push(v)
   }
  }
  const all=[...byId.values()],groups=unique(all.map(v=>v.shelf));
  let query='',group='',previous='',source='',indexTop=0,previousNews;
  const done=v=>v.items.filter(o=>reading.item(o.q)?.done).length;
  const minutes=v=>v.duration??=v.items.reduce((n,o)=>n+Math.max(1,Math.round(termCount(o.q)/210)),0);
  const meta=v=>v.items.length+' books · '+minutes(v)+' min';
  const go=(v,q)=>v.ref+'~'+q.ref;
  const next=v=>v.items.find(o=>!reading.item(o.q)?.done);
  function text(v){
   return v.terms??=cleanWords([v.title,v.shelf,v.intro,...v.items.flatMap(({q,why})=>[
    why,q.title,q.sub,q.topic,...members(q).map(i=>publicNames(P[i])),...parts(q).map(o=>o.c.title)])].join(' '))
  }
  function meter(v){
   const finished=done(v);
   return '<span class="rl-progress"><span class="rl-track" aria-hidden="true">'+v.items.map(o=>'<i'+(reading.item(o.q)?.done?' class="done"':'')+'></i>').join('')+'</span><span>'+
    (finished?finished===v.items.length?'All finished':finished+' of '+v.items.length+' finished':meta(v))+'</span></span>'
  }
  function artFor(q,cls=''){
   const a=picture(q);
   return '<span class="rl-plate '+cls+'" aria-hidden="true">'+(a?'<img loading="lazy" alt="" data-asset="'+esc(a.img)+'">':icon('book-open',25))+'</span>'
  }
  function entry(from='library'){
   if(!all.length)return '';
   return b('listHome:'+from,'<span class="rl-symbol">'+icon('library',23)+'</span><span><strong>Reading lists</strong><small>'+all.length+' ways through the family stories</small></span>'+icon('chevron-right',19),'','rl-teaser')
  }
  function refresh(){
   const grid=$('#rl-grid');if(!grid)return;
   const words=termsFor(query);
   const found=all.filter(v=>(!group||group===v.shelf)&&wordMatch(text(v),words));
   $('#rl-total').textContent=found.length+(found.length===1?' list':' lists');
   grid.innerHTML=found.length?found.map(v=>b('listAt:'+v.ref,
    '<span class="rl-upper">'+esc(v.shelf)+icon('chevron-right',15)+'</span>'+
    '<span class="rl-spread">'+v.items.slice(0,3).map(o=>artFor(o.q)).join('')+'</span>'+
    '<strong class="rl-title">'+esc(v.title)+'</strong><span class="rl-deck">'+esc(v.intro)+'</span>'+meter(v),'','rl-card')).join(''):
    '<div class="rl-empty"><h2>No reading lists found</h2><p>Try a surname or a place, or search all the books in Memoirs.</p>'+b('listClear','All reading lists','x','pill')+b('sbBrowse','Memoirs','library','choice')+'</div>'
  }
  function focus(selector){
   const area=$('.sb-page');if(!area)return;
   area.tabIndex=-1;
   (selector&&area.querySelector(selector)||area).focus({preventScroll:true})
  }
  function index(where=''){
   if(!all.length)return;
   if(where!=='back'){
    query=group=previous='';indexTop=0;source=where;
    previousNews=where==='news'?archiveNews.remember():null;
    if(previousNews)pop.close();
    if(where==='shelf')top=$('.sb-page')?.scrollTop||0
   }
   prepare();origin='';
   stage.innerHTML='<div class="page sb-page"><main class="wrap rl-home">'+
    '<div class="sb-line">'+b('listExit',source==='news'?'What’s new':source==='shelf'?'Memoirs':'Family library','chevron-left','choice')+(window.fetchEdition?b('editions','Family PDFs','download','choice'):'')+'</div>'+
    '<header class="sb-line"><h1>Reading lists</h1><span class="sub" id="rl-total" aria-live="polite"></span></header>'+
    '<div class="rl-tools">'+field('rl-query','Find people, places or lists')+
     optionSelect('rl-shelf','Reading list topic',[['','All topics'],...groups.map(t=>[t,t])],group)+'</div>'+
    '<div class="rl-grid" id="rl-grid"></div></main></div>';
   const input=$('#rl-query'),sel=$('#rl-shelf');
   input.value=query;sel.value=group;
   input.oninput=()=>{query=input.value;refresh()};
   sel.onchange=()=>{group=sel.value;refresh()};
   refresh();
   if(where==='back')$('.sb-page').scrollTop=indexTop;
   focus(previous?'[data-act="listAt:'+previous+'"]':'')
  }
  function detail(id,returnTo=''){
   const v=byId.get(id);if(!v)return false;
   if($('#rl-grid'))indexTop=$('.sb-page').scrollTop;
   previous=id;prepare();origin='';
   const toRead=next(v),first=(toRead||v.items[0]).q;
   const label=!toRead?'Read again':reading.item(first)?'Resume reading':done(v)?'Next unread book':'Start reading';
   const rows=v.items.map(({q,why},i)=>{
    const state=reading.item(q);
    const caption=state?.done?'Finished':state?'Continue at chapter '+state.k:'Start book';
    return '<li class="rl-piece"><div class="rl-index">'+String(i+1).padStart(2,'0')+'</div>'+
     b('listBook:'+go(v,q),artFor(q)+'<span class="rl-info"><span class="kicker">'+count(q)+' · '+readTime(q)+'</span>'+
      '<strong class="rl-title">'+esc(q.title)+'</strong><span class="rl-deck">'+esc(why)+'</span>'+
      '<span class="rl-action">'+(state?.done?icon('check',15):'')+caption+icon('chevron-right',15)+'</span></span>','','rl-book')+
     b('listContents:'+go(v,q),'Contents','','choice rl-contents','Contents of '+q.title)+'</li>'
   }).join('');
   stage.innerHTML='<div class="page sb-page"><main class="rl-detail">'+
    '<div class="sb-line">'+b('listHome:back','Reading lists','chevron-left','choice')+b('listShare:'+id,'','share-2','round','Share this reading list')+'</div>'+
    '<section class="rl-head"><div class="kicker">'+esc(v.shelf)+' · '+meta(v)+'</div><h1>'+esc(v.title)+'</h1><p>'+esc(v.intro)+'</p>'+
     (done(v)?meter(v):'')+b('listBook:'+go(v,first),label,'book-open','pill solid')+printRelated('lists',v.ref)+'</section>'+
    '<ol class="rl-order">'+rows+'</ol><footer>'+b('listHome:back','All reading lists','library','choice')+
     b('sbBrowse','All memoirs','chevron-right','pill')+'</footer></main></div>';
   const backTo=returnTo&&$('.rl-order [data-act="listBook:'+id+'~'+returnTo+'"]');
   if(backTo){backTo.focus({preventScroll:true});backTo.scrollIntoView({block:'center'})}else focus();
   return true
  }
  function read(key,contents=false){
   const [id,ref]=key.split('~'),q=byId.get(id)?.items.find(o=>o.q.ref===ref)?.q;if(!q)return;
   const state=reading.item(q);
   const page=contents?0:state&&!state.done?state.k:1;
   open(token(q,page),{list:id})
  }
  function context(q,ending=false){
   const group=origin?.list&&byId.get(origin.list);
   if(!group){
    const belongs=byBook.get(q.ref);
    if(ending||!belongs?.length)return '';
    return '<div class="rl-also">'+belongs.map(v=>b('listFromBook:'+v.ref,'<span><small>Reading list</small>'+esc(v.title)+'</span>'+icon('chevron-right',16),'library','rl-from')).join('')+'</div>'
   }
   const index=group.items.findIndex(o=>o.q===q);if(index<0)return '';
   const link=b('listAt:'+group.ref,'<span><small>Book '+(index+1)+' of '+group.items.length+'</small>'+esc(group.title)+'</span>'+icon('chevron-right',16),'library','rl-from');
   const following=group.items[index+1];
   if(!ending)return '<aside class="rl-also">'+link+'</aside>';
   return '<aside class="rl-follow">'+link+(following?b('listBook:'+go(group,following.q),'<span><small>Next in this list</small>'+esc(following.q.title)+'</span>'+icon('chevron-right',16),'book-open','rl-from'):'')+'</aside>'
  }
  function direct(id){
   if(!byId.has(id))return false;
   previous=query=group=source='';indexTop=0;return detail(id)
  }
  return {entry,index,detail,direct,context,actions:{
   listHome:index,listAt:id=>detail(id),listBook:key=>read(key),listContents:key=>read(key,true),
   listFromBook:id=>{query=group='';source='shelf';indexTop=0;detail(id,last)},
   listExit:()=>source==='news'&&previousNews?previousNews():source==='shelf'?browse(true):actions.tab('book'),
   listShare:id=>{if(byId.has(id))library.share('c-'+id)},
   listClear:()=>{query=group='';previous='';indexTop=0;index('back');$('#rl-query')?.focus()}
  }}
 })();
 function historyBack(){
  if(origin?.list)return lists.detail(origin.list,last);
  if(origin?.town)return origin.town();
  if(origin?.news)return origin.news();
  if(origin?.pair){
   const {from,id,before}=origin.pair;
   const v=origin.profile;
   if(v)profile(v.id,false,v);
   together(from,id,before);
   return
  }
  if(origin==='search')return actions.searchBack();
  if(origin==='library')return actions.tab('book');
  if(origin?.profile){
   const v=origin.profile;
   profile(v.id,false,v);
   return
  }
  if(origin)return bookmarks.home();
  browse(true)
 }
 function fromWhere(){
  return origin?.list?'Reading list':origin?.town?'Back to place':origin?.news?'What’s new':origin==='search'?'Results':origin==='library'?'Library':origin?.pair?'Two lives':origin?.profile?'Profile':origin?'Saved':'All books'
 }
 function openFrom(t){
  const news=archiveNews.remember();
  const transition=news?{news}:!panel.hidden&&current?{profile:profileState()}:$('.library-page')?'library':'';
  open(t,transition)
 }
 function reset(){editionTime=0;homeView();needle=category=last=origin='';num=top=0;newOnly=false}
 function parse(t){
  let [ref,k='0',extra]=String(t||'').split('.');
  const redirect=Object.hasOwn(DATA.bookRedirects||{},ref)&&DATA.bookRedirects[ref];
  if(redirect){
   const target=redirect[k]||redirect[0];
   if(typeof target!=='string')return;
   [ref,k='0']=target.split('.')
  }
  const q=shelf.get(ref);
  if(!q||extra!==undefined)return;
  if(k.startsWith('u')){
   const n=q.pages.findIndex(c=>c.postId&&c.postId===k.slice(1));
   if(n>=0)return {q,k:n+1}
  }else if(/^\d+$/.test(k)&&Number.isSafeInteger(Number(k))){
   // Chapter numbers in old links follow their original text after insertions.
   const slot=Number(k);
   if(slot&&q.slots){
    const n=q.slots.indexOf(slot);
    if(n>=0)return {q,k:n+1};
    // Gaps represent withdrawn pages and must never point to the next page.
    if(slot<=q.slots.length||q.order)return
   }
   if(slot<=q.pages.length)return {q,k:slot}
  }
 }
 function token(q,k){
  const id=q.pages[k-1]?.postId;
  return q.ref+'.'+(id?'u'+id:q.slots?.[k-1]??k)
 }
 function mark(t){
  const hit=parse(t);if(!hit)return;
  const {q,k}=hit;
  return {label:'Books',title:q.title,inline:icon('book-open'),hint:k?'Chapter '+k+' · '+parts(q)[k-1].c.title:'Contents · '+count(q),open:()=>open(t,true)}
 }
 function cover(q){
  const rec=picture(q);
  return '<span class="sb-cover sb-c'+q.i%5+'"><span class="sb-crown">The Ancestors &nbsp; · &nbsp; '+String(q.i+1).padStart(2,'0')+'</span><strong>'+esc(q.title)+'</strong>'+(rec?'<img data-asset="'+esc(rec.img)+'" alt="">':'<span class="sb-art">'+icon('book-open',50)+'</span>')+'<small>'+esc(q.topic)+'</small></span>'
 }
 function card(q){
  const latest=q.pages.filter(c=>c.postId).sort((a,b)=>Date.parse(b.posted)-Date.parse(a.posted))[0]||q.pages.at(-1);
  const detail=q.revised?'Latest · '+latest.title:q.sub;
  return b('sbOpen:'+q.ref,cover(q)+'<span class="sb-caption"><span>'+count(q)+' · '+readTime(q)+'</span>'+esc(detail)+reading.progress(q)+'</span>','','sb-card','Open '+q.title)
 }
 function tile(){
  if(!data.length)return '';
  return '<section class="sb-feature"><div class="sb-line"><h2>Memoirs</h2>'+b('sbBrowse','All '+data.length+' books','chevron-right','pill')+'</div>'+lists.entry()+'<div class="sb-strip">'+[...shelf.values()].slice(0,6).map(card).join('')+'</div></section>'
 }
 function prepare(){
  activeMap?.disconnect();activeMap=null;
  hide();tab='book';clearInterval(timer);timer=null;zoomApi=null;tip.hidden=true;chrome()
 }
 function list(restore=false){
  let words=termsFor(needle);
  const results=[...shelf.values()].filter(q=>{
   if(newOnly&&(editionTime?release(q)!==editionTime:!isNew(q)))return false;
   if((mapsOnly&&!hasMap(q))||category&&category!==bookTopic(q.topic)||!familyMatches(q))return false;
   if(status){
    const started=reading.item(q);
    if(status!==(started?(started.done?'done':'active'):'new'))return false
   }
   if(!words.length)return true;
   q.words??=cleanWords([q.title,q.topic,q.sub,q.mapTitle,...mapList(q).flatMap(r=>[r.place,r.note]),...members(q).flatMap(i=>[P[i].name,P[i].alias,P[i].hometown,publicNames(P[i])]),...parts(q).flatMap(({c})=>[c.title,c.text])].join(' '));
   return words.every(w=>q.words.includes(w))
  });
  if(order==='az')results.sort((a,z)=>a.title.localeCompare(z.title));
  if(order==='short'||order==='long')results.sort((a,z)=>(order==='long'?-1:1)*(termCount(a)-termCount(z)));
  $('#sb-total').textContent=results.length+(results.length===1?' book':' books');
  $('.sb-all').hidden=!(needle||category||status||family||order||newOnly||mapsOnly);
  const retain=restore?results.findIndex(q=>q.ref===last)+18:0;
  streamList($('#sb-grid'),results,card,'<div class="sub">No books found. '+b('sbReset','Show all books','','choice')+'</div>',retain,42);
 }
 function browse(restore=false){
  prepare();origin='';
  const types=unique(data.map(q=>bookTopic(q.topic))).sort((a,b)=>a.localeCompare(b));
  stage.innerHTML='<div class="page sb-page"><main class="wrap sb-shelf">'+b('tab:book','Family library','chevron-left','choice')+
   '<header class="sb-line"><h1>Memoirs</h1><div class="sub" id="sb-total" aria-live="polite"></div></header>'+reading.banner()+
   '<div class="sb-find">'+field('sb-input','Search books, people and places')+selectors(types)+'</div>'+
   '<div class="sb-choices">'+(additions?'<button type="button" id="sb-new" class="pill" aria-pressed="false">New arrivals · '+additions+'</button>':'')+
   '<button type="button" id="sb-maps" aria-pressed="'+mapsOnly+'" class="pill'+(mapsOnly?' solid':'')+'">'+icon('map',15)+'Books with maps · '+mapCount()+'</button>'+
   (DATA.readingLists?.length?b('listHome:shelf','Reading lists','library','pill'):'')+b('sbHistory','Reading history','history','choice')+b('sbReset','Clear filters','x','choice sb-all')+
   '</div><div id="sb-grid"></div></main></div>';
  const mapped=$('#sb-maps');
  mapped.onclick=()=>{
   mapsOnly=!mapsOnly;
   mapped.classList.toggle('solid',mapsOnly);
   mapped.setAttribute('aria-pressed',String(mapsOnly));list()
  };
  const fresh=$('#sb-new');
  if(fresh){
   const sync=()=>{
    fresh.setAttribute('aria-pressed',String(newOnly));fresh.classList.toggle('solid',newOnly);
    fresh.textContent=editionTime?'This update · '+data.filter(q=>release(q)===editionTime).length:'New arrivals · '+additions
   };
   fresh.onclick=()=>{editionTime=0;newOnly=!newOnly;sync();list()};
   sync()
  }
  const input=$('#sb-input'),type=$('#sb-category');
  input.value=needle;type.value=category;list(restore);
  $('#sb-family').onchange=e=>{family=e.target.value;list()};
  $('#sb-status').onchange=e=>{status=e.target.value;list()};
  $('#sb-order').onchange=e=>{order=e.target.value;list()};
  input.oninput=()=>{needle=input.value;list()};
  type.onchange=()=>{category=type.value;list()};
  const frame=$('.sb-page');
  frame.scrollTop=restore?top:0;
  if(restore)$('[data-act="sbOpen:'+last+'"]')?.focus({preventScroll:true});
  frame.onscroll=()=>{if(frame.isConnected)top=frame.scrollTop}
 }
 function plate(a,id,print,caption){
  const n=recordByKey.get(a.key),img='<img data-asset="'+esc(a.img)+'" width="'+a.w+'" height="'+a.h+'" alt="'+esc(caption||a.title)+'">';
  const act=isPictured(a,id)?'focusPhoto:'+n+'~'+id:subjectView(a,id)?'readHere:'+n+'~'+id:'artifact:'+n;
  return '<figure>'+(print?img:b(act,img,'','sb-photo','View '+a.title))+'<figcaption>'+esc(ends([caption||a.title,a.date,a.city]))+'<small>'+esc(a.credit||'')+'</small></figcaption></figure>'
 }
 function page(q,n,print=false,single=false){
  const {id,c,p}=parts(q)[n-1],a=lookup(c.key);
  const src=c.src||a?.url,credit=p.sources?.find(r=>r[1]===src)?.[0];
  const references=c.references?.length?c.references.map(([label,url])=>bookReference(label,url,print)).join(''):
   (src&&/^https?:\/\//.test(src)?link(credit||'Original source',src):'');
  return '<div class="kicker">'+esc(q.title)+' · '+n+' / '+q.pages.length+'</div><h2>'+esc(c.title)+'</h2>'+
   participants(pageMembers(c),print)+
   (a?plate(a,id,print,c.postId&&a.text):'')+c.text.split(/\n+/g).filter(Boolean).map(s=>'<p>'+esc(s)+'</p>').join('')+
   bookTable(c.scoreTable)+(c.src&&!print?listenGuideButton(c.src):'')+
   (single?panelMap(q,n)||inTown(a):'')+
   (print?'':fromChapter(q,n))+
   (references?'<div class="sb-link">'+references+'</div>':'')
 }
 function introduction(q,print=false){
  const p=P[q.subject];
  if(!p?.bio)return '';
  const firstParagraph=p.bio.split(/\n+/)[0];
  const excerpt=firstParagraph.length>360?firstParagraph.slice(0,360).replace(/\s+\S*$/,'')+'…':firstParagraph;
  const chapter=latest.get(q.subject);
  return '<section class="sb-introduction"><div class="kicker">From the biography</div><p>'+esc(excerpt)+'</p>'+
   (print?'':b('person:'+p.id,'Read full biography'+icon('chevron-right',14),'','choice')+
    (chapter&&chapter.book!==q?recent(p.id):''))+'</section>'
 }
 function continueReading(q){
  if(origin?.list)return lists.context(q,true);
  const matches=new Map();
  for(const id of members(q)){
   for(const next of byPerson.get(id)||[]){
    if(next===q||next.wholeFamily)continue;
    if(!matches.has(next))matches.set(next,[]);
    matches.get(next).push(id)
   }
  }
  const score=([next,ids])=>Number(ids.includes(q.subject))*4+Number(ids.includes(next.subject))*3+
   Number(next.topic===q.topic)+ids.length/Math.max(1,members(next).length);
  const entries=[...matches].sort((a,b)=>score(b)-score(a)).slice(0,3);
  if(!entries.length)return '';
  return '<section class="sb-links sb-continue"><div class="kicker">Keep reading</div>'+entries.map(([next,ids])=>{
   const names=ids.slice(0,2).map(id=>P[id].name).join(' · ');
   return b('sbOpen:'+next.ref,icon('book-open',16)+'<span>'+esc(next.title)+'<small>'+esc(names)+'</small></span>'+icon('chevron-right',15),'','sb-direct')
  }).join('')+'</section>'
 }
 function contents(q){
  return '<div class="sb-preface">'+cover(q)+'<div><div class="kicker">'+count(q)+' · '+readTime(q)+'</div><h1>'+esc(q.title)+'</h1><p>'+esc(q.sub)+'</p>'+reading.button(q)+b('sbWhole','Read straight through','file-text','choice sb-whole-btn')+'</div></div>'+
   printRelated('books',q.ref)+lists.context(q)+(q.revised&&q.pages.length>1?recent(q.subject):'')+cast(q)+introduction(q)+
   panelMap(q,0)+'<h3>Contents</h3>'+parts(q).map(({p,c},i)=>b('sbTurn:'+(i+1),'<span>'+String(i+1).padStart(2,'0')+'</span><strong>'+esc(c.title)+'<small>'+esc(pageMembers(c).map(i=>P[i].name).join(' · '))+'</small></strong>'+icon('chevron-right',16),'','chapter-row')).join('')
 }
 function whole(){
  const q=shelf.get(last);if(!q)return;
  prepare();
  const back=b('sbTurn:0','Contents','chevron-left','choice');
  stage.innerHTML='<div class="page sb-page"><div class="sb-reader"><div class="sb-line sb-tools">'+back+
    '<div>'+b('sbSize','Aa','','round','Change reading size')+b('sbPrint','','printer','round','Print or save this book')+'</div></div>'+
    '<article class="sb-leaf sb-whole"><h1>'+esc(q.title)+'</h1><p>'+esc(q.sub)+'</p>'+cast(q)+introduction(q)+panelMap(q,0)+q.pages.map((_,j)=>'<section class="sb-whole-chapter"><div class="sb-line">'+b('sbTurn:'+(j+1),'Chapter '+(j+1),'book-open','choice')+
     '<div>'+bookmarks.button('s'+token(q,j+1),true)+b('sbShare:'+token(q,j+1),'','share-2','round','Share this chapter')+'</div></div>'+page(q,j+1)+'</section>').join('')+
    '</article><nav class="sb-line sb-foot">'+back+(origin?.list?b('sbBack','Reading list','library','pill solid'):b('sbBrowse','All books','library','pill solid'))+'</nav>'+reading.complete(q)+continueReading(q)+'</div></div>';
  $('.sb-page').style.setProperty('--sb-scale',scale);
  mountMap(q);
  reading.observe(q,$('.sb-page'))
 }
 function open(t,source=''){
  const hit=parse(t);if(!hit)return;
  const frame=$('.sb-shelf')?.parentElement;if(frame)top=frame.scrollTop;
  const {q,k}=hit;
  last=q.ref;num=k;origin=source;reading.visit(q,k);
  prepare();
  const key=token(q,num);
  const picker='<select id="sb-jump" aria-label="Book contents"><option value="0">Contents</option>'+parts(q).map(({c},i)=>'<option value="'+(i+1)+'">'+(i+1)+' · '+esc(c.title)+'</option>').join('')+'</select>';
  const header='<div class="sb-line sb-tools">'+b('sbBack',fromWhere(),'chevron-left','choice')+'<div>'+bookmarks.button('s'+key,true)+b('sbShare:'+key,'','share-2','round','Share this page')+b('sbPrint','','printer','round','Print or save this book')+'</div></div>';
  const btn=(n,label,ico)=>b('sbTurn:'+n,label,ico,'pill');
  const foot=num?'<nav class="sb-line sb-foot">'+btn(num-1,num===1?'Contents':'Previous','chevron-left')+(num<q.pages.length?btn(num+1,'Next','chevron-right'):origin?.list?b('sbBack','Reading list','library','pill solid'):b('sbBrowse','All books','library','pill solid'))+'</nav>':'';
  stage.innerHTML='<div class="page sb-page"><div class="sb-reader">'+header+'<div class="sb-jump">'+picker+b('sbSize','Aa','','round','Change reading size')+'</div><article class="sb-leaf">'+(num?page(q,num,false,true):contents(q))+'</article>'+foot+(num===q.pages.length?reading.complete(q)+continueReading(q):'')+'</div></div>';
  $('#sb-jump').value=String(num);$('#sb-jump').onchange=e=>turn(e.target.value);
  const area=$('.sb-page');area.tabIndex=-1;area.focus({preventScroll:true});
  area.style.setProperty('--sb-scale',scale);
  mountMap(q);
  area.onkeydown=e=>{
   if(pop.open||!panel.hidden||e.metaKey||e.ctrlKey||e.altKey||e.target.closest('input,select,textarea,button,a'))return;
   let delta=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
   if(delta){e.preventDefault();turn(num+delta)}
  }
 }
 function turn(n){
  const q=shelf.get(last);
  if(q&&Number.isInteger(+n)&&+n>=0&&+n<=q.pages.length)open(token(q,+n),origin)
 }
 async function print(){
  const q=shelf.get(last);if(!q)return;
  await requestDetail(mapList(q));
  const dest=$('#printing');
  dest.innerHTML='<section class="sb-print"><article><div class="kicker">The Ancestors · '+esc(q.topic)+'</div><h1>'+esc(q.title)+'</h1><p>'+esc(q.sub)+'</p>'+cast(q,true)+introduction(q,true)+'<ol>'+parts(q).map(({c})=>'<li>'+esc(c.title)+'</li>').join('')+'</ol></article>'+(hasMap(q)?'<article>'+panelMap(q,0,true)+'</article>':'')+q.pages.map((_,j)=>'<article>'+page(q,j+1,true)+'</article>').join('')+'</section>';
  try{await output()}catch{notify('Could not prepare this book for printing.')}
 }
 function volumeList(id){
  return (byPerson.get(id)||[]).filter(q=>!q.wholeFamily).map(q=>({q,ids:members(q)}))
 }
 function bothPages(q,first,second){
  return parts(q).flatMap(({c},index)=>{
   const ids=pageMembers(c);
   return ids.includes(first)&&ids.includes(second)?[{title:c.title,key:token(q,index+1)}]:[]
  })
 }
 return {lists,townBooks,mapList,atSource,reprints,volumeList,bothPages,metrics,banner:reading.banner,resetGuest:reading.resetGuest,tile,reset,parse,open,mark,fromProfile,index,news,recent,arrivals,actions:{...reading.actions,...lists.actions,sbTown:seeTown,sbSource:openSource,sbNew:()=>{reset();newOnly=true;browse()},sbEdition:t=>{reset();if(+t&&data.some(q=>release(q)===+t)){editionTime=+t;newOnly=true}browse()},sbBooks:related,sbWhole:whole,sbBrowse:()=>{reset();browse()},sbOpen:openFrom,sbTurn:turn,sbBack:historyBack,sbReset:()=>{reset();browse()},sbShare:key=>library.share('s-'+key),sbPrint:print,sbSize:()=>{scale=scale===1?1.15:scale<1.2?1.3:1;$('.sb-page')?.style.setProperty('--sb-scale',scale)}}}
})();

// Every booklet uses the same rules, regardless of who opened the archive.
// The person named on the cover is independent of the reader's viewpoint.
const branchBooks=(()=>{
 let anchor='',kind='near',page=0,origin='',leaves=[],choices=[],selected='',waiting=false;
 const format=n=>String(n).padStart(2,'0');
 function selection(id,kind){
  const p=P[id];
  if(!p)return [];
  let rows=[{id,part:'Opening page',role:'',maybe:p.uncertain,via:''}];
  const seen=new Set([id]);
  if(kind==='near'){
   const close=nearFamily(p);
   for(const [part,ids]of groupsFor(p,true).concat([['Other relatives',[...close.keys()]]])){
    for(const other of ids){
     if(!P[other]||seen.has(other))continue;
     seen.add(other);
     const link=close.get(other);
     const maybe=p.uncertain||P[other].uncertain||possibleStep(id,other)||(!link||link.degree>1)&&possibleRoute(id,other);
     rows.push({id:other,part,role:link?.rel||familyRole(id,other),maybe})
    }
   }
  }else{
   const step=kind==='down'?'children':'parents',one=kind==='a'||kind==='b';
   let layer=[rows[0]],distance=0;
   while(layer.length){
    const group=[];
    distance++;
    for(const before of layer){
     const parent=P[before.id];
     const ids=distance===1&&one?[parent.parents[kind==='a'?0:1]]:parent[step];
     for(const key of ids){
      if(!P[key]||seen.has(key))continue;
      seen.add(key);
      const part=distance===1?(step==='parents'?'Parents':'Children'):distance===2?(step==='parents'?'Grandparents':'Grandchildren'):distance+' generations '+(step==='parents'?'back':'down');
      const maybe=before.maybe||P[key].uncertain||possibleStep(parent.id,key);
      group.push({id:key,part,maybe,distance,via:parent.id,role:familyRole(id,key)})
     }
    }
    layer=group;rows.push(...group)
   }
  }
  return rows
 }
 function modes(id){
  const p=P[id];
  return [['near','Close family'],...(p.parents.some(Boolean)?[['up','All ancestors']]:[]),
   ...(p.parents.filter(Boolean).length===2?p.parents.map((i,n)=>[n?'b':'a',P[i].name+'’s line']):[]),
   ...(p.children.length?[['down','All descendants']]:[])]
 }
 function parse(token){
  const m=/^([0-9a-f]{18})\.(near|up|a|b|down)(?:\.([0-9a-f]{18}))?$/.exec(token);
  if(!m)return;
  const who=people.find(p=>p.ref===m[1]),to=m[3]?people.find(p=>p.ref===m[3]):null;
  if(who&&modes(who.id).some(([k])=>k===m[2]))return [who.id,m[2],to?.id||'']
 }
 function shared(token){
  const ready=parse(token);if(!ready)return;
  open(ready[0],ready[1],ready[2])
 }
 function tokenKey(){
  const subject=P[anchor],p=P[leaves[page]?.id];
  if(!subject?.ref||!p?.ref)return;
  return subject.ref+'.'+kind+'.'+p.ref
 }
 function saved(token){
  const ready=parse(token);if(!ready)return;
  const [id,kind,who]=ready,p=P[who||id];
  return {label:'Books',title:p.name,inline:avatar(p),hint:'The family of '+P[id].name+' · '+modes(id).find(([k])=>k===kind)[1],open:()=>open(id,kind,who,'saved')}
 }
 function tile(){
  const title=me?'The family of '+esc(P[me].name):'A book for any branch';
  const names=me?[me,...P[me].parents.filter(Boolean)]:[];
  const heads=names.map(i=>avatar(P[i])).join('');
  return '<div class="branch-tile">'+
   '<div class="branch-tile-art" aria-hidden="true">'+(heads||icon('git-fork',32))+'</div>'+
   '<div><small class="kicker">Branch books</small><h2>'+title+'</h2><p>Read or print a collection of family portraits, stories and records. Follow either parent’s line or explore later generations.</p></div>'+
   '<div class="branch-tile-buttons">'+(me?b('branchStart:'+me,'Read the book','book-open','pill solid'):'')+
   b('branchPick',me?'Another name':'Choose a name','search',me?'choice':'pill solid')+'</div></div>'
 }
 function pick(){
  modal('Choose a name','<p class="sub summary">Each book begins with one person. You can change the branch as you read.</p>'+field('branch-person','Find a person')+'<div id="branch-names"></div>');
  const input=$('#branch-person'),target=$('#branch-names');
  const update=()=>{
   const best=unique([me,root]).filter(id=>P[id]);
   const matches=matching(input.value);
   const options=input.value.trim()?matches:unique([...best,...matches.map(p=>p.id)]).map(id=>P[id]);
   target.innerHTML=options.map(p=>row(p.id,nameDetails(p,ends([life(p),p.place])),'branchStart')).join('')||'<p class="sub">No matches. Try a different spelling or a birth surname.</p>'
  };
  input.oninput=update;input.onkeydown=event=>pickFromResults(input,target,event);update();input.focus()
 }
 function open(id,filter='near',start='',reason=''){
  if(!P[id])return;
  if(reason!=='turn')origin=reason;
  hide();clearInterval(timer);timer=null;zoomApi=null;tab='book';tip.hidden=true;chrome();
  if(anchor!==id||kind!==filter||!leaves.length){
   anchor=id;choices=modes(id);kind=choices.some(([k])=>k===filter)?filter:'near';
   leaves=selection(anchor,kind)
  }
  page=Math.max(0,leaves.findIndex(v=>v.id===start));
  paint()
 }
 function change(j){
  const where=Number(j);
  if(!Number.isInteger(where)||!leaves[where])return;
  page=where;paint()
 }
 function exit(){
  if(origin==='tree'){familyView.open(anchor,false);return}
  if(origin==='saved'){bookmarks.home();return}
  actions.tab('book')
 }
 function toBranch(id){
  if(!P[id])return;
  familyView.open(id,false)
 }
 function roles(entry){
  const status=entry.maybe?(entry.id===anchor?'Possible match':'Possible '+entry.role.toLowerCase()):entry.role;
  if(entry.id===anchor)return status||'';
  return (status?status[0].toUpperCase()+status.slice(1)+' of ':'Family of ')+P[anchor].name
 }
 function extract(s,limit=540){
  const text=String(s||'').trim().split(/\n+/)[0].replace(/\s+/g,' ');
  if(text.length<=limit)return text;
  const cut=text.slice(0,limit),ends=[...cut.matchAll(/[.!?][”'’"]?(?=\s)/g)];
  const good=ends.filter(r=>r.index>120).at(-1);
  if(good)return cut.slice(0,good.index+good[0].length);
  return cut.slice(0,cut.lastIndexOf(' ')).replace(/[,;:–-]$/,'')+'…'
 }
 const record=k=>art[recordByKey.get(k)];
 function illustration(id){
  const photosHere=(recordIndex.get(id)||[]).filter(a=>isPhoto(a)&&isPictured(a,id)&&!a.inquiry&&!a.uncertain&&!unsurePosition(a,id));
  return photosHere.find(a=>photos[id]?.img===a.img)||photosHere[0]
 }
 function markPicture(a,id,onPaper=false){
  const title=P[id].name,frame=portraitCrop(a,id,1.54);
  const src=portraitWindow({img:a.img,frame},'class="branch-portrait"');
  const long='Find '+title+' in '+a.title;
  return onPaper?src:b('focusPhoto:'+recordByKey.get(a.key)+'~'+id,src,'','branch-image',long)
 }
 function opening(p,onPaper){
  const a=illustration(p.id);
  const body=a?markPicture(a,p.id,onPaper):'<span class="branch-monogram" aria-hidden="true">'+esc(initial(p))+'</span>';
  const at=ends([dates(p),p.place,p.hometown]),date=a?.date||'';
  return '<div class="branch-heading"><div class="branch-mat">'+body+'</div><div>'+
   '<span class="branch-relationship">'+esc(roles(leaves.find(t=>t.id===p.id))||'The family of')+'</span><h1>'+esc(p.name)+'</h1>'+
   (at?'<p>'+esc(at)+'</p>':'')+(date?'<small>Photo · '+esc(date)+'</small>':'')+'</div></div>'
 }
 function relatives(p,paper){
  const out=[];
  const items=[['Parents',p.parents.filter(Boolean)],['Children',p.children],['Siblings',p.sibs],['Partners',p.partners]];
  for(const [group,ids] of items){
   if(!ids.length)continue;
   const names=ids.map(id=>{
    const maybe=P[id].uncertain||possibleStep(p.id,id);
    const name=esc(P[id].name)+(maybe?' <small>(possible)</small>':'');
    if(paper)return name;
    const ix=leaves.findIndex(row=>row.id===id);
    return b(ix>=0?'branchTurn:'+ix:'person:'+id,name,'','branch-ref')
   });
   out.push('<div><dt>'+group+'</dt><dd>'+names.join(' <span>·</span> ')+'</dd></div>')
  }
  return out.length?'<dl class="branch-house">'+out.join('')+'</dl>':''
 }
 function pull(p){
  const options=p.chapters||[];
  const story=options.find(c=>c.key&&record(c.key))||options[0];
  const picture=illustration(p.id);
  const doc=record(story?.key);
  return {picture,doc,story}
 }
 function guide(p,story,print=false){
  const timeline=chronology(p);
  const years=timeline.map((v,n)=>({...v,n})).filter(v=>v.y&&!v.game&&!v.echo&&!v.who&&
   !['Games','Records','Family'].includes(v.kind)&&!['Life event','Record'].includes(v.title)&&v.title.length<=86&&v.when.length<=34&&(!v.art||v.art!==story?.key));
  const samples=unique(years.length<5?years:[years[0],years[Math.floor(years.length/3)],years[Math.floor(2*years.length/3)],years.at(-1)]);
  const extra=(p.chapters||[]).filter(c=>c!==story);
  const button=(op,n,label)=>print?'<span>'+label+'</span>':b('branchPass:'+op+'~'+n,label+icon('chevron-right',13),'','branch-passage');
  if(samples.length){
   const parts=samples.map(v=>button('event',v.n,'<time>'+esc(v.when)+'</time><strong>'+esc(v.title)+'</strong>'));
   return '<div class="branch-guide"><div class="kicker">Selected dates</div>'+parts.join('')+'</div>'
  }
  if(!extra.length)return '';
  if(print&&(extra.length>4||extra.some(c=>c.title.length>75)))return '';
  return '<div class="branch-guide"><div class="kicker">'+(p.familyChapters?'Other family stories':'Further reading')+'</div>'+extra.map((item,n)=>button('story',p.chapters.indexOf(item),'<strong>'+esc(item.title)+'</strong>')).join('')+'</div>'
 }
 function passage(value){
  const [kind,n]=value.split('~');
  profile(selected);
  const dest=kind==='story'?panel.querySelector('#chapter-'+n):panel.querySelectorAll('#profile-years .life-row,#profile-years .game-row')[+n];
  if(dest){
   dest.tabIndex=-1;dest.classList.add('found-passage');
   const position=()=>{
    if(!panel.contains(dest))return;
    const top=panel.querySelector('.bar').offsetHeight+(panel.querySelector('.quick-links')?.offsetHeight||0)+15;
    panel.scrollTop+=dest.getBoundingClientRect().top-panel.getBoundingClientRect().top-top
   };
   dest.focus({preventScroll:true});position();requestAnimationFrame(position)
  }
 }
 function citation(person,doc,print=false){
  const link=doc&&recordByKey.get(doc.key),title=doc?ends([doc.title,doc.date,doc.credit]):person.sources?.[0]?.[0];
  if(!title)return '';
  if(print)return '<p class="branch-source">'+esc(extract(title,205))+'</p>';
  return doc?b('artifact:'+link,esc(extract(title,160)),'archive','branch-source'):'<p class="branch-source">'+esc(extract(title,160))+'</p>'
 }
 function leaf(row,n){
  const p=P[row.id],{doc,picture,story}=pull(p);
  const intro=extract(p.bio,600);
  const via=row.via?'<div class="branch-via">'+icon('git-fork',16)+'<span>Through '+b('branchTurn:'+leaves.findIndex(v=>v.id===row.via),esc(P[row.via].name),'','branch-ref')+'</span></div>':'';
  const image=doc&&doc!==picture?b('artifact:'+recordByKey.get(doc.key),'<img width="'+doc.w+'" height="'+doc.h+'" data-asset="'+esc(doc.img)+'" alt="'+esc(doc.title)+'">','','branch-clipping','Open '+doc.title):'';
  const scene=story?'<section class="branch-scene">'+image+'<div><div class="kicker">'+(p.familyChapters?'Family history':'From the archive')+'</div><h2>'+esc(story.title)+'</h2><p>'+esc(story.text)+'</p>'+citation(p,doc)+'</div></section>':'';
  const link=p.ref?b('share:'+row.id,'','share-2','round','Share profile'):'';
  const portrait=picture?'<div class="branch-credit">'+citation(p,picture)+'</div>':'';
  const headline=leaves.length===1?'Family record':'Page '+(n+1)+' of '+leaves.length;
  return '<article class="branch-sheet">'+
   '<div class="branch-strip"><strong>'+esc(row.part)+'</strong><span>'+headline+'</span></div>'+
   opening(p,false)+via+'<p class="branch-lead">'+esc(intro)+'</p>'+
   '<div class="branch-options">'+b('person:'+row.id,'Full profile','book-open','pill solid')+
   b('branchTree:'+row.id,'Tree','network','pill')+bookmarks.profile(p)+link+'</div>'+
   storyShelf.recent(row.id)+(scene||(!picture?citation(p,null):''))+guide(p,story)+relatives(p,false)+portrait+'</article>'
 }
 function paint(){
  selected=leaves[page].id;
  const token=tokenKey();
  const person=P[anchor];
  const fromName=origin==='tree'?'Family':origin==='saved'?'Saved':'Library';
  const buttons=(token?bookmarks.button('k'+token,true)+b('branchShare','','share-2','round','Share this branch page'):'')+
   b('branchPrint','<span>Print</span>','printer','pill branch-print','Print a branch book');
  const controls='<nav aria-label="Branch book" class="branch-top">'+b('branchExit',fromName,'chevron-left','choice')+
   b('branchPick','Change name','search','choice')+'<div class="branch-tools">'+buttons+'</div></nav>';
  const options=choices.map(([id,name])=>'<option value="'+id+'"'+(id===kind?' selected':'')+'>'+esc(name)+'</option>').join('');
  const details=leaves.map((r,i)=>'<option value="'+i+'"'+(i===page?' selected':'')+'>'+format(i+1)+' · '+esc(P[r.id].name)+'</option>').join('');
  const switcher='<div class="branch-switch"><div class="branch-labels"><small>Branch book</small><span>'+esc(person.name)+'</span></div>'+
   '<label><span>Family line</span><select id="branch-filter" aria-label="Choose a family line">'+options+'</select></label>'+
   '<label><span>Contents</span><select id="branch-jump" aria-label="Choose a portrait">'+details+'</select></label></div>';
  const turn=(index,prev)=>{
   const type=prev?'Previous':'Next';
   const entry=leaves[index];
   if(!entry)return '<span></span>';
   return b('branchTurn:'+index,'<span><small>'+type+'</small><strong>'+esc(P[entry.id].name)+'</strong></span>',prev?'chevron-left':'chevron-right','branch-turn')
  };
  stage.innerHTML='<div class="page branch-volume" tabindex="-1"><main class="branch-inner">'+controls+switcher+
    leaf(leaves[page],page)+'<nav aria-label="Turn the page" class="branch-turns">'+turn(page-1,true)+turn(page+1,false)+'</nav></main></div>';
  const area=$('.branch-volume');
  $('#branch-filter').onchange=evt=>open(anchor,evt.target.value,'','turn');
  $('#branch-jump').onchange=evt=>change(evt.target.value);
  area.onkeydown=evt=>{
   if(pop.open||!panel.hidden||evt.altKey||evt.ctrlKey||evt.metaKey||evt.target.closest('select,input,textarea'))return;
   if(evt.key==='ArrowRight'){evt.preventDefault();change(page+1)}
   if(evt.key==='ArrowLeft'){evt.preventDefault();change(page-1)}
  };
  area.focus({preventScroll:true})
 }
 function printChoice(){
  modal('Print a branch book','<p class="sub summary">Print one portrait or the entire collection. In the print dialog, choose a printer or Save as PDF. Keep copies with the family.</p><div class="branch-print-list">'+
   b('branchPaper:page','One page · '+esc(P[selected].name),'file-text','pill')+
   b('branchPaper:all',esc(P[anchor].name)+' · '+leaves.length+' '+(leaves.length===1?'page':'pages'),'book-open','pill solid')+'</div>')
 }
 function paper(row,i){
  const p=P[row.id],{picture,story,doc}=pull(p);
  const known=[['Parents',p.parents.filter(Boolean)],['Children',p.children],['Siblings',p.sibs]].filter(r=>r[1].length);
  const summary=extract(p.bio,475);
  const names=known.map(([group,ids])=>'<p><b>'+group+'</b> '+ids.map(id=>esc(P[id].name)+(P[id].uncertain||possibleStep(p.id,id)?' (possible)':'')).join(' · ')+'</p>');
  const family=names.length&&names.join('').length<=430?'<div class="branch-print-kin">'+names.join('')+'</div>':'';
  const illustration=doc&&doc!==picture?'<figure class="branch-facsimile"><img data-asset="'+esc(doc.img)+'" width="'+doc.w+'" height="'+doc.h+'" alt=""><figcaption>'+esc(extract(doc.title,115))+'</figcaption></figure>':'';
  const scene=story?'<section class="branch-print-story">'+illustration+'<div><div class="branch-section-title">'+(p.familyChapters?'Family history':'From the archive')+'</div><h2>'+esc(story.title)+'</h2><p>'+esc(extract(story.text,414))+'</p></div></section>':'';
  const link=p.ref?'<a href="'+esc(location.origin+'/#p-'+p.ref)+'">Open the full profile</a>':'';
  return '<article class="branch-paper"><div class="branch-strip"><strong>The family of '+esc(P[anchor].name)+'</strong><span>'+format(i+1)+' / '+leaves.length+'</span></div>'+
   opening(p,true)+'<p class="branch-lead">'+esc(summary)+'</p>'+scene+guide(p,story,true)+family+
   '<div class="branch-bottom">'+citation(p,doc||picture,true)+
   '<div class="branch-strip"><strong>The Ancestors</strong>'+link+'</div></div></article>'
 }
 async function print(kind){
  if(waiting)return;
  waiting=true;
  try{
   pop.close();
   const target=$('#printing');
   target.innerHTML='<div class="branch-papers">'+(kind==='page'?paper(leaves[page],page):leaves.map(paper).join(''))+'</div>';
   await output()
  }catch{notify('Unable to prepare these pages. Please try again.')}
  finally{waiting=false}
 }
 return {open,tile,selection,shared,saved,parse,actions:{
  branchStart:id=>open(id),branchFromTree:id=>open(id,'near','','tree'),
  branchTree:toBranch,branchPass:passage,branchExit:exit,branchTurn:change,branchPick:pick,
  branchShare:()=>{const key=tokenKey();if(key)library.share('k-'+key)},branchPrint:printChoice,branchPaper:print
 }}
})();


// A shared index for guests and family members. Opening a chart changes
// its center independently of the current reader.
const treeIndex=(()=>{
 let query='',selection=-1,letter='',scroll=0,returnAt=0,mini='',savedFilter='';
 const groups=DATA.surnames||[],featured=groups.filter(g=>g[2]),total=groups.filter(g=>g[0]).length;
 const reading=()=>tab==='tree'&&layout==='index';
 const number=n=>n.toLocaleString('en-US');
 const count=n=>number(n)+(n===1?' person':' people');
 const initialLetter=name=>cleanWords(name)[0]?.toUpperCase()||'#';
 const title=g=>g[0]||'Given names only';
 function reset(){query='';selection=-1;letter='';scroll=returnAt=0;savedFilter=''}
 function open(){
  if(reading())reset();
  hide();tab='tree';layout='index';choosing=false;render()
 }
 function graph(){
  if(mini)return mini;
  const source=Object.entries(DATA.graph.nodes),xs=source.map(([,z])=>z[0]),ys=source.map(([,z])=>z[1]);
  const x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
  const point=([x,y])=>[Math.round(1100*(y-y0)/h)+7,Math.round(211*(x-x0)/w)+7];
  const strokes=new Map();
  for(const [id,c]of source){
   const ink=color(P[id]),[x,y]=point(c);
   if(!strokes.has(ink))strokes.set(ink,'');
   strokes.set(ink,strokes.get(ink)+'M'+x+' '+y+'v4')
  }
  const fg=[...strokes].map(([ink,d])=>'<path stroke="'+ink+'" d="'+d+'"/>').join('');
  let lines='';
  for(const [a,b]of DATA.graph.unions)for(const id of a)for(const child of b){
   const [x,y]=point(DATA.graph.nodes[id]),[u,v]=point(DATA.graph.nodes[child]),m=(v+y)>>1;
   lines+='M'+x+' '+y+'V'+m+'H'+u+'V'+v
  }
  mini='<svg class="index-map" viewBox="0 0 1114 230" aria-hidden="true" fill="none"><path stroke="currentColor" stroke-width="1.8" opacity=".4" d="'+lines+'"/><g stroke-width="3.4" stroke-linecap="round">'+fg+'</g></svg>';
  return mini
 }
 function tile(g){
  const [name,ids]=g;
  const portraits=ids.filter(id=>(!g[2]||DATA.prominent.includes(id))&&portraitFor(id)&&!P[id].uncertain).slice(0,3);
  const faces=portraits.length?portraits.map(i=>avatar(P[i],'index-medal')).join(''):'<span class="index-seal" aria-hidden="true">'+esc(name[0])+'</span>';
  return b('familyName:'+groups.indexOf(g),'<span class="index-photos" aria-hidden="true">'+faces+'</span><span class="index-caption"><strong>'+esc(name)+'</strong><small>'+count(ids.length)+'</small></span>'+icon('chevron-right',16),'','name-plate','Browse '+name)
 }
 function roster(ids){
  return '<div class="index-persons">'+ids.map(id=>{
   const p=P[id],days=life(p),hint=nameDetails(p,ends([days,p.place]));
   const relation=me?(id===me?'Your viewpoint':kin(me,id)):'';
   const sub=ends([relation,hint]);
   return '<div class="index-person">'+
    b('familyCenter:'+id,avatar(p)+'<span><strong>'+label(p)+'</strong>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</span>','','index-to-tree','View family of '+p.name)+
    b('person:'+id,'','book-open','round','Read profile of '+p.name)+'</div>'
  }).join('')+'</div>'
 }
 function header(){
  const g=groups[selection];
  let heading=g?esc(title(g)):'Family trees';
  const sub=g?count(g[1].length):number(people.length)+' people · '+number(total)+' surnames';
  const info=g?(g[0]?'Birth names and alternate spellings are included. A shared surname can appear in different families.':'These people are recorded by a given name or initials.'):null;
  const tree=b('layout:everyone',graph()+'<span>'+icon('network',17)+'Open the full tree '+icon('arrow-right',17)+'</span>','','index-wide');
  return '<div class="index-heading'+(g?' index-standing':'')+'"><div>'+
   (g?b('indexBack','All surnames','chevron-left','choice index-back'):'<div class="kicker">'+sub+'</div>')+
   '<h1>'+heading+'</h1>'+(g?'<div class="sub">'+sub+'. '+info+'</div>':'')+
   field('tree-filter',g?'Search these names':'Search by name or place')+'</div>'+
   (g?'':tree)+'</div>'
 }
 function titleBar(s,sub=''){
  return '<div class="index-intro"><h2>'+esc(s)+'</h2><span>'+esc(sub)+'</span></div>'
 }
 const help=()=>'<p class="index-guide">'+icon('network',16)+'<span>Choose a name to open a tree.</span>'+icon('book-open',16)+'<span>Read a profile.</span></p>';
 function browse(){
  const alphabet=unique(groups.map(g=>initialLetter(g[0]))).sort((a,b)=>a==='#'?1:b==='#'?-1:a.localeCompare(b));
  const filters=['',...alphabet].map(i=>b('indexLetter:'+(i||'*'),esc(i||'All'),'','index-letter',i==='#'?'Given names only':i?'Names beginning with '+i:'All surnames').replace('<button ','<button aria-pressed="'+(letter===i)+'" ')).join('');
  const names=groups.map((g,n)=>letter&&letter!==initialLetter(g[0])?'':b('familyName:'+n,'<span>'+esc(title(g))+'</span><small>'+number(g[1].length)+'</small>','','index-link')).join('');
  const all=titleBar('All surnames',number(total))+'<div class="index-letters" role="group" aria-label="Filter by first letter">'+filters+'</div><div class="index-columns">'+names+'</div>';
  return '<div class="index-recent">'+titleBar('Browse by surname')+b('indexJump','A to Z'+icon('chevron-down',14),'','choice')+'</div><div class="index-grid">'+featured.map(tile).join('')+'</div>'+
   '<div class="index-abc" tabindex="-1">'+all+'</div>'
 }
 function update(){
  const output=$('#tree-output'),g=groups[selection];
  if(!output)return;
  const filter=query.trim(),terms=cleanWords(filter);
  const names=g?new Set(g[1]):null;
  let result;
  if(!filter&&!g)result=browse();
  else{
   const exact=g?-1:groups.findIndex(t=>t[0]&&cleanWords(t[0])===terms);
   const matches=filter?matching(filter).filter(p=>!names||names.has(p.id)).map(p=>p.id):g[1];
   const ids=exact>=0?unique([...groups[exact][1],...matches]):matches;
   result=(exact>=0?'<div class="index-match">'+tile(groups[exact])+'</div>':'')+
    (ids.length?(filter?titleBar('Search results',count(ids.length)):'')+help()+roster(ids):
    '<div class="index-missing"><h2>No matching names</h2><p>Try a shorter name or another spelling.</p>'+b('indexClear','Clear search','x','pill')+'</div>')
  }
  output.innerHTML=result;
  notebook.showImages(output)
 }
 function paint(){
  stage.innerHTML=familyView.controls()+'<div id="scene" class="page family-page index-page" tabindex="-1"><div class="index-wrap">'+header()+'<div id="tree-output"></div></div></div>';
  const pane=$('.index-page'),input=$('#tree-filter');
  input.value=query;update();pane.scrollTop=scroll;
  pane.onscroll=()=>{if(pane.isConnected)scroll=pane.scrollTop};
  input.oninput=()=>{query=input.value;scroll=pane.scrollTop=0;update()};
  input.onkeydown=event=>{
   if(event.isComposing)return;
   const outgoing=$('#tree-output .name-plate')||$('#tree-output .index-to-tree');
   if(event.key==='Escape'&&input.value){event.preventDefault();input.value='';input.oninput();return}
   if(!outgoing||!['ArrowDown','Enter'].includes(event.key))return;
   event.preventDefault();
   if(event.key==='ArrowDown'||!query.trim()||!outgoing.classList.contains('name-plate')&&document.querySelectorAll('.index-to-tree').length>1)outgoing.focus();
   else outgoing.click()
  }
 }
 function familyName(n){
  if(!groups[+n])return;
  returnAt=$('.index-page')?.scrollTop||0;savedFilter=query;
  selection=+n;query='';scroll=0;paint();
  $('.index-back')?.focus({preventScroll:true})
 }
 function indexBack(){
  const n=selection;selection=-1;query=savedFilter;scroll=returnAt;paint();
  const choices=[...stage.querySelectorAll('[data-act="familyName:'+n+'"]')];
  const target=choices.find(t=>t.getBoundingClientRect().top>0&&t.getBoundingClientRect().top<innerHeight-80)||choices[0]||$('#tree-filter');
  target?.focus({preventScroll:true})
 }
 function indexJump(){
  const goal=$('.index-abc');if(!goal)return;
  const pane=$('.index-page');pane.scrollTop+=goal.getBoundingClientRect().top-pane.getBoundingClientRect().top-16;
  goal.focus({preventScroll:true})
 }
 function indexLetter(l){
  letter=l==='*'?'':l;update();indexJump();
  $('[data-act="indexLetter:'+l+'"]')?.focus({preventScroll:true})
 }
 function indexClear(){const input=$('#tree-filter');input.value='';input.oninput();input.focus()}
 return {reading,paint,open,reset,actions:{familyName,indexBack,indexLetter,indexClear,indexJump}}
})();

// Compare the original scans without losing an album, a reading or a scroll position.
// Shared URLs contain archive references and numbered callouts, never a file URL.
const recordPair=(()=>{
 let dialog=null,rows=null;
 const available=a=>a?.img&&/^[a-f0-9]{18}$/.test(a.ref||'');
 const byRef=new Map(art.map((a,i)=>[a.ref,i]).filter(([ref,i])=>available(art[i])));
 const views=a=>[...readingViews(a),...printViews(a),...Object.keys(a.faces||{}).filter(i=>P[i]&&!unsurePosition(a,i)&&!ownPosition(a,i)).flatMap(i=>subjectViews(a,i))]
    .filter(v=>Array.isArray(v.box)&&v.box.length===4&&v.box.every(Number.isFinite)&&v.box[2]>0&&v.box[3]>0);
 const desc=v=>v.label||P[v.id]?.name||'Detail';
 const name=a=>ends([a.date,a.title]);
 const match=(set,v)=>v?set.findIndex(u=>u.id===v.id||u.group?.includes(v.id)||v.group?.includes(u.id))+1:0;
 const fold=t=>String(t).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const catalog=()=>rows??=Array.from(byRef.values()).map(i=>{
  const a=art[i];
  return {i,q:fold([name(a),a.city,a.type,a.credit,a.text,...(a.ids||[]).map(x=>P[x]?.name),...(a.readings||[]).map(r=>r.label)].join(' '))}
 });
 function direct(hash){
  const m=/^#x-([a-f0-9]{18})\.(\d{1,4})~([a-f0-9]{18})\.(\d{1,4})$/.exec(hash);
  if(!m||!byRef.has(m[1])||!byRef.has(m[3])||m[1]===m[3])return false;
  return open(byRef.get(m[1]),byRef.get(m[3]),+m[2],+m[4])
 }
 const option=(v,k)=>'<option value="'+(k+1)+'">'+esc(desc(v))+'</option>';
 const controls=(fn,title,content,style='')=>'<button type="button" data-pair="'+fn+'" class="'+style+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">'+content+'</button>';
 function open(left,right,lv,rv){
  if(tagDraft||writingLabels||!available(art[left]))return false;
  if(dialog?.open)dialog.close();
  const d=dialog=document.createElement('dialog');
  d.className='record-pair';d.setAttribute('aria-labelledby','pair-title');
  const compare=Number.isInteger(right)&&available(art[right])&&left!==right;
  const origin=!compare&&pop.open?selectedView(art[left]):null;
  const states=[{id:left,index:lv??(origin?views(art[left]).findIndex(v=>v.key===origin.key)+1:0)},{id:compare?right:-1,index:rv||0}];
  d.innerHTML='<header><h2 id="pair-title">Compare records</h2><div data-pair-tools>'+controls('share','Copy comparison link',icon('share-2',16)+'<span>Copy link</span>')+'</div>'+controls('exit','Close comparison',icon('x',19))+'</header><div class="pair-live" role="status" aria-live="polite"></div><div class="pair-grid"><section></section><section></section></div><section class="pair-pick" hidden></section>';
  document.body.append(d);d.showModal();
  const grid=d.querySelector('.pair-grid'),panes=[...grid.children],picker=d.querySelector('.pair-pick'),tools=d.querySelector('[data-pair-tools]'),notice=d.querySelector('.pair-live');
  let noteTimer,oldFocus;
  const observe=new ResizeObserver(()=>{if(d.open)states.forEach(s=>s.draw?.(false))});
  d.addEventListener('close',()=>{observe.disconnect();clearTimeout(noteTimer);d.remove();if(dialog===d)dialog=null},{once:true});
  function message(t){
   notice.textContent=t;clearTimeout(noteTimer);
   noteTimer=setTimeout(()=>{notice.textContent=''},3100)
  }
  function build(slot){
   const state=states[slot],pane=panes[slot],a=art[state.id];
   if(!a)return;
   const list=views(a);if(!list[state.index-1])state.index=0;
   const side=slot?'Second':'First';
   pane.setAttribute('aria-label',side+' record');
   pane.innerHTML='<div class="pair-heading"><div><small>'+esc(ends([a.date,a.type])||side+' record')+'</small><h3 title="'+esc(a.title)+'">'+esc(a.title)+'</h3></div>'+
    controls('pick','Change '+side.toLowerCase()+' record','Change')+'</div>'+
    '<div class="pair-window" tabindex="0" role="region" aria-label="Zoomed view of '+esc(a.title)+'"><div class="pair-surface"><img alt="'+esc(a.title)+'" draggable="false" data-asset="'+esc(a.img)+'"><span class="pair-mark" hidden></span></div></div>'+
    '<div class="pair-toolbar">'+(list.length?'<select aria-label="Find on '+side.toLowerCase()+' record"><option value="0">Whole image</option>'+list.map(option).join('')+'</select>':'<span class="pair-tip">Drag to move</span>')+
    controls('minus','Zoom out','−')+controls('plus','Zoom in','+')+controls('reset','Fit selection','Fit')+controls('read','Open full record',icon('arrow-up-right',17))+'</div>';
   const sel=pane.querySelector('select'),area=pane.querySelector('.pair-window'),surface=pane.querySelector('.pair-surface'),img=pane.querySelector('img'),mark=pane.querySelector('.pair-mark');
   let x=.5,y=.5,z=1,cw=0,ch=0,iw=0,ih=0,ox=0,oy=0,fitted=false;
   function center(){
    if(!cw||!iw)return;
    if(iw>cw)x=(area.scrollLeft+cw/2-ox)/iw;
    if(ih>ch)y=(area.scrollTop+ch/2-oy)/ih
   }
   const draw=state.draw=(fit=false)=>{
    if(!d.open||!area.clientWidth||!area.clientHeight)return;
    const w=img.naturalWidth||a.w||1024,h=img.naturalHeight||a.h||768;
    cw=area.clientWidth;ch=area.clientHeight;
    const base=Math.min(cw/w,ch/h),v=list[state.index-1];
    if(fit||!fitted){
     fitted=true;
     if(v){
      const [l,t,p,q]=v.box;
      x=l+p/2;y=t+q/2;z=Math.min(cw/(w*p*1.22),ch/(h*q*1.48))/base
     }else{x=.5;y=.5;z=1}
    }
    z=Math.max(1,Math.min(z,Math.max(12,Math.min(42,3/base))));
    iw=Math.min(32700,base*z*w);ih=Math.min(32700,base*z*h);
    const mw=Math.max(cw,iw),mh=Math.max(ch,ih);
    ox=(mw-iw)/2;oy=(mh-ih)/2;
    Object.assign(surface.style,{width:mw+'px',height:mh+'px'});
    Object.assign(img.style,{width:iw+'px',height:ih+'px',left:ox+'px',top:oy+'px'});
    if(v){
     const [l,t,p,q]=v.box;
     Object.assign(mark.style,{left:(ox+iw*l)+'px',top:(oy+ih*t)+'px',width:iw*p+'px',height:ih*q+'px'})
    }
    mark.hidden=!v;
    area.scrollLeft=ox+iw*x-cw/2;area.scrollTop=oy+ih*y-ch/2;
    pane.querySelector('[data-pair=minus]').disabled=z<1.001
   };
   if(sel){sel.value=String(state.index);sel.onchange=()=>{state.index=+sel.value;draw(true)}}
   pane.querySelector('[data-pair=pick]').onclick=()=>pick(slot);
   pane.querySelector('[data-pair=reset]').onclick=()=>draw(true);
   const zoom=k=>{center();z*=k;draw()};
   pane.querySelector('[data-pair=plus]').onclick=()=>zoom(1.5);
   pane.querySelector('[data-pair=minus]').onclick=()=>zoom(1/1.5);
   pane.querySelector('[data-pair=read]').onclick=()=>{
    d.close();artifact(state.id);
    const v=list[state.index-1];if(v)findFace(v.key,true)
   };
   area.ondblclick=e=>{
    if(!iw)return;
    const r=img.getBoundingClientRect();x=(e.clientX-r.left)/r.width;y=(e.clientY-r.top)/r.height;
    z*=1.9;draw()
   };
   let drag;
   area.onpointerdown=e=>{
    if(e.pointerType!=='mouse'||e.button!==0)return;
    drag=[e.clientX+area.scrollLeft,e.clientY+area.scrollTop];area.setPointerCapture(e.pointerId)
   };
   area.onpointermove=e=>{if(drag){area.scrollLeft=drag[0]-e.clientX;area.scrollTop=drag[1]-e.clientY}};
   area.onpointerup=area.onpointercancel=area.onlostpointercapture=()=>{if(drag)center();drag=null};
   img.onload=()=>{draw(!fitted);pane.classList.remove('pair-loading')};
   img.onerror=()=>{pane.classList.remove('pair-loading');message('Open the full record to check its source.')};
   pane.classList.add('pair-loading');draw(true);
   // The regular loader normally starts from a thumbnail. Comparisons need the
   // same source quality as the single-record reader, including birth entries.
   if(window.preparePrint)window.preparePrint(surface).then(()=>{
    if(!img.naturalWidth&&d.open&&img.isConnected){pane.classList.remove('pair-loading');message('One image is unavailable. Try the full record.')}
   }).catch(()=>pane.classList.remove('pair-loading'))
  }
  function resume(){
   picker.hidden=true;picker.replaceChildren();grid.hidden=false;tools.hidden=false;
   for(const state of states)state.draw?.();
   if(oldFocus?.isConnected)oldFocus.focus()
  }
  function pick(slot){
   const remaining=states[1-slot],previous=states[slot];
   const a=art[remaining.id],otherIds=new Set(a.ids);
   const related=new Set(companions.related(remaining.id));
   const sorted=catalog().filter(q=>q.i!==remaining.id).map(q=>{
    const item=art[q.i];const shared=(item.ids||[]).some(k=>otherIds.has(k));
    return {...q,w:related.has(q.i)?0:(shared?1:2)}
   }).sort((a,b)=>a.w-b.w);
   oldFocus=document.activeElement;tools.hidden=true;grid.hidden=true;picker.hidden=false;
   picker.innerHTML='<div class="pair-find"><label>Compare with '+esc(a.title)+'<input type="search" placeholder="Name, place, year or title" autocomplete="off"></label>'+
    (previous.id!==-1?controls('cancel','Cancel selection','Cancel'):'')+'</div><p role="status"></p><div class="pair-options" tabindex="0" aria-label="Search results"></div>';
   const inp=picker.querySelector('input'),results=picker.querySelector('.pair-options'),status=picker.querySelector('p');
   let choices=[],end=0;
   function batch(){
    const start=end;
    for(;end<choices.length&&end<start+36;end++){
     const v=choices[end],b=art[v.i];
     if(end===0||choices[end-1].w!==v.w){
      const h=document.createElement('h3');h.textContent=['Related records','People in common','Other records'][v.w];results.append(h)
     }
     const el=document.createElement('button');el.type='button';
     el.innerHTML='<img alt="" loading="lazy" data-asset="'+esc(b.img)+'"><span>'+esc(b.title)+'<small>'+esc(ends([b.date,b.type]))+'</small></span>'+icon('chevron-right',15);
     el.onclick=()=>{
      const refView=views(a)[remaining.index-1];
      const selected=views(b);const nearest=match(selected,refView);
      previous.id=v.i;previous.index=nearest;
      if(!remaining.index){
       const first=views(a),both=first.findIndex(v=>match(selected,v)>0);
       if(both>=0){remaining.index=both+1;previous.index=match(selected,first[both]);build(1-slot)}
      }
      resume();build(slot);panes[slot].querySelector('.pair-window').focus()
     };
     results.append(el)
    }
    if(end<choices.length){
     const more=document.createElement('button');more.type='button';more.className='pair-more';more.textContent='Show more records';
     more.onclick=()=>{const last=more.previousElementSibling;more.remove();batch();last.nextElementSibling?.closest('button')?.focus()};results.append(more)
    }
   }
   const search=()=>{
    const q=fold(inp.value).split(' ').filter(Boolean);
    choices=sorted.filter(x=>q.every(s=>x.q.includes(s)));end=0;
    results.replaceChildren();results.scrollTop=0;
    status.textContent=choices.length?choices.length.toLocaleString()+(choices.length===1?' record':' records'):'No records matched. Try a surname or a year.';
    batch()
   };
   inp.oninput=search;search();inp.focus();
   const cancel=picker.querySelector('[data-pair=cancel]');if(cancel)cancel.onclick=resume
  }
  d.querySelector('[data-pair=exit]').onclick=()=>d.close();
  d.addEventListener('cancel',e=>{if(!picker.hidden&&states[1].id!==-1){e.preventDefault();resume()}});
  d.querySelector('[data-pair=share]').onclick=async()=>{
   const h='x-'+states.map(s=>art[s.id].ref+'.'+s.index).join('~'),url=location.origin+'/#'+h;
   try{await navigator.clipboard.writeText(url);message('Comparison link copied. Family access is required.')}
   catch{prompt('Copy this private comparison link.',url)}
  };
  build(0);if(compare)build(1);else pick(1);
  panes.forEach(p=>observe.observe(p));
  return true
 }
 // The published pairs are part of the private edition. Look up subjects by
 // view key, so that an optional personal label never selects another face.
 const selections=(DATA.picturePairs||[]).filter(p=>p?.sides?.length===2&&p.sides.every(([r])=>byRef.has(r)));
 const personIndex=new Map();
 selections.forEach((z,n)=>(z.people||[]).forEach(id=>{
  if(!personIndex.has(id))personIndex.set(id,[]);
  personIndex.get(id).push(n)
 }));
 const listed=(id,n)=>!id||personIndex.get(id)?.includes(n);
 function display([ref,pos]){
  const i=byRef.get(ref),a=art[i];
  const list=views(a);
  const index=typeof pos==='string'?list.findIndex(v=>v.key===pos)+1:Math.max(0,Math.min(list.length,Number(pos)||0));
  return {i,a,index,v:list[index-1]}
 }
 function launch(n){
  const item=selections[n];if(!item)return;
  const [a,b]=item.sides.map(display);
  open(a.i,b.i,a.index,b.index)
 }
 function preview(side){
  const {a,v}=display(side);
  const x=v?Math.round((v.box[0]+v.box[2]/2)*100):50,y=v?Math.round((v.box[1]+v.box[3]/2)*100):43;
  return '<span><img data-asset="'+esc(a.img)+'" loading="lazy" alt="" style="object-fit:'+(a.w/a.h<.85||a.indexEntry?'contain':'cover')+';object-position:'+x+'% '+y+'%"></span>'
 }
 const card=n=>{
  const t=selections[n];
  if(!t)return '';
  return b('pictureMatch:'+n,'<span class="duo-preview" aria-hidden="true">'+t.sides.map(preview).join('')+'</span><span class="duo-description"><small>'+esc(t.section)+'</small><strong>'+esc(t.title)+'</strong><span>'+esc(t.text)+'</span></span>','','duo-card')
 };
 const mark='<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="5" width="8" height="14" rx="1.8"/><rect x="14" y="5" width="8" height="14" rx="1.8"/></svg>';
 function library(person){
  if(!selections.length)return false;
  let id=personIndex.has(person)?person:'';
  const scope=Array.from(new Set(selections.map(p=>p.section)));
  const rows=selections.map((z,n)=>({n,s:z.section,q:fold([z.title,z.text,z.section,...z.sides.flatMap(([ref])=>{const a=art[byRef.get(ref)];return [a.date,a.title,a.city]}),...z.people.flatMap(i=>[P[i]?.name,P[i]?.maiden,P[i]?.alias,...(P[i]?.aliases||[])])].join(' '))}));
  modal('Side by side','<section class="duo-library"><div class="duo-intro"><p>Compare two photographs or records. Choose a name or a marked line to see the detail.</p>'+b('sendPairLibrary','Copy link','share-2','choice')+'</div><div class="duo-filters">'+field('duo-query','Name, year or place')+
   '<select aria-label="Filter comparisons" id="duo-category"><option value="">All topics</option>'+scope.map((label,k)=>'<option value="'+k+'">'+esc(label)+'</option>').join('')+'</select></div>'+
   '<div class="duo-status"><span role="status" aria-live="polite"></span><button data-clear type="button" class="choice" hidden>Show all</button></div><div class="duo-results"></div></section>');
  pop.className='duo-dialog';
  const search=$('#duo-query'),category=$('#duo-category'),results=$('.duo-results'),summary=$('.duo-status span'),clear=$('.duo-status [data-clear]');
  function update(){
   const parts=fold(search.value).split(' ').filter(Boolean),topic=category.value===''?'':scope[+category.value];
   const order=rows.filter(v=>listed(id,v.n)&&(!topic||topic===v.s)&&parts.every(word=>v.q.includes(word)));
   if(!id&&me&&P[me])order.sort((a,b)=>Number(!!listed(me,b.n))-Number(!!listed(me,a.n)));
   summary.textContent=(id?P[id].name+'  ·  ':'')+order.length+(order.length===1?' pair':' pairs');
   clear.hidden=!(id||topic||parts.length);
   results.innerHTML=order.length?order.map(v=>card(v.n)).join(''):'<p class="summary sub">No pairs found. Try a surname or choose Show all.</p>';
  }
  clear.onclick=()=>{id='';search.value='';category.value='';update();search.focus({preventScroll:true})};
  search.oninput=category.onchange=update;
  const share=$('[data-act="sendPairLibrary"]');
  share.onclick=async()=>{
   const url=location.origin+'/#pairs'+(id?'-'+P[id].ref:'');
   try{await navigator.clipboard.writeText(url);share.textContent='Link copied'}
   catch{prompt('Copy the link to this family collection.',url)}
  };
  update();return true
 }
 function directShelf(hash){
  const m=/^#pairs(?:-([a-f0-9]{18}))?$/.exec(hash);
  if(!m)return false;
  const person=m[1]&&people.find(q=>q.ref===m[1]);
  return library(person?.id)
 }
 function news(){
  if(!selections.length)return '';
  return '<section class="release-story pair-feature"><h4>Read two records together</h4><p>Explore '+selections.length+' pairs, from school portraits to ship manifests. Open a pair to jump to the people and lines that connect it.</p>'+
  b('pairLibrary',mark+'Browse comparisons','','choice')+'</section>'
 }
 function album(id){
  const n=personIndex.get(id)?.length;
  return n?b('pairLibrary:'+id,mark+'Side by side <span>'+n+(n===1?' pair':' pairs')+'</span>','','duo-album'):''
 }
 function button(a){
  if(!available(a))return '';
  const item=selections.findIndex(z=>z.sides.some(([ref])=>ref===a.ref));
  return (item<0?'':b('pictureMatch:'+item,mark+'<span><small>Side by side</small>'+esc(selections[item].title)+'</span>'+icon('chevron-right',16),'','duo-inline'))+
   b('pairHere','Compare with another record','','pair-launch')
 }
 return {direct,directShelf,active:()=>!!dialog?.open,hide:()=>{if(dialog?.open)dialog.close()},button,album,news,
  entry:()=>selections.length?b('pairLibrary',mark+'Side by side','','help-archive'):'',
  actions:{pairHere:()=>open(recordNumber),pictureMatch:launch,pairLibrary:library}}
})();


const actions={
 ...recordPair.actions,
 ...lifeReader.actions,
 browsePhotos,albumLife,shareAlbum:()=>sharePeriod('album'),shareYear:()=>sharePeriod('year'),
 ...evidence.actions,...storyShelf.actions,...treeIndex.actions,...branchBooks.actions,...pageBooks.actions,...pairedBook.actions,...library.actions,...bookmarks.actions,...familyView.actions,...archiveNews.actions,printedPage:openPrintedPage,goPair:openPagePair,
 ...familyReader.actions,...companions.actions,readHere,
 ...atlasActions,...photoActions,...pictureHelpActions,...notebook.actions,...portraitPicker.actions,...schoolDays.actions,focusPhoto,listen:openRecordings,listenGuide,
 searchBack:()=>searchFamily(lookupLast),
 sendFamilyRecord:()=>window.shareFamilyRecord?.(),
 printGuide,printContribute:ref=>{
  const doc=printCopies.find(a=>a.ref===ref);
  if(doc)window.shareFamilyRecord?.(doc.group==='Record guide'?P[doc.people?.[0]]?.name:'')
 },printShare:ref=>{if(printCopies.some(a=>a.ref===ref))library.share('d-'+ref)},
 printList:id=>{if(DATA.readingLists?.some(v=>v.ref===id)){hide();storyShelf.lists.direct(id)}},
 share:shareSite,shareRecord,editions:showEditions,pdf:i=>downloadEdition(Number(i)),lock:()=>window.lockFamilyArchive?window.lockFamilyArchive():location.reload(),reloadEdition:()=>location.reload(),
 home:()=>chooseView(me),
 guest:()=>chooseView(''),view:chooseView,selectCenter,center:go,identify:()=>search(true),search:()=>search(),theme(){document.body.classList.toggle('dark');if(tab!=='start')chrome();if(tab==='places')render();try{localStorage.setItem('ancTheme',document.body.classList.contains('dark')?'dark':'light')}catch{}},
 close:hide,closepop:notebook.close,back(){const prior=back.pop();if(prior)profile(prior.id,false,prior)},jump,compare,compareTo:id=>connection(id,current),person:id=>profile(id),route:connection,tab:t=>{tab=t;hide();render()},
 settings,chartGuide,allAt:showInFamily,focusHere:()=>focusCard(root),layout:changeLayout,done:()=>pop.close(),in:()=>zoomApi(1.35),out:()=>zoomApi(1/1.35),fit:()=>zoomApi(),
 branch:id=>{selectedBranch=id;$('#filter').oninput()},peopleUpdate:x=>{peopleCondition=x;$('#filter').oninput();$('#who-updated [aria-pressed="true"]')?.focus({preventScroll:true})},resetPeople(){peopleCondition=selectedBranch=$('#filter').value='';$('#filter').oninput()},recentOnly(){onlyRecent=!onlyRecent;if(onlyRecent&&archiveType==='Photo links')archiveType='All';archive();$('[data-act="recentOnly"]')?.focus({preventScroll:true})},archiveType:x=>{if(x===helpType){openPhotoHelp();return}archiveType=x;if(x==='Photo links')onlyRecent=false;archive()},timeType:x=>{timelineType=x;timeline()},dated:openDated,clearTime,
 album:i=>openAlbum(+i),artifact:i=>artifact(+i),picturedRecord,resetArchive(){recordScope.reset();archivePerson=archiveQuery='';archiveType='All';onlyRecent=false;archive()},next:()=>stepRecord(1),prev:()=>stepRecord(-1),picout:()=>pictureZoom(.67),picin:()=>pictureZoom(1.5),picfit:resetPicture,turn:()=>fitPicture(true),picexpand:()=>expandPicture(),locate:()=>locate(),findFace,cluster:i=>placeList(stage.clusters[i].items),placeList:()=>placeList(stage.placeList),
 printAlbum:printPictures,poster,read:readChapter,print:printOptions,edition:mode=>printBook(mode),printPerson:id=>printBook('full',id),sources:()=>modal('About the records','<p>Several family members shared recollections. Records link to the original archives or publishers where available. Dotted borders and question marks indicate tentative identifications or links. Search includes known alternate names and spellings. Historical views illustrate the places and do not depict identified relatives.</p><h4>Using the tree</h4><p>Choose yourself to set a viewpoint, then open any profile for a relationship path. The tree can be centered on anyone without changing your viewpoint. In guest view, the names on a family page are related to the person at its center. Profiles stay neutral. Use Compare to check a connection between any two people.</p><h4>Sharing</h4><p>Anyone with the family code can read and download all profiles. Share it privately. Reload the page to lock the archive. Exact birth dates of living relatives are omitted.</p><br>'+b('licenses','Credits and licenses','file-text','pill')),
 licenses:()=>modal('Credits','<p>Natural Earth via World Atlas and US Atlas. Maps are approximate. Type by DM Sans and Libre Caslon Text. Lucide icons. Visualizations use D3 and TopoJSON.</p><pre style="white-space:pre-wrap;font-size:12px">'+esc(DATA.licenses)+'</pre>')
};
document.addEventListener('click',e=>{let el=e.target.closest('[data-act]');tip.hidden=true;if(el){let [key,id]=el.dataset.act.split(':');actions[key]?.(id)}});
$('#scrim').onclick=hide;
pop.addEventListener('click',e=>{if(e.target===pop){let r=pop.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)notebook.close()}});
document.addEventListener('keydown',e=>{
 if(recordPair.active())return;
 if(tab==='start'){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#yourname').focus()}return}
 if(pop.open&&pop.classList.contains('notebook'))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search();return}
 if(!pop.open&&lifeReader.active()&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&lifeReader.step(e.key)){e.preventDefault();return}
 if(e.key==='Escape'){if(pop.open&&tagDraft){e.preventDefault();cancelTag()}else if(pop.open&&$('#viewer.expanded')){e.preventDefault();expandPicture(false)}else if(!pop.open)hide();return}
 if(pop.open){if(pop.className==='viewer'&&!tagDraft&&!writingLabels&&!e.target.closest('input,select,textarea')){if(e.key==='ArrowRight')actions.next();if(e.key==='ArrowLeft')actions.prev();if(!e.ctrlKey&&!e.metaKey){if(['+','='].includes(e.key))actions.picin();if(e.key==='-')actions.picout();if(e.key==='0')actions.picfit();if(e.key==='r')actions.turn();if(e.key==='f')actions.picexpand()}}return}
 if(!panel.hidden&&e.key==='Tab'){let a=[...panel.querySelectorAll('a,button,input,select,textarea,summary,[tabindex="0"]')].filter(n=>!n.disabled&&n.tabIndex>=0&&n.getClientRects().length);if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===a.at(-1)){e.preventDefault();a[0].focus()}}
 if(e.target.closest('[role=button]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.closest('[role=button]').dispatchEvent(new MouseEvent('click',{bubbles:true}))}
 if(e.target.tagName!=='INPUT'&&zoomApi&&panel.hidden){if(e.key==='+')actions.in();if(e.key==='-')actions.out();if(e.key==='0')actions.fit()}
});
stage.addEventListener('pointermove',e=>{
 let id=e.target.closest('[data-id]')?.dataset.id;if(!id||e.pointerType==='touch'||e.buttons){tip.hidden=true;return}
 let p=P[id];tip.innerHTML=esc(p.name)+'<small>'+esc(ends([life(p),kin(me,id)]))+'</small>';tip.hidden=false;tip.style.left=Math.min(innerWidth-tip.offsetWidth-10,e.clientX+14)+'px';tip.style.top=Math.min(innerHeight-tip.offsetHeight-10,e.clientY+14)+'px'
});
stage.onpointerleave=()=>tip.hidden=true;
let resizeJob,oldW=innerWidth;window.addEventListener('resize',()=>{clearTimeout(resizeJob);resizeJob=setTimeout(()=>{if(innerWidth===oldW&&document.activeElement.tagName==='INPUT')return;oldW=innerWidth;if(tab==='tree'||tab==='places')render();if(pop.open&&pop.className==='viewer')fitPicture()},110)});
try{if(localStorage.getItem('ancTheme')==='dark')document.body.classList.add('dark')}catch{}
start();

function openSharedProfile(){
 if(tab==='start')return;
 if(pop.open&&pop.classList.contains('notebook')&&!notebook.close())return;
 const req=/^#identify(?:-([a-f0-9]{18}))?$/.exec(location.hash);
 if(req){openPhotoHelp(req[1]?labelPeople.get(req[1]):'');return}
 if(recordPair.direct(location.hash))return;
 recordPair.hide();
 if(recordPair.directShelf(location.hash))return;
 if(lifeReader.direct(location.hash)||openPeriodLink(location.hash))return;
 const token=location.hash.slice(3);
 if(location.hash==='#family-pdfs'&&window.fetchEdition){showEditions();return}
 if(location.hash.startsWith('#d-')&&printGuide(token))return;
 if(location.hash==='#reading-lists'&&DATA.readingLists?.length){storyShelf.lists.index('library');return}
 if(location.hash.startsWith('#c-')&&storyShelf.lists.direct(token))return;
 if(location.hash==='#new-books'){actions.sbNew();return}
 if(/^#new-books-[0-9]{13}$/.test(location.hash)){actions.sbEdition(location.hash.slice(11));return}
 if(location.hash.startsWith('#s-')&&storyShelf.parse(token)){storyShelf.open(token);return}
 if(location.hash.startsWith('#k-')&&branchBooks.parse(token)){branchBooks.shared(token);return}
 if(location.hash.startsWith('#v-')&&pageBooks.parse(token)){pageBooks.open(token);return}
 if(location.hash.startsWith('#a-')&&/^\d+$/.test(token)&&DATA.albumText?.pages[+token-1]){familyReader.open(+token);return}
 if(location.hash.startsWith('#b-')&&/^\d+$/.test(token)&&library.catalog()[+token-1]){library.open(+token-1);return}
 if(location.hash.startsWith('#f-')&&token){const p=people.find(p=>p.ref===token);if(p){familyView.reset();familyView.open(p.id,false);return}}

 if(location.hash.startsWith('#t-')){
  const match=/^([a-f0-9]{18})\.([a-f0-9]{18})\.(year|day|age|shared)(?:\.(\d{1,8}))?$/.exec(token);
  if(match){
   const peopleToCompare=match.slice(1,3).map(id=>people.find(q=>q.ref===id));
   const [a,b]=peopleToCompare;
   if(a&&b&&a!==b){
    if(pop.open)pop.close();
    profile(a.id);together(a.id,b.id,{mode:match[3],period:match[4]});
    return
   }
  }
  notify('That comparison is unavailable. Choose two people to compare from a profile.');
  return
 }
 if(location.hash.startsWith('#r-')&&token){
  const [recordRef,personRef,occurrence]=token.split('.');
  const pos=art.findIndex(a=>a.ref===recordRef||a.aliases?.includes(recordRef));
  if(pos<0){notify('This record is no longer available. Try the family archive.');return}
  if(pop.open)pop.close();
  const range=isPhoto(art[pos])?art.map((_,i)=>i).filter(i=>isPhoto(art[i])).sort((a,b)=>sortDate(art[a].date)-sortDate(art[b].date)):null;
  artifact(pos,range);
  if(personRef){
   const id=labelPeople.get(personRef);
   const key=occurrence?id+'~'+occurrence:id;
   if(id&&subjectView(art[pos],key))findFace(key,true);
   else tagStatus('This label has changed. Here is the full record.')
  }
  return
 }
 if(!location.hash.startsWith('#p-')||!token)return;
 const shared=people.find(p=>p.ref===token);
 if(shared){familyView.reset();familyView.open(shared.id,false);profile(shared.id)}
 else notify('This profile could not be found. Search the family by name.')
}
window.addEventListener('hashchange',openSharedProfile);
