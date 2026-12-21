import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type {
  AREngineStatus,
  ARProvider,
  ARProviderInfo,
  ARTrackingDiagnostics,
  FaceExpressionState,
  FacePose,
  NormalizedLandmark,
  TrackedFace,
} from '../../types/ar';

import { OneEuroFilter, OneEuroFilter3D } from './oneEuroFilter';

// Bundled locally in public/mediapipe/ for offline & Android WebView reliability (exact v1.5.0 match).
const LOCAL_WASM_URL = '/mediapipe/wasm';
const LOCAL_MODEL_URL = '/mediapipe/models/face_landmarker.task';

// Version-matched CDN fallbacks only used if local assets are unavailable.
const CDN_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const CDN_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const MAX_MISSED_FRAMES_HOLD = 3;

/**
 * Extracts yaw/pitch/roll (radians) from MediaPipe's column-major 4x4 facial transformation matrix.
 */
function extractEulerFromMatrix4(m: number[]): { roll: number; yaw: number; pitch: number } {
  const m00 = m[0], m01 = m[4], m02 = m[8];
  const m10 = m[1], m11 = m[5], m12 = m[9];
  const m20 = m[2], m22 = m[10];
  const sy = Math.hypot(m00, m10);
  const singular = sy < 1e-5;
  let pitch: number;
  let yaw: number;
  let roll: number;
  if (!singular) {
    pitch = Math.atan2(-m20, sy);
    yaw = Math.atan2(m02, m22);
    roll = Math.atan2(m10, m00);
  } else {
    pitch = Math.atan2(-m20, sy);
    yaw = Math.atan2(-m01, m11);
    roll = 0;
  }
  return { roll, yaw, pitch };
}

function getBlendshapeScore(
  categories: Array<{ categoryName: string; score: number }> | undefined,
  name: string
): number {
  if (!categories) return 0;
  const hit = categories.find((c) => c.categoryName === name);
  return hit ? hit.score : 0;
}

function computePose(lm: NormalizedLandmark[]): FacePose {
  const leftEye = lm[33] || lm[0];
  const rightEye = lm[263] || lm[0];
  const forehead = lm[10] || lm[0];
  const chin = lm[152] || lm[0];
  const noseTip = lm[1] || lm[0];
  const leftCheek = lm[234] || lm[0];
  const rightCheek = lm[454] || lm[0];

  const dx = rightEye.x - leftEye.x;
  const dy = rightEye.y - leftEye.y;
  const roll = Math.atan2(dy, dx);
  const eyeDistance = Math.hypot(dx, dy);

  const faceWidth = Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y);
  const faceHeight = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);

  const centerX = (leftCheek.x + rightCheek.x) / 2;
  const centerY = (forehead.y + chin.y) / 2;

  const dLeft = Math.hypot(noseTip.x - leftCheek.x, noseTip.y - leftCheek.y);
  const dRight = Math.hypot(noseTip.x - rightCheek.x, noseTip.y - rightCheek.y);
  const yaw = dLeft + dRight > 0.001 ? (dLeft - dRight) / (dLeft + dRight) : 0;

  const upper = Math.hypot(noseTip.x - forehead.x, noseTip.y - forehead.y);
  const lower = Math.hypot(chin.x - noseTip.x, chin.y - noseTip.y);
  const pitch = upper + lower > 0.001 ? (upper / (upper + lower) - 0.56) * 2 : 0;

  return {
    roll,
    yaw,
    pitch,
    centerX,
    centerY,
    faceWidth: Math.max(0.05, faceWidth),
    faceHeight: Math.max(0.05, faceHeight),
    eyeDistance: Math.max(0.02, eyeDistance),
  };
}

