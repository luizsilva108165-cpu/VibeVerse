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
import type {
  ActualStreamReport,
  DetectedCameraDevice,
  PhotoResolutionTier,
  VideoFrameRateOption,
  VideoResolutionPresetId,
} from '../types/hardware';

export type CameraLifecycleState = 'idle' | 'initializing' | 'live' | 'error';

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

  const [facing, setFacing] = useState<CameraFacing>('environment');
  const [state, setState] = useState<CameraLifecycleState>('idle');
  const [error, setError] = useState<CameraErrorInfo | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [torchOn, setTorchOn] = useState(false);

  const [devices, setDevices] = useState<DetectedCameraDevice[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [streamReport, setStreamReport] = useState<ActualStreamReport | null>(null);
  const [startupDurationMs, setStartupDurationMs] = useState<number | null>(null);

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
    webCameraProvider.stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setStreamReport(null);
    setState('idle');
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
      setState('live');
      return report;
    },
    [opts]
  );

  const startCamera = useCallback(
    async (
      targetFacing: CameraFacing = facing,
      explicitDeviceId?: string | null
    ): Promise<ActualStreamReport | null> => {
      const requestId = ++startRequestIdRef.current;
      const startTs = performance.now();
      setState('initializing');
      setError(null);
      webCameraProvider.stopStream(streamRef.current);
      streamRef.current = null;
      setTorchOn(false);

      try {
        const desired = getDesiredDimensions();
        let chosenDeviceId: string | null = explicitDeviceId ?? null;

        // If switching/opening without explicit deviceId, check already-discovered list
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

        // Abort stale overlapping request immediately so duplicate camera streams never stay open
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
        setError(mapCameraError(err));
        setState('error');
        return null;
      }
    },
    [
      attachAndInspectStream,
      devices,
      facing,
      getDesiredDimensions,
      opts.preferredFrontCameraId,
      opts.preferredRearCameraId,
    ]
  );

  // Only auto-start if permission was ALREADY granted by the user in this browser.
  useEffect(() => {
    let active = true;
    queryCameraPermission().then((perm) => {
      if (active && perm === 'granted') {
        void startCamera(facing);
      }
    });
    return () => {
      active = false;
      webCameraProvider.stopStream(streamRef.current);
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    zoom,
    torchOn,
    capabilities,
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
  };
}
