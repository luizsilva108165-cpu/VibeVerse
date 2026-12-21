import type {
  AspectRatioKey,
  BeautySettings,
  CameraSimulation,
  EffectItem,
  FilterParameters,
  FilterPreset,
  NormalizedCropRect,
  StickerOverlayItem,
  StudioAdjustments,
  StudioFrameStyle,
  TextOverlayItem,
} from '../types';
import { NEUTRAL_FILTER_PARAMS } from '../data/filters';
import { formatDateStamp } from './settingsService';

export const DEFAULT_STUDIO_ADJUSTMENTS: StudioAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  sharpness: 0,
  clarity: 0,
  fade: 0,
  grain: 0,
  vignette: 0,
};

export function normalizeStudioAdjustments(
  input?: Partial<StudioAdjustments> | null
): StudioAdjustments {
  return {
    ...DEFAULT_STUDIO_ADJUSTMENTS,
    ...(input || {}),
  };
}

export function mergeFilterAndAdjustments(
  preset: FilterPreset,
  intensityPct: number,
  adjustments: StudioAdjustments = DEFAULT_STUDIO_ADJUSTMENTS,
  beauty?: BeautySettings
): FilterParameters {
  const t = Math.max(0, Math.min(1, intensityPct / 100));
  const p = preset.params;
  const adj = normalizeStudioAdjustments(adjustments);

  return {
    exposure: p.exposure * t + adj.exposure,
    brightness:
      p.brightness * t +
      adj.brightness +
      (beauty ? beauty.faceLighting * 0.35 + (beauty.skinBrightness ?? 0) * 0.32 : 0),
    contrast:
      p.contrast * t +
      adj.contrast +
      adj.clarity * 0.28 -
      (beauty ? beauty.skinSmoothing * 0.14 + (beauty.skinMatte ?? 0) * 0.1 : 0),
    saturation:
      p.saturation * t +
      adj.saturation +
      (beauty ? beauty.warmthGlow * 0.08 + (beauty.skinGlow ?? 0) * 0.06 : 0),
    temperature:
      p.temperature * t +
      adj.temperature +
      (beauty ? beauty.warmthGlow * 0.18 + (beauty.skinToneAdjust ?? 0) * 0.34 : 0),
    tint: p.tint * t + adj.tint,
    highlights: p.highlights * t + adj.highlights,
    shadows:
      p.shadows * t +
      adj.shadows +
      (beauty ? beauty.skinEvenness * 0.12 + (beauty.skinGlow ?? 0) * 0.1 : 0),
    sepia: p.sepia * t,
    hueRotate: p.hueRotate * t,
    fade: Math.max(0, Math.min(70, p.fade * t + adj.fade)),
    grain: Math.min(100, p.grain * t + adj.grain),
    vignette: Math.min(100, p.vignette * t + adj.vignette),
    sharpness: Math.min(100, Math.max(0, p.sharpness * t + adj.sharpness + Math.max(0, adj.clarity) * 0.35)),
    bloom: Math.min(
      100,
      p.bloom * t +
        (beauty ? beauty.skinSmoothing * 0.16 + (beauty.skinGlow ?? 0) * 0.2 : 0) +
        Math.max(0, -adj.clarity) * 0.45
    ),
    lightLeak: t > 0.1 ? p.lightLeak : 'none',
    chromatic: (p.chromatic || 0) * t,
  };
}

/**
 * Applies the active simulated camera's optical processing profile on top of
 * the merged filter/mode parameters. Returns params untouched for Original Camera.
 */
export function applyCameraSimulationProfile(
  params: FilterParameters,
  simulation?: CameraSimulation | null
): FilterParameters {
  if (!simulation || simulation.isDefault || simulation.id === 'standard') {
    return params;
  }
  const sp = simulation.processingProfile;
  return {
    ...params,
    exposure: Math.max(-50, Math.min(50, params.exposure + sp.exposure)),
    contrast: Math.max(-50, Math.min(50, params.contrast + sp.contrast)),
    saturation: Math.max(-100, Math.min(100, params.saturation + sp.saturation)),
    temperature: Math.max(-50, Math.min(50, params.temperature + sp.temperature)),
    fade: Math.max(0, Math.min(70, Math.max(params.fade, sp.fade))),
    grain: Math.max(0, Math.min(100, Math.max(params.grain, sp.grain))),
    vignette: Math.max(0, Math.min(100, Math.max(params.vignette, sp.vignette))),
    sharpness: Math.max(0, Math.min(100, Math.max(params.sharpness, sp.sharpness))),
    bloom: Math.max(0, Math.min(100, Math.max(params.bloom, sp.bloom))),
    chromatic: Math.max(0, Math.min(100, Math.max(params.chromatic || 0, sp.chromatic))),
    lightLeak:
      params.lightLeak && params.lightLeak !== 'none'
        ? params.lightLeak
        : sp.lightLeak,
  };
}

export function buildCssFilterString(params: FilterParameters): string {
  const brightness = Math.max(
    0.35,
    1 + params.brightness / 120 + params.exposure / 110 + params.highlights / 320 + params.shadows / 360
  );
  const contrast = Math.max(0.45, 1 + params.contrast / 100 - params.fade / 260);
  const saturate = Math.max(0, 1 + params.saturation / 100);
  const sepia = Math.max(
    0,
    Math.min(1, params.sepia / 100 + (params.temperature > 0 ? params.temperature / 200 : 0))
  );
  const coolShift = params.temperature < 0 ? params.temperature * 0.28 : 0;
  const hue = params.hueRotate + coolShift + params.tint * 0.2;

  const parts = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];

  if (sepia > 0.005) {
    parts.push(`sepia(${sepia.toFixed(3)})`);
  }
  if (Math.abs(hue) > 0.3) {
    parts.push(`hue-rotate(${hue.toFixed(1)}deg)`);
  }

  return parts.join(' ');
}

