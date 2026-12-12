// Admin fixes that must work with any site look: sidebar notes under each tab name,
// and visible labels on the Manage list buttons.
(function () {
  if (document.getElementById('tnls-admin-fix')) return;
  var s = document.createElement('style');
  s.id = 'tnls-admin-fix';
  s.textContent =
    'html body .dash-tab .tnls-tab-text{display:flex!important;flex-direction:column!important;align-items:flex-start!important;line-height:1.25!important;min-width:0}' +
    'html body .dash-tab .tnls-hint{display:block!important;font-size:12px!important;font-weight:400!important;line-height:1.3!important;opacity:.7;margin-top:2px!important;white-space:normal!important;letter-spacing:0!important;text-transform:none!important}' +
    'html body .dash-tab.tnls-has-hint{height:auto!important;min-height:50px!important;padding-top:6px!important;padding-bottom:6px!important;align-items:center!important}' +
    'html body .ar-act{width:auto!important;padding:0 10px!important;gap:6px!important}' +
    'html body .ar-act span{display:inline!important;position:static!important;width:auto!important;height:auto!important;clip:auto!important;overflow:visible!important;margin:0!important;white-space:nowrap}' +
    'html body .ar-c-act{display:flex!important;flex-direction:row!important;flex-wrap:wrap;gap:6px;justify-content:flex-end;align-items:center}' +
    'html body .ar-c-act .ar-act{flex:0 0 auto!important;height:32px!important}' +
    'html body .tnls-style img{display:block;width:100%;aspect-ratio:16/9;height:auto;background:#0b0e13}';
  document.head.appendChild(s);
})();

