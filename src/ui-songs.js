/* Keystone Guitar — song library, imports (MIDI / MusicXML / tab / chord sheets / audio), local song storage */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  /* ---------- IndexedDB song store (falls back to memory) ---------- */
  var memSongs = {}, dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res) {
      try {
        if (!window.indexedDB) return res(null);
        var rq = indexedDB.open('keystone-guitar', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('songs', { keyPath: 'id' }); };
        rq.onsuccess = function () { res(rq.result); };
        rq.onerror = function () { res(null); };
        setTimeout(function () { res(null); }, 3000);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      if (!d) return fn(null);
      return new Promise(function (res, rej) {
        try {
          var t = d.transaction('songs', mode), st = t.objectStore('songs');
          var r = fn(st);
          t.oncomplete = function () { res(r && r.result !== undefined ? r.result : r); };
          t.onerror = function () { rej(t.error); };
        } catch (e) { res(fn(null)); }
      });
    });
  }
  PA.library = {
    list: function () {
      return tx('readonly', function (st) { if (!st) return null; return st.getAll(); }).then(function (r) {
        var arr = (r && r.length !== undefined ? r : []).concat(Object.keys(memSongs).map(function (k) { return memSongs[k]; }));
        var seen = {}; return arr.filter(function (s) { if (seen[s.id]) return false; seen[s.id] = 1; return true; }).sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
      }).catch(function () { return Object.keys(memSongs).map(function (k) { return memSongs[k]; }); });
    },
    save: function (score) {
      memSongs[score.id] = score;
      return tx('readwrite', function (st) { if (st) st.put(stripForStore(score)); return true; }).catch(function () { return false; });
    },
    remove: function (id) {
      delete memSongs[id];
      return tx('readwrite', function (st) { if (st) st.delete(id); return true; }).catch(function () { return false; });
    },
    get: function (id) {
      if (memSongs[id]) return Promise.resolve(memSongs[id]);
      return tx('readonly', function (st) { return st ? st.get(id) : null; }).then(function (r) { if (r) memSongs[id] = r; return r || null; }).catch(function () { return null; });
    }
  };
  function stripForStore(s) {
    var o = {}; Object.keys(s).forEach(function (k) { if (k !== 'voices') o[k] = s[k]; });
    return o;
  }

  /* ---------- score lookup ---------- */
  var scoreCache = {};
  PA.getScore = function (id) {
    if (scoreCache[id]) return Promise.resolve(scoreCache[id]);
    var song = (PA.songs || []).filter(function (s) { return s.id === id; })[0];
    if (song) { var sc = PA.guitar.songToScore(song); sc.meta = song; sc.level = song.level; scoreCache[id] = sc; return Promise.resolve(sc); }
    return PA.library.get(id).then(function (s) { if (s) { sortNotes(s.notes || []); s.chords = s.chords || []; s.strums = s.strums || []; scoreCache[id] = s; } return s; });
  };

  function sortNotes(a) { a.sort(function (x, y) { return x.t - y.t || (y.s || 0) - (x.s || 0); }); }
  PA.forgetScore = function (id) { delete scoreCache[id]; };
  var PALETTE = ['#d2590c', '#22160f', '#2d6cdf', '#178a4a', '#8a4fd8', '#b07a0b', '#0e8a8a', '#b8336a'];
  function colorFor(s) { var h = 0; String(s).split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return PALETTE[h % PALETTE.length]; }
  function genreOf(s) { return s.style || 'other'; }
  var KIND = { melody: 'Melody', chords: 'Strumming', fingerstyle: 'Fingerstyle', riff: 'Riff', lead: 'Lead' };
  function levelBand(l) { return l <= 2 ? 'beginner' : l <= 4 ? 'elementary' : l <= 6 ? 'intermediate' : l <= 8 ? 'advanced' : 'master'; }
  var BANDS = [['all', 'All levels'], ['beginner', 'Beginner 1–2'], ['elementary', 'Elementary 3–4'], ['intermediate', 'Intermediate 5–6'], ['advanced', 'Advanced 7–8'], ['master', 'Master 9–10']];

  var filt = { band: 'all', genre: 'all', kind: 'all', q: '' };

  function songCard(s, imported) {
    var rec = PA.store.song(s.id);
    var initials = (s.title || '?').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
    var SRC = { audio: 'From a recording', musicxml: 'From MusicXML', midi: 'From MIDI', tab: 'From tab text', chordsheet: 'From a chord sheet', gtab: 'From tab' };
    var sub = imported ? (SRC[s.source] || 'Imported') + ' · ' + ((s.notes || []).length ? s.notes.length + ' notes' : (s.chords || []).length + ' chords') : (s.composer || 'Traditional') + (s.level ? ' · Level ' + s.level : '');
    return '<button class="song" data-song="' + ui.esc(s.id) + '"><span class="art" style="background:' + colorFor(s.title) + '">' + ui.esc(initials || '♪') + '</span><span><b>' + ui.esc(s.title) + '</b><small>' + ui.esc(sub) + '</small>' +
      '<small>' + (rec ? ui.stars(rec.stars) + ' ' + Math.round(rec.best * 100) + '%' : (imported ? '' : ui.esc((KIND[s.kind] || '') + ' · ' + genreOf(s)))) + '</small></span></button>';
  }

  PA.views.songs = {
    render: function (el) {
      ui.setTop('<h1>Songs</h1>');
      var songs = (PA.songs || []).slice().sort(function (a, b) { return (a.level || 0) - (b.level || 0) || (a.difficulty || 0) - (b.difficulty || 0); });
      var genres = {}; songs.forEach(function (s) { genres[genreOf(s)] = 1; });
      el.innerHTML = '<div class="row" style="justify-content:space-between;align-items:flex-end"><div><h2>Play real music</h2><p class="muted" style="margin:4px 0 0">Folk songs, classical guitar pieces, blues and originals, all free to use. Or bring your own.</p></div>' +
        '<button class="btn primary" id="imp">' + ui.icon('upload') + 'Import a song</button></div>' +
        '<div id="mine"></div>' +
        '<div class="toolbar"><input type="search" id="sq" placeholder="Search songs or composers" aria-label="Search songs" value="' + ui.esc(filt.q) + '">' +
        '<select id="sk" aria-label="Type"><option value="all">All types</option>' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (filt.kind === k ? ' selected' : '') + '>' + KIND[k] + '</option>'; }).join('') + '</select>' +
        '<select id="sg" aria-label="Style"><option value="all">All styles</option>' + Object.keys(genres).sort().map(function (g) { return '<option value="' + ui.esc(g) + '"' + (filt.genre === g ? ' selected' : '') + '>' + ui.esc(g.charAt(0).toUpperCase() + g.slice(1)) + '</option>'; }).join('') + '</select></div>' +
        '<div class="chips" id="sb">' + BANDS.map(function (b) { return '<button class="chip' + (filt.band === b[0] ? ' on' : '') + '" data-b="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div>' +
        '<div id="slist"></div>';
      function paint() {
        var q = filt.q.toLowerCase();
        var list = songs.filter(function (s) {
          if (filt.band !== 'all' && levelBand(s.level || 1) !== filt.band) return false;
          if (filt.genre !== 'all' && genreOf(s) !== filt.genre) return false;
          if (filt.kind !== 'all' && s.kind !== filt.kind) return false;
          if (q && (s.title + ' ' + (s.composer || '') + ' ' + (s.skills || []).join(' ') + ' ' + (s.style || '')).toLowerCase().indexOf(q) < 0) return false;
          return true;
        });
        var html = '';
        BANDS.slice(1).forEach(function (b) {
          var sub = list.filter(function (s) { return levelBand(s.level || 1) === b[0]; });
          if (!sub.length) return;
          html += '<div class="secthead"><h3>' + b[1] + '</h3><span class="muted small">' + sub.length + ' song' + (sub.length > 1 ? 's' : '') + '</span></div><div class="songs">' + sub.map(function (s) { return songCard(s); }).join('') + '</div>';
        });
        if (!html) html = '<p class="muted" style="margin-top:20px">' + (songs.length ? 'No songs match. Try another search.' : 'The song library is still loading.') + '</p>';
        el.querySelector('#slist').innerHTML = html;
        bindCards(el.querySelector('#slist'));
      }
      function bindCards(root) { ui.$$('[data-song]', root).forEach(function (b) { b.addEventListener('click', function () { ui.state.songId = b.getAttribute('data-song'); ui.state.lessonReturn = null; ui.go('practice'); }); }); }
      function paintMine() {
        PA.library.list().then(function (mine) {
          var box = el.querySelector('#mine');
          if (!box) return;
          if (!mine.length) { box.innerHTML = ''; return; }
          box.innerHTML = '<div class="secthead"><h3>Your songs</h3><span class="muted small">Saved on this device</span></div><div class="songs">' + mine.map(function (s) { return songCard(s, true); }).join('') + '</div>';
          bindCards(box);
        });
      }
      el.querySelector('#sq').addEventListener('input', function (e) { filt.q = e.target.value; paint(); });
      el.querySelector('#sg').addEventListener('change', function (e) { filt.genre = e.target.value; paint(); });
      el.querySelector('#sk').addEventListener('change', function (e) { filt.kind = e.target.value; paint(); });
      ui.$$('[data-b]', el).forEach(function (b) { b.addEventListener('click', function () { filt.band = b.getAttribute('data-b'); ui.$$('[data-b]', el).forEach(function (x) { x.classList.toggle('on', x === b); }); paint(); }); });
      el.querySelector('#imp').addEventListener('click', function () { openImport(paintMine); });
      paint(); paintMine();
    }
  };

  /* ---------- import dialog ---------- */
  function finishImport(score, name, st, m, after) {
    if (!score || (!(score.notes && score.notes.length) && !(score.chords && score.chords.length))) throw new Error('No notes or chords were found.');
    score.id = 'imp-' + Date.now().toString(36);
    score.added = Date.now();
    score.title = score.title || (name || 'Imported song').replace(/\.[^.]+$/, '');
    score.notes = score.notes || []; score.chords = score.chords || []; score.strums = score.strums || [];
    sortNotes(score.notes);
    return PA.library.save(score).then(function () {
      var what = score.notes.length ? score.notes.length + ' notes' : score.chords.length + ' chords';
      st.innerHTML = '<div class="callout"><p><b>' + ui.esc(score.title) + '</b> is ready: ' + what + ', about ' + Math.round(score.bpm || 80) + ' beats per minute.</p>' +
        (score.approximate ? '<p class="small">This was transcribed from a recording, so some notes may be wrong. Listen to it at a slow tempo and compare it with the recording.</p>' : '') +
        (score.approximateRhythm && !score.approximate ? '<p class="small">The rhythm was guessed from the spacing of the text, so check it by ear.</p>' : '') +
        ((score.warnings || []).length ? '<ul class="small">' + score.warnings.map(function (w) { return '<li>' + ui.esc(w) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="row"><button class="btn primary" id="impgo">' + ui.icon('playtri') + 'Practise it now</button></div></div>';
      st.querySelector('#impgo').addEventListener('click', function () { m.close(); ui.state.songId = score.id; ui.state.lessonReturn = null; ui.go('practice'); });
      if (after) after();
    });
  }
  function openImport(after) {
    var m = ui.modal('<h2>Import a song</h2>' +
      '<p class="muted">Bring a song you own and practise it with scrolling tab, wait mode and the tempo slider.</p>' +
      '<div class="grid" style="margin:12px 0">' +
      '<div class="card"><b>Guitar tab or chord sheet</b><p class="small muted" style="margin:4px 0 0">A .txt tab (the e|---0--- kind), a chord sheet with chords over the words, or ChordPro ([G]words). You can also paste the text below.</p></div>' +
      '<div class="card"><b>MIDI or MusicXML</b><p class="small muted" style="margin:4px 0 0">.mid, .midi, .musicxml, .xml or .mxl. Exact notes. Guitar tab inside MusicXML is used as written; other music is arranged for guitar automatically.</p></div>' +
      '<div class="card"><b>Audio recording</b><p class="small muted" style="margin:4px 0 0">MP3, WAV, M4A, OGG or FLAC. The app listens to the recording and writes out the notes it hears. This is an <b>approximate transcription</b>: it works best on clear solo guitar and will miss or add notes on busy band recordings.</p></div>' +
      '</div>' +
      '<label class="btn primary" style="width:100%">' + ui.icon('upload') + 'Choose a file<input type="file" id="impf" accept="' + ui.esc(PA.importer ? PA.importer.ACCEPT : '*') + '" style="display:none"></label>' +
      '<details style="margin-top:12px"><summary><b>Or paste tab or chords</b></summary><textarea id="impt" rows="8" placeholder="e|-----0-----|&#10;B|---1---1---|&#10;…" aria-label="Paste tab or chord sheet" style="margin-top:8px"></textarea>' +
      '<div class="row" style="margin-top:8px"><input type="text" id="impn" placeholder="Song title" aria-label="Song title" style="flex:1"><button class="btn" id="imptg">Import text</button></div></details>' +
      '<div id="impst" style="margin-top:14px"></div>' +
      '<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-close>Close</button></div>');
    var st = m.el.querySelector('#impst');
    function fail(err) {
      console.warn(err);
      st.innerHTML = '<div class="callout warn">Could not import that. ' + ui.esc(err && err.message ? err.message : '') + '</div>';
    }
    m.el.querySelector('#imptg').addEventListener('click', function () {
      var txt = m.el.querySelector('#impt').value, name = m.el.querySelector('#impn').value.trim();
      if (!txt.trim()) { st.innerHTML = '<div class="callout warn">Paste some tab or a chord sheet first.</div>'; return; }
      try {
        var sc = PA.importer.fromText(txt, { title: name || undefined });
        if (name) sc.title = name;
        finishImport(sc, name || 'Pasted song', st, m, after).catch(fail);
      } catch (e) { fail(e); }
    });
    m.el.querySelector('#impf').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      if (!PA.importer) { st.innerHTML = '<div class="callout warn">Importing is not available in this build.</div>'; return; }
      var isAudio = /^audio\//.test(f.type) || /\.(mp3|wav|ogg|oga|opus|m4a|flac|aac|webm)$/i.test(f.name);
      st.innerHTML = '<p><b>' + ui.esc(f.name) + '</b></p><div class="bar"><i id="impbar" style="width:3%"></i></div><p class="small muted" id="implab">' + (isAudio ? 'Listening to the recording… this can take a minute.' : 'Reading the file…') + '</p>';
      var p = PA.importer.fromFile(f, { onProgress: function (fr, lab) { var b = m.el.querySelector('#impbar'); if (b) b.style.width = Math.max(3, Math.round(fr * 100)) + '%'; var l = m.el.querySelector('#implab'); if (l && lab) l.textContent = lab; } });
      Promise.resolve(p).then(function (score) { return finishImport(score, f.name, st, m, after); }).catch(fail);
    });
  }
  ui.openImport = openImport;
})();
