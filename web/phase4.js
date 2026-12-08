/* phase4.js - Prepaid checkout (Telebirr / CBE / CBE Birr) + Admin Payments tab,
   Rain/Rush Surge Boost + Weekly Driver Leaderboard, "Send Anything" Errands,
   Referral Codes & Loyalty GO Points, Scheduled Orders, Kitchen Pause & Menu Add-ons,
   1-Tap Order Again, Smart Profit & Peaks Analytics + Daily 9 PM EAT Telegram Report.
   Loaded AFTER glass.js. */
(function(){
'use strict';

/* ---- Error messages & Amharic dictionary ---- */
Object.assign(TXT,{
 MERCHANT_PAUSED:'This kitchen temporarily paused orders. Please check again shortly.',
 INVALID_SCHEDULE_TIME:'Choose a valid scheduled delivery time.',
 SCHEDULE_OUT_OF_RANGE:'Scheduled time must be between 40 minutes and 7 days from now.',
 PAYMENT_METHOD_DISABLED:'That payment method is currently turned off. Choose another method.',
 PAYMENT_PROOF_OR_REF_REQUIRED:'Upload your payment screenshot or enter the transaction reference code.',
 INVALID_PAYMENT_PROOF:'Could not read payment screenshot image. Try another photo.',
 INVALID_REFERRAL_CODE:'That referral code was not found. Check spelling or leave it blank.',
 CANNOT_SELF_REFER:'You cannot use your own referral code.',
 ALREADY_REFERRED:'A referral code is already linked to your account.',
 REFERRAL_AFTER_ORDER_BLOCKED:'Referral codes can only be applied before your first delivered order.',
 REFERRAL_ALREADY_APPLIED:'A referral code is already linked to your account.',
 REFERRAL_BEFORE_FIRST_ORDER_ONLY:'Referral codes can only be applied before your first delivered order.'
});

Object.assign(AM,{
 'Referral code (optional)':'የግብዣ ኮድ (ካለዎት)',
 'Send Anything':'ማንኛውንም ዕቃ ይላኩ',
 'Courier pickup & drop-off across Durame':'በዱራሜ ውስጥ ከቦታ ቦታ ዕቃ ማድረስ',
 'Prepaid':'ቅድመ ክፍያ',
 'Telebirr':'ቴሌብር',
 'CBE Bank':'ሲቢኢ ባንክ',
 'CBE Birr':'ሲቢኢ ብር',
 'Account name':'የሂሳብ ስም',
 'Account number':'የሂሳብ ቁጥር',
 'Copy':'ቅዳ',
 'Copied':'ተቀድቷል',
 'Transaction reference (optional if screenshot uploaded)':'የግብይት ቁጥር (ስክሪንሾት ከላኩ አማራጭ ነው)',
 'Upload payment screenshot':'የክፍያ ስክሪንሾት ይላኩ',
 'Screenshot attached':'ስክሪንሾት ተያይዟል',
 'Remove':'አጥፋ',
 'Verifying':'በመረጋገጥ ላይ',
 'Paid':'ተከፍሏል',
 'Paid with GO Points':'በGO ነጥብ ተከፍሏል',
 'Payment rejected — pay cash':'ክፍያ አልተረጋገጠም — በጥሬ ገንዘብ ይክፈሉ',
 'View payment proof':'የክፍያ ማስረጃ ይዩ',
 'Schedule for later':'ለሌላ ሰዓት አስይዝ',
 'Deliver now':'አሁን አድርስ',
 'Scheduled delivery':'ቀጠሮ የተያዘበት ትዕዛዝ',
 'Scheduled':'ቀጠሮ',
 'Rain / Rush Surge':'የዝናብ / የስራ ሰዓት ጭማሪ',
 'GO Points':'GO ነጥቦች',
 'Loyalty & Referrals':'ግብዣ እና GO ነጥቦች',
 'Use GO Points':'GO ነጥብ ይጠቀሙ',
 'Don’t use':'አትጠቀም',
 'Free delivery':'ነፃ ማድረሻ',
 'Redeem max points':'ሙሉ ነጥቦችን ተጠቀም',
 'Points discount':'የነጥብ ቅናሽ',
 'Order again':'እንደገና እዘዝ',
 'Family':'ቤተሰብ',
 'Kitchen Paused':'ኩሽናው ለጊዜው ቆሟል',
 'This kitchen temporarily paused orders. Please check again shortly.':'ይህ ሱቅ ለጊዜው ትዕዛዞችን አቁሟል። ትንሽ ቆይተው ይሞክሩ።',
 'Customize & extras':'ተጨማሪ ምርጫዎች',
 'Optional add-ons':'ተጨማሪ ዕቃዎች (አማራጭ)',
 'Add to cart':'ወደ ጋሪ ጨምር',
 'Leaderboard':'ደረጃ ሰንጠረዥ',
 'Weekly Rankings':'ሳምንታዊ ደረጃ',
 'Receiver name':'ተቀባይ ስም',
 'Receiver phone':'ተቀባይ ስልክ',
 'Pickup address':'መውሰጃ አድራሻ',
 'Item to send':'የሚላከው ዕቃ',
 'Details (optional)':'ዝርዝር መረጃ (አማራጭ)',
 'Request Pickup':'መላኪያ ይዘዙ',
 'PREPAID · Collect ETB 0':'ቅድመ ክፍያ · 0 ብር ይቀበሉ',
 'Pay cash':'በጥሬ ገንዘብ ይቀበሉ',
 'Cash settled after prepaid offset':'ከቅድመ ክፍያ ቀሪ በኋላ',
 'Payments':'ክፍያዎች',
 'Pause 30m':'ለ30 ደቂቃ አቁም',
 'Pause 60m':'ለ60 ደቂቃ አቁም',
 'Resume orders':'ትዕዛዝ ቀጥል',
 'Add-ons':'ተጨማሪዎች',
 'Cash on delivery & supported prepaid transfers.':'ሲደርስ በጥሬ ገንዘብ ወይም በቅድመ ክፍያ (ቴሌብር/ሲቢኢ) ይክፈሉ።',
 'Choose a valid scheduled delivery time.':'እባክዎ ትክክለኛ የቀጠሮ ሰዓት ይምረጡ።',
 'Scheduled time must be between 40 minutes and 7 days from now.':'የቀጠሮ ሰዓት ከአሁን ከ40 ደቂቃ እስከ 7 ቀን ውስጥ መሆን አለበት።',
 'That payment method is currently turned off. Choose another method.':'ይህ የክፍያ ዘዴ ለጊዜው ተዘግቷል። ሌላ ዘዴ ይምረጡ።',
 'Upload your payment screenshot or enter the transaction reference code.':'እባክዎ የክፍያ ስክሪንሾት ይላኩ ወይም የግብይት ቁጥሩን ያስገቡ።',
 'Could not read payment screenshot image. Try another photo.':'የክፍያ ስክሪንሾቱን ማንበብ አልተቻለም። ሌላ ፎቶ ይሞክሩ።',
 'That referral code was not found. Check spelling or leave it blank.':'ይህ የግብዣ ኮድ አልተገኘም። ትክክለኛነቱን ያረጋግጡ ወይም ባዶ ይተዉት።',
 'You cannot use your own referral code.':'የራስዎን የግብዣ ኮድ መጠቀም አይችሉም።',
 'A referral code is already linked to your account.':'የግብዣ ኮድ ቀደም ብሎ ከመለያዎ ጋር ተገናኝቷል።',
 'Referral codes can only be applied before your first delivered order.':'የግብዣ ኮድ መጠቀም የሚቻለው ከመጀመሪያው የደረሰ ትዕዛዝዎ በፊት ብቻ ነው።',
 'Enter what item you want to send (2+ chars).':'የሚላከውን ዕቃ ስም ያስገቡ (ቢያንስ 2 ፊደል)።',
 'Enter pickup address or landmark.':'መውሰጃ አድራሻ ወይም መለያ ቦታ ያስገቡ።',
 'Enter receiver full name.':'የተቀባዩን ሙሉ ስም ያስገቡ።',
 'Enter valid receiver phone number (09XXXXXXXX).':'ትክክለኛ የተቀባይ ስልክ ቁጥር ያስገቡ (09XXXXXXXX)።',
 'Pickup and drop-off must both be within Durame delivery zone.':'መውሰጃውም ሆነ መድረሻው በዱራሜ የማድረሻ ክልል ውስጥ መሆን አለበት።',
 'Errand pickup requested!':'የዕቃ መላኪያ ትዕዛዝዎ ተልኳል!',
 'Drop-off':'መድረሻ',
 'Referral code linked!':'የግብዣ ኮዱ ተገናኝቷል!',
 'Enter a referral code first.':'መጀመሪያ የግብዣ ኮድ ያስገቡ።'
});

/* ---- State & helpers ---- */
S.payMethod=S.payMethod||'CASH';
S.payRef=S.payRef||'';
S.payProof=S.payProof||'';
S.payProofName=S.payProofName||'';
S.schedOn=!!S.schedOn;
S.schedAt=S.schedAt||'';
S.usePtsMode=S.usePtsMode||'NONE';

try{
 const uRef=(new URLSearchParams(location.search).get('ref')||'').trim().toUpperCase();
 if(uRef&&uRef.length>=3&&uRef.length<=30){
  S.prefillRef=uRef;
  if(!S.tok)S.auth='signup';
 }
}catch{}

const PAY_META={
 CASH:{label:'Cash on delivery',badge:'Cash',short:'$',col:'#22C55E'},
 TELEBIRR:{label:'Telebirr',badge:'Telebirr',short:'T',col:'#0EA5E9'},
 CBE:{label:'CBE Bank',badge:'CBE',short:'B',col:'#7C3AED'},
 CBE_BIRR:{label:'CBE Birr',badge:'CBE Birr',short:'C',col:'#F58220'}
};

function fmtDtLocal(d){
 const dt=new Date(d);
 const pad=n=>String(n).padStart(2,'0');
 return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
function fmtSchedDisp(iso){
 if(!iso)return '';
 const d=new Date(iso);
 if(isNaN(d))return '';
 return d.toLocaleDateString(undefined,{day:'numeric',month:'short'})+' · '+d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});
}
function ensureDefaultSched(){
 if(!S.schedAt){
  S.schedAt=fmtDtLocal(Date.now()+65*60000);
 }
 return S.schedAt;
}

/* Inject subtle extra styles once */
if(!document.getElementById('dm-phase4-css')){
 const st=document.createElement('style');
 st.id='dm-phase4-css';
 st.textContent=`
.pm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
@media(max-width:420px){.pm-grid{grid-template-columns:1fr}}
.pm-btn{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:14px;border:1.5px solid var(--line);background:var(--surf);color:var(--ink);font-weight:700;font-size:13px;cursor:pointer;text-align:left;min-width:0;overflow-wrap:break-word}
.pm-btn.on{border-color:var(--g);background:rgba(37,137,255,.13);box-shadow:0 0 0 1px rgba(37,137,255,.25)}
.pm-badge{width:24px;height:24px;border-radius:8px;display:grid;place-items:center;font-weight:800;font-size:12px;color:#fff;flex:0 0 auto}
.acct-box{margin-top:10px;padding:12px;border-radius:14px;border:1px dashed rgba(37,137,255,.45);background:var(--tint-bg,rgba(37,137,255,.08));min-width:0;overflow-wrap:break-word}
.proof-thumb{max-width:100%;max-height:180px;border-radius:12px;border:1px solid var(--line);display:block;margin-top:8px;object-fit:contain;background:#000}
.errand-hero{background:linear-gradient(135deg,rgba(245,130,32,.18),rgba(37,137,255,.16));border:1px solid rgba(245,130,32,.38);border-radius:20px;padding:14px 16px;margin:12px 0;cursor:pointer;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;min-width:0;overflow-wrap:break-word}
.errand-hero:hover{border-color:#F58220}
.reord-row{display:flex;gap:10px;overflow-x:auto;padding:2px 2px 6px;scrollbar-width:none}
.reord-row::-webkit-scrollbar{display:none}
.reord-card{min-width:210px;max-width:240px;flex:0 0 auto;background:var(--glass-bg,var(--card));border:1px solid var(--glass-bdr,var(--line));border-radius:16px;padding:11px 13px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;overflow-wrap:break-word}
@media(max-width:520px){.er-recv-row{flex-direction:column;align-items:stretch}.er-recv-row input{width:100%}}
.pay-pill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:99px;font-size:11.5px;font-weight:700;white-space:nowrap}
.pay-paid{background:rgba(34,197,94,.16);color:#16A34A}
.pay-pend{background:rgba(245,158,11,.18);color:#D97706}
.pay-rej{background:rgba(239,68,68,.18);color:#DC2626}
.pause-ban{margin:10px 0 0;padding:10px 12px;border-radius:14px;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.42);color:var(--ink)}
.switch-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0}
.switch-row input[type=checkbox]{width:20px;height:20px;accent-color:var(--g)}
.hr-bars{display:grid;grid-template-columns:repeat(8,minmax(26px,1fr));align-items:end;gap:5px;height:112px;padding-top:12px;overflow-x:auto;scrollbar-width:none}
.hr-col{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:3px;min-width:0}
.hr-fill{width:100%;max-width:44px;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,rgba(140,200,255,.7),rgba(37,137,255,.2));min-height:4px}
.hr-fill.peak{background:linear-gradient(180deg,#FB923C,rgba(245,130,32,.25))}
@media(max-width:380px){.dstep{grid-template-columns:1fr}}
 `;
 document.head.appendChild(st);
}
const p4Star=sz=>(typeof starSvg==='function'?starSvg(1,sz||13):ico('award',sz||13,'si m0'));

/* ---- Image compression helper for proof screenshots ---- */
function compressProofFile(file){
 return new Promise((resolve,reject)=>{
  if(!file)return reject(new Error('NO_FILE'));
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error('INVALID_PAYMENT_PROOF'));
  reader.onload=()=>{
   const img=new Image();
   img.onerror=()=>reject(new Error('INVALID_PAYMENT_PROOF'));
   img.onload=()=>{
    const maxDim=960;
    const scale=Math.min(1,maxDim/Math.max(img.width||1,img.height||1));
    const w=Math.max(1,Math.round((img.width||1)*scale));
    const h=Math.max(1,Math.round((img.height||1)*scale));
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    const ctx=c.getContext('2d');
    if(!ctx)return reject(new Error('INVALID_PAYMENT_PROOF'));
    ctx.drawImage(img,0,0,w,h);
    let q=0.74,out=c.toDataURL('image/jpeg',q);
    while(out.length>420000&&q>0.3){q-=0.12;out=c.toDataURL('image/jpeg',q)}
    if(out.length>450000)return reject(new Error('INVALID_PAYMENT_PROOF'));
    resolve(out);
   };
   img.src=String(reader.result||'');
  };
  reader.readAsDataURL(file);
 });
}

