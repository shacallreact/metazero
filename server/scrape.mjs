// Fallback quando o yt-dlp nao extrai: le a pagina e pega midia direta (og:image, JSON embutido).
import { UA } from './ytdlp.mjs';

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/');
}

function extOf(url) {
  try {
    const p = new URL(url).pathname;
    const m = p.match(/\.([a-z0-9]{2,5})$/i);
    return m ? m[1].toLowerCase() : '';
  } catch {
    return '';
  }
}

function addUrl(set, raw) {
  if (!raw || typeof raw !== 'string') return;
  let u = decodeEntities(raw.trim());
  if (!/^https?:\/\//i.test(u)) return;
  u = u.split('?')[0].replace(/\\+$/, '');
  if (u.length > 2000) return;
  set.add(u);
}

export async function scrapeMedia(url) {
  const res = await fetch(url, {
    headers: {
      'user-agent': UA,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
    },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`página respondeu ${res.status}`);
  const html = await res.text();
  if (!html) throw new Error('página vazia');

  const found = new Set();

  // meta tags
  const metaRe = /<meta[^>]+(?:property|name)=["'](og:(?:image|video|video:secure_url|image:secure_url)|twitter:image)["'][^>]*>/gi;
  let m;
  while ((m = metaRe.exec(html))) {
    const tag = m[0];
    const content = tag.match(/content=["']([^"']+)["']/i);
    if (content) addUrl(found, content[1]);
  }

  // JSON embutido (Instagram, Pinterest, TikTok)
  const keys = ['display_url', 'video_url', 'contentUrl', 'thumbnailUrl', 'src', 'url', 'orig'];
  for (const key of keys) {
    const re = new RegExp(`"${key}"\\s*:\\s*"([^"]{20,2000})"`, 'g');
    let k;
    let guard = 0;
    while ((k = re.exec(html)) && guard++ < 400) {
      addUrl(found, k[1]);
    }
    const reObj = new RegExp(`"${key}"\\s*:\\s*\\{\\s*"url"\\s*:\\s*"([^"]{20,2000})"`, 'g');
    let j;
    guard = 0;
    while ((j = reObj.exec(html)) && guard++ < 200) {
      addUrl(found, j[1]);
    }
  }

  // URLs soltas de CDNs conhecidas
  const cdnRe = /https?:\/\/[^\s"'\\<>]*(?:pinimg\.com\/originals|cdninstagram\.com|fbcdn\.net|tiktokcdn[^\s"'\\<>]*)[^\s"'\\<>]*/gi;
  let c;
  let guard = 0;
  while ((c = cdnRe.exec(html)) && guard++ < 200) {
    addUrl(found, c[0]);
  }

  const urls = [...found].filter((u) => !/\.(css|js|woff2?|svg|ico)(\?|$)/i.test(u));
  if (!urls.length) throw new Error('nenhuma mídia encontrada na página');

  const titleTag = html.match(/<meta[^>]+property=["']og:title["'][^>]*>/i);
  const titleContent = titleTag && titleTag[0].match(/content=["']([^"']{1,200})["']/i);
  const title = titleContent ? decodeEntities(titleContent[1]) : 'mídia';

  // prioriza originais e videos
  const classify = (u) => {
    const ext = extOf(u);
    if (IMAGE_EXT.has(ext)) return 'image';
    if (['mp4', 'webm', 'm4v', 'mov'].includes(ext)) return 'video';
    if (ext === 'm3u8' || ext === 'mpd' || ext === 'ts') return null;
    if (!ext) {
      if (/\.(?:mp4|webm)/i.test(u) || /\/video\//i.test(u)) return 'video';
      if (/\/images?\//i.test(u) || /image/i.test(u)) return 'image';
    }
    return null;
  };
  const score = (u) => {
    let s = 0;
    if (/orig|originals/.test(u)) s += 3;
    if (/\.mp4(\?|$)/i.test(u)) s += 4;
    if (/video/i.test(u) && /\.(?:mp4|webm)/i.test(u)) s += 1;
    if (IMAGE_EXT.has(extOf(u))) s += 1;
    if (/thumb|avatar|profile|150x150|s150x150|\.m3u8/i.test(u)) s -= 6;
    return s;
  };
  urls.sort((a, b) => score(b) - score(a));

  const seen = new Set();
  const media = [];
  for (const u of urls.slice(0, 30)) {
    const ext = extOf(u);
    const kind = classify(u);
    if (!kind) continue;
    const dedupeKey = u.replace(/[?#].*$/, '');
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    media.push({
      title,
      thumbnail: kind === 'image' ? u : null,
      pageUrl: url,
      sourceUrl: url,
      items: [
        {
          kind,
          label: kind === 'video' ? 'Vídeo (arquivo direto)' : `${(ext || 'img').toUpperCase()} (arquivo direto)`,
          ext: ext || (kind === 'video' ? 'mp4' : 'jpg'),
          width: null,
          height: null,
          filesize: null,
          format: null,
          direct: u,
        },
      ],
    });
    if (media.length >= 20) break;
  }

  if (!media.length) throw new Error('nenhuma mídia encontrada na página');

  return {
    title,
    extractor: 'scraper',
    thumbnail: media[0].thumbnail,
    duration: null,
    isCollection: media.length > 1,
    media,
  };
}
