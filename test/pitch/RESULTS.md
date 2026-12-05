# Keystone Guitar - microphone engine: measured results

Engine: `src/pitch.js` (`PA.PitchListener`), exactly the code that runs in the browser (the tests drive
`PitchListener.createTracker` / the internal `Tracker` with 512-sample blocks, as the AudioWorklet delivers them).

## How it was measured

* **Material** (`test/pitch/datasets.js`, generated deterministically from seeds):
  * real guitar notes: 12 multisampled sets (FluidR3 / MusyngKite / FatBoy SoundFonts: nylon, steel, clean electric;
    tonejs-instruments recordings: acoustic, electric, nylon), downloaded and decoded by `node test/pitch/prep.js`
    (into `test/data/`, git-ignored);
  * physically modelled strings (`test/pitch/synth.js`: extended Karplus-Strong with two polarisations, pitch glide,
    pluck position, body modes; used for legato: hammer-ons, pull-offs, slides change the string length while it rings);
  * single notes E2..E6 (with a sympathetic open string at -28..-38 dB in half of them), picked melodies in a fret box
    with re-strikes (25 %) and ringing notes, legato phrases, 34 chord shapes strummed down/up with realistic string
    spread, one weak inner string (-6..-10 dB), one dead string, 30 near-miss pairs, strumming patterns
    (soft up-strums on 3-4 strings), and non-guitar sounds (silence, noise, synthetic speech, clicks, knocks).
* **Recording conditions**, each at a random level between -32 and -8 dBFS peak, 48 or 44.1 kHz:
  `clean` (mic self-noise -75 dBFS), `noise` (pink/white noise at 18-26 dB SNR), `room` (reverb RT60 0.35-0.8 s,
  25-60 % wet), `ipad` (44.1 kHz, built-in-mic style high-pass at 160 + 100 Hz, 32 dB SNR).
* **Held-out split.** `dev` (8 sample sets + 3 synthetic guitars) was used for all tuning. `test` (4 other sample sets:
  MusyngKite steel, MusyngKite clean electric, FatBoy steel, tonejs acoustic + 3 other synthetic guitar bodies/seeds,
  other random seeds) was only run for this report.
* Scoring: `test/pitch/metrics.js`. A note is detected when a note-on with the right MIDI number arrives between
  30 ms before and 250 ms after the pluck; latency = note-on time minus pluck time. Octave errors = note-ons an octave
  or two octaves away from a sounding note. Tuner: median reading 0.3-1.4 s after the pluck vs. a 2^19-point FFT
  reference of the clean note (amplitude-weighted partials 1-4, so inharmonicity counts against us).
  Chords: `chordState(expected)` asked 300 ms after the strum began. Strums: detected onsets within 50 ms of the first
  string of each strum.

## Summary (held-out `test` split, all four conditions)

| what | result |
|---|---|
| single notes | precision 95.5 %, recall 100 %, F 97.7 %, octave errors 0.68 % of notes |
| note-on latency after the pluck | median 63 ms (p90 94 ms); melodies median 76 ms |
| picked melodies | F 89.1 % (re-strike recall 73.9 %); dev split F 93.2 % |
| legato (hammer-on, pull-off, slide) | F 98.2 %, legato notes found 96.2 % |
| tuner, open strings | mean error of the median reading 0.37-1.10 cents, p90 0.9-2.0 cents except A2 (one sample set reads 6.5 cents sharp of the reference in every condition), **0 octave errors** on all six strings |
| tuner, steady tones | worst reading 0.32 cents (median 0.04) |
| chords: correct strum accepted | 92.9 % (one weak inner string: 93.6 %); dev 96.5 % / 95.8 % |
| chords: core near misses (G/Em, Am/C, D/Dm, A/Am, E/Em, both ways) | **0 / 280 falsely accepted** (dev 0 / 440) |
| chords: other near misses (7ths, sus, add9, Fmaj7, E5, ...) | 2.4 % falsely accepted (dev 3.8 %) |
| chords on silence / noise / speech / clicks / knocks | 0 false accepts (0 / 924) |
| strum onsets | F 95.8 % (P 96.4 %, R 95.1 %), 1 double trigger in 1296 strums, up-strums 86.8 %, timing median 3 ms |
| CPU | ~2.9 % of one core in Node on this machine, everything enabled |

