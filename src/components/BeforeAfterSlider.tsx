import { useState, useRef, useCallback, type ReactNode } from 'react';
import { MoveHorizontal } from 'lucide-react';

interface BeforeAfterSliderProps {
  original: ReactNode;
  edited: ReactNode;
  initialPosition?: number;
  className?: string;
}

export function BeforeAfterSlider({
  original,
  edited,
  initialPosition = 52,
  className = '',
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(initialPosition);
  const draggingRef = useRef(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(2, Math.min(98, pct)));
  }, []);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden select-none touch-none ${className}`}
      onPointerDown={(e) => {
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        updateFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
    >
      <div className="w-full h-full">{edited}</div>

      <div
        className="absolute inset-0 pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        {original}
      </div>

      <div
        className="absolute top-0 bottom-0 w-px bg-[#F0F1F3]/85 pointer-events-none"
        style={{ left: `${position}%` }}
      >
        <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full glass-strong flex items-center justify-center text-[#F0F1F3]">
          <MoveHorizontal className="w-4 h-4" strokeWidth={2} />
        </div>
      </div>

      <span className="pointer-events-none absolute top-3 left-3 text-[11px] font-medium text-[#F0F1F3] glass-subtle px-2.5 py-0.5 rounded-lg">
        Original
      </span>
      <span className="pointer-events-none absolute top-3 right-3 text-[11px] font-medium text-[#F0F1F3] glass-subtle px-2.5 py-0.5 rounded-lg">
        Editado
      </span>
    </div>
  );
}
