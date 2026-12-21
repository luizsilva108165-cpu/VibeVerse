import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { UNIFIED_EFFECT_CATALOG, UNIFIED_EFFECT_CATEGORIES } from '../services/effects/EffectCatalog';
import { FILTER_PRESETS } from '../data/filters';
import { EFFECT_ITEMS } from '../data/effects';
import { AR_LENSES } from '../data/arLenses';
import { ALL_3D_MODEL_IDS, buildThreeDAccessory } from '../services/ar/three/accessoryGeometryFactory';
import { ARMaterialLibrary } from '../services/ar/three/materialLibrary';
import { computeFaceTransformFromLandmarks } from '../services/ar/three/ThreeAROverlayRenderer';
import { OneEuroFilter, OneEuroFilter3D } from '../services/ar/oneEuroFilter';
import {
  CALIBRATION_STAGES,
} from '../services/effects/calibration/FaceCalibrationTypes';
import {
  extractNormalizedFaceRatios,
  estimatePersonalizedAnchorOffsets,
  SINGLE_CAMERA_LIMITATION_NOTE,
} from '../services/effects/calibration/FaceGeometryEstimator';
import { evaluateCalibrationFrame, gradeCalibrationSession } from '../services/effects/calibration/FaceCalibrationQuality';
import {
  computeDescriptorSimilarity,
  FaceProfileMatcher,
} from '../services/effects/calibration/FaceProfileMatcher';
import { FaceCalibrationController } from '../services/effects/calibration/FaceCalibrationController';
import { FaceCalibrationStorage } from '../services/effects/calibration/FaceCalibrationStorage';
import type { NormalizedLandmark, TrackedFace } from '../types/ar';

function makeSyntheticFace(opts: {
  centerX?: number;
  centerY?: number;
  scale?: number;
  yaw?: number;
  pitch?: number;
  roll?: number;
  faceWidthMul?: number;
  jawWidthMul?: number;
  noseLenMul?: number;
  withMatrix?: boolean;
} = {}): TrackedFace {
  const cx = opts.centerX ?? 0.5;
  const cy = opts.centerY ?? 0.5;
  const s = opts.scale ?? 1.0;
  const fw = (opts.faceWidthMul ?? 1.0) * s;
  const jw = (opts.jawWidthMul ?? 1.0) * s;
  const nl = (opts.noseLenMul ?? 1.0) * s;
  const lm: NormalizedLandmark[] = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0 }));

  const put = (idx: number, dx: number, dy: number, dz = 0) => {
    lm[idx] = { x: cx + dx * s, y: cy + dy * s, z: dz * s };
  };
  put(10, 0, -0.22); // forehead
  put(152, 0, 0.24); // chin
  put(33, -0.1, -0.04); // left eye outer
  put(133, -0.035, -0.04); // left eye inner
  put(362, 0.035, -0.04); // right eye inner
  put(263, 0.1, -0.04); // right eye outer
  put(168, 0, -0.05); // nose bridge
  put(1, 0, -0.05 + 0.08 * (nl / s)); // nose tip
  put(129, -0.032, 0.03); // nose left
  put(358, 0.032, 0.03); // nose right
  put(61, -0.065, 0.1); // mouth left
  put(291, 0.065, 0.1); // mouth right
  put(13, 0, 0.095); // upper lip
  put(14, 0, 0.108); // lower lip
  lm[234] = { x: cx - 0.16 * fw, y: cy, z: 0 };
  lm[454] = { x: cx + 0.16 * fw, y: cy, z: 0 };
  lm[172] = { x: cx - 0.125 * jw, y: cy + 0.12 * s, z: 0 };
  lm[397] = { x: cx + 0.125 * jw, y: cy + 0.12 * s, z: 0 };

  // Simple column-major identity 4x4 matrix when requested
  const identityMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  return {
    id: 0,
    landmarks: lm,
    expressions: {
      smile: 0,
      mouthOpen: 0,
      blinkLeft: 0,
      blinkRight: 0,
      bothEyesBlink: 0,
      eyebrowsRaised: 0,
      kiss: 0,
    },
    pose: {
      roll: opts.roll ?? 0,
      yaw: opts.yaw ?? 0,
      pitch: opts.pitch ?? 0,
      centerX: cx,
      centerY: cy,
      faceWidth: 0.36 * s,
      faceHeight: 0.46 * s,
      eyeDistance: 0.2 * s,
    },
    transformationMatrix: opts.withMatrix ? identityMatrix : undefined,
    poseSource: opts.withMatrix ? 'matrix' : 'landmarks',
    confidence: 0.92,
  };
}

