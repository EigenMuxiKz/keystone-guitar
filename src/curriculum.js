/* Keystone Guitar - lesson curriculum (original content; melodies are original or public domain). */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var PA = root.PA = root.PA || {};

  /* ---------- tiny step builders (keep the data below readable) ---------- */
  function mix(s, extra) { if (extra) { for (var k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) { s[k] = extra[k]; } } } return s; }
  /* read: explanation card. extra: { chord, voicing, fretboard, tab } */
  function rd(title, html, extra) { return mix({ type: 'read', title: title, html: html }, extra); }
  /* read card with a chord diagram */
  function rdc(title, html, chord, voicing) { return rd(title, html, { chord: chord, voicing: voicing }); }
  /* read card with fretboard marks: spec 's:f:label s:f:label ...' */
  function rdf(title, html, spec, from, to) { return rd(title, html, { fretboard: fb(spec, from, to) }); }
  function fb(spec, from, to) {
    var marks = spec.split(/\s+/).map(function (m) { var p = m.split(':'); return { s: +p[0], f: +p[1], label: p[2] || '' }; });
    return { marks: marks, from: from || 0, to: to === undefined ? 12 : to };
  }
  function ls(title, text, tab, bpm, extra) { return mix({ type: 'listen', title: title, text: text, tab: tab, bpm: bpm }, extra); }
  function lsc(title, text, chords, strum, bpm, extra) { return mix({ type: 'listen', title: title, text: text, chords: chords, strum: strum, bpm: bpm }, extra); }
  function pl(title, text, tab, bpm, extra) { return mix({ type: 'play', title: title, text: text, tab: tab, bpm: bpm }, extra); }
  function ch(title, text, chord, voicing) { var s = { type: 'chord', title: title, text: text, chord: chord }; if (voicing) { s.voicing = voicing; } return s; }
  function chg(title, text, seq, bpm, beatsEach, rounds, voicings) {
    var s = { type: 'changes', title: title, text: text, sequence: seq, beatsEach: beatsEach || 4, bpm: bpm, rounds: rounds || 4 };
    var v = {}, any = false;
    seq.forEach(function (c) { var x = (voicings && voicings[c]) || V[c]; if (x) { v[c] = x; any = true; } });
    if (any) { s.voicings = v; }
    return s;
  }
  /* strum: chords is a chord lane ('G/4 C/4') or a single chord symbol ('G') */
  function st(title, text, pattern, chords, bpm, bars, extra) {
    var s = { type: 'strum', title: title, text: text, pattern: pattern, bpm: bpm, bars: bars, countIn: 4 };
    if (chords.indexOf('/') > 0) { s.chords = chords; } else { s.chord = chords; }
    if (extra && extra.timeSig) { s.countIn = extra.timeSig[0]; }
    return mix(s, extra);
  }
  function rh(title, text, pattern, bpm, ts) { ts = ts || [4, 4]; return { type: 'rhythm', title: title, text: text, pattern: pattern, bpm: bpm, timeSig: ts, countIn: ts[0] }; }
  function fdT(title, text, targets) {
    var t = targets.split(/\s+/).map(function (x) { var p = x.split(':'); return { s: +p[0], f: +p[1] }; });
    return { type: 'find', title: title, text: text, targets: t, count: t.length };
  }
  function fdN(title, text, note, strings, frets, count) { return { type: 'find', title: title, text: text, note: note, strings: strings, frets: frets, count: count }; }
  function fn(title, text, strings, frets, count, mode) { return { type: 'fretNote', title: title, text: text, strings: strings, frets: frets, count: count, mode: mode }; }
  /* scale: where = [lo, hi] fret box, or a GTab string (the way up; direction adds the way down) */
  function sc(title, text, scale, where, direction, bpm) {
    var s = { type: 'scale', title: title, text: text, scale: scale, direction: direction, bpm: bpm };
    if (typeof where === 'string') { s.tab = where; } else { s.frets = where; }
    return s;
  }
  function tu(title, text) { return { type: 'tune', title: title, text: text }; }
  function qz(q, options, answer, explain) { return { type: 'quiz', title: 'Quick check', q: q, options: options, answer: answer, explain: explain }; }
  function er(title, text, mode, items, count) { return { type: 'ear', title: title, text: text, mode: mode, items: items, count: count }; }
  function im(title, text, scale, backing, bpm, bars, frets) {
    var s = { type: 'improv', title: title, text: text, scale: scale, backing: backing, bpm: bpm, bars: bars };
    if (frets) { s.frets = frets; }
    return s;
  }
  function sg(title, text, id) { return { type: 'song', title: title, text: text, songId: id }; }

  /* Standard voicings used across the course (low E .. high e; frets >= 10 joined with '-') */
  var V = {
    'Em': '022000', 'Am': 'x02210', 'E': '022100', 'A': 'x02220', 'D': 'xx0232', 'G': '320003', 'C': 'x32010',
    'Dm': 'xx0231', 'E7': '020100', 'A7': 'x02020', 'D7': 'xx0212', 'G7': '320001', 'C7': 'x32310', 'B7': 'x21202',
    'Em7': '022030', 'Am7': 'x02010', 'Dm7': 'xx0211', 'Cmaj7': 'x32000', 'Fmaj7': 'xx3210', 'Amaj7': 'x02120', 'Dmaj7': 'xx0222',
    'Dsus2': 'xx0230', 'Dsus4': 'xx0233', 'Asus2': 'x02200', 'Asus4': 'x02230', 'Cadd9': 'x32033', 'Esus4': '022200',
    'F': '133211', 'Fm': '133111', 'F7': '131211', 'Bm': 'x24432', 'F#m': '244222', 'Bb': 'x13331', 'B': 'x24442',
    'E5': '022xxx', 'A5': 'x022xx', 'D5': 'xx023x', 'G5': '355xxx', 'C5': 'x355xx'
  };

  var GRADED = { play: 1, chord: 1, changes: 1, strum: 1, rhythm: 1, find: 1, fretNote: 1, scale: 1, tune: 1, quiz: 1, ear: 1, song: 1 };
  var lessons = [];
  var counters = {};
  function lesson(level, title, summary, minutes, steps) {
    counters[level] = (counters[level] || 0) + 1;
    var n = counters[level], graded = 0, i;
    for (i = 0; i < steps.length; i++) { if (GRADED[steps[i].type]) { graded++; } }
    lessons.push({
      id: 'l' + level + '-' + (n < 10 ? '0' : '') + n,
      level: level, title: title, summary: summary, minutes: minutes,
      xp: 10 + graded * 5 + level * 2,
      steps: steps
    });
  }

  var levels = [
    { level: 1, name: 'First Steps', tagline: 'Hold the guitar, tune it, read tab and play your first tunes.', color: '#4CAF50',
      skills: ['Parts of the guitar', 'Posture and holding the pick', 'String names and numbers', 'Tuning', 'Reading tab', 'Notes on strings 1 to 3'] },
    { level: 2, name: 'First Chords', tagline: 'Learn the open chords that power thousands of songs.', color: '#26A69A',
      skills: ['Clean fretting', 'Em Am E A D G C Dm', 'E7 A7 D7', 'Anchor and guide fingers', 'One-minute changes'] },
    { level: 3, name: 'Rhythm & Strumming', tagline: 'Lock in with the beat and make your chords groove.', color: '#29B6F6',
      skills: ['Counting time', 'Down and up strums', 'Classic strum patterns', 'Chucks and muting', '3/4 time', 'Sus and add9 colours'] },
    { level: 4, name: 'Melody & Tab', tagline: 'Play melodies, riffs and power chords across the whole first position.', color: '#5C6BC0',
      skills: ['First-position notes', 'Sharps and flats', 'Alternate picking', 'Hammer-ons and pull-offs', 'Power chords', 'Palm muting'] },
    { level: 5, name: 'Barre Chords', tagline: 'Unlock every major and minor chord with movable shapes.', color: '#AB47BC',
      skills: ['F and partial barres', 'E-shape barres', 'A-shape barres', 'Minor and seventh barres', 'Bm and F#m', 'Barre endurance'] },
    { level: 6, name: 'The Fretboard & Scales', tagline: 'Know every note on the neck and the scales that live there.', color: '#EC407A',
      skills: ['Notes on strings 6 and 5', 'Octave shapes', 'The major scale', 'Minor pentatonic boxes 1-5', 'Keys and the capo'] },
    { level: 7, name: 'The CAGED System', tagline: 'See the whole neck as five connected chord shapes.', color: '#EF5350',
      skills: ['The five CAGED shapes', 'One chord all over the neck', 'Triads and inversions', 'CAGED arpeggios', 'Pentatonic boxes and chord shapes'] },
    { level: 8, name: 'Fingerstyle', tagline: 'Thumb and fingers working together, from folk picking to classical pieces.', color: '#FF7043',
      skills: ['p i m a', 'Alternating thumb', 'Arpeggio patterns', 'Travis picking', 'Rest and free strokes', 'Classical pieces'] },
    { level: 9, name: 'Lead Guitar', tagline: 'Bend, slide and sing through the strings over a blues shuffle.', color: '#FFA726',
      skills: ['Slides', 'Bends in tune', 'Vibrato', 'Legato runs', 'Double stops', '12-bar blues and shuffle', 'Phrasing'] },
    { level: 10, name: 'Master', tagline: 'Theory, harmony and improvisation: play anything, anywhere.', color: '#D4AF37',
      skills: ['Harmonized major scale', 'Nashville numbers and transposing', 'Seventh and extended chords', 'Jazz shell voicings', 'Modes', 'Chord-scale improvisation', 'Songwriting'] }
  ];

  /* =====================================================================
     LEVEL 1 - FIRST STEPS
     ===================================================================== */
  lesson(1, 'Meet Your Guitar', 'The parts of the guitar, and your very first sounds.', 5, [
    rd('Welcome!', "<p>Welcome to <b>Keystone Guitar</b>! This course takes you from your very first note to playing with confidence anywhere on the neck, one small step at a time.</p><p>Each lesson is short. You read a little, listen, and then play. The app listens through your microphone, or you can tap the screen.</p><p>A little every day beats a lot once a week. Ten minutes is plenty.</p>"),
    rd('The parts of the guitar', "<ul><li><b>Body</b>: the big part. It makes the sound fuller.</li><li><b>Sound hole</b> (acoustic) or <b>pickups</b> (electric): where the sound comes out or is picked up.</li><li><b>Bridge</b>: holds the strings on the body.</li><li><b>Neck</b>: the long part your hand holds.</li><li><b>Fretboard</b>: the front of the neck, where you press the strings.</li><li><b>Frets</b>: the thin metal strips across the fretboard.</li><li><b>Nut</b>: the small strip at the top of the neck, where the strings cross onto the headstock.</li><li><b>Headstock</b> and <b>tuning pegs</b>: turn a peg to tune its string.</li></ul>"),
    rd('Acoustic, classical or electric?', "<p>All three work for this course.</p><ul><li><b>Steel-string acoustic</b>: bright and loud. Great for strumming.</li><li><b>Classical</b>: soft nylon strings and a wide neck. Kind to new fingertips.</li><li><b>Electric</b>: thin strings that are easy to press. Play it through an amp so the microphone can hear it.</li></ul>"),
    qz('What are the thin metal strips across the neck called?', ['Strings', 'Frets', 'Pegs'], 1, 'They are frets. You press a string just behind a fret to change its note.'),
    qz('What do the tuning pegs do?', ['Change the volume', 'Tighten or loosen the strings to tune them', 'Hold the strap'], 1, 'A tighter string plays a higher note. A looser string plays a lower note.'),
    pl('Your first sound', 'Pluck the <b>thinnest</b> string four times, nice and slowly. Let it ring.', '1:0/1 1:0/1 1:0/1 1:0/1', 60),
    pl('Now the thickest string', 'Pluck the <b>thickest</b> string. Hear how much lower it sounds?', '6:0/1 6:0/1 6:0/2', 60)
  ]);

  lesson(1, 'Holding the Guitar', 'Sit or stand comfortably, with both hands free to play.', 6, [
    rd('Sitting', "<p>Most practice happens sitting down. Use a chair without arms.</p><ul><li>Rest the curved waist of the guitar on your <b>right leg</b>.</li><li>The back of the guitar touches your body.</li><li>Tilt the neck up a little. The headstock is about as high as your shoulder.</li><li>Rest your right forearm on the top edge of the body, near the bridge.</li></ul><p><b>Left-handed guitar?</b> Swap left and right everywhere in this course.</p>"),
    rd('Two hands, two jobs', "<p>Your <b>fretting hand</b> (the left hand for most players) presses the strings on the neck.</p><p>Your <b>picking hand</b> (the right hand) plucks or strums the strings over the sound hole or pickups.</p><p>The fretting hand must <b>not</b> hold the guitar up. Try it: let go with your fretting hand. The guitar should stay where it is.</p>"),
    rd('Standing', "<p>To stand, use a <b>strap</b>. Set it so the guitar sits at about the same height as when you sit. Hanging it very low looks cool, but it makes playing much harder.</p><p>Keep your shoulders loose and breathe out. Tension is the enemy of good playing.</p>"),
    qz('You let go of the neck with your fretting hand. What should happen?', ['The guitar falls forward', 'The guitar stays where it is', 'The neck drops to the floor'], 1, 'Your leg, body and picking arm hold the guitar. That leaves your fretting hand free to move.'),
    qz('When you hold the guitar, which string is closest to the floor?', ['The thickest string', 'The thinnest string'], 1, 'The thinnest string is nearest the floor. The thickest is nearest your face.'),
    pl('Low and high', 'Play the thickest string, then the thinnest. Keep the guitar still and your shoulders relaxed.', '6:0/2 1:0/2 | 6:0/2 1:0/2', 60)
  ]);

  lesson(1, 'The Pick and Your Fingers', 'Hold a pick and pluck the strings with small, relaxed movements.', 6, [
    rd('Holding a pick', "<ol><li>Curl your index finger gently.</li><li>Lay the pick on the side of its first joint, pointing at the strings.</li><li>Hold it there with the pad of your thumb.</li></ol><p>Only the tip should show, a few millimetres. Hold it firmly enough that it doesn't slip, but don't squeeze.</p>"),
    rd('Small movements', "<p>Pick each string with a small movement from the <b>wrist</b>, not the whole arm.</p><p>Push the pick through the string and stop just past it. A tiny motion is faster and more accurate.</p><p><b>No pick?</b> Use the side of your thumb. That works for everything until the fingerstyle level.</p>"),
    qz('How much of the pick should stick out past your fingers?', ['About half of the pick', 'Just the tip, a few millimetres', 'None at all'], 1, 'A short tip gives you control. Too much tip flaps around and catches the strings.'),
    qz('Where should the picking motion mostly come from?', ['The shoulder', 'The wrist', 'The fretting hand'], 1, 'A relaxed wrist makes small, quick, accurate movements.'),
    pl('Thick strings', 'Pick each string twice with a down stroke. Follow the string that lights up.', '6:0/1 6:0/1 5:0/1 5:0/1 | 4:0/1 4:0/1 5:0/1 5:0/1 | 6:0/4', 60),
    pl('Thin strings', 'Now the three thin strings. Keep the movement small.', '3:0/1 3:0/1 2:0/1 2:0/1 | 1:0/1 1:0/1 2:0/1 2:0/1 | 3:0/4', 60)
  ]);

  lesson(1, 'String Names and Numbers', 'Learn the numbers and names of the six strings.', 7, [
    rdf('Numbers 1 to 6', "<p>Guitarists number the strings from the <b>thinnest</b>:</p><ul><li>String <b>1</b> is the thinnest (closest to the floor).</li><li>String <b>6</b> is the thickest (closest to your face).</li></ul><p>It feels backwards at first. You'll get used to it fast.</p>",
      '1:0:1 2:0:2 3:0:3 4:0:4 5:0:5 6:0:6', 0, 5),
    rdf('Names: E A D G B E', "<p>From thick to thin, the open strings are <b>E A D G B E</b>.</p><p>A silly sentence helps: <b>E</b>ddie <b>A</b>te <b>D</b>ynamite, <b>G</b>ood <b>B</b>ye <b>E</b>ddie.</p><p>There are two E strings. String 6 is the <b>low E</b>. String 1 is the <b>high e</b>, two octaves higher. We often write it with a small letter: e.</p>",
      '6:0:E 5:0:A 4:0:D 3:0:G 2:0:B 1:0:e', 0, 5),
    qz('Which string is string 1?', ['The thickest', 'The thinnest', 'The middle one'], 1, 'String 1 is the thinnest string, the high e.'),
    qz('What is the name of string 3?', ['D', 'G', 'B'], 1, 'From string 6 to string 1: E A D G B E. String 3 is G.'),
    qz('What is the name of string 5?', ['A', 'B', 'E'], 0, 'String 6 is low E, so string 5 is A.'),
    er('Low, middle or high?', 'An open string plays. Is it the low E, the D or the high e?', 'note', ['E2', 'D3', 'E4'], 6),
    fdT('Find the strings', 'Play each open string when the app asks for it.', '5:0 3:0 1:0 4:0 2:0 6:0'),
    pl('All six', 'Play all six open strings, thick to thin and back. Say each name out loud.', '6:0/1 5:0/1 4:0/1 3:0/1 | 2:0/1 1:0/1 2:0/1 3:0/1 | 4:0/1 5:0/1 6:0/2', 60)
  ]);

  lesson(1, 'Frets and Finger Numbers', 'Press a string the right way and learn your finger numbers.', 7, [
    rd('What is a fret?', "<p>The <b>frets</b> are the metal strips. The spaces between them are called frets too.</p><p>Fret 1 is the space nearest the headstock. Fret 2 is the next one toward the body, and so on.</p><p>Each fret raises the note by the smallest step in Western music: a <b>half step</b>.</p>"),
    rdf('Fret markers', "<p>Most guitars have dots on frets <b>3, 5, 7 and 9</b>, and a double dot on fret <b>12</b>. They help you find your place quickly.</p>",
      '3:3:3 3:5:5 3:7:7 3:9:9 2:12:12 4:12:12', 0, 12),
    rd('Finger numbers', "<p>Your fretting fingers have numbers:</p><ul><li><b>1</b> index</li><li><b>2</b> middle</li><li><b>3</b> ring</li><li><b>4</b> pinky</li><li><b>T</b> thumb (it stays behind the neck)</li></ul><p>In this app, a small number next to a note tells you which finger to use.</p>"),
    rd('Pressing a string', "<ul><li>Press with the <b>tip</b> of your finger.</li><li>Press just <b>behind</b> the fret (on the headstock side), not on top of the metal.</li><li>Rest your thumb on the back of the neck, roughly behind your middle finger.</li><li>Press just hard enough for a clear note.</li></ul><p>Sore fingertips are normal in the first weeks. Short, frequent practice builds tough fingertips.</p>"),
    qz('Which finger is number 3?', ['Index', 'Middle', 'Ring', 'Pinky'], 2, 'Index is 1, middle 2, ring 3, pinky 4.'),
    qz('Where do you press the string?', ['Right on top of the metal fret', 'Just behind the fret', 'Far from the fret, in the middle of the gap'], 1, 'Just behind the fret gives a clean note with the least effort.'),
    fdT('Find the frets', 'Press each spot and pick the string.', '1:1 1:3 2:1 2:3'),
    pl('The finger walk', 'One finger per fret: finger 1 on fret 1, finger 2 on fret 2, and so on. Go slowly. Every note should ring.', '1:1@1/1 1:2@2/1 1:3@3/1 1:4@4/1 | 2:1@1/1 2:2@2/1 2:3@3/1 2:4@4/1', 60),
    pl('Walk back', 'Now from finger 4 down to finger 1.', '1:4@4/1 1:3@3/1 1:2@2/1 1:1@1/1 | 2:4@4/1 2:3@3/1 2:2@2/1 2:1@1/1', 60)
  ]);

  lesson(1, 'Tune Up', 'Use the tuner, and check your tuning by ear.', 8, [
    rd('Why tune?', "<p>Strings slowly drift out of tune. Even a great player sounds wrong on an out-of-tune guitar, so tune <b>every time</b> you pick it up.</p><p><b>Standard tuning</b>, from string 6 to string 1, is <b>E A D G B E</b>.</p>"),
    rd('Using the tuner', "<ol><li>Pluck one open string and let it ring.</li><li>The tuner shows the nearest note and a needle.</li><li>Needle left of centre: the string is <b>flat</b> (too low). Tighten it.</li><li>Needle right of centre: the string is <b>sharp</b> (too high). Loosen it.</li><li>Turn the peg slowly, a little at a time, and pluck again.</li></ol>"),
    rd('Tune up to the note', "<p>If a string is sharp, loosen it until it is a little flat. Then tighten it <b>up</b> to the note. Strings stay in tune better that way.</p><p>Not sure which way a peg turns? Turn it a tiny bit and watch the needle.</p><p>New strings stretch, so expect to retune often for a few days.</p>"),
    qz('The tuner says your string is flat. It is...', ['Too high', 'Too low', 'Perfectly in tune'], 1, 'Flat means too low. Tighten the string a little to bring it up.'),
    qz('A string is a little sharp. What is the best fix?', ['Loosen it below the note, then tighten up to it', 'Tighten it more', 'Leave it'], 0, 'Coming up to the note from below keeps the string stable.'),
    tu('Tune all six strings', 'Tune each string until the needle sits in the middle. Start with string 6.'),
    rdf('Check by ear', "<p>Here is an old trick to check your tuning. On most strings, <b>fret 5</b> plays the same note as the next thinner open string.</p><p>The one exception: on string 3 (G), use <b>fret 4</b> to match the open B string.</p>",
      '6:5:A 5:0:A 5:5:D 4:0:D 4:5:G 3:0:G 3:4:B 2:0:B 2:5:E 1:0:E', 0, 7),
    pl('Matching pairs', 'Each pair of notes should sound the same. A wobbly, wavy sound means one string is a little off.', '6:5/1 5:0/1 5:5/1 4:0/1 | 4:5/1 3:0/1 3:4/1 2:0/1 | 2:5/2 1:0/2', 60)
  ]);

  lesson(1, 'Reading Tab', 'Read the guitarist\'s favourite way of writing music.', 7, [
    rd('Tab in a nutshell', "<p><b>Tab</b> (short for tablature) is the guitarist's way to write music.</p><ul><li>The six lines are the six strings.</li><li>The <b>top line is string 1</b> (high e). The bottom line is string 6 (low E).</li><li>A number on a line tells you which <b>fret</b> to press. <b>0</b> means the open string.</li><li>Read from left to right, like a book.</li></ul>",
      { tab: '1:0/1 1:1/1 1:3/1 2:0/1' }),
    rd('Bars, rhythm and chords', "<p>The vertical lines are <b>bar lines</b>. They split the music into small groups of beats.</p><p>The spacing and the little stems under the numbers show how long each note lasts. The moving cursor helps too, so you can always hear how it goes.</p><p>Numbers stacked on top of each other are played <b>together</b>.</p>",
      { tab: '6:0/1 5:2/1 4:2/2 | 6:0+5:2+4:2/4' }),
    qz('In tab, the top line is...', ['String 6, the low E', 'String 1, the high e'], 1, 'The top line is the thinnest string. It can feel upside down at first.'),
    qz('What does a 0 on a line mean?', ['Don\'t play that string', 'Play the open string', 'Press fret 10'], 1, 'Zero means no fret: play the string open.'),
    qz('A 3 on the second line from the top means...', ['String 2, fret 3', 'String 3, fret 2', 'String 5, fret 3'], 0, 'The second line from the top is string 2 (B). The number is the fret.'),
    ls('Listen and follow', 'Watch the cursor move through the tab while it plays.', '2:0/1 2:1/1 2:3/1 1:0/1 | 1:1/1 1:3/1 1:0/2', 70),
    pl('Read and play', 'Now you play it. Take your time: the app waits for each note.', '2:0/1 2:1@1/1 2:3@3/1 1:0/1 | 1:1@1/1 1:3@3/1 1:0/2', 60),
    pl('Another line', 'This one goes the other way.', '1:3@3/1 1:1@1/1 1:0/1 2:3@3/1 | 2:1@1/1 2:0/1 2:1@1/2', 60)
  ]);

  lesson(1, 'Feel the Beat', 'Beats, bars and note lengths: the heartbeat of music.', 7, [
    rd('The beat', "<p>The <b>beat</b> is the steady pulse you tap your foot to.</p><p><b>Tempo</b> is how fast the beats go, in beats per minute (<b>BPM</b>). At 60 BPM you get one beat per second.</p><p>Beats come in groups called <b>bars</b>. In most songs each bar has <b>4 beats</b>. Count them: <b>1 2 3 4, 1 2 3 4</b>.</p>"),
    rd('How long is a note?', "<ul><li><b>Quarter note</b>: 1 beat.</li><li><b>Half note</b>: 2 beats.</li><li><b>Whole note</b>: 4 beats, a full bar.</li><li><b>Rest</b>: a silent beat. Keep counting!</li></ul><p>Let long notes ring for their full length. That's part of the music too.</p>"),
    rh('Tap the beat', 'Tap on every beat. Count 1 2 3 4 out loud.', '1 1 1 1 1 1 1 1', 70),
    rh('Halves and wholes', 'Tap once for each note. Hold through the long ones.', '2 2 1 1 2 4', 70),
    rh('Rests', 'Stay silent on the rests, but keep counting.', '1 -1 1 -1 1 1 2', 70),
    qz('How many beats does a half note last?', ['1', '2', '4'], 1, 'A half note lasts 2 beats: half of a 4-beat bar.'),
    qz('At 60 BPM, how many beats happen each second?', ['One', 'Two', 'Sixty'], 0, 'Sixty beats per minute is one beat per second.'),
    pl('Beats on the strings', 'Play open strings in rhythm. Count out loud, and let the long notes ring.', '6:0/1 6:0/1 6:0/2 | 1:0/2 1:0/2 | 6:0/1 r/1 1:0/2 | 6:0/4', 70)
  ]);

  lesson(1, 'Notes on the High E String', 'E, F and G: your first three notes.', 7, [
    rdf('The musical alphabet', "<p>Notes are named with seven letters: <b>A B C D E F G</b>. After G, it starts again at A.</p><p>On the high e string, three notes are easy to reach:</p><ul><li><b>E</b>: open string</li><li><b>F</b>: fret 1, finger 1</li><li><b>G</b>: fret 3, finger 3</li></ul>",
      '1:0:E 1:1:F 1:3:G', 0, 5),
    fdT('Find E, F and G', 'Play each note on the high e string.', '1:0 1:1 1:3'),
    pl('Up and down', 'Slowly up from E to G and back.', '1:0/1 1:1@1/1 1:3@3/2 | 1:3@3/1 1:1@1/1 1:0/2', 60),
    qz('On the high e string, which fret is G?', ['Fret 1', 'Fret 2', 'Fret 3'], 2, 'G is on fret 3. Use finger 3.'),
    rd('Keep fingers close', "<p>When you lift a finger, keep it hovering just above the string. Small movements make smooth, fast playing later.</p><p>You can leave finger 1 on fret 1 while finger 3 plays fret 3. You only hear the higher note, and it saves a move.</p>"),
    pl('Step and skip', 'Mostly steps, then a skip from E up to G.', '1:0/1 1:1@1/1 1:0/1 1:1@1/1 | 1:0/1 1:3@3/1 1:0/2', 65),
    pl('A tiny tune', 'Your first little melody, all on the high e string.', '1:0/1 1:1@1/1 1:3@3/1 1:1@1/1 | 1:0/1 1:1@1/1 1:0/2 | 1:3@3/1 1:3/1 1:1@1/1 1:1/1 | 1:0/4', 65)
  ]);

  lesson(1, 'Notes on the B String', 'B, C and D, and a nursery tune with four notes.', 8, [
    rdf('B, C and D', "<ul><li><b>B</b>: open string 2</li><li><b>C</b>: fret 1, finger 1</li><li><b>D</b>: fret 3, finger 3</li></ul><p>Same frets and fingers as on the high e string. Only the names change.</p><p>Together with E F G, you now have six notes in a row: <b>B C D E F G</b>.</p>",
      '2:0:B 2:1:C 2:3:D 1:0:E 1:1:F 1:3:G', 0, 5),
    fdT('Find B, C and D', 'Play each note on the B string.', '2:0 2:1 2:3'),
    pl('B string walk', 'Up and back on string 2.', '2:0/1 2:1@1/1 2:3@3/2 | 2:3@3/1 2:1@1/1 2:0/2', 60),
    qz('Which note is on string 2, fret 1?', ['B', 'C', 'D'], 1, 'Open B, then C on fret 1, D on fret 3.'),
    pl('Six notes up and down', 'Cross from string 2 to string 1 without stopping. Keep the beat even.', '2:0/1 2:1@1/1 2:3@3/1 1:0/1 | 1:1@1/1 1:3@3/1 1:1@1/1 1:0/1 | 2:3@3/1 2:1@1/1 2:0/2', 60),
    rd('Mary Had a Little Lamb', "<p>This old nursery tune uses just four notes: <b>E</b> (open e), <b>D</b> (string 2, fret 3), <b>C</b> (string 2, fret 1) and <b>G</b> (string 1, fret 3).</p><p>Listen first, then play it in two halves.</p>"),
    ls('Listen', 'The first half of the tune.', '1:0/1 2:3/1 2:1/1 2:3/1 | 1:0/1 1:0/1 1:0/2 | 2:3/1 2:3/1 2:3/2 | 1:0/1 1:3/1 1:3/2', 80),
    pl('Mary: first half', 'Play the first half. The app waits for you on every note.', '1:0/1 2:3@3/1 2:1@1/1 2:3@3/1 | 1:0/1 1:0/1 1:0/2 | 2:3@3/1 2:3/1 2:3/2 | 1:0/1 1:3@3/1 1:3/2', 70),
    pl('Mary: second half', 'The second half ends on a long C. Let it ring for four beats.', '1:0/1 2:3@3/1 2:1@1/1 2:3@3/1 | 1:0/1 1:0/1 1:0/1 1:0/1 | 2:3@3/1 2:3/1 1:0/1 2:3@3/1 | 2:1@1/4', 70)
  ]);

  lesson(1, 'Ode to Joy', 'Play a famous Beethoven theme and meet the dotted note.', 8, [
    rdf('A famous theme', "<p>This melody comes from Beethoven's Ninth Symphony, written in 1824. It moves mostly by <b>steps</b>: each note sits right next to the one before.</p><p>You need E, F and G on string 1, and C and D on string 2.</p>",
      '2:1:C 2:3:D 1:0:E 1:1:F 1:3:G', 0, 5),
    ls('Listen', 'The first phrase.', '1:0/1 1:0/1 1:1/1 1:3/1 | 1:3/1 1:1/1 1:0/1 2:3/1 | 2:1/1 2:1/1 2:3/1 1:0/1 | 1:0/1.5 2:3/0.5 2:3/2', 80),
    pl('Phrase 1', 'Play the first phrase slowly. Watch the finger numbers.', '1:0/1 1:0/1 1:1@1/1 1:3@3/1 | 1:3@3/1 1:1@1/1 1:0/1 2:3@3/1 | 2:1@1/1 2:1/1 2:3@3/1 1:0/1 | 1:0/1.5 2:3@3/0.5 2:3/2', 70),
    rd('The dotted note', "<p>Look at the end of phrase 1. The E lasts <b>one and a half</b> beats, and the D after it only half a beat. A dot after a note adds half of its length.</p><p>Count the last bar like this: <b>1 2 & 3 4</b>. The short D comes on the <i>and</i> after beat 2.</p>"),
    rh('Tap the dotted rhythm', 'Tap the rhythm of the last two bars of phrase 1.', '1 1 1 1 1.5 0.5 2', 70),
    qz('How long does a dotted quarter note last?', ['1 beat', '1 and a half beats', '2 beats'], 1, 'The dot adds half of the note\'s length: 1 + 1/2 = 1 and a half beats.'),
    pl('Phrase 2', 'Phrase 2 starts the same way but ends on C, the home note.', '1:0/1 1:0/1 1:1@1/1 1:3@3/1 | 1:3@3/1 1:1@1/1 1:0/1 2:3@3/1 | 2:1@1/1 2:1/1 2:3@3/1 1:0/1 | 2:3@3/1.5 2:1@1/0.5 2:1/2', 70),
    pl('Phrase 1, a bit faster', 'Play phrase 1 again at a brisker tempo. Keep it smooth.', '1:0/1 1:0/1 1:1@1/1 1:3@3/1 | 1:3@3/1 1:1@1/1 1:0/1 2:3@3/1 | 2:1@1/1 2:1/1 2:3@3/1 1:0/1 | 1:0/1.5 2:3@3/0.5 2:3/2', 90)
  ]);

  lesson(1, 'The G String and Twinkle', 'Two notes on string 3 and a complete song.', 9, [
    rdf('Two notes on the G string', "<ul><li><b>G</b>: open string 3</li><li><b>A</b>: fret 2, finger 2</li></ul><p>Now you have every note from the open G up to the G on string 1, fret 3: <b>G A B C D E F G</b>.</p><p>Count them: from G to G is eight notes. Two notes with the same name, eight notes apart, make an <b>octave</b>. They sound like the same note, one higher.</p>",
      '3:0:G 3:2:A 2:0:B 2:1:C 2:3:D 1:0:E 1:1:F 1:3:G', 0, 5),
    fdT('Find G and A', 'Play each note on string 3.', '3:0 3:2'),
    pl('Climb the ladder', 'Play all eight notes from low G to high G.', '3:0/1 3:2@2/1 2:0/1 2:1@1/1 | 2:3@3/1 1:0/1 1:1@1/1 1:3@3/1', 60),
    pl('And climb down', 'Now from high G back down to the open G.', '1:3@3/1 1:1@1/1 1:0/1 2:3@3/1 | 2:1@1/1 2:0/1 3:2@2/1 3:0/1', 60),
    rd('Twinkle, Twinkle', "<p>This tune is over 200 years old. It uses G A B C D E. Watch the jump from G (open string 3) up to D (string 2, fret 3).</p>"),
    ls('Listen', 'The first part of the tune.', '3:0/1 3:0/1 2:3/1 2:3/1 | 1:0/1 1:0/1 2:3/2 | 2:1/1 2:1/1 2:0/1 2:0/1 | 3:2/1 3:2/1 3:0/2', 80),
    pl('Twinkle, part 1', 'Play the first part.', '3:0/1 3:0/1 2:3@3/1 2:3/1 | 1:0/1 1:0/1 2:3@3/2 | 2:1@1/1 2:1/1 2:0/1 2:0/1 | 3:2@2/1 3:2/1 3:0/2', 70),
    pl('Twinkle, part 2', 'The middle part repeats the same line twice. After it, the tune goes back to part 1.', '2:3@3/1 2:3/1 2:1@1/1 2:1/1 | 2:0/1 2:0/1 3:2@2/2 | 2:3@3/1 2:3/1 2:1@1/1 2:1/1 | 2:0/1 2:0/1 3:2@2/2', 70),
    sg('Song: Twinkle, Twinkle', 'Play the whole song in practice mode. Great work finishing Level 1!', 'twinkle')
  ]);

  /* =====================================================================
     LEVEL 2 - FIRST CHORDS
     ===================================================================== */
  lesson(2, 'Clean Fretting', 'Fingertips, thumb and arched fingers: the secrets of a clean sound.', 8, [
    rd('The secret of clean notes', "<p>A clean note needs three things:</p><ol><li><b>Fingertip</b>: press with the very tip, so the finger stands up like a little hammer.</li><li><b>Close to the fret</b>: just behind it, not on top of it.</li><li><b>Arched fingers</b>: knuckles bent, so each finger touches only its own string.</li></ol><p>Keep the nails on your fretting hand short. Long nails push your fingertips off the string.</p>"),
    rd('Thumb and wrist', "<p>Rest your thumb on the back of the neck, around the middle. Don't clamp: the thumb is a light support, not a vice.</p><p>Keep your wrist fairly straight and relaxed. Leave a small gap between your palm and the neck.</p>"),
    rd('Fixing problems', "<ul><li><b>Buzz</b>: move your finger closer to the fret, or press a bit firmer.</li><li><b>Dull, thuddy note</b>: something is touching the string. Arch your finger more.</li><li><b>An open string goes quiet</b>: a fretting finger is leaning on it. Stand the finger up on its tip.</li></ul>"),
    qz('A note buzzes. What do you try first?', ['Move your finger closer to the fret', 'Press with the flat part of your finger', 'Strum harder'], 0, 'Most buzzes disappear when the finger sits right behind the fret.'),
    qz('You hold a note, but the open string next to it sounds muffled. Why?', ['Your finger is touching it', 'The string is too new', 'You picked too softly'], 0, 'Arch the finger so it only touches its own string.'),
    pl('Fret 2 on every string', 'Use finger 2 on fret 2. Each note must ring clearly before you move on.', '6:2@2/2 5:2@2/2 | 4:2@2/2 3:2@2/2 | 2:2@2/2 1:2@2/2', 60),
    pl('The arch test', 'Hold the fretted note down and play the open string next to it. Both should ring together.', '2:1@1/1 1:0/1 2:1@1/1 1:0/1 | 3:2@2/1 2:0/1 3:2@2/1 2:0/1 | 4:2@2/1 3:0/1 4:2@2/1 3:0/1', 60)
  ]);

  lesson(2, 'Your First Chord: E Minor', 'Read a chord diagram and play E minor.', 8, [
    rdc('What is a chord?', "<p>A <b>chord</b> is three or more notes played together. Most songs are built from chords.</p><p>A <b>chord diagram</b> shows where your fingers go:</p><ul><li>Vertical lines are strings: <b>low E on the left</b>, high e on the right.</li><li>Horizontal lines are frets. The thick line at the top is the nut.</li><li>Dots show where to press. The number is the finger.</li><li><b>O</b> above a string: play it open. <b>X</b>: don't play it.</li></ul>", 'Em', V.Em),
    rdc('E minor', "<p>E minor (written <b>Em</b>) needs only two fingers:</p><ul><li>Finger <b>2</b> on string 5, fret 2.</li><li>Finger <b>3</b> on string 4, fret 2.</li></ul><p>All six strings ring. Em sounds dark and a little sad. That's the sound of a <b>minor</b> chord.</p>", 'Em', V.Em),
    ch('Play E minor', 'Make the shape, then strum all six strings with one slow down stroke.', 'Em', V.Em),
    rd('Check each string', "<p>Pick the strings one at a time, from string 6 to string 1. Every string should ring. If one is muffled or buzzes, fix it before you go on.</p><p>Do this check with every new chord. It's the fastest way to a clean sound.</p>"),
    pl('String by string', 'Pick each string of Em, then strum them all together.', '6:0/1 5:2@2/1 4:2@3/1 3:0/1 | 2:0/1 1:0/1 r/2 | D6:0+5:2+4:2+3:0+2:0+1:0/4', 60),
    qz('In a chord diagram, an X above a string means...', ['Play it open', 'Don\'t play it', 'Press it with finger 1'], 1, 'X means leave that string out. O means play it open.'),
    st('One strum per bar', 'Strum Em once at the start of each bar and let it ring for four beats.', 'D-------', 'Em', 60, 4)
  ]);

  lesson(2, 'A Minor', 'Your second chord, and your first chord change.', 8, [
    rdc('A minor', "<ul><li>Finger <b>1</b>: string 2, fret 1.</li><li>Finger <b>2</b>: string 4, fret 2.</li><li>Finger <b>3</b>: string 3, fret 2.</li></ul><p>Strum from string 5. Leave out the low E string (it has an X).</p>", 'Am', V.Am),
    ch('Play A minor', 'Make the shape and strum strings 5 to 1.', 'Am', V.Am),
    pl('Check each string', 'Pick each string of Am, then strum.', '5:0/1 4:2@2/1 3:2@3/1 2:1@1/1 | 1:0/2 r/2 | D5:0+4:2+3:2+2:1+1:0/4', 60),
    rd('From Em to Am', "<p>Compare the shapes. In Em, fingers 2 and 3 sit on strings 5 and 4. In Am, they sit on strings 4 and 3.</p><p>So the pair moves over by <b>one string</b>, keeping its shape. Then finger 1 drops onto string 2.</p><p>Move fingers 2 and 3 together, as one block.</p>"),
    chg('Change: Em and Am', 'Switch between Em and Am. Clean first, fast later.', ['Em', 'Am'], 50, 4, 4),
    qz('Which string do you NOT play in A minor?', ['String 1', 'String 5', 'String 6'], 2, 'The low E string (6) is marked X. Start your strum on string 5.'),
    st('Strum Em and Am', 'One strum per bar. Change during beat 4 so you are ready for the next beat 1.', 'D-------', 'Em/4 Am/4', 60, 4)
  ]);

  lesson(2, 'E Major', 'Hear the difference between major and minor.', 8, [
    rdc('E major', "<p>E major (written simply <b>E</b>) is E minor plus one finger:</p><ul><li>Finger <b>1</b>: string 3, fret 1.</li><li>Finger <b>2</b>: string 5, fret 2.</li><li>Finger <b>3</b>: string 4, fret 2.</li></ul><p>All six strings ring.</p>", 'E', V.E),
    ch('Play E major', 'Strum all six strings.', 'E', V.E),
    rd('Major and minor', "<p>Switch between Em and E. Only one note changes, yet the mood flips from dark to bright.</p><p><b>Major</b> chords usually sound bright and happy. <b>Minor</b> chords sound darker or sadder.</p>"),
    lsc('Hear the difference', 'Em, then E, twice.', 'Em/4 E/4 Em/4 E/4', 'D-------', 60),
    er('Major or minor?', 'A chord plays. Is it major or minor?', 'quality', ['major', 'minor'], 8),
    rd('E and Am: the same shape!', "<p>Compare E and Am. Fingers 1, 2 and 3 make <b>exactly the same shape</b>. Am just sits one string closer to the floor.</p><p>To change, keep the shape in your hand and move it across one string.</p>"),
    chg('Change: E and Am', 'Move the whole shape across one string.', ['E', 'Am'], 50, 4, 4),
    st('Strum Am and E', 'Two strums per bar, on beats 1 and 3.', 'D---D---', 'Am/4 E/4', 65, 4)
  ]);

  lesson(2, 'A Major', 'Three fingers in a row on fret 2.', 8, [
    rdc('A major', "<p>A major has three fingers side by side on fret 2:</p><ul><li>Finger <b>1</b>: string 4.</li><li>Finger <b>2</b>: string 3.</li><li>Finger <b>3</b>: string 2.</li></ul><p>It's a tight squeeze. Angle your fingers a little and stay on your fingertips, so the open high e still rings. Don't play string 6.</p>", 'A', V.A),
    ch('Play A major', 'Strum strings 5 to 1.', 'A', V.A),
    pl('Check each string', 'Pick each string of A, then strum.', '5:0/1 4:2@1/1 3:2@2/1 2:2@3/1 | 1:0/2 r/2 | D5:0+4:2+3:2+2:2+1:0/4', 60),
    rd('A squeeze tip', "<p>Can't fit three fingers on one fret? Some players use fingers <b>2, 1, 3</b> instead (2 on string 4, 1 on string 3, 3 on string 2). Try both and use what fits your hand.</p>"),
    qz('Which strings ring in an A major chord?', ['All six', 'Strings 5 to 1', 'Strings 4 to 1'], 1, 'A is the open fifth string, so you strum from string 5.'),
    chg('Change: A and E', 'Two big friends. Lift all fingers together and land them together.', ['A', 'E'], 50, 4, 4),
    chg('Change: A and Am', 'Major to minor on the same root. Listen to the mood change.', ['A', 'Am'], 50, 4, 4),
    st('Strum A and E', 'Two strums per bar.', 'D---D---', 'A/4 E/4', 65, 4)
  ]);

  lesson(2, 'D Major', 'A bright triangle shape on the top four strings.', 8, [
    rdc('D major', "<ul><li>Finger <b>1</b>: string 3, fret 2.</li><li>Finger <b>2</b>: string 1, fret 2.</li><li>Finger <b>3</b>: string 2, fret 3.</li></ul><p>The shape looks like a little triangle. Strum only the top four strings, starting on the open D string (4).</p>", 'D', V.D),
    ch('Play D major', 'Strum strings 4 to 1 only.', 'D', V.D),
    pl('Check each string', 'Pick each string of D, then strum.', '4:0/1 3:2@1/1 2:3@3/1 1:2@2/1 | D4:0+3:2+2:3+1:2/4', 60),
    rd('Aim your strum', "<p>Hitting the two low strings makes D sound muddy. Start your strum from string 4.</p><p>Watch the strings for a few strums until your hand learns where to start.</p>"),
    rd('A to D: a guide finger', "<p>Play A with fingers 1, 2, 3. Finger 3 sits on string 2, fret 2. In D, finger 3 is on string 2, fret 3.</p><p>So finger 3 just <b>slides up one fret</b> along its string, and the other fingers follow. A finger that stays on its string during a change is a <b>guide finger</b>.</p>"),
    chg('Change: D and A', 'Let finger 3 slide along string 2.', ['D', 'A'], 50, 4, 4),
    chg('Change: D and Em', 'A bigger move. Look at the next shape before you go.', ['D', 'Em'], 50, 4, 4),
    st('Strum D and A', 'Two strums per bar. Remember: D starts on string 4.', 'D---D---', 'D/4 A/4', 65, 4)
  ]);

  lesson(2, 'G Major', 'A big, full chord and your first anchor finger.', 9, [
    rdc('G major', "<ul><li>Finger <b>2</b>: string 6, fret 3.</li><li>Finger <b>1</b>: string 5, fret 2.</li><li>Finger <b>3</b>: string 1, fret 3.</li></ul><p>All six strings ring. G is big and full, and it's one of the most used chords on the guitar.</p>", 'G', V.G),
    ch('Play G major', 'Strum all six strings.', 'G', V.G),
    pl('Check each string', 'Pick each string of G, then strum.', '6:3@2/1 5:2@1/1 4:0/1 3:0/1 | 2:0/1 1:3@3/1 r/2 | D6:3+5:2+4:0+3:0+2:0+1:3/4', 60),
    rd('G to Em: an anchor', "<p>Try Em with fingers <b>1 and 2</b> instead of 2 and 3. Now finger 1 is on string 5, fret 2 in both G and Em.</p><p>Leave it pressed down while the other fingers move. A finger that stays put during a change is called an <b>anchor</b>.</p>"),
    chg('Change: G and Em', 'Keep finger 1 anchored on string 5, fret 2.', ['G', 'Em'], 50, 4, 4),
    chg('Change: G and D', 'A classic pair. Move all fingers together.', ['G', 'D'], 50, 4, 4),
    qz('In G major, which finger plays the high e string?', ['Finger 1', 'Finger 2', 'Finger 3'], 2, 'Finger 3 plays string 1, fret 3.'),
    st('G, Em and D', 'Two strums per bar.', 'D---D---', 'G/4 Em/4 D/4 G/4', 65, 4)
  ]);

  lesson(2, 'C Major', 'The C chord, with two anchors into A minor.', 9, [
    rdc('C major', "<ul><li>Finger <b>3</b>: string 5, fret 3.</li><li>Finger <b>2</b>: string 4, fret 2.</li><li>Finger <b>1</b>: string 2, fret 1.</li></ul><p>Strum from string 5. The open G (string 3) and open e (string 1) must ring, so keep fingers 2 and 1 nicely arched.</p>", 'C', V.C),
    ch('Play C major', 'Strum strings 5 to 1.', 'C', V.C),
    pl('Check each string', 'Pick each string of C, then strum.', '5:3@3/1 4:2@2/1 3:0/1 2:1@1/1 | 1:0/2 r/2 | D5:3+4:2+3:0+2:1+1:0/4', 60),
    rd('C to Am: two anchors', "<p>Compare C and Am. Fingers 1 and 2 are in the same place in both!</p><p>Only finger 3 moves: from string 5, fret 3 (C) to string 3, fret 2 (Am). Keep fingers 1 and 2 pressed down the whole time.</p>"),
    chg('Change: C and Am', 'Only finger 3 moves.', ['C', 'Am'], 50, 4, 4),
    rd('G to C', "<p>G to C is a big move. Lift all fingers at once, move as one, and land all at once.</p><p>Lead with finger 3: it plays the bass note of C (string 5, fret 3), the first string you strum. Place it first and the others follow.</p>"),
    chg('Change: C and G', 'Lead with the bass note.', ['C', 'G'], 50, 4, 4),
    st('C, Am, G', 'Two strums per bar.', 'D---D---', 'C/4 Am/4 G/4 C/4', 65, 4)
  ]);

  lesson(2, 'D Minor', 'The saddest-sounding open chord.', 8, [
    rdc('D minor', "<ul><li>Finger <b>1</b>: string 1, fret 1.</li><li>Finger <b>2</b>: string 3, fret 2.</li><li>Finger <b>3</b>: string 2, fret 3.</li></ul><p>Strum the top four strings, like D major.</p>", 'Dm', V.Dm),
    ch('Play D minor', 'Strum strings 4 to 1.', 'Dm', V.Dm),
    pl('Check each string', 'Pick each string of Dm, then strum.', '4:0/1 3:2@2/1 2:3@3/1 1:1@1/1 | D4:0+3:2+2:3+1:1/4', 60),
    rd('D and Dm', "<p>Play D, then Dm. Only the note on string 1 changes: fret 2 drops to fret 1.</p><p>That note is the chord's <b>third</b>. Lower it by one fret and major turns into minor.</p>"),
    er('Major or minor?', 'Listen to each chord. Major or minor?', 'quality', ['major', 'minor'], 8),
    chg('Change: D and Dm', 'Just one finger changes. Listen to the mood.', ['D', 'Dm'], 50, 4, 4),
    chg('Change: Dm and Am', 'Two minor chords. Both have a note on string 3, fret 2: aim for that spot first.', ['Dm', 'Am'], 50, 4, 4),
    st('A minor song shape', 'Am, Dm, E, Am: a progression with a lot of drama.', 'D---D---', 'Am/4 Dm/4 E/4 Am/4', 65, 4)
  ]);

  lesson(2, 'Seventh Chords: E7, A7, D7', 'Three bluesy chords that want to move.', 10, [
    rd('A bluesy flavour', "<p>A <b>seventh chord</b> (like E7) adds one extra note to a major chord. It sounds restless, as if it wants to move on. You'll hear sevenths all over blues, folk and country.</p>"),
    rdc('E7', "<p><b>E7</b> is E major with finger 3 lifted:</p><ul><li>Finger <b>2</b>: string 5, fret 2.</li><li>Finger <b>1</b>: string 3, fret 1.</li></ul><p>The open D string adds the seventh. All six strings ring.</p>", 'E7', V.E7),
    ch('Play E7', 'Strum all six strings.', 'E7', V.E7),
    rdc('A7', "<ul><li>Finger <b>2</b>: string 4, fret 2.</li><li>Finger <b>3</b>: string 2, fret 2.</li></ul><p>The open G string adds the seventh. Strum from string 5.</p>", 'A7', V.A7),
    ch('Play A7', 'Strum strings 5 to 1.', 'A7', V.A7),
    rdc('D7', "<ul><li>Finger <b>2</b>: string 3, fret 2.</li><li>Finger <b>1</b>: string 2, fret 1.</li><li>Finger <b>3</b>: string 1, fret 2.</li></ul><p>Strum the top four strings.</p>", 'D7', V.D7),
    ch('Play D7', 'Strum strings 4 to 1.', 'D7', V.D7),
    chg('Change: A7, D7, E7', 'These three chords make up a whole blues. You will meet it again in Level 9.', ['A7', 'D7', 'E7'], 50, 4, 3),
    st('A bluesy strum', 'Two strums per bar.', 'D---D---', 'A7/4 D7/4 A7/4 E7/4', 70, 4)
  ]);

  lesson(2, 'Smooth Changes', 'Anchors, guides, blocks and bass-first: four tricks for fast changes.', 9, [
    rd('Four tricks for smooth changes', "<ol><li><b>Anchor</b>: a finger that stays down (C and Am share fingers 1 and 2).</li><li><b>Guide</b>: a finger that slides along its string (finger 3 from A to D).</li><li><b>Block</b>: fingers that keep their shape and move together (E to Am).</li><li><b>Bass first</b>: land the finger for the lowest string first. It's the first string you strum, so the others get a moment longer.</li></ol>"),
    rd('Practise the change, not the chord', "<p>Take <b>one pair of chords</b> and switch back and forth.</p><ul><li>Go slowly enough to land cleanly every time.</li><li>Look at the next shape <b>before</b> you move.</li><li>Lift all fingers together and land them together.</li><li>Once it feels easy, try it with your eyes closed!</li></ul>"),
    qz('Which change has two anchor fingers?', ['C to Am', 'G to D', 'E to A'], 0, 'Fingers 1 and 2 stay down for C to Am. Only finger 3 moves.'),
    qz('A guide finger...', ['stays completely still', 'slides along its own string', 'is always finger 4'], 1, 'A guide finger keeps touching its string and slides to the new fret.'),
    chg('Anchors: C and Am', 'Fingers 1 and 2 never leave the strings.', ['C', 'Am'], 60, 4, 4),
    chg('Guide: A and D', 'Finger 3 slides along string 2.', ['A', 'D'], 60, 4, 4),
    chg('Block: E and Am', 'The whole shape moves across one string.', ['E', 'Am'], 60, 4, 4),
    chg('G, C and D', 'Three chords. Lead with the bass note each time.', ['G', 'C', 'D'], 55, 4, 3),
    st('Put it together', 'Two strums per bar.', 'D---D---', 'G/4 C/4 D/4 G/4', 70, 4)
  ]);

  lesson(2, 'The One-Minute Challenge', 'A simple daily game that makes your changes fast.', 10, [
    rd('The one-minute challenge', "<p>Pick two chords and set a timer for one minute. Strum one chord once, change, strum the other, and count every <b>clean</b> change.</p><p>Write your score down. Do it every day and watch the number grow. Around 30 changes a minute means the pair is ready for songs.</p>"),
    qz('In the one-minute challenge, what matters most?', ['Speed, even if the chords are messy', 'Clean changes first, then more of them', 'Using as many chords as possible'], 1, 'Only clean changes count. Speed comes by itself.'),
    chg('Em and C', 'Two strums each.', ['Em', 'C'], 60, 2, 8),
    chg('D and G', 'Two strums each.', ['D', 'G'], 60, 2, 8),
    chg('Am and E', 'Two strums each.', ['Am', 'E'], 60, 2, 8),
    chg('A and D', 'Two strums each.', ['A', 'D'], 60, 2, 8),
    st('Four-chord loop', 'G, D, Em, C: one of the most popular chord loops ever. Two strums per bar.', 'D---D---', 'G/4 D/4 Em/4 C/4', 70, 8),
    sg('Song: Swing Low, Sweet Chariot', 'Strum along with a much-loved spiritual. Great work finishing Level 2!', 'swing-low')
  ]);

  /* =====================================================================
     LEVEL 3 - RHYTHM & STRUMMING
     ===================================================================== */
  lesson(3, 'Counting Time', 'Bars, time signatures and a steady foot.', 8, [
    tu('Tune up first', 'A quick tune before every session. Good habits start here.'),
    rd('Bars and time signatures', "<p>Music is organised in <b>bars</b> of equal length. The <b>time signature</b> tells you how long each bar is.</p><p><b>4/4</b> is the most common. The top 4 means four beats in a bar. The bottom 4 means each beat is a quarter note.</p><p>Count every bar out loud: <b>1 2 3 4</b>. Beat 1 is the strongest. It's home base.</p>"),
    rd('Use your foot', "<p>Tap your foot on every beat while you play. Your foot becomes your inner drummer.</p><p>When something goes wrong, <b>don't stop</b>. Keep the beat going and jump back in on the next beat 1. That's what real players do.</p>"),
    rh('Count and tap', 'Tap each note. Keep counting through the long ones.', '1 1 1 1 2 2 1 1 2 4', 70),
    rh('Rests in the groove', 'The rests are part of the rhythm. Count them, don\'t skip them.', '1 1 -2 1 -1 1 -1 -1 1 2', 70),
    qz('In 4/4 time, how many beats are in a bar?', ['2', '3', '4'], 2, 'The top number tells you: four beats per bar.'),
    qz('You make a mistake in the middle of a song. What do you do?', ['Stop and start again from the top', 'Keep the beat going and come back in', 'Play faster to catch up'], 1, 'The beat never stops. Rejoin on the next beat 1.'),
    st('Quarter-note strums', 'Strum Em with a down stroke on every beat. Count 1 2 3 4.', 'D-D-D-D-', 'Em', 70, 4)
  ]);

  lesson(3, 'Down Strums', 'A relaxed, even strum that sounds full.', 8, [
    rd('A good strum', "<ul><li>Strum from the <b>wrist</b> and forearm, loosely, like shaking water off your hand.</li><li>Hold the pick a little looser than for single notes. Let it glide through the strings.</li><li>Strum only the strings of the chord: all six for G and Em, five for C and A, four for D.</li><li>Follow through: let your hand finish just past string 1.</li></ul>"),
    rd('Brush, don\'t hit', "<p>Think of brushing the strings, not hitting them. A light, even strum sounds fuller than a hard one.</p><p>Angle the pick slightly so its edge glides across the strings. That softens the attack.</p>"),
    lsc('Listen: steady downs', 'Four down strums per bar, nice and even.', 'G/4 C/4 G/4 D/4', 'D-D-D-D-', 70),
    st('Down strums on G', 'Four even strums per bar. Every string rings.', 'D-D-D-D-', 'G', 70, 4),
    qz('How many strings do you strum for a D chord?', ['Four', 'Five', 'Six'], 0, 'D starts on the open D string (string 4).'),
    st('G, C and D', 'Change on beat 1. Aim each strum at the right strings.', 'D-D-D-D-', 'G/4 C/4 G/4 D/4', 70, 4),
    st('Four chords', 'Em, C, G, D: four down strums each.', 'D-D-D-D-', 'Em/4 C/4 G/4 D/4', 80, 4)
  ]);

  lesson(3, 'Eighth Notes and Up Strums', 'Split the beat in two and add up strums.', 8, [
    rd('Splitting the beat', "<p>An <b>eighth note</b> is half a beat, so two eighth notes fit in one beat.</p><p>Count them like this: <b>1 & 2 & 3 & 4 &</b>. The numbers fall on the beat, and each <b>&</b> (say \"and\") falls exactly halfway between.</p>"),
    rh('Tap eighth notes', 'Eight even taps per bar. Count 1 & 2 & 3 & 4 &.', '0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5', 70),
    rh('Quarters and eighths', 'Mix long and short. Keep counting the &s in your head.', '1 0.5 0.5 1 0.5 0.5 0.5 0.5 1 0.5 0.5 1', 70),
    rd('The up strum', "<p>Down strums fall on the numbers. <b>Up strums</b> fall on the <b>&</b>s.</p><p>An up strum is lighter. It mostly catches the thinner three or four strings. That's normal, and it sounds good.</p><p>Keep the pick relaxed so it doesn't snag on the way up.</p>"),
    lsc('Listen: down and up', 'Down on the numbers, up on the &s.', 'Em/4 Em/4', 'DUDUDUDU', 70),
    st('Down-up on Em', 'Eight strums per bar. Keep them even and light.', 'DUDUDUDU', 'Em', 60, 4),
    qz('Up strums usually fall on...', ['The numbers (1 2 3 4)', 'The & counts', 'Beat 1 only'], 1, 'Down on the beat, up on the &.'),
    st('Down-up with changes', 'Same strum, now changing between G and C.', 'DUDUDUDU', 'G/4 C/4', 65, 4)
  ]);

  lesson(3, 'The Pendulum', 'Your strumming hand never stops moving.', 8, [
    rd('Keep your hand moving', "<p>Here's the most important strumming secret: your strumming hand moves <b>down on every number</b> and <b>up on every &</b>, all the time, like a pendulum.</p><p>To leave a strum out, just <b>miss</b> the strings on that move. The hand keeps swinging; it just passes above the strings.</p><p>This keeps your rhythm rock steady, whatever the pattern.</p>"),
    rd('Reading strum patterns', "<p>In this app a strum pattern has 8 slots, one for each eighth note: <b>1 & 2 & 3 & 4 &</b>.</p><ul><li><b>D</b> = down strum</li><li><b>U</b> = up strum</li><li><b>-</b> = miss (the hand still moves)</li></ul><p>So <kbd>D-DUD-DU</kbd> means: down on 1, down-up on 2 &, down on 3, down-up on 4 &.</p>"),
    rh('Tap the pattern', 'Tap D-DUD-DU: 1, 2 &, 3, 4 &.', '1 0.5 0.5 1 0.5 0.5 1 0.5 0.5 1 0.5 0.5', 70),
    lsc('Listen', 'D-DUD-DU on Am and C.', 'Am/4 C/4', 'D-DUD-DU', 70),
    st('Pendulum on Am', 'Keep the hand swinging, even on the misses.', 'D-DUD-DU', 'Am', 65, 4),
    qz('In D-DUD-DU, what does your hand do on the first &?', ['Strums up', 'Moves up without touching the strings', 'Stops'], 1, 'The hand always moves. On a "-" it simply misses the strings.'),
    st('Pendulum with changes', 'Am, C, G, Am.', 'D-DUD-DU', 'Am/4 C/4 G/4 Am/4', 70, 4)
  ]);

  lesson(3, 'Changing Chords in Time', 'Land every change right on beat 1.', 9, [
    rd('Never late for beat 1', "<p>The new chord must land <b>on beat 1</b> of the bar. Being late is the most common rhythm mistake.</p><p>Here's a trick players everywhere use: on the <b>last &</b> of the bar, lift your fingers and start moving. That last up strum hits open strings. Nobody notices, and you arrive on time.</p>"),
    rd('Look ahead', "<p>While you strum one chord, think about the next one. Picture the shape and look at where the first finger will land.</p><p>Start slowly enough that you're never late. Speed up only when the changes are clean.</p>"),
    lsc('Listen', 'G, D, Em, C with D-DUD-DU.', 'G/4 D/4 Em/4 C/4', 'D-DUD-DU', 75),
    st('G, D, Em, C', 'Use the last & to start each change.', 'D-DUD-DU', 'G/4 D/4 Em/4 C/4', 65, 8),
    st('A, D, E', 'A bright, three-chord progression.', 'D-DUD-DU', 'A/4 D/4 E/4 A/4', 65, 4),
    rd('Two chords in one bar', "<p>Sometimes a chord lasts only two beats. Then you change in the middle of the bar, on beat 3.</p><p>Same trick: use the & of beat 2 to get moving.</p>"),
    st('Two chords per bar', 'Change on beats 1 and 3.', 'D-D-D-D-', 'C/2 G/2 Am/2 G/2', 65, 4),
    qz('When should a new chord land?', ['On beat 1 of the new bar', 'Whenever your fingers are ready', 'On the last & of the bar'], 0, 'Beat 1. Start moving early, on the last &, to get there in time.'),
    st('Faster changes', 'Two chords per bar with the pendulum pattern.', 'D-DUD-DU', 'Em/2 D/2 C/2 D/2', 70, 4)
  ]);

  lesson(3, 'The Classic Folk Pattern', 'Down, down-up, up-down-up: a pattern with bounce.', 8, [
    rd('Down, down-up, up-down-up', "<p>One strumming pattern turns up in countless songs:</p><p><kbd>D-DU-UDU</kbd></p><p>Count it: <b>1, 2 &, & 4 &</b>. On beat 3 your hand moves down but <b>misses</b> the strings. That missed beat gives the pattern its bounce.</p>"),
    rh('Tap it first', 'Tap the six strums: 1, 2 &, &, 4 &.', '1 0.5 1 0.5 0.5 0.5 1 0.5 1 0.5 0.5 0.5', 65),
    lsc('Listen', 'The classic pattern on Em.', 'Em/4 Em/4', 'D-DU-UDU', 70),
    st('Slowly, on one chord', 'Say it as you play: down, down-up, up-down-up.', 'D-DU-UDU', 'Em', 60, 4),
    qz('In D-DU-UDU, what happens on beat 3?', ['A down strum', 'The hand moves down but misses', 'The hand stops'], 1, 'The miss on beat 3 is what makes the next up strum feel bouncy.'),
    st('G and C', 'Now with a chord change every bar.', 'D-DU-UDU', 'G/4 C/4', 65, 4),
    st('Four chords', 'G, D, Em, C. Keep the pendulum going.', 'D-DU-UDU', 'G/4 D/4 Em/4 C/4', 75, 8)
  ]);

  lesson(3, 'Chucks and Muted Strums', 'Turn your guitar into a drum kit.', 8, [
    rd('What is a chuck?', "<p>A <b>chuck</b> is a muted, percussive strum. It sounds like a snare drum: <i>chk</i>.</p><p>Strum down, and as the pick hits the strings, let the side of your strumming palm land on them to stop the sound at once.</p><p>Another way: relax your fretting hand so the fingers touch the strings without pressing. The strum then gives a dull click.</p>"),
    rd('Chucks on 2 and 4', "<p>In patterns, an <b>x</b> means a chuck. Beats 2 and 4 are called the <b>backbeat</b>: that's where a drummer hits the snare. Putting chucks there gives a driving groove:</p><p><kbd>D-xUD-xU</kbd></p><p>Count: <b>1, chk &, 3, chk &</b>.</p>"),
    lsc('Listen', 'Chucks on the backbeat.', 'Am/4 G/4', 'D-xUD-xU', 75),
    st('Chucks on Am', 'Strum on 1 and 3, chuck on 2 and 4.', 'D-xUD-xU', 'Am', 65, 4),
    qz('In a strum pattern, x stands for...', ['A missed strum', 'A chuck (muted strum)', 'An up strum'], 1, 'An x is a percussive, muted strum.'),
    st('Chuck groove with changes', 'Am, C, G, D.', 'D-xUD-xU', 'Am/4 C/4 G/4 D/4', 70, 4),
    st('Pick up the tempo', 'Same groove, a bit faster. Keep the chucks crisp.', 'D-xUD-xU', 'Em/4 C/4 G/4 D/4', 85, 8)
  ]);

  lesson(3, 'Colour Chords: sus and add9', 'Easy chords that add sparkle to your strumming.', 9, [
    rd('Suspended chords', "<p>A <b>sus</b> chord swaps the chord's third for a neighbour note. It sounds open and unresolved, like a question.</p><ul><li><b>sus2</b>: the third moves down to the 2nd.</li><li><b>sus4</b>: the third moves up to the 4th.</li></ul><p>Players love to flick between a chord and its sus versions to make strumming come alive. Try it on A too: lift finger 3 for <b>Asus2</b> (x02200), or add finger 4 on string 2, fret 3 for <b>Asus4</b> (x02230).</p>"),
    rdc('Dsus4 and Dsus2', "<p>From D: put finger 4 on string 1, fret 3 for <b>Dsus4</b>. Lift finger 2 off string 1 so it rings open for <b>Dsus2</b>.</p><p>Keep fingers 1 and 3 down the whole time.</p>", 'Dsus4', V.Dsus4),
    ch('Play Dsus4', 'Strum strings 4 to 1.', 'Dsus4', V.Dsus4),
    ch('Play Dsus2', 'Strum strings 4 to 1.', 'Dsus2', V.Dsus2),
    lsc('Listen: D with colours', 'D, Dsus4, D, Dsus2.', 'D/2 Dsus4/2 D/2 Dsus2/2', 'D-DU-UDU', 70),
    st('Colour the D chord', 'Change on beats 1 and 3. Only one finger moves.', 'D-DU-UDU', 'D/2 Dsus4/2 D/2 Dsus2/2', 65, 4),
    rdc('The G family', "<p>Play G with fingers <b>3 and 4</b> on fret 3 of strings 2 and 1 (fingers 2 and 1 on strings 6 and 5). Now keep fingers 3 and 4 still and move the rest:</p><ul><li><b>Cadd9</b> (x32033): fingers 2 and 1 move across to strings 5 and 4.</li><li><b>Dsus4</b> (xx0233): finger 1 on string 3, fret 2.</li><li><b>Em7</b> (022033): fingers 1 and 2 on fret 2 of strings 5 and 4.</li></ul><p>Four rich chords, with two fingers that never move.</p>", 'Cadd9', V.Cadd9),
    chg('The G family', 'Fingers 3 and 4 stay planted on fret 3.', ['G', 'Cadd9', 'Dsus4', 'Em7'], 60, 4, 3, { G: '320033' }),
    st('Strum the family', 'G, Cadd9, Dsus4, Em7 with the classic pattern.', 'D-DU-UDU', 'G/4 Cadd9/4 Dsus4/4 Em7/4', 75, 8)
  ]);

  lesson(3, 'Three-Four Time', 'Waltz time: ONE two three.', 9, [
    rd('Three beats in a bar', "<p>In <b>3/4</b> time each bar has three beats. Count <b>1 2 3, 1 2 3</b>, with a strong beat 1.</p><p>It's the rhythm of the waltz, and of many folk songs and hymns. It feels like a gentle sway: <b>ONE</b> two three, <b>ONE</b> two three.</p><p>Strum patterns in 3/4 have 6 slots: <b>1 & 2 & 3 &</b>.</p>"),
    rh('Tap in three', 'Count 1 2 3 and tap each note.', '1 1 1 1 1 1 2 1 3', 70, [3, 4]),
    lsc('Listen: a waltz strum', 'One strum per beat.', 'G/3 C/3 G/3 D/3', 'D-D-D-', 90, { timeSig: [3, 4] }),
    st('Waltz strum', 'Three down strums per bar. Lean on beat 1.', 'D-D-D-', 'G/3 C/3 G/3 D/3', 80, 4, { timeSig: [3, 4] }),
    rd('Bass, strum, strum', "<p>A lovely waltz sound: on beat 1, pick just the <b>bass note</b> (the lowest note of the chord). On beats 2 and 3, strum the three thinnest strings.</p><p>For G the bass is string 6. For C it's string 5. For D it's string 4.</p>"),
    pl('Bass-strum waltz', 'Pick the bass, then strum strings 3 to 1 twice.', '6:3/1 D3:0+2:0+1:3/1 D3:0+2:0+1:3/1 | 5:3/1 D3:0+2:1+1:0/1 D3:0+2:1+1:0/1 | 6:3/1 D3:0+2:0+1:3/1 D3:0+2:0+1:3/1 | 4:0/1 D3:2+2:3+1:2/1 D3:2+2:3+1:2/1', 80, { timeSig: [3, 4] }),
    st('Add up strums', 'D-DUDU: 1, 2 &, 3 &.', 'D-DUDU', 'G/3 Em/3 C/3 D/3', 80, 4, { timeSig: [3, 4] }),
    qz('How many beats are in a bar of 3/4?', ['2', '3', '4'], 1, 'The top number says three beats per bar.'),
    sg('Song: Amazing Grace', 'A much-loved hymn in 3/4 time. Sway with it.', 'amazing-grace')
  ]);

  lesson(3, 'Bass and Strum', 'Boom-chick: the country and folk groove.', 8, [
    rd('Boom-chick', "<p>Country and folk players often split the chord in two: a <b>bass note</b> on beats 1 and 3 (boom) and a <b>strum</b> of the thin strings on beats 2 and 4 (chick).</p><p>To make it bounce, use two different bass notes: the <b>root</b> on beat 1 and another chord note on beat 3. This is called an <b>alternating bass</b>.</p>"),
    rd('Bass notes for each chord', "<ul><li><b>G</b>: string 6 (fret 3), then string 4 (open).</li><li><b>C</b>: string 5 (fret 3), then string 4 (fret 2).</li><li><b>D</b>: string 4 (open), then string 5 (open).</li><li><b>Em</b>: string 6 (open), then string 5 (fret 2).</li><li><b>Am</b>: string 5 (open), then string 6 (open).</li></ul><p>Keep the whole chord held down. Only the picking hand changes.</p>"),
    ls('Listen', 'Boom-chick on G.', '6:3/1 D3:0+2:0+1:3/1 4:0/1 D3:0+2:0+1:3/1 | 6:3/1 D3:0+2:0+1:3/1 4:0/1 D3:0+2:0+1:3/1', 85),
    pl('Boom-chick on G', 'Bass, strum, other bass, strum.', '6:3/1 D3:0+2:0+1:3/1 4:0/1 D3:0+2:0+1:3/1 | 6:3/1 D3:0+2:0+1:3/1 4:0/1 D3:0+2:0+1:3/1', 80),
    pl('C and G', 'Hold the chord, move the bass.', '5:3/1 D3:0+2:1+1:0/1 4:2/1 D3:0+2:1+1:0/1 | 6:3/1 D3:0+2:0+1:3/1 4:0/1 D3:0+2:0+1:3/1', 80),
    pl('D and G', 'For D, the bass goes from string 4 to string 5.', '4:0/1 D3:2+2:3+1:2/1 5:0/1 D3:2+2:3+1:2/1 | 6:3/1 D3:0+2:0+1:3/1 4:0/1 D3:0+2:0+1:3/1', 80),
    qz('In boom-chick, the bass notes fall on...', ['Beats 1 and 3', 'Beats 2 and 4', 'Every &'], 0, 'Bass on 1 and 3, strum on 2 and 4.'),
    pl('Am and Em', 'Two minor chords with an alternating bass.', '5:0/1 D3:2+2:1+1:0/1 6:0/1 D3:2+2:1+1:0/1 | 6:0/1 D3:0+2:0+1:0/1 5:2/1 D3:0+2:0+1:0/1', 85)
  ]);

  lesson(3, 'Syncopation and Sixteenths', 'Off-beat accents and faster subdivisions.', 9, [
    rd('Syncopation', "<p><b>Syncopation</b> means stressing the off-beats, the &s, instead of the numbers. It makes rhythm feel alive and pushes the music forward.</p><p>Try <kbd>D--U-UDU</kbd>: a down on 1, ups on the & of 2 and the & of 3, then down-up on 4. There's no strum on beats 2 and 3, so the up strums jump out.</p>"),
    rh('Tap it', 'Five taps per bar: 1, (2) &, (3) &, 4, &.', '1.5 1 0.5 0.5 0.5 1.5 1 0.5 0.5 0.5', 70),
    lsc('Listen', 'D--U-UDU on Em and D.', 'Em/4 D/4', 'D--U-UDU', 75),
    st('Syncopated strum', 'Keep the pendulum going through the gaps.', 'D--U-UDU', 'Em/4 D/4 C/4 D/4', 70, 4),
    rd('Sixteenth notes', "<p>A <b>sixteenth note</b> is a quarter of a beat. Count them: <b>1 e & a, 2 e & a</b>.</p><p>For sixteenth strumming your hand moves twice as fast: down on 1 and &, up on e and a. Patterns now have <b>16 slots</b> per bar. Keep the tempo slow!</p>"),
    rh('Tap 1, & a', 'Each beat: one long tap and two quick ones.', '0.5 0.25 0.25 0.5 0.25 0.25 0.5 0.25 0.25 0.5 0.25 0.25', 60),
    lsc('Listen', 'A sixteenth-note groove: down, down-up on every beat.', 'Am/4 Am/4', 'D-DUD-DUD-DUD-DU', 60),
    qz('How many sixteenth notes fit in one beat?', ['Two', 'Three', 'Four'], 2, 'One beat = 1 e & a: four sixteenths.'),
    st('Sixteenth groove', 'Small, quick wrist movements. Stay relaxed.', 'D-DUD-DUD-DUD-DU', 'Am/4 G/4', 55, 4)
  ]);

  lesson(3, 'Strumming Songs', 'Chord loops, patterns and feel: play like a band.', 10, [
    rd('Songs are loops', "<p>Most songs repeat a short chord loop again and again. Learn a loop and a whole song opens up.</p><p>Two loops you'll meet everywhere (in the key of G):</p><ul><li><b>G D Em C</b></li><li><b>G Em C D</b></li></ul><p>Pick a pattern that suits the mood: steady downs for a march, D-DU-UDU for a folk song, chucks for something punchy.</p>"),
    st('Loop 1', 'G, D, Em, C with the folk pattern.', 'D-DU-UDU', 'G/4 D/4 Em/4 C/4', 75, 8),
    st('Loop 2', 'G, Em, C, D with chucks.', 'D-xUD-xU', 'G/4 Em/4 C/4 D/4', 80, 8),
    rd('Make it musical', "<ul><li>Play quieter in verses and louder in choruses.</li><li>Hit the bass string of each chord a little harder on beat 1.</li><li>End a song with one strong down strum, and let it ring.</li></ul>"),
    st('A minor ballad', 'Gentle and steady. Let the chords breathe.', 'D-DU-UDU', 'Am/4 Dm/4 G/4 C/4 Am/4 Dm/4 E/4 Am/4', 70, 8),
    st('Country waltz', 'A bright waltz in D.', 'D-DUDU', 'D/3 G/3 A/3 D/3', 90, 4, { timeSig: [3, 4] }),
    sg('Song: Will the Circle Be Unbroken', 'A classic singalong. Great work finishing Level 3!', 'will-the-circle')
  ]);

  /* =====================================================================
     LEVEL 4 - MELODY & TAB
     ===================================================================== */
  lesson(4, 'Notes on the Low Strings', 'First-position notes on strings 4, 5 and 6.', 8, [
    rdf('D, A and low E strings', "<ul><li>String 4: <b>D</b> (open), <b>E</b> (fret 2), <b>F</b> (fret 3)</li><li>String 5: <b>A</b> (open), <b>B</b> (fret 2), <b>C</b> (fret 3)</li><li>String 6: <b>E</b> (open), <b>F</b> (fret 1), <b>G</b> (fret 3)</li></ul><p>One finger per fret: finger 1 for fret 1, finger 2 for fret 2, finger 3 for fret 3.</p>",
      '4:0:D 4:2:E 4:3:F 5:0:A 5:2:B 5:3:C 6:0:E 6:1:F 6:3:G', 0, 5),
    fn('Name that note', 'A spot lights up. Pick its name.', [6, 5, 4], [0, 3], 8, 'name'),
    pl('Strings 5 and 4', 'Up and back across two strings.', '5:0/1 5:2@2/1 5:3@3/1 4:0/1 | 4:2@2/1 4:3@3/1 4:2@2/1 4:0/1 | 5:3@3/1 5:2@2/1 5:0/2', 70),
    pl('The low E string', 'E, F and G on string 6.', '6:0/1 6:1@1/1 6:3@3/1 6:1@1/1 | 6:0/1 6:3@3/1 6:0/2', 70),
    qz('Which note is on string 5, fret 3?', ['B', 'C', 'D'], 1, 'Open A, B on fret 2, C on fret 3.'),
    pl('A low-string melody', 'Climb from low E to F, then come back down to A.', '6:0/1 6:3@3/1 5:0/1 5:2@2/1 | 5:3@3/1 4:0/1 4:2@2/1 4:3@3/1 | 4:2@2/1 4:0/1 5:3@3/1 5:2@2/1 | 5:0/4', 70),
    fn('Play the note', 'A note name appears. Play it.', [6, 5, 4], [0, 3], 6, 'play')
  ]);

  lesson(4, 'The First-Position Map', 'Every natural note in the first three frets.', 8, [
    rdf('All the natural notes', "<p>Here are all the notes without sharps or flats in the first three frets. This area is called <b>first position</b>.</p><p>One finger per fret: finger 1 plays fret 1, finger 2 fret 2, finger 3 fret 3.</p>",
      '6:0:E 6:1:F 6:3:G 5:0:A 5:2:B 5:3:C 4:0:D 4:2:E 4:3:F 3:0:G 3:2:A 2:0:B 2:1:C 2:3:D 1:0:E 1:1:F 1:3:G', 0, 4),
    sc('The C major scale', 'From C on string 5 up to C on string 2. These eight notes are the C major scale.', 'C major', '5:3@3/1 4:0/1 4:2@2/1 4:3@3/1 | 3:0/1 3:2@2/1 2:0/1 2:1@1/1', 'updown', 70),
    fn('Name the note', 'Any string, frets 0 to 3.', [6, 5, 4, 3, 2, 1], [0, 3], 10, 'name'),
    qz('How many sharps or flats does the C major scale have?', ['None', 'One', 'Two'], 0, 'C major uses only the natural notes: C D E F G A B.'),
    pl('C chord, note by note', 'The notes of a C chord, up and down: C E G C E.', '5:3@3/1 4:2@2/1 3:0/1 2:1@1/1 | 1:0/1 2:1@1/1 3:0/1 4:2@2/1 | 5:3@3/4', 70),
    pl('Scale in thirds', 'Skip a note, step back: C E, D F, E G... A great reading workout.', '5:3/0.5 4:2/0.5 4:0/0.5 4:3/0.5 4:2/0.5 3:0/0.5 4:3/0.5 3:2/0.5 | 3:0/0.5 2:0/0.5 3:2/0.5 2:1/0.5 2:0/1 2:1/1', 70),
    fn('Play it', 'A note name appears. Find it in first position and play it.', [6, 5, 4, 3, 2, 1], [0, 3], 8, 'play')
  ]);

  lesson(4, 'Sharps, Flats and Half Steps', 'All twelve notes, and the two pairs with nothing in between.', 8, [
    rd('Half steps and whole steps', "<p>One fret is a <b>half step</b>, the smallest step in Western music. Two frets make a <b>whole step</b>.</p><p>Most natural notes are a whole step apart, so another note sits in between. The exceptions: <b>E to F</b> and <b>B to C</b> are only a half step apart. Nothing sits between them.</p>"),
    rd('Sharps and flats', "<p>A <b>sharp</b> (#) raises a note by one fret. A <b>flat</b> (b) lowers it by one fret.</p><p>So fret 2 on the high e string is <b>F#</b> (one fret above F). You can also call it <b>Gb</b> (one fret below G). Same sound, two names.</p><p>All twelve notes: <b>A A# B C C# D D# E F F# G G#</b>, then A again.</p>"),
    rdf('The 12 notes on string 1', "<p>Walk up the high e string one fret at a time and you meet all 12 notes. At fret 12 you're back on E, an octave higher.</p>",
      '1:0:E 1:1:F 1:2:F# 1:3:G 1:4:G# 1:5:A 1:6:A# 1:7:B 1:8:C 1:9:C# 1:10:D 1:11:D# 1:12:E', 0, 12),
    qz('Which pair of notes has NO note between them?', ['C and D', 'E and F', 'G and A'], 1, 'E-F and B-C are half steps. Every other pair of neighbouring letters has a sharp/flat between.'),
    qz('F# is the same note as...', ['Gb', 'Fb', 'G#'], 0, 'One fret above F is one fret below G.'),
    er('Half step or whole step?', 'Two notes play. Are they one fret apart or two?', 'interval', ['m2', 'M2'], 8),
    fdN('Find F#', 'Find F# on strings 6 and 1.', 'F#', [6, 1], [0, 4], 2),
    pl('The chromatic walk', 'Every fret, one finger each, across the low strings. This is the chromatic scale.', '6:0/0.5 6:1@1/0.5 6:2@2/0.5 6:3@3/0.5 6:4@4/0.5 5:0/0.5 5:1@1/0.5 5:2@2/0.5 | 5:3@3/0.5 5:4@4/0.5 4:0/0.5 4:1@1/0.5 4:2@2/0.5 4:3@3/0.5 4:4@4/0.5 3:0/0.5', 70)
  ]);

  lesson(4, 'Alternate Picking', 'Down, up, down, up: pick twice as efficiently.', 8, [
    rd('Down, up, down, up', "<p><b>Alternate picking</b> means picking down, then up, then down, then up. It's twice as efficient as all down strokes, so you can play fast lines smoothly.</p><ul><li>Down strokes on the beat (1 2 3 4).</li><li>Up strokes on the & in between.</li></ul><p>Keep the movement tiny and even. The up stroke should sound as strong as the down stroke.</p>"),
    pl('Open-string eighths', 'Eight even notes per bar: down, up, down, up.', '1:0/0.5 1:0/0.5 1:0/0.5 1:0/0.5 1:0/0.5 1:0/0.5 1:0/0.5 1:0/0.5 | 2:0/0.5 2:0/0.5 2:0/0.5 2:0/0.5 2:0/0.5 2:0/0.5 2:0/0.5 2:0/0.5', 70),
    rd('Crossing strings', "<p>Moving from one string to the next is the hard part. Keep your picking hand close to the strings, and let the wrist do the work, not the arm.</p><p>Keep alternating even when the string changes. Don't sneak in two downs in a row.</p>"),
    pl('Two-string eighths', 'Alternate between string 2 and the open high e.', '2:0/0.5 1:0/0.5 2:0/0.5 1:0/0.5 2:1/0.5 1:0/0.5 2:1/0.5 1:0/0.5 | 2:3/0.5 1:0/0.5 2:3/0.5 1:0/0.5 2:1/0.5 1:0/0.5 2:0/0.5 1:0/0.5', 70),
    pl('Finger workout', 'Frets 1-2-3-4 on each string, alternate picking all the way.', '6:1@1/0.5 6:2@2/0.5 6:3@3/0.5 6:4@4/0.5 5:1@1/0.5 5:2@2/0.5 5:3@3/0.5 5:4@4/0.5 | 4:1@1/0.5 4:2@2/0.5 4:3@3/0.5 4:4@4/0.5 3:1@1/0.5 3:2@2/0.5 3:3@3/0.5 3:4@4/0.5', 70),
    qz('In alternate picking, which stroke falls on the beat?', ['Down', 'Up'], 0, 'Down on the numbers, up on the &s, just like strumming.'),
    pl('Picking through chords', 'Hold Am, C, G and E, and pick across the strings with alternate picking.', '5:0/0.5 4:2/0.5 3:2/0.5 4:2/0.5 5:0/0.5 4:2/0.5 3:2/0.5 2:1/0.5 | 5:3/0.5 4:2/0.5 3:0/0.5 4:2/0.5 5:3/0.5 4:2/0.5 3:0/0.5 2:1/0.5 | 6:3/0.5 5:2/0.5 4:0/0.5 5:2/0.5 6:3/0.5 5:2/0.5 4:0/0.5 3:0/0.5 | 6:0/0.5 5:2/0.5 4:2/0.5 3:1/0.5 6:0/2', 70)
  ]);

  lesson(4, 'Your First Riffs', 'Short, catchy phrases on the low strings.', 8, [
    rd('What is a riff?', "<p>A <b>riff</b> is a short, catchy phrase that repeats. Riffs are the backbone of rock, blues and funk.</p><p>Most riffs live on the low strings and use just a few notes. Play them with confidence: rhythm matters more than speed.</p>"),
    ls('Riff 1', 'A moody riff in E minor.', '6:0/0.5 6:0/0.5 6:3/0.5 6:0/0.5 5:0/0.5 5:2/0.5 6:3/1 | 6:0/0.5 6:0/0.5 6:3/0.5 6:0/0.5 5:2/0.5 5:0/0.5 6:3/0.5 6:2/0.5', 90),
    pl('Riff 1', 'Down strokes for a heavier sound.', '6:0/0.5 6:0/0.5 6:3@3/0.5 6:0/0.5 5:0/0.5 5:2@2/0.5 6:3@3/1 | 6:0/0.5 6:0/0.5 6:3@3/0.5 6:0/0.5 5:2@2/0.5 5:0/0.5 6:3@3/0.5 6:2@2/0.5', 80),
    rd('Riff tips', "<ul><li>Play riffs with <b>down strokes</b> first for a heavier sound, then try alternate picking.</li><li>Keep unused strings quiet by resting the side of your picking hand lightly on them.</li><li>Loop the riff. Riffs are meant to repeat until they groove.</li></ul>"),
    pl('Riff 2', 'A bluesy riff in A. The G# at the end leads back to A.', '5:0/0.5 5:0/0.5 5:3@3/0.5 5:0/0.5 4:0/0.5 5:0/0.5 4:2@2/0.5 4:0/0.5 | 5:3@3/0.5 5:0/0.5 6:3@3/0.5 6:0/0.5 6:3@3/0.5 6:4@4/0.5 5:0/1', 80),
    qz('What makes a riff a riff?', ['It is a short phrase that repeats', 'It always uses chords', 'It must be fast'], 0, 'A riff is a short, repeating phrase. Some of the best riffs are slow and simple.'),
    pl('Riff 3', 'The rests are as important as the notes. Stop each note cleanly.', '4:0/0.5 4:0/0.5 r/0.5 4:3@3/0.5 r/0.5 4:0/0.5 5:3@3/0.5 5:2@2/0.5 | 5:0/2 r/2', 80)
  ]);

  lesson(4, 'Hammer-ons', 'Play a note without picking it.', 8, [
    rd('What is a hammer-on?', "<p>A <b>hammer-on</b> plays a second note <b>without picking</b>. Pick the first note, then bring another finger down hard on a higher fret of the same string, like a little hammer.</p><p>In tab it's marked with <b>h</b>.</p>"),
    rd('How to hammer', "<ul><li>Hammer with the <b>fingertip</b>, close to the fret.</li><li>Be quick and firm. Speed matters more than force.</li><li>The hammered note should be nearly as loud as the picked note.</li></ul>"),
    pl('Open-string hammers', 'Pick the open string, then hammer onto fret 2 or 3.', '3:0/1 3:2h@2/1 4:0/1 4:2h@2/1 | 5:0/1 5:2h@2/1 5:0/1 5:3h@3/1', 60),
    pl('Fretted hammers', 'Finger 1 holds fret 5. Hammer with finger 3 or 4.', '2:5@1/1 2:7h@3/1 2:5@1/1 2:8h@4/1 | 1:5@1/1 1:7h@3/1 1:5@1/1 1:8h@4/1', 60),
    qz('In a hammer-on, you pick...', ['Both notes', 'Only the first note', 'Only the second note'], 1, 'Pick once. The hammer makes the second note sound.'),
    ls('A hammer-on run', 'Up through E minor pentatonic with a hammer on every string.', '6:0/0.5 6:3h/0.5 5:0/0.5 5:2h/0.5 4:0/0.5 4:2h/0.5 3:0/0.5 3:2h/0.5 | 2:0/0.5 2:3h/0.5 1:0/0.5 1:3h/0.5 1:0/2', 80),
    pl('Your turn', 'Pick, hammer, next string.', '6:0/0.5 6:3h@3/0.5 5:0/0.5 5:2h@2/0.5 4:0/0.5 4:2h@2/0.5 3:0/0.5 3:2h@2/0.5 | 2:0/0.5 2:3h@3/0.5 1:0/0.5 1:3h@3/0.5 1:0/2', 70)
  ]);

  lesson(4, 'Pull-offs', 'The hammer-on in reverse.', 8, [
    rd('What is a pull-off?', "<p>A <b>pull-off</b> is the opposite of a hammer-on. Fret a note and pick it, then pull that finger off the string with a little <b>sideways flick</b>. The lower note sounds without being picked.</p><p>The lower note must already be fretted (or be the open string). In tab it's marked with <b>p</b>.</p>"),
    rd('How to pull off', "<ul><li>Flick the string slightly toward the floor as you let go. Don't just lift.</li><li>Keep the lower finger pressed firmly, ready to sound.</li><li>Don't bump the neighbouring strings with the flick.</li></ul>"),
    pl('Pull to open strings', 'Pick the fretted note, pull off to the open string.', '1:3@3/1 1:0p/1 2:3@3/1 2:0p/1 | 3:2@2/1 3:0p/1 4:2@2/1 4:0p/1', 60),
    pl('Fretted pull-offs', 'Finger 1 stays on fret 5, ready.', '1:8@4/1 1:5p@1/1 1:7@3/1 1:5p@1/1 | 2:8@4/1 2:5p@1/1 2:7@3/1 2:5p@1/1', 60),
    qz('For a pull-off from fret 3 to fret 1, what must be in place?', ['A finger already on fret 1', 'Nothing', 'A finger on fret 5'], 0, 'The lower note has to be fretted before you pull off.'),
    ls('A pull-off run', 'Down through E minor pentatonic.', '1:3/0.5 1:0p/0.5 2:3/0.5 2:0p/0.5 3:2/0.5 3:0p/0.5 4:2/0.5 4:0p/0.5 | 5:2/0.5 5:0p/0.5 6:3/0.5 6:0p/2.5', 80),
    pl('Your turn', 'Pick, pull, next string.', '1:3@3/0.5 1:0p/0.5 2:3@3/0.5 2:0p/0.5 3:2@2/0.5 3:0p/0.5 4:2@2/0.5 4:0p/0.5 | 5:2@2/0.5 5:0p/0.5 6:3@3/0.5 6:0p/2.5', 70)
  ]);

  lesson(4, 'Hammers and Pulls Together', 'Smooth legato lines, trills and hammer-on chords.', 9, [
    rd('Legato', "<p>Hammer-ons and pull-offs together make <b>legato</b> playing: smooth and flowing, with fewer picked notes.</p><p>A <b>trill</b> is a fast hammer-pull-hammer-pull between two notes. It builds finger strength like nothing else.</p>"),
    pl('Hammer, then pull', 'Pick once, hammer up, pull back down.', '3:0/0.5 3:2h@2/0.5 3:0p/1 4:0/0.5 4:2h@2/0.5 4:0p/1 | 2:0/0.5 2:1h@1/0.5 2:0p/1 2:0/0.5 2:3h@3/0.5 2:0p/1', 70),
    pl('Trill', 'Pick only the first note. Keep the hammers and pulls even.', '3:0/0.5 3:2h@2/0.5 3:0p/0.5 3:2h/0.5 3:0p/0.5 3:2h/0.5 3:0p/0.5 3:2h/0.5 | 3:0p/4', 70),
    pl('A legato melody', 'A flowing line in A minor. Pick only where there is no h or p.', '5:0/0.5 5:2h@2/0.5 5:3h@3/1 4:0/0.5 4:2h@2/0.5 4:3h@3/1 | 4:2@2/0.5 4:3h@3/0.5 4:2p/0.5 4:0p/0.5 5:3@3/1 5:2@2/1 | 5:0/0.5 5:2h@2/0.5 5:0p/0.5 6:3@3/0.5 5:0/2', 70),
    qz('Legato playing means...', ['Short, detached notes', 'Smooth, connected notes with fewer picks', 'Only playing chords'], 1, 'Legato is smooth and connected. Hammer-ons and pull-offs make it easy.'),
    rd('Hammering into a chord', "<p>Folk players love to hammer <b>into</b> a chord: hold the chord, but leave one finger up, strum, then hammer that finger down.</p><p>For Am, leave finger 3 off string 3. For C, leave finger 2 off string 4.</p>"),
    pl('Hammer-on chords', 'Bass, strum with one finger up, hammer it down, strum the full chord.', '5:0/1 D4:2+3:0+2:1/0.5 3:2h/0.5 D4:2+3:2+2:1+1:0/2 | 5:3/1 D4:0+3:0+2:1/0.5 4:2h/0.5 D4:2+3:0+2:1+1:0/2', 70)
  ]);

  lesson(4, 'Power Chords', 'Two notes, huge sound, any key.', 9, [
    rd('Two notes, big sound', "<p>A <b>power chord</b> uses just two different notes: the <b>root</b> and the <b>fifth</b>. It's written with a 5, like <b>E5</b> or <b>G5</b>.</p><p>With no third, a power chord is neither major nor minor. That's why it sounds so strong and clear, especially with distortion.</p>"),
    rdc('E5 and A5', "<p><b>E5</b>: the open low E string, plus fret 2 on strings 5 and 4 (fingers 1 and 2). The note on string 4 is just E again, an octave up, for extra weight.</p><p><b>A5</b> is the same shape one string over: open A plus fret 2 on strings 4 and 3.</p><p>Strum only those strings.</p>", 'E5', V.E5),
    ch('Play E5', 'Strum strings 6, 5 and 4 only.', 'E5', V.E5),
    ch('Play A5', 'Strum strings 5, 4 and 3 only.', 'A5', V.A5),
    rdc('The movable shape', "<p>Now the magic: finger 1 on string 6, fret 3. Fingers 3 and 4 on fret 5 of strings 5 and 4. That's <b>G5</b>.</p><p>Slide this shape anywhere: the note under finger 1 names the chord. On string 5 it works the same way, one string over.</p><p>Let your fingers lightly touch the strings you're not playing, to keep them quiet.</p>", 'G5', V.G5),
    ch('Play G5', 'Strum strings 6, 5 and 4.', 'G5', V.G5),
    pl('Power-chord progression', 'G5, A5 on string 6, then C5, D5 on string 5. Slide the shape, keep it firm.', '6:3+5:5+4:5/1 6:3+5:5+4:5/1 6:5+5:7+4:7/1 6:5+5:7+4:7/1 | 5:3+4:5+3:5/1 5:3+4:5+3:5/1 5:5+4:7+3:7/2', 80),
    qz('Which two notes make a power chord?', ['Root and third', 'Root and fifth', 'Third and fifth'], 1, 'Root and fifth. No third means no major or minor colour.'),
    pl('Power riff in E', 'The open E5 between moving power chords.', '6:0+5:2/0.5 6:0+5:2/0.5 6:3+5:5/0.5 6:3+5:5/0.5 6:5+5:7/0.5 6:5+5:7/0.5 6:3+5:5/1 | 6:0+5:2/0.5 6:0+5:2/0.5 6:3+5:5/0.5 6:3+5:5/0.5 6:5+5:7/0.5 6:7+5:9/0.5 6:5+5:7/1', 85)
  ]);

  lesson(4, 'Palm Muting', 'Tight, chunky, chugging rhythm.', 8, [
    rd('Palm muting', "<p><b>Palm muting</b> gives a tight, chunky sound. Rest the edge of your picking hand (the fleshy side, below the little finger) lightly on the strings, right where they meet the bridge.</p><ul><li>Too far from the bridge: the notes die completely.</li><li>Right at the bridge: a punchy <i>chug</i> with a clear pitch.</li></ul><p>Pick with down strokes for the heaviest sound.</p>"),
    ls('Listen', 'Muted chugs, then two open power chords.', '6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 | 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:3+5:5/1 6:5+5:7/1', 100),
    pl('Chugging eighths', 'Palm muted chugs on the low E, then lift the palm for G5 and A5.', '6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 | 6:0/0.5 6:0/0.5 6:0/0.5 6:0/0.5 6:3+5:5/1 6:5+5:7/1', 90),
    rd('Muted and open', "<p>The trick is switching: chug with the palm down, then lift it for an accent chord that rings out. Contrast is what makes it exciting.</p>"),
    pl('The gallop', 'Long-short-short: one eighth, two sixteenths. Keep it palm muted.', '6:0/0.5 6:0/0.25 6:0/0.25 6:0/0.5 6:0/0.25 6:0/0.25 6:0/0.5 6:0/0.25 6:0/0.25 6:3+5:5/0.5 6:5+5:7/0.5', 70),
    qz('Where should your palm rest for palm muting?', ['In the middle of the strings, over the sound hole', 'Lightly on the strings right by the bridge', 'On the fretboard'], 1, 'At the bridge you get a chunky chug that still has pitch.'),
    pl('Chug riff in A', 'Muted open A string between power chords.', '5:0/0.5 5:0/0.5 5:3+4:5/1 5:0/0.5 5:0/0.5 5:5+4:7/1 | 5:0/0.5 5:0/0.5 5:7+4:9/0.5 5:5+4:7/0.5 5:3+4:5/2', 85)
  ]);

  lesson(4, 'When the Saints', 'A traditional tune in two octaves.', 9, [
    rd('Oh When the Saints', "<p>This traditional tune comes from American gospel and jazz. Each phrase starts with three <b>pickup</b> notes (<i>Oh when the</i>) that lead into the strong beat. Here a rest fills beat 1, so the pickup comes on beats 2, 3 and 4.</p><p>Notes: C (string 2, fret 1), E (open e), F (fret 1), G (fret 3), D (string 2, fret 3).</p>"),
    ls('Listen', 'The first half.', 'r/1 2:1/1 1:0/1 1:1/1 | 1:3/4 | r/1 2:1/1 1:0/1 1:1/1 | 1:3/4', 100),
    pl('Part 1', 'Two short phrases. Hold each G for four beats.', 'r/1 2:1@1/1 1:0/1 1:1@1/1 | 1:3@3/4 | r/1 2:1@1/1 1:0/1 1:1@1/1 | 1:3@3/4', 90),
    pl('Part 2', 'The phrase continues and lands on D.', 'r/1 2:1@1/1 1:0/1 1:1@1/1 | 1:3@3/2 1:0/2 | 2:1@1/2 1:0/2 | 2:3@3/4', 90),
    rd('An octave lower', "<p>You can play the same melody one octave lower on strings 5, 4 and 3: C (string 5, fret 3), D (open 4), E (string 4, fret 2), F (string 4, fret 3), G (open 3).</p><p>Low melodies sound warm and full.</p>"),
    pl('Low part 1', 'The same tune on the low strings.', 'r/1 5:3@3/1 4:2@2/1 4:3@3/1 | 3:0/4 | r/1 5:3@3/1 4:2@2/1 4:3@3/1 | 3:0/4', 90),
    pl('Low part 2', 'Finish the phrase on the open D string.', 'r/1 5:3@3/1 4:2@2/1 4:3@3/1 | 3:0/2 4:2@2/2 | 5:3@3/2 4:2@2/2 | 4:0/4', 90),
    qz('A pickup is...', ['Notes before the first strong beat of a phrase', 'A type of guitar pick', 'A strum pattern'], 0, 'Pickup notes lead into the first strong beat, like a little run-up.'),
    sg('Song: When the Saints', 'Play the whole tune in practice mode.', 'when-the-saints')
  ]);

  lesson(4, 'Melody Checkpoint', 'Riffs, slurs, notes and a holiday favourite.', 10, [
    rd('Checkpoint', "<p>Time to put Level 4 together: reading tab, alternate picking, riffs, slurs and power chords. Then finish with a winter favourite written in 1857.</p>"),
    pl('Riff check', 'Palm-muted chugs and power chords.', '6:0/0.5 6:0/0.5 6:3+5:5/1 6:0/0.5 6:0/0.5 6:5+5:7/1 | 6:0/0.5 6:0/0.5 6:7+5:9/0.5 6:5+5:7/0.5 6:3+5:5/2', 85),
    pl('Legato check', 'Hammer-ons going up, pull-offs coming down.', '4:0/0.5 4:2h/0.5 3:0/0.5 3:2h/0.5 2:0/0.5 2:1h/0.5 2:3h/1 | 2:3/0.5 2:1p/0.5 2:0p/0.5 3:2/0.5 3:0p/0.5 4:2/0.5 4:0p/1', 75),
    fn('Note check', 'Name each note in first position.', [6, 5, 4, 3, 2, 1], [0, 3], 10, 'name'),
    rd('Jingle Bells', "<p>The chorus uses E (open e), F (fret 1), G (fret 3), C (string 2, fret 1) and D (string 2, fret 3).</p><p>Watch the dotted rhythm in bar 3: the C is long, the D short.</p>"),
    pl('Chorus, part 1', 'Jingle bells, jingle bells...', '1:0/1 1:0/1 1:0/2 | 1:0/1 1:0/1 1:0/2 | 1:0/1 1:3@3/1 2:1@1/1.5 2:3@3/0.5 | 1:0/4', 100),
    pl('Chorus, part 2', 'The second line, ending on a high G.', '1:1@1/1 1:1/1 1:1/1.5 1:1/0.5 | 1:1/1 1:0/1 1:0/1 1:0/0.5 1:0/0.5 | 1:0/1 2:3@3/1 2:3/1 1:0/1 | 2:3@3/2 1:3@3/2', 100),
    sg('Song: Jingle Bells', 'Play the whole song. Great work finishing Level 4!', 'jingle-bells')
  ]);

  /* =====================================================================
     LEVEL 5 - BARRE CHORDS
     ===================================================================== */
  lesson(5, 'Getting Ready: Fmaj7 and the Small F', 'Two friendly versions of F before the full barre.', 8, [
    rd('The F chord problem', "<p>F is the first chord that needs one finger to press <b>two or more strings at once</b>. That's called a <b>barre</b> (say \"bar\").</p><p>We'll build up to it in small steps. Start with two easier versions of F.</p>"),
    rdc('Fmaj7', "<ul><li>Finger <b>3</b>: string 4, fret 3.</li><li>Finger <b>2</b>: string 3, fret 2.</li><li>Finger <b>1</b>: string 2, fret 1.</li><li>String 1 rings open.</li></ul><p>It's a dreamy chord and a great stand-in for F. Look closely: it's the C shape with fingers 3 and 2 moved across one string. Finger 1 doesn't move at all.</p>", 'Fmaj7', V.Fmaj7),
    ch('Play Fmaj7', 'Strum strings 4 to 1.', 'Fmaj7', V.Fmaj7),
    chg('Change: C and Fmaj7', 'Finger 1 is an anchor. Fingers 2 and 3 move across together.', ['C', 'Fmaj7'], 60, 4, 4),
    rdc('The small F', "<p>Now flatten finger 1 so it presses <b>both string 2 and string 1</b> at fret 1. That's a mini barre.</p><ul><li>Roll finger 1 slightly onto its bony side (the side nearest the thumb).</li><li>Press just behind the fret.</li><li>Strum only the top four strings.</li></ul>", 'F', 'xx3211'),
    ch('Play the small F', 'Check that strings 2 and 1 both ring under finger 1.', 'F', 'xx3211'),
    pl('Check each string', 'Pick each string of the small F, then strum.', '4:3@3/1 3:2@2/1 2:1@1/1 1:1@1/1 | D4:3+3:2+2:1+1:1/4', 60),
    st('C and F', 'Use the small F. Strum the top four strings for F.', 'D-D-D-D-', 'C/4 F/4', 65, 4)
  ]);

  lesson(5, 'The Full Barre: F Major', 'One finger becomes a new nut.', 10, [
    rd('Barre technique', "<ul><li>Lay finger 1 flat across all six strings, just behind the fret.</li><li>Roll it a little onto its bony side. The soft middle of the finger has creases that make strings buzz.</li><li>Put your thumb low on the back of the neck, behind finger 2.</li><li>Don't just squeeze. Gently pull back with your <b>arm</b>, and let its weight do the pressing.</li></ul>"),
    rd('Barre warm-up', "<p>Before the full chord, practise the barre alone. Lay finger 1 across all the strings at fret 5 (higher up is easier) and pick each string. Adjust until every one rings.</p><p>Then try fret 3, and finally fret 1.</p>"),
    pl('Barre at fret 5', 'Finger 1 across all six strings at fret 5. Pick each string, then strum.', '6:5@1/0.5 5:5@1/0.5 4:5@1/0.5 3:5@1/0.5 2:5@1/0.5 1:5@1/0.5 r/1 | D6:5+5:5+4:5+3:5+2:5+1:5/4', 60),
    rdc('F major', "<ul><li>Finger <b>1</b>: barre across fret 1.</li><li>Finger <b>2</b>: string 3, fret 2.</li><li>Finger <b>3</b>: string 5, fret 3.</li><li>Finger <b>4</b>: string 4, fret 3.</li></ul><p>Fingers 2, 3 and 4 make an E major shape, while finger 1 acts as a new nut.</p>", 'F', V.F),
    ch('Play F', 'All six strings. Check the strings under the barre: 6, 2 and 1.', 'F', V.F),
    pl('Check each string', 'Pick each string of F, then strum.', '6:1@1/1 5:3@3/1 4:3@4/1 3:2@2/1 | 2:1@1/1 1:1@1/1 r/2 | D6:1+5:3+4:3+3:2+2:1+1:1/4', 60),
    qz('Where should the pressure for a barre mainly come from?', ['Squeezing hard with the thumb', 'The weight of the arm, pulling back', 'Pressing the palm against the neck'], 1, 'Arm weight is strong and tireless. Squeezing with the thumb tires you out fast.'),
    rd('Be patient', "<p>Almost everyone finds the barre hard at first. A few minutes a day for a few weeks is all it takes. Rest when your hand gets tired, and stop if it hurts.</p>"),
    chg('Change: C and F', 'Place finger 1 first, then the rest.', ['C', 'F'], 50, 4, 4)
  ]);

  lesson(5, 'Moving the E Shape', 'One shape, twelve major chords.', 9, [
    rdf('One shape, twelve chords', "<p>The F barre is a <b>movable shape</b>. Slide it up, and the chord changes name. The root is the note under finger 1 on string 6.</p><ul><li>Fret 1: <b>F</b></li><li>Fret 3: <b>G</b></li><li>Fret 5: <b>A</b></li><li>Fret 7: <b>B</b></li><li>Fret 8: <b>C</b></li></ul><p>This is called the <b>E shape</b>, because it's an open E chord moved up the neck.</p>",
      '6:1:F 6:3:G 6:5:A 6:7:B 6:8:C', 0, 10),
    rdc('G as a barre', "<p>The same shape with finger 1 at fret 3 gives <b>G</b>. Higher up, the frets are closer together, so it's often easier than F.</p>", 'G', '355433'),
    ch('Play G (barre)', 'E shape at fret 3.', 'G', '355433'),
    ch('Play A (barre)', 'E shape at fret 5.', 'A', '577655'),
    chg('Slide the shape', 'F, G, A: keep the shape and slide it two frets at a time.', ['F', 'G', 'A'], 60, 4, 3, { G: '355433', A: '577655' }),
    qz('You play the E-shape barre with finger 1 at fret 8. Which chord is it?', ['B', 'C', 'D'], 1, 'String 6, fret 8 is C.'),
    lsc('Listen', 'C, F, G, C with barre F and G.', 'C/4 F/4 G/4 C/4', 'D-DU-UDU', 70),
    st('Barres in a progression', 'Open C, then F and G as barres.', 'D-DU-UDU', 'C/4 F/4 G/4 C/4', 65, 4)
  ]);

  lesson(5, 'E-Shape Minor and Seventh Chords', 'Lift a finger, change the chord.', 10, [
    rd('Minor and seventh E shapes', "<p>Every open E-family chord has a barre version. Start from the major barre:</p><ul><li><b>Minor</b> (Em shape): lift finger 2. The barre now covers string 3.</li><li><b>Seventh</b> (E7 shape): lift finger 4. The barre covers string 4.</li><li><b>Minor seventh</b> (Em7 shape): lift fingers 2 and 4.</li></ul><p>The root is still on string 6, so the names work the same way.</p>"),
    rdc('A minor as a barre', "<p>E-shape minor at fret 5 gives <b>Am</b>: barre at fret 5, fingers 3 and 4 on fret 7 of strings 5 and 4.</p>", 'Am', '577555'),
    ch('Play Am (barre)', 'Barre at fret 5. String 3 is now under the barre.', 'Am', '577555'),
    ch('Play Gm', 'The same shape at fret 3.', 'Gm', '355333'),
    ch('Play A7 (barre)', 'E7 shape at fret 5: lift finger 4 from the A barre.', 'A7', '575655'),
    ch('Play Am7 (barre)', 'Em7 shape at fret 5: lift fingers 2 and 4.', 'Am7', '575555'),
    qz('To turn an E-shape major barre into minor, you...', ['Lift finger 2', 'Lift finger 4', 'Add finger 4'], 0, 'Finger 2 holds the major third. Lift it, and the barre gives the minor third.'),
    chg('Am, G, F', 'Am barre at 5, G barre at 3, F barre at 1. Slide down, changing between minor and major.', ['Am', 'G', 'F'], 55, 4, 3, { Am: '577555', G: '355433' }),
    st('A rock ballad', 'Am, G, F, G, all as barres.', 'D-DU-UDU', 'Am/4 G/4 F/4 G/4', 70, 4)
  ]);

  lesson(5, 'The A-Shape Barre', 'Major chords with the root on string 5.', 10, [
    rdf('Root on string 5', "<p>The second big barre family comes from the open A shape. The root is on <b>string 5</b>, under finger 1.</p><ul><li>Fret 1: <b>Bb</b></li><li>Fret 2: <b>B</b></li><li>Fret 3: <b>C</b></li><li>Fret 5: <b>D</b></li><li>Fret 7: <b>E</b></li></ul>",
      '5:1:Bb 5:2:B 5:3:C 5:5:D 5:7:E', 0, 10),
    rdc('Bb major', "<ul><li>Finger <b>1</b>: barre at fret 1, strings 5 to 1.</li><li>Fingers <b>2, 3, 4</b>: fret 3 on strings 4, 3 and 2.</li></ul><p>Squeezing three fingers onto one fret is hard. Many players flatten finger 3 into a second barre over strings 4, 3 and 2 instead. If string 1 goes quiet, that's fine: the chord still works.</p>", 'Bb', V.Bb),
    ch('Play C (A shape)', 'A-shape barre at fret 3. Don\'t play string 6.', 'C', 'x35553'),
    ch('Play D (A shape)', 'A-shape barre at fret 5.', 'D', 'x57775'),
    ch('Play B', 'A-shape barre at fret 2.', 'B', V.B),
    qz('In an A-shape barre, the root is on...', ['String 6', 'String 5', 'String 4'], 1, 'Finger 1 on string 5 names the chord.'),
    chg('C, F, G in one spot', 'C as an A shape at fret 3, F and G as E shapes. Your hand barely moves.', ['C', 'F', 'G'], 55, 4, 3, { C: 'x35553', G: '355433' }),
    st('Strum it', 'C, F, G, C with barres.', 'D-DU-UDU', 'C/4 F/4 G/4 C/4', 70, 4)
  ]);

  lesson(5, 'B Minor and A-Shape Minors', 'The chord that unlocks the keys of D and G.', 9, [
    rdc('B minor', "<ul><li>Finger <b>1</b>: barre at fret 2, strings 5 to 1.</li><li>Finger <b>2</b>: string 2, fret 3.</li><li>Finger <b>3</b>: string 4, fret 4.</li><li>Finger <b>4</b>: string 3, fret 4.</li></ul><p>It's the open Am shape moved up two frets, with finger 1 as the nut.</p>", 'Bm', V.Bm),
    ch('Play Bm', 'Strum strings 5 to 1.', 'Bm', V.Bm),
    pl('Check each string', 'Pick each string of Bm, then strum.', '5:2@1/1 4:4@3/1 3:4@4/1 2:3@2/1 | 1:2@1/2 r/2 | D5:2+4:4+3:4+2:3+1:2/4', 60),
    rd('Where Bm lives', "<p>Bm is the vi chord in the key of D, and the iii chord in G. You'll meet it in loops like <b>D A Bm G</b> and <b>G Bm C D</b>.</p>"),
    chg('Change: D and Bm', 'Open D to Bm barre.', ['D', 'Bm'], 55, 4, 4),
    chg('Change: Bm, G, A', 'Bm to open G and A.', ['Bm', 'G', 'A'], 55, 4, 3),
    rdc('More A-shape minors', "<p>Slide the Bm shape up one fret for <b>Cm</b>, or three more for <b>Dm</b> (x57765). The root on string 5 names the chord.</p>", 'Cm', 'x35543'),
    ch('Play Cm', 'Am shape, barre at fret 3.', 'Cm', 'x35543'),
    st('A loop in D', 'D, A, Bm, G.', 'D-DU-UDU', 'D/4 A/4 Bm/4 G/4', 75, 8)
  ]);

  lesson(5, 'A-Shape Sevenths', 'Dominant and minor seventh barres with the root on string 5.', 9, [
    rd('Sevenths with the root on string 5', "<ul><li><b>A7 shape</b>: take the A-shape barre and lift the finger from string 3. C7 = x35353.</li><li><b>Am7 shape</b>: take the Am-shape barre and lift the finger from string 3. Bm7 = x24232.</li></ul><p>The barre catches string 3 and gives the seventh.</p>"),
    rdc('C7', "<p>Barre at fret 3. Fingers on fret 5 of strings 4 and 2. String 3 sounds under the barre.</p>", 'C7', 'x35353'),
    ch('Play C7', 'Strum strings 5 to 1.', 'C7', 'x35353'),
    ch('Play Bm7', 'Barre at fret 2, finger 3 on string 4 fret 4, finger 2 on string 2 fret 3.', 'Bm7', 'x24232'),
    rd('Where sevenths go', "<p>Dominant sevenths love to move <b>up a fourth</b>: C7 to F, D7 to G, E7 to A. Minor sevenths sound smooth and mellow. They're everywhere in soul and jazz.</p>"),
    chg('Bm7, E7, A', 'A smooth progression in the key of A.', ['Bm7', 'E7', 'A'], 55, 4, 3, { Bm7: 'x24232' }),
    chg('C7 to F', 'Hear how C7 pulls to F.', ['C7', 'F'], 55, 4, 4, { C7: 'x35353' }),
    qz('Which chord does C7 most like to move to?', ['F', 'D', 'B'], 0, 'C7 is the V7 of F. It pulls up a fourth, to F.'),
    st('Sevenths in A', 'A, F#m (E-shape minor at fret 2), Bm7, E7.', 'D-DU-UDU', 'A/4 F#m/4 Bm7/4 E7/4', 75, 4)
  ]);

  lesson(5, 'Barre Strength and Endurance', 'Build stamina without strain.', 8, [
    rd('Build barre stamina', "<ul><li><b>Squeeze and release</b>: hold a barre chord for 4 beats, relax for 4 beats (keep fingers touching the strings). Repeat.</li><li><b>Climb down</b>: play the E-shape barre at frets 5, 4, 3, 2 and 1. The low frets need the most strength.</li><li><b>Minimum pressure</b>: press until the chord rings, then slowly relax until it buzzes. Play just above that point.</li></ul><p>Shake your hand out between exercises. Never push through pain.</p>"),
    pl('Squeeze and release', 'A barre at fret 5. Strum, hold four beats, relax four beats.', 'D6:5+5:7+4:7+3:6+2:5+1:5/4 | r/4 | D6:5+5:7+4:7+3:6+2:5+1:5/4 | r/4', 60),
    pl('Climb down', 'Slide the E shape down one fret at a time: A, G#, G, F#, F.', 'D6:5+5:7+4:7+3:6+2:5+1:5/2 D6:4+5:6+4:6+3:5+2:4+1:4/2 | D6:3+5:5+4:5+3:4+2:3+1:3/2 D6:2+5:4+4:4+3:3+2:2+1:2/2 | D6:1+5:3+4:3+3:2+2:1+1:1/4', 60),
    qz('Your hand hurts during barre practice. What should you do?', ['Push through it', 'Stop and rest', 'Press harder'], 1, 'Pain is a stop sign. Rest, shake out, and try again later with less pressure.'),
    chg('F, Bb, C', 'I, IV and V in the key of F: all barres.', ['F', 'Bb', 'C'], 50, 4, 3, { C: 'x35553' }),
    chg('F#m, Bm, E', 'F#m (E-shape minor) and Bm (A-shape minor) share the barre at fret 2.', ['F#m', 'Bm', 'E'], 50, 4, 3),
    st('Barre workout', 'F, Dm, Bb, C: keep the barres relaxed.', 'D-DU-UDU', 'F/4 Dm/4 Bb/4 C/4', 70, 8)
  ]);

  lesson(5, 'Barre Grooves', 'Use your barre to mute and chop.', 8, [
    rd('The barre mute', "<p>Barre chords have a hidden superpower. Relax your fretting hand (keep the fingers touching the strings) and every string goes dead at once. That gives you crisp, choppy rhythms.</p><ul><li><b>Press</b>: the chord rings.</li><li><b>Relax</b>: the chord stops, and strums become <i>chk</i>.</li></ul>"),
    lsc('Listen', 'Barre chords with chops on 2 and 4.', 'Am/4 Dm/4', 'D-xUD-xU', 85),
    st('Chop on 2 and 4', 'Am barre at fret 5, Dm barre at fret 5 (x57765). Relax the hand for each x.', 'D-xUD-xU', 'Am/4 Dm/4', 75, 4),
    rd('Short chords', "<p>Try <b>staccato</b> strums: strum, then relax the hand right away so the chord is short and punchy. Leave silence between the strums. Silence is part of the groove!</p><p>The pattern <kbd>D--D--D-</kbd> splits the bar 3 + 3 + 2. You'll hear it in rock, Latin and pop.</p>"),
    st('Three-three-two', 'Short, punchy strums: 1, the & of 2, and 4.', 'D--D--D-', 'G/4 F/4 C/4 G/4', 80, 4),
    qz('How do you mute all strings with a barre chord?', ['Take your hand off the neck', 'Relax the pressure but keep the fingers touching', 'Press harder'], 1, 'Relaxed fingers stop the strings without letting the open notes ring.'),
    st('Funky vamp', 'Am (E shape at fret 5) and D (A shape at fret 5): same fret, easy change. Keep the strumming hand moving.', 'DUxUDUxU', 'Am/4 D/4', 75, 4)
  ]);

  lesson(5, 'Barre Chords in Songs', 'Mix open and barre chords like a pro.', 10, [
    rd('Mixing open and barre chords', "<p>Real songs mix open chords and barres. Choose shapes that keep your hand close: in the key of C, play F as a barre at fret 1, and keep C, Am and G open.</p><p>Changes into a barre are easier if you place finger 1 first, then the rest.</p>"),
    chg('Am, F, C, G', 'Open chords with a barre F.', ['Am', 'F', 'C', 'G'], 60, 4, 3),
    st('Strum the loop', 'Am, F, C, G.', 'D-DU-UDU', 'Am/4 F/4 C/4 G/4', 75, 8),
    rd('Arpeggios in 6/8', "<p>Not every song is strummed. Picking the chord notes one at a time, an <b>arpeggio</b>, sounds gentle and flowing. Let each note ring into the next.</p><p>In <b>6/8</b> time each bar has six quick beats, felt in two groups: <b>1</b> 2 3 <b>4</b> 5 6. It has a rolling, lilting feel.</p>"),
    pl('Arpeggios in six', 'Am, C, D and F (play F as the small F). Hold each chord and pick up and back.', '5:0/0.5 4:2/0.5 3:2/0.5 2:1/0.5 1:0/0.5 2:1/0.5 | 5:3/0.5 4:2/0.5 3:0/0.5 2:1/0.5 1:0/0.5 2:1/0.5 | 4:0/0.5 3:2/0.5 2:3/0.5 1:2/0.5 2:3/0.5 3:2/0.5 | 4:3/0.5 3:2/0.5 2:1/0.5 1:1/0.5 2:1/0.5 3:2/0.5', 90, { timeSig: [6, 8] }),
    qz('In the key of C, which chord is most often played as a barre?', ['C', 'F', 'G'], 1, 'F is the only one of the main chords in C without an easy open shape.'),
    sg('Song: The House of the Rising Sun', 'A haunting folk song with arpeggios and barre chords. Great work finishing Level 5!', 'house-rising-sun')
  ]);

  /* =====================================================================
     LEVEL 6 - THE FRETBOARD & SCALES
     ===================================================================== */
  lesson(6, 'Notes on the Sixth String', 'Map the low E string from fret 0 to 12.', 9, [
    rdf('Natural notes on string 6', "<p>Here are the natural notes on the low E string. Remember: natural notes are a whole step (2 frets) apart, except <b>E-F</b> and <b>B-C</b> (1 fret).</p><p>Landmarks: <b>G at 3, A at 5, C at 8</b>. They sit on or near the fret dots.</p>",
      '6:0:E 6:1:F 6:3:G 6:5:A 6:7:B 6:8:C 6:10:D 6:12:E', 0, 12),
    rd('Why it matters', "<p>Every E-shape barre and every power chord with its root on string 6 takes its name from this string. Know it, and you can find any major or minor chord.</p><p>Bonus: string 1 is also an E string, so it has exactly the same note names.</p>"),
    pl('Walk up string 6', 'Say each note name as you play it.', '6:0/1 6:1/1 6:3/1 6:5/1 | 6:7/1 6:8/1 6:10/1 6:12/1', 70),
    fdN('Find A', 'Find A on string 6.', 'A', [6], [1, 12], 1),
    fdN('Find C', 'Find C on string 6.', 'C', [6], [1, 12], 1),
    qz('What note is on string 6, fret 5?', ['G', 'A', 'B'], 1, 'E at 0, F at 1, G at 3, A at 5.'),
    fn('Name the note', 'Any fret on string 6.', [6], [0, 12], 8, 'name'),
    fn('Play the note', 'A name appears. Find it on string 6.', [6], [0, 12], 6, 'play')
  ]);

  lesson(6, 'Notes on the Fifth String', 'Map the A string, and play any power chord by name.', 9, [
    rdf('Natural notes on string 5', "<p>On the A string the natural notes fall at <b>0 2 3 5 7 8 10 12</b>.</p><p>Landmarks: <b>C at 3, D at 5, E at 7</b>.</p>",
      '5:0:A 5:2:B 5:3:C 5:5:D 5:7:E 5:8:F 5:10:G 5:12:A', 0, 12),
    pl('Walk up string 5', 'Say each note name as you play it.', '5:0/1 5:2/1 5:3/1 5:5/1 | 5:7/1 5:8/1 5:10/1 5:12/1', 70),
    fdN('Find D', 'Find D on string 5.', 'D', [5], [1, 12], 1),
    fdN('Find G', 'Find G on string 5.', 'G', [5], [1, 12], 1),
    fn('Name the note', 'Any fret on string 5.', [5], [0, 12], 8, 'name'),
    fn('Both strings', 'Strings 6 and 5 mixed together.', [6, 5], [0, 12], 10, 'name'),
    rd('Power chords by name', "<p>Now you can play any power chord by name. Find the root on string 6 or 5, and build the shape from there.</p><ul><li><b>G5</b>: root on string 6, fret 3.</li><li><b>C5</b>: root on string 5, fret 3.</li><li><b>D5</b>: root on string 5, fret 5.</li><li><b>A5</b>: root on string 6, fret 5.</li></ul>"),
    pl('Power chords by name', 'G5, C5, D5, A5.', '6:3+5:5/2 5:3+4:5/2 | 5:5+4:7/2 6:5+5:7/2', 70)
  ]);

  lesson(6, 'Octave Shapes', 'Find any note on any string with two simple shapes.', 8, [
    rdf('Octaves', "<p>An <b>octave</b> is the same note, higher or lower. On the guitar, octaves make simple shapes:</p><ul><li>From string 6 or 5: go <b>two strings up and two frets higher</b>.</li><li>From string 4 or 3: two strings up and <b>three</b> frets higher (the B string shifts things by one fret).</li><li>String 6 and string 1 at the same fret: two octaves apart.</li></ul><p>Here, every dot is a G.</p>",
      '6:3:G 4:5:G 2:8:G 1:3:G 3:0:G', 0, 10),
    pl('Octave pairs', 'G and G, C and C, then the same from strings 4 and 3.', '6:3/1 4:5/1 5:3/1 3:5/1 | 4:5/1 2:8/1 3:5/1 1:8/1', 70),
    qz('You play C on string 5, fret 3. Where is the C an octave higher?', ['String 3, fret 5', 'String 4, fret 5', 'String 3, fret 3'], 0, 'Two strings up, two frets higher.'),
    qz('From string 4 to string 2, the octave shape moves up...', ['Two frets', 'Three frets', 'One fret'], 1, 'Crossing the B string adds one fret: three frets instead of two.'),
    fdN('Every G', 'Find all the Gs from fret 0 to 12.', 'G', [6, 5, 4, 3, 2, 1], [0, 12], 7),
    fdN('Every D', 'Find all the Ds from fret 0 to 12.', 'D', [6, 5, 4, 3, 2, 1], [0, 12], 7),
    pl('Octave melody', 'Play both notes of each octave together. Let finger 1 lightly touch the string in between to mute it.', '6:3+4:5/1 6:5+4:7/1 5:3+3:5/1 5:5+3:7/1 | 5:7+3:9/2 5:5+3:7/2', 70)
  ]);

  lesson(6, 'Every Note on the Neck', 'Name any note anywhere, up to fret 12.', 9, [
    rd('Strategies', "<ul><li>You know strings 6 and 5. String 1 has the same names as string 6.</li><li>Use octave shapes to find notes on strings 4, 3 and 2.</li><li>Fret 12 is the open strings again, one octave up: <b>E A D G B E</b>.</li><li>Practise a little every day: pick one note and find it everywhere.</li></ul>"),
    fn('Low frets', 'Name notes from fret 0 to 5 on any string.', [6, 5, 4, 3, 2, 1], [0, 5], 10, 'name'),
    fn('Higher frets', 'Now frets 5 to 12.', [6, 5, 4, 3, 2, 1], [5, 12], 10, 'name'),
    fdN('Every A', 'Find every A up to fret 12.', 'A', [6, 5, 4, 3, 2, 1], [0, 12], 7),
    fdN('Every F', 'Find every F up to fret 12.', 'F', [6, 5, 4, 3, 2, 1], [0, 12], 6),
    qz('Which note is at fret 12 on string 3?', ['G', 'A', 'E'], 0, 'Fret 12 is the open string an octave up. String 3 is G.'),
    fn('Play it anywhere', 'A name appears. Play it anywhere up to fret 12.', [6, 5, 4, 3, 2, 1], [0, 12], 10, 'play')
  ]);

  lesson(6, 'The Major Scale', 'Do-re-mi on the guitar, and the shape you can move anywhere.', 10, [
    rd('Whole and half steps', "<p>The <b>major scale</b> is the do-re-mi you already know. It has seven notes, then the first note comes back an octave higher.</p><p>Its recipe of steps is: <b>W W H W W W H</b> (W = whole step = 2 frets, H = half step = 1 fret).</p>"),
    rd('On one string', "<p>Follow the recipe along string 5 from C and you get C D E F G A B C. It works, but it's a long walk!</p>",
      { tab: '5:3/1 5:5/1 5:7/1 5:8/1 | 5:10/1 5:12/1 5:14/1 5:15/1' }),
    pl('C major on one string', 'Feel the step pattern: whole, whole, half, whole, whole, whole, half.', '5:3/1 5:5/1 5:7/1 5:8/1 | 5:10/1 5:12/1 5:14/1 5:15/1', 70),
    rd('A movable pattern', "<p>Playing across the strings is far easier. Start on G (string 6, fret 3) with finger 2. Each finger covers one fret, from fret 2 to fret 5. This is called <b>second position</b>.</p>"),
    sc('G major, one octave', 'Follow the finger numbers. Up and back down.', 'G major', '6:3@2/1 6:5@4/1 5:2@1/1 5:3@2/1 | 5:5@4/1 4:2@1/1 4:4@3/1 4:5@4/1', 'updown', 70),
    qz('What is the step pattern of the major scale?', ['W W H W W W H', 'W H W W H W W', 'H W W W H W W'], 0, 'Whole, whole, half, whole, whole, whole, half.'),
    sc('A major: same shape', 'Move the whole shape up two frets. Now it\'s A major.', 'A major', '6:5@2/1 6:7@4/1 5:4@1/1 5:5@2/1 | 5:7@4/1 4:4@1/1 4:6@3/1 4:7@4/1', 'updown', 70),
    pl('A scale in disguise', 'The opening of the carol Joy to the World (arranged in 1839) is just the G major scale walking down.', '4:5@4/1 4:4@3/0.75 4:2@1/0.25 5:5@4/1.5 5:3@2/0.5 | 5:2@1/1 6:5@4/1 6:3@2/1.5 r/0.5', 70)
  ]);

  lesson(6, 'The Major Scale in Two Octaves', 'Two octaves in one position, plus sequences.', 9, [
    rd('Two octaves in one position', "<p>Stay in second position (frets 2 to 5) and keep climbing. You get <b>two full octaves</b> of G major without moving your hand.</p><p>One finger per fret: finger 1 = fret 2, finger 2 = fret 3, finger 3 = fret 4, finger 4 = fret 5.</p>"),
    sc('G major, two octaves', 'From low G to high G and back.', 'G major', '6:3@2/1 6:5@4/1 5:2@1/1 5:3@2/1 | 5:5@4/1 4:2@1/1 4:4@3/1 4:5@4/1 | 3:2@1/1 3:4@3/1 3:5@4/1 2:3@2/1 | 2:5@4/1 1:2@1/1 1:3@2/2', 'updown', 70),
    sc('The whole position', 'Every G major note between frets 2 and 5, lowest to highest.', 'G major', [2, 5], 'updown', 70),
    er('Hear the steps', 'Two notes from the scale. Which interval is it?', 'interval', ['m2', 'M2', 'm3', 'M3'], 8),
    rd('Scale sequences', "<p>Running scales up and down gets boring. Musicians practise <b>sequences</b>: small patterns that move through the scale. Try groups of three: G A B, A B C, B C D...</p><p>Three notes per beat are called <b>triplets</b>. Count them <i>1-trip-let, 2-trip-let</i>.</p>"),
    pl('Groups of three', 'Triplets: three even notes per beat.', '6:3/1:3 6:5/1:3 5:2/1:3 6:5/1:3 5:2/1:3 5:3/1:3 5:2/1:3 5:3/1:3 5:5/1:3 5:3/1:3 5:5/1:3 4:2/1:3 | 5:5/1:3 4:2/1:3 4:4/1:3 4:2/1:3 4:4/1:3 4:5/1:3 4:5/2', 60),
    qz('In second position, which finger plays fret 4?', ['Finger 2', 'Finger 3', 'Finger 4'], 1, 'Fret 2 = finger 1, fret 3 = finger 2, fret 4 = finger 3, fret 5 = finger 4.'),
    pl('A scale melody', 'A little tune that lives inside the G major position.', '4:5/1 3:2/1 3:4/1 3:5/1 | 2:3/1.5 3:5/0.5 3:4/2 | 3:2/1 3:4/1 4:5/1 4:4/1 | 4:5/4', 80)
  ]);

  lesson(6, 'Minor Pentatonic: Box 1', 'The most-played scale in rock and blues.', 10, [
    rd('Five notes, endless music', "<p>The <b>minor pentatonic</b> scale has just five notes. It's the most used scale in rock and blues. A minor pentatonic is <b>A C D E G</b>.</p><p>Its most famous shape, <b>box 1</b>, sits between frets 5 and 8, with two notes on each string.</p>"),
    rdf('Box 1', "<p>Fingers: 1 on fret 5, 3 on fret 7, 4 on fret 8.</p><p>The <b>A</b> notes are the roots, your home base: string 6 fret 5, string 4 fret 7 and string 1 fret 5.</p>",
      '6:5:A 6:8:C 5:5:D 5:7:E 4:5:G 4:7:A 3:5:C 3:7:D 2:5:E 2:8:G 1:5:A 1:8:C', 3, 10),
    sc('Box 1 up and down', 'Two notes per string. Alternate picking.', 'A minor pentatonic', [5, 8], 'updown', 70),
    qz('How many notes are in a pentatonic scale?', ['Five', 'Six', 'Seven'], 0, '"Penta" means five.'),
    pl('Lick 1', 'A short phrase that comes home to A.', '3:7@3/0.5 3:5@1/0.5 4:7@3/1 4:5@1/0.5 4:7@3/0.5 5:7@3/1 | 5:5@1/0.5 5:7@3/0.5 6:5@1/0.5 6:8@4/0.5 6:5@1/2', 75),
    pl('Lick 2', 'From the top of the box down to A.', '1:5@1/0.5 1:8@4/0.5 1:5@1/0.5 2:8@4/0.5 2:5@1/1 3:7@3/1 | 3:5@1/0.5 3:7@3/0.5 3:5@1/0.5 4:7@3/0.5 4:7@3/2', 75),
    qz('In box 1 of A minor pentatonic, where is a root?', ['String 6, fret 5', 'String 6, fret 7', 'String 3, fret 8'], 0, 'String 6 fret 5 is A. So are string 4 fret 7 and string 1 fret 5.'),
    sc('Box 1, faster', 'Same box at a quicker tempo. Stay relaxed.', 'A minor pentatonic', [5, 8], 'updown', 90),
    im('Jam in A minor', 'Make up your own phrases using box 1. Start and end on A.', 'A minor pentatonic', ['Am', 'G', 'F', 'G'], 80, 8, [5, 8])
  ]);

  lesson(6, 'Minor Pentatonic: Box 2', 'The next shape up, and how boxes connect.', 9, [
    rdf('Box 2', "<p>Box 2 starts where box 1 ends: the higher notes of box 1 are the lower notes of box 2. It runs from fret 7 to fret 10.</p><p>Roots (A) are on string 4 fret 7 and string 2 fret 10.</p>",
      '6:8:C 6:10:D 5:7:E 5:10:G 4:7:A 4:10:C 3:7:D 3:9:E 2:8:G 2:10:A 1:8:C 1:10:D', 5, 12),
    sc('Box 2 up and down', 'Fingers: 1 on fret 7, then 2, 3 or 4 as needed.', 'A minor pentatonic', [7, 10], 'updown', 70),
    rd('Sliding between boxes', "<p>To move from box 1 to box 2, <b>slide</b> a finger along a string: pick the note, then glide up to the next note on the same string, keeping the pressure on. In tab it's marked <b>s</b>.</p>"),
    pl('Box 1 to box 2', 'Slide on string 3 to move up, and back down again.', '3:5/0.5 3:7/0.5 3:9s/1 2:8/0.5 2:10/0.5 1:8/0.5 1:10/0.5 | 1:8/0.5 2:10/0.5 2:8/0.5 3:9/0.5 3:7s/1 3:5/1', 70),
    qz('Box 2 of A minor pentatonic starts around which fret?', ['Fret 3', 'Fret 7', 'Fret 12'], 1, 'Box 1 is frets 5-8, box 2 is frets 7-10.'),
    pl('Lick in box 2', 'Comes home to A on string 4.', '2:10/0.5 1:8/0.5 2:10/0.5 2:8/0.5 3:9/1 3:7/1 | 4:10/0.5 4:7/0.5 5:10/0.5 5:7/0.5 4:7/2', 75),
    im('Two-box jam', 'Use boxes 1 and 2. Slide between them.', 'A minor pentatonic', ['Am', 'G', 'F', 'G'], 80, 8, [5, 10])
  ]);

  lesson(6, 'Boxes 3, 4 and 5', 'Complete the pentatonic map of the neck.', 10, [
    rd('The full map', "<p>There are five boxes in all. They link together like puzzle pieces, and after box 5 the pattern starts again with box 1, 12 frets higher.</p><ul><li><b>Box 3</b>: frets 9 to 13.</li><li><b>Box 4</b>: frets 12 to 15, or the same shape at frets 0 to 3.</li><li><b>Box 5</b>: frets 14 to 17, or the same shape at frets 2 to 5.</li></ul><p>Boxes 4 and 5 are easiest down low, near the nut. They lead straight up into box 1.</p>"),
    sc('Box 3', 'Frets 9 to 13.', 'A minor pentatonic', [9, 13], 'updown', 70),
    sc('Box 4, low', 'The open strings are part of this shape.', 'A minor pentatonic', [0, 3], 'updown', 70),
    sc('Box 5, low', 'Frets 2 to 5. Its highest notes lead into box 1.', 'A minor pentatonic', [2, 5], 'updown', 70),
    qz('After box 5, the pattern...', ['Ends', 'Starts again with box 1', 'Turns into the major scale'], 1, 'The five boxes repeat every 12 frets.'),
    pl('Climbing up the neck', 'From box 4 near the nut, up into box 1.', '6:0/0.5 6:3/0.5 6:5/0.5 5:3/0.5 5:5/0.5 5:7/0.5 4:5/0.5 4:7/0.5 | 3:5/0.5 3:7/0.5 2:5/0.5 2:8/0.5 1:5/2', 70),
    im('Whole-neck jam', 'Move freely between all the boxes you know.', 'A minor pentatonic', ['Am', 'F', 'G', 'Am'], 85, 8)
  ]);

  lesson(6, 'Keys and the Capo', 'What a key is, relative minors, and capo maths.', 9, [
    rd('What is a key?', "<p>A song's <b>key</b> is its home note and the scale it uses. A song in <b>G major</b> uses the G major scale, and usually ends on a G chord.</p><p>Chords in a key belong together. In G major the main chords are <b>G, C, D, Em, Am and Bm</b>.</p>"),
    rd('The relative minor', "<p>Every major key has a <b>relative minor</b> that uses the same notes. Count down three frets from the major root: G major and E minor, C major and A minor.</p><p>That's why A minor pentatonic and <b>C major pentatonic</b> share exactly the same notes and boxes.</p>"),
    rd('The capo', "<p>A <b>capo</b> clamps across all the strings at one fret, like a movable nut. Your open-chord shapes then sound higher. Each fret raises everything by a half step.</p><ul><li>Capo on fret 2 + G shape = <b>A</b>.</li><li>Capo on fret 3 + Em shape = <b>Gm</b>.</li><li>Capo on fret 5 + C shape = <b>F</b>.</li></ul><p>Use a capo to match a singer's voice, or for a bright, ringing sound.</p>"),
    qz('Capo on fret 2. You play a D shape. Which chord sounds?', ['D', 'E', 'F'], 1, 'Two half steps above D is E.'),
    qz('Capo on fret 4. You play a C shape. Which chord sounds?', ['D', 'E', 'F'], 1, 'C, C#, D, D#, E: four half steps up.'),
    qz('What is the relative minor of C major?', ['A minor', 'E minor', 'D minor'], 0, 'Three frets below C is A. C major and A minor share the same notes.'),
    rd('Transposing', "<p>To move a progression to a new key, move every chord by the same distance. G C D moved up two frets becomes <b>A D E</b>. With a capo on fret 2, the G C D shapes give exactly that.</p>"),
    st('G, C, D shapes', 'Play the open shapes. Clip a capo on fret 2 if you have one: they\'ll sound as A, D and E.', 'D-DU-UDU', 'G/4 C/4 D/4 G/4', 80, 4)
  ]);

  lesson(6, 'The Natural Minor Scale', 'The major scale\'s moody twin.', 9, [
    rd('Natural minor', "<p>The <b>natural minor</b> scale shares its notes with its relative major. A natural minor uses the same notes as C major, but starts on A: <b>A B C D E F G</b>.</p><p>Its step pattern: <b>W H W W H W W</b>.</p>"),
    sc('A natural minor', 'One octave from A on string 6, fret 5.', 'A natural minor', '6:5@1/1 6:7@3/1 6:8@4/1 5:5@1/1 | 5:7@3/1 5:8@4/1 4:5@1/1 4:7@3/1', 'updown', 70),
    sc('The whole position', 'Every A minor note from fret 5 to 8.', 'A natural minor', [5, 8], 'updown', 70),
    qz('Which major key shares its notes with A minor?', ['C major', 'A major', 'G major'], 0, 'A minor is the relative minor of C major.'),
    pl('A minor melody', 'A short tune in A minor, all in fifth position.', '4:7/1 3:5/1 3:7/1 2:5/1 | 2:6/2 2:5/2 | 3:7/1 3:5/1 4:7/1 4:5/1 | 4:7/4', 75),
    rd('A taste of Dorian', "<p>The next song is an old English ballad. Its melody uses a minor scale with one bright twist: a raised sixth note. That sound is called the <b>Dorian mode</b>. You'll explore it in Level 10.</p>"),
    sg('Song: Scarborough Fair', 'Play the ballad in practice mode. Great work finishing Level 6!', 'scarborough-fair')
  ]);

  /* =====================================================================
     LEVEL 7 - THE CAGED SYSTEM
     ===================================================================== */
  lesson(7, 'What Is CAGED?', 'Five open shapes that map the whole neck.', 8, [
    rd('Five shapes, one neck', "<p>You already know the five open major chords <b>C, A, G, E and D</b>. Here's the big idea: every major chord, anywhere on the neck, is one of these five shapes moved up with a barre or partial barre.</p><p>And the shapes join in that order: <b>C, A, G, E, D</b>, then C again. Learn how they link, and the whole neck becomes a map.</p>"),
    rd('How shapes link', "<p>The top of one shape is the bottom of the next. For example, the open C shape ends at fret 3, and the A-shape C barre starts at fret 3. They share notes, so your hand can slide from one to the other.</p><p>As you play each open shape below, notice where its <b>root</b> notes are.</p>"),
    qz('What does CAGED stand for?', ['Five open chord shapes: C A G E D', 'A type of capo', 'Five scales'], 0, 'The five open major chord shapes, in the order they appear up the neck.'),
    qz('After the D shape, which shape comes next going up the neck?', ['E', 'C', 'A'], 1, 'The order loops: C A G E D, C A G E D...'),
    ch('C shape', 'Roots on strings 5 and 2.', 'C', V.C),
    ch('A shape', 'Roots on strings 5 and 3.', 'A', V.A),
    ch('G shape', 'Roots on strings 6, 3 and 1.', 'G', V.G),
    ch('E shape', 'Roots on strings 6, 4 and 1.', 'E', V.E),
    ch('D shape', 'Roots on strings 4 and 2.', 'D', V.D)
  ]);

  lesson(7, 'C Major Five Ways', 'Play the same chord in all five shapes.', 10, [
    rd('One chord, five places', "<p>Let's play <b>C major</b> in all five shapes, moving up the neck:</p><ol><li><b>C shape</b>: open C.</li><li><b>A shape</b>: barre at fret 3.</li><li><b>G shape</b>: frets 5 to 8.</li><li><b>E shape</b>: barre at fret 8.</li><li><b>D shape</b>: frets 10 to 13.</li></ol><p>Each shape overlaps the next one. Look for the shared notes.</p>"),
    ch('C shape', 'The open C you know.', 'C', V.C),
    ch('A shape', 'Barre at fret 3.', 'C', 'x35553'),
    rdc('The G shape', "<p>The G shape is the stretchiest. Finger 1 bars fret 5 on strings 4, 3 and 2. Finger 2 on string 5 fret 7, finger 3 on string 6 fret 8, finger 4 on string 1 fret 8.</p><p>Players rarely play all six strings of it. Still, knowing it links the A shape to the E shape.</p>", 'C', '875558'),
    ch('G shape', 'Take your time with the stretch.', 'C', '875558'),
    ch('E shape', 'Barre at fret 8.', 'C', '8-10-10-9-8-8'),
    qz('Which shape gives C major with a barre at fret 3?', ['A shape', 'E shape', 'D shape'], 0, 'The A shape with its root on string 5, fret 3.'),
    ch('D shape', 'Strings 4 to 1 only, root on string 4 fret 10.', 'C', 'x-x-10-12-13-12')
  ]);

  lesson(7, 'G Major Five Ways', 'The same cycle, starting from a different shape.', 9, [
    rd('Start anywhere in the cycle', "<p>Now G. Open G is the <b>G shape</b>, so the cycle starts there: G shape (open), E shape (fret 3), D shape (fret 5), C shape (fret 7), A shape (fret 10).</p><p>The order is always C-A-G-E-D, wherever you start.</p>"),
    ch('G shape', 'Open G.', 'G', V.G),
    ch('E shape', 'Barre at fret 3.', 'G', '355433'),
    ch('D shape', 'Strings 4 to 1, root on string 4 fret 5.', 'G', 'xx5787'),
    ch('C shape', 'Root on string 5 fret 10, partial barre at fret 7.', 'G', 'x-10-9-7-8-7'),
    qz('Starting from the E shape, which shape comes next going up?', ['D', 'A', 'G'], 0, 'C-A-G-E-D: after E comes D.'),
    ch('A shape', 'Barre at fret 10.', 'G', 'x-10-12-12-12-10')
  ]);

  lesson(7, 'Find the Root', 'Build any chord in any shape from its root.', 9, [
    rd('Roots in each shape', "<ul><li><b>E shape</b>: roots on strings 6, 4 and 1.</li><li><b>A shape</b>: roots on strings 5 and 3.</li><li><b>D shape</b>: roots on strings 4 and 2.</li><li><b>C shape</b>: roots on strings 5 and 2.</li><li><b>G shape</b>: roots on strings 6, 3 and 1.</li></ul><p>To play any chord in any shape: find its root on the right string, then build the shape around it.</p>"),
    qz('In the A shape, the roots are on strings...', ['5 and 3', '6 and 1', '4 and 2'], 0, 'Like the open A chord: open string 5, and string 3 fret 2.'),
    ch('D major, A shape', 'Root on string 5, fret 5.', 'D', 'x57775'),
    ch('D major, E shape', 'Root on string 6, fret 10.', 'D', '10-12-12-11-10-10'),
    ch('A major, E shape', 'Root on string 6, fret 5.', 'A', '577655'),
    ch('A major, D shape', 'Root on string 4, fret 7.', 'A', 'x-x-7-9-10-9'),
    fdN('D-shape roots', 'The D shape has its roots on strings 4 and 2. Find every D on those strings.', 'D', [4, 2], [0, 12], 3),
    ch('E major, D shape', 'Root on string 4, fret 2.', 'E', 'xx2454')
  ]);

  lesson(7, 'Minor Shapes Up the Neck', 'Em, Am and Dm shapes as movable chords.', 8, [
    rd('Three minor shapes', "<p>Minor chords have CAGED shapes too. The three most useful:</p><ul><li><b>Em shape</b>: root on string 6 (the E-shape minor barre).</li><li><b>Am shape</b>: root on string 5 (like Bm).</li><li><b>Dm shape</b>: root on string 4.</li></ul><p>Let's play A minor three ways, then use them in a progression.</p>"),
    ch('A minor, Am shape', 'Open Am.', 'Am', V.Am),
    ch('A minor, Em shape', 'Barre at fret 5.', 'Am', '577555'),
    ch('A minor, Dm shape', 'Root on string 4, fret 7.', 'Am', 'x-x-7-9-10-8'),
    ch('E minor, Am shape', 'Barre at fret 7, root on string 5.', 'Em', 'x79987'),
    qz('Which minor shape has its root on string 4?', ['Em shape', 'Am shape', 'Dm shape'], 2, 'Like open Dm, rooted on the open D string.'),
    chg('Am, Dm, Em in one spot', 'Am (Em shape at 5), Dm (Am shape at 5), Em (Am shape at 7).', ['Am', 'Dm', 'Em'], 55, 4, 3, { Am: '577555', Dm: 'x57765', Em: 'x79987' })
  ]);

  lesson(7, 'Triads on the Top Strings', 'Small, bright chords and their inversions.', 9, [
    rd('Three-note chords', "<p>A <b>triad</b> is the simplest chord: just three notes (root, third and fifth). On the top three strings, triads are small, bright and easy to move.</p><p>A triad can be stacked three ways. When the lowest note isn't the root, we write a <b>slash chord</b>: <b>C/E</b> means a C chord with E at the bottom. These are called <b>inversions</b>.</p>"),
    ch('C, root position', 'C on the bottom: strings 3, 2, 1 at frets 5, 5, 3.', 'C', 'xxx553'),
    ch('C/E, first inversion', 'E on the bottom: frets 9, 8, 8.', 'C/E', 'xxx988'),
    ch('C/G, second inversion', 'G on the bottom: frets 12, 13, 12.', 'C/G', 'x-x-x-12-13-12'),
    rd('Smooth moves', "<p>Triads let you change chords with tiny moves. Near fret 5, C, F and G can be played so that each note moves only a fret or two. This smooth movement is called <b>voice leading</b>.</p>"),
    chg('C, F/C, G/D', 'Each finger moves as little as possible.', ['C', 'F/C', 'G/D'], 60, 4, 4, { C: 'xxx553', 'F/C': 'xxx565', 'G/D': 'xxx787' }),
    qz('What does C/E mean?', ['A C chord with E as the lowest note', 'C, then E', 'C or E'], 0, 'The letter after the slash is the bass note.'),
    pl('Triad progression', 'Strum only strings 3, 2 and 1.', 'D3:5+2:5+1:3/2 D3:5+2:6+1:5/2 | D3:7+2:8+1:7/2 D3:5+2:5+1:3/2', 70)
  ]);

  lesson(7, 'CAGED Arpeggios', 'Chord notes one at a time, all over the neck.', 9, [
    rd('Chord notes, one at a time', "<p>An <b>arpeggio</b> is a chord played one note at a time. Arpeggios built on CAGED shapes show you exactly where the chord tones are: the strongest notes for melodies and solos.</p>"),
    pl('G arpeggio, E shape', 'G B D up the E-shape G at fret 3, then back down.', '6:3/0.5 5:2/0.5 5:5/0.5 4:5/0.5 3:4/0.5 2:3/0.5 1:3/1 | 1:3/0.5 2:3/0.5 3:4/0.5 4:5/0.5 5:5/0.5 5:2/0.5 6:3/1', 70),
    pl('C arpeggio, A shape', 'C E G around the A-shape C at fret 3.', '5:3/0.5 4:2/0.5 4:5/0.5 3:5/0.5 2:5/0.5 1:3/0.5 2:5/1 | 3:5/1 4:5/1 4:2/1 5:3/1', 70),
    qz('An arpeggio is...', ['A chord played one note at a time', 'A fast strum', 'A seven-note scale'], 0, 'Arpeggio comes from the Italian word for harp.'),
    pl('A arpeggio, E shape', 'A C# E around the E-shape A at fret 5.', '6:5/0.5 5:4/0.5 5:7/0.5 4:7/0.5 3:6/0.5 2:5/0.5 1:5/1 | 2:5/1 3:6/1 4:7/1 6:5/1', 70),
    pl('Am arpeggio, Em shape', 'A C E around the Am barre at fret 5.', '6:5/0.5 6:8/0.5 5:7/0.5 4:7/0.5 3:5/0.5 2:5/0.5 1:5/0.5 1:8/0.5 | 1:5/0.5 2:5/0.5 3:5/0.5 4:7/0.5 5:7/0.5 6:8/0.5 6:5/1', 70),
    im('Arpeggio jam', 'On each new chord, start your phrase on one of its chord tones.', 'C major pentatonic', ['C', 'Am', 'F', 'G'], 80, 8, [7, 10])
  ]);

  lesson(7, 'Pentatonic Boxes Meet CAGED', 'Every scale box wraps around a chord shape.', 9, [
    rd('Boxes around chords', "<p>Here's the big idea: each minor pentatonic box wraps around one minor chord shape.</p><ul><li><b>Box 1</b> (frets 5-8) surrounds the <b>Em-shape</b> Am barre at fret 5.</li><li><b>Box 2</b> (frets 7-10) surrounds the <b>Dm-shape</b> Am at fret 7.</li><li><b>Box 4</b> (frets 0-3) surrounds the open <b>Am shape</b>.</li></ul><p>When you solo, the chord shape inside the box shows you the strongest notes.</p>"),
    ch('Am, Em shape', 'Barre at fret 5. This chord lives inside box 1.', 'Am', '577555'),
    sc('Box 1 around it', 'Every chord note is in the box. The other notes surround it.', 'A minor pentatonic', [5, 8], 'updown', 80),
    ch('Am, Dm shape', 'Root on string 4, fret 7. This chord lives inside box 2.', 'Am', 'x-x-7-9-10-8'),
    sc('Box 2 around it', 'Find the chord notes as you play.', 'A minor pentatonic', [7, 10], 'updown', 80),
    qz('Box 1 of A minor pentatonic wraps around which chord shape?', ['The Em-shape barre at fret 5', 'The open C chord', 'The D shape at fret 10'], 0, 'Box 1 hugs the Am barre at fret 5.'),
    im('Chord-tone jam', 'Land on A, C or E at the end of each phrase.', 'A minor pentatonic', ['Am', 'Am', 'Dm', 'Am'], 85, 8, [5, 10])
  ]);

  lesson(7, 'Major Pentatonic and CAGED', 'The same boxes with a new home note.', 9, [
    rd('Same boxes, new home', "<p>The <b>major pentatonic</b> uses the same five box shapes as the minor pentatonic. Only the root moves. G major pentatonic (<b>G A B D E</b>) has exactly the same notes as E minor pentatonic.</p><p>So to play G major pentatonic, play an E minor pentatonic box, but treat <b>G</b> as home.</p>"),
    qz('G major pentatonic has the same notes as...', ['E minor pentatonic', 'G minor pentatonic', 'A minor pentatonic'], 0, 'E minor is the relative minor of G major.'),
    ch('G major, E shape', 'Barre at fret 3. The next box wraps around it.', 'G', '355433'),
    sc('G major pentatonic', 'Frets 2 to 5, around the E-shape G.', 'G major pentatonic', [2, 5], 'updown', 70),
    sc('The next box up', 'Frets 7 to 10.', 'G major pentatonic', [7, 10], 'updown', 70),
    pl('Country-style lick', 'Major pentatonic sounds sweet and bright.', '3:2/0.5 3:4h/0.5 2:3/0.5 1:3/0.5 2:5/0.5 2:3/0.5 3:4/1 | 3:2/0.5 4:5/0.5 4:2/0.5 5:5/0.5 6:3/2', 80),
    im('Major jam', 'Make up phrases over G, C and D. End on G.', 'G major pentatonic', ['G', 'C', 'D', 'G'], 90, 8, [2, 5])
  ]);

  lesson(7, 'CAGED in Practice', 'Play whole progressions in one area of the neck.', 10, [
    rd('Stay in one place', "<p>CAGED lets you play a progression without jumping around. Pick an area of the neck and use the closest shape for each chord.</p><p>Around frets 3 to 7 in the key of G: <b>G</b> (E shape, fret 3), <b>C</b> (A shape, fret 3), <b>Am</b> (Em shape, fret 5), <b>D</b> (A shape, fret 5).</p>"),
    chg('Low area', 'G, C, Am, D, all near frets 3 to 7.', ['G', 'C', 'Am', 'D'], 60, 4, 3, { G: '355433', C: 'x35553', Am: '577555', D: 'x57775' }),
    st('Strum it', 'G, C, Am, D in one area.', 'D-DU-UDU', 'G/4 C/4 Am/4 D/4', 80, 4),
    rd('Higher up', "<p>The same chords around frets 7 to 12: <b>G</b> (C shape, fret 7), <b>C</b> (E shape, fret 8), <b>Am</b> (Dm shape, fret 7), <b>D</b> (E shape, fret 10).</p>"),
    chg('High area', 'The same progression, higher up.', ['G', 'C', 'Am', 'D'], 55, 4, 3, { G: 'x-10-9-7-8-7', C: '8-10-10-9-8-8', Am: 'x-x-7-9-10-8', D: '10-12-12-11-10-10' }),
    qz('Why play a progression in one area of the neck?', ['Smaller hand movements and smoother changes', 'It is louder', 'It uses fewer strings'], 0, 'Less jumping means smoother, faster changes and a more connected sound.'),
    im('CAGED jam', 'Solo over the progression. Look for the chord shape under your fingers.', 'G major pentatonic', ['G', 'C', 'Am', 'D'], 90, 8),
    sg('Song: Auld Lang Syne', 'Try the chords in different CAGED shapes. Great work finishing Level 7!', 'auld-lang-syne')
  ]);

  /* =====================================================================
     LEVEL 8 - FINGERSTYLE
     ===================================================================== */
  lesson(8, 'Meet p i m a', 'Name your picking fingers and find their home strings.', 8, [
    rd('Fingers have letters', "<p>In fingerstyle, the picking-hand fingers have letters (from their Spanish names):</p><ul><li><b>p</b>: thumb</li><li><b>i</b>: index</li><li><b>m</b>: middle</li><li><b>a</b>: ring</li></ul><p>A simple home base: <b>p</b> plays strings 6, 5 and 4. <b>i</b> plays string 3, <b>m</b> string 2 and <b>a</b> string 1.</p>"),
    rd('Hand position', "<ul><li>Rest your forearm on the guitar so your hand floats over the sound hole.</li><li>The thumb points toward the neck, ahead of the fingers.</li><li>Fingers pluck <b>up into the palm</b>; the thumb pushes <b>down and forward</b>.</li><li>Keep the wrist slightly arched and relaxed.</li></ul><p>Short nails or fingertips both work. Nails give a brighter tone.</p>"),
    pl('p i m a on open strings', 'Thumb on a bass string, then i, m and a on strings 3, 2, 1.', '5:0/1 3:0/1 2:0/1 1:0/1 | 4:0/1 3:0/1 2:0/1 1:0/1 | 6:0/1 3:0/1 2:0/1 1:0/1 | 5:0/4', 60),
    pl('p a m i', 'Now the fingers go the other way.', '5:0/1 1:0/1 2:0/1 3:0/1 | 4:0/1 1:0/1 2:0/1 3:0/1', 60),
    qz('Which finger is "m"?', ['Thumb', 'Index', 'Middle', 'Ring'], 2, 'p thumb, i index, m middle, a ring.'),
    qz('In the home position, which strings does the thumb play?', ['Strings 1, 2 and 3', 'Strings 4, 5 and 6', 'Only string 1'], 1, 'The thumb takes the bass strings: 6, 5 and 4.'),
    pl('p i m a on chords', 'Hold C, then Am. The thumb moves between two bass strings.', '5:3/0.5 3:0/0.5 2:1/0.5 1:0/0.5 4:2/0.5 3:0/0.5 2:1/0.5 1:0/0.5 | 5:0/0.5 3:2/0.5 2:1/0.5 1:0/0.5 4:2/0.5 3:2/0.5 2:1/0.5 1:0/0.5', 70)
  ]);

  lesson(8, 'The Thumb Keeps Time', 'A steady bass that runs on autopilot.', 8, [
    rd('An independent thumb', "<p>In most fingerstyle music, the thumb plays a steady bass on every beat, like a drummer's kick drum. The fingers add notes on top.</p><p>The goal: a thumb that keeps going on <b>autopilot</b>, whatever the fingers do.</p>"),
    pl('Thumb only', 'Hold each chord. The thumb plays root, other bass note, root, other bass note.', '5:3/1 4:2/1 5:3/1 4:2/1 | 5:0/1 4:2/1 5:0/1 4:2/1 | 6:3/1 4:0/1 6:3/1 4:0/1 | 5:3/4', 70),
    rd('Fingers between the beats', "<p>Keep the thumb steady and add a finger note on the <b>&</b> of each beat. Thumb, finger, thumb, finger: like two people taking turns.</p>"),
    pl('Thumb and fingers', 'C, then G. The thumb never stops.', '5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 | 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5', 70),
    qz('In fingerstyle, the thumb usually...', ['Plays a steady bass on the beats', 'Rests on the guitar top', 'Plays only the high e string'], 0, 'The steady thumb is the heartbeat of fingerstyle.'),
    pl('Am and E', 'A darker progression with the same idea.', '5:0/0.5 2:1/0.5 4:2/0.5 1:0/0.5 5:0/0.5 2:1/0.5 4:2/0.5 1:0/0.5 | 6:0/0.5 3:1/0.5 4:2/0.5 2:0/0.5 6:0/0.5 3:1/0.5 4:2/0.5 2:0/0.5', 70)
  ]);

  lesson(8, 'Pinches', 'Thumb and finger together: bass and melody at once.', 8, [
    rd('The pinch', "<p>A <b>pinch</b> is the thumb and a finger plucking at exactly the same moment, as if pinching the strings. It puts a bass note and a melody note on the same beat.</p>"),
    pl('Pinch on open strings', 'Pinch on beat 1, then i, m, i.', '6:0+1:0/1 3:0/1 2:0/1 3:0/1 | 5:0+1:0/1 3:0/1 2:0/1 3:0/1', 70),
    pl('Pinch on chords', 'C, D, G, C.', '5:3+1:0/1 3:0/1 2:1/1 3:0/1 | 4:0+1:2/1 3:2/1 2:3/1 3:2/1 | 6:3+1:3/1 3:0/1 2:0/1 3:0/1 | 5:3+2:1/4', 70),
    qz('A pinch is...', ['Thumb and finger plucking together', 'Two fingers on one string', 'A strum with the thumb'], 0, 'Thumb and finger, same moment.'),
    rd('Melody on top', "<p>With pinches, the top note can carry a melody while the thumb holds the bass. Play the melody notes a little louder than the rest.</p>"),
    ls('Listen', 'A melody on top, a bass below and a soft middle note.', '5:3+2:1/1 3:0/1 4:2+1:0/1 3:0/1 | 6:3+1:3/1 3:0/1 4:0+2:3/1 3:0/1 | 5:0+1:0/1 3:2/1 4:2+2:1/1 3:2/1 | 5:3+2:1/4', 80),
    pl('A pinch melody', 'C, G, Am, C. The top notes sing the tune.', '5:3+2:1/1 3:0/1 4:2+1:0/1 3:0/1 | 6:3+1:3/1 3:0/1 4:0+2:3/1 3:0/1 | 5:0+1:0/1 3:2/1 4:2+2:1/1 3:2/1 | 5:3+2:1/4', 70)
  ]);

  lesson(8, 'Arpeggio Patterns', 'Rolling finger patterns for gentle accompaniment.', 8, [
    rd('Rolling patterns', "<p>Fingerstyle accompaniment often uses <b>arpeggio patterns</b>: the same order of fingers repeated on each chord. Two favourites:</p><ul><li><b>p i m a</b>: up the chord.</li><li><b>p i m a m i</b>: up and back down.</li></ul><p>Keep the thumb on the chord's root note, and let all the notes ring together.</p>"),
    pl('p i m a', 'Twice per bar, on C and G.', '5:3/0.5 3:0/0.5 2:1/0.5 1:0/0.5 5:3/0.5 3:0/0.5 2:1/0.5 1:0/0.5 | 6:3/0.5 3:0/0.5 2:0/0.5 1:3/0.5 6:3/0.5 3:0/0.5 2:0/0.5 1:3/0.5', 70),
    pl('Up and back down', 'p i m a m i m i on Am and Fmaj7.', '5:0/0.5 3:2/0.5 2:1/0.5 1:0/0.5 2:1/0.5 3:2/0.5 2:1/0.5 3:2/0.5 | 4:3/0.5 3:2/0.5 2:1/0.5 1:0/0.5 2:1/0.5 3:2/0.5 2:1/0.5 3:2/0.5', 70),
    qz('In an arpeggio pattern, the thumb usually plays...', ['The root of the chord', 'The highest note', 'Nothing at all'], 0, 'The root in the bass grounds the chord.'),
    rd('p i m i', "<p>Another useful pattern is <b>p i m i</b>. It has a gentle rocking feel. On beat 3, the thumb moves to another bass note.</p>"),
    pl('p i m i', 'G, Em, C, D.', '6:3/0.5 3:0/0.5 2:0/0.5 3:0/0.5 4:0/0.5 3:0/0.5 2:0/0.5 3:0/0.5 | 6:0/0.5 3:0/0.5 2:0/0.5 3:0/0.5 4:2/0.5 3:0/0.5 2:0/0.5 3:0/0.5 | 5:3/0.5 3:0/0.5 2:1/0.5 3:0/0.5 4:2/0.5 3:0/0.5 2:1/0.5 3:0/0.5 | 4:0/0.5 3:2/0.5 2:3/0.5 3:2/0.5 5:0/0.5 3:2/0.5 2:3/0.5 3:2/0.5', 75)
  ]);

  lesson(8, 'Arpeggios in 3/4', 'Flowing, harp-like patterns in waltz time.', 9, [
    rd('Six notes per bar', "<p>In 3/4, the pattern <b>p i m a m i</b> fits perfectly: six eighth notes, three beats. It gives a flowing, harp-like sound.</p>"),
    ls('Listen', 'Am and E in 3/4.', '5:0/0.5 3:2/0.5 2:1/0.5 1:0/0.5 2:1/0.5 3:2/0.5 | 6:0/0.5 3:1/0.5 2:0/0.5 1:0/0.5 2:0/0.5 3:1/0.5', 90, { timeSig: [3, 4] }),
    pl('Am and E', 'p i m a m i on each chord.', '5:0/0.5 3:2/0.5 2:1/0.5 1:0/0.5 2:1/0.5 3:2/0.5 | 6:0/0.5 3:1/0.5 2:0/0.5 1:0/0.5 2:0/0.5 3:1/0.5', 80, { timeSig: [3, 4] }),
    pl('Am, Dm, E, Am', 'Four bars. Change chords right on beat 1.', '5:0/0.5 3:2/0.5 2:1/0.5 1:0/0.5 2:1/0.5 3:2/0.5 | 4:0/0.5 3:2/0.5 2:3/0.5 1:1/0.5 2:3/0.5 3:2/0.5 | 6:0/0.5 3:1/0.5 2:0/0.5 1:0/0.5 2:0/0.5 3:1/0.5 | 5:0/0.5 3:2/0.5 2:1/0.5 1:0/0.5 2:1/0.5 3:2/0.5', 80, { timeSig: [3, 4] }),
    rd('Melody on top', "<p>In many classical pieces, the top note of each arpeggio carries a melody. Play string 1 with <b>a</b> a little louder than the rest, so the tune sings out.</p>"),
    qz('How many eighth notes fit in a bar of 3/4?', ['Three', 'Six', 'Eight'], 1, 'Three beats, two eighth notes each.'),
    pl('A moving top line', 'Open E minor below, a falling melody on string 1: B, A, G, E.', '6:0/0.5 3:0/0.5 2:0/0.5 1:7@4/0.5 2:0/0.5 3:0/0.5 | 6:0/0.5 3:0/0.5 2:0/0.5 1:5@2/0.5 2:0/0.5 3:0/0.5 | 6:0/0.5 3:0/0.5 2:0/0.5 1:3@1/0.5 2:0/0.5 3:0/0.5 | 6:0/0.5 3:0/0.5 2:0/0.5 1:0/0.5 2:0/0.5 3:0/0.5', 80, { timeSig: [3, 4] }),
    sg('Song: Spanish Romance', 'A famous anonymous piece built on exactly this kind of arpeggio.', 'spanish-romance')
  ]);

  lesson(8, 'Travis Picking: The Thumb', 'An alternating bass that sounds like two players.', 8, [
    rd('Alternating bass', "<p><b>Travis picking</b>, named after a country guitarist of the 1940s, rests on an alternating thumb: the thumb swings between two bass strings on every beat, <b>root, other bass note, root, other bass note</b>.</p><p>It sounds like a bass player and a guitarist at once.</p>"),
    rd('Bass strings for each chord', "<ul><li><b>C</b>: string 5, then string 4.</li><li><b>G</b>: string 6, then string 4.</li><li><b>Am</b>: string 5, then string 4.</li><li><b>D</b>: string 4, then string 3.</li><li><b>Em</b>: string 6, then string 4.</li></ul>"),
    pl('Thumb on C and G', 'Steady quarter notes. Mute lightly with the palm if it gets boomy.', '5:3/1 4:2/1 5:3/1 4:2/1 | 6:3/1 4:0/1 6:3/1 4:0/1', 70),
    qz('In Travis picking, the thumb...', ['Alternates between two bass strings', 'Plays only the highest string', 'Strums all the strings'], 0, 'Root, other bass note, root, other bass note.'),
    rd('A richer C', "<p>On C, many players move finger 3 between string 5 (fret 3) and string 6 (fret 3) on beat 3. The bass then walks C, E, G, E.</p>"),
    pl('C with a moving bass', 'Finger 3 hops from string 5 to string 6 and back.', '5:3/1 4:2/1 6:3/1 4:2/1 | 5:3/1 4:2/1 6:3/1 4:2/1', 70),
    pl('Change chords, keep the thumb', 'C, G, Am, D.', '5:3/1 4:2/1 5:3/1 4:2/1 | 6:3/1 4:0/1 6:3/1 4:0/1 | 5:0/1 4:2/1 5:0/1 4:2/1 | 4:0/1 3:2/1 4:0/1 3:2/1', 75)
  ]);

  lesson(8, 'Travis Picking: Add the Fingers', 'Fill the gaps between the thumb.', 9, [
    rd('Fingers in the gaps', "<p>Now the fingers fill the gaps. The thumb keeps going on every beat, and the fingers pluck on some of the <b>&</b>s in between.</p><p>Build it up slowly. If it falls apart, go back to the thumb alone, then add the fingers one at a time.</p>"),
    pl('Step 1: one finger', 'Thumb on every beat, m on the & after beats 1 and 3.', '5:3/0.5 2:1/0.5 4:2/1 5:3/0.5 2:1/0.5 4:2/1 | 6:3/0.5 2:0/0.5 4:0/1 6:3/0.5 2:0/0.5 4:0/1', 70),
    pl('Step 2: every &', 'A finger on every &: a on string 1, then m on string 2.', '5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 | 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5', 70),
    rd('Pinch to start', "<p>Many Travis patterns start with a <b>pinch</b> on beat 1: thumb and a finger together. It anchors the pattern.</p>"),
    pl('Step 3: with a pinch', 'Pinch on beat 1, then fingers on the &s.', '5:3+1:0/0.5 2:1/0.5 4:2/0.5 1:0/0.5 5:3/0.5 2:1/0.5 4:2/0.5 1:0/0.5 | 6:3+1:3/0.5 2:0/0.5 4:0/0.5 1:3/0.5 6:3/0.5 2:0/0.5 4:0/0.5 1:3/0.5', 70),
    qz('If your Travis pattern falls apart, what should you do?', ['Go back to the thumb alone, then add fingers one by one', 'Play faster', 'Drop the thumb'], 0, 'The thumb is the foundation. Rebuild on top of it.'),
    ls('Listen', 'The full pattern on C, Am, G, C.', '5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 | 5:0/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:0/0.5 1:0/0.5 4:2/0.5 2:1/0.5 | 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5 | 5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:3/2', 90),
    pl('A full progression', 'C, Am, G, C with the step 2 pattern.', '5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 | 5:0/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:0/0.5 1:0/0.5 4:2/0.5 2:1/0.5 | 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5 6:3/0.5 1:3/0.5 4:0/0.5 2:0/0.5 | 5:3/0.5 1:0/0.5 4:2/0.5 2:1/0.5 5:3/2', 75)
  ]);

  lesson(8, 'Rest Strokes, Free Strokes and Tone', 'Make melodies sing.', 8, [
    rd('Two ways to pluck', "<ul><li><b>Free stroke</b>: the finger plucks and moves up into the air, clear of the next string. Use it for arpeggios and chords.</li><li><b>Rest stroke</b>: the finger plucks through the string and comes to <b>rest on the next string</b>. It gives a fuller, louder note, perfect for melodies.</li></ul><p>Alternate <b>i</b> and <b>m</b> for melodies: i m i m, like walking.</p>"),
    rd('Tone colour', "<p>Where you pluck changes the tone. Near the bridge: bright and thin. Over the end of the fretboard: warm and round. Classical players move their hand to colour the music.</p>"),
    pl('Rest strokes, i m i m', 'Alternate i and m with rest strokes. Make every note full and even.', '2:1/1 2:3/1 1:0/1 1:1/1 | 1:3/1 1:1/1 1:0/1 2:3/1 | 2:1/4', 70),
    qz('For a singing melody note, which stroke gives the fuller sound?', ['Free stroke', 'Rest stroke'], 1, 'The rest stroke drives the string toward the guitar top, so it sounds fuller.'),
    rd('Melody and bass', "<p>Now combine them: the thumb plays the bass with free strokes, and the melody on top uses rest strokes so it stands out.</p>"),
    ls('Listen', 'A short melody over a bass line in 3/4.', '5:0+1:0/2 1:1/1 | 4:0+1:3/2 1:1/1 | 6:0+1:0/2 2:3/1 | 5:0+2:1/3', 80, { timeSig: [3, 4] }),
    pl('Melody with bass', 'The thumb takes the bass, the fingers sing the melody.', '5:0+1:0/2 1:1@1/1 | 4:0+1:3@3/2 1:1@1/1 | 6:0+1:0/2 2:3@3/1 | 5:0+2:1@1/3', 70, { timeSig: [3, 4] })
  ]);

  lesson(8, 'Fingerstyle Accompaniment', 'Simple patterns that support a voice.', 9, [
    rd('Accompanying a singer', "<p>Fingerstyle is a lovely way to accompany a voice or another instrument. Simple, steady patterns work best: they leave room for the melody.</p><ul><li><b>Bass and pluck</b>: the thumb plays the bass, then i m a pluck the top three strings together.</li><li><b>Ballad pattern</b>: thumb, i, then m and a together, then i.</li></ul>"),
    pl('Bass and pluck', 'Thumb, pluck, other bass, pluck. C, then G.', '5:3/1 3:0+2:1+1:0/1 4:2/1 3:0+2:1+1:0/1 | 6:3/1 3:0+2:0+1:3/1 4:0/1 3:0+2:0+1:3/1', 75),
    pl('Ballad pattern', 'Am, Fmaj7, C, G.', '5:0/0.5 3:2/0.5 2:1+1:0/0.5 3:2/0.5 4:2/0.5 3:2/0.5 2:1+1:0/0.5 3:2/0.5 | 4:3/0.5 3:2/0.5 2:1+1:0/0.5 3:2/0.5 4:3/0.5 3:2/0.5 2:1+1:0/0.5 3:2/0.5 | 5:3/0.5 3:0/0.5 2:1+1:0/0.5 3:0/0.5 4:2/0.5 3:0/0.5 2:1+1:0/0.5 3:0/0.5 | 6:3/0.5 3:0/0.5 2:0+1:3/0.5 3:0/0.5 4:0/0.5 3:0/0.5 2:0+1:3/0.5 3:0/0.5', 75),
    qz('When accompanying a singer, the best patterns are usually...', ['Simple and steady', 'As busy as possible', 'Always in 3/4'], 0, 'Leave space for the voice. A steady pattern supports it.'),
    rd('Dynamics', "<p>Play softer under the voice, and a little louder between the lines. Small changes in volume make an accompaniment breathe.</p>"),
    pl('Folk waltz accompaniment', 'Bass on beat 1, pluck on 2 and 3. G, C, D, G.', '6:3/1 3:0+2:0+1:3/1 3:0+2:0+1:3/1 | 5:3/1 3:0+2:1+1:0/1 3:0+2:1+1:0/1 | 4:0/1 3:2+2:3+1:2/1 3:2+2:3+1:2/1 | 6:3/1 3:0+2:0+1:3/1 3:0+2:0+1:3/1', 90, { timeSig: [3, 4] }),
    sg('Song: Shenandoah', 'A slow, beautiful folk song. Accompany it gently.', 'shenandoah')
  ]);

  lesson(8, 'Classical Pieces', 'Two voices, one guitar.', 10, [
    rd('Reading a classical piece', "<p>Classical guitar pieces combine everything: a melody, a bass line and sometimes chords in between, all played on one guitar.</p><ul><li>The thumb takes the bass.</li><li>The fingers take the melody.</li><li>Learn each voice alone first: the bass, then the melody, then both together.</li></ul>"),
    pl('Bass alone', 'Just the thumb: E, A, B, E.', '6:0/4 | 5:0/4 | 5:2/4 | 6:0/4', 70),
    pl('Melody alone', 'Just the fingers, alternating i and m.', '1:0/1 1:2@1/1 1:3@2/1 1:2@1/1 | 1:0/1 2:1@1/1 3:2@2/1 2:1@1/1 | 1:2@3/1 3:2@2/1 2:0/1 3:2@2/1 | 1:0/4', 70),
    pl('Both together', 'Pinch on each beat 1, then the melody carries on above the ringing bass.', '6:0+1:0/1 1:2@1/1 1:3@2/1 1:2@1/1 | 5:0+1:0/1 2:1@1/1 3:2@2/1 2:1@1/1 | 5:2@2+1:2@3/1 3:2@1/1 2:0/1 3:2@1/1 | 6:0+2:0+1:0/4', 65),
    qz('How should you learn a two-voice piece?', ['Each voice alone first, then together', 'Both voices at full speed from the start', 'Melody only'], 0, 'Separate, then combine. Slow and accurate beats fast and messy.'),
    rd('Bach on the guitar', "<p>J. S. Bach wrote his famous Bourrée in E minor around 1710 for the lute, the guitar's ancestor. Two voices chase each other: a bass line and a melody. It's a rite of passage for fingerstyle players.</p>"),
    sg('Song: Bourrée in E minor', 'Take it slowly, voice by voice. Great work finishing Level 8!', 'bourree-em')
  ]);

  /* =====================================================================
     LEVEL 9 - LEAD GUITAR
     ===================================================================== */
  var BLUES_A = ['A7', 'A7', 'A7', 'A7', 'D7', 'D7', 'A7', 'A7', 'E7', 'D7', 'A7', 'E7'];
  var BLUES_A_LANE = 'A7/4 A7/4 A7/4 A7/4 | D7/4 D7/4 A7/4 A7/4 | E7/4 D7/4 A7/4 E7/4';
  /* one bar of the shuffle boogie on bass string s (5 = A, 4 = D, 6 = E): root + fifth, root + sixth */
  function boogie(s) {
    var a = s + ':0+' + (s - 1) + ':2', b = s + ':0+' + (s - 1) + ':4';
    return [a + '/2:3', a + '/1:3', b + '/2:3', b + '/1:3', a + '/2:3', a + '/1:3', b + '/2:3', b + '/1:3'].join(' ');
  }

  lesson(9, 'Slides', 'Glide between notes and shift positions smoothly.', 8, [
    rd('Sliding', "<p>A <b>slide</b> moves from one note to another by gliding a finger along the string, keeping the pressure on. Pick the first note only: the second note sounds from the slide.</p><p>In tab, a slide is marked <b>s</b>.</p>"),
    rd('How to slide', "<ul><li>Keep pressing as you move. Ease off and the note dies.</li><li>Move the whole hand, not just the finger.</li><li>Aim for the target fret and stop cleanly on it. Don't overshoot.</li></ul>"),
    pl('Slide up, slide down', 'Pick once, slide up two frets, slide back.', '3:5/1 3:7s/1 3:5s/2 | 2:5/1 2:8s/1 2:5s/2', 70),
    pl('Shift position', 'Slides carry you from box 1 into box 2 and higher.', '4:5/0.5 4:7/0.5 3:5/0.5 3:7/0.5 3:9s/1 2:8/0.5 2:10/0.5 | 1:8/0.5 1:10/0.5 1:12s/1 1:10/0.5 1:8/0.5 2:10/1', 70),
    qz('During a slide, you pick...', ['Only the first note', 'Both notes', 'Neither note'], 0, 'The slide itself makes the second note sound.'),
    ls('Listen', 'A melody that slides into its notes.', '4:2/1 4:4s/1 3:2/1 3:4s/1 | 2:3/0.5 2:5s/0.5 2:3s/0.5 2:1/0.5 3:2/2', 80),
    pl('Sliding melody', 'Slide into the second note of each pair.', '4:2/1 4:4s/1 3:2/1 3:4s/1 | 2:3/0.5 2:5s/0.5 2:3s/0.5 2:1/0.5 3:2/2', 70)
  ]);

  lesson(9, 'Bending: Half and Full', 'Make the guitar sing, in tune.', 10, [
    rd('Bending', "<p>A <b>bend</b> pushes the string sideways so its pitch rises. It's the guitar's way of singing.</p><ul><li><b>Half bend</b>: up by one fret's worth (a half step).</li><li><b>Full bend</b>: up by two frets' worth (a whole step).</li></ul><p>On strings 1, 2 and 3, push the string up toward the ceiling. On the low strings, pull it down toward the floor.</p>"),
    rd('Use three fingers', "<p>Bend with your <b>ring finger</b>, and put fingers 1 and 2 on the same string behind it to help push. Turn your wrist, as if turning a door handle. The power comes from the wrist, not the fingers.</p><p>A bend must reach the right pitch. A bend that falls short sounds out of tune.</p>"),
    pl('Target, then bend', 'First play the target note at fret 10. Then bend fret 8 up until it matches.', '2:10/2 2:8b@3/2 | 2:10/2 2:8b@3/2', 60),
    pl('G-string full bend', 'Target at fret 9, then bend fret 7 up to it.', '3:9/2 3:7b@3/2 | 3:9/2 3:7b@3/2', 60),
    pl('Half bends', 'Just one fret\'s worth. Compare with the target first.', '2:9/2 2:8b1@3/2 | 3:8/2 3:7b1@3/2', 60),
    qz('A full bend raises the note by...', ['One fret', 'Two frets', 'Three frets'], 1, 'A full bend is a whole step: the same as two frets.'),
    qz('On string 2, which way do you usually bend?', ['Up, toward the ceiling', 'Down, toward the floor', 'Along the string'], 0, 'Push the top strings up. Pull the low strings down.'),
    pl('Bending lick', 'Two bends in A minor pentatonic, box 1.', '3:7b@3/1 3:5@1/1 4:7@3/2 | 2:8b@3/1 2:5@1/1 3:7@3/1 3:5@1/1', 70)
  ]);

  lesson(9, 'Bend and Release', 'Up, hold, and back down.', 8, [
    rd('Release', "<p>A <b>release</b> brings a bent note back down to where it started, without picking again. Bend up, hold it, then let the string slowly return.</p><p>In tab: a bend, then a release (<b>r</b>) at the same fret.</p>"),
    pl('Bend, hold, release', 'Pick once. Up, down, then the next note.', '2:8b@3/1 2:8r/1 2:5@1/2 | 3:7b@3/1 3:7r/1 3:5@1/2', 60),
    pl('Release into a phrase', 'Bend on the top string, release, and walk down the box.', '1:8b@4/1 1:8r/1 1:5@1/1 2:8@4/1 | 2:5@1/1 3:7b@3/1 3:7r/1 3:5@1/1', 70),
    qz('A release...', ['Brings a bent note back down without picking again', 'Is a second bend', 'Means letting go of the string completely'], 0, 'Bend up, then let it back down while the note rings.'),
    ls('Listen: the blues cry', 'A half bend, a release, and a low bend.', '2:8b1/1 2:8r/1 2:5/1 3:7/1 | 3:5/1 4:5b/1 4:5r/1 6:5/1', 80),
    pl('The blues cry', 'Small half bend on string 2, full bend on string 4 (pull it down toward the floor).', '2:8b1@3/1 2:8r/1 2:5@1/1 3:7@3/1 | 3:5@1/1 4:5b@1/1 4:5r/1 6:5@1/1', 70),
    pl('Bends in time', 'Same ideas, now with eighth notes.', '2:8b/0.5 2:8r/0.5 2:5/0.5 3:7/0.5 3:5/1 4:7/1 | 4:5/0.5 4:7/0.5 5:7/0.5 5:5/0.5 6:5/2', 75)
  ]);

  lesson(9, 'Vibrato', 'Give long notes a voice.', 8, [
    rd('Vibrato', "<p><b>Vibrato</b> is a gentle, repeated wobble in pitch that makes a long note sing, like a singer holding a note.</p><ul><li>Fret the note, then make tiny bends and releases, over and over.</li><li>Move from the <b>wrist</b>, like the bend motion, only smaller.</li><li>Keep it even and in time: slow and wide for blues, faster and narrower for rock.</li></ul>"),
    pl('Long notes with vibrato', 'Four beats each. Start the wobble once the note is ringing.', '1:5v@1/4 | 2:8v@3/4', 60),
    pl('On the G string', 'Even, controlled vibrato.', '3:7v@3/4 | 3:5v@1/4', 60),
    qz('Vibrato comes mostly from...', ['The wrist', 'The pick', 'The picking-hand thumb'], 0, 'A relaxed wrist rotation gives a smooth, even vibrato.'),
    rd('Vibrato ends a phrase', "<p>Vibrato is the full stop at the end of a musical sentence. Play a short phrase, then hold its last note with vibrato.</p><p>Advanced: hold a bend at the target pitch and add a tiny vibrato on top.</p>"),
    pl('Phrase ending in vibrato', 'Down the box, and let the last A sing.', '1:5/0.5 1:8/0.5 1:5/0.5 2:8/0.5 2:5/1 3:7/1 | 3:5/0.5 3:7/0.5 3:5/0.5 4:7/0.5 4:7v/2', 70)
  ]);

  lesson(9, 'Legato Runs', 'Fast, flowing lines with few picked notes.', 9, [
    rd('Smooth and fast', "<p>Combine hammer-ons, pull-offs and slides to play fast, flowing <b>legato</b> runs. Pick only the first note on each string. The fretting hand does the rest.</p><p>Aim for even volume and even timing: every note the same size.</p>"),
    pl('Up the box with hammers', 'Pick, hammer, next string.', '6:5/0.5 6:8h/0.5 5:5/0.5 5:7h/0.5 4:5/0.5 4:7h/0.5 3:5/0.5 3:7h/0.5 | 2:5/0.5 2:8h/0.5 1:5/0.5 1:8h/0.5 1:5p/2', 70),
    pl('Down with pull-offs', 'Pick, pull, next string.', '1:8/0.5 1:5p/0.5 2:8/0.5 2:5p/0.5 3:7/0.5 3:5p/0.5 4:7/0.5 4:5p/0.5 | 5:7/0.5 5:5p/0.5 6:8/0.5 6:5p/2.5', 70),
    pl('Triplet legato', 'Three notes per beat, mostly slurred.', '1:8/1:3 1:5p/1:3 2:8/1:3 2:5/1:3 2:8h/1:3 1:5/1:3 1:8/1:3 1:5p/1:3 2:8/1:3 2:5/1', 60),
    qz('In a legato run, you pick...', ['Every note', 'Only the first note on each string', 'No notes at all'], 1, 'Pick once per string. Hammers, pulls and slides do the rest.'),
    pl('Legato lick with a slide', 'Hammer, slide, and finish high with vibrato.', '3:5/0.5 3:7h/0.5 3:9s/1 2:8/0.5 2:10h/0.5 1:8/0.5 1:10h/0.5 | 1:12sv/4', 70)
  ]);

  lesson(9, 'Double Stops', 'Two notes at once for a fatter sound.', 8, [
    rd('Two notes together', "<p>A <b>double stop</b> is two notes played together, usually on neighbouring strings. Double stops add weight and sweetness to a solo.</p><p>Play them with one finger flattened across two strings, or with two fingers.</p>"),
    pl('Fourths on the top strings', 'Flatten one finger across strings 2 and 1.', '2:5+1:5/1 2:8+1:8/1 2:5+1:5/2 | 3:7+2:8/1 3:5+2:5/1 3:5+2:5/2', 70),
    pl('Sliding double stops', 'Slide both notes together.', '2:5+1:5/1 2:8s+1:8s/1 2:5s+1:5s/2 | 3:7+2:8/1 3:5s+2:5s/1 4:7+3:7/2', 70),
    qz('A double stop is...', ['Two notes played together', 'Stopping the band twice', 'A bend held for two beats'], 0, 'Two strings, one moment.'),
    rd('Sweet thirds', "<p>On strings 3 and 2, double stops make sweet <b>thirds</b>, great for country and soul. Walk them up and down the A major scale.</p>"),
    pl('Thirds in A', 'Up and back on strings 3 and 2.', '3:6+2:5/1 3:7+2:7/1 3:9+2:9/1 3:11+2:10/1 | 3:9+2:9/1 3:7+2:7/1 3:6+2:5/2', 70),
    pl('Double-stop lick', 'Fourths walking down A minor pentatonic.', '2:5+1:5/1 2:8+1:8/1 3:7+2:8/0.5 3:5+2:5/0.5 4:7+3:7/1 | 4:5+3:5/2 5:7+4:7/2', 70)
  ]);

  lesson(9, 'The 12-Bar Blues', 'The most famous chord form in popular music.', 10, [
    rd('Twelve bars, three chords', "<p>The <b>12-bar blues</b> is a 12-bar chord pattern behind countless blues, rock and jazz tunes. In the key of A it uses three chords: <b>A7</b> (I), <b>D7</b> (IV) and <b>E7</b> (V).</p><ul><li>Bars 1-4: A7 A7 A7 A7</li><li>Bars 5-8: D7 D7 A7 A7</li><li>Bars 9-12: E7 D7 A7 E7</li></ul><p>The last bar, E7, is the <b>turnaround</b>: it pulls you back to the start.</p>"),
    lsc('Listen to the form', 'Count the bars as you listen.', BLUES_A_LANE, 'D-D-D-D-', 100),
    qz('In a 12-bar blues in A, which chord is in bar 5?', ['A7', 'D7', 'E7'], 1, 'Bars 5 and 6 go to the IV chord, D7.'),
    qz('In a 12-bar blues in A, which chord is in bar 9?', ['A7', 'D7', 'E7'], 2, 'Bar 9 is the V chord, E7, the point of most tension.'),
    chg('A7, D7, E7', 'The three chords of the blues in A.', ['A7', 'D7', 'E7'], 70, 4, 3),
    st('Strum the 12 bars', 'One full chorus of the blues.', 'D-DU-UDU', BLUES_A_LANE, 90, 12),
    rd('The quick change', "<p>A popular variation: go to the IV chord (D7) in bar 2, then back to A7 in bars 3 and 4. It's called the <b>quick change</b>.</p>"),
    st('With the quick change', 'Chucks on 2 and 4 for a driving blues.', 'D-xUD-xU', 'A7/4 D7/4 A7/4 A7/4 | D7/4 D7/4 A7/4 A7/4 | E7/4 D7/4 A7/4 E7/4', 95, 12)
  ]);

  lesson(9, 'The Shuffle', 'Swing the eighths and play the boogie.', 10, [
    rd('Swing feel', "<p>Blues usually <b>shuffles</b>. Instead of two equal eighth notes, each beat is split <b>long-short</b>, like saying <i>hump-ty dump-ty</i>.</p><p>Think of each beat as three triplets: the first note lasts two of them, the second note one.</p>"),
    ls('Straight, then shuffle', 'Bar 1 is straight eighths. Bar 2 shuffles.', '5:0/0.5 5:0/0.5 5:0/0.5 5:0/0.5 5:0/0.5 5:0/0.5 5:0/0.5 5:0/0.5 | 5:0/2:3 5:0/1:3 5:0/2:3 5:0/1:3 5:0/2:3 5:0/1:3 5:0/2:3 5:0/1:3', 90),
    pl('Shuffle on open strings', 'Long-short, long-short. Open A, then open D.', '5:0/2:3 5:0/1:3 5:0/2:3 5:0/1:3 5:0/2:3 5:0/1:3 5:0/2:3 5:0/1:3 | 4:0/2:3 4:0/1:3 4:0/2:3 4:0/1:3 4:0/2:3 4:0/1:3 4:0/2:3 4:0/1:3', 80),
    rd('The boogie pattern', "<p>This classic blues accompaniment uses two strings. The bottom note stays on the root. The top note rocks between the fifth (fret 2) and the sixth (fret 4).</p><p>Same shape for each chord: A on strings 5 and 4, D on strings 4 and 3, E on strings 6 and 5.</p>"),
    pl('Boogie on A and D', 'Finger 1 on fret 2, finger 3 reaches to fret 4.', boogie(5) + ' | ' + boogie(4), 80),
    qz('In a shuffle, each beat is split...', ['Short-long', 'Long-short', 'Into four equal parts'], 1, 'Long-short, like the first two notes of a triplet tied together, then the third.'),
    ls('Listen: the whole blues', 'Twelve bars of boogie in A.', [boogie(5), boogie(5), boogie(5), boogie(5), boogie(4), boogie(4), boogie(5), boogie(5), boogie(6), boogie(4), boogie(5), boogie(6)].join(' | '), 110),
    pl('Turnaround', 'The last four bars: E, D, A, E.', [boogie(6), boogie(4), boogie(5), boogie(6)].join(' | '), 85)
  ]);

  lesson(9, 'Blues Licks', 'Learn the vocabulary, then speak your own sentences.', 10, [
    rd('Licks are vocabulary', "<p>A <b>lick</b> is a short melodic phrase, like a word or a saying in a language. Learn a few, then mix and change them to say your own things.</p><p>All of these use A minor pentatonic, box 1, with bends and vibrato.</p>"),
    pl('Lick 1: the opener', 'A bend on string 3, a quick run, and a vibrato on A.', '3:7b@3/1 2:5@1/0.5 1:5@1/0.5 2:8@4/0.5 2:5@1/0.5 3:7@3/1 | 3:5@1/0.5 3:7@3/0.5 4:7@3/1 4:5@1/0.5 4:7v@3/1.5', 75),
    pl('Lick 2: the blue note', 'Shuffle rhythm, and a half bend to the "blue" note between D and E.', '1:5/2:3 1:8/1:3 1:5/2:3 2:8/1:3 2:5/1 3:7b1@3/1 | 3:5/2:3 3:7/1:3 4:7v/3', 75),
    pl('Lick 3: the turnaround', 'Ends on E, the V. Perfect for bar 12.', '1:5/0.5 2:5/0.5 1:5/0.5 2:5/0.5 3:7/0.5 3:5/0.5 4:7/1 | 5:7/1 5:5/1 5:7v/2', 75),
    qz('What is a lick?', ['A short melodic phrase you can reuse', 'A type of strum', 'A tuning'], 0, 'Licks are building blocks. Change them, combine them and make them yours.'),
    pl('Lick 4: double stops', 'Fourths on top, then a bend and a resolution.', '2:8+1:8/1 2:8+1:8/1 2:5+1:5/1 3:7b/1 | 3:5/1 4:7/1 4:5/0.5 4:7v/1.5', 75),
    im('Mix the licks', 'Play the licks over a 12-bar blues. Change their rhythm and order.', 'A minor pentatonic', BLUES_A, 90, 12, [5, 8])
  ]);

  lesson(9, 'The Blues Scale', 'One extra note with a lot of attitude.', 8, [
    rdf('The flat five', "<p>Add one note to the minor pentatonic and you get the <b>blues scale</b>: the <b>flat five</b>. In A, that's Eb. A blues scale: <b>A C D Eb E G</b>.</p><p>The flat five is a passing note: slide or walk through it, don't sit on it.</p>",
      '6:5:A 6:8:C 5:5:D 5:6:Eb 5:7:E 4:5:G 4:7:A 3:5:C 3:7:D 3:8:Eb 2:5:E 2:8:G 1:5:A 1:8:C', 3, 10),
    sc('A blues scale', 'Box 1 plus the flat five on strings 5 and 3.', 'A blues', '6:5@1/1 6:8@4/1 5:5@1/1 5:6@2/1 | 5:7@3/1 4:5@1/1 4:7@3/1 3:5@1/1 | 3:7@3/1 3:8@4/1 2:5@1/1 2:8@4/1 | 1:5@1/1 1:8@4/1', 'updown', 70),
    pl('Chromatic blues run', 'D, Eb, E: the flat five as a passing note.', '5:5/0.5 5:6/0.5 5:7/0.5 4:5/0.5 4:7/1 3:5/0.5 3:7/0.5 | 3:8/0.5 3:7/0.5 3:5/0.5 4:7/0.5 4:7v/2', 75),
    qz('What note does the blues scale add to A minor pentatonic?', ['Eb', 'F#', 'B'], 0, 'The flat five: Eb in the key of A.'),
    rd('Minor notes over major chords', "<p>Here's a blues secret: the minor pentatonic has a C, but A7 has a C#. That rub is part of the blues sound!</p><p>Try bending the C (string 3, fret 5) up just a little, a quarter step, so it lands between C and C#.</p>"),
    im('Blues scale jam', 'Use the blues scale over a 12-bar blues.', 'A blues', BLUES_A, 90, 12, [5, 8])
  ]);

  lesson(9, 'Phrasing: Call and Response', 'Make your solos talk.', 9, [
    rd('Say something', "<ul><li><b>Leave space.</b> Silence lets your phrases breathe. Play a phrase, then rest.</li><li><b>Call and response.</b> Play a short phrase (the call), then answer it with a different one (the response).</li><li><b>Repeat and vary.</b> Play a phrase, then play it again with one change.</li><li><b>Land on chord tones.</b> End phrases on a note of the current chord, like A or E over A7.</li></ul>"),
    pl('The call', 'A short phrase, then a full bar of silence.', '1:8/1 1:5/0.5 2:8/0.5 2:5/2 | r/4', 75),
    pl('The response', 'An answer that comes home to A.', '3:7/1 3:5/0.5 4:7/0.5 4:5/1 5:7/1 | 4:7v/4', 75),
    qz('Why leave space between phrases?', ['So the music can breathe and phrases stand out', 'Because the scale has run out', 'To retune the guitar'], 0, 'Space turns a stream of notes into sentences.'),
    rd('Rhythm is king', "<p>A simple phrase with a strong rhythm beats a fast run with no shape. Try playing just one or two notes with a great rhythm. Then repeat that rhythm with different notes.</p>"),
    rh('A rhythmic motif', 'Tap this short motif, rest, and answer it.', '0.5 0.5 1 -2 0.5 0.5 1 -1 1', 80),
    im('Call-and-response jam', 'Call in one bar, answer in the next. Leave space!', 'A minor pentatonic', BLUES_A, 85, 12, [5, 8]),
    sg('Song: Blues in A', 'Play a full blues in A. Use your licks and leave some space.', 'blues-in-a')
  ]);

  lesson(9, 'Lead Checkpoint: Minor Blues', 'A darker blues to test every lead skill.', 10, [
    rd('The minor blues', "<p>A <b>minor blues</b> uses minor chords: <b>Am7</b> (i), <b>Dm7</b> (iv) and <b>Em7</b> (v), often with E7 at the very end. A minor pentatonic fits like a glove: every note of Am7 (A C E G) is in the scale.</p>"),
    lsc('Listen', 'Twelve bars of minor blues.', 'Am7/4 Am7/4 Am7/4 Am7/4 | Dm7/4 Dm7/4 Am7/4 Am7/4 | Em7/4 Dm7/4 Am7/4 E7/4', 'D-xUD-xU', 90),
    pl('Bend check', 'Play the target, then match it with a bend.', '2:10/2 2:8b/2 | 3:9/2 3:7b/2', 70),
    pl('Slide and vibrato check', 'Slide up, sing the top note, then come down.', '3:5/0.5 3:7s/0.5 2:5/1 1:5v/2 | 1:8/0.5 1:5/0.5 2:8/1 2:5v/2', 70),
    qz('Which scale fits perfectly over Am7?', ['A minor pentatonic', 'A major pentatonic', 'D major'], 0, 'Am7 is A C E G: all four notes are in A minor pentatonic.'),
    im('Minor blues jam', 'Use everything: bends, slides, vibrato, double stops and space.', 'A minor pentatonic', ['Am7', 'Am7', 'Am7', 'Am7', 'Dm7', 'Dm7', 'Am7', 'Am7', 'Em7', 'Dm7', 'Am7', 'E7'], 85, 12, [5, 8]),
    sg('Song: Minor Blues Shuffle', 'A moody shuffle in A minor. Great work finishing Level 9!', 'minor-blues-shuffle')
  ]);

  /* =====================================================================
     LEVEL 10 - MASTER
     ===================================================================== */
  lesson(10, 'The Harmonized Major Scale', 'Seven chords from one scale.', 10, [
    rd('Chords from a scale', "<p>Build a chord on every note of the major scale, using only notes from that scale, and you get the seven <b>diatonic chords</b> of the key.</p><p>In C major: <b>C Dm Em F G Am Bdim</b>.</p><p>The pattern is the same in every major key: <b>major, minor, minor, major, major, minor, diminished</b>. We number them with Roman numerals: <b>I ii iii IV V vi vii°</b> (capitals for major, small letters for minor).</p>"),
    rd('Stacking thirds', "<p>To build each chord, take a scale note, skip one, take the next, skip one, take the next: C-E-G, D-F-A, E-G-B, and so on. This is called <b>stacking thirds</b>.</p>"),
    qz('In any major key, chord ii is...', ['Major', 'Minor', 'Diminished'], 1, 'I ii iii IV V vi vii°: ii is minor.'),
    qz('In G major, which chord is vi?', ['Em', 'Am', 'D'], 0, 'G A B C D E F#: the sixth note is E, and vi is minor.'),
    rdc('B diminished', "<p>The diminished chord, vii°, sounds tense and unstable. It wants to resolve to I. Bdim is B D F.</p>", 'Bdim', 'x2343x'),
    ch('Play Bdim', 'Strum strings 5 to 2 only.', 'Bdim', 'x2343x'),
    chg('All seven chords', 'Climb the harmonized C major scale and come home.', ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'], 60, 4, 1, { Bdim: 'x2343x' }),
    er('Name the progression', 'Listen to a chord progression and pick its numbers.', 'progression', ['I-IV-V-I', 'I-vi-IV-V', 'I-V-vi-IV'], 6),
    st('A diatonic loop', 'C, Am, Dm, G: I vi ii V.', 'D-DU-UDU', 'C/4 Am/4 Dm/4 G/4', 85, 4)
  ]);

  lesson(10, 'Nashville Numbers and Transposing', 'Think in numbers and play in any key.', 10, [
    rd('Chords by number', "<p>Session players often write chords as <b>numbers</b>: 1 for the I chord, 4 for IV, 6m (or 6-) for vi, and so on. This is the <b>Nashville number system</b>.</p><p>The magic: <b>1 5 6m 4</b> is the same progression in every key. In G it's G D Em C. In D it's D A Bm G.</p>"),
    rd('Transposing', "<p>To <b>transpose</b> a song to a new key, turn the chords into numbers, then back into letters in the new key.</p><ul><li>Key of C: 1 = C, 4 = F, 5 = G, 6m = Am</li><li>Key of G: 1 = G, 4 = C, 5 = D, 6m = Em</li><li>Key of D: 1 = D, 4 = G, 5 = A, 6m = Bm</li><li>Key of A: 1 = A, 4 = D, 5 = E, 6m = F#m</li><li>Key of E: 1 = E, 4 = A, 5 = B, 6m = C#m</li></ul>"),
    qz('In the key of D, what is the 5 chord?', ['G', 'A', 'E'], 1, 'D E F# G A: the fifth note is A.'),
    qz('G C D in the key of G becomes what in the key of A?', ['A D E', 'A C D', 'B E F#'], 0, '1 4 5 in A is A D E.'),
    qz('A song goes 1 6m 4 5. In the key of C, that is...', ['C Am F G', 'C Em F G', 'C Am G F'], 0, '1 = C, 6m = Am, 4 = F, 5 = G.'),
    chg('1 6m 4 5 in D', 'D, Bm, G, A.', ['D', 'Bm', 'G', 'A'], 65, 4, 3),
    st('The same in A', 'A, F#m, D, E. Same numbers, new key.', 'D-DU-UDU', 'A/4 F#m/4 D/4 E/4', 85, 4),
    er('Hear the numbers', 'Which progression is it?', 'progression', ['I-vi-IV-V', 'I-IV-V-I', 'vi-IV-I-V'], 6),
    st('And in E', 'E, C#m, A, B7. C#m is the A-shape minor at fret 4.', 'D-DU-UDU', 'E/4 C#m/4 A/4 B7/4', 85, 4)
  ]);

  lesson(10, 'Seventh Chords Everywhere', 'Four kinds of seventh chord, open and movable.', 10, [
    rd('Four kinds of seventh', "<ul><li><b>maj7</b> (major seventh): dreamy and soft. Cmaj7 = C E G B.</li><li><b>7</b> (dominant seventh): bluesy and restless. G7 = G B D F.</li><li><b>m7</b> (minor seventh): smooth and mellow. Am7 = A C E G.</li><li><b>m7b5</b> (half-diminished): dark and tense. Bm7b5 = B D F A.</li></ul><p>Stack one more third on each chord of the major scale and you get: <b>Imaj7, iim7, iiim7, IVmaj7, V7, vim7, viim7b5</b>.</p>"),
    chg('Diatonic sevenths, part 1', 'Cmaj7, Dm7, Em7, Fmaj7 (open shapes).', ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7'], 60, 4, 2),
    chg('Diatonic sevenths, part 2', 'G7, Am7, Bm7b5, Cmaj7.', ['G7', 'Am7', 'Bm7b5', 'Cmaj7'], 60, 4, 2, { Bm7b5: 'x2323x' }),
    rd('Movable sevenths, root on string 6', "<p>These four-note shapes move anywhere. Mute string 5 with the side of finger 1, and leave string 1 out.</p><ul><li><b>maj7</b>: 3x443x (Gmaj7)</li><li><b>7</b>: 3x343x (G7)</li><li><b>m7</b>: 3x333x (Gm7)</li><li><b>m7b5</b>: 3x332x (Gm7b5)</li></ul>"),
    ch('Gmaj7', 'Root on string 6, fret 3.', 'Gmaj7', '3x443x'),
    ch('Gm7', 'Root on string 6, fret 3.', 'Gm7', '3x333x'),
    qz('Which seventh chord sounds bluesy and wants to resolve?', ['maj7', 'Dominant 7', 'm7'], 1, 'The dominant seventh, like G7, pulls strongly toward its I chord.'),
    er('Hear the sevenths', 'Which kind of seventh chord is it?', 'quality', ['maj7', '7', 'm7'], 8),
    st('A smooth loop', 'Cmaj7, Am7, Dm7, G7.', 'D-DU-UDU', 'Cmaj7/4 Am7/4 Dm7/4 G7/4', 80, 4)
  ]);

  lesson(10, 'Jazz Shell Voicings', 'Root, third and seventh: the essentials.', 10, [
    rd('Just the essentials', "<p>Jazz guitarists often play just three notes: the <b>root</b>, the <b>third</b> and the <b>seventh</b>. These <b>shell voicings</b> are light, clear and easy to move. The third and seventh tell you the chord's quality, so the fifth is left out.</p>"),
    rd('Root on string 6', "<ul><li><b>maj7</b>: 3x44xx (Gmaj7)</li><li><b>7</b>: 3x34xx (G7)</li><li><b>m7</b>: 3x33xx (Gm7)</li></ul><p>Mute the unused strings by letting your fingers lightly touch them.</p>"),
    ch('G7 shell', 'G, F and B.', 'G7', '3x34xx'),
    rd('Root on string 5', "<ul><li><b>maj7</b>: x3x45x (Cmaj7)</li><li><b>7</b>: x3x35x (C7)</li><li><b>m7</b>: x3x34x (Cm7)</li></ul>"),
    ch('Cmaj7 shell', 'C, B and E.', 'Cmaj7', 'x3x45x'),
    rd('The ii-V-I', "<p>The most important progression in jazz is <b>ii-V-I</b>. In C major: <b>Dm7 G7 Cmaj7</b>. With shells your hand hardly moves: from the string-5 shape to the string-6 shape and back.</p>"),
    chg('ii-V-I in C', 'Dm7, G7, Cmaj7 with shells.', ['Dm7', 'G7', 'Cmaj7'], 70, 4, 4, { Dm7: 'x5x56x', G7: '3x34xx', Cmaj7: 'x3x45x' }),
    qz('Which notes does a shell voicing keep?', ['Root, third and seventh', 'Root, fifth and octave', 'Third, fifth and ninth'], 0, 'Root for the bass, third and seventh for the colour.'),
    er('Chord colours', 'Major seventh, dominant seventh or minor seventh?', 'quality', ['maj7', '7', 'm7'], 6),
    st('Comping', 'Short chords on 1 and the & of 2. Jazz players call this comping.', 'D--D----', 'Dm7/4 G7/4 Cmaj7/4 Cmaj7/4', 100, 4)
  ]);

  lesson(10, 'Extended Chords', '9ths, 13ths and other rich colours.', 9, [
    rd('Beyond the seventh', "<p>Keep stacking thirds past the seventh and you reach the <b>9th, 11th and 13th</b>. These <b>extensions</b> add colour: shimmering, jazzy, sophisticated.</p><ul><li><b>add9</b>: a major chord plus the 9th, no seventh.</li><li><b>maj9</b>, <b>m9</b>, <b>9</b>: seventh chords plus the 9th.</li><li><b>13</b>: a dominant seventh plus the 13th. Guitarists usually leave out the 5th and the 9th.</li></ul><p>The 9th is the same note as the 2nd, an octave up. The 13th is the 6th, an octave up.</p>"),
    ch('C9', 'C E Bb D. A funky, soulful dominant chord.', 'C9', 'x3233x'),
    ch('Am9', 'A G C E B: soft and moody.', 'Am9', 'x05557'),
    ch('Cmaj9', 'C E B D: dreamy.', 'Cmaj9', 'x3243x'),
    ch('G13', 'G F B E: the classic jazz and soul 13th.', 'G13', '3x345x'),
    qz('The 9th has the same note name as...', ['The 2nd', 'The 4th', 'The 7th'], 0, 'Nine is an octave plus a second.'),
    rd('Where to use them', "<p>Swap maj9 for maj7 and m9 for m7 for a softer, richer sound. Swap 9 and 13 for plain dominant sevenths in funk, soul and jazz.</p>"),
    chg('Rich vi-ii-V-I', 'Am9, Dm9, G13, Cmaj9: a ii-V-I with the vi chord in front.', ['Am9', 'Dm9', 'G13', 'Cmaj9'], 60, 4, 3, { Am9: 'x05557', Dm9: 'x5355x', G13: '3x345x', Cmaj9: 'x3243x' }),
    st('Extended groove', 'Let the colours ring.', 'D-DU-UDU', 'Cmaj9/4 Am9/4 Dm9/4 G13/4', 80, 4)
  ]);

  lesson(10, 'Modes: Dorian', 'Same notes, new home, new mood.', 9, [
    rd('What is a mode?', "<p>Play the C major scale, but start and end on D: D E F G A B C D. Same notes, new home, new mood. That's a <b>mode</b>: <b>D Dorian</b>.</p><p>Each of the seven notes of the major scale gives a mode: Ionian (the major scale itself), Dorian, Phrygian, Lydian, Mixolydian, Aeolian (natural minor) and Locrian.</p>"),
    rd('Dorian: minor with a bright sixth', "<p><b>Dorian</b> is a minor scale with a <b>raised 6th</b>. A Dorian: <b>A B C D E F# G</b>. Compare A natural minor, which has F.</p><p>That F# gives Dorian its hopeful, soulful colour. It loves a two-chord vamp: <b>Am7 to D</b> (i to IV).</p>"),
    sc('A Dorian', 'Frets 4 to 8. Listen for the F#.', 'A dorian', [4, 8], 'updown', 75),
    qz('Which note makes A Dorian different from A natural minor?', ['F#', 'C#', 'G#'], 0, 'Dorian raises the 6th: F becomes F#.'),
    qz('D Dorian uses the same notes as...', ['C major', 'D major', 'F major'], 0, 'D Dorian is C major starting on D.'),
    lsc('Listen: the Dorian vamp', 'Am7 to D.', 'Am7/4 D/4', 'D-xUD-xU', 90),
    pl('A Dorian phrase', 'The F# on string 2 is the Dorian sound.', '3:4/0.5 3:5/0.5 3:7/1 2:5/0.5 2:7/0.5 2:5/1 | 3:7/0.5 3:5/0.5 3:4/1 4:7/2', 75),
    im('Dorian jam', 'Lean on the F# over the D chord.', 'A dorian', ['Am7', 'D', 'Am7', 'D'], 90, 8, [4, 8])
  ]);

  lesson(10, 'Modes: Mixolydian', 'Major with a bluesy flat seven.', 8, [
    rd('Mixolydian', "<p><b>Mixolydian</b> is a major scale with a <b>flat 7th</b>. A Mixolydian: <b>A B C# D E F# G</b>. It's the sound of rock, blues-rock and folk: bright, with an earthy edge.</p><p>It fits dominant seventh chords perfectly, and progressions that use the <b>bVII</b> chord, like <b>A G D A</b>.</p>"),
    sc('A Mixolydian', 'Frets 4 to 8. Listen for the G natural.', 'A mixolydian', [4, 8], 'updown', 75),
    qz('A Mixolydian has the same notes as...', ['D major', 'A major', 'E major'], 0, 'A is the fifth note of D major, and Mixolydian is the fifth mode.'),
    lsc('Listen', 'A, G, D, A: I, bVII, IV, I.', 'A/4 G/4 D/4 A/4', 'D-DU-UDU', 90),
    pl('Mixolydian lick', 'The G on string 2, fret 8 is the flat seven.', '3:6/0.5 3:7/0.5 2:5/0.5 2:7/0.5 2:8/1 2:7/1 | 2:5/0.5 3:7/0.5 3:6/1 3:4/0.5 4:7/1.5', 75),
    st('Mixolydian rock', 'Strum the progression with chucks.', 'D-xUD-xU', 'A/4 G/4 D/4 A/4', 90, 4),
    im('Mixolydian jam', 'Make the G natural sing over the G chord.', 'A mixolydian', ['A', 'G', 'D', 'A'], 95, 8, [4, 8])
  ]);

  lesson(10, 'More Colours: Lydian, Phrygian, Harmonic Minor', 'Dreamy, dark and exotic scales.', 10, [
    rd('Lydian', "<p><b>Lydian</b> is a major scale with a <b>raised 4th</b>. F Lydian: F G A B C D E. That B gives a floating, dreamy sound, common in film music. Try it over <b>F to G</b>, with F as home.</p>"),
    rd('Phrygian', "<p><b>Phrygian</b> is a minor scale with a <b>flat 2nd</b>. E Phrygian: E F G A B C D. The half step from E up to F sounds dark and Spanish. Try it over <b>Em to F</b>.</p>"),
    qz('Which mode has a raised 4th?', ['Lydian', 'Phrygian', 'Mixolydian'], 0, 'Lydian: major with a #4.'),
    qz('Which mode has a flat 2nd?', ['Dorian', 'Phrygian', 'Ionian'], 1, 'Phrygian: minor with a b2.'),
    sc('E Phrygian', 'Open position. Lean on the F right above the E.', 'E phrygian', [0, 3], 'updown', 70),
    im('Phrygian jam', 'Em to F. Dark and dramatic.', 'E phrygian', ['Em', 'F', 'Em', 'F'], 80, 8, [0, 3]),
    im('Lydian jam', 'The same notes, but now F is home. Lean on the B over the G chord.', 'F lydian', ['F', 'G', 'F', 'G'], 80, 8, [0, 3]),
    rd('Harmonic minor', "<p>The <b>harmonic minor</b> scale raises the 7th of natural minor. A harmonic minor: <b>A B C D E F G#</b>. That G# lets the V chord be <b>E7</b>, with a strong pull back to Am. The jump from F to G# sounds exotic.</p>"),
    sc('A harmonic minor', 'One octave from A on string 6, fret 5.', 'A harmonic minor', '6:5@1/1 6:7@3/1 6:8@4/1 5:5@1/1 | 5:7@3/1 5:8@4/1 4:6@2/1 4:7@3/1', 'updown', 70)
  ]);

  lesson(10, 'Arpeggios Across the Neck', 'Chord tones: the bridge between harmony and melody.', 8, [
    rd('Know your chord tones', "<p>Arpeggios are the bridge between chords and melody. Play the notes of each chord as you solo over it, and every note sounds right. Learn the shapes for m7, 7 and maj7.</p>"),
    pl('Am7 arpeggio', 'A C E G around the fifth fret.', '6:5/0.5 6:8/0.5 5:7/0.5 4:5/0.5 4:7/0.5 3:5/0.5 2:5/0.5 2:8/0.5 | 1:5/0.5 2:8/0.5 2:5/0.5 3:5/0.5 4:7/0.5 4:5/0.5 5:7/0.5 6:5/0.5', 70),
    pl('G7 arpeggio', 'G B D F around the E-shape G at fret 3.', '6:3/0.5 5:2/0.5 5:5/0.5 4:3/0.5 4:5/0.5 3:4/0.5 2:3/0.5 2:6/0.5 | 1:3/4', 70),
    pl('Cmaj7 arpeggio', 'C E G B around the E-shape C at fret 8.', '6:8/0.5 5:7/0.5 5:10/0.5 4:9/0.5 4:10/0.5 3:9/0.5 2:8/0.5 1:7/0.5 | 1:8/4', 70),
    qz('Which notes are in a Cmaj7 arpeggio?', ['C E G B', 'C E G Bb', 'C Eb G Bb'], 0, 'Major triad plus the major seventh, B.'),
    im('Chord-tone improv', 'On beat 1 of each bar, play a note from the new chord.', 'C major', ['Am7', 'Dm7', 'G7', 'Cmaj7'], 80, 8, [7, 10])
  ]);

  lesson(10, 'Chord-Scale Improvisation', 'Follow the changes, not just the key.', 10, [
    rd('One scale, many chords', "<p>Over a ii-V-I in C (<b>Dm7 G7 Cmaj7</b>) the C major scale fits all three chords. But each chord has its own <b>chord tones</b>. Target them, and your solo follows the changes.</p><ul><li>Dm7: D F A C</li><li>G7: G B D F</li><li>Cmaj7: C E G B</li></ul><p>A beautiful detail: the <b>7th of each chord moves down a half step to the 3rd of the next</b>. C (7th of Dm7) to B (3rd of G7). F (7th of G7) to E (3rd of Cmaj7).</p>"),
    qz('Over G7, which note is the 3rd?', ['B', 'F', 'D'], 0, 'G7 is G B D F. B is the 3rd.'),
    qz('The 7th of G7 (F) moves down to which note of Cmaj7?', ['E', 'G', 'B'], 0, 'F down a half step is E, the 3rd of Cmaj7.'),
    pl('Guide tones', 'Two notes per chord. Only one note moves each time.', '3:5+2:6/4 | 3:4+2:6/4 | 3:4+2:5/4 | 3:4+2:5/4', 70),
    rd('The minor ii-V-i', "<p>In a minor key the ii-V-i is <b>Bm7b5 E7 Am</b>. Over E7, use <b>A harmonic minor</b>: its G# is the 3rd of E7.</p>"),
    im('Major ii-V-I', 'C major over all three chords. Aim for the guide tones.', 'C major', ['Dm7', 'G7', 'Cmaj7', 'Cmaj7'], 90, 8, [7, 10]),
    im('Minor ii-V-i', 'A harmonic minor. Land on G# over E7.', 'A harmonic minor', ['Bm7b5', 'E7', 'Am', 'Am'], 85, 8, [4, 8])
  ]);

  lesson(10, 'Writing Your Own Progressions', 'Tension, release, borrowed chords and secondary dominants.', 10, [
    rd('Tension and release', "<p>Chord progressions tell a story: home (I), a journey away, tension (V), and home again. Some guidelines:</p><ul><li><b>V to I</b> is the strongest pull home.</li><li><b>IV</b> feels like a gentle step away. <b>vi</b> adds sadness.</li><li>End on I to sound settled. End on V to sound unfinished.</li></ul>"),
    rd('Borrowed chords', "<p>You can <b>borrow</b> chords from the parallel minor key for instant colour. In C major try:</p><ul><li><b>Bb</b> (bVII): a rock and folk favourite.</li><li><b>Fm</b> (iv): bittersweet, pulling back to C.</li><li><b>Ab</b> (bVI): big and cinematic.</li></ul>"),
    rd('Secondary dominants', "<p>Turn any chord into a mini home by playing <b>its own</b> V7 first. E7 is the V7 of Am, so <b>C E7 Am</b> pulls strongly into Am. Likewise A7 leads to Dm, and D7 leads to G.</p>"),
    qz('In C major, which chord is the V7 of Am?', ['E7', 'G7', 'A7'], 0, 'E is the fifth note of A minor, so E7 leads to Am.'),
    qz('Which borrowed chord gives a bittersweet pull back to C?', ['Fm', 'F', 'G'], 0, 'Fm, the iv chord borrowed from C minor.'),
    st('A progression with colour', 'C, E7, Am, F, then Fm, C, G, C.', 'D-DU-UDU', 'C/4 E7/4 Am/4 F/4 | Fm/4 C/4 G/4 C/4', 80, 8),
    er('Hear the borrowed chord', 'Which progression is it?', 'progression', ['I-IV-V-I', 'I-vi-IV-V', 'I-bVII-IV-I'], 6),
    rd('Your turn', "<p>Write a four-chord loop. Start on I, use one borrowed or secondary chord, and end on V or I. Play it, then hum a melody over it. That's the start of a song!</p>"),
    st('Rock loop with bVII', 'C, Bb, F, C. Then try your own loop.', 'D-xUD-xU', 'C/4 Bb/4 F/4 C/4', 90, 4)
  ]);

  lesson(10, 'Master Checkpoint', 'Prove your skills across the whole guitar.', 12, [
    rd('Look how far you have come', "<p>From your first open string to modes and jazz voicings: you've covered the whole guitar. This checkpoint mixes skills from every level. Take your time.</p><p>Then keep growing: learn songs you love, play with other people, and record yourself.</p>"),
    chg('Barre check', 'F, Bb, C: all barre chords.', ['F', 'Bb', 'C'], 70, 4, 2, { C: 'x35553' }),
    sc('Scale check', 'G major, the whole position at frets 2 to 5.', 'G major', [2, 5], 'updown', 90),
    pl('Lead check', 'Bend, vibrato, half bend and release.', '3:7b/1 3:5/0.5 4:7/0.5 4:5/1 4:7v/1 | 1:5/0.5 1:8/0.5 1:5/0.5 2:8b1/0.5 2:8r/0.5 2:5/0.5 3:7v/1', 75),
    pl('Fingerstyle check', 'Travis picking with a pinch on C and G.', '5:3+1:0/0.5 2:1/0.5 4:2/0.5 1:0/0.5 5:3/0.5 2:1/0.5 4:2/0.5 1:0/0.5 | 6:3+1:3/0.5 2:0/0.5 4:0/0.5 1:3/0.5 6:3/0.5 2:0/0.5 4:0/0.5 1:3/0.5', 80),
    chg('Jazz check', 'ii-V-I in F with shells: Gm7, C7, Fmaj7.', ['Gm7', 'C7', 'Fmaj7'], 70, 4, 3, { Gm7: '3x33xx', C7: 'x3x35x', Fmaj7: '1x221x' }),
    er('Interval check', 'Name each interval.', 'interval', ['m3', 'M3', 'P4', 'P5', 'm7', 'P8'], 8),
    er('Chord check', 'Name each chord quality.', 'quality', ['major', 'minor', 'dim', '7', 'maj7', 'm7'], 8),
    im('Free jam', 'Dorian groove. Use everything you know.', 'A dorian', ['Am7', 'D', 'Am7', 'D'], 95, 8),
    sg('Song: Danny Boy', 'Play the Londonderry Air with all the feeling you can. Congratulations on completing Keystone Guitar!', 'danny-boy')
  ]);


  PA.curriculum = { levels: levels, lessons: lessons };
})();
