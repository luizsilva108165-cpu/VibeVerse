import type { ARLens, NormalizedLandmark, TrackedFace } from '../../types/ar';

export interface ARSourceCrop {
  // Normalized crop rectangle within the full source frame (0..1)
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
}

// Convert a normalized landmark (from full raw video) into cropped/mirrored canvas pixel coordinates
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

// Fast local radial bulge/pinch warp on a tight pixel region (zero full-frame allocation)
function applyRadialRegionWarp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radiusX: number,
  radiusY: number,
  strength: number // > 0 magnify/bulge, < 0 pinch/shrink
): void {
  if (Math.abs(strength) < 0.02 || radiusX < 4 || radiusY < 4) return;

  const rx = Math.round(radiusX);
  const ry = Math.round(radiusY);
  const x0 = Math.max(0, Math.floor(cx - rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const x1 = Math.min(width, Math.ceil(cx + rx));
  const y1 = Math.min(height, Math.ceil(cy + ry));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw < 4 || rh < 4) return;

  try {
    const src = ctx.getImageData(x0, y0, rw, rh);
    const dst = ctx.createImageData(rw, rh);
    const sd = src.data;
    const dd = dst.data;

    for (let y = 0; y < rh; y++) {
      const dy = (y + y0 - cy) / ry;
      const dy2 = dy * dy;
      for (let x = 0; x < rw; x++) {
        const dx = (x + x0 - cx) / rx;
        const r2 = dx * dx + dy2;
        const di = (y * rw + x) * 4;

        if (r2 >= 1) {
          dd[di] = sd[di];
          dd[di + 1] = sd[di + 1];
          dd[di + 2] = sd[di + 2];
          dd[di + 3] = sd[di + 3];
          continue;
        }

        const r = Math.sqrt(r2);
        const factor =
          strength > 0
            ? Math.pow(r, strength * 0.95) / Math.max(r, 0.0001)
            : 1 + Math.abs(strength) * 0.85 * (1 - r2);

        const sx = Math.round(cx + dx * factor * rx - x0);
        const sy = Math.round(cy + dy * factor * ry - y0);
        const clampedX = sx < 0 ? 0 : sx >= rw ? rw - 1 : sx;
        const clampedY = sy < 0 ? 0 : sy >= rh ? rh - 1 : sy;
        const si = (clampedY * rw + clampedX) * 4;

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

// Directional stretch/squash warp anchored on tracked face bounds
function applyAxisWarp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radiusX: number,
  radiusY: number,
  scaleX: number,
  scaleY: number
): void {
  const rx = Math.round(radiusX);
  const ry = Math.round(radiusY);
  const x0 = Math.max(0, Math.floor(cx - rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const x1 = Math.min(width, Math.ceil(cx + rx));
  const y1 = Math.min(height, Math.ceil(cy + ry));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw < 4 || rh < 4) return;

  try {
    const src = ctx.getImageData(x0, y0, rw, rh);
    const dst = ctx.createImageData(rw, rh);
    const sd = src.data;
    const dd = dst.data;

    for (let y = 0; y < rh; y++) {
      const dy = (y + y0 - cy) / ry;
      for (let x = 0; x < rw; x++) {
        const dx = (x + x0 - cx) / rx;
        const r2 = dx * dx + dy * dy;
        const di = (y * rw + x) * 4;

        if (r2 >= 1) {
          dd[di] = sd[di];
          dd[di + 1] = sd[di + 1];
          dd[di + 2] = sd[di + 2];
          dd[di + 3] = sd[di + 3];
          continue;
        }

        const falloff = 1 - r2;
        const fx = 1 + (scaleX - 1) * falloff;
        const fy = 1 + (scaleY - 1) * falloff;
        const sx = Math.round(cx + (dx / fx) * rx - x0);
        const sy = Math.round(cy + (dy / fy) * ry - y0);
        const clampedX = sx < 0 ? 0 : sx >= rw ? rw - 1 : sx;
        const clampedY = sy < 0 ? 0 : sy >= rh ? rh - 1 : sy;
        const si = (clampedY * rw + clampedX) * 4;

        dd[di] = sd[si];
        dd[di + 1] = sd[si + 1];
        dd[di + 2] = sd[si + 2];
        dd[di + 3] = sd[si + 3];
      }
    }
    ctx.putImageData(dst, x0, y0);
  } catch {
    // Ignore CORS errors
  }
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? radius : radius * 0.24;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHeart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.bezierCurveTo(-size * 0.7, -size * 0.2, -size * 0.45, -size * 0.85, 0, -size * 0.32);
  ctx.bezierCurveTo(size * 0.45, -size * 0.85, size * 0.7, -size * 0.2, 0, size * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawButterfly(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  flapPhase: number,
  tint: string
): void {
  const flap = 0.4 + Math.abs(Math.sin(flapPhase)) * 0.6;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = tint;
  ctx.globalAlpha = 0.88;

  // Left & Right upper wings
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(dir * flap, 1);
    ctx.beginPath();
    ctx.ellipse(size * 0.45, -size * 0.22, size * 0.55, size * 0.34, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(size * 0.32, size * 0.25, size * 0.36, size * 0.24, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(20,20,24,0.75)';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.08, size * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Persistent lightweight particle state per lens render loop
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'heart' | 'star';
  color: string;
}

const particles: Particle[] = [];

export function clearARParticles(): void {
  particles.length = 0;
}

export function renderAREffectsOnCanvas(options: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  faces: TrackedFace[];
  lens: ARLens;
  intensityPct: number;
  mirrored: boolean;
  timeSeconds: number;
  sourceCrop?: ARSourceCrop;
}): void {
  const { ctx, width, height, faces, lens, intensityPct, mirrored, timeSeconds, sourceCrop } = options;
  if (!lens || lens.id === 'ar-none' || faces.length === 0) return;

  const amt = Math.max(0, Math.min(1, intensityPct / 100));
  if (amt <= 0.01) return;

  const p = (lm: NormalizedLandmark) => lmToPx(lm, width, height, mirrored, sourceCrop);

  // Step 1: Apply real landmark-anchored geometric warps
  if (lens.warpMode !== 'none') {
    for (const face of faces.slice(0, lens.maxFaces || 2)) {
      const lm = face.landmarks;
      const leftEye = p(lm[468] || lm[33]);
      const rightEye = p(lm[473] || lm[263]);
      const nose = p(lm[1]);
      const mouth = p(lm[13]);
      const leftCheek = p(lm[234]);
      const rightCheek = p(lm[454]);
      const foreheadW = p(lm[10]);
      const chinW = p(lm[152]);
      const center = {
        x: (leftCheek.x + rightCheek.x) / 2,
        y: (foreheadW.y + chinW.y) / 2,
      };
      const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
      const fW = Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y);
      const fH = Math.max(eyeDist * 1.4, Math.hypot(chinW.x - foreheadW.x, chinW.y - foreheadW.y));

      switch (lens.warpMode) {
        case 'big-eyes': {
          const r = eyeDist * 0.44;
          const str = 0.62 * amt * (1 + face.expressions.eyebrowsRaised * 0.25);
          applyRadialRegionWarp(ctx, width, height, leftEye.x, leftEye.y, r, r, -str);
          applyRadialRegionWarp(ctx, width, height, rightEye.x, rightEye.y, r, r, -str);
          break;
        }
        case 'tiny-mouth': {
          const r = eyeDist * 0.62;
          applyRadialRegionWarp(ctx, width, height, mouth.x, mouth.y, r, r * 0.78, 0.72 * amt);
          break;
        }
        case 'giant-nose': {
          const r = eyeDist * 0.5;
          applyRadialRegionWarp(ctx, width, height, nose.x, nose.y, r, r, -0.78 * amt);
          break;
        }
        case 'big-head': {
          applyRadialRegionWarp(ctx, width, height, center.x, center.y, fW * 0.85, fH * 0.85, -0.58 * amt);
          break;
        }
        case 'tiny-face': {
          applyRadialRegionWarp(ctx, width, height, center.x, center.y, fW * 0.75, fH * 0.75, 0.66 * amt);
          break;
        }
        case 'face-stretch': {
          applyAxisWarp(ctx, width, height, center.x, center.y, fW * 0.75, fH * 0.85, 1, 1 + 0.52 * amt);
          break;
        }
        case 'wide-face': {
          applyAxisWarp(ctx, width, height, center.x, center.y, fW * 0.85, fH * 0.75, 1 + 0.52 * amt, 1);
          break;
        }
        case 'alien-face': {
          const rEye = eyeDist * 0.48;
          applyAxisWarp(ctx, width, height, center.x, center.y - fH * 0.08, fW * 0.75, fH * 0.85, 0.84, 1 + 0.35 * amt);
          applyRadialRegionWarp(ctx, width, height, leftEye.x, leftEye.y, rEye, rEye * 0.85, -0.68 * amt);
          applyRadialRegionWarp(ctx, width, height, rightEye.x, rightEye.y, rEye, rEye * 0.85, -0.68 * amt);
          break;
        }
        case 'inflated-cheeks': {
          const r = eyeDist * 0.5;
          const lc = p(lm[205]);
          const rc = p(lm[425]);
          applyRadialRegionWarp(ctx, width, height, lc.x, lc.y, r, r, -0.56 * amt);
          applyRadialRegionWarp(ctx, width, height, rc.x, rc.y, r, r, -0.56 * amt);
          break;
        }
        case 'spherical-warp': {
          applyRadialRegionWarp(ctx, width, height, nose.x, nose.y, fW * 0.92, fH * 0.92, -0.72 * amt);
          break;
        }
      }
    }
  }

  // Step 2: Draw tracked 2D/shaded AR attachments & expression triggers
  for (const face of faces.slice(0, lens.maxFaces || 2)) {
    const lm = face.landmarks;
    const rawLeftEye = p(lm[33]);
    const rawRightEye = p(lm[263]);
    // Keep left/right sorted visually when mirrored so roll angle stays upright
    const leftEye = rawLeftEye.x <= rawRightEye.x ? rawLeftEye : rawRightEye;
    const rightEye = rawLeftEye.x <= rawRightEye.x ? rawRightEye : rawLeftEye;

    const eyeCenter = {
      x: (leftEye.x + rightEye.x) / 2,
      y: (leftEye.y + rightEye.y) / 2,
    };
    const forehead = p(lm[10]);
    const chin = p(lm[152]);
    const nose = p(lm[1]);
    const mouthCenter = p(lm[14]);
    const leftCheek = p(lm[205]);
    const rightCheek = p(lm[425]);
    const leftTemple = p(lm[234]);
    const rightTemple = p(lm[454]);

    const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
    const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
    const fW = Math.max(eyeDist * 1.6, Math.hypot(rightTemple.x - leftTemple.x, rightTemple.y - leftTemple.y));
    const fH = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);
    const bounce = face.expressions.eyebrowsRaised * eyeDist * 0.14;

    for (const layer of lens.layers) {
      ctx.save();
      ctx.globalAlpha = amt;

      if (layer === 'beauty-glow' || layer === 'fairy-glow') {
        const g = ctx.createRadialGradient(
          eyeCenter.x,
          (eyeCenter.y + nose.y) / 2,
          0,
          eyeCenter.x,
          (eyeCenter.y + nose.y) / 2,
          fW * 0.78
        );
        g.addColorStop(0, layer === 'fairy-glow' ? 'rgba(255,244,232,0.34)' : 'rgba(255,248,242,0.26)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }

      if (layer === 'alien-skin') {
        const g = ctx.createRadialGradient(
          eyeCenter.x,
          nose.y,
          0,
          eyeCenter.x,
          nose.y,
          fW * 0.75
        );
        g.addColorStop(0, 'rgba(182, 208, 202, 0.28)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(eyeCenter.x, (forehead.y + chin.y) / 2, fW * 0.62, fH * 0.65, roll, 0, Math.PI * 2);
        ctx.fill();
      }

      if (layer === 'puppy') {
        // Floppy shaded ears attached to upper head
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce);
        ctx.rotate(roll);
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.translate(dir * fW * 0.44, fH * 0.04);
          ctx.rotate(dir * (0.28 + face.expressions.mouthOpen * 0.14));
          const earGrad = ctx.createLinearGradient(0, -fH * 0.1, 0, fH * 0.34);
          earGrad.addColorStop(0, '#8C6244');
          earGrad.addColorStop(1, '#5A3A24');
          ctx.fillStyle = earGrad;
          ctx.beginPath();
          ctx.ellipse(0, fH * 0.16, fW * 0.17, fH * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(218,164,132,0.5)';
          ctx.beginPath();
          ctx.ellipse(dir * -fW * 0.02, fH * 0.18, fW * 0.08, fH * 0.18, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        // Cute nose & snout patch
        ctx.save();
        ctx.translate(nose.x, nose.y);
        ctx.rotate(roll);
        ctx.fillStyle = '#33241D';
        ctx.beginPath();
        ctx.ellipse(0, 0, eyeDist * 0.22, eyeDist * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.ellipse(-eyeDist * 0.06, -eyeDist * 0.05, eyeDist * 0.06, eyeDist * 0.035, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (layer === 'tongue-trigger' && face.expressions.mouthOpen > 0.22) {
        const openAmt = Math.min(1, (face.expressions.mouthOpen - 0.18) / 0.55);
        ctx.save();
        ctx.translate(mouthCenter.x, mouthCenter.y + eyeDist * 0.06);
        ctx.rotate(roll);
        const tw = eyeDist * 0.24;
        const th = eyeDist * (0.28 + openAmt * 0.44);
        const tGrad = ctx.createLinearGradient(0, 0, 0, th);
        tGrad.addColorStop(0, '#E8738A');
        tGrad.addColorStop(1, '#F29AB0');
        ctx.fillStyle = tGrad;
        ctx.beginPath();
        ctx.moveTo(-tw, 0);
        ctx.lineTo(tw, 0);
        ctx.quadraticCurveTo(tw, th, 0, th);
        ctx.quadraticCurveTo(-tw, th, -tw, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(180, 72, 95, 0.55)';
        ctx.lineWidth = Math.max(1.5, eyeDist * 0.025);
        ctx.beginPath();
        ctx.moveTo(0, th * 0.12);
        ctx.lineTo(0, th * 0.78);
        ctx.stroke();
        ctx.restore();
      }

      if (layer === 'cat') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce);
        ctx.rotate(roll);
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(dir * fW * 0.16, 0);
          ctx.lineTo(dir * fW * 0.46, -fH * 0.34);
          ctx.lineTo(dir * fW * 0.5, fH * 0.08);
          ctx.closePath();
          ctx.fillStyle = '#25262A';
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(dir * fW * 0.23, 0);
          ctx.lineTo(dir * fW * 0.43, -fH * 0.24);
          ctx.lineTo(dir * fW * 0.44, fH * 0.04);
          ctx.closePath();
          ctx.fillStyle = '#E5A3B2';
          ctx.fill();
        }
        ctx.restore();

        // Nose + delicate whiskers
        ctx.save();
        ctx.translate(nose.x, nose.y);
        ctx.rotate(roll);
        ctx.fillStyle = '#E59CB0';
        ctx.beginPath();
        ctx.moveTo(-eyeDist * 0.13, -eyeDist * 0.05);
        ctx.lineTo(eyeDist * 0.13, -eyeDist * 0.05);
        ctx.quadraticCurveTo(0, eyeDist * 0.14, -eyeDist * 0.13, -eyeDist * 0.05);
        ctx.fill();
        ctx.strokeStyle = 'rgba(240,241,243,0.85)';
        ctx.lineWidth = Math.max(1.4, eyeDist * 0.025);
        for (const dir of [-1, 1]) {
          for (const dy of [-0.08, 0.02, 0.12]) {
            ctx.beginPath();
            ctx.moveTo(dir * eyeDist * 0.28, eyeDist * dy);
            ctx.quadraticCurveTo(
              dir * eyeDist * 0.65,
              eyeDist * (dy - 0.05),
              dir * eyeDist * 0.98,
              eyeDist * (dy + 0.04)
            );
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      if (layer === 'bunny') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce);
        ctx.rotate(roll);
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.translate(dir * fW * 0.24, -fH * 0.02);
          ctx.rotate(dir * (0.14 + Math.sin(timeSeconds * 2 + dir) * 0.04));
          ctx.fillStyle = '#EAE6E1';
          ctx.beginPath();
          ctx.ellipse(0, -fH * 0.34, fW * 0.11, fH * 0.36, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#EBB0BE';
          ctx.beginPath();
          ctx.ellipse(0, -fH * 0.32, fW * 0.06, fH * 0.26, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        // Bunny nose & blush
        ctx.save();
        ctx.translate(nose.x, nose.y);
        ctx.rotate(roll);
        ctx.fillStyle = '#EFA1B3';
        ctx.beginPath();
        ctx.ellipse(0, 0, eyeDist * 0.14, eyeDist * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        for (const cheek of [leftCheek, rightCheek]) {
          ctx.save();
          ctx.fillStyle = 'rgba(240,165,180,0.32)';
          ctx.beginPath();
          ctx.arc(cheek.x, cheek.y, eyeDist * 0.26, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      if (layer === 'bear') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce);
        ctx.rotate(roll);
        for (const dir of [-1, 1]) {
          ctx.fillStyle = '#6E4C35';
          ctx.beginPath();
          ctx.arc(dir * fW * 0.38, -fH * 0.04, fW * 0.18, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#B88D6D';
          ctx.beginPath();
          ctx.arc(dir * fW * 0.38, -fH * 0.03, fW * 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.save();
        ctx.translate(nose.x, nose.y + eyeDist * 0.05);
        ctx.rotate(roll);
        ctx.fillStyle = 'rgba(218,186,158,0.58)';
        ctx.beginPath();
        ctx.ellipse(0, eyeDist * 0.06, eyeDist * 0.36, eyeDist * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2B1F1A';
        ctx.beginPath();
        ctx.ellipse(0, -eyeDist * 0.04, eyeDist * 0.16, eyeDist * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (layer === 'fox') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce);
        ctx.rotate(roll);
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(dir * fW * 0.14, 0);
          ctx.lineTo(dir * fW * 0.48, -fH * 0.42);
          ctx.lineTo(dir * fW * 0.52, fH * 0.05);
          ctx.closePath();
          ctx.fillStyle = '#C96D3B';
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(dir * fW * 0.24, 0);
          ctx.lineTo(dir * fW * 0.45, -fH * 0.3);
          ctx.lineTo(dir * fW * 0.45, fH * 0.02);
          ctx.closePath();
          ctx.fillStyle = '#F3EBE2';
          ctx.fill();
        }
        ctx.restore();
        ctx.save();
        ctx.translate(nose.x, nose.y);
        ctx.rotate(roll);
        ctx.fillStyle = '#1E1A18';
        ctx.beginPath();
        ctx.ellipse(0, 0, eyeDist * 0.16, eyeDist * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (layer === 'mouse') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce);
        ctx.rotate(roll);
        for (const dir of [-1, 1]) {
          ctx.fillStyle = '#8F9298';
          ctx.beginPath();
          ctx.arc(dir * fW * 0.44, -fH * 0.05, fW * 0.24, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#E8B6C2';
          ctx.beginPath();
          ctx.arc(dir * fW * 0.44, -fH * 0.05, fW * 0.15, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.save();
        ctx.translate(nose.x, nose.y);
        ctx.rotate(roll);
        ctx.fillStyle = '#E59CB0';
        ctx.beginPath();
        ctx.arc(0, 0, eyeDist * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (layer === 'tiger') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce);
        ctx.rotate(roll);
        for (const dir of [-1, 1]) {
          ctx.fillStyle = '#D28741';
          ctx.beginPath();
          ctx.arc(dir * fW * 0.4, -fH * 0.03, fW * 0.16, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#251D17';
          ctx.beginPath();
          ctx.arc(dir * fW * 0.4, -fH * 0.02, fW * 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
        // Subtle forehead tiger stripes
        ctx.fillStyle = 'rgba(32,22,16,0.72)';
        for (const offset of [-0.14, 0, 0.14]) {
          ctx.beginPath();
          ctx.moveTo(fW * offset, fH * 0.02);
          ctx.lineTo(fW * (offset - 0.03), fH * 0.14);
          ctx.lineTo(fW * (offset + 0.03), fH * 0.14);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      if (layer === 'glasses' || layer === 'sunglasses') {
        ctx.save();
        ctx.translate(eyeCenter.x, eyeCenter.y - (layer === 'sunglasses' ? bounce * 0.35 : 0));
        ctx.rotate(roll);
        const lensW = eyeDist * 0.46;
        const lensH = eyeDist * 0.3;
        const bridge = eyeDist * 0.16;

        ctx.strokeStyle = layer === 'glasses' ? '#F0F1F3' : '#181A1E';
        ctx.lineWidth = Math.max(2.2, eyeDist * 0.055);
        for (const dir of [-1, 1]) {
          const lx = dir * (bridge / 2 + lensW / 2);
          ctx.beginPath();
          if (layer === 'glasses') {
            ctx.arc(lx, 0, lensW * 0.56, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.06)';
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.roundRect(lx - lensW / 2, -lensH / 2, lensW, lensH, lensH * 0.32);
            ctx.fillStyle = 'rgba(12,14,18,0.88)';
            ctx.fill();
            ctx.stroke();
            // Crisp specular lens glint
            ctx.save();
            ctx.strokeStyle = 'rgba(255,255,255,0.28)';
            ctx.lineWidth = Math.max(1.5, eyeDist * 0.03);
            ctx.beginPath();
            ctx.moveTo(lx - lensW * 0.3, lensH * 0.25);
            ctx.lineTo(lx - lensW * 0.08, -lensH * 0.25);
            ctx.stroke();
            ctx.restore();
          }
        }
        // Nose bridge
        ctx.beginPath();
        ctx.moveTo(-bridge / 2 - 2, -lensH * 0.08);
        ctx.quadraticCurveTo(0, -lensH * 0.22, bridge / 2 + 2, -lensH * 0.08);
        ctx.stroke();
        ctx.restore();
      }

      if (layer === 'flower-crown') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - bounce * 0.5);
        ctx.rotate(roll);
        const count = 7;
        for (let i = 0; i < count; i++) {
          const t = (i / (count - 1)) - 0.5;
          const fx = t * fW * 0.92;
          const fy = t * t * fH * 0.24 - fH * 0.02;
          const r = eyeDist * (0.14 + (1 - Math.abs(t) * 1.4) * 0.06);
          // Botanical leaf base
          ctx.fillStyle = '#5F7462';
          ctx.beginPath();
          ctx.ellipse(fx, fy + r * 0.55, r * 1.1, r * 0.35, t * 0.8, 0, Math.PI * 2);
          ctx.fill();
          // Petals
          const petalColor = i % 2 === 0 ? '#F2ECE8' : '#E7C8CE';
          for (let p = 0; p < 5; p++) {
            const pa = (p * Math.PI * 2) / 5;
            ctx.fillStyle = petalColor;
            ctx.beginPath();
            ctx.arc(fx + Math.cos(pa) * r * 0.5, fy + Math.sin(pa) * r * 0.5, r * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#E6C27A';
          ctx.beginPath();
          ctx.arc(fx, fy, r * 0.32, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (layer === 'royal-crown') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - fH * 0.08 - bounce);
        ctx.rotate(roll);
        const cw = fW * 0.72;
        const ch = fH * 0.26;
        const grad = ctx.createLinearGradient(-cw / 2, -ch, cw / 2, 0);
        grad.addColorStop(0, '#A5ABB4');
        grad.addColorStop(0.5, '#F0F1F3');
        grad.addColorStop(1, '#858B94');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-cw / 2, 0);
        ctx.lineTo(-cw / 2 - cw * 0.06, -ch * 0.78);
        ctx.lineTo(-cw * 0.22, -ch * 0.34);
        ctx.lineTo(0, -ch);
        ctx.lineTo(cw * 0.22, -ch * 0.34);
        ctx.lineTo(cw / 2 + cw * 0.06, -ch * 0.78);
        ctx.lineTo(cw / 2, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      if (layer === 'angel-halo') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - fH * 0.24 - bounce + Math.sin(timeSeconds * 2.2) * 5);
        ctx.rotate(roll);
        ctx.shadowColor = 'rgba(240,241,243,0.9)';
        ctx.shadowBlur = 18;
        ctx.strokeStyle = '#F0F1F3';
        ctx.lineWidth = Math.max(3, eyeDist * 0.075);
        ctx.beginPath();
        ctx.ellipse(0, 0, fW * 0.42, fH * 0.1, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (layer === 'butterflies') {
        const bSize = eyeDist * 0.32;
        drawButterfly(
          ctx,
          forehead.x - fW * 0.42,
          forehead.y + Math.sin(timeSeconds * 2.4) * 8,
          bSize,
          roll - 0.35,
          timeSeconds * 9,
          '#E7E9ED'
        );
        drawButterfly(
          ctx,
          rightCheek.x + eyeDist * 0.2,
          rightCheek.y - eyeDist * 0.1 + Math.cos(timeSeconds * 2.1) * 7,
          bSize * 0.85,
          roll + 0.4,
          timeSeconds * 8 + 1.4,
          '#D8DFE8'
        );
      }

      if (layer === 'editorial-mask') {
        ctx.save();
        ctx.translate(eyeCenter.x, eyeCenter.y);
        ctx.rotate(roll);
        ctx.strokeStyle = 'rgba(240,241,243,0.85)';
        ctx.lineWidth = Math.max(2, eyeDist * 0.045);
        ctx.fillStyle = 'rgba(17,19,23,0.52)';
        ctx.beginPath();
        ctx.moveTo(-fW * 0.46, -eyeDist * 0.12);
        ctx.quadraticCurveTo(0, -eyeDist * 0.56, fW * 0.46, -eyeDist * 0.12);
        ctx.lineTo(fW * 0.36, eyeDist * 0.34);
        ctx.quadraticCurveTo(0, eyeDist * 0.55, -fW * 0.36, eyeDist * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Cut out eyes
        ctx.globalCompositeOperation = 'destination-out';
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(dir * eyeDist * 0.5, 0, eyeDist * 0.24, eyeDist * 0.13, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (layer === 'magic-sparkles') {
        const count = 8;
        for (let i = 0; i < count; i++) {
          const angle = timeSeconds * 0.9 + (i * Math.PI * 2) / count;
          const sx = eyeCenter.x + Math.cos(angle) * fW * 0.58;
          const sy = eyeCenter.y + Math.sin(angle * 1.15) * fH * 0.42;
          const pulse = 0.45 + 0.55 * Math.sin(timeSeconds * 4 + i * 1.7);
          drawFourPointStar(ctx, sx, sy, eyeDist * (0.1 + pulse * 0.09), '#F0F1F3', pulse * amt);
        }
      }

      if (layer === 'smile-hearts' && face.expressions.smile > 0.32 && particles.length < 28) {
        if (Math.random() < 0.32) {
          const origin = Math.random() < 0.5 ? leftCheek : rightCheek;
          particles.push({
            x: origin.x + (Math.random() - 0.5) * eyeDist * 0.25,
            y: origin.y,
            vx: (Math.random() - 0.5) * 1.4,
            vy: -1.8 - Math.random() * 1.6,
            life: 0,
            maxLife: 42 + Math.random() * 20,
            size: eyeDist * (0.2 + Math.random() * 0.14),
            kind: 'heart',
            color: Math.random() < 0.5 ? '#F0F1F3' : '#EB9EB0',
          });
        }
      }

      if (layer === 'blink-stars' && particles.length < 30) {
        if (face.expressions.blinkLeft > 0.55) {
          particles.push({
            x: rawLeftEye.x,
            y: rawLeftEye.y,
            vx: (Math.random() - 0.5) * 2.2,
            vy: -1.5 - Math.random() * 1.8,
            life: 0,
            maxLife: 28,
            size: eyeDist * 0.24,
            kind: 'star',
            color: '#F0F1F3',
          });
        }
        if (face.expressions.blinkRight > 0.55) {
          particles.push({
            x: rawRightEye.x,
            y: rawRightEye.y,
            vx: (Math.random() - 0.5) * 2.2,
            vy: -1.5 - Math.random() * 1.8,
            life: 0,
            maxLife: 28,
            size: eyeDist * 0.24,
            kind: 'star',
            color: '#F0F1F3',
          });
        }
      }

      if (layer === 'heart-glasses') {
        ctx.save();
        ctx.translate(eyeCenter.x, eyeCenter.y - bounce * 0.25);
        ctx.rotate(roll);
        const hSize = eyeDist * 0.42;
        const offset = eyeDist * 0.46;
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.translate(dir * offset, hSize * 0.08);
          ctx.fillStyle = 'rgba(232, 92, 134, 0.36)';
          ctx.strokeStyle = '#FF8EB0';
          ctx.lineWidth = Math.max(2.2, eyeDist * 0.05);
          ctx.beginPath();
          ctx.moveTo(0, hSize * 0.48);
          ctx.bezierCurveTo(-hSize * 0.85, -hSize * 0.15, -hSize * 0.52, -hSize * 0.92, 0, -hSize * 0.36);
          ctx.bezierCurveTo(hSize * 0.52, -hSize * 0.92, hSize * 0.85, -hSize * 0.15, 0, hSize * 0.48);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = Math.max(1.2, eyeDist * 0.024);
          ctx.beginPath();
          ctx.arc(-hSize * 0.24, -hSize * 0.3, hSize * 0.14, Math.PI * 1.1, Math.PI * 1.6);
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = '#FF8EB0';
        ctx.lineWidth = Math.max(2, eyeDist * 0.04);
        ctx.beginPath();
        ctx.moveTo(-offset * 0.38, -hSize * 0.06);
        ctx.quadraticCurveTo(0, -hSize * 0.22, offset * 0.38, -hSize * 0.06);
        ctx.stroke();
        ctx.restore();
      }

      if (layer === 'butterfly-cheeks') {
        const bSize = eyeDist * 0.22;
        drawButterfly(
          ctx,
          leftCheek.x,
          leftCheek.y - eyeDist * 0.06,
          bSize,
          roll - 0.28,
          timeSeconds * 6.5,
          '#E7A8D4'
        );
        drawButterfly(
          ctx,
          rightCheek.x,
          rightCheek.y - eyeDist * 0.06,
          bSize,
          roll + 0.28,
          timeSeconds * 6.5 + 0.9,
          '#9AD4F5'
        );
      }

      if (layer === 'star-freckles') {
        const starPositions = [
          { x: leftCheek.x - eyeDist * 0.08, y: leftCheek.y - eyeDist * 0.1, s: 0.085, c: '#F8E3A0' },
          { x: leftCheek.x + eyeDist * 0.09, y: leftCheek.y - eyeDist * 0.18, s: 0.06, c: '#F0F1F3' },
          { x: leftCheek.x + eyeDist * 0.02, y: leftCheek.y - eyeDist * 0.02, s: 0.052, c: '#FFD7E8' },
          { x: nose.x - eyeDist * 0.07, y: nose.y - eyeDist * 0.12, s: 0.05, c: '#F8E3A0' },
          { x: nose.x + eyeDist * 0.08, y: nose.y - eyeDist * 0.06, s: 0.048, c: '#F0F1F3' },
          { x: rightCheek.x + eyeDist * 0.08, y: rightCheek.y - eyeDist * 0.1, s: 0.085, c: '#F8E3A0' },
          { x: rightCheek.x - eyeDist * 0.09, y: rightCheek.y - eyeDist * 0.18, s: 0.06, c: '#F0F1F3' },
          { x: rightCheek.x - eyeDist * 0.02, y: rightCheek.y - eyeDist * 0.02, s: 0.052, c: '#FFD7E8' },
        ];
        starPositions.forEach((sp, i) => {
          const twinkle = 0.65 + 0.35 * Math.sin(timeSeconds * 3.2 + i * 1.4);
          drawFourPointStar(ctx, sp.x, sp.y, eyeDist * sp.s * (0.9 + twinkle * 0.2), sp.c, twinkle * amt);
        });
      }

      if (layer === 'rose-blush') {
        const blushR = eyeDist * 0.38;
        for (const pt of [leftCheek, rightCheek]) {
          const g = ctx.createRadialGradient(pt.x, pt.y - eyeDist * 0.04, 0, pt.x, pt.y - eyeDist * 0.04, blushR);
          g.addColorStop(0, `rgba(232, 108, 128, ${0.42 * amt})`);
          g.addColorStop(0.55, `rgba(238, 134, 148, ${0.18 * amt})`);
          g.addColorStop(1, 'rgba(238, 134, 148, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y - eyeDist * 0.04, blushR, 0, Math.PI * 2);
          ctx.fill();
        }
        const ng = ctx.createRadialGradient(nose.x, nose.y, 0, nose.x, nose.y, eyeDist * 0.2);
        ng.addColorStop(0, `rgba(234, 118, 136, ${0.26 * amt})`);
        ng.addColorStop(1, 'rgba(234, 118, 136, 0)');
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(nose.x, nose.y, eyeDist * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (layer === 'lip-color') {
        const lCorner = lm[61] ? p(lm[61]) : { x: mouthCenter.x - eyeDist * 0.28, y: mouthCenter.y };
        const rCorner = lm[291] ? p(lm[291]) : { x: mouthCenter.x + eyeDist * 0.28, y: mouthCenter.y };
        const upperMid = lm[0] ? p(lm[0]) : { x: mouthCenter.x, y: mouthCenter.y - eyeDist * 0.1 };
        const lowerMid = lm[17] ? p(lm[17]) : { x: mouthCenter.x, y: mouthCenter.y + eyeDist * 0.12 };
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `rgba(196, 62, 92, ${0.58 * amt})`;
        ctx.beginPath();
        ctx.moveTo(lCorner.x, lCorner.y);
        ctx.quadraticCurveTo(upperMid.x, upperMid.y - eyeDist * 0.04, rCorner.x, rCorner.y);
        ctx.quadraticCurveTo(lowerMid.x, lowerMid.y + eyeDist * 0.03, lCorner.x, lCorner.y);
        ctx.closePath();
        ctx.fill();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(255, 224, 232, ${0.26 * amt})`;
        ctx.beginPath();
        ctx.ellipse(mouthCenter.x, (mouthCenter.y + lowerMid.y) / 2, eyeDist * 0.16, eyeDist * 0.035, roll, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (layer === 'winged-eyeliner') {
        ctx.save();
        ctx.strokeStyle = `rgba(18, 16, 20, ${0.9 * amt})`;
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2, eyeDist * 0.048);
        const drawWing = (outer: { x: number; y: number }, inner: { x: number; y: number }, dir: number) => {
          const midX = (outer.x + inner.x) / 2;
          const midY = (outer.y + inner.y) / 2 - eyeDist * 0.06;
          ctx.beginPath();
          ctx.moveTo(inner.x, inner.y - eyeDist * 0.02);
          ctx.quadraticCurveTo(midX, midY, outer.x, outer.y - eyeDist * 0.02);
          ctx.lineTo(outer.x + dir * eyeDist * 0.16, outer.y - eyeDist * 0.11);
          ctx.stroke();
        };
        const leftOuter = rawLeftEye.x < rawRightEye.x ? rawLeftEye : rawRightEye;
        const rightOuter = rawLeftEye.x < rawRightEye.x ? rawRightEye : rawLeftEye;
        const leftInner = lm[133] ? p(lm[133]) : { x: eyeCenter.x - eyeDist * 0.16, y: eyeCenter.y };
        const rightInner = lm[362] ? p(lm[362]) : { x: eyeCenter.x + eyeDist * 0.16, y: eyeCenter.y };
        drawWing(leftOuter, leftInner, -1);
        drawWing(rightOuter, rightInner, 1);
        ctx.restore();
      }

      if (layer === 'crystal-tiara') {
        ctx.save();
        ctx.translate(forehead.x, forehead.y - fH * 0.08 - bounce);
        ctx.rotate(roll);
        const tw = fW * 0.68;
        const th = fH * 0.24;
        ctx.strokeStyle = 'rgba(220, 238, 255, 0.92)';
        ctx.lineWidth = Math.max(2, eyeDist * 0.036);
        ctx.beginPath();
        ctx.moveTo(-tw / 2, 0);
        ctx.quadraticCurveTo(0, -th * 0.55, tw / 2, 0);
        ctx.stroke();
        const peaks = [
          { x: -tw * 0.34, h: th * 0.48 },
          { x: -tw * 0.17, h: th * 0.72 },
          { x: 0, h: th * 1.05 },
          { x: tw * 0.17, h: th * 0.72 },
          { x: tw * 0.34, h: th * 0.48 },
        ];
        for (const pk of peaks) {
          ctx.fillStyle = 'rgba(235, 246, 255, 0.85)';
          ctx.beginPath();
          ctx.moveTo(pk.x, -pk.h);
          ctx.lineTo(pk.x + eyeDist * 0.08, -pk.h * 0.48);
          ctx.lineTo(pk.x, 0);
          ctx.lineTo(pk.x - eyeDist * 0.08, -pk.h * 0.48);
          ctx.closePath();
          ctx.fill();
        }
        drawFourPointStar(ctx, 0, -th * 1.08, eyeDist * 0.14, '#FFFFFF', 0.95 * amt);
        ctx.restore();
      }

      if (layer === 'floating-hearts') {
        const count = 6;
        for (let i = 0; i < count; i++) {
          const angle = timeSeconds * 0.75 + (i * Math.PI * 2) / count;
          const hx = eyeCenter.x + Math.cos(angle) * fW * 0.64;
          const hy = forehead.y + Math.sin(angle * 1.2) * fH * 0.28 - eyeDist * 0.2;
          const pulse = 0.72 + 0.28 * Math.sin(timeSeconds * 3 + i * 1.3);
          const color = i % 2 === 0 ? '#FF80AB' : '#FFD1DC';
          drawHeart(ctx, hx, hy, eyeDist * 0.2 * pulse, color, 0.86 * amt);
        }
      }

      if (layer === 'cyber-visor') {
        ctx.save();
        ctx.translate(eyeCenter.x, eyeCenter.y - bounce * 0.2);
        ctx.rotate(roll);
        const vw = fW * 0.92;
        const vh = eyeDist * 0.42;
        const grad = ctx.createLinearGradient(-vw / 2, -vh / 2, vw / 2, vh / 2);
        grad.addColorStop(0, 'rgba(0, 229, 255, 0.56)');
        grad.addColorStop(0.5, 'rgba(138, 79, 255, 0.48)');
        grad.addColorStop(1, 'rgba(255, 64, 180, 0.56)');
        ctx.fillStyle = grad;
        ctx.strokeStyle = 'rgba(170, 245, 255, 0.95)';
        ctx.lineWidth = Math.max(2, eyeDist * 0.042);
        ctx.beginPath();
        ctx.moveTo(-vw / 2, -vh * 0.46);
        ctx.lineTo(vw / 2, -vh * 0.46);
        ctx.lineTo(vw * 0.44, vh * 0.34);
        ctx.lineTo(vw * 0.14, vh * 0.46);
        ctx.lineTo(0, vh * 0.12);
        ctx.lineTo(-vw * 0.14, vh * 0.46);
        ctx.lineTo(-vw * 0.44, vh * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Horizontal neon reflection stripe
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = Math.max(1.2, eyeDist * 0.025);
        ctx.beginPath();
        ctx.moveTo(-vw * 0.42, -vh * 0.2);
        ctx.lineTo(vw * 0.36, -vh * 0.2);
        ctx.stroke();
        ctx.restore();
      }

      if (layer === 'graphic-face-paint') {
        ctx.save();
        ctx.strokeStyle = `rgba(240, 241, 243, ${0.9 * amt})`;
        ctx.fillStyle = `rgba(240, 241, 243, ${0.85 * amt})`;
        ctx.lineWidth = Math.max(2, eyeDist * 0.045);
        for (const dir of [-1, 1]) {
          const cx = dir < 0 ? leftCheek.x : rightCheek.x;
          const cy = (dir < 0 ? leftCheek.y : rightCheek.y) - eyeDist * 0.04;
          ctx.beginPath();
          ctx.moveTo(cx - dir * eyeDist * 0.16, cy - eyeDist * 0.06);
          ctx.lineTo(cx + dir * eyeDist * 0.22, cy - eyeDist * 0.12);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx - dir * eyeDist * 0.12, cy + eyeDist * 0.06);
          ctx.lineTo(cx + dir * eyeDist * 0.18, cy + eyeDist * 0.01);
          ctx.stroke();
        }
        // Crescent on forehead
        ctx.translate(forehead.x, forehead.y + fH * 0.12);
        ctx.rotate(roll);
        ctx.beginPath();
        ctx.arc(0, 0, eyeDist * 0.14, 0.2 * Math.PI, 1.8 * Math.PI);
        ctx.arc(eyeDist * 0.05, 0, eyeDist * 0.11, 1.75 * Math.PI, 0.25 * Math.PI, true);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (layer === 'fantasy-fairy') {
        ctx.save();
        const flap = 0.85 + Math.sin(timeSeconds * 4.5) * 0.15;
        for (const dir of [-1, 1]) {
          const wx = dir < 0 ? leftTemple.x : rightTemple.x;
          const wy = eyeCenter.y;
          ctx.save();
          ctx.translate(wx, wy);
          ctx.rotate(roll + dir * 0.2);
          ctx.scale(dir * flap, 1);
          const wingGrad = ctx.createLinearGradient(0, -fH * 0.2, fW * 0.52, fH * 0.35);
          wingGrad.addColorStop(0, 'rgba(205, 240, 255, 0.62)');
          wingGrad.addColorStop(0.55, 'rgba(232, 195, 255, 0.42)');
          wingGrad.addColorStop(1, 'rgba(255, 224, 240, 0.15)');
          ctx.fillStyle = wingGrad;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.lineWidth = Math.max(1.5, eyeDist * 0.025);
          ctx.beginPath();
          ctx.ellipse(fW * 0.24, -fH * 0.16, fW * 0.28, fH * 0.15, -0.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(fW * 0.18, fH * 0.08, fW * 0.2, fH * 0.11, 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        drawFourPointStar(ctx, forehead.x - fW * 0.28, forehead.y + fH * 0.08, eyeDist * 0.11, '#FFFFFF', 0.9 * amt);
        drawFourPointStar(ctx, forehead.x + fW * 0.3, forehead.y - fH * 0.04, eyeDist * 0.09, '#F3E5FF', 0.85 * amt);
        ctx.restore();
      }

      // === PHASE 63844: 16 LANDMARK-MASKED BEAUTY / MAKEUP / SKIN LAYERS ===
      const drawCheekBlush = (r: number, g: number, b: number, alpha: number, acrossNose = false, radiusMul = 0.4) => {
        const blushR = eyeDist * radiusMul;
        for (const pt of [leftCheek, rightCheek]) {
          const gr = ctx.createRadialGradient(pt.x, pt.y - eyeDist * 0.04, 0, pt.x, pt.y - eyeDist * 0.04, blushR);
          gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * amt})`);
          gr.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${alpha * 0.4 * amt})`);
          gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y - eyeDist * 0.04, blushR, 0, Math.PI * 2);
          ctx.fill();
        }
        if (acrossNose) {
          const ng = ctx.createRadialGradient(nose.x, nose.y - eyeDist * 0.04, 0, nose.x, nose.y - eyeDist * 0.04, eyeDist * 0.28);
          ng.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * 0.65 * amt})`);
          ng.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.arc(nose.x, nose.y - eyeDist * 0.04, eyeDist * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const drawLipColor = (r: number, g: number, b: number, alpha: number, gloss = 0.22) => {
        const lCorner = lm[61] ? p(lm[61]) : { x: mouthCenter.x - eyeDist * 0.28, y: mouthCenter.y };
        const rCorner = lm[291] ? p(lm[291]) : { x: mouthCenter.x + eyeDist * 0.28, y: mouthCenter.y };
        const upperMid = lm[0] ? p(lm[0]) : { x: mouthCenter.x, y: mouthCenter.y - eyeDist * 0.1 };
        const lowerMid = lm[17] ? p(lm[17]) : { x: mouthCenter.x, y: mouthCenter.y + eyeDist * 0.12 };
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha * amt})`;
        ctx.beginPath();
        ctx.moveTo(lCorner.x, lCorner.y);
        ctx.quadraticCurveTo(upperMid.x, upperMid.y - eyeDist * 0.045, rCorner.x, rCorner.y);
        ctx.quadraticCurveTo(lowerMid.x, lowerMid.y + eyeDist * 0.035, lCorner.x, lCorner.y);
        ctx.closePath();
        ctx.fill();
        if (gloss > 0.02) {
          ctx.globalCompositeOperation = 'screen';
          ctx.fillStyle = `rgba(255, 240, 245, ${gloss * amt})`;
          ctx.beginPath();
          ctx.ellipse(mouthCenter.x, (mouthCenter.y + lowerMid.y) / 2, eyeDist * 0.17, eyeDist * 0.038, roll, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(mouthCenter.x - eyeDist * 0.05, upperMid.y + eyeDist * 0.01, eyeDist * 0.06, eyeDist * 0.016, roll, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      };

      const drawHighlight = (alpha: number, warm = false) => {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const rgb = warm ? '255, 244, 218' : '255, 250, 246';
        const spots = [
          { x: leftCheek.x, y: leftCheek.y - eyeDist * 0.16, r: eyeDist * 0.24 },
          { x: rightCheek.x, y: rightCheek.y - eyeDist * 0.16, r: eyeDist * 0.24 },
          { x: nose.x, y: nose.y - eyeDist * 0.26, r: eyeDist * 0.14 },
          { x: nose.x, y: nose.y - eyeDist * 0.02, r: eyeDist * 0.1 },
          { x: forehead.x, y: forehead.y + fH * 0.1, r: eyeDist * 0.34 },
        ];
        for (const sp of spots) {
          const gr = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, sp.r);
          gr.addColorStop(0, `rgba(${rgb}, ${alpha * amt})`);
          gr.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      };

      const drawEyeshadow = (r: number, g: number, b: number, alpha: number, shimmer = false) => {
        ctx.save();
        for (const eyePt of [rawLeftEye, rawRightEye]) {
          const ew = eyeDist * 0.34;
          const ey = eyePt.y - eyeDist * 0.09;
          const gr = ctx.createRadialGradient(eyePt.x, ey, 0, eyePt.x, ey, ew);
          gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * amt})`);
          gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.ellipse(eyePt.x, ey, ew, eyeDist * 0.16, roll, 0, Math.PI * 2);
          ctx.fill();
          if (shimmer) {
            ctx.globalCompositeOperation = 'screen';
            const sg = ctx.createRadialGradient(eyePt.x, ey + eyeDist * 0.02, 0, eyePt.x, ey + eyeDist * 0.02, eyeDist * 0.14);
            sg.addColorStop(0, `rgba(255, 248, 224, ${0.52 * amt})`);
            sg.addColorStop(1, 'rgba(255,248,224,0)');
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.arc(eyePt.x, ey + eyeDist * 0.02, eyeDist * 0.14, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
          }
        }
        ctx.restore();
      };

      if (layer === 'glass-skin-glow') {
        drawHighlight(0.36, false);
        drawCheekBlush(244, 178, 178, 0.16, false, 0.36);
      } else if (layer === 'soft-dewy-makeup') {
        drawHighlight(0.28, true);
        drawCheekBlush(236, 134, 132, 0.28, false, 0.38);
        drawLipColor(214, 110, 118, 0.42, 0.36);
      } else if (layer === 'natural-peach-blush') {
        drawCheekBlush(242, 148, 112, 0.38, true, 0.42);
      } else if (layer === 'rose-pink-blush') {
        drawCheekBlush(236, 116, 146, 0.4, false, 0.4);
      } else if (layer === 'berry-blush') {
        drawCheekBlush(168, 56, 98, 0.38, true, 0.42);
      } else if (layer === 'soft-glam-makeup') {
        drawEyeshadow(138, 92, 68, 0.45, true);
        drawHighlight(0.3, true);
        drawCheekBlush(212, 122, 112, 0.3, false, 0.38);
        drawLipColor(178, 86, 88, 0.5, 0.24);
      } else if (layer === 'korean-natural-makeup') {
        drawCheekBlush(246, 146, 140, 0.32, true, 0.36);
        drawHighlight(0.22, false);
        drawLipColor(226, 92, 108, 0.44, 0.32);
      } else if (layer === 'elegant-winged-eyeliner') {
        ctx.save();
        ctx.strokeStyle = `rgba(14, 14, 18, ${0.92 * amt})`;
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(1.8, eyeDist * 0.042);
        const lOuter = rawLeftEye.x < rawRightEye.x ? rawLeftEye : rawRightEye;
        const rOuter = rawLeftEye.x < rawRightEye.x ? rawRightEye : rawLeftEye;
        const lInner = lm[133] ? p(lm[133]) : { x: eyeCenter.x - eyeDist * 0.16, y: eyeCenter.y };
        const rInner = lm[362] ? p(lm[362]) : { x: eyeCenter.x + eyeDist * 0.16, y: eyeCenter.y };
        for (const [outer, inner, dir] of [[lOuter, lInner, -1], [rOuter, rInner, 1]] as const) {
          ctx.beginPath();
          ctx.moveTo(inner.x, inner.y - eyeDist * 0.02);
          ctx.quadraticCurveTo((outer.x + inner.x) / 2, (outer.y + inner.y) / 2 - eyeDist * 0.06, outer.x, outer.y - eyeDist * 0.02);
          ctx.lineTo(outer.x + dir * eyeDist * 0.19, outer.y - eyeDist * 0.12);
          ctx.stroke();
        }
        ctx.restore();
      } else if (layer === 'smoky-eye-makeup') {
        drawEyeshadow(38, 34, 44, 0.62, false);
        drawLipColor(156, 88, 92, 0.32, 0.14);
      } else if (layer === 'metallic-eye-makeup') {
        drawEyeshadow(162, 138, 108, 0.42, true);
        drawHighlight(0.28, true);
      } else if (layer === 'natural-lip-tint') {
        drawLipColor(218, 106, 118, 0.36, 0.18);
      } else if (layer === 'glossy-lip-effect') {
        drawLipColor(208, 86, 108, 0.42, 0.62);
      } else if (layer === 'cherry-lip-color') {
        drawLipColor(178, 22, 48, 0.64, 0.34);
      } else if (layer === 'pearl-highlight') {
        drawHighlight(0.46, false);
      } else if (layer === 'star-freckle-makeup') {
        ctx.save();
        ctx.fillStyle = `rgba(148, 96, 68, ${0.42 * amt})`;
        const frecklePts = [
          [-0.22, 0.1], [-0.14, 0.14], [-0.08, 0.08], [0.09, 0.12], [0.16, 0.08], [0.24, 0.14],
          [-0.18, 0.2], [0.18, 0.19], [-0.02, 0.1], [0.03, 0.13],
        ];
        for (const [fx, fy] of frecklePts) {
          ctx.beginPath();
          ctx.arc(nose.x + fx * eyeDist * 2.1, nose.y + (fy - 0.12) * eyeDist * 1.4, Math.max(1.2, eyeDist * 0.022), 0, Math.PI * 2);
          ctx.fill();
        }
        drawFourPointStar(ctx, leftCheek.x - eyeDist * 0.06, leftCheek.y - eyeDist * 0.08, eyeDist * 0.075, '#FFE9A8', 0.85 * amt);
        drawFourPointStar(ctx, rightCheek.x + eyeDist * 0.06, rightCheek.y - eyeDist * 0.08, eyeDist * 0.075, '#FFE9A8', 0.85 * amt);
        ctx.restore();
      } else if (layer === 'soft-sun-kissed-makeup') {
        drawCheekBlush(218, 120, 82, 0.36, true, 0.48);
        drawHighlight(0.24, true);
        drawLipColor(198, 108, 92, 0.32, 0.22);
      }

      ctx.restore();
    }
  }

  // Update & draw active expression particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life += 1;
    const alpha = 1 - p.life / p.maxLife;
    if (alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }
    if (p.kind === 'heart') {
      drawHeart(ctx, p.x, p.y, p.size, p.color, alpha);
    } else {
      drawFourPointStar(ctx, p.x, p.y, p.size, p.color, alpha);
    }
  }
}
