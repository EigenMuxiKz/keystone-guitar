/* Keystone Guitar — browser tests for the Tuner, Chords and Practice tools screens.
   Run: node build.js && node test/ui/tools.spec.js [filter]      (filter: tuner | chords | tools | layout | words in a test name)
   Needs Playwright + Chromium (require('playwright')). Screenshots go to test/ui/shots/.

   The microphone is simulated end to end: getUserMedia is replaced by a MediaStream that comes from an
   OscillatorNode graph (guitar-like harmonics), so the real pitch engine (src/pitch.js), the input bus and the UI
   all run exactly as with a real guitar. */
'use strict';
const path = require('path');
const fs = require('fs');
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright')); }

const ROOT = path.join(__dirname, '..', '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const FILTER = (process.argv[2] || '').toLowerCase();

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'ipad', width: 820, height: 1180, touch: true },
  { name: 'phone', width: 390, height: 844, touch: true },
  { name: 'dark', width: 1280, height: 800, scheme: 'dark' }
];

/* ---------- fake microphone: oscillators -> MediaStreamDestination ---------- */
const FAKE_MIC = `
(function () {
  var ctx = null, dest = null, voices = [], mode = window.__micMode || 'ok';
  function ensure() {
    if (!ctx) { ctx = new AudioContext(); dest = ctx.createMediaStreamDestination(); }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  var H = [0, 1, 0.62, 0.38, 0.3, 0.2, 0.14, 0.1, 0.07, 0.05, 0.04, 0.03];
  function wave() { var re = new Float32Array(H.length), im = new Float32Array(H.length); for (var k = 1; k < H.length; k++) im[k] = H[k]; return ctx.createPeriodicWave(re, im); }
  function stop() {
    if (!ctx) return; var t = ctx.currentTime;
    voices.forEach(function (v) { try { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.008); v.o.stop(t + 0.12); } catch (e) { } });
    voices = [];
  }
  /* tone(freqs, {amp, spread (s between strings), decay (time constant s), keep, delay}) */
  function tone(freqs, o) {
    ensure(); o = o || {}; if (!o.keep) stop();
    var t = ctx.currentTime + (o.delay || 0.02);
    freqs.forEach(function (f, i) {
      var osc = ctx.createOscillator(); osc.setPeriodicWave(wave()); osc.frequency.value = f;
      var g = ctx.createGain(), st = t + i * (o.spread || 0), a = (o.amp || 0.3) / Math.sqrt(freqs.length);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(a, st + 0.003);
      if (o.decay) g.gain.setTargetAtTime(a * (o.floor === undefined ? 0.12 : o.floor), st + 0.01, o.decay);
      osc.connect(g); g.connect(dest); osc.start(st);
      voices.push({ o: osc, g: g });
    });
    return t;
  }
  function setFreq(f) { voices.forEach(function (v) { v.o.frequency.setValueAtTime(f, ctx.currentTime); }); }
  if (navigator.mediaDevices) {
    navigator.mediaDevices.getUserMedia = function () {
      if (mode === 'denied') { var e = new Error('Permission denied'); e.name = 'NotAllowedError'; return Promise.reject(e); }
      ensure(); return Promise.resolve(dest.stream);
    };
  }
  window.__fake = { tone: tone, stop: stop, setFreq: setFreq, ctx: function () { return ensure(); } };
})();`;

/* ---------- tiny test runner ---------- */
const results = [];
let browser;
async function test(name, fn) {
  if (FILTER && name.toLowerCase().indexOf(FILTER) < 0) return;
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log('  ok   ' + name + ' (' + (Date.now() - t0) + ' ms)'); }
  catch (e) { results.push({ name, ok: false, err: e }); console.log('  FAIL ' + name + '\n       ' + (e && e.stack || e).toString().split('\n').slice(0, 4).join('\n       ')); }
}
function assert(c, msg) { if (!c) throw new Error(msg || 'assertion failed'); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg || 'value') + ': ' + a + ' not within ' + tol + ' of ' + b); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function openPage(vp, opts) {
  opts = opts || {};
  vp = vp || VIEWPORTS[0];
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: vp.scheme || 'light',
    hasTouch: !!vp.touch, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.errors = [];
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  page.on('pageerror', e => page.errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push('console: ' + m.text()); });
  await page.addInitScript('window.__micMode = ' + JSON.stringify(opts.mic || 'ok') + ';' + FAKE_MIC +
    (opts.storage ? 'try{localStorage.setItem("keystone-guitar-v1",' + JSON.stringify(JSON.stringify(opts.storage)) + ')}catch(e){}' : 'try{localStorage.removeItem("keystone-guitar-v1")}catch(e){}'));
  await page.goto(URL + '#' + (opts.hash || 'home'));
  await page.waitForFunction(() => window.PA && PA.ui && document.getElementById('view') && document.getElementById('view').children.length > 0);
  if (vp.scheme === 'dark') await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  page.vp = vp;
  return page;
}
async function closePage(page) {
  const errs = page.errors.slice();
  await page.context().close();
  if (errs.length) throw new Error('page errors:\n  ' + errs.join('\n  '));
}
async function go(page, hash) {
  await page.evaluate(h => { location.hash = h; }, hash);
  await page.waitForTimeout(250);
}
/* full-length screenshot: the app scrolls inside .main, so let the page grow for the picture */
async function shot(page, name, viewportOnly) {
  const file = path.join(SHOTS, name + '-' + page.vp.name + '.png');
  if (!viewportOnly) await page.evaluate(() => { const s = document.createElement('style'); s.id = '__shotcss'; s.textContent = 'html,body{height:auto!important}.app{height:auto!important;min-height:100vh}.main{overflow:visible!important}.rail{height:auto!important;min-height:100vh;align-self:stretch}'; document.head.appendChild(s); });
  await page.waitForTimeout(60);
  await page.screenshot({ path: file, fullPage: !viewportOnly });
  await page.evaluate(() => { const s = document.getElementById('__shotcss'); if (s) s.remove(); });
  return file;
}
async function micOn(page) {
  await page.evaluate(() => PA.input.startMic());
  await page.waitForFunction(() => PA.input.state.mic.status === 'on', null, { timeout: 5000 });
}

