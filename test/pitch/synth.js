// Physically motivated synthetic guitar string (extended Karplus-Strong, Jaffe & Smith 1983):
//  - delay line with 3rd-order Lagrange fractional read (time-varying length for slides / hammer-ons)
//  - one-zero loss filter (brightness -> high partials decay faster), per-period gain from T60
//  - excitation: lowpassed noise burst + pick click, comb-filtered by pluck position
//  - two polarisations slightly detuned (beating), initial pitch glide (tension modulation)
//  - body: a few resonant modes added to the output; optional sympathetic strings
// Also: steady harmonic tones (exact frequency), speech-like signal, metronome clicks.
'use strict';
const L = require('./lib');

// segs: [{t, f}] pitch targets; slide:true on a segment glides from previous f over `glide` seconds
function ksString(o) {
  const sr = o.sr, n = Math.floor(o.dur * sr), r = o.rng || L.rng(o.seed || 1);
  const out = new Float64Array(n);
  const pol = [{ g: 1, det: 0 }, { g: o.pol2 == null ? 0.35 : o.pol2, det: o.detune == null ? r.range(0.5, 2) : o.detune }];
  const segs = o.segs || [{ t: 0, f: o.f0 }];
  const beta = o.pluckPos || r.range(0.08, 0.3), bright = o.bright == null ? r.range(0.2, 0.45) : o.bright;
  const vel = o.vel == null ? 1 : o.vel;
  const glideC = o.glideCents == null ? r.range(2, 8) * vel : o.glideCents;
  const t60base = o.t60 || Math.max(1.8, 6 * Math.pow(82.4 / segs[0].f, 0.6));
  // excitation (shared by both polarisations), per segment that has a pluck
  for (const p of pol) {
    if (!p.g) continue;
    const maxD = Math.ceil(sr / 30) + 8, buf = new Float64Array(maxD * 2), M = buf.length;
    let w = 0, yPrev = 0, seg = 0, D = sr / segs[0].f, Dtarget = D, slideRate = 0;
    let exc = makeExc(sr / segs[0].f, beta, bright, vel, r), ei = 0, excGain = 1;
    let tSince = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if (seg + 1 < segs.length && t >= segs[seg + 1].t) {
        seg++;
        const s = segs[seg], Dn = sr / s.f;
        if (s.slide) { Dtarget = Dn; slideRate = (Dn - D) / ((s.glide || 0.08) * sr); }
        else { D = Dtarget = Dn; slideRate = 0; }
        if (s.pluck) { exc = makeExc(Dn, beta, bright, s.vel == null ? vel : s.vel, r); ei = 0; excGain = 1; tSince = 0; }
        else if (s.hammer) { exc = makeExc(Dn, 0.5, 0.6, s.hammer, r); ei = 0; excGain = 1; } // small finger excitation
        if (s.damp) { for (let k = 0; k < M; k++) buf[k] *= s.damp; }
      }
      if (slideRate) { D += slideRate; if ((slideRate > 0 && D >= Dtarget) || (slideRate < 0 && D <= Dtarget)) { D = Dtarget; slideRate = 0; } }
      const f = sr / D;
      // pitch glide: sharper right after the pluck, settling with tau 0.12 s
      const glide = Math.pow(2, (glideC * Math.exp(-tSince / 0.12) + p.det) / 1200);
      const Dcur = D / glide;
      // loop: total delay = Dcur = read delay + loss filter delay (s samples at low frequency)
      const s = bright * Math.min(1, Math.sqrt(110 / f));
      const rd = Dcur - s;
      const t60 = t60base * Math.pow(segs[0].f / f, 0.5) * (o.damped ? 0.05 : 1);
      const g = Math.pow(10, -3 / (t60 * f));
      let y = lagrange(buf, w, rd, M);
      const yl = g * ((1 - s) * y + s * yPrev); yPrev = y;
      let e = 0; if (ei < exc.length) { e = exc[ei++] * excGain; }
      buf[w] = yl + e; w = (w + 1) % M;
      out[i] += p.g * yl;
      tSince += 1 / sr;
    }
  }
  // body resonances (fixed per "guitar" seed), added to the bridge signal
  const body = o.body || bodyModes(o.bodySeed || 7);
  let y = Float32Array.from(out);
  let res = new Float32Array(n);
  for (const m of body) { const b = L.biquad(y, 'bp', m.f, m.q, sr); for (let i = 0; i < n; i++) res[i] += b[i] * m.g; }
  for (let i = 0; i < n; i++) y[i] = y[i] * 0.6 + res[i];
  // fade the end
  const fl = Math.min(n, Math.floor(0.01 * sr)); for (let i = 0; i < fl; i++) y[n - 1 - i] *= i / fl;
  return y;
}
function bodyModes(seed) {
  const r = L.rng(seed);
  return [{ f: r.range(90, 110), q: 12, g: 1.2 }, { f: r.range(190, 230), q: 10, g: 0.8 }, { f: r.range(380, 450), q: 8, g: 0.5 }, { f: r.range(900, 1300), q: 4, g: 0.3 }];
}
function makeExc(D, beta, bright, vel, r) {
  const n = Math.max(4, Math.round(D)), e = new Float64Array(n);
  // noise burst, lowpassed by velocity (soft = darker) -> pluck shape
  let s = 0; const a = 0.75 - 0.5 * vel * (1 - bright);
  for (let i = 0; i < n; i++) { s = (1 - a) * (r() * 2 - 1) + a * s; e[i] = s; }
  // triangle-ish component (finger / pick displacement)
  for (let i = 0; i < n; i++) e[i] += 0.8 * (1 - Math.abs(2 * i / n - 1)) * (r() < 0.5 ? 1 : 1);
  let m = 0; for (let i = 0; i < n; i++) m += e[i]; m /= n; for (let i = 0; i < n; i++) e[i] -= m;
  // pluck position comb
  const pd = Math.max(1, Math.round(beta * n)), c = new Float64Array(n);
  for (let i = 0; i < n; i++) c[i] = e[i] - (i >= pd ? e[i - pd] : 0);
  let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(c[i]));
  for (let i = 0; i < n; i++) c[i] *= vel / mx;
  return c;
}
function lagrange(buf, w, d, M) {
  // read sample d samples behind write position w (d >= 1)
  const di = Math.floor(d), fr = d - di;
  const x0 = buf[(w - di + 1 + 2 * M) % M], x1 = buf[(w - di + 2 * M) % M], x2 = buf[(w - di - 1 + 2 * M) % M], x3 = buf[(w - di - 2 + 2 * M) % M];
  const D = fr + 1; // Lagrange 3rd order on points at delays di-1, di, di+1, di+2
  const h0 = -(D - 1) * (D - 2) * (D - 3) / 6, h1 = D * (D - 2) * (D - 3) / 2, h2 = -D * (D - 1) * (D - 3) / 2, h3 = D * (D - 1) * (D - 2) / 6;
  return h0 * x0 + h1 * x1 + h2 * x2 + h3 * x3;
}

