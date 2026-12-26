import { OPS, OP_KEYS, BUGS, findBug, correct, digitsOf } from './bugs.js';
import { rng, makeSheet, verdict, diagnose, nextQuestion, practice, predict, simulate } from './engine.js';
import { sheetSVG, boxes, CELLS, CELL } from './sheet.js';
import { loadNet, scan } from './vision.js';
import { $, $$, esc, pct, label, toast, replay, bars, pad, bugCount } from './ui.js';

const main = $('#main'), store = { get: k => { try { return JSON.parse(localStorage['misstep.' + k]); } catch { return null; } }, set: (k, v) => { try { localStorage['misstep.' + k] = JSON.stringify(v); } catch { toast('This browser is not letting Misstep save.'); } } };
let netP; const net = () => netP ??= Promise.all([fetch('model/digits.json').then(r => r.json()), fetch('model/digits.bin').then(r => r.arrayBuffer())]).then(([m, b]) => loadNet(m, b)).catch(e => { netP = null; throw e; });
let samplesP; const samples = () => samplesP ??= fetch('samples/samples.json').then(r => r.json());
const opOptions = sel => OP_KEYS.map(o => `<option value="${o}"${o === sel ? ' selected' : ''}>${OPS[o].name}</option>`).join('');
const fmt = (op, [a, b]) => `${a} ${OPS[op].sign} ${b}`;
let stopReplay = () => {};

// ---------- Home ----------
function home() {
  main.innerHTML = `<div class="hero"><div><h1>Find the rule behind the wrong answer</h1>
    <p>Some wrong answers are slips. Others come from a rule that almost works, used again and again. Photograph a worksheet and Misstep tells you which rule, replays the child's thinking, and gives you a way to fix it.</p>
    <div class="row"><a class="btn" href="#scan/asha">Scan a sample worksheet</a><a class="btn alt" href="#interview">Try to fool it yourself</a></div></div>
    <div class="paper replay" id="demo"></div></div>
  <section class="block"><h2>Marking tells you who got it wrong. This tells you why.</h2>
    <div class="ways"><div><h3>Scan a worksheet</h3><p>Print a sheet, let the class fill it in by hand, and take a photo. The handwriting is read on your phone.</p><a href="#scan">Scan or print sheets</a></div>
    <div><h3>Interview one child</h3><p>Each answer decides the next question. Two to five questions are usually enough to pin down a rule.</p><a href="#interview">Start an interview</a></div>
    <div><h3>Group the class</h3><p>See which children share a misconception, so you can teach one ten-minute group instead of marking thirty books.</p><a href="#class">See a sample class</a></div></div></section>
  <section class="block stack"><h2>Nothing leaves the device</h2><p>The handwriting model and the reasoning both run in this browser tab. There is no account, no server and no upload, and it keeps working without a connection after the first visit.</p></section>`;
  stopReplay = replay($('#demo'), { op: 'sub', problem: [322, 157], bugId: 'smaller-from-larger', loop: true });
}

