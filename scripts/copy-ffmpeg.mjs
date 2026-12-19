// Copia o core do ffmpeg.wasm para /public/ffmpeg para ser servido estaticamente.
// Roda no postinstall. Se os arquivos nao existirem, apenas avisa.
import { mkdir, copyFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const dest = join(process.cwd(), 'public', 'ffmpeg');
await mkdir(dest, { recursive: true });

// Build ESM: o worker do @ffmpeg/ffmpeg roda como module worker e faz import() dinamico.
// O build UMD nao expoe default export, entao o ESM e o que funciona no Vite.
const targets = [
  ['node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js', 'ffmpeg-core.js'],
  ['node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm', 'ffmpeg-core.wasm'],
];

for (const [src, name] of targets) {
  const out = join(dest, name);
  try {
    await copyFile(src, out);
    const s = await stat(out);
    console.log(`[ffmpeg] ${name} -> public/ffmpeg (${(s.size / 1024 / 1024).toFixed(1)} MB)`);
  } catch {
    console.warn(`[ffmpeg] nao encontrado: ${src} (rode npm install novamente)`);
  }
}
