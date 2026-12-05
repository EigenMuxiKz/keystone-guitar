const assert = require('assert');
const PA = require('./load')(['theory.js', 'guitar.js']);
const G = PA.guitar;
let r = G.parseTab('1:0/1 1:1@1/1 1:3@3/1 2:0/1 | 2:1/2 D6:3+5:2+1:3/2 3:4h/0.5 3:5p/0.5 r/1 2:8b/1 2:8r/1 5:x/1:3');
assert.strictEqual(r.notes[0].midi, 64); assert.strictEqual(r.notes[1].finger, 1);
assert.strictEqual(r.notes[5].midi, 43); assert.strictEqual(r.notes[5].dir, 'D');
assert.ok(Math.abs(r.totalBeats - (12+1/3)) < 1e-5, r.totalBeats);
assert.throws(() => G.parseTab('7:0/1')); assert.throws(() => G.parseTab('1:0')); assert.throws(() => G.parseTab('1:0+1:2/1'));
const lane = G.parseChordLane('G/4 C/2 D@1/2 | N.C./4');
assert.strictEqual(lane[2].voicing, 1); assert.strictEqual(G.laneBeats(lane), 12);
const st = G.strumEvents(lane, 'D-DU-UDU', [4,4]);
assert.strictEqual(st.filter(e=>e.t<4).length, 6); assert.strictEqual(st.filter(e=>e.t>=8).length, 0);
// assignFrets: C major scale from C3
const sc = [48,50,52,53,55,57,59,60].map((m,i)=>({t:i,d:1,midi:m}));
const a = G.assignFrets(sc);
a.forEach(n => assert.strictEqual(G.noteAt(n.s, n.f), n.midi));
assert.ok(Math.max(...a.map(n=>n.f)) <= 5, JSON.stringify(a.map(n=>n.s+':'+n.f)));
const back = G.toTab(a);
assert.deepStrictEqual(G.parseTab(back).notes.map(n=>n.midi), sc.map(n=>n.midi));
// chord
const ch = G.assignFrets([48,52,55,60,64].map(m=>({t:0,d:2,midi:m})));
assert.strictEqual(ch.length, 5);
assert.strictEqual(G.scaleRun('A minor pentatonic', 5, 8).length, 12);
console.log('guitar.test.js OK', back);
