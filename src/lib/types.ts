import type { Kind } from './pipeline';
import type { MetaRow } from './meta';

export interface TrimRange {
  start: number;
  end: number;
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
  meta?: MetaRow[] | null;
  metaAfter?: MetaRow[] | null;
  metaLoading?: boolean;
}

export interface Toast {
  id: number;
  text: string;
  err?: boolean;
}
