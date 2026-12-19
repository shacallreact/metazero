// Wrapper do ffmpeg.wasm: carrega o core uma vez e expoe limpeza/corte de video.
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { extOf, uid } from './bytes';
import type { CropRect } from './types';

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;
let progressCb: ((p: number) => void) | null = null;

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
}

function outName(inputName: string): string {
  const ext = extOf(inputName);
  const safe = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'ogv', '3gp'].includes(ext) ? ext : 'mp4';
  const container = safe === 'webm' || safe === 'ogv' ? 'webm' : 'mp4';
  return `out.${container}`;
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
  const reencode = Boolean(job.crop || (job.precise && hasTrim));
  const output = reencode ? 'out.mp4' : outName(file.name);

  const bytes = new Uint8Array(await file.arrayBuffer());
  await ff.writeFile(inputName, bytes);
  const args: string[] = [];

  if (hasTrim) {
    args.push('-ss', job.start!.toFixed(3), '-i', inputName, '-t', (job.end! - job.start!).toFixed(3));
  } else {
    args.push('-i', inputName);
  }

  args.push('-map', '0:v:0', '-map', '0:a?', '-sn', '-dn');
  args.push('-map_metadata', '-1', '-map_chapters', '-1');
  args.push('-metadata', 'title=', '-metadata', 'author=', '-metadata', 'comment=', '-metadata', 'description=');
  args.push('-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact');

  if (job.crop) {
    const { width, height, x, y } = job.crop;
    args.push('-vf', `crop=${width}:${height}:${x}:${y}`);
  }

  if (reencode) {
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p');
    args.push('-c:a', 'aac', '-b:a', '160k');
  } else {
    args.push('-c', 'copy');
    if (output.endsWith('.mp4')) args.push('-movflags', '+faststart');
  }

  args.push(output);

  onFfmpegProgress(onProgress || null);
  try {
    const status = await ff.exec(args);
    if (status !== 0) throw new Error('O FFmpeg não conseguiu exportar o vídeo.');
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
    const data = await ff.readFile(output) as Uint8Array;
    return new Blob([data as unknown as BlobPart], { type: 'image/png' });
  } finally {
    await ff.deleteFile(input).catch(() => {});
    await ff.deleteFile(output).catch(() => {});
  }
}

export async function isFfmpegReady(): Promise<boolean> {
  return instance !== null;
}
