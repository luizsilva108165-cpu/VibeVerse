import { useState, useMemo } from 'react';
import { X, Heart, Search, Lock, Check, Sparkles } from 'lucide-react';
import type { ARCategoryId, ARLens } from '../../types/ar';
import { AR_CATEGORIES, AR_LENSES } from '../../data/arLenses';
import { PhotoCard } from '../PhotoCard';
import { ProgressiveFrost } from '../ProgressiveFrost';

interface LensExplorerSheetProps {
  open: boolean;
  activeLensId: string;
  favoriteLensIds: string[];
  onClose: () => void;
  onSelectLens: (lens: ARLens) => void;
  onToggleFavorite: (lensId: string) => void;
}

export function LensExplorerSheet({
  open,
  activeLensId,
  favoriteLensIds,
  onClose,
  onSelectLens,
  onToggleFavorite,
}: LensExplorerSheetProps) {
  const [category, setCategory] = useState<ARCategoryId>('recommended');
  const [query, setQuery] = useState('');

  const filteredLenses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return AR_LENSES.filter((lens) => {
      if (lens.id === 'ar-none') return false;
      if (q) {
        return (
          lens.name.toLowerCase().includes(q) ||
          lens.description.toLowerCase().includes(q)
        );
      }
      if (category === 'recommended') return Boolean(lens.recommended);
      return lens.category === category;
    });
  }, [category, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/78 backdrop-blur-xl flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl h-[86dvh] sm:h-[82vh] glass-strong rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle mobile */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto mt-2.5" />

        {/* Header */}
        <div className="px-5 pt-4 pb-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#F0F1F3] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#C4C8CE]" />
              <span>Explorador de Lentes AR</span>
            </h2>
            <p className="text-xs text-[#858B94] mt-0.5">
              Rastreamento facial local em tempo real (MediaPipe)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onSelectLens(AR_LENSES[0]);
                onClose();
              }}
              className="px-3 py-1.5 rounded-xl glass-button text-xs font-medium whitespace-nowrap"
            >
              Original
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar explorador"
              className="w-9 h-9 rounded-xl glass-button flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="px-5 pt-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#858B94] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar lentes (cachorrinho, olhos, óculos, brilho…)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/40 border border-white/12 text-xs text-[#F0F1F3] placeholder:text-[#858B94]"
            />
          </div>
        </div>

        {/* Category Tabs */}
        {!query && (
          <div className="px-5 pt-3 flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {AR_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                  category === cat.id ? 'glass-button-active' : 'glass-button'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Lens Grid */}
        <div className="flex-1 overflow-y-auto vibe-scroll p-5">
          {filteredLenses.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#858B94]">
              Nenhuma lente encontrada para “{query}”.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {filteredLenses.map((lens) => {
                const selected = lens.id === activeLensId;
                const isFav = favoriteLensIds.includes(lens.id);
                const disabled = lens.availability === 'external-sdk';

                return (
                  <div key={lens.id} className="group flex flex-col">
                    <div
                      className={`relative rounded-2xl overflow-hidden border transition-all ${
                        selected
                          ? 'border-[#F0F1F3] ring-1 ring-white/45'
                          : 'border-white/12 hover:border-white/30'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          onSelectLens(lens);
                          onClose();
                        }}
                        className="w-full text-left disabled:cursor-not-allowed"
                      >
                        <PhotoCard
                          src={lens.thumbnailImage}
                          alt={lens.name}
                          filterCss={disabled ? 'grayscale(0.75) brightness(0.6)' : 'brightness(0.92)'}
                          aspectClass="aspect-[3/4]"
                        />
                        <ProgressiveFrost heightClass="h-[46%]" />
                        <div className="absolute bottom-2.5 left-2.5 right-2.5 vv-frost-text">
                          <p className="text-xs font-semibold text-[#F5F6F8] truncate">
                            {lens.name}
                          </p>
                          <p className="text-[10px] text-[#E4E7EC] truncate">
                            {disabled
                              ? 'Requer SDK'
                              : lens.triggers.length > 0
                                ? 'Interativa'
                                : lens.warpMode !== 'none'
                                  ? 'Distorção'
                                  : 'AR ao vivo'}
                          </p>
                        </div>
                      </button>

                      {/* Favorite / Status corner */}
                      <button
                        type="button"
                        aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar lente'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(lens.id);
                        }}
                        className="absolute top-2 right-2 w-7 h-7 rounded-full glass-subtle flex items-center justify-center"
                      >
                        {disabled ? (
                          <Lock className="w-3.5 h-3.5 text-[#C4C8CE]" />
                        ) : selected ? (
                          <Check className="w-3.5 h-3.5 text-[#F0F1F3]" />
                        ) : (
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              isFav ? 'text-[#F0F1F3] fill-[#F0F1F3]' : 'text-[#C4C8CE]'
                            }`}
                          />
                        )}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[10px] text-[#858B94] line-clamp-2 px-0.5 leading-snug">
                      {disabled ? lens.availabilityNote : lens.description}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
