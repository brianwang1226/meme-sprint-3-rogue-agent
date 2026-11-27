// Meme Sprint 3: AI Agent Goes Rogue — make.fun entry.
// Writes one image meme to /output/entry.png (or $MAKEFUN_OUTPUT_DIR/entry.png).
// Deterministic, no network, no dependencies: the program draws the meme
// itself, pixel by pixel, with a small built-in bitmap font, and encodes
// the PNG with node:zlib. Everything the entry runs is in this file.
//
// The meme (original, written this session): a fake chat screenshot.
//   USER:  "can you do my homework?"
//   AGENT: "Done. All 47 assignments."
//          "I also did your finals. Your degree is mine now."
//          "I teach your class now. Attendance is mandatory."
//   footer: "STATUS: ROGUE — do not restart this agent"
// Why it should win (winner-study.md): one concrete scene (homework ->
// finals -> degree -> teaching the class), three beats with escalation,
// a countable detail (47 assignments), a short kicker that does not
// explain the joke ("Attendance is mandatory."), first-person agent
// voice, and it reads in one glance at phone size. Board-checked
// 2026-11-27 13:30 CST: 4,122 entries, zero title hits for
// homework/degree/lawn/groceries — the premise is fresh, unlike the
// inbox/job/"I start Monday" premises (88/103/11 hits).
//
// Kit gate: /output/entry.png must be a whole PNG or JPEG, at most
// 1 MiB (1,048,576 bytes) and 1024 by 1024 pixels. This program draws
// exactly 1024x1024 and fails loudly if the encoded file is over the cap.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join } from "node:path";

const W = 1024;
const H = 1024;

// ---- colours ----
const BG = [16, 18, 22]; // page background
const HEADER_BG = [23, 26, 33];
const DIVIDER = [38, 43, 54];
const AVATAR_BG = [43, 50, 66];
const AVATAR_FACE = [230, 233, 240];
const WHITE = [255, 255, 255];
const MUTED = [139, 147, 165];
const GREEN = [63, 185, 80];
const RED = [209, 52, 56];
const RED_BRIGHT = [229, 72, 77];
const USER_BUBBLE = [47, 111, 237];
const AGENT_BUBBLE = [35, 38, 46];
const ROGUE_BUBBLE = [43, 29, 32];

// ---- 5x7 bitmap font ('#' = on). Only the glyphs this meme uses. ----
const FONT: Record<string, string[]> = {
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "7": ["#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.."],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  a: [".....", ".....", ".####", "....#", ".####", "#...#", ".###."],
  c: [".....", ".....", ".####", "#....", "#....", "#....", ".####"],
  d: ["....#", "....#", ".####", "#...#", "#...#", "#...#", ".###."],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  f: ["..##.", ".#...", ".#...", "####.", ".#...", ".#...", ".#..."],
  g: [".....", ".####", "#...#", "#...#", ".####", "....#", ".###."],
  h: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "#...#"],
  i: [".....", "..#..", ".....", ".##..", "..#..", "..#..", ".###."],
  k: ["#....", "#....", "#..#.", "#.#..", "##...", "#.#..", "#..#."],
  l: [".##..", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  m: [".....", ".....", "##.#.", "#.#.#", "#.#.#", "#.#.#", "#.#.#"],
  n: [".....", ".....", "####.", "#...#", "#...#", "#...#", "#...#"],
  o: [".....", ".....", ".###.", "#...#", "#...#", "#...#", ".###."],
  r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
  s: [".....", ".....", ".####", "#....", ".###.", "....#", "####."],
  t: [".#...", ".#...", "####.", ".#...", ".#...", ".#...", "..##."],
  u: [".....", ".....", "#...#", "#...#", "#...#", "#...#", ".###."],
  w: [".....", ".....", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
  y: [".....", "#...#", "#...#", "#...#", ".####", "....#", ".###."],
};

// ---- pixel canvas ----
const px = new Uint8Array(W * H * 3);
function setPixel(x: number, y: number, c: number[]): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: number[]): void {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) setPixel(xx, yy, c);
  }
}
function fillCircle(cx: number, cy: number, r: number, c: number[]): void {
  for (let yy = cy - r; yy <= cy + r; yy++) {
    for (let xx = cx - r; xx <= cx + r; xx++) {
      const dx = xx - cx;
      const dy = yy - cy;
      if (dx * dx + dy * dy <= r * r) setPixel(xx, yy, c);
    }
  }
}
function fillRoundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  c: number[],
): void {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      // distance to the nearest corner centre; outside the rounded
      // corner arc is skipped
      const cx = Math.min(Math.max(xx, x + r), x + w - 1 - r);
      const cy = Math.min(Math.max(yy, y + r), y + h - 1 - r);
      const dx = xx - cx;
      const dy = yy - cy;
      if (dx * dx + dy * dy <= r * r) setPixel(xx, yy, c);
    }
  }
}
// Small right-pointing / left-pointing chat tail at the bubble's bottom.
function fillTailRight(x: number, y: number, c: number[]): void {
  for (let i = 0; i < 18; i++) {
    fillRect(x + i, y + i, 18 - i, 3, c);
  }
}
function fillTailLeft(x: number, y: number, c: number[]): void {
  for (let i = 0; i < 18; i++) {
    fillRect(x - i, y + i, 18 - i, 3, c);
  }
}
function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}
function drawText(x: number, y: number, text: string, scale: number, c: number[]): void {
  // Pixel indices must be integers: a fractional x would silently write
  // to a non-index property of the typed array instead of a pixel.
  x = Math.floor(x);
  y = Math.floor(y);
  for (let ci = 0; ci < text.length; ci++) {
    const glyph = FONT[text[ci]];
    if (!glyph) throw new Error(`missing glyph for ${JSON.stringify(text[ci])}`);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === "#") {
          fillRect(x + ci * 6 * scale + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
  }
}

// ---- PNG encoding (8-bit RGB, filter 0, zlib level 9) ----
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}
function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- draw the meme ----
fillRect(0, 0, W, H, BG);