// ---------- Scan ----------
async function scanView(sample) {
  main.innerHTML = `<div class="head"><div><h1 style="font-size:clamp(2rem,4vw,2.9rem)">Scan a worksheet</h1><p class="muted">Take a photo of a completed Misstep sheet, or try one of the samples.</p></div></div>
  <div class="start"><div><label class="drop" id="drop"><strong style="font-size:1.25rem">Take or choose a photo</strong><span class="muted">Keep the four black squares in view. Any angle is fine.</span><span class="btn" aria-hidden="true">Choose photo</span><input type="file" accept="image/*" id="file" style="position:absolute;opacity:0;width:1px;height:1px"></label>
    <h3 style="margin-top:28px">Sample sheets</h3><p class="muted small">Simulated photos using real handwritten digits the model never saw in training.</p><div class="samples" id="samples"></div></div>
  <form class="panel stack" id="printer"><h2 style="font-size:1.5rem">Print sheets</h2><p class="muted small">Twelve problems, chosen so that every pair of rules gives a different answer somewhere on the page.</p>
    <label>Operation<select name="op">${opOptions('sub')}</select></label><label>Names, one per line (optional)<textarea name="names" rows="4" style="width:100%;font:inherit;border:1.5px solid #a9b4ca;border-radius:8px;padding:8px 10px" placeholder="Asha&#10;Ravi"></textarea></label>
    <label>Or number of blank sheets<input type="number" name="n" min="1" max="60" value="1"></label><button class="btn">Print</button></form></div>`;
  const file = $('#file'), drop = $('#drop');
  file.onchange = () => file.files[0] && read(file.files[0]);
  for (const t of ['dragover', 'dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.toggle('over', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0]) read(e.dataTransfer.files[0]); });
  $('#printer').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), op = f.get('op'), names = f.get('names').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 60), n = names.length || Math.min(60, Math.max(1, +f.get('n') || 1)), seed = Math.floor(Math.random() * 1024);
    if (names.length) store.set('names', { ...store.get('names'), ...Object.fromEntries(names.map((x, i) => [`${op}${seed}.${i + 1}`, x])) });
    $('#print').innerHTML = [...Array(n).keys()].map(i => sheetSVG({ op, seed, student: i + 1, name: names[i] || '' })).join(''); print(); };
  const list = await samples(); if (!$('#samples')) return;
  $('#samples').innerHTML = list.map(s => `<button data-s="${s.file}"><img src="samples/${s.file}.jpg" alt="Sample sheet completed by ${s.name}" loading="lazy"><span>${s.name}</span></button>`).join('');
  $('#samples').onclick = e => { const b = e.target.closest('[data-s]'); if (b) location.hash = 'scan/' + b.dataset.s; };
  const s = list.find(x => x.file === sample); if (s) { const r = await fetch(`samples/${s.file}.jpg`); read(await r.blob(), s.name); }
}
async function read(blob, name) {
  main.classList.add('busy');
  try {
    const n = await net(), bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }), k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = bmp.width * k; c.height = bmp.height * k;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height); await new Promise(r => setTimeout(r, 30));
    const t = performance.now(), s = scan(g.getImageData(0, 0, c.width, c.height), n), ms = Math.round(performance.now() - t);
    if (!s) return toast('No Misstep sheet found. Check that all four black squares are in the photo.');
    if (s.items.every(i => !i.obs)) return toast('The sheet was found, but the answer boxes look empty.');
    const problems = makeSheet(s.op, s.seed); name ||= store.get('names')?.[`${s.op}${s.seed}.${s.student}`] || (s.student ? `Student ${s.student}` : 'This child');
    result({ op: s.op, name, ms, photo: c, map: s.map, items: problems.map((problem, i) => ({ problem, obs: s.items[i].obs })), key: `${s.op}${s.seed}.${s.student}` });
  } catch (e) { console.error(e); toast('That photo could not be opened. Try a JPEG or PNG.'); } finally { main.classList.remove('busy'); }
}
function sayVerdict(op, name, v) {
  const N = esc(name);
  if (v.state === 'bug') return { c: '', h: `${N} ${esc(third(findBug(op, v.top.id).title))}`, p: findBug(op, v.top.id).why };
  if (v.state === 'sound') return { c: 'ok', h: v.wrong ? `${N}'s method is sound. ${v.wrong === 1 ? 'The mistake looks like a slip' : `The ${v.wrong} mistakes look like slips`}` : `${N} got everything right`, p: v.wrong ? 'The wrong answers do not follow any rule we know, and the harder columns are done correctly. Ask for a second look at those answers. Reteaching the method would not help.' : 'No misconception shows up on this sheet.' };
  if (v.state === 'mixed') return { c: 'un', h: `No single rule explains ${N}'s answers`, p: 'There may be several difficulties at once, a rule that is not in the library, or guessing. Sit with the child and ask them to talk through one problem aloud.' };
  return { c: 'un', h: `Not enough to be sure about ${N} yet`, p: `The closest match is "${label(op, v.top.id)}", but the evidence is thin. A short interview would settle it.` };
}
const third = t => t[0].toLowerCase() + t.slice(1);

