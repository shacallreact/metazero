// Pipeline unico: recebe um File e devolve um Blob limpo (e opcionalmente cortado).
import { baseOf, extOf } from './bytes';
import { stripGif, stripJpeg, stripMp4, stripPng, stripWebp } from './strip';
import { cleanPdf } from './pdf';
import { processVideo, type VideoJob } from './ffmpeg';
import type { EnhanceOpts, TrimRange, WatermarkMark } from './types';

export type Kind = 'image' | 'pdf' | 'video' | 'other';

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'jpe', 'jfif', 'png', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif']);
const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'ogv', '3gp', 'mts', 'm2ts', 'wmv', 'flv']);

export function kindOf(file: File): Kind {
  const ext = extOf(file.name);
  if (ext === 'pdf' || file.type === 'application/pdf') return 'pdf';
  if (VIDEO_EXT.has(ext) || file.type.startsWith('video/')) return 'video';
  if (IMAGE_EXT.has(ext) || file.type.startsWith('image/')) return 'image';
  return 'other';
}

/** Reencode via canvas: descarta todo metadado por construcao. */
async function reencodeImage(file: File, target: 'image/jpeg' | 'image/png'): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas indisponivel');
    if (target === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, target, target === 'image/jpeg' ? 0.94 : undefined));
    if (!blob) throw new Error('falha ao recodificar');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('formato nao suportado pelo navegador'));
    img.src = src;
  });
}

async function convertHeic(file: File): Promise<Blob> {
  const mod = await import('heic2any');
  const heic2any = (mod as any).default ?? mod;
  const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.94 });
  return Array.isArray(out) ? out[0] : out;
}

export interface ProcessResult {
  blob: Blob;
  name: string;
  note?: string;
}

export async function processFile(
  file: File,
  opts: {
    trim?: TrimRange | null;
    precise?: boolean;
    watermark?: WatermarkMark | null;
    enhance?: EnhanceOpts | null;
    onProgress?: (p: number) => void;
  } = {},
): Promise<ProcessResult> {
  const kind = kindOf(file);
  const ext = extOf(file.name);
  const base = baseOf(file.name);

  if (kind === 'pdf') {
    const blob = await cleanPdf(file);
    return { blob, name: `${base}-limpo.pdf`, note: 'Info + XMP removidos' };
  }

  if (kind === 'video') {
    const job: VideoJob = {
      start: opts.trim?.start ?? null,
      end: opts.trim?.end ?? null,
      precise: opts.precise,
      crop: opts.trim?.crop,
      watermark: opts.watermark ?? null,
      enhance: opts.enhance ?? null,
    };
    const blob = await processVideo(file, job, opts.onProgress);
    const newExt = blob.type === 'video/webm' ? 'webm' : 'mp4';

    let finalBlob = blob;
    if (newExt === 'mp4') {
      try {
        // Remove o udta/meta vazio que o muxer do ffmpeg ainda grava no contêiner.
        const raw = new Uint8Array(await blob.arrayBuffer());
        const clean = stripMp4(raw);
        finalBlob = new Blob([clean as unknown as BlobPart], { type: 'video/mp4' });
      } catch {
        /* mantém a saída do ffmpeg (já sem tags) */
      }
    }

    const noteParts = [
      job.crop ? 'vídeo reenquadrado' : opts.trim ? 'corte sem metadados' : 'remux sem metadados',
      opts.watermark?.regions.length ? 'marca d’água removida' : '',
      opts.enhance && (opts.enhance.upscale > 1.001 || opts.enhance.sharpen > 0 || opts.enhance.grain > 0)
        ? `melhorado ${opts.enhance.upscale > 1.001 ? `${opts.enhance.upscale}×` : ''}`.trim()
        : '',
    ].filter(Boolean);
    return {
      blob: finalBlob,
      name: `${base}-limpo.${newExt}`,
      note: noteParts.join(' · '),
    };
  }

  if (kind === 'image') {
    const buf = new Uint8Array(await file.arrayBuffer());

    try {
      if (ext === 'jpg' || ext === 'jpeg' || ext === 'jpe' || ext === 'jfif') {
        const out = stripJpeg(buf);
        return { blob: new Blob([out as unknown as BlobPart], { type: 'image/jpeg' }), name: `${base}-limpo.jpg`, note: 'segmentos APPn removidos' };
      }
      if (ext === 'png') {
        const out = stripPng(buf);
        return { blob: new Blob([out as unknown as BlobPart], { type: 'image/png' }), name: `${base}-limpo.png`, note: 'chunks de texto/EXIF removidos' };
      }
      if (ext === 'webp') {
        const out = stripWebp(buf);
        return { blob: new Blob([out as unknown as BlobPart], { type: 'image/webp' }), name: `${base}-limpo.webp`, note: 'chunks EXIF/XMP removidos' };
      }
      if (ext === 'gif') {
        const out = stripGif(buf);
        return { blob: new Blob([out as unknown as BlobPart], { type: 'image/gif' }), name: `${base}-limpo.gif`, note: 'comentarios removidos' };
      }
    } catch {
      /* cai para o reencode */
    }

    if (ext === 'heic' || ext === 'heif') {
      try {
        const blob = await convertHeic(file);
        return { blob, name: `${base}-limpo.jpg`, note: 'HEIC convertido para JPEG' };
      } catch {
        /* cai para canvas */
      }
    }

    const target = ext === 'png' || ext === 'gif' || ext === 'bmp' ? 'image/png' : 'image/jpeg';
    const blob = await reencodeImage(file, target as 'image/png' | 'image/jpeg');
    return {
      blob,
      name: `${base}-limpo.${target === 'image/png' ? 'png' : 'jpg'}`,
      note: 'recodificado (metadados zerados)',
    };
  }

  throw new Error('formato não suportado');
}

export function canProcess(file: File): boolean {
  return kindOf(file) !== 'other';
}
