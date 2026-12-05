/* Keystone Guitar — free play, settings, boot */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  /* ---------------- FREE PLAY: fretboard + what the mic hears ---------------- */
  PA.views.play = {
    render: function (el) {
      ui.setTop('<a class="btn ghost icon" href="#tools" aria-label="Back to tools">' + ui.icon('back') + '</a><h1>Free play</h1>');
      var self = this;
      el.innerHTML = '<p class="muted">Play anything. The fretboard lights up every note the app hears, and names the chord you strum. You can also tap the fretboard to hear notes.</p>' +
        '<div class="row" style="margin:12px 0"><div class="seg" id="fpr"><button data-v="0">Frets 0–12</button><button data-v="12">12–24</button></div><span class="grow"></span><span class="listen"><span id="fpmic"></span><span class="meter"><i id="fpm"></i></span></span></div>' +
        '<div id="fpfb"></div>' +
        '<div class="grid g2" style="margin-top:16px"><div class="card"><span class="small muted">Last notes</span><div class="held" id="fpn">–</div></div><div class="card"><span class="small muted">Chord</span><div class="held" id="fpc">–</div></div></div>';
      var fb = new PA.Fretboard(el.querySelector('#fpfb'), { from: 0, to: 12 });
      var seg = el.querySelector('#fpr');
      function paintSeg(v) { Array.prototype.forEach.call(seg.children, function (b) { b.classList.toggle('on', b.getAttribute('data-v') === String(v)); }); }
      paintSeg(0);
      Array.prototype.forEach.call(seg.children, function (b) { b.addEventListener('click', function () { var v = +b.getAttribute('data-v'); fb.setRange(v, v + 12); paintSeg(v); }); });
      var recent = [];
      function show(m, pos) {
        recent.push(m); if (recent.length > 6) recent.shift();
        el.querySelector('#fpn').textContent = recent.slice(-4).map(function (x) { return PA.theory.midiToName(x); }).join(' ');
        if (pos) { fb.flash(pos.s, pos.f, 'demo', 700); return; }
        PA.guitar.positionsOf(m, { from: fb.from, to: fb.to }).forEach(function (p) { fb.flash(p.s, p.f, 'demo', 700); });
      }
      this.offs = [PA.input.subscribe(function (e) { if (e.type === 'on') show(e.midi, e.pos); })];
      var lastChordAt = 0;
      this.offs.push(PA.input.onFrame(function (fr) {
        if (!fr || !fr.chroma) return;
        var now = Date.now(); if (now - lastChordAt < 250) return; lastChordAt = now;
        if (fr.rms < 0.01) return;
        var pcs = [], c = fr.chroma, mx = 0, i;
        for (i = 0; i < 12; i++) mx = Math.max(mx, c[i]);
        if (mx <= 0) return;
        for (i = 0; i < 12; i++) if (c[i] > mx * 0.45) pcs.push(60 + i);
        if (pcs.length < 3 || pcs.length > 5) return;
        var name = PA.theory.detectChord(pcs);
        if (name && name[0]) el.querySelector('#fpc').textContent = name[0].name;
      }));
      function paintMic() {
        var on = PA.input.state.mic.status === 'on';
        el.querySelector('#fpmic').innerHTML = on ? 'Listening' : '<button class="btn small" id="fpon">' + ui.icon('mic') + 'Turn on mic</button>';
        var b = el.querySelector('#fpon'); if (b) b.addEventListener('click', function () { ui.ensureMic(); });
      }
      paintMic();
      this.offs.push(PA.input.onStatus(paintMic));
      this.offs.push(PA.input.onLevel(function (rms) { var m = el.querySelector('#fpm'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; }));
    },
    leave: function () { (this.offs || []).forEach(function (f) { f(); }); }
  };

  PA.views.settings = {
    render: function (el) {
      ui.setTop('<h1>Settings</h1>');
      var s = PA.store.settings();
      el.innerHTML = '<h2>Listening</h2>' +
        '<div class="setrow"><div><b>Microphone</b><p>Lets the app hear your guitar. Sit about an arm\'s length from the device. Headphones help when the app plays along.</p></div><div class="grid" style="gap:8px"><div class="row"><button class="btn primary" id="smic"></button><div class="meter" style="width:140px;height:10px"><i id="smeter"></i></div><span class="small" id="spitch"></span></div><p class="small" id="smicmsg"></p></div></div>' +
        '<div class="setrow"><div><b>Microphone sensitivity</b><p>Raise it if soft notes are missed; lower it if the app hears notes you did not play.</p></div><input type="range" id="ssens" min="0" max="100" value="' + Math.round((s.micSensitivity || 0.5) * 100) + '" aria-label="Microphone sensitivity"></div>' +
        '<div class="setrow"><div><b>Reference pitch</b><p>Almost everyone tunes to A = 440 Hz. Change it only to match a piano or a recording that is tuned differently.</p></div><div class="row"><input type="number" id="stune" min="415" max="466" step="1" value="' + (s.tuning || 440) + '" style="width:110px" aria-label="A4 tuning in hertz"><span class="muted">Hz for A4</span></div></div>' +
        '<div class="setrow"><div><b>Accept the right note in any octave</b><p>Helpful with the microphone, which sometimes confuses octaves.</p></div><div class="seg" id="soct"><button data-v="mic">With mic</button><button data-v="always">Always</button><button data-v="never">Never</button></div></div>' +
        '<div class="setrow"><div><b>MIDI guitar or controller</b><p>Optional. Connect with USB. Works in Chrome and Edge.</p></div><div class="grid" style="gap:8px"><div class="row"><button class="btn" id="smidi"></button><select id="smdev" aria-label="MIDI device"></select></div><p class="small" id="smidimsg"></p></div></div>' +
        '<div id="sdl"></div>' +
        '<h2 style="margin-top:28px">Sound and display</h2>' +
        '<div class="setrow"><div><b>Volume</b></div><input type="range" id="svol" min="0" max="100" value="' + Math.round((s.volume || 0.8) * 100) + '" aria-label="Volume"></div>' +
        '<div class="setrow"><div><b>Guitar tuning</b><p>Used by the tuner and the fretboard. Lessons and songs say when they need a different tuning.</p></div><select id="stun" aria-label="Guitar tuning">' + Object.keys(PA.guitar.TUNINGS).map(function (k) { return '<option value="' + k + '">' + ui.esc(PA.guitar.TUNINGS[k].name) + '</option>'; }).join('') + '</select></div>' +
        '<div class="setrow"><div><b>Left-handed</b><p>Flips the fretboard so it looks like your guitar.</p></div><div class="seg" id="slh"><button data-v="off">Right-handed</button><button data-v="on">Left-handed</button></div></div>' +
        '<div class="setrow"><div><b>Note names on the fretboard</b></div><div class="seg" id="slab"><button data-v="names">Show</button><button data-v="none">Hide</button></div></div>' +
        '<div class="setrow"><div><b>Tab shows</b></div><div class="seg" id="stabn"><button data-v="off">Fret numbers</button><button data-v="on">Note names</button></div></div>' +
        '<div class="setrow"><div><b>Daily goal</b></div><div class="seg" id="sgoal"><button data-v="5">5 min</button><button data-v="15">15 min</button><button data-v="30">30 min</button><button data-v="60">60 min</button></div></div>' +
        '<h2 style="margin-top:28px">Your progress</h2>' +
        '<div class="setrow"><div><b>Back up or move your progress</b><p>Copy this text and keep it somewhere safe, or paste a backup to restore it.</p></div><div class="grid" style="gap:8px"><textarea id="sjson" aria-label="Progress backup text"></textarea><div class="row"><button class="btn" id="scopy">Copy</button><button class="btn" id="sload">Restore from text</button></div></div></div>' +
        '<div class="setrow"><div><b>Start over</b><p>Erases all lessons, stars and XP on this device.</p></div><div><button class="btn" id="sreset" style="color:var(--bad);border-color:var(--bad)">Reset progress</button></div></div>' +
        '<p class="small muted" style="margin-top:24px">Keystone Guitar is free and keeps everything on your device. The microphone sound is analysed on your device and never recorded or sent anywhere. Built-in songs are traditional tunes, public-domain classics and original pieces.</p>';
      function seg(sel, get, set) {
        var sg = el.querySelector(sel);
        function paint() { Array.prototype.forEach.call(sg.children, function (b) { b.classList.toggle('on', b.getAttribute('data-v') === String(get())); }); }
        Array.prototype.forEach.call(sg.children, function (b) { b.addEventListener('click', function () { set(b.getAttribute('data-v')); paint(); }); });
        paint();
      }
      seg('#soct', function () { return s.anyOctave || 'mic'; }, function (v) { PA.store.setSetting('anyOctave', v); });
      seg('#slab', function () { return s.labels || 'names'; }, function (v) { PA.store.setSetting('labels', v); });
      seg('#slh', function () { return s.leftHanded ? 'on' : 'off'; }, function (v) { PA.store.setSetting('leftHanded', v === 'on'); });
      seg('#stabn', function () { return s.tabNames ? 'on' : 'off'; }, function (v) { PA.store.setSetting('tabNames', v === 'on'); });
      var stun = el.querySelector('#stun'); stun.value = s.tuningId || 'standard';
      stun.addEventListener('change', function () { PA.store.setSetting('tuningId', stun.value); });
      seg('#sgoal', function () { return s.dailyGoal || 15; }, function (v) { PA.store.setSetting('dailyGoal', +v); });
      el.querySelector('#ssens').addEventListener('input', function (e) { var v = e.target.value / 100; PA.store.setSetting('micSensitivity', v); var l = PA.input.micListener(); if (l) l.setSensitivity(v); });
      el.querySelector('#stune').addEventListener('change', function (e) { var v = Math.max(415, Math.min(466, +e.target.value || 440)); PA.store.setSetting('tuning', v); var l = PA.input.micListener(); if (l) l.setTuning(v); });
      el.querySelector('#svol').addEventListener('input', function (e) { var v = e.target.value / 100; PA.store.setSetting('volume', v); PA.audio.setVolume(v); });
      function paintInput() {
        var st = PA.input.state;
        el.querySelector('#smic').textContent = st.mic.status === 'on' ? 'Turn off microphone' : 'Turn on microphone';
        el.querySelector('#smicmsg').textContent = st.mic.message || '';
        el.querySelector('#smidi').textContent = st.midi.status === 'on' || st.midi.status === 'none' ? 'Disconnect MIDI' : 'Connect MIDI';
        el.querySelector('#smidimsg').textContent = st.midi.message || '';
        var dev = el.querySelector('#smdev');
        dev.innerHTML = '<option value="all">All devices</option>' + st.midi.devices.map(function (d) { return '<option value="' + ui.esc(d.id) + '">' + ui.esc(d.name) + '</option>'; }).join('');
        dev.value = s.midiDevice || 'all';
        dev.style.display = st.midi.devices.length > 1 ? '' : 'none';
        var blocked = (st.mic.status === 'denied' || st.mic.status === 'unsupported' || st.midi.status === 'denied') && PA.input.inFrame();
        var dl = el.querySelector('#sdl');
        if (blocked && !dl.innerHTML) { dl.innerHTML = ui.downloadHelpHTML(); ui.bindDownload(dl); }
      }
      el.querySelector('#smic').addEventListener('click', function () { if (PA.input.state.mic.status === 'on') PA.input.stopMic(); else PA.input.startMic(); });
      el.querySelector('#smidi').addEventListener('click', function () { var st = PA.input.state.midi.status; if (st === 'on' || st === 'none') PA.input.stopMidi(); else PA.input.startMidi(); });
      el.querySelector('#smdev').addEventListener('change', function (e) { PA.store.setSetting('midiDevice', e.target.value); });
      this.offs = [PA.input.onStatus(paintInput), PA.input.onLevel(function (rms, m) {
        var mt = el.querySelector('#smeter'); if (mt) mt.style.width = Math.min(100, rms * 300) + '%';
        var p = el.querySelector('#spitch'); if (p) p.textContent = m ? 'Hearing ' + PA.theory.midiToName(m) : '';
      })];
      paintInput();
      var ta = el.querySelector('#sjson');
      ta.value = PA.store.exportJSON();
      el.querySelector('#scopy').addEventListener('click', function () {
        ta.select();
        var p = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(ta.value) : Promise.reject();
        p.then(function () { ui.toast('Progress copied'); }).catch(function () { try { document.execCommand('copy'); ui.toast('Progress copied'); } catch (e) { ui.toast('Select the text and copy it'); } });
      });
      el.querySelector('#sload').addEventListener('click', function () {
        try { PA.store.importJSON(ta.value); ui.toast('Progress restored'); } catch (e) { ui.toast(e.message || 'That text could not be read'); }
      });
      el.querySelector('#sreset').addEventListener('click', function () {
        var m = ui.modal('<h2>Reset all progress?</h2><p class="muted">This erases your lessons, stars, XP and streak on this device. Imported songs stay.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-close>Cancel</button><button class="btn primary" id="rsyes">Reset</button></div>');
        m.el.querySelector('#rsyes').addEventListener('click', function () { PA.store.reset(); m.close(); ui.toast('Progress reset'); ui.go('settings'); });
      });
    },
    leave: function () { (this.offs || []).forEach(function (f) { f(); }); }
  };

  /* ---------------- boot ---------------- */
  // keep an untouched copy of the page (all scripts are parsed by now) for "Download the app"
  try { ui.pristineSource = '<!DOCTYPE html>\n' + document.documentElement.outerHTML.replace(/<p style="font:600[^<]*<\/p>/, '<p style="font:600 18px/1.4 system-ui,sans-serif;padding:24px">Keystone Guitar is loading…</p>'); } catch (e) { }
  function boot() {
    try { ui.start(); } catch (e) { console.error(e); document.body.innerHTML = '<p style="padding:20px">Keystone Guitar could not start: ' + ui.esc(e.message) + '</p>'; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
