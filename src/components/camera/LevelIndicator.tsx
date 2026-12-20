import { useEffect, useState } from 'react';

interface LevelIndicatorProps {
  enabled: boolean;
}

export function LevelIndicator({ enabled }: LevelIndicatorProps) {
  const [rollDeg, setRollDeg] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setRollDeg(null);
      return;
    }

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (typeof ev.gamma === 'number' && Number.isFinite(ev.gamma)) {
        const clamped = Math.max(-45, Math.min(45, ev.gamma));
        setRollDeg(clamped);
      }
    };

    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [enabled]);

  if (!enabled || rollDeg === null) return null;

  const isLevel = Math.abs(rollDeg) < 1.8;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-center z-20"
      aria-hidden="true"
    >
      <div className="flex items-center gap-2">
        <span
          className={`h-[1px] w-6 transition-colors ${
            isLevel ? 'bg-[#F0F1F3]' : 'bg-white/40'
          }`}
        />
        <span
          className={`h-[1.5px] w-16 rounded-full transition-transform duration-75 ${
            isLevel ? 'bg-[#F0F1F3]' : 'bg-white/70'
          }`}
          style={{ transform: `rotate(${(-rollDeg).toFixed(1)}deg)` }}
        />
        <span
          className={`h-[1px] w-6 transition-colors ${
            isLevel ? 'bg-[#F0F1F3]' : 'bg-white/40'
          }`}
        />
      </div>
    </div>
  );
}
