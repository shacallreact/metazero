import React, { useCallback, useRef, useState } from 'react';
import { IconUpload, IconLock } from './Icons';

interface Props {
  onFiles: (files: File[]) => void;
  videoOnly?: boolean;
}

export default function DropZone({ onFiles, videoOnly = false }: Props) {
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

  return (
    <>
      <div
        className={`dropzone${drag ? ' drag' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDragEnter={(e) => {
          e.preventDefault();
          depth.current++;
          setDrag(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          e.preventDefault();
          depth.current--;
          if (depth.current <= 0) setDrag(false);
        }}
        onDrop={handleDrop}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
      >
        <div className="icon">
          <IconUpload size={26} />
        </div>
        <h2>{videoOnly ? 'Escolher vídeo para extrair uma foto' : 'Arraste e solte os seus arquivos aqui'}</h2>
        <p>
          ou clique para procurar · <span style={{ color: 'var(--accent)' }}>100% privado, sem upload</span>
        </p>
        <div className="formats">{videoOnly ? 'Arraste um vídeo aqui ou clique para escolher' : 'JPEG · PNG · WebP · HEIC · TIFF · PDF · MP4 · MOV · AVI · MKV'}</div>
        <div style={{ marginTop: 18 }}>
          <span className="pill">
            <IconLock /> processado no seu navegador
          </span>
        </div>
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
      </div>
    </>
  );
}
