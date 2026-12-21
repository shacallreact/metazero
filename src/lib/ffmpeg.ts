// Wrapper do ffmpeg.wasm: carrega o core uma vez e expoe limpeza/corte/crop/marca d'agua.
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { extOf, uid } from './bytes';
import type { CropRect, WatermarkMark } from './types';

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;
let progressCb: ((p: number) => void) | null = null;
let filterCache: Set<string> | null = null;

export function onFfmpegProgress(cb: ((p: number) => void) | null) {
  progressCb = cb;
}

async function boot(): Promise<FFmpeg> {
  const ff = new FFmpeg();
  ff.on('progress', ({ progress }) => {
    if (progressCb) progressCb(Math.max(0, Math.min(1, progress)));
  });
  ff.on('log', ({ message }) => {
    if (import.meta.env.DEV) console.debug('[ffmpeg]', message);
  });

  // ESM core: serve via http (import() dinamico dentro do module worker)
  const base = new URL('ffmpeg/', document.baseURI).href;
  await ff.load({
    coreURL: base + 'ffmpeg-core.js',
    wasmURL: base + 'ffmpeg-core.wasm',
  });
  return ff;
}

export function getFfmpeg(): Promise<FFmpeg> {
  if (instance) return Promise.resolve(instance);
  if (!loading) {
    loading = boot().then((ff) => {
      instance = ff;
      return ff;
    });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

export interface VideoJob {
  start?: number | null;
  end?: number | null;
  /** Reencode exato em vez de stream copy (mais lento, corte no frame exato). */
  precise?: boolean;
  crop?: CropRect | null;
  /** Regiões de marca d'água para reconstruir (delogo). */
  watermark?: WatermarkMark | null;
}

function outName(inputName: string): string {
  const ext = extOf(inputName);
  const safe = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'ogv', '3gp'].includes(ext) ? ext : 'mp4';
  const container = safe === 'webm' || safe === 'ogv' ? 'webm' : 'mp4';
  return `out.${container}`;
}

/** Lista os filtros compilados no core do ffmpeg.wasm (cacheada). */
async function filters(ff: FFmpeg): Promise<Set<string>> {
  if (filterCache) return filterCache;
  const lines: string[] = [];
  const onLog = ({ message }: { message: string }) => lines.push(message);
  ff.on('log', onLog);
  try {
    await ff.exec(['-hide_banner', '-filters']);
  } catch {
    /* sem lista: assume o minimo */
  } finally {
    ff.off('log', onLog);
  }
  const set = new Set<string>();
  for (const line of lines) {
    const m = line.match(/^\s*[A-Z.|]{3}\s+([a-z0-9_]+)\s/);
    if (m) set.add(m[1]);
  }
  filterCache = set;
  return set;
}

interface PixelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Converte as regiões normalizadas em pixels pares, com 2px de margem na borda. */
export function pixelBoxes(mark: WatermarkMark): PixelBox[] {
  const W = Math.max(2, Math.round(mark.width));
  const H = Math.max(2, Math.round(mark.height));
  const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
  const out: PixelBox[] = [];
  for (const r of mark.regions) {
    if (!(r.w > 0) || !(r.h > 0)) continue;
    const x = Math.min(Math.max(2, even(r.x * W)), W - 6);
    const y = Math.min(Math.max(2, even(r.y * H)), H - 6);
    const w = Math.min(even(r.w * W), W - x - 2);
    const h = Math.min(even(r.h * H), H - y - 2);
    if (w < 4 || h < 4) continue;
    out.push({ x, y, w, h });
  }
  return out;
}

function delogoChain(boxes: PixelBox[]): string {
  return boxes.map((b) => `delogo=x=${b.x}:y=${b.y}:w=${b.w}:h=${b.h}`).join(',');
}

/** Alternativa quando o core nao tem delogo: borra a regiao via crop + boxblur + overlay. */
function blurGraph(
  boxes: PixelBox[],
  crop?: CropRect | null,
): { graph: string; label: string } {
  const parts: string[] = [];
  let prev = '0:v';
  boxes.forEach((b, i) => {
    const base = `base${i}`;
    const tmp = `tmp${i}`;
    const blurred = `blur${i}`;
    const last = i === boxes.length - 1;
    const out = last && !crop ? 'vout' : `v${i}`;
    parts.push(`[${prev}]split=2[${base}][${tmp}]`);
    parts.push(`[${tmp}]crop=${b.w}:${b.h}:${b.x}:${b.y},boxblur=24:2[${blurred}]`);
    parts.push(`[${base}][${blurred}]overlay=${b.x}:${b.y}[${out}]`);
    prev = out;
  });
  let final = prev;
  if (crop) {
    const { width, height, x, y } = crop;
    parts.push(`[${final}]crop=${width}:${height}:${x}:${y}[vout]`);
    final = 'vout';
  }
  return { graph: parts.join(';'), label: final };
}

export async function processVideo(
  file: File,
  job: VideoJob,
  onProgress?: (p: number) => void,
): Promise<Blob> {
  const ff = await getFfmpeg();
  const ext = extOf(file.name);
  const inputName = `in.${ext || 'mp4'}`;
  const hasTrim = job.start != null && job.end != null && job.end > job.start;
  const boxes = job.watermark && job.watermark.regions.length ? pixelBoxes(job.watermark) : [];
  const useDelogo = boxes.length > 0 && (await filters(ff)).has('delogo');
  const reencode = Boolean(job.crop || boxes.length || (job.precise && hasTrim));
  const output = reencode ? 'out.mp4' : outName(file.name);

  const bytes = new Uint8Array(await file.arrayBuffer());
  await ff.writeFile(inputName, bytes);

  const build = (mode: 'delogo' | 'blur' | 'none'): string[] => {
    const args: string[] = [];
    if (hasTrim) {
      args.push('-ss', job.start!.toFixed(3), '-i', inputName, '-t', (job.end! - job.start!).toFixed(3));
    } else {
      args.push('-i', inputName);
    }

    const vf: string[] = [];
    if (mode === 'delogo') vf.push(delogoChain(boxes));
    if (job.crop) {
      const { width, height, x, y } = job.crop;
      vf.push(`crop=${width}:${height}:${x}:${y}`);
    }

    if (mode === 'blur') {
      const res = blurGraph(boxes, job.crop);
      args.push('-filter_complex', res.graph, '-map', `[${res.label}]`, '-map', '0:a?');
    } else if (vf.length) {
      args.push('-vf', vf.join(','));
      args.push('-map', '0:v:0', '-map', '0:a?');
    } else {
      args.push('-map', '0:v:0', '-map', '0:a?');
    }

    args.push('-sn', '-dn');
    args.push('-map_metadata', '-1', '-map_chapters', '-1');
    args.push('-metadata', 'title=', '-metadata', 'author=', '-metadata', 'comment=', '-metadata', 'description=');
    args.push('-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact');

    if (reencode) {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', mode === 'none' ? '23' : '20', '-pix_fmt', 'yuv420p');
      args.push('-c:a', 'aac', '-b:a', '160k');
    } else {
      args.push('-c', 'copy');
    }
    if (output.endsWith('.mp4')) args.push('-movflags', '+faststart');

    args.push(output);
    return args;
  };

  onFfmpegProgress(onProgress || null);
  try {
    let mode: 'delogo' | 'blur' | 'none' = boxes.length ? (useDelogo ? 'delogo' : 'blur') : 'none';
    try {
      const status = await ff.exec(build(mode));
      if (status !== 0) throw new Error('O FFmpeg não conseguiu exportar o vídeo.');
    } catch (err) {
      if (mode !== 'delogo') throw err;
      // core sem suporte estavel a delogo: refaz com blur
      await ff.deleteFile(output).catch(() => {});
      mode = 'blur';
      const status = await ff.exec(build(mode));
      if (status !== 0) throw new Error('O FFmpeg não conseguiu exportar o vídeo.');
    }
    const data = (await ff.readFile(output)) as Uint8Array;
    const mime = output.endsWith('.webm') ? 'video/webm' : 'video/mp4';
    return new Blob([data as unknown as BlobPart], { type: mime });
  } finally {
    onFfmpegProgress(null);
    await ff.deleteFile(inputName).catch(() => {});
    await ff.deleteFile(output).catch(() => {});
  }
}

export async function extractVideoFrame(file: File, time: number): Promise<Blob> {
  const ff = await getFfmpeg();
  const id = uid();
  const input = `frame-input-${id}`;
  const output = `frame-output-${id}.png`;
  try {
    await ff.writeFile(input, new Uint8Array(await file.arrayBuffer()));
    const status = await ff.exec(['-ss', time.toFixed(3), '-i', input, '-map', '0:v:0', '-frames:v', '1', '-c:v', 'png', output]);
    if (status !== 0) throw new Error('Não foi possível decodificar o quadro.');
    const data = (await ff.readFile(output)) as Uint8Array;
    return new Blob([data as unknown as BlobPart], { type: 'image/png' });
  } finally {
    await ff.deleteFile(input).catch(() => {});
    await ff.deleteFile(output).catch(() => {});
  }
}

export async function isFfmpegReady(): Promise<boolean> {
  return instance !== null;
}