export function buildPreviewFilterCss(preset: FilterPreset, intensity: number = 100): string {
  return buildCssFilterString(mergeFilterAndAdjustments(preset, intensity));
}

export function getAspectRatioValue(ratio: AspectRatioKey): number {
  switch (ratio) {
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    case '4:3':
      return 4 / 3;
    case '1:1':
      return 1;
    case '3:4':
    default:
      return 3 / 4;
  }
}

export function getAspectRatioCss(ratio: AspectRatioKey | 'original'): string {
  if (ratio === 'original') return 'auto';
  return ratio.replace(':', ' / ');
}

let cachedGrainCanvas: HTMLCanvasElement | null = null;
function getGrainCanvas(): HTMLCanvasElement {
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const ctx = tile.getContext('2d');
  if (ctx) {
    const imgData = ctx.createImageData(160, 160);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 34;
    }
    ctx.putImageData(imgData, 0, 0);
  }
  cachedGrainCanvas = tile;
  return tile;
}

export function drawOpticalOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: FilterParameters,
  effect?: EffectItem,
  effectIntensity: number = 60,
  timeSeconds: number = 0
): void {
  const eAmt = Math.max(0, Math.min(1, effectIntensity / 100));

  if (params.temperature < -4) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(140, 175, 220, ${Math.min(0.24, Math.abs(params.temperature) / 145)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (params.temperature > 6) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(255, 185, 115, ${Math.min(0.24, params.temperature / 150)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (Math.abs(params.tint) > 3) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const alpha = Math.min(0.22, Math.abs(params.tint) / 160);
    ctx.fillStyle = params.tint > 0 ? `rgba(215, 140, 175, ${alpha})` : `rgba(130, 200, 155, ${alpha})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (params.bloom > 6) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      0,
      width * 0.5,
      height * 0.48,
      Math.max(width, height) * 0.72
    );
    g.addColorStop(0, `rgba(248, 246, 242, ${Math.min(0.18, params.bloom / 320)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (params.fade > 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(28, 30, 35, ${Math.min(0.36, params.fade / 100)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  const leakKind = params.lightLeak || 'none';
  if (leakKind !== 'none') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    if (leakKind === 'warm-edge' || leakKind === 'sunset-streak') {
      const x = width * (leakKind === 'warm-edge' ? 0.04 : 0.92);
      const y = height * (leakKind === 'warm-edge' ? 0.45 : 0.25);
      const grad = ctx.createRadialGradient(x, y, 0, x, y, Math.max(width, height) * 0.65);
      grad.addColorStop(0, 'rgba(255, 148, 72, 0.34)');
      grad.addColorStop(0.45, 'rgba(255, 98, 62, 0.12)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (leakKind === 'silver-haze') {
      const grad = ctx.createRadialGradient(
        width * 0.85,
        height * 0.18,
        0,
        width * 0.85,
        height * 0.18,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, 'rgba(225, 230, 238, 0.28)');
      grad.addColorStop(0.5, 'rgba(170, 178, 190, 0.1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (leakKind === 'cool-prism') {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, 'rgba(180, 210, 235, 0.2)');
      grad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, 'rgba(235, 225, 215, 0.2)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  if (effect && effect.status === 'live' && effect.renderKind !== 'none' && eAmt > 0) {
    ctx.save();
    if (effect.renderKind === 'warm-leak') {
      ctx.globalCompositeOperation = 'screen';
      const drift = Math.sin(timeSeconds * 0.7) * 0.04;
      const g = ctx.createRadialGradient(width * (0.08 + drift), height * 0.35, 0, width * 0.1, height * 0.35, width * 0.78);
      g.addColorStop(0, `rgba(255, 152, 72, ${0.48 * eAmt})`);
      g.addColorStop(0.5, `rgba(240, 88, 62, ${0.2 * eAmt})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (effect.renderKind === 'silver-flare') {
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(width * 0.82, height * 0.2, 0, width * 0.82, height * 0.2, Math.max(width, height) * 0.8);
      g.addColorStop(0, `rgba(232, 236, 242, ${0.42 * eAmt})`);
      g.addColorStop(0.45, `rgba(170, 176, 186, ${0.16 * eAmt})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (effect.renderKind === 'prism-refract' || effect.renderKind === 'shimmer-drift') {
      ctx.globalCompositeOperation = 'screen';
      const shift = Math.sin(timeSeconds * 0.9) * width * 0.12;
      const g = ctx.createLinearGradient(shift, 0, width + shift * 0.5, height);
      g.addColorStop(0, `rgba(180, 215, 240, ${0.22 * eAmt})`);
      g.addColorStop(0.45, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(240, 225, 210, ${0.22 * eAmt})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (effect.renderKind === 'soft-bloom') {
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(width * 0.5, height * 0.45, 0, width * 0.5, height * 0.45, Math.max(width, height) * 0.65);
      g.addColorStop(0, `rgba(255, 250, 244, ${0.2 * eAmt})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (effect.renderKind === 'chromatic-shift') {
      ctx.globalCompositeOperation = 'screen';
      const edge = Math.max(6, width * 0.015 * eAmt);
      ctx.strokeStyle = `rgba(220, 225, 232, ${0.32 * eAmt})`;
      ctx.lineWidth = edge;
      ctx.strokeRect(edge / 2, 0, width - edge, height);
      ctx.strokeStyle = `rgba(130, 175, 210, ${0.22 * eAmt})`;
      ctx.strokeRect(-edge / 4, 0, width + edge / 2, height);
    } else if (effect.renderKind === 'vignette-tunnel') {
      const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.22, width / 2, height / 2, Math.max(width, height) * 0.68);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(8, 9, 11, ${0.8 * eAmt})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (effect.renderKind === 'film-dust') {
      ctx.fillStyle = `rgba(240, 241, 243, ${0.42 * eAmt})`;
      for (let i = 0; i < 14; i++) {
        const seed = Math.floor(timeSeconds * 4) + i * 19.37;
        const sx = ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1;
        const sy = ((Math.cos(seed * 78.233) * 12345.6789) % 1 + 1) % 1;
        ctx.beginPath();
        ctx.arc(sx * width, sy * height, 0.8 + (i % 3) * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effect.renderKind === 'vhs-tape') {
      // Soft green/amber magnetic tint + scan lines + tracking bar
      ctx.fillStyle = `rgba(38, 62, 48, ${0.14 * eAmt})`;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.22 * eAmt})`;
      const step = Math.max(3, Math.round(height / 140));
      for (let y = 0; y < height; y += step * 2) {
        ctx.fillRect(0, y, width, 1);
      }
      const barY = ((timeSeconds * 0.18) % 1) * height;
      ctx.fillStyle = `rgba(240, 246, 255, ${0.16 * eAmt})`;
      ctx.fillRect(0, barY, width, Math.max(4, height * 0.018));
      // Warm tracking edge bleed
      ctx.strokeStyle = `rgba(255, 86, 120, ${0.28 * eAmt})`;
      ctx.lineWidth = Math.max(2, width * 0.008);
      ctx.strokeRect(2, 2, width - 4, height - 4);
    } else if (effect.renderKind === 'rgb-split') {
      ctx.globalCompositeOperation = 'screen';
      const shift = Math.max(4, width * 0.016 * eAmt);
      ctx.fillStyle = `rgba(255, 50, 80, ${0.16 * eAmt})`;
      ctx.fillRect(-shift, 0, shift * 1.4, height);
      ctx.fillStyle = `rgba(40, 235, 255, ${0.16 * eAmt})`;
      ctx.fillRect(width - shift * 0.4, 0, shift * 1.4, height);
      ctx.strokeStyle = `rgba(255, 70, 90, ${0.38 * eAmt})`;
      ctx.lineWidth = shift * 0.45;
      ctx.strokeRect(shift * 0.4, 0, width - shift * 0.8, height);
      ctx.strokeStyle = `rgba(0, 240, 255, ${0.38 * eAmt})`;
      ctx.strokeRect(0, 0, width, height);
    } else if (effect.renderKind === 'glitch-shift') {
      ctx.globalCompositeOperation = 'screen';
      const bands = 6;
      for (let i = 0; i < bands; i++) {
        const seed = Math.floor(timeSeconds * 8) * 17.3 + i * 31.7;
        const y = (((Math.sin(seed) * 43758.5453) % 1 + 1) % 1) * height;
        const bh = Math.max(4, height * (0.012 + (i % 3) * 0.014));
        const shiftX = (Math.cos(seed * 1.7) * width * 0.06) * eAmt;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(0, 245, 255, ${0.24 * eAmt})`
          : `rgba(255, 52, 128, ${0.24 * eAmt})`;
        ctx.fillRect(shiftX, y, width, bh);
      }
    } else if (effect.renderKind === 'motion-trails') {
      ctx.globalCompositeOperation = 'screen';
      const dx = Math.sin(timeSeconds * 2.4) * width * 0.025 * eAmt;
      const g = ctx.createLinearGradient(0, 0, width, height);
      g.addColorStop(0, `rgba(180, 220, 255, ${0.18 * eAmt})`);
      g.addColorStop(0.5, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(255, 200, 235, ${0.16 * eAmt})`);
      ctx.fillStyle = g;
      ctx.fillRect(dx, 0, width, height);
      ctx.strokeStyle = `rgba(240, 245, 255, ${0.18 * eAmt})`;
      ctx.lineWidth = Math.max(2, width * 0.01 * eAmt);
      ctx.strokeRect(dx * 0.5, 0, width, height);
    } else if (effect.renderKind === 'scan-lines') {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.26 * eAmt})`;
      const step = Math.max(2, Math.round(height / 180));
      for (let y = 0; y < height; y += step * 2) {
        ctx.fillRect(0, y, width, step * 0.85);
      }
    } else if (effect.renderKind === 'neon-glow') {
      ctx.globalCompositeOperation = 'screen';
      const leftGlow = ctx.createRadialGradient(0, height * 0.45, 0, 0, height * 0.45, width * 0.72);
      leftGlow.addColorStop(0, `rgba(0, 242, 255, ${0.38 * eAmt})`);
      leftGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = leftGlow;
      ctx.fillRect(0, 0, width, height);
      const rightGlow = ctx.createRadialGradient(width, height * 0.55, 0, width, height * 0.55, width * 0.72);
      rightGlow.addColorStop(0, `rgba(255, 58, 178, ${0.38 * eAmt})`);
      rightGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rightGlow;
      ctx.fillRect(0, 0, width, height);
    } else if (effect.renderKind === 'floating-golden-particles') {
      ctx.globalCompositeOperation = 'screen';
      const count = 34;
      for (let i = 0; i < count; i++) {
        const seed = i * 17.31;
        const px = (((Math.sin(seed * 12.98) * 43758.5) % 1 + 1) % 1 + Math.sin(timeSeconds * 0.45 + seed) * 0.035) * width;
        const py = ((((Math.cos(seed * 78.23) * 12345.6) % 1 + 1) % 1) - (timeSeconds * (0.04 + (i % 5) * 0.012)) % 1 + 2) % 1 * height;
        const r = Math.max(1.5, Math.min(width, height) * (0.004 + (i % 4) * 0.0038));
        const twinkle = 0.5 + 0.5 * Math.sin(timeSeconds * 2.5 + seed);
        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 3.2);
        g.addColorStop(0, `rgba(255, 232, 165, ${0.88 * eAmt * twinkle})`);
        g.addColorStop(0.45, `rgba(245, 190, 82, ${0.42 * eAmt * twinkle})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effect.renderKind === 'realistic-snowfall') {
      const count = 52;
      for (let i = 0; i < count; i++) {
        const depth = (i % 3) + 1;
        const speed = 0.06 + depth * 0.038;
        const sx = ((((Math.sin(i * 41.7) * 43758.5) % 1 + 1) % 1) + Math.sin(timeSeconds * 0.9 + i * 0.7) * 0.025 + 1) % 1;
        const sy = ((((Math.cos(i * 19.3) * 12345.6) % 1 + 1) % 1) + timeSeconds * speed) % 1;
        const r = Math.max(1.2, Math.min(width, height) * (0.002 + depth * 0.0022));
        const g = ctx.createRadialGradient(sx * width, sy * height, 0, sx * width, sy * height, r * 1.9);
        g.addColorStop(0, `rgba(255, 255, 255, ${(0.45 + depth * 0.16) * eAmt})`);
        g.addColorStop(1, 'rgba(220, 238, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx * width, sy * height, r * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effect.renderKind === 'firefly-aura') {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 20; i++) {
        const a = timeSeconds * (0.28 + (i % 5) * 0.07) + i * 1.9;
        const rad = 0.18 + ((i * 37) % 32) / 100;
        const px = width * (0.5 + Math.cos(a) * rad * 1.25);
        const py = height * (0.5 + Math.sin(a * 1.3 + i) * rad);
        const pulse = Math.pow(0.5 + 0.5 * Math.sin(timeSeconds * 3.1 + i * 2.1), 2);
        const r = Math.max(4, Math.min(width, height) * (0.01 + (i % 3) * 0.006));
        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.8);
        g.addColorStop(0, `rgba(255, 245, 168, ${0.95 * eAmt * pulse})`);
        g.addColorStop(0.4, `rgba(182, 230, 82, ${0.42 * eAmt * pulse})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effect.renderKind === 'floating-crystal-particles') {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 22; i++) {
        const px = (((Math.sin(i * 29.1) * 43758.5) % 1 + 1) % 1) * width;
        const py = ((((Math.cos(i * 11.7) * 12345.6) % 1 + 1) % 1) - (timeSeconds * 0.05) % 1 + 2) % 1 * height;
        const sz = Math.max(4, Math.min(width, height) * (0.01 + (i % 4) * 0.005));
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(timeSeconds * (i % 2 === 0 ? 0.7 : -0.7) + i);
        ctx.fillStyle = `rgba(215, 242, 255, ${0.42 * eAmt})`;
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.78 * eAmt})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.68, 0);
        ctx.lineTo(0, sz);
        ctx.lineTo(-sz * 0.68, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (effect.renderKind === 'neon-face-aura') {
      ctx.globalCompositeOperation = 'screen';
      const pulse = 0.88 + 0.12 * Math.sin(timeSeconds * 2.6);
      const rOuter = Math.min(width, height) * 0.44 * pulse;
      const halo = ctx.createRadialGradient(width * 0.5, height * 0.44, rOuter * 0.35, width * 0.5, height * 0.44, rOuter * 1.25);
      halo.addColorStop(0, 'rgba(0,0,0,0)');
      halo.addColorStop(0.55, `rgba(0, 238, 255, ${0.28 * eAmt})`);
      halo.addColorStop(0.8, `rgba(255, 48, 178, ${0.32 * eAmt})`);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = `rgba(120, 250, 255, ${0.48 * eAmt})`;
      ctx.lineWidth = Math.max(2, Math.min(width, height) * 0.006);
      ctx.beginPath();
      ctx.ellipse(width * 0.5, height * 0.44, rOuter * 0.72, rOuter * 0.92, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (effect.renderKind === 'celestial-light-rays') {
      ctx.globalCompositeOperation = 'screen';
      ctx.save();
      ctx.translate(width * 0.15, -height * 0.1);
      for (let i = 0; i < 6; i++) {
        const ang = 0.35 + i * 0.14 + Math.sin(timeSeconds * 0.4 + i) * 0.03;
        ctx.save();
        ctx.rotate(ang);
        const rayW = width * (0.06 + (i % 3) * 0.03);
        const rayGrad = ctx.createLinearGradient(0, 0, 0, Math.max(width, height) * 1.45);
        rayGrad.addColorStop(0, `rgba(255, 244, 212, ${0.26 * eAmt})`);
        rayGrad.addColorStop(0.55, `rgba(255, 224, 175, ${0.09 * eAmt})`);
        rayGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rayGrad;
        ctx.fillRect(-rayW / 2, 0, rayW, Math.max(width, height) * 1.45);
        ctx.restore();
      }
      ctx.restore();
    } else if (effect.renderKind === 'holographic-particles') {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 28; i++) {
        const hue = (timeSeconds * 65 + i * 27) % 360;
        const px = (((Math.sin(i * 15.7) * 43758.5) % 1 + 1) % 1 + Math.sin(timeSeconds * 0.8 + i) * 0.04) * width;
        const py = ((((Math.cos(i * 33.9) * 12345.6) % 1 + 1) % 1) - (timeSeconds * 0.055) % 1 + 2) % 1 * height;
        const r = Math.max(2.5, Math.min(width, height) * (0.006 + (i % 4) * 0.004));
        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.5);
        g.addColorStop(0, `hsla(${hue}, 95%, 82%, ${0.85 * eAmt})`);
        g.addColorStop(0.5, `hsla(${(hue + 60) % 360}, 90%, 65%, ${0.32 * eAmt})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effect.renderKind === 'floating-rose-petals') {
      for (let i = 0; i < 18; i++) {
        const sx = ((((Math.sin(i * 23.4) * 43758.5) % 1 + 1) % 1) + Math.sin(timeSeconds * 0.8 + i * 1.1) * 0.06 + 1) % 1;
        const sy = ((((Math.cos(i * 9.8) * 12345.6) % 1 + 1) % 1) + timeSeconds * (0.07 + (i % 3) * 0.025)) % 1;
        const size = Math.max(6, Math.min(width, height) * (0.016 + (i % 3) * 0.008));
        ctx.save();
        ctx.translate(sx * width, sy * height);
        ctx.rotate(timeSeconds * 1.1 + i * 0.9);
        ctx.scale(1, 0.45 + 0.45 * Math.abs(Math.sin(timeSeconds * 1.6 + i)));
        const pg = ctx.createRadialGradient(-size * 0.2, -size * 0.2, 0, 0, 0, size);
        pg.addColorStop(0, `rgba(255, 168, 192, ${0.88 * eAmt})`);
        pg.addColorStop(1, `rgba(186, 48, 86, ${0.78 * eAmt})`);
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (effect.renderKind === 'butterfly-particle-trail') {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 7; i++) {
        const t = timeSeconds * (0.45 + (i % 3) * 0.14) + i * 1.25;
        const bx = width * (0.5 + Math.sin(t) * 0.36);
        const by = height * (0.45 + Math.cos(t * 0.7 + i) * 0.26);
        const s = Math.max(7, Math.min(width, height) * 0.022);
        const flap = 0.35 + Math.abs(Math.sin(timeSeconds * 8 + i)) * 0.65;
        // Soft trail sparkles
        for (let k = 1; k <= 3; k++) {
          const tx = width * (0.5 + Math.sin(t - k * 0.15) * 0.36);
          const ty = height * (0.45 + Math.cos((t - k * 0.15) * 0.7 + i) * 0.26);
          ctx.fillStyle = `rgba(232, 195, 255, ${(0.5 - k * 0.12) * eAmt})`;
          ctx.beginPath();
          ctx.arc(tx, ty, s * (0.28 - k * 0.05), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.cos(t) * 0.45);
        ctx.fillStyle = i % 2 === 0 ? `rgba(222, 165, 255, ${0.88 * eAmt})` : `rgba(145, 224, 255, ${0.88 * eAmt})`;
        for (const d of [-1, 1]) {
          ctx.save();
          ctx.scale(d * flap, 1);
          ctx.beginPath();
          ctx.ellipse(s * 0.45, -s * 0.15, s * 0.55, s * 0.34, -0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
    } else if (effect.renderKind === 'sparkling-diamond-aura') {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 18; i++) {
        const px = (((Math.sin(i * 51.3) * 43758.5) % 1 + 1) % 1) * width;
        const py = (((Math.cos(i * 27.9) * 12345.6) % 1 + 1) % 1) * height;
        const twinkle = Math.pow(Math.max(0, Math.sin(timeSeconds * 3.4 + i * 1.7)), 3);
        const r = Math.max(4, Math.min(width, height) * (0.014 + (i % 3) * 0.008) * (0.3 + twinkle * 0.85));
        if (twinkle < 0.08) continue;
        ctx.save();
        ctx.translate(px, py);
        ctx.fillStyle = `rgba(255, 255, 255, ${twinkle * 0.95 * eAmt})`;
        ctx.beginPath();
        for (let p = 0; p < 8; p++) {
          const a = (p * Math.PI) / 4;
          const rad = p % 2 === 0 ? r : r * 0.16;
          if (p === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (effect.renderKind === 'rainbow-light-reflections') {
      ctx.globalCompositeOperation = 'screen';
      const shift = Math.sin(timeSeconds * 0.55) * width * 0.08;
      const g = ctx.createLinearGradient(shift, height * 0.15, width + shift, height * 0.85);
      g.addColorStop(0.0, 'rgba(0,0,0,0)');
      g.addColorStop(0.22, `rgba(255, 110, 145, ${0.22 * eAmt})`);
      g.addColorStop(0.36, `rgba(255, 210, 95, ${0.2 * eAmt})`);
      g.addColorStop(0.5, `rgba(115, 245, 185, ${0.18 * eAmt})`);
      g.addColorStop(0.66, `rgba(105, 195, 255, ${0.22 * eAmt})`);
      g.addColorStop(0.8, `rgba(185, 120, 255, ${0.2 * eAmt})`);
      g.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (effect.renderKind === 'cosmic-stardust') {
      ctx.globalCompositeOperation = 'screen';
      const neb = ctx.createRadialGradient(width * 0.72, height * 0.28, 0, width * 0.72, height * 0.28, Math.max(width, height) * 0.65);
      neb.addColorStop(0, `rgba(128, 86, 255, ${0.28 * eAmt})`);
      neb.addColorStop(0.45, `rgba(38, 128, 224, ${0.16 * eAmt})`);
      neb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 42; i++) {
        const px = (((Math.sin(i * 19.3) * 43758.5) % 1 + 1) % 1) * width;
        const py = (((Math.cos(i * 47.1) * 12345.6) % 1 + 1) % 1) * height;
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(timeSeconds * 2.2 + i * 1.4));
        const r = Math.max(0.9, Math.min(width, height) * (0.0018 + (i % 3) * 0.0012));
        ctx.fillStyle = i % 5 === 0
          ? `rgba(180, 228, 255, ${twinkle * eAmt})`
          : `rgba(255, 244, 255, ${twinkle * eAmt})`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  if (params.vignette > 2) {
    ctx.save();
    const g = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.28,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(8, 9, 11, ${Math.min(0.75, params.vignette / 115)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (params.grain > 4) {
    ctx.save();
    const grainTile = getGrainCanvas();
    const offsetX = Math.floor(Math.sin(timeSeconds * 21.3) * 40);
    const offsetY = Math.floor(Math.cos(timeSeconds * 17.7) * 40);
    ctx.globalAlpha = Math.min(0.62, params.grain / 120);
    const pattern = ctx.createPattern(grainTile, 'repeat');
    if (pattern) {
      ctx.translate(offsetX, offsetY);
      ctx.fillStyle = pattern;
      ctx.fillRect(-offsetX, -offsetY, width, height);
    }
    ctx.restore();
  }
}

export function drawDateStampOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  format: 'YY MM DD' | 'MMM DD YYYY' | 'DD.MM.YY' = 'DD.MM.YY'
): void {
  const stamp = formatDateStamp(new Date(), format);
  const fontSize = Math.max(14, Math.round(Math.min(width, height) * 0.036));
  ctx.save();
  ctx.font = `500 ${fontSize}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(255, 118, 42, 0.7)';
  ctx.shadowBlur = fontSize * 0.35;
  ctx.fillStyle = '#FFB46E';
  ctx.fillText(stamp, width - fontSize * 1.1, height - fontSize * 0.9);
  ctx.restore();
}

export function drawOptionalInstantBorder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const side = Math.round(Math.min(width, height) * 0.045);
  const bottom = Math.round(side * 2.4);
  const copy = document.createElement('canvas');
  copy.width = width;
  copy.height = height;
  copy.getContext('2d')?.drawImage(ctx.canvas, 0, 0);

  ctx.save();
  ctx.fillStyle = '#F0F1F3';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(copy, side, side, width - side * 2, height - side - bottom);
  ctx.restore();
}

export function drawStudioFrameBorder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frameStyle: StudioFrameStyle = 'none'
): void {
  if (frameStyle === 'none') return;

  if (frameStyle === 'editorial-white') {
    const side = Math.round(Math.min(width, height) * 0.048);
    const bottom = Math.round(side * 2.1);
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    copy.getContext('2d')?.drawImage(ctx.canvas, 0, 0);
    ctx.save();
    ctx.fillStyle = '#F0F1F3';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(copy, side, side, width - side * 2, height - side - bottom);
    ctx.restore();
    return;
  }

  if (frameStyle === 'matte-black') {
    const side = Math.round(Math.min(width, height) * 0.045);
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    copy.getContext('2d')?.drawImage(ctx.canvas, 0, 0);
    ctx.save();
    ctx.fillStyle = '#08090B';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(copy, side, side, width - side * 2, height - side * 2);
    ctx.strokeStyle = 'rgba(240,241,243,0.14)';
    ctx.lineWidth = Math.max(1, width * 0.0018);
    ctx.strokeRect(side, side, width - side * 2, height - side * 2);
    ctx.restore();
    return;
  }

  if (frameStyle === 'thin-silver') {
    const pad = Math.round(Math.min(width, height) * 0.032);
    ctx.save();
    ctx.strokeStyle = 'rgba(240, 241, 243, 0.72)';
    ctx.lineWidth = Math.max(1.5, Math.min(width, height) * 0.003);
    ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
    ctx.restore();
    return;
  }

  if (frameStyle === 'film-35') {
    const bar = Math.round(Math.min(width, height) * 0.055);
    ctx.save();
    ctx.fillStyle = '#08090B';
    ctx.fillRect(0, 0, width, bar);
    ctx.fillRect(0, height - bar, width, bar);

    const holeW = Math.max(8, Math.round(bar * 0.56));
    const holeH = Math.max(6, Math.round(bar * 0.42));
    const step = holeW * 1.95;
    ctx.fillStyle = 'rgba(240, 241, 243, 0.14)';
    for (let x = holeW * 0.6; x < width - holeW * 0.4; x += step) {
      ctx.fillRect(x, (bar - holeH) / 2, holeW, holeH);
      ctx.fillRect(x, height - bar + (bar - holeH) / 2, holeW, holeH);
    }

    ctx.fillStyle = 'rgba(240, 241, 243, 0.48)';
    ctx.font = `500 ${Math.max(9, Math.round(bar * 0.24))}px "IBM Plex Mono", monospace`;
    ctx.textBaseline = 'middle';
    ctx.fillText('VV 400', Math.round(bar * 0.35), height - bar * 0.5);
    ctx.textAlign = 'right';
    ctx.fillText('24A', width - Math.round(bar * 0.35), height - bar * 0.5);
    ctx.restore();
  }
}

export function drawOverlaysOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  textOverlays: TextOverlayItem[] = [],
  stickers: StickerOverlayItem[] = []
): void {
  type LayerEntry =
    | { kind: 'text'; z: number; item: TextOverlayItem }
    | { kind: 'sticker'; z: number; item: StickerOverlayItem };

  const layers: LayerEntry[] = [
    ...textOverlays.map((item, idx) => ({ kind: 'text' as const, z: item.zIndex ?? idx * 2, item })),
    ...stickers.map((item, idx) => ({ kind: 'sticker' as const, z: item.zIndex ?? idx * 2 + 1, item })),
  ].sort((a, b) => a.z - b.z);

  for (const entry of layers) {
    if (entry.kind === 'text') {
      const item = entry.item;
      ctx.save();
      const x = (item.x / 100) * width;
      const y = (item.y / 100) * height;
      const scaledSize = Math.max(12, Math.round((item.fontSize / 400) * width));
      const fontFamily =
        item.fontStyle === 'mono'
          ? '"IBM Plex Mono", monospace'
          : item.fontStyle === 'editorial'
            ? 'Georgia, serif'
            : '"Outfit", sans-serif';
      ctx.translate(x, y);
      if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0.05, Math.min(1, item.opacity ?? 1));
      ctx.font = `600 ${scaledSize}px ${fontFamily}`;
      ctx.textAlign = item.align || 'center';
      ctx.textBaseline = 'middle';

      if (item.isCaption) {
        const metrics = ctx.measureText(item.text);
        const padX = scaledSize * 0.55;
        const padY = scaledSize * 0.32;
        const boxW = metrics.width + padX * 2;
        const boxH = scaledSize + padY * 2;
        const offsetX =
          item.align === 'left' ? -padX : item.align === 'right' ? -boxW + padX : -boxW / 2;
        ctx.fillStyle = 'rgba(8, 9, 11, 0.62)';
        ctx.beginPath();
        ctx.roundRect(offsetX, -boxH / 2, boxW, boxH, Math.max(6, scaledSize * 0.25));
        ctx.fill();
      } else {
        ctx.shadowColor = 'rgba(8, 9, 11, 0.72)';
        ctx.shadowBlur = Math.max(8, scaledSize * 0.35);
      }

      ctx.fillStyle = item.color;
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    } else {
      const sticker = entry.item;
      ctx.save();
      const x = (sticker.x / 100) * width;
      const y = (sticker.y / 100) * height;
      const size = Math.max(16, Math.round(width * 0.052 * sticker.scale));
      ctx.translate(x, y);
      if (sticker.rotation) ctx.rotate((sticker.rotation * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0.05, Math.min(1, sticker.opacity ?? 1));
      ctx.fillStyle = sticker.color;
      ctx.strokeStyle = sticker.color;
      ctx.lineWidth = Math.max(1.5, size * 0.08);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (sticker.kind === 'date-stamp') {
        ctx.font = `500 ${Math.round(size * 0.58)}px "IBM Plex Mono", monospace`;
        ctx.shadowColor = 'rgba(255, 118, 42, 0.55)';
        ctx.shadowBlur = 8;
        ctx.fillText(sticker.label, 0, 0);
      } else if (sticker.kind === 'film-mark') {
        ctx.font = `500 ${Math.round(size * 0.45)}px "IBM Plex Mono", monospace`;
        ctx.fillText(sticker.label, 0, 0);
      } else if (sticker.kind === 'caption-tag') {
        ctx.font = `600 ${Math.round(size * 0.42)}px "IBM Plex Mono", monospace`;
        const w = ctx.measureText(sticker.label).width + size * 0.55;
        const h = size * 0.78;
        ctx.strokeStyle = sticker.color;
        ctx.lineWidth = Math.max(1, size * 0.045);
        ctx.strokeRect(-w / 2, -h / 2, w, h);
        ctx.fillText(sticker.label, 0, 0);
      } else if (sticker.kind === 'emoji') {
        ctx.font = `${Math.round(size * 1.15)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        ctx.fillText(sticker.label, 0, 0);
      } else if (sticker.kind === 'frame-corner') {
        const s = size * 0.7;
        ctx.beginPath();
        ctx.moveTo(-s, -s * 0.3);
        ctx.lineTo(-s, -s);
        ctx.lineTo(-s * 0.3, -s);
        ctx.moveTo(s * 0.3, s);
        ctx.lineTo(s, s);
        ctx.lineTo(s, s * 0.3);
        ctx.stroke();
      } else if (sticker.kind === 'star-mark') {
        const r = size * 0.55;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const angle = (i * Math.PI) / 4;
          const rad = i % 2 === 0 ? r : r * 0.25;
          const px = Math.cos(angle) * rad;
          const py = Math.sin(angle) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      } else if (sticker.kind === 'heart-line') {
        const r = size * 0.42;
        ctx.beginPath();
        ctx.moveTo(0, r * 0.75);
        ctx.bezierCurveTo(-r * 1.4, -r * 0.1, -r * 0.75, -r * 1.15, 0, -r * 0.3);
        ctx.bezierCurveTo(r * 0.75, -r * 1.15, r * 1.4, -r * 0.1, 0, r * 0.75);
        ctx.stroke();
      } else if (sticker.kind === 'moon-mark') {
        const r = size * 0.48;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0.3 * Math.PI, 1.7 * Math.PI);
        ctx.arc(r * 0.35, -r * 0.1, r * 0.78, 1.62 * Math.PI, 0.38 * Math.PI, true);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

function applySharpnessKernel(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  amount: number
): void {
  const strength = Math.min(0.6, (amount / 100) * 0.55);
  if (strength <= 0.02 || width * height > 2400 * 2400) return;

  try {
    const src = ctx.getImageData(0, 0, width, height);
    const dst = ctx.createImageData(width, height);
    const sd = src.data;
    const dd = dst.data;
    const center = 1 + 4 * strength;
    const edge = -strength;

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = (y * width + x) * 4;
        const up = ((y - 1) * width + x) * 4;
        const down = ((y + 1) * width + x) * 4;
        const left = (y * width + (x - 1)) * 4;
        const right = (y * width + (x + 1)) * 4;
        for (let c = 0; c < 3; c++) {
          const val = sd[i + c] * center + (sd[up + c] + sd[down + c] + sd[left + c] + sd[right + c]) * edge;
          dd[i + c] = val < 0 ? 0 : val > 255 ? 255 : val;
        }
        dd[i + 3] = sd[i + 3];
      }
    }
    ctx.putImageData(dst, 0, 0);
  } catch {
    // Ignore CORS errors
  }
}

export function renderProcessedFrame(options: {
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  targetCanvas: HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  aspectRatio?: AspectRatioKey | 'original' | 'free';
  freeCrop?: NormalizedCropRect | null;
  zoom?: number;
  mirrorHorizontal?: boolean;
  mirrorVertical?: boolean;
  rotation?: 0 | 90 | 180 | 270;
  params: FilterParameters;
  effect?: EffectItem;
  effectIntensity?: number;
  dateStampEnabled?: boolean;
  dateStampFormat?: 'YY MM DD' | 'MMM DD YYYY' | 'DD.MM.YY';
  includeBorder?: boolean;
  frameStyle?: StudioFrameStyle;
  textOverlays?: TextOverlayItem[];
  stickers?: StickerOverlayItem[];
  maxDimension?: number;
  timeSeconds?: number;
  applySharpnessPass?: boolean;
}): { width: number; height: number } {
  const {
    source,
    targetCanvas,
    sourceWidth,
    sourceHeight,
    aspectRatio = 'original',
    freeCrop = null,
    zoom = 1,
    mirrorHorizontal = false,
    mirrorVertical = false,
    rotation = 0,
    params,
    effect,
    effectIntensity = 60,
    dateStampEnabled = false,
    dateStampFormat = 'DD.MM.YY',
    includeBorder = false,
    frameStyle = 'none',
    textOverlays = [],
    stickers = [],
    maxDimension = 1920,
    timeSeconds = 0,
    applySharpnessPass = false,
  } = options;

  const isRotated = rotation === 90 || rotation === 270;
  const effW = isRotated ? sourceHeight : sourceWidth;
  const effH = isRotated ? sourceWidth : sourceHeight;

  let cropX = 0;
  let cropY = 0;
  let cropW = sourceWidth;
  let cropH = sourceHeight;
  let outW = effW;
  let outH = effH;

  if (aspectRatio === 'free' && freeCrop) {
    const cx = Math.max(0, Math.min(0.9, freeCrop.x));
    const cy = Math.max(0, Math.min(0.9, freeCrop.y));
    const cw = Math.max(0.1, Math.min(1 - cx, freeCrop.w));
    const ch = Math.max(0.1, Math.min(1 - cy, freeCrop.h));
    if (isRotated) {
      cropX = Math.round(cy * sourceWidth);
      cropY = Math.round(cx * sourceHeight);
      cropW = Math.max(2, Math.round(ch * sourceWidth));
      cropH = Math.max(2, Math.round(cw * sourceHeight));
      outW = cropH;
      outH = cropW;
    } else {
      cropX = Math.round(cx * sourceWidth);
      cropY = Math.round(cy * sourceHeight);
      cropW = Math.max(2, Math.round(cw * sourceWidth));
      cropH = Math.max(2, Math.round(ch * sourceHeight));
      outW = cropW;
      outH = cropH;
    }
  } else if (aspectRatio !== 'original' && aspectRatio !== 'free') {
    const targetRatio = getAspectRatioValue(aspectRatio);
    const currentRatio = effW / effH;
    if (currentRatio > targetRatio) {
      outW = Math.round(effH * targetRatio);
      if (isRotated) {
        cropH = outW;
        cropY = Math.round((sourceHeight - cropH) / 2);
      } else {
        cropW = outW;
        cropX = Math.round((sourceWidth - cropW) / 2);
      }
    } else {
      outH = Math.round(effW / targetRatio);
      if (isRotated) {
        cropW = outH;
        cropX = Math.round((sourceWidth - cropW) / 2);
      } else {
        cropH = outH;
        cropY = Math.round((sourceHeight - cropH) / 2);
      }
    }
  }

  // Apply digital zoom inside crop region without stretching
  const safeZoom = Math.max(1, Math.min(5, zoom));
  if (safeZoom > 1.005) {
    const zW = cropW / safeZoom;
    const zH = cropH / safeZoom;
    cropX += (cropW - zW) / 2;
    cropY += (cropH - zH) / 2;
    cropW = zW;
    cropH = zH;
  }

  const scale = Math.min(1, maxDimension / Math.max(outW, outH));
  const finalW = Math.max(2, Math.round(outW * scale));
  const finalH = Math.max(2, Math.round(outH * scale));

  if (targetCanvas.width !== finalW || targetCanvas.height !== finalH) {
    targetCanvas.width = finalW;
    targetCanvas.height = finalH;
  }

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return { width: finalW, height: finalH };

  ctx.save();
  ctx.clearRect(0, 0, finalW, finalH);
  ctx.filter = buildCssFilterString(params);
  ctx.translate(finalW / 2, finalH / 2);
  if (mirrorHorizontal || mirrorVertical) {
    ctx.scale(mirrorHorizontal ? -1 : 1, mirrorVertical ? -1 : 1);
  }
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);

  const drawW = isRotated ? finalH : finalW;
  const drawH = isRotated ? finalW : finalH;

  if (effect?.renderKind === 'mirror-split' && effect.status === 'live') {
    ctx.drawImage(source, cropX, cropY, cropW / 2, cropH, -drawW / 2, -drawH / 2, drawW / 2, drawH);
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(source, cropX, cropY, cropW / 2, cropH, -drawW / 2, -drawH / 2, drawW / 2, drawH);
    ctx.restore();
  } else {
    ctx.drawImage(source, cropX, cropY, cropW, cropH, -drawW / 2, -drawH / 2, drawW, drawH);
  }
  ctx.restore();

  if (applySharpnessPass && params.sharpness > 8) {
    applySharpnessKernel(ctx, finalW, finalH, params.sharpness);
  }

  drawOpticalOverlays(ctx, finalW, finalH, params, effect, effectIntensity, timeSeconds);
  if (textOverlays.length > 0 || stickers.length > 0) {
    drawOverlaysOnCanvas(ctx, finalW, finalH, textOverlays, stickers);
  }
  if (frameStyle && frameStyle !== 'none') {
    drawStudioFrameBorder(ctx, finalW, finalH, frameStyle);
  } else if (includeBorder) {
    drawOptionalInstantBorder(ctx, finalW, finalH);
  }
  if (dateStampEnabled) {
    drawDateStampOnCanvas(ctx, finalW, finalH, dateStampFormat);
  }

  return { width: finalW, height: finalH };
}

export { NEUTRAL_FILTER_PARAMS };
