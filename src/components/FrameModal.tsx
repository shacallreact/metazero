import { useEffect, useRef, useState } from 'react';
import { baseOf, downloadBlob, formatTime } from '../lib/bytes';
import { IconDownload, IconX } from './Icons';
import { extractVideoFrame } from '../lib/ffmpeg';

type ImageFormat = 'png' | 'jpg';

function encodeFrame(source: CanvasImageSource, width: number, height: number, top: number, format: ImageFormat): Promise<Blob> {
  const cut = Math.min(top, height - 1);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height - cut;
  const context = canvas.getContext('2d');
  if (!context || !width || !height) return Promise.reject(new Error('Não foi possível ler o quadro.'));
  context.drawImage(source, 0, cut, width, canvas.height, 0, 0, width, canvas.height);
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
  const [top, setTop] = useState(0);
  const [decoded, setDecoded] = useState<{ blob: Blob; url: string; time: number; height: number } | null>(null);

  useEffect(() => () => {
    if (decoded) URL.revokeObjectURL(decoded.url);
  }, [decoded]);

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

  async function decodePreview() {
    if (saving) return;
    video.current?.pause();
    setSaving(true);
    setError('');
    try {
      const blob = await extractVideoFrame(file, time);
      const bitmap = await createImageBitmap(blob);
      const height = bitmap.height;
      bitmap.close();
      if (mounted.current) setDecoded({ blob, url: URL.createObjectURL(blob), time, height });
    } catch {
      if (mounted.current) setError('Não foi possível gerar a prévia neste momento. Tente outro segundo do vídeo.');
    } finally {
      if (mounted.current) setSaving(false);
    }
  }

  async function save() {
    const element = video.current;
    if (saving || (!element && !decoded)) return;
    element?.pause();
    setSaving(true);
    setError('');
    try {
      const useDecoded = decoded?.time === time;
      const stamp = formatTime(useDecoded ? time : element?.currentTime ?? time, true).replace(/:/g, '-');
      let blob: Blob;
      if (useDecoded) {
        const bitmap = await createImageBitmap(decoded.blob);
        try { blob = await encodeFrame(bitmap, bitmap.width, bitmap.height, top, format); }
        finally { bitmap.close(); }
      } else {
        if (!element || element.seeking || element.readyState < 2 || !element.videoWidth) {
          throw new Error('Aguarde a prévia ou clique em “Gerar prévia alternativa”.');
        }
        blob = await encodeFrame(element, element.videoWidth, element.videoHeight, top, format);
      }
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
          {decoded?.time === time && <img className="trim-video" style={{ objectFit: 'contain' }} src={decoded.url} alt="Quadro decodificado" />}
          {url && <video style={{ display: decoded?.time === time ? "none" : undefined }} ref={video} className="trim-video" src={url} controls playsInline preload="auto"
            onLoadedMetadata={(event) => {
              const { duration } = event.currentTarget;
              setDuration(Number.isFinite(duration) ? duration : 0);
            }}
            onLoadedData={(event) => setReady(event.currentTarget.videoWidth > 0)}
            onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
            onSeeking={() => setReady(false)}
            onSeeked={(event) => {
              setTime(event.currentTarget.currentTime);
              setReady(event.currentTarget.readyState >= 2 && event.currentTarget.videoWidth > 0);
            }}
            onError={() => {
              setReady(false);
              setError('A prévia do navegador falhou. Use “Gerar prévia alternativa”.');
            }} />}
          {duration > 0 && (
            <label className="slider-row" style={{ marginTop: 12 }}>
              <span>Momento</span>
              <input type="range" min={0} max={duration} step={0.001} value={time} disabled={saving}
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
          {duration === 0 && (
            <label>Momento em segundos <input type="number" min={0} step={0.1} value={time}
              disabled={saving} onChange={(event) => setTime(Math.max(0, Number(event.currentTarget.value) || 0))} /></label>
          )}
          <div className="crop-controls">
            <button type="button" className="btn sm ghost" disabled={saving} onClick={decodePreview}>
              Gerar prévia alternativa
            </button>
            <label>Remover só o topo <input type="number" min={0}
              max={Math.max(0, (decoded?.height || video.current?.videoHeight || 1) - 1)}
              value={top} onChange={(event) => setTop(Math.max(0, Math.floor(Number(event.currentTarget.value) || 0)))} /> px</label>
          </div>
          {error && <p role="alert" className="bad">{error}</p>}
        </div>
        <div className="modal-foot">
          <label className="crop-dimensions">
            Formato <select value={format} onChange={(event) => setFormat(event.currentTarget.value as ImageFormat)}>
              <option value="png">PNG</option>
              <option value="jpg">JPG</option>
            </select>
          </label>
          <button type="button" className="btn primary" disabled={(!ready && decoded?.time !== time) || saving} onClick={save}>
            <IconDownload /> {saving ? 'Gerando…' : 'Baixar imagem'}
          </button>
        </div>
      </div>
    </div>
  );
}
