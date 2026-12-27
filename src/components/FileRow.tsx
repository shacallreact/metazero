import React, { useEffect, useState } from 'react';
import type { Entry } from '../lib/types';
import { formatBytes, formatTime } from '../lib/bytes';
import { IconEye, IconScissors, IconDownload, IconTrash, IconTarget, IconSpark, IconBolt } from './Icons';
import { isEnhanceActive } from '../lib/enhance';

interface Props {
  entry: Entry;
  busy?: boolean;
  onToggle: (id: string) => void;
  onInspect: (id: string) => void;
  onTrim: (id: string) => void;
  onFrames: (file: File) => void;
  onWatermark: (id: string) => void;
  onRunningHub: (id: string) => void;
  onEnhance: (id: string) => void;
  onDownload: (id: string) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}

const KIND_LABEL: Record<string, string> = { image: 'IMG', pdf: 'PDF', video: 'VID', other: 'ARQ' };

export default function FileRow({
  entry,
  busy,
  onToggle,
  onInspect,
  onTrim,
  onFrames,
  onWatermark,
  onRunningHub,
  onEnhance,
  onDownload,
  onRemove,
  onRetry,
}: Props) {
  const [thumb, setThumb] = useState<string | null>(null);
  const isImage = entry.kind === 'image';
  const isVideo = entry.kind === 'video';

  useEffect(() => {
    if (!isImage) return;
    const url = URL.createObjectURL(entry.file);
    setThumb(url);
    return () => URL.revokeObjectURL(url);
  }, [entry.file, isImage]);

  const ext = entry.file.name.split('.').pop()?.toUpperCase() || 'FILE';
  const trimmed = entry.trim && entry.trim.end > entry.trim.start;
  const wmCount = entry.watermark?.regions.length || 0;
  const enhanced = isEnhanceActive(entry.enhance);
  const done = entry.status === 'done' && !!entry.result;
  const working = entry.status === 'working';

  return (
    <div className={`file-row${done ? ' is-done' : ''}${entry.status === 'error' ? ' is-error' : ''}`}>
      <input
        type="checkbox"
        className="f-check"
        checked={entry.selected}
        onChange={() => onToggle(entry.id)}
        aria-label={`Selecionar ${entry.file.name}`}
        disabled={working}
      />

      <div className="thumb">
        {isImage && thumb ? <img src={thumb} alt="" /> : KIND_LABEL[entry.kind] || 'ARQ'}
      </div>

      <div className="f-info">
        <div className="f-name-row">
          <span className="f-name" title={entry.file.name}>
            {entry.file.name}
          </span>
          {done && <span className="f-badge ok">limpo</span>}
          {working && (
            <span className="f-badge work">
              <span className="spin" /> {Math.round(entry.progress * 100)}%
            </span>
          )}
          {entry.status === 'error' && <span className="f-badge bad">falhou</span>}
        </div>

        <div className="f-meta">
          <span>{formatBytes(entry.file.size)}</span>
          <span>{ext}</span>
          {trimmed && (
            <span className="tag">
              corte {formatTime(entry.trim!.start)} → {formatTime(entry.trim!.end)}
            </span>
          )}
          {entry.trim?.crop && (
            <span className="tag">
              {entry.trim.crop.width} × {entry.trim.crop.height} px
            </span>
          )}
          {wmCount > 0 && <span className="tag">marca d’água ×{wmCount}</span>}
          {enhanced && (
            <span className="tag">
              melhorado
              {entry.enhance && entry.enhance.upscale > 1.001
                ? ` ${String(entry.enhance.upscale).replace('.', ',')}×`
                : ''}
            </span>
          )}
        </div>

        {done && entry.result && (
          <div className="f-result" title={`Arquivo final: ${entry.result.name}`}>
            <IconDownload size={12} />
            <span className="f-result-name">{entry.result.name}</span>
            <span className="f-result-size">· {formatBytes(entry.result.blob.size)}</span>
          </div>
        )}

        {working && (
          <div className="progress">
            <i style={{ width: `${Math.max(4, Math.round(entry.progress * 100))}%` }} />
          </div>
        )}

        {entry.status === 'error' && (
          <div className="f-error">
            <span className="bad">{entry.error || 'falhou'}</span>
            <button className="btn xs ghost" onClick={() => onRetry(entry.id)}>
              Tentar de novo
            </button>
          </div>
        )}
      </div>

      <div className="f-actions">
        <button className="btn xs ghost" onClick={() => onInspect(entry.id)} title="Ver metadados encontrados">
          <IconEye size={13} /> Metadados
        </button>
        {isVideo && (
          <button
            className={`btn xs${trimmed ? ' active' : ' ghost'}`}
            onClick={() => onTrim(entry.id)}
            title="Cortar trecho ou recortar o enquadramento do vídeo"
          >
            <IconScissors size={13} /> {trimmed ? 'Corte ajustado' : 'Cortar'}
          </button>
        )}
        {isVideo && (
          <button type="button" className="btn xs ghost" onClick={() => onFrames(entry.file)} title="Extrair um quadro do vídeo como foto">
            <IconEye size={13} /> Quadro
          </button>
        )}
        {isVideo && (
          <button
            type="button"
            className={`btn xs${wmCount > 0 ? ' active' : ' ghost'}`}
            onClick={() => onWatermark(entry.id)}
            title="Apagar marca d’água — escolher as regiões (texto por inpainting; delogo como reserva)"
          >
            <IconTarget size={13} /> {wmCount > 0 ? `Marca d’água ×${wmCount}` : 'Marca d’água'}
          </button>
        )}
        {isVideo && (
          <button
            type="button"
            className={`btn xs${enhanced ? ' active' : ' ghost'}`}
            onClick={() => onEnhance(entry.id)}
            title="Upscale + nitidez + grão para deixar com menos cara de IA"
          >
            <IconSpark size={13} /> {enhanced ? 'Melhorado' : 'Melhorar'}
          </button>
        )}
        {isVideo && wmCount === 0 && (
          <button
            type="button"
            className="btn xs accent"
            disabled={busy || working}
            onClick={() => onRunningHub(entry.id)}
            title="Remove o letreiro RunningHub AI do topo esquerdo e já limpa o vídeo"
          >
            <IconBolt size={13} /> RunningHub AI
          </button>
        )}
        {done && (
          <button className="btn sm primary" onClick={() => onDownload(entry.id)} title={`Baixar ${entry.result!.name}`}>
            <IconDownload /> Baixar
          </button>
        )}
        <button className="btn xs ghost icon-only" onClick={() => onRemove(entry.id)} title="Remover da lista" aria-label={`Remover ${entry.file.name}`}>
          <IconTrash size={14} />
        </button>
      </div>
    </div>
  );
}
