/* Print every tab in the curriculum as note names (for proof-reading melodies and riffs).
   Run: node test/curriculum/dump.js [lessonIdPrefix]   e.g. node test/curriculum/dump.js l4- */
'use strict';
const PA = require('../load')(['theory.js', 'guitar.js', 'curriculum.js']);
const T = PA.theory, G = PA.guitar, filter = process.argv[2] || '';
PA.curriculum.lessons.filter(l => l.id.indexOf(filter) === 0).forEach(l => {
  l.steps.forEach((s, i) => {
    if (!s.tab) return;
    let p; try { p = G.parseTab(s.tab); } catch (e) { console.log(l.id, i + 1, 'PARSE ERROR', e.message); return; }
    const groups = []; p.notes.forEach(n => { const g = groups[groups.length - 1]; if (g && Math.abs(g.t - n.t) < 1e-6) g.n.push(n); else groups.push({ t: n.t, d: n.d, n: [n] }); });
    const bb = (s.timeSig ? s.timeSig[0] * 4 / s.timeSig[1] : 4);
    let out = '', bar = 0;
    groups.forEach(g => {
      const b = Math.floor(g.t / bb + 1e-9); if (b !== bar) { out += '| '; bar = b; }
      out += g.n.map(n => n.dead ? 'x' : T.midiToName(n.midi).replace(/(\d)/, '$1') + (n.tech || '') + (n.bend ? 'b' + n.bend : '') + (n.release ? 'r' : '')).join('+') + '(' + +g.d.toFixed(3) + ') ';
    });
    console.log(l.id + ' #' + (i + 1) + ' ' + s.type + ' "' + (s.title || '') + '": ' + out);
  });
});
