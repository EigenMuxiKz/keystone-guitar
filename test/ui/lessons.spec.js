// Lesson screens end-to-end (Playwright, plain node script):
//   node test/ui/lessons.spec.js            walk all 113 lessons + screenshots
//   node test/ui/lessons.spec.js --walk     only walk lessons     --shots  only screenshots
//   node test/ui/lessons.spec.js --only=l2-02,l2-03   walk only these lessons
// Opens every lesson, walks every step with simulated input (fretboard taps, PA.input.noteOn(midi,0.8,'mic'),
// a stubbed PA.input.chordState, timed taps for strum / rhythm), fails on page or console errors.
// Screenshots of each step type at iPad portrait, phone, desktop and dark mode go to test/ui/shots/.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');

const ROOT = path.resolve(__dirname, '..', '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const SHOTS = path.join(__dirname, 'shots', 'lessons');
const args = process.argv.slice(2);
const only = (args.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const doWalk = !args.some(a => a.startsWith('--shots'));
const doShots = !args.includes('--walk') && !only.length;
const shotKinds = (args.find(a => a.startsWith('--kinds=')) || '').slice(8).split(',').filter(Boolean);   // e.g. --kinds=play,chord
const shotVps = (args.find(a => a.startsWith('--vps=')) || '').slice(6).split(',').filter(Boolean);      // e.g. --vps=phone,ipad
const PAR = +((args.find(a => a.startsWith('--par=')) || '').slice(6) || 4);

/* ---------------------------------------------------------------- in-page driver */
const DRIVER = function () {
  const D = window.__drv = {};
  const sleep = D.sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  D.nextOn = () => { const n = $('#lpnext'); return n && !n.disabled; };
  D.fb = () => $('.stepbody .lfb');
  D.tap = function (circle) {   // a real pointerdown at the circle's centre: exercises Fretboard.hit()
    const r = circle.getBoundingClientRect(), svg = circle.ownerSVGElement;
    svg.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true }));
  };
  D.mic = midi => PA.input.noteOn(midi, 0.8, 'mic');
  let strumT = 1, stubTimer = null; const realCS = PA.input.chordState;
  D.stubChords = function (on) {
    clearInterval(stubTimer);
    if (!on) { PA.input.chordState = realCS; return; }
    PA.input.chordState = exp => ({ ok: true, score: 1, present: (exp || []).map(() => true), missing: [], extra: [], ready: true, strumT: strumT, muted: false });
    stubTimer = setInterval(() => { strumT++; }, 160);
  };
  async function until(fn, ms, every) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(every || 60); } return !!fn(); }
  D.until = until;
  /* timed taps for strum / rhythm: tap at every expected beat (+ a little human error) */
  async function timedRun(body, jitter) {
    const T = body.__test; if (!T) return 'no __test';
    $('.stepbody .lsctl .btn').click();
    await sleep(50);
    if (!T.run.running()) return 'did not start';
    const exp = T.expected.slice(); let k = 0;
    await new Promise(res => {
      (function loop() {
        if (!T.run.running()) return res();
        const b = T.run.beatNow();
        while (k < exp.length && b >= exp[k] + (jitter ? (k % 3 - 1) * 0.04 : 0)) {
          // alternate runs tap with the Space key on whatever has focus (the tap button after Start)
          if (jitter) { const t = document.activeElement || document.body; t.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); t.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); }
          else T.run.tap('tap');
          k++;
        }
        requestAnimationFrame(loop);
      })();
    });
    return 'ok';
  }
  D.solve = async function (step, li, si) {
    const type = step.type, body = $('.stepbody'), alt = (li + si) % 2;
    const log = [];
    if (type === 'read') { const b = body.querySelector('.btn'); if (b && step.tab) { b.click(); await sleep(200); b.click(); } }
    else if (type === 'listen' || type === 'improv') { const b = body.querySelector('.lsctl .btn'); b.click(); await sleep(400); b.click(); await sleep(50); }
    else if (type === 'quiz') $$('.stepbody .opt')[step.answer].click();
    else if (type === 'play' || type === 'scale') {
      for (let i = 0; i < 400 && !D.nextOn(); i++) {
        const fb = D.fb(), exp = (fb.getAttribute('data-expect') || '').split(',').filter(Boolean).map(Number);
        if (!exp.length) { D.mic(40); await sleep(30); continue; }   // dead-note group: any sound
        const cur = fb.querySelector('.mk.cur circle');
        if (alt && cur) D.tap(cur); else D.mic(exp[0]);
        await sleep(30);
      }
      if (!D.nextOn()) log.push('play/scale did not finish');
      const fbk = $('#lpfb').textContent; if (!/Well played|Smooth/.test(fbk)) log.push('feedback: ' + fbk);
    }
    else if (type === 'chord') {
      if (alt) {
        for (let r = 0; r < 12 && !D.nextOn(); r++) { const c = $('.stepbody .lfb .mk.chord circle'); if (!c) break; D.tap(c); await sleep(20); }
      } else { D.stubChords(true); await until(D.nextOn, 4000); D.stubChords(false); }
      if (!D.nextOn()) log.push('chord not passed');
    }
    else if (type === 'changes') {
      if (alt) {
        for (let r = 0; r < 200 && !D.nextOn(); r++) { const c = $('.stepbody .lfb .mk.chord circle'); if (c) D.tap(c); await sleep(20); }
      } else { D.stubChords(true); await until(D.nextOn, 15000); D.stubChords(false); }
      if (!D.nextOn()) log.push('changes not passed');
      if (!/changes done/.test($('#lpfb').textContent)) log.push('feedback: ' + $('#lpfb').textContent);
    }
    else if (type === 'strum') {
      if (D.timed > 0) { D.timed--; log.push('timed ' + await timedRun(body, alt)); log.push($('#lpfb').textContent); }
      else body.querySelector('.lselfbtn').click();
      if (!D.nextOn()) log.push('strum not passed');
    }
    else if (type === 'rhythm') { log.push('timed ' + await timedRun(body, alt)); log.push($('#lpfb').textContent); if (!D.nextOn()) log.push('rhythm not passed'); }
    else if (type === 'find') {
      if (alt) { body.querySelector('.lsctl .btn').click(); await sleep(20); }
      for (let i = 0; i < 60 && !D.nextOn(); i++) {
        const fb = D.fb(), g = fb.querySelector('.mk.ghost circle');
        if (alt && g) D.tap(g);
        else { const exp = (fb.getAttribute('data-expect') || '').split(',').filter(Boolean).map(Number); if (exp.length) D.mic(exp[0]); }
        await sleep(40);
        if (alt && !fb.querySelector('.mk.ghost') && !D.nextOn()) { body.querySelector('.lsctl .btn').click(); await sleep(20); }
      }
      if (!D.nextOn()) log.push('find not finished');
      if (!/Perfect/.test($('#lpfb').textContent)) log.push('feedback: ' + $('#lpfb').textContent);
    }
    else if (type === 'fretNote') {
      for (let i = 0; i < 40 && !D.nextOn(); i++) {
        const m = +D.fb().getAttribute('data-expect');
        if (step.mode === 'play') { if (alt) { const pc = ((m % 12) + 12) % 12; /* any spot with that pitch class */ D.mic(m); } else D.mic(m); await sleep(1250); }
        else { $$('.stepbody .lletters button')[((m % 12) + 12) % 12].click(); await sleep(800); }
      }
      if (!D.nextOn()) log.push('fretNote not finished');
      if (!/Excellent/.test($('#lpfb').textContent)) log.push('feedback: ' + $('#lpfb').textContent);
    }
    else if (type === 'tune') {
      const b = $$('.stepbody .btn').filter(x => /already tuned/.test(x.textContent))[0];
      if (!b) log.push('no already-tuned button'); else b.click();
    }
    else if (type === 'ear') {
      body.querySelector('.lsctl .btn').click();
      const T = body.__test;
      for (let i = 0; i < 40 && !D.nextOn(); i++) {
        const a = T.answer(); if (a === null) break;
        const k = T.items.indexOf(a); const o = $$('.stepbody .opt')[k];
        if (!o) { log.push('no option for ' + a); break; }
        o.click(); await sleep(950);
      }
      if (!D.nextOn()) log.push('ear not finished');
      if (!/8 of 8|(\d+) of \1 correct/.test($('#lpfb').textContent)) log.push('feedback: ' + $('#lpfb').textContent);
    }
    else if (type === 'song') { const b = body.querySelector('.lselfbtn'); if (b) b.click(); else log.push('no self-check'); }
    if (!D.nextOn()) await until(D.nextOn, 1500);
    if (!D.nextOn()) log.push('NEXT DISABLED');
    return log;
  };
  /* layout checks for the current screen */
  D.layout = function () {
    const out = [], vw = document.documentElement.clientWidth;
    const body = $('#lpbody');
    if (document.documentElement.scrollWidth > vw + 1) out.push('page overflows horizontally: ' + document.documentElement.scrollWidth + ' > ' + vw);
    if (body && body.scrollWidth > body.clientWidth + 1) out.push('lpbody overflows: ' + body.scrollWidth + ' > ' + body.clientWidth);
    $$('#view button, #view .btn, #view a.btn, #view .opt').forEach(b => {
      const r = b.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (getComputedStyle(b).visibility === 'hidden') return;
      if (r.height < 43.5 || r.width < 40) out.push('small target ' + Math.round(r.width) + 'x' + Math.round(r.height) + ': ' + (b.className + ' ' + b.textContent.trim()).slice(0, 50));
      if (r.right > vw + 1) out.push('off-screen: ' + b.textContent.trim().slice(0, 40));
    });
    $$('#view .stepbody *').forEach(e => {
      const r = e.getBoundingClientRect(); if (r.width && r.right > vw + 1 && !e.closest('.lstab, .tuner-embed')) out.push('element past right edge: ' + e.tagName + '.' + e.className);
    });
    return Array.from(new Set(out)).slice(0, 12);
  };
};

