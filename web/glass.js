/* glass.js - Subtle liquid-glass styling across the app + Admin Analytics chart & breakdown cards.
   Remove <script src="glass.js"></script> from index.html to revert cleanly. */
(function(){
  const css = `
/* Ambient subtle backdrop depth on a GPU-composited fixed layer so page scrolling never triggers full-screen repaints */
body{
  position:relative;
  background-color:var(--bg);
}
body::before{
  content:'';
  position:fixed;
  inset:0;
  z-index:-1;
  pointer-events:none;
  background-image:
    radial-gradient(620px 380px at 10% -4%, rgba(37,137,255,.16), transparent 65%),
    radial-gradient(520px 360px at 92% 6%, rgba(14,165,233,.11), transparent 60%),
    radial-gradient(560px 420px at 50% 100%, rgba(23,78,166,.12), transparent 65%);
  transform:translateZ(0);
}
html[data-theme="light"] body::before{
  background-image:
    radial-gradient(620px 380px at 8% -4%, rgba(37,137,255,.13), transparent 65%),
    radial-gradient(520px 360px at 92% 4%, rgba(56,189,248,.11), transparent 60%),
    radial-gradient(560px 420px at 50% 100%, rgba(148,163,184,.12), transparent 65%);
}
body.dm-web-on::before{display:none!important}

/* Gentle liquid-glass surfaces tuned for 60fps mobile & WebView scrolling */
:root{
  --glass-bg:rgba(16,27,48,.88);
  --glass-bg2:rgba(22,37,63,.86);
  --glass-bdr:rgba(140,200,255,.16);
  --glass-hi:rgba(255,255,255,.12);
  --glass-sh:0 8px 24px rgba(2,6,18,.34),inset 0 1px 0 rgba(255,255,255,.08);
  --glass-seg:rgba(255,255,255,.06);
  --glass-seg-on:#FFFFFF;
  --glass-seg-ink:#080D18;
}
html[data-theme="light"]{
  --glass-bg:rgba(255,255,255,.94);
  --glass-bg2:rgba(234,240,247,.92);
  --glass-bdr:rgba(255,255,255,.88);
  --glass-hi:rgba(255,255,255,.95);
  --glass-sh:0 8px 24px rgba(15,23,42,.06),inset 0 1px 0 rgba(255,255,255,.9);
  --glass-seg:rgba(15,23,42,.06);
  --glass-seg-on:#FFFFFF;
  --glass-seg-ink:#0F172A;
}

.top{
  background:rgba(12,21,38,.84);
  backdrop-filter:blur(10px) saturate(135%);
  -webkit-backdrop-filter:blur(10px) saturate(135%);
  border-bottom:1px solid var(--glass-bdr);
  transform:translateZ(0);
}
html[data-theme="light"] .top{
  background:rgba(255,255,255,.88);
  border-bottom:1px solid rgba(15,23,42,.08);
}

.nav{
  background:rgba(12,21,38,.86);
  backdrop-filter:blur(10px) saturate(135%);
  -webkit-backdrop-filter:blur(10px) saturate(135%);
  border-top:1px solid var(--glass-bdr);
}
html[data-theme="light"] .nav{
  background:rgba(255,255,255,.90);
  border-top:1px solid rgba(15,23,42,.08);
}

.card,.item,.rc,.dbox,.search,.wkc,.shop-sheet,.cat .ic,.chipbtn,.adm-filter input[type=search],.pill2:not(.on){
  background:var(--glass-bg);
  border-color:var(--glass-bdr);
  box-shadow:var(--glass-sh);
}
.dbox,.wkc{
  backdrop-filter:blur(10px);
  -webkit-backdrop-filter:blur(10px);
}
.drawer{
  background:rgba(12,21,38,.92);
  backdrop-filter:blur(12px) saturate(140%);
  -webkit-backdrop-filter:blur(12px) saturate(140%);
  border-color:var(--glass-bdr);
  box-shadow:var(--glass-sh);
}
html[data-theme="light"] .drawer{
  background:rgba(255,255,255,.94);
}
.seg{
  background:var(--glass-bg2);
  border-color:var(--glass-bdr);
}
html[data-theme="light"] .card,
html[data-theme="light"] .item,
html[data-theme="light"] .rc,
html[data-theme="light"] .dbox,
html[data-theme="light"] .search,
html[data-theme="light"] .shop-sheet,
html[data-theme="light"] .cat .ic,
html[data-theme="light"] .chipbtn,
html[data-theme="light"] .adm-filter input[type=search],
html[data-theme="light"] .pill2:not(.on){
  border-color:rgba(203,213,225,.76);
}

/* Tabular figures everywhere in dashboards */
.kpi b,.adm-hero-val,.adm-stat-v,table td,table th,.adm-bar-val,.adm-row-val{
  font-variant-numeric:tabular-nums;
}

/* Admin Executive Operations Console Header & Section Headers */
.adm-console-hd{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  flex-wrap:wrap;
  padding:14px 16px;
  margin-bottom:12px;
  border-radius:20px;
  background:linear-gradient(135deg, rgba(37,137,255,.15) 0%, var(--glass-bg) 52%, rgba(245,130,32,.11) 100%);
  border:1px solid var(--glass-bdr);
  box-shadow:var(--glass-sh);
}
html[data-theme="light"] .adm-console-hd{
  background:linear-gradient(135deg, rgba(25,113,229,.09) 0%, #FFFFFF 55%, rgba(232,113,18,.08) 100%);
  border-color:rgba(191,219,254,.92);
}
.adm-console-l{min-width:0;flex:1 1 220px}
.adm-console-ey{
  display:flex;
  align-items:center;
  gap:8px;
  font-family:var(--font-disp);
  font-weight:800;
  font-size:clamp(15px,3vw,18px);
  color:var(--r);
  letter-spacing:-.02em;
}
.adm-live-dot{
  width:8px;
  height:8px;
  border-radius:50%;
  background:var(--ok);
  box-shadow:0 0 0 4px rgba(34,197,94,.22);
  flex:none;
}
.adm-console-sub{
  font-size:12.5px;
  color:var(--mut);
  margin-top:2px;
  font-variant-numeric:tabular-nums;
}
.adm-console-acts{
  display:flex;
  flex-wrap:wrap;
  gap:6px;
  align-items:center;
}
.adm-console-acts button{
  min-height:36px;
  padding:7px 13px;
  font-size:12.5px;
  border-radius:11px;
}
.adm-sec-hd{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  flex-wrap:wrap;
  margin:10px 0 12px;
}
.adm-sec-hd h2,.adm-sec-hd h3{
  margin:0;
}
.adm-pills-bar{
  flex-wrap:nowrap;
  overflow-x:auto;
  scrollbar-width:none;
  -webkit-overflow-scrolling:touch;
  padding-bottom:2px;
}
.adm-pills-bar button{flex:0 0 auto;white-space:nowrap}
.adm-split-2{
  display:grid;
  grid-template-columns:1fr;
  gap:12px;
  margin-bottom:12px;
}
.adm-split-2>.card{margin-bottom:0;height:100%}
@media(min-width:780px){
  .adm-split-2{grid-template-columns:repeat(2,minmax(0,1fr))}
}

/* Admin segmented glass dock */
.atabs{
  position:static;
  background:var(--glass-bg2);
  backdrop-filter:blur(10px) saturate(135%);
  -webkit-backdrop-filter:blur(10px) saturate(135%);
  border:1px solid var(--glass-bdr);
  border-radius:18px;
  padding:6px;
  gap:5px;
  box-shadow:var(--glass-sh);
  transform:translateZ(0);
}
.atabs button{
  border-radius:13px;
  padding:8px 15px;
  font-size:13px;
  white-space:nowrap;
  flex:0 0 auto;
  border:0;
}
.atabs button.alt{
  background:transparent;
  color:var(--mut);
}
.atabs button:not(.alt){
  background:var(--glass-seg-on);
  color:var(--glass-seg-ink);
  box-shadow:0 3px 12px rgba(0,0,0,.18);
}
html[data-theme="light"] .atabs button:not(.alt){
  background:var(--g);
  color:#fff;
}

/* Admin Analytics Liquid-Glass Hero & Cards */
.adm-glass-hero{
  position:relative;
  overflow:hidden;
  border-radius:22px;
  padding:18px;
  margin-bottom:12px;
  background:linear-gradient(155deg, rgba(37,137,255,.16) 0%, var(--glass-bg) 55%, rgba(16,27,48,.92) 100%);
  border:1px solid var(--glass-bdr);
  box-shadow:var(--glass-sh);
}
html[data-theme="light"] .adm-glass-hero{
  background:linear-gradient(155deg, rgba(25,113,229,.10) 0%, rgba(255,255,255,.94) 55%, rgba(234,242,255,.95) 100%);
  border-color:rgba(191,219,254,.9);
}
.adm-seg{
  display:flex;
  gap:4px;
  padding:4px;
  border-radius:99px;
  background:var(--glass-seg);
  border:1px solid var(--glass-bdr);
  margin-bottom:14px;
  overflow-x:auto;
  scrollbar-width:none;
  -webkit-overflow-scrolling:touch;
}
.adm-seg button{
  flex:1 0 auto;
  background:transparent;
  color:var(--mut);
  border:0;
  border-radius:99px;
  padding:8px 12px;
  font-size:12.5px;
  font-weight:700;
  white-space:nowrap;
}
.adm-seg button.on{
  background:var(--glass-seg-on);
  color:var(--glass-seg-ink);
  box-shadow:0 3px 12px rgba(0,0,0,.18);
}
html[data-theme="light"] .adm-seg button.on{
  background:var(--g);
  color:#fff;
}
.adm-hero-top{
  display:flex;
  justify-content:space-between;
  align-items:flex-end;
  gap:12px;
  flex-wrap:wrap;
}
.adm-hero-val{
  font-size:clamp(28px,5vw,38px);
  font-weight:800;
  letter-spacing:-.02em;
  line-height:1.1;
  color:var(--r);
}
.adm-delta{
  font-size:12px;
  font-weight:700;
  color:var(--ok);
  display:inline-flex;
  align-items:center;
  gap:4px;
}
.adm-chart-wrap{
  margin-top:14px;
  position:relative;
}
.adm-chart-svg{
  width:100%;
  height:148px;
  display:block;
  overflow:visible;
}
.adm-axis{
  display:flex;
  justify-content:space-between;
  font-size:11px;
  color:var(--mut);
  margin-top:4px;
  padding:0 2px;
}
.adm-bars{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(40px,1fr));
  align-items:end;
  gap:6px;
  height:148px;
  padding-top:18px;
}
.adm-bar-col{
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:flex-end;
  height:100%;
  gap:5px;
  min-width:0;
}
.adm-bar-val{
  font-size:clamp(9.5px,2.2vw,11px);
  font-weight:700;
  color:var(--ink);
  max-width:100%;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
.adm-bar-fill{
  width:100%;
  max-width:46px;
  border-radius:10px 10px 4px 4px;
  background:linear-gradient(180deg, rgba(140,200,255,.55), rgba(37,137,255,.16));
  border-top:2px solid var(--g);
  transition:height .4s cubic-bezier(.16,1,.3,1);
  min-height:8px;
}
.adm-bar-fill.peak{
  background:linear-gradient(180deg, rgba(245,130,32,.78), rgba(245,130,32,.20));
  border-top-color:var(--ora,#F58220);
}
.adm-bar-lbl{
  font-size:clamp(9.5px,2.2vw,11px);
  color:var(--mut);
  max-width:100%;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
  text-align:center;
}
.adm-ops-list{
  display:grid;
  gap:10px;
  margin-top:8px;
}
.adm-ops-row{
  display:grid;
  gap:5px;
}
.adm-ops-head{
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:8px;
  font-size:13px;
}
.adm-prog{
  height:7px;
  border-radius:99px;
  background:var(--glass-seg);
  overflow:hidden;
}
.adm-prog i{
  display:block;
  height:100%;
  border-radius:99px;
  background:linear-gradient(90deg,var(--g),#8CC8FF);
}
.adm-prog.ora i{
  background:linear-gradient(90deg,var(--ora,#F58220),#FFB067);
}
.adm-stat-grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:10px;
  margin-bottom:12px;
}
@media(min-width:720px){
  .adm-stat-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
}
.adm-stat{
  background:var(--glass-bg);
  border:1px solid var(--glass-bdr);
  border-top:2px solid var(--glass-bdr);
  border-radius:18px;
  padding:14px;
  box-shadow:var(--glass-sh);
  min-width:0;
}
.adm-stat.is-pri{border-top-color:#2589FF}
.adm-stat.is-ok{border-top-color:#22C55E}
.adm-stat.is-ora{border-top-color:#F58220}
.adm-stat.is-purp{border-top-color:#8B5CF6}
.adm-stat-k{
  font-size:12px;
  color:var(--mut);
  font-weight:600;
}
.adm-stat-v{
  font-size:clamp(18px,3.2vw,22px);
  font-weight:800;
  margin:4px 0 2px;
  color:var(--r);
  line-height:1.15;
}
.adm-stat-s{
  font-size:12px;
  color:var(--mut);
  line-height:1.35;
}
.adm-vis-log{
  margin-top:12px;
  padding-top:10px;
  border-top:1px solid var(--glass-bdr);
  display:grid;
  gap:6px;
}
.adm-vis-row{
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:8px;
  flex-wrap:wrap;
  font-size:12.5px;
  padding:5px 8px;
  border-radius:10px;
  background:var(--glass-seg);
}
@media(hover:hover){
  .tw tbody tr:hover{background:rgba(37,137,255,.06)}
}
`;
  if (!document.getElementById('dm-glass')) {
    const st = document.createElement('style');
    st.id = 'dm-glass';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function buildDailySeries(orders) {
    const days = [];
    const now = new Date();
    for (let k = 6; k >= 0; k--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - k);
      const key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      const lbl = k === 0 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' });
      days.push({ key, lbl, sales: 0, count: 0 });
    }
    const map = new Map(days.map((x) => [x.key, x]));
    (orders || []).forEach((o) => {
      if (o.status === 'CANCELLED' || o.refunded) return;
      const d = new Date(o.createdAt);
      const key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      const slot = map.get(key);
      if (slot) {
        slot.sales += Number(o.total || 0);
        slot.count += 1;
      }
    });
    return days;
  }

  function fmtCompact(v) {
    const n = Math.round(Number(v) || 0);
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 10000) return Math.round(n / 1000) + 'k';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  function splineSvg(series) {
    const W = 520, H = 136, px = 14, py = 16;
    const vals = series.map((d) => d.sales);
    const maxV = Math.max(100, ...vals);
    const pts = series.map((d, i) => {
      const x = px + (i / Math.max(1, series.length - 1)) * (W - px * 2);
      const y = H - py - (d.sales / maxV) * (H - py * 2);
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, d };
    });
    let line = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const cx = Math.round(((p0.x + p1.x) / 2) * 10) / 10;
      line += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    const area = `${line} L ${pts[pts.length - 1].x} ${H - 6} L ${pts[0].x} ${H - 6} Z`;
    const grid = [0.22, 0.54, 0.86].map((f, idx) => {
      const y = Math.round(py + f * (H - py * 2));
      const tickV = Math.round(maxV * (1 - f));
      const tickLbl = idx < 2 ? `<text x="${W - px}" y="${y - 4}" text-anchor="end" fill="currentColor" fill-opacity=".42" font-size="9.5" font-weight="600">${fmtCompact(tickV)} ETB</text>` : '';
      return `<line x1="${px}" y1="${y}" x2="${W - px}" y2="${y}" stroke="currentColor" stroke-opacity=".11" stroke-dasharray="3 5"/>${tickLbl}`;
    }).join('');
    const dots = pts.map((p, idx) => {
      const last = idx === pts.length - 1;
      return `<circle cx="${p.x}" cy="${p.y}" r="${last ? 5.5 : 3}" fill="${last ? '#F58220' : '#8CC8FF'}" stroke="#fff" stroke-width="${last ? 2 : 1}" opacity="${p.d.sales > 0 || last ? 1 : .45}"/>`;
    }).join('');
    return `<div class="adm-chart-wrap"><svg class="adm-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="admAreaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2589FF" stop-opacity=".45"/><stop offset="100%" stop-color="#2589FF" stop-opacity="0"/></linearGradient></defs>
      ${grid}
      <path d="${area}" fill="url(#admAreaG)"/>
      <path d="${line}" fill="none" stroke="#2589FF" stroke-width="3" stroke-linecap="round"/>
      ${dots}
    </svg><div class="adm-axis">${series.map((d) => `<span>${esc(d.lbl)}</span>`).join('')}</div></div>`;
  }

  function breakdownBars(s) {
    const shops = (s.shops || []).slice(0, 6);
    if (!shops.length) {
      const stCounts = [
        { lbl: 'Confirmed', val: (S.adm || []).filter((o) => o.status === 'CONFIRMED').length },
        { lbl: 'Preparing', val: (S.adm || []).filter((o) => o.status === 'PREPARING').length },
        { lbl: 'Assigned', val: (S.adm || []).filter((o) => o.status === 'ASSIGNED').length },
        { lbl: 'On way', val: (S.adm || []).filter((o) => o.status === 'ON_THE_WAY').length },
        { lbl: 'Delivered', val: (S.adm || []).filter((o) => o.status === 'DELIVERED').length },
      ];
      const maxV = Math.max(1, ...stCounts.map((x) => x.val));
      return `<div class="adm-bars">${stCounts.map((x) => {
        const h = Math.max(10, Math.round((x.val / maxV) * 96));
        return `<div class="adm-bar-col"><span class="adm-bar-val">${x.val}</span><div class="adm-bar-fill${x.val === maxV && x.val > 0 ? ' peak' : ''}" style="height:${h}px"></div><span class="adm-bar-lbl">${esc(x.lbl)}</span></div>`;
      }).join('')}</div>`;
    }
    const maxS = Math.max(1, ...shops.map((x) => x.sales));
    return `<div class="adm-bars">${shops.map((x) => {
      const h = Math.max(12, Math.round((x.sales / maxS) * 96));
      const short = x.name.split(' ')[0];
      return `<div class="adm-bar-col" title="${esc(x.name)}: ${etb(x.sales)}"><span class="adm-bar-val">${fmtCompact(x.sales)}</span><div class="adm-bar-fill${x.sales === maxS ? ' peak' : ''}" style="height:${h}px"></div><span class="adm-bar-lbl">${esc(short)}</span></div>`;
    }).join('')}</div>`;
  }

  function opsBreakdown(s) {
    const drv = S.drv || [];
    const free = drv.filter((d) => d.status === 'AVAILABLE').length;
    const busy = drv.filter((d) => d.status === 'ON_DELIVERY').length;
    const liveShops = (S.mers || []).filter((m) => m.approved && m.active).length;
    const totalShops = (S.mers || []).length || 1;
    const delivRate = s.all.orders ? Math.round((s.all.delivered / s.all.orders) * 100) : 0;
    const row = (lbl, valTxt, pct, ora) => `<div class="adm-ops-row"><div class="adm-ops-head"><span>${lbl}</span><b class="adm-row-val">${valTxt}</b></div><div class="adm-prog${ora ? ' ora' : ''}"><i style="width:${Math.min(100, Math.max(4, pct))}%"></i></div></div>`;
    return `<div class="adm-ops-list">
      ${row('Order completion rate', delivRate + '% (' + s.all.delivered + '/' + s.all.orders + ')', delivRate, false)}
      ${row('Active restaurants & shops', liveShops + ' / ' + totalShops, Math.round((liveShops / totalShops) * 100), true)}
      ${row('Drivers online right now', (free + busy) + ' / ' + (drv.length || 0) + ' (' + free + ' free)', drv.length ? Math.round(((free + busy) / drv.length) * 100) : 0, false)}
    </div>`;
  }

  function fmtVisitAt(iso) {
    if (!iso) return 'No visits recorded yet';
    try {
      return new Date(iso).toLocaleString(undefined, {
        timeZone: 'Africa/Addis_Ababa',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }) + ' EAT';
    } catch {
      return String(iso).slice(0, 19).replace('T', ' ') + ' UTC';
    }
  }

  function recentVisitsHtml(v, limit) {
    const rec = Array.isArray(v && v.recent) ? v.recent.slice(0, limit || 8) : [];
    if (!rec.length) {
      return `<div class="adm-vis-log"><div class="mut" style="font-size:12.5px">No recent visits recorded yet.</div></div>`;
    }
    return `<div class="adm-vis-log">
      <div class="row"><b style="font-size:12.5px">Recent visits</b><span class="mut" style="font-size:12px">Last visit: ${esc(fmtVisitAt(v.lastVisitAt || rec[0].at))}</span></div>
      ${rec.map((item) => {
        const modeTxt = item && item.mode === 'app' ? 'Installed App' : 'Website';
        return `<div class="adm-vis-row"><span class="mono">${esc(fmtVisitAt(item && item.at))}</span><span class="pill" style="font-size:11px">${esc(modeTxt)}</span></div>`;
      }).join('')}
    </div>`;
  }

  function visitorBars(v) {
    const raw = (v && Array.isArray(v.daily) && v.daily.length) ? v.daily : [{ date: new Date().toISOString().slice(0, 10), visits: 0, unique: 0 }];
    let buckets = [];
    if (raw.length <= 14) {
      buckets = raw.map((d) => ({ lbl: String(d.date || '').slice(5), title: d.date, visits: d.visits || 0, unique: d.unique || 0 }));
    } else {
      const step = Math.ceil(raw.length / 10);
      for (let i = 0; i < raw.length; i += step) {
        const sl = raw.slice(i, i + step);
        const first = sl[0].date || '';
        const last = sl[sl.length - 1].date || '';
        buckets.push({
          lbl: String(first).slice(5),
          title: first + ' – ' + last,
          visits: sl.reduce((a, x) => a + (x.visits || 0), 0),
          unique: sl.reduce((a, x) => a + (x.unique || 0), 0),
        });
      }
    }
    const maxV = Math.max(1, ...buckets.map((d) => d.visits || 0));
    const visDays = S.admVisDays || 14;
    const rngBtns = `<div class="pills" style="margin:10px 0 4px">${[[7, '7d'], [14, '14d'], [30, '30d'], [180, '6m']].map(([n, t]) => `<button type="button" class="pill2 ${visDays === n ? 'on' : ''}" onclick="setAdmVisDays(${n})">${t}</button>`).join('')}</div>`;
    return rngBtns + `<div class="adm-bars">${buckets.map((d) => {
      const val = d.visits || 0;
      const h = Math.max(10, Math.round((val / maxV) * 96));
      return `<div class="adm-bar-col" title="${esc(d.title)}: ${d.unique || 0} unique / ${val} visits"><span class="adm-bar-val">${d.unique || 0}/${val}</span><div class="adm-bar-fill${val === maxV && val > 0 ? ' peak' : ''}" style="height:${h}px"></div><span class="adm-bar-lbl">${esc(d.lbl)}</span></div>`;
    }).join('')}</div>` + recentVisitsHtml(v, 10);
  }

  window.setAdmChart = function (m) {
    S.admChart = m;
    draw();
  };
  window.setAdmVisDays = function (n) {
    S.admVisDays = n;
    if (typeof gdReloadSection === 'function') gdReloadSection('admOver');
  };

  if (typeof statsPanel === 'function') {
    const _origStats = statsPanel;
    statsPanel = function () {
      const s = S.stats;
      if (!s) return _origStats();
      const mode = S.admChart || 'flow';
      const v = s.visitors || { todayUnique: 0, todayVisits: 0, totalUnique: 0, totalVisits: 0, webVisits: 0, appVisits: 0, daily: [] };
      const rngStats = s.filtered || s.all;
      const series = buildDailySeries(S.adm || []);
      const freeDrv = (S.drv || []).filter((d) => d.status === 'AVAILABLE').length;
      const liveShops = (S.mers || []).filter((m) => m.approved && m.active).length;
      const openCnt = (S.adm || []).filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
      const weekSales = series.reduce((a, x) => a + x.sales, 0);
      const visDays = S.admVisDays || 14;
      const heroTitle = mode === 'break' ? 'Sales by restaurant' : mode === 'ops' ? 'Live fleet & shop health' : mode === 'vis' ? `Website & app visitors (${visDays >= 180 ? '6 months' : visDays + ' days'})` : '7-day order volume & sales';
      const heroVal = mode === 'break' ? etb(rngStats.sales) : mode === 'ops' ? openCnt + ' active orders' : mode === 'vis' ? (v.totalUnique + ' unique visitors') : etb(weekSales || rngStats.sales);
      const heroSub = mode === 'break'
        ? `${etb(rngStats.commission)} commission earned`
        : mode === 'ops'
          ? `${freeDrv} drivers free · ${liveShops} shops open`
          : mode === 'vis'
            ? `${v.todayUnique} today (${v.todayVisits} visits) · ${v.webVisits || 0} web / ${v.appVisits || 0} app`
            : `${s.today.orders} orders today · ${rngStats.delivered} delivered in range`;

      const hero = `<div class="adm-glass-hero">
        <div class="adm-seg" role="tablist" aria-label="Analytics view">
          <button type="button" class="${mode === 'flow' ? 'on' : ''}" onclick="setAdmChart('flow')">Flow</button>
          <button type="button" class="${mode === 'break' ? 'on' : ''}" onclick="setAdmChart('break')">Breakdown</button>
          <button type="button" class="${mode === 'ops' ? 'on' : ''}" onclick="setAdmChart('ops')">Operations</button>
          <button type="button" class="${mode === 'vis' ? 'on' : ''}" onclick="setAdmChart('vis')">Visitors</button>
        </div>
        <div class="adm-hero-top">
          <div>
            <div class="mut">${heroTitle}</div>
            <div class="adm-hero-val">${heroVal}</div>
          </div>
          <span class="adm-delta">${heroSub}</span>
        </div>
        ${mode === 'break' ? breakdownBars(s) : mode === 'ops' ? opsBreakdown(s) : mode === 'vis' ? visitorBars(v) : splineSvg(series)}
      </div><!--/adm-hero-->`;

      const visBanner = `<div class="card">
        <div class="row" style="margin-bottom:8px">
          <div>
            <b>Website &amp; App Visitors</b>
            <div class="mut" style="font-size:12px">Last visited: ${esc(fmtVisitAt(v.lastVisitAt))}</div>
          </div>
          <button type="button" class="alt" style="min-height:30px;padding:3px 10px;font-size:12px" onclick="setAdmChart('vis')">View visitor chart</button>
        </div>
        <div class="adm-stat-grid" style="margin-bottom:0">
          <div class="adm-stat is-pri"><div class="adm-stat-k">Visitors today</div><div class="adm-stat-v">${v.todayUnique}</div><div class="adm-stat-s">${v.todayVisits} visits today</div></div>
          <div class="adm-stat is-ok"><div class="adm-stat-k">Total unique</div><div class="adm-stat-v">${v.totalUnique}</div><div class="adm-stat-s">${v.totalVisits} all-time</div></div>
          <div class="adm-stat is-ora"><div class="adm-stat-k">Website</div><div class="adm-stat-v">${v.webVisits || 0}</div><div class="adm-stat-s">Desktop &amp; mobile web</div></div>
          <div class="adm-stat is-purp"><div class="adm-stat-k">Installed app</div><div class="adm-stat-v">${v.appVisits || 0}</div><div class="adm-stat-s">PWA &amp; Android</div></div>
        </div>
        ${recentVisitsHtml(v, 5)}
      </div>`;

      const grid = `<div class="adm-stat-grid">
        <div class="adm-stat is-pri"><div class="adm-stat-k">Orders today</div><div class="adm-stat-v">${s.today.orders}</div><div class="adm-stat-s">${etb(s.today.sales)} sales</div></div>
        <div class="adm-stat is-ok"><div class="adm-stat-k">Orders (selected range)</div><div class="adm-stat-v">${rngStats.orders}</div><div class="adm-stat-s">${rngStats.delivered} delivered · ${etb(rngStats.sales)}</div></div>
        <div class="adm-stat is-ora"><div class="adm-stat-k">Commission</div><div class="adm-stat-v">${etb(rngStats.commission)}</div><div class="adm-stat-s">${etb(s.today.commission)} today</div></div>
        <div class="adm-stat is-purp"><div class="adm-stat-k">Driver earnings</div><div class="adm-stat-v">${etb(rngStats.driverPay)}</div><div class="adm-stat-s">${liveShops}/${(S.mers || []).length} live · ${freeDrv} free riders</div></div>
      </div>`;

      const allOrd = S.adm || [];
      const tgOrd = allOrd.filter((o) => String(o.deliveryNote || '').startsWith('[Telegram Bot]')).length;
      const phOrd = allOrd.filter((o) => String(o.deliveryNote || '').startsWith('[Phone Call]')).length;
      const webOrd = Math.max(0, allOrd.length - tgOrd - phOrd);
      const totCh = Math.max(1, allOrd.length);
      const waitDisp = allOrd.filter((o) => ['CONFIRMED', 'PREPARING'].includes(o.status) && !o.driver).length;
      const pendMenu = (S.appr || []).length;
      const chRow = (lbl, n, ora) => `<div class="adm-ops-row"><div class="adm-ops-head"><span>${lbl}</span><b class="adm-row-val">${n} (${Math.round((n / totCh) * 100)}%)</b></div><div class="adm-prog${ora ? ' ora' : ''}"><i style="width:${n ? Math.max(6, Math.round((n / totCh) * 100)) : 0}%"></i></div></div>`;

      const channels = `<div class="card">
        <div class="row" style="margin-bottom:8px">
          <b>Order channels &amp; live queue</b>
          <span class="mut">${allOrd.length} total</span>
        </div>
        <div class="adm-ops-list">
          ${chRow('App &amp; Web orders', webOrd, false)}
          ${chRow('Telegram Bot (@GoDeliveryEtBot)', tgOrd, true)}
          ${chRow('Phone Call Orders', phOrd, false)}
        </div>
        ${(waitDisp || pendMenu) ? `<div class="row" style="justify-content:flex-start;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid var(--line)">
          ${waitDisp ? `<button type="button" class="alt" onclick="S.atab='ord';S.admOrdF='need';draw();scrollTo(0,0)">${waitDisp} waiting dispatch</button>` : ''}
          ${pendMenu ? `<button type="button" class="alt" onclick="S.atab='res';draw();scrollTo(0,0)">${pendMenu} menu approvals</button>` : ''}
        </div>` : ''}
      </div>`;

      const rngBar = typeof gdRangeBarHtml === 'function' ? gdRangeBarHtml('admOver') : '';
      const orig = _origStats();
      const drvIdx = orig.indexOf('<h3');
      const rest = drvIdx >= 0 ? orig.slice(drvIdx) : orig;
      return `<div class="adm-sec-hd"><div><h2 style="margin:0">Executive Analytics</h2><div class="mut">Revenue velocity, live fleet health &amp; visitor insights</div></div></div>` + rngBar + hero + grid + `<div class="adm-split-2">` + visBanner + channels + `</div>` + rest;
    };
  }
  draw();
})();
