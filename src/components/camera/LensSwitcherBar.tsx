import type { DetectedCameraDevice } from '../../types/hardware';

interface LensSwitcherBarProps {
  /** Only independent rear cameras genuinely accessible to the browser/platform */
  rearDevices: DetectedCameraDevice[];
  activeDeviceId: string | null;
  activeFacing: 'user' | 'environment';
  zoom: number;
  maxZoom: number;
  supportsHardwareZoom: boolean;
  isRecording: boolean;
  onSelectDevice: (deviceId: string) => void;
  onApplyZoom: (zoom: number) => void;
}

const ZOOM_STEPS = [1, 2, 3, 5];

/**
 * Clean iOS-Camera-inspired circular lens & zoom rail.
 * Explicitly separates:
 * - Physical rear camera lenses (only shown when >1 rear device is genuinely detected)
 * - Zoom multipliers on the active sensor (distinguishing hardware vs digital zoom)
 */
export function LensSwitcherBar({
  rearDevices,
  activeDeviceId,
  activeFacing,
  zoom,
  maxZoom,
  supportsHardwareZoom,
  isRecording,
  onSelectDevice,
  onApplyZoom,
}: LensSwitcherBarProps) {
  const showPhysicalLenses = activeFacing === 'environment' && rearDevices.length > 1;
  const visibleZooms = ZOOM_STEPS.filter((z) => z <= Math.max(3, Math.floor(maxZoom)));
  const isDigitallyZoomed = !supportsHardwareZoom && zoom > 1.05;

  return (
    <div className="flex flex-col items-center gap-1 max-w-full">
      <div className="flex items-center gap-2 max-w-full overflow-x-auto no-scrollbar">
        {showPhysicalLenses && (
          <div
            className="flex items-center gap-1 bg-[#08090B]/55 backdrop-blur-xl border border-white/14 p-1 rounded-full shrink-0"
            role="group"
            aria-label="Lentes físicas traseiras"
          >
            {rearDevices.map((dev) => {
              const active = dev.deviceId === activeDeviceId;
              return (
                <button
                  key={dev.deviceId}
                  type="button"
                  disabled={isRecording}
                  title={
                    dev.maxPhotoOutput?.verifiedMegapixels
                      ? `${dev.displayName} — ${dev.maxPhotoOutput.verifiedMegapixels} MP`
                      : dev.displayName
                  }
                  onClick={() => onSelectDevice(dev.deviceId)}
                  className={`min-w-[36px] h-9 px-2.5 rounded-full text-[11px] font-semibold tracking-tight transition-all disabled:opacity-40 whitespace-nowrap active:scale-95 ${
                    active
                      ? 'bg-[#F0F1F3] text-[#08090B] shadow-sm'
                      : 'text-[#F0F1F3]/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {dev.compactBadge}
                </button>
              );
            })}
          </div>
        )}

        <div
          className="flex items-center gap-1 bg-[#08090B]/55 backdrop-blur-xl border border-white/14 p-1 rounded-full shrink-0"
          title={supportsHardwareZoom ? 'Zoom óptico/sensor' : 'Zoom digital (mesmo sensor)'}
          role="group"
          aria-label={supportsHardwareZoom ? 'Zoom do sensor' : 'Zoom digital'}
        >
          {visibleZooms.map((z) => {
            const active = Math.abs(zoom - z) < 0.2;
            const displayLabel = active
              ? `${Number.isInteger(zoom) ? zoom : zoom.toFixed(1)}×`
              : `${z}`;
            return (
              <button
                key={z}
                type="button"
                onClick={() => onApplyZoom(z)}
                aria-pressed={active}
                aria-label={`Zoom ${z}x (${supportsHardwareZoom ? 'óptico/sensor' : 'digital'})`}
                className={`w-9 h-9 rounded-full flex items-center justify-center font-mono tabular-nums transition-all whitespace-nowrap active:scale-95 ${
                  active
                    ? 'bg-[#F0F1F3] text-[#08090B] text-[11px] font-bold shadow-sm'
                    : 'text-[#F0F1F3]/80 text-[11px] font-medium hover:text-white hover:bg-white/10'
                }`}
              >
                {displayLabel}
              </button>
            );
          })}
        </div>
      </div>

      {isDigitallyZoomed && (
        <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-[#C4C8CE]/85 px-2 py-0.5 rounded-full bg-[#08090B]/45">
          Zoom digital
        </span>
      )}
    </div>
  );
}