async function newPage(browser, vp, dark) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light', hasTouch: vp.width < 900 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.PA && PA.views && PA.views.home && document.querySelector('#view'));
  await page.evaluate(DRIVER);
  return { ctx, page, errors };
}

async function walk(browser) {
  const ids = await (async () => { const { ctx, page } = await newPage(browser, { width: 1280, height: 800 }); const r = await page.evaluate(() => PA.curriculum.lessons.map(l => l.id)); await ctx.close(); return r; })();
  const list = only.length ? ids.filter(i => only.includes(i)) : ids;
  const results = [], failures = [];
  let next = 0;
  async function worker(w) {
    const { ctx, page, errors } = await newPage(browser, w % 2 ? { width: 820, height: 1180 } : { width: 1280, height: 800 });
    await page.evaluate(n => { window.__drv.timed = n; }, only.length ? 99 : 3);   // real timed strum runs per worker; the rest self-check
    while (next < list.length) {
      const id = list[next++], li = ids.indexOf(id);
      const e0 = errors.length;
      const n = await page.evaluate(id => { PA.ui.openLesson(id); return PA.ui.lessonById(id).steps.length; }, id);
      await page.waitForSelector('.stepcard');
      const lres = { id, steps: [] };
      for (let si = 0; si < n; si++) {
        const pos = await page.textContent('#lpn');
        if (pos !== (si + 1) + ' / ' + n) { failures.push(id + ' step ' + si + ': position shows "' + pos + '"'); break; }
        const step = await page.evaluate(([id, si]) => PA.ui.lessonById(id).steps[si], [id, si]);
        let log;
        try { log = await page.evaluate(([s, li, si]) => window.__drv.solve(s, li, si), [step, li, si]); }
        catch (e) { log = ['EXC ' + e.message]; }
        const bad = log.filter(x => /not |NEXT|EXC|no |did|feedback/.test(x));
        if (bad.length) failures.push(id + ' step ' + (si + 1) + ' (' + step.type + '): ' + bad.join(' | '));
        lres.steps.push(step.type + (log.length ? ' [' + log.join(' | ') + ']' : ''));
        if (await page.evaluate(() => window.__drv.nextOn())) await page.click('#lpnext');
        else await page.click('#lpskip');
      }
      const done = await page.waitForSelector('.done-screen', { timeout: 3000 }).then(() => true, () => false);
      if (!done) failures.push(id + ': no done screen');
      else lres.stars = await page.evaluate(() => document.querySelectorAll('.done-screen .bigstars .off').length);
      const rec = await page.evaluate(id => PA.store.lesson(id), id);
      if (!rec || !rec.done) failures.push(id + ': not stored as done');
      else lres.result = rec.stars + '★ ' + Math.round((rec.acc !== undefined ? rec.acc : rec.best || 0) * 100) + '%';
      if (errors.length > e0) failures.push(id + ': ' + errors.slice(e0).join(' || '));
      results.push(lres);
      process.stdout.write(id + ' ' + (lres.result || '') + '  ');
    }
    await ctx.close();
  }
  await Promise.all(Array.from({ length: Math.min(PAR, list.length) }, (_, w) => worker(w)));
  console.log('\n');
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'walk-results.json'), JSON.stringify(results.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)), null, 1));
  return { count: results.length, failures };
}

