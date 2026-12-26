// Handwriting reader and worksheet scanner. No libraries: the network is a 59k-parameter
// CNN trained for this project (see training/train.py), run directly on typed arrays.
import { MARKS, MARK, CODE, CELL, CELLS, boxes, decode } from './sheet.js';

// ---------- Network ----------
export function loadNet(meta, buffer) {
  const raw = new Int8Array(buffer), L = {};
  for (const l of meta.layers) { const n = l.shape.reduce((a, b) => a * b, 1), w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = raw[l.offset + i] * l.scale; L[l.name] = w; }
  const conv = (x, ci, n, w, b, co) => { // 3x3, no padding, then ReLU
    const m = n - 2, y = new Float32Array(co * m * m);
    for (let o = 0; o < co; o++) {
      const base = o * m * m; y.fill(b[o], base, base + m * m);
      for (let c = 0; c < ci; c++) for (let k = 0; k < 9; k++) {
        const v = w[(o * ci + c) * 9 + k], dy = (k / 3) | 0, dx = k % 3;
        for (let r = 0; r < m; r++) { let q = c * n * n + (r + dy) * n + dx, p = base + r * m; for (let s = 0; s < m; s++) y[p++] += v * x[q++]; }
      }
      for (let i = base; i < base + m * m; i++) if (y[i] < 0) y[i] = 0;
    }
    return y;
  };
  const pool = (x, c, n) => { const m = n >> 1, y = new Float32Array(c * m * m); for (let k = 0; k < c; k++) for (let r = 0; r < m; r++) for (let s = 0; s < m; s++) { const q = k * n * n + 2 * r * n + 2 * s; y[k * m * m + r * m + s] = Math.max(x[q], x[q + 1], x[q + n], x[q + n + 1]); } return y; };
  const dense = (x, w, b) => b.map((v, o) => { for (let i = 0; i < x.length; i++) v += w[o * x.length + i] * x[i]; return v; });
  const logits = img => {
    let x = conv(img, 1, 28, L['c1.weight'], L['c1.bias'], 16); x = pool(conv(x, 16, 26, L['c2.weight'], L['c2.bias'], 16), 16, 24);
    x = pool(conv(x, 16, 12, L['c3.weight'], L['c3.bias'], 32), 32, 10);
    return dense(dense(x, L['f1.weight'], L['f1.bias']).map(v => Math.max(0, v)), L['f2.weight'], L['f2.bias']);
  };
  const read = img => { const z = [...logits(img)].map(v => v / meta.temperature), m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map(v => .995 * v / s + .0005); };
  return { logits, read };
}

/** Ink map (0..1, w×h) to the 28×28 centred form the network was trained on. Null if blank. */
export function normalise(ink, w, h, minInk = .008) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1, total = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = ink[y * w + x]; if (v > .35) { total++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (total < minInk * w * h || Math.max(x1 - x0, y1 - y0) < .2 * h) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, s = 20 / Math.max(bw, bh), out = new Float32Array(784);
  let sx = 0, sy = 0, m = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const v = ink[y * w + x]; sx += v * x; sy += v * y; m += v; }
  const cx = sx / m + .5, cy = sy / m + .5, q = 4;
  for (let r = 0; r < 28; r++) for (let c = 0; c < 28; c++) {
    let v = 0; // area average by supersampling
    for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) {
      const X = Math.floor(cx + (c + (j + .5) / q - 14) / s), Y = Math.floor(cy + (r + (i + .5) / q - 14) / s);
      if (X >= x0 && X <= x1 && Y >= y0 && Y <= y1) v += ink[Y * w + X];
    }
    out[r * 28 + c] = v / (q * q);
  }
  const mx = Math.max(...out); if (mx > .3) for (let i = 0; i < 784; i++) out[i] = Math.min(1, out[i] / mx * 1.05);
  return out;
}

