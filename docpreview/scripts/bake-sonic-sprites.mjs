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
  const { stripGreen = false, minGap = 1, minW = 4, maxFrames = 12, padX = 0, valleySplit = false } = opts;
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
    // Cut at 0 columns OR strict local minima (<= 4 fg pixels) spaced >= 5px apart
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

  // Flood fill from (0,0) to mark exterior background transparent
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

  // Clear interior background gaps only when erodeHalo is enabled (large white-bg sprites)
  if (erodeHalo && (bg[0] !== 255 || bg[1] !== 255 || bg[2] !== 255)) {
    for (let i = 0; i < pw * ph; i++) {
      const di = i * 4;
      if (buf[di + 3] > 0 && colorDist(buf[di], buf[di + 1], buf[di + 2], bg) <= Math.round(tol * 0.72)) {
        buf[di + 3] = 0;
      }
    }
  }

  // Optional halo trim ONLY for high-res white-bg sheets (Base/Werehog), NOT 10px sprites!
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
        if (colorDist(buf[di], buf[di + 1], buf[di + 2], bg) <= tol + 22) {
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

// ---------------- Sheet Specs ----------------
const SPECS = {
  base: {
    src: 'public/assets/aistudio/image_69fd5bda.png',
    bg: [255, 255, 255],
    tol: 48,
    stripGreen: false,
    erodeHalo: true,
    minColFg: 1,
    displayHeight: 54,
    rows: {
      idle:  { x0: 0, x1: 390, y0: 22, y1: 57, minGap: 2, maxFrames: 5 },
      run:   { x0: 405, x1: 706, y0: 427, y1: 459, minGap: 1, maxFrames: 8 },
      punch: { x0: 0, x1: 390, y0: 508, y1: 541, minGap: 2, maxFrames: 6 },
      kick:  { x0: 405, x1: 706, y0: 504, y1: 537, minGap: 2, maxFrames: 5 },
      spin:  { x0: 0, x1: 390, y0: 819, y1: 860, minGap: 2, maxFrames: 7 },
      blast: { x0: 405, x1: 706, y0: 711, y1: 745, minGap: 2, maxFrames: 4 },
      hurt:  { x0: 405, x1: 706, y0: 816, y1: 851, minGap: 2, maxFrames: 5 },
    },
  },
  super: {
    src: 'public/assets/aistudio/image_724b47f8.png',
    bg: [155, 197, 151],
    tol: 42,
    stripGreen: false,
    erodeHalo: false,
    valleySplit: true,
    displayHeight: 54,
    rows: {
      idle:  { x0: 4, x1: 120, y0: 11, y1: 22, minGap: 1, maxFrames: 8 },
      run:   { x0: 4, x1: 120, y0: 265, y1: 277, minGap: 1, maxFrames: 8, minColFg: 3 },
      punch: { x0: 4, x1: 140, y0: 624, y1: 634, minGap: 1, maxFrames: 9 },
      kick:  { x0: 4, x1: 135, y0: 648, y1: 657, minGap: 1, maxFrames: 7 },
      spin:  { x0: 4, x1: 135, y0: 739, y1: 750, minGap: 1, maxFrames: 8 },
      blast: { x0: 4, x1: 135, y0: 712, y1: 722, minGap: 1, maxFrames: 7 },
      hurt:  { x0: 4, x1: 100, y0: 556, y1: 566, minGap: 1, maxFrames: 5 },
    },
  },
  werehog: {
    src: 'public/assets/aistudio/image_de4b9bbc.png',
    bg: [255, 255, 255],
    tol: 48,
    stripGreen: true,
    erodeHalo: true,
    minColFg: 1,
    displayHeight: 62,
    rows: {
      idle:  { x0: 0, x1: 520, y0: 10, y1: 41, minGap: 2, maxFrames: 8 },
      run:   { x0: 0, x1: 520, y0: 171, y1: 205, minGap: 2, maxFrames: 8 },
      punch: { x0: 0, x1: 520, y0: 294, y1: 325, minGap: 2, maxFrames: 8 },
      kick:  { x0: 0, x1: 500, y0: 1266, y1: 1314, minGap: 2, maxFrames: 5 },
      spin:  { x0: 0, x1: 520, y0: 952, y1: 986, minGap: 2, maxFrames: 5 },
      blast: { x0: 0, x1: 650, y0: 1365, y1: 1412, minGap: 2, maxFrames: 6 },
      hurt:  { x0: 0, x1: 520, y0: 215, y1: 243, minGap: 2, maxFrames: 6 },
    },
  },
  hyper: {
    src: 'public/assets/aistudio/image_04a62e90.png',
    bg: [101, 180, 185],
    tol: 42,
    stripGreen: false,
    erodeHalo: false,
    valleySplit: true,
    displayHeight: 54,
    rows: {
      idle:  { x0: 2, x1: 72, y0: 9, y1: 17, minGap: 1, maxFrames: 8 },
      run:   { x0: 2, x1: 72, y0: 192, y1: 200, minGap: 1, maxFrames: 8 },
      punch: { x0: 2, x1: 72, y0: 264, y1: 271, minGap: 1, maxFrames: 8 },
      kick:  { x0: 2, x1: 72, y0: 273, y1: 280, minGap: 1, maxFrames: 8 },
      spin:  { x0: 2, x1: 72, y0: 282, y1: 289, minGap: 1, maxFrames: 8 },
      blast: { x0: 2, x1: 72, y0: 346, y1: 354, minGap: 1, maxFrames: 8 },
      hurt:  { x0: 2, x1: 72, y0: 337, y1: 345, minGap: 1, maxFrames: 6 },
    },
  },
};

const manifest = { forms: {} };
const previewRows = [];

for (const [formId, spec] of Object.entries(SPECS)) {
  const srcPng = decodePng(spec.src);
  const animFrames = {};
  let maxRowW = 0;
  let totalH = 0;
  const rowMeta = [];

  for (const [animName, r] of Object.entries(spec.rows)) {
    const boxes = segmentFramesInBand(srcPng, r.x0, r.x1, r.y0, r.y1, spec.bg, spec.tol, {
      stripGreen: spec.stripGreen,
      minGap: r.minGap,
      minW: 4,
      maxFrames: r.maxFrames,
      valleySplit: Boolean(spec.valleySplit),
    });
    const frames = [];
    for (const b of boxes) {
      const fr = extractCleanFrame(srcPng, b, spec.bg, spec.tol, spec.stripGreen, spec.erodeHalo);
      if (fr && fr.w >= 4 && fr.h >= 5) frames.push(fr);
    }
    animFrames[animName] = frames;
    let rw = 2;
    let rh = 0;
    for (const fr of frames) {
      rw += fr.w + 2;
      if (fr.h > rh) rh = fr.h;
    }
    if (rw > maxRowW) maxRowW = rw;
    rowMeta.push({ animName, frames, rh });
    totalH += rh + 2;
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

  const outRel = `/assets/sprites/sonic_${formId}.png`;
  fs.writeFileSync(path.join('public', outRel.slice(1)), encodePng(sheetW, sheetH, sheetBuf));
  const idleH = (animations.idle[0] && animations.idle[0].h) || 24;
  manifest.forms[formId] = {
    sheetUrl: outRel,
    sheetW,
    sheetH,
    baseHeight: idleH,
    displayHeight: spec.displayHeight,
    animations,
  };
  previewRows.push({ formId, sheetW, sheetH, sheetBuf });
  console.log(
    formId,
    `sheet=${sheetW}x${sheetH}`,
    Object.entries(animations).map(([k, v]) => `${k}:${v.length}`).join(' ')
  );
}

fs.writeFileSync('src/assets/sonicSprites.json', JSON.stringify(manifest, null, 2));

const scale = 3;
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
fs.writeFileSync('.playwright-cli/baked-sprites-check.png', encodePng(cw, ch, preview));
console.log('Saved .playwright-cli/baked-sprites-check.png');
