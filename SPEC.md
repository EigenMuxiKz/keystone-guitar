# Keystone Guitar — free guitar learning web app — shared spec

Working name: **"Keystone Guitar"**, sister app of Keystone Piano. Original app: never mention, copy or imitate
any commercial guitar app (Yousician, Fender Play, Justin Guitar, Ultimate Guitar, Simply Guitar, etc.):
no names, no lesson text, no song arrangements from them.

Songs and melodies: ONLY public-domain / traditional material (composer died long ago AND melody published
before 1929) or original material written by us. Never transcribe or quote copyrighted songs, riffs or lyrics.
For traditional songs, write your own arrangement (don't copy a famous recording's arrangement).

## Build

ONE self-contained `index.html` built by `node build.js` from `src/` (plain scripts concatenated, no ES modules,
no imports, no bundler, no external fetches at runtime except the lazy-loaded TF.js + Basic Pitch model for
audio import). Every source file is a plain script wrapped in an IIFE with `'use strict'` that attaches to the
global namespace `window.PA` (`var PA = window.PA = window.PA || {};`). ES5-ish style like the existing files
is preferred (`var`, functions); modern syntax is fine if Safari 15+ supports it.
Targets: Safari on iPad (very important), Chrome/Edge/Firefox desktop, phones.
Must also run under Node for tests: guard `window`/`document` access (`typeof window !== 'undefined' ? window : globalThis`).

Load order (build.js): theory, guitar, chordlib, audio, store, input, pitch, importer, songs, curriculum, ui-*.

## Reused from Keystone Piano (in `src/`, read them)
- `theory.js` -> `PA.theory`: `parsePitch('E2')->40`, `midiToName(40)->'E2'`, `pcOf('F#')`, `pcName`,
  `parseChord(sym)`, `chordNotes(sym,{octave})`, `chordPcs(sym)`, `CHORDS` (qualities list), `detectChord(midis)`,
  `SCALES`, `parseScale('A minor pentatonic')`, `scaleNotes`, `diatonicChords(key)`, `PROGRESSIONS`, `CIRCLE`,
  `INTERVALS`. Chord symbols: root `C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B` + quality suffix
  `'' m dim aug sus2 sus4 5 6 m6 7 maj7 m7 mMaj7 dim7 m7b5 7sus4 add9 madd9 9 maj9 m9 7b9 7#9 11 m11 13 maj13 7#11 6/9`,
  slash chords `G/B`. Scale names: `major, natural minor, harmonic minor, melodic minor, major pentatonic,
  minor pentatonic, blues, dorian, phrygian, lydian, mixolydian, locrian, whole tone, chromatic`.
- `store.js` (localStorage progress), `input.js` (input bus), `ui-core.js` (shell/router/modal/toast/icons),
  `importer.js` (MIDI / MusicXML / audio -> Score), `pitch.js` (piano mic engine, to be adapted for guitar).

## Guitar basics used everywhere

- Strings are numbered like guitarists do: **string 1 = high E (thinnest), string 6 = low E (thickest)**.
- Tuning arrays are written LOW to HIGH (string 6 first): standard = `['E2','A2','D3','G3','B3','E4']`
  = MIDI `[40,45,50,55,59,64]`. `PA.guitar.TUNINGS` holds: standard, dropD, halfDown (Eb), fullDown (D standard),
  dadgad, openG, openD, openE, dropC.
- Frets 0..24. Capo: an integer fret; when a capo is used, fret numbers in tab are written RELATIVE to the capo
  (fret 0 = capo), as guitarists expect. Sounding MIDI = tuning[string] + capo + fret.
- Pitch names are scientific (`C4` = MIDI 60). Guitar sounds an octave lower than written; we always use
  SOUNDING pitch in data (open low E = E2 = 40).

## GTab: tab notation string (songs, lesson exercises)

Whitespace-separated tokens. Bar lines `|` allowed anywhere for readability (ignored by the parser,
but put them in the right places — the renderer uses them).
Token = `NOTES/DUR`
- `NOTES` is one note `S:F` (string:fret, e.g. `3:2` = string 3 fret 2), several notes struck together joined
  with `+` (`6:3+5:2+1:3`), or `r` for a rest.
- `F` may be `x` for a dead (muted, percussive) note: `5:x`.
- Optional note suffixes (in this order, all optional) after the fret:
  - technique letter leading INTO this note from the previous note on the same string:
    `h` hammer-on, `p` pull-off, `s` slide (e.g. `3:4h` = hammer-on from previous note on string 3 to fret 4;
    `2:7s` = slide into fret 7)
  - `b` bend up (a full step) or `b1` (half step), `b3` (one-and-a-half steps), `r` released bend (`b` then back:
    write `2:8b` then `2:8r`), `v` vibrato
  - `@N` left-hand finger number 1-4 (or `@T` thumb), e.g. `2:1@1`
  - `!` accent