// Header logo: white-and-red version in dark mode, original navy-and-red in light mode.
(function () {
  if (!document.querySelector('link[href*="css/tnls-"]')) return;
  var img = document.querySelector('header .brand img');
  if (!img) return;
  var light = img.dataset.lightSrc || img.src, dark = 'img/tnls-logo-dark.png';
  function set() {
    var vintage = !!document.querySelector('link[href*="css/tnls-vintage"], link[href*="css/tnls-store"], link[href*="css/tnls-classic"]');
    var want = (!vintage && document.documentElement.getAttribute('data-theme') === 'light') ? light : dark;
    // Snowy logo through New Year's Day (same end date as Christmas mode)
    if (vintage && (new Date() < new Date(2027, 0, 2) || /[?&]xmas=1(&|$)/.test(location.search))) want = 'img/tnls-logo-xmas.png';
    if (img.getAttribute('src') !== want) img.setAttribute('src', want);
  }
  set();
  new MutationObserver(set).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();

// TNLS 2026 additions: admin hints, thumbnail maker templates (standard + holiday).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Admin sidebar: say what each section is for ---------- */
  var HINTS = {
    overview: 'Counts and what needs you',
    add: 'Put a new download on the site',
    manage: 'Edit, hide or remove releases',
    downloads: 'Download counts per release',
    'photo-maker': 'Release + holiday thumbnails',
    payware: 'Paid products',
    blog: 'Write and edit posts',
    team: 'Who is on the Team page',
    applications: 'People asking to join',
    screenshots: 'Approve gallery submissions',
    settings: 'Tagline and About text',
    'route-stations': 'Stations on the route map',
    rules: 'Database rules to copy'
  };
  function addHints() {
    document.querySelectorAll('.dash-tab[data-dash-tab]').forEach(function (b) {
      if (b.dataset.tnlsHint) return;
      var key = b.dataset.dashTab, hint = HINTS[key];
      if (!hint) return;
      b.dataset.tnlsHint = '1';
      var label = null;
      b.childNodes.forEach(function (n) {
        if (!label && n.nodeType === 3 && n.textContent.trim()) label = n;
        else if (!label && n.nodeType === 1 && n.tagName !== 'svg' && n.textContent.trim()) label = n;
      });
      if (!label) return;
      var text = label.textContent.trim();
      if (key === 'photo-maker') text = 'Thumbnail maker';
      var wrap = document.createElement('span');
      wrap.className = 'tnls-tab-text';
      wrap.innerHTML = '<span></span><small class="tnls-hint"></small>';
      wrap.firstChild.textContent = text;
      wrap.lastChild.textContent = hint;
      b.replaceChild(wrap, label);
      b.classList.add('tnls-has-hint');
      b.title = hint;
    });
    // Rename the photo maker heading once
    document.querySelectorAll('#dash-photo-maker h2, #dash-photo-maker h3').forEach(function (h) {
      if (!h.dataset.tnlsRenamed && /^release photo maker$/i.test(h.textContent.trim())) { h.dataset.tnlsRenamed = '1'; h.textContent = 'Thumbnail maker'; }
    });
  }

  /* ---------- Thumbnail maker: new templates ---------- */
  var NEW = {
    shop:     { group: 'Standard', name: 'TNLS standard', note: 'Logo top, title over the photo' },
    bar:      { group: 'Standard', name: 'Title bar', note: 'Photo with a solid bar under it' },
    side:     { group: 'Standard', name: 'Side panel', note: 'Details on the left, photo right' },
    xmas:     { group: 'Holiday', name: 'Christmas', note: 'Lights and snow', eyebrow: 'Merry Christmas from TNLS', accent: '#d8323c' },
    newyear:  { group: 'Holiday', name: 'New Year', note: 'Gold confetti', eyebrow: 'Happy New Year from TNLS', accent: '#e2b44a' },
    valentine:{ group: 'Holiday', name: "Valentine's Day", note: 'Hearts', eyebrow: "Happy Valentine's Day", accent: '#e0517a' },
    july4:    { group: 'Holiday', name: 'Fourth of July', note: 'Stars and stripes', eyebrow: 'Happy Fourth of July', accent: '#d8323c' },
    halloween:{ group: 'Holiday', name: 'Halloween', note: 'Moon and bats', eyebrow: 'Happy Halloween from TNLS', accent: '#f08a24' },
    thanks:   { group: 'Holiday', name: 'Thanksgiving', note: 'Fall leaves', eyebrow: 'Happy Thanksgiving from TNLS', accent: '#d98a2b' }
  };
  var OLD = {
    classic: { group: 'Older styles', name: 'Classic', note: 'Diagonal stripes' },
    poster:  { group: 'Older styles', name: 'Poster', note: 'Big title' },
    lower:   { group: 'Older styles', name: 'Lower third', note: 'Title at the bottom' },
    minimal: { group: 'Older styles', name: 'Minimal', note: 'Just the title' }
  };
  var DEFAULT_EYEBROW = /^(tnls release|merry christmas from tnls|happy new year from tnls|happy valentine's day|happy fourth of july|happy halloween from tnls|happy thanksgiving from tnls)?$/i;

  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function val(id, d) { var e = $(id); return e ? e.value : d; }
  function checked(id) { var e = $(id); return e ? e.checked : true; }
  function num(id, d) { var n = parseFloat(val(id, '')); return isFinite(n) ? n : d; }
  function rgba(hex, a) { return window.hexToRgba ? window.hexToRgba(hex, a) : hex; }

  function fade(ctx, w, h, from, strength) {
    var g = ctx.createLinearGradient(0, from, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,' + strength + ')');
    ctx.fillStyle = g; ctx.fillRect(0, from, w, h - from);
  }
  function topShade(ctx, w, strength) {
    var g = ctx.createLinearGradient(0, 0, 0, 240);
    g.addColorStop(0, 'rgba(0,0,0,' + strength + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, 240);
  }
  // Chips like the real TNLS thumbnails: small boxes, top right
  function chips(ctx, w, accent, leftX, topY) {
    var list = [];
    list.push([window.photoMakerPlatformLabel ? photoMakerPlatformLabel(val('photoMakerPlatform', 'trainz')) : 'TRAINZ', accent, '#fff']);
    if (checked('photoMakerShowBadges')) list.push([window.photoMakerCategoryLabel ? photoMakerCategoryLabel(val('photoMakerCategory', 'loco')) : '', '#fff', '#111']);
    var v = (val('photoMakerVersion', '') || '').trim();
    if (checked('photoMakerShowVersion') && v) list.push([v.toUpperCase(), 'rgba(0,0,0,.7)', '#fff']);
    var corner = (val('photoMakerCorner', '') || '').trim();
    if (corner) list.push([corner.toUpperCase(), '#fff', '#111']);
    ctx.font = '800 24px Barlow Condensed, sans-serif';
    var y = topY || 50;
    var widths = list.map(function (it) { return it[0] ? ctx.measureText(it[0]).width + 28 : 0; });
    var total = widths.reduce(function (a, b) { return a + (b ? b + 10 : 0); }, -10);
    var x = leftX != null ? leftX + total : w - 72;
    for (var i = list.length - 1; i >= 0; i--) {
      var t = list[i][0]; if (!t) continue;
      var bw = widths[i];
      x -= bw;
      ctx.fillStyle = list[i][1]; ctx.fillRect(x, y, bw, 40);
      if (list[i][1] === 'rgba(0,0,0,.7)') { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, bw - 2, 38); }
      ctx.fillStyle = list[i][2]; ctx.textBaseline = 'middle'; ctx.fillText(t, x + 14, y + 21); ctx.textBaseline = 'alphabetic';
      x -= 10;
    }
  }
  function titleBlock(ctx, x, bottom, maxW, accent, opts) {
    opts = opts || {};
    var title = (val('photoMakerTitle', 'NEW TNLS RELEASE') || 'NEW TNLS RELEASE').trim().toUpperCase();
    var sub = (val('photoMakerSubtitle', '') || '').trim();
    var eyebrow = (val('photoMakerEyebrow', '') || '').trim();
    var size = Math.round(num('photoMakerTitleSize', 64) * (opts.scale || 1.35));
    ctx.font = '900 ' + size + 'px Barlow Condensed, sans-serif';
    var lines = window.wrapCanvasText ? wrapCanvasText(ctx, title, maxW, opts.maxLines || 2) : [title];
    var lh = size * 0.92;
    var subH = sub ? 40 : 0;
    var eyeH = eyebrow ? 46 : 0;
    var y = bottom - subH - 26 - (lines.length - 1) * lh;
    if (eyebrow) {
      ctx.font = '700 30px Barlow Condensed, sans-serif';
      ctx.fillStyle = opts.eyebrowColor || accent;
      ctx.fillText(eyebrow.toUpperCase(), x, y - size * 0.82 - 14);
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 3;
    ctx.font = '900 ' + size + 'px Barlow Condensed, sans-serif';
    ctx.fillStyle = opts.titleColor || '#fff';
    lines.forEach(function (l, i) { ctx.fillText(l, x, y + i * lh); });
    ctx.restore();
    var lastW = 0; ctx.font = '900 ' + size + 'px Barlow Condensed, sans-serif';
    lines.forEach(function (l) { lastW = Math.max(lastW, ctx.measureText(l).width); });
    var uy = y + (lines.length - 1) * lh + 14;
    ctx.fillStyle = accent; ctx.fillRect(x, uy, Math.min(150, lastW * 0.3), 6);
    if (sub) {
      ctx.font = '500 27px Barlow, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,.88)';
      var s = window.wrapCanvasText ? wrapCanvasText(ctx, sub, maxW, 1)[0] : sub;
      ctx.fillText(s || '', x, uy + 46);
    }
  }

  /* Holiday decorations */
  function lights(ctx, w) {
    var cols = ['#e83a3a', '#2fbf5a', '#f2c230', '#3a7bff', '#ff8a1e'];
    ctx.strokeStyle = '#1c2a1e'; ctx.lineWidth = 4;
    ctx.beginPath();
    var pts = [];
    for (var x = -20; x <= w + 40; x += 20) { var y = 18 + 26 * Math.sin((x / w) * Math.PI * 4 - 1.2) * 0.5 + 14; pts.push([x, y]); ctx.lineTo(x, y); }
    ctx.stroke();
    for (var i = 2, k = 0; i < pts.length; i += 4, k++) {
      var p = pts[i], c = cols[k % cols.length];
      ctx.save();
      ctx.shadowColor = c; ctx.shadowBlur = 22;
      ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(p[0], p[1] + 20, 10, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#2b2f2b'; ctx.fillRect(p[0] - 6, p[1] + 2, 12, 9);
    }
  }
  function snow(ctx, w, h, r) {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (var i = 0; i < 170; i++) { var x = r() * w, y = r() * h, s = 1.5 + r() * 3.5; ctx.globalAlpha = .35 + r() * .55; ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  function confetti(ctx, w, h, r, cols) {
    for (var i = 0; i < 140; i++) {
      var x = r() * w, y = r() * h * 0.62, s = 6 + r() * 10;
      ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI);
      ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = .75 + r() * .25;
      ctx.fillRect(-s / 2, -s / 5, s, s / 2.5); ctx.restore();
    }
  }
  function heart(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.3);
    ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
    ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
    ctx.fill();
  }
  function star(ctx, x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  }
  function bat(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - s * .5, y - s * .45, x - s, y - s * .1);
    ctx.quadraticCurveTo(x - s * .75, y + s * .05, x - s * .7, y + s * .25);
    ctx.quadraticCurveTo(x - s * .45, y + s * .05, x - s * .3, y + s * .3);
    ctx.quadraticCurveTo(x - s * .15, y + s * .12, x, y + s * .3);
    ctx.quadraticCurveTo(x + s * .15, y + s * .12, x + s * .3, y + s * .3);
    ctx.quadraticCurveTo(x + s * .45, y + s * .05, x + s * .7, y + s * .25);
    ctx.quadraticCurveTo(x + s * .75, y + s * .05, x + s, y - s * .1);
    ctx.quadraticCurveTo(x + s * .5, y - s * .45, x, y);
    ctx.fill();
  }
  function leaf(ctx, x, y, s, rot, c) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = c;
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * .8, -s * .2, 0, s); ctx.quadraticCurveTo(-s * .8, -s * .2, 0, -s); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.stroke();
    ctx.restore();
  }
  function tint(ctx, w, h, color, a) { ctx.fillStyle = rgba(color, a); ctx.fillRect(0, 0, w, h); }

  // Logo: use the page's white-and-red version on dark photos when it exists
  function brand(ctx, accent) {
    if (!checked('photoMakerShowBrand')) return;
    if (val('photoMakerBrandStyle', 'logo') === 'logo' && typeof window.pmLogo === 'function') {
      var lg = null; try { lg = pmLogo(true); } catch (e) {}
      if (lg && lg.width) {
        var hh = 96, ww = lg.width / lg.height * hh;
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 3;
        ctx.drawImage(lg, 78, 44, ww, hh); ctx.restore(); return;
      }
    }
    if (window.drawPhotoMakerBrand) drawPhotoMakerBrand(ctx, accent);
  }

  function drawNew(tpl, target) {
    var c = target || $('releasePhotoCanvas'); if (!c) return;
    var ctx = c.getContext('2d'), w = c.width, h = c.height;
    var accent = target ? (NEW[tpl].accent || '#d22f3b') : (window.photoMakerAccent ? photoMakerAccent() : '#d22f3b');
    var shade = num('photoMakerShade', 62) / 100;
    var r = rng(20261212);
    ctx.clearRect(0, 0, w, h);
    window.drawPhotoBackground(ctx, w, h);

    if (tpl === 'side') {
      var pw = 640;
      ctx.fillStyle = '#0d1016'; ctx.fillRect(0, 0, pw, h);
      ctx.fillStyle = accent; ctx.fillRect(pw, 0, 8, h);
      brand(ctx, accent);
      titleBlock(ctx, 78, h - 150, pw - 140, accent, { maxLines: 3, scale: 1.2 });
      // chips along the bottom of the panel
      chips(ctx, w, accent, 78, h - 104);
      return finish();
    }
    if (tpl === 'bar') {
      var bh = 250;
      ctx.fillStyle = '#0d1016'; ctx.fillRect(0, h - bh, w, bh);
      ctx.fillStyle = accent; ctx.fillRect(0, h - bh, w, 8);
      topShade(ctx, w, 0.55 * shade + 0.2);
      brand(ctx, accent);
      chips(ctx, w, accent);
      titleBlock(ctx, 78, h - 46, w - 160, accent, { maxLines: 1, scale: 1.3 });
      return finish();
    }

    // shop + every holiday share the TNLS standard layout
    topShade(ctx, w, 0.5 * shade + 0.15);
    fade(ctx, w, h, h * 0.38, Math.min(0.95, shade + 0.3));

    if (tpl === 'xmas') { tint(ctx, w, h, '#0b3d1f', 0.18); snow(ctx, w, h, r); lights(ctx, w); }
    if (tpl === 'newyear') { tint(ctx, w, h, '#0b1640', 0.3); confetti(ctx, w, h, r, ['#e2b44a', '#f6e3a1', '#ffffff', '#c9c9d6']); }
    if (tpl === 'valentine') {
      tint(ctx, w, h, '#5a0b2a', 0.22);
      for (var i = 0; i < 26; i++) { ctx.fillStyle = i % 3 ? 'rgba(240,90,130,.55)' : 'rgba(255,200,215,.6)'; heart(ctx, r() * w, r() * h * 0.55, 22 + r() * 40); }
    }
    if (tpl === 'july4') {
      var sw = 26;
      for (var s = 0; s < 7; s++) { ctx.fillStyle = s % 2 ? '#fff' : '#c8202b'; ctx.fillRect(0, h - sw * 7 + s * sw, w, sw); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#1b2f6e'; ctx.fillRect(0, h - sw * 7, 360, sw * 7);
      ctx.fillStyle = '#fff';
      for (var yy = 0; yy < 4; yy++) for (var xx = 0; xx < 7; xx++) star(ctx, 30 + xx * 50 + (yy % 2) * 25, h - sw * 7 + 24 + yy * 44, 11);
      // lift the title above the flag band
      fade(ctx, w, h - sw * 7, h * 0.3, 0.5);
    }
    if (tpl === 'halloween') {
      tint(ctx, w, h, '#2a0f3a', 0.3);
      ctx.save(); ctx.shadowColor = 'rgba(255,190,90,.8)'; ctx.shadowBlur = 60;
      var mg = ctx.createRadialGradient(w - 330, 240, 10, w - 300, 270, 110); mg.addColorStop(0, '#fff1c4'); mg.addColorStop(1, '#f3b54a'); ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(w - 300, 270, 110, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.fillStyle = 'rgba(190,120,40,.35)'; [[w - 330, 240, 18], [w - 270, 300, 24], [w - 260, 230, 11], [w - 340, 310, 9]].forEach(function (c) { ctx.beginPath(); ctx.arc(c[0], c[1], c[2], 0, Math.PI * 2); ctx.fill(); });
      ctx.fillStyle = '#0b0710';
      [[w - 460, 210, 46], [w - 200, 170, 34], [w - 360, 360, 28], [w - 600, 300, 24], [w - 140, 330, 22]].forEach(function (b) { bat(ctx, b[0], b[1], b[2]); });
    }
    if (tpl === 'thanks') {
      tint(ctx, w, h, '#4a2306', 0.22);
      var lc = ['#d9822b', '#b8461b', '#e3b23c', '#8a3a12', '#c9661f'];
      for (var j = 0; j < 34; j++) leaf(ctx, r() * w, r() * h * 0.6, 14 + r() * 18, r() * Math.PI * 2, lc[j % lc.length]);
    }

    brand(ctx, accent);
    chips(ctx, w, accent);
    var bottom = tpl === 'july4' ? h - 26 * 7 - 30 : h - 60;
    titleBlock(ctx, 78, bottom, w - 220, accent, { maxLines: 2, eyebrowColor: tpl === 'shop' ? accent : '#fff' });
    return finish();

    function finish() {
      if (target) return;
      if (window.updatePhotoMakerOutputs) updatePhotoMakerOutputs();
      var empty = $('photoMakerEmpty'); if (empty) empty.classList.toggle('hidden', !!(typeof photoMakerImage !== 'undefined' && photoMakerImage));
    }
  }

  /* Add our styles next to the existing 2026 style cards, never replacing them */
  var cardTimer = 0, lastAccent = null;
  function renderCards() {
    clearTimeout(cardTimer);
    cardTimer = setTimeout(function () {
      var off = document.createElement('canvas'); off.width = 1600; off.height = 900;
      var small = document.createElement('canvas'); small.width = 400; small.height = 225;
      var sx = small.getContext('2d');
      var eb = $('photoMakerEyebrow'), keep = eb ? eb.value : '';
      document.querySelectorAll('.tnls-style img[data-tpl]').forEach(function (img) {
        var k = img.dataset.tpl;
        if (eb && NEW[k].eyebrow && DEFAULT_EYEBROW.test(keep.trim())) eb.value = NEW[k].eyebrow;
        try { drawNew(k, off); sx.clearRect(0, 0, 400, 225); sx.drawImage(off, 0, 0, 400, 225); img.src = small.toDataURL('image/jpeg', 0.8); } catch (e) {}
        if (eb) eb.value = keep;
      });
    }, 200);
  }
  function markCards() {
    var v = val('photoMakerTemplate', '');
    document.querySelectorAll('.tnls-style').forEach(function (b) { var on = String(b.dataset.t === v); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); });
  }
  function installTemplates() {
    var sel = $('photoMakerTemplate'), sec = $('dash-photo-maker');
    if (!sel || !sec || sel.dataset.tnls26) return;
    var base = sec.querySelector('.pm-styles');
    if (!base) return; // wait for the page's own style cards
    sel.dataset.tnls26 = '1';

    // Dropdown: add two groups after the page's own
    [['More TNLS styles', ['shop', 'bar', 'side']], ['Holiday', ['xmas', 'newyear', 'valentine', 'july4', 'halloween', 'thanks']]].forEach(function (g) {
      var og = document.createElement('optgroup'); og.label = g[0];
      g[1].forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = NEW[k].name; og.appendChild(o); });
      var older = [].find.call(sel.querySelectorAll('optgroup'), function (x) { return /older/i.test(x.label); });
      sel.insertBefore(og, older || null);
    });

    function makeCard(k) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pm-style tnls-style'; b.dataset.t = k; b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<img data-tpl="' + k + '" width="400" height="225" alt=""><span><b></b><small></small></span>';
      b.querySelector('b').textContent = NEW[k].name; b.querySelector('small').textContent = NEW[k].note;
      b.addEventListener('click', function () { sel.value = k; sel.dispatchEvent(new Event('change', { bubbles: true })); });
      return b;
    }
    ['shop', 'bar', 'side'].forEach(function (k) { base.appendChild(makeCard(k)); });
    var head = document.createElement('h4'); head.className = 'tnls-style-head'; head.textContent = 'Holiday';
    var hol = document.createElement('div'); hol.className = base.className + ' tnls-holiday'; hol.setAttribute('role', 'group'); hol.setAttribute('aria-label', 'Holiday styles');
    ['xmas', 'newyear', 'valentine', 'july4', 'halloween', 'thanks'].forEach(function (k) { hol.appendChild(makeCard(k)); });
    base.parentNode.insertBefore(head, base.nextSibling);
    head.parentNode.insertBefore(hol, head.nextSibling);

    sel.addEventListener('change', function () {
      var t = NEW[sel.value], acc = $('photoMakerAccent'), pre = $('photoMakerAccentPreset');
      if (acc) {
        if (t && t.accent) { if (lastAccent === null) lastAccent = acc.value; acc.value = t.accent; if (pre) pre.value = 'custom'; }
        else if (lastAccent !== null) { acc.value = lastAccent; lastAccent = null; }
      }
      var eb = $('photoMakerEyebrow');
      if (eb && DEFAULT_EYEBROW.test(eb.value.trim())) eb.value = (t && t.eyebrow) ? t.eyebrow : 'TNLS RELEASE';
      markCards();
      window.drawReleasePhotoMaker();
    });
    ['photoMakerAccent', 'photoMakerZoom', 'photoMakerX', 'photoMakerY', 'photoMakerShade', 'photoMakerEyebrow', 'photoMakerTitle', 'photoMakerSubtitle', 'photoMakerCategory', 'photoMakerPlatform', 'photoMakerVersion', 'photoMakerCorner', 'photoMakerTitleSize', 'photoMakerBrandStyle', 'photoMakerShowBrand', 'photoMakerShowBadges', 'photoMakerShowVersion', 'photoMakerAccentPreset', 'photoMakerFile'].forEach(function (id) {
      var el = $(id); if (!el) return;
      var redraw = function () {
        if (NEW[sel.value]) setTimeout(function () { window.drawReleasePhotoMaker(); }, 0);
        renderCards();
      };
      el.addEventListener('input', redraw); el.addEventListener('change', function () { redraw(); if (id === 'photoMakerFile') setTimeout(renderCards, 600); });
    });
    // The page's own cards update aria-pressed for its five; keep ours in step
    [].forEach.call(base.querySelectorAll('.pm-style:not(.tnls-style)'), function (b) { new MutationObserver(markCards).observe(b, { attributes: true, attributeFilter: ['aria-pressed'] }); });
    markCards();
    renderCards();
  }

  // Route drawing: our styles draw here, everything else goes to the page's own code
  var original = window.drawReleasePhotoMaker;
  if (typeof original === 'function') {
    window.drawReleasePhotoMaker = function () {
      var tpl = val('photoMakerTemplate', '');
      if (NEW[tpl]) {
        var ts = $('photoMakerTitleSize'); if (ts) { ts.min = '36'; ts.max = '90'; }
        return drawNew(tpl);
      }
      return original.apply(this, arguments);
    };
  }

  // Check now and then for the admin parts to appear; never react to our own changes
  var tries = 0;
  function tick() {
    tries++;
    try { addHints(); installTemplates(); } catch (e) { if (window.console) console.warn('tnls-2026', e); }
    var done = document.querySelector('.dash-tab.tnls-has-hint') && ($('photoMakerTemplate') && $('photoMakerTemplate').dataset.tnls26);
    if (!done) setTimeout(tick, tries < 20 ? 500 : 2000);
  }
  tick();
})();

