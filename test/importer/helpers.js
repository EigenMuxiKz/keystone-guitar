// Shared helpers for the importer tests (Node, no dependencies).
const zlib = require('zlib');

/* ---------- tiny test runner ----------
   r.test(name, fn) queues a test (fn may be async); r.done() runs them one after another (async tests touch shared
   state such as PA.importer.config or globals, so they must not overlap) and returns {pass, fail}. */
function runner(label) {
  const r = { pass: 0, fail: 0, queue: [] };
  r.test = (name, fn) => { r.queue.push({ name, fn }); };
  r.done = async () => {
    for (const t of r.queue) {
      try { await t.fn(); r.pass++; } catch (e) {
        r.fail++;
        console.log('FAIL', label, '-', t.name, '\n   ', String(e && e.stack || e).split('\n').slice(0, 5).join('\n    '));
      }
    }
    console.log(`${label}: ${r.pass} passed, ${r.fail} failed`);
    return r;
  };
  return r;
}

/* ---------- minimal XML DOM (enough for PA.importer.fromMusicXML) ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeEnt(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] != null ? ENT[e] : m));
}
class Elem {
  constructor(name, attrs, parent) {
    this.nodeName = name; this.localName = name.includes(':') ? name.split(':')[1] : name;
    this.attrs = attrs; this.children = []; this.parent = parent; this.text = [];
  }
  get firstElementChild() { return this.children[0] || null; }
  get nextElementSibling() { if (!this.parent) return null; const s = this.parent.children; const i = s.indexOf(this); return s[i + 1] || null; }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  get textContent() { return this.text.join('') + this.children.map(c => c.textContent).join(''); }
  getElementsByTagName(n) { const out = []; const walk = e => { e.children.forEach(c => { if (c.localName === n || c.nodeName === n) out.push(c); walk(c); }); }; walk(this); return out; }
}
function parseXML(src) {
  const docRoot = new Elem('#document', {}, null);
  let cur = docRoot, i = 0, err = false;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { cur.text.push(decodeEnt(src.slice(i))); break; }
    if (lt > i) cur.text.push(decodeEnt(src.slice(i, lt)));
    if (src.startsWith('<!--', lt)) { i = src.indexOf('-->', lt) + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); cur.text.push(src.slice(lt + 9, e)); i = e + 3; continue; }
    if (src.startsWith('<?', lt)) { i = src.indexOf('?>', lt) + 2; continue; }
    if (src.startsWith('<!', lt)) { // DOCTYPE (may contain [...])
      let j = lt + 2, depth = 0;
      while (j < n && !(src[j] === '>' && depth === 0)) { if (src[j] === '[') depth++; if (src[j] === ']') depth--; j++; }
      i = j + 1; continue;
    }
    const gt = src.indexOf('>', lt);
    if (gt < 0) { err = true; break; }
    let tag = src.slice(lt + 1, gt);
    if (tag[0] === '/') {
      const name = tag.slice(1).trim();
      if (cur.nodeName !== name) { err = true; break; }
      cur = cur.parent; i = gt + 1; continue;
    }
    const selfClose = tag.endsWith('/');
    if (selfClose) tag = tag.slice(0, -1);
    const m = /^([^\s/>]+)/.exec(tag);
    const attrs = {};
    const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let a;
    while ((a = re.exec(tag.slice(m[1].length)))) attrs[a[1]] = decodeEnt(a[3] != null ? a[3] : a[4]);
    const el = new Elem(m[1], attrs, cur);
    cur.children.push(el);
    if (!selfClose) cur = el;
    i = gt + 1;
  }
  if (cur !== docRoot) err = true;
  const doc = {
    documentElement: docRoot.children[0] || null,
    getElementsByTagName: (nm) => err ? (nm === 'parsererror' ? [{}] : []) : docRoot.getElementsByTagName(nm)
  };
  return doc;
}
class DOMParser { parseFromString(s) { return parseXML(s); } }

/* ---------- MIDI writer ---------- */
function vlq(n) { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; }
function strBytes(s) { return Array.from(Buffer.from(s, 'utf8')); }
/* tracks: [{name, channel, program, notes:[{t,d,midi,vel}] (beats)}]; returns Uint8Array */
function makeMidi({ tracks, bpm = 120, ppq = 480, timeSig = [4, 4], keySig = null, format = 1 }) {
  const chunks = [];
  const hdr = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, format, 0, tracks.length + 1, (ppq >> 8) & 0xff, ppq & 0xff];
  // conductor track
  const us = Math.round(60e6 / bpm);
  const cond = [0, 0xff, 0x51, 3, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff,
    0, 0xff, 0x58, 4, timeSig[0], Math.log2(timeSig[1]), 24, 8];
  if (keySig) cond.push(0, 0xff, 0x59, 2, keySig[0] & 0xff, keySig[1]);
  cond.push(0, 0xff, 0x2f, 0);
  chunks.push(cond);
  tracks.forEach(tr => {
    const ch = tr.channel || 0, ev = [];
    tr.notes.forEach(n => {
      const on = Math.round(n.t * ppq), off = Math.round((n.t + n.d) * ppq);
      ev.push({ tick: on, data: [0x90 | ch, n.midi, Math.round((n.vel == null ? 0.8 : n.vel) * 127)], order: 1 });
      ev.push({ tick: off, data: [0x80 | ch, n.midi, 0], order: 0 });
    });
    ev.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const bytes = [];
    if (tr.name) { const nb = strBytes(tr.name); bytes.push(0, 0xff, 0x03, ...vlq(nb.length), ...nb); }
    if (tr.program != null) bytes.push(0, 0xc0 | ch, tr.program);
    let last = 0;
    ev.forEach(e => { bytes.push(...vlq(e.tick - last), ...e.data); last = e.tick; });
    bytes.push(0, 0xff, 0x2f, 0);
    chunks.push(bytes);
  });
  const out = [...hdr];
  chunks.forEach(c => { out.push(0x4d, 0x54, 0x72, 0x6b, (c.length >>> 24) & 0xff, (c.length >> 16) & 0xff, (c.length >> 8) & 0xff, c.length & 0xff, ...c); });
  return new Uint8Array(out);
}

