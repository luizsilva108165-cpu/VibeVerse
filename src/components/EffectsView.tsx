import { useState, useMemo } from 'react';
import {
  Camera,
  Lock,
  Check,
  SlidersHorizontal,
  Heart,
  Search,
  ScanFace,
  Sparkles,
  Info,
} from 'lucide-react';
import type { EffectCategoryId, EffectItem } from '../types';
import type { ARCategoryId, ARLens } from '../types/ar';
import { EFFECT_CATEGORIES, EFFECT_ITEMS } from '../data/effects';
import { AR_CATEGORIES, AR_LENSES, getARLensById } from '../data/arLenses';
import { SNAP_CAMERA_KIT_INFO } from '../services/ar/arProvider';
import { PhotoCard } from './PhotoCard';
import { ProgressiveFrost } from './ProgressiveFrost';
import { CreateWithAIView } from './ai/CreateWithAIView';

interface EffectsViewProps {
  activeEffectId: string;
  activeLensId: string;
  favoriteLensIds: string[];
  onApplyToCamera: (effectId: string) => void;
  onApplyLensToCamera: (lensId: string) => void;
  onApplyAIEffectToCamera: (selection: {
    filterId: string | null;
    lensId: string | null;
    name: string;
  }) => void;
  onToggleFavoriteLens: (lensId: string) => void;
  onOpenInStudio: (effectId: string, sampleUrl: string) => void;
  onOpenLensInStudio: (lensId: string, sampleUrl: string) => void;
}

function getPreviewOverlayStyle(effect: EffectItem): React.CSSProperties | undefined {
  if (effect.status !== 'live') return undefined;
  switch (effect.renderKind) {
    case 'warm-leak':
      return {
        background:
          'radial-gradient(circle at 12% 35%, rgba(255,152,72,0.52), rgba(240,88,62,0.18) 45%, transparent 74%)',
        mixBlendMode: 'screen',
      };
    case 'silver-flare':
      return {
        background:
          'radial-gradient(circle at 84% 20%, rgba(232,236,242,0.5), rgba(170,176,186,0.18) 48%, transparent 76%)',
        mixBlendMode: 'screen',
      };
    case 'prism-refract':
    case 'shimmer-drift':
      return {
        background:
          'linear-gradient(128deg, rgba(180,215,240,0.28), transparent 52%, rgba(240,225,210,0.28))',
        mixBlendMode: 'screen',
      };
    case 'soft-bloom':
      return {
        background:
          'radial-gradient(circle at 50% 45%, rgba(255,250,244,0.28), transparent 68%)',
        mixBlendMode: 'screen',
      };
    case 'vignette-tunnel':
      return {
        background:
          'radial-gradient(circle at 50% 50%, transparent 32%, rgba(8,9,11,0.84) 100%)',
      };
    case 'chromatic-shift':
      return {
        boxShadow:
          'inset 5px 0 0 rgba(220,225,232,0.34), inset -5px 0 0 rgba(130,175,210,0.26)',
      };
    default:
      return undefined;
  }
}

