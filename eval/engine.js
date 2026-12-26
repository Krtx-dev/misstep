// Simulated-child evaluation. Every number quoted in the README comes from here or eval/photos.
// Children are simulated, so this measures the inference, not classroom validity.
import { writeFileSync } from 'node:fs';
import { BUGS, OP_KEYS, correct } from '../js/bugs.js';
import { rng, makeSheet, pool, verdict, diagnose, nextQuestion, predict, simulate } from '../js/engine.js';
const out = {}, pct = x => +(100 * x).toFixed(1);
const obs = (ps, as) => ps.map((problem, i) => ({ problem, obs: { text: as[i] } }));

// 1. Sheet diagnosis by slip rate
out.sheet = [0, .05, .1, .2].map(slip => {
  let n = 0, ok = 0, wrongName = 0, base = 0; const rand = rng(11);
  for (const op of OP_KEYS) for (const b of BUGS[op]) for (let k = 0; k < 20; k++) {
    const ps = makeSheet(op, k % 10), as = simulate(op, ps, b.id, { slip, rand }), v = verdict(op, obs(ps, as));
    n++; if (v.state === 'bug' && v.top.id === b.id) ok++; else if (v.state === 'bug') wrongName++;
    // baseline: pick the rule matching most answers exactly on random problems instead of designed ones
    const rp = pool(op, rand, 12), ra = simulate(op, rp, b.id, { slip, rand }), rv = verdict(op, obs(rp, ra)); if (rv.state === 'bug' && rv.top.id === b.id) base++;
  }
  return { slip, children: n, correct: pct(ok / n), wrongRule: pct(wrongName / n), unsure: pct((n - ok - wrongName) / n), randomSheet: pct(base / n) };
});
// 2. False alarms: children with no misconception
out.falseAlarms = ['sound', 'mixed'].map(kind => {
  let n = 0, bad = 0; const rand = rng(5);
  for (const op of OP_KEYS) for (let k = 0; k < 200; k++) { const ps = makeSheet(op, k % 10), v = verdict(op, obs(ps, simulate(op, ps, kind, { slip: .1, rand }))); n++; if (v.state === 'bug') bad++; }
  return { kind, children: n, flagged: pct(bad / n) };
});
// 2b. Harder: a rule the library does not contain, and children who apply their rule only some of the time
{ let n = 0, named = 0; const rand = rng(21), by = {};
  for (const op of OP_KEYS) for (const b of BUGS[op]) for (let k = 0; k < 20; k++) { const ps = makeSheet(op, k % 10), v = verdict(op, obs(ps, simulate(op, ps, b.id, { slip: .05, rand })), { exclude: b.id }); n++; if (v.state === 'bug') { named++; by[b.id + ' -> ' + v.top.id] = (by[b.id + ' -> ' + v.top.id] || 0) + 1; } }
  out.unknownRule = { children: n, givenAnotherRule: pct(named / n), confusions: by }; }
out.inconsistent = [.8, .6, .4].map(steady => { let n = 0, ok = 0, bad = 0; const rand = rng(31);
  for (const op of OP_KEYS) for (const b of BUGS[op]) for (let k = 0; k < 20; k++) { const ps = makeSheet(op, k % 10), v = verdict(op, obs(ps, simulate(op, ps, b.id, { slip: .05, steady, rand }))); n++; if (v.state === 'bug') v.top.id === b.id ? ok++ : bad++; }
  return { appliesRule: steady, children: n, correct: pct(ok / n), wrongRule: pct(bad / n), noRuleNamed: pct((n - ok - bad) / n) }; });
// 3. Interview: questions needed, chosen versus random
out.interview = ['chosen', 'random'].map(mode => {
  const by = Array(9).fill(0); let n = 0; const rand = rng(9);
  for (const op of OP_KEYS) for (const b of BUGS[op]) for (let k = 0; k < 8; k++) {
    const items = []; n++;
    for (let q = 1; q <= 8; q++) {
      const problem = mode === 'chosen' ? nextQuestion(op, diagnose(op, items).ranked, items.map(i => i.problem), rand).problem : pool(op, rand, 1)[0];
      items.push({ problem, obs: { text: simulate(op, [problem], b.id, { slip: .05, rand })[0] } });
      const v = diagnose(op, items).ranked[0]; if (v.id === b.id) by[q]++;
    }
  }
  return { mode, children: n, topRuleCorrectAfter: Object.fromEntries(by.slice(1).map((x, i) => [i + 1, pct(x / n)])) };
});
writeFileSync(new URL('./engine-results.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
