/* phase1.js v1.15 - safer live updates (one-time ticket), live rider tracking, manual admin PIN & SMS workflow, cancel reasons,
   admin backup. Loaded AFTER guest.js. Works with server 1.5.0. */
Object.assign(TXT,{
 INVALID_TRANSITION:'That status change is not allowed for this order.',
 BAD_PIN:'Wrong PIN. Ask the customer for the 4-digit PIN.',
 TOO_MANY_PIN:'Too many wrong PINs. Wait 30 minutes or ask admin.',
 TOO_MANY_OPEN_ORDERS:'You already have 3 orders in progress. Please wait for one to finish.',
 NOT_FOUND:'Not found.',
 ORDER_NOT_ACTIVE:'PIN actions are only allowed on active orders.',
 NO_DRIVER_ASSIGNED:'Assign a driver first before generating a delivery PIN.',
 PIN_NOT_GENERATED:'Delivery PIN has not been generated yet. Ask admin to generate and SMS the PIN.',
 PIN_REQUIRED:'Enter the 4-digit PIN from the customer.',
 PIN_ALREADY_EXISTS:'An active delivery PIN already exists for this order.'
});
Object.assign(AM,{
 "Delivery PIN":"የመረከቢያ ኮድ (PIN)",
 "Delivery PIN via SMS":"የመረከቢያ ኮድ በSMS",
 "Your 4-digit verification PIN is sent via SMS once a rider is assigned. Share it with your rider only after receiving your order.":"አድራሽ ከተመደበ በኋላ ባለ 4 ቁጥር የመረከቢያ ኮድዎ በSMS ይላክልዎታል። ትዕዛዝዎን ከተቀበሉ በኋላ ብቻ ለአድራሹ ይንገሩት።",
 "Verification PIN SMS sent — check your phone messages.":"የመረከቢያ ኮድ በSMS ተልኳል — የስልክ መልዕክትዎን ይመልከቱ።",
 "Track rider":"አድራሹን በካርታ ይዩ","Rider location is out of date.":"የአድራሹ መገኛ ለጥቂት ጊዜ አልታደሰም።","Waiting for the rider\u2019s location\u2026":"የአድራሹን ቦታ በመጠበቅ ላይ…",
 "Updated":"የታደሰው","sec ago":"ሰከንድ በፊት","Rejected by the restaurant":"ምግብ ቤቱ ትዕዛዙን አልተቀበለውም",
 "You already have 3 orders in progress. Please wait for one to finish.":"አስቀድሞ 3 ትዕዛዞች በመንገድ ላይ አሉ። እባክዎ አንዱ እስኪደርስ ይጠብቁ።",
 "Restaurant":"ምግብ ቤት","You":"እርስዎ","Enter the 4-digit PIN.":"ባለ 4 ቁጥር ኮዱን ያስገቡ።",
 "That status change is not allowed for this order.":"ይህን የትዕዛዝ ሁኔታ መቀየር አይቻልም።",
 "Wrong PIN. Ask the customer for the 4-digit PIN.":"ኮዱ ትክክል አይደለም። ደንበኛውን ባለ 4 ቁጥር ኮዱን ይጠይቁ።",
 "Too many wrong PINs. Wait 30 minutes or ask admin.":"ብዙ የተሳሳተ ኮድ ገብቷል። 30 ደቂቃ ይጠብቁ ወይም አስተዳዳሪውን ያግኙ።",
 "attempts remaining":"ሙከራ ቀርቷል",
 "PIN actions are only allowed on active orders.":"PIN ማዘጋጀት የሚቻለው በሂደት ላይ ላሉ ትዕዛዞች ብቻ ነው።",
 "Assign a driver first before generating a delivery PIN.":"የመረከቢያ PIN ከመፍጠርዎ በፊት መጀመሪያ አድራሽ ይመድቡ።",
 "Delivery PIN has not been generated yet. Ask admin to generate and SMS the PIN.":"የመረከቢያ PIN ገና አልተፈጠረም። አስተዳዳሪው ኮዱን በSMS እንዲልክ ይጠይቁ።",
 "Enter the 4-digit PIN from the customer.":"ከደንበኛው የተቀበሉትን ባለ 4 ቁጥር ኮድ ያስገቡ።",
 "An active delivery PIN already exists for this order.":"ለዚህ ትዕዛዝ ቀድሞውኑ PIN ተፈጥሯል።",
 "Delivered!":"ትዕዛዙ ደርሷል!",
 "Track on map":"በካርታ ይከታተሉ",
 "Order tracking":"የትዕዛዝ ክትትል",
 "Distance to you":"ወደ እርስዎ ያለው ርቀት",
 "Shop to you":"ከሱቅ ወደ እርስዎ",
 "Recenter":"ካርታውን አስተካክል",
 "Shop":"ሱቅ",
 "Your Pin":"የእርስዎ ቦታ"
});

/* ---- live updates: a one-time ticket instead of the login token in the web address ---- */
let esT=0,esTry=0,drvLocAt=0;
live=function(){
 if(es){try{es.close()}catch{}es=null}clearTimeout(esT);
 const types=['order.created','order.status','order.refunded','order.assigned','order.pin','order.cancelled','driver.offer','driver.offer.closed','merchant.registered','menu.pending','inquiry.created','inquiry.updated'];
 const connect=async()=>{
  if(!S.tok)return;
  try{
   const t=await api('/events/ticket',{m:'POST'});
   if(!S.tok)return;
   const e=new EventSource(API+'/events?ticket='+encodeURIComponent(t.ticket));es=e;
   types.forEach(k=>e.addEventListener(k,ev=>{
    if((k=='order.assigned'||k=='driver.offer'||k=='order.cancelled'||(k=='order.created'&&S.user&&S.user.role=='MERCHANT')||(k=='inquiry.created'&&S.user&&S.user.role=='ADMIN'))&&navigator.vibrate)navigator.vibrate([300,150,300]);
    if(k=='driver.offer'&&typeof gdPlayOfferChime=='function')gdPlayOfferChime();
    if(['order.created','order.status','order.assigned','driver.offer','order.cancelled','inquiry.created'].includes(k)){
     try{
      const d=ev&&ev.data?JSON.parse(ev.data):{};
      const st=d.status&&typeof L=='function'?L(d.status):d.status;
      const msg=k=='driver.offer'?L('New delivery request \u2014 tap to accept'):k=='order.assigned'?L('New delivery assigned'):k=='order.cancelled'?L('Order was cancelled'):k=='order.created'?L('New order received'):k=='inquiry.created'?L('New feedback / partner request received'):L('Order update')+(st?': '+st:'');
      if(!document.hidden&&typeof toast=='function')toast(msg);
      if('Notification' in window&&Notification.permission==='granted'&&(!S.pushOn||document.hidden)){
       if(navigator.serviceWorker&&navigator.serviceWorker.controller){
        navigator.serviceWorker.ready.then(r=>r.showNotification('GO DELIVERY',{body:msg,icon:'icon-192.png',badge:'badge-96.png',tag:'go-order',renotify:true})).catch(()=>{try{new Notification('GO DELIVERY',{body:msg,icon:'icon-192.png'})}catch{}});
       }else{
        try{new Notification('GO DELIVERY',{body:msg,icon:'icon-192.png'})}catch{}
       }
      }
     }catch{}
    }
    clearTimeout(tm);tm=setTimeout(load,250)}));
   e.addEventListener('driver.location',()=>{
    const n=Date.now();
    if(S.user&&S.user.role=='ADMIN'&&(S.atab||'over')=='drv'&&!document.hidden&&n-drvLocAt>20000){
     drvLocAt=n;api('/admin/drivers').then(r=>{S.drv=r;if((S.atab||'over')=='drv'&&!editing())(typeof deferDraw==='function'?deferDraw:draw)()}).catch(()=>{});
    }
   });
   e.addEventListener('driver.track',ev=>{try{trackMove(JSON.parse(ev.data))}catch{}});
   e.onopen=()=>{esTry=0};
   e.onerror=()=>{try{e.close()}catch{}if(es===e){es=null;esTry++;esT=setTimeout(connect,Math.min(30000,2000*esTry))}};
  }catch(err){esTry++;esT=setTimeout(connect,Math.min(30000,3000*esTry))}
 };
 connect();
};

