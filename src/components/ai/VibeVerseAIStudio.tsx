import { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Sparkles,
  Wand2,
  Send,
  Undo2,
  Redo2,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  Download,
  Save,
  Trash2,
  Loader2,
  ZoomIn,
  ZoomOut,
  Brush,
  Circle,
  Square,
  Eraser,
  ArrowUpRight,
  AlertCircle,
  Info,
  Check,
  ShieldCheck,
  SlidersHorizontal,
  Focus,
  Crop,
} from 'lucide-react';
import type { MediaItem } from '../../types';
import type { AIMaskTool, AIPhotoVersionRecord } from '../../types/aiPhoto';
import type {
  ImageAnalysisReport,
  LocalImageAdjustments,
  LocalMaskRegion,
  UpscaleAlgorithm,
} from '../../types/localImaging';
import { NEUTRAL_LOCAL_ADJUSTMENTS } from '../../types/localImaging';
import {
  deletePhotoVersionRecord,
  loadPhotoVersions,
  savePhotoVersionRecord,
} from '../../services/aiPhotoService';
import {
  analyzePhotoLocally,
  applyLocalBackgroundBlur,
  enhancePhotoLocally,
  upscalePhotoLocally,
} from '../../services/imaging/LocalImageEnhancementService';
import { parseLocalEditingCommand } from '../../services/imaging/LocalEditingCommandParser';
import {
  formatBytes,
  generateMediaId,
  getMediaItemById,
  saveMediaItem,
} from '../../services/localMediaStore';
import { buildExportFilename, triggerDownload } from '../../services/exportService';
import { BeforeAfterSlider } from '../BeforeAfterSlider';

interface VibeVerseAIStudioProps {
  open: boolean;
  sourceItem: MediaItem | null;
  initialEnhancedItem?: MediaItem | null;
  onClose: () => void;
  onMediaSaved: (item: MediaItem) => void;
  onDeleteMedia: (id: string) => void;
}

interface EditorVersionEntry {
  record: AIPhotoVersionRecord;
  blob: Blob;
  url: string;
}

type EditorTab = 'smart' | 'adjust' | 'command' | 'resize' | 'mask';

interface SliderDef {
  key: keyof LocalImageAdjustments;
  label: string;
  min: number;
  max: number;
}

const SLIDER_GROUPS: Array<{ title: string; items: SliderDef[] }> = [
  {
    title: 'Luz e Exposição',
    items: [
      { key: 'exposure', label: 'Exposição', min: -50, max: 50 },
      { key: 'brightness', label: 'Brilho', min: -40, max: 40 },
      { key: 'contrast', label: 'Contraste', min: -40, max: 50 },
      { key: 'highlights', label: 'Altas-luzes', min: -60, max: 40 },
      { key: 'shadows', label: 'Sombras', min: -40, max: 60 },
    ],
  },
  {
    title: 'Cor e Balanço',
    items: [
      { key: 'whiteBalance', label: 'Balanço de branco auto', min: 0, max: 100 },
      { key: 'colorCorrection', label: 'Correção de cor auto', min: 0, max: 100 },
      { key: 'temperature', label: 'Temperatura', min: -40, max: 40 },
      { key: 'tint', label: 'Matiz (Verde / Magenta)', min: -35, max: 35 },
      { key: 'saturation', label: 'Saturação natural', min: -60, max: 50 },
    ],
  },
  {
    title: 'Nitidez, Ruído e Detalhes',
    items: [
      { key: 'sharpness', label: 'Nitidez', min: 0, max: 80 },
      { key: 'noiseReduction', label: 'Redução de ruído', min: 0, max: 80 },
      { key: 'localContrast', label: 'Contraste local', min: 0, max: 60 },
      { key: 'detailEnhancement', label: 'Detalhes finos', min: 0, max: 60 },
      { key: 'vignette', label: 'Vinheta', min: 0, max: 70 },
    ],
  },
];

const QUICK_COMMANDS = [
  'Deixe a foto mais clara',
  'Melhore a nitidez',
  'Reduza o ruído',
  'Aumente um pouco o contraste',
  'Deixe as cores mais naturais',
  'Esquente um pouco a temperatura',
  'Iluminação do rosto',
  'Reduza o brilho excessivo',
];

function MiniHistogram({ bins }: { bins: number[] }) {
  const maxVal = Math.max(0.0001, ...bins);
  const step = 4; // 64 bars for crisp rendering
  const bars: number[] = [];
  for (let i = 0; i < bins.length; i += step) {
    let sum = 0;
    for (let j = 0; j < step && i + j < bins.length; j++) sum += bins[i + j];
    bars.push(sum / step);
  }
  const barMax = Math.max(0.0001, ...bars);
  return (
    <div className="h-14 flex items-end gap-[1px] px-1 pt-2 bg-black/35 rounded-xl border border-white/10 overflow-hidden">
      {bars.map((v, idx) => {
        const pct = Math.max(3, Math.round((v / Math.max(barMax, maxVal * 0.25)) * 100));
        return (
          <div
            key={idx}
            className="flex-1 bg-white/55 rounded-t-[1px]"
            style={{ height: `${Math.min(100, pct)}%` }}
          />
        );
      })}
    </div>
  );
}