test('Phase 63844 catalog expands to >= 179 live effects with >= 80 new distinct items', () => {
  assert.ok(UNIFIED_EFFECT_CATALOG.length >= 179, `Expected >= 179 items, got ${UNIFIED_EFFECT_CATALOG.length}`);
  const ids = new Set(UNIFIED_EFFECT_CATALOG.map((i) => i.id));
  assert.equal(ids.size, UNIFIED_EFFECT_CATALOG.length, 'Every unified effect ID must be unique');

  const realistic3D = UNIFIED_EFFECT_CATALOG.filter((i) => Boolean(i.threeDModelId));
  assert.equal(realistic3D.length, 40, 'Must include all 40 realistic 3D PBR accessories');

  const requiredCats = ['realistic-ar', 'stylized', 'glasses', 'accessories', 'fantasy', 'animals', 'jewelry', 'makeup', 'fx', 'particles', 'color'];
  for (const cat of requiredCats) {
    assert.ok(
      UNIFIED_EFFECT_CATEGORIES.some((c) => c.id === cat),
      `Missing category ${cat}`
    );
  }
});

test('All 40 procedural 3D PBR accessories build real multi-part meshes with depth occluder', () => {
  const mats = new ARMaterialLibrary(true);
  assert.equal(ALL_3D_MODEL_IDS.length, 40);

  for (const modelId of ALL_3D_MODEL_IDS) {
    const built = buildThreeDAccessory(modelId, mats);
    assert.ok(built.materialSignature.hasOcclusion, `${modelId} missing head depth occluder`);
    assert.ok(built.materialSignature.partCount >= 1, `${modelId} produced empty geometry`);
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
      assert.ok(built.materialSignature.hasTempleArms, `Eyewear ${modelId} must have left/right 3D temple arms`);
      assert.ok(built.materialSignature.hasGlass, `Eyewear ${modelId} must include translucent glass lenses`);
    }
  }

  // Verify material differentiation between metal, glass, velvet, and acetate
  const gold = mats.get('polishedGold') as { metalness?: number; roughness?: number };
  const glass = mats.get('clearGlass') as { transparent?: boolean; opacity?: number; metalness?: number };
  const velvet = mats.get('velvetBlack') as { roughness?: number; metalness?: number };
  assert.ok((gold.metalness ?? 0) > 0.9);
  assert.ok((glass.metalness ?? 1) < 0.1 && glass.transparent === true && (glass.opacity ?? 1) < 0.5);
  assert.ok((velvet.roughness ?? 0) > 0.8 && (velvet.metalness ?? 1) < 0.05);

  mats.dispose();
});

