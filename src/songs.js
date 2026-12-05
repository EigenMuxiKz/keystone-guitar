/* Keystone Guitar — built-in song library.
 *
 * Every piece here is either in the public domain (traditional tunes, hymns and pieces whose composers died long
 * ago and that were published before 1929) or an original piece written for this app ("Keystone original").
 * All guitar arrangements are original and written for this app; none is copied from a recording or a published
 * arrangement. No copyrighted lyrics are included.
 *
 * Notation: GTab (see SPEC.md). Strings: 1 = high e ... 6 = low E. Pitches are sounding pitches.
 * When a song has both `tab` and `chords`, both have the same total length, in whole bars. Pickups (anacruses)
 * are written as rests at the start of a full first bar.
 */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var PA = root.PA = root.PA || {};

  /* ---- small helpers so repeated patterns stay readable ---- */
  function bars() { return Array.prototype.slice.call(arguments).join(' | '); }
  function rep(s, n) { var a = []; for (var i = 0; i < n; i++) a.push(s); return a.join(' | '); }

  // Spanish Romance: one beat = melody (+ optional bass) then two inner notes, as eighth-note triplets
  function rom(mel, i1, i2, bass) {
    return (bass ? bass + '+' : '') + mel + '/1:3 ' + i1 + '/1:3 ' + i2 + '/1:3';
  }
  function romBar(bass, i1, i2, m1, m2, m3) {
    return rom(m1, i1, i2, bass) + ' ' + rom(m2, i1, i2) + ' ' + rom(m3, i1, i2);
  }
  // shuffle beat: long-short eighth-note triplet pair on the same notes
  function sh(x) { return x + '/2:3 ' + x + '/1:3'; }
  // p-i-m-a-m-i arpeggio in 3/4 (six eighth notes)
  function arp(p, i, m, a) { return [p, i, m, a, m, i].map(function (n) { return n + '/0.5'; }).join(' '); }

  /* ---- shared fragments ---- */
  // Twinkle (G major, open position)
  var TW_A = '3:0/1 3:0/1 2:3@3/1 2:3/1 | 1:0/1 1:0/1 2:3@3/2 | 2:1@1/1 2:1/1 2:0/1 2:0/1 | 3:2@2/1 3:2/1 3:0/2';
  var TW_B = '2:3@3/1 2:3/1 2:1@1/1 2:1/1 | 2:0/1 2:0/1 3:2@2/2';
  var TW_AC = 'G/4 | C/2 G/2 | C/2 G/2 | D/2 G/2', TW_BC = 'G/2 C/2 | G/2 D/2';

  // Ode to Joy (C major)
  var ODE_1 = '1:0/1 1:0/1 1:1@1/1 1:3@3/1 | 1:3/1 1:1/1 1:0/1 2:3@3/1 | 2:1@1/1 2:1/1 2:3/1 1:0/1';

  // Jingle Bells chorus (C major)
  var JB_1 = '1:0/1 1:0/1 1:0/2 | 1:0/1 1:0/1 1:0/2 | 1:0/1 1:3@3/1 2:1@1/1.5 2:3@3/0.5 | 1:0/4';
  var JB_2 = '1:1@1/1 1:1/1 1:1/1.5 1:1/0.5 | 1:1/1 1:0/1 1:0/1 1:0/0.5 1:0/0.5';

  // When the Saints (C major)
  var SAINTS_PU = 'r/1 2:1@1/1 1:0/1 1:1@1/1';

  // Oh! Susanna (G major)
  var SUS_A = '2:0/0.5 2:3@3/0.5 2:3/0.5 1:0/0.5 2:3/0.5 2:0/0.5';
  var SUS_END = '2:0/0.5 2:0/0.5 3:2@2/0.5 3:2/0.5 3:0/1.5 r/0.5';

  // Danny Boy (Londonderry Air), G major
  var DB_1 = '6:3@3+2:0/1.5 3:2@2/0.5 6:3+2:0/0.5 1:0/0.5 2:3@4/0.5 2:0/0.5';
  var DB_CAD = '6:3@3+2:0/1.5 2:1@1/0.5 6:0+2:0/0.5 3:2@2/0.5';

  // Wildwood Flower (C major, melody on the bass strings with brushes)
  var WW_1 = '3:0/1 D2:1@1+1:0/1 3:2@2/1 2:1@1/1';
  var WW_2 = '4:2@2/1 D3:0+2:1@1+1:0/1 4:3@3/1 4:2@2/1';
  var WW_3 = '4:0/1 D3:0+2:0+1:1@1/1 4:2@2/1 4:0/1';

  // Lágrima (Tárrega), A section
  var LAG_1 = '6:0+1:4@1/0.5 2:0/0.5 1:5@2/0.5 2:0/0.5 1:7@4/0.5 2:0/0.5';
  var LAG_2 = '4:1@1+1:2@4/0.5 2:0/0.5 3:2@3/0.5 2:0/0.5 5:2@2/0.5 2:0/0.5';
  var LAG_A = bars(LAG_1, LAG_2, LAG_1, LAG_2,
    '4:11@3+1:12@4/0.5 3:9@1/0.5 4:9@1+1:11@3/0.5 3:9@1/0.5 5:12@4+1:9@1/0.5 3:11@3/0.5',
    '2:0+1:7@4/0.5 1:4@1/0.5 3:6@3/0.5 2:5@2/0.5 2:7@4/0.5 1:5@2/0.5',
    '3:4@3+1:4@4/0.5 1:0/0.5 3:3@2+2:2@1/0.5 1:2@1/0.5 5:2@1/0.5 3:2@1+2:4@4/0.5',
    '6:0+3:1@1+1:0/2 r/1');
  var LAG_C = 'E/3 | B7/3 | E/3 | B7/3 | A/3 | C#m7/2 F#m7/1 | E/1 F#7/1 B7/1 | E/3';

  // Bourrée in E minor (Bach, BWV 996), first section
  var BOU_PU = '1:0+6:3@3/0.5 1:2@2+6:2@1/0.5';
  var BOU_1 = '1:3@4+6:0/1 1:2@2+5:0/0.5 1:0/0.5 2:4@4+5:2@1/1 1:0+5:0/0.5 1:2@2/0.5';
  var BOU_2 = '2:0+6:3@3/1 2:2@2+6:2@1/0.5 2:4@4/0.5 1:0+6:0/1 2:3@4+6:2@2/0.5 2:1@1/0.5';
  var BOU_3 = '2:0+6:3@3/1 3:2@2+5:0/0.5 3:0/0.5 4:4@4+5:2@1/1 3:0+5:0/0.5 3:2@2/0.5';
  var BOU_4 = '2:0+6:3@3/0.5 3:2@2/0.5 3:0+5:2@1/0.5 4:4@4/0.5 4:2@2+6:0/0.5 6:2@1/0.5 ' + BOU_PU;
  var BOU_7 = '2:0+6:3@3/1 3:2@2+5:3@3/0.5 3:0/0.5 4:4@1+5:5@2/1 5:5@2/0.5 3:0/0.5';
  var BOU_G = '6:3@2+5:2@1+4:0+3:0/3';
  var BOU_BODY = bars(BOU_1, BOU_2, BOU_3, BOU_4, BOU_1, BOU_2, BOU_7);

  // Minuet in G (Petzold), first half
  var MIN_3 = '5:3@3+1:0/1 2:1@1/0.5 2:3@4/0.5 1:0/0.5 1:2@2/0.5';
  var MIN_4 = '5:2@2+1:3@4/1 3:0/1 3:0/1';
  var MIN_5 = '5:0+2:1@1/1 2:3@3/0.5 2:1@1/0.5 2:0/0.5 3:2@2/0.5';
  var MIN_6 = '6:3@3+2:0/1 2:1@1/0.5 2:0/0.5 3:2@2/0.5 3:0/0.5';

  // Carcassi, Op. 60 No. 1 (bars 1-10)
  function eighths(s) { return s.split(' ').map(function (n) { return n + '/0.5'; }).join(' '); }

  // Travis picking original
  var TR = [
    '5:3@3+1:0/0.5 2:1@1/0.5 4:2@2/0.5 1:1@1/0.5 5:3+1:0/0.5 2:1/0.5 4:2+1:3@4/0.5 2:1/0.5',
    '5:0+1:0/0.5 2:1@1/0.5 4:2@2/0.5 3:0/0.25 3:2h@3/0.25 5:0+2:1/0.5 1:0/0.5 4:2+2:1/0.5 3:2/0.5',
    '6:1@1+1:1@1/0.5 2:1/0.5 4:3@3/0.5 3:2@2/0.5 6:1+2:1/0.5 1:1/0.5 4:3+1:3@4/0.5 2:1/0.5',
    '6:3@3+1:1@1/0.5 2:0/0.5 4:0/0.5 1:0/0.5 6:3+2:3@4/0.5 2:0/0.5 4:0+1:1@1/0.5 2:0/0.5',
    '5:3@3+1:0/0.5 2:1@1/0.5 4:2@2/0.5 1:0/0.25 1:1h@1/0.25 5:3+1:3@4/0.5 2:1/0.5 4:2+1:1@1/0.5 1:0/0.5',
    '6:0+1:0/0.5 3:1@1/0.5 5:2@2/0.5 2:0/0.5 6:0+2:3@4/0.5 3:1/0.5 5:2+1:0/0.5 2:0/0.5',
    '5:0+1:0/0.5 2:1@1/0.5 4:2@2/0.5 3:2@3/0.5 4:0+1:2@2/0.5 2:1@1/0.5 5:0+1:2/0.5 3:2@3/0.5'
  ];
  var TR_TURN = '6:3@3+1:1@1/0.5 2:0/0.5 4:0/0.5 3:0/0.5 6:3+2:3@4/0.5 2:0/0.5 4:0+1:1@1/0.5 2:0/0.5';
  var TR_END = '6:3@3+1:1@1/0.5 2:0/0.5 4:0/0.5 3:0/0.5 5:3@3+4:2@2+3:0+2:1@1+1:0/2';
  var TR_C = 'C/4 | Am/4 | F/4 | G7/4 | C/4 | E7/4 | Am/2 D7/2';

  // Minor blues shuffle riffs
  var MB_AM = bars(sh('5:0+4:2@1') + ' ' + sh('5:0+4:2@1') + ' ' + sh('5:0+4:3@2') + ' ' + sh('5:0+4:2@1'));
  var MB_DM = sh('4:0+3:2@1') + ' ' + sh('4:0+3:2@1') + ' ' + sh('4:0+3:3@2') + ' ' + sh('4:0+3:2@1');
  var MB_F7 = sh('6:1@1+5:3@3') + ' ' + sh('6:1@1+5:3@3') + ' ' + sh('6:1@1+5:5@4') + ' ' + sh('6:1@1+5:3@3');
  var MB_E7 = sh('6:0+5:2@1') + ' ' + sh('6:0+5:2@1') + ' ' + sh('6:0+5:4@3') + ' ' + sh('6:0+5:2@1');

  // Rock riff original
  var RK_A = '6:0/0.5 6:0/0.5 6:3@2/0.5 6:0/0.5 6:5@4/0.5 6:3@2/0.5 6:0/0.5 5:2@1/0.5';
  var RK_B = '6:0/0.5 6:0/0.5 6:3@2/0.5 6:0/0.5 D6:5@1+5:7@3/1 D6:3@1+5:5@3/1';
  var RK_D = 'D6:7@1+5:9@3/1 D6:5@1+5:7@3/1 D6:3@1+5:5@3/1 D6:0+5:2@1/1';

  PA.songs = [
    // =====================================================================
    // LEVEL 1 — single notes on the top strings, open position
    // =====================================================================
    {
      id: 'mary-lamb', title: 'Mary Had a Little Lamb', composer: 'Traditional',
      level: 1, style: 'children', kind: 'melody', bpm: 100, timeSig: [4, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars('1:0/1 2:3@3/1 2:1@1/1 2:3@3/1', '1:0/1 1:0/1 1:0/2', '2:3@3/1 2:3/1 2:3/2', '1:0/1 1:3@3/1 1:3/2',
        '1:0/1 2:3@3/1 2:1@1/1 2:3@3/1', '1:0/1 1:0/1 1:0/1 1:0/1', '2:3/1 2:3/1 1:0/1 2:3/1', '2:1@1/4'),
      chords: 'C/4 | C/4 | G/4 | C/4 | C/4 | C/4 | G/4 | C/4',
      sections: [{ name: 'Tune', at: 0 }],
      about: 'An American nursery tune from the 1830s. Four notes on the top two strings: open E, and C, D and G with fingers 1 and 3.',
      skills: ['first notes', 'strings 1-2', 'quarter and half notes']
    },
    {
      id: 'twinkle', title: 'Twinkle, Twinkle, Little Star', composer: 'Traditional',
      level: 1, style: 'children', kind: 'melody', bpm: 96, timeSig: [4, 4], key: 'G major', tuning: 'standard', capo: 0,
      tab: bars(TW_A, TW_B, TW_B, TW_A),
      chords: bars(TW_AC, TW_BC, TW_BC, TW_AC),
      sections: [{ name: 'A', at: 0 }, { name: 'B', at: 16 }, { name: 'A', at: 32 }],
      about: 'The French tune "Ah! vous dirai-je, maman" (1761). In G major it uses the top three strings in open position: G, A, B, C, D and E.',
      skills: ['strings 1-3', 'open position', 'repeated notes']
    },
    {
      id: 'ode-to-joy', title: 'Ode to Joy', composer: 'Ludwig van Beethoven',
      level: 1, style: 'classical', kind: 'melody', bpm: 100, timeSig: [4, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars(ODE_1, '1:0/1.5 2:3/0.5 2:3/2', ODE_1, '2:3/1.5 2:1/0.5 2:1/2',
        '2:3@3/1 2:3/1 1:0/1 2:1@1/1', '2:3@3/1 1:0/0.5 1:1@1/0.5 1:0/1 2:1@1/1', '2:3@3/1 1:0/0.5 1:1@1/0.5 1:0/1 2:3@3/1',
        '2:1@1/1 2:3@3/1 3:0/2',
        ODE_1, '2:3/1.5 2:1/0.5 2:1/2'),
      chords: 'C/4 | G/4 | C/4 | C/2 G/2 | C/4 | G/4 | C/4 | G/2 C/2 | G/2 C/2 | G/2 C/2 | G/2 C/2 | C/2 G/2 | C/4 | G/4 | C/4 | G/2 C/2',
      sections: [{ name: 'A', at: 0 }, { name: 'A2', at: 16 }, { name: 'B', at: 32 }, { name: 'A2', at: 48 }],
      about: 'The great hymn melody from the finale of Beethoven\'s Ninth Symphony (1824). Mostly stepwise notes on strings 1 and 2, with one dip to the open G string.',
      skills: ['strings 1-3', 'dotted rhythm', 'stepwise melody']
    },

    // =====================================================================
    // LEVEL 2 — longer tunes, first two-chord strumming
    // =====================================================================
    {
      id: 'jingle-bells', title: 'Jingle Bells (chorus)', composer: 'James Lord Pierpont',
      level: 2, style: 'holiday', kind: 'melody', bpm: 112, timeSig: [4, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars(JB_1, JB_2, '1:0/1 2:3@3/1 2:3/1 1:0/1', '2:3@3/2 1:3@3/2', JB_1, JB_2, '1:3@3/1 1:3/1 1:1@1/1 2:3@3/1', '2:1@1/4'),
      chords: 'C/4 | C/4 | C/4 | C/4 | F/4 | C/4 | D7/4 | G7/4 | C/4 | C/4 | C/4 | C/4 | F/4 | C/4 | G7/4 | C/4',
      sections: [{ name: 'Chorus', at: 0 }, { name: 'Chorus (ending)', at: 32 }],
      about: 'The chorus of "One Horse Open Sleigh" (1857). Lots of repeated open E notes, then F, G, C and D around it.',
      skills: ['repeated notes', 'strings 1-2', 'dotted quarter']
    },
    {
      id: 'when-the-saints', title: 'When the Saints Go Marching In', composer: 'Traditional',
      level: 2, style: 'spiritual', kind: 'melody', bpm: 112, timeSig: [4, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars(SAINTS_PU, '1:3@3/4', SAINTS_PU, '1:3@3/4', SAINTS_PU, '1:3/2 1:0/2', '2:1@1/2 1:0/2', '2:3@3/4',
        'r/1 1:0/1 1:0/1 2:3@3/1', '2:1@1/3 2:1/1', '1:0/2 1:3@3/2', '1:3/1 1:1@1/3', 'r/2 1:0/1 1:1@1/1',
        '1:3@3/2 1:0/2', '2:1@1/2 2:3@3/2', '2:1@1/4'),
      chords: 'C/4 | C/4 | C/4 | C/4 | C/4 | C/4 | C/4 | G7/4 | C/4 | C7/4 | C/4 | C/1 F/3 | C/4 | C/4 | C/2 G7/2 | C/4',
      sections: [{ name: 'Verse', at: 0 }, { name: 'Second half', at: 32 }],
      about: 'An African-American spiritual turned marching-band favourite. Each line starts after a one-beat rest: count "1" and come in on "2".',
      skills: ['rests', 'whole notes', 'strings 1-2']
    },
    {
      id: 'drunken-sailor', title: 'Drunken Sailor', composer: 'Traditional',
      level: 2, style: 'folk', kind: 'chords', bpm: 120, timeSig: [4, 4], key: 'D minor (Dorian)', tuning: 'standard', capo: 0,
      chords: 'Dm/4 | Dm/4 | C/4 | C/4 | Dm/4 | Dm/4 | C/4 | Dm/4 | Dm/4 | Dm/4 | C/4 | C/4 | Dm/4 | Dm/4 | C/4 | Dm/4',
      strum: 'D-D-D-D-',
      sections: [{ name: 'Verse', at: 0 }, { name: 'Chorus', at: 32 }],
      about: 'A sea shanty sung by sailors hauling ropes. Only two chords, Dm and C, changing every two bars: a perfect first song for clean chord changes.',
      skills: ['Dm chord', 'C chord', 'quarter-note strumming', 'two-chord changes']
    },
    {
      id: 'oh-susanna', title: 'Oh! Susanna', composer: 'Stephen Foster',
      level: 2, style: 'folk', kind: 'melody', bpm: 92, timeSig: [4, 4], key: 'G major', tuning: 'standard', capo: 0,
      tab: bars('r/3.5 3:0/0.25 3:2@2/0.25',
        SUS_A + ' 3:0/0.75 3:2@2/0.25',
        '2:0/0.5 2:0/0.5 3:2@2/0.5 3:0/0.5 3:2/1.5 3:0/0.25 3:2/0.25',
        SUS_A + ' 3:0/0.5 3:2@2/0.5',
        SUS_END,
        '2:1@1/1 2:1/1 1:0/0.5 1:0/1 1:0/0.5',
        '2:3@3/0.5 2:3/0.5 2:0/0.5 3:0/0.5 3:2@2/1.5 3:0/0.25 3:2/0.25',
        SUS_A + ' 3:0/0.5 3:2@2/0.5',
        SUS_END),
      chords: 'N.C./3 G/1 | G/4 | G/2 D/2 | G/4 | G/1 D/1 G/2 | C/4 | G/2 D/2 | G/4 | G/1 D/1 G/2',
      sections: [{ name: 'Verse', at: 0 }, { name: 'Chorus', at: 20 }],
      about: 'Stephen Foster\'s 1848 banjo song. Eighth notes and a quick two-note pickup on the G string; the chorus jumps up to C and E.',
      skills: ['eighth notes', 'pickup notes', 'strings 1-3']
    },

    // =====================================================================
    // LEVEL 3 — 3/4 time, three-chord songs
    // =====================================================================
    {
      id: 'amazing-grace', title: 'Amazing Grace', composer: 'Traditional (tune "New Britain")',
      level: 3, style: 'spiritual', kind: 'melody', bpm: 80, timeSig: [3, 4], key: 'G major', tuning: 'standard', capo: 0,
      tab: bars('r/2 4:0/1', '3:0/2 2:0/0.5 3:0/0.5', '2:0/2 3:2@2/1', '3:0/2 4:2@2/1', '4:0/2 4:0/1',
        '3:0/2 2:0/0.5 3:0/0.5', '2:0/2 3:2@2/1', '2:3@3/3', 'r/2 2:0/1',
        '2:3@3/2 2:0/0.5 3:0/0.5', '2:0/2 3:2@2/1', '3:0/2 4:2@2/1', '4:0/2 4:0/1',
        '3:0/2 2:0/0.5 3:0/0.5', '2:0/2 3:2@2/1', '3:0/3'),
      chords: 'N.C./2 D/1 | G/3 | G7/3 | C/3 | G/3 | G/3 | G/2 D/1 | D/3 | D/3 | G/3 | G7/3 | C/3 | G/3 | G/3 | G/2 D/1 | G/3',
      sections: [{ name: 'Verse', at: 0 }],
      about: 'The hymn tune "New Britain" (1829), in 3/4 time. Starts with a one-beat pickup on the open D string and uses strings 2 to 4.',
      skills: ['3/4 time', 'pickup notes', 'strings 2-4']
    },
    {
      id: 'auld-lang-syne', title: 'Auld Lang Syne (verse)', composer: 'Traditional',
      level: 3, style: 'folk', kind: 'melody', bpm: 80, timeSig: [4, 4], key: 'G major', tuning: 'standard', capo: 0,
      tab: bars('r/3 4:0/1', '3:0/1.5 3:0/0.5 3:0/1 2:0/1', '3:2@2/1.5 3:0/0.5 3:2/1 2:0/1', '3:0/1.5 3:0/0.5 2:0/1 2:3@3/1',
        '1:0/3 1:0/1', '2:3@3/1.5 2:0/0.5 2:0/1 3:0/1', '3:2@2/1.5 3:0/0.5 3:2/1 2:0/1', '3:0/1.5 4:2@2/0.5 4:2/1 4:0/1',
        '3:0/3 r/1'),
      chords: 'N.C./3 D/1 | G/4 | D/4 | G/4 | C/4 | G/4 | D/4 | Em/2 C/1 D/1 | G/4',
      sections: [{ name: 'Verse', at: 0 }],
      about: 'The old Scottish song (words by Robert Burns, 1788). Every line opens with a dotted "long-short" rhythm; the high point is the open E string.',
      skills: ['dotted rhythm', 'pickup notes', 'strings 1-4']
    },
    {
      id: 'red-river-valley', title: 'Red River Valley', composer: 'Traditional',
      level: 3, style: 'country', kind: 'chords', bpm: 100, timeSig: [4, 4], key: 'G major', tuning: 'standard', capo: 0,
      chords: 'G/4 | G/4 | G/4 | G/4 | G/4 | G/4 | G/4 | D7/4 | D7/4 | G/4 | G/4 | C/4 | C/2 D7/2 | D7/4 | D7/4 | G/4 | G/4',
      strum: 'D-DU-UDU',
      sections: [{ name: 'Verse', at: 0 }],
      about: 'A North American cowboy song from the 1870s-80s. Three chords, G, C and D7, with long stretches on G: time to make the strum pattern smooth.',
      skills: ['G chord', 'C chord', 'D7 chord', 'down-up strumming']
    },
    {
      id: 'swing-low', title: 'Swing Low, Sweet Chariot (refrain)', composer: 'Traditional (spiritual)',
      level: 3, style: 'spiritual', kind: 'chords', bpm: 80, timeSig: [4, 4], key: 'G major', tuning: 'standard', capo: 0,
      chords: 'G/4 | G/4 | C/2 G/2 | G/4 | D/4 | G/4 | C/2 G/2 | G/3 D/1 | G/4',
      strum: 'D-D-D-DU',
      sections: [{ name: 'Refrain', at: 0 }],
      about: 'An African-American spiritual first published in the 1870s. A slow, steady strum with quick changes from C back to G in the middle of the bar.',
      skills: ['G chord', 'C chord', 'D chord', 'half-bar changes']
    },

    // =====================================================================
    // LEVEL 4 — minor keys, the capo, first riff
    // =====================================================================
    {
      id: 'will-the-circle', title: 'Will the Circle Be Unbroken? (1907 refrain)', composer: 'Charles H. Gabriel (1907)',
      level: 4, style: 'spiritual', kind: 'chords', bpm: 100, timeSig: [4, 4], key: 'G major', tuning: 'standard', capo: 0,
      chords: 'G/4 | G/4 | G/4 | C/4 | G/4 | C/4 | G/4 | D7/4 | G/4',
      strum: 'D-DU-UDU',
      sections: [{ name: 'Refrain', at: 0 }],
      about: 'The refrain of the 1907 gospel hymn by Ada Habershon and Charles Gabriel (the public-domain original, not the later 1935 rewrite). Practise the G to C change and back.',
      skills: ['G chord', 'C chord', 'D7 chord', 'strumming']
    },
    {
      id: 'house-rising-sun', title: 'House of the Rising Sun', composer: 'Traditional',
      level: 4, style: 'folk', kind: 'melody', bpm: 84, timeSig: [3, 4], key: 'A minor', tuning: 'standard', capo: 0,
      tab: bars('r/2 1:0/1', '3:2@2/2 3:2/1', '2:1@1/2 2:3@3/1', '1:0/2 2:1@1/1', '3:2@2/2 1:0/1', '1:5@4/2 1:0/1',
        '1:3@3/2 1:0/0.5 2:3@3/0.5', '1:0/3', 'r/2 1:0/1', '1:5@4/2 1:3@3/1', '1:0/2 2:3@3/1', '1:0/0.5 1:0/1.5 3:2@2/1',
        '2:1@1/2 2:3@3/1', '1:0/2 1:1@1/1', '1:0/2 2:1@1/1', '3:2@2/3'),
      chords: 'Am/3 | Am/3 | C/3 | Am/3 | Dm/3 | Am/3 | G/3 | E/3 | E/3 | Am/3 | C/3 | Am/3 | F/3 | C/3 | E/2 Am/1 | Am/3',
      sections: [{ name: 'Verse', at: 0 }, { name: 'Second half', at: 24 }],
      about: 'The traditional American folk melody, here in A minor and 3/4 with our own simple chords. The high A on the 5th fret is played with the little finger.',
      skills: ['A minor', '3/4 time', 'little finger', 'strings 1-3']
    },
    {
      id: 'scarborough-fair', title: 'Scarborough Fair', composer: 'Traditional',
      level: 4, style: 'folk', kind: 'melody', bpm: 96, timeSig: [3, 4], key: 'E Dorian', tuning: 'standard', capo: 0,
      tab: bars('4:2@2/2 4:2/1', '2:0/2 2:0/1', '4:4@4/1.5 3:0/0.5 4:4/1', '4:2@2/3', 'r/1 2:0/1 2:3@3/1', '1:0/2 2:3@3/1',
        '2:0/1 2:2@2/1 3:2@2/1', '2:0/3', 'r/2 1:0/1', '1:0/2 1:0/1', '2:3@3/2 2:0/1', '2:0/1 3:2@2/1 3:0/1', '4:4@4/3',
        '4:2@2/2 2:0/1', '3:2@2/2 3:0/1', '4:4@4/1 4:2@2/1 4:0/1', '4:2@2/3'),
      chords: 'Em/3 | Em/3 | D/3 | Em/3 | G/3 | A/3 | Em/3 | Em/3 | Em/3 | A/3 | G/3 | Em/3 | D/3 | Em/3 | A/3 | D/3 | Em/3',
      sections: [{ name: 'Verse', at: 0 }],
      about: 'An old English ballad in the Dorian mode: the C# in bar 7 gives it its haunting sound. Melody on strings 1 to 4, with the little finger on F#.',
      skills: ['Dorian mode', '3/4 time', 'strings 1-4', 'little finger']
    },
    {
      id: 'campfire-road', title: 'Campfire Road', composer: 'Keystone original',
      level: 4, style: 'folk', kind: 'chords', bpm: 96, timeSig: [4, 4], key: 'A major (G shapes, capo 2)', tuning: 'standard', capo: 2,
      chords: 'G/4 | D/4 | Em/4 | C/4 | G/4 | D/4 | C/2 D/2 | G/4 | Em/4 | C/4 | G/4 | D/4 | Em/4 | C/4 | D/4 | G/4',
      strum: 'D-DU-UDU',
      sections: [{ name: 'Verse', at: 0 }, { name: 'Chorus', at: 32 }],
      about: 'An original folk progression for practising with a capo: you play G-shape chords at the 2nd fret and the song sounds in A major.',
      skills: ['capo', 'G D Em C', 'down-up strumming']
    },
    {
      id: 'stone-and-steel', title: 'Stone and Steel (rock riff)', composer: 'Keystone original',
      level: 4, style: 'rock', kind: 'riff', bpm: 110, timeSig: [4, 4], key: 'E minor', tuning: 'standard', capo: 0,
      tab: bars(RK_A, RK_B, RK_A, RK_B, RK_A, RK_B, RK_D, 'D6:0+5:2@1+4:2@2/4'),
      chords: 'E5/4 | E5/2 A5/1 G5/1 | E5/4 | E5/2 A5/1 G5/1 | E5/4 | E5/2 A5/1 G5/1 | B5/1 A5/1 G5/1 E5/1 | E5/4',
      sections: [{ name: 'Riff', at: 0 }, { name: 'Ending', at: 24 }],
      about: 'An original rock riff on the low E string with two-note power chords. Keep the open E chugging in steady eighth notes.',
      skills: ['power chords', 'low E string', 'eighth notes', 'palm muting']
    },

    // =====================================================================
    // LEVEL 5 — fingerstyle and position playing
    // =====================================================================
    {
      id: 'greensleeves', title: 'Greensleeves', composer: 'Traditional',
      level: 5, style: 'folk', kind: 'fingerstyle', bpm: 84, timeSig: [6, 8], key: 'A minor', tuning: 'standard', capo: 0,
      tab: bars('r/2.5 3:2@2/0.5',
        '5:0+2:1@1/1 2:3@3/0.5 1:0/0.75 1:1@1/0.25 1:0/0.5',
        '6:3@3+2:3@4/1 2:0/0.5 3:0/0.75 3:2@2/0.25 2:0/0.5',
        '4:3@3+2:1@1/1 3:2@2/0.5 3:2/0.75 3:1@1/0.25 3:2@2/0.5',
        '6:0+2:0/1 3:1@1/0.5 4:2@2/1 3:2@3/0.5',
        '5:0+2:1@1/1 2:3@3/0.5 1:0/0.75 1:1@1/0.25 1:0/0.5',
        '6:3@3+2:3@4/1 2:0/0.5 3:0/0.75 3:2@2/0.25 2:0/0.5',
        '5:0+2:1@1/0.75 2:0/0.25 3:2@2/0.5 6:0+3:1@1/0.75 4:4@4/0.25 3:1@1/0.5',
        '5:0+3:2@2/3',
        '5:3@3+1:3@4/1.5 1:3/0.75 1:2@2/0.25 1:0/0.5',
        '6:3@3+2:3@4/1 2:0/0.5 3:0/0.75 3:2@2/0.25 2:0/0.5',
        '5:0+2:1@1/1 3:2@2/0.5 3:2/0.75 3:1@1/0.25 3:2@2/0.5',
        '6:0+2:0/1 3:1@1/0.5 4:2@2/1.5',
        '5:3@3+1:3@4/1.5 1:3/0.75 1:2@2/0.25 1:0/0.5',
        '6:3@3+2:3@4/1 2:0/0.5 3:0/0.75 3:2@2/0.25 2:0/0.5',
        '5:0+2:1@1/0.75 2:0/0.25 3:2@2/0.5 6:0+3:1@1/0.75 4:4@4/0.25 3:1@1/0.5',
        '5:0+3:2@2/3'),
      chords: 'N.C./3 | Am/3 | G/3 | F/3 | E/3 | Am/3 | G/3 | Am/1.5 E/1.5 | Am/3 | C/3 | G/3 | Am/3 | E/3 | C/3 | G/3 | Am/1.5 E/1.5 | Am/3',
      sections: [{ name: 'Verse', at: 0 }, { name: 'Refrain', at: 27 }],
      about: 'The Tudor-era English tune (c. 1580) in 6/8. Play the bass note with the thumb and the melody with your fingers; the G# gives the old-fashioned colour.',
      skills: ['fingerstyle', 'thumb bass', '6/8 time', 'dotted rhythms']
    },
    {
      id: 'shenandoah', title: 'Shenandoah', composer: 'Traditional',
      level: 5, style: 'folk', kind: 'melody', bpm: 72, timeSig: [4, 4], key: 'D major', tuning: 'standard', capo: 0,
      tab: bars('r/3 4:7@1/1',
        '3:7@1/0.5 3:7/0.5 3:7/1.5 3:9@3/0.5 2:7@1/0.5 2:8@2/0.5',
        '1:7@1/0.5 2:10@4/2.5 1:10@4/0.5 1:9@3/0.5',
        '1:7@1/2.5 2:10@4/0.5 1:7@1/0.5 2:10@4/0.5',
        '2:7@1/0.5 2:10@4/1.5 2:10/2',
        '1:7@1/0.5 1:7/0.5 1:7/1.5 2:7@1/0.5 2:10@4/0.5 2:7@1/0.5',
        '3:9@3/0.5 3:7@1/2.5 3:7/0.5 3:9@3/0.5',
        '2:7@1/2.5 3:9@3/0.5 2:7@1/0.75 1:7@1/0.25',
        '2:10@4/4',
        '3:7@1/0.75 3:9@3/0.25 2:7@1/2.5 3:9@3/0.5',
        '3:9@3/1 3:7@1/3'),
      chords: 'N.C./3 D/1 | D/4 | G/1 D/3 | Bm/4 | D/4 | G/2 Bm/2 | Em/1 D/3 | D/2 Bm/2 | A/4 | G/1 D/3 | A7/1 D/3',
      sections: [{ name: 'Song', at: 0 }],
      about: 'An American river song and sea shanty from the early 1800s. The whole melody sits in 7th position (first finger at fret 7), so you learn to play up the neck. Shanties are sung freely; here the long notes are held to fill 4/4 bars.',
      skills: ['7th position', 'long notes', 'legato']
    },
    {
      id: 'wildwood-flower', title: 'Wildwood Flower', composer: 'Joseph Philbrick Webster (1860), traditional',
      level: 5, style: 'country', kind: 'fingerstyle', bpm: 100, timeSig: [4, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars('r/2 4:2@2/1 4:3@3/1', WW_1, WW_2, WW_3, '5:3@3/1 D3:0+2:1@1+1:0/1 4:2@2/1 4:3@3/1',
        WW_1, WW_2, WW_3, '5:3@3/1 D3:0+2:1@1+1:0/1 3:0/1 2:1@1/1',
        '5:3@3+1:0/1 D4:2@2+3:0+2:1@1/1 1:0/1 2:3@3/1',
        '5:3@3+2:1@1/1 D4:2@2+3:0/1 3:0/1 3:0/1',
        '4:3@3+3:2@2/1 D2:1@1+1:1@1/1 2:1@1/1 3:2@2/1',
        '3:0/1 D2:1@1+1:0/1 4:2@2/1 4:3@3/1',
        WW_1, WW_2, WW_3, '5:3@3/1 D4:2@2+3:0+2:1@1+1:0/3'),
      chords: 'N.C./2 C/2 | C/4 | C/4 | G7/4 | C/4 | C/4 | C/4 | G7/4 | C/4 | C/4 | C/4 | F/4 | C/4 | C/4 | C/4 | G7/4 | C/4',
      sections: [{ name: 'A', at: 0 }, { name: 'A', at: 16 }, { name: 'B', at: 32 }, { name: 'A', at: 48 }],
      about: 'Based on Webster\'s 1860 song "I\'ll Twine \'Mid the Ringlets", famous as a country guitar tune. Our arrangement puts the melody on the bass strings (thumb) and brushes the top strings in between: thumb-melody style.',
      skills: ['thumb melody', 'brush strums', 'bass strings']
    },
    {
      id: 'arpeggio-study-c', title: 'Arpeggio Study in C', composer: 'Keystone original',
      level: 5, style: 'classical', kind: 'fingerstyle', bpm: 80, timeSig: [3, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars(arp('5:3@3', '3:0', '2:1@1', '1:0'), arp('5:0', '3:2@2', '2:1@1', '1:0'), arp('4:0', '3:2@2', '2:3@3', '1:1@1'),
        arp('6:3@3', '3:0', '2:0', '1:1@1'), arp('5:3@3', '3:0', '2:1@1', '1:0'), arp('5:0', '3:2@2', '2:1@1', '1:0'),
        arp('4:3@3', '3:2@2', '2:1@1', '1:1@1'), arp('6:3@2', '3:0', '2:0', '1:3@3'), arp('6:0', '3:0', '2:0', '1:0'),
        arp('5:0', '3:2@2', '2:1@1', '1:0'), arp('4:0', '3:2@2', '2:3@3', '1:1@1'), arp('6:3@3', '3:0', '2:0', '1:1@1'),
        arp('5:3@3', '3:0', '2:1@1', '1:0'), arp('4:3@3', '3:2@2', '2:1@1', '1:1@1'), arp('6:3@3', '3:0', '2:0', '1:1@1'),
        '5:3@3+4:2@2+3:0+2:1@1+1:0/3'),
      chords: 'C/3 | Am/3 | Dm/3 | G7/3 | C/3 | Am/3 | F/3 | G/3 | Em/3 | Am/3 | Dm/3 | G7/3 | C/3 | F/3 | G7/3 | C/3',
      sections: [{ name: 'A', at: 0 }, { name: 'B', at: 24 }],
      about: 'An original right-hand study in the tradition of the classical arpeggio exercises: thumb on the bass, then index, middle, ring, middle, index (p-i-m-a-m-i).',
      skills: ['p-i-m-a', 'arpeggios', 'chord shapes']
    },
    {
      id: 'sixteen-street-groove', title: 'Sixteen Street Groove', composer: 'Keystone original',
      level: 5, style: 'pop', kind: 'chords', bpm: 92, timeSig: [4, 4], key: 'E minor (Dorian)', tuning: 'standard', capo: 0,
      chords: 'Em7/4 | Em7/4 | A7/4 | A7/4 | Em7/4 | Em7/4 | A7/4 | B7/4',
      strum: 'D-xU-Ux-DUxU-UxU',
      sections: [{ name: 'Groove', at: 0 }],
      about: 'An original funk strumming groove in sixteenth notes. Keep the hand moving down-up all the time; "x" is a muted chuck on the beat.',
      skills: ['sixteenth-note strumming', 'muted strums', 'seventh chords']
    },

    // =====================================================================
    // LEVEL 6 — classical studies, the blues
    // =====================================================================
    {
      id: 'carcassi-study', title: 'Study in C, Op. 60 No. 1 (bars 1-10)', composer: 'Matteo Carcassi',
      level: 6, style: 'classical', kind: 'melody', bpm: 76, timeSig: [4, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars(eighths('5:3@3 2:1@1 2:0 3:2@2 3:0 4:3@3 4:2@2 4:0'), eighths('5:3@3 1:0 2:3@3 2:1@1 2:0 3:2@2 3:0 4:3@3'),
        eighths('4:2@2 1:3@3 1:1@1 1:0 2:3@3 2:1@1 2:0 3:2@2'), eighths('3:0 4:4@4 4:2@2 4:0 5:3@3 5:2@2 5:0 4:0'),
        eighths('6:3@3 3:0 4:4@4 4:2@2 4:0 5:3@3 5:2@2 5:0'), eighths('6:3@3 2:0 3:2@2 3:0 4:4@4 4:2@2 4:0 5:3@3'),
        eighths('5:2@2 2:3@3 2:1@1 2:0 3:2@2 3:0 4:3@3 4:2@2'), eighths('4:0 5:3@3 5:2@2 5:0 6:3@3 4:3@3 4:2@2 4:0'),
        eighths('5:3@3 3:5@1 3:7@3 2:5@1 2:6@2 2:8@4 1:5@1 1:7@3'), eighths('1:8@4 1:7@3 1:5@1 2:8@4 2:6@2 2:5@1 3:7@3 3:5@1'),
        '5:3@3+4:2@2+3:0+2:1@1+1:0/4'),
      chords: 'C/4 | C/4 | C/4 | C/2 D7/2 | G/4 | G/4 | G7/4 | G7/4 | C/4 | C/4 | C/4',
      sections: [{ name: 'Scales', at: 0 }, { name: 'Up to 5th position', at: 32 }],
      about: 'The opening of the first of Carcassi\'s 25 Melodic and Progressive Studies, Op. 60 (1852): flowing C-major scales in eighth notes. Bars 9-10 shift to 5th position; we end with a C chord.',
      skills: ['scales', 'alternate picking (i-m)', 'position shift']
    },
    {
      id: 'blues-in-a', title: 'Shuffle Blues in A', composer: 'Keystone original',
      level: 6, style: 'blues', kind: 'lead', bpm: 90, timeSig: [4, 4], key: 'A (blues)', tuning: 'standard', capo: 0,
      tab: bars('2:8@3/2:3 2:5@1/1:3 1:5@1/1 2:8@3/2:3 2:5@1/1:3 3:7@3/1',
        '3:7@3/2:3 3:5@1/1:3 4:7@3/1 3:5@1/1 r/1',
        '2:8b@3/1 1:5@1/1 2:8@3/2:3 2:5@1/1:3 3:7@3/1',
        '3:7@3/2:3 3:5@1/1:3 4:7@3/2:3 4:5@1/1:3 5:7@3/1 6:5@1/1',
        '1:5@1/2:3 1:8@4/1:3 1:5@1/2:3 1:8@4/1:3 2:7@3/1 r/1',
        '3:7@3/1 3:5@1/1 4:7@3/1 4:4@1/1',
        '2:5@1/2:3 3:7@3/1:3 3:5@1/2:3 4:7@3/1:3 3:6@2/1 4:7@3/1',
        '5:7@3/1 5:4@1/1 6:5@1/2',
        '2:5@1/2:3 3:7@3/1:3 3:4@1/1 2:5@1/1 r/1',
        '3:7@3/1 3:5@1/1 4:7@3/1 4:4@1/1',
        '4:7@3/1 3:6@2/1 2:5@1/1 1:5@1/1',
        '5:7@3/1 5:6@2/1 5:5@1/1 6:0+4:6@2+3:7@4/1'),
      chords: 'A7/4 | D7/4 | A7/4 | A7/4 | D7/4 | D7/4 | A7/4 | A7/4 | E7/4 | D7/4 | A7/4 | E7/4',
      sections: [{ name: '12-bar blues', at: 0 }],
      about: 'An original 12-bar blues solo in 5th position. The shuffle feel is written as triplet eighths (long 2/3 + short 1/3 of a beat). Try the bend in bar 3: push the G up a whole step to A.',
      skills: ['12-bar blues', 'shuffle feel', 'minor pentatonic', 'string bends']
    },
    {
      id: 'spanish-romance', title: 'Spanish Romance (Romanza), E minor section', composer: 'Anonymous',
      level: 6, style: 'classical', kind: 'fingerstyle', bpm: 72, timeSig: [3, 4], key: 'E minor', tuning: 'standard', capo: 0,
      tab: bars(
        romBar('6:0', '2:0', '3:0', '1:7@4', '1:7@4', '1:7@4'),
        romBar('6:0', '2:0', '3:0', '1:7@4', '1:5@2', '1:3@1'),
        romBar('6:0', '2:0', '3:0', '1:3@1', '1:2@1', '1:0'),
        romBar('6:0', '2:0', '3:0', '1:0', '1:3@1', '1:7@4'),
        romBar('6:0', '2:0', '3:0', '1:12@4', '1:12@4', '1:12@4'),
        romBar('6:0', '2:0', '3:0', '1:12@4', '1:10@2', '1:8@1'),
        romBar('5:0', '2:5@1', '3:5@1', '1:8@4', '1:7@3', '1:5@1'),
        romBar('5:0', '2:5@1', '3:5@1', '1:5@1', '1:7@3', '1:8@4'),
        romBar('6:7@1', '2:7@1', '3:8@2', '1:7@1', '1:8@3', '1:7@1'),
        romBar('6:7@1', '2:7@1', '3:8@2', '1:11@4', '1:8@3', '1:7@1'),
        romBar('6:0', '2:0', '3:0', '1:7@4', '1:5@2', '1:3@1'),
        romBar('6:0', '2:0', '3:0', '1:3@1', '1:2@1', '1:0'),
        romBar('5:2@1', '2:0', '3:2@2', '1:2@3', '1:2@3', '1:2@3'),
        romBar('4:1@1', '2:0', '3:2@2', '1:2@3', '1:3@4', '1:2@3'),
        rom('1:0', '2:0', '3:0', '4:2@2') + ' ' + rom('1:0', '2:0', '3:0', '5:2@2') + ' ' + rom('1:0', '2:0', '3:0', '6:3@3'),
        '6:0+1:0/2 r/1'),
      chords: 'Em/3 | Em/3 | Em/3 | Em/3 | Em/3 | Em/3 | Am/3 | Am/3 | B7/3 | B7/3 | Em/3 | Em/3 | B7/3 | B7/3 | Em/3 | Em/3',
      sections: [{ name: 'E minor', at: 0 }],
      about: 'The anonymous 19th-century Spanish guitar piece, first section. Every beat is a triplet: melody with the ring finger on string 1, then the open B and G strings. Bars 9-10 use a 7th-fret barre.',
      skills: ['triplets', 'p-a-m-i', 'barre', 'melody on string 1']
    },

    // =====================================================================
    // LEVEL 7 — two-voice pieces, arrangement, minor blues
    // =====================================================================
    {
      id: 'minuet-g', title: 'Minuet in G (first half)', composer: 'Christian Petzold (BWV Anh. 114)',
      level: 7, style: 'classical', kind: 'fingerstyle', bpm: 96, timeSig: [3, 4], key: 'G major', tuning: 'standard', capo: 0,
      tab: bars('6:3@2+5:2@1+4:0+2:3@4/1 3:0/0.5 3:2@2/0.5 5:0+2:0/0.5 2:1@1/0.5', '5:2@2+2:3@4/1 3:0/1 3:0/1',
        MIN_3, MIN_4, MIN_5, MIN_6, '4:4@1+5:5@2/1 5:2@1+3:0/0.5 3:2@2/0.5 6:3@3+2:0/0.5 3:0/0.5', '4:0+3:2@2/1 4:4@4/1 4:0/1',
        '5:2@2+2:3@4/1 3:0/0.5 3:2@2/0.5 2:0/0.5 2:1@1/0.5', '6:3@3+2:3@4/1 3:0/1 3:0/1',
        MIN_3, MIN_4, MIN_5, MIN_6, '4:0+3:2@2/1 4:4@4+2:0/0.5 3:2@2/0.5 5:0+3:0/0.5 4:4@4/0.5', '6:3@2+5:2@1+4:0+3:0/3'),
      sections: [{ name: 'A (first time)', at: 0 }, { name: 'A (second time)', at: 24 }],
      about: 'The famous minuet from the 1725 Notebook for Anna Magdalena Bach, now credited to Christian Petzold. Our two-voice guitar arrangement keeps the original bass line, played with the thumb.',
      skills: ['two voices', 'thumb bass', 'eighth-note runs']
    },
    {
      id: 'danny-boy', title: 'Londonderry Air (Danny Boy)', composer: 'Traditional (Irish)',
      level: 7, style: 'folk', kind: 'fingerstyle', bpm: 66, timeSig: [4, 4], key: 'G major', tuning: 'standard', capo: 0,
      tab: bars('r/2.5 4:0/0.5 3:0/0.5 3:2@2/0.5',
        DB_1,
        '5:3@3+3:2@2/0.5 3:0/0.5 4:2@2/1.5 3:0/0.5 2:0/0.5 2:1@1/0.5',
        '6:3@3+2:3@4/1.5 1:0/0.5 6:3+2:3/0.5 2:0/0.5 3:0/0.5 2:0/0.5',
        '4:0+3:2@2/2.5 4:4@4/0.5 3:0/0.5 3:2@2/0.5',
        DB_1,
        '5:3@3+3:2@2/0.5 3:0/0.5 4:2@2/1 5:0/0.5 4:4@4/0.5 3:0/0.5 3:2@2/0.5',
        DB_CAD + ' 5:0+4:2@2/0.5 4:4@4/0.5',
        '6:3@3+3:0/2.5 2:3@3/0.5 1:0/0.5 1:2@2/0.5',
        '5:3@2+1:3@4/1.5 1:2@3/0.5 4:0+1:2/0.5 1:0/0.5 2:3@3/0.5 1:0/0.5',
        '6:3@3+2:3@4/0.5 2:0/0.5 3:0/1.5 2:3@3/0.5 1:0/0.5 1:2@2/0.5',
        '5:3@2+1:3@4/1.5 1:2@3/0.5 4:0+1:2/0.5 1:0/0.5 2:3@3/0.5 2:0/0.5',
        '4:0+3:2@2/2.5 2:3@3/0.5 2:3/0.5 2:3/0.5',
        '3:0+1:7@4/1.5 1:5@2/0.5 5:0+1:5@2/0.5 1:3@1/0.5 1:0/0.5 1:3@1/0.5',
        '6:3@3+2:3@4/0.5 2:0/0.5 3:0/1.5 4:4@4/0.5 3:0/0.5 3:2@2/0.5',
        DB_CAD + ' 4:0+3:0/0.5 4:4@4/0.5',
        '6:3@3+5:2@2+4:0+3:0/2.5 r/1.5'),
      chords: 'N.C./4 | G/2 G7/2 | C/4 | G/4 | D/4 | G/2 G7/2 | C/2 D7/2 | G/2 Em/1 D/1 | G/4 | C/2 D/2 | G/4 | C/2 D/2 | D7/4 | G/2 Am/2 | G/4 | G/2 Em/1 D/1 | G/4',
      sections: [{ name: 'A', at: 0 }, { name: 'B', at: 36 }],
      about: 'The Irish air published in 1855 and later sung as "Danny Boy" (words 1913). A solo arrangement: bass notes with the thumb, the melody on top, rising to the 7th fret at the climax.',
      skills: ['melody and bass', 'sustain', 'expressive playing']
    },
    {
      id: 'lagrima', title: 'Lágrima (A section)', composer: 'Francisco Tárrega',
      level: 7, style: 'classical', kind: 'fingerstyle', bpm: 60, timeSig: [3, 4], key: 'E major', tuning: 'standard', capo: 0,
      tab: bars(LAG_A, LAG_A),
      chords: bars(LAG_C, LAG_C),
      sections: [{ name: 'A', at: 0 }, { name: 'A (repeat)', at: 24 }],
      about: 'Tárrega\'s little prelude "Teardrop" (c. 1891). The E-major A section, written out with its repeat: a singing melody on string 1 over the open B string, moving up to 9th position in bar 5.',
      skills: ['position shifts', 'melody over open strings', 'rest stroke']
    },
    {
      id: 'minor-blues-shuffle', title: 'Midnight Minor Shuffle', composer: 'Keystone original',
      level: 7, style: 'blues', kind: 'riff', bpm: 100, timeSig: [4, 4], key: 'A minor (blues)', tuning: 'standard', capo: 0,
      tab: bars(MB_AM, MB_DM, MB_AM,
        '1:5@1/2:3 1:8@4/1:3 2:5@1/2:3 2:8@4/1:3 3:7b@3/1 3:5@1/1',
        MB_DM, MB_DM, MB_AM,
        '2:8@4/2:3 2:5@1/1:3 3:7@3/2:3 3:5@1/1:3 4:7@3/2:3 4:5@1/1:3 5:7@3/1',
        MB_F7, MB_E7, MB_AM,
        '2:5@1/2:3 3:7@3/1:3 3:5@1/2:3 4:7@3/1:3 6:0+5:2@2+4:2@3+3:1@1/2'),
      chords: 'Am7/4 | Dm7/4 | Am7/4 | Am7/4 | Dm7/4 | Dm7/4 | Am7/4 | Am7/4 | F7/4 | E7/4 | Am7/4 | E7/4',
      sections: [{ name: '12-bar minor blues', at: 0 }],
      about: 'An original minor 12-bar blues: a two-string shuffle riff (fifth to flat sixth) with pentatonic fills in bars 4, 8 and 12. Shuffle written as triplet eighths.',
      skills: ['minor blues', 'shuffle riff', 'string bends', 'minor pentatonic']
    },

    // =====================================================================
    // LEVEL 8 — Baroque counterpoint, Travis picking
    // =====================================================================
    {
      id: 'bourree-em', title: 'Bourrée in E minor (first section)', composer: 'Johann Sebastian Bach (BWV 996)',
      level: 8, style: 'classical', kind: 'fingerstyle', bpm: 100, timeSig: [2, 2], key: 'E minor', tuning: 'standard', capo: 0,
      tab: bars('r/3 ' + BOU_PU, BOU_BODY, BOU_G + ' ' + BOU_PU, BOU_BODY, BOU_G + ' r/1'),
      sections: [{ name: 'A', at: 0 }, { name: 'A (repeat)', at: 32 }],
      about: 'From Bach\'s Suite in E minor for lute-harpsichord, BWV 996. Two independent voices: the thumb plays the bass line while the fingers play the melody. The first section is written out with its repeat.',
      skills: ['counterpoint', 'independent thumb', 'cut time']
    },
    {
      id: 'country-ramble', title: 'Country Ramble (Travis picking)', composer: 'Keystone original',
      level: 8, style: 'country', kind: 'fingerstyle', bpm: 88, timeSig: [4, 4], key: 'C major', tuning: 'standard', capo: 0,
      tab: bars(TR.join(' | '), TR_TURN, TR.join(' | '), TR_END),
      chords: bars(TR_C, 'G7/4', TR_C, 'G7/2 C/2'),
      sections: [{ name: 'A', at: 0 }, { name: 'A2', at: 32 }],
      about: 'An original Travis-picking piece: the thumb alternates between two bass strings on every beat while the fingers add a syncopated melody, with a few hammer-ons.',
      skills: ['Travis picking', 'alternating bass', 'hammer-ons', 'F barre']
    },

    // =====================================================================
    // LEVEL 9-10 — advanced lead playing
    // =====================================================================
    {
      id: 'slow-burn-blues', title: 'Slow Burn (blues solo)', composer: 'Keystone original',
      level: 9, style: 'blues', kind: 'lead', bpm: 72, timeSig: [4, 4], key: 'A (blues)', tuning: 'standard', capo: 0,
      tab: bars('1:8b@3/1 1:8r/0.5 1:5@1/0.5 2:8@3/1 2:5@1/0.5 2:7@2/0.5',
        '3:7@3/1:3 3:5@1/1:3 3:7@3/1:3 3:5@1/1 4:7@3/1 4:5@1/1',
        '1:5@1/0.5 1:8@4/0.5 1:5@1/0.25 2:8@4/0.25 2:5@1/0.5 3:6@2/1 4:7v@3/1',
        '2:5@1/0.25 2:8@4/0.25 1:5@1/0.25 1:8@4/0.25 1:10s@4/1 1:10b@4/1 1:10r/0.5 1:8@2/0.5',
        '3:7@1/0.5 3:9s@3/0.5 2:10@4/1 2:7@1/0.5 2:8@2/0.5 1:8@3/1',
        '1:10@4/1:3 1:8@2/1:3 2:10@4/1:3 2:8@2/1:3 3:9@3/1:3 3:7@1/1:3 2:7@1/2',
        '2:5@1/0.5 2:8@4/0.5 3:7b@3/1 3:7r/0.5 3:5@1/0.5 4:7@3/1',
        '4:7@3/0.5 3:5@1/0.5 3:6@2/1 2:5@1/2',
        '1:12@1/0.25 1:15@4/0.25 1:12@1/0.25 2:15@4/0.25 2:13b@2/1 2:13r/0.5 1:12@1/0.5 2:12v@1/1',
        '2:13@2/1:3 2:10@1/1:3 3:12@3/1:3 3:9@1/1:3 4:12@4/1:3 4:9@1/1:3 5:9@1/2',
        '1:5@1/0.25 1:8@4/0.25 2:5@1/0.25 2:8@4/0.25 3:5@1/0.25 3:7@3/0.25 3:6@2/0.5 2:5@1/1 1:5v@1/1',
        '5:7@3/1 5:6@2/1 5:5@1/1 6:0+4:6@2+3:7@4/1'),
      chords: 'A7/4 | D7/4 | A7/4 | A7/4 | D7/4 | D7/4 | A7/4 | A7/4 | E7/4 | D7/4 | A7/4 | E7/4',
      sections: [{ name: 'Solo', at: 0 }],
      about: 'An original slow-blues solo moving from 5th position up to the 12th fret: bends and releases, half-step bends, slides and vibrato. Make every bend reach its target pitch.',
      skills: ['bends', 'release bends', 'vibrato', 'slides', 'position shifts']
    },
    {
      id: 'firestorm-etude', title: 'Firestorm Étude', composer: 'Keystone original',
      level: 10, style: 'rock', kind: 'lead', bpm: 100, timeSig: [4, 4], key: 'E minor', tuning: 'standard', capo: 0,
      tab: bars(
        '1:15@4/0.25 1:12@1/0.25 2:15@4/0.25 2:12@1/0.25 1:15@4/0.25 1:12@1/0.25 2:15@4/0.25 2:12@1/0.25 3:14@3/0.25 3:12@1/0.25 2:15@4/0.25 2:12@1/0.25 3:14@3/0.25 3:12@1/0.25 4:14@3/0.25 4:12@1/0.25',
        '2:15b@3/1 2:15r/0.5 2:12@1/0.5 3:14@3/0.5 3:12@1/0.5 4:14v@3/1',
        '3:11@2/0.5 2:10@1/0.5 1:10@1/0.5 2:10@1/0.5 3:11@2/0.25 3:12h@3/0.25 3:11p@2/0.5 4:12@4/1',
        '1:11@4/0.25 1:7@1/0.25 2:10@4/0.25 2:7@1/0.25 3:8@2/0.25 4:9@3/0.25 4:7@1/0.25 5:9@3/0.25 6:7v@1/2',
        '1:12@1/0.25 1:15h@4/0.25 1:12p@1/0.25 1:15h@4/0.25 2:12@1/0.25 2:15h@4/0.25 2:12p@1/0.25 2:15h@4/0.25 3:12@1/0.25 3:14h@3/0.25 3:12p@1/0.25 3:14h@3/0.25 4:12@1/0.25 4:14h@3/0.25 4:12p@1/0.25 4:14h@3/0.25',
        '4:10@1/0.5 4:14s@4/0.5 3:12@1/0.5 3:17s@4/0.5 2:13@1/0.5 2:17s@3/0.5 1:15v@1/1',
        '1:14@3/0.25 1:12@1/0.25 2:15@4/0.25 2:12@1/0.25 3:14@3/0.25 3:12@1/0.25 2:15@4/0.25 2:12@1/0.25 3:13b1@3/0.5 3:13r/0.5 1:11@2/1',
        '1:12@1/0.5 2:12@1/0.5 3:12@1/0.5 4:14@3/0.5 6:0+5:2+4:2+3:0+2:0+1:0/2'),
      chords: 'Em/4 | C/4 | D/4 | B7/4 | Em/4 | C/4 | D/2 B7/2 | Em/4',
      sections: [{ name: 'Étude', at: 0 }],
      about: 'An original high-speed lead study: sixteenth-note pentatonic sequences at the 12th fret, legato trills, slides between positions, bends and a B7 arpeggio.',
      skills: ['sixteenth notes', 'legato', 'slides', 'bends', 'arpeggios']
    }
  ];
})();
