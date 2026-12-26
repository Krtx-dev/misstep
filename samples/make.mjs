// Regenerates the sample photos: node samples/make.mjs DIR, render the HTML, then eval/photos/make.py.
import fs from 'node:fs'; import { sheetSVG, boxes } from '../js/sheet.js'; import { rng, makeSheet, simulate } from '../js/engine.js';
const dir = process.argv[2], rand = rng(4); fs.mkdirSync(dir, { recursive: true });
const S = [['asha', 'Asha', 'sub', 0, 'smaller-from-larger', 0], ['ravi', 'Ravi', 'add', 1, 'writes-whole-sum', .04], ['meera', 'Meera', 'sub', 2, 'sound', .12], ['dev', 'Dev', 'mul', 3, 'adds-carry-first', .04]];
const kids = S.map(([file, name, op, seed, id, slip], n) => { const ps = makeSheet(op, seed), key = file; fs.writeFileSync(`${dir}/${key}${seed}.html`, `<body style="margin:0"><style>svg{width:1680px;display:block}</style>${sheetSVG({ op, seed, student: n + 1, name })}`); return { n, file, name, op: key, seed, id, answers: simulate(op, ps, id, { slip, rand }), boxes: ps.map((_, i) => boxes(op, i)) }; });
fs.writeFileSync(dir + '/kids.json', JSON.stringify(kids)); fs.writeFileSync(new URL('samples.json', import.meta.url), JSON.stringify(kids.map(({ file, name }) => ({ file, name }))));
