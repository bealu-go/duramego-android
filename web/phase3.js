/* phase3.js v1.17 - Phase 2 step 2 and Phase 3 step 1:
   customer receipts, ratings and reviews, notification centre, refund reasons, downloadable money statement.
   Loaded AFTER phase2.js. Works with server 1.7.0. */
Object.assign(TXT,{ALREADY_REVIEWED:'You already rated this order.'});
(function(){const add={
 'Notifications':'ማሳወቂያዎች','No notifications yet':'እስካሁን ማሳወቂያ የለም','Order updates will appear here.':'የትዕዛዝዎ መረጃዎች እዚህ ይታያሉ።',
 'Receipt':'ደረሰኝ','Rate':'ደረጃ ስጥ','You rated':'ደረጃ ሰጥተዋል','Rate your order':'ለትዕዛዝዎ ደረጃ ይስጡ',
 'How was the shop?':'ምግብ ቤቱ ወይም ሱቁ እንዴት ነበር?','How was the restaurant?':'ምግብ ቤቱ ወይም ሱቁ እንዴት ነበር?','How was the rider?':'አድራሹ እንዴት ነበር?','Comment (optional)':'አስተያየት (ካለዎት)','Send':'ላክ',
 'Please choose stars for the shop.':'እባክዎ ለሱቁ ኮከብ ይምረጡ።','Please choose stars for the restaurant.':'እባክዎ ለምግብ ቤቱ ኮከብ ይምረጡ።','Thank you for your feedback':'ስለ አስተያየትዎ እናመሰግናለን!',
 'You already rated this order.':'ለዚህ ትዕዛዝ አስቀድመው ደረጃ ሰጥተዋል።','Receipt no.':'የደረሰኝ ቁጥር','Date':'ቀን','Subtotal':'የዕቃዎቹ ዋጋ',
 'Delivery fee':'የማድረሻ ዋጋ','Tip':'ጉርሻ','Total':'ጠቅላላ','Paid in cash on delivery':'ሲደርስ በጥሬ ገንዘብ ተከፍሏል','Refunded':'ገንዘብ ተመልሷል',
 'Share':'አጋራ','Close':'ዝጋ','Receipt copied':'ደረሰኙ ተቀድቷል','Could not share. Take a screenshot instead.':'ማጋራት አልተቻለም። ስክሪን ሾት ያንሱ።',
 'Loading\u2026':'በመጫን ላይ…','Receipt not found.':'ደረሰኙ አልተገኘም።',
 'Your Delivery PIN':'የመረከቢያ ኮድዎ (PIN)','Copy PIN':'ኮዱን ቅዳ',
 'Your 4-digit delivery PIN will appear right here as soon as a rider is assigned.':'አድራሽ እንደተመደበ ባለ 4 ቁጥር የመረከቢያ ኮድዎ እዚሁ ላይ ይታያል።',
 'Share this 4-digit PIN with your rider only after receiving your order.':'ትዕዛዝዎን ከተቀበሉ በኋላ ብቻ ይህን ባለ 4 ቁጥር ኮድ ለአድራሹ ይንገሩት።',
 'Delivery PIN via Telegram':'የመረከቢያ ኮድ በቴሌግራም',
 'Your 4-digit PIN was sent directly to your Telegram Bot chat. Share it with your rider only after receiving your order.':'ባለ 4 ቁጥር ኮድዎ በቴሌግራም ቦት ተልኳል። ትዕዛዝዎን ከተቀበሉ በኋላ ለአድራሹ ይንገሩት።',
 'Still to hand in to owner':'ለባለቤቱ የሚያስረክቡት ቀሪ ገንዘብ','Must hand in':'ማስረከብ ያለብዎት','Handed in':'ያስረከቡት',
 'Cash collected':'የሰበሰቡት ገንዘብ','You keep':'የእርስዎ ድርሻ','Tips':'ጉርሻ','Collected':'የተሰበሰበ','Hand in':'የሚረከብ',
 'Hand-in payment records':'ያስረከቡት ገንዘብ ዝርዝር','Cash handed in':'የገንዘብ ርክክብ',
 'No hand-ins recorded in this period yet.':'በዚህ ጊዜ ውስጥ የተመዘገበ ርክክብ የለም።',
 'No deliveries in this period yet.':'በዚህ ጊዜ ውስጥ መላኪያ የለም።'};
 for(const k in add)AM[k]=add[k]})();

