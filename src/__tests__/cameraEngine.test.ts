import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampNormalizedCoord,
  clampZoomRatio,
  clampExposureEv,
  normalizeFlashMode,
  normalizePermissionState,
  executeScreenFlashCapture,
  nativeCameraBridge,
  getNativeCameraEngineKind,
  type ScreenFlashPhase,
  type NativeCameraEventPayload,
} from '../services/hardware/nativeCameraBridge.ts';

function setMockWindow(win: Record<string, unknown> | undefined) {
  (globalThis as unknown as { window?: Record<string, unknown> }).window = win;
}

function resetEnv() {
  setMockWindow(undefined);
}

test('1. clampNormalizedCoord clamps valid, out-of-bounds, NaN, and Infinity', () => {
  assert.equal(clampNormalizedCoord(0.25), 0.25);
  assert.equal(clampNormalizedCoord(-0.5), 0);
  assert.equal(clampNormalizedCoord(1.75), 1);
  assert.equal(clampNormalizedCoord(Number.NaN), 0.5);
  assert.equal(clampNormalizedCoord(Number.POSITIVE_INFINITY), 0.5);
});

test('2. clampZoomRatio enforces min/max bounds and rounds cleanly', () => {
  assert.equal(clampZoomRatio(2.3456, 1, 5), 2.35);
  assert.equal(clampZoomRatio(0.1, 1, 5), 1);
  assert.equal(clampZoomRatio(12, 1, 5), 5);
  assert.equal(clampZoomRatio(0.6, 0.5, 10), 0.6);
  assert.equal(clampZoomRatio(Number.NaN, 1, 4), 1);
});

test('3. clampExposureEv respects device range and rejects non-finite values', () => {
  assert.equal(clampExposureEv(1.234, -2, 2), 1.23);
  assert.equal(clampExposureEv(-5, -2, 2), -2);
  assert.equal(clampExposureEv(4.5, -2, 2), 2);
  assert.equal(clampExposureEv(Number.NaN, -2, 2), 0);
});

test('4. normalizeFlashMode allows off/on/auto and defaults invalid values to off', () => {
  assert.equal(normalizeFlashMode('on'), 'on');
  assert.equal(normalizeFlashMode('auto'), 'auto');
  assert.equal(normalizeFlashMode('off'), 'off');
  assert.equal(normalizeFlashMode('torch'), 'off');
  assert.equal(normalizeFlashMode(undefined), 'off');
});

test('5. normalizePermissionState maps known states and unknown fallbacks', () => {
  assert.equal(normalizePermissionState('granted'), 'granted');
  assert.equal(normalizePermissionState('denied'), 'denied');
  assert.equal(normalizePermissionState('prompt'), 'prompt');
  assert.equal(normalizePermissionState('restricted'), 'restricted');
  assert.equal(normalizePermissionState('weird'), 'unknown');
});

test('6. nativeCameraBridge safely reports unavailable on plain web runtime', async () => {
  resetEnv();
  assert.equal(nativeCameraBridge.isAvailable(), false);
  assert.equal(getNativeCameraEngineKind(), 'web');
  const caps = await nativeCameraBridge.getCameraCapabilities();
  assert.equal(caps.engine, 'web');
  assert.equal(caps.available, false);
  const perms = await nativeCameraBridge.checkPermissions();
  assert.equal(perms.camera, 'unknown');
});

test('7. Android Capacitor VibeVerseCamera plugin detection', async () => {
  setMockWindow({
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        VibeVerseCamera: {
          getCameraCapabilities: async () => ({
            available: true,
            supportsFrontCamera: true,
            supportsRearCamera: true,
            supportsFlash: true,
            supportsScreenFlashBrightness: true,
            supportsPauseResumeRecording: true,
            minZoom: 0.6,
            maxZoom: 8,
            devices: [],
          }),
        },
      },
    },
  });
  assert.equal(getNativeCameraEngineKind(), 'android-camerax');
  const caps = await nativeCameraBridge.getCameraCapabilities();
  assert.equal(caps.engine, 'android-camerax');
  assert.equal(caps.supportsPauseResumeRecording, true);
  assert.equal(caps.minZoom, 0.6);
  resetEnv();
});

test('8. iOS Capacitor VibeVerseCamera plugin detection reports honest pause/resume limit', async () => {
  setMockWindow({
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: {
        VibeVerseCamera: {
          getCameraCapabilities: async () => ({
            available: true,
            supportsFrontCamera: true,
            supportsRearCamera: true,
            supportsHeic: true,
            supportsScreenFlashBrightness: true,
            supportsPauseResumeRecording: false,
            devices: [],
          }),
        },
      },
    },
  });
  assert.equal(getNativeCameraEngineKind(), 'ios-avfoundation');
  const caps = await nativeCameraBridge.getCameraCapabilities();
  assert.equal(caps.engine, 'ios-avfoundation');
  assert.equal(caps.supportsHeic, true);
  assert.equal(caps.supportsPauseResumeRecording, false);
  resetEnv();
});