/* ---------------------------------------------------------------- screenshots */
const VIEWPORTS = [
  { name: 'ipad', vp: { width: 820, height: 1180 } },
  { name: 'phone', vp: { width: 390, height: 844 } },
  { name: 'desktop', vp: { width: 1280, height: 800 } },
  { name: 'dark-ipad', vp: { width: 820, height: 1180 }, dark: true },
  { name: 'dark-phone', vp: { width: 390, height: 844 }, dark: true }
];
async function shots(browser) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const issues = [];
  for (const V of VIEWPORTS.filter(v => !shotVps.length || shotVps.includes(v.name))) {
    const { ctx, page, errors } = await newPage(browser, V.vp, V.dark);
    if (V.dark) await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); });
    const picks = await page.evaluate(() => {
      const first = {};
      PA.curriculum.lessons.forEach(l => l.steps.forEach((s, i) => {
        let k = s.type + (s.mode ? '-' + s.mode : '');
        if (s.type === 'read' && (s.chord || s.voicing)) k = 'read-chord';
        if (s.type === 'read' && s.fretboard) k = 'read-fretboard';
        if (s.type === 'read' && s.tab) k = 'read-tab';
        if (s.type === 'strum' && /.{9,}/.test(s.pattern || '')) k = 'strum-16';
        if (s.type === 'strum' && s.chords && s.chords.split('/').length > 2) k = k === 'strum-16' ? k : 'strum-lane';
        if (s.type === 'changes' && s.sequence && s.sequence.length > 3) k = 'changes-long';
        if (!first[k]) first[k] = [l.id, i];
      }));
      return first;
    });
    // home
    await page.evaluate(() => PA.ui.go('home'));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SHOTS, V.name + '-home.png') });
    await page.screenshot({ path: path.join(SHOTS, V.name + '-home-full.png'), fullPage: true });
    for (const [k, [id, idx]] of Object.entries(picks).filter(([k]) => !shotKinds.length || shotKinds.includes(k))) {
      await page.evaluate(([id, idx]) => { PA.ui.openLesson(id, { idx, scores: [] }); }, [id, idx]);
      await page.waitForSelector('.stepcard');
      await page.waitForTimeout(k.startsWith('tune') ? 400 : 150);
      const lay = await page.evaluate(() => window.__drv.layout());
      if (lay.length) issues.push(V.name + ' ' + k + ' (' + id + '#' + (idx + 1) + '): ' + lay.join('; '));
      await page.screenshot({ path: path.join(SHOTS, V.name + '-' + k + '.png') });
      // mid-exercise state for some types
      if (/^(play|chord|strum|changes|find|fretNote-name|ear-interval|quiz)$/.test(k)) {
        const step = await page.evaluate(([id, idx]) => PA.ui.lessonById(id).steps[idx], [id, idx]);
        if (k === 'quiz') await page.evaluate(() => document.querySelectorAll('.stepbody .opt')[0].click());
        else if (k === 'ear-interval') await page.evaluate(() => { document.querySelector('.stepbody .lsctl .btn').click(); const T = document.querySelector('.stepbody').__test; document.querySelectorAll('.stepbody .opt')[T.items.indexOf(T.answer())].click(); });
        else if (k === 'fretNote-name') await page.evaluate(() => document.querySelectorAll('.stepbody .lletters button')[0].click());
        else if (k === 'strum') await page.evaluate(() => document.querySelector('.stepbody .lsctl .btn').click());
        else await page.evaluate(async s => { const D = window.__drv; for (let i = 0; i < 3; i++) { const fb = D.fb(); const c = fb && fb.querySelector('.mk.cur circle, .mk.chord circle'); if (c) D.tap(c); else { const e = fb && fb.getAttribute('data-expect'); if (e) D.mic(+e.split(',')[0]); } await D.sleep(60); } }, step);
        await page.waitForTimeout(k === 'strum' ? 1500 : 250);
        await page.screenshot({ path: path.join(SHOTS, V.name + '-' + k + '-active.png') });
        if (k === 'strum') await page.evaluate(() => { const b = document.querySelector('.stepbody .lsctl .btn'); b.click(); });
      }
    }
    // done screen
    await page.evaluate(() => { PA.ui.openLesson('l1-01', { idx: 99, scores: [{ acc: 1 }, { acc: 0.8 }] }); });
    await page.waitForSelector('.done-screen');
    await page.screenshot({ path: path.join(SHOTS, V.name + '-done.png') });
    const lay = await page.evaluate(() => window.__drv.layout());
    if (lay.length) issues.push(V.name + ' done: ' + lay.join('; '));
    if (errors.length) issues.push(V.name + ' ERRORS: ' + errors.join(' || '));
    await ctx.close();
  }
  return issues;
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  let fail = 0;
  try {
    if (doWalk) {
      const t = Date.now();
      const r = await walk(browser);
      console.log('walked ' + r.count + ' lessons in ' + Math.round((Date.now() - t) / 1000) + ' s');
      if (r.failures.length) { fail = 1; console.log('FAILURES (' + r.failures.length + '):\n  ' + r.failures.join('\n  ')); }
      else console.log('all lessons OK, no page or console errors');
    }
    if (doShots) {
      const issues = await shots(browser);
      console.log('screenshots in ' + SHOTS);
      if (issues.length) { fail = 1; console.log('LAYOUT ISSUES (' + issues.length + '):\n  ' + issues.join('\n  ')); }
      else console.log('layout checks OK');
    }
  } finally { await browser.close(); }
  process.exit(fail);
})();
