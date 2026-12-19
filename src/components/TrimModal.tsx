import { useEffect, useRef, useState } from 'react';
import type { CropRect, Entry, TrimRange } from '../lib/types';
import CropPreview, { type VideoSize } from './CropPreview';
import { formatTime } from '../lib/bytes';
import { probeDuration } from '../lib/meta';
import { IconX, IconScissors } from './Icons';

interface Props {
  entry: Entry | null;
  onClose: () => void;
  onApply: (id: string, range: TrimRange) => void;
  onClear: (id: string) => void;
}

export default function TrimModal({ entry, onClose, onApply, onClear }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState<VideoSize | null>(null);
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [showCrop, setShowCrop] = useState(false);

  useEffect(() => {
    if (!entry) return;
    let alive = true;
    const u = URL.createObjectURL(entry.file);
    setUrl(u);
    setDuration(0);
    setSize(null);
    setCrop(entry.trim?.crop ?? null);
    setShowCrop(Boolean(entry.trim?.crop));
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

  const video = url && (
    <video ref={videoRef} className="trim-video" src={url}
      controls={!showCrop} playsInline preload="metadata"
      onLoadedMetadata={(event) => {
        const { duration: seconds, videoWidth, videoHeight } = event.currentTarget;
        if (videoWidth >= 2 && videoHeight >= 2) setSize({ width: videoWidth, height: videoHeight });
        if (Number.isFinite(seconds) && seconds > 0 && duration === 0) {
          setDuration(seconds);
          setStart(Math.min(entry.trim?.start ?? 0, seconds));
          setEnd(Math.min(entry.trim?.end ?? seconds, seconds));
        }
      }}
    />
  );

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
          <button type="button" className="btn sm ghost crop-toggle" disabled={!size}
            aria-pressed={showCrop} onClick={() => setShowCrop(!showCrop)}>
            {showCrop ? 'Mostrar vídeo inteiro' : 'Recortar enquadramento'}
          </button>
          {showCrop && size ? <CropPreview size={size} crop={crop} onChange={setCrop}>{video}</CropPreview> : video}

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
                {crop ? 'O novo enquadramento será aplicado ao exportar o vídeo. Isso exige recodificação.'
                  : 'O corte de duração usa stream copy por padrão. Ative o modo preciso para cortar no frame exato.'}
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
              onApply(entry.id, { start, end, crop });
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
