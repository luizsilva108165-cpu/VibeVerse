import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TrackedFace } from '../../../types/ar';
import { ARMaterialLibrary } from './materialLibrary';
import {
  buildThreeDAccessory,
  type BuiltAccessory,
  type ThreeDModelId,
} from './accessoryGeometryFactory';
import {
  createAdaptiveStudioLightRig,
  estimateLightingFromCanvas,
  type StudioLightRig,
} from './sceneLighting';

export interface SourceCropMapping {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  srcW: number;
  srcH: number;
}

export interface PersonalizedARAnchorOffsets {
  /** Multiplier applied to derived eye-distance accessory scale (e.g. 0.85..1.18) */
  scaleMultiplier?: number;
  /** Vertical offset in eye-distance units */
  yOffset?: number;
  /** Forward/back depth offset in eye-distance units */
  zOffset?: number;
  /** Eyewear bridge height adjustment in eye-distance units */
  eyewearOffsetY?: number;
  /** Headwear crown offset in eye-distance units */
  headwearOffsetY?: number;
}

export interface ComputedFaceTransform {
  xPx: number;
  yPx: number;
  scalePx: number;
  quaternion: THREE.Quaternion;
  hasMatrixPose: boolean;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function mapLandmarkToCanvas(
  lmX: number,
  lmY: number,
  width: number,
  height: number,
  mirrored: boolean,
  crop?: SourceCropMapping
): { x: number; y: number } {
  let u = lmX;
  let v = lmY;
  if (crop && crop.srcW > 0 && crop.srcH > 0) {
    u = (lmX * crop.srcW - crop.sx) / Math.max(1, crop.sw);
    v = (lmY * crop.srcH - crop.sy) / Math.max(1, crop.sh);
  }
  if (mirrored) u = 1 - u;
  return { x: u * width, y: v * height };
}

/**
 * Pure math helper used both by ThreeAROverlayRenderer and Node unit tests
 * to verify alignment, mirroring, scale, and 4x4 matrix pose conversion.
 */
export function computeFaceTransformFromLandmarks(
  face: TrackedFace,
  width: number,
  height: number,
  mirrored: boolean,
  crop?: SourceCropMapping,
  calibration?: PersonalizedARAnchorOffsets,
  modelKind: 'eyewear' | 'headwear' | 'jewelry' = 'eyewear'
): ComputedFaceTransform | null {
  const lm = face.landmarks;
  if (!lm || lm.length < 264) return null;

  const leftEyeOuter = mapLandmarkToCanvas(lm[33].x, lm[33].y, width, height, mirrored, crop);
  const rightEyeOuter = mapLandmarkToCanvas(lm[263].x, lm[263].y, width, height, mirrored, crop);
  const noseBridge = mapLandmarkToCanvas(lm[168].x, lm[168].y, width, height, mirrored, crop);

  // Anchor smoothly at midpoint between outer eye corners blended with nasal bridge (168)
  const midEyeX = (leftEyeOuter.x + rightEyeOuter.x) * 0.5;
  const midEyeY = (leftEyeOuter.y + rightEyeOuter.y) * 0.5;
  const anchorX = midEyeX * 0.55 + noseBridge.x * 0.45;
  const anchorY = midEyeY * 0.55 + noseBridge.y * 0.45;

  const dx = rightEyeOuter.x - leftEyeOuter.x;
  const dy = rightEyeOuter.y - leftEyeOuter.y;
  const outerEyeDist = Math.hypot(dx, dy);
  if (!Number.isFinite(outerEyeDist) || outerEyeDist < 6) return null;

  // Normalize so unit=1.0 corresponds roughly to ~62% of outer-eye span (IPD scale)
  const baseScale = outerEyeDist * 0.62 * (calibration?.scaleMultiplier ?? 1);

  const yawRaw = face.pose.yaw;
  const pitchRaw = face.pose.pitch;
  const rollRaw = face.pose.roll;

  const hasMatrixPose =
    Array.isArray(face.transformationMatrix) && face.transformationMatrix.length === 16;

  const q = new THREE.Quaternion();
  if (hasMatrixPose && face.transformationMatrix) {
    _mat4.fromArray(face.transformationMatrix);
    _mat4.decompose(_pos, _quat, _scl);
    _euler.setFromQuaternion(_quat, 'YXZ');
    // Mirror flip on yaw/roll when front camera preview is horizontally mirrored
    q.setFromEuler(
      _euler.set(
        Math.max(-0.9, Math.min(0.9, _euler.x)),
        mirrored ? -_euler.y : _euler.y,
        mirrored ? -_euler.z : _euler.z,
        'YXZ'
      )
    );
  } else {
    q.setFromEuler(
      _euler.set(
        Math.max(-0.85, Math.min(0.85, pitchRaw * 0.95)),
        (mirrored ? -yawRaw : yawRaw) * 1.1,
        mirrored ? -rollRaw : rollRaw,
        'YXZ'
      )
    );
  }

  let extraY = calibration?.yOffset ?? 0;
  if (modelKind === 'eyewear') extraY += calibration?.eyewearOffsetY ?? 0;
  if (modelKind === 'headwear') extraY += calibration?.headwearOffsetY ?? 0;

  return {
    xPx: anchorX,
    yPx: anchorY - extraY * baseScale,
    scalePx: baseScale,
    quaternion: q,
    hasMatrixPose,
  };
}

function inferModelKind(modelId: ThreeDModelId): 'eyewear' | 'headwear' | 'jewelry' {
  if (
    modelId.includes('acetate') ||
    modelId.includes('transparent') ||
    modelId.includes('gold-wire') ||
    modelId.includes('rimless') ||
    modelId.includes('cat-eye') ||
    modelId.includes('aviator') ||
    modelId.includes('vintage') ||
    modelId.includes('oversized') ||
    modelId.includes('futuristic') ||
    modelId.includes('visor')
  ) {
    return 'eyewear';
  }
  if (
    modelId.includes('earrings') ||
    modelId.includes('ring') ||
    modelId.includes('jewelry')
  ) {
    return 'jewelry';
  }
  return 'headwear';
}

export class ThreeAROverlayRenderer {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private materials: ARMaterialLibrary | null = null;
  private lightRig: StudioLightRig | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private modelCache = new Map<ThreeDModelId, BuiltAccessory>();
  private activeSlot: THREE.Group;
  private isSoftwareGl = false;
  private contextLost = false;
  private initialized = false;
  private lastLightingSampleMs = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.camera.position.set(0, 0, 5.5);
    this.activeSlot = new THREE.Group();
    this.scene.add(this.activeSlot);
  }

