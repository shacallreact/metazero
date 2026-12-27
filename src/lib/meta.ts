// Leitura de metadados para exibicao antes/depois da limpeza.
import exifr from 'exifr';
import { PDFDocument } from 'pdf-lib';
import { fourcc, u32be, latin1, formatBytes } from './bytes';

export interface MetaRow {
  group: string;
  key: string;
  value: string;
}

const MAX_ROWS = 400;

function push(rows: MetaRow[], group: string, key: string, value: unknown) {
  if (rows.length >= MAX_ROWS) return;
  if (value === undefined || value === null || value === '') return;
  let text: string;
  if (value instanceof Date) text = value.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  else if (typeof value === 'number') text = Number.isInteger(value) ? String(value) : value.toFixed(4);
  else if (typeof value === 'object') {
    if (Array.isArray(value)) text = value.map((v) => String(v)).join(', ');
    else if ('length' in (value as any) && typeof (value as any).length === 'number' && '0' in (value as any)) {
      text = Array.from(value as any).join(', ');
    } else {
      try {
        text = JSON.stringify(value);
      } catch {
        return;
      }
    }
  } else text = String(value);
  if (text.length > 220) text = text.slice(0, 217) + '...';
  rows.push({ group, key, value: text });
}

function gpsToText(gps: any): string | null {
  if (!gps || typeof gps.latitude !== 'number') return null;
  return `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)}`;
}

export async function readImageMeta(file: File): Promise<MetaRow[]> {
  const rows: MetaRow[] = [];
  let parsed: any = null;
  try {
    parsed = await exifr.parse(file, {
      tiff: true,
      xmp: true,
      iptc: true,
      jfif: true,
      ihdr: true,
      gps: true,
      mergeOutput: false,
      translateValues: true,
      reviveValues: true,
      sanitize: false,
    });
  } catch {
    parsed = null;
  }

  if (parsed && typeof parsed === 'object') {
    const sections: Array<[string, any]> = [
      ['EXIF / TIFF', parsed.ifd0 || parsed.tiff || null],
      ['EXIF', parsed.exif || parsed.ExifIFD || null],
      ['GPS', parsed.gps || null],
      ['XMP', parsed.xmp || null],
      ['IPTC', parsed.iptc || null],
      ['JFIF', parsed.jfif || null],
      ['PNG', parsed.ihdr || null],
    ];
    // formato "mergeOutput: false" devolve chaves por grupo
    for (const [group, obj] of sections) {
      if (!obj || typeof obj !== 'object') continue;
      for (const [k, v] of Object.entries(obj)) {
        if (k === 'latitude' || k === 'longitude') continue;
        push(rows, group, k, v);
      }
    }
    // formato achatado (fallback)
    if (!rows.length) {
      for (const [k, v] of Object.entries(parsed)) {
        if (k === 'latitude' || k === 'longitude') continue;
        push(rows, 'Metadados', k, v);
      }
    }
    const gps = gpsToText(parsed.gps);
    if (gps) rows.unshift({ group: 'GPS', key: 'Coordenadas', value: gps });
  }

  // varredura bruta de strings de GPS/XMP que o parser possa ter perdido
  const head = new Uint8Array(await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer());
  const text = latin1(head);
  if (!rows.some((r) => r.group === 'GPS')) {
    const m = text.match(/<xmp:CreatorTool>([^<]{1,120})</);
    if (m) rows.push({ group: 'XMP', key: 'CreatorTool (bruto)', value: m[1] });
  }
  if (rows.length) {
    rows.unshift({ group: 'Arquivo', key: 'Tamanho', value: formatBytes(file.size) });
  }
  return rows;
}

