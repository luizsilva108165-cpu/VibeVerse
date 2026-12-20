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

// Bundled locally in public/mediapipe/ for offline & Android WebView reliability (exact v1.5.0 match).
const LOCAL_WASM_URL = '/mediapipe/wasm';
const LOCAL_MODEL_URL = '/mediapipe/models/face_landmarker.task';

// Version-matched CDN fallbacks only used if local assets are unavailable.
const CDN_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const CDN_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const SMOOTHING_ALPHA = 0.44;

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

  // Reusable landmark buffer avoids allocating 478 objects per frame
  private smoothedBuffers: NormalizedLandmark[][] = [];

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

        const createWith = async (delegate: 'GPU' | 'CPU', modelAssetPath: string) =>
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath,
              delegate,
            },
            runningMode: mode,
            numFaces: this.maxFaces,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.42,
            minFacePresenceConfidence: 0.42,
            minTrackingConfidence: 0.42,
          });

        try {
          this.landmarker = await createWith('GPU', modelPath);
          this.delegate = 'GPU';
        } catch {
          try {
            // Immediate CPU fallback on older GPUs or restricted WebView GL drivers
            this.landmarker = await createWith('CPU', modelPath);
            this.delegate = 'CPU';
          } catch (cpuErr) {
            if (modelSource === 'local') {
              // Last-resort CDN model fetch if local asset was corrupted/missing
              this.landmarker = await createWith('CPU', CDN_MODEL_URL);
              this.delegate = 'CPU';
              this.modelSource = 'cdn';
            } else {
              throw cpuErr;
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

  private smoothFace(idx: number, raw: TrackedFace): TrackedFace {
    const prev = this.prevFaces[idx];
    if (!prev || prev.landmarks.length !== raw.landmarks.length) {
      this.smoothedBuffers[idx] = raw.landmarks.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z }));
      return raw;
    }

    let buf = this.smoothedBuffers[idx];
    if (!buf || buf.length !== raw.landmarks.length) {
      buf = raw.landmarks.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z }));
      this.smoothedBuffers[idx] = buf;
    }

    // Adaptive smoothing: faster response when moving quickly, steady when still
    const alpha = SMOOTHING_ALPHA;
    const inv = 1 - alpha;
    for (let i = 0; i < raw.landmarks.length; i++) {
      const pPt = prev.landmarks[i];
      const rPt = raw.landmarks[i];
      buf[i].x = pPt.x * inv + rPt.x * alpha;
      buf[i].y = pPt.y * inv + rPt.y * alpha;
      buf[i].z = pPt.z * inv + rPt.z * alpha;
    }

    const expAlpha = 0.52;
    const expInv = 1 - expAlpha;
    const expressions: FaceExpressionState = {
      smile: prev.expressions.smile * expInv + raw.expressions.smile * expAlpha,
      mouthOpen: prev.expressions.mouthOpen * expInv + raw.expressions.mouthOpen * expAlpha,
      blinkLeft: prev.expressions.blinkLeft * expInv + raw.expressions.blinkLeft * expAlpha,
      blinkRight: prev.expressions.blinkRight * expInv + raw.expressions.blinkRight * expAlpha,
      bothEyesBlink:
        prev.expressions.bothEyesBlink * expInv + raw.expressions.bothEyesBlink * expAlpha,
      eyebrowsRaised:
        prev.expressions.eyebrowsRaised * expInv + raw.expressions.eyebrowsRaised * expAlpha,
      kiss: prev.expressions.kiss * expInv + raw.expressions.kiss * expAlpha,
    };

    return {
      id: idx,
      landmarks: buf,
      expressions,
      pose: computePose(buf),
    };
  }

  private mapResult(
    landmarksList: NormalizedLandmark[][] | undefined,
    blendshapesList: Array<{ categories: Array<{ categoryName: string; score: number }> }> | undefined,
    applySmoothing: boolean
  ): TrackedFace[] {
    if (!landmarksList || landmarksList.length === 0) {
      if (applySmoothing) {
        this.prevFaces = [];
        this.status = 'no-face';
      }
      return [];
    }

    this.blendshapesSupported = Boolean(blendshapesList && blendshapesList.length > 0);
    const faces: TrackedFace[] = landmarksList.map((lm, idx) => {
      const expressions = extractExpressions(blendshapesList?.[idx]?.categories);
      const raw: TrackedFace = {
        id: idx,
        landmarks: lm,
        expressions,
        pose: computePose(lm),
      };
      return applySmoothing ? this.smoothFace(idx, raw) : raw;
    });

    if (applySmoothing) {
      this.prevFaces = faces;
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

    const t0 = performance.now();
    try {
      const result = this.landmarker.detectForVideo(video, timestampMs);
      this.lastInferenceMs = Math.round((performance.now() - t0) * 10) / 10;
      return this.mapResult(result.faceLandmarks, result.faceBlendshapes, true);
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
      return this.mapResult(result.faceLandmarks, result.faceBlendshapes, false);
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
    };
  }

  public resetSmoothing(): void {
    this.prevFaces = [];
    this.smoothedBuffers = [];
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
