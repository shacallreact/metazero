// Servidor local: resolve links (yt-dlp + fallback), assina downloads e entrega os arquivos.
import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  disposition,
  friendlyError,
  grabToTemp,
  hasFfmpeg,
  hasLocalBinary,
  proxyStream,
  resolveMedia,
  ytdlpVersion,
} from './ytdlp.mjs';
import { scrapeMedia } from './scrape.mjs';
import { sign, verify } from './sign.mjs';
import { CLEANABLE_EXT, cleanMedia } from './strip.mjs';
import { cleanBufferWithExiftool, cleanFileWithExiftool, exiftoolVersion } from './exiftool.mjs';
import { phoneFileName } from './naming.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const PORT = Number(process.env.PORT || 8787);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

const MIME = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

function isHttp(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/* -------------------------------- health ------------------------------- */

app.get('/api/health', async (_req, res) => {
  const version = await ytdlpVersion();
  res.json({
    ok: true,
    ytdlp: version,
    localBinary: hasLocalBinary(),
    ffmpeg: await hasFfmpeg(),
    exiftool: await exiftoolVersion(),
    cookies: Boolean(process.env.YTDLP_COOKIES),
  });
});

/* -------------------------------- resolve ------------------------------ */

/** Sites em que o fallback de pagina (og:image) so traria capa/lixo: nao usar. */
const NO_SCRAPE = /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|twitter\.com|x\.com|facebook\.com|fb\.watch|vimeo\.com|redgifs\.com)$/i;

function withLinks(data, url) {
  const media = data.media.map((entry) => ({
    ...entry,
    items: entry.items.map((item) => {
      // nome curto no estilo de camera de celular: IMG_/VID_/AUD_AAAAMMDD_HHMMSS.ext
      const name = phoneFileName(item.kind, item.ext);
      const payload = item.direct
        ? { k: 'proxy', u: item.direct, n: name, r: entry.sourceUrl || url }
        : { k: 'grab', u: entry.sourceUrl || url, f: item.format || 'b', n: name };
      return { ...item, download: `/api/dl?t=${encodeURIComponent(sign(payload))}` };
    }),
  }));
  return { ...data, autoClean: true, media };
}

app.post('/api/resolve', async (req, res) => {
  const url = String(req.body?.url || '').trim();
  if (!isHttp(url)) {
    return res.status(400).json({ error: 'Cole um link http(s) válido.' });
  }

  const version = await ytdlpVersion();
  if (!version) {
    return res.status(503).json({
      error: 'yt-dlp não instalado. Rode: npm run setup:ytdlp',
      hint: 'setup',
    });
  }

  try {
    const data = await resolveMedia(url);
    return res.json(withLinks(data, url));
  } catch (err) {
    const host = hostOf(url);
    // fallback: leitura direta da pagina (fotos do Instagram/Pinterest e sites sem extractor)
    if (!NO_SCRAPE.test(host)) {
      try {
        const scraped = await scrapeMedia(url);
        return res.json(withLinks({ ...scraped, version, ffmpeg: await hasFfmpeg() }, url));
      } catch {
        /* usa o erro original do yt-dlp */
      }
    }
    return res.status(422).json({ error: friendlyError(err), host });
  }
});

/* -------------------------------- download ----------------------------- */

let active = 0;
const MAX_ACTIVE = 3;

