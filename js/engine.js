// Bayesian diagnosis over executable misconceptions, plus active question selection.
import { BUGS, run, correct } from './bugs.js';

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SLIPS = [.02, .08, .2];           // how careless the child is, marginalised out
const STEADY = [1, .7];                 // how consistently the rule is applied
const PRIOR = { sound: .35, mixed: .15, bugs: .5 };

/** Probability of writing `s` by accident when aiming for `target`. */
function slip(s, target) {
  const near = s.length === target.length && [...s].filter((c, i) => c !== target[i]).length === 1;
  return .7 * (near ? 1 / (9 * target.length) : 0) + .3 * Math.pow(10, -s.length) / 3;
}

/**
 * An observation is what we know about one written answer:
 *   { text: '235' }                       typed, taken as certain
 *   { cells: [[p0..p9], ...] }            one probability row per inked box, from the digit reader
 *   null                                  left blank
 * Returns P(observation | the child meant to write `s`), up to a constant.
 */
export function readProb(obs, s) {
  if (obs.text !== undefined) return obs.text === s ? 1 : 0;
  const n = obs.cells.length;
  if (s.length > n) return 0;
  const t = s.padStart(n, '0'); let p = 1;
  for (let i = 0; i < n; i++) p *= obs.cells[i][+t[i]];
  return p;
}
export function bestRead(obs) {
  if (obs.text !== undefined) return obs.text;
  return obs.cells.map(c => c.indexOf(Math.max(...c))).join('').replace(/^0+(?=\d)/, '') || '0';
}

/** P(observation | aiming for s, with slips), summing over what might have been written. */
function slipRead(obs, target) {
  if (obs.text !== undefined) return slip(obs.text, target);
  const n = obs.cells.length; let near = 0;
  if (target.length <= n) {
    const t = target.padStart(n, '0'), off = n - target.length, ps = obs.cells.map((c, i) => c[+t[i]]);
    for (let i = off; i < n; i++) { let q = 1; for (let k = 0; k < n; k++) if (k !== i) q *= ps[k]; near += q * (1 - ps[i]); }
    near /= 9 * target.length;
  }
  return .7 * near + .3 * Math.pow(10, -n) / 3;
}

export function hypotheses(op, exclude) {
  const bugs = BUGS[op].filter(b => b.id !== exclude), tot = bugs.reduce((s, b) => s + b.weight, 0);
  return [
    { id: 'sound', kind: 'sound', prior: PRIOR.sound },
    { id: 'mixed', kind: 'mixed', prior: PRIOR.mixed },
    ...bugs.map(b => ({ id: b.id, kind: 'bug', prior: PRIOR.bugs * b.weight / tot })),
  ];
}

const cache = new Map();
export function predict(op, p, id) {
  const k = `${op}${p[0]},${p[1]},${id}`;
  if (!cache.has(k)) cache.set(k, id === 'sound' || id === 'mixed' ? correct(op, p) : run(op, p, id).answer);
  return cache.get(k);
}

/** Posterior over hypotheses given [{problem, obs}]. */
export function diagnose(op, items, { exclude } = {}) {
  const H = hypotheses(op, exclude), seen = items.filter(it => it.obs && (it.obs.text || it.obs.cells?.length));
  const logs = H.map(h => {
    let total = 0;
    const steady = h.kind === 'bug' ? STEADY : [1];
    for (const e of SLIPS) for (const k of steady) {
      let l = 0;
      for (const { problem, obs } of seen) {
        const right = correct(op, problem), aim = predict(op, problem, h.id); let p;
        if (h.kind === 'mixed') p = .4 * readProb(obs, right) + .25 * slipRead(obs, right) + .35 * Math.pow(10, -(obs.cells?.length ?? obs.text.length)) / 2;
        else {
          p = (1 - e) * (k * readProb(obs, aim) + (1 - k) * readProb(obs, right)) + e * slipRead(obs, aim);
        }
        l += Math.log(p + 1e-12);
      }
      total += Math.exp(l) / (SLIPS.length * steady.length);
    }
    return Math.log(h.prior) + Math.log(total + 1e-300);
  });
  const m = Math.max(...logs), w = logs.map(l => Math.exp(l - m)), z = w.reduce((a, b) => a + b, 0);
  const ranked = H.map((h, i) => ({ ...h, p: w[i] / z })).sort((a, b) => b.p - a.p);
  // What did the child write? The diagnosis helps read messy digits.
  const reads = items.map(({ problem, obs }) => {
    if (!obs || !(obs.text || obs.cells?.length)) return null;
    const raw = bestRead(obs); if (obs.text !== undefined) return { raw, text: raw };
    const cand = new Map([[raw, .02 * readProb(obs, raw)]]);
    for (const h of ranked.slice(0, 6)) for (const s of [predict(op, problem, h.id), correct(op, problem)])
      cand.set(s, (cand.get(s) || 0) + h.p * readProb(obs, s) * (s === predict(op, problem, h.id) ? .9 : .1));
    const best = [...cand].sort((a, b) => b[1] - a[1])[0];
    const conf = readProb(obs, best[0]);
    return { raw, text: conf > .005 ? best[0] : raw };
  });
  return { ranked, reads, seen: seen.length };
}

