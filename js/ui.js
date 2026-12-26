// Reusable pieces: the thinking replay, the probability bars and the handwriting boxes.
import { OPS, BUGS, findBug, run, correct, digitsOf } from './bugs.js';
import { normalise } from './vision.js';

export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const pct = p => p > .995 ? '99%+' : p < .005 ? '<1%' : Math.round(p * 100) + '%';
export function label(op, id) { return id === 'sound' ? 'Method is sound' : id === 'mixed' ? 'No single rule fits' : findBug(op, id).title; }
export function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3200); }

/** Steps through a calculation the way the child did it, or the standard way. */
export function replay(el, { op, problem, bugId, auto = true, loop = false }) {
  let way = bugId ? 'child' : 'right', i = -1, timer; const [a, b] = problem, A = digitsOf(a), B = digitsOf(b);
  const draw = () => {
    const t = run(op, problem, way === 'child' ? bugId : null), n = Math.max(A.length, B.length), cur = t.steps[i], done = t.steps.slice(0, i + 1);
    const marks = {}, carries = {}; done.forEach(s => { Object.assign(marks, s.borrowed); if (s.carry) carries[s.col + (bugId === 'left-to-right' && way === 'child' ? -1 : 1)] = s.carry; });
    const cols = [...Array(n).keys()].reverse(), cls = c => cur?.col === c ? ` class="on${cur.rule ? ' bad' : ''}"` : '';
    const final = i >= t.steps.length - 1, ok = t.answer === correct(op, problem);
    el.innerHTML = `<div class="sum" style="--n:${n}" role="img" aria-label="${a} ${OPS[op].sign} ${b}">
      <div class="r marks"><span></span>${cols.map(c => `<span>${marks[c] ?? carries[c] ?? ''}</span>`).join('')}</div>
      <div class="r"><span></span>${cols.map(c => `<span${cls(c)}>${A[c] === undefined ? '' : marks[c] !== undefined ? `<span class="struck" style="position:relative">${A[c]}</span>` : A[c]}</span>`).join('')}</div>
      <div class="r"><span>${OPS[op].sign}</span>${cols.map(c => `<span${cls(c)}>${B[c] ?? ''}</span>`).join('')}</div>
      <div class="r ans"><span></span>${cols.map(c => { const s = done.find(s => s.col === c); return `<span class="${s === cur ? 'new' : ''}${s && s.wrote.length > 1 ? ' wide' : ''}">${s ? s.wrote : ''}</span>`; }).join('')}</div></div>
      <div class="think${cur?.rule ? ' bad' : ''}" aria-live="polite">${cur ? `<b>${way === 'child' ? 'What the child is thinking' : 'Standard method'}, step ${i + 1} of ${t.steps.length}</b>${esc(cur.say[0].toUpperCase() + cur.say.slice(1))}.${final ? ` The answer comes out as <strong>${t.answer}</strong>${ok ? '.' : `. It should be ${correct(op, problem)}.`}` : ''}` : '<b>Ready</b>Press play to step through this answer.'}</div>
      <div class="ctl">${bugId ? `<div class="seg" role="group" aria-label="Method"><button data-w="child" aria-pressed="${way === 'child'}">Child's way</button><button data-w="right" aria-pressed="${way === 'right'}">Standard way</button></div>` : '<span></span>'}
      <div class="row"><button class="btn alt sm" data-s="step"${final ? ' disabled' : ''}>Next step</button><button class="btn sm" data-s="play">${final ? 'Replay' : timer ? 'Pause' : 'Play'}</button></div></div>`;
    return t.steps.length;
  };
  const stop = () => { clearTimeout(timer); timer = null; };
  const tick = () => { if (!el.isConnected) return stop(); timer = 1; i++; const n = draw(); if (i < n - 1) timer = setTimeout(tick, 2100); else { timer = null; draw(); if (loop) timer = setTimeout(() => { if (!el.isConnected) return; i = -1; tick(); }, 5200); } };
  el.onclick = e => {
    const w = e.target.closest('[data-w]'), s = e.target.closest('[data-s]'); if (!w && !s) return; loop = false; const was = timer; stop();
    if (w) { way = w.dataset.w; i = -1; tick(); $(`[data-w=${way}]`, el)?.focus(); }
    else if (s.dataset.s === 'step') { i++; draw(); $('[data-s=step]', el)?.focus(); }
    else { if (was && $('[data-s=play]', el).textContent === 'Pause') draw(); else { const n = run(op, problem, way === 'child' ? bugId : null).steps.length; if (i >= n - 1) i = -1; tick(); } $('[data-s=play]', el)?.focus(); }
  };
  draw(); if (auto) timer = setTimeout(tick, 500);
  return stop;
}

/** Top hypotheses as bars. Keeps elements between updates so they animate. */
export function bars(el, op, ranked, n = 5) {
  const top = ranked.slice(0, n), had = Object.fromEntries($$('.bar', el).map(b => [b.dataset.id, $('i', b).style.getPropertyValue('--p')]));
  el.className = 'bars';
  el.innerHTML = top.map((h, i) => `<div class="bar${i === 0 && h.p > .5 ? ' lead' : ''}${h.kind === 'sound' ? ' sound' : ''}" data-id="${h.id}"><span>${esc(label(op, h.id))}</span><b>${pct(h.p)}</b><i style="--p:${had[h.id] ?? 0}"></i></div>`).join('');
  requestAnimationFrame(() => requestAnimationFrame(() => $$('.bar i', el).forEach((b, i) => b.style.setProperty('--p', top[i].p.toFixed(3)))));
}

/** One box to write a digit in, with pen, finger or mouse. */
export function pad(cv, onChange) {
  const W = 76, H = 104, k = 2; cv.width = W * k; cv.height = H * k; const g = cv.getContext('2d', { willReadFrequently: true }); let on = false, last, inked = false;
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = 7.5 * k; g.strokeStyle = '#1c2541';
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height]; };
  cv.onpointerdown = e => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} on = true; last = at(e); g.beginPath(); g.moveTo(...last); g.lineTo(last[0] + .1, last[1]); g.stroke(); inked = true; };
  cv.onpointermove = e => { if (!on) return; for (const v of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(v); g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; } };
  cv.onpointerup = cv.onpointercancel = () => { if (on) { on = false; onChange?.(); } };
  return {
    clear() { g.clearRect(0, 0, cv.width, cv.height); inked = false; },
    image() { if (!inked) return null; const d = g.getImageData(0, 0, cv.width, cv.height).data, ink = new Float32Array(cv.width * cv.height); for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4 + 3] / 255; return normalise(ink, cv.width, cv.height, .002); },
  };
}
export const bugCount = Object.values(BUGS).reduce((s, b) => s + b.length, 0);