Before this work (checkpoint engine, `dev`, clean): single-note latency median 81 ms, melody re-strike recall
84 %, no chord check, no strum detector.

## Full results

### Split: dev  (sources: FluidR3_GM_acoustic_guitar_nylon, FluidR3_GM_acoustic_guitar_steel, FluidR3_GM_electric_guitar_clean, MusyngKite_acoustic_guitar_nylon, FatBoy_acoustic_guitar_nylon, FatBoy_electric_guitar_clean, tonejs_guitar-nylon, tonejs_guitar-electric, synth1, synth2, synth3)

#### Note detection (note-on events; hit = right MIDI note within -30..+250 ms of the pluck)

| material | condition | notes | precision | recall | F | latency median | latency p90 | octave errors / note | re-strike recall | legato recall |
|---|---|---|---|---|---|---|---|---|---|---|
| single | clean | 533 | 99.6% | 100.0% | 99.8% | 60 ms | 87 ms | 0.19% | - | - |
| single | noise | 533 | 99.1% | 100.0% | 99.5% | 59 ms | 84 ms | 0.00% | - | - |
| single | room | 533 | 97.1% | 99.4% | 98.2% | 63 ms | 98 ms | 0.75% | - | - |
| single | ipad | 533 | 98.2% | 100.0% | 99.1% | 64 ms | 89 ms | 0.19% | - | - |
| **single** | **all** | 2132 | **98.5%** | **99.9%** | **99.2%** | **62 ms** | 89 ms | 0.28% | - | - |
| melody | clean | 528 | 95.4% | 93.9% | 94.7% | 70 ms | 94 ms | 0.95% | 86.3% | - |
| melody | noise | 528 | 93.8% | 91.5% | 92.6% | 71 ms | 92 ms | 1.52% | 78.8% | - |
| melody | room | 528 | 93.4% | 91.5% | 92.4% | 73 ms | 118 ms | 0.95% | 81.4% | - |
| melody | ipad | 528 | 93.0% | 92.8% | 92.9% | 75 ms | 94 ms | 1.14% | 83.6% | - |
| **melody** | **all** | 2112 | **93.9%** | **92.4%** | **93.2%** | **72 ms** | 96 ms | 1.14% | 82.4% | - |
| legato | clean | 240 | 100.0% | 98.8% | 99.4% | 66 ms | 85 ms | 0.00% | - | 98.1% |
| legato | noise | 239 | 100.0% | 97.9% | 98.9% | 64 ms | 83 ms | 0.00% | - | 96.9% |
| legato | room | 254 | 98.0% | 98.0% | 98.0% | 74 ms | 102 ms | 0.39% | - | 97.1% |
| legato | ipad | 244 | 99.6% | 97.1% | 98.3% | 70 ms | 92 ms | 0.00% | - | 95.8% |
| **legato** | **all** | 977 | **99.4%** | **98.0%** | **98.7%** | **68 ms** | 92 ms | 0.10% | - | 96.9% |

#### Tuner (plucked notes, readings 0.3-1.4 s after the pluck vs. a high-resolution reference of the clean note)

| string | mean abs. error of the median reading | p90 | max | reading jitter p90 | octave errors | coverage |
|---|---|---|---|---|---|---|
| E2 (6th open) | 0.69 c | 1.84 c | 2.02 c | 2.83 c | 0/1444 (0.00%) | 100.0% |
| A2 (5th open) | 0.69 c | 1.31 c | 7.66 c | 1.99 c | 0/1464 (0.00%) | 100.0% |
| D3 (4th open) | 0.39 c | 1.30 c | 2.09 c | 0.88 c | 0/1448 (0.00%) | 100.0% |
| G3 (3rd open) | 0.20 c | 0.50 c | 0.74 c | 0.94 c | 0/1470 (0.00%) | 99.9% |
| B3 (2nd open) | 0.33 c | 1.11 c | 2.28 c | 0.79 c | 0/1412 (0.00%) | 98.3% |
| E4 (1st open) | 0.32 c | 0.88 c | 2.79 c | 1.08 c | 0/1396 (0.00%) | 96.4% |
| fretted notes 43-86 | 0.44 c | 1.07 c | 8.17 c | 1.29 c | 0/14259 (0.00%) | 90.7% |
| C2/D2 (drop tunings) | 0.70 c | 2.06 c | 3.36 c | 3.05 c | 11/2916 (0.38%) | 100.0% |

