/* Keystone Guitar — interactive SVG fretboard (string 1 = high e on top, like tab) */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;
  var NS = 'http://www.w3.org/2000/svg';
  var INLAY = { 3: 1, 5: 1, 7: 1, 9: 1, 12: 2, 15: 1, 17: 1, 19: 1, 21: 1, 24: 2 };

  /* opts: from, to (frets), tuning (id/array), capo, labels: 'none'|'names'|'all', onTap(pos), interactive (default true),
           height, leftHanded, sound (play the note on tap, default true), input (send taps to PA.input, default true) */
  function Fretboard(el, opts) {
    this.el = el; this.o = opts || {};
    this.from = this.o.from === undefined ? 0 : this.o.from;
    this.to = this.o.to === undefined ? 12 : this.o.to;
    this.marks = []; this.flashes = {};
    this.render();
  }
  Fretboard.prototype.tuning = function () { return PA.guitar.tuning(this.o.tuning || (PA.store && PA.store.settings().tuningId) || 'standard'); };
  Fretboard.prototype.setRange = function (from, to) { this.from = from; this.to = to; this.render(); this.paint(); };
  Fretboard.prototype.geom = function () {
    var from = this.from, to = this.to, open = from === 0;
    var W = 1000, openW = open ? 46 : 18, H = this.o.height || 210, top = 18, bot = 26;
    var x0 = openW + (open ? 8 : 0), usable = W - x0 - 8;
    // fret positions: real-guitar spacing, softened so high frets stay tappable
    var pos = [], f, tot = 0, ws = [];
    for (f = from + (open ? 1 : 0); f <= to; f++) { var w = Math.pow(2, -(f - 1) / 12 * 0.55); ws.push(w); tot += w; }
    var x = x0; pos.push({ f: open ? 0 : from - 1, x: x });
    var first = open ? 1 : from;
    for (f = first; f <= to; f++) { x += ws[f - first] / tot * usable; pos.push({ f: f, x: x }); }
    var lh = !!(this.o.leftHanded || (PA.store && PA.store.settings().leftHanded));
    return { W: W, H: H, top: top, bot: bot, x0: x0, openW: openW, open: open, pos: pos, lh: lh,
      sy: function (s) { return top + (s - 1) * (H - top - bot) / 5; } };
  };
  /* x center for a fret number (0 = open, left of nut) */
  Fretboard.prototype.fx = function (g, f) {
    if (f === 0 && g.open) return g.x0 - 24;
    for (var i = 1; i < g.pos.length; i++) if (g.pos[i].f === f) return (g.pos[i - 1].x + g.pos[i].x) / 2;
    return -100;
  };
  Fretboard.prototype.render = function () {
    var g = this.g = this.geom(), self = this, h = [];
    var tun = this.tuning();
    h.push('<svg class="fb' + (g.lh ? ' lh' : '') + '" viewBox="0 0 ' + g.W + ' ' + g.H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Guitar fretboard">');
    h.push('<g class="fbg"' + (g.lh ? ' transform="translate(' + g.W + ',0) scale(-1,1)"' : '') + '>');
    var y1 = g.sy(1) - 10, y6 = g.sy(6) + 10;
    h.push('<rect class="wood" x="' + g.x0 + '" y="' + y1 + '" width="' + (g.pos[g.pos.length - 1].x - g.x0) + '" height="' + (y6 - y1) + '" rx="3"/>');
    // inlays
    for (var i = 1; i < g.pos.length; i++) {
      var ff = g.pos[i].f, cx = (g.pos[i - 1].x + g.pos[i].x) / 2, mid = (y1 + y6) / 2;
      if (INLAY[ff] === 1) h.push('<circle class="inlay" cx="' + cx + '" cy="' + mid + '" r="7"/>');
      if (INLAY[ff] === 2) h.push('<circle class="inlay" cx="' + cx + '" cy="' + (g.sy(2) + g.sy(3)) / 2 + '" r="7"/><circle class="inlay" cx="' + cx + '" cy="' + (g.sy(4) + g.sy(5)) / 2 + '" r="7"/>');
    }
    // frets
    g.pos.forEach(function (p, k) {
      var nut = k === 0 && g.open;
      h.push('<line class="' + (nut ? 'nut' : 'fret') + '" x1="' + p.x + '" x2="' + p.x + '" y1="' + y1 + '" y2="' + y6 + '"/>');
    });
    // capo
    var capo = this.o.capo || 0;
    // strings
    for (var s = 1; s <= 6; s++) {
      var y = g.sy(s), wdt = 1 + (s - 1) * 0.42;
      h.push('<line class="str' + (s > 3 ? ' wound' : '') + '" x1="' + (g.open ? g.x0 - 40 : g.x0) + '" x2="' + g.pos[g.pos.length - 1].x + '" y1="' + y + '" y2="' + y + '" stroke-width="' + wdt + '"/>');
    }
    h.push('</g>');
    // string names (not mirrored)
    for (s = 1; s <= 6; s++) {
      var nm = PA.theory.midiToName(tun[6 - s] + capo).replace(/-?\d+$/, '');
      var lx = g.lh ? g.W - 4 : 4;
      h.push('<text class="sname" x="' + lx + '" y="' + (g.sy(s) + 4) + '" text-anchor="' + (g.lh ? 'end' : 'start') + '">' + (s === 1 ? nm.toLowerCase() : nm) + '</text>');
    }
    // fret numbers
    for (i = 1; i < g.pos.length; i++) {
      var fn = g.pos[i].f; if (!(INLAY[fn] || fn === this.from || fn === 1)) continue;
      var fx = (g.pos[i - 1].x + g.pos[i].x) / 2; if (g.lh) fx = g.W - fx;
      h.push('<text class="fnum" x="' + fx + '" y="' + (g.H - 6) + '" text-anchor="middle">' + fn + '</text>');
    }
    h.push('<g class="marks"></g></svg>');
    this.el.innerHTML = '<div class="fbwrap">' + h.join('') + '</div>';
    this.svg = this.el.querySelector('svg');
    this.mg = this.svg.querySelector('.marks');
    if (this.o.interactive !== false) this.bind();
  };
  Fretboard.prototype.hit = function (evt) {
    var g = this.g, r = this.svg.getBoundingClientRect();
    var sc = Math.min(r.width / g.W, r.height / g.H), ox = (r.width - g.W * sc) / 2, oy = (r.height - g.H * sc) / 2;
    var x = (evt.clientX - r.left - ox) / sc, y = (evt.clientY - r.top - oy) / sc;
    if (g.lh) x = g.W - x;
    var s = Math.round((y - g.top) / ((g.H - g.top - g.bot) / 5)) + 1;
    if (s < 1 || s > 6) return null;
    var f = null;
    if (g.open && x < g.x0) f = 0;
    else for (var i = 1; i < g.pos.length; i++) if (x >= g.pos[i - 1].x && x < g.pos[i].x) { f = g.pos[i].f; break; }
    if (f === null) return null;
    var capo = this.o.capo || 0;
    return { s: s, f: f, midi: this.tuning()[6 - s] + capo + f };
  };
  Fretboard.prototype.bind = function () {
    var self = this;
    this.svg.style.touchAction = 'manipulation';
    this.svg.addEventListener('pointerdown', function (e) {
      var p = self.hit(e); if (!p) return;
      e.preventDefault();
      if (self.o.input !== false && PA.input) {
        PA.input.noteOn(p.midi, 0.8, 'screen', { s: p.s, f: p.f });
        setTimeout(function () { PA.input.noteOff(p.midi, 'screen'); }, 350);
      } else if (self.o.sound !== false && PA.audio) PA.audio.noteOn(p.midi, 0.8, 0, { user: true, key: p.s });
      self.flash(p.s, p.f, 'tap', 300);
      if (self.o.onTap) self.o.onTap(p);
    });
  };
  /* marks: [{s, f, cls, label}] ; cls: hint root scale chord good bad demo cur dim tap; f may be 'x' (muted, shown at nut) */
  Fretboard.prototype.set = function (marks) { this.marks = marks || []; this.paint(); };
  Fretboard.prototype.add = function (m) { this.marks.push(m); this.paint(); };
  Fretboard.prototype.flash = function (s, f, cls, ms) {
    var k = s + ':' + f + ':' + cls, self = this;
    this.flashes[k] = { s: s, f: f, cls: cls };
    this.paint();
    setTimeout(function () { delete self.flashes[k]; self.paint(); }, ms || 400);
  };
  Fretboard.prototype.paint = function () {
    if (!this.mg) return;
    var g = this.g, self = this, h = [];
    var list = this.marks.concat(Object.keys(this.flashes).map(function (k) { return self.flashes[k]; }));
    var labels = this.o.labels || 'names';
    list.forEach(function (m) {
      if (m.f === 'x' || m.f === -1) {
        var xx = g.open ? g.x0 - 24 : g.x0 - 8; if (g.lh) xx = g.W - xx;
        h.push('<text class="mx" x="' + xx + '" y="' + (g.sy(m.s) + 6) + '" text-anchor="middle">×</text>');
        return;
      }
      if (m.f < self.from && !(m.f === 0 && g.open)) return;
      if (m.f > self.to) return;
      var x = self.fx(g, m.f); if (g.lh) x = g.W - x;
      var y = g.sy(m.s), r = m.f === 0 ? 10 : 13;
      var lab = m.label !== undefined ? m.label : (labels === 'names' || labels === 'all' ? PA.theory.midiToName(self.tuning()[6 - m.s] + (self.o.capo || 0) + m.f).replace(/-?\d+$/, '') : '');
      h.push('<g class="mk ' + (m.cls || 'hint') + '"><circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>' +
        (lab !== '' && lab !== null ? '<text x="' + x + '" y="' + (y + 4.5) + '" text-anchor="middle">' + ui.esc(lab) + '</text>' : '') + '</g>');
    });
    this.mg.innerHTML = h.join('');
  };
  Fretboard.prototype.destroy = function () { this.el.innerHTML = ''; };

  /* marks for a chord voicing ({frets, fingers}) */
  Fretboard.voicingMarks = function (v, cls, useFingers) {
    var out = [];
    v.frets.forEach(function (f, i) {
      var s = 6 - i;
      if (f < 0) out.push({ s: s, f: 'x' });
      else out.push({ s: s, f: f, cls: cls || 'chord', label: useFingers ? (v.fingers && v.fingers[i] ? String(v.fingers[i]) : (f === 0 ? '○' : '')) : undefined });
    });
    return out;
  };
  /* frets range that shows a set of marks nicely */
  Fretboard.rangeFor = function (marks, minSpan) {
    var fr = marks.filter(function (m) { return typeof m.f === 'number' && m.f > 0; }).map(function (m) { return m.f; });
    if (!fr.length) return { from: 0, to: Math.max(5, minSpan || 5) };
    var lo = Math.min.apply(null, fr), hi = Math.max.apply(null, fr), span = Math.max(minSpan || 5, hi - lo + 2);
    if (hi <= Math.max(5, minSpan || 5) || lo <= 3) return { from: 0, to: Math.max(hi + 1, minSpan || 5) };
    var from = Math.max(1, lo - 1);
    return { from: from, to: Math.min(24, from + span) };
  };

  PA.Fretboard = Fretboard;
})();