test('9. HarmonyOS ArkWeb VibeVerseHarmonyCameraBridge detection', async () => {
  setMockWindow({
    VibeVerseHarmonyCameraBridge: {
      getCameraCapabilities: () =>
        JSON.stringify({
          available: true,
          supportsFrontCamera: true,
          supportsRearCamera: true,
          supportsScreenFlashBrightness: true,
          devices: [{ id: 'cam-0', facing: 'environment', role: 'main', label: 'Back', minZoom: 1, maxZoom: 5, hasFlash: true, hasTorch: true }],
        }),
    },
  });
  assert.equal(getNativeCameraEngineKind(), 'harmonyos-camerakit');
  const caps = await nativeCameraBridge.getCameraCapabilities();
  assert.equal(caps.engine, 'harmonyos-camerakit');
  assert.equal(caps.devices.length, 1);
  assert.equal(caps.devices[0].id, 'cam-0');
  resetEnv();
});

test('10. Screen Flash executes exact phase ordering', async () => {
  const events: string[] = [];
  const res = await executeScreenFlashCapture({
    onPhaseChange: (phase: ScreenFlashPhase) => events.push(`phase:${phase}`),
    prepareBrightness: async () => {
      events.push('prepareBrightness');
      return { appliedBrightness: true, previousBrightness: 0.4 };
    },
    waitMs: async (ms: number) => {
      events.push(`wait:${ms}`);
    },
    capture: async () => {
      events.push('capture');
    },
    restoreBrightness: async () => {
      events.push('restoreBrightness');
      return true;
    },
    settleDelayMs: 180,
    holdAfterCaptureMs: 60,
  });

  assert.equal(res.ok, true);
  assert.equal(res.appliedBrightness, true);
  assert.deepEqual(events, [
    'phase:prepare',
    'phase:illuminating',
    'prepareBrightness',
    'phase:settling',
    'wait:180',
    'phase:capturing',
    'capture',
    'wait:60',
    'phase:restoring',
    'restoreBrightness',
    'phase:idle',
  ]);
});

test('11. Screen Flash always restores brightness and exits to idle when capture throws', async () => {
  const phases: ScreenFlashPhase[] = [];
  let restored = false;

  const res = await executeScreenFlashCapture({
    onPhaseChange: (p) => phases.push(p),
    prepareBrightness: async () => ({ appliedBrightness: true, previousBrightness: 0.3 }),
    waitMs: async () => {},
    capture: async () => {
      throw new Error('sensor busy');
    },
    restoreBrightness: async () => {
      restored = true;
      return true;
    },
  });

  assert.equal(res.ok, false);
  assert.equal(restored, true);
  assert.equal(phases[phases.length - 1], 'idle');
  assert.ok(phases.includes('restoring'));
});

