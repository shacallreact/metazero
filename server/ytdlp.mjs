// Ponte com o yt-dlp: resolve links e baixa arquivos (video, foto, carrossel).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLEANABLE_EXT, cleanMedia } from './strip.mjs';
import { cleanFileWithExiftool } from './exiftool.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic']);

let versionCache = null;
let ffmpegCache = null;

function localBinary() {
  const name = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  return path.join(root, 'bin', name);
}

export function ytdlpPath() {
  const local = localBinary();
  return fs.existsSync(local) ? local : 'yt-dlp';
}

export function hasLocalBinary() {
  return fs.existsSync(localBinary());
}

function run(cmd, args, { timeout = 60000, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    let stdout = '';
    let stderr = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, timeout);

    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
      if (stdout.length > 24 * 1024 * 1024) child.kill('SIGKILL');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
      if (stderr.length > 64 * 1024) stderr = stderr.slice(-64 * 1024);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(Object.assign(err, { code: err.code || 'ENOENT' }));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return reject(new Error('TEMPO_ESGOTADO'));
      resolve({ code, stdout, stderr });
    });
  });
}

export async function ytdlpVersion() {
  if (versionCache) return versionCache;
  try {
    const { code, stdout } = await run(ytdlpPath(), ['--version'], { timeout: 20000 });
    if (code === 0 && stdout.trim()) versionCache = stdout.trim();
  } catch {
    /* mantem null e tenta de novo na proxima */
  }
  return versionCache;
}

export async function hasFfmpeg() {
  if (ffmpegCache !== null) return ffmpegCache;
  try {
    const { code } = await run('ffmpeg', ['-version'], { timeout: 10000 });
    ffmpegCache = code === 0;
  } catch {
    ffmpegCache = false;
  }
  return ffmpegCache;
}

function cookiesArgs() {
  const p = process.env.YTDLP_COOKIES;
  if (p && fs.existsSync(p)) return ['--cookies', p];
  return [];
}

function baseArgs() {
  return [
    '--no-warnings',
    '--no-progress',
    '--socket-timeout',
    '20',
    '--retries',
    '2',
    ...cookiesArgs(),
  ];
}

const FRIENDLY = [
  [/Sign in to confirm|confirm you.?re not a bot|cookies/i, 'A plataforma pediu verificação. Exporte seus cookies (cookies.txt) e defina YTDLP_COOKIES.'],
  [/login required|requires authentication|Private|not available for registered|logged-in/i, 'Conteúdo privado ou que exige login. Use cookies de uma conta com acesso.'],
  [/Unsupported URL|no suitable extractor/i, 'Link não suportado. Confira se é um post/vídeo público.'],
  [/is not a valid URL/i, 'Isso não parece um link válido.'],
  [/Video unavailable|This video is not available|has been removed|removed by/i, 'Conteúdo indisponível ou removido.'],
  [/HTTP Error 404/i, 'Página não encontrada (404).'],
  [/HTTP Error 403/i, 'A plataforma bloqueou a requisição (403). Tente novamente ou use cookies.'],
  [/HTTP Error 429|Too Many Requests/i, 'A plataforma limitou as requisições (429). Aguarde um pouco e tente de novo.'],
  [/getaddrinfo|Failed to resolve|Name or service not known|nodename nor servname/i, 'Não foi possível acessar esse domínio. Confira o link.'],
  [/Unable to download (?:JSON metadata|webpage)/i, 'A página não abriu para o servidor (login/bloqueio). Tente com cookies ou outro link.'],
  [/Requested format is not available/i, 'Formato não disponível para este item.'],
  [/TEMPO_ESGOTADO/, 'A plataforma demorou demais para responder. Tente de novo.'],
  [/ENOENT/, 'yt-dlp não encontrado. Rode: npm run setup:ytdlp'],
];

