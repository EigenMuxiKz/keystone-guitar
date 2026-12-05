/* Keystone Guitar — chord library (#chords): categories, search, any root x quality, voicing browser,
   strum / arpeggio, "Check my chord" with the microphone, chord finder, capo helper */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  var ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var EASY = ['C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm', 'E7', 'A7', 'D7', 'G7', 'C7', 'B7', 'Am7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7',
    'Asus2', 'Asus4', 'Dsus2', 'Dsus4', 'Esus4', 'Cadd9', 'E5', 'A5', 'D5', 'Amaj7', 'Dmaj7', 'Gmaj7', 'Emaj7', 'A6', 'C6', 'G6', 'D6', 'E6'];
  var st = { tab: 'common', sym: null, vi: 0, root: 'C', q: '', search: '', capo: 2, finder: [-1, -1, -1, -1, -1, -1] };

  function tuningId() { return PA.store.settings().tuningId || 'standard'; }
  function pretty(sym) {
    return String(sym).replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭').replace(/\/([A-G])#/, '/$1♯').replace(/\/([A-G])b/, '/$1♭');
  }
  function prettyNote(n) { return String(n).replace(/^([A-G])##/, '$1𝄪').replace(/^([A-G])#/, '$1♯').replace(/^([A-G])bb/, '$1𝄫').replace(/^([A-G])b/, '$1♭'); }
  function vlist(sym) { return PA.chordlib.voicings(sym, { tuning: tuningId() }); }
  function firstV(sym) { return PA.chordlib.voicings(sym, { tuning: tuningId(), limit: 1 })[0] || null; }

  /* "f#m7" -> "F#m7", "c minor" -> "Cm", "bb" -> "Bb"; returns a valid symbol or null */
  function normalize(q) {
    var s = String(q || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/\s+/g, ' ');
    if (!s) return null;
    s = s.replace(/\s*(major|maj)$/i, '').replace(/\s*(minor|min)$/i, 'm').replace(/\s+/g, '');
    s = s.charAt(0).toUpperCase() + s.slice(1);
    s = s.replace(/\/([a-g])/, function (_, l) { return '/' + l.toUpperCase(); });
    s = s.replace(/^([A-G][#b]?)M(?=$|aj|7|9)/, '$1maj').replace(/^([A-G][#b]?)maj(?=$|\/)/, '$1');
    var c = PA.theory.parseChord(s);
    return c ? s : null;
  }

  var demoTimer = null;
  function demoFor(ms) {
    PA.input.setDemoPlaying(true);
    clearTimeout(demoTimer);
    demoTimer = setTimeout(function () { PA.input.setDemoPlaying(false); }, ms);
  }
  function strumV(v, dir) {
    var notes = ui.voicingNotes(v, tuningId());
    PA.audio.strum(notes, { dir: dir || 'D' });
    demoFor(2200);
  }

  PA.views.chords = {
    render: function (el) {
      var self = this;
      this.el = el; this.offs = [];
      if (ui.state.chord) { var n = normalize(ui.state.chord) || ui.state.chord; st.sym = n; st.vi = 0; delete ui.state.chord; }
      if (st.sym) detail(el, self); else library(el, self);
      // tapping the active Chords tab while a chord is open goes back to the library
      this.offs.push(navBack(function () { if (st.sym) { st.sym = null; view().rerender(); } }));
    },
    leave: function () {
      (this.offs || []).forEach(function (f) { try { f(); } catch (e) { } });
      this.offs = [];
      clearTimeout(demoTimer); PA.input.setDemoPlaying(false);
    },
    open: function (sym) { st.sym = sym; st.vi = 0; this.rerender(); },
    rerender: function () { this.leave(); this.el.innerHTML = ''; document.getElementById('main').scrollTop = 0; this.render(this.el); }
  };
  function view() { return PA.views.chords; }
  /* phones: a taller fretboard (bigger dots and gaps to tap) - the stylesheet scales marks inside .fbtall */
  function narrow() { return typeof window !== 'undefined' && window.innerWidth < 600; }
  function tall(el, o) { var n = narrow(); el.classList.toggle('fbtall', n); if (n) o.height = 420; return o; }
  function navBack(back) {
    function onClick(e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-nav="chords"]') : null;
      if (a && location.hash === '#chords' && st.sym) { e.preventDefault(); back(); }
    }
    document.addEventListener('click', onClick);
    return function () { document.removeEventListener('click', onClick); };
  }

  /* ------------------------------------------------------------------ library */
  function library(el, self) {
    ui.setTop('<h1>Chords</h1>');
    var tabs = [['common', 'Common']].concat(PA.chordlib.CATEGORIES.map(function (c) { return [c.id, c.name]; })).concat([['finder', 'Chord finder']]);
    el.innerHTML =
      '<div class="chfind">' +
        '<label class="chsearch"><span class="sr">Find a chord</span>' + ui.icon('hint', 18) +
        '<input type="search" id="csearch" placeholder="Find a chord: F#m7, Cadd9, G/B…" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + ui.esc(st.search) + '"></label>' +
        '<div class="chpick" role="group" aria-label="Build any chord"><select id="croot" aria-label="Root">' + ROOTS.map(function (r) { return '<option value="' + r + '"' + (r === st.root ? ' selected' : '') + '>' + pretty(r) + '</option>'; }).join('') + '</select>' +
        '<select id="cqual" aria-label="Chord type">' + PA.theory.CHORDS.map(function (c) { return '<option value="' + ui.esc(c.q) + '"' + (c.q === st.q ? ' selected' : '') + '>' + ui.esc(c.name) + '</option>'; }).join('') + '</select>' +
        '<button class="btn primary" id="cgo">Show</button></div>' +
      '</div>' +
      '<div class="tabs" role="tablist" id="ctabs">' + tabs.map(function (t) { return '<button class="chip" role="tab" data-t="' + t[0] + '">' + (t[0] === 'finder' ? ui.icon('fret', 18) : '') + ui.esc(t[1]) + '</button>'; }).join('') + '</div>' +
      '<div id="cbody"></div>';
    var body = el.querySelector('#cbody'), cleanup = null;
    function paintTabs() { ui.$$('#ctabs [data-t]', el).forEach(function (b) { var on = b.getAttribute('data-t') === st.tab && !st.search; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }); }
    function paint() {
      if (cleanup) { cleanup(); cleanup = null; }
      paintTabs();
      if (st.search) { body.innerHTML = searchHTML(st.search); bindCards(body); return; }
      if (st.tab === 'finder') { cleanup = finder(body); return; }
      var syms, cat = PA.chordlib.CATEGORIES.filter(function (c) { return c.id === st.tab; })[0];
      syms = cat ? cat.symbols : PA.chordlib.COMMON;
      body.innerHTML = (cat ? '' : '<p class="muted small chlead">The chords you will meet in most songs. Tap one for all its shapes, to hear it, and to check it with your guitar.</p>') + gridHTML(syms, cat ? cat.tag : null);
      bindCards(body);
    }
    self.offs.push(function () { if (cleanup) cleanup(); });
    ui.$$('#ctabs [data-t]', el).forEach(function (b) {
      b.addEventListener('click', function () { st.tab = b.getAttribute('data-t'); st.search = ''; el.querySelector('#csearch').value = ''; paint(); });
    });
    var inp = el.querySelector('#csearch');
    inp.addEventListener('input', function () { st.search = inp.value.trim(); paint(); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var n = normalize(inp.value); if (n) { inp.blur(); view().open(n); } } });
    el.querySelector('#croot').addEventListener('change', function (e) { st.root = e.target.value; });
    el.querySelector('#cqual').addEventListener('change', function (e) { st.q = e.target.value; });
    el.querySelector('#cgo').addEventListener('click', function () { view().open(st.root + st.q); });
    paint();
  }
  function card(sym, tag) {
    var v = null;
    if (tag) v = PA.chordlib.pick(sym, tag, { tuning: tuningId() });
    if (!v) v = firstV(sym);
    return '<button class="cdcard" data-sym="' + ui.esc(sym) + '" aria-label="' + ui.esc(PA.chordlib.name(sym)) + '">' +
      (v ? ui.chordDiagram(v, { title: pretty(sym), size: 112 }) : '<b>' + ui.esc(pretty(sym)) + '</b>') +
      '<small>' + ui.esc(PA.chordlib.name(sym)) + '</small></button>';
  }
  function gridHTML(syms, tag) { return '<div class="cdgrid">' + syms.map(function (s) { return card(s, tag); }).join('') + '</div>'; }
  function bindCards(box) {
    ui.$$('[data-sym]', box).forEach(function (b) { b.addEventListener('click', function () { view().open(b.getAttribute('data-sym')); }); });
  }
  function searchHTML(q) {
    var n = normalize(q), out = [], seen = {};
    function add(s) { if (!seen[s]) { seen[s] = 1; out.push(s); } }
    if (n) add(n);
    var all = PA.chordlib.COMMON.slice();
    PA.chordlib.CATEGORIES.forEach(function (c) { all = all.concat(c.symbols); });
    var ql = q.toLowerCase().replace(/♯/g, '#').replace(/♭/g, 'b');
    all.forEach(function (s) { if (s.toLowerCase().indexOf(ql) === 0) add(s); });
    // the typed root with other qualities ("F#" -> F#m, F#7 ...)
    var r = /^([a-g])([#b]?)/i.exec(ql);
    if (r && out.length < 12) {
      var root = r[1].toUpperCase() + r[2];
      ['', 'm', '7', 'm7', 'maj7', 'sus2', 'sus4', '5', 'add9'].forEach(function (qq) { if (PA.theory.parseChord(root + qq)) add(root + qq); });
    }
    if (!out.length) return '<div class="callout">No chord matches “' + ui.esc(q) + '”. Try a symbol like <b>Am</b>, <b>F#m7</b>, <b>Cadd9</b>, <b>Bb7</b> or <b>G/B</b>, or build one with the menus above.</div>';
    return (n ? '' : '<p class="small muted chlead">Chords starting with “' + ui.esc(q) + '”</p>') + gridHTML(out.slice(0, 24));
  }

  /* ------------------------------------------------------------------ detail */
  function detail(el, self) {
    var sym = st.sym, info = PA.theory.parseChord(sym);
    if (!info) { st.sym = null; library(el, self); return; }
    var list = vlist(sym);
    if (!list.length) { st.sym = null; library(el, self); ui.toast('No shapes found for ' + sym); return; }
    if (st.vi >= list.length) st.vi = 0;
    ui.setTop('<button class="btn ghost icon" id="cback" aria-label="Back to all chords">' + ui.icon('back') + '</button><h1>' + ui.esc(pretty(sym)) + '</h1>');
    document.getElementById('cback').addEventListener('click', function () { st.sym = null; view().rerender(); });
    var names = PA.theory.chordNoteNames(info).map(prettyNote);
    var std = tuningId() === 'standard';
    el.innerHTML =
      '<div class="chhead"><div><div class="bigchord">' + ui.esc(pretty(sym)) + '</div><div class="muted">' + ui.esc(PA.chordlib.name(sym)) + ' · ' + ui.esc(names.join(' ')) + '</div></div>' +
        '<div class="row chacts"><button class="btn primary" id="cstrum">' + ui.icon('speaker') + 'Strum it</button><button class="btn" id="carp">' + ui.icon('playtri') + 'Arpeggio</button>' +
        '<button class="btn" id="ccheck" aria-pressed="false">' + ui.icon('mic') + 'Check my chord</button></div></div>' +
      (std ? '' : '<p class="small muted">Shapes for ' + ui.esc(PA.guitar.TUNINGS[tuningId()] ? PA.guitar.TUNINGS[tuningId()].name : tuningId()) + ' tuning (change it in Settings).</p>') +
      '<div class="chmain">' +
        '<div class="card chvcard"><div class="chdiag" id="cdiag"></div>' +
          '<div class="chvnav"><button class="btn icon" id="cprev" aria-label="Previous shape">' + ui.icon('back') + '</button>' +
          '<div class="chvinfo"><b id="cvname"></b><span class="small muted" id="cvnum"></span></div>' +
          '<button class="btn icon" id="cnext" aria-label="Next shape"><span style="display:inline-flex;transform:scaleX(-1)">' + ui.icon('back') + '</span></button></div>' +
          '<div class="chvdots" id="cvdots"></div></div>' +
        '<div class="chright"><div id="cfb"></div><div id="ccheckbox"></div><div class="facts" id="cfacts"></div></div>' +
      '</div>' +
      '<div class="grid g2 chextra"><div class="card" id="ccapo"></div><div class="card" id="crel"></div></div>';

    var fb = new PA.Fretboard(el.querySelector('#cfb'), tall(el.querySelector('#cfb'), { from: 0, to: 5, tuning: tuningId(), input: false, labels: 'names' }));
    var status = null, checking = false;
    function cur() { return list[st.vi]; }
    function paintV() {
      var v = cur();
      el.querySelector('#cdiag').innerHTML = ui.chordDiagram(v, { title: '', names: true, size: 210, status: status || undefined, tuning: tuningId() });
      el.querySelector('#cvname').textContent = v.name || 'Shape';
      el.querySelector('#cvnum').textContent = 'Shape ' + (st.vi + 1) + ' of ' + list.length + (v.tags && v.tags.length ? ' · ' + v.tags.filter(function (t) { return !/^caged/.test(t); }).join(', ') : '');
      el.querySelector('#cvdots').innerHTML = list.map(function (_, i) { return '<i' + (i === st.vi ? ' class="on"' : '') + '></i>'; }).join('');
      var marks = PA.Fretboard.voicingMarks(v, 'chord');
      if (status) marks.forEach(function (m) { if (typeof m.f === 'number' && status[m.s]) m.cls = status[m.s] === 'ok' ? 'good' : 'bad'; });
      // mark roots
      marks.forEach(function (m) { if (typeof m.f === 'number' && !status) { var midi = PA.guitar.noteAt(m.s, m.f, tuningId()); if (((midi - info.rootPc) % 12 + 12) % 12 === 0) m.cls = 'root'; } });
      var r = PA.Fretboard.rangeFor(marks, 5);
      if (fb.from !== r.from || fb.to !== r.to) fb.setRange(r.from, r.to);
      fb.set(marks);
      paintFacts(v);
    }
    function degreeOf(midi) {
      var semis = ((midi - info.rootPc) % 12 + 12) % 12;
      for (var i = 0; i < info.intervals.length; i++) if (info.intervals[i] % 12 === semis) return PA.theory.DEGREE_NAMES[info.intervals[i]] || String(info.intervals[i]);
      return 'bass';
    }
    function paintFacts(v) {
      var tun = PA.guitar.tuning(tuningId()), perStr = [], degs = [];
      v.frets.forEach(function (f, i) {
        if (f < 0) { perStr.push('×'); degs.push('×'); return; }
        var m = tun[i] + f; perStr.push(prettyNote(PA.theory.midiToName(m).replace(/-?\d+$/, ''))); degs.push(degreeOf(m));
      });
      var formula = info.intervals.map(function (iv) { return PA.theory.DEGREE_NAMES[iv] || iv; }).join(' ');
      el.querySelector('#cfacts').innerHTML =
        fact('Notes in the chord', names.join(' ')) + fact('Formula', formula.replace(/^R/, '1')) +
        fact('Strings 6 → 1', perStr.join(' ')) + fact('Intervals 6 → 1', degs.join(' ')) +
        fact('Frets', PA.chordlib.formatFrets(v.frets)) + fact('Fingers', v.frets.map(function (f, i) { return f < 0 ? '×' : f === 0 ? '○' : (v.fingers[i] === 5 ? 'T' : v.fingers[i] || '·'); }).join(' '));
    }
    function fact(k, v) { return '<div class="fact"><span>' + ui.esc(k) + '</span><b>' + ui.esc(v) + '</b></div>'; }
    function step(d) { st.vi = (st.vi + d + list.length) % list.length; status = null; paintV(); if (checking) resetCheck(); }
    el.querySelector('#cprev').addEventListener('click', function () { step(-1); });
    el.querySelector('#cnext').addEventListener('click', function () { step(1); });
    el.querySelector('#cstrum').addEventListener('click', function () { strumV(cur(), 'D'); });
    el.querySelector('#carp').addEventListener('click', function () {
      var v = cur(), notes = ui.voicingNotes(v, tuningId()), t = PA.audio.ensure() ? PA.audio.now() + 0.05 : 0, gap = 0.28;
      notes.forEach(function (n, i) {
        PA.audio.noteOn(n.midi, 0.75, t + i * gap, { dur: 1.6, key: n.s });
        self.offs.push((function (h) { return function () { clearTimeout(h); }; })(setTimeout(function () { fb.flash(n.s, v.frets[6 - n.s], 'demo', 260); }, 50 + i * gap * 1000)));
      });
      demoFor(notes.length * gap * 1000 + 1800);
    });
    // keyboard: arrows browse shapes
    function onKey(e) { if (e.target && /input|select|textarea/i.test(e.target.tagName)) return; if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }
    document.addEventListener('keydown', onKey);
    self.offs.push(function () { document.removeEventListener('keydown', onKey); });

    /* ---- Check my chord ---- */
    var chk = { off: [], timer: null, pending: 0, clean: 0, tries: 0 };
    var box = el.querySelector('#ccheckbox');
    function resetCheck() { status = null; chk.pending = 0; paintCheck(null); }
    function paintCheck(r) {
      if (!checking) { box.innerHTML = ''; return; }
      var mic = PA.input.state.mic.status, h = '<div class="card chcheck" aria-live="polite">';
      if (mic !== 'on') {
        h += '<p><b>Turn on the microphone</b> so the app can hear your chord.</p><div class="row"><button class="btn primary" id="cmic">' + ui.icon('mic') + 'Turn on microphone</button></div>' +
          (mic === 'denied' || mic === 'unsupported' ? '<p class="small" style="margin-top:8px">' + ui.esc(PA.input.state.mic.message || '') + '</p>' : '');
      } else {
        var v = cur();
        h += '<div class="row chlisten"><span class="listen"><span class="dotlive"></span>Listening</span><span class="meter"><i id="cmeter"></i></span><span class="grow"></span>' +
          '<span class="pill">' + chk.clean + ' clean of ' + chk.tries + '</span></div>';
        if (!r) h += '<p class="chmsg">Hold the shape and strum all the strings once. Let it ring.</p>';
        else h += '<p class="chmsg ' + (r.ok ? 'ok' : 'bad') + '">' + r.msg + '</p>';
        h += '<div class="stringfb">' + v.frets.map(function (f, i) {
          var s = 6 - i, cls = f < 0 ? 'mute' : status ? status[s] || '' : '';
          var lab = f < 0 ? '×' : prettyNote(PA.theory.midiToName(PA.guitar.tuning(tuningId())[i] + f).replace(/-?\d+$/, ''));
          return '<span class="' + cls + '" title="String ' + s + '">' + s + ' · ' + lab + '</span>';
        }).join('') + '</div>';
      }
      box.innerHTML = h + '</div>';
      var mb = box.querySelector('#cmic'); if (mb) mb.addEventListener('click', function () { ui.ensureMic(); });
    }
    function evaluate() {
      var v = cur(), r = PA.input.chordState(v.midis);
      if (!r || r.muted) return false;
      if (!r.ready && Date.now() - chk.pending < 650) return false;
      chk.pending = 0; chk.tries++;
      var played = [], tun = PA.guitar.tuning(tuningId());
      v.frets.forEach(function (f, i) { if (f >= 0) played.push(6 - i); });
      status = {};
      played.forEach(function (s, k) { status[s] = r.present[k] ? 'ok' : 'bad'; });
      var msg;
      if (r.ok) { chk.clean++; msg = 'Clean! Every string rings.'; }
      else if (!r.level || r.missing.length === played.length) msg = 'I could not hear the chord clearly. Strum all the strings in one motion and let them ring.';
      else {
        var bad = played.filter(function (s) { return status[s] === 'bad'; });
        if (bad.length) msg = (bad.length === 1 ? 'String ' + bad[0] + ' is' : 'Strings ' + bad.join(', ') + ' are') + ' not ringing clearly. Press just behind the fret with your fingertip and keep other fingers off ' + (bad.length === 1 ? 'it.' : 'them.');
        else msg = 'Almost: the strings ring, but something else is sounding.';
        if (r.extra && r.extra.length) msg += ' I also hear ' + r.extra.map(function (pc) { return prettyNote(PA.theory.pcName(pc)); }).join(', ') + ', which is not in the chord: check the muted (×) strings and that each finger is on the right fret.';
      }
      r.msg = ui.esc(msg);
      paintV(); paintCheck(r);
      return true;
    }
    function startCheck() {
      checking = true; chk.clean = 0; chk.tries = 0;
      el.querySelector('#ccheck').classList.add('on'); el.querySelector('#ccheck').setAttribute('aria-pressed', 'true');
      ui.ensureMic();
      chk.off.push(PA.input.onFrame(function (fr) { if (fr && fr.onset) chk.pending = Date.now(); }));
      chk.off.push(PA.input.onStatus(function () { if (checking) paintCheck(null); }));
      chk.off.push(PA.input.onLevel(function (rms) { var m = box.querySelector('#cmeter'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; }));
      chk.timer = setInterval(function () { if (chk.pending && Date.now() - chk.pending >= 280) evaluate(); }, 50);
      paintCheck(null);
    }
    function stopCheck() {
      checking = false; status = null;
      chk.off.forEach(function (f) { f(); }); chk.off = []; clearInterval(chk.timer);
      var b = el.querySelector('#ccheck'); if (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }
      paintCheck(null); paintV();
    }
    el.querySelector('#ccheck').addEventListener('click', function () { if (checking) stopCheck(); else startCheck(); });
    self.offs.push(function () { if (checking) { checking = false; chk.off.forEach(function (f) { f(); }); clearInterval(chk.timer); } });
    self._check = { evaluate: evaluate };

    /* ---- capo helper + related ---- */
    function paintCapo() {
      var c = st.capo, shape = PA.chordlib.transposeSymbol(sym, -c);
      var sv = shape ? PA.chordlib.voicings(shape, { tuning: tuningId(), limit: 1 })[0] : null;
      var easy = [];
      for (var k = 1; k <= 9; k++) {
        var sh = PA.chordlib.transposeSymbol(sym, -k);
        if (sh && EASY.indexOf(sh) >= 0) easy.push([k, sh]);
      }
      var h = '<h3>Capo helper</h3><p class="small muted">A capo raises every open string. Play an easy shape behind it and it sounds higher.</p>' +
        '<div class="row capoq"><label class="f">Capo on fret<select id="ccsel">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (k) { return '<option' + (k === c ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></label>' +
        '<div class="capoans">With capo ' + c + ', play the <b>' + ui.esc(pretty(shape)) + '</b> shape to sound <b>' + ui.esc(pretty(sym)) + '</b>.</div>' +
        (sv ? '<div class="capodia">' + ui.chordDiagram(sv, { title: pretty(shape), size: 92 }) + '</div>' : '') + '</div>';
      if (easy.length) h += '<p class="small" style="margin:10px 0 6px"><b>Easy ways to sound ' + ui.esc(pretty(sym)) + ':</b></p><div class="chips">' +
        easy.slice(0, 4).map(function (e) { return '<button class="chip" data-capo="' + e[0] + '">Capo ' + e[0] + ' · ' + ui.esc(pretty(e[1])) + ' shape</button>'; }).join('') + '</div>';
      else h += '<p class="small muted" style="margin-top:10px">No open-chord shape gives this chord with a capo; use the barre shapes.</p>';
      var cc = el.querySelector('#ccapo'); cc.innerHTML = h;
      cc.querySelector('#ccsel').addEventListener('change', function (e) { st.capo = +e.target.value; paintCapo(); });
      ui.$$('[data-capo]', cc).forEach(function (b) { b.addEventListener('click', function () { st.capo = +b.getAttribute('data-capo'); paintCapo(); }); });
    }
    function paintRelated() {
      var root = info.root, qs = ['', 'm', '7', 'm7', 'maj7', 'sus2', 'sus4', 'add9', '5', 'dim', 'aug', '6', '9'];
      var rel = qs.map(function (q) { return root + q; }).filter(function (s) { return s !== sym && PA.theory.parseChord(s); });
      var key = info.quality === 'm' || info.quality === 'm7' ? root + ' minor' : root + ' major';
      var fam = [];
      try { fam = PA.theory.diatonicChords(PA.theory.parseKey(key)).map(function (d) { return { d: d.degree, s: d.symbol }; }); } catch (e) { fam = []; }
      var h = '<h3>Related chords</h3><p class="small muted" style="margin-bottom:8px">Other ' + ui.esc(pretty(root)) + ' chords</p><div class="chips">' +
        rel.map(function (s) { return '<button class="chip" data-rel="' + ui.esc(s) + '">' + ui.esc(pretty(s)) + '</button>'; }).join('') + '</div>';
      if (fam.length) h += '<p class="small muted" style="margin:12px 0 8px">Chords in the key of ' + ui.esc(pretty(key.split(' ')[0]) + ' ' + key.split(' ')[1]) + '</p><div class="chips">' +
        fam.map(function (f) { return '<button class="chip" data-rel="' + ui.esc(f.s) + '"><span class="muted small">' + ui.esc(f.d) + '</span> ' + ui.esc(pretty(f.s)) + '</button>'; }).join('') + '</div>';
      var rr = el.querySelector('#crel'); rr.innerHTML = h;
      ui.$$('[data-rel]', rr).forEach(function (b) { b.addEventListener('click', function () { view().open(b.getAttribute('data-rel')); }); });
    }
    paintV(); paintCapo(); paintRelated();
  }

  /* ------------------------------------------------------------------ chord finder */
  function finder(box) {
    box.innerHTML = '<p class="muted chlead">Tap the fretboard to place one finger per string; tap it again to lift it. Use the buttons under the fretboard to play a string open (○) or mute it (×). The app names the chord.</p>' +
      '<div id="ffb"></div>' +
      '<div class="fstrings" id="fstr"></div>' +
      '<div class="fres card"><div class="fdiag" id="fdiag"></div><div class="finfo"><div class="small muted">This chord is</div><div class="bigchord" id="fname">–</div><div class="muted" id="ffull"></div>' +
      '<div class="chips" id="falt" style="margin-top:8px"></div>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" id="fstrum">' + ui.icon('speaker') + 'Strum</button><button class="btn" id="fopen">Open in library</button><button class="btn ghost" id="fclear">' + ui.icon('trash') + 'Clear</button></div></div></div>';
    var fr = st.finder;
    var fb = new PA.Fretboard(box.querySelector('#ffb'), tall(box.querySelector('#ffb'), { from: 0, to: narrow() ? 9 : 12, tuning: tuningId(), input: false, onTap: function (p) {
      var i = 6 - p.s; fr[i] = fr[i] === p.f ? -1 : p.f; paint();
    } }));
    var best = null;
    function paint() {
      fb.set(fr.map(function (f, i) { return f < 0 ? { s: 6 - i, f: 'x' } : { s: 6 - i, f: f, cls: 'chord' }; }));
      var tun = PA.guitar.tuning(tuningId());
      box.querySelector('#fstr').innerHTML = fr.map(function (f, i) {
        var s = 6 - i, nm = prettyNote(PA.theory.midiToName(tun[i] + Math.max(0, f)).replace(/-?\d+$/, ''));
        return '<div class="fsc"><span class="small muted">' + s + '</span><button class="btn small' + (f === 0 ? ' on' : '') + '" data-o="' + i + '" aria-label="String ' + s + ' open">○</button>' +
          '<button class="btn small' + (f < 0 ? ' on' : '') + '" data-x="' + i + '" aria-label="String ' + s + ' muted">×</button><b>' + (f < 0 ? '–' : nm) + '</b></div>';
      }).join('');
      ui.$$('[data-o]', box).forEach(function (b) { b.addEventListener('click', function () { fr[+b.getAttribute('data-o')] = 0; paint(); }); });
      ui.$$('[data-x]', box).forEach(function (b) { b.addEventListener('click', function () { fr[+b.getAttribute('data-x')] = -1; paint(); }); });
      var n = fr.filter(function (f) { return f >= 0; }).length;
      var res = n >= 2 ? PA.chordlib.identifyAll(fr.slice(), tuningId()) : [];
      best = res[0] ? res[0].symbol : null;
      var v = ui.voicingFromString(PA.chordlib.formatFrets(fr));
      box.querySelector('#fdiag').innerHTML = v && n ? ui.chordDiagram(v, { names: true, size: 150, tuning: tuningId() }) : '';
      box.querySelector('#fname').textContent = best ? pretty(best) : n < 2 ? '–' : '?';
      box.querySelector('#ffull').textContent = best ? res[0].name : n < 2 ? 'Place at least two notes.' : 'Not a chord I know. Notes: ' + fr.map(function (f, i) { return f < 0 ? null : prettyNote(PA.theory.midiToName(tun[i] + f).replace(/-?\d+$/, '')); }).filter(Boolean).join(' ');
      box.querySelector('#falt').innerHTML = res.slice(1, 4).map(function (r) { return '<span class="pill">or ' + ui.esc(pretty(r.symbol)) + '</span>'; }).join('');
      box.querySelector('#fopen').disabled = !best;
      box.querySelector('#fstrum').disabled = !n;
    }
    box.querySelector('#fclear').addEventListener('click', function () { for (var i = 0; i < 6; i++) fr[i] = -1; paint(); });
    box.querySelector('#fstrum').addEventListener('click', function () { strumV({ frets: fr.slice() }, 'D'); });
    box.querySelector('#fopen').addEventListener('click', function () { if (best) view().open(best); });
    paint();
    return function () { };
  }

  PA.chordsUI = { normalize: normalize, pretty: pretty };
})();
