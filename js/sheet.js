// The printed worksheet: geometry (in mm on A4), the machine-readable code, and an SVG renderer.
// The scanner reads the same geometry, so the two can't drift apart.
import { OPS, OP_KEYS } from './bugs.js';
import { makeSheet } from './engine.js';

export const PAGE = { w: 210, h: 297 };
export const MARK = 9;
export const MARKS = [[14, 14], [196, 14], [196, 283], [14, 283]]; // clockwise from top left
export const CODE = { x: 63, y: 11, cell: 3, h: 6, bits: 28 };
export const CELL = { pitch: 9, w: 8.6, h: 12, inset: .9 };
export const CELLS = { sub: 4, add: 6, mul: 6 };
const COLS = 3, X0 = 16, Y0 = 44, CW = 59.4, RH = 57;

function crc10(v, bits) { let c = 0x2a5; for (let i = bits - 1; i >= 0; i--) { const b = ((v >>> i) & 1) ^ ((c >>> 9) & 1); c = ((c << 1) & 0x3ff) ^ (b ? 0x233 : 0); } return c; }
/** 2 bits operation, 10 bits seed, 6 bits student number, 10 bits checksum. */
export function encode({ op, seed, student }) {
  const v = (OP_KEYS.indexOf(op) << 16) | (seed << 6) | student, c = crc10(v, 18);
  return [...Array(18).keys()].map(i => (v >>> (17 - i)) & 1).concat([...Array(10).keys()].map(i => (c >>> (9 - i)) & 1));
}
export function decode(bits) {
  const v = bits.slice(0, 18).reduce((a, b) => a * 2 + b, 0), c = bits.slice(18).reduce((a, b) => a * 2 + b, 0);
  if (crc10(v, 18) !== c || v >>> 16 > 2) return null;
  return { op: OP_KEYS[v >>> 16], seed: (v >>> 6) & 1023, student: v & 63 };
}

/** Answer boxes for problem i, left to right, as {x,y,w,h} in mm. */
export function boxes(op, i) {
  const n = CELLS[op], right = X0 + (i % COLS) * CW + CW - 3, y = Y0 + Math.floor(i / COLS) * RH + 31;
  return [...Array(n).keys()].map(k => ({ x: right - (n - k) * CELL.pitch, y, w: CELL.w, h: CELL.h }));
}

export function sheetSVG({ op, seed, student = 0, name = '' }) {
  const ps = makeSheet(op, seed), o = [], esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const text = (x, y, s, size, extra = '') => o.push(`<text x="${x}" y="${y}" font-size="${size}" ${extra}>${s}</text>`);
  for (const [x, y] of MARKS) o.push(`<rect x="${x - MARK / 2}" y="${y - MARK / 2}" width="${MARK}" height="${MARK}"/>`);
  encode({ op, seed, student }).forEach((b, i) => { if (b) o.push(`<rect x="${CODE.x + i * CODE.cell}" y="${CODE.y}" width="${CODE.cell + .02}" height="${CODE.h}"/>`); });
  text(24, 31, `Name ${name ? `<tspan font-weight="700">${esc(name)}</tspan>` : ''}`, 4.6);
  o.push(`<path d="M37 32.5H112" stroke="#444" stroke-width=".25"/>`);
  text(186, 31, `${OPS[op].name}${student ? ` · No. ${student}` : ''}`, 4.6, 'text-anchor="end"');
  text(24, 39.5, 'Write one digit in each box. Leave the boxes you don\'t need empty.', 3.6, 'fill="#444"');
  ps.forEach(([a, b], i) => {
    const bs = boxes(op, i), put = (n, y) => String(n).split('').reverse().forEach((d, k) => { const c = bs[bs.length - 1 - k]; text(c.x + c.w / 2, y, d, 9, 'text-anchor="middle"'); });
    const top = bs[0].y; text(bs[0].x + .5, top - 19.5, `${i + 1}.`, 3.4, 'fill="#666"');
    put(a, top - 14); put(b, top - 3.5);
    const w = Math.max(String(a).length, String(b).length), sx = bs[bs.length - 1 - w]?.x ?? bs[0].x - 8;
    text(sx + 4, top - 3.5, OPS[op].sign, 8, 'text-anchor="middle"');
    o.push(`<path d="M${sx + 1} ${top - 1.2}H${bs.at(-1).x + CELL.w}" stroke="#111" stroke-width=".45"/>`);
    for (const c of bs) o.push(`<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx=".8" fill="none" stroke="#a9bbd6" stroke-width=".3"/>`);
  });
  text(105, 286, 'Keep all four black squares in the photo.', 3.2, 'text-anchor="middle" fill="#666"');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" class="sheet" font-family="'Atkinson Hyperlegible Next', Arial, sans-serif" fill="#111">${o.join('')}</svg>`;
}
