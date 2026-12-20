import { useState } from 'react';
import { Check, Camera, X, Lock } from 'lucide-react';
import type { VibePack, VibePackCategoryId } from '../types';
import { VIBE_PACKS, VIBE_PACK_CATEGORIES } from '../data/vibePacks';
import { getFilterById } from '../data/filters';
import { getCameraSimulationById } from '../data/cameraSimulations';
import { getEffectById } from '../data/effects';
import { buildPreviewFilterCss } from '../services/filterEngine';
import { ProgressiveFrost } from './ProgressiveFrost';

interface VibePacksViewProps {
  activePackIds: string[];
  onTogglePack: (packId: string) => void;
  onApplyPackToCamera: (pack: VibePack) => void;
}

export function VibePacksView({
  activePackIds,
  onTogglePack,
  onApplyPackToCamera,
}: VibePacksViewProps) {
  const [category, setCategory] = useState<VibePackCategoryId>('all');
  const [selectedPack, setSelectedPack] = useState<VibePack | null>(null);

  const visiblePacks =
    category === 'all' ? VIBE_PACKS : VIBE_PACKS.filter((p) => p.categoryId === category);

  return (
    <div className="space-y-6">
      {/* Category Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {VIBE_PACK_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
              category === cat.id ? 'glass-button-active' : 'glass-button'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Pack Grid */}
      {visiblePacks.length === 0 ? (
        <p className="text-sm text-[#858B94] py-12 text-center">
          Nenhum pack disponível nesta categoria ainda.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {visiblePacks.map((pack) => {
            const installed = activePackIds.includes(pack.id);
            const isPremium = pack.entitlement === 'premium';
            const defaultFilter = getFilterById(pack.defaultFilterId);

            return (
              <article
                key={pack.id}
                className="rounded-3xl glass-card overflow-hidden flex flex-col justify-between group"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPack(pack)}
                  className="text-left block w-full"
                >
                  <div className="relative h-44 bg-[#111317] overflow-hidden">
                    <img
                      src={pack.coverImage}
                      alt={pack.name}
                      referrerPolicy="no-referrer"
                      style={{ filter: buildPreviewFilterCss(defaultFilter, 100) }}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <ProgressiveFrost heightClass="h-[54%]" />
                    <div className="absolute bottom-3 left-4 right-4 vv-frost-text">
                      <p className="text-[11px] text-[#E4E7EC]">
                        {installed ? 'Instalado' : isPremium ? 'Premium' : 'Grátis'}
                        <span aria-hidden="true"> · </span>
                        {pack.includedFilters.length} filtros
                        <span aria-hidden="true"> · </span>
                        {pack.includedCameras.length} câmera(s)
                      </p>
                      <h3 className="text-base font-semibold text-[#F5F6F8] mt-0.5">
                        {pack.name}
                      </h3>
                    </div>
                  </div>
                  <div className="px-4 pt-3.5 pb-2 space-y-2">
                    <p className="text-xs text-[#C4C8CE] leading-relaxed line-clamp-2">
                      {pack.description}
                    </p>
                    <p className="text-[11px] text-[#858B94] truncate">
                      {pack.highlights.join(' · ')}
                    </p>
                  </div>
                </button>

                <div className="px-4 pb-4 pt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (isPremium && !installed) {
                        setSelectedPack(pack);
                        return;
                      }
                      onTogglePack(pack.id);
                    }}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                      installed ? 'glass-button' : 'glass-button-active'
                    }`}
                  >
                    {installed ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Ativo</span>
                      </>
                    ) : isPremium ? (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Ver detalhes</span>
                      </>
                    ) : (
                      <span>Ativar pack</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyPackToCamera(pack)}
                    aria-label={`Usar ${pack.name} na Câmera`}
                    className="px-3 py-2.5 rounded-xl glass-button inline-flex items-center justify-center"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pack Detail Modal */}
      {selectedPack && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => setSelectedPack(null)}
        >
          <div
            className="w-full max-w-2xl glass-strong rounded-3xl overflow-hidden max-h-[88dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-52 bg-[#111317] shrink-0">
              <img
                src={selectedPack.coverImage}
                alt={selectedPack.name}
                referrerPolicy="no-referrer"
                style={{ filter: buildPreviewFilterCss(getFilterById(selectedPack.defaultFilterId), 100) }}
                className="w-full h-full object-cover"
              />
              <ProgressiveFrost heightClass="h-[54%]" />
              <button
                type="button"
                onClick={() => setSelectedPack(null)}
                aria-label="Fechar detalhes do pack"
                className="absolute top-4 right-4 w-9 h-9 rounded-xl glass-button flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-4 left-5 right-5 vv-frost-text">
                <p className="text-xs text-[#E4E7EC]">
                  {selectedPack.entitlement === 'premium' ? 'Pack Premium (integração futura de assinatura)' : 'Pack Gratuito'}
                </p>
                <h2 className="text-2xl font-semibold text-[#F5F6F8] mt-0.5">
                  {selectedPack.name}
                </h2>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-5 overflow-y-auto vibe-scroll">
              <p className="text-sm text-[#C4C8CE] leading-relaxed">{selectedPack.description}</p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="glass-panel rounded-2xl p-3.5 space-y-1.5">
                  <span className="text-[#858B94] block">Câmeras incluídas</span>
                  {selectedPack.includedCameras.map((cid) => (
                    <span key={cid} className="block text-[#F0F1F3] font-medium">
                      {getCameraSimulationById(cid).name}
                    </span>
                  ))}
                </div>
                <div className="glass-panel rounded-2xl p-3.5 space-y-1.5">
                  <span className="text-[#858B94] block">Filtros incluídos</span>
                  {selectedPack.includedFilters.map((fid) => (
                    <span key={fid} className="block text-[#F0F1F3] font-medium">
                      {getFilterById(fid).name}
                    </span>
                  ))}
                </div>
                <div className="glass-panel rounded-2xl p-3.5 space-y-1.5">
                  <span className="text-[#858B94] block">Efeitos incluídos</span>
                  {selectedPack.includedEffects.map((eid) => (
                    <span key={eid} className="block text-[#F0F1F3] font-medium">
                      {getEffectById(eid).name}
                    </span>
                  ))}
                </div>
              </div>

              {selectedPack.entitlement === 'premium' && !activePackIds.includes(selectedPack.id) && (
                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  Nenhum pagamento é processado nesta versão. Você pode experimentar os filtros compatíveis diretamente na câmera ou preparar este pack para ativação futura.
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onTogglePack(selectedPack.id);
                    setSelectedPack(null);
                  }}
                  className="flex-1 py-3 rounded-xl glass-button text-sm font-medium"
                >
                  {activePackIds.includes(selectedPack.id)
                    ? 'Desativar pack'
                    : selectedPack.entitlement === 'premium'
                      ? 'Ativar prévia local'
                      : 'Ativar pack'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyPackToCamera(selectedPack);
                    setSelectedPack(null);
                  }}
                  className="flex-1 py-3 rounded-xl glass-button-active text-sm font-medium inline-flex items-center justify-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  <span>Usar na Câmera</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
