import { useState, useRef, useEffect } from 'react';
import {
  Zap,
  ZapOff,
  Timer,
  SlidersHorizontal,
  Sparkles,
  ScanFace,
  Grid3X3,
  SunMedium,
  Frame,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Check,
  X,
  Sun,
} from 'lucide-react';
import type {
  AspectRatioKey,
  CameraTopControlId,
  FlashMode,
  TimerSeconds,
} from '../../types';
import { DEFAULT_TOP_BAR_CONTROLS } from '../../services/settingsService';

interface CameraTopBarProps {
  visibleControls: CameraTopControlId[];
  isFrontCamera: boolean;
  isVideoMode: boolean;
  isRecording: boolean;
  recordingDurationSec: number;
  isPaused: boolean;
  flashMode: FlashMode;
  screenFlashMode: FlashMode;
  timerSeconds: TimerSeconds;
  aspectRatio: AspectRatioKey;
  exposure: number;
  showGrid: boolean;
  qualityLabel: string;
  hasActiveAR: boolean;
  hasActiveEffect: boolean;
  arStatusLabel?: string;
  arStatusTone?: 'ok' | 'loading' | 'error' | 'idle';
  onCycleFlash: () => void;
  onCycleScreenFlash: () => void;
  onCycleTimer: () => void;
  onCycleAspect: () => void;
  onToggleGrid: () => void;
  onOpenQuality: () => void;
  onOpenExposure: () => void;
  onOpenAR: () => void;
  onOpenEffects: () => void;
  onOpenARDiagnostics: () => void;
  onUpdateControls: (next: CameraTopControlId[]) => void;
}