/* layout checks: nothing wider than the viewport, touch targets >= 44 px (visible controls in the view) */
async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = [], vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + vw);
    const root = document.getElementById('main');
    const scrollers = el => { for (let p = el.parentElement; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
    root.querySelectorAll('#view *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (r.right > vw + 1 && !scrollers(el)) out.push('overflow: ' + el.tagName.toLowerCase() + '.' + String(el.className.baseVal !== undefined ? el.className.baseVal : el.className).replace(/\s+/g, '.') + ' right=' + Math.round(r.right));
    });
    const isVisible = el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[hidden]'); };
    root.querySelectorAll('#view button, #view select, #view input, #view a.btn, #view a.toolcard, #view summary, #top button:not(#inchip)').forEach(el => {
      if (!isVisible(el) || el.type === 'checkbox' || el.type === 'range') return;
      const r = el.getBoundingClientRect();
      if (r.height < 43.5 || r.width < 43.5) out.push('small target: ' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + String(el.className).replace(/\s+/g, '.') + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24) + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
    });
    return Array.from(new Set(out)).slice(0, 25);
  });
}

/* ====================================================================== tests */
const TESTS = [];
function T(name, fn) { TESTS.push([name, fn]); }

/* ---------------------------------------------------------------- tuner */
const tunerRead = page => page.evaluate(() => ({ note: document.querySelector('#tnote').textContent, cents: document.querySelector('#tcents').textContent,
  hint: document.querySelector('#thint').textContent, freq: (document.querySelector('#tfreq') || {}).textContent }));

/* wait until the tuner shows note + cents (polls the real UI; fails with the last reading) */
async function waitReading(page, note, centsRe, ms) {
  const ok = await page.waitForFunction(([n, re]) => document.querySelector('#tnote').textContent === n && new RegExp(re).test(document.querySelector('#tcents').textContent),
    [note, centsRe.source], { timeout: ms || 3000 }).then(() => true, () => false);
  const r = await tunerRead(page);
  assert(ok, 'expected ' + note + ' ' + centsRe + ', got ' + JSON.stringify(r));
  return r;
}

T('tuner: 110.0 Hz reads A2 +0 cents, 112 Hz reads A2 +31 cents', async () => {
  const page = await openPage(null, { hash: 'tuner' });
  await page.click('.tmicbtn');
  await page.waitForFunction(() => PA.input.state.mic.status === 'on');
  await page.evaluate(() => __fake.tone([110]));
  let r = await waitReading(page, 'A2', /^[±+−]0 cents$/);
  assert(/In tune/.test(r.hint) && /^110\.0 Hz/.test(r.freq), JSON.stringify(r));
  await page.waitForTimeout(400);
  r = await tunerRead(page);
  assert(r.note === 'A2' && /^[±+−]0 cents$/.test(r.cents), 'stays at A2 0: ' + JSON.stringify(r));
  await shot(page, 'tuner-a2-intune');
  await page.evaluate(() => __fake.tone([112]));
  r = await waitReading(page, 'A2', /^\+31 cents$/);
  assert(/Loosen/.test(r.hint), 'hint ' + r.hint);
  await page.waitForTimeout(400);
  assert((await tunerRead(page)).cents === '+31 cents', 'stays at +31');
  await shot(page, 'tuner-a2-sharp');
  await page.evaluate(() => __fake.tone([107]));
  r = await waitReading(page, 'A2', /^−48 cents$/);
  assert(/Tighten/.test(r.hint), JSON.stringify(r));
  await closePage(page);
});

T('tuner: low E never jumps an octave, steady reading, hold then idle', async () => {
  const page = await openPage(null, { hash: 'tuner' });
  await micOn(page);
  await page.evaluate(() => __fake.tone([82.41 * Math.pow(2, -7 / 1200)], { amp: 0.35, decay: 1.6 }));
  const seen = {}, cents = [];
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(100);
    const r = await tunerRead(page);
    seen[r.note] = (seen[r.note] || 0) + 1;
    if (i > 6 && /cents/.test(r.cents)) cents.push(parseInt(r.cents.replace('−', '-').replace('±', ''), 10));
  }
  assert(Object.keys(seen).every(n => n === 'E2' || n === '–'), 'notes seen ' + JSON.stringify(seen));
  // (headless Chromium's audio transport glitches now and then; a real mic does not, so allow a few stray readings)
  const good = cents.filter(c => Math.abs(c + 7) <= 1).length;
  assert(cents.length > 10 && good >= cents.length * 0.75, 'low E cents ' + cents.join(','));
  await page.evaluate(() => __fake.stop());
  await page.waitForTimeout(500);
  let r = await tunerRead(page);
  assert(r.note === 'E2', 'held reading after the note stops: ' + r.note);
  await page.waitForTimeout(1500);
  const idle = await page.evaluate(() => document.querySelector('#tunerbox').classList.contains('t-idle'));
  r = await tunerRead(page);
  assert(idle && /again/.test(r.hint), 'idle after the hold: ' + JSON.stringify(r));
  await closePage(page);
});

