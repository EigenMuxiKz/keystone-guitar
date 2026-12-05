/* Validate src/curriculum.js: structure, step fields, tabs, chord lanes, strum patterns, chord voicings, theory.
   Run: node test/curriculum/validate.js   (exit code 1 on any error) */
'use strict';
const PA = require('../load')(['theory.js', 'guitar.js', 'curriculum.js']);
const T = PA.theory, G = PA.guitar, C = PA.curriculum;

const SONG_IDS = ['ode-to-joy', 'mary-lamb', 'twinkle', 'when-the-saints', 'jingle-bells', 'amazing-grace', 'house-rising-sun',
  'greensleeves', 'scarborough-fair', 'oh-susanna', 'red-river-valley', 'swing-low', 'auld-lang-syne', 'shenandoah', 'danny-boy',
  'will-the-circle', 'wildwood-flower', 'spanish-romance', 'bourree-em', 'minuet-g', 'lagrima', 'carcassi-study', 'blues-in-a',
  'minor-blues-shuffle'];
const STEP_TYPES = ['read', 'listen', 'play', 'chord', 'changes', 'strum', 'rhythm', 'find', 'fretNote', 'scale', 'tune', 'quiz', 'ear', 'improv', 'song'];
const HANDS_ON = ['play', 'chord', 'changes', 'strum', 'rhythm', 'find', 'fretNote', 'scale', 'tune', 'improv', 'song'];
const INTERVAL_IDS = ['m2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'];
const QUALITY_IDS = ['major', 'minor', 'dim', 'aug', 'sus2', 'sus4', '7', 'maj7', 'm7'];
const STD = G.STANDARD; // low E first
const TEXT_TAGS = ['b', 'i', 'br', 'kbd'];
const HTML_TAGS = ['p', 'b', 'i', 'ul', 'ol', 'li', 'kbd', 'br', 'h4'];
const NUMERAL_RE = /^(b|#)?(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(°|ø|7|maj7|m7|dim)?$/;

const errors = [], warnings = [];
function err(where, msg) { errors.push(where + ': ' + msg); }
function warn(where, msg) { warnings.push(where + ': ' + msg); }
const near = (a, b) => Math.abs(a - b) < 1e-6;
const isInt = x => typeof x === 'number' && Math.floor(x) === x;

function checkTags(where, html, allowed) {
  if (typeof html !== 'string') return;
  const re = /<\/?([a-zA-Z0-9]+)[^>]*>/g; let m;
  while ((m = re.exec(html))) if (allowed.indexOf(m[1].toLowerCase()) < 0) err(where, 'tag <' + m[1] + '> not allowed');
  // balanced tags (except br)
  const stack = []; const re2 = /<(\/?)([a-zA-Z0-9]+)[^>]*>/g;
  while ((m = re2.exec(html))) {
    const tag = m[2].toLowerCase(); if (tag === 'br') continue;
    if (!m[1]) stack.push(tag);
    else if (stack.pop() !== tag) { err(where, 'unbalanced </' + tag + '>'); return; }
  }
  if (stack.length) err(where, 'unclosed <' + stack.join(',') + '>');
  if (/<[^>]*$/.test(html.replace(/<[^>]*>/g, ''))) err(where, 'stray <');
}

function barBeats(ts) { ts = ts || [4, 4]; return ts[0] * 4 / ts[1]; }

/* ---- voicing check ---- */
function parseVoicing(v) {
  if (typeof v !== 'string') return null;
  const parts = v.indexOf('-') >= 0 ? v.split('-') : v.split('');
  if (parts.length !== 6) return null;
  const fr = parts.map(p => (p === 'x' || p === 'X') ? -1 : (/^\d{1,2}$/.test(p) ? +p : NaN));
  if (fr.some(f => isNaN(f) || f > 24)) return null;
  if (v.indexOf('-') < 0 && fr.some(f => f >= 10)) return null;
  if (v.indexOf('-') >= 0 && !fr.some(f => f >= 10)) return null; // '-' format only when a fret >= 10
  return fr;
}
function voicingMidis(fr) { return fr.map((f, i) => f < 0 ? null : STD[i] + f).filter(m => m !== null); }
function checkVoicing(where, sym, v) {
  const c = T.parseChord(sym);
  if (!c) { err(where, 'chord "' + sym + '" does not parse'); return; }
  const fr = parseVoicing(v);
  if (!fr) { err(where, 'bad voicing "' + v + '" for ' + sym); return; }
  const midis = voicingMidis(fr);
  if (midis.length < 2) { err(where, 'voicing ' + v + ' has fewer than 2 notes'); return; }
  const played = new Set(midis.map(m => m % 12));
  const ivs = c.intervals;
  const need = new Set(), optional = new Set();
  ivs.forEach(iv => {
    const pc = (c.rootPc + iv) % 12;
    let opt = false;
    if (iv === 7 && ivs.length >= 4) opt = true;                    // the 5th may be left out of 4+ note chords
    if ((iv === 14 || iv === 17) && ivs.some(x => x > 17)) opt = true; // 9 (and 11) may be left out of 13th chords
    (opt ? optional : need).add(pc);
  });
  if (c.bassPc !== null) need.add(c.bassPc);
  optional.forEach(pc => { if (need.has(pc)) optional.delete(pc); });
  const missing = [...need].filter(pc => !played.has(pc));
  const extra = [...played].filter(pc => !need.has(pc) && !optional.has(pc));
  if (missing.length) err(where, sym + ' voicing ' + v + ' is missing ' + missing.map(p => T.pcName(p)).join(','));
  if (extra.length) err(where, sym + ' voicing ' + v + ' has wrong notes ' + extra.map(p => T.pcName(p)).join(','));
  const lowPc = Math.min(...midis) % 12, want = c.bassPc !== null ? c.bassPc : c.rootPc;
  if (lowPc !== want) err(where, sym + ' voicing ' + v + ': lowest note is ' + T.pcName(lowPc) + ', expected ' + T.pcName(want));
  // playability: span of fretted notes
  const fretted = fr.filter(f => f > 0);
  if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > 4) warn(where, sym + ' voicing ' + v + ' spans more than 5 frets');
}

