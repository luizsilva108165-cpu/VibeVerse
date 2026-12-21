import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  mapCameraError,
  queryCameraPermission,
  setHardwareZoom,
  setTorchEnabled,
  tryApplyExposure,
  tryApplyFocusPoint,
  type CameraCapabilities,
  type CameraErrorInfo,
  type CameraFacing,
} from '../services/cameraService';
import {
  buildPhotoCapabilityInfo,
  buildVideoCapabilityMatrix,
  enrichDeviceWithStreamReport,
  getResolutionSpecById,
  webCameraProvider,
} from '../services/hardware/capabilityManager';
import {
  nativeCameraBridge,
  type NativeCameraCapabilities,
} from '../services/hardware/nativeCameraBridge';
import type {
  ActualStreamReport,
  DetectedCameraDevice,
  PhotoResolutionTier,
  VideoFrameRateOption,
  VideoResolutionPresetId,
} from '../types/hardware';

export type CameraLifecycleState = 'idle' | 'initializing' | 'live' | 'error';

const LAST_FACING_STORAGE_KEY = 'vibeverse_last_camera_facing';

function readInitialFacing(): CameraFacing {
  try {
    const saved = localStorage.getItem(LAST_FACING_STORAGE_KEY);
    if (saved === 'user' || saved === 'environment') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'environment';
}

export interface UseCameraOptions {
  fallbackResolution: '720p' | '1080p';
  preferredRearCameraId?: string | null;
  preferredFrontCameraId?: string | null;
  videoQualityPreset?: VideoResolutionPresetId;
  videoFrameRate?: VideoFrameRateOption;
  onCameraDisconnected?: () => void;
}

export function useCamera(optionsOrRes: '720p' | '1080p' | UseCameraOptions) {
  const opts: UseCameraOptions =
    typeof optionsOrRes === 'string'
      ? { fallbackResolution: optionsOrRes }
      : optionsOrRes;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startRequestIdRef = useRef<number>(0);
  const autoPromptAttemptedRef = useRef<boolean>(false);
  const shouldResumeOnVisibleRef = useRef<boolean>(false);
  const facingRef = useRef<CameraFacing>(readInitialFacing());

  const [facing, setFacing] = useState<CameraFacing>(() => facingRef.current);
  const [state, setState] = useState<CameraLifecycleState>('idle');
  const [error, setError] = useState<CameraErrorInfo | null>(null);
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [torchOn, setTorchOn] = useState(false);

  const [devices, setDevices] = useState<DetectedCameraDevice[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [streamReport, setStreamReport] = useState<ActualStreamReport | null>(null);
  const [startupDurationMs, setStartupDurationMs] = useState<number | null>(null);
  const [nativeCapabilities, setNativeCapabilities] = useState<NativeCameraCapabilities | null>(null);
  const nativeEngineKind = nativeCameraBridge.getEngineKind();

  const [capabilities, setCapabilities] = useState<CameraCapabilities>({
    hasMultipleCameras: false,
    supportsTorch: false,
    supportsZoom: false,
    minZoom: 1,
    maxZoom: 3,
    stepZoom: 0.1,
    maxFrameRate: 30,
    supportsHighFrameRate: false,
    supportsExposureCompensation: false,
    minExposure: -2,
    maxExposure: 2,
    supportsFocusMode: false,
  });

  useEffect(() => {
    facingRef.current = facing;
    try {
      localStorage.setItem(LAST_FACING_STORAGE_KEY, facing);
    } catch {
      // Ignore storage access errors
    }
  }, [facing]);

  const getDesiredDimensions = useCallback((): {
    width: number;
    height: number;
    fps: number;
  } => {
    const preset = opts.videoQualityPreset;
    const fps = opts.videoFrameRate || 30;
    if (preset && preset !== 'auto') {
      const spec = getResolutionSpecById(preset);
      return { width: spec.width, height: spec.height, fps };
    }
    return opts.fallbackResolution === '1080p'
      ? { width: 1920, height: 1080, fps }
      : { width: 1280, height: 720, fps };
  }, [opts.fallbackResolution, opts.videoFrameRate, opts.videoQualityPreset]);

  const stopCamera = useCallback(() => {
    shouldResumeOnVisibleRef.current = false;
    webCameraProvider.stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setStreamReport(null);
    setState('idle');
    if (nativeCameraBridge.isAvailable()) {
      void nativeCameraBridge.restoreScreenFlash();
    }
  }, []);

  const attachAndInspectStream = useCallback(
    async (stream: MediaStream) => {
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          opts.onCameraDisconnected?.();
        };
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }

      const discovered = await webCameraProvider.enumerateCameras();
      const report = await webCameraProvider.inspectActiveStream(stream, discovered);
      const enriched = enrichDeviceWithStreamReport(discovered, report);

      setDevices(enriched);
      setStreamReport(report);
      setActiveDeviceId(report.deviceId);

      setCapabilities({
        hasMultipleCameras: enriched.length > 1,
        supportsTorch: report.supportsTorch,
        supportsZoom: report.supportsZoom,
        minZoom: report.zoomMin,
        maxZoom: report.zoomMax,
        stepZoom: report.zoomStep,
        maxFrameRate: report.maxReportedFps,
        supportsHighFrameRate: report.maxReportedFps >= 55,
        supportsExposureCompensation: report.supportsExposureCompensation,
        minExposure: report.minExposure,
        maxExposure: report.maxExposure,
        supportsFocusMode: report.supportsFocusMode,
      });

      setZoom(1);
      setPermissionDenied(false);
      shouldResumeOnVisibleRef.current = true;
      setState('live');
      return report;
    },
    [opts]
  );

  const startCamera = useCallback(
    async (
      targetFacing: CameraFacing = facingRef.current,
      explicitDeviceId?: string | null
    ): Promise<ActualStreamReport | null> => {
      const requestId = ++startRequestIdRef.current;
      const startTs = performance.now();
      setState('initializing');
      setError(null);
      setPermissionDenied(false);
      webCameraProvider.stopStream(streamRef.current);
      streamRef.current = null;
      setTorchOn(false);

      try {
        // On native Android/iOS/HarmonyOS runtimes, ensure camera permission via the native engine first
        if (nativeCameraBridge.isAvailable()) {
          const perms = await nativeCameraBridge.checkPermissions();
          if (perms.camera === 'denied' || perms.camera === 'restricted') {
            if (requestId === startRequestIdRef.current) {
              setPermissionDenied(true);
              setError({
                code: 'permission-denied',
                title: 'Acesso à câmera bloqueado',
                message:
                  'Permita o acesso à câmera nas configurações do aparelho para abrir o visor ao vivo.',
              });
              setState('error');
            }
            return null;
          }
          if (perms.camera === 'prompt') {
            const reqStatus = await nativeCameraBridge.requestPermission('camera');
            if (reqStatus === 'denied' || reqStatus === 'restricted') {
              if (requestId === startRequestIdRef.current) {
                setPermissionDenied(true);
                setError({
                  code: 'permission-denied',
                  title: 'Permissão de câmera necessária',
                  message:
                    'Autorize o acesso à câmera nas configurações para fotografar e gravar vídeos no VibeVerse.',
                });
                setState('error');
              }
              return null;
            }
          }
        }

        const desired = getDesiredDimensions();
        let chosenDeviceId: string | null = explicitDeviceId ?? null;

        if (!chosenDeviceId && devices.length > 0) {
          if (targetFacing === 'environment') {
            const pref = opts.preferredRearCameraId
              ? devices.find((d) => d.deviceId === opts.preferredRearCameraId)
              : null;
            chosenDeviceId =
              pref?.deviceId || webCameraProvider.selectBestRearCamera(devices)?.deviceId || null;
          } else {
            const pref = opts.preferredFrontCameraId
              ? devices.find((d) => d.deviceId === opts.preferredFrontCameraId)
              : null;
            chosenDeviceId =
              pref?.deviceId || devices.find((d) => d.facing === 'user')?.deviceId || null;
          }
        }

        const stream = await webCameraProvider.openStream({
          facing: targetFacing,
          deviceId: chosenDeviceId,
          exactDeviceId: Boolean(explicitDeviceId),
          preferredWidth: desired.width,
          preferredHeight: desired.height,
          preferredFps: desired.fps,
        });

        if (requestId !== startRequestIdRef.current) {
          webCameraProvider.stopStream(stream);
          return null;
        }

        setFacing(targetFacing);
        const report = await attachAndInspectStream(stream);
        if (requestId === startRequestIdRef.current) {
          setStartupDurationMs(Math.round(performance.now() - startTs));
        }
        return report;
      } catch (err) {
        if (requestId !== startRequestIdRef.current) {
          return null;
        }
        const mapped = mapCameraError(err);
        if (mapped.code === 'permission-denied') {
          setPermissionDenied(true);
        }
        setError(mapped);
        setState('error');
        return null;
      }
    },
    [
      attachAndInspectStream,
      devices,
      getDesiredDimensions,
      opts.preferredFrontCameraId,
      opts.preferredRearCameraId,
    ]
  );

  // Query native capabilities & subscribe to native camera events once when available
  useEffect(() => {
    if (!nativeCameraBridge.isAvailable()) return;
    let active = true;
    void nativeCameraBridge.getCameraCapabilities().then((caps) => {
      if (active) setNativeCapabilities(caps);
    });
    const unsubscribe = nativeCameraBridge.subscribeEvents((ev) => {
      if (!active) return;
      if (ev.event === 'capabilitiesChanged') {
        void nativeCameraBridge.getCameraCapabilities().then((caps) => {
          if (active) setNativeCapabilities(caps);
        });
      } else if (ev.event === 'permissionChanged') {
        const perm = ev.data?.permission;
        const status = ev.data?.status;
        if (perm === 'camera' && (status === 'denied' || status === 'restricted')) {
          setPermissionDenied(true);
        } else if (perm === 'camera' && status === 'granted') {
          setPermissionDenied(false);
        }
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Auto-initialize the camera as the primary landing experience without spamming if denied.
  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      if (nativeCameraBridge.isAvailable()) {
        const perms = await nativeCameraBridge.checkPermissions();
        if (!active) return;
        if (perms.camera === 'denied' || perms.camera === 'restricted') {
          setPermissionDenied(true);
          setError({
            code: 'permission-denied',
            title: 'Acesso à câmera bloqueado',
            message:
              'Permita o acesso à câmera nas configurações do aparelho para abrir o visor ao vivo.',
          });
          setState('error');
          return;
        }
        if (!autoPromptAttemptedRef.current) {
          autoPromptAttemptedRef.current = true;
          void startCamera(facingRef.current);
        }
        return;
      }

      const perm = await queryCameraPermission();
      if (!active) return;
      if (perm === 'denied') {
        setPermissionDenied(true);
        setError({
          code: 'permission-denied',
          title: 'Acesso à câmera bloqueado',
          message:
            'Autorize o acesso à câmera nas configurações do navegador ou do aparelho para continuar.',
        });
        setState('error');
        return;
      }
      if (!autoPromptAttemptedRef.current) {
        autoPromptAttemptedRef.current = true;
        void startCamera(facingRef.current);
      }
    };

    void bootstrap();

    return () => {
      active = false;
      shouldResumeOnVisibleRef.current = false;
      webCameraProvider.stopStream(streamRef.current);
      streamRef.current = null;
      if (nativeCameraBridge.isAvailable()) {
        void nativeCameraBridge.restoreScreenFlash();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle foreground/background transitions gracefully
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (nativeCameraBridge.isAvailable()) {
          void nativeCameraBridge.restoreScreenFlash();
        }
        if (streamRef.current) {
          shouldResumeOnVisibleRef.current = true;
          webCameraProvider.stopStream(streamRef.current);
          streamRef.current = null;
          setTorchOn(false);
        }
      } else if (shouldResumeOnVisibleRef.current) {
        void queryCameraPermission().then((perm) => {
          if (perm === 'denied') {
            setPermissionDenied(true);
            setState('error');
            return;
          }
          void startCamera(facingRef.current);
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [startCamera]);

  const openPermissionSettings = useCallback(async (): Promise<boolean> => {
    if (nativeCameraBridge.isAvailable()) {
      return await nativeCameraBridge.openAppSettings();
    }
    return false;
  }, []);

  const prepareScreenFlash = useCallback(async () => {
    if (nativeCameraBridge.isAvailable()) {
      return await nativeCameraBridge.prepareScreenFlash();
    }
    return { appliedBrightness: false, previousBrightness: null };
  }, []);

  const restoreScreenFlash = useCallback(async () => {
    if (nativeCameraBridge.isAvailable()) {
      return await nativeCameraBridge.restoreScreenFlash();
    }
    return true;
  }, []);

  const switchCamera = useCallback(async () => {
    const nextFacing: CameraFacing = facing === 'environment' ? 'user' : 'environment';
    await startCamera(nextFacing);
  }, [facing, startCamera]);

  const selectCameraDevice = useCallback(
    async (deviceId: string): Promise<ActualStreamReport | null> => {
      if (deviceId === activeDeviceId && state === 'live') {
        return streamReport;
      }
      const target = devices.find((d) => d.deviceId === deviceId);
      const targetFacing: CameraFacing =
        target?.facing === 'user' ? 'user' : 'environment';
      return await startCamera(targetFacing, deviceId);
    },
    [activeDeviceId, devices, startCamera, state, streamReport]
  );

  const applyVideoConstraints = useCallback(
    async (target: {
      width: number;
      height: number;
      fps: VideoFrameRateOption;
    }): Promise<{ ok: boolean; actual?: ActualStreamReport }> => {
      const stream = streamRef.current;
      if (!stream || state !== 'live') return { ok: false };
      const ok = await webCameraProvider.applyConstraints(stream, {
        width: { ideal: target.width },
        height: { ideal: target.height },
        frameRate: { ideal: target.fps },
      });
      const report = await webCameraProvider.inspectActiveStream(stream, devices);
      setStreamReport(report);
      setDevices((prev) => enrichDeviceWithStreamReport(prev, report));
      setCapabilities((prev) => ({
        ...prev,
        maxFrameRate: report.maxReportedFps,
        supportsHighFrameRate: report.maxReportedFps >= 55,
      }));
      return { ok, actual: report };
    },
    [devices, state]
  );

  const captureNativeHighResPhoto = useCallback(
    async (tier: PhotoResolutionTier): Promise<Blob | null> => {
      if (!streamRef.current || state !== 'live') return null;
      return await webCameraProvider.tryCaptureHighResPhoto(streamRef.current, tier);
    },
    [state]
  );

  const applyZoom = useCallback(
    async (value: number) => {
      const maxZ = capabilities.supportsZoom ? capabilities.maxZoom : 3;
      const clamped = Math.max(1, Math.min(maxZ, value));
      setZoom(clamped);
      if (capabilities.supportsZoom) {
        await setHardwareZoom(streamRef.current, clamped);
      }
    },
    [capabilities]
  );

  const toggleTorch = useCallback(
    async (desired: boolean): Promise<boolean> => {
      if (!capabilities.supportsTorch || facing !== 'environment') {
        setTorchOn(false);
        return false;
      }
      const ok = await setTorchEnabled(streamRef.current, desired);
      setTorchOn(ok ? desired : false);
      return ok;
    },
    [capabilities.supportsTorch, facing]
  );

  const applyFocusPoint = useCallback(async (nx: number, ny: number): Promise<boolean> => {
    return await tryApplyFocusPoint(streamRef.current, nx, ny);
  }, []);

  const applyExposure = useCallback(async (ev: number): Promise<boolean> => {
    return await tryApplyExposure(streamRef.current, ev);
  }, []);

  const rearDevices = useMemo(
    () => devices.filter((d) => d.facing === 'environment'),
    [devices]
  );
  const frontDevices = useMemo(
    () => devices.filter((d) => d.facing === 'user'),
    [devices]
  );
  const activeDevice = useMemo(
    () => devices.find((d) => d.deviceId === activeDeviceId) || null,
    [activeDeviceId, devices]
  );

  const videoMatrix = useMemo(
    () => buildVideoCapabilityMatrix(streamReport),
    [streamReport]
  );
  const photoCapability = useMemo(
    () => buildPhotoCapabilityInfo(streamReport, activeDevice),
    [activeDevice, streamReport]
  );

  return {
    videoRef,
    streamRef,
    facing,
    state,
    error,
    permissionDenied,
    zoom,
    torchOn,
    capabilities,
    nativeCapabilities,
    nativeEngineKind,
    devices,
    rearDevices,
    frontDevices,
    activeDeviceId,
    activeDevice,
    streamReport,
    startupDurationMs,
    videoMatrix,
    photoCapability,
    startCamera,
    stopCamera,
    switchCamera,
    selectCameraDevice,
    applyVideoConstraints,
    captureNativeHighResPhoto,
    applyZoom,
    toggleTorch,
    applyFocusPoint,
    applyExposure,
    openPermissionSettings,
    prepareScreenFlash,
    restoreScreenFlash,
  };
}
