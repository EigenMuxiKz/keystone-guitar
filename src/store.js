/* Keystone Guitar — local progress + settings (localStorage, safe fallbacks) */
(function () {
  'use strict';
  var PA = (window.PA = window.PA || {});
  var KEY = 'keystone-guitar-v1';
  var mem = null;

  var DEFAULTS = {
    lessons: {},          // id -> {stars, best, done, at}
    songs: {},            // id -> {stars, best, plays}
    imported: [],         // user's imported songs (song objects)
    tools: {},            // tool id -> best scores
    xp: 0,
    streak: { count: 0, last: null },
    days: {},             // 'YYYY-MM-DD' -> minutes practised
    settings: {
      labels: 'names',          // fretboard dots: names | none
      tuningId: 'standard',     // tuner + fretboard tuning
      leftHanded: false,
      tabNames: false,          // show note names instead of fret numbers in tab
      countIn: true,
      tunerDone: null,          // date of last full tune-up
      volume: 0.8,
      dailyGoal: 15,            // minutes
      micSensitivity: 0.5,
      micPoly: true,
      tuning: 440,
      anyOctave: 'mic',         // mic | always | never
      midiSound: true,
      midiDevice: 'all',
      noteNaming: 'letters',    // letters | solfege
      lastLesson: null,
      metronome: false
    }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(base, over) {
    if (!over || typeof over !== 'object') return base;
    Object.keys(over).forEach(function (k) {
      if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && over[k] && typeof over[k] === 'object') merge(base[k], over[k]);
      else base[k] = over[k];
    });
    return base;
  }
  function load() {
    if (mem) return mem;
    var data = clone(DEFAULTS);
    try {
      var raw = window.localStorage.getItem(KEY);
      if (raw) merge(data, JSON.parse(raw));
    } catch (e) { /* storage unavailable */ }
    mem = data;
    return mem;
  }
  var saveTimer = null;
  function save() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { window.localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { }
    }, 150);
  }
  function today(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  function touchStreak() {
    var s = load().streak, t = today();
    if (s.last === t) return;
    var y = new Date(); y.setDate(y.getDate() - 1);
    s.count = s.last === today(y) ? s.count + 1 : 1;
    s.last = t;
    save();
  }
  function currentStreak() {
    var s = load().streak;
    var y = new Date(); y.setDate(y.getDate() - 1);
    if (s.last === today() || s.last === today(y)) return s.count;
    return 0;
  }

  var listeners = [];
  function emit() { listeners.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }

  PA.store = {
    data: load,
    save: save,
    today: today,
    settings: function () { return load().settings; },
    setSetting: function (k, v) { load().settings[k] = v; save(); emit(); },
    lesson: function (id) { return load().lessons[id] || null; },
    completeLesson: function (id, stars, acc, xp) {
      var d = load(), prev = d.lessons[id];
      var firstTime = !prev || !prev.done;
      d.lessons[id] = { stars: Math.max(stars, prev ? prev.stars || 0 : 0), best: Math.max(acc, prev ? prev.best || 0 : 0), done: true, at: Date.now() };
      d.xp += firstTime ? (xp || 10) : Math.round((xp || 10) / 4);
      touchStreak(); save(); emit();
      return firstTime;
    },
    song: function (id) { return load().songs[id] || null; },
    completeSong: function (id, stars, acc) {
      var d = load(), prev = d.songs[id] || { stars: 0, best: 0, plays: 0 };
      d.songs[id] = { stars: Math.max(stars, prev.stars), best: Math.max(acc, prev.best), plays: (prev.plays || 0) + 1 };
      d.xp += 5 + stars * 5;
      touchStreak(); save(); emit();
    },
    addMinutes: function (min) {
      var d = load(), t = today();
      d.days[t] = Math.round(((d.days[t] || 0) + min) * 100) / 100;
      touchStreak(); save(); emit();
    },
    minutesToday: function () { return load().days[today()] || 0; },
    streak: currentStreak,
    onChange: function (f) { listeners.push(f); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; },
    exportJSON: function () { return JSON.stringify(load()); },
    importJSON: function (txt) {
      var obj = JSON.parse(txt);
      if (!obj || typeof obj !== 'object' || !obj.settings) throw new Error('That does not look like Keystone Guitar progress.');
      mem = merge(clone(DEFAULTS), obj); save(); emit();
    },
    reset: function () { mem = clone(DEFAULTS); save(); emit(); }
  };
})();
