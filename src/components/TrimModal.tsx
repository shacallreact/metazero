import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Entry } from '../lib/types';
import { formatTime } from '../lib/bytes';
import { probeDuration } from '../lib/meta';
import { IconX, IconScissors } from './Icons';

interface Props {
  entry: Entry | null;
  onClose: () => void;
  onApply: (id: string, range: { start: number; end: number }) => void;
  onClear: (id: string) => void;
}

export default function TrimModal({ entry, onClose, onApply, onClear }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!entry) return;
    let alive = true;
    const u = URL.createObjectURL(entry.file);
    setUrl(u);
    setDuration(0);
    probeDuration(entry.file).then((d) => {
      if (!alive || !d) return;
      setDuration(d);
      if (entry.trim) {
        setStart(Math.min(entry.trim.start, d));
        setEnd(Math.min(entry.trim.end, d));
      } else {
        setStart(0);
        setEnd(d);
      }
    });
    return () => {
      alive = false;
      URL.revokeObjectURL(u);
    };
  }, [entry]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!entry) return null;

  const step = duration > 600 ? 0.5 : duration > 60 ? 0.1 : 0.05;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  const setStartSafe = (v: number) => {
    const s = clamp(v, 0, Math.max(0, end - step));
    setStart(s);
    seek(s);
  };
  const setEndSafe = (v: number) => {
    const e = clamp(v, Math.min(duration, start + step), duration);
    setEnd(e);
  };
  const seek = (t: number) => {
    const v = videoRef.current;
    if (v && Number.isFinite(t)) {
      try {
        v.currentTime = t;
      } catch {
        /* noop */
      }
    }
  };

  const pct = (t: number) => (duration > 0 ? (t / duration) * 100 : 0);

  const preview = () => {
    const v = videoRef.current;
    if (!v) return;
    seek(start);
    v.play().catch(() => {});
    const stop = () => {
      if (v.currentTime >= end) {
        v.pause();
        v.removeEventListener('timeupdate', stop);
      }
    };
    v.addEventListener('timeupdate', stop);
  };

  const rangeValid = end > start + 0.01 && duration > 0;
  const cutLen = Math.max(0, end - start);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <IconScissors />
          <h3>Cortar vídeo · {entry.file.name}</h3>
          <button className="btn sm ghost x" onClick={onClose} aria-label="Fechar">
            <IconX />
          </button>
        </div>

        <div className="modal-body">
          {url && (
            <video
              ref={videoRef}
              className="trim-video"
              src={url}
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const d = (e.target as HTMLVideoElement).duration;
                if (Number.isFinite(d) && d > 0 && duration === 0) {
                  setDuration(d);
                  if (!entry.trim) setEnd(d);
                }
              }}
            />
          )}

          {duration > 0 ? (
            <>
              <div className="timeline" title="Trecho mantido">
                <div className="sel" style={{ left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%` }} />
              </div>

              <div className="sliders">
                <div className="slider-row">
                  <span>Início</span>
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={step}
                    value={start}
                    onChange={(e) => setStartSafe(Number(e.target.value))}
                  />
                  <span className="val">{formatTime(start, true)}</span>
                </div>
                <div className="slider-row">
                  <span>Fim</span>
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={step}
                    value={end}
                    onChange={(e) => setEndSafe(Number(e.target.value))}
                  />
                  <span className="val">{formatTime(end, true)}</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
                <button className="btn sm ghost" onClick={() => { setStart(0); seek(0); }}>Início = 0</button>
                <button className="btn sm ghost" onClick={() => setEnd(duration)}>Fim = total</button>
                <button
                  className="btn sm ghost"
                  onClick={() => {
                    // remove os primeiros 5% (faixa onde marcas d'água costumam ficar no topo)
                    setStartSafe(Math.min(duration * 0.05, duration));
                  }}
                >
                  Cortar início (5%)
                </button>
                <button
                  className="btn sm ghost"
                  onClick={() => {
                    setEndSafe(Math.max(duration * 0.95, start + step));
                  }}
                >
                  Cortar final (5%)
                </button>
                <button className="btn sm ghost" onClick={preview}>
                  Pré-visualizar trecho
                </button>
              </div>

              <div className="trim-summary">
                <span>Duração original: <b>{formatTime(duration, true)}</b></span>
                <span>Trecho mantido: <b>{formatTime(cutLen, true)}</b></span>
                <span>Removido: <b>{formatTime(Math.max(0, duration - cutLen), true)}</b></span>
              </div>

              <div className="banner" style={{ borderColor: 'var(--line)', background: 'rgba(255,255,255,0.02)', color: 'var(--muted)' }}>
                O corte usa remux (stream copy) por padrão — rápido e sem perda de qualidade. O corte cai no
                keyframe mais próximo. Para corte exato no frame, ative o modo preciso ao aplicar.
              </div>
            </>
          ) : (
            <div className="empty-note">Carregando duração do vídeo…</div>
          )}
        </div>

        <div className="modal-foot">
          {entry.trim && (
            <button
              className="btn ghost"
              style={{ marginRight: 'auto' }}
              onClick={() => {
                onClear(entry.id);
                onClose();
              }}
            >
              Remover corte
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn primary"
            disabled={!rangeValid}
            onClick={() => {
              onApply(entry.id, { start, end });
              onClose();
            }}
          >
            <IconScissors /> Aplicar corte
          </button>
        </div>
      </div>
    </div>
  );
}
