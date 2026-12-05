/* Keystone Piano — music theory engine (notes, PNote parser, chords, scales, keys) */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});

  var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  function mod(n, m) { return ((n % m) + m) % m; }

  /* ---------- note names ---------- */
  function parsePitch(name) {
    var m = /^([A-Ga-g])(##|bb|#|b|x)?(-?\d)$/.exec(String(name).trim());
    if (!m) return null;
    var acc = m[2] || '';
    var alt = acc === '#' ? 1 : acc === '##' || acc === 'x' ? 2 : acc === 'b' ? -1 : acc === 'bb' ? -2 : 0;
    var midi = (parseInt(m[3], 10) + 1) * 12 + LETTER_PC[m[1].toUpperCase()] + alt;
    return midi;
  }
  function pcOf(name) {
    var m = /^([A-G])(##|bb|#|b)?$/.exec(name);
    if (!m) return null;
    var acc = m[2] || '';
    return mod(LETTER_PC[m[1]] + (acc === '#' ? 1 : acc === '##' ? 2 : acc === 'b' ? -1 : acc === 'bb' ? -2 : 0), 12);
  }
  function midiToName(midi, preferFlats) {
    var pc = mod(midi, 12);
    var oct = Math.floor(midi / 12) - 1;
    return (preferFlats ? FLAT_NAMES : SHARP_NAMES)[pc] + oct;
  }
  function pcName(pc, preferFlats) { return (preferFlats ? FLAT_NAMES : SHARP_NAMES)[mod(pc, 12)]; }
  function midiToFreq(midi, a4) { return (a4 || 440) * Math.pow(2, (midi - 69) / 12); }
  function freqToMidi(f, a4) { return 69 + 12 * Math.log2(f / (a4 || 440)); }
  function isBlack(midi) { return [1, 3, 6, 8, 10].indexOf(mod(midi, 12)) >= 0; }

  /* Spell a midi note with a given letter (for staff placement) */
  function spellWithLetter(midi, letter) {
    var oct = Math.floor(midi / 12) - 1;
    var base = LETTER_PC[letter];
    // choose octave so that the natural letter is closest
    var best = null;
    for (var o = oct - 1; o <= oct + 1; o++) {
      var nat = (o + 1) * 12 + base;
      var alt = midi - nat;
      if (Math.abs(alt) <= 2 && (best === null || Math.abs(alt) < Math.abs(best.alt))) best = { letter: letter, octave: o, alt: alt };
    }
    return best;
  }

  /* ---------- keys ---------- */
  var MAJOR_KEYS = { 'Cb': -7, 'Gb': -6, 'Db': -5, 'Ab': -4, 'Eb': -3, 'Bb': -2, 'F': -1, 'C': 0, 'G': 1, 'D': 2, 'A': 3, 'E': 4, 'B': 5, 'F#': 6, 'C#': 7 };
  var MINOR_KEYS = { 'Ab': -7, 'Eb': -6, 'Bb': -5, 'F': -4, 'C': -3, 'G': -2, 'D': -1, 'A': 0, 'E': 1, 'B': 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7 };
  var SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  var FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

  function parseKey(key) {
    if (!key) return { tonic: 'C', mode: 'major', fifths: 0 };
    var m = /^([A-G](?:#|b)?)\s*(major|minor|maj|min|m)?/i.exec(String(key).trim());
    if (!m) return { tonic: 'C', mode: 'major', fifths: 0 };
    var tonic = m[1].charAt(0).toUpperCase() + m[1].slice(1);
    var minor = m[2] && /^(minor|min|m)$/i.test(m[2]) && m[2] !== 'M';
    var table = minor ? MINOR_KEYS : MAJOR_KEYS;
    var fifths = table[tonic];
    if (fifths === undefined) {
      // enharmonic fallback
      var pc = pcOf(tonic);
      var alt = pcName(pc, tonic.indexOf('#') >= 0 ? true : false);
      fifths = table[alt] !== undefined ? table[alt] : 0;
    }
    return { tonic: tonic, mode: minor ? 'minor' : 'major', fifths: fifths };
  }
  function keySignature(key) {
    var k = typeof key === 'object' ? key : parseKey(key);
    var f = k.fifths || 0;
    var acc = {};
    if (f > 0) SHARP_ORDER.slice(0, f).forEach(function (l) { acc[l] = 1; });
    if (f < 0) FLAT_ORDER.slice(0, -f).forEach(function (l) { acc[l] = -1; });
    return { fifths: f, accidentals: acc };
  }

  /* Spell midi for a key: returns {letter, octave, alt} */
  function spellInKey(midi, key) {
    var ks = keySignature(key);
    var preferFlats = ks.fifths < 0;
    var pc = mod(midi, 12);
    // try each letter whose key-signature-adjusted pitch equals pc
    for (var i = 0; i < 7; i++) {
      var L = LETTERS[i];
      if (mod(LETTER_PC[L] + (ks.accidentals[L] || 0), 12) === pc) {
        var s = spellWithLetter(midi, L);
        if (s) return s;
      }
    }
    // chromatic note: natural, or sharp/flat per key direction
    var nm = (preferFlats ? FLAT_NAMES : SHARP_NAMES)[pc];
    return spellWithLetter(midi, nm.charAt(0));
  }

  /* ---------- PNote parser ---------- */
  function parseDur(s) {
    if (s.indexOf(':') >= 0) {
      var p = s.split(':');
      return parseFloat(p[0]) / parseFloat(p[1]);
    }
    return parseFloat(s);
  }
  function parsePNote(str, hand) {
    var notes = [], events = [], t = 0, errors = [];
    hand = hand || 'R';
    String(str || '').split(/\s+/).forEach(function (tok) {
      if (!tok || tok === '|' || tok === '||') return;
      tok = tok.replace(/\|/g, '');
      if (!tok) return;
      var slash = tok.lastIndexOf('/');
      var pitchPart = slash >= 0 ? tok.slice(0, slash) : tok;
      var dur = slash >= 0 ? parseDur(tok.slice(slash + 1)) : 1;
      if (!(dur > 0)) { errors.push('bad duration: ' + tok); dur = 1; }
      var ev = { t: t, d: dur, midis: [], fingers: [], rest: false, hand: hand };
      if (pitchPart === 'r' || pitchPart === 'R' || pitchPart === '') {
        ev.rest = true;
      } else {
        pitchPart.split('+').forEach(function (p) {
          var fm = /^(.*?)(?:@([1-5]))?$/.exec(p);
          var midi = parsePitch(fm[1]);
          if (midi === null) { errors.push('bad pitch: ' + p); return; }
          var finger = fm[2] ? parseInt(fm[2], 10) : null;
          ev.midis.push(midi); ev.fingers.push(finger);
          notes.push({ midi: midi, t: t, d: dur, hand: hand, finger: finger, vel: 0.8 });
        });
        if (!ev.midis.length) ev.rest = true;
      }
      events.push(ev);
      t += dur;
    });
    return { notes: notes, events: events, totalBeats: round6(t), errors: errors };
  }
  function round6(x) { return Math.round(x * 1e6) / 1e6; }

  function sortNotes(notes) {
    notes.sort(function (a, b) { return a.t - b.t || a.midi - b.midi; });
    return notes;
  }

  function songToScore(song) {
    var rh = parsePNote(song.rh || song.notes || '', 'R');
    var lh = parsePNote(song.lh || '', 'L');
    var notes = sortNotes(rh.notes.concat(lh.notes));
    return {
      id: song.id, title: song.title || 'Untitled', composer: song.composer || '',
      bpm: song.bpm || 90, timeSig: song.timeSig || [4, 4], key: song.key || 'C major',
      totalBeats: Math.max(rh.totalBeats, lh.totalBeats),
      pickup: song.pickup || 0,
      notes: notes,
      voices: { R: rh.events, L: lh.events },
      errors: rh.errors.concat(lh.errors)
    };
  }

  /* Build staff events from raw notes (for imported scores) */
  var DURS = [4, 3, 2, 1.5, 1, 0.75, 2 / 3, 0.5, 0.375, 1 / 3, 0.25, 0.125];
  function quantDur(d) {
    var best = DURS[0], be = Infinity;
    for (var i = 0; i < DURS.length; i++) { var e = Math.abs(DURS[i] - d); if (e < be) { be = e; best = DURS[i]; } }
    return best;
  }
  function scoreVoices(score) {
    if (score.voices) return score.voices;
    var out = { R: [], L: [] };
    ['R', 'L'].forEach(function (h) {
      var ns = score.notes.filter(function (n) { return n.hand === h; });
      var groups = [];
      ns.forEach(function (n) {
        var g = groups[groups.length - 1];
        if (g && Math.abs(g.t - n.t) < 0.02) { g.midis.push(n.midi); g.fingers.push(n.finger || null); g.d = Math.min(g.d, n.d); }
        else groups.push({ t: n.t, d: n.d, midis: [n.midi], fingers: [n.finger || null], rest: false, hand: h });
      });
      var t = 0;
      groups.forEach(function (g, i) {
        if (g.t - t > 0.12) out[h].push({ t: t, d: g.t - t, midis: [], fingers: [], rest: true, hand: h });
        var next = groups[i + 1];
        if (next && g.t + g.d > next.t) g.d = next.t - g.t;
        g.d = Math.max(0.125, g.d);
        out[h].push(g);
        t = g.t + g.d;
      });
    });
    score.voices = out;
    return out;
  }

  /* ---------- intervals ---------- */
  var INTERVALS = [
    { id: 'P1', semis: 0, name: 'Unison' }, { id: 'm2', semis: 1, name: 'Minor 2nd' }, { id: 'M2', semis: 2, name: 'Major 2nd' },
    { id: 'm3', semis: 3, name: 'Minor 3rd' }, { id: 'M3', semis: 4, name: 'Major 3rd' }, { id: 'P4', semis: 5, name: 'Perfect 4th' },
    { id: 'TT', semis: 6, name: 'Tritone' }, { id: 'P5', semis: 7, name: 'Perfect 5th' }, { id: 'm6', semis: 8, name: 'Minor 6th' },
    { id: 'M6', semis: 9, name: 'Major 6th' }, { id: 'm7', semis: 10, name: 'Minor 7th' }, { id: 'M7', semis: 11, name: 'Major 7th' },
    { id: 'P8', semis: 12, name: 'Octave' }
  ];
  var INTERVAL_BY_ID = {};
  INTERVALS.forEach(function (i) { INTERVAL_BY_ID[i.id] = i; });
  var DEGREE_NAMES = { 0: 'R', 1: 'b9', 2: '9', 3: 'b3', 4: '3', 5: '4', 6: 'b5', 7: '5', 8: '#5', 9: '6', 10: 'b7', 11: '7', 13: 'b9', 14: '9', 15: '#9', 17: '11', 18: '#11', 21: '13' };

  /* ---------- chords ---------- */
  var CHORDS = [
    { q: '', name: 'Major', iv: [0, 4, 7] },
    { q: 'm', name: 'Minor', iv: [0, 3, 7] },
    { q: 'dim', name: 'Diminished', iv: [0, 3, 6] },
    { q: 'aug', name: 'Augmented', iv: [0, 4, 8] },
    { q: 'sus2', name: 'Suspended 2nd', iv: [0, 2, 7] },
    { q: 'sus4', name: 'Suspended 4th', iv: [0, 5, 7] },
    { q: '5', name: 'Power chord', iv: [0, 7] },
    { q: '6', name: 'Major 6th', iv: [0, 4, 7, 9] },
    { q: 'm6', name: 'Minor 6th', iv: [0, 3, 7, 9] },
    { q: '7', name: 'Dominant 7th', iv: [0, 4, 7, 10] },
    { q: 'maj7', name: 'Major 7th', iv: [0, 4, 7, 11] },
    { q: 'm7', name: 'Minor 7th', iv: [0, 3, 7, 10] },
    { q: 'mMaj7', name: 'Minor-major 7th', iv: [0, 3, 7, 11] },
    { q: 'dim7', name: 'Diminished 7th', iv: [0, 3, 6, 9] },
    { q: 'm7b5', name: 'Half-diminished', iv: [0, 3, 6, 10] },
    { q: '7sus4', name: 'Dominant 7th sus4', iv: [0, 5, 7, 10] },
    { q: 'add9', name: 'Added 9th', iv: [0, 4, 7, 14] },
    { q: 'madd9', name: 'Minor added 9th', iv: [0, 3, 7, 14] },
    { q: '9', name: 'Dominant 9th', iv: [0, 4, 7, 10, 14] },
    { q: 'maj9', name: 'Major 9th', iv: [0, 4, 7, 11, 14] },
    { q: 'm9', name: 'Minor 9th', iv: [0, 3, 7, 10, 14] },
    { q: '7b9', name: 'Dominant 7th flat 9', iv: [0, 4, 7, 10, 13] },
    { q: '7#9', name: 'Dominant 7th sharp 9', iv: [0, 4, 7, 10, 15] },
    { q: '11', name: 'Dominant 11th', iv: [0, 4, 7, 10, 14, 17] },
    { q: 'm11', name: 'Minor 11th', iv: [0, 3, 7, 10, 14, 17] },
    { q: '13', name: 'Dominant 13th', iv: [0, 4, 7, 10, 14, 21] },
    { q: 'maj13', name: 'Major 13th', iv: [0, 4, 7, 11, 14, 21] },
    { q: '7#11', name: 'Dominant 7th sharp 11', iv: [0, 4, 7, 10, 18] },
    { q: '6/9', name: 'Six-nine', iv: [0, 4, 7, 9, 14] }
  ];
  var CHORD_BY_Q = {};
  CHORDS.forEach(function (c) { CHORD_BY_Q[c.q] = c; });
  var Q_ALIASES = { 'M': '', 'maj': '', 'min': 'm', '-': 'm', 'M7': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', 'min7': 'm7', '-7': 'm7', 'ø': 'm7b5', 'ø7': 'm7b5', '°': 'dim', 'o': 'dim', '°7': 'dim7', 'o7': 'dim7', '+': 'aug', 'sus': 'sus4', 'dom7': '7', 'mM7': 'mMaj7', 'm(maj7)': 'mMaj7', 'add2': 'add9', '69': '6/9' };

  function parseChord(sym) {
    var s = String(sym || '').trim();
    var m = /^([A-G](?:#|b)?)(.*)$/.exec(s);
    if (!m) return null;
    var root = m[1], rest = m[2], bass = null;
    if (/^m?6\/9/.test(rest)) {
      // 6/9 keeps its slash
      var after = rest.replace(/^m?6\/9/, '');
      var q69 = rest.slice(0, rest.length - after.length);
      if (after.charAt(0) === '/') bass = after.slice(1);
      rest = q69;
    } else {
      var si = rest.indexOf('/');
      if (si >= 0) { bass = rest.slice(si + 1); rest = rest.slice(0, si); }
    }
    if (Q_ALIASES[rest] !== undefined) rest = Q_ALIASES[rest];
    var def = CHORD_BY_Q[rest];
    if (!def && rest === 'm6/9') def = { q: 'm6/9', name: 'Minor six-nine', iv: [0, 3, 7, 9, 14] };
    if (!def) return null;
    var rootPc = pcOf(root);
    var bassPc = bass ? pcOf(bass) : null;
    if (bass && bassPc === null) return null;
    return { symbol: s, root: root, rootPc: rootPc, quality: def.q, name: def.name, intervals: def.iv.slice(), bass: bass, bassPc: bassPc };
  }

  /* Returns sorted midi array. opts: {octave:4, inversion:0, root position at octave} */
  function chordNotes(sym, opts) {
    opts = opts || {};
    var c = typeof sym === 'object' ? sym : parseChord(sym);
    if (!c) return [];
    var oct = opts.octave === undefined ? 4 : opts.octave;
    var rootMidi = (oct + 1) * 12 + c.rootPc;
    var notes = c.intervals.map(function (i) { return rootMidi + i; });
    var inv = opts.inversion || 0;
    // inversions only rotate chord tones within the first octave set (simple tones)
    for (var k = 0; k < inv && k < notes.length - 1; k++) {
      var low = notes.shift();
      var up = low + 12;
      while (up <= notes[notes.length - 1] - 12) up += 12;
      notes.push(up);
      notes.sort(function (a, b) { return a - b; });
    }
    if (c.bassPc !== null && c.bassPc !== undefined) {
      var b = (oct) * 12 + c.bassPc; // octave below
      while (b >= notes[0]) b -= 12;
      if (notes.map(function (n) { return mod(n, 12); }).indexOf(c.bassPc) < 0 || true) notes.unshift(b);
    }
    return notes;
  }
  function chordPcs(sym) {
    var c = typeof sym === 'object' ? sym : parseChord(sym);
    if (!c) return [];
    var set = {};
    c.intervals.forEach(function (i) { set[mod(c.rootPc + i, 12)] = 1; });
    if (c.bassPc !== null && c.bassPc !== undefined) set[c.bassPc] = 1;
    return Object.keys(set).map(Number);
  }
  /* note names of a chord, spelled sensibly */
  function chordNoteNames(sym) {
    var c = typeof sym === 'object' ? sym : parseChord(sym);
    if (!c) return [];
    var flats = /b/.test(c.root) || ['F'].indexOf(c.root) >= 0 || (/^m|dim|m7b5/.test(c.quality) && ['C', 'G', 'D'].indexOf(c.root) >= 0);
    return spellChordTones(c, flats);
  }
  var DEG_LETTER_STEP = { 0: 0, 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4, 9: 5, 10: 6, 11: 6, 13: 1, 14: 1, 15: 1, 17: 3, 18: 3, 21: 5 };
  function spellChordTones(c, flats) {
    var rootLetter = c.root.charAt(0);
    var li = LETTERS.indexOf(rootLetter);
    var names = c.intervals.map(function (iv) {
      var step = DEG_LETTER_STEP[iv];
      if (c.quality === 'dim7' && iv === 9) step = 6; // bb7
      if (c.quality === 'aug' && iv === 8) step = 4;
      if ((c.quality === '6' || c.quality === 'm6' || c.quality === '6/9') && iv === 9) step = 5;
      if (step === undefined) return pcName(c.rootPc + iv, flats);
      var L = LETTERS[(li + step) % 7];
      var target = mod(c.rootPc + iv, 12);
      var alt = mod(target - LETTER_PC[L] + 6, 12) - 6;
      if (Math.abs(alt) > 2) return pcName(target, flats);
      return L + (alt === 1 ? '#' : alt === 2 ? '##' : alt === -1 ? 'b' : alt === -2 ? 'bb' : '');
    });
    if (c.bass) names.unshift(c.bass);
    return names;
  }

  /* Simple fingering suggestion for a chord voicing */
  function chordFingering(midis, hand) {
    var n = midis.length;
    var map = { 1: [1], 2: [1, 5], 3: [1, 3, 5], 4: [1, 2, 3, 5], 5: [1, 2, 3, 4, 5] };
    var f = (map[n] || map[5]).slice(0, n);
    if (n === 3) {
      var s1 = midis[1] - midis[0], s2 = midis[2] - midis[1];
      if (hand === 'L') return s1 >= 5 ? [5, 2, 1] : [5, 3, 1];
      return s2 >= 5 ? [1, 2, 5] : [1, 3, 5];
    }
    if (n === 4 && hand !== 'L') {
      var top = midis[3] - midis[2];
      if (top >= 3 && midis[1] - midis[0] >= 3) f = [1, 2, 3, 5];
    }
    return hand === 'L' ? f.slice().reverse() : f;
  }

  /* Chord detection from midi notes */
  function detectChord(midis, preferFlats) {
    if (!midis || midis.length < 2) return [];
    var sorted = midis.slice().sort(function (a, b) { return a - b; });
    var bassPc = mod(sorted[0], 12);
    var pcs = {};
    sorted.forEach(function (m) { pcs[mod(m, 12)] = 1; });
    var pcList = Object.keys(pcs).map(Number);
    if (pcList.length < 2) return [];
    var results = [];
    for (var r = 0; r < 12; r++) {
      if (!pcs[r]) continue;
      CHORDS.forEach(function (c) {
        var tones = {};
        c.iv.forEach(function (i) { tones[mod(i, 12)] = 1; });
        var toneList = Object.keys(tones).map(Number);
        var rel = pcList.map(function (p) { return mod(p - r, 12); });
        var extra = rel.filter(function (x) { return !tones[x]; }).length;
        var missing = toneList.filter(function (x) { return rel.indexOf(x) < 0; });
        // allow omitting the 5th in 4+ note chords
        var allowedMissing = missing.filter(function (x) { return !(x === 7 && toneList.length >= 4); });
        if (extra === 0 && allowedMissing.length === 0) {
          var score = 10 - missing.length * 2 - toneList.length * 0.3;
          if (r === bassPc) score += 3;
          if (c.q === '5' && pcList.length > 2) return;
          var name = pcName(r, preferFlats) + c.q;
          if (r !== bassPc) name += '/' + pcName(bassPc, preferFlats);
          var inv = 0;
          if (r !== bassPc) {
            var bi = mod(bassPc - r, 12);
            inv = bi === 3 || bi === 4 ? 1 : bi === 7 || bi === 6 || bi === 8 ? 2 : bi === 10 || bi === 11 || bi === 9 ? 3 : 0;
          }
          results.push({ name: name, root: pcName(r, preferFlats), quality: c.q, qualityName: c.name, inversion: inv, score: score });
        }
      });
    }
    results.sort(function (a, b) { return b.score - a.score; });
    return results;
  }

  /* ---------- scales ---------- */
  var SCALES = {
    'major': [0, 2, 4, 5, 7, 9, 11],
    'natural minor': [0, 2, 3, 5, 7, 8, 10],
    'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
    'melodic minor': [0, 2, 3, 5, 7, 9, 11],
    'major pentatonic': [0, 2, 4, 7, 9],
    'minor pentatonic': [0, 3, 5, 7, 10],
    'blues': [0, 3, 5, 6, 7, 10],
    'dorian': [0, 2, 3, 5, 7, 9, 10],
    'phrygian': [0, 1, 3, 5, 7, 8, 10],
    'lydian': [0, 2, 4, 6, 7, 9, 11],
    'mixolydian': [0, 2, 4, 5, 7, 9, 10],
    'locrian': [0, 1, 3, 5, 6, 8, 10],
    'whole tone': [0, 2, 4, 6, 8, 10],
    'chromatic': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  };
  var SCALE_ALIASES = { 'minor': 'natural minor', 'aeolian': 'natural minor', 'ionian': 'major', 'pentatonic': 'major pentatonic', 'minor blues': 'blues' };
  function parseScale(str) {
    var m = /^([A-G](?:#|b)?)\s+(.+)$/.exec(String(str || '').trim());
    if (!m) return null;
    var nm = m[2].toLowerCase().trim();
    if (SCALE_ALIASES[nm]) nm = SCALE_ALIASES[nm];
    if (!SCALES[nm]) return null;
    return { root: m[1], rootPc: pcOf(m[1]), name: nm, intervals: SCALES[nm].slice(), label: m[1] + ' ' + nm };
  }
  /* midi notes of a scale from a starting octave */
  function scaleNotes(str, opts) {
    opts = opts || {};
    var s = typeof str === 'object' ? str : parseScale(str);
    if (!s) return [];
    var octs = opts.octaves || 1;
    var start = ((opts.octave === undefined ? 4 : opts.octave) + 1) * 12 + s.rootPc;
    var out = [];
    for (var o = 0; o < octs; o++) s.intervals.forEach(function (i) { out.push(start + o * 12 + i); });
    out.push(start + octs * 12);
    if (opts.direction === 'updown') {
      var down = out.slice(0, -1).reverse();
      out = out.concat(down);
    }
    return out;
  }
  function scaleNoteNames(str) {
    var s = typeof str === 'object' ? str : parseScale(str);
    if (!s) return [];
    var flats = /b/.test(s.root) || s.root === 'F' || (/minor|dorian|phrygian|locrian|blues/.test(s.name) && ['C', 'G', 'D', 'F'].indexOf(s.root) >= 0);
    if (s.intervals.length === 7) {
      var li = LETTERS.indexOf(s.root.charAt(0));
      return s.intervals.map(function (iv, i) {
        var L = LETTERS[(li + i) % 7];
        var alt = mod(s.rootPc + iv - LETTER_PC[L] + 6, 12) - 6;
        if (Math.abs(alt) > 2) return pcName(s.rootPc + iv, flats);
        return L + (alt === 1 ? '#' : alt === 2 ? '##' : alt === -1 ? 'b' : alt === -2 ? 'bb' : '');
      });
    }
    return s.intervals.map(function (iv) { return pcName(s.rootPc + iv, flats); });
  }
  /* Standard fingering for major/minor scales, one octave (RH, LH) */
  function scaleFingering(str, hand, octaves) {
    var s = typeof str === 'object' ? str : parseScale(str);
    octaves = octaves || 1;
    if (!s) return [];
    var n = s.intervals.length;
    var special = {
      R: { 'F': [1, 2, 3, 4, 1, 2, 3, 4], 'Bb': [4, 1, 2, 3, 1, 2, 3, 4], 'Eb': [3, 1, 2, 3, 4, 1, 2, 3], 'Ab': [3, 4, 1, 2, 3, 1, 2, 3], 'Db': [2, 3, 1, 2, 3, 4, 1, 2], 'C#': [2, 3, 1, 2, 3, 4, 1, 2], 'F#': [2, 3, 4, 1, 2, 3, 1, 2], 'Gb': [2, 3, 4, 1, 2, 3, 1, 2], 'B': [1, 2, 3, 1, 2, 3, 4, 5] },
      L: { 'B': [4, 3, 2, 1, 4, 3, 2, 1], 'Bb': [3, 2, 1, 4, 3, 2, 1, 2], 'Eb': [3, 2, 1, 4, 3, 2, 1, 2], 'Ab': [3, 2, 1, 4, 3, 2, 1, 2], 'Db': [3, 2, 1, 4, 3, 2, 1, 2], 'F#': [4, 3, 2, 1, 3, 2, 1, 2], 'Gb': [4, 3, 2, 1, 3, 2, 1, 2] }
    };
    if (n === 7 && (s.name === 'major' || /minor/.test(s.name))) {
      var base = (special[hand] || {})[s.root] || (hand === 'L' ? [5, 4, 3, 2, 1, 3, 2, 1] : [1, 2, 3, 1, 2, 3, 4, 5]);
      var out = [];
      for (var o = 0; o < octaves; o++) {
        var seg = base.slice(0, 7);
        // LH crossing into the next octave: thumb if the octave ended on the thumb, else restart the pattern
        if (hand === 'L' && o > 0) seg[0] = base[7] === 1 ? 1 : base[0];
        out = out.concat(seg);
      }
      var last = hand === 'L' ? (base[7] === 1 ? 1 : base[7]) : base[7];
      out.push(last);
      return out;
    }
    if (n === 5) {
      var pent = hand === 'L' ? [5, 4, 3, 2, 1] : [1, 2, 3, 1, 2];
      var o2 = [];
      for (var k = 0; k < octaves; k++) o2 = o2.concat(pent);
      o2.push(hand === 'L' ? 1 : 3);
      return o2;
    }
    return [];
  }

  /* diatonic chords of a key: [{degree:'I', symbol:'C'}...] */
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  function diatonicChords(key, sevenths) {
    var k = typeof key === 'object' ? key : parseKey(key);
    var scaleName = k.mode === 'minor' ? 'natural minor' : 'major';
    var sc = parseScale(k.tonic + ' ' + scaleName);
    var names = scaleNoteNames(sc);
    var iv = sc.intervals;
    return iv.map(function (_, i) {
      var third = mod(iv[(i + 2) % 7] - iv[i], 12);
      var fifth = mod(iv[(i + 4) % 7] - iv[i], 12);
      var sev = mod(iv[(i + 6) % 7] - iv[i], 12);
      var q = third === 4 ? (fifth === 8 ? 'aug' : '') : fifth === 6 ? 'dim' : 'm';
      if (sevenths) {
        if (q === '') q = sev === 11 ? 'maj7' : '7';
        else if (q === 'm') q = sev === 10 ? 'm7' : 'mMaj7';
        else if (q === 'dim') q = sev === 10 ? 'm7b5' : 'dim7';
      }
      var r = ROMAN[i];
      var numeral = (q === '' || q === 'maj7' || q === '7' || q === 'aug') ? r : r.toLowerCase();
      if (q === 'dim' || q === 'dim7') numeral += '°';
      if (q === 'm7b5') numeral += 'ø';
      return { degree: numeral, symbol: names[i] + q, root: names[i] };
    });
  }

  var PROGRESSIONS = [
    { id: 'pop', name: 'Pop anthem', degrees: [0, 4, 5, 3], label: 'I – V – vi – IV' },
    { id: 'fifties', name: 'Fifties', degrees: [0, 5, 3, 4], label: 'I – vi – IV – V' },
    { id: 'blues12', name: '12-bar blues', degrees: [0, 0, 0, 0, 3, 3, 0, 0, 4, 3, 0, 4], label: 'I I I I – IV IV I I – V IV I V', dom7: true },
    { id: 'jazz', name: 'Jazz ii–V–I', degrees: [1, 4, 0, 0], label: 'ii7 – V7 – Imaj7', sevenths: true },
    { id: 'canon', name: 'Canon-style', degrees: [0, 4, 5, 2, 3, 0, 3, 4], label: 'I V vi iii IV I IV V' },
    { id: 'sad', name: 'Melancholy', degrees: [5, 3, 0, 4], label: 'vi – IV – I – V' },
    { id: 'plagal', name: 'Gospel close', degrees: [0, 3, 0, 3, 0], label: 'I – IV – I – IV – I' },
    { id: 'circle', name: 'Circle of fifths', degrees: [0, 3, 6, 2, 5, 1, 4, 0], label: 'I IV vii° iii vi ii V I' }
  ];
  function progressionChords(prog, key) {
    var p = typeof prog === 'object' ? prog : PROGRESSIONS.filter(function (x) { return x.id === prog; })[0];
    var dc = diatonicChords(key, p.sevenths);
    return p.degrees.map(function (d) {
      var c = dc[d];
      if (p.dom7) return { degree: c.degree + '7', symbol: c.root + '7' };
      return c;
    });
  }

  /* circle of fifths */
  var CIRCLE = [
    { major: 'C', minor: 'Am', fifths: 0 }, { major: 'G', minor: 'Em', fifths: 1 }, { major: 'D', minor: 'Bm', fifths: 2 },
    { major: 'A', minor: 'F#m', fifths: 3 }, { major: 'E', minor: 'C#m', fifths: 4 }, { major: 'B', minor: 'G#m', fifths: 5 },
    { major: 'F#', minor: 'D#m', fifths: 6, alt: 'Gb' }, { major: 'Db', minor: 'Bbm', fifths: -5, alt: 'C#' },
    { major: 'Ab', minor: 'Fm', fifths: -4 }, { major: 'Eb', minor: 'Cm', fifths: -3 }, { major: 'Bb', minor: 'Gm', fifths: -2 },
    { major: 'F', minor: 'Dm', fifths: -1 }
  ];

  PA.theory = {
    LETTERS: LETTERS, SHARP_NAMES: SHARP_NAMES, FLAT_NAMES: FLAT_NAMES, LETTER_PC: LETTER_PC,
    mod: mod, parsePitch: parsePitch, pcOf: pcOf, midiToName: midiToName, pcName: pcName,
    midiToFreq: midiToFreq, freqToMidi: freqToMidi, isBlack: isBlack,
    parseKey: parseKey, keySignature: keySignature, spellInKey: spellInKey, spellWithLetter: spellWithLetter,
    parsePNote: parsePNote, songToScore: songToScore, scoreVoices: scoreVoices, sortNotes: sortNotes, quantDur: quantDur,
    INTERVALS: INTERVALS, INTERVAL_BY_ID: INTERVAL_BY_ID, DEGREE_NAMES: DEGREE_NAMES,
    CHORDS: CHORDS, parseChord: parseChord, chordNotes: chordNotes, chordPcs: chordPcs, chordNoteNames: chordNoteNames,
    chordFingering: chordFingering, detectChord: detectChord,
    SCALES: SCALES, parseScale: parseScale, scaleNotes: scaleNotes, scaleNoteNames: scaleNoteNames, scaleFingering: scaleFingering,
    diatonicChords: diatonicChords, PROGRESSIONS: PROGRESSIONS, progressionChords: progressionChords, CIRCLE: CIRCLE
  };
})();