export function friendlyError(err) {
  const raw = `${err?.stderr || ''}\n${err?.message || ''}`;
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const errLine = lines.find((l) => /^ERROR:/i.test(l));
  const text = errLine || raw;
  for (const [re, msg] of FRIENDLY) {
    if (re.test(text)) return msg;
  }
  if (errLine) {
    return errLine
      .replace(/^ERROR:\s*/i, '')
      .replace(/^\[[^\]]+\]\s*/, '')
      .slice(0, 200);
  }
  return 'Falha ao resolver o link.';
}

function pickThumb(info) {
  if (info.thumbnail) return info.thumbnail;
  if (Array.isArray(info.thumbnails) && info.thumbnails.length) {
    const sorted = [...info.thumbnails].sort((a, b) => (b.width || 0) - (a.width || 0));
    return sorted[0]?.url || null;
  }
  return null;
}

function fmtLabel(f) {
  const h = f.height ? `${f.height}p` : f.format_note || f.format_id;
  const size = f.filesize || f.filesize_approx;
  const mb = size ? ` · ${(size / 1024 / 1024).toFixed(1)} MB` : '';
  return `${h}${mb}`;
}

function isSilentFormat(f) {
  return /-silent\./i.test(f.url || '') || /silent/i.test(`${f.format_id || ''} ${f.format_note || ''}`);
}

function bestProgressive(formats) {
  return formats
    .filter((f) => {
      if (f.ext !== 'mp4') return false;
      if (isSilentFormat(f)) return false;
      if (f.vcodec === 'none' || f.acodec === 'none') return false;
      // alguns extractors (RedGifs) devolvem MP4 direto sem codec declarado
      if (!f.vcodec && !f.acodec && !(f.height > 0)) return false;
      if (f.protocol && !/^https?$/i.test(f.protocol)) return false;
      return true;
    })
    .sort((a, b) => (b.height || 0) - (a.height || 0) || (b.tbr || 0) - (a.tbr || 0))[0];
}

function audioFormat(formats) {
  return formats
    .filter((f) => (!f.vcodec || f.vcodec === 'none') && f.acodec && f.acodec !== 'none')
    .sort((a, b) => (b.abr || 0) - (a.abr || 0))[0];
}

function isImageEntry(info) {
  const ext = (info.ext || '').toLowerCase();
  return IMAGE_EXT.has(ext) && (!info.vcodec || info.vcodec === 'none');
}

function buildItems(info, ffmpeg) {
  const items = [];
  // A variante "-silent.mp4" do RedGifs vem sem audio e com marca d'agua: nunca usar.
  const formats = (Array.isArray(info.formats) ? info.formats : []).filter((f) => !isSilentFormat(f));

  if (isImageEntry(info)) {
    items.push({
      kind: 'image',
      label: (info.ext || 'jpg').toUpperCase(),
      ext: info.ext || 'jpg',
      width: info.width || null,
      height: info.height || null,
      filesize: info.filesize || null,
      direct: info.url || null,
      format: null,
    });
    return items;
  }

  if (ffmpeg) {
    items.push({
      kind: 'video',
      label: 'Melhor qualidade (MP4)',
      ext: 'mp4',
      width: info.width || null,
      height: info.height || null,
      filesize: null,
      format: 'bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b[ext=mp4]/b',
    });
  }

  const progressive = bestProgressive(formats);
  if (progressive) {
    items.push({
      kind: 'video',
      label: `MP4 direto · ${fmtLabel(progressive)}`,
      ext: 'mp4',
      width: progressive.width || info.width || null,
      height: progressive.height || info.height || null,
      filesize: progressive.filesize || progressive.filesize_approx || null,
      format: progressive.format_id,
    });
  }

  if (!items.length) {
    items.push({
      kind: 'video',
      label: 'Melhor disponível',
      ext: info.ext || 'mp4',
      width: info.width || null,
      height: info.height || null,
      filesize: info.filesize || null,
      format: 'b',
    });
  }

  const audio = audioFormat(formats);
  if (ffmpeg && audio) {
    items.push({
      kind: 'audio',
      label: `Só áudio (M4A) · ${audio.abr ? Math.round(audio.abr) + ' kbps' : 'melhor'}`,
      ext: 'm4a',
      width: null,
      height: null,
      filesize: audio.filesize || audio.filesize_approx || null,
      format: audio.format_id,
    });
  }

  return items;
}

