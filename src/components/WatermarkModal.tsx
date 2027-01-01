import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Entry, WatermarkMark, WatermarkRegion } from '../lib/types';
import { sameRegion, runningHubRegion, redgifsRegion } from '../lib/watermarkPresets';
import { IconX, IconTarget, IconTrash, IconBolt } from './Icons';

interface Props {
  entry: Entry | null;
  onClose: () => void;
  onApply: (id: string, mark: WatermarkMark) => void;
  onClear: (id: string) => void;
}

const MIN_SIZE = 0.008;

function pct(v: number) {
  return `${(v * 100).toFixed(2)}%`;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function makeCorner(corner: 'tl' | 'tr' | 'bl' | 'br'): WatermarkRegion {
  const m = 0.004;
  const w = 0.34;
  const h = 0.04;
  if (corner === 'tl') return { x: m, y: m, w, h };
  if (corner === 'tr') return { x: 1 - m - w, y: m, w, h };
  if (corner === 'bl') return { x: m, y: 1 - m - h, w, h };
  return { x: 1 - m - w, y: 1 - m - h, w, h };
}

interface ContentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export default function WatermarkModal({ entry, onClose, onApply, onClear }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [regions, setRegions] = useState<WatermarkRegion[]>([]);
  const [draft, setDraft] = useState<WatermarkRegion | null>(null);
  const [rect, setRect] = useState<ContentRect | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  useEffect(() => {
    if (!entry) return;
    const u = URL.createObjectURL(entry.file);
    setUrl(u);
    setDims(null);
    setRegions(entry.watermark?.regions ? entry.watermark.regions.map((r) => ({ ...r })) : []);
    setDraft(null);
    return () => URL.revokeObjectURL(u);
  }, [entry]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const measure = useCallback(() => {
    const v = videoRef.current;
    const stage = stageRef.current;
    if (!v || !stage) return;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    if (!vw || !vh) return;
    const sr = stage.getBoundingClientRect();
    const vr = v.getBoundingClientRect();
    const scale = Math.min(vr.width / vw, vr.height / vh);
    const cw = vw * scale;
    const ch = vh * scale;
    setRect({
      left: vr.left - sr.left + (vr.width - cw) / 2,
      top: vr.top - sr.top + (vr.height - ch) / 2,
      width: cw,
      height: ch,
    });
  }, []);

  useEffect(() => {
    if (!url) return;
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(stage);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [url, measure]);

  const toNorm = useCallback((clientX: number, clientY: number) => {
    const ov = overlayRef.current;
    if (!ov) return { x: 0, y: 0 };
    const r = ov.getBoundingClientRect();
    return { x: clamp01((clientX - r.left) / r.width), y: clamp01((clientY - r.top) / r.height) };
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toNorm(e.clientX, e.clientY);
    dragRef.current = { x: p.x, y: p.y, active: true };
    setDraft({ x: p.x, y: p.y, w: 0, h: 0 });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d?.active) return;
    const p = toNorm(e.clientX, e.clientY);
    setDraft({
      x: Math.min(d.x, p.x),
      y: Math.min(d.y, p.y),
      w: Math.abs(p.x - d.x),
      h: Math.abs(p.y - d.y),
    });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d?.active) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    const p = toNorm(e.clientX, e.clientY);
    const box: WatermarkRegion = {
      x: Math.min(d.x, p.x),
      y: Math.min(d.y, p.y),
      w: Math.abs(p.x - d.x),
      h: Math.abs(p.y - d.y),
    };
    setDraft(null);
    if (box.w >= MIN_SIZE && box.h >= MIN_SIZE) {
      setRegions((rs) => [...rs, box]);
    }
  };

  const onVideoMeta = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.videoWidth && v.videoHeight) {
      setDims({ w: v.videoWidth, h: v.videoHeight });
      // atualiza dimensoes caso o video tenha mudado
    }
    requestAnimationFrame(measure);
  };

  const removeRegion = (i: number) => setRegions((rs) => rs.filter((_, idx) => idx !== i));

  const addRunningHub = () => {
    if (!dims) return;
    const region = runningHubRegion(dims.w, dims.h);
    setRegions((rs) => (rs.some((r) => sameRegion(r, region)) ? rs : [...rs, region]));
  };

  const addRedgifs = () => {
    if (!dims) return;
    const region = redgifsRegion();
    setRegions((rs) => (rs.some((r) => sameRegion(r, region)) ? rs : [...rs, region]));
  };

  const pxLabel = useMemo(() => {
    return (r: WatermarkRegion) => {
      if (!dims) return '';
      const x = Math.round(r.x * dims.w);
      const y = Math.round(r.y * dims.h);
      const w = Math.round(r.w * dims.w);
      const h = Math.round(r.h * dims.h);
      return `${x},${y} · ${w}×${h}px`;
    };
  }, [dims]);

  if (!entry) return null;

  const valid = dims && regions.length > 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal wm-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Remover marca d'água"
      >
        <div className="modal-head">
          <IconTarget />
          <h3>Remover marca d’água · {entry.file.name}</h3>
          <button className="btn sm ghost x" onClick={onClose} aria-label="Fechar">
            <IconX />
          </button>
        </div>

        <div className="modal-body">
          {url && (
            <div className="wm-stage" ref={stageRef}>
              <video
                ref={videoRef}
                className="wm-video"
                src={url}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={onVideoMeta}
                onResize={measure}
              />
              {rect && (
                <div
                  className="wm-overlay"
                  ref={overlayRef}
                  style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                >
                  {regions.map((r, i) => (
                    <div
                      key={i}
                      className="wm-box"
                      style={{ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) }}
                      title="Região que será reconstruída"
                    >
                      <button
                        className="wm-box-x"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeRegion(i);
                        }}
                        aria-label={`Remover região ${i + 1}`}
                      >
                        <IconX size={11} />
                      </button>
                      <span className="wm-box-tag">{i + 1}</span>
                    </div>
                  ))}
                  {draft && (
                    <div
                      className="wm-box draft"
                      style={{ left: pct(draft.x), top: pct(draft.y), width: pct(draft.w), height: pct(draft.h) }}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          <p className="wm-hint">
            O atalho <b>RunningHub AI</b> já marca o letreiro no topo esquerdo. Ou arraste sobre o vídeo para marcar
            qualquer outra marca d’água (pode marcar várias regiões — deixe uma pequena margem ao redor do texto). Em
            textos e letreiros o MetaZero detecta os traços e reconstrói só eles (
            <code className="dl-inline-code">removelogo</code> com máscara automática), preservando o fundo; se a região
            não parecer texto, cai para <code className="dl-inline-code">delogo</code>.
          </p>

          <div className="wm-presets">
            <span className="wm-label">Atalhos</span>
            <button
              type="button"
              className="btn sm accent"
              onClick={addRunningHub}
              disabled={!dims}
              title="Marca o letreiro RunningHub AI no canto superior esquerdo"
            >
              <IconBolt size={13} /> RunningHub AI
            </button>
            <button
              type="button"
              className="btn sm accent"
              onClick={addRedgifs}
              disabled={!dims}
              title="Marca o letreiro RedGifs (@usuario) no canto superior esquerdo"
            >
              <IconBolt size={13} /> RedGifs
            </button>
            <button type="button" className="btn sm ghost" onClick={() => setRegions((rs) => [...rs, makeCorner('tl')])}>
              Topo esquerdo
            </button>
            <button type="button" className="btn sm ghost" onClick={() => setRegions((rs) => [...rs, makeCorner('tr')])}>
              Topo direito
            </button>
            <button type="button" className="btn sm ghost" onClick={() => setRegions((rs) => [...rs, makeCorner('bl')])}>
              Rodapé esquerdo
            </button>
            <button type="button" className="btn sm ghost" onClick={() => setRegions((rs) => [...rs, makeCorner('br')])}>
              Rodapé direito
            </button>
          </div>

          {dims && (
            <div className="wm-summary">
              <span>
                Resolução: <b>{dims.w}×{dims.h}</b>
              </span>
              <span>
                Regiões: <b>{regions.length}</b>
              </span>
            </div>
          )}

          {regions.length > 0 && dims && (
            <div className="wm-list">
              {regions.map((r, i) => (
                <div className="wm-item" key={i}>
                  <span className="wm-item-n">#{i + 1}</span>
                  <span className="wm-item-coords">{pxLabel(r)}</span>
                  <span className="wm-item-pct">
                    {pct(r.w)} × {pct(r.h)}
                  </span>
                  <button className="btn sm ghost" onClick={() => removeRegion(i)} title="Remover região">
                    <IconTrash />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="banner wm-note">
            A remoção exige reencode do vídeo (H.264) — diferente do corte simples, não é stream copy. O resultado já
            sai com os metadados zerados, sempre com faixa de áudio (silenciosa quando o original não tem) e pode ser
            combinado com o corte no mesmo processamento.
          </div>
        </div>

        <div className="modal-foot">
          {entry.watermark && entry.watermark.regions.length > 0 && (
            <button
              className="btn ghost"
              style={{ marginRight: 'auto' }}
              onClick={() => {
                onClear(entry.id);
                onClose();
              }}
            >
              Remover marcação
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn primary"
            disabled={!valid}
            onClick={() => {
              if (!dims || regions.length === 0) return;
              onApply(entry.id, { regions, width: dims.w, height: dims.h });
              onClose();
            }}
          >
            <IconTarget /> Aplicar remoção
          </button>
        </div>
      </div>
    </div>
  );
}
