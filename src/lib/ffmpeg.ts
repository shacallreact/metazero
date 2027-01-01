// Wrapper do ffmpeg.wasm: carrega o core uma vez e expoe limpeza/corte/crop/marca d'agua.
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { extOf, uid } from './bytes';
import type { CropRect, EnhanceOpts, WatermarkMark } from './types';
import { buildWatermarkMask } from './watermarkMask';

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;
let progressCb: ((p: number) => void) | null = null;
let filterCache: Set<string> | null = null;

export function onFfmpegProgress(cb: ((p: number) => void) | null) {
  progressCb = cb;
}

function createInstance(): FFmpeg {
  const ff = new FFmpeg();
  ff.on('progress', ({ progress }) => {
    if (progressCb) progressCb(Math.max(0, Math.min(1, progress)));
  });
  ff.on('log', ({ message }) => {
    if (import.meta.env.DEV) console.debug('[ffmpeg]', message);
  });
  return ff;
}

async function boot(): Promise<FFmpeg> {
  // ESM core: serve via http (import() dinamico dentro do module worker).
  // O core multi-thread (@ffmpeg/core-mt) tem deadlock conhecido no Chromium
  // (issues #772/#883), entao o encode roda no core single-thread com preset rapido.
  const base = new URL('ffmpeg/', document.baseURI).href;
  const ff = createInstance();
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

type WmMode = 'removelogo' | 'delogo' | 'blur' | 'none';

export interface VideoJob {
  start?: number | null;
  end?: number | null;
  /** Reencode exato em vez de stream copy (mais lento, corte no frame exato). */
  precise?: boolean;
  crop?: CropRect | null;
  /** Regiões de marca d'água para reconstruir (delogo). */
  watermark?: WatermarkMark | null;
  /** Upscale + nitidez + grão etc. ("anti-IA"). */
  enhance?: EnhanceOpts | null;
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
    const out = `v${i}`;
    parts.push(`[${prev}]split=2[${base}][${tmp}]`);
    parts.push(`[${tmp}]crop=${b.w}:${b.h}:${b.x}:${b.y},boxblur=24:2[${blurred}]`);
    parts.push(`[${base}][${blurred}]overlay=${b.x}:${b.y}[${out}]`);
    prev = out;
  });
  let final = prev;
  const last = `vb`;
  if (crop) {
    const { width, height, x, y } = crop;
    parts.push(`[${final}]crop=${width}:${height}:${x}:${y}[${last}]`);
  } else {
    parts.push(`[${final}]null[${last}]`);
  }
  final = last;
  return { graph: parts.join(';'), label: final };
}

/** Filtros de imagem para reduzir a cara de IA, respeitando os filtros disponíveis no core. */
function enhanceChain(e: EnhanceOpts, available: Set<string>): string[] {
  const out: string[] = [];
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const up = e.upscale > 1.001 ? clamp(e.upscale, 1, 3) : 1;
  if (up > 1.001 && available.has('scale')) {
    out.push(`scale=trunc(iw*${up}/2)*2:trunc(ih*${up}/2)*2:flags=lanczos`);
  }
  if (e.denoise > 0.005 && available.has('hqdn3d')) {
    const d = clamp(e.denoise, 0, 1);
    const ls = (1 + d * 7).toFixed(2);
    const cs = (1 + d * 5).toFixed(2);
    const lt = (1 + d * 8).toFixed(2);
    const ct = (1 + d * 6).toFixed(2);
    out.push(`hqdn3d=${ls}:${cs}:${lt}:${ct}`);
  }
  if (e.sharpen > 0.005 && available.has('unsharp')) {
    const a = clamp(e.sharpen, 0, 1.5).toFixed(2);
    out.push(`unsharp=5:5:${a}:5:5:0.0`);
  }
  if ((Math.abs(e.contrast - 1) > 0.002 || Math.abs(e.saturation - 1) > 0.002) && available.has('eq')) {
    const c = clamp(e.contrast, 0.85, 1.2).toFixed(3);
    const s = clamp(e.saturation, 0.85, 1.2).toFixed(3);
    out.push(`eq=contrast=${c}:saturation=${s}`);
  }
  if (Math.abs(e.warmth) > 0.002 && available.has('colorbalance')) {
    const w = clamp(e.warmth, -0.1, 0.1);
    const r = w.toFixed(3);
    const b = (-w).toFixed(3);
    const g = (w * 0.25).toFixed(3);
    out.push(`colorbalance=rs=${r}:gs=${g}:bs=${b}`);
  }
  if (e.grain > 0.005 && available.has('noise')) {
    const s = Math.round(clamp(e.grain, 0, 1) * 22);
    if (s > 0) out.push(`noise=alls=${s}:allf=t+u`);
  }
  return out;
}

