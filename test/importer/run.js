// Importer test runner: node test/importer/run.js   (exits non-zero when a test fails)
// Optional: KG_TFJS=/path/to/node_modules/@tensorflow/tfjs also runs the Basic Pitch engine test (slow, ~30 s).
'use strict';
const SUITES = ['tab', 'chords', 'midi', 'musicxml', 'file', 'audio'];

(async () => {
  let pass = 0, fail = 0;
  const t0 = Date.now();
  for (const s of SUITES) {
    try {
      const r = await require('./' + s + '.test.js')();
      pass += r.pass; fail += r.fail;
    } catch (e) {
      fail++;
      console.log('FAIL', s, '- suite crashed:', e && e.stack || e);
    }
  }
  console.log(`\nimporter: ${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  process.exit(fail ? 1 : 0);
})();
