/*
 * Keystone Piano — song importer (src/importer.js)
 *
 * PA.importer.fromMidi(arrayBuffer, fileName)      -> Score
 * PA.importer.fromMusicXML(xmlString, fileName)    -> Score
 * await PA.importer.fromFile(file, {onProgress})   -> Score   (.mid .midi .kar .musicxml .xml .mxl + audio)
 * await PA.importer.fromAudio(file, {onProgress})  -> Score   (approximate transcription, score.approximate = true)
 * PA.importer.audioEngineInfo()                    -> { engine: 'basic-pitch'|'builtin', ready, modelUrl, backend, ... }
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
 *   "melodia trick" loop, exact window-hop time mapping, tunable thresholds, and defaults re-tuned for piano
 *   (onset 0.6 / frame 0.3 / min 5 frames / no melodia trick: note F1 on held-out MAESTRO piano 0.72 -> 0.84).
 * Model files (TF.js graph model converted by Spotify; 174.5 kB JSON + 742.4 kB weights), shipped next to
 * index.html: models/basic-pitch/model.json + models/basic-pitch/group1-shard1of1.bin. Pages opened from disk
 * (file://) can't fetch relative files, so they fall back to the same files on cdn.jsdelivr.net (MODEL_CDN_URL).
 *
 * TensorFlow.js: tested with @tensorflow/tfjs 4.22.0, UMD build dist/tf.min.js (PA.importer.TFJS_URL, loaded with
 * Subresource Integrity). It is injected as a <script> tag lazily, only when the user imports an audio file.
 *
 * Fallback: a built-in, dependency-free polyphonic transcriber (log-frequency STFT, harmonic-sum pitch salience
 * with iterative harmonic cancellation, per-pitch spectral-flux onsets, same note tracker as Basic Pitch).
 *
 * Tests, tuning scripts and accuracy numbers: test/importer/ (run_tests.js).
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};

  var TFJS_VERSION = '4.22.0';
  var TFJS_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@' + TFJS_VERSION + '/dist/tf.min.js';
  // SHA-384 of tf.min.js from the npm tarball (jsDelivr/unpkg serve npm files byte-for-byte).
  var TFJS_SRI = 'sha384-vE8hbVJ4lezako5rlvE7bY0BVzWlFhZncPlckrqNwcUQpVtgbENTgZ8TBbnPjZre';
  var TFJS_URLS = [TFJS_URL, 'https://unpkg.com/@tensorflow/tfjs@' + TFJS_VERSION + '/dist/tf.min.js'];
  var BASIC_PITCH_VERSION = '1.0.1';
  var MODEL_LOCAL_URL = 'models/basic-pitch/model.json';
  var MODEL_CDN_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@' + BASIC_PITCH_VERSION + '/model/model.json';

  var LOW = 21, HIGH = 108;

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

  function sortNotes(notes) {
    notes.sort(function (a, b) { return a.t - b.t || a.midi - b.midi; });
    return notes;
  }

  function makeScore(meta, notes) {
    notes = notes.filter(function (n) { return n.d > 0 && n.midi >= LOW && n.midi <= HIGH; });
    notes.forEach(function (n) {
      n.t = r6(n.t); n.d = r6(n.d);
      if (n.hand !== 'L') n.hand = 'R';
      if (n.finger == null || !(n.finger >= 1 && n.finger <= 5)) n.finger = null;
      if (!(n.vel >= 0 && n.vel <= 1)) n.vel = 0.8;
      n.vel = Math.round(n.vel * 1000) / 1000;
    });
    sortNotes(notes);
    var end = 0;
    notes.forEach(function (n) { if (n.t + n.d > end) end = n.t + n.d; });
    var score = {
      title: meta.title || 'Imported song',
      composer: meta.composer || '',
      bpm: meta.bpm > 0 ? Math.round(meta.bpm * 100) / 100 : 120,
      timeSig: meta.timeSig || [4, 4],
      key: meta.key || null,
      totalBeats: r6(Math.max(end, meta.totalBeats || 0)),
      notes: notes
    };
    if (meta.extra) Object.keys(meta.extra).forEach(function (k) { score[k] = meta.extra[k]; });
    return score;
  }

  /* ------------------------------------------------------------ hand split */

  var RIGHT_RE = /(^|[^a-z])(right|rh|r\.h\.?|treble|upper|melody|lead|soprano|top|primo|diskant)([^a-z]|$)|^r$/i;
  var LEFT_RE = /(^|[^a-z])(left|lh|l\.h\.?|bass|lower|accomp|accompaniment|bottom|secondo|alto clef)([^a-z]|$)|^l$/i;
  function handFromName(name) {
    if (!name) return null;
    var r = RIGHT_RE.test(name), l = LEFT_RE.test(name);
    if (r && !l) return 'R';
    if (l && !r) return 'L';
    return null;
  }

  /**
   * Assigns n.hand ('R'/'L') to every note following the music: notes are grouped by onset, each group is split
   * at the cheapest point (hand span, number of fingers, distance to each hand's running centre, notes already
   * held, a soft bias around middle C). eps = onset tolerance in the notes' time unit.
   */
  var SPLIT = { wc: 0.15, wr: 0.15, wg: 0.8, gap: 7, mean: true, ws: 1, rb: 60, rbw: 1, lb: 66, lbw: 0.6 }; // weights tuned on test/importer hand-labelled pieces
  function splitHands(notes, eps) {
    if (!notes.length) return notes;
    eps = eps || 0.02;
    var sorted = notes.slice().sort(function (a, b) { return a.t - b.t || a.midi - b.midi; });
    var rc = 67, lc = 50, rRange = null, lRange = null;
    var held = { R: [], L: [] };
    var i = 0;
    function cost(S, hand, t) {
      var h = held[hand].filter(function (n) { return n.t + n.d > t + eps; });
      held[hand] = h;
      if (!S.length) return 0;
      var all = S.concat(h.map(function (n) { return n.midi; }));
      var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
      var span = hi - lo, c = 0;
      var sSpan = S[S.length - 1] - S[0];
      if (sSpan > 12) c += (sSpan - 12) * SPLIT.ws; // one hand spans about an octave (a tenth at most)
      if (sSpan > 16) c += 60;
      if (span > 14) c += (span - 14) * 0.6;       // ... including keys it is still holding
      if (S.length > 5) c += 80 * (S.length - 5);  // five fingers
      if (all.length > 5) c += 6 * (all.length - 5);
      var center = hand === 'R' ? rc : lc, rg = hand === 'R' ? rRange : lRange;
      if (SPLIT.mean) c += Math.abs(S.reduce(function (a, b) { return a + b; }, 0) / S.length - center) * SPLIT.wc * Math.sqrt(S.length);
      for (var k = 0; k < S.length; k++) {
        var p = S[k];
        if (!SPLIT.mean) c += Math.abs(p - center) * SPLIT.wc;
        if (k > 0 && S[k] - S[k - 1] > SPLIT.gap) c += (S[k] - S[k - 1] - SPLIT.gap) * SPLIT.wg; // open spacing within one hand
        if (rg) c += Math.min(p < rg[0] ? rg[0] - p : p > rg[1] ? p - rg[1] : 0, 14) * SPLIT.wr; // stay where the hand was
        if (hand === 'R' && p < SPLIT.rb) c += (SPLIT.rb - p) * SPLIT.rbw;   // soft preference: right hand from middle C up,
        if (hand === 'L' && p > SPLIT.lb) c += (p - SPLIT.lb) * SPLIT.lbw;   // left hand below ~F#4
      }
      return c;
    }
    while (i < sorted.length) {
      var t0 = sorted[i].t, g = [];
      while (i < sorted.length && sorted[i].t - t0 <= eps) g.push(sorted[i++]);
      g.sort(function (a, b) { return a.midi - b.midi; });
      var P = g.map(function (n) { return n.midi; });
      var best = 0, bestC = Infinity;
      for (var k = 0; k <= P.length; k++) {
        var c = cost(P.slice(0, k), 'L', t0) + cost(P.slice(k), 'R', t0);
        if (c < bestC - 1e-9) { bestC = c; best = k; }
      }
      var L = g.slice(0, best), R = g.slice(best);
      L.forEach(function (n) { n.hand = 'L'; held.L.push(n); });
      R.forEach(function (n) { n.hand = 'R'; held.R.push(n); });
      if (R.length) {
        var mr = R.reduce(function (s, n) { return s + n.midi; }, 0) / R.length;
        rc = 0.75 * rc + 0.25 * mr; rRange = [R[0].midi, R[R.length - 1].midi];
      }
      if (L.length) {
        var ml = L.reduce(function (s, n) { return s + n.midi; }, 0) / L.length;
        lc = 0.75 * lc + 0.25 * ml; lRange = [L[0].midi, L[L.length - 1].midi];
      }
      if (rc - lc < 7) { var mid = (rc + lc) / 2; rc = mid + 3.5; lc = mid - 3.5; }
    }
    return notes;
  }

  /* ------------------------------------------------------------------ MIDI */

  function fromMidi(arrayBuffer, fileName) {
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
      var tick = 0, status = 0, tr = { name: '', inst: '', notes: [], tempos: [], timeSigs: [], keySigs: [], texts: [], maxTick: 0 };
      var active = {};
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
          var note = { ch: ch, key: d1, vel: d2, tick: tick, endTick: -1, restruck: restruck };
          list.push(note); tr.notes.push(note);
        } else if (hi === 0x80 || hi === 0x90) {
          noteOff(ch, d1, tick);
        }
      }
      tr.maxTick = tick;
      tr.notes.forEach(function (n) { if (n.endTick < 0) n.endTick = Math.max(tick, n.tick + 1); });
      return tr;
    }

    var allTempos = [], timeSigs = [], keySigs = [];
    tracks.forEach(function (t) { allTempos = allTempos.concat(t.tempos); timeSigs = timeSigs.concat(t.timeSigs); keySigs = keySigs.concat(t.keySigs); });
    var bt = function (a, c) { return a.tick - c.tick; };
    allTempos.sort(bt); timeSigs.sort(bt); keySigs.sort(bt);
    var bpm = smpte ? 120 : allTempos.length ? 60e6 / allTempos[0].uspq : 120;
    if (!(bpm > 5 && bpm < 1000)) bpm = 120;
    function toBeats(tick) { return smpte ? tick / ticksPerSec * 2 : tick / ticksPerBeat; }

    // parts = (track, channel) pairs that carry notes; channel 10 (index 9) is drums and ignored
    var parts = [], partMap = {};
    tracks.forEach(function (tr, ti) {
      tr.notes.forEach(function (n) {
        if (n.ch === 9) return;
        var key = ti + ':' + n.ch;
        var part = partMap[key];
        if (!part) { part = partMap[key] = { name: tr.name || tr.inst || '', inst: tr.inst, notes: [] }; parts.push(part); }
        var t = toBeats(n.tick), e = toBeats(n.endTick);
        part.notes.push({ midi: clampMidi(n.key), t: t, d: Math.max(e - t, 1 / 64), hand: 'R', finger: null, vel: n.vel / 127 });
      });
    });
    if (!parts.length) fail('This MIDI file has no piano notes in it (only drums or empty tracks).');
    assignPartHands(parts, 0.03);
    var notes = [];
    parts.forEach(function (pt) { notes = notes.concat(pt.notes); });

    var title = '';
    var first = tracks[0];
    if (first && first.name && !isGenericName(first.name) && !handFromName(first.name)) title = first.name.trim();
    if (!title) title = titleFromFileName(fileName);
    var composer = '';
    var meta = {
      title: title, composer: composer, bpm: bpm,
      timeSig: timeSigs.length ? [timeSigs[0].num, timeSigs[0].den] : [4, 4],
      key: keySigs.length ? keyName(keySigs[0].sf, keySigs[0].mi === 1) : null,
      extra: { source: 'midi' }
    };
    if (allTempos.length > 1 && !smpte) {
      var changes = [], last = null;
      allTempos.forEach(function (tm) {
        var v = Math.round(60e6 / tm.uspq * 100) / 100;
        if (v !== last) { changes.push({ t: r6(toBeats(tm.tick)), bpm: v }); last = v; }
      });
      if (changes.length > 1) meta.extra.tempoChanges = changes;
    }
    if (format === 2) meta.extra.midiFormat = 2;
    return makeScore(meta, notes);
  }

  function isGenericName(s) {
    return /^\s*(untitled|track\s*\d*|piano\s*\d*|acoustic grand piano|grand piano|bright acoustic piano|sequence\s*\d*|new song|midi|tempo track|conductor|.*\.(mid|midi|kar))\s*$/i.test(s);
  }

  function decodeText(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\0/g, '').trim(); } catch (e) { /* latin-1 */ }
    var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s.replace(/\0/g, '').trim();
  }

  function meanPitch(notes) {
    var s = 0, w = 0;
    notes.forEach(function (n) { s += n.midi * n.d; w += n.d; });
    return w ? s / w : 60;
  }

  /** parts: [{name, notes}] -> sets note.hand. */
  function assignPartHands(parts, eps) {
    var withNotes = parts.filter(function (p) { return p.notes.length; });
    var all = [];
    withNotes.forEach(function (p) { all = all.concat(p.notes); });
    if (withNotes.length < 2) { splitHands(all, eps); return; }
    withNotes.forEach(function (p) { p.tag = handFromName(p.name) || handFromName(p.inst); p.avg = meanPitch(p.notes); });
    var tagged = withNotes.filter(function (p) { return p.tag; });
    var hasR = tagged.some(function (p) { return p.tag === 'R'; }), hasL = tagged.some(function (p) { return p.tag === 'L'; });
    function setHand(p, h) { p.notes.forEach(function (n) { n.hand = h; }); }
    if (hasR && hasL) {
      var avgOf = function (h) { var ps = tagged.filter(function (p) { return p.tag === h; }); return ps.reduce(function (s, p) { return s + p.avg; }, 0) / ps.length; };
      var ar = avgOf('R'), al = avgOf('L');
      withNotes.forEach(function (p) { setHand(p, p.tag || (Math.abs(p.avg - ar) <= Math.abs(p.avg - al) ? 'R' : 'L')); });
      return;
    }
    if (withNotes.length === 2) {
      var a = withNotes[0], c = withNotes[1];
      if (a.tag || c.tag) {
        var t = a.tag ? a : c, o = a.tag ? c : a;
        setHand(t, t.tag); setHand(o, t.tag === 'R' ? 'L' : 'R');
        return;
      }
      if (Math.abs(a.avg - c.avg) >= 4) {
        setHand(a, a.avg >= c.avg ? 'R' : 'L'); setHand(c, a.avg >= c.avg ? 'L' : 'R');
        return;
      }
    }
    splitHands(all, eps);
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

  function fromMusicXML(xmlString, fileName) {
    if (typeof xmlString !== 'string' || !xmlString.trim()) fail('This MusicXML file is empty.');
    if (typeof DOMParser === 'undefined') fail('MusicXML import needs a web browser.');
    var doc = new DOMParser().parseFromString(xmlString.replace(/^﻿/, ''), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) fail("This MusicXML file is damaged and can't be read.");
    var root = doc.documentElement;
    if (!root || (root.localName !== 'score-partwise' && root.localName !== 'score-timewise')) {
      if (root && root.localName === 'opus') fail('This MusicXML file is an "opus" (a collection). Please open one of the pieces inside it.');
      fail("This XML file isn't a MusicXML score.");
    }
    // normalise to [{id, measures:[element]}]
    var parts = [], byId = {};
    var partNames = {};
    kids(kid(root, 'part-list'), 'score-part').forEach(function (sp) {
      partNames[sp.getAttribute('id')] = (kidText(sp, 'part-name') || '') + ' ' + (kidText(sp, 'part-abbreviation') || '');
    });
    if (root.localName === 'score-partwise') {
      kids(root, 'part').forEach(function (p) { parts.push({ id: p.getAttribute('id'), measures: kids(p, 'measure') }); });
    } else {
      kids(root, 'measure').forEach(function (m) {
        kids(m, 'part').forEach(function (p) {
          var id = p.getAttribute('id');
          if (!byId[id]) { byId[id] = { id: id, measures: [] }; parts.push(byId[id]); }
          byId[id].measures.push(p);
        });
      });
    }
    if (!parts.length) fail('This MusicXML file has no parts.');

    var tempo = null, timeSig = null, key = null, notes = [], totalBeats = 0;
    var tempoChanges = [];
    function noteTempo(bpmVal, at) {
      if (!(bpmVal > 5 && bpmVal < 1000)) return;
      if (tempo == null) tempo = bpmVal;
      if (!tempoChanges.length || tempoChanges[tempoChanges.length - 1].bpm !== bpmVal) tempoChanges.push({ t: r6(at), bpm: Math.round(bpmVal * 100) / 100 });
    }

    var partResults = [];
    parts.forEach(function (part) {
      var divisions = 1, staves = 1, clefs = {}, firstClefs = {}, transpose = 0;
      var mStart = 0, pos = 0, lastStart = 0;
      var openTies = {};
      var pNotes = [];
      part.measures.forEach(function (meas) {
        pos = mStart;
        var mEnd = mStart;
        kids(meas).forEach(function (el) {
          var nm = el.localName;
          if (nm === 'attributes') {
            var dv = num(kidText(el, 'divisions'), 0); if (dv > 0) divisions = dv;
            var st = num(kidText(el, 'staves'), 0); if (st > 0) staves = st;
            var ky = kid(el, 'key');
            if (ky && key == null && kid(ky, 'fifths')) key = keyName(num(kidText(ky, 'fifths'), 0), (kidText(ky, 'mode') || '').toLowerCase() === 'minor');
            var tm = kid(el, 'time');
            if (tm && timeSig == null && kid(tm, 'beats')) {
              var bts = String(kidText(tm, 'beats')).split('+').reduce(function (s, x) { return s + num(x, 0); }, 0);
              var bty = num(kidText(tm, 'beat-type'), 4);
              if (bts > 0 && bty > 0) timeSig = [bts, bty];
            }
            kids(el, 'clef').forEach(function (cl) {
              var sn = num(cl.getAttribute('number'), 1);
              clefs[sn] = kidText(cl, 'sign') || 'G';
              if (!firstClefs[sn]) firstClefs[sn] = clefs[sn];
            });
            var tp = kid(el, 'transpose');
            if (tp) transpose = num(kidText(tp, 'chromatic'), 0) + 12 * num(kidText(tp, 'octave-change'), 0);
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
            var pitch = kid(el, 'pitch');
            if (!pitch || kid(el, 'rest') || dur <= 0) return;
            var step = (kidText(pitch, 'step') || 'C').toUpperCase();
            var midi = (num(kidText(pitch, 'octave'), 4) + 1) * 12 + (STEP[step] || 0) + Math.round(num(kidText(pitch, 'alter'), 0)) + transpose;
            midi = clampMidi(midi);
            var staff = num(kidText(el, 'staff'), 1);
            var hand = staves >= 2 ? (staff <= 1 ? 'R' : 'L') : ((firstClefs[staff] || clefs[staff] || 'G') === 'F' ? 'L' : 'R');
            var finger = null;
            var nots = kids(el, 'notations');
            var tieStart = false, tieStop = false;
            kids(el, 'tie').forEach(function (t) { if (t.getAttribute('type') === 'start') tieStart = true; if (t.getAttribute('type') === 'stop') tieStop = true; });
            nots.forEach(function (nt) {
              kids(nt, 'tied').forEach(function (t) { if (t.getAttribute('type') === 'start') tieStart = true; if (t.getAttribute('type') === 'stop') tieStop = true; });
              kids(nt, 'technical').forEach(function (tc) {
                var f = kidText(tc, 'fingering');
                if (f && finger == null) { var m = f.match(/[1-5]/); if (m) finger = +m[0]; }
              });
            });
            var tieKey = String(midi);
            var open = openTies[tieKey];
            if (tieStop && open && Math.abs(open.t + open.d - start) < 0.02) {
              open.d = start + dur - open.t;
              if (!tieStart) delete openTies[tieKey];
              return;
            }
            var n = { midi: midi, t: start, d: dur, hand: hand, finger: finger, vel: 0.8 };
            pNotes.push(n);
            if (tieStart) openTies[tieKey] = n; else delete openTies[tieKey];
          }
        });
        if (pos > mEnd) mEnd = pos;
        mStart = mEnd;
      });
      if (mStart > totalBeats) totalBeats = mStart;
      partResults.push({ name: partNames[part.id] || '', notes: pNotes });
      notes = notes.concat(pNotes);
    });
    if (!notes.length) fail('This MusicXML file has no notes to play.');

    var work = kid(root, 'work');
    var title = (work && kidText(work, 'work-title')) || kidText(root, 'movement-title') || '';
    if (!title) {
      kids(root, 'credit').forEach(function (cr) {
        if (!title && kidText(cr, 'credit-type') === 'title') title = kidText(cr, 'credit-words') || '';
      });
    }
    var composer = '';
    kids(kid(root, 'identification'), 'creator').forEach(function (cr) { if (!composer && cr.getAttribute('type') === 'composer') composer = cr.textContent.trim(); });
    var meta = {
      title: title.replace(/\s+/g, ' ').trim() || titleFromFileName(fileName),
      composer: composer.replace(/\s+/g, ' ').trim(), bpm: tempo || 120,
      timeSig: timeSig || [4, 4], key: key, totalBeats: totalBeats,
      extra: { source: 'musicxml' }
    };
    if (tempoChanges.length > 1) meta.extra.tempoChanges = tempoChanges;
    return makeScore(meta, notes);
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

  async function fromMxl(bytes, fileName) {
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
    return fromMusicXML(bytesToText(await zip.read(target)), fileName);
  }

  function sniff(b) {
    function s(p, n) { var r = ''; for (var i = 0; i < n && p + i < b.length; i++) r += String.fromCharCode(b[p + i]); return r; }
    if (s(0, 4) === 'MThd') return 'midi';
    if (s(0, 4) === 'RIFF' && s(8, 4) === 'RMID') return 'midi';
    if (s(0, 4) === 'RIFF' && (s(8, 4) === 'WAVE' || s(8, 4) === 'AVI ')) return 'audio';
    if (s(0, 4) === 'PK\u0003\u0004') return 'zip';
    if (s(0, 3) === 'ID3' || s(0, 4) === 'OggS' || s(0, 4) === 'fLaC' || s(4, 4) === 'ftyp' || s(0, 4) === 'FORM' || s(0, 4) === '\u001aEß£') return 'audio';
    if (b.length > 1 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'audio'; // MPEG / ADTS frame sync
    var head = bytesToText(b.subarray(0, Math.min(b.length, 4000)));
    if (/<score-(partwise|timewise)/.test(head) || /<!DOCTYPE\s+score-/.test(head)) return 'musicxml';
    if (/^\s*<\?xml/.test(head)) return 'xml';
    return null;
  }

  var AUDIO_EXT = /\.(mp3|wav|wave|ogg|oga|opus|m4a|mp4|aac|flac|webm|aif|aiff|caf)$/i;

  async function fromFile(file, opts) {
    if (!file) fail('No file was chosen.');
    var name = file.name || '';
    var buf;
    try { buf = await file.arrayBuffer(); } catch (e) { fail("Couldn't read this file from your device."); }
    var b = new Uint8Array(buf);
    if (!b.length) fail('This file is empty.');
    var kind = sniff(b);
    var ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    if (kind === 'midi' || (!kind && (ext === 'mid' || ext === 'midi' || ext === 'kar'))) return fromMidi(buf, name);
    if (kind === 'zip') {
      if (ext && ext !== 'mxl' && ext !== 'zip') fail('This looks like a zip archive, not a score. Please choose a .mxl, .musicxml or .mid file.');
      return fromMxl(b, name);
    }
    if (kind === 'musicxml' || kind === 'xml' || ext === 'musicxml' || ext === 'xml') return fromMusicXML(bytesToText(b), name);
    if (kind === 'audio' || AUDIO_EXT.test(name) || /^(audio|video)\//.test(file.type || '')) return fromAudio(file, opts || {});
    fail('This file type is not supported. Please choose a MIDI (.mid), MusicXML (.musicxml, .xml, .mxl) or audio (MP3, WAV, OGG, M4A) file.');
  }

  /* =================================================================== AUDIO */

  var SR = 22050;
  var config = {
    engine: 'auto',                 // 'auto' | 'basic-pitch' | 'builtin'
    modelUrls: null,                // override list of model.json URLs
    tfjsUrls: null,                 // override list of TF.js script URLs
    loadTimeoutMs: 45000,
    batchWindows: 1,
    // Basic Pitch note-creation parameters (tuned on piano recordings, see test/importer)
    bp: { onsetThresh: 0.6, frameThresh: 0.3, minNoteLen: 5, inferOnsets: true, melodia: false, energyTol: 11 },
    builtin: {},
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
    var proto = (location && location.protocol) || '';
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
          onStatus && onStatus('Loading the piano transcription model…');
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
    // argRelMax along time (order 1, clipped edges) then threshold
    var starts = [];
    for (var t = 0; t < nFrames; t++) {
      for (var p = 0; p < NP; p++) {
        var v = on[t * NP + p];
        if (v <= onsetThresh) continue;
        if (t > 0 && !(v > on[(t - 1) * NP + p])) continue;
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

  // Built-in analyser parameters (tuned on the synthetic, Salamander and MAESTRO test recordings)
  var BI = {
    nfft: 4096, binsPerSemi: 3, maxHz: 9000, harmonics: 8, hExp: 1, maxPoly: 6, fundRatio: 0,
    relThresh: 0.15, absThresh: 0.02, gamma: 15,
    onsetThresh: 0.4, frameThresh: 0.3, minNoteLen: 7, inferOnsets: false, energyTol: 8
  };

  async function runBuiltin(audio, progress) {
    var P = Object.assign({}, BI, config.builtin || {});
    var N = P.nfft, hop = BP_HOP, fft = makeFFT(N);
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
        for (p = 0; p < NP; p++) {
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
        for (p = 0; p < NP; p++) {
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
    notes = notes.filter(function (n) { return n.dur >= minDur && n.midi >= LOW && n.midi <= HIGH; });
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
    // merge fragments: same pitch, touching, second one has no real onset (melodia leftovers)
    var byPitch = {};
    notes.forEach(function (n) { (byPitch[n.midi] = byPitch[n.midi] || []).push(n); });
    var out = [];
    Object.keys(byPitch).forEach(function (k) {
      var list = byPitch[k], cur = null;
      list.forEach(function (n) {
        if (cur && n.start - (cur.start + cur.dur) < (opt.mergeGap || 0.04) && (n.melodia || n.start - cur.start < 0.07)) {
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
    notes.forEach(function (n) {
      var i = Math.round(n.start * FPS);
      if (i >= 0 && i < len) env[i] += Math.sqrt(Math.max(0.05, n.amp)) * (n.midi < 55 ? 1.3 : 1);
    });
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

  /** Raw transcription (seconds) -> practisable Score */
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
        notes.push({ midi: n.midi, t: Math.max(0, t), d: d, hand: 'R', finger: null, vel: clamp(0.35 + 0.65 * n.amp, 0.2, 1) });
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
        notes.push({ midi: n.midi, t: Math.round((n.start - offset) * 100) / 100, d: Math.max(0.05, Math.round(n.dur * 100) / 100), hand: 'R', finger: null, vel: clamp(0.35 + 0.65 * n.amp, 0.2, 1) });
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
    splitHands(notes, useBeats ? 0.01 : 0.035);
    notes = capPolyphony(notes, 5, useBeats ? 0.01 : 0.035);
    var meta = {
      title: info.title, composer: '', bpm: bpm, timeSig: [4, 4],
      key: estimateKey(notes),
      totalBeats: 0,
      extra: {
        source: 'audio', approximate: true, engine: info.engine,
        audio: { duration: Math.round(duration * 100) / 100, quantized: useBeats, beatTimes: beatTimes, offset: offset, tempoClarity: clarity == null ? null : Math.round(clarity * 100) / 100 },
        warnings: warnings
      }
    };
    var end = 0; notes.forEach(function (n) { end = Math.max(end, n.t + n.d); });
    meta.totalBeats = useBeats ? Math.ceil(end / 4 - 1e-9) * 4 : Math.ceil(end);
    return makeScore(meta, notes);
  }

  function capPolyphony(notes, max, eps) {
    var out = [];
    ['R', 'L'].forEach(function (h) {
      var hs = notes.filter(function (n) { return n.hand === h; }).sort(function (a, b) { return a.t - b.t; });
      var i = 0;
      while (i < hs.length) {
        var g = [hs[i]], t0 = hs[i].t; i++;
        while (i < hs.length && hs[i].t - t0 <= eps) g.push(hs[i++]);
        if (g.length > max) {
          g.sort(function (a, b) { return a.midi - b.midi; });
          var keep = [h === 'R' ? g[g.length - 1] : g[0]];
          var rest = g.filter(function (n) { return n !== keep[0]; }).sort(function (a, b) { return b.vel - a.vel; });
          g = keep.concat(rest.slice(0, max - 1));
        }
        out = out.concat(g);
      }
    });
    return out;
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
    var cleaned = cleanNotes(rawNotes, opts.clean || config.clean);
    out.engine = used;
    return { notes: cleaned, unfiltered: rawNotes, engine: used, duration: duration, warnings: warnings, progress: progress, activations: opts.keepActivations ? out : null };
  }

  async function fromAudio(file, opts) {
    opts = opts || {};
    var res = await transcribe(file, opts);
    res.progress(0.95, 'Lining the notes up to the beat…');
    await sleep(0);
    if (!res.notes.length) fail('No piano notes could be found in this recording. Try a clearer recording of solo piano.');
    var title = titleFromFileName(opts.fileName || (file && file.name) || 'Recording');
    var score = notesToScore(res.notes, { duration: res.duration, engine: res.engine, title: title, warnings: res.warnings });
    if (opts.includeRaw) score.rawNotes = res.notes.map(function (n) { return { midi: n.midi, start: r6(n.start), dur: r6(n.dur), amp: r6(n.amp) }; });
    res.progress(1, 'Done');
    return score;
  }

  PA.importer = {
    fromMidi: fromMidi,
    fromMusicXML: fromMusicXML,
    fromFile: fromFile,
    fromAudio: fromAudio,
    audioEngineInfo: audioEngineInfo,
    TFJS_URL: TFJS_URL,
    TFJS_VERSION: TFJS_VERSION,
    MODEL_URL: MODEL_LOCAL_URL,
    MODEL_FILES: ['models/basic-pitch/model.json', 'models/basic-pitch/weights.json'],
    MODEL_CDN_URL: MODEL_CDN_URL,
    config: config,
    // exposed for tests / advanced use
    _internal: {
      splitHands: splitHands, SPLIT: SPLIT, openZip: openZip, sniff: sniff, transcribe: transcribe, notesToScore: notesToScore,
      outputToNotesPoly: outputToNotesPoly, frameToTime: frameToTime, cleanNotes: cleanNotes, estimateBeats: estimateBeats,
      estimateKey: estimateKey, decodeAudio: decodeAudio, runBuiltin: runBuiltin, resample: resample, ensureBasicPitch: ensureBasicPitch,
      resetEngine: function () { modelPromise = null; engineState.engine = 'basic-pitch'; engineState.ready = false; engineState.error = null; engineState.modelUrl = null; }
    }
  };
})();
