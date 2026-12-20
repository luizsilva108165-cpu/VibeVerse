import type { BeautySettings } from '../types';
import type { NormalizedLandmark, TrackedFace } from '../types/ar';
import type { ARSourceCrop } from './ar/arRenderer';

export interface BeautyRenderOptions {
  mirrored?: boolean;
  sourceCrop?: ARSourceCrop;
  timeSeconds?: number;
}

// MediaPipe Face Landmarker canonical contour indices
const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

const LIPS_OUTER = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291,
  409, 270, 269, 267, 0, 37, 39, 40, 185,
];

// Inner mouth opening cutout so lipstick/gloss never paints teeth or open mouth
const LIPS_INNER = [
  78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308,
  415, 310, 311, 312, 13, 82, 81, 80, 191,
];

const LEFT_EYE_POLY = [
  33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7,
];
const RIGHT_EYE_POLY = [
  362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382,
];

const LEFT_BROW = [70, 63, 105, 66, 107];
const RIGHT_BROW = [336, 296, 334, 293, 300];
const LEFT_EYE_TOP = [33, 246, 161, 160, 159, 158, 157, 173, 133];
const RIGHT_EYE_TOP = [362, 398, 384, 385, 386, 387, 388, 466, 263];
const LEFT_UNDER_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133];
const RIGHT_UNDER_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263];
const LEFT_CREASE = [225, 224, 223, 222, 221, 189];
const RIGHT_CREASE = [445, 444, 443, 442, 441, 413];

// Reusable offscreen canvases to avoid per-frame allocations during live video
let scratchCanvas: HTMLCanvasElement | null = null;
let maskCanvas: HTMLCanvasElement | null = null;

function ensureScratch(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!scratchCanvas) scratchCanvas = document.createElement('canvas');
  if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
    scratchCanvas.width = w;
    scratchCanvas.height = h;
  }
  return scratchCanvas;
}

function ensureMask(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!maskCanvas) maskCanvas = document.createElement('canvas');
  if (maskCanvas.width !== w || maskCanvas.height !== h) {
    maskCanvas.width = w;
    maskCanvas.height = h;
  }
  return maskCanvas;
}

function pt(
  lm: NormalizedLandmark[],
  idx: number,
  w: number,
  h: number,
  mirrored: boolean,
  crop?: ARSourceCrop
): { x: number; y: number } | null {
  const p = lm[idx];
  if (!p) return null;
  const cx = crop ? (p.x - crop.offsetX) / crop.scaleX : p.x;
  const cy = crop ? (p.y - crop.offsetY) / crop.scaleY : p.y;
  return {
    x: (mirrored ? 1 - cx : cx) * w,
    y: cy * h,
  };
}

function tracePolyPath(
  ctx: CanvasRenderingContext2D,
  lm: NormalizedLandmark[],
  indices: number[],
  w: number,
  h: number,
  mirrored: boolean,
  crop?: ARSourceCrop
) {
  let started = false;
  for (const idx of indices) {
    const p = pt(lm, idx, w, h, mirrored, crop);
    if (!p) continue;
    if (!started) {
      ctx.moveTo(p.x, p.y);
      started = true;
    } else {
      ctx.lineTo(p.x, p.y);
    }
  }
  ctx.closePath();
}

function tracePoly(
  ctx: CanvasRenderingContext2D,
  lm: NormalizedLandmark[],
  indices: number[],
  w: number,
  h: number,
  mirrored: boolean,
  crop?: ARSourceCrop
) {
  ctx.beginPath();
  tracePolyPath(ctx, lm, indices, w, h, mirrored, crop);
}

