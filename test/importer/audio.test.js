// Audio import on guitar recordings: phrases are rendered from real recorded guitar notes (test/data/notes) and
// transcribed with the built-in fallback transcriber (dependency-free, runs in Node). The Basic Pitch engine is
// checked too when TensorFlow.js can be required (set KG_TFJS=/path/to/node_modules/@tensorflow/tfjs); otherwise
// that part is skipped.
'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path');
const H = require('./helpers');
const A = require('./audio-lib');

// an original 4-bar phrase in G (90 bpm): melody in open position, then C, D and G chords strummed down
const PHRASE = [
  { t: 0, d: 1, midi: 55 }, { t: 1, d: 0.5, midi: 59 }, { t: 1.5, d: 0.5, midi: 62 }, { t: 2, d: 1, midi: 67 }, { t: 3, d: 1, midi: 62 },
  { t: 4, d: 0.5, midi: 64 }, { t: 4.5, d: 0.5, midi: 62 }, { t: 5, d: 1, midi: 59 }, { t: 6, d: 1, midi: 57 }, { t: 7, d: 1, midi: 55 },
  { t: 8, d: 2, midis: [48, 52, 55, 60, 64], strum: 0.012 }, { t: 10, d: 2, midis: [50, 57, 62, 66], strum: 0.012 },
  { t: 12, d: 4, midis: [43, 47, 50, 55, 59, 67], strum: 0.015 }];
const MELODY_TAB = '0:3/0 1:2/0 1.5:2/3 2:1/3 3:2/3 4:1/0 4.5:2/3 5:2/0 6:3/2 7:3/0';

/* minimal OfflineAudioContext stand-in that decodes 16-bit PCM WAV (so fromFile's audio path runs in Node) */
class FakeOAC {
  constructor(ch, len, sr) { this.sampleRate = sr; }
  decodeAudioData(buf, ok, err) {
    const b = Buffer.from(buf);
    if (b.toString('ascii', 0, 4) !== 'RIFF') { const e = new Error('not wav'); if (err) err(e); return Promise.reject(e); }
    const sr = b.readUInt32LE(24), n = b.readUInt32LE(40) / 2, x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = b.readInt16LE(44 + i * 2) / 32768;
    const ab = { sampleRate: sr, length: n, numberOfChannels: 1, getChannelData: () => x };
    if (ok) ok(ab);
    return Promise.resolve(ab);
  }
  createBuffer() { throw new Error('no resampling here'); }   // -> importer falls back to its own resampler
}

function tfjsPath() {
  const cands = [process.env.KG_TFJS, '@tensorflow/tfjs'].filter(Boolean);
  for (const c of cands) { try { return require.resolve(c); } catch (e) { /* next */ } }
  return null;
}

