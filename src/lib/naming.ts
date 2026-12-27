// Nomes no padrao de camera de celular (IMG_/VID_/AUD_/DOC_AAAAMMDD_HHMMSS.ext).
export type CameraKind = 'image' | 'video' | 'audio' | 'document' | 'file';

const PREFIX: Record<CameraKind, string> = {
  image: 'IMG',
  video: 'VID',
  audio: 'AUD',
  document: 'DOC',
  file: 'ARQ',
};

// Guarda o ultimo segundo usado (epoch em segundos), nao milissegundos:
// arquivos processados no mesmo segundo precisam avancar 1 s para nao colidir.
let lastSecond = 0;

function pad(n: number, size = 2): string {
  return String(n).padStart(size, '0');
}

export function cameraStamp(when: Date): string {
  return (
    `${when.getFullYear()}${pad(when.getMonth() + 1)}${pad(when.getDate())}_` +
    `${pad(when.getHours())}${pad(when.getMinutes())}${pad(when.getSeconds())}`
  );
}

/** Gera um nome unico e monotono no estilo de camera de celular. */
export function phoneFileName(kind: CameraKind, ext: string, when: Date = new Date()): string {
  let second = Math.floor(when.getTime() / 1000);
  if (second <= lastSecond) second = lastSecond + 1;
  lastSecond = second;
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || 'bin';
  return `${PREFIX[kind] || 'ARQ'}_${cameraStamp(new Date(second * 1000))}.${cleanExt}`;
}