export function EffectsView({
  activeEffectId,
  activeLensId,
  favoriteLensIds,
  onApplyToCamera,
  onApplyLensToCamera,
  onApplyAIEffectToCamera,
  onToggleFavoriteLens,
  onOpenInStudio,
  onOpenLensInStudio,
}: EffectsViewProps) {
  const [sectionMode, setSectionMode] = useState<'ar' | 'optical' | 'ai'>('ar');

  // AR state
  const [arCategory, setArCategory] = useState<ARCategoryId>('recommended');
  const [arQuery, setArQuery] = useState('');
  const [selectedLens, setSelectedLens] = useState<ARLens>(() => {
    const active = getARLensById(activeLensId);
    return active.id !== 'ar-none' ? active : AR_LENSES[1];
  });

  // Optical effects state
  const [selectedCategory, setSelectedCategory] = useState<EffectCategoryId | 'all'>('all');
  const [selectedEffect, setSelectedEffect] = useState<EffectItem>(
    EFFECT_ITEMS.find((e) => e.id === activeEffectId) || EFFECT_ITEMS[1]
  );

  const liveLensesCount = AR_LENSES.filter(
    (l) => l.id !== 'ar-none' && l.availability === 'live'
  ).length;
  const externalLensesCount = AR_LENSES.filter(
    (l) => l.availability === 'external-sdk'
  ).length;

  const filteredLenses = useMemo(() => {
    const q = arQuery.trim().toLowerCase();
    return AR_LENSES.filter((lens) => {
      if (lens.id === 'ar-none') return false;
      if (q) {
        return (
          lens.name.toLowerCase().includes(q) ||
          lens.description.toLowerCase().includes(q)
        );
      }
      if (arCategory === 'recommended') return Boolean(lens.recommended);
      return lens.category === arCategory;
    });
  }, [arCategory, arQuery]);

  const filteredOptical =
    selectedCategory === 'all'
      ? EFFECT_ITEMS.filter((e) => e.id !== 'effect-none')
      : EFFECT_ITEMS.filter((e) => e.categoryId === selectedCategory && e.id !== 'effect-none');

  const activeCategoryMeta =
    selectedCategory === 'all'
      ? null
      : EFFECT_CATEGORIES.find((c) => c.id === selectedCategory);

  const selectedLensFav = favoriteLensIds.includes(selectedLens.id);
  const selectedLensLocked = selectedLens.availability === 'external-sdk';

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F1F3]">
            Lentes AR & Efeitos
          </h1>
          <p className="text-sm text-[#C4C8CE] max-w-xl">
            Lentes faciais interativas com rastreamento MediaPipe local em tempo real, além de efeitos ópticos e de luz para câmera e Estúdio.
          </p>
        </div>

        <div className="flex items-center gap-1 glass-subtle p-1 rounded-xl shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSectionMode('ar')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
              sectionMode === 'ar'
                ? 'bg-[#F0F1F3] text-[#08090B]'
                : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
            }`}
          >
            <ScanFace className="w-3.5 h-3.5" />
            <span>Lentes AR ({liveLensesCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setSectionMode('optical')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
              sectionMode === 'optical'
                ? 'bg-[#F0F1F3] text-[#08090B]'
                : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ópticos</span>
          </button>
          <button
            type="button"
            onClick={() => setSectionMode('ai')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
              sectionMode === 'ai'
                ? 'bg-[#F0F1F3] text-[#08090B]'
                : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Create with AI</span>
          </button>
        </div>
      </div>

      {sectionMode === 'ai' ? (
        <CreateWithAIView onApplyAIEffectToCamera={onApplyAIEffectToCamera} />
      ) : sectionMode === 'ar' ? (
        <div className="space-y-6">
          {/* Status transparente dos motores AR */}
          <div className="glass-panel rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#F0F1F3]">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span>
                <strong>MediaPipe Face Landmarker</strong> ativo localmente (478 marcos faciais e expressões).
              </span>
            </div>
            <span className="flex items-center gap-1.5 text-[#858B94] shrink-0">
              <Info className="w-3.5 h-3.5" />
              <span>{externalLensesCount} pacote requer {SNAP_CAMERA_KIT_INFO.name}</span>
            </span>
          </div>

          {/* Busca + Categorias */}
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            <div className="relative sm:w-72 shrink-0">
              <Search className="w-4 h-4 text-[#858B94] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={arQuery}
                onChange={(e) => setArQuery(e.target.value)}
                placeholder="Buscar lente AR…"
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-black/40 border border-white/12 text-xs text-[#F0F1F3] placeholder:text-[#858B94]"
              />
            </div>

            {!arQuery && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 flex-1">
                {AR_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setArCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                      arCategory === cat.id ? 'glass-button-active' : 'glass-button'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-7 items-start">
            {/* Cartão da lente selecionada */}
            <div className="glass-card rounded-3xl overflow-hidden lg:sticky lg:top-8">
              <div className="relative aspect-[3/4] bg-[#08090B] overflow-hidden">
                <PhotoCard
                  src={selectedLens.thumbnailImage}
                  alt={selectedLens.name}
                  filterCss={selectedLensLocked ? 'grayscale(0.7) brightness(0.6)' : undefined}
                  aspectClass="aspect-[3/4]"
                />
                <ProgressiveFrost heightClass="h-[46%]" />
                <div className="absolute top-3 left-3 glass-subtle px-2.5 py-1 rounded-xl text-[10px] font-medium text-[#F0F1F3]">
                  {selectedLensLocked
                    ? 'Requer SDK externo'
                    : selectedLens.triggers.length > 0
                      ? 'Reage a expressões'
                      : selectedLens.warpMode !== 'none'
                        ? 'Distorção geométrica'
                        : 'Rastreamento ao vivo'}
                </div>
                {!selectedLensLocked && (
                  <button
                    type="button"
                    onClick={() => onToggleFavoriteLens(selectedLens.id)}
                    aria-label={selectedLensFav ? 'Remover dos favoritos' : 'Favoritar lente'}
                    className="absolute top-3 right-3 w-8 h-8 rounded-full glass-subtle flex items-center justify-center"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        selectedLensFav ? 'fill-[#F0F1F3] text-[#F0F1F3]' : 'text-[#C4C8CE]'
                      }`}
                    />
                  </button>
                )}
                <div className="absolute bottom-4 left-4 right-4 vv-frost-text">
                  <h2 className="text-xl font-semibold text-[#F5F6F8]">
                    {selectedLens.name}
                  </h2>
                  <p className="text-xs text-[#E4E7EC] mt-1 leading-relaxed">
                    {selectedLens.description}
                  </p>
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-[#858B94]">
                  {selectedLens.compatibleMedia.includes('live-camera') && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10">
                      Câmera
                    </span>
                  )}
                  {selectedLens.compatibleMedia.includes('imported-photo') && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10">
                      Foto
                    </span>
                  )}
                  {selectedLens.compatibleMedia.includes('imported-video') && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10">
                      Vídeo
                    </span>
                  )}
                  {selectedLens.maxFaces > 1 && (
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10">
                      Até {selectedLens.maxFaces} rostos
                    </span>
                  )}
                </div>

                {selectedLensLocked ? (
                  <div className="text-xs text-[#C4C8CE] bg-black/35 border border-white/10 rounded-xl px-3.5 py-2.5 flex items-start gap-2">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#F0F1F3]" />
                    <span>{selectedLens.availabilityNote || 'Requer credenciais de SDK externo.'}</span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => onApplyLensToCamera(selectedLens.id)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl glass-button-active text-sm font-medium"
                    >
                      <Camera className="w-4 h-4" />
                      <span>
                        {activeLensId === selectedLens.id ? 'Ativa na Câmera' : 'Testar na Câmera'}
                      </span>
                    </button>
                    {selectedLens.compatibleMedia.includes('imported-photo') && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLensInStudio(selectedLens.id, selectedLens.thumbnailImage)
                        }
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl glass-button text-xs font-medium"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Abrir no Estúdio</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Grade de Lentes AR */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {filteredLenses.length === 0 ? (
                <div className="col-span-full py-16 text-center text-sm text-[#858B94]">
                  Nenhuma lente encontrada para “{arQuery}”.
                </div>
              ) : (
                filteredLenses.map((lens) => {
                  const isSelected = selectedLens.id === lens.id;
                  const isActive = activeLensId === lens.id;
                  const locked = lens.availability === 'external-sdk';
                  const isFav = favoriteLensIds.includes(lens.id);

                  return (
                    <div key={lens.id} className="group flex flex-col">
                      <div
                        className={`relative rounded-2xl overflow-hidden border transition-all ${
                          isSelected
                            ? 'border-[#F0F1F3] ring-1 ring-white/45'
                            : 'border-white/12 group-hover:border-white/32'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedLens(lens)}
                          className="w-full text-left"
                        >
                          <PhotoCard
                            src={lens.thumbnailImage}
                            alt={lens.name}
                            filterCss={locked ? 'grayscale(0.75) brightness(0.58)' : 'brightness(0.92)'}
                            aspectClass="aspect-[3/4]"
                            imgClassName="group-hover:scale-[1.03]"
                          />
                          <ProgressiveFrost heightClass="h-[44%]" />
                          <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-end justify-between gap-1.5 vv-frost-text">
                            <span className="text-xs font-semibold text-[#F5F6F8] truncate">
                              {lens.name}
                            </span>
                            {locked ? (
                              <Lock className="w-3.5 h-3.5 text-[#C4C8CE] shrink-0" />
                            ) : isActive ? (
                              <Check className="w-3.5 h-3.5 text-[#F0F1F3] shrink-0" />
                            ) : null}
                          </div>
                        </button>
                        {!locked && (
                          <button
                            type="button"
                            onClick={() => onToggleFavoriteLens(lens.id)}
                            aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar lente'}
                            className="absolute top-2 right-2 w-7 h-7 rounded-full glass-subtle flex items-center justify-center"
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                isFav ? 'fill-[#F0F1F3] text-[#F0F1F3]' : 'text-[#C4C8CE]'
                              }`}
                            />
                          </button>
                        )}
                      </div>
                      <span className="mt-1.5 px-0.5 text-[10px] text-[#858B94] truncate">
                        {locked
                          ? 'SDK externo'
                          : lens.triggers.length > 0
                            ? 'Interativa'
                            : lens.warpMode !== 'none'
                              ? 'Distorção'
                              : 'Ao vivo'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                selectedCategory === 'all' ? 'glass-button-active' : 'glass-button'
              }`}
            >
              Todas as Categorias
            </button>
            {EFFECT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                  selectedCategory === cat.id ? 'glass-button-active' : 'glass-button'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {activeCategoryMeta && activeCategoryMeta.engineStatus === 'prepared' && (
            <div className="glass-panel rounded-2xl px-4 py-3.5 text-xs text-[#C4C8CE] flex items-start gap-3">
              <Info className="w-4 h-4 text-[#F0F1F3] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Para efeitos faciais e máscaras em tempo real, use a aba <strong>Lentes AR</strong> acima — já ativa com MediaPipe local.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-8 items-start">
            <div className="glass-card rounded-3xl overflow-hidden lg:sticky lg:top-8">
              <div className="relative aspect-[3/4] bg-[#08090B] overflow-hidden">
                <PhotoCard
                  src={selectedEffect.previewImage}
                  alt={selectedEffect.name}
                  filterCss={
                    selectedEffect.status === 'prepared'
                      ? 'grayscale(0.45) brightness(0.68)'
                      : undefined
                  }
                  aspectClass="aspect-[3/4]"
                  imgClassName={selectedEffect.renderKind === 'mirror-split' ? 'scale-x-[-1]' : ''}
                />
                {selectedEffect.status === 'live' && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 ${
                      selectedEffect.renderKind === 'shimmer-drift' ? 'animate-prism-drift' : ''
                    }`}
                    style={getPreviewOverlayStyle(selectedEffect)}
                  />
                )}
              </div>

              <div className="p-5 space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-[#F0F1F3]">{selectedEffect.name}</h2>
                    <span className="text-[11px] text-[#858B94]">
                      {selectedEffect.status === 'live' ? 'Ao vivo' : 'Use Lentes AR'}
                    </span>
                  </div>
                  <p className="text-xs text-[#C4C8CE] leading-relaxed">{selectedEffect.description}</p>
                </div>

                {selectedEffect.status === 'prepared' ? (
                  <button
                    type="button"
                    onClick={() => setSectionMode('ar')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl glass-button-active text-xs font-medium"
                  >
                    <ScanFace className="w-4 h-4" />
                    <span>Ver Lentes AR ativas</span>
                  </button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => onApplyToCamera(selectedEffect.id)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl glass-button-active text-sm font-medium"
                    >
                      <Camera className="w-4 h-4" />
                      <span>
                        {activeEffectId === selectedEffect.id ? 'Ativo na Câmera' : 'Usar na Câmera'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(selectedEffect.id, selectedEffect.previewImage)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl glass-button text-xs font-medium"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Abrir no Estúdio</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {filteredOptical.map((effect) => {
                const isSelected = selectedEffect.id === effect.id;
                const isActive = activeEffectId === effect.id;
                const category = EFFECT_CATEGORIES.find((c) => c.id === effect.categoryId);

                return (
                  <button
                    key={effect.id}
                    type="button"
                    onClick={() => setSelectedEffect(effect)}
                    className="text-left group flex flex-col"
                  >
                    <div
                      className={`relative rounded-2xl overflow-hidden border transition-all ${
                        isSelected
                          ? 'border-[#F0F1F3] ring-1 ring-white/40'
                          : 'border-white/12 group-hover:border-white/32'
                      }`}
                    >
                      <PhotoCard
                        src={effect.previewImage}
                        alt={effect.name}
                        filterCss={
                          effect.status === 'prepared' ? 'grayscale(0.45) brightness(0.68)' : undefined
                        }
                        aspectClass="aspect-[3/4]"
                        imgClassName="group-hover:scale-[1.03]"
                      />
                      {effect.status === 'live' && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={getPreviewOverlayStyle(effect)}
                        />
                      )}
                      <ProgressiveFrost heightClass="h-[44%]" />
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2 vv-frost-text">
                        <span className="text-xs font-semibold text-[#F5F6F8] truncate">
                          {effect.name}
                        </span>
                        {effect.status === 'prepared' ? (
                          <Lock className="w-3.5 h-3.5 text-[#C4C8CE] shrink-0" />
                        ) : isActive ? (
                          <Check className="w-3.5 h-3.5 text-[#F0F1F3] shrink-0" />
                        ) : null}
                      </div>
                    </div>
                    <span className="mt-1.5 px-0.5 text-[11px] text-[#858B94] truncate">
                      {category?.shortName} · {effect.status === 'live' ? 'Ao vivo' : 'Ver Lentes AR'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