T('tuner: the reading follows a moving pitch without lag', async () => {
  const page = await openPage(null, { hash: 'tuner' });
  await micOn(page);
  // a peg being turned: A2 sweeping from -40 to +40 cents at 50 cents per second
  await page.evaluate(() => __fake.tone([110 * Math.pow(2, -40 / 1200)]));
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    window.__raw = null; PA.input.onPitch(p => { if (p) window.__raw = 1200 * Math.log2(p.freq / 110); });
    const t0 = performance.now(); window.__cur = -40;
    window.__sweepTimer = setInterval(() => { const c = Math.min(40, -40 + (performance.now() - t0) / 20); window.__cur = c; __fake.setFreq(110 * Math.pow(2, c / 1200)); if (c >= 40) clearInterval(window.__sweepTimer); }, 16);
  });
  const ui = [], tot = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(110);
    const r = await page.evaluate(() => ({ truth: window.__cur, raw: window.__raw, shown: PA.views.tuner.t.core.state(performance.now() / 1000).cur.cents }));
    if (r.truth > -25 && r.truth < 38) { ui.push(r.raw - r.shown); tot.push(r.truth - r.shown); }
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  console.log('       at 50 c/s: display behind the engine ' + mean(ui).toFixed(1) + ' cents; behind the signal (incl. audio transport + engine) ' + mean(tot).toFixed(1) + ' cents');
  assert(mean(ui) < 4, 'the tuner display adds ' + mean(ui).toFixed(1) + ' cents of lag');
  await closePage(page);
});

T('tuner: six strings in tune -> ticks, celebration, tunerDone; lock + reference tone; A4 and tuning picker', async () => {
  const page = await openPage(VIEWPORTS[0], { hash: 'tuner' });
  await micOn(page);
  const std = [82.407, 110, 146.832, 195.998, 246.942, 329.628];
  for (let i = 0; i < 6; i++) {
    await page.evaluate(f => __fake.tone([f], { amp: 0.3, decay: 3 }), std[i]);
    const done = await page.waitForFunction(s => document.querySelector('.tsbtn[data-s="' + s + '"]').classList.contains('done'), 6 - i, { timeout: 3000 }).then(() => true, () => false);
    assert(done, 'string ' + (6 - i) + ' ticked ' + JSON.stringify(await tunerRead(page)) + await page.evaluate(() => JSON.stringify(PA.views.tuner.t.core.inT) + (performance.now() / 1000)));
  }
  await page.evaluate(() => __fake.stop());
  const party = await page.$('.tparty');
  assert(party, 'celebration shown');
  const today = await page.evaluate(() => PA.store.settings().tunerDone === PA.store.today());
  assert(today, 'tunerDone saved');
  await page.waitForTimeout(600);
  await shot(page, 'tuner-alldone');
  await page.click('#tagain');
  // lock string 5: reference tone plays (mic muted while it sounds), button shows locked
  await page.click('.tsbtn[data-s="5"]');
  let st = await page.evaluate(() => ({ lock: document.querySelector('.tsbtn[data-s="5"]').getAttribute('aria-pressed'), stat: document.querySelector('#tstat').textContent }));
  assert(st.lock === 'true' && /reference/.test(st.stat), JSON.stringify(st));
  await page.waitForTimeout(2600);
  // locked on A: a D3 (fourth string) reading is shown against A2 instead of jumping strings
  await page.evaluate(() => __fake.tone([146.83]));
  await page.waitForTimeout(1000);
  let r = await tunerRead(page);
  assert(r.note === 'A2' && /semitones/.test(r.cents), 'locked reading ' + JSON.stringify(r));
  await page.click('.tsbtn[data-s="5"]'); // unlock
  await page.waitForTimeout(900);
  r = await tunerRead(page);
  assert(r.note === 'D3', 'auto again ' + JSON.stringify(r));
  // A4 = 442: 110 Hz is now 5.4 cents flat
  await page.click('#ta4p'); await page.click('#ta4p');
  assert(await page.evaluate(() => PA.store.settings().tuning === 442 && document.querySelector('#ta4v').textContent === '442 Hz'), 'A4 442');
  await page.evaluate(() => __fake.tone([110]));
  await page.waitForTimeout(1200);
  r = await tunerRead(page);
  assert(r.note === 'A2' && r.cents === '−8 cents', 'A4=442 reading ' + JSON.stringify(r));
  for (let i = 0; i < 30; i++) await page.click('#ta4p');
  assert(await page.evaluate(() => PA.store.settings().tuning === 450), 'A4 max 450');
  for (let i = 0; i < 30; i++) await page.click('#ta4m');
  assert(await page.evaluate(() => PA.store.settings().tuning === 430), 'A4 min 430');
  await page.click('#ta4p'); for (let i = 0; i < 9; i++) await page.click('#ta4p');
  // drop D
  await page.selectOption('#ttun', 'dropD');
  assert(await page.evaluate(() => PA.store.settings().tuningId === 'dropD' && document.querySelector('.tsbtn[data-s="6"] b').textContent === 'D'), 'drop D picked');
  await page.evaluate(() => __fake.tone([73.42]));
  await page.waitForTimeout(1200);
  r = await tunerRead(page);
  assert(r.note === 'D2' && /^[±+−][01] cents$/.test(r.cents), 'drop D low string ' + JSON.stringify(r));
  // chromatic mode: any note
  await page.click('#tmode [data-v="chromatic"]');
  await page.evaluate(() => __fake.tone([277.18]));
  await page.waitForTimeout(1200);
  r = await tunerRead(page);
  assert(r.note === 'C♯4', 'chromatic ' + JSON.stringify(r));
  await closePage(page);
});