/* ---- in-app input box (no browser popups) ---- */
function askInput(title,msg,ph,ok,no,o){o=o||{};
 return new Promise(res=>{const old=document.getElementById('dlg3');if(old)old.remove();
  const d=document.createElement('div');d.id='dlg3';d.className='dlg';
  d.innerHTML=`<div class="dbox" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${msg?`<p class="mut" style="margin:6px 0 0;font-size:15px">${esc(msg)}</p>`:''}<input id="ai3" type="text" ${o.numeric?'inputmode="numeric"':''} maxlength="${o.max||120}" placeholder="${esc(ph||'')}" autocomplete="off" style="width:100%;margin-top:12px;${o.big?'font-size:28px;letter-spacing:10px;text-align:center':''}"><div class="btns"><button type="button" class="alt" id="ano3">${esc(no)}</button><button type="button" id="aok3" class="${o.danger?'dng':''}">${esc(ok)}</button></div></div>`;
  const val=()=>document.getElementById('ai3').value.trim();
  const end=v=>{document.removeEventListener('keydown',kd);d.remove();res(v)};
  const kd=e=>{if(e.key=='Escape')end(null);if(e.key=='Enter')end(val())};
  d.addEventListener('click',e=>{if(e.target===d)end(null)});document.addEventListener('keydown',kd);document.body.append(d);
  document.getElementById('ano3').onclick=()=>end(null);document.getElementById('aok3').onclick=()=>end(val());
  setTimeout(()=>{const i=document.getElementById('ai3');if(i)i.focus()},50)})}

/* ---- driver: finish a delivery with the customer's SMS PIN ---- */
let _dDeliverBusy=false;
async function dDeliver(id){
 if(_dDeliverBusy)return;
 const pin=await askInput('Delivery PIN','Ask the customer for the 4-digit PIN sent via SMS to finish this delivery.','0000','Confirm delivery','Back',{numeric:1,max:4,big:1});
 if(pin===null)return;
 if(!/^\d{4}$/.test(pin))return toast(L('Enter the 4-digit PIN.'));
 _dDeliverBusy=true;
 try{
  await api(`/driver/orders/${id}/status`,{m:'PATCH',b:{status:'DELIVERED',pin}});
  S.msg='';
  toast(L('Delivered!'));
  await load();
 }catch(e){
  if(e.message=='BAD_PIN'&&e.j&&typeof e.j.remainingAttempts==='number'){
   pop(`${L(TXT.BAD_PIN)} (${e.j.remainingAttempts} ${L('attempts remaining')})`,'Delivery PIN');
  }else{
   fail(e);
  }
  load();
 }finally{_dDeliverBusy=false}
}
const _dov=driverOrdersView;
driverOrdersView=function(){return _dov().replace(/dStatus\((\d+),'DELIVERED'\)/g,'dDeliver($1)').replace(/>Delivered<\/button>/g,'>Delivered \u00b7 enter PIN</button>')};

/* ---- customer: channel-specific PIN notice & live map tracking (never displays any countdown timer) ---- */
const _tc=trackCard;
trackCard=function(o){
 let h=_tc(o),extra='';
 const on=o.status=='ASSIGNED'||o.status=='ON_THE_WAY';
 if(on){
  const ch=o.orderChannel||(String(o.deliveryNote||'').startsWith('[Telegram Bot]')?'TELEGRAM':String(o.deliveryNote||'').startsWith('[Phone Call]')?'PHONE':'APP');
  if(ch==='APP'){
   if(o.myDeliveryPin){
    extra+=`<div class="card gd-pin-card"><div style="font-weight:700">${L('Your Delivery PIN')}</div><div class="gd-pin-row"><span class="gd-pin-code" id="pin_${o.id}">${esc(o.myDeliveryPin)}</span><button type="button" class="alt" onclick="copySmsText('${esc(o.myDeliveryPin)}','Delivery PIN copied')">${L('Copy PIN')}</button></div><div class="mut" style="margin-top:4px">${L('Share this 4-digit PIN with your rider only after receiving your order.')}</div></div>`;
   }else{
    extra+=`<div class="card" style="margin:10px 0 0;background:var(--tint-bg,rgba(37,137,255,.12))"><div style="font-weight:700">${L('Your Delivery PIN')}</div><div class="mut" style="margin-top:4px">${L('Your 4-digit delivery PIN will appear right here as soon as a rider is assigned.')}</div></div>`;
   }
  }else if(ch==='TELEGRAM'){
   extra+=`<div class="card" style="margin:10px 0 0;background:var(--tint-bg,rgba(37,137,255,.12))"><div style="font-weight:700">${L('Delivery PIN via Telegram')}</div><div class="mut" style="margin-top:4px">${L('Your 4-digit PIN was sent directly to your Telegram Bot chat. Share it with your rider only after receiving your order.')}</div></div>`;
  }else{
   const smsSent=o.pinSmsStatus=='SMS_SENT'||o.pinSmsStatus=='CUSTOMER_CONFIRMED';
   extra+=`<div class="card" style="margin:10px 0 0;background:var(--tint-bg,rgba(37,137,255,.12))"><div style="font-weight:700">${L('Delivery PIN via SMS')}</div><div class="mut" style="margin-top:4px">${smsSent?L('Verification PIN SMS sent — check your phone messages.'):L('Your 4-digit verification PIN is sent via SMS once a rider is assigned. Share it with your rider only after receiving your order.')}</div></div>`;
  }
 }
 if(OPEN.includes(o.status)){
  extra+=`<p style="margin:10px 0 0"><button class="ibtn" onclick="openTrack(${o.id})">${ico(on?'bike':'pin',16)} ${L(on&&o.driver?'Track rider':'Track on map')}</button></p>`;
 }
 return h.replace(/<\/div>\s*$/,extra+'</div>');
};
const _pc=pastCard;
pastCard=function(o){let h=_pc(o);if(o.status=='CANCELLED'&&o.cancelReason)h=h.replace(/(<div class="pr">[\s\S]*?)<\/div>/,(m,a)=>a+' \u00b7 '+esc(L(o.cancelReason))+'</div>');return h};

