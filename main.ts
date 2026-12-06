// Draw the Cutest Puppy — cream face close-up with a pink bow.
// Pure Node stdlib: shapes are rasterised into a supersampled buffer,
// box-downsampled to 1024x1024 and encoded as PNG by hand.
// Deterministic: no randomness, no external assets, same bytes every run.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SS = 2;
const W = 1024;
const S = W * SS;
type RGB = [number, number, number];

const buf = new Uint8ClampedArray(S * S * 4);

function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= S || y >= S || a <= 0) return;
  const i = (y * S + x) * 4;
  const ia = 1 - a;
  buf[i] = c[0] * a + buf[i] * ia;
  buf[i + 1] = c[1] * a + buf[i + 1] * ia;
  buf[i + 2] = c[2] * a + buf[i + 2] * ia;
  buf[i + 3] = 255;
}

// vertical gradient + soft radial glow background
function background(top: RGB, bottom: RGB, glow: RGB): void {
  for (let y = 0; y < S; y++) {
    const t = y / S;
    const r = top[0] + (bottom[0] - top[0]) * t;
    const g = top[1] + (bottom[1] - top[1]) * t;
    const b = top[2] + (bottom[2] - top[2]) * t;
    for (let x = 0; x < S; x++) {
      const dx = (x / S - 0.5) * 2;
      const dy = (y / S - 0.42) * 2;
      const d = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
      const k = d * d * 0.55;
      const i = (y * S + x) * 4;
      buf[i] = r + (glow[0] - r) * k;
      buf[i + 1] = g + (glow[1] - g) * k;
      buf[i + 2] = b + (glow[2] - b) * k;
      buf[i + 3] = 255;
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1, rot = 0): void {
  cx *= SS; cy *= SS; rx *= SS; ry *= SS;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const ext = Math.sqrt(rx * rx + ry * ry);
  const x0 = Math.max(0, Math.floor(cx - ext)), x1 = Math.min(S - 1, Math.ceil(cx + ext));
  const y0 = Math.max(0, Math.floor(cy - ext)), y1 = Math.min(S - 1, Math.ceil(cy + ext));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      const q = u * u + v * v;
      if (q <= 1) blend(x, y, c, a * Math.min(1, (1 - q) * 24 + 0.5));
    }
  }
}

function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a = 1): void {
  x1 *= SS; y1 *= SS; x2 *= SS; y2 *= SS; w *= SS;
  const minx = Math.max(0, Math.floor(Math.min(x1, x2) - w));
  const maxx = Math.min(S - 1, Math.ceil(Math.max(x1, x2) + w));
  const miny = Math.max(0, Math.floor(Math.min(y1, y2) - w));
  const maxy = Math.min(S - 1, Math.ceil(Math.max(y1, y2) + w));
  const vx = x2 - x1, vy = y2 - y1;
  const len2 = vx * vx + vy * vy || 1;
  for (let y = miny; y <= maxy; y++) {
    for (let x = minx; x <= maxx; x++) {
      let t = ((x - x1) * vx + (y - y1) * vy) / len2;
      t = Math.max(0, Math.min(1, t));
      const dx = x - (x1 + vx * t), dy = y - (y1 + vy * t);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= w) blend(x, y, c, a * Math.min(1, (w - d) / (SS * 1.5) + 0.5));
    }
  }
}

function polygon(points: [number, number][], c: RGB, a = 1): void {
  const pts = points.map(([x, y]) => [x * SS, y * SS] as [number, number]);
  const ys = pts.map((p) => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(S - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    const nodes: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        nodes.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
    }
    nodes.sort((m, n) => m - n);
    for (let i = 0; i + 1 < nodes.length; i += 2) {
      for (let x = Math.ceil(nodes[i]); x <= nodes[i + 1]; x++) blend(x, y, c, a);
    }
  }
}

function heart(cx: number, cy: number, size: number, c: RGB, a = 1): void {
  const ext = size * 1.25;
  for (let y = Math.floor((cy - ext) * SS); y <= (cy + ext) * SS; y++) {
    for (let x = Math.floor((cx - ext) * SS); x <= (cx + ext) * SS; x++) {
      const u = (x / SS - cx) / size;
      const v = -(y / SS - cy) / size;
      const q = u * u + v * v - 1;
      if (q * q * q - u * u * v * v * v <= 0) blend(x, y, c, a);
    }
  }
}

function sparkle(cx: number, cy: number, r: number, c: RGB, a = 0.9): void {
  const k = r * 0.22;
  polygon(
    [[cx, cy - r], [cx + k, cy - k], [cx + r, cy], [cx + k, cy + k],
     [cx, cy + r], [cx - k, cy + k], [cx - r, cy], [cx - k, cy - k]],
    c, a,
  );
}

// deterministic pseudo-random for fur strokes / bokeh
let seed = 1234567;
function rnd(): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

const CREAM: RGB = [255, 238, 214];
const CREAM_D: RGB = [246, 214, 170];
const CARAMEL: RGB = [196, 124, 66];
const CARAMEL_D: RGB = [158, 92, 44];
const PINK: RGB = [255, 138, 171];
const PINK_D: RGB = [240, 96, 140];
const INK: RGB = [52, 36, 30];
const WHITE: RGB = [255, 252, 246];

background([196, 240, 216], [255, 240, 205], [255, 255, 244]);
for (let i = 0; i < 26; i++) {
  ellipse(rnd() * 1024, rnd() * 1024, 14 + rnd() * 46, 14 + rnd() * 46, WHITE, 0.16);
}
ellipse(512, 930, 360, 62, [120, 170, 130], 0.35);

