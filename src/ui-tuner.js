/* Keystone Guitar — tuner: chromatic + guitar tuner view (#tuner) and an embeddable compact widget (ui.tunerWidget) */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  var LN2 = Math.LN2;
  var SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  var FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  var ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function now() { return (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000; }
  function mfOf(freq, a4) { return 69 + 12 * Math.log(freq / a4) / LN2; }
  function freqOf(m, a4) { return a4 * Math.pow(2, (m - 69) / 12); }
  function prettyName(name) { return String(name).replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭'); }
  function octaveOf(m) { return Math.floor(Math.round(m) / 12) - 1; }

  /* tuning id -> [{s, midi, name}] for strings 6..1 (low to high) */
  function tuningInfo(id) {
    var tun = PA.guitar.tuning(id), def = PA.guitar.TUNINGS[id];
    var flats = def ? def.notes.some(function (n) { return /^[A-G]b/.test(n); }) : false;
    return tun.map(function (m, i) {
      var nm = def ? def.notes[i].replace(/-?\d+$/, '') : PA.theory.midiToName(m).replace(/-?\d+$/, '');
      return { s: 6 - i, midi: m, name: prettyName(nm), flats: flats };
    });
  }

  /* ---------- One-euro filter: smooth when still, fast when the pitch moves (no lag while turning a peg) ---------- */
  function OneEuro(minCut, beta, dCut) { this.minCut = minCut; this.beta = beta; this.dCut = dCut || 1; this.reset(); }
  OneEuro.prototype.reset = function () { this.x = null; this.dx = 0; this.t = 0; };
  OneEuro.prototype.alpha = function (dt, cut) { var tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); };
  OneEuro.prototype.filter = function (x, t) {
    if (this.x === null) { this.x = x; this.dx = 0; this.t = t; return x; }
    var dt = Math.max(0.005, Math.min(0.25, t - this.t)); this.t = t;
    var dx = (x - this.x) / dt;
    this.dx = this.dx + this.alpha(dt, this.dCut) * (dx - this.dx);
    var cut = this.minCut + this.beta * Math.abs(this.dx);
    this.x = this.x + this.alpha(dt, cut) * (x - this.x);
    return this.x;
  };

  /* ---------- Tuner core: readings -> what to show. Pure logic, no DOM (unit-testable). ----------
     opts: tuning (midis low->high), a4, mode 'guitar'|'chromatic', tolerance (cents, in tune), holdMs, doneMs */
  function TunerCore(opts) {
    opts = opts || {};
    this.tun = opts.tuning || [40, 45, 50, 55, 59, 64];
    this.a4 = opts.a4 || 440;
    this.mode = opts.mode || 'guitar';
    this.tol = opts.tolerance || 3;
    this.hold = (opts.holdMs || 1200) / 1000;
    this.doneNeed = (opts.doneMs || 500) / 1000;
    this.lock = null;           // locked string number (1..6) or null = auto
    this.euro = new OneEuro(1.2, 0.04, 1.5);   // ~0.13 s settling when still, ~1.5 cents behind a 50 c/s peg turn
    this.done = {};             // string -> true once in tune for doneNeed seconds
    this.inT = {};              // string -> {start, last}
    this.reset();
  }
  TunerCore.prototype.reset = function () {
    this.cur = null;            // current display {note, s, cents, freq, mf, target}
    this.lastGood = -1e9; this.prevMf = null; this.pend = null; this.curS = null; this.euro.reset();
  };
  TunerCore.prototype.resetDone = function () { this.done = {}; this.inT = {}; };
  TunerCore.prototype.setTuning = function (tun) { this.tun = tun; this.resetDone(); this.reset(); };
  TunerCore.prototype.setA4 = function (a4) { this.a4 = a4; this.reset(); };
  TunerCore.prototype.setLock = function (s) { this.lock = s || null; this.curS = s || null; this.euro.reset(); this.pend = null; };
  TunerCore.prototype.allDone = function () { for (var s = 1; s <= 6; s++) if (!this.done[s]) return false; return true; };

  /* choose the string for a fractional midi reading (with octave folding and hysteresis) -> {s, d} or null */
  TunerCore.prototype.pickString = function (mf) {
    var tun = this.tun, i, best = null;
    function fold(d) { if (Math.abs(d - 12) < 0.8) return d - 12; if (Math.abs(d + 12) < 0.8) return d + 12; if (Math.abs(d - 24) < 0.8) return d - 24; return d; }
    if (this.lock) {
      var dl = mf - tun[6 - this.lock];
      return { s: this.lock, d: fold(dl) };   // locked: always measure against that string, an octave error folds back
    }
    for (i = 0; i < 6; i++) { var d = mf - tun[i]; if (!best || Math.abs(d) < Math.abs(best.d)) best = { s: 6 - i, d: d }; }
    if (this.curS) {
      // hysteresis: stay on the current string unless the other one is clearly closer; an octave reading folds back
      var dc = mf - tun[6 - this.curS], dcf = fold(dc);
      if (Math.abs(dcf) < 0.8 && Math.abs(dc) > 6 && Math.abs(best.d) > 0.8) return { s: this.curS, d: dcf };
      if (best.s !== this.curS && Math.abs(dc) < Math.abs(best.d) + 0.25) return { s: this.curS, d: dc };
    }
    if (Math.abs(best.d) > 3.5) return null;   // far from every open string (a fretted note): chromatic display
    return best;
  };

  /* feed one reading ({freq, clarity} or null) at time t (s). Returns the display state. */
  TunerCore.prototype.feed = function (p, t) {
    t = t === undefined ? now() : t;
    var fresh = t - this.lastGood > 0.25;   // first reading after a silence (a new pluck)
    var ok = p && p.freq > 50 && p.freq < 1500 && p.clarity >= (fresh ? 0.85 : 0.72);
    if (ok) {
      var mf = mfOf(p.freq, this.a4);
      // a single wild reading (jump > 60 cents without a new pluck) must be confirmed by the next one
      if (!fresh && this.prevMf !== null && Math.abs(mf - this.prevMf) > 0.6) {
        if (!this.pend || Math.abs(this.pend - mf) > 0.5) { this.pend = mf; return this.state(t); }
      }
      this.pend = null;
      var jump = this.prevMf === null || Math.abs(mf - this.prevMf) > 0.6;
      this.prevMf = mf; this.lastGood = t;
      var c;
      if (this.mode === 'guitar') {
        var pick = this.pickString(mf);
        if (pick) {
          if (pick.s !== this.curS || jump || fresh) this.euro.reset();
          this.curS = pick.s;
          var target = this.tun[6 - pick.s];
          var cents = this.euro.filter(pick.d * 100, t);
          c = { s: pick.s, target: target, note: target, cents: cents, raw: pick.d * 100, freq: p.freq, mf: mf };
        }
      }
      if (!c) {
        var r = Math.round(mf);
        if (!this.cur || this.cur.note !== r || this.cur.s || jump || fresh) this.euro.reset();
        if (this.mode === 'guitar' && !this.lock) this.curS = null;
        c = { s: null, target: r, note: r, cents: this.euro.filter((mf - r) * 100, t), raw: (mf - r) * 100, freq: p.freq, mf: mf };
      }
      this.cur = c;
      this.trackDone(c, t);
    }
    return this.state(t);
  };
  TunerCore.prototype.trackDone = function (c, t) {
    if (!c.s) return;
    var k = c.s, it = this.inT[k];
    if (Math.abs(c.cents) <= this.tol) {
      if (!it || t - it.last > 0.2) it = this.inT[k] = { start: t, last: t };
      it.last = t;
      if (t - it.start >= this.doneNeed && !this.done[k]) { this.done[k] = true; this.justDone = k; }
    } else if (it && Math.abs(c.cents) > this.tol + 2) delete this.inT[k];
  };
  TunerCore.prototype.state = function (t) {
    var age = t - this.lastGood, c = this.cur;
    if (!c || age > 30) return { live: false, idle: true, cur: c };
    return { live: age <= 0.15, held: age > 0.15 && age <= this.hold, idle: age > this.hold, cur: c, age: age,
      inTune: Math.abs(c.cents) <= this.tol };
  };

  /* ---------- gauge SVG (-50..+50 cents): a dial arc with a pointer riding on it; the note name sits inside ---------- */
  var GX = 260, GY = 282, GR = 232, SPAN = 60; // degrees for 50 cents
  function polar(r, deg) { var a = (deg - 90) * Math.PI / 180; return [GX + r * Math.cos(a), GY + r * Math.sin(a)]; }
  function centsDeg(c) { return clamp(c, -50, 50) / 50 * SPAN; }
  function arcPath(r1, r2, d1, d2) {
    var a = polar(r2, d1), b = polar(r2, d2), c = polar(r1, d2), d = polar(r1, d1), big = d2 - d1 > 180 ? 1 : 0;
    return 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'A' + r2 + ' ' + r2 + ' 0 ' + big + ' 1 ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) +
      'L' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + 'A' + r1 + ' ' + r1 + ' 0 ' + big + ' 0 ' + d[0].toFixed(1) + ' ' + d[1].toFixed(1) + 'Z';
  }
  function gaugeSVG(tol) {
    var R1 = GR - 40, R2 = GR, h = ['<svg class="tgv" viewBox="0 0 520 300" role="img" aria-label="Tuning gauge, minus 50 to plus 50 cents">'];
    h.push('<path class="tgbg" d="' + arcPath(R1, R2, -SPAN - 3, SPAN + 3) + '"/>');
    h.push('<path class="tgzone" d="' + arcPath(R1, R2, -centsDeg(tol), centsDeg(tol)) + '"/>');
    for (var c = -50; c <= 50; c += 5) {
      var big = c % 25 === 0, mid = c % 10 === 0, deg = centsDeg(c);
      var p1 = polar(R2 - (big ? 22 : mid ? 15 : 9), deg), p2 = polar(R2 - 3, deg);
      h.push('<line class="tgt' + (big ? ' big' : '') + '" x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '"/>');
      if (big) { var lp = polar(R2 + 20, deg); h.push('<text class="tgl" x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 5).toFixed(1) + '" text-anchor="middle">' + (c > 0 ? '+' : c < 0 ? '−' : '') + Math.abs(c) + '</text>'); }
    }
    var fl = polar(R1 - 16, -SPAN + 4), sh = polar(R1 - 16, SPAN - 4);
    h.push('<text class="tgside" x="' + fl[0].toFixed(1) + '" y="' + (fl[1] + 4).toFixed(1) + '" text-anchor="start">♭</text>');
    h.push('<text class="tgside" x="' + sh[0].toFixed(1) + '" y="' + (sh[1] + 4).toFixed(1) + '" text-anchor="end">♯</text>');
    // pointer: a pill across the dial ring, rotated around the dial centre
    h.push('<g class="tgneedle" transform="rotate(0 ' + GX + ' ' + GY + ')">' +
      '<line class="tgno" x1="' + GX + '" y1="' + (GY - R2 - 12) + '" x2="' + GX + '" y2="' + (GY - R1 + 14) + '"/>' +
      '<line class="tgnl" x1="' + GX + '" y1="' + (GY - R2 - 12) + '" x2="' + GX + '" y2="' + (GY - R1 + 14) + '"/></g>');
    h.push('</svg>');
    return h.join('');
  }

  /* ---------- headstock (3 + 3) between the string buttons ---------- */
  var PEG_Y = [32, 124, 216];  // centres of the button rows: 64 px buttons, 28 px gap; the svg is always drawn 300 px tall (CSS .thsvg), narrower boxes crop its sides
  function headstockSVG() {
    // strings converge from the tuning posts to the nut at the bottom; low E string on the left (as you look at the guitar)
    var h = ['<svg class="thsvg" viewBox="0 0 160 300" preserveAspectRatio="xMidYMin slice" aria-hidden="true">'];
    h.push('<path class="thwood" d="M40 300 L28 66 Q26 14 80 4 Q134 14 132 66 L120 300 Z"/>');
    h.push('<path class="thface" d="M48 300 L38 70 Q38 26 80 16 Q122 26 122 70 L112 300 Z"/>');
    var nutX = [57, 66.5, 76, 85.5, 95, 104.5];
    var left = [4, 5, 6], right = [3, 2, 1];
    function sx(s) { return nutX[6 - s]; }
    left.forEach(function (s, k) { h.push('<line class="thstr" data-hs="' + s + '" x1="' + sx(s) + '" y1="296" x2="48" y2="' + PEG_Y[k] + '"/><circle class="thpost" cx="48" cy="' + PEG_Y[k] + '" r="7"/>'); });
    right.forEach(function (s, k) { h.push('<line class="thstr" data-hs="' + s + '" x1="' + sx(s) + '" y1="296" x2="112" y2="' + PEG_Y[k] + '"/><circle class="thpost" cx="112" cy="' + PEG_Y[k] + '" r="7"/>'); });
    h.push('<rect class="thnut" x="46" y="288" width="68" height="10" rx="2"/>');
    h.push('</svg>');
    return h.join('');
  }

  /* ---------- the tuner UI (full view or compact widget) ----------
     opts: compact, tuning (id; default settings), tolerance (cents), onDone(), onString(s), showControls */
  function createTuner(root, opts) {
    opts = opts || {};
    var S = PA.store.settings();
    var tuningId = opts.tuning || S.tuningId || 'standard';
    var a4 = clamp(Math.round(+S.tuning || 440), 430, 450);
    var info = tuningInfo(tuningId);
    var core = new TunerCore({ tuning: info.map(function (x) { return x.midi; }), a4: a4, tolerance: opts.tolerance || 3, mode: opts.mode || 'guitar' });
    var compact = !!opts.compact, destroyed = false, offs = [], raf = 0, refTimer = null, refPlaying = null, celebrated = false;
    var disp = { deg: 0, strobe: 0, t: now() };
    var reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    function stringBtn(x) {
      return '<button class="tsbtn" data-s="' + x.s + '" style="--o:' + (6 - x.s) + '" aria-pressed="false" aria-label="String ' + x.s + ', ' + x.name + '. Tap to lock on and hear it">' +
        '<b>' + x.name + '</b><small>' + x.s + '</small><i class="tsok" aria-hidden="true">' + ui.icon('check', 14) + '</i></button>';
    }
    function controlsHTML() {
      return '<div class="tctl">' +
        '<div class="tcrow"><span class="small muted">Mode</span><div class="seg" id="tmode" role="group" aria-label="Tuner mode"><button data-v="guitar">Guitar</button><button data-v="chromatic">Chromatic</button></div></div>' +
        '<label class="tcrow"><span class="small muted">Tuning</span><select id="ttun" aria-label="Guitar tuning">' + Object.keys(PA.guitar.TUNINGS).map(function (k) {
          return '<option value="' + k + '"' + (k === tuningId ? ' selected' : '') + '>' + ui.esc(PA.guitar.TUNINGS[k].name) + '</option>';
        }).join('') + '</select></label>' +
        '<div class="tcrow" role="group" aria-label="Reference pitch"><span class="small muted">Reference A4</span><div class="ta4"><button class="btn icon" id="ta4m" aria-label="Lower reference pitch">−</button>' +
        '<b id="ta4v" aria-live="polite"></b><button class="btn icon" id="ta4p" aria-label="Raise reference pitch">+</button></div></div></div>';
    }
    /* the dial: pointer on the arc, note name and cents inside it */
    function dialHTML() {
      return '<div class="tgauge" id="tgauge">' + gaugeSVG(core.tol) +
        '<div class="tread"><div class="tnote" id="tnote">–</div><div class="tsub"><span class="tcents" id="tcents"></span></div></div></div>' +
        '<div class="tstrobe" id="tstrobe" aria-hidden="true"><i></i></div>' +
        '<div class="thint" id="thint" aria-live="polite"></div>';
    }
    var html;
    if (compact) {
      html = '<div class="tw">' + dialHTML() +
        '<div class="tsrow" role="group" aria-label="Strings">' + info.map(stringBtn).join('') + '</div>' +
        '<div id="tmic"></div><p class="small muted tstat" id="tstat"></p></div>';
    } else {
      html = '<div class="tuner2">' +
        '<section class="tcard tdisp" aria-label="Tuner display">' + dialHTML() +
          '<div class="tfreq" id="tfreq"></div>' +
          '<div id="tmic"></div>' +
        '</section>' +
        '<section class="tcard tside" aria-label="Strings and settings">' +
          '<div class="thead" role="group" aria-label="Strings"><div class="thcol">' + [4, 5, 6].map(function (s) { return stringBtn(info[6 - s]); }).join('') + '</div>' +
          '<div class="thmid">' + headstockSVG() + '</div>' +
          '<div class="thcol">' + [3, 2, 1].map(function (s) { return stringBtn(info[6 - s]); }).join('') + '</div></div>' +
          '<p class="small tstat" id="tstat" aria-live="polite"></p>' +
          '<div class="tprog" id="tprog"></div>' +
          controlsHTML() +
        '</section>' +
        '<div id="tparty"></div>' +
      '</div>';
    }
    root.innerHTML = html;
    var $ = function (sel) { return root.querySelector(sel); };
    var needle = $('.tgneedle'), gauge = $('#tgauge'), strobe = $('#tstrobe i');

    /* ---- painting ---- */
    function noteLabel(m) {
      var pc = ((Math.round(m) % 12) + 12) % 12;
      var flats = info[0].flats;
      return (flats ? FLAT : SHARP)[pc];
    }
    var lastPaint = { note: null, cls: '', cents: null, hint: null, s: null };
    function paintReading(st) {
      var c = st.cur, noteEl = $('#tnote'), centsEl = $('#tcents'), hintEl = $('#thint'), freqEl = $('#tfreq');
      var cls = !c || st.idle ? 'idle' : st.held ? 'held' : 'live';
      var inTune = c && !st.idle && st.inTune;
      root.classList.toggle('t-in', !!inTune);
      root.classList.toggle('t-idle', cls === 'idle');
      root.classList.toggle('t-held', cls === 'held');
      if (!c) {
        if (lastPaint.note !== 'none') {
          noteEl.innerHTML = '–'; centsEl.textContent = ''; if (freqEl) freqEl.textContent = '';
          hintEl.innerHTML = micOn() ? '<span class="muted">Pluck one string and let it ring</span>' : '';
          lastPaint.note = 'none';
        }
        return;
      }
      var name = c.s ? info[6 - c.s].name : noteLabel(c.note);
      var key = name + octaveOf(c.note);
      if (lastPaint.note !== key) { noteEl.innerHTML = ui.esc(name) + '<sub>' + octaveOf(c.note) + '</sub>'; lastPaint.note = key; }
      // whole cents with a little hysteresis, so the number does not flicker between two values
      var cr = lastPaint.cr;
      if (cr === null || cr === undefined || lastPaint.crKey !== key || Math.abs(c.cents - cr) > 0.75) cr = Math.round(c.cents);
      lastPaint.cr = cr; lastPaint.crKey = key;
      var ctext = st.idle ? '' : (Math.abs(c.cents) > 99.5 ? (c.cents > 0 ? '+' : '−') + (Math.abs(c.cents) / 100).toFixed(1) + ' semitones' : (cr > 0 ? '+' : cr < 0 ? '−' : '±') + Math.abs(cr) + ' cents');
      if (centsEl.textContent !== ctext) centsEl.textContent = ctext;
      if (freqEl) {
        var ft = st.idle ? '' : c.freq.toFixed(1) + ' Hz · target ' + freqOf(c.target, core.a4).toFixed(1) + ' Hz';
        if (freqEl.textContent !== ft) freqEl.textContent = ft;
      }
      var h;
      if (st.idle) h = '<span class="muted">Pluck ' + (core.lock ? 'string ' + core.lock : 'a string') + ' again</span>';
      else if (inTune) h = '<span class="tok">' + ui.icon('check', 20) + ' In tune</span>';
      else if (c.cents < 0) h = '<span class="tup">' + arrow('up') + (c.s ? 'Tighten' : 'Too low') + (Math.abs(c.cents) > 50 ? ' (a lot)' : Math.abs(c.cents) < 10 ? ' a little' : '') + '</span>';
      else h = '<span class="tdown">' + arrow('down') + (c.s ? 'Loosen' : 'Too high') + (Math.abs(c.cents) > 50 ? ' (a lot)' : Math.abs(c.cents) < 10 ? ' a little' : '') + '</span>';
      if (lastPaint.hint !== h) { hintEl.innerHTML = h; lastPaint.hint = h; }
      if (lastPaint.s !== c.s) {
        ui.$$('.tsbtn', root).forEach(function (b) { b.classList.toggle('near', +b.getAttribute('data-s') === c.s); });
        ui.$$('.thstr', root).forEach(function (l) { l.classList.toggle('near', +l.getAttribute('data-hs') === c.s); });
        lastPaint.s = c.s;
      }
    }
    function arrow(dir) {
      return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        (dir === 'up' ? '<path d="M12 20V5M5 11l7-7 7 7"/>' : '<path d="M12 4v15M5 13l7 7 7-7"/>') + '</svg>';
    }
    function paintStrings() {
      ui.$$('.tsbtn', root).forEach(function (b) {
        var s = +b.getAttribute('data-s');
        b.classList.toggle('done', !!core.done[s]);
        b.classList.toggle('lock', core.lock === s);
        b.setAttribute('aria-pressed', core.lock === s ? 'true' : 'false');
      });
      ui.$$('.thstr', root).forEach(function (l) { l.classList.toggle('done', !!core.done[+l.getAttribute('data-hs')]); });
      var n = 0; for (var s = 1; s <= 6; s++) if (core.done[s]) n++;
      var prog = $('#tprog');
      if (prog) prog.innerHTML = '<div class="bar" aria-label="' + n + ' of 6 strings in tune"><i style="width:' + (n / 6 * 100) + '%"></i></div><span class="small muted">' + n + ' of 6 strings in tune</span>';
      paintStatus();
    }
    function paintStatus() {
      var stEl = $('#tstat'); if (!stEl) return;
      var t;
      if (refPlaying) t = 'Playing the reference note for string ' + refPlaying + '…';
      else if (core.mode === 'chromatic') t = 'Chromatic: shows the nearest note for anything you play.';
      else if (core.lock) t = 'Locked on string ' + core.lock + ' (' + info[6 - core.lock].name + '). Tap it again to go back to automatic.';
      else t = compact ? 'Pluck any string, or tap one to hear it.' : 'Automatic: pluck any string. Tap a string to lock onto it and hear how it should sound.';
      stEl.textContent = t;
    }

    /* ---- animation: needle eases toward the filtered reading; strobe stripes drift with the offset ---- */
    var target = { deg: 0, cents: 0, active: false };
    function frame() {
      if (destroyed) return;
      raf = requestAnimationFrame(frame);
      var t = now(), dt = Math.min(0.1, t - disp.t); disp.t = t;
      var st = core.state(t);
      if (st.cur && !st.idle) { target.deg = centsDeg(st.cur.cents); target.cents = st.cur.cents; target.active = true; }
      else { target.deg = 0; target.cents = 0; target.active = false; }
      var k = 1 - Math.exp(-dt / (target.active ? 0.045 : 0.25));
      disp.deg += (target.deg - disp.deg) * k;
      if (needle) needle.setAttribute('transform', 'rotate(' + disp.deg.toFixed(2) + ' ' + GX + ' ' + GY + ')');
      if (strobe && !reduced) {
        var c = target.active ? clamp(target.cents, -50, 50) : 0;
        var v = Math.abs(c) <= core.tol * 0.5 ? 0 : c * 3.2;   // px/s; still when dead on
        disp.strobe = (disp.strobe + v * dt) % 48;
        strobe.style.transform = 'translateX(' + (disp.strobe - 48).toFixed(1) + 'px)';
      }
      paintReading(st);
    }

    /* ---- pitch stream ---- */
    function onPitch(p) {
      if (refPlaying) p = null;
      core.justDone = null;
      core.feed(p, now());
      if (core.justDone) {
        var s = core.justDone;
        paintStrings();
        var b = root.querySelector('.tsbtn[data-s="' + s + '"]'); if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
        if (opts.onString) try { opts.onString(s); } catch (e) { console.error(e); }
        if (core.allDone() && !celebrated) celebrate();
      }
    }
    function micOn() { return PA.input.state.mic.status === 'on'; }
    function paintMic() {
      var box = $('#tmic'); if (!box) return;
      var s = PA.input.state.mic;
      root.classList.toggle('t-nomic', s.status !== 'on');
      lastPaint.note = null; lastPaint.hint = null;
      if (s.status === 'on') {
        if (!box.querySelector('.tlive')) box.innerHTML = '<div class="tlive"><span class="ldot"></span><span>Listening</span><span class="meter" aria-hidden="true"><i></i></span></div>';
        return;
      }
      var blocked = s.status === 'denied' || s.status === 'unsupported';
      var h = '<div class="tmicbox' + (blocked ? ' blocked' : '') + '">';
      if (blocked) {
        h += '<p><b>The microphone is blocked.</b> ' + ui.esc(s.message || '') + '</p>' +
          '<ul class="small"><li>Chrome / Edge: click the icon left of the address bar, set Microphone to Allow, then reload.</li>' +
          '<li>Safari on iPad / iPhone: tap “aA” in the address bar → Website Settings → Microphone → Allow.</li>' +
          '<li>Make sure no other app is using the microphone.</li></ul>' +
          '<p class="small muted">You can still tune by ear: tap a string to hear its note, then match it.</p>' +
          '<div class="row"><button class="btn primary" data-micbtn>' + ui.icon('mic') + 'Try again</button></div>';
        if (PA.input.inFrame()) h += '<div class="tdl"></div>';
      } else if (s.status === 'asking') {
        h += '<p class="tmicask">' + ui.icon('mic') + ' Allow the microphone when your browser asks…</p>';
      } else {
        h += '<button class="btn primary tmicbtn" data-micbtn>' + ui.icon('mic') + 'Turn on the microphone</button>' +
          (compact ? '' : '<p class="small muted">The tuner listens to your guitar. Nothing is recorded or sent anywhere.</p>');
      }
      box.innerHTML = h + '</div>';
      var b = box.querySelector('[data-micbtn]');
      // the help for a blocked mic is shown right here, so ask the browser directly (no extra dialog)
      if (b) b.addEventListener('click', function () { PA.input.startMic(); });
      var dl = box.querySelector('.tdl'); if (dl) { dl.innerHTML = ui.downloadHelpHTML(); ui.bindDownload(dl); }
    }

    /* ---- reference tone + lock ---- */
    function playRef(s) {
      var m = info[6 - s].midi;
      PA.input.setDemoPlaying(true);
      refPlaying = s; paintStatus();
      PA.audio.noteOn(m, 0.85, 0, { dur: 1.8, key: 'tuner' });
      clearTimeout(refTimer);
      refTimer = setTimeout(function () { refPlaying = null; PA.input.setDemoPlaying(false); core.reset(); paintStatus(); }, 2300);
    }
    ui.$$('.tsbtn', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var s = +b.getAttribute('data-s');
        if (core.mode === 'chromatic') setMode('guitar');
        if (core.lock === s) { core.setLock(null); paintStrings(); return; }
        core.setLock(s); paintStrings();
        playRef(s);
      });
    });

    function celebrate() {
      celebrated = true;
      PA.store.setSetting('tunerDone', PA.store.today());
      if (opts.onDone) try { opts.onDone(); } catch (e) { console.error(e); }
      var party = $('#tparty');
      if (party) {
        var bits = '';
        for (var i = 0; i < 28; i++) bits += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;animation-delay:' + (Math.random() * 0.6).toFixed(2) + 's;background:' + ['var(--felt)', 'var(--ok)', 'var(--gold)', 'var(--hint)'][i % 4] + '"></i>';
        party.innerHTML = '<div class="tparty" role="status"><div class="tconf" aria-hidden="true">' + bits + '</div>' +
          '<div class="tpartyin">' + ui.icon('check', 30) + '<div><b>All six strings are in tune.</b><span>Your guitar is ready to play. Nice work!</span></div>' +
          '<button class="btn" id="tagain">Tune again</button></div></div>';
        party.querySelector('#tagain').addEventListener('click', function () { core.resetDone(); celebrated = false; party.innerHTML = ''; paintStrings(); });
      } else {
        var stEl = $('#tstat'); if (stEl) stEl.innerHTML = '<b class="tokc">All six strings are in tune!</b>';
      }
    }

    /* ---- controls (full view) ---- */
    function setMode(m) {
      core.mode = m; core.setLock(null); core.reset();
      root.classList.toggle('t-chromatic', m === 'chromatic');
      var seg = $('#tmode'); if (seg) ui.$$('button', seg).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === m); });
      paintStrings();
    }
    function setTuning(id) {
      tuningId = id; info = tuningInfo(id);
      core.setTuning(info.map(function (x) { return x.midi; })); core.setLock(null);
      ui.$$('.tsbtn', root).forEach(function (b) {
        var x = info[6 - +b.getAttribute('data-s')];
        b.querySelector('b').textContent = x.name;
        b.setAttribute('aria-label', 'String ' + x.s + ', ' + x.name + '. Tap to lock and hear it');
      });
      celebrated = false; var party = $('#tparty'); if (party) party.innerHTML = '';
      lastPaint.note = null; paintStrings();
    }
    function setA4(v) {
      a4 = clamp(Math.round(v), 430, 450);
      PA.store.setSetting('tuning', a4);
      var l = PA.input.micListener && PA.input.micListener(); if (l && l.setTuning) l.setTuning(a4);
      core.setA4(a4);
      var e = $('#ta4v'); if (e) e.textContent = a4 + ' Hz';
    }
    if (!compact) {
      ui.$$('#tmode button', root).forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-v')); }); });
      $('#ttun').addEventListener('change', function (e) { PA.store.setSetting('tuningId', e.target.value); setTuning(e.target.value); });
      $('#ta4m').addEventListener('click', function () { setA4(a4 - 1); });
      $('#ta4p').addEventListener('click', function () { setA4(a4 + 1); });
      $('#ta4v').textContent = a4 + ' Hz';
      setMode(core.mode);
    }

    offs.push(PA.input.onPitch(onPitch));
    offs.push(PA.input.onStatus(paintMic));
    offs.push(PA.input.onLevel(function (rms) { var m = root.querySelector('.tlive .meter i'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; }));
    paintMic(); paintStrings();
    raf = requestAnimationFrame(frame);

    return {
      core: core,
      destroy: function () {
        if (destroyed) return;
        destroyed = true; cancelAnimationFrame(raf); clearTimeout(refTimer);
        if (refPlaying) { refPlaying = null; PA.input.setDemoPlaying(false); }
        offs.forEach(function (f) { f(); }); offs = [];
        root.innerHTML = '';
      },
      reset: function () { core.resetDone(); core.reset(); celebrated = false; paintStrings(); },
      allDone: function () { return core.allDone(); }
    };
  }

  /* compact tuner for lessons: returns {destroy, reset, allDone} */
  ui.tunerWidget = function (el, opts) {
    opts = opts || {};
    var o = {}; for (var k in opts) o[k] = opts[k];
    o.compact = true;
    if (!o.tolerance) o.tolerance = 5;
    el.classList.add('tuner-embed');
    return createTuner(el, o);
  };
  ui.TunerCore = TunerCore;

  PA.views.tuner = {
    render: function (el) {
      ui.setTop('<h1>Tuner</h1>');
      var last = PA.store.settings().tunerDone;
      el.innerHTML = '<div id="tunerbox"></div>' +
        '<details class="card ttips"><summary><b>How to tune</b>' + (last === PA.store.today() ? ' <span class="pill">Tuned today</span>' : '') + '</summary>' +
        '<ol class="small"><li>Turn on the microphone and hold the guitar about an arm’s length from your device.</li>' +
        '<li>Pluck one string at a time, firmly, and let it ring. Mute the other strings with your hand.</li>' +
        '<li><b>Tighten</b> the string (raise the pitch) when the needle is left of centre, <b>loosen</b> it when it is right. Turn the peg slowly.</li>' +
        '<li>Always finish by tuning <i>up</i> to the note: if you go too high, loosen a bit below and come back up. The string holds its tuning better.</li>' +
        '<li>Each string gets a tick when it has stayed in tune (green, within ±3 cents) for half a second.</li></ol>' +
        '<p class="small muted">Tap a string button to lock the tuner onto that string and hear its note. Low strings ring with strong overtones; the tuner always measures the note itself.</p></details>';
      this.t = createTuner(el.querySelector('#tunerbox'), {});
    },
    leave: function () { if (this.t) this.t.destroy(); this.t = null; }
  };
})();