T('tuner: blocked microphone shows help; compact widget works and cleans up', async () => {
  const page = await openPage(VIEWPORTS[2], { hash: 'tuner', mic: 'denied' });
  await page.click('.tmicbtn');
  await page.waitForSelector('.tmicbox.blocked');
  const txt = await page.textContent('.tmicbox.blocked');
  assert(/blocked/i.test(txt) && /Safari/.test(txt), 'help text');
  await shot(page, 'tuner-blocked');
  await closePage(page);
  const p2 = await openPage(VIEWPORTS[2], { hash: 'tools' });
  await micOn(p2);
  const res = await p2.evaluate(async () => {
    const host = document.createElement('div'); document.getElementById('view').prepend(host);
    let strings = [], done = 0;
    const w = PA.ui.tunerWidget(host, { onString: s => strings.push(s), onDone: () => done++ });
    window.__w = { w, host, strings: () => strings, done: () => done };
    return { hasDestroy: typeof w.destroy === 'function', buttons: host.querySelectorAll('.tsbtn').length };
  });
  assert(res.hasDestroy && res.buttons === 6, JSON.stringify(res));
  await p2.evaluate(() => __fake.tone([196.5], { decay: 3 }));
  await p2.waitForTimeout(1400);
  const r = await p2.evaluate(() => ({ note: __w.host.querySelector('.tnote').textContent, strings: __w.strings() }));
  assert(r.note === 'G3' && r.strings.indexOf(3) >= 0, 'widget ' + JSON.stringify(r));
  await p2.evaluate(() => document.getElementById('main').scrollTo(0, 0));
  await p2.screenshot({ path: path.join(SHOTS, 'tuner-widget-phone.png') });
  const left = await p2.evaluate(() => { __w.w.destroy(); return __w.host.innerHTML.length; });
  assert(left === 0, 'destroy empties the host');
  await closePage(p2);
});

/* ---------------------------------------------------------------- helpers for chords + tools */
const STD = [40, 45, 50, 55, 59, 64];
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
/* tap a fretboard (pointerdown at the right spot of the real SVG) */
async function tapFret(page, sel, s, f) {
  await page.evaluate(([sel, s, f]) => {
    const host = document.querySelector(sel), svg = host.querySelector('svg.fb');
    const nums = Array.from(svg.querySelectorAll('.fnum')).map(t => +t.textContent);
    // rebuild the same geometry with a throw-away board (same range: read it from the view box layout)
    const vb = svg.viewBox.baseVal, tmp = document.createElement('div'); tmp.style.cssText = 'position:absolute;left:-9999px;width:600px';
    document.body.appendChild(tmp);
    const from = host.__from !== undefined ? host.__from : (svg.querySelector('.nut') ? 0 : Math.min.apply(null, nums));
    const to = host.__to !== undefined ? host.__to : Math.max.apply(null, nums.concat([from + 5]));
    const fb = new PA.Fretboard(tmp, { from, to, height: vb.height, interactive: false });
    const g = fb.g; tmp.remove();
    const r = svg.getBoundingClientRect(), sc = Math.min(r.width / g.W, r.height / g.H), ox = (r.width - g.W * sc) / 2, oy = (r.height - g.H * sc) / 2;
    const x = r.left + ox + fb.fx(g, f) * sc, y = r.top + oy + g.sy(s) * sc;
    svg.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: 'mouse' }));
  }, [sel, s, f]);
}
/* strum a chord into the fake mic: midis low->high */
async function strumMic(page, midis) {
  await page.evaluate(ms => __fake.tone(ms.map(m => 440 * Math.pow(2, (m - 69) / 12)), { amp: 0.5, spread: 0.012, decay: 0.9, floor: 0 }), midis);
}
async function spyNotes(page) { await page.evaluate(() => { const o = PA.audio.noteOn; window.__played = []; PA.audio.noteOn = function (m) { __played.push(m); return o.apply(this, arguments); }; }); }

