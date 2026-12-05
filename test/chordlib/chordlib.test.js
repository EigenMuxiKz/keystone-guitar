// Chord library tests: node test/chordlib/chordlib.test.js
// The checks here are written independently of PA.chordlib.validate so they really test the library.
const assert = require('assert');
const PA = require('../load')(['theory.js', 'guitar.js', 'chordlib.js']);
const C = PA.chordlib, T = PA.theory;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n   ', e.message.split('\n').join('\n    ')); }
}
const STD = [40, 45, 50, 55, 59, 64];
const mod = (n, m) => ((n % m) + m) % m;
const PCN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const ROOTS = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const fmt = v => C.formatFrets(v.frets);

/* ---------- independent checks ---------- */
// chord tones: which pitch classes must / may sound
function tonesOf(sym) {
  const c = T.parseChord(sym);
  const all = new Map(); // pc -> interval
  c.intervals.forEach(iv => { const pc = mod(c.rootPc + iv, 12); if (!all.has(pc)) all.set(pc, iv); });
  const nTones = c.intervals.length;
  const req = [];
  all.forEach((iv, pc) => {
    if (iv === 7 && nTones >= 4) return;                                        // 5th may go on 4+ note chords
    if (iv === 14 && ['11', 'm11', '13', 'maj13'].includes(c.quality)) return;  // 9th may go on 11th / 13th chords
    req.push(pc);
  });
  const bass = c.bassPc != null ? c.bassPc : c.rootPc;
  const allowed = new Set([...all.keys(), bass]);
  return { c, req, allowed, bass, has3rd: c.intervals.some(iv => iv === 3 || iv === 4) };
}
function notesProblems(v, sym, tun = STD) {
  const P = [];
  const { c, req, allowed, bass, has3rd } = tonesOf(sym);
  const played = [];
  v.frets.forEach((f, i) => { if (f >= 0) played.push(tun[i] + f); });
  if (played.length < (c.quality === '5' ? 2 : 3)) P.push('too few notes');
  const sortedM = played.slice().sort((a, b) => a - b);
  if (JSON.stringify(sortedM) !== JSON.stringify(v.midis)) P.push('midis field wrong ' + v.midis + ' vs ' + sortedM);
  const pcs = new Set(played.map(m => mod(m, 12)));
  pcs.forEach(pc => { if (!allowed.has(pc)) P.push('foreign note ' + PCN[pc]); });
  req.forEach(pc => { if (!pcs.has(pc)) P.push('missing ' + PCN[pc]); });
  if (has3rd) { const third = c.intervals.find(iv => iv === 3 || iv === 4); if (!pcs.has(mod(c.rootPc + third, 12))) P.push('missing 3rd'); }
  if (played.length && mod(sortedM[0], 12) !== bass) P.push('bass ' + PCN[mod(sortedM[0], 12)] + ' instead of ' + PCN[bass]);
  return P;
}
function fingerProblems(v) {
  const P = [], fr = v.frets, fg = v.fingers;
  if (!Array.isArray(fg) || fg.length !== 6) return ['fingers array missing'];
  const notes = [];
  for (let i = 0; i < 6; i++) {
    const s = 6 - i;
    if (fr[i] <= 0) { if (fg[i] !== 0) P.push(`string ${s} not fretted but finger ${fg[i]}`); continue; }
    if (!(fg[i] >= 1 && fg[i] <= 5)) { P.push(`string ${s} fret ${fr[i]} without finger`); continue; }
    if (fg[i] === 5 && s !== 6) P.push('thumb only on the low E string');
    notes.push({ i, s, f: fr[i], g: fg[i] });
  }
  const hand = notes.filter(n => n.g <= 4);
  if (new Set(hand.map(n => n.g)).size > 4) P.push('more than 4 fingers');
  // same finger => same fret, contiguous held strings (a barre)
  [1, 2, 3, 4].forEach(g => {
    const ns = hand.filter(n => n.g === g);
    if (ns.length < 2) return;
    if (new Set(ns.map(n => n.f)).size > 1) { P.push(`finger ${g} on two frets`); return; }
    const f0 = ns[0].f, lo = Math.min(...ns.map(n => n.i)), hi = Math.max(...ns.map(n => n.i));
    for (let k = lo; k <= hi; k++) if (fr[k] < f0) P.push(`finger ${g} barre crosses string ${6 - k} (${fr[k] < 0 ? 'muted' : fr[k] === 0 ? 'open' : 'lower fret'})`);
  });
  // fingers in order along the neck; no impossible stretch
  hand.forEach(a => hand.forEach(b => {
    if (a.g < b.g && a.f > b.f) P.push(`finger ${a.g} above finger ${b.g}`);
    if (a.g < b.g && b.f - a.f > (b.g - a.g) + 1) P.push(`stretch fingers ${a.g}-${b.g}`);
  }));
  if (notes.length) {
    const mn = Math.min(...notes.map(n => n.f)), mx = Math.max(...notes.map(n => n.f));
    if (mx - mn > (mn >= 7 ? 4 : 3)) P.push(`span ${mn}..${mx}`);
  }
  // barre object consistent with the fingers
  const b = v.barre;
  if (b) {
    if (!(b.from > b.to && b.from <= 6 && b.to >= 1)) P.push('barre from/to wrong');
    for (let s = b.to; s <= b.from; s++) {
      const f = fr[6 - s];
      if (f < b.fret) P.push(`barre over string ${s} that is open/muted/lower`);
      if (f === b.fret && fg[6 - s] !== b.finger) P.push(`string ${s} under barre has finger ${fg[6 - s]} not ${b.finger}`);
    }
    if (b.finger === 1 && notes.length && b.fret !== Math.min(...notes.map(n => n.f))) P.push('index barre not at lowest fret');
  }
  // a finger used on 2+ strings at one fret must be described as a barre
  const multi = [1, 2, 3, 4].filter(g => hand.filter(n => n.g === g).length >= 2);
  if (multi.length && !b) P.push('finger on several strings but barre is null');
  if (multi.includes(1) && b && b.finger !== 1) P.push('index barre exists but barre describes another finger');
  if (!(v.base >= 1)) P.push('base missing');
  const fretted = fr.filter(f => f > 0);
  if (fretted.length && (Math.max(...fretted) - v.base > 4 || Math.min(...fretted) < v.base)) P.push(`base ${v.base} does not show all frets`);
  return P;
}

