import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkHealth,
  fetchWithProgress,
  kindLabel,
  platformOf,
  resolveUrl,
  ResolveError,
  type DlItem,
  type DlResult,
  type Health,
} from '../lib/downloader';
import { downloadBlob, formatBytes, formatTime } from '../lib/bytes';
import { IconLink, IconVideo, IconPhoto, IconAudio, IconDownload, IconZip, IconX } from './Icons';

const PLATFORMS = ['YouTube', 'TikTok', 'Pinterest', 'Instagram', 'X / Twitter', 'Facebook', 'RedGifs'];

function extractUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[).,;]+$/, '') : null;
}

function kindIcon(kind: string) {
  if (kind === 'image') return <IconPhoto />;
  if (kind === 'audio') return <IconAudio />;
  return <IconVideo />;
}

interface DlState {
  state: 'work' | 'done' | 'err';
  p: number;
}

export default function Downloader() {
  const [health, setHealth] = useState<Health | null | undefined>(undefined);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | undefined>(undefined);
  const [result, setResult] = useState<DlResult | null>(null);
  const [dl, setDl] = useState<Record<string, DlState>>({});
  const [batch, setBatch] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refreshHealth = useCallback(async () => {
    setHealth(await checkHealth());
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    setDl({});
    setBatch(false);
  }, [result]);

  const detected = url.trim() ? platformOf(extractUrl(url) || url) : null;

  const analyze = useCallback(
    async (raw?: string) => {
      const source = (raw ?? url).trim();
      const clean = extractUrl(source);
      if (!clean) {
        setError('Cole um link válido (começando com http:// ou https://).');
        setHint(undefined);
        return;
      }
      if (raw !== undefined) setUrl(clean);
      setBusy(true);
      setError(null);
      setHint(undefined);
      setResult(null);
      try {
        const data = await resolveUrl(clean);
        setResult(data);
        void refreshHealth();
        window.setTimeout(() => {
          resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
      } catch (err) {
        if (err instanceof ResolveError) {
          setError(err.message);
          setHint(err.hint);
        } else {
          setError('Falha inesperada ao analisar o link.');
        }
        void refreshHealth();
      } finally {
        setBusy(false);
      }
    },
    [url, refreshHealth],
  );

  const paste = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        const found = extractUrl(text) || text.trim();
        setUrl(found);
        inputRef.current?.focus();
      }
    } catch {
      setError('O navegador bloqueou a leitura da área de transferência. Use Ctrl+V no campo.');
      setHint(undefined);
    }
  }, []);

  const runDownload = useCallback(async (key: string, item: DlItem, silent = false): Promise<boolean> => {
    setDl((s) => ({ ...s, [key]: { state: 'work', p: 0 } }));
    if (!silent) setError(null);
    try {
      const { blob, name } = await fetchWithProgress(item.download, (p) => {
        setDl((s) => ({ ...s, [key]: { state: 'work', p } }));
      });
      downloadBlob(blob, name);
      setDl((s) => ({ ...s, [key]: { state: 'done', p: 1 } }));
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDl((s) => ({ ...s, [key]: { state: 'err', p: 0 } }));
      setError(`Falha no download: ${msg.slice(0, 160)}`);
      return false;
    }
  }, []);

  const downloadAll = useCallback(async () => {
    if (!result || batch) return;
    setBatch(true);
    setError(null);
    const flat: Array<{ key: string; item: DlItem }> = [];
    result.media.forEach((entry, ei) => {
      entry.items.forEach((item, ii) => flat.push({ key: `${ei}-${ii}`, item }));
    });
    let ok = 0;
    for (const { key, item } of flat) {
      const done = await runDownload(key, item, true);
      if (done) ok++;
      await new Promise((r) => window.setTimeout(r, 350));
    }
    setBatch(false);
    if (ok < flat.length) setError(`${ok} de ${flat.length} arquivo(s) baixado(s).`);
  }, [result, batch, runDownload]);

  const totalItems = result ? result.media.reduce((acc, m) => acc + m.items.length, 0) : 0;
  const offline = health === null;
  const noYtdlp = health && health.ok && !health.ytdlp;
  const anyWorking = batch || Object.values(dl).some((d) => d.state === 'work');

  return (
    <section className="workspace dl-box" aria-label="Baixar de redes sociais">
      <div className="dl-head">
        <div className="dl-head-title">
          <span className="dl-badge">
            <IconLink /> Baixar de redes
          </span>
          <h2>Cole o link do vídeo, foto ou post</h2>
          <p>
            YouTube, TikTok, Pinterest, Instagram, RedGifs e outros sites suportados pelo yt-dlp. O servidor local busca o
            arquivo, remove os metadados e entrega direto para o seu navegador.
          </p>
        </div>
        <div className={`dl-status${offline ? ' off' : noYtdlp ? ' warn' : ''}`}>
          {health === undefined ? (
            <>
              <span className="spin" /> verificando…
            </>
          ) : offline ? (
            <>
              <span className="dot" style={{ background: 'var(--danger)', boxShadow: 'none' }} /> API local offline
            </>
          ) : noYtdlp ? (
            <>
              <span className="dot" style={{ background: 'var(--warn)', boxShadow: 'none' }} /> yt-dlp ausente
            </>
          ) : (
            <>
              <span className="dot" /> API online · yt-dlp {health?.ytdlp} · ffmpeg {health?.ffmpeg ? 'ok' : 'ausente'} · exiftool {health?.exiftool || 'ausente'}
            </>
          )}
        </div>
      </div>

      <div className="dl-body">
        <div className="dl-input-row">
          <span className="dl-input-icon">
            <IconLink size={18} />
          </span>
          <input
            ref={inputRef}
            className="dl-input"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://www.youtube.com/watch?v=...  ·  https://www.tiktok.com/@.../video/...  ·  https://www.redgifs.com/watch/..."
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !busy) void analyze();
            }}
            aria-label="Link do vídeo, foto ou post"
          />
          <button className="btn sm ghost" onClick={paste} disabled={busy} title="Colar da área de transferência">
            Colar
          </button>
          {url && (
            <button
              className="btn sm ghost"
              onClick={() => {
                setUrl('');
                setResult(null);
                setError(null);
                inputRef.current?.focus();
              }}
              title="Limpar"
              aria-label="Limpar campo"
            >
              <IconX size={14} />
            </button>
          )}
          <button className="btn primary" onClick={() => void analyze()} disabled={busy || anyWorking || !url.trim()}>
            {busy ? <span className="spin" /> : <IconDownload />}
            {busy ? 'Analisando…' : 'Analisar'}
          </button>
        </div>

        <div className="dl-platforms">
          {PLATFORMS.map((p) => (
            <span key={p} className={`chip${detected && detected.name === p ? ' on' : ''}`}>
              {p}
            </span>
          ))}
          <span className="chip dim">+ centenas de sites via yt-dlp</span>
        </div>

        {health === undefined && (
          <div className="banner" style={{ borderColor: 'var(--line)', background: 'rgba(255,255,255,0.02)', color: 'var(--muted)' }}>
            <span className="spin" /> Conectando ao servidor local…
          </div>
        )}

        {offline && (
          <div className="banner">
            <div>
              <b style={{ color: 'var(--text)' }}>O servidor local de download não está rodando.</b>
              <div style={{ marginTop: 6 }}>
                No terminal, dentro da pasta do projeto:
                <pre className="dl-code">{`npm run setup:ytdlp   # baixa o yt-dlp (uma vez)\nnpm run dev          # sobe API (8787) + site (5173)`}</pre>
                Depois recarregue esta página. O restante do site (limpar metadados) continua funcionando sem o servidor.
              </div>
              <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => void refreshHealth()}>
                Verificar de novo
              </button>
            </div>
          </div>
        )}

        {noYtdlp && (
          <div className="banner">
            <div>
              <b style={{ color: 'var(--text)' }}>yt-dlp não encontrado.</b> Rode{' '}
              <code className="dl-inline-code">npm run setup:ytdlp</code> no terminal e clique em verificar.
              <div style={{ marginTop: 8 }}>
                <button className="btn sm ghost" onClick={() => void refreshHealth()}>
                  Verificar de novo
                </button>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="banner err-banner">
            <div>
              <b style={{ color: 'var(--text)' }}>{error}</b>
              {hint === 'offline' && <pre className="dl-code">{`npm run setup:ytdlp\nnpm run dev`}</pre>}
              {hint !== 'offline' && /cookie/i.test(`${error} ${hint || ''}`) && (
                <pre className="dl-code">{`# exporte cookies do navegador para cookies.txt e rode:\nset YTDLP_COOKIES=C:\\caminho\\cookies.txt   # Windows\nYTDLP_COOKIES=./cookies.txt npm run dev     # Linux/macOS`}</pre>
              )}
            </div>
          </div>
        )}

        {result && (
          <div className="dl-result" ref={resultsRef}>
            <div className="dl-card-head">
              {result.thumbnail && (
                <div className="dl-thumb">
                  <img src={result.thumbnail} alt="" referrerPolicy="no-referrer" loading="lazy" />
                </div>
              )}
              <div className="dl-card-title">
                <h3 title={result.title}>{result.title}</h3>
                <div className="f-meta">
                  <span className="tag">{result.extractor}</span>
                  {result.duration ? <span>{formatTime(result.duration)}</span> : null}
                  {result.isCollection ? <span>{result.media.length} itens no post</span> : null}
                  <span>{totalItems} opção(ões) de download</span>
                </div>
              </div>
              {totalItems > 1 && (
                <button
                  className="btn sm"
                  onClick={() => void downloadAll()}
                  disabled={anyWorking}
                  title="Baixa os arquivos um por um, já limpos"
                >
                  {batch ? <span className="spin" /> : <IconZip />}
                  {batch ? 'Baixando…' : 'Baixar todos'}
                </button>
              )}
            </div>

            {result.ffmpeg === false && (
              <div className="banner" style={{ margin: '0 0 12px' }}>
                O <b>ffmpeg</b> não foi encontrado no servidor: vídeos serão baixados na melhor faixa direta disponível
                (sem juntar áudio+vídeo em qualidade máxima, e sem extração de áudio).
              </div>
            )}

            <div className="dl-entries">
              {result.media.map((entry, ei) => (
                <div className="dl-entry" key={ei}>
                  {result.isCollection && (
                    <div className="dl-entry-head">
                      {entry.thumbnail ? (
                        <div className="dl-thumb sm">
                          <img src={entry.thumbnail} alt="" referrerPolicy="no-referrer" loading="lazy" />
                        </div>
                      ) : (
                        <div className="dl-thumb sm dl-thumb-ph">{kindIcon(entry.items[0]?.kind || 'video')}</div>
                      )}
                      <span className="dl-entry-title" title={entry.title}>
                        {entry.title}
                      </span>
                      <span className="f-meta">
                        <span>#{ei + 1}</span>
                      </span>
                    </div>
                  )}

                  <div className="dl-items">
                    {entry.items.map((item: DlItem, ii) => {
                      const key = `${ei}-${ii}`;
                      const st = dl[key];
                      const working = st?.state === 'work';
                      return (
                        <div className="dl-item" key={ii}>
                          <span className={`dl-kind ${item.kind}`}>
                            {kindIcon(item.kind)}
                            {kindLabel(item.kind)}
                          </span>
                          <span className="dl-item-label">
                            {item.label}
                            {item.filesize ? <em> · {formatBytes(item.filesize)}</em> : null}
                            {item.width && item.height ? (
                              <em>
                                {' '}
                                · {item.width}×{item.height}
                              </em>
                            ) : null}
                          </span>
                          <span className="dl-item-ext">{item.ext}</span>
                          <span
                            className="dl-clean"
                            title="EXIF, XMP, GPS e dados de contêiner são removidos antes de entregar o arquivo"
                          >
                            sem metadados
                          </span>
                          <button
                            className={`btn sm ${st?.state === 'done' ? '' : 'primary'}`}
                            onClick={() => void runDownload(key, item)}
                            disabled={anyWorking}
                            title={`Baixar ${item.label} (já sem metadados)`}
                          >
                            {working ? (
                              <>
                                <span className="spin" /> {Math.round((st?.p || 0) * 100)}%
                              </>
                            ) : (
                              <>
                                <IconDownload /> {st?.state === 'done' ? 'Baixar de novo' : 'Baixar'}
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <p className="dl-foot-note">
              Os arquivos são baixados pelo yt-dlp direto no seu computador, via API local, e <b>já chegam limpos</b>:
              o servidor remove EXIF/XMP/imagens, tags do contêiner MP4 (<code className="dl-inline-code">udta</code>/
              <code className="dl-inline-code">meta</code>), zera datas de criação/modificação e passa o ExifTool
              (<code className="dl-inline-code">-all=</code>) quando disponível. O nome sai curto, estilo câmera de
              celular (<code className="dl-inline-code">VID_/IMG_AAAAMMDD_HHMMSS</code>). Links expiram em 30 minutos.
            </p>
          </div>
        )}

        {!result && !error && !busy && !offline && (
          <div className="dl-hints">
            <div className="dl-hint">
              <b>Vídeo do YouTube</b>
              <span>Escolha a qualidade (até 4K com áudio) ou só áudio M4A.</span>
            </div>
            <div className="dl-hint">
              <b>TikTok</b>
              <span>Vídeo sem marca d’água quando a plataforma entrega a faixa limpa.</span>
            </div>
            <div className="dl-hint">
              <b>Pinterest</b>
              <span>Vídeo em MP4 ou foto original em alta resolução.</span>
            </div>
            <div className="dl-hint">
              <b>Instagram</b>
              <span>Posts e carrosséis públicos (para conteúdo com login, use cookies).</span>
            </div>
            <div className="dl-hint">
              <b>RedGifs</b>
              <span>Vídeo em MP4 (HD até 1080p ou SD), link watch/ ou ifr/: já vem com áudio e sem marca d’água.</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