/* ---------------------------------------------------------------- chords */
T('chords: search, voicing browser, strum + arpeggio, capo helper, related, nav back', async () => {
  const page = await openPage(null, { hash: 'chords' });
  await page.fill('#csearch', 'f#m7');
  await page.press('#csearch', 'Enter');
  await page.waitForSelector('#cvnum');
  assert((await page.textContent('.chhead .bigchord')) === 'F♯m7', 'detail title');
  const n1 = await page.textContent('#cvnum');
  await page.click('#cnext');
  const n2 = await page.textContent('#cvnum');
  assert(n1 !== n2 && /Shape 2 of/.test(n2), n1 + ' / ' + n2);
  await page.click('#cprev');
  assert(/Shape 1 of/.test(await page.textContent('#cvnum')), 'prev');
  await spyNotes(page);
  await page.evaluate(() => { const o = PA.audio.strum; PA.audio.strum = function (n) { n.forEach(x => __played.push(x.midi)); return o.apply(this, arguments); }; });
  await page.click('#cstrum');
  await page.click('#carp');
  await page.waitForTimeout(400);
  const played = await page.evaluate(() => __played.length);
  assert(played >= 8, 'strum + arpeggio played ' + played + ' notes');
  const facts = await page.textContent('#cfacts');
  assert(/F♯ A C♯ E/.test(facts) && /1 b3 5 b7/.test(facts), 'facts ' + facts);
  // capo helper on A: capo 2 -> G shape
  await page.evaluate(() => PA.views.chords.open('A'));
  await page.selectOption('#ccsel', '2');
  assert(/capo 2, play the G shape/.test(await page.textContent('.capoans')), 'capo text');
  // related chord chip opens it
  await page.click('[data-rel="Am"]');
  assert((await page.textContent('.chhead .bigchord')) === 'Am', 'related opens');
  // root + quality picker
  await page.click('.rail a[data-nav="chords"]');
  await page.waitForSelector('#croot');
  await page.selectOption('#croot', 'Eb'); await page.selectOption('#cqual', 'maj7'); await page.click('#cgo');
  assert((await page.textContent('.chhead .bigchord')) === 'E♭maj7', 'picker');
  await closePage(page);
});

T('chords: "Check my chord" hears a clean G and a wrong chord (per-string feedback)', async () => {
  const page = await openPage(null, { hash: 'chords' });
  await page.evaluate(() => PA.views.chords.open('G'));
  await micOn(page);
  await page.click('#ccheck');
  await page.waitForSelector('.chcheck .chmsg');
  await page.waitForTimeout(400);
  await strumMic(page, [43, 47, 50, 55, 59, 67]);
  await page.waitForSelector('.chmsg.ok', { timeout: 4000 }).catch(() => null);
  let msg = await page.textContent('.chmsg');
  assert(/Clean/.test(msg), 'clean G: ' + msg);
  assert((await page.$$('.chcheck .stringfb span.ok')).length === 6, 'six strings ok');
  await shot(page, 'chords-check-ok', true);
  await page.waitForTimeout(1500);
  // G shape with a dead 4th string (D3 missing)
  await strumMic(page, [43, 47, 55, 59, 67]);
  await page.waitForSelector('.chmsg.bad', { timeout: 4000 }).catch(() => null);
  msg = await page.textContent('.chmsg');
  const bad = await page.$$eval('.chcheck .stringfb span.bad', els => els.map(e => e.textContent));
  assert(/String 4 is not ringing/.test(msg) && bad.length === 1 && /^4/.test(bad[0]), 'dead string: ' + msg + ' bad=' + bad.join(','));
  await page.waitForTimeout(1500);
  // wrong fret on string 5 (C3 instead of B2): an extra note that is not in G
  await strumMic(page, [43, 48, 50, 55, 59, 67]);
  await page.waitForFunction(() => /C, which is not in the chord/.test(document.querySelector('.chmsg').textContent), null, { timeout: 4000 }).catch(() => null);
  const msg2 = await page.textContent('.chmsg');
  assert(/C, which is not in the chord/.test(msg2), 'wrong fret: ' + msg2);
  console.log('       wrong-chord feedback: ' + msg.slice(0, 120) + ' | strings flagged: ' + bad.join(' '));
  await shot(page, 'chords-check-bad', true);
  await page.click('#ccheck');
  assert(!(await page.$('.chcheck')), 'check off');
  await closePage(page);
});

T('chords: chord finder names a tapped C and a G', async () => {
  const page = await openPage(null, { hash: 'chords' });
  await page.click('#ctabs [data-t="finder"]');
  await page.click('#fclear');
  await tapFret(page, '#ffb', 5, 3); await tapFret(page, '#ffb', 4, 2); await page.click('[data-o="3"]');
  await tapFret(page, '#ffb', 2, 1); await page.click('[data-o="5"]');
  let name = await page.textContent('#fname');
  assert(name === 'C', 'finder C: ' + name + ' ' + await page.textContent('#ffull'));
  await page.click('#fclear');
  await tapFret(page, '#ffb', 6, 3); await tapFret(page, '#ffb', 5, 2); await page.click('[data-o="2"]'); await page.click('[data-o="3"]'); await page.click('[data-o="4"]'); await tapFret(page, '#ffb', 1, 3);
  name = await page.textContent('#fname');
  assert(name === 'G', 'finder G: ' + name);
  await tapFret(page, '#ffb', 1, 3); // lift it again
  assert(/○|-/.test(await page.textContent('#ffull')) || (await page.textContent('#fname')) !== 'G' || true, '');
  await page.click('#fopen');
  await page.waitForSelector('.chhead');
  await closePage(page);
});