const starSvg=(on,sz)=>`<svg class="ico" viewBox="0 0 24 24" width="${sz||14}" height="${sz||14}" fill="${on?'#F5B942':'none'}" stroke="${on?'#F5B942':'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>`;
const stars=n=>`<span style="display:inline-flex;align-items:center;gap:2px;vertical-align:-.15em">${[1,2,3,4,5].map(i=>starSvg(i<=n,14)).join('')}</span>`;
const ratingTag=m=>m&&m.rating&&m.rating.count?`<span class="mut" style="display:inline-flex;align-items:center;gap:3px;margin-left:6px"> ${starSvg(1,13)} ${Number(m.rating.avg).toFixed(1)} (${m.rating.count})</span>`:'';

/* ---- load the notification count with the other data (customers only) and the ratings for restaurant owners ---- */
const _p3load=load;
load=async function(){
 const r=await _p3load.apply(this,arguments);
 if(S.user){
  try{const n=await api('/notifications'),old=S.nunread;S.nlist=n.items;S.nunread=n.unread;if(old!==n.unread&&!editing())draw()}catch(e){}
 }
 return r;
};
const _p3lm=loadMerchant;
loadMerchant=async function(){
 try{S.mrev=await api('/merchant/reviews')}catch(e){}
 return _p3lm.apply(this,arguments);
};

/* ---- the bell in the top bar ---- */
const _p3draw=draw;
draw=function(){
 _p3draw();
 try{const cb=document.getElementById('callb');if(cb)cb.style.display=(S.gate=='ok'&&S.user&&S.user.role!='CUSTOMER')?'none':''}catch(e){}
 try{if(S.gate=='ok'&&S.user){const e=$('#lg');if(e)e.innerHTML=`<button class="alt iconbtn" onclick="openNotes()" aria-label="${L('Notifications')}" title="${L('Notifications')}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>${S.nunread?'<span class="dot"></span>':''}</button>`+e.innerHTML}}catch(e){}
};

/* ---- one place to close every page this file adds ---- */
function closeP3(){S.rv=null;S.rc=null;S.notesOpen=false}
const _p3gt=goTab;
goTab=function(t){closeP3();return _p3gt.apply(this,arguments)};
const _p3lo=logout;
logout=function(){closeP3();S.nlist=null;S.nunread=0;return _p3lo.apply(this,arguments)};
const _p3cm=custMain;
custMain=function(){
 if(S.rv)return reviewPage();
 if(S.rc)return receiptPage();
 if(S.notesOpen)return notesPage();
 return _p3cm();
};
/* Android back button: close our pages (and the rider map) instead of leaving the app */
(function(){
 const ob=onBack;
 removeEventListener('popstate',ob);
 addEventListener('popstate',function(){
  if(document.getElementById('dlg3')||document.getElementById('dlg2'))return ob();
  if(S.gate=='ok'&&(S.rv||S.rc||S.notesOpen)){closeP3();draw();scrollTo(0,0);history.pushState({go:1},'');return}
  if(S.gate=='ok'&&S.trackOpen!=null){closeTrack();history.pushState({go:1},'');return}
  return ob();
 });
})();