// ---------- Geometry ----------
/** Homography taking src points to dst points (four each). */
export function homography(src, dst) {
  const A = []; src.forEach(([x, y], i) => { const [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
  for (let i = 0; i < 8; i++) { let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; if (Math.abs(A[i][i]) < 1e-9) return null; for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 9; c++) A[r][c] -= f * A[i][c]; } }
  const h = A.map((r, i) => r[8] / r[i]);
  return ([x, y]) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d]; };
}

function toGray({ data, width: w, height: h }) { const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = .3 * data[4 * i] + .59 * data[4 * i + 1] + .11 * data[4 * i + 2]; return g; }

/** Solid dark squarish blobs, on a copy reduced to about 900 px. */
function blobs(g, W, H) {
  const f = Math.max(1, Math.max(W, H) / 900), w = Math.floor(W / f), h = Math.floor(H / f), a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let v = Math.floor(y * f); v < (y + 1) * f && v < H; v++) for (let u = Math.floor(x * f); u < (x + 1) * f && u < W; u++) { s += g[v * W + u]; n++; } a[y * w + x] = s / n; }
  const I = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += a[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r; } }
  const R = Math.round(w / 9), dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = Math.max(0, x - R), r = Math.min(w, x + R), t = Math.max(0, y - R), b = Math.min(h, y + R), k = w + 1, m = (I[b * k + r] - I[t * k + r] - I[b * k + l] + I[t * k + l]) / ((r - l) * (b - t)); dark[y * w + x] = a[y * w + x] < m * .68 ? 1 : 0; }
  const out = [], st = [];
  for (let i = 0; i < dark.length; i++) if (dark[i] === 1) {
    let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, xx = 0, yy = 0, xy = 0; st.push(i); dark[i] = 2;
    while (st.length) { const p = st.pop(), x = p % w, y = (p / w) | 0; n++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && dark[p - 1] === 1) { dark[p - 1] = 2; st.push(p - 1); } if (x < w - 1 && dark[p + 1] === 1) { dark[p + 1] = 2; st.push(p + 1); } if (y > 0 && dark[p - w] === 1) { dark[p - w] = 2; st.push(p - w); } if (y < h - 1 && dark[p + w] === 1) { dark[p + w] = 2; st.push(p + w); } }
    if (n < 60 || n > w * h * .02) continue;
    const mx = sx / n, my = sy / n, a2 = xx / n - mx * mx, b2 = yy / n - my * my, c2 = xy / n - mx * my, tr = a2 + b2, de = Math.sqrt(Math.max(0, (a2 - b2) ** 2 + 4 * c2 * c2)), l1 = (tr + de) / 2, l2 = (tr - de) / 2;
    const solid = n / (12 * Math.sqrt(l1 * l2)); // 1 for a filled rectangle at any angle
    if (l2 / l1 > .3 && solid > .9 && solid < 1.1) out.push({ x: (mx + .5) * f, y: (my + .5) * f, n: n * f * f });
  }
  return out.sort((p, q) => q.n - p.n).slice(0, 14);
}

const at = (g, W, H, x, y) => { x -= .5; y -= .5; const u = Math.max(0, Math.min(W - 2, Math.floor(x))), v = Math.max(0, Math.min(H - 2, Math.floor(y))), a = Math.min(1, Math.max(0, x - u)), b = Math.min(1, Math.max(0, y - v)), i = v * W + u; return (g[i] * (1 - a) + g[i + 1] * a) * (1 - b) + (g[i + W] * (1 - a) + g[i + W + 1] * a) * b; };

