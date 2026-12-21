import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  UNIFIED_EFFECT_CATALOG,
  UNIFIED_EFFECT_CATEGORIES,
  getCarouselOrderedEffects,
} from '../services/effects/EffectCatalog';
import {
  filterUnifiedEffects,
  getUnifiedEffectById,
  resolveActiveUnifiedEffectId,
} from '../services/effects/EffectRegistry';
import { resolveUnifiedSelectionPatch } from '../services/effects/EffectEngine';
import {
  DRAG_THRESHOLD_PX,
  onGesturePointerDown,
  onGesturePointerMove,
  onGesturePointerUp,
} from '../services/effects/ShutterGestureStateMachine';
import {
  runAllEffectsValidation,
  simulateFilterPixelTransform,
} from '../services/effects/EffectValidationService';
import { FILTER_PRESETS } from '../data/filters';
import { AR_LENSES } from '../data/arLenses';
import { EFFECT_ITEMS } from '../data/effects';

test('Phase 63843 — Unified catalog contains >= 48 distinct live effects (28+ filters, 20+ AR lenses, video FX)', () => {
  const filters = UNIFIED_EFFECT_CATALOG.filter((e) => e.kind === 'filter');
  const lenses = UNIFIED_EFFECT_CATALOG.filter((e) => e.kind === 'lens');
  const videoFx = UNIFIED_EFFECT_CATALOG.filter((e) => e.kind === 'video-fx');

  assert.ok(UNIFIED_EFFECT_CATALOG.length >= 49, `Expected >=49 items (Normal + >=48 effects), got ${UNIFIED_EFFECT_CATALOG.length}`);
  assert.ok(filters.length >= 28, `Expected >=28 live filters, got ${filters.length}`);
  assert.ok(lenses.length >= 20, `Expected >=20 live AR lenses, got ${lenses.length}`);
  assert.ok(videoFx.length >= 9, `Expected >=9 live video/optical FX, got ${videoFx.length}`);

  const ids = new Set(UNIFIED_EFFECT_CATALOG.map((e) => e.id));
  assert.equal(ids.size, UNIFIED_EFFECT_CATALOG.length, 'Every unified effect ID must be unique');
});

test('Phase 63843 — All 28 requested photographic filters exist and are live', () => {
  const requiredFilterIds = [
    'natural-warm',
    'cool-film',
    'golden-hour',
    'pastel-dream',
    'y2k-chrome',
    'y2k-flash',
    'vintage-90s',
    'film-classic',
    'disposable-cam',
    'instant-96',
    'super-8',
    'vhs-filter',
    'cinematic-teal',
    'cinematic-amber',
    'black-white',
    'soft-monochrome',
    'sepia-vintage',
    'matte-fade',
    'high-contrast-pop',
    'kawaii-pink',
    'grunge-dust',
    'neon-night',
    'soft-glow',
    'halation-flare',
    'cross-process',
    'analog-green',
    'summer-vivid',
    'winter-blue',
  ];

  const liveMap = new Map(FILTER_PRESETS.filter((f) => f.status === 'live').map((f) => [f.id, f]));
  for (const id of requiredFilterIds) {
    assert.ok(liveMap.has(id), `Missing live filter preset: ${id}`);
  }
});

test('Phase 63843 — All 20 requested landmark-based AR lenses exist with distinct layer signatures', () => {
  const requiredLensIds = [
    'cat-face',
    'bunny-face',
    'puppy-face',
    'bear-face',
    'heart-glasses',
    'sunglasses',
    'butterfly-cheeks',
    'star-freckles',
    'rose-blush',
    'lip-color',
    'winged-eyeliner',
    'flower-crown',
    'crystal-tiara',
    'angel-halo',
    'floating-hearts',
    'butterflies',
    'magic-sparkles',
    'cyber-visor',
    'graphic-face-paint',
    'fantasy-fairy',
  ];

  const liveMap = new Map(AR_LENSES.filter((l) => l.availability === 'live').map((l) => [l.id, l]));
  const signatures = new Set<string>();

  for (const id of requiredLensIds) {
    const lens = liveMap.get(id);
    assert.ok(lens, `Missing live AR lens: ${id}`);
    assert.equal(lens.requiresFaceTracking, true, `Lens ${id} should require face tracking`);
    const sig = [...lens.layers].sort().join('+');
    assert.ok(!signatures.has(sig), `Lens ${id} duplicates layer signature: ${sig}`);
    signatures.add(sig);
  }
});

test('Phase 63843 — Live video FX include VHS, RGB Split, Glitch, Motion Trails, Scan Lines, Mirror, and Neon', () => {
  const requiredFx = ['vhs-tape', 'rgb-split', 'glitch-shift', 'motion-trails', 'scan-lines', 'mirror-split', 'neon-glow', 'warm-leak', 'film-dust'];
  const liveMap = new Map(EFFECT_ITEMS.filter((e) => e.status === 'live').map((e) => [e.id, e]));
  for (const id of requiredFx) {
    assert.ok(liveMap.has(id), `Missing live video FX: ${id}`);
  }
});

test('Phase 63843 — Full automated validation passes for 100% of catalog items with zero failures', () => {
  const report = runAllEffectsValidation();
  assert.equal(report.failedCount, 0, `Expected 0 failed validations, found ${report.failedCount}`);
  assert.equal(report.passedCount, report.totalCatalogEffects);
  assert.equal(report.pixelVerifiedCount, report.totalCatalogEffects);
  assert.match(report.deviceVerificationNote, /AUTOMATED_PASS_NOT_DEVICE_VERIFIED/);
});

