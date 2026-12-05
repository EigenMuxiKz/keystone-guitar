// Audio helpers for the importer tests: render guitar phrases from real recorded guitar notes (test/data/notes, raw
// mono float32 at 44.1 kHz, one file per MIDI note, made by the pitch tests' prep script) and score transcriptions.
'use strict';
const fs = require('fs'), path = require('path');
const NOTES = path.join(__dirname, '..', 'data', 'notes');
const SR = 44100;

function haveSet(set) { return fs.existsSync(path.join(NOTES, set)); }

const cache = new Map();
function loadNote(set, midi) {
  const key = set + '/' + midi;
  if (cache.has(key)) return cache.get(key);
  const f = path.join(NOTES, set, midi + '_' + SR + '.f32');
  if (!fs.existsSync(f)) throw new Error('missing sample ' + f);
  const b = fs.readFileSync(f);
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  // trim leading silence: start 5 ms before the envelope first reaches 10% of the peak
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  let i = 0; while (i < x.length && Math.abs(x[i]) < 0.1 * peak) i++;
  const out = { x: x.subarray(Math.max(0, i - Math.round(0.005 * SR))), peak };
  cache.set(key, out);
  return out;
}

/* events: [{start (s), dur (s), midi, vel 0..1}] -> Float32Array at 44.1 kHz. Each note is cut at its end with a
   40 ms fade (a fretting hand lifting / damping the string), so written durations are audible. */
function render(events, opts) {
  opts = opts || {};
  const set = opts.set || 'FluidR3_GM_acoustic_guitar_steel';
  const end = Math.max(...events.map(e => e.start + e.dur)) + (opts.tail == null ? 0.6 : opts.tail);
  const y = new Float32Array(Math.ceil(end * SR));
  const fade = Math.round(0.04 * SR);
  events.forEach(e => {
    const s = loadNote(set, e.midi), g = (e.vel == null ? 0.8 : e.vel) / s.peak * 0.3;
    const i0 = Math.round(e.start * SR), n = Math.min(s.x.length, Math.round(e.dur * SR) + fade, y.length - i0);
    const fadeAt = n - fade;
    for (let i = 0; i < n; i++) y[i0 + i] += s.x[i] * g * (i < fadeAt ? 1 : (n - i) / fade);
  });
  if (opts.noise) { let a = 12345; for (let i = 0; i < y.length; i++) { a = (a * 1103515245 + 12345) & 0x7fffffff; y[i] += (a / 0x7fffffff - 0.5) * 2 * opts.noise; } }
  return y;
}

/* write a 16-bit mono WAV (for listening / the browser) */
function wav(y, sr) {
  const b = Buffer.alloc(44 + y.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + y.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(y.length * 2, 40);
  for (let i = 0; i < y.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(y[i] * 32767))), 44 + i * 2);
  return b;
}

/* note-level precision / recall / F1: same MIDI pitch, onset within tol seconds (each note matched once) */
function noteF1(ref, est, tol) {
  tol = tol || 0.05;
  const used = new Set(); let tp = 0;
  ref.forEach(r => {
    let best = -1, bd = Infinity;
    est.forEach((e, i) => { if (used.has(i) || e.midi !== r.midi) return; const d = Math.abs(e.start - r.start); if (d <= tol && d < bd) { bd = d; best = i; } });
    if (best >= 0) { used.add(best); tp++; }
  });
  const p = est.length ? tp / est.length : 0, rc = ref.length ? tp / ref.length : 0;
  return { p, r: rc, f1: p + rc ? 2 * p * rc / (p + rc) : 0, tp, nRef: ref.length, nEst: est.length };
}

/* a phrase in beats -> seconds events. phrase: [{t, d, midi | midis:[...], strum}] */
function phraseToEvents(phrase, bpm, opts) {
  opts = opts || {};
  const spb = 60 / bpm, lead = opts.lead == null ? 0.3 : opts.lead, ev = [];
  phrase.forEach(p => {
    const ms = p.midis || [p.midi];
    ms.forEach((m, k) => ev.push({ start: lead + p.t * spb + k * (p.strum || 0), dur: p.d * spb - k * (p.strum || 0), midi: m, vel: p.vel }));
  });
  return ev;
}

module.exports = { SR, haveSet, loadNote, render, wav, noteF1, phraseToEvents };
