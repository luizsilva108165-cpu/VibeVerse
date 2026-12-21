import React from 'react';
import { ShieldCheck, Sparkles, Camera } from 'lucide-react';

interface WelcomeOnboardingModalProps {
  isOpen: boolean;
  onStartCalibration: () => void;
  onSkip: () => void;
}

export const WelcomeOnboardingModal: React.FC<WelcomeOnboardingModalProps> = ({
  isOpen,
  onStartCalibration,
  onSkip,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-5 bg-black/70 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Bem-vindo ao VibeVerse!"
    >
      <div className="w-full max-w-[400px] rounded-[28px] bg-[#0D1016]/95 border border-white/15 shadow-2xl p-6 text-[#F0F1F3]">
        <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mb-4">
          <Sparkles className="w-6 h-6 text-[#F5D08A]" />
        </div>

        <h1 className="text-xl font-semibold tracking-tight leading-snug">
          Bem-vindo ao VibeVerse!
        </h1>
        <p className="text-sm text-[#B7BDC7] mt-2 leading-relaxed">
          Prepare sua experiência com efeitos que se ajustam melhor ao seu rosto.
        </p>

        <div className="mt-5 space-y-2.5 text-xs text-[#C8CDD6]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              100% local e privado: nenhuma foto, vídeo ou dado facial é enviado para a nuvem.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <Camera className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
            <span>
              Apenas proporções geométricas criptografadas ficam salvas no aparelho para ajustar óculos, coroas e maquiagem.
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onStartCalibration}
            className="w-full py-3 rounded-2xl bg-[#F0F1F3] text-[#08090B] font-semibold text-sm hover:bg-white transition-colors active:scale-[0.98]"
          >
            Começar calibração
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="w-full py-2.5 rounded-2xl bg-white/[0.06] text-[#B7BDC7] font-medium text-sm hover:bg-white/12 hover:text-white transition-colors"
          >
            Agora não
          </button>
        </div>

        <p className="mt-4 text-[10px] text-[#787F8A] text-center leading-normal">
          O mapeamento é opcional e não substitui autenticação biométrica nem bloqueia o uso da câmera.
        </p>
      </div>
    </div>
  );
};