test('Phase 63843 — Distinct filter presets produce genuinely different pixel outputs', () => {
  const buf = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 128;
    buf[i + 1] = 140;
    buf[i + 2] = 160;
    buf[i + 3] = 255;
  }

  const warm = simulateFilterPixelTransform(buf, FILTER_PRESETS.find((f) => f.id === 'golden-hour')!.params);
  const cold = simulateFilterPixelTransform(buf, FILTER_PRESETS.find((f) => f.id === 'winter-blue')!.params);
  const bw = simulateFilterPixelTransform(buf, FILTER_PRESETS.find((f) => f.id === 'black-white')!.params);

  // Warm boosts R > B, Winter Blue boosts B > R, B&W makes R==G==B
  assert.ok(warm[0] > warm[2], 'Golden Hour should warm pixels (R > B)');
  assert.ok(cold[2] > cold[0], 'Winter Blue should cool pixels (B > R)');
  assert.equal(bw[0], bw[1], 'Black & White should equalize R and G');
  assert.equal(bw[1], bw[2], 'Black & White should equalize G and B');
});

test('Phase 63843 — Unified shutter gesture state machine isolates horizontal swipes from capture taps', () => {
  // Tap on center button (< threshold) -> CAPTURE
  const tapStart = onGesturePointerDown(1, 200, 700, 'center', 0);
  const tapMoved = onGesturePointerMove(tapStart, 1, 203);
  const tapEnd = onGesturePointerUp(tapMoved, 1, 204);
  assert.equal(tapEnd.action.type, 'capture');

  // Horizontal swipe starting on center button (>= threshold) -> SNAP-DRAG (NEVER CAPTURE!)
  const swipeStart = onGesturePointerDown(2, 200, 700, 'center', 0);
  const swipeMoved = onGesturePointerMove(swipeStart, 2, 200 - DRAG_THRESHOLD_PX - 25);
  assert.equal(swipeMoved.mode, 'dragging');
  const swipeEnd = onGesturePointerUp(swipeMoved, 2, 200 - DRAG_THRESHOLD_PX - 30);
  assert.equal(swipeEnd.action.type, 'snap-drag');
  assert.notEqual(swipeEnd.action.type, 'capture');

  // Tap on neighboring effect preview -> SELECT-INDEX (NEVER CAPTURE!)
  const neighStart = onGesturePointerDown(3, 130, 700, 'neighbor', 2);
  const neighEnd = onGesturePointerUp(neighStart, 3, 131);
  assert.deepEqual(neighEnd.action, { type: 'select-index', index: 2 });
});

test('Phase 63843 — Selection resolver cleanly switches between filter, lens, video-fx, and normal', () => {
  const filterItem = getUnifiedEffectById('filter:golden-hour');
  assert.deepEqual(resolveUnifiedSelectionPatch(filterItem), {
    filterId: 'golden-hour',
    lensId: 'ar-none',
    effectId: 'effect-none',
  });

  const lensItem = getUnifiedEffectById('lens:cat-face');
  assert.equal(resolveUnifiedSelectionPatch(lensItem).lensId, 'cat-face');
  assert.equal(resolveUnifiedSelectionPatch(lensItem).effectId, 'effect-none');

  const fxItem = getUnifiedEffectById('fx:vhs-tape');
  assert.deepEqual(resolveUnifiedSelectionPatch(fxItem), {
    filterId: 'original',
    lensId: 'ar-none',
    effectId: 'vhs-tape',
  });

  assert.equal(
    resolveActiveUnifiedEffectId({ activeFilterId: 'golden-hour', activeLensId: 'ar-none', activeEffectId: 'effect-none' }),
    'filter:golden-hour'
  );
  assert.equal(
    resolveActiveUnifiedEffectId({ activeFilterId: 'original', activeLensId: 'cat-face', activeEffectId: 'effect-none' }),
    'lens:cat-face'
  );
});

test('Phase 63843 — Category filters, search, and carousel ordering work cleanly', () => {
  assert.ok(UNIFIED_EFFECT_CATEGORIES.length >= 14);
  const arList = filterUnifiedEffects({ category: 'ar-lenses', favoriteIds: [], recentIds: [] });
  assert.ok(arList.length >= 20);
  const vhsSearch = filterUnifiedEffects({ category: 'all', query: 'vhs', favoriteIds: [], recentIds: [] });
  assert.ok(vhsSearch.length >= 2);
  const ordered = getCarouselOrderedEffects();
  assert.equal(ordered[0].id, 'none', 'Carousel must start with Normal effect');
});

test('Phase 63843 — CameraView uses unified central shutter and preserves PostCaptureEnhancePill', () => {
  const cameraSrc = fs.readFileSync(path.resolve('src/components/CameraView.tsx'), 'utf8');
  assert.ok(cameraSrc.includes('<UnifiedEffectShutterBar'), 'CameraView must mount UnifiedEffectShutterBar');
  assert.ok(cameraSrc.includes('<EffectsLibraryDrawer'), 'CameraView must mount EffectsLibraryDrawer');
  assert.ok(cameraSrc.includes('<PostCaptureEnhancePill'), 'PostCaptureEnhancePill must be preserved');
  assert.ok(cameraSrc.includes('<LensSwitcherBar'), 'LensSwitcherBar must be preserved');
  // Ensure old standalone white shutter button label is removed
  assert.ok(!cameraSrc.includes("aria-label={\n                    isRecording || timelapseActive"), 'Old standalone shutter button must be removed');
});

test('Phase 63843 — Zero external hotlinked URLs in new effects components/services', () => {
  const files = [
    'src/services/effects/EffectCatalog.ts',
    'src/components/camera/EffectThumbnailBadge.tsx',
    'src/components/camera/UnifiedEffectShutterBar.tsx',
    'src/components/camera/EffectsLibraryDrawer.tsx',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `Unexpected external URL in ${rel}`);
  }
});