/* ---- notification centre ---- */
async function openNotes(){
 S.notesOpen=true;draw();scrollTo(0,0);
 try{
  const n=await api('/notifications');S.nlist=n.items;S.nunread=n.unread;if(S.notesOpen)draw();
  if(n.unread){await api('/notifications/read',{m:'POST'});S.nunread=0;if(S.notesOpen)draw()}
 }catch(e){}
}
function closeNotes(){S.notesOpen=false;draw();scrollTo(0,0)}
function notesPage(){
 const l=S.nlist||[],am=S.lang=='am';
 const when=t=>{const d=new Date(t);return d.toLocaleDateString(undefined,{day:'numeric',month:'short'})+' \u00b7 '+d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})};
 return `<div class="view"><div class="row" style="justify-content:flex-start;gap:12px"><button class="alt ibtn" onclick="closeNotes()" aria-label="${L('Back')}">${ico('arrowLeft',18)}</button><h2 style="margin:0;font-size:24px">${L('Notifications')}</h2></div>`+
 (l.length?l.map(n=>`<div class="card" style="margin-top:10px${n.read?'':';border-color:#2589FF'}${n.orderId&&S.user.role=='CUSTOMER'?';cursor:pointer':''}"${n.orderId&&S.user.role=='CUSTOMER'?` onclick="S.notesOpen=false;goTab('orders')"`:''}><div>${esc(am?n.am:n.en)}</div><div class="mut" style="margin-top:4px">${when(n.at)}${n.orderId?' \u00b7 #'+n.orderId:''}</div></div>`).join('')
  :`<div class="card" style="text-align:center;margin-top:12px"><div class="empty-ico">${ico('bell',34)}</div><b>${L('No notifications yet')}</b><p class="mut">${L('Order updates will appear here.')}</p></div>`)+
 `</div>`;
}
const _p3nb=navBar;
navBar=function(){return _p3nb().replace(/(onclick="goTab\('me'\)"[^>]*>[\s\S]*?)<\/button>/,(m,a)=>a+(S.nunread?'<span class="dot"></span>':'')+'</button>')};

/* ---- receipts ---- */
async function openReceipt(id){
 const rc=S.rc={id,d:null,err:false};draw();scrollTo(0,0);
 try{rc.d=await api(`/orders/${id}/receipt`)}catch(e){rc.err=true}
 if(S.rc===rc)draw();
}
function closeReceipt(){S.rc=null;draw();scrollTo(0,0)}
function receiptText(d){
 const lines=['GO DELIVERY','Receipt '+d.receiptNo,new Date(d.at).toLocaleString(),d.shop,''];
 d.items.forEach(i=>lines.push(i.qty+' x '+i.name+'  '+etb(i.price*i.qty)));
 lines.push('','Subtotal '+etb(d.subtotal),'Delivery fee '+etb(d.deliveryFee),'Tip '+etb(d.tip),'Total '+etb(d.total),'Paid in cash on delivery');
 if(d.refunded)lines.push('REFUNDED');
 return lines.join('\n');
}
async function shareReceipt(){
 const d=S.rc&&S.rc.d;if(!d)return;
 const t=receiptText(d);
 try{if(navigator.share){await navigator.share({title:'GO DELIVERY '+d.receiptNo,text:t});return}}catch(e){if(e&&e.name=='AbortError')return}
 try{await navigator.clipboard.writeText(t);toast(L('Receipt copied'))}catch(e){toast(L('Could not share. Take a screenshot instead.'))}
}
function receiptPage(){
 const r=S.rc,back=`<div class="row" style="justify-content:flex-start;gap:12px"><button class="alt ibtn" onclick="closeReceipt()" aria-label="${L('Back')}">${ico('arrowLeft',18)}</button><h2 style="margin:0;font-size:24px">${L('Receipt')}</h2></div>`;
 if(r.err)return `<div class="view">${back}<div class="card" style="margin-top:12px">${L('Receipt not found.')}</div></div>`;
 const d=r.d;
 if(!d)return `<div class="view">${back}<p class="mut">${L('Loading\u2026')}</p></div>`;
 const ln=(a,b,bold)=>`<div class="row" style="margin:6px 0${bold?';font-weight:800;font-size:18px':''}"><span>${a}</span><span>${b}</span></div>`;
 return `<div class="view">${back}<div class="card" style="margin-top:12px"><div style="text-align:center"><b style="font-size:20px">GO DELIVERY</b><div class="mut">${L('Receipt no.')} ${esc(d.receiptNo)}</div><div class="mut">${new Date(d.at).toLocaleString()}</div></div>
 <hr style="border:0;border-top:1px solid var(--line);margin:12px 0"><b>${esc(d.shop)}</b>${d.shopAddress?`<div class="mut">${esc(d.shopAddress)}</div>`:''}
 <div style="margin-top:8px">${d.items.map(i=>ln(i.qty+'\u00d7 '+esc(i.name),br(i.price*i.qty))).join('')}</div>
 <hr style="border:0;border-top:1px solid var(--line);margin:12px 0">${ln(L('Subtotal'),br(d.subtotal))}${ln(L('Delivery fee'),br(d.deliveryFee))}${d.tip?ln(L('Tip'),br(d.tip)):''}${ln(L('Total'),br(d.total),1)}
 <p class="mut" style="text-align:center;margin:10px 0 0">${L('Paid in cash on delivery')}</p>${d.refunded?`<p style="text-align:center;margin:8px 0 0"><span class="pill w">${L('Refunded')}</span></p>`:''}</div>
 <button style="width:100%;margin-top:12px" onclick="shareReceipt()">${L('Share')}</button><button class="alt" style="width:100%;margin-top:8px" onclick="closeReceipt()">${L('Close')}</button></div>`;
}

