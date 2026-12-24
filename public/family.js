'use strict';
const $=s=>document.querySelector(s),stage=$('#stage'),panel=$('#panel'),pop=$('#pop'),tip=$('#tip');
const {people,icons,art,photos}=DATA,P=Object.fromEntries(people.map(p=>[p.id,p]));
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'), year=x=>String(x||'').match(/\d{4}/)?.[0]||'', dates=p=>[p.born||'',p.died||''].filter(Boolean).join(' – '),life=p=>(p.born?.startsWith('c.')?'c. ':'')+(p.died?(p.born?year(p.born)+' – ':'d. ')+(/^(?:before |after |c\.)/.test(p.died)?p.died:year(p.died)):p.born?(p.born.startsWith('c.')?p.born.slice(3):'b. '+year(p.born)):''),initial=p=>p.name.split(' ').filter(w=>/[a-z]/i.test(w)&&!['Jr.','Sr.','III','Jr','Sr','II'].includes(w)).map(w=>w.replace(/[^a-zÀ-ÿ]/ig,'')[0]).filter(Boolean).filter((_,i,a)=>!i||i===a.length-1).join(''),first=p=>p.name.split(' ')[0];
const ends=x=>x.filter(Boolean).join(' · '),icon=(n,w=18)=>n?'<svg aria-hidden="true" class="icon" width="'+w+'" height="'+w+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[n]+'</svg>':'';
const b=(act,label='',ic='',cls='',title='')=>`<button type="button" class="${cls}" data-act="${act}" ${title?'title="'+esc(title)+'" aria-label="'+esc(title)+'"':''}>${icon(ic)}${label}</button>`;
const link=(label,url)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="source">${esc(label)}${icon('arrow-up-right',16)}</a>`;
function portraitWindow(photo,attrs){
 const [x,y,size,w,h]=photo.frame;
 return '<svg '+attrs+' viewBox="'+[x,y,size,size].join(' ')+'" overflow="hidden" aria-hidden="true"><image data-asset="'+photo.img+'" width="'+w+'" height="'+h+'"/></svg>'
}
function avatar(p,cls=''){
 const photo=photos[p.id];
 if(photo?.frame)return portraitWindow(photo,'class="medal '+cls+'"');
 return photo?`<img class="medal ${cls}" style="object-fit:cover;object-position:50% 22%" alt="" data-asset="${photo.img}">`:`<span class="medal ${cls}" style="background:${color(p)}">${initial(p)}</span>`
}
let root='',me='',tab='start',layout='everyone',choosing=true,back=[],current='',zoomApi=null,selectedBranch='',timelineType='All',archiveType='All',timer,toastTimer;
const palette=['#e1bb9d','#cfb9ca','#adcbc0','#aec9df'],color=p=>palette[['P','T','W','H'].indexOf(p.branch)]||'#dfd3bc';
const nav=[['tree','Tree','network'],['people','People','users-round'],['archive','Archive','images'],['timeline','Timeline','history'],['places','Places','map-pin'],['book','Book','book-open']];
function unique(a){return [...new Set(a.filter(Boolean))]}
// Families do not change during a visit. Build reverse links in directory
// order so that ties between equally short paths stay deterministic.
const partnerOf=new Map(),lineages=new Map(),pathsFrom=new Map();
for(const p of people){p.parents??=[];p.children=[];partnerOf.set(p.id,[])}
for(const p of people){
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
 // Resume a breadth-first walk as each destination is requested. Retain
 // recent starting points without storing all pairs of paths on a phone.
 let walk=pathsFrom.get(a);
 if(!walk){
  if(pathsFrom.size>=6)pathsFrom.delete(pathsFrom.keys().next().value);
  walk={seen:new Map([[a,[a]]]),ids:[a],next:0};pathsFrom.set(a,walk)
 }else{pathsFrom.delete(a);pathsFrom.set(a,walk)}
 const {seen,ids}=walk;
 while(!seen.has(z)&&walk.next<ids.length){
  const id=ids[walk.next++],p=P[id],path=seen.get(id);
  for(const i of [...p.parents,...p.children,...p.partners,...p.sibs,...Object.keys(p.otherKin||{})]){
   if(i&&!seen.has(i)){seen.set(i,[...path,i]);ids.push(i)}
  }
 }
 return seen.get(z)||[]
}
function half(a,z){
 const x=P[a],y=P[z],a1=x.parents.filter(Boolean),a2=y.parents.filter(Boolean);
 return (x.halfSiblings||[]).includes(z)||(y.halfSiblings||[]).includes(a)||(a1.length===2&&a2.length===2&&a1.filter(i=>a2.includes(i)).length===1)
}
const tentative=(p)=>p.uncertain?' · Possible match':'';
const flag=p=>p.uncertain?'<span class="flag">Possible match</span>':'';
function label(p){return esc(p.name)+flag(p)}
function kin(a,z){
 const s=familyRole(a,z);
 return a&&a!==z&&s&&route(a,z).some(i=>P[i].uncertain)?'possible '+s.toLowerCase():s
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
 const p=P[z],male=p.sex==='M'||people.some(q=>q.parents[0]===z),female=p.sex==='F'||people.some(q=>q.parents[1]===z),role=(m,f,n)=>male?m:female?f:n;
 if(P[a].otherKin?.[z])return P[a].otherKin[z];if(P[a].partners.includes(z))return partnerRole(a,z);
 if(!shared.length){if(P[a].sibs.includes(z))return 'Sibling';return route(a,z).length?'By marriage or extended family':'Connection under review'}
 let key=shared[0],u=A.get(key).length-1,d=Z.get(key).length-1;
 let great=n=>n<=0?'':n===1?'great-':n===2?'great-great-':n+'× great-';
 if(!u)return great(d-2)+(d>1?'grand':'')+role('son','daughter','child');
 if(!d)return great(u-2)+(u>1?'grand':'')+role('father','mother','parent');
 if(u+d===2)return (half(a,z)?'half-':'')+role('brother','sister','sibling');
 if(d===1)return great(u-2)+role('uncle','aunt','parent’s sibling');
 if(u===1)return great(d-2)+role('nephew','niece','sibling’s child');
 let n=Math.min(u,d)-1,r=Math.abs(u-d);return n+(['th','st','nd','rd'][n>10&&n<14?0:n%10]||'th')+' cousin'+(r?', '+(r===1?'once':r===2?'twice':r+' times')+' removed':'')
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
 $('#top').innerHTML=b('home',logo+'The Ancestors','','logo')+'<div class="hflex">'+b('search','<span class="desk">Search</span><span class="key">⌘ K</span>','search','pill','Search family')+b('theme','',document.body.classList.contains('dark')?'sun':'moon','pill round','Switch theme')+b('identify','<span class="desk">'+(me?esc(first(P[me])):'Guest')+'</span><span class="desk">'+icon('chevron-down',14)+'</span>','user-round','pill','Choose your viewpoint')+'</div>';
 let t=tab==='tree',m=tab==='places';
 $('#dock').innerHTML='<nav class="nav" aria-label="Main">'+nav.map(([i,n,k])=>b('tab:'+i,n,k,i===tab?'active':'')).join('')+'</nav>'+((t||m)?'<div class="tools">'+(t?b('settings',(layout==='fan'?'Fan chart':layout==='pedigree'?'Pedigree':layout==='everyone'?'Everyone':'Descendants')+icon('chevron-down',14),'settings-2','','Chart options')+'<i class="sep"></i>':'')+b('out','','minus','square','Zoom out')+b('fit','100%','','','Reset view').replace('type="button"','id="zoom"')+b('in','','plus','square','Zoom in')+'<i class="sep"></i>'+b('fit','','scan','square','Fit to screen')+(t?b('poster','','printer','square','Print or save chart'):'')+'</div>':tab==='book'?b('print','Print family book','printer','pill'):'')
}
function render(){clearInterval(timer);timer=null;zoomApi=null;tip.hidden=true;chrome();stage.innerHTML='';({tree,people:directory,archive,timeline,places,book})[tab]()}
function hide(){panel.onscroll=null;panel.hidden=$('#scrim').hidden=true;current='';back=[];if(pop.open)pop.close();tip.hidden=true}
function go(id){if(layout==='everyone')return showInFamily(id);root=id;tab='tree';choosing=false;layout=!P[id].parents.some(Boolean)?(P[id].children.length?'desc':'everyone'):'fan';hide();render()}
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
function search(id=false){
 if(!id)return searchFamily();
 modal(id?'Who’s exploring?':'Search the family',(id?'<p class="sub">Choose yourself to see how you’re related to each person. This sets your view on this device.</p><div class="share-actions">'+b('share','Share site','share-2','pill')+b('lock','Lock archive','x','pill')+'</div>'+b('guest',icon('user-round')+'<span>Explore as a guest<small>Browse the whole family</small></span>'+icon('chevron-right'),'','row')+'<br>':'')+field('query','Search by name, year or place')+'<div id="hits"></div>');
 const input=$('#query');function update(){let a=input.value?matching(input.value):unique([...DATA.prominent,...matching('').map(p=>p.id)]).map(i=>P[i]).filter(Boolean);
 $('#hits').innerHTML=a.map(p=>row(p.id,ends([life(p),p.place,p.alias]),id?'view':'person')).join('')||'<p class="summary">No matches. Try a birth surname or another spelling.</p>';$('#hits').scrollTop=0}
 input.oninput=update;input.onkeydown=e=>{if(e.key==='Enter')$('#hits button')?.click()};update();input.focus({preventScroll:true})
}
const newPeople=new Set(DATA.updates?.people||[]), refreshedPeople=new Set(DATA.updates?.updated||[]);
let peopleCondition='';
function directory(){
 page(heading(people.length+' profiles','Family directory','',field('filter','Search people or places'))+'<div id="branches" class="filters"></div><div id="who-updated" class="collection-toggle"></div><div id="cards" class="cards"></div>');
 function update(){
  let items=matching($('#filter').value).filter(p=>(!selectedBranch||p.branch===selectedBranch||p.branches?.includes(selectedBranch)||p.branch==='Both')&&(!peopleCondition||(peopleCondition==='new'?newPeople:refreshedPeople).has(p.id)));
  $('#cards').innerHTML=items.map(p=>row(p.id,ends([life(p),me?kin(me,p.id):p.place||p.alias]))).join('')||'<p>No profiles match those filters. '+b('resetPeople','Clear filters','x','choice')+'</p>';
  const options=[['','All profiles'],['new','New profiles'],['updated','Updated']].filter(([k])=>k!=='new'||newPeople.size);
  if(refreshedPeople.size)$('#who-updated').innerHTML=options.map(([k,v])=>'<button type="button" data-act="peopleUpdate:'+k+'" aria-pressed="'+(peopleCondition===k)+'">'+v+'</button>').join('');
  $('#branches').innerHTML=DATA.branches.map(([i,n])=>b('branch:'+i,n,'',selectedBranch===i?'solid':'')).join('')+'<span class="sub">'+items.length+' people</span>'}
 $('#filter').oninput=update;update()
}
function openPanel(html){if(pop.open)pop.close();panel.innerHTML='<div class="bar">'+(back.length?b('back','Back','chevron-left','choice'):'<span class="kicker">The Ancestors</span>')+'<div class="hflex">'+(P[current]?b('printPerson:'+current,'','printer','round','Print or save this profile'):'')+(P[current]?.ref?b('share:'+current,'','share-2','round','Share this profile'):'')+b('close','','x','round','Close panel')+'</div>'+'</div><div class="inset">'+html+'</div>';panel.hidden=$('#scrim').hidden=false;panel.scrollTop=0;panel.querySelector('[data-act=close]').focus({preventScroll:true})}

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
  for(let [j,pt] of n.entries())links+=edge(pt,joint,P[parents[j]].uncertain);
  if(n.length>1)links+='<circle cx="'+joint[0]+'" cy="'+joint[1]+'" r="3.75" fill="var(--mid)"/>';
  for(const kid of children)links+=edge(joint,vertex(kid,-110),P[kid].uncertain);
 }
 for(const [from,to,role,detail] of DATA.graph.collateral||[]){
  const a=vertex(from,110),b=vertex(to,-110);
  const c=(a[0]+b[0])/2,d=(a[1]+b[1])/2,labelWidth=Math.max(70,role.length*7+12);
  links+='<g><title>'+esc(P[from].name+' · '+(detail||role)+' · '+P[to].name)+'</title>'+edge(a,b).replace('stroke-width="1.7"','stroke-width="2.3" stroke-dasharray="1 6"')+'<rect x="'+(c-labelWidth/2)+'" y="'+(d-11)+'" width="'+labelWidth+'" height="22" rx="10" fill="var(--paper)" stroke="var(--mid)"/><text x="'+c+'" y="'+(d+4)+'" text-anchor="middle" font-size="12" fill="var(--ink)">'+esc(role)+'</text></g>'
 }
 const [x,X]=d3.extent(Object.values(nodes),p=>p[0]),[y,Y]=d3.extent(Object.values(nodes),p=>p[1]);
 for(const [id,[u,v]] of Object.entries(nodes)){
  const p=P[id],spot=id===root,fill=color(p),status=p.uncertain?' ?':'';
  const name=(p.name+status).trim(),font=Math.min(16,362/name.length);
  const yr=life(p)||p.place||'';
  const a=yr?'<text y="19" opacity=".76" font-size="12">'+esc(yr)+'</text>':'';
  cards+='<g class="person graph-card" role="button" tabindex="0" data-act="person:'+id+'" data-id="'+id+'" transform="translate('+u+' '+v+')" text-anchor="middle" aria-label="'+esc(p.name+tentative(p))+'">'+(spot?'<rect x="-115" y="-39" width="230" height="78" rx="17" fill="none" stroke="var(--ink)" stroke-width="3.5"/>':'')+'<rect x="-110" y="-34" width="220" height="68" rx="13" fill="'+fill+'" '+(p.uncertain?'class="provisional"':'')+'/><text font-family="Caslon" font-size="'+font+'" y="'+(yr?-4:5)+'">'+esc(name)+'</text>'+a+'</g>';
 }
 return [links+cards,[x-142,y-76,X-x+284,Y-y+152]]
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
 function build(id,g=0){
  if(!id)return {weight:g<3?16:1.14,empty:true};
  const p=P[id],kids=p.parents.some(Boolean)||g<2?[0,1].map(n=>build(p.parents[n],g+1)):[];
  const small=g===1?68:g===2?31:((p.born||p.died)?51.85:39.5)*180/(Math.PI*radius(Math.max(1,g-1)));
  const weight=Math.max(small,kids.reduce((sum,c)=>sum+c.weight,0));
  return {id,g,kids,weight}
 }
 function position(node,a,span,side=0,slot=0){
  const {id,g,kids}=node;
  if(g){tiers.push({g,id,a,span,side,slot});R=Math.max(R,radius(g))}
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
 for(let {id,g,a,span,side,slot} of tiers){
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
  if(p.uncertain){if(l2)l2+=' ?';else l1+=' ?'}
  let yrs=life(p),maxw=wide?(g===1?198:160):w-9;
  if(!wide)font=Math.max(.1,Math.min(font,(chord-4)/(yrs?3.3:2.35)));
  function line(text,Y,size,font='Caslon'){let len=[...text].reduce((n,i)=>n+('iltI. '.includes(i)?.29:'mWMw'.includes(i)?.91:.57),0);return '<text y="'+Y+'" font-family="'+font+'" font-size="'+Math.min(size,maxw/Math.max(1,len))+'" '+(font==='DM'?'opacity=".78"':'')+'>'+esc(text)+'</text>'}
  let label=line(l1,(l2?-.28:.28)*font-(yrs?.45*font:0),font)+(l2?line(l2,(yrs?.42:.9)*font,font):'')+(yrs?line(yrs,(l2?1.57:1.05)*font,font*.78,'DM'):'');
  svg+='<g class="branch" role="button" tabindex="0" data-act="person:'+id+'" data-id="'+id+'" aria-label="'+esc(p.name+tentative(p))+'"><path '+(p.uncertain?'class="provisional" ':'')+'d="'+shape+'" fill="'+bg+'" stroke="var(--paper)" stroke-width="'+Math.min(2.1,chord*.065)+'"/><g text-anchor="middle" transform="translate('+x+','+y+') rotate('+angle+')">'+label+'</g></g>';
 }
 let outer=R+27;
 for(let i=0;i<4;i++){if(!grand[i]?.id)continue;
 let {a,span,id}=grand[i],p=P[id];outer=Math.max(radius(2),...tiers.filter(t=>t.side===i).map(t=>radius(t.g)))+36;
 let label=p.surname||p.maiden||p.chart?.split(' ').at(-1)||p.name.split(' ').at(-1);
 defs+='<path id="letter'+i+'" d="'+arc(outer,a,a+span)+'"/>';guide+='<text class="guide" style="font-size:'+Math.max(15,R/65)+'px" text-anchor="middle"><textPath href="#letter'+i+'" startOffset="50%">'+esc(label.toUpperCase())+'</textPath></text>';
 for(let f of [[1,span*.28],[span*.72,span-1]])guide+='<path d="'+arc(outer-5,a+f[0],a+f[1])+'" fill="none" stroke="var(--hair)" stroke-width="1.3"/>'
 }
 let p=P[root],name=p.name;
 let med=photos[root]?'<clipPath id="face"><circle r="55"/></clipPath><image data-asset="'+photos[root].img+'" x="-55" y="-55" width="110" height="110" preserveAspectRatio="xMidYMin slice" clip-path="url(#face)"/>':'<circle r="54" fill="'+color(p)+'"/><text y="12" font-family="Caslon" font-size="37">'+initial(p)+'</text>';
 if(photos[root]?.frame){
  const ph=photos[root],[x,y,side,w,h]=ph.frame;
  med='<defs><pattern id="face" width="1" height="1" viewBox="'+[x,y,side,side].join(' ')+'"><image data-asset="'+ph.img+'" width="'+w+'" height="'+h+'"/></pattern></defs><circle r="55" fill="url(#face)"/>';
 }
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
 let lines=h.links().map(({source:s,target:t})=>'<path d="M'+s.x+' '+s.y*dir+'V'+(s.y+t.y)*dir/2+'H'+t.x+'V'+t.y*dir+'" fill="none" stroke="var(--mid)" opacity=".6" stroke-width="1.5"/>').join('');
 let cards=h.descendants().map(n=>{let p=P[n.data.id];return '<g role="button" class="person" tabindex="0" transform="translate('+n.x+','+n.y*dir+')" data-id="'+p.id+'" data-act="person:'+p.id+'"><rect '+(p.uncertain?'class="provisional" ':'')+'x="-104" y="-42" rx="13" width="208" height="84" fill="'+color(p)+'"/><text text-anchor="middle" font-size="'+Math.min(17,325/p.name.length)+'" font-family="Caslon" y="-2">'+esc(p.name+(p.uncertain?' ?':''))+'</text><text text-anchor="middle" font-size="13" y="21">'+esc(life(p)||kin(root,p.id))+'</text></g>'}).join('');
 let [x,X]=d3.extent(h.descendants(),n=>n.x),y=h.height*146;return [lines+cards,[x-120,desc?-55:-y-55,Math.max(525,X-x+240),Math.max(300,y+110)].map((v,i)=>i===0&&X-x+240<525?(x+X-525)/2:i===1&&y+110<300?y*dir/2-150:v)]
}
function lineageDepth(id,desc,reviewed=false){
 if(!id)return 0;
 const p=P[id];if(reviewed&&p.uncertain)return 0;
 return 1+Math.max(0,...(desc?p.children:p.parents).filter(Boolean).map(i=>lineageDepth(i,desc,reviewed)))
}
function visibleSummary(){
 const all=layout==='everyone',down=layout==='desc',levels=lineageDepth(root,down),clear=lineageDepth(root,down,true);
 return all?people.length+' people · All relatives':levels+' generation'+(levels===1?'':'s')+(clear<levels?' incl. possible links':' in view')
}
function chartGuide(){
 const nodes=new Set(Array.from(document.querySelectorAll('#scene [data-id]')).map(e=>e.dataset.id));
 const down=layout==='desc',all=layout==='everyone',depth=lineageDepth(root,down),clear=lineageDepth(root,down,true);
 let info=all?'Everyone includes all '+people.length+' people in the archive. Parents appear to the left of their children. Couples and co-parents meet at a dot.':esc(P[root].name)+' is the starting point for '+nodes.size+' distinct '+(nodes.size===1?'person':'people')+' across '+depth+' '+(depth===1?'generation':'generations')+'. '+(clear&&clear<depth?'The longest line with no tentative matches marked covers '+clear+' generations, counting the person at the center. ':'')+(layout==='fan'?'Each ring adds a generation. The wider branches have more known ancestors. Pale spaces leave room for missing names.':'');
 modal('Reading the tree','<p>'+info+'</p><h4>Other relatives</h4><p>A line labeled with a family role links relatives when a source gives the relationship but leaves a generation unclear.</p><h4>Possible links</h4><p>A question mark or dotted outline means a person or connection still needs evidence. Any line that runs through a possible link is tentative, even when the older records are well documented.</p><h4>Exploring</h4><p>Pinch or scroll to zoom and drag to move. Tap any name for its profile. Use the fit button to see the whole chart again.</p>'+b('settings','See all layouts','settings-2','pill'))
}
function tree(){
 let [content,box]=layout==='fan'?fan():layout==='everyone'?everyone():pedigree();
 stage.innerHTML='<svg id="chart" aria-label="Interactive family tree" class="canvas"><g id="scene">'+content+'</g></svg><div class="intro">'+(choosing?'<div class="hflex">'+b('guest','Continue as guest')+b('identify','Choose yourself','user-round')+'</div>':'<div class="hflex">'+b('person:'+root,'View profile','circle-user-round')+b('search','Change center','focus')+'</div>')+'</div>';
 $('#scene').dataset.box=box.join(' ');
 stage.insertAdjacentHTML('beforeend','<div class="view-switch">'+b('layout:fan','Ancestry','fan',layout!=='everyone'?'on':'')+b('layout:everyone','Everyone <span class="view-count">'+people.length+'</span>','network',layout==='everyone'?'on':'')+'</div>');
 if(layout==='everyone')$('.intro').innerHTML=!root?'<div class="hflex">'+b('search','Find a person','search')+b('identify','Choose yourself','user-round')+'</div>':'<div class="hflex">'+b('focusHere','Zoom to '+esc(first(P[root])),'focus')+(choosing?b('identify','Choose yourself','user-round'):b('person:'+root,'View profile','circle-user-round'))+'</div>';
 let compact=matchMedia('(max-width:640px) and (min-height:670px)').matches;
 stage.insertAdjacentHTML('beforeend',b('chartGuide',visibleSummary(),'','tree-info kicker'));
 if(compact){
 const g=(P[root]?.parents||[]).flatMap(i=>i?[P[i].parents[0],P[i].parents[1]]:[null,null]);
 stage.insertAdjacentHTML('beforeend',(root===DATA.root&&layout==='fan'?'<div class="branchkeys">'+g.map((i,n)=>i?b('center:'+i,'<i style="background:'+palette[n]+'"></i>'+esc(P[i].chart?.split(' ').at(-1)||first(P[i]))+icon('chevron-right',14)):'').join('')+'</div>':''))
 }
 const offset=Math.max($('.view-switch').getBoundingClientRect().bottom,$('.tree-info').getBoundingClientRect().bottom);
 zoomApi=viewport($('#chart'),$('#scene'),box,compact&&$('.branchkeys')?157:50,[compact?157:Math.max($('#top').offsetHeight,offset+6),$('#dock').offsetHeight]);
}
function settings(){
 modal('Tree settings','<h4>Layout</h4>'+[['everyone','Everyone','All '+people.length+' people, including siblings, partners and cousins'],['fan','Fan chart','Ancestors grouped by family line'],['pedigree','Pedigree','Parents above their children'],['desc','Descendants','Children below their parents']].map(([i,n,d])=>b('layout:'+i,icon(i==='fan'?'fan':i==='desc'||i==='everyone'?'network':'git-fork')+'<span>'+n+'<small>'+d+'</small></span>'+(layout===i?icon('check'):''),'','row')).join('')+'<p class="sub summary">Every recorded generation is included. Question marks indicate possible matches. Drag to move the chart, pinch or scroll to zoom.</p>');
}
function poster(){
 let s=$('#scene').cloneNode(true),box=s.dataset.box;s.removeAttribute('transform');s.removeAttribute('id');
 const all=layout==='everyone',down=layout==='desc',tag=all?people.length+' people':esc(P[root].name);
 const title=down?'Descendants':all?'The complete tree':layout==='fan'?'Ancestry fan':'Pedigree';
 const item=all?'':lineageDepth(root,down)+' generations';
 const levels=all?'All '+DATA.depth+' generations':item;
 $('#printing').innerHTML='<div class="poster"><div class="poster-heading"><div>'+logo+'</div><div><h2>The Ancestors</h2><p>'+ends([tag,title])+'</p></div></div><svg class="poster-diagram" width="100%" viewBox="'+box+'">'+s.outerHTML+'</svg><div class="poster-footer"><span>'+levels+' including possible links</span><div>'+(DATA.branches||[]).slice(1).map(([k,title])=>'<span><i style="background:'+color({branch:k})+'"></i>'+esc(title)+'</span>').join('')+'</div><span>? &nbsp; Possible match</span></div></div>';return output()
}

const recordIndex=new Map(people.map(p=>[p.id,[]]));
for(const record of art)for(const id of new Set(record.ids))recordIndex.get(id)?.push(record);
const recordByKey=new Map(art.map((a,i)=>[a.key,i]));
const ordinalWord=/^(?:c\.|around|about|before|after|by |estimated|probably)/i;
const asYear=date=>Number(year(date))||0;
function sortDate(raw){
 const y=asYear(raw);
 if(!y)return 99999999;
 const m=String(raw).match(/(January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+(\d{1,2})\b)?/i);
 if(!m){const season=String(raw).match(/^(winter|spring|summer|fall|autumn)\b/i);return y*10000+(season?({winter:100,spring:300,summer:600,fall:900,autumn:900})[season[0].toLowerCase()]:0)}
 return y*10000+('jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[1].slice(0,3).toLowerCase())+1)*100+Number(m[2]||0)
}
function groupsFor(p){
 const r=new Map();
 for(const i of p.partners){
  const role=partnerRole(p.id,i);
  if(!r.has(role))r.set(role,[]);
  r.get(role).push(i)
 }
 return [['Parents',p.parents.filter(Boolean)],...r,['Children',p.children],['Siblings',p.sibs],...Object.entries(p.otherKin||{}).map(([i,v])=>[v,[i]])]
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
  add(x.sibs,'uncle','aunt','parent’s sibling',2);
  add(x.partners.filter(i=>!p.parents.includes(i)&&x.spouses?.includes(i)),'stepfather','stepmother','stepparent',2)
 }
 for(let id of p.children)add(P[id].children,'grandson','granddaughter','grandchild',2);
 for(let id of p.sibs)add(P[id].children,'nephew','niece','sibling’s child',2);
 return circle
}
function phrasing(p,when,action){
 const approx=ordinalWord.test(when),d=approx?String(when).replace(/^c\.\s*/i,'around '):when;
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
const logs=new Map();
function chronology(p){
 if(logs.has(p.id))return logs.get(p.id);
 const rows=[],focal=first(p),born=asYear(p.born),died=asYear(p.died);
 const put=(when,kind,title,text,loc='',extra={})=>{
  const y=asYear(when);
  rows.push({when,kind,title,text,loc,y,sort:sortDate(when),...extra})
 };
 const birth=p.events.find(x=>x[3]?.vital==='Birth'),death=p.events.find(x=>x[3]?.vital==='Death');
 if(p.born&&!birth)put(p.born,'Personal','Birth',p.birthText||phrasing(p,p.born,'was born')+(p.place?' in '+p.place:'')+'.',p.place,{src:p.birthSrc,sort:sortDate(p.born)-.1});
 for(let [date,loc,body,meta] of p.events){
  if(!body)continue;
  if(born&&asYear(date)===born&&!meta&&/^(?:Born\b)/i.test(body)&&body.length<75&&(!loc||loc===p.place))continue;
  const item=meta||{};
  if(item.vital==='Birth'&&meta===birth?.[3]||item.vital==='Death'&&meta===death?.[3]){
   put(date,'Personal',item.vital,body,loc||(item.vital==='Birth'?p.place:p.deathPlace),{...item,kind:'Personal',title:item.vital,sort:sortDate(date)+(item.vital==='Birth'?-.1:.2)});continue
  }
  put(date,item.kind||'Personal',item.title||eventTitle(body),body,loc,item)
 }
 if(p.died&&!death)put(p.died,'Personal',/^(before|after) /.test(p.died)?'Approximate time of death':'Death',phrasing(p,p.died,'died')+(p.deathPlace?' in '+p.deathPlace:'')+'.',p.deathPlace,{src:p.deathSrc,sort:sortDate(p.died)+(/^before /.test(p.died)?-.2:sortDate(p.died)%10000?.2:1299)});
 for(const a of recordIndex.get(p.id)||[]){
  if(a.type==='Places'||!a.date)continue;
  const existing=rows.find(e=>e.art===a.key)||rows.find(e=>e.y===asYear(a.date)&&!e.key&&(
   (a.type==='Census'&&(e.title==='Census'||/census|enumerator/i.test(e.text)))||
   (a.type!=='Photos'&&e.src&&e.src===a.url&&sortDate(e.when)===sortDate(a.date))));
  if(existing){existing.key=a.key;continue}
  put(a.date,'Records',a.title,a.text,a.city,{key:a.key})
 }
 for(const a of p.externalPhotos||[]){
  const other=rows.find(e=>e.src===a.source);
  if(other)other.caption='Open photograph';
  else put(a.year,'Records',a.title,a.caption,'',{src:a.source,caption:'Open photograph'})
 }
 for(const notice of p.notices||[])put(notice.when,'Records',notice.title,notice.text,notice.loc||'',{src:notice.src});
 const circle=nearFamily(p);
 for(const [id,{rel,degree}]of circle){
  const q=P[id];
  const relation=(p.uncertain||q.uncertain||degree===2&&route(p.id,id).some(i=>P[i].uncertain)?'possible ':'')+rel;
  const who=focal+'’s '+relation+', '+q.name;
  const sibling=p.sibs.includes(id);
  function record(date,action,loc){
   let y=asYear(date);if(!y)return;
   if(degree>1&&((born&&y<born)||(died&&y>died)||(!born&&!died)))return;
   if(degree===2&&action==='birth'&&!/(?:grandchild|granddaughter|grandson|niece|nephew|sibling’s child)/.test(rel))return;
   if(degree===1&&action==='birth'&&p.parents.includes(id))return;
   if(born&&y>born+112||died&&y<died-120)return;
   if(!born&&died&&action==='birth'&&y>died+1)return;
   const t=action==='birth'?'Birth':'Death',qdate=action==='birth'?q.born:q.died;
   const sentence=phrasing({...q,name:who+','},qdate,action==='birth'?'was born':'died')+(loc?' in '+loc:'')+'.';
   const terms=action==='birth'?/\bborn\b|welcomed|\bbirth\b|\bwas delivered\b/i:/\bdied\b|\bdeath\b|\bloss of\b|lost (?:his|her|their)|passed away/i;
   const isSameDay=e=>sortDate(e.when)===sortDate(qdate)&&sortDate(qdate)%100!==0;
   // Preserve a researched account of a vital event and its document, and
   // connect the relative on that entry instead of repeating a short line.
   const known=rows.find(e=>{
    if(e.y!==y||e.who||e.kind==='Games'||e.kind==='Records')return false;
    const combined=e.title+' '+e.text;
    if(!terms.test(combined)||!combined.includes(first(q)))return false;
    if(isSameDay(e))return true;
    return String(e.when)===String(qdate)&&(combined.includes(q.name)||combined.includes(q.name.split(' ').slice(0,2).join(' ')))
   });
   if(known){known.who=id;known.rel=relation;return}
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
 for(const item of p.memories||[])put('','Personal',item.title,item.text,item.loc||'',item);
 for(const g of p.games||[]){
  const matchup=g.team+' vs. '+g.opponent;
  const same=g.art&&rows.find(e=>e.art===g.art&&e.when===g.when&&!e.game&&!e.echo);
  if(same){same.game=g;same.inferred=g.inferred||same.inferred;continue}
  put(g.when,'Games',matchup,ends([g.result,g.points!=null?g.points+' points':'',g.detail||'']),g.venue,{game:g,src:g.src,sort:sortDate(g.when)+.5,inferred:g.inferred,key:g.art})
 }
 for(const row of rows){
  if(!row.key&&recordByKey.has(row.art))row.key=row.art;
  if(!row.y)row.period='Date unknown';
  else if(born&&row.y<born)row.period='Before birth';
  else if(died&&row.y>died)row.period='Later family history';
  else row.period=''
 }
 rows.sort((a,b)=>a.sort-b.sort);
 logs.set(p.id,rows);return rows
}
// Combine personal accounts from the surrounding family only when requested.
// Start from each person's own records. Inherited family entries are never
// copied again. A document shared by several people stays a single entry.
function familyChronology(p){
 const rows=chronology(p).slice();
 const seen=new Map(),documents=new Set();
 const fingerprint=e=>e.game?['game',e.sort,e.title,e.game.result].join('|'):[e.sort,e.text].join('|');
 const remember=e=>{seen.set(fingerprint(e),e);if(e.key)documents.add(e.key)};
 for(const e of rows)remember(e);
 const born=asYear(p.born),died=asYear(p.died);
 for(const [id,{rel,degree}]of nearFamily(p)){
  const q=P[id];
  const relative=(p.uncertain||q.uncertain||degree>1&&route(p.id,id).some(i=>P[i].uncertain)?'possible ':'')+rel;
  for(const e of chronology(q)){
   if(e.echo||seen.has(fingerprint(e)))continue;
   const natal=e.title==='Birth',vital=natal||e.title==='Death'||e.title==='Approximate time of death';
   if(vital&&rows.some(x=>x.who===id&&x.y===e.y&&(natal?/birth|born|welcomed/i:/death|died|loss of|passed away/i).test(x.title+' '+x.text)))continue;
   if(e.key&&e.kind==='Records'&&documents.has(e.key)&&!e.src)continue;
   const period=!e.y?'Date unknown':born&&e.y<born?'Before birth':died&&e.y>died?'Later family history':'';
   const row={...e,period,who:id,rel:relative,echo:true,expanded:true};
   rows.push(row);remember(row)
  }
 }
 return rows.sort((a,b)=>a.sort-b.sort)
}
function renderYears(p,rows,scores=true){
 let last=0,previousPeriod=null,html='';
 for(const e of rows){
  if(e.period!==previousPeriod){if(e.period)html+='<h4 class="period"'+(!e.y?' id="life-0"':'')+'>'+e.period+'</h4>';previousPeriod=e.period;last=0}
  if(e.y&&last!==e.y){
   let y=asYear(p.born),age=e.y-y,tag=y&&age>0&&age<113&&!e.period&&!(p.died||'').startsWith('before ')?'Age '+(ordinalWord.test(p.born)?'about ':'')+age+' that year':'';
   if(e.y===asYear(p.died)&&age>0)tag='';
   html+='<h3 class="lifeyear" id="life-'+e.y+'">'+e.y+(tag?'<small>'+tag+'</small>':'')+'</h3>';last=e.y
  }
  const stamp=e.when&&String(e.y)!==String(e.when)?(e.inferred?'Around ':'')+displayDate(e.when):'';
  if(e.expanded)html+=b('person:'+e.who,esc(ends([P[e.who].name,e.rel]))+icon('chevron-right',14),'','family-origin');
  if(e.kind==='Games'&&e.game){
   const g=e.game,win=g.result.startsWith('Won'),no=g.art?recordByKey.get(g.art):null;
   const details=ends([g.venue,g.points!=null?g.points+' points':'',g.detail||'']);
   const clipping=no!=null?b('artifact:'+no,icon('file-text',13)+'View clipping','','score-clip'):'';
   html+='<div class="game-row"><div><span class="sub">'+esc(ends([(g.inferred?'Around ':'')+g.when,g.exhibition?'Exhibition':'',g.role]))+'</span><div class="game-heading">'+esc(e.title)+'</div><small>'+esc(details)+'</small>'+clipping+'</div><a class="result '+(win?'win':'')+'" target="_blank" rel="noopener noreferrer" title="Game source" href="'+esc(g.src)+'">'+esc(g.result)+icon('arrow-up-right',12)+'</a></div>';continue
  }
  const ix=e.key?recordByKey.get(e.key):undefined,a=art[ix];
  const g=e.game;
  const box=g&&scores?'<div class="match-result"><div><strong>'+esc(g.team+' vs. '+g.opponent)+'</strong><small>'+esc(ends([g.role,g.points!=null?g.points+' points':'',g.detail||'']))+'</small></div><a class="result '+(g.result.startsWith('Won')?'win':'')+'" target="_blank" rel="noopener noreferrer" title="Game source" href="'+esc(g.src)+'">'+esc(g.result)+icon('arrow-up-right',12)+'</a></div>':'';
  html+='<div class="life-row"><div class="sub">'+esc(ends([stamp,g?(g.sport||'Basketball'):e.kind,e.loc]))+'</div><div class="life-title">'+esc(e.title)+'</div><p>'+esc(e.text)+'</p>'+box;
  if(a)html+=b('artifact:'+ix,'<img loading="lazy" data-asset="'+a.img+'" alt=""><span>'+esc(a.title)+'</span>'+icon('chevron-right',16),'','row inset-record');
  if(e.who&&!e.expanded)html+=b('person:'+e.who,esc(P[e.who].name)+icon('chevron-right',13),'','family-go');
  if(e.src)html+=link(e.caption||(e.src.includes('ancestors.familysearch.org')?'FamilySearch profile':'View source'),e.src);
  html+='</div>'
 }
 return html||'<p class="sub summary">No entries match this search.</p>'
}
function lifeSection(p,all,extended=false){
 const kinds=unique(all.flatMap(e=>e.game?[e.kind,'Games']:[e.kind]));const periods=[...new Set(all.map(x=>x.y))];
 return '<section id="storyyears" class="profile-block"><div class="section-title"><h3>Life events</h3><span class="sub" id="matched">'+all.length+' events</span></div>'+
 '<div class="sub summary">Choose a year to see what else happened in the family. Some dates are approximate.</div>'+
 (nearFamily(p).size?'<label class="include-kin"><input type="checkbox" id="morekin"'+(extended?' checked':'')+'><span>Include relatives’ full timelines</span></label>':'')+
 '<div class="life-tools">'+field('lifesearch','Search the timeline')+'<select id="eventkind" aria-label="Filter personal timeline"><option>All events</option>'+(kinds.includes('Games')?'<option>Hide scores</option>':'')+''+kinds.map(k=>'<option>'+esc(k)+'</option>').join('')+'</select></div>'+
 (periods.some(Boolean)?'<div class="life-calendar">'+yearFilter('lifeyearfilter',all,p)+'<button id="resetLife" type="button" class="choice" hidden>'+icon('x',15)+'Clear filters</button></div>':'')+
 (periods.length>2?'<div class="year-jumps" id="year-jumps"></div>':'')+
 '<div id="profile-years"></div></section>'
}
function bindYears(p,all,restore){
 const field=$('#lifesearch'),kind=$('#eventkind'),selected=$('#lifeyearfilter'),clear=$('#resetLife');
 const kinToggle=$('#morekin');
 if(kinToggle)kinToggle.onchange=()=>{
  const extended=kinToggle.checked;
  const entries=extended?familyChronology(p):chronology(p);
  const state={query:field.value,kind:kind.value,year:selected?.value};
  $('#storyyears').outerHTML=lifeSection(p,entries,extended);
  bindYears(p,entries,state);
  $('#morekin')?.focus({preventScroll:true})
 };
 field.value=restore?.query||'';kind.value=restore?.kind||'All events';
 if(kind.selectedIndex<0)kind.selectedIndex=0;
 function update(){
  const y=selected?.value||'';
  const filtered=yearResults(all,y);
  const rows=filtered.filter(e=>(kind.value==='All events'||e.kind===kind.value||kind.value==='Games'&&e.game||kind.value==='Hide scores'&&e.kind!=='Games')&&matchEvents(e,field.value));
  $('#matched').textContent=yearCount(rows.length);
  if(clear)clear.hidden=!y&&!field.value&&kind.value==='All events';
  const blank=y&&y!=='0'&&!filtered.length?'<p class="empty-time">No dated entry for '+esc(first(p))+' in '+y+' has been found yet.</p>':'';
  const also=kind.value==='All events'&&!field.value?contextForYear(p,y,all):'';
  $('#profile-years').innerHTML=(blank||renderYears(p,rows,kind.value!=='Hide scores'))+also;
  const bar=$('#year-jumps');
  if(bar){
   const yrs=[...new Set(rows.map(e=>e.y))];
   bar.hidden=yrs.length<2;bar.innerHTML=yrs.map(y=>b('jump:life-'+y,y?String(y):'Undated')).join('')
  }
 }
 const sync=setupYear('lifeyearfilter',update,restore?.year);
 if(clear)clear.onclick=()=>{field.value='';kind.value='All events';selected.value='';sync();update()};
 field.oninput=kind.onchange=update;update()
}
function jump(id){
 const item=document.getElementById(id);
 if(!item||!panel.contains(item))return;
 const gap=$('#panel .bar').offsetHeight+($('#panel .quick-links')?.offsetHeight||0)+8;
 panel.scrollTo({top:item.getBoundingClientRect().top-panel.getBoundingClientRect().top+panel.scrollTop-gap,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
}

// One year selector for a life or the whole family. Years without recorded events remain selectable.
function yearFilter(name,rows,person){
 const dated=rows.map(r=>r.y).filter(y=>y>0);
 if(!dated.length)return '';
 const born=asYear(person?.born),died=asYear(person?.died),now=new Date().getFullYear();
 const spanEnd=died||(born&&now-born>=0&&now-born<105?now:0);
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
function matchEvents(row,q){
 return match([row.when,row.y||'undated',row.kind,row.rel,row.title,row.text,row.loc,row.game?.role,row.game?.opponent,row.game?.team,row.game?.result,row.who&&P[row.who]?.name].join(' '),q)
}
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
    const relationship=r?(p.uncertain||q.uncertain?'Possible ':'')+r.rel:'';
    return b('dated:'+i+'~'+yr,avatar(q)+'<span><strong>'+label(q)+'</strong><small>'+esc(ends([relationship,e.title,ev.length>1?'+'+(ev.length-1)+' more':'']))+'</small></span>'+icon('chevron-right',16),'','around-link')
  }).join('')+'</section>'
}
function openDated(s){
 const [id,yr]=s.split('~');
 profile(id);
 const el=$('#lifeyearfilter');
 if(el){el.value=yr;el.onchange()}
 jump('storyyears')
}
let globalEvents;
function calendarIndex(){
 if(globalEvents)return globalEvents;
 const items=[];
 for(const p of people){
  for(const e of chronology(p)){
   if(e.echo)continue;
   const type=e.game?'Games':e.title==='Birth'?'Births':(e.title==='Death'||e.title==='Approximate time of death')?'Deaths':e.kind==='Records'?'Records':'Stories';
   items.push({...e,id:p.id,type,person:[p.name,p.alias,p.maiden,...(p.aliases||[])].join(' ')})
  }
 }
 globalEvents=items.sort((a,b)=>a.sort-b.sort);
 return globalEvents
}
let globalYear='',globalQuery='';
function timeline(){
 const items=calendarIndex();
 page('<div class="timeline">'+heading('Through the years','Family timeline','',field('eventquery','Find a person, event or place'))+
  '<div class="time-heading">'+filteredBar(['All','Stories','Births','Deaths','Records','Games'],timelineType,'timeType')+yearFilter('globalyear',items)+'</div>'+
  '<div class="time-matches sub" role="status"></div><div id="events"></div></div>');
 const query=$('#eventquery'),yr=$('#globalyear');
 query.value=globalQuery;
 function update(){
  globalQuery=query.value;globalYear=yr.value;
  const rows=yearResults(items,globalYear).filter(e=>(timelineType==='All'||timelineType===e.type||timelineType==='Stories'&&e.game&&e.kind!=='Games')&&(!globalQuery||match(e.person,globalQuery)||matchEvents(e,globalQuery)));
  const count=unique(rows.map(e=>e.id)).length;
  $('.time-matches').innerHTML='<span>'+yearCount(rows.length)+' · '+count+(count===1?' person':' people')+'</span>'+((globalQuery||globalYear!==''||timelineType!=='All')?b('clearTime','Clear filters','x','choice'):'');
  $('#events').innerHTML=rows.map(e=>{
   const p=P[e.id],date=(e.inferred?'Around ':'')+displayDate(e.when);
   const details=ends([date&&date!==String(e.y)?date:'',e.type==='Births'||e.type==='Deaths'?'':e.title,e.loc,e.game&&e.kind!=='Games'?e.game.result:'']);
   return b('dated:'+e.id+'~'+e.y,'<div class="yr">'+(e.y||'Undated')+'</div><div class="story"><h3>'+label(p)+'</h3>'+(details?'<div class="date-note">'+esc(details)+'</div>':'')+esc(e.text)+'</div>','','event')
  }).join('')||'<p class="empty-time">No entries match these filters.</p>';
 }
 setupYear('globalyear',update,globalYear);
 query.oninput=update;update()
}
function clearTime(){
 globalYear=globalQuery='';timelineType='All';timeline()
}

const linkedPhotos=people.flatMap(p=>(p.externalPhotos||[]).map(x=>({...x,person:p.id,external:true,date:x.year,text:x.caption})));
function openPhotoLink(a,grid=false){
 const content='<span class="archive-heading">'+icon('images',20)+icon('arrow-up-right',18)+'</span><span class="kicker">'+esc(ends([a.date,grid?P[a.person].name:'']))+'</span><strong>'+esc(a.title)+'</strong><small>'+esc(a.credit)+'</small>';
 return '<a target="_blank" rel="noopener noreferrer" class="linked-picture" title="Open photograph at '+esc(a.credit)+'" href="'+esc(a.source)+'">'+content+'</a>'
}
function isPhoto(a){return a.type==='Photos'||a.photo===true}
const albumsByPerson=new Map();
function familyAlbum(p){
 if(albumsByPerson.has(p.id))return albumsByPerson.get(p.id);
 const circle=nearFamily(p),seen=new Set(),subjects=[];
 function add(id,rel){
  const photos=[...(recordIndex.get(id)||[]).filter(a=>isPhoto(a)&&!seen.has(a.img)),...linkedPhotos.filter(a=>a.person===id&&!seen.has(a.source))].sort((a,b)=>sortDate(a.date)-sortDate(b.date));
  if(!photos.length)return;
  for(const a of photos)seen.add(a.img||a.source);
  subjects.push({id,rel,images:photos})
 }
 add(p.id,'');
 for(const [id,{rel}] of circle)add(id,(p.uncertain||P[id].uncertain?'possible ':'')+rel);
 const album={subjects,all:subjects.flatMap(x=>x.images)};
 albumsByPerson.set(p.id,album);
 return album
}
function familyPictures(p,album,shot){
 if(!album.all.length)return '';
 const filter=album.subjects.length>1?'<div class="life-tools"><select id="picture-subject" aria-label="Filter pictures by relative"><option value="">All photographs ('+album.all.length+')</option>'+album.subjects.map(x=>'<option value="'+x.id+'">'+esc(P[x.id].name)+' ('+x.images.length+')</option>').join('')+'</select></div>':'';
 return '<section id="storypics" class="profile-block"><div class="album-print-heading"><h3>Family album</h3>'+b('printAlbum:'+p.id,'Print photos','printer','pill')+'</div><p class="sub summary">Pictures are grouped by relative. Select a picture for the full caption and source.</p>'+filter+
 album.subjects.map(({id,rel,images})=>'<section class="subject" data-subject="'+id+'">'+(rel?b('person:'+id,'<span>'+esc(P[id].name)+'<small>'+esc(rel)+'</small></span>'+icon('chevron-right',16),'','album-heading'):'<h4>'+esc(p.name)+'</h4>')+
 '<div class="photo-wall">'+images.map(a=>'<figure>'+shot(a)+'<figcaption>'+esc(a.text)+'</figcaption></figure>').join('')+'</div></section>').join('')+'</section>'
}
function bindAlbum(value=''){
 const select=$('#picture-subject');
 if(!select)return;
 select.value=value;
 select.onchange=()=>panel.querySelectorAll('[data-subject]').forEach(el=>el.hidden=!!select.value&&el.dataset.subject!==select.value);
 select.onchange()
}
function profile(id,push=true,restore=null){
 if(!P[id])return;
 if(current&&current!==id&&push)back.push({id:current,top:panel.scrollTop,query:$('#lifesearch')?.value,kind:$('#eventkind')?.value,year:$('#lifeyearfilter')?.value,expanded:$('#morekin')?.checked,subject:$('#picture-subject')?.value});
 current=id;const p=P[id],ref=me||root,role=kin(ref,id),rel=ref&&ref!==id,regular=chronology(p),all=restore?.expanded?familyChronology(p):regular;
 const album=familyAlbum(p),records=recordIndex.get(id)||[],imageItems=records.filter(x=>isPhoto(x)),others=records.filter(x=>!isPhoto(x));
 const recordButton=a=>b('artifact:'+recordByKey.get(a.key),'<img loading="lazy" data-asset="'+a.img+'" alt=""><span>'+esc(a.title)+'<small>'+esc(ends([a.date,a.city]))+'</small></span>'+icon('chevron-right',16),'','row inset-record');
 const shot=a=>a.external?openPhotoLink(a):b('album:'+recordByKey.get(a.key),'<img '+(a.alignLeft?'class="left-photo" ':'')+'loading="lazy" data-asset="'+a.img+'" alt="'+esc(a.title)+'"><span>'+esc((a.context?(a.contextLabel||'Group')+' · ':a.title.startsWith('Possible match')?'Possible · ':'')+(a.date||(a.context?'Undated':'Portrait')))+'</span>','','photo-tile',a.title);
 const pimages=photos[id]?imageItems.find(a=>a.img===photos[id].img):null;
 const face=pimages?b('artifact:'+recordByKey.get(pimages.key),avatar(p,'big'),'','profile-picture','Open portrait'):avatar(p,'big');
 let html='<section id="storyhead" class="center">'+face+'<h2>'+esc(p.name)+'</h2>'+flag(p)+'<div class="summary sub">'+esc(ends([p.born?'Born '+displayDate(p.born):'',p.place,p.died?'Died '+displayDate(p.died):'']))+(p.alias?'<br>'+esc(p.alias):p.maiden?'<br>Birth surname · '+esc(p.maiden):'')+'</div>'+
 (rel?'<div class="kinship">'+esc(role.charAt(0).toUpperCase()+role.slice(1))+' of '+esc(P[ref].name)+'</div>':'<div class="sub">'+(me?'Your viewpoint':root?'Tree center':'Guest view')+'</div>')+
 '<div class="actions">'+b('center:'+id,'Center tree','focus','pill solid')+b('allAt:'+id,'Find in Everyone','network','pill')+(rel?b('route:'+id,'Connection','route','pill'):b('compare:'+id,'Compare','route','pill'))+'</div></section>';
 const controls=[['storyhead','Biography'],['storyyears','Life events<span class="tab-count"> '+regular.length+'</span>'],...(album.all.length?[['storypics','Album<span class="tab-count"> '+album.all.length+'</span>']]:[]),['storyfamily','Family'],['storysources','Sources']];
 html+='<nav class="quick-links" aria-label="Profile sections">'+controls.map(([key,title])=>b('jump:'+key,title)).join('')+'</nav>';
 if(p.dateNote)html+='<div class="ev-note sub">'+esc(p.dateNote)+'</div>';
 if(p.note||p.uncertain)html+='<div class="ev-note sub">'+esc(p.note||'This possible identification is still being checked.')+'</div>';
 if(imageItems.length>=2){
  const firstShots=imageItems.slice().sort((a,c)=>(c.feature||0)-(a.feature||0));
  html+='<div class="snapshots">'+firstShots.map(shot).join('')+'</div>'
 }
 const chapters=p.chapters||[];
 const index=chapters.length>=3?'<div class="chapter-index"><select id="choose-chapter" aria-label="Jump to a biography chapter"><option value="">'+chapters.length+' chapters</option>'+chapters.map((c,n)=>'<option value="chapter-'+n+'">'+(n+1)+'. '+esc(c.title)+'</option>').join('')+'</select></div>':'';
 html+='<section class="bio"><div class="chapter-top"><h3>Biography</h3>'+index+'</div><div class="content">'+esc(p.bio).split(/\n+/).filter(Boolean).map(s=>'<p>'+s+'</p>').join('')+'</div>';
 for(const [n,section] of chapters.entries()){
  html+='<h4 id="chapter-'+n+'">'+esc(section.title)+'</h4><div class="content">'+section.text.split(/\n+/).filter(Boolean).map(s=>'<p>'+esc(s)+'</p>').join('')+'</div>';
  if(section.key&&recordByKey.has(section.key))html+=recordButton(art[recordByKey.get(section.key)])
 }
 if(p.familyHistory?.length)html+='<h4>Family history</h4><div class="content">'+p.familyHistory.map(s=>'<p>'+esc(s)+'</p>').join('')+'</div>';
 html+='</section>'+lifeSection(p,all,restore?.expanded);
 html+=familyPictures(p,album,shot);
 html+='<section id="storyfamily" class="profile-block"><div class="section-title"><h3>Family</h3>'+b('compare:'+id,'Compare people','route','choice')+'</div>';
 for(let [t,g] of groupsFor(p))if(g.length)html+='<h4>'+t+'</h4>'+g.map(i=>row(i,ends([t==='Siblings'&&half(id,i)?'Half-sibling':'',life(P[i]),P[i].place]))).join('');
 html+='</section><section id="storysources" class="profile-block">';
 if(others.length)html+='<h3>In the archive</h3>'+others.map(recordButton).join('');
 html+='<h3 class="source-title">Sources</h3>'+(p.family?'<p class="sub">Family recollections</p>':'')+p.sources.map(([l,u])=>u?link(l,u):'<p class="sub">'+esc(l)+'</p>').join('')+(photos[id]?link('Portrait credit',photos[id].origin):'')+
 '<p class="sub summary">Family events come from linked relatives’ profiles. Select a name in the timeline to review that person’s sources.</p>'+b('view:'+id,'Explore as '+esc(first(p)),'user-round','pill summary')+'</section>';
 openPanel(html);bindYears(p,all,restore);bindAlbum(restore?.subject);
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
 function update(){$('#hits').innerHTML=matching(input.value).filter(x=>x.id!==id).map(x=>row(x.id,ends([life(x),x.place]),'compareTo')).join('')||'<p class="sub">No matching person</p>'}
 input.oninput=update;input.onkeydown=e=>{if(e.key==='Enter')$('#hits button')?.click()};update();input.focus()
}
function connection(id,from=me||root){
 const ids=route(from,id),word=kin(from,id);
 modal('Family connection','<p class="summary">'+esc(P[id].name)+' · '+esc(word)+' of '+esc(P[from].name)+'</p><button type="button" class="pill solid pair-open" id="pair-open">'+icon('history',17)+'Compare timelines</button>'+ids.map((i,n)=> (n?'<div class="sub" style="margin-left:28px;border-left:1px solid var(--hair);padding:5px 14px">'+(P[ids[n-1]].parents.includes(i)?'Parent':P[ids[n-1]].children.includes(i)?'Child':P[ids[n-1]].sibs.includes(i)?half(ids[n-1],i)?'Half-sibling':'Sibling':esc(P[ids[n-1]].otherKin?.[i]||partnerRole(ids[n-1],i)))+'</div>':'')+row(i)).join('')+(current?b('compare:'+current,'Compare another person','route','pill summary'):''))
 const open=$('#pair-open');open.hidden=id===from;open.onclick=()=>together(from,id)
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
 const views='<div class="pair-views" role="group" aria-label="Group events">'+[['year','By year'],...(allowAge?[['age','By age']]:[]),['day','Same day']].map(([k,t])=>'<button type="button" data-view="'+k+'" aria-pressed="false">'+t+'</button>').join('')+'</div>';
 modal('Two lives','<div class="pair-main"><section class="pair-head">'+
 '<div class="pair-both">'+pair.map(avatarLink).join('')+'</div>'+
 '<div class="pair-modes">'+views+backBtn+'</div>'+
 '<div class="pair-controls">'+field('paired-search','Search both timelines')+'<select id="pair-period" aria-label="Select a period"></select></div>'+
 '<div class="pair-status"><span id="pair-count" role="status"></span><button type="button" id="resetpair">Clear filters</button></div></section>'+
 '<div class="sub" id="pair-help"></div><div id="pair-result"></div></div>');
 pop.className='two-lives';
 let mode=state.mode==='day'||(state.mode==='age'&&allowAge)?state.mode:'year',blocks,records=[];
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
 reset.onclick=()=>{input.value='';mode='year';index();input.focus({preventScroll:true})};
 results.onclick=ev=>{
  const el=ev.target.closest('[data-doc]');if(!el)return;
  const before={mode,q:input.value,period:period.value,y:scroll.scrollTop,doc:+el.dataset.doc,anchor:current};
  artifact(+el.dataset.doc,records);
  pop.addEventListener('close',()=>{
   if(!pop.open&&pop.className==='viewer'&&before.anchor===current&&current)together(from,id,before)
  },{once:true})
 };
 index(state.period);
 if(state.y!=null){
  results.querySelector('[data-doc="'+state.doc+'"]')?.focus({preventScroll:true});
  scroll.scrollTop=state.y
 }else $('#pair-route').focus({preventScroll:true})
}

const filteredBar=(a,x,key)=>'<div class="filters">'+a.map(n=>b(key+':'+n,n,'',n===x?'solid':'')).join('')+'</div>';
let archiveQuery='',recordList=[],onlyRecent=false;
const recentIds=new Set(DATA.updates?.records||[]);
function recentControl(){
 if(!recentIds.size)return '';
 const count=art.filter(x=>recentIds.has(x.key)&&isPhoto(x)).length;
 return '<div class="archive-additions"><button type="button" data-act="recentOnly" aria-pressed="'+onlyRecent+'"><span aria-hidden="true">'+icon('check',14)+'</span>Recently added</button><span class="sub">'+recentIds.size+' new items, including '+count+' photos</span></div>'
}
function archiveFilters(){
 const list=['All','Photos',...unique(art.map(x=>x.type)).filter(n=>n!=='Photos'),...(linkedPhotos.length?['Photo links']:[])];
 const mobile='<select id="mobile-kind" aria-label="More archive categories"><option disabled value="">More types</option>'+list.slice(2).map(k=>'<option>'+esc(k)+'</option>').join('')+'</select>';
 return '<div class="filters archive-types">'+list.map(k=>b('archiveType:'+k,k,'',archiveType===k?'solid':'')).join('')+mobile+'</div>'
}
function archive(){
 const total=art.length+linkedPhotos.length;
 page(heading(total+' items','Family archive','Open a record to see the original page and the people on it.',field('recordquery','Search by name, date or place'))+archiveFilters()+recentControl()+'<div class="record-count sub" role="status"></div><div class="archive"></div>');
 const menu=$('#mobile-kind');
 menu.value=['All','Photos'].includes(archiveType)?'':archiveType;
 menu.classList.toggle('solid',!!menu.value);
 menu.onchange=()=>{actions.archiveType(menu.value);$('#mobile-kind')?.focus({preventScroll:true})};
 const input=$('#recordquery');input.value=archiveQuery;
 input.oninput=()=>{
  archiveQuery=input.value;
  recordList=art.map((_,i)=>i).filter(i=>{
   const x=art[i];
   return (!onlyRecent||recentIds.has(x.key))&&(archiveType==='All'||archiveType===x.type||archiveType==='Photos'&&isPhoto(x))&&match([x.title,x.text,x.date,x.credit,x.city,...x.ids.flatMap(j=>[P[j].name,P[j].maiden,P[j].alias,...(P[j].aliases||[])])].join(' '),archiveQuery)
  });
  const extra=onlyRecent?[]:linkedPhotos.filter(x=>['Photo links','All','Photos'].includes(archiveType)&&match([P[x.person].name,P[x.person].maiden,x.date,x.title,x.caption,x.credit].join(' '),archiveQuery));
  if(onlyRecent&&archiveType==='All')recordList.sort((a,b)=>Number(isPhoto(art[b]))-Number(isPhoto(art[a])));
  const count=recordList.length+extra.length;
  $('.record-count').innerHTML=count===total?'':count+' of '+total+' items '+b('resetArchive','Clear filters','x','choice');
  $('.archive').innerHTML=recordList.map(i=>{
   const x=art[i];
   return b('artifact:'+i,'<img loading="lazy" data-asset="'+x.img+'" alt="'+esc(x.title)+'"><div class="kicker">'+esc(ends([x.date,x.city]))+'</div><h3>'+esc(x.title)+'</h3>','','artifact')
  }).join('')+extra.map(a=>openPhotoLink(a,true)).join('')||'<p>No records found. Try another spelling or date.</p>'
 };
 input.oninput()
}
let viewerIds=[];
function openAlbum(i){
 const filter=$('#picture-subject')?.value;
 const photos=familyAlbum(P[current]).subjects;
 const filtered=photos.filter(s=>!filter||s.id===filter).flatMap(s=>s.images.filter(a=>!a.external).map(a=>recordByKey.get(a.key)));
 const range=filtered.includes(i)?filtered:photos.flatMap(s=>s.images.filter(a=>!a.external).map(a=>recordByKey.get(a.key)));
 artifact(i,range)
}
function stepRecord(dir){
 const ids=viewerIds;
 artifact(ids[(ids.length+ids.indexOf(recordNumber)+dir)%ids.length],ids)
}
let pictureZoom,recordNumber;
async function shareRecord(){
 const a=art[recordNumber],bar=$('#viewer .share-note');
 if(!a?.ref||!bar)return;
 const url=location.origin+'/#r-'+a.ref;
 if(navigator.share){
  try{await navigator.share({title:'The Ancestors',url});return}
  catch(e){if(e.name==='AbortError')return}
 }
 if(!bar.isConnected)return;
 bar.hidden=false;
 try{
  await navigator.clipboard.writeText(url);
  bar.textContent='Link copied. Relatives will need the family code.';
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
 const picture=$('.picture'),notes=$('.notes'),initial=d3.zoomTransform(svg);
 const fitted=()=>{const t=d3.zoomTransform(svg);return Math.abs(t.k-initial.k)<.0001&&Math.abs(t.x-initial.x)<2&&Math.abs(t.y-initial.y)<2};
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
function labelsForRecord(a){
 const names=Object.keys(a.faces||{}).filter(id=>P[id]);
 if(!names.length)return '';
 return '<div class="sitter"><div class="kicker">'+icon('focus',16)+'Find in photo</div><div class="people-in-photo">'+names.map(id=>'<button type="button" aria-pressed="false" data-act="findFace:'+esc(id)+'">'+esc(P[id].name)+'</button>').join('')+'</div></div>'
}
function clearFace(){
 $('#sitter-frame')?.remove();
 pop.querySelectorAll('.sitter button').forEach(b=>b.setAttribute('aria-pressed','false'))
}
function findFace(id){
 const a=art[recordNumber],position=a?.faces?.[id],layer=$('#negative');
 if(!position||!layer)return;
 const btn=Array.from(pop.querySelectorAll('.sitter button')).find(el=>el.dataset.act==='findFace:'+id);
 if(btn?.getAttribute('aria-pressed')==='true'){clearFace();if(a.previewRegion&&a.region)locate();else pictureZoom();return}
 clearFace();btn?.setAttribute('aria-pressed','true');
 const [x,y,w,h]=position;
 const rect=document.createElementNS('http://www.w3.org/2000/svg','rect');
 for(const [key,val]of Object.entries({id:'sitter-frame',x:a.w*x,y:a.h*y,width:a.w*w,height:a.h*h,rx:Math.min(a.w*w,a.h*h)*.12,fill:'none',stroke:'#ffedb9','stroke-width':2.5,'vector-effect':'non-scaling-stroke','pointer-events':'none'}))rect.setAttribute(key,val);
 layer.appendChild(rect);
 const u=Math.min(1,2.1*w),v=Math.min(1,2.1*h);
 locate(false,[Math.max(0,Math.min(1-u,x+(w-u)/2)),Math.max(0,Math.min(1-v,y+(h-v)/2)),u,v])
}
function artifact(i,ids=null){
 viewerIds=ids||(tab==='archive'&&panel.hidden&&recordList.includes(i)?recordList:art.map((_,idx)=>idx));
 let a=art[i];recordNumber=i;
 pop.className='viewer';pop.innerHTML='<div id="viewer"><div class="picture"><span class="scan-status" '+(window.preparePrint?'':'hidden')+' role="status">Loading image…</span><svg class="canvas" id="photo"><g id="negative"><image data-asset="'+a.img+'" width="'+a.w+'" height="'+a.h+'"/></g></svg><div class="tools">'+b('prev','','chevron-left','square','Previous record')+b('picout','','minus','square','Zoom out')+b('picfit','','scan','square','Fit image')+b('picin','','plus','square','Zoom in')+b('next','','chevron-right','square','Next record')+'</div></div><div class="notes"><div class="bar"><span class="kicker">'+(viewerIds.indexOf(i)+1)+' / '+viewerIds.length+' · '+esc(a.type)+'</span><a class="save-scan" id="save-scan" title="Save original image" aria-label="Save original image" hidden>'+icon('download',17)+'<span>Save</span></a>'+(a.ref?b('shareRecord','','share-2','round share-record',isPhoto(a)?'Share photograph':'Share record'):'')+b('closepop','','x','round','Close')+'</div><div role="status" class="share-note" hidden></div><div class="inset"><div class="sub">'+esc(ends([a.date,a.city]))+'</div><h2>'+esc(a.title)+'</h2>'+labelsForRecord(a)+'<p>'+esc(a.text)+'</p>'+(a.region?b('locate',a.previewRegion?'Find photograph':'Find the family','focus','pill'):'')+(a.previewRegion&&a.region?b('picfit','Full page','scan','pill full-page'):'')+'<p class="sub">'+esc(a.credit)+'</p>'+link('View original source',a.url)+(a.ids.length?'<h4>On this record</h4>'+a.ids.filter(id=>P[id]).map(id=>row(id)).join(''):'')+'</div></div></div>';
 if(viewerIds===lookupRange)pop.querySelector('.notes .inset').insertAdjacentHTML('afterbegin',returnSearch());
 if(!pop.open)pop.showModal();pop.scrollTop=0;
 pictureZoom=viewport($('#photo'),$('#negative'),[0,0,a.w,a.h],0,[8,80]);
 if(a.previewRegion&&a.region)locate(true);
 bindPicture(i);
}
function locate(instant=false,bounds=null){
 if(!bounds)clearFace();
 const a=art[recordNumber],svg=$('#photo'),g=$('#negative');
 if(!a||!(bounds||a.region)||!svg||!g)return;
 const [x,y,w,h]=bounds||a.region,scale=Math.min((svg.clientWidth-10)/(w*a.w),(svg.clientHeight-70)/(h*a.h));
 let t=d3.zoomIdentity.translate(svg.clientWidth/2-(x+w/2)*scale*a.w,(svg.clientHeight-65)/2-(y+h/2)*scale*a.h).scale(scale);
 let target=d3.select(svg).interrupt();
 if(instant!==true&&!matchMedia('(prefers-reduced-motion: reduce)').matches)target=target.transition().duration(290);
 target.call(pictureZoom.behavior.transform,t)
}
let events=[];
for(let p of people){
 if(p.born&&year(p.born))events.push({id:p.id,y:+year(p.born),loc:p.place||'',text:(p.born.startsWith('c.')?'Born around this time':'Born')+(p.place?' in '+p.place:'')+'.',type:'Births'});
 for(let [y,l,d] of p.events)if(year(y)&&!(year(y)===year(p.born)&&/born|birth/i.test(d)))events.push({id:p.id,y:+year(y),loc:l,text:d,type:'Stories'});
 if(year(p.died))events.push({id:p.id,y:+year(p.died),loc:p.deathPlace||'',text:'Died '+p.died+'.',type:'Deaths'})
}
events.sort((a,b)=>a.y-b.y);
function places(){
 let coords=DATA.coords,locations=events.filter(e=>coords[e.loc]),start=locations[0]?.y||1900,end=locations.at(-1)?.y||2026;
 stage.innerHTML='<svg class="canvas" id="map" style="background:var(--water,#e3ebea)"><g id="land"></g><g id="marks"></g></svg><div class="hflex floating mapControl">'+b('play','','play','round','Play places through time')+'<input type="range" id="when" aria-label="Show events through year" min="'+start+'" max="'+end+'" value="'+end+'"><button id="through" data-act="allYears">All years</button>'+b('placeList','','list','round','List all places')+'</div>';
 let svg=$('#map'),w=svg.clientWidth,h=svg.clientHeight,dark=document.body.classList.contains('dark'),geo=d3.geoMercator().scale(235).translate([740,480]),path=d3.geoPath(geo),c=DATA.world,us=DATA.states;
 $('#land').innerHTML='<path d="'+path(topojson.feature(c,c.objects.land))+'" fill="var(--paper)"/><path d="'+path(topojson.mesh(c,c.objects.countries,(a,b)=>a!==b))+'" stroke="var(--hair)" vector-effect="non-scaling-stroke" fill="none"/><path d="'+path(topojson.mesh(us,us.objects.states,(a,b)=>a!==b))+'" stroke="var(--hair)" vector-effect="non-scaling-stroke" fill="none"/>';
 let xy=locations.map(e=>geo(coords[e.loc])),[x,X]=d3.extent(xy,p=>p[0]),[y,Y]=d3.extent(xy,p=>p[1]);
 let baseScale=Math.max(.15,Math.min((w-90)/(X-x+30),(h-335)/(Y-y+30))),base=d3.zoomIdentity.translate(w/2-(x+X)/2*baseScale,h/2+5-(y+Y)/2*baseScale).scale(baseScale);
 let trans=base;
 function update(){
 let yr=+$('#when').value;$('#through').textContent=yr===end?'All years':yr;let clusters=[];
 locations.forEach((e,i)=>{if(e.y>yr)return;let [u,v]=trans.apply(xy[i]);let f=clusters.find(m=>Math.hypot(m.u-u,m.v-v)<44);if(!f)clusters.push(f={u,v,items:[]});f.items.push(e)});
 let s='',seen=[];
 for(let [i,m] of clusters.entries()){
 let label=unique(m.items.map(e=>e.loc.split(',')[0])),title=label.length===1?label[0]:label[0]+' +'+(label.length-1),r=Math.min(23,12+Math.sqrt(m.items.length)*1.5);
 let overlap=seen.some(([u,v])=>Math.abs(u-m.u)<95&&Math.abs(v-m.v)<59);
 s+='<g class="pin" role="button" tabindex="0" aria-label="'+esc(title)+'" data-act="cluster:'+i+'" transform="translate('+m.u+','+m.v+')"><circle r="'+r+'" fill="#314e43" stroke="#fffdf7" stroke-width="2"/><text text-anchor="middle" fill="white" y="4" font-size="12">'+m.items.length+'</text>'+(!overlap?'<text y="'+(r+17)+'" text-anchor="middle" class="maptext">'+esc(title)+'</text>':'')+'</g>';seen.push([m.u,m.v])
 }
 $('#marks').innerHTML=s;stage.clusters=clusters;stage.placeList=events.filter(e=>e.y<=yr&&e.loc);
 }
 let zoom=d3.zoom().scaleExtent([.25,850]).on('zoom',e=>{trans=e.transform;$('#land').setAttribute('transform',trans);$('#zoom').textContent=Math.round(trans.k/baseScale*100)+'%';update()});
 let sel=d3.select(svg).call(zoom).call(zoom.transform,base);zoomApi=n=>n?sel.transition().call(zoom.scaleBy,n):sel.transition().call(zoom.transform,base);
 let input=$('#when');input.oninput=update;
 function stop(){clearInterval(timer);timer=null;$('[data-act="play"]').innerHTML=icon('play')}
 $('[data-act="play"]').onclick=()=>{if(timer){stop();return}if(+input.value===end)input.value=start;update();$('[data-act="play"]').innerHTML=icon('pause');let years=unique(locations.map(e=>e.y));timer=setInterval(()=>{input.value=years.find(y=>y>+input.value)||end;update();if(+input.value===end)stop()},650)};
 $('[data-act="allYears"]').onclick=()=>{stop();input.value=end;update()}
}
function placeList(items){
 let locs=unique(items.map(e=>e.loc)).sort();modal(locs.length===1?esc(locs[0]):'Places in family records','<p class="sub">Locations mark recorded events, including work and study. Some records identify only a state or country.</p>'+locs.map(l=>'<h4>'+esc(l)+'</h4>'+items.filter(e=>e.loc===l).map(e=>row(e.id,e.y+' · '+e.text)).join('')).join(''))
}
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
 DATA.narrative[121]+who(DATA.narrative[122])+DATA.narrative[123]+photo(DATA.narrative[124])+
 DATA.narrative[125]+who(DATA.narrative[126])+DATA.narrative[127]+who(DATA.narrative[128])+DATA.narrative[129]+photo(DATA.narrative[130])+
 DATA.narrative[131]+pair(DATA.narrative[132],DATA.narrative[133])+
 DATA.narrative[134]+who(DATA.narrative[135])+DATA.narrative[136]+photo(DATA.narrative[137])+
 DATA.narrative[138]+who(DATA.narrative[139])+DATA.narrative[140]+who(DATA.narrative[141])+DATA.narrative[142]+pair(DATA.narrative[143],DATA.narrative[144])+
 DATA.narrative[145]+who(DATA.narrative[146])+DATA.narrative[147]+
 DATA.narrative[148]+photo(DATA.narrative[149])+
 DATA.narrative[150]+photo(DATA.narrative[151])+
 DATA.narrative[152]+who(DATA.narrative[153])+DATA.narrative[154]+who(DATA.narrative[155])+DATA.narrative[156]+who(DATA.narrative[157])+DATA.narrative[158]+
 DATA.narrative[159]+who(DATA.narrative[160])+DATA.narrative[161]+who(DATA.narrative[162])+DATA.narrative[163]+who(DATA.narrative[164])+DATA.narrative[165]+photo(DATA.narrative[166])+
 DATA.narrative[167]+who(DATA.narrative[168])+DATA.narrative[169]+pair(DATA.narrative[170],DATA.narrative[171])+
 DATA.narrative[172]+
 DATA.narrative[173]+
 DATA.narrative[174]+who(DATA.narrative[175])+DATA.narrative[176]+who(DATA.narrative[177])+DATA.narrative[178]+photo(DATA.narrative[179])+
 DATA.narrative[180]+pair(DATA.narrative[181],DATA.narrative[182])+
 DATA.narrative[183]+who(DATA.narrative[184])+DATA.narrative[185]+pair(DATA.narrative[186],DATA.narrative[187])+
 DATA.narrative[188]+who(DATA.narrative[189])+DATA.narrative[190]+photo(DATA.narrative[191])+
 DATA.narrative[192]+
 DATA.narrative[193]+who(DATA.narrative[194])+DATA.narrative[195]+who(DATA.narrative[196])+DATA.narrative[197]+
 DATA.narrative[198]+who(DATA.narrative[199])+DATA.narrative[200]+who(DATA.narrative[201])+DATA.narrative[202]+
 DATA.narrative[203]+
 DATA.narrative[204]+who(DATA.narrative[205])+DATA.narrative[206]+who(DATA.narrative[207])+DATA.narrative[208]+photo(DATA.narrative[209])+
 DATA.narrative[210]+
 DATA.narrative[211]+photo(DATA.narrative[212])+
 DATA.narrative[213]+who(DATA.narrative[214])+DATA.narrative[215]+photo(DATA.narrative[216])+
 DATA.narrative[217]+photo(DATA.narrative[218])+
 DATA.narrative[219]+who(DATA.narrative[220])+DATA.narrative[221]+pair(DATA.narrative[222],DATA.narrative[223])+
 DATA.narrative[224]+who(DATA.narrative[225])+DATA.narrative[226]+who(DATA.narrative[227])+DATA.narrative[228]+pair(DATA.narrative[229],DATA.narrative[230])+
 DATA.narrative[231]+who(DATA.narrative[232])+DATA.narrative[233]+pair(DATA.narrative[234],DATA.narrative[235])+
 DATA.narrative[236]+pair(DATA.narrative[237],DATA.narrative[238])+
 DATA.narrative[239]+pair(DATA.narrative[240],DATA.narrative[241])+
 DATA.narrative[242]+who(DATA.narrative[243])+DATA.narrative[244]+photo(DATA.narrative[245])+
 DATA.narrative[246]+photo(DATA.narrative[247])+
 DATA.narrative[248]+pair(DATA.narrative[249],DATA.narrative[250])+
 DATA.narrative[251]+
 DATA.narrative[252]+photo(DATA.narrative[253])+
 DATA.narrative[254]+photo(DATA.narrative[255])+
 DATA.narrative[256]+pair(DATA.narrative[257],DATA.narrative[258])+
 DATA.narrative[259]+who(DATA.narrative[260])+DATA.narrative[261]+photo(DATA.narrative[262])+
 DATA.narrative[263]+who(DATA.narrative[264])+DATA.narrative[265]+
 DATA.narrative[266]+photo(DATA.narrative[267])+
 DATA.narrative[268]+who(DATA.narrative[269])+DATA.narrative[270]+who(DATA.narrative[271])+DATA.narrative[272]+pair(DATA.narrative[273],DATA.narrative[274])+
 DATA.narrative[275]+who(DATA.narrative[276])+DATA.narrative[277]+photo(DATA.narrative[278])+
 DATA.narrative[279]+who(DATA.narrative[280])+DATA.narrative[281]+who(DATA.narrative[282])+DATA.narrative[283]+photo(DATA.narrative[284])+
 DATA.narrative[285]+pair(DATA.narrative[286],DATA.narrative[287])+
 DATA.narrative[288]+pair(DATA.narrative[289],DATA.narrative[290])+
 DATA.narrative[291]+who(DATA.narrative[292])+DATA.narrative[293]+
 photo(DATA.narrative[294])+
 DATA.narrative[295]+photo(DATA.narrative[296])+
 DATA.narrative[297]+who(DATA.narrative[298])+DATA.narrative[299]+
 DATA.narrative[300]+photo(DATA.narrative[301])+
 DATA.narrative[302]+pair(DATA.narrative[303],DATA.narrative[304])+
 DATA.narrative[305]+who(DATA.narrative[306])+DATA.narrative[307]+
 DATA.narrative[308]+pair(DATA.narrative[309],DATA.narrative[310])+
 DATA.narrative[311]+
 DATA.narrative[312]+who(DATA.narrative[313])+DATA.narrative[314]+who(DATA.narrative[315])+DATA.narrative[316]+pair(DATA.narrative[317],DATA.narrative[318])+
 DATA.narrative[319]+pair(DATA.narrative[320],DATA.narrative[321])+
 DATA.narrative[322]+photo(DATA.narrative[323])+
 DATA.narrative[324]+who(DATA.narrative[325])+DATA.narrative[326]+pair(DATA.narrative[327],DATA.narrative[328])+
 DATA.narrative[329]+photo(DATA.narrative[330])+
 DATA.narrative[331]+who(DATA.narrative[332])+DATA.narrative[333]+who(DATA.narrative[334])+DATA.narrative[335]+pair(DATA.narrative[336],DATA.narrative[337])+
 DATA.narrative[338]+photo(DATA.narrative[339])+
 DATA.narrative[340]+who(DATA.narrative[341])+DATA.narrative[342]+who(DATA.narrative[343])+DATA.narrative[344]+pair(DATA.narrative[345],DATA.narrative[346])+pair(DATA.narrative[347],DATA.narrative[348])+
 DATA.narrative[349]+who(DATA.narrative[350])+DATA.narrative[351]+pair(DATA.narrative[352],DATA.narrative[353])+
 DATA.narrative[354]+photo(DATA.narrative[355])+
 DATA.narrative[356]+photo(DATA.narrative[357])+
 DATA.narrative[358]+photo(DATA.narrative[359])+
 DATA.narrative[360]+photo(DATA.narrative[361])+
 DATA.narrative[362]+pair(DATA.narrative[363],DATA.narrative[364])+
 DATA.narrative[365]+
 DATA.narrative[366]+photo(DATA.narrative[367])+DATA.narrative[368]+who(DATA.narrative[369])+DATA.narrative[370]+photo(DATA.narrative[371])+
 DATA.narrative[372]+photo(DATA.narrative[373])+
 DATA.narrative[374]+who(DATA.narrative[375])+DATA.narrative[376]+pair(DATA.narrative[377],DATA.narrative[378])+
 DATA.narrative[379]+who(DATA.narrative[380])+DATA.narrative[381]+pair(DATA.narrative[382],DATA.narrative[383])+
 DATA.narrative[384]+who(DATA.narrative[385])+DATA.narrative[386]+who(DATA.narrative[387])+DATA.narrative[388]+who(DATA.narrative[389])+DATA.narrative[390]+photo(DATA.narrative[391])+
 DATA.narrative[392]+who(DATA.narrative[393])+DATA.narrative[394]+photo(DATA.narrative[395])+
 DATA.narrative[396]+
 DATA.narrative[397]+who(DATA.narrative[398])+DATA.narrative[399]+who(DATA.narrative[400])+DATA.narrative[401]+photo(DATA.narrative[402])+
 DATA.narrative[403]+who(DATA.narrative[404])+DATA.narrative[405]+photo(DATA.narrative[406])+
 DATA.narrative[407]+who(DATA.narrative[408])+DATA.narrative[409]+who(DATA.narrative[410])+DATA.narrative[411]+photo(DATA.narrative[412])+
 DATA.narrative[413]+who(DATA.narrative[414])+DATA.narrative[415]+pair(DATA.narrative[416],DATA.narrative[417])+
 DATA.narrative[418]+pair(DATA.narrative[419],DATA.narrative[420])+
 DATA.narrative[421]+who(DATA.narrative[422])+DATA.narrative[423]+pair(DATA.narrative[424],DATA.narrative[425])+pair(DATA.narrative[426],DATA.narrative[427])+
 DATA.narrative[428]+pair(DATA.narrative[429],DATA.narrative[430])+
 DATA.narrative[431]+
 DATA.narrative[432]+who(DATA.narrative[433])+DATA.narrative[434]+photo(DATA.narrative[435])+
 DATA.narrative[436]+who(DATA.narrative[437])+DATA.narrative[438]+pair(DATA.narrative[439],DATA.narrative[440])+pair(DATA.narrative[441],DATA.narrative[442])+
 DATA.narrative[443]+
 DATA.narrative[444]+who(DATA.narrative[445])+DATA.narrative[446]+photo(DATA.narrative[447])+
 DATA.narrative[448]+photo(DATA.narrative[449])+
 DATA.narrative[450]+who(DATA.narrative[451])+DATA.narrative[452]+
 DATA.narrative[453]+who(DATA.narrative[454])+DATA.narrative[455]+photo(DATA.narrative[456])+
 DATA.narrative[457]+
 DATA.narrative[458]+who(DATA.narrative[459])+DATA.narrative[460]+photo(DATA.narrative[461])+
 DATA.narrative[462]+
 DATA.narrative[463]+who(DATA.narrative[464])+DATA.narrative[465]+photo(DATA.narrative[466])+
 DATA.narrative[467]+photo(DATA.narrative[468])+
 DATA.narrative[469]+who(DATA.narrative[470])+DATA.narrative[471]+photo(DATA.narrative[472])+
 DATA.narrative[473]+who(DATA.narrative[474])+DATA.narrative[475]+photo(DATA.narrative[476])+
 DATA.narrative[477]+pair(DATA.narrative[478],DATA.narrative[479])+
 DATA.narrative[480]+who(DATA.narrative[481])+DATA.narrative[482]+pair(DATA.narrative[483],DATA.narrative[484])+
 DATA.narrative[485]+
 DATA.narrative[486]+who(DATA.narrative[487])+DATA.narrative[488]+pair(DATA.narrative[489],DATA.narrative[490])+
 DATA.narrative[491]+photo(DATA.narrative[492])+
 DATA.narrative[493]+who(DATA.narrative[494])+DATA.narrative[495]+pair(DATA.narrative[496],DATA.narrative[497])+
 DATA.narrative[498]+
 DATA.narrative[499]+
 DATA.narrative[500]+who(DATA.narrative[501])+DATA.narrative[502]+pair(DATA.narrative[503],DATA.narrative[504])+
 DATA.narrative[505]+who(DATA.narrative[506])+DATA.narrative[507]+who(DATA.narrative[508])+DATA.narrative[509]+pair(DATA.narrative[510],DATA.narrative[511])+
 DATA.narrative[512]+who(DATA.narrative[513])+DATA.narrative[514]+photo(DATA.narrative[515])+
 DATA.narrative[516]+photo(DATA.narrative[517])+
 DATA.narrative[518]+who(DATA.narrative[519])+DATA.narrative[520]+pair(DATA.narrative[521],DATA.narrative[522])+
 DATA.narrative[523]+pair(DATA.narrative[524],DATA.narrative[525])+
 DATA.narrative[526]+who(DATA.narrative[527])+DATA.narrative[528]+who(DATA.narrative[529])+DATA.narrative[530]+
 DATA.narrative[531]+who(DATA.narrative[532])+DATA.narrative[533]+who(DATA.narrative[534])+DATA.narrative[535]+who(DATA.narrative[536])+DATA.narrative[537]+who(DATA.narrative[538])+DATA.narrative[539]+pair(DATA.narrative[540],DATA.narrative[541])+
 DATA.narrative[542]+pair(DATA.narrative[543],DATA.narrative[544])+
 DATA.narrative[545]+who(DATA.narrative[546])+DATA.narrative[547]+who(DATA.narrative[548])+DATA.narrative[549]+photo(DATA.narrative[550])+
 DATA.narrative[551]+pair(DATA.narrative[552],DATA.narrative[553])+
 DATA.narrative[554]+photo(DATA.narrative[555])+
 DATA.narrative[556]+who(DATA.narrative[557])+DATA.narrative[558]+who(DATA.narrative[559])+DATA.narrative[560]+
 DATA.narrative[561]+photo(DATA.narrative[562])+
 DATA.narrative[563]+photo(DATA.narrative[564])+
 DATA.narrative[565]+who(DATA.narrative[566])+DATA.narrative[567]+who(DATA.narrative[568])+DATA.narrative[569]+
 DATA.narrative[570]+who(DATA.narrative[571])+DATA.narrative[572]+pair(DATA.narrative[573],DATA.narrative[574])+
 DATA.narrative[575]+who(DATA.narrative[576])+DATA.narrative[577]+
 DATA.narrative[578]+who(DATA.narrative[579])+DATA.narrative[580]+who(DATA.narrative[581])+DATA.narrative[582]+who(DATA.narrative[583])+DATA.narrative[584]+pair(DATA.narrative[585],DATA.narrative[586])+
 DATA.narrative[587]+who(DATA.narrative[588])+DATA.narrative[589]+who(DATA.narrative[590])+DATA.narrative[591]+photo(DATA.narrative[592])+
 DATA.narrative[593]+who(DATA.narrative[594])+DATA.narrative[595]+photo(DATA.narrative[596])+
 DATA.narrative[597]+who(DATA.narrative[598])+DATA.narrative[599]+who(DATA.narrative[600])+DATA.narrative[601]+photo(DATA.narrative[602])+
 DATA.narrative[603]+who(DATA.narrative[604])+DATA.narrative[605]+pair(DATA.narrative[606],DATA.narrative[607])+
 DATA.narrative[608]+who(DATA.narrative[609])+DATA.narrative[610]+who(DATA.narrative[611])+DATA.narrative[612]+who(DATA.narrative[613])+DATA.narrative[614]+pair(DATA.narrative[615],DATA.narrative[616])+
 DATA.narrative[617]+
 DATA.narrative[618]+who(DATA.narrative[619])+DATA.narrative[620]+photo(DATA.narrative[621])+
 DATA.narrative[622]+who(DATA.narrative[623])+DATA.narrative[624]+
 DATA.narrative[625]+who(DATA.narrative[626])+DATA.narrative[627]+pair(DATA.narrative[628],DATA.narrative[629])+
 DATA.narrative[630]+who(DATA.narrative[631])+DATA.narrative[632]+photo(DATA.narrative[633])+
 DATA.narrative[634]+who(DATA.narrative[635])+DATA.narrative[636]+pair(DATA.narrative[637],DATA.narrative[638])+
 DATA.narrative[639]+pair(DATA.narrative[640],DATA.narrative[641])+
 DATA.narrative[642]+who(DATA.narrative[643])+DATA.narrative[644]+who(DATA.narrative[645])+DATA.narrative[646]+who(DATA.narrative[647])+DATA.narrative[648]+who(DATA.narrative[649])+DATA.narrative[650]+photo(DATA.narrative[651])+
 DATA.narrative[652]+
 DATA.narrative[653]+who(DATA.narrative[654])+DATA.narrative[655]+pair(DATA.narrative[656],DATA.narrative[657])+
 DATA.narrative[658]+who(DATA.narrative[659])+DATA.narrative[660]+
 DATA.narrative[661]+who(DATA.narrative[662])+DATA.narrative[663]+photo(DATA.narrative[664])+
 DATA.narrative[665]+
 DATA.narrative[666]+who(DATA.narrative[667])+DATA.narrative[668]+who(DATA.narrative[669])+DATA.narrative[670]+pair(DATA.narrative[671],DATA.narrative[672])+
 DATA.narrative[673]+who(DATA.narrative[674])+DATA.narrative[675]+who(DATA.narrative[676])+DATA.narrative[677]+pair(DATA.narrative[678],DATA.narrative[679])+
 DATA.narrative[680]+
 DATA.narrative[681]+who(DATA.narrative[682])+DATA.narrative[683]+who(DATA.narrative[684])+DATA.narrative[685]+who(DATA.narrative[686])+DATA.narrative[687]+photo(DATA.narrative[688])+
 DATA.narrative[689]+who(DATA.narrative[690])+DATA.narrative[691]+who(DATA.narrative[692])+DATA.narrative[693]+photo(DATA.narrative[694])+
 DATA.narrative[695]+photo(DATA.narrative[696])+
 DATA.narrative[697]+who(DATA.narrative[698])+DATA.narrative[699]+pair(DATA.narrative[700],DATA.narrative[701])+
 DATA.narrative[702]+who(DATA.narrative[703])+DATA.narrative[704]+who(DATA.narrative[705])+DATA.narrative[706]+photo(DATA.narrative[707])+
 DATA.narrative[708]+
 DATA.narrative[709]+pair(DATA.narrative[710],DATA.narrative[711])+
 DATA.narrative[712]+who(DATA.narrative[713])+DATA.narrative[714]+who(DATA.narrative[715])+DATA.narrative[716]+who(DATA.narrative[717])+DATA.narrative[718]+who(DATA.narrative[719])+DATA.narrative[720]+photo(DATA.narrative[721])+
 DATA.narrative[722]+pair(DATA.narrative[723],DATA.narrative[724])+
 DATA.narrative[725]+who(DATA.narrative[726])+DATA.narrative[727]+who(DATA.narrative[728])+DATA.narrative[729]+who(DATA.narrative[730])+DATA.narrative[731]+who(DATA.narrative[732])+DATA.narrative[733]+pair(DATA.narrative[734],DATA.narrative[735])+
 DATA.narrative[736]+photo(DATA.narrative[737])+
 DATA.narrative[738]+pair(DATA.narrative[739],DATA.narrative[740])+
 DATA.narrative[741]+who(DATA.narrative[742])+DATA.narrative[743]+pair(DATA.narrative[744],DATA.narrative[745])+
 DATA.narrative[746]+who(DATA.narrative[747])+DATA.narrative[748]+who(DATA.narrative[749])+DATA.narrative[750]+pair(DATA.narrative[751],DATA.narrative[752])+
 DATA.narrative[753]+who(DATA.narrative[754])+DATA.narrative[755]+photo(DATA.narrative[756])+
 DATA.narrative[757]+who(DATA.narrative[758])+DATA.narrative[759]+who(DATA.narrative[760])+DATA.narrative[761]+pair(DATA.narrative[762],DATA.narrative[763])+
 DATA.narrative[764]+pair(DATA.narrative[765],DATA.narrative[766])+
 DATA.narrative[767]+pair(DATA.narrative[768],DATA.narrative[769])+
 DATA.narrative[770]+who(DATA.narrative[771])+DATA.narrative[772]+pair(DATA.narrative[773],DATA.narrative[774])+
 DATA.narrative[775]+pair(DATA.narrative[776],DATA.narrative[777])+
 DATA.narrative[778]+pair(DATA.narrative[779],DATA.narrative[780])+
 DATA.narrative[781]+who(DATA.narrative[782])+DATA.narrative[783]+pair(DATA.narrative[784],DATA.narrative[785])+
 DATA.narrative[786]+pair(DATA.narrative[787],DATA.narrative[788])+
 DATA.narrative[789]+who(DATA.narrative[790])+DATA.narrative[791]+pair(DATA.narrative[792],DATA.narrative[793])+
 DATA.narrative[794]+photo(DATA.narrative[795])+
 DATA.narrative[796]+pair(DATA.narrative[797],DATA.narrative[798])+
 DATA.narrative[799]+who(DATA.narrative[800])+DATA.narrative[801]+who(DATA.narrative[802])+DATA.narrative[803]+who(DATA.narrative[804])+DATA.narrative[805]+who(DATA.narrative[806])+DATA.narrative[807]+pair(DATA.narrative[808],DATA.narrative[809])+
 DATA.narrative[810]+who(DATA.narrative[811])+DATA.narrative[812]+photo(DATA.narrative[813])+
 DATA.narrative[814]+who(DATA.narrative[815])+DATA.narrative[816]+photo(DATA.narrative[817])+
 DATA.narrative[818]+
 DATA.narrative[819]+pair(DATA.narrative[820],DATA.narrative[821])+
 DATA.narrative[822]+who(DATA.narrative[823])+DATA.narrative[824]+photo(DATA.narrative[825])+
 DATA.narrative[826]+who(DATA.narrative[827])+DATA.narrative[828]+who(DATA.narrative[829])+DATA.narrative[830]+who(DATA.narrative[831])+DATA.narrative[832]+photo(DATA.narrative[833])+
 DATA.narrative[834]+photo(DATA.narrative[835])+
 DATA.narrative[836]+who(DATA.narrative[837])+DATA.narrative[838]+photo(DATA.narrative[839])+
 DATA.narrative[840]+who(DATA.narrative[841])+DATA.narrative[842]+photo(DATA.narrative[843])+
 DATA.narrative[844]+who(DATA.narrative[845])+DATA.narrative[846]+photo(DATA.narrative[847])+
 DATA.narrative[848]+who(DATA.narrative[849])+DATA.narrative[850]+who(DATA.narrative[851])+DATA.narrative[852]+pair(DATA.narrative[853],DATA.narrative[854])+
 DATA.narrative[855]+who(DATA.narrative[856])+DATA.narrative[857]+photo(DATA.narrative[858])+
 DATA.narrative[859]+who(DATA.narrative[860])+DATA.narrative[861]+who(DATA.narrative[862])+DATA.narrative[863]+pair(DATA.narrative[864],DATA.narrative[865])+
 DATA.narrative[866]+who(DATA.narrative[867])+DATA.narrative[868]+who(DATA.narrative[869])+DATA.narrative[870]+who(DATA.narrative[871])+DATA.narrative[872]+pair(DATA.narrative[873],DATA.narrative[874])+
 DATA.narrative[875]+who(DATA.narrative[876])+DATA.narrative[877]+who(DATA.narrative[878])+DATA.narrative[879]+who(DATA.narrative[880])+DATA.narrative[881]+pair(DATA.narrative[882],DATA.narrative[883])+photo(DATA.narrative[884])+
 DATA.narrative[885]+who(DATA.narrative[886])+DATA.narrative[887]+who(DATA.narrative[888])+DATA.narrative[889]+photo(DATA.narrative[890])+
 DATA.narrative[891]+who(DATA.narrative[892])+DATA.narrative[893]+who(DATA.narrative[894])+DATA.narrative[895]+pair(DATA.narrative[896],DATA.narrative[897])+pair(DATA.narrative[898],DATA.narrative[899])+
 DATA.narrative[900]+who(DATA.narrative[901])+DATA.narrative[902]+who(DATA.narrative[903])+DATA.narrative[904]+pair(DATA.narrative[905],DATA.narrative[906])+
 DATA.narrative[907]+who(DATA.narrative[908])+DATA.narrative[909]+pair(DATA.narrative[910],DATA.narrative[911])+pair(DATA.narrative[912],DATA.narrative[913])+
 DATA.narrative[914]+who(DATA.narrative[915])+DATA.narrative[916]+who(DATA.narrative[917])+DATA.narrative[918]+pair(DATA.narrative[919],DATA.narrative[920])+
 DATA.narrative[921]+who(DATA.narrative[922])+DATA.narrative[923]+who(DATA.narrative[924])+DATA.narrative[925]+pair(DATA.narrative[926],DATA.narrative[927])+pair(DATA.narrative[928],DATA.narrative[929])+
 DATA.narrative[930]+photo(DATA.narrative[931])+DATA.narrative[932]+photo(DATA.narrative[933])+
 DATA.narrative[934]+who(DATA.narrative[935])+DATA.narrative[936]+
 DATA.narrative[937]+who(DATA.root)+DATA.narrative[938]+
 DATA.narrative[939]+who(DATA.narrative[940])+DATA.narrative[941]+photo(DATA.narrative[942])+
 DATA.narrative[943]+pair(DATA.narrative[944],DATA.narrative[945])+
 DATA.narrative[946]+pair(DATA.narrative[947],DATA.narrative[948])+
 DATA.narrative[949]+photo(DATA.narrative[950])+
 DATA.narrative[951]+pair(DATA.narrative[952],DATA.narrative[953])+
 DATA.narrative[954]+pair(DATA.narrative[955],DATA.narrative[956])+
 DATA.narrative[957]+photo(DATA.narrative[958])+
 DATA.narrative[959]+who(DATA.narrative[960])+DATA.narrative[961]+pair(DATA.narrative[962],DATA.narrative[963])+
 DATA.narrative[964]+pair(DATA.narrative[965],DATA.narrative[966])+
 DATA.narrative[967]+photo(DATA.narrative[968])+
 DATA.narrative[969]+photo(DATA.narrative[970])+
 DATA.narrative[971]+photo(DATA.narrative[972])+
 DATA.narrative[973]+who(DATA.narrative[974])+DATA.narrative[975]+pair(DATA.narrative[976],DATA.narrative[977])+
 DATA.narrative[978]+pair(DATA.narrative[979],DATA.narrative[980])+
 DATA.narrative[981]+pair(DATA.narrative[982],DATA.narrative[983])+
 DATA.narrative[984]+who(DATA.narrative[985])+DATA.narrative[986]+photo(DATA.narrative[987])+
 DATA.narrative[988]+
 DATA.narrative[989]+pair(DATA.narrative[990],DATA.narrative[991])+
 DATA.narrative[992]+who(DATA.narrative[993])+DATA.narrative[994]+pair(DATA.narrative[995],DATA.narrative[996])+
 DATA.narrative[997]+pair(DATA.narrative[998],DATA.narrative[999])+
 DATA.narrative[1000]+photo(DATA.narrative[1001])+
 DATA.narrative[1002]+who(DATA.narrative[1003])+DATA.narrative[1004]+pair(DATA.narrative[1005],DATA.narrative[1006])+
 DATA.narrative[1007]+photo(DATA.narrative[1008])+
 DATA.narrative[1009]+pair(DATA.narrative[1010],DATA.narrative[1011])+
 DATA.narrative[1012]+who(DATA.narrative[1013])+DATA.narrative[1014]+pair(DATA.narrative[1015],DATA.narrative[1016])+
 DATA.narrative[1017]+who(DATA.narrative[1018])+DATA.narrative[1019]+pair(DATA.narrative[1020],DATA.narrative[1021])+
 DATA.narrative[1022]+
 DATA.narrative[1023]+pair(DATA.narrative[1024],DATA.narrative[1025])+
 DATA.narrative[1026]+pair(DATA.narrative[1027],DATA.narrative[1028])+
 DATA.narrative[1029]+
 DATA.narrative[1030]+pair(DATA.narrative[1031],DATA.narrative[1032])+
 DATA.narrative[1033]+
 DATA.narrative[1034]+photo(DATA.narrative[1035])+
 DATA.narrative[1036]+photo(DATA.narrative[1037])+
 DATA.narrative[1038]+pair(DATA.narrative[1039],DATA.narrative[1040])+
 DATA.narrative[1041]+pair(DATA.narrative[1042],DATA.narrative[1043])+
 DATA.narrative[1044]+photo(DATA.narrative[1045])+
 DATA.narrative[1046]+pair(DATA.narrative[1047],DATA.narrative[1048])+
 DATA.narrative[1049]+who(DATA.narrative[1050])+DATA.narrative[1051]+who(DATA.narrative[1052])+DATA.narrative[1053]+
 DATA.narrative[1054]+photo(DATA.narrative[1055])+
 DATA.narrative[1056]+pair(DATA.narrative[1057],DATA.narrative[1058])+
 DATA.narrative[1059]+photo(DATA.narrative[1060])+
 DATA.narrative[1061]+who(DATA.narrative[1062])+DATA.narrative[1063]+
 DATA.narrative[1064]+who(DATA.narrative[1065])+DATA.narrative[1066]+photo(DATA.narrative[1067])+
 DATA.narrative[1068]+who(DATA.narrative[1069])+DATA.narrative[1070]+who(DATA.narrative[1071])+DATA.narrative[1072]+photo(DATA.narrative[1073])+
 DATA.narrative[1074]+photo(DATA.narrative[1075])+
 DATA.narrative[1076]+pair(DATA.narrative[1077],DATA.narrative[1078])+
 DATA.narrative[1079]+photo(DATA.narrative[1080])+
 DATA.narrative[1081]+photo(DATA.narrative[1082])+
 DATA.narrative[1083]+
 DATA.narrative[1084]+pair(DATA.narrative[1085],DATA.narrative[1086])+
 DATA.narrative[1087]+pair(DATA.narrative[1088],DATA.narrative[1089])+
 DATA.narrative[1090]+photo(DATA.narrative[1091])+
 DATA.narrative[1092]+photo(DATA.narrative[1093])+
 DATA.narrative[1094]+pair(DATA.narrative[1095],DATA.narrative[1096])+
 DATA.narrative[1097]+pair(DATA.narrative[1098],DATA.narrative[1099])+
 DATA.narrative[1100] +
 DATA.narrative[1101]+pair(DATA.narrative[1102],DATA.narrative[1103])+
 DATA.narrative[1104]+photo(DATA.narrative[1105])+
 DATA.narrative[1106]+pair(DATA.narrative[1107],DATA.narrative[1108])+
 DATA.narrative[1109]+photo(DATA.narrative[1110])+
 DATA.narrative[1111]+who(DATA.narrative[1112])+DATA.narrative[1113]+photo(DATA.narrative[1114])+
 DATA.narrative[1115]+who(DATA.narrative[1116])+DATA.narrative[1117]+photo(DATA.narrative[1118])+
 DATA.narrative[1119]+pair(DATA.narrative[1120],DATA.narrative[1121])+
 DATA.narrative[1122]+photo(DATA.narrative[1123])+
 DATA.narrative[1124]+pair(DATA.narrative[1125],DATA.narrative[1126])+
 DATA.narrative[1127]+
 DATA.narrative[1128]+pair(DATA.narrative[1129],DATA.narrative[1130])+
 DATA.narrative[1131]+
 DATA.narrative[1132]+photo(DATA.narrative[1133])+
 DATA.narrative[1134]+
 DATA.narrative[1135]+
 DATA.narrative[1136]
}
function recordGuide(){
 let grouped=unique(art.map(a=>a.type)).sort((x,y)=>x.localeCompare(y));
 return DATA.narrative[1137]+
 grouped.map(kind=>DATA.narrative[1138]+esc(kind)+DATA.narrative[1139]+art.filter(a=>a.type===kind).sort((a,b)=>sortDate(a.date)-sortDate(b.date)).map(a=>DATA.narrative[1140]+a.key+DATA.narrative[1141]+(a.url?link(a.title,a.url):esc(a.title))+DATA.narrative[1142]+esc(ends([a.date,a.city,a.credit]))+DATA.narrative[1143]).join(DATA.narrative[1144])+DATA.narrative[1145]).join(DATA.narrative[1146])+DATA.narrative[1147]
}
const codeNumber=n=>String(n).padStart(2,DATA.narrative[1148]);
function book(){
 stage.innerHTML='<div class="page">'+bookHtml()+'</div>';
 const book=$('.book'),contents=book.querySelector('#book-contents');
 book.querySelector('.book-resources').innerHTML=recordGuide();
 const titles=[...book.querySelectorAll('h2')];titles.forEach((x,i)=>x.id='book-chapter-'+i);
 contents.innerHTML='<div class="kicker">Contents</div><div class="book-list">'+titles.map((x,i)=>b('read:'+i,'<span>'+codeNumber(i+1)+'</span>'+esc(x.textContent))).join('')+'</div>';
 const frame=$('#stage .page');
 frame.insertAdjacentHTML('beforeend',b('read:top','Contents','book-open','pill book-return'));
 frame.onscroll=()=>{$('.book-return').classList.toggle('on',frame.scrollTop>contents.offsetTop+contents.offsetHeight)}
}
function readChapter(i){
 const frame=$('#stage .page'),heading=i==='top'?$('#book-contents'):$('#book-chapter-'+i);
 if(heading&&frame)frame.scrollTo({top:Math.max(0,heading.getBoundingClientRect().top-frame.getBoundingClientRect().top+frame.scrollTop-18),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
}
function printedAlbum(images,id='',standalone=false){
 const seen=new Set();
 const pages=images.filter(item=>{
  const ref=item.img||item.source;
  if(!ref||seen.has(ref))return false;
  seen.add(ref);return true
 }).sort((a,b)=>(year(a.date)?sortDate(a.date):Infinity)-(year(b.date)?sortDate(b.date):Infinity));
 if(!pages.length)return '';
 const title=id?P[id].name+' · Photographs':'Family photographs';
 let html='<section class="album-print '+(standalone?'album-only':'')+'" id="photographs"><h2>'+esc(title)+'</h2><p class="album-intro">'+pages.length+' '+(pages.length===1?'picture':'pictures')+' in date order. Open a credit to visit its source. Group photographs are labeled where individual names are missing.</p>';
 const figure=item=>{
  const caption=esc(item.text||item.caption);
  const credit=esc(item.credit||'View source');
  const content=item.img?'<img class="album-paper-picture" data-asset="'+item.img+'" alt="'+esc(item.title)+'">':'<div class="album-remote">'+icon('images',26)+'<br>View at the original archive</div>';
  const href=item.url||item.source;
  return '<figure>'+content+'<figcaption><small>'+esc(ends([item.date,item.city,item.context?(item.contextLabel||'Group photograph'):'']))+'</small><h4>'+esc(item.title)+'</h4><div>'+caption+'</div><footer>'+(href?'<a href="'+esc(href)+'">'+credit+'</a>':credit)+'</footer></figcaption></figure>'
 };
 for(let i=0;i<pages.length;i+=2)html+='<div class="album-pair">'+pages.slice(i,i+2).map(figure).join('')+'</div>';
 return html+'</section>'
}
function printPictures(id=''){
 if(pop.open)pop.close();
 const chosen=$('#picture-subject')?.value;
 const items=id?familyAlbum(P[id]).subjects.filter(row=>!chosen||row.id===chosen).flatMap(row=>row.images):[...art.filter(isPhoto),...linkedPhotos];
 if(!items.length){notify('There are no pictures to print.');return}
 const lead=chosen||(!id?'':familyAlbum(P[id]).subjects.length===1?familyAlbum(P[id]).subjects[0].id:'');
 $('#printing').innerHTML='<div class="folio">'+printedAlbum(items,lead,true)+'</div>';
 return output()
}

function showEditions(){
 const mb=x=>Math.max(.1,Math.round(x/104857.6)/10);
 modal('Family PDFs','<p class="summary sub">These files include private family information. Keep saved copies within the family.</p>'+
 DATA.editions.map((a,i)=>b('pdf:'+i,'<span>'+esc(a.title)+'<small>'+esc(a.desc)+'</small><small>'+a.pages.toLocaleString()+(a.pages===1?' page':' pages')+' · '+mb(a.size)+' MB</small></span>'+icon('download',17),a.ic,'row')).join('')+
 b('print','Print options','printer','pill'))
}
async function downloadEdition(index){
 const doc=DATA.editions[index];
 if(!doc||!window.fetchEdition)return;
 modal(esc(doc.title),'<div class="pdf-result"><p class="summary" role="status" id="pdf-state">Opening private copy…</p><progress aria-label="Downloading PDF" value="0" max="100"></progress><div id="pdf-file"></div></div>'+b('editions','Other editions','chevron-left','choice'));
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
  link.click();
  const cleanup=()=>{setTimeout(()=>URL.revokeObjectURL(url),60000)};
  pop.addEventListener('close',cleanup,{once:true})
 }catch(e){
  if(!state.isConnected||request.signal.aborted)return;
  request.abort();progress.remove();state.textContent='The PDF didn’t finish downloading. Check your connection and try again.';
  file.innerHTML=b('pdf:'+index,'Try again','download','pill')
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
 let intro='<div class="register-top">'+(photos[p.id]?avatar(p):'')+'<div><div class="running-label">'+(p.uncertain?'Possible match':'Family register')+'</div><h2>'+esc(p.name)+'</h2><div class="register-meta">'+esc(ends([p.born?'Born '+displayDate(p.born):'',p.place,p.died?'Died '+displayDate(p.died):'',p.deathPlace]))+'</div></div></div>';
 let also=unique([...(p.alias||'').split(' · '),...(p.aliases||[])]).filter(a=>a&&a!==p.name);
 if(also.length)intro+='<div class="register-alias">'+esc(also.join(' · '))+'</div>';
 if(p.note||p.dateNote)intro+='<aside>'+esc([p.note,p.dateNote].filter(Boolean).join(' '))+'</aside>';
 let story=paragraphs(p.bio)+(p.chapters||[]).map(x=>'<h3>'+esc(x.title)+'</h3>'+paragraphs(x.text)).join('')+
 (p.familyHistory?.length?'<h3>Family history</h3>'+p.familyHistory.map(s=>paragraphs(s)).join(''):'');
 let relations=groupsFor(p).filter(([_k,ids])=>ids.length);
 let relatives=relations.length?'<div class="register-links">'+relations.map(([key,ids])=>'<div><strong>'+key+'</strong> '+ids.map(i=>bookName(i,single)+(key==='Siblings'&&half(p.id,i)?' (half)':'')).join(', ')+'</div>').join('')+'</div>':'';
 const timeline=full?chronology(p).filter(e=>e.kind!=='Games'):[];
 let periods='',lastperiod='',yr=0;
 if(timeline.length){
  periods='<h3 class="journal-title">Life events</h3>';
  for(const e of timeline){
   const item=e.key?art[recordByKey.get(e.key)]:null,src=e.src||item?.url;
   const label='<b>'+esc(e.title)+'</b>';
   let relation=e.who&&!single?'<a href="#page-'+e.who+'">'+esc(P[e.who].name)+'</a>':'';
   if(e.period&&lastperiod!==e.period)periods+='<div class="print-period">'+esc(e.period)+'</div>';
   lastperiod=e.period;
   let stamp=(e.inferred?'Around ':'')+displayDate(e.when||'');
   periods+='<div class="journal-line"><span class="when">'+(yr===e.y&&stamp===String(e.y)?'':esc(stamp))+'</span><div><div class="place">'+esc(ends([e.kind,e.loc]))+'</div>'+(src?'<a href="'+esc(src)+'">'+label+'</a>':label)+'<div>'+esc(e.text)+'</div>'+relation+'</div></div>';
   yr=e.y
  }
 }
 const citations=unique([...(p.externalPhotos||[]).map(a=>'<a href="'+esc(a.source)+'">'+esc(ends([a.title,a.year,a.credit]))+'</a>'),...(p.family?['Family recollections']:[]),...p.sources.map(([t,url])=>url?'<a href="'+esc(url)+'">'+esc(t)+'</a>':esc(t)),...((recordIndex.get(p.id)||[]).map(a=>'<a href="'+esc(a.url)+'">'+esc(ends([a.title,a.date]))+'</a>'))]);
 const refs=citations.length?'<div class="register-sources"><h3>Sources and records</h3>'+citations.join(' · ')+'</div>':'';
 const compact=(!full&&story.length+relatives.length+intro.length<1900)||full&&timeline.length<=3&&story.length<830;
 return '<article class="register-entry '+(compact?'keep':'')+'" id="page-'+p.id+'">'+intro+story+relatives+periods+refs+'</article>'
}
function scoreRegister(p){
 let team='',rows='';
 for(const g of p.games){
  const role=g.teamOnly!=null?'College seasons':g.role;
  if(ends([g.team,g.sport||'Basketball',role])!==team){team=ends([g.team,g.sport||'Basketball',role]);rows+='<tr class="score-team"><th colspan="4">'+esc(team)+'</th></tr>'}
  rows+='<tr><td>'+esc((g.inferred?'c. ':'')+g.when)+'</td><td><a href="'+esc(g.src)+'">'+esc(g.opponent)+'</a>'+(g.exhibition?' *':'')+'</td><td>'+esc(g.venue)+'</td><td>'+esc(ends([g.result,g.points!=null?g.points+' pts':'',g.detail||'',g.teamOnly!=null?g.role:'']))+'</td></tr>'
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
 const album=full?printedAlbum(single?[...(recordIndex.get(id)||[]).filter(isPhoto),...linkedPhotos.filter(a=>a.person===id)]:[...art.filter(isPhoto),...linkedPhotos],id):'';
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
 hide();tab='start';me='';root='';choosing=true;layout='everyone';
 document.body.dataset.page='start';$('#top').innerHTML=$('#dock').innerHTML='';
 stage.innerHTML='<div class="start-wrap"><div class="start-main"><section class="start-summary">'+logo+'<div class="kicker">The Ancestors</div><h1>Who’s exploring?</h1><p>Choose your name to see how you’re related to everyone. Guests can explore the same complete family tree.</p>'+b('guest','Explore as a guest','network','pill solid')+'<div class="start-count sub">'+people.length+' people &nbsp; · &nbsp; '+DATA.depth+' generations including possible links</div></section><section class="start-search"><h2>Find yourself</h2>'+field('yourname','Search by name or place')+'<div id="start-results"></div></section></div><div class="start-tools">'+b('theme','','moon','round','Switch theme')+b('lock','Lock archive','x','choice')+'</div></div>';
 const input=$('#yourname'),list=$('#start-results');
 const preferred=DATA.prominent||[];
 function update(){
  let items=input.value.trim()?matching(input.value):unique([...preferred,...matching('').map(p=>p.id)]).map(i=>P[i]).filter(Boolean);
  list.innerHTML=items.map(p=>row(p.id,ends([life(p),p.place||p.alias]),'view')).join('')||'<p class="sub summary">No match. Try a birth surname or a different spelling, or explore as a guest.</p>';
  list.scrollTop=0
 }
 input.oninput=update;input.onkeydown=e=>{if(e.key==='Enter')list.querySelector('button')?.click()};update()
}
function chooseView(id){
 let initial=tab==='start';me=id;choosing=false;hide();
 if(id){layout='fan';go(id)}
 else{root='';layout='everyone';tab='tree';render()}
 if(initial){openSharedProfile();setTimeout(warmLookups,250)}
}
function changeLayout(next){
 if(!root&&next!=='everyone'){
  modal('Whose tree would you like to see?','<p class="sub summary">Pick a person as the center. You’ll still be exploring as a guest.</p>'+field('centerquery','Find a person')+'<div id="hits"></div>');
  const q=$('#centerquery');
  const update=()=>{$('#hits').innerHTML=matching(q.value).map(p=>row(p.id,ends([life(p),p.place]),'selectCenter')).join('')||'<p class="sub">No matching person</p>'};
  window.nextLayout=next;q.oninput=update;q.onkeydown=e=>{if(e.key==='Enter')$('#hits button')?.click()};update();q.focus();return
 }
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
let nameIndex;
function nameMatches(q){
 if(!nameIndex)nameIndex=people.map(p=>({p,name:cleanWords(p.name),label:cleanWords(publicNames(p)),other:cleanWords([p.place,p.born,p.died,p.deathPlace,...p.events.map(e=>e[1])].join(' '))})).sort((a,b)=>a.p.name.localeCompare(b.p.name));
 const words=termsFor(q),phrase=cleanWords(q);
 if(!words.length)return nameIndex.map(x=>x.p);
 const ranks=[[],[],[],[],[]];
 for(const {p,name,label,other} of nameIndex){
  if(!words.every(t=>label.includes(t)||other.includes(t)))continue;
  const tier=name===phrase?0:name.startsWith(phrase)?1:wordMatch(name,words)?2:wordMatch(label,words)?3:4;
  ranks[tier].push(p)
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
  for(const [n,e]of chronology(p).entries()){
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
  add(docs,{n},a.title,ends([a.date,a.city,a.type]),ends([a.text,a.credit,peopleOnPage.map(k=>P[k].name).join(', ')]),peopleOnPage.map(k=>publicNames(P[k])).join(' '))
 }
 for(const a of linkedPhotos)add(docs,{extra:a},a.title,ends([a.date,P[a.person].name]),ends([a.caption,a.credit]),publicNames(P[a.person]));
 // Inert templates let us index the family book without fetching its images.
 yield;
 const raw=document.createElement('template');raw.innerHTML=bookHtml();
 for(const [n,head]of raw.content.querySelectorAll('.book h2').entries()){
  const parts=[];
  for(let el=head.nextElementSibling;el&&el.tagName!=='H2'&&!el.classList.contains('book-resources');el=el.nextElementSibling)parts.push(el.textContent);
  add(stories,{n},head.textContent,'Chapter '+(n+1),parts.join(' '))
 }
 textIndex=[null,bios,times,docs,stories];
 return textIndex
}
function lookupMatches(q){
 const phrase=cleanWords(q),words=termsFor(q);
 const persons=nameMatches(q);
 if(!words.length){
  const firstPeople=DATA.prominent||DATA.prominent;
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
  list.innerHTML=set.map((v,i)=>{
   if(!scope)return row(v.id,ends([life(v),v.place,v.alias]),'person');
   const inner=(scope===3&&!v.extra?'<img alt="" loading="lazy" data-asset="'+art[v.n].img+'">':'')+'<span><small>'+excerpt(v.sub,words)+'</small><strong>'+excerpt(v.title,words)+'</strong><span class="lookup-preview">'+excerpt(v.body,words,true)+'</span></span>'+icon(v.extra?'arrow-up-right':'chevron-right',15);
   return v.extra?'<a href="'+esc(v.extra.source)+'" target="_blank" rel="noopener noreferrer" class="lookup-row">'+inner+'</a>':'<button type="button" class="lookup-row">'+inner+'</button>'
  }).join('')||'<p class="sub summary">Try another spelling, fewer words or a different section.</p>';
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
  if(e.key==='Enter')item?.click();else item?.focus()
 };
 list.onkeydown=e=>{
  if(!['ArrowDown','ArrowUp'].includes(e.key))return;
  const el=e.target.closest('button,a');if(!el)return;
  e.preventDefault();
  if(e.key==='ArrowDown')el.nextElementSibling?.focus();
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
  actions.tab('book');
  const chapter=$('#stage .book').querySelectorAll('h2')[hit.n];
  $('#stage .page').insertAdjacentHTML('beforeend',returnSearch());
  if(chapter)focusLookup(chapter,words,$('#stage .page'),true);
  return
 }
 profile(hit.id);
 const head=panel.querySelector('.bar');
 if(head.firstElementChild.classList.contains('kicker'))head.firstElementChild.outerHTML=returnSearch();
 else head.insertAdjacentHTML('afterbegin',returnSearch());
 if(!scope)return;
 let dest;
 if(scope===2)dest=panel.querySelectorAll('#profile-years .life-row,#profile-years .game-row')[hit.n];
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

const actions={
 searchBack:()=>searchFamily(lookupLast),
 share:shareSite,shareRecord,editions:showEditions,pdf:i=>downloadEdition(Number(i)),lock:()=>location.reload(),
 home:()=>chooseView(me),
 guest:()=>chooseView(''),view:chooseView,selectCenter,center:go,identify:()=>search(true),search:()=>search(),theme(){document.body.classList.toggle('dark');if(tab!=='start')chrome();if(tab==='places')render();try{localStorage.setItem('ancTheme',document.body.classList.contains('dark')?'dark':'light')}catch{}},
 close:hide,closepop:()=>pop.close(),back(){const prior=back.pop();if(prior)profile(prior.id,false,prior)},jump,compare,compareTo:id=>connection(id,current),person:id=>profile(id),route:connection,tab:t=>{tab=t;hide();render()},
 settings,chartGuide,allAt:showInFamily,focusHere:()=>focusCard(root),layout:changeLayout,done:()=>pop.close(),in:()=>zoomApi(1.35),out:()=>zoomApi(1/1.35),fit:()=>zoomApi(),
 branch:id=>{selectedBranch=id;$('#filter').oninput()},peopleUpdate:x=>{peopleCondition=x;$('#filter').oninput();$('#who-updated [aria-pressed="true"]')?.focus({preventScroll:true})},resetPeople(){peopleCondition=selectedBranch=$('#filter').value='';$('#filter').oninput()},recentOnly(){onlyRecent=!onlyRecent;if(onlyRecent&&archiveType==='Photo links')archiveType='All';archive();$('[data-act="recentOnly"]')?.focus({preventScroll:true})},archiveType:x=>{archiveType=x;if(x==='Photo links')onlyRecent=false;archive()},timeType:x=>{timelineType=x;timeline()},dated:openDated,clearTime,
 album:i=>openAlbum(+i),artifact:i=>artifact(+i),resetArchive(){archiveQuery='';archiveType='All';onlyRecent=false;archive()},next:()=>stepRecord(1),prev:()=>stepRecord(-1),picout:()=>pictureZoom(.67),picin:()=>pictureZoom(1.5),picfit:()=>{clearFace();pictureZoom()},locate:()=>locate(),findFace,cluster:i=>placeList(stage.clusters[i].items),placeList:()=>placeList(stage.placeList),
 printAlbum:printPictures,poster,read:readChapter,print:printOptions,edition:mode=>printBook(mode),printPerson:id=>printBook('full',id),sources:()=>modal('About the records','<p>Several family members shared recollections. Records link to the original archives or publishers where available. Dotted borders and question marks indicate tentative identifications or links. Search includes known alternate names and spellings. Historical views illustrate the places and do not depict identified relatives.</p><h4>Using the tree</h4><p>Choose yourself to set a viewpoint, then open any profile for a relationship path. Centering the tree preserves your viewpoint. A guest sees relationships from the current center.</p><h4>Sharing</h4><p>Anyone with the family code can read and download all profiles. Share it privately. Reload the page to lock the archive. Exact birth dates of living relatives are omitted.</p><br>'+b('licenses','Credits and licenses','file-text','pill')),
 licenses:()=>modal('Credits','<p>Natural Earth via World Atlas and US Atlas. Maps are approximate. Type by DM Sans and Libre Caslon Text. Lucide icons. Visualizations use D3 and TopoJSON.</p><pre style="white-space:pre-wrap;font-size:12px">'+esc(DATA.licenses)+'</pre>')
};
document.addEventListener('click',e=>{let el=e.target.closest('[data-act]');tip.hidden=true;if(el){let [key,id]=el.dataset.act.split(':');actions[key]?.(id)}});
$('#scrim').onclick=hide;
pop.addEventListener('click',e=>{if(e.target===pop){let r=pop.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)pop.close()}});
document.addEventListener('keydown',e=>{
 if(tab==='start'){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#yourname').focus()}return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search();return}
 if(e.key==='Escape'){if(!pop.open)hide();return}
 if(pop.open){if(pop.className==='viewer'){if(e.key==='ArrowRight')actions.next();if(e.key==='ArrowLeft')actions.prev();if(!e.ctrlKey&&!e.metaKey){if(['+','='].includes(e.key))actions.picin();if(e.key==='-')actions.picout();if(e.key==='0')actions.picfit()}}return}
 if(!panel.hidden&&e.key==='Tab'){let a=[...panel.querySelectorAll('a,button')];if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===a.at(-1)){e.preventDefault();a[0].focus()}}
 if(e.target.closest('[role=button]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.closest('[role=button]').dispatchEvent(new MouseEvent('click',{bubbles:true}))}
 if(e.target.tagName!=='INPUT'&&zoomApi&&panel.hidden){if(e.key==='+')actions.in();if(e.key==='-')actions.out();if(e.key==='0')actions.fit()}
});
stage.addEventListener('pointermove',e=>{
 let id=e.target.closest('[data-id]')?.dataset.id;if(!id||e.pointerType==='touch'||e.buttons){tip.hidden=true;return}
 let p=P[id];tip.innerHTML=esc(p.name)+'<small>'+esc(ends([life(p),kin(me||root,id)]))+'</small>';tip.hidden=false;tip.style.left=Math.min(innerWidth-tip.offsetWidth-10,e.clientX+14)+'px';tip.style.top=Math.min(innerHeight-tip.offsetHeight-10,e.clientY+14)+'px'
});
stage.onpointerleave=()=>tip.hidden=true;
let resizeJob,oldW=innerWidth;window.addEventListener('resize',()=>{clearTimeout(resizeJob);resizeJob=setTimeout(()=>{if(innerWidth===oldW&&document.activeElement.tagName==='INPUT')return;oldW=innerWidth;if(tab==='tree'||tab==='places')render();if(pop.open&&pop.className==='viewer')artifact(recordNumber,viewerIds)},110)});
try{if(localStorage.getItem('ancTheme')==='dark')document.body.classList.add('dark')}catch{}
start();

function openSharedProfile(){
 if(tab==='start')return;
 const token=location.hash.slice(3);
 if(location.hash.startsWith('#t-')){
  const match=/^([a-f0-9]{18})\.([a-f0-9]{18})\.(year|day|age)(?:\.(\d{1,8}))?$/.exec(token);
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
  const pos=art.findIndex(a=>a.ref===token||a.aliases?.includes(token));
  if(pos<0){notify('This record is no longer available. Try the family archive.');return}
  if(pop.open)pop.close();
  const range=isPhoto(art[pos])?art.map((_,i)=>i).filter(i=>isPhoto(art[i])).sort((a,b)=>sortDate(art[a].date)-sortDate(art[b].date)):null;
  artifact(pos,range);
  return
 }
 if(!location.hash.startsWith('#p-')||!token)return;
 const shared=people.find(p=>p.ref===token);
 if(shared){layout='fan';go(shared.id);profile(shared.id)}
 else notify('This profile could not be found. Search the family by name.')
}
window.addEventListener('hashchange',openSharedProfile);