- `DUR` is in beats where a quarter note = 1: `4 3 2 1.5 1 0.75 0.5 0.25`. Triplets: `1:3` = one third of a beat.
- Optional strum direction for multi-note tokens: prefix `D` or `U` before the notes: `D6:3+5:2+4:0+3:0+2:0+1:3/1`.
  For strummed chords prefer the chord lane (below) over writing every note.
- Example: `1:0/1 1:1@1/1 1:3@3/1 2:0/1 | 2:1/2 2:3@3/2`
- Parser: `PA.guitar.parseTab(str, tuning, capo) -> { notes:[{t,d,s,f,midi,tech,bend,vib,finger,accent,dir}], totalBeats }`
  (throws `Error` with the token on a bad token).

## Chord lane (songs, strumming lessons)

`'G/4 C/2 D/2 | Em/4 C/4'` — chord symbol / beats. `N.C./4` = no chord. Optional voicing pick: `G@2/4` uses
voicing index 2 from the chord library for that symbol. Parser: `PA.guitar.parseChordLane(str) -> [{t,d,symbol,voicing}]`.

Strum pattern string: 8 slots per 4/4 bar (eighth notes), `D` down, `U` up, `-` no strum, `x` muted chuck
(percussive), e.g. `'D-DU-UDU'`. For 3/4: 6 slots, e.g. `'D-D-D-'`. Sixteenth patterns: 16 slots per bar.
`PA.guitar.strumEvents(chordLane, pattern, timeSig) -> [{t, dir, symbol, mute}]`.

## Song object (`src/songs.js` -> `PA.songs = [...]`)

```
{
  id: 'greensleeves',            // unique, kebab-case
  title: 'Greensleeves', composer: 'Traditional' | 'Keystone original' | 'J. S. Bach',
  level: 1..10, style: 'folk'|'classical'|'blues'|'rock'|'pop'|'children'|'holiday'|'spiritual'|'latin'|'country'|'jazz',
  kind: 'melody' | 'chords' | 'fingerstyle' | 'riff' | 'lead',
  bpm: 90, timeSig: [3,4], key: 'A minor', tuning: 'standard', capo: 0,
  tab: 'GTab ...',               // the notes to play (melody, riff, fingerstyle). Optional for 'chords' songs.
  chords: 'Am/3 | C/3 | ...',    // optional chord lane, same total length as tab (or the whole song for 'chords')
  strum: 'D-DU-UDU',             // optional, for 'chords' songs (one bar pattern, repeated)
  sections: [{ name:'Verse', at: 0 }],   // optional, `at` = beat
  about: 'One or two sentences: origin and what this song teaches.',
  skills: ['open chords','hammer-ons']
}
```
`tab` and `chords` total beats must be equal when both are present and must be whole bars of `timeSig`.
Do not include lyrics unless the song is public domain (lyrics optional; `lyrics: [{t, text}]`).

## Normalized score (`PA.Score`) consumed by the song player

```
{ title, composer, bpm, timeSig, key, tuning:[midi x6], capo, totalBeats,
  notes: [ { t, d, s, f, midi, tech, bend, vib, finger, accent, dir, vel } ],   // sorted by t then string desc
  chords: [ { t, d, symbol, voicing } ],   // may be empty
  strums: [ { t, dir, symbol, mute } ],    // may be empty
  approximate: bool }                      // true for audio imports
```
`PA.guitar.songToScore(song)` builds it. `PA.guitar.assignFrets(midiNotes, {tuning, capo, maxFret}) -> notes with s,f`
turns imported MIDI-only notes into playable tab (dynamic programming over positions minimizing hand movement).

## Chord library (`src/chordlib.js` -> `PA.chordlib`)

Voicing object:
```
{ frets: [-1,3,2,0,1,0],      // low E .. high E; -1 = not played (x), 0 = open
  fingers: [0,3,2,0,1,0],     // 0 = none/open, 1-4 fingers, 5 = thumb
  barre: { fret: 1, from: 6, to: 1, finger: 1 } | null,   // from/to are string numbers (6..1)
  base: 1,                    // lowest fret shown in a 5-fret diagram
  name: 'Open', tags: ['open'|'barre'|'caged-C'|'caged-A'|'caged-G'|'caged-E'|'caged-D'|'jazz'|'power'|'triad'],
  midis: [48,52,55,60,64] }   // sounding notes (standard tuning, no capo), low to high
```
API:
- `PA.chordlib.voicings(symbol, {tuning}) -> [voicing...]` best first (easiest common voicing first;
  for C, G, D, A, E, Am, Em, Dm etc. the standard open shape is first).
- `PA.chordlib.parseFrets('x32010')`, `formatFrets(frets) -> 'x32010'` (frets >= 10 joined with `-`: `'8-10-10-9-8-8'`).
- `PA.chordlib.COMMON` list of chord symbols shown first in the library.
- Works for every root x every quality in `PA.theory.CHORDS` (generated voicings for rare ones).

