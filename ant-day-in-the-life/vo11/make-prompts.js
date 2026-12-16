// builds one ElevenLabs prompt per chapter: mood tags + a [long pause] between shots so they can be split apart
const fs = require('fs'); const s = require('../script.json');
const MOOD = ['[warmly] [playfully]','[warmly] [curious]','[curious]','[excited]','[curious]','[excited]','[nervous]','[dramatically]','[determined]','[tired] [warmly]','[warmly]','[softly]'];
const out = s.chapters.map((c, ci) => '[slowly] ' + c.shots.map((sh) => `${MOOD[ci]} ${sh.narration}`).join(' [long pause] '));
fs.writeFileSync(__dirname + '/prompts.json', JSON.stringify(out, null, 1));
out.forEach((p, i) => console.log(`--- ${i + 1} (${p.length} chars)\n${p}`));
