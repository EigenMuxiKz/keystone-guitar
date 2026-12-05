// Fast regression test for the microphone engine (src/pitch.js): node test/pitch/smoke.js   (< 60 s, exit 1 on regression)
// Uses a small subset of the evaluation material: the synthetic strings always, plus two real-sample sets when
// test/data exists (node test/pitch/prep.js). Thresholds sit a little below the measured full-evaluation numbers.
'use strict';
const t0 = Date.now();
const L = require('./lib'), D = require('./datasets'), M = require('./metrics'), S = require('./synth');
const { runTrack, PL } = require('./run');
const fails = [], rows = [];
let tl = Date.now();
function check(name, value, ok, fmt) { const now = Date.now(); rows.push(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(46)} ${fmt}  [${((now - tl) / 1000).toFixed(1)} s]`); tl = now; if (!ok) fails.push(name); }
const real = L.hasData();
const PICK = new Set(['synth1', 'FluidR3_GM_acoustic_guitar_steel', 'tonejs_guitar-nylon']);
D.setSourceFilter(s => PICK.has(s.name));

// ---- API surface
const api = ['isSupported', 'analyze', 'detectPitch', 'scoreChord', 'createTracker'].every(k => typeof PL[k] === 'function') &&
  ['start', 'stop', 'setSensitivity', 'setPolyphonic', 'setMuted', 'setTuning', 'chordState'].every(k => typeof PL.prototype[k] === 'function');
check('API (static + instance methods)', api, api, api ? 'present' : 'missing');

// ---- detectPitch on exact steady tones (various spectra incl. missing fundamental)
{
  const r = L.rng(7); let worst = 0, oct = 0;
  for (let k = 0; k < 40; k++) {
    const sr = k % 2 ? 44100 : 48000, f = L.midiToHz(r.pick([40, 45, 50, 55, 59, 64, 69, 76, 83])) * Math.pow(2, r.range(-40, 40) / 1200);
    const y = S.harmonicTone(f, sr, 0.2, [r.range(0, 1), 1, r.range(0.1, 0.8), r.range(0.05, 0.5), r.range(0, 0.3)]);
    L.addNoise(y, 30, r, 'pink');
    const p = PL.detectPitch(y.subarray(0, 4096), sr), c = p ? Math.abs(L.cents(p.freq, f)) : 1e9;
    if (c > 600) oct++; else worst = Math.max(worst, c);
  }
  check('detectPitch: steady tones worst error', worst, worst < 1 && oct === 0, `${worst.toFixed(3)} cents, octave errors ${oct}/40`);
}

// ---- scoreChord on hand-made frames (pure function)
{
  const sal = new Float32Array(55), put = (m, db) => { sal[m - 36] = Math.pow(10, db / 20); };
  [43, 47, 50, 55, 59, 67].forEach(m => put(m, -20)); put(62, -30); put(71, -28); put(74, -32); // G major + overtones
  const g = PL.scoreChord({ sal }, [43, 47, 50, 55, 59, 67]), em = PL.scoreChord({ sal }, [40, 47, 52, 55, 59, 64]);
  const silent = PL.scoreChord({ sal: new Float32Array(55) }, [43, 47, 50, 55, 59, 67]);
  const ok = g.ok && !em.ok && em.missing.includes(40) && !silent.ok;
  check('scoreChord: G frame accepted as G, not as Em', ok, ok, `G ok=${g.ok} score=${g.score}; Em ok=${em.ok} missing=${em.missing}`);
}

// ---- single notes and melodies
for (const cond of ['clean', 'ipad']) {
  const s = M.sumNotes(D.singleNotes('dev', cond, 40, 64).map(t => M.scoreNotes(t, runTrack(t).events)));
  check(`single notes ${cond}: F`, s.F, s.F >= 0.96, M.fmtNotes(s));
  check(`single notes ${cond}: median latency`, s.latMed, s.latMed <= 80, `${s.latMed.toFixed(0)} ms`);
  check(`single notes ${cond}: octave errors`, s.oct, s.oct <= Math.max(2, 0.03 * s.n), `${s.oct}/${s.n}`);
}
{
  const s = M.sumNotes(D.melodies('dev', 'clean', 1).map(t => M.scoreNotes(t, runTrack(t).events)));
  check('melodies clean: F', s.F, s.F >= 0.88, M.fmtNotes(s));
  const l = M.sumNotes(D.legato('dev', 'clean', 1).filter(t => t.src === 'synth1').map(t => M.scoreNotes(t, runTrack(t).events)));
  check('legato clean: F', l.F, l.F >= 0.93, M.fmtNotes(l));
}

// ---- tuner on open strings
{
  let worst = 0, oct = 0, n = 0;
  for (const src of D.sources('dev')) {
    const r = L.rng(11);
    for (const m of [40, 45, 50, 55, 59, 64]) {
      if (!D.hasNote(src, m)) continue;
      const sr = 48000, nx = D.note(src, m, sr, r, { dur: 2 }), x = new Float32Array(Math.floor(2.4 * sr));
      L.mixInto(x, nx, Math.floor(0.3 * sr), 0.3);
      const ref = L.refPitch(x, sr, Math.floor(0.6 * sr), Math.floor(1.7 * sr), L.midiToHz(m)).f0;
      const y = D.applyCond(Float32Array.from(x), sr, 'clean', r);
      const rd = runTrack({ x: y, sr }, { pitch: true }).pitches.filter(q => q.p && q.t > 0.6 && q.t < 1.7 && q.p.clarity >= 0.8).map(q => L.cents(q.p.freq, ref));
      oct += rd.filter(c => Math.abs(c) > 600).length; n += rd.length;
      const med = L.median(rd.filter(c => Math.abs(c) <= 600)); worst = Math.max(worst, Math.abs(med));
    }
  }
  check('tuner open strings: worst median error', worst, worst < 3 && oct === 0 && n > 50, `${worst.toFixed(2)} cents, octave errors ${oct}/${n}`);
}

// ---- chord check
{
  const keep = ['G', 'C', 'D', 'A', 'E', 'Am', 'Em'];
  let n = 0, acc = 0, fn = 0, fa = 0;
  for (const cond of ['clean', 'ipad']) {
    for (const t of D.chordTrials('dev', cond, 'correct', e => keep.includes(e))) {
      const r = runTrack(t, { chordQueries: [{ t: t.t + 0.3, expected: t.expected.filter(m => m != null) }] }).chordAt[0].res; n++; if (r.ok) acc++;
    }
    for (const t of D.chordTrials('dev', cond, 'near', (e, p) => D.nearGroup(e, p) === 'core')) {
      const r = runTrack(t, { chordQueries: [{ t: t.t + 0.3, expected: t.expected.filter(m => m != null) }] }).chordAt[0].res; fn++; if (r.ok) fa++;
    }
  }
  check('chords: correct strums accepted', acc / n, acc / n >= 0.9, `${acc}/${n}`);
  check('chords: core near misses (G/Em, C/Am, D/Dm, A/Am, E/Em) rejected', fa, fa === 0, `false accepts ${fa}/${fn}`);
}

// ---- strum onsets
{
  const s = { n: 0, det: 0, tp: 0, dbl: 0 };
  for (const t of D.strums('dev', 'clean', 1)) {
    const det = runTrack(t, { frames: true }).frames.filter(f => f.onset).map(f => f.onsetT != null ? f.onsetT : f.t);
    const r = M.scoreOnsets(t.onsets, det, 0.05); s.n += r.n; s.det += r.det; s.tp += r.tp; s.dbl += r.dbl;
  }
  const P = s.tp / s.det, R = s.tp / s.n, F = 2 * P * R / (P + R);
  check('strum onsets clean: F', F, F >= 0.88 && s.dbl <= 2, `P=${(100 * P).toFixed(1)} R=${(100 * R).toFixed(1)} F=${(100 * F).toFixed(1)} doubles=${s.dbl}`);
}

// ---- non-guitar sounds
{
  let notes = 0, chordFa = 0, q = 0, onsets = 0;
  for (const t of D.negatives('dev').filter(t => /silence|pink|speech\/|clicks/.test(t.name) && /\/[01]$/.test(t.name))) {
    const qs = []; for (let x = 0.5; x < 6; x += 0.5) qs.push({ t: x, expected: D.chordMidis('G').filter(m => m != null) });
    const out = runTrack(t, { frames: true, chordQueries: qs });
    if (/silence|pink/.test(t.name)) { notes += out.events.filter(e => e.type === 'on').length; onsets += out.frames.filter(f => f.onset).length; }
    q += out.chordAt.length; chordFa += out.chordAt.filter(c => c.res.ok).length;
  }
  check('silence/noise/speech/clicks: no chord accepted', chordFa, chordFa === 0, `${chordFa}/${q}`);
  check('silence/noise: no notes, few onsets', notes, notes === 0 && onsets <= 2, `notes ${notes}, onsets ${onsets}`);
}

// ---- the browser wrapper (start/feed/callbacks/chordState/mute/stop) with a mocked mic + ScriptProcessor fallback
async function wrapperCheck() {
  const nodes = [];
  class N { connect() {} disconnect() {} }
  class Ctx {
    constructor() { this.sampleRate = 44100; this.state = 'running'; this.destination = new N(); this.audioWorklet = { addModule: () => Promise.reject(new Error('no worklet')) }; }
    createMediaStreamSource() { return new N(); } createGain() { const g = new N(); g.gain = { value: 1 }; return g; }
    createScriptProcessor() { const sp = new N(); nodes.push(sp); return sp; } close() {}
  }
  globalThis.AudioContext = Ctx;
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() {} }] }) } }, configurable: true });
  const log = { on: 0, off: 0, pitch: 0, frames: 0, onsets: 0 };
  const pl = new PL({ onNoteOn: () => log.on++, onNoteOff: () => log.off++, onPitch: p => { if (p) log.pitch++; }, onFrame: f => { log.frames++; if (f.onset) log.onsets++; } });
  await pl.start();
  const sr = 44100, x = new Float32Array(sr * 1.5), G = [43, 47, 50, 55, 59, 67];
  G.forEach((m, k) => { const f = L.midiToHz(m), a = Math.floor((0.4 + 0.01 * k) * sr); for (let i = a; i < x.length; i++) { const t = (i - a) / sr; x[i] += 0.05 * Math.exp(-1.5 * t) * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t) + 0.3 * Math.sin(6 * Math.PI * f * t)); } });
  for (let i = 0; i < x.length; i += 1024) nodes[0].onaudioprocess({ inputBuffer: { getChannelData: () => x.subarray(i, i + 1024) } });
  const g = pl.chordState(G), em = pl.chordState([40, 47, 52, 55, 59, 64]);
  pl.setMuted(true); const muted = pl.chordState(G).ok; pl.stop();
  const ok = pl.running === false && log.on >= 1 && log.off >= 1 && log.pitch > 5 && log.frames > 100 && log.onsets === 1 && g.ok && g.ready && !em.ok && !muted;
  check('browser wrapper (mocked mic)', ok, ok, `notes on ${log.on}, tuner readings ${log.pitch}, frames ${log.frames}, strums ${log.onsets}, G ok=${g.ok}, Em ok=${em.ok}, muted ok=${muted}`);
}

wrapperCheck().catch(e => check('browser wrapper (mocked mic)', 0, false, String(e))).then(() => {
const sec = (Date.now() - t0) / 1000;
check('run time', sec, sec < 60, `${sec.toFixed(1)} s`);
console.log(rows.join('\n'));
if (!real) console.log('(test/data missing: synthetic strings only; run node test/pitch/prep.js for the real-sample sets)');
console.log(fails.length ? `\nSMOKE FAILED: ${fails.join('; ')}` : '\nsmoke ok');
process.exit(fails.length ? 1 : 0);
});