/** Plain verdict for the interface. */
export function verdict(op, items, opts) {
  const d = diagnose(op, items, opts), [a, b] = d.ranked;
  const wrong = items.filter((it, i) => d.reads[i] && d.reads[i].text !== correct(op, it.problem)).length;
  const explained = a.kind === 'bug' ? items.filter((it, i) => d.reads[i] && d.reads[i].text === predict(op, it.problem, a.id) && d.reads[i].text !== correct(op, it.problem)).length : 0;
  let state = 'unsure';
  if (d.seen >= 3 && a.p >= .8) state = a.kind;
  // Only name a rule that accounts for most of the mistakes. Otherwise say so.
  if (state === 'bug' && (explained < 2 || explained < .6 * wrong)) state = 'mixed';
  return { ...d, top: a, second: b, state, wrong, explained };
}

const entropy = ps => ps.reduce((s, p) => p > 0 ? s - p * Math.log2(p) : s, 0);

/** Expected information (bits) about the misconception from asking `problem`. */
export function infoGain(op, ranked, problem) {
  const e = .08, groups = new Map(); let mixed = 0;
  for (const h of ranked) { if (h.kind === 'mixed') { mixed += h.p; continue; } const s = predict(op, problem, h.id); groups.set(s, (groups.get(s) || 0) + h.p); }
  const right = correct(op, problem); groups.set(right, (groups.get(right) || 0) + mixed * .4);
  const out = [...groups.values()].map(p => p * (1 - e)), rest = 1 - out.reduce((a, b) => a + b, 0);
  return Math.max(0, entropy([...out, rest]) - (entropy([e, 1 - e]) * (1 - mixed) + mixed * entropy([.4, .6])));
}

/** Candidate problems. `level` 2 or 3 digits. */
export function pool(op, rand, n = 240, level = 3) {
  const R = (a, b) => a + Math.floor(rand() * (b - a + 1)), out = [], seen = new Set();
  while (out.length < n) {
    let a, b; const big = level === 3 && rand() < .6;
    if (op === 'sub') {
      if (big) { a = R(201, 999); if (rand() < .5) a = Math.floor(a / 100) * 100 + R(1, 9); b = rand() < .2 ? R(11, 99) : R(101, a - 1); }
      else { a = R(21, 99); if (rand() < .2) a = R(2, 9) * 10; b = rand() < .3 ? R(2, 9) : R(11, a - 1); }
      if (b >= a || a - b < 3) continue;
    } else if (op === 'add') {
      if (big) { a = R(101, 899); b = R(101, 899); if (rand() < .3) a = Math.floor(a / 100) * 100 + R(1, 9); }
      else { a = R(12, 99); b = rand() < .35 ? R(2, 9) : R(11, 99); if (rand() < .2) a = R(1, 9) * 10; }
    } else {
      a = big ? R(101, 499) : R(12, 99); if (big && rand() < .5) a = Math.floor(a / 100) * 100 + R(1, 9); b = R(2, 9);
    }
    const k = a + ',' + b; if (seen.has(k)) continue; seen.add(k); out.push([a, b]);
  }
  return out;
}

/** The single most useful next question. */
export function nextQuestion(op, ranked, asked, rand, level = 3) {
  const used = new Set(asked.map(String));
  let best = null, g = -1;
  for (const p of pool(op, rand, 160, level)) { if (used.has(String(p))) continue; const v = infoGain(op, ranked, p); if (v > g) { g = v; best = p; } }
  return { problem: best, gain: g };
}

/**
 * A printed sheet of n problems on which every pair of rules disagrees as often as possible.
 * Deterministic in (op, seed), so a photo only needs to carry the seed.
 */
export function makeSheet(op, seed, n = 12) {
  const rand = rng(seed * 7919 + { sub: 1, add: 2, mul: 3 }[op]);
  const ids = ['sound', ...BUGS[op].map(b => b.id)], cands = pool(op, rand, 200);
  const preds = cands.map(p => ids.map(id => predict(op, p, id)));
  const pairs = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push([i, j, 0]);
  const chosen = [], left = new Set(cands.keys());
  while (chosen.length < n) {
    let best = -1, g = -1;
    for (const c of left) { let s = 0; for (const q of pairs) if (preds[c][q[0]] !== preds[c][q[1]]) s += Math.pow(.25, q[2]); if (s > g) { g = s; best = c; } }
    left.delete(best); chosen.push(cands[best]);
    for (const q of pairs) if (preds[best][q[0]] !== preds[best][q[1]]) q[2]++;
  }
  return chosen.sort((p, q) => p[0] - q[0]); // gentle start
}

/** Practice where the misconception always gives a wrong answer, so it can't hide. */
export function practice(op, bugId, seed, n = 6) {
  const rand = rng(seed), out = pool(op, rand, 300).filter(p => predict(op, p, bugId) !== correct(op, p));
  return out.slice(0, n).sort((a, b) => a[0] - b[0]);
}

/** A pretend child, used by the demo class and the evaluation. */
export function simulate(op, problems, id, { slip: e = .05, steady = 1, rand = Math.random } = {}) {
  return problems.map(p => {
    let s = id === 'sound' || rand() > steady ? correct(op, p) : predict(op, p, id);
    if (id === 'mixed' && rand() < .55) s = String(Math.floor(rand() * Math.pow(10, s.length)));
    if (rand() < e) { const i = Math.floor(rand() * s.length), d = (+s[i] + 1 + Math.floor(rand() * 9)) % 10; s = s.slice(0, i) + d + s.slice(i + 1); }
    return s.replace(/^0+(?=\d)/, '');
  });
}
