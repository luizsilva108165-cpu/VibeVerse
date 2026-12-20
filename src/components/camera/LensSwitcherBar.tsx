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

const ZOOM_STEPS = [1, 1.5, 2, 3, 5];

/**
 * Compact Samsung-inspired selector separating:
 * - Physical independent camera lenses (only shown when >1 rear device is exposed)
 * - Optical/digital zoom steps on the currently active sensor (never restarts the stream)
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

  return (
    <div className="flex items-center gap-1.5 max-w-full overflow-x-auto no-scrollbar">
      {showPhysicalLenses && (
        <div
          className="flex items-center gap-0.5 bg-black/42 backdrop-blur-xl border border-white/18 p-0.5 rounded-xl shrink-0"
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
                className={`min-w-[34px] h-6 px-2 rounded-lg text-[10px] font-semibold tracking-tight transition-all disabled:opacity-40 whitespace-nowrap ${
                  active
                    ? 'bg-[#F0F1F3] text-[#08090B]'
                    : 'text-[#F0F1F3]/82 hover:text-[#F0F1F3] hover:bg-white/10'
                }`}
              >
                {dev.compactBadge}
              </button>
            );
          })}
        </div>
      )}

      <div
        className="flex items-center gap-0.5 bg-white/[0.08] backdrop-blur-xl border border-white/14 p-0.5 rounded-xl shrink-0"
        title={supportsHardwareZoom ? 'Zoom óptico/sensor' : 'Zoom digital (mesmo sensor)'}
        role="group"
        aria-label="Zoom do sensor atual"
      >
        {visibleZooms.map((z) => {
          const active = Math.abs(zoom - z) < 0.15;
          return (
            <button
              key={z}
              type="button"
              onClick={() => onApplyZoom(z)}
              className={`min-w-[30px] h-5 px-1.5 rounded-lg text-[10px] font-mono tabular-nums transition-all whitespace-nowrap ${
                active
                  ? 'bg-[#F0F1F3] text-[#08090B] font-semibold'
                  : 'text-[#F0F1F3]/80 hover:text-[#F0F1F3]'
              }`}
            >
              {z}x
            </button>
          );
        })}
      </div>
    </div>
  );
}