window.handleProofUpload=async function(inp){
 const f=inp&&inp.files&&inp.files[0];
 if(!f)return;
 try{
  const dataUrl=await compressProofFile(f);
  S.payProof=dataUrl;
  S.payProofName=f.name||'screenshot.jpg';
  if(typeof saveDraft==='function')saveDraft();
  toast(L('Screenshot attached'));
  draw();
 }catch(e){
  toast(L(TXT.INVALID_PAYMENT_PROOF||'Could not read payment screenshot image. Try another photo.'));
 }
};

/* ---- Hook data loading ---- */
async function loadPayCfg(){
 try{S.payCfg=await api('/payment/config')}catch{}
}
async function loadMyRef(){
 if(!S.tok)return;
 try{
  S.ref=await api('/referrals/me');
  if(S.user&&S.ref){
   S.user.points=S.ref.points;
   S.user.referralCode=S.ref.referralCode;
  }
 }catch{}
}

const _p4Load=load;
load=async function(){
 const r=await _p4Load.apply(this,arguments);
 if(!S.user)return r;
 const tasks=[loadPayCfg()];
 if(S.user.role==='CUSTOMER'||S.user.role==='ADMIN')tasks.push(loadMyRef());
 if(S.user.role==='ADMIN'){
  tasks.push(api('/admin/payment-config').then(x=>{S.admPayCfg=x}).catch(()=>{}));
  tasks.push(api('/driver/leaderboard').then(x=>{S.drvLead=x}).catch(()=>{}));
 }
 await Promise.all(tasks);
 if(!editing())deferDraw();
 return r;
};

const _p4LoadDriver=loadDriver;
loadDriver=async function(){
 const r=await _p4LoadDriver.apply(this,arguments);
 try{S.drvLead=await api('/driver/leaderboard')}catch{}
 if(!editing())deferDraw();
 return r;
};

const _p4Logout=logout;
logout=function(){
 S.errandOpen=false;S.errandQuote=null;S.ref=null;S.admPayCfg=null;S.drvLead=null;
 S.payMethod='CASH';S.payRef='';S.payProof='';S.payProofName='';
 S.schedOn=false;S.schedAt='';S.usePtsMode='NONE';S.checkoutKey=null;S.errandKey=null;
 return _p4Logout.apply(this,arguments);
};

const _p4GoTab=goTab;
goTab=function(t){
 S.errandOpen=false;
 return _p4GoTab.apply(this,arguments);
};
/* Back handling for S.errandOpen lives dynamically in index.html onBack() */

/* Fetch public payment config early if already authed */
if(S.tok){
 loadPayCfg().then(()=>{if(S.gate==='ok'&&!editing())deferDraw()});
 if(S.user&&(S.user.role==='CUSTOMER'||S.user.role==='ADMIN'))loadMyRef().then(()=>{if(!editing())deferDraw()});
 if(S.user&&S.user.role==='ADMIN'){
  api('/admin/payment-config').then(x=>{S.admPayCfg=x;if(!editing())deferDraw()}).catch(()=>{});
  api('/driver/leaderboard').then(x=>{S.drvLead=x;if(!editing())deferDraw()}).catch(()=>{});
 }
 if(S.user&&S.user.role==='DRIVER'){
  api('/driver/leaderboard').then(x=>{S.drvLead=x;if(!editing())deferDraw()}).catch(()=>{});
 }
}

/* ---- Customer: Payment Status Badges & Proof Modal ---- */
function payStatusPill(o){
 if(!o)return '';
 const pm=o.paymentMethod||'CASH',ps=o.paymentStatus||'UNPAID';
 if(o.total===0&&(o.pointsDiscount||0)>0)return `<span class="pay-pill pay-paid">${p4Star(12)} ${L('Paid with GO Points')}</span>`;
 if(pm==='CASH')return `<span class="mut" style="font-size:12px">${L('Cash on delivery')}</span>`;
 const nm=(PAY_META[pm]&&PAY_META[pm].badge)||pm;
 if(ps==='PAID')return `<span class="pay-pill pay-paid">${ico('check',12,'si m0')} ${esc(nm)} · ${L('Paid')}</span>`;
 if(ps==='REJECTED')return `<span class="pay-pill pay-rej">! ${esc(nm)} · ${L('Payment rejected — pay cash')}</span>`;
 return `<span class="pay-pill pay-pend">${ico('clock',12,'si m0')} ${esc(nm)} · ${L('Verifying')}</span>`;
}

window.viewMyPaymentProof=async function(id){
 try{
  const url=S.user&&S.user.role==='ADMIN'?`/admin/orders/${id}/payment-proof`:`/orders/${id}/payment-proof`;
  const d=await api(url);
  closeDlg();
  const dlg=document.createElement('div');dlg.id='dlg';dlg.className='dlg';
  const meta=PAY_META[d.paymentMethod]||{label:d.paymentMethod};
  const isAdmin=S.user&&S.user.role==='ADMIN';
  dlg.innerHTML=`<div class="dbox" role="dialog" aria-modal="true" style="max-width:480px;max-height:90vh;overflow:auto">
   <div class="row"><h3 class="mono" style="margin:0">#${d.id} · ${esc(meta.label)}</h3><button type="button" class="alt" style="min-height:34px;padding:4px 10px" onclick="closeDlg()">✕</button></div>
   <div style="margin:8px 0">${payStatusPill(d)}</div>
   ${d.user?`<div class="mut">${esc(d.user.name)} · ${esc(d.user.phone||'')}</div>`:''}
   ${d.total!=null?`<div style="margin-top:6px"><b>${etb(d.total)}</b></div>`:''}
   ${d.paymentRef?`<div class="card" style="margin:10px 0;background:var(--surf)"><div class="mut">Reference code</div><b class="mono">${esc(d.paymentRef)}</b></div>`:''}
   ${d.paymentProof?`<img src="${esc(d.paymentProof)}" alt="Payment screenshot" style="width:100%;max-height:55vh;object-fit:contain;border-radius:14px;border:1px solid var(--line);margin-top:8px;background:#000">`:`<div class="card mut" style="margin-top:8px">No screenshot uploaded (reference code used).</div>`}
   ${isAdmin?`<div class="btns" style="margin-top:12px">
    <button type="button" style="background:#16A34A;color:#fff" onclick="verifyPayOrder(${d.id},'PAID',true)">Approve Paid</button>
    <button type="button" class="alt dng" onclick="verifyPayOrder(${d.id},'REJECTED',true)">Reject (Cash)</button>
   </div>`:`<div class="btns"><button type="button" class="alt" onclick="closeDlg()">${L('Close')}</button></div>`}
  </div>`;
  dlg.addEventListener('click',e=>{if(e.target===dlg)closeDlg()});
  document.body.append(dlg);
 }catch(e){fail(e)}
};

/* ---- Customer: Dynamic Prepaid Selector (replaces payBox) ---- */
window.selectPayMethod=function(m){
 S.payMethod=m;
 if(typeof saveDraft==='function')saveDraft();
 draw();
};
window.copyAcct=function(num){
 if(typeof copySmsText==='function')copySmsText(num,L('Copied')+': '+num);
 else toast(L('Copied')+': '+num);
};

window.payBox=function(totalAfterPts){
 const cfg=S.payCfg;
 if(totalAfterPts===0){
  return `<div class="mut" style="margin-bottom:6px">${L('Payment')}</div><div class="pay-pill pay-paid">${p4Star(12)} ${L('Paid with GO Points')} (ETB 0)</div>`;
 }
 const methods=[{code:'CASH',label:L('Cash on delivery'),short:'$',col:'#22C55E',enabled:true}];
 if(cfg&&cfg.prepaidEnabled&&cfg.methods){
  ['TELEBIRR','CBE','CBE_BIRR'].forEach(k=>{
   const mc=cfg.methods[k];
   if(mc&&mc.enabled){
    methods.push({code:k,label:mc.label||PAY_META[k].label,short:PAY_META[k].short,col:PAY_META[k].col,acct:mc,enabled:true});
   }
  });
 }
 if(!methods.find(x=>x.code===S.payMethod))S.payMethod='CASH';
 const cur=methods.find(x=>x.code===S.payMethod)||methods[0];
 let acctHtml='';
 if(cur.code!=='CASH'&&cur.acct){
  acctHtml=`<div class="acct-box">
   <div class="row">
    <div>
     <div class="mut">${L('Account name')}: <b>${esc(cur.acct.accountName||'Bealu Derese')}</b></div>
     <div style="margin-top:2px">${L('Account number')}: <b class="mono" style="font-size:16px">${esc(cur.acct.accountNumber||'')}</b></div>
    </div>
    <button type="button" class="alt" style="min-height:34px;padding:5px 12px" onclick="copyAcct('${esc(cur.acct.accountNumber||'')}')">${L('Copy')}</button>
   </div>
   <label style="display:block;margin-top:10px;font-size:12.5px">${L('Transaction reference (optional if screenshot uploaded)')}
    <input type="text" maxlength="80" placeholder="e.g. TXN123456 or FT26..." value="${esc(S.payRef||'')}" oninput="S.payRef=this.value;if(typeof saveDraft==='function')saveDraft()" style="width:100%;margin-top:4px">
   </label>
   <div style="margin-top:10px">
    <label class="btn alt" style="display:inline-flex;align-items:center;gap:8px;cursor:pointer">
     ${ico('receipt',15,'si')}${S.payProof?L('Screenshot attached'):L('Upload payment screenshot')}
     <input type="file" accept="image/*" style="display:none" onchange="handleProofUpload(this)">
    </label>
    ${S.payProof?`<button type="button" class="alt" style="margin-left:8px" onclick="S.payProof='';S.payProofName='';if(typeof saveDraft==='function')saveDraft();draw()">${L('Remove')}</button><img class="proof-thumb" src="${esc(S.payProof)}" alt="Proof">`:''}
   </div>
  </div>`;
 }
 return `<div class="mut" style="margin-bottom:8px">${L('Payment')}</div>
  <div class="pm-grid">${methods.map(m=>`<button type="button" class="pm-btn ${S.payMethod===m.code?'on':''}" onclick="selectPayMethod('${m.code}')"><span class="pm-badge" style="background:${m.col}">${esc(m.short)}</span><span>${esc(m.label)}</span></button>`).join('')}</div>
  ${acctHtml}`;
};

window.payProfileCardHtml=function(){
 const cfg=S.payCfg;
 const list=[L('Cash on delivery')];
 if(cfg&&cfg.prepaidEnabled&&cfg.methods){
  ['TELEBIRR','CBE','CBE_BIRR'].forEach(k=>{if(cfg.methods[k]&&cfg.methods[k].enabled)list.push(cfg.methods[k].label||PAY_META[k].label)});
 }
 return `<div class="card" style="text-align:left"><b>${L('Payment')}</b><p class="mut" style="margin:4px 0 0">${esc(list.join(' · '))}</p></div>`;
};

/* ---- Customer: Referral Codes & GO Points Card ---- */
window.copyReferralLink=function(){
 const code=(S.ref&&S.ref.referralCode)||(S.user&&S.user.referralCode)||'';
 if(!code)return;
 const url=`${location.origin}/?ref=${encodeURIComponent(code)}`;
 if(navigator.share){
  navigator.share({title:'GO DELIVERY Durame',text:`Join GO DELIVERY with my code ${code} and earn GO Points when 5 friends order!`,url}).catch(()=>{
   if(typeof copySmsText==='function')copySmsText(url,'Referral invite link copied');
  });
  return;
 }
 if(typeof copySmsText==='function')copySmsText(url,'Referral invite link copied');
 else toast(code);
};

let _refApplying=false;
window.applyReferralCode=async function(){
 if(_refApplying)return;
 const inp=document.getElementById('refApplyIn');
 const code=(inp&&inp.value||'').trim().toUpperCase();
 if(code.length<3)return toast(L('Enter a referral code first.'));
 _refApplying=true;
 const btn=inp&&inp.parentElement&&inp.parentElement.querySelector('button');
 if(btn)btn.disabled=true;
 try{
  await api('/referrals/apply',{m:'POST',b:{code}});
  toast(L('Referral code linked!'));
  await loadMyRef();
  draw();
 }catch(e){fail(e)}finally{_refApplying=false;if(btn&&btn.isConnected)btn.disabled=false}
};

