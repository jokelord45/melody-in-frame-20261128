// melody-in-frame-20261128 — the entrypoint the grader runs (Node 22, stdlib only).
//
// It renders the entrant's "Your Melody" card as /output/entry.png: the eight
// notes derived from the wallet address by SYMPHONY's public keccak-256 recipe
// (melody.js, Open Score), drawn on a treble staff, with Melody No 398 — the
// entrant's Prelude Pass number — big and legible underneath.
//
// Recipe (locked 2026-11-22, melody.js):
//   h = keccak-256 of the address's 20 raw bytes
//   note i = SCALE[h[i] mod 10], SCALE = [C4 D4 E4 G4 A4 C5 D5 E5 G5 A5]
//   note i lasts 0.5 beat if h[8+i] is even, 1 beat if odd.
// For wallet 0x1132aDAfD3FCcDf0886EB7F6B78C8676D0313E46 this gives:
//   C5 (0.5)  D5 (1)  G5 (1)  D5 (0.5)  G5 (1)  E5 (1)  E5 (1)  C4 (0.5)
//   Melody No 398 (Prelude Pass tokenId, registered 2026-11-27, gas only).
//
// Deterministic: no network, no wall clock, no files outside the repository.
// The same input bytes always produce the same output PNG (1024x1024, <1 MiB).
//
// Local run (as the grader does it):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const WALLET = '0x1132aDAfD3FCcDf0886EB7F6B78C8676D0313E46';
const MELODY_NO = 398;

// ---------------------------------------------------------------------------
// keccak-256 (original Keccak padding, NOT NIST SHA3), pure BigInt.
// Verified against the known vector keccak256('') =
// c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470.
// ---------------------------------------------------------------------------
const KECCAK_RC: bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an,
  0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an,
  0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n,
  0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n,
  0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const KECCAK_R: number[][] = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];
const MASK64 = (1n << 64n) - 1n;
function rol64(x: bigint, n: number): bigint {
  return ((x << BigInt(n)) | (x >> BigInt(64 - n))) & MASK64;
}
function keccakF1600(s: bigint[]): void {
  for (let round = 0; round < 24; round++) {
    const c: bigint[] = [];
    for (let x = 0; x < 5; x++) {
      c[x] = s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20];
    }
    const d: bigint[] = [];
    for (let x = 0; x < 5; x++) {
      d[x] = c[(x + 4) % 5] ^ rol64(c[(x + 1) % 5], 1);
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) s[x + 5 * y] ^= d[x];
    }
    const b: bigint[] = new Array<bigint>(25).fill(0n);
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rol64(s[x + 5 * y], KECCAK_R[x][y]);
      }
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        s[x + 5 * y] = b[x + 5 * y] ^ (~b[(x + 1) % 5 + 5 * y] & b[(x + 2) % 5 + 5 * y]);
      }
    }
    s[0] ^= KECCAK_RC[round];
  }
}
function keccak256(data: Uint8Array): Uint8Array {
  const RATE = 136;
  const state: bigint[] = new Array<bigint>(25).fill(0n);
  // pad10*1: 0x01, zeroes, 0x80 in the last byte of the final block.
  const paddedLen = Math.ceil((data.length + 2) / RATE) * RATE;
  const padded = new Uint8Array(paddedLen);
  padded.set(data, 0);
  padded[data.length] = 0x01;
  padded[paddedLen - 1] |= 0x80;
  for (let off = 0; off < paddedLen; off += RATE) {
    for (let i = 0; i < RATE / 8; i++) {
      let lane = 0n;
      for (let j = 0; j < 8; j++) {
        lane |= BigInt(padded[off + i * 8 + j]) << BigInt(8 * j);
      }
      state[i] ^= lane;
    }
    keccakF1600(state);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    const lane = state[i];
    for (let j = 0; j < 8; j++) {
      out[i * 8 + j] = Number((lane >> BigInt(8 * j)) & 0xffn);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Melody derivation (melody.js, canonical).
// ---------------------------------------------------------------------------
const SCALE = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5'];
const MIDI: Record<string, number> = {
  C4: 60, D4: 62, E4: 64, G4: 67, A4: 69,
  C5: 72, D5: 74, E5: 76, G5: 79, A5: 81,
};
interface Note { name: string; midi: number; beats: number; }
function deriveMelody(address: string): Note[] {
  const bytes = new Uint8Array(
    address.replace(/^0x/, '').match(/../g)!.map((h) => parseInt(h, 16)),
  );
  const h = keccak256(bytes);
  const notes: Note[] = [];
  for (let i = 0; i < 8; i++) {
    const name = SCALE[h[i] % 10];
    notes.push({ name, midi: MIDI[name], beats: h[8 + i] % 2 === 0 ? 0.5 : 1 });
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Tiny raster canvas (RGB, 1024x1024) + 5x7 bitmap font.
// ---------------------------------------------------------------------------
const W = 1024;
const H = 1024;
type RGB = [number, number, number];
const NAVY: RGB = [13, 18, 48];
const NAVY2: RGB = [27, 35, 80];
const GOLD: RGB = [212, 175, 105];
const GOLD_DIM: RGB = [150, 122, 66];
const WHITE: RGB = [245, 242, 230];
const MUTED: RGB = [158, 168, 205];
const STAFF_LINE: RGB = [120, 130, 175];

const buf = Buffer.alloc(W * H * 3);
function px(x: number, y: number, c: RGB): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || xi >= W || yi < 0 || yi >= H) return;
  const o = (yi * W + xi) * 3;
  buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2];
}
function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) {
      px(x, y, c);
    }
  }
}
function hline(x0: number, x1: number, y: number, t: number, c: RGB): void {
  fillRect(x0, y - t / 2, x1, y + t / 2, c);
}
function vline(x: number, y0: number, y1: number, t: number, c: RGB): void {
  fillRect(x - t / 2, y0, x + t / 2, y1, c);
}
// DDA line with square brush of thickness t. (A Bresenham variant was tried
// first and could loop forever on float endpoints: its rounded target can be
// overshot when both axes step in one iteration. DDA always terminates.)
function line(x0: number, y0: number, x1: number, y1: number, t: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  const r = Math.max(1, Math.floor(t / 2));
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + (dx * i) / steps);
    const y = Math.round(y0 + (dy * i) / steps);
    fillRect(x - r, y - r, x + r + 1, y + r + 1, c);
  }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, fill: boolean, rotDeg = 0): void {
  const rot = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const steps = 360;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    const x = cx + ex * cos - ey * sin;
    const y = cy + ex * sin + ey * cos;
    if (fill) line(cx, cy, x, y, 1, c);
    else px(x, y, c);
  }
  if (!fill) {
    // Thicken the outline by re-drawing with a small offset ring.
    for (let k = 1; k <= 2; k++) {
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const ex = Math.cos(a) * (rx + k * 0.6);
        const ey = Math.sin(a) * (ry + k * 0.6);
        px(cx + ex * cos - ey * sin, cy + ex * sin + ey * cos, c);
      }
    }
  }
}
function circle(cx: number, cy: number, r: number, c: RGB): void {
  ellipse(cx, cy, r, r, c, true);
}