/* ---- live tracking page (never renders PIN) ---- */
let tmap=null,tmkR=null,tLine=null,tpoll=0,tlast=0;
const trackKm=(a,b)=>{if(!a||!b||!Number.isFinite(a.lat)||!Number.isFinite(a.lon)||!Number.isFinite(b.lat)||!Number.isFinite(b.lon))return null;const R=6371,r=Math.PI/180,d1=(b.lat-a.lat)*r,d2=(b.lon-a.lon)*r,x=Math.sin(d1/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(d2/2)**2;return 2*R*Math.asin(Math.sqrt(x))};
function openTrack(id){S.trackOpen=id;S.trackData=null;S.trackReady=false;draw();scrollTo(0,0);loadTrack(true)}
function closeTrack(){S.trackOpen=null;clearInterval(tpoll);tpoll=0;if(tmap){try{tmap.remove()}catch{}tmap=null}tmkR=null;tLine=null;draw()}
const _cm=custMain;
custMain=function(){if(S.trackOpen!=null)return trackPage();return _cm()};
function trackRoutePts(d){
 if(!d||!d.merchant||!d.cust)return [];
 const pts=[[d.merchant.lat,d.merchant.lon]];
 if(d.driver&&Number.isFinite(d.driver.lat)&&Number.isFinite(d.driver.lon))pts.push([d.driver.lat,d.driver.lon]);
 pts.push([d.cust.lat,d.cust.lon]);
 return pts;
}
function fitTrackMap(){
 if(!tmap||!S.trackData)return;
 const pts=trackRoutePts(S.trackData);
 if(pts.length)try{tmap.fitBounds(pts,{padding:[42,42],maxZoom:16})}catch{}
}
function trackInfo(){
 const d=S.trackData;if(!d)return typeof skHtml==='function'?skHtml('card'):`<p class="mut">${L('Loading\u2026')}</p>`;
 const r=d.driver,shopKm=trackKm(d.merchant,d.cust),riderKm=r?trackKm(r,d.cust):null;
 const pill=typeof statusPillHtml=='function'?statusPillHtml(d.status):`<span class="pill">${esc(L(LBL[d.status]||d.status))}</span>`;
 const stageMsg=d.status==='CONFIRMED'?L('Waiting for a rider to be assigned'):d.status==='PREPARING'?L('Preparing'):d.status==='ASSIGNED'?L('Rider assigned'):L('On the way');
 const head=`<div class="row" style="margin-bottom:8px"><div><b>${esc(d.merchant.name)}</b> <span class="mut mono">#${d.id}</span>${d.merchant.address?`<div class="mut">${esc(d.merchant.address)}</div>`:''}</div>${pill}</div>`
  +`<div class="row" style="margin-bottom:8px"><span class="mut">${L(r?'Distance to you':'Shop to you')}</span><b class="mono">${(riderKm!=null?riderKm:shopKm!=null?shopKm:0).toFixed(1)} ${L('km')}</b></div>`;
 if(!r){
  return head+`<p class="mut" style="margin:6px 0 0">${esc(stageMsg)} — ${L('Waiting for the rider\u2019s location\u2026')}</p>`;
 }
 const ago=r.lastSeen?Math.max(0,Math.round((Date.now()-new Date(r.lastSeen))/1000)):null,old=ago==null||ago>180;
 const smsSent=d.pinSmsStatus=='SMS_SENT'||d.pinSmsStatus=='CUSTOMER_CONFIRMED';
 return head+`<div class="row" style="padding-top:8px;border-top:1px solid var(--line)"><b style="display:inline-flex;align-items:center;gap:6px">${ico('bike',16)} ${esc(r.name)}</b><span class="mut">${esc(r.vehicle)}</span></div>${old?`<p class="mut" style="margin:6px 0 0">${L('Rider location is out of date.')}</p>`:(ago!=null?`<p class="mut" style="margin:6px 0 0">${L('Updated')} ${ago} ${L('sec ago')}</p>`:'')}`
 +`<p class="mut" style="margin:8px 0 0">${smsSent?L('Verification PIN SMS sent — check your phone messages.'):L('Your 4-digit verification PIN is sent via SMS once a rider is assigned. Share it with your rider only after receiving your order.')}</p>`;
}
function trackPage(){
 const d=S.trackData;
 return `<div class="view"><div class="row" style="justify-content:space-between;gap:10px"><div class="row" style="justify-content:flex-start;gap:12px"><button class="alt ibtn" aria-label="${L('Back')}" onclick="closeTrack()">${ico('arrowLeft',18)}</button><h2 style="margin:0">${L('Order tracking')}</h2></div><button type="button" class="alt" style="min-height:36px;padding:6px 12px;font-size:12px" onclick="fitTrackMap()">${L('Recenter')}</button></div>
 <div id="tmap" style="height:50vh;border-radius:18px;overflow:hidden;background:var(--card);margin-top:12px;border:1px solid var(--line)"></div>
 <div class="row mut" style="justify-content:flex-start;gap:14px;margin-top:8px;font-size:12px">
  <span style="display:inline-flex;align-items:center;gap:5px"><i style="width:9px;height:9px;border-radius:50%;background:#F58220;display:inline-block"></i>${L('Shop')}</span>
  ${d&&d.driver?`<span style="display:inline-flex;align-items:center;gap:5px"><i style="width:9px;height:9px;border-radius:50%;background:#2589FF;display:inline-block"></i>${L('Rider')}</span>`:''}
  <span style="display:inline-flex;align-items:center;gap:5px"><i style="width:9px;height:9px;border-radius:50%;background:#22C55E;display:inline-block"></i>${L('Your Pin')}</span>
 </div>
 <p class="err" id="tmerr"></p><div class="card" id="tinfo">${trackInfo()}</div></div>`;
}
async function loadTrack(force){
 const id=S.trackOpen;if(id==null)return;
 const now=Date.now(),gap=(es&&es.readyState===1)?30000:12000;
 if(!force&&(document.hidden||now-tlast<gap))return;
 tlast=now;
 try{const d=await api(`/orders/${id}/track`);if(S.trackOpen!=id)return;
  if(!OPEN.includes(d.status)){closeTrack();load();return}
  S.trackData=d;
  if(!S.trackReady){S.trackReady=true;draw()}
  else{const i=document.getElementById('tinfo');if(i)i.innerHTML=trackInfo();if(d.driver)moveRider(d.driver.lat,d.driver.lon)}
  if(!tpoll)tpoll=setInterval(()=>loadTrack(false),12000);
 }catch(e){const m=document.getElementById('tmerr');if(m)m.textContent=errTxt(e)}
}
function moveRider(lat,lon){
 if(!tmap)return;const Lf=window.L;
 if(tmkR)tmkR.setLatLng([lat,lon]);else tmkR=Lf.marker([lat,lon],{icon:tIcon('bike','#2589FF')}).addTo(tmap);
 if(tLine&&S.trackData)tLine.setLatLngs(trackRoutePts(S.trackData));
}
function trackMove(ev){if(S.trackOpen==null||ev.orderId!=S.trackOpen||!S.trackData)return;
 S.trackData.driver=Object.assign(S.trackData.driver||{name:'',vehicle:''},{lat:ev.lat,lon:ev.lon,lastSeen:new Date(ev.at).toISOString()});
 const i=document.getElementById('tinfo');if(i)i.innerHTML=trackInfo();moveRider(ev.lat,ev.lon)}
const tIcon=(k,bg)=>window.L.divIcon({html:`<div style="width:34px;height:34px;border-radius:50%;background:${bg||'#2589FF'};color:#fff;display:grid;place-items:center;border:2.5px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.32)">${ico(k,17)}</div>`,className:'',iconSize:[34,34],iconAnchor:[17,17]});
async function initTrack(){
 const el=document.getElementById('tmap');if(!el)return;if(tmap&&tmap.getContainer()===el)return;
 if(tmap){try{tmap.remove()}catch{}tmap=null;tmkR=null;tLine=null}
 try{await loadLeaflet()}catch{const m=document.getElementById('tmerr');if(m)m.innerHTML=esc(L('The map could not load. Check your internet and try again.'))+' <button type="button" class="alt" style="min-height:30px;padding:3px 10px;margin-left:6px;font-size:12px" onclick="initTrack()">'+esc(L('Retry'))+'</button>';return}
 const Lf=window.L,d=S.trackData;if(!d||!document.getElementById('tmap'))return;
 const c=d.driver||{lat:d.cust.lat,lon:d.cust.lon};
 tmap=Lf.map(document.getElementById('tmap')).setView([c.lat,c.lon],15);
 Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'\u00a9 OpenStreetMap'}).addTo(tmap);
 const pts=trackRoutePts(d);
 tLine=Lf.polyline(pts,{color:'#2589FF',weight:3.5,dashArray:'7 7',opacity:.85}).addTo(tmap);
 Lf.marker([d.cust.lat,d.cust.lon],{icon:tIcon('pin','#22C55E')}).addTo(tmap).bindPopup(esc(L('Your Pin')));
 Lf.marker([d.merchant.lat,d.merchant.lon],{icon:tIcon('utensils','#F58220')}).addTo(tmap).bindPopup(esc(d.merchant.name));
 if(d.driver)tmkR=Lf.marker([d.driver.lat,d.driver.lon],{icon:tIcon('bike','#2589FF')}).addTo(tmap).bindPopup(esc(d.driver.name));
 fitTrackMap();
}
const _d3=draw;
draw=function(){_d3();if(S.trackOpen!=null)setTimeout(initTrack,0)};
const _lo=logout;
logout=function(){S.trackOpen=null;clearInterval(tpoll);tpoll=0;return _lo.apply(this,arguments)};

