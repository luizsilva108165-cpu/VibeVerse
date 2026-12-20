import { useState } from 'react';
import { X, Check, Lock, Camera, SlidersHorizontal } from 'lucide-react';
import type {
  CameraSimulationId,
  FilterPreset,
  StyleCollectionId,
  VibePack,
} from '../types';
import { FILTER_PRESETS, STYLE_COLLECTIONS } from '../data/filters';
import { CAMERA_SIMULATIONS } from '../data/cameraSimulations';
import { buildPreviewFilterCss } from '../services/filterEngine';
import { PhotoCard } from './PhotoCard';
import { ProgressiveFrost } from './ProgressiveFrost';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { SliderControl } from './SliderControl';
import { VibePacksView } from './VibePacksView';
import { SimulatedCameraCard } from './camera/SimulatedCameraCard';
import { CreateWithAIView } from './ai/CreateWithAIView';

interface StylesViewProps {
  activeFilterId: string;
  activeSimulationId: CameraSimulationId;
  activePackIds: string[];
  favoriteCameraIds: CameraSimulationId[];
  onApplyToCamera: (filterId: string) => void;
  onApplyAIEffectToCamera: (selection: {
    filterId: string | null;
    lensId: string | null;
    name: string;
  }) => void;
  onSelectSimulation: (id: CameraSimulationId) => void;
  onToggleFavoriteCamera: (id: CameraSimulationId) => void;
  onTogglePack: (packId: string) => void;
  onApplyPackToCamera: (pack: VibePack) => void;
  onOpenInStudio: (filterId: string, sampleUrl: string) => void;
}

type StylesTab = 'styles' | 'packs' | 'cameras' | 'ai';

