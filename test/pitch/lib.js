// Shared test utilities: engine loader, sample loading, DSP helpers, deterministic RNG, reference pitch.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'test', 'data');

function loadEngine() {
  if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
  if (!globalThis.PA || !globalThis.PA.PitchListener) vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src', 'pitch.js'), 'utf8'), { filename: 'pitch.js' });
  const PL = globalThis.PA.PitchListener;
  // parameter overrides for experiments: PRM=need0:6,fast2:3 node ...
  if (process.env.PRM && !PL._prmApplied) { setPrm(PL, process.env.PRM); PL._prmApplied = true; }
  return PL;
}
function setPrm(PL, str) {
  const P = PL._internals.PRM;
  for (const kv of str.split(',').filter(Boolean)) { const [k, v] = kv.split(':'); if (!(k in P)) throw new Error('unknown param ' + k); P[k] = +v; }
}

// ---- RNG (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  const f = function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.gauss = () => { let u = 0, v = 0; while (u === 0) u = f(); v = f(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  return f;
}

// ---- samples
let manifest = null;
function hasData() { return fs.existsSync(path.join(DATA, 'notes', 'manifest.json')); }
function sets() { if (!manifest) manifest = JSON.parse(fs.readFileSync(path.join(DATA, 'notes', 'manifest.json'), 'utf8')); return manifest; }
const cache = new Map();
function loadNote(set, midi, sr) {
  const key = set + '/' + midi + '/' + sr;
  if (cache.has(key)) return cache.get(key);
  const f = path.join(DATA, 'notes', set, midi + '_' + sr + '.f32');
  if (!fs.existsSync(f)) return null;
  const b = fs.readFileSync(f);
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const info = sampleInfo(x, sr);
  const out = { x: x.subarray(info.start), sr, peak: info.peak, set, midi };
  if (cache.size > 3000) cache.clear();
  cache.set(key, out);
  return out;
}
// onset = first sample within 20 ms before the envelope reaches 10% of peak (cuts codec/leading silence)
function sampleInfo(x, sr) {
  let peak = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
  let i = 0; while (i < x.length && Math.abs(x[i]) < 0.1 * peak) i++;
  let j = i; while (j > 0 && i - j < 0.02 * sr && Math.abs(x[j]) > 0.003 * peak) j--;
  return { start: j, peak };
}

// ---- FFT (radix-2 complex, in place)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// magnitude spectrum of x[a..b) with Hann window zero-padded to n
function spectrum(x, a, b, n) {
  const re = new Float64Array(n), im = new Float64Array(n), L = b - a;
  for (let i = 0; i < L; i++) re[i] = x[a + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / L));
  fft(re, im);
  const m = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) m[i] = Math.hypot(re[i], im[i]);
  return m;
}
// high-resolution reference pitch of segment [a,b): harmonic peaks near k*fNom; returns {f0, harm:[amp per k]}
function refPitch(x, sr, a, b, fNom, K) {
  K = K || 8;
  const n = 1 << 19, m = spectrum(x, a, b, n), bin = sr / n;
  const harm = [], fk = [];
  let mx = 0;
  for (let k = 1; k <= K; k++) {
    const lo = Math.floor(fNom * k * Math.pow(2, -0.6 / 12) / bin), hi = Math.ceil(fNom * k * Math.pow(2, 0.6 / 12) / bin);
    if (hi >= n / 2 - 1) break;
    let bi = lo; for (let i = lo; i <= hi; i++) if (m[i] > m[bi]) bi = i;
    const la = Math.log(m[bi - 1] + 1e-30), lb = Math.log(m[bi] + 1e-30), lc = Math.log(m[bi + 1] + 1e-30);
    const p = 0.5 * (la - lc) / (la - 2 * lb + lc);
    harm.push(m[bi]); fk.push((bi + p) * bin);
    if (m[bi] > mx) mx = m[bi];
  }
  // weighted estimate from the first partials (inharmonicity-corrected least squares f_k = k f0 sqrt(1+B k^2) ~ k f0 (1 + B k^2/2))
  // keep it simple: amplitude-weighted average of f_k/k over k<=4 with a strong peak
  let sw = 0, sf = 0;
  for (let k = 1; k <= Math.min(4, fk.length); k++) {
    if (harm[k - 1] < 0.05 * mx) continue;
    const w = harm[k - 1] / k; sw += w; sf += w * fk[k - 1] / k;
  }
  return { f0: sf / sw, f1: fk[0], harm: harm.map(h => h / mx), fk };
}

