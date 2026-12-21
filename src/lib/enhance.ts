import type { EnhanceOpts } from './types';

export const NEUTRAL_ENHANCE: EnhanceOpts = {
  upscale: 1,
  sharpen: 0,
  denoise: 0,
  grain: 0,
  contrast: 1,
  saturation: 1,
  warmth: 0,
};

export const ENHANCE_PRESETS: Array<{ id: string; label: string; hint: string; opts: EnhanceOpts }> = [
  {
    id: 'natural',
    label: 'Natural',
    hint: 'Upscale 1,5× + nitidez leve + grão discreto',
    opts: { upscale: 1.5, sharpen: 0.55, denoise: 0.22, grain: 0.16, contrast: 1.02, saturation: 0.98, warmth: 0.03 },
  },
  {
    id: 'medio',
    label: 'Anti-IA (médio)',
    hint: 'Upscale 2× + nitidez + grão + cor mais natural',
    opts: { upscale: 2, sharpen: 0.85, denoise: 0.32, grain: 0.26, contrast: 1.04, saturation: 0.97, warmth: 0.05 },
  },
  {
    id: 'forte',
    label: 'Anti-IA (forte)',
    hint: 'Upscale 2× + nitidez forte + mais grão e textura',
    opts: { upscale: 2, sharpen: 1.15, denoise: 0.42, grain: 0.36, contrast: 1.06, saturation: 0.95, warmth: 0.07 },
  },
  {
    id: 'upscale',
    label: 'Só upscale 2×',
    hint: 'Lanczos 2× sem mexer em cor/grão',
    opts: { ...NEUTRAL_ENHANCE, upscale: 2, sharpen: 0.35 },
  },
];

export function isEnhanceActive(e: EnhanceOpts | null | undefined): boolean {
  if (!e) return false;
  return (
    e.upscale > 1.001 ||
    e.sharpen > 0.001 ||
    e.denoise > 0.001 ||
    e.grain > 0.001 ||
    Math.abs(e.contrast - 1) > 0.001 ||
    Math.abs(e.saturation - 1) > 0.001 ||
    Math.abs(e.warmth) > 0.001
  );
}

export function sameEnhance(a: EnhanceOpts, b: EnhanceOpts): boolean {
  return (
    a.upscale === b.upscale &&
    a.sharpen === b.sharpen &&
    a.denoise === b.denoise &&
    a.grain === b.grain &&
    a.contrast === b.contrast &&
    a.saturation === b.saturation &&
    a.warmth === b.warmth
  );
}

/** Resolução de saída aproximada (dimensões pares, como o filtro scale faz). */
export function scaledDims(w: number, h: number, upscale: number): { w: number; h: number } {
  const f = upscale > 1.001 ? upscale : 1;
  return {
    w: Math.max(2, Math.round((w * f) / 2) * 2),
    h: Math.max(2, Math.round((h * f) / 2) * 2),
  };
}

/** string CSS para aproximar o resultado na prévia. */
export function previewFilter(e: EnhanceOpts): string {
  const parts = [`contrast(${e.contrast.toFixed(3)})`, `saturate(${e.saturation.toFixed(3)})`];
  // nitidez não existe em CSS; um leve contraste local dá a sensação
  if (e.sharpen > 0.01) parts.push(`brightness(${(1 + Math.min(0.06, e.sharpen * 0.03)).toFixed(3)})`);
  return parts.join(' ');
}
