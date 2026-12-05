/* Keystone Guitar — input bus: on-screen fretboard, computer keyboard, MIDI, microphone */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var subs = [];
  var held = {};            // midi -> source
  var statusSubs = [];
  var state = {
    midi: { status: 'off', devices: [], message: '' },   // off | asking | on | unsupported | denied | none
    mic: { status: 'off', message: '', level: 0, pitch: null },
    qwertyOctave: 4,
    lastSource: 'screen'
  };
  var midiAccess = null, listener = null, demoMute = false;
  var activity = 0;  // last activity timestamp (for practice minutes)

  function emitStatus() { statusSubs.forEach(function (f) { try { f(state); } catch (e) { console.error(e); } }); }
  function dispatch(evt) {
    activity = Date.now();
    subs.slice().forEach(function (f) { try { f(evt); } catch (e) { console.error(e); } });
  }
  function settings() { return PA.store ? PA.store.settings() : {}; }

  function noteOn(midi, vel, source, pos) {
    source = source || 'screen';
    vel = vel === undefined ? 0.8 : vel;
    if (midi < 24 || midi > 100) return;
    if (source === 'mic') {
      // ignore what the app itself is playing (speaker echo)
      if (demoMute || (PA.audio && PA.audio.isSounding(midi))) return;
    }
    if (held[midi]) noteOff(midi, held[midi]);
    held[midi] = source;
    state.lastSource = source;
    var playSound = source === 'screen' || (source === 'midi' && settings().midiSound !== false);
    if (playSound && PA.audio) PA.audio.noteOn(midi, vel, 0, { user: true });
    dispatch({ type: 'on', midi: midi, vel: vel, source: source, pos: pos || null });
  }
  function noteOff(midi, source) {
    if (!held[midi]) return;
    var src = held[midi];
    delete held[midi];
    if (src !== 'mic' && PA.audio) PA.audio.noteOff(midi);
    dispatch({ type: 'off', midi: midi, source: source || src });
  }
  function releaseAll(source) {
    Object.keys(held).forEach(function (m) { if (!source || held[m] === source) noteOff(+m); });
  }

  /* (no computer-keyboard note input on guitar) */
  var QWERTY = {};

  /* ---------- MIDI ---------- */
  function midiSupported() { return typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess; }
  function refreshDevices() {
    var list = [];
    if (midiAccess) midiAccess.inputs.forEach(function (inp) { list.push({ id: inp.id, name: inp.name || 'MIDI device', state: inp.state }); });
    state.midi.devices = list;
    if (state.midi.status === 'on' || state.midi.status === 'none') state.midi.status = list.length ? 'on' : 'none';
    state.midi.message = list.length ? list.map(function (d) { return d.name; }).join(', ') : 'No MIDI keyboard found. Plug one in with USB and it will appear here.';
    midiAccess && midiAccess.inputs.forEach(function (inp) { inp.onmidimessage = onMidiMessage; });
    emitStatus();
  }
  function onMidiMessage(msg) {
    var dev = settings().midiDevice;
    if (dev && dev !== 'all' && msg.target && msg.target.id !== dev) return;
    var d = msg.data, cmd = d[0] & 0xf0;
    if (cmd === 0x90 && d[2] > 0) noteOn(d[1], Math.pow(d[2] / 127, 0.7), 'midi');
    else if (cmd === 0x80 || (cmd === 0x90 && d[2] === 0)) noteOff(d[1], 'midi');
    else if (cmd === 0xb0 && d[1] === 64) {
      var on = d[2] >= 64;
      if (PA.audio && settings().midiSound !== false) PA.audio.setSustain(on);
      dispatch({ type: 'pedal', on: on, source: 'midi' });
    }
  }
  function startMidi() {
    if (!midiSupported()) {
      state.midi.status = 'unsupported';
      state.midi.message = 'This browser has no Web MIDI. Use Chrome or Edge on a computer or Android, or connect through the microphone instead.';
      emitStatus();
      return Promise.resolve(false);
    }
    state.midi.status = 'asking'; state.midi.message = 'Asking for MIDI access…'; emitStatus();
    return navigator.requestMIDIAccess({ sysex: false }).then(function (acc) {
      midiAccess = acc;
      state.midi.status = 'on';
      acc.onstatechange = refreshDevices;
      refreshDevices();
      return true;
    }).catch(function (err) {
      state.midi.status = 'denied';
      state.midi.message = blockedMessage('MIDI', err);
      emitStatus();
      return false;
    });
  }
  function stopMidi() {
    if (midiAccess) midiAccess.inputs.forEach(function (inp) { inp.onmidimessage = null; });
    midiAccess = null; releaseAll('midi');
    state.midi.status = 'off'; state.midi.message = ''; emitStatus();
  }

  function inFrame() { try { return window.self !== window.top; } catch (e) { return true; } }
  function blockedMessage(what, err) {
    var name = err && err.name;
    if (inFrame()) return 'This page is running inside a protected frame that does not allow ' + what + ' access. Download the app and open the file in Chrome or Edge, and ' + what + ' will work there.';
    if (name === 'NotAllowedError' || name === 'SecurityError') return what + ' access was blocked. Allow it in your browser’s site settings (the icon left of the address bar), then try again.';
    if (name === 'NotFoundError') return 'No microphone was found. Check that one is connected.';
    return (err && err.message) || (what + ' is not available here.');
  }

  /* ---------- Microphone ---------- */
  function startMic() {
    if (!PA.PitchListener) {
      state.mic.status = 'unsupported'; state.mic.message = 'Microphone listening is not available in this build.'; emitStatus();
      return Promise.resolve(false);
    }
    if (PA.PitchListener.isSupported && !PA.PitchListener.isSupported()) {
      state.mic.status = 'unsupported';
      state.mic.message = inFrame() ? blockedMessage('microphone') : 'This browser cannot use the microphone here. Try Chrome, Edge, Safari or Firefox over https or as a downloaded file.';
      emitStatus();
      return Promise.resolve(false);
    }
    if (listener && listener.running) return Promise.resolve(true);
    state.mic.status = 'asking'; state.mic.message = 'Asking for the microphone…'; emitStatus();
    var s = settings();
    listener = new PA.PitchListener({
      onNoteOn: function (m, v) { noteOn(m, v, 'mic'); },
      onNoteOff: function (m) { if (held[m] === 'mic') noteOff(m, 'mic'); },
      onLevel: function (rms, m) { state.mic.level = rms; state.mic.pitch = m; levelSubs.forEach(function (f) { f(rms, m); }); },
      onStatus: function (txt) { state.mic.message = txt; emitStatus(); }
    });
    syncStreams();
    try {
      listener.setSensitivity(s.micSensitivity === undefined ? 0.5 : s.micSensitivity);
      listener.setPolyphonic(s.micPoly !== false);
      listener.setTuning(s.tuning || 440);
    } catch (e) { }
    var ac = PA.audio ? PA.audio.ensure() : undefined;
    return Promise.resolve().then(function () { return listener.start(ac); }).then(function () {
      state.mic.status = 'on'; state.mic.message = 'Listening. Play a note on your guitar.'; emitStatus();
      return true;
    }).catch(function (err) {
      state.mic.status = 'denied'; state.mic.message = blockedMessage('microphone', err);
      listener = null; emitStatus();
      return false;
    });
  }
  function stopMic() {
    if (listener) { try { listener.stop(); } catch (e) { } }
    listener = null; releaseAll('mic');
    state.mic.status = 'off'; state.mic.message = ''; state.mic.level = 0; emitStatus();
  }
  var levelSubs = [];
  /* optional streams: tuner pitch (~30/s) and chord/strum frames; only computed while subscribed */
  var pitchSubs = [], frameSubs = [];
  function syncStreams() {
    if (!listener || !listener.cb) return;
    listener.cb.onPitch = pitchSubs.length ? function (p) { pitchSubs.slice().forEach(function (f) { try { f(p); } catch (e) { console.error(e); } }); } : null;
    listener.cb.onFrame = frameSubs.length ? function (fr) { frameSubs.slice().forEach(function (f) { try { f(fr); } catch (e) { console.error(e); } }); } : null;
  }
  function sub(list, f) { list.push(f); syncStreams(); return function () { var i = list.indexOf(f); if (i >= 0) list.splice(i, 1); syncStreams(); }; }

  /* is played note acceptable for expected note? */
  function matches(expected, played, source) {
    if (expected === played) return true;
    var mode = settings().anyOctave || 'mic';
    var tolerant = mode === 'always' || (mode === 'mic' && (source || state.lastSource) === 'mic');
    return tolerant && ((expected - played) % 12 === 0);
  }

  // practice-time tracker: count a minute when there was input activity in it
  var minuteTick = 0;
  setInterval(function () {
    if (Date.now() - activity < 30000) {
      minuteTick += 0.25;
      if (minuteTick >= 1 && PA.store) { PA.store.addMinutes(minuteTick); minuteTick = 0; }
    }
  }, 15000);

  PA.input = {
    noteOn: noteOn, noteOff: noteOff, releaseAll: releaseAll,
    subscribe: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; },
    onStatus: function (f) { statusSubs.push(f); return function () { statusSubs = statusSubs.filter(function (x) { return x !== f; }); }; },
    onLevel: function (f) { levelSubs.push(f); return function () { levelSubs = levelSubs.filter(function (x) { return x !== f; }); }; },
    held: function () { return Object.keys(held).map(Number).sort(function (a, b) { return a - b; }); },
    isHeld: function (m) { return !!held[m]; },
    state: state,
    startMidi: startMidi, stopMidi: stopMidi, midiSupported: midiSupported,
    startMic: startMic, stopMic: stopMic,
    micListener: function () { return listener; },
    micOn: function () { return !!(listener && listener.running); },
    onPitch: function (f) { return sub(pitchSubs, f); },
    onFrame: function (f) { return sub(frameSubs, f); },
    chordState: function (expected, opts) { return listener && listener.running ? listener.chordState(expected, opts) : null; },
    setDemoPlaying: function (on) { demoMute = !!on; if (listener && listener.setMuted) listener.setMuted(!!on); },
    matches: matches, inFrame: inFrame,
    qwertyMap: QWERTY
  };
})();
