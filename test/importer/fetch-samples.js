// Downloads real guitar note recordings for the optional audio-transcription tests:
//   node test/importer/fetch-samples.js
// Source: nbrosowsky/tonejs-instruments (samples CC-BY 3.0), WAV files. They are saved in test/importer/data/samples/
// (*.wav is git-ignored) and are only used to measure transcription accuracy locally; nothing is shipped with the app.
const fs = require('fs'), path = require('path'), https = require('https');
const BASE = 'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples/';
const SETS = {
  'guitar-acoustic': 'F4 Fs2 Fs3 Fs4 G2 G3 G4 Gs2 Gs3 Gs4 A2 A3 A4 As2 As3 As4 B2 B3 B4 C3 C4 C5 Cs3 Cs4 Cs5 D2 D3 D4 D5 Ds2 Ds3 E2 E3 E4 F2 F3',
  'guitar-nylon': 'Fs2 Fs3 Fs4 Fs5 G3 Gs2 Gs4 Gs5 A2 A3 A4 A5 As5 B1 B2 B3 B4 Cs3 Cs4 Cs5 D2 D3 D5 Ds4 E2 E3 E4 E5',
  'guitar-electric': 'Ds3 Ds4 Ds5 E2 Fs2 Fs3 Fs4 Fs5 A2 A3 A4 A5 C3 C4 C5 C6 Cs2'
};
const OUT = path.join(__dirname, 'data', 'samples');
function get(url) {
  return new Promise((res, rej) => https.get(url, r => {
    if (r.statusCode !== 200) { r.resume(); rej(new Error(r.statusCode + ' ' + url)); return; }
    const chunks = []; r.on('data', c => chunks.push(c)); r.on('end', () => res(Buffer.concat(chunks)));
  }).on('error', rej));
}
(async () => {
  let n = 0;
  for (const inst of Object.keys(SETS)) {
    const dir = path.join(OUT, inst);
    fs.mkdirSync(dir, { recursive: true });
    for (const name of SETS[inst].split(' ')) {
      const file = path.join(dir, name + '.wav');
      if (fs.existsSync(file)) continue;
      try { fs.writeFileSync(file, await get(BASE + inst + '/' + name + '.wav')); n++; } catch (e) { console.log('skip', inst, name, e.message); }
    }
  }
  console.log('downloaded', n, 'files into', OUT);
})();
