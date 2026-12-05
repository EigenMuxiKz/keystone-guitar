/*
 * Keystone Guitar — chord library (src/chordlib.js) -> PA.chordlib
 *
 *   PA.chordlib.voicings(symbol, {tuning, limit, all}) -> [voicing...]   easiest / most common first
 *   PA.chordlib.pick(symbol, tag, opts)                 -> first voicing carrying `tag` (or the first voicing)
 *   PA.chordlib.name('Am7')                             -> 'A minor 7'
 *   PA.chordlib.identify(frets, tuning, capo)           -> best chord symbol for a fret pattern, or null
 *   PA.chordlib.parseFrets('x32010') / formatFrets([-1,3,2,0,1,0])
 *   PA.chordlib.COMMON, PA.chordlib.CATEGORIES
 *   PA.chordlib.fingerFrets(frets) -> {fingers, barre, barres, cost} | null   (realistic fingering, or null if unplayable)
 *   PA.chordlib.validate(voicing, symbol, opts) -> [] | ['problem', ...]
 *
 * Voicing: { frets:[-1,3,2,0,1,0] (string 6 .. string 1, -1 = not played), fingers:[0,3,2,0,1,0] (1-4, 5 = thumb),
 *            barre:{fret,from,to,finger}|null (from/to = string numbers, from > to), barres:[...all barres],
 *            base, name, tags, midis (sounding, low to high), symbol, difficulty }
 * `fingers` is authoritative: the same finger on several strings at one fret is a barre. `barre` is the index-finger
 * barre when there is one, otherwise the widest barre made by another finger (e.g. the ring-finger barre of x02220-type
 * shapes is listed in `barres`).
 *
 * Sources of voicings, in order: hand-written open / first-position chords (standard fingerings), moveable shapes
 * instantiated for each root (E- and A-shape barres, CAGED C/G/D shapes, power chords, jazz shells), and a search over
 * the fretboard that guarantees at least one correct, playable voicing for every root x quality x slash bass.
 */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var PA = root.PA = root.PA || {};

  function T() { return PA.theory; }
  function mod(n, m) { return ((n % m) + m) % m; }
  var STD = [40, 45, 50, 55, 59, 64];

  function tuningOf(t) {
    if (PA.guitar && PA.guitar.tuning) return PA.guitar.tuning(t);
    return Array.isArray(t) && t.length === 6 ? t.slice() : STD.slice();
  }

  /* ------------------------------------------------------------ fret strings */

  function parseFrets(str) {
    if (Array.isArray(str)) return str.length === 6 ? str.map(function (x) { return x == null || x === 'x' || x === 'X' || x < 0 ? -1 : +x; }) : null;
    var s = String(str == null ? '' : str).trim();
    if (!s) return null;
    var toks = /^[xX0-9]{6}$/.test(s) ? s.split('') : s.split(/[\s,\-]+/).filter(Boolean);
    if (toks.length !== 6) return null;
    var out = [];
    for (var i = 0; i < 6; i++) {
      if (/^[xX]$/.test(toks[i])) out.push(-1);
      else if (/^\d{1,2}$/.test(toks[i]) && +toks[i] <= 24) out.push(+toks[i]);
      else return null;
    }
    return out;
  }
  function formatFrets(frets) {
    var big = frets.some(function (f) { return f >= 10; });
    var parts = frets.map(function (f) { return f < 0 ? 'x' : String(f); });
    return big ? parts.join('-') : parts.join('');
  }

  /* ------------------------------------------------------------ chord tones */

  var OMIT9 = { '11': 1, 'm11': 1, '13': 1, 'maj13': 1 };
  /* Which pitch classes a voicing must / may contain.
     The perfect 5th may be left out of chords with 4+ notes; the 9th may be left out of 11th and 13th chords
     (standard guitar practice: G13 = 3x3455 has no 9th). Everything else (3rd, 7th, altered tones) is required. */
  function chordInfo(symbol) {
    var c = symbol && typeof symbol === 'object' ? symbol : T().parseChord(symbol);
    if (!c) return null;
    var tones = {}, req = [], pcs = [];
    c.intervals.forEach(function (iv) {
      var pc = mod(c.rootPc + iv, 12);
      if (tones[pc] !== undefined) return;
      tones[pc] = iv; pcs.push(pc);
      var omit = (iv === 7 && c.intervals.length >= 4) || (iv === 14 && OMIT9[c.quality]);
      if (!omit) req.push(pc);
    });
    var hasBass = c.bassPc !== null && c.bassPc !== undefined;
    var bassPc = hasBass ? c.bassPc : c.rootPc;
    var allowed = {};
    pcs.forEach(function (p) { allowed[p] = true; });
    allowed[bassPc] = true;
    return {
      chord: c, quality: c.quality, rootPc: c.rootPc, bassPc: bassPc, pcs: pcs, required: req, allowed: allowed,
      slash: hasBass && bassPc !== c.rootPc, key: c.rootPc + '|' + c.quality + '|' + (hasBass && bassPc !== c.rootPc ? bassPc : '')
    };
  }

  /* ------------------------------------------------------------- fingering */

  function combos(arr, k) {
    var out = [];
    (function rec(start, acc) {
      if (acc.length === k) { out.push(acc.slice()); return; }
      for (var i = start; i < arr.length; i++) { acc.push(arr[i]); rec(i + 1, acc); acc.pop(); }
    })(0, []);
    return out;
  }

  /* Assign fingers (from `avail`, increasing along the frets) to the fretted notes `ns` ([{i,f}], i = 0 for string 6).
     Notes at the same fret on adjacent strings may share one finger (a partial barre). */
  function assignFingers(ns, avail, barre, fretsRef) {
    ns = ns.slice().sort(function (a, b) { return a.f - b.f || a.i - b.i; });
    var runs = [];
    for (var a = 0; a < ns.length;) {
      var b = a;
      while (b + 1 < ns.length && ns[b + 1].f === ns[a].f && ns[b + 1].i === ns[b].i + 1) b++;
      if (b > a) runs.push([a, b]);
      a = b + 1;
    }
    var best = null;
    for (var mask = 0; mask < (1 << runs.length); mask++) {
      var units = [], merges = 0;
      for (var p = 0; p < ns.length;) {
        var run = null;
        for (var ri = 0; ri < runs.length; ri++) if (((mask >> ri) & 1) && runs[ri][0] === p) run = runs[ri];
        if (run) { var idx = []; for (var q = run[0]; q <= run[1]; q++) idx.push(q); units.push({ f: ns[p].f, idx: idx }); merges++; p = run[1] + 1; }
        else { units.push({ f: ns[p].f, idx: [p] }); p++; }
      }
      if (units.length > avail.length) continue;
      var cs = combos(avail, units.length);
      for (var ci = 0; ci < cs.length; ci++) {
        var fs = cs[ci], cost = (barre ? barre.cost : 0) + merges * 1.0 + units.length * 0.35, ok = true;
        var prevF = barre ? barre.fret : null, prevK = barre ? 1 : null;
        var placed = barre ? [{ f: barre.fret, k: 1 }] : [];
        for (var u = 0; u < units.length && ok; u++) {
          var f = units[u].f, k = fs[u];
          // any two fingers: at most one fret of stretch beyond one-finger-per-fret
          for (var pi = 0; pi < placed.length; pi++) if (f - placed[pi].f > (k - placed[pi].k) + 1) { ok = false; break; }
          if (!ok) break;
          if (prevK === null) { if (k > 1) cost += 0.3 * (k - 1); }
          else {
            var df = f - prevF, dk = k - prevK;
            if (df > dk) cost += 1.5 * (df - dk);              // stretch
            var skip = dk - Math.max(df, 1);
            if (skip > 0) cost += 0.4 * skip;                  // fingers skipped without need
          }
          placed.push({ f: f, k: k });
          prevF = f; prevK = k;
        }
        if (!ok) continue;
        // two fingers on one fret with higher-fretted strings between them (index + middle faking a barre): awkward
        for (var ua = 0; ua < units.length; ua++) for (var ub = ua + 1; ub < units.length; ub++) {
          if (units[ua].f !== units[ub].f) continue;
          var ia = ns[units[ua].idx[units[ua].idx.length - 1]].i, ib = ns[units[ub].idx[0]].i;
          for (var m = Math.min(ia, ib) + 1; m < Math.max(ia, ib); m++) if (fretsRef[m] > units[ua].f) { cost += 1.0; break; }
        }
        if (!best || cost < best.cost - 1e-9) best = { cost: cost, units: units, fs: fs, ns: ns, merges: merges };
      }
    }
    return best;
  }

  /* Best realistic fingering for a fret pattern, or null when it needs more than four fingers + a barre,
     an impossible stretch, or a barre across an open / muted string. */
  function fingerFrets(frets) {
    var fr = [];
    for (var i = 0; i < 6; i++) if (frets[i] > 0) fr.push({ i: i, f: frets[i] });
    if (!fr.length) return { fingers: [0, 0, 0, 0, 0, 0], barre: null, barres: [], cost: 0 };
    var minF = Infinity, maxF = 0;
    fr.forEach(function (p) { minF = Math.min(minF, p.f); maxF = Math.max(maxF, p.f); });
    if (maxF - minF > (minF >= 7 ? 4 : 3)) return null;
    var cands = [];
    var plain = assignFingers(fr, [1, 2, 3, 4], null, frets);
    if (plain) cands.push({ a: plain, barre: null });
    var atMin = fr.filter(function (p) { return p.f === minF; });
    if (atMin.length >= 2) {
      var lo = atMin[0].i, hi = atMin[atMin.length - 1].i, ok = true, pure = true;
      for (var k = lo; k <= hi; k++) { if (!(frets[k] >= minF)) ok = false; else if (frets[k] > minF) pure = false; }
      if (ok) {
        var n = hi - lo + 1;
        var rest = fr.filter(function (p) { return p.i < lo || p.i > hi || p.f > minF; });
        // a short barre is worth it when it frees fingers for other notes, not when it is all there is (A = x02220)
        var bar = { fret: minF, lo: lo, hi: hi, cost: n >= 5 ? 1.0 : pure ? (rest.length ? 0.6 : 1.2) : 2.0 };
        var withBarre = assignFingers(rest, [2, 3, 4], bar, frets);
        if (withBarre) cands.push({ a: withBarre, barre: bar });
      }
    }
    if (!cands.length) return null;
    cands.sort(function (x, y) { return x.a.cost - y.a.cost; });
    var best = cands[0], fingers = [0, 0, 0, 0, 0, 0], barres = [];
    if (best.barre) {
      for (var j = best.barre.lo; j <= best.barre.hi; j++) if (frets[j] === minF) fingers[j] = 1;
      barres.push({ fret: minF, from: 6 - best.barre.lo, to: 6 - best.barre.hi, finger: 1 });
    }
    best.a.units.forEach(function (unit, ui) {
      var fg = best.a.fs[ui];
      unit.idx.forEach(function (x) { fingers[best.a.ns[x].i] = fg; });
      if (unit.idx.length > 1) {
        var is = unit.idx.map(function (x) { return best.a.ns[x].i; });
        barres.push({ fret: unit.f, from: 6 - Math.min.apply(null, is), to: 6 - Math.max.apply(null, is), finger: fg });
      }
    });
    return { fingers: fingers, barre: mainBarre(barres), barres: barres, cost: Math.round(best.a.cost * 100) / 100 };
  }
  function mainBarre(barres) {
    if (!barres.length) return null;
    var idx = barres.filter(function (b) { return b.finger === 1; })[0];
    if (idx) return idx;
    return barres.slice().sort(function (a, b) { return (b.from - b.to) - (a.from - a.to); })[0];
  }
  /* barres implied by a fingers array (same finger, same fret, several strings) */
  function barresFromFingers(frets, fingers) {
    var by = {};
    for (var i = 0; i < 6; i++) {
      if (!(frets[i] > 0) || !(fingers[i] >= 1 && fingers[i] <= 4)) continue;
      var k = fingers[i] + ':' + frets[i];
      (by[k] = by[k] || []).push(6 - i);
    }
    var out = [];
    Object.keys(by).forEach(function (k) {
      var ss = by[k];
      if (ss.length < 2) return;
      out.push({ fret: +k.split(':')[1], from: Math.max.apply(null, ss), to: Math.min.apply(null, ss), finger: +k.split(':')[0] });
    });
    out.sort(function (a, b) { return a.finger - b.finger; });
    return out;
  }

  /* Physical checks of a given fingering. Returns a list of problems (empty = fine). */
  function checkFingering(frets, fingers, barre) {
    var probs = [];
    var notes = [];
    for (var i = 0; i < 6; i++) {
      var s = 6 - i, f = frets[i], g = fingers[i];
      if (f <= 0) { if (g) probs.push('string ' + s + ' is open/muted but has finger ' + g); continue; }
      if (!(g >= 1 && g <= 5)) { probs.push('string ' + s + ' fret ' + f + ' has no finger'); continue; }
      if (g === 5 && s < 5) probs.push('thumb on string ' + s);
      notes.push({ i: i, s: s, f: f, g: g });
    }
    var fingersUsed = {};
    notes.forEach(function (n) { if (n.g <= 4) fingersUsed[n.g] = true; });
    if (Object.keys(fingersUsed).length > 4) probs.push('more than four fingers');
    // same finger -> same fret, and the strings in between must be held down (fretted at that fret or higher)
    var byFinger = {};
    notes.forEach(function (n) { if (n.g <= 4) (byFinger[n.g] = byFinger[n.g] || []).push(n); });
    Object.keys(byFinger).forEach(function (g) {
      var ns = byFinger[g];
      if (ns.length < 2) return;
      var f0 = ns[0].f;
      if (ns.some(function (n) { return n.f !== f0; })) { probs.push('finger ' + g + ' on two different frets'); return; }
      var lo = Math.min.apply(null, ns.map(function (n) { return n.i; })), hi = Math.max.apply(null, ns.map(function (n) { return n.i; }));
      for (var k = lo; k <= hi; k++) {
        if (frets[k] < f0) probs.push('finger ' + g + ' barres across string ' + (6 - k) + ' which is ' + (frets[k] < 0 ? 'muted' : frets[k] === 0 ? 'open' : 'fretted lower'));
        else if (+g !== 1 && frets[k] > f0) probs.push('finger ' + g + ' barre lies under a higher note on string ' + (6 - k));
      }
    });
    // fingers in order along the neck, realistic stretches
    var fn = notes.filter(function (n) { return n.g <= 4; });
    fn.forEach(function (a) {
      fn.forEach(function (b) {
        if (a.g < b.g) {
          if (a.f > b.f) probs.push('finger ' + a.g + ' (fret ' + a.f + ') is above finger ' + b.g + ' (fret ' + b.f + ')');
          else if (b.f - a.f > (b.g - a.g) + 1) probs.push('stretch between finger ' + a.g + ' and ' + b.g);
        }
      });
    });
    if (notes.length) {
      var mn = Math.min.apply(null, notes.map(function (n) { return n.f; })), mx = Math.max.apply(null, notes.map(function (n) { return n.f; }));
      if (mx - mn > (mn >= 7 ? 4 : 3)) probs.push('span ' + mn + '-' + mx + ' too wide');
    }
    if (barre) {
      if (!(barre.from > barre.to)) probs.push('barre must cover at least two strings');
      for (var s2 = barre.to; s2 <= barre.from; s2++) {
        var fi = frets[6 - s2];
        if (fi < barre.fret) probs.push('barre crosses string ' + s2 + ' that is ' + (fi < 0 ? 'muted' : 'open/lower'));
        else if (fi === barre.fret && fingers[6 - s2] !== barre.finger) probs.push('string ' + s2 + ' under the barre has finger ' + fingers[6 - s2]);
      }
      if (barre.finger === 1 && notes.length && barre.fret !== Math.min.apply(null, notes.map(function (n) { return n.f; }))) probs.push('index barre is not at the lowest fret');
    }
    return probs;
  }

  /* ------------------------------------------------------------- curated */

  // [symbol, frets, fingers, name, tags]  — standard open / first-position fingerings (string 6 .. string 1)
  var OPEN = [
    ['C', 'x32010', [0, 3, 2, 0, 1, 0], 'Open', ['open']],
    ['C', 'x32013', [0, 3, 2, 0, 1, 4], 'Open, G on top', ['open']],
    ['A', 'x02220', [0, 0, 1, 2, 3, 0], 'Open', ['open']],
    ['A', 'x02220', [0, 0, 2, 1, 3, 0], 'Open (2-1-3)', ['open']],
    ['G', '320003', [2, 1, 0, 0, 0, 3], 'Open', ['open']],
    ['G', '320033', [2, 1, 0, 0, 3, 4], 'Open, D on string 2', ['open']],
    ['E', '022100', [0, 2, 3, 1, 0, 0], 'Open', ['open']],
    ['D', 'xx0232', [0, 0, 0, 1, 3, 2], 'Open', ['open']],
    ['F', 'xx3211', [0, 0, 3, 2, 1, 1], 'Small F (4 strings)', ['open']],
    ['F', '133211', [1, 3, 4, 2, 1, 1], 'Full barre (E shape)', ['barre', 'caged-E']],
    ['B', 'x24442', [0, 1, 3, 3, 3, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['Bb', 'x13331', [0, 1, 3, 3, 3, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['F#', '244322', [1, 3, 4, 2, 1, 1], 'E-shape barre', ['barre', 'caged-E']],
    ['C#', 'x46664', [0, 1, 3, 3, 3, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['Eb', 'x68886', [0, 1, 3, 3, 3, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['Ab', '466544', [1, 3, 4, 2, 1, 1], 'E-shape barre', ['barre', 'caged-E']],
    ['Am', 'x02210', [0, 0, 2, 3, 1, 0], 'Open', ['open']],
    ['Em', '022000', [0, 2, 3, 0, 0, 0], 'Open', ['open']],
    ['Em', '022000', [0, 1, 2, 0, 0, 0], 'Open (1-2)', ['open']],
    ['Dm', 'xx0231', [0, 0, 0, 2, 3, 1], 'Open', ['open']],
    ['Bm', 'x24432', [0, 1, 3, 4, 2, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['F#m', '244222', [1, 3, 4, 1, 1, 1], 'E-shape barre', ['barre', 'caged-E']],
    ['C#m', 'x46654', [0, 1, 3, 4, 2, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['G#m', '466444', [1, 3, 4, 1, 1, 1], 'E-shape barre', ['barre', 'caged-E']],
    ['Fm', '133111', [1, 3, 4, 1, 1, 1], 'E-shape barre', ['barre', 'caged-E']],
    ['Gm', '355333', [1, 3, 4, 1, 1, 1], 'E-shape barre', ['barre', 'caged-E']],
    ['Cm', 'x35543', [0, 1, 3, 4, 2, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['Bbm', 'x13321', [0, 1, 3, 4, 2, 1], 'A-shape barre', ['barre', 'caged-A']],
    ['E7', '020100', [0, 2, 0, 1, 0, 0], 'Open', ['open']],
    ['E7', '022130', [0, 2, 3, 1, 4, 0], 'Open (four fingers)', ['open']],
    ['A7', 'x02020', [0, 0, 2, 0, 3, 0], 'Open', ['open']],
    ['A7', 'x02223', [0, 0, 1, 1, 1, 3], 'Open, G on top', ['open']],
    ['D7', 'xx0212', [0, 0, 0, 2, 1, 3], 'Open', ['open']],
    ['G7', '320001', [3, 2, 0, 0, 0, 1], 'Open', ['open']],
    ['C7', 'x32310', [0, 3, 2, 4, 1, 0], 'Open', ['open']],
    ['B7', 'x21202', [0, 2, 1, 3, 0, 4], 'Open', ['open']],
    ['Cmaj7', 'x32000', [0, 3, 2, 0, 0, 0], 'Open', ['open']],
    ['Fmaj7', 'xx3210', [0, 0, 3, 2, 1, 0], 'Open', ['open']],
    ['Amaj7', 'x02120', [0, 0, 2, 1, 3, 0], 'Open', ['open']],
    ['Dmaj7', 'xx0222', [0, 0, 0, 1, 2, 3], 'Open', ['open']],
    ['Gmaj7', '320002', [3, 2, 0, 0, 0, 1], 'Open', ['open']],
    ['Emaj7', '021100', [0, 3, 1, 2, 0, 0], 'Open', ['open']],
    ['Am7', 'x02010', [0, 0, 2, 0, 1, 0], 'Open', ['open']],
    ['Am7', 'x02213', [0, 0, 2, 3, 1, 4], 'Open, G on top', ['open']],
    ['Em7', '020000', [0, 2, 0, 0, 0, 0], 'Open (one finger)', ['open']],
    ['Em7', '022030', [0, 1, 2, 0, 3, 0], 'Open', ['open']],
    ['Em7', '022033', [0, 1, 2, 0, 3, 4], 'Open, G on top', ['open']],
    ['Dm7', 'xx0211', [0, 0, 0, 2, 1, 1], 'Open', ['open']],
    ['Bm7', 'x20202', [0, 1, 0, 2, 0, 3], 'Open', ['open']],
    ['C6', 'x32210', [0, 4, 2, 3, 1, 0], 'Open', ['open']],
    ['G6', '320000', [2, 1, 0, 0, 0, 0], 'Open', ['open']],
    ['E6', '022120', [0, 2, 3, 1, 4, 0], 'Open', ['open']],
    ['D6', 'xx0202', [0, 0, 0, 2, 0, 3], 'Open', ['open']],
    ['Am6', 'x02212', [0, 0, 2, 3, 1, 4], 'Open', ['open']],
    ['Dm6', 'xx0201', [0, 0, 0, 2, 0, 1], 'Open', ['open']],
    ['Em6', '022020', [0, 1, 2, 0, 3, 0], 'Open', ['open']],
    ['Asus2', 'x02200', [0, 0, 1, 2, 0, 0], 'Open', ['open']],
    ['Asus4', 'x02230', [0, 0, 1, 2, 3, 0], 'Open', ['open']],
    ['Dsus2', 'xx0230', [0, 0, 0, 1, 3, 0], 'Open', ['open']],
    ['Dsus4', 'xx0233', [0, 0, 0, 1, 3, 4], 'Open', ['open']],
    ['Esus4', '022200', [0, 2, 3, 4, 0, 0], 'Open', ['open']],
    ['Esus2', '024400', [0, 1, 3, 4, 0, 0], 'Open', ['open']],
    ['Gsus4', '330013', [2, 3, 0, 0, 1, 4], 'Open', ['open']],
    ['Csus2', 'x30033', [0, 1, 0, 0, 3, 4], 'Open', ['open']],
    ['Csus4', 'x33011', [0, 3, 4, 0, 1, 1], 'Open', ['open']],
    ['A7sus4', 'x02030', [0, 0, 2, 0, 3, 0], 'Open', ['open']],
    ['E7sus4', '020200', [0, 2, 0, 3, 0, 0], 'Open', ['open']],
    ['D7sus4', 'xx0213', [0, 0, 0, 2, 1, 3], 'Open', ['open']],
    ['Cadd9', 'x32033', [0, 2, 1, 0, 3, 4], 'Open', ['open']],
    ['Aadd9', 'x02420', [0, 0, 1, 4, 2, 0], 'Open', ['open']],
    ['Eadd9', '024100', [0, 2, 4, 1, 0, 0], 'Open', ['open']],
    ['Gadd9', '300203', [2, 0, 0, 1, 0, 3], 'Open', ['open']],
    ['E5', '022xxx', [0, 1, 2, 0, 0, 0], 'Open power chord', ['open', 'power']],
    ['E5', '02xxxx', [0, 1, 0, 0, 0, 0], 'Open power chord (2 strings)', ['open', 'power']],
    ['A5', 'x022xx', [0, 0, 1, 2, 0, 0], 'Open power chord', ['open', 'power']],
    ['D5', 'xx023x', [0, 0, 0, 1, 3, 0], 'Open power chord', ['open', 'power']],
    ['G/B', 'x20033', [0, 1, 0, 0, 3, 4], 'Open', ['open', 'slash']],
    ['G/B', 'x20003', [0, 1, 0, 0, 0, 4], 'Open (G on top)', ['open', 'slash']],
    ['D/F#', '2x0232', [5, 0, 0, 1, 3, 2], 'Open, thumb on F#', ['open', 'slash']],
    ['D/F#', '200232', [1, 0, 0, 2, 4, 3], 'Open (four fingers)', ['open', 'slash']],
    ['C/G', '332010', [3, 4, 2, 0, 1, 0], 'Open', ['open', 'slash']],
    ['C/E', '032010', [0, 3, 2, 0, 1, 0], 'Open', ['open', 'slash']],
    ['C/B', 'x22010', [0, 2, 3, 0, 1, 0], 'Open', ['open', 'slash']],
    ['Am/G', '3x2210', [4, 0, 2, 3, 1, 0], 'Open', ['open', 'slash']],
    ['Am/E', '002210', [0, 0, 2, 3, 1, 0], 'Open', ['open', 'slash']],
    ['Am/C', 'x32210', [0, 4, 2, 3, 1, 0], 'Open', ['open', 'slash']],
    ['D/A', 'x00232', [0, 0, 0, 1, 3, 2], 'Open', ['open', 'slash']],
    ['F/C', 'x33211', [0, 3, 4, 2, 1, 1], 'Open', ['open', 'slash']],
    ['Em/D', 'xx0000', [0, 0, 0, 0, 0, 0], 'Open', ['open', 'slash']],
    ['G/F#', '2x0003', [1, 0, 0, 0, 0, 3], 'Open', ['open', 'slash']],
    ['E/G#', '4x2100', [4, 0, 2, 1, 0, 0], 'Open', ['open', 'slash']],
    ['D/C', 'x30232', [0, 3, 0, 1, 4, 2], 'Open', ['open', 'slash']],
    ['Dm/C', 'x30231', [0, 3, 0, 2, 4, 1], 'Open', ['open', 'slash']],
    ['Caug', 'x32110', [0, 4, 3, 1, 2, 0], 'Open', ['open']],
    ['Eaug', '032110', [0, 4, 3, 1, 2, 0], 'Open', ['open']],
    ['Ddim', 'xx0131', [0, 0, 0, 1, 3, 2], 'Open', ['open']],
    ['Bdim', 'x2343x', [0, 1, 2, 4, 3, 0], 'First position', ['open']],
    ['Bm7b5', 'x2323x', [0, 1, 3, 2, 4, 0], 'First position', ['open']],
    ['Bdim7', 'x2313x', [0, 2, 3, 1, 4, 0], 'First position', ['open']],
    ['E9', '020102', [0, 2, 0, 1, 0, 3], 'Open', ['open']],
    ['Em9', '022032', [0, 1, 2, 0, 4, 3], 'Open', ['open']],
    ['Am9', 'x02413', [0, 0, 2, 4, 1, 3], 'Open', ['open']],
    ['Cmaj9', 'x32430', [0, 2, 1, 4, 3, 0], 'Open', ['open']],
    ['E7#9', '020133', [0, 2, 0, 1, 3, 4], 'Open', ['open']]
  ];

  /* Moveable shapes. rs = string carrying the root, o = fret offsets from the root fret (null = muted), fg = fingers
     (null = compute), bonus = how common the shape is (lowers its difficulty rank). */
  var E_ = 'E-shape barre', A_ = 'A-shape barre';
  var SHAPE_BONUS = 1.0;   // every named moveable shape is "common" compared with a voicing found by search
  var SHAPES = [
    // E shape (root on string 6)
    { q: '', rs: 6, o: [0, 2, 2, 1, 0, 0], fg: [1, 3, 4, 2, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.6 },
    { q: 'm', rs: 6, o: [0, 2, 2, 0, 0, 0], fg: [1, 3, 4, 1, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.6 },
    { q: '7', rs: 6, o: [0, 2, 0, 1, 0, 0], fg: [1, 3, 1, 2, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.6 },
    { q: '7', rs: 6, o: [0, 2, 0, 1, 3, 0], fg: [1, 3, 1, 2, 4, 1], name: E_ + ' (7th on top)', tags: ['barre', 'caged-E'], bonus: 0.8 },
    { q: 'm7', rs: 6, o: [0, 2, 0, 0, 0, 0], fg: [1, 3, 1, 1, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.6 },
    { q: 'm7', rs: 6, o: [0, 2, 0, 0, 3, 0], fg: [1, 3, 1, 1, 4, 1], name: E_ + ' (7th on top)', tags: ['barre', 'caged-E'], bonus: 0.8 },
    { q: 'maj7', rs: 6, o: [0, 2, 1, 1, 0, 0], fg: [1, 4, 2, 3, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.2 },
    { q: 'maj7', rs: 6, o: [0, null, 1, 1, 0, null], fg: [1, 0, 3, 4, 2, 0], name: 'E shape (4 strings)', tags: ['caged-E'], bonus: 1.2 },
    { q: 'mMaj7', rs: 6, o: [0, 2, 1, 0, 0, 0], fg: [1, 3, 2, 1, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.0 },
    { q: 'sus4', rs: 6, o: [0, 2, 2, 2, 0, 0], fg: [1, 2, 3, 4, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.2 },
    { q: '7sus4', rs: 6, o: [0, 2, 0, 2, 0, 0], fg: [1, 3, 1, 4, 1, 1], name: E_, tags: ['barre', 'caged-E'], bonus: 1.2 },
    { q: '9', rs: 6, o: [0, 2, 0, 1, 0, 2], fg: [1, 3, 1, 2, 1, 4], name: E_, tags: ['barre', 'caged-E'], bonus: 0.8 },
    { q: 'm7b5', rs: 6, o: [0, null, 0, 0, -1, null], fg: [2, 0, 3, 4, 1, 0], name: 'E shape', tags: ['caged-E'], bonus: 1.0 },
    { q: 'dim7', rs: 6, o: [0, null, -1, 0, -1, null], fg: [2, 0, 1, 3, 1, 0], name: 'E shape', tags: ['caged-E'], bonus: 1.0 },
    { q: '6', rs: 6, o: [0, null, -1, 1, 0, null], fg: [2, 0, 1, 4, 3, 0], name: 'E shape', tags: ['caged-E'], bonus: 0.8 },
    { q: 'm6', rs: 6, o: [0, null, -1, 0, 0, null], fg: [2, 0, 1, 3, 4, 0], name: 'E shape', tags: ['caged-E'], bonus: 0.8 },
    { q: '13', rs: 6, o: [0, null, 0, 1, 2, 2], fg: [1, 0, 2, 3, 4, 4], name: 'E shape', tags: ['caged-E', 'jazz'], bonus: 1.2 },
    // A shape (root on string 5)
    { q: '', rs: 5, o: [null, 0, 2, 2, 2, 0], fg: [0, 1, 3, 3, 3, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.6 },
    { q: '', rs: 5, o: [null, 0, 2, 2, 2, null], fg: [0, 1, 3, 3, 3, 0], name: 'A shape (4 strings)', tags: ['caged-A'], bonus: 0.6 },
    { q: 'm', rs: 5, o: [null, 0, 2, 2, 1, 0], fg: [0, 1, 3, 4, 2, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.6 },
    { q: '7', rs: 5, o: [null, 0, 2, 0, 2, 0], fg: [0, 1, 3, 1, 4, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.6 },
    { q: 'm7', rs: 5, o: [null, 0, 2, 0, 1, 0], fg: [0, 1, 3, 1, 2, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.6 },
    { q: 'maj7', rs: 5, o: [null, 0, 2, 1, 2, 0], fg: [0, 1, 3, 2, 4, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.4 },
    { q: 'mMaj7', rs: 5, o: [null, 0, 2, 1, 1, 0], fg: [0, 1, 4, 2, 3, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.0 },
    { q: 'sus2', rs: 5, o: [null, 0, 2, 2, 0, 0], fg: [0, 1, 3, 4, 1, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.4 },
    { q: 'sus4', rs: 5, o: [null, 0, 2, 2, 3, 0], fg: [0, 1, 2, 3, 4, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.4 },
    { q: '7sus4', rs: 5, o: [null, 0, 2, 0, 3, 0], fg: [0, 1, 3, 1, 4, 1], name: A_, tags: ['barre', 'caged-A'], bonus: 1.4 },
    { q: '6', rs: 5, o: [null, 0, 2, 2, 2, 2], fg: [0, 1, 3, 3, 3, 3], name: 'A shape', tags: ['barre', 'caged-A'], bonus: 1.0 },
    { q: 'm6', rs: 5, o: [null, 0, 2, -1, 1, null], fg: [0, 2, 4, 1, 3, 0], name: 'A shape', tags: ['caged-A'], bonus: 1.0 },
    { q: 'm7b5', rs: 5, o: [null, 0, 1, 0, 1, null], fg: [0, 1, 3, 2, 4, 0], name: 'A shape', tags: ['caged-A', 'jazz'], bonus: 1.4 },
    { q: 'dim7', rs: 5, o: [null, 0, 1, -1, 1, null], fg: [0, 2, 3, 1, 4, 0], name: 'A shape', tags: ['caged-A', 'jazz'], bonus: 1.4 },
    { q: 'dim', rs: 5, o: [null, 0, 1, 2, 1, null], fg: [0, 1, 2, 4, 3, 0], name: 'A shape', tags: ['caged-A'], bonus: 1.2 },
    { q: 'aug', rs: 5, o: [null, 0, -1, -2, -2, null], fg: [0, 4, 3, 1, 1, 0], name: 'C shape', tags: ['caged-C'], bonus: 1.2 },
    { q: '9', rs: 5, o: [null, 0, -1, 0, 0, 0], fg: [0, 2, 1, 3, 3, 3], name: 'A-string root', tags: ['jazz'], bonus: 1.4 },
    { q: 'm9', rs: 5, o: [null, 0, -2, 0, 0, 0], fg: [0, 2, 1, 3, 3, 3], name: 'A-string root', tags: ['jazz'], bonus: 1.4 },
    { q: 'maj9', rs: 5, o: [null, 0, -1, 1, 0, null], fg: [0, 2, 1, 4, 3, 0], name: 'A-string root', tags: ['jazz'], bonus: 1.4 },
    { q: '13', rs: 5, o: [null, 0, null, 0, 2, 2], fg: [0, 1, 0, 2, 4, 4], name: 'A-string root', tags: ['jazz'], bonus: 1.4 },
    { q: '13', rs: 5, o: [null, 0, -1, 0, 0, 2], fg: [0, 2, 1, 3, 3, 4], name: 'A-string root (with 9th)', tags: ['jazz'], bonus: 1.0 },
    { q: '7b9', rs: 5, o: [null, 0, -1, 0, -1, null], fg: [0, 3, 1, 4, 2, 0], name: 'A-string root', tags: ['jazz'], bonus: 1.4 },
    { q: '7#9', rs: 5, o: [null, 0, -1, 0, 1, null], fg: [0, 2, 1, 3, 4, 0], name: 'A-string root', tags: ['jazz'], bonus: 1.6 },
    { q: '6/9', rs: 5, o: [null, 0, -1, -1, 0, 0], fg: [0, 2, 1, 1, 3, 4], name: 'A-string root', tags: ['jazz'], bonus: 1.4 },
    // CAGED C, G, D shapes
    { q: '', rs: 5, o: [null, 0, -1, -3, -2, -3], fg: [0, 4, 3, 1, 2, 1], name: 'C shape', tags: ['caged-C'], bonus: 0.2 },
    { q: '', rs: 6, o: [0, -1, -3, -3, -3, 0], fg: [3, 2, 1, 1, 1, 4], name: 'G shape', tags: ['caged-G'], bonus: -0.4 },
    { q: '', rs: 4, o: [null, null, 0, 2, 3, 2], fg: [0, 0, 1, 2, 4, 3], name: 'D shape', tags: ['caged-D'], bonus: 0.6 },
    { q: 'm', rs: 4, o: [null, null, 0, 2, 3, 1], fg: [0, 0, 1, 3, 4, 2], name: 'D shape', tags: ['caged-D'], bonus: 0.6 },
    { q: '7', rs: 4, o: [null, null, 0, 2, 1, 2], fg: [0, 0, 1, 3, 2, 4], name: 'D shape', tags: ['caged-D'], bonus: 0.6 },
    { q: 'maj7', rs: 4, o: [null, null, 0, 2, 2, 2], fg: [0, 0, 1, 3, 3, 3], name: 'D shape', tags: ['caged-D'], bonus: 0.6 },
    { q: 'm7', rs: 4, o: [null, null, 0, 2, 1, 1], fg: [0, 0, 1, 3, 2, 2], name: 'D shape', tags: ['caged-D'], bonus: 0.6 },
    { q: 'sus4', rs: 4, o: [null, null, 0, 2, 3, 3], fg: [0, 0, 1, 2, 3, 4], name: 'D shape', tags: ['caged-D'], bonus: 0.4 },
    { q: 'sus2', rs: 4, o: [null, null, 0, 2, 3, 0], fg: [0, 0, 1, 3, 4, 2], name: 'D shape', tags: ['caged-D'], bonus: 0.4 },
    // power chords
    { q: '5', rs: 6, o: [0, 2, null, null, null, null], fg: [1, 3, 0, 0, 0, 0], name: 'Power chord (2 strings)', tags: ['power'], bonus: 1.6 },
    { q: '5', rs: 6, o: [0, 2, 2, null, null, null], fg: [1, 3, 4, 0, 0, 0], name: 'Power chord', tags: ['power'], bonus: 1.8 },
    { q: '5', rs: 5, o: [null, 0, 2, null, null, null], fg: [0, 1, 3, 0, 0, 0], name: 'Power chord (2 strings)', tags: ['power'], bonus: 1.6 },
    { q: '5', rs: 5, o: [null, 0, 2, 2, null, null], fg: [0, 1, 3, 4, 0, 0], name: 'Power chord', tags: ['power'], bonus: 1.8 },
    { q: '5', rs: 4, o: [null, null, 0, 2, 3, null], fg: [0, 0, 1, 3, 4, 0], name: 'Power chord (D string)', tags: ['power'], bonus: 1.0 }
  ];
  // jazz shell voicings: root + 3rd + 7th (or 6th) on 6th- and 5th-string roots
  var SHELL_Q = {
    //            s6 R-7-3         s6 R-3-7           s5 R-7-3            s5 R-3-7
    '7': [[0, null, 0, 1], [0, -1, 0], [null, 0, null, 0, 2], [null, 0, -1, 0]],
    'maj7': [[0, null, 1, 1], [0, -1, 1], [null, 0, null, 1, 2], [null, 0, -1, 1]],
    'm7': [[0, null, 0, 0], [0, -2, 0], [null, 0, null, 0, 1], [null, 0, -2, 0]],
    '6': [[0, null, -1, 1], [0, -1, -1], [null, 0, null, -1, 2], [null, 0, -1, -1]],
    'm6': [[0, null, -1, 0], [0, -2, -1], [null, 0, null, -1, 1], [null, 0, -2, -1]],
    'mMaj7': [[0, null, 1, 0], [0, -2, 1], [null, 0, null, 1, 1], [null, 0, -2, 1]]
  };
  Object.keys(SHELL_Q).forEach(function (q) {
    var names = ['Shell R-7-3 (6th-string root)', 'Shell R-3-7 (6th-string root)', 'Shell R-7-3 (5th-string root)', 'Shell R-3-7 (5th-string root)'];
    SHELL_Q[q].forEach(function (o, k) {
      var full = o.slice(); while (full.length < 6) full.push(null);
      SHAPES.push({ q: q, rs: k < 2 ? 6 : 5, o: full, fg: null, name: names[k], tags: ['jazz', 'shell'], bonus: -0.6 });
    });
  });

  /* ------------------------------------------------------------- voicing objects */

  function midisOf(frets, tun) {
    var out = [];
    for (var i = 0; i < 6; i++) if (frets[i] >= 0) out.push(tun[i] + frets[i]);
    return out.sort(function (a, b) { return a - b; });
  }
  function baseOf(frets) {
    var fr = frets.filter(function (f) { return f > 0; });
    if (!fr.length) return 1;
    var mn = Math.min.apply(null, fr), mx = Math.max.apply(null, fr);
    if (mx <= 4 || (mx <= 5 && (mn <= 2 || frets.indexOf(0) >= 0))) return 1;
    return mn;
  }
  function makeVoicing(frets, fingers, name, tags, tun, extra) {
    var barres = barresFromFingers(frets, fingers);
    var v = {
      frets: frets.slice(), fingers: fingers.slice(), barre: mainBarre(barres), barres: barres,
      base: baseOf(frets), name: name, tags: tags.slice(), midis: midisOf(frets, tun)
    };
    if (extra) Object.keys(extra).forEach(function (k) { v[k] = extra[k]; });
    return v;
  }

  /* difficulty estimate (lower = easier); used for ranking generated / moveable voicings */
  function difficulty(frets, fingCost, quality) {
    var played = 0, opens = 0, fretted = [], first = -1, last = -1, inner = 0, i;
    for (i = 0; i < 6; i++) {
      if (frets[i] < 0) continue;
      played++; if (first < 0) first = i; last = i;
      if (frets[i] === 0) opens++; else fretted.push(frets[i]);
    }
    for (i = first; i <= last; i++) if (frets[i] < 0) inner++;
    var minF = fretted.length ? Math.min.apply(null, fretted) : 0;
    var c = fingCost + fretted.length * 0.3 + minF * 0.12 + inner * 1.5;
    var strPen = quality === '5' ? { 2: 0.4, 3: 0, 4: 0.4, 5: 1, 6: 1.5 } : { 2: 3, 3: 1.4, 4: 0.5, 5: 0.15, 6: 0 };
    c += strPen[played] || 0;
    if (first >= 3 && (played >= 3 || quality === '5')) c += 0.6;   // bass on string 3 or higher: thin sound
    var maxF = fretted.length ? Math.max.apply(null, fretted) : 0;
    if (maxF <= 4) c -= 0.15 * opens;          // open strings in first position make chords easier
    else c += 0.35 * opens;                    // open strings mixed with high frets: possible, but unusual
    return Math.round(c * 100) / 100;
  }
  /* true if `a` plays a subset of the strings of `b` with the same frets (a is just b with strings left out) */
  function subVoicing(a, b) {
    var fewer = false;
    for (var i = 0; i < 6; i++) {
      if (a[i] < 0) { if (b[i] >= 0) fewer = true; continue; }
      if (a[i] !== b[i]) return false;
    }
    return fewer;
  }


  function checkNotes(frets, info, tun) {
    var probs = [], played = [];
    for (var i = 0; i < 6; i++) if (frets[i] >= 0) played.push({ i: i, m: tun[i] + frets[i] });
    var minNotes = info.quality === '5' ? 2 : 3;
    if (played.length < minNotes) probs.push('only ' + played.length + ' notes');
    if (!played.length) return probs;
    var have = {};
    played.forEach(function (p) {
      var pc = mod(p.m, 12);
      have[pc] = true;
      if (!info.allowed[pc]) probs.push('wrong note ' + T().pcName(pc) + ' on string ' + (6 - p.i));
    });
    info.required.forEach(function (pc) { if (!have[pc]) probs.push('missing ' + T().pcName(pc)); });
    var low = played.reduce(function (a, b) { return b.m < a.m ? b : a; });
    if (mod(low.m, 12) !== info.bassPc) probs.push('bass is ' + T().pcName(mod(low.m, 12)) + ', should be ' + T().pcName(info.bassPc));
    return probs;
  }

  function validate(v, symbol, opts) {
    opts = opts || {};
    var info = chordInfo(symbol);
    if (!info) return ['unknown chord ' + symbol];
    var tun = tuningOf(opts.tuning);
    var probs = [];
    if (!v || !Array.isArray(v.frets) || v.frets.length !== 6) return ['bad frets'];
    probs = probs.concat(checkNotes(v.frets, info, tun));
    probs = probs.concat(checkFingering(v.frets, v.fingers || [0, 0, 0, 0, 0, 0], v.barre));
    return probs;
  }

  /* ------------------------------------------------------------- search */

  function searchVoicings(info, tun) {
    var seen = {}, out = [];
    var minNotes = info.quality === '5' ? 2 : 3;
    for (var lo = 0; lo <= 12; lo++) {
      var a = Math.max(1, lo), b = lo === 0 ? 4 : lo + (lo >= 7 ? 4 : 3);
      var opts = [];
      for (var i = 0; i < 6; i++) {
        var o = [-1];
        if (info.allowed[mod(tun[i], 12)]) o.push(0);
        for (var f = a; f <= b; f++) if (info.allowed[mod(tun[i] + f, 12)]) o.push(f);
        opts.push(o);
      }
      var cur = [];
      (function rec(i, bassM) {
        if (i === 6) {
          var key = cur.join(',');
          if (seen[key]) return;
          seen[key] = true;
          var frets = cur.slice();
          if (frets.filter(function (x) { return x >= 0; }).length < minNotes) return;
          if (checkNotes(frets, info, tun).length) return;
          var first = -1, last = -1, inner = 0;
          for (var k = 0; k < 6; k++) if (frets[k] >= 0) { if (first < 0) first = k; last = k; }
          for (k = first; k <= last; k++) if (frets[k] < 0) inner++;
          if (inner > 1) return;
          var fing = fingerFrets(frets);
          if (!fing) return;
          out.push({ frets: frets, fing: fing, score: difficulty(frets, fing.cost, info.quality) });
          return;
        }
        for (var j = 0; j < opts[i].length; j++) {
          var fr = opts[i][j];
          if (fr >= 0) {
            var m = tun[i] + fr;
            if (bassM === null && mod(m, 12) !== info.bassPc) continue;   // the lowest played string carries the bass
            if (bassM !== null && m < bassM) continue;
          }
          cur.push(fr);
          rec(i + 1, fr >= 0 && bassM === null ? tun[i] + fr : bassM);
          cur.pop();
        }
      })(0, null);
    }
    return out;
  }

  function genName(frets, fing, quality) {
    var played = [], fretted = [];
    for (var i = 0; i < 6; i++) { if (frets[i] >= 0) played.push(6 - i); if (frets[i] > 0) fretted.push(frets[i]); }
    var mn = fretted.length ? Math.min.apply(null, fretted) : 0, mx = fretted.length ? Math.max.apply(null, fretted) : 0;
    var tags = [];
    var adjacent = played.length && played[0] - played[played.length - 1] === played.length - 1;
    if (quality === '5') tags.push('power');
    if (played.length === 3 && adjacent && quality !== '5') {
      tags.push('triad');
      return { name: 'Triad (strings ' + played.join('-') + ')', tags: tags };
    }
    if (frets.indexOf(0) >= 0 && mx <= 5) { tags.push('open'); return { name: 'Open', tags: tags }; }
    if (fing.barre && fing.barre.finger === 1 && fing.barre.from - fing.barre.to >= 3) { tags.push('barre'); return { name: 'Barre, fret ' + mn, tags: tags }; }
    return { name: mn ? 'Fret ' + mn : 'Open', tags: tags };
  }

  /* ------------------------------------------------------------- voicings() */

  var openByKey = null;
  function openTable() {
    if (openByKey) return openByKey;
    openByKey = {};
    OPEN.forEach(function (row) {
      var info = chordInfo(row[0]);
      if (!info) return;
      (openByKey[info.key] = openByKey[info.key] || []).push(row);
    });
    return openByKey;
  }

  function instantiateShape(sh, info, tun) {
    var rsIdx = 6 - sh.rs;
    var r0 = mod(info.rootPc - tun[rsIdx], 12);
    var tries = [r0, r0 + 12];
    for (var t = 0; t < tries.length; t++) {
      var r = tries[t], frets = [], ok = true;
      for (var i = 0; i < 6; i++) {
        if (sh.o[i] === null) { frets.push(-1); continue; }
        var f = r + sh.o[i];
        if (f < 1) { ok = false; break; }
        frets.push(f);
      }
      if (!ok) continue;
      if (Math.max.apply(null, frets) > 15) return null;
      return frets;
    }
    return null;
  }

  function sameIntervalsAsStandard(tun) {
    for (var i = 1; i < 6; i++) if (tun[i] - tun[i - 1] !== STD[i] - STD[i - 1]) return false;
    return true;
  }
  function transposeSymbol(sym, semis) {
    var c = T().parseChord(sym);
    if (!c) return null;
    var names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    var s = names[mod(c.rootPc + semis, 12)] + c.quality;
    if (c.bassPc !== null && c.bassPc !== undefined) s += '/' + names[mod(c.bassPc + semis, 12)];
    return s;
  }

  var cache = {};
  function computeVoicings(symbol, tun) {
    var info = chordInfo(symbol);
    if (!info) return [];
    var list = [], seen = {};
    function add(v) { var k = v.frets.join(','); if (seen[k]) return false; seen[k] = true; list.push(v); return true; }
    var std = tun.every(function (m, i) { return m === STD[i]; });
    if (!std && sameIntervalsAsStandard(tun)) {
      // e.g. half step down: same shapes, transposed names
      var shift = tun[0] - STD[0];
      var shapeSym = transposeSymbol(symbol, -shift);
      return computeVoicings(shapeSym, STD).map(function (v) {
        var o = Object.assign({}, v, { midis: midisOf(v.frets, tun), symbol: symbol });
        return o;
      });
    }
    var curated = [];
    if (std) {
      (openTable()[info.key] || []).forEach(function (row, k) {
        var frets = parseFrets(row[1]);
        var v = makeVoicing(frets, row[2], row[3], row[4], tun, { symbol: symbol, difficulty: k * 0.01 - 10, source: 'curated' });
        if (add(v)) curated.push(v);
      });
    }
    var ranked = [];
    if (std && !info.slash) {
      SHAPES.forEach(function (sh) {
        if (sh.q !== info.quality) return;
        var frets = instantiateShape(sh, info, tun);
        if (!frets) return;
        var fing = fingerFrets(frets);
        var fingers = sh.fg ? sh.fg : fing ? fing.fingers : null;
        if (!fingers) return;
        var cost = fing ? fing.cost : 3;
        var v = makeVoicing(frets, fingers, sh.name, sh.tags, tun, { symbol: symbol, difficulty: Math.round((difficulty(frets, cost, info.quality) - sh.bonus - SHAPE_BONUS) * 100) / 100, source: 'shape' });
        if (add(v)) ranked.push(v);
      });
    }
    var known = list.slice();
    searchVoicings(info, tun).forEach(function (r) {
      // leave out voicings that are only a known voicing with strings dropped (x3201x next to x32010)
      if (known.some(function (k) { return subVoicing(r.frets, k.frets); })) return;
      var nm = genName(r.frets, r.fing, info.quality);
      var v = makeVoicing(r.frets, r.fing.fingers, nm.name, nm.tags, tun, { symbol: symbol, difficulty: r.score, source: 'search' });
      if (add(v)) ranked.push(v);
    });
    ranked.sort(function (a, b) { return a.difficulty - b.difficulty || a.frets.join(',').localeCompare(b.frets.join(',')); });
    return curated.concat(ranked);
  }

  function cloneV(v) {
    var o = Object.assign({}, v);
    o.frets = v.frets.slice(); o.fingers = v.fingers.slice(); o.tags = v.tags.slice(); o.midis = v.midis.slice();
    o.barres = v.barres.map(function (b) { return Object.assign({}, b); });
    o.barre = v.barre ? Object.assign({}, v.barre) : null;
    return o;
  }

  function voicings(symbol, opts) {
    opts = opts || {};
    if (!symbol || symbol === 'N.C.') return [];
    var tun = tuningOf(opts.tuning);
    var key = String(symbol).trim() + '@' + tun.join(',');
    if (!cache[key]) cache[key] = computeVoicings(String(symbol).trim(), tun);
    var all = cache[key];
    var lim = opts.all ? all.length : (opts.limit || 16);
    return all.slice(0, lim).map(cloneV);
  }
  function pick(symbol, tag, opts) {
    var vs = voicings(symbol, Object.assign({}, opts || {}, { all: true }));
    if (tag) for (var i = 0; i < vs.length; i++) if (vs[i].tags.indexOf(tag) >= 0) return vs[i];
    return vs[0] || null;
  }

  /* ------------------------------------------------------------- names */

  var Q_NAMES = {
    '': 'major', 'm': 'minor', 'dim': 'diminished', 'aug': 'augmented', 'sus2': 'sus 2', 'sus4': 'sus 4', '5': 'power chord',
    '6': 'major 6', 'm6': 'minor 6', '7': 'dominant 7', 'maj7': 'major 7', 'm7': 'minor 7', 'mMaj7': 'minor-major 7',
    'dim7': 'diminished 7', 'm7b5': 'half-diminished (minor 7 flat 5)', '7sus4': '7 sus 4', 'add9': 'add 9', 'madd9': 'minor add 9',
    '9': 'dominant 9', 'maj9': 'major 9', 'm9': 'minor 9', '7b9': '7 flat 9', '7#9': '7 sharp 9', '11': 'dominant 11',
    'm11': 'minor 11', '13': 'dominant 13', 'maj13': 'major 13', '7#11': '7 sharp 11', '6/9': 'six-nine', 'm6/9': 'minor six-nine'
  };
  function name(symbol) {
    var c = T().parseChord(symbol);
    if (!c) return String(symbol || '');
    var s = c.root + ' ' + (Q_NAMES[c.quality] || c.name.toLowerCase());
    if (c.bass) s += ' over ' + c.bass;
    return s;
  }

  /* ------------------------------------------------------------- identify */

  var NICE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var NICE_MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  function identifyAll(frets, tuning, capo) {
    var fr = parseFrets(frets);
    if (!fr) return [];
    var tun = tuningOf(tuning), midis = [];
    for (var i = 0; i < 6; i++) if (fr[i] >= 0) midis.push(tun[i] + (capo || 0) + fr[i]);
    var res = T().detectChord(midis);
    var bassPc = midis.length ? mod(Math.min.apply(null, midis), 12) : 0;
    return res.map(function (r) {
      var rootPc = T().pcOf(r.root);
      var minorish = /^m(?!aj)|^dim/.test(r.quality);
      var nm = (minorish ? NICE_MINOR : NICE)[rootPc] + r.quality;
      if (rootPc !== bassPc) nm += '/' + NICE[bassPc];
      return { symbol: nm, name: name(nm), score: r.score, quality: r.quality };
    });
  }
  function identify(frets, tuning, capo) {
    var all = identifyAll(frets, tuning, capo);
    return all.length ? all[0].symbol : null;
  }

  /* ------------------------------------------------------------- lists */

  var COMMON = ['Em', 'Am', 'C', 'G', 'D', 'E', 'A', 'Dm', 'E7', 'A7', 'D7', 'G7', 'C7', 'B7', 'Am7', 'Em7', 'Dm7',
    'Cmaj7', 'Fmaj7', 'Asus2', 'Asus4', 'Dsus2', 'Dsus4', 'Esus4', 'Cadd9', 'F', 'Bm', 'F#m', 'B', 'Bb', 'C#m',
    'E5', 'A5', 'D5', 'G/B', 'D/F#', 'C/G'];
  var CATEGORIES = [
    { id: 'open', name: 'Open chords', tag: 'open', symbols: ['C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm', 'F'] },
    { id: 'barre', name: 'Barre chords', tag: 'barre', symbols: ['F', 'Bm', 'B', 'Bb', 'F#m', 'F#', 'C#m', 'G#m', 'Cm', 'Gm', 'Fm', 'Bbm', 'C#', 'Eb', 'Ab'] },
    { id: 'power', name: 'Power chords', tag: 'power', symbols: ['E5', 'A5', 'D5', 'G5', 'C5', 'F5', 'B5', 'F#5', 'Bb5'] },
    { id: 'sevenths', name: 'Sevenths', symbols: ['E7', 'A7', 'D7', 'G7', 'C7', 'B7', 'Am7', 'Em7', 'Dm7', 'Bm7', 'Cmaj7', 'Fmaj7', 'Gmaj7', 'Amaj7', 'Dmaj7', 'Emaj7', 'F#m7', 'Bm7b5', 'Bdim7'] },
    { id: 'sus', name: 'Suspended & add', symbols: ['Asus2', 'Asus4', 'Dsus2', 'Dsus4', 'Esus4', 'Esus2', 'Gsus4', 'Csus2', 'Csus4', 'A7sus4', 'E7sus4', 'D7sus4', 'Cadd9', 'Gadd9', 'Aadd9', 'Eadd9'] },
    { id: 'slash', name: 'Slash chords', symbols: ['G/B', 'D/F#', 'C/G', 'C/E', 'C/B', 'Am/G', 'Am/E', 'D/A', 'F/C', 'G/F#', 'E/G#', 'D/C'] },
    { id: 'jazz', name: 'Extended / Jazz', symbols: ['C6', 'G6', 'Am6', 'Dm6', 'E9', 'C9', 'G13', 'A13', 'Cmaj9', 'Am9', 'Em9', 'E7#9', 'A7b9', 'D7b9', 'C6/9', 'Bm7b5', 'Bdim7', 'Caug', 'AmMaj7', 'A11', 'Am11', 'G7#11', 'Cmaj13'] }
  ];

  PA.chordlib = {
    voicings: voicings, pick: pick, name: name, identify: identify, identifyAll: identifyAll,
    parseFrets: parseFrets, formatFrets: formatFrets, fingerFrets: fingerFrets, validate: validate,
    chordInfo: chordInfo, checkFingering: checkFingering, transposeSymbol: transposeSymbol,
    COMMON: COMMON, CATEGORIES: CATEGORIES,
    _internal: { OPEN: OPEN, SHAPES: SHAPES, searchVoicings: searchVoicings, difficulty: difficulty, clearCache: function () { cache = {}; openByKey = null; } }
  };
})();