// floppy ears behind the head
ellipse(238, 520, 128, 300, CARAMEL, 1, 0.32);
ellipse(786, 520, 128, 300, CARAMEL, 1, -0.32);
ellipse(258, 545, 76, 225, CARAMEL_D, 0.55, 0.32);
ellipse(766, 545, 76, 225, CARAMEL_D, 0.55, -0.32);

// head
ellipse(512, 520, 335, 315, CREAM);
ellipse(512, 585, 300, 255, [255, 244, 224], 0.8);
// caramel forehead patch over the left eye
ellipse(392, 330, 150, 118, CARAMEL, 0.92, -0.35);
ellipse(392, 330, 150, 118, CARAMEL, 0.35, -0.35);
// cheek fluff
for (const s of [-1, 1]) {
  for (let i = 0; i < 7; i++) {
    const ang = 0.5 + i * 0.22;
    capsule(
      512 + s * 292, 560 + i * 34,
      512 + s * (292 + 26 * Math.cos(ang)), 560 + i * 34 + 22 * Math.sin(ang),
      20, CREAM,
    );
  }
}
// top tuft
ellipse(512, 216, 86, 34, CREAM);
capsule(478, 214, 462, 168, 18, CREAM);
capsule(516, 208, 522, 158, 19, CREAM);
capsule(550, 216, 574, 176, 17, CREAM);

// muzzle
ellipse(512, 665, 185, 138, WHITE);
ellipse(512, 700, 150, 100, [255, 246, 232], 0.9);
// nose
ellipse(512, 612, 62, 44, INK);
ellipse(488, 596, 20, 12, WHITE, 0.75, -0.5);
// mouth + tongue
capsule(512, 652, 512, 690, 7, INK);
capsule(512, 690, 452, 716, 8, INK);
capsule(512, 690, 572, 716, 8, INK);
ellipse(512, 748, 52, 62, PINK);
ellipse(512, 742, 40, 50, [255, 165, 190]);
capsule(512, 706, 512, 786, 5, PINK_D, 0.7);

// big glossy eyes
for (const s of [-1, 1]) {
  const ex = 512 + s * 158;
  ellipse(ex, 478, 58, 74, INK);
  ellipse(ex, 492, 48, 60, [84, 52, 38]);
  ellipse(ex, 500, 34, 44, INK);
  ellipse(ex - 18, 448, 17, 22, WHITE);
  ellipse(ex + 16, 512, 9, 12, WHITE, 0.9);
  // lashes
  capsule(ex + s * 48, 430, ex + s * 82, 402, 8, INK);
  capsule(ex + s * 56, 462, ex + s * 94, 452, 8, INK);
  // soft raised brow, two segments for a gentle arc
  capsule(ex - 46, 386, ex - 6, 368, 9, CARAMEL_D, 0.8);
  capsule(ex - 6, 368, ex + 42, 380, 9, CARAMEL_D, 0.8);
}
// blush + freckles
ellipse(292, 648, 66, 38, PINK, 0.45, -0.2);
ellipse(732, 648, 66, 38, PINK, 0.45, 0.2);
for (const [fx, fy] of [[420, 650], [448, 668], [604, 650], [576, 668]] as [number, number][]) {
  ellipse(fx, fy, 6, 5, CARAMEL_D, 0.65);
}

// pink bow on the right ear
polygon([[742, 252], [852, 196], [858, 306]], PINK);
polygon([[742, 252], [640, 200], [632, 312]], PINK);
polygon([[742, 252], [852, 196], [858, 306]], PINK_D, 0.25);
ellipse(742, 252, 34, 34, PINK_D);
ellipse(730, 240, 12, 10, WHITE, 0.7);

// front paws at the bottom edge
for (const s of [-1, 1]) {
  const px = 512 + s * 205;
  capsule(px, 820, px, 930, 62, CREAM);
  ellipse(px, 936, 118, 82, CREAM);
  ellipse(px, 924, 92, 60, WHITE, 0.85);
  for (const t of [-42, 0, 42]) capsule(px + t, 880, px + t, 914, 6, CREAM_D);
  ellipse(px, 948, 34, 24, PINK, 0.8);
}

sparkle(140, 180, 30, WHITE);
sparkle(896, 150, 24, WHITE);
sparkle(872, 806, 28, [255, 214, 120]);
sparkle(128, 780, 22, [255, 214, 120]);
heart(150, 430, 26, PINK, 0.85);
heart(884, 470, 20, PINK, 0.8);

// ---- downsample + PNG encode ----
const out = new Uint8ClampedArray(W * W * 4);
for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    for (let ch = 0; ch < 4; ch++) {
      let sum = 0;
      for (let dy = 0; dy < SS; dy++)
        for (let dx = 0; dx < SS; dx++)
          sum += buf[((y * SS + dy) * S + x * SS + dx) * 4 + ch];
      out[o + ch] = sum / (SS * SS);
    }
  }
}

const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const raw = Buffer.alloc(W * (W * 4 + 1));
for (let y = 0; y < W; y++) {
  const row = y * (W * 4 + 1);
  raw[row] = 1; // Sub filter
  for (let x = 0; x < W * 4; x++) {
    const cur = out[y * W * 4 + x];
    const left = x >= 4 ? out[y * W * 4 + x - 4] : 0;
    raw[row + 1 + x] = (cur - left) & 0xff;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(W, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
