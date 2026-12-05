// Plain-text ASCII tab -> guitar Score (PA.importer.fromTabText). All tabs here are original examples.
'use strict';
const assert = require('assert');
const H = require('./helpers');

module.exports = async function () {
  const PA = H.load(), I = PA.importer, r = H.runner('tab');
  const fmt = sc => sc.notes.map(n => n.t + ':' + n.s + '/' + n.f).join(' ');

  r.test('evenly spaced arpeggio, bar lines, chord names above, metadata', () => {
    const sc = I.fromTabText([
      'Morning Riff',
      'Tuning: standard   Capo 2',
      '',
      '   Am            C',
      'e|--------0-----|--------0-----|',
      'B|------1---1---|------1---1---|',
      'G|----2-------2-|----0-------0-|',
      'D|--2-----------|--2-----------|',
      'A|0-------------|3-------------|',
      'E|--------------|--------------|'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.title, 'Morning Riff');
    assert.strictEqual(sc.capo, 2);
    assert.strictEqual(sc.bpm, 80);
    assert.strictEqual(sc.approximateRhythm, true);
    assert.strictEqual(sc.source, 'tab');
    assert.deepStrictEqual(sc.timeSig, [4, 4]);
    assert.strictEqual(sc.totalBeats, 8);
    assert.strictEqual(fmt(sc), '0:5/0 0.5:4/2 1:3/2 1.5:2/1 2:1/0 2.5:2/1 3:3/2 4:5/3 4.5:4/2 5:3/0 5.5:2/1 6:1/0 6.5:2/1 7:3/0');
    // capo: sounding pitch = open string + capo + fret
    assert.strictEqual(H.noteAt(sc, 0, 5).midi, 45 + 2);
    assert.deepStrictEqual(sc.chords.map(c => [c.t, c.d, c.symbol]), [[0, 4, 'Am'], [4, 4, 'C']]);
    assert.ok(/guessed from the spacing/.test(sc.warnings[0]));
    // a note lasts until the next onset (or the bar line)
    assert.strictEqual(H.noteAt(sc, 0, 5).d, 0.5);
    assert.strictEqual(H.noteAt(sc, 7, 3).d, 1);
  });

  r.test('two systems, two-digit frets, hammer / pull / slides / bend + release / vibrato / dead notes', () => {
    const sc = I.fromTabText([
      'e|-----------------|-----------------|',
      'B|-----------------|-----------------|',
      'G|-----5h7p5-------|-----------------|',
      'D|-7-----------7/9-|-12--10--12-\\10--|',
      'A|-----------------|-----------------|',
      'E|-----------------|-----------------|',
      '',
      'e|-10b12r10--8~~---|-x-x-0-----------|',
      'B|-------------10--|-x-x-1-----------|',
      'G|-----------------|-x-x-0-----------|',
      'D|-----------------|-x-x-2-----------|',
      'A|-----------------|-x-x-3-----------|',
      'E|-----------------|-----------------|'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.totalBeats, 16);
    const at = (t, s) => { const n = H.noteAt(sc, t, s); assert.ok(n, 'no note at ' + t + ' on string ' + s + ': ' + fmt(sc)); return n; };
    // bar 1: D7, G5 h7 p5, D7 / 9 (two columns = an eighth note)
    assert.strictEqual(at(0, 4).f, 7);
    assert.deepStrictEqual(sc.notes.filter(n => n.t < 4).map(n => n.t), [0, 1, 1.5, 2, 3, 3.5]);
    const g = sc.notes.filter(n => n.s === 3 && n.t < 4);
    assert.deepStrictEqual(g.map(n => [n.f, n.tech]), [[5, null], [7, 'h'], [5, 'p']]);
    assert.deepStrictEqual(sc.notes.filter(n => n.s === 4 && n.t < 4).map(n => [n.f, n.tech]), [[7, null], [7, null], [9, 's']]);
    // bar 2: two-digit frets in even quarters, a slide down 12 \ 10
    const d2 = sc.notes.filter(n => n.s === 4 && n.t >= 4 && n.t < 8);
    assert.deepStrictEqual(d2.map(n => n.f), [12, 10, 12, 10]);
    assert.deepStrictEqual(d2.map(n => n.t), [4, 5, 6, 7]);
    assert.strictEqual(d2[3].tech, 's');
    assert.strictEqual(d2[0].midi, 50 + 12);
    // bar 3: 10 bent up to 12 (a whole step), released, then 8 with vibrato; B string 10
    const e3 = sc.notes.filter(n => n.s === 1 && n.t >= 8 && n.t < 12);
    assert.strictEqual(e3[0].f, 10); assert.strictEqual(e3[0].bend, 2);
    assert.strictEqual(e3[1].f, 10); assert.strictEqual(e3[1].release, true);
    assert.strictEqual(e3[2].f, 8); assert.strictEqual(e3[2].vib, true);
    assert.ok(sc.notes.some(n => n.s === 2 && n.f === 10 && n.t > e3[2].t));
    // bar 4: two dead-note strums, then an open C chord (x32010)
    const dead = sc.notes.filter(n => n.dead);
    assert.strictEqual(dead.length, 10);
    assert.ok(dead.every(n => n.f === 'x' && n.midi === null));
    const c = sc.notes.filter(n => !n.dead && n.t >= 12);
    assert.strictEqual(c.map(n => n.s + ':' + n.f).join(' '), '5:3 4:2 3:0 2:1 1:0');
    assert.ok(c.every(n => n.t === c[0].t));
    assert.ok(dead[0].t < dead[5].t && dead[5].t < c[0].t);
  });

  r.test('non-standard tuning from the string letters (DADGAD), written low string first', () => {
    const sc = I.fromTabText([
      'DADGAD figure',
      'D|-0-------------|',
      'A|---------------|',
      'D|-------------0-|',
      'G|---0-------0---|',
      'A|-----0---0-----|',
      'd|-------0-------|'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.deepStrictEqual(sc.tuning, [38, 45, 50, 55, 57, 62]);
    assert.strictEqual(sc.tuningName, 'dadgad');
    assert.strictEqual(fmt(sc), '0:6/0 0.5:3/0 1:2/0 1.5:1/0 2:2/0 2.5:3/0 3:4/0');
    assert.deepStrictEqual(sc.notes.map(n => n.midi), [38, 55, 57, 62, 57, 55, 50]);
  });

  r.test('drop D from a "Tuning:" line, repeat count, no string labels', () => {
    const sc = I.fromTabText([
      'Tuning: Drop D',
      '|-----------------|',
      '|-----------------|',
      '|-----------------|',
      '|-----------0-----|',
      '|-------0-----0---|',
      '|-0-0-0-----------| x2'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.tuning[0], 38);
    assert.strictEqual(sc.totalBeats, 8);
    assert.strictEqual(sc.notes.length, 12);
    assert.strictEqual(H.noteAt(sc, 0, 6).midi, 38);
    assert.ok(H.noteAt(sc, 4, 6), 'repeat starts at bar 2');
  });

  r.test('tab without bar lines: one typical gap = an eighth note', () => {
    const sc = I.fromTabText([
      'e-----0---2---3---',
      'B---1-------------',
      'G-----------------',
      'D-----------------',
      'A-----------------',
      'E-----------------'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.strictEqual(fmt(sc), '0:2/1 0.25:1/0 0.75:1/2 1.25:1/3');
    assert.ok(!/inside each bar/.test(sc.warnings[0]));
  });

  r.test('4-string bass tab goes on the four low strings, with a warning', () => {
    const sc = I.fromTabText(['G|-----------|', 'D|-----2-----|', 'A|---0---0---|', 'E|-3---------|'].join('\n'));
    H.checkScore(assert, sc);
    assert.deepStrictEqual(sc.notes.map(n => n.s + ':' + n.f), ['6:3', '5:0', '4:2', '5:0']);
    assert.ok(sc.warnings.some(w => /bass tab/.test(w)));
  });

  r.test('section names and 3/4 time', () => {
    const sc = I.fromTabText([
      'Time: 3/4',
      '[Intro]',
      'e|-------0---|-----------|',
      'B|-----1---1-|-----0---0-|',
      'G|-----------|-----------|',
      'D|-----------|-----------|',
      'A|-3---------|-----------|',
      'E|-----------|-3---------|'
    ].join('\n'));
    H.checkScore(assert, sc);
    assert.deepStrictEqual(sc.timeSig, [3, 4]);
    assert.strictEqual(sc.totalBeats, 6);
    assert.deepStrictEqual(sc.sections, [{ name: 'Intro', at: 0 }]);
    assert.strictEqual(fmt(sc), '0:5/3 1:2/1 1.5:1/0 2:2/1 3:6/3 4:2/0 5:2/0');
    assert.strictEqual(H.noteAt(sc, 2, 2).d, 1);
  });

  r.test('the result survives a GTab round trip (toSong -> PA.guitar.songToScore)', () => {
    const sc = I.fromTabText(['e|-----0-----|', 'B|---1---1---|', 'G|-----------|', 'D|-----------|', 'A|-3---------|', 'E|-----------|'].join('\n'));
    const song = I.toSong(sc);
    const back = PA.guitar.songToScore(song);
    assert.deepStrictEqual(back.notes.map(n => [n.t, n.s, n.f]), sc.notes.map(n => [n.t, n.s, n.f]));
    assert.strictEqual(back.totalBeats, sc.totalBeats);
  });

  r.test('text without tab is an error', () => {
    assert.throws(() => I.fromTabText('Just some words\nand more words'), /No guitar tab/);
  });

  return r.done();
};

if (require.main === module) module.exports().then(r => process.exit(r.fail ? 1 : 0));
