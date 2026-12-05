/* Independent reference melodies for proof-reading the song library.
 * Written as sounding note names / beats (quarter = 1), with rests, from the sources noted per song.
 * They are NOT derived from the tab: test/songs/melodies.js and validate.js compare the tab against them.
 * mode: 'exact'    — the tab is a single line; its notes must equal this list exactly (pitch, onset, duration)
 *       'contains' — the tab has other voices (bass, inner notes, brushes); each reference note must be struck
 *                    at its onset in the tab (rhythm and pitch), durations are not compared
 *       'harmony'  — chord-only song: melody used only to test the chord lane (octave irrelevant)
 * Sources: well-known public-domain versions; cross-checked with the Keystone Piano library (piano notation),
 * ABC transcriptions (Red River Valley, Shenandoah, Oh! Susanna, House of the Rising Sun, Londonderry Air),
 * hymnal MusicXML (Swing Low, Will the Circle 1907), and Mutopia LilyPond editions (Spanish Romance, Bourrée
 * BWV 996, Carcassi Op. 60 No. 1, Lágrima duo arrangement for the melody/bass of the solo).
 */
module.exports = {
  'mary-lamb': { mode: 'exact', notes:
    'E4/1 D4/1 C4/1 D4/1 E4/1 E4/1 E4/2 D4/1 D4/1 D4/2 E4/1 G4/1 G4/2 E4/1 D4/1 C4/1 D4/1 E4/1 E4/1 E4/1 E4/1 D4/1 D4/1 E4/1 D4/1 C4/4' },
  'twinkle': { mode: 'exact', notes:
    'G3/1 G3/1 D4/1 D4/1 E4/1 E4/1 D4/2 C4/1 C4/1 B3/1 B3/1 A3/1 A3/1 G3/2 ' +
    'D4/1 D4/1 C4/1 C4/1 B3/1 B3/1 A3/2 D4/1 D4/1 C4/1 C4/1 B3/1 B3/1 A3/2 ' +
    'G3/1 G3/1 D4/1 D4/1 E4/1 E4/1 D4/2 C4/1 C4/1 B3/1 B3/1 A3/1 A3/1 G3/2' },
  'ode-to-joy': { mode: 'exact', notes:
    'E4/1 E4/1 F4/1 G4/1 G4/1 F4/1 E4/1 D4/1 C4/1 C4/1 D4/1 E4/1 E4/1.5 D4/0.5 D4/2 ' +
    'E4/1 E4/1 F4/1 G4/1 G4/1 F4/1 E4/1 D4/1 C4/1 C4/1 D4/1 E4/1 D4/1.5 C4/0.5 C4/2 ' +
    'D4/1 D4/1 E4/1 C4/1 D4/1 E4/0.5 F4/0.5 E4/1 C4/1 D4/1 E4/0.5 F4/0.5 E4/1 D4/1 C4/1 D4/1 G3/2 ' +
    'E4/1 E4/1 F4/1 G4/1 G4/1 F4/1 E4/1 D4/1 C4/1 C4/1 D4/1 E4/1 D4/1.5 C4/0.5 C4/2' },
  'jingle-bells': { mode: 'exact', notes:
    'E4/1 E4/1 E4/2 E4/1 E4/1 E4/2 E4/1 G4/1 C4/1.5 D4/0.5 E4/4 F4/1 F4/1 F4/1.5 F4/0.5 F4/1 E4/1 E4/1 E4/0.5 E4/0.5 ' +
    'E4/1 D4/1 D4/1 E4/1 D4/2 G4/2 ' +
    'E4/1 E4/1 E4/2 E4/1 E4/1 E4/2 E4/1 G4/1 C4/1.5 D4/0.5 E4/4 F4/1 F4/1 F4/1.5 F4/0.5 F4/1 E4/1 E4/1 E4/0.5 E4/0.5 ' +
    'G4/1 G4/1 F4/1 D4/1 C4/4' },
  'when-the-saints': { mode: 'exact', notes:
    'r/1 C4/1 E4/1 F4/1 G4/4 r/1 C4/1 E4/1 F4/1 G4/4 r/1 C4/1 E4/1 F4/1 G4/2 E4/2 C4/2 E4/2 D4/4 ' +
    'r/1 E4/1 E4/1 D4/1 C4/3 C4/1 E4/2 G4/2 G4/1 F4/3 r/2 E4/1 F4/1 G4/2 E4/2 C4/2 D4/2 C4/4' },
  'drunken-sailor': { mode: 'harmony', notes:
    'A4/1 A4/0.5 A4/0.5 A4/1 A4/0.5 A4/0.5 A4/1 D4/1 F4/1 A4/1 G4/1 G4/0.5 G4/0.5 G4/1 G4/0.5 G4/0.5 G4/1 C4/1 E4/1 G4/1 ' +
    'A4/1 A4/0.5 A4/0.5 A4/1 A4/0.5 A4/0.5 A4/1 B4/1 C5/1 D5/1 C5/1 A4/1 G4/1 E4/1 D4/2 D4/2 ' +
    'A4/2 A4/2 A4/1 D4/1 F4/1 A4/1 G4/2 G4/2 G4/1 C4/1 E4/1 G4/1 A4/2 A4/2 A4/1 B4/1 C5/1 D5/1 C5/1 A4/1 G4/1 E4/1 D4/2 D4/2' },
  // ABC (tunearch, key D, 2/4) transposed to G and re-barred in 4/4
  'oh-susanna': { mode: 'exact', notes:
    'r/3.5 G3/0.25 A3/0.25 B3/0.5 D4/0.5 D4/0.5 E4/0.5 D4/0.5 B3/0.5 G3/0.75 A3/0.25 B3/0.5 B3/0.5 A3/0.5 G3/0.5 A3/1.5 G3/0.25 A3/0.25 ' +
    'B3/0.5 D4/0.5 D4/0.5 E4/0.5 D4/0.5 B3/0.5 G3/0.5 A3/0.5 B3/0.5 B3/0.5 A3/0.5 A3/0.5 G3/1.5 r/0.5 ' +
    'C4/1 C4/1 E4/0.5 E4/1 E4/0.5 D4/0.5 D4/0.5 B3/0.5 G3/0.5 A3/1.5 G3/0.25 A3/0.25 ' +
    'B3/0.5 D4/0.5 D4/0.5 E4/0.5 D4/0.5 B3/0.5 G3/0.5 A3/0.5 B3/0.5 B3/0.5 A3/0.5 A3/0.5 G3/1.5 r/0.5' },
  'amazing-grace': { mode: 'exact', notes:
    'r/2 D3/1 G3/2 B3/0.5 G3/0.5 B3/2 A3/1 G3/2 E3/1 D3/2 D3/1 G3/2 B3/0.5 G3/0.5 B3/2 A3/1 D4/3 ' +
    'r/2 B3/1 D4/2 B3/0.5 G3/0.5 B3/2 A3/1 G3/2 E3/1 D3/2 D3/1 G3/2 B3/0.5 G3/0.5 B3/2 A3/1 G3/3' },
  'auld-lang-syne': { mode: 'exact', notes:
    'r/3 D3/1 G3/1.5 G3/0.5 G3/1 B3/1 A3/1.5 G3/0.5 A3/1 B3/1 G3/1.5 G3/0.5 B3/1 D4/1 E4/3 E4/1 ' +
    'D4/1.5 B3/0.5 B3/1 G3/1 A3/1.5 G3/0.5 A3/1 B3/1 G3/1.5 E3/0.5 E3/1 D3/1 G3/3 r/1' },
  // ABC (folktunefinder 19147, G, cut time)
  'red-river-valley': { mode: 'harmony', notes:
    'r/2 D4/1 G4/1 B4/2 B4/1 B4/1 B4/2 A4/1 B4/1 A4/1 G4/3 G4/2 D4/1 G4/1 B4/2 G4/1 B4/1 D5/2 C5/1 B4/1 A4/4 A4/2 D5/1 C5/1 ' +
    'B4/2 B4/1 A4/1 G4/2 A4/1 B4/1 D5/1 C5/3 C5/2 F#4/1 E4/1 D4/2 F#4/1 G4/1 A4/2 B4/1 A4/1 G4/4 G4/2 r/2' },
  // hymnal MusicXML (F major) transposed to G
  'swing-low': { mode: 'harmony', notes:
    'r/3 B3/1 G3/3 B3/1 G3/1.5 G3/0.5 E3/0.5 D3/1.5 G3/0.5 G3/0.5 G3/0.5 G3/0.5 B3/0.5 B3/0.5 D4/1 D4/3 E4/0.5 D4/0.5 ' +
    'B3/3 D4/1 G3/1.5 G3/0.5 E3/0.5 D3/1.5 G3/0.5 G3/0.5 G3/0.5 A3/0.5 B3/0.5 B3/0.5 A3/1 G3/3 r/1' },
  // 1907 hymn refrain (MusicXML, A-flat) transposed to G
  'will-the-circle': { mode: 'harmony', notes:
    'r/3 G3/0.75 A3/0.25 B3/1 D4/2 B3/0.75 A3/0.25 G3/1 B3/2 G3/0.75 F#3/0.25 E3/1.5 A3/0.5 G3/1 E3/1 D3/3 D3/0.75 D3/0.25 ' +
    'E3/1 G3/2 G3/0.75 A3/0.25 B3/1 B3/2 B3/0.75 C4/0.25 D4/3 B3/0.75 A3/0.25 G3/3 r/1' },
  // ABC (flutetree, F minor) transposed to A minor
  'house-rising-sun': { mode: 'exact', notes:
    'r/2 E4/1 A3/2 A3/1 C4/2 D4/1 E4/2 C4/1 A3/2 E4/1 A4/2 E4/1 G4/2 E4/0.5 D4/0.5 E4/3 r/2 E4/1 ' +
    'A4/2 G4/1 E4/2 D4/1 E4/0.5 E4/1.5 A3/1 C4/2 D4/1 E4/2 F4/1 E4/2 C4/1 A3/3' },
  // Keystone Piano version (D minor) transposed to E minor, an octave lower
  'scarborough-fair': { mode: 'exact', notes:
    'E3/2 E3/1 B3/2 B3/1 F#3/1.5 G3/0.5 F#3/1 E3/3 r/1 B3/1 D4/1 E4/2 D4/1 B3/1 C#4/1 A3/1 B3/3 ' +
    'r/2 E4/1 E4/2 E4/1 D4/2 B3/1 B3/1 A3/1 G3/1 F#3/3 E3/2 B3/1 A3/2 G3/1 F#3/1 E3/1 D3/1 E3/3' },
  'greensleeves': { mode: 'contains', notes:
    'r/2.5 A3/0.5 C4/1 D4/0.5 E4/0.75 F4/0.25 E4/0.5 D4/1 B3/0.5 G3/0.75 A3/0.25 B3/0.5 C4/1 A3/0.5 A3/0.75 G#3/0.25 A3/0.5 ' +
    'B3/1 G#3/0.5 E3/1 A3/0.5 C4/1 D4/0.5 E4/0.75 F4/0.25 E4/0.5 D4/1 B3/0.5 G3/0.75 A3/0.25 B3/0.5 ' +
    'C4/0.75 B3/0.25 A3/0.5 G#3/0.75 F#3/0.25 G#3/0.5 A3/3 ' +
    'G4/1.5 G4/0.75 F#4/0.25 E4/0.5 D4/1 B3/0.5 G3/0.75 A3/0.25 B3/0.5 C4/1 A3/0.5 A3/0.75 G#3/0.25 A3/0.5 B3/1 G#3/0.5 E3/1.5 ' +
    'G4/1.5 G4/0.75 F#4/0.25 E4/0.5 D4/1 B3/0.5 G3/0.75 A3/0.25 B3/0.5 C4/0.75 B3/0.25 A3/0.5 G#3/0.75 F#3/0.25 G#3/0.5 A3/3' },
  // ABC (folktunefinder 16654, free meter) — long notes held to fill 4/4 bars
  'shenandoah': { mode: 'exact', notes:
    'r/3 A3/1 D4/0.5 D4/0.5 D4/1.5 E4/0.5 F#4/0.5 G4/0.5 B4/0.5 A4/2.5 D5/0.5 C#5/0.5 B4/2.5 A4/0.5 B4/0.5 A4/0.5 ' +
    'F#4/0.5 A4/1.5 A4/2 B4/0.5 B4/0.5 B4/1.5 F#4/0.5 A4/0.5 F#4/0.5 E4/0.5 D4/2.5 D4/0.5 E4/0.5 F#4/2.5 E4/0.5 F#4/0.75 B4/0.25 ' +
    'A4/4 D4/0.75 E4/0.25 F#4/2.5 E4/0.5 E4/1 D4/3' },
  // C harmonica tab (4 lines, A A B A) two octaves lower; Carter-style rhythm (stressed note = half note)
  'wildwood-flower': { mode: 'contains', notes:
    'r/2 E3/1 F3/1 G3/2 A3/1 C4/1 E3/2 F3/1 E3/1 D3/2 E3/1 D3/1 C3/2 E3/1 F3/1 G3/2 A3/1 C4/1 E3/2 F3/1 E3/1 D3/2 E3/1 D3/1 ' +
    'C3/2 G3/1 C4/1 E4/2 E4/1 D4/1 C4/2 G3/1 G3/1 A3/2 C4/1 A3/1 G3/2 E3/1 F3/1 G3/2 A3/1 C4/1 E3/2 F3/1 E3/1 D3/2 E3/1 D3/1 C3/4' },
  // Mutopia 1743 (Bach-Gesellschaft-derived lute edition), relative pitches resolved; repeat written out
  'bourree-em': { mode: 'contains', notes:
    'r/3 E4/0.5 F#4/0.5 G4/1 F#4/0.5 E4/0.5 D#4/1 E4/0.5 F#4/0.5 B3/1 C#4/0.5 D#4/0.5 E4/1 D4/0.5 C4/0.5 ' +
    'B3/1 A3/0.5 G3/0.5 F#3/1 G3/0.5 A3/0.5 B3/0.5 A3/0.5 G3/0.5 F#3/0.5 E3/1 E4/0.5 F#4/0.5 ' +
    'G4/1 F#4/0.5 E4/0.5 D#4/1 E4/0.5 F#4/0.5 B3/1 C#4/0.5 D#4/0.5 E4/1 D4/0.5 C4/0.5 B3/1 A3/0.5 G3/0.5 F#3/1.5 G3/0.5 G3/3 ' +
    'E4/0.5 F#4/0.5 G4/1 F#4/0.5 E4/0.5 D#4/1 E4/0.5 F#4/0.5 B3/1 C#4/0.5 D#4/0.5 E4/1 D4/0.5 C4/0.5 ' +
    'B3/1 A3/0.5 G3/0.5 F#3/1 G3/0.5 A3/0.5 B3/0.5 A3/0.5 G3/0.5 F#3/0.5 E3/1 E4/0.5 F#4/0.5 ' +
    'G4/1 F#4/0.5 E4/0.5 D#4/1 E4/0.5 F#4/0.5 B3/1 C#4/0.5 D#4/0.5 E4/1 D4/0.5 C4/0.5 B3/1 A3/0.5 G3/0.5 F#3/1.5 G3/0.5 G3/3 r/1', bass:
    'r/3 G2/0.5 F#2/0.5 E2/1 A2/1 B2/1 A2/1 G2/1 F#2/1 E2/1 F#2/1 G2/1 A2/1 B2/1 A2/1 G2/1 B2/1 E2/0.5 F#2/0.5 G2/0.5 F#2/0.5 ' +
    'E2/1 A2/1 B2/1 A2/1 G2/1 F#2/1 E2/1 F#2/1 G2/1 C3/1 D3/1 D3/1 G2/3 G2/0.5 F#2/0.5 ' +
    'E2/1 A2/1 B2/1 A2/1 G2/1 F#2/1 E2/1 F#2/1 G2/1 A2/1 B2/1 A2/1 G2/1 B2/1 E2/0.5 F#2/0.5 G2/0.5 F#2/0.5 ' +
    'E2/1 A2/1 B2/1 A2/1 G2/1 F#2/1 E2/1 F#2/1 G2/1 C3/1 D3/1 D3/1 G2/3 r/1' },
  // Keystone Piano version, an octave lower; bass = original bass line (adapted to the guitar's range)
  'minuet-g': { mode: 'contains', notes:
    'D4/1 G3/0.5 A3/0.5 B3/0.5 C4/0.5 D4/1 G3/1 G3/1 E4/1 C4/0.5 D4/0.5 E4/0.5 F#4/0.5 G4/1 G3/1 G3/1 ' +
    'C4/1 D4/0.5 C4/0.5 B3/0.5 A3/0.5 B3/1 C4/0.5 B3/0.5 A3/0.5 G3/0.5 F#3/1 G3/0.5 A3/0.5 B3/0.5 G3/0.5 A3/3 ' +
    'D4/1 G3/0.5 A3/0.5 B3/0.5 C4/0.5 D4/1 G3/1 G3/1 E4/1 C4/0.5 D4/0.5 E4/0.5 F#4/0.5 G4/1 G3/1 G3/1 ' +
    'C4/1 D4/0.5 C4/0.5 B3/0.5 A3/0.5 B3/1 C4/0.5 B3/0.5 A3/0.5 G3/0.5 A3/1 B3/0.5 A3/0.5 G3/0.5 F#3/0.5 G3/3', bass:
    'G2/2 A2/1 B2/3 C3/3 B2/3 A2/3 G2/3 D3/1 B2/1 G2/1 D3/3 B2/3 G2/3 C3/3 B2/3 A2/3 G2/3 D3/1 F#3/1 A2/1 G2/3' },
  // tunearch "Derry Air" (Petrie 1855 version) an octave lower
  'danny-boy': { mode: 'contains', notes:
    'r/2.5 D3/0.5 G3/0.5 A3/0.5 B3/1.5 A3/0.5 B3/0.5 E4/0.5 D4/0.5 B3/0.5 A3/0.5 G3/0.5 E3/1.5 G3/0.5 B3/0.5 C4/0.5 ' +
    'D4/1.5 E4/0.5 D4/0.5 B3/0.5 G3/0.5 B3/0.5 A3/2.5 F#3/0.5 G3/0.5 A3/0.5 B3/1.5 A3/0.5 B3/0.5 E4/0.5 D4/0.5 B3/0.5 ' +
    'A3/0.5 G3/0.5 E3/1.5 F#3/0.5 G3/0.5 A3/0.5 B3/1.5 C4/0.5 B3/0.5 A3/0.5 E3/0.5 F#3/0.5 G3/2.5 D4/0.5 E4/0.5 F#4/0.5 ' +
    'G4/1.5 F#4/0.5 F#4/0.5 E4/0.5 D4/0.5 E4/0.5 D4/0.5 B3/0.5 G3/1.5 D4/0.5 E4/0.5 F#4/0.5 G4/1.5 F#4/0.5 F#4/0.5 E4/0.5 D4/0.5 B3/0.5 ' +
    'A3/2.5 D4/0.5 D4/0.5 D4/0.5 B4/1.5 A4/0.5 A4/0.5 G4/0.5 E4/0.5 G4/0.5 D4/0.5 B3/0.5 G3/1.5 F#3/0.5 G3/0.5 A3/0.5 ' +
    'B3/1.5 C4/0.5 B3/0.5 A3/0.5 G3/0.5 F#3/0.5 G3/2.5 r/1.5' },
  // Mutopia 795: melody B B B | B A G | ...; bass E, A, B, D#
  'spanish-romance': { mode: 'contains', notes:
    'B4/1 B4/1 B4/1 B4/1 A4/1 G4/1 G4/1 F#4/1 E4/1 E4/1 G4/1 B4/1 E5/1 E5/1 E5/1 E5/1 D5/1 C5/1 C5/1 B4/1 A4/1 A4/1 B4/1 C5/1 ' +
    'B4/1 C5/1 B4/1 D#5/1 C5/1 B4/1 B4/1 A4/1 G4/1 G4/1 F#4/1 E4/1 F#4/1 F#4/1 F#4/1 F#4/1 G4/1 F#4/1 E4/1 E4/1 E4/1 E4/2 r/1', bass:
    'E2/3 E2/3 E2/3 E2/3 E2/3 E2/3 A2/3 A2/3 B2/3 B2/3 E2/3 E2/3 B2/3 D#3/3 E3/1 B2/1 G2/1 E2/2 r/1' },
  // melody and bass from the solo texture inside the Mutopia duo arrangement (Guitar I upper voice + Guitar II)
  'lagrima': { mode: 'contains', notes:
    'G#4/1 A4/1 B4/1 F#4/3 G#4/1 A4/1 B4/1 F#4/3 E5/1 D#5/1 C#5/1 B4/0.5 G#4/0.5 C#4/0.5 E4/0.5 F#4/0.5 A4/0.5 ' +
    'G#4/0.5 E4/0.5 C#4/0.5 F#4/1 D#4/0.5 E4/2 r/1 ' +
    'G#4/1 A4/1 B4/1 F#4/3 G#4/1 A4/1 B4/1 F#4/3 E5/1 D#5/1 C#5/1 B4/0.5 G#4/0.5 C#4/0.5 E4/0.5 F#4/0.5 A4/0.5 ' +
    'G#4/0.5 E4/0.5 C#4/0.5 F#4/1 D#4/0.5 E4/2 r/1', bass:
    'E2/3 D#3/2 B2/1 E2/3 D#3/2 B2/1 C#4/1 B3/1 A3/1 B3/1 C#4/2 B3/1 A#3/1 B2/1 E2/2 r/1 ' +
    'E2/3 D#3/2 B2/1 E2/3 D#3/2 B2/1 C#4/1 B3/1 A3/1 B3/1 C#4/2 B3/1 A#3/1 B2/1 E2/2 r/1' },
  // Mutopia carcassi-op60-01, bars 1-10 (written pitch, sounding an octave lower) + closing chord
  'carcassi-study': { mode: 'exact', notes:
    'C3/0.5 C4/0.5 B3/0.5 A3/0.5 G3/0.5 F3/0.5 E3/0.5 D3/0.5 C3/0.5 E4/0.5 D4/0.5 C4/0.5 B3/0.5 A3/0.5 G3/0.5 F3/0.5 ' +
    'E3/0.5 G4/0.5 F4/0.5 E4/0.5 D4/0.5 C4/0.5 B3/0.5 A3/0.5 G3/0.5 F#3/0.5 E3/0.5 D3/0.5 C3/0.5 B2/0.5 A2/0.5 D3/0.5 ' +
    'G2/0.5 G3/0.5 F#3/0.5 E3/0.5 D3/0.5 C3/0.5 B2/0.5 A2/0.5 G2/0.5 B3/0.5 A3/0.5 G3/0.5 F#3/0.5 E3/0.5 D3/0.5 C3/0.5 ' +
    'B2/0.5 D4/0.5 C4/0.5 B3/0.5 A3/0.5 G3/0.5 F3/0.5 E3/0.5 D3/0.5 C3/0.5 B2/0.5 A2/0.5 G2/0.5 F3/0.5 E3/0.5 D3/0.5 ' +
    'C3/0.5 C4/0.5 D4/0.5 E4/0.5 F4/0.5 G4/0.5 A4/0.5 B4/0.5 C5/0.5 B4/0.5 A4/0.5 G4/0.5 F4/0.5 E4/0.5 D4/0.5 C4/0.5 ' +
    'C3+E3+G3+C4+E4/4' }
};
