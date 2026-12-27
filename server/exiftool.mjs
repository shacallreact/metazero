// Limpeza profunda com o ExifTool (pasta exiftool-13.71_64 local, bin/ ou PATH).
// Remove todas as tags graváveis do arquivo (-all=), inclusive as que a limpeza
// em bytes do navegador/servidor não alcança (ex.: tags dentro de fluxos, PDF,
// formatos exóticos). Tudo roda no servidor local da própria máquina.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const WIN = process.platform === 'win32';
const EXE = WIN ? 'exiftool.exe' : 'exiftool';

let pathResolved = false;
let cachedPath = null;
let versionResolved = false;
let cachedVersion = null;

function findInDir(dir, depth) {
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
      try {
        fs.copyFileSync(path.join(dir, raw), target);
        return target;
      } catch {
        return path.join(dir, raw);
      }
    }
  } else if (files.includes('exiftool')) {
    return path.join(dir, 'exiftool');
  }
  if (depth <= 0) return null;
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'exiftool_files') continue;
    const found = findInDir(path.join(dir, e.name), depth - 1);
    if (found) return found;
  }
  return null;
}

/** Caminho do executável do ExifTool (ou null se não estiver disponível). */
export function exiftoolPath() {
  if (pathResolved) return cachedPath;
  pathResolved = true;

  const envPath = process.env.EXIFTOOL_PATH;
  if (envPath) {
    if (fs.existsSync(envPath)) {
      cachedPath = envPath;
      return cachedPath;
    }
    // se apontar para a pasta do pacote, procura dentro
    try {
      if (fs.statSync(envPath).isDirectory()) {
        const found = findInDir(envPath, 3);
        if (found) {
          cachedPath = found;
          return cachedPath;
        }
      }
    } catch {
      /* ignora e segue para os outros locais */
    }
  }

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
      const found = findInDir(path.join(base, name), 4);
      if (found) {
        cachedPath = found;
        return cachedPath;
      }
    }
  }

  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    const cand = path.join(dir, EXE);
    if (fs.existsSync(cand)) {
      cachedPath = cand;
      return cachedPath;
    }
  }
  return null;
}

function runExiftool(args, { timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const bin = exiftoolPath();
    if (!bin) {
      reject(Object.assign(new Error('exiftool ausente'), { code: 'ENOENT' }));
      return;
    }
    const child = spawn(bin, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, timeout);
    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
      if (stdout.length > 1024 * 1024) child.kill('SIGKILL');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
      if (stderr.length > 64 * 1024) stderr = stderr.slice(-64 * 1024);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) reject(new Error('exiftool: tempo esgotado'));
      else resolve({ code, stdout, stderr });
    });
  });
}

export async function exiftoolVersion() {
  if (versionResolved) return cachedVersion;
  versionResolved = true;
  if (!exiftoolPath()) {
    cachedVersion = null;
    return null;
  }
  try {
    const { code, stdout } = await runExiftool(['-ver'], { timeout: 15000 });
    const first = stdout.trim().split(/\s+/)[0];
    cachedVersion = code === 0 && first ? first : null;
  } catch {
    cachedVersion = null;
  }
  return cachedVersion;
}

export async function hasExiftool() {
  return Boolean(await exiftoolVersion());
}

/** Remove todas as tags graváveis de um arquivo já salvo em disco (in-place). */
export async function cleanFileWithExiftool(filePath) {
  if (!exiftoolPath()) return { ok: false, error: 'exiftool ausente' };
  try {
    const { code, stderr } = await runExiftool(['-all=', '-overwrite_original', '-m', '-q', '-q', filePath], {
      timeout: 120000,
    });
    return { ok: code === 0, error: code === 0 ? undefined : stderr.trim().slice(0, 200) || `exit ${code}` };
  } catch (err) {
    return { ok: false, error: err?.message || 'falha no exiftool' };
  }
}

/** Limpa um buffer pequeno/médio via arquivo temporário. Devolve null se não der. */
export async function cleanBufferWithExiftool(buf, ext = 'bin') {
  if (!exiftoolPath()) return null;
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'metazero-exif-'));
  const safeExt = String(ext || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const file = path.join(dir, `media.${safeExt}`);
  try {
    await fsp.writeFile(file, buf);
    const res = await cleanFileWithExiftool(file);
    if (!res.ok) return null;
    return await fsp.readFile(file);
  } catch {
    return null;
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
