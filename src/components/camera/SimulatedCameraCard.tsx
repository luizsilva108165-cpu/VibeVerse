import { Check, Heart } from 'lucide-react';
import type { CameraSimulation } from '../../types';
import { getFilterById } from '../../data/filters';
import {
  applyCameraSimulationProfile,
  buildCssFilterString,
  mergeFilterAndAdjustments,
} from '../../services/filterEngine';
import { ProgressiveFrost } from '../ProgressiveFrost';

interface SimulatedCameraCardProps {
  simulation: CameraSimulation;
  selected: boolean;
  isFavorite: boolean;
  onSelect: (id: CameraSimulation['id']) => void;
  onToggleFavorite: (id: CameraSimulation['id']) => void;
  aspectClass?: string;
}

export function SimulatedCameraCard({
  simulation,
  selected,
  isFavorite,
  onSelect,
  onToggleFavorite,
  aspectClass = 'aspect-[4/4.35]',
}: SimulatedCameraCardProps) {
  const preset = getFilterById(simulation.defaultFilterId);
  const sampleFilterCss = buildCssFilterString(
    applyCameraSimulationProfile(
      mergeFilterAndAdjustments(preset, preset.defaultIntensity ?? 85),
      simulation
    )
  );

  return (
    <div
      className={`group relative rounded-3xl overflow-hidden border transition-all duration-200 ${
        selected
          ? 'border-[#F0F1F3] ring-1 ring-white/55 shadow-[0_14px_36px_rgba(0,0,0,0.52)]'
          : 'border-white/12 hover:border-white/32'
      }`}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(simulation.id)}
        className={`relative block w-full ${aspectClass} bg-[#111317] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0F1F3] focus-visible:ring-inset`}
      >
        {/* Main local device illustration */}
        <img
          src={simulation.deviceImage}
          alt={simulation.name}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />

        {/* Secondary sample-photo preview styled with this camera's actual profile */}
        <div
          aria-hidden="true"
          className="absolute top-3 left-3 w-12 h-14 sm:w-14 sm:h-16 rounded-xl overflow-hidden border border-white/28 shadow-[0_8px_20px_rgba(0,0,0,0.45)] bg-[#0E1014]"
        >
          <img
            src={simulation.sampleImage}
            alt=""
            referrerPolicy="no-referrer"
            style={{ filter: sampleFilterCss }}
            className="w-full h-full object-cover"
          />
          {simulation.processingProfile.lightLeak !== 'none' && (
            <div
              className="absolute inset-0 mix-blend-screen"
              style={
                simulation.processingProfile.lightLeak === 'warm-edge' ||
                simulation.processingProfile.lightLeak === 'sunset-streak'
                  ? {
                      background:
                        'radial-gradient(circle at 12% 40%, rgba(255,148,72,0.45), transparent 68%)',
                    }
                  : simulation.processingProfile.lightLeak === 'silver-haze'
                    ? {
                        background:
                          'radial-gradient(circle at 86% 20%, rgba(228,232,238,0.34), transparent 70%)',
                      }
                    : {
                        background:
                          'linear-gradient(135deg, rgba(190,215,235,0.28), transparent 52%, rgba(235,225,215,0.24))',
                      }
              }
            />
          )}
        </div>

        {/* Apple Music-inspired progressive frosted-glass blur behind lower text (zero dark gradient) */}
        <ProgressiveFrost heightClass="h-[46%]" />

        {/* Lower overlaid text */}
        <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 flex items-end justify-between gap-2 vv-frost-text">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] text-[#E4E7EC] tracking-wide font-mono">
              <span>{simulation.hudTag}</span>
              <span aria-hidden="true">·</span>
              <span>{simulation.defaultAspectRatio}</span>
              {selected && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans font-semibold text-[#FFFFFF]">Em uso</span>
                </>
              )}
            </div>
            <h3 className="text-sm sm:text-[15px] font-semibold text-[#F5F6F8] truncate mt-0.5 leading-snug">
              {simulation.name}
            </h3>
            <p className="text-[11px] text-[#D7DBE0] truncate leading-snug mt-0.5">
              {simulation.subtitle}
            </p>
          </div>

          {selected && (
            <span className="w-7 h-7 rounded-full bg-[#F0F1F3] text-[#08090B] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(0,0,0,0.35)]">
              <Check className="w-4 h-4" strokeWidth={2.6} />
            </span>
          )}
        </div>
      </button>

      {/* Independent accessible favorite button (never nested inside card button) */}
      <button
        type="button"
        onClick={() => onToggleFavorite(simulation.id)}
        aria-label={isFavorite ? `Remover ${simulation.name} dos favoritos` : `Favoritar ${simulation.name}`}
        className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full glass-subtle flex items-center justify-center text-[#F0F1F3] hover:bg-white/15 transition-colors"
      >
        <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-[#F0F1F3]' : ''}`} />
      </button>
    </div>
  );
}