/* ---------- every root x every quality ---------- */
const QUALS = T.CHORDS.map(c => c.q);
let total = 0;
ROOTS.forEach(r => QUALS.forEach(q => {
  const sym = r + q;
  test('voicings ' + sym, () => {
    const vs = C.voicings(sym, { all: true });
    assert.ok(vs.length >= 1, 'no voicing for ' + sym);
    const bad = [];
    vs.forEach(v => {
      total++;
      const p = notesProblems(v, sym).concat(fingerProblems(v));
      if (p.length) bad.push(fmt(v) + ' ' + v.fingers.join('') + ': ' + p.join(', '));
    });
    assert.deepStrictEqual(bad, []);
    // the first voicing uses 4-6 strings whenever any such voicing exists, unless it is a power chord or triad-only chord
    const big = vs.filter(v => v.frets.filter(f => f >= 0).length >= 4);
    if (q !== '5' && big.length) assert.ok(vs[0].frets.filter(f => f >= 0).length >= 4, sym + ' first voicing ' + fmt(vs[0]) + ' has fewer than 4 strings');
  });
}));

/* ---------- slash chords ---------- */
const SLASH = ['G/B', 'D/F#', 'C/G', 'C/E', 'C/B', 'Am/G', 'Am/E', 'Am/C', 'D/A', 'F/C', 'G/F#', 'E/G#', 'D/C', 'Dm/C', 'Em/D', 'A/C#', 'G/D', 'F/A', 'Em/B', 'Bm/A', 'Cmaj7/G', 'D7/F#', 'G7/B', 'A7/G', 'Fmaj7/E'];
ROOTS.forEach(r => { SLASH.push(r + '/' + PCN[mod(T.pcOf(r) + 4, 12)]); SLASH.push(r + 'm/' + PCN[mod(T.pcOf(r) + 7, 12)]); SLASH.push(r + '7/' + PCN[mod(T.pcOf(r) + 10, 12)]); });
SLASH.forEach(sym => test('slash ' + sym, () => {
  const vs = C.voicings(sym, { all: true });
  assert.ok(vs.length >= 1, 'no voicing for ' + sym);
  const bad = [];
  vs.forEach(v => { total++; const p = notesProblems(v, sym).concat(fingerProblems(v)); if (p.length) bad.push(fmt(v) + ': ' + p.join(', ')); });
  assert.deepStrictEqual(bad, []);
}));

