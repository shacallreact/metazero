// Mascara de marca d'agua para o filtro "removelogo" do ffmpeg.
// A partir das regioes marcadas pelo usuario, amostra alguns quadros do video,
// estima o fundo local (abertura/fechamento morfologico) e marca os tracos de
// texto/letreiro por contraste persistente. O ffmpeg reconstroi so esses pixels.
import type { WatermarkMark } from './types';

export interface MaskBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SAMPLE_COUNT = 8;
const THRESHOLD = 6; // diferenca minima de luminancia (0..255) para marcar um pixel
const MIN_COMPONENT = 3; // descarta ruido isolado
const MAX_DENSITY = 0.55; // acima disso nao parece texto: melhor cair para delogo
const DILATE_RADIUS = 2; // cobre o antialias/borda dos tracos
const SAFE_MARGIN = 3; // px longe da borda: removelogo devolve 255 (magenta no croma) em bordas

export function boxesFromRegions(mark: WatermarkMark, W: number, H: number): MaskBox[] {
  const out: MaskBox[] = [];
  for (const r of mark.regions) {
    if (!(r.w > 0) || !(r.h > 0)) continue;
    const x0 = Math.max(0, Math.floor(r.x * W));
    const y0 = Math.max(0, Math.floor(r.y * H));
    const x1 = Math.min(W, Math.ceil((r.x + r.w) * W));
    const y1 = Math.min(H, Math.ceil((r.y + r.h) * H));
    if (x1 - x0 < 2 || y1 - y0 < 2) continue;
    out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  return out;
}

function expandBox(b: MaskBox, pad: number, W: number, H: number): MaskBox {
  const x0 = Math.max(0, b.x - pad);
  const y0 = Math.max(0, b.y - pad);
  const x1 = Math.min(W, b.x + b.w + pad);
  const y1 = Math.min(H, b.y + b.h + pad);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** Filtro morfologico 1D (min ou max) com janela deslizante e bordas replicadas. */
function morphPass(
  src: Float32Array,
  w: number,
  h: number,
  r: number,
  horizontal: boolean,
  takeMin: boolean,
): Float32Array {
  const out = new Float32Array(src.length);
  const len = horizontal ? w : h;
  const lines = horizontal ? h : w;
  const dq = new Int32Array(len + 2 * r + 2);
  for (let line = 0; line < lines; line++) {
    const at = (i: number) => {
      const c = i < 0 ? 0 : i >= len ? len - 1 : i;
      return horizontal ? src[line * w + c] : src[c * w + line];
    };
    const put = (i: number, v: number) => {
      if (horizontal) out[line * w + i] = v;
      else out[i * w + line] = v;
    };
    let head = 0;
    let tail = 0;
    for (let i = -r; i < r; i++) {
      const v = at(i);
      while (tail > head) {
        const bv = at(dq[tail - 1]);
        if (takeMin ? bv >= v : bv <= v) tail--;
        else break;
      }
      dq[tail++] = i;
    }
    for (let pos = 0; pos < len; pos++) {
      const add = pos + r;
      const v = at(add);
      while (tail > head) {
        const bv = at(dq[tail - 1]);
        if (takeMin ? bv >= v : bv <= v) tail--;
        else break;
      }
      dq[tail++] = add;
      const left = pos - r;
      while (dq[head] < left) head++;
      put(pos, at(dq[head]));
    }
  }
  return out;
}

function morph2(src: Float32Array, w: number, h: number, r: number, takeMin: boolean): Float32Array {
  return morphPass(morphPass(src, w, h, r, true, takeMin), w, h, r, false, takeMin);
}

function grayscaleOpen(src: Float32Array, w: number, h: number, r: number): Float32Array {
  // erosao (min) seguida de dilatacao (max) remove tracos claros finos
  return morph2(morph2(src, w, h, r, true), w, h, r, false);
}

function grayscaleClose(src: Float32Array, w: number, h: number, r: number): Float32Array {
  // dilatacao (max) seguida de erosao (min) remove tracos escuros finos
  return morph2(morph2(src, w, h, r, false), w, h, r, true);
}

export function luminanceFromRgba(data: Uint8ClampedArray, count: number): Float32Array {
  const out = new Float32Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    out[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return out;
}

interface PolarityMaps {
  bright: Float32Array; // tracos mais claros que o fundo local
  dark: Float32Array; // tracos mais escuros que o fundo local
}

function contrastMaps(lum: Float32Array, w: number, h: number): PolarityMaps {
  const r = Math.max(2, Math.min(16, Math.round(Math.min(h / 12, w / 40))));
  const opened = grayscaleOpen(lum, w, h, r);
  const closed = grayscaleClose(lum, w, h, r);
  const bright = new Float32Array(lum.length);
  const dark = new Float32Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    if (lum[i] > opened[i]) bright[i] = lum[i] - opened[i];
    if (closed[i] > lum[i]) dark[i] = closed[i] - lum[i];
  }
  return { bright, dark };
}

/** Mediana por pixel entre os quadros amostrados: contraste persistente = marca fixa. */
function medianContrast(samples: Float32Array[], w: number, h: number): Float32Array {
  const n = samples.length;
  const out = new Float32Array(w * h);
  const vals = new Float32Array(n);
  for (let i = 0; i < out.length; i++) {
    for (let k = 0; k < n; k++) vals[k] = samples[k][i];
    vals.sort();
    out[i] = n % 2 ? vals[n >> 1] : (vals[(n >> 1) - 1] + vals[n >> 1]) / 2;
  }
  return out;
}

interface PolarityMask {
  mask: Uint8Array;
  pixels: number;
  density: number;
  kept: number;
}

function maskFromContrast(diff: Float32Array, w: number, h: number): PolarityMask | null {
  const raw = new Uint8Array(w * h);
  let candidates = 0;
  for (let i = 0; i < raw.length; i++) {
    if (diff[i] > THRESHOLD) {
      raw[i] = 1;
      candidates++;
    }
  }
  if (!candidates) return null;

  // remove componentes minusculos (ruido) e conta os pixels que ficam
  const stack = new Int32Array(raw.length);
  const comp: number[] = [];
  let kept = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== 1) continue;
    let sp = 0;
    stack[sp++] = i;
    raw[i] = 2;
    comp.length = 0;
    while (sp > 0) {
      const p = stack[--sp];
      comp.push(p);
      const px = p % w;
      const py = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = px + dx;
          if (nx < 0 || nx >= w) continue;
          const q = ny * w + nx;
          if (raw[q] === 1) {
            raw[q] = 2;
            stack[sp++] = q;
          }
        }
      }
    }
    if (comp.length < MIN_COMPONENT) {
      for (const p of comp) raw[p] = 0;
    } else {
      kept += comp.length;
    }
  }
  if (!kept) return null;

  const density = kept / raw.length;
  if (density > MAX_DENSITY) return null;

  // dilata a mascara para cobrir antialias e a borda dos tracos
  const f = new Float32Array(raw.length);
  for (let i = 0; i < f.length; i++) f[i] = raw[i] === 2 ? 1 : 0;
  const dilated = morph2(f, w, h, DILATE_RADIUS, false);
  const mask = new Uint8Array(raw.length);
  let pixels = 0;
  for (let i = 0; i < mask.length; i++) {
    if (dilated[i] > 0.5) {
      mask[i] = 1;
      pixels++;
    }
  }
  return { mask, pixels, density, kept };
}

