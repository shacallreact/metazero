// Baixa o yt-dlp mais recente para ./bin (Windows, macOS ou Linux).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const binDir = path.join(root, 'bin');

function assetForPlatform() {
  const { platform, arch } = process;
  if (platform === 'win32') return arch === 'ia32' ? 'yt-dlp_x86.exe' : 'yt-dlp.exe';
  if (platform === 'darwin') return 'yt-dlp_macos';
  if (platform === 'linux') {
    if (arch === 'arm64') return 'yt-dlp_linux_aarch64';
    if (arch === 'arm') return 'yt-dlp_linux_armv7l';
    return 'yt-dlp_linux';
  }
  return 'yt-dlp';
}

const asset = assetForPlatform();
const outName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const outPath = path.join(binDir, outName);

if (fs.existsSync(outPath) && !process.argv.includes('--force')) {
  console.log(`[yt-dlp] já existe: ${outPath} (use --force para atualizar)`);
  process.exit(0);
}

const base = process.env.YTDLP_RELEASE_BASE || 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
const url = process.env.YTDLP_URL || `${base}/${asset}`;

await fsp.mkdir(binDir, { recursive: true });
console.log(`[yt-dlp] baixando ${url}`);

const res = await fetch(url, { redirect: 'follow' });
if (!res.ok) {
  console.error(`[yt-dlp] falhou (${res.status}). Baixe manualmente e salve em ${outPath}`);
  process.exit(1);
}
const buf = Buffer.from(await res.arrayBuffer());
if (buf.length < 1_000_000) {
  console.error(`[yt-dlp] arquivo suspeito (${buf.length} bytes). Abortado.`);
  process.exit(1);
}
await fsp.writeFile(outPath, buf);
if (process.platform !== 'win32') await fsp.chmod(outPath, 0o755);
console.log(`[yt-dlp] salvo: ${outPath} (${(buf.length / 1024 / 1024).toFixed(1)} MB)`);