/** Find the page. Tries sets of four squares in each rotation; the checksum says which is right. */
export function locate(image) {
  const W = image.width, H = image.height, g = toGray(image), B = blobs(g, W, H), sets = [];
  for (let a = 0; a < B.length; a++) for (let b = a + 1; b < B.length; b++) for (let c = b + 1; c < B.length; c++) for (let d = c + 1; d < B.length; d++) {
    const q = [B[a], B[b], B[c], B[d]]; if (q[3].n < q[0].n * .25) continue;
    const mx = q.reduce((s, p) => s + p.x, 0) / 4, my = q.reduce((s, p) => s + p.y, 0) / 4;
    q.sort((p, r) => Math.atan2(p.y - my, p.x - mx) - Math.atan2(r.y - my, r.x - mx)); // clockwise on screen
    let area = 0; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; area += p.x * r.y - r.x * p.y; }
    sets.push({ q, area });
  }
  sets.sort((p, r) => r.area - p.area);
  for (const { q } of sets.slice(0, 60)) for (let r = 0; r < 4; r++) {
    const map = homography(MARKS, [0, 1, 2, 3].map(i => { const p = q[(i + r) % 4]; return [p.x, p.y]; })); if (!map) continue;
    const y = CODE.y + CODE.h / 2, v = [...Array(CODE.bits).keys()].map(i => { let s = 0; for (const dy of [-1.2, 0, 1.2]) for (const dx of [-.5, 0, .5]) s += at(g, W, H, ...map([CODE.x + (i + .5) * CODE.cell + dx, y + dy])); return s / 9; });
    const lo = Math.min(...v), hi = Math.max(...v); if (hi - lo < 40) continue;
    const info = decode(v.map(t => t < (lo + hi) / 2 ? 1 : 0)); if (info) return { ...info, map, gray: g, W, H };
  }
  return null;
}

const Q = 6; // samples per mm inside a box
/** Ink map for one answer box. */
function boxInk({ map, gray, W, H }, b) {
  const x0 = b.x + CELL.inset, y0 = b.y + CELL.inset, w = Math.round((b.w - 2 * CELL.inset) * Q), h = Math.round((b.h - 2 * CELL.inset) * Q), v = new Float32Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) v[r * w + c] = at(gray, W, H, ...map([x0 + (c + .5) / Q, y0 + (r + .5) / Q]));
  const s = Float32Array.from(v).sort(), bg = s[Math.floor(s.length * .75)], lo = s[Math.floor(s.length * .01)], span = Math.max(bg - lo, bg * .22);
  const ink = v.map(t => { const k = (bg - t) / span; return k < .25 ? 0 : Math.min(1, (k - .25) / .55); });
  // drop thin leftovers of the printed box that touch the edge
  const seen = new Uint8Array(w * h), st = [];
  for (let i = 0; i < ink.length; i++) if (!seen[i] && ink[i] > .2) {
    const part = []; st.push(i); seen[i] = 1; let cx0 = w, cx1 = 0, cy0 = h, cy1 = 0;
    while (st.length) { const p = st.pop(), x = p % w, y = (p / w) | 0; part.push(p); cx0 = Math.min(cx0, x); cx1 = Math.max(cx1, x); cy0 = Math.min(cy0, y); cy1 = Math.max(cy1, y); for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const n = ny * w + nx; if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[n] && ink[n] > .2) { seen[n] = 1; st.push(n); } } }
    const edge = cx0 < 2 || cy0 < 2 || cx1 > w - 3 || cy1 > h - 3, thin = cx1 - cx0 < 3 || cy1 - cy0 < 3;
    if (part.length < 8 || (edge && thin && (cx0 < 2 && cx1 < 5 || cx1 > w - 3 && cx0 > w - 6 || cy0 < 2 && cy1 < 5 || cy1 > h - 3 && cy0 > h - 6))) for (const p of part) ink[p] = 0;
  }
  return { ink, w, h };
}

/** Whole pipeline: photo in, one observation per problem out. */
export function scan(image, net, count = 12) {
  const page = locate(image); if (!page) return null;
  const items = [];
  for (let i = 0; i < count; i++) {
    const cells = [], crops = [];
    for (const b of boxes(page.op, i)) { const { ink, w, h } = boxInk(page, b), n = normalise(ink, w, h); crops.push(n); if (n) cells.push(net.read(n)); }
    items.push({ obs: cells.length ? { cells } : null, crops });
  }
  const corners = [[0, 0], [210, 0], [210, 297], [0, 297]].map(page.map);
  return { op: page.op, seed: page.seed, student: page.student, items, corners, map: page.map };
}