// Home page: release list with a plain sidebar (about, browse, news, community).
// The floating round buttons become ordinary links in the footer.
(function () {
  if (!document.querySelector('link[href*="css/tnls-"]')) return;
  var NEWS_MAX = 4;
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function fillNews() {
    var box = document.getElementById('tnlsNews');
    if (!box) return;
    var cards = document.querySelectorAll('#blogList .blog-card');
    var rows = [];
    for (var i = 0; i < cards.length && rows.length < NEWS_MAX; i++) {
      var d = cards[i].querySelector('.blog-date'), t = cards[i].querySelector('h3');
      if (t) rows.push('<li><button type="button" data-page="blog">' + esc(t.textContent.trim()) + '</button><span>' + esc(d ? d.textContent.trim() : '') + '</span></li>');
    }
    var html = rows.length ? rows.join('') : '<li class="tnls-none">No posts yet.</li>';
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  function buildHome() {
    var page = document.getElementById('page-home');
    var grid = document.getElementById('recentGrid');
    if (!page || !grid || page.dataset.tnlsHome) return !!(page && page.dataset.tnlsHome);
    var wrap = page.querySelector('.wrap');
    var head = grid.previousElementSibling && grid.previousElementSibling.classList.contains('section-head') ? grid.previousElementSibling : null;
    page.dataset.tnlsHome = '1';

    var main = el('div', 'tnls-home-main');
    if (head) {
      var h2 = head.querySelector('h2'); if (h2) h2.textContent = 'New releases';
      head.querySelectorAll('.text-link').forEach(function (b) { if (/most downloaded/i.test(b.textContent)) b.remove(); else b.textContent = 'All releases'; });
      main.appendChild(head);
    }
    main.appendChild(grid);
    var empty = document.getElementById('recentEmpty'); if (empty) main.appendChild(empty);

    var discord = document.querySelector('footer .footer-discord');
    var side = el('aside', 'tnls-side');
    side.innerHTML =
      '<section><h3>About TNLS</h3><p>Texas Northeastern Locomotive Shops makes locomotives, rolling stock, scenery, horns and routes for Trainz and Run 8. Freeware stays free.</p><button type="button" class="tnls-more" data-page="about">More about TNLS</button></section>' +
      '<section><h3>Browse</h3><ul class="tnls-links">' +
        '<li><button type="button" data-page="freeware">All Trainz freeware</button></li>' +
        '<li><button type="button" data-page="locomotives">Locomotives</button></li>' +
        '<li><button type="button" data-page="rolling-stock">Rolling stock</button></li>' +
        '<li><button type="button" data-page="routes">Routes</button></li>' +
        '<li><button type="button" data-page="scenery">Scenery</button></li>' +
        '<li><button type="button" data-page="horns">Horns</button></li>' +
        '<li><button type="button" data-page="run8">Run 8</button></li>' +
        '<li><button type="button" data-page="payware">Payware</button></li>' +
        '<li><button type="button" data-page="route-map">Route explorer</button></li>' +
      '</ul></section>' +
      '<section><h3>News</h3><ul class="tnls-news" id="tnlsNews"></ul><button type="button" class="tnls-more" data-page="blog">All posts</button></section>' +
      '<section><h3>Community</h3><ul class="tnls-links">' +
        (discord ? '<li><a href="' + esc(discord.getAttribute('href')) + '" target="_blank" rel="noopener">Discord server</a></li>' : '') +
        '<li><button type="button" data-page="gallery">Screenshot gallery</button></li>' +
        '<li><button type="button" data-page="team">The team</button></li>' +
        '<li><button type="button" data-page="join">Join the team</button></li>' +
        '<li><button type="button" class="tnls-email-open">Email me about new releases</button></li>' +
      '</ul></section>';

    var layout = el('div', 'tnls-home');
    layout.appendChild(main);
    layout.appendChild(side);
    wrap.appendChild(layout);
    page.classList.add('tnls-home-ready');
    var bl = document.getElementById('blogList');
    if (bl) new MutationObserver(fillNews).observe(bl, { childList: true });
    fillNews();
    return true;
  }

  function buildFooter() {
    var bottom = document.querySelector('footer .footer-bottom');
    if (!bottom || bottom.querySelector('.tnls-foot-tools')) return !!bottom;
    var tools = el('span', 'tnls-foot-tools');
    tools.innerHTML = '<button type="button" class="tnls-theme-link"></button><button type="button" class="tnls-email-open">Email updates</button><button type="button" class="tnls-top-link">Back to top</button>';
    bottom.appendChild(tools);
    var label = function () {
      var light = document.documentElement.getAttribute('data-theme') === 'light';
      var b = tools.querySelector('.tnls-theme-link'), t = light ? 'Dark mode' : 'Light mode';
      if (b.textContent !== t) b.textContent = t;
    };
    label();
    new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return true;
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('.tnls-theme-link')) { var t = document.getElementById('themeToggle'); if (t) t.click(); }
    else if (e.target.closest('.tnls-top-link')) { window.scrollTo({ top: 0, behavior: 'smooth' }); }
    else if (e.target.closest('.tnls-email-open')) { var b = document.getElementById('tnlsEmailBell'); if (b) { e.stopPropagation(); b.click(); } }
  });

  var n = 0;
  (function go() {
    var a = buildHome(), b = buildFooter();
    fillNews();
    if (++n < 40 && !(a && b && n > 15)) setTimeout(go, n < 10 ? 300 : 1500);
  })();
})();

