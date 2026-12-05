/* Keystone Guitar — Web Audio plucked-string guitar synth (extended Karplus-Strong, rendered per note and cached),
   strums, metronome and sequencer. No samples, no network. */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ctx = null, master = null, comp = null, dry = null, wet = null, conv = null, body = null;
  var volume = 0.8;
  var voices = {};          // key (midi or 's'+string) -> voice
  var onsets = {};          // midi -> [start times] (app-made sound, for mic echo suppression)
  var sounding = {};
  var cache = {};           // midi|bright -> AudioBuffer
  var MAX_VOICES = 24, voiceOrder = [];

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC({ latencyHint: 'interactive' });
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 3.5; comp.attack.value = 0.003; comp.release.value = 0.2;
      master = ctx.createGain(); master.gain.value = volume;
      // guitar body: a few resonances on the summed signal
      var b1 = ctx.createBiquadFilter(); b1.type = 'peaking'; b1.frequency.value = 105; b1.Q.value = 1.6; b1.gain.value = 5;
      var b2 = ctx.createBiquadFilter(); b2.type = 'peaking'; b2.frequency.value = 220; b2.Q.value = 1.2; b2.gain.value = 3;
      var b3 = ctx.createBiquadFilter(); b3.type = 'peaking'; b3.frequency.value = 2900; b3.Q.value = 0.9; b3.gain.value = 2.5;
      var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 60; hp.Q.value = 0.7;
      body = ctx.createGain(); body.gain.value = 1;
      body.connect(hp); hp.connect(b1); b1.connect(b2); b2.connect(b3);
      dry = ctx.createGain(); dry.gain.value = 0.92;
      wet = ctx.createGain(); wet.gain.value = 0.16;
      conv = ctx.createConvolver(); conv.buffer = makeImpulse(1.6);
      b3.connect(dry); b3.connect(wet); wet.connect(conv); conv.connect(comp); dry.connect(comp); comp.connect(master); master.connect(ctx.destination);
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
        var r = (seed / 2147483647) * 2 - 1, t = i / rate;
        d[i] = r * Math.pow(1 - i / len, 3) * (t < 0.01 ? t / 0.01 : 1) * 0.5;
      }
    }
    return buf;
  }
  function freq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* Extended Karplus-Strong: noise burst shaped by pick position and brightness, two-point loss filter with
     per-pitch decay, allpass fractional delay for exact tuning. */
  function render(midi, bright) {
    var key = midi + '|' + bright;
    if (cache[key]) return cache[key];
    var sr = ctx.sampleRate, f = freq(midi);
    var dur = Math.min(4.5, 1.6 + 2.6 * Math.pow(Math.max(0, 88 - midi) / 48, 1.2));
    var len = Math.floor(sr * dur), out = new Float32Array(len);
    var P = sr / f;                     // period in samples
    var N = Math.floor(P - 0.5), frac = P - 0.5 - N; // loss filter adds 0.5 sample delay
    if (N < 2) { N = 2; frac = 0; }
    var C = (1 - frac) / (1 + frac);    // allpass coefficient
    var buf = new Float32Array(N);
    // excitation
    var seed = (midi * 7919 + bright * 31) % 2147483647 || 1, i;
    var lp = 0, a = 0.35 + 0.55 * bright;  // brightness of the pluck
    for (i = 0; i < N; i++) {
      seed = (seed * 16807) % 2147483647;
      var r = seed / 2147483647 * 2 - 1;
      lp = lp + a * (r - lp);
      buf[i] = lp;
    }
    // pick position comb (pluck at ~1/7 of the string)
    var pp = Math.max(1, Math.round(N / 7)), tmp = new Float32Array(N);
    for (i = 0; i < N; i++) tmp[i] = buf[i] - buf[(i - pp + N) % N] * 0.9;
    var mean = 0; for (i = 0; i < N; i++) mean += tmp[i]; mean /= N;
    var mx = 0; for (i = 0; i < N; i++) { buf[i] = tmp[i] - mean; mx = Math.max(mx, Math.abs(buf[i])); }
    for (i = 0; i < N; i++) buf[i] /= (mx || 1);
    // per-sample loss so that the T60 decay time is ~dur*0.55 regardless of pitch
    var t60 = dur * 0.5;
    var g = Math.pow(10, -3 / (t60 * f));   // loop gain per period
    var damp = 0.5 - 0.06 * (1 - bright) - Math.min(0.08, f / 20000);  // loss filter tilt
    var s = 0.5 + damp * 0; // two-point average weights
    var idx = 0, prevIn = 0, apX = 0, apY = 0;
    for (i = 0; i < len; i++) {
      var x = buf[idx];
      // two-point lowpass: y = g*(s*x + (1-s)*prev)
      var y = g * (s * x + (1 - s) * prevIn);
      prevIn = x;
      // allpass fractional delay
      var z = C * y + apX - C * apY;
      apX = y; apY = z;
      buf[idx] = z;
      out[i] = x;
      idx++; if (idx >= N) idx = 0;
    }
    // gentle fade-in (1 ms) and fade-out (last 80 ms)
    var fi = Math.floor(sr * 0.001), fo = Math.floor(sr * 0.08);
    for (i = 0; i < fi; i++) out[i] *= i / fi;
    for (i = 0; i < fo; i++) out[len - 1 - i] *= i / fo;
    var ab = ctx.createBuffer(1, len, sr);
    if (ab.copyToChannel) ab.copyToChannel(out, 0); else ab.getChannelData(0).set(out);
    cache[key] = ab;
    return ab;
  }

  /* play one string. opts: {dur, user, key (voice slot, e.g. string number), bright 0..1} */
  function noteOn(midi, vel, when, opts) {
    if (!ensure()) return null;
    opts = opts || {};
    vel = vel === undefined ? 0.8 : Math.max(0.05, Math.min(1, vel));
    var t = Math.max(ctx.currentTime, when || 0);
    var slot = opts.key !== undefined ? 's' + opts.key : midi;
    if (voices[slot]) release(voices[slot], t, 0.03);
    var bright = opts.bright !== undefined ? opts.bright : (vel > 0.85 ? 1 : vel > 0.55 ? 0.6 : 0.3);
    bright = Math.round(bright * 2) / 2;   // cache three timbres: 0, .5, 1
    var src = ctx.createBufferSource(); src.buffer = render(midi, bright);
    var g = ctx.createGain(); g.gain.value = 0;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * (0.3 + 0.7 * vel), t + 0.002);
    var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(g);
    if (pan) { pan.pan.value = Math.max(-0.35, Math.min(0.35, (midi - 57) / 60)); g.connect(pan); pan.connect(body); } else g.connect(body);
    src.start(t);
    var v = { midi: midi, slot: slot, src: src, g: g, start: t };
    voices[slot] = v; voiceOrder.push(v);
    if (voiceOrder.length > MAX_VOICES) { var old = voiceOrder.shift(); release(old, t, 0.05); }
    src.onended = function () { var i = voiceOrder.indexOf(v); if (i >= 0) voiceOrder.splice(i, 1); if (voices[slot] === v) delete voices[slot]; try { g.disconnect(); } catch (e) { } };
    sounding[midi] = Math.max(sounding[midi] || 0, t + (opts.dur || 1.5) + 0.3);
    if (!opts.user) { (onsets[midi] = onsets[midi] || []).push(t); if (onsets[midi].length > 8) onsets[midi].shift(); }
    if (opts.dur) release(v, t + opts.dur, 0.08, true);
    return v;
  }
  function release(v, t, tc, keepSlot) {
    try {
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setTargetAtTime(0, t, tc || 0.06);
      v.src.stop(t + (tc || 0.06) * 8);
    } catch (e) { }
    if (!keepSlot && voices[v.slot] === v) delete voices[v.slot];
  }
  function noteOff(midi, when) {
    if (!ctx) return;
    var v = voices[midi]; if (!v) return;
    release(v, Math.max(ctx.currentTime, when || 0), 0.09);
  }
  function allOff() {
    if (!ctx) return;
    var t = ctx.currentTime;
    Object.keys(voices).forEach(function (k) { release(voices[k], t, 0.02); });
    voices = {}; sounding = {}; onsets = {};
  }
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

  /* strum: notes = [{midi, s}] low->high (or midis). dir 'D' plays low->high, 'U' high->low. */
  function strum(notes, opts) {
    opts = opts || {};
    if (!ensure()) return;
    var t = Math.max(ctx.currentTime + 0.01, opts.when || 0);
    var list = notes.map(function (n) { return typeof n === 'number' ? { midi: n } : n; }).filter(function (n) { return n.midi != null; });
    if (opts.dir === 'U') list = list.slice().reverse().slice(0, Math.max(3, list.length - 2)); // up strums hit mostly treble strings
    var gap = opts.gap === undefined ? (opts.dir === 'U' ? 0.009 : 0.013) : opts.gap;
    var vel = opts.vel || (opts.dir === 'U' ? 0.6 : 0.78);
    list.forEach(function (n, i) {
      if (opts.mute) { muteHit(t + i * 0.004, n.midi); return; }
      noteOn(n.midi, vel * (1 - i * 0.02), t + i * gap, { dur: opts.dur, key: n.s !== undefined ? n.s : undefined });
    });
  }
  /* percussive muted string "chuck" */
  var noiseBuf = null;
  function muteHit(when, midi) {
    if (!ensure()) return;
    if (!noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 0.06); noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0), s = 17;
      for (var i = 0; i < len; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647 * 2 - 1) * Math.pow(1 - i / len, 3); }
    }
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = midi ? Math.min(2500, freq(midi) * 2) : 900; bp.Q.value = 1.4;
    var g = ctx.createGain(); g.gain.value = 0.35;
    src.connect(bp); bp.connect(g); g.connect(body);
    src.start(Math.max(ctx.currentTime, when || 0));
  }

  function click(when, accent, vol) {
    if (!ensure()) return;
    var t = Math.max(ctx.currentTime, when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = accent ? 2637 : 2093; // above the guitar range the mic listens to
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime((vol === undefined ? 0.5 : vol) * (accent ? 1 : 0.6), t + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(comp);
    o.start(t); o.stop(t + 0.06);
  }

  /* Metronome with lookahead scheduling. opts: bpm, beats, subdiv, accent, onBeat(beatIndex, when), onTick(i, when) */
  function Metronome(opts) {
    opts = opts || {};
    this.bpm = opts.bpm || 80; this.beats = opts.beats || 4; this.accent = opts.accent !== false;
    this.subdiv = opts.subdiv || 1; this.onBeat = opts.onBeat || null; this.volume = opts.volume === undefined ? 0.5 : opts.volume;
    this.silent = !!opts.silent; this.timer = null; this.running = false;
  }
  Metronome.prototype.start = function (startTime) {
    if (!ensure()) return;
    this.stop();
    this.running = true;
    this.next = startTime || ctx.currentTime + 0.06;
    this.t0 = this.next; this.count = 0;
    var self = this;
    var tick = function () {
      while (self.next < ctx.currentTime + 0.12) {
        var beatPos = self.count % (self.beats * self.subdiv);
        var isBeat = beatPos % self.subdiv === 0;
        if (!self.silent && (isBeat || self.subdiv > 1)) click(self.next, self.accent && beatPos === 0, isBeat ? self.volume : self.volume * 0.45);
        if (isBeat && self.onBeat) {
          var b = beatPos / self.subdiv, when = self.next;
          setTimeout(function (bb, ww) { return function () { if (self.running) self.onBeat(bb, ww); }; }(b, when), Math.max(0, (when - ctx.currentTime) * 1000));
        }
        self.next += 60 / self.bpm / self.subdiv;
        self.count++;
      }
    };
    tick();
    this.timer = setInterval(tick, 25);
  };
  Metronome.prototype.stop = function () { this.running = false; if (this.timer) clearInterval(this.timer); this.timer = null; };

  /* Play events [{t, d, midis:[] | notes:[{midi,s}], strum:'D'|'U', mute, vel}] at bpm; returns controller */
  function playEvents(events, bpm, opts) {
    opts = opts || {};
    if (!ensure()) return { stop: function () { } };
    var spb = 60 / (bpm || 90);
    var t0 = ctx.currentTime + (opts.delay || 0.1);
    var timers = [], stopped = false;
    events.forEach(function (ev, i) {
      var st = t0 + ev.t * spb, dur = Math.max(0.1, (ev.d || 1) * spb * 0.98);
      if (ev.strum || ev.mute) strum(ev.notes || ev.midis || [], { when: st, dir: ev.strum || 'D', mute: ev.mute, dur: ev.ring ? undefined : dur });
      else (ev.notes || (ev.midis || []).map(function (m) { return { midi: m }; })).forEach(function (n) {
        if (n.midi == null) { muteHit(st, 52); return; }
        noteOn(n.midi, ev.vel || 0.75, st, { dur: ev.ring ? undefined : dur, key: n.s });
      });
      if (opts.onEvent) {
        timers.push(setTimeout(function () { if (!stopped) opts.onEvent(ev, i, true); }, Math.max(0, (st - ctx.currentTime) * 1000)));
        timers.push(setTimeout(function () { if (!stopped) opts.onEvent(ev, i, false); }, Math.max(0, (st + dur - ctx.currentTime) * 1000)));
      }
    });
    var total = opts.totalBeats || events.reduce(function (mx, e) { return Math.max(mx, e.t + (e.d || 1)); }, 0);
    var endMs = (t0 + total * spb - ctx.currentTime) * 1000 + 150;
    timers.push(setTimeout(function () { if (!stopped && opts.onEnd) opts.onEnd(); }, endMs));
    return { stop: function () { stopped = true; timers.forEach(clearTimeout); allOff(); }, startTime: t0, duration: total * spb, spb: spb };
  }
  function playChord(midis, opts) {
    opts = opts || {};
    if (opts.arpeggio) {
      if (!ensure()) return;
      var t = ctx.currentTime + 0.03, gap = opts.gap || 0.16;
      midis.forEach(function (m, i) { noteOn(m, opts.vel || 0.7, t + i * gap, { dur: opts.dur || 1.6 }); });
      return;
    }
    strum(midis, { dir: 'D', vel: opts.vel, dur: opts.dur, gap: opts.gap });
  }
  function setVolume(v) { volume = v; if (master) master.gain.value = v; }

  PA.audio = {
    ensure: ensure, ctx: function () { return ctx; }, now: function () { return ctx ? ctx.currentTime : 0; },
    noteOn: noteOn, noteOff: noteOff, strum: strum, muteHit: muteHit,
    setSustain: function () { }, getSustain: function () { return false; },
    allOff: allOff, click: click, Metronome: Metronome, playEvents: playEvents, playChord: playChord,
    setVolume: setVolume, getVolume: function () { return volume; }, isSounding: isSounding, anySounding: anySounding
  };

  // unlock on first gesture (iPad Safari only starts audio from touchend/click; context can be suspended again)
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
