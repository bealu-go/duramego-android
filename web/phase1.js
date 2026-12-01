/* phase1.js v1.14 - safer live updates (one-time ticket), live rider tracking, delivery PIN, cancel reasons,
   admin backup. Loaded AFTER guest.js. Works with server 1.5.0. */
Object.assign(TXT,{
 INVALID_TRANSITION:'That status change is not allowed for this order.',
 BAD_PIN:'Wrong PIN. Ask the customer for the 4-digit PIN.',
 TOO_MANY_PIN:'Too many wrong PINs. Wait 30 minutes, then try again.',
 TOO_MANY_OPEN_ORDERS:'You already have 3 orders in progress. Please wait for one to finish.',
 NOT_FOUND:'Not found.'
});
Object.assign(AM,{
"Delivery PIN":"የመረከቢያ ኮድ (PIN)","Give this PIN to your rider when your order arrives.":"ዕቃው ሲደርስዎት ይህን ባለ 4 ቁጥር ኮድ ለአድራሹ ይንገሩት።",
"Track rider":"አድራሹን በካርታ ይዩ","Rider location is out of date.":"የአድራሹ መገኛ ለጥቂት ጊዜ አልታደሰም።","Waiting for the rider\u2019s location\u2026":"የአድራሹን ቦታ በመጠበቅ ላይ…",
"Updated":"የታደሰው","sec ago":"ሰከንድ በፊት","Rejected by the restaurant":"ምግብ ቤቱ ትዕዛዙን አልተቀበለውም",
"You already have 3 orders in progress. Please wait for one to finish.":"አስቀድሞ 3 ትዕዛዞች በመንገድ ላይ አሉ። እባክዎ አንዱ እስኪደርስ ይጠብቁ።",
"Restaurant":"ምግብ ቤት","You":"እርስዎ","Enter the 4-digit PIN.":"ባለ 4 ቁጥር ኮዱን ያስገቡ።",
"That status change is not allowed for this order.":"ይህን የትዕዛዝ ሁኔታ መቀየር አይቻልም።",
"Wrong PIN. Ask the customer for the 4-digit PIN.":"ኮዱ ትክክል አይደለም። ደንበኛውን ባለ 4 ቁጥር ኮዱን ይጠይቁ።",
"Too many wrong PINs. Wait 30 minutes, then try again.":"ብዙ የተሳሳተ ኮድ አስገብተዋል። 30 ደቂቃ ቆይተው ይሞክሩ።"
});

