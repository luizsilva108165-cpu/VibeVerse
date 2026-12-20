import { X } from 'lucide-react';
import type { CameraMode, CameraSimulationId } from '../../types';
import { CAMERA_SIMULATIONS, getCameraSimulationById } from '../../data/cameraSimulations';
import { SimulatedCameraCard } from './SimulatedCameraCard';

interface CameraLibrarySheetProps {
  isOpen: boolean;
  activeSimulationId: CameraSimulationId;
  activeMode: CameraMode;
  favoriteCameraIds: CameraSimulationId[];
  onSelect: (id: CameraSimulationId) => void;
  onToggleFavorite: (id: CameraSimulationId) => void;
  onClose: () => void;
}

export function CameraLibrarySheet({
  isOpen,
  activeSimulationId,
  favoriteCameraIds,
  onSelect,
  onToggleFavorite,
  onClose,
}: CameraLibrarySheetProps) {
  if (!isOpen) return null;

  const activeSim = getCameraSimulationById(activeSimulationId);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/68 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Galeria de Câmeras Simuladas"
        className="w-full sm:max-w-4xl max-h-[84dvh] rounded-t-3xl sm:rounded-3xl glass-strong flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mt-2.5" />

        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#F0F1F3]">Câmeras Simuladas</h2>
            <p className="text-xs text-[#C4C8CE] truncate">
              Em uso: <span className="text-[#F0F1F3] font-medium">{activeSim.name}</span>
              <span aria-hidden="true"> · </span>
              <span className="text-[#858B94]">Toque para comparar ao vivo</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar galeria de câmeras"
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto vibe-scroll p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {CAMERA_SIMULATIONS.map((sim) => (
            <SimulatedCameraCard
              key={sim.id}
              simulation={sim}
              selected={sim.id === activeSimulationId}
              isFavorite={favoriteCameraIds.includes(sim.id)}
              onSelect={onSelect}
              onToggleFavorite={onToggleFavorite}
              aspectClass="aspect-[3/3.45]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
