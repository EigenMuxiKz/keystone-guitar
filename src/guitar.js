/* Keystone Guitar — fretboard model, GTab parser, chord lanes, strum patterns, score building, tab assignment */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var PA = root.PA = root.PA || {};

  function T() { return PA.theory; }
  function midiOf(n) { return T().parsePitch(n); }

  var TUNINGS = {
    standard: { name: 'Standard (E A D G B E)', notes: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
    dropD: { name: 'Drop D (D A D G B E)', notes: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
    halfDown: { name: 'Half step down (Eb Ab Db Gb Bb Eb)', notes: ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'] },
    fullDown: { name: 'Whole step down (D G C F A D)', notes: ['D2', 'G2', 'C3', 'F3', 'A3', 'D4'] },
    dadgad: { name: 'DADGAD', notes: ['D2', 'A2', 'D3', 'G3', 'A3', 'D4'] },
    openG: { name: 'Open G (D G D G B D)', notes: ['D2', 'G2', 'D3', 'G3', 'B3', 'D4'] },
    openD: { name: 'Open D (D A D F# A D)', notes: ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4'] },
    openE: { name: 'Open E (E B E G# B E)', notes: ['E2', 'B2', 'E3', 'G#3', 'B3', 'E4'] },
    dropC: { name: 'Drop C (C G C F A D)', notes: ['C2', 'G2', 'C3', 'F3', 'A3', 'D4'] }
  };
  var STD = [40, 45, 50, 55, 59, 64];

  /* tuning: id string | array of names | array of midis -> array of 6 midis, low E string first */
  function tuning(t) {
    if (!t) return STD.slice();
    if (typeof t === 'string') {
      var tt = TUNINGS[t];
      return tt ? tt.notes.map(midiOf) : STD.slice();
    }
    if (Array.isArray(t) && t.length === 6) return t.map(function (x) { return typeof x === 'number' ? x : midiOf(x); });
    return STD.slice();
  }
  /* string number (1 = high e .. 6 = low E) -> index into tuning array */
  function sIdx(s) { return 6 - s; }
  function noteAt(s, f, tun, capo) { return tuning(tun)[sIdx(s)] + (capo || 0) + f; }
  function stringName(s, tun) {
    var n = T().midiToName(tuning(tun)[sIdx(s)]).replace(/-?\d+$/, '');
    return s === 1 ? n.toLowerCase() : n;
  }

  /* ---- durations ---- */
  function parseDur(str, tok) {
    var m;
    if ((m = /^(\d+):(\d+)$/.exec(str))) return (+m[1]) / (+m[2]);
    var v = parseFloat(str);
    if (!isFinite(v) || v <= 0 || !/^\d*\.?\d+$/.test(str)) throw new Error('Bad duration in tab token "' + tok + '"');
    return v;
  }

  /* ---- GTab parser ---- */
  var NOTE_RE = /^([1-6]):(x|\d{1,2})([hps])?(?:(b)([123])?|(r))?(v)?(?:@([1-4T]))?(!)?$/;
  function parseTab(str, tun, capo) {
    var tu = tuning(tun); capo = capo || 0;
    var out = [], t = 0, bars = [];
    var toks = String(str || '').replace(/\|/g, ' | ').split(/\s+/).filter(Boolean);
    toks.forEach(function (tok) {
      if (tok === '|') { bars.push(t); return; }
      var slash = tok.lastIndexOf('/');
      if (slash <= 0) throw new Error('Tab token "' + tok + '" needs a duration, like 1:0/1');
      var head = tok.slice(0, slash), d = parseDur(tok.slice(slash + 1), tok);
      var dir = null;
      if (/^[DU](?=[1-6]:)/.test(head)) { dir = head.charAt(0); head = head.slice(1); }
      if (head === 'r') { t += d; return; }
      var parts = head.split('+'), used = {};
      parts.forEach(function (p) {
        var m = NOTE_RE.exec(p);
        if (!m) throw new Error('Bad note "' + p + '" in tab token "' + tok + '"');
        var s = +m[1];
        if (used[s]) throw new Error('String ' + s + ' used twice in tab token "' + tok + '"');
        used[s] = 1;
        var dead = m[2] === 'x', f = dead ? 0 : +m[2];
        if (f > 24) throw new Error('Fret above 24 in tab token "' + tok + '"');
        var bend = m[4] ? (m[5] ? +m[5] : 2) : 0;
        out.push({
          t: t, d: d, s: s, f: dead ? 'x' : f, dead: dead,
          midi: dead ? null : tu[sIdx(s)] + capo + f,
          tech: m[3] || null, bend: bend, release: !!m[6], vib: !!m[7],
          finger: m[8] ? (m[8] === 'T' ? 5 : +m[8]) : null, accent: !!m[9], dir: dir
        });
      });
      t += d;
    });
    out.sort(function (a, b) { return a.t - b.t || b.s - a.s; });
    return { notes: out, totalBeats: Math.round(t * 1e6) / 1e6, bars: bars };
  }

  /* format a note list back to GTab (used by importers) */
  function fmtDur(d) {
    var r = Math.round(d * 1e4) / 1e4;
    var thirds = Math.round(d * 3);
    if (Math.abs(d * 3 - thirds) < 1e-6 && Math.abs(d * 4 - Math.round(d * 4)) > 1e-6) return thirds + ':3';
    return String(r);
  }
  function toTab(notes, opts) {
    opts = opts || {};
    var beatsPerBar = opts.beatsPerBar || 4;
    var groups = {}, times = [];
    notes.forEach(function (n) {
      var k = Math.round(n.t * 1e4) / 1e4;
      if (!groups[k]) { groups[k] = []; times.push(k); }
      groups[k].push(n);
    });
    times.sort(function (a, b) { return a - b; });
    var out = [], t = 0, nextBar = beatsPerBar;
    function emitRest(upto) {
      while (upto - t > 1e-6) {
        var seg = Math.min(upto, nextBar) - t;
        if (seg > 1e-6) { out.push('r/' + fmtDur(seg)); t += seg; }
        if (Math.abs(t - nextBar) < 1e-6) { out.push('|'); nextBar += beatsPerBar; }
      }
    }
    times.forEach(function (tm, i) {
      if (tm < t - 1e-6) return;
      emitRest(tm);
      var g = groups[tm], end = i + 1 < times.length ? times[i + 1] : tm + Math.max.apply(null, g.map(function (n) { return n.d; }));
      var seen = {};
      var notesStr = g.filter(function (n) { if (seen[n.s]) return false; seen[n.s] = 1; return true; })
        .sort(function (a, b) { return b.s - a.s; })
        .map(function (n) { return n.s + ':' + n.f + (n.tech || '') + (n.finger ? '@' + n.finger : ''); }).join('+');
      var d = Math.min(end, nextBar) - tm;
      if (d < 1e-6) d = end - tm;
      out.push(notesStr + '/' + fmtDur(d)); t = tm + d;
      if (Math.abs(t - nextBar) < 1e-6) { out.push('|'); nextBar += beatsPerBar; }
      emitRest(end);
    });
    return out.join(' ').replace(/\s*\|\s*$/, '');
  }

  /* ---- chord lane ---- */
  function parseChordLane(str) {
    var out = [], t = 0;
    String(str || '').replace(/\|/g, ' ').split(/\s+/).filter(Boolean).forEach(function (tok) {
      var slash = tok.lastIndexOf('/');
      if (slash <= 0) throw new Error('Chord token "' + tok + '" needs beats, like G/4');
      var head = tok.slice(0, slash), d = parseDur(tok.slice(slash + 1), tok), voicing = null;
      var at = head.indexOf('@');
      if (at > 0) { voicing = head.slice(at + 1); head = head.slice(0, at); if (/^\d+$/.test(voicing)) voicing = +voicing; }
      if (head !== 'N.C.' && !T().parseChord(head)) throw new Error('Unknown chord "' + head + '"');
      out.push({ t: t, d: d, symbol: head === 'N.C.' ? null : head, voicing: voicing });
      t += d;
    });
    return out;
  }
  function laneBeats(lane) { return lane.reduce(function (a, c) { return Math.max(a, c.t + c.d); }, 0); }

  /* ---- strum patterns ---- */
  function strumEvents(lane, pattern, timeSig) {
    timeSig = timeSig || [4, 4];
    var p = String(pattern || 'D-------').replace(/\s+/g, '');
    var barBeats = timeSig[0] * 4 / timeSig[1];
    var slot = barBeats / p.length;
    var total = laneBeats(lane), out = [];
    for (var bar = 0; bar * barBeats < total - 1e-6; bar++) {
      for (var i = 0; i < p.length; i++) {
        var ch = p.charAt(i).toUpperCase();
        if (ch !== 'D' && ch !== 'U' && ch !== 'X') continue;
        var t = bar * barBeats + i * slot;
        if (t >= total - 1e-6) break;
        var c = null;
        for (var k = 0; k < lane.length; k++) if (t >= lane[k].t - 1e-6 && t < lane[k].t + lane[k].d - 1e-6) { c = lane[k]; break; }
        if (!c || !c.symbol) continue;
        out.push({ t: t, dir: ch === 'X' ? 'D' : ch, mute: ch === 'X', symbol: c.symbol, voicing: c.voicing, slot: i });
      }
    }
    return out;
  }

  /* ---- song -> Score ---- */
  function songToScore(song) {
    var tun = tuning(song.tuning), capo = song.capo || 0;
    var notes = [], total = 0;
    if (song.tab) {
      var p = parseTab(song.tab, tun, capo);
      notes = p.notes; total = p.totalBeats;
    }
    var chords = [], strums = [];
    if (song.chords) {
      chords = parseChordLane(song.chords);
      total = Math.max(total, laneBeats(chords));
      if (song.strum && (song.kind === 'chords' || !song.tab)) strums = strumEvents(chords, song.strum, song.timeSig);
    }
    notes.forEach(function (n) { n.vel = n.accent ? 0.95 : 0.75; });
    return {
      id: song.id, title: song.title, composer: song.composer || '', bpm: song.bpm || 90,
      timeSig: song.timeSig || [4, 4], key: song.key || null, tuning: tun, capo: capo,
      totalBeats: total, notes: notes, chords: chords, strums: strums, kind: song.kind || (song.tab ? 'melody' : 'chords'),
      approximate: !!song.approximate, sections: song.sections || []
    };
  }

  /* ---- tab assignment for imported notes (midi only) ----
     notes: [{t,d,midi,...}] -> same notes with s,f (out.dropped = notes that had to be left out).
     Simultaneous notes (onsets within 0.04 beat) form a group. For each group every string/fret assignment is
     enumerated (one note per string) and filtered to what a hand can actually hold: a 4-fret window (5 above fret 7)
     and a real fingering (four fingers + index barre, via PA.chordlib.fingerFrets when the chord library is loaded).
     Groups that match a chord-library voicing get a bonus, so chords come out in their usual shapes. A Viterbi pass
     then picks the sequence that keeps the hand still, prefers open position (beginners), keeps single-note lines on
     neighbouring strings and avoids cutting off a note that is still ringing on the same string. Groups that cannot
     be played at all lose inner notes (doubled pitch classes first) until they can. */
  function assignFrets(notes, opts) {
    opts = opts || {};
    var tu = tuning(opts.tuning), capo = opts.capo || 0, maxFret = opts.maxFret || 19;
    var lo = tu[0] + capo, hi = tu[5] + capo + maxFret;
    var CL = PA.chordlib && PA.chordlib.fingerFrets ? PA.chordlib : null;
    var src = notes.slice().sort(function (a, b) { return a.t - b.t || a.midi - b.midi; });
    var keep = [], dropped = 0;
    // fold notes out of range by octaves
    src.forEach(function (n) {
      var m = n.midi;
      while (m < lo) m += 12;
      while (m > hi) m -= 12;
      keep.push(Object.assign({}, n, { midi: m, octaveShifted: m !== n.midi }));
    });
    // group by onset (within 0.04 beat)
    var groups = [];
    keep.forEach(function (n) {
      var g = groups[groups.length - 1];
      if (g && Math.abs(n.t - g.t) < 0.04) {
        if (!g.notes.some(function (x) { return x.midi === n.midi; })) g.notes.push(n); else dropped++;
      } else groups.push({ t: n.t, notes: [n] });
    });
    function positions(m) {
      var out = [];
      for (var i = 0; i < 6; i++) { var f = m - tu[i] - capo; if (f >= 0 && f <= maxFret) out.push({ s: 6 - i, f: f }); }
      return out;
    }
    function playable(a) {
      var fr = [], frets = [-1, -1, -1, -1, -1, -1];
      a.forEach(function (p) { frets[6 - p.s] = p.f; if (p.f > 0) fr.push(p.f); });
      if (fr.length < 2) return { frets: frets, cost: 0 };
      var mn = Math.min.apply(null, fr), mx = Math.max.apply(null, fr);
      if (mx - mn > (mn >= 7 ? 4 : 3) + (fr.length === 2 ? 1 : 0)) return null;
      if (fr.length >= 3) {
        if (CL) { var fg = CL.fingerFrets(frets); return fg ? { frets: frets, cost: fg.cost } : null; }
        if (fr.length > 4) return null;
      }
      return { frets: frets, cost: (mx - mn) * 0.4 };
    }
    // chord-library shapes containing exactly these notes
    function shapeKeys(ns) {
      var keys = {};
      if (!CL || ns.length < 3 || !PA.theory || !CL.voicings) return keys;
      var rel = ns.map(function (n) { return n.midi - capo; });
      PA.theory.detectChord(rel).slice(0, 3).forEach(function (c) {
        CL.voicings(c.name, { tuning: tu, limit: 8 }).forEach(function (v, rank) {
          var pos = [], used = {};
          for (var k = 0; k < rel.length; k++) {
            var hit = -1;
            for (var i = 0; i < 6; i++) if (!used[i] && v.frets[i] >= 0 && tu[i] + v.frets[i] === rel[k]) { hit = i; break; }
            if (hit < 0) return;
            used[hit] = 1; pos.push((6 - hit) + ':' + v.frets[hit]);
          }
          var key = pos.join(',');
          var bonus = rank === 0 ? 1.5 : rank < 3 ? 1.0 : 0.6;
          if (!keys[key] || keys[key] < bonus) keys[key] = bonus;
        });
      });
      return keys;
    }
    function options(g) {
      var ns = g.notes.slice().sort(function (a, b) { return a.midi - b.midi; });
      if (ns.length > 6) { dropped += ns.length - 6; ns = thin(ns, 6); }
      var res = [];
      (function rec(i, used, acc) {
        if (res.length > 600) return;
        if (i === ns.length) { res.push(acc.slice()); return; }
        positions(ns[i].midi).forEach(function (p) {
          if (used[p.s]) return;
          used[p.s] = 1; acc.push(p); rec(i + 1, used, acc); acc.pop(); used[p.s] = 0;
        });
      })(0, {}, []);
      var shapes = shapeKeys(ns);
      var opts2 = [];
      res.forEach(function (a) {
        var pl = playable(a);
        if (!pl) return;
        var fr = a.filter(function (p) { return p.f > 0; }).map(function (p) { return p.f; });
        var mn = fr.length ? Math.min.apply(null, fr) : 0, mx = fr.length ? Math.max.apply(null, fr) : 0;
        var opens = a.length - fr.length;
        var cost = pl.cost * 0.5 + mn * 0.07 + (mx > 12 ? (mx - 12) * 0.25 : 0) - opens * (mx <= 5 ? 0.12 : -0.05);
        if (a.length >= 2) {   // strings skipped inside a chord are hard to strum
          var ss = a.map(function (p) { return p.s; }), top = Math.min.apply(null, ss), bot = Math.max.apply(null, ss);
          cost += (bot - top + 1 - a.length) * 0.4;
        }
        var key = a.map(function (p) { return p.s + ':' + p.f; }).join(',');
        if (shapes[key]) cost -= shapes[key];
        opts2.push({ pos: a, center: fr.length ? (mn + mx) / 2 : null, cost: cost, ns: ns, t: g.t });
      });
      if (!opts2.length && ns.length > 1 && !g.compressed) {
        // piano-style spread (low bass + high melody): keep the melody, move the bass and inner notes up by octaves
        // until the chord fits in one hand position, then try again
        g.compressed = true;
        var c = compress(ns);
        if (c) { g.notes = c; return options(g); }
      }
      if (!opts2.length && ns.length > 1) {   // still unplayable together: leave out one inner note and retry
        g.notes = thin(ns, ns.length - 1); dropped++;
        return options(g);
      }
      opts2.sort(function (x, y) { return x.cost - y.cost; });
      return opts2.slice(0, 80);
    }
    function compress(ns) {
      var top = ns[ns.length - 1].midi, b = ns[0].midi, changed = false, out = [], seen = {};
      while (top - b > 19) { b += 12; changed = true; }
      ns.forEach(function (n, k) {
        var m = k === 0 ? b : n.midi;
        if (k > 0 && k < ns.length - 1) { while (m < b) m += 12; while (m > top) m -= 12; }
        if (m < b || seen[m]) return;
        seen[m] = true;
        if (m !== n.midi) changed = true;
        out.push(Object.assign({}, n, { midi: m, octaveShifted: n.octaveShifted || m !== n.midi }));
      });
      out.sort(function (x, y) { return x.midi - y.midi; });
      return changed ? out : null;
    }
    // keep bass and top note; drop inner notes whose pitch class is doubled first, then the inner note nearest the bass;
    // two notes that can never sound together (e.g. E2 + F2, both only on string 6): keep the upper one
    function thin(ns, n) {
      ns = ns.slice();
      if (n < 2 && ns.length === 2) return ns.slice(1);
      while (ns.length > n && ns.length > 2) {
        var pcs = {}, idx = -1;
        ns.forEach(function (x) { pcs[x.midi % 12] = (pcs[x.midi % 12] || 0) + 1; });
        for (var k = 1; k < ns.length - 1; k++) if (pcs[ns[k].midi % 12] > 1) { idx = k; break; }
        if (idx < 0) idx = 1;
        ns.splice(idx, 1);
      }
      return ns;
    }
    var layers = groups.map(options);
    // viterbi
    var prev = null;
    layers.forEach(function (opt) {
      opt.forEach(function (o) {
        if (!prev) { o.acc = o.cost + (o.center === null ? 0 : o.center * 0.08); o.back = -1; return; }
        var best = Infinity, bi = -1;
        prev.forEach(function (p, pi) {
          var move = 0;
          if (o.center !== null && p.handAt !== null) move = Math.abs(o.center - p.handAt);
          var c = p.acc + move * 0.6 + (move > 4 ? 1.5 : 0);
          if (o.pos.length === 1 && p.pos.length === 1) {   // single-note lines: stay on neighbouring strings
            var ds = Math.abs(o.pos[0].s - p.pos[0].s);
            if (ds > 1) c += (ds - 1) * 0.35;
          }
          for (var a = 0; a < p.pos.length; a++) {          // a note still ringing on a string we need is cut off
            var pn = p.ns[a];
            if (pn.t + pn.d > o.t + 0.05) for (var b = 0; b < o.pos.length; b++) if (o.pos[b].s === p.pos[a].s) c += 0.6;
          }
          if (c < best) { best = c; bi = pi; }
        });
        o.acc = best + o.cost; o.back = bi;
      });
      opt.forEach(function (o) {
        var p = prev && o.back >= 0 ? prev[o.back] : null;
        o.handAt = o.center !== null ? o.center : (p ? p.handAt : null);
      });
      if (opt.length) prev = opt;
    });
    var out = [];
    if (prev && prev.length) {
      var bi = 0;
      prev.forEach(function (o, i) { if (o.acc < prev[bi].acc) bi = i; });
      for (var li = layers.length - 1; li >= 0; li--) {
        if (!layers[li].length) continue;
        var o = layers[li][bi];
        o.ns.forEach(function (n, k) { out.push(Object.assign({}, n, { s: o.pos[k].s, f: o.pos[k].f })); });
        bi = o.back;
      }
    }
    out.sort(function (a, b) { return a.t - b.t || b.s - a.s; });
    out.dropped = dropped;
    return out;
  }

  /* all positions of a pitch class / midi on the neck */
  function positionsOf(pcOrMidi, opts) {
    opts = opts || {};
    var tu = tuning(opts.tuning), capo = opts.capo || 0, f0 = opts.from || 0, f1 = opts.to === undefined ? 12 : opts.to;
    var strings = opts.strings || [6, 5, 4, 3, 2, 1], isPc = pcOrMidi < 12, out = [];
    strings.forEach(function (s) {
      for (var f = f0; f <= f1; f++) {
        var m = tu[sIdx(s)] + capo + f;
        if (isPc ? ((m % 12) === pcOrMidi) : m === pcOrMidi) out.push({ s: s, f: f, midi: m });
      }
    });
    return out;
  }

  /* scale box: positions of scale notes between frets lo..hi on all strings */
  function scaleBox(scaleName, lo, hi, opts) {
    opts = opts || {};
    var sc = T().parseScale(scaleName); if (!sc) return [];
    var pcs = sc.intervals.map(function (iv) { return (sc.rootPc + iv) % 12; });
    var tu = tuning(opts.tuning), out = [];
    [6, 5, 4, 3, 2, 1].forEach(function (s) {
      for (var f = lo; f <= hi; f++) {
        var m = tu[sIdx(s)] + f;
        var k = pcs.indexOf(m % 12);
        if (k >= 0) out.push({ s: s, f: f, midi: m, degree: k, root: k === 0 });
      }
    });
    return out;
  }
  /* playable ordered scale run (low to high) inside a box: on each string take notes in order, skip pitches already
     played on a lower string, so the run is strictly rising */
  function scaleRun(scaleName, lo, hi, opts) {
    var box = scaleBox(scaleName, lo, hi, opts), run = [], last = -1;
    [6, 5, 4, 3, 2, 1].forEach(function (s) {
      box.filter(function (p) { return p.s === s; }).sort(function (a, b) { return a.f - b.f; }).forEach(function (p) {
        if (p.midi > last) { run.push(p); last = p.midi; }
      });
    });
    return run;
  }

  PA.guitar = {
    TUNINGS: TUNINGS, STANDARD: STD, tuning: tuning, sIdx: sIdx, noteAt: noteAt, stringName: stringName,
    parseTab: parseTab, toTab: toTab, parseChordLane: parseChordLane, laneBeats: laneBeats, strumEvents: strumEvents,
    songToScore: songToScore, assignFrets: assignFrets, positionsOf: positionsOf, scaleBox: scaleBox, scaleRun: scaleRun,
    parseDur: parseDur
  };
})();