test('All 16 new beauty/makeup lenses, 12 particle FX, and 12 color filters are registered', () => {
  const newMakeup = [
    'glass-skin-glow', 'soft-dewy-makeup', 'natural-peach-blush', 'rose-pink-blush',
    'berry-blush', 'soft-glam-makeup', 'korean-natural-makeup', 'elegant-winged-eyeliner',
    'smoky-eye-makeup', 'metallic-eye-makeup', 'natural-lip-tint', 'glossy-lip-effect',
    'cherry-lip-color', 'pearl-highlight', 'star-freckle-makeup', 'soft-sun-kissed-makeup',
  ];
  for (const id of newMakeup) {
    assert.ok(AR_LENSES.some((l) => l.id === id && l.availability === 'live'), `Missing live makeup lens ${id}`);
  }

  const newFx = [
    'floating-golden-particles', 'realistic-snowfall', 'firefly-aura', 'floating-crystal-particles',
    'neon-face-aura', 'celestial-light-rays', 'holographic-particles', 'floating-rose-petals',
    'butterfly-particle-trail', 'sparkling-diamond-aura', 'rainbow-light-reflections', 'cosmic-stardust',
  ];
  for (const id of newFx) {
    assert.ok(EFFECT_ITEMS.some((e) => e.id === id && e.status === 'live'), `Missing live FX ${id}`);
  }

  const newFilters = [
    'soft-lavender-film', 'rose-gold-portrait', 'golden-sunset', 'icy-blue',
    'warm-cream', 'muted-olive', 'cherry-red', 'dreamy-lilac',
    'cool-silver', 'rich-espresso', 'pastel-sky', 'midnight-cinema',
  ];
  for (const id of newFilters) {
    assert.ok(FILTER_PRESETS.some((f) => f.id === id && f.status === 'live'), `Missing live filter ${id}`);
  }
});

test('OneEuroFilter dampens jitter when stationary yet responds swiftly to motion', () => {
  const f = new OneEuroFilter({ minCutoff: 1.2, beta: 0.5, dCutoff: 1.0 });
  const stableValues = [0.5, 0.506, 0.494, 0.505, 0.495, 0.504];
  const outStable = stableValues.map((v, i) => f.filter(v, i * 0.0166));
  const rawRange = Math.max(...stableValues) - Math.min(...stableValues);
  const filteredRange = Math.max(...outStable.slice(1)) - Math.min(...outStable.slice(1));
  assert.ok(filteredRange < rawRange, 'OneEuroFilter must suppress micro-jitter');

  const jumpOut = f.filter(0.95, 0.2);
  assert.ok(jumpOut > 0.72, `OneEuroFilter must track sudden head turns responsively (got ${jumpOut})`);

  const f3 = new OneEuroFilter3D({ minCutoff: 1.2, beta: 0.04 });
  const p = f3.filter(0.5, 0.5, 0.1, 0.1);
  assert.equal(p.x, 0.5);
});

test('computeFaceTransformFromLandmarks handles mirroring, matrix pose, and personalized calibration offsets', () => {
  const face = makeSyntheticFace({ centerX: 0.3, centerY: 0.45, withMatrix: true });
  const unmirrored = computeFaceTransformFromLandmarks(face, 1000, 1000, false);
  const mirrored = computeFaceTransformFromLandmarks(face, 1000, 1000, true);
  assert.ok(unmirrored && mirrored);
  assert.ok(unmirrored.hasMatrixPose);
  assert.ok(Math.abs(unmirrored.xPx + mirrored.xPx - 1000) < 2, 'Mirroring must reflect anchor X symmetrically');

  const scaled = computeFaceTransformFromLandmarks(face, 1000, 1000, false, undefined, {
    scaleMultiplier: 1.12,
    eyewearOffsetY: 0.05,
  });
  assert.ok(scaled);
  assert.ok(scaled.scalePx > unmirrored.scalePx * 1.1);
  assert.ok(scaled.yPx < unmirrored.yPx);
});