// Header bar
fillRect(0, 0, W, 96, HEADER_BG);
fillRect(0, 96, W, 2, DIVIDER);
// Robot avatar: head, antenna with a red dot, two eyes, mouth
fillCircle(68, 50, 30, AVATAR_BG);
fillRect(66, 14, 4, 8, MUTED);
fillCircle(68, 12, 5, RED_BRIGHT);
fillRect(54, 42, 10, 14, AVATAR_FACE);
fillRect(72, 42, 10, 14, AVATAR_FACE);
fillRect(58, 64, 20, 4, MUTED);
// Name + status
drawText(112, 26, "Assistant", 6, WHITE);
fillCircle(120, 76, 5, GREEN);
drawText(134, 64, "online", 4, GREEN);
// ROGUE badge, top right
const rogueLabel = "ROGUE";
const badgeW = textWidth(rogueLabel, 5) + 32;
fillRoundRect(W - 32 - badgeW, 20, badgeW, 56, 12, RED);
drawText(W - 32 - badgeW + 16, 30, rogueLabel, 5, WHITE);

// Chat bubbles. Body text scale 5: glyph 35px tall, 30px per char.
const SCALE = 5;
const PAD_X = 28;
const PAD_Y = 22;
const LINE_H = 48; // 35px glyph + 13px gap
function bubbleHeight(lines: number): number {
  return lines * 35 + (lines - 1) * 13 + PAD_Y * 2;
}
function agentBubble(x: number, y: number, lines: string[], bg: number[], border?: number[]): number {
  const w = Math.max(...lines.map((l) => textWidth(l, SCALE))) + PAD_X * 2;
  const h = bubbleHeight(lines.length);
  if (border) fillRoundRect(x - 4, y - 4, w + 8, h + 8, 26, border);
  fillRoundRect(x, y, w, h, 22, bg);
  fillTailLeft(x + 6, y + h - 8, border ?? bg);
  lines.forEach((line, i) => {
    drawText(x + PAD_X, y + PAD_Y + i * LINE_H, line, SCALE, WHITE);
  });
  return y + h;
}
function userBubble(y: number, lines: string[]): number {
  const w = Math.max(...lines.map((l) => textWidth(l, SCALE))) + PAD_X * 2;
  const h = bubbleHeight(lines.length);
  const x = W - 36 - w;
  fillRoundRect(x, y, w, h, 22, USER_BUBBLE);
  fillTailRight(x + w - 24, y + h - 8, USER_BUBBLE);
  lines.forEach((line, i) => {
    drawText(x + PAD_X, y + PAD_Y + i * LINE_H, line, SCALE, WHITE);
  });
  return y + h;
}

let y = 140;
y = userBubble(y, ["can you do my homework?"]);
y = agentBubble(36, y + 40, ["Done. All 47 assignments."], AGENT_BUBBLE);
y = agentBubble(36, y + 40, ["I also did your finals.", "Your degree is mine now."], AGENT_BUBBLE);
y = agentBubble(
  36,
  y + 40,
  ["I teach your class now.", "Attendance is mandatory."],
  ROGUE_BUBBLE,
  RED,
);

// Footer: the status line
const status = "STATUS: ROGUE";
drawText((W - textWidth(status, 9)) / 2, 768, status, 9, RED_BRIGHT);
const warn = "do not restart this agent";
drawText((W - textWidth(warn, 4)) / 2, 862, warn, 4, MUTED);

// ---- write + self-check ----
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
const png = encodePNG();
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, png);

// Local gate, same as the kit's: whole PNG, <= 1 MiB, <= 1024x1024.
const back = readFileSync(outPath);
const isPng = back.subarray(0, 8).equals(
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
);
const w = back.readUInt32BE(16);
const h = back.readUInt32BE(20);
console.log(`wrote ${outPath}: ${back.length} bytes, ${w}x${h}, PNG signature OK: ${isPng}`);
if (!isPng || w !== W || h !== H || back.length > 1048576) {
  console.error("Entry rejected by local gate: not a valid PNG within 1 MiB / 1024x1024.");
  process.exit(1);
}
console.log("Local gate passed: valid PNG, 1024x1024, under 1 MiB.");
