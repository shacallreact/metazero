// Limpeza de metadados no servidor (espelho de src/lib/strip.ts, em JS puro).
// Usada para entregar todo download ja sem EXIF/XMP/udta/creation_time.

const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const fourcc = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

function concat(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function writeU32be(out, o, v) {
  out[o] = (v >>> 24) & 0xff;
  out[o + 1] = (v >>> 16) & 0xff;
  out[o + 2] = (v >>> 8) & 0xff;
  out[o + 3] = v & 0xff;
}
function writeU32le(out, o, v) {
  out[o] = v & 0xff;
  out[o + 1] = (v >>> 8) & 0xff;
  out[o + 2] = (v >>> 16) & 0xff;
  out[o + 3] = (v >>> 24) & 0xff;
}

/* -------------------------------- JPEG -------------------------------- */

export function stripJpeg(input) {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) throw new Error('jpeg invalido');
  const parts = [input.subarray(0, 2)];
  let i = 2;
  while (i < input.length - 1) {
    if (input[i] !== 0xff) {
      parts.push(input.subarray(i));
      break;
    }
    let m = i + 1;
    while (m < input.length && input[m] === 0xff) m++;
    const marker = input[m];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(input.subarray(i, m + 1));
      i = m + 1;
      continue;
    }
    if (marker === 0xd9) {
      parts.push(input.subarray(i, m + 1));
      break;
    }
    if (marker === 0xda) {
      parts.push(input.subarray(i));
      break;
    }
    if (m + 2 >= input.length) {
      parts.push(input.subarray(i));
      break;
    }
    const len = u16be(input, m + 1);
    const segEnd = Math.min(input.length, m + 1 + len);
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const isCom = marker === 0xfe;
    if (isApp) {
      if (marker === 0xe0) parts.push(input.subarray(i, segEnd)); // mantem JFIF
    } else if (!isCom) {
      parts.push(input.subarray(i, segEnd));
    }
    i = segEnd;
  }
  return concat(parts);
}

/* -------------------------------- PNG --------------------------------- */

const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME', 'iCCP', 'pCAL', 'sCAL']);

export function stripPng(input) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (input[i] !== sig[i]) throw new Error('png invalido');
  const parts = [input.subarray(0, 8)];
  let o = 8;
  while (o + 8 <= input.length) {
    const len = u32be(input, o);
    const type = fourcc(input, o + 4);
    const end = o + 12 + len;
    if (end > input.length) {
      parts.push(input.subarray(o));
      break;
    }
    if (!PNG_DROP.has(type)) parts.push(input.subarray(o, end));
    o = end;
    if (type === 'IEND') break;
  }
  return concat(parts);
}

/* -------------------------------- WebP -------------------------------- */

const WEBP_DROP = new Set(['EXIF', 'XMP ', 'ICCP']);

export function stripWebp(input) {
  if (fourcc(input, 0) !== 'RIFF' || fourcc(input, 8) !== 'WEBP') throw new Error('webp invalido');
  const parts = [];
  let o = 12;
  while (o + 8 <= input.length) {
    const type = fourcc(input, o);
    const len = u32le(input, o + 4);
    const end = Math.min(input.length, o + 8 + len + (len % 2));
    if (!WEBP_DROP.has(type)) parts.push(input.subarray(o, end));
    o = end;
  }
  const body = concat(parts);
  const out = new Uint8Array(12 + body.length);
  out.set([82, 73, 70, 70], 0);
  writeU32le(out, 4, 4 + body.length);
  out.set([87, 69, 66, 80], 8);
  out.set(body, 12);
  return out;
}

/* --------------------------------- GIF -------------------------------- */

export function stripGif(input) {
  const parts = [input.subarray(0, 13)];
  let o = 13;
  const packed = input[10];
  if (packed & 0x80) {
    const gctSize = 3 * Math.pow(2, (packed & 0x07) + 1);
    parts.push(input.subarray(13, 13 + gctSize));
    o = 13 + gctSize;
  }
  while (o < input.length) {
    const block = input[o];
    if (block === 0x21) {
      const label = input[o + 1];
      let p = o + 2;
      while (p < input.length && input[p] !== 0) p += 1 + input[p];
      p += 1;
      if (label !== 0xfe && label !== 0xff) parts.push(input.subarray(o, p));
      o = p;
      continue;
    }
    if (block === 0x2c) {
      const localPacked = input[o + 9];
      let p = o + 10;
      if (localPacked & 0x80) p += 3 * Math.pow(2, (localPacked & 0x07) + 1);
      p += 1;
      while (p < input.length && input[p] !== 0) p += 1 + input[p];
      p += 1;
      parts.push(input.subarray(o, p));
      o = p;
      continue;
    }
    parts.push(input.subarray(o));
    break;
  }
  return concat(parts);
}

/* ------------------------------- MP4/MOV ------------------------------ */

const MP4_DROP = new Set(['udta', 'meta', 'uuid', 'XMP_', 'xyz']);
const MP4_RECURSE = new Set(['trak', 'mdia', 'minf', 'stbl']);
const TIME_BOXES = new Set(['mvhd', 'tkhd', 'mdhd']);

