// Runs the real browser scanner on the photos and scores digits, answers and diagnoses.
import fs from 'node:fs'; import { loadNet, scan } from '../../js/vision.js'; import { makeSheet, verdict, bestRead } from '../../js/engine.js';
const dir = process.argv[2], root = new URL('../../', import.meta.url), net = loadNet(JSON.parse(fs.readFileSync(new URL('model/digits.json', root))), new Uint8Array(fs.readFileSync(new URL('model/digits.bin', root))).buffer);
const kids = JSON.parse(fs.readFileSync(dir + '/kids.json')), r = { photos: kids.length, pageFound: 0, answers: 0, rawRight: 0, jointRight: 0, diagnosed: 0, twoStage: 0, soundKids: 0, soundFlagged: 0, bugKids: 0, wrongRule: 0 }, bad = []; let ms = 0;
for (const k of kids) {
  const data = new Uint8Array(fs.readFileSync(`${dir}/${k.n}.rgba`)), t = performance.now(), s = scan({ data, width: 1500, height: 2000 }, net); ms += performance.now() - t;
  if (!s || s.op !== k.op || s.seed !== k.seed) { bad.push([k.n, 'page']); continue; } r.pageFound++;
  const ps = makeSheet(k.op, k.seed), items = ps.map((problem, i) => ({ problem, obs: s.items[i].obs })), v = verdict(k.op, items);
  const hard = verdict(k.op, items.map(({ problem, obs }) => ({ problem, obs: obs && { text: bestRead(obs) } })));
  k.answers.forEach((a, i) => { r.answers++; if (v.reads[i]?.raw === a) r.rawRight++; if (v.reads[i]?.text === a) r.jointRight++; });
  if (k.id === 'sound') { r.soundKids++; if (v.state === 'bug') r.soundFlagged++; } else { r.bugKids++; if (v.state === 'bug') v.top.id === k.id ? r.diagnosed++ : r.wrongRule++; if (hard.state === 'bug' && hard.top.id === k.id) r.twoStage++; if (v.top.id !== k.id || v.state !== 'bug') bad.push([k.n, k.id, v.state, v.top.id]); }
}
r.msPerPhoto = Math.round(ms / kids.length); console.log(JSON.stringify(r), JSON.stringify(bad.slice(0, 12)));
fs.writeFileSync(new URL('eval/photo-results.json', root), JSON.stringify(r, null, 1));
