/* Keystone Guitar — song practice: scrolling tab, chord lane, fretboard, Listen / Wait / Play-along modes,
   tempo, loop, metronome, scoring */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  var MODES = [['listen', 'Listen'], ['wait', 'Wait for me'], ['play', 'Play along']];

  PA.views.practice = {
    full: true, focus: true,
    render: function (el) {
      var self = this;
      this.alive = true;
      el.innerHTML = '<div class="pr"><div class="prhead"><button class="btn ghost icon" id="pback" aria-label="Back">' + ui.icon('back') + '</button><h2 id="ptitle">Loading…</h2></div></div>';
      el.querySelector('#pback').addEventListener('click', function () { self.back(); });
      var id = ui.state.songId;
      if (!id || !PA.getScore) { el.querySelector('#ptitle').textContent = 'No song selected'; return; }
      PA.getScore(id).then(function (sc) {
        if (!self.alive) return;
        if (!sc) { el.querySelector('#ptitle').textContent = 'That song could not be found'; return; }
        self.setup(el, sc);
      }).catch(function (e) { console.error(e); el.querySelector('#ptitle').textContent = 'That song could not be opened'; });
    },
    back: function () {
      if (ui.state.lessonReturn) ui.go('lesson'); else ui.go('songs');
    },
    leave: function () {
      this.alive = false;
      if (this.p) this.p.destroy();
      this.p = null;
    },
    setup: function (el, sc) {
      this.p = new Player(el, sc, this);
    }
  };

  function fmtTime(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2); }

  function Player(el, sc, view) {
    var self = this;
    this.el = el; this.sc = sc; this.view = view;
    this.mode = PA.store.settings().practiceMode || 'wait';
    this.tempo = 1; this.metro = PA.store.settings().practiceMetro !== false;
    this.offs = []; this.timers = []; this.raf = 0;
    this.pos = 0;                 // current beat
    this.loop = null;             // {a, b} in beats
    this.running = false;
    this.prep();
    this.build();
    this.toMode(this.mode, true);
  }

  Player.prototype.prep = function () {
    var sc = this.sc;
    var ts = sc.timeSig || [4, 4];
    this.barBeats = ts[0] * 4 / ts[1];
    this.total = Math.max(sc.totalBeats || 0, this.barBeats);
    // note groups (simultaneous onsets)
    var groups = [], map = {};
    (sc.notes || []).forEach(function (n, i) {
      var k = Math.round(n.t * 1000);
      if (map[k] === undefined) { map[k] = groups.length; groups.push({ t: n.t, d: n.d, idx: [], midis: [], pos: [] }); }
      var g = groups[map[k]];
      g.idx.push(i); g.d = Math.min(g.d, n.d);
      if (n.midi != null && !n.dead) { g.midis.push(n.midi); g.pos.push({ s: n.s, f: n.f }); }
    });
    groups.sort(function (a, b) { return a.t - b.t; });
    this.groups = groups.filter(function (g) { return g.midis.length; });
    // chord events with voicings
    var tun = sc.tuning, capo = sc.capo || 0;
    this.chords = (sc.chords || []).filter(function (c) { return c.symbol; }).map(function (c) {
      var v = ui.voicingFor(c.symbol, c.voicing === null || c.voicing === undefined ? undefined : c.voicing);
      var notes = v ? ui.voicingNotes(v, tun, capo) : [];
      return { t: c.t, d: c.d, symbol: c.symbol, v: v, notes: notes, midis: notes.map(function (n) { return n.midi; }) };
    });
    this.strumOnly = !this.groups.length && this.chords.length > 0;
  };

  Player.prototype.build = function () {
    var sc = this.sc, self = this, meta = sc.meta || {};
    var imported = /^imp-/.test(sc.id || '');
    var h = '<div class="pr">' +
      '<div class="prhead"><button class="btn ghost icon" id="pback" aria-label="Back">' + ui.icon('back') + '</button>' +
      '<h2>' + ui.esc(sc.title) + '<small class="muted" style="font:500 13px var(--text);margin-left:8px">' + ui.esc([sc.composer, sc.key, sc.capo ? 'Capo ' + sc.capo : '', meta.tuning && meta.tuning !== 'standard' ? (PA.guitar.TUNINGS[meta.tuning] || {}).name : ''].filter(Boolean).join(' · ')) + '</small></h2>' +
      '<span class="listen"><span id="pmic"></span><span class="meter"><i id="pmeter"></i></span></span>' +
      (ui.state.lessonReturn ? '<button class="btn small primary" id="pret">Back to lesson</button>' : '') + '</div>' +
      '<div class="prctl">' +
      '<button class="btn primary" id="pplay">' + ui.icon('playtri') + '<span>Play</span></button>' +
      '<button class="btn icon" id="prestart" aria-label="Back to start">' + ui.icon('restart') + '</button>' +
      '<div class="seg" id="pmode">' + MODES.map(function (m) { return '<button data-m="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '<label class="tempo">Tempo <input type="range" id="ptempo" min="30" max="150" step="5" value="100" aria-label="Tempo percent"><output id="ptv">100%</output></label>' +
      '<button class="btn small" id="pmet" aria-pressed="false">Click</button>' +
      '<button class="btn small" id="ploop" aria-pressed="false">' + ui.icon('loop') + '<span>Loop</span></button>' +
      '<span id="ploopsel" style="display:none" class="row"><select id="pla" aria-label="Loop from bar"></select><select id="plb" aria-label="Loop to bar"></select></span>' +
      '<button class="btn small" id="pnames" aria-pressed="false">Note names</button>' +
      (imported ? '<button class="btn small ghost" id="pdel" aria-label="Delete this imported song">' + ui.icon('trash') + '</button>' : '') +
      '</div>' +
      '<div class="scrub" id="pscrub"><b id="ploopbar" style="display:none"></b><i id="pprog"></i></div>' +
      '<div class="prbody">' +
      '<div class="prinfo"><span class="pill" id="pstat"></span><span class="pill" id="ptime"></span><span id="pmsg" class="small"></span></div>' +
      '<div id="ptab" class="prtab"></div>' +
      '<div class="prlow">' +
      (this.chords.length ? '<div class="prchords"><div id="pcd"></div><div id="pcdn" class="prnext"></div></div>' : '') +
      '<div class="prfb" id="pfb"></div></div>' +
      (meta.about ? '<p class="small muted prabout">' + ui.esc(meta.about) + '</p>' : '') +
      ((sc.warnings || []).length ? '<details class="small prabout"><summary>Import notes</summary><ul>' + sc.warnings.map(function (w) { return '<li>' + ui.esc(w) + '</li>'; }).join('') + '</ul></details>' : '') +
      '</div><div class="countin" id="pcount" style="display:none"></div></div>';
    this.el.innerHTML = h;
    var $ = function (s) { return self.el.querySelector(s); };
    this.$ = $;
    $('#pback').addEventListener('click', function () { self.view.back(); });
    if ($('#pret')) $('#pret').addEventListener('click', function () { ui.go('lesson'); });
    $('#pplay').addEventListener('click', function () { if (self.running) self.pause(); else self.start(); });
    $('#prestart').addEventListener('click', function () { self.pause(); self.seek(self.loop ? self.loop.a : 0); self.resetScore(); });
    ui.$$('[data-m]', this.el).forEach(function (b) { b.addEventListener('click', function () { self.toMode(b.getAttribute('data-m')); }); });
    $('#ptempo').addEventListener('input', function (e) {
      var v = +e.target.value; $('#ptv').textContent = v + '%';
      var wasRunning = self.running && self.mode !== 'wait';
      if (wasRunning) self.pause();
      self.tempo = v / 100; self.paintTime();
      if (wasRunning) self.start();
    });
    $('#pmet').addEventListener('click', function () { self.metro = !self.metro; PA.store.setSetting('practiceMetro', self.metro); self.paintToggles(); if (self.running && self.mode !== 'wait') { self.pause(); self.start(); } });
    $('#pnames').addEventListener('click', function () { PA.store.setSetting('tabNames', !PA.store.settings().tabNames); self.renderTab(); self.paintToggles(); });
    // loop
    var bars = Math.ceil(this.total / this.barBeats - 1e-6), opts = '';
    for (var b = 1; b <= bars; b++) opts += '<option value="' + b + '">Bar ' + b + '</option>';
    $('#pla').innerHTML = opts; $('#plb').innerHTML = opts;
    $('#ploop').addEventListener('click', function () {
      if (self.loop) { self.loop = null; }
      else {
        var cur = Math.floor(self.pos / self.barBeats) + 1;
        self.loop = { a: (cur - 1) * self.barBeats, b: Math.min(self.total, (cur + 1) * self.barBeats) };
        $('#pla').value = cur; $('#plb').value = Math.min(bars, cur + 1);
      }
      self.applyLoop();
    });
    function onLoopSel() {
      var a = +$('#pla').value, bb = +$('#plb').value;
      if (bb < a) { bb = a; $('#plb').value = a; }
      self.loop = { a: (a - 1) * self.barBeats, b: Math.min(self.total, bb * self.barBeats) };
      self.applyLoop(); self.pause(); self.seek(self.loop.a);
    }
    $('#pla').addEventListener('change', onLoopSel); $('#plb').addEventListener('change', onLoopSel);
    $('#pscrub').addEventListener('click', function (e) {
      var r = e.currentTarget.getBoundingClientRect();
      self.pause(); self.seek((e.clientX - r.left) / r.width * self.total);
    });
    if ($('#pdel')) $('#pdel').addEventListener('click', function () {
      var m = ui.modal('<h2>Delete this song?</h2><p class="muted">It is removed from this device.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-close>Cancel</button><button class="btn primary" id="dly">Delete</button></div>');
      m.el.querySelector('#dly').addEventListener('click', function () { PA.library.remove(self.sc.id).then(function () { PA.forgetScore && PA.forgetScore(self.sc.id); m.close(); ui.go('songs'); }); });
    });
    // fretboard
    var fr = this.fretRange();
    var fbo = { from: fr.from, to: fr.to, capo: this.sc.capo || 0, tuning: this.sc.tuning, onTap: function (p) { self.onTap(p); }, input: false };
    this.fb = PA.steps && PA.steps.makeFretboard ? PA.steps.makeFretboard($('#pfb'), { cleanup: function (f) { self.offs.push(f); } }, fbo) : new PA.Fretboard($('#pfb'), fbo);
    // mic
    this.offs.push(PA.input.onStatus(function () { self.paintMic(); }));
    this.offs.push(PA.input.onLevel(function (rms) { var m = $('#pmeter'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; }));
    this.offs.push(PA.input.subscribe(function (e) { if (e.type === 'on' && e.source !== 'screen') self.onHeard(e.midi, e.source); }));
    this.paintMic();
    this.renderTab();
    this.paintToggles();
    this.resetScore();
    this.seek(0);
    this.startedAt = Date.now();
  };

  Player.prototype.fretRange = function () {
    var fr = [];
    (this.sc.notes || []).forEach(function (n) { if (typeof n.f === 'number') fr.push(n.f); });
    this.chords.forEach(function (c) { if (c.v) c.v.frets.forEach(function (f) { if (f >= 0) fr.push(f); }); });
    var hi = fr.length ? Math.max.apply(null, fr) : 5;
    if (hi <= 12) return { from: 0, to: Math.max(5, Math.min(12, hi + 1)) };
    var lo = Math.min.apply(null, fr.filter(function (f) { return f > 0; }));
    return lo <= 3 ? { from: 0, to: Math.min(24, hi + 1) } : { from: Math.max(1, lo - 1), to: Math.min(24, Math.max(lo + 6, hi + 1)) };
  };

  Player.prototype.renderTab = function () {
    var self = this;
    this.tab = new PA.TabView(this.$('#ptab'), this.sc, {
      ppb: this.sc.notes && this.sc.notes.length > 0 ? 72 : 56, names: !!PA.store.settings().tabNames,
      onSeek: function (beat) { self.pause(); self.seek(beat); }
    });
    if (this.loop) this.tab.setLoop(this.loop.a, this.loop.b);
    this.tab.setCursor(this.pos);
    this.paintMarks();
  };

  Player.prototype.paintToggles = function () {
    var $ = this.$;
    $('#pmet').classList.toggle('on', this.metro); $('#pmet').setAttribute('aria-pressed', this.metro);
    $('#pmet').style.display = this.mode === 'wait' ? 'none' : '';
    var nm = !!PA.store.settings().tabNames;
    $('#pnames').classList.toggle('on', nm); $('#pnames').setAttribute('aria-pressed', nm);
    $('#ploop').classList.toggle('on', !!this.loop); $('#ploop').setAttribute('aria-pressed', !!this.loop);
    $('#ploopsel').style.display = this.loop ? '' : 'none';
    ui.$$('[data-m]', this.el).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-m') === this.mode); }, this);
  };
  Player.prototype.applyLoop = function () {
    var $ = this.$, lb = $('#ploopbar');
    if (this.loop) { lb.style.display = ''; lb.style.left = (this.loop.a / this.total * 100) + '%'; lb.style.width = ((this.loop.b - this.loop.a) / this.total * 100) + '%'; this.tab.setLoop(this.loop.a, this.loop.b); }
    else { lb.style.display = 'none'; this.tab.setLoop(null); }
    this.paintToggles();
  };
  Player.prototype.paintMic = function () {
    var $ = this.$, self = this, on = PA.input.state.mic.status === 'on';
    var box = $('#pmic'); if (!box) return;
    box.innerHTML = on ? '<span class="small">Listening</span>' : '<button class="btn small" id="pmicon">' + ui.icon('mic') + 'Turn on mic</button>';
    var b = $('#pmicon'); if (b) b.addEventListener('click', function () { ui.ensureMic(); });
  };

  Player.prototype.bpm = function () { return (this.sc.bpm || 90) * this.tempo; };
  Player.prototype.paintTime = function () {
    var spb = 60 / this.bpm();
    this.$('#ptime').textContent = fmtTime(this.pos * spb) + ' / ' + fmtTime(this.total * spb) + ' · ' + Math.round(this.bpm()) + ' bpm';
    this.$('#pprog').style.width = Math.min(100, this.pos / this.total * 100) + '%';
  };
  Player.prototype.setMsg = function (t, cls) { var m = this.$('#pmsg'); m.textContent = t || ''; m.className = 'small ' + (cls || ''); };

  /* ---------- score ---------- */
  Player.prototype.resetScore = function () {
    this.hits = 0; this.miss = 0; this.wrong = 0;
    this.graded = {};      // key -> 'good' | 'bad'
    if (this.tab) this.tab.clearMarks();
    this.paintStat();
  };
  Player.prototype.paintStat = function () {
    var t = this.hits + this.miss + this.wrong;
    var st = this.mode === 'listen' ? 'Listen and follow the tab' : t ? Math.round(this.hits / t * 100) + '% · ' + this.hits + ' right' : (this.strumOnly ? 'Chord changes' : 'Notes') + ' are checked as you play';
    this.$('#pstat').textContent = st;
  };
  Player.prototype.paintMarks = function () {
    var self = this;
    Object.keys(this.graded || {}).forEach(function (k) {
      var parts = k.split(':');
      if (parts[0] === 'g') self.tab.markGroup(self.tab.groups.findIndex(function (g) { return Math.abs(g.t - self.groups[+parts[1]].t) < 1e-3; }), self.graded[k]);
    });
  };

  /* ---------- modes ---------- */
  Player.prototype.toMode = function (m, initial) {
    this.pause();
    this.mode = m;
    if (!initial) PA.store.setSetting('practiceMode', m);
    this.resetScore();
    this.paintToggles();
    this.seek(this.loop ? this.loop.a : (initial ? 0 : this.pos));
    var help = {
      listen: 'Press Play to hear the song while the tab scrolls.',
      wait: this.strumOnly ? 'Strum each chord. The song moves on when it hears the right chord.' : 'Play each note. The tab waits until it hears the right one.',
      play: 'Play in time with the song. Your notes are checked as they go by.'
    }[m];
    this.setMsg(help);
    if (m !== 'listen' && PA.input.state.mic.status !== 'on' && !initial) this.setMsg(help + ' Turn on the mic so the app can hear you, or tap the fretboard.');
  };

  Player.prototype.seek = function (beat) {
    this.pos = Math.max(0, Math.min(this.total, beat));
    if (this.tab) this.tab.setCursor(this.pos);
    this.waitIdx = null;
    this.showAt(this.pos);
    this.paintTime();
  };

  /* fretboard + chord panel for a beat position */
  Player.prototype.showAt = function (beat) {
    var marks = [];
    var gi = this.groupIndexAt(beat), g = this.groups[gi], nx = this.groups[gi + 1];
    if (this.mode === 'wait' && this.waitIdx !== null && this.waitIdx !== undefined) { g = this.groups[this.waitIdx]; nx = this.groups[this.waitIdx + 1]; }
    var ci = this.chordIndexAt(beat), c = this.chords[ci];
    if (this.strumOnly && c && c.v) marks = PA.Fretboard.voicingMarks(c.v, 'chord', true);
    else {
      if (nx && g && nx.t - g.t < this.barBeats * 2) nx.pos.forEach(function (p) { marks.push({ s: p.s, f: p.f, cls: 'ghost' }); });
      if (g) g.pos.forEach(function (p) { marks.push({ s: p.s, f: p.f, cls: 'cur' }); });
    }
    if (this.fb) this.fb.set(marks);
    if (this.chords.length) {
      var cd = this.$('#pcd'), cn = this.$('#pcdn');
      if (c && c !== this.shownChord) {
        this.shownChord = c;
        cd.innerHTML = c.v ? ui.chordDiagram(c.v, { title: c.symbol, size: 116 }) : '<b class="bigchord">' + ui.esc(c.symbol) + '</b>';
        var n = null; for (var q = ci + 1; q < this.chords.length; q++) if (this.chords[q].symbol !== c.symbol) { n = this.chords[q]; break; }
        cn.innerHTML = n ? '<span class="small muted">Next</span><b>' + ui.esc(n.symbol) + '</b>' : '';
      }
    }
  };
  Player.prototype.groupIndexAt = function (beat) {
    var gs = this.groups;
    for (var i = 0; i < gs.length; i++) if (gs[i].t >= beat - 1e-6) return i;
    return gs.length;
  };
  Player.prototype.chordIndexAt = function (beat) {
    var cs = this.chords, best = 0;
    for (var i = 0; i < cs.length; i++) if (cs[i].t <= beat + 1e-6) best = i;
    return best;
  };

  /* ---------- run ---------- */
  Player.prototype.start = function () {
    if (this.running) return;
    PA.audio.ensure();
    if (this.pos >= this.total - 1e-3) this.seek(this.loop ? this.loop.a : 0);
    if (this.loop && (this.pos < this.loop.a || this.pos >= this.loop.b)) this.seek(this.loop.a);
    this.running = true;
    this.$('#pplay').innerHTML = ui.icon('pause') + '<span>Pause</span>';
    if (this.mode === 'wait') this.startWait();
    else this.startTimed();
  };
  Player.prototype.pause = function () {
    var wasRunning = this.running;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.timers.forEach(clearTimeout); this.timers = [];
    if (this.ctl) { this.ctl.stop(); this.ctl = null; }
    if (this.met) { this.met.stop(); this.met = null; }
    if (this.waitPoll) { clearInterval(this.waitPoll); this.waitPoll = null; }
    PA.input.setDemoPlaying(false);
    PA.audio.allOff();
    var c = this.$('#pcount'); if (c) c.style.display = 'none';
    var pb = this.$('#pplay'); if (pb) pb.innerHTML = ui.icon('playtri') + '<span>' + (wasRunning || this.pos > 0 ? 'Play' : 'Play') + '</span>';
  };

  /* events to sound from a beat */
  Player.prototype.events = function (from, to) {
    var out = [], self = this;
    if (!this.strumOnly) {
      this.groups.forEach(function (g) {
        if (g.t < from - 1e-6 || g.t >= to - 1e-6) return;
        var notes = g.pos.map(function (p, k) { return { midi: g.midis[k], s: p.s }; });
        out.push({ t: g.t - from, d: g.d, notes: notes, strum: notes.length >= 3 ? 'D' : null, ring: notes.length >= 3 });
      });
    }
    // chord accompaniment / strums
    (this.sc.strums || []).forEach(function (st) {
      if (st.t < from - 1e-6 || st.t >= to - 1e-6) return;
      var c = self.chords[self.chordIndexAt(st.t)];
      if (!c) return;
      out.push({ t: st.t - from, d: 0.5, notes: c.notes, strum: st.dir, mute: st.mute, ring: true, si: true, vel: self.strumOnly ? 0.75 : 0.4 });
    });
    if (this.strumOnly && !(this.sc.strums || []).length) {
      this.chords.forEach(function (c) { if (c.t >= from - 1e-6 && c.t < to - 1e-6) out.push({ t: c.t - from, d: c.d, notes: c.notes, strum: 'D', ring: true }); });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  };

  Player.prototype.startTimed = function () {
    var self = this, bpm = this.bpm(), spb = 60 / bpm;
    var from = this.pos, to = this.loop ? this.loop.b : this.total;
    var ctx = PA.audio.ensure();
    var countBeats = this.mode === 'play' && PA.store.settings().countIn !== false ? this.barBeats : 0;
    // align count-in to whole beats
    var t0 = ctx.currentTime + 0.15 + countBeats * spb;
    this.t0 = t0; this.from = from;
    if (this.metro || countBeats) {
      var ts = this.sc.timeSig || [4, 4], upb = ts[1] === 8 ? 2 : 1;   // clicks per quarter beat
      var met = new PA.audio.Metronome({ bpm: bpm * upb, beats: ts[0], volume: 0.35, accent: true });
      var phase = (from * upb) % 1, first = t0 - countBeats * spb + (phase > 1e-3 ? (1 - phase) * spb / upb : 0);
      met.start(first);
      // bar accent in step with the song's bars
      met.count = Math.round(((Math.ceil(from * upb - 1e-6) - countBeats * upb) % ts[0] + ts[0] * 8) % ts[0]);
      this.met = met;
      if (!this.metro) this.timers.push(setTimeout(function () { if (self.met) { self.met.stop(); self.met = null; } }, (countBeats * spb + 0.1) * 1000));
    }
    if (countBeats) {
      var cEl = this.$('#pcount');
      for (var k = 0; k < countBeats; k++) (function (k) {
        self.timers.push(setTimeout(function () { if (!self.running) return; cEl.style.display = ''; cEl.textContent = countBeats - k; }, Math.max(0, (t0 - (countBeats - k) * spb - ctx.currentTime) * 1000)));
      })(k);
      this.timers.push(setTimeout(function () { cEl.style.display = 'none'; }, Math.max(0, (t0 - ctx.currentTime) * 1000)));
    }
    var evs = this.events(from, to);
    var listen = this.mode === 'listen';
    if (listen) PA.input.setDemoPlaying(true);
    if (listen) {
      this.ctl = PA.audio.playEvents(evs, bpm, { delay: t0 - ctx.currentTime, totalBeats: to - from });
    } else if (this.sc.strums && this.sc.strums.length && !this.strumOnly) {
      // play-along with a melody: quiet strummed backing (the echo filter skips the app's own notes)
      this.ctl = PA.audio.playEvents(evs.filter(function (e) { return e.si; }), bpm, { delay: t0 - ctx.currentTime, totalBeats: to - from });
    }
    this.playGraded = {};
    this.heard = [];
    var lastShown = -1;
    var tick = function () {
      if (!self.running) return;
      var now = ctx.currentTime;
      var beat = from + (now - t0) / spb;
      if (beat >= from) {
        self.pos = Math.min(to, beat);
        self.tab.setCursor(self.pos);
        var gi = self.groupIndexAt(self.pos - 0.05);
        var key = gi + ':' + self.chordIndexAt(self.pos);
        if (key !== lastShown) { lastShown = key; self.showAt(self.pos - 0.05); }
        self.paintTime();
        if (self.mode === 'play') self.gradeTimed(beat, spb);
      }
      if (beat >= to) {
        if (self.loop) { self.pause(); self.seek(self.loop.a); if (self.mode === 'play') self.finishPass(true); self.start(); return; }
        self.pause();
        if (self.mode === 'play') self.finish(); else self.seek(0);
        return;
      }
      self.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  };

  /* play-along grading: a note group counts as hit if a matching note was heard within the window around it;
     chords (3+ notes) and chord-lane changes are checked with the chord detector shortly after they start */
  Player.prototype.gradeTimed = function (beat, spb) {
    var self = this, win = Math.max(0.2, 0.16 / spb);   // beats
    if (!this.strumOnly) {
      this.groups.forEach(function (g, gi) {
        if (self.playGraded['g' + gi] || g.t < self.from - 1e-6) return;
        if (self.loop && g.t >= self.loop.b) return;
        if (g.midis.length >= 3) {
          if (beat < g.t + 0.35 / spb) return;
          var cs = PA.input.chordState(g.midis);
          var ok = cs && cs.ok;
          if (!ok && beat < g.t + Math.max(0.8 / spb, win * 2)) return;
          self.gradeGroup(gi, ok ? 'good' : 'bad');
          return;
        }
        var hit = self.heard.some(function (h) { return Math.abs(h.beat - g.t) <= win && g.midis.some(function (m) { return PA.input.matches(m, h.midi, h.source); }); });
        if (hit) self.gradeGroup(gi, 'good');
        else if (beat > g.t + win) self.gradeGroup(gi, 'bad');
      });
    } else {
      this.chords.forEach(function (c, ci) {
        if (self.playGraded['c' + ci] || c.t < self.from - 1e-6) return;
        if (self.loop && c.t >= self.loop.b) return;
        var dur = Math.min(c.d, self.barBeats);
        if (beat < c.t + Math.min(dur * 0.5, 1.2 / spb)) return;
        var cs = PA.input.chordState(c.midis);
        if (cs && cs.ok) self.gradeChord(ci, 'good');
        else if (beat > c.t + dur * 0.9) self.gradeChord(ci, 'bad');
      });
    }
  };
  Player.prototype.gradeGroup = function (gi, res) {
    this.playGraded['g' + gi] = res; this.graded['g:' + gi] = res;
    if (res === 'good') this.hits++; else this.miss++;
    var g = this.groups[gi], tgi = this.tab.groups.findIndex(function (x) { return Math.abs(x.t - g.t) < 1e-3; });
    this.tab.markGroup(tgi, res);
    this.paintStat();
  };
  Player.prototype.gradeChord = function (ci, res) {
    this.playGraded['c' + ci] = res; this.graded['c:' + ci] = res;
    if (res === 'good') this.hits++; else this.miss++;
    var c = this.chords[ci], self = this;
    (this.sc.strums || []).forEach(function (st, i) { if (st.t >= c.t - 1e-6 && st.t < c.t + c.d - 1e-6) self.tab.markStrum(i, res); });
    this.paintStat();
  };

  Player.prototype.onHeard = function (midi, source) {
    if (!this.running) return;
    if (this.mode === 'play') {
      var ctx = PA.audio.ctx(), spb = 60 / this.bpm();
      var lat = source === 'mic' ? 0.07 : 0;
      this.heard.push({ midi: midi, source: source, beat: this.from + (ctx.currentTime - lat - this.t0) / spb });
      if (this.heard.length > 64) this.heard.shift();
    } else if (this.mode === 'wait') this.waitHeard(midi, source);
  };
  Player.prototype.onTap = function (p) {
    if (this.mode === 'listen') return;
    if (!this.running && this.mode === 'wait') this.start();
    this.onHeard(p.midi, 'screen');
  };

  /* ---------- wait mode ---------- */
  Player.prototype.startWait = function () {
    var self = this;
    if (this.strumOnly) {
      this.waitIdx = this.chordIndexAt(this.pos);
      if (this.chords[this.waitIdx] && this.chords[this.waitIdx].t < this.pos - 1e-6 && this.waitIdx < this.chords.length - 1) this.waitIdx++;
    } else this.waitIdx = this.groupIndexAt(this.pos);
    this.tapped = [];
    this.waitArm();
    this.waitPoll = setInterval(function () { self.waitCheckChord(); }, 90);
    if (PA.input.state.mic.status !== 'on') this.setMsg('Tap the glowing spot on the fretboard, or turn on the mic and play.');
    else this.setMsg(this.strumOnly ? 'Strum the chord shown.' : 'Play the highlighted note.');
  };
  Player.prototype.waitTarget = function () {
    return this.strumOnly ? this.chords[this.waitIdx] : this.groups[this.waitIdx];
  };
  Player.prototype.waitArm = function () {
    var tg = this.waitTarget();
    if (!tg || (this.loop && tg.t >= this.loop.b - 1e-6)) { this.waitEnd(); return; }
    this.pos = tg.t; this.tab.setCursor(tg.t);
    this.armedAt = Date.now();
    this.tapped = [];
    if (this.strumOnly) {
      var self = this;
      (this.sc.strums || []).forEach(function (st, i) { if (Math.abs(st.t - tg.t) < 1e-3) self.tab.markStrum(i, 'cur'); });
    } else {
      var tgi = this.tab.groups.findIndex(function (x) { return Math.abs(x.t - tg.t) < 1e-3; });
      this.tab.markGroup(tgi, 'cur');
    }
    this.showAt(tg.t);
    this.paintTime();
  };
  Player.prototype.waitHeard = function (midi, source) {
    var tg = this.waitTarget(); if (!tg) return;
    if (this.strumOnly) {
      if (source === 'screen') { this.tapped.push(midi); if (this.tapped.length >= 1) this.waitAdvance(true, true); }
      return;
    }
    var need = tg.midis;
    if (need.length === 1) {
      if (PA.input.matches(need[0], midi, source)) this.waitAdvance(true);
      else this.waitWrong(midi, source);
      return;
    }
    // several notes: accept taps/notes that cover the group within a short time
    if (need.some(function (m) { return PA.input.matches(m, midi, source); })) {
      this.tapped.push(midi);
      var self = this;
      var covered = need.every(function (m) { return self.tapped.some(function (t) { return PA.input.matches(m, t, source); }); });
      if (covered || (source === 'screen' && this.tapped.length >= need.length)) this.waitAdvance(true);
      else if (source === 'mic' && need.length === 2 && this.tapped.length >= 1 && Date.now() - this.armedAt > 300) { /* wait for chord detector */ }
    } else this.waitWrong(midi, source);
  };
  Player.prototype.waitCheckChord = function () {
    if (!this.running || this.mode !== 'wait') return;
    var tg = this.waitTarget(); if (!tg) return;
    var need = tg.midis; if (!need || need.length < 2) return;
    var cs = PA.input.chordState(need);
    if (cs && cs.ok && cs.strumT !== undefined && (!this.lastOkStrum || cs.strumT !== this.lastOkStrum)) {
      this.lastOkStrum = cs.strumT;
      this.waitAdvance(true);
    } else if (cs && cs.ready && !cs.ok && cs.strumT && cs.strumT !== this.lastBadStrum && this.strumOnly) {
      this.lastBadStrum = cs.strumT;
      var miss = (cs.missing || []).map(function (m) { return PA.theory.midiToName(m).replace(/-?\d+$/, ''); });
      this.setMsg(miss.length ? 'Not quite: I could not hear ' + miss.join(', ') + '. Check each string rings.' : 'Not quite. Check your fingers and strum again.', 'bad');
      this.wrong++; this.paintStat();
    }
  };
  Player.prototype.waitWrong = function (midi, source) {
    // ignore notes still ringing from the previous target, and very early detections
    var prev = this.groups[this.waitIdx - 1];
    if (prev && prev.midis.indexOf(midi) >= 0) return;
    if (Date.now() - this.armedAt < 120) return;
    this.wrong++;
    this.setMsg('That was ' + PA.theory.midiToName(midi) + '. Try ' + this.waitTarget().midis.map(function (m) { return PA.theory.midiToName(m); }).join(' + ') + '.', 'bad');
    this.paintStat();
  };
  Player.prototype.waitAdvance = function (good, tapped) {
    var tg = this.waitTarget(); if (!tg) return;
    var self = this;
    this.hits++;
    if (this.strumOnly) {
      this.graded['c:' + this.waitIdx] = 'good';
      (this.sc.strums || []).forEach(function (st, i) { if (st.t >= tg.t - 1e-6 && st.t < tg.t + tg.d - 1e-6) self.tab.markStrum(i, 'good'); });
      if (tapped) PA.audio.strum(tg.notes, { dir: 'D' });
    } else {
      var tgi = this.tab.groups.findIndex(function (x) { return Math.abs(x.t - tg.t) < 1e-3; });
      this.tab.markGroup(tgi, 'good');
      this.graded['g:' + this.waitIdx] = 'good';
    }
    this.setMsg(this.strumOnly ? 'Yes! ' + tg.symbol : '', 'ok');
    this.paintStat();
    this.waitIdx++;
    this.waitArm();
  };
  Player.prototype.waitEnd = function () {
    this.pause();
    if (this.loop) { this.seek(this.loop.a); this.setMsg('Loop done. Press Play to go again.', 'ok'); this.resetScore(); return; }
    this.pos = this.total; this.paintTime();
    this.finish();
  };

  Player.prototype.finishPass = function () { /* a loop pass in play-along: keep counting */ };

  Player.prototype.finish = function () {
    var t = this.hits + this.miss + this.wrong;
    var acc = t ? this.hits / t : 0;
    var stars = acc >= 0.9 ? 3 : acc >= 0.75 ? 2 : acc >= 0.5 ? 1 : 0;
    var id = this.sc.id, self = this;
    if (t) PA.store.completeSong(id, stars, acc);
    var inLesson = ui.state.lessonReturn && ui.state.lessonReturn.songId === id;
    if (inLesson && t) ui.state.songResult = { songId: id, acc: acc, stars: stars };
    var m = ui.modal('<div class="done-screen"><h2>' + (stars >= 2 ? 'Great playing!' : stars === 1 ? 'Nice work!' : 'Keep going!') + '</h2>' +
      '<div class="bigstars">' + [0, 1, 2].map(function (i) { return i < stars ? '★' : '<span class="off">★</span>'; }).join('') + '</div>' +
      '<p>' + (t ? Math.round(acc * 100) + '% right: ' + this.hits + ' of ' + t + (this.strumOnly ? ' chords' : ' notes') + ' at ' + Math.round(this.tempo * 100) + '% speed.' : 'Turn on the microphone or tap the fretboard so the app can score you.') + '</p>' +
      (stars < 3 && t ? '<p class="small muted">Tip: slow the tempo down, or loop the tricky bars, then speed up again.</p>' : '') +
      '<div class="row" style="justify-content:center">' + (inLesson ? '<button class="btn primary" id="dlesson">Back to lesson</button>' : '') +
      '<button class="btn' + (inLesson ? '' : ' primary') + '" id="dagain">' + ui.icon('restart') + 'Play again</button><button class="btn" data-close>Close</button></div></div>');
    m.el.querySelector('#dagain').addEventListener('click', function () { m.close(); self.resetScore(); self.seek(0); });
    var dl = m.el.querySelector('#dlesson'); if (dl) dl.addEventListener('click', function () { m.close(); ui.go('lesson'); });
  };

  Player.prototype.destroy = function () {
    this.pause();
    this.offs.forEach(function (f) { f(); });
    var mins = (Date.now() - (this.startedAt || Date.now())) / 60000;
    if (mins > 0.3 && PA.store.addMinutes) { /* minutes are counted from input activity */ }
  };
})();
