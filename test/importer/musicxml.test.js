// MusicXML (.musicxml / .xml / .mxl) -> guitar Score: tab technicals (<string>/<fret>), techniques, <harmony> chords.
'use strict';
const assert = require('assert');
const H = require('./helpers');

/* ---- tiny MusicXML writer for the tests ---- */
const STEPS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'], ALT = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
function pitch(m, flat) {
  let st = STEPS[m % 12], al = ALT[m % 12], oct = Math.floor(m / 12) - 1;
  if (al && flat) { const up = (m + 1) % 12; st = STEPS[up]; al = -1; if (up === 0) oct++; }
  return `<pitch><step>${st}</step>${al ? `<alter>${al}</alter>` : ''}<octave>${oct}</octave></pitch>`;
}
/* n: {m, dur (divisions), chord, s, f, tech:[xml], notations:[xml], tie:'start'|'stop', rest, staff, extra} */
function note(n) {
  if (n.rest) return `<note><rest/><duration>${n.dur}</duration>${n.staff ? `<staff>${n.staff}</staff>` : ''}</note>`;
  const tech = (n.s ? `<string>${n.s}</string><fret>${n.f}</fret>` : '') + (n.tech || []).join('');
  const nots = (n.tie ? `<tied type="${n.tie}"/>` : '') + (n.notations || []).join('') + (tech ? `<technical>${tech}</technical>` : '');
  return `<note>${n.chord ? '<chord/>' : ''}${pitch(n.m, n.flat)}<duration>${n.dur}</duration>${n.tie ? `<tie type="${n.tie}"/>` : ''}` +
    `${n.staff ? `<staff>${n.staff}</staff>` : ''}${nots ? `<notations>${nots}</notations>` : ''}</note>`;
}
function harmony(root, kind, extra) {
  const alt = root[1] === 'b' ? -1 : root[1] === '#' ? 1 : 0;
  return `<harmony><root><root-step>${root[0]}</root-step>${alt ? `<root-alter>${alt}</root-alter>` : ''}</root><kind>${kind}</kind>${extra || ''}</harmony>`;
}
function tuningXml(midis, capo) {
  return `<staff-details><staff-lines>6</staff-lines>` + midis.map((m, i) => {
    const st = STEPS[m % 12], al = ALT[m % 12];
    return `<staff-tuning line="${i + 1}"><tuning-step>${st}</tuning-step>${al ? `<tuning-alter>${al}</tuning-alter>` : ''}<tuning-octave>${Math.floor(m / 12) - 1}</tuning-octave></staff-tuning>`;
  }).join('') + (capo ? `<capo>${capo}</capo>` : '') + `</staff-details>`;
}
function score({ title = 'Test', composer = '', parts }) {
  const list = parts.map(p => `<score-part id="${p.id}"><part-name>${p.name}</part-name>${p.program ? `<midi-instrument id="${p.id}-I1"><midi-program>${p.program}</midi-program></midi-instrument>` : ''}</score-part>`).join('');
  const body = parts.map(p => `<part id="${p.id}">` + p.measures.map((m, i) => `<measure number="${i + 1}">${m}</measure>`).join('') + `</part>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n` +
    `<score-partwise version="3.1"><work><work-title>${title}</work-title></work><identification><creator type="composer">${composer}</creator></identification>` +
    `<part-list>${list}</part-list>${body}</score-partwise>`;
}
const attrs = (div, beats, extra) => `<attributes><divisions>${div}</divisions><key><fifths>0</fifths></key><time><beats>${beats}</beats><beat-type>4</beat-type></time>${extra || ''}</attributes>`;
const tempo = bpm => `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;

module.exports = async function () {
  const PA = H.load(), I = PA.importer, r = H.runner('musicxml');
  const fmt = sc => sc.notes.map(n => n.t + ':' + n.s + '/' + n.f + (n.tech || '') + (n.bend ? 'b' + n.bend : '') + (n.release ? 'r' : '') + (n.vib ? '~' : '')).join(' ');

  // Drop D tab part with techniques and chord symbols (3/4, 2 divisions per quarter)
  const DROPD = [38, 45, 50, 55, 59, 64];
  const tabPart = {
    id: 'P1', name: 'Acoustic Guitar', program: 26, measures: [
      attrs(2, 3, `<clef><sign>TAB</sign><line>5</line></clef>${tuningXml(DROPD)}`) + tempo(100) + harmony('D', 'minor') +
      note({ m: 38, dur: 2, s: 6, f: 0 }) + note({ m: 53, dur: 2, s: 4, f: 3 }) + note({ m: 57, dur: 2, chord: true, s: 3, f: 2 }) +
      note({ m: 62, dur: 1, s: 2, f: 3, tech: ['<hammer-on type="start">H</hammer-on>'] }) + note({ m: 64, dur: 1, s: 2, f: 5, tech: ['<hammer-on type="stop"/>'] }),
      harmony('Bb', 'major-seventh') + note({ m: 46, flat: true, dur: 2, s: 5, f: 1, notations: ['<slide type="start"/>'] }) +
      note({ m: 48, dur: 2, s: 5, f: 3, notations: ['<slide type="stop"/>'] }) +
      harmony('A', 'dominant') + note({ m: 69, dur: 2, s: 1, f: 5, tie: 'start' }),
      note({ m: 69, dur: 2, s: 1, f: 5, tie: 'stop' }) + note({ m: 71, dur: 2, s: 1, f: 7, tech: ['<bend><bend-alter>1</bend-alter></bend>'], notations: ['<ornaments><wavy-line type="start"/></ornaments>'] }) +
      note({ m: 71, dur: 1, s: 1, f: 7, tech: ['<bend><bend-alter>-1</bend-alter><release/></bend>'] }) + note({ m: 67, dur: 1, s: 1, f: 3, tech: ['<pull-off type="stop"/>'] })
    ]
  };

  r.test('tab part: string/fret from <technical>, staff tuning, techniques, ties, harmony lane', () => {
    const sc = I.fromMusicXML(score({ title: 'Harbor Waltz', composer: 'Keystone original', parts: [tabPart] }), 'x.musicxml');
    H.checkScore(assert, sc);
    assert.strictEqual(sc.title, 'Harbor Waltz');
    assert.strictEqual(sc.composer, 'Keystone original');
    assert.strictEqual(sc.bpm, 100);
    assert.deepStrictEqual(sc.timeSig, [3, 4]);
    assert.deepStrictEqual(sc.tuning, DROPD);
    assert.strictEqual(sc.tuningName, 'dropD');
    assert.strictEqual(sc.totalBeats, 9);
    assert.strictEqual(sc.approximateRhythm, false);
    assert.strictEqual(fmt(sc), '0:6/0 1:4/3 1:3/2 2:2/3 2.5:2/5h 3:5/1 4:5/3s 5:1/5 7:1/7b1~ 8:1/7r 8.5:1/3p');
    assert.strictEqual(H.noteAt(sc, 5, 1).d, 2, 'tie across the bar line joined');
    assert.strictEqual(H.noteAt(sc, 0, 6).midi, 38);
    assert.deepStrictEqual(sc.chords.map(c => [c.t, c.d, c.symbol]), [[0, 3, 'Dm'], [3, 2, 'Bbmaj7'], [5, 4, 'A7']]);
    assert.deepStrictEqual(sc.warnings, []);
  });

  r.test('notation staff + tab staff of the same notes: one note each, tab numbers win', () => {
    const notation = [60, 64, 67].map(m => note({ m, dur: 1, staff: 1 })).join('');
    const tabbed = `<backup><duration>3</duration></backup>` + [[60, 2, 1], [64, 1, 0], [67, 1, 3]].map(([m, s, f]) => note({ m, dur: 1, s, f, staff: 2 })).join('');
    const xml = score({ parts: [{ id: 'P1', name: 'Guitar', measures: [attrs(1, 3, '<staves>2</staves>') + notation + tabbed] }] });
    const sc = I.fromMusicXML(xml);
    H.checkScore(assert, sc);
    assert.strictEqual(fmt(sc), '0:2/1 1:1/0 2:1/3');
  });

  r.test('pitch-only guitar part: frets assigned in open position, drop D chosen for a low D, <harmony> read', () => {
    const m1 = attrs(1, 4, '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>') + harmony('D', 'major') +
      note({ m: 38, dur: 1 }) + note({ m: 50, dur: 1 }) + note({ m: 57, dur: 1, chord: true }) + note({ m: 62, dur: 1, chord: true }) + note({ m: 66, dur: 1, chord: true }) +
      note({ m: 57, dur: 2 });
    const m2 = harmony('G', 'major', '<bass><bass-step>B</bass-step></bass>') + note({ m: 47, dur: 1 }) + note({ m: 55, dur: 1 }) + note({ m: 59, dur: 1 }) + note({ m: 62, dur: 1 });
    const sc = I.fromMusicXML(score({ parts: [{ id: 'P1', name: 'Classical Guitar', measures: [m1, m2] }] }));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.tuningName, 'dropD');
    assert.ok(sc.warnings.some(w => /Drop D/.test(w)));
    assert.strictEqual(fmt(sc), '0:6/0 1:4/0 1:3/2 1:2/3 1:1/2 2:3/2 4:5/2 5:3/0 6:2/0 7:2/3');
    assert.deepStrictEqual(sc.chords.map(c => c.symbol), ['D', 'G/B']);
  });

  r.test('frets written from the nut in a capo part are made capo-relative', () => {
    const m = attrs(1, 4, tuningXml([40, 45, 50, 55, 59, 64], 2)) + [[66, 1, 2], [69, 1, 5], [71, 1, 7]].map(([p, s, f]) => note({ m: p, dur: 1, s, f })).join('') + note({ rest: true, dur: 1 });
    const sc = I.fromMusicXML(score({ parts: [{ id: 'P1', name: 'Guitar', measures: [m] }] }));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.capo, 2);
    assert.strictEqual(fmt(sc), '0:1/0 1:1/3 2:1/5');
    assert.deepStrictEqual(sc.notes.map(n => n.midi), [66, 69, 71]);
  });

  r.test('no guitar part: pitched parts merged, percussion skipped, piano chords thinned and playable', () => {
    const piano = attrs(1, 4) + [48, 52, 55, 60, 64, 67, 72].map((m, i) => note({ m, dur: 4, chord: i > 0 })).join('');
    const violin = attrs(1, 4) + note({ m: 76, dur: 2 }) + note({ m: 74, dur: 2 });
    const drums = attrs(1, 4) + `<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>4</duration></note>`;
    const sc = I.fromMusicXML(score({ parts: [{ id: 'P1', name: 'Piano', measures: [piano] }, { id: 'P2', name: 'Violin', measures: [violin] }, { id: 'P3', name: 'Drum Set', measures: [drums] }] }));
    H.checkScore(assert, sc);
    assert.ok(sc.warnings.some(w => /2 parts were merged/.test(w)), sc.warnings.join(' | '));
    const first = sc.notes.filter(n => n.t === 0);
    assert.ok(first.length <= 6);
    const fr = first.filter(n => n.f > 0).map(n => n.f);
    assert.ok(Math.max(...fr) - Math.min(...fr) <= 4);
    assert.strictEqual(Math.min(...first.map(n => n.midi)) % 12, 0, 'bass C kept');
  });

  r.test('.mxl (zip with META-INF/container.xml) through fromFile, plus damaged input errors', async () => {
    const xml = score({ title: 'Zipped', parts: [tabPart] });
    const zip = H.makeZip([{ name: 'mimetype', data: 'application/vnd.recordare.musicxml' },
      { name: 'META-INF/container.xml', data: '<container><rootfiles><rootfile full-path="score/main.musicxml"/></rootfiles></container>' },
      { name: 'score/main.musicxml', data: xml }]);
    const sc = await I.fromFile(new H.FakeFile(zip, 'zipped.mxl'));
    H.checkScore(assert, sc);
    assert.strictEqual(sc.title, 'Zipped');
    assert.strictEqual(sc.notes.length, 11);
    const sc2 = await I.fromFile(new H.FakeFile(xml, 'plain.musicxml'));
    assert.strictEqual(fmt(sc2), fmt(sc));
    assert.throws(() => I.fromMusicXML('<score-partwise><part-list>'), /damaged/);
    assert.throws(() => I.fromMusicXML('<?xml version="1.0"?><html></html>'), /isn't a MusicXML/);
  });

  return r.done();
};

if (require.main === module) module.exports().then(r => process.exit(r.fail ? 1 : 0));