/* ---- tab check ---- */
function checkTab(where, tab, ts, opts) {
  opts = opts || {};
  let p;
  try { p = G.parseTab(tab); } catch (e) { err(where, 'tab: ' + e.message); return null; }
  if (!p.notes.length && !opts.allowEmpty) err(where, 'tab has no notes');
  const bb = barBeats(ts);
  if (!opts.anyLength) {
    if (!near(p.totalBeats / bb, Math.round(p.totalBeats / bb))) err(where, 'tab length ' + p.totalBeats + ' beats is not whole bars of ' + bb);
    p.bars.forEach(b => { if (!near(b / bb, Math.round(b / bb))) err(where, 'bar line at beat ' + b + ' is not on a bar boundary'); });
    const nb = Math.round(p.totalBeats / bb);
    if (nb > 1 && p.bars.length !== nb - 1) err(where, 'tab of ' + nb + ' bars needs ' + (nb - 1) + ' bar lines, has ' + p.bars.length);
  }
  // notes must not cross bar lines
  p.notes.forEach(n => {
    const startBar = Math.floor(n.t / bb + 1e-9), endBar = Math.floor((n.t + n.d) / bb - 1e-9);
    if (!opts.anyLength && startBar !== endBar) err(where, 'note ' + n.s + ':' + n.f + ' at beat ' + n.t + ' crosses a bar line');
    if (n.f !== 'x' && n.f > 20) warn(where, 'fret ' + n.f + ' is very high');
  });
  // techniques need a previous note on the same string
  const lastOn = {};
  const byTime = p.notes.slice().sort((a, b) => a.t - b.t);
  byTime.forEach(n => {
    const prev = lastOn[n.s];
    if (n.tech) {
      if (!prev || prev.dead) err(where, 'technique "' + n.tech + '" on ' + n.s + ':' + n.f + ' has no previous note on string ' + n.s);
      else if (n.tech === 'h' && !(n.f > prev.f)) err(where, 'hammer-on ' + prev.f + '->' + n.f + ' on string ' + n.s + ' must go up');
      else if (n.tech === 'p' && !(n.f < prev.f)) err(where, 'pull-off ' + prev.f + '->' + n.f + ' on string ' + n.s + ' must go down');
      else if (n.tech === 's' && n.f === prev.f) err(where, 'slide on string ' + n.s + ' needs a different fret');
      if (prev && !n.dead && prev.t + prev.d < n.t - 1e-6) err(where, 'legato into ' + n.s + ':' + n.f + ' after a rest');
    }
    if (n.release && (!prev || prev.f !== n.f || !prev.bend)) err(where, 'release on ' + n.s + ':' + n.f + ' must follow a bend at the same fret');
    lastOn[n.s] = n;
  });
  return p;
}
function checkLane(where, lane, ts) {
  let l;
  try { l = G.parseChordLane(lane); } catch (e) { err(where, 'chord lane: ' + e.message); return null; }
  const tot = G.laneBeats(l), bb = barBeats(ts);
  if (!near(tot / bb, Math.round(tot / bb))) err(where, 'chord lane ' + tot + ' beats is not whole bars');
  return l;
}
function checkPattern(where, pattern, ts) {
  if (typeof pattern !== 'string' || !/^[DUx-]+$/.test(pattern)) { err(where, 'bad strum pattern ' + pattern); return; }
  const beats = barBeats(ts);
  if (pattern.length !== beats * 2 && pattern.length !== beats * 4) err(where, 'strum pattern "' + pattern + '" (' + pattern.length + ' slots) does not fit ' + (ts || [4, 4]).join('/'));
  if (!/[DUx]/.test(pattern.charAt(0))) warn(where, 'pattern does not start on beat 1');
}
function checkBpm(where, bpm, lo, hi) { if (!(typeof bpm === 'number' && bpm >= (lo || 40) && bpm <= (hi || 180))) err(where, 'bad bpm ' + bpm); }
function checkTs(where, ts) { if (ts !== undefined && !(Array.isArray(ts) && ts.length === 2 && [2, 3, 4, 6, 12].indexOf(ts[0]) >= 0 && [4, 8].indexOf(ts[1]) >= 0)) err(where, 'bad timeSig'); }
function needStr(where, s, k) { if (typeof s[k] !== 'string' || !s[k].trim()) err(where, 'missing ' + k); }
function needNum(where, s, k, lo, hi) { if (!(typeof s[k] === 'number' && s[k] >= lo && s[k] <= hi)) err(where, 'bad ' + k + ' = ' + s[k]); }
function checkChordSym(where, sym) { if (!T.parseChord(sym)) err(where, 'chord "' + sym + '" does not parse'); }
function checkFrets(where, fr) { if (!(Array.isArray(fr) && fr.length === 2 && isInt(fr[0]) && isInt(fr[1]) && fr[0] >= 0 && fr[1] <= 24 && fr[0] <= fr[1])) { err(where, 'bad frets ' + JSON.stringify(fr)); return false; } return true; }
function checkStrings(where, st) { if (!(Array.isArray(st) && st.length && st.every(s => isInt(s) && s >= 1 && s <= 6) && new Set(st).size === st.length)) { err(where, 'bad strings ' + JSON.stringify(st)); return false; } return true; }