/* ---------- zip writer (deflate) ---------- */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function makeZip(files) { // [{name, data: Buffer|string}]
  const locals = [], centrals = []; let offset = 0;
  files.forEach(f => {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const comp = zlib.deflateRawSync(data), name = Buffer.from(f.name, 'utf8'), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += 30 + name.length + comp.length;
  });
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

/* ---------- File stand-in ---------- */
class FakeFile {
  constructor(bytes, name, type) { this.bytes = typeof bytes === 'string' ? new Uint8Array(Buffer.from(bytes, 'utf8')) : bytes; this.name = name; this.type = type || ''; }
  async arrayBuffer() { return this.bytes.buffer.slice(this.bytes.byteOffset, this.bytes.byteOffset + this.bytes.byteLength); }
}

function load(extra) {
  globalThis.DOMParser = DOMParser;
  return require('../load')(['theory.js', 'guitar.js', 'chordlib.js'].concat(extra || ['importer.js']));
}

/* helpers on scores */
const tabStr = notes => notes.map(n => `${n.t}:${n.s}/${n.f}`).join(' ');
function noteAt(score, t, s) { return score.notes.find(n => Math.abs(n.t - t) < 1e-6 && n.s === s); }
function checkScore(assert, sc) {
  assert.ok(Array.isArray(sc.tuning) && sc.tuning.length === 6, 'tuning');
  assert.ok(sc.bpm > 0 && Array.isArray(sc.timeSig), 'bpm/timeSig');
  assert.ok(Array.isArray(sc.notes) && Array.isArray(sc.chords) && Array.isArray(sc.strums) && Array.isArray(sc.warnings), 'arrays');
  let prev = null;
  const onsetStrings = {};
  sc.notes.forEach(n => {
    assert.ok(n.s >= 1 && n.s <= 6, 'string ' + n.s);
    assert.ok(n.f === 'x' || (n.f >= 0 && n.f <= 24), 'fret ' + n.f);
    if (n.f !== 'x') assert.strictEqual(n.midi, sc.tuning[6 - n.s] + (sc.capo || 0) + n.f, 'midi matches string/fret');
    assert.ok(n.d > 0 && n.t >= 0, 'time');
    assert.ok(n.t + n.d <= sc.totalBeats + 1e-6, 'note inside totalBeats');
    if (prev) assert.ok(prev.t < n.t + 1e-9 && (prev.t < n.t - 1e-9 || prev.s > n.s), 'sorted by t then string desc');
    const k = n.t.toFixed(6) + ':' + n.s;
    assert.ok(!onsetStrings[k], 'two notes on one string at once');
    onsetStrings[k] = 1;
    prev = n;
  });
  const bb = sc.timeSig[0] * 4 / sc.timeSig[1];
  assert.ok(Math.abs(sc.totalBeats / bb - Math.round(sc.totalBeats / bb)) < 1e-6, 'whole bars');
  sc.chords.forEach(c => { assert.ok(c.d > 0); if (c.symbol) assert.ok(globalThis.PA.theory.parseChord(c.symbol), 'chord ' + c.symbol); });
}

module.exports = { runner, DOMParser, parseXML, makeMidi, makeZip, FakeFile, load, tabStr, noteAt, checkScore };