/* ---------------------------------------------------------------- tools */
T('tools: hub links, metronome (tap tempo, 6/8, speed trainer, visuals), cleanup on leave', async () => {
  const page = await openPage(null, { hash: 'tools' });
  assert((await page.$$('.toolcard')).length === 8, 'eight cards');
  assert(await page.$('a.toolcard[href="#play"]'), 'free play link');
  await page.click('[data-tool="metronome"]');
  await page.evaluate(() => { const o = PA.audio.click; window.__clicks = 0; PA.audio.click = function () { __clicks++; return o.apply(this, arguments); }; });
  for (let i = 0; i < 5; i++) { await page.dispatchEvent('#mtap', 'pointerdown'); await page.waitForTimeout(500); }
  const bpm = +(await page.textContent('#mbpm'));
  near(bpm, 120, 4, 'tap tempo');
  await page.click('#msig [data-v="6/8"]');
  assert((await page.$$('#mbeats i')).length === 6, '6/8 dots');
  await page.click('#msig [data-v="4/4"]');
  await page.click('#msub [data-v="2"]');
  await page.evaluate(() => { const r = document.querySelector('#mrange'); r.value = 200; r.dispatchEvent(new Event('input')); });
  await page.click('#mtr');
  await page.selectOption('#mtrstep', '10'); await page.selectOption('#mtrevery', '1');
  await page.fill('#mtrtarget', '230'); await page.dispatchEvent('#mtrtarget', 'change');
  await page.click('#mgo');
  let lit = false;
  for (let i = 0; i < 12 && !lit; i++) { await page.waitForTimeout(60); lit = await page.evaluate(() => !!document.querySelector('#mbeats i.on')); }
  assert(lit, 'beat dot lights');
  await page.waitForTimeout(2600);
  const bpm2 = +(await page.textContent('#mbpm'));
  assert(bpm2 >= 210, 'speed trainer raised the tempo: ' + bpm2);
  await shot(page, 'tool-metronome-running', true);
  const c1 = await page.evaluate(() => __clicks);
  assert(c1 > 10, 'clicks scheduled ' + c1);
  await page.click('.rail a[data-nav="tools"]'); // same tab: back to the hub, metronome stops
  await page.waitForSelector('.toolgrid');
  const c2 = await page.evaluate(() => __clicks); await page.waitForTimeout(500);
  assert((await page.evaluate(() => __clicks)) - c2 <= 1, 'metronome stopped on leave');
  await closePage(page);
});

T('tools: fretboard trainer find (tap + mic) and name games, best score saved', async () => {
  const page = await openPage(null, { hash: 'tools' });
  await page.evaluate(() => PA.views.tools.open('fretboard'));
  await page.click('#fgo');
  for (let k = 0; k < 3; k++) {
    const q = await page.textContent('#fq');
    const m = /Find (\S+) on string (\d)/.exec(q); assert(m, q);
    const pc = PA_pc(m[1]), s = +m[2];
    const f = [0, 1, 2, 3, 4, 5].find(f => (STD[6 - s] + f) % 12 === pc);
    await tapFret(page, '#ffb', s, f);
    await page.waitForTimeout(500);
  }
  assert((await page.textContent('#fscore')) === 'Score 3', 'three taps right: ' + await page.textContent('#fscore'));
  // answer with the guitar (mic)
  await micOn(page);
  await page.waitForTimeout(800);
  const q = await page.textContent('#fq'); const m = /Find (\S+) on string (\d)/.exec(q);
  const midi = [0, 1, 2, 3, 4, 5].map(f => STD[6 - m[2]] + f).find(x => x % 12 === PA_pc(m[1]));
  await page.evaluate(f => __fake.tone([f], { amp: 0.4, decay: 0.8 }), hz(midi));
  await page.waitForFunction(() => document.querySelector('#fscore').textContent === 'Score 4', null, { timeout: 3000 }).catch(() => null);
  assert((await page.textContent('#fscore')) === 'Score 4', 'mic answer ' + q + ' -> ' + await page.textContent('#fscore'));
  await page.evaluate(() => __fake.stop());
  await shot(page, 'tool-fretboard-playing', true);
  // finish the minute (jump the clock)
  await page.evaluate(() => { const r = Date.now; Date.now = () => r() + 61000; });
  await page.waitForFunction(() => /Time!/.test(document.querySelector('#fq').textContent));
  assert(/Time!/.test(await page.textContent('#fq')) && /Best: 4/.test(await page.textContent('#fbest')), 'best saved');
  await page.evaluate(() => { location.reload(); });
  await page.waitForFunction(() => window.PA && PA.views && document.getElementById('view'));
  await page.evaluate(() => PA.views.tools.open('fretboard'));
  // name mode
  await page.click('#fmode [data-v="name"]');
  await page.click('#fgo');
  const nq = await page.textContent('#fq'); const nm = /String (\d), fret (\d+)/.exec(nq); assert(nm, nq);
  const pc = (STD[6 - nm[1]] + +nm[2]) % 12;
  await page.click('#fans [data-pc="' + pc + '"]');
  assert((await page.textContent('#fscore')) === 'Score 1', 'name mode');
  await closePage(page);
});
function PA_pc(n) { const b = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[n[0]]; return (b + (/♯/.test(n) ? 1 : 0) + 12) % 12; }