function traceOpenCurve(
  ctx: CanvasRenderingContext2D,
  lm: NormalizedLandmark[],
  indices: number[],
  w: number,
  h: number,
  mirrored: boolean,
  crop?: ARSourceCrop
) {
  ctx.beginPath();
  let started = false;
  for (const idx of indices) {
    const p = pt(lm, idx, w, h, mirrored, crop);
    if (!p) continue;
    if (!started) {
      ctx.moveTo(p.x, p.y);
      started = true;
    } else {
      ctx.lineTo(p.x, p.y);
    }
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function applySoftRadialWarp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  strength: number // bounded ~ -0.14 .. +0.14 for identity preservation
) {
  if (Math.abs(strength) < 0.008 || rx < 6 || ry < 6) return;
  const x0 = Math.max(0, Math.floor(cx - rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const x1 = Math.min(width, Math.ceil(cx + rx));
  const y1 = Math.min(height, Math.ceil(cy + ry));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw < 8 || rh < 8) return;

  try {
    const src = ctx.getImageData(x0, y0, rw, rh);
    const dst = ctx.createImageData(rw, rh);
    const sd = src.data;
    const dd = dst.data;

    for (let y = 0; y < rh; y++) {
      const ny = (y + y0 - cy) / ry;
      const ny2 = ny * ny;
      for (let x = 0; x < rw; x++) {
        const nx = (x + x0 - cx) / rx;
        const r2 = nx * nx + ny2;
        const di = (y * rw + x) * 4;
        if (r2 >= 1) {
          dd[di] = sd[di];
          dd[di + 1] = sd[di + 1];
          dd[di + 2] = sd[di + 2];
          dd[di + 3] = sd[di + 3];
          continue;
        }
        const falloff = 1 - r2;
        const factor =
          strength > 0
            ? 1 - strength * falloff * falloff
            : 1 + Math.abs(strength) * falloff * falloff;
        const sx = Math.min(rw - 1, Math.max(0, Math.round(cx + nx * factor * rx - x0)));
        const sy = Math.min(rh - 1, Math.max(0, Math.round(cy + ny * factor * ry - y0)));
        const si = (sy * rw + sx) * 4;
        dd[di] = sd[si];
        dd[di + 1] = sd[si + 1];
        dd[di + 2] = sd[si + 2];
        dd[di + 3] = sd[si + 3];
      }
    }
    ctx.putImageData(dst, x0, y0);
  } catch {
    // Ignore CORS-tainted canvas gracefully
  }
}

export function hasLandmarkBeauty(beauty?: BeautySettings): boolean {
  if (!beauty) return false;
  return (
    beauty.skinSmoothing > 0 ||
    beauty.skinEvenness > 0 ||
    beauty.faceLighting !== 0 ||
    beauty.blushIntensity > 0 ||
    beauty.lipIntensity > 0 ||
    beauty.eyeMakeup > 0 ||
    beauty.eyelashes > 0 ||
    beauty.eyebrows > 0 ||
    (beauty.textureRefinement ?? 0) > 0 ||
    (beauty.blemishReduction ?? 0) > 0 ||
    (beauty.acneReduction ?? 0) > 0 ||
    (beauty.rednessReduction ?? 0) > 0 ||
    (beauty.darkCircleCorrection ?? 0) > 0 ||
    (beauty.shineControl ?? 0) > 0 ||
    (beauty.faceContour ?? 0) > 0 ||
    (beauty.cheekDefinition ?? 0) > 0 ||
    (beauty.jawlineSlim ?? 0) > 0 ||
    (beauty.noseRefine ?? 0) > 0 ||
    (beauty.eyeEnlarge ?? 0) > 0 ||
    (beauty.lipFullness ?? 0) > 0 ||
    (beauty.foundationIntensity ?? 0) > 0 ||
    (beauty.bronzerIntensity ?? 0) > 0 ||
    (beauty.contourIntensity ?? 0) > 0 ||
    (beauty.highlighterIntensity ?? 0) > 0 ||
    (beauty.eyelinerIntensity ?? 0) > 0 ||
    (beauty.mascaraIntensity ?? 0) > 0 ||
    (beauty.lipGloss ?? 0) > 0 ||
    (beauty.eyeBrightening ?? 0) > 0 ||
    (beauty.irisEnhance ?? 0) > 0 ||
    (beauty.underEyeBrighten ?? 0) > 0 ||
    (beauty.skinGlow ?? 0) > 0 ||
    (beauty.skinMatte ?? 0) > 0 ||
    (beauty.hairColorIntensity ?? 0) > 0 ||
    (beauty.hairShine ?? 0) > 0 ||
    (beauty.hairTone ?? 0) !== 0
  );
}

export function hasActiveBeauty(beauty?: BeautySettings): boolean {
  if (!beauty) return false;
  return (
    hasLandmarkBeauty(beauty) ||
    beauty.warmthGlow > 0 ||
    (beauty.skinToneAdjust ?? 0) !== 0 ||
    (beauty.skinBrightness ?? 0) !== 0 ||
    (beauty.bodyRefine ?? 0) > 0 ||
    (beauty.shoulderBalance ?? 0) !== 0 ||
    (beauty.waistSubtle ?? 0) > 0
  );
}

/**
 * Shared optical CSS filter string for global Beauty skin/tone adjustments.
 */
export function buildBeautyToneFilterCss(beauty: BeautySettings): string {
  const brightness =
    1 +
    beauty.faceLighting / 160 +
    (beauty.skinBrightness ?? 0) / 145 +
    beauty.skinEvenness / 420;
  const contrast =
    1 -
    beauty.skinSmoothing / 300 -
    (beauty.skinMatte ?? 0) / 420 +
    beauty.eyebrows / 560;
  const saturate = 1 + beauty.warmthGlow / 240 + (beauty.skinGlow ?? 0) / 420;
  const toneWarm = beauty.warmthGlow / 420 + Math.max(0, beauty.skinToneAdjust ?? 0) / 300;
  const toneCool = Math.min(0, beauty.skinToneAdjust ?? 0) * 0.24;

  const parts = [
    `brightness(${Math.max(0.55, brightness).toFixed(3)})`,
    `contrast(${Math.max(0.65, contrast).toFixed(3)})`,
    `saturate(${Math.max(0.4, saturate).toFixed(3)})`,
  ];
  if (toneWarm > 0.005) parts.push(`sepia(${Math.min(0.45, toneWarm).toFixed(3)})`);
  if (Math.abs(toneCool) > 0.4) parts.push(`hue-rotate(${toneCool.toFixed(1)}deg)`);
  return parts.join(' ');
}

/**
 * Subtle horizontal framing squeeze for optional Body preview.
 * Bounded to ~6% max to remain natural and clearly documented in the UI.
 */
export function getBodySubtleTransform(beauty: BeautySettings): {
  scaleX: number;
  scaleY: number;
} {
  const refine = Math.max(0, Math.min(100, beauty.bodyRefine ?? 0)) / 100;
  const waist = Math.max(0, Math.min(100, beauty.waistSubtle ?? 0)) / 100;
  const shoulder = Math.max(-50, Math.min(50, beauty.shoulderBalance ?? 0)) / 100;
  const scaleX = 1 - refine * 0.032 - waist * 0.022 + shoulder * 0.025;
  const scaleY = 1 + refine * 0.02;
  return { scaleX, scaleY };
}

/**
 * Renders natural, identity-preserving Beauty Pro enhancements anchored to
 * MediaPipe Face Landmarker points (478 landmarks including iris centers).
 */
export function renderBeautyOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  faces: TrackedFace[],
  beauty?: BeautySettings,
  options?: BeautyRenderOptions
): void {
  if (!beauty || faces.length === 0 || !hasLandmarkBeauty(beauty)) return;

  const mirrored = options?.mirrored ?? false;
  const crop = options?.sourceCrop;

  for (const face of faces) {
    const lm = face.landmarks;
    if (!lm || lm.length < 400) continue;

    const p = (idx: number) => pt(lm, idx, width, height, mirrored, crop);

    const forehead = p(10);
    const chin = p(152);
    const noseTip = p(1);
    const noseBridge = p(6);
    const leftCheekEdge = p(234);
    const rightCheekEdge = p(454);
    const leftCheek = p(117);
    const rightCheek = p(346);
    const leftApple = p(205);
    const rightApple = p(425);
    const leftJaw = p(172);
    const rightJaw = p(397);
    const leftEyeOuter = p(33);
    const leftEyeInner = p(133);
    const rightEyeInner = p(362);
    const rightEyeOuter = p(263);
    const upperLip = p(0);
    const lowerLip = p(17);

    if (
      !forehead ||
      !chin ||
      !noseTip ||
      !noseBridge ||
      !leftCheekEdge ||
      !rightCheekEdge ||
      !leftCheek ||
      !rightCheek ||
      !leftEyeOuter ||
      !leftEyeInner ||
      !rightEyeInner ||
      !rightEyeOuter ||
      !upperLip ||
      !lowerLip
    ) {
      continue;
    }

    const faceHeight = Math.max(28, Math.hypot(chin.x - forehead.x, chin.y - forehead.y));
    const faceWidth = Math.max(24, Math.hypot(rightCheekEdge.x - leftCheekEdge.x, rightCheekEdge.y - leftCheekEdge.y));
    const faceAngle = Math.atan2(rightEyeOuter.y - leftEyeOuter.y, rightEyeOuter.x - leftEyeOuter.x);
    const leftEyeCenter = { x: (leftEyeOuter.x + leftEyeInner.x) * 0.5, y: (leftEyeOuter.y + leftEyeInner.y) * 0.5 };
    const rightEyeCenter = { x: (rightEyeOuter.x + rightEyeInner.x) * 0.5, y: (rightEyeOuter.y + rightEyeInner.y) * 0.5 };
    const leftEyeWidth = Math.max(8, Math.hypot(leftEyeInner.x - leftEyeOuter.x, leftEyeInner.y - leftEyeOuter.y));
    const rightEyeWidth = Math.max(8, Math.hypot(rightEyeOuter.x - rightEyeInner.x, rightEyeOuter.y - rightEyeInner.y));
    const lipCenter = { x: (upperLip.x + lowerLip.x) * 0.5, y: (upperLip.y + lowerLip.y) * 0.5 };

    // ------------------------------------------------------------------
    // 1. Subtle identity-preserving Face warps (max ~10-12% bounded)
    // ------------------------------------------------------------------
    const eyeEnlargeAmt = (beauty.eyeEnlarge ?? 0) / 100;
    if (eyeEnlargeAmt > 0.02) {
      const strength = Math.min(0.14, eyeEnlargeAmt * 0.13);
      applySoftRadialWarp(ctx, width, height, leftEyeCenter.x, leftEyeCenter.y, leftEyeWidth * 1.15, leftEyeWidth * 0.85, strength);
      applySoftRadialWarp(ctx, width, height, rightEyeCenter.x, rightEyeCenter.y, rightEyeWidth * 1.15, rightEyeWidth * 0.85, strength);
    }

    const lipFullAmt = (beauty.lipFullness ?? 0) / 100;
    if (lipFullAmt > 0.02) {
      const strength = Math.min(0.13, lipFullAmt * 0.12);
      const lipRadius = Math.max(10, faceWidth * 0.22);
      applySoftRadialWarp(ctx, width, height, lipCenter.x, lipCenter.y, lipRadius, lipRadius * 0.72, strength);
    }

    const jawAmt = (beauty.jawlineSlim ?? 0) / 100;
    if (jawAmt > 0.02 && leftJaw && rightJaw) {
      const strength = -Math.min(0.12, jawAmt * 0.11);
      applySoftRadialWarp(ctx, width, height, leftJaw.x, leftJaw.y, faceWidth * 0.24, faceHeight * 0.16, strength);
      applySoftRadialWarp(ctx, width, height, rightJaw.x, rightJaw.y, faceWidth * 0.24, faceHeight * 0.16, strength);
    }

    const noseAmt = (beauty.noseRefine ?? 0) / 100;
    if (noseAmt > 0.02) {
      const strength = -Math.min(0.12, noseAmt * 0.11);
      applySoftRadialWarp(ctx, width, height, noseTip.x, noseTip.y, faceWidth * 0.15, faceHeight * 0.12, strength);
    }

    // ------------------------------------------------------------------
    // 2. Crown-anchored Hair preview (no dedicated neural segmentation)
    // ------------------------------------------------------------------
    const hairTintAmt = (beauty.hairColorIntensity ?? 0) / 100;
    const hairShineAmt = (beauty.hairShine ?? 0) / 100;
    const hairToneVal = (beauty.hairTone ?? 0) / 100;
    if (hairTintAmt > 0.01 || hairShineAmt > 0.01 || Math.abs(hairToneVal) > 0.03) {
      const crownX = forehead.x - Math.sin(faceAngle) * faceHeight * 0.2;
      const crownY = forehead.y - Math.cos(faceAngle) * faceHeight * 0.2;
      ctx.save();
      ctx.translate(crownX, crownY);
      ctx.rotate(faceAngle);

      if (hairTintAmt > 0.01 && beauty.hairColor) {
        const hg = ctx.createRadialGradient(0, -faceHeight * 0.02, faceWidth * 0.14, 0, faceHeight * 0.08, faceWidth * 0.88);
        hg.addColorStop(0, hexToRgba(beauty.hairColor, Math.min(0.36, hairTintAmt * 0.36)));
        hg.addColorStop(0.55, hexToRgba(beauty.hairColor, Math.min(0.24, hairTintAmt * 0.24)));
        hg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalCompositeOperation = 'color';
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.ellipse(0, faceHeight * 0.06, faceWidth * 0.86, faceHeight * 0.56, 0, Math.PI * 0.92, Math.PI * 2.08);
        ctx.lineTo(faceWidth * 0.72, faceHeight * 0.48);
        ctx.quadraticCurveTo(0, -faceHeight * 0.08, -faceWidth * 0.72, faceHeight * 0.48);
        ctx.closePath();
        ctx.fill();
      }

      if (Math.abs(hairToneVal) > 0.03) {
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle =
          hairToneVal > 0
            ? `rgba(255, 204, 150, ${Math.min(0.22, Math.abs(hairToneVal) * 0.36)})`
            : `rgba(145, 175, 215, ${Math.min(0.22, Math.abs(hairToneVal) * 0.36)})`;
        ctx.beginPath();
        ctx.ellipse(0, -faceHeight * 0.04, faceWidth * 0.76, faceHeight * 0.38, 0, Math.PI, Math.PI * 2);
        ctx.fill();
      }

      if (hairShineAmt > 0.01) {
        const sg = ctx.createRadialGradient(0, -faceHeight * 0.14, 2, 0, -faceHeight * 0.14, faceWidth * 0.55);
        sg.addColorStop(0, `rgba(255,255,255,${Math.min(0.28, hairShineAmt * 0.28)})`);
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(0, -faceHeight * 0.14, faceWidth * 0.55, faceHeight * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 3. Texture-preserving Skin Smoothing & Retouch (eyes/lips masked out)
    // ------------------------------------------------------------------
    const combinedSmooth = Math.min(
      100,
      beauty.skinSmoothing * 0.7 +
        (beauty.textureRefinement ?? 0) * 0.35 +
        (beauty.blemishReduction ?? 0) * 0.4 +
        (beauty.acneReduction ?? 0) * 0.42
    );

    if (combinedSmooth > 3) {
      const scratch = ensureScratch(width, height);
      const mask = ensureMask(width, height);
      if (scratch && mask) {
        const sctx = scratch.getContext('2d');
        const mctx = mask.getContext('2d');
        if (sctx && mctx) {
          try {
            const blurPx = Math.max(1.2, (combinedSmooth / 100) * faceHeight * 0.024);
            sctx.clearRect(0, 0, width, height);
            sctx.save();
            sctx.filter = `blur(${blurPx.toFixed(1)}px)`;
            sctx.drawImage(ctx.canvas, 0, 0);
            sctx.restore();

            // Build soft face mask excluding eyes & lips so sharpness stays crisp
            mctx.clearRect(0, 0, width, height);
            mctx.save();
            mctx.filter = `blur(${Math.max(1.5, faceHeight * 0.018).toFixed(1)}px)`;
            mctx.fillStyle = '#fff';
            tracePoly(mctx, lm, FACE_OVAL, width, height, mirrored, crop);
            mctx.fill();
            mctx.globalCompositeOperation = 'destination-out';
            tracePoly(mctx, lm, LEFT_EYE_POLY, width, height, mirrored, crop);
            mctx.fill();
            tracePoly(mctx, lm, RIGHT_EYE_POLY, width, height, mirrored, crop);
            mctx.fill();
            tracePoly(mctx, lm, LIPS_OUTER, width, height, mirrored, crop);
            mctx.fill();
            mctx.restore();

            sctx.save();
            sctx.globalCompositeOperation = 'destination-in';
            sctx.drawImage(mask, 0, 0);
            sctx.restore();

            ctx.save();
            // Keep alpha modest to retain real skin texture/pores
            ctx.globalAlpha = Math.min(0.56, (combinedSmooth / 100) * 0.56);
            ctx.drawImage(scratch, 0, 0);
            ctx.restore();
          } catch {
            // Ignore tainted canvas
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // 4. Foundation tint wash (inside face oval, excluding eyes/lips)
    // ------------------------------------------------------------------
    const foundAmt = (beauty.foundationIntensity ?? 0) / 100;
    if (foundAmt > 0.01 && beauty.foundationColor) {
      ctx.save();
      ctx.beginPath();
      tracePolyPath(ctx, lm, FACE_OVAL, width, height, mirrored, crop);
      tracePolyPath(ctx, lm, LEFT_EYE_POLY, width, height, mirrored, crop);
      tracePolyPath(ctx, lm, RIGHT_EYE_POLY, width, height, mirrored, crop);
      tracePolyPath(ctx, lm, LIPS_OUTER, width, height, mirrored, crop);
      ctx.clip('evenodd');
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = Math.min(0.42, foundAmt * 0.42);
      ctx.fillStyle = beauty.foundationColor;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 5. Redness neutralization & Shine/Matte control
    // ------------------------------------------------------------------
    const rednessAmt = (beauty.rednessReduction ?? 0) / 100;
    if (rednessAmt > 0.01) {
      ctx.save();
      ctx.beginPath();
      tracePolyPath(ctx, lm, FACE_OVAL, width, height, mirrored, crop);
      ctx.clip();
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = `rgba(176, 186, 152, ${Math.min(0.18, rednessAmt * 0.18)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    const shineAmt = Math.min(1, ((beauty.shineControl ?? 0) + (beauty.skinMatte ?? 0) * 0.65) / 100);
    if (shineAmt > 0.02) {
      ctx.save();
      const tg = ctx.createRadialGradient(noseBridge.x, noseBridge.y, 2, noseTip.x, noseTip.y, faceWidth * 0.34);
      tg.addColorStop(0, `rgba(130, 118, 108, ${Math.min(0.18, shineAmt * 0.18)})`);
      tg.addColorStop(1, 'rgba(130, 118, 108, 0)');
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = tg;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 6. Face Lighting, Evenness & Natural Skin Glow
    // ------------------------------------------------------------------
    const glowLift = (beauty.skinGlow ?? 0) / 100;
    if (beauty.faceLighting > 2 || beauty.skinEvenness > 4 || glowLift > 0.02) {
      const lift =
        Math.max(0, beauty.faceLighting / 100) * 0.22 +
        (beauty.skinEvenness / 100) * 0.1 +
        glowLift * 0.18;
      ctx.save();
      tracePoly(ctx, lm, FACE_OVAL, width, height, mirrored, crop);
      ctx.clip();
      ctx.globalCompositeOperation = 'soft-light';
      const g = ctx.createRadialGradient(
        noseTip.x,
        noseTip.y - faceHeight * 0.1,
        faceHeight * 0.04,
        noseTip.x,
        noseTip.y,
        faceHeight * 0.66
      );
      g.addColorStop(0, `rgba(255, 250, 245, ${Math.min(0.42, lift)})`);
      g.addColorStop(1, 'rgba(255, 250, 245, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (beauty.faceLighting < -2) {
      ctx.save();
      tracePoly(ctx, lm, FACE_OVAL, width, height, mirrored, crop);
      ctx.clip();
      ctx.fillStyle = `rgba(8, 9, 11, ${Math.min(0.24, Math.abs(beauty.faceLighting) / 135)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 7. Dark-circle correction & Under-eye brighten
    // ------------------------------------------------------------------
    const underEyeLift = Math.min(
      1,
      ((beauty.darkCircleCorrection ?? 0) * 0.7 + (beauty.underEyeBrighten ?? 0) * 0.65) / 100
    );
    if (underEyeLift > 0.02) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 236, 222, ${Math.min(0.32, underEyeLift * 0.34)})`;
      ctx.lineWidth = Math.max(3, faceHeight * 0.036);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = `blur(${Math.max(2, faceHeight * 0.02).toFixed(1)}px)`;
      traceOpenCurve(ctx, lm, LEFT_UNDER_EYE, width, height, mirrored, crop);
      ctx.stroke();
      traceOpenCurve(ctx, lm, RIGHT_UNDER_EYE, width, height, mirrored, crop);
      ctx.stroke();
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 8. Contour, Bronzer & Cheek Definition
    // ------------------------------------------------------------------
    const contourAmt = Math.min(
      1,
      ((beauty.contourIntensity ?? 0) + (beauty.faceContour ?? 0) * 0.7 + (beauty.cheekDefinition ?? 0) * 0.5) / 100
    );
    if (contourAmt > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.filter = `blur(${Math.max(2.5, faceHeight * 0.028).toFixed(1)}px)`;
      const cColor = hexToRgba('#5B4338', Math.min(0.28, contourAmt * 0.28));

      // Cheek hollows
      for (const edge of [leftCheekEdge, rightCheekEdge]) {
        const inner = edge === leftCheekEdge ? leftCheek : rightCheek;
        const g = ctx.createRadialGradient(
          (edge.x + inner.x) * 0.5,
          edge.y + faceHeight * 0.08,
          2,
          (edge.x + inner.x) * 0.5,
          edge.y + faceHeight * 0.08,
          faceWidth * 0.24
        );
        g.addColorStop(0, cColor);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc((edge.x + inner.x) * 0.5, edge.y + faceHeight * 0.08, faceWidth * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle nose bridge sides
      ctx.strokeStyle = hexToRgba('#5B4338', Math.min(0.18, contourAmt * 0.18));
      ctx.lineWidth = Math.max(1.5, faceWidth * 0.022);
      ctx.beginPath();
      ctx.moveTo(noseBridge.x - faceWidth * 0.036, noseBridge.y);
      ctx.lineTo(noseTip.x - faceWidth * 0.032, noseTip.y - faceHeight * 0.02);
      ctx.moveTo(noseBridge.x + faceWidth * 0.036, noseBridge.y);
      ctx.lineTo(noseTip.x + faceWidth * 0.032, noseTip.y - faceHeight * 0.02);
      ctx.stroke();
      ctx.restore();
    }

    const bronzerAmt = (beauty.bronzerIntensity ?? 0) / 100;
    if (bronzerAmt > 0.02 && beauty.bronzerColor) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.filter = `blur(${Math.max(3, faceHeight * 0.035).toFixed(1)}px)`;
      const zones = [
        { x: forehead.x - faceWidth * 0.26, y: forehead.y + faceHeight * 0.08, r: faceWidth * 0.24 },
        { x: forehead.x + faceWidth * 0.26, y: forehead.y + faceHeight * 0.08, r: faceWidth * 0.24 },
        { x: leftCheekEdge.x, y: leftCheekEdge.y + faceHeight * 0.04, r: faceWidth * 0.2 },
        { x: rightCheekEdge.x, y: rightCheekEdge.y + faceHeight * 0.04, r: faceWidth * 0.2 },
      ];
      for (const z of zones) {
        const g = ctx.createRadialGradient(z.x, z.y, 1, z.x, z.y, z.r);
        g.addColorStop(0, hexToRgba(beauty.bronzerColor, Math.min(0.24, bronzerAmt * 0.26)));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 9. Blush (4 styles: natural, apple, draped, sun-kissed)
    // ------------------------------------------------------------------
    if (beauty.blushIntensity > 1) {
      const style = beauty.blushStyle || 'natural';
      const alpha = Math.min(0.4, (beauty.blushIntensity / 100) * 0.42);
      const cheekRadius = faceHeight * (style === 'apple' ? 0.13 : style === 'draped' ? 0.18 : 0.155);
      const leftPos =
        style === 'apple' && leftApple
          ? leftApple
          : style === 'draped'
            ? { x: (leftCheek.x + leftCheekEdge.x) * 0.5, y: leftCheek.y - faceHeight * 0.045 }
            : leftCheek;
      const rightPos =
        style === 'apple' && rightApple
          ? rightApple
          : style === 'draped'
            ? { x: (rightCheek.x + rightCheekEdge.x) * 0.5, y: rightCheek.y - faceHeight * 0.045 }
            : rightCheek;

      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      for (const pos of [leftPos, rightPos]) {
        const g = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, cheekRadius);
        g.addColorStop(0, beauty.blushColor);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, cheekRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      if (style === 'sun-kissed') {
        const ng = ctx.createRadialGradient(noseBridge.x, noseBridge.y + faceHeight * 0.04, 0, noseBridge.x, noseBridge.y + faceHeight * 0.04, faceWidth * 0.14);
        ng.addColorStop(0, beauty.blushColor);
        ng.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = alpha * 0.58;
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(noseBridge.x, noseBridge.y + faceHeight * 0.04, faceWidth * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 10. Highlighter (cheekbones, nose tip, cupid's bow)
    // ------------------------------------------------------------------
    const hiAmt = (beauty.highlighterIntensity ?? 0) / 100;
    if (hiAmt > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const points = [
        { x: leftCheek.x, y: leftCheek.y - faceHeight * 0.055, r: faceWidth * 0.13 },
        { x: rightCheek.x, y: rightCheek.y - faceHeight * 0.055, r: faceWidth * 0.13 },
        { x: noseTip.x, y: noseTip.y - faceHeight * 0.015, r: faceWidth * 0.055 },
        { x: upperLip.x, y: upperLip.y - faceHeight * 0.012, r: faceWidth * 0.045 },
      ];
      for (const hpt of points) {
        const hg = ctx.createRadialGradient(hpt.x, hpt.y, 0, hpt.x, hpt.y, hpt.r);
        hg.addColorStop(0, `rgba(255, 248, 240, ${Math.min(0.32, hiAmt * 0.32)})`);
        hg.addColorStop(1, 'rgba(255, 248, 240, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(hpt.x, hpt.y, hpt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 11. Eyes — Sclera brightening & Iris enhancement (landmarks 468/473)
    // ------------------------------------------------------------------
    const eyeBright = (beauty.eyeBrightening ?? 0) / 100;
    if (eyeBright > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(248, 250, 255, ${Math.min(0.24, eyeBright * 0.26)})`;
      tracePoly(ctx, lm, LEFT_EYE_POLY, width, height, mirrored, crop);
      ctx.fill();
      tracePoly(ctx, lm, RIGHT_EYE_POLY, width, height, mirrored, crop);
      ctx.fill();
      ctx.restore();
    }

    const irisAmt = (beauty.irisEnhance ?? 0) / 100;
    if (irisAmt > 0.02 && lm.length >= 474) {
      const leftIris = p(468);
      const rightIris = p(473);
      for (const [iris, eyeW] of [
        [leftIris, leftEyeWidth],
        [rightIris, rightEyeWidth],
      ] as const) {
        if (!iris) continue;
        const r = Math.max(3, eyeW * 0.24);
        ctx.save();
        const ig = ctx.createRadialGradient(iris.x, iris.y, r * 0.12, iris.x, iris.y, r);
        ig.addColorStop(0, 'rgba(10,12,14,0.2)');
        ig.addColorStop(0.55, hexToRgba(beauty.irisColor || '#5B6A74', Math.min(0.42, irisAmt * 0.44)));
        ig.addColorStop(1, 'rgba(20,24,28,0.18)');
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(iris.x, iris.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Crisp catchlight dot
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(255,255,255,${Math.min(0.65, irisAmt * 0.65)})`;
        ctx.beginPath();
        ctx.arc(iris.x - r * 0.3, iris.y - r * 0.3, Math.max(1, r * 0.18), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // ------------------------------------------------------------------
    // 12. Eyeshadow (4 styles: soft, smoky, cut-crease, halo)
    // ------------------------------------------------------------------
    if (beauty.eyeMakeup > 1) {
      const style = beauty.eyeshadowStyle || 'soft';
      const alpha = Math.min(0.48, (beauty.eyeMakeup / 100) * 0.5);
      const widthMul = style === 'smoky' ? 0.052 : style === 'cut-crease' ? 0.036 : 0.034;

      ctx.save();
      ctx.strokeStyle = beauty.eyeColor;
      ctx.lineWidth = Math.max(2, faceHeight * widthMul);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha;
      ctx.filter = `blur(${Math.max(1.2, faceHeight * (style === 'smoky' ? 0.022 : 0.015)).toFixed(1)}px)`;
      traceOpenCurve(ctx, lm, LEFT_EYE_TOP, width, height, mirrored, crop);
      ctx.stroke();
      traceOpenCurve(ctx, lm, RIGHT_EYE_TOP, width, height, mirrored, crop);
      ctx.stroke();

      if (style === 'cut-crease' || style === 'smoky') {
        ctx.lineWidth = Math.max(1.4, faceHeight * 0.018);
        ctx.globalAlpha = alpha * 0.72;
        traceOpenCurve(ctx, lm, LEFT_CREASE, width, height, mirrored, crop);
        ctx.stroke();
        traceOpenCurve(ctx, lm, RIGHT_CREASE, width, height, mirrored, crop);
        ctx.stroke();
      }
      ctx.restore();

      if (style === 'halo') {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (const [eyeC, eyeW] of [
          [leftEyeCenter, leftEyeWidth],
          [rightEyeCenter, rightEyeWidth],
        ] as const) {
          const hg = ctx.createRadialGradient(eyeC.x, eyeC.y - eyeW * 0.25, 1, eyeC.x, eyeC.y - eyeW * 0.25, eyeW * 0.34);
          hg.addColorStop(0, `rgba(255, 244, 232, ${Math.min(0.32, alpha * 0.65)})`);
          hg.addColorStop(1, 'rgba(255, 244, 232, 0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(eyeC.x, eyeC.y - eyeW * 0.25, eyeW * 0.34, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // ------------------------------------------------------------------
    // 13. Eyeliner (4 styles: thin, classic, winged, cat-eye)
    // ------------------------------------------------------------------
    const linerAmt = (beauty.eyelinerIntensity ?? 0) / 100;
    if (linerAmt > 0.02) {
      const style = beauty.eyelinerStyle || 'thin';
      const color = beauty.eyelinerColor || '#141214';
      const strokeW = Math.max(1.1, faceHeight * (style === 'thin' ? 0.0085 : style === 'classic' ? 0.013 : 0.0145));

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = Math.min(0.84, linerAmt * 0.86);
      traceOpenCurve(ctx, lm, LEFT_EYE_TOP, width, height, mirrored, crop);
      ctx.stroke();
      traceOpenCurve(ctx, lm, RIGHT_EYE_TOP, width, height, mirrored, crop);
      ctx.stroke();

      if (style === 'winged' || style === 'cat-eye') {
        const wingLen = faceWidth * (style === 'cat-eye' ? 0.072 : 0.048);
        const dirL = Math.cos(faceAngle);
        const dirLy = Math.sin(faceAngle);
        // Left outer wing
        ctx.beginPath();
        ctx.moveTo(leftEyeOuter.x, leftEyeOuter.y);
        ctx.lineTo(
          leftEyeOuter.x - dirL * wingLen - dirLy * wingLen * 0.25,
          leftEyeOuter.y - dirLy * wingLen - Math.abs(dirL) * wingLen * 0.38
        );
        ctx.stroke();
        // Right outer wing
        ctx.beginPath();
        ctx.moveTo(rightEyeOuter.x, rightEyeOuter.y);
        ctx.lineTo(
          rightEyeOuter.x + dirL * wingLen - dirLy * wingLen * 0.25,
          rightEyeOuter.y + dirLy * wingLen - Math.abs(dirL) * wingLen * 0.38
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 14. Mascara & Feathered Eyelashes
    // ------------------------------------------------------------------
    const lashAmt = Math.min(1, Math.max(beauty.eyelashes, beauty.mascaraIntensity ?? 0) / 100);
    if (lashAmt > 0.02) {
      ctx.save();
      ctx.strokeStyle = '#111012';
      ctx.lineWidth = Math.max(1.2, faceHeight * 0.0115);
      ctx.lineCap = 'round';
      ctx.globalAlpha = Math.min(0.76, lashAmt * 0.78);
      traceOpenCurve(ctx, lm, LEFT_EYE_TOP, width, height, mirrored, crop);
      ctx.stroke();
      traceOpenCurve(ctx, lm, RIGHT_EYE_TOP, width, height, mirrored, crop);
      ctx.stroke();

      // Subtle individual lash fans anchored along the upper eyelid landmarks
      if (lashAmt > 0.2) {
        ctx.lineWidth = Math.max(0.8, faceHeight * 0.0055);
        for (const [curve, isLeft] of [
          [LEFT_EYE_TOP, true],
          [RIGHT_EYE_TOP, false],
        ] as const) {
          for (let i = 1; i < curve.length - 1; i++) {
            const p0 = p(curve[i]);
            if (!p0) continue;
            const spread = ((i / (curve.length - 1)) - 0.5) * (isLeft ? -1 : 1);
            const len = faceHeight * (0.016 + lashAmt * 0.018);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(
              p0.x + (spread * len * 0.7) * (isLeft ? -1 : 1),
              p0.y - len
            );
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 15. Eyebrows (3 styles: natural, arched, feathered + shade)
    // ------------------------------------------------------------------
    if (beauty.eyebrows > 1) {
      const style = beauty.browStyle || 'natural';
      const alpha = Math.min(0.54, (beauty.eyebrows / 100) * 0.56);
      const browColor = beauty.browColor || '#362A24';
      ctx.save();
      ctx.strokeStyle = browColor;
      ctx.lineWidth = Math.max(1.8, faceHeight * (style === 'feathered' ? 0.025 : style === 'arched' ? 0.021 : 0.019));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha;
      ctx.filter = `blur(${Math.max(0.8, faceHeight * (style === 'feathered' ? 0.012 : 0.008)).toFixed(1)}px)`;
      traceOpenCurve(ctx, lm, LEFT_BROW, width, height, mirrored, crop);
      ctx.stroke();
      traceOpenCurve(ctx, lm, RIGHT_BROW, width, height, mirrored, crop);
      ctx.stroke();
      ctx.restore();
    }

    // ------------------------------------------------------------------
    // 16. Lips with inner-mouth cutout (never paints teeth!) + finish/gloss
    // ------------------------------------------------------------------
    if (beauty.lipIntensity > 1) {
      const finish = beauty.lipFinish || 'satin';
      const alpha = Math.min(
        finish === 'tint' ? 0.34 : finish === 'matte' ? 0.62 : 0.54,
        (beauty.lipIntensity / 100) * (finish === 'tint' ? 0.38 : 0.58)
      );

      ctx.save();
      ctx.beginPath();
      tracePolyPath(ctx, lm, LIPS_OUTER, width, height, mirrored, crop);
      tracePolyPath(ctx, lm, LIPS_INNER, width, height, mirrored, crop);
      ctx.clip('evenodd');

      ctx.globalCompositeOperation = finish === 'matte' ? 'source-over' : 'multiply';
      ctx.globalAlpha = finish === 'matte' ? alpha * 0.62 : alpha;
      ctx.fillStyle = beauty.lipColor;
      ctx.fillRect(0, 0, width, height);

      if (finish !== 'matte') {
        ctx.globalCompositeOperation = 'soft-light';
        ctx.globalAlpha = alpha * 0.45;
        ctx.fillStyle = beauty.lipColor;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    }

    const glossAmt =
      (beauty.lipFinish === 'gloss' ? Math.max(beauty.lipGloss ?? 0, beauty.lipIntensity * 0.55) : beauty.lipGloss ?? 0) /
      100;
    if (glossAmt > 0.03) {
      const lowerCenter = p(17);
      if (lowerCenter) {
        ctx.save();
        ctx.beginPath();
        tracePolyPath(ctx, lm, LIPS_OUTER, width, height, mirrored, crop);
        tracePolyPath(ctx, lm, LIPS_INNER, width, height, mirrored, crop);
        ctx.clip('evenodd');
        ctx.globalCompositeOperation = 'screen';
        const g = ctx.createRadialGradient(
          lowerCenter.x,
          lowerCenter.y - faceHeight * 0.015,
          1,
          lowerCenter.x,
          lowerCenter.y - faceHeight * 0.015,
          faceWidth * 0.12
        );
        g.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.46, glossAmt * 0.46)})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(lowerCenter.x, lowerCenter.y - faceHeight * 0.015, faceWidth * 0.11, faceHeight * 0.016, faceAngle, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
}