export function StylesView({
  activeFilterId,
  activeSimulationId,
  activePackIds,
  favoriteCameraIds,
  onApplyToCamera,
  onApplyAIEffectToCamera,
  onSelectSimulation,
  onToggleFavoriteCamera,
  onTogglePack,
  onApplyPackToCamera,
  onOpenInStudio,
}: StylesViewProps) {
  const [activeTab, setActiveTab] = useState<StylesTab>('styles');
  const [selectedCollection, setSelectedCollection] = useState<StyleCollectionId | 'all'>('all');
  const [detailPreset, setDetailPreset] = useState<FilterPreset | null>(null);
  const [previewStrength, setPreviewStrength] = useState(100);

  const visiblePresets =
    selectedCollection === 'all'
      ? FILTER_PRESETS.filter((p) => p.id !== 'original')
      : FILTER_PRESETS.filter((p) => p.collectionId === selectedCollection && p.id !== 'original');

  const activeCollectionMeta =
    selectedCollection === 'all'
      ? null
      : STYLE_COLLECTIONS.find((c) => c.id === selectedCollection);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9 space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F1F3]">
            {activeTab === 'styles'
              ? 'Estilos'
              : activeTab === 'packs'
                ? 'Vibe Packs'
                : activeTab === 'ai'
                  ? 'Create with AI'
                  : 'Câmeras Simuladas'}
          </h1>
          <p className="text-sm text-[#C4C8CE] max-w-xl">
            {activeTab === 'styles'
              ? 'Coleções fotográficas unificadas, compartilhadas entre o visor WebGL ao vivo e o Estúdio.'
              : activeTab === 'packs'
                ? 'Pacotes temáticos combinando câmeras simuladas, filtros e efeitos ópticos locais.'
                : activeTab === 'ai'
                  ? 'Generate custom photographic filters and AR lenses from natural language, save privately, or publish to the community library.'
                  : 'Perfis digitais e analógicos usando o sensor real do seu dispositivo.'}
          </p>
        </div>

        {/* Sub-tabs: Estilos | Vibe Packs | Câmeras | Create with AI */}
        <div className="flex items-center gap-1 bg-white/[0.06] border border-white/12 p-1 rounded-2xl self-start sm:self-auto flex-wrap">
          {([
            { id: 'styles', label: 'Estilos' },
            { id: 'packs', label: 'Vibe Packs' },
            { id: 'cameras', label: 'Câmeras' },
            { id: 'ai', label: 'Create with AI' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? 'bg-[#F0F1F3] text-[#08090B]'
                  : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'ai' && (
        <CreateWithAIView onApplyAIEffectToCamera={onApplyAIEffectToCamera} />
      )}

      {activeTab === 'packs' && (
        <VibePacksView
          activePackIds={activePackIds}
          onTogglePack={onTogglePack}
          onApplyPackToCamera={onApplyPackToCamera}
        />
      )}

      {activeTab === 'cameras' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {CAMERA_SIMULATIONS.map((sim) => (
            <SimulatedCameraCard
              key={sim.id}
              simulation={sim}
              selected={sim.id === activeSimulationId}
              isFavorite={favoriteCameraIds.includes(sim.id)}
              onSelect={onSelectSimulation}
              onToggleFavorite={onToggleFavoriteCamera}
              aspectClass="aspect-[3/3.45]"
            />
          ))}
        </div>
      )}

      {activeTab === 'styles' && (
        <>
      {/* Filtro de Coleções */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCollection('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
            selectedCollection === 'all' ? 'glass-button-active' : 'glass-button'
          }`}
        >
          Todas as Coleções
        </button>
        {STYLE_COLLECTIONS.map((col) => (
          <button
            key={col.id}
            type="button"
            onClick={() => setSelectedCollection(col.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
              selectedCollection === col.id ? 'glass-button-active' : 'glass-button'
            }`}
          >
            {col.name}
          </button>
        ))}
      </div>

      {activeCollectionMeta && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-1">
          <div>
            <h2 className="text-lg font-semibold text-[#F0F1F3]">
              {activeCollectionMeta.name}
            </h2>
            <p className="text-sm text-[#C4C8CE] mt-0.5">
              {activeCollectionMeta.tagline}
            </p>
          </div>
          <span className="text-xs text-[#858B94] whitespace-nowrap font-mono">
            {visiblePresets.length} estilos
          </span>
        </div>
      )}

      {/* Grade Fotográfica */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
        {visiblePresets.map((preset) => {
          const isCurrent = preset.id === activeFilterId;
          const isPrepared = preset.status === 'prepared';
          const collection = STYLE_COLLECTIONS.find((c) => c.id === preset.collectionId);

          return (
            <article key={preset.id} className="group flex flex-col">
              <button
                type="button"
                onClick={() => {
                  setPreviewStrength(preset.defaultIntensity ?? 100);
                  setDetailPreset(preset);
                }}
                className={`relative rounded-2xl overflow-hidden text-left border transition-all ${
                  isCurrent
                    ? 'border-[#F0F1F3] ring-1 ring-white/45'
                    : 'border-white/12 hover:border-white/32'
                }`}
              >
                <PhotoCard
                  src={preset.previewImage}
                  alt={`Prévia do estilo ${preset.name}`}
                  filterCss={
                    isPrepared
                      ? 'grayscale(0.45) brightness(0.7)'
                      : buildPreviewFilterCss(preset, preset.defaultIntensity ?? 100)
                  }
                  overlayKind={isPrepared ? 'none' : preset.params.lightLeak || 'none'}
                  aspectClass="aspect-[3/4]"
                  imgClassName="group-hover:scale-[1.03]"
                />
                <ProgressiveFrost heightClass="h-[46%]" />

                <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 vv-frost-text">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#F5F6F8] truncate">
                      {preset.name}
                    </h3>
                    <p className="text-[11px] text-[#E0E3E8] truncate">
                      {preset.mood}
                    </p>
                  </div>
                  {isCurrent && !isPrepared && (
                    <span className="w-6 h-6 rounded-full bg-[#F0F1F3] text-[#08090B] flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                    </span>
                  )}
                  {isPrepared && (
                    <span className="w-6 h-6 rounded-full glass-subtle text-[#C4C8CE] flex items-center justify-center shrink-0">
                      <Lock className="w-3 h-3" strokeWidth={2} />
                    </span>
                  )}
                </div>
              </button>

              <div className="mt-2 px-0.5 flex items-center justify-between gap-2 text-[11px] text-[#858B94]">
                <span className="truncate">
                  {collection?.shortName}
                  {preset.recommendedDateStamp && !isPrepared ? ' · Data opcional' : ''}
                </span>
                <span>{isPrepared ? 'Próxima etapa' : 'Ao vivo'}</span>
              </div>
            </article>
          );
        })}
      </div>
        </>
      )}

      {/* Modal de Detalhe com Glassmorphism */}
      {detailPreset && (
        <div
          className="fixed inset-0 z-50 bg-black/82 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => setDetailPreset(null)}
        >
          <div
            className="w-full max-w-3xl glass-strong rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-[#08090B] min-h-[300px] md:min-h-[420px]">
              {detailPreset.status === 'prepared' ? (
                <PhotoCard
                  src={detailPreset.previewImage}
                  alt={detailPreset.name}
                  filterCss="grayscale(0.45) brightness(0.7)"
                  aspectClass="aspect-[3/4] md:aspect-auto md:h-full"
                />
              ) : (
                <BeforeAfterSlider
                  className="w-full h-full min-h-[300px] md:min-h-[420px]"
                  original={
                    <img
                      src={detailPreset.previewImage}
                      alt={`${detailPreset.name} original`}
                      className="w-full h-full object-cover"
                    />
                  }
                  edited={
                    <PhotoCard
                      src={detailPreset.previewImage}
                      alt={`${detailPreset.name} editado`}
                      filterCss={buildPreviewFilterCss(detailPreset, previewStrength)}
                      overlayKind={detailPreset.params.lightLeak || 'none'}
                      aspectClass="aspect-auto h-full w-full"
                    />
                  }
                />
              )}
            </div>

            <div className="p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#C4C8CE]">
                      {STYLE_COLLECTIONS.find((c) => c.id === detailPreset.collectionId)?.name}
                    </p>
                    <h2 className="text-2xl font-semibold text-[#F0F1F3] mt-1">
                      {detailPreset.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailPreset(null)}
                    aria-label="Fechar prévia"
                    className="w-9 h-9 rounded-xl glass-button flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-sm text-[#C4C8CE] leading-relaxed">
                  {detailPreset.description}
                </p>

                <div className="text-xs text-[#858B94] space-y-1.5 border-t border-white/10 pt-4">
                  <div className="flex justify-between">
                    <span>Atmosfera</span>
                    <span className="text-[#F0F1F3]">{detailPreset.mood}</span>
                  </div>
                  {detailPreset.cameraProfileLabel && (
                    <div className="flex justify-between">
                      <span>Perfil digital</span>
                      <span className="text-[#F0F1F3] font-mono">
                        {detailPreset.cameraProfileLabel}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Compatibilidade</span>
                    <span className="text-[#F0F1F3]">
                      {detailPreset.status === 'prepared'
                        ? 'Aguardando motor neural'
                        : 'Câmera, Foto, Vídeo e Estúdio'}
                    </span>
                  </div>
                </div>

                {detailPreset.status !== 'prepared' ? (
                  <div className="pt-2">
                    <SliderControl
                      label="Intensidade da prévia"
                      value={previewStrength}
                      min={0}
                      max={100}
                      defaultValue={detailPreset.defaultIntensity ?? 100}
                      unit="%"
                      onChange={setPreviewStrength}
                    />
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl glass-panel text-xs text-[#C4C8CE] leading-relaxed">
                    {detailPreset.preparedReason}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={detailPreset.status === 'prepared'}
                  onClick={() => {
                    onApplyToCamera(detailPreset.id);
                    setDetailPreset(null);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl glass-button-active text-sm font-medium disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Camera className="w-4 h-4" />
                  <span>Usar na Câmera</span>
                </button>
                <button
                  type="button"
                  disabled={detailPreset.status === 'prepared'}
                  onClick={() => {
                    onOpenInStudio(detailPreset.id, detailPreset.previewImage);
                    setDetailPreset(null);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl glass-button text-sm font-medium disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Abrir no Estúdio</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
