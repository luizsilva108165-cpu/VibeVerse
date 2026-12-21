import * as THREE from 'three';

export interface EstimatedSceneLighting {
  /** Normalized overall luminance 0..1 */
  brightness: number;
  /** -1 cool blue .. +1 warm amber */
  temperature: number;
  /** Estimated horizontal light direction -1 left .. +1 right */
  directionX: number;
  /** Estimated vertical light direction -1 bottom .. +1 top */
  directionY: number;
}

const DEFAULT_LIGHTING: EstimatedSceneLighting = {
  brightness: 0.65,
  temperature: 0.12,
  directionX: 0.25,
  directionY: 0.65,
};

/**
 * Estimates ambient brightness, color temperature, and dominant light quadrant
 * directly from a live camera canvas without external assets or network calls.
 */
export function estimateLightingFromCanvas(
  ctx: CanvasRenderingContext2D | null,
  width: number,
  height: number
): EstimatedSceneLighting {
  if (!ctx || width < 16 || height < 16) return DEFAULT_LIGHTING;
  try {
    const sampleSize = 12;
    const stepX = Math.max(1, Math.floor(width / sampleSize));
    const stepY = Math.max(1, Math.floor(height / sampleSize));
    const img = ctx.getImageData(0, 0, width, height);
    const d = img.data;

    let sumLuma = 0;
    let sumR = 0;
    let sumB = 0;
    let leftLuma = 0;
    let rightLuma = 0;
    let topLuma = 0;
    let botLuma = 0;
    let count = 0;

    for (let y = Math.floor(stepY / 2); y < height; y += stepY) {
      for (let x = Math.floor(stepX / 2); x < width; x += stepX) {
        const i = (y * width + x) * 4;
        const r = d[i] / 255;
        const g = d[i + 1] / 255;
        const b = d[i + 2] / 255;
        const luma = r * 0.299 + g * 0.587 + b * 0.114;
        sumLuma += luma;
        sumR += r;
        sumB += b;
        if (x < width / 2) leftLuma += luma;
        else rightLuma += luma;
        if (y < height / 2) topLuma += luma;
        else botLuma += luma;
        count += 1;
      }
    }

    if (count === 0) return DEFAULT_LIGHTING;
    const avgLuma = sumLuma / count;
    const temp = Math.max(-1, Math.min(1, ((sumR - sumB) / count) * 3.2));
    const dirX = Math.max(-1, Math.min(1, ((rightLuma - leftLuma) / Math.max(0.01, sumLuma)) * 2.5));
    const dirY = Math.max(-1, Math.min(1, ((topLuma - botLuma) / Math.max(0.01, sumLuma)) * 2.5));

    return {
      brightness: Math.max(0.25, Math.min(1, avgLuma * 1.15)),
      temperature: temp,
      directionX: dirX,
      directionY: dirY,
    };
  } catch {
    return DEFAULT_LIGHTING;
  }
}

export interface StudioLightRig {
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  updateFromEstimate(estimate: EstimatedSceneLighting): void;
}

const _warm = new THREE.Color(0xfff1dc);
const _cool = new THREE.Color(0xdbeeff);
const _neutral = new THREE.Color(0xffffff);

export function createAdaptiveStudioLightRig(scene: THREE.Scene): StudioLightRig {
  // Warm/cool contrast studio 3-point rig
  const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.2);
  keyLight.position.set(2.4, 3.2, 4.0);
  scene.add(keyLight);

  const hemiLight = new THREE.HemisphereLight(0xd9e8ff, 0x3b3532, 1.15);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xc2ddff, 1.35);
  rimLight.position.set(-2.6, 1.8, -3.5);
  scene.add(rimLight);

  const updateFromEstimate = (est: EstimatedSceneLighting) => {
    const t = est.temperature;
    if (t >= 0) {
      keyLight.color.copy(_neutral).lerp(_warm, Math.min(1, t));
    } else {
      keyLight.color.copy(_neutral).lerp(_cool, Math.min(1, -t));
    }
    keyLight.intensity = 1.45 + est.brightness * 1.35;
    keyLight.position.set(
      est.directionX * 3.8 + 0.6,
      1.6 + est.directionY * 2.4,
      3.8
    );
    hemiLight.intensity = 0.78 + est.brightness * 0.65;
    rimLight.intensity = 0.9 + est.brightness * 0.75;
  };

  return { keyLight, hemiLight, rimLight, updateFromEstimate };
}