  public init(): boolean {
    if (this.initialized) return !this.contextLost && this.renderer !== null;
    this.initialized = true;
    try {
      const probeGl =
        this.canvas.getContext('webgl2', { alpha: true }) ||
        this.canvas.getContext('webgl', { alpha: true });
      if (!probeGl) return false;

      const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
      const rendererName = ext ? String(probeGl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: !this.isSoftwareGl,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.contextLost = true;
      });
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.contextLost = false;
      });

      this.materials = new ARMaterialLibrary(this.isSoftwareGl);
      this.lightRig = createAdaptiveStudioLightRig(this.scene);

      // Procedural studio IBL reflections (zero external HDR assets required)
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      this.pmrem.compileEquirectangularShader();
      this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      return true;
    } catch {
      this.renderer = null;
      return false;
    }
  }

  public isAvailable(): boolean {
    return this.init();
  }

  private getOrBuild(modelId: ThreeDModelId): BuiltAccessory | null {
    if (!this.materials) return null;
    const cached = this.modelCache.get(modelId);
    if (cached) return cached;
    const built = buildThreeDAccessory(modelId, this.materials);
    this.modelCache.set(modelId, built);
    return built;
  }

  /**
   * Renders a real 3D PBR accessory over every tracked face and composites
   * directly onto the target 2D canvas (shared by live preview, photo capture & video).
   */
  public compositeOntoCanvas(
    targetCtx: CanvasRenderingContext2D,
    width: number,
    height: number,
    faces: TrackedFace[],
    modelId: ThreeDModelId,
    options: {
      intensity?: number; // 0..1
      mirrored?: boolean;
      timeSeconds?: number;
      sourceCrop?: SourceCropMapping;
      calibration?: PersonalizedARAnchorOffsets;
    } = {}
  ): boolean {
    if (!faces.length || width < 8 || height < 8) return false;
    if (!this.init() || !this.renderer || !this.lightRig || this.contextLost) return false;

    const built = this.getOrBuild(modelId);
    if (!built) return false;

    const renderW = this.isSoftwareGl ? Math.min(width, 480) : Math.min(width, 960);
    const renderH = Math.max(1, Math.round((renderW / width) * height));
    if (this.canvas.width !== renderW || this.canvas.height !== renderH) {
      this.renderer.setSize(renderW, renderH, false);
      this.camera.aspect = renderW / renderH;
      this.camera.updateProjectionMatrix();
    }

    // Throttle scene lighting estimation to ~8 Hz for zero frame overhead
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastLightingSampleMs > 125) {
      this.lastLightingSampleMs = now;
      const estimate = estimateLightingFromCanvas(targetCtx, Math.min(width, 160), Math.min(height, 160));
      this.lightRig.updateFromEstimate(estimate);
    }

    const fovRad = (this.camera.fov * Math.PI) / 180;
    const frustumH = 2 * Math.tan(fovRad / 2) * this.camera.position.z;
    const frustumW = frustumH * this.camera.aspect;

    const mirrored = options.mirrored ?? false;
    const kind = inferModelKind(modelId);
    const t = options.timeSeconds ?? 0;

    // Attach current model & head occluder
    this.activeSlot.clear();
    this.activeSlot.add(built.occluder);
    this.activeSlot.add(built.group);
    if (built.animate) built.animate(t);

    this.renderer.clear();

    const maxFaces = Math.min(faces.length, 3);
    for (let i = 0; i < maxFaces; i++) {
      const tr = computeFaceTransformFromLandmarks(
        faces[i],
        width,
        height,
        mirrored,
        options.sourceCrop,
        options.calibration,
        kind
      );
      if (!tr) continue;

      const ndcX = (tr.xPx / width) * 2 - 1;
      const ndcY = 1 - (tr.yPx / height) * 2;
      const worldX = ndcX * (frustumW / 2);
      const worldY = ndcY * (frustumH / 2);
      const worldScale = (tr.scalePx / height) * frustumH;

      this.activeSlot.position.set(
        worldX,
        worldY,
        (options.calibration?.zOffset ?? 0) * worldScale
      );
      this.activeSlot.quaternion.copy(tr.quaternion);
      this.activeSlot.scale.setScalar(worldScale);
      this.renderer.render(this.scene, this.camera);

      targetCtx.save();
      targetCtx.globalAlpha = Math.max(0.25, Math.min(1, options.intensity ?? 1));
      targetCtx.drawImage(this.canvas, 0, 0, width, height);
      targetCtx.restore();
    }

    return true;
  }

  public dispose(): void {
    this.modelCache.forEach((b) => {
      b.group.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
        }
      });
      b.occluder.geometry.dispose();
    });
    this.modelCache.clear();
    this.materials?.dispose();
    this.envRT?.dispose();
    this.pmrem?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.initialized = false;
  }
}
