import React, { useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { UnifiedEffectItem } from '../../services/effects/EffectTypes';
import { getCarouselOrderedEffects } from '../../services/effects/EffectCatalog';
import {
  createInitialGestureState,
  onGesturePointerDown,
  onGesturePointerMove,
  onGesturePointerUp,
  type ShutterGestureState,
} from '../../services/effects/ShutterGestureStateMachine';
import { EffectThumbnailBadge } from './EffectThumbnailBadge';

interface UnifiedEffectShutterBarProps {
  activeUnifiedEffectId: string;
  isVideoMode: boolean;
  isRecording: boolean;
  disabled: boolean;
  nightBusy?: boolean;
  recordingDurationLabel?: string;
  onSelectUnifiedEffect: (item: UnifiedEffectItem) => void;
  onPrimaryShutter: () => void;
  onShutterPointerDown?: () => void;
  onShutterPointerUp?: () => void;
  onOpenEffectsLibrary: () => void;
}

const ITEM_STEP_PX = 62;

/**
 * Instagram/Snapchat-inspired Unified Effect & Capture Control.
 *
 * CRITICAL PRODUCT INVARIANT:
 * The currently selected effect preview AND the photo/video capture button
 * are THE EXACT SAME central circular control. There is NO separate permanent
 * shutter button anywhere next to the effects carousel.
 */
export const UnifiedEffectShutterBar: React.FC<UnifiedEffectShutterBarProps> = ({
  activeUnifiedEffectId,
  isVideoMode,
  isRecording,
  disabled,
  nightBusy = false,
  recordingDurationLabel,
  onSelectUnifiedEffect,
  onPrimaryShutter,
  onShutterPointerDown,
  onShutterPointerUp,
  onOpenEffectsLibrary,
}) => {
  const catalog = useMemo(() => getCarouselOrderedEffects(), []);
  const activeIndex = Math.max(
    0,
    catalog.findIndex((item) => item.id === activeUnifiedEffectId)
  );
  const activeItem = catalog[activeIndex] || catalog[0];

  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const gestureRef = useRef<ShutterGestureState>(createInitialGestureState());
  const railRef = useRef<HTMLDivElement>(null);

  const visibleOffsets = [-2, -1, 0, 1, 2];

  const handleSelectIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(catalog.length - 1, idx));
    const chosen = catalog[clamped];
    if (chosen && chosen.id !== activeUnifiedEffectId) {
      onSelectUnifiedEffect(chosen);
    }
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    target: 'center' | 'neighbor' | 'rail',
    targetIndex: number | null
  ) => {
    if (isRecording) {
      // During active recording, only the center stop button responds
      if (target === 'center') {
        gestureRef.current = onGesturePointerDown(
          e.pointerId,
          e.clientX,
          e.clientY,
          'center',
          activeIndex
        );
      }
      return;
    }

    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    gestureRef.current = onGesturePointerDown(
      e.pointerId,
      e.clientX,
      e.clientY,
      target,
      targetIndex
    );
    if (target === 'center' && onShutterPointerDown) {
      onShutterPointerDown();
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isRecording) return;
    const prev = gestureRef.current;
    if (prev.pointerId !== e.pointerId || prev.mode === 'idle') return;

    const next = onGesturePointerMove(prev, e.pointerId, e.clientX);
    gestureRef.current = next;

    if (next.mode === 'dragging') {
      if (!isDragging) {
        setIsDragging(true);
        // Cancel any hold-to-record timer immediately on horizontal drag
        onShutterPointerUp?.();
      }
      const rawDelta = e.clientX - next.startX;
      setDragOffsetPx(Math.max(-ITEM_STEP_PX * 2.4, Math.min(ITEM_STEP_PX * 2.4, rawDelta)));
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const { nextState, action } = onGesturePointerUp(
      gestureRef.current,
      e.pointerId,
      e.clientX
    );
    gestureRef.current = nextState;
    setIsDragging(false);
    setDragOffsetPx(0);
    onShutterPointerUp?.();

    if (action.type === 'capture') {
      if (!disabled || isRecording) {
        onPrimaryShutter();
      }
    } else if (action.type === 'select-index') {
      handleSelectIndex(action.index);
    } else if (action.type === 'snap-drag') {
      // Swipe left (negative deltaX) advances to next effect; swipe right goes previous
      const steps = Math.round(-action.deltaX / ITEM_STEP_PX);
      const effectiveSteps = steps !== 0 ? steps : action.deltaX < 0 ? 1 : -1;
      handleSelectIndex(activeIndex + effectiveSteps);
    }
  };

  const handlePointerCancel = () => {
    gestureRef.current = createInitialGestureState();
    setIsDragging(false);
    setDragOffsetPx(0);
    onShutterPointerUp?.();
  };

  return (
    <div
      className="relative w-full flex flex-col items-center select-none touch-none"
      data-unified-shutter-carousel="true"
    >
      {/* Active effect name & mode indicator pill directly above central shutter */}
      <div className="mb-1.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenEffectsLibrary}
          disabled={isRecording}
          className="px-2.5 py-0.5 rounded-full bg-black/48 backdrop-blur-md border border-white/16 text-[11px] font-medium text-[#F0F1F3] tracking-wide flex items-center gap-1.5 hover:bg-white/15 active:scale-95 transition-all disabled:opacity-60"
        >
          <Sparkles className="w-3 h-3 text-[#E7EAEE]" />
          <span className="max-w-[160px] truncate">{activeItem.name}</span>
          {activeItem.kind !== 'none' && !isRecording && (
            <span className="text-[9px] uppercase tracking-wider text-white/55">
              {activeItem.kind === 'lens' ? 'AR' : activeItem.kind === 'video-fx' ? 'FX' : 'FLT'}
            </span>
          )}
          {isRecording && recordingDurationLabel && (
            <span className="text-[10px] font-mono text-rose-400">
              ● {recordingDurationLabel}
            </span>
          )}
        </button>
      </div>

      {/* Horizontal swipeable effect rail centered around the SINGLE central capture button */}
      <div
        ref={railRef}
        onPointerDown={(e) => handlePointerDown(e, 'rail', null)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className="relative w-full max-w-[332px] h-[86px] flex items-center justify-center overflow-hidden"
      >
        {/* Fixed outer capture ring (the selected effect IS the shutter button!) */}
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-[80px] h-[80px] rounded-full border-[3.5px] transition-all duration-200 shadow-[0_8px_28px_rgba(0,0,0,0.5)] ${
            isRecording
              ? 'border-rose-500 scale-105 shadow-[0_0_24px_rgba(244,63,94,0.45)]'
              : isVideoMode
                ? 'border-rose-400/95'
                : nightBusy
                  ? 'border-[#C4C8CE] animate-pulse'
                  : 'border-[#F0F1F3]/95'
          }`}
        />

        {/* Neighboring + Central effect items orbiting around center */}
        {visibleOffsets.map((relOffset) => {
          const idx = activeIndex + relOffset;
          if (idx < 0 || idx >= catalog.length) return null;
          if (isRecording && relOffset !== 0) return null;

          const item = catalog[idx];
          const isCenter = relOffset === 0;
          const xPx = relOffset * ITEM_STEP_PX + dragOffsetPx;
          const distNorm = Math.min(1, Math.abs(xPx) / (ITEM_STEP_PX * 2.2));
          const scale = isCenter ? (isDragging ? 0.94 : 1) : Math.max(0.62, 0.9 - distNorm * 0.25);
          const opacity = isCenter ? 1 : Math.max(0.28, 0.88 - distNorm * 0.55);

          if (isCenter) {
            return (
              <button
                key={item.id}
                type="button"
                data-unified-shutter-button="true"
                disabled={disabled && !isRecording}
                aria-label={
                  isRecording
                    ? `Parar gravação com ${item.name}`
                    : isVideoMode
                      ? `Gravar vídeo com ${item.name}`
                      : `Capturar foto com ${item.name}`
                }
                onPointerDown={(e) => {
                  e.stopPropagation();
                  handlePointerDown(e, 'center', idx);
                }}
                onPointerMove={handlePointerMove}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  handlePointerUp(e);
                }}
                onPointerCancel={handlePointerCancel}
                style={{
                  transform: `translate3d(calc(-50% + ${xPx}px), -50%, 0) scale(${scale})`,
                  opacity,
                }}
                className={`absolute left-1/2 top-1/2 z-10 w-[68px] h-[68px] rounded-full overflow-hidden flex items-center justify-center active:scale-95 disabled:opacity-40 ${
                  isDragging ? '' : 'transition-transform duration-200 ease-out'
                }`}
              >
                <EffectThumbnailBadge
                  item={item}
                  size="center"
                  isActive
                  isVideoMode={isVideoMode}
                  isRecording={isRecording}
                />
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              aria-label={`Selecionar efeito ${item.name}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                handlePointerDown(e, 'neighbor', idx);
              }}
              onPointerMove={handlePointerMove}
              onPointerUp={(e) => {
                e.stopPropagation();
                handlePointerUp(e);
              }}
              onPointerCancel={handlePointerCancel}
              style={{
                transform: `translate3d(calc(-50% + ${xPx}px), -50%, 0) scale(${scale})`,
                opacity,
              }}
              className={`absolute left-1/2 top-1/2 z-0 w-[44px] h-[44px] rounded-full p-[1.5px] border border-white/35 bg-black/35 overflow-hidden flex items-center justify-center hover:border-white/75 ${
                isDragging ? '' : 'transition-all duration-200 ease-out'
              }`}
            >
              <EffectThumbnailBadge item={item} size="neighbor" />
            </button>
          );
        })}
      </div>
    </div>
  );
};