app.get('/api/dl', async (req, res) => {
  const payload = verify(String(req.query.t || ''));
  if (!payload) return res.status(403).send('link expirado ou inválido');
  if (!isHttp(payload.u)) return res.status(400).send('origem inválida');
  if (active >= MAX_ACTIVE) return res.status(429).send('muitos downloads ao mesmo tempo, aguarde');

  active++;
  res.on('close', () => {
    active--;
  });

  try {
    if (payload.k === 'proxy') {
      const upstream = await proxyStream(payload.u, payload.r);
      const ct = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const typeExt = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'video/mp4': 'mp4',
        'video/webm': 'webm',
        'audio/mp4': 'm4a',
      }[ct];
      const nameExt = ((payload.n || '').split('.').pop() || '').toLowerCase();
      const ext = CLEANABLE_EXT.has(nameExt) ? nameExt : typeExt || nameExt;
      const total = Number(upstream.headers.get('content-length') || 0);
      res.setHeader('Content-Disposition', disposition(payload.n || `midia.${ext || 'bin'}`));
      res.setHeader('Content-Type', MIME[ext] || ct || 'application/octet-stream');

      // Arquivos muito grandes: repassa em streaming (sem buffer na memoria).
      if (total > 200 * 1024 * 1024 || !upstream.body) {
        if (total) res.setHeader('Content-Length', total);
        for await (const chunk of upstream.body || []) {
          if (!res.write(chunk)) await new Promise((r) => res.once('drain', r));
        }
        return res.end();
      }

      const raw = Buffer.from(await upstream.arrayBuffer());
      let data = raw;
      if (CLEANABLE_EXT.has(ext)) {
        try {
          data = Buffer.from(cleanMedia(new Uint8Array(raw), ext).data);
        } catch {
          data = raw;
        }
        // limpeza profunda com exiftool (quando disponivel); em falha mantem a limpeza em bytes
        try {
          const deep = await cleanBufferWithExiftool(data, ext);
          if (deep) data = deep;
        } catch {
          /* mantem data */
        }
      }
      res.setHeader('Content-Type', MIME[ext] || ct || 'application/octet-stream');
      res.setHeader('Content-Length', data.length);
      return res.end(data);
    }

    const grabbed = await grabToTemp(payload.u, payload.f, payload.n);
    const type = MIME[grabbed.ext] || 'application/octet-stream';
    const size = fs.statSync(grabbed.file).size;
    res.setHeader('X-Meta-Cleaned', grabbed.cleaned ? '1' : '0');
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', size);
    res.setHeader('Content-Disposition', disposition(grabbed.filename));
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(grabbed.file);
    let cleanedUp = false;
    const done = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      grabbed.cleanup();
    };
    stream.on('error', () => {
      if (!res.headersSent) res.status(500);
      res.end();
      done();
    });
    res.on('finish', done);
    res.on('close', () => {
      if (!res.writableEnded) stream.destroy();
      done();
    });
    stream.pipe(res);
  } catch (err) {
    if (!res.headersSent) res.status(502).send(friendlyError(err));
    else res.end();
  }
});

/* --------------------------- exiftool deep clean ------------------------- */

const EXIF_MAX_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

app.post('/api/exiftool', async (req, res) => {
  const version = await exiftoolVersion();
  if (!version) {
    return res.status(503).json({ error: 'exiftool não encontrado. Rode: npm run setup:exiftool' });
  }
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > EXIF_MAX_BYTES) return res.status(413).send('arquivo grande demais');

  const requested = String(req.query.name || 'arquivo.bin');
  const ext = ((requested.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin').slice(0, 8);
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'metazero-exif-'));
  const file = path.join(dir, `media.${ext}`);
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  };
  res.on('close', cleanup);

  try {
    let size = 0;
    let tooBig = false;
    const ws = fs.createWriteStream(file);
    const finished = new Promise((resolve, reject) => {
      ws.on('finish', resolve);
      ws.on('error', reject);
    });
    for await (const chunk of req) {
      size += chunk.length;
      if (size > EXIF_MAX_BYTES) {
        tooBig = true;
        break;
      }
      if (!ws.write(chunk)) await new Promise((resolve) => ws.once('drain', resolve));
    }
    ws.end();
    if (tooBig) {
      await finished.catch(() => {});
      cleanup();
      return res.status(413).send('arquivo grande demais');
    }
    await finished;
    if (!size) {
      cleanup();
      return res.status(400).send('corpo vazio');
    }
    const result = await cleanFileWithExiftool(file);
    if (!result.ok) {
      cleanup();
      return res.status(422).send(result.error || 'exiftool não conseguiu limpar');
    }
    const stat = await fsp.stat(file);
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('X-ExifTool', version);
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500);
      res.end();
      cleanup();
    });
    res.on('finish', cleanup);
    stream.pipe(res);
  } catch (err) {
    cleanup();
    if (!res.headersSent) res.status(500).send('falha na limpeza profunda');
    else res.end();
  }
});

/* --------------------------------- static ------------------------------ */

const dist = path.join(root, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`[metazero] API em http://localhost:${PORT}`);
  console.log(`[metazero] yt-dlp: ${hasLocalBinary() ? 'bin/ local' : 'PATH do sistema'} · ffmpeg: ${process.env.PATH ? 'verificando' : 'n/a'}`);
});