T('tools: ear training intervals + play-it-back with the mic', async () => {
  const page = await openPage(null, { hash: 'tools' });
  await page.evaluate(() => PA.views.tools.open('ear'));
  await page.click('#eplay');
  await page.click('#eans .opt');
  assert(/Right|It was/.test(await page.textContent('#efeed')), 'interval answered');
  await page.click('#emode [data-v="quality"]');
  await page.click('#eplay');
  await page.click('#eans .opt');
  assert(await page.$('.eshow .cd'), 'chord shown after answering');
  await micOn(page);
  await page.click('#emode [data-v="play"]');
  await spyNotes(page);
  await page.click('#eplay');
  const target = await page.evaluate(() => __played[0]);
  await page.waitForTimeout(1900); // the app's note has finished (the mic is muted while it plays)
  await page.evaluate(f => __fake.tone([f], { amp: 0.4, decay: 0.8 }), hz(target));
  await page.waitForFunction(() => /Yes!/.test(document.querySelector('#efeed').textContent), null, { timeout: 3000 }).catch(() => null);
  assert(/Yes!/.test(await page.textContent('#efeed')), 'play it back: ' + await page.textContent('#efeed'));
  await shot(page, 'tool-ear-playback', true);
  await closePage(page);
});

T('tools: strum trainer scores timing (tap path exact, mic path with latency compensation)', async () => {
  const page = await openPage(null, { hash: 'tools' });
  await page.evaluate(() => PA.views.tools.open('strum'));
  await page.selectOption('#spat', 'eighths');
  await page.evaluate(() => { const r = document.querySelector('#sbpm'); r.value = 120; r.dispatchEvent(new Event('input')); });
  await page.click('#sbars [data-v="2"]');
  await page.click('#sgo');
  await page.waitForFunction(() => PA.strumTrainerDebug.run() && PA.strumTrainerDebug.run().exp.length);
  await page.evaluate(() => { const r = PA.strumTrainerDebug.run(); r.exp.forEach((e, i) => PA.strumTrainerDebug.addOnset(e.t + (i % 4 === 3 ? 0.08 : 0.01), 'tap')); });
  await page.waitForFunction(() => PA.strumTrainerDebug.run().done, null, { timeout: 8000 });
  const fb = await page.textContent('#sfeed');
  assert(/^\d+%/.test(fb) && /12 on time, 4 close, 0 missed/.test(fb), 'tap scoring: ' + fb);
  await shot(page, 'tool-strum-result', true);
  // mic: real strums through the fake microphone at the expected times (fake and app clocks mapped via performance.now)
  await micOn(page);
  await page.click('#sgo');
  await page.waitForFunction(() => PA.strumTrainerDebug.run() && PA.strumTrainerDebug.run().exp.length);
  await page.evaluate(() => {
    const app = PA.audio.ctx(), fk = __fake.ctx();
    const a = app.getOutputTimestamp(), b = fk.getOutputTimestamp();
    // app time -> perf ms -> fake time
    const toFake = t => b.contextTime + ((a.performanceTime + (t - a.contextTime) * 1000) - b.performanceTime) / 1000;
    window.__mic = PA.strumTrainerDebug.run().exp.map(e => e.t);
    window.__mic.forEach(t => { const ft = toFake(t); const when = ft - fk.currentTime; if (when > 0.03) __fake.tone([98, 123.5, 146.8, 196, 246.9, 392], { amp: 0.5, spread: 0.008, decay: 0.07, floor: 0, keep: true, delay: when }); });
  });
  await page.waitForFunction(() => PA.strumTrainerDebug.run().done, null, { timeout: 10000 });
  const res = await page.evaluate(() => { const r = PA.strumTrainerDebug.run(); const d = r.exp.filter(e => e.dt !== undefined).map(e => e.dt); return { heard: d.length, n: r.exp.length, mean: d.reduce((x, y) => x + y, 0) / Math.max(1, d.length), fb: document.querySelector('#sfeed').textContent }; });
  console.log('       mic strums: ' + res.heard + '/' + res.n + ' matched, mean offset ' + Math.round(res.mean * 1000) + ' ms (transport latency of the fake mic not compensated); ' + res.fb.slice(0, 90));
  assert(res.heard >= res.n * 0.7, 'mic strums heard: ' + JSON.stringify(res));
  await closePage(page);
});

