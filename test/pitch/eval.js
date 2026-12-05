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
// parameter overrides for experiments: --prm=need0:6,need1:4
const prmArg = (args.find(a => a.startsWith('--prm=')) || '').slice(6);
if (prmArg) L.setPrm(L.loadEngine(), prmArg);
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
  const ct = COND.length === 1 ? COND[0].padEnd(6) + ' ' : '';
  for (const k of Object.keys(per).sort()) { console.log('tuner', ct + fmt(k, per[k])); report.tuner[k] = per[k]; }
  console.log('tuner', ct + fmt('ALL', all)); report.tuner.ALL = all;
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
  if (COND.length === 1 && COND[0] !== 'clean') { /* steady tones do not depend on the condition */ } else
  console.log(`tuner steady tones (30 dB SNR): max |err| per tone: median=${L.median(st).toFixed(3)} p90=${L.pct(st, 0.9).toFixed(3)} max=${Math.max(...st).toFixed(3)} cents`);
  report.tunerSteady = { med: L.median(st), p90: L.pct(st, 0.9), max: Math.max(...st) };
}
if (want('chords')) {
  // one strum per track; chordState() 300 ms after the strum started (the app asks after the strum has rung a bit)
  report.chords = {};
  const kinds = ['correct', 'weak', 'near', 'mute'];
  const tot = {};
  for (const cond of COND) {
    for (const kind of kinds) {
      const tr = D.chordTrials(split, cond, kind);
      let acc = 0, n = 0, presN = 0, presT = 0, muteHit = 0, muteN = 0, ready = 0;
      const grp = { core: [0, 0], other: [0, 0], inversion: [0, 0] };
      const bad = [];
      for (const t of tr) {
        const exp = t.expected.filter(m => m != null);
        const out = run(t, { chordQueries: [{ t: t.t + 0.3, expected: exp }] });
        const res = out.chordAt[0].res;
        n++; if (res.ok) acc++; if (res.ready) ready++;
        if (kind === 'near') { const g = grp[D.nearGroup(t.expName, t.playedName)]; g[0]++; if (res.ok) g[1]++; }
        presN += res.present.length; presT += res.present.filter(Boolean).length;
        if (kind === 'mute') { muteN++; if (res.missing.includes(t.expected[t.muted])) muteHit++; }
        if (verbose && kind !== 'mute' && (kind === 'near' ? res.ok : !res.ok)) bad.push(`${t.expName}<-${t.playedName}/${t.src} miss=${res.missing} extra=${res.extra} [${(res.extraNotes||[]).join(' ')}] exp=${exp.join(',')} expl=${res.explained} sc=${res.score}`);
      }
      const k = kind + '/' + cond;
      report.chords[k] = { n, acc: acc / n, pres: presT / presN, mute: muteN ? muteHit / muteN : null, ready: ready / n };
      const tk = tot[kind] = tot[kind] || { n: 0, acc: 0, grp: { core: [0, 0], other: [0, 0], inversion: [0, 0] } }; tk.n += n; tk.acc += acc;
      if (kind === 'near') { report.chords[k].grp = grp; for (const g in grp) { tk.grp[g][0] += grp[g][0]; tk.grp[g][1] += grp[g][1]; } }
      const gs = kind === 'near' ? ' [' + Object.keys(grp).map(g => `${g} ${(100 * grp[g][1] / Math.max(1, grp[g][0])).toFixed(1)}% of ${grp[g][0]}`).join(', ') + ']' : '';
      console.log(`chords  ${cond.padEnd(6)} ${kind.padEnd(7)} n=${n} ${kind === 'near' ? 'FALSE-accept' : 'accept'}=${(100 * acc / n).toFixed(1)}%${gs} notes-present=${(100 * presT / presN).toFixed(1)}%` + (muteN ? ` dead-string-found=${(100 * muteHit / muteN).toFixed(1)}%` : '') + ` ready=${(100 * ready / n).toFixed(0)}%`);
      if (verbose) for (const b of bad.slice(0, 40)) console.log('   ', b);
    }
  }
  for (const k of kinds) if (tot[k]) {
    const g = tot[k].grp, gs = k === 'near' ? ' [' + Object.keys(g).map(q => `${q} ${(100 * g[q][1] / Math.max(1, g[q][0])).toFixed(1)}% of ${g[q][0]}`).join(', ') + ']' : '';
    console.log(`chords  ALL    ${k.padEnd(7)} n=${tot[k].n} ${k === 'near' ? 'FALSE-accept' : 'accept'}=${(100 * tot[k].acc / tot[k].n).toFixed(1)}%${gs}`);
    report.chords['ALL/' + k] = { n: tot[k].n, acc: tot[k].acc / tot[k].n, grp: k === 'near' ? g : undefined };
  }
}

