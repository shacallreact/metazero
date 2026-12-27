// Regioes prontas de marca d'agua (coordenadas normalizadas 0..1).
import type { WatermarkMark, WatermarkRegion } from './types';

/**
 * Letreiro "RunningHub AI" no canto superior esquerdo.
 * A proporcao muda entre video vertical e horizontal; a deteccao de tracos
 * dentro da regiao descarta o fundo e reconstroi so o texto.
 */
export function runningHubRegion(width: number, height: number): WatermarkRegion {
  if (width > height) return { x: 0.006, y: 0.004, w: 0.34, h: 0.09 };
  return { x: 0.006, y: 0.003, w: 0.35, h: 0.042 };
}

export function runningHubMark(width: number, height: number): WatermarkMark {
  return { width, height, regions: [runningHubRegion(width, height)] };
}

export function sameRegion(a: WatermarkRegion, b: WatermarkRegion): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) < 0.002;
  return near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);
}
