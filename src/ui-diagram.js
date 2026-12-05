/* Keystone Guitar — chord diagram (vertical box: low E on the left, nut on top) */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  /* voicing: chordlib voicing object, or a frets string 'x32010'. opts: {size, title, fingers (true), status: [per string 'ok'|'bad'|null], names} */
  ui.chordDiagram = function (voicing, opts) {
    opts = opts || {};
    var v = typeof voicing === 'string' ? toVoicing(voicing) : voicing;
    if (!v) return '';
    var frets = v.frets, fingers = v.fingers || [];
    var fretted = frets.filter(function (f) { return f > 0; });
    var maxF = fretted.length ? Math.max.apply(null, fretted) : 0, minF = fretted.length ? Math.min.apply(null, fretted) : 0;
    var base = v.base || (maxF <= 5 ? 1 : minF);
    var rows = Math.max(5, maxF - base + 1);
    var W = 120, sx = 22, sw = 16, top = 34, fh = 20, H = top + rows * fh + (opts.names ? 30 : 12);
    var h = ['<svg class="cd" viewBox="0 0 ' + W + ' ' + H + '" width="' + (opts.size || 120) + '" role="img" aria-label="' + ui.esc(opts.title || 'Chord diagram') + ' ' + ui.esc(fmt(frets)) + '">'];
    if (opts.title) h.push('<text class="cdt" x="' + (sx + 2.5 * sw) + '" y="13" text-anchor="middle">' + ui.esc(opts.title) + '</text>');
    // nut or base fret
    if (base <= 1) h.push('<rect class="cdnut" x="' + (sx - 1) + '" y="' + (top - 4) + '" width="' + (5 * sw + 2) + '" height="5" rx="1"/>');
    else h.push('<text class="cdb" x="' + (sx + 5 * sw + 6) + '" y="' + (top + fh * 0.65) + '">' + base + 'fr</text>');
    for (var r = 0; r <= rows; r++) h.push('<line class="cdl" x1="' + sx + '" x2="' + (sx + 5 * sw) + '" y1="' + (top + r * fh) + '" y2="' + (top + r * fh) + '"/>');
    for (var i = 0; i < 6; i++) h.push('<line class="cdl" x1="' + (sx + i * sw) + '" x2="' + (sx + i * sw) + '" y1="' + top + '" y2="' + (top + rows * fh) + '"/>');
    // barres
    (v.barres || (v.barre ? [v.barre] : [])).forEach(function (b) {
      var x1 = sx + (6 - b.from) * sw, x2 = sx + (6 - b.to) * sw, y = top + (b.fret - base + 0.5) * fh;
      h.push('<rect class="cdbar" x="' + (x1 - 7) + '" y="' + (y - 7) + '" width="' + (x2 - x1 + 14) + '" height="14" rx="7"/>');
      if (opts.fingers !== false && b.finger) h.push('<text class="cdf" x="' + ((x1 + x2) / 2) + '" y="' + (y + 4) + '" text-anchor="middle">' + b.finger + '</text>');
    });
    var st = opts.status || [];
    frets.forEach(function (f, k) {
      var x = sx + k * sw, s = 6 - k, cls = st[s] ? ' ' + st[s] : '';
      if (f < 0) { h.push('<text class="cdx' + cls + '" x="' + x + '" y="' + (top - 9) + '" text-anchor="middle">×</text>'); return; }
      if (f === 0) { h.push('<circle class="cdo' + cls + '" cx="' + x + '" cy="' + (top - 13) + '" r="4.5"/>'); return; }
      var y = top + (f - base + 0.5) * fh;
      var inBarre = (v.barres || (v.barre ? [v.barre] : [])).some(function (b) { return b.fret === f && s <= b.from && s >= b.to && fingers[k] === b.finger; });
      if (inBarre) { if (cls) h.push('<circle class="cdring' + cls + '" cx="' + x + '" cy="' + y + '" r="8.5"/>'); return; }
      h.push('<circle class="cdd' + cls + '" cx="' + x + '" cy="' + y + '" r="7"/>');
      if (opts.fingers !== false && fingers[k]) h.push('<text class="cdf" x="' + x + '" y="' + (y + 4) + '" text-anchor="middle">' + (fingers[k] === 5 ? 'T' : fingers[k]) + '</text>');
    });
    if (opts.names) {
      var tun = PA.guitar.tuning(opts.tuning);
      frets.forEach(function (f, k) {
        if (f < 0) return;
        h.push('<text class="cdn" x="' + (sx + k * sw) + '" y="' + (top + rows * fh + 16) + '" text-anchor="middle">' + PA.theory.midiToName(tun[k] + f).replace(/-?\d+$/, '') + '</text>');
      });
    }
    h.push('</svg>');
    return h.join('');
  };
  function fmt(frets) { return PA.chordlib ? PA.chordlib.formatFrets(frets) : frets.join(','); }
  function toVoicing(str) {
    var fr = PA.chordlib ? PA.chordlib.parseFrets(str) : null;
    if (!fr) return null;
    var ff = PA.chordlib.fingerFrets ? PA.chordlib.fingerFrets(fr) : null;
    if (ff && ff.fingers) return { frets: fr, fingers: ff.fingers, barre: ff.barre || null, barres: ff.barres || [] };
    return { frets: fr, fingers: [], barre: null, barres: [] };
  }
  ui.voicingFromString = toVoicing;

  /* best voicing for a symbol, optional explicit frets string or index */
  ui.voicingFor = function (symbol, pick) {
    if (typeof pick === 'string' && /[x\d]/.test(pick)) {
      var v = toVoicing(pick);
      if (v) { v.symbol = symbol; v.midis = v.midis || midisOf(v.frets); return v; }
    }
    var list = PA.chordlib.voicings(symbol) || [];
    var v2 = list[typeof pick === 'number' ? Math.min(pick, list.length - 1) : 0] || null;
    if (v2 && !v2.midis) v2.midis = midisOf(v2.frets);
    return v2;
  };
  function midisOf(frets, tuning) {
    var tun = PA.guitar.tuning(tuning);
    return frets.map(function (f, i) { return f >= 0 ? tun[i] + f : null; }).filter(function (m) { return m !== null; });
  }
  ui.midisOf = midisOf;
  /* string-tagged notes for strumming: [{midi, s}] low->high */
  ui.voicingNotes = function (v, tuning, capo) {
    var tun = PA.guitar.tuning(tuning), out = [];
    v.frets.forEach(function (f, i) { if (f >= 0) out.push({ midi: tun[i] + (capo || 0) + f, s: 6 - i }); });
    return out;
  };
})();