/** Detecta se o arquivo tem faixa de audio (o core nao tem ffprobe: le o log do -i). */
async function hasAudioStream(ff: FFmpeg, inputName: string): Promise<boolean> {
  const lines: string[] = [];
  const onLog = ({ message }: { message: string }) => lines.push(message);
  ff.on('log', onLog);
  try {
    await ff.exec(['-hide_banner', '-i', inputName]);
  } catch {
    /* sem arquivo de saida o exec retorna erro, mas o log lista os streams */
  } finally {
    ff.off('log', onLog);
  }
  return lines.some((l) => /Stream #\d+:\d+.*: Audio:/.test(l));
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
  const available = await filters(ff);
  // Mascara de tracos (texto/letreiro): reconstrucao bem melhor que delogo em texto.
  let maskBytes: Uint8Array | null = null;
  if (boxes.length && job.watermark && available.has('removelogo')) {
    try {
      const blob = await buildWatermarkMask(file, job.watermark);
      if (blob) maskBytes = new Uint8Array(await blob.arrayBuffer());
    } catch {
      maskBytes = null;
    }
  }
  const maskFile = 'wm-mask.png';
  const enh = job.enhance
    ? {
        upscale: job.enhance.upscale > 1.001 ? Math.max(1, Math.min(3, job.enhance.upscale)) : 1,
        sharpen: Math.max(0, job.enhance.sharpen),
        denoise: Math.max(0, job.enhance.denoise),
        grain: Math.max(0, job.enhance.grain),
        contrast: job.enhance.contrast,
        saturation: job.enhance.saturation,
        warmth: job.enhance.warmth,
      }
    : null;
  const enhFilters = enh ? enhanceChain(enh, available) : [];
  const hasEnhance = enhFilters.length > 0;
  const reencode = Boolean(job.crop || boxes.length || hasEnhance || (job.precise && hasTrim));
  const output = reencode ? 'out.mp4' : outName(file.name);

  const bytes = new Uint8Array(await file.arrayBuffer());
  await ff.writeFile(inputName, bytes);
  if (maskBytes) await ff.writeFile(maskFile, maskBytes);
  // Video sem faixa de audio (ex.: RedGifs -silent.mp4): gera uma faixa silenciosa
  // AAC para a saida nunca sair muda e nao quebrar players/editores.
  const needsSilentAudio = !(await hasAudioStream(ff, inputName));

  const build = (mode: WmMode): string[] => {
    const args: string[] = [];
    const silentInput = ['-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100'];
    if (hasTrim) {
      args.push('-ss', job.start!.toFixed(3), '-i', inputName);
      if (needsSilentAudio) args.push(...silentInput);
      args.push('-t', (job.end! - job.start!).toFixed(3));
    } else {
      args.push('-i', inputName);
      if (needsSilentAudio) args.push(...silentInput);
    }
    const audioMap = needsSilentAudio ? ['-map', '1:a:0'] : ['-map', '0:a?'];

    const vf: string[] = [];
    if (mode === 'removelogo') vf.push(`removelogo=filename=${maskFile}`);
    else if (mode === 'delogo') vf.push(delogoChain(boxes));
    if (job.crop) {
      const { width, height, x, y } = job.crop;
      vf.push(`crop=${width}:${height}:${x}:${y}`);
    }
    if (hasEnhance) vf.push(...enhFilters);

    if (mode === 'blur') {
      const res = blurGraph(boxes, job.crop);
      if (hasEnhance) {
        args.push(
          '-filter_complex',
          `${res.graph};[${res.label}]${enhFilters.join(',')}[vout]`,
          '-map',
          '[vout]',
          ...audioMap,
        );
      } else {
        args.push('-filter_complex', res.graph, '-map', `[${res.label}]`, ...audioMap);
      }
    } else if (vf.length) {
      args.push('-vf', vf.join(','));
      args.push('-map', '0:v:0', ...audioMap);
    } else {
      args.push('-map', '0:v:0', ...audioMap);
    }

    args.push('-sn', '-dn');
    args.push('-map_metadata', '-1', '-map_chapters', '-1');
    args.push('-metadata', 'title=', '-metadata', 'author=', '-metadata', 'comment=', '-metadata', 'description=');
    args.push('-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact');

    if (reencode) {
      // superfast mantem a qualidade do veryfast aqui e corta ~metade do tempo de encode
      const crf = hasEnhance ? '18' : mode === 'none' ? '22' : '21';
      args.push('-c:v', 'libx264', '-preset', 'superfast', '-crf', crf, '-pix_fmt', 'yuv420p');
      args.push('-c:a', 'aac', '-b:a', '160k');
    } else if (needsSilentAudio) {
      // stream copy do video + faixa silenciosa nova
      args.push('-c:v', 'copy');
      if (output.endsWith('.webm')) args.push('-c:a', 'libopus', '-b:a', '96k');
      else args.push('-c:a', 'aac', '-b:a', '128k');
    } else {
      args.push('-c', 'copy');
    }
    if (needsSilentAudio && !hasTrim) args.push('-shortest');
    if (output.endsWith('.mp4')) args.push('-movflags', '+faststart');

    args.push(output);
    return args;
  };

  onFfmpegProgress(onProgress || null);
  try {
    const candidates: WmMode[] = [];
    if (!boxes.length) {
      candidates.push('none');
    } else {
      if (maskBytes) candidates.push('removelogo');
      if (available.has('delogo')) candidates.push('delogo');
      candidates.push('blur');
    }
    let lastErr: unknown = null;
    for (const mode of candidates) {
      try {
        const status = await ff.exec(build(mode));
        if (status !== 0) throw new Error('O FFmpeg não conseguiu exportar o vídeo.');
        const data = (await ff.readFile(output)) as Uint8Array;
        const mime = output.endsWith('.webm') ? 'video/webm' : 'video/mp4';
        return new Blob([data as unknown as BlobPart], { type: mime });
      } catch (err) {
        lastErr = err;
        // core sem suporte estavel ao filtro escolhido: tenta o proximo (delogo/blur)
        await ff.deleteFile(output).catch(() => {});
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('O FFmpeg não conseguiu exportar o vídeo.');
  } finally {
    onFfmpegProgress(null);
    await ff.deleteFile(inputName).catch(() => {});
    await ff.deleteFile(output).catch(() => {});
    if (maskBytes) await ff.deleteFile(maskFile).catch(() => {});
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

export function isFfmpegReady(): boolean {
  return instance !== null;
}