// ---- DSP helpers
function biquad(x, type, f, q, sr) {
  const w = 2 * Math.PI * f / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2, a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
  if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; }
  else if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
function rms(x, a, b) { a = a || 0; b = b || x.length; let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); }
function peakAbs(x) { let p = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > p) p = v; } return p; }
function scale(x, g) { for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
function mixInto(dst, src, at, gain) { for (let i = 0; i < src.length && at + i < dst.length; i++) if (at + i >= 0) dst[at + i] += src[i] * gain; }
function whiteNoise(n, r) { const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = r.gauss(); return y; }
function pinkNoise(n, r) { // Paul Kellet's filter
  const y = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = r.gauss();
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856; b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
    y[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.2; b6 = w * 0.115926;
  }
  return y;
}
// add noise at given SNR (dB) relative to the RMS of the signal's active part
function addNoise(x, snrDb, r, kind) {
  const n = kind === 'pink' ? pinkNoise(x.length, r) : whiteNoise(x.length, r);
  // active RMS: RMS over samples where a 50 ms envelope is within 30 dB of the max
  const sig = activeRms(x), nr = rms(n), g = sig / nr * Math.pow(10, -snrDb / 20);
  for (let i = 0; i < x.length; i++) x[i] += n[i] * g;
  return x;
}
function activeRms(x) {
  const w = 2400, e = []; let mx = 0;
  for (let i = 0; i + w <= x.length; i += w) { const v = rms(x, i, i + w); e.push(v); if (v > mx) mx = v; }
  let s = 0, c = 0; for (const v of e) if (v > mx * 0.03) { s += v * v; c++; }
  return Math.sqrt(s / Math.max(1, c));
}
// synthetic room: exponentially decaying noise IR (stereo-ish diffuse tail) + direct sound, via FFT convolution
function reverb(x, sr, rt60, wet, r) {
  const L = Math.floor(rt60 * sr * 1.2), ir = new Float32Array(L), pre = Math.floor(0.008 * sr);
  const dec = Math.log(1000) / (rt60 * sr);
  for (let i = pre; i < L; i++) ir[i] = r.gauss() * Math.exp(-dec * (i - pre));
  // a few early reflections
  for (let k = 0; k < 6; k++) ir[Math.floor(r.range(0.003, 0.03) * sr)] += r.range(-1, 1) * 3;
  const irl = lowpass1(ir, 5000, sr); let e = 0; for (const v of irl) e += v * v; const g = wet / Math.sqrt(e);
  const y = convolve(x, irl);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] + y[i] * g;
  return out;
}
function lowpass1(x, fc, sr) { const a = Math.exp(-2 * Math.PI * fc / sr), y = new Float32Array(x.length); let s = 0; for (let i = 0; i < x.length; i++) { s = (1 - a) * x[i] + a * s; y[i] = s; } return y; }
function convolve(x, h) {
  let n = 1; while (n < x.length + h.length) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(x); br.set(h); fft(ar, ai); fft(br, bi);
  for (let i = 0; i < n; i++) { const r = ar[i] * br[i] - ai[i] * bi[i], im = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; ai[i] = -im; }
  fft(ar, ai); // conj trick: ifft(X) = conj(fft(conj(X)))/n
  const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = ar[i] / n;
  return y;
}
function fadeOut(x, at, len) { for (let i = 0; i < len && at + i < x.length; i++) x[at + i] *= 1 - i / len; for (let i = at + len; i < x.length; i++) x[i] = 0; return x; }

function midiToHz(m, a4) { return (a4 || 440) * Math.pow(2, (m - 69) / 12); }
function cents(f, ref) { return 1200 * Math.log2(f / ref); }
function median(a) { if (!a.length) return NaN; const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; }
function pct(a, p) { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
function mean(a) { return a.reduce((s, v) => s + v, 0) / Math.max(1, a.length); }

module.exports = { hasData, setPrm, ROOT, DATA, loadEngine, rng, sets, loadNote, sampleInfo, fft, spectrum, refPitch, biquad, rms, peakAbs, scale, mixInto,
  whiteNoise, pinkNoise, addNoise, activeRms, reverb, convolve, fadeOut, midiToHz, cents, median, pct, mean, lowpass1 };
