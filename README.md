# Keystone Guitar

A free guitar learning app that runs in the browser: 10 levels and 113 lessons from holding the guitar to
improvising like a pro, a microphone tuner, chord checking that tells you which string isn't ringing,
32 songs with scrolling tab (traditional, public-domain classics and originals), a chord library with
diagrams, metronome, fretboard trainer, ear training, strum trainer and song import (tab text, chord
sheets, MIDI, MusicXML, or audio transcribed to notes). Progress is saved on your device.

Open the site (GitHub Pages) in Safari or Chrome and allow the microphone so the app can hear your guitar.
The microphone sound is analysed on your device and never recorded or uploaded.

- `index.html` – the whole app (built file)
- `src/` – source files; rebuild with `node build.js`
- `models/basic-pitch/` – Spotify Basic Pitch model (Apache-2.0, see LICENSE) for audio-to-notes import
- `test/` – tests: `node test/guitar.test.js`, `node test/chordlib/chordlib.test.js`, `node test/curriculum/validate.js`,
  `node test/songs/validate.js`, `node test/importer/run.js`, `node test/pitch/smoke.js`, `node test/synth-tuning.test.js`,
  browser tests in `test/ui/` (Playwright)
