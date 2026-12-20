import { useMemo, useState } from 'react';
import { X, Search, Heart, RotateCcw, Sparkles, Lock } from 'lucide-react';
import type { CameraMode, FilterPreset } from '../../types';
import type { ARCategoryId, ARLens } from '../../types/ar';
import { AR_CATEGORIES, AR_LENSES } from '../../data/arLenses';
import { FILTER_PRESETS } from '../../data/filters';
import { EFFECT_ITEMS } from '../../data/effects';
import { isLensCompatibleWithMode } from '../../data/captureModes';
import { buildPreviewFilterCss } from '../../services/filterEngine';
import type { RecentEffectRef } from '../../services/vibePacksService';

interface RetractableEffectsPanelProps {
  isOpen: boolean;
  cameraMode: CameraMode;
  isRecording: boolean;
  activeFilterId: string;
  activeLensId: string;
  activeEffectId: string;
  favoriteLensIds: string[];
  recentEffects: RecentEffectRef[];
  onClose: () => void;
  onSelectFilter: (id: string) => void;
  onSelectLens: (lens: ARLens) => void;
  onSelectEffect: (id: string) => void;
  onToggleFavoriteLens: (id: string) => void;
  onResetOriginal: () => void;
  onOpenBeauty: () => void;
}

type PanelSection = 'ar' | 'filters' | 'optical' | 'favorites' | 'recent';

/**
 * Retractable glassmorphism Effects Panel (Prompt 03.2).
 * Completely independent overlay: never shifts fixed camera controls or viewfinder.
 * Selecting any filter, lens, or optical effect activates it and AUTOMATICALLY closes
 * the panel while leaving the selected effect active on the live preview.
 */
