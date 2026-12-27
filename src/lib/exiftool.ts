// Limpeza profunda no servidor local via ExifTool (opcional).
// Se a API local nao estiver rodando, o pipeline segue com a limpeza do navegador.
let cachedOk = false;
let cachedAt = 0;
let pending: Promise<boolean> | null = null;

async function probeServer(): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1200);
  try {
    const r = await fetch('/api/health', { headers: { accept: 'application/json' }, signal: ctrl.signal });
    if (!r.ok) return false;
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const data = await r.json();
    return Boolean(data && data.ok && data.exiftool);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function serverHasExiftool(): Promise<boolean> {
  // cache dos dois estados por 60 s: em lote, um servidor fora nao adiciona espera por arquivo
  if (Date.now() - cachedAt < 60000) return Promise.resolve(cachedOk);
  if (!pending) {
    pending = probeServer()
      .then((ok) => {
        cachedOk = ok;
        cachedAt = Date.now();
        return ok;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** Envia o arquivo já limpo para o exiftool local e devolve a versão sem tags (ou null). */
export async function deepCleanWithExiftool(blob: Blob, fileName: string): Promise<Blob | null> {
  if (!blob.size) return null;
  if (!(await serverHasExiftool())) return null;
  try {
    const r = await fetch(`/api/exiftool?name=${encodeURIComponent(fileName)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: blob,
    });
    if (!r.ok) return null;
    const out = await r.blob();
    if (!out.size) return null;
    return new Blob([out], { type: blob.type || out.type });
  } catch {
    return null;
  }
}
