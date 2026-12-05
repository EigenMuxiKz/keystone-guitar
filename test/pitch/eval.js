// Main evaluation: node test/pitch/eval.js [dev|test] [notes] [tuner] [chords] [strums] [neg] [--verbose]
'use strict';
const L = require('./lib'), D = require('./datasets'), M = require('./metrics');
const { runTrack } = require('./run');
const args = process.argv.slice(2);
const split = args.includes('test') ? 'test' : 'dev';
const verbose = args.includes('--verbose');
const conds = (args.find(a => a.startsWith('--cond=')) || '').slice(7).split(',').filter(Boolean);
const COND = conds.length ? conds : D.CONDS;
const want = s => !args.some(a => /^(notes|tuner|chords|strums|neg|cpu)$/.test(a)) || args.includes(s);
const report = { split };
let cpuSec = 0, audioSec = 0;
function run(track, o) { const r = runTrack(track, o); cpuSec += r.cpu; audioSec += r.dur; return r; }

if (want('notes')) {
  report.notes = {};
  for (const kind of ['single', 'melody', 'legato']) {
    const all = [];
    for (const cond of COND) {
      const tracks = kind === 'single' ? D.singleNotes(split, cond) : kind === 'melody' ? D.melodies(split, cond) : D.legato(split, cond);
      const rs = [];
      for (const t of tracks) {
        const out = run(t);
        const s = M.scoreNotes(t, out.events);
        rs.push(s);
        if (verbose && (s.fp || s.missed.length)) console.log('   ', t.name, 'missed', s.missed.map(m => m.midi + '@' + m.t.toFixed(2) + (m.legato || '')).join(' '), 'fp', s.fps.map(f => f.midi + '@' + f.t + ':' + f.kind).join(' '));
      }
      const sum = M.sumNotes(rs); all.push(...rs);
      console.log(`${kind.padEnd(7)} ${cond.padEnd(6)} ${M.fmtNotes(sum)}`);
      report.notes[kind + '/' + cond] = sum;
    }
    const sum = M.sumNotes(all); report.notes[kind] = sum;
    console.log(`${kind.padEnd(7)} ALL    ${M.fmtNotes(sum)}`);
  }
}

if (want('tuner')) {
  // plucked notes: readings between 0.3 s and 1.4 s after the attack vs. a high-resolution reference of the same span
  const S = require('./synth');
  const OPEN = [40, 45, 50, 55, 59, 64], EXTRA = [36, 38, 43, 48, 52, 57, 62, 67, 69, 72, 76, 81, 86];
  const per = {}, all = { err: [], jit: [], oct: 0, n: 0, cov: [] };
  for (const cond of COND) {
    D.sources(split).forEach((src, si) => {
      const r = L.rng(D.SPLITS[split].seed + 300000 + si * 13 + D.CONDS.indexOf(cond) * 1000);
      for (const m of OPEN.concat(EXTRA)) {
        if (!D.hasNote(src, m)) continue;
        const sr = D.applyCond ? (cond === 'ipad' ? 44100 : r() < 0.3 ? 44100 : 48000) : 48000;
        const nx = D.note(src, m, sr, r, { dur: 2 }); if (!nx || nx.length < 1.5 * sr) continue;
        const x = new Float32Array(Math.floor(2.6 * sr)), t0 = 0.4; L.mixInto(x, nx, Math.floor(t0 * sr), r.range(0.3, 1));
        const clean = Float32Array.from(x);
        const y = D.applyCond(x, sr, cond, r);
        const ref = L.refPitch(clean, sr, Math.floor((t0 + 0.3) * sr), Math.floor((t0 + 1.4) * sr), L.midiToHz(m)).f0;
        const out = run({ x: y, sr }, { pitch: true });
        const rd = out.pitches.filter(q => q.t >= t0 + 0.3 && q.t <= t0 + 1.4);
        const good = rd.filter(q => q.p && q.p.clarity >= 0.8).map(q => L.cents(q.p.freq, ref));
        const oct = good.filter(c => Math.abs(c) > 600).length, inl = good.filter(c => Math.abs(c) <= 600);
        const med = inl.length ? L.median(inl) : NaN;
        const key = OPEN.includes(m) ? 'open' + m : m < 40 ? 'low' : 'fretted';
        const p = per[key] = per[key] || { err: [], jit: [], oct: 0, n: 0, cov: [] };
        for (const o of [p, all]) {
          if (!isNaN(med)) { o.err.push(Math.abs(med)); for (const c of inl) o.jit.push(Math.abs(c - med)); }
          o.oct += oct; o.n += good.length; o.cov.push(good.length / Math.max(1, rd.length));
        }
        if (verbose && (Math.abs(med) > 3 || oct || isNaN(med))) console.log('   tuner', src.name, m, cond, 'med', med.toFixed(2), 'oct', oct, '/', good.length, 'cov', (good.length / Math.max(1, rd.length)).toFixed(2), rd.filter(q => q.p && q.p.clarity >= 0.8 && Math.abs(L.cents(q.p.freq, ref)) > 600).map(q => (q.t - t0).toFixed(2) + ':' + L.cents(q.p.freq, ref).toFixed(0) + '/' + q.p.clarity.toFixed(2)).join(' '));
      }
    });
  }
  const fmt = (k, o) => `${k.padEnd(9)} |median err| mean=${L.mean(o.err).toFixed(2)} p90=${L.pct(o.err, 0.9).toFixed(2)} max=${Math.max(...o.err).toFixed(2)} c; readout jitter p90=${L.pct(o.jit, 0.9).toFixed(2)} c; octave errors ${o.oct}/${o.n} (${(100 * o.oct / Math.max(1, o.n)).toFixed(2)}%); coverage ${(100 * L.mean(o.cov)).toFixed(1)}%`;
  report.tuner = {};
  for (const k of Object.keys(per).sort()) { console.log('tuner', fmt(k, per[k])); report.tuner[k] = per[k]; }
  console.log('tuner', fmt('ALL', all));
  // exact steady tones (various spectra, +-40 cents off, 30 dB SNR)
  const st = [];
  const r = L.rng(D.SPLITS[split].seed + 310000);
  for (let k = 0; k < 120; k++) {
    const sr = r() < 0.5 ? 44100 : 48000, f = L.midiToHz(r.pick(OPEN.concat(EXTRA))) * Math.pow(2, r.range(-40, 40) / 1200);
    const amps = [r.range(0.02, 1), 1, r.range(0.1, 0.8), r.range(0.05, 0.5), r.range(0, 0.3), r.range(0, 0.2)];
    const y = S.harmonicTone(f, sr, 1.2, amps); L.scale(y, r.range(0.01, 0.3)); L.addNoise(y, 30, r, 'pink');
    const out = run({ x: y, sr }, { pitch: true });
    const c = out.pitches.filter(q => q.t > 0.3 && q.p).map(q => Math.abs(L.cents(q.p.freq, f)));
    st.push(Math.max(...c));
  }
  console.log(`tuner steady tones (30 dB SNR): max |err| per tone: median=${L.median(st).toFixed(3)} p90=${L.pct(st, 0.9).toFixed(3)} max=${Math.max(...st).toFixed(3)} cents`);
  report.tunerSteady = { med: L.median(st), p90: L.pct(st, 0.9), max: Math.max(...st) };
}
console.log(`cpu: ${(cpuSec / Math.max(1, audioSec) * 100).toFixed(2)}% of real time (${audioSec.toFixed(0)} s audio)`);
module.exports = report;
