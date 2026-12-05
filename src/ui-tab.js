/* Keystone Guitar — scrolling tab view (score -> SVG strip with cursor, chords, strums, rhythm stems, lyrics) */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  /* opts: ppb (px per beat), names (show note names instead of fret numbers), follow (cursor at 28% of view),
           compact (shorter), onSeek(beat) */
  function TabView(el, score, opts) {
    this.el = el; this.score = score; this.o = opts || {};
    this.ppb = this.o.ppb || 64;
    this.render();
  }
  TabView.prototype.render = function () {
    var sc = this.score, o = this.o, ppb = this.ppb, self = this;
    var ts = sc.timeSig || [4, 4], barBeats = ts[0] * 4 / ts[1];
    var hasChords = sc.chords && sc.chords.length, hasLyrics = sc.lyrics && sc.lyrics.length;
    var lineGap = o.compact ? 16 : 19, padL = 44, top = (hasChords ? 40 : 16) + 6, staffH = lineGap * 5;
    var stemTop = top + staffH + 10, H = stemTop + 30 + (hasLyrics ? 24 : 0);
    var total = Math.max(sc.totalBeats || 0, barBeats), W = padL + total * ppb + 60;
    this.geom = { padL: padL, top: top, lineGap: lineGap, H: H, W: W, barBeats: barBeats };
    var tun = sc.tuning || PA.guitar.tuning('standard');
    var h = ['<svg class="tab" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">'];
    // string names
    for (var s = 1; s <= 6; s++) {
      var y = top + (s - 1) * lineGap;
      h.push('<line class="tl" x1="' + (padL - 14) + '" x2="' + (W - 20) + '" y1="' + y + '" y2="' + y + '"/>');
      var nm = PA.theory.midiToName(tun[6 - s]).replace(/-?\d+$/, '');
      h.push('<text class="tsn" x="8" y="' + (y + 4) + '">' + (s === 1 ? nm.toLowerCase() : nm) + '</text>');
    }
    // bar lines + numbers
    for (var b = 0, bar = 1; b <= total + 1e-6; b += barBeats, bar++) {
      var bx = padL + b * ppb - 10;
      h.push('<line class="tb" x1="' + bx + '" x2="' + bx + '" y1="' + top + '" y2="' + (top + staffH) + '"/>');
      if (b < total - 1e-6) h.push('<text class="tbn" x="' + (bx + 3) + '" y="' + (top - 6) + '">' + bar + '</text>');
    }
    // sections
    (sc.sections || []).forEach(function (sec) {
      h.push('<text class="tsec" x="' + (padL + sec.at * ppb - 6) + '" y="' + (hasChords ? 12 : top - 18) + '">' + ui.esc(sec.name) + '</text>');
    });
    // chords
    (sc.chords || []).forEach(function (c) {
      if (!c.symbol) return;
      h.push('<text class="tch" data-ct="' + c.t + '" x="' + (padL + c.t * ppb - 6) + '" y="' + (top - 20) + '">' + ui.esc(c.symbol) + '</text>');
    });
    // strums (chord songs): arrows on the staff
    var onlyStrums = !(sc.notes && sc.notes.length) && sc.strums && sc.strums.length;
    (onlyStrums ? sc.strums : []).forEach(function (st, i) {
      var x = padL + st.t * ppb, y0 = top + 4, y1 = top + staffH - 4;
      var cls = 'tst' + (st.mute ? ' mute' : '');
      if (st.dir === 'U') h.push('<g class="' + cls + '" data-si="' + i + '"><line x1="' + x + '" x2="' + x + '" y1="' + y1 + '" y2="' + y0 + '"/><path d="M' + (x - 5) + ' ' + (y0 + 7) + 'L' + x + ' ' + y0 + 'L' + (x + 5) + ' ' + (y0 + 7) + '"/></g>');
      else h.push('<g class="' + cls + '" data-si="' + i + '"><line x1="' + x + '" x2="' + x + '" y1="' + y0 + '" y2="' + y1 + '"/><path d="M' + (x - 5) + ' ' + (y1 - 7) + 'L' + x + ' ' + y1 + 'L' + (x + 5) + ' ' + (y1 - 7) + '"/></g>');
      if (st.mute) h.push('<text class="tstx" x="' + x + '" y="' + (top + staffH / 2 + 4) + '" text-anchor="middle">x</text>');
    });
    // notes
    var notes = sc.notes || [], lastOnString = {}, groups = [], gmap = {};
    notes.forEach(function (n, i) {
      var x = padL + n.t * ppb, y = top + (n.s - 1) * lineGap;
      var label = n.dead || n.f === 'x' ? 'x' : (o.names && n.midi != null ? PA.theory.midiToName(n.midi).replace(/-?\d+$/, '') : String(n.f));
      var w = label.length > 1 ? 18 : 12;
      h.push('<g class="tn" data-i="' + i + '"><rect x="' + (x - w / 2 - 1) + '" y="' + (y - 8) + '" width="' + (w + 2) + '" height="16" rx="4"/>' +
        '<text x="' + x + '" y="' + (y + 5) + '" text-anchor="middle">' + ui.esc(label) + '</text></g>');
      var prev = lastOnString[n.s];
      if (n.tech && prev) {
        var px = padL + prev.t * ppb, mx = (px + x) / 2;
        if (n.tech === 's') h.push('<line class="ttk" x1="' + (px + 7) + '" x2="' + (x - 7) + '" y1="' + (y + (n.f > prev.f ? 4 : -4)) + '" y2="' + (y + (n.f > prev.f ? -4 : 4)) + '"/>');
        else h.push('<path class="ttk" d="M' + (px + 4) + ' ' + (y - 10) + 'Q' + mx + ' ' + (y - 20) + ' ' + (x - 4) + ' ' + (y - 10) + '"/><text class="ttl" x="' + mx + '" y="' + (y - 18) + '" text-anchor="middle">' + n.tech + '</text>');
      }
      if (n.bend) h.push('<path class="ttk" d="M' + (x + 8) + ' ' + y + 'Q' + (x + 18) + ' ' + y + ' ' + (x + 18) + ' ' + (y - 14) + '"/><path class="tarr" d="M' + (x + 14) + ' ' + (y - 10) + 'L' + (x + 18) + ' ' + (y - 16) + 'L' + (x + 22) + ' ' + (y - 10) + '"/><text class="ttl" x="' + (x + 18) + '" y="' + (y - 19) + '" text-anchor="middle">' + (n.bend === 1 ? '½' : n.bend === 3 ? '1½' : 'full') + '</text>');
      if (n.release) h.push('<text class="ttl" x="' + (x + 12) + '" y="' + (y - 10) + '">r</text>');
      if (n.vib) h.push('<text class="ttl vib" x="' + (x + 8) + '" y="' + (y - 9) + '">∿</text>');
      if (n.finger && o.fingers !== false) h.push('<text class="tfg" x="' + (x + 8) + '" y="' + (y + 13) + '">' + (n.finger === 5 ? 'T' : n.finger) + '</text>');
      lastOnString[n.s] = n;
      var k = Math.round(n.t * 1000);
      if (gmap[k] === undefined) { gmap[k] = groups.length; groups.push({ t: n.t, d: n.d, idx: [] }); }
      var g = groups[gmap[k]]; g.idx.push(i); g.d = Math.min(g.d, n.d);
    });
    // rhythm stems under the staff
    groups.forEach(function (g, gi) {
      var x = padL + g.t * ppb, nxt = groups[gi + 1], d = nxt ? Math.min(g.d, nxt.t - g.t) : g.d;
      d = g.d;
      if (d >= 2) { h.push('<line class="tsm half" x1="' + x + '" x2="' + x + '" y1="' + (stemTop + 8) + '" y2="' + (stemTop + 22) + '"/>'); if (d >= 4) return; return; }
      h.push('<line class="tsm" x1="' + x + '" x2="' + x + '" y1="' + stemTop + '" y2="' + (stemTop + 22) + '"/>');
      var flags = d <= 0.26 ? 2 : d <= 0.51 ? 1 : 0;
      var trip = Math.abs(d * 3 - Math.round(d * 3)) < 0.01 && Math.abs(d * 2 - Math.round(d * 2)) > 0.01;
      for (var f = 0; f < flags; f++) h.push('<path class="tsm" d="M' + x + ' ' + (stemTop + 22 - f * 5) + 'l7 -4"/>');
      if (d === 1.5 || d === 0.75 || d === 3) h.push('<circle class="tdot" cx="' + (x + 5) + '" cy="' + (stemTop + 20) + '" r="1.6"/>');
      if (trip) h.push('<text class="ttl" x="' + x + '" y="' + (stemTop + 31) + '" text-anchor="middle">3</text>');
    });
    (sc.lyrics || []).forEach(function (l) {
      h.push('<text class="tly" x="' + (padL + l.t * ppb - 6) + '" y="' + (H - 6) + '">' + ui.esc(l.text) + '</text>');
    });
    h.push('<rect class="tloop" x="0" y="0" width="0" height="' + H + '" style="display:none"/>');
    h.push('<line class="tcur" x1="0" x2="0" y1="' + (top - 34) + '" y2="' + (top + staffH + 34) + '"/>');
    h.push('</svg>');
    this.groups = groups;
    this.el.innerHTML = '<div class="tabview' + (o.compact ? ' compact' : '') + '"><div class="tabin">' + h.join('') + '</div></div>';
    this.view = this.el.firstChild; this.inner = this.view.firstChild; this.svg = this.inner.firstChild;
    this.cur = this.svg.querySelector('.tcur');
    this.nodes = Array.prototype.slice.call(this.svg.querySelectorAll('.tn'));
    this.strumNodes = Array.prototype.slice.call(this.svg.querySelectorAll('.tst'));
    this.view.style.height = H + 'px';
    this.setCursor(0, true);
    if (this.o.onSeek) {
      this.svg.addEventListener('click', function (e) {
        var r = self.svg.getBoundingClientRect();
        var beat = (e.clientX - r.left - padL) / ppb;
        self.o.onSeek(Math.max(0, Math.min(total, beat)));
      });
    }
    if (this.o.follow === false) this.view.style.overflowX = 'auto';
  };
  TabView.prototype.x = function (beat) { return this.geom.padL + beat * this.ppb; };
  TabView.prototype.setCursor = function (beat, jump) {
    var x = this.x(beat);
    this.cur.setAttribute('x1', x); this.cur.setAttribute('x2', x);
    if (this.o.follow === false) {
      var vw0 = this.view.clientWidth || 600, sl = this.view.scrollLeft;
      if (x < sl + 30 || x > sl + vw0 - 60) this.view.scrollLeft = Math.max(0, x - vw0 * 0.25);
      return;
    }
    var vw = this.view.clientWidth || 600;
    var off = Math.max(0, x - vw * 0.28);
    off = Math.min(off, Math.max(0, this.geom.W - vw));
    this.inner.style.transform = 'translate3d(' + (-off) + 'px,0,0)';
  };
  TabView.prototype.mark = function (i, cls) { var n = this.nodes[i]; if (n) n.setAttribute('class', 'tn' + (cls ? ' ' + cls : '')); };
  TabView.prototype.markGroup = function (gi, cls) { var g = this.groups[gi]; if (!g) return; var self = this; g.idx.forEach(function (i) { self.mark(i, cls); }); };
  TabView.prototype.markStrum = function (i, cls) { var n = this.strumNodes[i]; if (n) n.setAttribute('class', 'tst' + (cls ? ' ' + cls : '')); };
  TabView.prototype.clearMarks = function () { this.nodes.forEach(function (n) { n.setAttribute('class', 'tn'); }); this.strumNodes.forEach(function (n) { n.setAttribute('class', n.getAttribute('class').replace(/ (cur|good|bad|done)/g, '')); }); };
  TabView.prototype.setLoop = function (a, b) {
    var r = this.svg.querySelector('.tloop');
    if (a === null || a === undefined) { r.style.display = 'none'; return; }
    r.style.display = ''; r.setAttribute('x', this.x(a) - 10); r.setAttribute('width', (b - a) * this.ppb);
  };
  TabView.prototype.groupAt = function (beat) {
    for (var i = 0; i < this.groups.length; i++) if (this.groups[i].t >= beat - 1e-6) return i;
    return this.groups.length;
  };
  PA.TabView = TabView;

  /* small static tab snippet (lesson cards): GTab string -> html */
  ui.tabSnippet = function (gtab, opts) {
    opts = opts || {};
    var div = document.createElement('div');
    try {
      var p = PA.guitar.parseTab(gtab, opts.tuning);
      var sc = { notes: p.notes, totalBeats: p.totalBeats, timeSig: opts.timeSig || [4, 4], tuning: PA.guitar.tuning(opts.tuning), chords: opts.chords ? PA.guitar.parseChordLane(opts.chords) : [] };
      new TabView(div, sc, { ppb: opts.ppb || 46, follow: false, compact: true, names: opts.names });
      div.firstChild.querySelector('.tcur').style.display = 'none';
    } catch (e) { div.textContent = 'Tab error: ' + e.message; }
    return div.innerHTML;
  };
})();
