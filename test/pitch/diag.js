// Per-hop diagnostics for one note or a short track:  node test/pitch/diag.js <set|synthN> <midi[,midi..]> [cond] [hops]
'use strict';
const L = require('./lib'), D = require('./datasets');
const PL = L.loadEngine();
const [set, mids, cond, hops] = process.argv.slice(2);
const r = L.rng(5), sr = 48000;
const src = /^synth\d+$/.test(set) ? { synth: +set.slice(5) } : { set };
const ms = mids.split(',').map(Number);
const x = new Float32Array(Math.floor(2.2 * sr));
ms.forEach((m, k) => L.mixInto(x, D.note(src, m, sr, r, { dur: 1.5 }), Math.floor((0.3 + 0.015 * k) * sr), 0.5));
const y = D.applyCond(x, sr, cond || 'clean', r);
const tr = PL._internals.Tracker ? new PL._internals.Tracker(sr, {}) : null;
const ev = [];
const B = 512; let lastT = -1;
for (let i = 0; i < y.length; i += B) {
  const e = tr.process(y.subarray(i, i + B));
  ev.push(...e);
  const an = tr.an, t = tr.time();
  if (t < 0.28 || t > 0.3 + (hops ? +hops : 15) * 0.0107 + 0.05) continue;
  const sel = []; for (let k = 0; k < an.nSel; k++) sel.push(an.sel[k] + ':' + an.selS[k].toFixed(3));
  console.log(t.toFixed(3), 'since', tr.frame - tr.lastOnset, 'od', (tr.od || 0).toFixed(1), 'sel', sel.join(' '), e.map(q => q.type + q.midi).join(' '));
}
console.log('events', ev.map(e => e.type + e.midi + '@' + e.time.toFixed(3)).join(' '));