/* ---- admin: manual delivery PIN generation, SMS copy/tracking, audit history ---- */
const PIN_SMS_META={
 PIN_GENERATED:{label:'PIN Generated',cls:''},
 SMS_PENDING:{label:'SMS Pending',cls:'w'},
 SMS_SENT:{label:'SMS Sent',cls:''},
 CUSTOMER_CONFIRMED:{label:'Customer Confirmed PIN Received',cls:''}
};
const PIN_SMS_OPTIONS=[
 ['PIN_GENERATED','PIN Generated'],
 ['SMS_PENDING','SMS Pending'],
 ['SMS_SENT','SMS Sent'],
 ['CUSTOMER_CONFIRMED','Customer Confirmed PIN Received']
];
function pinSmsBadge(status){
 if(!status||!PIN_SMS_META[status])return '';
 const m=PIN_SMS_META[status];
 return `<span class="pill ${m.cls}" style="margin-left:4px;font-size:11px">${esc(m.label)}</span>`;
}
function copySmsText(text,msg){
 const done=()=>toast(msg||'SMS message copied');
 if(navigator.clipboard&&navigator.clipboard.writeText){
  navigator.clipboard.writeText(text).then(done).catch(()=>fallbackCopy(text,done));
 }else{
  fallbackCopy(text,done);
 }
}
function fallbackCopy(text,done){
 try{
  const ta=document.createElement('textarea');
  ta.value=text;
  ta.setAttribute('readonly','');
  ta.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  done();
 }catch{toast('Copy manually from the text box')}
}
function smsAppHref(phone,body){
 const num=String(phone||'').replace(/[^\d+]/g,'');
 const sep=typeof isIosDevice=='function'&&isIosDevice()?'&':'?';
 return `sms:${num}${sep}body=${encodeURIComponent(body||'')}`;
}
let _admPinCache=null;
async function openGeneratePinPrompt(){
 const raw=await askInput('Generate Delivery PIN','Enter Order ID.','Order ID (e.g. 12)','Continue','Cancel',{numeric:1,max:10});
 if(raw===null)return;
 const id=parseInt(raw,10);
 if(!Number.isInteger(id)||id<=0){toast('Enter a valid numeric Order ID.');return}
 return openAdminPinDlg(id);
}
async function openAdminPinDlg(id){
 closeDlg();
 const d=document.createElement('div');d.id='dlg';d.className='dlg';
 d.innerHTML=`<div class="dbox" role="dialog" aria-modal="true" style="max-width:520px"><div class="row"><h3 style="margin:0">Delivery PIN · #${esc(id)}</h3><button type="button" class="alt" style="min-height:34px;padding:4px 10px" onclick="closeDlg()">\u2715</button></div><div style="margin-top:12px">${typeof skHtml==='function'?skHtml('card'):'<p class="mut">Loading order details\u2026</p>'}</div></div>`;
 d.addEventListener('click',e=>{if(e.target===d)closeDlg()});
 document.body.append(d);
 try{
  const data=await api(`/admin/orders/${id}/pin`);
  _admPinCache=data;
  renderAdminPinDlg(id,data);
 }catch(e){
  closeDlg();
  pop(errTxt(e),'Generate Delivery PIN');
 }
}
function renderAdminPinDlg(id,data){
 const d=document.getElementById('dlg');
 if(!d)return;
 const o=data.order,c=data.customer,st=data.smsStatus,hist=data.history||[];
 const itemsTxt=(o.items||[]).map(i=>`${i.qty}\u00d7 ${i.name}`).join(', ');
 const smsMsg=data.smsMessage||'';
 const stInfo=PIN_SMS_META[st]||{label:data.hasPin?'PIN Generated':'Not Generated',cls:'w'};
 const historyHtml=hist.length
  ?hist.slice(0,12).map(h=>`<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px"><div class="row"><b>${esc(h.action)}</b><span class="mut">${new Date(h.createdAt).toLocaleString()}</span></div><div class="mut">${esc(h.actorName||h.actorRole||'System')} \u00b7 ${esc(h.channel||'')}${h.note?' \u2014 '+esc(h.note):''}</div></div>`).join('')
  :'<div class="mut" style="font-size:13px">No PIN actions recorded yet.</div>';

 const pinSection=data.hasPin?`
  <div class="card" style="margin:10px 0;border:1px solid rgba(245,130,32,.45);background:var(--tint-bg,rgba(245,130,32,.1))">
   <div class="row" style="margin-bottom:4px"><span class="mut" style="font-weight:700">ADMIN-ONLY 4-DIGIT PIN</span><span class="pill ${stInfo.cls}">${esc(stInfo.label)}</span></div>
   <div class="disp mono" style="font-size:34px;letter-spacing:10px;font-weight:800;text-align:center;margin:4px 0">${esc(data.pin)}</div>
   <div class="mut" style="text-align:center;font-size:12.5px">Send manually via SMS to the customer only. Never share with the driver.</div>
   ${(data.pinAttempts>0||data.pinLocked)?`<div class="err" style="margin-top:8px;text-align:center">${data.pinLocked?'PIN locked after '+data.maxPinAttempts+' failed attempts.':'Failed verification attempts: '+data.pinAttempts+'/'+data.maxPinAttempts}</div>`:''}
  </div>
  <div class="card" style="margin:10px 0;background:var(--surf)">
   <div class="row" style="margin-bottom:6px"><b>Manual Customer SMS</b><a class="mono" href="tel:${esc(c.phone)}">${esc(c.phone)}</a></div>
   <textarea id="admPinSmsTxt" readonly rows="5" style="width:100%;font-family:inherit;font-size:13px;line-height:1.45;resize:vertical">${esc(smsMsg)}</textarea>
   <div class="row" style="justify-content:flex-start;gap:8px;margin-top:8px">
    <button type="button" onclick="copyAdmPinSms()">COPY SMS MESSAGE</button>
    <a class="btn alt" href="${esc(smsAppHref(c.phone,smsMsg))}">Open SMS App</a>
    <button type="button" class="alt" onclick="resendAdmPinSms(${id})">Resend Same Message</button>
   </div>
  </div>
  <div class="card" style="margin:10px 0">
   <div style="font-weight:700;margin-bottom:8px">SMS Delivery Status</div>
   <div class="pills" style="gap:6px">${PIN_SMS_OPTIONS.map(([k,lbl])=>`<button type="button" class="pill2 ${st===k?'on':''}" onclick="setAdmPinSmsStatus(${id},'${k}')">${esc(lbl)}</button>`).join('')}</div>
  </div>
  <div class="card" style="margin:10px 0;border-color:rgba(239,28,58,.28)">
   <div class="row"><div><b>PIN Replacement</b><div class="mut" style="font-size:12.5px">Reuses same PIN on resend unless you explicitly authorize a new one.</div></div><button type="button" class="alt dng" onclick="admRegeneratePin(${id})">Regenerate PIN</button></div>
  </div>
 `:`
  <div class="card" style="margin:10px 0;border:1px solid rgba(245,130,32,.4);background:var(--tint-bg,rgba(245,130,32,.08))">
   <b>Confirm Delivery PIN Generation</b>
   <p class="mut" style="margin:6px 0 10px">Verify customer phone (<b class="mono">${esc(c.phone)}</b>) and assigned driver (<b>${esc(o.driver.name)}</b>), then generate a unique 4-digit delivery PIN.</p>
   <button type="button" style="width:100%" onclick="admGenerateNewPin(${id})">Confirm &amp; Generate Delivery PIN</button>
  </div>
 `;

 d.innerHTML=`<div class="dbox" role="dialog" aria-modal="true" style="max-width:540px;max-height:90vh;overflow:auto">
  <div class="row" style="margin-bottom:4px">
   <h3 class="mono" style="margin:0">PIN &amp; SMS \u00b7 Order #${o.id}</h3>
   <button type="button" class="alt" style="min-height:34px;padding:4px 10px" onclick="closeDlg()">\u2715</button>
  </div>
  <div class="mut">${esc(LBL[o.status]||o.status)} \u00b7 ${esc(o.merchantName)} (${esc(o.zoneName)})</div>
  <div class="card" style="margin:10px 0">
   <div class="row"><b>${esc(c.name)}</b><a class="mono" href="tel:${esc(c.phone)}">${esc(c.phone)}</a></div>
   <div class="mut" style="margin-top:4px">Driver: <b>${esc(o.driver.name)}</b> (${esc(o.driver.vehicle)})</div>
   ${itemsTxt?`<div class="mut" style="margin-top:4px">${esc(itemsTxt)}</div>`:''}
   <div class="row" style="margin-top:6px"><span class="mut">Total (COD)</span><b class="mono">${etb(o.total)}</b></div>
  </div>
  ${pinSection}
  <div class="card" style="margin:10px 0">
   <b style="display:block;margin-bottom:4px">PIN &amp; Verification Audit</b>
   <div style="max-height:170px;overflow:auto">${historyHtml}</div>
  </div>
  <div class="btns"><button type="button" class="alt" onclick="closeDlg()">Close</button></div>
 </div>`;
}
function copyAdmPinSms(){
 if(!_admPinCache||!_admPinCache.smsMessage)return;
 copySmsText(_admPinCache.smsMessage,'SMS message copied');
}
let _admPinBusy=false;
async function admGenerateNewPin(id){
 if(_admPinBusy)return;_admPinBusy=true;
 try{
  const data=await api(`/admin/orders/${id}/pin/generate`,{m:'POST',b:{channel:'ADMIN_WEB'}});
  _admPinCache=data;
  renderAdminPinDlg(id,data);
  toast('Delivery PIN generated');
  load();
 }catch(e){
  if(e.message=='PIN_ALREADY_EXISTS')openAdminPinDlg(id);
  else fail(e);
 }finally{_admPinBusy=false}
}
async function admRegeneratePin(id){
 if(_admPinBusy)return;
 const ok=await ask('Regenerate Delivery PIN?','This immediately invalidates the previous 4-digit PIN for Order #'+id+'. You must send the new SMS to the customer.','Authorize Regenerate','Keep Same PIN',true);
 if(!ok)return;
 _admPinBusy=true;
 try{
  const data=await api(`/admin/orders/${id}/pin/generate`,{m:'POST',b:{regenerate:true,authorizeRegenerate:true,channel:'ADMIN_WEB'}});
  _admPinCache=data;
  renderAdminPinDlg(id,data);
  toast('New Delivery PIN generated');
  load();
 }catch(e){fail(e)}finally{_admPinBusy=false}
}
async function setAdmPinSmsStatus(id,status){
 if(_admPinBusy)return;_admPinBusy=true;
 try{
  const data=await api(`/admin/orders/${id}/pin/sms-status`,{m:'PATCH',b:{status,channel:'ADMIN_WEB'}});
  _admPinCache=data;
  renderAdminPinDlg(id,data);
  const meta=PIN_SMS_META[status];
  toast(meta?meta.label:'SMS status updated');
  load();
 }catch(e){fail(e)}finally{_admPinBusy=false}
}
async function resendAdmPinSms(id){
 if(_admPinBusy)return;_admPinBusy=true;
 try{
  const data=await api(`/admin/orders/${id}/pin/resend-log`,{m:'POST',b:{channel:'ADMIN_WEB'}});
  _admPinCache=data;
  renderAdminPinDlg(id,data);
  if(data.smsMessage)copySmsText(data.smsMessage,'Same PIN SMS copied for resend');
  load();
 }catch(e){fail(e)}finally{_admPinBusy=false}
}

