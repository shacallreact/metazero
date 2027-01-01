// Cliente da API local de download (server/index.mjs).

export interface DlItem {
  kind: 'video' | 'image' | 'audio' | string;
  label: string;
  ext: string;
  width: number | null;
  height: number | null;
  filesize: number | null;
  download: string;
}

export interface DlEntry {
  title: string;
  thumbnail: string | null;
  pageUrl: string;
  sourceUrl: string;
  items: DlItem[];
}

export interface DlResult {
  title: string;
  extractor: string;
  thumbnail: string | null;
  duration: number | null;
  isCollection: boolean;
  media: DlEntry[];
  version?: string;
  ffmpeg?: boolean;
  /** O servidor ja remove metadados de cada arquivo antes de entregar. */
  autoClean?: boolean;
}

export interface Health {
  ok: boolean;
  ytdlp: string | null;
  localBinary: boolean;
  ffmpeg: boolean;
  exiftool?: string | null;
  cookies: boolean;
}

export async function checkHealth(): Promise<Health | null> {
  try {
    const r = await fetch('/api/health', { headers: { accept: 'application/json' } });
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    return (await r.json()) as Health;
  } catch {
    return null;
  }
}

export class ResolveError extends Error {
  hint?: string;
  constructor(message: string, hint?: string) {
    super(message);
    this.hint = hint;
  }
}

export async function resolveUrl(url: string): Promise<DlResult> {
  let r: Response;
  try {
    r = await fetch('/api/resolve', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ url }),
    });
  } catch {
    throw new ResolveError('Servidor local offline. Rode "npm run dev" (ou "npm run server") na pasta do projeto.', 'offline');
  }

  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new ResolveError('API não respondeu (servidor local não está rodando).', 'offline');
  }

  const data = await r.json();
  if (!r.ok) {
    throw new ResolveError(data?.error || `falha (${r.status})`, data?.hint);
  }
  return data as DlResult;
}

export function platformOf(url: string): { id: string; name: string } {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { id: 'other', name: 'Link' };
  }
  if (/youtube\.com|youtu\.be/.test(host)) return { id: 'youtube', name: 'YouTube' };
  if (/tiktok\.com/.test(host)) return { id: 'tiktok', name: 'TikTok' };
  if (/pinterest\./.test(host)) return { id: 'pinterest', name: 'Pinterest' };
  if (/instagram\.com/.test(host)) return { id: 'instagram', name: 'Instagram' };
  if (/twitter\.com|x\.com/.test(host)) return { id: 'x', name: 'X / Twitter' };
  if (/facebook\.com|fb\.watch/.test(host)) return { id: 'facebook', name: 'Facebook' };
  if (/redgifs\.com/.test(host)) return { id: 'redgifs', name: 'RedGifs' };
  if (/kwai\.|snackvideo\.|likee\./.test(host)) return { id: 'short', name: 'Vídeo curto' };
  return { id: 'other', name: host.replace(/^www\./, '') || 'Link' };
}

export function filenameFromDisposition(cd: string | null, fallback = 'midia'): string {
  if (!cd) return fallback;
  const star = cd.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (star && star[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* cai para filename simples */
    }
  }
  const plain = cd.match(/filename\s*=\s*"([^"]+)"/i) || cd.match(/filename\s*=\s*([^;]+)/i);
  return plain && plain[1] ? plain[1].trim() : fallback;
}

export interface FetchedFile {
  blob: Blob;
  name: string;
}

/** Baixa o arquivo via fetch (com progresso) e devolve Blob + nome sugerido. */
export async function fetchWithProgress(
  url: string,
  onProgress?: (ratio: number) => void,
): Promise<FetchedFile> {
  const r = await fetch(url);
  if (!r.ok) {
    let msg = '';
    try {
      msg = (await r.text()).slice(0, 200);
    } catch {
      /* noop */
    }
    throw new Error(msg || `falha no download (${r.status})`);
  }
  const type = r.headers.get('content-type') || 'application/octet-stream';
  const name = filenameFromDisposition(r.headers.get('content-disposition'));
  const total = Number(r.headers.get('content-length') || 0);

  if (!r.body) {
    return { blob: await r.blob(), name };
  }

  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      if (onProgress && total > 0) onProgress(Math.min(1, received / total));
    }
  }
  if (onProgress) onProgress(1);
  return { blob: new Blob(chunks as BlobPart[], { type }), name };
}

export function kindLabel(kind: string): string {
  if (kind === 'video') return 'VÍDEO';
  if (kind === 'image') return 'FOTO';
  if (kind === 'audio') return 'ÁUDIO';
  return 'ARQ';
}