/* ---------- hand-written known-correct open chords (first voicing + its fingering) ---------- */
const KNOWN = [
  ['C', 'x32010', '032010'], ['A', 'x02220', '001230'], ['G', '320003', '210003'], ['E', '022100', '023100'],
  ['D', 'xx0232', '000132'], ['Am', 'x02210', '002310'], ['Em', '022000', '023000'], ['Dm', 'xx0231', '000231'],
  ['E7', '020100', '020100'], ['A7', 'x02020', '002030'], ['D7', 'xx0212', '000213'], ['G7', '320001', '320001'],
  ['C7', 'x32310', '032410'], ['B7', 'x21202', '021304'], ['Cmaj7', 'x32000', '032000'], ['Fmaj7', 'xx3210', '003210'],
  ['Amaj7', 'x02120', '002130'], ['Dmaj7', 'xx0222', '000123'], ['Gmaj7', '320002', '320001'], ['Am7', 'x02010', '002010'],
  ['Em7', '020000', '020000'], ['Dm7', 'xx0211', '000211'], ['Asus2', 'x02200', '001200'], ['Asus4', 'x02230', '001230'],
  ['Dsus2', 'xx0230', '000130'], ['Dsus4', 'xx0233', '000134'], ['Esus4', '022200', '023400'], ['Cadd9', 'x32033', '021034'],
  ['Gsus4', '330013', '230014'], ['F', 'xx3211', '003211'], ['Bm', 'x24432', '013421'], ['B', 'x24442', '013331'],
  ['F#m', '244222', '134111'], ['Bb', 'x13331', '013331'], ['E5', '022xxx', '012000'], ['A5', 'x022xx', '001200'],
  ['D5', 'xx023x', '000130'], ['Bm7', 'x20202', '010203'], ['G/B', 'x20033', '010034'], ['C/G', '332010', '342010'],
  ['Am/G', '3x2210', '402310'], ['D/F#', '2x0232', '500132'], ['Cm', 'x35543', '013421'], ['Gm', '355333', '134111'],
  ['C#m', 'x46654', '013421'], ['Fm', '133111', '134111']
];
KNOWN.forEach(([sym, frets, fingers]) => test('known ' + sym + ' = ' + frets, () => {
  const v = C.voicings(sym)[0];
  assert.strictEqual(fmt(v), frets, sym + ' first voicing');
  assert.strictEqual(v.fingers.join(''), fingers, sym + ' fingers');
  assert.deepStrictEqual(notesProblems(v, sym).concat(fingerProblems(v)), []);
}));
// standard alternatives present (not necessarily first)
[['F', '133211'], ['C', 'x35553'], ['C', '8-10-10-9-8-8'], ['G', '355433'], ['A', '577655'], ['Em7', '022030'], ['E7', '022130'],
 ['Bm', '799777'], ['G7', '353433'], ['Am7', '575555'], ['Cm7', 'x35343'], ['Fmaj7', '1x221x'], ['C9', 'x32333'], ['E7#9', 'x7678x'],
 ['G13', '3x3455'], ['Bm7b5', 'x2323x'], ['Cdim7', 'x3424x'], ['C5', 'x355xx'], ['G5', '355xxx'], ['F#5', '244xxx'], ['A', 'x02220']
].forEach(([sym, frets]) => test('contains ' + sym + ' ' + frets, () => {
  assert.ok(C.voicings(sym, { all: true }).some(v => fmt(v) === frets), sym + ' lacks ' + frets + ': ' + C.voicings(sym).map(fmt).join(' '));
}));

test('F barre object', () => {
  const v = C.voicings('F', { all: true }).find(x => fmt(x) === '133211');
  assert.deepStrictEqual(v.barre, { fret: 1, from: 6, to: 1, finger: 1 });
  assert.ok(v.tags.includes('barre'));
  const bm = C.voicings('Bm')[0];
  assert.deepStrictEqual(bm.barre, { fret: 2, from: 5, to: 1, finger: 1 });
  assert.strictEqual(bm.base, 1);
  const smallF = C.voicings('F')[0];
  assert.deepStrictEqual(smallF.barre, { fret: 1, from: 2, to: 1, finger: 1 });
  const b = C.voicings('B')[0]; // index barre + ring barre
  assert.deepStrictEqual(b.barre, { fret: 2, from: 5, to: 1, finger: 1 });
  assert.ok(b.barres.some(x => x.finger === 3 && x.fret === 4 && x.from === 4 && x.to === 2));
  const c8 = C.voicings('C', { all: true }).find(x => fmt(x) === '8-10-10-9-8-8');
  assert.strictEqual(c8.base, 8); assert.ok(c8.tags.includes('caged-E'));
});