/* ---- admin: estimated prep minutes prompt on PREPARING, cancel reason, dispatch summary ---- */
function askPrepMinutesDlg(id){
 return new Promise(res=>{
  const old=document.getElementById('dlg3');if(old)old.remove();
  const d=document.createElement('div');d.id='dlg3';d.className='dlg';
  const chips=[10,15,20,30,45].map(m=>`<button type="button" class="pill2" onclick="document.getElementById('pm_in').value='${m}'">${m} min</button>`).join('');
  d.innerHTML=`<div class="dbox" role="dialog" aria-modal="true">
   <h3>Estimated Prep Time · #${esc(id)}</h3>
   <p class="mut" style="margin:6px 0 0">Ask the restaurant how many minutes the food needs, then start the 4-minute driver dispatch race.</p>
   <div class="gd-prep-chips">${chips}</div>
   <label style="margin-top:12px">Estimated minutes (1–180)<input id="pm_in" type="number" inputmode="numeric" min="1" max="180" step="1" value="15" style="width:100%;margin-top:4px"></label>
   <p class="err" id="pm_err" role="alert" style="margin:6px 0 0"></p>
   <div class="btns"><button type="button" class="alt" id="pm_no">Cancel</button><button type="button" id="pm_ok">Save &amp; Notify Riders</button></div>
  </div>`;
  const end=v=>{document.removeEventListener('keydown',kd);d.remove();res(v)};
  const submit=()=>{
   const n=parseInt(String(document.getElementById('pm_in')?.value||'').trim(),10);
   if(!Number.isInteger(n)||n<1||n>180){const er=document.getElementById('pm_err');if(er)er.textContent='Enter whole minutes between 1 and 180.';return}
   end(n);
  };
  const kd=e=>{if(e.key=='Escape')end(null);if(e.key=='Enter')submit()};
  d.addEventListener('click',e=>{if(e.target===d)end(null)});
  document.addEventListener('keydown',kd);
  document.body.append(d);
  document.getElementById('pm_no').onclick=()=>end(null);
  document.getElementById('pm_ok').onclick=submit;
  setTimeout(()=>{const i=document.getElementById('pm_in');if(i){i.focus();i.select()}},50);
 });
}
async function setSt2(id,s){
 let reason,prepMinutes;
 if(s=='CANCELLED'){reason=await askInput('Cancel order #'+id+'?','Tell the customer why (optional).','Reason','Cancel order','Back',{danger:1,max:120});if(reason===null){await load();return}}
 if(s=='PREPARING'){prepMinutes=await askPrepMinutesDlg(id);if(prepMinutes===null){await load();return}}
 act(()=>api(`/admin/orders/${id}/status`,{m:'PATCH',b:Object.assign({status:s},reason?{reason}:{},prepMinutes?{prepMinutes}:{})}));
}
const autoD2=()=>act(async()=>{const r=await api('/admin/dispatch/auto',{m:'POST'});const g=(r.skipped||[]).filter(x=>x.reason=='GPS_OUT_OF_DATE').length,off=(r.offered||[]).length,asg=(r.assigned||[]).length,sk=(r.skipped||[]).filter(x=>x.reason!='WAITING_DRIVER_RESPONSE').length;
 const parts=[];if(off)parts.push(`${off} rider${off==1?'':'s'} asked`);if(asg)parts.push(`${asg} assigned`);if(sk)parts.push(`${sk} waiting`);
 return (parts.length?parts.join(', '):'All orders handled')+(g?` (${g}: no rider has a recent location)`:'')});

