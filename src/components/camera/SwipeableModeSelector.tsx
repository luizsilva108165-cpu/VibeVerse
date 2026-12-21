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
      className={`relative w-full max-w-lg mx-auto select-none ${
        disabled ? 'opacity-35 pointer-events-none' : ''
      }`}
    >
      {/* Subtle side fades for clean centered mode rail */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-12 z-10 bg-gradient-to-r from-[#08090B]/95 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-12 z-10 bg-gradient-to-l from-[#08090B]/95 to-transparent" />

      <div
        ref={scrollerRef}
        className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory px-[40%] py-1.5"
        role="tablist"
        aria-label="Modos da câmera"
      >
        {modes.map((m) => {
          const isActive = m.id === activeMode;
          const isPrimary = m.id === 'photo' || m.id === 'video';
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
              className={`snap-center shrink-0 min-h-[38px] px-3 py-1 flex flex-col items-center justify-center gap-1 transition-all whitespace-nowrap ${
                isActive
                  ? 'text-[#F0F1F3]'
                  : isPrimary
                    ? 'text-[#C4C8CE]/85 hover:text-[#F0F1F3]'
                    : 'text-[#858B94] hover:text-[#C4C8CE]'
              }`}
            >
              <span
                className={`uppercase transition-all ${
                  isActive
                    ? 'text-[12px] font-bold tracking-[0.1em]'
                    : isPrimary
                      ? 'text-[11px] font-semibold tracking-[0.08em]'
                      : 'text-[11px] font-medium tracking-[0.07em]'
                }`}
              >
                {m.shortLabel}
              </span>
              <span
                aria-hidden="true"
                className={`w-1 h-1 rounded-full transition-opacity ${
                  isActive ? 'bg-[#F0F1F3] opacity-100' : 'opacity-0'
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