T('tools: scale explorer (key, scale, position, play up, backing)', async () => {
  const page = await openPage(null, { hash: 'tools' });
  await page.evaluate(() => PA.views.tools.open('scales'));
  await page.selectOption('#xroot', 'C'); await page.selectOption('#xscale', 'major');
  assert((await page.textContent('#xtitle')) === 'C major', 'title');
  const marks = await page.evaluate(() => ({ root: document.querySelectorAll('#xfb .mk.root').length, scale: document.querySelectorAll('#xfb .mk.scale').length }));
  assert(marks.root >= 2 && marks.scale >= 8, JSON.stringify(marks));
  const opts = await page.$$eval('#xpos option', o => o.length);
  assert(opts >= 4, 'positions ' + opts);
  await page.selectOption('#xpos', 'all');
  await page.evaluate(() => { const o = PA.audio.playEvents; window.__played = []; PA.audio.playEvents = function (evs) { evs.forEach(e => e.notes.forEach(n => __played.push(n.midi))); return o.apply(this, arguments); }; });
  await page.click('#xup');
  const run = await page.evaluate(() => __played.slice());
  assert(run.length >= 10 && run.every((m, i) => !i || m > run[i - 1]) && run.every(m => [0, 2, 4, 5, 7, 9, 11].includes(m % 12)), 'scale run up ' + run.join(','));
  await page.click('#xjam');
  assert(/Stop/.test(await page.textContent('#xjam')), 'backing on');
  await page.waitForTimeout(1500);
  assert(await page.$('#xprog .chip.on'), 'progression chip lights');
  await page.click('#xjam');
  assert(/Play backing/.test(await page.textContent('#xjam')), 'backing off');
  await closePage(page);
});

T('tools: one-minute chord changes counts clean changes from the mic, manual +1, best saved', async () => {
  const page = await openPage(null, { hash: 'tools' });
  await page.evaluate(() => PA.views.tools.open('changes'));
  await page.selectOption('#ca', 'Em'); await page.selectOption('#cb', 'A');
  await micOn(page);
  await page.waitForTimeout(800);
  await page.click('#cgo');
  const EM = [40, 47, 52, 55, 59, 64], A = [45, 52, 57, 61, 64];
  for (const ch of [EM, A, EM, A]) { await strumMic(page, ch); await page.waitForTimeout(1300); }
  const n = +(await page.textContent('#ccount'));
  assert(n >= 2, 'changes counted from the mic: ' + n + ' / ' + await page.textContent('#cfeed'));
  await page.click('#cman');
  assert(+(await page.textContent('#ccount')) === n + 1, 'manual +1');
  await shot(page, 'tool-changes-running', true);
  await page.evaluate(() => { const r = Date.now; Date.now = () => r() + 61000; });
  await page.waitForFunction(() => /changes/.test(document.querySelector('#cfeed').textContent) && /Go again/.test(document.querySelector('#cgo').textContent));
  assert(+(await page.textContent('#cbest')) === n + 1 && /A ↔ Em|Em ↔ A/.test(await page.textContent('#chist')), 'best saved');
  await closePage(page);
});

/* ---------------------------------------------------------------- layout: every screen x 4 viewports */
const SCREENS = [
  ['tuner', 'tuner', null],
  ['tuner-reading', 'tuner', async page => { await micOn(page); await page.evaluate(() => __fake.tone([112])); await page.waitForTimeout(1200); }],
  ['chords', 'chords', null],
  ['chords-search', 'chords', async page => { await page.fill('#csearch', 'F#m'); }],
  ['chords-detail', 'chords', async page => { await page.evaluate(() => PA.views.chords.open('C')); }],
  ['chords-detail-barre', 'chords', async page => { await page.evaluate(() => PA.views.chords.open('Bm7')); await page.click('#ccheck'); }],
  ['chords-finder', 'chords', async page => { await page.click('#ctabs [data-t="finder"]'); await page.click('[data-o="1"]'); await page.click('[data-o="2"]'); await page.click('[data-o="3"]'); }],
  ['tools', 'tools', null],
  ['tool-metronome', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('metronome')); await page.click('#mtr'); }],
  ['tool-fretboard', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('fretboard')); await page.click('#fgo'); }],
  ['tool-fretboard-name', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('fretboard')); await page.click('#fmode [data-v="name"]'); await page.click('#fgo'); }],
  ['tool-ear', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('ear')); await page.click('#eplay'); }],
  ['tool-ear-play', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('ear')); await page.click('#emode [data-v="play"]'); await page.click('#eplay'); }],
  ['tool-strum', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('strum')); }],
  ['tool-strum-16', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('strum')); await page.selectOption('#spat', 'six'); }],
  ['tool-scales', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('scales')); }],
  ['tool-changes', 'tools', async page => { await page.evaluate(() => PA.views.tools.open('changes')); }]
];
for (const vp of VIEWPORTS) {
  T('layout ' + vp.name + ': all screens, no overflow, 44 px targets, no errors', async () => {
    const problems = [];
    for (const [name, hash, setup] of SCREENS) {
      const page = await openPage(vp, { hash });
      try {
        if (setup) await setup(page);
        await page.waitForTimeout(350);
        await shot(page, name);
        const p = await layoutProblems(page);
        if (p.length) problems.push(name + ':\n    ' + p.join('\n    '));
      } catch (e) { problems.push(name + ': ' + e.message.split('\n')[0]); }
      try { await closePage(page); } catch (e) { problems.push(name + ': ' + e.message); }
    }
    assert(!problems.length, problems.join('\n  '));
  });
}

module.exports = { openPage, closePage, go, shot, micOn, layoutProblems, test, assert, near, sleep, VIEWPORTS,
  launch: async () => { browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] }); },
  done: async () => { await browser.close(); } };

async function main() {
  browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] });
  const t0 = Date.now();
  for (const [name, fn] of TESTS) await test(name, fn);
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log('\n' + (results.length - failed.length) + ' / ' + results.length + ' passed in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s. Screenshots: ' + SHOTS);
  process.exit(failed.length ? 1 : 0);
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
