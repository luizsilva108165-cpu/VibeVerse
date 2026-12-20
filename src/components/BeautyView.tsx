import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Camera,
  Check,
  Download,
  Droplets,
  Eye,
  Film,
  ImagePlus,
  Layers,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  ScanFace,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Square,
  Trash2,
  Undo2,
  UserRound,
  Video,
  Wand2,
} from 'lucide-react';
import type { BeautyPreset, BeautySettings } from '../types';
import type { ARProvider, TrackedFace } from '../types/ar';
import {
  BEAUTY_PRESETS,
  BLUSH_SHADES,
  BLUSH_STYLES,
  BRONZER_SHADES,
  BROW_SHADES,
  BROW_STYLES,
  DEFAULT_BEAUTY_SETTINGS,
  EYELINER_SHADES,
  EYELINER_STYLES,
  EYESHADOW_STYLES,
  EYE_SHADES,
  FOUNDATION_SHADES,
  HAIR_SHADES,
  IRIS_SHADES,
  LIP_FINISHES,
  LIP_SHADES,
  normalizeBeautySettings,
} from '../data/beauty';
import { FILTER_PRESETS, getFilterById } from '../data/filters';
import { EFFECT_ITEMS, getEffectById } from '../data/effects';
import { EDITORIAL_ASSETS } from '../data/assets';
import { SliderControl } from './SliderControl';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { openCameraStream, stopMediaStream } from '../services/cameraService';
import { createDefaultARProvider } from '../services/ar/arProvider';
import {
  getBodySubtleTransform,
  hasActiveBeauty,
  hasLandmarkBeauty,
  renderBeautyOnCanvas,
} from '../services/beautyRenderer';
import {
  buildCssFilterString,
  drawOpticalOverlays,
  mergeFilterAndAdjustments,
} from '../services/filterEngine';
import { canvasToBlob, triggerDownload } from '../services/exportService';
import {
  deleteCustomBeautyPreset,
  loadCustomBeautyPresets,
  saveCustomBeautyPreset,
} from '../services/customBeautyPresetsService';

interface BeautyViewProps {
  beautySettings: BeautySettings;
  onChangeBeauty: (next: BeautySettings) => void;
  onApplyToCamera: () => void;
}

type BeautyTab =
  | 'retouch'
  | 'face'
  | 'makeup'
  | 'eyes'
  | 'skin'
  | 'hair'
  | 'body'
  | 'filters'
  | 'effects'
  | 'presets';

type MakeupSubTab = 'face' | 'eyes' | 'lips';
type PreviewSource = 'portrait' | 'camera' | 'photo' | 'video';

const TABS: Array<{ id: BeautyTab; label: string; icon: typeof Sparkles }> = [
  { id: 'retouch', label: 'Retoque', icon: Wand2 },
  { id: 'face', label: 'Rosto', icon: ScanFace },
  { id: 'makeup', label: 'Maquiagem', icon: Palette },
  { id: 'eyes', label: 'Olhos', icon: Eye },
  { id: 'skin', label: 'Pele', icon: Droplets },
  { id: 'hair', label: 'Cabelo', icon: Scissors },
  { id: 'body', label: 'Corpo', icon: UserRound },
  { id: 'filters', label: 'Filtros', icon: SlidersHorizontal },
  { id: 'effects', label: 'Efeitos', icon: Sparkles },
  { id: 'presets', label: 'Presets', icon: Layers },
];

const BEAUTY_FILTER_IDS = [
  'original',
  'portrait-soft',
  'silk-skin',
  'golden-hour',
  'peach-film',
  'clean-editorial',
  'warm-matte',
  'silver-mono',
  'noir-classic',
];