/**
 * Recebe a luminancia do mesmo ROI em varios quadros e devolve a mascara
 * (1 = reconstruir) ja dilatada, ou null quando nao ha texto/letreiro claro.
 * Testa as duas polaridades (texto claro e texto escuro) e fica com a mais
 * fina: a polaridade oposta a do texto marca o miolo preenchido das letras
 * (o fechamento morfologico fecha os vaos e vira um bloco).
 */
export function detectTextMask(
  lumaSamples: Float32Array[],
  w: number,
  h: number,
): { mask: Uint8Array; pixels: number; density: number } | null {
  if (!lumaSamples.length || w < 4 || h < 4) return null;
  const maps = lumaSamples.map((lum) => contrastMaps(lum, w, h));
  const bright = maskFromContrast(
    medianContrast(
      maps.map((m) => m.bright),
      w,
      h,
    ),
    w,
    h,
  );
  const dark = maskFromContrast(
    medianContrast(
      maps.map((m) => m.dark),
      w,
      h,
    ),
    w,
    h,
  );
  let best: PolarityMask | null = null;
  for (const cand of [bright, dark]) {
    if (!cand) continue;
    if (!best || cand.kept < best.kept) best = cand;
  }
  if (!best) return null;
  // Marca d'agua em duas cores (ex.: logo vermelho + @ branco): metade dos tracos
  // so aparece em uma polaridade. Soma as duas quando a uniao continua fina;
  // se virar bloco (miolo fechado das letras), fica so com a polaridade mais fina.
  if (bright && dark) {
    const union = new Uint8Array(w * h);
    let unionPx = 0;
    for (let i = 0; i < union.length; i++) {
      if (bright.mask[i] || dark.mask[i]) {
        union[i] = 1;
        unionPx++;
      }
    }
    if (unionPx / (w * h) <= MAX_DENSITY) {
      return { mask: union, pixels: unionPx, density: unionPx / (w * h) };
    }
  }
  return { mask: best.mask, pixels: best.pixels, density: best.density };
}

