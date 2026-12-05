// The app's plucked-string synth must be in tune: render notes with the real render() and measure them with the tuner.
const fs = require('fs'), path = require('path'), assert = require('assert');
const PA = require('./load')(['theory.js', 'pitch.js']);
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'audio.js'), 'utf8');
const body = src.slice(src.indexOf('  function render(midi, bright) {'), src.indexOf('  /* play one string.'));
const sr = 48000, store = {};
const ctx = { sampleRate: sr, createBuffer: (c, len) => { const d = new Float32Array(len); return { copyToChannel: x => d.set(x), getChannelData: () => d, data: d }; } };
const render = new Function('ctx', 'cache', 'freq', body + '; return render;')(ctx, store, m => 440 * Math.pow(2, (m - 69) / 12));
let worst = 0;
for (const m of [40, 45, 50, 55, 59, 64, 69, 76, 84]) for (const br of [0, 0.5, 1]) {
  const d = render(m, br).data;
  const frame = d.subarray(Math.floor(sr * 0.25), Math.floor(sr * 0.25) + 4096);
  const p = PA.PitchListener.detectPitch(frame, sr);
  const cents = 1200 * Math.log2(p.freq / (440 * Math.pow(2, (m - 69) / 12)));
  worst = Math.max(worst, Math.abs(cents));
  assert.ok(Math.abs(cents) < 3, `midi ${m} bright ${br}: ${cents.toFixed(2)} cents`);
}
console.log('synth tuning OK, worst', worst.toFixed(2), 'cents');
