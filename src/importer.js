/*
 * Keystone Guitar — song importer (src/importer.js) -> PA.importer
 *
 * Every importer returns a guitar Score (SPEC "Normalized score"):
 *   { title, composer, bpm, timeSig, key, tuning:[midi x6], capo, totalBeats,
 *     notes:[{t,d,s,f,dead,midi,tech,bend,release,vib,finger,accent,dir,vel}], chords:[{t,d,symbol,voicing}],
 *     strums:[{t,dir,symbol,mute}], approximate, approximateRhythm, warnings:[...], source, kind, ... }
 *
 * PA.importer.fromMidi(arrayBuffer, fileName, {parts, tuning, capo})  -> Score   (guitar tracks if any, else all melodic tracks)
 * PA.importer.midiParts(arrayBuffer)                  -> [{id, name, program, instrument, channel, isGuitar, isDrums, notes}]
 * PA.importer.fromMusicXML(xmlString, fileName)       -> Score   (uses <technical><string>/<fret> when present, reads <harmony>)
 * PA.importer.fromTabText(text, {fileName, bpm, timeSig}) -> Score  (plain-text ASCII tab, rhythm inferred from spacing)
 * PA.importer.fromChordSheet(text, {fileName, bpm, strum}) -> Score (chords over lyrics, or ChordPro [G] inline chords)
 * PA.importer.fromText(text, opts)                    -> Score   (pasted text: tab, chord sheet, GTab or MusicXML)
 * await PA.importer.fromFile(file, {onProgress})      -> Score   (.mid .midi .kar .musicxml .xml .mxl, audio, .txt .tab .crd .chopro .pro)
 * await PA.importer.fromAudio(file, {onProgress})     -> Score   (approximate transcription, score.approximate = true)
 * PA.importer.toSong(score)                           -> song object (GTab `tab`, chord lane `chords`) for PA.guitar.songToScore
 * PA.importer.audioEngineInfo()                       -> { engine: 'basic-pitch'|'builtin', ready, modelUrl, backend, ... }
 *
 * Audio transcription engine
 * --------------------------
 * Primary: Spotify "Basic Pitch" (https://github.com/spotify/basic-pitch-ts, npm @spotify/basic-pitch@1.0.1,
 * Apache-2.0). The npm package ships no browser/UMD bundle (only CJS/ESM that import '@tensorflow/tfjs' and
 * '@tonejs/midi'), so its pre-processing (22050 Hz mono, 2 s windows of 43844 samples with 30 overlapping frames)
 * and note post-processing (outputToNotesPoly, getInferredOnsets, argRelMax, noteFramesToTime) are re-implemented
 * below on typed arrays.
 *   Portions ported from basic-pitch-ts: Copyright 2022 Spotify AB, Licensed under the Apache License,
 *   Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Changes: typed arrays, an equivalent but faster
 *   "melodia trick" loop, exact window-hop time mapping, tunable thresholds, flat onset peaks kept, and defaults
 *   re-tuned for guitar (config.bp / config.cleanBp below; test/importer/tune-audio.js measures them).
 * Model files (TF.js graph model converted by Spotify; 174.5 kB JSON + 742.4 kB weights), shipped next to
 * index.html: models/basic-pitch/model.json + models/basic-pitch/weights.json (weights base64-encoded). Pages opened
 * from disk (file://) can't fetch relative files, so they fall back to the same model on cdn.jsdelivr.net (MODEL_CDN_URL).
 *
 * TensorFlow.js: tested with @tensorflow/tfjs 4.22.0, UMD build dist/tf.min.js (PA.importer.TFJS_URL, loaded with
 * Subresource Integrity). It is injected as a <script> tag lazily, only when the user imports an audio file.
 *
 * Fallback: a built-in, dependency-free polyphonic transcriber (log-frequency STFT, harmonic-sum pitch salience
 * with iterative harmonic cancellation, per-pitch spectral-flux onsets, same note tracker as Basic Pitch).
 *
 * After transcription / parsing, midi-only notes become tab with PA.guitar.assignFrets (open position preferred,
 * chord-library shapes, no impossible stretches); notes outside the guitar's range are folded by octaves and
 * piano-style chords are thinned to six notes (bass + melody + chord tones). Every such change is reported in
 * score.warnings.
 *
 * Tests: test/importer/ (node test/importer/run.js).
 */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var PA = root.PA = root.PA || {};
  var window = root; // browser globals used below (tf, AudioContext, ...) resolve on globalThis under Node tests

  var TFJS_VERSION = '4.22.0';
  var TFJS_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@' + TFJS_VERSION + '/dist/tf.min.js';
  // SHA-384 of tf.min.js from the npm tarball (jsDelivr/unpkg serve npm files byte-for-byte).
  var TFJS_SRI = 'sha384-vE8hbVJ4lezako5rlvE7bY0BVzWlFhZncPlckrqNwcUQpVtgbENTgZ8TBbnPjZre';
  var TFJS_URLS = [TFJS_URL, 'https://unpkg.com/@tensorflow/tfjs@' + TFJS_VERSION + '/dist/tf.min.js'];
  var BASIC_PITCH_VERSION = '1.0.1';
  var MODEL_LOCAL_URL = 'models/basic-pitch/model.json';
  var MODEL_CDN_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@' + BASIC_PITCH_VERSION + '/model/model.json';

  var LOW = 21, HIGH = 108;   // piano range: the transcription model's 88 output pitches

  /* ------------------------------------------------------------------ helpers */

  function fail(msg) { throw new Error(msg); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function r6(x) { return Math.round(x * 1e6) / 1e6; }
  function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms || 0); }); }

  function toBytes(buf) {
    if (buf instanceof Uint8Array) return buf;
    if (buf instanceof ArrayBuffer) return new Uint8Array(buf);
    if (buf && buf.buffer instanceof ArrayBuffer) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    return null;
  }

  function clampMidi(m) {
    m = Math.round(m);
    while (m < LOW) m += 12;
    while (m > HIGH) m -= 12;
    return m;
  }

  function titleFromFileName(fileName) {
    if (!fileName) return 'Imported song';
    var s = String(fileName).replace(/^.*[\\\/]/, '').replace(/\.[a-z0-9]{1,8}$/i, '');
    s = s.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    return s || 'Imported song';
  }

  var MAJOR_KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
  var MINOR_KEYS = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
  function keyName(fifths, minor) {
    var i = clamp(Math.round(fifths), -7, 7) + 7;
    return minor ? MINOR_KEYS[i] + ' minor' : MAJOR_KEYS[i] + ' major';
  }

  /* ------------------------------------------------------- guitar conversion */

  function GU() { return PA.guitar; }
  function TH() { return PA.theory; }

  function tuningName(tun) {
    var T = GU().TUNINGS, ids = Object.keys(T);
    for (var i = 0; i < ids.length; i++) {
      var m = GU().tuning(ids[i]);
      if (m.every(function (x, k) { return x === tun[k]; })) return ids[i];
    }
    return null;
  }

  var GUITAR = { maxFret: 19, maxNotes: 6, chordEps: 0.06 };

  /* keep the bass and the top (melody) note, then add the inner notes that bring new pitch classes (chord tones),
     from the top down, then doubled notes, until `max` notes */
  function thinChord(ns, max) {
    if (ns.length <= max) return ns;
    var sorted = ns.slice().sort(function (a, b) { return a.midi - b.midi; });
    var keep = [sorted[0], sorted[sorted.length - 1]], pcs = {};
    keep.forEach(function (n) { pcs[n.midi % 12] = 1; });
    var inner = sorted.slice(1, -1).reverse();
    inner.forEach(function (n) { if (keep.length < max && !pcs[n.midi % 12]) { keep.push(n); pcs[n.midi % 12] = 1; } });
    inner.forEach(function (n) { if (keep.length < max && keep.indexOf(n) < 0) keep.push(n); });
    return keep.sort(function (a, b) { return a.midi - b.midi; });
  }

  /* Octave shift (0, ±12, -24) for a whole piece written for another instrument, judged per onset (melody notes and
     chords): a top note above the guitar's range costs most (it must be folded, breaking the tune), a top note above
     the 12th fret of the top string costs half, and a chord (3+ notes) whose top note is above the 7th fret of the
     top string costs extra, because its shape lands high up the neck. Bass notes below the low string cost little:
     they are folded up and the importer keeps them as the bass. Shifting has a price too, so music that mostly fits
     stays where it is. */
  function bestOctaveShift(notes, lo, hi, easyTop) {
    if (!notes.length) return 0;
    var groups = [], sorted = notes.slice().sort(function (a, b) { return a.t - b.t; });
    sorted.forEach(function (n) {
      var g = groups[groups.length - 1];
      if (g && n.t - g.t <= GUITAR.chordEps) g.ms.push(Math.round(n.midi)); else groups.push({ t: n.t, ms: [Math.round(n.midi)] });
    });
    var best = 0, bestCost = Infinity;
    [0, -12, 12, -24].forEach(function (k) {
      var c = 0;
      groups.forEach(function (g) {
        var top = Math.max.apply(null, g.ms) + k;
        if (top > hi) c += 1;
        else if (top > easyTop) c += 0.5 + (top - easyTop) * 0.05;
        if (g.ms.length >= 3 && top > easyTop - 5) c += 0.3 + (Math.min(top, hi) - (easyTop - 5)) * 0.05;
        if (top < lo) c += 1;
        g.ms.forEach(function (m) { if (m + k < lo && m + k !== top) c += 0.15; });
      });
      c = c / groups.length + Math.abs(k) / 12 * 0.35;
      if (c < bestCost - 1e-9) { bestCost = c; best = k; }
    });
    return best;
  }

  /**
   * Midi-only notes [{midi, t, d, vel}] (t, d in beats) -> playable guitar notes with string/fret.
   * Folds notes into the guitar's range, snaps near-simultaneous onsets (strums, humanised chords) together,
   * thins chords to six notes, assigns strings/frets and shortens notes cut off by the next note on the same string.
   */
  function guitarize(notes, opts) {
    opts = opts || {};
    var tun = GU().tuning(opts.tuning), capo = opts.capo || 0, maxFret = opts.maxFret || GUITAR.maxFret;
    var lo = tun[0] + capo, hi = tun[5] + capo + maxFret;
    var warnings = [], folded = 0, thinned = 0, thinnedNotes = 0, revoiced = 0;
    var src = [];
    notes = notes.filter(function (n) { return n.d > 0 && isFinite(n.midi) && isFinite(n.t); });
    // music written for other instruments (piano right hand, flute, ...) often sits an octave above where a guitar
    // plays comfortably: move the whole piece by octaves when that keeps far more notes in the guitar's easy range
    var shift = opts.fitOctave ? bestOctaveShift(notes, lo, hi, tun[5] + capo + 12) : 0;
    if (shift) warnings.push('The whole piece was moved ' + (shift < 0 ? 'down' : 'up') + ' ' + (Math.abs(shift) === 12 ? 'one octave' : 'two octaves') + ' so it sits in the guitar\'s range (same key, same tune).');
    notes.forEach(function (n) {
      var m0 = Math.round(n.midi) + shift, m = m0;
      while (m < lo) m += 12;
      while (m > hi) m -= 12;
      if (m !== m0) folded++;
      src.push({ midi: m, orig: m0, t: Math.max(0, n.t), d: n.d, vel: n.vel == null ? 0.8 : n.vel, at: n.t, accent: !!n.accent });
    });
    src.sort(function (a, b) { return a.t - b.t || a.midi - b.midi; });
    var eps = opts.chordEps == null ? GUITAR.chordEps : opts.chordEps;
    // a strum or a humanised chord is a chain of onsets each within eps of the previous one (at most a quarter beat
    // from first to last, so fast runs stay separate notes)
    var groups = [];
    src.forEach(function (n) {
      var g = groups[groups.length - 1];
      if (g && n.t - g.last <= eps && n.t - g.t0 <= Math.max(eps, 0.25)) { g.notes.push(n); g.last = n.t; }
      else groups.push({ t0: n.t, last: n.t, notes: [n] });
    });
    var flat = [];
    groups.forEach(function (g) {
      var ns = g.notes, dir = null;
      if (ns.length >= 3) {
        // arpeggiated onsets: low-to-high = down strum, high-to-low = up strum
        var byT = ns.slice().sort(function (a, b) { return a.at - b.at; });
        if (byT[byT.length - 1].at - byT[0].at > 0.015) {
          var up = 0, down = 0;
          for (var k = 1; k < byT.length; k++) { if (byT[k].midi > byT[k - 1].midi) down++; else if (byT[k].midi < byT[k - 1].midi) up++; }
          if (down >= 2 * up && down > 0) dir = 'D'; else if (up >= 2 * down && up > 0) dir = 'U';
        }
      }
      // a bass note folded up into the chord must stay the bass: chord notes now below it go up an octave
      var bass = ns[0];
      ns.forEach(function (n) { if (n.orig < bass.orig) bass = n; });
      ns.forEach(function (n) {
        if (n === bass || n.midi >= bass.midi) return;
        while (n.midi < bass.midi) n.midi += 12;
        if (n.midi === bass.midi) n.midi += 12;
        revoiced++;
      });
      ns = ns.filter(function (n) { return n.midi <= hi; });
      var byM = {};
      ns.forEach(function (n) { n.t = g.t0; var p = byM[n.midi]; if (!p || n.d > p.d) byM[n.midi] = n; });
      ns = Object.keys(byM).map(function (k) { return byM[k]; });
      if (ns.length > GUITAR.maxNotes) { thinned++; thinnedNotes += ns.length - GUITAR.maxNotes; ns = thinChord(ns, GUITAR.maxNotes); }
      ns.forEach(function (n) { n.dir = ns.length >= 3 ? dir : null; flat.push(n); });
    });
    var assigned = GU().assignFrets(flat, { tuning: tun, capo: capo, maxFret: maxFret });
    var dropped = assigned.dropped || 0;
    var moved = assigned.filter(function (n) { return n.octaveShifted; }).length + revoiced;
    // one string sounds one note: a new note on a string ends the previous one
    var byS = {};
    assigned.forEach(function (n) { (byS[n.s] = byS[n.s] || []).push(n); });
    Object.keys(byS).forEach(function (s) {
      var list = byS[s].sort(function (a, b) { return a.t - b.t; });
      for (var i = 0; i + 1 < list.length; i++) if (list[i].t + list[i].d > list[i + 1].t) list[i].d = Math.max(0.0625, list[i + 1].t - list[i].t);
    });
    if (folded) warnings.push(folded + (folded === 1 ? ' note was' : ' notes were') + " outside the guitar's range and moved by an octave.");
    if (thinned) warnings.push('This music has piano-style chords with more than six notes at once. ' + thinned + (thinned === 1 ? ' chord was' : ' chords were') +
      ' thinned to six notes (bass, melody and the main chord tones; ' + thinnedNotes + ' notes left out).');
    if (moved) warnings.push(moved + (moved === 1 ? ' chord note was' : ' chord notes were') + ' moved by an octave so ' + (moved === 1 ? 'its chord fits' : 'the chords fit') + ' in one hand position.');
    if (dropped) warnings.push(dropped + (dropped === 1 ? ' note' : ' notes') + " couldn't be fingered together with the notes around " + (dropped === 1 ? 'it' : 'them') + ' and ' + (dropped === 1 ? 'was' : 'were') + ' left out.');
    var out = assigned.map(function (n) {
      return noteObj(n.t, n.d, n.s, n.f, tun, capo, { vel: n.vel, dir: n.dir || null, accent: n.accent });
    });
    return { notes: out, warnings: warnings, folded: folded, thinned: thinned, dropped: dropped, moved: moved };
  }

  /* tuning for a guitar part that has pitches but no tab: drop D when the music goes down to a low D (or Eb) */
  function guitarPartTuning(notes, isGuitar, warnings) {
    var std = GU().tuning('standard');
    if (!isGuitar || !notes.length) return std;
    var low = Infinity;
    notes.forEach(function (n) { if (n.midi < low) low = n.midi; });
    if (low === std[0] - 2 || low === std[0] - 1) {
      warnings.push('Drop D tuning (low E string tuned down to D) was chosen because the music goes down to a low ' + (low === std[0] - 2 ? 'D' : 'E♭') + '.');
      return GU().tuning('dropD');
    }
    return std;
  }

  function noteObj(t, d, s, f, tun, capo, x) {
    x = x || {};
    var dead = f === 'x' || x.dead;
    return {
      t: r6(t), d: r6(d), s: s, f: dead ? 'x' : f, dead: !!dead,
      midi: dead ? null : tun[6 - s] + (capo || 0) + f,
      tech: x.tech || null, bend: x.bend || 0, release: !!x.release, vib: !!x.vib,
      finger: x.finger || null, accent: !!x.accent, dir: x.dir || null,
      vel: Math.round((x.vel == null ? 0.8 : clamp(x.vel, 0.05, 1)) * 1000) / 1000
    };
  }

  function sortTab(notes) {
    notes.sort(function (a, b) { return a.t - b.t || b.s - a.s; });
    return notes;
  }

  /* chord lane entries -> clean [{t,d,symbol,voicing}] with durations up to the next chord / total */
  function finishLane(list, total) {
    list = list.filter(function (c) { return c && isFinite(c.t); }).sort(function (a, b) { return a.t - b.t; });
    var out = [];
    list.forEach(function (c, i) {
      var d;
      if (i + 1 < list.length) d = list[i + 1].t - c.t;
      else d = c.d != null ? c.d : total > c.t + 1e-6 ? total - c.t : 4;
      if (d <= 1e-6) return;
      out.push({ t: r6(c.t), d: r6(d), symbol: c.symbol || null, voicing: c.voicing == null ? null : c.voicing });
    });
    return out;
  }

  function barBeats(timeSig) { return timeSig[0] * 4 / timeSig[1]; }

  /** Build the final Score object. */
  function guitarScore(meta, notes, extra) {
    extra = extra || {};
    var tun = meta.tuning || GU().tuning('standard');
    var timeSig = meta.timeSig || [4, 4], bb = barBeats(timeSig);
    sortTab(notes);
    var end = 0;
    notes.forEach(function (n) { if (n.t + n.d > end) end = n.t + n.d; });
    (extra.chords || []).forEach(function (c) { if (c.t + c.d > end) end = c.t + c.d; });
    end = Math.max(end, meta.totalBeats || 0);
    var total = r6(Math.ceil(end / bb - 1e-6) * bb);
    var chords = extra.chords || [];
    var score = {
      title: meta.title || 'Imported song',
      composer: meta.composer || '',
      bpm: meta.bpm > 0 ? Math.round(meta.bpm * 100) / 100 : 90,
      timeSig: timeSig,
      key: meta.key || null,
      tuning: tun.slice(),
      tuningName: tuningName(tun),
      capo: meta.capo || 0,
      totalBeats: total,
      notes: notes,
      chords: chords,
      strums: extra.strums || [],
      approximate: !!meta.approximate,
      approximateRhythm: !!meta.approximateRhythm,
      warnings: meta.warnings || [],
      source: meta.source || null,
      kind: meta.kind || guessKind(notes, chords)
    };
    if (meta.extra) Object.keys(meta.extra).forEach(function (k) { score[k] = meta.extra[k]; });
    return score;
  }
  function guessKind(notes, chords) {
    if (!notes.length) return 'chords';
    var on = {}, multi = 0, n = 0;
    notes.forEach(function (x) { var k = Math.round(x.t * 1000); on[k] = (on[k] || 0) + 1; });
    Object.keys(on).forEach(function (k) { n++; if (on[k] >= 2) multi++; });
    if (multi / n > 0.25) return 'fingerstyle';
    return 'melody';
  }

  /** Score -> song object ({tab, chords, strum, ...}) that PA.guitar.songToScore can rebuild. */
  function toSong(score, opts) {
    opts = opts || {};
    var bb = barBeats(score.timeSig || [4, 4]);
    var song = {
      id: opts.id || ('import-' + String(score.title || 'song').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')),
      title: score.title, composer: score.composer || '', level: opts.level || 3, style: opts.style || 'folk',
      kind: score.kind || 'melody', bpm: Math.round(score.bpm), timeSig: (score.timeSig || [4, 4]).slice(),
      key: score.key || null, tuning: score.tuningName || score.tuning.slice(), capo: score.capo || 0
    };
    if (score.notes.length) {
      // GTab needs exact durations: quantise to 1/48 beat (covers 16ths and triplets)
      var q = function (x) { return Math.round(x * 48) / 48; };
      var ns = score.notes.map(function (n) { return Object.assign({}, n, { t: q(n.t), d: Math.max(1 / 48, q(n.d)) }); });
      song.tab = GU().toTab(ns, { beatsPerBar: bb });
      var tabBeats = GU().parseTab(song.tab).totalBeats;
      if (tabBeats < score.totalBeats - 1e-6) song.tab += ' | r/' + fmtBeats(score.totalBeats - tabBeats);
    }
    if (score.chords && score.chords.length) {
      var t = 0, toks = [];
      score.chords.forEach(function (c) {
        if (c.t > t + 1e-6) toks.push('N.C./' + fmtBeats(c.t - t));
        toks.push((c.symbol || 'N.C.') + (c.voicing != null ? '@' + c.voicing : '') + '/' + fmtBeats(c.d));
        t = c.t + c.d;
      });
      if (score.totalBeats > t + 1e-6) toks.push('N.C./' + fmtBeats(score.totalBeats - t));
      song.chords = toks.join(' ');
      if (score.strum) song.strum = score.strum;
    }
    if (score.lyrics && score.lyrics.length) song.lyrics = score.lyrics.map(function (l) { return { t: l.t, text: l.text }; });
    if (score.sections && score.sections.length) song.sections = score.sections.slice();
    return song;
  }
  function fmtBeats(d) {
    var r = Math.round(d * 1e4) / 1e4, th = Math.round(d * 3);
    if (Math.abs(d * 3 - th) < 1e-6 && Math.abs(d * 4 - Math.round(d * 4)) > 1e-6) return th + ':3';
    return String(r);
  }

  /* ------------------------------------------------------------------ MIDI */

  /** Parse a Standard MIDI File into raw tracks (ticks). */
  function parseMidiFile(arrayBuffer) {
    var b = toBytes(arrayBuffer);
    if (!b || b.length < 14) fail('This MIDI file is empty or too short to read.');
    function u32(p) { return ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3]; }
    function u16(p) { return (b[p] << 8) | b[p + 1]; }
    function str(p, n) { var s = ''; for (var i = 0; i < n && p + i < b.length; i++) s += String.fromCharCode(b[p + i]); return s; }
    function findTag(tag, from, limit) {
      for (var i = from; i + 4 <= Math.min(b.length, limit); i++) if (str(i, 4) === tag) return i;
      return -1;
    }
    var start = findTag('MThd', 0, 4096); // also skips RIFF/RMID and MacBinary wrappers
    if (start < 0) fail("This doesn't look like a MIDI file (no MIDI header found).");
    var hlen = u32(start + 4);
    var format = u16(start + 8), division = u16(start + 12);
    if (division === 0) fail('This MIDI file has an invalid timing header.');
    var smpte = (division & 0x8000) !== 0;
    var ticksPerBeat = division, ticksPerSec = 0;
    if (smpte) {
      var fps = 256 - (division >> 8);
      ticksPerSec = (fps === 29 ? 29.97 : fps) * (division & 0xff);
    }
    var p = start + 8 + hlen;
    var tracks = [];
    while (p + 8 <= b.length) {
      var id = str(p, 4), len = u32(p + 4);
      if (id === 'MTrk') {
        var end = Math.min(b.length, p + 8 + len);
        tracks.push(parseTrack(p + 8, end));
        p = p + 8 + len;
      } else if (/^[A-Za-z]{4}$/.test(id)) {
        p = p + 8 + len;
      } else {
        var nx = findTag('MTrk', p + 1, b.length);
        if (nx < 0) break;
        p = nx;
      }
    }
    if (!tracks.length) fail('This MIDI file contains no tracks.');

    function parseTrack(p, end) {
      var tick = 0, status = 0, tr = { name: '', inst: '', notes: [], tempos: [], timeSigs: [], keySigs: [], texts: [], programs: {}, maxTick: 0 };
      var active = {}, prog = {};
      function vlq() {
        var v = 0, c, n = 0;
        do { if (p >= end) return v; c = b[p++]; v = (v << 7) | (c & 0x7f); n++; } while ((c & 0x80) && n < 4);
        return v;
      }
      function noteOff(ch, key, t) {
        var k = ch * 128 + key, a = active[k];
        if (!a || !a.length) return;
        var n = a[0];
        if (n.tick === t && n.restruck) return; // NoteOn+NoteOff in the "wrong" order at the same tick
        a.shift();
        n.endTick = t;
      }
      while (p < end) {
        tick += vlq();
        if (p >= end) break;
        var c = b[p];
        if (c >= 0x80) { p++; } else { c = status; if (!c) { p++; continue; } }
        if (c === 0xff) {
          var type = b[p++], ml = vlq(), d = p;
          p += ml;
          if (type === 0x51 && ml >= 3) tr.tempos.push({ tick: tick, uspq: (b[d] << 16) | (b[d + 1] << 8) | b[d + 2] });
          else if (type === 0x58 && ml >= 2) tr.timeSigs.push({ tick: tick, num: b[d], den: Math.pow(2, b[d + 1]) });
          else if (type === 0x59 && ml >= 2) tr.keySigs.push({ tick: tick, sf: (b[d] << 24) >> 24, mi: b[d + 1] });
          else if (type === 0x03 && !tr.name) tr.name = decodeText(b.subarray(d, Math.min(d + ml, end)));
          else if (type === 0x04 && !tr.inst) tr.inst = decodeText(b.subarray(d, Math.min(d + ml, end)));
          else if (type === 0x01 || type === 0x02) tr.texts.push({ type: type, text: decodeText(b.subarray(d, Math.min(d + ml, end))) });
          else if (type === 0x2f) break;
          continue;
        }
        if (c === 0xf0 || c === 0xf7) { var sl = vlq(); p += sl; continue; }
        if (c >= 0xf1) { p += (c === 0xf2 ? 2 : (c === 0xf1 || c === 0xf3) ? 1 : 0); continue; }
        status = c;
        var hi = c & 0xf0, ch = c & 0x0f;
        var d1 = b[p++] & 0x7f, d2 = 0;
        if (hi !== 0xc0 && hi !== 0xd0) d2 = b[p++] & 0x7f;
        if (hi === 0x90 && d2 > 0) {
          var k = ch * 128 + d1, list = active[k] || (active[k] = []), restruck = false;
          if (list.length) { list.forEach(function (n) { n.endTick = tick; }); list.length = 0; restruck = true; }
          var note = { ch: ch, key: d1, vel: d2, tick: tick, endTick: -1, restruck: restruck, program: prog[ch] };
          list.push(note); tr.notes.push(note);
        } else if (hi === 0x80 || hi === 0x90) {
          noteOff(ch, d1, tick);
        } else if (hi === 0xc0) {
          prog[ch] = d1;
          if (tr.programs[ch] === undefined) tr.programs[ch] = d1;
        }
      }
      tr.maxTick = tick;
      tr.notes.forEach(function (n) { if (n.endTick < 0) n.endTick = Math.max(tick, n.tick + 1); });
      return tr;
    }
    return { tracks: tracks, format: format, smpte: smpte, ticksPerBeat: ticksPerBeat, ticksPerSec: ticksPerSec };
  }

  var GM_GUITARS = ['Nylon guitar', 'Steel guitar', 'Jazz guitar', 'Clean electric guitar', 'Muted electric guitar', 'Overdriven guitar', 'Distortion guitar', 'Guitar harmonics'];
  var GM_FAMILIES = ['Piano', 'Chromatic percussion', 'Organ', 'Guitar', 'Bass', 'Strings', 'Ensemble', 'Brass', 'Reed', 'Pipe', 'Synth lead', 'Synth pad', 'Synth effects', 'Ethnic', 'Percussive', 'Sound effects'];
  function gmName(p) { return p == null ? '' : p >= 24 && p <= 31 ? GM_GUITARS[p - 24] : GM_FAMILIES[p >> 3] || ''; }

  /* (track, channel) pairs carrying notes */
  function midiPartList(mf) {
    var parts = [], map = {};
    // a program change for a channel in another track (format 1 files sometimes keep them in track 0)
    var chProg = {};
    mf.tracks.forEach(function (tr) { Object.keys(tr.programs).forEach(function (ch) { if (chProg[ch] === undefined) chProg[ch] = tr.programs[ch]; }); });
    mf.tracks.forEach(function (tr, ti) {
      tr.notes.forEach(function (n) {
        var key = ti + ':' + n.ch, part = map[key];
        if (!part) {
          var prg = n.program !== undefined ? n.program : chProg[n.ch];
          var nm = (tr.name || tr.inst || '').trim();
          part = map[key] = {
            id: key, track: ti, channel: n.ch + 1, name: nm, program: prg === undefined ? null : prg,
            instrument: n.ch === 9 ? 'Drums' : gmName(prg), isDrums: n.ch === 9, notes: 0, lowest: 127, highest: 0, raw: []
          };
          part.isGuitar = !part.isDrums && (prg !== undefined ? prg >= 24 && prg <= 31 : /guit|gtr|guitarra|gitarre|chitarra/i.test(nm));
          parts.push(part);
        }
        part.notes++; part.raw.push(n);
        if (n.key < part.lowest) part.lowest = n.key;
        if (n.key > part.highest) part.highest = n.key;
      });
    });
    return parts;
  }

  /** List the instrument parts of a MIDI file, so the UI can offer a choice. */
  function midiParts(arrayBuffer) {
    return midiPartList(parseMidiFile(arrayBuffer)).map(function (p) {
      return { id: p.id, name: p.name, program: p.program, instrument: p.instrument, channel: p.channel, isGuitar: p.isGuitar, isDrums: p.isDrums, notes: p.notes, lowest: p.lowest, highest: p.highest };
    });
  }

  /**
   * MIDI -> guitar Score. Uses the guitar tracks (GM programs 24-31, or a track named "guitar") when the file has any,
   * otherwise merges all melodic tracks (drums on channel 10 are always skipped). opts.parts = [part ids] overrides.
   */
  function fromMidi(arrayBuffer, fileName, opts) {
    opts = opts || {};
    var mf = parseMidiFile(arrayBuffer), tracks = mf.tracks, smpte = mf.smpte;
    var allTempos = [], timeSigs = [], keySigs = [];
    tracks.forEach(function (t) { allTempos = allTempos.concat(t.tempos); timeSigs = timeSigs.concat(t.timeSigs); keySigs = keySigs.concat(t.keySigs); });
    var bt = function (a, c) { return a.tick - c.tick; };
    allTempos.sort(bt); timeSigs.sort(bt); keySigs.sort(bt);
    var bpm = smpte ? 120 : allTempos.length ? 60e6 / allTempos[0].uspq : 120;
    if (!(bpm > 5 && bpm < 1000)) bpm = 120;
    function toBeats(tick) { return smpte ? tick / mf.ticksPerSec * 2 : tick / mf.ticksPerBeat; }

    var parts = midiPartList(mf), warnings = [];
    var melodic = parts.filter(function (p) { return !p.isDrums; });
    if (!melodic.length) fail('This MIDI file has no notes to play (only drums or empty tracks).');
    var chosen;
    if (opts.parts && opts.parts.length) {
      chosen = parts.filter(function (p) { return opts.parts.indexOf(p.id) >= 0 && !p.isDrums; });
      if (!chosen.length) fail('None of the chosen tracks has notes.');
    } else {
      var gtr = melodic.filter(function (p) { return p.isGuitar; });
      chosen = gtr.length ? gtr : melodic;
      var label = function (p) { return p.name || p.instrument || ('channel ' + p.channel); };
      if (gtr.length && gtr.length < melodic.length) warnings.push('Using the guitar ' + (gtr.length > 1 ? 'tracks' : 'track') + ' (' + gtr.map(label).join(', ') + '); ' + (melodic.length - gtr.length) + ' other ' + (melodic.length - gtr.length > 1 ? 'tracks were' : 'track was') + ' left out.');
      if (!gtr.length && melodic.length > 1) warnings.push('No guitar track was found, so all ' + melodic.length + ' instrument tracks were merged into one guitar part.');
    }
    var notes = [];
    chosen.forEach(function (p) {
      p.raw.forEach(function (n) {
        var t = toBeats(n.tick), e = toBeats(n.endTick);
        notes.push({ midi: n.key, t: t, d: Math.max(e - t, 1 / 64), vel: n.vel / 127 });
      });
    });
    var capo = opts.capo || 0;
    var allGuitar = chosen.every(function (p) { return p.isGuitar; });
    var tun = opts.tuning ? GU().tuning(opts.tuning) : guitarPartTuning(notes, allGuitar, warnings);
    // guitar tracks are already at guitar pitch; music for other instruments may be moved by an octave to fit
    var g = guitarize(notes, { tuning: tun, capo: capo, fitOctave: !allGuitar });

    var title = '';
    var first = tracks[0];
    if (first && first.name && !isGenericName(first.name)) title = first.name.trim();
    if (!title) title = titleFromFileName(fileName);
    var meta = {
      title: title, composer: '', bpm: bpm, tuning: tun, capo: capo,
      timeSig: timeSigs.length ? [timeSigs[0].num, timeSigs[0].den] : [4, 4],
      key: keySigs.length ? keyName(keySigs[0].sf, keySigs[0].mi === 1) : null,
      warnings: warnings.concat(g.warnings), source: 'midi',
      extra: { parts: parts.map(function (p) { return { id: p.id, name: p.name, instrument: p.instrument, isGuitar: p.isGuitar, isDrums: p.isDrums, notes: p.notes, used: chosen.indexOf(p) >= 0 }; }) }
    };
    var lastTick = 0;
    tracks.forEach(function (t) { lastTick = Math.max(lastTick, t.maxTick); });
    meta.totalBeats = Math.min(toBeats(lastTick), 1e6);
    if (allTempos.length > 1 && !smpte) {
      var changes = [], last = null;
      allTempos.forEach(function (tm) {
        var v = Math.round(60e6 / tm.uspq * 100) / 100;
        if (v !== last) { changes.push({ t: r6(toBeats(tm.tick)), bpm: v }); last = v; }
      });
      if (changes.length > 1) meta.extra.tempoChanges = changes;
    }
    if (mf.format === 2) meta.extra.midiFormat = 2;
    return guitarScore(meta, g.notes);
  }

  function isGenericName(s) {
    return /^\s*(untitled|track\s*\d*|piano\s*\d*|acoustic grand piano|grand piano|bright acoustic piano|sequence\s*\d*|new song|midi|tempo track|conductor|.*\.(mid|midi|kar)|(acoustic|electric|nylon|steel|clean|jazz|distortion|overdriven?)?\s*guitar\s*\d*|gtr\.?\s*\d*)\s*$/i.test(s);
  }

  function decodeText(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\0/g, '').trim(); } catch (e) { /* latin-1 */ }
    var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s.replace(/\0/g, '').trim();
  }

  /* -------------------------------------------------------------- MusicXML */

  function kids(el, name) {
    var out = [];
    if (!el) return out;
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c);
    return out;
  }
  function kid(el, name) { if (!el) return null; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c; return null; }
  function kidText(el, name) { var k = kid(el, name); return k ? k.textContent.trim() : null; }
  function num(s, dflt) { var v = parseFloat(s); return isFinite(v) ? v : dflt; }

  var STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var UNIT_BEATS = { maxima: 32, long: 16, breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625 };

  // MusicXML <kind> -> chord quality suffix used by PA.theory
  var HARMONY_KIND = {
    'major': '', 'minor': 'm', 'augmented': 'aug', 'diminished': 'dim', 'dominant': '7', 'major-seventh': 'maj7',
    'minor-seventh': 'm7', 'diminished-seventh': 'dim7', 'augmented-seventh': '7', 'half-diminished': 'm7b5',
    'major-minor': 'mMaj7', 'major-sixth': '6', 'minor-sixth': 'm6', 'dominant-ninth': '9', 'major-ninth': 'maj9',
    'minor-ninth': 'm9', 'dominant-11th': '11', 'major-11th': 'maj9', 'minor-11th': 'm11', 'dominant-13th': '13',
    'major-13th': 'maj13', 'minor-13th': 'm11', 'suspended-second': 'sus2', 'suspended-fourth': 'sus4', 'power': '5',
    'pedal': '5', 'Neapolitan': '', 'Italian': '7', 'French': '7', 'German': '7', 'Tristan': 'm7b5'
  };
  function harmonySymbol(h) {
    var rt = kid(h, 'root');
    if (!rt) return null;
    var step = kidText(rt, 'root-step'), alter = Math.round(num(kidText(rt, 'root-alter'), 0));
    if (!step || STEP[step.toUpperCase()] === undefined) return null;
    var kindEl = kid(h, 'kind'), kind = kindEl ? kindEl.textContent.trim() : 'major';
    if (kind === 'none') return 'N.C.';
    var root = step.toUpperCase() + (alter === 1 ? '#' : alter === -1 ? 'b' : '');
    var q = HARMONY_KIND[kind];
    // degrees: add / alter / subtract
    var adds = {}, alts = {};
    kids(h, 'degree').forEach(function (dg) {
      var v = Math.round(num(kidText(dg, 'degree-value'), 0)), a = Math.round(num(kidText(dg, 'degree-alter'), 0)), ty = kidText(dg, 'degree-type');
      if (ty === 'add') adds[v] = a; else if (ty === 'alter') alts[v] = a;
    });
    if (q === undefined) {
      var txt = kindEl && kindEl.getAttribute('text');
      var guess = txt ? normalizeChord(root + txt) : null;
      return guess ? guess.symbol : root;
    }
    if (q === '' && adds[9] === 0) q = adds[6] === 0 ? '6/9' : 'add9';
    else if (q === '' && adds[2] === 0) q = 'add9';
    else if (q === '6' && adds[9] === 0) q = '6/9';
    else if (q === 'm' && adds[9] === 0) q = 'madd9';
    else if (q === '7' && alts[9] === -1) q = '7b9';
    else if (q === '7' && alts[9] === 1) q = '7#9';
    else if (q === '7' && adds[9] === -1) q = '7b9';
    else if (q === '7' && adds[9] === 1) q = '7#9';
    else if (q === '7' && (alts[11] === 1 || adds[11] === 1)) q = '7#11';
    else if (q === 'sus4' && adds[7] !== undefined) q = '7sus4';
    var sym = root + q;
    var bs = kid(h, 'bass');
    if (bs) {
      var bstep = kidText(bs, 'bass-step'), balt = Math.round(num(kidText(bs, 'bass-alter'), 0));
      if (bstep && STEP[bstep.toUpperCase()] !== undefined) {
        var bname = bstep.toUpperCase() + (balt === 1 ? '#' : balt === -1 ? 'b' : '');
        if (TH().pcOf(bname) !== TH().pcOf(root)) sym += '/' + bname;
      }
    }
    return TH().parseChord(sym) ? sym : root + q;
  }

  function fromMusicXML(xmlString, fileName, opts) {
    opts = opts || {};
    if (typeof xmlString !== 'string' || !xmlString.trim()) fail('This MusicXML file is empty.');
    if (typeof DOMParser === 'undefined') fail('MusicXML import needs a web browser.');
    var doc = new DOMParser().parseFromString(xmlString.replace(/^﻿/, ''), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) fail("This MusicXML file is damaged and can't be read.");
    var rootEl = doc.documentElement;
    if (!rootEl || (rootEl.localName !== 'score-partwise' && rootEl.localName !== 'score-timewise')) {
      if (rootEl && rootEl.localName === 'opus') fail('This MusicXML file is an "opus" (a collection). Please open one of the pieces inside it.');
      fail("This XML file isn't a MusicXML score.");
    }
    // normalise to [{id, measures:[element]}]
    var parts = [], byId = {};
    var partInfo = {};
    kids(kid(rootEl, 'part-list'), 'score-part').forEach(function (sp) {
      var mi = kid(sp, 'midi-instrument');
      partInfo[sp.getAttribute('id')] = {
        name: ((kidText(sp, 'part-name') || '') + ' ' + (kidText(sp, 'part-abbreviation') || '') + ' ' + (kidText(kid(sp, 'score-instrument'), 'instrument-name') || '')).trim(),
        label: (kidText(sp, 'part-name') || kidText(kid(sp, 'score-instrument'), 'instrument-name') || '').replace(/\s+/g, ' ').trim(),
        program: mi ? num(kidText(mi, 'midi-program'), null) : null,   // 1-based in MusicXML
        unpitched: !!(mi && kid(mi, 'midi-unpitched'))
      };
    });
    if (rootEl.localName === 'score-partwise') {
      kids(rootEl, 'part').forEach(function (p) { parts.push({ id: p.getAttribute('id'), measures: kids(p, 'measure') }); });
    } else {
      kids(rootEl, 'measure').forEach(function (m) {
        kids(m, 'part').forEach(function (p) {
          var id = p.getAttribute('id');
          if (!byId[id]) { byId[id] = { id: id, measures: [] }; parts.push(byId[id]); }
          byId[id].measures.push(p);
        });
      });
    }
    if (!parts.length) fail('This MusicXML file has no parts.');

    var tempo = null, timeSig = null, key = null, totalBeats = 0;
    var tempoChanges = [];
    function noteTempo(bpmVal, at) {
      if (!(bpmVal > 5 && bpmVal < 1000)) return;
      if (tempo == null) tempo = bpmVal;
      if (!tempoChanges.length || tempoChanges[tempoChanges.length - 1].bpm !== bpmVal) tempoChanges.push({ t: r6(at), bpm: Math.round(bpmVal * 100) / 100 });
    }

    var results = [];
    parts.forEach(function (part) {
      var info = partInfo[part.id] || { name: '', program: null };
      var divisions = 1, transpose = 0;
      var mStart = 0, pos = 0, lastStart = 0;
      var openTies = {};
      var res = { id: part.id, name: info.name, label: info.label || '', program: info.program, notes: [], harmonies: [], tuning: null, capo: 0, tabNotes: 0, percussion: !!info.unpitched, staffLines: {} };
      var pendingTech = {};   // string -> technique leading into the next note on that string
      part.measures.forEach(function (meas) {
        pos = mStart;
        var mEnd = mStart;
        kids(meas).forEach(function (el) {
          var nm = el.localName;
          if (nm === 'attributes') {
            var dv = num(kidText(el, 'divisions'), 0); if (dv > 0) divisions = dv;
            var ky = kid(el, 'key');
            if (ky && key == null && kid(ky, 'fifths')) key = keyName(num(kidText(ky, 'fifths'), 0), (kidText(ky, 'mode') || '').toLowerCase() === 'minor');
            var tm = kid(el, 'time');
            if (tm && timeSig == null && kid(tm, 'beats')) {
              var bts = String(kidText(tm, 'beats')).split('+').reduce(function (s, x) { return s + num(x, 0); }, 0);
              var bty = num(kidText(tm, 'beat-type'), 4);
              if (bts > 0 && bty > 0) timeSig = [bts, bty];
            }
            kids(el, 'clef').forEach(function (cl) { if ((kidText(cl, 'sign') || '').toUpperCase() === 'PERCUSSION') res.percussion = true; });
            var tp = kid(el, 'transpose');
            if (tp) transpose = num(kidText(tp, 'chromatic'), 0) + 12 * num(kidText(tp, 'octave-change'), 0);
            kids(el, 'staff-details').forEach(function (sd) {
              var lines = num(kidText(sd, 'staff-lines'), 5);
              res.staffLines[sd.getAttribute('number') || '1'] = lines;
              var st = kids(sd, 'staff-tuning');
              if (st.length >= 4) {
                var arr = [];
                st.forEach(function (t) {
                  var line = num(t.getAttribute('line'), 0), stp = (kidText(t, 'tuning-step') || 'E').toUpperCase();
                  arr[line - 1] = (num(kidText(t, 'tuning-octave'), 2) + 1) * 12 + (STEP[stp] || 0) + Math.round(num(kidText(t, 'tuning-alter'), 0));
                });
                if (arr.length === 6 && arr.every(function (x) { return x > 20; })) res.tuning = arr;   // line 1 = lowest string
              }
              var cp = num(kidText(sd, 'capo'), 0);
              if (cp > 0 && cp < 15) res.capo = cp;
            });
          } else if (nm === 'direction') {
            var snd = kid(el, 'sound');
            if (snd && snd.getAttribute('tempo')) noteTempo(num(snd.getAttribute('tempo'), 0), pos);
            else {
              kids(el, 'direction-type').forEach(function (dt) {
                var mt = kid(dt, 'metronome');
                if (mt && kid(mt, 'per-minute')) {
                  var unit = UNIT_BEATS[kidText(mt, 'beat-unit')] || 1;
                  if (kid(mt, 'beat-unit-dot')) unit *= 1.5;
                  var pm = parseFloat(String(kidText(mt, 'per-minute')).replace(/[^0-9.]/g, ''));
                  if (pm > 0) noteTempo(pm * unit, pos);
                }
              });
            }
          } else if (nm === 'sound') {
            if (el.getAttribute('tempo')) noteTempo(num(el.getAttribute('tempo'), 0), pos);
          } else if (nm === 'harmony') {
            var sym = harmonySymbol(el);
            if (sym) res.harmonies.push({ t: pos + num(kidText(el, 'offset'), 0) / divisions, symbol: sym === 'N.C.' ? null : sym });
          } else if (nm === 'backup') {
            pos -= num(kidText(el, 'duration'), 0) / divisions;
            if (pos < mStart) pos = mStart;
          } else if (nm === 'forward') {
            pos += num(kidText(el, 'duration'), 0) / divisions;
            if (pos > mEnd) mEnd = pos;
          } else if (nm === 'note') {
            if (kid(el, 'grace') || kid(el, 'cue')) return;
            var dur = num(kidText(el, 'duration'), 0) / divisions;
            var isChord = !!kid(el, 'chord');
            var start = isChord ? lastStart : pos;
            if (!isChord) { lastStart = pos; pos += dur; }
            if (start + dur > mEnd) mEnd = start + dur;
            if (pos > mEnd) mEnd = pos;
            if (kid(el, 'unpitched')) { res.percussion = true; return; }
            var pitch = kid(el, 'pitch');
            if (!pitch || kid(el, 'rest') || dur <= 0) return;
            var step = (kidText(pitch, 'step') || 'C').toUpperCase();
            var midi = (num(kidText(pitch, 'octave'), 4) + 1) * 12 + (STEP[step] || 0) + Math.round(num(kidText(pitch, 'alter'), 0)) + transpose;
            var n = { midi: midi, t: start, d: dur, vel: 0.8, s: null, f: null, tech: null, bend: 0, release: false, vib: false, finger: null, accent: false, dead: false, staff: kidText(el, 'staff') || '1' };
            var nh = kidText(el, 'notehead');
            if (nh && /^x$|cross/i.test(nh)) n.dead = true;
            var tieStart = false, tieStop = false;
            kids(el, 'tie').forEach(function (t) { if (t.getAttribute('type') === 'start') tieStart = true; if (t.getAttribute('type') === 'stop') tieStop = true; });
            var slideStart = false, hammerStart = null;
            kids(el, 'notations').forEach(function (nt) {
              kids(nt, 'tied').forEach(function (t) { if (t.getAttribute('type') === 'start') tieStart = true; if (t.getAttribute('type') === 'stop') tieStop = true; });
              kids(nt, 'technical').forEach(function (tc) {
                var sv = kidText(tc, 'string'), fv = kidText(tc, 'fret');
                if (sv != null && fv != null && /^\d+$/.test(sv) && /^\d+$/.test(fv)) { n.s = +sv; n.f = +fv; }
                var fg = kidText(tc, 'fingering');
                if (fg && n.finger == null) { var m = fg.match(/[1-4]/); if (m) n.finger = +m[0]; else if (/t/i.test(fg)) n.finger = 5; }
                kids(tc, 'hammer-on').forEach(function (h) { if (h.getAttribute('type') === 'start') hammerStart = 'h'; else if (h.getAttribute('type') === 'stop') n.tech = 'h'; });
                kids(tc, 'pull-off').forEach(function (h) { if (h.getAttribute('type') === 'start') hammerStart = 'p'; else if (h.getAttribute('type') === 'stop') n.tech = 'p'; });
                var bd = kid(tc, 'bend');
                if (bd) {
                  var ba = Math.round(Math.abs(num(kidText(bd, 'bend-alter'), 2)));
                  if (kid(bd, 'release')) n.release = true; else n.bend = clamp(ba || 2, 1, 3);
                }
                if (kid(tc, 'harmonic')) n.harmonic = true;
              });
              kids(nt, 'slide').concat(kids(nt, 'glissando')).forEach(function (sl) { if (sl.getAttribute('type') === 'start') slideStart = true; else if (sl.getAttribute('type') === 'stop') n.tech = 's'; });
              kids(nt, 'articulations').forEach(function (ar) { if (kid(ar, 'accent') || kid(ar, 'strong-accent')) n.accent = true; });
              kids(nt, 'ornaments').forEach(function (or) { var wl = kid(or, 'wavy-line'); if (wl && wl.getAttribute('type') !== 'stop') n.vib = true; if (kid(or, 'vibrato')) n.vib = true; });
            });
            if (n.s != null) {
              if (!n.tech && pendingTech[n.s]) n.tech = pendingTech[n.s];
              delete pendingTech[n.s];
              if (hammerStart) pendingTech[n.s] = hammerStart;
              if (slideStart) pendingTech[n.s] = 's';
              res.tabNotes++;
            }
            var tieKey = n.s != null ? 's' + n.s : String(midi);
            var open = openTies[tieKey];
            if (tieStop && open && Math.abs(open.t + open.d - start) < 0.02) {
              open.d = start + dur - open.t;
              if (!tieStart) delete openTies[tieKey];
              return;
            }
            res.notes.push(n);
            if (tieStart) openTies[tieKey] = n; else delete openTies[tieKey];
          }
        });
        if (pos > mEnd) mEnd = pos;
        mStart = mEnd;
      });
      if (mStart > totalBeats) totalBeats = mStart;
      results.push(res);
    });

    // which parts to use: tab parts, else guitar parts, else everything pitched
    var pitched = results.filter(function (r) { return r.notes.length && !r.percussion; });
    if (!pitched.length) fail('This MusicXML file has no notes to play.');
    var isGtr = function (r) { return /guit|gtr|guitarra|gitarre|chitarra/i.test(r.name) || (r.program >= 25 && r.program <= 32); };
    var tabParts = pitched.filter(function (r) { return r.tabNotes > r.notes.length * 0.5; });
    var chosen = tabParts.length ? tabParts : pitched.filter(isGtr);
    var warnings = [];
    if (!chosen.length) {
      chosen = pitched;
      if (pitched.length > 1) warnings.push('No guitar part was found, so all ' + pitched.length + ' parts were merged into one guitar part.');
    } else if (chosen.length < pitched.length) {
      warnings.push('Using the ' + (tabParts.length ? 'tab' : 'guitar') + ' part' + (chosen.length > 1 ? 's' : '') + ' (' + chosen.map(function (r) { return r.label || r.name || r.id; }).join(', ') + ').');
    }
    var tun = opts.tuning ? GU().tuning(opts.tuning) : null, capo = 0;
    chosen.forEach(function (r) { if (!tun && r.tuning) tun = r.tuning; if (!capo && r.capo) capo = r.capo; });
    if (!tun) {
      var plain = [];
      chosen.forEach(function (r) { r.notes.forEach(function (n) { if (n.s == null) plain.push(n); }); });
      tun = guitarPartTuning(plain, chosen.every(isGtr), warnings);
    }
    // notation staff + tab staff of the same music: keep one note per (time, pitch), preferring the one with string/fret
    var all = [];
    chosen.forEach(function (r) { all = all.concat(r.notes); });
    var seen = {}, merged = [];
    all.sort(function (a, b) { return (b.s != null) - (a.s != null); });
    all.forEach(function (n) {
      var k = Math.round(n.t * 1000) + ':' + (n.s != null ? 'midi' + (tun[6 - n.s] + capo + n.f) : 'midi' + n.midi);
      var k2 = Math.round(n.t * 1000) + ':midi' + n.midi;
      if (seen[k] || seen[k2]) return;
      seen[k] = seen[k2] = true; merged.push(n);
    });
    var withTab = merged.filter(function (n) { return n.s >= 1 && n.s <= 6 && n.f >= 0 && n.f <= 24; });
    var notes;
    if (withTab.length >= merged.length * 0.5) {
      // the file's own tab; check it against the written pitches (octave differences are normal: guitar is notated an octave up)
      var matches = function (c) { var k = 0; withTab.forEach(function (n) { if (!n.dead && (((tun[6 - n.s] + c + n.f) - n.midi) % 12 + 12) % 12 === 0) k++; }); return k; };
      if (capo && matches(0) > matches(capo)) {
        // frets were written from the nut, not from the capo: make them capo-relative as guitarists read them
        withTab.forEach(function (n) { if (n.f >= capo) n.f -= capo; });
      }
      var off = withTab.filter(function (n) { return !n.dead; }).length - matches(capo);
      if (off > withTab.length * 0.2) warnings.push("The tab numbers in this file don't match its notes for " + off + ' notes (maybe an unusual tuning). The tab numbers were kept.');
      notes = [];
      withTab.forEach(function (n) { notes.push(noteObj(n.t, n.d, n.s, n.dead ? 'x' : n.f, tun, capo, n)); });
      var rest = merged.filter(function (n) { return withTab.indexOf(n) < 0; });
      if (rest.length) {
        // notes without tab numbers (a tab staff that leaves some out): give them strings and frets too
        var g0 = guitarize(rest, { tuning: tun, capo: capo });
        notes = notes.concat(g0.notes.filter(function (x) { return !notes.some(function (y) { return Math.abs(y.t - x.t) < 1e-6 && y.s === x.s; }); }));
        warnings = warnings.concat(g0.warnings);
      }
    } else {
      var g = guitarize(merged.map(function (n) { return { midi: n.midi, t: n.t, d: n.d, vel: n.vel, accent: n.accent }; }), { tuning: tun, capo: capo, fitOctave: !chosen.every(isGtr) });
      notes = g.notes;
      warnings = warnings.concat(g.warnings);
    }
    // chord symbols: from the first chosen part that has them, else from any part
    var hp = chosen.filter(function (r) { return r.harmonies.length; })[0] || results.filter(function (r) { return r.harmonies.length; })[0];
    var chords = hp ? finishLane(hp.harmonies, totalBeats) : [];

    var work = kid(rootEl, 'work');
    var title = (work && kidText(work, 'work-title')) || kidText(rootEl, 'movement-title') || '';
    if (!title) {
      kids(rootEl, 'credit').forEach(function (cr) {
        if (!title && kidText(cr, 'credit-type') === 'title') title = kidText(cr, 'credit-words') || '';
      });
    }
    var composer = '';
    kids(kid(rootEl, 'identification'), 'creator').forEach(function (cr) { if (!composer && cr.getAttribute('type') === 'composer') composer = cr.textContent.trim(); });
    var meta = {
      title: title.replace(/\s+/g, ' ').trim() || titleFromFileName(fileName),
      composer: composer.replace(/\s+/g, ' ').trim(), bpm: tempo || 100,
      timeSig: timeSig || [4, 4], key: key, totalBeats: totalBeats, tuning: tun, capo: capo,
      warnings: warnings, source: 'musicxml', extra: {}
    };
    if (tempoChanges.length > 1) meta.extra.tempoChanges = tempoChanges;
    return guitarScore(meta, notes, { chords: chords });
  }

  /* ------------------------------------------------------- zip / .mxl / files */

  async function inflateRaw(data) {
    if (typeof DecompressionStream === 'undefined') fail('This browser cannot open compressed .mxl files. Please export the score as uncompressed MusicXML (.musicxml) instead.');
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([data]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Minimal zip reader: returns {names, read(name) -> Promise<Uint8Array>} */
  function openZip(bytes) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    var entries = {};
    var names = [];
    function addEntry(name, method, csize, lho) { if (!entries[name]) { entries[name] = { method: method, csize: csize, lho: lho }; names.push(name); } }
    if (eocd >= 0) {
      var count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
      var p = cdOff;
      for (var k = 0; k < count && p + 46 <= bytes.length && dv.getUint32(p, true) === 0x02014b50; k++) {
        var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
        var nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
        var lho = dv.getUint32(p + 42, true);
        addEntry(decodeText(bytes.subarray(p + 46, p + 46 + nl)), method, csize, lho);
        p += 46 + nl + el + cl;
      }
    }
    if (!names.length) { // damaged central directory: scan local headers
      for (var q = 0; q + 30 <= bytes.length; q++) {
        if (dv.getUint32(q, true) !== 0x04034b50) continue;
        var m2 = dv.getUint16(q + 8, true), cs2 = dv.getUint32(q + 18, true), n2 = dv.getUint16(q + 26, true);
        addEntry(decodeText(bytes.subarray(q + 30, q + 30 + n2)), m2, cs2, q);
      }
    }
    return {
      names: names,
      read: async function (name) {
        var e = entries[name];
        if (!e) fail('Missing file inside the .mxl archive: ' + name);
        var h = e.lho;
        if (dv.getUint32(h, true) !== 0x04034b50) fail('This .mxl file is damaged.');
        var start = h + 30 + dv.getUint16(h + 26, true) + dv.getUint16(h + 28, true);
        var data = bytes.subarray(start, start + e.csize);
        if (e.method === 0) return data;
        if (e.method === 8) return inflateRaw(data);
        fail('This .mxl file uses an unsupported compression method.');
      }
    };
  }

  function bytesToText(b) {
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0x3c && b[1] === 0x00) return new TextDecoder('utf-16le').decode(b);
    if (b.length >= 2 && b[0] === 0x00 && b[1] === 0x3c) return new TextDecoder('utf-16be').decode(b);
    var s = new TextDecoder('utf-8').decode(b);
    var m = s.slice(0, 200).match(/encoding=["']([^"']+)["']/i);
    if (m && !/utf-?8/i.test(m[1])) { try { s = new TextDecoder(m[1]).decode(b); } catch (e) { /* keep utf-8 */ } }
    return s.replace(/^﻿/, '');
  }

  async function fromMxl(bytes, fileName, opts) {
    var zip = openZip(bytes);
    if (!zip.names.length) fail('This .mxl file is damaged or not a compressed MusicXML file.');
    var target = null;
    if (zip.names.indexOf('META-INF/container.xml') >= 0) {
      var cont = bytesToText(await zip.read('META-INF/container.xml'));
      var m = cont.match(/<rootfile[^>]*full-path\s*=\s*["']([^"']+)["']/i);
      if (m && zip.names.indexOf(m[1]) >= 0) target = m[1];
    }
    if (!target) target = zip.names.filter(function (n) { return /\.(musicxml|xml)$/i.test(n) && !/^META-INF\//i.test(n); })[0];
    if (!target) fail('No MusicXML score found inside this .mxl file.');
    return fromMusicXML(bytesToText(await zip.read(target)), fileName, opts);
  }

  function sniff(b) {
    function s(p, n) { var r = ''; for (var i = 0; i < n && p + i < b.length; i++) r += String.fromCharCode(b[p + i]); return r; }
    if (s(0, 4) === 'MThd') return 'midi';
    if (s(0, 4) === 'RIFF' && s(8, 4) === 'RMID') return 'midi';
    if (s(0, 4) === 'RIFF' && (s(8, 4) === 'WAVE' || s(8, 4) === 'AVI ')) return 'audio';
    if (s(0, 4) === 'PK\u0003\u0004') return 'zip';
    if (s(0, 3) === 'ID3' || s(0, 4) === 'OggS' || s(0, 4) === 'fLaC' || s(4, 4) === 'ftyp' || s(0, 4) === 'FORM' || s(0, 4) === '\u001aEß£') return 'audio';
    if (b.length > 1 && ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff))) return sniffText(b);   // UTF-16 BOM
    if (b.length > 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[2] & 0xf0) !== 0xf0) return 'audio'; // MPEG / ADTS frame sync
    if (s(0, 4) === '%PDF') return 'pdf';
    if (/FICHIER GUITAR PRO|^BCFZ|^BCFS/.test(s(0, 24))) return 'guitarpro';
    return sniffText(b);
  }
  function sniffText(b) {
    var head = bytesToText(b.subarray(0, Math.min(b.length, 4000)));
    if (/<score-(partwise|timewise)/.test(head) || /<!DOCTYPE\s+score-/.test(head)) return 'musicxml';
    if (/^\s*<\?xml/.test(head)) return 'xml';
    return null;
  }

  var AUDIO_EXT = /\.(mp3|wav|wave|ogg|oga|opus|m4a|mp4|aac|flac|webm|aif|aiff|caf)$/i;
  var TEXT_EXT = /^(txt|text|tab|crd|chopro|chordpro|cho|pro|chord|chords|gtab)$/;
  var CHORDPRO_EXT = /^(crd|chopro|chordpro|cho|pro)$/;

  async function fromFile(file, opts) {
    opts = opts || {};
    if (!file) fail('No file was chosen.');
    var name = file.name || '';
    var buf;
    try { buf = await file.arrayBuffer(); } catch (e) { fail("Couldn't read this file from your device."); }
    var b = new Uint8Array(buf);
    if (!b.length) fail('This file is empty.');
    var kind = sniff(b);
    var ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    var o = Object.assign({}, opts, { fileName: name });
    if (kind === 'midi' || (!kind && (ext === 'mid' || ext === 'midi' || ext === 'kar'))) return fromMidi(buf, name, o);
    if (kind === 'zip') {
      if (ext && ext !== 'mxl' && ext !== 'zip') fail('This looks like a zip archive, not a score. Please choose a .mxl, .musicxml or .mid file.');
      return fromMxl(b, name, o);
    }
    if (kind === 'musicxml' || kind === 'xml' || ext === 'musicxml' || ext === 'xml') return fromMusicXML(bytesToText(b), name, o);
    if (kind === 'audio' || AUDIO_EXT.test(name) || /^(audio|video)\//.test(file.type || '')) return fromAudio(file, o);
    if (kind === 'pdf' || ext === 'pdf') fail("PDF files can't be read. If the PDF shows tab or chords, copy the text and paste it instead.");
    if (kind === 'guitarpro' || /^(gp|gp3|gp4|gp5|gpx|gp7|ptb)$/.test(ext)) fail("Guitar Pro files can't be opened directly. Export the song from your tab editor as MusicXML (.musicxml) or MIDI and import that.");
    if (TEXT_EXT.test(ext) || (!kind && (!ext || /^text\//.test(file.type || '')))) {
      var text = bytesToText(b);
      if (CHORDPRO_EXT.test(ext)) o.kind = detectText(text) === 'tab' ? 'tab' : 'chords';
      return fromText(text, o);
    }
    fail('This file type is not supported. Please choose a MIDI (.mid), MusicXML (.musicxml, .xml, .mxl), audio (MP3, WAV, OGG, M4A), or a text file with tab or chords (.txt, .tab, .crd, .chopro).');
  }

  /* ----------------------------------------------------- chord symbols in text */

  var Q_MAP = {
    '': '', 'maj': '', 'M': '', 'major': '', 'min': 'm', 'mi': 'm', '-': 'm', 'm': 'm',
    'M7': 'maj7', 'Maj7': 'maj7', 'ma7': 'maj7', 'maj7': 'maj7', '7M': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
    'm7': 'm7', 'min7': 'm7', 'mi7': 'm7', '-7': 'm7',
    'm7b5': 'm7b5', 'm7-5': 'm7b5', '-7b5': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5', 'mi7b5': 'm7b5', 'min7b5': 'm7b5',
    'dim': 'dim', '°': 'dim', 'dim7': 'dim7', '°7': 'dim7', 'o7': 'dim7',
    'aug': 'aug', '+': 'aug', '+5': 'aug', '#5': 'aug',
    'sus': 'sus4', 'sus4': 'sus4', 'sus2': 'sus2', '2': 'sus2', '4': 'sus4', 'sus9': 'sus2',
    '7sus': '7sus4', '7sus4': '7sus4', 'sus7': '7sus4', '7sus2': '7sus4',
    'add9': 'add9', 'add2': 'add9', 'madd9': 'madd9', 'madd2': 'madd9', 'minadd9': 'madd9',
    '5': '5', '6': '6', 'm6': 'm6', 'min6': 'm6', '69': '6/9', 'm69': 'm6/9',
    '7': '7', 'dom7': '7', '9': '9', 'maj9': 'maj9', 'M9': 'maj9', 'm9': 'm9', 'min9': 'm9', '11': '11', 'm11': 'm11', 'min11': 'm11',
    '13': '13', 'maj13': 'maj13', 'M13': 'maj13', '7b9': '7b9', '7-9': '7b9', '7#9': '7#9', '7+9': '7#9', '7#11': '7#11', '7+11': '7#11',
    'mMaj7': 'mMaj7', 'mM7': 'mMaj7', 'mmaj7': 'mMaj7', 'mmaj': 'mMaj7', 'minmaj7': 'mMaj7', '-maj7': 'mMaj7', 'm/maj7': 'mMaj7'
  };
  var Q_PIECES = /^(?:maj|min|mi|m|M|dim|aug|sus|add|no|omit|Δ|°|ø|\+|-|#|b|\d{1,2}|o(?=\d)|\/(?=\d))*$/;

  /**
   * Text chord token -> { symbol, simplified } or null when the token is not a chord (lyric words like "Bad" are not).
   * Unusual extensions are simplified to the nearest chord PA.theory knows (Cmaj7#11 -> Cmaj7, simplified: true).
   */
  function normalizeChord(tok) {
    if (tok == null) return null;
    var s = String(tok).trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/\*+$/, '');
    if (/^\(.*\)$/.test(s)) s = s.slice(1, -1);
    if (/^(N\.?C\.?|n\.c\.?)$/.test(s)) return { symbol: 'N.C.', simplified: false };
    s = s.replace(/6\/9/, '69');
    var m = /^([A-G](?:#|b)?)([^\/]*)(?:\/([A-G](?:#|b)?))?$/.exec(s);
    if (!m) return null;
    var root = m[1], q = m[2].replace(/[()]/g, '').replace(/,/g, ''), bass = m[3] ? '/' + m[3] : '';
    if (!Q_PIECES.test(q)) return null;
    var nq = Q_MAP[q], simplified = false;
    if (nq === undefined) {
      simplified = true;
      nq = /^(m(?!aj)|min|mi|-)/.test(q) ? (/7|9|11|13/.test(q) ? 'm7' : 'm') :
        /maj|M|Δ/.test(q) ? 'maj7' : /dim|°/.test(q) ? 'dim' : /aug|\+/.test(q) ? 'aug' :
        /sus/.test(q) ? (/7|9|11|13/.test(q) ? '7sus4' : 'sus4') : /13/.test(q) ? '13' : /11/.test(q) ? '11' :
        /9/.test(q) ? '9' : /7/.test(q) ? '7' : /6/.test(q) ? '6' : /5/.test(q) ? '5' : '';
    }
    var sym = root + nq + bass;
    if (!TH().parseChord(sym)) { sym = root + nq; simplified = true; if (!TH().parseChord(sym)) return null; }
    return { symbol: sym, simplified: simplified };
  }

  var MARKER_RE = /^(?:\|+:?|:?\|+|\/+|\.+|-+|%|\(?x\s?\d+\)?|\(?\d+\s?x\)?|\(|\)|\*+)$/i;
  /* tokens of a line with their columns; bar lines are separate tokens */
  function lineTokens(line) {
    var out = [], re = /\|+|[^\s|]+/g, m;
    while ((m = re.exec(line))) out.push({ col: m.index, text: m[0] });
    return out;
  }
  /* chord line = only chords and rhythm / bar / repeat markers (optionally a leading "Intro:" label) */
  function chordLineInfo(line) {
    var toks = lineTokens(line);
    if (!toks.length) return null;
    var label = null, items = [], chords = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i].text;
      if (i === 0 && /^[A-Za-z][\w\s-]*:$/.test(t) && !normalizeChord(t.slice(0, -1))) { label = t.slice(0, -1); continue; }
      var c = normalizeChord(t);
      if (c) { items.push({ col: toks[i].col, kind: 'chord', symbol: c.symbol, simplified: c.simplified, text: t }); chords++; continue; }
      if (MARKER_RE.test(t)) { items.push({ col: toks[i].col, kind: 'mark', text: t }); continue; }
      return null;
    }
    if (!chords) return null;
    return { label: label, items: items };
  }

  /* ---------------------------------------------------------- tunings in text */

  var TUNING_WORDS = [
    [/drop\s*-?\s*c\b/i, 'dropC'], [/drop\s*-?\s*d\b/i, 'dropD'], [/dadgad/i, 'dadgad'], [/open\s*g\b/i, 'openG'],
    [/open\s*d\b/i, 'openD'], [/open\s*e\b/i, 'openE'], [/(half|1\/2|½)\s*-?\s*step\s*down|e\s*flat\s*tuning|\beb\s+tuning|\(eb\)|e♭/i, 'halfDown'],
    [/(whole|full|one)\s*-?\s*step\s*down|d\s*standard/i, 'fullDown'], [/\bstandard\b/i, 'standard']
  ];
  var STD6 = [40, 45, 50, 55, 59, 64];
  function nearestTuning(pcs) {   // pcs low -> high (6)
    return pcs.map(function (pc, i) {
      var base = STD6[i], best = null;
      for (var m = base - 8; m <= base + 6; m++) if (((m % 12) + 12) % 12 === pc && (best === null || Math.abs(m - base) < Math.abs(best - base))) best = m;
      return best;
    });
  }
  function parseTuningText(str) {
    if (!str) return null;
    var notes = String(str).match(/[A-Ga-g](?:#|b(?![a-z]))?/g);
    var compact = /^[\sA-Ga-g#b,\-]+$/.test(String(str).trim());
    if (compact && notes && notes.length === 6) return nearestTuning(notes.map(function (n) { return TH().pcOf(n.charAt(0).toUpperCase() + n.slice(1)); }));
    for (var i = 0; i < TUNING_WORDS.length; i++) if (TUNING_WORDS[i][0].test(str)) return GU().tuning(TUNING_WORDS[i][1]);
    return null;
  }
  var ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

  /* metadata lines shared by tabs and chord sheets */
  function readMeta(lines) {
    var meta = {};
    lines.forEach(function (raw) {
      var line = raw.trim(), m;
      if (!line) return;
      if ((m = /^\{\s*(title|t)\s*:\s*([^}]*)\}/i.exec(line))) meta.title = m[2].trim();
      else if ((m = /^\{\s*(subtitle|st|artist|composer)\s*:\s*([^}]*)\}/i.exec(line))) meta.composer = meta.composer || m[2].trim();
      else if ((m = /^\{\s*key\s*:\s*([^}]*)\}/i.exec(line))) meta.key = m[1].trim();
      else if ((m = /^\{\s*capo\s*:\s*(\d+)/i.exec(line))) meta.capo = +m[1];
      else if ((m = /^\{\s*tempo\s*:\s*(\d+)/i.exec(line))) meta.bpm = +m[1];
      else if ((m = /^\{\s*time\s*:\s*(\d+)\s*\/\s*(\d+)/i.exec(line))) meta.timeSig = [+m[1], +m[2]];
      else if ((m = /^\{\s*tuning\s*:\s*([^}]*)\}/i.exec(line))) meta.tuning = parseTuningText(m[1]) || meta.tuning;
      else if ((m = /^(title|song)\s*[:=]\s*(.+)$/i.exec(line))) meta.title = m[2].trim();
      else if ((m = /^(artist|composer|by|words and music by|music by|written by)\s*[:=]?\s*(.+)$/i.exec(line)) && line.length < 80) meta.composer = meta.composer || m[2].trim();
      else if ((m = /^key\s*(?:of)?\s*[:=]?\s*([A-G][#b]?\s*(?:m|min|minor|maj|major)?)\s*$/i.exec(line))) meta.key = m[1].trim();
      if ((m = /\bcapo\s*(?:on|at|:|=|-)?\s*(?:fret\s*)?(\d{1,2}|[ivx]{1,4}\b)(?:st|nd|rd|th)?/i.exec(line)) && !/no\s+capo/i.test(line)) {
        var v = /\d/.test(m[1]) ? +m[1] : ROMAN[m[1].toLowerCase()];
        if (v >= 1 && v <= 12 && meta.capo == null) meta.capo = v;
      }
      if ((m = /\btuning\s*[:=\-]?\s*(.+)$/i.exec(line)) && !/^\{/.test(line)) { var tt = parseTuningText(m[1]); if (tt) meta.tuning = tt; }
      else if (!meta.tuning && /^(drop\s*[cd]|dadgad|open\s*[gde]|half\s*step\s*down|eb\s*tuning)\b/i.test(line)) meta.tuning = parseTuningText(line);
      if ((m = /(\d{2,3})\s*bpm\b/i.exec(line)) || (m = /\btempo\s*[:=]?\s*(\d{2,3})\b/i.exec(line))) { if (+m[1] >= 30 && +m[1] <= 300 && meta.bpm == null) meta.bpm = +m[1]; }
      if (!meta.timeSig && (m = /\b(?:time(?:\s*signature)?\s*[:=]?\s*)(\d{1,2})\s*\/\s*(\d{1,2})\b/i.exec(line))) meta.timeSig = [+m[1], +m[2]];
    });
    return meta;
  }
  var SECTION_RE = /^\s*(intro|verse|chorus|pre-?\s?chorus|bridge|outro|interlude|solo|instrumental|refrain|coda|ending|hook|break|riff|tag|turnaround|middle 8)(\s*\d+)?\s*:?\s*$/i;
  function sectionName(line) {
    var m, s = line.trim();
    if ((m = /^\[([^\]]+)\]$/.exec(s)) && !normalizeChord(m[1])) return m[1].trim();
    if ((m = /^\{\s*(?:c|comment|ci|cb|comment_italic|comment_box)\s*:\s*([^}]*)\}$/i.exec(s))) return m[1].trim();
    if ((m = /^\{\s*(?:start_of_|so)(chorus|verse|bridge|tab|c|v|b|t)\b[^}]*\}$/i.exec(s))) {
      var k = m[1].toLowerCase();
      return { c: 'Chorus', chorus: 'Chorus', v: 'Verse', verse: 'Verse', b: 'Bridge', bridge: 'Bridge', t: 'Tab', tab: 'Tab' }[k];
    }
    if ((m = SECTION_RE.exec(s))) return s.replace(/:$/, '').trim().replace(/^./, function (c) { return c.toUpperCase(); });
    return null;
  }
  function isMetaLine(line) {
    var s = line.trim();
    return /^\{[^}]*\}$/.test(s) || /^(title|song|artist|composer|by|key|capo|tuning|tempo|bpm|time|album|year|difficulty|author)\b\s*[:=]?/i.test(s) && s.length < 80;
  }

  /* ------------------------------------------------------------- ASCII tab */

  var TAB_CHARS = /[-0-9|hpbr\/\\s~xX()<>\[\].*=^vtTPM ]/;
  function tabLineInfo(line) {
    var raw = String(line).replace(/\t/g, '    ').replace(/\s+$/, '');
    var i = 0;
    while (i < raw.length && raw.charAt(i) === ' ') i++;
    var label = null, lm = /^([A-Ga-g](?:#|b(?=[\s|:\-]))?)/.exec(raw.slice(i));
    if (lm && /^[\s|:\-)\]]/.test(raw.slice(i + lm[1].length))) { label = lm[1]; i += label.length; }
    while (raw.charAt(i) === ' ') i++;
    if (/[:)\]]/.test(raw.charAt(i))) i++;
    var body = raw.slice(i);
    if (!label && !/^[|\-]/.test(body)) return null;
    var lastBar = body.lastIndexOf('|'), repeat = 1;
    if (lastBar >= 0 && !/-/.test(body.slice(lastBar + 1))) {
      var tail = body.slice(lastBar + 1), rm = /x\s*(\d+)|(\d+)\s*x/i.exec(tail);
      if (rm) repeat = clamp(+(rm[1] || rm[2]), 1, 16);
      body = body.slice(0, lastBar + 1);
    }
    var dashes = 0, bad = 0, nonSpace = 0;
    for (var k = 0; k < body.length; k++) {
      var ch = body.charAt(k);
      if (ch === '-') dashes++;
      if (ch !== ' ') nonSpace++;
      if (!TAB_CHARS.test(ch)) bad++;
    }
    if (dashes < 4 || bad > nonSpace * 0.1 || dashes < nonSpace * 0.4) return null;
    return { label: label, body: body, bodyStart: i, repeat: repeat };
  }

  function scanTabBody(body) {
    var notes = [], bars = [], i = 0, n = body.length, last = null;
    function fretAt(p) {
      var j = p + 1;
      if (j < n && /\d/.test(body.charAt(j)) && +body.slice(p, j + 1) <= 24) j++;
      return { f: +body.slice(p, j), end: j };
    }
    while (i < n) {
      var ch = body.charAt(i);
      if (ch === '|') { bars.push(i); i++; continue; }
      if (/\d/.test(ch)) {
        var fa = fretAt(i), note = { col: i, f: fa.f, wide: fa.end - i > 1 };
        var k = i - 1;
        if (body.charAt(k) === '(') { note.ghost = true; k--; }
        if (body.charAt(k) === '<' || body.charAt(k) === '[') { note.harmonic = true; k--; }
        var pc = body.charAt(k);
        if (last && (pc === 'h' || pc === 'p')) note.tech = pc;
        else if (last && (pc === '/' || pc === '\\' || pc === 's')) note.tech = 's';
        i = fa.end;
        while (i < n && /[)>\]]/.test(body.charAt(i))) i++;
        if (body.charAt(i) === 'b') {
          i++;
          var bm = /^\(?(\d{1,2})\)?/.exec(body.slice(i));
          var target = bm ? +bm[1] : note.f + 2;
          if (bm) i += bm[0].length;
          note.bend = target > note.f ? clamp(target - note.f, 1, 3) : 2;
          if (body.charAt(i) === 'r') {
            var rcol = i;
            i++;
            var rm = /^\(?(\d{1,2})\)?/.exec(body.slice(i));
            if (rm) { rcol = i; i += rm[0].length; }
            notes.push(note);
            note = { col: rcol, f: note.f, release: true, wide: note.wide };
          }
        }
        while (body.charAt(i) === '~') { note.vib = true; i++; }
        notes.push(note); last = note;
        continue;
      }
      if (ch === 'x' || ch === 'X') { last = { col: i, f: 'x', dead: true }; notes.push(last); i++; continue; }
      if (ch === '~' && last) { last.vib = true; i++; continue; }
      i++;
    }
    return { notes: notes, bars: bars };
  }

  /* find 6-line tab systems in a list of lines */
  function findTabSystems(lines, warnings) {
    var infos = lines.map(tabLineInfo), systems = [], i = 0;
    while (i < lines.length) {
      if (!infos[i]) { i++; continue; }
      var j = i;
      while (j < lines.length && infos[j]) j++;
      var block = [];
      for (var k = i; k < j; k++) block.push({ idx: k, info: infos[k] });
      if (block.length >= 4) {
        if (block.length > 6 && block.length % 6 !== 0) {
          var labeled = block.filter(function (b) { return b.info.label; });
          if (labeled.length === 6 || labeled.length % 6 === 0) block = labeled;
        }
        if (block.length % 6 === 0) {
          for (var c = 0; c < block.length; c += 6) systems.push({ lines: block.slice(c, c + 6), strings: 6 });
        } else if (block.length === 4) {
          systems.push({ lines: block, strings: 4 });
          if (warnings && warnings.indexOf(BASS_WARN) < 0) warnings.push(BASS_WARN);
        } else if (block.length === 7) {
          systems.push({ lines: block.slice(0, 6), strings: 6 });
          if (warnings && warnings.indexOf(SEVEN_WARN) < 0) warnings.push(SEVEN_WARN);
        } else if (warnings) warnings.push('A tab block with ' + block.length + ' lines (line ' + (i + 1) + ') was skipped: guitar tab needs six lines.');
      }
      i = j;
    }
    // string order: normally the top line is the thinnest string; "D ... d" or "E ... e" (capital letter on top,
    // small letter at the bottom) means the tab was written low string first
    systems.forEach(function (sys) {
      var top = sys.lines[0].info.label, bot = sys.lines[sys.lines.length - 1].info.label;
      var lowFirst = sys.strings === 6 && top && bot && /^[A-G]/.test(top) && /^[a-g]/.test(bot);
      sys.order = lowFirst ? sys.lines.slice().reverse() : sys.lines.slice();
    });
    return systems;
  }
  var BASS_WARN = 'This looks like 4-string bass tab: it was placed on the guitar\'s four lowest strings (same frets, one octave higher).';
  var SEVEN_WARN = 'This looks like 7-string guitar tab: the lowest string was left out.';

  /* tuning from the string labels (top line = string 1) */
  function tuningFromLabels(sys) {
    if (sys.strings !== 6) return null;
    var labels = sys.order.map(function (l) { return l.info.label; });
    if (labels.some(function (l) { return !l; })) return null;
    var pcs = labels.map(function (l) { return TH().pcOf(l.charAt(0).toUpperCase() + l.slice(1)); });
    if (pcs.some(function (p) { return p == null; })) return null;
    return nearestTuning(pcs.slice().reverse());
  }

  /* snap positions (beats) to the coarsest grid (8ths, 16ths, 32nds) that keeps every onset distinct and fits well */
  function quantBar(xs, bb, strict) {
    var grids = [0.5, 0.25, 0.125];
    for (var gi = 0; gi < grids.length; gi++) {
      var g = grids[gi], ok = true, q = [], err = 0, last = gi === grids.length - 1 && !strict;
      for (var i = 0; i < xs.length; i++) {
        var v = Math.round(xs[i] / g) * g;
        if (Math.abs(v - xs[i]) > 0.3 * g + 0.05 && !last) { ok = false; break; }
        if (v > bb - g) v = bb - g;
        if (i && v <= q[i - 1] + 1e-9) { if (!last) { ok = false; break; } v = q[i - 1] + g; }
        err += Math.abs(v - xs[i]);
        q.push(v);
      }
      if (ok) return { q: q, grid: g, err: xs.length ? err / xs.length : 0 };
    }
    return null;
  }
  /* columns of the onsets inside one bar -> beats. The bar's content runs from column cs over w columns; tab writers
     usually leave a dash or two after the bar line, so the leading offset that fits the grid best is used. */
  /* Two readings are tried: "proportional" (the bar's width is the bar's length) and "even spacing" (the typical gap
     between notes, gapCols, is one eighth / sixteenth / quarter note everywhere, which is how most people type tab:
     they keep the dashes even and don't pad a bar to its exact length). The reading whose onsets sit best on the grid wins. */
  function fitBar(cols, cs, w, bb, maxLead, gapCols) {
    var best = null;
    var lim = cols.length ? Math.min(cols[0] - cs, maxLead) : 0;
    var spans = [{ span: null, bonus: 0 }];
    if (gapCols > 0 && cols.length >= 2) {
      [0.5, 0.25, 1].forEach(function (unit) {   // beats per typical gap
        var span = gapCols / unit * bb, slots = w / (gapCols / unit);
        if (slots > bb * 0.55 && slots < bb * 1.6) spans.push({ span: span, bonus: -0.06, unit: unit });
      });
    }
    for (var lead = 0; lead <= lim; lead++) {
      spans.forEach(function (sp) {
        var span = sp.span || Math.max(1, w - lead);
        var xs = cols.map(function (c) { return Math.max(0, (c - cs - lead) / span * bb); });
        if (sp.span && xs[xs.length - 1] > bb - Math.min(0.25, sp.unit) + 0.05) return;   // even reading must fit in the bar
        var r = quantBar(xs, bb, lead < lim) || quantBar(xs, bb, false);
        if (!r) return;
        var cost = r.err + (r.grid === 0.25 ? 0.12 : r.grid === 0.125 ? 0.3 : 0) + lead * 0.005 + sp.bonus;
        if (!best || cost < best.cost) best = { cost: cost, q: r.q, lead: lead, span: span };
      });
    }
    return best || { q: cols.map(function (c, i) { return i * 0.25; }), lead: 0, span: Math.max(1, w) };
  }

  /**
   * Plain-text ASCII guitar tab -> Score. Rhythm is inferred from the column spacing (proportional within each bar,
   * quantised to 8ths or 16ths), so score.approximateRhythm = true.
   */
  function fromTabText(text, opts) {
    opts = opts || {};
    var warnings = [];
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
    var systems = findTabSystems(lines, warnings);
    if (!systems.length) fail("No guitar tab was found in this text. Tab needs six lines like e|---0---| (one per string).");
    var meta = readMeta(lines.filter(function (l, i) { return !tabLineInfo(l); }));
    var timeSig = opts.timeSig || meta.timeSig || [4, 4], bb = barBeats(timeSig);
    var tun = opts.tuning ? GU().tuning(opts.tuning) : meta.tuning || null;
    if (!tun) {
      var lt = tuningFromLabels(systems[0]);
      if (lt) {
        if (systems.some(function (s) { var x = tuningFromLabels(s); return x && x.join() !== lt.join(); })) warnings.push('The string names change between tab lines; the first ones were used.');
        tun = lt;
      }
    }
    if (!tun) tun = GU().tuning('standard');
    var capo = opts.capo != null ? opts.capo : meta.capo || 0;

    // scan every system
    var gaps = [];
    systems.forEach(function (sys) {
      var order = sys.order;
      sys.scans = order.map(function (l, k) {
        var sc = scanTabBody(l.info.body);
        sc.s = sys.strings === 4 ? k + 3 : k + 1;
        return sc;
      });
      sys.width = Math.max.apply(null, order.map(function (l) { return l.info.body.length; }));
      sys.repeat = Math.max.apply(null, order.map(function (l) { return l.info.repeat; }));
      sys.topStart = sys.lines[0].info.bodyStart;
      // events: notes on different strings in the same column (two-digit frets may shift a column)
      var all = [];
      sys.scans.forEach(function (sc) { sc.notes.forEach(function (n) { n.s = sc.s; all.push(n); }); });
      all.sort(function (a, b) { return a.col - b.col || a.s - b.s; });
      var evs = [];
      all.forEach(function (n) {
        var e = evs[evs.length - 1];
        var tol = e && (e.wide || n.wide) ? 1 : 0;
        if (e && n.col - e.col <= tol && !e.strings[n.s]) { e.notes.push(n); e.strings[n.s] = 1; if (n.wide) e.wide = true; }
        else evs.push({ col: n.col, notes: [n], strings: (function () { var o = {}; o[n.s] = 1; return o; })(), wide: !!n.wide });
      });
      sys.events = evs;
      // bar lines: columns where at least half the lines have '|'
      var cnt = {};
      sys.scans.forEach(function (sc) { sc.bars.forEach(function (c) { cnt[c] = (cnt[c] || 0) + 1; }); });
      sys.bars = Object.keys(cnt).map(Number).filter(function (c) { return cnt[c] >= Math.ceil(sys.scans.length / 2); }).sort(function (a, b) { return a - b; });
      // drop double bar lines (adjacent columns)
      sys.bars = sys.bars.filter(function (c, k) { return k === 0 || c - sys.bars[k - 1] > 1; });
      for (var k = 1; k < evs.length; k++) {
        var between = sys.bars.some(function (c) { return c > evs[k - 1].col && c < evs[k].col; });
        if (!between) gaps.push(evs[k].col - evs[k - 1].col);
      }
    });
    gaps.sort(function (a, b) { return a - b; });
    var medGap = gaps.length ? Math.max(1, gaps[gaps.length >> 1]) : 3;
    var leadMax = Math.max(2, medGap);

    var events = [], chordsAt = [], sections = [], t0 = 0, anyBars = false, barEnds = [];
    systems.forEach(function (sys) {
      // segments between bar lines
      var cuts = sys.bars, segs = [];
      var bounds = [-1].concat(cuts).concat([sys.width]);
      for (var k = 0; k + 1 < bounds.length; k++) {
        var a = bounds[k], b = bounds[k + 1];
        if (b - a - 1 < 1 && !(k > 0 && k + 1 < bounds.length - 1)) continue;
        var inner = k > 0 && k + 1 < bounds.length - 1;
        var evs = sys.events.filter(function (e) { return e.col > a && e.col < b; });
        if (!evs.length && (!inner || b - a - 1 < 2)) continue;
        segs.push({ a: a, b: b, evs: evs });
      }
      var barMode = cuts.length >= 2;
      if (barMode) anyBars = true;
      var sysEvents = [], sysLen;
      // column -> beat inside this system (bars: proportional per bar; no bars: one median gap = an eighth note)
      var colToBeat;
      if (barMode) {
        segs.forEach(function (sg, si) {
          var w = sg.b - sg.a - 1, cs = sg.a + 1;
          var fit = fitBar(sg.evs.map(function (e) { return e.col; }), cs, w, bb, leadMax, medGap);
          sg.map = function (col) { return (col - cs - fit.lead) / fit.span * bb; };
          sg.evs.forEach(function (e, k) { e.t = si * bb + fit.q[k]; sysEvents.push(e); });
          barEnds.push(t0 + (si + 1) * bb);
        });
        sysLen = segs.length * bb;
        // chord names: snap to the beat (a name written just after a bar line belongs to beat 1)
        colToBeat = function (col) {
          for (var si = 0; si < segs.length; si++) if (col < segs[si].b || si === segs.length - 1) return si * bb + clamp(Math.floor(Math.max(0, segs[si].map(col)) + 0.35), 0, bb - 1);
          return 0;
        };
      } else {
        var c0 = sys.events.length ? sys.events[0].col : 0;   // no bar lines: the music starts at the first note
        var raw = sys.events.map(function (e) { return (e.col - c0) / medGap * 0.5; });
        var q = [];
        raw.forEach(function (x, k) { var v = Math.round(x * 4) / 4; if (k && v <= q[k - 1]) v = q[k - 1] + 0.25; q.push(v); });
        sys.events.forEach(function (e, k) { e.t = q[k]; sysEvents.push(e); });
        var lastT = q.length ? q[q.length - 1] + 0.5 : 0;
        sysLen = Math.max(lastT, Math.ceil(((sys.width - c0) / medGap * 0.5) * 2) / 2);
        colToBeat = function (col) { return Math.max(0, Math.floor((col - c0) / medGap * 0.5 + 0.35)); };
      }
      // chord names written above the system, section names above that
      var above = sys.lines[0].idx - 1;
      var chordLine = above >= 0 ? chordLineInfo(lines[above]) : null;
      var sysChords = [];
      if (chordLine) {
        chordLine.items.forEach(function (it) {
          if (it.kind !== 'chord') return;
          sysChords.push({ t: colToBeat(it.col - sys.topStart), symbol: it.symbol === 'N.C.' ? null : it.symbol });
        });
        above--;
      }
      for (var up = above; up >= 0 && up >= above - 2; up--) {
        if (!lines[up].trim()) continue;
        var sn = sectionName(lines[up]);
        if (sn) sections.push({ name: sn, at: t0 });
        break;
      }
      for (var r = 0; r < sys.repeat; r++) {
        var off = t0 + r * sysLen;
        sysEvents.forEach(function (e) { events.push({ t: off + e.t, notes: e.notes }); });
        sysChords.forEach(function (c) { chordsAt.push({ t: off + c.t, symbol: c.symbol }); });
        if (r > 0 && barMode) for (var bi = 0; bi < segs.length; bi++) barEnds.push(off + (bi + 1) * bb);
      }
      t0 += sysLen * sys.repeat;
    });
    if (!events.length) fail('This tab has no notes in it.');
    events.sort(function (a, b) { return a.t - b.t; });
    var total = Math.ceil(t0 / bb - 1e-9) * bb;
    var notes = [];
    events.forEach(function (e, k) {
      var next = k + 1 < events.length ? events[k + 1].t : null;
      var barEnd = null;
      for (var bi = 0; bi < barEnds.length; bi++) if (barEnds[bi] > e.t + 1e-9) { barEnd = barEnds[bi]; break; }
      var end = next != null ? next : barEnd != null ? barEnd : Math.min(total, e.t + 1);
      if (end <= e.t) end = e.t + 0.25;
      e.notes.forEach(function (n) {
        if (n.f !== 'x' && n.f > 24) return;
        notes.push(noteObj(e.t, end - e.t, n.s, n.f, tun, capo, {
          dead: n.dead, tech: n.tech, bend: n.bend, release: n.release, vib: n.vib, vel: n.ghost ? 0.45 : 0.8
        }));
      });
    });
    var chords = finishLane(chordsAt, total);
    warnings.unshift('The rhythm was guessed from the spacing of the tab' + (anyBars ? ' inside each bar' : '') + ', so note lengths are approximate.');
    var score = guitarScore({
      title: opts.title || meta.title || firstTitleLine(lines) || titleFromFileName(opts.fileName),
      composer: meta.composer || '', bpm: opts.bpm || meta.bpm || 80, timeSig: timeSig, key: meta.key || null,
      tuning: tun, capo: capo, totalBeats: total, approximateRhythm: true, warnings: warnings, source: 'tab'
    }, notes, { chords: chords });
    if (sections.length) score.sections = sections;
    return score;
  }
  function firstTitleLine(lines) {
    for (var i = 0; i < Math.min(lines.length, 6); i++) {
      var s = lines[i].trim();
      if (!s) continue;
      if (tabLineInfo(lines[i]) || chordLineInfo(lines[i]) || sectionName(s) || isMetaLine(s) || /\[[^\]]+\]/.test(s)) return null;
      if (s.length <= 60 && (i + 1 >= lines.length || !lines[i + 1].trim() || isMetaLine(lines[i + 1]))) return s.replace(/^#+\s*/, '');
      return null;
    }
    return null;
  }

  /* ---------------------------------------------------------- chord sheets */

  function inlineChords(line) {
    var re = /\[([^\]]+)\]/g, m, out = [], text = '', last = 0, any = false;
    while ((m = re.exec(line))) {
      var c = normalizeChord(m[1]);
      if (!c) return null;
      text += line.slice(last, m.index);
      out.push({ col: text.length, kind: 'chord', symbol: c.symbol, simplified: c.simplified, text: m[1] });
      last = m.index + m[0].length; any = true;
    }
    if (!any) return null;
    text += line.slice(last);
    return { items: out, text: text.replace(/\s+/g, ' ').trim() };
  }

  /* chord items of one line -> [{symbol, beats}] following the line's own rhythm hints */
  function lineChordBeats(items, bb, withLyrics, inline) {
    var hasBars = items.some(function (it) { return it.kind === 'mark' && /\|/.test(it.text); });
    var hasBeats = items.some(function (it) { return it.kind === 'mark' && /^(\/+|\.+)$/.test(it.text); });
    var out = [], repeat = 1, lastBar = null;
    items.forEach(function (it) { var m; if (it.kind === 'mark' && (m = /x\s?(\d+)|(\d+)\s?x/i.exec(it.text))) repeat = clamp(+(m[1] || m[2]), 1, 16); });
    if (hasBars) {
      var bars = [[]];
      items.forEach(function (it) {
        if (it.kind === 'mark' && /\|/.test(it.text)) { bars.push([]); return; }
        bars[bars.length - 1].push(it);
      });
      bars.forEach(function (bar) {
        if (bar.length === 1 && bar[0].text === '%' && lastBar) { out = out.concat(lastBar); return; }
        var ch = [];
        bar.forEach(function (it) {
          if (it.kind === 'chord') ch.push({ symbol: it.symbol, beats: 1, marks: 0 });
          else if (/^(\/+|\.+)$/.test(it.text) && ch.length) { ch[ch.length - 1].marks += it.text.length; }
        });
        if (!ch.length) return;
        var marked = ch.some(function (c) { return c.marks; });
        var res = ch.map(function (c) { return { symbol: c.symbol, beats: marked ? 1 + c.marks : bb / ch.length }; });
        lastBar = res; out = out.concat(res);
      });
    } else if (hasBeats) {
      items.forEach(function (it) {
        if (it.kind === 'chord') out.push({ symbol: it.symbol, beats: 1 });
        else if (/^(\/+|\.+)$/.test(it.text) && out.length) out[out.length - 1].beats += it.text.length;
      });
    } else {
      var ch2 = items.filter(function (it) { return it.kind === 'chord'; });
      for (var i = 0; i < ch2.length; i++) {
        // two chords squeezed over neighbouring syllables share one bar
        var nx = ch2[i + 1];
        // (inline [G] chords take no room in the lyric: only a syllable or two between them counts as squeezed)
        if (withLyrics && nx && bb % 2 === 0 && nx.col - ch2[i].col <= (inline ? 3 : ch2[i].text.length + 3)) {
          out.push({ symbol: ch2[i].symbol, beats: bb / 2 }, { symbol: nx.symbol, beats: bb / 2 });
          i++;
        } else out.push({ symbol: ch2[i].symbol, beats: bb });
      }
    }
    var all = [];
    for (var r = 0; r < repeat; r++) all = all.concat(out);
    return all;
  }

  /**
   * Chord sheet -> Score with a chord lane (no notes). Understands chords written above lyrics, ChordPro inline chords
   * ("[G]Amazing [C]grace"), chord-only lines with bars "| G / / / | C . D . |", repeat marks "x2", section headers
   * ("[Chorus]", "Verse 2:", {soc}) and ChordPro directives. One bar per chord unless the line says otherwise.
   */
  function fromChordSheet(text, opts) {
    opts = opts || {};
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
    var meta = readMeta(lines);
    var timeSig = opts.timeSig || meta.timeSig || [4, 4], bb = barBeats(timeSig);
    var warnings = [], lane = [], lyrics = [], sections = [], t = 0, lastSym = null, simplified = {}, inTab = false, skippedTab = false;
    function addChords(list) {
      list.forEach(function (c) {
        var sym = c.symbol === 'N.C.' ? null : c.symbol;
        lane.push({ t: t, d: c.beats, symbol: sym });
        t += c.beats;
        if (sym) lastSym = sym;
      });
    }
    function holdBar() { lane.push({ t: t, d: bb, symbol: lastSym }); t += bb; }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], s = line.trim();
      if (!s) continue;
      if (/^\{\s*(start_of_tab|sot)\b/i.test(s)) { inTab = true; skippedTab = true; continue; }
      if (/^\{\s*(end_of_tab|eot)\b/i.test(s)) { inTab = false; continue; }
      if (inTab || tabLineInfo(line)) { if (!inTab) skippedTab = true; continue; }
      var sec = sectionName(s);
      if (sec) { if (sec !== 'Tab') sections.push({ name: sec, at: t }); continue; }
      if (isMetaLine(s) || /^\{[^}]*\}$/.test(s)) continue;
      if (/^#/.test(s) && i !== firstContentLine(lines)) continue;   // ChordPro comment
      var cl = chordLineInfo(line);
      if (cl) {
        if (cl.label) sections.push({ name: cl.label.replace(/^./, function (c) { return c.toUpperCase(); }), at: t });
        cl.items.forEach(function (it) { if (it.simplified) simplified[it.text] = it.symbol; });
        // the next line is the lyric under these chords?
        var nxt = lines[i + 1], lyric = nxt != null && nxt.trim() && !chordLineInfo(nxt) && !sectionName(nxt.trim()) && !tabLineInfo(nxt) && !isMetaLine(nxt.trim()) && !inlineChords(nxt) ? nxt : null;
        var start = t;
        addChords(lineChordBeats(cl.items, bb, !!lyric));
        if (lyric) { lyrics.push({ t: start, text: lyric.trim().replace(/\s+/g, ' ') }); i++; }
        continue;
      }
      var inl = inlineChords(line);
      if (inl) {
        inl.items.forEach(function (it) { if (it.simplified) simplified[it.text] = it.symbol; });
        var st = t;
        addChords(lineChordBeats(inl.items, bb, !!inl.text, true));
        if (inl.text) lyrics.push({ t: st, text: inl.text });
        continue;
      }
      if (i === firstContentLine(lines) && !meta.title && s.length <= 60 && (!lines[i + 1] || !lines[i + 1].trim() || isMetaLine(lines[i + 1]))) { meta.title = s.replace(/^#+\s*/, ''); continue; }
      // a lyric line without chords: the last chord carries on for a bar
      lyrics.push({ t: t, text: s.replace(/\s+/g, ' ') });
      holdBar();
    }
    if (!lane.some(function (c) { return c.symbol; })) fail('No chords were found in this text. Chords can be written above the lyrics or inline like [G].');
    // trailing lyric-only bars after the last chord stay; leading ones without any chord are N.C.
    var chords = finishLane(lane.map(function (c) { return { t: c.t, d: c.d, symbol: c.symbol }; }), t);
    var keys = Object.keys(simplified);
    if (keys.length) warnings.push('Some chords were simplified to ones the app knows: ' + keys.slice(0, 8).map(function (k) { return k + ' → ' + simplified[k]; }).join(', ') + (keys.length > 8 ? ', …' : '') + '.');
    if (skippedTab) warnings.push('Tab sections inside this chord sheet were skipped (import them separately as tab).');
    warnings.unshift('Each chord was given one bar unless the sheet showed the rhythm, so the timing is approximate.');
    var pattern = opts.strum || (timeSig[0] === 6 && timeSig[1] === 8 ? 'D-UD-U' : bb === 3 ? 'D-DUDU' : 'D-DU-UDU');
    var total = Math.ceil(t / bb - 1e-9) * bb;
    var score = guitarScore({
      title: opts.title || meta.title || titleFromFileName(opts.fileName), composer: meta.composer || '',
      bpm: opts.bpm || meta.bpm || 80, timeSig: timeSig, key: meta.key || null,
      tuning: meta.tuning || GU().tuning('standard'), capo: opts.capo != null ? opts.capo : meta.capo || 0,
      totalBeats: total, approximateRhythm: true, warnings: warnings, source: 'chordsheet', kind: 'chords'
    }, [], { chords: chords, strums: GU().strumEvents(chords, pattern, timeSig) });
    score.strum = pattern;
    score.lyrics = lyrics;
    if (sections.length) score.sections = sections;
    return score;
  }
  function firstContentLine(lines) {
    for (var i = 0; i < lines.length; i++) if (lines[i].trim()) return i;
    return -1;
  }

  /* ---------------------------------------------------------------- text */

  var GTAB_TOKEN = /^(?:[DU]?(?:[1-6]:(?:x|\d{1,2})[hps]?(?:b[123]?|r)?v?(?:@[1-4T])?!?)(?:\+[1-6]:(?:x|\d{1,2})[hps]?(?:b[123]?|r)?v?(?:@[1-4T])?!?)*|r)\/(?:\d+:\d+|\d*\.?\d+)$/;
  /** What kind of text is this? 'musicxml' | 'tab' | 'gtab' | 'chords' | null */
  function detectText(text) {
    var s = String(text || '');
    if (/^\s*</.test(s) && /<score-(partwise|timewise)/.test(s.slice(0, 5000))) return 'musicxml';
    var lines = s.replace(/\r\n?/g, '\n').split('\n');
    var toks = s.replace(/\|/g, ' ').split(/\s+/).filter(Boolean);
    if (toks.length && toks.filter(function (x) { return GTAB_TOKEN.test(x); }).length >= toks.length * 0.9) return 'gtab';
    var systems = findTabSystems(lines, null);
    var chordish = 0;
    lines.forEach(function (l) { if (!tabLineInfo(l) && (chordLineInfo(l) || inlineChords(l))) chordish++; });
    // a tab usually has one chord line per system at most; a song sheet has many chord lines and maybe a riff or two
    if (systems.length && systems.length * 2 >= chordish) return 'tab';
    if (chordish) return 'chords';
    if (systems.length) return 'tab';
    return null;
  }

  /** Pasted or loaded text -> Score (ASCII tab, chord sheet / ChordPro, GTab, or MusicXML). */
  function fromText(text, opts) {
    opts = opts || {};
    var kind = opts.kind || detectText(text);
    if (kind === 'musicxml') return fromMusicXML(text, opts.fileName, opts);
    if (kind === 'tab') return fromTabText(text, opts);
    if (kind === 'chords') return fromChordSheet(text, opts);
    if (kind === 'gtab') {
      var song = { title: opts.title || titleFromFileName(opts.fileName), tab: String(text).trim(), bpm: opts.bpm || 80, timeSig: opts.timeSig || [4, 4], tuning: opts.tuning || 'standard', capo: opts.capo || 0 };
      var sc = GU().songToScore(song);
      sc.notes.forEach(function (n) { n.vel = n.accent ? 0.95 : 0.75; });
      var bb = barBeats(song.timeSig);
      sc.totalBeats = Math.ceil(sc.totalBeats / bb - 1e-9) * bb;
      sc.warnings = []; sc.source = 'gtab'; sc.approximateRhythm = false; sc.tuningName = tuningName(sc.tuning);
      return sc;
    }
    fail("Couldn't find guitar tab or chords in this text. Paste tab (six lines like e|---0---|) or a chord sheet (chords above the lyrics, or [G] inline).");
  }

  /* =================================================================== AUDIO */

  var SR = 22050;
  var config = {
    engine: 'auto',                 // 'auto' | 'basic-pitch' | 'builtin'
    modelUrls: null,                // override list of model.json URLs
    tfjsUrls: null,                 // override list of TF.js script URLs
    loadTimeoutMs: 45000,
    batchWindows: 1,
    // Basic Pitch note-creation parameters, tuned for guitar (test/importer/tune-audio.js: phrases rendered from
    // recorded steel, nylon and clean electric guitar notes; note F1 0.84 -> 0.89, precision 0.79 -> 0.95 vs the piano settings):
    // a higher onset threshold (a pick attack makes the onset head fire on neighbouring pitches) and no inferred
    // onsets (they split ringing notes)
    bp: { onsetThresh: 0.65, frameThresh: 0.3, minNoteLen: 5, inferOnsets: false, melodia: false, energyTol: 11 },
    // transcription clean-up per engine: drop weak companion onsets and re-onsets of strings that keep ringing
    cleanBp: { reonset: 0.85, weakOnset: 0.15, ghostOnsetRatio: 0.95 },
    cleanBuiltin: {},
    builtin: {},
    // pitches a guitar can sound (C2 for drop C .. F#6 just above the 24th fret, with a little margin): transcribed
    // notes outside it are overtones or noise, not guitar notes
    range: [35, 90],
    timeOffset: 0                   // seconds added to every transcribed onset (latency calibration)
  };

  var engineState = { engine: 'basic-pitch', ready: false, error: null, modelUrl: null, backend: null, tfjsVersion: null };
  var modelPromise = null;

  function audioEngineInfo() {
    var forced = config.engine === 'builtin';
    return {
      engine: forced ? 'builtin' : engineState.engine, ready: forced ? true : engineState.ready,
      modelUrl: engineState.modelUrl, backend: engineState.backend,
      tfjsVersion: engineState.tfjsVersion, error: engineState.error
    };
  }

  function loadScript(url, integrity, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout loading ' + url)); } }, timeoutMs);
      s.src = url; s.async = true;
      if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
      s.onload = function () { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      s.onerror = function () { if (!done) { done = true; clearTimeout(timer); s.remove(); reject(new Error('failed to load ' + url)); } };
      (document.head || document.documentElement).appendChild(s);
    });
  }

  async function loadTf() {
    if (window.tf && window.tf.loadGraphModel) return window.tf;
    // The TF.js bundle contains regenerator-runtime, which does `regeneratorRuntime = r` in strict mode and, when that
    // throws, falls back to Function("r", ...) — an eval that a Content-Security-Policy without 'unsafe-eval' blocks,
    // killing the whole script. Pre-declaring the global makes the plain assignment succeed (no eval needed).
    if (!('regeneratorRuntime' in window)) { try { window.regeneratorRuntime = undefined; } catch (e) { /* ignore */ } }
    var urls = config.tfjsUrls || TFJS_URLS, lastErr = null;
    for (var i = 0; i < urls.length; i++) {
      try {
        var sri = /@tensorflow\/tfjs@4\.22\.0\/dist\/tf\.min\.js$/.test(urls[i]) && TFJS_SRI.indexOf('__') < 0 ? TFJS_SRI : null;
        await loadScript(urls[i], sri, config.loadTimeoutMs);
        if (window.tf && window.tf.loadGraphModel) return window.tf;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('TensorFlow.js not available');
  }

  function modelCandidates() {
    if (config.modelUrls) return config.modelUrls.slice();
    var list = [];
    var proto = (typeof location !== 'undefined' && location && location.protocol) || '';
    if (proto === 'http:' || proto === 'https:') {
      try { list.push(new URL(MODEL_LOCAL_URL, document.baseURI).href); } catch (e) { list.push(MODEL_LOCAL_URL); }
    }
    list.push(MODEL_CDN_URL);
    return list;
  }

  function withTimeout(promise, ms, what) {
    return Promise.race([promise, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout: ' + what)); }, ms); })]);
  }

  /* The hosted page can only serve .json (not .bin), so the weights ship base64-encoded in weights.json */
  async function loadLocalModel(tf, url) {
    var base = url.replace(/model\.json$/, '');
    var r1 = await fetch(url), r2 = await fetch(base + 'weights.json');
    if (!r1.ok || !r2.ok) throw new Error('local model missing');
    var mj = await r1.json(), wj = await r2.json();
    var bin = atob(wj.b64), bytes = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    var specs = [];
    (mj.weightsManifest || []).forEach(function (g) { specs = specs.concat(g.weights); });
    return tf.loadGraphModel(tf.io.fromMemory({ modelTopology: mj.modelTopology, weightSpecs: specs, weightData: bytes.buffer,
      format: mj.format, generatedBy: mj.generatedBy, convertedBy: mj.convertedBy, signature: mj.signature, userDefinedMetadata: mj.userDefinedMetadata }));
  }

  function ensureBasicPitch(onStatus) {
    if (modelPromise) return modelPromise;
    modelPromise = (async function () {
      onStatus && onStatus('Loading the transcription engine…');
      var tf = await loadTf();
      try { await tf.ready(); } catch (e) { /* default backend failed; try cpu */ await tf.setBackend('cpu'); await tf.ready(); }
      engineState.tfjsVersion = tf.version && (tf.version.tfjs || tf.version['tfjs-core']) || null;
      var urls = modelCandidates(), lastErr = null;
      for (var i = 0; i < urls.length; i++) {
        try {
          onStatus && onStatus('Loading the transcription model…');
          var model = await withTimeout(/models\/basic-pitch\/model\.json$/.test(urls[i]) && urls[i].indexOf('cdn.jsdelivr') < 0 ? loadLocalModel(tf, urls[i]) : tf.loadGraphModel(urls[i]), config.loadTimeoutMs, 'model');
          engineState.modelUrl = urls[i];
          // warm up (compiles shaders) and verify the output shapes
          var probe = tf.zeros([1, BP_WIN, 1]);
          var outs = model.execute(probe, ['Identity_1', 'Identity_2']);
          var shape = outs[0].shape;
          probe.dispose(); outs.forEach(function (t) { t.dispose(); });
          if (shape[1] !== 172 || shape[2] !== 88) throw new Error('unexpected model output ' + shape);
          engineState.backend = tf.getBackend();
          return { tf: tf, model: model };
        } catch (e) { lastErr = e; }
      }
      throw lastErr || new Error('model not found');
    })();
    modelPromise.catch(function () { modelPromise = null; });
    return modelPromise;
  }

  /* --------------------------------------------------------- audio decoding */

  async function decodeAudio(input) {
    if (input && typeof input.getChannelData === 'function') return toMono22050(input);
    var buf;
    if (input instanceof ArrayBuffer) buf = input;
    else if (input && input.buffer instanceof ArrayBuffer && !(input instanceof Float32Array)) buf = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
    else if (input && typeof input.arrayBuffer === 'function') {
      try { buf = await input.arrayBuffer(); } catch (e) { fail("Couldn't read this file from your device."); }
    } else fail('No audio file was given.');
    if (!buf.byteLength) fail('This audio file is empty.');
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!OAC && !AC) fail('This browser cannot decode audio files.');
    function decodeWith(ctx, data) {
      return new Promise(function (res, rej) {
        var pr;
        try { pr = ctx.decodeAudioData(data, res, rej); } catch (e) { rej(e); return; }
        if (pr && pr.then) pr.then(res, rej);
      });
    }
    var audioBuffer = null, lastErr = null;
    var attempts = [];
    if (OAC) {
      attempts.push(function () { return new OAC(1, 1, SR); });        // decodes straight to 22050 Hz
      attempts.push(function () { return new OAC(1, 1, 44100); });
    }
    if (AC) attempts.push(function () { return new AC(); });
    for (var i = 0; i < attempts.length && !audioBuffer; i++) {
      var ctx = null;
      try { ctx = attempts[i](); audioBuffer = await decodeWith(ctx, buf.slice(0)); } catch (e) { lastErr = e; }
      if (ctx && ctx.close && ctx.state !== 'closed' && !(OAC && ctx instanceof OAC)) { try { ctx.close(); } catch (e) { /* ignore */ } }
    }
    if (!audioBuffer) fail("Couldn't decode this audio file. Please try an MP3, WAV, OGG or M4A file.");
    return toMono22050(audioBuffer);
  }

  async function toMono22050(ab) {
    var n = ab.length, ch = ab.numberOfChannels, mono = new Float32Array(n);
    for (var c = 0; c < ch; c++) { var d = ab.getChannelData(c); for (var i = 0; i < n; i++) mono[i] += d[i] / ch; }
    if (ab.sampleRate === SR) return mono;
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (OAC) {
      try {
        var len = Math.max(1, Math.ceil(n * SR / ab.sampleRate));
        var ctx = new OAC(1, len, SR);
        var src = ctx.createBuffer(1, n, ab.sampleRate);
        src.getChannelData(0).set(mono);
        var node = ctx.createBufferSource(); node.buffer = src; node.connect(ctx.destination); node.start(0);
        var out = await ctx.startRendering();
        return out.getChannelData(0).slice(0);
      } catch (e) { /* fall through to manual resampling */ }
    }
    return resample(mono, ab.sampleRate, SR);
  }

  /** Windowed-sinc resampler (fallback when OfflineAudioContext can't resample). */
  function resample(x, from, to) {
    if (from === to) return x;
    var ratio = to / from, n = Math.floor(x.length * ratio), y = new Float32Array(n);
    var cutoff = Math.min(1, ratio) * 0.95, half = 16;
    for (var i = 0; i < n; i++) {
      var pos = i / ratio, i0 = Math.floor(pos), acc = 0, wsum = 0;
      for (var k = i0 - half + 1; k <= i0 + half; k++) {
        if (k < 0 || k >= x.length) continue;
        var dx = pos - k, arg = Math.PI * dx * cutoff;
        var s = dx === 0 ? 1 : Math.sin(arg) / arg;
        var w = 0.5 + 0.5 * Math.cos(Math.PI * dx / half);
        acc += x[k] * s * w; wsum += s * w;
      }
      y[i] = wsum ? acc / wsum * 1 : 0;
    }
    return y;
  }

  /* ------------------------------------------------ Basic Pitch (ported) */
  // Constants from basic_pitch/constants.py
  var BP_HOP = 256;                         // FFT_HOP
  var BP_WIN = SR * 2 - BP_HOP;             // AUDIO_N_SAMPLES = 43844
  var BP_OVERLAP_FRAMES = 30;               // N_OVERLAPPING_FRAMES
  var BP_HALF_OVERLAP = 15;
  var BP_OVERLAP = BP_OVERLAP_FRAMES * BP_HOP;   // 7680
  var BP_STEP = BP_WIN - BP_OVERLAP;        // 36164 samples between windows
  var BP_FRAMES_PER_WIN = 172;
  var BP_KEEP = BP_FRAMES_PER_WIN - 2 * BP_HALF_OVERLAP; // 142
  var NP = 88;

  async function runBasicPitch(audio, progress) {
    var eng = await ensureBasicPitch(function (s) { progress(0.12, s); });
    var tf = eng.tf, model = eng.model;
    var padded = new Float32Array(BP_OVERLAP / 2 + audio.length);
    padded.set(audio, BP_OVERLAP / 2);
    var nWin = Math.max(1, Math.ceil(padded.length / BP_STEP)); // tf.signal.frame(..., padEnd=true)
    var frames = new Float32Array(nWin * BP_KEEP * NP), onsets = new Float32Array(nWin * BP_KEEP * NP);
    var batch = Math.max(1, config.batchWindows | 0);
    var t0 = performance.now();
    for (var w = 0; w < nWin; w += batch) {
      var nb = Math.min(batch, nWin - w);
      var input = new Float32Array(nb * BP_WIN);
      for (var k = 0; k < nb; k++) {
        var s0 = (w + k) * BP_STEP;
        input.set(padded.subarray(s0, Math.min(padded.length, s0 + BP_WIN)), k * BP_WIN);
      }
      var res;
      try {
        res = await execBatch(tf, model, input, nb);
      } catch (e) {
        if (tf.getBackend() !== 'cpu') { await tf.setBackend('cpu'); engineState.backend = 'cpu'; res = await execBatch(tf, model, input, nb); }
        else throw e;
      }
      for (k = 0; k < nb; k++) {
        var srcOff = (k * BP_FRAMES_PER_WIN + BP_HALF_OVERLAP) * NP, dstOff = (w + k) * BP_KEEP * NP;
        frames.set(res[0].subarray(srcOff, srcOff + BP_KEEP * NP), dstOff);
        onsets.set(res[1].subarray(srcOff, srcOff + BP_KEEP * NP), dstOff);
      }
      var frac = (w + nb) / nWin;
      var el = (performance.now() - t0) / 1000, eta = frac > 0 ? el / frac - el : 0;
      progress(0.15 + 0.7 * frac, 'Listening to the recording… ' + Math.round(frac * 100) + '%' + (eta > 5 ? ' (about ' + Math.ceil(eta) + ' s left)' : ''));
      await sleep(0);
    }
    var nFrames = Math.min(nWin * BP_KEEP, Math.ceil(audio.length / BP_HOP));
    return { frames: frames.subarray(0, nFrames * NP), onsets: onsets.subarray(0, nFrames * NP), nFrames: nFrames };
  }

  async function execBatch(tf, model, input, nb) {
    var x = tf.tensor3d(input, [nb, BP_WIN, 1]);
    var outs;
    try { outs = model.execute(x, ['Identity_1', 'Identity_2']); } finally { x.dispose(); }
    try {
      var f = await outs[0].data(), o = await outs[1].data();
      return [f, o];
    } finally { outs.forEach(function (t) { t.dispose(); }); }
  }

  /** frame index -> seconds. Exact for the 142-frames-per-window layout (each window advances 36164 samples). */
  function frameToTime(f) {
    var w = Math.floor(f / BP_KEEP), j = f - w * BP_KEEP;
    return (w * BP_STEP + j * BP_HOP) / SR;
  }

  /** getInferredOnsets (Basic Pitch): add onsets where frame activations jump. Returns new array. */
  function inferredOnsets(onsets, frames, nFrames, nDiff) {
    nDiff = nDiff || 2;
    var diff = new Float32Array(nFrames * NP), oMax = 0, dMax = 0, i, t, p;
    for (i = 0; i < onsets.length; i++) if (onsets[i] > oMax) oMax = onsets[i];
    for (t = nDiff; t < nFrames; t++) {
      for (p = 0; p < NP; p++) {
        var cur = frames[t * NP + p], m = Infinity;
        for (var n = 1; n <= nDiff; n++) { var v = cur - frames[(t - n) * NP + p]; if (v < m) m = v; }
        if (m < 0) m = 0;
        diff[t * NP + p] = m;
        if (m > dMax) dMax = m;
      }
    }
    var out = new Float32Array(nFrames * NP);
    var scale = dMax > 0 ? oMax / dMax : 0;
    for (i = 0; i < out.length; i++) { var dv = diff[i] * scale; out[i] = onsets[i] > dv ? onsets[i] : dv; }
    return out;
  }

  /**
   * outputToNotesPoly (Basic Pitch): decode frame/onset activations (nFrames x 88, row-major) into notes.
   * Returns [{startFrame, durationFrames, pitchMidi, amplitude, onsetValue, melodia}]
   */
  function outputToNotesPoly(frames, onsets, nFrames, opt) {
    var onsetThresh = opt.onsetThresh, frameThresh = opt.frameThresh, minNoteLen = opt.minNoteLen;
    var energyTol = opt.energyTol == null ? 11 : opt.energyTol;
    if (frameThresh == null) {
      var s = 0, s2 = 0; for (var q = 0; q < frames.length; q++) { s += frames[q]; s2 += frames[q] * frames[q]; }
      var mean = s / frames.length; frameThresh = mean + Math.sqrt(Math.max(0, (s2 - s * s / frames.length) / (frames.length - 1)));
    }
    var on = opt.inferOnsets ? inferredOnsets(onsets, frames, nFrames) : onsets;
    // argRelMax along time (order 1, clipped edges) then threshold. A flat peak (two equal frames, common for clean
    // guitar plucks where the model's onset output saturates) counts once, at its last frame; a strict comparison on
    // both sides (as in Basic Pitch) would lose the note entirely.
    var starts = [];
    for (var t = 0; t < nFrames; t++) {
      for (var p = 0; p < NP; p++) {
        var v = on[t * NP + p];
        if (v <= onsetThresh) continue;
        if (t > 0 && !(v >= on[(t - 1) * NP + p])) continue;
        if (t < nFrames - 1 && !(v > on[(t + 1) * NP + p])) continue;
        starts.push(t * NP + p);
      }
    }
    var remaining = new Float32Array(frames);
    var notes = [];
    for (var k = starts.length - 1; k >= 0; k--) { // reversed: latest first
      var st = (starts[k] / NP) | 0, fi = starts[k] - st * NP;
      if (st >= nFrames - 1) continue;
      var i = st + 1, c = 0;
      while (i < nFrames - 1 && c < energyTol) {
        if (remaining[i * NP + fi] < frameThresh) c++; else c = 0;
        i++;
      }
      i -= c;
      if (i - st <= minNoteLen) continue;
      var amp = 0;
      for (var j = st; j < i; j++) {
        remaining[j * NP + fi] = 0;
        if (fi < NP - 1) remaining[j * NP + fi + 1] = 0;
        if (fi > 0) remaining[j * NP + fi - 1] = 0;
        amp += frames[j * NP + fi];
      }
      notes.push({ startFrame: st, durationFrames: i - st, pitchMidi: fi + LOW, amplitude: amp / (i - st), onsetValue: on[st * NP + fi], melodia: false });
    }
    if (opt.melodia) {
      // "melodia trick": repeatedly take the global maximum of the remaining energy and follow it both ways.
      // Remaining energy only ever decreases (cells are zeroed), so walking the cells above threshold in
      // descending order of their original value and skipping changed cells finds the same maxima.
      var cand = [];
      for (var x = 0; x < remaining.length; x++) if (remaining[x] > frameThresh) cand.push(x);
      var orig = new Float32Array(remaining);
      cand.sort(function (a, b) { return orig[b] - orig[a]; });
      for (var ci = 0; ci < cand.length; ci++) {
        var idx = cand[ci];
        if (remaining[idx] !== orig[idx] || remaining[idx] <= frameThresh) continue;
        var iMid = (idx / NP) | 0, f = idx - iMid * NP;
        remaining[idx] = 0;
        var a = iMid + 1, cc = 0;
        while (a < nFrames - 1 && cc < energyTol) {
          if (remaining[a * NP + f] < frameThresh) cc++; else cc = 0;
          zero3(remaining, a, f);
          a++;
        }
        var iEnd = a - 1 - cc;
        a = iMid - 1; cc = 0;
        while (a > 0 && cc < energyTol) {
          if (remaining[a * NP + f] < frameThresh) cc++; else cc = 0;
          zero3(remaining, a, f);
          a--;
        }
        var iStart = a + 1 + cc;
        if (iEnd - iStart <= minNoteLen) continue;
        var am = 0;
        for (var z = iStart; z < iEnd; z++) am += frames[z * NP + f];
        notes.push({ startFrame: iStart, durationFrames: iEnd - iStart, pitchMidi: f + LOW, amplitude: am / (iEnd - iStart), onsetValue: 0, melodia: true });
      }
    }
    return notes;
  }
  function zero3(arr, t, f) {
    arr[t * NP + f] = 0;
    if (f < NP - 1) arr[t * NP + f + 1] = 0;
    if (f > 0) arr[t * NP + f - 1] = 0;
  }

  function framesToTimedNotes(evts, uniform) {
    var f2t = uniform ? function (f) { return f * BP_HOP / SR; } : frameToTime;
    return evts.map(function (n) {
      var s = f2t(n.startFrame), e = f2t(n.startFrame + n.durationFrames);
      return { midi: n.pitchMidi, start: s, dur: e - s, amp: n.amplitude, onsetValue: n.onsetValue, melodia: n.melodia };
    });
  }

  /* ---------------------------------------------------- built-in transcriber */

  function makeFFT(n) {
    var levels = Math.round(Math.log2(n)), rev = new Uint32Array(n), cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
    for (var i = 0; i < n; i++) { var r = 0; for (var b = 0; b < levels; b++) r = (r << 1) | ((i >>> b) & 1); rev[i] = r; }
    for (i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    return function (re, im) {
      for (var i = 0; i < n; i++) { var j = rev[i]; if (j > i) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (var size = 2; size <= n; size <<= 1) {
        var half = size >>> 1, step = n / size;
        for (var s = 0; s < n; s += size) {
          for (var k = 0, w = 0; k < half; k++, w += step) {
            var a = s + k, bb = a + half;
            var tr = re[bb] * cos[w] + im[bb] * sin[w], ti = -re[bb] * sin[w] + im[bb] * cos[w];
            re[bb] = re[a] - tr; im[bb] = im[a] - ti; re[a] += tr; im[a] += ti;
          }
        }
      }
    };
  }

  // Built-in analyser parameters. Re-tuned for guitar on phrases rendered from recorded guitar notes (steel, nylon,
  // clean electric; melodies, arpeggios, strums): 12 harmonics (bright electric strings put strong energy in high
  // partials) and stricter onset / frame thresholds (note F1 0.55 -> 0.62). See test/importer/tune-audio.js.
  var BI = {
    nfft: 4096, binsPerSemi: 3, maxHz: 9000, harmonics: 12, hExp: 1, maxPoly: 6, fundRatio: 0,
    relThresh: 0.15, absThresh: 0.02, gamma: 15,
    onsetThresh: 0.5, frameThresh: 0.4, minNoteLen: 7, inferOnsets: false, energyTol: 8
  };

  async function runBuiltin(audio, progress) {
    var P = Object.assign({}, BI, config.builtin || {});
    var N = P.nfft, hop = BP_HOP, fft = makeFFT(N);
    var pLo = clamp((config.range ? config.range[0] : LOW) - LOW, 0, NP - 1), pHi = clamp((config.range ? config.range[1] : HIGH) - LOW, pLo, NP - 1);
    var nFrames = Math.max(1, Math.ceil(audio.length / hop));
    var bps = P.binsPerSemi;
    var maxMidi = 69 + 12 * Math.log2(P.maxHz / 440);
    var Q = Math.floor((maxMidi - LOW) * bps) + 2;           // log-frequency bins, 1/bps semitone apart
    var binHz = SR / N, i, q, h, p, t;
    // log-frequency mapping: for each fine bin q, either interpolate (low freq) or max over FFT bins (high freq)
    var qLo = new Int32Array(Q), qHi = new Int32Array(Q), qPos = new Float32Array(Q);
    for (q = 0; q < Q; q++) {
      var fq = 440 * Math.pow(2, (LOW + (q - 1) / bps - 69) / 12);
      qPos[q] = fq / binHz;
      qLo[q] = Math.ceil(fq * Math.pow(2, -0.5 / (12 * bps)) / binHz);
      qHi[q] = Math.floor(fq * Math.pow(2, 0.5 / (12 * bps)) / binHz);
    }
    var win = new Float32Array(N);
    for (i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    var re = new Float32Array(N), im = new Float32Array(N), mag = new Float32Array(N / 2 + 1);
    var ring = [new Float32Array(Q), new Float32Array(Q), new Float32Array(Q)]; // log spectra of frames t, t-1, t-2
    var peak = 0;
    for (i = 0; i < audio.length; i++) { var av = Math.abs(audio[i]); if (av > peak) peak = av; }
    var norm = peak > 0 ? 1 / peak : 1;
    var H = P.harmonics, hOff = [], hW = [];
    for (h = 1; h <= H; h++) { hOff.push(Math.round(12 * bps * Math.log2(h))); hW.push(1 / Math.pow(h, P.hExp == null ? 0.6 : P.hExp)); }
    var HF = Math.min(H, 6);
    var sal = new Float32Array(nFrames * NP), flux = new Float32Array(nFrames * NP);
    var work = new Float32Array(Q), amps = new Float32Array(H), chosen = new Float32Array(NP);
    for (t = 0; t < nFrames; t++) {
      var spec = ring[t % 3];
      var c0 = t * hop - N / 2;
      for (i = 0; i < N; i++) { var si = c0 + i; re[i] = si >= 0 && si < audio.length ? audio[si] * win[i] * norm : 0; im[i] = 0; }
      fft(re, im);
      for (i = 0; i <= N / 2; i++) mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]) / (N / 4);
      for (q = 0; q < Q; q++) {
        var v;
        if (qHi[q] >= qLo[q]) { v = 0; for (var k = qLo[q]; k <= qHi[q] && k <= N / 2; k++) if (mag[k] > v) v = mag[k]; }
        else { var x = qPos[q], k0 = Math.floor(x), fr = x - k0; v = k0 + 1 <= N / 2 ? mag[k0] * (1 - fr) + mag[k0 + 1] * fr : 0; }
        spec[q] = Math.log(1 + P.gamma * v);
      }
      // per-pitch onset strength: linear-magnitude spectral flux on the pitch's first harmonics
      // (linear flux peaks when the attack crosses the window centre; log flux would peak too early)
      if (t >= 2) {
        var prev2 = ring[(t - 2) % 3];
        for (p = pLo; p <= pHi; p++) {
          var fl = 0, qb0 = p * bps + 1;
          for (h = 0; h < HF; h++) {
            var q4 = qb0 + hOff[h];
            if (q4 + 1 >= Q) break;
            var cur = Math.exp(Math.max(spec[q4 - 1], spec[q4], spec[q4 + 1]));
            var prv = Math.exp(Math.max(prev2[q4 - 1], prev2[q4], prev2[q4 + 1]));
            if (cur > prv) fl += hW[h] * (cur - prv);
          }
          flux[t * NP + p] = fl;
        }
      }
      // pitch salience by harmonic summation with iterative estimation + cancellation (spectral smoothness)
      work.set(spec);
      chosen.fill(0);
      var first = 0;
      for (var it = 0; it < P.maxPoly; it++) {
        var best = -1, bestV = 0;
        for (p = pLo; p <= pHi; p++) {
          var qb = p * bps + 1, acc = 0;
          for (h = 0; h < H; h++) {
            var qq = qb + hOff[h];
            if (qq + 1 >= Q) break;
            var m = work[qq]; if (work[qq - 1] > m) m = work[qq - 1]; if (work[qq + 1] > m) m = work[qq + 1];
            acc += hW[h] * m;
          }
          // a semitone next to an already found note is usually spectral leakage from it
          if ((p > 0 && chosen[p - 1] > 0 && acc < 0.7 * chosen[p - 1]) || (p < NP - 1 && chosen[p + 1] > 0 && acc < 0.7 * chosen[p + 1])) acc *= 0.25;
          if (chosen[p] > 0) acc = 0;
          if (acc > bestV) { bestV = acc; best = p; }
        }
        if (best < 0) break;
        if (it === 0) first = bestV;
        if (bestV < P.absThresh * 10 || bestV < P.relThresh * first) break;
        var qb2 = best * bps + 1;
        for (h = 0; h < H; h++) {
          var q2 = qb2 + hOff[h];
          amps[h] = q2 + 1 >= Q ? 0 : Math.max(work[q2 - 1], work[q2], work[q2 + 1]);
        }
        var fundOk = best + LOW < 40 || amps[0] >= (P.fundRatio || 0) * Math.max(amps[1], amps[2], amps[3]);
        for (h = 0; h < H; h++) {
          var sm = h === 0 ? amps[0] : Math.min(amps[h], (amps[h - 1] + amps[h] + (h + 1 < H ? amps[h + 1] : amps[h])) / 3);
          var q3 = qb2 + hOff[h];
          if (q3 + 1 >= Q) continue;
          for (var dd = -2; dd <= 2; dd++) if (q3 + dd < Q) work[q3 + dd] = Math.max(0, work[q3 + dd] - sm * (dd === -2 || dd === 2 ? 0.6 : 1));
        }
        chosen[best] = bestV;
        if (fundOk) sal[t * NP + best] = bestV;
      }
      if ((t & 255) === 255) { progress(0.15 + 0.65 * t / nFrames, 'Listening to the recording… ' + Math.round(100 * t / nFrames) + '%'); await sleep(0); }
    }
    // normalise to 0..1 activations using a robust maximum
    var vals = [];
    for (i = 0; i < sal.length; i++) if (sal[i] > 0) vals.push(sal[i]);
    vals.sort(function (a, b) { return a - b; });
    var ref = vals.length ? vals[Math.floor(vals.length * 0.98)] : 1;
    var frames = new Float32Array(nFrames * NP), onsets = new Float32Array(nFrames * NP);
    for (i = 0; i < sal.length; i++) frames[i] = Math.min(1, sal[i] / ref);
    // onsets only count where the pitch is (about to be) active
    for (t = 0; t < nFrames; t++) {
      for (p = 0; p < NP; p++) {
        if (!flux[t * NP + p]) continue;
        for (var a2 = t; a2 < Math.min(nFrames, t + 4); a2++) if (frames[a2 * NP + p] > 0) { onsets[t * NP + p] = flux[t * NP + p]; break; }
      }
    }
    var ov = [];
    for (i = 0; i < onsets.length; i++) if (onsets[i] > 0) ov.push(onsets[i]);
    ov.sort(function (a, b) { return a - b; });
    var oRef = ov.length ? ov[Math.floor(ov.length * 0.95)] : 1;
    if (oRef > 0) for (i = 0; i < onsets.length; i++) onsets[i] = onsets[i] / oRef;
    progress(0.82, 'Finding the notes…');
    return { frames: frames, onsets: onsets, nFrames: nFrames, params: P };
  }

  /* ----------------------------------------------- transcription clean-up */

  function cleanNotes(notes, opt) {
    opt = opt || {};
    var minDur = opt.minDur == null ? 0.05 : opt.minDur;
    var lo = config.range ? config.range[0] : LOW, hi = config.range ? config.range[1] : HIGH;
    notes = notes.filter(function (n) { return n.dur >= minDur && n.midi >= lo && n.midi <= hi; });
    if (!notes.length) return notes;
    var amps = notes.map(function (n) { return n.amp; }).sort(function (a, b) { return a - b; });
    var ref = amps[Math.floor(amps.length * 0.9)];
    var minAmp = opt.minAmpRel == null ? 0.2 : opt.minAmpRel;
    notes = notes.filter(function (n) { return n.amp >= minAmp * ref; });
    notes.sort(function (a, b) { return a.start - b.start || a.midi - b.midi; });
    // ghost harmonics: a quieter note an octave / twelfth / two octaves above a louder one starting together
    if (opt.ghosts !== false) {
      var ratio = opt.ghostRatio || 0.6, onsetRatio = opt.ghostOnsetRatio || 0;
      notes.forEach(function (n, i) {
        for (var j = i - 1; j >= 0 && notes[j].start > n.start - 0.06; j--) checkGhost(notes[j], n);
        for (j = i + 1; j < notes.length && notes[j].start < n.start + 0.06; j++) checkGhost(notes[j], n);
      });
      function checkGhost(lo, hi) {
        var iv = hi.midi - lo.midi;
        if ((iv === 12 || iv === 19 || iv === 24 || iv === 28) && hi.start >= lo.start - 0.02 && hi.dur <= lo.dur + 0.15 &&
            (hi.amp < ratio * lo.amp || (onsetRatio && hi.onsetValue < onsetRatio * lo.onsetValue && hi.amp < lo.amp))) hi.ghost = true;
      }
      notes = notes.filter(function (n) { return !n.ghost; });
    }
    // weak companions: a note whose onset is much weaker than the strongest onset struck with it, and which is
    // also clearly quieter, is usually the pick attack of the other notes leaking into a pitch (or a sympathetic
    // string), not a played note
    if (opt.weakOnset) {
      var gi = 0;
      while (gi < notes.length) {
        var gj = gi, mo = 0, ma = 0;
        while (gj < notes.length && notes[gj].start - notes[gi].start < 0.05) { mo = Math.max(mo, notes[gj].onsetValue || 0); ma = Math.max(ma, notes[gj].amp); gj++; }
        for (var q = gi; q < gj; q++) if ((notes[q].onsetValue || 0) < mo - opt.weakOnset && notes[q].amp < (opt.weakAmp || 0.7) * ma) notes[q].weak = true;
        gi = gj;
      }
      notes = notes.filter(function (n) { return !n.weak; });
    }
    // merge fragments: same pitch, touching, second one has no real onset (melodia leftovers), or (opt.reonset) its
    // onset is clearly weaker than the first one's: a string that keeps ringing while other strings are plucked
    var byPitch = {};
    notes.forEach(function (n) { (byPitch[n.midi] = byPitch[n.midi] || []).push(n); });
    var out = [];
    Object.keys(byPitch).forEach(function (k) {
      var list = byPitch[k], cur = null;
      list.forEach(function (n) {
        if (cur && n.start - (cur.start + cur.dur) < (opt.mergeGap || 0.04) && (n.melodia || n.start - cur.start < 0.07 ||
            (opt.reonset && n.onsetValue < cur.onsetValue * opt.reonset))) {
          cur.dur = Math.max(cur.dur, n.start + n.dur - cur.start);
          cur.amp = Math.max(cur.amp, n.amp);
          return;
        }
        if (cur && cur.start + cur.dur > n.start) cur.dur = Math.max(0.03, n.start - cur.start);
        cur = n; out.push(n);
      });
    });
    out.sort(function (a, b) { return a.start - b.start || a.midi - b.midi; });
    return out;
  }

  /* --------------------------------------------- tempo / beats / quantising */

  function estimateBeats(notes, duration, bo) {
    bo = Object.assign({ alpha: 20, prior: 110, width: 0.9, steadyCv: 0.06, sub: 0 }, config.beat || {}, bo || {});
    var FPS = 100, len = Math.ceil((duration + 2) * FPS);
    var env = new Float32Array(len);
    // onsets within 50 ms are one event (a strummed chord is one beat event, not six): an event weighs its loudest
    // note plus a little per extra note, so chord hits don't drown out the melody notes between them
    var byStart = notes.slice().sort(function (a, b) { return a.start - b.start; }), ci = 0;
    while (ci < byStart.length) {
      var c0 = byStart[ci], w = 0, cnt = 0;
      for (var cj = ci; cj < byStart.length && byStart[cj].start - c0.start < 0.05; cj++) {
        w = Math.max(w, Math.sqrt(Math.max(0.05, byStart[cj].amp)) * (byStart[cj].midi < 55 ? 1.3 : 1)); cnt++;
      }
      var at = Math.round(c0.start * FPS);
      if (at >= 0 && at < len) env[at] += w * (1 + 0.15 * (cnt - 1));
      ci = cj;
    }
    // smooth
    var sm = new Float32Array(len), ker = [];
    for (var k = -4; k <= 4; k++) ker.push(Math.exp(-0.5 * k * k / 2.25));
    for (var i = 0; i < len; i++) { if (!env[i]) continue; for (k = -4; k <= 4; k++) { var j = i + k; if (j >= 0 && j < len) sm[j] += env[i] * ker[k + 4]; } }
    var mean = 0; for (i = 0; i < len; i++) mean += sm[i]; mean /= len;
    var sd = 0; for (i = 0; i < len; i++) sd += (sm[i] - mean) * (sm[i] - mean); sd = Math.sqrt(sd / len) || 1;
    var e = new Float32Array(len); for (i = 0; i < len; i++) e[i] = sm[i] / sd;
    // tempo: autocorrelation with a log-Gaussian tempo prior around 100 bpm
    var minLag = Math.round(FPS * 60 / 220), maxLag = Math.round(FPS * 60 / 35);
    var ac = new Float32Array(maxLag * 2 + 2);
    for (var l = minLag; l < ac.length && l < len; l++) {
      var s = 0; for (i = 0; i + l < len; i++) s += sm[i] * sm[i + l];
      ac[l] = s / (len - l);
    }
    var scores = new Float32Array(maxLag + 2), bestL = 0, bestS = -1;
    for (l = minLag; l <= maxLag; l++) {
      var bpm = 60 * FPS / l;
      var w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / bo.prior) / bo.width, 2));
      scores[l] = w * (ac[l] + bo.sub * (ac[2 * l] || 0) + bo.sub / 2 * (ac[Math.round(l / 2)] || 0));
      if (scores[l] > bestS) { bestS = scores[l]; bestL = l; }
    }
    if (!bestL) return null;
    // candidate periods: the best autocorrelation peak, plus (optionally) other strong peaks; the one whose beat grid
    // fits the note onsets best wins
    var cands = [bestL];
    if (bo.multi) {
      var peaks = [];
      for (l = minLag + 1; l < maxLag; l++) if (l !== bestL && scores[l] > scores[l - 1] && scores[l] >= scores[l + 1] && scores[l] > bo.multi * bestS) peaks.push(l);
      peaks.sort(function (x, y) { return scores[y] - scores[x]; });
      cands = cands.concat(peaks.slice(0, 3));
    }
    var lastNote = 0; notes.forEach(function (n) { lastNote = Math.max(lastNote, n.start); });
    var best = null;
    cands.forEach(function (L) {
      var r = trackBeats(L);
      if (!r) return;
      if (cands.length > 1) {
        var tb = timeToBeatFn(r.beats), dev = 0, ws = 0;
        notes.forEach(function (n) {
          var u = tb(n.start), d4 = Math.abs(u * 4 - Math.round(u * 4)), d3 = Math.abs(u * 3 - Math.round(u * 3)) * 4 / 3;
          dev += Math.min(d4, d3) * n.amp; ws += n.amp;
        });
        r.fit = (1 - (ws ? dev / ws : 0.25) / 0.25) * Math.pow(scores[L] / bestS, bo.multiExp == null ? 0.3 : bo.multiExp);
      }
      if (!best || r.fit > best.fit) best = r;
    });
    return best;

    function trackBeats(L) {
      // refine period with parabolic interpolation
      var Pd = L;
      if (ac[L - 1] && ac[L + 1]) {
        var y0 = ac[L - 1], y1 = ac[L], y2 = ac[L + 1], den = y0 - 2 * y1 + y2;
        if (den < 0) Pd = L + 0.5 * (y0 - y2) / den;
      }
      // dynamic-programming beat tracker (Ellis 2007)
      var alpha = bo.alpha, C = new Float32Array(len), back = new Int32Array(len).fill(-1), i, d;
      var lo = Math.round(Pd / 2), hi = Math.round(Pd * 2);
      for (i = 0; i < len; i++) {
        var bestPrev = -Infinity, bp = -1;
        for (d = lo; d <= hi && i - d >= 0; d++) {
          var pen = Math.log(d / Pd); var v = C[i - d] - alpha * pen * pen;
          if (v > bestPrev) { bestPrev = v; bp = i - d; }
        }
        C[i] = e[i] + (bp >= 0 && bestPrev > 0 ? bestPrev : 0);
        back[i] = bp >= 0 && bestPrev > 0 ? bp : -1;
      }
      var endI = Math.min(len - 1, Math.round(lastNote * FPS) + Math.round(Pd)), bi = endI, bv = -Infinity;
      for (i = Math.max(0, endI - Math.round(Pd)); i <= endI; i++) if (C[i] > bv) { bv = C[i]; bi = i; }
      var beats = [];
      while (bi >= 0) { beats.push(bi / FPS); bi = back[bi]; }
      beats.reverse();
      if (beats.length < 4) return null;
      var ibis = []; for (i = 1; i < beats.length; i++) ibis.push(beats[i] - beats[i - 1]);
      var sorted = ibis.slice().sort(function (x, y) { return x - y; }), med = sorted[sorted.length >> 1];
      var mIbi = ibis.reduce(function (x, y) { return x + y; }, 0) / ibis.length;
      var cv = Math.sqrt(ibis.reduce(function (x, y) { return x + (y - mIbi) * (y - mIbi); }, 0) / ibis.length) / mIbi;
      var periodSec = med;
      if (cv < bo.steadyCv) {
        // steady performance: replace the tracked beats with a least-squares straight line, then fine-tune it
        var n = beats.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (i = 0; i < n; i++) { sx += i; sy += beats[i]; sxx += i * i; sxy += i * beats[i]; }
        var slope = (n * sxy - sx * sy) / (n * sxx - sx * sx), icpt = (sy - slope * sx) / n;
        var fit = fitGrid(notes, slope, icpt);
        beats = []; for (i = 0; i < n; i++) beats.push(fit.icpt + fit.slope * i);
        periodSec = fit.slope;
      }
      return { beats: beats, period: periodSec, cv: cv, steady: cv < bo.steadyCv, fit: 0 };
    }
  }

  function fitGrid(notes, slope, icpt) {
    var best = { slope: slope, icpt: icpt, err: Infinity };
    for (var ds = -0.01; ds <= 0.0101; ds += 0.0025) {
      var sl = slope * (1 + ds);
      for (var dp = -0.06; dp <= 0.0601; dp += 0.01) {
        var ic = icpt + dp, err = 0;
        notes.forEach(function (n) {
          var u = (n.start - ic) / sl * 4; var dev = Math.abs(u - Math.round(u));
          var u3 = (n.start - ic) / sl * 3; var dev3 = Math.abs(u3 - Math.round(u3)) * 4 / 3;
          err += Math.min(dev, dev3 * 1.15) * Math.sqrt(n.amp);
        });
        if (err < best.err) best = { slope: sl, icpt: ic, err: err };
      }
    }
    return best;
  }

  function timeToBeatFn(beats) {
    var n = beats.length, p0 = beats[1] - beats[0], p1 = beats[n - 1] - beats[n - 2];
    return function (t) {
      if (t <= beats[0]) return (t - beats[0]) / p0;
      if (t >= beats[n - 1]) return n - 1 + (t - beats[n - 1]) / p1;
      var lo = 0, hi = n - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (beats[mid] <= t) lo = mid; else hi = mid; }
      return lo + (t - beats[lo]) / (beats[hi] - beats[lo]);
    };
  }

  var KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  var KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  var MAJ_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var MIN_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  function estimateKey(notes) {
    var pc = new Array(12).fill(0);
    notes.forEach(function (n) { pc[n.midi % 12] += Math.min(n.d, 4) * (n.vel || 0.8); });
    if (pc.every(function (v) { return v === 0; })) return null;
    function corr(a, b) {
      var ma = a.reduce(function (s, v) { return s + v; }, 0) / 12, mb = b.reduce(function (s, v) { return s + v; }, 0) / 12, num = 0, da = 0, db = 0;
      for (var i = 0; i < 12; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) * (a[i] - ma); db += (b[i] - mb) * (b[i] - mb); }
      return num / Math.sqrt(da * db || 1);
    }
    var best = null, bv = -2;
    for (var r = 0; r < 12; r++) {
      var rot = pc.slice(r).concat(pc.slice(0, r));
      var cM = corr(rot, KS_MAJ), cm = corr(rot, KS_MIN);
      if (cM > bv) { bv = cM; best = MAJ_NAMES[r] + ' major'; }
      if (cm > bv) { bv = cm; best = MIN_NAMES[r] + ' minor'; }
    }
    return best;
  }

  /** Raw transcription (seconds) -> practisable guitar Score */
  function notesToScore(raw, info) {
    var duration = info.duration;
    var warnings = info.warnings || [];
    var beatInfo = raw.length >= 8 ? estimateBeats(raw, duration, info.beat) : null;
    var useBeats = false, toBeat = null, grid = null, clarity = null;
    if (beatInfo) {
      toBeat = timeToBeatFn(beatInfo.beats);
      var dev = 0, wsum = 0;
      raw.forEach(function (n) {
        var u = toBeat(n.start), d4 = Math.abs(u * 4 - Math.round(u * 4)), d3 = Math.abs(u * 3 - Math.round(u * 3)) * 4 / 3;
        dev += Math.min(d4, d3) * n.amp; wsum += n.amp;
      });
      clarity = 1 - (wsum ? dev / wsum : 0.25) / 0.25; // 1 = perfectly on grid, 0 = random
      var bpm0 = 60 / beatInfo.period;
      useBeats = clarity > 0.3 && beatInfo.cv < 0.2 && bpm0 >= 35 && bpm0 <= 240;
    }
    var notes = [], bpm, beatTimes = null, offset = 0;
    if (useBeats) {
      var bt0 = beatInfo.beats, period = beatInfo.period, div4 = 4;
      if (60 / period > 160) {
        // very fast pulse (usually the eighth notes): count every other beat and use a finer grid instead
        var par = [0, 0];
        raw.forEach(function (n) { var u = toBeat(n.start), k = Math.round(u); if (Math.abs(u - k) < 0.12) par[((k % 2) + 2) % 2] += n.amp * (n.midi < 55 ? 2 : 1); });
        var keep = par[1] > par[0] ? 1 : 0;
        bt0 = bt0.filter(function (_, i) { return i % 2 === keep; });
        if (bt0.length >= 3) { period *= 2; div4 = 8; toBeat = timeToBeatFn(bt0); } else bt0 = beatInfo.beats;
      }
      var div3 = div4 * 3 / 4; // straight grid = 1/div4 beat (sixteenths), triplet grid = 1/div3 beat
      bpm = Math.round(60 / period);
      // pick the bar phase (4/4) where accented / bass onsets fall on beat 1
      var acc = [0, 0, 0, 0];
      raw.forEach(function (n) {
        var u = toBeat(n.start), k = Math.round(u);
        if (Math.abs(u - k) < 0.12) acc[((k % 4) + 4) % 4] += n.amp * (n.midi < 55 ? 2 : 1);
      });
      var phase = acc.indexOf(Math.max.apply(null, acc));
      var firstU = Infinity; raw.forEach(function (n) { firstU = Math.min(firstU, toBeat(n.start)); });
      // no clearly accented beat (even strumming, a melody without bass): the music starts on a downbeat
      var firstPhase = ((Math.round(firstU) % 4) + 4) % 4;
      if (acc[phase] < 1.25 * acc[firstPhase]) phase = firstPhase;
      var shift = phase + 4 * Math.floor((Math.round(firstU * div4) / div4 - phase) / 4);
      // per-beat grid choice: sixteenths or triplets
      var perBeat = {}, half = 1 / (2 * div4);
      raw.forEach(function (n) {
        var u = toBeat(n.start) - shift, b = Math.floor(u + half), f = u - b;
        var e4 = Math.abs(f * div4 - Math.round(f * div4)) / div4, e3 = Math.abs(f * div3 - Math.round(f * div3)) / div3;
        var g = perBeat[b] || (perBeat[b] = { e4: 0, e3: 0, n: 0, trip: 0 });
        g.e4 += e4; g.e3 += e3; g.n++;
        var r3 = Math.round(f * div3), onStraight = Math.abs(r3 / div3 * div4 - Math.round(r3 / div3 * div4)) < 1e-6;
        if (!onStraight && e3 < 0.2 / div3 && e4 > 0.16 / div4) g.trip++;
      });
      var unitAt = function (u) {
        var g = perBeat[Math.floor(u + half)];
        return g && g.trip >= 1 && g.e3 < 0.6 * g.e4 ? 1 / div3 : 1 / div4;
      };
      raw.forEach(function (n) {
        var u0 = toBeat(n.start) - shift, u1 = toBeat(n.start + n.dur) - shift;
        var unit = unitAt(u0), t = Math.round(u0 / unit) * unit, dRaw = u1 - u0, d;
        if (dRaw > 2) d = Math.round(dRaw * 2) / 2; else d = Math.max(unit, Math.round(dRaw / unit) * unit);
        notes.push({ midi: n.midi, t: Math.max(0, t), d: d, vel: clamp(0.35 + 0.65 * n.amp, 0.2, 1) });
      });
      beatTimes = [];
      var p0 = bt0[1] - bt0[0], p1 = bt0[bt0.length - 1] - bt0[bt0.length - 2];
      for (var bi = 0; bi < 100000; bi++) {
        var rb = bi + shift; // index into the tracked beats
        var tt = rb < 0 ? bt0[0] + rb * p0 : rb < bt0.length ? bt0[rb] : bt0[bt0.length - 1] + (rb - bt0.length + 1) * p1;
        beatTimes.push(Math.round(tt * 1000) / 1000);
        if (tt > duration + 1) break;
      }
    } else {
      bpm = 60;
      var first = Infinity; raw.forEach(function (n) { first = Math.min(first, n.start); });
      offset = raw.length ? Math.max(0, Math.floor(first * 4) / 4 - 0) : 0;
      offset = Math.min(offset, first);
      raw.forEach(function (n) {
        notes.push({ midi: n.midi, t: Math.round((n.start - offset) * 100) / 100, d: Math.max(0.05, Math.round(n.dur * 100) / 100), vel: clamp(0.35 + 0.65 * n.amp, 0.2, 1) });
      });
      if (raw.length) warnings.push('The tempo was not steady enough to line the notes up to a beat grid, so the original timing is kept (1 beat = 1 second).');
    }
    // same pitch + same start -> keep one; same pitch overlapping -> cut the earlier one
    notes.sort(function (a, b) { return a.midi - b.midi || a.t - b.t || b.d - a.d; });
    var dedup = [];
    notes.forEach(function (n) {
      var prev = dedup[dedup.length - 1];
      if (prev && prev.midi === n.midi && Math.abs(prev.t - n.t) < 1e-6) { prev.vel = Math.max(prev.vel, n.vel); return; }
      if (prev && prev.midi === n.midi && prev.t + prev.d > n.t) prev.d = Math.max(1e-3, n.t - prev.t);
      dedup.push(n);
    });
    notes = dedup;
    var capo = info.capo || 0;
    var tun = info.tuning ? GU().tuning(info.tuning) : guitarPartTuning(notes, true, warnings);
    // (no octave moves for recordings: the notes must stay the pitches heard in the recording)
    var g = guitarize(notes, { tuning: tun, capo: capo, chordEps: useBeats ? 0.01 : 0.035 });
    var meta = {
      title: info.title, composer: '', bpm: bpm, timeSig: [4, 4], tuning: tun, capo: capo,
      key: estimateKey(notes),
      totalBeats: 0, approximate: true, approximateRhythm: !useBeats,
      warnings: warnings.concat(g.warnings), source: 'audio',
      extra: {
        engine: info.engine,
        audio: { duration: Math.round(duration * 100) / 100, quantized: useBeats, beatTimes: beatTimes, offset: offset, tempoClarity: clarity == null ? null : Math.round(clarity * 100) / 100 }
      }
    };
    var end = 0; g.notes.forEach(function (n) { end = Math.max(end, n.t + n.d); });
    meta.totalBeats = useBeats ? Math.ceil(end / 4 - 1e-9) * 4 : Math.ceil(end);
    var lane = useBeats ? audioChords(notes, meta.totalBeats, meta.key) : [];
    return guitarScore(meta, g.notes, { chords: lane });
  }

  /* Chord names for a transcribed recording that is mostly chords (strummed or picked): each half bar (2 beats) gets
     the major / minor / 7 / m7 chord whose tones carry most of the sounding notes (weighted by length and loudness,
     the bass note counting extra). Returns [] for melodies and when too few windows look like a clear chord. */
  var AUDIO_CHORD_Q = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]]];
  function audioChords(notes, total, key) {
    var win = 2, out = [], clear = 0, nWin = Math.ceil(total / win - 1e-9);
    var flats = !!key && /^(F|Bb|Eb|Ab|Db|Gb|Cb) major|^(D|G|C|F|Bb|Eb|Ab) minor/.test(key);
    for (var w = 0; w < nWin; w++) {
      var a = w * win, b = a + win, ch = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], pcsOn = {}, low = null, tot = 0;
      notes.forEach(function (n) {
        var ov = Math.min(b, n.t + n.d) - Math.max(a, n.t);
        if (ov <= 0) return;
        var wgt = ov * (n.vel || 0.8);
        ch[n.midi % 12] += wgt; tot += wgt; pcsOn[n.midi % 12] = 1;
        if (n.t < b - 0.25 && (!low || n.midi < low.midi)) low = n;
      });
      if (low) { ch[low.midi % 12] += tot * 0.15; tot *= 1.15; }
      var best = null;
      if (Object.keys(pcsOn).length >= 3) {
        for (var r = 0; r < 12; r++) {
          AUDIO_CHORD_Q.forEach(function (q, qi) {
            var inT = 0, ok = true;
            q[1].forEach(function (iv) { var v = ch[(r + iv) % 12]; inT += v; if (iv !== 7 && v < tot * 0.04) ok = false; });
            if (!ok) return;
            var sc = inT / tot - (q[1].length - 3) * 0.06 + (low && low.midi % 12 === r ? 0.05 : 0) - qi * 0.001;
            if (!best || sc > best.sc) best = { sc: sc, sym: TH().pcName(r, flats) + q[0] };
          });
        }
      }
      var sym = best && best.sc >= 0.8 ? best.sym : null;
      if (sym) clear++;
      var prev = out[out.length - 1];
      if (prev && prev.symbol === sym) prev.d += win; else out.push({ t: a, d: win, symbol: sym, voicing: null });
    }
    if (!nWin || clear < nWin * 0.6) return [];
    // hold the previous chord through an unclear half bar
    for (var i = 1; i < out.length; i++) if (!out[i].symbol && out[i - 1].symbol) out[i].symbol = out[i - 1].symbol;
    var merged = [];
    out.forEach(function (c) { var p = merged[merged.length - 1]; if (p && p.symbol === c.symbol) p.d += c.d; else merged.push(c); });
    merged.forEach(function (c) { c.d = Math.min(c.d, total - c.t); });
    return merged.filter(function (c) { return c.d > 0; });
  }

  /* --------------------------------------------------------------- fromAudio */

  async function transcribe(input, opts) {
    opts = opts || {};
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var progress = function (f, label) { try { onProgress(clamp(f, 0, 1), label); } catch (e) { /* ignore UI errors */ } };
    var warnings = [];
    progress(0.01, 'Reading the recording…');
    var audio;
    if (input instanceof Float32Array) {
      audio = opts.sampleRate && opts.sampleRate !== SR ? resample(input, opts.sampleRate, SR) : input;
    } else {
      audio = await decodeAudio(input);
    }
    var duration = audio.length / SR;
    if (duration < 0.3) fail('This recording is too short to find any notes.');
    var peak = 0; for (var i = 0; i < audio.length; i++) { var a = Math.abs(audio[i]); if (a > peak) peak = a; }
    if (peak < 1e-4) fail('This recording seems to be silent.');
    if (duration > 20 * 60) fail('This recording is longer than 20 minutes. Please trim it to the part you want to practise.');
    if (duration > 6 * 60) {
      warnings.push('This recording is ' + (Math.round(duration / 6) / 10) + ' minutes long, so transcription will take a while. Shorter excerpts give faster, cleaner results.');
      progress(0.05, 'Long recording (' + (Math.round(duration / 6) / 10) + ' min) — this may take a while…');
    }
    if (peak < 0.25) { // very quiet recordings: bring the peak up (the model is fairly level-robust, the built-in less so)
      var g = 0.5 / peak; audio = Float32Array.from(audio, function (v) { return v * g; });
    }
    var engine = opts.engine || config.engine || 'auto';
    var out = null, used = null, frameNotes;
    if (opts.activations) { out = opts.activations; used = out.engine; engine = 'given'; }
    if (engine !== 'builtin' && engine !== 'given') {
      try {
        progress(0.08, 'Loading the transcription engine…');
        out = await runBasicPitch(audio, progress);
        used = 'basic-pitch';
        engineState.engine = 'basic-pitch'; engineState.ready = true; engineState.error = null;
      } catch (e) {
        engineState.error = String(e && e.message || e);
        if (engine === 'basic-pitch') fail("Couldn't load the Basic Pitch transcription model (" + engineState.error + ').');
        engineState.engine = 'builtin'; engineState.ready = true;
        warnings.push('The neural transcription model could not be loaded, so the simpler built-in analyser was used. Results will be less accurate.');
        progress(0.12, 'Using the built-in analyser…');
      }
    }
    var bpOpt;
    if (!out) {
      out = await runBuiltin(audio, progress);
      used = 'builtin';
    }
    if (used === 'builtin') {
      var P = Object.assign({}, out.params, opts.builtinNotes || {});
      bpOpt = { onsetThresh: P.onsetThresh, frameThresh: P.frameThresh, minNoteLen: P.minNoteLen, inferOnsets: !!P.inferOnsets, melodia: false, energyTol: P.energyTol || 6 };
    } else {
      bpOpt = Object.assign({}, config.bp, opts.bp || {});
    }
    progress(0.86, 'Turning sound into notes…');
    await sleep(0);
    frameNotes = outputToNotesPoly(out.frames, out.onsets, out.nFrames, bpOpt);
    var rawNotes = framesToTimedNotes(frameNotes, used === 'builtin');
    var off = opts.timeOffset != null ? opts.timeOffset : config.timeOffset;
    if (off) rawNotes.forEach(function (n) { n.start = Math.max(0, n.start + off); });
    var cleaned = cleanNotes(rawNotes, Object.assign({}, used === 'builtin' ? config.cleanBuiltin : config.cleanBp, opts.clean || {}));
    out.engine = used;
    return { notes: cleaned, unfiltered: rawNotes, engine: used, duration: duration, warnings: warnings, progress: progress, activations: opts.keepActivations ? out : null };
  }

  async function fromAudio(file, opts) {
    opts = opts || {};
    var res = await transcribe(file, opts);
    res.progress(0.95, 'Lining the notes up to the beat…');
    await sleep(0);
    if (!res.notes.length) fail('No notes could be found in this recording. Try a clearer recording of solo guitar.');
    var title = titleFromFileName(opts.fileName || (file && file.name) || 'Recording');
    var score = notesToScore(res.notes, { duration: res.duration, engine: res.engine, title: title, warnings: res.warnings, tuning: opts.tuning, capo: opts.capo, beat: opts.beat });
    if (opts.includeRaw) score.rawNotes = res.notes.map(function (n) { return { midi: n.midi, start: r6(n.start), dur: r6(n.dur), amp: r6(n.amp) }; });
    res.progress(1, 'Done');
    return score;
  }

  PA.importer = {
    fromMidi: fromMidi,
    midiParts: midiParts,
    fromMusicXML: fromMusicXML,
    fromTabText: fromTabText,
    fromChordSheet: fromChordSheet,
    fromText: fromText,
    detectText: detectText,
    fromFile: fromFile,
    fromAudio: fromAudio,
    toSong: toSong,
    normalizeChord: normalizeChord,
    audioEngineInfo: audioEngineInfo,
    TFJS_URL: TFJS_URL,
    TFJS_VERSION: TFJS_VERSION,
    MODEL_URL: MODEL_LOCAL_URL,
    MODEL_FILES: ['models/basic-pitch/model.json', 'models/basic-pitch/weights.json'],
    MODEL_CDN_URL: MODEL_CDN_URL,
    ACCEPT: '.mid,.midi,.kar,.musicxml,.xml,.mxl,.mp3,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac,.webm,.txt,.tab,.crd,.chopro,.chordpro,.cho,.pro,audio/*',
    config: config,
    GUITAR: GUITAR,
    // exposed for tests / advanced use
    _internal: {
      guitarize: guitarize, thinChord: thinChord, parseMidiFile: parseMidiFile, tabLineInfo: tabLineInfo, scanTabBody: scanTabBody,
      findTabSystems: findTabSystems, chordLineInfo: chordLineInfo, parseTuningText: parseTuningText, readMeta: readMeta,
      openZip: openZip, sniff: sniff, transcribe: transcribe, notesToScore: notesToScore,
      outputToNotesPoly: outputToNotesPoly, frameToTime: frameToTime, cleanNotes: cleanNotes, estimateBeats: estimateBeats,
      estimateKey: estimateKey, decodeAudio: decodeAudio, runBuiltin: runBuiltin, resample: resample, ensureBasicPitch: ensureBasicPitch,
      resetEngine: function () { modelPromise = null; engineState.engine = 'basic-pitch'; engineState.ready = false; engineState.error = null; engineState.modelUrl = null; }
    }
  };
})();