// Shop look extras (only when css/tnls-store.css is loaded): header search box
// and the newest release picture behind the header.
(function () {
  if (!document.querySelector('link[href*="css/tnls-store"]')) return;
  var ICON = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
    free: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0-5-5m5 5 5-5"/><path d="M4 17v3h16v-3"/></svg>',
    train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="3" width="14" height="13" rx="2"/><path d="M5 10h14M9 20l-2 2M15 20l2 2M8 16v2M16 16v2"/><circle cx="9" cy="13" r=".8" fill="currentColor"/><circle cx="15" cy="13" r=".8" fill="currentColor"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16v11H9l-5 4z"/></svg>'
  };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function search() {
    var nav = document.querySelector('header nav.wrap');
    if (!nav || nav.querySelector('.tnls-hsearch')) return !!nav;
    var f = document.createElement('form');
    f.className = 'tnls-hsearch';
    f.setAttribute('role', 'search');
    f.innerHTML = '<input type="search" placeholder="Search releases" aria-label="Search releases"><button type="submit" aria-label="Search">' + ICON.search + '</button>';
    var brand = nav.querySelector('.brand');
    if (brand && brand.nextSibling) nav.insertBefore(f, brand.nextSibling); else nav.appendChild(f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = f.querySelector('input').value.trim();
      var go = document.querySelector('.navbtn[data-page=freeware], [data-page=freeware]');
      if (go) go.click();
      setTimeout(function () {
        var box = document.getElementById('catalogSearch');
        if (box) { box.value = q; box.dispatchEvent(new Event('input', { bubbles: true })); }
      }, 400);
    });
    return true;
  }

  // Header picture: the newest release's image behind the logo.
  function banner() {
    var head = document.querySelector('header');
    var img = document.querySelector('#recentGrid .release-entry .entry-image img');
    if (!head || !img || !img.getAttribute('src')) return false;
    var src = img.getAttribute('src');
    if (head.dataset.tnlsImg !== src) {
      head.dataset.tnlsImg = src;
      head.style.setProperty('--tnls-head-img', 'url("' + src.replace(/"/g, '%22') + '")');
    }
    return true;
  }

  var n = 0;
  (function go() {
    var a = search(), b = banner();
    if (++n < 60 && !(a && b)) setTimeout(go, n < 10 ? 300 : 1500);
  })();
})();