function SwatchRow({
  shades,
  value,
  onSelect,
  ariaPrefix,
}: {
  shades: Array<{ id: string; label: string; color: string }>;
  value: string;
  onSelect: (color: string) => void;
  ariaPrefix: string;
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {shades.map((shade) => {
        const active = value.toLowerCase() === shade.color.toLowerCase();
        return (
          <button
            key={shade.id}
            type="button"
            title={shade.label}
            aria-label={`${ariaPrefix} ${shade.label}`}
            onClick={() => onSelect(shade.color)}
            className={`w-7 h-7 rounded-full border-2 transition-transform shrink-0 ${
              active ? 'border-[#F0F1F3] scale-110' : 'border-white/20 hover:scale-105'
            }`}
            style={{ backgroundColor: shade.color }}
          />
        );
      })}
      <label
        title="Cor personalizada"
        className="relative w-7 h-7 rounded-full border border-dashed border-white/35 flex items-center justify-center cursor-pointer hover:border-[#F0F1F3] overflow-hidden shrink-0"
      >
        <input
          type="color"
          value={value || '#C66E7C'}
          onChange={(e) => onSelect(e.target.value)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-label={`${ariaPrefix} personalizada`}
        />
        <Plus className="w-3.5 h-3.5 text-[#C4C8CE]" />
      </label>
    </div>
  );
}

function StyleSegmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 bg-black/35 p-1 rounded-xl border border-white/8 overflow-x-auto no-scrollbar">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`flex-1 min-w-[58px] px-2 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all ${
              active
                ? 'bg-[#F0F1F3] text-[#08090B]'
                : 'text-[#858B94] hover:text-[#F0F1F3]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function BeautyView({
  beautySettings,
  onChangeBeauty,
  onApplyToCamera,
}: BeautyViewProps) {
  const beauty = useMemo(() => normalizeBeautySettings(beautySettings), [beautySettings]);

  const [activeTab, setActiveTab] = useState<BeautyTab>('retouch');
  const [makeupSubTab, setMakeupSubTab] = useState<MakeupSubTab>('face');
  const [compareMode, setCompareMode] = useState(false);
  const [holdOriginal, setHoldOriginal] = useState(false);
  const [previewSource, setPreviewSource] = useState<PreviewSource>('portrait');
  const [notice, setNotice] = useState<string | null>(null);
  const [faceCount, setFaceCount] = useState(0);
  const [trackingState, setTrackingState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  // Imported media state
  const [importedPhotoUrl, setImportedPhotoUrl] = useState<string | null>(null);
  const [importedVideoUrl, setImportedVideoUrl] = useState<string | null>(null);
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);

  // Undo/Redo history
  const [undoStack, setUndoStack] = useState<BeautySettings[]>([]);
  const [redoStack, setRedoStack] = useState<BeautySettings[]>([]);

  // Custom presets
  const [customPresets, setCustomPresets] = useState<BeautyPreset[]>(() =>
    loadCustomBeautyPresets()
  );
  const [newPresetName, setNewPresetName] = useState('');
  const [showSavePreset, setShowSavePreset] = useState(false);

  // DOM & engine refs
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const photoImgRef = useRef<HTMLImageElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const arProviderRef = useRef<ARProvider | null>(null);
  const staticFacesRef = useRef<TrackedFace[]>([]);
  const lastStaticKeyRef = useRef('');
  const rafRef = useRef<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const beautyRef = useRef(beauty);
  const holdOriginalRef = useRef(holdOriginal);
  const compareModeRef = useRef(compareMode);

  beautyRef.current = beauty;
  holdOriginalRef.current = holdOriginal;
  compareModeRef.current = compareMode;

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const commitBeauty = useCallback(
    (next: BeautySettings, pushHistory = true) => {
      if (pushHistory) {
        setUndoStack((prev) => [...prev.slice(-39), beautyRef.current]);
        setRedoStack([]);
      }
      onChangeBeauty(next);
    },
    [onChangeBeauty]
  );

  const update = useCallback(
    <K extends keyof BeautySettings>(key: K, value: BeautySettings[K]) => {
      commitBeauty({ ...beautyRef.current, [key]: value, presetId: 'custom' });
    },
    [commitBeauty]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-39), beautyRef.current]);
    onChangeBeauty(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-39), beautyRef.current]);
    onChangeBeauty(next);
  };

  const resetCategory = (keys: Array<keyof BeautySettings>) => {
    const patch: Partial<BeautySettings> = { presetId: 'custom' };
    for (const k of keys) {
      (patch as Record<string, unknown>)[k] = DEFAULT_BEAUTY_SETTINGS[k];
    }
    commitBeauty({ ...beautyRef.current, ...patch });
  };

  // Cleanup imported object URLs and AR provider on unmount
  useEffect(() => {
    return () => {
      stopMediaStream(streamRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      arProviderRef.current?.dispose();
      arProviderRef.current = null;
      if (importedPhotoUrl) URL.revokeObjectURL(importedPhotoUrl);
      if (importedVideoUrl) URL.revokeObjectURL(importedVideoUrl);
    };
  }, [importedPhotoUrl, importedVideoUrl]);

  // Lazy AR provider initialization
  const ensureProvider = useCallback(
    async (mode: 'IMAGE' | 'VIDEO'): Promise<ARProvider | null> => {
      if (!arProviderRef.current) {
        arProviderRef.current = createDefaultARProvider();
      }
      setTrackingState('loading');
      try {
        await arProviderRef.current.initialize(mode, 2);
        setTrackingState('ready');
        return arProviderRef.current;
      } catch {
        setTrackingState('error');
        flashNotice('Rastreamento facial indisponível. Ajustes globais continuam ativos.');
        return null;
      }
    },
    [flashNotice]
  );

  // Camera stream lifecycle
  useEffect(() => {
    if (previewSource !== 'camera') {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      if (isRecording && recorderRef.current) {
        recorderRef.current.stop();
      }
      return;
    }

    let cancelled = false;
    openCameraStream({ facingMode: 'user', resolution: '720p' })
      .then((stream) => {
        if (cancelled) {
          stopMediaStream(stream);
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
        }
        void ensureProvider('VIDEO');
      })
      .catch(() => {
        if (!cancelled) {
          flashNotice('Câmera indisponível. Retornando ao retrato de referência.');
          setPreviewSource('portrait');
        }
      });

    return () => {
      cancelled = true;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, [previewSource, ensureProvider, flashNotice, isRecording]);

  // Draw beauty + filter + effect frame onto canvas
  const drawFrameToCanvas = useCallback(
    (
      source: HTMLImageElement | HTMLVideoElement,
      srcW: number,
      srcH: number,
      faces: TrackedFace[],
      mirrored: boolean,
      timeSec: number,
      currentBeauty: BeautySettings,
      showOriginalOnly: boolean
    ) => {
      const main = mainCanvasRef.current;
      if (!main || srcW === 0 || srcH === 0) return;

      const maxDim = previewSource === 'camera' || previewSource === 'video' ? 760 : 1080;
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const outW = Math.max(2, Math.round(srcW * scale));
      const outH = Math.max(2, Math.round(srcH * scale));

      if (main.width !== outW || main.height !== outH) {
        main.width = outW;
        main.height = outH;
      }

      const ctx = main.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      // Mirror/draw raw source
      const drawSource = (targetCtx: CanvasRenderingContext2D, filterStr?: string) => {
        targetCtx.save();
        targetCtx.clearRect(0, 0, outW, outH);
        if (filterStr) targetCtx.filter = filterStr;
        if (mirrored) {
          targetCtx.translate(outW, 0);
          targetCtx.scale(-1, 1);
        }
        if (!showOriginalOnly && filterStr) {
          const { scaleX, scaleY } = getBodySubtleTransform(currentBeauty);
          if (Math.abs(scaleX - 1) > 0.002 || Math.abs(scaleY - 1) > 0.002) {
            targetCtx.translate(outW / 2, outH / 2);
            targetCtx.scale(scaleX, scaleY);
            targetCtx.translate(-outW / 2, -outH / 2);
          }
        }
        targetCtx.drawImage(source, 0, 0, outW, outH);
        targetCtx.restore();
      };

      // Update comparison Original canvas when compare mode is active
      if (compareModeRef.current && origCanvasRef.current) {
        const oc = origCanvasRef.current;
        if (oc.width !== outW || oc.height !== outH) {
          oc.width = outW;
          oc.height = outH;
        }
        const octx = oc.getContext('2d');
        if (octx) drawSource(octx);
      }

      if (showOriginalOnly) {
        drawSource(ctx);
        return;
      }

      const activeFilter = getFilterById(currentBeauty.beautyFilterId || 'original');
      const filterInt = currentBeauty.beautyFilterIntensity ?? 80;
      const activeEffect = getEffectById(currentBeauty.beautyEffectId || 'effect-none');
      const effectInt = currentBeauty.beautyEffectIntensity ?? 60;

      const mergedParams = mergeFilterAndAdjustments(
        activeFilter,
        filterInt,
        undefined,
        currentBeauty
      );
      const cssFilter = buildCssFilterString(mergedParams);

      drawSource(ctx, cssFilter);

      if (faces.length > 0 && hasLandmarkBeauty(currentBeauty)) {
        renderBeautyOnCanvas(ctx, outW, outH, faces, currentBeauty, {
          mirrored,
          timeSeconds: timeSec,
        });
      }

      drawOpticalOverlays(
        ctx,
        outW,
        outH,
        mergedParams,
        activeEffect.status === 'live' ? activeEffect : undefined,
        effectInt,
        timeSec
      );
    },
    [previewSource]
  );

  // Static photo / portrait render effect
  const activePhotoUrl =
    previewSource === 'photo' && importedPhotoUrl
      ? importedPhotoUrl
      : EDITORIAL_ASSETS.beautyPortrait;

  useEffect(() => {
    if (previewSource !== 'portrait' && previewSource !== 'photo') return;

    const img = photoImgRef.current;
    if (!img) return;

    let cancelled = false;
    const renderStatic = async () => {
      if (!img.complete || img.naturalWidth === 0) return;

      if (lastStaticKeyRef.current !== activePhotoUrl) {
        staticFacesRef.current = [];
        lastStaticKeyRef.current = activePhotoUrl;
        const provider = await ensureProvider('IMAGE');
        if (cancelled) return;
        if (provider) {
          const faces = provider.detectForImage(img);
          staticFacesRef.current = faces;
          setFaceCount(faces.length);
        }
      }

      drawFrameToCanvas(
        img,
        img.naturalWidth,
        img.naturalHeight,
        staticFacesRef.current,
        false,
        0.5,
        beauty,
        holdOriginal
      );
    };

    void renderStatic();
    return () => {
      cancelled = true;
    };
  }, [previewSource, activePhotoUrl, beauty, holdOriginal, compareMode, ensureProvider, drawFrameToCanvas]);

  // Live camera / imported video loop
  useEffect(() => {
    if (previewSource !== 'camera' && previewSource !== 'video') {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    if (previewSource === 'video') {
      void ensureProvider('VIDEO');
    }

    const loop = (now: number) => {
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        let faces: TrackedFace[] = [];
        if (
          arProviderRef.current &&
          hasLandmarkBeauty(beautyRef.current) &&
          !holdOriginalRef.current
        ) {
          try {
            faces = arProviderRef.current.detectForVideo(video, now);
          } catch {
            faces = [];
          }
          setFaceCount((prev) => (prev === faces.length ? prev : faces.length));
        } else if (!hasLandmarkBeauty(beautyRef.current)) {
          setFaceCount((prev) => (prev === 0 ? prev : 0));
        }

        drawFrameToCanvas(
          video,
          video.videoWidth,
          video.videoHeight,
          faces,
          previewSource === 'camera',
          now / 1000,
          beautyRef.current,
          holdOriginalRef.current
        );
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [previewSource, ensureProvider, drawFrameToCanvas]);

  // Import photo handler
  const handleImportPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (importedPhotoUrl) URL.revokeObjectURL(importedPhotoUrl);
    const nextUrl = URL.createObjectURL(file);
    setImportedPhotoUrl(nextUrl);
    lastStaticKeyRef.current = '';
    setPreviewSource('photo');
    e.target.value = '';
  };

  // Import video handler
  const handleImportVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (importedVideoUrl) URL.revokeObjectURL(importedVideoUrl);
    const nextUrl = URL.createObjectURL(file);
    setImportedVideoUrl(nextUrl);
    setPreviewSource('video');
    setIsVideoPlaying(true);
    e.target.value = '';
  };

  // Capture / Export current photo frame
  const handleCaptureOrExportPhoto = async () => {
    const canvas = mainCanvasRef.current;
    if (!canvas || canvas.width === 0) return;
    try {
      const blob = await canvasToBlob(canvas, 'image/jpeg', 0.94);
      triggerDownload(blob, `vibeverse-beauty-${Date.now()}.jpg`);
      flashNotice('Imagem exportada com Beauty Pro.');
    } catch {
      flashNotice('Não foi possível exportar esta imagem.');
    }
  };

  // Record live camera with Beauty Pro (or export imported video preserving audio)
  const handleToggleRecordOrExportVideo = () => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }

    const canvas = mainCanvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      flashNotice('Gravação de vídeo não suportada neste navegador.');
      return;
    }

    const canvasStream = canvas.captureStream(30);
    // Preserve audio track from live camera or imported video when available
    if (previewSource === 'camera' && streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => canvasStream.addTrack(t));
    } else if (previewSource === 'video' && videoRef.current) {
      const vEl = videoRef.current as HTMLVideoElement & {
        captureStream?: () => MediaStream;
      };
      if (typeof vEl.captureStream === 'function') {
        try {
          vEl.captureStream().getAudioTracks().forEach((t) => canvasStream.addTrack(t));
        } catch {
          // Ignore audio capture failure
        }
      }
    }

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

    try {
      const recorder = mimeType
        ? new MediaRecorder(canvasStream, { mimeType })
        : new MediaRecorder(canvasStream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        setIsRecording(false);
        setIsExportingVideo(false);
        const blob = new Blob(recordedChunksRef.current, { type: mimeType || 'video/webm' });
        if (blob.size > 0) {
          triggerDownload(blob, `vibeverse-beauty-${Date.now()}.webm`);
          flashNotice('Vídeo exportado com Beauty Pro.');
        }
      };
      recorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      if (previewSource === 'video') {
        setIsExportingVideo(true);
        if (videoRef.current) {
          videoRef.current.currentTime = 0;
          videoRef.current.play().catch(() => undefined);
          setIsVideoPlaying(true);
        }
      }
    } catch {
      flashNotice('Falha ao iniciar a gravação de vídeo.');
    }
  };

  // Custom preset management
  const handleSaveCustomPreset = () => {
    const clean = newPresetName.trim() || `Meu Look ${customPresets.length + 1}`;
    const updated = saveCustomBeautyPreset(clean, beauty);
    setCustomPresets(updated);
    setNewPresetName('');
    setShowSavePreset(false);
    flashNotice(`Preset "${clean}" salvo localmente.`);
  };

  const handleDeleteCustomPreset = (id: string) => {
    setCustomPresets(deleteCustomBeautyPreset(id));
  };

  const beautyFilterOptions = useMemo(
    () =>
      BEAUTY_FILTER_IDS.map((id) => FILTER_PRESETS.find((f) => f.id === id)).filter(
        (f): f is (typeof FILTER_PRESETS)[number] => Boolean(f)
      ),
    []
  );

  const liveEffects = useMemo(
    () => EFFECT_ITEMS.filter((e) => e.status === 'live').slice(0, 12),
    []
  );

  const activeTotal = hasActiveBeauty(beauty) || (beauty.beautyFilterId && beauty.beautyFilterId !== 'original') || (beauty.beautyEffectId && beauty.beautyEffectId !== 'effect-none');

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-5 lg:py-8 pb-28">
      {/* Hidden file pickers & source media elements */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        onChange={handleImportPhoto}
        className="hidden"
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        onChange={handleImportVideo}
        className="hidden"
      />
      {(previewSource === 'portrait' || previewSource === 'photo') && (
        <img
          ref={photoImgRef}
          src={activePhotoUrl}
          alt="Fonte de beleza"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          onLoad={() => {
            lastStaticKeyRef.current = '';
            const img = photoImgRef.current;
            if (!img || img.naturalWidth === 0) return;
            void (async () => {
              const provider = await ensureProvider('IMAGE');
              if (provider) {
                const faces = provider.detectForImage(img);
                staticFacesRef.current = faces;
                lastStaticKeyRef.current = activePhotoUrl;
                setFaceCount(faces.length);
              }
              drawFrameToCanvas(
                img,
                img.naturalWidth,
                img.naturalHeight,
                staticFacesRef.current,
                false,
                0.5,
                beautyRef.current,
                holdOriginalRef.current
              );
            })();
          }}
          className="hidden"
        />
      )}
      {(previewSource === 'camera' || previewSource === 'video') && (
        <video
          ref={videoRef}
          src={previewSource === 'video' ? importedVideoUrl || undefined : undefined}
          autoPlay
          playsInline
          loop={previewSource === 'video' && !isExportingVideo}
          muted={previewSource === 'camera'}
          onEnded={() => {
            if (isExportingVideo && recorderRef.current && recorderRef.current.state === 'recording') {
              recorderRef.current.stop();
            }
          }}
          className="hidden"
        />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F1F3]">
            Beauty Pro
          </h1>
          <p className="text-xs sm:text-sm text-[#858B94] mt-1">
            Retoque, maquiagem e realce natural ancorados aos pontos faciais em tempo real.
          </p>
        </div>

        {/* Source switcher */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setPreviewSource('portrait')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
              previewSource === 'portrait' ? 'glass-button-active' : 'glass-button'
            }`}
          >
            <UserRound className="w-3.5 h-3.5" />
            <span>Retrato</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewSource('camera')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
              previewSource === 'camera' ? 'glass-button-active' : 'glass-button'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Câmera</span>
          </button>
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
              previewSource === 'photo' ? 'glass-button-active' : 'glass-button'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Foto</span>
          </button>
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
              previewSource === 'video' ? 'glass-button-active' : 'glass-button'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Vídeo</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="mb-4 text-xs text-[#F0F1F3] glass-panel border border-white/15 px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#858B94] hover:text-[#F0F1F3] text-xs ml-4"
          >
            OK
          </button>
        </div>
      )}

      {/* Main workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_410px] gap-6 lg:gap-8 items-start">
        {/* Central Preview */}
        <div className="flex flex-col items-center gap-3">
          <div className="relative w-full max-w-[490px] aspect-[3/4] rounded-3xl overflow-hidden bg-[#111317] border border-white/12 shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
            {compareMode ? (
              <BeforeAfterSlider
                className="w-full h-full"
                original={
                  <canvas
                    ref={origCanvasRef}
                    className="w-full h-full object-cover"
                  />
                }
                edited={
                  <canvas
                    ref={mainCanvasRef}
                    className="w-full h-full object-cover"
                  />
                }
              />
            ) : (
              <canvas
                ref={mainCanvasRef}
                className="w-full h-full object-cover"
              />
            )}

            {/* Minimal floating status chip */}
            <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
              {trackingState === 'loading' && (
                <span className="glass-pill px-2.5 py-1 rounded-full text-[11px] text-[#C4C8CE]">
                  Carregando mapeamento…
                </span>
              )}
              {trackingState === 'ready' && faceCount > 0 && (
                <span className="glass-pill px-2.5 py-1 rounded-full text-[11px] text-[#F0F1F3] inline-flex items-center gap-1.5">
                  <ScanFace className="w-3 h-3" />
                  {faceCount} {faceCount === 1 ? 'rosto' : 'rostos'}
                </span>
              )}
              {isRecording && (
                <span className="bg-black/75 border border-white/25 px-2.5 py-1 rounded-full text-[11px] text-[#F0F1F3] inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#F0F1F3] animate-pulse" />
                  {isExportingVideo ? 'Exportando…' : 'Gravando'}
                </span>
              )}
              {holdOriginal && (
                <span className="bg-black/75 border border-white/20 px-2.5 py-1 rounded-full text-[11px] text-[#F0F1F3]">
                  Original
                </span>
              )}
            </div>
          </div>

          {/* Preview Toolbar: Undo / Redo / Original / Compare / Capture / Video */}
          <div className="w-full max-w-[490px] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Desfazer"
                aria-label="Desfazer"
                className="p-2.5 rounded-xl glass-button disabled:opacity-35"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Refazer"
                aria-label="Refazer"
                className="p-2.5 rounded-xl glass-button disabled:opacity-35"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onPointerDown={() => setHoldOriginal(true)}
                onPointerUp={() => setHoldOriginal(false)}
                onPointerLeave={() => setHoldOriginal(false)}
                onPointerCancel={() => setHoldOriginal(false)}
                title="Segure para ver original"
                className={`px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                  holdOriginal ? 'glass-button-active' : 'glass-button'
                }`}
              >
                Original
              </button>
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                  compareMode ? 'glass-button-active' : 'glass-button'
                }`}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                <span>Comparar</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {previewSource === 'video' && (
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.paused) {
                      v.play().catch(() => undefined);
                      setIsVideoPlaying(true);
                    } else {
                      v.pause();
                      setIsVideoPlaying(false);
                    }
                  }}
                  className="p-2.5 rounded-xl glass-button"
                  aria-label={isVideoPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                >
                  {isVideoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
              )}

              {(previewSource === 'camera' || previewSource === 'video') && (
                <button
                  type="button"
                  onClick={handleToggleRecordOrExportVideo}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap ${
                    isRecording ? 'glass-button-active' : 'glass-button'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      <span>Parar</span>
                    </>
                  ) : (
                    <>
                      <Video className="w-3.5 h-3.5" />
                      <span>{previewSource === 'camera' ? 'Gravar' : 'Exportar'}</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleCaptureOrExportPhoto}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-button text-xs font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Salvar Foto</span>
              </button>
            </div>
          </div>
        </div>

        {/* Controls Panel */}
        <div className="glass-card rounded-3xl p-4 sm:p-5 space-y-4">
          {/* Horizontally scrollable BeautyPlus-style category toolbar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar -mx-1 px-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-1 min-w-[66px] px-2 py-2 rounded-2xl border text-[11px] font-medium shrink-0 transition-all ${
                    selected
                      ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                      : 'bg-white/[0.04] border-white/8 text-[#C4C8CE] hover:bg-white/[0.09] hover:text-[#F0F1F3]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="max-h-[430px] overflow-y-auto pr-1 space-y-4 border-t border-white/10 pt-4">
            {/* RETOUCHE */}
            {activeTab === 'retouch' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F0F1F3]">Retoque de Pele</span>
                  <button
                    type="button"
                    onClick={() =>
                      resetCategory([
                        'skinSmoothing',
                        'textureRefinement',
                        'blemishReduction',
                        'acneReduction',
                        'rednessReduction',
                        'darkCircleCorrection',
                        'shineControl',
                      ])
                    }
                    className="text-[11px] text-[#858B94] hover:text-[#F0F1F3]"
                  >
                    Zerar seção
                  </button>
                </div>
                <SliderControl
                  label="Suavização de pele"
                  value={beauty.skinSmoothing}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('skinSmoothing', v)}
                />
                <SliderControl
                  label="Refinamento de textura"
                  value={beauty.textureRefinement ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('textureRefinement', v)}
                />
                <SliderControl
                  label="Redução de imperfeições"
                  value={beauty.blemishReduction ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('blemishReduction', v)}
                />
                <SliderControl
                  label="Redução de acne"
                  value={beauty.acneReduction ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('acneReduction', v)}
                />
                <SliderControl
                  label="Neutralizar vermelhidão"
                  value={beauty.rednessReduction ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('rednessReduction', v)}
                />
                <SliderControl
                  label="Correção de olheiras"
                  value={beauty.darkCircleCorrection ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('darkCircleCorrection', v)}
                />
                <SliderControl
                  label="Controle de oleosidade / brilho"
                  value={beauty.shineControl ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('shineControl', v)}
                />
              </div>
            )}

            {/* FACE */}
            {activeTab === 'face' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F0F1F3]">Ajustes Faciais Sutis</span>
                  <button
                    type="button"
                    onClick={() =>
                      resetCategory([
                        'faceContour',
                        'cheekDefinition',
                        'jawlineSlim',
                        'noseRefine',
                        'eyeEnlarge',
                        'lipFullness',
                      ])
                    }
                    className="text-[11px] text-[#858B94] hover:text-[#F0F1F3]"
                  >
                    Zerar seção
                  </button>
                </div>
                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  Transformações geométricas limitadas (~8–12% máx.) para preservar sua identidade natural.
                </p>
                <SliderControl
                  label="Contorno facial"
                  value={beauty.faceContour ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('faceContour', v)}
                />
                <SliderControl
                  label="Definição das maçãs"
                  value={beauty.cheekDefinition ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('cheekDefinition', v)}
                />
                <SliderControl
                  label="Afinar mandíbula"
                  value={beauty.jawlineSlim ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('jawlineSlim', v)}
                />
                <SliderControl
                  label="Refinar nariz"
                  value={beauty.noseRefine ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('noseRefine', v)}
                />
                <SliderControl
                  label="Ampliar olhos"
                  value={beauty.eyeEnlarge ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('eyeEnlarge', v)}
                />
                <SliderControl
                  label="Volume labial"
                  value={beauty.lipFullness ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('lipFullness', v)}
                />
              </div>
            )}

            {/* MAKEUP */}
            {activeTab === 'makeup' && (
              <div className="space-y-4">
                <StyleSegmented
                  options={[
                    { id: 'face', label: 'Rosto' },
                    { id: 'eyes', label: 'Olhos' },
                    { id: 'lips', label: 'Lábios' },
                  ]}
                  value={makeupSubTab}
                  onChange={setMakeupSubTab}
                />

                {makeupSubTab === 'face' && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <SliderControl
                        label="Base"
                        value={beauty.foundationIntensity ?? 0}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('foundationIntensity', v)}
                      />
                      <SwatchRow
                        shades={FOUNDATION_SHADES}
                        value={beauty.foundationColor || '#DFBFA5'}
                        onSelect={(c) => {
                          commitBeauty({
                            ...beauty,
                            foundationColor: c,
                            foundationIntensity: beauty.foundationIntensity || 24,
                            presetId: 'custom',
                          });
                        }}
                        ariaPrefix="Base"
                      />
                    </div>

                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <SliderControl
                        label="Blush"
                        value={beauty.blushIntensity}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('blushIntensity', v)}
                      />
                      <StyleSegmented
                        options={BLUSH_STYLES}
                        value={beauty.blushStyle || 'natural'}
                        onChange={(v) => update('blushStyle', v)}
                      />
                      <SwatchRow
                        shades={BLUSH_SHADES}
                        value={beauty.blushColor}
                        onSelect={(c) => {
                          commitBeauty({
                            ...beauty,
                            blushColor: c,
                            blushIntensity: beauty.blushIntensity || 24,
                            presetId: 'custom',
                          });
                        }}
                        ariaPrefix="Blush"
                      />
                    </div>

                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <SliderControl
                        label="Bronzer"
                        value={beauty.bronzerIntensity ?? 0}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('bronzerIntensity', v)}
                      />
                      <SwatchRow
                        shades={BRONZER_SHADES}
                        value={beauty.bronzerColor || '#A97C5D'}
                        onSelect={(c) => {
                          commitBeauty({
                            ...beauty,
                            bronzerColor: c,
                            bronzerIntensity: beauty.bronzerIntensity || 22,
                            presetId: 'custom',
                          });
                        }}
                        ariaPrefix="Bronzer"
                      />
                    </div>

                    <SliderControl
                      label="Contorno"
                      value={beauty.contourIntensity ?? 0}
                      min={0}
                      max={100}
                      unit="%"
                      onChange={(v) => update('contourIntensity', v)}
                    />
                    <SliderControl
                      label="Iluminador"
                      value={beauty.highlighterIntensity ?? 0}
                      min={0}
                      max={100}
                      unit="%"
                      onChange={(v) => update('highlighterIntensity', v)}
                    />
                  </div>
                )}

                {makeupSubTab === 'eyes' && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <SliderControl
                        label="Sombra"
                        value={beauty.eyeMakeup}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('eyeMakeup', v)}
                      />
                      <StyleSegmented
                        options={EYESHADOW_STYLES}
                        value={beauty.eyeshadowStyle || 'soft'}
                        onChange={(v) => update('eyeshadowStyle', v)}
                      />
                      <SwatchRow
                        shades={EYE_SHADES}
                        value={beauty.eyeColor}
                        onSelect={(c) => {
                          commitBeauty({
                            ...beauty,
                            eyeColor: c,
                            eyeMakeup: beauty.eyeMakeup || 26,
                            presetId: 'custom',
                          });
                        }}
                        ariaPrefix="Sombra"
                      />
                    </div>

                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <SliderControl
                        label="Delineador"
                        value={beauty.eyelinerIntensity ?? 0}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('eyelinerIntensity', v)}
                      />
                      <StyleSegmented
                        options={EYELINER_STYLES}
                        value={beauty.eyelinerStyle || 'thin'}
                        onChange={(v) => update('eyelinerStyle', v)}
                      />
                      <SwatchRow
                        shades={EYELINER_SHADES}
                        value={beauty.eyelinerColor || '#141214'}
                        onSelect={(c) => {
                          commitBeauty({
                            ...beauty,
                            eyelinerColor: c,
                            eyelinerIntensity: beauty.eyelinerIntensity || 32,
                            presetId: 'custom',
                          });
                        }}
                        ariaPrefix="Delineador"
                      />
                    </div>

                    <div className="space-y-3 pt-2 border-t border-white/10">
                      <SliderControl
                        label="Máscara de cílios"
                        value={beauty.mascaraIntensity ?? 0}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('mascaraIntensity', v)}
                      />
                      <SliderControl
                        label="Cílios alongados"
                        value={beauty.eyelashes}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('eyelashes', v)}
                      />
                    </div>

                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <SliderControl
                        label="Sobrancelhas"
                        value={beauty.eyebrows}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('eyebrows', v)}
                      />
                      <StyleSegmented
                        options={BROW_STYLES}
                        value={beauty.browStyle || 'natural'}
                        onChange={(v) => update('browStyle', v)}
                      />
                      <SwatchRow
                        shades={BROW_SHADES}
                        value={beauty.browColor || '#362A24'}
                        onSelect={(c) => {
                          commitBeauty({
                            ...beauty,
                            browColor: c,
                            eyebrows: beauty.eyebrows || 24,
                            presetId: 'custom',
                          });
                        }}
                        ariaPrefix="Sobrancelha"
                      />
                    </div>
                  </div>
                )}

                {makeupSubTab === 'lips' && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <SliderControl
                        label="Batom / Lip Tint"
                        value={beauty.lipIntensity}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => update('lipIntensity', v)}
                      />
                      <StyleSegmented
                        options={LIP_FINISHES}
                        value={beauty.lipFinish || 'satin'}
                        onChange={(v) => update('lipFinish', v)}
                      />
                      <SwatchRow
                        shades={LIP_SHADES}
                        value={beauty.lipColor}
                        onSelect={(c) => {
                          commitBeauty({
                            ...beauty,
                            lipColor: c,
                            lipIntensity: beauty.lipIntensity || 32,
                            presetId: 'custom',
                          });
                        }}
                        ariaPrefix="Batom"
                      />
                    </div>
                    <SliderControl
                      label="Brilho / Gloss labial"
                      value={beauty.lipGloss ?? 0}
                      min={0}
                      max={100}
                      unit="%"
                      onChange={(v) => update('lipGloss', v)}
                    />
                    <p className="text-[11px] text-[#858B94]">
                      Recorte labial interno ativo: a cor não pinta os dentes quando o sorriso aparece.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* EYES */}
            {activeTab === 'eyes' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F0F1F3]">Olhos & Olhar</span>
                  <button
                    type="button"
                    onClick={() =>
                      resetCategory(['eyeBrightening', 'irisEnhance', 'underEyeBrighten'])
                    }
                    className="text-[11px] text-[#858B94] hover:text-[#F0F1F3]"
                  >
                    Zerar seção
                  </button>
                </div>
                <SliderControl
                  label="Iluminar olhos (esclera)"
                  value={beauty.eyeBrightening ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('eyeBrightening', v)}
                />
                <div className="space-y-2">
                  <SliderControl
                    label="Realce da íris + ponto de luz"
                    value={beauty.irisEnhance ?? 0}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => update('irisEnhance', v)}
                  />
                  <SwatchRow
                    shades={IRIS_SHADES}
                    value={beauty.irisColor || '#5B6A74'}
                    onSelect={(c) => {
                      commitBeauty({
                        ...beauty,
                        irisColor: c,
                        irisEnhance: beauty.irisEnhance || 35,
                        presetId: 'custom',
                      });
                    }}
                    ariaPrefix="Íris"
                  />
                </div>
                <SliderControl
                  label="Iluminar abaixo dos olhos"
                  value={beauty.underEyeBrighten ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('underEyeBrighten', v)}
                />
              </div>
            )}

            {/* SKIN */}
            {activeTab === 'skin' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F0F1F3]">Tom & Luminosidade da Pele</span>
                  <button
                    type="button"
                    onClick={() =>
                      resetCategory([
                        'skinToneAdjust',
                        'skinBrightness',
                        'skinGlow',
                        'skinMatte',
                        'skinEvenness',
                        'faceLighting',
                        'warmthGlow',
                      ])
                    }
                    className="text-[11px] text-[#858B94] hover:text-[#F0F1F3]"
                  >
                    Zerar seção
                  </button>
                </div>
                <SliderControl
                  label="Tom da pele (Frio / Quente)"
                  value={beauty.skinToneAdjust ?? 0}
                  min={-50}
                  max={50}
                  onChange={(v) => update('skinToneAdjust', v)}
                />
                <SliderControl
                  label="Brilho da pele"
                  value={beauty.skinBrightness ?? 0}
                  min={-30}
                  max={50}
                  onChange={(v) => update('skinBrightness', v)}
                />
                <SliderControl
                  label="Glow natural"
                  value={beauty.skinGlow ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('skinGlow', v)}
                />
                <SliderControl
                  label="Acabamento matte"
                  value={beauty.skinMatte ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('skinMatte', v)}
                />
                <SliderControl
                  label="Uniformidade do tom"
                  value={beauty.skinEvenness}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('skinEvenness', v)}
                />
                <SliderControl
                  label="Iluminação facial"
                  value={beauty.faceLighting}
                  min={-30}
                  max={50}
                  onChange={(v) => update('faceLighting', v)}
                />
                <SliderControl
                  label="Calor suave"
                  value={beauty.warmthGlow}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('warmthGlow', v)}
                />
              </div>
            )}

            {/* HAIR */}
            {activeTab === 'hair' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F0F1F3]">Cabelo (Prévia)</span>
                  <button
                    type="button"
                    onClick={() =>
                      resetCategory(['hairColorIntensity', 'hairShine', 'hairTone'])
                    }
                    className="text-[11px] text-[#858B94] hover:text-[#F0F1F3]"
                  >
                    Zerar seção
                  </button>
                </div>
                <div className="glass-panel rounded-xl px-3 py-2 text-[11px] text-[#C4C8CE] leading-relaxed">
                  Limitação técnica: este ambiente não inclui segmentação neural dedicada de fios. A prévia aplica máscara suave ancorada acima da testa.
                </div>
                <div className="space-y-2">
                  <SliderControl
                    label="Intensidade da cor"
                    value={beauty.hairColorIntensity ?? 0}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => update('hairColorIntensity', v)}
                  />
                  <SwatchRow
                    shades={HAIR_SHADES}
                    value={beauty.hairColor || '#4B362C'}
                    onSelect={(c) => {
                      commitBeauty({
                        ...beauty,
                        hairColor: c,
                        hairColorIntensity: beauty.hairColorIntensity || 40,
                        presetId: 'custom',
                      });
                    }}
                    ariaPrefix="Cabelo"
                  />
                </div>
                <SliderControl
                  label="Brilho capilar"
                  value={beauty.hairShine ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('hairShine', v)}
                />
                <SliderControl
                  label="Temperatura (Frio / Quente)"
                  value={beauty.hairTone ?? 0}
                  min={-50}
                  max={50}
                  onChange={(v) => update('hairTone', v)}
                />
              </div>
            )}

            {/* BODY */}
            {activeTab === 'body' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F0F1F3]">Proporção Sutil</span>
                  <button
                    type="button"
                    onClick={() =>
                      resetCategory(['bodyRefine', 'shoulderBalance', 'waistSubtle'])
                    }
                    className="text-[11px] text-[#858B94] hover:text-[#F0F1F3]"
                  >
                    Zerar seção
                  </button>
                </div>
                <div className="glass-panel rounded-xl px-3 py-2 text-[11px] text-[#C4C8CE] leading-relaxed">
                  Ajuste proporcional discreto e reversível aplicado ao enquadramento (~6% máx.), sem deformação agressiva de fundo ou esqueleto corporal.
                </div>
                <SliderControl
                  label="Refino sutil de enquadramento"
                  value={beauty.bodyRefine ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('bodyRefine', v)}
                />
                <SliderControl
                  label="Equilíbrio de largura / ombros"
                  value={beauty.shoulderBalance ?? 0}
                  min={-50}
                  max={50}
                  onChange={(v) => update('shoulderBalance', v)}
                />
                <SliderControl
                  label="Afinamento sutil"
                  value={beauty.waistSubtle ?? 0}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('waistSubtle', v)}
                />
              </div>
            )}

            {/* FILTERS */}
            {activeTab === 'filters' && (
              <div className="space-y-4">
                <SliderControl
                  label="Intensidade do filtro"
                  value={beauty.beautyFilterIntensity ?? 80}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('beautyFilterIntensity', v)}
                />
                <div className="grid grid-cols-3 gap-2">
                  {beautyFilterOptions.map((preset) => {
                    const selected = (beauty.beautyFilterId || 'original') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => update('beautyFilterId', preset.id)}
                        className={`px-2 py-2.5 rounded-xl border text-[11px] font-medium text-center transition-all ${
                          selected
                            ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                            : 'bg-white/[0.04] border-white/10 text-[#C4C8CE] hover:bg-white/[0.08]'
                        }`}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* EFFECTS */}
            {activeTab === 'effects' && (
              <div className="space-y-4">
                <SliderControl
                  label="Intensidade do efeito"
                  value={beauty.beautyEffectIntensity ?? 60}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('beautyEffectIntensity', v)}
                />
                <div className="grid grid-cols-2 gap-2">
                  {liveEffects.map((effect) => {
                    const selected = (beauty.beautyEffectId || 'effect-none') === effect.id;
                    return (
                      <button
                        key={effect.id}
                        type="button"
                        onClick={() => update('beautyEffectId', effect.id)}
                        className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                          selected
                            ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                            : 'bg-white/[0.04] border-white/10 text-[#C4C8CE] hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="text-xs font-medium truncate">{effect.name}</div>
                        <div
                          className={`text-[10px] truncate mt-0.5 ${
                            selected ? 'text-[#292D33]' : 'text-[#858B94]'
                          }`}
                        >
                          {effect.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* PRESETS */}
            {activeTab === 'presets' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F0F1F3]">Looks Beauty Pro</span>
                  <button
                    type="button"
                    onClick={() => setShowSavePreset((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C4C8CE] hover:text-[#F0F1F3]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Salvar look</span>
                  </button>
                </div>

                {showSavePreset && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="Nome do seu look…"
                      className="flex-1 bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-xs text-[#F0F1F3] placeholder:text-[#858B94] outline-none focus:border-[#F0F1F3]/40"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCustomPreset}
                      className="px-3 py-2 rounded-xl glass-button-active text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Salvar</span>
                    </button>
                  </div>
                )}

                {customPresets.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-[#858B94]">Meus presets</div>
                    {customPresets.map((preset) => {
                      const selected = beauty.presetId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-all ${
                            selected
                              ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                              : 'bg-white/[0.04] border-white/10 text-[#C4C8CE] hover:bg-white/[0.08]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              commitBeauty({
                                ...normalizeBeautySettings(preset.settings),
                                presetId: preset.id,
                              })
                            }
                            className="flex-1 text-left"
                          >
                            <div className="text-xs font-medium">{preset.name}</div>
                            <div
                              className={`text-[10px] ${
                                selected ? 'text-[#292D33]' : 'text-[#858B94]'
                              }`}
                            >
                              Personalizado
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomPreset(preset.id)}
                            aria-label={`Excluir ${preset.name}`}
                            className={`p-1.5 rounded-lg ${
                              selected ? 'hover:bg-black/10' : 'hover:bg-white/10'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-1.5">
                  {BEAUTY_PRESETS.map((preset) => {
                    const selected = beauty.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          commitBeauty({
                            ...normalizeBeautySettings(preset.settings),
                            presetId: preset.id,
                          })
                        }
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                          selected
                            ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                            : 'bg-white/[0.04] border-white/10 text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="text-xs font-medium">{preset.name}</span>
                        <span
                          className={`text-[11px] ${
                            selected ? 'text-[#292D33]' : 'text-[#858B94]'
                          }`}
                        >
                          {preset.note}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Bottom actions */}
          <div className="pt-3 border-t border-white/10 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => commitBeauty({ ...DEFAULT_BEAUTY_SETTINGS })}
              disabled={!activeTotal}
              className="px-3.5 py-2.5 rounded-xl glass-button text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Redefinir</span>
            </button>
            <button
              type="button"
              onClick={onApplyToCamera}
              className="flex-1 px-4 py-2.5 rounded-xl glass-button-active text-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <Camera className="w-4 h-4" />
              <span>Aplicar na Câmera</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
