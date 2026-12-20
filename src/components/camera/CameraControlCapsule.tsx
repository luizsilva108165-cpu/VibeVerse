import { useEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  SunMedium,
  Zap,
  ZapOff,
  Timer,
  Frame,
  Film,
  Sparkles,
  Focus,
  X,
} from 'lucide-react';
import type { AspectRatioKey, FlashMode, TimerSeconds } from '../../types';

export type CapsuleControlTab =
  | 'zoom'
  | 'exposure'
  | 'focus'
  | 'flash'
  | 'timer'
  | 'aspect'
  | 'quality'
  | 'styles';

interface CameraControlCapsuleProps {
  /** Strictly true ONLY after a physical Android volume-button interaction. */
  visible: boolean;
  /** Which lateral edge the capsule emerges from and returns into. */
  side: 'right' | 'left';
  /** Vertical anchor percentage (15..82) adapted for device & orientation. */
  positionPct: number;
  isVideoMode: boolean;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  supportsHardwareZoom: boolean;
  exposure: number; // -1..1
  supportsExposure: boolean;
  flashMode: FlashMode;
  supportsTorch: boolean;
  timerSeconds: TimerSeconds;
  aspectRatio: AspectRatioKey;
  qualityLabel: string;
  activeFilterName: string;
  onUserInteract: () => void;
  onDismiss: () => void;
  onChangeZoom: (nextZoom: number) => void;
  onChangeExposure: (ev: number) => void;
  onCycleFlash: () => void;
  onCycleTimer: () => void;
  onCycleAspect: () => void;
  onOpenQuality: () => void;
  onOpenEffects: () => void;
  onAutoFocusCenter: () => void;
}

/**
 * Hardware-aware Camera Control capsule inspired by iPhone Camera Control.
 * Completely unmounted when inactive — emerges strictly from the lateral edge
 * on a physical volume button press with lightweight GPU-composited motion.
 */
