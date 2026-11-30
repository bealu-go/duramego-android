/* landing.js - Clean public website layout, live Durame preview, FAQ, Partner info,
   Contact & Social Channels (Instagram, Telegram, Facebook, X/Twitter, TikTok),
   Coverage & Fee Estimator, and Legal modals.
   Remove <script src="landing.js"></script> from index.html to restore the previous start screen cleanly. */
(function () {
  const SOCIAL = {
    instagram: 'https://instagram.com/godeliveryet',
    telegramChannel: 'https://t.me/godeliveryet',
    facebook: 'https://facebook.com/godeliveryet',
    twitter: 'https://x.com/godeliveryet',
    tiktok: 'https://tiktok.com/@godeliveryet',
    email: 'info@godeliveryet.com',
    phones: ['0983058537', '0986635784']
  };

  const css = `
/* Scoped website layout & visual system */
body.dm-web-on{
  --acc:#F25C19;
  --acc-h:#DC4B0D;
  --acc-soft:rgba(242,92,25,.12);
  --acc-bdr:rgba(242,92,25,.28);
  --w-bg:#0A101F;
  --w-surf:#111A2E;
  --w-surf2:#17223B;
  --w-ink:#F1F5F9;
  --w-mut:#94A3B8;
  --w-bdr:rgba(148,163,184,.16);
  --w-sh:0 16px 40px rgba(2,6,23,.36);
}
html[data-theme="light"] body.dm-web-on{
  --acc:#F25C19;
  --acc-h:#DC4B0D;
  --acc-soft:rgba(242,92,25,.10);
  --acc-bdr:rgba(242,92,25,.24);
  --w-bg:#FFFFFF;
  --w-surf:#F8FAFC;
  --w-surf2:#F1F5F9;
  --w-ink:#0F172A;
  --w-mut:#475569;
  --w-bdr:rgba(15,23,42,.10);
  --w-sh:0 16px 40px rgba(15,23,42,.08);
}
body.dm-web-on{background:var(--w-bg);color:var(--w-ink)}
body.dm-web-on main{max-width:1200px;padding:0 20px 0}
body.dm-web-on .top,body.dm-web-on #ver{display:none!important}
body.dm-web-on #app{padding-top:0}

/* 3-zone Website Top Bar */
.dm-navwrap{position:sticky;top:0;z-index:30;background:rgba(10,16,31,.88);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--w-bdr);margin:0 -20px;padding:0 20px}
html[data-theme="light"] body.dm-web-on .dm-navwrap{background:rgba(255,255,255,.92)}
.dm-nav{max-width:1160px;margin:0 auto;height:64px;display:flex;align-items:center;justify-content:space-between;gap:32px}
.dm-brand-row{display:flex;align-items:center;gap:10px;min-width:0;flex-shrink:0}
.dm-mmenu{display:inline-grid;place-items:center;width:40px;height:40px;min-height:40px;padding:0;border-radius:10px;background:transparent;color:var(--w-ink);border:1px solid var(--w-bdr)}
.dm-brand{display:inline-flex;align-items:center;gap:10px;font-family:var(--font-disp);font-weight:800;font-size:18px;letter-spacing:-.02em;color:var(--w-ink);text-decoration:none;white-space:nowrap;flex-shrink:0}
.dm-brand img{width:30px;height:30px;border-radius:8px;flex:none}
.dm-links{display:none;align-items:center;gap:24px}
.dm-links a{font-size:14px;font-weight:600;color:var(--w-mut);text-decoration:none;white-space:nowrap;flex-shrink:0;transition:color .16s ease}
.dm-links a:hover{color:var(--acc);text-decoration:none}
.dm-nav-cta{background:var(--acc);color:#fff;border:0;border-radius:10px;padding:9px 18px;min-height:40px;font-size:14px;font-weight:700;white-space:nowrap;flex-shrink:0;box-shadow:0 6px 18px rgba(242,92,25,.28)}
.dm-nav-cta:hover{background:var(--acc-h)}
@media(min-width:860px){.dm-links{display:flex}}
@media(max-width:720px){.dm-nav{height:56px;gap:12px}}

/* Hero Section */
.dm-hero{display:grid;grid-template-columns:1fr;gap:32px;align-items:stretch;padding:34px 0 42px}
@media(min-width:940px){.dm-hero{grid-template-columns:1.1fr .9fr;gap:48px;padding:52px 0 56px}}
.dm-hero-copy{display:flex;flex-direction:column;justify-content:center;align-items:flex-start}
.dm-kicker{font-size:13px;font-weight:700;color:var(--acc);margin-bottom:12px;letter-spacing:.01em}
.dm-h1{font-family:var(--font-disp);font-size:clamp(34px,4.4vw,54px);line-height:1.06;letter-spacing:-.03em;margin:0 0 16px;color:var(--w-ink);text-wrap:balance;max-width:16ch}
.dm-lead{font-size:17px;line-height:1.6;color:var(--w-mut);max-width:52ch;margin:0 0 24px}
.dm-cta-row{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:20px}
.dm-btn-pri{background:var(--acc);color:#fff;border:0;border-radius:12px;padding:13px 24px;min-height:48px;font-size:15px;font-weight:700;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;box-shadow:0 10px 24px rgba(242,92,25,.28)}
.dm-btn-pri:hover{background:var(--acc-h)}
.dm-btn-sec{background:var(--w-surf);color:var(--w-ink);border:1px solid var(--w-bdr);border-radius:12px;padding:12px 20px;min-height:48px;font-size:15px;font-weight:700;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;text-decoration:none}
.dm-btn-sec:hover{border-color:var(--acc);text-decoration:none}
.dm-trust{font-size:13px;color:var(--w-mut);display:flex;flex-wrap:wrap;gap:8px;align-items:center}

/* Live App Phone Showcase */
.dm-phone-col{display:flex;justify-content:center;align-items:center}
.dm-phone{width:100%;max-width:390px;background:var(--w-surf);border:1px solid var(--w-bdr);border-radius:28px;padding:16px;box-shadow:var(--w-sh);position:relative}
.dm-phone-top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px}
.dm-phone-title{font-family:var(--font-disp);font-weight:800;font-size:15px;color:var(--w-ink)}
.dm-phone-loc{font-size:12px;color:var(--w-mut)}
.dm-phone-cats{display:flex;gap:6px;overflow-x:auto;padding-bottom:8px;scrollbar-width:none}
.dm-pcat{background:var(--w-bg);color:var(--w-mut);border:1px solid var(--w-bdr);border-radius:10px;padding:6px 11px;min-height:32px;font-size:12px;font-weight:700;white-space:nowrap;flex-shrink:0}
.dm-pcat.on{background:var(--acc);color:#fff;border-color:var(--acc)}
.dm-phone-banner{background:linear-gradient(135deg,#F25C19,#D9381E);color:#fff;border-radius:16px;padding:14px 16px;margin:6px 0 12px}
.dm-phone-banner b{display:block;font-family:var(--font-disp);font-size:16px;margin-bottom:2px}
.dm-phone-banner span{font-size:12px;opacity:.92}
.dm-phone-list{display:grid;gap:8px}
.dm-pshop{display:flex;align-items:center;gap:11px;background:var(--w-bg);border:1px solid var(--w-bdr);border-radius:14px;padding:9px;cursor:pointer;text-align:left;width:100%;color:var(--w-ink);transition:border-color .16s ease,transform .16s var(--ease)}
.dm-pshop:hover{border-color:var(--acc);transform:translateY(-1px)}
.dm-pshop-img{width:48px;height:48px;border-radius:11px;overflow:hidden;position:relative;display:grid;place-items:center;flex:none;background:var(--w-surf2)}
.dm-pshop-img img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.dm-pshop-tx{flex:1;min-width:0}
.dm-pshop-tx b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-pshop-tx span{font-size:12px;color:var(--w-mut)}

/* Highlight Impact Strip */
.dm-band{background:linear-gradient(110deg,#EA580C 0%,#F25C19 52%,#D9381E 100%);color:#fff;border-radius:22px;padding:24px 22px;margin:8px 0 44px;display:grid;grid-template-columns:repeat(2,1fr);gap:18px;box-shadow:0 16px 36px rgba(242,92,25,.24)}
@media(min-width:860px){.dm-band{grid-template-columns:repeat(5,1fr);padding:28px 32px}}
.dm-band-it{text-align:center}
.dm-band-v{font-family:var(--font-disp);font-size:clamp(22px,2.8vw,30px);font-weight:800;font-variant-numeric:tabular-nums;line-height:1.15}
.dm-band-k{font-size:12px;font-weight:600;opacity:.92;margin-top:4px}

/* Sections */
.dm-sec{padding:36px 0}
.dm-sec-hd{text-align:center;max-width:640px;margin:0 auto 28px}
.dm-sec-ey{font-size:12px;font-weight:700;color:var(--acc);margin-bottom:6px;letter-spacing:.02em}
.dm-sec-hd h2{font-family:var(--font-disp);font-size:clamp(24px,3.2vw,36px);margin:0 0 8px;color:var(--w-ink);text-wrap:balance}
.dm-sec-hd p{margin:0;color:var(--w-mut);font-size:15px;line-height:1.6}

.dm-grid4{display:grid;grid-template-columns:1fr;gap:14px}
@media(min-width:640px){.dm-grid4{grid-template-columns:repeat(2,1fr)}}
@media(min-width:1020px){.dm-grid4{grid-template-columns:repeat(4,1fr)}}
.dm-grid3{display:grid;grid-template-columns:1fr;gap:16px}
@media(min-width:760px){.dm-grid3{grid-template-columns:repeat(3,1fr)}}
.dm-grid2{display:grid;grid-template-columns:1fr;gap:20px}
@media(min-width:860px){.dm-grid2{grid-template-columns:repeat(2,1fr)}}

.dm-wcard{background:var(--w-surf);border:1px solid var(--w-bdr);border-radius:18px;padding:20px;display:flex;flex-direction:column;gap:10px;transition:border-color .18s ease,transform .18s var(--ease)}
.dm-wcard:hover{border-color:var(--acc-bdr);transform:translateY(-2px)}
.dm-wcard.click{cursor:pointer;text-align:left}
.dm-icobox{width:44px;height:44px;border-radius:12px;background:var(--acc-soft);color:var(--acc);display:grid;place-items:center;flex:none}
.dm-wcard h3{margin:0;font-size:17px;color:var(--w-ink)}
.dm-wcard p{margin:0;font-size:14px;color:var(--w-mut);line-height:1.55}
.dm-wcard .dm-act{margin-top:auto;padding-top:6px;font-size:13px;font-weight:700;color:var(--acc);display:inline-flex;align-items:center;gap:6px;background:none;border:0;padding-left:0;min-height:auto;justify-content:flex-start}

.dm-cat-thumb{height:110px;border-radius:12px;overflow:hidden;position:relative;background:var(--w-surf2);margin-bottom:4px}
.dm-cat-thumb img{width:100%;height:100%;object-fit:cover;display:block}

/* Steps */
.dm-stepnum{font-family:var(--font-mono);font-size:13px;font-weight:700;color:var(--acc)}

/* Live Coverage Estimator */
.dm-est{background:var(--w-surf);border:1px solid var(--w-bdr);border-radius:20px;padding:22px;display:grid;grid-template-columns:1fr;gap:20px;align-items:center}
@media(min-width:860px){.dm-est{grid-template-columns:1.1fr .9fr;padding:28px}}
.dm-spots{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.dm-spot{background:var(--w-bg);color:var(--w-ink);border:1px solid var(--w-bdr);border-radius:10px;padding:8px 13px;min-height:38px;font-size:13px;font-weight:600}
.dm-spot.on{background:var(--acc);color:#fff;border-color:var(--acc)}
.dm-est-res{background:var(--w-bg);border:1px solid var(--w-bdr);border-radius:16px;padding:18px}

/* Partner Split */
.dm-partner-box{background:var(--w-surf);border:1px solid var(--w-bdr);border-radius:22px;padding:24px;display:grid;grid-template-columns:1fr;gap:24px}
@media(min-width:860px){.dm-partner-box{grid-template-columns:1fr 1fr;padding:32px}}
.dm-chk{display:grid;gap:10px;margin:12px 0 0;padding:0;list-style:none}
.dm-chk li{display:flex;align-items:flex-start;gap:10px;font-size:14px;color:var(--w-mut)}
.dm-chk li span.ck{color:var(--acc);flex:none;margin-top:2px}

/* FAQ Accordion */
.dm-faq{max-width:820px;margin:0 auto;display:grid;gap:10px}
.dm-fitem{background:var(--w-surf);border:1px solid var(--w-bdr);border-radius:14px;overflow:hidden}
.dm-fq{width:100%;background:transparent;color:var(--w-ink);border:0;padding:16px 18px;min-height:52px;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;font-size:15px;font-weight:700;border-radius:0}
.dm-fq:hover{background:var(--w-surf2);filter:none}
.dm-fq-ico{color:var(--acc);font-size:20px;line-height:1;flex:none}
.dm-fa{padding:0 18px 16px;font-size:14px;color:var(--w-mut);line-height:1.6}

/* Contact & Socials */
.dm-cinfo{display:grid;gap:12px}
.dm-crow{display:flex;align-items:center;gap:14px;background:var(--w-surf);border:1px solid var(--w-bdr);border-radius:16px;padding:14px 16px;text-decoration:none;color:var(--w-ink)}
.dm-crow:hover{border-color:var(--acc);text-decoration:none}
.dm-cform{background:var(--w-surf);border:1px solid var(--w-bdr);border-radius:20px;padding:22px}
.dm-cform label{display:block;font-size:13px;font-weight:700;margin:12px 0 4px;color:var(--w-ink)}
.dm-cform input,.dm-cform select,.dm-cform textarea{width:100%;background:var(--w-bg);border:1px solid var(--w-bdr);color:var(--w-ink);border-radius:11px;padding:10px 13px}
.dm-socials{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px}
.dm-soc{width:44px;height:44px;border-radius:12px;background:var(--w-surf2);border:1px solid var(--w-bdr);color:var(--w-ink);display:inline-grid;place-items:center;text-decoration:none;transition:transform .16s var(--ease),border-color .16s ease,color .16s ease}
.dm-soc:hover{border-color:var(--acc);color:var(--acc);transform:translateY(-2px);text-decoration:none}

/* Footer */
.dm-footer{background:#0B1120;color:#CBD5E1;margin:48px -20px 0;padding:44px 20px 26px;border-top:1px solid rgba(148,163,184,.16)}
.dm-fgrid{max-width:1160px;margin:0 auto;display:grid;grid-template-columns:1fr;gap:28px}
@media(min-width:760px){.dm-fgrid{grid-template-columns:1.5fr 1fr 1fr 1.2fr}}
.dm-footer h4{margin:0 0 12px;font-size:13px;font-weight:800;letter-spacing:.03em;color:#fff}
.dm-flist{display:grid;gap:8px}
.dm-flist a,.dm-flist button{background:none;border:0;padding:0;min-height:auto;color:#94A3B8;font-size:14px;font-weight:500;text-align:left;text-decoration:none;justify-content:flex-start}
.dm-flist a:hover,.dm-flist button:hover{color:#fff;text-decoration:underline;filter:none}
.dm-fbot{max-width:1160px;margin:28px auto 0;padding-top:18px;border-top:1px solid rgba(148,163,184,.14);display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;font-size:13px;color:#94A3B8}
.dm-flegal{display:flex;flex-wrap:wrap;gap:16px}
.dm-flegal button{background:none;border:0;padding:0;min-height:auto;color:#94A3B8;font-size:13px;font-weight:500}
.dm-flegal button:hover{color:#fff;text-decoration:underline;filter:none}
.dm-footer .dm-soc{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.12);color:#E2E8F0}
.dm-footer .dm-soc:hover{border-color:#F25C19;color:#F25C19}
`;

  if (!document.getElementById('dm-landing-css')) {
    const st = document.createElement('style');
    st.id = 'dm-landing-css';
    st.textContent = css;
    document.head.appendChild(st);
  }

  Object.assign(AM, {
    'Services': 'አገልግሎቶች',
    'How It Works': 'እንዴት ይሰራል',
    'Partner': 'አጋር',
    'Contact': 'ያግኙን',
    'Order Now': 'አሁን ይዘዙ',
    'Food, Grocery & Local Delivery in Durame.': 'ምግብ፣ ግሮሰሪ እና የአካባቢ ማድረስ በዱራሜ።',
    'Order fresh meals, groceries, compact construction supplies, and local retail straight to your door — via web app, Android app, or Telegram.': 'ትኩስ ምግብ፣ ግሮሰሪ፣ አነስተኛ የግንባታ ዕቃዎች እና የአካባቢ ሱቆችን በድር መተግበሪያ፣ በአንድሮይድ ወይም በቴሌግራም በቀጥታ ወደ በርዎ ይዘዙ።',
    'Live across Durame · Kembata Zone, Ethiopia': 'በዱራሜ በቀጥታ ስራ ላይ · ከምባታ ዞን፣ ኢትዮጵያ',
    'What We Deliver': 'የምናደርሳቸው አገልግሎቶች',
    'One Platform, Every Need': 'አንድ መድረክ፣ ለሁሉም ፍላጎት',
    'Check Coverage & Delivery Fee': 'የማድረሻ ክልልና ክፍያ ይፈትሹ',
    'Common Questions': 'የተለመዱ ጥያቄዎች',
    'Contact & Social Channels': 'አድራሻና ማህበራዊ ገጾች',
    'About, Contact & Socials': 'ስለ እኛ፣ አድራሻና ማህበራዊ ገጾች'
  });

  const SOC_ICO = {
    instagram: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>',
    twitter: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l16 16M20 4L4 20"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></svg>'
  };

  function socialLinksHtml() {
    const items = [
      ['Instagram', SOCIAL.instagram, SOC_ICO.instagram],
      ['Telegram Channel', SOCIAL.telegramChannel, SOC_ICO.telegram],
      ['Facebook', SOCIAL.facebook, SOC_ICO.facebook],
      ['X (Twitter)', SOCIAL.twitter, SOC_ICO.twitter],
      ['TikTok', SOCIAL.tiktok, SOC_ICO.tiktok]
    ];
    return `<div class="dm-socials">${items.map(([lbl, href, svg]) =>
      `<a class="dm-soc" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(lbl)}" title="${esc(lbl)}">${svg}</a>`
    ).join('')}</div>`;
  }

  const FAQS = [
    ['How fast is delivery in Durame?', 'Orders from approved local restaurants and shops across Durame are assigned automatically to nearby online riders, with live OpenStreetMap tracking from pickup to your doorstep.'],
    ['How do I pay for my order?', 'Cash on Delivery is active across Durame today. Digital checkout via Telebirr, CBE Birr, and bank transfer (Chapa) is planned next as we expand.'],
    ['What is the 4-digit Delivery PIN?', 'Every order generates a private 4-digit PIN on your tracking screen. Share it with your rider at handover so deliveries are always confirmed securely.'],
    ['How long does partner shop approval take?', 'Submit your shop details, menu, and Durame location in minutes. Our local team verifies new partner shops before they go live — usually within 1–2 business days.'],
    ['What is the merchant commission and payout schedule?', 'Commission is transparent (typically 5–10% depending on business type) with no hidden fees. Our rider fleet handles pickup and delivery, and settlements are tracked cleanly per order.'],
    ['Which areas do you deliver to?', 'We deliver within a 10+ km radius across Durame (Durame Center, Unity Square, Commercial Street, Stadium Road, Bus Station Road, and surrounding neighborhoods). Hawassa, Wolaita Sodo, Hosaena, Halaba, and Addis Ababa are coming next.']
  ];

  const LAND_SPOTS = [
    { name: 'Durame Center', lat: 7.2360, lon: 37.9020 },
    { name: 'Unity Square', lat: 7.2363, lon: 37.9024 },
    { name: 'Commercial Street', lat: 7.2348, lon: 37.9012 },
    { name: 'Stadium Road', lat: 7.2377, lon: 37.9039 },
    { name: 'Bus Station Road', lat: 7.2389, lon: 37.9012 }
  ];

  function isWebsiteMode() {
    return typeof standalone === 'function' && !standalone() && (S.gate === 'webinfo' || (!S.tok && S.gate === 'loc'));
  }

  window.openContactDlg = function () {
    closeDlg();
    const botHref = typeof tgBotHref === 'function' ? tgBotHref() : '';
    const botUser = (S.tgBot && S.tgBot.botUsername) || 'GoDeliveryEtBot';
    const d = document.createElement('div');
    d.id = 'dlg';
    d.className = 'dlg';
    d.innerHTML = `<div class="dbox" role="dialog" aria-modal="true" style="max-width:460px;max-height:88vh;overflow:auto">
      <div class="row"><h3 style="margin:0">${esc(L('Contact & Social Channels'))}</h3><button type="button" class="alt" style="min-height:34px;padding:4px 10px" onclick="closeDlg()">✕</button></div>
      <p class="mut" style="margin:6px 0 12px">Durame, Kembata Zone, Ethiopia · Daily 7:30 AM – 10:00 PM</p>
      <div style="display:grid;gap:8px">
        <a class="btn" href="tel:${SOCIAL.phones[0]}">${ico('headphones', 16, 'si')}Call ${SOCIAL.phones[0]}</a>
        <a class="btn alt" href="tel:${SOCIAL.phones[1]}">${ico('headphones', 16, 'si')}Call ${SOCIAL.phones[1]}</a>
        <a class="btn alt" href="${esc(botHref || SOCIAL.telegramChannel)}" target="_blank" rel="noopener noreferrer">${ico('send', 16, 'si')}Telegram (@${esc(botUser)})</a>
        <a class="btn alt" href="mailto:${esc(SOCIAL.email)}">${ico('note', 16, 'si')}${esc(SOCIAL.email)}</a>
      </div>
      <div style="margin-top:14px">
        <b style="font-size:13px">Social Channels</b>
        ${socialLinksHtml()}
      </div>
      <div class="btns"><button type="button" onclick="closeDlg()">${esc(L('Close'))}</button></div>
    </div>`;
    d.addEventListener('click', e => { if (e.target === d) closeDlg(); });
    document.body.append(d);
  };

  async function ensurePreviewMerchants() {
    if (S._landMerchantsTried || (S.merchants && S.merchants.length)) return;
    S._landMerchantsTried = true;
    try {
      const list = await api('/merchants?cityId=1');
      if (Array.isArray(list) && list.length) {
        S.merchants = list;
        if (isWebsiteMode()) draw();
      }
    } catch {}
  }

  window.landSetCat = function (cat) {
    S.landCat = cat;
    draw();
  };

  window.landToggleFaq = function (idx) {
    S.landFaq = S.landFaq === idx ? -1 : idx;
    draw();
  };

  window.landScroll = function (id) {
    if (S.gate !== 'loc' && S.gate !== 'webinfo') {
      S.gate = 'webinfo';
      draw();
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  window.landBrowseCategory = function (cat) {
    S.cat = cat || 'All';
    S.observe = true;
    observeDurame();
  };

  window.landOpenShop = async function (id) {
    await observeDurame();
    openShop(id);
  };

  window.landPickSpot = function (idx) {
    const sp = LAND_SPOTS[idx];
    if (!sp) return;
    S.landSpot = idx;
    S.landEstGps = null;
    draw();
  };

  window.landCheckGps = function () {
    if (!navigator.geolocation) return toast(L('Location was blocked.'));
    S.landEstBusy = true;
    draw();
    getPos().then(async p => {
      const lat = p.coords.latitude, lon = p.coords.longitude;
      try {
        const r = await api(`/cities/resolve?lat=${lat}&lon=${lon}`);
        S.landEstGps = { lat, lon, res: r };
      } catch {
        S.landEstGps = { lat, lon, res: null };
      }
      S.landEstBusy = false;
      draw();
    }).catch(() => {
      S.landEstBusy = false;
      toast(L('Location was blocked.'));
      draw();
    });
  };

  window.landOpenLegal = function (kind) {
    const body = kind === 'privacy'
      ? 'We collect only the phone number, name, and Durame delivery coordinates needed to confirm orders, send OTP codes via Telegram, and dispatch riders. Your data is never sold to third parties.'
      : kind === 'prohibited'
        ? 'Riders operate primarily on motorbikes across Durame. Prohibited or oversized items include hazardous chemicals, illegal goods, bulk cement/rebar, and fragile uncovered liquids.'
        : 'Orders placed through GO DELIVERY (DURAMEGO) are fulfilled by local Durame shops and verified riders. Please confirm your 4-digit Delivery PIN upon handover and pay the exact ETB total shown at checkout.';
    const title = kind === 'privacy' ? 'Privacy Policy' : kind === 'prohibited' ? 'Prohibited Items' : 'Terms of Service';
    pop(body, title);
  };

  window.landSendInquiry = function (ev) {
    if (ev) ev.preventDefault();
    const nm = ($('#cf_name') && $('#cf_name').value || '').trim();
    const phn = ph(($('#cf_phone') && $('#cf_phone').value || '').trim());
    const topic = ($('#cf_topic') && $('#cf_topic').value) || 'Customer Support';
    const msg = ($('#cf_msg') && $('#cf_msg').value || '').trim();
    const err = $('#cf_err');
    if (nm.length < 2) { if (err) err.textContent = 'Please enter your name (2+ characters).'; return; }
    if (!/^\d{9,15}$/.test(phn)) { if (err) err.textContent = 'Enter a valid Ethiopian phone number (e.g. 09XXXXXXXX).'; return; }
    if (msg.length < 4) { if (err) err.textContent = 'Please write a short message.'; return; }
    if (err) err.textContent = '';
    const summary = `[${topic}] ${nm} (${phn}): ${msg}`;
    S.landSentMsg = summary;
    draw();
  };

  function havKm(aLat, aLon, bLat, bLon) {
    const R = 6371, r = Math.PI / 180;
    const d1 = (bLat - aLat) * r, d2 = (bLon - aLon) * r;
    const x = Math.sin(d1 / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(d2 / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  function renderPhonePreview() {
    const all = S.merchants || [];
    const cat = S.landCat || 'All';
    const shown = (cat === 'All' ? all : all.filter(m => m.vertical === cat)).slice(0, 3);
    const cats = [['All', 'All'], ['Food', 'Food'], ['Grocery', 'Grocery'], ['Construction Material', 'Tools'], ['Local Retail', 'Retail']];
    const fallback = [
      { id: 0, name: 'Kambata Kitchen', vertical: 'Food', address: 'Durame Center', img: IMG.k },
      { id: 0, name: 'Green Valley Grocer', vertical: 'Grocery', address: 'Unity Square', img: IMG.g },
      { id: 0, name: 'Hambericho Hardware', vertical: 'Construction Material', address: 'Commercial St', img: IMG.p }
    ];
    const rows = shown.length ? shown : fallback;

    return `<div class="dm-phone">
      <div class="dm-phone-top">
        <div>
          <div class="dm-phone-title">GO DELIVERY</div>
          <div class="dm-phone-loc">${ico('pin', 12, 'si m0')} Durame · 10+ km Zone</div>
        </div>
        <button type="button" class="dm-pcat on" onclick="observeDurame()">Live Menu</button>
      </div>
      <div class="dm-phone-cats">
        ${cats.map(([k, lbl]) => `<button type="button" class="dm-pcat ${cat === k ? 'on' : ''}" onclick="landSetCat('${k}')">${esc(lbl)}</button>`).join('')}
      </div>
      <div class="dm-phone-banner">
        <b>From ETB 25 Delivery</b>
        <span>Real-time rider map · 4-digit handover PIN</span>
      </div>
      <div class="dm-phone-list">
        ${rows.map(m => {
          const im = m.img || (typeof shopImg === 'function' ? shopImg(m) : '');
          const act = m.id ? `landOpenShop(${m.id})` : 'observeDurame()';
          return `<button type="button" class="dm-pshop" onclick="${act}">
            <span class="dm-pshop-img">${im ? `<img src="${esc(im)}" alt="${esc(m.name)}" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ico('utensils', 18)}</span>
            <span class="dm-pshop-tx">
              <b>${esc(m.name)}</b>
              <span>${esc(L(m.vertical))}${m.address ? ' · ' + esc(m.address) : ''}</span>
            </span>
            <span style="font-size:12px;font-weight:700;color:var(--acc);white-space:nowrap">Open →</span>
          </button>`;
        }).join('')}
      </div>
    </div>`;
  }

  function renderEstimator() {
    const idx = typeof S.landSpot === 'number' ? S.landSpot : 0;
    const gps = S.landEstGps;
    const pt = gps ? { name: 'Your GPS Location', lat: gps.lat, lon: gps.lon } : LAND_SPOTS[idx];
    const distCenter = havKm(7.2333, 37.9000, pt.lat, pt.lon);
    const sampleShop = (S.merchants && S.merchants[0]) || { name: 'Durame Center Kitchen', lat: 7.2360, lon: 37.9020, zone: { baseFee: 25, maxRadiusKm: 10 } };
    const dKm = havKm(sampleShop.lat, sampleShop.lon, pt.lat, pt.lon);
    const inZone = gps && gps.res ? gps.res.status === 'LIVE' : (distCenter <= 10 && dKm <= 10);
    const estFee = 25 + Math.ceil(Math.max(0, dKm - 1)) * 10;

    return `<div class="dm-est" id="dm-coverage">
      <div>
        <div class="dm-sec-ey">${esc(L('Check Coverage & Delivery Fee'))}</div>
        <h3 style="margin:0 0 8px;font-size:22px;color:var(--w-ink)">See if your Durame neighborhood is covered</h3>
        <p style="margin:0;font-size:14px;color:var(--w-mut);line-height:1.6">Pick a Durame landmark below or test your live phone GPS. Pricing starts at <b>ETB 25</b> for the first km, plus ETB 10 per extra km.</p>
        <div class="dm-spots">
          ${LAND_SPOTS.map((s, i) => `<button type="button" class="dm-spot ${!gps && idx === i ? 'on' : ''}" onclick="landPickSpot(${i})">${esc(s.name)}</button>`).join('')}
          <button type="button" class="dm-spot ${gps ? 'on' : ''}" onclick="landCheckGps()" ${S.landEstBusy ? 'disabled' : ''}>${ico('pin', 14, 'si m0')} ${S.landEstBusy ? 'Checking…' : 'Use My GPS'}</button>
        </div>
      </div>
      <div class="dm-est-res">
        <div class="row" style="margin-bottom:8px">
          <b>${esc(pt.name)}</b>
          <span style="font-size:13px;font-weight:700;color:${inZone ? 'var(--ok)' : 'var(--warn)'}">${inZone ? '✓ Live Delivery Zone' : 'Observe Mode Only'}</span>
        </div>
        <div class="row" style="padding:6px 0;border-bottom:1px solid var(--w-bdr);font-size:14px">
          <span style="color:var(--w-mut)">Distance from Durame Center</span>
          <b class="mono">${distCenter.toFixed(1)} km</b>
        </div>
        <div class="row" style="padding:6px 0;border-bottom:1px solid var(--w-bdr);font-size:14px">
          <span style="color:var(--w-mut)">Sample fee (${esc(sampleShop.name)})</span>
          <b class="mono">${inZone ? 'ETB ' + estFee : 'Out of 10 km zone'}</b>
        </div>
        <div class="row" style="padding:8px 0 0;font-size:13px;color:var(--w-mut)">
          <span>Upcoming cities</span>
          <span>Hawassa · Sodo · Hosaena · Halaba · Addis</span>
        </div>
      </div>
    </div>`;
  }

  function renderWebsite() {
    ensurePreviewMerchants();
    const shopCount = (S.merchants && S.merchants.length) ? S.merchants.length : 10;
    const botHref = typeof tgBotHref === 'function' ? tgBotHref() : '';
    const botUser = (S.tgBot && S.tgBot.botUsername) || 'GoDeliveryEtBot';
    const faqIdx = typeof S.landFaq === 'number' ? S.landFaq : -1;
    const backBtn = S.gate === 'webinfo'
      ? `<div style="padding:14px 0 0"><button type="button" class="dm-btn-sec" onclick="S.gate=S.tok?'ok':'loc';draw();scrollTo(0,0)">${ico('arrowLeft', 16)} Back to App</button></div>`
      : '';

    return `
    <div class="dm-navwrap">
      <header class="dm-nav">
        <div class="dm-brand-row">
          <button type="button" class="dm-mmenu" aria-label="Menu" onclick="toggleMenu()">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
          </button>
          <a href="#top" class="dm-brand" onclick="scrollTo({top:0,behavior:'smooth'});return false">
            <img src="icon-192.png" alt="GO DELIVERY logo" width="30" height="30">
            <span>GO DELIVERY</span>
          </a>
        </div>
        <nav class="dm-links" aria-label="Primary">
          <a href="#dm-services" onclick="landScroll('dm-services');return false">${esc(L('Services'))}</a>
          <a href="#dm-how" onclick="landScroll('dm-how');return false">${esc(L('How It Works'))}</a>
          <a href="#dm-partner" onclick="landScroll('dm-partner');return false">${esc(L('Partner'))}</a>
          <a href="#dm-contact" onclick="landScroll('dm-contact');return false">${esc(L('Contact'))}</a>
          <a href="#login" onclick="goLogin();return false">${esc(L('Log in'))}</a>
        </nav>
        <button type="button" class="dm-nav-cta" onclick="observeDurame()">${esc(L('Order Now'))}</button>
      </header>
    </div>

    ${backBtn}

    <section class="dm-hero" id="top">
      <div class="dm-hero-copy">
        <div class="dm-kicker">${esc(L('Live across Durame · Kembata Zone, Ethiopia'))}</div>
        <h1 class="dm-h1">${esc(L('Food, Grocery & Local Delivery in Durame.'))}</h1>
        <p class="dm-lead">${esc(L('Order fresh meals, groceries, compact construction supplies, and local retail straight to your door — via web app, Android app, or Telegram.'))}</p>
        <div class="dm-cta-row">
          <button type="button" class="dm-btn-pri" onclick="observeDurame()">${esc(L('Order Now'))} →</button>
          <button type="button" class="dm-btn-sec" onclick="landScroll('dm-how')">${esc(L('How It Works'))}</button>
          ${botHref ? `<button type="button" class="dm-btn-sec" onclick="openTgSheet('${esc(botHref)}')">${ico('send', 16)} Telegram Bot</button>` : ''}
        </div>
        <div class="dm-trust">
          <span>Starting at ETB 25</span>
          <span aria-hidden="true">·</span>
          <span>Live GPS rider map</span>
          <span aria-hidden="true">·</span>
          <span>4-digit PIN handover</span>
          <span aria-hidden="true">·</span>
          <span><a href="#signup" onclick="goSignup();return false">Create account</a> or <a href="#login" onclick="goLogin();return false">Log in</a></span>
        </div>
      </div>
      <div class="dm-phone-col">${renderPhonePreview()}</div>
    </section>

    <section class="dm-band" aria-label="Platform highlights">
      <div class="dm-band-it"><div class="dm-band-v">${shopCount}+</div><div class="dm-band-k">Verified Durame Shops</div></div>
      <div class="dm-band-it"><div class="dm-band-v">ETB 25</div><div class="dm-band-k">Starting Delivery Fee</div></div>
      <div class="dm-band-it"><div class="dm-band-v">10+ km</div><div class="dm-band-k">Durame Coverage Zone</div></div>
      <div class="dm-band-it"><div class="dm-band-v">4-Digit</div><div class="dm-band-k">Secure Handover PIN</div></div>
      <div class="dm-band-it"><div class="dm-band-v">100%</div><div class="dm-band-k">Tips Kept by Riders</div></div>
    </section>

    <section class="dm-sec" id="dm-services">
      <div class="dm-sec-hd">
        <div class="dm-sec-ey">${esc(L('What We Deliver'))}</div>
        <h2>Everything local in Durame, delivered fast</h2>
        <p>Tap any category to explore live menus and approved shops across town.</p>
      </div>
      <div class="dm-grid4">
        <button type="button" class="dm-wcard click" onclick="landBrowseCategory('Food')">
          <div class="dm-cat-thumb"><img src="${IMG.k}" alt="Food and restaurants" loading="lazy" decoding="async" onerror="this.remove()"></div>
          <h3>Food &amp; Restaurants</h3>
          <p>Hot Ethiopian dishes, burgers, pizza, and coffee delivered fresh from Durame kitchens.</p>
          <span class="dm-act">Browse Food →</span>
        </button>
        <button type="button" class="dm-wcard click" onclick="landBrowseCategory('Grocery')">
          <div class="dm-cat-thumb"><img src="${IMG.g}" alt="Groceries and produce" loading="lazy" decoding="async" onerror="this.remove()"></div>
          <h3>Groceries &amp; Staples</h3>
          <p>Fresh produce, fruits, cooking oil, eggs, teff, and household essentials.</p>
          <span class="dm-act">Browse Grocery →</span>
        </button>
        <button type="button" class="dm-wcard click" onclick="landBrowseCategory('Construction Material')">
          <div class="dm-cat-thumb"><img src="${IMG.p}" alt="Construction tools and hardware" loading="lazy" decoding="async" onerror="this.remove()"></div>
          <h3>Construction Tools</h3>
          <p>Motorbike-ready hand tools, fasteners, sealants, plumbing fittings, and electrical supplies.</p>
          <span class="dm-act">Browse Hardware →</span>
        </button>
        <button type="button" class="dm-wcard click" onclick="landBrowseCategory('Local Retail')">
          <div class="dm-cat-thumb"><img src="${IMG.retail}" alt="Local retail and gifts" loading="lazy" decoding="async" onerror="this.remove()"></div>
          <h3>Local Retail &amp; Gifts</h3>
          <p>Phone accessories, everyday gifts, scarves, home items, and neighborhood shops.</p>
          <span class="dm-act">Browse Retail →</span>
        </button>
      </div>
    </section>

    <section class="dm-sec">
      <div class="dm-sec-hd">
        <div class="dm-sec-ey">${esc(L('One Platform, Every Need'))}</div>
        <h2>Built for customers, shops, and local riders</h2>
      </div>
      <div class="dm-grid4">
        <div class="dm-wcard">
          <div class="dm-icobox">${ico('cart', 22)}</div>
          <h3>Customers</h3>
          <p>Browse menus, save delivery pins, track your rider on the map, and pay Cash on Delivery.</p>
          <button type="button" class="dm-act" onclick="observeDurame()">Order Now →</button>
        </div>
        <div class="dm-wcard">
          <div class="dm-icobox">${ico('briefcase', 22)}</div>
          <h3>Merchants &amp; Shops</h3>
          <p>Accept web &amp; Telegram orders with real-time alerts while our riders handle every delivery.</p>
          <button type="button" class="dm-act" onclick="S.gate='mreg';draw();scrollTo(0,0)">Become a Partner →</button>
        </div>
        <div class="dm-wcard">
          <div class="dm-icobox">${ico('bike', 22)}</div>
          <h3>Delivery Riders</h3>
          <p>Go online anytime, receive 45-second nearby delivery requests, and keep 100% of tips.</p>
          <button type="button" class="dm-act" onclick="landScroll('dm-contact')">Ride With Us →</button>
        </div>
        <div class="dm-wcard">
          <div class="dm-icobox">${ico('send', 22)}</div>
          <h3>Telegram Ordering</h3>
          <p>Order directly inside Telegram with @${esc(botUser)} — no extra app download needed.</p>
          <button type="button" class="dm-act" onclick="${botHref ? `openTgSheet('${esc(botHref)}')` : `tgMissing()`}">Open Telegram →</button>
        </div>
      </div>
    </section>

    <section class="dm-sec">${renderEstimator()}</section>

    <section class="dm-sec" id="dm-how">
      <div class="dm-sec-hd">
        <div class="dm-sec-ey">Simple Process</div>
        <h2>Order in 3 easy steps</h2>
      </div>
      <div class="dm-grid3">
        <div class="dm-wcard">
          <span class="dm-stepnum">01. Browse</span>
          <h3>Pick a shop &amp; add items</h3>
          <p>Explore live menus in Durame via the web app, Android PWA, or @${esc(botUser)} on Telegram.</p>
        </div>
        <div class="dm-wcard">
          <span class="dm-stepnum">02. Confirm</span>
          <h3>Pin address &amp; place order</h3>
          <p>Share your GPS or neighborhood landmark to see the exact ETB delivery fee before confirming.</p>
        </div>
        <div class="dm-wcard">
          <span class="dm-stepnum">03. Handover</span>
          <h3>Track rider &amp; share PIN</h3>
          <p>Watch your rider move toward your door on the live map and confirm delivery with your 4-digit PIN.</p>
        </div>
      </div>
    </section>

    <section class="dm-sec" id="dm-partner">
      <div class="dm-partner-box">
        <div>
          <div class="dm-sec-ey">For Durame Businesses</div>
          <h2 style="margin:0 0 10px;font-size:28px;color:var(--w-ink)">Grow your shop with GO DELIVERY</h2>
          <p style="margin:0 0 16px;color:var(--w-mut);font-size:15px;line-height:1.6">Join local restaurants, groceries, and retail shops reaching customers across Durame without running your own delivery fleet.</p>
          <ul class="dm-chk">
            <li><span class="ck">${ico('check', 16)}</span><span><b>01. Apply:</b> Register your shop name, vertical, and GPS pin online in 2 minutes.</span></li>
            <li><span class="ck">${ico('check', 16)}</span><span><b>02. Review &amp; Menu:</b> Our team verifies your shop and approves your menu prices.</span></li>
            <li><span class="ck">${ico('check', 16)}</span><span><b>03. Go Live:</b> Receive instant order notifications and dispatch riders automatically.</span></li>
          </ul>
          <div class="dm-cta-row" style="margin-top:20px;margin-bottom:0">
            <button type="button" class="dm-btn-pri" onclick="S.gate='mreg';draw();scrollTo(0,0)">Register Your Shop →</button>
            <button type="button" class="dm-btn-sec" onclick="installApp()">Install Mobile App</button>
          </div>
        </div>
        <div class="dm-grid2" style="gap:12px">
          <div class="dm-wcard"><div class="dm-icobox">${ico('bike', 20)}</div><h3>Rider Fleet Included</h3><p>Verified Durame motorbike, bicycle &amp; foot couriers handle pickup and drop-off.</p></div>
          <div class="dm-wcard"><div class="dm-icobox">${ico('wallet', 20)}</div><h3>Transparent Fees</h3><p>Clear 5–10% commission and itemized payout statements for every delivered order.</p></div>
          <div class="dm-wcard"><div class="dm-icobox">${ico('bell', 20)}</div><h3>Instant Order Alerts</h3><p>Live SSE &amp; push notifications whenever a customer orders via Web or Telegram.</p></div>
          <div class="dm-wcard"><div class="dm-icobox">${ico('award', 20)}</div><h3>Ratings &amp; Repeat Orders</h3><p>Verified customer star ratings help great local kitchens stand out across town.</p></div>
        </div>
      </div>
    </section>

    <section class="dm-sec" id="dm-faq">
      <div class="dm-sec-hd">
        <div class="dm-sec-ey">Common Questions</div>
        <h2>Answers for customers &amp; partners</h2>
      </div>
      <div class="dm-faq">
        ${FAQS.map(([q, a], i) => {
          const open = faqIdx === i;
          return `<div class="dm-fitem">
            <button type="button" class="dm-fq" aria-expanded="${open}" onclick="landToggleFaq(${i})">
              <span>${esc(q)}</span>
              <span class="dm-fq-ico" aria-hidden="true">${open ? '×' : '+'}</span>
            </button>
            ${open ? `<div class="dm-fa">${esc(a)}</div>` : ''}
          </div>`;
        }).join('')}
      </div>
    </section>

    <section class="dm-sec" id="dm-contact">
      <div class="dm-sec-hd">
        <div class="dm-sec-ey">${esc(L('Contact & Social Channels'))}</div>
        <h2>Reach us directly in Durame</h2>
        <p>Order by phone, message us on Telegram, or follow our social channels for new shop launches and offers.</p>
      </div>
      <div class="dm-grid2">
        <div class="dm-cinfo">
          <a class="dm-crow" href="tel:${SOCIAL.phones[0]}">
            <span class="dm-icobox">${ico('headphones', 20)}</span>
            <div><b>Call to Order &amp; Support</b><div class="mut mono">${SOCIAL.phones.join(' · ')}</div></div>
          </a>
          <a class="dm-crow" href="${esc(botHref || SOCIAL.telegramChannel)}" target="_blank" rel="noopener noreferrer">
            <span class="dm-icobox">${ico('send', 20)}</span>
            <div><b>Telegram Bot &amp; Channel</b><div class="mut">@${esc(botUser)} · Channel @godeliveryet</div></div>
          </a>
          <a class="dm-crow" href="mailto:${esc(SOCIAL.email)}">
            <span class="dm-icobox">${ico('note', 20)}</span>
            <div><b>Email</b><div class="mut">${esc(SOCIAL.email)}</div></div>
          </a>
          <div class="dm-crow">
            <span class="dm-icobox">${ico('pin', 20)}</span>
            <div><b>Location &amp; Hours</b><div class="mut">Durame, Kembata Zone, Ethiopia · Daily 7:30 AM – 10:00 PM</div></div>
          </div>
          <div class="dm-wcard">
            <b style="font-size:15px">Follow GO DELIVERY</b>
            <p>Instagram, Telegram Channel, Facebook, X (Twitter), and TikTok updates for Durame.</p>
            ${socialLinksHtml()}
          </div>
        </div>

        <div class="dm-cform">
          <h3 style="margin:0 0 4px">Send us a message</h3>
          <p class="mut" style="margin:0 0 8px">Questions, rider applications, or shop onboarding help.</p>
          ${S.landSentMsg ? `
            <div style="background:var(--w-bg);border:1px solid var(--ok);border-radius:14px;padding:16px;margin-top:10px">
              <b style="color:var(--ok)">Message ready to send</b>
              <p class="mut" style="margin:6px 0 12px">${esc(S.landSentMsg)}</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px">
                <a class="dm-btn-pri" style="text-decoration:none" href="${esc((botHref || SOCIAL.telegramChannel))}" target="_blank" rel="noopener noreferrer">Send on Telegram →</a>
                <button type="button" class="dm-btn-sec" onclick="navigator.clipboard&&navigator.clipboard.writeText(S.landSentMsg).then(()=>toast('Message copied')).catch(()=>toast('Copied'))">Copy</button>
                <a class="dm-btn-sec" href="tel:${SOCIAL.phones[0]}">Call ${SOCIAL.phones[0]}</a>
                <button type="button" class="dm-btn-sec" onclick="S.landSentMsg=null;draw()">New</button>
              </div>
            </div>
          ` : `
            <form onsubmit="landSendInquiry(event)">
              <label for="cf_name">Full Name</label>
              <input id="cf_name" type="text" placeholder="Your name" required>
              <label for="cf_phone">Phone Number</label>
              <input id="cf_phone" type="tel" inputmode="numeric" placeholder="09xx xxx xxx" required>
              <label for="cf_topic">Topic</label>
              <select id="cf_topic">
                <option>Customer Support</option>
                <option>Merchant Partnership</option>
                <option>Become a Rider</option>
                <option>General Feedback</option>
              </select>
              <label for="cf_msg">Message</label>
              <textarea id="cf_msg" rows="3" placeholder="How can we help you in Durame?" required></textarea>
              <p class="err" id="cf_err" role="alert"></p>
              <button type="submit" class="dm-btn-pri" style="width:100%;justify-content:center;margin-top:6px">Continue to Send →</button>
            </form>
          `}
        </div>
      </div>
    </section>

    <footer class="dm-footer">
      <div class="dm-fgrid">
        <div>
          <div class="dm-brand" style="color:#fff;margin-bottom:10px">
            <img src="icon-192.png" alt="" width="28" height="28">
            <span>GO DELIVERY</span>
          </div>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#94A3B8">Local food, groceries, compact construction supplies, and retail delivery across Durame, Ethiopia.</p>
          ${socialLinksHtml()}
        </div>
        <div>
          <h4>Services</h4>
          <div class="dm-flist">
            <button type="button" onclick="landBrowseCategory('Food')">Food Delivery</button>
            <button type="button" onclick="landBrowseCategory('Grocery')">Grocery Delivery</button>
            <button type="button" onclick="landBrowseCategory('Construction Material')">Construction Tools</button>
            <button type="button" onclick="landBrowseCategory('Local Retail')">Local Retail</button>
          </div>
        </div>
        <div>
          <h4>Platform</h4>
          <div class="dm-flist">
            <button type="button" onclick="observeDurame()">Browse Durame</button>
            <button type="button" onclick="S.gate='mreg';draw();scrollTo(0,0)">Partner With Us</button>
            <button type="button" onclick="landScroll('dm-contact')">Ride With Us</button>
            <button type="button" onclick="landScroll('dm-faq')">FAQ</button>
            <button type="button" onclick="installApp()">Install App</button>
          </div>
        </div>
        <div>
          <h4>Contact</h4>
          <div class="dm-flist">
            <a href="tel:${SOCIAL.phones[0]}">${SOCIAL.phones[0]}</a>
            <a href="tel:${SOCIAL.phones[1]}">${SOCIAL.phones[1]}</a>
            <a href="mailto:${esc(SOCIAL.email)}">${esc(SOCIAL.email)}</a>
            <a href="${esc(botHref || SOCIAL.telegramChannel)}" target="_blank" rel="noopener noreferrer">@${esc(botUser)}</a>
            <span style="font-size:13px;color:#94A3B8">Durame, Kembata Zone, Ethiopia</span>
          </div>
        </div>
      </div>
      <div class="dm-fbot">
        <span>© ${new Date().getFullYear()} GO DELIVERY (DURAMEGO) · Built for Durame, Ethiopia</span>
        <div class="dm-flegal">
          <button type="button" onclick="landOpenLegal('privacy')">Privacy Policy</button>
          <button type="button" onclick="landOpenLegal('terms')">Terms</button>
          <button type="button" onclick="landOpenLegal('prohibited')">Prohibited Items</button>
          <button type="button" onclick="setTheme(S.theme==='light'?'dark':'light')">${S.theme === 'light' ? 'Dark mode' : 'Light mode'}</button>
          <button type="button" onclick="setLang(S.lang==='am'?'en':'am')">${S.lang === 'am' ? 'English' : 'አማርኛ'}</button>
        </div>
      </div>
    </footer>`;
  }

  /* Wrap viewKey, gate, renderDrawer, and draw cleanly */
  const _vk0 = viewKey;
  viewKey = function () {
    const base = _vk0();
    if (isWebsiteMode()) {
      return 'web:' + (S.gate || '') + ':' + (S.theme || '') + ':' + (S.lang || '') + ':' + (S.landCat || 'All') + ':' + (S.landFaq ?? -1) + ':' + (S.landSpot ?? 0) + ':' + (S.landEstBusy ? 1 : 0) + ':' + (S.landSentMsg ? 1 : 0) + ':' + ((S.merchants || []).length);
    }
    return base;
  };

  const _gateWeb = gate;
  gate = function () {
    if (isWebsiteMode()) return renderWebsite();
    return _gateWeb();
  };

  const _rd0 = renderDrawer;
  renderDrawer = function (animate) {
    _rd0(animate);
    const lists = document.querySelectorAll('#drawer .dr-list');
    if (lists && lists[1]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dr-item';
      btn.innerHTML = `<span class="dr-l">${ico('compass', 17)}<span>${esc(L('About, Contact & Socials'))}</span></span>`;
      btn.onclick = () => menuAct(() => {
        if (typeof standalone === 'function' && standalone()) {
          openContactDlg();
        } else {
          S.gate = 'webinfo';
          draw();
          scrollTo(0, 0);
        }
      });
      lists[1].appendChild(btn);
    }
  };

  const _drawWeb = draw;
  draw = function () {
    document.body.classList.toggle('dm-web-on', isWebsiteMode());
    _drawWeb();
  };

  /* Suppress arrival notification popup on public browser website (respecting no-arrival-popup UX) */
  if (isWebsiteMode()) {
    const ov = document.getElementById('permov');
    if (ov) ov.remove();
  }

  draw();
})();
