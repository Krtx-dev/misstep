// Writes the blank sheets and each simulated child's answers for make.py to photograph.
import fs from 'node:fs'; import { sheetSVG, boxes } from '../../js/sheet.js'; import { BUGS, OP_KEYS } from '../../js/bugs.js'; import { rng, makeSheet, simulate } from '../../js/engine.js';
const dir = process.argv[2], per = +process.argv[3] || 5, rand = rng(77), kids = []; fs.mkdirSync(dir, { recursive: true });
let n = 0; for (const op of OP_KEYS) for (const id of ['sound', ...BUGS[op].map(b => b.id)]) for (let k = 0; k < per; k++) {
  const seed = k % 5, ps = makeSheet(op, seed), answers = simulate(op, ps, id, { slip: .05, rand });
  kids.push({ n: n++, op, seed, id, student: 1 + (n % 60), answers, boxes: ps.map((_, i) => boxes(op, i)) });
}
for (const op of OP_KEYS) for (let s = 0; s < 5; s++) fs.writeFileSync(`${dir}/${op}${s}.html`, `<body style="margin:0"><style>svg{width:1680px;display:block}</style>${sheetSVG({ op, seed: s, student: 1 })}`);
fs.writeFileSync(`${dir}/kids.json`, JSON.stringify(kids));