window.referralProfileCardHtml=function(){
 const r=S.ref;
 const code=(r&&r.referralCode)||(S.user&&S.user.referralCode)||'';
 const pts=(r&&r.points!=null)?r.points:(S.user&&S.user.points)||0;
 if(!code&&!r)return '';
 const prog=r?r.batchProgress:0,bs=r?r.batchSize:5,pct=Math.min(100,Math.round((prog/bs)*100));
 const refs=(r&&r.referrals)||[],txs=(r&&r.transactions)||[];
 return `<div class="card" style="text-align:left">
  <div class="row">
   <b>${ico('gift',16,'si')}${L('Loyalty & Referrals')}</b>
   <span class="pill" style="background:rgba(245,130,32,.18);color:#F58220">${pts} ${L('GO Points')} (= ${br(pts)})</span>
  </div>
  <p class="mut" style="margin:6px 0 10px">Invite <b>5 friends</b> who complete their first delivery — you earn <b>+100 GO Points</b> and each of those 5 friends gets <b>+50 GO Points</b>! Plus <b>+2 pts</b> on every delivered order.</p>
  <div class="row" style="background:var(--surf);padding:10px 12px;border-radius:14px;border:1px solid var(--line)">
   <div><div class="mut" style="font-size:11.5px">Your invite code</div><b class="mono" style="font-size:18px;letter-spacing:1px">${esc(code)}</b></div>
   <div style="display:flex;gap:6px">
    <button type="button" class="alt" style="min-height:34px;padding:5px 10px" onclick="copyAcct('${esc(code)}')">${L('Copy')}</button>
    <button type="button" style="min-height:34px;padding:5px 12px" onclick="copyReferralLink()">${L('Share')}</button>
   </div>
  </div>
  <div style="margin-top:10px">
   <div class="row" style="font-size:12.5px"><span>Batch progress toward +100 / +50 reward</span><b>${prog} / ${bs} friends ordered</b></div>
   <div class="adm-prog ora" style="margin-top:5px"><i style="width:${Math.max(4,pct)}%"></i></div>
  </div>
  ${r&&r.canApplyCode?`<div class="row" style="gap:6px;margin-top:12px"><input id="refApplyIn" type="text" maxlength="30" placeholder="${L('Referral code (optional)')}" style="flex:1"><button type="button" class="alt" onclick="applyReferralCode()">Apply</button></div>`:''}
  ${refs.length?`<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px"><div class="mut" style="font-size:12px;margin-bottom:4px">Invited friends (${refs.length})</div>${refs.slice(0,5).map(x=>`<div class="row" style="font-size:12.5px;padding:2px 0"><span>${esc(x.name)}</span><span class="pill">${x.status==='REWARDED'?'Rewarded (+50)':x.status==='QUALIFIED'?'Ordered (in batch)':'Signed up'}</span></div>`).join('')}</div>`:''}
  ${txs.length?`<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px"><div class="mut" style="font-size:12px;margin-bottom:4px">Recent GO Points</div>${txs.slice(0,4).map(t=>`<div class="row" style="font-size:12px;padding:2px 0"><span class="mut">${esc(t.note||t.kind)}</span><b style="color:${t.delta>=0?'var(--ok)':'#F58220'}">${t.delta>=0?'+':''}${t.delta}</b></div>`).join('')}</div>`:''}
 </div>`;
};

function pointsCheckoutBox(sub,fee,isErrand){
 const pts=(S.ref&&S.ref.points!=null)?S.ref.points:(S.user&&S.user.points)||0;
 if(!pts||pts<=0)return '';
 const cur=S.usePtsMode||'NONE';
 const maxFree=Math.min(pts,fee),maxFull=Math.min(pts,(isErrand?0:sub)+fee);
 const opts=[['NONE',L('Don’t use')],['FREE_DELIVERY',`${L('Free delivery')} (-${br(maxFree)})`]];
 if(!isErrand&&maxFull>maxFree)opts.push(['FULL_DISCOUNT',`${L('Redeem max points')} (-${br(maxFull)})`]);
 return `<div class="card"><div class="row" style="margin-bottom:8px"><b style="display:inline-flex;align-items:center;gap:6px">${p4Star(15)} ${L('Use GO Points')}</b><span class="pill">${pts} pts (${br(pts)})</span></div><div class="pills">${opts.map(([k,lbl])=>`<button type="button" class="pill2 ${cur===k?'on':''}" onclick="S.usePtsMode='${k}';if(typeof saveDraft==='function')saveDraft();draw()">${esc(lbl)}</button>`).join('')}</div></div>`;
}
function calcPointsDiscount(sub,fee,isErrand){
 const pts=(S.ref&&S.ref.points!=null)?S.ref.points:(S.user&&S.user.points)||0;
 if(!pts||pts<=0)return 0;
 if(S.usePtsMode==='FREE_DELIVERY')return Math.min(pts,fee);
 if(S.usePtsMode==='FULL_DISCOUNT')return Math.min(pts,(isErrand?0:sub)+fee);
 return 0;
}

/* ---- Customer: Scheduled Orders Box ---- */
function scheduleBoxHtml(){
 const minDt=fmtDtLocal(Date.now()+40*60000);
 const maxDt=fmtDtLocal(Date.now()+7*86400000);
 const val=ensureDefaultSched();
 const presets=[
  {lbl:'+1h',ms:60*60000},
  {lbl:'+2h',ms:120*60000},
  {lbl:'+4h',ms:240*60000}
 ];
 return `<div class="card">
  <div class="row">
   <b>${ico('clock',15,'si')}${L('Schedule for later')}</b>
   <div class="seg" style="margin:0;width:auto"><button type="button" class="${!S.schedOn?'on':''}" style="padding:5px 12px" onclick="S.schedOn=false;if(typeof saveDraft==='function')saveDraft();draw()">${L('Deliver now')}</button><button type="button" class="${S.schedOn?'on':''}" style="padding:5px 12px" onclick="S.schedOn=true;ensureDefaultSched();if(typeof saveDraft==='function')saveDraft();draw()">${L('Schedule')}</button></div>
  </div>
  ${S.schedOn?`<div style="margin-top:10px">
   <div class="pills" style="margin-bottom:8px">${presets.map(p=>`<button type="button" class="pill2" onclick="S.schedAt='${fmtDtLocal(Date.now()+p.ms)}';if(typeof saveDraft==='function')saveDraft();draw()">${p.lbl}</button>`).join('')}</div>
   <input type="datetime-local" min="${minDt}" max="${maxDt}" value="${esc(val)}" oninput="S.schedAt=this.value;if(typeof saveDraft==='function')saveDraft()" style="width:100%">
   <div class="mut" style="margin-top:4px;font-size:12px">Must be 40 min to 7 days ahead. Order activates automatically 35 min before delivery.</div>
  </div>`:''}
 </div>`;
}

/* ---- Customer: Menu Item Add-Ons & Paused Kitchen ---- */
function cartOptKey(id,opts){
 const list=(opts||[]).slice().sort().join('|');
 return id+'::'+list;
}

window.openAddOnsDlg=function(mid,iid){
 const m=S.merchants.find(x=>x.id==mid);
 const i=m&&m.items.find(x=>x.id==iid);
 if(!m||!i)return;
 if(m.isPaused)return toast(L(TXT.MERCHANT_PAUSED));
 const opts=Array.isArray(i.options)?i.options:[];
 if(!opts.length)return addI(mid,iid,1);
 closeDlg();
 const d=document.createElement('div');d.id='dlg';d.className='dlg';
 let qty=1;
 const choices=opts.filter(o=>o.kind==='choice');
 const addons=opts.filter(o=>o.kind!=='choice');
 const groups=[];const groupMap=new Map();
 choices.forEach(o=>{
  const g=o.group||'Flavor';
  if(!groupMap.has(g)){const arr=[];groupMap.set(g,arr);groups.push([g,arr])}
  groupMap.get(g).push(o);
 });
 const selectedChoices={};
 groups.forEach(([g,arr])=>{if(arr.length)selectedChoices[g]=arr[0].name});
 const chosen=new Set();
 const selectedList=()=>[...Object.values(selectedChoices),...chosen];
 const calc=()=>{
  const sel=new Set(selectedList());
  let add=0;
  opts.forEach(o=>{if(sel.has(o.name))add+=Number(o.priceEtb||0)});
  return (Number(i.priceEtb||0)+add)*qty;
 };
 const syncBtn=()=>{
  const btn=d.querySelector('#ao_add'),qn=d.querySelector('#ao_q');
  if(qn)qn.textContent=String(qty);
  if(btn)btn.textContent=`${L('Add to cart')} · ${br(calc())}`;
 };
 const choiceHtml=groups.map(([g,arr],gIdx)=>`<div style="margin:12px 0 6px;font-weight:700">${esc(L('Choose'))} ${esc(L(g))}</div>
  <div style="display:grid;gap:6px">${arr.map((o,oIdx)=>`<label class="card" style="margin:0;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;cursor:pointer"><span style="display:flex;align-items:center;gap:8px"><input type="radio" name="optgrp_${gIdx}" data-choice-grp="${esc(g)}" data-opt="${esc(o.name)}" ${oIdx===0?'checked':''}><span>${esc(o.name)}</span></span><b class="mono">${o.priceEtb>0?'+'+br(o.priceEtb):L('Included')}</b></label>`).join('')}</div>`).join('');
 const addonHtml=addons.length?`<div style="margin:12px 0 6px;font-weight:700">${L('Optional add-ons')}</div>
  <div style="display:grid;gap:6px">${addons.map(o=>`<label class="card" style="margin:0;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;cursor:pointer"><span style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-opt="${esc(o.name)}"><span>${esc(o.name)}</span></span><b class="mono">${o.priceEtb>0?'+'+br(o.priceEtb):L('Free')}</b></label>`).join('')}</div>`:'';
 d.innerHTML=`<div class="dbox" role="dialog" aria-modal="true" style="max-width:460px;max-height:90vh;overflow:auto">
  <div class="row"><h3 style="margin:0">${esc(i.name)}</h3><button type="button" class="alt" style="min-height:34px;padding:4px 10px" onclick="closeDlg()">✕</button></div>
  <div class="mut" style="margin-top:2px">${br(i.priceEtb)} · ${esc(m.name)}</div>
  ${choiceHtml}${addonHtml}
  <div class="row" style="margin-top:14px">
   <div class="step"><button type="button" id="ao_m">−</button><b id="ao_q">1</b><button type="button" id="ao_p">+</button></div>
   <button type="button" id="ao_add" style="flex:1;margin-left:10px">${L('Add to cart')} · ${br(calc())}</button>
  </div>
 </div>`;
 d.addEventListener('click',e=>{if(e.target===d)closeDlg()});
 document.body.append(d);
 d.querySelectorAll('input[type="radio"][data-choice-grp]').forEach(rb=>{
  rb.onchange=()=>{if(rb.checked){selectedChoices[rb.dataset.choiceGrp]=rb.dataset.opt;syncBtn()}};
 });
 d.querySelectorAll('input[type="checkbox"][data-opt]').forEach(cb=>{
  cb.onchange=()=>{cb.checked?chosen.add(cb.dataset.opt):chosen.delete(cb.dataset.opt);syncBtn()};
 });
 d.querySelector('#ao_m').onclick=()=>{qty=Math.max(1,qty-1);syncBtn()};
 d.querySelector('#ao_p').onclick=()=>{qty=Math.min(20,qty+1);syncBtn()};
 d.querySelector('#ao_add').onclick=async()=>{
  if(S.gate==='observe'){closeDlg();promptOrderAuth();return}
  if(!locNow()){const ok=await ensureOrderLocation();if(!ok)return}
  const q=(S.qs||{})[mid];
  if(q&&!q.inZone){toast(L('Ordering is available within 10 km of Durame only.'));return}
  if(S.cartM!==mid){if(S.cartM!=null&&S.cart.length)toast(L('Switched cart to')+' '+m.name);S.cart=[];S.cartM=mid}
  const sel=selectedList();
  const selSet=new Set(sel);
  const extra=opts.filter(o=>selSet.has(o.name)).reduce((s,o)=>s+Number(o.priceEtb||0),0);
  const key=cartOptKey(i.id,sel);
  let line=S.cart.find(x=>(x.optKey||cartOptKey(x.id,x.options))===key);
  if(!line){
   line={id:i.id,p:i.priceEtb+extra,basePrice:i.priceEtb,name:sel.length?`${i.name} (${sel.join(', ')})`:i.name,options:sel,optKey:key,n:0};
   S.cart.push(line);
  }
  line.n=Math.min(20,line.n+qty);
  S.checkoutKey=null;
  if(typeof saveDraft==='function')saveDraft();
  closeDlg();
  draw();
 };
};

window.stepCartIdx=function(idx,d){
 const c=S.cart[idx];if(!c)return;
 c.n=Math.min(20,c.n+d);
 if(c.n<=0)S.cart.splice(idx,1);
 if(!S.cart.length)S.cartOpen=false;
 S.checkoutKey=null;
 if(typeof saveDraft==='function')saveDraft();
 draw();
};

const _p4ItemRow=itemRow;
itemRow=function(m,i,cart,obs){
 const authed=!!S.tok,showPrice=authed&&i.priceEtb!=null;
 const opts=Array.isArray(i.options)?i.options:[];
 const paused=!!m.isPaused;
 if(!opts.length&&!paused)return _p4ItemRow(m,i,cart,obs);
 const qtySum=cart.filter(x=>x.id==i.id).reduce((s,x)=>s+x.n,0);
 let ctrl='';
 if(paused)ctrl=`<span class="pill w" style="font-size:11px">${L('Kitchen Paused')}</span>`;
 else if(obs)ctrl=`<button type="button" class="alt" style="padding:5px 10px;min-height:32px;font-size:12px" onclick="promptOrderAuth()">${L(!authed?'Log in':'View only')}</button>`;
 else if(opts.length)ctrl=`<button class="alt" style="min-height:34px;padding:4px 10px;font-size:12px" onclick="openAddOnsDlg(${m.id},${i.id})">${qtySum?`${qtySum} · +`:`+ ${L('Add')}`}</button>`;
 else{
  const c=cart.find(x=>x.id==i.id);
  ctrl=c?`<div class="step"><button aria-label="−" onclick="addI(${m.id},${i.id},-1)">−</button><b>${c.n}</b><button aria-label="+" onclick="addI(${m.id},${i.id},1)">+</button></div>`:`<button class="add" onclick="addI(${m.id},${i.id},1)">+</button>`;
 }
 const pickAttr=(!obs&&!paused&&opts.length)?` style="cursor:pointer" onclick="openAddOnsDlg(${m.id},${i.id})"`:'';
 return `<div class="item">${tileHtml(i.name,m.vertical,i.imageUrl)}<div class="tx"${pickAttr}><b>${esc(i.name)}</b>${showPrice?`<div class="pr">${br(i.priceEtb)}</div>`:`<div class="mut" style="font-size:12px">${L('Log in for price')}</div>`}</div>${ctrl}</div>`;
};

const _p4ShopPage=shopPage;
shopPage=function(){
 let h=_p4ShopPage();
 const m=S.merchants.find(x=>x.id==S.mer);
 if(m&&m.isPaused){
  const until=m.pausedUntil?new Date(m.pausedUntil).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):'';
  const ban=`<div class="pause-ban"><b>${ico('clock',14,'si')}${L('Kitchen Paused')}</b>${until?` · Resumes ~${esc(until)}`:''}<div class="mut" style="margin-top:2px">${L(TXT.MERCHANT_PAUSED)}</div></div>`;
  h=h.replace('</div>\n <h3 class="sec"',ban+'</div>\n <h3 class="sec"');
  if(!h.includes('pause-ban'))h=h.replace('<h3 class="sec"',ban+'<h3 class="sec"');
 }
 return h;
};

/* ---- Customer: Cart Checkout & Place Order (Prepaid, Points, Schedule, Surge, Options) ---- */
cartPage=function(){
 const m=S.merchants.find(x=>x.id==S.cartM);if(!m)return '';
 const q=(S.qs||{})[m.id],sub=S.cart.reduce((s,c)=>s+c.p*c.n,0),fee=q?q.fee:0,tip=S.tip,ok=(!q||q.inZone)&&!m.isPaused,curLoc=locNow();
 const disc=calcPointsDiscount(sub,fee,false);
 const finalTotal=Math.max(0,sub+fee+tip-disc);
 const surgeFee=(q&&q.surgeFee)||0;
 return `<div class="view"><div class="row" style="justify-content:space-between"><div class="row" style="justify-content:flex-start;gap:12px"><button class="alt ibtn" aria-label="${L('Back')}" onclick="S.cartOpen=false;draw()">${ico('arrowLeft',18)}</button><h2 style="margin:0">${L('Your cart')}</h2></div><button class="alt" style="padding:6px 12px;font-size:12px" onclick="clearCart()">${L('Clear')}</button></div>
 ${m.isPaused?`<div class="pause-ban"><b>${ico('clock',14,'si')}${L('Kitchen Paused')}</b><div class="mut">${L(TXT.MERCHANT_PAUSED)}</div></div>`:''}
 <div class="card" style="margin-top:12px"><b style="display:inline-flex;align-items:center;gap:8px">${shopEmoji(m)} ${esc(m.name)}</b>${S.cart.map((c,idx)=>`<div class="row" style="margin:12px 0 0"><span>${esc(c.name)}<br><span class="mut">${br(c.p)}</span></span><div class="step"><button aria-label="−" onclick="stepCartIdx(${idx},-1)">−</button><b>${c.n}</b><button aria-label="+" onclick="stepCartIdx(${idx},1)">+</button></div></div>`).join('')}</div>
 <div class="card"><div class="row"><div><div class="mut">${L('Delivering to')}</div><b>${ico('pin',15,'si')}${curLoc?locLabel():L('Choose where to deliver.')}</b>${curLoc&&curLoc.note?`<div class="mut">${esc(curLoc.note)}</div>`:''}</div><button class="alt" onclick="S.addrOpen=true;draw()">${L('Change')}</button></div><input id="dn" type="text" maxlength="120" style="width:100%;margin-top:10px" placeholder="${L('Note for the rider (optional)')}" value="${esc(S.dnote||'')}" oninput="S.dnote=this.value;if(typeof saveDraft==='function')saveDraft()"></div>
 ${scheduleBoxHtml()}
 <div class="card"><div class="mut" style="margin-bottom:8px">${L('Driver tip (goes 100% to the rider)')}</div><div class="pills">${[0,10,20,30].map(t=>`<button class="pill2 ${tip==t?'on':''}" onclick="S.tip=${t};if(typeof saveDraft==='function')saveDraft();draw()">${t?br(t):L('No tip')}</button>`).join('')}</div></div>
 ${pointsCheckoutBox(sub,fee,false)}
 <div class="card">${payBox(finalTotal)}</div>
 <div class="card">
  <div class="row"><span>${L('Items')}</span>${br(sub)}</div>
  <div class="row"><span>${L('Delivery')}${q?' ('+q.distanceKm.toFixed(1)+' '+L('km')+')':''}</span>${br(fee)}</div>
  ${q&&q.baseFee?`<div class="mut" style="font-size:12px;margin-top:2px">${br(q.baseFee)} ${L('base')} (${L('first')} ${q.baseKm} ${L('km')})${q.extraKm>0?` + ${q.extraKm} × ${br(q.perKm)}`:''}${surgeFee>0?` + ${br(surgeFee)} ${L('Rain / Rush Surge')}`:''}</div>`:''}
  ${surgeFee>0?`<div class="row" style="color:#F59E0B"><span style="display:inline-flex;align-items:center;gap:5px">${ico('flame',14,'si m0')} ${L('Rain / Rush Surge')}</span><span>+${br(surgeFee)}</span></div>`:''}
  ${tip?`<div class="row"><span>${L('Tip')}</span>${br(tip)}</div>`:''}
  ${disc>0?`<div class="row" style="color:var(--ok)"><span style="display:inline-flex;align-items:center;gap:5px">${p4Star(14)} ${L('Points discount')}</span><span>−${br(disc)}</span></div>`:''}
  <hr>
  <div class="row"><b>${L('Total')}</b><b class="disp" style="font-size:20px">${br(finalTotal)}</b></div>
 </div>
 ${q&&!q.inZone?`<p class="err">${L('This shop is too far from you.')} ${L('We deliver up to')} ${q.maxKm} ${L('km')}</p>`:''}
 <button style="width:100%;padding:16px;font-size:16px;border-radius:16px" ${S.busy||!ok?'disabled':''} onclick="placeOrder()">${S.busy?L('Placing your order…'):L('Place order')+' · '+br(finalTotal)}</button></div>`;
};

placeOrder=async function(){
 if(S.busy||S.cartM==null||!S.cart.length)return;
 let c=locNow();if(!c){const ok=await ensureOrderLocation();if(!ok)return;c=locNow();if(!c)return}
 const m=S.merchants.find(x=>x.id==S.cartM),q=(S.qs||{})[S.cartM],sub=S.cart.reduce((s,x)=>s+x.p*x.n,0),fee=q?q.fee:0;
 const disc=calcPointsDiscount(sub,fee,false),finalTotal=Math.max(0,sub+fee+S.tip-disc);
 const method=finalTotal===0?'CASH':(S.payMethod||'CASH');
 if(finalTotal>0&&method!=='CASH'){
  const cleanRef=(S.payRef||'').trim();
  if(cleanRef.length<3&&!S.payProof)return toast(L(TXT.PAYMENT_PROOF_OR_REF_REQUIRED));
 }
 let scheduledFor=null;
 if(S.schedOn){
  const dt=new Date(ensureDefaultSched());
  if(isNaN(dt.getTime()))return toast(L(TXT.INVALID_SCHEDULE_TIME));
  const diff=dt.getTime()-Date.now();
  if(diff<40*60000||diff>7*86400000)return toast(L(TXT.SCHEDULE_OUT_OF_RANGE));
  scheduledFor=dt.toISOString();
 }
 const key=typeof ensureCheckoutKey==='function'?ensureCheckoutKey():undefined;
 S.busy=true;draw();
 try{
  const body={
   merchantId:S.cartM,
   items:S.cart.map(x=>({menuItemId:x.id,qty:x.n,...(x.options&&x.options.length?{options:x.options}:{})})),
   lat:c.lat,lon:c.lon,tip:S.tip,
   deliveryNote:[S.dnote,c.note].filter(Boolean).join(' · ').slice(0,200)||undefined,
   paymentMethod:method,
   ...(finalTotal>0&&method!=='CASH'&&S.payRef?{paymentRef:S.payRef.trim()}:{}),
   ...(finalTotal>0&&method!=='CASH'&&S.payProof?{paymentProof:S.payProof}:{}),
   ...(S.usePtsMode&&S.usePtsMode!=='NONE'?{usePointsMode:S.usePtsMode}:{}),
   ...(scheduledFor?{scheduledFor}:{}),
   ...(key?{idempotencyKey:key}:{})
  };
  await api('/orders',{m:'POST',idemKey:key,b:body});
  if(typeof clearCheckoutDraft==='function')clearCheckoutDraft();
  else{S.cart=[];S.cartM=null;S.mer=null;S.cartOpen=false;S.dnote='';S.payMethod='CASH';S.payRef='';S.payProof='';S.payProofName='';S.schedOn=false;S.schedAt='';S.usePtsMode='NONE';S.checkoutKey=null}
  S.tab='orders';S.msg='';S.busy=false;
  if(S.loc&&!S.loc.id)S.loc=null;
  await load();confetti();toast(L('Order placed!'));if(navigator.vibrate)navigator.vibrate([60,40,60]);
 }catch(e){
  S.busy=false;
  if(e.message=='BAD_ITEM'){if(typeof clearCheckoutDraft==='function')clearCheckoutDraft();else{S.cart=[];S.cartM=null;S.cartOpen=false}}
  if(e.message=='OUT_OF_ZONE')say(L('This shop is too far from you.')+' '+L('We deliver up to')+' '+e.j.maxKm+' '+L('km'));
  else fail(e);
  draw();
 }
};

/* ---- Customer: "Send Anything" Custom Errand Feature ---- */
window.openErrandPage=async function(){
 if(S.gate==='observe'||!S.tok){promptOrderAuth();return}
 if(!locNow()){const ok=await ensureOrderLocation();if(!ok)return}
 if(!S.er){
  const cur=locNow()||{lat:7.236,lon:37.902,label:'Durame Center'};
  S.er={
   title:'',details:'',
   pickupAddr:'',pickupLat:7.2360,pickupLon:37.9020,
   dropLat:cur.lat,dropLon:cur.lon,dropLabel:cur.label||'Drop-off',
   recName:'',recPhone:'',note:'',tip:0
  };
 }
 S.errandOpen=true;S.mer=null;S.cartOpen=false;
 loadPayCfg();
 fetchErrandQuote();
 draw();scrollTo(0,0);
};

async function fetchErrandQuote(){
 const er=S.er;if(!er||!S.tok)return;
 try{
  const q=await api(`/errand/quote?pickupLat=${er.pickupLat}&pickupLon=${er.pickupLon}&dropLat=${er.dropLat}&dropLon=${er.dropLon}`);
  S.errandQuote=q;
  if(S.errandOpen&&!editing())draw();
 }catch{}
}

window.erSetSpot=function(which,lat,lon,lbl){
 if(!S.er)return;
 if(which==='pickup'){
  S.er.pickupLat=lat;S.er.pickupLon=lon;
  if(lbl&&!S.er.pickupAddr)S.er.pickupAddr=lbl;
 }else{
  S.er.dropLat=lat;S.er.dropLon=lon;
  if(lbl)S.er.dropLabel=lbl;
 }
 S.errandKey=null;
 if(typeof saveDraft==='function')saveDraft();
 fetchErrandQuote();draw();
};

window.erUseGps=function(which){
 if(!navigator.geolocation)return toast(L('Location was blocked.'));
 getPos().then(p=>{
  erSetSpot(which,p.coords.latitude,p.coords.longitude,which==='pickup'?'My GPS Location':'Current GPS');
 }).catch(()=>toast(L('Location was blocked.')));
};

window.submitErrand=async function(){
 const er=S.er;if(!er||S.busy)return;
 if((er.title||'').trim().length<2)return toast(L('Enter what item you want to send (2+ chars).'));
 if((er.pickupAddr||'').trim().length<2)return toast(L('Enter pickup address or landmark.'));
 if((er.recName||'').trim().length<2)return toast(L('Enter receiver full name.'));
 const rPhone=ph(er.recPhone||'');
 if(!/^\d{9,15}$/.test(rPhone))return toast(L('Enter valid receiver phone number (09XXXXXXXX).'));
 const q=S.errandQuote;
 if(q&&!q.inZone)return toast(L('Pickup and drop-off must both be within Durame delivery zone.'));
 const fee=q?q.fee:30,disc=calcPointsDiscount(0,fee,true),finalTotal=Math.max(0,fee+(er.tip||0)-disc);
 const method=finalTotal===0?'CASH':(S.payMethod||'CASH');
 if(finalTotal>0&&method!=='CASH'){
  const cleanRef=(S.payRef||'').trim();
  if(cleanRef.length<3&&!S.payProof)return toast(L(TXT.PAYMENT_PROOF_OR_REF_REQUIRED));
 }
 let scheduledFor=null;
 if(S.schedOn){
  const dt=new Date(ensureDefaultSched());
  if(isNaN(dt.getTime()))return toast(L(TXT.INVALID_SCHEDULE_TIME));
  const diff=dt.getTime()-Date.now();
  if(diff<40*60000||diff>7*86400000)return toast(L(TXT.SCHEDULE_OUT_OF_RANGE));
  scheduledFor=dt.toISOString();
 }
 const key=typeof ensureErrandKey==='function'?ensureErrandKey():undefined;
 S.busy=true;draw();
 try{
  await api('/errands',{m:'POST',idemKey:key,b:{
   errandTitle:er.title.trim(),
   errandDetails:(er.details||'').trim()||undefined,
   pickupAddress:er.pickupAddr.trim(),
   pickupLat:er.pickupLat,pickupLon:er.pickupLon,
   dropLat:er.dropLat,dropLon:er.dropLon,
   receiverName:er.recName.trim(),
   receiverPhone:rPhone,
   deliveryNote:(er.note||'').trim()||undefined,
   tip:er.tip||0,
   paymentMethod:method,
   ...(finalTotal>0&&method!=='CASH'&&S.payRef?{paymentRef:S.payRef.trim()}:{}),
   ...(finalTotal>0&&method!=='CASH'&&S.payProof?{paymentProof:S.payProof}:{}),
   ...(S.usePtsMode&&S.usePtsMode!=='NONE'?{usePointsMode:'FREE_DELIVERY'}:{}),
   ...(scheduledFor?{scheduledFor}:{}),
   ...(key?{idempotencyKey:key}:{})
  }});
  if(typeof clearErrandDraft==='function')clearErrandDraft();
  else{S.errandOpen=false;S.er=null;S.errandQuote=null;S.errandKey=null;S.payMethod='CASH';S.payRef='';S.payProof='';S.payProofName='';S.schedOn=false;S.schedAt='';S.usePtsMode='NONE'}
  S.tab='orders';S.busy=false;
  await load();confetti();toast(L('Errand pickup requested!'));if(navigator.vibrate)navigator.vibrate([60,40,60]);
 }catch(e){
  S.busy=false;fail(e);draw();
 }
};

function errandPage(){
 const er=S.er||{},q=S.errandQuote,fee=q?q.fee:30,tip=er.tip||0,surge=(q&&q.surgeFee)||0;
 const disc=calcPointsDiscount(0,fee,true),finalTotal=Math.max(0,fee+tip-disc);
 const spots=(typeof visibleLandmarks==='function'?visibleLandmarks():[]).slice(0,8);
 return `<div class="view">
  <div class="row" style="justify-content:flex-start;gap:12px"><button class="alt ibtn" aria-label="${L('Back')}" onclick="S.errandOpen=false;draw()">${ico('arrowLeft',18)}</button><h2 style="margin:0;display:inline-flex;align-items:center;gap:8px">${ico('briefcase',20,'si m0')} ${L('Send Anything')}</h2></div>
  <p class="mut" style="margin:6px 0 12px">${L('Courier pickup & drop-off across Durame')} (keys, documents, groceries, packages).</p>
  <div class="card">
   <label style="display:block;font-weight:700">${L('Item to send')}<input type="text" maxlength="80" placeholder="e.g. House keys, envelope, charger" value="${esc(er.title||'')}" oninput="S.er.title=this.value;if(typeof saveDraft==='function')saveDraft()" style="width:100%;margin-top:4px"></label>
   <label style="display:block;font-weight:700;margin-top:10px">${L('Details (optional)')}<input type="text" maxlength="250" placeholder="Size, fragile note, instructions" value="${esc(er.details||'')}" oninput="S.er.details=this.value;if(typeof saveDraft==='function')saveDraft()" style="width:100%;margin-top:4px"></label>
  </div>
  <div class="card">
   <div class="row"><b>1. ${L('Pickup address')}</b><button type="button" class="alt" style="min-height:32px;padding:4px 10px;font-size:12px" onclick="erUseGps('pickup')">${IC.pin}${L('Use my GPS')}</button></div>
   <input type="text" maxlength="140" placeholder="Shop/house/landmark to pick up from" value="${esc(er.pickupAddr||'')}" oninput="S.er.pickupAddr=this.value;if(typeof saveDraft==='function')saveDraft()" style="width:100%;margin-top:8px">
   <div class="pills" style="margin-top:8px">${spots.map(lm=>`<button type="button" class="pill2 ${Math.abs((er.pickupLat||0)-lm.lat)<0.0002?'on':''}" onclick="erSetSpot('pickup',${lm.lat},${lm.lon},'${esc(landmarkName(lm))}')">${esc(landmarkName(lm))}</button>`).join('')}</div>
  </div>
  <div class="card">
   <div class="row"><b>2. ${L('Drop-off')} (${esc(er.dropLabel||'Durame')})</b><button type="button" class="alt" style="min-height:32px;padding:4px 10px;font-size:12px" onclick="erUseGps('drop')">${IC.pin}${L('Use my GPS')}</button></div>
   <div class="pills" style="margin-top:8px">${(S.addrs||[]).map(a=>`<button type="button" class="pill2" onclick="erSetSpot('drop',${a.lat},${a.lon},'${esc(a.label+(a.note?' · '+a.note:''))}')">${esc(alabel(a.label))}</button>`).join('')}${spots.map(lm=>`<button type="button" class="pill2 ${Math.abs((er.dropLat||0)-lm.lat)<0.0002?'on':''}" onclick="erSetSpot('drop',${lm.lat},${lm.lon},'${esc(landmarkName(lm))}')">${esc(landmarkName(lm))}</button>`).join('')}</div>
   <div class="row er-recv-row" style="gap:8px;margin-top:10px">
    <input type="text" maxlength="60" placeholder="${L('Receiver name')}" value="${esc(er.recName||'')}" oninput="S.er.recName=this.value;if(typeof saveDraft==='function')saveDraft()" style="flex:1">
    <input type="tel" inputmode="numeric" placeholder="${L('Receiver phone')}" value="${esc(er.recPhone||'')}" oninput="S.er.recPhone=this.value;if(typeof saveDraft==='function')saveDraft()" style="flex:1">
   </div>
   <input type="text" maxlength="200" placeholder="${L('Note for the rider (optional)')}" value="${esc(er.note||'')}" oninput="S.er.note=this.value;if(typeof saveDraft==='function')saveDraft()" style="width:100%;margin-top:8px">
  </div>
  ${scheduleBoxHtml()}
  <div class="card"><div class="mut" style="margin-bottom:8px">${L('Driver tip (goes 100% to the rider)')}</div><div class="pills">${[0,10,20,30].map(t=>`<button type="button" class="pill2 ${(er.tip||0)===t?'on':''}" onclick="S.er.tip=${t};if(typeof saveDraft==='function')saveDraft();draw()">${t?br(t):L('No tip')}</button>`).join('')}</div></div>
  ${pointsCheckoutBox(0,fee,true)}
  <div class="card">${payBox(finalTotal)}</div>
  <div class="card">
   <div class="row"><span>${L('Delivery')}${q?` (${q.distanceKm.toFixed(1)} ${L('km')})`:''}</span><b>${br(fee)}</b></div>
   ${surge>0?`<div class="row" style="color:#F59E0B"><span style="display:inline-flex;align-items:center;gap:5px">${ico('flame',14,'si m0')} ${L('Rain / Rush Surge')}</span><span>+${br(surge)}</span></div>`:''}
   ${tip?`<div class="row"><span>${L('Tip')}</span><span>${br(tip)}</span></div>`:''}
   ${disc>0?`<div class="row" style="color:var(--ok)"><span style="display:inline-flex;align-items:center;gap:5px">${p4Star(14)} ${L('Points discount')}</span><span>−${br(disc)}</span></div>`:''}
   <hr><div class="row"><b>${L('Total')}</b><b class="disp" style="font-size:20px">${br(finalTotal)}</b></div>
  </div>
  ${q&&!q.inZone?`<p class="err">Locations must be within Durame ${q.maxKm} km delivery zone.</p>`:''}
  <button style="width:100%;padding:16px;font-size:16px;border-radius:16px" ${S.busy||(q&&!q.inZone)?'disabled':''} onclick="submitErrand()">${S.busy?L('Placing your order…'):L('Request Pickup')+' · '+br(finalTotal)}</button>
 </div>`;
}

/* ---- Customer Home: Send Anything Tile, Surge Pill, 1-Tap Order Again Carousel ---- */
const _p4HomePage=homePage;
homePage=function(){
 let h=_p4HomePage();
 const qs=Object.values(S.qs||{});
 const maxSurge=qs.reduce((m,q)=>Math.max(m,q.surgeFee||0),0);
 const surgePill=maxSurge>0?`<div class="card" style="margin:0 0 10px;border-color:rgba(245,158,11,.45);background:rgba(245,158,11,.10);display:flex;align-items:center;justify-content:space-between;gap:8px"><span style="display:inline-flex;align-items:center;gap:6px">${ico('flame',15,'si m0')} <b>${L('Rain / Rush Surge')} active</b></span><span class="pill w">+${br(maxSurge)}</span></div>`:'';
 const errandBanner=`<div class="errand-hero" role="button" tabindex="0" onclick="openErrandPage()" onkeydown="if(event.key=='Enter')openErrandPage()"><div><div style="font-weight:800;font-size:16px;display:inline-flex;align-items:center;gap:7px">${ico('briefcase',17,'si m0')} ${L('Send Anything')}</div><div class="mut" style="font-size:12.5px;margin-top:2px">${L('Courier pickup & drop-off across Durame')}</div></div><span class="pill" style="background:#F58220;color:#fff">${L('Request Pickup')}</span></div>`;
 let reordHtml='';
 if(S.tok&&Array.isArray(S.orders)){
  const seen=new Set(),picks=[];
  for(const o of S.orders){
   if(o.status!=='DELIVERED'||o.orderType==='ERRAND')continue;
   const m=S.merchants.find(x=>x.id==o.merchantId);
   if(!m||m.isPaused||seen.has(m.id))continue;
   seen.add(m.id);picks.push({o,m});
   if(picks.length>=5)break;
  }
  if(picks.length){
   reordHtml=`<div class="sec"><h3>${L('Order again')}</h3><span class="mut">1-tap</span></div><div class="reord-row">${picks.map(({o,m})=>`<div class="reord-card"><div><b>${esc(m.name)}</b><div class="mut" style="font-size:12px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${o.items.map(i=>i.qty+'× '+esc(i.name)).join(', ')}</div></div><div class="row"><b class="mono">${br(o.total)}</b><button type="button" style="min-height:32px;padding:4px 10px;font-size:12px" onclick="reorder(${o.id})">${L('Order again')}</button></div></div>`).join('')}</div>`;
  }
 }
 return h.replace('<div class="banners">',surgePill+errandBanner+reordHtml+'<div class="banners">');
};

/* ---- Customer Main View Hook ---- */
const _p4CustMain=custMain;
custMain=function(){
 if(S.errandOpen)return errandPage()+navBar()+'<div style="height:16px"></div>';
 return _p4CustMain();
};

/* ---- Customer Orders Cards & Receipt: Prepaid status, Errand badge, Schedule badge ---- */
const _p4TrackCard=trackCard;
trackCard=function(o){
 let h=_p4TrackCard(o);
 const badges=[];
 if(o.orderType==='ERRAND')badges.push(`<span class="pill" style="background:rgba(245,130,32,.18);color:#F58220">${ico('briefcase',12,'si m0')} ${L('Send Anything')}</span>`);
 if(o.scheduledFor)badges.push(`<span class="pill" style="background:rgba(124,58,237,.18);color:#A78BFA">${ico('clock',12,'si m0')} ${L('Scheduled')}: ${esc(fmtSchedDisp(o.scheduledFor))}</span>`);
 const payHtml=`<div class="row" style="justify-content:flex-start;gap:8px;margin-top:6px;flex-wrap:wrap">${payStatusPill(o)}${o.paymentMethod&&o.paymentMethod!=='CASH'?`<button type="button" class="alt" style="min-height:26px;padding:2px 8px;font-size:11px" onclick="viewMyPaymentProof(${o.id})">${L('View payment proof')}</button>`:''}</div>`;
 const bHtml=badges.length?`<div class="row" style="justify-content:flex-start;gap:6px;margin-top:6px;flex-wrap:wrap">${badges.join('')}</div>`:'';
 if(o.orderType==='ERRAND'&&o.pickupAddress){
  h=h.replace('</p><div class="mut">', '</p><div class="mut">'+ico('pin',13,'si')+'Pickup: '+esc(o.pickupAddress)+(o.receiverName?' · To: '+esc(o.receiverName):'')+'</div><div class="mut">');
 }
 return h.replace(/<\/div>\s*$/,bHtml+payHtml+'</div>');
};

const _p4PastCard=pastCard;
pastCard=function(o){
 let h=_p4PastCard(o);
 const pill=o.paymentMethod&&o.paymentMethod!=='CASH'?' · '+((PAY_META[o.paymentMethod]&&PAY_META[o.paymentMethod].badge)||o.paymentMethod):'';
 if(o.orderType==='ERRAND'&&o.errandTitle){
  h=h.replace(esc(o.merchant.name),esc(o.errandTitle));
 }
 if(pill){
  h=h.replace(/(<div class="pr">[\s\S]*?)<\/div>/,(m,a)=>a+esc(pill)+'</div>');
 }
 return h;
};

const _p4ReceiptPage=receiptPage;
receiptPage=function(){
 const r=S.rc,d=r&&r.d;
 let h=_p4ReceiptPage();
 if(!d)return h;
 const payLine=d.total===0&&(d.pointsDiscount||0)>0
  ?L('Paid with GO Points')
  :(d.payment&&d.payment!=='CASH'
   ?`${(PAY_META[d.payment]&&PAY_META[d.payment].label)||d.payment} (${d.paymentStatus==='PAID'?L('Paid'):d.paymentStatus==='REJECTED'?L('Payment rejected — pay cash'):L('Verifying')})`
   :L('Paid in cash on delivery'));
 h=h.replace(L('Paid in cash on delivery'),esc(payLine));
 if(d.pointsDiscount>0){
  h=h.replace(`${L('Total')}</span>`, `${L('Points discount')}</span><span style="color:var(--ok)">−${br(d.pointsDiscount)}</span></div><div class="row" style="margin:6px 0;font-weight:800;font-size:18px"><span>${L('Total')}</span>`);
 }
 return h;
};

/* ---- STEP 4A: ADMIN PAYMENTS TAB & PROOF VERIFICATION ---- */
window.savePaymentCfg=async function(){
 const prepaidEnabled=!!document.getElementById('pc_master')?.checked;
 const readM=k=>({
  enabled:!!document.getElementById(`pc_${k}_on`)?.checked,
  label:(document.getElementById(`pc_${k}_lbl`)?.value||'').trim()||PAY_META[k].label,
  accountName:(document.getElementById(`pc_${k}_an`)?.value||'').trim()||'Bealu Derese',
  accountNumber:(document.getElementById(`pc_${k}_num`)?.value||'').trim()
 });
 const body={prepaidEnabled,methods:{TELEBIRR:readM('TELEBIRR'),CBE:readM('CBE'),CBE_BIRR:readM('CBE_BIRR')}};
 for(const k of ['TELEBIRR','CBE','CBE_BIRR']){
  if(body.methods[k].enabled&&body.methods[k].accountNumber.length<3){
   return toast(`Enter valid account number for ${body.methods[k].label}.`);
  }
 }
 await act(async()=>{
  S.admPayCfg=await api('/admin/payment-config',{m:'PATCH',b:body});
  await loadPayCfg();
  return 'Payment settings saved';
 });
};

window.verifyPayOrder=async function(id,status,fromDlg){
 if(status==='REJECTED'){
  const ok=await ask('Reject screenshot?','Order #'+id+' will fall back to Cash on Delivery and notify the customer & driver.','Reject (Cash)','Back',true);
  if(!ok)return;
 }
 await act(async()=>{
  await api(`/admin/orders/${id}/payment`,{m:'PATCH',b:{status}});
  if(fromDlg)closeDlg();
  return status==='PAID'?`Order #${id} marked Paid`:`Order #${id} switched to Cash fallback`;
 });
};