function result(s) {
  const { op } = s; let v = verdict(op, s.items), pick = 0, most = -1;
  // open on the clearest example: a wrong answer that fits the rule, with the most digits
  s.items.forEach((it, i) => { const t = v.reads[i]?.text; if (!t || t === correct(op, it.problem) || (v.state === 'bug' && t !== predict(op, it.problem, v.top.id))) return; const n = String(it.problem).length; if (n > most) { most = n; pick = i; } });
  main.innerHTML = `<div class="result"><div class="photo">${s.photo ? '<canvas id="photo" aria-label="Your photo with each answer marked"></canvas>' : ''}<div class="row" style="margin-top:14px"><a class="btn alt sm" href="#scan" id="again">Scan another</a><button class="btn sm" id="save">Add to class</button></div><p class="muted small" style="margin-top:10px" id="ms"></p></div><div class="stack" id="out"></div></div>`;
  $('#again').onclick = e => { e.preventDefault(); if (location.hash === '#scan') route(); else location.hash = 'scan'; };
  $('#save').onclick = () => { const all = (store.get('class') || []).filter(x => x.key !== s.key || x.name !== s.name); all.push({ key: s.key, name: s.name, op, state: v.state, id: v.top.id, p: v.top.p }); store.set('class', all); toast(`${s.name} added to your class`); };
  const draw = () => {
    v = verdict(op, s.items); const m = sayVerdict(op, s.name, v), bug = v.state === 'bug' && findBug(op, v.top.id), fixed = v.reads.filter(r => r && r.raw !== r.text).length;
    $('#ms').textContent = s.ms ? `Read on this device in ${(s.ms / 1000).toFixed(1)} s.` : '';
    $('#out').innerHTML = `<div class="verdict ${m.c}"><h2>${m.h}</h2><p>${m.p}</p>
      <div class="facts"><div><b>${v.seen - v.wrong}/${v.seen}</b>answers right</div>${bug ? `<div><b>${v.explained}/${v.wrong}</b>wrong answers fit the rule</div><div><b>${pct(v.top.p)}</b>confidence</div>` : ''}</div></div>
      <div style="margin-top:28px"><h3>Every answer</h3><p class="muted small" style="margin:4px 0 10px">Choose one to replay it.${fixed ? ` ${fixed === 1 ? 'One unclear digit was' : `${fixed} unclear digits were`} worked out from the rest of the page.` : ''}</p><div class="answers" id="answers">${s.items.map((it, i) => { const r = v.reads[i], bad = r && r.text !== correct(op, it.problem), fits = bug && bad && r.text === predict(op, it.problem, bug.id); return `<button data-i="${i}" class="${bad ? 'wrong' : ''}" aria-pressed="${i === pick}"><span class="q">${fmt(op, it.problem)}</span><span class="a">${r ? r.text : 'blank'}</span><span class="tag">${!r ? '' : !bad ? 'right' : fits ? 'fits the rule' : bug || v.state === 'sound' ? 'slip' : 'wrong'}${r && r.raw !== r.text ? `, looked like ${r.raw}` : ''}</span></button>`; }).join('')}</div></div>
      <div class="paper replay" id="rep" style="margin-top:20px"></div><div class="row"><label class="small" style="display:flex;gap:8px;align-items:center;font-weight:500">Misread? Correct answer <span id="fixq"></span><input type="text" inputmode="numeric" id="fix" style="width:110px" maxlength="7"></label><button class="btn alt sm" id="fixgo">Update</button></div>
      ${bug ? `<div style="margin-top:34px"><h2>What to do next</h2><p class="ask" style="margin:14px 0">Ask: “${esc(bug.ask)}”</p><ol class="teach">${bug.teach.map(t => `<li>${esc(t)}</li>`).join('')}</ol>
      <div class="row" style="margin-top:14px"><button class="btn sm" id="prac">Print practice</button><span class="muted small">Six problems where this rule always gives a wrong answer.</span></div></div>` : ''}
      <div style="margin-top:34px"><h3 style="margin-bottom:12px">What else it could be</h3><div id="bars"></div></div>`;
    bars($('#bars'), op, v.ranked, 4); show(); paint();
    $('#answers').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { pick = +b.dataset.i; $$('#answers button').forEach((x, i) => x.setAttribute('aria-pressed', i === pick)); show(); paint(); } };
    $('#fixgo').onclick = () => { const t = $('#fix').value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''); s.items[pick].obs = t ? { text: t } : null; draw(); toast('Updated'); };
    if (bug) $('#prac').onclick = () => { printLesson(op, bug, [s.name]); };
  };
  const show = () => { stopReplay(); const it = s.items[pick], r = v.reads[pick], id = v.state === 'bug' && r && r.text === predict(op, it.problem, v.top.id) && r.text !== correct(op, it.problem) ? v.top.id : null; $('#fixq').textContent = `to ${fmt(op, it.problem)}:`; $('#fix').value = r?.text || ''; stopReplay = replay($('#rep'), { op, problem: it.problem, bugId: id }); };
  const paint = () => {
    const cv = $('#photo'); if (!cv) return; cv.width = s.photo.width; cv.height = s.photo.height; const g = cv.getContext('2d'); g.drawImage(s.photo, 0, 0);
    s.items.forEach((it, i) => { const r = v.reads[i]; if (!r) return; const bs = boxes(op, i), a = bs[0], z = bs.at(-1), good = r.text === correct(op, it.problem), c = [[a.x - .8, a.y - .8], [z.x + z.w + .8, a.y - .8], [z.x + z.w + .8, z.y + z.h + .8], [a.x - .8, z.y + z.h + .8]].map(s.map), w = cv.width / 1000;
      g.beginPath(); c.forEach((p, k) => k ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.lineWidth = (i === pick ? 8 : 4.5) * w; g.strokeStyle = good ? '#1b7a4b' : '#c92837'; g.stroke(); if (i === pick) { g.fillStyle = 'rgba(255,232,115,.28)'; g.fill(); }
      const [x, y] = s.map([a.x - .5, a.y + a.h + 7.6]); g.font = `700 ${30 * w}px 'Atkinson Hyperlegible Next',sans-serif`; g.fillStyle = good ? '#1b7a4b' : '#c92837'; g.fillText(good ? `${r.text} ✓` : `${r.text}, not ${correct(op, it.problem)}`, x, y); });
    cv.onclick = e => { const q = cv.getBoundingClientRect(), x = (e.clientX - q.left) / q.width * cv.width, y = (e.clientY - q.top) / q.height * cv.height; let best = 0, d = 1e9; s.items.forEach((_, i) => { const b = boxes(op, i), m = s.map([(b[0].x + b.at(-1).x + CELL.w) / 2, b[0].y]), t = Math.hypot(m[0] - x, m[1] - y); if (t < d) { d = t; best = i; } }); $(`#answers [data-i="${best}"]`).click(); };
  };
  draw(); scrollTo(0, 0); main.focus({ preventScroll: true });
}
function printLesson(op, bug, names) {
  const ps = practice(op, bug.id, Math.floor(Math.random() * 1e6));
  $('#print').innerHTML = `<div class="lesson"><h1 style="font-size:24pt">${OPS[op].name} practice</h1><p style="margin-top:4mm">${names.map(esc).join(', ')}</p><p style="margin-top:4mm"><strong>Talk first:</strong> ${esc(bug.ask)}</p><div class="grid">${ps.map(([a, b]) => `<div>${a}<br><u>${OPS[op].sign} ${b}</u></div>`).join('')}</div></div>`; print();
}

