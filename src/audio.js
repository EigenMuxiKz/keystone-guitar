/* Keystone Piano — Web Audio piano synth, metronome and sequencer (no samples, no network) */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ctx = null, master = null, comp = null, dry = null, wet = null, conv = null;
  var waves = null;
  var voices = {};           // midi -> voice
  var sustain = false, sustained = {};
  var volume = 0.8;
  var sounding = {};         // midi -> endTime (app-made sound) for mic echo suppression
  var listeners = [];
  var MAX_VOICES = 32, voiceOrder = [];

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC({ latencyHint: 'interactive' });
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      master = ctx.createGain(); master.gain.value = volume;
      dry = ctx.createGain(); dry.gain.value = 0.9;
      wet = ctx.createGain(); wet.gain.value = 0.22;
      conv = ctx.createConvolver(); conv.buffer = makeImpulse(2.2);
      dry.connect(comp); wet.connect(conv); conv.connect(comp); comp.connect(master); master.connect(ctx.destination);
      waves = makeWaves();
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }
  function makeImpulse(sec) {
    var rate = ctx.sampleRate, len = Math.floor(rate * sec), buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch), seed = ch ? 7 : 3;
      for (var i = 0; i < len; i++) {
        seed = (seed * 16807) % 2147483647;
        var r = (seed / 2147483647) * 2 - 1;
        var t = i / rate;
        d[i] = r * Math.pow(1 - i / len, 2.4) * (t < 0.012 ? t / 0.012 : 1) * 0.6;
      }
    }
    return buf;
  }
  function wave(amps) {
    var real = new Float32Array(amps.length + 1), imag = new Float32Array(amps.length + 1);
    amps.forEach(function (a, i) { imag[i + 1] = a; });
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }
  function makeWaves() {
    // body: warm fundamental-heavy; bright: rich upper partials (decays quickly)
    return {
      body: wave([1, 0.42, 0.18, 0.09, 0.05, 0.03]),
      bright: wave([0.6, 0.55, 0.45, 0.38, 0.3, 0.26, 0.2, 0.16, 0.12, 0.1, 0.08, 0.06, 0.05, 0.04]),
      bass: wave([1, 0.7, 0.5, 0.35, 0.22, 0.15, 0.1, 0.06])
    };
  }
  var noiseBuf = null;
  function getNoise() {
    if (noiseBuf) return noiseBuf;
    var len = Math.floor(ctx.sampleRate * 0.05);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0), s = 11;
    for (var i = 0; i < len; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647 * 2 - 1) * (1 - i / len); }
    return noiseBuf;
  }

  function freq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function noteOn(midi, vel, when, opts) {
    if (!ensure()) return;
    opts = opts || {};
    vel = vel === undefined ? 0.8 : Math.max(0.05, Math.min(1, vel));
    var t = Math.max(ctx.currentTime, when || 0);
    if (voices[midi]) killVoice(voices[midi], t);
    var f = freq(midi);
    var low = midi < 48, high = midi > 84;
    var decay = 0.9 + 7.5 * Math.pow(Math.max(0, (108 - midi)) / 87, 1.6); // long low notes, short high notes
    var out = ctx.createGain(); out.gain.value = 0;
    var filt = ctx.createBiquadFilter(); filt.type = 'lowpass';
    filt.Q.value = 0.4;
    var bright = Math.min(16000, f * (5 + 18 * vel));
    filt.frequency.setValueAtTime(bright, t);
    filt.frequency.setTargetAtTime(Math.max(f * 2.2, 300), t + 0.02, decay * 0.35);
    var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.max(-0.6, Math.min(0.6, (midi - 64) / 48));

    var o1 = ctx.createOscillator(); o1.setPeriodicWave(low ? waves.bass : waves.body); o1.frequency.value = f;
    var o2 = ctx.createOscillator(); o2.setPeriodicWave(waves.body); o2.frequency.value = f; o2.detune.value = 3.5 - midi / 40;
    var o3 = ctx.createOscillator(); o3.setPeriodicWave(waves.bright); o3.frequency.value = f * 1.0007; o3.detune.value = -1.5;
    var g1 = ctx.createGain(), g2 = ctx.createGain(), g3 = ctx.createGain();
    var peak = 0.22 * (0.35 + 0.65 * vel) * (high ? 0.8 : 1) * (low ? 1.1 : 1);
    // body: two-stage decay
    g1.gain.setValueAtTime(0, t); g1.gain.linearRampToValueAtTime(peak, t + 0.004);
    g1.gain.setTargetAtTime(peak * 0.45, t + 0.004, decay * 0.12); g1.gain.setTargetAtTime(0.0001, t + decay * 0.25, decay * 0.55);
    g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(peak * 0.5, t + 0.006);
    g2.gain.setTargetAtTime(0.0001, t + 0.01, decay * 0.4);
    g3.gain.setValueAtTime(0, t); g3.gain.linearRampToValueAtTime(peak * (0.35 + 0.6 * vel), t + 0.003);
    g3.gain.setTargetAtTime(0.0001, t + 0.004, 0.08 + decay * 0.05);
    o1.connect(g1); o2.connect(g2); o3.connect(g3);
    g1.connect(filt); g2.connect(filt); g3.connect(filt);
    // hammer thump
    var nz = ctx.createBufferSource(); nz.buffer = getNoise();
    var nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = Math.min(6000, f * 3); nf.Q.value = 1.2;
    var ng = ctx.createGain(); ng.gain.value = 0.05 * vel;
    nz.connect(nf); nf.connect(ng); ng.connect(out);
    filt.connect(out);
    out.gain.setValueAtTime(1, t);
    var node = out;
    if (pan) { out.connect(pan); node = pan; }
    node.connect(dry); node.connect(wet);
    o1.start(t); o2.start(t); o3.start(t); nz.start(t);
    var maxEnd = t + decay * 2.5 + 0.5;
    o1.stop(maxEnd); o2.stop(maxEnd); o3.stop(maxEnd);
    var v = { midi: midi, out: out, oscs: [o1, o2, o3], start: t, end: maxEnd };
    voices[midi] = v;
    voiceOrder.push(v);
    if (voiceOrder.length > MAX_VOICES) { var old = voiceOrder.shift(); killVoice(old, t); }
    markSounding(midi, opts.dur ? t + opts.dur + 0.3 : t + 1.2);
    if (!opts.user) { (onsets[midi] = onsets[midi] || []).push(t); if (onsets[midi].length > 8) onsets[midi].shift(); }
    o1.onended = function () { var i = voiceOrder.indexOf(v); if (i >= 0) voiceOrder.splice(i, 1); try { out.disconnect(); } catch (e) { } };
    return v;
  }
  function killVoice(v, t) {
    try {
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setTargetAtTime(0, t, 0.015);
      v.oscs.forEach(function (o) { o.stop(t + 0.12); });
    } catch (e) { }
    if (voices[v.midi] === v) delete voices[v.midi];
  }
  function noteOff(midi, when) {
    if (!ctx) return;
    var v = voices[midi];
    if (!v) return;
    if (sustain) { sustained[midi] = v; return; }
    release(v, Math.max(ctx.currentTime, when || 0));
  }
  function release(v, t) {
    var rel = v.midi > 88 ? 0.5 : 0.12 + (108 - v.midi) / 600; // highest strings have no dampers
    try {
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setValueAtTime(v.out.gain.value || 1, t);
      v.out.gain.setTargetAtTime(0, t, rel);
      v.oscs.forEach(function (o) { o.stop(t + rel * 6 + 0.05); });
    } catch (e) { }
    if (voices[v.midi] === v) delete voices[v.midi];
  }
  function setSustain(on) {
    sustain = !!on;
    if (!sustain && ctx) {
      var t = ctx.currentTime;
      Object.keys(sustained).forEach(function (m) {
        var v = sustained[m];
        if (!(PA.input && PA.input.isHeld && PA.input.isHeld(+m))) release(v, t);
      });
      sustained = {};
    }
  }
  function allOff() {
    if (!ctx) return;
    var t = ctx.currentTime;
    Object.keys(voices).forEach(function (m) { killVoice(voices[m], t); });
    sustained = {}; sounding = {}; onsets = {};
  }
  function markSounding(midi, until) {
    sounding[midi] = Math.max(sounding[midi] || 0, until);
  }
  /* true if a mic detection of this pitch is probably the app's own sound coming back through the speakers.
     The mic reports a note ~60-200 ms after its attack, so only a recent onset of the SAME pitch counts as echo.
     (Octave/fifth relationships are not suppressed: the user's other hand often plays them at the same moment.) */
  var onsets = {};
  function isSounding(midi) {
    if (!ctx) return false;
    var now = ctx.currentTime, list = onsets[midi];
    if (!list) return false;
    for (var i = 0; i < list.length; i++) { var dt = now - list[i]; if (dt > -0.03 && dt < 0.45) return true; }
    return false;
  }
  function anySounding() {
    if (!ctx) return false;
    var now = ctx.currentTime;
    for (var k in sounding) if (sounding[k] > now) return true;
    return false;
  }

  function click(when, accent, vol) {
    if (!ensure()) return;
    var t = Math.max(ctx.currentTime, when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = accent ? 1760 : 1175;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime((vol === undefined ? 0.5 : vol) * (accent ? 1 : 0.6), t + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(comp);
    o.start(t); o.stop(t + 0.06);
  }

  /* Metronome with lookahead scheduling */
  function Metronome(opts) {
    opts = opts || {};
    this.bpm = opts.bpm || 80; this.beats = opts.beats || 4; this.accent = opts.accent !== false;
    this.subdiv = opts.subdiv || 1; this.onBeat = opts.onBeat || null; this.volume = opts.volume === undefined ? 0.5 : opts.volume;
    this.timer = null; this.running = false;
  }
  Metronome.prototype.start = function (startTime) {
    if (!ensure()) return;
    this.stop();
    this.running = true;
    this.next = startTime || ctx.currentTime + 0.06;
    this.count = 0;
    var self = this;
    var tick = function () {
      while (self.next < ctx.currentTime + 0.12) {
        var beatPos = self.count % (self.beats * self.subdiv);
        var isBeat = beatPos % self.subdiv === 0;
        if (isBeat || self.subdiv > 1) click(self.next, self.accent && beatPos === 0, isBeat ? self.volume : self.volume * 0.45);
        if (isBeat && self.onBeat) {
          var b = beatPos / self.subdiv, when = self.next;
          setTimeout(function (bb) { return function () { if (self.running) self.onBeat(bb); }; }(b), Math.max(0, (when - ctx.currentTime) * 1000));
        }
        self.next += 60 / self.bpm / self.subdiv;
        self.count++;
      }
    };
    tick();
    this.timer = setInterval(tick, 25);
  };
  Metronome.prototype.stop = function () { this.running = false; if (this.timer) clearInterval(this.timer); this.timer = null; };

  /* Play a list of events [{t (beats), d (beats), midis:[], vel}] ; returns controller */
  function playEvents(events, bpm, opts) {
    opts = opts || {};
    if (!ensure()) return { stop: function () { } };
    var spb = 60 / (bpm || 90);
    var t0 = ctx.currentTime + (opts.delay || 0.08);
    var timers = [], stopped = false;
    events.forEach(function (ev, i) {
      if (ev.rest || !ev.midis || !ev.midis.length) return;
      var st = t0 + ev.t * spb, dur = Math.max(0.08, ev.d * spb * 0.95);
      ev.midis.forEach(function (m) {
        noteOn(m, ev.vel || 0.75, st, { dur: dur });
        noteOff(m, st + dur);
      });
      if (opts.onEvent) timers.push(setTimeout(function () { if (!stopped) opts.onEvent(ev, i, true); }, (st - ctx.currentTime) * 1000));
      if (opts.onEvent) timers.push(setTimeout(function () { if (!stopped) opts.onEvent(ev, i, false); }, (st + dur - ctx.currentTime) * 1000));
    });
    var total = events.reduce(function (mx, e) { return Math.max(mx, e.t + e.d); }, 0);
    var endMs = (t0 + total * spb - ctx.currentTime) * 1000 + 150;
    timers.push(setTimeout(function () { if (!stopped && opts.onEnd) opts.onEnd(); }, endMs));
    return {
      stop: function () {
        stopped = true; timers.forEach(clearTimeout); allOff();
      },
      startTime: t0, duration: total * spb
    };
  }
  function playChord(midis, opts) {
    opts = opts || {};
    if (!ensure()) return;
    var t = ctx.currentTime + 0.03;
    var gap = opts.arpeggio ? (opts.gap || 0.12) : 0;
    var dur = opts.dur || 1.4;
    midis.forEach(function (m, i) {
      noteOn(m, opts.vel || 0.7, t + i * gap, { dur: dur });
      noteOff(m, t + i * gap + dur);
    });
  }

  function setVolume(v) { volume = v; if (master) master.gain.value = v; }

  PA.audio = {
    ensure: ensure, ctx: function () { return ctx; }, now: function () { return ctx ? ctx.currentTime : 0; },
    noteOn: noteOn, noteOff: noteOff, setSustain: setSustain, getSustain: function () { return sustain; },
    allOff: allOff, click: click, Metronome: Metronome, playEvents: playEvents, playChord: playChord,
    setVolume: setVolume, getVolume: function () { return volume; }, isSounding: isSounding, anySounding: anySounding
  };

  // unlock on first gesture
  // iPad/iPhone Safari only starts audio from touchend/click, and the context can be suspended again
  // (e.g. after switching apps), so keep these listeners until it is really running.
  var EVTS = ['pointerdown', 'touchend', 'click', 'keydown'];
  var unlock = function () {
    var c = ensure(); if (!c) return;
    try { var b = c.createBuffer(1, 1, 22050), src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start(0); } catch (e) { /* ignore */ }
    if (c.state === 'running') EVTS.forEach(function (ev) { window.removeEventListener(ev, unlock, true); });
  };
  EVTS.forEach(function (ev) { window.addEventListener(ev, unlock, true); });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && ctx && ctx.state !== 'running') EVTS.forEach(function (ev) { window.addEventListener(ev, unlock, true); });
  });
})();