function paymentsAdminPanel(){
 const cfg=S.admPayCfg||{prepaidEnabled:true,methods:{TELEBIRR:{enabled:true,label:'Telebirr',accountName:'Bealu Derese',accountNumber:'0974550540'},CBE:{enabled:true,label:'CBE Bank',accountName:'Bealu Derese',accountNumber:'1000152205086'},CBE_BIRR:{enabled:true,label:'CBE Birr',accountName:'Bealu Derese',accountNumber:'0974550540'}}};
 const all=(S.adm||[]).filter(o=>o.paymentMethod&&o.paymentMethod!=='CASH');
 const pending=all.filter(o=>o.paymentStatus==='PENDING_VERIFY'&&o.status!=='CANCELLED'&&!o.refunded);
 const recent=all.filter(o=>o.paymentStatus!=='PENDING_VERIFY').slice(0,25);

 const methodCard=k=>{
  const m=(cfg.methods&&cfg.methods[k])||{};
  return `<div class="card" style="margin-bottom:10px">
   <div class="switch-row" style="padding:0 0 8px">
    <b><span class="pm-badge" style="display:inline-grid;margin-right:6px;background:${PAY_META[k].col}">${PAY_META[k].short}</span>${esc(m.label||PAY_META[k].label)}</b>
    <label style="display:inline-flex;align-items:center;gap:6px;font-weight:700"><input id="pc_${k}_on" type="checkbox" ${m.enabled?'checked':''}> Enabled</label>
   </div>
   <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px">
    <label>Label<input id="pc_${k}_lbl" type="text" value="${esc(m.label||PAY_META[k].label)}" style="width:100%"></label>
    <label>Account Name<input id="pc_${k}_an" type="text" value="${esc(m.accountName||'Bealu Derese')}" style="width:100%"></label>
    <label>Account / Phone Number<input id="pc_${k}_num" type="text" value="${esc(m.accountNumber||'')}" style="width:100%"></label>
   </div>
  </div>`;
 };

 const qRow=o=>`<tr>
  <td data-l="Order"><button type="button" class="alt" style="padding:3px 9px;min-height:30px" onclick="viewOrderDlg(${o.id})"><b class="mono">#${o.id}</b></button>
  <td data-l="Customer"><b>${esc(o.user&&o.user.name||'')}</b><div class="mut mono">${esc(o.user&&o.user.phone||'')}</div>
  <td data-l="Method">${esc((PAY_META[o.paymentMethod]&&PAY_META[o.paymentMethod].badge)||o.paymentMethod)}
  <td data-l="Ref"><span class="mono">${esc(o.paymentRef||'Screenshot')}</span>
  <td data-l="Amount"><b>${etb(o.total)}</b>
  <td data-l="Status">${payStatusPill(o)}
  <td class="act" style="white-space:nowrap">
   <button type="button" class="alt" onclick="viewMyPaymentProof(${o.id})">View Proof</button>
   ${o.paymentStatus==='PENDING_VERIFY'?`<button type="button" style="background:#16A34A;color:#fff" onclick="verifyPayOrder(${o.id},'PAID')">Approve Paid</button> <button type="button" class="alt dng" onclick="verifyPayOrder(${o.id},'REJECTED')">Reject</button>`:''}
 </tr>`;

 return `<h2 style="margin:6px 0 8px">Prepaid Payments &amp; Verification</h2>
  <div class="card">
   <label class="switch-row">
    <div><b>Master Prepaid Checkout Switch</b><div class="mut">Turn ON or OFF all prepaid transfers (Telebirr, CBE, CBE Birr) in checkout.</div></div>
    <input id="pc_master" type="checkbox" ${cfg.prepaidEnabled?'checked':''}>
   </label>
  </div>
  ${methodCard('TELEBIRR')}${methodCard('CBE')}${methodCard('CBE_BIRR')}
  <button style="width:100%;margin-bottom:18px" onclick="savePaymentCfg()">Save Payment Settings</button>
  <h3 style="margin:12px 0 8px">Awaiting Verification ${pending.length?`<span class="pill w">${pending.length}</span>`:''}</h3>
  <div class="card tw"><table><tr class="hd"><th>Order<th>Customer<th>Method<th>Ref<th>Amount<th>Status<th></tr>${pending.map(qRow).join('')||'<tr><td colspan="7">No prepaid screenshots awaiting verification.</td></tr>'}</table></div>
  <h3 style="margin:16px 0 8px">Verified / Rejected Prepaid History</h3>
  <div class="card tw"><table><tr class="hd"><th>Order<th>Customer<th>Method<th>Ref<th>Amount<th>Status<th></tr>${recent.map(qRow).join('')||'<tr><td colspan="7">No verified prepaid orders yet.</td></tr>'}</table></div>`;
}

