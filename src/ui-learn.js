/* Keystone Guitar — home (learning path) and the lesson player */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var ui = PA.ui;

  function curriculum() {
    var c = PA.curriculum || { levels: [], lessons: [] };
    return { levels: c.levels || [], lessons: c.lessons || [] };
  }
  function lessonsOf(level) { return curriculum().lessons.filter(function (l) { return l.level === level; }); }
  function lessonById(id) { return curriculum().lessons.filter(function (l) { return l.id === id; })[0] || null; }
  function isDone(l) { return !!(PA.store.lesson(l.id) || {}).done; }
  function nextLesson() {
    var all = curriculum().lessons;
    for (var i = 0; i < all.length; i++) if (!isDone(all[i])) return all[i];
    return all[all.length - 1] || null;
  }
  function lessonAfter(id) {
    var all = curriculum().lessons;
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i + 1] || null;
    return null;
  }
  function levelInfo(n) { return curriculum().levels.filter(function (l) { return l.level === n; })[0] || { level: n, name: 'Level ' + n }; }
  ui.lessonById = lessonById;
  ui.nextLesson = nextLesson;

  /* daily-minutes ring (white on the amber hero) */
  function ring(minutes, goal) {
    var f = Math.min(1, minutes / Math.max(1, goal));
    var r = 48, c = 2 * Math.PI * r;
    return '<svg class="ring" viewBox="0 0 120 120" role="img" aria-label="' + Math.floor(minutes) + ' of ' + goal + ' minutes practised today">' +
      '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="12"/>' +
      (f > 0 ? '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 60 60)"/>' : '') +
      '<text x="60" y="60" text-anchor="middle" fill="#fff" font-family="Bricolage Grotesque,sans-serif" font-weight="700" font-size="30">' + Math.floor(minutes) + '</text>' +
      '<text x="60" y="81" text-anchor="middle" fill="#fff" opacity=".85" font-family="Inter,sans-serif" font-size="12">of ' + goal + ' min</text></svg>';
  }

  /* ---------------- HOME ---------------- */
  PA.views.home = {
    render: function (el) {
      ui.setTop('<h1>Learn</h1>');
      var c = curriculum(), d = PA.store.data(), st = PA.store.settings();
      var nl = nextLesson();
      var doneCount = c.lessons.filter(isDone).length;
      var starCount = c.lessons.reduce(function (s, l) { return s + ((PA.store.lesson(l.id) || {}).stars || 0); }, 0);
      var allDone = doneCount === c.lessons.length && c.lessons.length > 0;
      var curLevel = nl ? nl.level : 1;
      var lv = levelInfo(curLevel);
      var tuned = st.tunerDone === PA.store.today();
      var nlRec = nl ? PA.store.lesson(nl.id) : null;
      var html = '';
      if (!c.lessons.length) html += '<div class="callout warn">Lessons are still loading.</div>';
      html += '<section class="hero lhero"><div><p class="lheyebrow">' + (allDone ? 'Course complete · replay any lesson' : 'Level ' + curLevel + ' · ' + ui.esc(lv.name)) + '</p>' +
        '<h2>' + (nl ? ui.esc(nl.title) : 'Welcome') + '</h2>' +
        '<p class="lhsum">' + (nl ? ui.esc(nl.summary || '') : '') + (nl ? ' <span class="lhmin">' + (nl.minutes || 5) + ' min</span>' : '') + '</p>' +
        '<div class="row"><button class="btn primary" id="cont">' + ui.icon('playtri') + (allDone ? 'Play it again' : doneCount ? 'Continue' : 'Start your first lesson') + '</button>' +
        (tuned ? '<a class="btn lhghost" href="#songs">' + ui.icon('songs') + 'Songs</a>'
          : '<a class="btn lhghost" href="#tuner" id="tunefirst">' + ui.icon('tuner') + 'Tune up first</a>') +
        '</div></div>' +
        '<div class="lhring">' + ring(PA.store.minutesToday(), st.dailyGoal || 15) + '<span>today</span></div></section>';
      html += '<div class="stats"><div class="stat"><b>' + PA.store.streak() + '</b><span>day streak</span></div><div class="stat"><b>' + (d.xp || 0) + '</b><span>XP earned</span></div>' +
        '<div class="stat"><b>' + doneCount + '<small class="lof"> / ' + c.lessons.length + '</small></b><span>lessons done</span></div><div class="stat"><b>' + starCount + '</b><span>stars</span></div></div>';
      html += '<h2 class="lpathh">Your path to mastery</h2><p class="muted">Ten levels, from your first open string to playing anywhere on the neck. Lessons are in order, but you can open any lesson at any time.</p>';
      html += '<div class="lpath">';
      c.levels.forEach(function (lvl) {
        var ls = lessonsOf(lvl.level);
        var nDone = ls.filter(isDone).length;
        var state = nDone === ls.length && ls.length ? 'done' : lvl.level === curLevel ? 'cur' : lvl.level > curLevel ? 'locked' : '';
        var pct = ls.length ? Math.round(nDone / ls.length * 100) : 0;
        html += '<section class="level ' + state + '" id="lv' + lvl.level + '" style="--lvc:' + ui.esc(lvl.color || '#6b5f58') + '">' +
          '<div class="lvnum" aria-hidden="true"><span>' + (lvl.level === 10 ? 'M' : lvl.level) + '</span></div><div>' +
          '<div class="lvhead"><h3>' + ui.esc(lvl.name) + '</h3><span class="pill">' + nDone + ' / ' + ls.length + '</span></div>' +
          '<p class="muted lvtag">' + ui.esc(lvl.tagline || '') + '</p>' +
          '<div class="lvbar" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' +
          (lvl.skills && lvl.skills.length ? '<p class="small muted lvskills">' + lvl.skills.map(ui.esc).join(' · ') + '</p>' : '') +
          '<div class="lessons">' + ls.map(function (l, i) {
            var r = PA.store.lesson(l.id) || {};
            var isNext = nl && nl.id === l.id && !allDone;
            return '<button class="lesson' + (r.done ? ' done' : '') + (isNext ? ' next' : '') + '" data-l="' + ui.esc(l.id) + '" aria-label="' + ui.esc('Lesson ' + (i + 1) + ': ' + l.title + (r.done ? ', done, ' + r.stars + ' stars' : '')) + '">' +
              '<span class="n">' + (r.done ? ui.icon('check', 18) : i + 1) + '</span><span><b>' + ui.esc(l.title) + '</b><small>' +
              (r.done ? ui.stars(r.stars) : (isNext ? 'Up next · ' : '') + (l.minutes || 5) + ' min') + '</small></span></button>';
          }).join('') + '</div></div></section>';
      });
      html += '</div>';
      el.innerHTML = html;
      var cb = el.querySelector('#cont');
      if (cb) cb.addEventListener('click', function () { if (nl) openLesson(allDone ? c.lessons[0].id : nl.id); });
      ui.$$('[data-l]', el).forEach(function (b) { b.addEventListener('click', function () { openLesson(b.getAttribute('data-l')); }); });
      this.off = PA.store.onChange(function () { /* stats change while on this page (minutes): refresh the ring only */
        var r = el.querySelector('.lhring');
        if (r) r.innerHTML = ring(PA.store.minutesToday(), PA.store.settings().dailyGoal || 15) + '<span>today</span>';
      });
    },
    leave: function () { if (this.off) this.off(); this.off = null; }
  };

  function openLesson(id, resume) {
    ui.state.lessonId = id;
    ui.state.lessonResume = resume || null;
    PA.store.setSetting('lastLesson', id);
    ui.go('lesson');
  }
  ui.openLesson = openLesson;

  /* ---------------- LESSON PLAYER ---------------- */
  /* Step engines live in ui-steps.js: PA.steps[type](stepEl, step, api). The api:
       api.done(acc, {self})   acc 0..1 = graded result (mic / tap evidence), null = finished but ungraded;
                               {self:true} = the learner marked it themselves (no evidence; caps the lesson at 2 stars)
       api.setFeedback(msg, kind)  kind: ok | bad | info | ''
       api.onInput(f) api.onFrame(f) api.onPitch(f) api.onLevel(f) api.onStatus(f)   auto-unsubscribed on leave
       api.cleanup(f) api.timeout(f, ms) api.interval(f, ms)                          auto-cleared on leave
       api.openSong(id)   api.lesson  api.step  api.index  api.level  api.isDone()  api.alive()            */
  var GRADED = { play: 1, chord: 1, changes: 1, strum: 1, rhythm: 1, find: 1, fretNote: 1, scale: 1, tune: 1, quiz: 1, ear: 1, song: 1 };

  PA.views.lesson = {
    full: true, focus: true,
    render: function (el) {
      var lesson = lessonById(ui.state.lessonId);
      if (!lesson) { setTimeout(function () { ui.go('home'); }, 0); return; }
      var steps = lesson.steps || [];
      var resume = ui.state.lessonResume; ui.state.lessonResume = null;
      var idx = resume ? resume.idx : 0;
      var scores = resume ? resume.scores : [];   // per step: {acc, self} | null (ungraded) | undefined (not reached)
      var lv = levelInfo(lesson.level);
      el.innerHTML = '<div class="lp lsp" style="--lvc:' + ui.esc(lv.color || '#d2590c') + '"><div class="lphead"><button class="btn icon ghost" id="lpx" aria-label="Close lesson">' + ui.icon('close') + '</button>' +
        '<div class="lphtitle"><span class="small muted lphlv">Level ' + lesson.level + ' · ' + ui.esc(lv.name) + '</span><b>' + ui.esc(lesson.title) + '</b></div>' +
        '<div class="bar" role="progressbar" aria-label="Lesson progress" aria-valuemin="0" aria-valuemax="' + steps.length + '" id="lpbarw"><i id="lpbar" style="width:0"></i></div><span class="small muted lpn" id="lpn"></span><span id="lpchip"></span></div>' +
        '<div class="lpbody" id="lpbody"></div>' +
        '<div class="lpfoot"><button class="btn ghost" id="lpback" aria-label="Previous step">' + ui.icon('back') + '<span>Back</span></button><button class="btn ghost" id="lpskip">Skip</button>' +
        '<span class="feedback" id="lpfb" role="status" aria-live="polite"></span><button class="btn primary" id="lpnext" disabled>Continue</button></div></div>';
      var body = el.querySelector('#lpbody'), fbk = el.querySelector('#lpfb'), next = el.querySelector('#lpnext');
      var backBtn = el.querySelector('#lpback'), skipBtn = el.querySelector('#lpskip');
      var chipHost = el.querySelector('#lpchip');
      var self = this;
      function chip() {
        var s = PA.input.state, on = s.mic.status === 'on';
        chipHost.innerHTML = '<button class="inchip' + (on || s.midi.status === 'on' ? ' live' : '') + '" aria-label="Microphone and input settings">' + ui.icon(on ? 'mic' : s.midi.status === 'on' ? 'midi' : 'mic', 18) + '<span class="dot"></span>' +
          (on ? '<span class="meter"><i id="lpChipMeter"></i></span>' : '<span class="lpchiplbl">Mic off</span>') + '</button>';
        chipHost.firstChild.addEventListener('click', ui.openInputPanel);
      }
      chip();
      this.offs = [PA.input.onStatus(chip), PA.input.onLevel(function (rms) { var m = el.querySelector('#lpChipMeter'); if (m) m.style.width = Math.min(100, rms * 300) + '%'; })];

      var cleanups = [], stepDone = false, stepRes = null, token = 0;
      function teardown() {
        token++;
        var cs = cleanups; cleanups = [];
        cs.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
        if (PA.audio) PA.audio.allOff();
        PA.input.setDemoPlaying(false);
      }
      this.teardown = teardown;
      function feedback(msg, kind) { fbk.innerHTML = msg ? ui.safeHTML(msg) : ''; fbk.className = 'feedback ' + (kind || ''); }

      function show(i) {
        teardown();
        idx = Math.max(0, i);
        if (idx >= steps.length) { finish(); return; }
        var s = steps[idx], my = token;
        stepDone = false; stepRes = undefined;
        el.querySelector('#lpbar').style.width = (idx / steps.length * 100) + '%';
        el.querySelector('#lpbarw').setAttribute('aria-valuenow', idx);
        el.querySelector('#lpn').textContent = (idx + 1) + ' / ' + steps.length;
        next.disabled = true; next.textContent = idx === steps.length - 1 ? 'Finish' : 'Continue';
        backBtn.style.visibility = idx > 0 ? 'visible' : 'hidden';
        var graded = !!GRADED[s.type];
        skipBtn.style.visibility = graded ? 'visible' : 'hidden';
        feedback('');
        var card = document.createElement('div');
        card.className = 'stepcard st-' + s.type;
        card.innerHTML = (s.title ? '<h2>' + ui.esc(s.title) + '</h2>' : (idx === 0 ? '<h2>' + ui.esc(lesson.title) + '</h2>' : '')) +
          (s.text ? '<p class="steptext">' + ui.safeHTML(s.text) + '</p>' : '');
        var sb = document.createElement('div'); sb.className = 'stepbody';
        card.appendChild(sb);
        body.innerHTML = ''; body.appendChild(card); body.scrollTop = 0;
        function alive() { return my === token; }
        function track(off) { cleanups.push(off); return off; }
        var api = {
          lesson: lesson, step: s, index: idx, level: lesson.level, body: sb, card: card,
          alive: alive,
          isDone: function () { return stepDone; },
          setFeedback: function (m, k) { if (alive()) feedback(m, k); },
          feedback: function (m, k) { if (alive()) feedback(m, k); },
          done: function (acc, opts) {
            if (!alive()) return;
            opts = opts || {};
            var res = acc === null || acc === undefined ? null : { acc: Math.max(0, Math.min(1, acc)), self: !!opts.self };
            // keep the best evidence result if a step is done more than once
            if (stepDone && stepRes && res) {
              if (stepRes.self && !res.self) stepRes = res;
              else if (stepRes.self === res.self && res.acc > stepRes.acc) stepRes = res;
            } else if (!(stepDone && stepRes && !res)) stepRes = res;
            stepDone = true;
            next.disabled = false;
            if (res && !opts.quiet) try { next.focus({ preventScroll: true }); } catch (e) { }
          },
          onInput: function (f) { return track(PA.input.subscribe(f)); },
          onFrame: function (f) { return track(PA.input.onFrame(f)); },
          onPitch: function (f) { return track(PA.input.onPitch(f)); },
          onLevel: function (f) { return track(PA.input.onLevel(f)); },
          onStatus: function (f) { return track(PA.input.onStatus(f)); },
          cleanup: function (f) { cleanups.push(f); },
          timeout: function (f, ms) { var t = setTimeout(function () { if (alive()) f(); }, ms); cleanups.push(function () { clearTimeout(t); }); return t; },
          interval: function (f, ms) { var t = setInterval(function () { if (alive()) f(); }, ms); cleanups.push(function () { clearInterval(t); }); return t; },
          openSong: function (songId) {
            var rec = PA.store.song(songId);
            ui.state.lessonReturn = { id: lesson.id, idx: idx, scores: scores.slice(), songId: songId, plays: rec ? rec.plays || 0 : 0 };
            ui.state.songId = songId;
            ui.state.songResult = null;
            ui.go('practice');
          }
        };
        var engine = PA.steps && PA.steps[s.type];
        if (!engine) { sb.innerHTML = '<p class="muted">This kind of step is not available yet.</p>'; api.done(null); return; }
        try { engine(sb, s, api); }
        catch (e) { console.error(e); sb.innerHTML = '<div class="callout warn">This step could not load: ' + ui.esc(e.message) + '</div>'; api.done(null); }
        if (!graded && !stepDone) api.done(null, { quiet: true });
      }
      function finish() {
        teardown();
        var ev = [], selfCount = 0;
        scores.forEach(function (r) { if (!r) return; if (r.self) selfCount++; else ev.push(r.acc); });
        var acc = ev.length ? ev.reduce(function (a, b) { return a + b; }, 0) / ev.length : (selfCount ? 0.75 : 1);
        var stars = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1;
        if (selfCount && stars > 2) stars = 2;
        var xp = lesson.xp || 10;
        var first = PA.store.completeLesson(lesson.id, stars, acc, xp);
        var nx = lessonAfter(lesson.id);
        var levelDone = lessonsOf(lesson.level).every(isDone) && (!nx || nx.level !== lesson.level);
        el.querySelector('#lpbar').style.width = '100%';
        el.querySelector('#lpn').textContent = 'Done';
        feedback('');
        el.querySelector('.lpfoot').style.display = 'none';
        var tip = selfCount ? 'You marked ' + selfCount + ' exercise' + (selfCount > 1 ? 's' : '') + ' yourself. Turn on the microphone so the app can check you, and earn three stars.'
          : stars < 3 && ev.length ? 'Score 90% or more for three stars.' : '';
        body.innerHTML = '<div class="stepcard done-screen"><div class="bigstars">' + ui.stars(stars).replace(/class="stars"/, '') + '</div>' +
          '<h2>' + (levelDone ? 'Level ' + lesson.level + ' complete!' : 'Lesson complete') + '</h2>' +
          '<p class="muted">' + ui.esc(lesson.title) + '</p>' +
          '<div class="ldstats">' + (ev.length ? '<div><b>' + Math.round(acc * 100) + '%</b><span>accuracy</span></div>' : '') +
          '<div><b>+' + (first ? xp : Math.round(xp / 4)) + '</b><span>XP</span></div><div><b>' + PA.store.streak() + '</b><span>day streak</span></div></div>' +
          (tip ? '<p class="small muted">' + ui.esc(tip) + '</p>' : '') +
          '<div class="row ldbtns">' + (nx ? '<button class="btn primary" id="lnext">' + ui.icon('playtri') + '<span>Next: ' + ui.esc(nx.title) + '</span></button>' : '') +
          '<button class="btn" id="lagain">' + ui.icon('restart') + 'Repeat</button><button class="btn" id="lhome">Back to path</button></div></div>';
        if (nx) body.querySelector('#lnext').addEventListener('click', function () { openLesson(nx.id); });
        body.querySelector('#lagain').addEventListener('click', function () { el.querySelector('.lpfoot').style.display = ''; scores = []; show(0); });
        body.querySelector('#lhome').addEventListener('click', function () { ui.go('home'); });
        var nb = body.querySelector('#lnext') || body.querySelector('#lhome');
        try { nb.focus({ preventScroll: true }); } catch (e) { }
      }
      next.addEventListener('click', function () {
        if (!stepDone) return;
        scores[idx] = stepRes === undefined ? null : stepRes;
        show(idx + 1);
      });
      skipBtn.addEventListener('click', function () { scores[idx] = { acc: 0, self: false, skipped: true }; show(idx + 1); });
      backBtn.addEventListener('click', function () { if (idx > 0) show(idx - 1); });
      el.querySelector('#lpx').addEventListener('click', function () { ui.go('home'); });
      this.keyHandler = function (e) {
        if (e.key === 'Enter' && !next.disabled && el.querySelector('.lpfoot').style.display !== 'none' &&
          !/input|textarea|select|button/i.test(e.target.tagName)) { e.preventDefault(); next.click(); }
      };
      window.addEventListener('keydown', this.keyHandler);
      // back from a song step in practice mode
      var ret = ui.state.lessonReturn;
      if (ret && ret.id === lesson.id) { ui.state.lessonReturn = null; scores = ret.scores || []; ui.state.songReturn = ret; show(ret.idx); }
      else show(idx);
    },
    leave: function () {
      if (this.teardown) this.teardown();
      (this.offs || []).forEach(function (f) { f(); });
      this.offs = [];
      if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    }
  };
})();
