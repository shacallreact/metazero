// Remocao de metadados em nivel de container, sem reencode.
// Cada funcao reescreve o arquivo descartando os blocos que carregam dados pessoais.
import { concat, fourcc, u16be, u32be, u32le, writeU32be, writeU32le } from './bytes';

/* ------------------------------- JPEG ------------------------------- */

const KEEP_APP0 = 0xe0;
const APP_MIN = 0xe0;
const APP_MAX = 0xef;
const COM = 0xfe;

/** Remove APP1..APP15 (EXIF, XMP, IPTC, ICC, MPF, thumbnails) e comentarios. */
export function stripJpeg(input: Uint8Array): Uint8Array {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    throw new Error('JPEG invalido');
  }
  const parts: Uint8Array[] = [input.subarray(0, 2)];
  let i = 2;

  while (i < input.length - 1) {
    if (input[i] !== 0xff) {
      parts.push(input.subarray(i));
      break;
    }
    let m = i + 1;
    while (m < input.length && input[m] === 0xff) m++;
    const marker = input[m];

    // marcadores sem payload
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(input.subarray(i, m + 1));
      i = m + 1;
      continue;
    }
    // fim da imagem
    if (marker === 0xd9) {
      parts.push(input.subarray(i, m + 1));
      i = m + 1;
      break;
    }
    // inicio do scan: copia tudo daqui pra frente (entropia + EOI)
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
    const isApp = marker >= APP_MIN && marker <= APP_MAX;
    const isCom = marker === COM;

    if (isApp) {
      if (marker === KEEP_APP0) parts.push(input.subarray(i, segEnd));
    } else if (!isCom) {
      parts.push(input.subarray(i, segEnd));
    }
    i = segEnd;
  }

  return concat(parts);
}

/* -------------------------------- PNG -------------------------------- */

const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME', 'iCCP', 'pCAL', 'sCAL']);

export function stripPng(input: Uint8Array): Uint8Array {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (input[i] !== sig[i]) throw new Error('PNG invalido');
  }
  const parts: Uint8Array[] = [input.subarray(0, 8)];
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

/* -------------------------------- WebP ------------------------------- */

const WEBP_DROP = new Set(['EXIF', 'XMP ', 'ICCP']);

export function stripWebp(input: Uint8Array): Uint8Array {
  if (fourcc(input, 0) !== 'RIFF' || fourcc(input, 8) !== 'WEBP') {
    throw new Error('WebP invalido');
  }
  const parts: Uint8Array[] = [];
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
  out.set([82, 73, 70, 70], 0); // RIFF
  writeU32le(out, 4, 4 + body.length);
  out.set([87, 69, 66, 80], 8); // WEBP
  out.set(body, 12);
  return out;
}

/* --------------------------------- GIF -------------------------------- */

export function stripGif(input: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  parts.push(input.subarray(0, 13));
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
      while (p < input.length && input[p] !== 0) {
        p += 1 + input[p];
      }
      p += 1;
      // mantem graphic control (0xf9), descarta comentario (0xfe) e application (0xff)
      if (label !== 0xfe && label !== 0xff) {
        parts.push(input.subarray(o, p));
      }
      o = p;
      continue;
    }
    if (block === 0x2c) {
      const localPacked = input[o + 9];
      let p = o + 10;
      if (localPacked & 0x80) {
        p += 3 * Math.pow(2, (localPacked & 0x07) + 1);
      }
      p += 1; // LZW min code size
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

interface Box {
  start: number;
  end: number;
  header: number;
  type: string;
}

function listBoxes(input: Uint8Array, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  let o = start;
  while (o + 8 <= end) {
    let size = u32be(input, o);
    const type = fourcc(input, o + 4);
    let header = 8;
    if (size === 1) {
      if (o + 16 > end) break;
      const hi = u32be(input, o + 8);
      const lo = u32be(input, o + 12);
      size = hi * 4294967296 + lo;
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

/** Ajusta offsets absolutos (stco/co64) apos remover bytes antes do mdat. */
function patchChunkOffsets(buf: Uint8Array, start: number, end: number, delta: number) {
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

function rebuildContainer(input: Uint8Array, boxStart: number, boxEnd: number, headerLen: number): Uint8Array {
  const parts: Uint8Array[] = [];
  const boxes = listBoxes(input, boxStart + headerLen, boxEnd);
  for (const box of boxes) {
    if (MP4_DROP.has(box.type)) continue;
    if (MP4_RECURSE.has(box.type)) {
      parts.push(rebuildContainer(input, box.start, box.end, box.header));
    } else {
      parts.push(input.subarray(box.start, box.end));
    }
  }
  const body = concat(parts);
  const out = new Uint8Array(8 + body.length);
  writeU32be(out, 0, out.length);
  out.set(input.subarray(boxStart + 4, boxStart + 8), 4);
  out.set(body, 8);
  return out;
}

/** Remove udta/meta/uuid/XMP do container MP4/MOV, mantendo os offsets validos. */
export function stripMp4(input: Uint8Array): Uint8Array {
  const top = listBoxes(input, 0, input.length);
  if (!top.length) throw new Error('MP4 invalido');

  const mdat = top.find((b) => b.type === 'mdat');
  const mdatStart = mdat ? mdat.start : input.length;

  const parts: Uint8Array[] = [];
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
      if (removedBeforeMdat > 0) patchChunkOffsets(moov, 8, moov.length, -removedBeforeMdat);
      parts.push(moov);
    } else {
      parts.push(input.subarray(box.start, box.end));
    }
  }
  return concat(parts);
}