/* Hook Admin tab bar to include Payments tab + keep backup */
const _p4Admin=admin;
admin=function(){
 const h=_p4Admin(),mark='</div><!--/atabs-->';
 let i=h.indexOf(mark);
 if(i<0)i=h.indexOf('</div>');
 if(i<0)return h;
 const t=S.atab||'over';
 const pendPay=(S.adm||[]).filter(o=>o.paymentMethod&&o.paymentMethod!=='CASH'&&o.paymentStatus==='PENDING_VERIFY'&&o.status!=='CANCELLED'&&!o.refunded).length;
 const btn=`<button role="tab" aria-selected="${t==='payments'}" class="${t==='payments'?'':'alt'}" onclick="S.atab='payments';S.msg='';draw();scrollTo(0,0)">Payments${pendPay?`<span class="bd">${pendPay}</span>`:''}</button>`;
 const endTag=h.slice(i,i+mark.length)===mark?mark:'</div>';
 const bar=h.slice(0,i)+btn+endTag,rest=h.slice(i+endTag.length);
 if(t!=='payments')return bar+rest;
 const k=rest.indexOf('<h2 id="adm-backup"');
 return bar+paymentsAdminPanel()+(k>=0?rest.slice(k):'');
};

/* Enhance Admin Orders filters, rows & order modal with Prepaid/Errand/Scheduled */
const _p4AdmFilter=admFilterOrders;
admFilterOrders=function(list){
 const f=S.admOrdF||'all';
 if(f==='errand')return _p4AdmFilter((list||[]).filter(o=>o.orderType==='ERRAND'));
 if(f==='prepaid')return _p4AdmFilter((list||[]).filter(o=>o.paymentMethod&&o.paymentMethod!=='CASH'));
 return _p4AdmFilter(list);
};

