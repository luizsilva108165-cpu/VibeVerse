import React from 'react';
import { X, ScanFace } from 'lucide-react';

interface NewFaceDetectedPopupProps {
  visible: boolean;
  onCalibrate: () => void;
  onDismiss: () => void;
}

/**
 * Compact, dismissible second-person detection popup positioned cleanly above
 * the camera shutter bar so it never blocks the central capture button.
 */
export const NewFaceDetectedPopup: React.FC<NewFaceDetectedPopupProps> = ({
  visible,
  onCalibrate,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      className="mx-3 mb-2 rounded-2xl bg-[#0D1016]/88 backdrop-blur-xl border border-white/15 shadow-xl px-3.5 py-2.5 flex items-start gap-2.5 text-[#F0F1F3] animate-in fade-in slide-in-from-bottom-2 duration-200"
      role="status"
      aria-live="polite"
    >
      <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
        <ScanFace className="w-4 h-4 text-[#F5D08A]" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold leading-tight">Novo rosto detectado</p>
        <p className="text-[11px] text-[#B7BDC7] leading-snug mt-0.5">
          Parece que outra pessoa está utilizando a câmera. Deseja realizar uma calibração facial para melhorar seus efeitos?
        </p>
        <button
          type="button"
          onClick={onCalibrate}
          className="mt-2 px-3 py-1 rounded-full bg-[#F0F1F3] text-[#08090B] text-[11px] font-semibold hover:bg-white transition-colors"
        >
          Calibrar meu rosto
        </button>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar aviso"
        className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center text-[#9AA0A9] hover:text-white shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
