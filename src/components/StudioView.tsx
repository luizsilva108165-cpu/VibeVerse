import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Upload,
  Download,
  Save,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  SplitSquareHorizontal,
  Undo2,
  Redo2,
  RotateCcw,
  ScanFace,
  ChevronLeft,
  Eye,
  Plus,
  Trash2,
  Image as ImageIcon,
  Film,
  X,
  Check,
  Sparkles,
} from 'lucide-react';
import type {
  AppSettings,
  AspectRatioKey,
  BeautySettings,
  FilterPreset,
  MediaItem,
  NormalizedCropRect,
  PendingStudioLoad,
  StudioAdjustments,
  StudioEditState,
} from '../types';
import type { AREngineStatus, ARProvider, TrackedFace } from '../types/ar';
import { DEFAULT_BEAUTY_SETTINGS } from '../data/beauty';
import { FILTER_PRESETS, getFilterById } from '../data/filters';
import { EFFECT_ITEMS, getEffectById } from '../data/effects';
import { AR_LENSES, getARLensById } from '../data/arLenses';
import { createDefaultARProvider, SNAP_CAMERA_KIT_INFO } from '../services/ar/arProvider';
import { clearARParticles, renderAREffectsOnCanvas } from '../services/ar/arRenderer';
import { hasActiveBeauty, hasLandmarkBeauty, renderBeautyOnCanvas } from '../services/beautyRenderer';
import {
  buildCssFilterString,
  buildPreviewFilterCss,
  DEFAULT_STUDIO_ADJUSTMENTS,
  getAspectRatioCss,
  mergeFilterAndAdjustments,
  normalizeStudioAdjustments,
  renderProcessedFrame,
} from '../services/filterEngine';
import {
  deleteCustomPreset,
  loadCustomPresets,
  saveCustomPreset,
} from '../services/customPresetsService';
import {
  formatDuration,
  inspectImportedFile,
} from '../services/mediaImportService';
import {
  captureImageThumbnail,
  generateVideoThumbnails,
  type VideoThumbnailFrame,
} from '../services/videoThumbnailService';
import {
  buildExportFilename,
  canvasToBlob,
  getSupportedImageFormat,
  getSupportedVideoMimeType,
  getVideoExportLabel,
  triggerDownload,
} from '../services/exportService';
import {
  createMediaObjectUrl,
  generateMediaId,
  getMediaItemById,
  saveMediaItem,
} from '../services/localMediaStore';
import { formatDateStamp } from '../services/settingsService';
import { SliderControl } from './SliderControl';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { StudioHome } from './studio/StudioHome';
import { StudioTimeline } from './studio/StudioTimeline';
import { StudioCanvasOverlay, type SelectedLayerRef } from './studio/StudioCanvasOverlay';
import { StudioBeautyPanel } from './studio/StudioBeautyPanel';
import { StudioCompositionPanel } from './studio/StudioCompositionPanel';

interface StudioViewProps {
  settings: AppSettings;
  galleryItems: MediaItem[];
  defaultBeauty?: BeautySettings;
  pendingLoad: PendingStudioLoad | null;
  onClearPendingLoad: () => void;
  onMediaSaved: (item: MediaItem) => void;
  onDeleteMedia: (id: string) => void;
  onOpenAIStudio?: (sourceItem: MediaItem) => void;
}

type StudioTab = 'adjust' | 'filters' | 'beauty' | 'ar' | 'effects' | 'crop' | 'compose';

const CROP_OPTIONS: Array<'original' | 'free' | AspectRatioKey> = [
  'original',
  'free',
  '1:1',
  '3:4',
  '4:3',
  '9:16',
  '16:9',
];

const DEFAULT_FREE_CROP: NormalizedCropRect = { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };

function createDefaultEditState(
  filterId = 'original',
  effectId = 'effect-none',
  lensId = 'ar-none',
  beauty: BeautySettings = DEFAULT_BEAUTY_SETTINGS
): StudioEditState {
  return {
    filterId,
    filterIntensity: 100,
    effectId,
    effectIntensity: 60,
    lensId,
    lensIntensity: 90,
    beauty: { ...beauty },
    adjustments: { ...DEFAULT_STUDIO_ADJUSTMENTS },
    cropAspect: 'original',
    freeCrop: null,
    rotation: 0,
    flipHorizontal: false,
    flipVertical: false,
    textOverlays: [],
    stickers: [],
    frameStyle: 'none',
    dateStampEnabled: false,
    videoTrimStart: 0,
    videoTrimEnd: 0,
    videoVolume: 1,
    videoMuted: false,
  };
}

function hydrateEditState(
  incoming?: StudioEditState,
  fallbackFilter = 'original',
  fallbackEffect = 'effect-none',
  fallbackLens = 'ar-none'
): StudioEditState {
  if (!incoming) {
    return createDefaultEditState(fallbackFilter, fallbackEffect, fallbackLens);
  }
  return {
    ...createDefaultEditState(),
    ...incoming,
    adjustments: normalizeStudioAdjustments(incoming.adjustments),
    beauty: incoming.beauty ? { ...DEFAULT_BEAUTY_SETTINGS, ...incoming.beauty } : { ...DEFAULT_BEAUTY_SETTINGS },
    flipVertical: Boolean(incoming.flipVertical),
    frameStyle: incoming.frameStyle || 'none',
    freeCrop: incoming.freeCrop || null,
    videoTrimStart: incoming.videoTrimStart ?? 0,
    videoTrimEnd: incoming.videoTrimEnd ?? 0,
    videoVolume: incoming.videoVolume ?? 1,
    videoMuted: Boolean(incoming.videoMuted),
  };
}

const MAX_HISTORY = 40;

