/* TNLS Horn Studio: turns a recording of a real horn into a 3-part Trainz hornsound
   (horn_start 0.35 s, seamless horn_loop, horn_stop, optional bell as "idle 1.wav") and
   downloads it as a ready _kuid_ folder in a zip. Runs entirely in the browser.
   The horn builder is the same method as the TNLS KRR and DQE horn packs (pack.py). */
(function () {
  'use strict';
  var SR = 44100;

  /* ---------------- small helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtT(t) { var m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }
  function rms(a, i0, i1) { var s = 0; i0 = Math.max(0, i0 | 0); i1 = Math.min(a.length, i1 | 0); for (var i = i0; i < i1; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, i1 - i0) + 1e-15); }
  function db(v) { return 20 * Math.log10(v + 1e-12); }
  function median(arr) { var b = Array.prototype.slice.call(arr).sort(function (x, y) { return x - y; }); return b.length ? b[b.length >> 1] : 0; }
  function sleep0() { return new Promise(function (r) { setTimeout(r, 0); }); }

  /* ---------------- filters (RBJ biquads, zero-phase like scipy sosfiltfilt) ---------------- */
  function biquad(type, f, q) {
    var w = 2 * Math.PI * f / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), b0, b1, b2, a0 = 1 + al;
    if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    else if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
    else { b0 = al; b1 = 0; b2 = -al; }                       // band-pass, 0 dB peak
    return [b0 / a0, b1 / a0, b2 / a0, (-2 * c) / a0, (1 - al) / a0];
  }
  function runBiquad(x, k, reverse) {
    var b0 = k[0], b1 = k[1], b2 = k[2], a1 = k[3], a2 = k[4], x1 = 0, x2 = 0, y1 = 0, y2 = 0, n = x.length, i, j, v, y;
    for (j = 0; j < n; j++) {
      i = reverse ? n - 1 - j : j; v = x[i];
      y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
    }
  }
  var BW6 = [0.5176, 0.7071, 1.9319], BW4 = [0.5412, 1.3066];
  function filtfilt(x, stages) { for (var r = 0; r < 2; r++) for (var s = 0; s < stages.length; s++) runBiquad(x, stages[s], r === 1); return x; }
  function hornFilter(x) { return filtfilt(x, BW6.map(function (q) { return biquad('hp', 240, q); }).concat(BW4.map(function (q) { return biquad('lp', 9000, q); }))); }
  function bandpass(x, f) { var k = biquad('bp', f, 20); return filtfilt(x, [k, k]); }

  /* ---------------- FFT (in place, radix 2) ---------------- */
  function fft(re, im) {
    var n = re.length, i, j, k, l, t;
    for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (l = 2; l <= n; l <<= 1) {
      var ang = -2 * Math.PI / l, wr = Math.cos(ang), wi = Math.sin(ang), h = l >> 1;
      for (i = 0; i < n; i += l) {
        var cr = 1, ci = 0;
        for (k = 0; k < h; k++) {
          var a = i + k, b = a + h, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  var hannCache = {};
  function hann(n) { if (!hannCache[n]) { var w = new Float64Array(n); for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); hannCache[n] = w; } return hannCache[n]; }
  /* power spectrum of x[i0 .. i0+len) zero-padded to nfft */
  function power(x, i0, len, nfft) {
    var re = new Float64Array(nfft), im = new Float64Array(nfft), w = hann(len), i;
    for (i = 0; i < len && i0 + i < x.length; i++) re[i] = (x[i0 + i] || 0) * w[i];
    fft(re, im); var p = new Float64Array(nfft / 2 + 1);
    for (i = 0; i <= nfft / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
    return p;
  }
  function peaksIn(p, fr0, fr1, binHz, minSepHz, maxN) {
    var out = [], i, b0 = Math.ceil(fr0 / binHz), b1 = Math.floor(fr1 / binHz);
    for (i = Math.max(1, b0); i < Math.min(p.length - 1, b1); i++) if (p[i] > p[i - 1] && p[i] >= p[i + 1]) out.push(i);
    out.sort(function (a, b) { return p[b] - p[a]; });
    var keep = [];
    for (i = 0; i < out.length && keep.length < maxN; i++) {
      var ok = true; for (var j = 0; j < keep.length; j++) if (Math.abs(out[i] - keep[j]) * binHz < minSepHz) ok = false;
      if (ok) keep.push(out[i]);
    }
    return keep;
  }

  /* ---------------- decoding ---------------- */
  function decode(arrayBuffer) {
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var ctx = new Ctx(1, 1, SR);
    return new Promise(function (res, rej) {
      var p = ctx.decodeAudioData(arrayBuffer, res, rej); if (p && p.then) p.then(res, rej);
    }).then(function (buf) {
      var n = buf.length, ch = buf.numberOfChannels, mono = new Float32Array(n);
      for (var c = 0; c < ch; c++) { var d = buf.getChannelData(c); for (var i = 0; i < n; i++) mono[i] += d[i] / ch; }
      return mono;
    });
  }

  /* ---------------- horn blast finder ---------------- */
  /* Works on a 11025 Hz copy: horn band 250-800 Hz energy well above the recording's floor,
     and tonal (energy packed into a few chord bins, unlike engine/wind noise). */
  async function findBlasts(raw, progress) {
    var D = 4, lp = new Float32Array(raw); filtfilt(lp, BW4.map(function (q) { return biquad('lp', 1800, q); }));
    var n = Math.floor(lp.length / D), x = new Float32Array(n), i;
    for (i = 0; i < n; i++) x[i] = lp[i * D];
    lp = null;
    var fs = SR / D, N = 1024, hop = Math.round(fs * 0.05), binHz = fs / N, b0 = Math.ceil(250 / binHz), b1 = Math.floor(800 / binHz);
    var frames = Math.max(0, Math.floor((n - N) / hop)), band = new Float32Array(frames), ton = new Float32Array(frames);
    var re = new Float64Array(N), im = new Float64Array(N), w = hann(N), tmp = [];
    for (var f = 0; f < frames; f++) {
      var o = f * hop; for (i = 0; i < N; i++) { re[i] = x[o + i] * w[i]; im[i] = 0; }
      fft(re, im); var tot = 0; tmp.length = 0;
      for (i = b0; i <= b1; i++) { var pw = re[i] * re[i] + im[i] * im[i]; tot += pw; tmp.push(pw); }
      tmp.sort(function (a, b) { return b - a; }); var top = 0; for (i = 0; i < 12; i++) top += tmp[i];
      band[f] = 10 * Math.log10(tot + 1e-20); ton[f] = top / (tot + 1e-20);
      if ((f & 1023) === 0) { if (progress) progress(f / frames); await sleep0(); }
    }
    var sorted = Array.prototype.slice.call(band).sort(function (a, b) { return a - b; });
    var floor = sorted[Math.floor(sorted.length * 0.3)] || -100;
    var on = new Uint8Array(frames);
    for (f = 0; f < frames; f++) on[f] = band[f] > floor + 12 && ton[f] > 0.55 ? 1 : 0;
    for (f = 1; f < frames - 2; f++) if (!on[f] && on[f - 1] && (on[f + 1] || on[f + 2])) on[f] = 1;   // bridge 50-100 ms dropouts
    var out = [], s = -1;
    for (f = 0; f <= frames; f++) {
      if (f < frames && on[f]) { if (s < 0) s = f; }
      else if (s >= 0) {
        if (f - s >= 12) {
          var t0 = (s * hop + N / 2) / fs, t1 = ((f - 1) * hop + N / 2) / fs, lv = 0, tv = 0;
          for (i = s; i < f; i++) { lv += band[i]; tv += ton[i]; }
          out.push({ on: t0, off: t1, len: t1 - t0, level: lv / (f - s) - floor, tonal: tv / (f - s) });
        }
        s = -1;
      }
    }
    out.forEach(function (b) { b.notes = chordOf(raw, b.on, b.off); });
    return { blasts: out, overview: x, overviewRate: fs };
  }
  function chordOf(raw, on, off) {
    var N = 16384, binHz = SR / N, acc = new Float64Array(N / 2 + 1), cnt = 0;
    var a = Math.round((on + 0.15) * SR), b = Math.round((off - 0.15) * SR) - N;
    for (var o = a; o <= Math.max(a, b); o += 4096) { var p = power(raw, o, N, N); for (var i = 0; i < p.length; i++) acc[i] += p[i]; cnt++; }
    var pk = peaksIn(acc, 230, 700, binHz, 22, 5), mx = 0;   // horn notes sit below ~700 Hz; above that it is mostly overtones
    pk.forEach(function (k) { mx = Math.max(mx, acc[k]); });
    return pk.filter(function (k) { return acc[k] > mx * 0.06; }).map(function (k) { return Math.round(k * binHz); }).sort(function (x, y) { return x - y; });
  }

  /* ---------------- 3-part horn builder (port of pack.py) ---------------- */
  function env20(x, i0, i1) { var w = SR / 50, e = []; for (var i = i0; i + w <= i1; i += w) e.push(db(rms(x, i, i + w))); return e; }
  function buildHorn(raw, on, off) {
    var r0 = Math.max(0, on - 2.2), r1 = Math.min(raw.length / SR, off + 2.2);
    var x = new Float32Array(raw.subarray(Math.round(r0 * SR), Math.round(r1 * SR))); hornFilter(x);
    var I = function (t) { return Math.round((t - r0) * SR); };
    // exact valve open/close: from the marked blast, walk out 20 ms at a time while the level stays within 12 dB of the blast's median (up to 1 s each way)
    var fr = SR / 50, base = Math.max(0, I(on - 1.0)), e = env20(x, base, Math.min(x.length, I(off + 1.0)));
    var c0 = Math.max(0, Math.round((I(on) - base) / fr)), c1 = Math.min(e.length - 1, Math.round((I(off) - base) / fr) - 1);
    if (c1 - c0 >= 4) {
      var inner = e.slice(c0 + Math.min(10, (c1 - c0) >> 2), c1 - Math.min(10, (c1 - c0) >> 2) + 1), med = median(inner);
      while (c0 > 0 && e[c0 - 1] > med - 12) c0--;
      while (c0 < c1 && e[c0] <= med - 12) c0++;
      while (c1 < e.length - 1 && e[c1 + 1] > med - 12) c1++;
      while (c1 > c0 && e[c1] <= med - 12) c1--;
      on = r0 + (base + c0 * fr) / SR; off = r0 + (base + (c1 + 1) * fr) / SR;
    }
    var L = off - on;
    if (L < 1.0) throw new Error('That blast is only ' + L.toFixed(2) + ' s long. Pick one that lasts at least 1 second.');
    var s0 = Math.max(0, I(on - 0.07)), s1 = s0 + Math.round(0.35 * SR);
    var N0 = Math.round(Math.min(2.3, Math.max(0.6, L - 0.58)) * SR);
    var xf = Math.round(Math.min(0.25, N0 / SR / 3) * SR);
    var start = x.slice(s0, s1), fi = Math.round(0.004 * SR), i;
    for (i = 0; i < fi; i++) start[i] *= i / fi;
    // loop length: the n near N0 whose last 0.25 s best matches the 0.25 s right before the loop starts (phase-matched wrap)
    var best = -1e18, N = N0;
    for (var n = N0 - SR / 100; n <= N0 + SR / 100; n++) {
      if (s1 + n > x.length) break;
      var c = 0; for (i = 0; i < xf; i++) c += x[s1 + n - xf + i] * x[s1 - xf + i];
      if (c > best) { best = c; N = n; }
    }
    var loop = x.slice(s1, s1 + N), t;
    for (i = 0; i < xf; i++) { t = (i / (xf - 1)) * Math.PI / 2; loop[N - xf + i] = x[s1 + N - xf + i] * Math.cos(t) + x[s1 - xf + i] * Math.sin(t); }
    var stopLen = Math.round(Math.min(1.05, Math.max(0.4, L - 0.52)) * SR), st = Math.max(0, I(off + 0.03) - stopLen);
    var stop = x.slice(st, st + stopLen), fo = Math.round(0.06 * SR);
    for (i = 0; i < fo; i++) stop[stopLen - fo + i] *= 1 - i / fo;
    // hold the loop at the level the start ends on (real blasts drift: distance, the engineer feathering the valve)
    var kk = SR / 20, target = rms(x, s1 - kk, s1 + kk), steps = Math.ceil(N / kk), gc = new Float64Array(steps);
    for (i = 0; i < steps; i++) gc[i] = Math.min(3, Math.max(0.5, target / rms(loop, i * kk - 3 * kk, i * kk + 3 * kk)));
    for (i = 0; i < N; i++) {
      var p = i / kk, a = Math.min(steps - 1, Math.floor(p)), b = Math.min(steps - 1, a + 1), g = gc[a] + (gc[b] - gc[a]) * (p - a);
      if (i >= N - xf) { t = ((i - (N - xf)) / (xf - 1)) * Math.PI / 2; g = g * Math.cos(t) * Math.cos(t) + Math.sin(t) * Math.sin(t); }
      loop[i] *= g;
    }
    var sg = target / rms(stop, 0, Math.round(0.25 * SR)); for (i = 0; i < stop.length; i++) stop[i] *= sg;
    var le = env20(loop, 0, loop.length), lm = le.reduce(function (s, v) { return s + v; }, 0) / le.length;
    var spread = Math.sqrt(le.reduce(function (s, v) { return s + (v - lm) * (v - lm); }, 0) / le.length);
    var G = Math.pow(10, (-10 - db(rms(loop, 0, loop.length))) / 20);
    [start, loop, stop].forEach(function (a) { for (var j = 0; j < a.length; j++) a[j] = soft(a[j] * G); });
    return { start: start, loop: loop, stop: stop, on: on, off: off, loopSec: N / SR, spread: spread, notes: chordOf(raw, on, off), short: L < 2.6 };
  }
  function soft(v) { var k = 0.85, a = Math.abs(v); if (a > k) v = Math.sign(v) * (k + (1 - k) * Math.tanh((a - k) / (1 - k))); return Math.max(-1, Math.min(1, v)); }

  /* ---------------- bell from the recording (same method as the KRR 3202 e-bell) ---------------- */
  function buildBell(raw, a, b) {
    if (b - a < 1.2) throw new Error('Mark at least 1.2 seconds where the bell rings.');
    var r0 = Math.max(0, a - 0.5), r1 = Math.min(raw.length / SR, b + 0.5);
    var x = new Float32Array(raw.subarray(Math.round(r0 * SR), Math.round(r1 * SR)));
    filtfilt(x, BW4.map(function (q) { return biquad('hp', 600, q); }));
    var I = function (t) { return Math.round((t - r0) * SR); };
    // 1) bell tones: narrow peaks (600-9000 Hz) whose loudness pulses at a steady beat
    var NP = 4096, hop = 512, bin = SR / NP, hopS = hop / SR, frames = [], o, k, i;
    for (o = I(a); o + NP <= I(b); o += hop) { var pw = power(x, o, NP, NP); frames.push(pw); }
    var T = frames.length; if (T < 40) throw new Error('Mark a longer stretch where the bell rings.');
    var lt = new Float64Array(NP / 2 + 1); frames.forEach(function (pw) { for (var j = 0; j < lt.length; j++) lt[j] += pw[j]; });
    var ltd = Array.prototype.map.call(lt, function (v) { return 10 * Math.log10(v + 1e-20); });
    var lag0 = Math.round(0.3 / hopS), lag1 = Math.min(Math.round(1.6 / hopS), T >> 1), cands = [];
    for (k = Math.ceil(600 / bin); k < Math.floor(9000 / bin); k++) {
      if (!(ltd[k] > ltd[k - 1] && ltd[k] >= ltd[k + 1])) continue;
      var prom = ltd[k] - median(ltd.slice(k - 40, k + 41)); if (prom < 4) continue;
      var e = frames.map(function (pw) { return 10 * Math.log10(pw[k - 1] + pw[k] + pw[k + 1] + 1e-20); });
      var m = e.reduce(function (s1, v) { return s1 + v; }, 0) / T, z = e.map(function (v) { return v - m; }), v0 = z.reduce(function (s1, v) { return s1 + v * v; }, 0) + 1e-9;
      var best = -1, bl = 0;
      for (var Lg = lag0; Lg <= lag1; Lg++) { var c = 0; for (i = 0; i + Lg < T; i++) c += z[i] * z[i + Lg]; c /= v0 * (T - Lg) / T; if (c > best) { best = c; bl = Lg; } }
      cands.push({ k: k, f: k * bin, ac: best, per: bl * hopS, z: z, prom: prom });
    }
    cands.sort(function (p1, p2) { return p2.ac - p1.ac; });
    if (!cands.length || cands[0].ac < 0.45) throw new Error('Could not hear a bell ringing at a steady beat there. Mark a stretch with at least 4 dings and less engine noise.');
    var period = cands[0].per;
    if (cands.length > 1 && Math.abs(cands[0].per / 2 - cands[1].per) < 0.12 * cands[1].per && cands[1].ac > 0.45) period = cands[1].per;   // strongest found every other ding
    var parts = [];
    cands.forEach(function (cd) {
      var r = cd.per / period, okP = Math.abs(r - 1) < 0.12;
      if (cd.ac >= 0.45 && okP && parts.every(function (q) { return Math.abs(q.f - cd.f) > 60; }) && parts.length < 6) parts.push(cd);
    });
    // 2) dings: where those tones jump up together
    var env = new Float64Array(T); parts.forEach(function (q) { var sd = Math.sqrt(q.z.reduce(function (s1, v) { return s1 + v * v; }, 0) / T) + 1e-9; for (i = 0; i < T; i++) env[i] += q.z[i] / sd; });
    var rise = new Float64Array(T); for (i = 2; i < T; i++) rise[i] = env[i] - env[i - 2];
    var rs = Array.prototype.slice.call(rise).sort(function (p1, p2) { return p1 - p2; }), thr = rs[Math.floor(T * 0.8)], gap = Math.round(0.6 * period / hopS), on = [];
    for (i = 2; i < T - 1; i++) {
      if (rise[i] < thr || rise[i] < rise[i - 1] || rise[i] < rise[i + 1]) continue;
      var t = (I(a) + (i - 1) * hop + NP / 2) / SR + r0;
      if (on.length && (t - on[on.length - 1]) < gap * hopS) { if (rise[i] > on.lastRise) { on[on.length - 1] = t; on.lastRise = rise[i]; } continue; }
      on.push(t); on.lastRise = rise[i];
    }
    on = on.slice();
    if (on.length < 3) throw new Error('Found ' + on.length + ' bell ding' + (on.length === 1 ? '' : 's') + ' there. Mark a stretch with at least 4 dings.');
    var comb = new Float32Array(x.length);
    parts.forEach(function (pt) { var y = bandpass(new Float32Array(x), pt.f); for (var j = 0; j < y.length; j++) comb[j] += y[j]; });
    // sharpen each ding time on the bell tones alone: where the bell gets to half its peak, 1 ms steps
    on = on.map(function (t0) {
      var c0 = I(t0 - 0.12), n1 = Math.round(0.20 * SR), w1 = Math.round(0.004 * SR), st = Math.round(0.001 * SR), ev = [], j, mxv = 0, base;
      for (j = 0; j + w1 < n1; j += st) { var v = rms(comb, c0 + j, c0 + j + w1); ev.push(v); }
      var pk = 0; ev.forEach(function (v, q) { if (v > mxv) { mxv = v; pk = q; } });
      base = Math.min.apply(null, ev.slice(0, Math.max(1, pk)));
      for (j = pk; j > 0 && ev[j] > base + 0.5 * (mxv - base); j--);
      return r0 + (c0 + j * st) / SR;
    });
    // line up every ding, average them, each one only up to its next strike
    var L = Math.round(period * SR), pre = Math.round(0.03 * SR), acc = new Float64Array(L), cnt = new Float64Array(L), ref = null, W = 600;
    on.forEach(function (t0, idx) {
      var i0 = I(t0) - pre, sh = 0;
      if (ref) {
        var bestc = -1e18; for (var s2 = -W; s2 <= W; s2 += 2) { var c = 0; for (var j = 0; j < L; j += 4) c += (comb[i0 + s2 + j] || 0) * ref[j]; if (c > bestc) { bestc = c; sh = s2; } }
      } else { ref = comb.slice(i0, i0 + L); }
      var nx = idx + 1 < on.length ? on[idx + 1] : t0 + period, m = Math.min(L, Math.round((nx - t0) * SR) - Math.round(0.01 * SR)), fdl = Math.round(0.04 * SR);
      for (var j2 = 0; j2 < L; j2++) {
        var wgt = j2 < m - fdl ? 1 : j2 < m ? (m - j2) / fdl : 0;
        acc[j2] += (comb[i0 + sh + j2] || 0) * wgt; cnt[j2] += wgt;
      }
    });
    var bell = new Float32Array(L), tail = Math.round(L * 0.66), mx = 0;
    for (i = 0; i < L; i++) { bell[i] = acc[i] / Math.max(cnt[i], 1e-3); if (i >= tail) bell[i] *= Math.pow(0.06, (i - tail) / (L - tail)); }
    var nX = Math.round(0.012 * SR); for (i = 0; i < nX; i++) { var r = i / nX; bell[i] = bell[i] * r + bell[L - nX + i] * (1 - r); }
    bell = bell.slice(0, L - nX);
    for (i = 0; i < bell.length; i++) mx = Math.max(mx, Math.abs(bell[i]));
    for (i = 0; i < bell.length; i++) bell[i] *= 0.85 / (mx || 1);
    return { bell: bell, period: bell.length / SR, dings: on.length, partials: parts.map(function (p) { return Math.round(p.f); }) };
  }

  /* ---------------- file writers ---------------- */
  function wav(sig) {
    var n = sig.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), i;
    function str(o, s) { for (var j = 0; j < s.length; j++) v.setUint8(o + j, s.charCodeAt(j)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
    for (i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(sig[i] * 32767))), true);
    return new Uint8Array(buf);
  }
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(d) { var c = 0xFFFFFFFF; for (var i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {   // files: [{name, data:Uint8Array}], stored (no compression)
    var enc = new TextEncoder(), parts = [], central = [], off = 0, now = new Date();
    var dosT = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dosD = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    files.forEach(function (f) {
      var nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true);
      h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nm, f.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dosT, true); c.setUint16(14, dosD, true); c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true);
      c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nm);
      off += 30 + nm.length + f.data.length;
    });
    var csz = central.reduce(function (s, a) { return s + a.length; }, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csz, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
  }
  function clean(s) { return String(s || '').replace(/["\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function pad(k) { return (k + '                                        ').slice(0, 40); }
  function configText(d, hasBell) {
    var kuid = d.version > 0 ? '<kuid2:' + d.user + ':' + d.num + ':' + d.version + '>' : '<kuid:' + d.user + ':' + d.num + '>';
    var L = [pad('kuid') + kuid, pad('username') + '"' + clean(d.username) + '"', pad('trainz-build') + '4.6', pad('category-class') + '"ZH"',
      pad('kind') + '"hornsound"', pad('two-part') + '1'];
    if (d.era) L.push(pad('category-era') + '"' + clean(d.era) + '"');
    if (d.region) L.push(pad('category-region') + '"' + clean(d.region) + '"');
    L.push(pad('description') + '"' + clean(d.description) + '"');
    L.push('thumbnails', '{', '  0', '  {', '    ' + ('image' + '                                        ').slice(0, 40) + '"thumbnail.jpg"',
      '    ' + ('width' + '                                        ').slice(0, 40) + '480', '    ' + ('height' + '                                        ').slice(0, 40) + '360', '  }', '}');
    L.push('kuid-table', '{', '}');
    return L.join('\r\n') + '\r\n';
  }

  /* ---------------- UI ---------------- */
  var S = { raw: null, dur: 0, blasts: [], ov: null, ovRate: 1, sel: -1, custom: null, bellSel: null, horn: null, bell: null, mode: 'horn', video: null, image: null, thumbX: 0.5, fileName: '' };
  var actx = null;
  function ac() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SR }); if (actx.state === 'suspended') actx.resume(); return actx; }
  function abuf(sig) { var b = ac().createBuffer(1, sig.length, SR); b.copyToChannel ? b.copyToChannel(sig, 0) : b.getChannelData(0).set(sig); return b; }

  function render(root) {
    root.innerHTML = [
      '<p class="hs-lead">Turn a recording of a real horn into a 3-part Trainz hornsound: a short start, a loop that repeats without a click, and a real stop. ',
      'Everything runs in your browser. Nothing is uploaded.</p>',
      '<p class="hs-rights">Only use recordings you made, or ones the person who recorded them said you can use. Give them credit in the details.</p>',

      '<div class="panel hs-step" id="hsStep1"><h3>1. Load a recording</h3>',
      '<label class="hs-drop" id="hsDrop"><input type="file" id="hsFile" accept="audio/*,video/*"><b>Choose a video or audio file</b><span>or drop it here. MP4, MOV, MP3, WAV, M4A and most phone videos work.</span></label>',
      '<div class="hs-yt" id="hsYt"><div class="hs-or">or get it from a YouTube video</div>',
      '<p class="hs-help">Paste a link and find the horn. Only use videos you made, or ones the person who recorded them said you can use.</p>',
      '<div class="hs-ytrow"><input id="hsYtUrl" type="url" placeholder="youtube.com/watch?v=... or youtu.be/..." autocomplete="off"><button class="btn" type="button" id="hsYtOpen">Open video</button></div>',
      '<div class="hs-ytframe hs-off" id="hsYtFrame"></div>',
      '<div class="hs-imp hs-off" id="hsImp"><div class="hs-sub">Import the audio</div>',
      '<p class="hs-help">Pulls up to 3 minutes of sound from the start time you pick. Signed-in TNLS members get 3 imports a day.</p>',
      '<div class="hs-row"><label class="hs-start">Start at <input id="hsImpStart" value="0:00" inputmode="numeric" autocomplete="off"></label>',
      '<button class="btn hs-mini" type="button" id="hsImpNow">Use the video\'s current time</button></div>',
      '<div class="hs-row"><button class="btn primary" type="button" id="hsImpBtn">Import 3 minutes</button><span class="hs-status" id="hsImpStatus"></span></div></div>',
      '<div class="hs-sub hs-off" id="hsRecHead">Or record it from this tab</div>',
      '<div class="hs-row hs-off" id="hsYtRec"><button class="btn primary" type="button" id="hsRecBtn">Record tab audio</button><span class="hs-status" id="hsRecStatus"></span></div>',
      '<ol class="hs-steps hs-off" id="hsYtHow"><li>Click <b>Record tab audio</b>.</li><li>In the box that opens, pick <b>This tab</b> (or the tab the video is playing in) and leave <b>Also share tab audio</b> turned on.</li><li>Play the video through the horn, then click <b>Stop recording</b>.</li></ol>',
      '<p class="hs-help hs-off" id="hsYtNo">Recording from a tab works in Chrome or Edge on a computer. On a phone, use Import above.</p>',
      '</div>',
      '<div class="hs-status" id="hsLoadStatus"></div></div>',

      '<div class="panel hs-step hs-off" id="hsStep2"><h3>2. Pick the horn</h3>',
      '<p class="hs-help">Horn blasts found in the recording are marked on the waveform. Click one, or drag across the waveform to mark one yourself. The longest steady blast makes the best loop.</p>',
      '<div class="hs-wave"><canvas id="hsWave" height="150"></canvas></div>',
      '<div class="hs-list" id="hsBlasts"></div>',
      '<div class="hs-row"><button class="btn" type="button" id="hsPlaySel">Play selection</button><button class="btn primary" type="button" id="hsBuild">Build the horn</button><span class="hs-status" id="hsBuildStatus"></span></div></div>',

      '<div class="panel hs-step hs-off" id="hsStep3"><h3>3. Listen</h3>',
      '<p class="hs-help">Hold the button down to blow the horn the way Trainz plays it: start, then the loop for as long as you hold, then the stop.</p>',
      '<div class="hs-row"><button class="btn primary hs-hornbtn" type="button" id="hsHorn">Hold to blow</button><button class="btn" type="button" id="hsShort">Short blast</button></div>',
      '<div class="hs-facts" id="hsFacts"></div></div>',

      '<div class="panel hs-step hs-off" id="hsStep4"><h3>4. Bell (optional)</h3>',
      '<p class="hs-help">Trainz locos play the horn asset\'s <i>idle 1.wav</i> as the bell. To use the loco\'s real bell, mark a stretch of the waveform where it rings with no crossing bells nearby.</p>',
      '<div class="hs-row"><label class="hs-radio"><input type="radio" name="hsBellMode" value="none" checked> No bell</label>',
      '<label class="hs-radio"><input type="radio" name="hsBellMode" value="rec"> Bell from this recording</label></div>',
      '<div class="hs-row hs-off" id="hsBellTools"><button class="btn" type="button" id="hsMarkBell">Mark the bell on the waveform</button><button class="btn primary" type="button" id="hsBuildBell">Build the bell</button><button class="btn" type="button" id="hsPlayBell">Play bell</button><span class="hs-status" id="hsBellStatus"></span></div></div>',

      '<div class="panel hs-step hs-off" id="hsStep5"><h3>5. Thumbnail</h3>',
      '<div class="hs-thumb"><canvas id="hsThumb" width="480" height="360"></canvas><div class="hs-thumbctl">',
      '<div id="hsVidCtl" class="hs-off"><label>Frame <input type="range" id="hsFrame" min="0" max="1000" value="0"></label><span class="hs-status" id="hsFrameT"></span></div>',
      '<label>Left / right <input type="range" id="hsCrop" min="0" max="100" value="50"></label>',
      '<label class="btn hs-filebtn">Use a picture instead<input type="file" id="hsImg" accept="image/*"></label>',
      '<p class="hs-help">480 x 360, the size Trainz shows in Content Manager. Show the loco the horn belongs to.</p></div></div></div>',

      '<div class="panel hs-step hs-off" id="hsStep6"><h3>6. Details</h3><div class="hs-form">',
      '<label>Name in Content Manager<input id="hsName" maxlength="80" placeholder="KRR 3380 Horn"></label>',
      '<label>Recorded by<input id="hsBy" maxlength="60" placeholder="Your name or channel"></label>',
      '<label>Your kuid number<input id="hsUser" inputmode="numeric" placeholder="e.g. 1095623"></label>',
      '<label>Asset number<input id="hsNum" inputmode="numeric" placeholder="e.g. 100500"></label>',
      '<label>Version<input id="hsVer" inputmode="numeric" value="1"></label>',
      '<label>Source link (optional)<input id="hsSrc" maxlength="120" placeholder="youtube.com/watch?v=..."></label>',
      '<label>Era<select id="hsEra"><option>2020s</option><option>2010s</option><option>2000s</option><option>1990s</option><option>1980s</option><option>1970s</option><option>1960s</option><option value="">Not set</option></select></label>',
      '<label>Region<select id="hsRegion"><option>US</option><option>CA</option><option>MX</option><option>AU</option><option>UK</option><option value="">Not set</option></select></label>',
      '<label class="hs-wide">Description<textarea id="hsDesc" rows="3" maxlength="400"></textarea></label>',
      '</div><p class="hs-help">Use your own kuid number and an asset number you have not used before. Quote marks are removed so the config always loads.</p>',
      '<details class="hs-cfg"><summary>Show config.txt</summary><pre id="hsCfg"></pre></details></div>',

      '<div class="panel hs-step hs-off" id="hsStep7"><h3>7. Download</h3>',
      '<p class="hs-help">You get a zip with one <b>_kuid_</b> folder inside. Unzip it, then drag that folder into Content Manager with Trainz at the launcher. Then open your loco for edit, set its <i>hornsound</i> to this kuid and submit.</p>',
      '<div class="hs-row"><button class="btn primary" type="button" id="hsZip">Download the horn</button><span class="hs-status" id="hsZipStatus"></span></div></div>'
    ].join('');
    bind();
  }

  function setOn(id, on) { var e = $(id); if (e) e.classList.toggle('hs-off', !on); }
  function status(id, txt, bad) { var e = $(id); if (e) { e.textContent = txt || ''; e.classList.toggle('hs-bad', !!bad); } }

  function bind() {
    var f = $('hsFile'), drop = $('hsDrop');
    f.addEventListener('change', function () { if (f.files[0]) loadFile(f.files[0]); });
    ['dragover', 'dragenter'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('hs-hover'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('hs-hover'); }); });
    drop.addEventListener('drop', function (e) { var file = e.dataTransfer.files[0]; if (file) loadFile(file); });
    bindYouTube();
    waveEvents($('hsWave'));
    window.addEventListener('resize', drawWave);
    $('hsPlaySel').addEventListener('click', function () { var r = selRange(); if (r) playRaw(r[0] - 0.4, r[1] + 0.4); });
    $('hsBuild').addEventListener('click', doBuild);
    hornButton($('hsHorn'));
    $('hsShort').addEventListener('click', function () { if (!S.horn) return; var h = blow(); setTimeout(h, 250); });
    document.querySelectorAll('input[name=hsBellMode]').forEach(function (r) {
      r.addEventListener('change', function () { var rec = document.querySelector('input[name=hsBellMode]:checked').value === 'rec'; setOn('hsBellTools', rec); if (!rec) { S.bell = null; S.mode = 'horn'; status('hsBellStatus', ''); } drawWave(); updateCfg(); });
    });
    $('hsMarkBell').addEventListener('click', function () { S.mode = 'bell'; status('hsBellStatus', 'Drag across the waveform where the bell rings.'); drawWave(); });
    $('hsBuildBell').addEventListener('click', doBell);
    $('hsPlayBell').addEventListener('click', function () { if (!S.bell) return; var s = ac().createBufferSource(); s.buffer = abuf(S.bell.bell); s.loop = true; s.connect(ac().destination); s.start(); s.stop(ac().currentTime + 4); });
    $('hsFrame').addEventListener('input', function () { if (S.video) { S.video.currentTime = S.video.duration * this.value / 1000; } });
    $('hsCrop').addEventListener('input', function () { S.thumbX = this.value / 100; drawThumb(); });
    $('hsImg').addEventListener('change', function () {
      var file = this.files[0]; if (!file) return; var img = new Image();
      img.onload = function () { S.image = img; drawThumb(); }; img.src = URL.createObjectURL(file);
    });
    ['hsName', 'hsBy', 'hsUser', 'hsNum', 'hsVer', 'hsSrc', 'hsEra', 'hsRegion'].forEach(function (id) { $(id).addEventListener('input', function () { autoDesc(); updateCfg(); }); });
    $('hsDesc').addEventListener('input', function () { this.dataset.edited = '1'; updateCfg(); });
    $('hsZip').addEventListener('click', doZip);
  }

  /* ---- record from a YouTube video playing in a tab (tab audio capture, nothing downloaded) ---- */
  var REC_MAX = 180;
  function ytParse(s) {
    s = (s || '').trim(); if (!s) return null;
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    var u; try { u = new URL(s); } catch (e) { return null; }
    var host = u.hostname.replace(/^www\.|^m\./, ''), id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else { var m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/); if (m) id = m[2]; }
    }
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    var t = u.searchParams.get('t') || u.searchParams.get('start') || '', start = 0, mm;
    if (/^\d+s?$/.test(t)) start = parseInt(t, 10);
    else if ((mm = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/))) start = (+(mm[1] || 0)) * 3600 + (+(mm[2] || 0)) * 60 + (+(mm[3] || 0));
    return { id: id, start: start, url: 'https://youtu.be/' + id + (start ? '?t=' + start : '') };
  }
  function canTabRecord() {
    var md = navigator.mediaDevices;
    var phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
    return !!(md && md.getDisplayMedia && window.MediaRecorder) && !phone;
  }
  var REC = { rec: null, stream: null, chunks: [], t0: 0, timer: 0, yt: null };
  function bindYouTube() {
    var ok = canTabRecord();
    var open = function () {
      var y = ytParse($('hsYtUrl').value);
      if (!y) { status('hsRecStatus', ''); status('hsLoadStatus', 'That does not look like a YouTube link. Paste the whole link from the address bar or the Share button.', true); return; }
      status('hsLoadStatus', ''); if (!REC.rec) status('hsRecStatus', '');
      REC.yt = y;
      var fr = $('hsYtFrame');
      fr.innerHTML = '<div id="hsYtPlayer"><iframe src="https://www.youtube-nocookie.com/embed/' + y.id + '?rel=0&playsinline=1&enablejsapi=1&origin=' + encodeURIComponent(location.origin) + (y.start ? '&start=' + y.start : '') +
        '" title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>' +
        '<p class="hs-help">Video won\'t play here? <a href="' + y.url + '" target="_blank" rel="noopener">Open it on YouTube</a> and find the time there.</p>';
      setOn('hsYtFrame', true);
      setOn('hsImp', true); $('hsImpStart').value = fmtClock(y.start || 0); hookPlayer();
      setOn('hsRecHead', ok); setOn('hsYtRec', ok); setOn('hsYtHow', ok); setOn('hsYtNo', !ok);
      impQuota();
      var src = $('hsSrc'); if (src && !src.value) { src.value = y.url; autoDesc(); updateCfg(); }
    };
    $('hsYtOpen').addEventListener('click', open);
    $('hsYtUrl').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); open(); } });
    $('hsRecBtn').addEventListener('click', function () { if (REC.rec) stopRec(); else startRec(); });
    $('hsImpBtn').addEventListener('click', doImport);
    $('hsImpNow').addEventListener('click', function () {
      var t = YTP.player && YTP.player.getCurrentTime ? YTP.player.getCurrentTime() : 0;
      if (t > 0) $('hsImpStart').value = fmtClock(Math.max(0, Math.floor(t) - 5));
      else status('hsImpStatus', 'Play the video to the horn first, then click this.');
    });
    try { firebase.auth().onAuthStateChanged(function () { if (REC.yt) impQuota(); }); } catch (e) {}
  }
  async function startRec() {
    status('hsRecStatus', '');
    var stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'include', systemAudio: 'include'
      });
    } catch (e) { status('hsRecStatus', 'Recording was cancelled.', true); return; }
    var at = stream.getAudioTracks();
    if (!at.length) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      status('hsRecStatus', 'No sound was shared. Try again, pick a tab, and leave "Also share tab audio" turned on.', true); return;
    }
    stream.getVideoTracks().forEach(function (t) { t.enabled = false; });
    var astream = new MediaStream(at);
    var mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].filter(function (m) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); })[0];
    var rec;
    try { rec = mime ? new MediaRecorder(astream, { mimeType: mime, audioBitsPerSecond: 256000 }) : new MediaRecorder(astream); }
    catch (e) { stream.getTracks().forEach(function (t) { t.stop(); }); status('hsRecStatus', 'Your browser could not record that tab.', true); return; }
    REC.rec = rec; REC.stream = stream; REC.chunks = []; REC.t0 = Date.now();
    rec.ondataavailable = function (e) { if (e.data && e.data.size) REC.chunks.push(e.data); };
    rec.onstop = finishRec;
    at[0].addEventListener('ended', function () { if (REC.rec) stopRec(); });
    rec.start(500);
    $('hsRecBtn').textContent = 'Stop recording';
    $('hsRecBtn').classList.add('hs-recording');
    REC.timer = setInterval(function () {
      var s = (Date.now() - REC.t0) / 1000;
      status('hsRecStatus', 'Recording ' + fmtT(s) + ' - play the horn now.');
      if (s >= REC_MAX) stopRec();
    }, 250);
  }
  function stopRec() {
    clearInterval(REC.timer);
    var r = REC.rec; REC.rec = null;
    if (r && r.state !== 'inactive') r.stop();
    if (REC.stream) REC.stream.getTracks().forEach(function (t) { t.stop(); });
    REC.stream = null;
    $('hsRecBtn').textContent = 'Record tab audio';
    $('hsRecBtn').classList.remove('hs-recording');
  }
  async function finishRec() {
    var blob = new Blob(REC.chunks, { type: (REC.chunks[0] && REC.chunks[0].type) || 'audio/webm' });
    REC.chunks = [];
    if (blob.size < 2000) { status('hsRecStatus', 'Nothing was recorded. Make sure the video is playing with sound.', true); return; }
    status('hsRecStatus', 'Recorded ' + fmtT((Date.now() - REC.t0) / 1000) + '.');
    var name = REC.yt ? 'YouTube ' + REC.yt.id : 'tab recording';
    try { await loadArrayBuffer(await blob.arrayBuffer(), name, null); }
    catch (e) { status('hsLoadStatus', 'Could not read that recording. Try recording again.', true); }
  }

  /* ---- import from YouTube through the TNLS importer (signed-in members, 3 a day) ---- */
  var YT_API = window.HS_YT_API || 'https://40-160-93-213.sslip.io';
  var YTP = { player: null, api: null };
  function fmtClock(s) { s = Math.max(0, Math.floor(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function parseClock(v) { var p = String(v || '').trim().split(':').map(function (n) { return parseInt(n, 10) || 0; }); var t = 0; p.forEach(function (n) { t = t * 60 + n; }); return t; }
  function hookPlayer() {
    YTP.player = null;
    var make = function () { try { YTP.player = new YT.Player($('hsYtPlayer').querySelector('iframe')); } catch (e) {} };
    if (window.YT && YT.Player) return make();
    if (!YTP.api) {
      YTP.api = [];
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { if (prev) try { prev(); } catch (e) {} ; YTP.api.forEach(function (f) { f(); }); YTP.api = []; };
      var sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
    }
    YTP.api.push(make);
  }
  function fbUser() { try { return firebase.auth().currentUser; } catch (e) { return null; } }
  function signInPrompt() { try { if (typeof openAuth === 'function') return openAuth(); } catch (e) {} location.hash = 'join'; }
  async function impQuota() {
    var u = fbUser(), b = $('hsImpBtn');
    if (!u) { b.textContent = 'Sign in to import'; status('hsImpStatus', 'YouTube import is for signed-in TNLS members.'); return; }
    b.textContent = 'Import 3 minutes';
    if (!u.emailVerified) { status('hsImpStatus', 'Verify your email on your TNLS account to use YouTube import.', true); return; }
    try {
      var r = await fetch(YT_API + '/quota', { headers: { Authorization: 'Bearer ' + await u.getIdToken() } });
      var j = await r.json();
      if (r.ok) status('hsImpStatus', j.admin ? 'No daily limit on your account.' : j.left + ' of ' + j.limit + ' imports left today.', j.left === 0 && !j.admin);
      else status('hsImpStatus', j.error || '', true);
    } catch (e) { status('hsImpStatus', 'The importer is offline right now. You can still record from the tab.', true); }
  }
  async function doImport() {
    var u = fbUser();
    if (!u) return signInPrompt();
    if (!REC.yt) return;
    var b = $('hsImpBtn'); if (b.disabled) return;
    var start = parseClock($('hsImpStart').value);
    b.disabled = true; status('hsImpStatus', 'Importing from ' + fmtClock(start) + ' ... this can take up to a minute.');
    try {
      var r = await fetch(YT_API + '/import', { method: 'POST', headers: { Authorization: 'Bearer ' + await u.getIdToken(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: REC.yt.url, start: start }) });
      if (!r.ok) { var j = {}; try { j = await r.json(); } catch (e) {} status('hsImpStatus', j.error || 'Import failed. Try again.', true); return; }
      var left = r.headers.get('X-Uses-Left'), title = decodeURIComponent(r.headers.get('X-Title') || '') || ('YouTube ' + REC.yt.id);
      var buf = await r.arrayBuffer();
      status('hsImpStatus', 'Imported.' + (left !== null && +left < 50 ? ' ' + left + ' left today.' : ''));
      await loadArrayBuffer(buf, title + ' (from ' + fmtClock(start) + ')', null);
    } catch (e) { status('hsImpStatus', 'Could not reach the importer. Try again, or record from the tab.', true); }
    finally { b.disabled = false; }
  }

  async function loadFile(file) {
    status('hsLoadStatus', 'Reading ' + file.name + ' ...');
    try {
      var buf = await file.arrayBuffer();
      await loadArrayBuffer(buf, file.name, /^video\//.test(file.type) ? URL.createObjectURL(file) : null);
    } catch (e) { status('hsLoadStatus', 'Could not get any sound out of that file. It may have no sound track, or your browser cannot play that format. Try an MP4, MP3 or WAV.', true); }
  }
  async function loadArrayBuffer(buf, name, videoUrl) {
    S.fileName = name || 'recording'; S.horn = null; S.bell = null; S.sel = -1; S.custom = null; S.bellSel = null; S.image = null;
    status('hsLoadStatus', 'Decoding audio ...');
    S.raw = await decode(buf); S.dur = S.raw.length / SR;
    status('hsLoadStatus', 'Looking for horn blasts ...');
    var r = await findBlasts(S.raw, function (p) { status('hsLoadStatus', 'Looking for horn blasts ... ' + Math.round(p * 100) + '%'); });
    S.blasts = r.blasts; S.ov = r.overview; S.ovRate = r.overviewRate;
    // try each blast (longest 10) and pick the one that makes the steadiest full-length loop
    status('hsLoadStatus', 'Checking which blast loops best ...'); await sleep0();
    var byLen = S.blasts.map(function (b, i) { return i; }).sort(function (p1, p2) { return S.blasts[p2].len - S.blasts[p1].len; }).slice(0, 10);
    var best = -1, bs = 1e9;
    for (var q = 0; q < byLen.length; q++) {
      var b = S.blasts[byLen[q]];
      try { var h = buildHorn(S.raw, b.on, b.off); b.spread = h.spread; b.full = !h.short; } catch (e) { continue; }
      var sc = b.spread + (b.full ? 0 : 2); if (sc < bs) { bs = sc; best = byLen[q]; }
      await sleep0();
    }
    S.sel = best;
    status('hsLoadStatus', S.fileName + ': ' + fmtT(S.dur) + ' long, ' + S.blasts.length + ' horn blast' + (S.blasts.length === 1 ? '' : 's') + ' found.');
    setOn('hsStep2', true);
    if (videoUrl) setupVideo(videoUrl); else { S.video = null; setOn('hsVidCtl', false); }
    listBlasts(); drawWave();
    return S.blasts;
  }
  function selRange() { if (S.custom) return S.custom; var b = S.blasts[S.sel]; return b ? [b.on, b.off] : null; }

  function quality(b) {
    if (b.spread == null) return b.len < 1 ? 'Too short' : '-';
    if (!b.full) return 'Short';
    return b.spread < 0.8 ? 'Best' : b.spread < 1.5 ? 'Good' : 'Uneven';
  }
  function listBlasts() {
    var box = $('hsBlasts');
    if (!S.blasts.length) { box.innerHTML = '<p class="hs-help">No clear horn blasts were found. Drag across the waveform to mark the horn yourself.</p>'; return; }
    box.innerHTML = '<table><thead><tr><th></th><th>Starts</th><th>Length</th><th>Tones (Hz)</th><th>Loop</th><th></th></tr></thead><tbody>' +
      S.blasts.map(function (b, i) {
        return '<tr data-i="' + i + '" class="' + (i === S.sel && !S.custom ? 'hs-sel' : '') + '"><td>' + (i + 1) + '</td><td>' + fmtT(b.on) + '</td><td>' + b.len.toFixed(1) + ' s</td><td class="hs-tones">' + (b.notes.join(' / ') || '-').replace(/ \/ /g, '&thinsp;/&thinsp;') +
          '</td><td>' + quality(b) + '</td><td><button class="btn hs-mini" type="button" data-play="' + i + '">Play</button></td></tr>';
      }).join('') + '</tbody></table>';
    box.querySelectorAll('tr[data-i]').forEach(function (tr) {
      tr.addEventListener('click', function (e) {
        var i = +tr.dataset.i;
        if (e.target.dataset.play != null) { playRaw(S.blasts[i].on - 0.4, S.blasts[i].off + 0.4); return; }
        S.sel = i; S.custom = null; listBlasts(); drawWave();
      });
    });
  }

  /* waveform */
  var drag = null;
  function drawWave() {
    var c = $('hsWave'); if (!c || !S.ov) return;
    var w = c.clientWidth || 800, h = 150, dpr = window.devicePixelRatio || 1; c.width = w * dpr; c.height = h * dpr;
    var g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var css = getComputedStyle(document.body), fg = css.getPropertyValue('--c-text').trim() || '#eee', mu = css.getPropertyValue('--c-muted').trim() || '#999';
    g.clearRect(0, 0, w, h);
    var X = function (t) { return t / S.dur * w; };
    var per = S.ov.length / w, cols = new Float32Array(w), x, i;
    for (x = 0; x < w; x++) { var a0 = Math.floor(x * per), a1 = Math.floor((x + 1) * per), mx = 0; for (i = a0; i < a1; i++) { var v = Math.abs(S.ov[i]); if (v > mx) mx = v; } cols[x] = mx; }
    var top = Array.prototype.slice.call(cols).sort(function (p1, p2) { return p1 - p2; })[Math.floor(w * 0.995)] || 1;
    g.globalAlpha = 0.55; g.fillStyle = mu;
    for (x = 0; x < w; x++) { var hh = Math.min(h / 2 - 16, cols[x] / top * (h / 2 - 16)); g.fillRect(x, h / 2 - hh, 1, Math.max(1, hh * 2)); }
    g.globalAlpha = 1;
    var mark = function (a, b, col, bar) { g.fillStyle = col; g.fillRect(X(a), 16, Math.max(2, X(b) - X(a)), h - 32); g.fillStyle = bar; g.fillRect(X(a), 0, Math.max(2, X(b) - X(a)), 14); };
    S.blasts.forEach(function (b, i2) { var on = i2 === S.sel && !S.custom; mark(b.on, b.off, on ? 'rgba(200,48,58,.45)' : 'rgba(200,48,58,.18)', on ? '#c8303a' : 'rgba(200,48,58,.55)'); });
    if (S.custom) mark(S.custom[0], S.custom[1], 'rgba(200,48,58,.45)', '#c8303a');
    if (S.bellSel) mark(S.bellSel[0], S.bellSel[1], 'rgba(80,140,220,.40)', '#4f8bdc');
    g.fillStyle = fg; g.font = '12px ' + (css.getPropertyValue('--c-font') || 'sans-serif');
    g.fillStyle = '#fff'; S.blasts.forEach(function (b, i3) { if (X(b.off) - X(b.on) > 9) g.fillText(String(i3 + 1), X(b.on) + 2, 11); }); g.fillStyle = fg;
    var step = S.dur > 600 ? 120 : S.dur > 120 ? 30 : S.dur > 30 ? 10 : 2;
    g.fillStyle = mu; for (var t = step; t < S.dur; t += step) g.fillText(fmtT(t).replace('.0', ''), X(t) + 2, h - 4);
    c.style.cursor = S.mode === 'bell' ? 'crosshair' : 'pointer';
  }
  function waveEvents(c) {
    var T = function (e) { var r = c.getBoundingClientRect(); return Math.max(0, Math.min(S.dur, (e.clientX - r.left) / r.width * S.dur)); };
    c.addEventListener('pointerdown', function (e) { if (!S.raw) return; drag = { a: T(e), b: T(e) }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', function (e) {
      if (!drag) return; drag.b = T(e);
      var r = [Math.min(drag.a, drag.b), Math.max(drag.a, drag.b)];
      if (r[1] - r[0] > 0.1) { if (S.mode === 'bell') S.bellSel = r; else S.custom = r; drawWave(); }
    });
    c.addEventListener('pointerup', function (e) {
      if (!drag) return; var a = Math.min(drag.a, drag.b), b = Math.max(drag.a, drag.b); drag = null;
      if (b - a < 0.1) {   // a click: pick the blast under it
        if (S.mode === 'bell') return;
        var t = a; S.blasts.forEach(function (bl, i) { if (t >= bl.on - 0.3 && t <= bl.off + 0.3) { S.sel = i; S.custom = null; } });
      } else if (S.mode === 'bell') { S.bellSel = [a, b]; status('hsBellStatus', 'Bell marked: ' + fmtT(a) + ' to ' + fmtT(b) + '. Now build it.'); S.mode = 'horn'; }
      else { S.custom = [a, b]; }
      listBlasts(); drawWave();
    });
  }
  var playing = null;
  function playRaw(a, b) {
    if (!S.raw) return; if (playing) try { playing.stop(); } catch (e) { }
    a = Math.max(0, a); b = Math.min(S.dur, b);
    var src = ac().createBufferSource(); src.buffer = abuf(S.raw.subarray(Math.round(a * SR), Math.round(b * SR))); src.connect(ac().destination); src.start(); playing = src;
  }

  async function doBuild() {
    var r = selRange(); if (!r) { status('hsBuildStatus', 'Pick a blast first.', true); return; }
    status('hsBuildStatus', 'Building ...'); await sleep0();
    try { S.horn = buildHorn(S.raw, r[0], r[1]); }
    catch (e) { status('hsBuildStatus', e.message, true); return; }
    var h = S.horn;
    status('hsBuildStatus', 'Built from ' + fmtT(h.on) + ' to ' + fmtT(h.off) + '.');
    $('hsFacts').innerHTML = '<dl><dt>Start</dt><dd>0.35 s</dd><dt>Loop</dt><dd>' + h.loopSec.toFixed(2) + ' s, level steady within ' + h.spread.toFixed(1) + ' dB</dd><dt>Stop</dt><dd>' + (h.stop.length / SR).toFixed(2) + ' s</dd><dt>Notes</dt><dd>' + (h.notes.join(' / ') || '-') + ' Hz</dd></dl>' +
      (h.short ? '<p class="hs-help">This blast is short, so the loop is shorter than 2.3 s. A longer blast from the same horn will loop more naturally.</p>' : '');
    ['hsStep3', 'hsStep4', 'hsStep5', 'hsStep6', 'hsStep7'].forEach(function (id) { setOn(id, true); });
    if (S.video && !S.image) { S.video.currentTime = Math.min(S.video.duration || 0, h.off + 1.5); $('hsFrame').value = Math.round((h.off + 1.5) / (S.video.duration || 1) * 1000); }
    autoDesc(); updateCfg(); drawThumb();
  }
  function doBell() {
    if (!S.bellSel) { status('hsBellStatus', 'Mark the bell on the waveform first.', true); return; }
    status('hsBellStatus', 'Building bell ...');
    setTimeout(function () {
      try { S.bell = buildBell(S.raw, S.bellSel[0], S.bellSel[1]); status('hsBellStatus', 'Bell built from ' + S.bell.dings + ' dings, one ring every ' + S.bell.period.toFixed(2) + ' s, tones ' + S.bell.partials.join(' / ') + ' Hz.'); }
      catch (e) { S.bell = null; status('hsBellStatus', e.message, true); }
      autoDesc(); updateCfg();
    }, 20);
  }

  /* horn playback the way Trainz does it */
  function blow() {
    var h = S.horn, c = ac(), t0 = c.currentTime + 0.02, out = c.createGain(); out.connect(c.destination);
    var s1 = c.createBufferSource(); s1.buffer = abuf(h.start); s1.connect(out); s1.start(t0);
    var lp = c.createBufferSource(); lp.buffer = abuf(h.loop); lp.loop = true; lp.connect(out); lp.start(t0 + h.start.length / SR);
    return function release() {
      var now = c.currentTime, at = Math.max(now, t0 + h.start.length / SR);
      try { lp.stop(at + 0.012); } catch (e) { }
      var fade = c.createGain(); fade.gain.setValueAtTime(1, at); fade.gain.linearRampToValueAtTime(0, at + 0.012);
      try { lp.disconnect(); lp.connect(fade); fade.connect(out); } catch (e) { }
      var sp = c.createBufferSource(); sp.buffer = abuf(h.stop); sp.connect(out); sp.start(at);
    };
  }
  function hornButton(b) {
    var rel = null;
    var down = function (e) { e.preventDefault(); if (!S.horn || rel) return; rel = blow(); b.classList.add('hs-down'); };
    var up = function () { if (rel) { rel(); rel = null; b.classList.remove('hs-down'); } };
    b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
    b.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(e); });
    b.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') up(); });
  }

  /* thumbnail */
  function setupVideo(url) {
    var v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    v.addEventListener('seeked', function () { $('hsFrameT').textContent = fmtT(v.currentTime); drawThumb(); });
    v.addEventListener('loadeddata', function () { drawThumb(); });
    S.video = v; setOn('hsVidCtl', true);
  }
  function drawThumb() {
    var c = $('hsThumb'); if (!c) return; var g = c.getContext('2d'), src = S.image || S.video, sw, sh;
    g.fillStyle = '#222'; g.fillRect(0, 0, 480, 360);
    if (!src) { g.fillStyle = '#888'; g.font = '16px sans-serif'; g.textAlign = 'center'; g.fillText('Choose a picture for the thumbnail', 240, 185); g.textAlign = 'start'; return; }
    sw = src.videoWidth || src.naturalWidth; sh = src.videoHeight || src.naturalHeight; if (!sw || !sh) return;
    var cw = Math.min(sw, sh * 4 / 3), ch = cw * 3 / 4, x0 = (sw - cw) * S.thumbX, y0 = (sh - ch) / 2;
    g.drawImage(src, x0, y0, cw, ch, 0, 0, 480, 360);
  }

  /* details + config */
  function details() {
    return {
      username: $('hsName').value || 'Horn', by: clean($('hsBy').value), user: ($('hsUser').value || '').replace(/\D/g, ''), num: ($('hsNum').value || '').replace(/\D/g, ''),
      version: Math.max(0, parseInt($('hsVer').value, 10) || 0), src: clean($('hsSrc').value), era: $('hsEra').value, region: $('hsRegion').value, description: $('hsDesc').value
    };
  }
  function autoDesc() {
    var d = $('hsDesc'); if (!d || d.dataset.edited) return; var x = details();
    d.value = clean(x.username) + (x.by ? ', recorded by ' + x.by : '') + (x.src ? ' (' + x.src + ')' : '') + '. 3-part horn: 0.35 s start, ' +
      (S.horn ? S.horn.loopSec.toFixed(1) : '2.3') + ' s loop, stop' + (S.bell ? '; idle 1 is the loco bell from the same recording' : '') + '. Made with TNLS Horn Studio.';
  }
  function updateCfg() { var p = $('hsCfg'); if (p) p.textContent = configText(details(), !!S.bell); }

  async function doZip() {
    var d = details();
    if (!S.horn) { status('hsZipStatus', 'Build the horn first (step 2).', true); return; }
    if (!d.user || !d.num) { status('hsZipStatus', 'Fill in your kuid number and an asset number (step 6).', true); return; }
    status('hsZipStatus', 'Packing ...');
    var dir = '_kuid_' + d.user + '_' + d.num + '_/', enc = new TextEncoder();
    var files = [{ name: dir + 'config.txt', data: enc.encode(configText(d, !!S.bell)) },
      { name: dir + 'horn_start.wav', data: wav(S.horn.start) }, { name: dir + 'horn_loop.wav', data: wav(S.horn.loop) }, { name: dir + 'horn_stop.wav', data: wav(S.horn.stop) }];
    if (S.bell) files.push({ name: dir + 'idle 1.wav', data: wav(S.bell.bell) });
    drawThumb();
    var jpg = await new Promise(function (res) { $('hsThumb').toBlob(res, 'image/jpeg', 0.9); });
    files.push({ name: dir + 'thumbnail.jpg', data: new Uint8Array(await jpg.arrayBuffer()) });
    var blob = zip(files), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = '_kuid_' + d.user + '_' + d.num + '_.zip'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    status('hsZipStatus', 'Downloaded ' + a.download + ' (' + Math.round(blob.size / 1024) + ' KB).');
    return blob;
  }

  function init() { var root = $('hornStudio'); if (root && !root.dataset.ready) { root.dataset.ready = '1'; render(root); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.TNLSHornStudio = { loadArrayBuffer: loadArrayBuffer, buildHorn: buildHorn, buildBell: buildBell, findBlasts: findBlasts, state: S, select: function (i) { S.sel = i; S.custom = null; listBlasts(); drawWave(); }, build: doBuild, zip: doZip, configText: configText, markBell: function (a, b) { S.bellSel = [a, b]; drawWave(); }, makeBell: doBell };
})();
