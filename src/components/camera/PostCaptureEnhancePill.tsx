import { Sparkles, Loader2, Check, AlertCircle, X } from 'lucide-react';
import type { PostCaptureEnhanceStatus } from '../../types/aiPhoto';

interface PostCaptureEnhancePillProps {
  status: PostCaptureEnhanceStatus;
  statusMessage?: string | null;
  onAccept: () => void;
  onDismiss: () => void;
  onCompare: () => void;
}

/**
 * Compact frosted-glass post-capture enhancement suggestion placed directly
 * above the camera zoom controls. Matches the visual language of LensSwitcherBar
 * without blocking the shutter button, zoom rail, or live preview.
 */
export function PostCaptureEnhancePill({
  status,
  statusMessage,
  onAccept,
  onDismiss,
  onCompare,
}: PostCaptureEnhancePillProps) {
  if (status === 'hidden' || status === 'dismissed') {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-post-capture-enhance={status}
      className="pointer-events-auto flex items-center gap-2 bg-[#08090B]/60 backdrop-blur-xl border border-white/16 px-2 py-1.5 rounded-full shadow-[0_8px_28px_rgba(0,0,0,0.45)] max-w-[92vw] transition-all"
    >
      {status === 'visible' && (
        <>
          <div className="flex items-center gap-1.5 pl-1.5 pr-0.5 text-[#F0F1F3]">
            <Sparkles className="w-3.5 h-3.5 text-[#F0F1F3] shrink-0" strokeWidth={2} />
            <span className="text-[12px] font-medium tracking-tight whitespace-nowrap">
              Melhorar qualidade?
            </span>
          </div>
          <button
            type="button"
            onClick={onAccept}
            className="min-h-[34px] px-3.5 rounded-full bg-[#F0F1F3] text-[#08090B] text-[12px] font-semibold hover:bg-white active:scale-95 transition-all whitespace-nowrap"
          >
            Sim
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dispensar sugestão"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/10 active:scale-95 transition-all shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      {status === 'processing' && (
        <div className="flex items-center gap-2 px-2 py-1 text-[#F0F1F3]">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span className="text-[12px] font-medium whitespace-nowrap">
            {statusMessage || 'Melhorando foto…'}
          </span>
        </div>
      )}

      {status === 'success' && (
        <>
          <div className="flex items-center gap-1.5 pl-1.5 text-[#F0F1F3]">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" strokeWidth={2.2} />
            <span className="text-[12px] font-medium whitespace-nowrap">
              {statusMessage || 'Foto melhorada salva'}
            </span>
          </div>
          <button
            type="button"
            onClick={onCompare}
            className="min-h-[34px] px-3 rounded-full bg-[#F0F1F3] text-[#08090B] text-[11px] font-semibold hover:bg-white active:scale-95 transition-all whitespace-nowrap"
          >
            Comparar
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      {(status === 'error' || status === 'unavailable') && (
        <>
          <div className="flex items-center gap-1.5 pl-1.5 pr-1 text-[#F0F1F3] max-w-[230px]">
            <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="text-[11px] font-medium truncate">
              {statusMessage ||
                (status === 'unavailable'
                  ? 'IA indisponível agora'
                  : 'Falha ao melhorar foto')}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar aviso"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
}