test('order: open shape first for open chords, then the common barre shapes', () => {
  ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm'].forEach(s => assert.ok(C.voicings(s)[0].tags.includes('open'), s));
  // for every major / minor root, the first two voicings are open/curated or E/A shapes
  ROOTS.forEach(r => ['', 'm', '7', 'm7'].forEach(q => {
    const vs = C.voicings(r + q).slice(0, 2);
    vs.forEach(v => assert.ok(v.tags.some(t => ['open', 'barre', 'caged-E', 'caged-A', 'caged-D', 'caged-C', 'jazz'].includes(t)), r + q + ' ' + fmt(v) + ' ' + v.name));
  }));
  // power chords first for X5
  ROOTS.forEach(r => assert.ok(C.voicings(r + '5')[0].tags.includes('power'), r + '5'));
});

test('every voicing has a playable fingering per fingerFrets and fingerFrets agrees with standard shapes', () => {
  C._internal.OPEN.forEach(row => assert.ok(C.fingerFrets(C.parseFrets(row[1])), row[0] + ' ' + row[1] + ' judged unplayable'));
  const expect = { 'x32010': '032010', '133211': '134211', 'x24432': '013421', 'x24442': '013331', 'xx0232': '000132', 'x21202': '021304', 'x32310': '032410', '320003': '210003', 'x13331': '013331' };
  Object.keys(expect).forEach(f => assert.strictEqual(C.fingerFrets(C.parseFrets(f)).fingers.join(''), expect[f], f));
  // impossible shapes
  ['x13570', '1x5x1x', '135555', 'x-x-1-6-x-x', '123456'].forEach(f => assert.strictEqual(C.fingerFrets(C.parseFrets(f)), null, f + ' should be unplayable'));
});

test('jazz shells and power chords exist for every root', () => {
  ROOTS.forEach(r => {
    ['7', 'maj7', 'm7'].forEach(q => {
      const sh = C.voicings(r + q, { all: true }).filter(v => v.tags.includes('shell'));
      assert.ok(sh.length >= 3, r + q + ' shells: ' + sh.length);
      sh.forEach(v => assert.strictEqual(v.frets.filter(f => f >= 0).length, 3));
    });
    assert.ok(C.voicings(r, { all: true }).some(v => v.tags.includes('triad')), r + ' triad');
  });
});

/* ---------- names ---------- */
test('name()', () => {
  assert.strictEqual(C.name('G'), 'G major');
  assert.strictEqual(C.name('Am7'), 'A minor 7');
  assert.strictEqual(C.name('F#m'), 'F# minor');
  assert.strictEqual(C.name('G7'), 'G dominant 7');
  assert.strictEqual(C.name('Cmaj7'), 'C major 7');
  assert.strictEqual(C.name('Dsus4'), 'D sus 4');
  assert.strictEqual(C.name('E5'), 'E power chord');
  assert.strictEqual(C.name('D/F#'), 'D major over F#');
  assert.strictEqual(C.name('Bm7b5'), 'B half-diminished (minor 7 flat 5)');
  T.CHORDS.forEach(q => assert.ok(C.name('C' + q.q).length > 2));
});

/* ---------- identify ---------- */
test('identify()', () => {
  const cases = { 'x32010': 'C', '320003': 'G', 'xx0232': 'D', 'x02220': 'A', '022100': 'E', 'x02210': 'Am', '022000': 'Em', 'xx0231': 'Dm',
    '133211': 'F', 'x24432': 'Bm', '244222': 'F#m', 'x13331': 'Bb', 'x02010': 'Am7', 'x32000': 'Cmaj7', '020100': 'E7', 'x21202': 'B7',
    '2x0232': 'D/F#', 'x20033': 'G/B', '022xxx': 'E5', 'x355xx': 'C5', 'xx0233': 'Dsus4', 'x02200': 'Asus2', 'x32033': 'Cadd9',
    'x3424x': 'Cdim7', 'x2323x': 'Bm7b5', '466444': 'G#m', 'x46654': 'C#m', 'x68886': 'Eb', '466544': 'Ab', 'xx0212': 'D7' };
  Object.keys(cases).forEach(f => assert.strictEqual(C.identify(f), cases[f], f));
  assert.strictEqual(C.identify('000000', 'openE'), 'E');
  assert.strictEqual(C.identify('000000', 'dadgad'), 'Dsus4');
  assert.strictEqual(C.identify('x32010', 'standard', 2), 'D');  // capo 2: C shape sounds D
  assert.strictEqual(C.identify('xxxxx0'), null);
  // round trip: identify(first voicing of X) === X for the common list
  C.COMMON.forEach(s => {
    const id = C.identify(C.voicings(s)[0].frets);
    const a = T.parseChord(id), b = T.parseChord(s);
    assert.ok(a && a.rootPc === b.rootPc && a.quality === b.quality, s + ' -> ' + id);
  });
});