function seekVideo(video: HTMLVideoElement, t: number): Promise<void> {
  if (Math.abs(video.currentTime - t) < 0.001 && video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      if (err) reject(err);
      else resolve();
    };
    const onSeeked = () => finish();
    const onError = () => finish(new Error('video seek error'));
    const timer = setTimeout(() => finish(new Error('video seek timeout')), 8000);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    try {
      video.currentTime = t;
    } catch (err) {
      finish(err instanceof Error ? err : new Error('seek falhou'));
    }
  });
}

interface SampleRegion {
  det: MaskBox;
  clip: MaskBox; // coordenadas relativas a det
  samples: Float32Array[];
}

/**
 * Gera um PNG do tamanho do video (branco = pixel a reconstruir) detectando os
 * tracos de texto dentro das regioes marcadas. Devolve null se nao parecer texto
 * ou se nao for possivel amostrar o video (quem chamou cai para delogo).
 */
export async function buildWatermarkMask(file: File, mark: WatermarkMark): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('metadata timeout')), 8000);
      const ok = () => {
        clearTimeout(timer);
        resolve();
      };
      const fail = () => {
        clearTimeout(timer);
        reject(new Error('video load error'));
      };
      video.addEventListener('loadedmetadata', ok, { once: true });
      video.addEventListener('error', fail, { once: true });
      if (video.readyState >= 1) ok();
    });
    const W = video.videoWidth;
    const H = video.videoHeight;
    if (!W || !H || W > 8192 || H > 8192) return null;
    const boxes = boxesFromRegions(mark, W, H);
    if (!boxes.length) return null;

    const regions: SampleRegion[] = boxes.map((b) => {
      const pad = Math.max(6, Math.round(Math.min(b.w, b.h) * 0.25));
      const det = expandBox(b, pad, W, H);
      const clipAbs = expandBox(b, 3, W, H);
      // longe da borda do quadro: removelogo devolve 255 (magenta no croma) em
      // pixels mascarados colados na borda, onde o raio de busca nao acha fundo
      const cx0 = Math.max(det.x, clipAbs.x, SAFE_MARGIN);
      const cy0 = Math.max(det.y, clipAbs.y, SAFE_MARGIN);
      const cx1 = Math.min(det.x + det.w, clipAbs.x + clipAbs.w, W - SAFE_MARGIN);
      const cy1 = Math.min(det.y + det.h, clipAbs.y + clipAbs.h, H - SAFE_MARGIN);
      return {
        det,
        clip: { x: cx0 - det.x, y: cy0 - det.y, w: Math.max(0, cx1 - cx0), h: Math.max(0, cy1 - cy0) },
        samples: [],
      };
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0.1 ? video.duration : 0;
    const times: number[] = [];
    if (duration) {
      for (let i = 0; i < SAMPLE_COUNT; i++) {
        const t = duration * (0.06 + (0.88 * i) / (SAMPLE_COUNT - 1));
        times.push(Math.min(Math.max(0, t), Math.max(0, duration - 0.05)));
      }
    } else {
      times.push(0);
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    for (const t of times) {
      await seekVideo(video, t);
      for (const region of regions) {
        const { det } = region;
        canvas.width = det.w;
        canvas.height = det.h;
        ctx.drawImage(video, det.x, det.y, det.w, det.h, 0, 0, det.w, det.h);
        const img = ctx.getImageData(0, 0, det.w, det.h);
        region.samples.push(luminanceFromRgba(img.data, det.w * det.h));
      }
    }

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = W;
    maskCanvas.height = H;
    const mctx = maskCanvas.getContext('2d');
    if (!mctx) return null;
    mctx.fillStyle = '#000';
    mctx.fillRect(0, 0, W, H);

    const tmpCanvas = document.createElement('canvas');
    const tctx = tmpCanvas.getContext('2d');
    if (!tctx) return null;
    let painted = 0;

    for (const region of regions) {
      const res = detectTextMask(region.samples, region.det.w, region.det.h);
      if (!res) continue;
      const { det, clip } = region;
      tmpCanvas.width = det.w;
      tmpCanvas.height = det.h;
      const img = tctx.createImageData(det.w, det.h);
      const data = img.data;
      for (let y = 0; y < det.h; y++) {
        const inY = y >= clip.y && y < clip.y + clip.h;
        for (let x = 0; x < det.w; x++) {
          const p = y * det.w + x;
          if (inY && x >= clip.x && x < clip.x + clip.w && res.mask[p]) {
            const q = p * 4;
            data[q] = 255;
            data[q + 1] = 255;
            data[q + 2] = 255;
            data[q + 3] = 255;
            painted++;
          }
        }
      }
      tctx.putImageData(img, 0, 0);
      mctx.drawImage(tmpCanvas, det.x, det.y);
    }
    if (!painted) return null;
    return await new Promise<Blob | null>((resolve) => maskCanvas.toBlob(resolve, 'image/png'));
  } finally {
    video.removeAttribute('src');
    try {
      video.load();
    } catch {
      /* noop */
    }
    URL.revokeObjectURL(url);
  }
}