function listBoxes(input, start, end) {
  const boxes = [];
  let o = start;
  while (o + 8 <= end) {
    let size = u32be(input, o);
    const type = fourcc(input, o + 4);
    let header = 8;
    if (size === 1) {
      if (o + 16 > end) break;
      size = u32be(input, o + 8) * 4294967296 + u32be(input, o + 12);
      header = 16;
    } else if (size === 0) {
      size = end - o;
    }
    if (size < header || o + size > end) break;
    boxes.push({ start: o, end: o + size, header, type });
    o += size;
  }
  return boxes;
}

function zeroTimesInPlace(buf, start, end) {
  for (const box of listBoxes(buf, start, end)) {
    if (TIME_BOXES.has(box.type)) {
      const p = box.start + box.header;
      if (p + 4 > box.end) continue;
      const version = buf[p];
      // fullbox: 4 bytes version/flags, depois creation_time + modification_time
      if (version === 1) {
        if (p + 4 + 16 <= box.end) buf.fill(0, p + 4, p + 20);
      } else {
        if (p + 4 + 8 <= box.end) buf.fill(0, p + 4, p + 12);
      }
    } else if (box.type === 'moov' || box.type === 'trak' || box.type === 'mdia') {
      zeroTimesInPlace(buf, box.start + box.header, box.end);
    }
  }
}

function patchChunkOffsets(buf, start, end, delta) {
  for (const box of listBoxes(buf, start, end)) {
    if (box.type === 'stco') {
      const count = u32be(buf, box.start + 12);
      for (let i = 0; i < count; i++) {
        const p = box.start + 16 + i * 4;
        if (p + 4 > box.end) break;
        writeU32be(buf, p, Math.max(0, u32be(buf, p) + delta));
      }
    } else if (box.type === 'co64') {
      const count = u32be(buf, box.start + 12);
      for (let i = 0; i < count; i++) {
        const p = box.start + 16 + i * 8;
        if (p + 8 > box.end) break;
        const v = u32be(buf, p) * 4294967296 + u32be(buf, p + 4) + delta;
        const safe = Math.max(0, v);
        writeU32be(buf, p, Math.floor(safe / 4294967296));
        writeU32be(buf, p + 4, safe >>> 0);
      }
    } else if (box.type === 'moov' || MP4_RECURSE.has(box.type)) {
      patchChunkOffsets(buf, box.start + box.header, box.end, delta);
    }
  }
}

function rebuildContainer(input, boxStart, boxEnd, headerLen) {
  const parts = [];
  for (const box of listBoxes(input, boxStart + headerLen, boxEnd)) {
    if (MP4_DROP.has(box.type)) continue;
    if (MP4_RECURSE.has(box.type)) parts.push(rebuildContainer(input, box.start, box.end, box.header));
    else parts.push(input.subarray(box.start, box.end));
  }
  const body = concat(parts);
  const out = new Uint8Array(8 + body.length);
  writeU32be(out, 0, out.length);
  out.set(input.subarray(boxStart + 4, boxStart + 8), 4);
  out.set(body, 8);
  return out;
}

/** Remove udta/meta/uuid/XMP e zera creation/modification time do MP4/M4A/MOV. */
export function stripMp4(input) {
  const top = listBoxes(input, 0, input.length);
  if (!top.length) throw new Error('mp4 invalido');
  const mdat = top.find((b) => b.type === 'mdat');
  const mdatStart = mdat ? mdat.start : input.length;
  const parts = [];
  let removedBeforeMdat = 0;

  for (const box of top) {
    if (MP4_DROP.has(box.type)) {
      if (box.end <= mdatStart) removedBeforeMdat += box.end - box.start;
      continue;
    }
    if (box.type === 'moov') {
      const moov = rebuildContainer(input, box.start, box.end, box.header);
      const shrink = box.end - box.start - moov.length;
      if (box.start < mdatStart) removedBeforeMdat += shrink;
      zeroTimesInPlace(moov, 8, moov.length);
      if (removedBeforeMdat > 0) patchChunkOffsets(moov, 8, moov.length, -removedBeforeMdat);
      parts.push(moov);
    } else {
      parts.push(input.subarray(box.start, box.end));
    }
  }
  return concat(parts);
}

/* ------------------------------- dispatcher ---------------------------- */

const EXT_MAP = {
  jpg: stripJpeg,
  jpeg: stripJpeg,
  jpe: stripJpeg,
  jfif: stripJpeg,
  png: stripPng,
  webp: stripWebp,
  gif: stripGif,
  mp4: stripMp4,
  m4v: stripMp4,
  mov: stripMp4,
  m4a: stripMp4,
  '3gp': stripMp4,
};

export const CLEANABLE_EXT = new Set(Object.keys(EXT_MAP));

/** Limpa se souber o formato; em erro devolve o buffer original. */
export function cleanMedia(buf, ext) {
  const fn = EXT_MAP[(ext || '').toLowerCase().replace(/^\./, '')];
  if (!fn) return { data: buf, changed: false };
  try {
    const out = fn(buf instanceof Uint8Array ? buf : new Uint8Array(buf));
    return { data: out, changed: out.length !== buf.length };
  } catch {
    return { data: buf, changed: false };
  }
}
