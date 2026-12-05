/* Keystone Guitar — UI helpers, shell, router, input panel, app download */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = (PA.ui = PA.ui || {});
  PA.views = PA.views || {};

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  ui.esc = esc;
  /* limited HTML for curriculum text: allow a few tags, escape everything else */
  ui.safeHTML = function (html, allowBlocks) {
    var allowed = allowBlocks ? 'p|b|i|em|strong|ul|ol|li|kbd|br|h4' : 'b|i|em|strong|kbd|br';
    var re = new RegExp('&lt;(\\/?)(' + allowed + ')\\s*\\/?&gt;', 'gi');
    return esc(html).replace(re, function (_, slash, tag) { return '<' + slash + tag.toLowerCase() + '>'; });
  };
  ui.$ = function (sel, root) { return (root || document).querySelector(sel); };
  ui.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  ui.el = function (html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
  ui.stars = function (n, max) {
    max = max || 3; var s = '';
    for (var i = 0; i < max; i++) s += i < n ? '★' : '<span class="off">★</span>';
    return '<span class="stars" aria-label="' + n + ' of ' + max + ' stars">' + s + '</span>';
  };

  /* icons: simple stroked SVGs */
  var IC = {
    learn: '<path d="M4 19V6a2 2 0 0 1 2-2h12v13H6a2 2 0 0 0-2 2Zm0 0a2 2 0 0 0 2 2h12"/><path d="M9 8h6"/>',
    songs: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    chords: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v10M13 4v10M18 4v10M8 14v6M13 14v6"/>',
    tools: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
    play: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M7 6v7M12 6v7M17 6v7"/>',
    tuner: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-6"/><circle cx="12" cy="17" r="1.6" fill="currentColor"/>',
    guitar: '<path d="M14.5 9.5 20 4M18 2l4 4M10.8 8.6a4 4 0 0 0-5.3.6l-.3.4a3 3 0 0 1-1.9.9 3.3 3.3 0 0 0-1.1 5.3l4.5 4.5a3.3 3.3 0 0 0 5.3-1.1 3 3 0 0 1 .9-1.9l.4-.3a4 4 0 0 0 .6-5.3"/><circle cx="9.5" cy="14.5" r="1.5"/>',
    fret: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 9h18M3 12h18M3 15h18M9 5v14M15 5v14"/>',
    ear: '<path d="M6 9a6 6 0 1 1 12 0c0 3-2 4-3 5.5S13 18 12 20a2.5 2.5 0 0 1-4-1"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.5-1.5 2-1.5 3.5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    playtri: '<path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor" stroke="none"/>',
    restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>',
    midi: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="11" r="1" fill="currentColor"/><circle cx="16" cy="11" r="1" fill="currentColor"/><circle cx="12" cy="8" r="1" fill="currentColor"/><circle cx="9.5" cy="15" r="1" fill="currentColor"/><circle cx="14.5" cy="15" r="1" fill="currentColor"/>',
    keys: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M7 14h10"/>',
    speaker: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    upload: '<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',
    download: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
    loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
    hint: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z"/>',
    check: '<path d="M5 12l5 5L20 7"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
    rec: '<circle cx="12" cy="12" r="7" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke="none"/>'
  };
  ui.icon = function (name, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
  };

  /* toast */
  var toastTimer = null;
  ui.toast = function (msg, ms) {
    var t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.style.display = 'none'; }, ms || 2600);
  };

  /* modal: returns {el, close} */
  ui.modal = function (html, opts) {
    opts = opts || {};
    var bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(bg);
    var closed = false;
    function close() { if (closed) return; closed = true; bg.remove(); document.removeEventListener('keydown', onKey); if (opts.onClose) opts.onClose(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    bg.addEventListener('click', function (e) { if (e.target === bg && !opts.sticky) close(); });
    ui.$$('[data-close]', bg).forEach(function (b) { b.addEventListener('click', close); });
    var first = bg.querySelector('button, input, select');
    if (first) setTimeout(function () { try { first.focus(); } catch (e) { } }, 30);
    return { el: bg.firstChild, close: close };
  };

  /* ---------- download the app (own HTML) ---------- */
  var dlCap = null, dlChecked = false;
  function getOwnSource() {
    return fetch('./index.html', { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('no file');
      return r.text();
    }).then(function (t) {
      if (t.indexOf('Keystone Guitar') < 0) throw new Error('wrong file');
      return t;
    }).catch(function () {
      return ui.pristineSource || ('<!DOCTYPE html>\n' + document.documentElement.outerHTML);
    });
  }
  ui.canDownload = function () {
    if (dlChecked) return Promise.resolve(!!dlCap);
    dlChecked = true;
    var use = window.claude && window.claude.use;
    if (!use) return Promise.resolve(false);
    return Promise.race([
      Promise.resolve(use('downloads')).catch(function () { return null; }),
      new Promise(function (r) { setTimeout(function () { r(null); }, 6000); })
    ]).then(function (d) { dlCap = d; return !!d; });
  };
  ui.downloadApp = function () {
    return ui.canDownload().then(function (ok) {
      if (!ok) { ui.toast('Downloading is not available here.'); return false; }
      return getOwnSource().then(function (src) {
        return dlCap.save({ filename: 'keystone-guitar.html', data: src });
      }).then(function () {
        ui.toast('Saved. Open keystone-guitar.html in Chrome, Edge or Safari to use your microphone.', 6000);
        return true;
      }).catch(function (e) {
        ui.toast('The download was cancelled or blocked.');
        return false;
      });
    });
  };
  ui.downloadHelpHTML = function () {
    return '<div class="callout warn"><p><b>Why the download?</b> This page runs inside a protected frame that blocks the microphone. ' +
      'The downloaded file is the same app. Open it in Chrome or Edge (double-click it, or drag it into a browser window) and allow the microphone when asked. Your progress there is stored separately.</p>' +
      '<div class="row"><button class="btn primary" data-dl>' + ui.icon('download') + 'Download the app</button></div></div>';
  };
  ui.bindDownload = function (root) {
    ui.$$('[data-dl]', root).forEach(function (b) {
      ui.canDownload().then(function (ok) {
        if (!ok) {
          b.disabled = true;
          b.title = 'Downloads are not available in this view';
          var p = document.createElement('p'); p.className = 'small muted';
          p.textContent = 'Downloads are not offered in this view. Ask Claude for the keystone-guitar.html file, or open this page on claude.ai in a browser.';
          b.parentNode.appendChild(p);
        }
      });
      b.addEventListener('click', function () { ui.downloadApp(); });
    });
  };

  /* ---------- input panel ---------- */
  ui.openInputPanel = function () {
    var m = ui.modal(
      '<h2>Let the app hear your guitar</h2>' +
      '<p class="muted">Keystone listens through your microphone to check every note and chord you play. Nothing is recorded or sent anywhere.</p>' +
      '<div class="grid" style="margin:14px 0">' +
      '<div class="card"><div class="row" style="justify-content:space-between"><b>' + ui.icon('mic') + ' Microphone</b><span id="ipMicState" class="pill"></span></div>' +
      '<p class="small muted" style="margin-top:6px">Sit about an arm\'s length from your phone, tablet or laptop, in a quiet room. Acoustic and electric guitars (through an amp) both work. Tune up first in the Tuner.</p>' +
      '<div class="row"><button class="btn primary" id="ipMic">Turn on microphone</button><div class="meter" style="width:120px"><i id="ipMeter"></i></div><span id="ipPitch" class="small"></span></div>' +
      '<p class="small" id="ipMicMsg"></p></div>' +
      '<div class="card"><b>' + ui.icon('fret') + ' Touch screen</b>' +
      '<p class="small muted" style="margin:6px 0 0">Always on. Tap the on-screen fretboard to hear and answer. Without the microphone, you can still follow every lesson and mark exercises yourself.</p></div>' +
      '<details class="card"><summary><b>' + ui.icon('midi') + ' MIDI guitar or controller</b> <span id="ipMidiState" class="pill"></span></summary>' +
      '<p class="small muted" style="margin-top:6px">For MIDI guitar pickups and controllers. Works in Chrome and Edge.</p>' +
      '<div class="row"><button class="btn" id="ipMidi">Connect MIDI</button></div><p class="small" id="ipMidiMsg"></p></details>' +
      '</div><div id="ipDl"></div><div class="row" style="justify-content:flex-end"><button class="btn" data-close>Done</button></div>'
    );
    var el = m.el;
    function paint() {
      var s = PA.input.state;
      ui.$('#ipMicState', el).textContent = { off: 'Off', asking: 'Waiting…', on: 'Listening', denied: 'Blocked', unsupported: 'Not available' }[s.mic.status] || s.mic.status;
      ui.$('#ipMic', el).textContent = s.mic.status === 'on' ? 'Turn off microphone' : 'Turn on microphone';
      ui.$('#ipMicMsg', el).textContent = s.mic.message || '';
      ui.$('#ipMidiState', el).textContent = { off: 'Off', asking: 'Waiting…', on: 'Connected', none: 'No device', denied: 'Blocked', unsupported: 'Not available' }[s.midi.status] || s.midi.status;
      ui.$('#ipMidi', el).textContent = s.midi.status === 'on' || s.midi.status === 'none' ? 'Disconnect MIDI' : 'Connect MIDI';
      ui.$('#ipMidiMsg', el).textContent = s.midi.message || '';
      var blocked = (s.mic.status === 'denied' || s.mic.status === 'unsupported') && PA.input.inFrame();
      var dl = ui.$('#ipDl', el);
      if (blocked && !dl.innerHTML) { dl.innerHTML = ui.downloadHelpHTML(); ui.bindDownload(dl); }
    }
    ui.$('#ipMic', el).addEventListener('click', function () {
      if (PA.input.state.mic.status === 'on') PA.input.stopMic(); else PA.input.startMic();
    });
    ui.$('#ipMidi', el).addEventListener('click', function () {
      var s = PA.input.state.midi.status;
      if (s === 'on' || s === 'none') PA.input.stopMidi(); else PA.input.startMidi();
    });
    var off1 = PA.input.onStatus(paint);
    var off2 = PA.input.onLevel(function (rms, mm) {
      var mt = ui.$('#ipMeter', el); if (mt) mt.style.width = Math.min(100, rms * 300) + '%';
      var pp = ui.$('#ipPitch', el); if (pp) pp.textContent = mm ? 'Hearing ' + PA.theory.midiToName(mm) : '';
    });
    paint();
    var obs = new MutationObserver(function () { if (!document.body.contains(el)) { off1(); off2(); obs.disconnect(); } });
    obs.observe(document.body, { childList: true });
  };
  /* ask for the mic once, from a button press, if it is off */
  ui.ensureMic = function () {
    var st = PA.input.state.mic.status;
    if (st === 'on') return Promise.resolve(true);
    return PA.input.startMic().then(function (ok) { if (!ok) ui.openInputPanel(); return ok; });
  };

  function inputChipHTML() {
    var s = PA.input.state;
    var live = s.mic.status === 'on' || s.midi.status === 'on';
    var label = s.mic.status === 'on' ? 'Listening' : s.midi.status === 'on' ? 'MIDI on' : 'Turn on mic';
    var ic = s.mic.status === 'on' ? 'mic' : s.midi.status === 'on' ? 'midi' : 'mic';
    return '<button class="inchip' + (live ? ' live' : '') + '" id="inchip" aria-label="Input: ' + label + '">' + ui.icon(ic, 18) + '<span class="dot"></span><span>' + label + '</span>' +
      (s.mic.status === 'on' ? '<span class="meter"><i id="chipMeter"></i></span>' : '') + '</button>';
  }

  /* ---------- shell + router ---------- */
  var NAV = [
    { id: 'home', label: 'Learn', icon: 'learn' }, { id: 'songs', label: 'Songs', icon: 'songs' },
    { id: 'chords', label: 'Chords', icon: 'chords' }, { id: 'tuner', label: 'Tuner', icon: 'tuner' },
    { id: 'tools', label: 'Practice tools', short: 'Tools', icon: 'tools' }, { id: 'settings', label: 'Settings', short: 'Settings', icon: 'settings' }
  ];
  var current = null, currentName = null;
  ui.state = {};  // transient app state (lesson id, song id ...)

  function shellHTML() {
    var nav = NAV.map(function (n) { return '<a href="#' + n.id + '" data-nav="' + n.id + '">' + ui.icon(n.icon) + '<span>' + n.label + '</span></a>'; }).join('');
    var tab = NAV.map(function (n) { return '<a href="#' + n.id + '" data-nav="' + n.id + '">' + ui.icon(n.icon) + '<span>' + (n.short || n.label) + '</span></a>'; }).join('');
    return '<div class="app">' +
      '<aside class="rail"><div class="brand">' + logo() + '<span>Keystone<br>Guitar</span></div><nav class="nav">' + nav + '</nav><div class="spacer"></div>' +
      '<div class="railnote">Free forever. Your progress stays on this device.</div></aside>' +
      '<div class="main" id="main"><header class="top" id="top"></header><div id="view"></div></div>' +
      '<nav class="tabbar">' + tab + '</nav></div>';
  }
  function logo() {
    return '<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="9" fill="#e2701c"/>' +
      '<path d="M7 27 17 17" stroke="#2a1d17" stroke-width="4.5" stroke-linecap="round"/><circle cx="11.5" cy="22.5" r="6.2" fill="#fff6ea"/><circle cx="11.5" cy="22.5" r="2" fill="#2a1d17"/>' +
      '<path d="M16 18 25.5 8.5" stroke="#fff6ea" stroke-width="2.6" stroke-linecap="round"/><rect x="23" y="4" width="7" height="7" rx="2" transform="rotate(45 26.5 7.5)" fill="#fff6ea"/></svg>';
  }
  ui.logo = logo;
  ui.setTop = function (html) {
    var top = document.getElementById('top');
    top.innerHTML = html + '<span class="grow"></span>' + inputChipHTML();
    var chip = document.getElementById('inchip');
    if (chip) chip.addEventListener('click', ui.openInputPanel);
  };
  function refreshChip() {
    var chip = document.getElementById('inchip');
    if (!chip) return;
    var n = ui.el(inputChipHTML());
    chip.replaceWith(n);
    n.addEventListener('click', ui.openInputPanel);
  }

  ui.go = function (name, params) {
    if (params) Object.keys(params).forEach(function (k) { ui.state[k] = params[k]; });
    if (location.hash === '#' + name) route(); else location.hash = name;
  };
  function route() {
    var name = (location.hash || '').replace('#', '') || 'home';
    if (!PA.views[name]) name = PA.views.home ? 'home' : Object.keys(PA.views)[0];
    if (current && current.leave) { try { current.leave(); } catch (e) { console.error(e); } }
    if (PA.audio) PA.audio.allOff();
    if (PA.input) PA.input.setDemoPlaying(false);
    var v = PA.views[name];
    current = v; currentName = name;
    document.body.classList.toggle('focus', !!v.focus);
    ui.$$('[data-nav]').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-nav') === name || (name === 'lesson' && a.getAttribute('data-nav') === 'home') || (name === 'practice' && a.getAttribute('data-nav') === 'songs') || (name === 'play' && a.getAttribute('data-nav') === 'tools')); });
    var viewEl = document.getElementById('view');
    viewEl.className = v.full ? 'full' : 'view';
    viewEl.style.height = v.full ? '100%' : '';
    document.getElementById('top').style.display = v.full ? 'none' : '';
    viewEl.innerHTML = '';
    document.getElementById('main').scrollTop = 0;
    try { v.render(viewEl); } catch (e) { console.error(e); viewEl.innerHTML = '<div class="callout warn">Something went wrong showing this page. ' + esc(e.message) + '</div>'; }
  }
  ui.currentView = function () { return currentName; };

  ui.start = function () {
    document.body.innerHTML = shellHTML();
    window.addEventListener('hashchange', route);
    PA.input.onStatus(refreshChip);
    PA.input.onLevel(function (rms) { var m = document.getElementById('chipMeter'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; });
    if (PA.audio) PA.audio.setVolume(PA.store.settings().volume);
    route();
  };
})();
