// Song practice smoke test: every built-in song opens in all modes; wait mode advances on simulated input.
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.join(__dirname, '..', '..', 'index.html');
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(URL + '#songs'); await p.waitForTimeout(500);
  await p.screenshot({ path: '/tmp/shots/pr_songs.png' });
  const ids = await p.evaluate(() => PA.songs.map(s => s.id));
  let fails = 0;
  for (const id of ids) {
    await p.evaluate(id => { PA.ui.state.songId = id; PA.ui.state.lessonReturn = null; PA.ui.go('practice'); }, id);
    await p.waitForTimeout(250);
    for (const mode of ['listen', 'play', 'wait']) {
      await p.click(`[data-m="${mode}"]`);
      await p.click('#pplay'); await p.waitForTimeout(mode === 'listen' ? 600 : 300);
      if (mode === 'wait') {
        // feed the expected notes/chords as if heard
        const r = await p.evaluate(() => {
          const pl = PA.views.practice.p; let n = 0;
          const real = PA.input.chordState;
          PA.input.chordState = () => ({ ok: true, ready: true, strumT: Math.random() });
          for (let k = 0; k < 400 && pl.running; k++) {
            const tg = pl.waitTarget(); if (!tg) break;
            if (pl.strumOnly || tg.midis.length > 1) pl.waitCheckChord(); else pl.onHeard(tg.midis[0], 'mic');
            n++;
          }
          PA.input.chordState = real;
          return { n, hits: pl.hits, running: pl.running, groups: pl.groups.length, chords: pl.chords.length };
        });
        const modal = await p.$('.modal');
        if (!modal || r.hits < 1) { fails++; console.log('WAIT FAIL', id, JSON.stringify(r)); }
        if (modal) { if (id === ids[3]) await p.screenshot({ path: '/tmp/shots/pr_done.png' }); await p.click('.modal [data-close]'); }
      } else await p.click('#pplay');
    }
    if (['ode-to-joy', 'house-rising-sun', 'campfire-road', 'lagrima', 'blues-in-a'].includes(id)) {
      await p.click('[data-m="listen"]'); await p.click('#pplay'); await p.waitForTimeout(2500);
      await p.screenshot({ path: '/tmp/shots/pr_' + id + '.png' }); await p.click('#pplay');
    }
  }
  for (const [w, h, n] of [[820, 1180, 'ipad'], [390, 844, 'phone']]) {
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(() => { PA.ui.state.songId = 'house-rising-sun'; PA.ui.go('songs'); PA.ui.go('practice'); });
    await p.waitForTimeout(400);
    await p.screenshot({ path: `/tmp/shots/pr_${n}.png` });
    const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    if (ov) { fails++; console.log('OVERFLOW', n); }
  }
  console.log(ids.length, 'songs;', fails, 'failures;', errs.length, 'errors');
  errs.slice(0, 10).forEach(e => console.log(e));
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})();