/* ---------- parse / format ---------- */
test('parseFrets / formatFrets', () => {
  assert.deepStrictEqual(C.parseFrets('x32010'), [-1, 3, 2, 0, 1, 0]);
  assert.deepStrictEqual(C.parseFrets('8-10-10-9-8-8'), [8, 10, 10, 9, 8, 8]);
  assert.deepStrictEqual(C.parseFrets('x 3 2 0 1 0'), [-1, 3, 2, 0, 1, 0]);
  assert.strictEqual(C.formatFrets([8, 10, 10, 9, 8, 8]), '8-10-10-9-8-8');
  assert.strictEqual(C.formatFrets([-1, 3, 2, 0, 1, 0]), 'x32010');
  assert.strictEqual(C.formatFrets([-1, -1, 10, 12, 13, -1]), 'x-x-10-12-13-x');
  assert.strictEqual(C.parseFrets('x3201'), null);
  assert.strictEqual(C.parseFrets('x3201z'), null);
});

/* ---------- tunings ---------- */
test('other tunings', () => {
  const dropD = PA.guitar.tuning('dropD');
  const d5 = C.voicings('D5', { tuning: 'dropD', all: true });
  assert.ok(d5.some(v => fmt(v) === '000xxx'), 'drop D power chord ' + d5.map(fmt).join(' '));
  d5.forEach(v => assert.deepStrictEqual(notesProblems(v, 'D5', dropD), []));
  // half step down: same shapes, sounding a semitone lower
  const fs = C.voicings('F#', { tuning: 'halfDown' })[0];
  assert.strictEqual(fmt(fs), '320003');
  assert.deepStrictEqual(fs.midis, [42, 46, 49, 54, 58, 66]);
  // DADGAD and open G: every quality of a few roots
  ['dadgad', 'openG', 'openD', 'dropC'].forEach(tn => {
    const tun = PA.guitar.tuning(tn);
    ['G', 'D', 'A', 'C', 'Em', 'Bm', 'G7', 'Dsus4', 'Cadd9', 'F#m7'].forEach(s => {
      const vs = C.voicings(s, { tuning: tn, all: true });
      assert.ok(vs.length, tn + ' ' + s);
      vs.forEach(v => { const p = notesProblems(v, s, tun).concat(fingerProblems(v)); assert.deepStrictEqual(p, [], tn + ' ' + s + ' ' + fmt(v)); });
    });
  });
  // open G: all six open strings = G with D in the bass (G/D); the root-position G leaves out string 6
  assert.ok(C.voicings('G/D', { tuning: 'openG' }).some(v => fmt(v) === '000000'));
  assert.ok(C.voicings('G', { tuning: 'openG' }).some(v => fmt(v) === 'x00000'));
});

/* ---------- lists ---------- */
test('COMMON and CATEGORIES', () => {
  assert.ok(C.COMMON.length >= 25);
  assert.strictEqual(new Set(C.COMMON).size, C.COMMON.length);
  C.COMMON.forEach(s => assert.ok(C.voicings(s).length, s));
  assert.ok(C.CATEGORIES.length >= 6);
  C.CATEGORIES.forEach(cat => {
    assert.ok(cat.id && cat.name && cat.symbols.length);
    cat.symbols.forEach(s => {
      assert.ok(T.parseChord(s), s);
      const v = C.pick(s, cat.tag);
      assert.ok(v, cat.id + ' ' + s);
      if (cat.tag) assert.ok(v.tags.includes(cat.tag), cat.id + ' ' + s + ' has no ' + cat.tag + ' voicing');
    });
  });
  assert.strictEqual(fmt(C.pick('F', 'barre')), '133211');
});

test('voicings returns copies, limit, unknown symbols', () => {
  const a = C.voicings('G'); a[0].frets[0] = 99;
  assert.strictEqual(C.voicings('G')[0].frets[0], 3);
  assert.ok(C.voicings('C').length <= 16);
  assert.ok(C.voicings('C', { all: true }).length > 16);
  assert.strictEqual(C.voicings('C', { limit: 3 }).length, 3);
  assert.deepStrictEqual(C.voicings('H7'), []);
  assert.deepStrictEqual(C.voicings('N.C.'), []);
  assert.deepStrictEqual(C.voicings(''), []);
  assert.strictEqual(fmt(C.voicings('A#')[0]), 'x13331');  // enharmonic of Bb
  assert.strictEqual(C.voicings('A#')[0].symbol, 'A#');
});

console.log(`chordlib: ${pass} passed, ${fail} failed (${total} voicings checked)`);
if (fail) process.exit(1);