## Microphone engine (`src/pitch.js` -> `PA.PitchListener`, guitar version)

Same API as the piano version, plus guitar features:
```
const pl = new PA.PitchListener({ onNoteOn(midi, vel){}, onNoteOff(midi){}, onLevel(rms, midiOrNull){},
  onStatus(text){}, onPitch(p){/* tuner: {freq, midi, cents, clarity} or null, ~30/s */},
  onFrame(f){/* chord evidence per hop: {t, rms, onset:bool, chroma:Float32Array(12), sal: per-midi salience} */} });
await pl.start(audioContextOrUndefined);  pl.stop(); pl.running
pl.setSensitivity(0..1); pl.setPolyphonic(bool); pl.setMuted(bool); pl.setTuning(a4)
PA.PitchListener.isSupported()
PA.PitchListener.analyze(float32Frame, sampleRate, opts) -> [{midi,freq,confidence}]   // pure
PA.PitchListener.detectPitch(float32Frame, sampleRate) -> {freq, clarity} | null          // pure, tuner-grade (<1 cent)
PA.PitchListener.scoreChord(frameInfo, expectedMidis, opts) -> { score:0..1, ok:bool, present:[bool per expected],
                                                                  missing:[midi], extra:[pc] }   // pure
pl.chordState(expectedMidis) -> same as scoreChord but over the last ~250 ms after the last strum
```
Guitar range: MIDI 36 (C2, drop C) .. 90.

## Curriculum (`src/curriculum.js` -> `PA.curriculum = { levels:[...], lessons:[...] }`)

Levels 1..10 (10 = Master): `{ level, name, tagline, color:'#hex', skills:[...] }`.
Lessons: `{ id:'l1-01', level, title, summary, minutes, xp, steps:[...] }`, in order, ids unique.

### Step types (the lesson player implements exactly these)
All steps may have `title` and `text` (1-3 short sentences; limited HTML `<b> <i> <br> <kbd>`).

| type | fields | player | graded |
|---|---|---|---|
| `read` | `html` (p,b,i,ul,ol,li,kbd,br,h4), optional `chord:'G'` (diagram) or `voicing:'x32010'`, optional `fretboard:{marks:[{s,f,label}], from:0, to:12}`, optional `tab:'GTab'` | explanation card with optional diagram / fretboard / tab | no |
| `listen` | `tab:'GTab'` and/or `chords:'lane'` + `strum`, `bpm` | demo playback with moving cursor and fretboard lights | no |
| `play` | `tab:'GTab'`, `bpm` | wait mode: each note/chord shown on tab + fretboard; waits until heard (mic) or tapped | yes |
| `chord` | `chord:'G'`, optional `voicing:'320003'` (else library first) | shows diagram; mic checks the strummed chord, per-string feedback | yes |
| `changes` | `sequence:['G','C','D']`, optional `voicings:{G:'320003'}`, `beatsEach:4`, `bpm`, `rounds:2` | chord-change drill: wait mode per chord | yes |
| `strum` | `pattern:'D-DU-UDU'`, `chords:'G/4 C/4'` or `chord:'G'`, `bpm`, `bars:4`, `countIn:4` | backing click; user strums (mic onsets) or taps; scored on timing | yes |
| `rhythm` | `pattern:'1 1 0.5 0.5 2'` (negative = rest), `bpm`, `timeSig`, `countIn` | tap rhythm (space / screen / any sound) | yes |
| `find` | `targets:[{s,f}]` OR `note:'G'` + `strings:[6,5]` + `frets:[0,12]`; `count` | user taps / plays the positions | yes |
| `fretNote` | `strings:[6,5,4,3,2,1]`, `frets:[0,12]`, `count`, `mode:'name'|'play'` | random spot lights up -> pick its name, or a name is shown -> play it | yes |
| `scale` | `scale:'A minor pentatonic'`, `frets:[5,8]` (position box) or `tab:'GTab'` (explicit fingering), `direction:'up'|'updown'`, `bpm` | wait mode note by note, fretboard shows the box | yes |
| `tune` | — | embedded tuner; passes when all 6 strings were in tune (±5 cents) | yes |
| `quiz` | `q`, `options:[..]`, `answer:index`, `explain` | multiple choice | yes |
| `ear` | `mode:'interval'|'quality'|'note'|'progression'`, `items:[...]`, `count` | sound plays, user picks | yes |
| `improv` | `scale:'A minor pentatonic'`, `backing:['Am','G','F','E']`, `bpm`, `bars`, optional `frets:[5,8]` | backing track, scale shown on fretboard, free play | no |
| `song` | `songId` | opens the song in practice | yes |

Interval items: `m2 M2 m3 M3 P4 TT P5 m6 M6 m7 M7 P8`. Quality items: `major minor dim aug sus2 sus4 7 maj7 m7`.