export function StudioView({
  settings,
  galleryItems,
  defaultBeauty,
  pendingLoad,
  onClearPendingLoad,
  onMediaSaved,
  onDeleteMedia,
  onOpenAIStudio,
}: StudioViewProps) {
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const photoImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoARCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const arProviderRef = useRef<ARProvider | null>(null);
  const ownedObjectUrlRef = useRef<string | null>(null);
  const photoBaseCacheKeyRef = useRef<string>('');
  const photoFacesRef = useRef<TrackedFace[]>([]);
  const videoARLoopRef = useRef<number | null>(null);
  const historyRef = useRef<StudioEditState[]>([createDefaultEditState()]);
  const historyIndexRef = useRef<number>(0);

  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [mediaType, setMediaType] = useState<'photo' | 'video'>('photo');
  const [mediaTitle, setMediaTitle] = useState<string>('Projeto sem título');
  const [sourceMediaId, setSourceMediaId] = useState<string | null>(null);
  const [sourceFileBlob, setSourceFileBlob] = useState<Blob | null>(null);
  const [mediaDims, setMediaDims] = useState<{ width: number; height: number; duration?: number }>({
    width: 0,
    height: 0,
  });

  const [editState, setEditState] = useState<StudioEditState>(() => createDefaultEditState());
  const [historyMeta, setHistoryMeta] = useState<{ index: number; total: number }>({
    index: 0,
    total: 1,
  });

  const [activeTab, setActiveTab] = useState<StudioTab>('adjust');
  const [selectedLayer, setSelectedLayer] = useState<SelectedLayerRef | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [holdOriginal, setHoldOriginal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [showExportSheet, setShowExportSheet] = useState(false);
  const [exportFormat, setExportFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>(
    () => getSupportedImageFormat(settings.exportFormat)
  );
  const [exportQuality, setExportQuality] = useState<number>(settings.exportQuality || 0.92);
  const [toast, setToast] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [arStatus, setArStatus] = useState<AREngineStatus>('idle');
  const [arFaceCount, setArFaceCount] = useState<number>(0);

  const [customPresets, setCustomPresets] = useState<FilterPreset[]>(() => loadCustomPresets());
  const [newPresetName, setNewPresetName] = useState('');
  const [showSavePreset, setShowSavePreset] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoThumbs, setVideoThumbs] = useState<VideoThumbnailFrame[]>([]);
  const [loadingThumbs, setLoadingThumbs] = useState(false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2800);
  }, []);

  const revokeOwnedUrl = useCallback(() => {
    if (ownedObjectUrlRef.current) {
      URL.revokeObjectURL(ownedObjectUrlRef.current);
      ownedObjectUrlRef.current = null;
    }
  }, []);

  const resetHistory = useCallback((initial: StudioEditState) => {
    historyRef.current = [initial];
    historyIndexRef.current = 0;
    setHistoryMeta({ index: 0, total: 1 });
    setEditState(initial);
  }, []);

  const commitHistorySnapshot = useCallback((snapshot: StudioEditState) => {
    const sliced = historyRef.current.slice(0, historyIndexRef.current + 1);
    const prev = sliced[sliced.length - 1];
    if (prev && JSON.stringify(prev) === JSON.stringify(snapshot)) return;
    sliced.push(snapshot);
    if (sliced.length > MAX_HISTORY) sliced.shift();
    historyRef.current = sliced;
    historyIndexRef.current = sliced.length - 1;
    setHistoryMeta({ index: historyIndexRef.current, total: sliced.length });
  }, []);

  const applyEdit = useCallback(
    (
      updater: StudioEditState | ((prev: StudioEditState) => StudioEditState),
      recordHistory: boolean = true
    ) => {
      setEditState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (recordHistory) {
          commitHistorySnapshot(next);
        }
        return next;
      });
    },
    [commitHistorySnapshot]
  );

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const snap = historyRef.current[historyIndexRef.current];
    setEditState(snap);
    setHistoryMeta({ index: historyIndexRef.current, total: historyRef.current.length });
  }, []);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const snap = historyRef.current[historyIndexRef.current];
    setEditState(snap);
    setHistoryMeta({ index: historyIndexRef.current, total: historyRef.current.length });
  }, []);

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    if (!mediaUrl) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mediaUrl, handleUndo, handleRedo]);

  // Load pending media handed off from Styles / Effects / Gallery
  useEffect(() => {
    if (!pendingLoad) return;
    revokeOwnedUrl();
    if (pendingLoad.srcUrl) {
      setMediaUrl(pendingLoad.srcUrl);
      setMediaType(pendingLoad.mediaType);
      setMediaTitle(
        pendingLoad.title || (pendingLoad.mediaType === 'video' ? 'Edição de Vídeo' : 'Edição de Foto')
      );
      setSourceMediaId(pendingLoad.mediaId || null);
      setSourceFileBlob(null);
    }
    const hydrated = hydrateEditState(
      pendingLoad.editState,
      pendingLoad.filterId || 'original',
      pendingLoad.effectId || 'effect-none',
      pendingLoad.lensId || 'ar-none'
    );
    resetHistory(hydrated);
    if (pendingLoad.lensId && pendingLoad.lensId !== 'ar-none') {
      setActiveTab('ar');
    } else if (pendingLoad.filterId && pendingLoad.filterId !== 'original') {
      setActiveTab('filters');
    } else {
      setActiveTab('adjust');
    }
    photoBaseCacheKeyRef.current = '';
    photoFacesRef.current = [];
    setCompareMode(false);
    setHoldOriginal(false);
    setSelectedLayer(null);
    setImportError(null);
    onClearPendingLoad();
  }, [pendingLoad, onClearPendingLoad, resetHistory, revokeOwnedUrl]);

  // Clean up object URLs & MediaPipe provider on unmount
  useEffect(() => {
    return () => {
      if (videoARLoopRef.current) cancelAnimationFrame(videoARLoopRef.current);
      arProviderRef.current?.dispose();
      arProviderRef.current = null;
      clearARParticles();
      revokeOwnedUrl();
    };
  }, [revokeOwnedUrl]);

  // Generate thumbnail strip when opening a video
  useEffect(() => {
    if (!mediaUrl || mediaType !== 'video') {
      setVideoThumbs([]);
      setLoadingThumbs(false);
      return;
    }
    const controller = new AbortController();
    setLoadingThumbs(true);
    setVideoThumbs([]);
    generateVideoThumbnails(mediaUrl, 10, 96, controller.signal).then((frames) => {
      if (!controller.signal.aborted) {
        setVideoThumbs(frames);
        setLoadingThumbs(false);
      }
    });
    return () => controller.abort();
  }, [mediaUrl, mediaType]);

  // Sync video volume & mute
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.max(0, Math.min(1, editState.videoVolume ?? 1));
    v.muted = Boolean(editState.videoMuted);
  }, [editState.videoVolume, editState.videoMuted]);

  const allPresets = useMemo(
    () => [...customPresets, ...FILTER_PRESETS.filter((f) => f.status !== 'prepared')],
    [customPresets]
  );

  const activeFilter = useMemo(
    () =>
      customPresets.find((f) => f.id === editState.filterId) || getFilterById(editState.filterId),
    [customPresets, editState.filterId]
  );
  const activeEffect = getEffectById(editState.effectId);
  const activeLens = getARLensById(editState.lensId || 'ar-none');
  const lensIntensity = editState.lensIntensity ?? activeLens.defaultIntensity ?? 90;
  const isLensActive = activeLens.id !== 'ar-none' && activeLens.availability === 'live';
  const beautyState = editState.beauty || defaultBeauty || DEFAULT_BEAUTY_SETTINGS;
  const isBeautyActive = hasActiveBeauty(beautyState);
  const needsLandmarksForPhoto =
    mediaType === 'photo' && (isLensActive || hasLandmarkBeauty(beautyState));

  const mergedParams = mergeFilterAndAdjustments(
    activeFilter,
    editState.filterIntensity,
    editState.adjustments,
    beautyState
  );
  const liveCssFilter = buildCssFilterString(mergedParams);
  const showingOriginal = holdOriginal;

  // Build transformed base canvas so AR & Beauty landmark coordinates match 1:1
  const buildTransformedBaseCanvas = useCallback(
    (
      source: HTMLImageElement | HTMLVideoElement,
      sourceW: number,
      sourceH: number,
      maxDimension: number
    ): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      const rotated = editState.rotation === 90 || editState.rotation === 270;
      const baseW = rotated ? sourceH : sourceW;
      const baseH = rotated ? sourceW : sourceH;

      let outW = baseW;
      let outH = baseH;
      if (editState.cropAspect === 'free' && editState.freeCrop) {
        outW = Math.max(2, Math.round(baseW * editState.freeCrop.w));
        outH = Math.max(2, Math.round(baseH * editState.freeCrop.h));
      } else if (editState.cropAspect !== 'original' && editState.cropAspect !== 'free') {
        const [rw, rh] = editState.cropAspect.split(':').map(Number);
        const targetRatio = rw / rh;
        const curRatio = baseW / baseH;
        if (curRatio > targetRatio) outW = Math.round(baseH * targetRatio);
        else outH = Math.round(baseW / targetRatio);
      }

      const down = Math.min(1, maxDimension / Math.max(outW, outH));
      const finalW = Math.max(2, Math.round(outW * down));
      const finalH = Math.max(2, Math.round(outH * down));
      c.width = finalW;
      c.height = finalH;

      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.save();
        if (editState.cropAspect === 'free' && editState.freeCrop) {
          const sx = editState.freeCrop.x * sourceW;
          const sy = editState.freeCrop.y * sourceH;
          const sw = editState.freeCrop.w * sourceW;
          const sh = editState.freeCrop.h * sourceH;
          ctx.translate(finalW / 2, finalH / 2);
          ctx.scale(editState.flipHorizontal ? -1 : 1, editState.flipVertical ? -1 : 1);
          ctx.rotate((editState.rotation * Math.PI) / 180);
          ctx.drawImage(
            source,
            sx,
            sy,
            sw,
            sh,
            -(rotated ? finalH : finalW) / 2,
            -(rotated ? finalW : finalH) / 2,
            rotated ? finalH : finalW,
            rotated ? finalW : finalH
          );
        } else {
          ctx.translate(finalW / 2, finalH / 2);
          ctx.scale(editState.flipHorizontal ? -1 : 1, editState.flipVertical ? -1 : 1);
          ctx.rotate((editState.rotation * Math.PI) / 180);
          const drawScale = Math.max(
            finalW / (rotated ? sourceH : sourceW),
            finalH / (rotated ? sourceW : sourceH)
          );
          const dw = sourceW * drawScale;
          const dh = sourceH * drawScale;
          ctx.drawImage(source, -dw / 2, -dh / 2, dw, dh);
        }
        ctx.restore();
      }
      return c;
    },
    [editState.cropAspect, editState.freeCrop, editState.flipHorizontal, editState.flipVertical, editState.rotation]
  );

  const ensureStudioARProvider = useCallback(
    async (mode: 'VIDEO' | 'IMAGE'): Promise<ARProvider | null> => {
      if (!arProviderRef.current) {
        arProviderRef.current = createDefaultARProvider();
      }
      setArStatus('loading-model');
      try {
        await arProviderRef.current.initialize(mode, Math.max(1, activeLens.maxFaces || 2));
        setArStatus('ready');
        return arProviderRef.current;
      } catch {
        setArStatus('error');
        notify('Não foi possível carregar o rastreamento facial local');
        return null;
      }
    },
    [activeLens.maxFaces, notify]
  );

  const redrawPhotoCanvas = useCallback(async () => {
    const img = photoImgRef.current;
    const canvas = previewCanvasRef.current;
    if (!img || !canvas || mediaType !== 'photo' || !img.complete || img.naturalWidth === 0) return;

    if (showingOriginal) {
      renderProcessedFrame({
        source: img,
        targetCanvas: canvas,
        sourceWidth: img.naturalWidth,
        sourceHeight: img.naturalHeight,
        aspectRatio: 'original',
        params: FILTER_PRESETS[0].params,
        maxDimension: 1200,
      });
      return;
    }

    let sourceForFilter: HTMLImageElement | HTMLCanvasElement = img;
    let srcW = img.naturalWidth;
    let srcH = img.naturalHeight;
    let outAspect: AspectRatioKey | 'original' | 'free' = editState.cropAspect;
    let outFreeCrop = editState.freeCrop;
    let outFlipH = editState.flipHorizontal;
    let outFlipV = Boolean(editState.flipVertical);
    let outRot: 0 | 90 | 180 | 270 = editState.rotation;

    if (needsLandmarksForPhoto) {
      const baseCanvas = buildTransformedBaseCanvas(img, img.naturalWidth, img.naturalHeight, 1200);
      const cacheKey = `${mediaUrl}|${editState.cropAspect}|${JSON.stringify(editState.freeCrop)}|${editState.rotation}|${editState.flipHorizontal}|${editState.flipVertical}`;

      if (photoBaseCacheKeyRef.current !== cacheKey) {
        const provider = await ensureStudioARProvider('IMAGE');
        if (provider) {
          const faces = provider.detectForImage(baseCanvas);
          photoFacesRef.current = faces;
          photoBaseCacheKeyRef.current = cacheKey;
          setArFaceCount(faces.length);
          setArStatus(faces.length > 0 ? 'tracking' : 'no-face');
        } else {
          photoFacesRef.current = [];
        }
      }

      const bctx = baseCanvas.getContext('2d', { willReadFrequently: true });
      if (bctx && photoFacesRef.current.length > 0) {
        if (isBeautyActive) {
          renderBeautyOnCanvas(bctx, baseCanvas.width, baseCanvas.height, photoFacesRef.current, beautyState);
        }
        if (isLensActive) {
          renderAREffectsOnCanvas({
            ctx: bctx,
            width: baseCanvas.width,
            height: baseCanvas.height,
            faces: photoFacesRef.current,
            lens: activeLens,
            intensityPct: lensIntensity,
            mirrored: false,
            timeSeconds: 0.4,
          });
        }
      }

      sourceForFilter = baseCanvas;
      srcW = baseCanvas.width;
      srcH = baseCanvas.height;
      outAspect = 'original';
      outFreeCrop = null;
      outFlipH = false;
      outFlipV = false;
      outRot = 0;
    } else {
      setArStatus((prev) => (prev === 'idle' ? prev : 'idle'));
      setArFaceCount((prev) => (prev === 0 ? prev : 0));
    }

    renderProcessedFrame({
      source: sourceForFilter,
      targetCanvas: canvas,
      sourceWidth: srcW,
      sourceHeight: srcH,
      aspectRatio: outAspect,
      freeCrop: outFreeCrop,
      mirrorHorizontal: outFlipH,
      mirrorVertical: outFlipV,
      rotation: outRot,
      params: mergedParams,
      effect: activeEffect.status === 'live' ? activeEffect : undefined,
      effectIntensity: editState.effectIntensity,
      dateStampEnabled: editState.dateStampEnabled,
      dateStampFormat: settings.dateStampFormat,
      frameStyle: editState.frameStyle || 'none',
      textOverlays: editState.textOverlays,
      stickers: editState.stickers,
      maxDimension: 1200,
    });
  }, [
    mediaType,
    mediaUrl,
    showingOriginal,
    editState,
    mergedParams,
    activeEffect,
    activeLens,
    isLensActive,
    isBeautyActive,
    beautyState,
    needsLandmarksForPhoto,
    lensIntensity,
    settings.dateStampFormat,
    buildTransformedBaseCanvas,
    ensureStudioARProvider,
  ]);

  useEffect(() => {
    void redrawPhotoCanvas();
  }, [redrawPhotoCanvas, compareMode]);

  // Frame-by-frame MediaPipe AR preview on imported videos (pauses lens cleanly if face disappears)
  useEffect(() => {
    if (mediaType !== 'video' || !isLensActive || !mediaUrl) {
      if (videoARLoopRef.current) {
        cancelAnimationFrame(videoARLoopRef.current);
        videoARLoopRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let lastTimestamp = -1;

    const startVideoAR = async () => {
      const provider = await ensureStudioARProvider('VIDEO');
      if (!provider || cancelled) return;

      const tick = (now: number) => {
        if (cancelled) return;
        const video = videoRef.current;
        const canvas = videoARCanvasRef.current;
        if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
          const baseCanvas = buildTransformedBaseCanvas(video, video.videoWidth, video.videoHeight, 960);
          if (canvas.width !== baseCanvas.width || canvas.height !== baseCanvas.height) {
            canvas.width = baseCanvas.width;
            canvas.height = baseCanvas.height;
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(baseCanvas, 0, 0);
            if (!showingOriginal) {
              const ts = now <= lastTimestamp ? lastTimestamp + 1 : now;
              lastTimestamp = ts;
              const faces = provider.detectForVideo(video, ts);
              setArFaceCount(faces.length);
              setArStatus(faces.length > 0 ? 'tracking' : 'no-face');
              if (faces.length > 0) {
                renderAREffectsOnCanvas({
                  ctx,
                  width: canvas.width,
                  height: canvas.height,
                  faces,
                  lens: activeLens,
                  intensityPct: lensIntensity,
                  mirrored: false,
                  timeSeconds: video.currentTime || ts / 1000,
                });
              }
            }
          }
        }
        videoARLoopRef.current = requestAnimationFrame(tick);
      };

      videoARLoopRef.current = requestAnimationFrame(tick);
    };

    void startVideoAR();
    return () => {
      cancelled = true;
      if (videoARLoopRef.current) {
        cancelAnimationFrame(videoARLoopRef.current);
        videoARLoopRef.current = null;
      }
    };
  }, [
    mediaType,
    mediaUrl,
    isLensActive,
    activeLens,
    lensIntensity,
    showingOriginal,
    buildTransformedBaseCanvas,
    ensureStudioARProvider,
  ]);

  const handleImportFile = async (file: File) => {
    setImportError(null);
    try {
      const info = await inspectImportedFile(file);
      revokeOwnedUrl();
      ownedObjectUrlRef.current = info.url;
      setMediaUrl(info.url);
      setMediaType(info.type);
      setMediaTitle(info.title);
      setSourceMediaId(null);
      setSourceFileBlob(info.file);
      setMediaDims({ width: info.width, height: info.height, duration: info.duration });
      const initial = createDefaultEditState();
      if (info.type === 'video' && info.duration) {
        initial.videoTrimStart = 0;
        initial.videoTrimEnd = info.duration;
      }
      resetHistory(initial);
      photoBaseCacheKeyRef.current = '';
      photoFacesRef.current = [];
      setCompareMode(false);
      setHoldOriginal(false);
      setSelectedLayer(null);
      setCurrentTime(0);
      setIsPlaying(false);
      setActiveTab('adjust');
      notify(info.type === 'video' ? 'Vídeo importado no Estúdio' : 'Foto importada no Estúdio');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Não foi possível importar o arquivo.');
    }
  };

  const handleOpenGalleryOrProjectItem = async (item: MediaItem) => {
    setImportError(null);
    revokeOwnedUrl();

    // If this project references an original media item, load the original blob non-destructively
    let backingItem: MediaItem = item;
    if (item.sourceMediaId) {
      const orig = await getMediaItemById(item.sourceMediaId);
      if (orig) backingItem = orig;
    }

    const url = createMediaObjectUrl(backingItem);
    if (!url) {
      setImportError('A mídia original deste projeto não foi encontrada no armazenamento local.');
      return;
    }
    if (backingItem.blob) {
      ownedObjectUrlRef.current = url;
    }
    setMediaUrl(url);
    setMediaType(backingItem.type);
    setMediaTitle(item.title.replace(/ \(Projeto\)| \(Rascunho\)$/i, ''));
    setSourceMediaId(backingItem.id);
    setSourceFileBlob(backingItem.blob || null);
    setMediaDims({
      width: backingItem.width,
      height: backingItem.height,
      duration: backingItem.duration,
    });
    const hydrated = hydrateEditState(
      item.editState,
      item.filterId || 'original',
      item.effectId || 'effect-none',
      item.lensId || 'ar-none'
    );
    if (backingItem.type === 'video' && (!hydrated.videoTrimEnd || hydrated.videoTrimEnd <= 0)) {
      hydrated.videoTrimEnd = backingItem.duration || 0;
    }
    resetHistory(hydrated);
    photoBaseCacheKeyRef.current = '';
    photoFacesRef.current = [];
    setCompareMode(false);
    setHoldOriginal(false);
    setSelectedLayer(null);
    setCurrentTime(hydrated.videoTrimStart || 0);
    setIsPlaying(false);
  };

  const handleOpenSample = (sampleUrl: string, title: string) => {
    revokeOwnedUrl();
    setImportError(null);
    setMediaUrl(sampleUrl);
    setMediaType('photo');
    setMediaTitle(title);
    setSourceMediaId(null);
    setSourceFileBlob(null);
    resetHistory(createDefaultEditState());
    photoBaseCacheKeyRef.current = '';
    photoFacesRef.current = [];
    setCompareMode(false);
    setHoldOriginal(false);
    setSelectedLayer(null);
  };

  const handleCloseEditor = () => {
    if (videoARLoopRef.current) {
      cancelAnimationFrame(videoARLoopRef.current);
      videoARLoopRef.current = null;
    }
    revokeOwnedUrl();
    setMediaUrl('');
    setSourceMediaId(null);
    setSourceFileBlob(null);
    setCompareMode(false);
    setHoldOriginal(false);
    setSelectedLayer(null);
    setShowExportSheet(false);
    setIsPlaying(false);
    setCurrentTime(0);
    photoBaseCacheKeyRef.current = '';
    photoFacesRef.current = [];
  };

  const buildHighResPhotoBlob = async (
    fmt: 'image/jpeg' | 'image/png' | 'image/webp' = exportFormat,
    quality: number = exportQuality
  ): Promise<{ blob: Blob; width: number; height: number }> => {
    const img = photoImgRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) {
      throw new Error('Imagem ainda carregando.');
    }
    const outCanvas = document.createElement('canvas');
    let sourceForFilter: HTMLImageElement | HTMLCanvasElement = img;
    let srcW = img.naturalWidth;
    let srcH = img.naturalHeight;
    let outAspect: AspectRatioKey | 'original' | 'free' = editState.cropAspect;
    let outFreeCrop = editState.freeCrop;
    let outFlipH = editState.flipHorizontal;
    let outFlipV = Boolean(editState.flipVertical);
    let outRot: 0 | 90 | 180 | 270 = editState.rotation;

    if (needsLandmarksForPhoto) {
      const baseCanvas = buildTransformedBaseCanvas(img, img.naturalWidth, img.naturalHeight, 2048);
      const bctx = baseCanvas.getContext('2d', { willReadFrequently: true });
      if (bctx && photoFacesRef.current.length > 0) {
        if (isBeautyActive) {
          renderBeautyOnCanvas(bctx, baseCanvas.width, baseCanvas.height, photoFacesRef.current, beautyState);
        }
        if (isLensActive) {
          renderAREffectsOnCanvas({
            ctx: bctx,
            width: baseCanvas.width,
            height: baseCanvas.height,
            faces: photoFacesRef.current,
            lens: activeLens,
            intensityPct: lensIntensity,
            mirrored: false,
            timeSeconds: 0.4,
          });
        }
      }
      sourceForFilter = baseCanvas;
      srcW = baseCanvas.width;
      srcH = baseCanvas.height;
      outAspect = 'original';
      outFreeCrop = null;
      outFlipH = false;
      outFlipV = false;
      outRot = 0;
    }

    const dims = renderProcessedFrame({
      source: sourceForFilter,
      targetCanvas: outCanvas,
      sourceWidth: srcW,
      sourceHeight: srcH,
      aspectRatio: outAspect,
      freeCrop: outFreeCrop,
      mirrorHorizontal: outFlipH,
      mirrorVertical: outFlipV,
      rotation: outRot,
      params: mergedParams,
      effect: activeEffect.status === 'live' ? activeEffect : undefined,
      effectIntensity: editState.effectIntensity,
      dateStampEnabled: editState.dateStampEnabled,
      dateStampFormat: settings.dateStampFormat,
      frameStyle: editState.frameStyle || 'none',
      textOverlays: editState.textOverlays,
      stickers: editState.stickers,
      maxDimension: 2048,
      applySharpnessPass: true,
    });
    const safeFmt = getSupportedImageFormat(fmt);
    const blob = await canvasToBlob(outCanvas, safeFmt, quality);
    return { blob, ...dims };
  };

  // Non-destructive save (project references sourceMediaId when available so big videos aren't duplicated)
  const handleSave = async (mode: 'edited' | 'project' | 'draft') => {
    if (!mediaUrl || isExporting) return;
    setIsExporting(true);
    try {
      const now = Date.now();
      if (mode === 'project' || mode === 'draft') {
        // Ensure original media exists once in IndexedDB
        let refId = sourceMediaId;
        if (!refId && sourceFileBlob) {
          refId = generateMediaId('src');
          const origItem: MediaItem = {
            id: refId,
            type: mediaType,
            title: mediaTitle,
            blob: sourceFileBlob,
            mimeType: sourceFileBlob.type || (mediaType === 'video' ? 'video/webm' : 'image/jpeg'),
            width: mediaDims.width || 1280,
            height: mediaDims.height || 720,
            duration: mediaDims.duration,
            createdAt: now,
            favorite: false,
            edited: false,
            source: 'import',
          };
          await saveMediaItem(origItem);
          onMediaSaved(origItem);
          setSourceMediaId(refId);
        }

        const thumb =
          mediaType === 'photo' && previewCanvasRef.current
            ? captureImageThumbnail(previewCanvasRef.current, 320)
            : videoRef.current
              ? captureImageThumbnail(videoRef.current, 320)
              : undefined;

        const projectItem: MediaItem = {
          id: generateMediaId(mode === 'draft' ? 'draft' : 'proj'),
          type: mediaType,
          title: `${mediaTitle} (${mode === 'draft' ? 'Rascunho' : 'Projeto'})`,
          sourceMediaId: refId || undefined,
          dataUrl: !refId ? mediaUrl : undefined,
          thumbnailDataUrl: thumb,
          mimeType: mediaType === 'video' ? 'video/webm' : exportFormat,
          width: mediaDims.width || 1280,
          height: mediaDims.height || 720,
          duration: mediaDims.duration,
          createdAt: now,
          updatedAt: now,
          favorite: false,
          edited: true,
          isProject: true,
          isDraft: mode === 'draft',
          filterId: editState.filterId,
          effectId: editState.effectId !== 'effect-none' ? editState.effectId : undefined,
          lensId: editState.lensId !== 'ar-none' ? editState.lensId : undefined,
          source: 'studio',
          editState: {
            ...editState,
            exportFormat,
            exportQuality,
          },
        };
        await saveMediaItem(projectItem);
        onMediaSaved(projectItem);
        notify(mode === 'draft' ? 'Rascunho salvo localmente' : 'Projeto salvo (original preservado)');
        return;
      }

      if (mediaType === 'photo') {
        const { blob, width, height } = await buildHighResPhotoBlob();
        const item: MediaItem = {
          id: generateMediaId('edit'),
          type: 'photo',
          title: `${mediaTitle} · ${activeFilter.name}`,
          blob,
          mimeType: exportFormat,
          width,
          height,
          createdAt: now,
          updatedAt: now,
          favorite: false,
          edited: true,
          filterId: editState.filterId,
          effectId: editState.effectId !== 'effect-none' ? editState.effectId : undefined,
          lensId: editState.lensId !== 'ar-none' ? editState.lensId : undefined,
          source: 'studio',
          editState,
        };
        await saveMediaItem(item);
        onMediaSaved(item);
        notify('Foto editada salva na Galeria');
      } else {
        await handleSave('project');
      }
    } catch {
      notify('Não foi possível salvar no armazenamento local');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportMedia = async () => {
    if (!mediaUrl || isExporting) return;
    setIsExporting(true);
    setShowExportSheet(false);

    try {
      if (mediaType === 'photo') {
        const { blob } = await buildHighResPhotoBlob(exportFormat, exportQuality);
        triggerDownload(blob, buildExportFilename(mediaTitle, exportFormat));
        notify('Foto exportada com sucesso');
      } else {
        const video = videoRef.current;
        if (!video || typeof MediaRecorder === 'undefined') {
          notify('Exportação de vídeo não suportada neste navegador');
          return;
        }
        const renderCanvas = document.createElement('canvas');
        const mimeType = getSupportedVideoMimeType();
        const canvasStream = renderCanvas.captureStream(30);

        // Attempt real audio preservation using captureStream() when browser supports it
        let audioTracksAdded = false;
        let tempAudioCtx: AudioContext | null = null;
        try {
          if (!editState.videoMuted) {
            const vidAny = video as HTMLVideoElement & {
              captureStream?: () => MediaStream;
              mozCaptureStream?: () => MediaStream;
            };
            const srcStream = vidAny.captureStream?.() || vidAny.mozCaptureStream?.();
            const audioTracks = srcStream?.getAudioTracks() || [];
            if (audioTracks.length > 0) {
              for (const t of audioTracks) {
                canvasStream.addTrack(t);
              }
              audioTracksAdded = true;
            }
          }
        } catch {
          // Audio capture unavailable in this browser context
        }

        const chunks: Blob[] = [];
        const recorder = new MediaRecorder(canvasStream, { mimeType });
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        const done = new Promise<Blob>((resolve, reject) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
          recorder.onerror = () => reject(new Error('Falha no codificador de vídeo.'));
        });

        const trimStart = Math.max(0, editState.videoTrimStart || 0);
        const trimEnd =
          editState.videoTrimEnd && editState.videoTrimEnd > trimStart
            ? Math.min(video.duration || editState.videoTrimEnd, editState.videoTrimEnd)
            : video.duration || 1;
        const clipLen = Math.max(0.2, trimEnd - trimStart);

        video.pause();
        video.currentTime = trimStart;
        video.muted = !audioTracksAdded;
        await video.play();
        recorder.start(200);
        setExportProgress(0);

        const expProvider = isLensActive ? await ensureStudioARProvider('VIDEO') : null;
        let lastTs = -1;

        await new Promise<void>((resolve) => {
          const tick = (now: number) => {
            if (video.ended || video.paused || video.currentTime >= trimEnd - 0.03) {
              video.pause();
              resolve();
              return;
            }
            let srcForFilter: HTMLVideoElement | HTMLCanvasElement = video;
            let srcW = video.videoWidth || 1280;
            let srcH = video.videoHeight || 720;
            let outAspect: AspectRatioKey | 'original' | 'free' = editState.cropAspect;
            let outFreeCrop = editState.freeCrop;
            let outFlipH = editState.flipHorizontal;
            let outFlipV = Boolean(editState.flipVertical);
            let outRot: 0 | 90 | 180 | 270 = editState.rotation;

            if (isLensActive && expProvider) {
              const baseCanvas = buildTransformedBaseCanvas(video, srcW, srcH, 1280);
              const bctx = baseCanvas.getContext('2d', { willReadFrequently: true });
              const ts = now <= lastTs ? lastTs + 1 : now;
              lastTs = ts;
              const faces = expProvider.detectForVideo(video, ts);
              if (bctx && faces.length > 0) {
                renderAREffectsOnCanvas({
                  ctx: bctx,
                  width: baseCanvas.width,
                  height: baseCanvas.height,
                  faces,
                  lens: activeLens,
                  intensityPct: lensIntensity,
                  mirrored: false,
                  timeSeconds: video.currentTime,
                });
              }
              srcForFilter = baseCanvas;
              srcW = baseCanvas.width;
              srcH = baseCanvas.height;
              outAspect = 'original';
              outFreeCrop = null;
              outFlipH = false;
              outFlipV = false;
              outRot = 0;
            }

            renderProcessedFrame({
              source: srcForFilter,
              targetCanvas: renderCanvas,
              sourceWidth: srcW,
              sourceHeight: srcH,
              aspectRatio: outAspect,
              freeCrop: outFreeCrop,
              mirrorHorizontal: outFlipH,
              mirrorVertical: outFlipV,
              rotation: outRot,
              params: mergedParams,
              effect: activeEffect.status === 'live' ? activeEffect : undefined,
              effectIntensity: editState.effectIntensity,
              dateStampEnabled: editState.dateStampEnabled,
              dateStampFormat: settings.dateStampFormat,
              frameStyle: editState.frameStyle || 'none',
              textOverlays: editState.textOverlays,
              stickers: editState.stickers,
              maxDimension: 1280,
              timeSeconds: video.currentTime,
            });
            setExportProgress(
              Math.min(99, Math.round(((video.currentTime - trimStart) / clipLen) * 100))
            );
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });

        recorder.stop();
        const blob = await done;
        video.muted = Boolean(editState.videoMuted);
        if (tempAudioCtx) {
          void (tempAudioCtx as AudioContext).close();
        }
        setExportProgress(null);
        triggerDownload(blob, buildExportFilename(mediaTitle, mimeType));
        notify(
          audioTracksAdded
            ? `Vídeo exportado em ${getVideoExportLabel(mimeType)} com áudio`
            : `Vídeo exportado em ${getVideoExportLabel(mimeType)} (navegador sem captura de áudio)`
        );
      }
    } catch {
      setExportProgress(null);
      notify('Falha ao exportar mídia — tente outro formato');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveCustomPreset = () => {
    const label = newPresetName.trim() || `Preset ${customPresets.length + 1}`;
    const created = saveCustomPreset(label, mergedParams);
    setCustomPresets((prev) => [created, ...prev]);
    setNewPresetName('');
    setShowSavePreset(false);
    applyEdit((prev) => ({ ...prev, filterId: created.id, filterIntensity: 100 }));
    notify(`Preset "${created.name}" salvo localmente`);
  };

  const liveEffects = EFFECT_ITEMS.filter((e) => e.status === 'live');
  const videoMimeLabel = getVideoExportLabel(getSupportedVideoMimeType());

  return (
    <div
      className="min-h-[calc(100vh-4.5rem)] lg:min-h-screen flex flex-col relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleImportFile(file);
      }}
    >
      {/* Hidden dedicated pickers */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportFile(f);
          e.target.value = '';
        }}
      />

      {mediaUrl && mediaType === 'photo' && (
        <img
          ref={photoImgRef}
          src={mediaUrl}
          alt=""
          crossOrigin="anonymous"
          className="hidden"
          onLoad={(e) => {
            const img = e.currentTarget;
            setMediaDims({ width: img.naturalWidth, height: img.naturalHeight });
            void redrawPhotoCanvas();
          }}
        />
      )}

      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-[#08090B]/75 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-3xl border border-dashed border-[#F0F1F3]/60 px-10 py-12 text-center space-y-2 glass-strong">
            <Upload className="w-8 h-8 text-[#F0F1F3] mx-auto" />
            <p className="text-base font-medium text-[#F0F1F3]">Solte sua foto ou vídeo para editar</p>
          </div>
        </div>
      )}

      {/* Top Glass Workspace Header */}
      <header className="sticky top-0 z-30 px-3 sm:px-6 lg:px-8 py-2.5 glass-chrome border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {mediaUrl && (
            <button
              type="button"
              onClick={handleCloseEditor}
              aria-label="Voltar ao início do Estúdio"
              className="w-9 h-9 rounded-xl glass-button flex items-center justify-center shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0 flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-semibold tracking-tight text-[#F0F1F3] whitespace-nowrap">
              Estúdio
            </h1>
            {mediaUrl && (
              <span className="hidden sm:inline text-xs text-[#858B94] truncate max-w-[200px]">
                · {mediaTitle}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!mediaUrl ? (
            <>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-button text-xs font-medium whitespace-nowrap"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Foto</span>
              </button>
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-button-active text-xs font-medium whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Vídeo</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleUndo}
                disabled={historyMeta.index <= 0}
                aria-label="Desfazer"
                className="w-9 h-9 rounded-xl glass-button flex items-center justify-center disabled:opacity-35"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={historyMeta.index >= historyMeta.total - 1}
                aria-label="Refazer"
                className="w-9 h-9 rounded-xl glass-button flex items-center justify-center disabled:opacity-35"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              {mediaType === 'photo' && (
                <>
                  <button
                    type="button"
                    onClick={() => setCompareMode((v) => !v)}
                    aria-label="Comparar antes e depois"
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap ${
                      compareMode ? 'glass-button-active' : 'glass-button'
                    }`}
                  >
                    <SplitSquareHorizontal className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Comparar</span>
                  </button>

                  {onOpenAIStudio && (
                    <button
                      type="button"
                      onClick={() => {
                        const existing = sourceMediaId
                          ? galleryItems.find((g) => g.id === sourceMediaId && g.type === 'photo')
                          : null;
                        if (existing) {
                          onOpenAIStudio(existing);
                          return;
                        }
                        if (sourceFileBlob) {
                          onOpenAIStudio({
                            id: sourceMediaId || `studio-temp-${Date.now()}`,
                            type: 'photo',
                            title: mediaTitle,
                            blob: sourceFileBlob,
                            mimeType: sourceFileBlob.type || 'image/jpeg',
                            width: mediaDims.width || 1,
                            height: mediaDims.height || 1,
                            createdAt: Date.now(),
                            favorite: false,
                            edited: false,
                            source: 'studio',
                          });
                        }
                      }}
                      disabled={!sourceMediaId && !sourceFileBlob}
                      aria-label="Abrir no VibeVerse Smart Editor"
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl glass-button text-xs font-medium whitespace-nowrap disabled:opacity-40"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">Smart Editor</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onPointerDown={() => setHoldOriginal(true)}
                onPointerUp={() => setHoldOriginal(false)}
                onPointerLeave={() => setHoldOriginal(false)}
                onPointerCancel={() => setHoldOriginal(false)}
                aria-label="Segurar para ver original"
                title="Segure para ver original"
                className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  holdOriginal ? 'glass-button-active' : 'glass-button'
                }`}
              >
                <Eye className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleSave('edited')}
                aria-label="Salvar na Galeria"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl glass-button text-xs font-medium whitespace-nowrap disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Salvar</span>
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => setShowExportSheet(true)}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl glass-button-active text-xs font-medium whitespace-nowrap disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportProgress !== null ? `${exportProgress}%` : 'Exportar'}</span>
              </button>
            </>
          )}
        </div>
      </header>

      {importError && (
        <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 text-xs text-rose-200 bg-rose-500/12 border border-rose-400/25 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3">
          <span>{importError}</span>
          <button type="button" onClick={() => setImportError(null)} aria-label="Fechar erro">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!mediaUrl ? (
        <StudioHome
          galleryItems={galleryItems}
          onImportPhoto={() => photoInputRef.current?.click()}
          onImportVideo={() => videoInputRef.current?.click()}
          onOpenSample={handleOpenSample}
          onOpenItem={(item) => void handleOpenGalleryOrProjectItem(item)}
          onDeleteItem={onDeleteMedia}
        />
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Preview Stage */}
          <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-6 lg:p-8 bg-[#08090B] relative min-h-[300px]">
            {mediaType === 'photo' ? (
              <div className="w-full max-w-[760px] flex flex-col items-center gap-3">
                {compareMode ? (
                  <BeforeAfterSlider
                    className="max-h-[58vh] rounded-2xl overflow-hidden border border-white/15 shadow-2xl"
                    original={
                      <img
                        src={mediaUrl}
                        alt="Original"
                        className="max-h-[58vh] w-auto object-contain block"
                      />
                    }
                    edited={
                      <canvas
                        ref={previewCanvasRef}
                        className="max-h-[58vh] w-auto max-w-full block"
                      />
                    }
                  />
                ) : (
                  <div className="relative rounded-2xl overflow-hidden border border-white/12 shadow-[0_24px_70px_rgba(0,0,0,0.65)] bg-[#111317]">
                    <canvas
                      ref={previewCanvasRef}
                      className="max-h-[60vh] w-auto max-w-full block"
                    />
                    {!showingOriginal && (
                      <StudioCanvasOverlay
                        textOverlays={editState.textOverlays}
                        stickers={editState.stickers}
                        selected={selectedLayer}
                        onSelect={setSelectedLayer}
                        onMoveText={(id, x, y) =>
                          setEditState((prev) => ({
                            ...prev,
                            textOverlays: prev.textOverlays.map((t) =>
                              t.id === id ? { ...t, x, y } : t
                            ),
                          }))
                        }
                        onMoveSticker={(id, x, y) =>
                          setEditState((prev) => ({
                            ...prev,
                            stickers: prev.stickers.map((s) =>
                              s.id === id ? { ...s, x, y } : s
                            ),
                          }))
                        }
                        onCommitHistory={() => commitHistorySnapshot(editState)}
                      />
                    )}
                    {showingOriginal && (
                      <span className="pointer-events-none absolute top-3 left-3 text-[11px] font-medium text-[#F0F1F3] glass-subtle px-2.5 py-0.5 rounded-lg">
                        Original
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#858B94] font-mono tabular-nums">
                  <span>
                    {mediaDims.width} × {mediaDims.height}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeFilter.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {editState.cropAspect === 'original'
                      ? 'Original'
                      : editState.cropAspect === 'free'
                        ? 'Livre'
                        : editState.cropAspect}
                  </span>
                  {isLensActive && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeLens.name}</span>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="w-full max-w-[760px] flex flex-col items-center gap-3">
                <div
                  className="relative w-full max-h-[52vh] rounded-2xl overflow-hidden border border-white/12 bg-[#111317] shadow-2xl flex items-center justify-center"
                  style={{
                    aspectRatio:
                      editState.cropAspect === 'original' || editState.cropAspect === 'free'
                        ? undefined
                        : getAspectRatioCss(editState.cropAspect),
                  }}
                >
                  <video
                    ref={videoRef}
                    src={mediaUrl}
                    muted={Boolean(editState.videoMuted)}
                    playsInline
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      setCurrentTime(v.currentTime);
                      const end = editState.videoTrimEnd || v.duration || 0;
                      if (end > 0 && v.currentTime >= end && !v.paused) {
                        v.currentTime = editState.videoTrimStart || 0;
                      }
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setMediaDims({
                        width: v.videoWidth,
                        height: v.videoHeight,
                        duration: v.duration,
                      });
                      setEditState((prev) =>
                        !prev.videoTrimEnd || prev.videoTrimEnd <= 0
                          ? { ...prev, videoTrimEnd: v.duration }
                          : prev
                      );
                    }}
                    style={{
                      filter: showingOriginal ? 'none' : liveCssFilter,
                      transform: `rotate(${editState.rotation}deg) scale(${editState.flipHorizontal ? -1 : 1}, ${editState.flipVertical ? -1 : 1})`,
                    }}
                    className={`w-full h-full max-h-[52vh] object-contain mx-auto ${isLensActive ? 'hidden' : 'block'}`}
                  />
                  {isLensActive && (
                    <canvas
                      ref={videoARCanvasRef}
                      style={{ filter: showingOriginal ? 'none' : liveCssFilter }}
                      className="w-full h-full max-h-[52vh] object-contain mx-auto block"
                    />
                  )}
                  {showingOriginal && (
                    <span className="pointer-events-none absolute top-3 left-3 text-[11px] font-medium text-[#F0F1F3] glass-subtle px-2.5 py-0.5 rounded-lg">
                      Original
                    </span>
                  )}
                  {!showingOriginal && editState.dateStampEnabled && (
                    <span className="pointer-events-none absolute bottom-4 right-4 font-mono text-sm text-[#FFB46E] drop-shadow">
                      {formatDateStamp(new Date(), settings.dateStampFormat)}
                    </span>
                  )}
                </div>

                <StudioTimeline
                  duration={mediaDims.duration || 1}
                  currentTime={currentTime}
                  trimStart={editState.videoTrimStart || 0}
                  trimEnd={editState.videoTrimEnd || mediaDims.duration || 1}
                  isPlaying={isPlaying}
                  isMuted={Boolean(editState.videoMuted)}
                  volume={editState.videoVolume ?? 1}
                  thumbnails={videoThumbs}
                  isLoadingThumbnails={loadingThumbs}
                  onSeek={(t) => {
                    if (videoRef.current) videoRef.current.currentTime = t;
                    setCurrentTime(t);
                  }}
                  onTogglePlay={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.paused) {
                      const start = editState.videoTrimStart || 0;
                      const end = editState.videoTrimEnd || v.duration || 0;
                      if (end > 0 && (v.currentTime < start || v.currentTime >= end - 0.05)) {
                        v.currentTime = start;
                      }
                      void v.play();
                    } else {
                      v.pause();
                    }
                  }}
                  onToggleMute={() =>
                    applyEdit((prev) => ({ ...prev, videoMuted: !prev.videoMuted }), false)
                  }
                  onChangeVolume={(vol) =>
                    applyEdit(
                      (prev) => ({ ...prev, videoVolume: vol, videoMuted: vol === 0 }),
                      false
                    )
                  }
                  onChangeTrim={(start, end) =>
                    applyEdit(
                      (prev) => ({ ...prev, videoTrimStart: start, videoTrimEnd: end }),
                      true
                    )
                  }
                />

                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#858B94] font-mono tabular-nums">
                  <span>
                    {mediaDims.width} × {mediaDims.height}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDuration(mediaDims.duration)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeFilter.name}</span>
                  {isLensActive && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {arStatus === 'tracking' ? `AR ${arFaceCount}` : arStatus === 'no-face' ? 'Sem rosto' : 'AR'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            {toast && (
              <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 glass-strong text-[#F0F1F3] text-xs px-4 py-2 rounded-xl whitespace-nowrap">
                {toast}
              </div>
            )}
          </div>

          {/* Inspector Tool Sidebar */}
          <aside className="w-full lg:w-[356px] xl:w-[380px] shrink-0 glass-chrome border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col lg:max-h-[calc(100vh-56px)]">
            <div className="p-2 border-b border-white/10 flex gap-1 overflow-x-auto no-scrollbar">
              {([
                { id: 'adjust', label: 'Ajustes' },
                { id: 'filters', label: 'Filtros' },
                { id: 'beauty', label: 'Beleza' },
                { id: 'ar', label: 'AR' },
                { id: 'effects', label: 'Efeitos' },
                { id: 'crop', label: 'Recorte' },
                { id: 'compose', label: 'Texto' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                    activeTab === tab.id
                      ? 'bg-[#F0F1F3] text-[#08090B]'
                      : 'text-[#858B94] hover:text-[#F0F1F3]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto vibe-scroll p-4 sm:p-5 space-y-5 pb-20 lg:pb-5">
              {activeTab === 'adjust' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#858B94]">
                      Toque no nome do ajuste para zerar individualmente.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        applyEdit((prev) => ({
                          ...prev,
                          adjustments: { ...DEFAULT_STUDIO_ADJUSTMENTS },
                        }))
                      }
                      className="text-[11px] text-[#C4C8CE] hover:text-[#F0F1F3] whitespace-nowrap"
                    >
                      Zerar
                    </button>
                  </div>

                  {([
                    { key: 'exposure', label: 'Exposição', min: -50, max: 50 },
                    { key: 'brightness', label: 'Brilho', min: -50, max: 50 },
                    { key: 'contrast', label: 'Contraste', min: -50, max: 50 },
                    { key: 'saturation', label: 'Saturação', min: -100, max: 100 },
                    { key: 'temperature', label: 'Temperatura', min: -50, max: 50 },
                    { key: 'tint', label: 'Matiz (Tint)', min: -50, max: 50 },
                    { key: 'highlights', label: 'Altas-luzes', min: -50, max: 50 },
                    { key: 'shadows', label: 'Sombras', min: -50, max: 50 },
                    { key: 'clarity', label: 'Claridade', min: -50, max: 100 },
                    { key: 'sharpness', label: 'Nitidez', min: 0, max: 100, disabled: mediaType === 'video' },
                    { key: 'fade', label: 'Esmaecer (Fade)', min: 0, max: 50 },
                    { key: 'vignette', label: 'Vinheta', min: 0, max: 100 },
                    { key: 'grain', label: 'Grão', min: 0, max: 100 },
                  ] as Array<{
                    key: keyof StudioAdjustments;
                    label: string;
                    min: number;
                    max: number;
                    disabled?: boolean;
                  }>).map((ctrl) => (
                    <SliderControl
                      key={ctrl.key}
                      label={ctrl.label}
                      value={editState.adjustments[ctrl.key]}
                      min={ctrl.min}
                      max={ctrl.max}
                      disabled={ctrl.disabled}
                      onChange={(v) =>
                        applyEdit((prev) => ({
                          ...prev,
                          adjustments: { ...prev.adjustments, [ctrl.key]: v },
                        }))
                      }
                    />
                  ))}

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                    <span className="text-xs text-[#C4C8CE]">Carimbo de data</span>
                    <button
                      type="button"
                      onClick={() =>
                        applyEdit((prev) => ({
                          ...prev,
                          dateStampEnabled: !prev.dateStampEnabled,
                        }))
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                        editState.dateStampEnabled ? 'glass-button-active' : 'glass-button'
                      }`}
                    >
                      {editState.dateStampEnabled ? 'Ativo' : 'Off'}
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'filters' && (
                <div className="space-y-4">
                  <SliderControl
                    label="Intensidade"
                    value={editState.filterIntensity}
                    min={0}
                    max={100}
                    defaultValue={100}
                    unit="%"
                    onChange={(v) => applyEdit((prev) => ({ ...prev, filterIntensity: v }))}
                  />

                  {!showSavePreset ? (
                    <button
                      type="button"
                      onClick={() => setShowSavePreset(true)}
                      className="w-full py-2 rounded-xl glass-button text-xs font-medium inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Salvar ajuste como preset personalizado</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        placeholder="Nome do preset…"
                        className="flex-1 px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-xs text-[#F0F1F3]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveCustomPreset}
                        aria-label="Confirmar preset"
                        className="p-2 rounded-xl glass-button-active"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSavePreset(false)}
                        aria-label="Cancelar"
                        className="p-2 rounded-xl glass-button"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2.5">
                    {allPresets.map((preset) => {
                      const active = editState.filterId === preset.id;
                      const isCustom = preset.id.startsWith('custom_');
                      return (
                        <div key={preset.id} className="relative group">
                          <button
                            type="button"
                            onClick={() =>
                              applyEdit((prev) => ({
                                ...prev,
                                filterId: preset.id,
                                filterIntensity: preset.defaultIntensity ?? 100,
                              }))
                            }
                            className="w-full text-left"
                          >
                            <div
                              className={`aspect-[3/4] rounded-xl overflow-hidden border transition-all ${
                                active ? 'border-[#F0F1F3] ring-1 ring-white/40' : 'border-white/10'
                              }`}
                            >
                              <img
                                src={preset.previewImage}
                                alt={preset.name}
                                referrerPolicy="no-referrer"
                                style={{ filter: buildPreviewFilterCss(preset, 100) }}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span
                              className={`block mt-1 text-[11px] truncate ${
                                active ? 'text-[#F0F1F3] font-medium' : 'text-[#858B94]'
                              }`}
                            >
                              {preset.name}
                            </span>
                          </button>
                          {isCustom && (
                            <button
                              type="button"
                              aria-label={`Excluir ${preset.name}`}
                              onClick={() => {
                                deleteCustomPreset(preset.id);
                                setCustomPresets((prev) => prev.filter((p) => p.id !== preset.id));
                                if (active) {
                                  applyEdit((prev) => ({ ...prev, filterId: 'original' }));
                                }
                              }}
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-black/70 text-[#F0F1F3] flex items-center justify-center opacity-0 group-hover:opacity-100"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'beauty' && (
                <StudioBeautyPanel
                  beauty={beautyState}
                  arStatus={arStatus}
                  faceCount={arFaceCount}
                  mediaType={mediaType}
                  onChange={(next) => applyEdit((prev) => ({ ...prev, beauty: next }))}
                />
              )}

              {activeTab === 'ar' && (
                <div className="space-y-4">
                  <div className="glass-panel rounded-xl px-3 py-2.5 flex items-center gap-2 text-[11px] text-[#C4C8CE]">
                    <ScanFace className="w-4 h-4 text-[#F0F1F3] shrink-0" />
                    <span className="leading-snug">
                      {!isLensActive
                        ? `Escolha uma lente compatível com ${mediaType === 'photo' ? 'foto' : 'vídeo'}.`
                        : arStatus === 'loading-model'
                          ? 'Carregando MediaPipe Face Landmarker local…'
                          : arStatus === 'tracking'
                            ? `${arFaceCount} rosto(s) rastreado(s) nesta mídia.`
                            : arStatus === 'no-face'
                              ? 'Nenhum rosto detectado. O efeito pausa até recuperar o rosto.'
                              : arStatus === 'error'
                                ? 'Falha ao carregar o motor facial local.'
                                : 'Pronto para rastreamento.'}
                    </span>
                  </div>

                  {isLensActive && activeLens.supportsIntensity && (
                    <SliderControl
                      label={`Intensidade · ${activeLens.name}`}
                      value={lensIntensity}
                      min={0}
                      max={100}
                      defaultValue={activeLens.defaultIntensity}
                      unit="%"
                      onChange={(v) => applyEdit((prev) => ({ ...prev, lensIntensity: v }))}
                    />
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    {AR_LENSES.filter((lens) => {
                      if (lens.id === 'ar-none') return true;
                      if (lens.availability !== 'live') return false;
                      return mediaType === 'photo'
                        ? lens.compatibleMedia.includes('imported-photo')
                        : lens.compatibleMedia.includes('imported-video');
                    }).map((lens) => {
                      const active = (editState.lensId || 'ar-none') === lens.id;
                      return (
                        <button
                          key={lens.id}
                          type="button"
                          onClick={() => {
                            clearARParticles();
                            applyEdit((prev) => ({
                              ...prev,
                              lensId: lens.id,
                              lensIntensity: lens.id === 'ar-none' ? 0 : lens.defaultIntensity,
                            }));
                          }}
                          className="text-left group"
                        >
                          <div
                            className={`aspect-[3/4] rounded-xl overflow-hidden border transition-all ${
                              active ? 'border-[#F0F1F3] ring-1 ring-white/40' : 'border-white/10'
                            }`}
                          >
                            <img
                              src={lens.thumbnailImage}
                              alt={lens.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <span
                            className={`block mt-1 text-[10px] truncate ${
                              active ? 'text-[#F0F1F3] font-medium' : 'text-[#858B94]'
                            }`}
                          >
                            {lens.id === 'ar-none' ? 'Original' : lens.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Honest note about live-only / external SDK lenses */}
                  <p className="text-[11px] text-[#858B94] leading-relaxed pt-2 border-t border-white/10">
                    {mediaType === 'photo'
                      ? 'Lentes reativas a piscadas/sorriso (ex.: Sorriso & Corações, Piscada Estelar) funcionam apenas em câmera ao vivo e vídeo.'
                      : 'Quando o rosto sai de quadro, o efeito pausa automaticamente.'}{' '}
                    {SNAP_CAMERA_KIT_INFO.name}: {SNAP_CAMERA_KIT_INFO.note}
                  </p>
                </div>
              )}

              {activeTab === 'effects' && (
                <div className="space-y-4">
                  <SliderControl
                    label="Intensidade do efeito"
                    value={editState.effectIntensity}
                    min={0}
                    max={100}
                    defaultValue={60}
                    unit="%"
                    onChange={(v) => applyEdit((prev) => ({ ...prev, effectIntensity: v }))}
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    {liveEffects.map((effect) => {
                      const active = editState.effectId === effect.id;
                      return (
                        <button
                          key={effect.id}
                          type="button"
                          onClick={() => applyEdit((prev) => ({ ...prev, effectId: effect.id }))}
                          className={`px-3.5 py-3 rounded-xl border text-left transition-all ${
                            active
                              ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                              : 'bg-white/[0.04] border-white/10 text-[#C4C8CE] hover:text-[#F0F1F3]'
                          }`}
                        >
                          <span className="block text-xs font-medium">{effect.name}</span>
                          <span
                            className={`block text-[10px] mt-0.5 line-clamp-1 ${
                              active ? 'text-[#292D33]' : 'text-[#858B94]'
                            }`}
                          >
                            {effect.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'crop' && (
                <div className="space-y-5">
                  <div className="space-y-2.5">
                    <span className="text-xs font-medium text-[#C4C8CE]">Proporção</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {CROP_OPTIONS.filter((opt) => (mediaType === 'video' ? opt !== 'free' : true)).map(
                        (opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              applyEdit((prev) => ({
                                ...prev,
                                cropAspect: opt,
                                freeCrop: opt === 'free' ? prev.freeCrop || DEFAULT_FREE_CROP : prev.freeCrop,
                              }))
                            }
                            className={`py-2.5 rounded-xl text-[11px] font-mono transition-all ${
                              editState.cropAspect === opt ? 'glass-button-active' : 'glass-button'
                            }`}
                          >
                            {opt === 'original' ? 'Orig.' : opt === 'free' ? 'Livre' : opt}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {editState.cropAspect === 'free' && mediaType === 'photo' && (
                    <div className="space-y-3 pt-2 border-t border-white/10">
                      <span className="text-xs font-medium text-[#C4C8CE]">Recorte livre</span>
                      <SliderControl
                        label="Posição X"
                        value={Math.round((editState.freeCrop?.x ?? DEFAULT_FREE_CROP.x) * 100)}
                        min={0}
                        max={80}
                        unit="%"
                        onChange={(v) =>
                          applyEdit((prev) => {
                            const cur = prev.freeCrop || DEFAULT_FREE_CROP;
                            const x = v / 100;
                            return { ...prev, freeCrop: { ...cur, x, w: Math.min(cur.w, 1 - x) } };
                          })
                        }
                      />
                      <SliderControl
                        label="Posição Y"
                        value={Math.round((editState.freeCrop?.y ?? DEFAULT_FREE_CROP.y) * 100)}
                        min={0}
                        max={80}
                        unit="%"
                        onChange={(v) =>
                          applyEdit((prev) => {
                            const cur = prev.freeCrop || DEFAULT_FREE_CROP;
                            const y = v / 100;
                            return { ...prev, freeCrop: { ...cur, y, h: Math.min(cur.h, 1 - y) } };
                          })
                        }
                      />
                      <SliderControl
                        label="Largura"
                        value={Math.round((editState.freeCrop?.w ?? DEFAULT_FREE_CROP.w) * 100)}
                        min={20}
                        max={100 - Math.round((editState.freeCrop?.x ?? DEFAULT_FREE_CROP.x) * 100)}
                        defaultValue={84}
                        unit="%"
                        onChange={(v) =>
                          applyEdit((prev) => ({
                            ...prev,
                            freeCrop: { ...(prev.freeCrop || DEFAULT_FREE_CROP), w: v / 100 },
                          }))
                        }
                      />
                      <SliderControl
                        label="Altura"
                        value={Math.round((editState.freeCrop?.h ?? DEFAULT_FREE_CROP.h) * 100)}
                        min={20}
                        max={100 - Math.round((editState.freeCrop?.y ?? DEFAULT_FREE_CROP.y) * 100)}
                        defaultValue={84}
                        unit="%"
                        onChange={(v) =>
                          applyEdit((prev) => ({
                            ...prev,
                            freeCrop: { ...(prev.freeCrop || DEFAULT_FREE_CROP), h: v / 100 },
                          }))
                        }
                      />
                    </div>
                  )}

                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <span className="text-xs font-medium text-[#C4C8CE]">Transformar</span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          applyEdit((prev) => ({
                            ...prev,
                            rotation: (((prev.rotation + 90) % 360) as 0 | 90 | 180 | 270),
                          }))
                        }
                        className="inline-flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl glass-button text-[11px] font-medium"
                      >
                        <RotateCw className="w-4 h-4" />
                        <span>{editState.rotation}°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applyEdit((prev) => ({ ...prev, flipHorizontal: !prev.flipHorizontal }))
                        }
                        className={`inline-flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-[11px] font-medium ${
                          editState.flipHorizontal ? 'glass-button-active' : 'glass-button'
                        }`}
                      >
                        <FlipHorizontal2 className="w-4 h-4" />
                        <span>Horizontal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applyEdit((prev) => ({ ...prev, flipVertical: !prev.flipVertical }))
                        }
                        className={`inline-flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-[11px] font-medium ${
                          editState.flipVertical ? 'glass-button-active' : 'glass-button'
                        }`}
                      >
                        <FlipVertical2 className="w-4 h-4" />
                        <span>Vertical</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'compose' && (
                <StudioCompositionPanel
                  textOverlays={editState.textOverlays}
                  stickers={editState.stickers}
                  frameStyle={editState.frameStyle || 'none'}
                  dateStampFormat={settings.dateStampFormat}
                  selectedLayer={selectedLayer}
                  onSelectLayer={setSelectedLayer}
                  onChangeTextOverlays={(next) =>
                    applyEdit((prev) => ({ ...prev, textOverlays: next }))
                  }
                  onChangeStickers={(next) => applyEdit((prev) => ({ ...prev, stickers: next }))}
                  onChangeFrameStyle={(style) =>
                    applyEdit((prev) => ({ ...prev, frameStyle: style }))
                  }
                />
              )}
            </div>

            <div className="p-3.5 border-t border-white/10 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const base = createDefaultEditState();
                  if (mediaType === 'video' && mediaDims.duration) {
                    base.videoTrimEnd = mediaDims.duration;
                  }
                  applyEdit(base);
                  setSelectedLayer(null);
                  notify('Ajustes redefinidos (original intacto)');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl glass-button text-xs font-medium shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Redefinir</span>
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleSave('draft')}
                className="flex-1 py-2.5 rounded-xl glass-button text-xs font-medium disabled:opacity-40"
              >
                Rascunho
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleSave('project')}
                className="flex-1 py-2.5 rounded-xl glass-button text-xs font-medium disabled:opacity-40"
              >
                Projeto
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Export Sheet */}
      {showExportSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setShowExportSheet(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl glass-strong p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F0F1F3]">
                Exportar {mediaType === 'photo' ? 'foto' : 'vídeo'}
              </h2>
              <button
                type="button"
                onClick={() => setShowExportSheet(false)}
                aria-label="Fechar exportação"
                className="w-8 h-8 rounded-lg glass-button flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {mediaType === 'photo' ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <span className="text-xs text-[#C4C8CE]">Formato de saída</span>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { id: 'image/jpeg', label: 'JPEG' },
                      { id: 'image/png', label: 'PNG' },
                      { id: 'image/webp', label: 'WebP' },
                    ] as const).map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setExportFormat(fmt.id)}
                        className={`py-2.5 rounded-xl text-xs font-mono ${
                          exportFormat === fmt.id ? 'glass-button-active' : 'glass-button'
                        }`}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>
                </div>
                {exportFormat !== 'image/png' && (
                  <SliderControl
                    label="Qualidade"
                    value={Math.round(exportQuality * 100)}
                    min={60}
                    max={100}
                    defaultValue={92}
                    unit="%"
                    onChange={(v) => setExportQuality(v / 100)}
                  />
                )}
                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  Inclui todos os ajustes, filtro, beleza facial, lente AR compatível, texto, selos, moldura e recorte. O arquivo original nunca é alterado.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-[#C4C8CE]">
                <div className="glass-panel rounded-xl p-3 space-y-1 font-mono text-[11px] tabular-nums">
                  <p>Formato suportado: {videoMimeLabel}</p>
                  <p>
                    Corte: {formatDuration(editState.videoTrimStart || 0)} –{' '}
                    {formatDuration(editState.videoTrimEnd || mediaDims.duration || 0)}
                  </p>
                  <p>Áudio: {editState.videoMuted ? 'Silenciado' : 'Preservado quando suportado pelo navegador'}</p>
                </div>
                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  A exportação processa o vídeo em tempo real pelo navegador usando Canvas e MediaRecorder. Em vídeos longos, mantenha esta aba aberta até concluir.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleExportMedia()}
              className="w-full py-3 rounded-xl glass-button-active text-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Exportar agora</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
