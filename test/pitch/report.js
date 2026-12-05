// Full evaluation of one split, all recording conditions in parallel, printed as Markdown (for RESULTS.md).
//   node test/pitch/report.js [dev|test]        (~5-6 min on 4 cores; needs test/data from prep.js)
'use strict';
const cp = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
const L = require('./lib'), D = require('./datasets');
const split = process.argv.includes('test') ? 'test' : 'dev';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-report-'));

function runAll() {
  return Promise.all(D.CONDS.map(c => new Promise((res, rej) => {
    const out = path.join(tmp, c + '.json');
    const p = cp.spawn(process.execPath, [path.join(__dirname, 'eval.js'), split, '--cond=' + c, '--json=' + out], { stdio: ['ignore', 'ignore', 'inherit'] });
    p.on('exit', code => code ? rej(new Error('eval failed for ' + c)) : res([c, JSON.parse(fs.readFileSync(out, 'utf8'))]));
  })));
}
const pc = (x, d) => (100 * x).toFixed(d == null ? 1 : d) + '%';
const ms = x => (1000 * x).toFixed(0);

runAll().then(results => {
  const R = Object.fromEntries(results);
  const lines = [];
  const P = s => lines.push(s);
  P(`### Split: ${split}  (sources: ${D.sources(split).map(s => s.name).join(', ')})`);
  P('');
  // ---- notes
  P('#### Note detection (note-on events; hit = right MIDI note within -30..+250 ms of the pluck)');
  P('');
  P('| material | condition | notes | precision | recall | F | latency median | latency p90 | octave errors / note | re-strike recall | legato recall |');
  P('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const kind of ['single', 'melody', 'legato']) {
    const all = { n: 0, tp: 0, fp: 0, lat: [], oct: 0, reN: 0, reTp: 0, legN: 0, legTp: 0 };
    for (const c of D.CONDS) {
      const s = R[c].notes[kind];
      for (const k in all) if (k === 'lat') all.lat.push(...s.lat); else all[k] += s[k];
      P(`| ${kind} | ${c} | ${s.n} | ${pc(s.P)} | ${pc(s.R)} | ${pc(s.F)} | ${s.latMed.toFixed(0)} ms | ${s.lat90.toFixed(0)} ms | ${pc(s.oct / s.n, 2)} | ${s.reN ? pc(s.reTp / s.reN) : '-'} | ${s.legN ? pc(s.legTp / s.legN) : '-'} |`);
    }
    const Pp = all.tp / (all.tp + all.fp), Rr = all.tp / all.n;
    P(`| **${kind}** | **all** | ${all.n} | **${pc(Pp)}** | **${pc(Rr)}** | **${pc(2 * Pp * Rr / (Pp + Rr))}** | **${ms(L.median(all.lat))} ms** | ${ms(L.pct(all.lat, 0.9))} ms | ${pc(all.oct / all.n, 2)} | ${all.reN ? pc(all.reTp / all.reN) : '-'} | ${all.legN ? pc(all.legTp / all.legN) : '-'} |`);
  }
  P('');
  // ---- tuner
  P('#### Tuner (plucked notes, readings 0.3-1.4 s after the pluck vs. a high-resolution reference of the clean note)');
  P('');
  P('| string | mean abs. error of the median reading | p90 | max | reading jitter p90 | octave errors | coverage |');
  P('|---|---|---|---|---|---|---|');
  const keys = ['open40', 'open45', 'open50', 'open55', 'open59', 'open64', 'fretted', 'low'];
  const names = { open40: 'E2 (6th open)', open45: 'A2 (5th open)', open50: 'D3 (4th open)', open55: 'G3 (3rd open)', open59: 'B3 (2nd open)', open64: 'E4 (1st open)', fretted: 'fretted notes 43-86', low: 'C2/D2 (drop tunings)' };
  for (const k of keys) {
    const a = { err: [], jit: [], oct: 0, n: 0, cov: [] };
    for (const c of D.CONDS) { const t = R[c].tuner[k]; if (!t) continue; a.err.push(...t.err); a.jit.push(...t.jit); a.oct += t.oct; a.n += t.n; a.cov.push(...t.cov); }
    P(`| ${names[k]} | ${L.mean(a.err).toFixed(2)} c | ${L.pct(a.err, 0.9).toFixed(2)} c | ${Math.max(...a.err).toFixed(2)} c | ${L.pct(a.jit, 0.9).toFixed(2)} c | ${a.oct}/${a.n} (${pc(a.oct / Math.max(1, a.n), 2)}) | ${pc(L.mean(a.cov))} |`);
  }
  const st = R.clean.tunerSteady;
  P('');
  P(`Steady synthetic tones (exact frequency, 30 dB SNR, 120 tones): worst reading per tone median ${st.med.toFixed(3)} c, p90 ${st.p90.toFixed(3)} c, max ${st.max.toFixed(3)} c.`);
  P('');
  // ---- chords
  P('#### Chord check (`chordState` 300 ms after the strum)');
  P('');
  P('| condition | correct accepted | one weak inner string accepted | near-miss falsely accepted: core pairs | other near misses | inversion G/B for G | dead string reported missing |');
  P('|---|---|---|---|---|---|---|');
  const tot = { c: [0, 0], w: [0, 0], core: [0, 0], other: [0, 0], inv: [0, 0], m: [0, 0] };
  for (const c of D.CONDS) {
    const ch = R[c].chords, g = ch['near/' + c].grp;
    const add = (k, n, x) => { tot[k][0] += n; tot[k][1] += x; };
    add('c', ch['correct/' + c].n, ch['correct/' + c].acc * ch['correct/' + c].n); add('w', ch['weak/' + c].n, ch['weak/' + c].acc * ch['weak/' + c].n);
    add('core', g.core[0], g.core[1]); add('other', g.other[0], g.other[1]); add('inv', g.inversion[0], g.inversion[1]);
    add('m', ch['mute/' + c].n, ch['mute/' + c].mute * ch['mute/' + c].n);
    P(`| ${c} | ${pc(ch['correct/' + c].acc)} | ${pc(ch['weak/' + c].acc)} | ${pc(g.core[1] / g.core[0])} (${g.core[1]}/${g.core[0]}) | ${pc(g.other[1] / g.other[0])} | ${pc(g.inversion[1] / g.inversion[0])} | ${pc(ch['mute/' + c].mute)} |`);
  }
  const f = k => pc(tot[k][1] / tot[k][0]);
  P(`| **all** | **${f('c')}** (n=${tot.c[0]}) | **${f('w')}** | **${f('core')}** (${tot.core[1]}/${tot.core[0]}) | **${f('other')}** (n=${tot.other[0]}) | ${f('inv')} | ${f('m')} |`);
  P('');
  // ---- strums
  P('#### Strum onsets (`onFrame().onset`, hit = within 50 ms of the first string)');
  P('');
  P('| condition | strums | precision | recall | F | double triggers | up-strum recall | timing median |');
  P('|---|---|---|---|---|---|---|---|');
  const sa = { n: 0, det: 0, tp: 0, dbl: 0, upN: 0, upTp: 0, dev: [] };
  for (const c of D.CONDS) {
    const s = R[c].strums[c]; for (const k in sa) if (k === 'dev') sa.dev.push(...s.dev); else sa[k] += s[k];
    const Pp = s.tp / s.det, Rr = s.tp / s.n;
    P(`| ${c} | ${s.n} | ${pc(Pp)} | ${pc(Rr)} | ${pc(2 * Pp * Rr / (Pp + Rr))} | ${s.dbl} | ${pc(s.upTp / s.upN)} | ${ms(L.median(s.dev))} ms |`);
  }
  { const Pp = sa.tp / sa.det, Rr = sa.tp / sa.n; P(`| **all** | ${sa.n} | **${pc(Pp)}** | **${pc(Rr)}** | **${pc(2 * Pp * Rr / (Pp + Rr))}** | ${sa.dbl} | ${pc(sa.upTp / sa.upN)} | ${ms(L.median(sa.dev))} ms |`); }
  P('');
  // ---- negatives
  P('#### Non-guitar sounds (6 x 6 s each)');
  P('');
  P('| sound | note-ons / min | strum onsets / min | chord false accepts |');
  P('|---|---|---|---|');
  for (const k in R.clean.neg) { const p = R.clean.neg[k]; P(`| ${k} | ${(60 * p.notes / p.dur).toFixed(1)} | ${(60 * p.onsets / p.dur).toFixed(1)} | ${p.cfa}/${p.cq} |`); }
  P('');
  const cpu = D.CONDS.reduce((a, c) => [a[0] + R[c].cpu.cpuSec, a[1] + R[c].cpu.audioSec], [0, 0]);
  P(`CPU (Node, this machine, one core): ${pc(cpu[0] / cpu[1], 2)} of real time over ${cpu[1].toFixed(0)} s of audio (tracker with tuner, frames and chord queries enabled).`);
  console.log(lines.join('\n'));
}).catch(e => { console.error(e); process.exit(1); });
