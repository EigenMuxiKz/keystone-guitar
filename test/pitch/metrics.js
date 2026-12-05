'use strict';
const L = require('./lib');
const HARM = [12, 19, 24, 28, 31, -12, -19, -24];

// note-on evaluation. ref: [{t, midi}], det: [{time, midi}] (type 'on')
function scoreNotes(track, events, o) {
  o = o || {};
  const tolPre = 0.03, tolPost = o.tolPost || 0.25;
  const det = events.filter(e => e.type === 'on').map(e => ({ t: e.time, midi: e.midi, used: false }));
  const ref = track.notes;
  const res = { n: ref.length, tp: 0, fp: 0, lat: [], harm: 0, ghost: 0, symp: 0, double: 0, oct: 0, missed: [], fps: [], legN: 0, legTp: 0, reN: 0, reTp: 0 };
  ref.forEach(r => {
    let best = null;
    for (const d of det) if (!d.used && d.midi === r.midi && d.t >= r.t - tolPre && d.t <= r.t + tolPost) { best = d; break; }
    if (r.legato) res.legN++; if (r.restrike) res.reN++;
    if (best) { best.used = true; res.tp++; res.lat.push(best.t - r.t); if (r.legato) res.legTp++; if (r.restrike) res.reTp++; }
    else res.missed.push(r);
  });
  for (const d of det) {
    if (d.used) continue;
    if ((track.dontCare || []).some(c => c.midi === d.midi && d.t >= c.t - 0.03 && d.t <= c.t1 + 0.1)) continue;
    res.fp++;
    // classify
    const near = ref.filter(r => d.t >= r.t - 0.05 && d.t <= (r.off || r.t + 1.5) + 0.1);
    let kind = 'ghost';
    if (near.some(r => r.midi === d.midi)) kind = 'double';
    else if ((track.symp || []).some(s => s.midi === d.midi && d.t >= s.t - 0.05 && d.t <= s.t + 2)) kind = 'symp';
    else if (near.some(r => HARM.includes(d.midi - r.midi))) kind = 'harm';
    res[kind]++;
    if (near.some(r => [12, 24, -12, -24].includes(d.midi - r.midi)) && !near.some(r => r.midi === d.midi)) res.oct++;
    res.fps.push({ t: +d.t.toFixed(3), midi: d.midi, kind });
  }
  return res;
}
function sumNotes(list) {
  const s = { n: 0, tp: 0, fp: 0, lat: [], harm: 0, ghost: 0, symp: 0, double: 0, oct: 0, legN: 0, legTp: 0, reN: 0, reTp: 0 };
  for (const r of list) { for (const k in s) if (k === 'lat') s.lat.push(...r.lat); else s[k] += r[k]; }
  s.P = s.tp / Math.max(1, s.tp + s.fp); s.R = s.tp / Math.max(1, s.n); s.F = 2 * s.P * s.R / Math.max(1e-9, s.P + s.R);
  s.latMed = L.median(s.lat) * 1000; s.lat90 = L.pct(s.lat, 0.9) * 1000;
  return s;
}
function fmtNotes(s) {
  return `n=${s.n} P=${(100 * s.P).toFixed(1)} R=${(100 * s.R).toFixed(1)} F=${(100 * s.F).toFixed(1)} lat med=${s.latMed.toFixed(0)}ms p90=${s.lat90.toFixed(0)}ms` +
    ` fp: harm=${s.harm} ghost=${s.ghost} symp=${s.symp} double=${s.double} octave=${s.oct}` + (s.reN ? ` restrike R=${(100 * s.reTp / s.reN).toFixed(1)}%` : '') + (s.legN ? ` legato R=${(100 * s.legTp / s.legN).toFixed(1)}%` : '');
}

// onset evaluation (+-50 ms), detections = frames with onset:true
function scoreOnsets(ref, det, tol) {
  tol = tol || 0.05;
  const used = new Array(det.length).fill(false);
  let tp = 0; const dev = [];
  for (const r of ref) {
    let bi = -1, bd = 1e9;
    for (let i = 0; i < det.length; i++) { if (used[i]) continue; const d = Math.abs(det[i] - r.t); if (d <= tol && d < bd) { bd = d; bi = i; } }
    if (bi >= 0) { used[bi] = true; tp++; dev.push(det[bi] - r.t); }
  }
  // double triggers: unmatched detections within 120 ms after a matched one
  let dbl = 0; for (let i = 0; i < det.length; i++) if (!used[i] && det.some((t, j) => used[j] && det[i] - t > 0 && det[i] - t < 0.12)) dbl++;
  return { n: ref.length, det: det.length, tp, fp: det.length - tp, dbl, dev, upN: ref.filter(r => r.dir === 'U').length };
}
module.exports = { scoreNotes, sumNotes, fmtNotes, scoreOnsets };
