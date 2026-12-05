/* phase2.js v1.17 - Money tab for the admin: cash handed in by drivers, payments to restaurants, and your fixed share of each
   delivery fee. Loaded AFTER phase1.js. Works with server 1.7.0. */
Object.assign(TXT,{
 MORE_THAN_OWED:'That is more than the amount still owed.',
 DUPLICATE:'This was just recorded. Wait one minute if you really want to record it again.'
});

/* ---- load the money numbers together with the other admin data ---- */
const _p2load=load;
load=async function(){
 const r=await _p2load.apply(this,arguments);
 if(S.user&&S.user.role=='ADMIN'){try{S.money=await api('/admin/money');if((S.atab||'')=='money')draw()}catch(e){}}
 return r;
};

/* ---- the Money screen ---- */
function moneyPanel(){
 const m=S.money;
 if(!m)return '<h2 style="margin:6px 0 8px">Money</h2><p class="mut">Loading\u2026</p>';
 const t=m.totals,k=(l,v,sub)=>`<div class="adm-stat"><div class="adm-stat-k">${l}</div><div class="adm-stat-v">${v}</div>${sub?`<div class="adm-stat-s">${sub}</div>`:''}</div>`;
 const dr=m.drivers.map(d=>`<tr><td data-l="Driver"><b>${esc(d.name)}</b><td data-l="Deliveries">${d.deliveries}<td data-l="Cash collected">${etb(d.collected)}<td data-l="Driver keeps">${etb(d.driverKeeps)}<td data-l="Must hand in">${etb(d.mustHandIn)}<td data-l="Handed in">${etb(d.handedIn)}<td data-l="Still to hand in"><b>${etb(d.toHandIn)}</b><td class="act"><button ${d.toHandIn>0?'':'disabled'} onclick="payRec('HANDIN',${d.id})">Record hand-in</button></tr>`).join('')||'<tr><td colspan="8">No deliveries yet.</td></tr>';
 const sh=m.shops.map(x=>`<tr><td data-l="Restaurant"><b>${esc(x.name)}</b><td data-l="Orders">${x.orders}<td data-l="Sales">${etb(x.sales)}<td data-l="Our commission">${etb(x.commission)}<td data-l="Should get">${etb(x.owed)}<td data-l="Paid">${etb(x.paidOut)}<td data-l="Still owed"><b>${etb(x.stillOwed)}</b><td class="act"><button ${x.stillOwed>0?'':'disabled'} onclick="payRec('SHOP_PAYOUT',${x.id})">Record payment</button></tr>`).join('')||'<tr><td colspan="8">No deliveries yet.</td></tr>';
 const kinds={HANDIN:'Hand-in',SHOP_PAYOUT:'Paid restaurant'};
 const rc=m.recent.map(p=>`<tr><td data-l="When">${new Date(p.at).toLocaleString()}<td data-l="Type">${kinds[p.kind]||esc(p.kind)}<td data-l="Who">${esc(p.who)}<td data-l="Amount"><b>${etb(p.amount)}</b><td data-l="Note">${esc(p.note||'')}</tr>`).join('')||'<tr><td colspan="5">Nothing recorded yet.</td></tr>';
 return `<h2 style="margin:6px 0 8px">Money</h2><div class="adm-stat-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${k('You keep',etb(t.ownerKeeps),etb(t.commission)+' commission + '+etb(t.platformCut)+' from delivery fees')}${k('Cash drivers still hold for you',etb(t.cashWithDrivers))}${k('You still owe restaurants',etb(t.owedToShops))}</div>
<p class="mut" style="margin:0 0 10px">Only delivered orders count. Tips belong to the drivers and are never counted as yours.</p>
<h3 style="margin:14px 0 8px">Drivers: cash to hand in</h3><div class="card tw"><table><tr class="hd"><th>Driver<th>Deliveries<th>Cash collected<th>Driver keeps<th>Must hand in<th>Handed in<th>Still to hand in<th></tr>${dr}</table></div>
<h3 style="margin:14px 0 8px">Restaurants: money you owe</h3><div class="card tw"><table><tr class="hd"><th>Restaurant<th>Orders<th>Sales<th>Our commission<th>Should get<th>Paid<th>Still owed<th></tr>${sh}</table></div>
<h3 style="margin:14px 0 8px">Recent records</h3><div class="card tw"><table><tr class="hd"><th>When<th>Type<th>Who<th>Amount<th>Note</tr>${rc}</table></div>`;
}