const _p4AdmOrd=adminOrders;
adminOrders=function(){
 let h=_p4AdmOrd();
 const all=S.adm||[],errN=all.filter(o=>o.orderType==='ERRAND').length,preN=all.filter(o=>o.paymentMethod&&o.paymentMethod!=='CASH').length;
 const addPills=`<button type="button" class="pill2 ${S.admOrdF==='errand'?'on':''}" onclick="S.admOrdF='errand';draw()">${ico('briefcase',13,'si')}Errands (${errN})</button><button type="button" class="pill2 ${S.admOrdF==='prepaid'?'on':''}" onclick="S.admOrdF='prepaid';draw()">${ico('wallet',13,'si')}Prepaid (${preN})</button>`;
 h=h.replace('>Cancelled</button>',`>Cancelled</button>${addPills}`);
 return h;
};

const _p4Aor=admOrdersRows;
admOrdersRows=function(list){
 let h=_p4Aor(list);
 const rows=admFilterOrders(list);
 rows.forEach(o=>{
  const extras=[];
  if(o.orderType==='ERRAND')extras.push(`<span class="pill pill-ora" style="font-size:11px">${ico('briefcase',11,'si m0')} Errand</span>`);
  if(o.scheduledFor)extras.push(`<span class="pill pill-purp" style="font-size:11px">${ico('clock',11,'si m0')} ${esc(fmtSchedDisp(o.scheduledFor))}</span>`);
  if(o.paymentMethod&&o.paymentMethod!=='CASH')extras.push(payStatusPill(o));
  if(extras.length){
   const rx=new RegExp(`(onclick="viewOrderDlg\\(${o.id}\\)"[\\s\\S]*?)(<td data-l="Customer">)`);
   h=h.replace(rx,`$1<div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap">${extras.join('')}</div>$2`);
  }
  if(o.paymentMethod&&o.paymentMethod!=='CASH'){
   const btn=`<button type="button" class="alt" style="margin-right:4px" onclick="viewMyPaymentProof(${o.id})">${o.paymentStatus==='PENDING_VERIFY'?'Verify Pay':'Proof'}</button>`;
   const actRx=new RegExp(`(<td class="act">)`);
   const ordIdx=h.indexOf(`viewOrderDlg(${o.id})`);
   if(ordIdx>=0){
    const sub=h.slice(ordIdx);
    const rep=sub.replace(actRx,`$1${btn}`);
    h=h.slice(0,ordIdx)+rep;
   }
  }
 });
 return h;
};

const _p4Vod=viewOrderDlg;
viewOrderDlg=function(id){
 _p4Vod(id);
 const o=(S.adm||[]).find(x=>x.id==id);if(!o)return;
 const d=document.getElementById('dlg');if(!d)return;
 const box=d.querySelector('.dbox');if(!box)return;
 const extra=document.createElement('div');
 extra.style.marginBottom='10px';
 let inner=`<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">${payStatusPill(o)}${o.scheduledFor?`<span class="pill">${ico('clock',12,'si m0')} ${esc(fmtSchedDisp(o.scheduledFor))}</span>`:''}${o.pointsDiscount?`<span class="pill">${p4Star(12)} Points: −${etb(o.pointsDiscount)}</span>`:''}${o.surgeFee?`<span class="pill w">${ico('flame',12,'si m0')} Surge +${etb(o.surgeFee)}</span>`:''}</div>`;
 if(o.orderType==='ERRAND'){
  inner+=`<div class="card" style="margin:8px 0 0;background:var(--surf)"><b>${ico('briefcase',14,'si')}Send Anything: ${esc(o.errandTitle||'Errand')}</b>${o.errandDetails?`<div class="mut">${esc(o.errandDetails)}</div>`:''}<div class="mut" style="margin-top:4px">Pickup: ${esc(o.pickupAddress||'')}</div>${o.receiverName?`<div class="mut">Receiver: ${esc(o.receiverName)} (${esc(o.receiverPhone||'')})</div>`:''}</div>`;
 }
 extra.innerHTML=inner;
 const mapEl=box.querySelector('#admOrdMap');
 if(mapEl)mapEl.before(extra);
 if(o.paymentMethod&&o.paymentMethod!=='CASH'){
  const btns=box.querySelector('.btns');
  if(btns){
   const b=document.createElement('button');b.type='button';b.className='alt';b.textContent='View Proof / Verify';
   b.onclick=()=>viewMyPaymentProof(o.id);
   btns.prepend(b);
  }
 }
};

