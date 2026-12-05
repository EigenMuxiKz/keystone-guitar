// Deterministic test material: single notes, melodies (re-strikes), legato, chords, strums, negatives.
// Two disjoint splits: 'dev' (used while tuning the algorithm) and 'test' (held out: other instruments,
// other synth bodies/seeds; only looked at for the final report).
'use strict';
const L = require('./lib'), S = require('./synth');

const SPLITS = {
  dev: {
    sets: ['FluidR3_GM_acoustic_guitar_nylon', 'FluidR3_GM_acoustic_guitar_steel', 'FluidR3_GM_electric_guitar_clean',
      'MusyngKite_acoustic_guitar_nylon', 'FatBoy_acoustic_guitar_nylon', 'FatBoy_electric_guitar_clean', 'tonejs_guitar-nylon', 'tonejs_guitar-electric'],
    synth: [1, 2, 3], seed: 1
  },
  test: {
    sets: ['MusyngKite_acoustic_guitar_steel', 'MusyngKite_electric_guitar_clean', 'FatBoy_acoustic_guitar_steel', 'tonejs_guitar-acoustic'],
    synth: [101, 102, 103], seed: 1000
  }
};
const BAD = { 'tonejs_guitar-nylon': [74] }; // mislabelled sample (53 cents off)
const STD = [40, 45, 50, 55, 59, 64];

function available(set) { const a = L.sets()[set] || []; return a.filter(m => !(BAD[set] || []).includes(m)); }
// resample by ratio (>1 = higher pitch), cubic interpolation
function resample(x, ratio) {
  const n = Math.floor((x.length - 3) / ratio), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * ratio, k = Math.floor(p), t = p - k;
    const a = x[k > 0 ? k - 1 : 0], b = x[k], c = x[k + 1], d = x[k + 2];
    y[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }
  return y;
}
// a plucked note from a source; returns Float32Array starting at the attack (copy, peak ~ 1 * vel)
function note(src, midi, sr, r, o) {
  o = o || {};
  if (src.synth) {
    return S.ksString({ sr, dur: o.dur || 2.5, f0: L.midiToHz(midi), rng: r, bodySeed: src.synth, vel: o.vel == null ? r.range(0.5, 1) : o.vel });
  }
  const av = available(src.set);
  let best = null; for (const m of av) if (best === null || Math.abs(m - midi) < Math.abs(best - midi)) best = m;
  if (best === null || Math.abs(best - midi) > 3) return null;
  const s = L.loadNote(src.set, best, sr);
  let x = Float32Array.from(s.x);
  if (best !== midi) x = resample(x, Math.pow(2, (midi - best) / 12));
  L.scale(x, 1 / s.peak);
  const len = Math.min(x.length, Math.floor((o.dur || 2.5) * sr));
  return x.subarray(0, len);
}
let srcFilter = null; // optional subset (smoke test); also skips sample sets that are not downloaded
function setSourceFilter(f) { srcFilter = f; }
function sources(split) {
  const sp = SPLITS[split], have = L.hasData();
  return sp.sets.filter(() => have).map(s => ({ set: s, name: s })).concat(sp.synth.map(b => ({ synth: b, name: 'synth' + b })))
    .filter(s => !srcFilter || srcFilter(s));
}
function hasNote(src, midi) { if (src.synth) return true; const av = available(src.set); return av.some(m => Math.abs(m - midi) <= (src.set.startsWith('tonejs') ? 2 : 0)); }

// ---- recording conditions
const CONDS = ['clean', 'noise', 'room', 'ipad'];
function applyCond(x, sr, cond, r) {
  let y = x;
  const lvl = Math.pow(10, r.range(-32, -8) / 20), pk = L.peakAbs(y) || 1;
  L.scale(y, lvl / pk);
  if (cond === 'room') y = L.reverb(y, sr, r.range(0.35, 0.8), r.range(0.25, 0.6), r);
  if (cond === 'ipad') { y = L.biquad(y, 'hp', 160, 0.7, sr); y = L.biquad(y, 'hp', 100, 0.7, sr); }
  // always a little background noise (mic self-noise ~ -75 dBFS RMS)
  const nf = L.pinkNoise(y.length, r), g = Math.pow(10, -75 / 20) / (L.rms(nf) || 1);
  for (let i = 0; i < y.length; i++) y[i] += nf[i] * g;
  if (cond === 'noise') L.addNoise(y, r.range(18, 26), r, r() < 0.5 ? 'pink' : 'white');
  if (cond === 'ipad') L.addNoise(y, 32, r, 'pink');
  return y;
}
function srFor(cond, r) { return cond === 'ipad' ? 44100 : r() < 0.3 ? 44100 : 48000; }