function extractExpressions(
  categories: Array<{ categoryName: string; score: number }> | undefined
): FaceExpressionState {
  const smileL = getBlendshapeScore(categories, 'mouthSmileLeft');
  const smileR = getBlendshapeScore(categories, 'mouthSmileRight');
  const blinkL = getBlendshapeScore(categories, 'eyeBlinkLeft');
  const blinkR = getBlendshapeScore(categories, 'eyeBlinkRight');
  const browInner = getBlendshapeScore(categories, 'browInnerUp');
  const browOuterL = getBlendshapeScore(categories, 'browOuterUpLeft');
  const browOuterR = getBlendshapeScore(categories, 'browOuterUpRight');
  const jawOpen = getBlendshapeScore(categories, 'jawOpen');
  const mouthPucker = getBlendshapeScore(categories, 'mouthPucker');

  return {
    smile: Math.min(1, (smileL + smileR) / 1.7),
    mouthOpen: Math.min(1, jawOpen * 1.15),
    blinkLeft: blinkL,
    blinkRight: blinkR,
    bothEyesBlink: Math.min(blinkL, blinkR),
    eyebrowsRaised: Math.min(1, Math.max(browInner, (browOuterL + browOuterR) / 2)),
    kiss: mouthPucker,
  };
}

async function resolveVisionFileset(): Promise<{
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
  wasmSource: 'local' | 'cdn';
}> {
  try {
    // Check local WASM quickly before initializing Emscripten loader
    const probe = await fetch(`${LOCAL_WASM_URL}/vision_wasm_internal.js`, { method: 'HEAD' });
    if (probe.ok) {
      const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_URL);
      return { vision, wasmSource: 'local' };
    }
  } catch {
    // Fall through to version-matched CDN
  }
  const vision = await FilesetResolver.forVisionTasks(CDN_WASM_URL);
  return { vision, wasmSource: 'cdn' };
}

async function resolveModelPath(): Promise<{ path: string; source: 'local' | 'cdn' }> {
  try {
    const probe = await fetch(LOCAL_MODEL_URL, { method: 'HEAD' });
    if (probe.ok) {
      return { path: LOCAL_MODEL_URL, source: 'local' };
    }
  } catch {
    // Fall through to CDN
  }
  return { path: CDN_MODEL_URL, source: 'cdn' };
}

export class MediaPipeFaceLandmarkerProvider implements ARProvider {
  public readonly info: ARProviderInfo = {
    id: 'mediapipe-face-landmarker',
    name: 'MediaPipe Face Landmarker',
    available: true,
    note: 'Local 478-landmark face tracking & 52 blendshapes. Works offline without ToF or depth sensors.',
  };

  private landmarker: FaceLandmarker | null = null;
  private currentMode: 'VIDEO' | 'IMAGE' = 'VIDEO';
  private maxFaces = 2;
  private prevFaces: TrackedFace[] = [];
  private initPromise: Promise<void> | null = null;
  private lastTimestamp = -1;

  // Diagnostics
  private status: AREngineStatus = 'idle';
  private delegate: 'GPU' | 'CPU' | 'none' = 'none';
  private wasmSource: 'local' | 'cdn' | 'none' = 'none';
  private modelSource: 'local' | 'cdn' | 'none' = 'none';
  private blendshapesSupported = true;
  private lastError: string | null = null;
  private initDurationMs = 0;
  private lastInferenceMs = 0;
  private poseMatrixEnabled = true;
  private lastPoseSource: 'matrix' | 'landmarks' | 'none' = 'none';
  private trackingFps = 0;
  private lastFrameResolution = 'unknown';
  private lastDetectWallMs = 0;
  private missedFrameCount = 0;

  // Reusable landmark buffers + adaptive One Euro Filters (zero per-frame allocation)
  private smoothedBuffers: NormalizedLandmark[][] = [];
  private landmarkFilters: OneEuroFilter3D[][] = [];
  private poseFilters: Array<{ roll: OneEuroFilter; yaw: OneEuroFilter; pitch: OneEuroFilter }> = [];

