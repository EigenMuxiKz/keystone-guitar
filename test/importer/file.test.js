// PA.importer.fromFile dispatch (extension + content sniffing), fromText, error messages, engine info.
'use strict';
const assert = require('assert');
const H = require('./helpers');

module.exports = async function () {
  const PA = H.load(), I = PA.importer, r = H.runner('file');
  const F = (data, name, type) => new H.FakeFile(typeof data === 'string' ? data : new Uint8Array(data), name, type);
  const TAB = ['e|-----0-----|', 'B|---1---1---|', 'G|-----------|', 'D|-----------|', 'A|-3---------|', 'E|-----------|'].join('\n');
  const SHEET = '{title: Little Light}\n[C]Shine a [F]little [C]light';
  const midi = H.makeMidi({ tracks: [{ name: 'Guitar', channel: 0, program: 24, notes: [{ t: 0, d: 1, midi: 64 }, { t: 1, d: 1, midi: 67 }] }] });
  const XML = '<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>' +
    '<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' +
    '<note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration></note></measure></part></score-partwise>';

  r.test('MIDI by extension (.mid .midi .kar) and by content', async () => {
    for (const name of ['a.mid', 'b.MIDI', 'c.kar', 'no-extension', 'wrong.txt']) {
      const sc = await I.fromFile(F(midi, name));
      assert.strictEqual(sc.source, 'midi', name);
      assert.deepStrictEqual(sc.notes.map(n => n.midi), [64, 67]);
    }
  });

  r.test('MusicXML (.musicxml .xml), and pasted MusicXML text', async () => {
    for (const name of ['a.musicxml', 'b.xml', 'c']) {
      const sc = await I.fromFile(F(XML, name));
      assert.strictEqual(sc.source, 'musicxml', name);
      assert.strictEqual(sc.notes[0].midi, 64);
      assert.strictEqual(sc.title, name === 'c' ? 'c' : name.replace(/\..*$/, ''));
    }
    assert.strictEqual(I.fromText(XML).source, 'musicxml');
  });

  r.test('text files: .txt / .tab / no extension -> tab or chord sheet by content; .crd .chopro .pro -> chord sheet', async () => {
    assert.strictEqual((await I.fromFile(F(TAB, 'riff.txt'))).source, 'tab');
    assert.strictEqual((await I.fromFile(F(TAB, 'riff.tab'))).source, 'tab');
    assert.strictEqual((await I.fromFile(F(SHEET, 'song.txt'))).source, 'chordsheet');
    for (const ext of ['crd', 'chopro', 'pro', 'cho']) {
      const sc = await I.fromFile(F(SHEET, 'song.' + ext));
      assert.strictEqual(sc.source, 'chordsheet', ext);
      assert.strictEqual(sc.title, 'Little Light');
      assert.deepStrictEqual(sc.chords.map(c => c.symbol), ['C', 'F', 'C']);
    }
    // a .pro file that only holds tab is still read as tab
    assert.strictEqual((await I.fromFile(F(TAB, 'odd.pro'))).source, 'tab');
    // titles fall back to the file name
    assert.strictEqual((await I.fromFile(F(TAB, 'My_Riff.tab'))).title, 'My Riff');
    // UTF-16 text (Windows Notepad "Unicode")
    const u16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(SHEET, 'utf16le')]);
    assert.strictEqual((await I.fromFile(F(u16, 'win.txt'))).title, 'Little Light');
  });

  r.test('fromText: tab, chord sheet, GTab', () => {
    assert.strictEqual(I.fromText(TAB).source, 'tab');
    assert.strictEqual(I.fromText(SHEET).source, 'chordsheet');
    const g = I.fromText('1:0/1 2:1/1 | 3:0+2:1/2 r/2', { title: 'Pasted' });
    assert.strictEqual(g.source, 'gtab');
    assert.strictEqual(g.title, 'Pasted');
    assert.deepStrictEqual(g.notes.map(n => n.s + '/' + n.f), ['1/0', '2/1', '3/0', '2/1']);
    assert.strictEqual(g.totalBeats, 8);
    assert.deepStrictEqual(g.warnings, []);
    assert.strictEqual(I.fromText(TAB, { kind: 'tab', bpm: 120 }).bpm, 120);
    assert.throws(() => I.fromText('nothing musical here'), /Couldn't find guitar tab or chords/);
  });

  r.test('unsupported or broken files give clear messages', async () => {
    await assert.rejects(I.fromFile(F('%PDF-1.4 ...', 'song.pdf')), /PDF/);
    await assert.rejects(I.fromFile(F('\u0018FICHIER GUITAR PRO v5.00', 'song.gp5')), /Guitar Pro/);
    await assert.rejects(I.fromFile(F(new Uint8Array(0), 'empty.mid')), /empty/);
    await assert.rejects(I.fromFile(F(H.makeZip([{ name: 'a.txt', data: 'x' }]), 'archive.zip')), /No MusicXML score/);
    await assert.rejects(I.fromFile(F(H.makeZip([{ name: 'a.txt', data: 'x' }]), 'photos.docx')), /zip archive/);
    await assert.rejects(I.fromFile(F([1, 2, 3, 4, 5], 'thing.bin')), /not supported/);
    await assert.rejects(I.fromFile(null), /No file/);
  });

  r.test('engine info and accepted types', () => {
    const info = I.audioEngineInfo();
    ['engine', 'ready', 'modelUrl', 'backend', 'tfjsVersion', 'error'].forEach(k => assert.ok(k in info, k));
    assert.ok(/^(basic-pitch|builtin)$/.test(info.engine));
    ['.mid', '.midi', '.kar', '.musicxml', '.xml', '.mxl', '.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac', '.txt', '.tab', '.crd', '.chopro', '.pro'].forEach(ext =>
      assert.ok(I.ACCEPT.split(',').includes(ext), ext));
    assert.ok(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@tensorflow\/tfjs@4\.22\.0\//.test(I.TFJS_URL));
  });

  return r.done();
};

if (require.main === module) module.exports().then(r => process.exit(r.fail ? 1 : 0));