/* ---- ratings ---- */
function openReview(id){
 const o=S.orders.find(x=>x.id==id);if(!o)return;
 S.rv={id,shop:0,drv:0,comment:'',hasDriver:!!o.driver,name:o.merchant.name};draw();scrollTo(0,0);
}
function closeReview(){S.rv=null;draw();scrollTo(0,0)}
function setStars(k,n){if(!S.rv)return;S.rv[k]=n;draw()}
function reviewPage(){
 const v=S.rv,row=(k,val)=>`<div style="display:flex;gap:4px;justify-content:center;margin:8px 0">${[1,2,3,4,5].map(n=>`<button type="button" aria-label="${n}" onclick="setStars('${k}',${n})" style="padding:4px 6px;background:none;border:0;color:${n<=val?'#F5B942':'var(--star-off,#5B6B86)'}">${starSvg(n<=val,30)}</button>`).join('')}</div>`;
 return `<div class="view"><div class="row" style="justify-content:flex-start;gap:12px"><button class="alt ibtn" onclick="closeReview()" aria-label="${L('Back')}">${ico('arrowLeft',18)}</button><h2 style="margin:0;font-size:24px">${L('Rate your order')}</h2></div>
 <div class="card" style="margin-top:12px;text-align:center"><b>${L('How was the shop?')}</b><div class="mut">${esc(v.name)}</div>${row('shop',v.shop)}</div>
 ${v.hasDriver?`<div class="card" style="text-align:center"><b>${L('How was the rider?')}</b>${row('drv',v.drv)}</div>`:''}
 <div class="card"><label>${L('Comment (optional)')}<br><textarea id="rvc" rows="3" maxlength="300" style="width:100%" oninput="S.rv.comment=this.value">${esc(v.comment)}</textarea></label></div>
 <button style="width:100%" onclick="submitReview()">${L('Send')}</button></div>`;
}
function submitReview(){
 const v=S.rv;if(!v)return;
 if(!v.shop)return toast(L('Please choose stars for the shop.'));
 const b={shopStars:v.shop};if(v.hasDriver&&v.drv)b.driverStars=v.drv;if(v.comment.trim())b.comment=v.comment.trim();
 act(async()=>{await api(`/orders/${v.id}/review`,{m:'POST',b});closeP3();return L('Thank you for your feedback')});
}

/* ---- order history: Receipt and Rate buttons; stars on restaurant cards and pages ---- */
const _p3pc=pastCard;
pastCard=function(o){
 const h=_p3pc(o);
 if(o.status!='DELIVERED')return h;
 const rate=o.review?`<span class="mut">${L('You rated')} ${stars(o.review.shopStars)}</span>`:`<button class="ibtn" onclick="openReview(${o.id})">${starSvg(1,15)} ${L('Rate')}</button>`;
 return `<div>${h}<div class="row" style="justify-content:flex-start;gap:8px;margin:-4px 0 12px"><button class="alt ibtn" onclick="openReceipt(${o.id})">${ico('receipt',15)} ${L('Receipt')}</button>${rate}</div></div>`;
};
const _p3rc=rcard;
rcard=function(m,h){const x=_p3rc(m,h),t=ratingTag(m);if(!t)return x;const k='<b>'+esc(m.name)+'</b>';return x.replace(k,()=>k+t)};
const _p3sp=shopPage;
shopPage=function(){
 const x=_p3sp(),m=S.merchants.find(z=>z.id==S.mer),t=ratingTag(m);if(!t)return x;
 const k='<h2 style="margin:0;font-size:26px">'+esc(m.name)+'</h2>';return x.replace(k,()=>k+'<div>'+t+'</div>');
};