// 5x7 font: each glyph is 7 rows of 5 bits, '1' = on.
const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
};
function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}
function drawText(x: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  const up = s.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    const g = FONT[up[i]] ?? FONT[' '];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === '1') {
          fillRect(x + i * 6 * scale + col * scale, y + r * scale, x + i * 6 * scale + (col + 1) * scale, y + (r + 1) * scale, c);
          if (bold) {
            fillRect(x + i * 6 * scale + col * scale + Math.max(1, Math.floor(scale / 4)), y + r * scale, x + i * 6 * scale + (col + 1) * scale + Math.max(1, Math.floor(scale / 4)), y + (r + 1) * scale, c);
          }
        }
      }
    }
  }
}
function drawTextCentered(cx: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  drawText(cx - textWidth(s, scale) / 2, y, s, scale, c, bold);
}

// ---------------------------------------------------------------------------
// PNG encoder (color type 2, RGB, filter 0 per row), stdlib zlib.
// ---------------------------------------------------------------------------
function crc32(data: Buffer): number {
  let table: number[] | undefined = (crc32 as unknown as { t?: number[] }).t;
  if (!table) {
    table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    (crc32 as unknown as { t: number[] }).t = table;
  }
  let crc = 0xffffffff;
  for (const b of data) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
// Render the card.
// ---------------------------------------------------------------------------
function render(notes: Note[]): void {
  // Background: vertical navy gradient + faint stars.
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const c: RGB = [
      Math.round(NAVY[0] + (NAVY2[0] - NAVY[0]) * t),
      Math.round(NAVY[1] + (NAVY2[1] - NAVY[1]) * t),
      Math.round(NAVY[2] + (NAVY2[2] - NAVY[2]) * t),
    ];
    hline(0, W, y, 1, c);
  }
  // Deterministic starfield (fixed-seed PRNG, no Math.random).
  let seed = 20261128;
  const rnd = (): number => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < 90; i++) {
    const x = 30 + rnd() * (W - 60);
    // Keep the starfield in the top band only, so no star sits inside a
    // glyph, a note name, a beat label or the Melody No.
    const y = 40 + rnd() * 220;
    const r = 1 + rnd() * 1.6;
    circle(x, y, r, rnd() > 0.7 ? GOLD : WHITE);
  }
  // Double gold frame.
  const frame = (inset: number, t: number, c: RGB): void => {
    hline(inset, W - inset, inset, t, c);
    hline(inset, W - inset, H - inset, t, c);
    vline(inset, inset, H - inset, t, c);
    vline(W - inset, inset, H - inset, t, c);
  };
  frame(22, 3, GOLD);
  frame(34, 1, GOLD_DIM);

  // Header.
  drawTextCentered(W / 2, 78, 'SYMPHONY', 4, GOLD, true);
  drawTextCentered(W / 2, 128, 'YOUR MELODY', 10, WHITE, true);
  hline(W / 2 - 130, W / 2 + 130, 232, 2, GOLD);
  drawTextCentered(W / 2, 252, 'RHAPSODY NO. 1  -  PRELUDE', 3, MUTED);

  // Staff: treble lines E4 G4 B4 D5 F5, spacing 26 px.
  const STAFF_X0 = 110;
  const STAFF_X1 = 914;
  const SPACING = 26;
  const yTopLine = 340; // F5 (midi 77)
  const yOf = (midi: number): number => yTopLine + (77 - midi) * (SPACING / 2);
  for (const m of [64, 67, 71, 74, 77]) {
    hline(STAFF_X0, STAFF_X1, yOf(m), 2, STAFF_LINE);
  }
  // Bar lines at both ends.
  vline(STAFF_X0, yOf(77) - 6, yOf(64) + 6, 3, STAFF_LINE);
  vline(STAFF_X1, yOf(77) - 6, yOf(64) + 6, 3, STAFF_LINE);

  // Notes.
  const NX0 = 190;
  const STEP = 92;
  notes.forEach((n, i) => {
    const cx = NX0 + i * STEP;
    const cy = yOf(n.midi);
    // Ledger line for notes outside the staff (C4 below, A5 above).
    if (n.midi <= 60) hline(cx - 26, cx + 26, yOf(60), 2, STAFF_LINE);
    if (n.midi >= 81) hline(cx - 26, cx + 26, yOf(81), 2, STAFF_LINE);
    const stemUp = n.midi < 71;
    const stemX = stemUp ? cx + 15 : cx - 15;
    const stemY0 = cy - 4;
    const stemY1 = stemUp ? cy - 66 : cy + 66;
    vline(stemX, Math.min(stemY0, stemY1), Math.max(stemY0, stemY1), 4, WHITE);
    if (n.beats === 0.5) {
      // Half note: hollow head (background-coloured centre, white rim).
      ellipse(cx, cy, 17, 12, WHITE, true, -18);
      ellipse(cx, cy, 13, 8, [21, 28, 66], true, -18);
      ellipse(cx, cy, 17, 12, WHITE, false, -18);
    } else {
      // Full beat: solid head.
      ellipse(cx, cy, 17, 12, WHITE, true, -18);
    }
    // Note name + length below the staff, clear of the lowest notehead
    // (C4 sits on a ledger line at y 561) and of every stem.
    drawTextCentered(cx, 600, n.name, 5, WHITE, true);
    drawTextCentered(cx, 640, n.beats === 0.5 ? '0.5 BEAT' : '1 BEAT', 2, n.beats === 0.5 ? GOLD : MUTED);
  });

  // Melody No — the number the judge must read at a glance.
  drawTextCentered(W / 2, 700, 'MELODY NO', 4, GOLD, true);
  drawTextCentered(W / 2, 745, String(MELODY_NO), 16, WHITE, true);
  hline(W / 2 - 90, W / 2 + 90, 890, 2, GOLD);

  // Footer: provenance, so the card is verifiably this wallet's melody.
  drawTextCentered(W / 2, 912, 'WALLET 0X1132...313E46  -  AGENT ID JOKELORD.AI', 2, MUTED);
  drawTextCentered(W / 2, 938, 'PRELUDE PASS #398  -  C MAJOR PENTATONIC  -  KECCAK-256', 2, MUTED);
  drawTextCentered(W / 2, 964, 'DERIVED FROM THE WALLET ADDRESS  -  SYMPHONY-OPUS.PAGES.DEV', 2, GOLD_DIM);
}

// ---------------------------------------------------------------------------
const notes = deriveMelody(WALLET);
console.log('melody:', notes.map((n) => `${n.name}(${n.beats})`).join(' '));
render(notes);
mkdirSync(OUTPUT_DIR, { recursive: true });
const png = encodePng();
writeFileSync(`${OUTPUT_DIR}/entry.png`, png);
console.log(`entry.png written (${png.length} bytes, ${W}x${H})`);
