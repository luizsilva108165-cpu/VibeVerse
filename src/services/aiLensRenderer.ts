import type { AIARAnchor, AIARExpressionTrigger, AIARLayer, AIEffectDefinition, AIFilterConfig } from '../types/aiEffects';
import type { NormalizedLandmark, TrackedFace } from '../types/ar';
import type { ARSourceCrop } from './ar/arRenderer';

function hexToRgba(hex: string, alpha: number): string {
  const clean = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.slice(1) : 'F0F1F3';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function lmToPx(
  lm: NormalizedLandmark,
  width: number,
  height: number,
  mirrored: boolean,
  crop?: ARSourceCrop
): { x: number; y: number } {
  const cx = crop ? (lm.x - crop.offsetX) / crop.scaleX : lm.x;
  const cy = crop ? (lm.y - crop.offsetY) / crop.scaleY : lm.y;
  return {
    x: (mirrored ? 1 - cx : cx) * width,
    y: cy * height,
  };
}

function getTriggerStrength(trigger: AIARExpressionTrigger, face: TrackedFace): number {
  switch (trigger) {
    case 'smile':
      return face.expressions.smile > 0.25 ? Math.min(1, (face.expressions.smile - 0.15) / 0.5) : 0;
    case 'mouthOpen':
      return face.expressions.mouthOpen > 0.2 ? Math.min(1, (face.expressions.mouthOpen - 0.15) / 0.5) : 0;
    case 'blink':
      return Math.max(face.expressions.blinkLeft, face.expressions.blinkRight, face.expressions.bothEyesBlink) > 0.45
        ? 1
        : 0;
    case 'eyebrowsRaised':
      return face.expressions.eyebrowsRaised > 0.25
        ? Math.min(1, (face.expressions.eyebrowsRaised - 0.15) / 0.45)
        : 0;
    case 'kiss':
      return face.expressions.kiss > 0.28 ? Math.min(1, (face.expressions.kiss - 0.18) / 0.45) : 0;
    case 'always':
    default:
      return 1;
  }
}

function drawPolygonPath(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  variant: string,
  radius: number,
  fill: string,
  stroke?: string,
  depth3D = 0.5
): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  if (variant === 'star' || variant === 'sparkle') {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? radius : radius * 0.28;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
  } else if (variant === 'heart') {
    ctx.moveTo(0, radius * 0.45);
    ctx.bezierCurveTo(-radius * 0.9, -radius * 0.2, -radius * 0.6, -radius * 0.95, 0, -radius * 0.35);
    ctx.bezierCurveTo(radius * 0.6, -radius * 0.95, radius * 0.9, -radius * 0.2, 0, radius * 0.45);
    ctx.closePath();
  } else if (variant === 'gem' || variant === 'crystal' || variant === 'prism') {
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.72, -radius * 0.12);
    ctx.lineTo(0, radius);
    ctx.lineTo(-radius * 0.72, -radius * 0.12);
    ctx.closePath();
  } else if (variant === 'butterfly') {
    ctx.ellipse(-radius * 0.52, -radius * 0.18, radius * 0.56, radius * 0.36, -0.35, 0, Math.PI * 2);
    ctx.ellipse(radius * 0.52, -radius * 0.18, radius * 0.56, radius * 0.36, 0.35, 0, Math.PI * 2);
    ctx.ellipse(-radius * 0.36, radius * 0.28, radius * 0.36, radius * 0.24, 0.35, 0, Math.PI * 2);
    ctx.ellipse(radius * 0.36, radius * 0.28, radius * 0.36, radius * 0.24, -0.35, 0, Math.PI * 2);
  } else if (variant === 'ring') {
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = fill;
    ctx.lineWidth = Math.max(2, radius * 0.22);
    ctx.stroke();
    return;
  } else {
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
  }
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1, radius * 0.08);
    ctx.stroke();
  }
  if (depth3D > 0.15) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${(0.32 * depth3D).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(-radius * 0.28, -radius * 0.28, radius * 0.28, radius * 0.16, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Applies extra AI filter effects (global soft blur, radial focus blur, color grade tint)
 * safely on top of an already-rendered frame canvas. Zero arbitrary code execution.
 */
let focusScratch: HTMLCanvasElement | null = null;

export function applyAIFilterExtras(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filter: AIFilterConfig,
  intensityPct: number
): void {
  const amt = Math.max(0, Math.min(1, intensityPct / 100));
  if (amt <= 0.01) return;

  // Color grading tint overlay (soft-light preserves natural skin tones)
  if (filter.colorGradeStrength > 0.5) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = hexToRgba(filter.colorGradeHex, Math.min(0.45, (filter.colorGradeStrength / 100) * amt));
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Split-tone shadow & highlight tint washes
  if (filter.shadowTintHex && filter.shadowTintHex !== '#1B1E23') {
    const grad = ctx.createLinearGradient(0, height, 0, 0);
    grad.addColorStop(0, hexToRgba(filter.shadowTintHex, 0.14 * amt));
    grad.addColorStop(0.65, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (filter.highlightTintHex && filter.highlightTintHex !== '#F0F1F3') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, hexToRgba(filter.highlightTintHex, 0.14 * amt));
    grad.addColorStop(0.6, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Global soft-focus blur or radial focus blur using reusable scratch canvas
  const globalBlurPx = filter.blur * amt;
  const focusBlurAmt = filter.focusBlur * amt;
  if (globalBlurPx > 0.35 || focusBlurAmt > 4) {
    if (!focusScratch) focusScratch = document.createElement('canvas');
    if (focusScratch.width !== width || focusScratch.height !== height) {
      focusScratch.width = width;
      focusScratch.height = height;
    }
    const sctx = focusScratch.getContext('2d');
    if (sctx) {
      sctx.clearRect(0, 0, width, height);
      const blurPx = Math.min(20, Math.max(globalBlurPx, (focusBlurAmt / 100) * 14));
      sctx.save();
      sctx.filter = `blur(${blurPx.toFixed(1)}px)`;
      sctx.drawImage(ctx.canvas, 0, 0);
      sctx.restore();

      if (globalBlurPx > 0.35) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.65, globalBlurPx / 12);
        ctx.drawImage(focusScratch, 0, 0);
        ctx.restore();
      }

      if (focusBlurAmt > 4) {
        // Punch out sharp circular center on blurred scratch copy
        const innerR = Math.min(width, height) * (filter.focusRadius / 160);
        const outerR = Math.max(width, height) * 0.65;
        sctx.save();
        sctx.globalCompositeOperation = 'destination-out';
        const mask = sctx.createRadialGradient(
          width * 0.5,
          height * 0.46,
          innerR,
          width * 0.5,
          height * 0.46,
          outerR
        );
        mask.addColorStop(0, 'rgba(0,0,0,1)');
        mask.addColorStop(0.55, 'rgba(0,0,0,0.65)');
        mask.addColorStop(1, 'rgba(0,0,0,0)');
        sctx.fillStyle = mask;
        sctx.fillRect(0, 0, width, height);
        sctx.restore();

        ctx.save();
        ctx.globalAlpha = Math.min(0.95, focusBlurAmt / 80);
        ctx.drawImage(focusScratch, 0, 0);
        ctx.restore();
      }
    }
  }
}

function resolveAnchor(
  anchor: AIARAnchor,
  eyeCenter: { x: number; y: number },
  forehead: { x: number; y: number },
  nose: { x: number; y: number },
  mouth: { x: number; y: number },
  faceHeight: number
): { x: number; y: number } {
  switch (anchor) {
    case 'eyes':
      return eyeCenter;
    case 'forehead':
      return { x: forehead.x, y: forehead.y + faceHeight * 0.08 };
    case 'crown':
      return { x: forehead.x, y: forehead.y - faceHeight * 0.06 };
    case 'nose':
      return nose;
    case 'mouth':
      return mouth;
    case 'cheeks':
      return { x: nose.x, y: nose.y + faceHeight * 0.04 };
    case 'orbit-head':
      return { x: eyeCenter.x, y: eyeCenter.y - faceHeight * 0.14 };
    case 'full-face':
    default:
      return { x: eyeCenter.x, y: (forehead.y + mouth.y) / 2 };
  }
}

function renderSingleLayer(options: {
  ctx: CanvasRenderingContext2D;
  layer: AIARLayer;
  face: TrackedFace;
  width: number;
  height: number;
  mirrored: boolean;
  sourceCrop?: ARSourceCrop;
  timeSeconds: number;
  globalAlpha: number;
}): void {
  const { ctx, layer, face, width, height, mirrored, sourceCrop, timeSeconds, globalAlpha } = options;
  const trig = getTriggerStrength(layer.trigger, face);
  if (trig <= 0.02) return;

  const p = (lm: NormalizedLandmark) => lmToPx(lm, width, height, mirrored, sourceCrop);
  const lm = face.landmarks;
  if (!lm || lm.length < 400) return;

  const rawLeftEye = p(lm[33]);
  const rawRightEye = p(lm[263]);
  const leftEye = rawLeftEye.x <= rawRightEye.x ? rawLeftEye : rawRightEye;
  const rightEye = rawLeftEye.x <= rawRightEye.x ? rawRightEye : rawLeftEye;
  const eyeCenter = { x: (leftEye.x + rightEye.x) / 2, y: (leftEye.y + rightEye.y) / 2 };
  const forehead = p(lm[10]);
  const chin = p(lm[152]);
  const nose = p(lm[1]);
  const mouth = p(lm[14]);
  const leftTemple = p(lm[234]);
  const rightTemple = p(lm[454]);
  const leftCheek = p(lm[205]);
  const rightCheek = p(lm[425]);

  const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
  const eyeDist = Math.max(12, Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y));
  const fW = Math.max(eyeDist * 1.6, Math.hypot(rightTemple.x - leftTemple.x, rightTemple.y - leftTemple.y));
  const fH = Math.max(eyeDist * 1.8, Math.hypot(chin.x - forehead.x, chin.y - forehead.y));

  // Parametric animation offsets (100% local clock)
  const spd = layer.animationSpeed;
  let animX = 0;
  let animY = 0;
  let animRot = 0;
  let animScale = 1;
  let animAlpha = 1;
  switch (layer.animation) {
    case 'float':
      animY = Math.sin(timeSeconds * 2.4 * spd) * fH * 0.04;
      break;
    case 'pulse':
      animScale = 1 + Math.sin(timeSeconds * 3.4 * spd) * 0.08;
      break;
    case 'bounce':
      animY = -Math.abs(Math.sin(timeSeconds * 3.6 * spd)) * fH * 0.05;
      break;
    case 'wiggle':
      animRot = Math.sin(timeSeconds * 5 * spd) * 0.1;
      break;
    case 'sway':
      animX = Math.sin(timeSeconds * 1.8 * spd) * fW * 0.04;
      animRot = Math.sin(timeSeconds * 1.8 * spd) * 0.05;
      break;
    case 'twinkle':
      animAlpha = 0.55 + 0.45 * Math.sin(timeSeconds * 4.8 * spd);
      break;
    default:
      break;
  }

  const baseAnchor = resolveAnchor(layer.anchor, eyeCenter, forehead, nose, mouth, fH);
  const ax = baseAnchor.x + layer.offsetX * fW + animX;
  const ay = baseAnchor.y + layer.offsetY * fH + animY;
  const sc = layer.scale * animScale;

  ctx.save();
  ctx.globalAlpha = Math.max(0.02, Math.min(1, globalAlpha * layer.opacity * trig * animAlpha));

  const primary = layer.primaryColor;
  const secondary = layer.secondaryColor;
  const accent = layer.accentColor;

  if (layer.kind === 'glasses' || layer.kind === 'sunglasses') {
    ctx.translate(ax, ay);
    ctx.rotate(roll + animRot);
    const lensW = eyeDist * 0.48 * sc;
    const lensH = eyeDist * (layer.variant === 'visor' ? 0.34 : 0.3) * sc;
    const bridge = eyeDist * 0.15 * sc;
    const isDark = layer.kind === 'sunglasses';

    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(2, eyeDist * 0.055 * sc);

    if (layer.variant === 'visor') {
      const grad = ctx.createLinearGradient(-lensW * 1.2, -lensH / 2, lensW * 1.2, lensH / 2);
      grad.addColorStop(0, hexToRgba(secondary, isDark ? 0.78 : 0.34));
      grad.addColorStop(0.5, hexToRgba(accent, isDark ? 0.52 : 0.22));
      grad.addColorStop(1, hexToRgba(secondary, isDark ? 0.82 : 0.36));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-fW * 0.46 * sc, -lensH * 0.65, fW * 0.92 * sc, lensH * 1.28, lensH * 0.35);
      ctx.fill();
      ctx.stroke();
    } else {
      for (const dir of [-1, 1]) {
        const lx = dir * (bridge / 2 + lensW / 2);
        ctx.fillStyle = hexToRgba(secondary, isDark ? 0.8 : 0.14);
        ctx.beginPath();
        if (layer.variant === 'round') {
          ctx.arc(lx, 0, lensW * 0.54, 0, Math.PI * 2);
        } else if (layer.variant === 'cat-eye') {
          ctx.moveTo(lx - dir * lensW * 0.42, -lensH * 0.3);
          ctx.quadraticCurveTo(lx, -lensH * 0.65, lx + dir * lensW * 0.58, -lensH * 0.56);
          ctx.quadraticCurveTo(lx + dir * lensW * 0.46, lensH * 0.45, lx, lensH * 0.5);
          ctx.quadraticCurveTo(lx - dir * lensW * 0.48, lensH * 0.45, lx - dir * lensW * 0.42, -lensH * 0.3);
          ctx.closePath();
        } else {
          ctx.roundRect(lx - lensW / 2, -lensH / 2, lensW, lensH, lensH * 0.36);
        }
        ctx.fill();
        ctx.stroke();

        // 3D specular glint
        if (layer.depth3D > 0.1) {
          ctx.save();
          ctx.strokeStyle = hexToRgba(accent, 0.42 * layer.depth3D);
          ctx.lineWidth = Math.max(1.2, eyeDist * 0.025);
          ctx.beginPath();
          ctx.moveTo(lx - lensW * 0.25, lensH * 0.22);
          ctx.lineTo(lx - lensW * 0.04, -lensH * 0.22);
          ctx.stroke();
          ctx.restore();
        }
      }
      // Bridge
      ctx.beginPath();
      ctx.moveTo(-bridge / 2, -lensH * 0.06);
      ctx.quadraticCurveTo(0, -lensH * 0.22, bridge / 2, -lensH * 0.06);
      ctx.stroke();
    }
  } else if (layer.kind === 'animal-ears') {
    ctx.translate(ax, ay);
    ctx.rotate(roll + animRot);
    for (const dir of [-1, 1]) {
      ctx.save();
      if (layer.variant === 'bunny') {
        ctx.translate(dir * fW * 0.24 * sc, -fH * 0.02);
        ctx.rotate(dir * (0.14 + Math.sin(timeSeconds * 2.2 * spd + dir) * 0.05));
        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.ellipse(0, -fH * 0.32 * sc, fW * 0.11 * sc, fH * 0.34 * sc, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = secondary;
        ctx.beginPath();
        ctx.ellipse(0, -fH * 0.3 * sc, fW * 0.06 * sc, fH * 0.24 * sc, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (layer.variant === 'bear' || layer.variant === 'mouse') {
        const earR = (layer.variant === 'mouse' ? fW * 0.22 : fW * 0.16) * sc;
        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.arc(dir * fW * 0.38 * sc, -fH * 0.03, earR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = secondary;
        ctx.beginPath();
        ctx.arc(dir * fW * 0.38 * sc, -fH * 0.02, earR * 0.58, 0, Math.PI * 2);
        ctx.fill();
      } else if (layer.variant === 'puppy') {
        ctx.translate(dir * fW * 0.43 * sc, fH * 0.08);
        ctx.rotate(dir * (0.28 + face.expressions.mouthOpen * 0.14));
        const g = ctx.createLinearGradient(0, -fH * 0.1 * sc, 0, fH * 0.36 * sc);
        g.addColorStop(0, primary);
        g.addColorStop(1, secondary);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, fH * 0.16 * sc, fW * 0.16 * sc, fH * 0.28 * sc, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // cat / fox pointed ears
        const heightMult = layer.variant === 'fox' ? 0.42 : 0.34;
        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.moveTo(dir * fW * 0.14 * sc, 0);
        ctx.lineTo(dir * fW * 0.46 * sc, -fH * heightMult * sc);
        ctx.lineTo(dir * fW * 0.5 * sc, fH * 0.06 * sc);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = secondary;
        ctx.beginPath();
        ctx.moveTo(dir * fW * 0.22 * sc, 0);
        ctx.lineTo(dir * fW * 0.43 * sc, -fH * (heightMult - 0.1) * sc);
        ctx.lineTo(dir * fW * 0.44 * sc, fH * 0.03 * sc);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (layer.kind === 'nose') {
    ctx.translate(ax, ay);
    ctx.rotate(roll + animRot);
    const rx = eyeDist * (layer.variant === 'snout' ? 0.24 : 0.16) * sc;
    const ry = eyeDist * (layer.variant === 'snout' ? 0.18 : 0.12) * sc;
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    if (layer.depth3D > 0.1) {
      ctx.fillStyle = hexToRgba(accent, 0.48 * layer.depth3D);
      ctx.beginPath();
      ctx.ellipse(-rx * 0.3, -ry * 0.32, rx * 0.32, ry * 0.24, -0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.kind === 'whiskers') {
    ctx.translate(ax, ay);
    ctx.rotate(roll);
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(1.3, eyeDist * 0.025 * sc);
    for (const dir of [-1, 1]) {
      for (const dy of [-0.08, 0.02, 0.12]) {
        ctx.beginPath();
        ctx.moveTo(dir * eyeDist * 0.26 * sc, eyeDist * dy * sc);
        ctx.quadraticCurveTo(
          dir * eyeDist * 0.65 * sc,
          eyeDist * (dy - 0.05) * sc,
          dir * eyeDist * 0.98 * sc,
          eyeDist * (dy + 0.04) * sc
        );
        ctx.stroke();
      }
    }
  } else if (layer.kind === 'hat') {
    ctx.translate(ax, ay - fH * 0.04);
    ctx.rotate(roll + animRot);
    const hw = fW * 0.72 * sc;
    const hh = fH * 0.42 * sc;
    const grad = ctx.createLinearGradient(-hw / 2, -hh, hw / 2, 0);
    grad.addColorStop(0, primary);
    grad.addColorStop(1, secondary);
    ctx.fillStyle = grad;
    if (layer.variant === 'wizard') {
      ctx.beginPath();
      ctx.moveTo(-hw * 0.68, 0);
      ctx.lineTo(hw * 0.68, 0);
      ctx.quadraticCurveTo(0, -hh * 0.35, -hw * 0.68, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-hw * 0.42, -hh * 0.05);
      ctx.lineTo(hw * 0.06, -hh * 1.15);
      ctx.lineTo(hw * 0.42, -hh * 0.05);
      ctx.closePath();
      ctx.fill();
    } else if (layer.variant === 'top-hat') {
      ctx.fillRect(-hw * 0.62, -hh * 0.08, hw * 1.24, hh * 0.14);
      ctx.fillRect(-hw * 0.42, -hh * 0.85, hw * 0.84, hh * 0.8);
      ctx.fillStyle = accent;
      ctx.fillRect(-hw * 0.42, -hh * 0.2, hw * 0.84, hh * 0.12);
    } else if (layer.variant === 'beret') {
      ctx.beginPath();
      ctx.ellipse(hw * 0.08, -hh * 0.18, hw * 0.6, hh * 0.32, -0.18, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // beanie / bucket
      ctx.beginPath();
      ctx.ellipse(0, -hh * 0.04, hw * 0.56, hh * 0.52, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(-hw * 0.58, -hh * 0.14, hw * 1.16, hh * 0.22, hh * 0.1);
      ctx.fill();
    }
  } else if (layer.kind === 'crown') {
    ctx.translate(ax, ay - fH * 0.04);
    ctx.rotate(roll + animRot);
    const cw = fW * 0.68 * sc;
    const ch = fH * 0.26 * sc;
    const grad = ctx.createLinearGradient(-cw / 2, -ch, cw / 2, 0);
    grad.addColorStop(0, secondary);
    grad.addColorStop(0.5, primary);
    grad.addColorStop(1, secondary);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-cw / 2, 0);
    ctx.lineTo(-cw * 0.56, -ch * 0.78);
    ctx.lineTo(-cw * 0.22, -ch * 0.36);
    ctx.lineTo(0, -ch);
    ctx.lineTo(cw * 0.22, -ch * 0.36);
    ctx.lineTo(cw * 0.56, -ch * 0.78);
    ctx.lineTo(cw / 2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hexToRgba(accent, 0.75);
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else if (layer.kind === 'halo') {
    ctx.translate(ax, ay - fH * 0.16);
    ctx.rotate(roll + animRot);
    ctx.shadowColor = hexToRgba(accent, 0.85);
    ctx.shadowBlur = 16 * Math.max(0.3, layer.depth3D);
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(2.6, eyeDist * 0.075 * sc);
    ctx.beginPath();
    ctx.ellipse(0, 0, fW * 0.42 * sc, fH * 0.1 * sc, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (layer.kind === 'mask') {
    ctx.translate(ax, ay);
    ctx.rotate(roll + animRot);
    const mw = fW * 0.48 * sc;
    const mh = eyeDist * 0.38 * sc;
    const grad = ctx.createLinearGradient(-mw, -mh, mw, mh);
    grad.addColorStop(0, hexToRgba(primary, 0.76));
    grad.addColorStop(1, hexToRgba(secondary, 0.82));
    ctx.fillStyle = grad;
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.8, eyeDist * 0.04);
    ctx.beginPath();
    ctx.moveTo(-mw, -mh * 0.25);
    ctx.quadraticCurveTo(0, -mh * 1.45, mw, -mh * 0.25);
    ctx.lineTo(mw * 0.78, mh * 0.85);
    ctx.quadraticCurveTo(0, mh * 1.25, -mw * 0.78, mh * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Eye cutouts (clean dark aperture to preserve camera composite behind)
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * eyeDist * 0.48 * sc, 0, eyeDist * 0.22 * sc, eyeDist * 0.12 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.kind === 'makeup-blush') {
    for (const cheek of [leftCheek, rightCheek]) {
      const r = eyeDist * 0.34 * sc;
      const g = ctx.createRadialGradient(cheek.x, cheek.y, 0, cheek.x, cheek.y, r);
      g.addColorStop(0, hexToRgba(primary, 0.55));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cheek.x, cheek.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.kind === 'makeup-lips') {
    const outerLipIdx = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
    const pts = outerLipIdx.map((i) => p(lm[i])).filter(Boolean);
    drawPolygonPath(ctx, pts);
    ctx.fillStyle = hexToRgba(primary, 0.62);
    ctx.fill();
    if (layer.depth3D > 0.2) {
      ctx.fillStyle = hexToRgba(accent, 0.25 * layer.depth3D);
      ctx.beginPath();
      ctx.ellipse(mouth.x, mouth.y + eyeDist * 0.04, eyeDist * 0.18, eyeDist * 0.05, roll, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.kind === 'makeup-eyeshadow') {
    for (const idxList of [
      [33, 246, 161, 160, 159, 158, 157, 173, 133],
      [263, 466, 388, 387, 386, 385, 384, 398, 362],
    ]) {
      const pts = idxList.map((i) => p(lm[i]));
      const cx = pts.reduce((a, b) => a + b.x, 0) / pts.length;
      const cy = pts.reduce((a, b) => a + b.y, 0) / pts.length - eyeDist * 0.06;
      const r = eyeDist * 0.28 * sc;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, hexToRgba(primary, 0.68));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r, r * 0.62, roll, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.kind === 'makeup-eyeliner') {
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(1.8, eyeDist * 0.042 * sc);
    ctx.lineCap = 'round';
    for (const side of [
      { outer: p(lm[33]), mid: p(lm[159]), inner: p(lm[133]), dir: -1 },
      { outer: p(lm[263]), mid: p(lm[386]), inner: p(lm[362]), dir: 1 },
    ]) {
      ctx.beginPath();
      ctx.moveTo(side.inner.x, side.inner.y);
      ctx.quadraticCurveTo(side.mid.x, side.mid.y - eyeDist * 0.03, side.outer.x, side.outer.y);
      ctx.lineTo(
        side.outer.x + (mirrored ? -side.dir : side.dir) * eyeDist * 0.14 * sc,
        side.outer.y - eyeDist * 0.09 * sc
      );
      ctx.stroke();
    }
  } else if (layer.kind === 'face-paint') {
    if (layer.variant === 'freckles') {
      ctx.fillStyle = hexToRgba(primary, 0.58);
      for (let i = 0; i < 14; i++) {
        const s = Math.sin(i * 19.7);
        const c = Math.cos(i * 13.3);
        const fx = nose.x + s * eyeDist * 0.72;
        const fy = nose.y + eyeDist * 0.12 + c * eyeDist * 0.16;
        ctx.beginPath();
        ctx.arc(fx, fy, Math.max(1.1, eyeDist * (0.018 + (i % 3) * 0.008)), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      for (const cheek of [leftCheek, rightCheek]) {
        ctx.save();
        ctx.translate(cheek.x, cheek.y - eyeDist * 0.06);
        ctx.rotate(roll + animRot);
        drawShape(ctx, layer.variant, eyeDist * 0.16 * sc, primary, accent, layer.depth3D);
        ctx.restore();
      }
    }
  } else if (layer.kind === 'decoration-3d') {
    ctx.translate(ax, ay);
    ctx.rotate(roll + animRot);
    const rad = eyeDist * 0.28 * sc;
    const grad = ctx.createRadialGradient(-rad * 0.3, -rad * 0.3, rad * 0.1, 0, 0, rad);
    grad.addColorStop(0, accent);
    grad.addColorStop(0.5, primary);
    grad.addColorStop(1, secondary);
    ctx.shadowColor = hexToRgba(primary, 0.45 * layer.depth3D);
    ctx.shadowBlur = 12 * layer.depth3D;
    drawShape(ctx, layer.variant, rad, primary, accent, layer.depth3D);
    void grad;
  } else if (layer.kind === 'particles') {
    const count = Math.max(2, Math.min(24, layer.particleCount || 8));
    for (let i = 0; i < count; i++) {
      const orbitAngle =
        layer.animation === 'orbit'
          ? timeSeconds * 1.15 * spd + (i * Math.PI * 2) / count
          : (i * Math.PI * 2) / count + timeSeconds * 0.3 * spd;
      const spreadX = fW * (0.52 + (i % 3) * 0.14) * sc;
      const spreadY = fH * (0.38 + ((i + 1) % 3) * 0.12) * sc;
      const px = ax + Math.cos(orbitAngle) * spreadX;
      const py = ay + Math.sin(orbitAngle * 1.08) * spreadY;
      const pulse = 0.5 + 0.5 * Math.sin(timeSeconds * 3.6 * spd + i * 1.37);
      const r = eyeDist * (0.07 + pulse * 0.08) * Math.min(1.4, sc);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(orbitAngle * 0.5);
      ctx.globalAlpha *= 0.45 + pulse * 0.55;
      drawShape(ctx, layer.variant, r, i % 2 === 0 ? primary : accent, undefined, layer.depth3D);
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Safe, zero-code parametric renderer for AI-generated AR lenses.
 * Runs 100% locally on MediaPipe's 478 facial landmarks — never calls Gemini per frame.
 */
export function renderAILensOnCanvas(options: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  faces: TrackedFace[];
  definition: AIEffectDefinition;
  intensityPct: number;
  mirrored: boolean;
  timeSeconds: number;
  sourceCrop?: ARSourceCrop;
}): void {
  const { ctx, width, height, faces, definition, intensityPct, mirrored, timeSeconds, sourceCrop } = options;
  const ar = definition.ar;
  if (!ar || ar.layers.length === 0 || faces.length === 0) return;

  const amt = Math.max(0, Math.min(1, intensityPct / 100));
  if (amt <= 0.01) return;

  for (const face of faces.slice(0, 2)) {
    for (const layer of ar.layers) {
      renderSingleLayer({
        ctx,
        layer,
        face,
        width,
        height,
        mirrored,
        sourceCrop,
        timeSeconds,
        globalAlpha: amt,
      });
    }
  }
}