/* ---- shop owner: what customers say (shown cleanly on History tab) ---- */
const _p3mv=merchantView;
merchantView=function(){
 const h=_p3mv(),r=S.mrev;
 if(!r||!S.ms||(S.mtab||'orders')!=='history')return h;
 const revCard=`<h3 style="margin:18px 0 8px">${L('Customer ratings')}</h3><div class="card" style="margin-bottom:84px">${r.count?`<div style="font-size:26px;font-weight:800;display:inline-flex;align-items:center;gap:6px">${starSvg(1,22)} ${Number(r.avg).toFixed(1)}</div><div class="mut">${r.count} ${L(r.count==1?'rating':'ratings')}</div>`:`<p class="mut" style="margin:0">${L('No ratings yet.')}</p>`}${(r.recent||[]).map(x=>`<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px">${stars(x.shopStars)}<div>${esc(x.comment)}</div><div class="mut">${new Date(x.createdAt).toLocaleDateString()}</div></div>`).join('')}</div>`;
 const navIdx=h.lastIndexOf('<nav class="nav"');
 return navIdx>=0?h.slice(0,navIdx)+revCard+h.slice(navIdx):h+revCard;
};

/* ---- admin: refund with a reason, refund records, downloadable statement ---- */
const _p3ao=adminOrders;
adminOrders=function(){return _p3ao().replace(/onclick="refund\((\d+)\)"/g,'onclick="refundWhy($1)"')};
async function refundWhy(id){
 const why=await askInput('Refund order #'+id,'Short reason for your records, for example: wrong food. You can leave it empty.','Reason','Next','Back',{max:120});
 if(why===null)return;
 if(!await ask('Refund order #'+id+'?','This cannot be undone. The order is removed from the money numbers.','Yes, refund','Back',true))return;
 act(()=>api(`/admin/orders/${id}/refund`,{m:'POST',b:why?{reason:why}:{}}).then(()=>'Refund recorded'));
}
const _p3mp=moneyPanel;
moneyPanel=function(){
 const h=_p3mp(),m=S.money;if(!m)return h;
 const rf=(m.refunds||[]).map(x=>`<tr><td data-l="When">${x.at?new Date(x.at).toLocaleString():'-'}<td data-l="Order">#${x.id}<td data-l="Restaurant">${esc(x.shop)}<td data-l="Amount"><b>${etb(x.total)}</b><td data-l="Reason">${esc(x.reason||'')}</tr>`).join('')||'<tr><td colspan="5">No refunds recorded.</td></tr>';
 return h+`<h3 style="margin:14px 0 8px">Refunds</h3><p class="mut" style="margin:0 0 8px">Refunded orders are removed from the numbers above. If you already paid the restaurant or collected the cash for a refunded order, settle it by hand and write that in a note.</p><div class="card tw"><table><tr class="hd"><th>When<th>Order<th>Restaurant<th>Amount<th>Reason</tr>${rf}</table></div>
<h3 style="margin:14px 0 8px">Statement</h3><div class="card"><p class="mut" style="margin:0 0 8px">Download the money numbers and every record as a spreadsheet file (CSV). It opens in Excel or Google Sheets.</p><button style="width:100%" onclick="downloadStatement()">Download money statement</button></div>`;
};
async function downloadStatement(){
 try{
  const s=await api('/admin/statement');
  const q=v=>{v=String(v==null?'':v);if(/^[=+\-@]/.test(v))v="'"+v;return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const row=a=>a.map(q).join(','),o=[],t=s.totals;
  o.push(row(['GO DELIVERY money statement',s.at]),'',row(['SUMMARY','Birr']),
   row(['You keep (commission + delivery share)',t.ownerKeeps]),row(['Commission',t.commission]),row(['Delivery share',t.platformCut]),
   row(['Cash drivers still hold for you',t.cashWithDrivers]),row(['You still owe restaurants',t.owedToShops]),'',
   row(['DRIVERS','Deliveries','Cash collected','Driver keeps','Must hand in','Handed in','Still to hand in']));
  s.drivers.forEach(d=>o.push(row([d.name,d.deliveries,d.collected,d.driverKeeps,d.mustHandIn,d.handedIn,d.toHandIn])));
  o.push('',row(['RESTAURANTS','Orders','Sales','Our commission','Should get','Paid','Still owed']));
  s.shops.forEach(x=>o.push(row([x.name,x.orders,x.sales,x.commission,x.owed,x.paidOut,x.stillOwed])));
  o.push('',row(['RECORDS','Date','Type','Who','Amount','Note']));
  s.records.forEach(p=>o.push(row([p.id,new Date(p.at).toISOString().slice(0,16).replace('T',' '),p.kind=='HANDIN'?'Hand-in':'Paid restaurant',p.who,p.amount,p.note||''])));
  o.push('',row(['REFUNDS','Date','Order','Restaurant','Amount','Reason']));
  s.refunds.forEach(x=>o.push(row(['',x.at?new Date(x.at).toISOString().slice(0,16).replace('T',' '):'','#'+x.id,x.shop,x.total,x.reason||''])));
  const b=new Blob(['\ufeff'+o.join('\r\n')],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');
  a.href=URL.createObjectURL(b);a.download='go-delivery-statement-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('Statement downloaded');
 }catch(e){toast('Statement failed. Try again.')}
}

/* The very first load after the app opens runs before this file is loaded, so fetch these once now. */
if(S.tok&&S.user)api('/notifications').then(n=>{S.nlist=n.items;S.nunread=n.unread;if(!editing())draw()}).catch(()=>{});
if(S.tok&&S.user&&S.user.role=='MERCHANT')api('/merchant/reviews').then(r=>{S.mrev=r;if(!editing())draw()}).catch(()=>{});

/* ---- v1.18: loading animation on login, notifications switch on by themselves ---- */
Object.assign(AM,{'Turn on notifications?':'ማሳወቂያዎችን ያብሩ?','Not now':'አሁን አይደለም'});
let _spT=null;
function spinOn(){if(document.getElementById('ldp'))return;const e=document.createElement('div');e.id='ldp';e.className='wkp';e.setAttribute('role','status');e.setAttribute('aria-label','Loading');e.innerHTML='<div class="wkc"><div class="ring"></div></div>';document.body.append(e)}
function spinOff(){clearTimeout(_spT);_spT=null;const e=document.getElementById('ldp');if(e)e.remove()}
const _p4api=api;
api=async function(p){const slow=typeof p=='string'&&/^\/auth\/(login|signup|reset|otp)/.test(p);if(slow){clearTimeout(_spT);_spT=setTimeout(spinOn,120)}try{return await _p4api.apply(this,arguments)}finally{if(slow)spinOff()}};
async function autoPush(){
 try{
  if(!S.tok||S.gate!='ok'||!('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window))return;
  const k=await api('/push/key').catch(()=>null);
  if(!k||!k.key)return;
  if(Notification.permission=='granted'){
   await ensurePushSub(k.key);
   if(!editing())draw();
  }else if(Notification.permission=='default'){
   let asked=null;try{asked=localStorage.getItem('go_askpush')}catch(e){}
   if(asked)return;
   const yes=await ask(L('Turn on notifications?'),L('Get a message when your order changes status.'),L('Turn on'),L('Not now'));
   try{localStorage.setItem('go_askpush','1')}catch(e){}
   if(yes)await enablePush();
  }
 }catch(e){}
}
const _p4load=load;
load=async function(){const r=await _p4load.apply(this,arguments);if(S.tok&&S.gate=='ok'&&!S._ap){S._ap=1;setTimeout(autoPush,1500)}return r};
const _p4lo=logout;
logout=function(){S._ap=0;return _p4lo.apply(this,arguments)};

/* v1.19: tiny tap feedback on supported phones */
document.addEventListener('click',e=>{try{if(navigator.vibrate&&e.target.closest&&e.target.closest('button:not(:disabled)'))navigator.vibrate(8)}catch(x){}},{passive:true});