module.exports = async function () {
  const PA = H.load(), I = PA.importer, r = H.runner('audio');
  const sets = ['FluidR3_GM_acoustic_guitar_steel', 'MusyngKite_acoustic_guitar_nylon'];
  if (!sets.every(A.haveSet)) { console.log('audio: SKIPPED (no recorded guitar notes in test/data/notes)'); return r.done(); }
  const fmt = sc => sc.notes.map(n => n.t + ':' + n.s + '/' + n.f).join(' ');
  const ev = A.phraseToEvents(PHRASE, 90);

  for (const [set, minF1] of [[sets[0], 0.85], [sets[1], 0.75]]) {
    r.test('built-in transcriber, ' + set + ': notes, tempo, beats, strings and frets', async () => {
      const y = A.render(ev, { set });
      const raw = await I._internal.transcribe(y, { sampleRate: A.SR, engine: 'builtin' });
      const f = A.noteF1(ev, raw.notes, 0.05);
      assert.ok(f.f1 >= minF1, 'note F1 ' + f.f1.toFixed(3) + ' (P ' + f.p.toFixed(2) + ' R ' + f.r.toFixed(2) + ')');
      const sc = await I.fromAudio(y, { sampleRate: A.SR, engine: 'builtin', fileName: 'phrase.wav' });
      H.checkScore(assert, sc);
      assert.strictEqual(sc.title, 'phrase');
      assert.strictEqual(sc.approximate, true);
      assert.strictEqual(sc.source, 'audio');
      assert.strictEqual(sc.engine, 'builtin');
      assert.ok(Math.abs(sc.bpm - 90) <= 2, 'bpm ' + sc.bpm);
      assert.strictEqual(sc.approximateRhythm, false, 'notes were lined up to a beat grid');
      assert.strictEqual(sc.totalBeats, 16);
      assert.strictEqual(sc.key, 'G major');
      // the melody comes back on the right beats, in open position (G string open, B string open / 3rd fret, ...)
      assert.strictEqual(fmt({ notes: sc.notes.filter(n => n.t < 8) }), MELODY_TAB);
      // C chord at beat 8 in its open shape (x32010): at least 3 of its notes found, at most one stray note
      const c = sc.notes.filter(n => n.t === 8);
      const shape = ['5/3', '4/2', '3/0', '2/1', '1/0'];
      const inShape = c.filter(n => shape.includes(n.s + '/' + n.f)).length;
      assert.ok(inShape >= 3 && c.length - inShape <= 1, 'C chord ' + fmt({ notes: c }));
      assert.ok(Math.max(...sc.notes.map(n => n.f)) <= 5, 'stays in open position: ' + fmt(sc));
      assert.ok(Array.isArray(sc.audio.beatTimes) && Math.abs(sc.audio.beatTimes[0] - 0.3) < 0.05, 'beat 0 at the first note');
    });
  }

  r.test('strummed progression: chord lane from the recording', async () => {
    const V = s => PA.chordlib.voicings(s)[0].midis;
    const prog = ['G', 'C', 'D', 'G', 'Em', 'C', 'D', 'G'];
    const strums = [];
    prog.forEach((c, i) => [0, 1].forEach(h => strums.push({ t: i * 2 + h, d: 1, midis: h ? V(c).slice().reverse() : V(c), strum: 0.01 })));
    const y = A.render(A.phraseToEvents(strums, 90), { set: sets[0] });
    const sc = await I.fromAudio(y, { sampleRate: A.SR, engine: 'builtin' });
    H.checkScore(assert, sc);
    const syms = sc.chords.map(c => c.symbol).filter(Boolean);
    // the order of the changes is found (a quick change can be missed)
    const want = ['G', 'C', 'D', 'G', 'Em', 'D', 'G'];
    let k = 0; syms.forEach(s => { if (s === want[k]) k++; });
    assert.ok(k >= 6, 'chords ' + syms.join(' '));
    assert.ok(sc.chords.every(c => !c.symbol || PA.theory.parseChord(c.symbol)));
  });

  r.test('fromFile: a .wav goes to audio import, progress is reported, the model falls back to the built-in engine', async () => {
    const wav = A.wav(A.render(A.phraseToEvents(PHRASE.slice(0, 10), 90), { set: sets[0] }), A.SR);
    const had = globalThis.OfflineAudioContext;
    globalThis.OfflineAudioContext = FakeOAC;
    I._internal.resetEngine();
    try {
      const steps = [];
      const sc = await I.fromFile(new H.FakeFile(new Uint8Array(wav), 'my take.wav', 'audio/wav'), { onProgress: (f, label) => steps.push([f, label]) });
      H.checkScore(assert, sc);
      assert.strictEqual(sc.title, 'my take');
      assert.strictEqual(sc.engine, 'builtin');
      // no TF.js / no document in Node: the neural model can't load, the user is told
      assert.ok(sc.warnings.some(w => /built-in analyser/.test(w)), sc.warnings.join(' | '));
      assert.strictEqual(I.audioEngineInfo().engine, 'builtin');
      assert.ok(steps.length >= 4 && steps[steps.length - 1][0] === 1);
      for (let i = 1; i < steps.length; i++) assert.ok(steps[i][0] >= steps[i - 1][0] - 1e-9, 'progress goes forward');
      assert.strictEqual(fmt(sc), MELODY_TAB);
    } finally {
      if (had) globalThis.OfflineAudioContext = had; else delete globalThis.OfflineAudioContext;
      I._internal.resetEngine();
    }
  });

  r.test('silent or too short recordings are rejected', async () => {
    await assert.rejects(I.fromAudio(new Float32Array(22050), { sampleRate: 22050, engine: 'builtin' }), /silent/);
    await assert.rejects(I.fromAudio(new Float32Array(1000).fill(0.5), { sampleRate: 22050, engine: 'builtin' }), /too short/);
  });

  const tfjs = tfjsPath();
  if (!tfjs) console.log('audio: Basic Pitch test SKIPPED (TensorFlow.js not found; set KG_TFJS to run it)');
  else {
    r.test('Basic Pitch (TF.js in Node, model from models/basic-pitch) with the guitar settings', async () => {
      globalThis.tf = require(tfjs);
      globalThis.tf.env().set('PROD', true);
      if (!globalThis.atob) globalThis.atob = s => Buffer.from(s, 'base64').toString('binary');
      const root = path.join(__dirname, '..', '..');
      const hadFetch = globalThis.fetch;
      globalThis.fetch = async url => { const f = path.join(root, url); return { ok: fs.existsSync(f), json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) }; };
      I.config.modelUrls = ['models/basic-pitch/model.json'];
      I._internal.resetEngine();
      try {
        const y = A.render(ev, { set: sets[0] });
        const raw = await I._internal.transcribe(y, { sampleRate: A.SR, engine: 'basic-pitch' });
        const f = A.noteF1(ev, raw.notes, 0.05);
        assert.ok(f.f1 >= 0.85 && f.p >= 0.9, 'Basic Pitch note F1 ' + f.f1.toFixed(3) + ' (P ' + f.p.toFixed(2) + ' R ' + f.r.toFixed(2) + ')');
        const sc = await I.fromAudio(y, { sampleRate: A.SR, engine: 'basic-pitch' });
        assert.strictEqual(sc.engine, 'basic-pitch');
        assert.strictEqual(fmt({ notes: sc.notes.filter(n => n.t < 8) }), MELODY_TAB);
        // G chord: G, B and D only, in first position
        const g = sc.notes.filter(n => n.t === 12);
        assert.ok(g.length >= 3 && g.every(n => [7, 11, 2].includes(n.midi % 12) && n.f <= 3), 'G chord ' + fmt({ notes: g }));
      } finally {
        I.config.modelUrls = null; globalThis.fetch = hadFetch; I._internal.resetEngine();
      }
    });
  }

  return r.done();
};

if (require.main === module) module.exports().then(r => process.exit(r.fail ? 1 : 0));