/* ---- STEP 4B: ADMIN SURGE BOOST SETTINGS ---- */
const _p4Settings=settingsPanel;
settingsPanel=function(){
 const t=S.set||{},sa=!!t.surgeActive,sf=t.surgeFee!=null?t.surgeFee:15;
 return _p4Settings()+`<h2 style="margin:18px 0 8px">Rain / Rush-Hour Surge Boost</h2>
 <div class="card">
  <label class="chkrow"><input id="sa_on" type="checkbox" ${sa?'checked':''}><div><b>Activate Delivery Surge Fee</b><div class="mut">Adds a transparent rain/rush-hour boost to delivery quotes during peak weather or demand.</div></div></label>
  <label style="display:block;margin-top:10px">Extra surge fee (birr)<input id="sa_fee" type="number" min="0" max="500" step="1" inputmode="numeric" value="${sf}" style="width:100%;margin-top:4px"></label>
  <button style="width:100%;margin-top:12px" onclick="saveSurgeSettings()">Save Surge Boost</button>
 </div>`;
};
window.saveSurgeSettings=()=>act(async()=>{
 const surgeActive=document.getElementById('sa_on')?.checked?1:0;
 const surgeFee=Math.round(Number(document.getElementById('sa_fee')?.value||0));
 if(!Number.isInteger(surgeFee)||surgeFee<0||surgeFee>500)throw new Error('Surge fee must be 0–500 birr.');
 await api('/admin/settings',{m:'PATCH',b:{surgeActive,surgeFee}});
 return surgeActive?`Surge Boost ON (+${etb(surgeFee)})`:'Surge Boost turned OFF';
});

/* ---- STEP 4C: ADMIN PROFIT & PEAKS + WEEKLY LEADERBOARD + TELEGRAM REPORT ---- */
window.sendDailyTgReport=async function(){
 try{
  const r=await api('/admin/reports/daily-telegram',{m:'POST'});
  if(r&&r.report&&r.report.text){
   pop(r.report.text,r.sent?'Sent to Admin Telegram':'Daily Closing Report Preview');
  }else toast('Daily report generated');
 }catch(e){fail(e)}
};

function renderHourlyBars(hourly){
 const list=Array.isArray(hourly)&&hourly.length?hourly:Array.from({length:24},(_,h)=>({hour:h,orders:0,sales:0}));
 const activeHours=list.filter(x=>x.hour>=6&&x.hour<=22);
 const maxO=Math.max(1,...activeHours.map(x=>x.orders));
 const twoH=[];
 for(let h=6;h<22;h+=2){
  const a=list[h]||{orders:0},b=list[h+1]||{orders:0};
  const sum=(a.orders||0)+(b.orders||0);
  twoH.push({lbl:String(h).padStart(2,'0'),orders:sum});
 }
 const mx=Math.max(1,...twoH.map(x=>x.orders));
 return `<div class="hr-bars">${twoH.map(x=>{
  const pct=Math.max(6,Math.round((x.orders/mx)*84));
  return `<div class="hr-col" title="${x.lbl}:00 EAT · ${x.orders} orders"><span class="mut" style="font-size:10px">${x.orders||''}</span><div class="hr-fill${x.orders===mx&&x.orders>0?' peak':''}" style="height:${pct}px"></div><span class="mut" style="font-size:10px">${x.lbl}</span></div>`;
 }).join('')}</div><div class="mut" style="font-size:11px;margin-top:4px">Peak order hours (EAT, 06:00–22:00)</div>`;
}

function adminLeaderboardCard(){
 const lb=S.drvLead;
 if(!lb||!Array.isArray(lb.leaders)||!lb.leaders.length)return '';
 return `<h3 style="margin:14px 0 8px">Weekly Rider Leaderboard (${esc(lb.weekFrom)} – ${esc(lb.weekTo)})</h3>
 <div class="card tw"><table><tr class="hd"><th>Rank<th>Rider<th>Vehicle<th>7d Trips<th>Rating</tr>
 ${lb.leaders.map(d=>`<tr><td data-l="Rank"><b>#${d.rank}</b><td data-l="Rider"><b>${esc(d.name)}</b><td data-l="Vehicle">${esc(d.vehicle)}<td data-l="7d Trips"><b>${d.deliveries}</b><td data-l="Rating">${d.rating!=null?`<span style="display:inline-flex;align-items:center;gap:4px">${p4Star(13)} ${d.rating} (${d.ratingCount})</span>`:'—'}</tr>`).join('')}
 </table></div>`;
}

const _p4StatsPanel=statsPanel;
statsPanel=function(){
 const s=S.stats,mode=S.admChart||'flow';
 let h=_p4StatsPanel();
 if(!s||!s.analytics)return h;
 const an=s.analytics,pf=an.profit||{};
 h=h.replace('<button type="button" class="'+(mode==='vis'?'on':'')+`" onclick="setAdmChart('vis')">Visitors</button>`,`<button type="button" class="${mode==='vis'?'on':''}" onclick="setAdmChart('vis')">Visitors</button><button type="button" class="${mode==='profit'?'on':''}" onclick="setAdmChart('profit')">Profit &amp; Peaks</button>`);
 if(mode==='profit'){
  const heroStart=h.indexOf('<div class="adm-hero-top">');
  let heroEnd=h.indexOf('</div><!--/adm-hero-->');
  if(heroEnd<0)heroEnd=h.indexOf('<div class="card" style="margin-bottom:12px">');
  const customHero=`<div class="adm-hero-top"><div><div class="mut">Net Platform Profit (selected range)</div><div class="adm-hero-val">${etb(pf.netProfit||0)}</div></div><span class="adm-delta">${etb(pf.commission||0)} comm + ${etb(pf.platformCut||0)} cut − ${etb(pf.pointsSubsidy||0)} pts</span></div>${renderHourlyBars(an.hourly)}`;
  if(heroStart>=0&&heroEnd>heroStart)h=h.slice(0,heroStart)+customHero+h.slice(heroEnd);
 }
 const topItemsCard=(an.topItems&&an.topItems.length)?`<div class="card"><div class="row" style="margin-bottom:8px"><b>Top Selling Items</b><span class="pill">${an.topItems.length}</span></div><div class="adm-ops-list">${an.topItems.map(it=>`<div class="adm-ops-head"><span><b>${esc(it.name)}</b> <span class="mut">(${it.qty} sold)</span></span><b class="mono">${etb(it.revenue)}</b></div>`).join('')}</div></div>`:'';
 const profitCard=`<div class="card">
  <div class="row" style="margin-bottom:8px"><b>Smart Profit &amp; Daily Telegram Report</b><button type="button" onclick="sendDailyTgReport()">${ico('send',14,'si')} Send Daily Report</button></div>
  <div class="adm-stat-grid" style="margin-bottom:0">
   <div class="adm-stat is-ok"><div class="adm-stat-k">Net profit</div><div class="adm-stat-v">${etb(pf.netProfit||0)}</div><div class="adm-stat-s">After ${etb(pf.pointsSubsidy||0)} GO Points</div></div>
   <div class="adm-stat is-pri"><div class="adm-stat-k">Prepaid volume</div><div class="adm-stat-v">${etb(pf.prepaidTotal||0)}</div><div class="adm-stat-s">${pf.prepaidCount||0} verified orders</div></div>
  </div>
  ${pf.unverifiedPrepaidCount?`<div class="mut" style="margin-top:8px;color:var(--warn);font-weight:700">${ico('clock',13,'si')}${pf.unverifiedPrepaidCount} prepaid order(s) waiting verification · <a href="#" onclick="S.atab='payments';draw();return false">Open Payments</a></div>`:''}
  <div class="mut" style="margin-top:6px;font-size:12px">Automatic daily closing summary sends to Admin Telegram every evening at 9:00 PM EAT (or via <code>/report</code>).</div>
 </div>`;
 const drvIdx=h.indexOf('<h3 style="margin:14px 0 8px">Drivers</h3>');
 const ins=`<div class="adm-split-2">`+profitCard+(topItemsCard||`<div class="card"><div class="row" style="margin-bottom:8px"><b>Top Selling Items</b></div><div class="mut">No delivered item sales in this range yet.</div></div>`)+`</div>`+adminLeaderboardCard();
 return drvIdx>=0?(h.slice(0,drvIdx)+ins+h.slice(drvIdx)):(h+ins);
};

/* ---- STEP 4D: SHOP OWNER KITCHEN PAUSE & ITEM ADD-ONS EDITOR ---- */
window.mPause=minutes=>act(async()=>{
 await api('/merchant/me',{m:'PATCH',b:{pauseMinutes:minutes}});
 return minutes>0?`Kitchen paused for ${minutes} minutes`:'Kitchen resumed';
});

window.editItemOptions=function(id){
 const m=S.ms;if(!m)return;
 const it=(m.items||[]).find(x=>x.id==id);if(!it)return;
 const cur=Array.isArray(it.options)?it.options.map(o=>({name:o.name,priceEtb:o.priceEtb,...(o.kind?{kind:o.kind}:{}),...(o.group?{group:o.group}:{}) })):[];
 closeDlg();
 const d=document.createElement('div');d.id='dlg';d.className='dlg';
 const renderRows=()=>{
  const box=d.querySelector('#mio_list');if(!box)return;
  box.innerHTML=cur.map((o,idx)=>`<div class="row" style="gap:6px;margin-bottom:6px">
   <input type="text" value="${esc(o.name)}" placeholder="Extra name" style="flex:2" oninput="window._mioCur[${idx}].name=this.value">
   <input type="number" min="0" step="1" value="${o.priceEtb}" placeholder="ETB" style="width:90px" oninput="window._mioCur[${idx}].priceEtb=Math.max(0,Math.round(+this.value||0))">
   <button type="button" class="alt dng" onclick="window._mioDel(${idx})">✕</button>
  </div>`).join('')||'<p class="mut">No add-ons yet. Add optional extras like Extra Cheese (+30 ETB).</p>';
 };
 window._mioCur=cur;
 window._mioDel=idx=>{cur.splice(idx,1);renderRows()};
 d.innerHTML=`<div class="dbox" role="dialog" aria-modal="true" style="max-width:460px;max-height:90vh;overflow:auto">
  <div class="row"><h3 style="margin:0">${L('Add-ons')} · ${esc(it.name)}</h3><button type="button" class="alt" style="min-height:34px;padding:4px 10px" onclick="closeDlg()">✕</button></div>
  <p class="mut" style="margin:6px 0 10px">Optional extras customers can add when ordering this item.</p>
  <div id="mio_list"></div>
  <button type="button" class="alt" id="mio_add" style="width:100%;margin-top:6px">+ Add extra option</button>
  <div class="btns" style="margin-top:12px"><button type="button" class="alt" onclick="closeDlg()">Cancel</button><button type="button" id="mio_save">Save Add-ons</button></div>
 </div>`;
 d.addEventListener('click',e=>{if(e.target===d)closeDlg()});
 document.body.append(d);
 renderRows();
 d.querySelector('#mio_add').onclick=()=>{if(cur.length>=12)return toast('Max 12 add-ons per item');cur.push({name:'',priceEtb:20});renderRows()};
 d.querySelector('#mio_save').onclick=()=>act(async()=>{
  const clean=cur.filter(o=>(o.name||'').trim().length>0).map(o=>({name:o.name.trim().slice(0,50),priceEtb:Math.max(0,Math.round(Number(o.priceEtb)||0))}));
  await api(`/merchant/items/${id}`,{m:'PATCH',b:{options:clean}});
  closeDlg();
  return 'Add-ons saved';
 });
};

const _p4MerchantOrdersView=merchantOrdersView;
merchantOrdersView=function(m,mh){
 let h=_p4MerchantOrdersView(m,mh);
 if(m&&m.approved){
  const paused=!!m.isPaused;
  const pauseBar=paused
   ?`<div class="pause-ban" style="margin-top:8px"><div class="row"><span><b>${ico('clock',14,'si')}${L('Kitchen Paused')}</b>${m.pausedUntil?' until '+new Date(m.pausedUntil).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):''}</span><button type="button" style="min-height:32px;padding:4px 12px" onclick="mPause(0)">${L('Resume orders')}</button></div></div>`
   :`<div class="row" style="gap:8px;margin-top:8px"><button type="button" class="alt" style="flex:1" onclick="mPause(30)">${ico('clock',14,'si')}${L('Pause 30m')}</button><button type="button" class="alt" style="flex:1" onclick="mPause(60)">${ico('clock',14,'si')}${L('Pause 60m')}</button></div>`;
  const idx=h.indexOf('<div class="adm-stat-grid">');
  if(idx>=0)h=h.slice(0,idx)+pauseBar+h.slice(idx);
 }
 return h;
};

const _p4MerchantOrderCard=merchantOrderCard;
merchantOrderCard=function(o){
 let h=_p4MerchantOrderCard(o);
 if(o.scheduledFor){
  h=h.replace(statusPillHtml(o.status),`${statusPillHtml(o.status)} <span class="pill" style="background:rgba(124,58,237,.18);color:#A78BFA">${ico('clock',12,'si m0')} ${esc(fmtSchedDisp(o.scheduledFor))}</span>`);
 }
 return h;
};

const _p4MMenuList=mMenuListHtml;
mMenuListHtml=function(m){
 let h=_p4MMenuList(m);
 (m.items||[]).forEach(i=>{
  const cnt=Array.isArray(i.options)?i.options.length:0;
  const btn=`<button class="alt" onclick="editItemOptions(${i.id})">${L('Add-ons')} (${cnt})</button>`;
  h=h.replace(`onclick="mDel(${i.id})">${L('Delete')}</button>`,`onclick="mDel(${i.id})">${L('Delete')}</button> ${btn}`);
 });
 return h;
};

