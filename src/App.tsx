import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import DropZone from './components/DropZone';
import FileRow from './components/FileRow';
import MetaModal from './components/MetaModal';
import TrimModal from './components/TrimModal';
import FrameModal from './components/FrameModal';
import WatermarkModal from './components/WatermarkModal';
import EnhanceModal from './components/EnhanceModal';
import Downloader from './components/Downloader';
import { Faq, Footer, PrivacyTips, Steps, WhatWeRemove } from './components/Sections';
import { IconShield, IconZip, IconTrash, IconEye, IconLink, IconDownload, IconLock, IconBolt, IconSpark } from './components/Icons';
import { canProcess, kindOf, processFile, type Kind } from './lib/pipeline';
import { probeVideoSize, readImageMeta, readPdfMeta, readVideoMeta, type MetaRow } from './lib/meta';
import { getFfmpeg, isFfmpegReady } from './lib/ffmpeg';
import { runningHubMark } from './lib/watermarkPresets';
import { downloadBlob, formatBytes, uid } from './lib/bytes';
import type { EnhanceOpts, Entry, Toast, TrimRange, WatermarkMark } from './lib/types';

function nowIso() {
  return new Date().toISOString();
}

async function readMetaFor(kind: Kind, file: File): Promise<MetaRow[]> {
  try {
    if (kind === 'image') return await readImageMeta(file);
    if (kind === 'pdf') return await readPdfMeta(file);
    if (kind === 'video') return await readVideoMeta(file);
  } catch {
    /* leitura parcial falhou */
  }
  return [{ group: 'Arquivo', key: 'Tamanho', value: formatBytes(file.size) }];
}

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/memory|allocation/i.test(msg)) return 'memória insuficiente para este arquivo';
  if (/fetch|network|importScripts/i.test(msg)) return 'falha ao carregar o motor de vídeo (public/ffmpeg)';
  if (/unsupported|nao suportado|não suportado/i.test(msg)) return 'formato não suportado pelo navegador';
  return msg.slice(0, 120) || 'erro desconhecido';
}

