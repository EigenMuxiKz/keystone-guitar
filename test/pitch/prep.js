// Prepare test audio: download openly licensed guitar note samples and decode them to raw float32.
//   node test/pitch/prep.js            (needs curl + ffmpeg; output in test/data/, git-ignored)
// Sources:
//   - gleitz/midi-js-soundfonts (FluidR3_GM [MIT], MusyngKite [CC-BY-SA 3.0], FatBoy [CC-BY-SA 4.0]):
//     acoustic_guitar_nylon, acoustic_guitar_steel, electric_guitar_clean (multisampled SoundFonts)
//   - nbrosowsky/tonejs-instruments (CC-BY 3.0): guitar-acoustic, guitar-electric, guitar-nylon (real recordings)
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const DATA = path.join(__dirname, '..', 'data');
const SF = path.join(DATA, 'sf'), TJ = path.join(DATA, 'tonejs'), OUT = path.join(DATA, 'notes');
const SF_SETS = ['FluidR3_GM', 'MusyngKite', 'FatBoy'], SF_INST = ['acoustic_guitar_nylon', 'acoustic_guitar_steel', 'electric_guitar_clean'];
const TJ_INST = ['guitar-acoustic', 'guitar-electric', 'guitar-nylon'];
const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function nameToMidi(n) { const m = /^([A-G])(b|s|#)?(-?\d)$/.exec(n); if (!m) return null; return 12 * (+m[3] + 1) + PCS[m[1]] + (m[2] === 'b' ? -1 : m[2] ? 1 : 0); }
function sh(cmd) { return cp.execSync(cmd, { stdio: ['ignore', 'pipe', 'inherit'] }); }
function decode(buf, sr) {
  return cp.execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', String(sr), 'pipe:1'], { input: buf, maxBuffer: 1 << 28 });
}
fs.mkdirSync(SF, { recursive: true }); fs.mkdirSync(TJ, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
// download
for (const s of SF_SETS) for (const i of SF_INST) {
  const f = path.join(SF, `${s}_${i}.js`);
  if (!fs.existsSync(f)) { console.log('get', f); sh(`curl -sS -f -o "${f}" https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/${s}/${i}-mp3.js`); }
}
for (const i of TJ_INST) {
  const d = path.join(TJ, i); fs.mkdirSync(d, { recursive: true });
  if (fs.readdirSync(d).length) continue;
  for (let o = 1; o <= 6; o++) for (const n of ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B']) {
    const f = path.join(d, `${n}${o}.mp3`), url = `https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples/${i}/${n}${o}.mp3`;
    try { sh(`curl -sS -f -o "${f}" ${url} 2>/dev/null`); } catch (e) { /* not in this set */ }
  }
}
// decode to test/data/notes/<set>/<midi>_<sr>.f32
const manifest = {};
function save(set, midi, mp3) {
  const d = path.join(OUT, set); fs.mkdirSync(d, { recursive: true });
  for (const sr of [48000, 44100]) {
    const f = path.join(d, `${midi}_${sr}.f32`);
    if (!fs.existsSync(f)) fs.writeFileSync(f, decode(mp3, sr));
  }
  (manifest[set] = manifest[set] || []).push(midi);
}
for (const s of SF_SETS) for (const i of SF_INST) {
  const txt = fs.readFileSync(path.join(SF, `${s}_${i}.js`), 'utf8'), re = /"([A-G]b?\d)":\s*"data:audio\/mp3;base64,([^"]+)"/g;
  let m; while ((m = re.exec(txt))) {
    const midi = nameToMidi(m[1]); if (midi < 34 || midi > 92) continue;
    save(`${s}_${i}`, midi, Buffer.from(m[2], 'base64'));
  }
  console.log('decoded', s, i);
}
for (const i of TJ_INST) {
  for (const f of fs.readdirSync(path.join(TJ, i))) {
    const midi = nameToMidi(f.replace('.mp3', '')); if (midi == null || midi < 34 || midi > 92) continue;
    save(`tonejs_${i}`, midi, fs.readFileSync(path.join(TJ, i, f)));
  }
  console.log('decoded tonejs', i);
}
for (const k in manifest) manifest[k].sort((a, b) => a - b);
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
console.log('sets:', Object.keys(manifest).map(k => k + ':' + manifest[k].length).join(' '));