test('Addendum B 6-stage calibration wizard progresses on quality and grades accurately', () => {
  assert.equal(CALIBRATION_STAGES.length, 6);
  assert.equal(CALIBRATION_STAGES[0].instructionPt, 'Olhe diretamente para a câmera.');
  assert.equal(CALIBRATION_STAGES[1].instructionPt, 'Vire lentamente o rosto para a esquerda.');
  assert.equal(CALIBRATION_STAGES[2].instructionPt, 'Agora vire lentamente para a direita.');
  assert.equal(CALIBRATION_STAGES[3].instructionPt, 'Levante lentamente o rosto.');
  assert.equal(CALIBRATION_STAGES[4].instructionPt, 'Abaixe lentamente o rosto.');
  assert.equal(CALIBRATION_STAGES[5].instructionPt, 'Volte a olhar diretamente para a câmera.');

  const ctrl = new FaceCalibrationController();
  const stagePoses = [
    { yaw: 0, pitch: 0 },
    { yaw: -0.45, pitch: 0 },
    { yaw: 0.45, pitch: 0 },
    { yaw: 0, pitch: -0.35 },
    { yaw: 0, pitch: 0.35 },
    { yaw: 0, pitch: 0 },
  ];

  let last = ctrl.processFrame([makeSyntheticFace({ yaw: 0, pitch: 0 })], 0.7, 0);
  let t = 100;
  for (let s = 0; s < stagePoses.length; s++) {
    const req = CALIBRATION_STAGES[s].requiredStableFrames;
    for (let k = 0; k < req + 1; k++) {
      last = ctrl.processFrame([makeSyntheticFace(stagePoses[s])], 0.72, t);
      t += 60;
      if (last.completed) break;
    }
  }
  assert.ok(last.completed, 'All 6 stages must complete cleanly');
  const profile = ctrl.finalizeProfile('Teste');
  assert.equal(profile.containsRawImages, false);
  assert.equal(profile.storedLocallyOnly, true);
  assert.ok(['EXCELLENT', 'GOOD'].includes(profile.qualityGrade));
  assert.equal(profile.descriptor.limitationNote, SINGLE_CAMERA_LIMITATION_NOTE);

  const lowLightEval = evaluateCalibrationFrame({
    faces: [makeSyntheticFace()],
    stage: CALIBRATION_STAGES[0],
    brightness: 0.1,
  });
  assert.equal(lowLightEval.ok, false);

  const gradeFail = gradeCalibrationSession([]);
  assert.equal(gradeFail.grade, 'FAILED');

  const offsets = estimatePersonalizedAnchorOffsets(ctrl.getSamples());
  assert.ok((offsets.scaleMultiplier ?? 0) >= 0.88 && (offsets.scaleMultiplier ?? 2) <= 1.16);
});

test('FaceProfileMatcher matches same person across distances and detects a different person without false positives', () => {
  const near = makeSyntheticFace({ scale: 1.3 });
  const far = makeSyntheticFace({ scale: 0.75 });
  const rNear = extractNormalizedFaceRatios(near)!;
  const rFar = extractNormalizedFaceRatios(far)!;
  assert.ok(computeDescriptorSimilarity(rNear, rFar) > 0.96, 'Ratios must be distance invariant');

  const ctrl = new FaceCalibrationController();
  const profile = {
    id: 'p1',
    label: 'Owner',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    qualityGrade: 'EXCELLENT' as const,
    qualityScore: 95,
    descriptor: {
      ratios: rNear,
      sampleCount: 40,
      poseCoverageCount: 6,
      limitationNote: SINGLE_CAMERA_LIMITATION_NOTE,
    },
    anchorOffsets: { scaleMultiplier: 1 },
    containsRawImages: false as const,
    storedLocallyOnly: true as const,
  };

  const matcher = new FaceProfileMatcher(4, 6);
  for (let i = 0; i < 4; i++) {
    const res = matcher.evaluate([far], [profile]);
    assert.equal(res.shouldOfferCalibration, false);
    assert.ok(res.state === 'MATCH_CONFIRMED' || res.state === 'MATCH_PROBABLE');
  }

  // Dramatically different facial geometry triggers popup only after streak
  const otherFace = makeSyntheticFace({ faceWidthMul: 1.48, jawWidthMul: 1.45, noseLenMul: 1.55 });
  matcher.reset();
  let lastOther = matcher.evaluate([otherFace], [profile]);
  for (let i = 0; i < 6; i++) {
    lastOther = matcher.evaluate([otherFace], [profile]);
  }
  assert.equal(lastOther.state, 'DIFFERENT_PROFILE_SUSPECTED');
  assert.equal(lastOther.shouldOfferCalibration, true);

  // Dismissal cooldown prevents repeated interruption
  assert.equal(ctrl.isPopupOnCooldown(1000), false);
  ctrl.dismissNewFacePopup(60_000, 1000);
  assert.equal(ctrl.isPopupOnCooldown(30_000), true);
  assert.equal(ctrl.isPopupOnCooldown(62_000), false);
});

