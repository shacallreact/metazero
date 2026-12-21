import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { EnhanceOpts, Entry } from '../lib/types';
import {
  ENHANCE_PRESETS,
  NEUTRAL_ENHANCE,
  isEnhanceActive,
  previewFilter,
  sameEnhance,
  scaledDims,
} from '../lib/enhance';
import { IconX, IconSpark } from './Icons';

interface Props {
  entry: Entry | null;
  onClose: () => void;
  onApply: (id: string, opts: EnhanceOpts) => void;
  onClear: (id: string) => void;
}

const GRAIN_BG =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const UPSCALES: Array<{ v: number; label: string }> = [
  { v: 1, label: '1× original' },
  { v: 1.5, label: '1,5×' },
  { v: 2, label: '2×' },
];

function Row(p: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="enh-row">
      <div className="enh-row-head">
        <span>{p.label}</span>
        <b>{p.fmt(p.value)}</b>
      </div>
      <input
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        onChange={(e) => p.onChange(Number(e.target.value))}
      />
      {p.hint && <small>{p.hint}</small>}
    </div>
  );
}

export default function EnhanceModal({ entry, onClose, onApply, onClear }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [opts, setOpts] = useState<EnhanceOpts>(ENHANCE_PRESETS[0].opts);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!entry) return;
    const u = URL.createObjectURL(entry.file);
    setUrl(u);
    setDims(null);
    setOpts(entry.enhance ? { ...entry.enhance } : { ...ENHANCE_PRESETS[0].opts });
    return () => URL.revokeObjectURL(u);
  }, [entry]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = <K extends keyof EnhanceOpts>(k: K, v: EnhanceOpts[K]) => setOpts((o) => ({ ...o, [k]: v }));

  const outDims = useMemo(() => (dims ? scaledDims(dims.w, dims.h, opts.upscale) : null), [dims, opts.upscale]);
  const active = isEnhanceActive(opts);
  const activePreset = ENHANCE_PRESETS.find((p) => sameEnhance(p.opts, opts))?.id || null;
  const grainOpacity = Math.min(0.5, opts.grain * 0.55);
  const warmthAlpha = Math.abs(opts.warmth) * 4;
  const warmOverlay = opts.warmth >= 0
    ? `rgba(255, 168, 84, ${Math.min(0.35, warmthAlpha).toFixed(3)})`
    : `rgba(84, 150, 255, ${Math.min(0.35, warmthAlpha).toFixed(3)})`;

  if (!entry) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal enh-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Melhorar vídeo (anti-IA)"
      >
        <div className="modal-head">
          <IconSpark />
          <h3>Melhorar vídeo · {entry.file.name}</h3>
          <button className="btn sm ghost x" onClick={onClose} aria-label="Fechar">
            <IconX />
          </button>
        </div>

        <div className="modal-body enh-body">
          <div className="enh-preview-col">
            {url && (
              <div className="enh-stage">
                <video
                  ref={videoRef}
                  className="enh-video"
                  src={url}
                  controls
                  playsInline
                  preload="metadata"
                  style={{ filter: previewFilter(opts) }}
                  onLoadedMetadata={(e) => {
                    const v = e.target as HTMLVideoElement;
                    if (v.videoWidth && v.videoHeight) setDims({ w: v.videoWidth, h: v.videoHeight });
                  }}
                />
                {grainOpacity > 0.004 && (
                  <div className="enh-grain" style={{ opacity: grainOpacity, backgroundImage: GRAIN_BG }} aria-hidden="true" />
                )}
                {warmthAlpha > 0.004 && (
                  <div className="enh-warm" style={{ background: warmOverlay }} aria-hidden="true" />
                )}
              </div>
            )}
            {dims && outDims && (
              <div className="enh-res">
                <span>
                  Entrada: <b>{dims.w}×{dims.h}</b>
                </span>
                <span>
                  Saída: <b>{outDims.w}×{outDims.h}</b>
                </span>
              </div>
            )}
            <p className="enh-hint">
              A prévia aproxima contraste, saturação, grão e cor. Nitidez e upscale (Lanczos 2×) são aplicados no
              encode final. Tudo roda no seu navegador.
            </p>
          </div>

          <div className="enh-controls-col">
            <div className="enh-presets">
              {ENHANCE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  className={`btn sm${activePreset === p.id ? ' primary' : ' ghost'}`}
                  onClick={() => setOpts({ ...p.opts })}
                  title={p.hint}
                >
                  {p.label}
                </button>
              ))}
              <button className="btn sm ghost" onClick={() => setOpts({ ...NEUTRAL_ENHANCE })} title="Zerar todos os ajustes">
                Limpar
              </button>
            </div>

            <div className="enh-row">
              <div className="enh-row-head">
                <span>Upscale</span>
                <b>{opts.upscale === 1 ? '1×' : `${String(opts.upscale).replace('.', ',')}×`}</b>
              </div>
              <div className="enh-chips">
                {UPSCALES.map((u) => (
                  <button
                    key={u.v}
                    className={`chip${opts.upscale === u.v ? ' on' : ''}`}
                    onClick={() => set('upscale', u.v)}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>

            <Row
              label="Nitidez"
              hint="unsharp — devolve microdetalhe que o gerador de vídeo suaviza"
              value={opts.sharpen}
              min={0}
              max={1.5}
              step={0.05}
              fmt={(v) => v.toFixed(2)}
              onChange={(v) => set('sharpen', v)}
            />
            <Row
              label="Reduzir plástico"
              hint="hqdn3d — limpa o aspecto liso/borrado antes de acentuar detalhe"
              value={opts.denoise}
              min={0}
              max={1}
              step={0.02}
              fmt={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => set('denoise', v)}
            />
            <Row
              label="Grão"
              hint="noise temporal — quebra a pele/fundo lisos de IA"
              value={opts.grain}
              min={0}
              max={1}
              step={0.02}
              fmt={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => set('grain', v)}
            />
            <Row
              label="Contraste"
              value={opts.contrast}
              min={0.9}
              max={1.15}
              step={0.005}
              fmt={(v) => v.toFixed(3)}
              onChange={(v) => set('contrast', v)}
            />
            <Row
              label="Saturação"
              value={opts.saturation}
              min={0.88}
              max={1.12}
              step={0.005}
              fmt={(v) => v.toFixed(3)}
              onChange={(v) => set('saturation', v)}
            />
            <Row
              label="Calor da cor"
              hint="positivo = mais quente; negativo = mais frio"
              value={opts.warmth}
              min={-0.1}
              max={0.1}
              step={0.005}
              fmt={(v) => (v > 0 ? `+${v.toFixed(3)}` : v.toFixed(3))}
              onChange={(v) => set('warmth', v)}
            />

            <div className="banner" style={{ borderColor: 'var(--line)', background: 'rgba(255,255,255,0.02)', color: 'var(--muted)' }}>
              O processamento faz reencode H.264 (CRF 18) no ffmpeg.wasm — combina com corte, recorte e marca d’água
              no mesmo passe. Upscale 2× de vídeos longos usa mais memória e demora mais.
            </div>
          </div>
        </div>

        <div className="modal-foot">
          {entry.enhance && (
            <button
              className="btn ghost"
              style={{ marginRight: 'auto' }}
              onClick={() => {
                onClear(entry.id);
                onClose();
              }}
            >
              Remover ajustes
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn primary"
            disabled={!active}
            onClick={() => {
              onApply(entry.id, opts);
              onClose();
            }}
          >
            <IconSpark /> Aplicar melhorias
          </button>
        </div>
      </div>
    </div>
  );
}