export function RetractableEffectsPanel({
  isOpen,
  cameraMode,
  isRecording,
  activeFilterId,
  activeLensId,
  activeEffectId,
  favoriteLensIds,
  recentEffects,
  onClose,
  onSelectFilter,
  onSelectLens,
  onSelectEffect,
  onToggleFavoriteLens,
  onResetOriginal,
  onOpenBeauty,
}: RetractableEffectsPanelProps) {
  const [section, setSection] = useState<PanelSection>('ar');
  const [arCategory, setArCategory] = useState<ARCategoryId>('recommended');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const liveFilters = useMemo(
    () =>
      FILTER_PRESETS.filter(
        (f) => f.status !== 'prepared' && f.id !== 'original' && (!q || f.name.toLowerCase().includes(q) || f.mood.toLowerCase().includes(q))
      ),
    [q]
  );

  const liveOptical = useMemo(
    () =>
      EFFECT_ITEMS.filter(
        (e) => e.status === 'live' && e.id !== 'effect-none' && (!q || e.name.toLowerCase().includes(q))
      ),
    [q]
  );

  const visibleLenses = useMemo(() => {
    const base = AR_LENSES.filter((l) => l.id !== 'ar-none');
    if (q) {
      return base.filter((l) => l.name.toLowerCase().includes(q) || l.description.toLowerCase().includes(q));
    }
    if (arCategory === 'recommended') return base.filter((l) => l.recommended);
    return base.filter((l) => l.category === arCategory);
  }, [arCategory, q]);

  const favoriteLenses = useMemo(
    () => AR_LENSES.filter((l) => favoriteLensIds.includes(l.id)),
    [favoriteLensIds]
  );

  const resolvedRecents = useMemo(() => {
    return recentEffects
      .map((ref) => {
        if (ref.kind === 'filter') {
          const f = FILTER_PRESETS.find((x) => x.id === ref.id);
          return f ? { kind: 'filter' as const, id: f.id, label: f.name, img: f.previewImage, filterCss: buildPreviewFilterCss(f, 100) } : null;
        }
        if (ref.kind === 'lens') {
          const l = AR_LENSES.find((x) => x.id === ref.id);
          return l ? { kind: 'lens' as const, id: l.id, label: l.name, img: l.thumbnailImage, lens: l } : null;
        }
        const e = EFFECT_ITEMS.find((x) => x.id === ref.id);
        return e ? { kind: 'effect' as const, id: e.id, label: e.name, img: e.previewImage } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [recentEffects]);

  if (!isOpen) return null;

  const hasAnyActive =
    activeFilterId !== 'original' ||
    activeLensId !== 'ar-none' ||
    activeEffectId !== 'effect-none';

  const pickFilter = (preset: FilterPreset) => {
    onSelectFilter(preset.id);
    onClose();
  };

  const pickLens = (lens: ARLens) => {
    if (lens.availability === 'external-sdk') return;
    if (isRecording && lens.warpMode !== 'none') return;
    if (!isLensCompatibleWithMode(lens, cameraMode)) return;
    onSelectLens(lens);
    onClose();
  };

  const pickEffect = (id: string) => {
    onSelectEffect(id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/48 backdrop-blur-[2px] sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Painel de efeitos e filtros"
        className="w-full sm:max-w-xl max-h-[74dvh] sm:max-h-[78dvh] rounded-t-3xl sm:rounded-3xl glass-strong flex flex-col overflow-hidden animate-view-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle + Header */}
        <div className="px-4 pt-2.5 pb-3 border-b border-white/10 space-y-2.5 shrink-0">
          <div className="sm:hidden w-10 h-1 rounded-full bg-white/25 mx-auto" />
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#F0F1F3]">
              Efeitos, Lentes e Filtros
            </h2>
            <div className="flex items-center gap-1.5">
              {hasAnyActive && (
                <button
                  type="button"
                  onClick={() => {
                    onResetOriginal();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-button text-[11px] font-medium"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Original</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenBeauty}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-button text-[11px] font-medium"
              >
                <Sparkles className="w-3 h-3" />
                <span>Beleza</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar painel de efeitos"
                className="w-8 h-8 rounded-lg glass-button flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#858B94] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar lentes, filtros ou efeitos…"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/40 border border-white/12 text-xs text-[#F0F1F3] placeholder:text-[#858B94] focus:outline-none focus:border-white/30"
            />
          </div>

          {/* Top Section Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {([
              { id: 'ar', label: 'Lentes AR' },
              { id: 'filters', label: 'Filtros' },
              { id: 'optical', label: 'Ópticos' },
              { id: 'favorites', label: 'Favoritos' },
              { id: 'recent', label: 'Recentes' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-all ${
                  section === tab.id ? 'bg-[#F0F1F3] text-[#08090B]' : 'text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Subcategories for AR Lenses */}
          {section === 'ar' && !q && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
              {AR_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setArCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    arCategory === cat.id
                      ? 'bg-white/20 text-[#F0F1F3]'
                      : 'text-[#858B94] hover:text-[#F0F1F3]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Content (Internal scroll only — Camera never scrolls) */}
        <div className="flex-1 overflow-y-auto vibe-scroll p-4 space-y-4">
          {section === 'ar' && (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onSelectLens(AR_LENSES[0]);
                  onClose();
                }}
                className="text-left"
              >
                <div
                  className={`aspect-square rounded-2xl border flex items-center justify-center text-xs font-medium transition-all ${
                    activeLensId === 'ar-none'
                      ? 'border-[#F0F1F3] bg-white/15 text-[#F0F1F3]'
                      : 'border-white/12 bg-white/[0.04] text-[#C4C8CE]'
                  }`}
                >
                  Sem lente
                </div>
                <span className="block mt-1 text-[11px] text-[#C4C8CE] truncate">Original</span>
              </button>

              {visibleLenses.map((lens) => {
                const selected = activeLensId === lens.id;
                const fav = favoriteLensIds.includes(lens.id);
                const compatible = lens.availability === 'live' && isLensCompatibleWithMode(lens, cameraMode);
                const blockedRec = isRecording && lens.warpMode !== 'none';
                const disabled = !compatible || blockedRec;
                return (
                  <div key={lens.id} className="relative group">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => pickLens(lens)}
                      className={`w-full text-left ${disabled ? 'opacity-45 cursor-not-allowed' : ''}`}
                    >
                      <div
                        className={`aspect-square rounded-2xl overflow-hidden border relative transition-all ${
                          selected
                            ? 'border-[#F0F1F3] ring-2 ring-white/40'
                            : 'border-white/12 hover:border-white/32'
                        }`}
                      >
                        <img
                          src={lens.thumbnailImage}
                          alt={lens.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {disabled && (
                          <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                            <Lock className="w-4 h-4 text-[#F0F1F3]" />
                          </div>
                        )}
                      </div>
                      <span
                        className={`block mt-1 text-[11px] truncate ${
                          selected ? 'text-[#F0F1F3] font-medium' : 'text-[#858B94]'
                        }`}
                      >
                        {lens.name}
                      </span>
                    </button>
                    {lens.availability === 'live' && (
                      <button
                        type="button"
                        aria-label={fav ? 'Remover favorito' : 'Favoritar lente'}
                        onClick={() => onToggleFavoriteLens(lens.id)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/55 backdrop-blur-md flex items-center justify-center text-[#F0F1F3]"
                      >
                        <Heart className={`w-3 h-3 ${fav ? 'fill-[#F0F1F3]' : ''}`} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {section === 'filters' && (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onSelectFilter('original');
                  onClose();
                }}
                className="text-left"
              >
                <div
                  className={`aspect-[3/4] rounded-2xl border flex items-center justify-center text-xs font-medium ${
                    activeFilterId === 'original'
                      ? 'border-[#F0F1F3] bg-white/15 text-[#F0F1F3]'
                      : 'border-white/12 bg-white/[0.04] text-[#C4C8CE]'
                  }`}
                >
                  Original
                </div>
                <span className="block mt-1 text-[11px] text-[#C4C8CE] truncate">Sem filtro</span>
              </button>

              {liveFilters.map((preset) => {
                const selected = activeFilterId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => pickFilter(preset)}
                    className="text-left"
                  >
                    <div
                      className={`aspect-[3/4] rounded-2xl overflow-hidden border transition-all ${
                        selected
                          ? 'border-[#F0F1F3] ring-2 ring-white/40'
                          : 'border-white/12 hover:border-white/32'
                      }`}
                    >
                      <img
                        src={preset.previewImage}
                        alt={preset.name}
                        referrerPolicy="no-referrer"
                        style={{ filter: buildPreviewFilterCss(preset, 100) }}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span
                      className={`block mt-1 text-[11px] truncate ${
                        selected ? 'text-[#F0F1F3] font-medium' : 'text-[#858B94]'
                      }`}
                    >
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {section === 'optical' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => pickEffect('effect-none')}
                className={`p-3 rounded-2xl border text-left ${
                  activeEffectId === 'effect-none'
                    ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                    : 'bg-white/[0.05] text-[#C4C8CE] border-white/12'
                }`}
              >
                <span className="block text-xs font-medium">Sem efeito óptico</span>
                <span className="block text-[10px] opacity-70 mt-0.5">Imagem limpa</span>
              </button>
              {liveOptical.map((eff) => {
                const selected = activeEffectId === eff.id;
                return (
                  <button
                    key={eff.id}
                    type="button"
                    onClick={() => pickEffect(eff.id)}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      selected
                        ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                        : 'bg-white/[0.05] text-[#F0F1F3] border-white/12 hover:bg-white/[0.1]'
                    }`}
                  >
                    <span className="block text-xs font-medium">{eff.name}</span>
                    <span
                      className={`block text-[10px] mt-0.5 line-clamp-2 ${
                        selected ? 'text-[#292D33]' : 'text-[#858B94]'
                      }`}
                    >
                      {eff.description}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {section === 'favorites' && (
            favoriteLenses.length === 0 ? (
              <p className="text-xs text-[#858B94] text-center py-8">
                Toque no coração de uma lente AR para salvá-la nos favoritos.
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {favoriteLenses.map((lens) => (
                  <button
                    key={lens.id}
                    type="button"
                    onClick={() => pickLens(lens)}
                    className="text-left"
                  >
                    <div
                      className={`aspect-square rounded-2xl overflow-hidden border ${
                        activeLensId === lens.id ? 'border-[#F0F1F3] ring-2 ring-white/40' : 'border-white/12'
                      }`}
                    >
                      <img
                        src={lens.thumbnailImage}
                        alt={lens.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="block mt-1 text-[11px] text-[#C4C8CE] truncate">{lens.name}</span>
                  </button>
                ))}
              </div>
            )
          )}

          {section === 'recent' && (
            resolvedRecents.length === 0 ? (
              <p className="text-xs text-[#858B94] text-center py-8">
                Os filtros, lentes e efeitos que você usar aparecerão aqui.
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {resolvedRecents.map((item) => (
                  <button
                    key={`${item.kind}_${item.id}`}
                    type="button"
                    onClick={() => {
                      if (item.kind === 'filter') {
                        onSelectFilter(item.id);
                        onClose();
                      } else if (item.kind === 'lens' && item.lens) {
                        pickLens(item.lens);
                      } else {
                        pickEffect(item.id);
                      }
                    }}
                    className="text-left"
                  >
                    <div className="aspect-square rounded-2xl overflow-hidden border border-white/12 hover:border-white/32">
                      <img
                        src={item.img}
                        alt={item.label}
                        referrerPolicy="no-referrer"
                        style={item.filterCss ? { filter: item.filterCss } : undefined}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="block mt-1 text-[11px] text-[#C4C8CE] truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