test('FaceCalibrationStorage guarantees zero raw image storage and local CRUD lifecycle', async () => {
  const storage = new FaceCalibrationStorage();
  const profile = {
    id: 'p_local_1',
    label: 'Local',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    qualityGrade: 'GOOD' as const,
    qualityScore: 84,
    descriptor: {
      ratios: [0.6, 0.78, 0.35, 0.32, 0.17, 0.65, 0.78, 0.33, 0.28, 0.32],
      sampleCount: 30,
      poseCoverageCount: 6,
      limitationNote: SINGLE_CAMERA_LIMITATION_NOTE,
    },
    anchorOffsets: { scaleMultiplier: 1.02 },
    containsRawImages: false as const,
    storedLocallyOnly: true as const,
  };
  await storage.saveProfile(profile);
  const loaded = await storage.loadProfiles();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].containsRawImages, false);
  assert.equal(storage.getOnboardingState(), 'CALIBRATED');
  await storage.deleteProfile('p_local_1');
  assert.equal((await storage.loadProfiles()).length, 0);
  await storage.clearAll();
  assert.equal(storage.getOnboardingState(), 'NOT_STARTED');
});

test('Existing unified shutter button, post-capture pill, and Addendum B exact PT-BR copy are preserved', () => {
  const cameraSrc = fs.readFileSync(path.resolve('src/components/CameraView.tsx'), 'utf8');
  assert.ok(cameraSrc.includes('<UnifiedEffectShutterBar'), 'Central unified shutter bar must stay intact');
  assert.ok(cameraSrc.includes('<PostCaptureEnhancePill'), 'Post-capture enhancement pill must stay intact');
  assert.ok(cameraSrc.includes('<NewFaceDetectedPopup'), 'Second-person popup must be wired');

  const welcomeSrc = fs.readFileSync(path.resolve('src/components/calibration/WelcomeOnboardingModal.tsx'), 'utf8');
  assert.ok(welcomeSrc.includes('Bem-vindo ao VibeVerse!'));
  assert.ok(welcomeSrc.includes('Começar calibração'));
  assert.ok(welcomeSrc.includes('Agora não'));

  const popupSrc = fs.readFileSync(path.resolve('src/components/calibration/NewFaceDetectedPopup.tsx'), 'utf8');
  assert.ok(popupSrc.includes('Novo rosto detectado'));
  assert.ok(popupSrc.includes('Calibrar meu rosto'));

  const wizardSrc = fs.readFileSync(path.resolve('src/components/calibration/FaceCalibrationWizard.tsx'), 'utf8');
  assert.ok(wizardSrc.includes('Não conseguimos concluir o mapeamento facial.'));
  assert.ok(wizardSrc.includes('Tentar novamente'));
  assert.ok(wizardSrc.includes('Continuar sem calibração'));

  // Zero external image hotlinks in new Three.js / calibration modules
  const filesToScan = [
    'src/services/ar/three/materialLibrary.ts',
    'src/services/ar/three/accessoryGeometryFactory.ts',
    'src/services/ar/three/ThreeAROverlayRenderer.ts',
    'src/services/ar/three/sceneLighting.ts',
    'src/services/effects/calibration/FaceCalibrationStorage.ts',
  ];
  for (const rel of filesToScan) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(content), `External URL found in ${rel}`);
  }
});
