/* Song library validation: node test/songs/validate.js
 * Structural checks (fail = exit 1) + harmony-fit report + comparison against independent reference melodies. */
const assert = require('assert');
const path = require('path');
const PA = require('../load')(['theory.js', 'guitar.js', 'songs.js']);
const REF = require('./reference');
const G = PA.guitar, T = PA.theory;
let chordlib = null;
try { require('../load')(['chordlib.js']); chordlib = PA.chordlib || null; } catch (e) { chordlib = null; }

const REQUIRED = ['ode-to-joy', 'mary-lamb', 'twinkle', 'when-the-saints', 'jingle-bells', 'amazing-grace', 'house-rising-sun',
  'greensleeves', 'scarborough-fair', 'oh-susanna', 'red-river-valley', 'swing-low', 'auld-lang-syne', 'shenandoah', 'danny-boy',
  'will-the-circle', 'wildwood-flower', 'spanish-romance', 'bourree-em', 'minuet-g', 'lagrima', 'carcassi-study', 'blues-in-a',
  'minor-blues-shuffle'];
const STYLES = ['folk', 'classical', 'blues', 'rock', 'pop', 'children', 'holiday', 'spiritual', 'latin', 'country', 'jazz'];
const KINDS = ['melody', 'chords', 'fingerstyle', 'riff', 'lead'];
const EPS = 1e-6;
const errors = [], warnings = [];
function err(id, msg) { errors.push(id + ': ' + msg); }
function warn(id, msg) { warnings.push(id + ': ' + msg); }
const near = (a, b) => Math.abs(a - b) < 1e-4;

/* parse reference strings 'E4/1 r/0.5 C3+E3/2' -> [{t,d,midis:[]|null}] */
function parseRef(str) {
  let t = 0; const out = [];
  str.trim().split(/\s+/).forEach(tok => {
    const [p, ds] = tok.split('/'); const d = G.parseDur(ds, tok);
    out.push({ t, d, midis: p === 'r' ? null : p.split('+').map(n => { const m = T.parsePitch(n); if (m === null) throw new Error('bad ref note ' + tok); return m; }) });
    t += d;
  });
  out.total = t; return out;
}
function strongBeats(ts) {
  const bar = ts[0] * 4 / ts[1];
  if (ts[0] === 6 && ts[1] === 8) return [0, 1.5];
  if (ts[0] === 4 || (ts[0] === 2 && ts[1] === 2)) return [0, 2];
  if (ts[0] === 12 && ts[1] === 8) return [0, 3];
  return [0].filter(x => x < bar);
}
function groupOnsets(notes) {
  const g = new Map();
  notes.forEach(n => { const k = Math.round(n.t * 1e4) / 1e4; if (!g.has(k)) g.set(k, []); g.get(k).push(n); });
  return g;
}

