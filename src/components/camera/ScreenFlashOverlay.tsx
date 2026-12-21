import type { ScreenFlashPhase } from '../../services/hardware/nativeCameraBridge';

interface ScreenFlashOverlayProps {
  phase: ScreenFlashPhase;
}

/**
 * Full-screen white illumination surface for front-camera Screen Flash.
 * Strictly renders NO UI elements, chrome, or distracting animation during illumination.
 * Automatically disappears as soon as the state machine enters `idle`.
 */
export function ScreenFlashOverlay({ phase }: ScreenFlashOverlayProps) {
  if (phase === 'idle' || phase === 'prepare' || phase === 'restoring') {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      data-screen-flash-phase={phase}
      className="fixed inset-0 z-[9999] bg-white pointer-events-auto"
      style={{ backgroundColor: '#FFFFFF' }}
    />
  );
}