// Classic Trainz-site look (only when css/tnls-classic.css is loaded): screenshot across
// the top of the home page, menu split around the logo, short intro, centered footer links.
(function () {
  if (!document.querySelector('link[href*="css/tnls-classic"]')) return;
  var HERO = ['img/hero-stop.jpg', 'img/hero-towers.jpg', 'img/hero-cantilever.jpg', 'img/hero-signals.jpg'];

  function navGap() {
    var links = document.querySelector('header .nav-links');
    if (!links || links.querySelector('.tnls-nav-gap')) return !!links;
    var after = Array.prototype.find.call(links.children, function (c) { return /^run 8/i.test(c.textContent.trim()); }) || links.children[3];
    var gap = document.createElement('span');
    gap.className = 'tnls-nav-gap';
    gap.setAttribute('aria-hidden', 'true');
    if (after && after.nextSibling) links.insertBefore(gap, after.nextSibling); else links.appendChild(gap);
    return true;
  }

  function home() {
    var page = document.getElementById('page-home');
    var grid = document.getElementById('recentGrid');
    if (!page || !grid) return false;
    if (page.querySelector('.tc-hero')) return true;
    var hero = document.createElement('section');
    hero.className = 'tc-hero';
    hero.setAttribute('role', 'img');
    hero.setAttribute('aria-label', 'TNLS stop signs, water towers, cantilevers and signals');
    HERO.forEach(function (src, i) {
      var d = document.createElement('div');
      d.style.backgroundImage = 'url("' + src + '")';
      if (i === 0) d.className = 'on';
      hero.appendChild(d);
    });
    var at = 0;
    setInterval(function () {
      if (document.hidden) return;
      var s = hero.children;
      s[at].className = '';
      at = (at + 1) % s.length;
      s[at].className = 'on';
    }, 6000);
    var intro = document.createElement('section');
    intro.className = 'tc-intro';
    intro.innerHTML = '<h2>Texas Northeastern Locomotive Shops</h2>' +
      '<p>Signs, signals, scenery, horns and locomotives for Trainz and Run 8.</p>' +
      '<button type="button" class="tc-pill">See the latest releases</button>' +
      '<p class="tc-wip">This layout is a work in progress. If something looks off, let us know on Discord.</p>';
    page.insertBefore(intro, page.firstChild);
    page.insertBefore(hero, intro);
    intro.querySelector('.tc-pill').addEventListener('click', function () {
      var t = document.querySelector('#page-home .section-head') || grid;
      t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    var all = document.createElement('button');
    all.type = 'button';
    all.className = 'tc-all';
    all.setAttribute('data-page', 'freeware');
    all.textContent = 'View all releases ›';
    grid.parentNode.insertBefore(all, grid.nextSibling);
    var hs = document.createElement('section');
    hs.className = 'tc-tool';
    hs.innerHTML = '<h3>TNLS Horn Studio</h3>' +
      '<p>Make a Trainz horn from your own video or recording. Pick the horn, listen to it, add the bell, and download it ready for Content Manager.</p>' +
      '<button type="button" class="tc-pill" data-page="horn-studio">Open Horn Studio</button>';
    all.parentNode.insertBefore(hs, all.nextSibling);
    return true;
  }

  function footer() {
    var f = document.querySelector('footer .site-footer') || document.querySelector('footer');
    var bottom = f && f.querySelector('.footer-bottom');
    if (!bottom) return false;
    if (f.querySelector('.tc-foot-links')) return true;
    var row = document.createElement('nav');
    row.className = 'tc-foot-links';
    row.setAttribute('aria-label', 'Site links');
    var seen = {};
    f.querySelectorAll('.footer-grid .footer-link').forEach(function (a) {
      var t = a.textContent.trim();
      if (!t || seen[t.toLowerCase()] || /@/.test(t)) return;
      seen[t.toLowerCase()] = 1;
      row.appendChild(a.cloneNode(true));
    });
    var name = document.createElement('div');
    name.className = 'tc-foot-name';
    name.textContent = 'Texas Northeastern Locomotive Shops';
    f.insertBefore(row, bottom);
    f.insertBefore(name, bottom);
    return true;
  }

  // Admin top bar logo: white version on dark, original on light.
  setInterval(function () {
    var im = document.querySelector('.ar-brand img');
    if (!im) return;
    if (!im.dataset.orig) im.dataset.orig = im.getAttribute('src');
    var want = document.documentElement.getAttribute('data-theme') === 'light' ? im.dataset.orig : 'img/tnls-logo-dark.png';
    if (im.getAttribute('src') !== want) im.setAttribute('src', want);
  }, 1000);

  // Christmas mode (html.xmas): its greeting sits in the old hidden hero, so show it in the intro.
  setInterval(function () {
    if (!document.documentElement.classList.contains('xmas')) return;
    var g = document.querySelector('.x-greet'), intro = document.querySelector('.tc-intro');
    if (g && intro && g.parentNode !== intro) intro.insertBefore(g, intro.firstChild);
  }, 1000);

  var n = 0;
  (function go() {
    var a = navGap(), b = home(), c = footer();
    if (++n < 60 && !(a && b && c)) setTimeout(go, n < 10 ? 300 : 1500);
  })();
})();
