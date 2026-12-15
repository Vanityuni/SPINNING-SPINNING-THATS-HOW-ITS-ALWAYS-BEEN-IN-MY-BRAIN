import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// ---------------- PNG Decode / Encode ----------------
function decodePng(file) {
  const buf = fs.readFileSync(file);
  let pos = 8, w = 0, h = 0, bitDepth = 8, colorType = 0, palette = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = Math.ceil((w * bitDepth * channels) / 8);
  const out = Buffer.alloc(w * h * 4);
  const recon = Buffer.alloc(stride * h);
  let src = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[src++];
    const rowStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[src++];
      const a = x >= channels ? recon[rowStart + x - channels] : 0;
      const b = y > 0 ? recon[rowStart - stride + x] : 0;
      const c = x >= channels && y > 0 ? recon[rowStart - stride + x - channels] : 0;
      let res = val;
      if (filter === 1) res = (val + a) & 255;
      else if (filter === 2) res = (val + b) & 255;
      else if (filter === 3) res = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        res = (val + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      recon[rowStart + x] = res;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (colorType === 6) {
        const s = y * stride + x * 4;
        out[idx] = recon[s]; out[idx + 1] = recon[s + 1]; out[idx + 2] = recon[s + 2]; out[idx + 3] = recon[s + 3];
      } else if (colorType === 2) {
        const s = y * stride + x * 3;
        out[idx] = recon[s]; out[idx + 1] = recon[s + 1]; out[idx + 2] = recon[s + 2]; out[idx + 3] = 255;
      } else if (colorType === 3) {
        const pIdx = recon[y * stride + x] * 3;
        out[idx] = palette[pIdx]; out[idx + 1] = palette[pIdx + 1]; out[idx + 2] = palette[pIdx + 2]; out[idx + 3] = 255;
      }
    }
  }
  return { w, h, data: out };
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function encodePng(w, h, rgba) {
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------- Frame Extraction & Border Flood Keying ----------------
function colorDist(r, g, b, bg) {
  return Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
}

function isBgCandidate(r, g, b, bg, tol, stripGreen) {
  if (stripGreen && (g - Math.max(r, b)) > 26 && g > 120) return true;
  return colorDist(r, g, b, bg) <= tol;
}

function segmentFramesInBand(png, x0, x1, y0, y1, bg, tol, opts = {}) {
  const { stripGreen = false, minGap = 2, minW = 8, maxFrames = 10, padX = 0, valleySplit = false } = opts;
  const colCounts = [];
  for (let x = x0; x <= Math.min(x1, png.w - 1); x++) {
    let fgCount = 0;
    for (let y = y0; y <= Math.min(y1, png.h - 1); y++) {
      const i = (y * png.w + x) * 4;
      const r = png.data[i], g = png.data[i + 1], b = png.data[i + 2];
      if (!isBgCandidate(r, g, b, bg, tol, stripGreen)) fgCount++;
    }
    colCounts.push(fgCount);
  }

  if (valleySplit) {
    const h = y1 - y0 + 1;
    const valleyThresh = Math.max(2, Math.floor(h * 0.38));
    const cuts = [];
    let lastCut = -10;
    for (let i = 0; i < colCounts.length; i++) {
      const c = colCounts[i];
      if (c === 0) {
        cuts.push(i);
        lastCut = i;
      } else if (
        i > 1 && i < colCounts.length - 1 &&
        c <= valleyThresh &&
        c <= colCounts[i - 1] && c <= colCounts[i + 1] &&
        (colCounts[i - 1] > c || colCounts[i + 1] > c) &&
        i - lastCut >= 5
      ) {
        cuts.push(i);
        lastCut = i;
      }
    }
    const isCut = new Uint8Array(colCounts.length);
    for (const c of cuts) isCut[c] = 1;
    const boxes = [];
    let start = -1;
    for (let i = 0; i < colCounts.length; i++) {
      if (!isCut[i] && colCounts[i] > 0) {
        if (start < 0) start = i;
      } else if (start >= 0) {
        const bx0 = x0 + start;
        const bx1 = x0 + i - 1;
        if (bx1 - bx0 + 1 >= minW) boxes.push([bx0, y0, bx1, y1]);
        start = -1;
      }
    }
    if (start >= 0) {
      const bx0 = x0 + start;
      const bx1 = x0 + colCounts.length - 1;
      if (bx1 - bx0 + 1 >= minW) boxes.push([bx0, y0, bx1, y1]);
    }
    return boxes.slice(0, maxFrames);
  }

  const boxes = [];
  let s = -1, gap = 0;
  for (let i = 0; i < colCounts.length; i++) {
    if (colCounts[i] > 0) {
      if (s < 0) s = i;
      gap = 0;
    } else if (s >= 0) {
      gap++;
      if (gap >= minGap) {
        const bx0 = Math.max(0, x0 + s - padX);
        const bx1 = Math.min(png.w - 1, x0 + i - gap + padX);
        if (bx1 - bx0 + 1 >= minW) boxes.push([bx0, y0, bx1, y1]);
        s = -1; gap = 0;
      }
    }
  }
  if (s >= 0) {
    const bx0 = Math.max(0, x0 + s - padX);
    const bx1 = Math.min(png.w - 1, x0 + colCounts.length - 1 + padX);
    if (bx1 - bx0 + 1 >= minW) boxes.push([bx0, y0, bx1, y1]);
  }
  return boxes.slice(0, maxFrames);
}

function extractCleanFrame(png, box, bg, tol, stripGreen = false, erodeHalo = true) {
  const [x0, y0, x1, y1] = box;
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const pw = cw + 2;
  const ph = ch + 2;
  const buf = Buffer.alloc(pw * ph * 4);
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const di = (y * pw + x) * 4;
      if (x === 0 || y === 0 || x === pw - 1 || y === ph - 1) {
        buf[di] = bg[0]; buf[di + 1] = bg[1]; buf[di + 2] = bg[2]; buf[di + 3] = 255;
      } else {
        const sx = x0 + (x - 1);
        const sy = y0 + (y - 1);
        const si = (sy * png.w + sx) * 4;
        buf[di] = png.data[si]; buf[di + 1] = png.data[si + 1]; buf[di + 2] = png.data[si + 2]; buf[di + 3] = png.data[si + 3];
      }
    }
  }

  // Exterior border flood fill
  const visited = new Uint8Array(pw * ph);
  const queue = new Int32Array(pw * ph);
  let head = 0, tail = 0;
  queue[tail++] = 0;
  visited[0] = 1;

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % pw;
    const cy = (cur - cx) / pw;
    const di = cur * 4;
    buf[di + 3] = 0;

    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx < pw - 1 ? cur + 1 : -1,
      cy > 0 ? cur - pw : -1,
      cy < ph - 1 ? cur + pw : -1,
    ];
    for (const n of neighbors) {
      if (n < 0 || visited[n]) continue;
      const ni = n * 4;
      const r = buf[ni], g = buf[ni + 1], b = buf[ni + 2], a = buf[ni + 3];
      if (a < 10 || isBgCandidate(r, g, b, bg, tol, stripGreen)) {
        visited[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  if (stripGreen) {
    for (let i = 0; i < pw * ph; i++) {
      const di = i * 4;
      if (buf[di + 3] > 0 && (buf[di + 1] - Math.max(buf[di], buf[di + 2])) > 26 && buf[di + 1] > 120) {
        buf[di + 3] = 0;
      }
    }
  }

  if (erodeHalo && (bg[0] !== 255 || bg[1] !== 255 || bg[2] !== 255)) {
    for (let i = 0; i < pw * ph; i++) {
      const di = i * 4;
      if (buf[di + 3] > 0 && colorDist(buf[di], buf[di + 1], buf[di + 2], bg) <= Math.round(tol * 0.7)) {
        buf[di + 3] = 0;
      }
    }
  }

  if (erodeHalo) {
    const alphaCopy = new Uint8Array(pw * ph);
    for (let i = 0; i < pw * ph; i++) alphaCopy[i] = buf[i * 4 + 3];
    for (let y = 1; y < ph - 1; y++) {
      for (let x = 1; x < pw - 1; x++) {
        const idx = y * pw + x;
        if (alphaCopy[idx] === 0) continue;
        const touchesTrans =
          alphaCopy[idx - 1] === 0 || alphaCopy[idx + 1] === 0 ||
          alphaCopy[idx - pw] === 0 || alphaCopy[idx + pw] === 0;
        if (!touchesTrans) continue;
        const di = idx * 4;
        if (colorDist(buf[di], buf[di + 1], buf[di + 2], bg) <= tol + 18) {
          buf[di + 3] = 0;
        }
      }
    }
  }

  // Tightly crop non-transparent pixels
  let minX = pw, minY = ph, maxX = -1, maxY = -1;
  for (let y = 1; y < ph - 1; y++) {
    for (let x = 1; x < pw - 1; x++) {
      if (buf[(y * pw + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const fw = maxX - minX + 1;
  const fh = maxY - minY + 1;
  const out = Buffer.alloc(fw * fh * 4);
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const si = ((minY + y) * pw + (minX + x)) * 4;
      const di = (y * fw + x) * 4;
      out[di] = buf[si]; out[di + 1] = buf[si + 1]; out[di + 2] = buf[si + 2]; out[di + 3] = buf[si + 3];
    }
  }
  return { w: fw, h: fh, data: out };
}

function applyHyperPalette(fr) {
  const { w, h, data } = fr;
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    if (out[idx + 3] === 0) continue;
    const r = out[idx], g = out[idx + 1], b = out[idx + 2];
    // Preserve shoes (strong red r > g + 45 && r > b + 45) & skin tones & dark outlines
    const isGoldOrYellow = r > 140 && g > 110 && b < Math.min(r, g) - 32 && (r - g) < 85;
    const isBrightAura = r > 205 && g > 185 && b < 170;
    const isWarmOrange = r > 155 && g > 65 && g <= 145 && b < 75 && (r - g) < 115;
    if (isGoldOrYellow || isBrightAura) {
      const lum = Math.min(255, Math.round(0.35 * r + 0.55 * g + 0.1 * b));
      // Prismatic silver-ice-cyan Hyper Sonic palette
      out[idx] = Math.min(255, Math.round(lum * 0.78 + 52));
      out[idx + 1] = Math.min(255, Math.round(lum * 0.94 + 28));
      out[idx + 2] = Math.min(255, Math.round(lum * 0.92 + 56));
    } else if (isWarmOrange) {
      // Shaded hyper teal-violet accents instead of orange shading
      const lum = Math.round(0.4 * r + 0.5 * g + 0.1 * b);
      out[idx] = Math.min(255, Math.round(lum * 0.62 + 24));
      out[idx + 1] = Math.min(255, Math.round(lum * 0.85 + 34));
      out[idx + 2] = Math.min(255, Math.round(lum * 0.95 + 68));
    }
  }
  return { w, h, data: out };
}

// ---------------- Fighter & Form Specs ----------------
// Row entries can specify { src, bg, tol } override for hybrid forms (like Goku SSJ)!
const FIGHTER_SPECS = {
  sonic: {
    base: {
      src: 'public/assets/aistudio/image_69fd5bda.png',
      bg: [255, 255, 255],
      tol: 48,
      stripGreen: false,
      erodeHalo: true,
      displayHeight: 54,
      rows: {
        idle:     { x0: 0, x1: 390, y0: 22, y1: 57, minGap: 2, maxFrames: 5 },
        run:      { x0: 405, x1: 706, y0: 427, y1: 459, minGap: 1, maxFrames: 8 },
        jump:     { x0: 0, x1: 390, y0: 819, y1: 860, minGap: 2, maxFrames: 5 },
        punch:    { x0: 0, x1: 390, y0: 508, y1: 541, minGap: 2, maxFrames: 6 },
        kick:     { x0: 405, x1: 706, y0: 504, y1: 537, minGap: 2, maxFrames: 5 },
        launcher: { x0: 0, x1: 390, y0: 585, y1: 632, minGap: 2, maxFrames: 5 },
        spin:     { x0: 0, x1: 390, y0: 819, y1: 860, minGap: 2, maxFrames: 7 },
        blast:    { x0: 405, x1: 706, y0: 711, y1: 745, minGap: 2, maxFrames: 4 },
        block:    { x0: 0, x1: 220, y0: 158, y1: 196, minGap: 2, maxFrames: 3 },
        hurt:     { x0: 405, x1: 706, y0: 816, y1: 851, minGap: 2, maxFrames: 5 },
        burst:    { x0: 0, x1: 390, y0: 819, y1: 860, minGap: 2, maxFrames: 4 },
      },
    },
    super: {
      // Upgraded full-res Super Sonic spritesheet!
      src: 'public/assets/aistudio/image_d1267982.png',
      bg: [255, 255, 255],
      tol: 44,
      stripGreen: false,
      erodeHalo: true,
      displayHeight: 56,
      rows: {
        idle:     { x0: 52, x1: 375, y0: 28, y1: 72, minGap: 2, maxFrames: 8, minH: 22 },
        run:      { x0: 15, x1: 685, y0: 363, y1: 405, minGap: 2, maxFrames: 8, minH: 22 },
        jump:     { x0: 66, x1: 545, y0: 2033, y1: 2082, minGap: 2, maxFrames: 8, minH: 22 },
        punch:    { x0: 62, x1: 720, y0: 650, y1: 702, minGap: 2, maxFrames: 8, minH: 22 },
        kick:     { x0: 14, x1: 520, y0: 750, y1: 792, minGap: 2, maxFrames: 7, minH: 22 },
        launcher: { x0: 550, x1: 925, y0: 888, y1: 943, minGap: 2, maxFrames: 6, minH: 22 },
        spin:     { x0: 12, x1: 555, y0: 1366, y1: 1403, minGap: 2, maxFrames: 8, minH: 18 },
        blast:    { x0: 575, x1: 910, y0: 1038, y1: 1082, minGap: 2, maxFrames: 6, minH: 22 },
        block:    { x0: 78, x1: 545, y0: 1974, y1: 2015, minGap: 2, maxFrames: 5, minH: 22 },
        hurt:     { x0: 88, x1: 485, y0: 2198, y1: 2239, minGap: 2, maxFrames: 6, minH: 20 },
        burst:    { x0: 212, x1: 440, y0: 552, y1: 608, minGap: 2, maxFrames: 5, minH: 24 },
      },
    },
    werehog: {
      src: 'public/assets/aistudio/image_de4b9bbc.png',
      bg: [255, 255, 255],
      tol: 48,
      stripGreen: true,
      erodeHalo: true,
      displayHeight: 62,
      rows: {
        idle:     { x0: 0, x1: 520, y0: 10, y1: 41, minGap: 2, maxFrames: 8 },
        run:      { x0: 0, x1: 520, y0: 171, y1: 205, minGap: 2, maxFrames: 8 },
        jump:     { x0: 0, x1: 520, y0: 952, y1: 986, minGap: 2, maxFrames: 4 },
        punch:    { x0: 0, x1: 520, y0: 294, y1: 325, minGap: 2, maxFrames: 8 },
        kick:     { x0: 0, x1: 500, y0: 1266, y1: 1314, minGap: 2, maxFrames: 5 },
        launcher: { x0: 0, x1: 500, y0: 1266, y1: 1314, minGap: 2, maxFrames: 5 },
        spin:     { x0: 0, x1: 520, y0: 952, y1: 986, minGap: 2, maxFrames: 5 },
        blast:    { x0: 0, x1: 650, y0: 1365, y1: 1412, minGap: 2, maxFrames: 6 },
        block:    { x0: 0, x1: 200, y0: 10, y1: 41, minGap: 2, maxFrames: 3 },
        hurt:     { x0: 0, x1: 520, y0: 215, y1: 243, minGap: 2, maxFrames: 6 },
        burst:    { x0: 0, x1: 520, y0: 952, y1: 986, minGap: 2, maxFrames: 4 },
      },
    },
    hyper: {
      src: 'public/assets/aistudio/image_d1267982.png',
      bg: [255, 255, 255],
      tol: 44,
      stripGreen: false,
      erodeHalo: true,
      recolorMode: 'hyper',
      baseHeight: 41,
      displayHeight: 58,
      rows: {
        idle:     { x0: 62, x1: 342, y0: 2102, y1: 2145, minGap: 2, maxFrames: 7, minW: 16, minH: 24 },
        run:      { x0: 410, x1: 840, y0: 408, y1: 455, minGap: 2, maxFrames: 7, minW: 20, minH: 22 },
        jump:     { x0: 66, x1: 545, y0: 2033, y1: 2082, minGap: 2, maxFrames: 7, minW: 16, minH: 22 },
        punch:    { x0: 12, x1: 525, y0: 705, y1: 748, minGap: 2, maxFrames: 8, minW: 16, minH: 22 },
        kick:     { x0: 14, x1: 520, y0: 750, y1: 792, minGap: 2, maxFrames: 7, minW: 16, minH: 22 },
        launcher: { x0: 550, x1: 925, y0: 888, y1: 943, minGap: 2, maxFrames: 6, minW: 16, minH: 22 },
        spin:     { x0: 12, x1: 555, y0: 1366, y1: 1403, minGap: 2, maxFrames: 8, minW: 16, minH: 18 },
        blast:    { x0: 575, x1: 910, y0: 1038, y1: 1082, minGap: 2, maxFrames: 6, minW: 16, minH: 22 },
        block:    { x0: 78, x1: 545, y0: 1974, y1: 2015, minGap: 2, maxFrames: 5, minW: 16, minH: 22 },
        hurt:     { x0: 88, x1: 485, y0: 2198, y1: 2239, minGap: 2, maxFrames: 6, minW: 16, minH: 20 },
        burst:    { x0: 402, x1: 584, y0: 2759, y1: 2796, minGap: 2, maxFrames: 6, minW: 16, minH: 24, skipRecolor: true },
      },
    },
  },
  goku: {
    base: {
      src: 'public/assets/aistudio/image_71b944c8.png',
      bg: [56, 53, 85],
      tol: 36,
      stripGreen: false,
      erodeHalo: true,
      baseHeight: 45,
      displayHeight: 62,
      rows: {
        idle:     { x0: 54, x1: 235, y0: 118, y1: 166, minGap: 3, maxFrames: 5, minW: 14, minH: 28 },
        run:      { x0: 52, x1: 278, y0: 185, y1: 236, minGap: 3, maxFrames: 5, minW: 14, minH: 24 },
        jump:     { x0: 138, x1: 315, y0: 256, y1: 306, minGap: 3, maxFrames: 4, minW: 14, minH: 24 },
        punch:    { x0: 52, x1: 410, y0: 325, y1: 376, minGap: 3, maxFrames: 7, minW: 14, minH: 24 },
        kick:     { x0: 52, x1: 475, y0: 412, y1: 465, minGap: 3, maxFrames: 7, minW: 14, minH: 24 },
        launcher: { x0: 660, x1: 830, y0: 410, y1: 465, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        spin:     { x0: 52, x1: 680, y0: 482, y1: 544, minGap: 3, maxFrames: 6, minW: 16, minH: 24 },
        blast:    { x0: 52, x1: 345, y0: 930, y1: 982, minGap: 3, maxFrames: 6, minW: 14, minH: 24 },
        block:    { x0: 420, x1: 575, y0: 256, y1: 306, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        hurt:     { x0: 52, x1: 388, y0: 580, y1: 635, minGap: 3, maxFrames: 6, minW: 14, minH: 18 },
        burst:    { x0: 175, x1: 445, y0: 676, y1: 750, minGap: 3, maxFrames: 3, minW: 20, minH: 30 },
      },
    },
    kaioken: {
      src: 'public/assets/aistudio/image_71b944c8.png',
      bg: [56, 53, 85],
      tol: 36,
      stripGreen: false,
      erodeHalo: true,
      baseHeight: 45,
      displayHeight: 62,
      rows: {
        idle:     { x0: 50, x1: 152, y0: 1142, y1: 1208, minGap: 3, maxFrames: 2, minW: 14, minH: 24 },
        run:      { x0: 98, x1: 200, y0: 1142, y1: 1208, minGap: 3, maxFrames: 2, minW: 14, minH: 24 },
        jump:     { x0: 538, x1: 685, y0: 1142, y1: 1208, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        punch:    { x0: 156, x1: 438, y0: 1142, y1: 1208, minGap: 3, maxFrames: 5, minW: 14, minH: 24 },
        kick:     { x0: 438, x1: 582, y0: 1142, y1: 1208, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        launcher: { x0: 538, x1: 685, y0: 1142, y1: 1208, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        spin:     { x0: 245, x1: 445, y0: 1018, y1: 1094, minGap: 3, maxFrames: 3, minW: 20, minH: 30 },
        blast:    { x0: 640, x1: 760, y0: 1142, y1: 1208, minGap: 3, maxFrames: 2, minW: 14, minH: 24 },
        block:    { x0: 50, x1: 145, y0: 816, y1: 902, minGap: 3, maxFrames: 2, minW: 14, minH: 24 },
        hurt:     { x0: 52, x1: 388, y0: 580, y1: 635, minGap: 3, maxFrames: 6, minW: 14, minH: 18 },
        burst:    { x0: 168, x1: 455, y0: 816, y1: 902, minGap: 3, maxFrames: 3, minW: 20, minH: 30 },
      },
    },
    ssj: {
      src: 'public/assets/aistudio/image_57369b5d.png',
      bg: [77, 21, 34],
      tol: 36,
      stripGreen: false,
      erodeHalo: true,
      baseHeight: 46,
      displayHeight: 62,
      rows: {
        idle:     { x0: 20, x1: 150, y0: 176, y1: 234, minGap: 1, maxFrames: 4, minW: 14, minH: 24 },
        run:      { x0: 545, x1: 775, y0: 168, y1: 236, minGap: 3, maxFrames: 4, minW: 14, minH: 24 },
        jump:     { x0: 388, x1: 468, y0: 2895, y1: 2948, minGap: 3, maxFrames: 2, minW: 14, minH: 24 },
        punch:    { x0: 20, x1: 372, y0: 2895, y1: 2948, minGap: 3, maxFrames: 8, minW: 14, minH: 24 },
        kick:     { x0: 212, x1: 468, y0: 2895, y1: 2948, minGap: 3, maxFrames: 6, minW: 14, minH: 24 },
        launcher: { x0: 388, x1: 468, y0: 2895, y1: 2948, minGap: 3, maxFrames: 2, minW: 14, minH: 24 },
        spin:     { x0: 215, x1: 485, y0: 162, y1: 240, minGap: 3, maxFrames: 3, minW: 20, minH: 30 },
        blast:    { x0: 74, x1: 355, y0: 3045, y1: 3110, minGap: 3, maxFrames: 6, minW: 14, minH: 24 },
        block:    { x0: 545, x1: 775, y0: 168, y1: 236, minGap: 3, maxFrames: 4, minW: 14, minH: 24 },
        hurt:     { x0: 775, x1: 895, y0: 168, y1: 236, minGap: 3, maxFrames: 3, minW: 18, minH: 24 },
        burst:    { x0: 215, x1: 485, y0: 162, y1: 240, minGap: 3, maxFrames: 3, minW: 20, minH: 30 },
      },
    },
    ssjg: {
      src: 'public/assets/aistudio/image_57369b5d.png',
      bg: [77, 21, 34],
      tol: 36,
      stripGreen: false,
      erodeHalo: true,
      baseHeight: 48,
      displayHeight: 62,
      rows: {
        idle:     { x0: 160, x1: 278, y0: 558, y1: 616, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        run:      { x0: 25, x1: 195, y0: 680, y1: 740, minGap: 3, maxFrames: 4, minW: 14, minH: 20 },
        jump:     { x0: 255, x1: 435, y0: 668, y1: 740, minGap: 3, maxFrames: 4, minW: 14, minH: 24 },
        punch:    { x0: 20, x1: 340, y0: 802, y1: 862, minGap: 3, maxFrames: 6, minW: 14, minH: 24 },
        kick:     { x0: 448, x1: 685, y0: 885, y1: 940, minGap: 3, maxFrames: 5, minW: 14, minH: 24 },
        launcher: { x0: 495, x1: 880, y0: 1445, y1: 1518, minGap: 3, maxFrames: 7, minW: 14, minH: 24 },
        spin:     { x0: 20, x1: 460, y0: 1152, y1: 1235, minGap: 3, maxFrames: 5, minW: 20, minH: 30 },
        blast:    { x0: 25, x1: 280, y0: 1938, y1: 2010, minGap: 3, maxFrames: 5, minW: 14, minH: 24 },
        block:    { x0: 710, x1: 910, y0: 558, y1: 616, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        hurt:     { x0: 25, x1: 660, y0: 1052, y1: 1112, minGap: 3, maxFrames: 8, minW: 14, minH: 18 },
        burst:    { x0: 135, x1: 500, y0: 1272, y1: 1388, minGap: 3, maxFrames: 3, minW: 26, minH: 34 },
      },
    },
    ssb: {
      src: 'public/assets/aistudio/image_2bf68e13.png',
      bg: [0, 42, 108],
      tol: 38,
      stripGreen: false,
      erodeHalo: true,
      baseHeight: 50,
      displayHeight: 62,
      rows: {
        idle:     { x0: 16, x1: 128, y0: 345, y1: 412, minGap: 3, maxFrames: 3, minW: 14, minH: 24 },
        run:      { x0: 14, x1: 245, y0: 725, y1: 792, minGap: 3, maxFrames: 4, minW: 14, minH: 24 },
        jump:     { x0: 355, x1: 595, y0: 342, y1: 412, minGap: 3, maxFrames: 4, minW: 14, minH: 24 },
        punch:    { x0: 12, x1: 315, y0: 425, y1: 488, minGap: 3, maxFrames: 6, minW: 14, minH: 24 },
        kick:     { x0: 315, x1: 650, y0: 425, y1: 488, minGap: 3, maxFrames: 6, minW: 14, minH: 24 },
        launcher: { x0: 695, x1: 985, y0: 500, y1: 565, minGap: 3, maxFrames: 5, minW: 14, minH: 24 },
        spin:     { x0: 165, x1: 720, y0: 798, y1: 892, minGap: 3, maxFrames: 5, minW: 20, minH: 30 },
        blast:    { x0: 415, x1: 970, y0: 1595, y1: 1656, minGap: 3, maxFrames: 8, minW: 14, minH: 24 },
        block:    { x0: 620, x1: 870, y0: 345, y1: 412, minGap: 3, maxFrames: 4, minW: 14, minH: 24 },
        hurt:     { x0: 12, x1: 58, y0: 798, y1: 865, minGap: 3, maxFrames: 1, minW: 14, minH: 20 },
        burst:    { x0: 50, x1: 580, y0: 915, y1: 1022, minGap: 3, maxFrames: 5, minW: 26, minH: 34 },
      },
    },
  },
};

const pngCache = new Map();
function loadCachedPng(src) {
  if (!pngCache.has(src)) pngCache.set(src, decodePng(src));
  return pngCache.get(src);
}

const manifest = {};
const previewRows = [];

for (const [charId, forms] of Object.entries(FIGHTER_SPECS)) {
  manifest[charId] = { forms: {} };

  for (const [formId, spec] of Object.entries(forms)) {
    let maxRowW = 0;
    let totalH = 0;
    const rowMeta = [];

    for (const [animName, r] of Object.entries(spec.rows)) {
      const srcPath = r.src || spec.src;
      const bg = r.bg || spec.bg;
      const tol = r.tol ?? spec.tol;
      const srcPng = loadCachedPng(srcPath);
      const minW = r.minW ?? 8;
      const minH = r.minH ?? 8;

      const boxes = segmentFramesInBand(srcPng, r.x0, r.x1, r.y0, r.y1, bg, tol, {
        stripGreen: spec.stripGreen,
        minGap: r.minGap ?? 2,
        minW,
        maxFrames: r.maxFrames ?? 8,
        valleySplit: Boolean(spec.valleySplit),
      });

      const frames = [];
      for (const b of boxes) {
        let fr = extractCleanFrame(srcPng, b, bg, tol, spec.stripGreen, spec.erodeHalo);
        if (fr && fr.w >= minW && fr.h >= minH) {
          if (spec.recolorMode === 'hyper' && !r.skipRecolor) fr = applyHyperPalette(fr);
          frames.push(fr);
        }
      }

      let rw = 2;
      let rh = 0;
      for (const fr of frames) {
        rw += fr.w + 2;
        if (fr.h > rh) rh = fr.h;
      }
      if (rw > maxRowW) maxRowW = rw;
      rowMeta.push({ animName, frames, rh: Math.max(8, rh) });
      totalH += Math.max(8, rh) + 2;
    }

    const sheetW = Math.max(16, maxRowW);
    const sheetH = Math.max(16, totalH + 2);
    const sheetBuf = Buffer.alloc(sheetW * sheetH * 4);
    const animations = {};
    let curY = 2;

    for (const rm of rowMeta) {
      let curX = 2;
      const list = [];
      for (const fr of rm.frames) {
        const dstY = curY + (rm.rh - fr.h);
        for (let y = 0; y < fr.h; y++) {
          for (let x = 0; x < fr.w; x++) {
            const si = (y * fr.w + x) * 4;
            const di = ((dstY + y) * sheetW + (curX + x)) * 4;
            sheetBuf[di] = fr.data[si];
            sheetBuf[di + 1] = fr.data[si + 1];
            sheetBuf[di + 2] = fr.data[si + 2];
            sheetBuf[di + 3] = fr.data[si + 3];
          }
        }
        list.push({ x: curX, y: curY, w: fr.w, h: rm.rh });
        curX += fr.w + 2;
      }
      animations[rm.animName] = list;
      curY += rm.rh + 2;
    }

    const outRel = `/assets/sprites/${charId}_${formId}.png`;
    fs.writeFileSync(path.join('public', outRel.slice(1)), encodePng(sheetW, sheetH, sheetBuf));
    const idleH = spec.baseHeight || (animations.idle[0] && animations.idle[0].h) || 32;
    manifest[charId].forms[formId] = {
      sheetUrl: outRel,
      sheetW,
      sheetH,
      baseHeight: idleH,
      displayHeight: spec.displayHeight,
      animations,
    };
    if (formId === 'super' || charId === 'goku') {
      previewRows.push({ label: `${charId}.${formId}`, sheetW, sheetH, sheetBuf });
    }
    console.log(
      `${charId}.${formId}`,
      `sheet=${sheetW}x${sheetH} idleH=${idleH}`,
      Object.entries(animations).map(([k, v]) => `${k}:${v.length}`).join(' ')
    );
  }
}

// Write typed TypeScript manifest directly
const tsHeader = `export interface SpriteFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type FighterAnimName =
  | 'idle'
  | 'run'
  | 'jump'
  | 'punch'
  | 'kick'
  | 'launcher'
  | 'spin'
  | 'blast'
  | 'block'
  | 'hurt'
  | 'burst';

export interface FighterFormSpriteSpec {
  sheetUrl: string;
  sheetW: number;
  sheetH: number;
  baseHeight: number;
  displayHeight: number;
  animations: Record<FighterAnimName, SpriteFrame[]>;
}

export const FIGHTER_SPRITES: Record<string, { forms: Record<string, FighterFormSpriteSpec> }> = ${JSON.stringify(manifest, null, 2)};
`;

fs.writeFileSync('src/assets/fighterSprites.ts', tsHeader);

// Update sonicSprites.ts as clean re-export compatibility wrapper
const sonicWrapper = `import { FIGHTER_SPRITES, FighterAnimName, FighterFormSpriteSpec, SpriteFrame } from './fighterSprites';

export type { SpriteFrame };
export type SonicAnimName = FighterAnimName;
export type SonicFormSpriteSpec = FighterFormSpriteSpec;
export const SONIC_SPRITES = FIGHTER_SPRITES.sonic;
`;
fs.writeFileSync('src/assets/sonicSprites.ts', sonicWrapper);

// Save visual verification contact sheet for Super Sonic + all Goku forms
const scale = 2;
const pad = 8;
const cw = Math.max(...previewRows.map(r => r.sheetW * scale)) + pad * 2;
const ch = previewRows.reduce((s, r) => s + r.sheetH * scale + pad, pad);
const preview = Buffer.alloc(cw * ch * 4);
for (let i = 0; i < cw * ch; i++) {
  preview[i * 4] = 14;
  preview[i * 4 + 1] = 19;
  preview[i * 4 + 2] = 28;
  preview[i * 4 + 3] = 255;
}
let py = pad;
for (const r of previewRows) {
  for (let y = 0; y < r.sheetH; y++) {
    for (let x = 0; x < r.sheetW; x++) {
      const si = (y * r.sheetW + x) * 4;
      const a = r.sheetBuf[si + 3];
      if (a === 0) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const di = ((py + y * scale + dy) * cw + (pad + x * scale + dx)) * 4;
          const af = a / 255;
          preview[di] = Math.round(r.sheetBuf[si] * af + preview[di] * (1 - af));
          preview[di + 1] = Math.round(r.sheetBuf[si + 1] * af + preview[di + 1] * (1 - af));
          preview[di + 2] = Math.round(r.sheetBuf[si + 2] * af + preview[di + 2] * (1 - af));
        }
      }
    }
  }
  py += r.sheetH * scale + pad;
}
fs.writeFileSync('.playwright-cli/baked-all-sprites-check.png', encodePng(cw, ch, preview));
console.log('Saved .playwright-cli/baked-all-sprites-check.png', `${cw}x${ch}`);
