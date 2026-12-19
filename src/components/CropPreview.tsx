import { useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import type { CropRect } from '../lib/types';

export interface VideoSize { width: number; height: number }

const ratios = ['Original', '1:1', '16:9', '9:16', '4:3', '3:4', 'Livre'] as const;
type Ratio = typeof ratios[number];
type Corner = 'nw' | 'ne' | 'sw' | 'se';
const corners: Corner[] = ['nw', 'ne', 'sw', 'se'];
const even = (n: number) => Math.floor(n / 2) * 2;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function fullFrame(size: VideoSize): CropRect {
  return { x: 0, y: 0, width: even(size.width), height: even(size.height) };
}

function fit(width: number, height: number, ratio: number | null) {
  if (ratio) {
    width = Math.min(width, height * ratio);
    height = width / ratio;
  }
  return { width: Math.max(2, even(width)), height: Math.max(2, even(height)) };
}

interface Props {
  size: VideoSize;
  crop: CropRect | null;
  onChange: (crop: CropRect | null) => void;
  children: ReactNode;
}

export default function CropPreview({ size, crop, onChange, children }: Props) {
  const [ratio, setRatio] = useState<Ratio>(crop ? 'Livre' : 'Original');
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; rect: CropRect; handle: Corner | 'move' } | null>(null);
  const bounds = fullFrame(size);
  const rect = crop || bounds;
  const aspect = ratio === 'Original' ? size.width / size.height
    : ratio === 'Livre' ? null : Number(ratio.split(':')[0]) / Number(ratio.split(':')[1]);

  function commit(next: CropRect) {
    onChange(next.x === 0 && next.y === 0 && next.width === bounds.width && next.height === bounds.height ? null : next);
  }

  function choose(nextRatio: Ratio) {
    setRatio(nextRatio);
    if (nextRatio === 'Original') return onChange(null);
    if (nextRatio === 'Livre') return;
    const [w, h] = nextRatio.split(':').map(Number);
    const dimensions = fit(bounds.width, bounds.height, w / h);
    commit({ x: even((bounds.width - dimensions.width) / 2), y: even((bounds.height - dimensions.height) / 2), ...dimensions });
  }

  function startDrag(event: PointerEvent<HTMLElement>, handle: Corner | 'move') {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, rect, handle };
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const from = drag.current;
    const view = frame.current?.getBoundingClientRect();
    if (!from || !view?.width || !view.height) return;
    const dx = (event.clientX - from.x) * size.width / view.width;
    const dy = (event.clientY - from.y) * size.height / view.height;
    const start = from.rect;
    if (from.handle === 'move') {
      commit({ ...start, x: even(clamp(start.x + dx, 0, bounds.width - start.width)),
        y: even(clamp(start.y + dy, 0, bounds.height - start.height)) });
      return;
    }
    const west = from.handle.endsWith('w');
    const north = from.handle.startsWith('n');
    const anchorX = west ? start.x + start.width : start.x;
    const anchorY = north ? start.y + start.height : start.y;
    const maxWidth = west ? anchorX : bounds.width - anchorX;
    const maxHeight = north ? anchorY : bounds.height - anchorY;
    let width = clamp(start.width + (west ? -dx : dx), 2, maxWidth);
    let height = clamp(start.height + (north ? -dy : dy), 2, maxHeight);
    if (aspect) {
      if (Math.abs(dx) > Math.abs(dy) * aspect) height = Math.min(maxHeight, width / aspect);
      else width = Math.min(maxWidth, height * aspect);
    }
    const dimensions = fit(width, height, aspect);
    commit({ x: west ? anchorX - dimensions.width : anchorX,
      y: north ? anchorY - dimensions.height : anchorY, ...dimensions });
  }

  function setDimension(key: 'width' | 'height', raw: string) {
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 2) return;
    setRatio('Livre');
    const next = { ...rect, [key]: even(Math.min(value, bounds[key])) };
    next.x = Math.min(next.x, bounds.width - next.width);
    next.y = Math.min(next.y, bounds.height - next.height);
    commit(next);
  }

  const pointerHandlers = {
    onPointerMove: moveDrag,
    onPointerUp: () => { drag.current = null; },
    onPointerCancel: () => { drag.current = null; },
    onLostPointerCapture: () => { drag.current = null; },
  };

  return (
    <section className="crop-editor" aria-label="Enquadramento do vídeo">
      <div ref={frame} className="crop-frame" style={{ width: `min(100%, ${size.width / size.height * 46}vh)` }}>
        {children}
        <div className="crop-box" style={{
          left: `${rect.x / size.width * 100}%`, top: `${rect.y / size.height * 100}%`,
          width: `${rect.width / size.width * 100}%`, height: `${rect.height / size.height * 100}%`,
        }} onPointerDown={(e) => startDrag(e, 'move')} {...pointerHandlers}>
          {corners.map((corner) => (
            <span key={corner} className={`crop-handle crop-${corner}`} aria-hidden="true"
              onPointerDown={(e) => startDrag(e, corner)} />
          ))}
        </div>
      </div>
      <div className="crop-controls">
        <div className="crop-ratios" role="group" aria-label="Proporção">
          {ratios.map((value) => (
            <button type="button" key={value} className={`btn sm ${value === ratio ? 'primary' : 'ghost'}`}
              aria-pressed={value === ratio} onClick={() => choose(value)}>{value}</button>
          ))}
        </div>
        <label className="slider-row" style={{ width: '100%' }}>
          <span>Remover só o topo</span>
          <input type="range" min={0} max={bounds.height - 2} step={2}
            value={rect.x === 0 && rect.width === bounds.width && rect.y + rect.height === bounds.height ? rect.y : 0}
            onChange={(event) => {
              const top = Number(event.currentTarget.value);
              setRatio('Livre');
              commit({ x: 0, y: top, width: bounds.width, height: bounds.height - top });
            }} />
          <span className="val">{rect.x === 0 && rect.width === bounds.width && rect.y + rect.height === bounds.height ? rect.y : 0} px</span>
        </label>
        <div className="crop-dimensions">
          <label>Largura <input type="number" min={2} max={bounds.width} step={2}
            key={`w:${rect.width}`} defaultValue={rect.width}
            onBlur={(e) => setDimension('width', e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> px</label>
          <label>Altura <input type="number" min={2} max={bounds.height} step={2}
            key={`h:${rect.height}`} defaultValue={rect.height}
            onBlur={(e) => setDimension('height', e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> px</label>
        </div>
      </div>
    </section>
  );
}