function entryTitle(info) {
  return (info.title || info.description || info.id || 'arquivo').toString().slice(0, 120);
}

export async function resolveMedia(url) {
  const version = await ytdlpVersion();
  if (!version) {
    const err = new Error('yt-dlp não encontrado');
    err.code = 'ENOENT';
    throw err;
  }
  const ffmpeg = await hasFfmpeg();

  const args = [...baseArgs(), '-J', '--flat-playlist', '--no-playlist', url];
  let res = await run(ytdlpPath(), args, { timeout: 75000 });

  // carrossel / playlist: refaz sem flat para obter formatos e URLs reais
  if (res.code === 0) {
    let info;
    try {
      info = JSON.parse(res.stdout);
    } catch {
      info = null;
    }
    if (info && (info._type === 'playlist' || Array.isArray(info.entries))) {
      const retry = await run(ytdlpPath(), [...baseArgs(), '-J', '--no-playlist', url], { timeout: 90000 });
      if (retry.code === 0) {
        try {
          const full = JSON.parse(retry.stdout);
          if (full && Array.isArray(full.entries)) info = full;
        } catch {
          /* mantem flat */
        }
      }
    }
    if (info) return normalize(info, { ffmpeg, url, version });
  }

  // segunda tentativa sem --no-playlist (alguns posts vem como playlist)
  res = await run(ytdlpPath(), [...baseArgs(), '-J', url], { timeout: 90000 });
  if (res.code !== 0) {
    const err = new Error(res.stderr || 'falha');
    err.stderr = res.stderr;
    throw err;
  }
  const info = JSON.parse(res.stdout);
  return normalize(info, { ffmpeg, url, version });
}

export function normalize(info, { ffmpeg, url, version }) {
  const entries = Array.isArray(info.entries) ? info.entries.filter(Boolean) : null;
  const title = entryTitle(info);
  const extractor = info.extractor_key || info.extractor || 'site';
  const thumbnail = pickThumb(info);
  const duration = info.duration || null;

  if (entries && entries.length) {
    const media = entries.map((e) => {
      const items = buildItems(e, ffmpeg);
      return {
        title: entryTitle(e),
        thumbnail: pickThumb(e),
        pageUrl: e.webpage_url || e.url || url,
        sourceUrl: e.webpage_url || e.url || url,
        items,
      };
    });
    return {
      title,
      extractor,
      thumbnail,
      duration,
      version,
      ffmpeg,
      isCollection: true,
      media,
    };
  }

  return {
    title,
    extractor,
    thumbnail,
    duration,
    version,
    ffmpeg,
    isCollection: false,
    media: [
      {
        title,
        thumbnail,
        pageUrl: info.webpage_url || url,
        sourceUrl: info.webpage_url || url,
        items: buildItems(info, ffmpeg),
      },
    ],
  };
}

/* ------------------------------- download ------------------------------ */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function safeName(name) {
  return (name || 'arquivo')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function disposition(filename) {
  const ascii = safeName(filename).replace(/[^\x20-\x7e]/g, '_');
  const utf8 = encodeURIComponent(filename);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

const AUDIO_VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'ts', '3gp', 'flv']);

async function hasAudioTrack(file) {
  try {
    const { code, stdout } = await run(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file],
      { timeout: 20000 },
    );
    if (code !== 0) return true; // sem ffprobe legivel: nao mexe no arquivo
    return stdout.trim().length > 0;
  } catch {
    return true;
  }
}

