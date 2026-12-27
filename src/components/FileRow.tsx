import React, { useEffect, useState } from 'react';
import type { Entry } from '../lib/types';
import { formatBytes, formatTime } from '../lib/bytes';
import { IconEye, IconScissors, IconDownload, IconTrash, IconTarget, IconSpark } from './Icons';
import { isEnhanceActive } from '../lib/enhance';

interface Props {
  entry: Entry;
  onToggle: (id: string) => void;
  onInspect: (id: string) => void;
  onTrim: (id: string) => void;
  onFrames: (file: File) => void;
  onWatermark: (id: string) => void;
  onEnhance: (id: string) => void;
  onDownload: (id: string) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}

const KIND_LABEL: Record<string, string> = { image: 'IMG', pdf: 'PDF', video: 'VID', other: 'ARQ' };

export default function FileRow({ entry, onToggle, onInspect, onTrim, onFrames, onWatermark, onEnhance, onDownload, onRemove, onRetry }: Props) {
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

  return (
    <div className="file-row">
      <input
        type="checkbox"
        checked={entry.selected}
        onChange={() => onToggle(entry.id)}
        aria-label={`Selecionar ${entry.file.name}`}
      />

      <div className="thumb">
        {isImage && thumb ? <img src={thumb} alt="" /> : KIND_LABEL[entry.kind] || 'ARQ'}
      </div>

      <div className="f-info">
        <div className="f-name" title={entry.file.name}>
          {entry.file.name}
        </div>
        <div className="f-meta">
          <span>{formatBytes(entry.file.size)}</span>
          <span>{ext}</span>
          {trimmed && (
            <span className="tag">corte {formatTime(entry.trim!.start)} → {formatTime(entry.trim!.end)}</span>
          )}
          {entry.trim?.crop && <span className="tag">{entry.trim.crop.width} × {entry.trim.crop.height} px</span>}
          {wmCount > 0 && <span className="tag">marca d’água ×{wmCount}</span>}
          {enhanced && (
            <span className="tag">
              melhorado{entry.enhance && entry.enhance.upscale > 1.001 ? ` ${String(entry.enhance.upscale).replace('.', ',')}×` : ''}
            </span>
          )}
          {entry.status === 'done' && <span className="tag">limpo · {formatBytes(entry.result!.blob.size)}</span>}
          {entry.status === 'error' && <span className="bad">{entry.error || 'falhou'}</span>}
          {entry.status === 'working' && <span>processando… {Math.round(entry.progress * 100)}%</span>}
        </div>
        {entry.status === 'working' && (
          <div className="progress">
            <i style={{ width: `${Math.max(4, Math.round(entry.progress * 100))}%` }} />
          </div>
        )}
      </div>

      <div className="f-actions">
        <button className="btn sm ghost" onClick={() => onInspect(entry.id)} title="Ver metadados encontrados">
          <IconEye /> Metadados
        </button>
        {isVideo && (
          <button
            className={`btn sm${trimmed ? ' primary' : ' ghost'}`}
            onClick={() => onTrim(entry.id)}
            title="Cortar trecho do vídeo (ex.: remover marca d'água)"
          >
            <IconScissors /> {trimmed ? 'Corte ajustado' : 'Cortar'}
          </button>
        )}
        {isVideo && (
          <button type="button" className="btn sm ghost" onClick={() => onFrames(entry.file)}>
            Extrair quadro
          </button>
        )}
        {isVideo && (
          <button
            className={`btn sm${wmCount > 0 ? ' primary' : ' ghost'}`}
            onClick={() => onWatermark(entry.id)}
            title="Apagar marca d'água reconstruindo o fundo (texto por inpainting; delogo como reserva)"
          >
            <IconTarget /> {wmCount > 0 ? `Marca d’água ×${wmCount}` : 'Marca d’água'}
          </button>
        )}
        {isVideo && (
          <button
            className={`btn sm${enhanced ? ' primary' : ' ghost'}`}
            onClick={() => onEnhance(entry.id)}
            title="Upscale + nitidez + grão para deixar com menos cara de IA"
          >
            <IconSpark /> {enhanced ? 'Melhorado' : 'Melhorar (anti-IA)'}
          </button>
        )}
        {entry.status === 'done' && (
          <button className="btn sm primary" onClick={() => onDownload(entry.id)} title={`Baixar ${entry.result!.name}`}>
            <IconDownload /> Baixar
          </button>
        )}
        {entry.status === 'error' && (
          <button className="btn sm" onClick={() => onRetry(entry.id)}>
            Tentar de novo
          </button>
        )}
        <button className="btn sm danger" onClick={() => onRemove(entry.id)} title="Remover da lista">
          <IconTrash />
        </button>
      </div>
    </div>
  );
}
