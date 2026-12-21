import { ShieldCheck, Sparkles, X, Lock } from 'lucide-react';

interface CloudPrivacyConsentModalProps {
  open: boolean;
  onAllowCloud: () => void;
  onUseLocalOnly?: () => void;
  onCancel: () => void;
}

export function CloudPrivacyConsentModal({
  open,
  onAllowCloud,
  onUseLocalOnly,
  onCancel,
}: CloudPrivacyConsentModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/78 backdrop-blur-xl flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-privacy-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-[#111317] border border-white/15 p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-[#F0F1F3]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 id="ai-privacy-title" className="text-base font-semibold text-[#F0F1F3]">
                Privacidade da IA em Nuvem
              </h2>
              <p className="text-[11px] text-[#858B94]">Consentimento explícito necessário</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar"
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-[13px] text-[#C4C8CE] leading-relaxed">
          <p>
            Ao continuar, apenas a foto selecionada será enviada ao serviço seguro{' '}
            <strong className="text-[#F0F1F3]">Google Gemini</strong> para análise e melhoria de
            qualidade.
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2 text-xs">
            <p className="flex items-center gap-2 text-[#E6E8EC]">
              <Lock className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span>Sua foto original permanece salva localmente e nunca é sobrescrita.</span>
            </p>
            <p className="flex items-center gap-2 text-[#E6E8EC]">
              <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#F0F1F3]" />
              <span>O VibeVerse nunca envia fotos automaticamente sem a sua ação.</span>
            </p>
          </div>
          <p className="text-[11px] text-[#858B94]">
            Nenhuma credencial fica no aplicativo; o envio ocorre exclusivamente pelo servidor do
            VibeVerse sem armazenamento permanente das suas fotos.
          </p>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            onClick={onAllowCloud}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#F0F1F3] text-[#08090B] text-sm font-semibold hover:bg-white active:scale-[0.99] transition-all"
          >
            Permitir e continuar com Gemini
          </button>
          {onUseLocalOnly && (
            <button
              type="button"
              onClick={onUseLocalOnly}
              className="w-full min-h-[44px] px-4 rounded-xl glass-button text-sm font-medium"
            >
              Melhorar apenas localmente (sem nuvem)
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="w-full min-h-[40px] px-4 rounded-xl text-xs text-[#858B94] hover:text-[#F0F1F3] transition-colors"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
