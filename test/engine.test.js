import test from 'node:test'; import assert from 'node:assert/strict';
import { BUGS, OP_KEYS, run, correct } from '../js/bugs.js';
import { rng, makeSheet, pool, verdict, predict, nextQuestion, diagnose, practice, simulate } from '../js/engine.js';

test('the correct procedure is actually correct', () => {
  for (const op of OP_KEYS) for (const p of pool(op, rng(1), 2000)) assert.equal(run(op, p).answer, correct(op, p), `${op} ${p}`);
});
test('known wrong answers', () => {
  const t = (op, p, id, want) => assert.equal(run(op, p, id).answer, want, `${id} ${p}`);
  // real student answers reported by Feldman et al., CHI 2018
  t('sub', [322, 157], 'smaller-from-larger', '235'); t('sub', [405, 127], 'smaller-from-larger', '322');
  t('sub', [635, 166], 'smaller-from-larger', '531'); t('sub', [700, 586], 'smaller-from-larger', '286');
  t('sub', [62, 38], 'borrow-no-decrement', '34'); t('sub', [305, 167], 'stops-borrow-at-zero', '148');
  t('sub', [305, 167], 'borrow-from-zero', '238'); t('sub', [305, 167], 'borrow-across-zero', '48');
  t('sub', [50, 26], 'zero-minus-n-is-n', '36'); t('sub', [50, 26], 'zero-minus-n-is-0', '30');
  t('sub', [62, 38], 'zero-instead-of-borrow', '30'); t('sub', [347, 25], 'ignores-blank-column', '22');
  t('sub', [68, 3], 'single-digit-everywhere', '35'); t('sub', [62, 38], 'adds-instead', '100');
  t('add', [47, 38], 'no-carry', '75'); t('add', [47, 38], 'writes-whole-sum', '715'); t('add', [47, 38], 'carries-wrong-digit', '121');
  t('add', [78, 64], 'drops-final-carry', '42'); t('add', [368, 275], 'left-to-right', '5314');
  t('add', [46, 3], 'sums-all-digits', '13'); t('add', [46, 3], 'adds-single-digit-everywhere', '79');
  t('mul', [24, 6], 'forgets-carry', '124'); t('mul', [24, 6], 'adds-carry-first', '244'); t('mul', [24, 6], 'writes-whole-product', '1224');
  t('mul', [24, 3], 'only-multiplies-ones', '32'); t('mul', [203, 3], 'times-zero-is-n', '639');
});
test('published real student is diagnosed from four typed answers', () => {
  const v = verdict('sub', [[[322, 157], '235'], [[405, 127], '322'], [[635, 166], '531'], [[700, 586], '286']].map(([problem, text]) => ({ problem, obs: { text } })));
  assert.equal(v.state, 'bug'); assert.equal(v.top.id, 'smaller-from-larger');
});
test('every sheet separates every pair of rules', () => {
  for (const op of OP_KEYS) for (let s = 0; s < 25; s++) {
    const sheet = makeSheet(op, s), ids = ['sound', ...BUGS[op].map(b => b.id)];
    assert.deepEqual(sheet, makeSheet(op, s));
    for (let i = 0; i < ids.length; i++) for (let j = 0; j < i; j++)
      assert.ok(sheet.some(p => predict(op, p, ids[i]) !== predict(op, p, ids[j])), `${op} ${s}: ${ids[i]} ~ ${ids[j]}`);
  }
});
test('a careful child with one slip is not given a misconception', () => {
  const sheet = makeSheet('sub', 3), a = simulate('sub', sheet, 'sound', { slip: 0 }); a[4] = String(+a[4] + 1);
  assert.equal(verdict('sub', sheet.map((problem, i) => ({ problem, obs: { text: a[i] } }))).state, 'sound');
});
test('an ambiguous digit is resolved by the rest of the page', () => {
  const sheet = makeSheet('sub', 3), id = 'smaller-from-larger';
  const items = sheet.map(problem => ({ problem, obs: { cells: [...predict('sub', problem, id)].map(d => Array.from({ length: 10 }, (_, k) => k === +d ? .99 : .01 / 9)) } }));
  const k = sheet.findIndex(p => predict('sub', p, id) !== correct('sub', p)), want = predict('sub', sheet[k], id), d = +want[0], other = d === 7 ? 1 : 7;
  items[k].obs.cells[0] = Array.from({ length: 10 }, (_, j) => j === other ? .55 : j === d ? .4 : .05 / 8);
  const r = diagnose('sub', items).reads[k]; assert.notEqual(r.raw, want); assert.equal(r.text, want);
});
test('questions and practice are useful', () => {
  const q = nextQuestion('sub', diagnose('sub', []).ranked, [], rng(2)); assert.ok(q.gain > .8, String(q.gain));
  for (const op of OP_KEYS) for (const b of BUGS[op]) assert.equal(practice(op, b.id, 5).length, 6, b.id);
});
