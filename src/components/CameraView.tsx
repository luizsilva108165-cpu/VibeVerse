import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  RotateCw,
  Images,
  RefreshCw,
  Upload,
  Sparkles,
  SlidersHorizontal,
  AlertCircle,
  Download,
  Save,
  Trash2,
  X,
  ScanFace,
  RotateCcw,
  Wand2,
  Pause,
  Play,
  Moon,
  Aperture,
  Grip,
  Settings,
} from 'lucide-react';
import type {
  AppSettings,
  AspectRatioKey,
  BeautySettings,
  CameraMode,
  CameraSimulationId,
  FlashMode,
  MediaItem,
  PortraitBlurLevel,
  SlowMoSpeed,
  StudioAdjustments,
  TimelapseIntervalSec,
  TimerSeconds,
} from '../types';
import type {
  AREngineStatus,
  ARLens,
  ARProvider,
  ARTrackingDiagnostics,
  TrackedFace,
} from '../types/ar';
import { getFilterById } from '../data/filters';
import { getEffectById } from '../data/effects';
import {
  getCameraSimulationById,
  playShutterSound,
} from '../data/cameraSimulations';
import { getARLensById } from '../data/arLenses';
import {
  CAPTURE_MODES,
  PORTRAIT_BLUR_LEVELS,
  SLOWMO_SPEEDS,
  TIMELAPSE_INTERVALS,
  getCaptureModeById,
  isLensCompatibleWithMode,
} from '../data/captureModes';
import { createDefaultARProvider } from '../services/ar/arProvider';
import {
  clearARParticles,
  renderAREffectsOnCanvas,
  type ARSourceCrop,
} from '../services/ar/arRenderer';
import {
  getRegisteredAIFilterDefinition,
  getRegisteredAILensDefinition,
} from '../services/aiEffectsRegistry';
import {
  applyAIFilterExtras,
  renderAILensOnCanvas,
} from '../services/aiLensRenderer';
import {
  hasActiveBeauty,
  hasLandmarkBeauty,
  renderBeautyOnCanvas,
} from '../services/beautyRenderer';
import {
  PortraitSegmenterService,
  type SegmentationStatus,
} from '../services/portraitSegmentation';
import { captureMultiFrameNight } from '../services/nightProcessor';
import { TimelapseCollector } from '../services/timelapseRecorder';
import {
  loadRecentEffects,
  pushRecentEffect,
  type RecentEffectRef,
} from '../services/vibePacksService';
import { useCamera } from '../hooks/useCamera';
import { useRecorder, type RecordedClip } from '../hooks/useRecorder';
import { WebGLFilterEngine } from '../services/filters/webglFilterEngine';
import {
  DEFAULT_STUDIO_ADJUSTMENTS,
  applyCameraSimulationProfile,
  getAspectRatioCss,
  getAspectRatioValue,
  mergeFilterAndAdjustments,
  renderProcessedFrame,
} from '../services/filterEngine';
import {
  buildExportFilename,
  canvasToBlob,
  triggerDownload,
} from '../services/exportService';
import { generateMediaId, saveMediaItem } from '../services/localMediaStore';
import { formatDuration } from '../services/mediaImportService';
import { formatDateStamp } from '../services/settingsService';
import {
  formatVideoQualityBadge,
  getResolutionSpecById,
} from '../services/hardware/capabilityManager';
import type {
  PhotoResolutionTier,
  VideoFrameRateOption,
  VideoResolutionPresetId,
} from '../types/hardware';
import { SliderControl } from './SliderControl';
import { RetractableEffectsPanel } from './camera/RetractableEffectsPanel';
import { CameraLibrarySheet } from './camera/CameraLibrarySheet';
import { VideoQualityPanel } from './camera/VideoQualityPanel';
import { LensSwitcherBar } from './camera/LensSwitcherBar';
import { CameraTopBar } from './camera/CameraTopBar';
import { SwipeableModeSelector } from './camera/SwipeableModeSelector';
import { SixDotSettingsDrawer } from './camera/SixDotSettingsDrawer';
import { LevelIndicator } from './camera/LevelIndicator';
import { CameraControlCapsule } from './camera/CameraControlCapsule';
import { ScreenFlashOverlay } from './camera/ScreenFlashOverlay';
import {
  executeScreenFlashCapture,
  type ScreenFlashPhase,
} from '../services/hardware/nativeCameraBridge';
import {
  AdaptivePerformanceManager,
  type PerformanceSnapshot,
} from '../services/performanceManager';
import { cameraSoundManager } from '../services/cameraSoundManager';
import {
  getHardwareLayoutInfo,
  setNativeVolumeZoomActive,
  subscribeVolumeKeyEvents,
  type HardwareLayoutInfo,
} from '../services/hardwareControlBridge';
import { DEFAULT_TOP_BAR_CONTROLS } from '../services/settingsService';
import { PostCaptureEnhancePill } from './camera/PostCaptureEnhancePill';
import type { PostCaptureEnhanceStatus } from '../types/aiPhoto';
import { savePhotoVersionRecord } from '../services/aiPhotoService';
import { enhancePhotoLocally } from '../services/imaging/LocalImageEnhancementService';
import { UnifiedEffectShutterBar } from './camera/UnifiedEffectShutterBar';
import { EffectsLibraryDrawer } from './camera/EffectsLibraryDrawer';
import {
  recordRecentEffectId,
  resolveActiveUnifiedEffectId,
} from '../services/effects/EffectRegistry';
import { resolveUnifiedSelectionPatch } from '../services/effects/EffectEngine';
import type { UnifiedEffectItem } from '../services/effects/EffectTypes';
import { ThreeAROverlayRenderer } from '../services/ar/three/ThreeAROverlayRenderer';
import type { ThreeDModelId } from '../services/ar/three/accessoryGeometryFactory';
import { FaceProfileMatcher } from '../services/effects/calibration/FaceProfileMatcher';
import type { FaceCalibrationProfile } from '../services/effects/calibration/FaceCalibrationTypes';
import { NewFaceDetectedPopup } from './calibration/NewFaceDetectedPopup';

interface CameraViewProps {
  settings: AppSettings;
  activeFilterId: string;
  activeEffectId: string;
  activeLensId: string;
  favoriteLensIds: string[];
  activeSimulationId: CameraSimulationId;
  favoriteCameraIds: CameraSimulationId[];
  beautySettings: BeautySettings;
  latestMediaItem: MediaItem | null;
  latestMediaUrl: string;
  requestedCameraMode?: CameraMode | null;
  onClearRequestedCameraMode?: () => void;
  onSelectFilter: (id: string) => void;
  onSelectEffect: (id: string) => void;
  onSelectLens: (id: string) => void;
  onToggleFavoriteLens: (id: string) => void;
  onSelectSimulation: (id: CameraSimulationId) => void;
  onToggleFavoriteCamera: (id: CameraSimulationId) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onMediaSaved: (item: MediaItem) => void;
  onCloseCamera: () => void;
  onOpenGallery: () => void;
  onOpenStudio: () => void;
  onOpenStyles: () => void;
  onOpenBeauty: () => void;
  onOpenEffects: () => void;
  onOpenSettings: () => void;
  onOpenAIStudio?: (sourceItem: MediaItem, enhancedItem?: MediaItem | null) => void;
  calibrationProfiles?: FaceCalibrationProfile[];
  activeCalibrationProfile?: FaceCalibrationProfile | null;
  onOpenCalibration?: () => void;
}

const ASPECT_RATIOS: AspectRatioKey[] = ['3:4', '1:1', '4:3', '9:16', '16:9'];
const TIMER_OPTIONS: TimerSeconds[] = [0, 3, 5, 10];
const ZOOM_STEPS = [1, 1.5, 2, 3];

function computeSourceCrop(
  sourceWidth: number,
  sourceHeight: number,
  aspectRatio: AspectRatioKey,
  digitalZoom: number
): { sx: number; sy: number; sw: number; sh: number; crop: ARSourceCrop; outW: number; outH: number } {
  const srcRatio = sourceWidth / sourceHeight;
  const targetRatio = getAspectRatioValue(aspectRatio);

  let scaleX = 1;
  let scaleY = 1;
  if (srcRatio > targetRatio) {
    scaleX = targetRatio / srcRatio;
  } else {
    scaleY = srcRatio / targetRatio;
  }

  const safeZoom = Math.max(1, Math.min(5, digitalZoom));
  scaleX /= safeZoom;
  scaleY /= safeZoom;

  const offsetX = (1 - scaleX) / 2;
  const offsetY = (1 - scaleY) / 2;

  const sx = offsetX * sourceWidth;
  const sy = offsetY * sourceHeight;
  const sw = scaleX * sourceWidth;
  const sh = scaleY * sourceHeight;

  const rawOutW = srcRatio > targetRatio ? sourceHeight * targetRatio : sourceWidth;
  const rawOutH = srcRatio > targetRatio ? sourceHeight : sourceWidth / targetRatio;

  return {
    sx,
    sy,
    sw,
    sh,
    crop: { offsetX, offsetY, scaleX, scaleY },
    outW: rawOutW,
    outH: rawOutH,
  };
}

function getARStatusLabel(status: AREngineStatus, arEnabled: boolean, faceCount: number): string {
  if (!arEnabled) return 'AR off';
  switch (status) {
    case 'loading-model':
      return 'Carregando AR…';
    case 'tracking':
      return faceCount > 1 ? `${faceCount} rostos` : 'Rosto detectado';
    case 'no-face':
      return 'Buscando rosto…';
    case 'unavailable':
    case 'error':
      return 'AR indisponível';
    default:
      return 'AR pronto';
  }
}

interface ViewfinderRect {
  width: number;
  height: number;
  top: number;
}