export default function App() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const entriesRef = useRef<Entry[]>([]);
  entriesRef.current = entries;

  const [inspectId, setInspectId] = useState<string | null>(null);
  const [mode, setMode] = useState<'clean' | 'download' | 'frames'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#baixar' ? 'download' : 'clean',
  );
  const [trimId, setTrimId] = useState<string | null>(null);
  const [frameFile, setFrameFile] = useState<File | null>(null);
  const [wmId, setWmId] = useState<string | null>(null);
  const [enhId, setEnhId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [precise, setPrecise] = useState(false);
  const [engineLoading, setEngineLoading] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);

  const toast = useCallback((text: string, err = false) => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t.slice(-2), { id, text, err }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const patch = useCallback((id: string, p: Partial<Entry>) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...p } : e)));
  }, []);

  const addFiles = useCallback(
    (files: File[]) => {
      const accepted: Entry[] = [];
      let skipped = 0;
      for (const f of files) {
        if (!canProcess(f)) {
          skipped++;
          continue;
        }
        accepted.push({
          id: uid(),
          file: f,
          kind: kindOf(f),
          selected: true,
          status: 'idle',
          progress: 0,
          trim: null,
          meta: null,
        });
      }
      if (accepted.length) setEntries((prev) => [...prev, ...accepted]);
      if (skipped) toast(`${skipped} arquivo(s) ignorado(s): formato não suportado`, true);
    },
    [toast],
  );

  const toggle = useCallback(
    (id: string) => setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, selected: !e.selected } : e))),
    [],
  );

  const selectAll = useCallback((value: boolean) => {
    setEntries((prev) => prev.map((e) => ({ ...e, selected: value })));
  }, []);

  const remove = useCallback((id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setInspectId((cur) => (cur === id ? null : cur));
    setTrimId((cur) => (cur === id ? null : cur));
    setWmId((cur) => (cur === id ? null : cur));
    setEnhId((cur) => (cur === id ? null : cur));
  }, []);

  const clearAll = useCallback(() => {
    setEntries([]);
    setInspectId(null);
    setTrimId(null);
    setWmId(null);
    setEnhId(null);
  }, []);

  const inspect = useCallback(
    async (id: string) => {
      const e = entriesRef.current.find((x) => x.id === id);
      if (!e) return;
      setInspectId(id);
      if (!e.meta && !e.metaLoading) {
        patch(id, { metaLoading: true });
        const rows = await readMetaFor(e.kind, e.file);
        patch(id, { meta: rows, metaLoading: false });
      }
      if (e.status === 'done' && e.result && !e.metaAfter) {
        const cleanFile = new File([e.result.blob], e.result.name, { type: e.result.blob.type });
        const after = await readMetaFor(e.kind, cleanFile);
        patch(id, { metaAfter: after });
      }
    },
    [patch],
  );

  const cleanOne = useCallback(
    async (id: string, override?: Partial<Entry>): Promise<'done' | 'error' | 'skip'> => {
      const base = entriesRef.current.find((x) => x.id === id);
      if (!base) return 'skip';
      const e = override ? { ...base, ...override } : base;
      patch(id, { ...(override || {}), status: 'working', progress: 0, error: undefined, metaAfter: undefined });
      try {
        if (e.kind === 'video' && !isFfmpegReady()) {
          setEngineLoading(true);
          try {
            await getFfmpeg();
          } finally {
            setEngineLoading(false);
          }
        }
        const isTrim = !!(e.trim && e.trim.end > e.trim.start);
        const res = await processFile(e.file, {
          trim: isTrim ? e.trim : null,
          precise: isTrim ? precise : false,
          watermark: e.watermark ?? null,
          enhance: e.enhance ?? null,
          onProgress: (p) => patch(id, { progress: p }),
        });
        patch(id, {
          status: 'done',
          progress: 1,
          selected: false,
          result: { blob: res.blob, name: res.name, note: res.note },
        });
        return 'done';
      } catch (err) {
        setEngineLoading(false);
        patch(id, { status: 'error', error: friendlyError(err), selected: false });
        return 'error';
      }
    },
    [patch, precise],
  );

  const cleanSelected = useCallback(async () => {
    if (busy) return;
    const ids = entriesRef.current.filter((e) => e.selected && e.status !== 'working').map((e) => e.id);
    if (!ids.length) {
      toast('Selecione ao menos um arquivo para limpar', true);
      return;
    }
    setBusy(true);
    let ok = 0;
    let fail = 0;
    for (const id of ids) {
      const res = await cleanOne(id);
      if (res === 'done') ok++;
      else if (res === 'error') fail++;
    }
    setBusy(false);
    if (ok) toast(`${ok} arquivo(s) limpo(s) — prontos para baixar`);
    if (fail) toast(`${fail} arquivo(s) falharam`, true);
  }, [busy, cleanOne, toast]);

  const quickRunningHub = useCallback(
    async (id: string) => {
      const base = entriesRef.current.find((x) => x.id === id);
      if (!base || base.kind !== 'video') return;
      if (busy) {
        toast('Aguarde o processamento atual terminar', true);
        return;
      }
      setBusy(true);
      try {
        const size = (await probeVideoSize(base.file)) || { w: 1080, h: 1920 };
        const mark = runningHubMark(size.w, size.h);
        const res = await cleanOne(id, { watermark: mark });
        if (res === 'done') toast('RunningHub AI removido — pronto para baixar');
        else if (res === 'error') toast('Não foi possível limpar o vídeo — veja o motivo na lista', true);
      } finally {
        setBusy(false);
      }
    },
    [busy, cleanOne, toast],
  );

  const downloadOne = useCallback((id: string) => {
    const e = entriesRef.current.find((x) => x.id === id);
    if (!e?.result) return;
    downloadBlob(e.result.blob, e.result.name);
  }, []);

  const downloadZip = useCallback(async () => {
    const done = entriesRef.current.filter((e) => e.status === 'done' && e.result);
    if (!done.length) return;
    try {
      const zip = new JSZip();
      const used = new Map<string, number>();
      for (const e of done) {
        let name = e.result!.name;
        const count = used.get(name) ?? 0;
        used.set(name, count + 1);
        if (count > 0) {
          const dot = name.lastIndexOf('.');
          name = dot > 0 ? `${name.slice(0, dot)}-${count + 1}${name.slice(dot)}` : `${name}-${count + 1}`;
        }
        zip.file(name, e.result!.blob);
      }
      toast('Gerando ZIP…');
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const stamp = nowIso().slice(0, 19).replace(/[:T]/g, '-');
      downloadBlob(blob, `metazero-limpos-${stamp}.zip`);
      toast(`ZIP com ${done.length} arquivo(s) baixado`);
    } catch (err) {
      toast(`Falha ao gerar ZIP: ${friendlyError(err)}`, true);
    }
  }, [toast]);

  const applyTrim = useCallback(
    (id: string, range: TrimRange) => {
      patch(id, { trim: range, result: undefined, status: 'idle', progress: 0, selected: true, metaAfter: null, error: undefined });
      toast('Corte definido — clique em “Limpar selecionados” para aplicar');
    },
    [patch, toast],
  );

  const clearTrim = useCallback(
    (id: string) => {
      patch(id, { trim: null, result: undefined, status: 'idle', progress: 0, selected: true, metaAfter: null, error: undefined });
    },
    [patch],
  );

  const applyWatermark = useCallback(
    (id: string, mark: WatermarkMark) => {
      patch(id, { watermark: mark, result: undefined, status: 'idle', progress: 0, selected: true, metaAfter: null, error: undefined });
      toast(
        mark.regions.length
          ? 'Marca d’água marcada — clique em “Limpar selecionados” para aplicar'
          : 'Marcação limpa',
      );
    },
    [patch, toast],
  );

  const clearWatermark = useCallback(
    (id: string) => {
      patch(id, { watermark: null, result: undefined, status: 'idle', progress: 0, selected: true, metaAfter: null, error: undefined });
    },
    [patch],
  );

  const applyEnhance = useCallback(
    (id: string, opts: EnhanceOpts) => {
      patch(id, { enhance: opts, result: undefined, status: 'idle', progress: 0, selected: true, metaAfter: null, error: undefined });
      toast('Melhorias definidas — clique em “Limpar selecionados” para aplicar');
    },
    [patch, toast],
  );

  const clearEnhance = useCallback(
    (id: string) => {
      patch(id, { enhance: null, result: undefined, status: 'idle', progress: 0, selected: true, metaAfter: null, error: undefined });
    },
    [patch],
  );

  const inspectEntry = useMemo(() => entries.find((e) => e.id === inspectId) || null, [entries, inspectId]);
  const trimEntry = useMemo(() => entries.find((e) => e.id === trimId) || null, [entries, trimId]);
  const wmEntry = useMemo(() => entries.find((e) => e.id === wmId) || null, [entries, wmId]);
  const enhEntry = useMemo(() => entries.find((e) => e.id === enhId) || null, [entries, enhId]);

  const stats = useMemo(() => {
    const total = entries.length;
    const selected = entries.filter((e) => e.selected).length;
    const done = entries.filter((e) => e.status === 'done').length;
    const working = entries.some((e) => e.status === 'working');
    return { total, selected, done, working };
  }, [entries]);

  const allSelected = stats.total > 0 && stats.selected === stats.total;

  // atalho: Ctrl/Cmd + Enter limpa selecionados
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void cleanSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cleanSelected]);

  return (
    <>
      <header className="site-header">
        <div className="wrap inner">
          <a className="brand" href="#top">
            <span className="brand-mark">MZ</span>
            <span className="brand-text">
              MetaZero
              <small>limpeza local de metadados</small>
            </span>
          </a>
          <nav className="nav">
            <a
              href="#top"
              onClick={() => setMode('clean')}
              style={mode === 'clean' ? { color: 'var(--text)', background: 'var(--panel-2)' } : undefined}
            >
              Limpar metadados
            </a>
            <a
              href="#baixar"
              onClick={() => setMode('download')}
              style={mode === 'download' ? { color: 'var(--text)', background: 'var(--panel-2)' } : undefined}
            >
              Baixar de redes
            </a>
            <a href="#how">Como funciona</a>
            <a href="#faq">FAQ</a>
          </nav>
          <span className="pill header-pill">
            <span className="dot" /> 100% local
          </span>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="wrap hero-inner">
            <span className="pill hero-eyebrow">
              <IconLock size={13} /> sem upload · tudo acontece no seu navegador
            </span>
            <h1>
              Limpe metadados.
              <br />
              <em>Remova a marca d’água.</em>
            </h1>
            <p className="lead">
              Fotos, PDFs e vídeos saem sem EXIF, GPS, XMP ou datas. Nos vídeos, o letreiro{' '}
              <b>RunningHub AI</b> some em um clique — o fundo é reconstruído, não borrado.
            </p>
            <div className="hero-points">
              <span className="hero-point">
                <IconShield size={14} /> Sem upload
              </span>
              <span className="hero-point">
                <IconZip size={14} /> Lote + ZIP
              </span>
              <span className="hero-point">
                <IconBolt size={14} /> RunningHub AI em 1 clique
              </span>
              <span className="hero-point">
                <IconEye size={14} /> Nomes de câmera: IMG_ / VID_
              </span>
            </div>
          </div>
        </section>

        <div className="wrap">
          <section className="studio" aria-label="Ferramenta">
            <div className="studio-bar">
              <div className="mode-tabs" role="tablist" aria-label="Modo de uso">
                <button
                  role="tab"
                  aria-selected={mode === 'clean'}
                  className={mode === 'clean' ? 'on' : ''}
                  onClick={() => setMode('clean')}
                >
                  <IconShield size={15} /> Limpar metadados
                </button>
                <button
                  role="tab"
                  aria-selected={mode === 'download'}
                  className={mode === 'download' ? 'on' : ''}
                  onClick={() => setMode('download')}
                >
                  <IconLink size={15} /> Baixar de redes
                </button>
                <button
                  role="tab"
                  aria-selected={mode === 'frames'}
                  className={mode === 'frames' ? 'on' : ''}
                  onClick={() => setMode('frames')}
                >
                  <IconSpark size={15} /> Extrair foto do vídeo
                </button>
              </div>
              <span className="studio-state">
                <span className="dot" /> processamento local
              </span>
            </div>

            <div className="studio-body">
              {mode === 'download' ? (
                <Downloader />
              ) : mode === 'frames' ? (
                <DropZone
                  videoOnly
                  onFiles={(files) => {
                    const file = files.find((item) => item.type.startsWith('video/') || kindOf(item) === 'video');
                    if (file) setFrameFile(file);
                    else toast('Escolha um arquivo de vídeo.', true);
                  }}
                />
              ) : (
                <>
                  <DropZone compact={entries.length > 0} onFiles={addFiles} />

                  {entries.length > 0 && (
                    <section className="workspace" aria-label="Arquivos">
                      <div className="ws-head">
                        <input
                          type="checkbox"
                          className="ws-all"
                          checked={allSelected}
                          onChange={() => selectAll(!allSelected)}
                          aria-label="Selecionar todos"
                        />
                        <div className="ws-stat">
                          <span className="title">{stats.total} arquivo(s)</span>
                          <span className="count">
                            {stats.selected} selecionado(s)
                            {stats.done ? ` · ${stats.done} limpo(s)` : ''}
                          </span>
                        </div>

                        <div className="ws-actions">
                          <label className="toggle" title="Reencode do trecho para corte exato no frame (mais lento)">
                            <input type="checkbox" checked={precise} onChange={(e) => setPrecise(e.target.checked)} />
                            Corte preciso
                          </label>
                          <button className="btn xs ghost" onClick={() => selectAll(true)} disabled={busy}>
                            Selecionar todos
                          </button>
                          <button className="btn xs ghost" onClick={clearAll} disabled={busy || stats.working}>
                            <IconTrash size={13} /> Limpar lista
                          </button>
                          <button
                            className="btn sm primary"
                            onClick={cleanSelected}
                            disabled={busy || stats.selected === 0}
                            title="Limpar os arquivos selecionados (Ctrl+Enter)"
                          >
                            {busy ? <span className="spin" /> : <IconShield size={14} />}
                            {busy ? 'Processando…' : `Limpar selecionados (${stats.selected})`}
                          </button>
                          <button className="btn sm" onClick={downloadZip} disabled={stats.done === 0}>
                            <IconZip size={14} /> Baixar ZIP ({stats.done})
                          </button>
                        </div>
                      </div>

                      {engineLoading && (
                        <div className="banner ws-banner">
                          <span className="spin" />
                          Carregando o motor de vídeo (ffmpeg.wasm) — só na primeira vez. Aguarde…
                        </div>
                      )}

                      <div className="file-list">
                        {entries.map((entry) => (
                          <FileRow
                            key={entry.id}
                            entry={entry}
                            busy={busy}
                            onToggle={toggle}
                            onInspect={inspect}
                            onTrim={(id) => {
                              setTrimId(id);
                            }}
                            onFrames={setFrameFile}
                            onWatermark={(id) => {
                              setWmId(id);
                            }}
                            onRunningHub={(id) => {
                              void quickRunningHub(id);
                            }}
                            onEnhance={(id) => {
                              setEnhId(id);
                            }}
                            onDownload={downloadOne}
                            onRemove={remove}
                            onRetry={(id) => {
                              void cleanOne(id).then((r) => {
                                if (r === 'done') toast('Arquivo limpo');
                                else if (r === 'error') toast('Falhou de novo — veja o motivo na lista', true);
                              });
                            }}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {entries.length === 0 && (
                    <div className="studio-empty">
                      <div className="se-item">
                        <span className="se-ico">
                          <IconEye size={15} />
                        </span>
                        <div>
                          <b>Veja antes de limpar</b>
                          <span>EXIF, GPS, câmera, datas e XMP detectados no arquivo.</span>
                        </div>
                      </div>
                      <div className="se-item">
                        <span className="se-ico">
                          <IconBolt size={15} />
                        </span>
                        <div>
                          <b>RunningHub AI em 1 clique</b>
                          <span>O texto no topo esquerdo é detectado e o fundo reconstruído.</span>
                        </div>
                      </div>
                      <div className="se-item">
                        <span className="se-ico">
                          <IconDownload size={15} />
                        </span>
                        <div>
                          <b>Saída estilo câmera</b>
                          <span>IMG_ / VID_ AAAAMMDD_HHMMSS, um a um ou em ZIP.</span>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>

        <Steps />
        <WhatWeRemove />
        <PrivacyTips />
        <Faq />
      </main>

      <Footer />

      <MetaModal entry={inspectEntry} onClose={() => setInspectId(null)} />
      {frameFile && <FrameModal file={frameFile} onClose={() => setFrameFile(null)} />}
      <TrimModal entry={trimEntry} onClose={() => setTrimId(null)} onApply={applyTrim} onClear={clearTrim} />
      <WatermarkModal entry={wmEntry} onClose={() => setWmId(null)} onApply={applyWatermark} onClear={clearWatermark} />
      <EnhanceModal entry={enhEntry} onClose={() => setEnhId(null)} onApply={applyEnhance} onClear={clearEnhance} />

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.err ? ' err' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