const ALL_CONTROL_META: Array<{ id: CameraTopControlId; label: string }> = [
  { id: 'flash', label: 'Flash' },
  { id: 'timer', label: 'Timer' },
  { id: 'exposure', label: 'Exposição' },
  { id: 'aspect', label: 'Proporção' },
  { id: 'quality', label: 'Qualidade' },
  { id: 'ar', label: 'Lentes AR' },
  { id: 'effects', label: 'Filtros' },
  { id: 'grid', label: 'Grade' },
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CameraTopBar({
  visibleControls,
  isFrontCamera,
  isVideoMode,
  isRecording,
  recordingDurationSec,
  isPaused,
  flashMode,
  screenFlashMode,
  timerSeconds,
  aspectRatio,
  exposure,
  showGrid,
  qualityLabel,
  hasActiveAR,
  hasActiveEffect,
  arStatusLabel,
  arStatusTone = 'idle',
  onCycleFlash,
  onCycleScreenFlash,
  onCycleTimer,
  onCycleAspect,
  onToggleGrid,
  onOpenQuality,
  onOpenExposure,
  onOpenAR,
  onOpenEffects,
  onOpenARDiagnostics,
  onUpdateControls,
}: CameraTopBarProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!editorOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setEditorOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [editorOpen]);

  const effectiveControls = (
    visibleControls.length > 0 ? visibleControls : DEFAULT_TOP_BAR_CONTROLS
  ).filter((id) => {
    if (isVideoMode && id === 'timer') return false;
    return true;
  });

  const toggleControl = (id: CameraTopControlId) => {
    if (visibleControls.includes(id)) {
      if (visibleControls.length <= 2) return;
      onUpdateControls(visibleControls.filter((c) => c !== id));
    } else {
      onUpdateControls([...visibleControls, id]);
    }
  };

  const moveControl = (id: CameraTopControlId, dir: -1 | 1) => {
    const idx = visibleControls.indexOf(id);
    if (idx < 0) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= visibleControls.length) return;
    const copy = [...visibleControls];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    onUpdateControls(copy);
  };

  const renderControlButton = (id: CameraTopControlId) => {
    const baseBtn =
      'min-w-[40px] h-10 px-2.5 rounded-full flex items-center justify-center gap-1.5 text-[11px] font-medium transition-all border active:scale-95 shrink-0';
    const idle = 'bg-[#08090B]/55 backdrop-blur-xl text-[#E6E8EC] border-white/12 hover:bg-white/14';
    const active = 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3] shadow-sm';

    switch (id) {
      case 'flash': {
        if (isFrontCamera) {
          const isScreenActive = screenFlashMode !== 'off';
          const modeLabel =
            screenFlashMode === 'on'
              ? 'Ativo'
              : screenFlashMode === 'auto'
                ? 'Auto'
                : 'Desl.';
          return (
            <button
              key={id}
              type="button"
              onClick={onCycleScreenFlash}
              aria-label={`Flash de tela frontal: ${modeLabel}`}
              title={`Flash de tela: ${modeLabel}`}
              className={`${baseBtn} ${isScreenActive ? active : idle}`}
            >
              {isScreenActive ? (
                <Sun className="w-4 h-4" strokeWidth={2} />
              ) : (
                <ZapOff className="w-4 h-4" strokeWidth={1.9} />
              )}
              <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                {screenFlashMode === 'auto' ? 'TELA A' : screenFlashMode === 'on' ? 'TELA' : 'OFF'}
              </span>
            </button>
          );
        }

        const isFlashActive = flashMode !== 'off';
        return (
          <button
            key={id}
            type="button"
            onClick={onCycleFlash}
            aria-label={`Flash traseiro: ${flashMode}`}
            title={`Flash traseiro: ${flashMode}`}
            className={`${baseBtn} ${isFlashActive ? active : idle}`}
          >
            {flashMode === 'off' ? (
              <ZapOff className="w-4 h-4" strokeWidth={1.9} />
            ) : (
              <Zap className="w-4 h-4" strokeWidth={2} />
            )}
            {flashMode === 'auto' && <span className="text-[10px] font-semibold">A</span>}
          </button>
        );
      }
      case 'timer':
        return (
          <button
            key={id}
            type="button"
            onClick={onCycleTimer}
            aria-label="Temporizador"
            className={`${baseBtn} ${timerSeconds > 0 ? active : idle}`}
          >
            <Timer className="w-4 h-4" strokeWidth={1.9} />
            {timerSeconds > 0 && (
              <span className="font-mono text-[10px] font-semibold">{timerSeconds}s</span>
            )}
          </button>
        );
      case 'exposure':
        return (
          <button
            key={id}
            type="button"
            onClick={onOpenExposure}
            aria-label="Exposição"
            className={`${baseBtn} ${exposure !== 0 ? active : idle}`}
          >
            <SunMedium className="w-4 h-4" strokeWidth={1.9} />
            {exposure !== 0 && (
              <span className="font-mono text-[10px] font-semibold">
                {exposure > 0 ? `+${exposure}` : exposure}
              </span>
            )}
          </button>
        );
      case 'aspect':
        return (
          <button
            key={id}
            type="button"
            onClick={onCycleAspect}
            aria-label="Proporção"
            className={`${baseBtn} ${idle}`}
          >
            <Frame className="w-4 h-4" strokeWidth={1.9} />
            <span className="font-mono text-[10px] font-semibold">{aspectRatio}</span>
          </button>
        );
      case 'quality':
        return (
          <button
            key={id}
            type="button"
            onClick={onOpenQuality}
            aria-label="Qualidade de captura"
            className={`${baseBtn} ${idle} font-mono text-[10px] font-semibold`}
          >
            {qualityLabel}
          </button>
        );
      case 'ar':
        return (
          <button
            key={id}
            type="button"
            onClick={onOpenAR}
            aria-label="Lentes AR"
            className={`${baseBtn} ${hasActiveAR ? active : idle}`}
          >
            <ScanFace className="w-4 h-4" strokeWidth={1.9} />
          </button>
        );
      case 'effects':
        return (
          <button
            key={id}
            type="button"
            onClick={onOpenEffects}
            aria-label="Filtros e efeitos"
            className={`${baseBtn} ${hasActiveEffect ? active : idle}`}
          >
            <Sparkles className="w-4 h-4" strokeWidth={1.9} />
          </button>
        );
      case 'grid':
        return (
          <button
            key={id}
            type="button"
            onClick={onToggleGrid}
            aria-label="Grade"
            className={`${baseBtn} ${showGrid ? active : idle}`}
          >
            <Grid3X3 className="w-4 h-4" strokeWidth={1.9} />
          </button>
        );
      default:
        return null;
    }
  };

  if (isRecording) {
    return (
      <div className="relative z-30 flex items-center justify-center pt-2.5 px-4 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-rose-600/90 backdrop-blur-xl border border-white/20 shadow-lg">
          <span
            className={`w-2 h-2 rounded-full ${
              isPaused ? 'bg-white/60' : 'bg-white animate-pulse'
            }`}
          />
          <span className="font-mono text-xs font-semibold tabular-nums text-white tracking-wider">
            {formatDuration(recordingDurationSec)}
          </span>
          {isPaused && (
            <span className="text-[10px] font-semibold text-white/90 uppercase tracking-wider">
              Pausado
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={popoverRef}
      className="relative z-30 flex items-center justify-between gap-2 px-3 sm:px-5 pt-2.5 pb-1.5"
    >
      {/* Left compact control strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-[calc(100%-96px)] py-0.5">
        {effectiveControls.map(renderControlButton)}
      </div>

      {/* Right AR live status (only when active/loading/error) + customize trigger */}
      <div className="flex items-center gap-1.5 shrink-0">
        {arStatusLabel && arStatusTone !== 'idle' && (
          <button
            type="button"
            onClick={onOpenARDiagnostics}
            className={`h-10 px-3 rounded-full border text-[10px] font-medium flex items-center gap-1.5 transition-colors backdrop-blur-xl ${
              arStatusTone === 'error'
                ? 'bg-rose-950/80 text-rose-100 border-rose-400/35'
                : arStatusTone === 'ok'
                  ? 'bg-[#08090B]/60 text-[#F0F1F3] border-white/20'
                  : 'bg-[#08090B]/55 text-[#C4C8CE] border-white/12'
            }`}
            title="Ver diagnóstico real de rastreamento AR"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                arStatusTone === 'error'
                  ? 'bg-rose-400'
                  : arStatusTone === 'ok'
                    ? 'bg-emerald-400'
                    : 'bg-[#C4C8CE] animate-pulse'
              }`}
            />
            <span className="whitespace-nowrap">{arStatusLabel}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setEditorOpen((v) => !v)}
          aria-label="Personalizar barra superior"
          className={`w-10 h-10 rounded-full flex items-center justify-center border transition-all backdrop-blur-xl active:scale-95 ${
            editorOpen
              ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
              : 'bg-[#08090B]/55 text-[#E6E8EC] border-white/12 hover:bg-white/14'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" strokeWidth={1.9} />
        </button>
      </div>

      {/* Customize Top Bar Popover */}
      {editorOpen && (
        <div className="absolute right-3 top-14 w-72 rounded-2xl bg-[#111317]/95 backdrop-blur-2xl border border-white/15 p-3.5 shadow-2xl z-50">
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-xs font-semibold text-[#F0F1F3]">Barra superior</p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateControls(DEFAULT_TOP_BAR_CONTROLS)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 text-[10px] text-[#C4C8CE]"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Padrão</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1 rounded-lg text-[#858B94] hover:text-[#F0F1F3]"
                aria-label="Fechar"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <p className="text-[10px] text-[#858B94] mb-2">
            Escolha e reordene os atalhos rápidos do visor.
          </p>

          <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
            {visibleControls.map((id, idx) => {
              const meta = ALL_CONTROL_META.find((m) => m.id === id);
              if (!meta) return null;
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10"
                >
                  <button
                    type="button"
                    onClick={() => toggleControl(id)}
                    className="flex items-center gap-2 text-xs text-[#F0F1F3] min-w-0"
                  >
                    <span className="w-4 h-4 rounded-md bg-[#F0F1F3] text-[#08090B] flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" />
                    </span>
                    <span className="truncate">{meta.label}</span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveControl(id, -1)}
                      className="p-1 rounded text-[#C4C8CE] disabled:opacity-25 hover:bg-white/10"
                      aria-label="Mover para esquerda"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === visibleControls.length - 1}
                      onClick={() => moveControl(id, 1)}
                      className="p-1 rounded text-[#C4C8CE] disabled:opacity-25 hover:bg-white/10"
                      aria-label="Mover para direita"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {ALL_CONTROL_META.filter((m) => !visibleControls.includes(m.id)).map((meta) => (
              <button
                key={meta.id}
                type="button"
                onClick={() => toggleControl(meta.id)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] border border-white/5 text-xs text-[#858B94]"
              >
                <span className="w-4 h-4 rounded-md border border-white/20 shrink-0" />
                <span className="truncate">{meta.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