const _aor=admOrdersRows;
admOrdersRows=function(list){
 const rows=admFilterOrders(list);
 let html=_aor(list);
 rows.forEach(o=>{
  const canPin=!['DELIVERED','CANCELLED'].includes(o.status)&&!!o.driver;
  if(!canPin&&!o.pinSmsStatus)return;
  const badge=pinSmsBadge(o.pinSmsStatus);
  const btn=canPin?`<button type="button" class="alt" style="margin-right:4px;border-color:rgba(245,130,32,.45)" onclick="openAdminPinDlg(${o.id})">${o.hasPin?'PIN / SMS':'Generate PIN'}</button>`:'';
  if(btn){
   const actRx=new RegExp(`(<td class="act">)(<button class="alt"[^>]*onclick="refund(?:Why)?\\(${o.id}\\)"[^>]*>)`);
   html=html.replace(actRx,`$1${btn}$2`);
  }
  if(badge){
   const ordRx=new RegExp(`(onclick="viewOrderDlg\\(${o.id}\\)"[\\s\\S]*?)(<td data-l="Customer">)`);
   html=html.replace(ordRx,`$1${badge}$2`);
  }
 });
 return html;
};

const _vod=viewOrderDlg;
viewOrderDlg=function(id){
 _vod(id);
 const o=(S.adm||[]).find(x=>x.id==id);
 if(!o||['DELIVERED','CANCELLED'].includes(o.status)||!o.driver)return;
 const d=document.getElementById('dlg');
 if(!d)return;
 const btns=d.querySelector('.btns');
 if(btns){
  const b=document.createElement('button');
  b.type='button';
  b.style.background='#F58220';
  b.style.color='#fff';
  b.textContent=o.hasPin?'Manage PIN / SMS':'Generate Delivery PIN';
  b.onclick=()=>openAdminPinDlg(o.id);
  btns.prepend(b);
 }
};

