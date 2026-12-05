/* Print every song as note names with rhythm, bar by bar, for proof-reading against the known tunes.
 *   node test/songs/melodies.js            all songs (top voice = highest note of each onset; chords in [ ])
 *   node test/songs/melodies.js greensleeves --all   one song, every note of every onset
 * Durations: w=4 h.=3 h=2 q.=1.5 q=1 e.=0.75 e=0.5 s=0.25 t=1/3 (triplet eighth) T=2/3 */
const PA = require('../load')(['theory.js', 'guitar.js', 'songs.js']);
const G = PA.guitar, T = PA.theory;
const args = process.argv.slice(2), only = args.filter(a => !a.startsWith('-')), all = args.includes('--all');
const DN = { 4: 'w', 3: 'h.', 2: 'h', 1.5: 'q.', 1: 'q', 0.75: 'e.', 0.5: 'e', 0.25: 's', 2.5: 'h+e', 3.5: 'h.+e' };
function dn(d) {
  const r = Math.round(d * 1e4) / 1e4;
  if (DN[r]) return DN[r];
  if (Math.abs(d - 1 / 3) < 1e-4) return 't'; if (Math.abs(d - 2 / 3) < 1e-4) return 'T';
  return String(r);
}
function nm(m, key) { return T.midiToName(m, /b|F major|minor \(blues\)/.test(key || '') && /b/.test(key)); }
PA.songs.filter(s => !only.length || only.indexOf(s.id) >= 0).forEach(s => {
  const bar = s.timeSig[0] * 4 / s.timeSig[1];
  console.log('\n== ' + s.title + ' [' + s.id + '] L' + s.level + ' ' + s.kind + ' ' + s.timeSig.join('/') + ' ' + s.key + (s.capo ? ' capo ' + s.capo : ''));
  const lane = s.chords ? G.parseChordLane(s.chords) : [];
  if (!s.tab) {
    const out = []; let cur = 0, line = [];
    lane.forEach(c => { const b = Math.floor(c.t / bar + 1e-6); if (b !== cur) { out.push(line.join(' ')); line = []; cur = b; } line.push((c.symbol || 'N.C.') + (Math.abs(c.d - bar) > 1e-6 ? '(' + c.d + ')' : '')); });
    out.push(line.join(' '));
    console.log('  chords: | ' + out.join(' | ') + ' |   strum ' + s.strum);
    return;
  }
  const tab = G.parseTab(s.tab, s.tuning, s.capo);
  const groups = new Map();
  tab.notes.forEach(n => { const k = Math.round(n.t * 1e4) / 1e4; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); });
  const times = [...groups.keys()].sort((a, b) => a - b);
  const nb = Math.round(tab.totalBeats / bar);
  for (let b = 0; b < nb; b++) {
    const t0 = b * bar, t1 = t0 + bar, toks = [];
    // rests: gaps between onsets
    let cursor = t0;
    times.filter(t => t >= t0 - 1e-6 && t < t1 - 1e-6).forEach((t, i, arr) => {
      if (t - cursor > 1e-4) toks.push('r' + dn(t - cursor));
      const ns = groups.get(t).filter(n => n.midi !== null).sort((a, b) => b.midi - a.midi);
      const next = i + 1 < arr.length ? arr[i + 1] : Math.min(t1, t + ns.reduce((a, n) => Math.max(a, n.d), 0));
      const d = groups.get(t)[0].d;
      const tech = ns[0] ? (ns[0].tech ? ns[0].tech : '') + (ns[0].bend ? 'b' + ns[0].bend : '') + (ns[0].release ? 'r' : '') + (ns[0].vib ? '~' : '') : '';
      const label = !ns.length ? 'x' : all ? ns.map(n => nm(n.midi, s.key)).join('+') : nm(ns[0].midi, s.key) + (ns.length > 1 ? '·' : '');
      toks.push(label + tech + ':' + dn(d));
      cursor = t + d;
    });
    if (t1 - cursor > 1e-4) toks.push('r' + dn(t1 - cursor));
    const ch = lane.filter(c => c.t >= t0 - 1e-6 && c.t < t1 - 1e-6).map(c => c.symbol || 'N.C.').join(' ');
    console.log('  ' + String(b + 1).padStart(2) + ' ' + (ch ? '[' + ch + '] ' : '') + toks.join(' '));
  }
});