/* ---- STEP 4E: DRIVER PREPAID 0-CASH, ERRAND PICKUP/RECEIVER & WEEKLY LEADERBOARD ---- */
function driverLeadView(){
 const lb=S.drvLead;
 if(!lb)return `<h2 style="margin:6px 0 8px">${L('Weekly Rankings')}</h2>${typeof skHtml==='function'?skHtml('kpis')+skHtml('list'):`<p class="mut">${L('Loading…')}</p>`}`;
 const rows=lb.leaders||[];
 const meRow=rows.find(x=>x.isMe);
 return `<h2 style="margin:6px 0 8px;display:inline-flex;align-items:center;gap:8px">${ico('award',20,'si m0')} ${L('Weekly Rankings')}</h2>
  <div class="mut" style="margin-bottom:10px">${esc(lb.weekFrom)} – ${esc(lb.weekTo)} (7-day EAT deliveries &amp; customer ratings)</div>
  ${meRow?`<div class="adm-glass-hero"><div class="mut">Your weekly rank</div><div class="adm-hero-val">#${meRow.rank}</div><div class="adm-delta" style="margin-top:4px">${meRow.deliveries} ${L('deliveries')}${meRow.rating!=null?` · ${p4Star(13)} ${meRow.rating}`:''}</div></div>`:''}
  <div class="card tw"><table><tr class="hd"><th>#<th>Rider<th>Vehicle<th>Trips<th>Rating</tr>
  ${rows.map(d=>`<tr${d.isMe?' style="background:rgba(37,137,255,.14)"':''}><td data-l="#"><b>#${d.rank}</b><td data-l="Rider"><b>${esc(d.name)}</b>${d.isMe?' <span class="pill">You</span>':''}<td data-l="Vehicle">${esc(d.vehicle)}<td data-l="Trips"><b>${d.deliveries}</b><td data-l="Rating">${d.rating!=null?`<span style="display:inline-flex;align-items:center;gap:4px">${p4Star(13)} ${d.rating}</span>`:'—'}</tr>`).join('')||'<tr><td colspan="5">No drivers yet.</td></tr>'}
  </table></div>`;
}

driverNavBar=function(){
 const t=S.dtab||'orders',live=((S.doffers||[]).length+(S.dord||[]).length)>0;
 const tabs=[['orders','bike','Deliveries',live],['earn','wallet','Earnings',false],['lead','award','Leaderboard',false],['set','user','Profile',false]];
 return `<nav class="nav" aria-label="Driver">${tabs.map(x=>`<button class="${t==x[0]?'on':''}" onclick="S.dtab='${x[0]}';draw();scrollTo(0,0)"><span class="i">${ico(x[1],21)}</span>${esc(L(x[2]))}${x[3]?'<span class="dot"></span>':''}</button>`).join('')}</nav>`;
};

const _p4DriverView=driverView;
driverView=function(){
 if((S.dtab||'orders')==='lead')return `<div class="view role-pad">${driverLeadView()}</div>`+driverNavBar();
 return _p4DriverView();
};

/* Override driverOrdersView & offerCardHtml cleanly for Prepaid 0-cash + Errands while preserving PIN & keep */
offerCardHtml=function(f){
 const o=f.order,sec=Math.max(0,Math.ceil((new Date(f.expiresAt)-Date.now())/1000)),pct=Math.min(100,Math.max(0,Math.round(sec/240*100)));
 const isErr=o.orderType==='ERRAND';
 const prepBadge=o.prepMinutes?`<span class="pill" style="background:rgba(245,130,32,.16);color:#FB923C">${L('Est. prep')}: ${o.prepMinutes} ${L('min')}</span>`:'';
 const waveBadge=`<span class="pill" style="background:rgba(37,137,255,.16);color:#60A5FA">Wave ${f.wave||1}${f.competingDrivers>1?` · ${f.competingDrivers} ${L('riders')}`:''}</span>`;
 const errBadge=isErr?`<span class="pill" style="background:rgba(245,130,32,.18);color:#F58220">${ico('briefcase',12,'si m0')} ${L('Send Anything')}</span>`:'';
 const collectHtml=f.prepaid
  ?`<span class="pay-pill pay-paid">${L('PREPAID · Collect ETB 0')}</span>`
  :`<span class="mut">(${L('Collect')} ${etb(f.collectCash!=null?f.collectCash:o.total)})</span>`;
 const titleLine=isErr
  ?`<div><b style="display:inline-flex;align-items:center;gap:5px">${ico('briefcase',14,'si m0')} ${esc(o.errandTitle||'Send Anything')}</b> · <span class="mut">Pickup: ${esc(o.pickupAddress||'')}</span></div>${o.errandDetails?`<div class="mut">${esc(o.errandDetails)}</div>`:''}`
  :`<div><b>${esc(o.merchant.name)}</b>${o.merchant.address?' · <span class="mut">'+esc(o.merchant.address)+'</span>':''}</div>`;
 return `<div class="card offer-card"><div class="row"><b>${ico('bike',16,'si')}${L('New delivery request')} #${o.id}</b><span class="pill mono" data-exp="${esc(f.expiresAt)}">${gdFmtSec(sec)}</span></div><div class="offer-bar"><i data-bar-exp="${esc(f.expiresAt)}" style="width:${pct}%"></i></div><div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap;margin-bottom:6px">${waveBadge}${errBadge}${prepBadge}</div>${titleLine}<div class="mut">${o.items.map(i=>i.qty+'× '+esc(i.name)).join(', ')} · ${f.distanceKm.toFixed(1)} ${L('km')}</div><div style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="color:var(--ok)">${L('You earn')} ${etb(f.youKeep)}</b> ${collectHtml}</div>${o.deliveryNote?`<div class="card" style="background:var(--note-bg);margin:8px 0">${ico('note',15,'si')}${esc(o.deliveryNote)}</div>`:''}
 <div class="gd-slide" data-slide-offer="${f.id}">
  <div class="gd-slide-fill"></div>
  <div class="gd-slide-bg"><span class="gd-slide-no">${L('Decline')}</span><span class="gd-slide-ok">${L('Slide to accept')}</span></div>
  <div class="gd-slide-thumb" role="slider" aria-label="${esc(L('Slide right to accept, left to decline'))}" tabindex="0" onpointerdown="gdSlideStart(event,${f.id})">⇄</div>
 </div>
 <div class="row" style="margin-top:10px;gap:8px"><button type="button" class="alt" style="flex:1" onclick="dOffer(${f.id},'decline')">${L('Decline')}</button><button type="button" style="flex:2" onclick="dOffer(${f.id},'accept')">${L('Accept delivery')}</button></div></div>`;
};

driverOrdersView=function(){
 const d=S.dme;if(!d)return S.loading?(typeof skHtml==='function'?skHtml('kpis')+skHtml('cards'):`<p class="mut">${L('Loading…')}</p>`):`<p>${L('No driver profile found for this login. Ask the admin.')}</p>`;
 const on=d.status!=='OFFLINE',busy=d.status==='ON_DELIVERY',offers=(S.doffers||[]),ords=(S.dord||[]),e=S.dearn;
 const stCls=busy?'st-ON_THE_WAY':on?'st-DELIVERED':'st-CANCELLED',stTxt=busy?L('On Delivery'):on?L('Online'):L('Offline');
 const statusCard=`<div class="card"><div class="row"><div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0">${esc(d.name)}</h2><span class="st-pill ${stCls}">${on?'<span class="st-dot" aria-hidden="true"></span>':''}${esc(stTxt)}</span></div><div class="mut" style="margin-top:3px">${esc(d.vehicle)} · ${esc(d.zone.name)}</div></div><button class="${on?'alt':''}" ${busy?'disabled':''} onclick="goOnline(${on?0:1})">${on?L('Go offline'):L('Go online')}</button></div><div class="mut" style="margin-top:8px">${on?L('You are online. New delivery requests arrive here with a sound alert.'):L('You are offline. Turn online to receive new delivery requests.')}</div></div>`;
 const snap=e?`<div class="adm-stat-grid"><div class="adm-stat"><div class="adm-stat-k">${L('Today deliveries')}</div><div class="adm-stat-v">${e.today.count}</div></div><div class="adm-stat"><div class="adm-stat-k">${L('Today earnings')}</div><div class="adm-stat-v">${br(e.today.amount)}</div></div></div>`:'';
 const offerHtml=offers.length?`<div class="sec"><h3>${L('New requests')}</h3><span class="pill">${offers.length}</span></div>`+offers.map(offerCardHtml).join(''):'';
 const ordHtml=ords.length?`<div class="sec"><h3>${L('Active deliveries')}</h3><span class="pill">${ords.length}</span></div>`+ords.map(o=>{
  const picked=o.status==='ON_THE_WAY',isErr=o.orderType==='ERRAND';
  const pLat=isErr&&o.pickupLat!=null?o.pickupLat:o.merchant.lat;
  const pLon=isErr&&o.pickupLon!=null?o.pickupLon:o.merchant.lon;
  const pickupTitle=isErr?(o.pickupAddress||'Pickup point'):(o.merchant.name+(o.merchant.address?' · '+o.merchant.address:''));
  const dropPerson=isErr&&o.receiverName?o.receiverName:o.user.name;
  const dropPhone=isErr&&o.receiverPhone?o.receiverPhone:o.user.phone;
  const collectHtml=o.prepaid
   ?`<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap"><span class="pay-pill pay-paid">${L('PREPAID · Collect ETB 0')}</span>${o.youKeep!=null?`<span class="mut">· you keep <b>${etb(o.youKeep)}</b></span>`:''}</div>`
   :`<div><b>Collect ${etb(o.collectCash!=null?o.collectCash:o.total)}</b> <span class="mut">(${L('cash on delivery')})</span>${o.youKeep!=null?` <span class="mut">· you keep ${etb(o.youKeep)}</span>`:''}</div>`;
  return `<div class="card ocard ocard-${esc(o.status)}">
   <div class="row"><b><span class="mono">#${o.id}</span> · ${isErr?ico('briefcase',14,'si')+esc(o.errandTitle||'Send Anything'):esc(o.merchant.name)}</b>${statusPillHtml(o.status)}</div>
   <div class="dstep"><div class="dstep-b ${!picked?'on':''}"><b>1. ${L('Pickup')}</b><div class="mut">${esc(pickupTitle)}</div></div><div class="dstep-b ${picked?'on':''}"><b>2. ${L('Drop-off')}</b><div class="mut">${esc(dropPerson)}</div></div></div>
   <div class="mut">${o.items.map(i=>i.qty+'× '+esc(i.name)).join(', ')}</div>
   ${isErr&&o.errandDetails?`<div class="mut">${esc(o.errandDetails)}</div>`:''}
   <div class="row" style="margin:10px 0"><span><b>${esc(dropPerson)}</b>${isErr?' (Receiver)':''}</span><a class="btn alt" href="tel:${esc(dropPhone)}">${ico('headphones',14,'si')}${esc(dropPhone)}</a></div>
   ${collectHtml}
   ${o.deliveryNote?`<div class="card" style="background:var(--note-bg);margin:8px 0">${ico('note',15,'si')}${esc(o.deliveryNote)}</div>`:''}
   <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0"><a class="btn alt" target="_blank" rel="noopener" href="${maps(pLat,pLon)}">${ico('pin',15,'si')}${L(isErr?'Go to pickup':'Go to shop')}</a><a class="btn alt" target="_blank" rel="noopener" href="${maps(o.custLat,o.custLon)}">${ico('pin',15,'si')}${L('Go to customer')}</a></div>
   ${o.status==='ASSIGNED'?`<button style="width:100%" onclick="dStatus(${o.id},'ON_THE_WAY')">Picked up</button>`:`<button style="width:100%" onclick="dDeliver(${o.id})">Delivered · enter PIN</button>`}
  </div>`;
 }).join(''):'';
 const empty=(!offers.length&&!ords.length)?`<div class="card" style="text-align:center"><div class="empty-ico">${ico('bike',34)}</div><b>${L('No active deliveries right now')}</b><p class="mut">${on?L('Stay online — your phone will alert you when a request arrives.'):L('Tap Go online above to start receiving delivery requests.')}</p></div>`:'';
 return statusCard+snap+offerHtml+ordHtml+empty;
};

const _p4EarnView=earnView;
earnView=function(){
 let h=_p4EarnView();
 const e=S.dearn;
 if(e&&e.cash&&e.cash.prepaidCount>0){
  const banner=`<div class="card" style="margin-bottom:10px;border-color:rgba(34,197,94,.4)"><b>${ico('check',14,'si')}${e.cash.prepaidCount} Prepaid deliveries included</b><div class="mut" style="margin-top:2px">You earned <b>${br(e.cash.prepaidEarned)}</b> on prepaid orders — automatically deducted from what you hand in!</div></div>`;
  h=h.replace('<div class="sec"><h3>'+L('Hand-in payment records'),banner+'<div class="sec"><h3>'+L('Hand-in payment records'));
 }
 return h;
};

/* ---- Drawer enhancements ---- */
const _p4Drawer=renderDrawer;
renderDrawer=function(animate){
 _p4Drawer(animate);
 try{
  const list=document.querySelector('#drawer .dr-list');
  if(!list||!S.user||S.gate!=='ok')return;
  if(S.user.role==='ADMIN'){
   const pendPay=(S.adm||[]).filter(o=>o.paymentMethod&&o.paymentMethod!=='CASH'&&o.paymentStatus==='PENDING_VERIFY'&&o.status!=='CANCELLED'&&!o.refunded).length;
   const b=drawerBtn('wallet','Payments',"S.atab='payments';draw();scrollTo(0,0)",S.atab==='payments',pendPay?String(pendPay):'');
   const btns=[...list.children];
   if(btns[3])btns[3].insertAdjacentHTML('beforebegin',b);
  }else if(S.user.role==='DRIVER'){
   const b=drawerBtn('award',L('Leaderboard'),"S.dtab='lead';draw();scrollTo(0,0)",S.dtab==='lead');
   const btns=[...list.children];
   if(btns[2])btns[2].insertAdjacentHTML('beforebegin',b);
  }else if(S.user.role==='CUSTOMER'){
   const b=drawerBtn('send',L('Send Anything'),"openErrandPage()",!!S.errandOpen);
   const btns=[...list.children];
   if(btns[1])btns[1].insertAdjacentHTML('beforebegin',b);
  }
 }catch{}
};

if(!editing())draw();
})();
