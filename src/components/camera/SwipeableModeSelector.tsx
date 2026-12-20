import { useEffect, useRef } from 'react';
import type { CameraMode, CaptureModeMeta } from '../../types';

interface SwipeableModeSelectorProps {
  modes: CaptureModeMeta[];
  activeMode: CameraMode;
  disabled?: boolean;
  onSelectMode: (mode: CameraMode) => void;
}

export function SwipeableModeSelector({
  modes,
  activeMode,
  disabled = false,
  onSelectMode,
}: SwipeableModeSelectorProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const el = itemRefs.current[activeMode];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeMode]);

  return (
    <div
      className={`relative w-full max-w-md mx-auto select-none ${
        disabled ? 'opacity-35 pointer-events-none' : ''
      }`}
    >
      {/* Subtle side fades for iOS-style centered mode dial */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-10 z-10 bg-gradient-to-r from-[#08090B]/90 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-10 z-10 bg-gradient-to-l from-[#08090B]/90 to-transparent" />

      <div
        ref={scrollerRef}
        className="flex items-center gap-1 overflow-x-auto no-scrollbar snap-x snap-mandatory px-[38%] py-1"
        role="tablist"
        aria-label="Modos da câmera"
      >
        {modes.map((m) => {
          const isActive = m.id === activeMode;
          return (
            <button
              key={m.id}
              ref={(node) => {
                itemRefs.current[m.id] = node;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectMode(m.id)}
              className={`snap-center shrink-0 px-3 py-1 rounded-full text-[11px] tracking-[0.06em] uppercase transition-all whitespace-nowrap ${
                isActive
                  ? 'font-semibold text-[#F0F1F3] bg-white/[0.12] border border-white/15'
                  : 'font-medium text-[#858B94] hover:text-[#C4C8CE] border border-transparent'
              }`}
            >
              {m.shortLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}