// steady tone with exact frequency: harmonics with given amplitudes, optional slow vibrato-free decay
function harmonicTone(f, sr, dur, amps, decay) {
  const n = Math.floor(dur * sr), y = new Float32Array(n);
  amps = amps || [1, 0.5, 0.3, 0.2, 0.1];
  const ph = amps.map((_, k) => k * 1.3);
  for (let i = 0; i < n; i++) {
    let v = 0; const t = i / sr;
    for (let k = 0; k < amps.length; k++) if ((k + 1) * f < sr / 2) v += amps[k] * Math.sin(2 * Math.PI * f * (k + 1) * t + ph[k]);
    y[i] = v * (decay ? Math.exp(-t / decay) : 1);
  }
  return y;
}

// speech-like: glottal pulses (gliding f0) through moving formants, syllable envelope, fricative noise
function speech(sr, dur, seed, opts) {
  opts = opts || {};
  const r = L.rng(seed), n = Math.floor(dur * sr), src = new Float32Array(n), y = new Float32Array(n);
  const base = opts.f0 || r.range(95, 230);
  const VOW = [[730, 1090, 2440], [270, 2290, 3010], [300, 870, 2240], [530, 1840, 2480], [660, 1720, 2410], [490, 1350, 1690], [640, 1190, 2390]];
  let ph = 0, syl = 0, sylT = 0, sylLen = r.range(0.15, 0.3), vow = r.pick(VOW), voiced = true, f0c = base;
  const env = new Float32Array(n), F = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (t - sylT > sylLen) { sylT = t; sylLen = r.range(0.12, 0.32); vow = r.pick(VOW); voiced = r() < 0.8; f0c = base * Math.pow(2, r.range(-0.25, 0.3)); syl++; }
    const u = (t - sylT) / sylLen;
    env[i] = Math.sin(Math.PI * Math.min(1, u)) ** 0.7;
    const f0 = f0c * (1 + 0.08 * Math.sin(2 * Math.PI * 3 * t) - 0.1 * u);
    if (voiced) { ph += f0 / sr; if (ph >= 1) ph -= 1; src[i] = (ph < 0.6 ? Math.sin(Math.PI * ph / 0.6) ** 2 : 0) - 0.3 + 0.05 * r.gauss(); }
    else src[i] = 0.4 * r.gauss();
    for (let k = 0; k < 3; k++) F[k][i] = vow[k];
  }
  // time-varying formant filter: process in 10 ms chunks with fixed coefficients
  const chunk = Math.floor(0.01 * sr), st = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let a = 0; a < n; a += chunk) {
    for (let k = 0; k < 3; k++) {
      const f = F[k][a], q = 6, w = 2 * Math.PI * f / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
      const b0 = al / a0, b2 = -al / a0, a1 = -2 * cs / a0, a2 = (1 - al) / a0, s = st[k], g = [1, 0.6, 0.3][k];
      for (let i = a; i < Math.min(n, a + chunk); i++) {
        const v = b0 * src[i] + b2 * s[1] - a1 * s[2] - a2 * s[3];
        s[1] = s[0]; s[0] = src[i]; s[3] = s[2]; s[2] = v; y[i] += g * v * env[i];
      }
    }
  }
  return y;
}
function clicks(sr, dur, bpm, seed, kind) {
  const r = L.rng(seed), n = Math.floor(dur * sr), y = new Float32Array(n), period = 60 / bpm;
  for (let t = 0.2; t < dur; t += period) {
    const at = Math.floor(t * sr), f = kind === 'wood' ? r.range(1500, 2500) : 1000, len = Math.floor(0.03 * sr);
    for (let i = 0; i < len && at + i < n; i++) y[at + i] += Math.sin(2 * Math.PI * f * i / sr) * Math.exp(-i / (0.004 * sr)) + (kind === 'wood' ? 0.3 * r.gauss() * Math.exp(-i / (0.002 * sr)) : 0);
  }
  return y;
}
// percussive knock (hand on the guitar body / tapping the desk)
function knocks(sr, dur, seed) {
  const r = L.rng(seed), n = Math.floor(dur * sr), y = new Float32Array(n);
  for (let t = 0.3; t < dur; t += r.range(0.3, 0.9)) {
    const at = Math.floor(t * sr), f = r.range(80, 250), len = Math.floor(0.08 * sr);
    for (let i = 0; i < len && at + i < n; i++) y[at + i] += (Math.sin(2 * Math.PI * f * i / sr) + 0.6 * r.gauss()) * Math.exp(-i / (0.012 * sr));
  }
  return y;
}

module.exports = { ksString, harmonicTone, speech, clicks, knocks, bodyModes };