/** Se o video baixado nao tiver audio, acrescenta uma faixa silenciosa (video copiado). */
async function ensureAudioTrack(file, ext) {
  if (!AUDIO_VIDEO_EXT.has(ext)) return false;
  if (await hasAudioTrack(file)) return false;
  const tmp = file.replace(/(\.[a-z0-9]+)$/i, '.audio$1');
  const isMp4 = ext === 'mp4' || ext === 'mov' || ext === 'm4v';
  const audioCodec = ext === 'webm' ? ['-c:a', 'libopus', '-b:a', '96k'] : ['-c:a', 'aac', '-b:a', '128k'];
  const args = [
    '-y',
    '-v',
    'error',
    '-i',
    file,
    '-f',
    'lavfi',
    '-i',
    'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'copy',
    ...audioCodec,
    '-shortest',
    ...(isMp4 ? ['-movflags', '+faststart'] : []),
    tmp,
  ];
  const res = await run('ffmpeg', args, { timeout: 120000 });
  if (res.code !== 0) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    return false;
  }
  await fsp.rename(tmp, file);
  return true;
}

/** Baixa via yt-dlp para uma pasta temporaria e devolve o caminho final. */
export async function grabToTemp(url, format, suggestedName) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'metazero-'));
  const template = path.join(dir, 'media.%(ext)s');
  const args = [
    ...baseArgs(),
    '--no-playlist',
    '--no-part',
    '--no-simulate',
    '-f',
    format || 'b',
    '-o',
    template,
    '--print',
    'after_move:filepath',
    '--print',
    'after_move:filename',
    url,
  ];
  const res = await run(ytdlpPath(), args, { timeout: 10 * 60 * 1000 });
  if (res.code !== 0) {
    await fsp.rm(dir, { recursive: true, force: true });
    const err = new Error(res.stderr || 'falha no download');
    err.stderr = res.stderr;
    throw err;
  }
  const files = (await fsp.readdir(dir)).filter((f) => !f.endsWith('.part'));
  if (!files.length) {
    await fsp.rm(dir, { recursive: true, force: true });
    throw new Error('nenhum arquivo gerado');
  }
  const file = path.join(dir, files[0]);
  const ext = path.extname(files[0]).slice(1).toLowerCase() || 'bin';

  // Video sem faixa de audio (ex.: versao silenciosa do RedGifs) ganha audio silencioso.
  try {
    await ensureAudioTrack(file, ext);
  } catch {
    /* mantem o arquivo como veio */
  }

  // Limpeza automatica: entrega o arquivo ja sem metadados (em bytes + exiftool).
  let cleaned = false;
  if (CLEANABLE_EXT.has(ext)) {
    try {
      const raw = await fsp.readFile(file);
      const out = cleanMedia(new Uint8Array(raw), ext);
      if (out && out.data) {
        await fsp.writeFile(file, out.data);
        cleaned = true;
      }
    } catch {
      /* mantem o arquivo original */
    }
  }
  try {
    const deep = await cleanFileWithExiftool(file);
    if (deep.ok) cleaned = true;
  } catch {
    /* exiftool ausente ou falhou: mantem a limpeza em bytes */
  }

  const base = safeName(suggestedName || path.basename(files[0], path.extname(files[0])));
  const withExt = base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
  return {
    file,
    ext,
    filename: withExt,
    cleaned,
    cleanup: () => fsp.rm(dir, { recursive: true, force: true }).catch(() => {}),
  };
}

/** Proxy de URL direta (imagens de carrossel, CDNs). */
export async function proxyStream(targetUrl, referer) {
  const headers = { 'user-agent': UA, accept: '*/*' };
  if (referer) {
    try {
      headers.referer = new URL(referer).origin + '/';
    } catch {
      /* noop */
    }
  }
  const upstream = await fetch(targetUrl, { headers, redirect: 'follow' });
  if (!upstream.ok) {
    throw new Error(`origem respondeu ${upstream.status}`);
  }
  return upstream;
}

export { safeName, UA };