test('12. Screen Flash continues with white illumination if prepareBrightness fails', async () => {
  let captured = false;
  let restored = false;
  const res = await executeScreenFlashCapture({
    onPhaseChange: () => {},
    prepareBrightness: async () => {
      throw new Error('window permission restricted');
    },
    waitMs: async () => {},
    capture: async () => {
      captured = true;
    },
    restoreBrightness: async () => {
      restored = true;
      return true;
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.appliedBrightness, false);
  assert.equal(captured, true);
  assert.equal(restored, true);
});

test('13. Screen Flash always finishes in idle even if restoreBrightness throws', async () => {
  const phases: ScreenFlashPhase[] = [];
  const res = await executeScreenFlashCapture({
    onPhaseChange: (p) => phases.push(p),
    prepareBrightness: async () => ({ appliedBrightness: true, previousBrightness: 0.5 }),
    waitMs: async () => {},
    capture: async () => {},
    restoreBrightness: async () => {
      throw new Error('restore failed');
    },
  });

  assert.equal(res.ok, true);
  assert.equal(phases[phases.length - 1], 'idle');
});

test('14. Screen Flash survives repeated consecutive captures cleanly', async () => {
  let activeCount = 0;
  let maxConcurrent = 0;
  let restoreCount = 0;

  for (let i = 0; i < 3; i++) {
    const res = await executeScreenFlashCapture({
      onPhaseChange: (p) => {
        if (p === 'illuminating') {
          activeCount++;
          maxConcurrent = Math.max(maxConcurrent, activeCount);
        }
        if (p === 'idle') activeCount = Math.max(0, activeCount - 1);
      },
      prepareBrightness: async () => ({ appliedBrightness: true, previousBrightness: 0.5 }),
      waitMs: async () => {},
      capture: async () => {},
      restoreBrightness: async () => {
        restoreCount++;
        return true;
      },
    });
    assert.equal(res.ok, true);
  }

  assert.equal(restoreCount, 3);
  assert.equal(activeCount, 0);
  assert.equal(maxConcurrent, 1);
});

test('15. Screen Flash clamps extreme settling/hold durations safely', async () => {
  const waits: number[] = [];
  await executeScreenFlashCapture({
    onPhaseChange: () => {},
    prepareBrightness: async () => ({ appliedBrightness: false, previousBrightness: null }),
    waitMs: async (ms) => {
      waits.push(ms);
    },
    capture: async () => {},
    restoreBrightness: async () => true,
    settleDelayMs: 5,
    holdAfterCaptureMs: 9999,
  });
  assert.deepEqual(waits, [40, 300]);
});

test('16. Rear flash mode does not mutate front-camera screen flash state', async () => {
  let lastFlashCall = '';
  let screenFlashCalls = 0;
  setMockWindow({
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        VibeVerseCamera: {
          setFlash: async (opts: { mode: string }) => {
            lastFlashCall = opts.mode;
            return { ok: true };
          },
          prepareScreenFlash: async () => {
            screenFlashCalls++;
            return { appliedBrightness: true };
          },
        },
      },
    },
  });

  await nativeCameraBridge.setFlash('auto');
  assert.equal(lastFlashCall, 'auto');
  assert.equal(screenFlashCalls, 0);
  resetEnv();
});

test('17. subscribeEvents receives HarmonyOS CustomEvents and cleans up on unsubscribe', () => {
  const target = new EventTarget();
  const received: NativeCameraEventPayload[] = [];
  setMockWindow({
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  });

  const unsub = nativeCameraBridge.subscribeEvents((ev) => received.push(ev));
  target.dispatchEvent(
    new CustomEvent('vibeverse-harmony-camera-event', {
      detail: { event: 'cameraReady', timestampMs: 123, data: { facing: 'user' } },
    })
  );
  assert.equal(received.length, 1);
  assert.equal(received[0].event, 'cameraReady');
  assert.equal(received[0].data?.facing, 'user');

  unsub();
  target.dispatchEvent(
    new CustomEvent('vibeverse-harmony-camera-event', {
      detail: { event: 'cameraError', timestampMs: 456, data: { code: 'test' } },
    })
  );
  assert.equal(received.length, 1);
  resetEnv();
});

test('18. pauseRecording/resumeRecording forward honest unsupported responses', async () => {
  setMockWindow({
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: {
        VibeVerseCamera: {
          pauseRecording: async () => ({
            ok: false,
            supported: false,
            reason: 'AVCaptureMovieFileOutput does not support pause/resume',
          }),
          resumeRecording: async () => ({
            ok: false,
            supported: false,
            reason: 'AVCaptureMovieFileOutput does not support pause/resume',
          }),
        },
      },
    },
  });

  const pauseRes = await nativeCameraBridge.pauseRecording();
  assert.equal(pauseRes.ok, false);
  assert.equal(pauseRes.supported, false);
  const resumeRes = await nativeCameraBridge.resumeRecording();
  assert.equal(resumeRes.ok, false);
  assert.equal(resumeRes.supported, false);
  resetEnv();
});

test('19. capturePhoto converts rejected native promises into structured error objects', async () => {
  setMockWindow({
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        VibeVerseCamera: {
          capturePhoto: async () => {
            throw new Error('Disk full');
          },
        },
      },
    },
  });

  const res = await nativeCameraBridge.capturePhoto({ facing: 'environment' });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'Disk full');
  assert.equal(res.savedToLibrary, false);
  resetEnv();
});

test('20. startRecording passes explicit includeAudio flag without implicit mic activation', async () => {
  let receivedPayload: Record<string, unknown> | null = null;
  setMockWindow({
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        VibeVerseCamera: {
          startRecording: async (payload: Record<string, unknown>) => {
            receivedPayload = payload;
            return { ok: true };
          },
        },
      },
    },
  });

  const res = await nativeCameraBridge.startRecording({ includeAudio: false, width: 1920, height: 1080, fps: 30 });
  assert.equal(res.ok, true);
  assert.equal((receivedPayload as { includeAudio?: boolean } | null)?.includeAudio, false);
  resetEnv();
});