// ---- single notes: every note of every source, separated by damping + silence; optional sympathetic open string
function singleNotes(split, cond, lo, hi) {
  const out = [], base = SPLITS[split].seed;
  sources(split).forEach((src, si) => {
    const r = L.rng(base + 17 * si + 1000 * CONDS.indexOf(cond)), sr = srFor(cond, r);
    const notes = [];
    for (let m = lo || 40; m <= (hi || 88); m++) if (hasNote(src, m)) notes.push(m);
    const segDur = 1.9, total = 0.5 + notes.length * segDur + 0.5, x = new Float32Array(Math.floor(total * sr)), ref = [], symp = [];
    notes.forEach((m, k) => {
      const t0 = 0.5 + k * segDur + r.range(0, 0.1), at = Math.floor(t0 * sr), len = r.range(0.7, 1.4);
      const v = r.range(0.3, 1), nx = Float32Array.from(note(src, m, sr, r, { dur: len + 0.1 }));
      L.fadeOut(nx, Math.floor(len * sr), Math.floor(0.04 * sr));
      L.mixInto(x, nx, at, v);
      ref.push({ t: t0, midi: m, off: t0 + len });
      // sympathetic resonance of an open string sharing a partial, -28..-38 dB, slow rise, no attack
      if (r() < 0.5) {
        const cands = STD.filter(o => o !== m && [0, 7, 12, 19, 24, -12, -19, -24, 5, -5].includes(m - o));
        if (cands.length) {
          const o = r.pick(cands), sx = S.harmonicTone(L.midiToHz(o), sr, len, [1, 0.4, 0.2], 1.2), g = v * Math.pow(10, r.range(-38, -28) / 20);
          const rise = Math.floor(0.15 * sr); for (let i = 0; i < sx.length; i++) sx[i] *= Math.min(1, i / rise);
          L.fadeOut(sx, sx.length - Math.floor(0.04 * sr), Math.floor(0.04 * sr));
          L.mixInto(x, sx, at + Math.floor(0.03 * sr), g); symp.push({ t: t0, midi: o });
        }
      }
    });
    out.push({ name: `single/${src.name}/${cond}`, src: src.name, cond, sr, x: applyCond(x, sr, cond, r), notes: ref, symp });
  });
  return out;
}

// ---- melodies with re-strikes and ringing notes (picked lines in a fret box)
function melodies(split, cond, count) {
  const out = [], base = SPLITS[split].seed + 50000;
  sources(split).forEach((src, si) => {
    for (let c = 0; c < (count || 2); c++) {
      const r = L.rng(base + 31 * si + 7 * c + 1000 * CONDS.indexOf(cond)), sr = srFor(cond, r);
      const fret0 = r.int(0, 9), bpm = r.range(70, 150), ref = [];
      let t = 0.5, prev = null; const evs = [];
      for (let k = 0; k < 24; k++) {
        let m;
        if (prev !== null && r() < 0.25) m = prev; // re-strike
        else { const s = r.int(0, 5); m = STD[s] + fret0 + r.int(0, 4); }
        if (!hasNote(src, m)) continue;
        const dur = 60 / bpm * r.pick([0.5, 0.5, 1, 1, 1.5, 2]);
        evs.push({ t, m, dur }); ref.push({ t, midi: m, restrike: m === prev });
        prev = m; t += dur;
      }
      const x = new Float32Array(Math.floor((t + 1.2) * sr));
      evs.forEach((e, k) => {
        const nx = Float32Array.from(note(src, e.m, sr, r, { dur: 2.2 }));
        // same note next: string is re-plucked (damps itself); otherwise let ring up to 2x duration (different string)
        const next = evs[k + 1], ring = next && next.m === e.m ? e.dur : e.dur * r.range(1, 2.2);
        L.fadeOut(nx, Math.min(nx.length - 1, Math.floor(ring * sr)), Math.floor(0.03 * sr));
        L.mixInto(x, nx, Math.floor(e.t * sr), r.range(0.4, 1));
      });
      out.push({ name: `melody/${src.name}/${c}/${cond}`, src: src.name, cond, sr, x: applyCond(x, sr, cond, r), notes: ref, symp: [] });
    }
  });
  return out;
}