export async function readPdfMeta(file: File): Promise<MetaRow[]> {
  const rows: MetaRow[] = [];
  rows.push({ group: 'Arquivo', key: 'Tamanho', value: formatBytes(file.size) });
  try {
    const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
    const add = (k: string, v: string | undefined) => {
      if (v && v.trim()) rows.push({ group: 'PDF', key: k, value: v });
    };
    add('Título', doc.getTitle());
    add('Autor', doc.getAuthor());
    add('Assunto', doc.getSubject());
    add('Palavras-chave', doc.getKeywords());
    add('Criador', doc.getCreator());
    add('Produtor', doc.getProducer());
    const cd = doc.getCreationDate();
    if (cd) add('Criação', cd.toISOString());
    const md = doc.getModificationDate();
    if (md) add('Modificação', md.toISOString());
    rows.push({ group: 'PDF', key: 'Páginas', value: String(doc.getPageCount()) });

    const bytes = new Uint8Array(await file.arrayBuffer());
    const raw = latin1(bytes);
    const xmp = raw.indexOf('<?xpacket');
    if (xmp >= 0) rows.push({ group: 'XMP', key: 'Pacote XMP embutido', value: 'presente' });
    const producers = raw.match(/\/Producer\s*\(([^)]{1,120})\)/g) || [];
    if (producers.length > 1) {
      rows.push({ group: 'PDF', key: 'Blocos /Producer encontrados', value: String(producers.length) });
    }
  } catch {
    rows.push({ group: 'PDF', key: 'Leitura', value: 'estrutura não reconhecida' });
  }
  return rows;
}

export async function readVideoMeta(file: File): Promise<MetaRow[]> {
  const rows: MetaRow[] = [];
  rows.push({ group: 'Arquivo', key: 'Tamanho', value: formatBytes(file.size) });

  const duration = await probeDuration(file);
  if (duration) rows.push({ group: 'Vídeo', key: 'Duração', value: `${duration.toFixed(2)} s` });

  const bytes = new Uint8Array(await file.slice(0, Math.min(file.size, 4 * 1024 * 1024)).arrayBuffer());
  if (fourcc(bytes, 4) === 'ftyp') {
    rows.push({ group: 'Container', key: 'Marca', value: latin1(bytes, 8, 12) });
    const atoms: string[] = [];
    let o = 0;
    while (o + 8 <= bytes.length && atoms.length < 20) {
      const size = u32be(bytes, o);
      const type = fourcc(bytes, o + 4);
      if (size < 8) break;
      atoms.push(type);
      o += size;
    }
    rows.push({ group: 'Container', key: 'Átomos de topo', value: atoms.join(' · ') });
  }

  const raw = latin1(bytes);
  const seen = new Set<string>();
  const patterns: Array<[string, RegExp]> = [
    ['Data de criação', /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g],
    ['Software', /(?:Lavf|Lavc|HandBrake|Adobe|Final ?Cut|iMovie|CapCut|FFmpeg)[\w./ -]{0,40}/g],
    ['Dispositivo', /(?:iPhone|Galaxy|Pixel|GoPro|DJI|Insta360)[\w ]{0,30}/g],
  ];
  for (const [label, re] of patterns) {
    const found = raw.match(re) || [];
    for (const f of found) {
      const v = f.trim();
      if (!v || seen.has(label + v)) continue;
      seen.add(label + v);
      rows.push({ group: 'Vídeo', key: label, value: v });
      if (rows.length > 60) break;
    }
  }
  const gpsHint = raw.match(/([+-]\d{1,3}\.\d{4,})[^\d+-]{1,8}([+-]\d{1,3}\.\d{4,})/);
  if (gpsHint) rows.push({ group: 'GPS', key: 'Coordenadas (bruto)', value: `${gpsHint[1]}, ${gpsHint[2]}` });

  if (rows.length <= 1) {
    rows.push({ group: 'Vídeo', key: 'Observação', value: 'container sem tags legíveis na amostra' });
  }
  return rows;
}

/** Dimensoes exibidas do video (ja considerando a rotacao do arquivo). */
export function probeVideoSize(file: Blob): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      resolve(v.videoWidth > 0 && v.videoHeight > 0 ? { w: v.videoWidth, h: v.videoHeight } : null);
    };
    v.onloadedmetadata = finish;
    v.onerror = finish;
    setTimeout(finish, 5000);
    v.src = url;
  });
}

export function probeDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    let done = false;
    const finish = (d: number) => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.onloadedmetadata = () => finish(Number.isFinite(v.duration) ? v.duration : 0);
    v.onerror = () => finish(0);
    setTimeout(() => finish(Number.isFinite(v.duration) ? v.duration : 0), 8000);
    v.src = url;
  });
}