/* ---- record a hand-in or a payment: type the amount, then confirm ---- */
async function payRec(kind,id){
 const m=S.money;if(!m)return;
 const hand=kind=='HANDIN',row=(hand?m.drivers:m.shops).find(x=>x.id==id);if(!row)return;
 const left=hand?row.toHandIn:row.stillOwed;
 const v=await askInput(hand?'Cash from '+row.name:'Pay '+row.name,(hand?'How many birr did the driver hand in? Still to hand in: ':'How many birr did you pay? Still owed: ')+etb(left)+'. Whole numbers only.',String(left),'Next','Back',{numeric:1,max:9});
 if(v===null)return;
 const n=Number(v);
 if(!/^\d+$/.test(v)||!Number.isInteger(n)||n<1)return toast('Type a whole number of birr, for example 500.');
 if(n>left)return toast('That is more than the '+etb(left)+' still left.');
 const nt=await askInput('Note (optional)','For example: paid by Telebirr, or a receipt number. Leave empty for no note.','','Next','Back',{max:120});
 if(nt===null)return;
 const ok=await ask('Record this?',(hand?row.name+' handed in ':'You paid '+row.name+' ')+etb(n)+'. This is saved as a permanent record.','Record','Cancel');
 if(!ok)return;
 act(()=>api('/admin/payouts',{m:'POST',b:Object.assign({kind,amount:n},nt?{note:nt}:{},hand?{driverId:id}:{merchantId:id})}).then(()=>'Recorded: '+etb(n)));
}

/* ---- add the Money tab ---- */
const _adm2=admin;
admin=function(){
 const h=_adm2(),i=h.indexOf('</div>');
 if(i<0)return h;
 const t=S.atab||'over';
 const btn=`<button class="${t=='money'?'':'alt'}" onclick="S.atab='money';S.msg='';draw();scrollTo(0,0)">Money</button>`;
 const bar=h.slice(0,i)+btn+'</div>',rest=h.slice(i+6);
 if(t!='money')return bar+rest;
 let k=rest.indexOf('<h2 id="adm-backup"');
 if(k<0)k=rest.indexOf('<h2 style="margin:18px 0 8px">Backup');
 return bar+moneyPanel()+(k>=0?rest.slice(k):'');
};

/* ---- Fees tab: your fixed share of every delivery fee ---- */
const _sp2=settingsPanel;
settingsPanel=function(){
 const pc=(S.set&&S.set.platformCut)||0;
 return _sp2()+`<h2 style="margin:18px 0 8px">Your share of each delivery</h2><div class="card"><label>Birr you keep from every delivery fee<br><input id="pcut" type="number" min="0" step="1" inputmode="numeric" value="${pc}" style="width:100%"></label><button style="width:100%;margin-top:12px" onclick="saveCut()">Save</button><p class="mut">The driver keeps the rest of the fee and all of the tip. If an order's fee is smaller than this amount, you keep only the fee. New orders use the new amount; old orders keep the amount they were made with.</p></div>`;
};
const saveCut=()=>act(async()=>{
 const n=Number($('#pcut').value);
 if(!Number.isInteger(n)||n<0||n>500)throw new Error('Please use a whole number from 0 to 500.');
 const r=await api('/admin/settings',{m:'PATCH',b:{platformCut:n}});
 return 'Saved: you keep '+r.platformCut+' birr from each delivery fee';
});

/* ---- the Overview card now shows what drivers really earn ---- */
const _st2=statsPanel;
statsPanel=function(){return _st2().replace('Paid to drivers','Driver earnings')};

if(S.user&&S.user.role=='ADMIN'&&!S.money)api('/admin/money').then(m=>{S.money=m;if((S.atab||'')=='money')draw()}).catch(()=>{});

/* ---- driver app: cash to hand in, and what the driver keeps from each order ---- */
const _eV2=earnView;
earnView=function(){
 const h=_eV2().replace('You earn the delivery fee plus the tip on every delivered order.','You earn your part of the delivery fee plus the tip on every delivered order. Tips are always yours.'),e=S.dearn;
 if(!e||!e.cash)return h;
 const c=e.cash;
 return `<div class="adm-glass-hero"><span class="mut">Cash to hand in to the owner</span><div class="adm-hero-val">${etb(c.toHandIn)}</div><div class="adm-delta" style="margin-top:4px">Collected for the owner: ${etb(c.mustHandIn)} \u00b7 Already handed in: ${etb(c.handedIn)}</div></div>`+h+(e.tips?`<p class="mut">Tips so far: ${etb(e.tips)}</p>`:'');
};
const _dov2=driverOrdersView;
driverOrdersView=function(){
 let h=_dov2(),pos=0;
 for(const o of (S.dord||[])){
  if(o.youKeep==null)continue;
  const key='<b>Collect '+etb(o.total)+'</b>',i=h.indexOf(key,pos);
  if(i<0)continue;
  const j=i+key.length,add=' <span class="mut">\u00b7 you keep '+etb(o.youKeep)+'</span>';
  h=h.slice(0,j)+add+h.slice(j);pos=j+add.length;
 }
 return h;
};
