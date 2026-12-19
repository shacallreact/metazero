import { useEffect, useRef, useState } from 'react';
import { baseOf, downloadBlob, formatTime } from '../lib/bytes';
import { IconDownload, IconX } from './Icons';

type ImageFormat = 'png' | 'jpg';

export function captureFrame(video: HTMLVideoElement, format: ImageFormat): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');
  if (!context || !canvas.width || !canvas.height || video.readyState < 2 || video.seeking) {
    return Promise.reject(new Error('Aguarde o quadro aparecer na prévia.'));
  }
  context.drawImage(video, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Não foi possível gerar a imagem.'));
    }, format === 'jpg' ? 'image/jpeg' : 'image/png', 0.95);
  });
}

export default function FrameModal({ file, onClose }: { file: File; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const mounted = useRef(false);
  const [url, setUrl] = useState('');
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [format, setFormat] = useState<ImageFormat>('png');

  useEffect(() => {
    mounted.current = true;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => {
      mounted.current = false;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function save() {
    const element = video.current;
    if (!element || saving) return;
    element.pause();
    setSaving(true);
    setError('');
    try {
      const stamp = formatTime(element.currentTime, true).replace(/:/g, '-');
      const blob = await captureFrame(element, format);
      if (mounted.current) downloadBlob(blob, `${baseOf(file.name)}-quadro-${stamp}.${format}`);
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : 'Falha ao salvar a imagem.');
    } finally {
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="frame-title" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h3 id="frame-title">Extrair quadro · {file.name}</h3>
          <button type="button" className="btn sm ghost x" aria-label="Fechar" onClick={onClose}><IconX /></button>
        </div>
        <div className="modal-body">
          {url && <video ref={video} className="trim-video" src={url} controls playsInline preload="auto"
            onLoadedMetadata={(event) => {
              const { duration } = event.currentTarget;
              setDuration(Number.isFinite(duration) ? duration : 0);
            }}
            onLoadedData={() => setReady(true)}
            onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
            onSeeking={() => setReady(false)}
            onSeeked={(event) => {
              setTime(event.currentTarget.currentTime);
              setReady(event.currentTarget.readyState >= 2);
            }}
            onError={() => {
              setReady(false);
              setError('Este vídeo não pôde ser reproduzido neste navegador. Tente um arquivo MP4 ou WebM compatível.');
            }} />}
          {duration > 0 && (
            <label className="slider-row" style={{ marginTop: 12 }}>
              <span>Momento</span>
              <input type="range" min={0} max={duration} step={0.001} value={time}
                onChange={(event) => {
                  const element = video.current;
                  if (!element) return;
                  const selected = Number(event.currentTarget.value);
                  element.pause();
                  element.currentTime = selected;
                  setTime(selected);
                }} />
              <span className="val">{formatTime(time, true)}</span>
            </label>
          )}
          {error && <p role="alert" className="bad">{error}</p>}
        </div>
        <div className="modal-foot">
          <label className="crop-dimensions">
            Formato <select value={format} onChange={(event) => setFormat(event.currentTarget.value as ImageFormat)}>
              <option value="png">PNG</option>
              <option value="jpg">JPG</option>
            </select>
          </label>
          <button type="button" className="btn primary" disabled={!ready || saving} onClick={save}>
            <IconDownload /> {saving ? 'Gerando…' : 'Baixar imagem'}
          </button>
        </div>
      </div>
    </div>
  );
}
