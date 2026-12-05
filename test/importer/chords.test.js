// Chord sheets (chords over lyrics, ChordPro inline chords, bar notation) -> chord-lane Score. Original texts only.
'use strict';
const assert = require('assert');
const H = require('./helpers');

module.exports = async function () {
  const PA = H.load(), I = PA.importer, r = H.runner('chords');
  const lane = sc => sc.chords.map(c => (c.symbol || 'N.C.') + '/' + c.d).join(' ');

  r.test('chords over lyrics: one bar per chord, lyrics kept, sections, capo, strum pattern', () => {
    const sc = I.fromChordSheet([
      'Title: Lantern Road',
      'Artist: Keystone original',
      'Capo: 1',
      '',
      '[Verse]',
      'G              C           G',
      'Walking down the lantern road',
      '     D                G',
      'till the river meets the sea',
      '',
      '[Chorus]',
      'Em          C',
      'Sing it low,',
      'D                 G',
      'sing it slow and free'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.title, 'Lantern Road');
    assert.strictEqual(sc.composer, 'Keystone original');
    assert.strictEqual(sc.capo, 1);
    assert.strictEqual(sc.bpm, 80);
    assert.strictEqual(sc.kind, 'chords');
    assert.strictEqual(sc.source, 'chordsheet');
    assert.strictEqual(sc.approximateRhythm, true);
    assert.strictEqual(sc.notes.length, 0);
    assert.strictEqual(lane(sc), 'G/4 C/4 G/4 D/4 G/4 Em/4 C/4 D/4 G/4');
    assert.strictEqual(sc.totalBeats, 36);
    assert.deepStrictEqual(sc.lyrics, [
      { t: 0, text: 'Walking down the lantern road' }, { t: 12, text: 'till the river meets the sea' },
      { t: 20, text: 'Sing it low,' }, { t: 28, text: 'sing it slow and free' }]);
    assert.deepStrictEqual(sc.sections, [{ name: 'Verse', at: 0 }, { name: 'Chorus', at: 20 }]);
    assert.strictEqual(sc.strum, 'D-DU-UDU');
    // strums: D-DU-UDU = 6 strokes per bar, each tagged with the chord of its bar
    assert.strictEqual(sc.strums.length, 9 * 6);
    assert.deepStrictEqual(sc.strums.slice(0, 6).map(s => s.t + s.dir), ['0D', '1D', '1.5U', '2.5U', '3D', '3.5U']);
    assert.strictEqual(sc.strums[6].symbol, 'C');
    assert.ok(/one bar/.test(sc.warnings[0]));
  });

  r.test('ChordPro: inline [G] chords, directives, {soc}/{c:}, comments', () => {
    const sc = I.fromChordSheet([
      '{title: Morning Bell}',
      '{subtitle: Keystone original}',
      '{key: D}',
      '{tempo: 96}',
      '# a comment line',
      '{start_of_verse}',
      '[D]Ring the morning [G]bell',
      '[A]all is [D]well',
      '{end_of_verse}',
      '{soc}',
      '[G]Ring it [D]loud, [A7]ring it [D]clear',
      '{eoc}'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.title, 'Morning Bell');
    assert.strictEqual(sc.key, 'D');
    assert.strictEqual(sc.bpm, 96);
    assert.strictEqual(lane(sc), 'D/4 G/4 A/4 D/4 G/4 D/4 A7/4 D/4');
    assert.deepStrictEqual(sc.lyrics.map(l => l.t + ':' + l.text), ['0:Ring the morning bell', '8:all is well', '16:Ring it loud, ring it clear']);
    assert.deepStrictEqual(sc.sections.map(s => s.name + '@' + s.at), ['Verse@0', 'Chorus@16']);
  });

  r.test('bar notation with beat slashes / dots, repeats and %', () => {
    const sc = I.fromChordSheet([
      'Intro: | G / / / | C / D / |',
      '| Em . . . | % | x2'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(lane(sc), 'G/4 C/2 D/2 Em/4 Em/4 Em/4 Em/4');   // repeated bars stay separate
    assert.deepStrictEqual(sc.sections, [{ name: 'Intro', at: 0 }]);
  });

  r.test('3/4 time, two chords squeezed over one lyric bar, unusual chord spellings', () => {
    const sc = I.fromChordSheet([
      '{time: 3/4}',
      'Cmaj7    Am7  Dsus  D',
      'Over the hill',
      'F#m7b5        B7(b9)   Emin',
      'and far away'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.deepStrictEqual(sc.timeSig, [3, 4]);
    assert.strictEqual(sc.strum, 'D-DUDU');
    const syms = sc.chords.map(c => c.symbol);
    assert.deepStrictEqual(syms, ['Cmaj7', 'Am7', 'Dsus4', 'D', 'F#m7b5', 'B7b9', 'Em']);
    syms.forEach(s => assert.ok(PA.theory.parseChord(s), s));
  });

  r.test('simplified chords are reported; lyric-only lines hold the last chord', () => {
    const sc = I.fromChordSheet([
      'A        Cmaj7#11',
      'one line of words',
      'another line without chords',
      'E',
      'end'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(lane(sc), 'A/4 Cmaj7/4 Cmaj7/4 E/4');
    assert.ok(sc.warnings.some(w => /simplified/.test(w) && /Cmaj7#11/.test(w)));
    assert.deepStrictEqual(sc.lyrics.map(l => l.t), [0, 8, 12]);
  });

  r.test('lyric words that look like chords stay lyrics ("A", "Am" inside a sentence)', () => {
    const sc = I.fromChordSheet(['G           D', 'A day in the life of Am', 'C  G', 'I am here'].join('\n'));
    assert.strictEqual(lane(sc), 'G/4 D/4 C/2 G/2');
    assert.strictEqual(sc.lyrics[0].text, 'A day in the life of Am');
  });

  r.test('detection between tab, chord sheet and GTab', () => {
    assert.strictEqual(I.detectText('[G]Hello [C]there'), 'chords');
    assert.strictEqual(I.detectText('G   C\nla la la'), 'chords');
    assert.strictEqual(I.detectText('e|--0--|\nB|--1--|\nG|--0--|\nD|--2--|\nA|--3--|\nE|-----|'), 'tab');
    assert.strictEqual(I.detectText('1:0/1 1:1@1/1 | 2:0/2 r/2'), 'gtab');
    assert.strictEqual(I.detectText('Just a letter about the weather.'), null);
    // a song sheet with one riff: still a chord sheet (the riff is skipped with a warning)
    const sheet = ['Riff:', 'e|--0--|', 'B|--1--|', 'G|--0--|', 'D|--2--|', 'A|--3--|', 'E|-----|', '',
      'G     C', 'la la la', 'D     G', 'la la la', 'Em  C', 'la la'].join('\n');
    assert.strictEqual(I.detectText(sheet), 'chords');
    const sc = I.fromText(sheet);
    assert.strictEqual(lane(sc), 'G/4 C/4 D/4 G/4 Em/2 C/2');
    assert.ok(sc.warnings.some(w => /Tab sections/.test(w)));
  });

  r.test('toSong keeps lyrics, chord lane and strum', () => {
    const sc = I.fromChordSheet('[G]One [C]two [D]three');
    const song = I.toSong(sc);
    assert.strictEqual(song.chords, 'G/4 C/4 D/4');
    assert.strictEqual(song.strum, 'D-DU-UDU');
    assert.strictEqual(song.lyrics.length, 1);
    const back = PA.guitar.songToScore(song);
    assert.strictEqual(back.strums.length, 18);
  });

  r.test('no chords is an error', () => {
    assert.throws(() => I.fromChordSheet('just words\nmore words'), /No chords/);
  });

  return r.done();
};

if (require.main === module) module.exports().then(r => process.exit(r.fail ? 1 : 0));