  public async initialize(mode: 'VIDEO' | 'IMAGE' = 'VIDEO', maxFaces: number = 2): Promise<void> {
    if (this.landmarker) {
      if (this.currentMode !== mode) {
        await this.setMode(mode);
      }
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.currentMode = mode;
    this.maxFaces = Math.max(1, Math.min(3, maxFaces));
    this.status = 'loading-model';
    this.lastError = null;
    const t0 = performance.now();

    this.initPromise = (async () => {
      try {
        const [{ vision, wasmSource }, { path: modelPath, source: modelSource }] = await Promise.all([
          resolveVisionFileset(),
          resolveModelPath(),
        ]);
        this.wasmSource = wasmSource;
        this.modelSource = modelSource;

        const createWith = async (delegate: 'GPU' | 'CPU', modelAssetPath: string, withMatrix: boolean) =>
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath,
              delegate,
            },
            runningMode: mode,
            numFaces: this.maxFaces,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: withMatrix,
            minFaceDetectionConfidence: 0.48,
            minFacePresenceConfidence: 0.48,
            minTrackingConfidence: 0.45,
          });

        try {
          this.landmarker = await createWith('GPU', modelPath, true);
          this.delegate = 'GPU';
          this.poseMatrixEnabled = true;
        } catch {
          try {
            // Immediate CPU fallback (with transformation matrices)
            this.landmarker = await createWith('CPU', modelPath, true);
            this.delegate = 'CPU';
            this.poseMatrixEnabled = true;
          } catch {
            try {
              // Fallback without matrices if older runtime rejects the flag
              this.landmarker = await createWith('CPU', modelPath, false);
              this.delegate = 'CPU';
              this.poseMatrixEnabled = false;
            } catch (cpuErr) {
              if (modelSource === 'local') {
                this.landmarker = await createWith('CPU', CDN_MODEL_URL, true);
                this.delegate = 'CPU';
                this.modelSource = 'cdn';
                this.poseMatrixEnabled = true;
              } else {
                throw cpuErr;
              }
            }
          }
        }

        this.status = 'ready';
        this.initDurationMs = Math.round(performance.now() - t0);
      } catch (err) {
        this.status = 'error';
        this.delegate = 'none';
        this.lastError = err instanceof Error ? err.message : String(err);
        this.initDurationMs = Math.round(performance.now() - t0);
        throw err;
      }
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  public async setMode(mode: 'VIDEO' | 'IMAGE'): Promise<void> {
    if (!this.landmarker || this.currentMode === mode) return;
    await this.landmarker.setOptions({ runningMode: mode });
    this.currentMode = mode;
    this.lastTimestamp = -1;
    this.resetSmoothing();
  }

  private smoothFace(idx: number, raw: TrackedFace, timestampMs: number): TrackedFace {
    const tSec = timestampMs / 1000;
    const prev = this.prevFaces[idx];

    let filters = this.landmarkFilters[idx];
    if (!filters || filters.length !== raw.landmarks.length) {
      filters = raw.landmarks.map(() => new OneEuroFilter3D({ minCutoff: 1.4, beta: 0.06, dCutoff: 1.0 }));
      this.landmarkFilters[idx] = filters;
    }

    let buf = this.smoothedBuffers[idx];
    if (!buf || buf.length !== raw.landmarks.length) {
      buf = raw.landmarks.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z }));
      this.smoothedBuffers[idx] = buf;
    }

    for (let i = 0; i < raw.landmarks.length; i++) {
      const rPt = raw.landmarks[i];
      const f = filters[i].filter(rPt.x, rPt.y, rPt.z, tSec);
      buf[i].x = f.x;
      buf[i].y = f.y;
      buf[i].z = f.z;
    }

    const basePose = computePose(buf);
    if (!this.poseFilters[idx]) {
      this.poseFilters[idx] = {
        roll: new OneEuroFilter({ minCutoff: 1.2, beta: 0.08 }),
        yaw: new OneEuroFilter({ minCutoff: 1.1, beta: 0.07 }),
        pitch: new OneEuroFilter({ minCutoff: 1.1, beta: 0.07 }),
      };
    }

    let finalPose = basePose;
    if (raw.transformationMatrix && raw.transformationMatrix.length === 16) {
      const mPose = extractEulerFromMatrix4(raw.transformationMatrix);
      finalPose = {
        ...basePose,
        roll: this.poseFilters[idx].roll.filter(basePose.roll, tSec),
        yaw: this.poseFilters[idx].yaw.filter(Math.max(-1, Math.min(1, mPose.yaw * 1.15)), tSec),
        pitch: this.poseFilters[idx].pitch.filter(Math.max(-1, Math.min(1, mPose.pitch * 1.15)), tSec),
      };
    } else {
      finalPose = {
        ...basePose,
        roll: this.poseFilters[idx].roll.filter(basePose.roll, tSec),
        yaw: this.poseFilters[idx].yaw.filter(basePose.yaw, tSec),
        pitch: this.poseFilters[idx].pitch.filter(basePose.pitch, tSec),
      };
    }

    const expAlpha = 0.56;
    const expInv = 1 - expAlpha;
    const expressions: FaceExpressionState = prev
      ? {
          smile: prev.expressions.smile * expInv + raw.expressions.smile * expAlpha,
          mouthOpen: prev.expressions.mouthOpen * expInv + raw.expressions.mouthOpen * expAlpha,
          blinkLeft: prev.expressions.blinkLeft * expInv + raw.expressions.blinkLeft * expAlpha,
          blinkRight: prev.expressions.blinkRight * expInv + raw.expressions.blinkRight * expAlpha,
          bothEyesBlink:
            prev.expressions.bothEyesBlink * expInv + raw.expressions.bothEyesBlink * expAlpha,
          eyebrowsRaised:
            prev.expressions.eyebrowsRaised * expInv + raw.expressions.eyebrowsRaised * expAlpha,
          kiss: prev.expressions.kiss * expInv + raw.expressions.kiss * expAlpha,
        }
      : raw.expressions;

    return {
      id: idx,
      landmarks: buf,
      expressions,
      pose: finalPose,
      transformationMatrix: raw.transformationMatrix,
      poseSource: raw.poseSource,
      confidence: raw.confidence,
      timestampMs,
    };
  }

  private mapResult(
    landmarksList: NormalizedLandmark[][] | undefined,
    blendshapesList: Array<{ categories: Array<{ categoryName: string; score: number }> }> | undefined,
    matrixList: Array<{ data: Float32Array | number[] }> | undefined,
    applySmoothing: boolean,
    timestampMs: number
  ): TrackedFace[] {
    if (!landmarksList || landmarksList.length === 0) {
      if (applySmoothing) {
        this.missedFrameCount += 1;
        // Brief tracking recovery hold prevents flicker; after 3 misses hide cleanly so nothing floats!
        if (this.missedFrameCount <= MAX_MISSED_FRAMES_HOLD && this.prevFaces.length > 0) {
          this.status = 'tracking';
          return this.prevFaces.map((f) => ({ ...f, confidence: Math.max(0.2, (f.confidence ?? 0.8) * 0.72) }));
        }
        this.prevFaces = [];
        this.lastPoseSource = 'none';
        this.status = 'no-face';
      }
      return [];
    }

    this.missedFrameCount = 0;
    this.blendshapesSupported = Boolean(blendshapesList && blendshapesList.length > 0);
    const faces: TrackedFace[] = landmarksList.map((lm, idx) => {
      const expressions = extractExpressions(blendshapesList?.[idx]?.categories);
      const rawMatrix = matrixList?.[idx]?.data;
      const matrixArr = rawMatrix && rawMatrix.length === 16 ? Array.from(rawMatrix) : undefined;
      const poseSource: 'matrix' | 'landmarks' = matrixArr ? 'matrix' : 'landmarks';
      const raw: TrackedFace = {
        id: idx,
        landmarks: lm,
        expressions,
        pose: computePose(lm),
        transformationMatrix: matrixArr,
        poseSource,
        confidence: lm.length >= 468 ? 0.94 : 0.72,
        timestampMs,
      };
      return applySmoothing ? this.smoothFace(idx, raw, timestampMs) : raw;
    });

    if (applySmoothing) {
      this.prevFaces = faces;
      this.lastPoseSource = faces[0]?.poseSource ?? 'landmarks';
      this.status = 'tracking';
    }
    return faces;
  }

  public detectForVideo(video: HTMLVideoElement, timestampMs: number): TrackedFace[] {
    if (!this.landmarker || this.currentMode !== 'VIDEO') return [];
    if (video.readyState < 2 || video.videoWidth === 0) return [];
    if (timestampMs <= this.lastTimestamp) {
      return this.prevFaces;
    }
    this.lastTimestamp = timestampMs;
    this.lastFrameResolution = `${video.videoWidth}×${video.videoHeight}`;

    const wallNow = performance.now();
    if (this.lastDetectWallMs > 0) {
      const dt = wallNow - this.lastDetectWallMs;
      if (dt > 0) {
        const instantFps = 1000 / dt;
        this.trackingFps = this.trackingFps === 0 ? instantFps : this.trackingFps * 0.8 + instantFps * 0.2;
      }
    }
    this.lastDetectWallMs = wallNow;

    const t0 = performance.now();
    try {
      const result = this.landmarker.detectForVideo(video, timestampMs);
      this.lastInferenceMs = Math.round((performance.now() - t0) * 10) / 10;
      const matrices = (result as { facialTransformationMatrixes?: Array<{ data: Float32Array | number[] }> })
        .facialTransformationMatrixes;
      return this.mapResult(result.faceLandmarks, result.faceBlendshapes, matrices, true, timestampMs);
    } catch (err) {
      this.lastInferenceMs = Math.round((performance.now() - t0) * 10) / 10;
      this.lastError = err instanceof Error ? err.message : String(err);
      return this.prevFaces;
    }
  }

  public detectForImage(image: HTMLImageElement | HTMLCanvasElement): TrackedFace[] {
    if (!this.landmarker || this.currentMode !== 'IMAGE') return [];
    const t0 = performance.now();
    try {
      const result = this.landmarker.detect(image);
      this.lastInferenceMs = Math.round((performance.now() - t0) * 10) / 10;
      const matrices = (result as { facialTransformationMatrixes?: Array<{ data: Float32Array | number[] }> })
        .facialTransformationMatrixes;
      return this.mapResult(result.faceLandmarks, result.faceBlendshapes, matrices, false, performance.now());
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return [];
    }
  }

  public getDiagnostics(): ARTrackingDiagnostics {
    return {
      providerId: this.info.id,
      status: this.status,
      delegate: this.delegate,
      wasmSource: this.wasmSource,
      modelSource: this.modelSource,
      tofRequired: false,
      depthSensorAvailable: false,
      blendshapesSupported: this.blendshapesSupported,
      lastError: this.lastError,
      initDurationMs: this.initDurationMs,
      lastInferenceMs: this.lastInferenceMs,
      trackedFaces: this.prevFaces.length,
      poseMatrixEnabled: this.poseMatrixEnabled,
      poseSource: this.lastPoseSource,
      trackingFps: Math.round(this.trackingFps * 10) / 10,
      smoothingFilter: 'one-euro',
      lastFrameResolution: this.lastFrameResolution,
    };
  }

  public resetSmoothing(): void {
    this.prevFaces = [];
    this.smoothedBuffers = [];
    this.landmarkFilters = [];
    this.poseFilters = [];
    this.missedFrameCount = 0;
  }

  public dispose(): void {
    this.resetSmoothing();
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore close errors
      }
      this.landmarker = null;
    }
    this.status = 'idle';
    this.delegate = 'none';
    this.lastTimestamp = -1;
  }
}