Steady synthetic tones (exact frequency, 30 dB SNR, 120 tones): worst reading per tone median 0.034 c, p90 0.174 c, max 0.290 c.

#### Chord check (`chordState` 300 ms after the strum)

| condition | correct accepted | one weak inner string accepted | near-miss falsely accepted: core pairs | other near misses | inversion G/B for G | dead string reported missing |
|---|---|---|---|---|---|---|
| clean | 97.9% | 98.7% | 0.0% (0/110) | 1.9% | 90.9% | 55.1% |
| noise | 97.6% | 97.1% | 0.0% (0/110) | 1.4% | 100.0% | 49.7% |
| room | 92.0% | 88.8% | 0.0% (0/110) | 8.6% | 100.0% | 49.5% |
| ipad | 98.7% | 98.7% | 0.0% (0/110) | 3.3% | 100.0% | 48.1% |
| **all** | **96.5%** (n=1496) | **95.8%** | **0.0%** (0/440) | **3.8%** (n=836) | 97.7% | 50.6% |

#### Strum onsets (`onFrame().onset`, hit = within 50 ms of the first string)

| condition | strums | precision | recall | F | double triggers | up-strum recall | timing median |
|---|---|---|---|---|---|---|---|
| clean | 468 | 98.4% | 94.4% | 96.4% | 6 | 82.6% | 2 ms |
| noise | 476 | 93.2% | 86.1% | 89.5% | 0 | 64.3% | 3 ms |
| room | 500 | 98.7% | 93.6% | 96.1% | 0 | 84.2% | 1 ms |
| ipad | 528 | 98.2% | 92.2% | 95.1% | 0 | 78.3% | 3 ms |
| **all** | 1972 | **97.2%** | **91.6%** | **94.3%** | 6 | 77.4% | 2 ms |

#### Non-guitar sounds (6 x 6 s each)

| sound | note-ons / min | strum onsets / min | chord false accepts |
|---|---|---|---|
| silence | 0.0 | 0.0 | 0/132 |
| white | 0.0 | 8.3 | 0/132 |
| pink | 0.0 | 6.7 | 0/132 |
| speech | 423.3 | 190.0 | 0/132 |
| speech-low | 396.7 | 196.7 | 0/132 |
| clicks | 0.0 | 110.0 | 0/132 |
| knocks | 21.7 | 90.0 | 0/132 |

CPU (Node, this machine, one core): 3.08% of real time over 19554 s of audio (tracker with tuner, frames and chord queries enabled).

### Split: test  (sources: MusyngKite_acoustic_guitar_steel, MusyngKite_electric_guitar_clean, FatBoy_acoustic_guitar_steel, tonejs_guitar-acoustic, synth101, synth102, synth103)

#### Note detection (note-on events; hit = right MIDI note within -30..+250 ms of the pluck)

