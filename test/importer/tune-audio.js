// Tuning / accuracy script for audio import on guitar (not part of run.js):
//   node test/importer/tune-audio.js [clips=16] ['[{"bp":{...},"clean":{...},"builtin":{...},"notes":{...}}, ...]']
// Renders random guitar phrases (melodies, arpeggios with ringing notes, strummed chords; steel / nylon / clean
// electric, some with noise) from the recorded notes in test/data/notes and prints note-level precision / recall / F1
// (pitch exact, onset within 50 ms) for each parameter variant ({} = current defaults).
// The built-in transcriber always runs; Basic Pitch runs when KG_TFJS points at a TensorFlow.js install
// (activations are cached in the OS temp folder, so trying post-processing variants is fast).
// Results with the guitar defaults (16 clips): Basic Pitch F1 0.89 (P 0.95, R 0.84; the piano settings gave F1 0.84,
// P 0.79), built-in F1 0.62 (was 0.55; strummed chords on bright electric guitar are its weak spot).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('./helpers');
const A = require('./audio-lib');

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SETS = ['FluidR3_GM_acoustic_guitar_steel', 'MusyngKite_acoustic_guitar_nylon', 'FatBoy_electric_guitar_clean', 'MusyngKite_acoustic_guitar_steel', 'FluidR3_GM_electric_guitar_clean', 'FatBoy_acoustic_guitar_nylon'];
const KEYS = { 0: ['C', 'F', 'G', 'Am'], 2: ['D', 'G', 'A', 'Bm'], 4: ['E', 'A', 'B7', 'C#m'], 7: ['G', 'C', 'D', 'Em'], 9: ['A', 'D', 'E', 'F#m'] };

function makeClip(seed, PA) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)];
  const bpm = Math.round(70 + r() * 60), kind = ['melody', 'arp', 'strum', 'mixed'][seed % 4];
  const key = pick([0, 2, 4, 7, 9]), chords = KEYS[key], lo = r() < 0.5 ? 45 : 52, scale = [];
  for (let m = lo; m <= lo + 22; m++) if ([0, 2, 4, 5, 7, 9, 11].includes(((m - key) % 12 + 12) % 12)) scale.push(m);
  let idx = scale.length >> 1, t = 0;
  const ph = [];
  for (let bar = 0; bar < 4; bar++, t += 4) {
    const k = kind === 'mixed' ? pick(['melody', 'arp', 'strum']) : kind, ch = PA.chordlib.voicings(pick(chords))[0].midis;
    if (k === 'melody') {
      for (let b = 0; b < 4;) { const d = Math.min(4 - b, pick([0.5, 0.5, 1, 1, 0.25, 1.5])); idx = Math.max(0, Math.min(scale.length - 1, idx + pick([-2, -1, -1, 1, 1, 2, 0, 3, -3]))); ph.push({ t: t + b, d, midi: scale[idx], vel: 0.6 + r() * 0.35 }); b += d; }
    } else if (k === 'arp') {
      [0, 2, 1, 3, 2, ch.length - 1, 1, 3].forEach((i, j) => ph.push({ t: t + j * 0.5, d: 4 - j * 0.5, midi: ch[Math.min(i, ch.length - 1)], vel: 0.55 + r() * 0.3 }));
    } else {
      [0, 1, 2, 3].forEach(b => ph.push({ t: t + b, d: 1, midis: b % 2 ? ch.slice().reverse() : ch, strum: 0.008 + r() * 0.01, vel: 0.6 + r() * 0.3 }));
    }
  }
  const ev = A.phraseToEvents(ph, bpm).sort((a, b) => a.start - b.start);
  ev.forEach((e, i) => { for (let j = i + 1; j < ev.length; j++) if (ev[j].midi === e.midi && ev[j].start > e.start + 0.01) { e.dur = Math.min(e.dur, ev[j].start - e.start); break; } });
  const events = ev.filter((e, i) => !ev.some((f, j) => j < i && f.midi === e.midi && Math.abs(f.start - e.start) < 0.01));
  const set = SETS[seed % SETS.length];
  return { seed, kind, bpm, set, events, audio: A.render(events, { set, noise: seed % 3 === 0 ? 0.002 : 0 }) };
}