/**
 * VibeVerse Smart Editor — 100% local, offline, zero-cost photo enhancement and editing studio.
 * Reuses the existing exported component name so Camera, Gallery, and Studio connect seamlessly.
 */
export function VibeVerseAIStudio({
  open,
  sourceItem,
  initialEnhancedItem,
  onClose,
  onMediaSaved,
  onDeleteMedia,
}: VibeVerseAIStudioProps) {
  const [versions, setVersions] = useState<EditorVersionEntry[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<EditorTab>('smart');
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [compareMode, setCompareMode] = useState<boolean>(true);
  const [analysis, setAnalysis] = useState<ImageAnalysisReport | null>(null);
  const [adjustments, setAdjustments] = useState<LocalImageAdjustments>({
    ...NEUTRAL_LOCAL_ADJUSTMENTS,
  });
  const [commandInput, setCommandInput] = useState<string>('');
  const [commandFeedback, setCommandFeedback] = useState<{
    kind: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [maskTool, setMaskTool] = useState<AIMaskTool>('none');
  const [hasMask, setHasMask] = useState<boolean>(false);
  const [blurRadius, setBlurRadius] = useState<number>(12);
  const [resizeScale, setResizeScale] = useState<1.5 | 2>(2);
  const [resizeAlgo, setResizeAlgo] = useState<UpscaleAlgorithm>('lanczos3');
  const [processingLabel, setProcessingLabel] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<{ active: boolean; startX: number; startY: number }>({
    active: false,
    startX: 0,
    startY: 0,
  });
  const urlsToRevokeRef = useRef<string[]>([]);

  const revokeAllUrls = useCallback(() => {
    for (const u of urlsToRevokeRef.current) {
      URL.revokeObjectURL(u);
    }
    urlsToRevokeRef.current = [];
  }, []);

  useEffect(() => {
    if (!open || !sourceItem || !sourceItem.blob) {
      abortRef.current?.abort();
      setVersions([]);
      setAnalysis(null);
      setNotice(null);
      setCommandFeedback(null);
      setHasMask(false);
      setMaskTool('none');
      revokeAllUrls();
      return;
    }

    let cancelled = false;
    (async () => {
      revokeAllUrls();
      const origUrl = URL.createObjectURL(sourceItem.blob!);
      urlsToRevokeRef.current.push(origUrl);

      const originalEntry: EditorVersionEntry = {
        record: {
          id: `orig-${sourceItem.id}`,
          rootMediaId: sourceItem.id,
          parentVersionId: null,
          mediaId: sourceItem.id,
          kind: 'original',
          label: 'Original',
          width: sourceItem.width,
          height: sourceItem.height,
          mimeType: sourceItem.mimeType,
          sizeBytes: sourceItem.blob!.size,
          createdAt: sourceItem.createdAt,
          isGeneratedDetails: false,
        },
        blob: sourceItem.blob!,
        url: origUrl,
      };

      const savedRecords = loadPhotoVersions(sourceItem.id);
      const loaded: EditorVersionEntry[] = [originalEntry];

      for (const rec of savedRecords) {
        const media = await getMediaItemById(rec.mediaId);
        if (media?.blob) {
          const u = URL.createObjectURL(media.blob);
          urlsToRevokeRef.current.push(u);
          loaded.push({ record: rec, blob: media.blob, url: u });
        }
      }

      if (initialEnhancedItem?.blob && !loaded.some((v) => v.record.mediaId === initialEnhancedItem.id)) {
        const u = URL.createObjectURL(initialEnhancedItem.blob);
        urlsToRevokeRef.current.push(u);
        loaded.push({
          record: {
            id: `init-${initialEnhancedItem.id}`,
            rootMediaId: sourceItem.id,
            parentVersionId: originalEntry.record.id,
            mediaId: initialEnhancedItem.id,
            kind: 'enhanced-local',
            label: 'Smart Enhance',
            width: initialEnhancedItem.width,
            height: initialEnhancedItem.height,
            mimeType: initialEnhancedItem.mimeType,
            sizeBytes: initialEnhancedItem.blob.size,
            createdAt: initialEnhancedItem.createdAt,
            isGeneratedDetails: false,
          },
          blob: initialEnhancedItem.blob,
          url: u,
        });
      }

      if (!cancelled) {
        setVersions(loaded);
        setActiveIndex(loaded.length > 1 ? loaded.length - 1 : 0);
        setAdjustments({ ...NEUTRAL_LOCAL_ADJUSTMENTS });
        setZoom(1);
        setCompareMode(loaded.length > 1);
      }

      // Run fast local analysis immediately (0 network requests)
      try {
        const report = await analyzePhotoLocally(sourceItem.blob!);
        if (!cancelled) {
          setAnalysis(report);
        }
      } catch {
        // Non-fatal
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, sourceItem, initialEnhancedItem, revokeAllUrls]);

  const originalEntry = versions[0] || null;
  const activeEntry = versions[activeIndex] || originalEntry;

  const commitVersion = useCallback(
    async (params: {
      blob: Blob;
      width: number;
      height: number;
      mimeType: string;
      label: string;
      kind: AIPhotoVersionRecord['kind'];
      modelUsed: string;
      prompt?: string;
    }) => {
      if (!sourceItem) return;
      const newMedia: MediaItem = {
        id: generateMediaId('photo'),
        type: 'photo',
        title: `${sourceItem.title} · ${params.label}`,
        blob: params.blob,
        mimeType: params.mimeType,
        width: params.width,
        height: params.height,
        createdAt: Date.now(),
        favorite: false,
        edited: true,
        filterId: sourceItem.filterId,
        effectId: sourceItem.effectId,
        lensId: sourceItem.lensId,
        simulationId: sourceItem.simulationId,
        source: 'studio',
        sourceMediaId: sourceItem.id,
      };
      await saveMediaItem(newMedia);

      const rec: AIPhotoVersionRecord = {
        id: generateMediaId('lver'),
        rootMediaId: sourceItem.id,
        parentVersionId: activeEntry?.record.id ?? null,
        mediaId: newMedia.id,
        kind: params.kind,
        label: params.label,
        prompt: params.prompt,
        modelUsed: params.modelUsed,
        width: params.width,
        height: params.height,
        mimeType: params.mimeType,
        sizeBytes: params.blob.size,
        createdAt: newMedia.createdAt,
        isGeneratedDetails: false,
      };
      savePhotoVersionRecord(rec);
      onMediaSaved(newMedia);

      const u = URL.createObjectURL(params.blob);
      urlsToRevokeRef.current.push(u);
      setVersions((prev) => {
        const next = [...prev, { record: rec, blob: params.blob, url: u }];
        setActiveIndex(next.length - 1);
        return next;
      });
      setCompareMode(true);
    },
    [sourceItem, activeEntry, onMediaSaved]
  );

  const readMaskRegion = useCallback((): LocalMaskRegion | null => {
    const canvas = maskCanvasRef.current;
    if (!canvas || !hasMask) return null;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return { data, width: canvas.width, height: canvas.height };
  }, [hasMask]);

  const clearMaskCanvas = useCallback(() => {
    const canvas = maskCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasMask(false);
  }, []);

  const handleSmartEnhance = useCallback(async () => {
    if (!originalEntry || processingLabel) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setNotice(null);
    setProgressPct(5);
    setProcessingLabel('Iniciando Smart Enhance local…');
    try {
      const res = await enhancePhotoLocally(originalEntry.blob, {
        mode: 'smart',
        signal: controller.signal,
        onProgress: (_s, pct, label) => {
          setProgressPct(pct);
          setProcessingLabel(label);
        },
      });
      setAnalysis(res.analysis);
      setAdjustments({ ...res.appliedAdjustments });
      await commitVersion({
        blob: res.blob,
        width: res.width,
        height: res.height,
        mimeType: res.mimeType,
        label: 'Smart Enhance',
        kind: 'enhanced-local',
        modelUsed: `local-${res.engineUsed}-${res.profile}`,
      });
      setNotice({
        kind: res.limitations.length > 0 ? 'info' : 'ok',
        text:
          res.limitations.length > 0
            ? `Smart Enhance concluído em ${res.durationMs} ms (${res.engineUsed.toUpperCase()}). ${res.limitations[0]}`
            : `Smart Enhance concluído em ${res.durationMs} ms (100% local · ${res.engineUsed.toUpperCase()} · 0 bytes enviados).`,
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Falha ao melhorar foto localmente.',
        });
      }
    } finally {
      setProcessingLabel(null);
      setProgressPct(0);
      abortRef.current = null;
    }
  }, [originalEntry, processingLabel, commitVersion]);

  const handleApplyAdjustments = useCallback(
    async (overrideAdj?: Partial<LocalImageAdjustments>, customLabel = 'Ajuste manual') => {
      if (!activeEntry || processingLabel) return;
      const merged: LocalImageAdjustments = {
        ...NEUTRAL_LOCAL_ADJUSTMENTS,
        ...adjustments,
        ...(overrideAdj || {}),
      };
      const controller = new AbortController();
      abortRef.current = controller;
      setNotice(null);
      setProgressPct(10);
      setProcessingLabel('Aplicando ajustes localmente…');
      try {
        const mask = readMaskRegion();
        const res = await enhancePhotoLocally(overrideAdj ? activeEntry.blob : (originalEntry?.blob || activeEntry.blob), {
          mode: 'manual',
          adjustments: overrideAdj || merged,
          mask,
          signal: controller.signal,
          onProgress: (_s, pct, label) => {
            setProgressPct(pct);
            setProcessingLabel(label);
          },
        });
        await commitVersion({
          blob: res.blob,
          width: res.width,
          height: res.height,
          mimeType: res.mimeType,
          label: mask ? `${customLabel} (máscara)` : customLabel,
          kind: 'enhanced-local',
          modelUsed: `local-${res.engineUsed}-${res.profile}`,
        });
        setNotice({
          kind: 'ok',
          text: `${customLabel} salvo como nova versão (${res.durationMs} ms · sem internet).`,
        });
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setNotice({
            kind: 'error',
            text: err instanceof Error ? err.message : 'Falha ao aplicar ajuste.',
          });
        }
      } finally {
        setProcessingLabel(null);
        setProgressPct(0);
        abortRef.current = null;
      }
    },
    [activeEntry, originalEntry, adjustments, processingLabel, readMaskRegion, commitVersion]
  );

  const handleRunCommand = useCallback(async () => {
    const parsed = parseLocalEditingCommand(commandInput);
    if (!parsed.ok) {
      setCommandFeedback({ kind: 'warn', text: parsed.summary });
      return;
    }
    setCommandFeedback({ kind: 'ok', text: parsed.summary });
    setCommandHistory((prev) => [...prev.slice(-6), commandInput.trim()]);
    setAdjustments((prev) => ({
      ...prev,
      ...Object.fromEntries(
        Object.entries(parsed.adjustmentsPatch).map(([k, v]) => [
          k,
          typeof v === 'number'
            ? (typeof prev[k as keyof LocalImageAdjustments] === 'number'
                ? (prev[k as keyof LocalImageAdjustments] as number)
                : 0) + v
            : v,
        ])
      ),
    }));
    await handleApplyAdjustments(parsed.adjustmentsPatch, 'Comando local');
    setCommandInput('');
  }, [commandInput, handleApplyAdjustments]);

  const handleLocalUpscale = useCallback(async () => {
    if (!activeEntry || processingLabel) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setNotice(null);
    setProgressPct(25);
    setProcessingLabel(`Redimensionando ${resizeScale}× (${resizeAlgo})…`);
    try {
      const res = await upscalePhotoLocally(activeEntry.blob, {
        scale: resizeScale,
        algorithm: resizeAlgo,
        postSharpen: 12,
        signal: controller.signal,
      });
      await commitVersion({
        blob: res.blob,
        width: res.width,
        height: res.height,
        mimeType: res.mimeType,
        label: `Redim. ${resizeScale}×`,
        kind: 'enhanced-local',
        modelUsed: `local-${res.algorithm}`,
      });
      setNotice({
        kind: 'info',
        text: `Redimensionado para ${res.width}×${res.height} via ${res.methodLabel}. Não é super-resolução generativa por IA.`,
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Falha ao redimensionar imagem.',
        });
      }
    } finally {
      setProcessingLabel(null);
      setProgressPct(0);
      abortRef.current = null;
    }
  }, [activeEntry, processingLabel, resizeScale, resizeAlgo, commitVersion]);

  const handleApplyBackgroundBlur = useCallback(async () => {
    if (!activeEntry || processingLabel) return;
    setProcessingLabel('Aplicando desfoque de fundo local…');
    setProgressPct(55);
    try {
      const mask = readMaskRegion();
      const res = await applyLocalBackgroundBlur(activeEntry.blob, blurRadius, mask);
      await commitVersion({
        blob: res.blob,
        width: res.width,
        height: res.height,
        mimeType: res.mimeType,
        label: 'Desfoque de fundo',
        kind: 'enhanced-local',
        modelUsed: 'local-canvas2d-blur',
      });
      setNotice({
        kind: 'ok',
        text: mask
          ? 'Desfoque aplicado fora da área selecionada.'
          : 'Desfoque suave de fundo aplicado localmente (pinte o sujeito na máscara para maior precisão).',
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Falha ao desfocar fundo.',
      });
    } finally {
      setProcessingLabel(null);
      setProgressPct(0);
    }
  }, [activeEntry, processingLabel, blurRadius, readMaskRegion, commitVersion]);

  const handleDeleteVersion = useCallback(
    (index: number) => {
      const entry = versions[index];
      if (!entry || entry.record.kind === 'original') return;
      deletePhotoVersionRecord(entry.record.id);
      onDeleteMedia(entry.record.mediaId);
      setVersions((prev) => prev.filter((_, i) => i !== index));
      setActiveIndex((prev) => Math.max(0, prev >= index ? prev - 1 : prev));
    },
    [versions, onDeleteMedia]
  );

  // Pointer drawing handlers for localized brush / circle / rect mask
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = maskCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onMaskPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (maskTool === 'none' || !maskCanvasRef.current) return;
    const pt = getCanvasPoint(e);
    drawingRef.current = { active: true, startX: pt.x, startY: pt.y };
    if (maskTool === 'brush') {
      const ctx = maskCanvasRef.current.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
        ctx.fill();
        setHasMask(true);
      }
    }
  };

  const onMaskPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active || maskTool !== 'brush' || !maskCanvasRef.current) return;
    const pt = getCanvasPoint(e);
    const ctx = maskCanvasRef.current.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
      ctx.fill();
      setHasMask(true);
    }
  };

  const onMaskPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active || !maskCanvasRef.current) return;
    const { startX, startY } = drawingRef.current;
    drawingRef.current.active = false;
    const pt = getCanvasPoint(e);
    const ctx = maskCanvasRef.current.getContext('2d');
    if (!ctx) return;

    if (maskTool === 'circle') {
      const rx = Math.max(8, Math.abs(pt.x - startX) / 2);
      const ry = Math.max(8, Math.abs(pt.y - startY) / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse((startX + pt.x) / 2, (startY + pt.y) / 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      setHasMask(true);
    } else if (maskTool === 'rect') {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(
        Math.min(startX, pt.x),
        Math.min(startY, pt.y),
        Math.max(8, Math.abs(pt.x - startX)),
        Math.max(8, Math.abs(pt.y - startY))
      );
      setHasMask(true);
    }
  };

  if (!open || !sourceItem) return null;

  const canUndo = activeIndex > 0;
  const canRedo = activeIndex < versions.length - 1;

  return (
    <div
      className="fixed inset-0 z-[85] bg-[#08090B] flex flex-col text-[#F0F1F3]"
      role="dialog"
      aria-modal="true"
      aria-label="VibeVerse Smart Editor"
    >
      {/* Header */}
      <header className="shrink-0 h-14 px-3 sm:px-5 border-b border-white/10 bg-[#0D0F13]/95 backdrop-blur-xl flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#F0F1F3]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate">VibeVerse Smart Editor</h1>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[10px] font-medium text-emerald-300 whitespace-nowrap">
                <ShieldCheck className="w-3 h-3" />
                100% Local
              </span>
            </div>
            {activeEntry && (
              <p className="text-[10px] text-[#858B94] font-mono tabular-nums truncate">
                {activeEntry.record.label} · {activeEntry.record.width}×{activeEntry.record.height} ·{' '}
                {formatBytes(activeEntry.blob.size)}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            disabled={!canUndo}
            aria-label="Desfazer"
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center disabled:opacity-30"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveIndex((i) => Math.min(versions.length - 1, i + 1))}
            disabled={!canRedo}
            aria-label="Refazer"
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center disabled:opacity-30"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeEntry) {
                triggerDownload(
                  activeEntry.blob,
                  buildExportFilename(`${sourceItem.title}-${activeEntry.record.label}`, activeEntry.record.mimeType)
                );
              }
            }}
            aria-label="Baixar foto"
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeEntry && activeEntry.record.kind !== 'original') {
                setNotice({ kind: 'ok', text: 'Versão já salva na sua Galeria local.' });
              } else {
                void handleApplyAdjustments(adjustments, 'Cópia');
              }
            }}
            aria-label="Salvar cópia"
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl glass-button-active text-xs font-medium"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Salvar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Fechar Smart Editor"
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Preview Stage */}
        <section className="flex-1 min-h-[280px] flex flex-col bg-[#08090B] relative overflow-hidden">
          <div className="flex-1 flex items-center justify-center p-3 sm:p-5 overflow-auto relative">
            {originalEntry && activeEntry && (
              <div
                className="relative max-w-full max-h-full transition-transform duration-150"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              >
                {compareMode && activeIndex > 0 ? (
                  <div className="max-w-[min(86vw,760px)] max-h-[60vh]">
                    <BeforeAfterSlider
                      className="rounded-2xl border border-white/10"
                      original={
                        <img
                          src={originalEntry.url}
                          alt="Original"
                          className="max-w-[min(86vw,760px)] max-h-[60vh] object-contain block"
                        />
                      }
                      edited={
                        <img
                          src={activeEntry.url}
                          alt={activeEntry.record.label}
                          className="max-w-[min(86vw,760px)] max-h-[60vh] object-contain block"
                        />
                      }
                    />
                  </div>
                ) : (
                  <img
                    src={activeEntry.url}
                    alt={activeEntry.record.label}
                    className="max-w-[min(86vw,760px)] max-h-[60vh] object-contain rounded-2xl border border-white/10"
                  />
                )}

                {maskTool !== 'none' && (
                  <canvas
                    ref={maskCanvasRef}
                    width={360}
                    height={360}
                    onPointerDown={onMaskPointerDown}
                    onPointerMove={onMaskPointerMove}
                    onPointerUp={onMaskPointerUp}
                    onPointerCancel={onMaskPointerUp}
                    className="absolute inset-0 w-full h-full cursor-crosshair rounded-2xl touch-none"
                  />
                )}
              </div>
            )}

            {processingLabel && (
              <div className="absolute inset-0 bg-black/68 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-4 z-20">
                <Loader2 className="w-7 h-7 animate-spin text-[#F0F1F3]" />
                <p className="text-sm font-medium">{processingLabel}</p>
                <div className="w-48 h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#F0F1F3] transition-all duration-200"
                    style={{ width: `${Math.max(5, progressPct)}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="px-4 py-1.5 rounded-full glass-button text-xs"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>

          {/* Preview toolbar */}
          <div className="shrink-0 px-4 py-2 border-t border-white/10 bg-[#0B0D11]/90 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-button text-[11px] font-mono"
              >
                {zoom > 1 ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                <span>{zoom}×</span>
              </button>
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                disabled={activeIndex === 0}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] disabled:opacity-35 ${
                  compareMode && activeIndex > 0 ? 'glass-button-active' : 'glass-button'
                }`}
              >
                Antes / Depois
              </button>
              {activeIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex(0)}
                  className="px-2.5 py-1.5 rounded-lg glass-button text-[11px]"
                >
                  Restaurar original
                </button>
              )}
            </div>

            {notice && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] max-w-full ${
                  notice.kind === 'error'
                    ? 'bg-rose-500/15 text-rose-200 border border-rose-400/25'
                    : notice.kind === 'info'
                    ? 'bg-amber-500/12 text-amber-100 border border-amber-400/25'
                    : 'bg-emerald-500/12 text-emerald-200 border border-emerald-400/25'
                }`}
              >
                {notice.kind === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                ) : notice.kind === 'info' ? (
                  <Info className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{notice.text}</span>
              </div>
            )}
          </div>

          {/* Version History Strip */}
          {versions.length > 0 && (
            <div className="shrink-0 px-3 py-2 border-t border-white/10 bg-[#0A0C10] flex items-center gap-2 overflow-x-auto no-scrollbar">
              {versions.map((v, idx) => (
                <div
                  key={v.record.id}
                  className={`relative group shrink-0 rounded-xl overflow-hidden border transition-all ${
                    idx === activeIndex ? 'border-[#F0F1F3]' : 'border-white/15 opacity-75 hover:opacity-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className="flex items-center gap-2 pr-2.5 bg-white/[0.04]"
                  >
                    <img src={v.url} alt={v.record.label} className="w-10 h-10 object-cover" />
                    <div className="text-left">
                      <p className="text-[11px] font-medium whitespace-nowrap">{v.record.label}</p>
                      <p className="text-[9px] text-[#858B94] font-mono">
                        {v.record.width}×{v.record.height}
                      </p>
                    </div>
                  </button>
                  {v.record.kind !== 'original' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteVersion(idx)}
                      aria-label={`Excluir ${v.record.label}`}
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 flex items-center justify-center text-[#C4C8CE] hover:text-rose-300"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Controls Sidebar */}
        <aside className="w-full lg:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0E1014] flex flex-col max-h-[45vh] lg:max-h-none">
          {/* Tabs */}
          <nav className="shrink-0 grid grid-cols-5 border-b border-white/10 p-1.5 gap-1">
            {(
              [
                { id: 'smart', label: 'Smart', icon: Sparkles },
                { id: 'adjust', label: 'Ajustes', icon: SlidersHorizontal },
                { id: 'command', label: 'Texto', icon: Wand2 },
                { id: 'resize', label: 'Tamanho', icon: ArrowUpRight },
                { id: 'mask', label: 'Fundo', icon: Focus },
              ] as Array<{ id: EditorTab; label: string; icon: typeof Sparkles }>
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[10px] font-medium transition-all ${
                    activeTab === t.id ? 'glass-button-active' : 'text-[#858B94] hover:text-[#F0F1F3]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {activeTab === 'smart' && (
              <>
                <button
                  type="button"
                  onClick={() => void handleSmartEnhance()}
                  disabled={Boolean(processingLabel)}
                  className="w-full min-h-[46px] rounded-2xl bg-[#F0F1F3] text-[#08090B] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-white active:scale-[0.99] transition-all disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>VibeVerse Smart Enhance</span>
                </button>

                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  Analisa exposição, histograma, contraste, ruído, nitidez e balanço de branco{' '}
                  <strong className="text-[#C4C8CE]">inteiramente no dispositivo</strong>. Nenhuma
                  foto é enviada à internet e nenhuma chave de API é necessária.
                </p>

                {analysis && (
                  <div className="space-y-3 rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Análise Local da Foto</span>
                      <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-lg bg-white/10">
                        Nota {analysis.qualityScore}/100
                      </span>
                    </div>

                    <MiniHistogram bins={analysis.histogram} />

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-xl bg-black/25 p-2">
                        <span className="text-[#858B94] block">Luminância</span>
                        <span className="font-mono">{Math.round(analysis.meanLuminance)}/255</span>
                      </div>
                      <div className="rounded-xl bg-black/25 p-2">
                        <span className="text-[#858B94] block">Nitidez est.</span>
                        <span className="font-mono">{analysis.sharpnessScore}/100</span>
                      </div>
                      <div className="rounded-xl bg-black/25 p-2">
                        <span className="text-[#858B94] block">Ruído est.</span>
                        <span className="font-mono">{analysis.noiseSigma.toFixed(1)}</span>
                      </div>
                      <div className="rounded-xl bg-black/25 p-2">
                        <span className="text-[#858B94] block">Cor dominante</span>
                        <span className="capitalize">{analysis.colorCast}</span>
                      </div>
                    </div>

                    {analysis.detectedIssues.length > 0 ? (
                      <div className="space-y-1">
                        <span className="text-[10px] uppercase tracking-wider text-[#858B94]">
                          Ajustes recomendados
                        </span>
                        <ul className="space-y-1 text-[11px] text-[#D8DBE0]">
                          {analysis.detectedIssues.map((issue) => (
                            <li key={issue}>• {issue}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="text-[11px] text-emerald-300">
                        Exposição e cores bem equilibradas — apenas refino leve recomendado.
                      </p>
                    )}

                    {analysis.limitations.length > 0 && (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-400/20 p-2.5 text-[11px] text-amber-100 space-y-1">
                        {analysis.limitations.map((lim) => (
                          <p key={lim}>{lim}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {activeTab === 'adjust' && (
              <div className="space-y-4">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustments((p) => ({
                        ...p,
                        rotation: (((p.rotation || 0) + 90) % 360) as 0 | 90 | 180 | 270,
                      }))
                    }
                    className="flex-1 py-2 rounded-xl glass-button text-[11px] inline-flex items-center justify-center gap-1"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Girar {adjustments.rotation}°
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustments((p) => ({ ...p, flipHorizontal: !p.flipHorizontal }))
                    }
                    className={`flex-1 py-2 rounded-xl text-[11px] inline-flex items-center justify-center gap-1 ${
                      adjustments.flipHorizontal ? 'glass-button-active' : 'glass-button'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    Espelhar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustments((p) => ({
                        ...p,
                        crop: p.crop ? null : { x: 0.08, y: 0.08, w: 0.84, h: 0.84 },
                      }))
                    }
                    className={`flex-1 py-2 rounded-xl text-[11px] inline-flex items-center justify-center gap-1 ${
                      adjustments.crop ? 'glass-button-active' : 'glass-button'
                    }`}
                  >
                    <Crop className="w-3.5 h-3.5" />
                    Corte
                  </button>
                </div>

                {SLIDER_GROUPS.map((grp) => (
                  <div key={grp.title} className="space-y-2.5">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#858B94]">
                      {grp.title}
                    </h3>
                    {grp.items.map((sl) => {
                      const val = Number(adjustments[sl.key] ?? 0);
                      return (
                        <div key={sl.key} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#D4D7DD]">{sl.label}</span>
                            <span className="font-mono tabular-nums text-[#858B94]">{val}</span>
                          </div>
                          <input
                            type="range"
                            className="vibe-slider w-full"
                            min={sl.min}
                            max={sl.max}
                            value={val}
                            onChange={(e) =>
                              setAdjustments((prev) => ({
                                ...prev,
                                [sl.key]: Number(e.target.value),
                              }))
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                ))}

                <div className="flex gap-2 pt-2 sticky bottom-0 bg-[#0E1014] pb-1">
                  <button
                    type="button"
                    onClick={() => setAdjustments({ ...NEUTRAL_LOCAL_ADJUSTMENTS })}
                    className="px-3.5 py-2.5 rounded-xl glass-button text-xs inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Zerar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApplyAdjustments()}
                    disabled={Boolean(processingLabel)}
                    className="flex-1 py-2.5 rounded-xl bg-[#F0F1F3] text-[#08090B] text-xs font-semibold hover:bg-white disabled:opacity-50"
                  >
                    Aplicar ajustes
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'command' && (
              <div className="space-y-3">
                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  Interpretador local de comandos em português (sem nuvem, sem Gemini). Funciona
                  offline para ajustes de luz, cor, contraste, ruído e nitidez.
                </p>

                <textarea
                  rows={3}
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder='Ex.: "Deixe a foto mais clara e melhore um pouco a nitidez"'
                  className="w-full rounded-2xl bg-black/35 border border-white/15 p-3 text-xs text-[#F0F1F3] placeholder-[#6F7681] focus:outline-none focus:border-white/40 resize-none"
                />

                <button
                  type="button"
                  onClick={() => void handleRunCommand()}
                  disabled={!commandInput.trim() || Boolean(processingLabel)}
                  className="w-full min-h-[42px] rounded-xl bg-[#F0F1F3] text-[#08090B] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Aplicar comando localmente</span>
                </button>

                {commandFeedback && (
                  <div
                    className={`rounded-xl p-3 text-[11px] leading-relaxed border ${
                      commandFeedback.kind === 'ok'
                        ? 'bg-emerald-500/12 border-emerald-400/25 text-emerald-100'
                        : 'bg-amber-500/12 border-amber-400/25 text-amber-100'
                    }`}
                  >
                    {commandFeedback.text}
                  </div>
                )}

                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-[#858B94]">
                    Exemplos rápidos
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_COMMANDS.map((cmd) => (
                      <button
                        key={cmd}
                        type="button"
                        onClick={() => setCommandInput(cmd)}
                        className="px-2.5 py-1 rounded-full glass-button text-[11px]"
                      >
                        {cmd}
                      </button>
                    ))}
                  </div>
                </div>

                {commandHistory.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-white/10">
                    <span className="text-[10px] uppercase tracking-wider text-[#858B94]">
                      Histórico recente
                    </span>
                    {commandHistory.map((h, i) => (
                      <p key={i} className="text-[11px] text-[#B8BCC4] truncate">
                        • {h}
                      </p>
                    ))}
                  </div>
                )}

                <p className="text-[10px] text-[#6F7681] pt-2 border-t border-white/10">
                  Operações generativas (remover pessoas/objetos, trocar fundo ou inventar detalhes)
                  não estão disponíveis localmente sem um modelo generativo licenciado no dispositivo.
                </p>
              </div>
            )}

            {activeTab === 'resize' && (
              <div className="space-y-4">
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-[11px] text-[#C4C8CE] leading-relaxed">
                  <strong>Redimensionamento tradicional de alta qualidade</strong> (Lanczos-3 /
                  Bicúbico) com nitidez leve opcional. Não é super-resolução generativa por IA e não
                  inventa detalhes ausentes.
                </div>

                <div className="space-y-2">
                  <span className="text-[11px] text-[#858B94]">Escala</span>
                  <div className="grid grid-cols-2 gap-2">
                    {([1.5, 2] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setResizeScale(sc)}
                        className={`py-2.5 rounded-xl text-xs font-medium ${
                          resizeScale === sc ? 'glass-button-active' : 'glass-button'
                        }`}
                      >
                        {sc}×
                        {activeEntry
                          ? ` (${Math.round(activeEntry.record.width * sc)}×${Math.round(
                              activeEntry.record.height * sc
                            )})`
                          : ''}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[11px] text-[#858B94]">Algoritmo</span>
                  <div className="space-y-1.5">
                    {(
                      [
                        { id: 'lanczos3', label: 'Lanczos-3 (mais nítido)' },
                        { id: 'bicubic', label: 'Bicúbico Catmull-Rom (mais suave)' },
                        { id: 'bilinear', label: 'Bilinear (mais rápido)' },
                      ] as Array<{ id: UpscaleAlgorithm; label: string }>
                    ).map((alg) => (
                      <button
                        key={alg.id}
                        type="button"
                        onClick={() => setResizeAlgo(alg.id)}
                        className={`w-full px-3 py-2.5 rounded-xl text-left text-xs ${
                          resizeAlgo === alg.id ? 'glass-button-active' : 'glass-button'
                        }`}
                      >
                        {alg.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleLocalUpscale()}
                  disabled={Boolean(processingLabel)}
                  className="w-full min-h-[44px] rounded-xl bg-[#F0F1F3] text-[#08090B] text-xs font-semibold hover:bg-white disabled:opacity-50"
                >
                  Redimensionar localmente
                </button>
              </div>
            )}

            {activeTab === 'mask' && (
              <div className="space-y-4">
                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  Pinte uma área da foto para aplicar ajustes localizados (na aba Ajustes) ou
                  proteger o sujeito ao desfocar o fundo. Tudo roda offline no dispositivo.
                </p>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'brush', label: 'Pincel', icon: Brush },
                      { id: 'circle', label: 'Elipse', icon: Circle },
                      { id: 'rect', label: 'Retâng.', icon: Square },
                      { id: 'none', label: 'Parar', icon: Eraser },
                    ] as Array<{ id: AIMaskTool; label: string; icon: typeof Brush }>
                  ).map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => setMaskTool(tool.id)}
                        className={`flex flex-col items-center gap-1 py-2 rounded-xl text-[10px] ${
                          maskTool === tool.id ? 'glass-button-active' : 'glass-button'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}
                </div>

                {hasMask && (
                  <button
                    type="button"
                    onClick={clearMaskCanvas}
                    className="w-full py-2 rounded-xl glass-button text-xs"
                  >
                    Limpar seleção
                  </button>
                )}

                <div className="space-y-2 pt-3 border-t border-white/10">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#D4D7DD]">Desfoque de fundo</span>
                    <span className="font-mono text-[#858B94]">{blurRadius}px</span>
                  </div>
                  <input
                    type="range"
                    className="vibe-slider w-full"
                    min={4}
                    max={26}
                    value={blurRadius}
                    onChange={(e) => setBlurRadius(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyBackgroundBlur()}
                    disabled={Boolean(processingLabel)}
                    className="w-full min-h-[42px] rounded-xl bg-[#F0F1F3] text-[#08090B] text-xs font-semibold hover:bg-white disabled:opacity-50"
                  >
                    Aplicar desfoque de fundo
                  </button>
                </div>

                <p className="text-[10px] text-[#6F7681]">
                  Nota: remoção fotorrealista de objetos ou troca completa de cenário não está
                  incluída nesta versão local.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
