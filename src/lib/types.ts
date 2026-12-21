import type { Kind } from './pipeline';
import type { MetaRow } from './meta';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TrimRange {
  start: number;
  end: number;
  crop?: CropRect | null;
}

/** Região retangular em coordenadas normalizadas (0..1) do vídeo original. */
export interface WatermarkRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WatermarkMark {
  regions: WatermarkRegion[];
  /** Dimensões do vídeo usadas para converter as regiões em pixels. */
  width: number;
  height: number;
}

export interface Entry {
  id: string;
  file: File;
  kind: Kind;
  selected: boolean;
  status: 'idle' | 'working' | 'done' | 'error';
  progress: number;
  error?: string;
  result?: { blob: Blob; name: string; note?: string };
  trim?: TrimRange | null;
  watermark?: WatermarkMark | null;
  meta?: MetaRow[] | null;
  metaAfter?: MetaRow[] | null;
  metaLoading?: boolean;
}

export interface Toast {
  id: number;
  text: string;
  err?: boolean;
}