(async () => {
  const PA = H.load(), I = PA.importer;
  const N = +process.argv[2] || 16, variants = JSON.parse(process.argv[3] || '[{}]');
  const clips = []; for (let s = 1; s <= N; s++) clips.push(makeClip(s, PA));
  const report = (label, v, per, tp, nr, ne) => { const p = tp / ne, r = tp / nr; console.log(label, JSON.stringify(v), 'P', p.toFixed(3), 'R', r.toFixed(3), 'F1', (2 * p * r / (p + r)).toFixed(3), per.join(' ')); };

  for (const v of variants) {
    const saved = I.config.builtin; I.config.builtin = Object.assign({}, saved, v.builtin || {});
    let tp = 0, nr = 0, ne = 0; const per = [];
    for (const c of clips) {
      const res = await I._internal.transcribe(c.audio, { sampleRate: A.SR, engine: 'builtin', builtinNotes: v.notes, clean: v.clean });
      const f = A.noteF1(c.events, res.notes); tp += f.tp; nr += f.nRef; ne += f.nEst; per.push(c.kind[0] + f.f1.toFixed(2));
    }
    I.config.builtin = saved;
    report('builtin    ', v, per, tp, nr, ne);
  }

  if (!process.env.KG_TFJS) { console.log('(Basic Pitch skipped: set KG_TFJS=/path/to/node_modules/@tensorflow/tfjs)'); return; }
  globalThis.tf = require(process.env.KG_TFJS); globalThis.tf.env().set('PROD', true);
  if (!globalThis.atob) globalThis.atob = s => Buffer.from(s, 'base64').toString('binary');
  const root = path.join(__dirname, '..', '..');
  globalThis.fetch = async url => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, url), 'utf8')) });
  I.config.modelUrls = ['models/basic-pitch/model.json'];
  const cacheDir = path.join(os.tmpdir(), 'kg-importer-bp-cache'); fs.mkdirSync(cacheDir, { recursive: true });
  for (const c of clips) {
    const f = path.join(cacheDir, c.seed + '.json');
    if (fs.existsSync(f)) {
      const j = JSON.parse(fs.readFileSync(f, 'utf8')), fr = Buffer.from(j.frames, 'base64'), on = Buffer.from(j.onsets, 'base64');
      c.act = { engine: 'basic-pitch', nFrames: j.nFrames, frames: new Float32Array(fr.buffer, fr.byteOffset, fr.length / 4), onsets: new Float32Array(on.buffer, on.byteOffset, on.length / 4) };
      continue;
    }
    const res = await I._internal.transcribe(c.audio, { sampleRate: A.SR, engine: 'basic-pitch', keepActivations: true });
    const a = res.activations;
    c.act = { engine: 'basic-pitch', nFrames: a.nFrames, frames: a.frames, onsets: a.onsets };
    fs.writeFileSync(f, JSON.stringify({ nFrames: a.nFrames, frames: Buffer.from(a.frames.buffer, a.frames.byteOffset, a.frames.byteLength).toString('base64'), onsets: Buffer.from(a.onsets.buffer, a.onsets.byteOffset, a.onsets.byteLength).toString('base64') }));
    process.stdout.write('.');
  }
  for (const v of variants) {
    let tp = 0, nr = 0, ne = 0; const per = [];
    for (const c of clips) {
      const res = await I._internal.transcribe(c.audio, { sampleRate: A.SR, activations: c.act, bp: v.bp, clean: v.clean });
      const f = A.noteF1(c.events, res.notes); tp += f.tp; nr += f.nRef; ne += f.nEst; per.push(c.kind[0] + f.f1.toFixed(2));
    }
    report('basic-pitch', v, per, tp, nr, ne);
  }
})();