// ---------- Interview ----------
function interview() {
  let op = 'sub', items, secret = '', q, pads, mode = 'write', rand;
  main.innerHTML = `<div class="head"><div><h1 style="font-size:clamp(2rem,4vw,2.9rem)">Interview</h1><p class="muted">Hand the screen to a child, or pretend to be one. Every question is picked to separate the rules that are still possible.</p></div><div class="seg" role="group" aria-label="Operation" id="ops">${OP_KEYS.map(o => `<button data-o="${o}">${OPS[o].name}</button>`).join('')}</div></div>
  <div class="iv"><div><div class="secret"><label>Want to test it? Pick a secret rule and answer the way that child would.<select id="secret" style="margin-top:8px"></select></label><p id="hint" class="small" style="margin-top:8px"></p></div><div id="desk"></div></div>
  <div class="stack"><h3>What Misstep believes</h3><div id="bars"></div><ul class="log" id="log" style="margin-top:22px"></ul></div></div>`;
  const reset = () => { items = []; rand = rng(Date.now() & 0xffff); $$('#ops button').forEach(b => b.setAttribute('aria-pressed', b.dataset.o === op)); $('#secret').innerHTML = `<option value="">No, just answer the questions</option>${BUGS[op].map(b => `<option value="${b.id}">${esc(b.title)}</option>`).join('')}`; $('#secret').value = secret; next(); };
  const next = () => {
    const d = diagnose(op, items); bars($('#bars'), op, d.ranked, 6);
    $('#log').innerHTML = items.map((it, i) => { const t = d.reads[i]?.text ?? 'skipped', ok = t === correct(op, it.problem); return `<li><span>${fmt(op, it.problem)} = <strong>${t}</strong></span><span class="${ok ? '' : 'x'}">${ok ? 'right' : `not ${correct(op, it.problem)}`}</span></li>`; }).join('');
    const v = items.length ? verdict(op, items) : null;
    if (v && ((v.state !== 'unsure' && (v.state === 'bug' ? v.top.p > .93 : items.length >= 6)) || items.length >= 9)) return finish(v);
    q = nextQuestion(op, d.ranked, items.map(i => i.problem), rand).problem; ask();
  };
  const hint = () => { $('#hint').innerHTML = secret && q ? `That child would write <strong>${predict(op, q, secret)}</strong> here. Misstep can't see this choice.` : ''; };
  const ask = () => {
    const n = CELLS[op], put = x => { const d = String(x).split(''); return Array(n - d.length).fill('').concat(d); }, top = put(q[0]), bot = put(q[1]); bot[Math.max(0, n - Math.max(String(q[0]).length, String(q[1]).length) - 1)] = OPS[op].sign;
    $('#desk').innerHTML = `<div class="paper desk"><div class="row" style="justify-content:space-between"><strong>Question ${items.length + 1}</strong><div class="seg" role="group" aria-label="Answer by"><button data-m="write" aria-pressed="${mode === 'write'}">Write</button><button data-m="type" aria-pressed="${mode === 'type'}">Type</button></div></div>
      <div class="prob" style="--n:${n}"><div class="r">${top.map(x => `<span>${x}</span>`).join('')}</div><div class="r">${bot.map(x => `<span>${x}</span>`).join('')}</div><div class="line"></div>
      ${mode === 'write' ? `<div class="r">${top.map((_, i) => `<canvas aria-label="Answer box ${i + 1}"></canvas>`).join('')}</div><div class="r read">${top.map(() => '<span></span>').join('')}</div>` : '<input type="text" inputmode="numeric" id="typed" aria-label="Your answer" autocomplete="off" maxlength="7" style="font-size:2.4rem;text-align:right;letter-spacing:.35em">'}</div>
      <div class="row" style="justify-content:flex-end"><button class="btn alt" id="clear">Clear</button><button class="btn" id="go">Submit answer</button></div></div>`;
    hint();
    if (mode === 'write') net().then(n => { if (!$('#desk canvas')) return; pads = $$('#desk canvas').map((c, i) => { const p = pad(c, () => { const im = p.image(); $$('#desk .read span')[i].textContent = im ? ((r) => r.indexOf(Math.max(...r)))(n.read(im)) : ''; }); return p; }); }).catch(() => { mode = 'type'; ask(); toast('The handwriting reader did not load. You can type instead.'); }); else { $('#typed').focus({ preventScroll: true }); $('#typed').onkeydown = e => { if (e.key === 'Enter') $('#go').click(); }; }
    $('#desk').onclick = async e => {
      const m = e.target.closest('[data-m]'); if (m) { mode = m.dataset.m; return ask(); }
      if (e.target.id === 'clear') { if (mode === 'write') { pads?.forEach(p => p.clear()); $$('#desk .read span').forEach(s => { s.textContent = ''; }); } else $('#typed').value = ''; }
      if (e.target.id === 'go') { let obs; if (mode === 'type') { const t = $('#typed').value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''); obs = t && { text: t }; } else { const n = await net(), cells = (pads || []).map(p => p.image()).filter(Boolean).map(i => n.read(i)); obs = cells.length && { cells }; }
        if (!obs) return toast('Write an answer first.'); items.push({ problem: q, obs }); next(); }
    };
  };
  const finish = v => {
    const m = sayVerdict(op, 'This child', v), bug = v.state === 'bug' && findBug(op, v.top.id), hit = secret && bug && bug.id === secret, i = items.findIndex((it, i) => bug && v.reads[i].text === predict(op, it.problem, bug.id) && v.reads[i].text !== correct(op, it.problem));
    $('#desk').innerHTML = `<div class="stack">${secret ? `<p class="ask"><strong>${hit ? `Found your secret rule in ${items.length} question${items.length > 1 ? 's' : ''}.` : `Your secret rule was "${esc(label(op, secret))}". It didn't land on that this time.`}</strong></p>` : ''}<div class="verdict ${m.c}"><h2>${m.h}</h2><p>${m.p}</p></div>${bug ? `<div class="paper replay" id="rep"></div><p class="ask">Ask: “${esc(bug.ask)}”</p><ol class="teach">${bug.teach.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}<div class="row"><button class="btn" id="restart">Start again</button></div></div>`;
    $('#hint').textContent = ''; $('#desk').onclick = null; $('#restart').onclick = reset; if (bug && i >= 0) stopReplay = replay($('#rep'), { op, problem: items[i].problem, bugId: bug.id });
  };
  $('#ops').onclick = e => { const b = e.target.closest('[data-o]'); if (b) { op = b.dataset.o; secret = ''; reset(); } };
  $('#secret').onchange = e => { secret = e.target.value; if (items.length) reset(); else hint(); };
  reset();
}

// ---------- Class ----------
const PUPILS = 'Aarav,Asha,Bilal,Chitra,Dev,Diya,Esha,Farhan,Gauri,Harsh,Isha,Jai,Kavya,Lakshmi,Manav,Meera,Nikhil,Ojas,Pooja,Ravi,Sana,Tara,Uma,Vikram,Yusuf,Zoya'.split(',');
function sampleClass() { // simulated children, diagnosed live by the same engine
  const rand = rng(12), ids = ['smaller-from-larger', 'smaller-from-larger', 'smaller-from-larger', 'smaller-from-larger', 'smaller-from-larger', 'smaller-from-larger', 'stops-borrow-at-zero', 'stops-borrow-at-zero', 'stops-borrow-at-zero', 'stops-borrow-at-zero', 'borrow-no-decrement', 'borrow-no-decrement', 'borrow-no-decrement', 'zero-minus-n-is-n', 'zero-minus-n-is-n', 'mixed', 'mixed', ...Array(9).fill('sound')], sheet = makeSheet('sub', 0);
  const order = PUPILS.map(n => [rand(), n]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  return order.map((name, i) => { const a = simulate('sub', sheet, ids[i], { slip: .05, rand }), v = verdict('sub', sheet.map((problem, k) => ({ problem, obs: { text: a[k] } }))); return { name, op: 'sub', state: v.state, id: v.top.id, p: v.top.p }; });
}
function classView() {
  const mine = store.get('class') || []; let demo = !mine.length;
  const draw = () => {
    const kids = demo ? sampleClass() : mine, G = new Map();
    for (const k of kids) { const key = k.op + '|' + (k.state === 'bug' ? k.id : k.state); if (!G.has(key)) G.set(key, []); G.get(key).push(k); }
    const rank = k => k.endsWith('|sound') ? 2 : /\|(mixed|unsure)$/.test(k) ? 1 : 0, groups = [...G].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1].length - a[1].length), col = ['#c92837', '#2446c8', '#8a4fbf', '#b35c00', '#0f7285', '#7a3b52', '#4d6b1f'], teach = groups.filter(g => rank(g[0]) === 0), tk = teach.reduce((s, g) => s + g[1].length, 0);
    const color = (k, i) => rank(k) === 2 ? '#1b7a4b' : rank(k) === 1 ? '#6b748a' : col[i % col.length];
    main.innerHTML = `<div class="head"><div><h1 style="font-size:clamp(2rem,4vw,2.9rem)">${teach.length ? `${tk} children, ${teach.length} lesson${teach.length > 1 ? 's' : ''}` : 'Your class'}</h1><p class="muted">${demo ? 'A sample class of 26 simulated children after one subtraction sheet. Add your own from a scan.' : `${kids.length} saved on this device.`}</p></div><div class="row">${mine.length ? `<div class="seg" role="group" aria-label="Class"><button data-d="0" aria-pressed="${!demo}">My class</button><button data-d="1" aria-pressed="${demo}">Sample</button></div>` : ''}${!demo ? '<button class="btn alt sm" id="wipe">Clear my class</button>' : ''}</div></div>
      <div class="strip" aria-hidden="true">${groups.map(([k, g], i) => `<span style="flex:${g.length};background:${color(k, i)}">${g.length}</span>`).join('')}</div>
      <div>${groups.map(([k, g], i) => { const [op, id] = k.split('|'), bug = rank(k) === 0 && findBug(op, id); return `<div class="group"><div><h3><span style="color:${color(k, i)}">●</span> ${esc(bug ? bug.title : id === 'sound' ? 'Method is sound' : 'Talk to one at a time')}</h3><p class="count">${g.length} ${g.length > 1 ? 'children' : 'child'}, ${OPS[op].name.toLowerCase()}</p><div class="names">${g.map(x => `<span>${esc(x.name)}</span>`).join('')}</div></div><div class="stack">${bug ? `<p>${esc(bug.why)}</p><p class="ask">Ask: “${esc(bug.ask)}”</p><div class="row"><button class="btn sm" data-p="${k}">Print practice</button><details><summary style="cursor:pointer;color:var(--pen);font-weight:600">Lesson steps</summary><ol class="teach">${bug.teach.map(t => `<li>${esc(t)}</li>`).join('')}</ol></details></div>` : `<p>${id === 'sound' ? 'Any mistakes here look like slips. These children don\'t need the method again.' : 'Their answers don\'t follow one rule. Ask each child to talk through a problem aloud, or use the interview.'}</p>`}</div></div>`; }).join('')}</div>`;
    main.onclick = e => { const d = e.target.closest('[data-d]'), p = e.target.closest('[data-p]'); if (d) { demo = d.dataset.d === '1'; draw(); } if (p) { const [op, id] = p.dataset.p.split('|'); printLesson(op, findBug(op, id), G.get(p.dataset.p).map(x => x.name)); } if (e.target.id === 'wipe') { store.set('class', []); mine.length = 0; demo = true; draw(); toast('Class cleared'); } };
  };
  draw();
}

// ---------- How ----------
function how() {
  main.innerHTML = `<div class="prose"><h1 style="font-size:clamp(2rem,4vw,2.9rem)">How it works</h1>
  <h2>Wrong answers as programs</h2><p>Misstep holds ${bugCount} misconceptions, each written as a small program that does the sum the way the child would. Run "take the smaller digit from the larger" on 322 − 157 and it writes 235, the same answer a real student gave in a <a href="https://microsoft.com/en-us/research/uploads/prod/2018/01/chi2018-mathEducation.pdf">2018 study of 296 pupils</a>.</p>
  <h2>Reading and reasoning together</h2><p>A small neural network, trained for this project, turns each handwritten digit into ten probabilities. Those go straight into a Bayesian model that weighs every rule against the whole page and allows for slips and for rules used only some of the time. A digit that could be a 1 or a 7 gets settled by what the rest of the page says about the child.</p>
  <h2>Choosing the next question</h2><p>In an interview, Misstep scores 160 possible problems by how much each would narrow things down, and asks the best one.</p>
  <h2>How well it does</h2><div id="res"></div>
  <h2>What it can't do yet</h2><ul><li>It has been tested on simulated children, not in a classroom. That is the next step.</li><li>The digit model learned from adult and teenage handwriting (MNIST), so young children's writing may be harder for it.</li><li>In the 2018 study, only 13% of problem sets with a mistake showed one clear misconception. Misstep is built to say "slip" or "no single rule" when that is the honest answer.</li><li>If a child follows a rule outside the library, it can still name a similar one. Use the replay to check that it matches what the child says.</li></ul>
  <h2>Where the ideas come from</h2><ul><li>Brown and Burton (1978) and VanLehn (1982), on systematic bugs in subtraction.</li><li>Ashlock, <em>Error Patterns in Computation</em>.</li><li>Feldman and others, <a href="https://microsoft.com/en-us/research/uploads/prod/2018/01/chi2018-mathEducation.pdf">Automatic Diagnosis of Students' Misconceptions in K-8 Mathematics</a>, CHI 2018.</li></ul></div>`;
  Promise.all(['eval/photo-results.json', 'eval/engine-results.json'].map(u => fetch(u).then(r => r.json()))).then(([p, e]) => { const P = (a, b) => (100 * a / b).toFixed(1) + '%', el = $('#res'); if (!el) return;
    el.innerHTML = `<div class="scroll"><table><thead><tr><th>Test, all on simulated children</th><th>Result</th></tr></thead><tbody><tr><td>Photos where the sheet was found</td><td>${p.pageFound} of ${p.photos}</td></tr><tr><td>Whole answers read correctly, digit model alone</td><td>${P(p.rawRight, p.answers)}</td></tr><tr><td>Whole answers read correctly, with the diagnosis helping</td><td>${P(p.jointRight, p.answers)}</td></tr><tr><td>Right misconception named from a photo</td><td>${p.diagnosed} of ${p.bugKids}</td></tr><tr><td>Wrong misconception named from a photo</td><td>${p.wrongRule} of ${p.bugKids}</td></tr><tr><td>Careful children wrongly given a misconception</td><td>${p.soundFlagged} of ${p.soundKids}</td></tr><tr><td>Right rule on top after 3 chosen questions</td><td>${e.interview[0].topRuleCorrectAfter[3]}%</td></tr><tr><td>Right rule on top after 3 random questions</td><td>${e.interview[1].topRuleCorrectAfter[3]}%</td></tr><tr><td>Child uses a rule outside the library, and a similar one is named</td><td>${e.unknownRule.givenAnotherRule}%</td></tr></tbody></table></div>`; }).catch(() => {});
}

// ---------- Router ----------
const views = { home, scan: scanView, interview, class: classView, how };
function route() {
  stopReplay(); main.onclick = null; const [v, a] = (location.hash.slice(1) || 'home').split('/');
  $$('nav a').forEach(x => x.getAttribute('href') === '#' + v ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  if (v === 'main') return; (views[v] || home)(a); scrollTo(0, 0);
}
addEventListener('hashchange', route); route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
