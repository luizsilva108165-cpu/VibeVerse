import React, { useMemo, useState } from 'react';
import { X, Search, Heart, Clock, Check } from 'lucide-react';
import {
  UNIFIED_EFFECT_CATEGORIES,
  UNIFIED_EFFECT_CATALOG,
} from '../../services/effects/EffectCatalog';
import {
  filterUnifiedEffects,
  loadFavoriteEffectIds,
  loadRecentEffectIds,
  toggleFavoriteEffectId,
} from '../../services/effects/EffectRegistry';
import type {
  UnifiedEffectCategoryId,
  UnifiedEffectItem,
} from '../../services/effects/EffectTypes';
import { EffectThumbnailBadge } from './EffectThumbnailBadge';

interface EffectsLibraryDrawerProps {
  isOpen: boolean;
  activeEffectId: string;
  onSelectEffect: (item: UnifiedEffectItem) => void;
  onClose: () => void;
  onOpenCalibration?: () => void;
}

export const EffectsLibraryDrawer: React.FC<EffectsLibraryDrawerProps> = ({
  isOpen,
  activeEffectId,
  onSelectEffect,
  onClose,
  onOpenCalibration,
}) => {
  const [category, setCategory] = useState<UnifiedEffectCategoryId>('featured');
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => loadFavoriteEffectIds());
  const [recents] = useState<string[]>(() => loadRecentEffectIds());

  const items = useMemo(
    () =>
      filterUnifiedEffects({
        category,
        query,
        favoriteIds: favorites,
        recentIds: recents,
        items: UNIFIED_EFFECT_CATALOG,
      }),
    [category, query, favorites, recents]
  );

  if (!isOpen) return null;

  const handleToggleFav = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setFavorites(toggleFavoriteEffectId(id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Biblioteca de Efeitos VibeVerse"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] max-h-[82vh] flex flex-col rounded-t-[28px] bg-[#0B0D11]/92 backdrop-blur-2xl border-t border-x border-white/18 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/10">
          <div>
            <h2 className="text-base font-semibold text-[#F0F1F3]">
              Efeitos & Lentes ({UNIFIED_EFFECT_CATALOG.length - 1})
            </h2>
            <p className="text-[11px] text-[#9AA0A9]">
              Toque em qualquer efeito para voltar à câmera com ele pronto para captura
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenCalibration && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCalibration();
                }}
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-medium text-[#F0F1F3] border border-white/12 transition-colors whitespace-nowrap"
              >
                Calibrar rosto
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar biblioteca de efeitos"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-[#F0F1F3] transition-colors"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Search input */}
        <div className="px-4 pt-3 pb-2">
          <div className="flex items-center gap-2 rounded-xl bg-white/[0.07] border border-white/12 px-3 py-2">
            <Search className="w-4 h-4 text-[#9AA0A9] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar filtro, lente AR, VHS, Neon..."
              className="w-full bg-transparent text-sm text-[#F0F1F3] placeholder:text-[#787F8A] outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[#9AA0A9] hover:text-white text-xs"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Category tabs */}
        <div className="flex items-center gap-1.5 px-4 pb-3 overflow-x-auto vibe-scroll">
          {UNIFIED_EFFECT_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all shrink-0 flex items-center gap-1 ${
                  active
                    ? 'bg-[#F0F1F3] text-[#08090B]'
                    : 'bg-white/[0.07] text-[#C4C8CE] hover:bg-white/15'
                }`}
              >
                {cat.id === 'favorites' && <Heart className="w-3 h-3" />}
                {cat.id === 'recent' && <Clock className="w-3 h-3" />}
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Grid of effects */}
        <div className="flex-1 overflow-y-auto px-4 pb-6 vibe-scroll">
          {items.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#9AA0A9]">
              {category === 'favorites'
                ? 'Nenhum favorito salvo ainda. Toque no coração de um efeito para salvar.'
                : category === 'recent'
                  ? 'Nenhum efeito usado recentemente.'
                  : 'Nenhum efeito encontrado para essa busca.'}
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {items.map((item) => {
                const isSelected = item.id === activeEffectId;
                const isFav = favorites.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectEffect(item);
                      onClose();
                    }}
                    className={`group relative flex flex-col items-center gap-2 p-2.5 rounded-2xl border transition-all text-center active:scale-95 ${
                      isSelected
                        ? 'bg-white/15 border-[#F0F1F3]/80 shadow-lg'
                        : 'bg-white/[0.05] border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {item.kind !== 'none' && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar efeito'}
                        onClick={(e) => handleToggleFav(e, item.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleToggleFav(e as unknown as React.MouseEvent, item.id);
                          }
                        }}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/45 flex items-center justify-center z-10 hover:bg-black/70"
                      >
                        <Heart
                          className={`w-3 h-3 ${
                            isFav ? 'fill-rose-400 text-rose-400' : 'text-white/70'
                          }`}
                        />
                      </span>
                    )}

                    <div className="relative w-14 h-14 rounded-full p-[2px] border border-white/30">
                      <EffectThumbnailBadge item={item} size="grid" />
                      {isSelected && (
                        <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#F0F1F3] text-[#08090B] flex items-center justify-center shadow">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </div>

                    <div className="w-full">
                      <p className="text-[11px] font-medium text-[#F0F1F3] leading-tight truncate">
                        {item.name}
                      </p>
                      <p className="text-[9px] text-[#8D949F] mt-0.5 truncate uppercase tracking-wide">
                        {item.kind === 'none'
                          ? 'Original'
                          : item.threeDModelId
                            ? '3D PBR'
                            : item.kind === 'lens'
                              ? item.styleMode === 'realistic-ar'
                                ? 'Beleza AR'
                                : 'Estilizado'
                              : item.kind === 'video-fx'
                                ? 'FX'
                                : 'Filtro'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