| material | condition | notes | precision | recall | F | latency median | latency p90 | octave errors / note | re-strike recall | legato recall |
|---|---|---|---|---|---|---|---|---|---|---|
| single | clean | 331 | 95.9% | 100.0% | 97.9% | 62 ms | 92 ms | 0.60% | - | - |
| single | noise | 331 | 95.1% | 100.0% | 97.5% | 61 ms | 90 ms | 0.60% | - | - |
| single | room | 331 | 94.3% | 100.0% | 97.1% | 64 ms | 97 ms | 0.60% | - | - |
| single | ipad | 331 | 96.5% | 100.0% | 98.2% | 65 ms | 95 ms | 0.91% | - | - |
| **single** | **all** | 1324 | **95.5%** | **100.0%** | **97.7%** | **63 ms** | 94 ms | 0.68% | - | - |
| melody | clean | 336 | 86.5% | 89.9% | 88.2% | 74 ms | 102 ms | 2.68% | 75.3% | - |
| melody | noise | 336 | 89.6% | 92.6% | 91.1% | 76 ms | 109 ms | 2.38% | 79.5% | - |
| melody | room | 336 | 85.7% | 87.5% | 86.6% | 78 ms | 124 ms | 2.08% | 69.1% | - |
| melody | ipad | 336 | 89.7% | 91.1% | 90.4% | 79 ms | 112 ms | 1.19% | 72.4% | - |
| **melody** | **all** | 1344 | **87.9%** | **90.3%** | **89.1%** | **76 ms** | 112 ms | 2.08% | 73.9% | - |
| legato | clean | 245 | 99.6% | 96.7% | 98.1% | 63 ms | 83 ms | 0.00% | - | 95.1% |
| legato | noise | 246 | 98.8% | 99.2% | 99.0% | 67 ms | 91 ms | 0.00% | - | 98.8% |
| legato | room | 251 | 98.0% | 96.8% | 97.4% | 74 ms | 104 ms | 0.80% | - | 95.2% |
| legato | ipad | 255 | 99.6% | 97.3% | 98.4% | 72 ms | 95 ms | 0.00% | - | 95.9% |
| **legato** | **all** | 997 | **99.0%** | **97.5%** | **98.2%** | **69 ms** | 91 ms | 0.20% | - | 96.2% |

#### Tuner (plucked notes, readings 0.3-1.4 s after the pluck vs. a high-resolution reference of the clean note)

| string | mean abs. error of the median reading | p90 | max | reading jitter p90 | octave errors | coverage |
|---|---|---|---|---|---|---|
| E2 (6th open) | 0.38 c | 1.14 c | 1.30 c | 2.45 c | 0/932 (0.00%) | 100.0% |
| A2 (5th open) | 1.10 c | 6.52 c | 7.28 c | 4.46 c | 0/924 (0.00%) | 100.0% |
| D3 (4th open) | 0.51 c | 2.02 c | 2.33 c | 2.15 c | 0/928 (0.00%) | 100.0% |
| G3 (3rd open) | 0.57 c | 1.88 c | 2.92 c | 3.95 c | 0/921 (0.00%) | 99.3% |
| B3 (2nd open) | 0.64 c | 1.72 c | 5.53 c | 2.26 c | 0/914 (0.00%) | 98.1% |
| E4 (1st open) | 0.37 c | 0.90 c | 2.21 c | 2.99 c | 0/882 (0.00%) | 95.7% |
| fretted notes 43-86 | 0.70 c | 1.35 c | 15.47 c | 2.09 c | 15/8829 (0.17%) | 88.6% |
| C2/D2 (drop tunings) | 0.40 c | 0.93 c | 2.12 c | 3.45 c | 0/1860 (0.00%) | 100.0% |

Steady synthetic tones (exact frequency, 30 dB SNR, 120 tones): worst reading per tone median 0.041 c, p90 0.184 c, max 0.319 c.

#### Chord check (`chordState` 300 ms after the strum)

| condition | correct accepted | one weak inner string accepted | near-miss falsely accepted: core pairs | other near misses | inversion G/B for G | dead string reported missing |
|---|---|---|---|---|---|---|
| clean | 92.0% | 92.4% | 0.0% (0/70) | 0.8% | 85.7% | 52.9% |
| noise | 92.4% | 96.2% | 0.0% (0/70) | 1.5% | 85.7% | 52.9% |
| room | 89.5% | 90.3% | 0.0% (0/70) | 6.0% | 71.4% | 48.7% |
| ipad | 97.5% | 95.4% | 0.0% (0/70) | 1.5% | 100.0% | 53.8% |
| **all** | **92.9%** (n=952) | **93.6%** | **0.0%** (0/280) | **2.4%** (n=532) | 85.7% | 52.1% |