// ---- legato (synthetic strings: delay-length changes keep the vibrating energy)
function legato(split, cond, count) {
  const out = [], base = SPLITS[split].seed + 90000;
  SPLITS[split].synth.forEach((b, si) => {
    for (let c = 0; c < (count || 4); c++) {
      const r = L.rng(base + 13 * si + 5 * c + 1000 * CONDS.indexOf(cond)), sr = srFor(cond, r);
      const ref = [], dontCare = [];
      let x = new Float32Array(Math.floor(12 * sr)), t = 0.5;
      while (t < 10.5) {
        const s = r.int(0, 5), f0 = r.int(0, 9), m0 = STD[s] + f0, segs = [{ t: 0, f: L.midiToHz(m0) }];
        ref.push({ t, midi: m0 });
        let tt = r.range(0.25, 0.5), m = m0;
        const n = r.int(1, 3);
        for (let k = 0; k < n; k++) {
          const kind = r.pick(['h', 'p', 's']);
          let d = kind === 'h' ? r.int(1, 3) : kind === 'p' ? -r.int(1, 3) : r.pick([-1, 1]) * r.int(2, 5);
          if (m + d < 40) d = Math.abs(d);
          const mn = m + d;
          if (kind === 's') {
            const g = r.range(0.06, 0.15);
            segs.push({ t: tt, f: L.midiToHz(mn), slide: true, glide: g });
            const a = Math.min(m, mn), bb = Math.max(m, mn);
            for (let q = a + 1; q < bb; q++) dontCare.push({ t: t + tt, t1: t + tt + g + 0.15, midi: q });
            ref.push({ t: t + tt + g, midi: mn, legato: 's' });
          } else {
            segs.push({ t: tt, f: L.midiToHz(mn), hammer: kind === 'h' ? r.range(0.05, 0.15) : r.range(0.1, 0.25) });
            ref.push({ t: t + tt, midi: mn, legato: kind });
          }
          m = mn; tt += r.range(0.2, 0.45);
        }
        const y = S.ksString({ sr, dur: tt + 0.3, segs, rng: r, bodySeed: b, vel: r.range(0.6, 1) });
        L.fadeOut(y, Math.floor((tt + 0.05) * sr), Math.floor(0.04 * sr));
        L.mixInto(x, y, Math.floor(t * sr), 1);
        t += tt + r.range(0.4, 0.7);
      }
      x = x.subarray(0, Math.floor((t + 0.5) * sr));
      out.push({ name: `legato/synth${b}/${c}/${cond}`, src: 'synth' + b, cond, sr, x: applyCond(Float32Array.from(x), sr, cond, r), notes: ref, dontCare, symp: [] });
    }
  });
  return out;
}

// ---- chords
const SHAPES = { // low E .. high E, -1 = not played
  C: [-1, 3, 2, 0, 1, 0], G: [3, 2, 0, 0, 0, 3], D: [-1, -1, 0, 2, 3, 2], A: [-1, 0, 2, 2, 2, 0], E: [0, 2, 2, 1, 0, 0],
  Am: [-1, 0, 2, 2, 1, 0], Em: [0, 2, 2, 0, 0, 0], Dm: [-1, -1, 0, 2, 3, 1], F: [1, 3, 3, 2, 1, 1], Bm: [-1, 2, 4, 4, 3, 2],
  G7: [3, 2, 0, 0, 0, 1], C7: [-1, 3, 2, 3, 1, 0], D7: [-1, -1, 0, 2, 1, 2], A7: [-1, 0, 2, 0, 2, 0], E7: [0, 2, 0, 1, 0, 0],
  B7: [-1, 2, 1, 2, 0, 2], Am7: [-1, 0, 2, 0, 1, 0], Em7: [0, 2, 2, 0, 3, 0], Cmaj7: [-1, 3, 2, 0, 0, 0], Fmaj7: [-1, -1, 3, 2, 1, 0],
  Dsus4: [-1, -1, 0, 2, 3, 3], Asus2: [-1, 0, 2, 2, 0, 0], Dsus2: [-1, -1, 0, 2, 3, 0], Asus4: [-1, 0, 2, 2, 3, 0], Cadd9: [-1, 3, 2, 0, 3, 0],
  'F#m': [2, 4, 4, 2, 2, 2], Bb: [-1, 1, 3, 3, 3, 1], Cm: [-1, 3, 5, 5, 4, 3], Gm: [3, 5, 5, 3, 3, 3], 'G5': [3, 5, 5, -1, -1, -1], 'E5': [0, 2, 2, -1, -1, -1],
  'Cbarre': [-1, 3, 5, 5, 5, 3], 'Abarre': [5, 7, 7, 6, 5, 5], 'Dm7': [-1, -1, 0, 2, 1, 1], 'Bm7': [-1, 2, 0, 2, 0, 2], 'G/B': [-1, 2, 0, 0, 0, 3]
};
// near-miss groups: 'core' = the pairs every lesson relies on (G/Em, Am/C, D/Dm, A/Am, E/Em, both ways),
// 'inversion' = same chord without its bass note (G/B for G: not a mistake a teacher would flag), 'other'
const CORE = ['G|Em', 'Am|C', 'D|Dm', 'A|Am', 'E|Em'];
function nearGroup(a, b) { return CORE.includes(a + '|' + b) || CORE.includes(b + '|' + a) ? 'core' : b === 'G/B' ? 'inversion' : 'other'; }
function chordMidis(name) { return SHAPES[name].map((f, s) => f < 0 ? null : STD[s] + f); }
// near misses: [expected, played]
const NEAR = [['G', 'Em'], ['Em', 'G'], ['C', 'Am'], ['Am', 'C'], ['D', 'Dm'], ['Dm', 'D'], ['A', 'Am'], ['Am', 'A'], ['E', 'Em'], ['Em', 'E'],
  ['G', 'G7'], ['C', 'C7'], ['D', 'D7'], ['Am', 'Am7'], ['Em', 'Em7'], ['C', 'Cmaj7'], ['D', 'Dsus4'], ['A', 'Asus2'], ['Dm', 'Dm7'],
  ['G7', 'G'], ['Am7', 'Am'], ['Asus4', 'A'], ['Bm', 'Bm7'], ['F', 'Fmaj7'], ['E7', 'E'], ['A7', 'A'], ['Cadd9', 'C'], ['Dsus2', 'D'], ['G', 'G/B'], ['E', 'E5']];