/* ---- live updates: a one-time ticket instead of the login token in the web address ---- */
let esT=0,esTry=0,drvLocAt=0;
live=function(){
 if(es){try{es.close()}catch{}es=null}clearTimeout(esT);
 const types=['order.created','order.status','order.refunded','order.assigned','order.cancelled','driver.offer','driver.offer.closed','merchant.registered','menu.pending','inquiry.created','inquiry.updated'];
 const connect=async()=>{
  if(!S.tok)return;
  try{
   const t=await api('/events/ticket',{m:'POST'});
   if(!S.tok)return;
   const e=new EventSource(API+'/events?ticket='+encodeURIComponent(t.ticket));es=e;
   types.forEach(k=>e.addEventListener(k,ev=>{
    if((k=='order.assigned'||k=='driver.offer'||k=='order.cancelled'||(k=='order.created'&&S.user&&S.user.role=='MERCHANT')||(k=='inquiry.created'&&S.user&&S.user.role=='ADMIN'))&&navigator.vibrate)navigator.vibrate([300,150,300]);
    if(['order.created','order.status','order.assigned','driver.offer','order.cancelled','inquiry.created'].includes(k)){
     try{
      const d=ev&&ev.data?JSON.parse(ev.data):{};
      const st=d.status&&typeof L=='function'?L(d.status):d.status;
      const msg=k=='driver.offer'?L('New delivery request — tap to accept'):k=='order.assigned'?L('New delivery assigned'):k=='order.cancelled'?L('Order was cancelled'):k=='order.created'?L('New order received'):k=='inquiry.created'?L('New feedback / partner request received'):L('Order update')+(st?': '+st:'');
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
     drvLocAt=n;api('/admin/drivers').then(r=>{S.drv=r;if((S.atab||'over')=='drv'&&!editing())draw()}).catch(()=>{});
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

/* ---- driver: finish a delivery with the customer's PIN ---- */
async function dDeliver(id){
 const pin=await askInput('Delivery PIN','Ask the customer for the 4-digit PIN to finish this delivery.','0000','Confirm delivery','Back',{numeric:1,max:4,big:1});
 if(pin===null)return;
 if(!/^\d{4}$/.test(pin))return toast(L('Enter the 4-digit PIN.'));
 act(()=>api(`/driver/orders/${id}/status`,{m:'PATCH',b:{status:'DELIVERED',pin}}));
}
const _dov=driverOrdersView;
driverOrdersView=function(){return _dov().replace(/dStatus\((\d+),'DELIVERED'\)/g,'dDeliver($1)').replace(/>Delivered<\/button>/g,'>Delivered \u00b7 enter PIN</button>')};

/* ---- customer: PIN card, Track rider button, cancel reason ---- */
const _tc=trackCard;
trackCard=function(o){
 let h=_tc(o),extra='';
 const on=o.status=='ASSIGNED'||o.status=='ON_THE_WAY';
 if(on&&o.deliveryPin)extra+=`<div class="card" style="margin:10px 0 0;text-align:center;background:var(--tint-bg,rgba(37,137,255,.12))"><div class="mut">${L('Delivery PIN')}</div><div class="disp" style="font-size:30px;letter-spacing:8px;font-weight:800">${esc(o.deliveryPin)}</div><div class="mut">${L('Give this PIN to your rider when your order arrives.')}</div></div>`;
 if(on&&o.driver)extra+=`<p><button class="ibtn" onclick="openTrack(${o.id})">${ico('pin',16)} ${L('Track rider')}</button></p>`;
 return h.replace(/<\/div>\s*$/,extra+'</div>');
};
const _pc=pastCard;
pastCard=function(o){let h=_pc(o);if(o.status=='CANCELLED'&&o.cancelReason)h=h.replace(/(<div class="pr">[\s\S]*?)<\/div>/,(m,a)=>a+' \u00b7 '+esc(L(o.cancelReason))+'</div>');return h};

/* ---- live tracking page ---- */
let tmap=null,tmkR=null,tpoll=0,tlast=0;
function openTrack(id){S.trackOpen=id;S.trackData=null;S.trackReady=false;draw();scrollTo(0,0);loadTrack(true)}
function closeTrack(){S.trackOpen=null;clearInterval(tpoll);tpoll=0;if(tmap){try{tmap.remove()}catch{}tmap=null}tmkR=null;draw()}
const _cm=custMain;
custMain=function(){if(S.trackOpen!=null)return trackPage();return _cm()};
function trackInfo(){const d=S.trackData;if(!d)return `<p class="mut">${L('Loading\u2026')}</p>`;
 const r=d.driver;if(!r)return `<p class="mut">${L('Waiting for the rider\u2019s location\u2026')}</p>`;
 const ago=r.lastSeen?Math.max(0,Math.round((Date.now()-new Date(r.lastSeen))/1000)):null,old=ago==null||ago>180;
 return `<div class="row"><b style="display:inline-flex;align-items:center;gap:6px">${ico('bike',16)} ${esc(r.name)}</b><span class="mut">${esc(r.vehicle)}</span></div>${old?`<p class="mut" style="margin:6px 0 0">${L('Rider location is out of date.')}</p>`:(ago!=null?`<p class="mut" style="margin:6px 0 0">${L('Updated')} ${ago} ${L('sec ago')}</p>`:'')}`
 +(d.pin?`<div style="text-align:center;margin-top:10px"><div class="mut">${L('Delivery PIN')}</div><div class="disp" style="font-size:28px;letter-spacing:8px;font-weight:800">${esc(d.pin)}</div></div>`:'')}
function trackPage(){return `<div class="view"><div class="row" style="justify-content:flex-start;gap:12px"><button class="alt ibtn" aria-label="${L('Back')}" onclick="closeTrack()">${ico('arrowLeft',18)}</button><h2 style="margin:0">${L('Track rider')}</h2></div><div id="tmap" style="height:52vh;border-radius:18px;overflow:hidden;background:var(--card);margin-top:12px"></div><p class="err" id="tmerr"></p><div class="card" id="tinfo">${trackInfo()}</div></div>`}
async function loadTrack(force){
 const id=S.trackOpen;if(id==null)return;
 const now=Date.now(),gap=(es&&es.readyState===1)?30000:12000;
 if(!force&&(document.hidden||now-tlast<gap))return;
 tlast=now;
 try{const d=await api(`/orders/${id}/track`);if(S.trackOpen!=id)return;
  if(d.status!='ASSIGNED'&&d.status!='ON_THE_WAY'){closeTrack();load();return}
  S.trackData=d;
  if(!S.trackReady){S.trackReady=true;draw()}
  else{const i=document.getElementById('tinfo');if(i)i.innerHTML=trackInfo();if(d.driver)moveRider(d.driver.lat,d.driver.lon)}
  if(!tpoll)tpoll=setInterval(()=>loadTrack(false),12000);
 }catch(e){const m=document.getElementById('tmerr');if(m)m.textContent=errTxt(e)}
}
function moveRider(lat,lon){if(!tmap)return;const Lf=window.L;if(tmkR)tmkR.setLatLng([lat,lon]);else tmkR=Lf.marker([lat,lon],{icon:tIcon('bike','#2589FF')}).addTo(tmap)}
function trackMove(ev){if(S.trackOpen==null||ev.orderId!=S.trackOpen||!S.trackData)return;
 S.trackData.driver=Object.assign(S.trackData.driver||{name:'',vehicle:''},{lat:ev.lat,lon:ev.lon,lastSeen:new Date(ev.at).toISOString()});
 const i=document.getElementById('tinfo');if(i)i.innerHTML=trackInfo();moveRider(ev.lat,ev.lon)}
const tIcon=(k,bg)=>window.L.divIcon({html:`<div style="width:34px;height:34px;border-radius:50%;background:${bg||'#2589FF'};color:#fff;display:grid;place-items:center;border:2.5px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.32)">${ico(k,17)}</div>`,className:'',iconSize:[34,34],iconAnchor:[17,17]});
async function initTrack(){
 const el=document.getElementById('tmap');if(!el)return;if(tmap&&tmap.getContainer()===el)return;
 if(tmap){try{tmap.remove()}catch{}tmap=null;tmkR=null}
 try{await loadLeaflet()}catch{const m=document.getElementById('tmerr');if(m)m.textContent=L('The map could not load. Check your internet and try again.');return}
 const Lf=window.L,d=S.trackData;if(!d||!document.getElementById('tmap'))return;
 const c=d.driver||{lat:d.cust.lat,lon:d.cust.lon};
 tmap=Lf.map(document.getElementById('tmap')).setView([c.lat,c.lon],15);
 Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'\u00a9 OpenStreetMap'}).addTo(tmap);
 Lf.marker([d.cust.lat,d.cust.lon],{icon:tIcon('pin','#22C55E')}).addTo(tmap);
 Lf.marker([d.merchant.lat,d.merchant.lon],{icon:tIcon('utensils','#0F172A')}).addTo(tmap);
 if(d.driver)tmkR=Lf.marker([d.driver.lat,d.driver.lon],{icon:tIcon('bike','#2589FF')}).addTo(tmap);
 const pts=[[d.cust.lat,d.cust.lon],[d.merchant.lat,d.merchant.lon]];if(d.driver)pts.push([d.driver.lat,d.driver.lon]);
 try{tmap.fitBounds(pts,{padding:[40,40],maxZoom:16})}catch{}
}
const _d3=draw;
draw=function(){_d3();if(S.trackOpen!=null)setTimeout(initTrack,0)};
const _lo=logout;
logout=function(){S.trackOpen=null;clearInterval(tpoll);tpoll=0;return _lo.apply(this,arguments)};

/* ---- admin: cancel with a reason, clearer dispatch result, backup download ---- */
async function setSt2(id,s){
 let reason;
 if(s=='CANCELLED'){reason=await askInput('Cancel order #'+id+'?','Tell the customer why (optional).','Reason','Cancel order','Back',{danger:1,max:120});if(reason===null){await load();return}}
 act(()=>api(`/admin/orders/${id}/status`,{m:'PATCH',b:Object.assign({status:s},reason?{reason}:{})}));
}
const autoD2=()=>act(async()=>{const r=await api('/admin/dispatch/auto',{m:'POST'});const g=(r.skipped||[]).filter(x=>x.reason=='GPS_OUT_OF_DATE').length,off=(r.offered||[]).length,asg=(r.assigned||[]).length,sk=(r.skipped||[]).filter(x=>x.reason!='WAITING_DRIVER_RESPONSE').length;
 const parts=[];if(off)parts.push(`${off} rider${off==1?'':'s'} asked`);if(asg)parts.push(`${asg} assigned`);if(sk)parts.push(`${sk} waiting`);
 return (parts.length?parts.join(', '):'All orders handled')+(g?` (${g}: no rider has a recent location)`:'')});
const _ao=adminOrders;
adminOrders=function(){return _ao().replace(/onchange="setSt\(/g,'onchange="setSt2(').replace('onclick="autoD()"','onclick="autoD2()"')};
async function downloadBackup(){
 try{const r=await fetch(API+'/admin/backup',{credentials:'same-origin',headers:{'X-Requested-With':'fetch',...(typeof S.tok==='string'?{Authorization:'Bearer '+S.tok}:{})}});if(!r.ok)throw new Error('ERROR');
  const b=await r.blob(),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='go-delivery-backup-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('Backup downloaded')}
 catch(e){toast('Backup failed. Try again.')}
}
const _adm=admin;
admin=function(){return _adm()+`<h2 style="margin:18px 0 8px">Backup</h2><div class="card"><p class="mut" style="margin:0 0 8px">Download a copy of your orders, shops, riders and settings (no passwords). Keep it somewhere private. Do this every week.</p><button onclick="downloadBackup()">Download backup</button></div>`};

/* ---- a session restored at start used the old live updates: reconnect with a ticket ---- */
if(S.tok&&S.gate=='ok')live();
draw();
