// Localiza/normaliza o ExifTool 64-bit (exiftool-13.71_64) ou baixa o pacote para ./bin.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';

function findExe(dir, depth) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const files = entries.filter((e) => e.isFile()).map((e) => e.name);
  if (WIN) {
    if (files.includes('exiftool.exe')) return path.join(dir, 'exiftool.exe');
    const raw = files.find((n) => /^exiftool\(-k\)\.exe$/i.test(n));
    if (raw) {
      // o pacote original vem como exiftool(-k).exe; sem renomear ele pausa no fim
      const target = path.join(dir, 'exiftool.exe');
      fs.copyFileSync(path.join(dir, raw), target);
      return target;
    }
  } else if (files.includes('exiftool')) {
    return path.join(dir, 'exiftool');
  }
  if (depth <= 0) return null;
  for (const e of entries) {
    if (!e.isDirectory() || e.name === 'exiftool_files' || e.name === 'node_modules') continue;
    const found = findExe(path.join(dir, e.name), depth - 1);
    if (found) return found;
  }
  return null;
}

function findInstalled() {
  for (const base of [root, path.join(root, 'bin')]) {
    let dirs = [];
    try {
      dirs = fs
        .readdirSync(base, { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^exiftool/i.test(e.name))
        .map((e) => e.name);
    } catch {
      /* pasta inexistente */
    }
    for (const name of dirs) {
      const exe = findExe(path.join(base, name), 4);
      if (exe) return exe;
    }
    const direct = path.join(base, WIN ? 'exiftool.exe' : 'exiftool');
    if (fs.existsSync(direct)) return direct;
  }
  return null;
}

async function download() {
  const version = process.env.EXIFTOOL_VERSION || '13.71';
  const url = process.env.EXIFTOOL_URL || `https://exiftool.org/exiftool-${version}_64.zip`;
  const binDir = path.join(root, 'bin');
  const dest = path.join(binDir, `exiftool-${version}_64`);
  await fsp.mkdir(dest, { recursive: true });
  console.log(`[exiftool] baixando ${url}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    console.error(`[exiftool] falhou (${res.status}). Baixe manualmente o pacote 64-bit e extraia em ${dest}`);
    process.exit(1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 200_000) {
    console.error(`[exiftool] arquivo suspeito (${buf.length} bytes). Abortado.`);
    process.exit(1);
  }
  const zip = path.join(binDir, `exiftool-${version}_64.zip`);
  await fsp.writeFile(zip, buf);
  const extract =
    process.platform === 'win32'
      ? spawnSync(
          'powershell',
          [
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-Command',
            `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`,
          ],
          { stdio: 'inherit' },
        )
      : spawnSync('unzip', ['-q', '-o', zip, '-d', dest], { stdio: 'inherit' });
  if (extract.status !== 0) {
    console.error('[exiftool] não foi possível extrair o zip (use unzip/Expand-Archive).');
    process.exit(1);
  }
  await fsp.rm(zip, { force: true }).catch(() => {});
  return findExe(dest, 4);
}

let exe = process.argv.includes('--force') ? null : findInstalled();
if (!exe) exe = await download();
if (!exe) {
  console.error('[exiftool] executável não encontrado após a extração.');
  process.exit(1);
}
if (!WIN) await fsp.chmod(exe, 0o755).catch(() => {});
const ver = spawnSync(exe, ['-ver'], { encoding: 'utf8' });
const version = (ver.stdout || '').trim().split(/\s+/)[0] || '?';
console.log(`[exiftool] pronto: ${exe} (versão ${version})`);