const _ao=adminOrders;
adminOrders=function(){
 return _ao()
  .replace(/onchange="setSt\(/g,'onchange="setSt2(')
  .replace('onclick="autoD()"','onclick="autoD2()"')
  .replace('onclick="phoneOrderDlg()">+ Record Phone Order</button>','onclick="phoneOrderDlg()">+ Record Phone Order</button> <button type="button" style="background:#F58220;color:#fff;border:0" onclick="openGeneratePinPrompt()">GENERATE DELIVERY PIN</button>');
};

async function fetchBackupData(){
 const r=await fetch(API+'/admin/backup',{credentials:'same-origin',headers:{'X-Requested-With':'fetch',...(typeof S.tok==='string'?{Authorization:'Bearer '+S.tok}:{})}});
 if(!r.ok)throw new Error('ERROR');
 return r.json();
}
function triggerFileDownload(blob,filename){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
function csvCell(v){
 let s=v==null?'':String(v).replace(/\r?\n/g,' ');
 if(/^[=+\-@\t\r]/.test(s))s="'"+s;
 return `"${s.replace(/"/g,'""')}"`;
}
function csvRow(arr){return arr.map(csvCell).join(',')}
async function downloadBackup(){
 try{const data=await fetchBackupData();
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
  triggerFileDownload(blob,'go-delivery-backup-'+new Date().toISOString().slice(0,10)+'.json');
  toast('Formatted JSON backup downloaded')}
 catch(e){toast('Backup failed. Try again.')}
}
async function downloadBackupCsv(){
 try{const data=await fetchBackupData(),dt=new Date().toISOString().slice(0,10),lines=[];
  const sum=data.summary||{};const vis=sum.visitors||{};
  const merMap=Object.fromEntries((data.merchants||[]).map(m=>[m.id,m.name]));
  const usrMap=Object.fromEntries((data.users||[]).map(u=>[u.id,u]));
  const drvMap=Object.fromEntries((data.drivers||[]).map(d=>[d.id,d.name]));
  const zoneMap=Object.fromEntries((data.zones||[]).map(z=>[z.id,z.name]));
  const itemsByOrd={};
  (data.orderItems||[]).forEach(it=>{(itemsByOrd[it.orderId]=itemsByOrd[it.orderId]||[]).push(`${it.qty}x ${it.name}`)});
  lines.push('GO DELIVERY ORGANIZED REPORT ('+dt+')');
  lines.push(csvRow(['Generated At',data.at||new Date().toISOString(),'Version',data.version||'']));
  lines.push(csvRow(['Total Orders',sum.totalOrders??(data.orders||[]).length,'Delivered Orders',sum.deliveredOrders??0,'Delivered Sales ETB',sum.deliveredSalesEtb??0,'Total Visitors',vis.totalVisits??0,'Unique Visitors',vis.totalUnique??0]));
  lines.push('');
  lines.push('ORDERS');
  lines.push(csvRow(['Order #','Date','Status','Shop','Zone','Customer','Customer Phone','Driver','Subtotal ETB','Delivery Fee ETB','Tip ETB','Total ETB','Platform Cut ETB','Refunded','Items','Delivery Note']));
  (data.orders||[]).forEach(o=>{
   const u=usrMap[o.userId]||{};
   lines.push(csvRow([
    '#'+o.id, o.createdAt?new Date(o.createdAt).toLocaleString():'', o.status,
    o.merchantName||merMap[o.merchantId]||'', o.zoneName||zoneMap[o.zoneId]||'',
    o.customerName||u.name||'', o.customerPhone||u.phone||'', o.driverName||drvMap[o.driverId]||'',
    o.subtotal, o.deliveryFee, o.tip, o.total, o.platformCut||0, o.refunded?'Yes':'No',
    (itemsByOrd[o.id]||[]).join('; '), o.deliveryNote||''
   ]));
  });
  lines.push('');
  lines.push('SHOPS & MERCHANTS');
  lines.push(csvRow(['ID','Shop Name','Category','Zone','Address','Approved','Active','Commission %']));
  (data.merchants||[]).forEach(m=>{
   lines.push(csvRow([m.id,m.name,m.vertical,zoneMap[m.zoneId]||'',m.address||'',m.approved?'Yes':'No',m.active?'Yes':'No',m.commissionPct]));
  });
  lines.push('');
  lines.push('DRIVERS');
  lines.push(csvRow(['ID','Name','Vehicle','Zone','Status','Last Seen']));
  (data.drivers||[]).forEach(d=>{
   lines.push(csvRow([d.id,d.name,d.vehicle,zoneMap[d.zoneId]||'',d.status,d.lastSeen?new Date(d.lastSeen).toLocaleString():'Never']));
  });
  lines.push('');
  lines.push('CUSTOMERS & STAFF');
  lines.push(csvRow(['ID','Name','Phone','Role','Joined']));
  (data.users||[]).forEach(u=>{
   lines.push(csvRow([u.id,u.name,u.phone,u.role,u.createdAt?new Date(u.createdAt).toLocaleString():'']));
  });
  lines.push('');
  lines.push('INQUIRIES & FEEDBACK');
  lines.push(csvRow(['ID','Date','Category','Status','Name','Phone','Email','Message','Admin Note']));
  (data.inquiries||[]).forEach(q=>{
   lines.push(csvRow([q.id,q.createdAt?new Date(q.createdAt).toLocaleString():'',q.kind,q.status,q.name,q.phone,q.email||'',q.message,q.adminNote||'']));
  });
  const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
  triggerFileDownload(blob,'go-delivery-spreadsheet-'+dt+'.csv');
  toast('Spreadsheet report (.csv) downloaded')}
 catch(e){toast('Spreadsheet export failed. Try again.')}
}
async function downloadBackupReport(){
 try{const data=await fetchBackupData(),dt=new Date().toISOString().slice(0,10);
  const sum=data.summary||{};const vis=sum.visitors||{};
  const merMap=Object.fromEntries((data.merchants||[]).map(m=>[m.id,m.name]));
  const usrMap=Object.fromEntries((data.users||[]).map(u=>[u.id,u]));
  const drvMap=Object.fromEntries((data.drivers||[]).map(d=>[d.id,d.name]));
  const zoneMap=Object.fromEntries((data.zones||[]).map(z=>[z.id,z.name]));
  const itemsByOrd={};
  (data.orderItems||[]).forEach(it=>{(itemsByOrd[it.orderId]=itemsByOrd[it.orderId]||[]).push(`${it.qty}\u00d7 ${it.name}`)});
  const stBg={CONFIRMED:'#2589FF',PREPARING:'#F58220',ASSIGNED:'#7C3AED',ON_THE_WAY:'#0891B2',DELIVERED:'#16A34A',CANCELLED:'#DC2626'};
  const ordRows=(data.orders||[]).map(o=>{
   const u=usrMap[o.userId]||{},bg=stBg[o.status]||'#2589FF';
   return `<tr><td><b>#${o.id}</b></td><td>${esc(o.createdAt?new Date(o.createdAt).toLocaleString():'')}</td><td><span class="badge" style="background:${bg}">${esc(o.status)}</span></td><td>${esc(o.merchantName||merMap[o.merchantId]||'')}</td><td>${esc(o.customerName||u.name||'')} (${esc(o.customerPhone||u.phone||'')})</td><td>${esc(o.driverName||drvMap[o.driverId]||'\u2014')}</td><td>${esc((itemsByOrd[o.id]||[]).join(', '))}</td><td><b>ETB ${Math.round(o.total)}</b></td></tr>`;
  }).join('')||'<tr><td colspan="8">No orders recorded.</td></tr>';
  const shopRows=(data.merchants||[]).map(m=>`<tr><td>#${m.id}</td><td><b>${esc(m.name)}</b></td><td>${esc(m.vertical)}</td><td>${esc(zoneMap[m.zoneId]||'')}</td><td>${m.approved&&m.active?'Live':'Paused/Pending'}</td><td>${m.commissionPct}%</td></tr>`).join('');
  const inqRows=(data.inquiries||[]).map(q=>`<tr><td>#${q.id}</td><td>${esc(q.kind)}</td><td>${esc(q.status)}</td><td>${esc(q.name)} (${esc(q.phone)})</td><td>${esc(q.message)}</td></tr>`).join('')||'<tr><td colspan="5">No inquiries yet.</td></tr>';
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>GO DELIVERY Report - ${dt}</title><style>body{font-family:system-ui,-apple-system,sans-serif;margin:28px;color:#0f172a;background:#f8fafc}h1{margin:0 0 4px}h2{margin:24px 0 10px;font-size:18px;border-bottom:2px solid #e2e8f0;padding-bottom:4px}.mut{color:#475569;font-size:13px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:16px 0}.kpi{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px}.kpi b{display:block;font-size:20px;margin-top:4px}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e2e8f0;font-size:13px}th,td{padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top}th{background:#f1f5f9;font-size:11px;text-transform:uppercase;letter-spacing:.05em}.badge{color:#fff;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;display:inline-block}@media print{body{margin:10px;background:#fff}}</style></head><body><h1>GO DELIVERY — Organized Report</h1><div class="mut">Generated ${esc(new Date(data.at||Date.now()).toLocaleString())} · Version ${esc(data.version||'')}</div><div class="grid"><div class="kpi"><span class="mut">Total Orders</span><b>${sum.totalOrders??(data.orders||[]).length}</b></div><div class="kpi"><span class="mut">Delivered Orders</span><b>${sum.deliveredOrders??0}</b></div><div class="kpi"><span class="mut">Delivered Sales</span><b>ETB ${Math.round(sum.deliveredSalesEtb??0)}</b></div><div class="kpi"><span class="mut">Total Visitors</span><b>${vis.totalUnique??0} (${vis.totalVisits??0} visits)</b></div><div class="kpi"><span class="mut">Active Shops</span><b>${(data.merchants||[]).length}</b></div><div class="kpi"><span class="mut">Drivers</span><b>${(data.drivers||[]).length}</b></div></div><h2>Orders (${(data.orders||[]).length})</h2><table><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Shop</th><th>Customer</th><th>Driver</th><th>Items</th><th>Total</th></tr></thead><tbody>${ordRows}</tbody></table><h2>Shops &amp; Merchants (${(data.merchants||[]).length})</h2><table><thead><tr><th>ID</th><th>Name</th><th>Category</th><th>Zone</th><th>Status</th><th>Commission</th></tr></thead><tbody>${shopRows}</tbody></table><h2>Inquiries &amp; Feedback (${(data.inquiries||[]).length})</h2><table><thead><tr><th>ID</th><th>Category</th><th>Status</th><th>Contact</th><th>Message</th></tr></thead><tbody>${inqRows}</tbody></table></body></html>`;
  const blob=new Blob([html],{type:'text/html;charset=utf-8'});
  triggerFileDownload(blob,'go-delivery-report-'+dt+'.html');
  toast('Printable HTML report downloaded')}
 catch(e){toast('Report export failed. Try again.')}
}
const _adm=admin;
admin=function(){return _adm()+`<h2 id="adm-backup" style="margin:18px 0 8px">Backup &amp; Organized Exports</h2><div class="card"><p class="mut" style="margin:0 0 10px">Download clean, readable reports for Excel / Google Sheets, a printable HTML summary, or a formatted full JSON backup (no passwords or PINs).</p><div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap"><button onclick="downloadBackupCsv()">Download Spreadsheet (.csv)</button><button class="alt" onclick="downloadBackupReport()">Printable Report (.html)</button><button class="alt" onclick="downloadBackup()">Full JSON Backup (.json)</button></div></div>`};

/* ---- a session restored at start used the old live updates: reconnect with a ticket ---- */
if(S.tok&&S.gate=='ok')live();
draw();
