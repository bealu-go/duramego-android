/* guest.js v1.9 - first-open permission screen (location + notifications), quiet auto push subscribe after login, start screen with Log in button, guest mode (restaurants only, no menus, only Durame tappable), city names, new motto, blue/scarlet styling, offline banner. Loaded AFTER the main script in index.html. The 'Outside delivery area' screen and locate() now come from index.html. */
const CITIES=[
 {k:'durame',name:'Durame',am:'ዱራሜ',brand:'DURAMEGO',live:1,lat:7.236,lon:37.902},
 {k:'hawassa',name:'Hawassa',am:'ሀዋሳ',brand:'Hawassago'},
 {k:'sodo',name:'Wolaita Sodo',am:'ወላይታ ሶዶ',brand:'Sodogo'},
 {k:'hosaena',name:'Hosaena',am:'ሆሳዕና',brand:'Hosaenago'},
 {k:'halaba',name:'Halaba',am:'ሀላባ',brand:'Halabago'},
 {k:'aa',name:'Addis Ababa',am:'አዲስ አበባ',brand:'Adisgo'}
];
Object.assign(AM,{
"Choose a city":"ከተማ ይምረጡ","View as guest":"እንደ እንግዳ ይመልከቱ","Guest":"እንግዳ","Change city":"ከተማ ቀይር",
"Guests can look around, but cannot order.":"እንግዶች ማየት ብቻ ይችላሉ፣ ማዘዝ አይችሉም።",
"Want to order? Allow your location in Durame.":"ማዘዝ ይፈልጋሉ? በዱራሜ ሆነው አካባቢዎን ይፍቀዱ።",
"Checking your location…":"አካባቢዎን በመፈተሽ ላይ…",
"Location was blocked. Allow it in your phone settings, or view as guest.":"አካባቢ ታግዷል። በስልክ ቅንብር ውስጥ ይፍቀዱ፣ ወይም እንደ እንግዳ ይመልከቱ።",
"This browser cannot share location. Use View as guest.":"ይህ ማሰሻ አካባቢን ማጋራት አይችልም። እንደ እንግዳ ይመልከቱ።",
"Restaurants could not load. Try again in a minute.":"ምግብ ቤቶች አልተጫኑም። ከአንድ ደቂቃ በኋላ እንደገና ይሞክሩ።",
"Loading…":"በመጫን ላይ…",
"Anything you need, delivered.":"የሚፈልጉትን ሁሉ እናደርሳለን።",
"You are offline. Check your internet connection.":"ከመስመር ውጭ ነዎት። የኢንተርኔት ግንኙነትዎን ያረጋግጡ።"
});
const cn=c=>S.lang=='am'?c.am:c.name;
const gWrap=b=>`<div class="hero"><img src="icon-192.png" alt="" width="84" height="84"><h1>GO DELIVERY</h1><p>${L('Anything you need, delivered.')}</p></div><div class="card box">${b}</div>`;
function gBtn(){return `<button class="alt" onclick="gGuest()">${L('View as guest')}</button>`}
function gGuest(){S.guest=true;S.gOpen=null;S.gate='gpick';S.msg='';draw()}
const _gate0=gate;
gate=function(){
 const g=S.gate;
 if(g=='gpick')return gWrap(`<h3 style="margin-top:0">${L('Choose a city')}</h3>${CITIES.map(c=>c.live?`<button onclick="gPick('${c.k}')">${esc(cn(c))}</button>`:`<button class="alt" disabled>${esc(cn(c))} \u00b7 ${L('Coming soon')}</button>`).join('')}<button class="alt" onclick="S.guest=false;S.gate='loc';draw()">${L('Back')}</button>${typeof themeToggleRow=='function'?themeToggleRow():''}`);
 if(g=='guest')return gView();
 if(g=='loc')return gWrap(`<p>${L('Allow location so we can check that we deliver where you are.')}</p><button onclick="locate()">${L('Allow location')}</button><button class="alt" onclick="S.guest=false;goLogin()">${L('Log in')}</button>${gBtn()}${typeof themeToggleRow=='function'?themeToggleRow():''}`);
 return _gate0();
};
async function gPick(k){
 const c=CITIES.find(x=>x.k==k);if(!c)return;S.gc=c;S.gOpen=null;S.gMer=[];S.gErr='';S.msg='';
 if(c.live){
  try{const r=await api(`/cities/resolve?lat=${c.lat}&lon=${c.lon}`);return startObserve(r.city||c,null,r.orderRadiusKm||10)}
  catch(e){return startObserve({id:1,name:c.name,brand:c.brand},null,10)}
 }
 S.gate='guest';draw();scrollTo(0,0);
}
function gCard(m){const img=typeof shopImg=='function'?shopImg(m):'';return `<div class="rc" style="cursor:default"><div class="cover${img?' has-img':''}" style="background:${grad(m.name)}"><span class="big">${shopEmoji(m)}</span>${img?`<img class="ph" src="${img}" alt="${esc(m.name)}" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`:''}</div><div class="rb"><b>${esc(m.name)}</b><div class="mut">${L(m.vertical)}${m.address?' \u00b7 '+esc(m.address):''}</div></div></div>`}
function gView(){
 const c=S.gc||CITIES[0];
 const head=`<div class="row" style="justify-content:flex-start;gap:8px;margin-bottom:10px"><button class="alt" onclick="S.gate='gpick';draw()">${L('Change city')}</button><span class="pill">${L('Guest')}</span><span class="mut">${esc(cn(c))}</span></div>`;
 const foot=`<div class="card" style="text-align:center"><p class="mut" style="margin:0 0 8px">${L('Guests can look around, but cannot order.')}</p><button onclick="gPick('durame')">${L('Observe Durame')}</button> <button class="alt" onclick="S.guest=false;S.gate='loc';draw()">${L('Want to order? Allow your location in Durame.')}</button></div>`;
 if(!c.live)return head+`<div class="card" style="text-align:center"><div class="empty-ico">${ico('compass',34)}</div><h3>${esc(cn(c))} ${L('is coming soon.')}</h3><p class="mut">${L('We launch in Durame first.')}</p></div>`+foot;
 return head+(S.gLoading?'<div class="sk"></div><div class="sk"></div>':S.gErr?`<p class="err">${esc(S.gErr)}</p>`:(S.gMer||[]).length?`<div class="sec"><h3>${L('All restaurants')}</h3><span class="mut">${S.gMer.length}</span></div><div class="lst">${S.gMer.map(gCard).join('')}</div>`:`<div class="card" style="text-align:center"><div class="empty-ico">${ico('compass',34)}</div><b>${L('No restaurants yet')}</b><p class="mut">${L('We\u2019re adding new places every week.')}</p></div>`)+foot;
}
/* ---- new motto: replaces the old text anywhere on the screen ---- */
function gMotto(){
 const nw=L('Anything you need, delivered.');
 const olds=['Go local. We deliver.',AM['Go local. We deliver.']].filter(Boolean);
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 let n;
 while(n=w.nextNode()){const t=n.nodeValue;for(const o of olds){if(t.includes(o)){n.nodeValue=t.split(o).join(nw);break}}}
}
/* ---- softer links and the Partner with us button ---- */
(function(){
 const st=document.createElement('style');
 st.textContent=['a:not(.btn){color:var(--rt,#D41F00);text-decoration:none;font-weight:700}','a:not(.btn):hover{text-decoration:underline}','a.soft{display:inline-block;padding:6px 14px;border-radius:99px}','.soft{background:transparent!important;color:var(--g,#1034A6)!important;border:1.5px solid var(--s,#6D8CA8)!important;font-weight:700}','#offbar{position:fixed;top:0;left:0;right:0;z-index:9999;background:#fdf1d8;color:#6b4a00;text-align:center;font-size:14px;font-weight:600;padding:calc(8px + env(safe-area-inset-top,0px)) 12px 8px}'].join('');
 document.head.appendChild(st);
})();
function gSoft(){
 const pw=['Partner with us',AM['Partner with us']].filter(Boolean);
 document.querySelectorAll('a,button').forEach(e=>{const t=(e.textContent||'').trim();if(pw.some(p=>t.includes(p)))e.classList.add('soft')});
}
/* ---- friendly offline banner ---- */
function gOff(){
 let b=document.getElementById('offbar');
 if(!b){b=document.createElement('div');b.id='offbar';b.setAttribute('role','status');document.body.appendChild(b)}
 b.textContent=L('You are offline. Check your internet connection.');
 b.style.display=navigator.onLine?'none':'block';
}
addEventListener('offline',gOff);addEventListener('online',gOff);
Object.assign(AM,{
"Before we start":"ከመጀመራችን በፊት","Location":"አካባቢ","Allow":"ፍቀድ","Allowed":"ተፈቅዷል","Continue":"ቀጥል","Not now":"አሁን አይደለም",
"So we can check that we deliver where you are.":"ባሉበት ቦታ እንደምናደርስ ለማረጋገጥ።",
"So we can tell you when your order changes.":"ትዕዛዝዎ ሲቀየር ለማሳወቅ።",
"Blocked. You can allow it later in your phone settings.":"ታግዷል። በኋላ በስልክ ቅንብር ውስጥ መፍቀድ ይችላሉ።"
});
/* ---- first open: ask for location and notifications once ---- */
function gPerm(){
 try{if(localStorage.getItem('dmPerm'))return}catch{}
 if(document.getElementById('permov'))return;
 const hasN='Notification' in window&&Notification.permission==='default';
 const o=document.createElement('div');o.id='permov';
 o.style.cssText='position:fixed;left:0;right:0;top:0;bottom:0;z-index:10000;background:var(--dlg-bg,rgba(8,13,24,.72));backdrop-filter:blur(14px) saturate(140%);-webkit-backdrop-filter:blur(14px) saturate(140%);display:grid;place-items:center;padding:20px;overflow:auto;transition:opacity .22s ease';
 o.innerHTML='<div class="card box view" style="margin:0"><div class="empty-ico">'+ico('compass',34)+'</div><h2 style="margin:6px 0">'+L('Before we start')+'</h2>'
 +'<div class="card" style="text-align:left;margin:10px 0"><b style="display:inline-flex;align-items:center;gap:6px">'+ico('pin',16)+' '+L('Location')+'</b><div class="mut" style="margin:4px 0 8px">'+L('So we can check that we deliver where you are.')+'</div><button id="permL">'+L('Allow')+'</button></div>'
 +(hasN?'<div class="card" style="text-align:left;margin:10px 0"><b style="display:inline-flex;align-items:center;gap:6px">'+ico('bell',16)+' '+L('Notifications')+'</b><div class="mut" style="margin:4px 0 8px">'+L('So we can tell you when your order changes.')+'</div><button id="permN">'+L('Allow')+'</button></div>':'')
 +'<button class="alt" id="permC">'+L('Continue')+'</button></div>';
 document.body.appendChild(o);
 const mark=(id,ok)=>{const b=document.getElementById(id);if(b){b.innerHTML=ok?(ico('check',15,'si')+esc(L('Allowed'))):esc(L('Blocked. You can allow it later in your phone settings.'));b.disabled=true;b.className='alt ibtn'}};
 document.getElementById('permL').onclick=()=>{
  const b=document.getElementById('permL');if(!navigator.geolocation)return mark('permL',false);
  if(b){b.disabled=true;b.textContent=L('Loading…')}
  navigator.geolocation.getCurrentPosition(p=>{S.pos={lat:p.coords.latitude,lon:p.coords.longitude};mark('permL',true)},()=>mark('permL',false),{timeout:4000,maximumAge:600000})};
 if(hasN)document.getElementById('permN').onclick=async()=>{
  try{const r=await Notification.requestPermission();mark('permN',r=='granted')}catch{mark('permN',false)}};
 document.getElementById('permC').onclick=()=>{try{localStorage.setItem('dmPerm','1')}catch{}o.style.opacity='0';o.style.pointerEvents='none';setTimeout(()=>o.remove(),200)};
}
/* ---- quietly turn on push after login when permission is granted and the server has keys ---- */
async function gAutoPush(){
 if(S.gPushTried||!S.tok||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)||Notification.permission!='granted')return;
 S.gPushTried=1;
 try{const k=await api('/push/key');if(!k.key)return;
  const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(k.key)});
  const j=sub.toJSON();await api('/push/subscribe',{m:'POST',b:{endpoint:j.endpoint,keys:j.keys,lang:S.lang}});S.pushOn=true}catch(e){}
}
const _gLoad=load;
load=async function(){const r=await _gLoad.apply(this,arguments);gAutoPush();return r};
const _gDraw=draw;
draw=function(){_gDraw();
 const g=S.gate=='guest'&&S.gc?S.gc.brand:S.city?S.city.brand:'Go Delivery';
 const b=$('#brand');if(b&&S.gate=='guest'&&S.gc)b.innerHTML='<img src="icon-192.png" alt="" width="28" height="28">'+esc(g);
 document.title=g;
 gMotto();gSoft();gOff();
};
draw();
gPerm();
