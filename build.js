// Build index.html: inline styles and scripts from src/ into one self-contained file.
const fs = require('fs');
const path = require('path');
const src = p => path.join(__dirname, 'src', p);
const ORDER = ['theory.js', 'guitar.js', 'chordlib.js', 'audio.js', 'store.js', 'input.js', 'pitch.js', 'importer.js', 'songs.js', 'curriculum.js',
  'ui-core.js', 'ui-fretboard.js', 'ui-diagram.js', 'ui-tab.js', 'ui-tuner.js', 'ui-steps.js', 'ui-learn.js', 'ui-songs.js', 'ui-practice.js',
  'ui-chords.js', 'ui-tools.js', 'ui-misc.js'];
let tpl = fs.readFileSync(src('index.template.html'), 'utf8');
const css = fs.readFileSync(src('styles.css'), 'utf8');
const missing = [];
const scripts = ORDER.map(f => {
  if (!fs.existsSync(src(f))) { missing.push(f); return ''; }
  let js = fs.readFileSync(src(f), 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  return `<script>/* ${f} */\n${js}\n</script>`;
}).join('\n');
tpl = tpl.replace('/*STYLES*/', () => css).replace('<!--SCRIPTS-->', () => scripts);
fs.writeFileSync(path.join(__dirname, 'index.html'), tpl);
console.log('index.html', (tpl.length / 1024).toFixed(1) + ' KB', missing.length ? 'MISSING: ' + missing.join(', ') : 'all modules present');