const CORRECT = ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'F', 'Bm', 'G7', 'C7', 'D7', 'A7', 'E7', 'B7', 'Am7', 'Em7', 'Cmaj7', 'Fmaj7', 'Dsus4', 'Asus2', 'Dsus2', 'Asus4', 'Cadd9', 'F#m', 'Bb', 'Cm', 'Gm', 'G5', 'Cbarre', 'Abarre', 'Dm7', 'Bm7'];

// render one strum of the given string midis (null = not played). dir 'D' low->high, 'U' high->low.
function renderStrum(x, sr, src, mids, t0, r, o) {
  o = o || {};
  const order = mids.map((m, s) => ({ m, s })).filter(q => q.m != null);
  if (o.dir === 'U') order.reverse();
  const spread = o.spread == null ? r.range(0.005, 0.025) : o.spread; // per string
  const vel = o.vel == null ? 1 : o.vel, ring = o.ring || 1.6;
  const placed = [];
  order.forEach((q, k) => {
    const nx = note(src, q.m, sr, r, { dur: ring + 0.1, vel: vel * r.range(0.7, 1) });
    if (!nx) return;
    const y = Float32Array.from(nx); L.fadeOut(y, Math.floor(ring * sr), Math.floor(0.03 * sr));
    const g = vel * Math.pow(10, r.range(-3, 3) / 20) * (o.gains && o.gains[q.s] != null ? o.gains[q.s] : 1);
    const t = t0 + k * spread * r.range(0.6, 1.4);
    L.mixInto(x, y, Math.floor(t * sr), g); placed.push({ s: q.s, m: q.m, t });
  });
  return placed;
}
// chord trials: each trial = one strum in its own track (with a little ringing context before)
function chordTrials(split, cond, kind, only) { // only(expName, playedName) -> bool: optional subset (same seeds)
  const out = [], base = SPLITS[split].seed + 130000 + (kind === 'near' ? 7 : kind === 'weak' ? 13 : kind === 'mute' ? 19 : 0);
  const srcs = sources(split);
  const list = kind === 'near' ? NEAR : CORRECT.map(c => [c, c]);
  list.forEach((pair, ci) => {
    if (only && !only(pair[0], pair[1])) return;
    srcs.forEach((src, si) => {
      const r = L.rng(base + 101 * ci + 7 * si + 1000 * CONDS.indexOf(cond)), sr = srFor(cond, r);
      const exp = chordMidis(pair[0]), played = chordMidis(pair[1]).slice();
      if (!played.every(m => m == null || hasNote(src, m))) return;
      const gains = [1, 1, 1, 1, 1, 1];
      let muted = -1;
      if (kind === 'weak') { // one inner string slightly weak (-6..-10 dB)
        const inner = played.map((m, s) => m != null ? s : -1).filter(s => s >= 0).slice(1, -1);
        gains[r.pick(inner)] = Math.pow(10, -r.range(6, 10) / 20);
      }
      if (kind === 'mute') { // one string completely dead (not sounding)
        const pl = played.map((m, s) => m != null ? s : -1).filter(s => s >= 0);
        muted = r.pick(pl); played[muted] = null;
      }
      const x = new Float32Array(Math.floor(1.6 * sr));
      const dir = r() < 0.8 ? 'D' : 'U';
      const placed = renderStrum(x, sr, src, played, 0.5, r, { dir, gains, vel: r.range(0.5, 1) });
      out.push({ name: `chord-${kind}/${pair[0]}<-${pair[1]}/${src.name}/${cond}`, src: src.name, cond, sr, x: applyCond(x, sr, cond, r), t: 0.5,
        expected: exp, played, expName: pair[0], playedName: pair[1], muted, placed, dir });
    });
  });
  return out;
}

