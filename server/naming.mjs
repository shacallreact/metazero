// Nomes no padrao de camera de celular (espelho de src/lib/naming.ts).
const PREFIX = { image: 'IMG', video: 'VID', audio: 'AUD', document: 'DOC', file: 'ARQ' };

// Ultimo segundo usado (epoch em segundos): chamadas no mesmo segundo avancam 1 s.
let lastSecond = 0;

const pad = (n, size = 2) => String(n).padStart(size, '0');

export function cameraStamp(when) {
  return (
    `${when.getFullYear()}${pad(when.getMonth() + 1)}${pad(when.getDate())}_` +
    `${pad(when.getHours())}${pad(when.getMinutes())}${pad(when.getSeconds())}`
  );
}

/** Nome unico e monotono no estilo de camera de celular. */
export function phoneFileName(kind, ext, when = new Date()) {
  let second = Math.floor(when.getTime() / 1000);
  if (second <= lastSecond) second = lastSecond + 1;
  lastSecond = second;
  const cleanExt = String(ext || 'bin').replace(/^\./, '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  return `${PREFIX[kind] || 'ARQ'}_${cameraStamp(new Date(second * 1000))}.${cleanExt}`;
}