export function CameraControlCapsule({
  visible,
  side,
  positionPct,
  isVideoMode,
  zoom,
  minZoom,
  maxZoom,
  supportsHardwareZoom,
  exposure,
  supportsExposure,
  flashMode,
  supportsTorch,
  timerSeconds,
  aspectRatio,
  qualityLabel,
  activeFilterName,
  onUserInteract,
  onDismiss,
  onChangeZoom,
  onChangeExposure,
  onCycleFlash,
  onCycleTimer,
  onCycleAspect,
  onOpenQuality,
  onOpenEffects,
  onAutoFocusCenter,
}: CameraControlCapsuleProps) {
  const [rendered, setRendered] = useState(false);
  const [entered, setEntered] = useState(false);
  const [activeTab, setActiveTab] = useState<CapsuleControlTab>('zoom');
  const exitTimerRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    if (visible) {
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      setRendered(true);
      // Force one animation frame so transition runs smoothly from concealed lateral edge
      const raf = requestAnimationFrame(() => {
        setEntered(true);
      });
      return () => cancelAnimationFrame(raf);
    } else if (rendered) {
      setEntered(false);
      exitTimerRef.current = window.setTimeout(() => {
        setRendered(false);
        setActiveTab('zoom');
      }, 280);
    }
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, [visible, rendered]);

  if (!rendered) return null;

  const isRight = side === 'right';
  const clampedTop = Math.max(15, Math.min(82, positionPct));
  const safeMaxZoom = Math.max(minZoom + 0.1, maxZoom);
  const zoomRatio = Math.max(0, Math.min(1, (zoom - minZoom) / (safeMaxZoom - minZoom)));

  const tabs: Array<{ id: CapsuleControlTab; label: string; icon: typeof ZoomIn }> = [
    { id: 'zoom', label: 'Zoom', icon: ZoomIn },
    { id: 'exposure', label: 'EV', icon: SunMedium },
    { id: 'focus', label: 'Foco', icon: Focus },
    { id: 'flash', label: 'Flash', icon: flashMode === 'off' ? ZapOff : Zap },
    ...(!isVideoMode ? [{ id: 'timer' as const, label: 'Timer', icon: Timer }] : []),
    { id: 'aspect', label: 'Proporção', icon: Frame },
    { id: 'quality', label: isVideoMode ? 'Res/FPS' : 'Res.', icon: Film },
    { id: 'styles', label: 'Estilo', icon: Sparkles },
  ];

  // Subtle horizontal tick count for optical zoom ruler
  const tickCount = 15;
  const hiddenTransform = isRight
    ? 'translate3d(calc(100% + 4px), -50%, 0) scale(0.92)'
    : 'translate3d(calc(-100% - 4px), -50%, 0) scale(0.92)';
  const shownTransform = 'translate3d(0, -50%, 0) scale(1)';

  return (
    <div
      className={`fixed z-40 pointer-events-auto select-none ${
        isRight ? 'right-0' : 'left-0'
      }`}
      style={{
        top: `${clampedTop}%`,
        transform: entered ? shownTransform : hiddenTransform,
        opacity: entered ? 1 : 0,
        transition:
          'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        willChange: 'transform, opacity',
      }}
      onPointerDown={onUserInteract}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
        onUserInteract();
      }}
      onTouchMove={(e) => {
        if (touchStartXRef.current === null) return;
        const dx = (e.touches[0]?.clientX ?? 0) - touchStartXRef.current;
        if ((isRight && dx > 42) || (!isRight && dx < -42)) {
          touchStartXRef.current = null;
          onDismiss();
        }
      }}
      onTouchEnd={() => {
        touchStartXRef.current = null;
      }}
    >
      <div
        className={`relative w-[204px] bg-[#0D0F12]/88 border border-white/18 shadow-[0_14px_42px_rgba(0,0,0,0.62)] overflow-hidden ${
          isRight
            ? 'rounded-l-[24px] rounded-r-none border-r-0 pr-3 pl-3.5'
            : 'rounded-r-[24px] rounded-l-none border-l-0 pl-3 pr-3.5'
        } py-3`}
        style={{
          backdropFilter: 'blur(18px) saturate(130%)',
          WebkitBackdropFilter: 'blur(18px) saturate(130%)',
        }}
      >
        {/* Physical edge seam highlight reinforcing continuity from device side */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-3 w-[2px] rounded-full bg-white/30 ${
            isRight ? 'right-0.5' : 'left-0.5'
          }`}
        />

        {/* Header: current active parameter & close */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-[0.12em] text-[#858B94]">
              Camera Control
            </p>
            <p className="text-sm font-semibold font-mono tabular-nums text-[#F0F1F3] leading-tight truncate">
              {activeTab === 'zoom' && `${zoom.toFixed(1)}×`}
              {activeTab === 'exposure' && `${exposure >= 0 ? '+' : ''}${(exposure * 2).toFixed(1)} EV`}
              {activeTab === 'focus' && 'Foco central'}
              {activeTab === 'flash' && (flashMode === 'off' ? 'Desligado' : flashMode === 'auto' ? 'Auto' : 'Ligado')}
              {activeTab === 'timer' && (timerSeconds === 0 ? 'Desligado' : `${timerSeconds}s`)}
              {activeTab === 'aspect' && aspectRatio}
              {activeTab === 'quality' && qualityLabel}
              {activeTab === 'styles' && activeFilterName}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar Camera Control"
            className="w-6 h-6 rounded-full bg-white/[0.08] hover:bg-white/16 flex items-center justify-center text-[#C4C8CE] shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>

        {/* Active parameter interactive body */}
        <div className="min-h-[44px] flex flex-col justify-center mb-2.5">
          {activeTab === 'zoom' && (
            <div className="space-y-1.5">
              {/* Visual synchronized zoom ruler */}
              <div className="relative h-6 flex items-center justify-between px-0.5">
                {Array.from({ length: tickCount }).map((_, i) => {
                  const pos = i / (tickCount - 1);
                  const isMajor = i === 0 || i === tickCount - 1 || i === Math.floor(tickCount / 2);
                  const active = pos <= zoomRatio + 0.02;
                  return (
                    <span
                      key={i}
                      className={`w-[1.5px] rounded-full transition-colors ${
                        isMajor ? 'h-4' : 'h-2.5'
                      } ${active ? 'bg-[#F0F1F3]' : 'bg-white/22'}`}
                    />
                  );
                })}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 w-[2px] rounded-full bg-[#F0F1F3] shadow-[0_0_8px_rgba(240,241,243,0.75)]"
                  style={{ left: `calc(${(zoomRatio * 100).toFixed(1)}% - 1px)` }}
                />
              </div>
              <input
                type="range"
                min={minZoom}
                max={safeMaxZoom}
                step={0.1}
                value={zoom}
                aria-label="Ajustar zoom"
                onChange={(e) => {
                  onUserInteract();
                  onChangeZoom(Number(e.target.value));
                }}
                className="vibe-slider w-full"
              />
              <div className="flex items-center justify-between text-[9px] font-mono text-[#858B94]">
                <span>{minZoom.toFixed(1)}×</span>
                <span>{supportsHardwareZoom ? 'Óptico' : 'Digital'}</span>
                <span>{safeMaxZoom.toFixed(1)}×</span>
              </div>
            </div>
          )}

          {activeTab === 'exposure' && (
            <div className="space-y-1">
              <input
                type="range"
                min={-1}
                max={1}
                step={0.1}
                value={exposure}
                aria-label="Compensação de exposição"
                onChange={(e) => {
                  onUserInteract();
                  onChangeExposure(Number(e.target.value));
                }}
                className="vibe-slider w-full"
              />
              <p className="text-[9px] text-[#858B94]">
                {supportsExposure ? 'Sensor + ajuste em tempo real' : 'Ajuste em tempo real'}
              </p>
            </div>
          )}

          {activeTab === 'focus' && (
            <button
              type="button"
              onClick={() => {
                onUserInteract();
                onAutoFocusCenter();
              }}
              className="w-full py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-medium text-[#F0F1F3]"
            >
              Refocar no centro
            </button>
          )}

          {activeTab === 'flash' && (
            <button
              type="button"
              onClick={() => {
                onUserInteract();
                onCycleFlash();
              }}
              className="w-full py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-medium text-[#F0F1F3]"
            >
              {supportsTorch ? 'Alternar flash' : 'Flash indisponível nesta lente'}
            </button>
          )}

          {activeTab === 'timer' && !isVideoMode && (
            <button
              type="button"
              onClick={() => {
                onUserInteract();
                onCycleTimer();
              }}
              className="w-full py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-medium text-[#F0F1F3]"
            >
              Alternar timer (Off / 3 / 5 / 10s)
            </button>
          )}

          {activeTab === 'aspect' && (
            <button
              type="button"
              onClick={() => {
                onUserInteract();
                onCycleAspect();
              }}
              className="w-full py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-medium text-[#F0F1F3]"
            >
              Alternar proporção ({aspectRatio})
            </button>
          )}

          {activeTab === 'quality' && (
            <button
              type="button"
              onClick={() => {
                onUserInteract();
                onOpenQuality();
                onDismiss();
              }}
              className="w-full py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-medium text-[#F0F1F3]"
            >
              Abrir Resolução / FPS
            </button>
          )}

          {activeTab === 'styles' && (
            <button
              type="button"
              onClick={() => {
                onUserInteract();
                onOpenEffects();
                onDismiss();
              }}
              className="w-full py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-xs font-medium text-[#F0F1F3]"
            >
              Abrir Estilos e Filtros
            </button>
          )}
        </div>

        {/* Compact horizontal control selector inside the capsule */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1 border-t border-white/10">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onUserInteract();
                  setActiveTab(tab.id);
                }}
                aria-label={tab.label}
                title={tab.label}
                className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[#F0F1F3] text-[#08090B]'
                    : 'bg-white/[0.05] text-[#C4C8CE] hover:bg-white/12'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.9} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