// ---- strumming patterns (onset ground truth = first string of each strum)
function strums(split, cond, count) {
  const out = [], base = SPLITS[split].seed + 170000;
  const pats = ['D-DU-UDU', 'D-D-D-D-', 'DUDUDUDU', 'D--UD-DU', 'D-DUD-DU', 'DDDD'];
  sources(split).forEach((src, si) => {
    for (let c = 0; c < (count || 2); c++) {
      const r = L.rng(base + 37 * si + 11 * c + 1000 * CONDS.indexOf(cond)), sr = srFor(cond, r);
      const bpm = r.range(60, 120), pat = r.pick(pats), chords = [r.pick(CORRECT.slice(0, 9)), r.pick(CORRECT.slice(0, 9))];
      const step = 60 / bpm / (pat.length === 4 ? 1 : 2), ref = [];
      const bars = 4, dur = 0.6 + bars * pat.length * step + 1.5, x = new Float32Array(Math.floor(dur * sr));
      let t = 0.6;
      for (let b = 0; b < bars; b++) {
        const mids = chordMidis(chords[b >> 1 & 1]);
        for (let k = 0; k < pat.length; k++, t += step) {
          const ch = pat[k]; if (ch === '-') continue;
          const tj = t + r.gauss() * 0.01;
          let use = mids;
          if (ch === 'U') { // up-strum: top 3-4 strings, softer
            const n = r.int(3, 4); use = mids.map((m, s) => s >= 6 - n ? m : null);
          }
          const vel = ch === 'U' ? r.range(0.25, 0.55) : r.range(0.6, 1);
          const pl = renderStrum(x, sr, src, use, tj, r, { dir: ch, vel, spread: ch === 'U' ? r.range(0.004, 0.012) : r.range(0.006, 0.02), ring: step * r.range(1.5, 3) });
          if (pl.length) ref.push({ t: Math.min.apply(null, pl.map(p => p.t)), dir: ch });
        }
      }
      out.push({ name: `strum/${src.name}/${c}/${cond}`, src: src.name, cond, sr, x: applyCond(x, sr, cond, r), onsets: ref, bpm, pat });
    }
  });
  return out;
}

// ---- negatives: non-guitar sounds (for chord false accepts, ghost notes, onset false alarms)
function negatives(split) {
  const out = [], base = SPLITS[split].seed + 210000, r0 = L.rng(base);
  for (let k = 0; k < 6; k++) {
    const r = L.rng(base + k * 3), sr = k % 2 ? 44100 : 48000, dur = 6;
    const add = (name, x, lvlDb) => { const y = L.scale(x, Math.pow(10, lvlDb / 20) / (L.peakAbs(x) || 1)); const nf = L.pinkNoise(y.length, r), g = Math.pow(10, -75 / 20) / L.rms(nf); for (let i = 0; i < y.length; i++) y[i] += nf[i] * g; out.push({ name: `neg/${name}/${k}`, sr, x: y }); };
    add('silence', new Float32Array(dur * sr), -200);
    add('white', L.whiteNoise(dur * sr, r), r.range(-40, -10));
    add('pink', L.pinkNoise(dur * sr, r), r.range(-40, -10));
    add('speech', S.speech(sr, dur, base + k), r.range(-30, -6));
    add('speech-low', S.speech(sr, dur, base + 50 + k, { f0: r.range(85, 120) }), r.range(-30, -6));
    add('clicks', S.clicks(sr, dur, r.range(60, 160), base + k, k % 2 ? 'wood' : 'beep'), r.range(-30, -6));
    add('knocks', S.knocks(sr, dur, base + k), r.range(-30, -6));
  }
  void r0;
  return out;
}

module.exports = { setSourceFilter, nearGroup, SPLITS, CONDS, STD, SHAPES, NEAR, CORRECT, chordMidis, sources, note, hasNote, applyCond, resample, renderStrum,
  singleNotes, melodies, legato, chordTrials, strums, negatives, available };
