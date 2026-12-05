/* Keystone Piano - microphone note detection (PA.PitchListener).
 * Pipeline: mic -> AudioWorklet (or ScriptProcessor) -> Tracker.process(block)
 *   Tracker: decimate to ~22-24 kHz -> 2048-sample Hann frames every 256 samples (~11 ms)
 *   -> zero-padded FFT -> interpolated spectral peaks above an adaptive floor
 *   -> harmonic matching of all 88 piano notes (inharmonic partial model, detune tolerant)
 *   -> iterative "best note + octave check + harmonic subtraction" (polyphony)
 *   -> per-note energy history: note-on on confirmed rising notes, re-strike and note-off logic.
 * Everything that runs live is the same code exercised by PA.PitchListener.createTracker. */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var PA = root.PA = root.PA || {};

  var LO = 36, NN = 55, KMAX = 16, MAXP = 160, HL = 40;
  var LN10_20 = Math.LN10 / 20;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function midi0(f, a4) { return Math.round(69 + 12 * Math.log(f / a4) / Math.LN2); }

  // ---------------------------------------------------------------- FFT (radix-2, in place)
  function FFT(n) {
    this.n = n;
    this.cos = new Float64Array(n >> 1); this.sin = new Float64Array(n >> 1);
    for (var i = 0; i < n >> 1; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = -Math.sin(2 * Math.PI * i / n); }
    this.rev = new Uint32Array(n);
    var bits = Math.round(Math.log(n) / Math.LN2);
    for (i = 0; i < n; i++) { var r = 0, x = i; for (var b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } this.rev[i] = r; }
  }
  FFT.prototype.run = function (re, im) {
    var n = this.n, rev = this.rev, c = this.cos, s = this.sin, i, j, t;
    for (i = 0; i < n; i++) { j = rev[i]; if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var size = 2; size <= n; size <<= 1) {
      var half = size >> 1, step = n / size;
      for (i = 0; i < n; i += size) {
        for (j = 0, t = 0; j < half; j++, t += step) {
          var a = i + j, b = a + half, wr = c[t], wi = s[t];
          var xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  };

  // ---------------------------------------------------------------- frame analyzer
  // Holds all buffers; run(frame) fills peaks, per-note evidence and the selected note set.
  function Analyzer(fs, N, opts) {
    opts = opts || {};
    this.fs = fs; this.N = N; this.NF = N * 2; this.NH = N; // bins 0..N of a 2N FFT
    this.fft = new FFT(N);
    this.re = new Float64Array(N); this.im = new Float64Array(N);
    this.twc = new Float64Array(N + 2); this.tws = new Float64Array(N + 2);
    for (var t = 0; t <= N + 1; t++) { this.twc[t] = Math.cos(Math.PI * t / N); this.tws[t] = -Math.sin(Math.PI * t / N); }
    this.win = new Float32Array(N);
    var sum = 0, i;
    for (i = 0; i < N; i++) { this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / N); sum += this.win[i]; }
    for (i = 0; i < N; i++) this.win[i] *= 2 / sum; // sinusoid of amplitude A -> peak magnitude A
    this.binHz = fs / this.NF;
    this.b0 = Math.max(2, Math.floor(24 / this.binHz));
    this.fmax = Math.min(0.45 * fs, 9000);
    this.b1 = Math.min(this.NH - 2, Math.floor(this.fmax / this.binHz));
    this.W = Math.max(3, Math.round(40 / this.binHz));
    this.L = new Float32Array(this.NH + 2).fill(-200); this.onsetL = new Float32Array(this.NH + 2).fill(-200); this.tmp = new Float32Array(this.NH + 1);
    this.P = new Float32Array(this.NH + 2); this.ls = new Float32Array(this.NH + 1); this.nfP = new Float32Array(this.NH + 1);
    this.pIdx = new Int16Array(this.NH + 2); this.invBin = 1 / (fs / this.NF); this.stt = new Float64Array(NN * (KMAX + 1));
    this.gA = new Float32Array(this.NH + 1); this.hA = new Float32Array(this.NH + 1);
    this.lf = new Float32Array(this.NH + 1); this.nfInit = false;
    this.pf = new Float32Array(MAXP); this.pa = new Float32Array(MAXP); this.pr = new Float32Array(MAXP);
    this.pd = new Float32Array(MAXP); this.pb = new Float32Array(MAXP); this.np = 0;
    this.sortTmp = new Float32Array(MAXP * 4);
    this.cf = new Float32Array(MAXP * 4); this.cd = new Float32Array(MAXP * 4); this.cb = new Float32Array(MAXP * 4);
    this.f0 = new Float64Array(NN); this.B = new Float64Array(NN); this.K = new Int32Array(NN);
    this.E = new Float32Array(NN); this.F0e = new Float32Array(NN);
    this.valid = new Uint8Array(NN); this.nm = new Uint8Array(NN);
    this.Eo = new Float32Array(NN); this.So = new Float32Array(NN); this.NEo = new Float32Array(NN); this.nmo = new Uint8Array(NN);
    this.hk = new Int16Array(NN * KMAX); this.ak = new Float32Array(KMAX + 2);
    this.odd = 0; this.even = 0; this.oddCnt = 0;
    this.sel = new Int16Array(8); this.selS = new Float32Array(8); this.selF = new Float32Array(8); this.nSel = 0;
    this.taken = new Uint8Array(NN);
    this.maxDb = -200; this.useNoise = !!opts.useNoise;
    this.setTuning(opts.a4 || 440);
    this.setSensitivity(opts.sensitivity == null ? 0.5 : opts.sensitivity);
    this.maxPoly = opts.polyphonic === false ? 2 : (opts.maxNotes || 4);
    this.dynRange = opts.dynRange || 50; this.subG = 1.6;
  }
  Analyzer.prototype.setTuning = function (a4) {
    this.a4 = clamp(+a4 || 440, 380, 480);
    for (var i = 0; i < NN; i++) {
      var m = LO + i, f = this.a4 * Math.pow(2, (m - 69) / 12);
      this.f0[i] = f;
      this.B[i] = 1e-4; // guitar strings: B ~ 0.2..5e-4; matching re-anchors on found partials
      this.K[i] = Math.max(1, Math.min(KMAX, Math.floor(this.fmax / (f * 1.02))));
      for (var k = 1; k <= KMAX; k++) this.stt[i * (KMAX + 1) + k] = Math.sqrt(1 + this.B[i] * k * k);
    }
  };
  Analyzer.prototype.setSensitivity = function (s) {
    s = clamp(+s, 0, 1); this.sens = s;
    this.mNoise = 16 - 8 * s;    // dB above tracked (smoothed) noise floor
    this.mLocal = 13 - 6 * s;    // dB above local spectral valley floor
    this.absMin = -60 - 30 * s;  // dBFS (partial amplitude)
    this.polyRatio = 0.18 - 0.08 * s; // (linear amplitude salience)
  };

  Analyzer.prototype.spectrum = function (frame, off) {
    // real FFT of the zero-padded windowed frame via a half-length complex FFT
    var N = this.N, h = N, re = this.re, im = this.im, w = this.win, i, L = this.L, P = this.P;
    for (i = 0; i < N >> 1; i++) {
      re[i] = frame[(off + 2 * i) % N] * w[2 * i]; im[i] = frame[(off + 2 * i + 1) % N] * w[2 * i + 1];
    }
    for (; i < h; i++) { re[i] = 0; im[i] = 0; }
    this.fft.run(re, im);
    var W = this.W, lo = Math.max(1, this.b0 - 2 * W), hi = Math.min(this.NH, this.b1 + 2 * W), tc = this.twc, ts = this.tws, mx = -200;
    for (i = lo - 1; i <= hi + 1; i++) {
      var k = i % h, j = (h - i) % h;
      var zr = re[k], zi = im[k], cr = re[j], ci = -im[j];
      var er = (zr + cr) * 0.5, ei = (zi + ci) * 0.5, or = (zi - ci) * 0.5, oi = -(zr - cr) * 0.5;
      var xr = er + or * tc[i] - oi * ts[i], xi = ei + or * ts[i] + oi * tc[i];
      var pw = xr * xr + xi * xi + 1e-20, v = 4.342944819 * Math.log(pw);
      P[i] = pw; L[i] = v;
      if (i >= this.b0 && i <= this.b1 && v > mx) mx = v;
    }
    this.maxDb = mx;
    // local valley floor: running min (van Herk / Gil-Werman) then box average, radius W
    var tmp = this.tmp, gA = this.gA, hA = this.hA, lf = this.lf, bs = 2 * W + 1, n = hi - lo + 1, q;
    for (q = 0; q < n; q++) { v = L[lo + q]; gA[q] = (q % bs === 0 || v < gA[q - 1]) ? v : gA[q - 1]; }
    for (q = n - 1; q >= 0; q--) { v = L[lo + q]; hA[q] = (q === n - 1 || (q + 1) % bs === 0 || v < hA[q + 1]) ? v : hA[q + 1]; }
    for (q = 0; q < n; q++) {
      var qa = q - W < 0 ? 0 : q - W, qb = q + W >= n ? n - 1 : q + W;
      var m1 = hA[qa], m2 = gA[qb]; tmp[lo + q] = m1 < m2 ? m1 : m2;
    }
    var acc = 0, cnt = 0, ad, rm;
    for (i = lo; i <= Math.min(hi, lo + W); i++) { acc += tmp[i]; cnt++; }
    for (i = lo; i <= hi; i++) {
      lf[i] = acc / cnt; ad = i + W + 1; rm = i - W;
      if (ad <= hi) { acc += tmp[ad]; cnt++; }
      if (rm >= lo) { acc -= tmp[rm]; cnt--; }
    }
    if (this.useNoise) { // frequency-smoothed power for the noise-floor tracker
      var ls = this.ls; acc = 0; cnt = 0;
      for (i = lo; i <= Math.min(hi, lo + W); i++) { acc += P[i]; cnt++; }
      for (i = lo; i <= hi; i++) {
        ls[i] = acc / cnt; ad = i + W + 1; rm = i - W;
        if (ad <= hi) { acc += P[ad]; cnt++; }
        if (rm >= lo) { acc -= P[rm]; cnt--; }
      }
    }
  };

  // stationary noise floor (power): follows the smoothed spectrum down instantly, rises slowly
  Analyzer.prototype.updateNoise = function (rise) {
    var nfP = this.nfP, ls = this.ls, i;
    if (!this.nfInit) { for (i = 0; i <= this.NH; i++) nfP[i] = ls[i] || 1e-20; this.nfInit = true; return; }
    for (i = this.b0; i <= this.b1; i++) { var v = nfP[i] * rise; nfP[i] = ls[i] < v ? ls[i] : v; }
  };

  Analyzer.prototype.peaks = function () {
    var L = this.L, lf = this.lf, nfP = this.nfP, P = this.P, n = 0, cap = MAXP * 4, mNl = Math.exp(this.mNoise * 0.2302585);
    var glob = Math.max(this.absMin, this.maxDb - this.dynRange), useN = this.useNoise && this.nfInit;
    var mL = this.mLocal, cf = this.cf, cd = this.cd, cb = this.cb;
    for (var b = this.b0; b <= this.b1 && n < cap; b++) {
      var c = L[b];
      if (c <= L[b - 1] || c < L[b + 1] || c < glob || c < lf[b] + mL) continue;
      if (useN && P[b] < nfP[b] * mNl) continue;
      var a = L[b - 1], d = L[b + 1], den = a - 2 * c + d, p = den < 0 ? 0.5 * (a - d) / den : 0;
      if (p > 0.5) p = 0.5; else if (p < -0.5) p = -0.5;
      cf[n] = (b + p) * this.binHz; cd[n] = c - 0.25 * (a - d) * p; cb[n] = b + p; n++;
    }
    // sidelobe / leakage rejection: drop peaks far below a close neighbour
    var lim = 5.2 * this.NF / this.N, i, j;
    var keepThr = -1e9;
    if (n > MAXP) { // keep only the strongest MAXP
      var st = this.sortTmp; for (i = 0; i < n; i++) st[i] = cd[i];
      var sub = st.subarray(0, n); sub.sort(); keepThr = sub[n - MAXP];
    }
    var np = 0;
    for (i = 0; i < n; i++) {
      if (cd[i] < keepThr) continue;
      var drop = false;
      for (j = i - 1; j >= 0 && cb[i] - cb[j] < lim; j--) if (cd[j] - cd[i] > 24) { drop = true; break; }
      if (!drop) for (j = i + 1; j < n && cb[j] - cb[i] < lim; j++) if (cd[j] - cd[i] > 24) { drop = true; break; }
      if (drop || np >= MAXP) continue;
      this.pf[np] = cf[i]; this.pd[np] = cd[i]; this.pa[np] = Math.exp(cd[i] * LN10_20); this.pb[np] = cb[i]; np++;
    }
    this.np = np;
    // bin -> first peak at or above that bin (for O(1) peak search)
    var pIdx = this.pIdx, k = 0;
    for (i = 0; i <= this.NH; i++) { while (k < np && this.pb[k] < i) k++; pIdx[i] = k; }
  };

  // strongest peak (by amps) with frequency in [lo, hi]; -1 if none
  Analyzer.prototype.find = function (lo, hi, amps, minA) {
    var pf = this.pf, best = -1, bv = minA, bi = (lo * this.invBin) | 0, np = this.np;
    if (bi > this.NH) return -1;
    for (var i = this.pIdx[bi]; i < np && pf[i] <= hi; i++) if (pf[i] >= lo && amps[i] > bv) { bv = amps[i]; best = i; }
    return best;
  };

  var TOL1 = Math.pow(2, 58 / 1200), TOL2 = Math.pow(2, 32 / 1200);
  // Match harmonic series of note index mi against peaks (amps = original or residual amplitudes).
  // Fills hk/ak, E, F0e, nm, valid, odd/even sums; returns salience (0 if not a plausible note).
  Analyzer.prototype.match = function (mi, amps, minA, full) {
    var f0 = this.f0[mi], B = this.B[mi], K = this.K[mi], base = mi * KMAX, ak = this.ak, pf = this.pf;
    var aF = 0, aK = 0, aA = 0, S = 0, E = 0, nm = 0, fs = 0, ws = 0, mx = 0, odd = 0, even = 0, oc = 0, k, NE = 0;
    var P = this.P, nfP = this.nfP, bh = this.binHz, Kc = K < 10 ? K : 10, stt = this.stt, sb = mi * (KMAX + 1);
    for (k = 1; k <= K; k++) {
      var st = stt[sb + k], pred, tol;
      if (aK) { pred = aF / (aK * stt[sb + aK]) * k * st; tol = nm >= 2 ? TOL2 : TOL1; }
      else { pred = f0 * k * st; tol = TOL1; }
      var p = this.find(pred / tol, pred * tol, amps, minA);
      if (p >= 0) {
        var a = amps[p], sa = Math.sqrt(a);
        this.hk[base + k - 1] = p; ak[k - 1] = a; nm++;
        if (a > aA) { aF = pf[p]; aK = k; aA = a; } // predict further partials from the strongest one
        if (k <= 12) S += a;
        if (!full || k <= Kc) E += a * a; if (a > mx) mx = a;
        if (k <= 6) { fs += pf[p] / (k * st) * a; ws += a; }
        if (k <= 8) { if (k & 1) { odd += sa; if (k > 1) oc++; } else even += sa; }
        if (full && k <= Kc) NE += nfP[Math.round(pf[p] / bh)];
      } else {
        this.hk[base + k - 1] = -1; ak[k - 1] = 0;
        if (full && k <= Kc) { var bb = Math.round(pred / bh); E += nfP[bb]; NE += nfP[bb]; } // no peak: noise level
      }
    }
    for (; k <= KMAX; k++) { this.hk[base + k - 1] = -1; ak[k - 1] = 0; }
    this.E[mi] = E; this.nm[mi] = nm; if (full) this.NEo[mi] = NE; this.F0e[mi] = ws > 0 ? fs / ws : f0;
    this.odd = odd; this.even = even; this.oddCnt = oc;
    var ok = nm > 0;
    if (ok && K >= 3 && nm < 2) ok = false;
    if (ok && ak[0] <= 0) { // fundamental not a separate peak: accept energy merged into a neighbour's peak
      var b1 = Math.round(f0 * stt[sb + 1] / bh), q1 = P[b1]; if (P[b1 - 1] > q1) q1 = P[b1 - 1]; if (P[b1 + 1] > q1) q1 = P[b1 + 1];
      if (q1 > 0.01 * mx * mx && this.find(f0 * 0.94, f0 * 1.06, amps, 1e-9) >= 0) ak[0] = Math.sqrt(q1) * 0.5;
    }
    if (ok) {
      var n6 = 0; for (k = 0; k < 6 && k < K; k++) if (ak[k] > 0) n6++;
      if (f0 >= 300) { if (ak[0] < 0.08 * mx || (K >= 8 && n6 < 3)) ok = false; }
      else if (ak[0] >= 0.1 * mx) { if (n6 < 3) ok = false; } // clear fundamental
      else { // guitar bass: weak or missing fundamental (body/mic roll-off); the series must still be
        // well populated with odd members (an octave-up note's series has no odd partials of this one)
        var n27 = 0, odd27 = 0, n10 = 0, th = 0.03 * mx;
        for (k = 1; k < 7 && k < K; k++) if (ak[k] > th) { n27++; if (!(k & 1)) odd27++; }
        for (k = 0; k < 10 && k < K; k++) if (ak[k] > 0) n10++;
        if (n27 < 4 || odd27 < 2 || n10 < 5 || ak[1] + ak[2] < 0.3 * mx) ok = false;
      }
    }
    if (ok && K >= 4 && odd < 0.35 * even) ok = false;
    if (ok) { // energy must not sit in one high partial (that would be another note's fundamental)
      var km = 0; for (k = 1; k < K; k++) if (ak[k] > ak[km]) km = k;
      if (km >= 2 && f0 >= 150) { var lowSum = 0; for (k = 0; k < km; k++) lowSum += ak[k]; if (lowSum < 0.4 * ak[km]) ok = false; }
    }
    this.valid[mi] = ok ? 1 : 0;
    return ok ? S : 0;
  };

  // Is the octave below a better explanation? (true note's odd partials present)
  Analyzer.prototype.lowerOctaveBetter = function (mi, amps, minA) {
    if (mi < 12) return false;
    var s = this.match(mi - 12, amps, minA);
    return s > 0 && this.oddCnt >= 2 && this.odd >= 0.5 * this.even;
  };

  // Full analysis of one frame. frame: ring buffer (length N) with oldest sample at off.
  Analyzer.prototype.run = function (frame, off, poly) {
    this.spectrum(frame, off || 0);
    if (this.useNoise) this.updateNoise(this.noiseRise || 1.01);
    this.peaks();
    var np = this.np, pa = this.pa, pr = this.pr, i, mi, minA = 1e-9;
    for (mi = 0; mi < NN; mi++) this.So[mi] = this.match(mi, pa, minA, this.useNoise);
    this.Eo.set(this.E); this.nmo.set(this.nm); // original-spectrum note energies (used by the tracker)
    for (i = 0; i < np; i++) pr[i] = pa[i];
    this.nSel = 0; this.taken.fill(0);
    var S1 = 0, maxPoly = poly ? this.maxPoly : 2;
    for (var it = 0; it < maxPoly; it++) {
      var best = -1, bs = 0;
      for (mi = 0; mi < NN; mi++) {
        if (this.taken[mi] || this.nmo[mi] < 2 && this.K[mi] >= 3 || this.nmo[mi] < 1) continue;
        var s = it === 0 ? this.So[mi] : this.matchResid(mi, pr, pa);
        if (s > bs) { bs = s; best = mi; }
      }
      if (best < 0) break;
      var amps = it === 0 ? pa : pr;
      for (var g = 0; g < 3 && best >= 12 && !this.taken[best - 12] && this.lowerOctaveBetter(best, amps, minA); g++) best -= 12;
      bs = it === 0 ? this.match(best, pa, minA) : this.matchResid(best, pr, pa);
      if (bs <= 0) break;
      if (it === 0) S1 = bs;
      else {
        if (bs < this.polyRatio * S1) break;
        // far above an already found note (beyond its matched partials): likely its high partial
        for (var q = 0, hp = false, oc = false; q < this.nSel; q++) {
          if (this.F0e[best] > this.selF[q] * KMAX * 0.95) hp = true;
          var dm = midi0(this.F0e[best], this.a4) - this.sel[q]; if (dm === 12 || dm === 19 || dm === 24) oc = true;
        }
        if ((hp && bs < 0.5 * S1) || (oc && bs < 0.35 * S1)) { this.taken[best] = 1; it--; continue; }
      }
      var f = this.F0e[best], midi = midi0(f, this.a4);
      this.taken[best] = 1;
      var si = midi - LO;
      if (si >= 0 && si < NN && !this.taken[si]) this.taken[si] = 1;
      this.sel[this.nSel] = midi; this.selS[this.nSel] = bs; this.selF[this.nSel] = f; this.nSel++;
      this.subtract(best, pr);
    }
  };

  // residual match: partial counts only if most of its energy is unexplained
  Analyzer.prototype.matchResid = function (mi, pr, pa) {
    var s = this.match(mi, pr, 1e-9);
    if (s <= 0) return 0;
    var base = mi * KMAX, k, good = 0, p;
    for (k = 0; k < Math.min(this.K[mi], 6); k++) { p = this.hk[base + k]; if (p >= 0 && pr[p] >= 0.4 * pa[p]) good++; }
    p = this.hk[base];
    if (good < 2 && this.K[mi] >= 3) return 0;
    if (this.f0[mi] >= 120 && (p < 0 || pr[p] < 0.4 * pa[p])) return 0;
    return s;
  };

  // Evidence that note mi is really an upper partial of a lower note that is still emerging
  // (bass partials resolve later than treble ones): unexplained peaks at the lower note's own partials.
  var ROOTS = [12, 19, 24, 28], ROOTQ = [2, 3, 4, 5];
  Analyzer.prototype.rootEvidence = function (mi) {
    var pa = this.pa, base = mi * KMAX, mx = 0, k, j;
    for (k = 0; k < this.K[mi]; k++) { var p = this.hk[base + k]; if (p >= 0 && pa[p] > mx) mx = pa[p]; }
    for (j = 0; j < 4; j++) {
      var r = mi - ROOTS[j]; if (r < 0) break;
      this.match(r, pa, 1e-9, false);
      var c = 0, rb = r * KMAX;
      for (k = 1; k <= 9 && k <= this.K[r]; k++) {
        if (k % ROOTQ[j] === 0) continue;
        var q = this.hk[rb + k - 1];
        if (q >= 0 && pa[q] >= 0.1 * mx && this.pd[q] > this.onsetL[Math.round(this.pb[q])] + 6) c++; // new since the onset
      }
      if (c >= 2) { // ...and new energy (peak or not) below mi, at the lower note's first partials
        var below = 0, fr = this.f0[r];
        for (k = 1; k < ROOTQ[j]; k++) { // a tonal (locally peaked) component that grew since the onset
          var fk = fr * k * this.stt[r * (KMAX + 1) + k], lo = Math.floor(fk * 0.97 * this.invBin), hi = Math.ceil(fk * 1.03 * this.invBin), Lr = this.L;
          for (var bb = Math.max(lo, 2); bb <= hi; bb++) {
            var lv = Lr[bb];
            if (lv >= Lr[bb - 1] && lv >= Lr[bb + 1] && lv > Lr[bb - 2] && lv > Lr[bb + 2] && lv > this.onsetL[bb] + 10 && lv > this.maxDb - 40) {
              var pi = this.find(fk * 0.97, fk * 1.03, pa, 1e-9);
              if (pi < 0 || this.pr[pi] > 0.5 * pa[pi]) { below++; break; } // not already explained by a detected note
            }
          }
        }
        if (below) { this.match(mi, pa, 1e-9, false); return true; }
      }
    }
    this.match(mi, pa, 1e-9, false);
    return false;
  };

  Analyzer.prototype.subtract = function (mi, pr) {
    var base = mi * KMAX, K = this.K[mi], k, ak = this.ak;
    for (k = 0; k < K; k++) { var p = this.hk[base + k]; ak[k] = p >= 0 ? pr[p] : 0; }
    for (k = 0; k < K; k++) {
      p = this.hk[base + k]; if (p < 0) continue;
      var sm = (k > 0 ? ak[k - 1] : ak[k]) + ak[k] + (k + 1 < K ? ak[k + 1] : ak[k]);
      var rem = Math.min(pr[p], sm / 3 * this.subG);
      pr[p] -= rem;
    }
  };

  // ---------------------------------------------------------------- tuner-grade monophonic pitch (McLeod NSDF)
  // n(tau) = 2 r(tau) / m(tau) (ACF via FFT), first key maximum above KTH * best one (octave-safe),
  // cosine-model peak interpolation, then refined over all period multiples inside the window
  // (error of the long lag divided by the number of periods -> well under 1 cent on steady tones).
  var KTH = 0.86;
  function Mpm() { this.N = 0; }
  Mpm.prototype.size = function (N) {
    if (this.N >= N) return;
    var F = 1; while (F < 2 * N) F <<= 1;
    this.N = N; this.F = F; this.fft = new FFT(F);
    this.re = new Float64Array(F); this.im = new Float64Array(F); this.x = new Float64Array(N); this.nsdf = new Float64Array(N);
    this.kmT = new Int32Array(64); this.kmV = new Float64Array(64); this.sc = new Float64Array(F >> 1);
  };
  // frame: ring buffer of length N with oldest sample at off (or a plain array with off = 0)
  Mpm.prototype.run = function (frame, off, N, sr, fmin, fmax) {
    this.size(N);
    var x = this.x, i, mean = 0, e = 0, len = frame.length;
    for (i = 0; i < N; i++) { x[i] = frame[(off + i) % len]; mean += x[i]; }
    mean /= N;
    for (i = 0; i < N; i++) { x[i] -= mean; e += x[i] * x[i]; }
    this.rms = Math.sqrt(e / N); this.T = 0; this.clarity = 0;
    if (e < N * 1e-12) return false;
    this.nsdfOf(x, N, e);
    var n = this.nsdf, tMax = this.tMax;
    // key maxima (one per positive lobe) in the period range
    var tLo = Math.max(2, Math.floor(sr / fmax)), tHi = Math.min(tMax - 1, Math.ceil(sr / fmin)), nk = 0, best = 0;
    i = 1; while (i < tHi && n[i] > 0) i++;            // leave the zero-lag lobe
    while (i < tHi && nk < 64) {
      while (i < tHi && n[i] <= 0) i++;
      var bi = -1, bv = 0;
      while (i <= tHi && n[i] > 0) { if (n[i] > bv && n[i] >= n[i - 1] && n[i] >= n[i + 1]) { bv = n[i]; bi = i; } i++; }
      if (bi >= tLo) { this.kmT[nk] = bi; this.kmV[nk] = bv; nk++; if (bv > best) best = bv; }
    }
    if (!nk) return false;
    var pick = 0; while (this.kmV[pick] < KTH * best) pick++;
    var T = this.peakAt(this.kmT[pick]), c = this.kmV[pick];
    if (T <= 0) return false;
    // octave check: odd partials of f/2 present in the spectrum -> the period is twice as long
    if (2 * T < tHi) {
      var dv = this.subCheck(x, N, sr / T, sr, Math.max(fmin, sr / tHi));
      if (dv > 1) { var T2 = this.peakAt(dv * T); if (T2 > 0 && this.pv > c + 0.01) { T = T2; c = this.pv; } }
    }
    this.clarity = c; this.nk = nk; this.best = best;
    // precise period from the low partials: zero-phase lowpass at 3 f0, NSDF again, refine over multiples
    var d = this.lowpass(x, N, 3 / T);
    if (d) { for (i = 0; i < N - d; i++) x[i] = x[i + d]; }
    this.nsdfOf(x, N - d, -1);
    var Tr = this.refine(Math.round(T));
    this.T = Tr > 0 && Math.abs(Tr - T) < 0.03 * T ? Tr : T;
    return true;
  };
  // NSDF of x[0..N) into this.nsdf (e = energy, or -1 to compute)
  Mpm.prototype.nsdfOf = function (x, N, e) {
    var re = this.re, im = this.im, F = this.F, i, a, b;
    if (e < 0) { e = 0; for (i = 0; i < N; i++) e += x[i] * x[i]; }
    for (i = 0; i < F; i++) { re[i] = i < N ? x[i] : 0; im[i] = 0; }
    this.fft.run(re, im);
    for (i = 0; i < F; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
    this.fft.run(re, im); // power spectrum is real and even: forward FFT = F * inverse
    var tMax = Math.min(Math.floor(N * 0.75), N - 2), n = this.nsdf, m = 2 * e;
    n[0] = 1;
    for (i = 1; i <= tMax; i++) {
      a = x[i - 1]; b = x[N - i]; m -= a * a + b * b;
      n[i] = m > 1e-12 ? 2 * re[i] / F / m : 0;
    }
    this.tMax = tMax;
  };
  // causal 4th order lowpass (two biquads), normalized cutoff wc = fc / fs; returns the settling length
  Mpm.prototype.lowpass = function (x, N, wc) {
    if (wc >= 0.45) return 0;
    var w = 2 * Math.PI * wc, cs = Math.cos(w), al = Math.sin(w) / (2 * 0.6), a0 = 1 + al;
    var b0 = (1 - cs) / 2 / a0, b1 = (1 - cs) / a0, a1 = -2 * cs / a0, a2 = (1 - al) / a0, i, p, x1, x2, y1, y2, v;
    for (p = 0; p < 2; p++) {
      x1 = x2 = y1 = y2 = 0;
      for (i = 0; i < N; i++) { v = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; x[i] = v; }
    }
    return Math.min(N >> 2, Math.ceil(6 / (w * 0.6)));
  };
  // Hann-windowed power spectrum of x; is f really f0, or a partial of f/d (d = 2, 3)? The partials of f/d
  // that are not multiples of d must be clearly present. Returns 1 (keep), 2 or 3.
  Mpm.prototype.subCheck = function (x, N, f, sr, fmin) {
    var re = this.re, im = this.im, F = this.F, i, bin = sr / F, d, j;
    for (i = 0; i < F; i++) { re[i] = i < N ? x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / N)) : 0; im[i] = 0; }
    this.fft.run(re, im);
    function peak(fr) { // local-max amplitude within +-2.5 %, 0 if no peak there
      var lo = Math.max(1, Math.floor(fr * 0.975 / bin)), hi = Math.min(F / 2 - 2, Math.ceil(fr * 1.025 / bin)), bv = 0;
      for (var k = lo; k <= hi; k++) {
        var p = re[k] * re[k] + im[k] * im[k];
        if (p > bv && p >= re[k - 1] * re[k - 1] + im[k - 1] * im[k - 1] && p >= re[k + 1] * re[k + 1] + im[k + 1] * im[k + 1]) bv = p;
      }
      return Math.sqrt(bv);
    }
    var ev = 0, mx = 0, lo = Math.floor(f / 3 / bin), hi = Math.min(F / 2 - 1, Math.ceil(4.2 * f / bin)), nb = 0, buf = this.sc;
    for (j = 1; j <= 4; j++) { var a = peak(j * f); ev += a; if (a > mx) mx = a; }
    // spectral floor: median magnitude over the band (a "partial" must stand 12 dB above it)
    for (i = lo; i <= hi; i++) buf[nb++] = re[i] * re[i] + im[i] * im[i];
    var med = Math.sqrt(buf.subarray(0, nb).sort()[nb >> 1] || 0), th = Math.max(0.03 * mx, 4 * med);
    for (d = 2; d <= 3; d++) {
      if (f / d < fmin) break;
      var od = 0, nOdd = 0;
      for (j = 1; j <= 7; j++) { if (j % d === 0) continue; var b = peak(j * f / d); if (b > th) { od += b; nOdd++; } }
      if (nOdd >= 2 && od >= 0.12 * ev) return d;
    }
    return 1;
  };
  // NSDF peak position near lag t (integer local max), sub-sample by cosine fit
  Mpm.prototype.peakAt = function (t) {
    var n = this.nsdf, p = Math.round(t);
    if (p < 2 || p >= this.tMax) return -1;
    for (var s = 0; s < 4; s++) { if (n[p + 1] > n[p] && p + 1 < this.tMax) p++; else if (n[p - 1] > n[p] && p > 2) p--; else break; }
    var y0 = n[p], ym = n[p - 1], yp = n[p + 1];
    if (y0 <= 0 || ym > y0 || yp > y0) return -1;
    var c = (ym + yp) / (2 * y0), d;
    if (c > -1 && c < 1) { var w = Math.acos(c); d = Math.atan((yp - ym) / (2 * y0 * Math.sin(w))) / w; }
    else { var den = ym - 2 * y0 + yp; d = den < 0 ? 0.5 * (ym - yp) / den : 0; }
    if (d > 0.5) d = 0.5; else if (d < -0.5) d = -0.5;
    this.pv = y0;
    return p + d;
  };
  Mpm.prototype.refine = function (p) {
    var T1 = this.peakAt(p); if (T1 <= 0) return p;
    var num = T1, den = 1, n0 = this.pv; // least squares through the origin over multiples j*T
    for (var j = 2; j * T1 < this.tMax - 2; j++) {
      var tj = this.peakAt(j * num / den);
      if (tj <= 0 || this.pv < 0.6 * n0 || Math.abs(tj - j * num / den) > 0.6) break;
      num += j * tj; den += j * j;
    }
    return num / den;
  };
  // value of the NSDF (peak) near lag t, for octave checks
  Mpm.prototype.valueNear = function (t) { var q = this.peakAt(t); return q > 0 ? this.pv : 0; };
  var mpmShared = null;

  // ---------------------------------------------------------------- polyphase-free halfband decimator
  var HB = (function () {
    var n = 31, h = new Float32Array(n), s = 0, i;
    for (i = 0; i < n; i++) {
      var x = i - (n - 1) / 2, sinc = x === 0 ? 0.5 : Math.sin(Math.PI * x / 2) / (Math.PI * x);
      var w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (n - 1));
      h[i] = sinc * w; s += h[i];
    }
    for (i = 0; i < n; i++) h[i] /= s;
    return h;
  })();
  function Decim() { this.buf = new Float32Array(HB.length * 2); this.pos = 0; this.phase = 0; }
  Decim.prototype.push = function (x) { // returns NaN when no output sample
    var n = HB.length, buf = this.buf;
    buf[this.pos] = x; buf[this.pos + n] = x; this.pos = (this.pos + 1) % n;
    this.phase ^= 1; if (this.phase) return NaN;
    var acc = 0, st = this.pos;
    for (var i = 0; i < n; i++) acc += HB[i] * buf[st + i];
    return acc;
  };

  // ---------------------------------------------------------------- streaming tracker
  function Tracker(sampleRate, opts) {
    opts = opts || {};
    this.sr = sampleRate;
    this.stages = sampleRate >= 64000 ? 2 : sampleRate >= 32000 ? 1 : 0;
    this.dec = []; for (var i = 0; i < this.stages; i++) this.dec.push(new Decim());
    this.fs = sampleRate / (1 << this.stages);
    this.N = this.fs > 15000 ? 2048 : 1024; this.H = this.N >> 3;
    this.hopSec = this.H / this.fs;
    this.an = new Analyzer(this.fs, this.N, { a4: opts.a4, sensitivity: opts.sensitivity, useNoise: true });
    
    this.ring = new Float32Array(this.N); this.wp = 0; this.cntH = 0; this.nIn = 0; this.frame = 0;
    this.Eh = new Float32Array(NN * HL);
    this.active = new Uint8Array(NN); this.silent = new Uint8Array(NN); this.cnt = new Uint16Array(NN);
    this.peakE = new Float32Array(NN); this.prePeak = new Float32Array(NN); this.trough = new Float32Array(NN); this.onF = new Int32Array(NN);
    this.lastSel = new Int32Array(NN); this.lowCnt = new Uint8Array(NN);
    this.inSel = new Uint8Array(NN); this.fire = new Uint8Array(NN); this.selS = new Float32Array(NN);
    this.prevL = new Float32Array(this.an.NH + 2); this.prevL2 = new Float32Array(this.an.NH + 2);
    this.lastOnset = -1000; this.lastFire = -1000; this.odH = new Float32Array(31); this.odS = new Float32Array(31); this.odPrev = 0; this.prevMax = -200; this.prevMax2 = -200; this.maxHold = -200;
    this.poly = opts.polyphonic !== false; this.muted = !!opts.muted; this.holdMax = 14;
    // tuner stream
    this.mpm = new Mpm(); this.onPitch = opts.onPitch || null; this.pitchEvery = Math.max(1, Math.round(0.032 / this.hopSec));
    this.tunF = 0; this.tunAlt = 0; this.tunGap = 99; this.tunOn = -1; this.tunStable = 0;
    this.level = 0; this.rmsAcc = 0; this.rmsN = 0; this.top = null;
    this.setSensitivity(opts.sensitivity == null ? 0.5 : opts.sensitivity);
  }
  Tracker.prototype.setSensitivity = function (s) {
    s = clamp(+s, 0, 1); this.an.setSensitivity(s);
    this.riseRatio = 4.5 - 2.5 * s; // energy ratio (≈5 dB at default)
  };
  Tracker.prototype.setTuning = function (a4) { this.an.setTuning(a4); };
  Tracker.prototype.setPolyphonic = function (b) { this.poly = !!b; };
  Tracker.prototype.setMuted = function (b, out) {
    b = !!b; if (b === this.muted) return out || [];
    var ev = out || [];
    if (b) for (var i = 0; i < NN; i++) if (this.active[i] && !this.silent[i]) { ev.push({ type: 'off', midi: LO + i, velocity: 0, time: this.time() }); this.silent[i] = 1; }
    this.muted = b; return ev;
  };
  Tracker.prototype.time = function () { return this.nIn / this.sr; };
  Tracker.prototype.process = function (block) {
    var ev = [], n = block.length, st = this.stages;
    for (var i = 0; i < n; i++) {
      var x = block[i]; this.nIn++;
      if (st > 0) { x = this.dec[0].push(x); if (x !== x) continue; if (st > 1) { x = this.dec[1].push(x); if (x !== x) continue; } }
      this.ring[this.wp] = x; this.wp = (this.wp + 1) % this.N;
      this.rmsAcc += x * x; this.rmsN++;
      if (++this.cntH >= this.H) { this.cntH = 0; this.hop(ev); }
    }
    return ev;
  };

  Tracker.prototype.emit = function (ev, type, mi, vel) {
    if (type === 'on') this.silent[mi] = this.muted ? 1 : 0;
    else if (this.silent[mi]) return;
    if (this.muted) return;
    ev.push({ type: type, midi: LO + mi, velocity: vel, time: this.time() });
  };

  Tracker.prototype.hop = function (ev) {
    var an = this.an, t = ++this.frame, mi, i, v;
    var rms = Math.sqrt(this.rmsAcc / Math.max(1, this.rmsN)); this.rmsAcc = 0; this.rmsN = 0;
    this.level = clamp((20 * Math.log(rms + 1e-9) / Math.LN10 + 60) / 60, 0, 1);
    if (this.nIn < this.N * (1 << this.stages)) { an.nfInit = false; return; } // window not filled yet
    an.noiseRise = Math.exp((t < 100 ? 20 : 3) * this.hopSec * 0.2302585); // fast settling at start
    an.run(this.ring, this.wp, true);
    // spectral-flux onset detector (SuperFlux-like): dB rise vs. 2 hops ago, max-filtered over
    // neighbouring bins, values floored 40 dB below the frame maximum; adaptive median threshold
    this.maxHold = Math.max(an.maxDb, this.maxHold - 25 * this.hopSec);
    var L = an.L, pL = this.prevL2, od = 0, g = Math.max(an.maxDb, this.prevMax, this.maxHold - 10) - 40, nfP = an.nfP, P = an.P;
    for (i = an.b0; i <= an.b1; i++) {
      var lv = L[i]; if (lv <= g || P[i] < nfP[i] * 10) continue;
      var pv = pL[i - 1] > pL[i] ? pL[i - 1] : pL[i]; if (pL[i + 1] > pv) pv = pL[i + 1]; if (pv < g) pv = g;
      if (lv > pv) od += lv - pv;
    }
    od = od / (an.b1 - an.b0) * 10; this.od = od;
    this.prevMax = this.prevMax2; this.prevMax2 = an.maxDb;
    var oh = this.odH; oh[t % oh.length] = od;
    var srt = this.odS; srt.set(oh); srt.sort(); var med = srt[oh.length >> 1];
    if (od > 1.5 + 2 * med && od >= this.odPrev && t - this.lastOnset > 4) { this.lastOnset = t; this.onsetOd = od; an.onsetL.set(pL); this.prePeak.set(this.peakE); }
    else if (t - this.lastOnset <= 3 && od > this.onsetOd) this.onsetOd = od;
    this.odPrev = od;
    var tmpL = this.prevL2; this.prevL2 = this.prevL; this.prevL = tmpL; tmpL.set(L);
    if (this.onPitch && t % this.pitchEvery === 0) this.tuner();
    // per-note energy history
    var hp = t % HL, Eh = this.Eh, Eo = an.Eo;
    for (mi = 0; mi < NN; mi++) Eh[mi * HL + hp] = Eo[mi];
    this.inSel.fill(0);
    for (i = 0; i < an.nSel; i++) { mi = an.sel[i] - LO; if (mi >= 0 && mi < NN) { this.inSel[mi] = 1; this.selS[mi] = an.selS[i]; } }
    var absE = Math.exp(2 * (an.absMin + 6) * LN10_20), best = -1, bestS = 0, nFire = 0;
    var since = t - this.lastOnset, o0 = this.lastOnset, orph = -1, orphS = 0;
    for (mi = 0; mi < NN; mi++) {
      var E = Eo[mi], f0 = an.f0[mi], base = mi * HL;
      if (this.inSel[mi]) { this.cnt[mi]++; this.lastSel[mi] = t; } else this.cnt[mi] = 0;
      var need = f0 < 80 ? 8 : f0 < 160 ? 6 : 5;
      // energy just before the latest onset (or 40..220 ms ago when there was none recently)
      var ref = 1e9;
      if (since <= 16) { for (i = Math.max(1, since + 1); i <= since + 8; i++) { v = Eh[base + (t - i + HL) % HL]; if (v < ref) ref = v; } }
      else for (i = 4; i < 21; i++) { v = Eh[base + (t - i + HL) % HL]; if (v < ref) ref = v; }
      if (t <= 4) ref = 0;
      var ref2 = 1e9; if (since <= 16) for (i = since + 1; i <= since + 4; i++) { v = Eh[base + (t - i + HL) % HL]; if (v < ref2) ref2 = v; }
      var conf = since < 30 ? Math.min(this.cnt[mi], since) : this.cnt[mi];
      var rising = conf >= need && (E >= this.riseRatio * ref || this.active[mi]) && E >= absE && E >= (an.K[mi] <= 3 ? 30 : 5) * an.NEo[mi] && (since <= 16 || E >= 30 * ref);
      if (this.active[mi]) {
        if (E > this.peakE[mi]) { this.peakE[mi] = E; this.trough[mi] = E; } else if (E < this.trough[mi]) this.trough[mi] = E;
        // re-strike of a sounding note: rose across a new onset after having decayed
        if (rising && since <= 16 && since + 4 < t - this.onF[mi] && E > (this.onsetOd > 8 ? 2 : 1.5 * this.riseRatio) * ref2 && E > 0.3 * this.prePeak[mi] && ref2 < 0.7 * this.prePeak[mi]) {
          this.fire[mi] = 2; nFire++; if (this.selS[mi] > bestS) { bestS = this.selS[mi]; best = mi; }
          continue;
        }
        // orphan onset: a clear attack that produced no new note, while this note sounds on -> repeated key
        if (since === need + 1 && this.onsetOd > 8 && this.lastFire < o0 && this.cnt[mi] >= need && since + 4 < t - this.onF[mi] &&
            E > 1.25 * Eh[base + (t - since - 1 + HL) % HL] && this.selS[mi] > orphS) { orphS = this.selS[mi]; orph = mi; }
        var mxRecent = 0; for (i = 1; i <= 10; i++) { v = Eh[base + (t - i + HL) % HL]; if (v > mxRecent) mxRecent = v; }
        var off = false;
        if (E < absE * 0.25 || E < 2 * an.NEo[mi]) { if (++this.lowCnt[mi] >= 3) off = true; } else this.lowCnt[mi] = 0;
        if (E < this.peakE[mi] * 1e-3) off = true;                         // decayed 30 dB
        if (t - this.onF[mi] > 15 && E < 0.004 * mxRecent) off = true;     // damper: -24 dB in ~110 ms
        if (t - this.lastSel[mi] > 25 && E < 0.1 * this.peakE[mi]) off = true; // no longer heard as a note
        if (t - this.lastSel[mi] > 8 && this.lastFire > this.lastSel[mi]) off = true; // superseded by newer notes
        if (off) { this.emit(ev, 'off', mi, 0); this.active[mi] = 0; this.silent[mi] = 0; }
        continue;
      }
      if (!rising || (since < 30 && o0 <= this.onF[mi])) continue; // one note-on per onset
      if (since < this.holdMax && an.rootEvidence(mi)) continue; // wait: may be a partial of a lower note still resolving
      this.fire[mi] = 1; nFire++; if (this.selS[mi] > bestS) { bestS = this.selS[mi]; best = mi; }
    }
    if (!nFire && orph >= 0 && this.active[orph]) { this.fire[orph] = 2; nFire = 1; best = orph; }
    if (nFire) {
      if (this.poly) {
        for (mi = 0; mi < NN; mi++) if (this.fire[mi]) { if (this.fire[mi] === 2) this.emit(ev, 'off', mi, 0); this.startNote(ev, mi, Eo[mi], t, false); }
      } else {
        // monophonic: one note sounds; everything else that was heard is kept silently
        for (mi = 0; mi < NN; mi++) {
          if (mi === best) continue;
          if (this.active[mi] && !this.silent[mi]) { this.emit(ev, 'off', mi, 0); this.silent[mi] = 1; }
          if (this.fire[mi]) this.startNote(ev, mi, Eo[mi], t, true);
        }
        if (this.fire[best] === 2 && !this.silent[best]) this.emit(ev, 'off', best, 0);
        this.startNote(ev, best, Eo[best], t, false);
      }
      this.fire.fill(0);
    }
    // strongest sounding (non-silent) selected note, for the level meter
    var top = -1, topS = 0;
    for (i = 0; i < an.nSel; i++) { mi = an.sel[i] - LO; if (mi >= 0 && mi < NN && this.active[mi] && !this.silent[mi] && an.selS[i] > topS) { topS = an.selS[i]; top = mi; } }
    this.top = top >= 0 ? LO + top : null;
  };
  // monophonic tuner readout (~30/s): MPM on the analysis window + octave hysteresis + light smoothing
  Tracker.prototype.tuner = function () {
    var mp = this.mpm, fs = this.fs, p = null, since = this.frame - this.lastOnset;
    // right after an attack analyse only the part of the window that follows it (at least half a window)
    var len = Math.min(this.N, Math.max(this.N >> 1, (since + 1) * this.H));
    if (!this.muted && since >= 3 && mp.run(this.ring, (this.wp + this.N - len) % this.N, len, fs, 60, 1400) && mp.clarity >= (since < 10 ? 0.9 : 0.5) && mp.rms > 1e-4) {
      var f = fs / mp.T, c = mp.clarity, lf = this.tunF, fresh = this.lastOnset !== this.tunOn;
      this.tunOn = this.lastOnset;
      if (lf && this.tunGap <= 3) {
        var r = 1200 * Math.log(f / lf) / Math.LN2, q = 0;
        if (Math.abs(r - 1200) < 70) q = 2; else if (Math.abs(r + 1200) < 70) q = 0.5;
        if (q && !fresh && this.tunStable >= 4 && this.tunAlt < 8) {
          // octave jump without a new attack: keep the established octave while it is still well supported
          var ta = fs / lf, v = mp.valueNear(ta);
          if (v >= 0.8 * c) { var Ta = mp.refine(Math.round(ta)); if (Ta > 0) { f = fs / Ta; this.tunAlt++; } }
          else this.tunAlt = 0;
        } else this.tunAlt = 0;
        var dc = 1200 * Math.log(f / lf) / Math.LN2;
        if (Math.abs(dc) < 15 && !fresh) f = lf * Math.pow(2, (Math.abs(dc) < 6 ? 0.35 : 0.6) * dc / 1200);
        this.tunStable = Math.abs(dc) < 30 && c >= 0.9 ? this.tunStable + 1 : 0;
      } else { this.tunAlt = 0; this.tunStable = 0; }
      this.tunF = f; this.tunGap = 0;
      var a4 = this.an.a4, mf = 69 + 12 * Math.log(f / a4) / Math.LN2, mr = Math.round(mf);
      p = { freq: f, midi: mr, cents: (mf - mr) * 100, clarity: c };
    } else if (++this.tunGap > 3) { this.tunF = 0; this.tunStable = 0; }
    try { this.onPitch(p, this.time()); } catch (e) { if (root.console) console.error(e); }
  };
  Tracker.prototype.startNote = function (ev, mi, E, t, quiet) {
    this.active[mi] = 1; this.peakE[mi] = E; this.trough[mi] = E; this.onF[mi] = t; this.lowCnt[mi] = 0; this.lastFire = t;
    if (quiet) { this.silent[mi] = 1; return; }
    var db = 10 * Math.log(E + 1e-20) / Math.LN10;
    this.emit(ev, 'on', mi, clamp((db + 70) / 55, 0.05, 1));
  };
  Tracker.prototype.reset = function () {
    this.active.fill(0); this.silent.fill(0); this.cnt.fill(0); this.Eh.fill(0); this.an.nfInit = false;
  };

  // ---------------------------------------------------------------- public API
  var AWP = "class KPPitchTap extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(512);this.n=0;}" +
    "process(i){var c=i[0]&&i[0][0];if(c){for(var k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===512){this.port.postMessage(this.b);this.b=new Float32Array(512);this.n=0;}}}return true;}}" +
    "registerProcessor('kp-pitch-tap',KPPitchTap);";

  function PitchListener(cb) {
    this.cb = cb || {}; this.running = false; this.sens = 0.5; this.poly = true; this.muted = false; this.a4 = 440;
    this.tracker = null; this._lastLevel = 0;
  }
  PitchListener.isSupported = function () {
    return !!(root.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (root.AudioContext || root.webkitAudioContext));
  };
  PitchListener.analyze = function (frame, sampleRate, opts) {
    opts = opts || {};
    var N = 1; while (N < frame.length) N <<= 1;
    var buf = frame; if (N !== frame.length) { buf = new Float32Array(N); buf.set(frame, N - frame.length); }
    var an = new Analyzer(sampleRate, N, { a4: opts.a4 || opts.tuning, sensitivity: opts.sensitivity, maxNotes: opts.maxNotes });
    an.run(buf, 0, opts.polyphonic !== false);
    var out = [], n = opts.polyphonic === false ? Math.min(1, an.nSel) : an.nSel, s1 = an.selS[0] || 1;
    for (var i = 0; i < n; i++) {
      var conf = clamp(an.selS[i] / s1 * clamp(an.selS[0] / 3, 0.2, 1), 0, 1);
      out.push({ midi: an.sel[i], freq: an.selF[i], confidence: Math.round(conf * 1000) / 1000 });
    }
    out.sort(function (a, b) { return b.confidence - a.confidence; });
    return out;
  };
  PitchListener.detectPitch = function (frame, sampleRate) {
    if (!frame || frame.length < 64) return null;
    var mp = mpmShared || (mpmShared = new Mpm());
    if (!mp.run(frame, 0, frame.length, sampleRate, 60, 1400)) return null;
    return { freq: sampleRate / mp.T, clarity: Math.round(mp.clarity * 1000) / 1000 };
  };
  PitchListener.createTracker = function (sampleRate, opts) {
    var tr = new Tracker(sampleRate, opts);
    return {
      process: function (b) { return tr.process(b); },
      setSensitivity: function (s) { tr.setSensitivity(s); }, setPolyphonic: function (b) { tr.setPolyphonic(b); },
      setMuted: function (b) { return tr.setMuted(b); }, setTuning: function (a) { tr.setTuning(a); },
      reset: function () { tr.reset(); },
      get level() { return tr.level; }, get currentMidi() { return tr.top; }, get sampleRate() { return tr.sr; }
    };
  };

  PitchListener.prototype._status = function (s) { try { if (this.cb.onStatus) this.cb.onStatus(s); } catch (e) { /* ignore */ } };
  PitchListener.prototype._feed = function (block) {
    var tr = this.tracker; if (!tr) return;
    var ev = tr.process(block), cb = this.cb, i;
    for (i = 0; i < ev.length; i++) {
      try { if (ev[i].type === 'on') { if (cb.onNoteOn) cb.onNoteOn(ev[i].midi, ev[i].velocity); } else if (cb.onNoteOff) cb.onNoteOff(ev[i].midi); }
      catch (e) { if (root.console) console.error(e); }
    }
    var now = Date.now();
    if (cb.onLevel && now - this._lastLevel >= 33) { this._lastLevel = now; try { cb.onLevel(tr.level, tr.top); } catch (e) { /* ignore */ } }
  };
  PitchListener.prototype.start = function (ctx) {
    var self = this;
    if (this.running) return Promise.resolve();
    if (root.isSecureContext === false) return Promise.reject(new Error('The microphone only works on a secure page (https:// or localhost). Open the app from a secure address to use your piano.'));
    if (!PitchListener.isSupported()) return Promise.reject(new Error('This browser cannot use the microphone. Try a recent Chrome, Edge, Firefox or Safari.'));
    var AC = root.AudioContext || root.webkitAudioContext;
    this._ownCtx = !ctx;
    this._status('Asking for microphone permission...');
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } })
      .catch(function (e) {
        var n = e && e.name;
        var msg = n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError' ? 'Microphone access was blocked. Allow the microphone for this page (usually the icon in the address bar) and try again.'
          : n === 'NotFoundError' || n === 'DevicesNotFoundError' ? 'No microphone was found. Plug one in or check your sound settings.'
          : n === 'NotReadableError' || n === 'TrackStartError' ? 'The microphone is busy or unavailable (another app may be using it).'
          : 'Could not start the microphone' + (e && e.message ? ': ' + e.message : '.');
        throw new Error(msg);
      })
      .then(function (stream) {
        self.stream = stream;
        var c = self.ctx = ctx || new AC({ latencyHint: 'interactive' });
        if (c.state === 'suspended' && c.resume) c.resume();
        self.tracker = new Tracker(c.sampleRate, { a4: self.a4, sensitivity: self.sens, polyphonic: self.poly, muted: self.muted });
        self.src = c.createMediaStreamSource(stream);
        self.sink = c.createGain(); self.sink.gain.value = 0; self.sink.connect(c.destination);
        var useWorklet = c.audioWorklet && root.AudioWorkletNode && root.Blob && root.URL && URL.createObjectURL;
        var p = useWorklet ? (function () {
          var url = URL.createObjectURL(new Blob([AWP], { type: 'application/javascript' }));
          return c.audioWorklet.addModule(url).then(function () {
            URL.revokeObjectURL(url);
            var node = self.node = new AudioWorkletNode(c, 'kp-pitch-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
            node.port.onmessage = function (e) { if (self.running) self._feed(e.data); };
            self.src.connect(node); node.connect(self.sink);
          });
        })() : Promise.reject(new Error('no worklet'));
        return p.catch(function () {
          var sp = self.node = c.createScriptProcessor(1024, 1, 1);
          sp.onaudioprocess = function (e) { if (self.running) self._feed(e.inputBuffer.getChannelData(0)); };
          self.src.connect(sp); sp.connect(self.sink);
        }).then(function () {
          self.running = true;
          self._status('Listening (' + Math.round(c.sampleRate) + ' Hz)');
        });
      })
      .catch(function (e) { self._cleanup(); self._status(e.message); throw e; });
  };
  PitchListener.prototype._cleanup = function () {
    try { if (this.node) { this.node.disconnect(); if (this.node.port) this.node.port.onmessage = null; this.node.onaudioprocess = null; } } catch (e) { /* ignore */ }
    try { if (this.src) this.src.disconnect(); if (this.sink) this.sink.disconnect(); } catch (e) { /* ignore */ }
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    if (this._ownCtx && this.ctx && this.ctx.close) { try { this.ctx.close(); } catch (e) { /* ignore */ } }
    this.node = this.src = this.sink = this.stream = this.ctx = null;
  };
  PitchListener.prototype.stop = function () {
    if (!this.running && !this.stream) return;
    var tr = this.tracker, cb = this.cb;
    this.running = false;
    if (tr && cb.onNoteOff) for (var i = 0; i < NN; i++) if (tr.active[i] && !tr.silent[i]) { try { cb.onNoteOff(LO + i); } catch (e) { /* ignore */ } }
    this.tracker = null; this._cleanup();
    if (cb.onLevel) try { cb.onLevel(0, null); } catch (e) { /* ignore */ }
    this._status('Microphone off');
  };
  PitchListener.prototype.setSensitivity = function (s) { this.sens = clamp(+s, 0, 1); if (this.tracker) this.tracker.setSensitivity(this.sens); };
  PitchListener.prototype.setPolyphonic = function (b) { this.poly = !!b; if (this.tracker) this.tracker.setPolyphonic(this.poly); };
  PitchListener.prototype.setTuning = function (a4) { this.a4 = clamp(+a4 || 440, 380, 480); if (this.tracker) this.tracker.setTuning(this.a4); };
  PitchListener.prototype.setMuted = function (b) {
    this.muted = !!b;
    if (this.tracker) { var ev = this.tracker.setMuted(this.muted); for (var i = 0; i < ev.length; i++) if (this.cb.onNoteOff) this.cb.onNoteOff(ev[i].midi); }
  };

  PitchListener._internals = { Analyzer: Analyzer, Tracker: Tracker };
  PA.PitchListener = PitchListener;
})();
