// Runs the engine (the same PA.PitchListener code the app uses) over a track, collecting all outputs.
'use strict';
const L = require('./lib');
const PL = L.loadEngine();

function runTrack(track, opts) {
  opts = opts || {};
  const frames = [], pitches = [], events = [], chordAt = [];
  const tr = PL.createTracker(track.sr, Object.assign({
    onFrame: opts.frames ? function (f) { frames.push(f); } : null,
    onPitch: opts.pitch ? function (p, t) { pitches.push({ t, p: p ? { freq: p.freq, midi: p.midi, cents: p.cents, clarity: p.clarity } : null }); } : null
  }, opts.trackerOpts || {}));
  const x = track.x, B = opts.block || 512;
  const queries = (opts.chordQueries || []).slice().sort((a, b) => a.t - b.t);
  let qi = 0;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < x.length; i += B) {
    const ev = tr.process(x.subarray(i, Math.min(x.length, i + B)));
    for (const e of ev) events.push(e);
    const now = Math.min(x.length, i + B) / track.sr;
    while (qi < queries.length && queries[qi].t <= now) { const q = queries[qi++]; chordAt.push({ q, res: tr.chordState(q.expected, q.opts) }); }
  }
  const cpu = Number(process.hrtime.bigint() - t0) / 1e9;
  return { events, frames, pitches, chordAt, cpu, dur: x.length / track.sr, tracker: tr };
}
module.exports = { runTrack, PL };