#### Strum onsets (`onFrame().onset`, hit = within 50 ms of the first string)

| condition | strums | precision | recall | F | double triggers | up-strum recall | timing median |
|---|---|---|---|---|---|---|---|
| clean | 328 | 95.5% | 98.2% | 96.8% | 0 | 94.8% | 2 ms |
| noise | 332 | 95.0% | 92.2% | 93.6% | 0 | 80.9% | 3 ms |
| room | 308 | 98.3% | 92.2% | 95.1% | 0 | 77.0% | 3 ms |
| ipad | 328 | 97.0% | 97.9% | 97.4% | 1 | 94.0% | 3 ms |
| **all** | 1296 | **96.4%** | **95.1%** | **95.8%** | 1 | 86.8% | 3 ms |

#### Non-guitar sounds (6 x 6 s each)

| sound | note-ons / min | strum onsets / min | chord false accepts |
|---|---|---|---|
| silence | 0.0 | 0.0 | 0/132 |
| white | 0.0 | 6.7 | 0/132 |
| pink | 0.0 | 6.7 | 0/132 |
| speech | 405.0 | 193.3 | 0/132 |
| speech-low | 356.7 | 206.7 | 0/132 |
| clicks | 0.0 | 103.3 | 0/132 |
| knocks | 20.0 | 96.7 | 0/132 |

CPU (Node, this machine, one core): 3.11% of real time over 12877 s of audio (tracker with tuner, frames and chord queries enabled).

## Known limits

* **Speech and singing are pitched sounds**: the note engine reports them as notes (~400-590 note-ons per minute of
  continuous synthetic speech; a pitch-glide guard removes about a quarter). The chord check rejects speech completely.
  Clicks and knocks trigger strum onsets (they are attacks); a metronome played through the speaker should be muted
  with `setMuted(true)` or ignored by time.
* **Re-strikes of a ringing note without a pick transient** (a softer re-pluck while the string still rings loudly)
  are missed 15-25 % of the time.
* **Room reverb** is the hardest condition for the chord check (92 % correct accepted on `dev`, 89.5 % on `test`) and
  for "other" near misses (6-9 % falsely accepted). Wrong *notes* a teacher would flag (core pairs) were never accepted.
* **What the chord check cannot hear**: a missing note whose pitch is an overtone of a played note (G/B vs G, the
  octave of the root, the fifth on top) is reported present; a dead string is reported missing about half the time.
  `G/B` played for `G` is accepted (it is the same chord without the bass).
* **Latency**: median 60-75 ms, but p90 is 90-115 ms (low strings need more periods; melodies over ringing notes).
* **Tuner**: low drop-tuned strings (C2, D2) on the iPad-style filter can show a short octave-up reading late in the
  decay (0.4 % of readings on `dev`). Two A2 samples disagree with the reference by 6.5-7.7 cents (MusyngKite
  electric in every condition, FatBoy nylon under reverb): where partials are noticeably inharmonic, "the" pitch of
  a string depends on which partials one weighs; the tuner follows the lowest partials, as the ear does for low notes.
* Real recordings of a student playing a real guitar into an iPad were not available; the conditions above are
  simulations of that.

## Commands

```
node test/pitch/prep.js            # once: download + decode the guitar samples into test/data/ (curl + ffmpeg)
node test/pitch/smoke.js           # < 60 s regression test (exit 1 on regression); works without test/data too
node test/pitch/report.js dev      # full tables (this file), ~5 min on 4 cores; 'test' for the held-out split
node test/pitch/eval.js dev notes --cond=room --verbose      # one area / condition, with per-track misses
sh test/pitch/par.sh dev chords    # one area, four conditions in parallel
PRM=fast2:4,cExtra:20 node test/pitch/eval.js dev notes      # try engine parameters (PitchListener._internals.PRM)
node test/pitch/diag.js FluidR3_GM_acoustic_guitar_steel 40 ipad   # hop-by-hop view of one note
```