if (want('strums')) {
  report.strums = {};
  const all = { n: 0, det: 0, tp: 0, dbl: 0, upN: 0, upTp: 0, dev: [] };
  for (const cond of COND) {
    const s = { n: 0, det: 0, tp: 0, dbl: 0, upN: 0, upTp: 0, dev: [] };
    for (const t of D.strums(split, cond)) {
      const out = run(t, { frames: true });
      const det = out.frames.filter(f => f.onset).map(f => f.onsetT != null ? f.onsetT : f.t);
      const r = M.scoreOnsets(t.onsets, det, 0.05);
      const up = t.onsets.filter(o => o.dir === 'U'), upTp = up.filter(o => det.some(d => Math.abs(d - o.t) <= 0.05)).length;
      for (const o of [s, all]) { o.n += r.n; o.det += r.det; o.tp += r.tp; o.dbl += r.dbl; o.upN += up.length; o.upTp += upTp; o.dev.push(...r.dev); }
      if (verbose && (r.tp < r.n || r.det > r.tp)) console.log('   ', t.name, t.pat, 'n', r.n, 'det', r.det, 'tp', r.tp, 'dbl', r.dbl);
    }
    const fmt = (o) => { const P = o.tp / Math.max(1, o.det), R = o.tp / Math.max(1, o.n); return `n=${o.n} P=${(100 * P).toFixed(1)} R=${(100 * R).toFixed(1)} F=${(200 * P * R / Math.max(1e-9, P + R)).toFixed(1)} double=${o.dbl} up-strum R=${(100 * o.upTp / Math.max(1, o.upN)).toFixed(1)}% timing med=${(1000 * L.median(o.dev)).toFixed(0)}ms`; };
    report.strums[cond] = s;
    console.log(`strums  ${cond.padEnd(6)} ${fmt(s)}`);
    if (cond === COND[COND.length - 1] && COND.length > 1) console.log(`strums  ALL    ${fmt(all)}`);
  }
}

if (want('neg') && COND.includes('clean')) { // condition-independent: run once
  // non-guitar sounds: ghost note-ons, strum onsets and chord false accepts per minute
  const r = L.rng(4242);
  const per = {};
  for (const t of D.negatives(split)) {
    const kind = t.name.split('/')[1];
    const qs = []; for (let q = 0.5; q < t.x.length / t.sr; q += 0.25) qs.push({ t: q, expected: D.chordMidis(r.pick(D.CORRECT)).filter(m => m != null) });
    const out = run(t, { frames: true, chordQueries: qs });
    const p = per[kind] = per[kind] || { dur: 0, notes: 0, onsets: 0, cq: 0, cfa: 0 };
    p.dur += t.x.length / t.sr; p.notes += out.events.filter(e => e.type === 'on').length; p.onsets += out.frames.filter(f => f.onset).length;
    p.cq += out.chordAt.length; p.cfa += out.chordAt.filter(c => c.res.ok).length;
  }
  report.neg = per;
  for (const k in per) { const p = per[k]; console.log(`neg     ${k.padEnd(10)} notes/min=${(60 * p.notes / p.dur).toFixed(1)} onsets/min=${(60 * p.onsets / p.dur).toFixed(1)} chord false-accept=${(100 * p.cfa / p.cq).toFixed(2)}% (${p.cfa}/${p.cq})`); }
}

console.log(`cpu: ${(cpuSec / Math.max(1, audioSec) * 100).toFixed(2)}% of real time (${audioSec.toFixed(0)} s audio)`);
report.cpu = { cpuSec, audioSec };
const jsonArg = args.find(a => a.startsWith('--json='));
if (jsonArg) require('fs').writeFileSync(jsonArg.slice(7), JSON.stringify(report));
module.exports = report;
