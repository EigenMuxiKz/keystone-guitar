/* Keystone Guitar — practice tools (#tools): metronome, fretboard trainer, ear training, strum trainer,
   scale explorer, one-minute chord changes, link to free play */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  var TOOLS = [
    { id: 'metronome', name: 'Metronome', icon: 'tools', desc: 'Steady clicks from 30 to 260 bpm, any time signature, tap tempo and a speed trainer.' },
    { id: 'fretboard', name: 'Fretboard trainer', icon: 'fret', desc: 'Learn every note on the neck: find it or name it against the clock.' },
    { id: 'ear', name: 'Ear training', icon: 'ear', desc: 'Intervals, chord types played on guitar, and play-it-back with your guitar.' },
    { id: 'strum', name: 'Strum trainer', icon: 'guitar', desc: 'Strumming patterns with a count-in. The mic checks your timing.' },
    { id: 'scales', name: 'Scale explorer', icon: 'play', desc: 'Any scale in any key: see the box, hear it, jam over a backing track.' },
    { id: 'changes', name: 'Chord changes', icon: 'chords', desc: 'One-minute changes: how many clean switches between two chords can you make?' }
  ];
  var ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var NAMES12 = ['C', 'C♯/D♭', 'D', 'D♯/E♭', 'E', 'F', 'F♯/G♭', 'G', 'G♯/A♭', 'A', 'A♯/B♭', 'B'];
  var NAT = [0, 2, 4, 5, 7, 9, 11];

  function pretty(s) { return PA.chordsUI ? PA.chordsUI.pretty(s) : s; }
  function noteNm(m) { return pretty(PA.theory.midiToName(m).replace(/-?\d+$/, '')); }
  function tuningId() { return PA.store.settings().tuningId || 'standard'; }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pickOne(a) { return a[rnd(a.length)]; }
  function tools() { var d = PA.store.data(); if (!d.tools) d.tools = {}; return d.tools; }
  function best(key) { var b = tools()[key]; return b ? b.best : null; }
  function saveBest(key, val) {
    var t = tools(), prev = t[key];
    if (!prev || val > prev.best) { t[key] = { best: val, at: Date.now() }; PA.store.save(); return true; }
    return false;
  }
  function seg(el, sel, val, onPick) {
    var sg = el.querySelector(sel);
    function paint(v) { ui.$$('button', sg).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === String(v)); }); }
    ui.$$('button', sg).forEach(function (b) { b.addEventListener('click', function () { var v = b.getAttribute('data-v'); paint(v); onPick(v); }); });
    paint(val);
    return paint;
  }
  function segHTML(id, items, label) {
    return '<div class="seg" id="' + id + '" role="group" aria-label="' + ui.esc(label || '') + '">' + items.map(function (it) {
      return '<button data-v="' + ui.esc(it[0]) + '">' + it[1] + '</button>';
    }).join('') + '</div>';
  }
  function micOn() { return PA.input.state.mic.status === 'on'; }
  /* phones: a taller fretboard (bigger dots and gaps to tap) - the stylesheet scales marks inside .fbtall */
  function narrow() { return typeof window !== 'undefined' && window.innerWidth < 600; }
  function tall(el, o) { var n = narrow(); el.classList.toggle('fbtall', n); if (n) o.height = 420; return o; }

  /* app-made sound: tell the mic to ignore the speaker while it lasts */
  function Demo() { this.t = null; }
  Demo.prototype.on = function (ms) { var self = this; PA.input.setDemoPlaying(true); clearTimeout(this.t); this.t = setTimeout(function () { self.t = null; PA.input.setDemoPlaying(false); }, ms); };
  Demo.prototype.off = function () { if (this.t) { clearTimeout(this.t); this.t = null; } PA.input.setDemoPlaying(false); };

  /* sample-accurate clock: schedule(tick, when) runs ahead of time (for sound), visual(tick, when) runs at the tick */
  function Clock(o) { this.o = o; this.bpm = o.bpm || 90; this.perBeat = o.perBeat || 1; this.running = false; this.gen = 0; }
  Clock.prototype.interval = function () { return 60 / this.bpm / this.perBeat; };
  Clock.prototype.start = function (delay) {
    var ctx = PA.audio.ensure(); if (!ctx) return false;
    this.stop(); this.running = true;
    var self = this, gen = ++this.gen;
    this.n = 0; this.next = ctx.currentTime + (delay === undefined ? 0.12 : delay); this.t0 = this.next;
    function loop() {
      if (!self.running || gen !== self.gen) return;
      while (self.next < ctx.currentTime + 0.16) {
        var tk = self.n, when = self.next;
        if (self.o.schedule) self.o.schedule(tk, when);
        if (self.o.visual) setTimeout(function (a, b) { return function () { if (self.running && gen === self.gen) self.o.visual(a, b); }; }(tk, when), Math.max(0, (when - ctx.currentTime) * 1000));
        self.n++; self.next += self.interval();
        if (!self.running) return;
      }
    }
    loop(); this.iv = setInterval(loop, 25);
    return true;
  };
  Clock.prototype.stop = function () { this.running = false; this.gen++; clearInterval(this.iv); };

  /* mic strum onsets mapped to AudioContext time: frame time + (context time - frame time, smallest seen) - latency */
  function OnsetTap(onHit) {
    var minOff = null, lastT = 0;
    var off = PA.input.onFrame(function (fr) {
      var ctx = PA.audio.ctx(); if (!ctx || !fr) return;
      var o = ctx.currentTime - fr.t;
      if (minOff === null || o < minOff || fr.t - lastT > 1) minOff = o; else minOff += 0.0002; // follow slow drift up
      lastT = fr.t;
      if (fr.onset) onHit((fr.onsetT !== undefined ? fr.onsetT : fr.t) + minOff - latency(), 'mic');
    });
    return off;
  }
  function latency() { var l = tools().latency; return typeof l === 'number' ? l : 0.06; }

  /* a click on the nav link of the page we are on (same hash, so no route change) -> back to that page's top level */
  function navBack(id, active, back) {
    function onClick(e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-nav="' + id + '"]') : null;
      if (a && location.hash === '#' + id && active()) { e.preventDefault(); back(); }
    }
    document.addEventListener('click', onClick);
    return function () { document.removeEventListener('click', onClick); };
  }

  /* ================================================================== hub + routing */
  var cur = { tool: null };
  PA.views.tools = {
    render: function (el) {
      var self = this;
      this.el = el;
      if (ui.state.tool !== undefined) { cur.tool = ui.state.tool; delete ui.state.tool; }
      // tapping the (already active) Practice tools tab inside a tool goes back to the list, like a tab bar should
      this.navOff = navBack('tools', function () { return !!cur.tool; }, function () { self.open(null); });
      var t = TOOLS.filter(function (x) { return x.id === cur.tool; })[0];
      if (!t) { cur.tool = null; return hub(el); }
      ui.setTop('<button class="btn ghost icon" id="tback" aria-label="Back to all tools">' + ui.icon('back') + '</button><h1>' + ui.esc(t.name) + '</h1>');
      document.getElementById('tback').addEventListener('click', function () { self.open(null); });
      el.innerHTML = '<div class="toolwrap" id="tool-' + t.id + '"></div>';
      var box = el.firstChild;
      this.cleanup = ({ metronome: metronome, fretboard: fretTrainer, ear: earTrainer, strum: strumTrainer, scales: scaleExplorer, changes: changeTrainer })[t.id](box) || null;
    },
    open: function (id) {
      this.leave(); cur.tool = id;
      this.el.innerHTML = ''; document.getElementById('main').scrollTop = 0;
      this.render(this.el);
    },
    leave: function () {
      if (this.cleanup) { try { this.cleanup(); } catch (e) { console.error(e); } }
      this.cleanup = null;
      if (this.navOff) { this.navOff(); this.navOff = null; }
      PA.input.setDemoPlaying(false);
    }
  };
  function hub(el) {
    ui.setTop('<h1>Practice tools</h1>');
    function bestLine(id) {
      var t = tools(), b = null;
      if (id === 'strum') Object.keys(t).forEach(function (k) { if (/^strum:/.test(k)) b = Math.max(b || 0, t[k].best); });
      if (id === 'changes') Object.keys(t).forEach(function (k) { if (/^changes:/.test(k)) b = Math.max(b || 0, t[k].best); });
      if (id === 'fretboard') Object.keys(t).forEach(function (k) { if (/^fret:/.test(k)) b = Math.max(b || 0, t[k].best); });
      if (id === 'ear') Object.keys(t).forEach(function (k) { if (/^ear:/.test(k)) b = Math.max(b || 0, t[k].best); });
      if (b === null) return '';
      return '<span class="pill">Best: ' + b + (id === 'strum' ? '%' : id === 'changes' ? ' changes' : id === 'ear' ? ' in a row' : ' notes') + '</span>';
    }
    el.innerHTML = '<p class="muted hublead">Short, focused drills. Five minutes a day with one of these makes a real difference.</p><div class="toolgrid">' +
      TOOLS.map(function (t) {
        return '<button class="toolcard" data-tool="' + t.id + '"><span class="tic">' + ui.icon(t.icon, 26) + '</span><span class="ttx"><b>' + ui.esc(t.name) + '</b><small>' + ui.esc(t.desc) + '</small>' + bestLine(t.id) + '</span></button>';
      }).join('') +
      '<a class="toolcard" href="#play"><span class="tic">' + ui.icon('guitar', 26) + '</span><span class="ttx"><b>Free play</b><small>Play anything: the fretboard lights up every note the app hears and names your chords.</small></span></a>' +
      '<a class="toolcard" href="#tuner"><span class="tic">' + ui.icon('tuner', 26) + '</span><span class="ttx"><b>Tuner</b><small>Tune up before you practise: it makes everything sound better.</small></span></a>' +
      '</div>';
    ui.$$('[data-tool]', el).forEach(function (b) { b.addEventListener('click', function () { PA.views.tools.open(b.getAttribute('data-tool')); }); });
  }

  /* ================================================================== metronome */
  var mst = { bpm: 90, sig: '4/4', sub: 1, accent: true, vol: 0.7, tr: false, trStep: 5, trEvery: 4, trTarget: 140 };
  var SIGS = { '2/4': { beats: 2, sub: 1 }, '3/4': { beats: 3, sub: 1 }, '4/4': { beats: 4, sub: 1 }, '6/8': { beats: 2, sub: 3, dots: 6 } };
  function tempoName(b) { return b < 60 ? 'Largo' : b < 76 ? 'Adagio' : b < 108 ? 'Andante' : b < 120 ? 'Moderato' : b < 156 ? 'Allegro' : b < 176 ? 'Vivace' : 'Presto'; }
  function metronome(box) {
    box.innerHTML = '<div class="metro">' +
      '<div class="card mmain">' +
        '<div class="mpulse" id="mpulse" aria-hidden="true"></div>' +
        '<div class="bpm" id="mbpm" aria-live="off"></div><div class="muted"><span>beats per minute</span> · <span id="mterm"></span></div>' +
        '<div class="mslider"><button class="btn icon" id="mminus" aria-label="Slower">−</button><input type="range" id="mrange" min="30" max="260" aria-label="Tempo"><button class="btn icon" id="mplus" aria-label="Faster">+</button></div>' +
        '<div class="beats" id="mbeats"></div>' +
        '<div class="row mbtns"><button class="btn primary mgo" id="mgo"></button><button class="btn" id="mtap">Tap tempo</button></div>' +
        '<p class="small muted" style="margin:6px 0 0">Space bar starts and stops. Tap tempo: tap the button in time, four times or more.</p>' +
      '</div>' +
      '<div class="card mside">' +
        '<div class="mrow"><span class="small muted">Time signature</span>' + segHTML('msig', [['2/4', '2/4'], ['3/4', '3/4'], ['4/4', '4/4'], ['6/8', '6/8']], 'Time signature') + '</div>' +
        '<div class="mrow" id="msubrow"><span class="small muted">Clicks per beat</span>' + segHTML('msub', [['1', 'Beats'], ['2', 'Eighths'], ['3', 'Triplets'], ['4', '16ths']], 'Clicks per beat') + '</div>' +
        '<div class="mrow"><span class="small muted">Accent beat 1</span>' + segHTML('macc', [['on', 'On'], ['off', 'Off']], 'Accent') + '</div>' +
        '<div class="mrow"><span class="small muted">Volume</span><input type="range" id="mvol" min="0" max="100" aria-label="Click volume"></div>' +
        '<div class="mtrain"><label class="mcheck"><input type="checkbox" id="mtr"> <b>Speed trainer</b></label>' +
          '<p class="small muted">Raises the tempo by itself while you play.</p>' +
          '<div class="mtrf"><label class="f">Add (bpm)<select id="mtrstep">' + [1, 2, 3, 5, 10].map(function (x) { return '<option' + (x === mst.trStep ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
          '<label class="f">Every (bars)<select id="mtrevery">' + [1, 2, 4, 8, 16].map(function (x) { return '<option' + (x === mst.trEvery ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
          '<label class="f">Up to (bpm)<input type="number" id="mtrtarget" min="31" max="260" value="' + mst.trTarget + '"></label></div>' +
          '<p class="small" id="mtrstat"></p></div>' +
      '</div></div>';
    var $ = function (s) { return box.querySelector(s); };
    var bar = 0, trBars = 0;
    function conf() { var s = SIGS[mst.sig]; return { beats: s.beats, sub: s.dots ? s.sub : mst.sub, dots: s.dots || s.beats, six: !!s.dots }; }
    var clock = new Clock({
      bpm: mst.bpm, perBeat: conf().sub,
      schedule: function (tk, when) {
        var c = conf(), per = c.beats * c.sub, pos = tk % per;
        var v = mst.vol;
        if (c.six) { if (pos === 0) PA.audio.click(when, mst.accent, v); else PA.audio.click(when, false, pos === 3 ? v : v * 0.55); return; }
        if (pos % c.sub === 0) PA.audio.click(when, mst.accent && pos === 0, v);
        else PA.audio.click(when, false, v * 0.4);
      },
      visual: function (tk) {
        var c = conf(), per = c.beats * c.sub, pos = tk % per;
        var dot = c.six ? pos : pos % c.sub === 0 ? pos / c.sub : -1;
        if (pos === 0 && tk > 0) { bar++; trainerBar(); }
        var p = $('#mpulse');
        if (dot >= 0) {
          ui.$$('#mbeats i', box).forEach(function (x, i) { x.classList.toggle('on', i === dot); });
          p.className = 'mpulse ' + (pos === 0 ? 'acc' : 'beat');
        } else p.className = 'mpulse sub';
        void p.offsetWidth; p.classList.add('go');
      }
    });
    function trainerBar() {
      if (!mst.tr) return;
      trBars++;
      if (trBars % mst.trEvery === 0 && mst.bpm < mst.trTarget) { setBpm(Math.min(mst.trTarget, mst.bpm + mst.trStep)); }
      paintTr();
    }
    function paintTr() {
      var e = $('#mtrstat');
      if (!mst.tr) { e.textContent = ''; return; }
      if (!clock.running) { e.textContent = 'Starts at ' + mst.bpm + ' bpm and goes up to ' + mst.trTarget + '.'; return; }
      if (mst.bpm >= mst.trTarget) { e.innerHTML = '<b>Target reached: ' + mst.trTarget + ' bpm.</b> Hold it here.'; return; }
      var left = mst.trEvery - (trBars % mst.trEvery);
      e.textContent = '+' + mst.trStep + ' bpm in ' + left + ' bar' + (left === 1 ? '' : 's');
    }
    function paint() {
      var c = conf();
      $('#mbpm').textContent = mst.bpm;
      $('#mterm').textContent = tempoName(mst.bpm) + (c.six ? ' · dotted-quarter beat' : '');
      $('#mrange').value = mst.bpm;
      $('#mbeats').innerHTML = Array.apply(null, Array(c.dots)).map(function (_, i) { return '<i class="' + (i === 0 && mst.accent ? 'acc' : '') + (c.six && i === 3 ? ' mid' : '') + '"></i>'; }).join('');
      $('#msubrow').style.display = c.six ? 'none' : '';
      $('#mgo').innerHTML = clock.running ? ui.icon('stop') + 'Stop' : ui.icon('playtri') + 'Start';
      clock.bpm = mst.bpm;
      paintTr();
    }
    function setBpm(b) { mst.bpm = Math.max(30, Math.min(260, Math.round(b))); paint(); }
    function restart() { clock.perBeat = conf().sub; if (clock.running) { bar = 0; clock.start(); } paint(); }
    function toggle() {
      if (clock.running) { clock.stop(); ui.$$('#mbeats i', box).forEach(function (x) { x.classList.remove('on'); }); }
      else { bar = 0; trBars = 0; clock.perBeat = conf().sub; clock.start(); }
      paint();
    }
    $('#mrange').addEventListener('input', function (e) { setBpm(+e.target.value); });
    $('#mminus').addEventListener('click', function () { setBpm(mst.bpm - 1); });
    $('#mplus').addEventListener('click', function () { setBpm(mst.bpm + 1); });
    $('#mgo').addEventListener('click', toggle);
    seg(box, '#msig', mst.sig, function (v) { mst.sig = v; restart(); });
    seg(box, '#msub', mst.sub, function (v) { mst.sub = +v; restart(); });
    seg(box, '#macc', mst.accent ? 'on' : 'off', function (v) { mst.accent = v === 'on'; paint(); });
    var vol = $('#mvol'); vol.value = Math.round(mst.vol * 100);
    vol.addEventListener('input', function () { mst.vol = vol.value / 100; });
    var tr = $('#mtr'); tr.checked = mst.tr;
    tr.addEventListener('change', function () { mst.tr = tr.checked; trBars = 0; box.querySelector('.mtrain').classList.toggle('on', mst.tr); paintTr(); });
    box.querySelector('.mtrain').classList.toggle('on', mst.tr);
    $('#mtrstep').addEventListener('change', function (e) { mst.trStep = +e.target.value; paintTr(); });
    $('#mtrevery').addEventListener('change', function (e) { mst.trEvery = +e.target.value; paintTr(); });
    $('#mtrtarget').addEventListener('change', function (e) { mst.trTarget = Math.max(31, Math.min(260, +e.target.value || 140)); e.target.value = mst.trTarget; paintTr(); });
    var taps = [];
    $('#mtap').addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var t = performance.now(); taps = taps.filter(function (x) { return t - x < 3000; }); taps.push(t);
      if (taps.length > 8) taps.shift();
      if (taps.length >= 2) {
        var ivs = []; for (var i = 1; i < taps.length; i++) ivs.push(taps[i] - taps[i - 1]);
        ivs.sort(function (a, b) { return a - b; });
        setBpm(60000 / ivs[ivs.length >> 1]);
      }
      PA.audio.click(0, taps.length === 1, 0.35);
    });
    function onKey(e) {
      if (e.target && /input|select|textarea|button/i.test(e.target.tagName)) return;
      if (e.code === 'Space') { e.preventDefault(); toggle(); }
      if (e.key === 'ArrowUp') setBpm(mst.bpm + 1);
      if (e.key === 'ArrowDown') setBpm(mst.bpm - 1);
    }
    document.addEventListener('keydown', onKey);
    paint();
    return function () { clock.stop(); document.removeEventListener('keydown', onKey); };
  }

  /* ================================================================== fretboard trainer */
  var fst = { mode: 'find', strings: [6, 5, 4, 3, 2, 1], range: '0-5', naturals: true };
  var RANGES = { '0-5': [0, 5], '0-12': [0, 12], '5-12': [5, 12], '12-17': [12, 17] };
  function fretTrainer(box) {
    box.innerHTML = '<div class="ftop card">' +
      '<div class="mrow"><span class="small muted">Game</span>' + segHTML('fmode', [['find', 'Find the note'], ['name', 'Name the note']], 'Game') + '</div>' +
      '<div class="mrow"><span class="small muted">Strings</span><div class="chips" id="fstrs">' + [6, 5, 4, 3, 2, 1].map(function (s) { return '<button class="chip" data-s="' + s + '">' + s + ' · ' + noteNm(PA.guitar.tuning(tuningId())[6 - s]) + '</button>'; }).join('') + '</div></div>' +
      '<div class="mrow"><span class="small muted">Frets</span>' + segHTML('frange', [['0-5', '0–5'], ['0-12', '0–12'], ['5-12', '5–12'], ['12-17', '12–17']], 'Fret range') + '</div>' +
      '<div class="mrow"><span class="small muted">Notes</span>' + segHTML('fnat', [['nat', 'Natural only'], ['all', 'With ♯ and ♭']], 'Notes') + '</div>' +
      '</div>' +
      '<div class="fgame">' +
        '<div class="fhead"><div class="fq" id="fq" aria-live="polite"></div><div class="fstat"><span class="pill" id="ftime">60 s</span><span class="pill" id="fscore">0</span><span class="pill" id="fbest"></span></div></div>' +
        '<div id="ffb"></div>' +
        '<div id="fans"></div>' +
        '<div class="row fctl"><button class="btn primary" id="fgo">' + ui.icon('playtri') + 'Start (60 s)</button><span class="listen" id="fmic"></span></div>' +
        '<p class="feedback" id="ffeed" aria-live="polite"></p>' +
      '</div>';
    var $ = function (s) { return box.querySelector(s); };
    var g = { on: false, score: 0, wrong: 0, q: null, end: 0, timer: null, lock: false };
    var fb = null;
    function range() { return RANGES[fst.range]; }
    function key() { return 'fret:' + fst.mode + ':' + fst.strings.slice().sort().reverse().join('') + ':' + fst.range + (fst.naturals ? ':n' : ''); }
    function makeFb() {
      var r = range();
      fb = new PA.Fretboard($('#ffb'), tall($('#ffb'), { from: r[0], to: Math.max(r[1], r[0] + 5), tuning: tuningId(), input: false, labels: 'none', interactive: fst.mode === 'find', onTap: onTap }));
      paintStrings();
    }
    function paintStrings() {
      ui.$$('#fstrs .chip', box).forEach(function (b) { b.classList.toggle('on', fst.strings.indexOf(+b.getAttribute('data-s')) >= 0); });
      // dim the strings that are not in the game
      if (fb && !g.on) fb.set(fst.strings.length < 6 ? [] : []);
    }
    function paintBest() { var b = best(key()); $('#fbest').textContent = b === null ? 'Best: –' : 'Best: ' + b; }
    function paintIdle() {
      $('#fq').innerHTML = '<span class="muted">' + (fst.mode === 'find' ? 'A note name appears: find it on the string shown.' : 'A spot lights up on the fretboard: name the note.') + '</span>';
      $('#fans').innerHTML = '';
      $('#fgo').innerHTML = ui.icon('playtri') + 'Start (60 s)';
      $('#ftime').textContent = '60 s'; $('#fscore').textContent = 'Score 0';
      paintBest();
    }
    function onConfig() { if (g.on) stop(false); makeFb(); paintIdle(); }
    seg(box, '#fmode', fst.mode, function (v) { fst.mode = v; onConfig(); });
    seg(box, '#frange', fst.range, function (v) { fst.range = v; onConfig(); });
    seg(box, '#fnat', fst.naturals ? 'nat' : 'all', function (v) { fst.naturals = v === 'nat'; onConfig(); });
    ui.$$('#fstrs .chip', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var s = +b.getAttribute('data-s'), i = fst.strings.indexOf(s);
        if (i >= 0) { if (fst.strings.length > 1) fst.strings.splice(i, 1); } else fst.strings.push(s);
        onConfig();
      });
    });
    function newQ() {
      var r = range(), tun = PA.guitar.tuning(tuningId()), tries = 0, q;
      do {
        var s = pickOne(fst.strings), f = r[0] + rnd(r[1] - r[0] + 1), m = tun[6 - s] + f, pc = m % 12;
        q = { s: s, f: f, midi: m, pc: pc };
        tries++;
      } while (((fst.naturals && NAT.indexOf(q.pc) < 0) || (g.q && g.q.midi === q.midi)) && tries < 60);
      g.q = q;
      if (fst.mode === 'find') {
        q.targets = PA.guitar.positionsOf(q.pc, { strings: [q.s], from: r[0], to: r[1], tuning: tuningId() });
        $('#fq').innerHTML = 'Find <b class="fbig">' + ui.esc(NAMES12[q.pc]) + '</b> on string ' + q.s + ' <span class="muted">(' + noteNm(tun[6 - q.s]) + ')</span>';
        fb.set(stringMarks(q.s)); markString(q.s);
      } else {
        markString(0);
        $('#fq').innerHTML = 'Which note is this? <span class="muted small">String ' + q.s + ', fret ' + q.f + '</span>';
        fb.set([{ s: q.s, f: q.f, cls: 'cur', label: '?' }]);
      }
    }
    function stringMarks(s) { return []; }
    /* light up the string the question is about */
    function markString(s) { ui.$$('.str', $('#ffb')).forEach(function (l, i) { l.classList.toggle('tgt', i + 1 === s); }); }
    function answer(ok, pos) {
      if (!g.on || g.lock) return;
      var q = g.q;
      if (ok) {
        g.score++;
        $('#ffeed').className = 'feedback ok'; $('#ffeed').textContent = 'Yes! ' + NAMES12[q.pc] + (fst.mode === 'find' ? '' : ' (string ' + q.s + ', fret ' + q.f + ')');
        if (pos) fb.flash(pos.s, pos.f, 'good', 400); else fb.flash(q.s, q.f, 'good', 400);
        g.lock = true; setTimeout(function () { g.lock = false; if (g.on) newQ(); }, 380);
      } else {
        g.wrong++;
        $('#ffeed').className = 'feedback bad';
        if (fst.mode === 'find') {
          $('#ffeed').textContent = 'Not quite. ' + NAMES12[q.pc] + ' on string ' + q.s + ' is at fret ' + q.targets.map(function (t) { return t.f; }).join(' or ') + '.';
          if (pos) fb.flash(pos.s, pos.f, 'bad', 500);
          q.targets.forEach(function (t) { fb.flash(t.s, t.f, 'hint', 900); });
        } else {
          $('#ffeed').textContent = 'Not quite, it is ' + NAMES12[q.pc] + '.';
          fb.flash(q.s, q.f, 'bad', 600);
          g.lock = true; setTimeout(function () { g.lock = false; if (g.on) newQ(); }, 900);
        }
      }
      $('#fscore').textContent = 'Score ' + g.score;
    }
    function onTap(p) {
      if (!g.on || fst.mode !== 'find') return;
      answer(p.s === g.q.s && p.midi % 12 === g.q.pc, p);
    }
    function onInput(e) {
      if (!g.on || e.type !== 'on' || e.source === 'screen') return;
      var q = g.q;
      if (fst.mode === 'find') {
        var ok = q.targets.some(function (t) { return PA.input.matches(t.midi, e.midi, e.source); });
        if (ok) answer(true, q.targets[0]); else if (e.midi % 12 !== q.pc) answer(false);
      } else answer(PA.input.matches(q.midi, e.midi, e.source));
    }
    function paintAnswers() {
      if (fst.mode !== 'name') { $('#fans').innerHTML = ''; return; }
      var pcs = fst.naturals ? NAT : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      $('#fans').innerHTML = '<div class="letters' + (fst.naturals ? '' : ' l12') + '">' + pcs.map(function (pc) { return '<button data-pc="' + pc + '">' + NAMES12[pc] + '</button>'; }).join('') + '</div>';
      ui.$$('[data-pc]', box).forEach(function (b) { b.addEventListener('click', function () { if (g.on && g.q) answer(+b.getAttribute('data-pc') === g.q.pc); }); });
    }
    function start() {
      g.on = true; g.score = 0; g.wrong = 0; g.q = null; g.end = Date.now() + 60000;
      box.classList.add('playing');
      $('#fgo').innerHTML = ui.icon('stop') + 'Stop';
      $('#ffeed').textContent = ''; $('#fscore').textContent = 'Score 0';
      paintAnswers(); newQ();
      g.timer = setInterval(function () {
        var left = Math.max(0, Math.ceil((g.end - Date.now()) / 1000));
        $('#ftime').textContent = left + ' s';
        if (left <= 0) stop(true);
      }, 200);
    }
    function stop(finished) {
      g.on = false; clearInterval(g.timer); box.classList.remove('playing');
      fb.set([]); markString(0);
      if (finished) {
        var rec = saveBest(key(), g.score);
        var acc = g.score + g.wrong ? Math.round(g.score / (g.score + g.wrong) * 100) : 0;
        $('#fq').innerHTML = '<b>Time!</b> ' + g.score + ' correct, ' + acc + '% accuracy.' + (rec && g.score ? ' <span class="pill okp">New best!</span>' : '');
        $('#ffeed').textContent = '';
      } else paintIdle();
      $('#fans').innerHTML = '';
      $('#fgo').innerHTML = ui.icon('restart') + (finished ? 'Play again' : 'Start (60 s)');
      $('#ftime').textContent = '60 s';
      paintBest();
    }
    $('#fgo').addEventListener('click', function () { if (g.on) stop(false); else start(); });
    function paintMic() {
      var m = $('#fmic');
      m.innerHTML = micOn() ? '<span class="dotlive"></span>Mic on: play the note, or tap the fretboard' : '<button class="btn small" id="fmicb">' + ui.icon('mic') + 'Answer with my guitar</button>';
      var b = $('#fmicb'); if (b) b.addEventListener('click', function () { ui.ensureMic(); });
    }
    var offs = [PA.input.subscribe(onInput), PA.input.onStatus(paintMic)];
    paintMic(); makeFb(); paintIdle();
    return function () { clearInterval(g.timer); g.on = false; offs.forEach(function (f) { f(); }); };
  }

  /* ================================================================== ear training */
  var est = { mode: 'interval', level: 'easy', dir: 'up' };
  var IV_LEVELS = { easy: ['M3', 'P4', 'P5', 'P8'], medium: ['m3', 'M3', 'P4', 'P5', 'M6', 'm7', 'P8'], all: ['m2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'] };
  var Q_LEVELS = { easy: ['', 'm'], medium: ['', 'm', '7', 'sus4', 'dim'], all: ['', 'm', 'dim', 'aug', 'sus2', 'sus4', '7', 'maj7', 'm7'] };
  var Q_NAMES = { '': 'Major', 'm': 'Minor', 'dim': 'Diminished', 'aug': 'Augmented', 'sus2': 'Sus 2', 'sus4': 'Sus 4', '7': 'Dominant 7', 'maj7': 'Major 7', 'm7': 'Minor 7' };
  var PB_LEVELS = { easy: [40, 52], medium: [40, 64], all: [40, 76] };
  function earTrainer(box) {
    box.innerHTML = '<div class="card ftop">' +
      '<div class="mrow"><span class="small muted">Exercise</span>' + segHTML('emode', [['interval', 'Intervals'], ['quality', 'Chord types'], ['play', 'Play it back']], 'Exercise') + '</div>' +
      '<div class="mrow"><span class="small muted">Level</span>' + segHTML('elevel', [['easy', 'Easy'], ['medium', 'Medium'], ['all', 'All']], 'Level') + '</div>' +
      '<div class="mrow" id="edirrow"><span class="small muted">Notes</span>' + segHTML('edir', [['up', 'Rising'], ['down', 'Falling'], ['together', 'Together']], 'Direction') + '</div>' +
      '</div>' +
      '<div class="egame"><div class="ehead"><div class="eq" id="eq" aria-live="polite"></div><div class="fstat"><span class="pill" id="escore"></span><span class="pill" id="ebest"></span></div></div>' +
      '<div class="row"><button class="btn primary" id="eplay">' + ui.icon('playtri') + 'Play</button><button class="btn" id="eagain">' + ui.icon('restart') + 'Hear again</button><button class="btn ghost" id="enext">Skip</button></div>' +
      '<div id="eans" class="eans"></div><p class="feedback" id="efeed" aria-live="polite"></p><div id="eextra"></div></div>';
    var $ = function (s) { return box.querySelector(s); };
    var demo = new Demo(), g = { q: null, answered: false, right: 0, total: 0, streak: 0 }, fb = null, timers = [];
    function bkey() { return 'ear:' + est.mode + ':' + est.level; }
    function paintScore() {
      $('#escore').textContent = g.total ? g.right + ' / ' + g.total + (g.streak > 1 ? ' · ' + g.streak + ' in a row' : '') : 'Score';
      var b = best(bkey()); $('#ebest').textContent = 'Best streak: ' + (b === null ? '–' : b);
    }
    function play() {
      var q = g.q; if (!q) return;
      PA.audio.ensure();
      var t = PA.audio.now() + 0.06;
      if (q.kind === 'interval') {
        var a = q.root, b = q.root + q.semis * (est.dir === 'down' ? -1 : 1);
        if (est.dir === 'down') { var tmp = a; a = q.root + q.semis; b = q.root; }
        if (est.dir === 'together') { PA.audio.noteOn(a, 0.75, t, { dur: 1.6 }); PA.audio.noteOn(b, 0.75, t + 0.02, { dur: 1.6 }); demo.on(2100); }
        else { PA.audio.noteOn(a, 0.75, t, { dur: 0.9 }); PA.audio.noteOn(b, 0.75, t + 0.75, { dur: 1.2 }); demo.on(2300); }
      } else if (q.kind === 'quality') {
        var notes = ui.voicingNotes(q.v, tuningId());
        PA.audio.strum(notes, { dir: 'D', when: t });
        notes.forEach(function (n, i) { PA.audio.noteOn(n.midi, 0.6, t + 1.5 + i * 0.16, { dur: 1.2, key: n.s }); });
        demo.on(1500 + notes.length * 160 + 1500);
      } else {
        PA.audio.noteOn(q.midi, 0.8, t, { dur: 1.4 });
        demo.on(1700);
      }
    }
    function newQ() {
      g.answered = false; $('#efeed').textContent = ''; $('#eextra').innerHTML = '';
      if (est.mode === 'interval') {
        var id = pickOne(IV_LEVELS[est.level]), iv = PA.theory.INTERVAL_BY_ID[id];
        g.q = { kind: 'interval', id: id, semis: iv.semis, root: 45 + rnd(12) };
        $('#eq').textContent = 'Which interval do you hear?';
      } else if (est.mode === 'quality') {
        var q = pickOne(Q_LEVELS[est.level]), root, v = null, tries = 0;
        while (!v && tries++ < 20) { root = pickOne(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'Bb', 'Eb']); var vs = PA.chordlib.voicings(root + q, { tuning: tuningId(), limit: 3 }); v = vs.length ? vs[rnd(Math.min(3, vs.length))] : null; }
        g.q = { kind: 'quality', q: q, sym: root + q, v: v };
        $('#eq').textContent = 'What type of chord is this?';
      } else {
        var r = PB_LEVELS[est.level], m;
        do { m = r[0] + rnd(r[1] - r[0] + 1); } while (est.level === 'easy' && NAT.indexOf(m % 12) < 0);
        g.q = { kind: 'play', midi: m };
        $('#eq').innerHTML = 'Listen, then play the same note on your guitar.';
      }
      paintAnswers(); play();
    }
    function paintAnswers() {
      var a = $('#eans');
      if (est.mode === 'play') {
        a.innerHTML = '<div id="efb"></div><div class="row" style="margin-top:10px"><span class="listen" id="emic"></span><button class="btn small" id="ehint">' + ui.icon('hint') + 'Show me where</button></div>';
        fb = new PA.Fretboard(a.querySelector('#efb'), tall(a.querySelector('#efb'), { from: 0, to: 12, tuning: tuningId(), input: false, labels: 'names', onTap: function (p) { judgePlay(p.midi, 'screen', p); } }));
        a.querySelector('#ehint').addEventListener('click', function () {
          if (!g.q) return;
          var ps = PA.guitar.positionsOf(g.q.midi, { from: 0, to: 12, tuning: tuningId() });
          fb.set(ps.map(function (p) { return { s: p.s, f: p.f, cls: 'hint' }; }));
        });
        paintMic();
        return;
      }
      fb = null;
      var items = est.mode === 'interval' ? IV_LEVELS[est.level].map(function (id) { return [id, PA.theory.INTERVAL_BY_ID[id].name]; }) : Q_LEVELS[est.level].map(function (q) { return [q, Q_NAMES[q]]; });
      a.innerHTML = '<div class="options">' + items.map(function (it) { return '<button class="opt" data-a="' + ui.esc(it[0]) + '">' + ui.esc(it[1]) + '</button>'; }).join('') + '</div>';
      ui.$$('[data-a]', a).forEach(function (b) { b.addEventListener('click', function () { judge(b.getAttribute('data-a'), b); }); });
    }
    function result(ok) {
      g.total++;
      if (ok) { g.right++; g.streak++; if (saveBest(bkey(), g.streak) && g.streak >= 3) $('#efeed').textContent += ' New best streak!'; } else g.streak = 0;
      paintScore();
    }
    function judge(ans, btn) {
      if (g.answered || !g.q) return;
      var q = g.q, right = q.kind === 'interval' ? q.id : q.q, ok = ans === right;
      g.answered = true;
      btn.classList.add(ok ? 'ok' : 'bad');
      if (!ok) ui.$$('[data-a]', box).forEach(function (b) { if (b.getAttribute('data-a') === right) b.classList.add('ok'); });
      var nm = q.kind === 'interval' ? PA.theory.INTERVAL_BY_ID[right].name : Q_NAMES[right];
      $('#efeed').className = 'feedback ' + (ok ? 'ok' : 'bad');
      $('#efeed').textContent = ok ? 'Right: ' + nm + '.' : 'It was ' + nm + '.';
      result(ok);
      if (q.kind === 'quality' && q.v) $('#eextra').innerHTML = '<div class="eshow">' + ui.chordDiagram(q.v, { title: pretty(q.sym), size: 100 }) + '<p class="small muted">' + ui.esc(PA.chordlib.name(q.sym)) + '. Tap <b>Hear again</b> to compare, or <b>Next</b>.</p></div>';
      $('#enext').textContent = 'Next';
      if (ok) timers.push(setTimeout(function () { if (g.answered && g.q === q) newQ(); }, q.kind === 'quality' ? 2200 : 1300));
    }
    function judgePlay(m, source, pos) {
      if (g.answered || !g.q || g.q.kind !== 'play') return;
      var q = g.q;
      if (m === q.midi || (source !== 'screen' && PA.input.matches(q.midi, m, source))) {
        g.answered = true;
        $('#efeed').className = 'feedback ok';
        $('#efeed').textContent = 'Yes! That was ' + PA.theory.midiToName(q.midi) + (m !== q.midi ? ' (you played it an octave ' + (m > q.midi ? 'higher' : 'lower') + ', which counts)' : '') + '.';
        if (pos) fb.flash(pos.s, pos.f, 'good', 600);
        result(true);
        timers.push(setTimeout(function () { if (g.q === q) newQ(); }, 1500));
      } else {
        $('#efeed').className = 'feedback bad';
        var d = m - q.midi;
        $('#efeed').textContent = 'You played ' + PA.theory.midiToName(m) + '. ' + ((d % 12 + 12) % 12 === 0 ? 'Right note name, different octave: try ' + (d > 0 ? 'lower' : 'higher') + '.' : 'Try ' + (d > 0 ? 'lower' : 'higher') + '.');
        if (pos) fb.flash(pos.s, pos.f, 'bad', 500);
        if (g.streak) { g.streak = 0; paintScore(); }
      }
    }
    function paintMic() {
      var m = $('#emic'); if (!m) return;
      m.innerHTML = micOn() ? '<span class="dotlive"></span>Listening: play the note' : '<button class="btn small primary" id="emicb">' + ui.icon('mic') + 'Turn on mic</button><span class="small muted">or tap the fretboard</span>';
      var b = $('#emicb'); if (b) b.addEventListener('click', function () { ui.ensureMic(); });
    }
    function onInput(e) { if (e.type === 'on' && e.source !== 'screen' && est.mode === 'play') judgePlay(e.midi, e.source); }
    function reset() { g.q = null; g.right = 0; g.total = 0; g.streak = 0; $('#eans').innerHTML = ''; $('#eextra').innerHTML = ''; $('#efeed').textContent = ''; $('#eq').innerHTML = '<span class="muted">Press Play to start.</span>'; $('#edirrow').style.display = est.mode === 'interval' ? '' : 'none'; paintScore(); }
    seg(box, '#emode', est.mode, function (v) { est.mode = v; reset(); });
    seg(box, '#elevel', est.level, function (v) { est.level = v; reset(); });
    seg(box, '#edir', est.dir, function (v) { est.dir = v; if (g.q && g.q.kind === 'interval') play(); });
    $('#eplay').addEventListener('click', function () { newQ(); $('#eplay').innerHTML = ui.icon('playtri') + 'New'; });
    $('#eagain').addEventListener('click', play);
    $('#enext').addEventListener('click', function () { if (!g.answered && g.q) { g.streak = 0; paintScore(); } newQ(); });
    var offs = [PA.input.subscribe(onInput), PA.input.onStatus(paintMic)];
    reset();
    return function () { demo.off(); timers.forEach(clearTimeout); offs.forEach(function (f) { f(); }); };
  }

  /* ================================================================== strum trainer */
  var PATTERNS = [
    { id: 'downs', name: 'Downstrokes', sig: [4, 4], p: 'D-D-D-D-' },
    { id: 'eighths', name: 'Down-up eighths', sig: [4, 4], p: 'DUDUDUDU' },
    { id: 'folk', name: 'Folk pattern', sig: [4, 4], p: 'D-DU-UDU' },
    { id: 'pop', name: 'Pop / rock', sig: [4, 4], p: 'D-D-DUDU' },
    { id: 'offbeat', name: 'Off-beat ups', sig: [4, 4], p: '-U-U-U-U' },
    { id: 'chuck', name: 'With a chuck', sig: [4, 4], p: 'D-xUD-xU' },
    { id: 'waltz', name: 'Waltz (3/4)', sig: [3, 4], p: 'D-D-D-' },
    { id: 'waltzup', name: 'Waltz with ups (3/4)', sig: [3, 4], p: 'D-DUDU' },
    { id: 'six', name: 'Sixteenths', sig: [4, 4], p: 'D-DU-UDUD-DU-UDU' }
  ];
  var sst = { pat: 'folk', bpm: 70, chord: 'G', bars: 4, input: 'mic' };
  function slotLabels(p, sig) {
    var n = p.length, barBeats = sig[0] * 4 / sig[1], per = n / barBeats, out = [];
    for (var i = 0; i < n; i++) {
      var b = Math.floor(i / per) + 1, k = i % per;
      out.push(per === 1 ? String(b) : per === 2 ? (k ? '&' : String(b)) : per === 4 ? [String(b), 'e', '&', 'a'][k] : (k ? '·' : String(b)));
    }
    return out;
  }
  function strumTrainer(box) {
    box.innerHTML = '<div class="card ftop">' +
      '<div class="mrow"><span class="small muted">Pattern</span><select id="spat" aria-label="Strumming pattern">' + PATTERNS.map(function (p) { return '<option value="' + p.id + '">' + ui.esc(p.name) + '  ' + p.p + '</option>'; }).join('') + '</select></div>' +
      '<div class="mrow"><span class="small muted">Chord</span><select id="schord" aria-label="Chord">' + PA.chordlib.COMMON.slice(0, 24).map(function (c) { return '<option value="' + ui.esc(c) + '">' + ui.esc(pretty(c)) + '</option>'; }).join('') + '</select>' +
        '<span class="small muted">Bars</span>' + segHTML('sbars', [['2', '2'], ['4', '4'], ['8', '8']], 'Bars') + '</div>' +
      '<div class="mrow"><span class="small muted">Tempo</span><input type="range" id="sbpm" min="40" max="160" aria-label="Tempo"><b class="sbpmv" id="sbpmv"></b></div>' +
      '</div>' +
      '<div class="sstage card">' +
        '<div class="shead"><div class="schord" id="sdia"></div><div class="sinfo"><div class="eq" id="sq"></div><div class="small muted" id="ssub"></div></div><div class="countbig" id="scount" aria-live="assertive"></div></div>' +
        '<div class="strumpat big" id="spatv"></div>' +
        '<div class="sbars" id="sres"></div>' +
        '<div class="row sctl"><button class="btn primary" id="sgo">' + ui.icon('playtri') + 'Start</button><button class="btn" id="shear">' + ui.icon('speaker') + 'Hear it</button>' +
          '<span class="listen" id="smic"></span></div>' +
        '<button class="btn tapbtn" id="stap">Tap here (or press Space) in time with your strums</button>' +
        '<p class="feedback" id="sfeed" aria-live="polite"></p>' +
      '</div>' +
      '<details class="card scal"><summary><b>Timing calibration</b> <span class="small muted" id="slatv"></span></summary>' +
        '<p class="small muted">Sound takes a moment to travel through your speakers and microphone. If perfect strums show as late, raise this; if they show as early, lower it.</p>' +
        '<input type="range" id="slat" min="0" max="250" aria-label="Latency compensation in milliseconds"></details>';
    var $ = function (s) { return box.querySelector(s); };
    var demo = new Demo(), clock = null, run = null, judgeIv = null, offs = [];
    function pat() { return PATTERNS.filter(function (p) { return p.id === sst.pat; })[0] || PATTERNS[0]; }
    function voicing() { return PA.chordlib.voicings(sst.chord, { tuning: tuningId(), limit: 1 })[0]; }
    function geom() { var p = pat(), barBeats = p.sig[0] * 4 / p.sig[1], per = p.p.length / barBeats; return { p: p, barBeats: barBeats, per: per, slots: p.p.length }; }
    function paintPattern(active, results) {
      var p = pat(), labs = slotLabels(p.p, p.sig);
      $('#spatv').className = 'strumpat big' + (p.p.length > 8 ? ' s16' : '');
      $('#spatv').innerHTML = p.p.split('').map(function (c, i) {
        var cls = c === '-' ? 'rest' : '', r = results && results[i];
        if (r) cls += ' ' + r;
        if (i === active) cls += ' on';
        var sym = c === 'D' ? '↓' : c === 'U' ? '↑' : c === 'x' ? '×' : '·';
        return '<span class="' + cls + '">' + sym + '<small>' + labs[i] + '</small></span>';
      }).join('');
    }
    function paintHead() {
      var v = voicing();
      $('#sdia').innerHTML = v ? ui.chordDiagram(v, { title: pretty(sst.chord), size: 100 }) : '';
      $('#sq').textContent = pat().name + ' · ' + sst.bpm + ' bpm';
      $('#ssub').textContent = pat().sig.join('/') + ' time. ↓ down, ↑ up, × muted chuck. The app checks timing; it cannot tell downs from ups.';
      paintPattern(-1);
      $('#sbpmv').textContent = sst.bpm + ' bpm';
      $('#slatv').textContent = Math.round(latency() * 1000) + ' ms';
    }
    $('#spat').value = sst.pat; $('#schord').value = sst.chord; $('#sbpm').value = sst.bpm; $('#slat').value = Math.round(latency() * 1000);
    $('#spat').addEventListener('change', function (e) { stop(); sst.pat = e.target.value; paintHead(); $('#sres').innerHTML = ''; });
    $('#schord').addEventListener('change', function (e) { sst.chord = e.target.value; paintHead(); });
    $('#sbpm').addEventListener('input', function (e) { sst.bpm = +e.target.value; paintHead(); if (clock && run && run.demo) clock.bpm = sst.bpm; });
    $('#slat').addEventListener('input', function (e) { tools().latency = +e.target.value / 1000; PA.store.save(); paintHead(); });
    seg(box, '#sbars', sst.bars, function (v) { sst.bars = +v; });

    function hear() {
      stop();
      var G = geom(), v = voicing(), notes = ui.voicingNotes(v, tuningId()), total = G.slots * 2;
      run = { demo: true };
      clock = new Clock({ bpm: sst.bpm, perBeat: G.per,
        schedule: function (tk, when) {
          if (tk >= total) return;
          var c = G.p.p.charAt(tk % G.slots);
          if (tk % G.per === 0) PA.audio.click(when, tk % G.slots === 0, 0.35);
          if (c === 'D' || c === 'U') PA.audio.strum(notes, { dir: c, when: when, dur: 60 / sst.bpm / G.per * 1.9 });
          if (c === 'x') PA.audio.strum(notes, { mute: true, when: when });
        },
        visual: function (tk) { if (tk >= total) { stop(); return; } paintPattern(tk % G.slots); }
      });
      clock.start();
      demo.on((total / G.per) * 60 / sst.bpm * 1000 + 1200);
      $('#shear').innerHTML = ui.icon('stop') + 'Stop';
      $('#sgo').disabled = true;
    }
    function start() {
      stop();
      PA.audio.ensure();
      var G = geom(), spt = 60 / sst.bpm / G.per, countTicks = Math.round(G.barBeats) * G.per, total = G.slots * sst.bars;
      run = { exp: [], onsets: [], countIn: [], echo: false, extra: 0, G: G, done: false };
      clock = new Clock({ bpm: sst.bpm, perBeat: G.per,
        schedule: function (tk, when) {
          if (tk === 0) {
            // build expected strums now that the start time is known
            run.t0 = when; run.ex0 = when + countTicks * spt;
            for (var b = 0; b < sst.bars; b++) for (var i = 0; i < G.slots; i++) {
              var c = G.p.p.charAt(i);
              if (c === 'D' || c === 'U' || c === 'x') run.exp.push({ t: run.ex0 + (b * G.slots + i) * spt, bar: b, i: i, res: null });
            }
            run.win = Math.min(0.13, spt * 0.45);
          }
          if (tk >= countTicks + total + G.per) return;
          if (tk % G.per === 0) {
            var inCount = tk < countTicks;
            if (inCount) run.countIn.push(when);
            if (inCount || !run.echo) PA.audio.click(when, (tk % G.slots === 0) || (inCount && tk === 0), inCount ? 0.6 : 0.45);
          }
        },
        visual: function (tk) {
          if (tk < countTicks) { if (tk % G.per === 0) { var n = tk / G.per + 1; $('#scount').textContent = n; $('#scount').className = 'countbig go'; } return; }
          if (tk === countTicks) { $('#scount').textContent = ''; checkEcho(); }
          var k = tk - countTicks;
          if (k >= total) { if (!run.done) finish(); return; }
          var bar = Math.floor(k / G.slots);
          paintPattern(k % G.slots, run.bars ? run.bars[bar] : null);
        }
      });
      run.bars = []; for (var b = 0; b < sst.bars; b++) run.bars.push({});
      clock.start(0.15);
      $('#sgo').innerHTML = ui.icon('stop') + 'Stop'; $('#shear').disabled = true;
      $('#sfeed').className = 'feedback info'; $('#sfeed').textContent = 'Count-in: get ready…';
      paintBars();
      judgeIv = setInterval(judgeTick, 30);
    }
    function addOnset(t, src) {
      if (!run || run.demo || run.done) return;
      run.onsets.push({ t: t, used: false, src: src });
      if (run.ex0 && t > run.ex0 - 0.3) { var tk = $('#stap'); if (src === 'tap') { tk.classList.remove('hit'); void tk.offsetWidth; tk.classList.add('hit'); } }
    }
    function checkEcho() {
      if (!run || run.demo) return;
      // the count-in clicks heard by the mic (the user is not strumming yet): speaker echo
      var heard = run.countIn.filter(function (ct) { return run.onsets.some(function (o) { return o.src === 'mic' && Math.abs(o.t - ct) < 0.09; }); }).length;
      run.onsets = run.onsets.filter(function (o) { return o.t > run.ex0 - run.win; });
      if (run.countIn.length >= 2 && heard >= Math.max(2, Math.ceil(run.countIn.length * 0.75))) {
        run.echo = true;
        $('#sfeed').className = 'feedback info';
        $('#sfeed').textContent = 'The microphone hears the click from your speaker, so the click is now silent: follow the moving highlight. Headphones fix this.';
      } else { $('#sfeed').className = 'feedback info'; $('#sfeed').textContent = 'Strum!'; }
    }
    function judgeTick() {
      if (!run || run.demo || !run.exp.length) return;
      var now = PA.audio.now(), changed = false;
      run.exp.forEach(function (e) {
        if (e.res || now < e.t + run.win + 0.06) return;
        var bestO = null;
        run.onsets.forEach(function (o) { if (!o.used && Math.abs(o.t - e.t) <= run.win && (!bestO || Math.abs(o.t - e.t) < Math.abs(bestO.t - e.t))) bestO = o; });
        if (bestO) { bestO.used = true; e.dt = bestO.t - e.t; e.res = Math.abs(e.dt) <= 0.045 ? 'hit' : 'near'; }
        else e.res = 'miss';
        run.bars[e.bar][e.i] = e.res;
        changed = true;
      });
      if (changed) paintBars();
    }
    function paintBars() {
      if (!run || !run.bars) { $('#sres').innerHTML = ''; return; }
      var G = run.G;
      $('#sres').innerHTML = run.bars.map(function (b, k) {
        var cells = '';
        for (var i = 0; i < G.slots; i++) { var c = G.p.p.charAt(i); cells += '<i class="' + (c === '-' ? 'rest' : b[i] || '') + '"></i>'; }
        return '<div class="sbar" title="Bar ' + (k + 1) + '">' + cells + '</div>';
      }).join('');
    }
    function finish() {
      if (!run || run.done) return;
      judgeTick();
      run.exp.forEach(function (e) { if (!e.res) { e.res = 'miss'; run.bars[e.bar][e.i] = 'miss'; } });
      run.done = true;
      var exp = run.exp, hits = exp.filter(function (e) { return e.res === 'hit'; }).length, near = exp.filter(function (e) { return e.res === 'near'; }).length;
      var extra = run.onsets.filter(function (o) { return !o.used && o.t > run.ex0 - 0.1 && o.t < run.exp[run.exp.length - 1].t + run.win; }).length;
      var score = Math.max(0, Math.round((hits + 0.6 * near - 0.5 * extra) / exp.length * 100));
      var dts = exp.filter(function (e) { return e.dt !== undefined; }).map(function (e) { return e.dt; });
      var mean = dts.length ? dts.reduce(function (a, b) { return a + b; }, 0) / dts.length : 0;
      var rec = saveBest('strum:' + sst.pat, score);
      var msg = score + '%: ' + hits + ' on time, ' + near + ' close, ' + (exp.length - hits - near) + ' missed' + (extra ? ', ' + extra + ' extra' : '') + '.';
      if (dts.length >= 3 && Math.abs(mean) > 0.02) msg += ' On average you were ' + Math.round(Math.abs(mean) * 1000) + ' ms ' + (mean > 0 ? 'late' : 'early') + '.';
      if (!dts.length && !run.onsets.length) msg = 'I did not hear any strums. Turn on the microphone (or use the Tap button) and strum along after the count-in.';
      $('#sfeed').className = 'feedback ' + (score >= 70 ? 'ok' : 'bad');
      $('#sfeed').innerHTML = ui.esc(msg) + (rec && score ? ' <span class="pill okp">New best!</span>' : '') +
        (dts.length >= 6 && Math.abs(mean) > 0.03 ? ' <button class="btn small" id="scalib">It felt on time: adjust timing</button>' : '');
      var cb = $('#scalib');
      if (cb) cb.addEventListener('click', function () { tools().latency = Math.max(0, Math.min(0.25, latency() + mean)); PA.store.save(); $('#slat').value = Math.round(latency() * 1000); paintHead(); ui.toast('Timing adjusted by ' + Math.round(mean * 1000) + ' ms'); cb.remove(); });
      paintBars(); paintPattern(-1);
      stopClock();
    }
    function stopClock() {
      if (clock) clock.stop(); clock = null;
      clearInterval(judgeIv); judgeIv = null;
      $('#sgo').innerHTML = ui.icon('playtri') + 'Start'; $('#sgo').disabled = false;
      $('#shear').innerHTML = ui.icon('speaker') + 'Hear it'; $('#shear').disabled = false;
      $('#scount').textContent = '';
    }
    function stop() {
      if (run && run.demo) demo.off();
      if (run && !run.demo && !run.done) { run.done = true; $('#sfeed').textContent = ''; }
      stopClock(); paintPattern(-1);
    }
    $('#sgo').addEventListener('click', function () { if (clock && run && !run.demo) stop(); else start(); });
    $('#shear').addEventListener('click', function () { if (clock && run && run.demo) stop(); else hear(); });
    function tap(e) {
      if (e) e.preventDefault();
      var ctx = PA.audio.ensure(); if (!ctx) return;
      addOnset(ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0.01), 'tap');
    }
    $('#stap').addEventListener('pointerdown', tap);
    function onKey(e) { if (e.code === 'Space' && !(e.target && /input|select|textarea/i.test(e.target.tagName))) { e.preventDefault(); if (!e.repeat) tap(); } }
    document.addEventListener('keydown', onKey);
    function paintMic() {
      var m = $('#smic');
      m.innerHTML = micOn() ? '<span class="dotlive"></span>Listening for strums' : '<button class="btn small" id="smicb">' + ui.icon('mic') + 'Use the microphone</button>';
      var b = $('#smicb'); if (b) b.addEventListener('click', function () { ui.ensureMic(); });
    }
    offs.push(OnsetTap(addOnset), PA.input.onStatus(paintMic));
    paintMic(); paintHead();
    PA.strumTrainerDebug = { run: function () { return run; }, addOnset: addOnset };
    return function () { stop(); demo.off(); document.removeEventListener('keydown', onKey); offs.forEach(function (f) { f(); }); };
  }

  /* ================================================================== scale explorer */
  var xst = { root: 'A', scale: 'minor pentatonic', pos: null, labels: 'names', bpm: 90, backing: 'auto' };
  var BACKINGS = {
    minor: [['i–VII–VI–VII', [[0, 'm'], [10, ''], [8, ''], [10, '']]], ['i–iv', [[0, 'm'], [5, 'm']]], ['i–VI–III–VII', [[0, 'm'], [8, ''], [3, ''], [10, '']]]],
    major: [['I–V–vi–IV', [[0, ''], [7, ''], [9, 'm'], [5, '']]], ['I–IV', [[0, ''], [5, '']]], ['I–vi–IV–V', [[0, ''], [9, 'm'], [5, ''], [7, '']]]],
    blues: [['12-bar blues', [[0, '7'], [0, '7'], [0, '7'], [0, '7'], [5, '7'], [5, '7'], [0, '7'], [0, '7'], [7, '7'], [5, '7'], [0, '7'], [7, '7']]]],
    dorian: [['i–IV', [[0, 'm7'], [5, '']]]], mixolydian: [['I–♭VII–IV', [[0, ''], [10, ''], [5, '']]]],
    phrygian: [['i–♭II', [[0, 'm'], [1, '']]]], lydian: [['I–II', [[0, ''], [2, '']]]]
  };
  function backingFamily(scale) {
    if (/blues/.test(scale)) return 'blues';
    if (BACKINGS[scale]) return scale;
    if (/minor|locrian/.test(scale)) return 'minor';
    return 'major';
  }
  function positionsFor(root, scale) {
    var sc = PA.theory.parseScale(root + ' ' + scale); if (!sc) return [];
    var tun = PA.guitar.tuning(tuningId()), pcs = sc.intervals.map(function (iv) { return (sc.rootPc + iv) % 12; });
    var w = sc.intervals.length <= 5 ? 3 : sc.intervals.length >= 12 ? 4 : 4;
    var out = [], seen = {};
    for (var f = 0; f <= 12; f++) {
      if (pcs.indexOf((tun[0] + f) % 12) < 0) continue;
      var lo = f, hi = f + w; if (sc.intervals.length > 5 && f > 0) { lo = f - 1; hi = f + 3; }
      if (seen[lo]) continue; seen[lo] = 1;
      out.push({ lo: lo, hi: hi, root: (tun[0] + f) % 12 === sc.rootPc });
    }
    return out;
  }
  function scaleExplorer(box) {
    var scales = Object.keys(PA.theory.SCALES);
    box.innerHTML = '<div class="card ftop">' +
      '<div class="mrow"><label class="f">Key<select id="xroot">' + ROOTS.map(function (r) { return '<option value="' + r + '">' + pretty(r) + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">Scale<select id="xscale">' + scales.map(function (s) { return '<option value="' + s + '">' + s.charAt(0).toUpperCase() + s.slice(1) + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">Position<select id="xpos"></select></label></div>' +
      '<div class="mrow"><span class="small muted">Dots show</span>' + segHTML('xlab', [['names', 'Note names'], ['degrees', 'Degrees']], 'Labels') + '</div></div>' +
      '<h2 class="xtitle" id="xtitle"></h2><p class="muted" id="xnotes"></p>' +
      '<div id="xfb"></div>' +
      '<div class="xlegend small muted"><span><i class="lg root"></i>Root</span><span><i class="lg scale"></i>In this position</span><span><i class="lg dim"></i>Same scale elsewhere</span></div>' +
      '<div class="grid g2 xcards"><div class="card"><h3>Hear it</h3><div class="row" style="margin-top:8px"><button class="btn primary" id="xup">' + ui.icon('playtri') + 'Up</button><button class="btn" id="xupdown">' + ui.icon('loop') + 'Up and down</button></div>' +
      '<div class="mrow" style="margin-top:12px"><span class="small muted">Tempo</span><input type="range" id="xbpm" min="40" max="200" aria-label="Tempo"><b id="xbpmv" class="sbpmv"></b></div></div>' +
      '<div class="card"><h3>Jam over a backing track</h3><p class="small muted">Loop a chord progression and improvise with the notes on the fretboard.</p><div class="row"><select id="xback" aria-label="Backing track"></select><button class="btn primary" id="xjam">' + ui.icon('playtri') + 'Play backing</button></div>' +
      '<div class="chips xprog" id="xprog"></div></div></div>';
    var $ = function (s) { return box.querySelector(s); };
    var fb = new PA.Fretboard($('#xfb'), tall($('#xfb'), { from: 0, to: 15, tuning: tuningId(), input: true }));
    var demo = new Demo(), player = null, clock = null, positions = [];
    $('#xroot').value = xst.root; $('#xscale').value = xst.scale; $('#xbpm').value = xst.bpm;
    function sc() { return PA.theory.parseScale(xst.root + ' ' + xst.scale); }
    function curPos() { return xst.pos === 'all' ? { lo: 0, hi: 15 } : positions[+xst.pos] || positions[0] || { lo: 0, hi: 15 }; }
    function fillPositions(keep) {
      positions = positionsFor(xst.root, xst.scale);
      if (!keep || xst.pos === null || (xst.pos !== 'all' && !positions[+xst.pos])) {
        var k = 0; positions.forEach(function (p, i) { if (p.root && (k === 0 && !positions[0].root)) k = i; });
        for (var i = 0; i < positions.length; i++) if (positions[i].root && positions[i].lo >= 1) { k = i; break; }
        xst.pos = String(k);
      }
      $('#xpos').innerHTML = positions.map(function (p, i) { return '<option value="' + i + '">' + (p.lo === 0 ? 'Open position' : 'Frets ' + p.lo + '–' + p.hi) + (p.root ? ' (root on 6th string)' : '') + '</option>'; }).join('') + '<option value="all">Whole neck</option>';
      $('#xpos').value = xst.pos;
    }
    function degName(semis) { return PA.theory.DEGREE_NAMES[semis] === 'R' ? '1' : PA.theory.DEGREE_NAMES[semis] || String(semis); }
    function paint() {
      var s = sc(); if (!s) return;
      var p = curPos(), all = PA.guitar.scaleBox(s.label, 0, 15, { tuning: tuningId() });
      // phones show the chosen box (plus a fret either side) instead of the whole neck
      var from = 0, to = 15;
      if (narrow()) { if (xst.pos === 'all') to = 12; else { from = Math.max(0, p.lo - 1); to = Math.min(15, Math.max(p.hi + 1, from + 5)); } }
      if (fb.from !== from || fb.to !== to) fb.setRange(from, to);
      var marks = all.map(function (n) {
        var inBox = n.f >= p.lo && n.f <= p.hi, semis = s.intervals[n.degree];
        return { s: n.s, f: n.f, cls: !inBox ? 'dim' : n.root ? 'root' : 'scale', label: !inBox ? '' : xst.labels === 'degrees' ? degName(semis) : noteNm(n.midi) };
      });
      fb.set(marks);
      var names = PA.theory.scaleNoteNames(s).map(pretty);
      $('#xtitle').textContent = pretty(s.root) + ' ' + s.name;
      $('#xnotes').innerHTML = ui.esc(names.join(' · ')) + ' <span class="small">(' + s.intervals.map(degName).join(' ') + ')</span>';
      paintBacking();
    }
    function fam() { return BACKINGS[backingFamily(xst.scale)]; }
    function progChords(i) {
      var list = fam(), b = list[i] || list[0], rootPc = PA.theory.pcOf(xst.root);
      return b[1].map(function (c) { return PA.chordlib.transposeSymbol('C' + c[1], rootPc + c[0]); });
    }
    function paintBacking() {
      var list = fam(), sel = $('#xback'), v = sel.value;
      sel.innerHTML = '<option value="drone">Drone on ' + pretty(xst.root) + '</option>' + list.map(function (b, i) { return '<option value="' + i + '">' + ui.esc(b[0]) + ': ' + ui.esc(progChords(i).map(pretty).join(' ')) + '</option>'; }).join('');
      sel.value = v && sel.querySelector('option[value="' + v + '"]') ? v : (list.length ? '0' : 'drone');
      paintProg(-1);
    }
    function paintProg(active) {
      var v = $('#xback').value;
      var ch = v === 'drone' ? [xst.root + '5'] : progChords(+v);
      $('#xprog').innerHTML = ch.map(function (c, i) { return '<span class="chip' + (i === active ? ' on' : '') + '">' + ui.esc(pretty(c)) + '</span>'; }).join('');
    }
    function stopAll() {
      if (player) { player.stop(); player = null; }
      if (clock) { clock.stop(); clock = null; }
      demo.off();
      $('#xjam').innerHTML = ui.icon('playtri') + 'Play backing';
      $('#xup').disabled = false; $('#xupdown').disabled = false;
      paintProg(-1);
    }
    function playRun(updown) {
      stopAll();
      var p = curPos(), s = sc();
      var run = PA.guitar.scaleRun(s.label, p.lo, p.hi, { tuning: tuningId() });
      if (updown) run = run.concat(run.slice(0, -1).reverse());
      var evs = run.map(function (n, i) { return { t: i * 0.5, d: 0.5, notes: [{ midi: n.midi, s: n.s }], pos: n }; });
      player = PA.audio.playEvents(evs, xst.bpm, {
        onEvent: function (ev, i, on) { if (on) fb.flash(ev.pos.s, ev.pos.f, 'demo', Math.max(150, 30000 / xst.bpm)); },
        onEnd: function () { player = null; demo.off(); }
      });
      demo.on(player.duration * 1000 + 800);
    }
    function jam() {
      if (clock) { stopAll(); return; }
      stopAll();
      var v = $('#xback').value, chords = v === 'drone' ? [xst.root + '5'] : progChords(+v);
      var vs = chords.map(function (c) { return PA.chordlib.voicings(c, { tuning: tuningId(), limit: 1 })[0]; });
      var pattern = 'D-DU-UDU', tun = PA.guitar.tuning(tuningId());
      var rootLow = tun[0] + ((PA.theory.pcOf(xst.root) - tun[0]) % 12 + 12) % 12;
      clock = new Clock({ bpm: xst.bpm, perBeat: 2,
        schedule: function (tk, when) {
          var barI = Math.floor(tk / 8), slot = tk % 8, ci = barI % chords.length;
          if (slot % 2 === 0) PA.audio.click(when, slot === 0, 0.18);
          if (v === 'drone') {
            if (slot === 0) { PA.audio.noteOn(rootLow, 0.6, when, { dur: 60 / xst.bpm * 4, key: 6 }); PA.audio.noteOn(rootLow + 7, 0.45, when, { dur: 60 / xst.bpm * 4, key: 5 }); }
            return;
          }
          var c = pattern.charAt(slot), notes = vs[ci] ? ui.voicingNotes(vs[ci], tuningId()) : [];
          if (c === 'D' || c === 'U') PA.audio.strum(notes, { dir: c, when: when, vel: c === 'D' ? 0.5 : 0.35, dur: 60 / xst.bpm });
        },
        visual: function (tk) { if (tk % 8 === 0) paintProg(Math.floor(tk / 8) % chords.length); }
      });
      clock.start();
      PA.input.setDemoPlaying(true);
      $('#xjam').innerHTML = ui.icon('stop') + 'Stop backing';
      $('#xup').disabled = true; $('#xupdown').disabled = true;
    }
    $('#xroot').addEventListener('change', function (e) { stopAll(); xst.root = e.target.value; fillPositions(false); paint(); });
    $('#xscale').addEventListener('change', function (e) { stopAll(); xst.scale = e.target.value; fillPositions(false); paint(); });
    $('#xpos').addEventListener('change', function (e) { xst.pos = e.target.value; paint(); });
    $('#xbpm').addEventListener('input', function (e) { xst.bpm = +e.target.value; $('#xbpmv').textContent = xst.bpm + ' bpm'; if (clock) clock.bpm = xst.bpm; });
    $('#xbpmv').textContent = xst.bpm + ' bpm';
    $('#xback').addEventListener('change', function () { var was = !!clock; stopAll(); paintProg(-1); if (was) jam(); });
    seg(box, '#xlab', xst.labels, function (v) { xst.labels = v; paint(); });
    $('#xup').addEventListener('click', function () { playRun(false); });
    $('#xupdown').addEventListener('click', function () { playRun(true); });
    $('#xjam').addEventListener('click', jam);
    fillPositions(true); paint();
    return function () { stopAll(); };
  }

  /* ================================================================== one-minute chord changes */
  var cst = { a: 'G', b: 'C', secs: 60 };
  function changeTrainer(box) {
    var opts = PA.chordlib.COMMON.map(function (c) { return '<option value="' + ui.esc(c) + '">' + ui.esc(pretty(c)) + '</option>'; }).join('');
    box.innerHTML = '<div class="card ftop"><div class="mrow"><label class="f">First chord<select id="ca">' + opts + '</select></label>' +
      '<button class="btn icon cswap" id="cswap" aria-label="Swap chords">' + ui.icon('loop') + '</button>' +
      '<label class="f">Second chord<select id="cb">' + opts + '</select></label>' +
      '<label class="f">Time<select id="csecs"><option value="30">30 s</option><option value="60">1 minute</option><option value="120">2 minutes</option></select></label></div>' +
      '<p class="small muted" style="margin:8px 0 0">Switch back and forth, strumming once on each chord. A change counts when the new chord rings clean. Speed comes from fewer, smoother finger moves.</p></div>' +
      '<div class="cstage card"><div class="cpair"><div class="cbig" id="ccur"></div><div class="cnext" id="cnext"></div></div>' +
      '<div class="cnums"><div><span class="small muted">Changes</span><b id="ccount">0</b></div><div><span class="small muted">Time left</span><b id="ctime"></b></div><div><span class="small muted">Best</span><b id="cbest"></b></div></div>' +
      '<div class="row sctl"><button class="btn primary" id="cgo">' + ui.icon('playtri') + 'Start</button><button class="btn" id="cman">+1 change (no mic)</button><span class="listen" id="cmic"></span><span class="meter" id="cmeterw"><i id="cmeter"></i></span></div>' +
      '<p class="feedback" id="cfeed" aria-live="polite"></p><div class="stringfb" id="cstr"></div></div>' +
      '<div class="card chist"><h3>Your bests</h3><div id="chist"></div></div>';
    var $ = function (s) { return box.querySelector(s); };
    var g = { on: false, count: 0, exp: 0, end: 0, timer: null, poll: null, pending: 0, started: false }, offs = [];
    $('#ca').value = cst.a; $('#cb').value = cst.b; $('#csecs').value = String(cst.secs);
    function v(sym) { return PA.chordlib.voicings(sym, { tuning: tuningId(), limit: 1 })[0]; }
    function key() { return 'changes:' + [cst.a, cst.b].sort().join('-') + (cst.secs !== 60 ? ':' + cst.secs : ''); }
    function syms() { return [cst.a, cst.b]; }
    function paintPair() {
      var s = syms(), c = s[g.exp], n = s[1 - g.exp];
      $('#ccur').innerHTML = '<span class="small muted">' + (g.on ? 'Play now' : 'Start with') + '</span>' + ui.chordDiagram(v(c), { title: pretty(c), size: 150 });
      $('#cnext').innerHTML = '<span class="small muted">Then</span>' + ui.chordDiagram(v(n), { title: pretty(n), size: 96 });
      $('#ccount').textContent = g.count;
      var b = best(key()); $('#cbest').textContent = b === null ? '–' : b;
      if (!g.on) $('#ctime').textContent = cst.secs + ' s';
    }
    function paintHist() {
      var t = tools(), rows = Object.keys(t).filter(function (k) { return /^changes:/.test(k); }).map(function (k) { return [k.replace(/^changes:/, '').replace(/:(\d+)$/, ' ($1 s)').split('-').map(pretty).join(' ↔ '), t[k].best]; });
      rows.sort(function (a, b) { return b[1] - a[1]; });
      $('#chist').innerHTML = rows.length ? '<div class="facts">' + rows.slice(0, 8).map(function (r) { return '<div class="fact"><span>' + ui.esc(r[0]) + '</span><b>' + r[1] + '</b></div>'; }).join('') + '</div>' : '<p class="small muted">No scores yet. Classic first pairs: G ↔ C, C ↔ D, Am ↔ E, D ↔ A.</p>';
    }
    function check() {
      var s = syms(), exp = v(s[g.exp]), r = PA.input.chordState(exp.midis);
      if (!r || r.muted) return;
      if (!r.ready && Date.now() - g.pending < 650) return;
      g.pending = 0;
      var played = []; exp.frets.forEach(function (f, i) { if (f >= 0) played.push(6 - i); });
      $('#cstr').innerHTML = played.map(function (st, k) { return '<span class="' + (r.present[k] ? 'ok' : 'bad') + '">' + st + '</span>'; }).join('');
      if (r.ok) {
        if (g.started) { g.count++; $('#cfeed').className = 'feedback ok'; $('#cfeed').textContent = 'Clean ' + pretty(s[g.exp]) + '! Now ' + pretty(s[1 - g.exp]) + '.'; }
        else { g.started = true; $('#cfeed').className = 'feedback ok'; $('#cfeed').textContent = 'Good ' + pretty(s[g.exp]) + '. Now change!'; }
        g.exp = 1 - g.exp; paintPair();
      } else {
        $('#cfeed').className = 'feedback bad';
        $('#cfeed').textContent = r.missing.length ? 'Not clean yet: ' + r.missing.length + ' string' + (r.missing.length > 1 ? 's' : '') + ' not ringing. Strum again.' : 'Not quite ' + pretty(s[g.exp]) + '. Strum again.';
      }
    }
    function start() {
      if (cst.a === cst.b) { ui.toast('Pick two different chords'); return; }
      g.on = true; g.count = 0; g.exp = 0; g.started = false; g.end = Date.now() + cst.secs * 1000;
      $('#cgo').innerHTML = ui.icon('stop') + 'Stop';
      $('#cfeed').className = 'feedback info'; $('#cfeed').textContent = micOn() ? 'Strum ' + pretty(cst.a) + '.' : 'No microphone: press “+1 change” after each clean change (or Space).';
      paintPair();
      g.timer = setInterval(function () {
        var left = Math.max(0, Math.ceil((g.end - Date.now()) / 1000));
        $('#ctime').textContent = left + ' s';
        if (left <= 0) stop(true);
      }, 200);
      g.poll = setInterval(function () { if (g.on && g.pending && Date.now() - g.pending >= 280) check(); }, 50);
    }
    function stop(done) {
      g.on = false; clearInterval(g.timer); clearInterval(g.poll); g.pending = 0;
      $('#cgo').innerHTML = ui.icon(done ? 'restart' : 'playtri') + (done ? 'Go again' : 'Start');
      if (done) {
        var rec = saveBest(key(), g.count);
        $('#cfeed').className = 'feedback ok';
        $('#cfeed').innerHTML = '<b>' + g.count + ' changes</b> in ' + cst.secs + ' seconds.' + (rec && g.count ? ' <span class="pill okp">New best!</span>' : '') + ' Play it again tomorrow: this number climbs fast.';
        paintHist();
      }
      g.exp = 0; paintPair();
    }
    function manual() { if (!g.on) return; g.count++; g.exp = 1 - g.exp; paintPair(); }
    $('#cgo').addEventListener('click', function () { if (g.on) stop(false); else start(); });
    $('#cman').addEventListener('click', manual);
    $('#ca').addEventListener('change', function (e) { cst.a = e.target.value; if (g.on) stop(false); paintPair(); });
    $('#cb').addEventListener('change', function (e) { cst.b = e.target.value; if (g.on) stop(false); paintPair(); });
    $('#csecs').addEventListener('change', function (e) { cst.secs = +e.target.value; if (g.on) stop(false); paintPair(); });
    $('#cswap').addEventListener('click', function () { var t = cst.a; cst.a = cst.b; cst.b = t; $('#ca').value = cst.a; $('#cb').value = cst.b; if (g.on) stop(false); paintPair(); });
    function onKey(e) { if (e.code === 'Space' && !(e.target && /input|select|textarea|button/i.test(e.target.tagName))) { e.preventDefault(); manual(); } }
    document.addEventListener('keydown', onKey);
    function paintMic() {
      var m = $('#cmic');
      m.innerHTML = micOn() ? '<span class="dotlive"></span>Listening' : '<button class="btn small" id="cmicb">' + ui.icon('mic') + 'Turn on mic</button>';
      var b = $('#cmicb'); if (b) b.addEventListener('click', function () { ui.ensureMic(); });
      $('#cmeterw').style.display = micOn() ? '' : 'none';
    }
    offs.push(PA.input.onFrame(function (fr) { if (g.on && fr && fr.onset) g.pending = Date.now(); }));
    offs.push(PA.input.onStatus(paintMic));
    offs.push(PA.input.onLevel(function (rms) { var m = $('#cmeter'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; }));
    paintMic(); paintPair(); paintHist();
    return function () { g.on = false; clearInterval(g.timer); clearInterval(g.poll); document.removeEventListener('keydown', onKey); offs.forEach(function (f) { f(); }); };
  }

  PA.toolsUI = { Clock: Clock, PATTERNS: PATTERNS, positionsFor: positionsFor, slotLabels: slotLabels };
})();