const ids = new Set();
const report = [];
PA.songs.forEach((s, idx) => {
  const id = s.id || ('#' + idx);
  // ---- fields ----
  ['id', 'title', 'composer', 'level', 'style', 'kind', 'bpm', 'timeSig', 'key', 'tuning', 'about', 'skills'].forEach(f => {
    if (s[f] === undefined || s[f] === null || s[f] === '') err(id, 'missing field ' + f);
  });
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id || '')) err(id, 'id not kebab-case');
  if (ids.has(s.id)) err(id, 'duplicate id'); ids.add(s.id);
  if (!(s.level >= 1 && s.level <= 10 && Number.isInteger(s.level))) err(id, 'level out of range');
  if (STYLES.indexOf(s.style) < 0) err(id, 'bad style ' + s.style);
  if (KINDS.indexOf(s.kind) < 0) err(id, 'bad kind ' + s.kind);
  if (!Array.isArray(s.skills) || !s.skills.length) err(id, 'skills must be a non-empty array');
  if (!Number.isInteger(s.capo || 0) || (s.capo || 0) < 0 || s.capo > 12) err(id, 'bad capo');
  if (!G.TUNINGS[s.tuning]) err(id, 'unknown tuning ' + s.tuning);
  if (!s.tab && !s.chords) err(id, 'needs tab or chords');
  if (s.kind !== 'chords' && !s.tab) err(id, 'kind ' + s.kind + ' needs a tab');
  if (s.kind === 'chords' && !s.strum) err(id, 'chords song needs a strum pattern');
  if (s.lyrics) warn(id, 'has lyrics: make sure they are public domain');
  if (/\b(by|arr\.?)\s/i.test(s.composer) && s.composer !== 'Keystone original') warn(id, 'check composer text');
  const ts = s.timeSig, barBeats = ts[0] * 4 / ts[1];

  // ---- tab ----
  let tab = null, total = null;
  if (s.tab) {
    try { tab = G.parseTab(s.tab, s.tuning, s.capo); } catch (e) { err(id, 'tab parse: ' + e.message); }
  }
  if (tab) {
    total = tab.totalBeats;
    if (!near(total / barBeats, Math.round(total / barBeats))) err(id, 'tab total ' + total + ' is not whole bars of ' + barBeats);
    tab.bars.forEach((b, i) => { if (!near(b / barBeats, Math.round(b / barBeats))) err(id, 'bar line #' + (i + 1) + ' at beat ' + b + ' is not on a bar boundary'); });
    const nb = Math.round(total / barBeats);
    if (tab.bars.length !== nb - 1) warn(id, 'tab has ' + tab.bars.length + ' bar lines for ' + nb + ' bars');
    const groups = groupOnsets(tab.notes);
    groups.forEach((ns, t) => {
      const fr = ns.filter(n => !n.dead && n.f > 0).map(n => n.f);
      ns.forEach(n => { if (!n.dead && (n.f < 0 || n.f > 22)) err(id, 'fret ' + n.f + ' out of 0-22 at beat ' + t); });
      if (fr.length > 1 && Math.max(...fr) - Math.min(...fr) > 5) err(id, 'impossible stretch at beat ' + t + ': frets ' + fr.join(','));
      const strs = ns.map(n => n.s); if (new Set(strs).size !== strs.length) err(id, 'two notes on one string at beat ' + t);
      // finger sanity: same finger on two different frets; finger order vs fret order
      const fing = ns.filter(n => n.finger && n.finger <= 4 && !n.dead && n.f > 0);
      for (let a = 0; a < fing.length; a++) for (let b = a + 1; b < fing.length; b++) {
        const x = fing[a], y = fing[b];
        if (x.finger === y.finger && x.f !== y.f) err(id, 'finger ' + x.finger + ' on two frets at beat ' + t);
        if (x.finger !== y.finger && x.f !== y.f && (x.finger - y.finger) * (x.f - y.f) < 0) warn(id, 'crossed fingers at beat ' + t + ' (' + x.s + ':' + x.f + '@' + x.finger + ', ' + y.s + ':' + y.f + '@' + y.finger + ')');
        if (x.finger !== y.finger && x.f !== y.f && Math.abs(x.f - y.f) > Math.abs(x.finger - y.finger) + 2) warn(id, 'wide stretch for fingers at beat ' + t);
      }
      if (fing.length && fr.length) {
        const nf = new Set(ns.filter(n => !n.dead && n.f > 0).map(n => n.f)).size;
        if (nf > 4) err(id, 'more than four fretted fret positions at beat ' + t);
      }
    });
    // techniques: legato/slide/release need a previous note on the same string
    const last = {};
    tab.notes.forEach(n => {
      const p = last[n.s];
      if (n.tech) {
        if (!p || n.t - (p.t + p.d) > 0.01) err(id, 'technique ' + n.tech + ' without a preceding note on string ' + n.s + ' at beat ' + n.t);
        else if (n.tech === 'h' && !(n.f > p.f)) err(id, 'hammer-on must go up (string ' + n.s + ' beat ' + n.t + ')');
        else if (n.tech === 'p' && !(n.f < p.f)) err(id, 'pull-off must go down (string ' + n.s + ' beat ' + n.t + ')');
        else if (n.tech === 's' && n.f === p.f) err(id, 'slide to the same fret (string ' + n.s + ' beat ' + n.t + ')');
      }
      if (n.release && (!p || !p.bend || p.f !== n.f)) err(id, 'release without a bend on string ' + n.s + ' at beat ' + n.t);
      last[n.s] = n;
    });
    if (tab.notes.some(n => n.midi !== null && (n.midi < 36 || n.midi > 90))) err(id, 'note out of guitar range');
  }

  // ---- chords ----
  let lane = null;
  if (s.chords) {
    try { lane = G.parseChordLane(s.chords); } catch (e) { err(id, 'chord lane: ' + e.message); }
  }
  if (lane) {
    const lb = G.laneBeats(lane);
    if (!near(lb / barBeats, Math.round(lb / barBeats))) err(id, 'chord total ' + lb + ' not whole bars');
    if (total !== null && !near(lb, total)) err(id, 'tab ' + total + ' and chord lane ' + lb + ' differ');
    if (total === null) total = lb;
    lane.forEach(c => {
      if (c.symbol && chordlib && chordlib.voicings) {
        try { const v = chordlib.voicings(c.symbol, { tuning: s.tuning }); if (!v || !v.length) warn(id, 'no chord-library voicing for ' + c.symbol); } catch (e) { warn(id, 'chordlib error for ' + c.symbol); }
      }
    });
    // chord changes off the beat grid are suspicious
    lane.forEach(c => { if (!near(c.t * 2, Math.round(c.t * 2))) warn(id, 'chord change off the half-beat grid at ' + c.t); });
  }
  if (s.strum) {
    const p = s.strum.replace(/\s+/g, '');
    if (!/^[DUx\-X]+$/.test(p)) err(id, 'bad strum chars');
    const slots8 = barBeats * 2;
    if (!(p.length === slots8 || p.length === slots8 * 2)) err(id, 'strum length ' + p.length + ' does not fit ' + ts.join('/'));
    // down strokes on the beat / up strokes off the beat (hand keeps moving)
    const per = barBeats / p.length;
    for (let i = 0; i < p.length; i++) {
      const ch = p[i].toUpperCase(); if (ch === '-') continue;
      const pos = i * per, unit = p.length === slots8 ? 0.5 : 0.25;
      const even = near((pos / unit) % 2, 0);
      if ((ch === 'D' || ch === 'X') && !even) warn(id, 'down strum on an off-beat slot ' + i);
      if (ch === 'U' && even) warn(id, 'up strum on a down-beat slot ' + i);
    }
    if (lane) try { G.strumEvents(lane, s.strum, ts); } catch (e) { err(id, 'strumEvents: ' + e.message); }
  }
  // ---- songToScore must work ----
  try { const sc = G.songToScore(s); if (!(sc.totalBeats > 0)) err(id, 'empty score'); } catch (e) { err(id, 'songToScore: ' + e.message); }

  // ---- reference melody ----
  const ref = REF[s.id];
  let refNotes = null, refResult = '';
  if (ref) {
    refNotes = parseRef(ref.notes);
    if (total !== null && !near(refNotes.total, total)) err(id, 'reference length ' + refNotes.total + ' != song ' + total);
    if (tab && ref.mode === 'exact') {
      const groups = [...groupOnsets(tab.notes).entries()].sort((a, b) => a[0] - b[0]);
      const sounding = refNotes.filter(r => r.midis);
      let bad = 0;
      if (groups.length !== sounding.length) { err(id, 'exact: tab has ' + groups.length + ' onsets, reference ' + sounding.length); bad++; }
      sounding.forEach((r, i) => {
        const g = groups[i]; if (!g) return;
        const midis = g[1].map(n => n.midi).sort((a, b) => a - b), want = r.midis.slice().sort((a, b) => a - b);
        const d = g[1][0].d;
        if (!near(g[0], r.t) || JSON.stringify(midis) !== JSON.stringify(want) || !near(d, r.d)) {
          if (bad < 5) err(id, 'exact mismatch at beat ' + r.t + ': tab ' + midis.map(m => T.midiToName(m)).join('+') + '@' + g[0] + '/' + d + ' vs ref ' + want.map(m => T.midiToName(m)).join('+') + '/' + r.d);
          bad++;
        }
      });
      refResult = bad ? 'MISMATCH' : 'exact OK';
    } else if (tab && ref.mode === 'contains') {
      const groups = groupOnsets(tab.notes);
      const check = (list, label) => {
        let bad = 0;
        list.filter(r => r.midis).forEach(r => {
          const g = groups.get(Math.round(r.t * 1e4) / 1e4);
          const ok = g && r.midis.every(m => g.some(n => n.midi === m));
          if (!ok) { if (bad < 5) err(id, label + ' note ' + r.midis.map(m => T.midiToName(m)).join('+') + ' at beat ' + r.t + ' not struck in tab' + (g ? ' (tab has ' + g.map(n => T.midiToName(n.midi)).join('+') + ')' : '')); bad++; }
        });
        // reference melody must be the TOP voice at its onsets (melody stays on top)
        if (label === 'melody') list.filter(r => r.midis).forEach(r => {
          const g = groups.get(Math.round(r.t * 1e4) / 1e4);
          if (g && Math.max(...g.map(n => n.midi)) > Math.max(...r.midis) && !s.allowAboveMelody) warn(id, 'note above the melody at beat ' + r.t);
        });
        return bad;
      };
      let bad = check(refNotes, 'melody');
      if (ref.bass) { const b = parseRef(ref.bass); if (!near(b.total, total)) err(id, 'bass reference length ' + b.total); bad += check(b, 'bass'); }
      refResult = bad ? 'MISMATCH' : 'contains OK' + (ref.bass ? ' (+bass)' : '');
    } else refResult = 'harmony ref';
  } else refResult = s.composer === 'Keystone original' ? 'original' : 'NO REFERENCE';
  if (!ref && s.composer !== 'Keystone original') warn(id, 'no independent reference melody');

  // ---- harmony fit ----
  let fit = null;
  if (lane && (refNotes || tab)) {
    let mel;
    if (refNotes) mel = refNotes.filter(r => r.midis).map(r => ({ t: r.t, d: r.d, midi: Math.max(...r.midis) }));
    else {
      const g = [...groupOnsets(tab.notes).entries()].sort((a, b) => a[0] - b[0]);
      mel = g.map(([t, ns]) => { const top = ns.filter(n => n.midi !== null).sort((a, b) => b.midi - a.midi)[0]; return top ? { t, d: ns[0].d, midi: top.midi } : null; }).filter(Boolean);
      // extend each note to the next onset (it keeps ringing)
      mel.forEach((m, i) => { if (mel[i + 1]) m.d = Math.max(m.d, mel[i + 1].t - m.t); });
    }
    const sb = strongBeats(ts); let hit = 0, n = 0; const misses = [];
    for (let bar = 0; bar * barBeats < total - EPS; bar++) sb.forEach(o => {
      const t = bar * barBeats + o;
      const m = mel.find(x => x.t <= t + EPS && t < x.t + x.d - EPS); if (!m) return;
      const c = lane.find(x => x.t <= t + EPS && t < x.t + x.d - EPS); if (!c || !c.symbol) return;
      const pcs = T.chordPcs(c.symbol); n++;
      if (pcs.indexOf(((m.midi % 12) + 12) % 12) >= 0) hit++; else misses.push('b' + (bar + 1) + '+' + o + ':' + T.midiToName(m.midi).replace(/\d/, '') + '/' + c.symbol);
    });
    fit = n ? Math.round(100 * hit / n) : null;
    if (fit !== null && fit < 70) warn(id, 'harmony fit ' + fit + '% — misses: ' + misses.join(' '));
    s._misses = misses;
  }
  report.push({ id: s.id, level: s.level, kind: s.kind, bars: total !== null ? Math.round(total / barBeats) : '?', fit, ref: refResult, title: s.title });
});
REQUIRED.forEach(r => { if (!ids.has(r)) err(r, 'required song id missing'); });

// ---- report ----
console.log('id'.padEnd(24) + 'lvl kind        bars  fit   reference');
report.sort((a, b) => a.level - b.level).forEach(r => console.log(
  r.id.padEnd(24) + String(r.level).padEnd(4) + r.kind.padEnd(12) + String(r.bars).padEnd(6) + (r.fit === null ? '  -  ' : (r.fit + '%').padEnd(6)) + r.ref));
if (process.argv.includes('-v')) PA.songs.forEach(s => { if (s._misses && s._misses.length) console.log('  misses ' + s.id + ': ' + s._misses.join(' ')); });
console.log('\n' + PA.songs.length + ' songs, levels ' + [...new Set(PA.songs.map(s => s.level))].sort((a, b) => a - b).join(','));
if (warnings.length) { console.log('\nWARNINGS (' + warnings.length + '):'); warnings.forEach(w => console.log('  ' + w)); }
if (errors.length) { console.log('\nERRORS (' + errors.length + '):'); errors.forEach(e => console.log('  ' + e)); process.exit(1); }
console.log('\nvalidate.js OK');