export function CameraView({
  settings,
  activeFilterId,
  activeEffectId,
  activeLensId,
  favoriteLensIds,
  activeSimulationId,
  favoriteCameraIds,
  beautySettings,
  latestMediaItem,
  latestMediaUrl,
  requestedCameraMode,
  onClearRequestedCameraMode,
  onSelectFilter,
  onSelectEffect,
  onSelectLens,
  onToggleFavoriteLens,
  onSelectSimulation,
  onToggleFavoriteCamera,
  onUpdateSettings,
  onMediaSaved,
  onOpenGallery,
  onOpenStudio,
  onOpenStyles,
  onOpenBeauty,
  onOpenEffects,
  onOpenSettings,
  onOpenAIStudio,
  calibrationProfiles = [],
  activeCalibrationProfile = null,
  onOpenCalibration,
}: CameraViewProps) {
  const videoPreset: VideoResolutionPresetId = settings.videoQualityPreset || 'auto';
  const videoFps: VideoFrameRateOption = settings.videoFrameRate || 30;
  const videoAuto: boolean = settings.videoAutoQuality ?? videoPreset === 'auto';
  const photoTier: PhotoResolutionTier = settings.photoResolutionTier || 'high';

  const {
    videoRef,
    facing,
    state: cameraState,
    error: cameraError,
    permissionDenied,
    zoom,
    torchOn,
    capabilities,
    rearDevices,
    activeDeviceId,
    activeDevice,
    streamReport,
    startupDurationMs,
    videoMatrix,
    photoCapability,
    startCamera,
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
  } = useCamera({
    fallbackResolution: settings.videoResolution,
    preferredRearCameraId: settings.preferredRearCameraId,
    preferredFrontCameraId: settings.preferredFrontCameraId,
    videoQualityPreset: videoAuto ? 'auto' : videoPreset,
    videoFrameRate: videoFps,
    onCameraDisconnected: () => {
      setStatusNote('Câmera desconectada. Tentando reconectar…');
    },
  });

  const {
    isRecording,
    isPaused: isRecordingPaused,
    durationSec: recordingSeconds,
    stats: recorderStats,
    error: recorderError,
    clearError: clearRecorderError,
    notifyFrame: notifyRecordedFrame,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
  } = useRecorder();

  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glEngineRef = useRef<WebGLFilterEngine | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const portraitScratchRef = useRef<HTMLCanvasElement | null>(null);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeARRendererRef = useRef<ThreeAROverlayRenderer | null>(null);
  const faceMatcherRef = useRef<FaceProfileMatcher>(new FaceProfileMatcher(8, 10));
  const popupCooldownUntilRef = useRef<number>(0);
  const [newFacePopupVisible, setNewFacePopupVisible] = useState(false);
  const calibrationProfilesRef = useRef<FaceCalibrationProfile[]>(calibrationProfiles);
  const activeCalibrationRef = useRef<FaceCalibrationProfile | null>(activeCalibrationProfile);
  calibrationProfilesRef.current = calibrationProfiles;
  activeCalibrationRef.current = activeCalibrationProfile;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const topToolbarRef = useRef<HTMLDivElement | null>(null);
  const bottomControlsRef = useRef<HTMLDivElement | null>(null);
  const arProviderRef = useRef<ARProvider | null>(null);
  const portraitSegmenterRef = useRef<PortraitSegmenterService | null>(null);
  const timelapseRef = useRef<TimelapseCollector | null>(null);
  const perfManagerRef = useRef<AdaptivePerformanceManager>(
    new AdaptivePerformanceManager(settings.performanceMode || 'auto')
  );
  const lastArDetectTsRef = useRef<number>(0);
  const lastFacesRef = useRef<TrackedFace[]>([]);
  const lastARStatusRef = useRef<AREngineStatus>('idle');
  const trackedFaceCountRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastBgCopyTsRef = useRef<number>(0);
  const lastRenderSigRef = useRef<string>('');
  const rafRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const holdTimerRef = useRef<number | null>(null);
  const enhancingRef = useRef<boolean>(false);
  const enhanceAbortRef = useRef<AbortController | null>(null);
  const [postCapturePhoto, setPostCapturePhoto] = useState<MediaItem | null>(null);
  const [postCaptureEnhanced, setPostCaptureEnhanced] = useState<MediaItem | null>(null);
  const [enhanceStatus, setEnhanceStatus] = useState<PostCaptureEnhanceStatus>('hidden');
  const [enhanceMessage, setEnhanceMessage] = useState<string | null>(null);
  const [effectsLibraryOpen, setEffectsLibraryOpen] = useState(false);

  const activeUnifiedEffectId = resolveActiveUnifiedEffectId({
    activeFilterId,
    activeLensId,
    activeEffectId,
  });

  const handleSelectUnifiedEffect = useCallback(
    (item: UnifiedEffectItem) => {
      const patch = resolveUnifiedSelectionPatch(item);
      onSelectFilter(patch.filterId);
      onSelectLens(patch.lensId);
      onSelectEffect(patch.effectId);
      if (item.id !== 'none') {
        recordRecentEffectId(item.id);
      }
    },
    [onSelectEffect, onSelectFilter, onSelectLens]
  );

  const registerPostCapturePhoto = useCallback((capturedItem: MediaItem) => {
    if (enhancingRef.current) return;
    setPostCapturePhoto(capturedItem);
    setPostCaptureEnhanced(null);
    setEnhanceMessage(null);
    setEnhanceStatus('visible');
  }, []);

  const runPostCaptureEnhance = useCallback(
    async (targetItem: MediaItem) => {
      if (enhancingRef.current) return;
      if (!targetItem.blob) {
        setEnhanceMessage('Imagem indisponível para melhoria');
        setEnhanceStatus('error');
        return;
      }

      enhancingRef.current = true;
      setEnhanceStatus('processing');
      setEnhanceMessage('Analisando foto no dispositivo…');

      const controller = new AbortController();
      enhanceAbortRef.current = controller;

      try {
        // 100% LOCAL VibeVerse Smart Enhance: zero network requests, zero cloud uploads, zero API keys
        const result = await enhancePhotoLocally(targetItem.blob, {
          mode: 'smart',
          signal: controller.signal,
          onProgress: (_stage, _pct, label) => {
            setEnhanceMessage(label);
          },
        });

        // Preserve original photo separately if auto-save was off
        if (!settings.autoSaveCaptures) {
          await saveMediaItem(targetItem);
          onMediaSaved(targetItem);
        }

        const enhancedItem: MediaItem = {
          id: generateMediaId('photo'),
          type: 'photo',
          title: `${targetItem.title} · Smart`,
          blob: result.blob,
          mimeType: result.mimeType,
          width: result.width,
          height: result.height,
          createdAt: Date.now(),
          favorite: false,
          edited: true,
          filterId: targetItem.filterId,
          effectId: targetItem.effectId,
          lensId: targetItem.lensId,
          simulationId: targetItem.simulationId,
          source: 'studio',
          sourceMediaId: targetItem.id,
        };

        await saveMediaItem(enhancedItem);
        savePhotoVersionRecord({
          id: generateMediaId('lver'),
          rootMediaId: targetItem.id,
          parentVersionId: null,
          mediaId: enhancedItem.id,
          kind: 'enhanced-local',
          label: `Smart Enhance (${result.engineUsed === 'webgl2' ? 'GPU' : 'Local'})`,
          modelUsed: `local-${result.engineUsed}-${result.profile}`,
          width: enhancedItem.width,
          height: enhancedItem.height,
          mimeType: enhancedItem.mimeType,
          sizeBytes: result.blob.size,
          createdAt: enhancedItem.createdAt,
          isGeneratedDetails: false,
        });
        onMediaSaved(enhancedItem);
        setPostCaptureEnhanced(enhancedItem);
        setEnhanceMessage('Foto melhorada (100% local)');
        setEnhanceStatus('success');
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          setEnhanceStatus('visible');
          setEnhanceMessage(null);
          return;
        }
        setEnhanceMessage('Falha ao melhorar foto localmente');
        setEnhanceStatus('error');
      } finally {
        enhancingRef.current = false;
        enhanceAbortRef.current = null;
      }
    },
    [onMediaSaved, settings.autoSaveCaptures]
  );

  const handleAcceptPostCaptureEnhance = useCallback(() => {
    if (!postCapturePhoto || enhancingRef.current) return;
    void runPostCaptureEnhance(postCapturePhoto);
  }, [postCapturePhoto, runPostCaptureEnhance]);

  useEffect(() => {
    return () => {
      enhanceAbortRef.current?.abort();
    };
  }, []);
  const holdRecordingRef = useRef<boolean>(false);

  const [mode, setMode] = useState<CameraMode>('photo');
  const [flashMode, setFlashMode] = useState<FlashMode>('off');
  const [timerSec, setTimerSec] = useState<TimerSeconds>(settings.defaultTimer);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>(settings.defaultAspectRatio);
  const [vfRect, setVfRect] = useState<ViewfinderRect | null>(null);
  const [filterIntensity, setFilterIntensity] = useState<number>(85);
  const [lensIntensity, setLensIntensity] = useState<number>(90);
  const [arEnabled, setArEnabled] = useState<boolean>(true);
  const [arStatus, setArStatus] = useState<AREngineStatus>('idle');
  const [trackedFaceCount, setTrackedFaceCount] = useState<number>(0);
  const [arDiagnostics, setArDiagnostics] = useState<ARTrackingDiagnostics | null>(null);
  const [perfSnapshot, setPerfSnapshot] = useState<PerformanceSnapshot | null>(null);
  const [sixDotOpen, setSixDotOpen] = useState<boolean>(false);
  const [diagDefaultOpen, setDiagDefaultOpen] = useState<boolean>(false);
  const [isPageHidden, setIsPageHidden] = useState<boolean>(false);
  // Strictly hidden by default; ONLY shown in response to a physical Android volume-button press.
  const [capsuleVisible, setCapsuleVisible] = useState<boolean>(false);
  const [hwLayout, setHwLayout] = useState<HardwareLayoutInfo | null>(null);
  const zoomRef = useRef<number>(zoom);
  const maxZoomRef = useRef<number>(capabilities.supportsZoom ? capabilities.maxZoom : 3);
  const volumeHoldTimerRef = useRef<number | null>(null);
  const capsuleDismissTimerRef = useRef<number | null>(null);
  const applyZoomRef = useRef(applyZoom);

  // Mode-specific states (Prompt 03.1)
  const [portraitBlurLevel, setPortraitBlurLevel] = useState<PortraitBlurLevel>('medium');
  const [segmentationStatus, setSegmentationStatus] = useState<SegmentationStatus>('idle');
  const [foodExposure, setFoodExposure] = useState<number>(0);
  const [foodBlurEnabled, setFoodBlurEnabled] = useState<boolean>(false);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);
  const [timelapseInterval, setTimelapseInterval] = useState<TimelapseIntervalSec>(1);
  const [timelapseActive, setTimelapseActive] = useState<boolean>(false);
  const [timelapsePaused, setTimelapsePaused] = useState<boolean>(false);
  const [timelapseFrames, setTimelapseFrames] = useState<number>(0);
  const [timelapseEncoding, setTimelapseEncoding] = useState<boolean>(false);
  const [slowMoSpeed, setSlowMoSpeed] = useState<SlowMoSpeed>(0.5);
  const [nightMultiFrame, setNightMultiFrame] = useState<boolean>(true);
  const [nightShadowLift, setNightShadowLift] = useState<number>(0.45);
  const [nightProgress, setNightProgress] = useState<string | null>(null);

  // Minimal Camera UI overlays (Prompt 03.2 + 03.3)
  const [effectsPanelOpen, setEffectsPanelOpen] = useState<boolean>(false);
  const [cameraLibraryOpen, setCameraLibraryOpen] = useState<boolean>(false);
  const [videoQualityOpen, setVideoQualityOpen] = useState<boolean>(false);
  const [recentEffects, setRecentEffects] = useState<RecentEffectRef[]>(() => loadRecentEffects());

  const [countdown, setCountdown] = useState<number | null>(null);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [screenFlashPhase, setScreenFlashPhase] = useState<ScreenFlashPhase>('idle');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [previewClip, setPreviewClip] = useState<{
    clip: RecordedClip;
    url: string;
    label?: string;
    playbackRate?: number;
  } | null>(null);

  const activeFilter = getFilterById(activeFilterId);
  const activeEffect = getEffectById(activeEffectId);
  const activeLens = getARLensById(activeLensId);
  const activeAIFilterDef = getRegisteredAIFilterDefinition(activeFilterId);
  const activeAILensDef = getRegisteredAILensDefinition(activeLensId);
  const activeSimulation = getCameraSimulationById(activeSimulationId);
  const activeModeMeta = getCaptureModeById(mode);
  const isLensActive =
    arEnabled &&
    activeLens.id !== 'ar-none' &&
    activeLens.availability === 'live' &&
    isLensCompatibleWithMode(activeLens, mode);
  const isBeautyActive = hasActiveBeauty(beautySettings);
  const isBeautyLandmarkActive = hasLandmarkBeauty(beautySettings);
  const needsFaceTracking =
    (isLensActive && activeLens.requiresFaceTracking) || isBeautyLandmarkActive;
  const hasActiveVisualEffect =
    activeFilter.id !== 'original' ||
    activeLens.id !== 'ar-none' ||
    activeEffect.id !== 'effect-none' ||
    isBeautyActive;

  const showTransientNote = useCallback((msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => {
      setStatusNote((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    if (recorderError) {
      showTransientNote(recorderError);
      clearRecorderError();
    }
  }, [recorderError, showTransientNote, clearRecorderError]);

  useEffect(() => {
    return () => {
      if (previewClip?.url) URL.revokeObjectURL(previewClip.url);
    };
  }, [previewClip]);

  useEffect(() => {
    perfManagerRef.current.setMode(settings.performanceMode || 'auto');
  }, [settings.performanceMode]);

  useEffect(() => {
    perfManagerRef.current.setRecording(isRecording);
    if (isRecording) {
      perfManagerRef.current.setRecordingFps(recorderStats.estimatedFps);
    }
  }, [isRecording, recorderStats.estimatedFps]);

  useEffect(() => {
    if (startupDurationMs !== null) {
      perfManagerRef.current.recordCameraStartupMs(startupDurationMs);
    }
  }, [startupDurationMs]);

  useEffect(() => {
    void perfManagerRef.current.refreshDeviceCapabilities();
    const timer = window.setInterval(() => {
      if (perfManagerRef.current.consumeMemoryCleanupSuggestion()) {
        portraitSegmenterRef.current?.releaseScratchBuffers();
        clearARParticles();
      }
      setPerfSnapshot(perfManagerRef.current.getSnapshot());
      if (arProviderRef.current?.getDiagnostics) {
        setArDiagnostics(arProviderRef.current.getDiagnostics());
      }
    }, 1000);
    const onVis = () => {
      setIsPageHidden(document.hidden);
      if (document.hidden) {
        portraitSegmenterRef.current?.releaseScratchBuffers();
      } else {
        void perfManagerRef.current.refreshDeviceCapabilities();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Keep refs synchronized without re-subscribing hardware listeners
  useEffect(() => {
    zoomRef.current = zoom;
    maxZoomRef.current = capabilities.supportsZoom ? capabilities.maxZoom : 3;
    applyZoomRef.current = applyZoom;
  }, [zoom, capabilities.supportsZoom, capabilities.maxZoom, applyZoom]);

  // Configure & preload native camera sound effects
  useEffect(() => {
    cameraSoundManager.configure({
      enabled: settings.shutterSoundEnabled,
      volume: (settings.cameraSoundVolume ?? 72) / 100,
    });
    cameraSoundManager.preload();
  }, [settings.shutterSoundEnabled, settings.cameraSoundVolume]);

  // Hardware-aware layout info + orientation adaptation
  useEffect(() => {
    const refreshLayout = () => {
      void getHardwareLayoutInfo().then(setHwLayout);
    };
    refreshLayout();
    window.addEventListener('orientationchange', refreshLayout);
    window.addEventListener('resize', refreshLayout);
    return () => {
      window.removeEventListener('orientationchange', refreshLayout);
      window.removeEventListener('resize', refreshLayout);
    };
  }, []);

  const scheduleCapsuleAutoDismiss = useCallback((delayMs = 3000) => {
    if (capsuleDismissTimerRef.current) {
      window.clearTimeout(capsuleDismissTimerRef.current);
    }
    capsuleDismissTimerRef.current = window.setTimeout(() => {
      setCapsuleVisible(false);
    }, delayMs);
  }, []);

  const stopVolumeHold = useCallback(() => {
    if (volumeHoldTimerRef.current) {
      window.clearInterval(volumeHoldTimerRef.current);
      volumeHoldTimerRef.current = null;
    }
  }, []);

  // Intercept physical Android volume keys ONLY while camera is live, visible, and enabled
  useEffect(() => {
    const volumeZoomActive =
      cameraState === 'live' &&
      !isPageHidden &&
      settings.volumeZoomEnabled !== false;

    void setNativeVolumeZoomActive(volumeZoomActive);

    if (!volumeZoomActive) {
      stopVolumeHold();
      setCapsuleVisible(false);
      return () => {
        void setNativeVolumeZoomActive(false);
      };
    }

    const stepZoom = (dir: 'up' | 'down', delta: number) => {
      const maxZ = Math.max(1.1, maxZoomRef.current);
      const next = Math.max(
        1,
        Math.min(maxZ, Number((zoomRef.current + (dir === 'up' ? delta : -delta)).toFixed(2)))
      );
      zoomRef.current = next;
      applyZoomRef.current(next);
    };

    const unsubscribe = subscribeVolumeKeyEvents((ev) => {
      if (ev.action === 'down' && (ev.key === 'up' || ev.key === 'down')) {
        if (capsuleDismissTimerRef.current) {
          window.clearTimeout(capsuleDismissTimerRef.current);
          capsuleDismissTimerRef.current = null;
        }
        if (settings.cameraControlCapsuleEnabled !== false) {
          setCapsuleVisible(true);
        }
        if (ev.repeatCount === 0) {
          stepZoom(ev.key, 0.15);
          stopVolumeHold();
          const dir = ev.key;
          volumeHoldTimerRef.current = window.setInterval(() => {
            stepZoom(dir, 0.08);
          }, 55);
        }
      } else if (ev.action === 'up' || ev.action === 'cancel') {
        stopVolumeHold();
        if (settings.cameraControlCapsuleEnabled !== false) {
          scheduleCapsuleAutoDismiss(ev.action === 'cancel' ? 400 : 3000);
        }
      }
    });

    return () => {
      unsubscribe();
      stopVolumeHold();
      if (capsuleDismissTimerRef.current) {
        window.clearTimeout(capsuleDismissTimerRef.current);
        capsuleDismissTimerRef.current = null;
      }
      void setNativeVolumeZoomActive(false);
    };
  }, [
    cameraState,
    isPageHidden,
    settings.volumeZoomEnabled,
    settings.cameraControlCapsuleEnabled,
    scheduleCapsuleAutoDismiss,
    stopVolumeHold,
  ]);

  useEffect(() => {
    return () => {
      arProviderRef.current?.dispose();
      arProviderRef.current = null;
      portraitSegmenterRef.current?.dispose();
      portraitSegmenterRef.current = null;
      threeARRendererRef.current?.dispose();
      threeARRendererRef.current = null;
      timelapseRef.current?.clear();
      timelapseRef.current = null;
      clearARParticles();
      if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (requestedCameraMode) {
      setMode(requestedCameraMode);
      onClearRequestedCameraMode?.();
    }
  }, [requestedCameraMode, onClearRequestedCameraMode]);

  useEffect(() => {
    if (mode !== 'portrait' || cameraState !== 'live') {
      portraitSegmenterRef.current?.releaseScratchBuffers();
      return;
    }
    let cancelled = false;
    if (!portraitSegmenterRef.current) {
      portraitSegmenterRef.current = new PortraitSegmenterService();
    }
    const seg = portraitSegmenterRef.current;
    if (seg.getStatus() === 'ready') {
      setSegmentationStatus('ready');
      return;
    }
    setSegmentationStatus('loading');
    seg.initialize().then((st) => {
      if (!cancelled) {
        setSegmentationStatus(st);
        if (st === 'unavailable' || st === 'error') {
          showTransientNote('Segmentação de pessoa indisponível neste dispositivo');
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode, cameraState, showTransientNote]);

  useEffect(() => {
    clearARParticles();
  }, [activeLensId]);

  // Adaptive Viewfinder geometry (Layer 2) — NEVER moves fixed controls (Layer 3)!
  // Shorter ratios (16:9, 4:3, 1:1) settle cleanly above the fixed controls over the blurred bg.
  // Taller portrait ratios (3:4, 9:16) expand down intentionally behind the translucent fixed controls.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateRect = () => {
      const stageW = stage.clientWidth;
      const stageH = stage.clientHeight;
      if (stageW <= 0 || stageH <= 0) return;

      const topBarH = topToolbarRef.current?.offsetHeight || 48;
      const bottomCtrlH = bottomControlsRef.current?.offsetHeight || 198;
      const padX = stageW < 340 ? 12 : 20;
      const topClear = topBarH + 34; // room for top toolbar + status/style chip row
      const bottomBleedPad = 8;

      const availW = Math.max(120, stageW - padX);
      const maxTotalH = Math.max(140, stageH - topClear - bottomBleedPad);
      const targetRatio = getAspectRatioValue(aspectRatio);

      // Size viewfinder within the full available area (can extend behind translucent bottom controls!)
      let w = availW;
      let h = w / targetRatio;
      if (h > maxTotalH) {
        h = maxTotalH;
        w = h * targetRatio;
      }

      // Vertically center within the clear window above the fixed bottom controls,
      // clamping gracefully so larger portrait ratios grow down behind the controls
      const clearZoneH = Math.max(h, stageH - topClear - bottomCtrlH - 10);
      let top = topClear + (clearZoneH - h) / 2;
      if (top < topClear) top = topClear;
      if (top + h > stageH - bottomBleedPad) {
        top = Math.max(topClear, stageH - bottomBleedPad - h);
      }

      setVfRect({
        width: Math.floor(w),
        height: Math.floor(h),
        top: Math.floor(top),
      });
    };

    updateRect();
    const ro = new ResizeObserver(updateRect);
    ro.observe(stage);
    if (topToolbarRef.current) ro.observe(topToolbarRef.current);
    if (bottomControlsRef.current) ro.observe(bottomControlsRef.current);
    return () => ro.disconnect();
  }, [aspectRatio]);

  // Lazy-initialize MediaPipe Face Landmarker when an AR lens OR Beauty Pro is active (reuses single stream)
  useEffect(() => {
    if (cameraState !== 'live' || !needsFaceTracking) {
      if (lastARStatusRef.current !== 'idle') {
        lastARStatusRef.current = 'idle';
        setArStatus('idle');
        setTrackedFaceCount(0);
      }
      lastFacesRef.current = [];
      return;
    }

    let cancelled = false;
    const ensureAR = async () => {
      if (!arProviderRef.current) {
        arProviderRef.current = createDefaultARProvider();
      }
      const provider = arProviderRef.current;
      if (lastARStatusRef.current !== 'tracking' && lastARStatusRef.current !== 'no-face') {
        lastARStatusRef.current = 'loading-model';
        setArStatus('loading-model');
      }
      try {
        await provider.initialize('VIDEO', Math.max(2, activeLens.maxFaces || 2));
        if (!cancelled) {
          lastARStatusRef.current = 'ready';
          setArStatus('ready');
        }
      } catch (err) {
        perfManagerRef.current.recordError('ar-init', err);
        if (!cancelled) {
          lastARStatusRef.current = 'error';
          setArStatus('error');
          if (isLensActive) {
            showTransientNote('Não foi possível carregar o rastreamento AR');
          }
        }
      }
    };

    void ensureAR();
    return () => {
      cancelled = true;
    };
  }, [cameraState, needsFaceTracking, isLensActive, activeLens.maxFaces, showTransientNote]);

  // Initialize / dispose WebGL filter engine with the sharp viewfinder canvas
  useEffect(() => {
    if (cameraState !== 'live') {
      glEngineRef.current?.dispose();
      glEngineRef.current = null;
      return;
    }

    const canvas = glCanvasRef.current;
    if (!canvas) return;

    const engine = new WebGLFilterEngine(canvas, { preserveDrawingBuffer: false });
    glEngineRef.current = engine;
    lastVideoTimeRef.current = -1;
    lastBgCopyTsRef.current = 0;

    return () => {
      engine.dispose();
      glEngineRef.current = null;
    };
  }, [cameraState]);

  // Single unified live processing pipeline:
  // Video -> MediaPipe / Portrait Segmentation -> WebGL Filter -> Sharp Viewfinder (Layer 2)
  // Low-res blit -> Full-screen blurred Background (Layer 1)
  useEffect(() => {
    if (cameraState !== 'live' || isPageHidden) return;

    if (!workCanvasRef.current) {
      workCanvasRef.current = document.createElement('canvas');
    }
    if (!portraitScratchRef.current) {
      portraitScratchRef.current = document.createElement('canvas');
    }

    const modeAdjustments: StudioAdjustments = {
      ...DEFAULT_STUDIO_ADJUSTMENTS,
      exposure:
        (mode === 'night' ? 14 : 0) +
        (mode === 'food' ? Math.round(foodExposure * 24) : 0),
      shadows: mode === 'night' ? Math.round(nightShadowLift * 48) : 0,
      highlights: mode === 'night' ? -10 : 0,
      temperature: mode === 'food' ? 8 : 0,
      clarity: mode === 'food' ? 10 : 0,
      saturation: mode === 'food' ? 6 : 0,
    };

    const renderLoop = (now: number) => {
      const video = videoRef.current;
      const canvas = glCanvasRef.current;
      const work = workCanvasRef.current;
      const pScratch = portraitScratchRef.current;

      if (video && canvas && work && pScratch && video.readyState >= 2 && video.videoWidth > 0) {
        const renderSig = `${activeFilter.id}:${filterIntensity}:${activeEffect.id}:${activeLens.id}:${lensIntensity}:${mode}:${aspectRatio}:${zoom.toFixed(2)}:${facing}:${settings.mirrorFrontCamera ? 1 : 0}:${activeSimulation.id}:${portraitBlurLevel}:${segmentationStatus}:${isRecording ? 1 : 0}`;
        const videoTime = video.currentTime;
        const isDuplicateFrame =
          videoTime === lastVideoTimeRef.current &&
          renderSig === lastRenderSigRef.current &&
          !isLensActive &&
          activeEffect.id === 'effect-none';

        if (!isDuplicateFrame) {
          lastVideoTimeRef.current = videoTime;
          lastRenderSigRef.current = renderSig;

          const frameStart = performance.now();
          let gpuSubmitMs = 0;
          const budget = perfManagerRef.current.getBudget();
          const baseParams = mergeFilterAndAdjustments(
            activeFilter,
            filterIntensity,
            modeAdjustments,
            beautySettings
          );
          const params = applyCameraSimulationProfile(baseParams, activeSimulation);
          const mirrorX = facing === 'user' && settings.mirrorFrontCamera;
          const effectiveZoom = capabilities.supportsZoom ? 1 : zoom;
          const timeSec = now / 1000;
          const usePortraitSeg =
            mode === 'portrait' &&
            segmentationStatus === 'ready' &&
            portraitSegmenterRef.current !== null &&
            budget.allowPortraitBlur;
          const hasAIFilterExtras = Boolean(
            activeAIFilterDef &&
              (activeAIFilterDef.filter.blur > 0.35 ||
                activeAIFilterDef.filter.focusBlur > 4 ||
                activeAIFilterDef.filter.colorGradeStrength > 0.5 ||
                (activeAIFilterDef.filter.shadowTintHex && activeAIFilterDef.filter.shadowTintHex !== '#1B1E23') ||
                (activeAIFilterDef.filter.highlightTintHex && activeAIFilterDef.filter.highlightTintHex !== '#F0F1F3'))
          );
          const needsWorkCanvas =
            isLensActive || isBeautyLandmarkActive || usePortraitSeg || hasAIFilterExtras;
          const needsPixelReadback =
            (isLensActive && activeLens.warpMode !== 'none') || hasAIFilterExtras;

          if (needsWorkCanvas) {
            const { sx, sy, sw, sh, crop, outW, outH } = computeSourceCrop(
              video.videoWidth,
              video.videoHeight,
              aspectRatio,
              effectiveZoom
            );
            const maxWorkDim = usePortraitSeg
              ? Math.min(640, budget.previewWorkMaxDim)
              : budget.previewWorkMaxDim;
            const down = Math.min(1, maxWorkDim / Math.max(outW, outH));
            const workW = Math.max(2, Math.round(outW * down));
            const workH = Math.max(2, Math.round(outH * down));

            if (work.width !== workW || work.height !== workH) {
              work.width = workW;
              work.height = workH;
            }

            const wctx = work.getContext('2d', { willReadFrequently: needsPixelReadback });
            if (wctx) {
              wctx.save();
              if (mirrorX) {
                wctx.translate(workW, 0);
                wctx.scale(-1, 1);
              }
              wctx.drawImage(video, sx, sy, sw, sh, 0, 0, workW, workH);
              wctx.restore();

              let sourceForFilter: HTMLCanvasElement = work;

              // Real MediaPipe person segmentation background blur (downscaled bokeh pass for speed)
              if (usePortraitSeg && portraitSegmenterRef.current) {
                const segOk = portraitSegmenterRef.current.applyPortraitBlur({
                  sourceCanvas: work,
                  targetCanvas: pScratch,
                  videoElement: video,
                  timestampMs: now,
                  level: portraitBlurLevel,
                  minInferenceIntervalMs: budget.portraitInferenceIntervalMs,
                  blurScale: budget.portraitBlurScale,
                });
                if (segOk) {
                  sourceForFilter = pScratch;
                }
              }

              if (needsFaceTracking || isLensActive) {
                let faces: TrackedFace[] = lastFacesRef.current;
                if (
                  needsFaceTracking &&
                  arProviderRef.current &&
                  now - lastArDetectTsRef.current >= budget.arTrackingIntervalMs
                ) {
                  lastArDetectTsRef.current = now;
                  faces = arProviderRef.current.detectForVideo(video, now);
                  lastFacesRef.current = faces;
                  const nextStatus: AREngineStatus = faces.length > 0 ? 'tracking' : 'no-face';
                  if (
                    lastARStatusRef.current === 'ready' ||
                    lastARStatusRef.current === 'tracking' ||
                    lastARStatusRef.current === 'no-face'
                  ) {
                    if (nextStatus !== lastARStatusRef.current) {
                      lastARStatusRef.current = nextStatus;
                      setArStatus(nextStatus);
                      trackedFaceCountRef.current = faces.length;
                      setTrackedFaceCount(faces.length);
                    } else if (faces.length !== trackedFaceCountRef.current) {
                      trackedFaceCountRef.current = faces.length;
                      setTrackedFaceCount(faces.length);
                    }
                  }
                }

                if (faces.length > 0) {
                  const sctx = sourceForFilter.getContext('2d', {
                    willReadFrequently: needsPixelReadback,
                  });
                  if (sctx) {
                    if (isBeautyLandmarkActive) {
                      renderBeautyOnCanvas(sctx, workW, workH, faces, beautySettings, {
                        mirrored: mirrorX,
                        sourceCrop: crop,
                        timeSeconds: timeSec,
                      });
                    }
                    if (isLensActive) {
                      if (activeAILensDef) {
                        renderAILensOnCanvas({
                          ctx: sctx,
                          width: workW,
                          height: workH,
                          faces,
                          definition: activeAILensDef,
                          intensityPct: lensIntensity,
                          mirrored: mirrorX,
                          timeSeconds: timeSec,
                          sourceCrop: crop,
                        });
                      } else {
                        const modelId = activeLens.threeDModelId as ThreeDModelId | undefined;
                        if (modelId && activeLens.layers.includes('three-d-accessory')) {
                          if (!threeARRendererRef.current) {
                            threeARRendererRef.current = new ThreeAROverlayRenderer();
                          }
                          threeARRendererRef.current.compositeOntoCanvas(
                            sctx,
                            workW,
                            workH,
                            faces,
                            modelId,
                            {
                              intensity: Math.max(0.25, lensIntensity / 100),
                              mirrored: mirrorX,
                              timeSeconds: timeSec,
                              sourceCrop: {
                                sx,
                                sy,
                                sw,
                                sh,
                                srcW: video.videoWidth || workW,
                                srcH: video.videoHeight || workH,
                              },
                              calibration: activeCalibrationRef.current?.anchorOffsets,
                            }
                          );
                        } else {
                          renderAREffectsOnCanvas({
                            ctx: sctx,
                            width: workW,
                            height: workH,
                            faces,
                            lens: activeLens,
                            intensityPct: lensIntensity,
                            mirrored: mirrorX,
                            timeSeconds: timeSec,
                            sourceCrop: crop,
                          });
                        }
                      }
                      // Lightweight multi-frame second-person check when calibrated profiles exist
                      const savedProfiles = calibrationProfilesRef.current;
                      if (
                        savedProfiles.length > 0 &&
                        !isRecording &&
                        Date.now() > popupCooldownUntilRef.current
                      ) {
                        const match = faceMatcherRef.current.evaluate(faces, savedProfiles);
                        if (match.shouldOfferCalibration) {
                          setNewFacePopupVisible(true);
                        }
                      }
                    }
                  }
                }
              }

              if (hasAIFilterExtras && activeAIFilterDef) {
                const ectx = sourceForFilter.getContext('2d', { willReadFrequently: true });
                if (ectx) {
                  applyAIFilterExtras(ectx, workW, workH, activeAIFilterDef.filter, filterIntensity);
                }
              }

              const engine = glEngineRef.current;
              const gpuT0 = performance.now();
              if (engine && engine.isAvailable()) {
                engine.render({
                  source: sourceForFilter,
                  sourceWidth: workW,
                  sourceHeight: workH,
                  aspectRatio: 'original',
                  zoom: 1,
                  mirrorHorizontal: false,
                  params,
                  effect: activeEffect.status === 'live' ? activeEffect : undefined,
                  effectIntensity: activeEffect.defaultIntensity,
                  timeSeconds: timeSec,
                  maxDimension: budget.previewMaxDim,
                });
              } else {
                renderProcessedFrame({
                  source: sourceForFilter,
                  targetCanvas: canvas,
                  sourceWidth: workW,
                  sourceHeight: workH,
                  aspectRatio: 'original',
                  zoom: 1,
                  mirrorHorizontal: false,
                  params,
                  effect: activeEffect.status === 'live' ? activeEffect : undefined,
                  effectIntensity: activeEffect.defaultIntensity,
                  maxDimension: budget.previewMaxDim,
                  timeSeconds: timeSec,
                });
              }
              gpuSubmitMs = performance.now() - gpuT0;
            }
          } else {
            const engine = glEngineRef.current;
            const gpuT0 = performance.now();
            if (engine && engine.isAvailable()) {
              engine.render({
                source: video,
                sourceWidth: video.videoWidth,
                sourceHeight: video.videoHeight,
                aspectRatio,
                zoom: effectiveZoom,
                mirrorHorizontal: mirrorX,
                params,
                effect: activeEffect.status === 'live' ? activeEffect : undefined,
                effectIntensity: activeEffect.defaultIntensity,
                timeSeconds: timeSec,
                maxDimension: budget.previewMaxDim,
              });
            } else {
              renderProcessedFrame({
                source: video,
                targetCanvas: canvas,
                sourceWidth: video.videoWidth,
                sourceHeight: video.videoHeight,
                aspectRatio,
                zoom: effectiveZoom,
                mirrorHorizontal: mirrorX,
                params,
                effect: activeEffect.status === 'live' ? activeEffect : undefined,
                effectIntensity: activeEffect.defaultIntensity,
                maxDimension: budget.previewMaxDim,
                timeSeconds: timeSec,
              });
            }
            gpuSubmitMs = performance.now() - gpuT0;
          }

          // Throttled low-res copy of the SAME processed frame to Layer 1 blurred background.
          // Always preserved visually, while avoiding expensive per-frame WebGL->2D stalls on Android WebView.
          const bgCanvas = bgCanvasRef.current;
          if (
            bgCanvas &&
            canvas.width > 0 &&
            canvas.height > 0 &&
            now - lastBgCopyTsRef.current >= budget.bgCanvasUpdateIntervalMs
          ) {
            lastBgCopyTsRef.current = now;
            const bgW = 144;
            const bgH = Math.max(81, Math.round((canvas.height / canvas.width) * bgW));
            if (bgCanvas.width !== bgW || bgCanvas.height !== bgH) {
              bgCanvas.width = bgW;
              bgCanvas.height = bgH;
            }
            const bctx = bgCanvas.getContext('2d');
            if (bctx) {
              bctx.drawImage(canvas, 0, 0, bgW, bgH);
            }
          }

          // Clean video recording buffer (NEVER contains background blur or UI layers)
          if (isRecording && compositeCanvasRef.current) {
            const comp = compositeCanvasRef.current;
            if (comp.width !== canvas.width || comp.height !== canvas.height) {
              comp.width = canvas.width;
              comp.height = canvas.height;
            }
            const cctx = comp.getContext('2d');
            if (cctx) {
              cctx.drawImage(canvas, 0, 0);
              if (settings.dateStampEnabled) {
                const stamp = formatDateStamp(new Date(), settings.dateStampFormat);
                const fs = Math.max(14, Math.round(Math.min(comp.width, comp.height) * 0.036));
                cctx.save();
                cctx.font = `500 ${fs}px "IBM Plex Mono", monospace`;
                cctx.textAlign = 'right';
                cctx.textBaseline = 'bottom';
                cctx.shadowColor = 'rgba(255, 118, 42, 0.72)';
                cctx.shadowBlur = fs * 0.35;
                cctx.fillStyle = '#FFB46E';
                cctx.fillText(stamp, comp.width - fs * 1.1, comp.height - fs * 0.9);
                cctx.restore();
              }
              notifyRecordedFrame();
            }
          }
          perfManagerRef.current.recordFrame(now, performance.now() - frameStart, gpuSubmitMs);
        }
      }

      rafRef.current = requestAnimationFrame(renderLoop);
    };

    rafRef.current = requestAnimationFrame(renderLoop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [
    cameraState,
    isPageHidden,
    videoRef,
    mode,
    portraitBlurLevel,
    segmentationStatus,
    foodExposure,
    nightShadowLift,
    activeSimulation,
    activeFilter,
    activeEffect,
    activeLens,
    isLensActive,
    isBeautyLandmarkActive,
    needsFaceTracking,
    lensIntensity,
    beautySettings,
    filterIntensity,
    facing,
    settings.mirrorFrontCamera,
    settings.dateStampEnabled,
    settings.dateStampFormat,
    aspectRatio,
    zoom,
    capabilities.supportsZoom,
    isRecording,
    notifyRecordedFrame,
  ]);

  const handleSelectSimulation = (simId: CameraSimulationId) => {
    const sim = getCameraSimulationById(simId);
    onSelectSimulation(sim.id);
    onSelectFilter(sim.defaultFilterId);
    const preset = getFilterById(sim.defaultFilterId);
    if (sim.isDefault) {
      setFilterIntensity(100);
      onSelectEffect('effect-none');
      if (settings.dateStampEnabled || settings.includeBorderInExport) {
        onUpdateSettings({
          dateStampEnabled: false,
          includeBorderInExport: false,
        });
      }
    } else {
      setFilterIntensity(preset.defaultIntensity ?? 85);
    }
    setAspectRatio(sim.defaultAspectRatio);
    // Keep current camera stream intact; if current mode isn't listed for this camera, smoothly switch mode
    if (!sim.supportedModes.includes(mode) && sim.supportedModes.length > 0) {
      const nextMode = sim.supportedModes.includes('photo')
        ? 'photo'
        : sim.supportedModes[0];
      setMode(nextMode);
    }
    showTransientNote(
      sim.isDefault ? 'Câmera Original ativada' : `Câmera: ${sim.name}`
    );
  };

  const handleSelectLensFromUI = (lens: ARLens) => {
    if (lens.availability === 'external-sdk') {
      showTransientNote(lens.availabilityNote || 'Requer SDK externo');
      return;
    }
    setArEnabled(true);
    onSelectLens(lens.id);
    setLensIntensity(lens.id === 'ar-none' ? 0 : lens.defaultIntensity);
    if (lens.id !== 'ar-none') {
      setRecentEffects(pushRecentEffect({ kind: 'lens', id: lens.id }));
    }
    if (lens.recommendedFilterId && activeFilterId === 'original') {
      onSelectFilter(lens.recommendedFilterId);
    }
  };

  const handleSelectFilterWithDefault = (id: string) => {
    onSelectFilter(id);
    const preset = getFilterById(id);
    if (id === 'original') {
      setFilterIntensity(100);
    } else {
      setFilterIntensity(preset.defaultIntensity ?? 85);
      setRecentEffects(pushRecentEffect({ kind: 'filter', id }));
    }
  };

  const handleSelectEffectWithRecent = (id: string) => {
    onSelectEffect(id);
    if (id !== 'effect-none') {
      setRecentEffects(pushRecentEffect({ kind: 'effect', id }));
    }
  };

  const handleResetOriginal = () => {
    onSelectFilter('original');
    onSelectLens('ar-none');
    onSelectEffect('effect-none');
    setFilterIntensity(100);
    setLensIntensity(0);
  };

  const handleCycleFlash = async () => {
    if (!capabilities.supportsTorch || facing !== 'environment') {
      setFlashMode('off');
      showTransientNote('Flash físico não suportado neste dispositivo');
      return;
    }
    const next: FlashMode = flashMode === 'off' ? 'on' : flashMode === 'on' ? 'auto' : 'off';
    setFlashMode(next);
    const ok = await toggleTorch(next === 'on');
    if (!ok && next === 'on') {
      showTransientNote('Lanterna indisponível na câmera atual');
    }
  };

  const handleCycleScreenFlash = () => {
    const current: FlashMode = settings.screenFlashMode || 'auto';
    const next: FlashMode = current === 'off' ? 'on' : current === 'on' ? 'auto' : 'off';
    onUpdateSettings({ screenFlashMode: next });
    showTransientNote(
      next === 'on'
        ? 'Flash de tela frontal ativado'
        : next === 'auto'
          ? 'Flash de tela frontal automático'
          : 'Flash de tela frontal desativado'
    );
  };

  const handleCycleTimer = () => {
    const idx = TIMER_OPTIONS.indexOf(timerSec);
    setTimerSec(TIMER_OPTIONS[(idx + 1) % TIMER_OPTIONS.length]);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoom;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = dist / pinchStartDistRef.current;
      const maxZ = capabilities.supportsZoom ? capabilities.maxZoom : 3;
      const nextZoom = Math.max(1, Math.min(maxZ, Number((pinchStartZoomRef.current * scale).toFixed(2))));
      applyZoom(nextZoom);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
    }
  };

  const handleViewfinderTap = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (cameraState !== 'live') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setFocusPoint({ x: nx * 100, y: ny * 100 });
    window.setTimeout(() => {
      setFocusPoint((prev) =>
        prev && Math.abs(prev.x - nx * 100) < 1 && Math.abs(prev.y - ny * 100) < 1 ? null : prev
      );
    }, 1100);
    const ok = await applyFocusPoint(nx, ny);
    if (!ok && mode === 'food') {
      showTransientNote('Foco automático ativo (hardware sem ponto manual)');
    }
  };

  const performPhotoCapture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || cameraState !== 'live' || isCapturing) return;

    setIsCapturing(true);
    const captureSingleFrame = async () => {
      const modeAdjustments: StudioAdjustments = {
        ...DEFAULT_STUDIO_ADJUSTMENTS,
        exposure:
          (mode === 'night' ? 14 : 0) +
          (mode === 'food' ? Math.round(foodExposure * 24) : 0),
        shadows: mode === 'night' ? Math.round(nightShadowLift * 48) : 0,
        highlights: mode === 'night' ? -10 : 0,
        temperature: mode === 'food' ? 8 : 0,
        clarity: mode === 'food' ? 10 : 0,
        saturation: mode === 'food' ? 6 : 0,
      };

      // Clean export strictly from processed camera source (never includes blur bg or UI)
      const captureCanvas = document.createElement('canvas');
      const baseParams = mergeFilterAndAdjustments(
        activeFilter,
        filterIntensity,
        modeAdjustments,
        beautySettings
      );
      const params = applyCameraSimulationProfile(baseParams, activeSimulation);
      const mirrorX = facing === 'user' && settings.mirrorFrontCamera;
      const effectiveZoom = capabilities.supportsZoom ? 1 : zoom;

      let sourceForFilter: HTMLVideoElement | HTMLCanvasElement = video;
      let srcW = video.videoWidth;
      let srcH = video.videoHeight;
      let outRatio: AspectRatioKey | 'original' = aspectRatio;
      let outZoom = effectiveZoom;
      let outMirror = mirrorX;

      if (mode === 'night' && nightMultiFrame) {
        const { sx, sy, sw, sh, outW, outH } = computeSourceCrop(
          video.videoWidth,
          video.videoHeight,
          aspectRatio,
          effectiveZoom
        );
        const capDown = Math.min(1, 1440 / Math.max(outW, outH));
        const cw = Math.max(2, Math.round(outW * capDown));
        const ch = Math.max(2, Math.round(outH * capDown));
        const grabCanvas = document.createElement('canvas');
        grabCanvas.width = cw;
        grabCanvas.height = ch;
        const gctx = grabCanvas.getContext('2d', { willReadFrequently: true });
        if (gctx) {
          const refreshFrame = () => {
            gctx.save();
            gctx.clearRect(0, 0, cw, ch);
            if (mirrorX) {
              gctx.translate(cw, 0);
              gctx.scale(-1, 1);
            }
            gctx.drawImage(video, sx, sy, sw, sh, 0, 0, cw, ch);
            gctx.restore();
          };
          setNightProgress('1/4');
          const nightMerged = await captureMultiFrameNight({
            sourceCanvas: grabCanvas,
            refreshFrame,
            frameCount: 4,
            intervalMs: 85,
            shadowLift: nightShadowLift,
            onProgress: (cur, total) => setNightProgress(`${cur}/${total}`),
          });
          setNightProgress(null);
          sourceForFilter = nightMerged;
          srcW = cw;
          srcH = ch;
          outRatio = 'original';
          outZoom = 1;
          outMirror = false;
        }
      } else if (
        isLensActive ||
        isBeautyLandmarkActive ||
        Boolean(activeAIFilterDef) ||
        (mode === 'portrait' && segmentationStatus === 'ready' && portraitSegmenterRef.current)
      ) {
        const { sx, sy, sw, sh, crop, outW, outH } = computeSourceCrop(
          video.videoWidth,
          video.videoHeight,
          aspectRatio,
          effectiveZoom
        );
        const capDown = Math.min(1, 1600 / Math.max(outW, outH));
        const cw = Math.max(2, Math.round(outW * capDown));
        const ch = Math.max(2, Math.round(outH * capDown));
        const arCanvas = document.createElement('canvas');
        arCanvas.width = cw;
        arCanvas.height = ch;
        const actx = arCanvas.getContext('2d', { willReadFrequently: true });
        if (actx) {
          actx.save();
          if (mirrorX) {
            actx.translate(cw, 0);
            actx.scale(-1, 1);
          }
          actx.drawImage(video, sx, sy, sw, sh, 0, 0, cw, ch);
          actx.restore();

          let composedCanvas = arCanvas;
          if (mode === 'portrait' && segmentationStatus === 'ready' && portraitSegmenterRef.current) {
            const pOut = document.createElement('canvas');
            const ok = portraitSegmenterRef.current.applyPortraitBlur({
              sourceCanvas: arCanvas,
              targetCanvas: pOut,
              videoElement: video,
              timestampMs: performance.now(),
              level: portraitBlurLevel,
            });
            if (ok) composedCanvas = pOut;
          }

          if (lastFacesRef.current.length > 0) {
            const cctx = composedCanvas.getContext('2d', { willReadFrequently: true });
            if (cctx) {
              if (isBeautyLandmarkActive) {
                renderBeautyOnCanvas(cctx, cw, ch, lastFacesRef.current, beautySettings, {
                  mirrored: mirrorX,
                  sourceCrop: crop,
                  timeSeconds: performance.now() / 1000,
                });
              }
              if (isLensActive) {
                if (activeAILensDef) {
                  renderAILensOnCanvas({
                    ctx: cctx,
                    width: cw,
                    height: ch,
                    faces: lastFacesRef.current,
                    definition: activeAILensDef,
                    intensityPct: lensIntensity,
                    mirrored: mirrorX,
                    timeSeconds: performance.now() / 1000,
                    sourceCrop: crop,
                  });
                } else {
                  const modelId = activeLens.threeDModelId as ThreeDModelId | undefined;
                  if (modelId && activeLens.layers.includes('three-d-accessory')) {
                    if (!threeARRendererRef.current) {
                      threeARRendererRef.current = new ThreeAROverlayRenderer();
                    }
                    threeARRendererRef.current.compositeOntoCanvas(
                      cctx,
                      cw,
                      ch,
                      lastFacesRef.current,
                      modelId,
                      {
                        intensity: Math.max(0.25, lensIntensity / 100),
                        mirrored: mirrorX,
                        timeSeconds: performance.now() / 1000,
                        sourceCrop: {
                          sx,
                          sy,
                          sw,
                          sh,
                          srcW: video.videoWidth || cw,
                          srcH: video.videoHeight || ch,
                        },
                        calibration: activeCalibrationRef.current?.anchorOffsets,
                      }
                    );
                  } else {
                    renderAREffectsOnCanvas({
                      ctx: cctx,
                      width: cw,
                      height: ch,
                      faces: lastFacesRef.current,
                      lens: activeLens,
                      intensityPct: lensIntensity,
                      mirrored: mirrorX,
                      timeSeconds: performance.now() / 1000,
                      sourceCrop: crop,
                    });
                  }
                }
              }
            }
          }

          if (activeAIFilterDef) {
            const ectx = composedCanvas.getContext('2d', { willReadFrequently: true });
            if (ectx) {
              applyAIFilterExtras(ectx, cw, ch, activeAIFilterDef.filter, filterIntensity);
            }
          }

          sourceForFilter = composedCanvas;
          srcW = cw;
          srcH = ch;
          outRatio = 'original';
          outZoom = 1;
          outMirror = false;
        }
      }

      if (settings.shutterFlashEffect) {
        setShutterFlash(true);
        window.setTimeout(() => setShutterFlash(false), 240);
      }

      // Native ImageCapture high-resolution still path when no live filter/AR/portrait/night warp is needed
      if (
        mode === 'photo' &&
        photoTier === 'max' &&
        photoCapability.usesImageCaptureApi &&
        activeFilter.id === 'original' &&
        activeEffect.id === 'effect-none' &&
        !isLensActive &&
        !isBeautyActive &&
        !settings.dateStampEnabled &&
        !settings.includeBorderInExport
      ) {
        const nativeBlob = await captureNativeHighResPhoto('max');
        if (nativeBlob) {
          const bmp = await createImageBitmap(nativeBlob);
          const item: MediaItem = {
            id: generateMediaId('photo'),
            type: 'photo',
            title: `${activeDevice?.displayName || 'Foto'} Máx.`,
            blob: nativeBlob,
            mimeType: nativeBlob.type || settings.exportFormat,
            width: bmp.width,
            height: bmp.height,
            createdAt: Date.now(),
            favorite: false,
            edited: false,
            simulationId: activeSimulation.id,
            source: 'camera',
          };
          bmp.close();
          // Play shutter strictly after photo capture succeeded
          playShutterSound(activeSimulation.shutterProfile);
          if (settings.autoSaveCaptures) {
            await saveMediaItem(item);
            onMediaSaved(item);
            showTransientNote(`Foto salva (${item.width}×${item.height})`);
          } else {
            triggerDownload(nativeBlob, buildExportFilename(item.title, item.mimeType));
            showTransientNote(`Foto baixada (${item.width}×${item.height})`);
          }
          registerPostCapturePhoto(item);
          return;
        }
      }

      const maxExportDim =
        photoTier === 'standard' ? 1280 : photoTier === 'max' ? 4096 : 2560;

      const { width, height } = renderProcessedFrame({
        source: sourceForFilter,
        targetCanvas: captureCanvas,
        sourceWidth: srcW,
        sourceHeight: srcH,
        aspectRatio: outRatio,
        zoom: outZoom,
        mirrorHorizontal: outMirror,
        params,
        effect: activeEffect.status === 'live' ? activeEffect : undefined,
        effectIntensity: activeEffect.defaultIntensity,
        dateStampEnabled: settings.dateStampEnabled,
        dateStampFormat: settings.dateStampFormat,
        includeBorder: settings.includeBorderInExport,
        maxDimension: maxExportDim,
        timeSeconds: performance.now() / 1000,
        applySharpnessPass: true,
      });

      const blob = await canvasToBlob(
        captureCanvas,
        settings.exportFormat,
        settings.exportQuality
      );

      const modeSuffix =
        mode === 'portrait' ? 'Retrato' : mode === 'food' ? 'Comida' : mode === 'night' ? 'Noite' : '';
      const baseTitle = isLensActive ? activeLens.name : activeFilter.name;
      const item: MediaItem = {
        id: generateMediaId('photo'),
        type: 'photo',
        title: modeSuffix ? `${modeSuffix} · ${baseTitle}` : baseTitle,
        blob,
        mimeType: settings.exportFormat,
        width,
        height,
        createdAt: Date.now(),
        favorite: false,
        edited: activeFilter.id !== 'original' || activeEffect.id !== 'effect-none' || isLensActive || mode !== 'photo',
        filterId: activeFilter.id,
        effectId: activeEffect.id !== 'effect-none' ? activeEffect.id : undefined,
        lensId: isLensActive ? activeLens.id : undefined,
        simulationId: activeSimulation.id,
        source: 'camera',
      };

      // Play shutter strictly after successful capture blob generation
      if (blob && blob.size > 0) {
        playShutterSound(activeSimulation.shutterProfile);
      }

      if (settings.autoSaveCaptures) {
        await saveMediaItem(item);
        onMediaSaved(item);
        showTransientNote(
          mode === 'night' && nightMultiFrame
            ? 'Foto noturna (4 quadros) salva'
            : 'Foto salva na Galeria'
        );
      } else {
        triggerDownload(blob, buildExportFilename(item.title, item.mimeType));
        showTransientNote('Foto baixada');
      }
      registerPostCapturePhoto(item);
    };

    try {
      const screenFlashMode: FlashMode = settings.screenFlashMode || 'auto';
      const shouldUseScreenFlash =
        facing === 'user' && screenFlashMode !== 'off' && mode !== 'night';

      if (shouldUseScreenFlash) {
        const result = await executeScreenFlashCapture({
          onPhaseChange: setScreenFlashPhase,
          prepareBrightness: prepareScreenFlash,
          restoreBrightness: restoreScreenFlash,
          waitMs: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
          capture: captureSingleFrame,
          settleDelayMs: 190,
          holdAfterCaptureMs: 90,
        });
        if (!result.ok && result.error) {
          throw result.error;
        }
      } else {
        await captureSingleFrame();
      }
    } catch (err) {
      perfManagerRef.current.recordError('photo-capture', err);
      setNightProgress(null);
      setScreenFlashPhase('idle');
      showTransientNote('Erro ao capturar foto — tente novamente');
    } finally {
      setIsCapturing(false);
    }
  }, [
    videoRef,
    cameraState,
    isCapturing,
    settings,
    mode,
    foodExposure,
    nightMultiFrame,
    nightShadowLift,
    portraitBlurLevel,
    segmentationStatus,
    activeSimulation,
    activeFilter,
    activeEffect,
    activeLens,
    isLensActive,
    isBeautyActive,
    isBeautyLandmarkActive,
    lensIntensity,
    beautySettings,
    filterIntensity,
    aspectRatio,
    zoom,
    capabilities.supportsZoom,
    facing,
    onMediaSaved,
    showTransientNote,
    photoTier,
    photoCapability.usesImageCaptureApi,
    captureNativeHighResPhoto,
    activeDevice?.displayName,
    prepareScreenFlash,
    restoreScreenFlash,
    registerPostCapturePhoto,
  ]);

  const handleToggleRecording = useCallback(async () => {
    if (isRecording) {
      stopRecording();
      cameraSoundManager.playRecordStop();
      return;
    }
    const sourceCanvas = glCanvasRef.current;
    if (!sourceCanvas || cameraState !== 'live') return;

    const effectiveResId = videoAuto || videoPreset === 'auto'
      ? videoMatrix.recommended.resolutionId
      : videoPreset;
    const effectiveFps: VideoFrameRateOption =
      videoAuto || videoPreset === 'auto'
        ? videoMatrix.recommended.fps
        : videoFps;

    const selectedCombo =
      videoMatrix.combinations.find(
        (c) => c.resolutionId === effectiveResId && c.fps === effectiveFps && c.supported
      ) ||
      videoMatrix.combinations.find(
        (c) =>
          c.resolutionId === videoMatrix.recommended.resolutionId &&
          c.fps === videoMatrix.recommended.fps
      );

    if (!compositeCanvasRef.current) {
      compositeCanvasRef.current = document.createElement('canvas');
    }
    const comp = compositeCanvasRef.current;
    comp.width = sourceCanvas.width || selectedCombo?.width || 1280;
    comp.height = sourceCanvas.height || selectedCombo?.height || 720;

    const isSlowMo = mode === 'slowmo';
    const includeAudio = isSlowMo ? false : settings.includeAudioInVideo;
    const budget = perfManagerRef.current.getBudget();
    const rawTargetFps = Math.min(60, selectedCombo?.fps || 30);
    const targetFps = Math.min(rawTargetFps, budget.maxRecordingFps);
    if (targetFps < rawTargetFps) {
      showTransientNote(`FPS ajustado para ${targetFps} FPS para manter gravação estável.`);
    }
    const targetBitrate = selectedCombo?.bitrateBps
      ? Math.min(selectedCombo.bitrateBps, budget.recommendedVideoBitrateBps)
      : budget.recommendedVideoBitrateBps;

    // Play start confirmation sound BEFORE mic capture opens so it never bleeds into video audio
    const playedStart = cameraSoundManager.playRecordStart();
    if (playedStart && includeAudio) {
      await new Promise((resolve) => window.setTimeout(resolve, 145));
    }

    await startRecording({
      canvas: comp,
      includeAudio,
      targetFps,
      preferredMimeType: selectedCombo?.mimeType,
      preferHardwareH264: budget.preferHardwareH264,
      videoBitsPerSecond: targetBitrate,
      timesliceMs: budget.targetRecordingTimesliceMs,
      maxBufferedBytes: budget.maxBufferedRecordingBytes,
      onComplete: (clip) => {
        const url = URL.createObjectURL(clip.blob);
        setPreviewClip({
          clip,
          url,
          label: isSlowMo
            ? capabilities.supportsHighFrameRate
              ? `Alta taxa (${slowMoSpeed}x)`
              : `Slow-mo software (${slowMoSpeed}x)`
            : `${getResolutionSpecById(effectiveResId).shortLabel} · ${clip.requestedFps || targetFps} FPS`,
          playbackRate: isSlowMo ? slowMoSpeed : 1,
        });
      },
    });
  }, [
    isRecording,
    stopRecording,
    cameraState,
    startRecording,
    settings.includeAudioInVideo,
    mode,
    slowMoSpeed,
    capabilities.supportsHighFrameRate,
    videoAuto,
    videoPreset,
    videoFps,
    videoMatrix,
    showTransientNote,
  ]);

  const handleToggleTimelapse = useCallback(async () => {
    if (timelapseEncoding) return;
    if (!timelapseActive) {
      if (cameraState !== 'live' || !glCanvasRef.current) return;
      if (!timelapseRef.current) {
        timelapseRef.current = new TimelapseCollector();
      }
      setTimelapseFrames(0);
      setTimelapsePaused(false);
      setTimelapseActive(true);
      timelapseRef.current.start({
        intervalSec: timelapseInterval,
        getCanvas: () => glCanvasRef.current,
        onFrameCount: (n) => setTimelapseFrames(n),
        onLimitReached: () => showTransientNote('Limite de 180 quadros atingido'),
      });
      return;
    }

    if (!timelapseRef.current) return;
    setTimelapseActive(false);
    setTimelapsePaused(false);
    setTimelapseEncoding(true);
    try {
      const result = await timelapseRef.current.finishAndEncode(24);
      const url = URL.createObjectURL(result.blob);
      setPreviewClip({
        clip: {
          blob: result.blob,
          mimeType: result.mimeType,
          duration: result.duration,
          width: result.width,
          height: result.height,
          hasAudio: false,
        },
        url,
        label: `Time-lapse · ${result.frameCount} quadros (${timelapseInterval}s)`,
        playbackRate: 1,
      });
    } catch (err) {
      showTransientNote(err instanceof Error ? err.message : 'Erro ao montar time-lapse');
    } finally {
      setTimelapseEncoding(false);
      setTimelapseFrames(0);
    }
  }, [timelapseActive, timelapseEncoding, timelapseInterval, cameraState, showTransientNote]);

  const handlePauseResumeTimelapse = () => {
    if (!timelapseRef.current || !timelapseActive) return;
    if (timelapsePaused) {
      timelapseRef.current.resume();
      setTimelapsePaused(false);
    } else {
      timelapseRef.current.pause();
      setTimelapsePaused(true);
    }
  };

  const handlePrimaryShutter = () => {
    if (holdRecordingRef.current) {
      holdRecordingRef.current = false;
      return;
    }
    if (isRecording) {
      stopRecording();
      cameraSoundManager.playRecordStop();
      return;
    }
    if (timelapseActive) {
      void handleToggleTimelapse();
      return;
    }
    if (countdown !== null) {
      if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
      setCountdown(null);
      return;
    }
    const run = () => {
      if (mode === 'video' || mode === 'slowmo') void handleToggleRecording();
      else if (mode === 'timelapse') void handleToggleTimelapse();
      else void performPhotoCapture();
    };
    if (timerSec > 0 && mode !== 'timelapse') {
      let remaining: number = timerSec;
      setCountdown(remaining);
      if (remaining <= 3) {
        cameraSoundManager.playTimerTick(remaining === 1);
      }
      countdownTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
          setCountdown(null);
          run();
        } else {
          setCountdown(remaining);
          if (remaining <= 3) {
            cameraSoundManager.playTimerTick(remaining === 1);
          }
        }
      }, 1000);
    } else {
      run();
    }
  };

  const handleShutterPointerDown = () => {
    if (mode !== 'photo' || cameraState !== 'live' || isRecording || timerSec > 0) return;
    holdRecordingRef.current = false;
    holdTimerRef.current = window.setTimeout(() => {
      holdRecordingRef.current = true;
      void handleToggleRecording();
    }, 380);
  };

  const handleShutterPointerUp = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdRecordingRef.current && isRecording) {
      stopRecording();
      cameraSoundManager.playRecordStop();
    }
  };

  const handleSaveRecordedClip = async () => {
    if (!previewClip) return;
    const { clip } = previewClip;
    const item: MediaItem = {
      id: generateMediaId('video'),
      type: 'video',
      title: previewClip.label
        ? `${previewClip.label} · ${activeFilter.name}`
        : isLensActive
          ? `${activeLens.name} Vídeo`
          : `${activeFilter.name} Vídeo`,
      blob: clip.blob,
      mimeType: clip.mimeType,
      width: clip.width,
      height: clip.height,
      duration: clip.duration,
      createdAt: Date.now(),
      favorite: false,
      edited: activeFilter.id !== 'original' || activeEffect.id !== 'effect-none' || isLensActive,
      filterId: activeFilter.id,
      effectId: activeEffect.id !== 'effect-none' ? activeEffect.id : undefined,
      lensId: isLensActive ? activeLens.id : undefined,
      simulationId: activeSimulation.id,
      source: 'camera',
    };
    await saveMediaItem(item);
    onMediaSaved(item);
    URL.revokeObjectURL(previewClip.url);
    setPreviewClip(null);
    showTransientNote(`Vídeo salvo (${formatDuration(clip.duration)})`);
  };

  const showARBadge = isLensActive && cameraState === 'live';

  return (
    <div className="relative w-full max-w-full min-w-0 h-full min-h-0 overflow-hidden flex flex-col lg:flex-row box-border">
      {/* Front-camera full-screen white illumination overlay (strictly hidden when idle) */}
      <ScreenFlashOverlay phase={screenFlashPhase} />

      {/* === LAYER 1 (z-0): Fundo ao vivo desfocado em tela cheia (mesma câmera, filtro e lente AR) === */}
      <div
        aria-hidden="true"
        data-camera-preserved="true"
        className="fixed inset-0 z-0 lg:absolute lg:inset-0 w-full h-full pointer-events-none overflow-hidden vv-app-backdrop"
      >
        <canvas
          ref={bgCanvasRef}
          className={`w-full h-full object-cover scale-[1.15] block transition-opacity duration-300 ${
            cameraState === 'live' ? 'opacity-100' : 'opacity-0'
          }`}
          style={{ filter: 'blur(28px) saturate(118%)' }}
        />
        <div className="absolute inset-0 bg-[#08090B]/46" />
      </div>

      {/* === ÁREA PRINCIPAL DA CÂMERA (contém Layer 2 adaptativo + Layer 3 fixo) === */}
      <div
        ref={stageRef}
        data-camera-preserved="true"
        className="relative z-10 flex-1 w-full max-w-full min-w-0 h-full min-h-0 overflow-hidden box-border"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Stream bruto alimentando o motor WebGL + MediaPipe */}
        <video ref={videoRef} playsInline muted autoPlay className="hidden" />

        {/* === LAYER 2 (z-10): Visor Nítido Adaptativo (ONLY this box resizes with aspect ratio!) === */}
        <div className="absolute inset-0 z-10 flex justify-center pointer-events-none">
          <div
            onClick={handleViewfinderTap}
            className="relative pointer-events-auto overflow-hidden rounded-[22px] sm:rounded-[26px] bg-[#111317]/82 border border-white/22 shadow-[0_24px_80px_rgba(0,0,0,0.48)] transition-[width,height,margin-top] duration-200 ease-out box-border"
            style={
              vfRect
                ? {
                    width: `${vfRect.width}px`,
                    height: `${vfRect.height}px`,
                    marginTop: `${vfRect.top}px`,
                  }
                : {
                    width: 'calc(100% - 20px)',
                    aspectRatio: getAspectRatioCss(aspectRatio),
                    marginTop: '82px',
                    maxHeight: 'calc(100% - 90px)',
                  }
            }
          >
            {cameraState === 'live' ? (
              <>
                {/* Imagem real NÍTIDA — NUNCA recebe blur de interface */}
                <canvas
                  ref={glCanvasRef}
                  className="absolute inset-0 w-full h-full object-cover object-center block"
                />

                {/* Desfoque seletivo sutil do modo Comida (opcional) */}
                {mode === 'food' && foodBlurEnabled && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backdropFilter: 'blur(3.5px)',
                      WebkitBackdropFilter: 'blur(3.5px)',
                      maskImage: 'radial-gradient(circle at 50% 50%, transparent 48%, black 92%)',
                      WebkitMaskImage: 'radial-gradient(circle at 50% 50%, transparent 48%, black 92%)',
                    }}
                  />
                )}

                {/* Guias sutis da simulação */}
                {activeSimulation.viewfinderStyle === 'frame-lines' && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-6 border border-white/20" />
                )}
                {activeSimulation.viewfinderStyle === 'corner-marks' && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-5">
                    <span className="absolute top-0 left-0 w-5 h-5 border-t border-l border-white/45" />
                    <span className="absolute top-0 right-0 w-5 h-5 border-t border-r border-white/45" />
                    <span className="absolute bottom-0 left-0 w-5 h-5 border-b border-l border-white/45" />
                    <span className="absolute bottom-0 right-0 w-5 h-5 border-b border-r border-white/45" />
                  </div>
                )}
                {activeSimulation.viewfinderStyle === 'scope-guides' && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 inset-y-[12%] border-y border-white/25" />
                )}

                {/* Anel discreto de toque para foco */}
                {focusPoint && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute w-14 h-14 -ml-7 -mt-7 rounded-xl border border-[#F0F1F3]/90 shadow-[0_0_16px_rgba(240,241,243,0.45)] animate-ping"
                    style={{ left: `${focusPoint.x}%`, top: `${focusPoint.y}%`, animationIterationCount: 1 }}
                  />
                )}

                {/* Contador da câmera simulada (HUD apenas — nunca entra na exportação) */}
                {activeSimulation.counterLabel && (
                  <span className="pointer-events-none absolute top-3 left-3 font-mono text-[10px] tracking-wider text-[#F0F1F3]/80 bg-black/38 px-2 py-0.5 rounded-md border border-white/12 z-10">
                    {activeSimulation.counterLabel}
                  </span>
                )}

                {/* Grade de composição */}
                {settings.showGrid && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                    <div className="border-r border-b border-white/14" />
                    <div className="border-r border-b border-white/14" />
                    <div className="border-b border-white/14" />
                    <div className="border-r border-b border-white/14" />
                    <div className="border-r border-b border-white/14" />
                    <div className="border-b border-white/14" />
                    <div className="border-r border-white/14" />
                    <div className="border-r border-white/14" />
                    <div />
                  </div>
                )}

                {/* Guia sutil de nível do horizonte */}
                <LevelIndicator enabled={Boolean(settings.showLevelIndicator)} />

                {/* Prévia do carimbo de data (quando ativado pelo usuário) */}
                {settings.dateStampEnabled && (
                  <span className="pointer-events-none absolute top-3 right-3 font-mono text-[11px] text-[#FFB46E] drop-shadow-[0_1px_6px_rgba(255,118,42,0.85)] z-10">
                    {formatDateStamp(new Date(), settings.dateStampFormat)}
                  </span>
                )}
              </>
            ) : cameraState === 'idle' || cameraState === 'initializing' ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#08090B]/88 backdrop-blur-xl">
                <img
                  src="/assets/aistudio/Gemini_Generated_Image_0aa2ee479241190b_bb7fd6e4.jpeg"
                  alt="VibeVerse"
                  className="w-16 h-16 object-contain shrink-0 animate-pulse"
                />
                <div className="space-y-1 max-w-[240px]">
                  <p className="text-sm font-medium text-[#F0F1F3]">Preparando câmera…</p>
                  <p className="text-[11px] text-[#858B94] leading-relaxed">
                    Iniciando o visor ao vivo automaticamente.
                  </p>
                </div>
              </div>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3.5 p-6 text-center bg-[#08090B]/90 backdrop-blur-xl">
                <div className="w-12 h-12 rounded-2xl bg-white/[0.08] border border-white/15 flex items-center justify-center text-[#F0F1F3]">
                  <AlertCircle className="w-5 h-5" strokeWidth={1.7} />
                </div>
                <div className="space-y-1 max-w-[270px]">
                  <h2 className="text-sm font-semibold text-[#F0F1F3]">
                    {cameraError?.title || 'Câmera indisponível'}
                  </h2>
                  <p className="text-[12px] text-[#C4C8CE] leading-relaxed">
                    {cameraError?.message}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {permissionDenied && (
                    <button
                      type="button"
                      onClick={async () => {
                        const opened = await openPermissionSettings();
                        if (!opened) {
                          showTransientNote('Abra as configurações de permissão do navegador/sistema.');
                        }
                      }}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full bg-[#F0F1F3] text-[#08090B] text-xs font-semibold hover:bg-white active:scale-95 transition-all"
                    >
                      <Settings className="w-4 h-4" />
                      <span>Abrir ajustes</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startCamera(facing)}
                    className={`inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-xs font-medium active:scale-95 transition-all ${
                      permissionDenied ? 'glass-button' : 'bg-[#F0F1F3] text-[#08090B] font-semibold hover:bg-white'
                    }`}
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Tentar novamente</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full glass-button text-xs font-medium"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Estúdio</span>
                  </button>
                </div>
              </div>
            )}

            {/* Contagem regressiva e flash visual (estritamente no visor) */}
            {countdown !== null && (
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center pointer-events-none z-20">
                <span className="font-display text-7xl font-semibold text-[#F0F1F3] tabular-nums drop-shadow-2xl">
                  {countdown}
                </span>
              </div>
            )}
            {shutterFlash && (
              <div className="absolute inset-0 bg-[#F0F1F3] pointer-events-none animate-shutter-flash z-20" />
            )}
          </div>
        </div>

        {/* === LAYER 3 (z-20): Controles FIXOS ancorados à tela (NÃO mudam de posição com a proporção!) === */}
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between pt-[env(safe-area-inset-top)] box-border">
          {/* A. Barra Superior iOS 27 personalizável + Sub-barra discreta */}
          <div ref={topToolbarRef} className="w-full max-w-full min-w-0 pointer-events-auto">
            <CameraTopBar
              visibleControls={settings.topBarControls || DEFAULT_TOP_BAR_CONTROLS}
              isFrontCamera={facing === 'user'}
              isVideoMode={activeModeMeta.supportedMedia === 'video'}
              isRecording={isRecording}
              recordingDurationSec={recordingSeconds}
              isPaused={isRecordingPaused}
              flashMode={flashMode}
              screenFlashMode={settings.screenFlashMode || 'auto'}
              timerSeconds={timerSec}
              aspectRatio={aspectRatio}
              exposure={Math.round(foodExposure * 10)}
              showGrid={settings.showGrid}
              qualityLabel={formatVideoQualityBadge(
                videoAuto ? 'auto' : videoPreset,
                videoFps,
                videoMatrix
              )}
              hasActiveAR={isLensActive}
              hasActiveEffect={hasActiveVisualEffect}
              arStatusLabel={showARBadge ? getARStatusLabel(arStatus, arEnabled, trackedFaceCount) : undefined}
              arStatusTone={
                !showARBadge
                  ? 'idle'
                  : arStatus === 'error' || arStatus === 'unavailable'
                    ? 'error'
                    : arStatus === 'tracking'
                      ? 'ok'
                      : 'loading'
              }
              onCycleFlash={handleCycleFlash}
              onCycleScreenFlash={handleCycleScreenFlash}
              onCycleTimer={handleCycleTimer}
              onCycleAspect={() => {
                const idx = ASPECT_RATIOS.indexOf(aspectRatio);
                setAspectRatio(ASPECT_RATIOS[(idx + 1) % ASPECT_RATIOS.length]);
              }}
              onToggleGrid={() => onUpdateSettings({ showGrid: !settings.showGrid })}
              onOpenQuality={() => {
                setVideoQualityOpen(true);
                setCameraLibraryOpen(false);
                setSixDotOpen(false);
              }}
              onOpenExposure={() => {
                setDiagDefaultOpen(false);
                setSixDotOpen(true);
              }}
              onOpenAR={() => {
                setEffectsPanelOpen(true);
                setSixDotOpen(false);
              }}
              onOpenEffects={() => {
                setEffectsPanelOpen(true);
                setSixDotOpen(false);
              }}
              onOpenARDiagnostics={() => {
                setDiagDefaultOpen(true);
                setSixDotOpen(true);
              }}
              onUpdateControls={(next) => onUpdateSettings({ topBarControls: next })}
            />

            {/* Sub-barra compacta (Time-lapse / Night / Câmera simulada) */}
            <div className="px-3 sm:px-5 h-6 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {timelapseActive ? (
                  <div className="flex items-center gap-1.5 bg-black/55 border border-white/16 px-2.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums text-[#F0F1F3]">
                    <span className={`w-1.5 h-1.5 rounded-full ${timelapsePaused ? 'bg-[#858B94]' : 'bg-rose-500 animate-pulse'}`} />
                    <span>{timelapseFrames} qdr · {timelapseInterval}s</span>
                  </div>
                ) : nightProgress ? (
                  <div className="flex items-center gap-1.5 bg-black/55 border border-white/16 px-2.5 py-0.5 rounded-full text-[10px] font-mono text-[#F0F1F3]">
                    <Moon className="w-3 h-3" />
                    <span>Fusão {nightProgress}</span>
                  </div>
                ) : null}
              </div>

              {cameraState === 'live' && !isRecording && (
                <button
                  type="button"
                  onClick={() => {
                    setCameraLibraryOpen(true);
                    setSixDotOpen(false);
                  }}
                  title="Abrir biblioteca de câmeras simuladas"
                  className="flex items-center gap-1 text-[10px] font-medium text-[#F0F1F3] bg-black/40 hover:bg-white/12 border border-white/12 px-2.5 py-0.5 rounded-full transition-colors max-w-[65%]"
                >
                  <span className="font-mono text-[#F0F1F3]/85 shrink-0">{activeSimulation.hudTag}</span>
                  {hasActiveVisualEffect && (
                    <>
                      <span aria-hidden="true" className="text-white/35">·</span>
                      <span className="truncate">
                        {isLensActive
                          ? activeLens.name
                          : activeFilter.id !== 'original'
                            ? activeFilter.name
                            : activeEffect.name}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Toast discreto fixo acima dos controles */}
          {statusNote && (
            <div className="pointer-events-none absolute bottom-[174px] left-1/2 -translate-x-1/2 glass-strong text-[#F0F1F3] text-[11px] px-3 py-1.5 rounded-xl whitespace-nowrap z-30 max-w-[90%] truncate">
              {statusNote}
            </div>
          )}

          {/* B + C + D: Bloco Inferior FIXO e LIMPO (Prompt 03.2: sem carrossel permanente de efeitos) */}
          <div
            ref={bottomControlsRef}
            className="pointer-events-auto w-full max-w-full min-w-0 flex flex-col items-center gap-2 px-2.5 sm:px-4 pt-3 pb-2.5 bg-gradient-to-t from-black/52 via-black/22 to-transparent box-border"
          >
            {/* Controles contextuais compactos por modo (Prompt 03.1) */}
            {cameraState === 'live' && mode === 'portrait' && (
              <div className="flex items-center gap-1 bg-black/38 backdrop-blur-xl border border-white/14 px-2 py-1 rounded-xl max-w-full overflow-x-auto no-scrollbar">
                <span className="text-[10px] text-[#C4C8CE] pr-1 whitespace-nowrap">
                  {segmentationStatus === 'ready'
                    ? 'Desfoque'
                    : segmentationStatus === 'loading'
                      ? 'Carregando…'
                      : 'Indisponível'}
                </span>
                {PORTRAIT_BLUR_LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={segmentationStatus !== 'ready'}
                    onClick={() => setPortraitBlurLevel(lvl.id)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-medium transition-all disabled:opacity-40 whitespace-nowrap ${
                      portraitBlurLevel === lvl.id
                        ? 'bg-[#F0F1F3] text-[#08090B]'
                        : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            )}

            {cameraState === 'live' && mode === 'food' && (
              <div className="flex items-center gap-2 bg-black/38 backdrop-blur-xl border border-white/14 px-2.5 py-1 rounded-xl max-w-full">
                <span className="text-[10px] text-[#C4C8CE] whitespace-nowrap">EV</span>
                <input
                  type="range"
                  className="vibe-slider w-20"
                  min={-1}
                  max={1}
                  step={0.1}
                  value={foodExposure}
                  aria-label="Exposição Comida"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setFoodExposure(v);
                    if (capabilities.supportsExposureCompensation) {
                      void applyExposure(v);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => setFoodBlurEnabled((v) => !v)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-medium whitespace-nowrap ${
                    foodBlurEnabled ? 'bg-[#F0F1F3] text-[#08090B]' : 'text-[#C4C8CE] bg-white/[0.08]'
                  }`}
                >
                  Desfoque leve
                </button>
              </div>
            )}

            {cameraState === 'live' && mode === 'timelapse' && (
              <div className="flex items-center gap-1 bg-black/38 backdrop-blur-xl border border-white/14 px-2 py-1 rounded-xl max-w-full overflow-x-auto no-scrollbar">
                {TIMELAPSE_INTERVALS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={timelapseActive || timelapseEncoding}
                    onClick={() => setTimelapseInterval(sec)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-mono tabular-nums whitespace-nowrap disabled:opacity-40 ${
                      timelapseInterval === sec
                        ? 'bg-[#F0F1F3] text-[#08090B] font-semibold'
                        : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
                {timelapseActive && (
                  <button
                    type="button"
                    onClick={handlePauseResumeTimelapse}
                    aria-label={timelapsePaused ? 'Retomar time-lapse' : 'Pausar time-lapse'}
                    className="ml-1 w-6 h-6 rounded-lg bg-white/15 flex items-center justify-center text-[#F0F1F3]"
                  >
                    {timelapsePaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                  </button>
                )}
              </div>
            )}

            {cameraState === 'live' && mode === 'slowmo' && (
              <div className="flex items-center gap-1.5 bg-black/38 backdrop-blur-xl border border-white/14 px-2.5 py-1 rounded-xl max-w-full overflow-x-auto no-scrollbar">
                {SLOWMO_SPEEDS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    disabled={isRecording}
                    onClick={() => setSlowMoSpeed(spd)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-mono tabular-nums whitespace-nowrap disabled:opacity-40 ${
                      slowMoSpeed === spd
                        ? 'bg-[#F0F1F3] text-[#08090B] font-semibold'
                        : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
                <span className="text-[9px] text-[#858B94] pl-1 whitespace-nowrap font-mono">
                  {capabilities.maxFrameRate}fps · {capabilities.supportsHighFrameRate ? 'Real' : 'Software'}
                </span>
              </div>
            )}

            {cameraState === 'live' && mode === 'night' && (
              <div className="flex items-center gap-2 bg-black/38 backdrop-blur-xl border border-white/14 px-2.5 py-1 rounded-xl max-w-full">
                <button
                  type="button"
                  onClick={() => setNightMultiFrame((v) => !v)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-medium whitespace-nowrap ${
                    nightMultiFrame ? 'bg-[#F0F1F3] text-[#08090B]' : 'text-[#C4C8CE] bg-white/[0.08]'
                  }`}
                >
                  Assist. 4 quadros
                </button>
                <span className="text-[10px] text-[#C4C8CE] whitespace-nowrap">Sombras</span>
                <input
                  type="range"
                  className="vibe-slider w-16"
                  min={0}
                  max={1}
                  step={0.05}
                  value={nightShadowLift}
                  aria-label="Recuperação de sombras"
                  onChange={(e) => setNightShadowLift(Number(e.target.value))}
                />
              </div>
            )}

            {/* Post-capture AI enhancement suggestion positioned slightly above zoom controls */}
            {cameraState === 'live' && !isRecording && !timelapseActive && postCapturePhoto && (
              <PostCaptureEnhancePill
                status={enhanceStatus}
                statusMessage={enhanceMessage}
                onAccept={handleAcceptPostCaptureEnhance}
                onDismiss={() => {
                  setEnhanceStatus('dismissed');
                  setEnhanceMessage(null);
                }}
                onCompare={() => {
                  if (postCapturePhoto && onOpenAIStudio) {
                    onOpenAIStudio(postCapturePhoto, postCaptureEnhanced);
                  } else if (postCapturePhoto) {
                    onOpenGallery();
                  }
                }}
              />
            )}

            {/* Compact dismissible second-person detection popup (never blocks shutter or recording) */}
            {cameraState === 'live' && !isRecording && !timelapseActive && (
              <NewFaceDetectedPopup
                visible={newFacePopupVisible}
                onCalibrate={() => {
                  setNewFacePopupVisible(false);
                  popupCooldownUntilRef.current = Date.now() + 30_000;
                  faceMatcherRef.current.reset();
                  onOpenCalibration?.();
                }}
                onDismiss={() => {
                  setNewFacePopupVisible(false);
                  popupCooldownUntilRef.current = Date.now() + 5 * 60_000;
                  faceMatcherRef.current.reset();
                }}
              />
            )}

            {/* Prompt 03.3: Seletor compacto de lentes físicas + zoom no sensor atual */}
            {cameraState === 'live' && (
              <LensSwitcherBar
                rearDevices={rearDevices}
                activeDeviceId={activeDeviceId}
                activeFacing={facing}
                zoom={zoom}
                maxZoom={capabilities.supportsZoom ? capabilities.maxZoom : 3}
                supportsHardwareZoom={capabilities.supportsZoom}
                isRecording={isRecording || timelapseActive}
                onSelectDevice={async (deviceId) => {
                  const rep = await selectCameraDevice(deviceId);
                  if (rep?.deviceId) {
                    const chosen = rearDevices.find((d) => d.deviceId === rep.deviceId);
                    onUpdateSettings({ preferredRearCameraId: rep.deviceId });
                    showTransientNote(chosen?.displayName || 'Lente selecionada');
                  }
                }}
                onApplyZoom={applyZoom}
              />
            )}

            {/* C. Carrossel Unificado Instagram-style: O efeito selecionado E o obturador são o MESMO botão central */}
            <div className="w-full max-w-[400px] flex flex-col items-center gap-1 pt-0.5">
              <UnifiedEffectShutterBar
                activeUnifiedEffectId={activeUnifiedEffectId}
                isVideoMode={activeModeMeta.supportedMedia === 'video'}
                isRecording={isRecording || timelapseActive}
                disabled={(cameraState !== 'live' && !isRecording && !timelapseActive) || timelapseEncoding || isCapturing}
                nightBusy={Boolean(nightProgress)}
                recordingDurationLabel={isRecording ? formatDuration(recordingSeconds) : undefined}
                onSelectUnifiedEffect={handleSelectUnifiedEffect}
                onPrimaryShutter={handlePrimaryShutter}
                onShutterPointerDown={handleShutterPointerDown}
                onShutterPointerUp={handleShutterPointerUp}
                onOpenEffectsLibrary={() => setEffectsLibraryOpen(true)}
              />

              {/* Atalhos auxiliares compactos (Galeria | Pausa | Efeitos | 6-pontos | Virar) */}
              <div className="w-full max-w-[360px] flex items-center justify-between px-4 -mt-1">
                <button
                  type="button"
                  onClick={onOpenGallery}
                  aria-label="Abrir Galeria"
                  className="w-11 h-11 rounded-xl overflow-hidden bg-[#08090B]/60 backdrop-blur-xl border border-white/22 flex items-center justify-center shrink-0 hover:bg-white/15 active:scale-95 transition-all shadow-md"
                >
                  {latestMediaUrl && latestMediaItem?.type === 'photo' ? (
                    <img src={latestMediaUrl} alt="Última captura" className="w-full h-full object-cover" />
                  ) : (
                    <Images className="w-5 h-5 text-[#F0F1F3]" strokeWidth={1.8} />
                  )}
                </button>

                <div className="flex items-center gap-2">
                  {isRecording && (
                    <button
                      type="button"
                      onClick={isRecordingPaused ? resumeRecording : pauseRecording}
                      aria-label={isRecordingPaused ? 'Retomar gravação' : 'Pausar gravação'}
                      className="w-10 h-10 rounded-full bg-[#08090B]/65 backdrop-blur-xl border border-white/25 flex items-center justify-center text-[#F0F1F3] hover:bg-white/15 active:scale-95 transition-all"
                    >
                      {isRecordingPaused ? (
                        <Play className="w-4 h-4 fill-[#F0F1F3]" />
                      ) : (
                        <Pause className="w-4 h-4 fill-[#F0F1F3]" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEffectsLibraryOpen(true)}
                    disabled={isRecording || timelapseActive}
                    aria-label="Abrir biblioteca completa de efeitos"
                    className="px-3 h-10 rounded-full bg-[#08090B]/60 backdrop-blur-xl border border-white/18 flex items-center gap-1.5 text-[11px] font-medium text-[#F0F1F3] hover:bg-white/15 active:scale-95 disabled:opacity-35 transition-all"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Efeitos</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDiagDefaultOpen(false);
                      setSixDotOpen(true);
                    }}
                    aria-label="Mais controles da câmera"
                    className="w-10 h-10 rounded-full bg-[#08090B]/60 backdrop-blur-xl border border-white/18 flex items-center justify-center text-[#F0F1F3] hover:bg-white/15 active:scale-95 shrink-0 transition-all"
                  >
                    <Grip className="w-4 h-4" strokeWidth={1.9} />
                  </button>
                  <button
                    type="button"
                    onClick={switchCamera}
                    disabled={isRecording || timelapseActive}
                    aria-label="Trocar câmera frontal e traseira"
                    className="w-11 h-11 rounded-full bg-[#08090B]/60 backdrop-blur-xl border border-white/22 flex items-center justify-center text-[#F0F1F3] hover:bg-white/15 active:scale-95 disabled:opacity-35 shrink-0 transition-all"
                  >
                    <RotateCw className="w-4.5 h-4.5" strokeWidth={1.9} />
                  </button>
                </div>
              </div>
            </div>

            {/* D. Seletor horizontal deslizável iOS 27 dos 7 modos */}
            <SwipeableModeSelector
              modes={CAPTURE_MODES}
              activeMode={mode}
              disabled={isRecording || timelapseActive}
              onSelectMode={(nextMode) => {
                setMode(nextMode);
                const meta = getCaptureModeById(nextMode);
                if (meta.defaultFilterId && activeFilterId === 'original') {
                  onSelectFilter(meta.defaultFilterId);
                }
              }}
            />
          </div>
        </div>
      </div>

      {/* Painel Lateral Desktop Minimalista (Prompt 03.2: sem lista permanente de efeitos) */}
      <aside
        data-camera-preserved="true"
        className="hidden lg:flex lg:flex-col lg:w-[300px] xl:w-[324px] shrink-0 h-full relative z-20 bg-[#08090B]/52 backdrop-blur-2xl border-l border-white/12 p-4 justify-between gap-4"
      >
        <div className="space-y-4 overflow-y-auto vibe-scroll">
          {/* Active Mode Summary */}
          <div className="glass-panel rounded-2xl p-3.5 space-y-1.5">
            <p className="text-[10px] uppercase tracking-wider text-[#858B94]">Modo ativo</p>
            <h2 className="text-sm font-semibold text-[#F0F1F3]">{activeModeMeta.name}</h2>
            <p className="text-xs text-[#C4C8CE] leading-relaxed">{activeModeMeta.description}</p>
          </div>

          {/* Active Simulated Camera */}
          <button
            type="button"
            onClick={() => setCameraLibraryOpen(true)}
            className="w-full text-left glass-panel rounded-2xl p-3.5 space-y-1.5 hover:border-white/28 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-[#858B94]">Câmera simulada</span>
              <Aperture className="w-3.5 h-3.5 text-[#C4C8CE]" />
            </div>
            <p className="text-sm font-semibold text-[#F0F1F3]">{activeSimulation.name}</p>
            <p className="text-[11px] text-[#858B94] font-mono">
              {activeSimulation.hudTag} · {activeSimulation.defaultAspectRatio}
            </p>
          </button>

          {/* Active Effects Summary + Trigger to open Retractable Panel */}
          <div className="glass-panel rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-[#858B94]">Visual atual</span>
              {hasActiveVisualEffect && (
                <button
                  type="button"
                  onClick={handleResetOriginal}
                  className="text-[10px] text-[#C4C8CE] hover:text-[#F0F1F3] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Original</span>
                </button>
              )}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#858B94]">Filtro</span>
                <span className="text-[#F0F1F3] truncate max-w-[140px]">{activeFilter.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858B94]">Lente AR</span>
                <span className="text-[#F0F1F3] truncate max-w-[140px]">
                  {isLensActive ? activeLens.name : 'Desativada'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858B94]">Óptico</span>
                <span className="text-[#F0F1F3] truncate max-w-[140px]">{activeEffect.name}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setEffectsPanelOpen(true)}
              className="w-full py-2.5 rounded-xl glass-button-active text-xs font-medium inline-flex items-center justify-center gap-2"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Abrir Efeitos e Filtros</span>
            </button>

            {activeFilter.id !== 'original' && (
              <SliderControl
                label="Intensidade do filtro"
                value={filterIntensity}
                min={0}
                max={100}
                defaultValue={85}
                unit="%"
                onChange={setFilterIntensity}
              />
            )}
            {activeLens.id !== 'ar-none' && activeLens.supportsIntensity && (
              <SliderControl
                label="Intensidade AR"
                value={lensIntensity}
                min={0}
                max={100}
                defaultValue={activeLens.defaultIntensity || 90}
                unit="%"
                onChange={setLensIntensity}
              />
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onOpenBeauty}
            className="flex flex-col items-center gap-1 py-2 rounded-xl glass-button text-[11px] font-medium"
          >
            <Sparkles className="w-4 h-4 text-[#C4C8CE]" strokeWidth={1.7} />
            <span>Beleza</span>
          </button>
          <button
            type="button"
            onClick={onOpenEffects}
            className="flex flex-col items-center gap-1 py-2 rounded-xl glass-button text-[11px] font-medium"
          >
            <ScanFace className="w-4 h-4 text-[#C4C8CE]" strokeWidth={1.7} />
            <span>Efeitos</span>
          </button>
          <button
            type="button"
            onClick={onOpenStyles}
            className="flex flex-col items-center gap-1 py-2 rounded-xl glass-button text-[11px] font-medium"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#C4C8CE]" strokeWidth={1.7} />
            <span>Estilos</span>
          </button>
        </div>
      </aside>

      {/* Prompt 03.2: Painel retrátil de Efeitos, Lentes AR e Filtros */}
      <RetractableEffectsPanel
        isOpen={effectsPanelOpen}
        cameraMode={mode}
        isRecording={isRecording || timelapseActive}
        activeFilterId={activeFilterId}
        activeLensId={activeLensId}
        activeEffectId={activeEffectId}
        favoriteLensIds={favoriteLensIds}
        recentEffects={recentEffects}
        onClose={() => setEffectsPanelOpen(false)}
        onSelectFilter={handleSelectFilterWithDefault}
        onSelectLens={handleSelectLensFromUI}
        onSelectEffect={handleSelectEffectWithRecent}
        onToggleFavoriteLens={onToggleFavoriteLens}
        onResetOriginal={handleResetOriginal}
        onOpenBeauty={() => {
          setEffectsPanelOpen(false);
          onOpenBeauty();
        }}
      />

      {/* Prompt 03.1: Biblioteca de Câmeras Simuladas */}
      <CameraLibrarySheet
        isOpen={cameraLibraryOpen}
        activeSimulationId={activeSimulationId}
        activeMode={mode}
        favoriteCameraIds={favoriteCameraIds}
        onSelect={handleSelectSimulation}
        onToggleFavorite={onToggleFavoriteCamera}
        onClose={() => setCameraLibraryOpen(false)}
      />

      {/* Prompt 03.3: Painel Profissional de Qualidade de Vídeo e Resolução Fotográfica */}
      <VideoQualityPanel
        isOpen={videoQualityOpen}
        isRecording={isRecording || timelapseActive}
        selectedResolution={videoAuto ? 'auto' : videoPreset}
        selectedFps={videoFps}
        autoQuality={videoAuto}
        selectedPhotoTier={photoTier}
        videoMatrix={videoMatrix}
        photoCapability={photoCapability}
        activeDevice={activeDevice}
        streamReport={streamReport}
        onClose={() => setVideoQualityOpen(false)}
        onSelectAuto={async () => {
          onUpdateSettings({
            videoAutoQuality: true,
            videoQualityPreset: 'auto',
            videoFrameRate: videoMatrix.recommended.fps,
          });
          const rec = getResolutionSpecById(videoMatrix.recommended.resolutionId);
          await applyVideoConstraints({
            width: rec.width,
            height: rec.height,
            fps: videoMatrix.recommended.fps,
          });
          showTransientNote(`Auto: ${rec.shortLabel} · ${videoMatrix.recommended.fps} FPS`);
        }}
        onSelectVideoCombo={async (resId, fps) => {
          const spec = getResolutionSpecById(resId);
          onUpdateSettings({
            videoAutoQuality: false,
            videoQualityPreset: resId,
            videoFrameRate: fps,
            videoResolution: spec.height >= 1080 ? '1080p' : '720p',
          });
          const res = await applyVideoConstraints({
            width: spec.width,
            height: spec.height,
            fps,
          });
          if (res.actual && res.actual.width > 0) {
            showTransientNote(`${spec.shortLabel} · ${fps} FPS (${res.actual.width}×${res.actual.height})`);
          } else {
            showTransientNote(`${spec.shortLabel} · ${fps} FPS aplicado`);
          }
        }}
        onSelectPhotoTier={(tier) => {
          onUpdateSettings({ photoResolutionTier: tier });
          showTransientNote(
            tier === 'max'
              ? photoCapability.usesImageCaptureApi
                ? 'Foto em Resolução Máxima (ImageCapture)'
                : 'Máximo disponível no stream web'
              : tier === 'high'
                ? 'Foto em Alta Resolução'
                : 'Foto em Resolução Padrão'
          );
        }}
      />

      {/* Drawer 6-pontos contextual iOS 27 (Foto/Vídeo + Diagnóstico real) */}
      <SixDotSettingsDrawer
        open={sixDotOpen}
        onClose={() => {
          setSixDotOpen(false);
          setDiagDefaultOpen(false);
        }}
        mode={mode}
        isVideoMode={activeModeMeta.supportedMedia === 'video'}
        flashMode={flashMode}
        timerSeconds={timerSec}
        aspectRatio={aspectRatio}
        exposure={Math.round(foodExposure * 30)}
        qualityLabel={formatVideoQualityBadge(
          videoAuto ? 'auto' : videoPreset,
          videoFps,
          videoMatrix
        )}
        settings={settings}
        arDiagnostics={arDiagnostics}
        perfSnapshot={perfSnapshot}
        recorderStats={recorderStats}
        isRecording={isRecording}
        onCycleFlash={handleCycleFlash}
        onCycleTimer={handleCycleTimer}
        onSelectAspect={(r) => setAspectRatio(r)}
        onChangeExposure={(ev) => {
          const normalized = Math.max(-1, Math.min(1, ev / 30));
          setFoodExposure(normalized);
          if (capabilities.supportsExposureCompensation) {
            void applyExposure(normalized);
          }
        }}
        onUpdateSettings={onUpdateSettings}
        onOpenQuality={() => setVideoQualityOpen(true)}
        onOpenCameras={() => setCameraLibraryOpen(true)}
        onOpenEffects={() => setEffectsPanelOpen(true)}
        onOpenAR={() => {
          setArEnabled(true);
          setEffectsPanelOpen(true);
        }}
        onOpenBeauty={onOpenBeauty}
        onRetryAR={() => {
          arProviderRef.current?.dispose();
          arProviderRef.current = null;
          lastFacesRef.current = [];
          lastARStatusRef.current = 'idle';
          setArStatus('loading-model');
          const provider = createDefaultARProvider();
          arProviderRef.current = provider;
          provider
            .initialize('VIDEO', Math.max(2, activeLens.maxFaces || 2))
            .then(() => {
              lastARStatusRef.current = 'ready';
              setArStatus('ready');
              if (provider.getDiagnostics) {
                setArDiagnostics(provider.getDiagnostics());
              }
              showTransientNote('Rastreamento AR reiniciado');
            })
            .catch(() => {
              lastARStatusRef.current = 'error';
              setArStatus('error');
              if (provider.getDiagnostics) {
                setArDiagnostics(provider.getDiagnostics());
              }
              showTransientNote('Falha ao reiniciar AR');
            });
        }}
        defaultDiagnosticsExpanded={diagDefaultOpen}
      />

      {/* Hardware-aware Camera Control capsule (strictly hidden until physical volume key pressed) */}
      <CameraControlCapsule
        visible={
          capsuleVisible &&
          cameraState === 'live' &&
          !isPageHidden &&
          settings.cameraControlCapsuleEnabled !== false
        }
        side={
          settings.cameraControlSide === 'left'
            ? 'left'
            : settings.cameraControlSide === 'right'
              ? 'right'
              : hwLayout?.suggestedSide || 'right'
        }
        positionPct={
          settings.cameraControlPositionPct ?? hwLayout?.suggestedPositionPct ?? 36
        }
        isVideoMode={activeModeMeta.supportedMedia === 'video'}
        zoom={zoom}
        minZoom={1}
        maxZoom={capabilities.supportsZoom ? capabilities.maxZoom : 3}
        supportsHardwareZoom={capabilities.supportsZoom}
        exposure={foodExposure}
        supportsExposure={capabilities.supportsExposureCompensation}
        flashMode={flashMode}
        supportsTorch={capabilities.supportsTorch && facing === 'environment'}
        timerSeconds={timerSec}
        aspectRatio={aspectRatio}
        qualityLabel={formatVideoQualityBadge(
          videoAuto ? 'auto' : videoPreset,
          videoFps,
          videoMatrix
        )}
        activeFilterName={activeFilter.name}
        onUserInteract={() => scheduleCapsuleAutoDismiss(3600)}
        onDismiss={() => setCapsuleVisible(false)}
        onChangeZoom={(next) => {
          applyZoom(next);
          scheduleCapsuleAutoDismiss(3200);
        }}
        onChangeExposure={(ev) => {
          setFoodExposure(ev);
          if (capabilities.supportsExposureCompensation) {
            void applyExposure(ev);
          }
          scheduleCapsuleAutoDismiss(3200);
        }}
        onCycleFlash={() => {
          void handleCycleFlash();
          scheduleCapsuleAutoDismiss(3200);
        }}
        onCycleTimer={() => {
          handleCycleTimer();
          scheduleCapsuleAutoDismiss(3200);
        }}
        onCycleAspect={() => {
          const idx = ASPECT_RATIOS.indexOf(aspectRatio);
          setAspectRatio(ASPECT_RATIOS[(idx + 1) % ASPECT_RATIOS.length]);
          scheduleCapsuleAutoDismiss(3200);
        }}
        onOpenQuality={() => setVideoQualityOpen(true)}
        onOpenEffects={() => setEffectsPanelOpen(true)}
        onAutoFocusCenter={() => {
          void applyFocusPoint(0.5, 0.5);
          showTransientNote('Foco central ajustado');
          scheduleCapsuleAutoDismiss(2800);
        }}
      />

      {/* Modal de Prévia de Vídeo Gravado */}
      {previewClip && (
        <div className="fixed inset-0 z-50 bg-black/82 backdrop-blur-xl flex items-center justify-center p-4">
          <div className="w-full max-w-2xl glass-strong rounded-3xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#F0F1F3]">
                  {previewClip.label || 'Vídeo gravado'}
                </h2>
                <p className="text-xs text-[#858B94] font-mono tabular-nums mt-0.5">
                  {formatDuration(previewClip.clip.duration)} · {previewClip.clip.width} × {previewClip.clip.height} ·{' '}
                  {previewClip.clip.requestedFps ? `${previewClip.clip.requestedFps} FPS · ` : ''}
                  {previewClip.clip.hasAudio ? 'Com áudio' : 'Sem áudio'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewClip.url);
                  setPreviewClip(null);
                }}
                aria-label="Descartar prévia"
                className="w-9 h-9 rounded-xl glass-button flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#08090B] flex items-center justify-center max-h-[60vh]">
              <video
                ref={(el) => {
                  if (el && previewClip.playbackRate && el.playbackRate !== previewClip.playbackRate) {
                    el.playbackRate = previewClip.playbackRate;
                  }
                }}
                src={previewClip.url}
                controls
                autoPlay
                playsInline
                className="max-h-[60vh] w-full object-contain"
              />
            </div>
            <div className="p-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewClip.url);
                  setPreviewClip(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-button text-xs font-medium text-[#C4C8CE]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Descartar</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      previewClip.clip.blob,
                      buildExportFilename('video', previewClip.clip.mimeType)
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-button text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveRecordedClip}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-button-active text-xs font-medium"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar na Galeria</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Biblioteca unificada de efeitos & lentes AR (Phase 63843) */}
      <EffectsLibraryDrawer
        isOpen={effectsLibraryOpen}
        activeEffectId={activeUnifiedEffectId}
        onSelectEffect={handleSelectUnifiedEffect}
        onClose={() => setEffectsLibraryOpen(false)}
        onOpenCalibration={onOpenCalibration}
      />
    </div>
  );
}
