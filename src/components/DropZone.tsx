import React, { useCallback, useRef, useState } from 'react';
import { IconUpload, IconLock, IconBolt } from './Icons';

interface Props {
  onFiles: (files: File[]) => void;
  videoOnly?: boolean;
  /** Versao baixa para quando ja existem arquivos na lista. */
  compact?: boolean;
}

export default function DropZone({ onFiles, videoOnly = false, compact = false }: Props) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      depth.current = 0;
      setDrag(false);
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length) onFiles(files);
    },
    [onFiles],
  );

  const input = (
    <input
      ref={inputRef}
      className="sr-only"
      type="file"
      multiple={!videoOnly}
      accept={videoOnly ? 'video/*,.mkv,.avi,.mov' : 'image/*,.heic,.heif,.tif,.tiff,.pdf,video/*,.mkv,.avi,.mov'}
      onChange={(e) => {
        const files = Array.from(e.target.files || []);
        if (files.length) onFiles(files);
        e.target.value = '';
      }}
    />
  );

  const common = {
    className: `dropzone${compact ? ' compact' : ''}${drag ? ' drag' : ''}`,
    onClick: () => inputRef.current?.click(),
    onDragEnter: (e: React.DragEvent) => {
      e.preventDefault();
      depth.current++;
      setDrag(true);
    },
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDragLeave: (e: React.DragEvent) => {
      e.preventDefault();
      depth.current--;
      if (depth.current <= 0) setDrag(false);
    },
    onDrop: handleDrop,
    role: 'button',
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
    },
  } as const;

  if (compact) {
    return (
      <div {...common} aria-label={videoOnly ? 'Escolher vídeo' : 'Adicionar mais arquivos'}>
        <div className="dz-icon">
          <IconUpload size={17} />
        </div>
        <div className="dz-compact-text">
          <b>{videoOnly ? 'Escolher outro vídeo' : 'Adicionar mais arquivos'}</b>
          <span>ou arraste e solte aqui</span>
        </div>
        {input}
      </div>
    );
  }

  return (
    <div {...common}>
      <div className="dz-glow" aria-hidden="true" />
      <div className="dz-icon big">
        <IconUpload size={26} />
      </div>
      <h2 className="dz-title">
        {videoOnly ? 'Solte um vídeo para extrair uma foto' : 'Arraste seus arquivos para cá'}
      </h2>
      <p className="dz-sub">
        ou <span>clique para selecionar</span> · fotos, PDFs e vídeos, em lote
      </p>
      <div className="dz-formats">
        {videoOnly ? (
          <span>MP4 · MOV · MKV · AVI · WEBM</span>
        ) : (
          <>
            <span>JPEG</span>
            <span>PNG</span>
            <span>WEBP</span>
            <span>HEIC</span>
            <span>PDF</span>
            <span>MP4</span>
            <span>MOV</span>
            <span>MKV</span>
          </>
        )}
      </div>
      <div className="dz-foot">
        <span className="pill">
          <IconLock size={12} /> 100% local · nada é enviado
        </span>
        {!videoOnly && (
          <span className="dz-tip">
            <IconBolt size={12} /> vídeo com “RunningHub AI”? dá para tirar em 1 clique
          </span>
        )}
      </div>
      {input}
    </div>
  );
}
