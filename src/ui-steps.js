/* Keystone Guitar — lesson step players. PA.steps[type](stepEl, step, api); api comes from the lesson player (ui-learn.js).
   Every graded step works three ways: microphone (primary), tapping the on-screen fretboard / buttons, and for
   chord / strum / changes a no-mic self-check ("I played it") so nobody is ever stuck. */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;
  var steps = (PA.steps = PA.steps || {});

  function T() { return PA.theory; }
  function G() { return PA.guitar; }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rnd(a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pcOf(m) { return ((m % 12) + 12) % 12; }
  function nn(m) { return T().midiToName(m).replace(/-?\d+$/, ''); }
  function stdTuning() { return G().tuning('standard'); }
  var ORD = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', 6: '6th' };
  function sName(s) { return G().stringName(s, 'standard'); }
  function stringLabel(s) { return 'string ' + s + ' (' + (s === 6 ? 'low E' : s === 1 ? 'high e' : sName(s)) + ')'; }
  function cap(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  function where(p) { return stringLabel(p.s) + (p.f === 0 ? ', open' : ', fret ' + p.f); }
  function btn(label, cls, icon, attrs) { return '<button class="btn ' + (cls || '') + '"' + (attrs || '') + '>' + (icon ? ui.icon(icon) : '') + '<span>' + ui.esc(label) + '</span></button>'; }
  function setBtn(b, label, icon) { b.innerHTML = (icon ? ui.icon(icon) : '') + '<span>' + ui.esc(label) + '</span>'; }
  function micOn() { return PA.input.state.mic.status === 'on'; }
  function settings() { return PA.store.settings(); }
  steps.GRADED = { play: 1, chord: 1, changes: 1, strum: 1, rhythm: 1, find: 1, fretNote: 1, scale: 1, tune: 1, quiz: 1, ear: 1, song: 1 };

  /* ---------------------------------------------------------------- shared pieces */

  /* the app is about to make sound for ms: keep the mic from grading the speaker */
  var demoTimer = null, demoUntil = 0;
  function demoFor(ms) {
    var until = Date.now() + ms;
    if (until > demoUntil) demoUntil = until;
    PA.input.setDemoPlaying(true);
    clearTimeout(demoTimer);
    demoTimer = setTimeout(function () { demoUntil = 0; PA.input.setDemoPlaying(false); }, Math.max(0, demoUntil - Date.now()));
  }
  function demoEnd() { clearTimeout(demoTimer); demoUntil = 0; PA.input.setDemoPlaying(false); }
  steps.demoFor = demoFor;

  /* fretboard sized for touch: the drawing is 1000 units wide by default, which makes strings, dots and labels tiny on a
     phone. Lesson boards use a narrower drawing on narrow screens (bigger dots and text) and a height that keeps the
     strings ~40-44 px apart on screen. Done by rescaling the shared Fretboard geometry on this instance only. */
  function fbDims(px) {
    px = px || 800;
    var W = Math.round(Math.max(420, Math.min(1000, px * 1.1))), sc = px / W;
    var sp = (px < 600 ? 40 : 44) / sc;
    return { W: W, H: Math.round(Math.min(560, 44 + 5 * sp)) };
  }
  var baseGeom = null;
  function sizedGeom() {
    var g = baseGeom.call(this), W2 = this.lsW || g.W;
    if (W2 === g.W) return g;
    var k = (W2 - g.x0 - 8) / (g.W - g.x0 - 8);
    g.pos.forEach(function (p) { p.x = g.x0 + (p.x - g.x0) * k; });
    g.W = W2;
    return g;
  }
  function makeFretboard(host, api, opts) {
    var wrap = document.createElement('div'); wrap.className = 'lfb';
    host.appendChild(wrap);
    opts = opts || {};
    var w = wrap.clientWidth || host.clientWidth || 800, d = fbDims(w);
    opts.height = d.H;
    if (opts.tuning === undefined) opts.tuning = 'standard';
    var fb = new PA.Fretboard(wrap, opts);
    if (!baseGeom) baseGeom = PA.Fretboard.prototype.geom;
    fb.lsW = d.W; fb.geom = sizedGeom;
    fb.render(); fb.paint();
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () {
        var nw = wrap.clientWidth; if (!nw || Math.abs(nw - w) < 30) return;
        w = nw; var nd = fbDims(nw);
        if (Math.abs(nd.H - fb.o.height) < 8 && Math.abs(nd.W - fb.lsW) < 20) return;
        fb.o.height = nd.H; fb.lsW = nd.W; fb.render(); fb.paint();
      });
      ro.observe(wrap);
      api.cleanup(function () { ro.disconnect(); });
    }
    return fb;
  }
  steps.makeFretboard = makeFretboard;

  /* "Turn on mic" button / listening meter */
  function micBar(api, host, hint) {
    var box = document.createElement('div'); box.className = 'lsmic';
    host.appendChild(box);
    function paint() {
      var st = PA.input.state.mic.status;
      if (st === 'on') box.innerHTML = '<span class="listen" title="The app is listening to your guitar"><span class="ldot"></span>Listening<span class="meter"><i></i></span></span>';
      else box.innerHTML = '<button class="btn lsmicbtn">' + ui.icon('mic') + '<span>' + (st === 'asking' ? 'Waiting for permission…' : 'Turn on mic') + '</span></button>' +
        (hint ? '<span class="small muted lsmichint">' + ui.esc(hint) + '</span>' : '');
      var b = box.querySelector('button');
      if (b) b.addEventListener('click', function () { ui.ensureMic(); });
    }
    paint();
    api.onStatus(paint);
    api.onLevel(function (rms) { var m = box.querySelector('.meter i'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; });
    return box;
  }
  steps.micBar = micBar;

  /* no-mic fallback: mark it yourself (counts as a self-check: at most 2 stars for the lesson) */
  function selfCheck(api, host, label, onClick, prompt) {
    var row = ui.el('<div class="lself"><span class="small muted">' + ui.esc(prompt || 'No microphone?') + '</span>' + btn(label || 'I played it', 'lselfbtn', 'check') + '</div>');
    host.appendChild(row);
    row.querySelector('button').addEventListener('click', function () {
      if (onClick && onClick() === false) return;
      api.done(0.75, { self: true });
      api.setFeedback('Marked as played. Turn on the mic and the app can check you for three stars.', 'info');
    });
    return row;
  }

  /* group parsed tab notes into sound events */
  function noteEvents(notes) {
    var map = {}, out = [];
    notes.forEach(function (n) {
      var k = Math.round(n.t * 1000);
      var ev = map[k];
      if (!ev) { ev = map[k] = { t: n.t, d: n.d, notes: [] }; out.push(ev); }
      ev.d = Math.min(ev.d, n.d);
      ev.notes.push({ midi: n.dead ? null : n.midi, s: n.s });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }
  /* play events with the mic muted; cursor callback per animation frame (beat) */
  function playDemo(api, events, bpm, o) {
    o = o || {};
    PA.input.setDemoPlaying(true);
    var raf = 0, stopped = false;
    var ctl = PA.audio.playEvents(events, bpm, {
      totalBeats: o.totalBeats,
      onEvent: o.onEvent,
      onEnd: function () { stop(true); }
    });
    function frame() {
      if (stopped) return;
      if (o.onBeat && ctl.startTime !== undefined) o.onBeat((PA.audio.now() - ctl.startTime) / ctl.spb);
      raf = requestAnimationFrame(frame);
    }
    if (o.onBeat) raf = requestAnimationFrame(frame);
    if (ctl.startTime === undefined) setTimeout(function () { stop(true); }, 0);   // no audio here: end at once
    function stop(natural) {
      if (stopped) return; stopped = true;
      cancelAnimationFrame(raf);
      if (!natural) ctl.stop();
      demoEnd();
      if (o.onEnd) o.onEnd(!!natural);
    }
    api.cleanup(function () { stop(false); });
    return { stop: function () { stop(false); }, running: function () { return !stopped; } };
  }
  steps.playDemo = playDemo;

  function voicing(sym, pick2) {
    var v = ui.voicingFor(sym, pick2);
    if (!v) return null;
    if (!v.midis) v.midis = ui.midisOf(v.frets);
    return v;
  }
  /* expected notes of a voicing, low string first, with the string number */
  function voicingTargets(v) {
    var tun = stdTuning(), out = [];
    v.frets.forEach(function (f, i) { if (f >= 0) out.push({ s: 6 - i, f: f, midi: tun[i] + f }); });
    return out;
  }
  function strumVoicing(v, dir, dur) {
    PA.audio.strum(ui.voicingNotes(v), { dir: dir || 'D', dur: dur || 2.2 });
  }
  function hearChord(v) { demoFor(2600); strumVoicing(v, 'D', 2.2); }

  /* mic chord check: calls cb(result) once per new strum (after the analysis window is complete) */
  function ChordListener(api, getExpected, cb) {
    var baseline = keyOf(PA.input.chordState(getExpected() || []));
    var lastKey = baseline, paused = false;
    function keyOf(r) { return r ? (r.strumT !== null && r.strumT !== undefined ? r.strumT : null) : null; }
    api.interval(function () {
      if (paused) return;
      var exp = getExpected(); if (!exp || !exp.length) return;
      var r = PA.input.chordState(exp);
      if (!r || r.muted || !r.ready) return;
      var k = keyOf(r);
      if (k === null || k === lastKey) return;
      lastKey = k;
      cb(r);
    }, 70);
    return {
      rebase: function () { var r = PA.input.chordState(getExpected() || []); lastKey = keyOf(r); },
      pause: function (b) { paused = !!b; if (!b) this.rebase(); }
    };
  }
  steps.ChordListener = ChordListener;

  /* per-string status for the diagram and the .stringfb row */
  function stringStatus(targets, r) {
    var st = {};
    targets.forEach(function (t, i) { st[t.s] = r.present[i] === false ? 'bad' : 'ok'; });
    return st;
  }
  function stringRow(v, st) {
    var h = '';
    for (var s = 6; s >= 1; s--) {
      var f = v.frets[6 - s];
      var cls = f < 0 ? 'mute' : st && st[s] ? st[s] : '';
      var mark = f < 0 ? '×' : cls === 'ok' ? '✓' : cls === 'bad' ? '✗' : '';
      h += '<span class="' + cls + '" title="' + ui.esc(stringLabel(s)) + '"><b>' + sName(s) + '</b>' + (mark ? ' ' + mark : '') + '</span>';
    }
    return h;
  }
  function chordFeedback(targets, r) {
    var miss = [];
    targets.forEach(function (t, i) { if (r.present[i] === false) miss.push(t); });
    var msg = '';
    if (miss.length) {
      msg = miss.length > 2 ? 'Several strings did not ring. Strum all the strings that have a dot or an open circle.'
        : miss.map(function (t) { return stringLabel(t.s); }).join(' and ') + (miss.length > 1 ? ' did' : ' did') + ' not ring clearly. ' +
        (miss.some(function (t) { return t.f > 0; }) ? 'Press right behind the fret on your fingertip.' : 'Keep your fingers off the open string.');
    }
    if (r.extra && r.extra.length) msg += (msg ? ' ' : '') + 'I also heard ' + r.extra.map(function (pc) { return T().pcName(pc); }).join(', ') + ' – check for a wrong fret or a string that should be muted.';
    return cap(msg) || 'Not quite. Strum again and let it ring.';
  }

  /* tap a chord shape on the fretboard: every played string at its fret */
  function ChordTapper(api, fb, getTargets, onComplete, onWrong) {
    var tapped = {}, wrong = 0;
    function paint(extraCls) {
      var tg = getTargets(); if (!tg) return;
      var v = tg.v, marks = PA.Fretboard.voicingMarks(v, 'chord', true);
      marks.forEach(function (m) { if (typeof m.f === 'number' && tapped[m.s]) m.cls = 'good'; });
      fb.set(marks);
    }
    api.onInput(function (e) {
      if (e.type !== 'on' || e.source !== 'screen' || !e.pos) return;
      var tg = getTargets(); if (!tg) return;
      var p = e.pos, f = tg.v.frets[6 - p.s];
      if (f === p.f && f >= 0) {
        tapped[p.s] = 1; paint();
        var need = tg.v.frets.filter(function (x) { return x >= 0; }).length;
        if (Object.keys(tapped).length >= need) { var w = wrong; tapped = {}; wrong = 0; onComplete(w); paint(); }
        else api.setFeedback('Good. ' + (need - Object.keys(tapped).length) + ' more string' + (need - Object.keys(tapped).length > 1 ? 's' : '') + ' to place.', 'info');
      } else {
        wrong++;
        fb.flash(p.s, p.f, 'bad', 400);
        api.setFeedback(cap(f < 0 ? stringLabel(p.s) + ' is not played in this chord (×).' : stringLabel(p.s) + (f === 0 ? ' is played open.' : ' needs fret ' + f + '.')), 'bad');
        if (onWrong) onWrong();
      }
    });
    return { reset: function () { tapped = {}; wrong = 0; paint(); }, paint: paint };
  }

  /* a TabView inside a framed box */
  function tabBox(host, score, opts) {
    var box = document.createElement('div'); box.className = 'lstab';
    host.appendChild(box);
    var tv = new PA.TabView(box, score, Object.assign({ ppb: 58, names: !!settings().tabNames }, opts || {}));
    return tv;
  }
  function tabScore(tab, ts, chords) {
    var tun = stdTuning();
    var p = G().parseTab(tab, tun);
    var lane = chords ? G().parseChordLane(chords) : [];
    return { notes: p.notes, totalBeats: Math.max(p.totalBeats, lane.length ? G().laneBeats(lane) : 0), timeSig: ts || [4, 4], tuning: tun, chords: lane, strums: [] };
  }
  function marksFor(notes, cls, labelFn) {
    return notes.map(function (n) { return { s: n.s, f: n.dead ? 'x' : n.f, cls: cls, label: labelFn ? labelFn(n) : undefined }; });
  }
  /* fret range for marks / notes; open strings stay visible (and tappable) when a shape or line uses them */
  function rangeFor(notes, minSpan) {
    var pts = notes.filter(function (n) { return !n.dead && typeof n.f === 'number' && n.f >= 0; }).map(function (n) { return { s: n.s, f: n.f }; });
    var r = PA.Fretboard.rangeFor(pts, minSpan || 5);
    if (r.from > 0 && pts.some(function (p) { return p.f === 0; })) r = { from: 0, to: Math.max(r.to, minSpan || 5) };
    return r;
  }
  function voicingRange(vs, minSpan) {
    var m = []; vs.forEach(function (v) { if (v) m = m.concat(PA.Fretboard.voicingMarks(v)); });
    return rangeFor(m, minSpan);
  }
  function tempoPill(bpm, ts) { return '<span class="pill lstempo" title="Tempo">♩ = ' + (bpm || 80) + (ts && (ts[0] !== 4 || ts[1] !== 4) ? ' · ' + ts[0] + '/' + ts[1] : '') + '</span>'; }

  /* ---------------------------------------------------------------- read */
  steps.read = function (el, s, api) {
    if (s.html) { var d = document.createElement('div'); d.className = 'steptext'; d.innerHTML = ui.safeHTML(s.html, true); el.appendChild(d); }
    if (s.chord || s.voicing) {
      var v = s.voicing ? voicing(s.chord || '', s.voicing) : voicing(s.chord);
      if (v) {
        var box = ui.el('<div class="lreadchord"><div class="lcdwrap">' + ui.chordDiagram(v, { title: s.chord || '', names: true, size: 150 }) + '</div>' +
          '<div class="grid"><div><div class="bigchord">' + ui.esc(s.chord || '') + '</div>' + (s.chord ? '<div class="muted">' + ui.esc(PA.chordlib.name(s.chord) || '') + '</div>' : '') + '</div>' +
          '<div class="row">' + btn('Hear it', '', 'speaker') + '</div></div></div>');
        el.appendChild(box);
        box.querySelector('button').addEventListener('click', function () { hearChord(v); });
      }
    }
    if (s.fretboard) {
      var f = s.fretboard;
      var fb = makeFretboard(el, api, { from: f.from || 0, to: f.to === undefined ? 12 : f.to, input: false });
      fb.set((f.marks || []).map(function (m) { return { s: m.s, f: m.f, cls: m.cls || (m.label === 'R' ? 'root' : 'hint'), label: m.label === '' ? undefined : m.label }; }));
    }
    if (s.tab) {
      var sc = tabScore(s.tab, s.timeSig);
      var tv = tabBox(el, sc, { follow: false });
      var row = ui.el('<div class="row">' + btn('Hear it', '', 'speaker') + '</div>');
      el.appendChild(row);
      var cur = null;
      row.querySelector('button').addEventListener('click', function () {
        if (cur && cur.running()) { cur.stop(); return; }
        setBtn(row.querySelector('button'), 'Stop', 'stop');
        cur = playDemo(api, noteEvents(sc.notes), s.bpm || 80, { totalBeats: sc.totalBeats, onBeat: function (b) { tv.setCursor(Math.min(b, sc.totalBeats)); },
          onEnd: function () { setBtn(row.querySelector('button'), 'Hear it', 'speaker'); tv.setCursor(0); } });
      });
    }
    api.done(null, { quiet: true });
  };

  /* ---------------------------------------------------------------- listen */
  steps.listen = function (el, s, api) {
    var ts = s.timeSig || [4, 4], bpm = s.bpm || 80;
    var sc = tabScore(s.tab || '', ts, s.chords);
    var events = [];
    if (s.tab) events = noteEvents(sc.notes);
    if (s.chords && s.strum && !s.tab) {
      sc.strums = G().strumEvents(sc.chords, s.strum, ts);
      sc.strums.forEach(function (st, i) {
        var v = voicing(st.symbol, st.voicing);
        var nx = sc.strums[i + 1], d = nx ? nx.t - st.t : 1;
        if (v) events.push({ t: st.t, d: d, notes: ui.voicingNotes(v), strum: st.dir, mute: st.mute, sym: st.symbol, v: v });
      });
    } else if (s.chords && !s.tab) {
      sc.chords.forEach(function (c) { var v = c.symbol && voicing(c.symbol, c.voicing); if (v) events.push({ t: c.t, d: c.d, notes: ui.voicingNotes(v), strum: 'D', sym: c.symbol, v: v }); });
    }
    var top = ui.el('<div class="row lsctl">' + btn('Play', 'primary', 'playtri') + tempoPill(bpm, ts) + '</div>');
    el.appendChild(top);
    var tv = tabBox(el, sc, {});
    var allNotes = sc.notes.slice();
    var firstV = events.length && events[0].v;
    var range = firstV ? voicingRange(events.map(function (e) { return e.v; }), 4) : rangeFor(allNotes, 4);
    var fb = makeFretboard(el, api, { from: range.from, to: range.to, input: false });
    if (firstV) fb.set(PA.Fretboard.voicingMarks(firstV, 'chord'));
    var cur = null, b = top.querySelector('button');
    function idle() { setBtn(b, 'Play again', 'playtri'); tv.setCursor(0); if (firstV) fb.set(PA.Fretboard.voicingMarks(firstV, 'chord')); else fb.set([]); }
    b.addEventListener('click', function () {
      if (cur && cur.running()) { cur.stop(); return; }
      setBtn(b, 'Stop', 'stop');
      tv.clearMarks();
      cur = playDemo(api, events, bpm, {
        totalBeats: sc.totalBeats,
        onBeat: function (bt) { tv.setCursor(Math.max(0, Math.min(bt, sc.totalBeats))); },
        onEvent: function (ev, i, on) {
          if (ev.v) { if (on) fb.set(PA.Fretboard.voicingMarks(ev.v, 'demo')); return; }
          ev.notes.forEach(function (n) { if (n.midi !== null && on) fb.flash(n.s, n.midi - stdTuning()[6 - n.s], 'demo', Math.max(150, ev.d * 60000 / bpm * 0.9)); });
          if (on) { var gi = tv.groupAt(ev.t - 1e-4); tv.markGroup(gi, 'play'); if (gi > 0) tv.markGroup(gi - 1, ''); }
        },
        onEnd: function () { tv.clearMarks(); idle(); }
      });
    });
    api.done(null, { quiet: true });
  };

  /* ---------------------------------------------------------------- play (wait mode) */
  function noteMatches(n, midi, src) {
    if (n.midi === null || n.midi === undefined) return false;
    if (PA.input.matches(n.midi, midi, src)) return true;
    if (n.bend && PA.input.matches(n.midi + n.bend, midi, src)) return true;
    if (n.release && PA.input.matches(n.midi + 2, midi, src)) return true;
    return false;
  }
  /* WaitSeq: groups [{t, notes:[{s,f,midi,...}], refs:[tab group index]}]; o: {tv, fb, onFinish(acc), label(n)} */
  function WaitSeq(api, groups, o) {
    var gi = 0, hit = {}, correct = 0, wrong = 0, finished = false, paused = false, lastWrong = 0, wrongStreak = 0, shownAt = 0;
    var fb = o.fb, tv = o.tv;
    function live(g) { return g.notes.filter(function (n) { return !n.dead; }); }
    function label(n) { return o.label ? o.label(n) : (n.finger ? (n.finger === 5 ? 'T' : String(n.finger)) : nn(n.midi)); }
    function show() {
      if (gi >= groups.length) return;
      var g = groups[gi], nx = groups[gi + 1];
      var marks = o.base ? o.base().slice() : [];
      if (nx) live(nx).forEach(function (n) { if (!g.notes.some(function (m) { return m.s === n.s && m.f === n.f; })) marks.push({ s: n.s, f: n.f, cls: 'ghost', label: label(n) }); });
      g.notes.forEach(function (n, k) { marks.push({ s: n.s, f: n.dead ? 'x' : n.f, cls: hit[k] ? 'good' : 'cur', label: label(n) }); });
      fb.set(marks);
      fb.el.setAttribute('data-expect', g.notes.filter(function (n, k) { return !hit[k] && !n.dead; }).map(function (n) { return n.midi; }).join(','));
      if (tv) { (g.refs || []).forEach(function (r) { tv.markGroup(r, 'cur'); }); tv.setCursor(g.t); }
      shownAt = Date.now();
      if (cl) cl.rebase();
      if (o.onShow) o.onShow(g, gi);
    }
    function advance() {
      var g = groups[gi];
      if (tv) (g.refs || []).forEach(function (r) { tv.markGroup(r, 'good'); });
      gi++; hit = {}; wrongStreak = 0;
      if (gi >= groups.length) {
        finished = true;
        fb.el.setAttribute('data-expect', '');
        fb.set(o.base ? o.base() : []);
        if (tv) tv.setCursor(groups[groups.length - 1].t + (groups[groups.length - 1].d || 1));
        var acc = correct / Math.max(1, correct + wrong);
        if (o.onFinish) o.onFinish(acc, correct, wrong);
        return;
      }
      show();
    }
    function expectText(g) {
      return live(g).filter(function (n, k) { return !hit[g.notes.indexOf(n)]; }).map(function (n) { return nn(n.midi) + ' (' + (n.f === 0 ? 'open ' + sName(n.s) : sName(n.s) + ' string, fret ' + n.f) + ')'; }).join(' + ');
    }
    api.onInput(function (e) {
      if (e.type !== 'on' || finished || paused) return;
      var g = groups[gi], target = -1;
      if (!live(g).length) { advance(); return; }   // only dead notes: any sound will do
      // screen taps: prefer the exact spot, else the same pitch
      g.notes.forEach(function (n, k) {
        if (target >= 0 || hit[k] || n.dead) return;
        if (e.pos && e.source === 'screen' && n.s === e.pos.s && n.f === e.pos.f) target = k;
      });
      if (target < 0) g.notes.forEach(function (n, k) { if (target < 0 && !hit[k] && noteMatches(n, e.midi, e.source)) target = k; });
      if (target >= 0) {
        hit[target] = 1; correct++; wrongStreak = 0;
        var n = g.notes[target];
        fb.flash(n.s, n.f, 'good', 250);
        if (live(g).every(function (m) { return hit[g.notes.indexOf(m)]; })) { api.setFeedback('', ''); advance(); }
        else { show(); api.setFeedback('Good. Now ' + expectText(g) + '.', 'info'); }
        return;
      }
      // the mic still hears notes that are ringing: the previous group, notes already hit in this group
      if (e.source === 'mic') {
        var prev = groups[gi - 1];
        var ringing = (prev ? live(prev) : []).concat(g.notes.filter(function (m, k) { return hit[k]; }));
        if (ringing.some(function (m) { return noteMatches(m, e.midi, 'mic'); })) return;
        if (Date.now() - shownAt < 150) return;
        if (Date.now() - lastWrong < 400) return;
      }
      lastWrong = Date.now();
      wrong++; wrongStreak++;
      if (e.pos) fb.flash(e.pos.s, e.pos.f, 'bad', 350);
      api.setFeedback((wrongStreak >= 2 ? 'Look at the blue dot: ' : 'That was ' + nn(e.midi) + '. Play ') + expectText(g) + '.', 'bad');
    });
    // chords and double stops through the mic: the chord check is more reliable than single note events
    var cl = ChordListener(api, function () {
      if (finished || paused) return null;
      var g = groups[gi]; var l = live(g);
      return l.length >= 2 ? l.map(function (n) { return n.midi; }) : null;
    }, function (r) {
      var g = groups[gi];
      if (r.ok) { correct += live(g).length; advance(); api.setFeedback('Clean!', 'ok'); }
      else {
        var miss = []; live(g).forEach(function (n, i) { if (r.present[i] === false && !hit[g.notes.indexOf(n)]) miss.push(n); });
        if (miss.length) api.setFeedback('Missing: ' + miss.map(function (n) { return nn(n.midi) + ' on the ' + sName(n.s) + ' string'; }).join(', ') + '.', 'bad');
      }
    });
    show();
    return {
      reset: function () { gi = 0; hit = {}; correct = 0; wrong = 0; finished = false; if (tv) tv.clearMarks(); show(); },
      pause: function (b) { paused = !!b; cl.pause(b); if (!b && !finished) show(); },
      finished: function () { return finished; },
      index: function () { return gi; }
    };
  }
  steps.WaitSeq = WaitSeq;

  steps.play = function (el, s, api) {
    var ts = s.timeSig || [4, 4], bpm = s.bpm || 80;
    var sc = tabScore(s.tab, ts);
    var top = ui.el('<div class="row lsctl">' + btn('Listen', '', 'speaker') + btn('Start over', '', 'restart') + tempoPill(bpm, ts) + '<span class="grow"></span></div>');
    el.appendChild(top);
    micBar(api, top, 'or tap the fretboard');
    var tv = tabBox(el, sc, {});
    var r = rangeFor(sc.notes, 4);
    var fb = makeFretboard(el, api, { from: r.from, to: r.to, labels: 'names' });
    var groups = tv.groups.map(function (g, i) { return { t: g.t, d: g.d, notes: g.idx.map(function (k) { return sc.notes[k]; }), refs: [i] }; });
    var seq = WaitSeq(api, groups, {
      tv: tv, fb: fb,
      onFinish: function (acc, c, w) {
        api.done(acc);
        api.setFeedback(acc >= 0.9 ? 'Well played! ' + c + ' of ' + (c + w) + ' notes clean.' : 'Done. ' + c + ' right, ' + w + ' wrong. Press Start over to try again.', acc >= 0.7 ? 'ok' : 'bad');
      }
    });
    var cur = null, lb = top.querySelector('button');
    lb.addEventListener('click', function () {
      if (cur && cur.running()) { cur.stop(); return; }
      seq.pause(true); setBtn(lb, 'Stop', 'stop');
      cur = playDemo(api, noteEvents(sc.notes), bpm, {
        totalBeats: sc.totalBeats,
        onBeat: function (b) { tv.setCursor(Math.max(0, Math.min(b, sc.totalBeats))); },
        onEvent: function (ev, i, on) { if (on) ev.notes.forEach(function (n) { if (n.midi !== null) fb.flash(n.s, n.midi - stdTuning()[6 - n.s], 'demo', Math.max(150, ev.d * 60000 / bpm * 0.9)); }); },
        onEnd: function () { setBtn(lb, 'Listen', 'speaker'); seq.pause(false); }
      });
    });
    top.querySelectorAll('button')[1].addEventListener('click', function () { if (cur) cur.stop(); seq.reset(); api.setFeedback('', ''); });
    api.setFeedback(groups.length && groups[0].notes.length > 1 ? 'Play the blue notes together. The tab waits for you.' : 'Play the blue note. The tab waits for you.', 'info');
  };

  /* ---------------------------------------------------------------- chord */
  steps.chord = function (el, s, api) {
    var v = voicing(s.chord, s.voicing);
    if (!v) { el.appendChild(ui.el('<p class="muted">Unknown chord ' + ui.esc(s.chord) + '</p>')); api.done(null); return; }
    var targets = voicingTargets(v), midis = targets.map(function (t) { return t.midi; });
    var need = api.level >= 4 ? 2 : 1, good = 0, fails = 0, passed = false;
    var box = ui.el('<div class="lchord"><div class="lcdwrap" role="button" tabindex="0" aria-label="Hear the chord"></div>' +
      '<div class="lchordinfo"><div><div class="bigchord">' + ui.esc(s.chord) + '</div><div class="muted">' + ui.esc(PA.chordlib.name(s.chord) || '') + '</div></div>' +
      '<div class="stringfb" aria-label="Strings"></div>' +
      '<div class="tally"><span>Clean strums: <b class="lgood">0</b> / ' + need + '</span></div>' +
      '<div class="row lsctl">' + btn('Hear it', '', 'speaker') + '</div></div></div>');
    el.appendChild(box);
    micBar(api, box.querySelector('.lsctl'));
    var diag = box.querySelector('.lcdwrap'), sfb = box.querySelector('.stringfb');
    function paint(st) {
      diag.innerHTML = ui.chordDiagram(v, { title: s.chord, names: true, status: st || [], size: 170 });
      sfb.innerHTML = stringRow(v, st);
    }
    paint();
    var r = voicingRange([v], 5);
    var fb = makeFretboard(el, api, { from: r.from, to: r.to });
    var tapHelp = ui.el('<p class="small muted ltaphelp">Tap each dot on the fretboard, open strings too, to build the shape.</p>');
    el.appendChild(tapHelp);
    function pass(acc, how) {
      if (passed) return;
      passed = true;
      api.done(acc);
      api.setFeedback(how, 'ok');
    }
    var tapper = ChordTapper(api, fb, function () { return { v: v }; }, function (w) {
      if (passed) { api.setFeedback('That is the ' + s.chord + ' shape.', 'ok'); return; }
      pass(Math.max(0.5, 1 - w * 0.1), 'That is the ' + s.chord + ' shape! Now strum it on your guitar.');
    });
    tapper.paint();
    function hear() { hearChord(v); }
    diag.addEventListener('click', hear);
    diag.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hear(); } });
    box.querySelector('.lsctl .btn').addEventListener('click', hear);
    ChordListener(api, function () { return midis; }, function (res) {
      var st = stringStatus(targets, res);
      paint(st);
      if (res.ok) {
        good++; box.querySelector('.lgood').textContent = good;
        if (good >= need) pass(Math.max(0.5, 1 - fails * 0.1), 'Clean ' + s.chord + '! Every string rang.');
        else api.setFeedback('Clean! Once more: lift your hand, then place it and strum again.', 'ok');
      } else {
        fails++;
        api.setFeedback(chordFeedback(targets, res), 'bad');
      }
    });
    selfCheck(api, el, 'I played it', function () { if (passed) return false; });
    api.setFeedback(micOn() ? 'Place your fingers, then strum all the strings.' : 'Turn on the mic and strum, or tap the shape on the fretboard.', 'info');
  };

  /* ---------------------------------------------------------------- changes */
  steps.changes = function (el, s, api) {
    var seq = (s.sequence || []).slice(), rounds = s.rounds || 2, beatsEach = s.beatsEach || 4, bpm = s.bpm || 60;
    var vs = {};
    seq.forEach(function (c) { vs[c] = voicing(c, s.voicings && s.voicings[c]); });
    var total = seq.length * rounds;
    var k = 0, clean = 0, fails = 0, selfUsed = false, finished = false, mode = 'pace';
    var box = ui.el('<div class="lchg">' +
      '<div class="seg lchgmode" role="group" aria-label="Mode"><button data-v="pace" class="on">At your pace</button><button data-v="click">With the click · ' + bpm + '</button></div>' +
      '<div class="lchgrow"><div class="lchgnow"><div class="lcdwrap"></div><div class="bigchord lnow"></div></div>' +
      '<div class="lchgnext"><span class="small muted">Next</span><div class="lcdwrap lsmall"></div><div class="nextchord lnext"></div></div>' +
      '<div class="lchgside"><div class="tally"><span>Changes <b class="lk">0</b> / ' + total + '</span></div><div class="ldots"></div>' +
      '<div class="row lsctl">' + btn('Hear it', '', 'speaker') + '</div><div class="lclick" hidden>' + btn('Start', 'primary', 'playtri') + '<span class="lbeat small muted"></span></div></div></div></div>');
    el.appendChild(box);
    micBar(api, box.querySelector('.lsctl'));
    var fb = makeFretboard(el, api, { from: 0, to: 5 });
    var tapHelp = ui.el('<p class="small muted ltaphelp">No mic: tap each chord\'s dots on the fretboard, or press “Changed”.</p>');
    el.appendChild(tapHelp);
    var selfRow = ui.el('<div class="lself"><span class="small muted">No microphone?</span>' + btn('Changed', 'lselfbtn', 'check') + '</div>');
    el.appendChild(selfRow);
    function cur() { return seq[k % seq.length]; }
    function nxt() { return seq[(k + 1) % seq.length]; }
    var rg = voicingRange(seq.map(function (c) { return vs[c]; }), 5); fb.setRange(rg.from, rg.to);
    function paint() {
      var c = cur(), n = nxt();
      box.querySelector('.lchgnow .lcdwrap').innerHTML = vs[c] ? ui.chordDiagram(vs[c], { size: 150, names: true }) : '';
      box.querySelector('.lnow').textContent = c;
      var showNext = k + 1 < total;
      box.querySelector('.lchgnext').style.visibility = showNext ? 'visible' : 'hidden';
      box.querySelector('.lchgnext .lcdwrap').innerHTML = vs[n] ? ui.chordDiagram(vs[n], { size: 92 }) : '';
      box.querySelector('.lnext').textContent = n;
      box.querySelector('.lk').textContent = Math.min(k, total);
      var dots = ''; for (var i = 0; i < total; i++) dots += '<i class="' + (i < k ? 'ok' : i === k ? 'on' : '') + '"></i>';
      box.querySelector('.ldots').innerHTML = dots;
      tapper.paint();
    }
    var tapper = ChordTapper(api, fb, function () { return finished ? null : { v: vs[cur()] }; }, function (w) {
      if (mode !== 'pace') return;
      if (w) fails += w * 0.5;
      clean++; step(true);
    });
    function step(evidence) {
      k++;
      if (k >= total) { finish(); return; }
      paint();
      api.setFeedback((evidence ? 'Good! ' : '') + 'Now ' + cur() + '.', evidence ? 'ok' : 'info');
    }
    function finish() {
      finished = true; paint(); fb.set([]);
      var acc = clean ? clean / (clean + fails) : 0;
      if (clean && !selfUsed) { api.done(Math.max(0.4, acc)); api.setFeedback('All ' + total + ' changes done! ' + (fails ? Math.round(fails) + ' strum' + (fails >= 2 ? 's' : '') + ' needed another try.' : 'Every one clean.'), 'ok'); }
      else if (clean && selfUsed) { api.done(0.75, { self: true }); api.setFeedback('All ' + total + ' changes done.', 'ok'); }
      else { api.done(0.75, { self: true }); api.setFeedback('All ' + total + ' changes done. Turn on the mic so the app can check them.', 'ok'); }
    }
    function restart() { k = 0; clean = 0; fails = 0; selfUsed = false; finished = false; paint(); }
    // mic: wait mode
    var cl = ChordListener(api, function () { return finished || mode !== 'pace' || !vs[cur()] ? null : vs[cur()].midis; }, function (res) {
      if (res.ok) { clean++; step(true); }
      else { fails++; api.setFeedback(cur() + ': ' + chordFeedback(voicingTargets(vs[cur()]), res), 'bad'); }
    });
    selfRow.querySelector('button').addEventListener('click', function () {
      if (finished) { restart(); return; }
      if (mode === 'click') return;
      selfUsed = true; step(false);
    });
    box.querySelector('.lsctl .btn').addEventListener('click', function () {
      var evs = seq.map(function (c, i) { return { t: i * 2, d: 2, notes: ui.voicingNotes(vs[c]), strum: 'D' }; });
      playDemo(api, evs, 80, { totalBeats: seq.length * 2 });
    });
    // timed rounds with the click
    var metro = null, timed = null;
    function stopTimed() { if (metro) metro.stop(); metro = null; timed = null; setBtn(box.querySelector('.lclick .btn'), 'Start', 'playtri'); box.querySelector('.lbeat').textContent = ''; }
    api.cleanup(stopTimed);
    box.querySelector('.lclick .btn').addEventListener('click', function () {
      if (timed) { stopTimed(); restart(); return; }
      restart();
      PA.audio.ensure();
      var countIn = 4, hits = 0, results = [];
      timed = { got: false };
      var my = timed;
      setBtn(box.querySelector('.lclick .btn'), 'Stop', 'stop');
      metro = new PA.audio.Metronome({ bpm: bpm, beats: 4, volume: 0.4, onBeat: function () {
        if (timed !== my) return;
        my.beat = (my.beat === undefined ? 0 : my.beat + 1);
        var b = my.beat - countIn;
        if (b < 0) { box.querySelector('.lbeat').textContent = 'Get ready: ' + (countIn - my.beat); api.setFeedback('First chord: ' + cur() + '.', 'info'); return; }
        var chordIdx = Math.floor(b / beatsEach);
        if (b % beatsEach === 0) {
          if (chordIdx > 0) { results.push(my.got); if (my.got) hits++; my.got = false; }
          if (chordIdx >= total) {
            stopTimed(); k = total; finished = true; paint(); fb.set([]);
            if (micOn()) { var acc = hits / total; api.done(acc); api.setFeedback(hits + ' of ' + total + ' chords rang clean in time.' + (acc < 0.7 ? ' Try a slower round at your own pace first.' : ''), acc >= 0.7 ? 'ok' : 'bad'); }
            else { api.done(0.75, { self: true }); api.setFeedback('Round complete. Turn on the mic so the app can check your changes.', 'ok'); }
            return;
          }
          k = chordIdx; paint();
          my.base = PA.input.chordState(vs[cur()].midis);
          my.baseKey = my.base ? my.base.strumT : null;
        }
        box.querySelector('.lbeat').textContent = 'Beat ' + (b % beatsEach + 1) + ' of ' + beatsEach;
      } });
      metro.start();
      api.interval(function () {
        if (timed !== my || my.beat === undefined || my.beat < countIn || my.got || finished) return;
        var r = PA.input.chordState(vs[cur()].midis);
        if (r && r.ready && !r.muted && r.ok && r.strumT !== my.baseKey) { my.got = true; fb.set(PA.Fretboard.voicingMarks(vs[cur()], 'good', true)); }
      }, 70);
    });
    Array.prototype.forEach.call(box.querySelectorAll('.lchgmode button'), function (b) {
      b.addEventListener('click', function () {
        mode = b.getAttribute('data-v');
        Array.prototype.forEach.call(box.querySelectorAll('.lchgmode button'), function (x) { x.classList.toggle('on', x === b); });
        box.querySelector('.lclick').hidden = mode !== 'click';
        selfRow.style.display = mode === 'click' ? 'none' : '';
        tapHelp.style.display = mode === 'click' ? 'none' : '';
        stopTimed(); restart();
        api.setFeedback(mode === 'click' ? 'Press Start. After four clicks, change chord every ' + beatsEach + ' beats.' : 'Strum ' + cur() + '. The next chord comes when it rings clean.', 'info');
      });
    });
    paint();
    api.setFeedback('Strum ' + cur() + '. The next chord comes when it rings clean.', 'info');
  };

  /* ---------------------------------------------------------------- timing engine (strum + rhythm) */
  var IN_LAT = 0.06;   // mic: fixed input latency (s) between the attack and the frame that reports it
  /* o: { bpm, ts, countIn, totalBeats, expected:[beat], clickVol, guide(t0, spb), onTick(beat), onJudge(j), onEnd(res), onCount(n) } */
  function TimingRun(api, o) {
    var running = false, t0 = 0, spb = 60 / o.bpm, metro = null, raf = 0, inputs = [], clickLv = [], outLat = 0, offFrame = null, lastCount = null;
    var exp = o.expected.slice().sort(function (a, b) { return a - b; });
    var minGap = 4;
    for (var i = 1; i < exp.length; i++) minGap = Math.min(minGap, exp[i] - exp[i - 1]);
    var win = Math.min(0.22, Math.max(0.1, minGap * spb * 0.5));   // seconds either side that still count
    function now() { return PA.audio.now(); }
    function beatAt(t) { return (t - t0 - outLat) / spb; }
    function clickThr() {
      if (clickLv.length < 2) return 0;
      var a = clickLv.slice().sort(function (x, y) { return x - y; });
      return a[Math.floor(a.length / 2)] * 1.6;
    }
    function nearest(b) {
      var bi = -1, be = 1e9;
      exp.forEach(function (e, k) { var d = Math.abs(e - b); if (d < be) { be = d; bi = k; } });
      return bi;
    }
    function judge(b) {
      var k = nearest(b); if (k < 0) return null;
      var err = (b - exp[k]) * spb;
      return { idx: k, err: err, state: Math.abs(err) <= 0.09 ? 'good' : Math.abs(err) <= win ? 'close' : 'off' };
    }
    function add(t, kind, rms) {
      if (!running) return;
      var b = beatAt(t);
      if (b < -0.45) { if (kind === 'mic') clickLv.push(rms || 0); return; }
      if (b > o.totalBeats + 0.5) return;
      if (kind === 'mic' && clickThr() && (rms || 0) < clickThr()) return;   // probably the metronome through the speaker
      inputs.push({ t: t, b: b, kind: kind });
      var j = judge(b);
      if (j && o.onJudge) o.onJudge(j, kind);
    }
    function loop() {
      if (!running) return;
      var b = beatAt(now());
      if (b < 0 && o.onCount) { var n = Math.ceil(-b); if (n !== lastCount) { lastCount = n; o.onCount(n); } }
      else if (lastCount !== null && b >= 0) { lastCount = null; if (o.onCount) o.onCount(0); }
      if (o.onTick) o.onTick(b);
      if (b > o.totalBeats + 0.6) { finish(); return; }
      raf = requestAnimationFrame(loop);
    }
    function score() {
      var used = {}, per = [], good = 0, close = 0, errs = [];
      exp.forEach(function (e, k) {
        var bi = -1, be = 1e9;
        inputs.forEach(function (inp, q) { if (used[q]) return; var d = Math.abs(inp.b - e) * spb; if (d < be) { be = d; bi = q; } });
        if (bi >= 0 && be <= win) {
          used[bi] = 1; var err = (inputs[bi].b - e) * spb; errs.push(err);
          if (Math.abs(err) <= 0.09) { good++; per.push('good'); } else { close++; per.push('close'); }
        } else per.push('miss');
      });
      var extra = inputs.length - good - close;
      var n = exp.length || 1;
      var sc = Math.max(0, Math.min(1, (good + 0.5 * close) / n - Math.max(0, extra - 1) * 0.03));
      var mean = errs.length ? errs.reduce(function (a, b) { return a + b; }, 0) / errs.length : 0;
      return { n: exp.length, good: good, close: close, miss: exp.length - good - close, extra: extra, score: sc, per: per, mean: mean, inputs: inputs.length,
        mic: inputs.some(function (x) { return x.kind === 'mic'; }) };
    }
    function finish() {
      if (!running) return;
      stop();
      if (o.onEnd) o.onEnd(score());
    }
    function stop() {
      running = false; cancelAnimationFrame(raf);
      if (metro) metro.stop(); metro = null;
      if (offFrame) { offFrame(); offFrame = null; }
      if (o.onStop) o.onStop();
    }
    function start() {
      var ctx = PA.audio.ensure(); if (!ctx) return false;
      stop();
      outLat = Math.max(0, Math.min(0.2, ctx.outputLatency || ctx.baseLatency || 0));
      inputs = []; clickLv = []; lastCount = null;
      running = true;
      var st = now() + 0.2;
      t0 = st + o.countIn * spb;
      metro = new PA.audio.Metronome({ bpm: o.bpm, beats: o.ts[0] || 4, volume: micOn() ? 0.3 : 0.45 });
      metro.start(st);
      if (o.guide) o.guide(t0, spb);
      offFrame = PA.input.onFrame(function (fr) {
        if (!fr || !fr.onset) return;
        var lag = fr.onsetT !== undefined && fr.onsetT !== null ? Math.max(0, fr.t - fr.onsetT) : 0;
        add(now() - lag - IN_LAT, 'mic', fr.rms);
      });
      loop();
      return true;
    }
    api.cleanup(stop);
    return {
      start: start, stop: stop, running: function () { return running; },
      tap: function (kind) { add(now(), kind || 'tap', 1); },
      beatNow: function () { return beatAt(now()); },
      t0: function () { return t0; }, spb: spb
    };
  }
  steps.TimingRun = TimingRun;

  function countLabels(slots, ts) {
    var beats = ts[0], sub = Math.max(1, Math.round(slots / beats)), out = [];
    var subs = sub === 2 ? ['', '&'] : sub === 3 ? ['', '&', 'a'] : sub === 4 ? ['', 'e', '&', 'a'] : [''];
    for (var i = 0; i < slots; i++) { var b = Math.floor(i / sub) + 1, k = i % sub; out.push(k === 0 ? String(b) : subs[k] || '·'); }
    return out;
  }

  /* Space taps along (or starts). Focus moves to the big tap button when a run starts, so a Space press never
     re-activates the Start / Stop button under the keyboard focus. */
  function focusTap(box) { var tb = box.querySelector('.tapbtn'); try { tb.focus({ preventScroll: true }); } catch (e) { } }
  function spaceKey(api, tapB, run, startB) {
    function ok(e) { return e.code === 'Space' && (e.target === tapB || !/input|textarea|select|button|^a$/i.test(e.target.tagName)); }
    function onKey(e) {
      if (!ok(e)) return;
      e.preventDefault(); if (e.repeat) return;
      if (!run.running()) startB.click(); else run.tap('tap');
    }
    function onUp(e) { if (ok(e)) e.preventDefault(); }
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    api.cleanup(function () { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onUp); });
  }

  /* ---------------------------------------------------------------- strum */
  steps.strum = function (el, s, api) {
    var ts = s.timeSig || [4, 4], bpm = s.bpm || 70, bars = s.bars || 4;
    var pat = String(s.pattern || 'D-------').replace(/\s+/g, '');
    var slots = pat.length, barBeats = ts[0] * 4 / ts[1], slotB = barBeats / slots;
    var countIn = s.countIn === undefined ? ts[0] : s.countIn;
    var lane = s.chords ? G().parseChordLane(s.chords) : [{ t: 0, d: barBeats, symbol: s.chord, voicing: null }];
    var laneLen = G().laneBeats(lane) || barBeats;
    function chordAt(b) { var x = ((b % laneLen) + laneLen) % laneLen; for (var i = 0; i < lane.length; i++) if (x >= lane[i].t - 1e-6 && x < lane[i].t + lane[i].d - 1e-6) return lane[i]; return lane[0]; }
    var vcache = {};
    function vOf(c) { var key = c.symbol + '@' + c.voicing; if (!(key in vcache)) vcache[key] = c.symbol ? voicing(c.symbol, c.voicing) : null; return vcache[key]; }
    var expected = [], expSlot = [];
    for (var bar = 0; bar < bars; bar++) for (var i = 0; i < slots; i++) {
      var ch = pat.charAt(i).toUpperCase();
      if (ch === 'D' || ch === 'U' || ch === 'X') { expected.push(bar * barBeats + i * slotB); expSlot.push({ bar: bar, slot: i, ch: ch }); }
    }
    var labels = countLabels(slots, ts);
    var arrows = { D: '↓', U: '↑', X: '×', '-': '' };
    var patHTML = pat.split('').map(function (c, k) { var C = c.toUpperCase(); return '<span class="' + (C === '-' ? 'rest' : C === 'X' ? 'chuck' : '') + '" data-k="' + k + '">' + (arrows[C] !== undefined ? arrows[C] : C) + '<small>' + labels[k] + '</small></span>'; }).join('');
    var chips = lane.map(function (c) { return '<span class="chip" data-t="' + c.t + '">' + ui.esc(c.symbol || 'N.C.') + '</span>'; }).join('');
    var box = ui.el('<div class="lstrum">' +
      '<div class="lstrumtop"><div class="lstrumchord"><div class="lcdwrap"></div><div><div class="bigchord lsc"></div><div class="small muted lsnext"></div></div></div>' +
      '<div class="lstrumright"><div class="strumpat lspat' + (slots > 8 ? ' s16' : '') + '" aria-label="Strum pattern ' + ui.esc(pat) + '">' + patHTML + '</div>' +
      (lane.length > 1 ? '<div class="chips lslane">' + chips + '</div>' : '') +
      '<div class="lsres" aria-label="Your strums"></div></div></div>' +
      '<div class="row lsctl">' + btn('Start', 'primary', 'playtri') + btn('Hear it', '', 'speaker') + tempoPill(bpm, ts) +
      '<label class="lguide"><input type="checkbox"> Guide guitar</label></div>' +
      '<button class="btn dark tapbtn" aria-label="Tap on every strum"><span class="ltaplbl">Tap on every strum</span></button>' +
      '<p class="small muted">The app checks your timing (±90 ms is on time). It can’t hear down from up, so follow the arrows: ↓ down, ↑ up, × muted chuck. Strum with the mic on, or tap the big button (or <kbd>Space</kbd>).</p></div>');
    el.appendChild(box);
    micBar(api, box.querySelector('.lsctl'));
    var res = box.querySelector('.lsres');
    res.innerHTML = expected.map(function (e, k) { return '<i data-k="' + k + '"' + (expSlot[k].slot === 0 && k ? ' class="bar"' : '') + '></i>'; }).join('');
    var curKey = null;
    function laneIndex(b) { var x = ((b % laneLen) + laneLen) % laneLen; for (var i = 0; i < lane.length; i++) if (x >= lane[i].t - 1e-6 && x < lane[i].t + lane[i].d - 1e-6) return i; return 0; }
    function showChord(b) {
      var li = laneIndex(Math.max(0, b)), c = lane[li], key = li;
      if (key === curKey) return;
      curKey = key;
      var v = vOf(c);
      box.querySelector('.lstrumchord .lcdwrap').innerHTML = v ? ui.chordDiagram(v, { size: 104 }) : '';
      box.querySelector('.lsc').textContent = c.symbol || 'N.C.';
      var n = lane[(li + 1) % lane.length];
      box.querySelector('.lsnext').textContent = lane.length > 1 && n.symbol !== c.symbol ? 'then ' + (n.symbol || 'N.C.') : '';
      Array.prototype.forEach.call(box.querySelectorAll('.lslane .chip'), function (x, k) { x.classList.toggle('on', k === li); });
    }
    showChord(0);
    var guideOn = false, guideCtl = null;
    function guide(t0, spb) {
      if (!guideOn) return;
      var evs = [];
      expected.forEach(function (e, k) {
        var c = chordAt(e), v = vOf(c); if (!v) return;
        evs.push({ t: e + 0, d: slotB * 1.8, notes: ui.voicingNotes(v), strum: expSlot[k].ch === 'U' ? 'U' : 'D', mute: expSlot[k].ch === 'X' });
      });
      // playEvents starts at now+delay; line it up with t0
      PA.input.setDemoPlaying(true);
      guideCtl = PA.audio.playEvents(evs, bpm, { delay: Math.max(0.01, t0 - PA.audio.now()), totalBeats: bars * barBeats });
    }
    var pspans = box.querySelectorAll('.lspat span');
    var lastSlot = -1;
    /* the count-in shows on the big tap button, where the learner is looking */
    function tapLabel(n) {
      var tb = box.querySelector('.tapbtn');
      tb.classList.toggle('counting', n > 0);
      tb.querySelector('.ltaplbl').innerHTML = n > 0 ? 'Get ready <b class="lcnum">' + n + '</b>' : 'Tap on every strum';
    }
    var run = TimingRun(api, {
      bpm: bpm, ts: ts, countIn: countIn, totalBeats: bars * barBeats, expected: expected, guide: guide,
      onCount: function (n) { tapLabel(n); },
      onTick: function (b) {
        showChord(b);
        var slot = b < 0 ? -1 : Math.floor((b % barBeats) / slotB + 1e-6);
        if (b > bars * barBeats) slot = -1;
        if (slot !== lastSlot) { if (lastSlot >= 0) pspans[lastSlot].classList.remove('on'); if (slot >= 0 && pspans[slot]) pspans[slot].classList.add('on'); lastSlot = slot; }
      },
      onJudge: function (j) {
        var cell = res.querySelector('i[data-k="' + j.idx + '"]');
        if (cell && j.state !== 'off') cell.className = (cell.className.indexOf('bar') >= 0 ? 'bar ' : '') + (j.state === 'good' ? 'good' : 'close');
        api.setFeedback(j.state === 'good' ? 'On time' : j.state === 'close' ? (j.err < 0 ? 'A little early' : 'A little late') : 'Off the beat', j.state === 'good' ? 'ok' : j.state === 'close' ? 'info' : 'bad');
      },
      onStop: function () {
        if (guideCtl) { guideCtl.stop(); guideCtl = null; demoEnd(); }
        if (lastSlot >= 0 && pspans[lastSlot]) pspans[lastSlot].classList.remove('on');
        lastSlot = -1; tapLabel(0);
        setBtn(box.querySelector('.lsctl .btn'), 'Start again', 'restart');
      },
      onEnd: function (r) {
        r.per.forEach(function (st, k) { var cell = res.querySelector('i[data-k="' + k + '"]'); if (cell) cell.className = (expSlot[k].slot === 0 && k ? 'bar ' : '') + st; });
        if (!r.inputs) { api.setFeedback('I didn’t hear or see any strums. Turn on the mic, tap the button, or mark it yourself below.', 'bad'); return; }
        var pct = Math.round(r.score * 100);
        var tip = Math.abs(r.mean) > 0.04 && r.good + r.close > 2 ? (r.mean > 0 ? ' You tend to be a little late: listen for the click.' : ' You tend to rush: wait for the click.') : '';
        api.done(r.score);
        api.setFeedback(r.good + ' on time, ' + r.close + ' close, ' + r.miss + ' missed (' + pct + '%).' + (r.score < 0.7 ? ' Try again a little calmer.' : r.score >= 0.9 ? ' Great groove!' : '') + tip, r.score >= 0.7 ? 'ok' : 'bad');
      }
    });
    var startB = box.querySelector('.lsctl .btn');
    el.__test = { run: run, expected: expected };
    startB.addEventListener('click', function () {
      if (run.running()) { run.stop(); return; }
      Array.prototype.forEach.call(res.children, function (c) { c.className = (c.className.indexOf('bar') >= 0 ? 'bar' : ''); });
      api.setFeedback(guideOn ? 'With the guide guitar on, tap the button to be scored.' : 'Count in, then strum.', 'info');
      if (run.start()) { setBtn(startB, 'Stop', 'stop'); focusTap(box); }
    });
    box.querySelectorAll('.lsctl .btn')[1].addEventListener('click', function () {
      if (run.running()) return;
      var evs = [], hearBars = Math.min(2, bars);
      expected.forEach(function (e, k) {
        if (e >= hearBars * barBeats) return;
        var v = vOf(chordAt(e)); if (!v) return;
        evs.push({ t: e, d: slotB * 1.8, notes: ui.voicingNotes(v), strum: expSlot[k].ch === 'U' ? 'U' : 'D', mute: expSlot[k].ch === 'X' });
      });
      var lastS = -1;
      playDemo(api, evs, bpm, { totalBeats: hearBars * barBeats, onBeat: function (b) {
        var slot = b < 0 || b >= hearBars * barBeats ? -1 : Math.floor((b % barBeats) / slotB + 1e-6);
        if (slot !== lastS) { if (lastS >= 0) pspans[lastS].classList.remove('on'); if (slot >= 0 && pspans[slot]) pspans[slot].classList.add('on'); lastS = slot; }
        showChord(Math.max(0, b));
      }, onEnd: function () { if (lastS >= 0 && pspans[lastS]) pspans[lastS].classList.remove('on'); showChord(0); } });
    });
    box.querySelector('.lguide input').addEventListener('change', function (e) { guideOn = e.target.checked; });
    box.querySelector('.tapbtn').addEventListener('pointerdown', function (e) { e.preventDefault(); if (!run.running()) { startB.click(); return; } run.tap('tap'); });
    spaceKey(api, box.querySelector('.tapbtn'), run, startB);
    selfCheck(api, el, 'I played along');
    api.setFeedback('Press Start: ' + countIn + ' clicks count you in, then strum along.', 'info');
  };

  /* ---------------------------------------------------------------- rhythm */
  steps.rhythm = function (el, s, api) {
    var ts = s.timeSig || [4, 4], bpm = s.bpm || 70;
    var countIn = s.countIn === undefined ? ts[0] : s.countIn;
    var pat = String(s.pattern || '1 1 1 1').trim().split(/\s+/).map(parseFloat).filter(function (x) { return !isNaN(x) && x !== 0; });
    var blocks = [], onsets = [], t = 0;
    pat.forEach(function (d) { var a = Math.abs(d); blocks.push({ t: t, d: a, rest: d < 0 }); if (d > 0) onsets.push(t); t += a; });
    var total = t, barBeats = ts[0] * 4 / ts[1];
    var box = ui.el('<div class="grid"><div class="rstrip lrstrip"></div>' +
      '<div class="row lsctl">' + btn('Start', 'primary', 'playtri') + btn('Hear it', '', 'speaker') + tempoPill(bpm, ts) + '</div>' +
      '<button class="btn dark tapbtn" aria-label="Tap the rhythm"><span class="ltaplbl">Tap</span></button><p class="small muted">Tap the big button or <kbd>Space</kbd>, or play a muted strum on your guitar with the mic on.</p></div>');
    el.appendChild(box);
    micBar(api, box.querySelector('.lsctl'));
    var strip = box.querySelector('.rstrip');
    function pos(b) { return (b / total * 96 + 2) + '%'; }
    var h = '';
    for (var bt = 0; bt <= total + 1e-6; bt++) h += '<i class="beat' + (bt % barBeats === 0 ? ' barl' : '') + '" style="left:' + pos(bt) + '"></i>';
    blocks.forEach(function (b, i) { h += '<div class="rn' + (b.rest ? ' rest' : '') + '" data-i="' + i + '" style="left:' + pos(b.t) + ';width:calc(' + (b.d / total * 96) + '% - 4px)"></div>'; });
    h += '<i class="ph" style="left:2%"></i>';
    strip.innerHTML = h;
    var ph = strip.querySelector('.ph');
    function blockOf(k) { var o = onsets[k]; for (var i = 0; i < blocks.length; i++) if (!blocks[i].rest && Math.abs(blocks[i].t - o) < 1e-6) return strip.querySelector('.rn[data-i="' + i + '"]'); return null; }
    var startB = box.querySelector('.lsctl .btn');
    var run = TimingRun(api, {
      bpm: bpm, ts: ts, countIn: countIn, totalBeats: total, expected: onsets,
      onCount: function (n) { var tb = box.querySelector('.tapbtn'); tb.classList.toggle('counting', n > 0); tb.querySelector('.ltaplbl').innerHTML = n > 0 ? 'Get ready <b class="lcnum">' + n + '</b>' : 'Tap'; },
      onTick: function (b) { ph.style.left = pos(Math.max(0, Math.min(total, b))); },
      onJudge: function (j) {
        var mk = document.createElement('i'); mk.className = 'tap'; mk.style.left = pos(Math.max(0, Math.min(total, onsets[j.idx] + j.err / (60 / bpm)))); strip.appendChild(mk);
        api.setFeedback(j.state === 'good' ? 'On time' : j.state === 'close' ? (j.err < 0 ? 'A little early' : 'A little late') : 'Off the beat', j.state === 'good' ? 'ok' : j.state === 'close' ? 'info' : 'bad');
      },
      onStop: function () { setBtn(startB, 'Try again', 'restart'); var tb = box.querySelector('.tapbtn'); tb.classList.remove('counting'); tb.querySelector('.ltaplbl').textContent = 'Tap'; },
      onEnd: function (r) {
        r.per.forEach(function (st, k) { var b = blockOf(k); if (b) b.classList.add(st === 'miss' ? 'miss' : 'hit'); });
        if (!r.inputs) { api.setFeedback('No taps heard. Press Start, wait for the count-in, then tap.', 'bad'); return; }
        api.done(r.score);
        api.setFeedback((r.good + r.close) + ' of ' + r.n + ' notes on time' + (r.extra > 0 ? ', ' + r.extra + ' extra' : '') + '. ' + (r.score >= 0.85 ? 'Great timing!' : 'Press Try again to improve it.'), r.score >= 0.7 ? 'ok' : 'bad');
      }
    });
    el.__test = { run: run, expected: onsets };
    startB.addEventListener('click', function () {
      if (run.running()) { run.stop(); return; }
      strip.querySelectorAll('.tap').forEach(function (x) { x.remove(); });
      strip.querySelectorAll('.rn').forEach(function (x) { x.classList.remove('hit', 'miss'); });
      api.setFeedback('Count in: ' + countIn + ' clicks, then tap.', 'info');
      if (run.start()) { setBtn(startB, 'Stop', 'stop'); focusTap(box); }
    });
    box.querySelectorAll('.lsctl .btn')[1].addEventListener('click', function () {
      if (run.running()) return;
      var evs = onsets.map(function (o) { return { t: o, d: 0.4, notes: [{ midi: 57, s: 5 }] }; });
      playDemo(api, evs, bpm, { totalBeats: total, onBeat: function (b) { ph.style.left = pos(Math.max(0, Math.min(total, b))); }, onEnd: function () { ph.style.left = pos(0); } });
    });
    box.querySelector('.tapbtn').addEventListener('pointerdown', function (e) { e.preventDefault(); if (!run.running()) { startB.click(); return; } run.tap('tap'); });
    spaceKey(api, box.querySelector('.tapbtn'), run, startB);
    api.setFeedback('Press Start: ' + countIn + ' clicks count you in, then tap the rhythm.', 'info');
  };

  /* ---------------------------------------------------------------- find */
  steps.find = function (el, s, api) {
    var tun = stdTuning();
    var list, byNote = !!s.note, pc = byNote ? T().pcOf(s.note) : null, fr = s.frets || [0, 12];
    if (byNote) list = G().positionsOf(pc, { strings: s.strings || [6, 5, 4, 3, 2, 1], from: fr[0], to: fr[1] });
    else list = (s.targets || []).map(function (p) { return { s: p.s, f: p.f, midi: tun[6 - p.s] + p.f }; });
    var count = Math.max(1, Math.min(s.count || list.length, list.length));
    var found = {}, nFound = 0, wrong = 0, done = false, k = 0, misses = 0;
    var range = byNote ? { from: Math.max(0, fr[0] === 1 ? 0 : fr[0]), to: Math.max(fr[1], 5) } : rangeFor(list, 5);
    var head = ui.el('<div class="row lfindhead"><div class="lprompt"></div><span class="grow"></span><span class="tally"><span>Found <b class="fnd">0</b> of ' + count + '</span></span></div>');
    el.appendChild(head);
    var ctl = ui.el('<div class="row lsctl">' + btn('Show me', '', 'hint') + '</div>');
    var fb = makeFretboard(el, api, { from: range.from, to: range.to, labels: 'none' });
    el.appendChild(ctl);
    micBar(api, ctl, 'or tap the fretboard');
    var hintOn = false;
    function key(p) { return p.s + ':' + p.f; }
    function paint() {
      var marks = [];
      list.forEach(function (p) { if (found[key(p)]) marks.push({ s: p.s, f: p.f, cls: 'good', label: nn(p.midi) }); });
      if (!done) {
        if (byNote) { if (hintOn) list.forEach(function (p) { if (!found[key(p)]) marks.push({ s: p.s, f: p.f, cls: 'ghost', label: nn(p.midi) }); }); }
        else if (list[k] && (hintOn || misses >= 2)) marks.push({ s: list[k].s, f: list[k].f, cls: 'ghost', label: nn(list[k].midi) });
      }
      fb.set(marks);
      fb.el.setAttribute('data-expect', done ? '' : (byNote ? list.filter(function (p) { return !found[key(p)]; }) : [list[k]]).map(function (p) { return p.midi; }).join(','));
      head.querySelector('.fnd').textContent = nFound;
      var pr = head.querySelector('.lprompt');
      if (done) pr.innerHTML = '<span class="lbig">' + ui.icon('check', 28) + '</span> All found';
      else if (byNote) pr.innerHTML = 'Find <span class="lbig">' + ui.esc(s.note) + '</span> <span class="muted small">on ' + ((s.strings || []).length >= 6 ? 'any string' : (s.strings || []).map(function (x) { return 'string ' + x; }).join(' and ')) + ', frets ' + fr[0] + '–' + fr[1] + '</span>';
      else { var p = list[k]; pr.innerHTML = 'Play <span class="lbig">' + ui.esc(nn(p.midi)) + '</span> <span class="muted small">' + ui.esc(p.f === 0 ? 'the open ' + stringLabel(p.s) : 'on ' + stringLabel(p.s) + ', fret ' + p.f) + '</span>'; }
    }
    function finish() { done = true; paint(); api.done(nFound / (nFound + wrong)); api.setFeedback(wrong ? 'All found, with ' + wrong + ' wrong tr' + (wrong > 1 ? 'ies' : 'y') + '.' : 'All found. Perfect!', 'ok'); }
    api.onInput(function (e) {
      if (e.type !== 'on' || done) return;
      var hitP = null;
      if (byNote) {
        if (e.pos && e.source === 'screen') { list.forEach(function (p) { if (!hitP && p.s === e.pos.s && p.f === e.pos.f) hitP = p; }); }
        else {
          // mic: the pitch tells us the note, not the string: take the first unfound spot with that pitch (or octave, per settings)
          list.forEach(function (p) { if (!hitP && !found[key(p)] && p.midi === e.midi) hitP = p; });
          if (!hitP) list.forEach(function (p) { if (!hitP && !found[key(p)] && PA.input.matches(p.midi, e.midi, e.source)) hitP = p; });
          if (!hitP && pcOf(e.midi) === pc) { api.setFeedback('Yes, that is ' + s.note + ' – you found that one already. Find another.', 'info'); return; }
        }
        if (hitP && found[key(hitP)]) { api.setFeedback('You found that one already. Find another ' + s.note + '.', 'info'); return; }
      } else {
        var p = list[k];
        if (e.pos && e.source === 'screen') { if (e.pos.s === p.s && e.pos.f === p.f) hitP = p; else if (e.midi === p.midi) hitP = p; }
        else if (PA.input.matches(p.midi, e.midi, e.source)) hitP = p;
      }
      if (hitP) {
        found[key(hitP)] = 1; nFound++; misses = 0; hintOn = false;
        if (!byNote) k++;
        api.setFeedback(nFound >= count ? '' : 'Yes! ' + (byNote ? 'Find another.' : 'Next one.'), 'ok');
        if (nFound >= count) finish(); else paint();
      } else {
        if (e.source === 'mic' && byNote && e.pos === null && list.some(function (q) { return found[key(q)] && q.midi === e.midi; })) return;
        wrong++; misses++;
        if (e.pos) fb.flash(e.pos.s, e.pos.f, 'bad', 400);
        var tgt = byNote ? s.note : nn(list[k].midi);
        api.setFeedback('That is ' + nn(e.midi) + (e.pos ? ' (' + where(e.pos) + ')' : '') + '. ' + (byNote ? 'Find ' + tgt + '.' : misses >= 2 ? 'Look at the dashed circle.' : 'Try again.'), 'bad');
        paint();
      }
    });
    ctl.querySelector('.btn').addEventListener('click', function () { hintOn = !hintOn; paint(); });
    paint();
  };

  /* ---------------------------------------------------------------- fretNote */
  var NAMES12 = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT = { 'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb' };
  function pcLabel(pc) { var n = NAMES12[pc]; return FLAT[n] ? n + '/' + FLAT[n] : n; }
  steps.fretNote = function (el, s, api) {
    var tun = stdTuning(), fr = s.frets || [0, 12], strings = s.strings || [6, 5, 4, 3, 2, 1];
    var mode = s.mode === 'play' ? 'play' : 'name';
    var pool = [];
    strings.forEach(function (st) { for (var f = fr[0]; f <= fr[1]; f++) pool.push({ s: st, f: f, midi: tun[6 - st] + f }); });
    var count = s.count || 8, n = 0, firstTry = 0, tries = 0, q = null, last = null, done = false, locked = false;
    var head = ui.el('<div class="row lfindhead"><div class="lprompt"></div><span class="grow"></span><span class="tally"><span>Note <b class="nrn">1</b> of ' + count + '</span><span class="muted">First try: <b class="nrc">0</b></span></span></div>');
    el.appendChild(head);
    var fb = makeFretboard(el, api, { from: fr[0] <= 1 ? 0 : fr[0] - 1, to: Math.max(fr[1], fr[0] <= 1 ? 5 : fr[0] + 4), labels: 'none', input: mode === 'play' });
    var letters = null, ctl = null;
    if (mode === 'name') {
      letters = ui.el('<div class="letters l12 lletters"></div>');
      NAMES12.forEach(function (nm, pc) {
        var b = ui.el('<button aria-label="' + ui.esc(pcLabel(pc)) + '">' + (FLAT[nm] ? nm + '<small>' + FLAT[nm] + '</small>' : nm) + '</button>');
        b.addEventListener('click', function () { answer(pc, null); });
        letters.appendChild(b);
      });
      el.appendChild(letters);
      ctl = ui.el('<div class="row lsctl"></div>');
      el.appendChild(ctl);
      micBar(api, ctl, 'or play the lit spot on your guitar');
    } else {
      ctl = ui.el('<div class="row lsctl"></div>');
      el.appendChild(ctl);
      micBar(api, ctl, 'or tap the fretboard');
    }
    function next() {
      if (n >= count) {
        done = true; fb.set([]);
        head.querySelector('.lprompt').innerHTML = '<span class="lbig">' + ui.icon('check', 28) + '</span> Done';
        api.done(firstTry / count);
        api.setFeedback(firstTry + ' of ' + count + ' right first time.' + (firstTry / count >= 0.9 ? ' Excellent!' : ''), firstTry / count >= 0.7 ? 'ok' : 'bad');
        return;
      }
      var cand = pool.filter(function (p) { return !last || (mode === 'name' ? !(p.s === last.s && p.f === last.f) : pcOf(p.midi) !== pcOf(last.midi)); });
      q = pick(cand.length ? cand : pool); last = q; tries = 0; locked = false;
      fb.el.setAttribute('data-expect', String(q.midi));
      head.querySelector('.nrn').textContent = n + 1;
      if (mode === 'name') {
        fb.set([{ s: q.s, f: q.f, cls: 'cur', label: '?' }]);
        head.querySelector('.lprompt').innerHTML = 'What note is this? <span class="muted small">' + ui.esc(where(q)) + '</span>';
        if (letters) Array.prototype.forEach.call(letters.children, function (b) { b.classList.remove('ok', 'bad'); });
      } else {
        fb.set([]);
        head.querySelector('.lprompt').innerHTML = 'Play <span class="lbig">' + ui.esc(pcLabel(pcOf(q.midi))) + '</span> <span class="muted small">' + ui.esc(strings.length >= 6 ? 'on any string' : 'on string ' + strings.join(', ')) + ', frets ' + fr[0] + '–' + fr[1] + '</span>';
      }
    }
    function inRange(p) { return strings.indexOf(p.s) >= 0 && p.f >= fr[0] && p.f <= fr[1]; }
    function answer(pc, e) {
      if (done || !q || locked) return;
      var ok = pcOf(q.midi) === pc;
      if (e && e.pos && e.source === 'screen' && !inRange(e.pos)) ok = false;
      tries++;
      if (ok) {
        if (tries === 1) firstTry++;
        n++; locked = true;
        head.querySelector('.nrc').textContent = firstTry;
        api.setFeedback('Yes, ' + pcLabel(pc) + '.', 'ok');
        if (mode === 'name') { if (letters) letters.children[pc].classList.add('ok'); fb.set([{ s: q.s, f: q.f, cls: 'good', label: nn(q.midi) }]); }
        else {
          var all = G().positionsOf(pcOf(q.midi), { strings: strings, from: fr[0], to: fr[1] });
          fb.set(all.map(function (p) { return { s: p.s, f: p.f, cls: e && e.pos && e.pos.s === p.s && e.pos.f === p.f ? 'good' : 'hint', label: nn(p.midi) }; }));
        }
        api.timeout(next, mode === 'name' ? 700 : 1100);
      } else {
        if (mode === 'name') { if (letters) letters.children[pc].classList.add('bad'); }
        else if (e && e.pos) fb.flash(e.pos.s, e.pos.f, 'bad', 400);
        var hint = mode === 'name' ? (tries >= 2 ? 'It is ' + pcLabel(pcOf(q.midi)) + '. Count up from the open ' + sName(q.s) + ' string.' : 'Not quite. Count up from the open string: ' + sName(q.s) + '.')
          : (e && e.pos && !inRange(e.pos) ? 'Stay within the strings and frets shown.' : 'That was ' + nn(e ? e.midi : 0) + '. ' + (tries >= 2 ? 'Look for the dashed circles.' : 'Try again.'));
        api.setFeedback(hint, 'bad');
        if (mode === 'play' && tries >= 2) {
          var all2 = G().positionsOf(pcOf(q.midi), { strings: strings, from: fr[0], to: fr[1] });
          fb.set(all2.map(function (p) { return { s: p.s, f: p.f, cls: 'ghost', label: nn(p.midi) }; }));
        }
        if (mode === 'name' && tries >= 2) { if (letters) letters.children[pcOf(q.midi)].classList.add('ok'); n++; locked = true; api.timeout(next, 1600); }
      }
    }
    var lastAns = 0;
    api.onInput(function (e) {
      if (e.type !== 'on' || done) return;
      if (mode === 'play') { answer(pcOf(e.midi), e); return; }
      // name mode: playing the lit spot on the guitar (mic / MIDI) answers too
      if (e.source === 'screen' || Date.now() - lastAns < 700) return;
      if (q && pcOf(e.midi) === pcOf(q.midi)) { lastAns = Date.now(); answer(pcOf(e.midi), null); }
    });
    next();
  };

  /* ---------------------------------------------------------------- scale */
  function scaleNotesFor(s) {
    var tun = stdTuning(), up = [];
    if (s.tab) {
      up = G().parseTab(s.tab, tun).notes.filter(function (n) { return !n.dead; }).map(function (n) { return { s: n.s, f: n.f, midi: n.midi, finger: n.finger }; });
    } else {
      var fr = s.frets || [0, 4];
      var run = G().scaleRun(s.scale, fr[0], fr[1]);
      var roots = run.filter(function (p) { return p.root; });
      if (roots.length >= 2) { var a = run.indexOf(roots[0]), b = run.indexOf(roots[roots.length - 1]); up = run.slice(a, b + 1); }
      else if (roots.length === 1) up = run.slice(run.indexOf(roots[0]));
      else up = run;
      up = up.map(function (p) { return { s: p.s, f: p.f, midi: p.midi, root: p.root }; });
    }
    var all = up.slice();
    if (s.direction === 'updown') all = all.concat(up.slice(0, -1).reverse());
    return { up: up, all: all };
  }
  steps.scale = function (el, s, api) {
    var sc = T().parseScale(s.scale);
    var bpm = s.bpm || 80;
    var notes = scaleNotesFor(s);
    if (!notes.all.length) { el.appendChild(ui.el('<p class="muted">This scale could not be shown.</p>')); api.done(null); return; }
    var rootPc = sc ? sc.rootPc : pcOf(notes.up[0].midi);
    var names = sc ? T().scaleNoteNames(sc) : [];
    var info = ui.el('<p class="lscaleinfo"><b>' + ui.esc(s.scale) + '</b>' + (names.length ? ': ' + names.map(function (x, i) { return i === 0 ? '<b class="lroot">' + ui.esc(x) + '</b>' : ui.esc(x); }).join(' ') : '') + '</p>');
    el.appendChild(info);
    var top = ui.el('<div class="row lsctl">' + btn('Listen', '', 'speaker') + btn('Start over', '', 'restart') + tempoPill(bpm) + '<span class="grow"></span></div>');
    el.appendChild(top);
    micBar(api, top, 'or tap the fretboard');
    // tab of the whole run
    var tnotes = notes.all.map(function (p, i) { return { t: i, d: 1, s: p.s, f: p.f, midi: p.midi, finger: p.finger || null, tech: null }; });
    var score = { notes: tnotes, totalBeats: tnotes.length, timeSig: [4, 4], tuning: stdTuning(), chords: [], strums: [] };
    var tv = tabBox(el, score, {});
    var r = rangeFor(notes.up, 4);
    if (s.frets) { r = { from: Math.max(0, s.frets[0] - 1), to: Math.max(s.frets[1] + 1, s.frets[0] + 4) }; if (r.from <= 1) r.from = 0; }
    var fb = makeFretboard(el, api, { from: r.from, to: r.to, labels: 'names' });
    var seen = {};
    var boxMarks = [];
    notes.up.forEach(function (p) { var k = p.s + ':' + p.f; if (seen[k]) return; seen[k] = 1; boxMarks.push({ s: p.s, f: p.f, cls: pcOf(p.midi) === rootPc ? 'root' : 'scale' }); });
    var groups = tv.groups.map(function (g, i) { return { t: g.t, d: 1, notes: g.idx.map(function (k) { return tnotes[k]; }), refs: [i] }; });
    var seq = WaitSeq(api, groups, {
      tv: tv, fb: fb, base: function () { return boxMarks; },
      label: function (n) { return n.finger ? String(n.finger) : nn(n.midi); },
      onFinish: function (acc, c, w) {
        api.done(acc);
        api.setFeedback(acc >= 0.9 ? 'Smooth! The whole scale, ' + (w ? w + ' slip' + (w > 1 ? 's' : '') : 'no slips') + '.' : c + ' right, ' + w + ' wrong. Start over and take it slower.', acc >= 0.7 ? 'ok' : 'bad');
      }
    });
    var cur = null, lb = top.querySelector('button');
    lb.addEventListener('click', function () {
      if (cur && cur.running()) { cur.stop(); return; }
      seq.pause(true); setBtn(lb, 'Stop', 'stop');
      cur = playDemo(api, noteEvents(tnotes), bpm, {
        totalBeats: tnotes.length,
        onBeat: function (b) { tv.setCursor(Math.max(0, Math.min(b, tnotes.length))); },
        onEvent: function (ev, i, on) { if (on) ev.notes.forEach(function (n) { fb.flash(n.s, n.midi - stdTuning()[6 - n.s], 'demo', 60000 / bpm * 0.85); }); },
        onEnd: function () { setBtn(lb, 'Listen', 'speaker'); seq.pause(false); }
      });
    });
    top.querySelectorAll('button')[1].addEventListener('click', function () { if (cur) cur.stop(); seq.reset(); api.setFeedback('', ''); });
    api.setFeedback('Play the blue note. Orange dots are the root, ' + (names[0] || '') + '.', 'info');
  };

  /* ---------------------------------------------------------------- tune */
  steps.tune = function (el, s, api) {
    if (typeof ui.tunerWidget === 'function') { tuneWidget(el, s, api); return; }
    tuneFallback(el, s, api);
  };
  /* the shared compact tuner (ui-tuner.js) */
  function tuneWidget(el, s, api) {
    var host = document.createElement('div'); host.className = 'ltunew';
    el.appendChild(host);
    var finished = false, count = 0;
    var tw = ui.tunerWidget(host, {
      tuning: 'standard', tolerance: 5,
      onString: function (st) {
        if (finished || !api.alive()) return;
        count++;
        api.setFeedback(cap(stringLabel(st)) + ' is in tune.' + (count < 6 ? ' Pluck the next string.' : ''), 'ok');
      },
      onDone: function () {
        if (finished || !api.alive()) return;
        finished = true;
        api.done(1);
        api.setFeedback('All six strings are in tune!', 'ok');
      }
    });
    api.cleanup(function () { if (tw && tw.destroy) tw.destroy(); });
    var ctl = ui.el('<div class="row lsctl ltuneskip">' + btn('My guitar is already tuned', '', 'check') + '</div>');
    el.appendChild(ctl);
    ctl.querySelector('.btn').addEventListener('click', function () {
      if (finished) return;
      PA.store.setSetting('tunerDone', PA.store.today());
      api.done(null);
      api.setFeedback('Great. Tune up whenever a chord sounds sour.', 'ok');
    });
    api.setFeedback(micOn() ? 'Pluck string 6 (low E) and turn its peg slowly.' : 'Turn on the mic, then pluck string 6.', 'info');
  }
  function tuneFallback(el, s, api) {
    var a4 = settings().tuning || 440;
    var tun = stdTuning();
    var done = {}, hold = {}, cur = null, finished = false, hist = [];
    var box = ui.el('<div class="ltune"><div class="tstrings ltstrings"></div>' +
      '<div class="ltread"><div class="tnote lnote">–</div><div class="ltgauge" aria-hidden="true"><span class="ltzone"></span><span class="ltmid"></span><i class="ltneedle"></i><span class="ltl">♭</span><span class="ltr">♯</span></div>' +
      '<div class="tcents lcents">Pluck an open string</div></div>' +
      '<div class="row lsctl"></div><p class="small muted">Tap a string to hear its note. Each string turns green after it has stayed in tune for half a second.</p></div>');
    el.appendChild(box);
    var row = box.querySelector('.ltstrings');
    for (var st = 6; st >= 1; st--) {
      (function (st) {
        var b = ui.el('<button data-s="' + st + '" aria-label="' + ui.esc(stringLabel(st) + ', ' + T().midiToName(tun[6 - st])) + '">' + (st === 1 ? 'e' : sName(st)) + '<small>' + st + '</small></button>');
        b.addEventListener('click', function () { demoFor(1800); PA.audio.noteOn(tun[6 - st], 0.8, 0, { dur: 1.5 }); cur = st; paint(null); });
        row.appendChild(b);
      })(st);
    }
    var ctl = box.querySelector('.lsctl');
    micBar(api, ctl);
    var skip = ui.el(btn('My guitar is already tuned', '', 'check'));
    ctl.appendChild(skip);
    skip.addEventListener('click', function () {
      if (finished) return;
      PA.store.setSetting('tunerDone', PA.store.today());
      api.done(null);
      api.setFeedback('Great. Tune up whenever a chord sounds sour.', 'ok');
    });
    var needle = box.querySelector('.ltneedle'), note = box.querySelector('.lnote'), cents = box.querySelector('.lcents');
    function paint(c) {
      Array.prototype.forEach.call(row.children, function (b) {
        var sn = +b.getAttribute('data-s');
        b.classList.toggle('done', !!done[sn]);
        b.classList.toggle('ok', !!done[sn]);
        b.classList.toggle('near', sn === cur && !done[sn]);
      });
      if (c === null || c === undefined) { needle.style.left = '50%'; needle.className = 'ltneedle'; return; }
      var x = Math.max(-50, Math.min(50, c));
      needle.style.left = (50 + x) + '%';
      needle.className = 'ltneedle' + (Math.abs(c) <= 5 ? ' ok' : '');
    }
    api.onPitch(function (p) {
      if (finished) return;
      if (!p || !p.freq || (p.clarity !== undefined && p.clarity < 0.6)) { hold = {}; return; }
      // nearest open string
      var best = null, bc = 1e9;
      for (var s2 = 1; s2 <= 6; s2++) {
        var f0 = a4 * Math.pow(2, (tun[6 - s2] - 69) / 12), c = 1200 * Math.log(p.freq / f0) / Math.LN2;
        if (Math.abs(c) < Math.abs(bc)) { bc = c; best = s2; }
      }
      if (Math.abs(bc) > 350) { note.textContent = nn(Math.round(T().freqToMidi(p.freq, a4))); cents.textContent = 'That is not an open string. Pluck one string, no fingers.'; cents.className = 'tcents lcents'; paint(null); return; }
      if (best !== cur) { hist = []; hold = {}; }
      cur = best;
      hist.push(bc); if (hist.length > 5) hist.shift();
      var med = hist.slice().sort(function (a, b) { return a - b; })[Math.floor(hist.length / 2)];
      note.innerHTML = ui.esc(best === 1 ? 'e' : sName(best)) + '<sub>' + best + '</sub>';
      var inT = Math.abs(med) <= 5;
      cents.textContent = inT ? 'In tune' : (med < 0 ? 'Too low: tighten (' + Math.round(med) + ' cents)' : 'Too high: loosen (+' + Math.round(med) + ' cents)');
      cents.className = 'tcents lcents' + (inT ? ' ok' : '');
      paint(med);
      var now = Date.now();
      if (inT) {
        if (!hold[best]) hold[best] = now;
        if (now - hold[best] >= 500 && !done[best]) {
          done[best] = 1; paint(med);
          var left = [6, 5, 4, 3, 2, 1].filter(function (x) { return !done[x]; });
          if (!left.length) {
            finished = true;
            PA.store.setSetting('tunerDone', PA.store.today());
            api.done(1);
            api.setFeedback('All six strings are in tune!', 'ok');
          } else api.setFeedback(cap(stringLabel(best)) + ' is in tune. Next: ' + stringLabel(left[0]) + '.', 'ok');
        }
      } else hold[best] = 0;
    });
    paint(null);
    api.setFeedback(micOn() ? 'Pluck string 6 (low E) and turn its peg slowly.' : 'Turn on the mic, then pluck string 6.', 'info');
  }

  /* ---------------------------------------------------------------- quiz */
  steps.quiz = function (el, s, api) {
    var q = ui.el('<div class="grid"><p class="steptext lq"><b>' + ui.safeHTML(s.q || '') + '</b></p><div class="options"></div><p class="explain lexplain"></p></div>');
    var box = q.querySelector('.options');
    var answered = false;
    (s.options || []).forEach(function (o, i) {
      var b = ui.el('<button class="opt">' + ui.safeHTML(String(o)) + '</button>');
      b.addEventListener('click', function () {
        if (answered) return;
        answered = true;
        var ok = i === s.answer;
        b.classList.add(ok ? 'ok' : 'bad');
        if (!ok && box.children[s.answer]) box.children[s.answer].classList.add('ok');
        Array.prototype.forEach.call(box.children, function (c) { c.setAttribute('aria-disabled', 'true'); });
        api.setFeedback(ok ? 'Correct!' : 'Not this time.', ok ? 'ok' : 'bad');
        if (s.explain) q.querySelector('.explain').innerHTML = ui.safeHTML(s.explain);
        api.done(ok ? 1 : 0);
      });
      box.appendChild(b);
    });
    el.appendChild(q);
  };

  /* ---------------------------------------------------------------- ear */
  var QUALITY = { major: '', minor: 'm', dim: 'dim', aug: 'aug', sus2: 'sus2', sus4: 'sus4', '7': '7', maj7: 'maj7', m7: 'm7' };
  var QUALITY_LABEL = { major: 'Major', minor: 'Minor', dim: 'Diminished', aug: 'Augmented', sus2: 'Sus2', sus4: 'Sus4', '7': 'Dominant 7th', maj7: 'Major 7th', m7: 'Minor 7th' };
  var OPEN_LABEL = { E2: 'Low E (6th string)', A2: 'A (5th string)', D3: 'D (4th string)', G3: 'G (3rd string)', B3: 'B (2nd string)', E4: 'High e (1st string)' };
  var ROMAN = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 };
  var MAJ = [0, 2, 4, 5, 7, 9, 11];
  /* 'bVII' -> {root pc offset, minor} */
  function parseRoman(rn) {
    var m = /^([b#♭♯]?)([ivIV]+)(°|o|dim|7|maj7|m7)?$/.exec(rn.trim());
    if (!m) return null;
    var base = ROMAN[m[2].toLowerCase()]; if (base === undefined) return null;
    var off = MAJ[base] + (m[1] === 'b' || m[1] === '♭' ? -1 : m[1] === '#' || m[1] === '♯' ? 1 : 0);
    var minor = m[2] === m[2].toLowerCase();
    var q = m[3] === '°' || m[3] === 'o' || m[3] === 'dim' ? 'dim' : minor ? 'm' : '';
    if (m[3] === '7') q = minor ? 'm7' : '7';
    return { off: off, q: q };
  }
  steps.parseRoman = parseRoman;
  function romanLabel(it) { return it.split('-').map(function (x) { return x.replace(/^b/, '♭').replace(/^#/, '♯'); }).join(' – '); }
  steps.ear = function (el, s, api) {
    var mode = s.mode || 'interval';
    var items = s.items && s.items.length ? s.items : (mode === 'interval' ? ['M3', 'P5', 'P8'] : mode === 'quality' ? ['major', 'minor'] : mode === 'note' ? ['E2', 'A2', 'D3'] : ['I-IV-V-I', 'I-V-vi-IV']);
    var count = s.count || 8, n = 0, right = 0, answered = false, q = null, played = false;
    var box = ui.el('<div class="grid"><div class="row lsctl">' + btn('Play', 'primary', 'playtri') + '<span class="tally"><span>Question <b class="en">1</b> of ' + count + '</span><span class="muted">Correct: <b class="ec">0</b></span></span></div><div class="options lear"></div></div>');
    el.appendChild(box);
    var opts = box.querySelector('.options');
    var playB = box.querySelector('.lsctl .btn');
    function label(it) {
      if (mode === 'interval') return (T().INTERVAL_BY_ID[it] || { name: it }).name;
      if (mode === 'quality') return QUALITY_LABEL[it] || it;
      if (mode === 'note') return OPEN_LABEL[it] || it;
      return romanLabel(it);
    }
    function soundEvents(evs, bpm, beats) {
      demoFor((beats * 60 / bpm + 2.5) * 1000);
      PA.audio.playEvents(evs, bpm, { totalBeats: beats });
    }
    function make() {
      var it = pick(items);
      if (mode === 'interval') {
        var iv = T().INTERVAL_BY_ID[it], root = 45 + rnd(14), top = root + (iv ? iv.semis : 0);
        return { answer: it, play: function () { soundEvents([{ t: 0, d: 1, notes: [{ midi: root }] }, { t: 1, d: 1.2, notes: [{ midi: top }] }, { t: 2.6, d: 1.6, notes: [{ midi: root }, { midi: top }] }], 80, 4.2); } };
      }
      if (mode === 'quality') {
        var root2 = pick(['C', 'D', 'E', 'G', 'A']), sym = root2 + (QUALITY[it] !== undefined ? QUALITY[it] : it);
        var v = voicing(sym) || voicing('C'), notes = ui.voicingNotes(v);
        return { answer: it, play: function () {
          var evs = notes.map(function (nt, i) { return { t: i * 0.5, d: 3, notes: [nt] }; });
          evs.push({ t: notes.length * 0.5 + 0.5, d: 2.5, notes: notes, strum: 'D' });
          soundEvents(evs, 120, notes.length * 0.5 + 3);
        } };
      }
      if (mode === 'note') {
        var m = T().parsePitch(it);
        if (m === null) m = 52;
        return { answer: it, play: function () { soundEvents([{ t: 0, d: 2.5, notes: [{ midi: m }] }], 60, 2.5); } };
      }
      // progression: in an open-chord friendly major key
      var key = pick(['C', 'G', 'D', 'A', 'E']), kpc = T().pcOf(key);
      var flats = /b/.test(it);
      var chords = it.split('-').map(function (rn) {
        var r = parseRoman(rn); if (!r) return key;
        return T().pcName(kpc + r.off, flats) + r.q;
      });
      return { answer: it, play: function () {
        var evs = [];
        chords.forEach(function (c, i) {
          var v = voicing(c) || voicing(key); var ns = ui.voicingNotes(v);
          evs.push({ t: i * 2, d: 1, notes: ns, strum: 'D' }, { t: i * 2 + 1, d: 0.5, notes: ns, strum: 'D' }, { t: i * 2 + 1.5, d: 0.5, notes: ns, strum: 'U' });
        });
        soundEvents(evs, 96, chords.length * 2 + 1);
      } };
    }
    function ask() {
      if (n >= count) {
        opts.innerHTML = '';
        setBtn(playB, 'Again', 'restart');
        api.done(right / count);
        api.setFeedback('Finished: ' + right + ' of ' + count + ' correct.', right / count >= 0.7 ? 'ok' : 'bad');
        return;
      }
      q = make(); answered = false;
      box.querySelector('.en').textContent = n + 1;
      opts.innerHTML = '';
      items.forEach(function (it) {
        var b = ui.el('<button class="opt">' + ui.esc(label(it)) + '</button>');
        b.addEventListener('click', function () {
          if (answered) return;
          if (!played) { api.setFeedback('Press Play first and listen.', 'info'); return; }
          answered = true;
          var ok = it === q.answer;
          b.classList.add(ok ? 'ok' : 'bad');
          if (!ok) Array.prototype.forEach.call(opts.children, function (c, k) { if (items[k] === q.answer) c.classList.add('ok'); });
          if (ok) right++;
          box.querySelector('.ec').textContent = right;
          api.setFeedback(ok ? 'Correct!' : 'It was ' + label(q.answer) + '.', ok ? 'ok' : 'bad');
          n++;
          api.timeout(function () { ask(); if (n < count) q.play(); }, ok ? 900 : 1900);
        });
        opts.appendChild(b);
      });
    }
    playB.addEventListener('click', function () {
      if (n >= count) { n = 0; right = 0; box.querySelector('.ec').textContent = 0; setBtn(playB, 'Play', 'playtri'); ask(); }
      played = true; setBtn(playB, 'Play again', 'playtri');
      if (q) q.play();
    });
    api.cleanup(demoEnd);
    el.__test = { answer: function () { return q && n < count ? q.answer : null; }, items: items };
    ask();
    api.setFeedback('Press Play, listen, then choose.', 'info');
  };

  /* ---------------------------------------------------------------- improv */
  steps.improv = function (el, s, api) {
    var sc = T().parseScale(s.scale || 'A minor pentatonic');
    var backing = (s.backing || ['Am', 'G', 'F', 'G']).slice();
    var bpm = s.bpm || 80, bars = s.bars || backing.length * 2;
    var pcs = sc ? sc.intervals.map(function (i) { return (sc.rootPc + i) % 12; }) : [];
    var fr = s.frets || [0, 12];
    var from = s.frets ? Math.max(0, fr[0] - 1) : 0, to = s.frets ? Math.max(fr[1] + 1, from + 5) : 15;
    if (from <= 1) from = 0;
    var names = sc ? T().scaleNoteNames(sc) : [];
    var box = ui.el('<div class="grid"><p class="lscaleinfo"><b>' + ui.esc(s.scale) + '</b>: ' + names.map(function (x, i) { return i === 0 ? '<b class="lroot">' + ui.esc(x) + '</b>' : ui.esc(x); }).join(' ') + ' <span class="muted small">· orange = root</span></p>' +
      '<div class="chips lslane">' + backing.map(function (c, i) { return '<span class="chip" data-i="' + i + '">' + ui.esc(c) + '</span>'; }).join('') + '</div>' +
      '<div class="row lsctl">' + btn('Start backing track', 'primary', 'playtri') + tempoPill(bpm) + '<span class="small muted lbar"></span></div></div>');
    el.appendChild(box);
    micBar(api, box.querySelector('.lsctl'));
    var fb = makeFretboard(el, api, { from: from, to: to, labels: 'names' });
    var marks = [];
    for (var st = 6; st >= 1; st--) for (var f = from; f <= to; f++) {
      var m = stdTuning()[6 - st] + f;
      if (pcs.indexOf(pcOf(m)) >= 0 && (!s.frets || (f >= fr[0] && f <= fr[1]))) marks.push({ s: st, f: f, cls: pcOf(m) === (sc ? sc.rootPc : -1) ? 'root' : 'scale' });
    }
    fb.set(marks);
    el.appendChild(ui.el('<p class="small muted">Not graded: just play. Notes you play light up – green inside the scale, red outside it. Headphones help the mic hear only you.</p>'));
    var played = 0, inScale = 0;
    api.onInput(function (e) {
      if (e.type !== 'on') return;
      played++;
      var ok = pcs.indexOf(pcOf(e.midi)) >= 0; if (ok) inScale++;
      var p = e.pos;
      if (!p) { var ps = G().positionsOf(e.midi, { from: from, to: to }); p = ps.filter(function (x) { return marks.some(function (mm) { return mm.s === x.s && mm.f === x.f; }); })[0] || ps[0]; }
      if (p) fb.flash(p.s, p.f, ok ? 'good' : 'bad', 350);
    });
    var ctl = null, b = box.querySelector('.lsctl .btn');
    function stop() {
      if (ctl) { ctl.stop(); ctl = null; }
      setBtn(b, 'Start backing track', 'playtri');
      Array.prototype.forEach.call(box.querySelectorAll('.lslane .chip'), function (c) { c.classList.remove('on'); });
      box.querySelector('.lbar').textContent = played ? 'You played ' + played + ' notes, ' + Math.round(inScale / played * 100) + '% inside the scale.' : '';
    }
    b.addEventListener('click', function () {
      if (ctl) { stop(); return; }
      played = 0; inScale = 0;
      setBtn(b, 'Stop', 'stop');
      var evs = [], pat = 'D-DU-UDU';
      for (var bar = 0; bar < bars; bar++) {
        var c = backing[bar % backing.length], v = voicing(c);
        if (!v) continue;
        var ns = ui.voicingNotes(v);
        for (var k = 0; k < 8; k++) { var ch = pat.charAt(k); if (ch === '-') continue; evs.push({ t: bar * 4 + k * 0.5, d: 0.5, notes: ns, strum: ch, vel: 0.4, bar: bar }); }
        evs.push({ t: bar * 4, d: 4, notes: [{ midi: v.midis[0] - (v.midis[0] >= 52 ? 12 : 0) }], vel: 0.55, bar: bar, bass: true });
      }
      // the mic stays open while the backing plays: improv is not graded, and the echo filter skips the app's own notes
      ctl = PA.audio.playEvents(evs, bpm, {
        totalBeats: bars * 4,
        onEvent: function (ev, i, on) {
          if (!on || !ev.bass) return;
          Array.prototype.forEach.call(box.querySelectorAll('.lslane .chip'), function (x) { x.classList.toggle('on', +x.getAttribute('data-i') === ev.bar % backing.length); });
          box.querySelector('.lbar').textContent = 'Bar ' + (ev.bar + 1) + ' of ' + bars;
        },
        onEnd: function () { ctl = null; stop(); }
      });
      var metro = new PA.audio.Metronome({ bpm: bpm, beats: 4, volume: 0.15 });
      metro.start(ctl.startTime);
      var origStop = ctl.stop;
      ctl.stop = function () { metro.stop(); origStop(); };
      api.timeout(function () { metro.stop(); }, (bars * 4 * 60 / bpm + 0.5) * 1000);
    });
    api.cleanup(function () { if (ctl) ctl.stop(); });
    api.done(null, { quiet: true });
  };

  /* ---------------------------------------------------------------- song */
  steps.song = function (el, s, api) {
    var song = (PA.songs || []).filter(function (x) { return x.id === s.songId; })[0];
    if (!song) { el.appendChild(ui.el('<p class="muted">This song is not in the library yet.</p>')); api.done(null); return; }
    var rec = PA.store.song(song.id);
    var lv = song.level ? 'Level ' + song.level : '';
    var box = ui.el('<div class="card lsong"><div class="lsongart" aria-hidden="true">' + ui.icon('songs', 30) + '</div><div class="grid"><div><h3>' + ui.esc(song.title) + '</h3>' +
      '<p class="muted small">' + ui.esc([song.composer || 'Traditional', lv, song.key, song.bpm ? song.bpm + ' bpm' : ''].filter(Boolean).join(' · ')) + '</p>' +
      (song.about ? '<p class="small">' + ui.esc(song.about) + '</p>' : '') +
      (rec ? '<p class="small">' + ui.stars(rec.stars || 0) + ' Best ' + Math.round((rec.best || 0) * 100) + '% · played ' + (rec.plays || 0) + '×</p>' : '') + '</div>' +
      '<div class="row">' + btn('Practise this song', 'primary', 'playtri') + '</div></div></div>');
    el.appendChild(box);
    box.querySelector('.btn').addEventListener('click', function () {
      if (!PA.views.practice) { ui.toast('Song practice is not available in this version.'); return; }
      api.openSong(song.id);
    });
    // back from practice: completed when the song was played through (plays went up), or a result was handed back
    var ret = ui.state.songReturn, res = ui.state.songResult;
    ui.state.songReturn = null;
    var after = PA.store.song(song.id);
    if (res && res.songId === song.id) {
      ui.state.songResult = null;
      api.done(res.acc !== undefined ? res.acc : Math.max(0.34, (res.stars || 0) / 3));
      api.setFeedback('Song finished' + (res.stars ? ' with ' + res.stars + ' star' + (res.stars === 1 ? '' : 's') : '') + '. Well done!', 'ok');
    } else if (ret && ret.songId === song.id && after && (after.plays || 0) > (ret.plays || 0)) {
      api.done(after.best !== undefined ? Math.max(after.best, (after.stars || 0) / 3) : 1);
      api.setFeedback('Song played through. Well done!', 'ok');
    } else {
      api.setFeedback('Play it once in practice mode to complete this step.', 'info');
      selfCheck(api, el, 'I played the song', null, 'Played it on your own?');
    }
  };
})();
