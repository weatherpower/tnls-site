// Scheduled releases: a release with a go-live time shows on the site right away,
// but its download stays locked behind a countdown until that time.
// The time comes from the release's releaseAt (ms) in the database, or from SCHEDULE below.
(function () {
  if (window.__tnlsSchedule) return;
  window.__tnlsSchedule = true;

  // Release id -> go-live time. Used when the database can't store releaseAt.
  var SCHEDULE = {};
  var AFTER_SHOW_MS = 3 * 86400000; // homepage banner says "out now" for 3 days after

  function list() { try { return items || []; } catch (e) { return []; } }
  function admin() { try { return !!isAdmin; } catch (e) { return false; } }
  function escH(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function at(i) {
    if (!i) return 0;
    var t = Number(i.releaseAt) || 0;
    if (!t && SCHEDULE[i.id]) t = new Date(SCHEDULE[i.id]).getTime();
    return t || 0;
  }
  function locked(i) { var t = at(i); return t > Date.now(); }
  function whenText(t) {
    var d = new Date(t);
    var day = d.toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
    var hr = d.toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
    return day + ', ' + hr + ' Central';
  }
  function left(t) {
    var s = Math.max(0, Math.floor((t - Date.now()) / 1000));
    var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return (d ? d + 'd ' : '') + p(h) + 'h ' + p(m) + 'm ' + p(x) + 's';
  }

  var css = document.createElement('style');
  css.id = 'tnls-schedule-css';
  css.textContent =
    '.tnls-soon{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;cursor:default;opacity:1!important}' +
    '.tnls-soon b{font-weight:600}' +
    '.tnls-lockbox{border:1px solid var(--line,#343941);border-radius:4px;padding:14px 16px;margin:0 0 12px;background:var(--panel-2,#262a31)}' +
    '.tnls-lockbox .k{font-size:12px;letter-spacing:.12em;text-transform:uppercase;opacity:.7}' +
    '.tnls-lockbox .t{font-size:30px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.2;margin:4px 0}' +
    '.tnls-lockbox .w{font-size:14px;opacity:.85}' +
    '.tnls-cd{max-width:760px;margin:22px auto 6px;border:1px solid var(--line,#343941);border-top:3px solid var(--accent,#d63a44);border-radius:4px;background:rgba(20,22,27,.82);padding:16px 18px;text-align:center}' +
    '.tnls-cd .k{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent,#d63a44);font-weight:600}' +
    '.tnls-cd .n{font-size:18px;margin:6px 0 2px}' +
    '.tnls-cd .n button{all:unset;cursor:pointer;text-decoration:underline;text-underline-offset:3px}' +
    '.tnls-cd .t{font-size:34px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.02em;margin:6px 0 2px}' +
    '.tnls-cd .w{font-size:14px;opacity:.8}' +
    'html[data-theme=light] .tnls-cd{background:#fff}' +
    '@media(max-width:600px){.tnls-cd .t{font-size:26px}.tnls-lockbox .t{font-size:24px}}';
  document.head.appendChild(css);

  function soonButton(i) {
    return '<span class="mini-btn tnls-soon" title="Download opens ' + escH(whenText(at(i))) + '">Out <b data-cd-short="' + at(i) + '">' +
      escH(new Date(at(i)).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' })) + '</b></span>';
  }
  function swapDownload(html, i) {
    if (!locked(i) || admin()) return html;
    var id = String(i.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return html.replace(new RegExp('<button class="mini-btn download-btn[^>]*data-download-id="' + id + '"[^>]*>[\\s\\S]*?</button>'), soonButton(i));
  }

  function wrap(name, fn) {
    var orig = window[name];
    if (typeof orig !== 'function' || orig.__tnlsSched) return false;
    var w = fn(orig); w.__tnlsSched = true; window[name] = w; return true;
  }

  function install() {
    var ok = true;
    ok = wrap('card', function (o) { return function (e) { return swapDownload(o.apply(this, arguments), e); }; }) && ok;
    ok = wrap('releaseRow', function (o) { return function (e) { return swapDownload(o.apply(this, arguments), e); }; }) && ok;
    ok = wrap('openDownloadConfirm', function (o) {
      return function (e) { if (locked(e) && !admin()) return; return o.apply(this, arguments); };
    }) && ok;
    ok = wrap('renderFeaturedRelease', function (o) {
      return function () {
        var r = o.apply(this, arguments);
        var box = document.getElementById('featuredRelease');
        var b = box && box.querySelector('[data-release-id]');
        var it = b && list().find(function (x) { return String(x.id) === String(b.dataset.releaseId); });
        var lab = box && box.querySelector('.featured-caption span');
        if (it && lab && locked(it)) lab.textContent = 'Coming ' + whenText(at(it));
        return r;
      };
    }) && ok;
    ok = wrap('renderRelease', function (o) {
      return function (id) {
        var r = o.apply(this, arguments);
        var it = list().find(function (x) { return String(x.id) === String(id); });
        var host = document.getElementById('releaseContent');
        if (!it || !host) return r;
        var t = at(it), acts = host.querySelector('.release-actions');
        if (t && t > Date.now()) {
          host.querySelectorAll('.meta-box').forEach(function (m) {
            var b = m.querySelector('b');
            if (b && /status/i.test(b.textContent)) m.querySelector('span').textContent = 'Out ' + whenText(t);
          });
          var box = document.createElement('div');
          box.className = 'tnls-lockbox';
          box.innerHTML = '<div class="k">' + (admin() ? 'Scheduled. Only admins can download before then' : 'Download opens in') + '</div>' +
            '<div class="t" data-cd="' + t + '">' + left(t) + '</div><div class="w">' + escH(whenText(t)) + '</div>';
          if (acts) {
            acts.parentNode.insertBefore(box, acts);
            if (!admin()) { var d = acts.querySelector('.download-btn'); if (d) d.remove(); }
          }
        }
        if (admin() && acts && !acts.querySelector('.tnls-sched-btn')) {
          var s = document.createElement('button');
          s.type = 'button'; s.className = 'btn tnls-sched-btn';
          s.textContent = t ? 'Change Go-Live Time' : 'Set Go-Live Time';
          s.onclick = function () { setGoLive(it); };
          acts.insertBefore(s, acts.lastElementChild);
        }
        return r;
      };
    }) && ok;
    return ok;
  }

  function setGoLive(it) {
    var cur = at(it) ? new Date(at(it)) : new Date('2026-12-25T14:00:00Z');
    var def = cur.toLocaleString('sv-SE', { timeZone: 'America/Chicago' }).slice(0, 16);
    var v = prompt('Go-live time for "' + it.name + '" (Central time, YYYY-MM-DD HH:MM).\nLeave it empty to remove the countdown.', def);
    if (v === null) return;
    v = v.trim();
    var ts = null;
    if (v) {
      var m = v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
      if (!m) { alert('Use the form 2026-12-25 08:00'); return; }
      // Central offset for that date (CST -6 / CDT -5)
      var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 6, +m[5]);
      var hrs = +new Date(guess).toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false });
      ts = guess - ((hrs - +m[4] + 24) % 24) * 3600000;
    }
    db.ref('tnls/items/' + it.id).update({ releaseAt: ts, updatedAt: Date.now() })
      .then(function () { alert(ts ? 'Download opens ' + whenText(ts) + '.' : 'Countdown removed.'); })
      .catch(function (e) { alert('Could not save: ' + (e && e.message || e)); });
  }

  // Homepage countdown under the intro.
  function banner() {
    var intro = document.querySelector('.tc-intro');
    if (!intro) return;
    var now = Date.now();
    var sched = list().filter(function (i) {
      var t = at(i);
      return t && i.hidden !== true && t + AFTER_SHOW_MS > now;
    }).sort(function (a, b) { return at(a) - at(b); });
    var el = document.getElementById('tnlsCountdown');
    if (!sched.length) { if (el) el.remove(); return; }
    var t = at(sched[0]);
    var group = sched.filter(function (i) { return Math.abs(at(i) - t) < 3600000; });
    var names = group.map(function (i) { return '<button type="button" data-release-id="' + escH(i.id) + '">' + escH(i.name) + '</button>'; });
    var nameHTML = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
    var live = t <= now;
    var key = group.map(function (i) { return i.id + ':' + at(i) + ':' + i.name; }).join('|') + (live ? 'L' : 'S');
    if (!el) {
      el = document.createElement('div');
      el.id = 'tnlsCountdown'; el.className = 'tnls-cd';
      var wip = intro.querySelector('.tc-wip');
      intro.insertBefore(el, wip || null);
    }
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      el.innerHTML = live
        ? '<div class="k">Out now</div><div class="n">' + nameHTML + '</div><div class="w">Merry Christmas from TNLS. Free downloads on each release page.</div>'
        : '<div class="k">Christmas release</div><div class="n">' + nameHTML + '</div><div class="t" data-cd="' + t + '">' + left(t) + '</div><div class="w">' + escH(whenText(t)) + '</div>';
    }
  }

  var flipped = {};
  function tick() {
    document.querySelectorAll('[data-cd]').forEach(function (e) { e.textContent = left(+e.dataset.cd); });
    // When a release goes live, draw everything again so the download buttons come back.
    list().forEach(function (i) {
      var t = at(i);
      if (t && t <= Date.now() && !flipped[i.id] && t > Date.now() - 60000) {
        flipped[i.id] = 1;
        try { renderAll(); } catch (e) {}
      }
    });
    banner();
  }

  var tries = 0;
  (function go() {
    if (install()) { try { renderAll(); } catch (e) {} setInterval(tick, 1000); tick(); return; }
    if (++tries < 80) setTimeout(go, 250);
  })();
})();