const stats = { perLevel: {}, types: {}, minutes: 0, perLevelMin: {}, songs: [] };
if (!C || !Array.isArray(C.levels) || !Array.isArray(C.lessons)) { console.error('PA.curriculum missing'); process.exit(1); }

/* levels */
if (C.levels.length !== 10) err('levels', 'need 10 levels, have ' + C.levels.length);
C.levels.forEach((L, i) => {
  const w = 'level ' + (i + 1);
  if (L.level !== i + 1) err(w, 'level number ' + L.level);
  needStr(w, L, 'name'); needStr(w, L, 'tagline');
  if (!/^#[0-9a-fA-F]{6}$/.test(L.color || '')) err(w, 'bad color');
  if (!Array.isArray(L.skills) || L.skills.length < 3) err(w, 'needs skills');
});

/* lessons */
const ids = new Set(); let lastLevel = 1;
C.lessons.forEach((les, li) => {
  const w = les.id || ('lesson#' + li);
  if (!/^l\d{1,2}-\d{2}$/.test(les.id || '')) err(w, 'bad id');
  if (ids.has(les.id)) err(w, 'duplicate id'); ids.add(les.id);
  if (!(isInt(les.level) && les.level >= 1 && les.level <= 10)) err(w, 'bad level');
  if (les.level < lastLevel) err(w, 'lessons out of level order'); lastLevel = les.level;
  if (les.id && +les.id.slice(1, les.id.indexOf('-')) !== les.level) err(w, 'id does not match level');
  needStr(w, les, 'title'); needStr(w, les, 'summary');
  needNum(w, les, 'minutes', 2, 30); needNum(w, les, 'xp', 1, 500);
  if (!Array.isArray(les.steps) || les.steps.length < 4 || les.steps.length > 10) err(w, 'needs 4-10 steps, has ' + (les.steps || []).length);
  stats.perLevel[les.level] = (stats.perLevel[les.level] || 0) + 1;
  stats.perLevelMin[les.level] = (stats.perLevelMin[les.level] || 0) + (les.minutes || 0);
  stats.minutes += les.minutes || 0;
  const steps = les.steps || [];
  if (steps.length && HANDS_ON.indexOf(steps[steps.length - 1].type) < 0) err(w, 'last step must be hands-on, is ' + steps[steps.length - 1].type);
  if (!steps.some(s => HANDS_ON.indexOf(s.type) >= 0 && s.type !== 'tune')) err(w, 'no hands-on practice');
  steps.forEach((s, si) => checkStep(w + ' step ' + (si + 1) + ' (' + s.type + (s.title ? ' "' + s.title + '"' : '') + ')', s));
});
for (let l = 1; l <= 10; l++) if (!stats.perLevel[l]) err('level ' + l, 'has no lessons');

function checkStep(w, s) {
  stats.types[s.type] = (stats.types[s.type] || 0) + 1;
  if (STEP_TYPES.indexOf(s.type) < 0) { err(w, 'unknown type'); return; }
  if (s.text !== undefined) { if (typeof s.text !== 'string') err(w, 'text must be a string'); checkTags(w, s.text, TEXT_TAGS); }
  if (s.title !== undefined && typeof s.title !== 'string') err(w, 'title must be a string');
  checkTs(w, s.timeSig);
  const ts = s.timeSig || [4, 4];
  switch (s.type) {
    case 'read':
      needStr(w, s, 'html'); checkTags(w, s.html, HTML_TAGS);
      if (s.voicing !== undefined && s.chord === undefined) err(w, 'voicing needs a chord symbol');
      if (s.chord !== undefined) { if (s.voicing !== undefined) checkVoicing(w, s.chord, s.voicing); else checkChordSym(w, s.chord); }
      if (s.fretboard) {
        const fb = s.fretboard, from = fb.from || 0, to = fb.to === undefined ? 12 : fb.to;
        if (!Array.isArray(fb.marks) || !fb.marks.length) err(w, 'fretboard needs marks');
        (fb.marks || []).forEach(m => { if (!(isInt(m.s) && m.s >= 1 && m.s <= 6 && isInt(m.f) && m.f >= from && m.f <= to)) err(w, 'bad fretboard mark ' + JSON.stringify(m)); });
        if (!(from >= 0 && to <= 24 && from < to)) err(w, 'bad fretboard range');
      }
      if (s.tab !== undefined) checkTab(w, s.tab, ts);
      break;
    case 'listen':
      if (!s.tab && !s.chords) err(w, 'listen needs tab or chords');
      if (s.tab) checkTab(w, s.tab, ts);
      if (s.chords) { checkLane(w, s.chords, ts); if (!s.tab && !s.strum) err(w, 'chords-only listen needs a strum'); }
      if (s.strum) checkPattern(w, s.strum, ts);
      checkBpm(w, s.bpm);
      break;
    case 'play':
      needStr(w, s, 'tab'); if (s.tab) checkTab(w, s.tab, ts); checkBpm(w, s.bpm, 40, 160);
      break;
    case 'chord':
      needStr(w, s, 'chord');
      if (s.voicing !== undefined) checkVoicing(w, s.chord, s.voicing); else checkChordSym(w, s.chord);
      break;
    case 'changes':
      if (!Array.isArray(s.sequence) || s.sequence.length < 2) err(w, 'sequence needs 2+ chords');
      (s.sequence || []).forEach(c => checkChordSym(w, c));
      if (s.voicings) Object.keys(s.voicings).forEach(k => { if ((s.sequence || []).indexOf(k) < 0) err(w, 'voicing for ' + k + ' not in sequence'); checkVoicing(w, k, s.voicings[k]); });
      needNum(w, s, 'beatsEach', 1, 8); checkBpm(w, s.bpm, 30, 160); needNum(w, s, 'rounds', 1, 16);
      break;
    case 'strum':
      checkPattern(w, s.pattern, ts);
      if (!s.chords && !s.chord) err(w, 'strum needs chords or chord');
      if (s.chords) { const l = checkLane(w, s.chords, ts); if (l && s.bars) { const lb = G.laneBeats(l) / barBeats(ts); if (s.bars % lb !== 0) warn(w, 'bars ' + s.bars + ' is not a multiple of the lane (' + lb + ' bars)'); } }
      if (s.chord) checkChordSym(w, s.chord);
      checkBpm(w, s.bpm, 40, 160); needNum(w, s, 'bars', 1, 32); needNum(w, s, 'countIn', 1, 8);
      break;
    case 'rhythm': {
      if (typeof s.pattern !== 'string') { err(w, 'missing pattern'); break; }
      const vals = s.pattern.trim().split(/\s+/).map(Number);
      if (vals.some(v => !isFinite(v) || v === 0)) err(w, 'bad rhythm pattern');
      const sum = vals.reduce((a, v) => a + Math.abs(v), 0);
      if (!near(sum / barBeats(ts), Math.round(sum / barBeats(ts)))) err(w, 'rhythm pattern ' + sum + ' beats is not whole bars');
      if (vals[0] < 0) warn(w, 'rhythm starts with a rest');
      checkBpm(w, s.bpm, 40, 160); if (!s.timeSig) err(w, 'missing timeSig'); needNum(w, s, 'countIn', 1, 8);
      break;
    }
    case 'find':
      needNum(w, s, 'count', 1, 24);
      if (s.targets) {
        if (!Array.isArray(s.targets) || !s.targets.length) err(w, 'empty targets');
        (s.targets || []).forEach(t => { if (!(isInt(t.s) && t.s >= 1 && t.s <= 6 && isInt(t.f) && t.f >= 0 && t.f <= 22)) err(w, 'bad target ' + JSON.stringify(t)); });
        if (s.count > s.targets.length) err(w, 'count > targets');
      } else {
        const pc = T.pcOf(s.note || '');
        if (pc === null) { err(w, 'bad note ' + s.note); break; }
        if (!checkStrings(w, s.strings) || !checkFrets(w, s.frets)) break;
        const pos = G.positionsOf(pc, { strings: s.strings, from: s.frets[0], to: s.frets[1] });
        if (!pos.length) err(w, 'no ' + s.note + ' in that range');
        if (s.count > pos.length) err(w, 'count ' + s.count + ' > ' + pos.length + ' positions of ' + s.note);
      }
      break;
    case 'fretNote':
      checkStrings(w, s.strings); checkFrets(w, s.frets); needNum(w, s, 'count', 1, 40);
      if (['name', 'play'].indexOf(s.mode) < 0) err(w, 'bad mode');
      break;
    case 'scale': {
      const sc = T.parseScale(s.scale || '');
      if (!sc) { err(w, 'scale "' + s.scale + '" does not parse'); break; }
      const pcs = sc.intervals.map(i => (sc.rootPc + i) % 12);
      if (!s.frets && !s.tab) err(w, 'scale needs frets or tab');
      if (s.frets && checkFrets(w, s.frets)) {
        const run = G.scaleRun(s.scale, s.frets[0], s.frets[1]);
        if (run.length < 5) err(w, 'scale box too small (' + run.length + ' notes)');
        if (s.frets[1] - s.frets[0] > 5) warn(w, 'box wider than 6 frets');
      }
      if (s.tab) {
        const p = checkTab(w, s.tab, ts, { anyLength: true });
        if (p) {
          p.notes.forEach(n => { if (pcs.indexOf(n.midi % 12) < 0) err(w, 'note ' + T.midiToName(n.midi) + ' (' + n.s + ':' + n.f + ') is not in ' + s.scale); });
          for (let i = 1; i < p.notes.length; i++) if (p.notes[i].midi <= p.notes[i - 1].midi) err(w, 'scale tab must rise (write the way up; direction adds the way down)');
          if (p.notes.length && p.notes[0].midi % 12 !== sc.rootPc) warn(w, 'scale tab does not start on the root');
        }
      }
      if (['up', 'updown'].indexOf(s.direction) < 0) err(w, 'bad direction');
      checkBpm(w, s.bpm, 40, 160);
      break;
    }
    case 'tune': break;
    case 'quiz':
      needStr(w, s, 'q'); needStr(w, s, 'explain');
      if (!Array.isArray(s.options) || s.options.length < 2 || s.options.length > 5) err(w, 'needs 2-5 options');
      else {
        if (!(isInt(s.answer) && s.answer >= 0 && s.answer < s.options.length)) err(w, 'bad answer index');
        if (new Set(s.options).size !== s.options.length) err(w, 'duplicate options');
        s.options.forEach(o => checkTags(w, String(o), TEXT_TAGS));
      }
      checkTags(w, s.q, TEXT_TAGS); checkTags(w, s.explain, TEXT_TAGS);
      break;
    case 'ear': {
      const modes = ['interval', 'quality', 'note', 'progression'];
      if (modes.indexOf(s.mode) < 0) { err(w, 'bad ear mode'); break; }
      if (!Array.isArray(s.items) || s.items.length < 2) err(w, 'ear needs 2+ items');
      (s.items || []).forEach(it => {
        const ok = s.mode === 'interval' ? INTERVAL_IDS.indexOf(it) >= 0
          : s.mode === 'quality' ? QUALITY_IDS.indexOf(it) >= 0
            : s.mode === 'note' ? T.parsePitch(it) !== null
              : String(it).split('-').every(x => NUMERAL_RE.test(x)) && String(it).split('-').length >= 3;
        if (!ok) err(w, 'bad ' + s.mode + ' item "' + it + '"');
      });
      needNum(w, s, 'count', 1, 20);
      break;
    }
    case 'improv':
      if (!T.parseScale(s.scale || '')) err(w, 'scale "' + s.scale + '" does not parse');
      if (!Array.isArray(s.backing) || !s.backing.length) err(w, 'needs backing');
      (s.backing || []).forEach(c => checkChordSym(w, c));
      checkBpm(w, s.bpm, 40, 160); needNum(w, s, 'bars', 2, 48);
      if (s.frets) checkFrets(w, s.frets);
      if (s.bars && s.backing && s.bars % s.backing.length !== 0) warn(w, 'bars not a multiple of backing length');
      break;
    case 'song':
      if (SONG_IDS.indexOf(s.songId) < 0) err(w, 'unknown songId ' + s.songId);
      stats.songs.push(s.songId);
      break;
  }
}

/* ---- report ---- */
const total = C.lessons.length;
console.log('Keystone Guitar curriculum: ' + total + ' lessons, ' + C.lessons.reduce((a, l) => a + l.steps.length, 0) + ' steps, ' +
  stats.minutes + ' minutes (' + (stats.minutes / 60).toFixed(1) + ' h)');
C.levels.forEach(L => console.log('  Level ' + String(L.level).padStart(2) + ' ' + L.name.padEnd(28) + String(stats.perLevel[L.level] || 0).padStart(3) + ' lessons ' + String(stats.perLevelMin[L.level] || 0).padStart(4) + ' min'));
console.log('  Step types: ' + Object.keys(stats.types).sort((a, b) => stats.types[b] - stats.types[a]).map(k => k + ' ' + stats.types[k]).join(', '));
console.log('  Songs used: ' + stats.songs.join(', '));
if (warnings.length) { console.log('\nWarnings (' + warnings.length + '):'); warnings.forEach(x => console.log('  - ' + x)); }
if (errors.length) { console.log('\nERRORS (' + errors.length + '):'); errors.forEach(x => console.log('  x ' + x)); process.exit(1); }
console.log('\ncurriculum validate.js OK');
