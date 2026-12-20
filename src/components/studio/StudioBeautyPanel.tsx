import { useMemo, useState } from 'react';
import {
  Droplets,
  Eye,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  ScanFace,
  Scissors,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { BeautyPreset, BeautySettings } from '../../types';
import type { AREngineStatus } from '../../types/ar';
import {
  BEAUTY_PRESETS,
  BLUSH_SHADES,
  BLUSH_STYLES,
  BRONZER_SHADES,
  BROW_SHADES,
  BROW_STYLES,
  DEFAULT_BEAUTY_SETTINGS,
  EYELINER_SHADES,
  EYELINER_STYLES,
  EYESHADOW_STYLES,
  EYE_SHADES,
  FOUNDATION_SHADES,
  HAIR_SHADES,
  IRIS_SHADES,
  LIP_FINISHES,
  LIP_SHADES,
  normalizeBeautySettings,
} from '../../data/beauty';
import {
  deleteCustomBeautyPreset,
  loadCustomBeautyPresets,
  saveCustomBeautyPreset,
} from '../../services/customBeautyPresetsService';
import { SliderControl } from '../SliderControl';

interface StudioBeautyPanelProps {
  beauty: BeautySettings;
  arStatus: AREngineStatus;
  faceCount: number;
  mediaType: 'photo' | 'video';
  onChange: (next: BeautySettings) => void;
}

type StudioBeautyTab = 'presets' | 'retouch' | 'face' | 'makeup' | 'eyes' | 'skin' | 'hair';

const STUDIO_TABS: Array<{ id: StudioBeautyTab; label: string; icon: typeof Wand2 }> = [
  { id: 'presets', label: 'Presets', icon: Layers },
  { id: 'retouch', label: 'Retoque', icon: Wand2 },
  { id: 'face', label: 'Rosto', icon: ScanFace },
  { id: 'makeup', label: 'Make', icon: Palette },
  { id: 'eyes', label: 'Olhos', icon: Eye },
  { id: 'skin', label: 'Pele', icon: Droplets },
  { id: 'hair', label: 'Cabelo', icon: Scissors },
];

function MiniSwatches({
  shades,
  value,
  onSelect,
  label,
}: {
  shades: Array<{ id: string; label: string; color: string }>;
  value: string;
  onSelect: (color: string) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {shades.map((shade) => (
        <button
          key={shade.id}
          type="button"
          title={shade.label}
          aria-label={`${label} ${shade.label}`}
          onClick={() => onSelect(shade.color)}
          className={`w-6 h-6 rounded-full border-2 transition-transform ${
            value.toLowerCase() === shade.color.toLowerCase()
              ? 'border-[#F0F1F3] scale-110'
              : 'border-white/20'
          }`}
          style={{ backgroundColor: shade.color }}
        />
      ))}
    </div>
  );
}

function MiniStyles<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 bg-black/35 p-0.5 rounded-lg border border-white/8 overflow-x-auto no-scrollbar">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`flex-1 min-w-[48px] px-1.5 py-1 rounded-md text-[10px] font-medium whitespace-nowrap transition-all ${
            value === opt.id
              ? 'bg-[#F0F1F3] text-[#08090B]'
              : 'text-[#858B94] hover:text-[#F0F1F3]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function StudioBeautyPanel({
  beauty: rawBeauty,
  arStatus,
  faceCount,
  mediaType,
  onChange,
}: StudioBeautyPanelProps) {
  const beauty = useMemo(() => normalizeBeautySettings(rawBeauty), [rawBeauty]);
  const [tab, setTab] = useState<StudioBeautyTab>('presets');
  const [customPresets, setCustomPresets] = useState<BeautyPreset[]>(() =>
    loadCustomBeautyPresets()
  );
  const [presetName, setPresetName] = useState('');

  const update = (patch: Partial<BeautySettings>) => {
    onChange({ ...beauty, ...patch, presetId: patch.presetId ?? 'custom' });
  };

  const landmarkDisabled = mediaType === 'video';

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] text-[#C4C8CE]">
        <ScanFace className="w-4 h-4 text-[#F0F1F3] shrink-0" />
        <span className="leading-snug">
          {mediaType === 'video'
            ? 'No vídeo, ajustes de pele, luz e calor são aplicados globalmente; para rastreamento em vídeo use a aba Beleza ou Câmera.'
            : arStatus === 'loading-model'
              ? 'Detectando marcos faciais localmente…'
              : faceCount > 0
                ? `${faceCount} rosto(s) mapeado(s). Beauty Pro ativo com identidade preservada.`
                : arStatus === 'no-face'
                  ? 'Nenhum rosto detectado. Ajustes globais de pele continuam ativos.'
                  : 'Escolha um preset ou ajuste abaixo para ativar o Beauty Pro.'}
        </span>
      </div>

      {/* Category tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
        {STUDIO_TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[54px] px-1.5 py-1.5 rounded-xl border text-[10px] font-medium shrink-0 transition-all ${
                active
                  ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                  : 'bg-white/[0.04] border-white/8 text-[#858B94] hover:text-[#F0F1F3]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'presets' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#C4C8CE]">Looks Beauty Pro</span>
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_BEAUTY_SETTINGS })}
              className="inline-flex items-center gap-1 text-[11px] text-[#858B94] hover:text-[#F0F1F3]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Zerar</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Salvar look atual…"
              className="flex-1 bg-black/40 border border-white/12 rounded-lg px-2.5 py-1.5 text-[11px] text-[#F0F1F3] placeholder:text-[#858B94] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const name = presetName.trim() || `Look ${customPresets.length + 1}`;
                setCustomPresets(saveCustomBeautyPreset(name, beauty));
                setPresetName('');
              }}
              className="px-2.5 py-1.5 rounded-lg glass-button text-[11px] inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Salvar</span>
            </button>
          </div>

          {customPresets.length > 0 && (
            <div className="space-y-1">
              {customPresets.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] ${
                    beauty.presetId === p.id
                      ? 'bg-[#F0F1F3] border-[#F0F1F3] text-[#08090B]'
                      : 'bg-white/[0.04] border-white/10 text-[#C4C8CE]'
                  }`}
                >
                  <button
                    type="button"
                    className="flex-1 text-left font-medium"
                    onClick={() => onChange({ ...normalizeBeautySettings(p.settings), presetId: p.id })}
                  >
                    {p.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover ${p.name}`}
                    onClick={() => setCustomPresets(deleteCustomBeautyPreset(p.id))}
                    className="p-1 opacity-75 hover:opacity-100"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            {BEAUTY_PRESETS.map((preset) => {
              const active = beauty.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onChange({ ...normalizeBeautySettings(preset.settings), presetId: preset.id })
                  }
                  className={`px-2.5 py-2 rounded-xl text-[11px] font-medium text-left transition-all ${
                    active ? 'glass-button-active' : 'glass-button'
                  }`}
                >
                  <div className="truncate">{preset.name}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'retouch' && (
        <div className="space-y-3">
          <SliderControl label="Suavização de pele" value={beauty.skinSmoothing} min={0} max={100} unit="%" onChange={(v) => update({ skinSmoothing: v })} />
          <SliderControl label="Textura" value={beauty.textureRefinement ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ textureRefinement: v })} />
          <SliderControl label="Imperfeições" value={beauty.blemishReduction ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ blemishReduction: v })} />
          <SliderControl label="Acne" value={beauty.acneReduction ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ acneReduction: v })} />
          <SliderControl label="Vermelhidão" value={beauty.rednessReduction ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ rednessReduction: v })} />
          <SliderControl label="Olheiras" value={beauty.darkCircleCorrection ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ darkCircleCorrection: v })} />
          <SliderControl label="Controle de brilho" value={beauty.shineControl ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ shineControl: v })} />
        </div>
      )}

      {tab === 'face' && (
        <div className="space-y-3">
          <p className="text-[10px] text-[#858B94]">Ajustes geométricos sutis (máx. ~8–12%) para preservar a identidade.</p>
          <SliderControl label="Contorno facial" value={beauty.faceContour ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ faceContour: v })} />
          <SliderControl label="Definição das maçãs" value={beauty.cheekDefinition ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ cheekDefinition: v })} />
          <SliderControl label="Afinar mandíbula" value={beauty.jawlineSlim ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ jawlineSlim: v })} />
          <SliderControl label="Refinar nariz" value={beauty.noseRefine ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ noseRefine: v })} />
          <SliderControl label="Ampliar olhos" value={beauty.eyeEnlarge ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ eyeEnlarge: v })} />
          <SliderControl label="Volume labial" value={beauty.lipFullness ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ lipFullness: v })} />
        </div>
      )}

      {tab === 'makeup' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <SliderControl label="Base" value={beauty.foundationIntensity ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ foundationIntensity: v })} />
            {!landmarkDisabled && (
              <MiniSwatches label="Base" shades={FOUNDATION_SHADES} value={beauty.foundationColor || '#DFBFA5'} onSelect={(c) => update({ foundationColor: c, foundationIntensity: beauty.foundationIntensity || 24 })} />
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <SliderControl label="Blush" value={beauty.blushIntensity} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ blushIntensity: v })} />
            {!landmarkDisabled && (
              <>
                <MiniStyles options={BLUSH_STYLES} value={beauty.blushStyle || 'natural'} onChange={(v) => update({ blushStyle: v })} />
                <MiniSwatches label="Blush" shades={BLUSH_SHADES} value={beauty.blushColor} onSelect={(c) => update({ blushColor: c, blushIntensity: beauty.blushIntensity || 24 })} />
              </>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <SliderControl label="Bronzer" value={beauty.bronzerIntensity ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ bronzerIntensity: v })} />
            {!landmarkDisabled && (
              <MiniSwatches label="Bronzer" shades={BRONZER_SHADES} value={beauty.bronzerColor || '#A97C5D'} onSelect={(c) => update({ bronzerColor: c, bronzerIntensity: beauty.bronzerIntensity || 22 })} />
            )}
            <SliderControl label="Contorno" value={beauty.contourIntensity ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ contourIntensity: v })} />
            <SliderControl label="Iluminador" value={beauty.highlighterIntensity ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ highlighterIntensity: v })} />
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <SliderControl label="Sombra" value={beauty.eyeMakeup} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ eyeMakeup: v })} />
            {!landmarkDisabled && (
              <>
                <MiniStyles options={EYESHADOW_STYLES} value={beauty.eyeshadowStyle || 'soft'} onChange={(v) => update({ eyeshadowStyle: v })} />
                <MiniSwatches label="Sombra" shades={EYE_SHADES} value={beauty.eyeColor} onSelect={(c) => update({ eyeColor: c, eyeMakeup: beauty.eyeMakeup || 24 })} />
              </>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <SliderControl label="Delineador" value={beauty.eyelinerIntensity ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ eyelinerIntensity: v })} />
            {!landmarkDisabled && (
              <>
                <MiniStyles options={EYELINER_STYLES} value={beauty.eyelinerStyle || 'thin'} onChange={(v) => update({ eyelinerStyle: v })} />
                <MiniSwatches label="Delineador" shades={EYELINER_SHADES} value={beauty.eyelinerColor || '#141214'} onSelect={(c) => update({ eyelinerColor: c, eyelinerIntensity: beauty.eyelinerIntensity || 32 })} />
              </>
            )}
            <SliderControl label="Máscara" value={beauty.mascaraIntensity ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ mascaraIntensity: v })} />
            <SliderControl label="Cílios" value={beauty.eyelashes} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ eyelashes: v })} />
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <SliderControl label="Sobrancelhas" value={beauty.eyebrows} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ eyebrows: v })} />
            {!landmarkDisabled && (
              <>
                <MiniStyles options={BROW_STYLES} value={beauty.browStyle || 'natural'} onChange={(v) => update({ browStyle: v })} />
                <MiniSwatches label="Sobrancelha" shades={BROW_SHADES} value={beauty.browColor || '#362A24'} onSelect={(c) => update({ browColor: c, eyebrows: beauty.eyebrows || 24 })} />
              </>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <SliderControl label="Batom / Lip Tint" value={beauty.lipIntensity} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ lipIntensity: v })} />
            {!landmarkDisabled && (
              <>
                <MiniStyles options={LIP_FINISHES} value={beauty.lipFinish || 'satin'} onChange={(v) => update({ lipFinish: v })} />
                <MiniSwatches label="Batom" shades={LIP_SHADES} value={beauty.lipColor} onSelect={(c) => update({ lipColor: c, lipIntensity: beauty.lipIntensity || 28 })} />
              </>
            )}
            <SliderControl label="Gloss labial" value={beauty.lipGloss ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ lipGloss: v })} />
          </div>
        </div>
      )}

      {tab === 'eyes' && (
        <div className="space-y-3">
          <SliderControl label="Iluminar olhos (esclera)" value={beauty.eyeBrightening ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ eyeBrightening: v })} />
          <div className="space-y-2">
            <SliderControl label="Realce da íris" value={beauty.irisEnhance ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ irisEnhance: v })} />
            {!landmarkDisabled && (
              <MiniSwatches label="Íris" shades={IRIS_SHADES} value={beauty.irisColor || '#5B6A74'} onSelect={(c) => update({ irisColor: c, irisEnhance: beauty.irisEnhance || 35 })} />
            )}
          </div>
          <SliderControl label="Iluminar olheiras" value={beauty.underEyeBrighten ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ underEyeBrighten: v })} />
        </div>
      )}

      {tab === 'skin' && (
        <div className="space-y-3">
          <SliderControl label="Tom da pele (Frio/Quente)" value={beauty.skinToneAdjust ?? 0} min={-50} max={50} onChange={(v) => update({ skinToneAdjust: v })} />
          <SliderControl label="Brilho da pele" value={beauty.skinBrightness ?? 0} min={-30} max={50} onChange={(v) => update({ skinBrightness: v })} />
          <SliderControl label="Glow natural" value={beauty.skinGlow ?? 0} min={0} max={100} unit="%" onChange={(v) => update({ skinGlow: v })} />
          <SliderControl label="Acabamento matte" value={beauty.skinMatte ?? 0} min={0} max={100} unit="%" onChange={(v) => update({ skinMatte: v })} />
          <SliderControl label="Uniformidade" value={beauty.skinEvenness} min={0} max={100} unit="%" onChange={(v) => update({ skinEvenness: v })} />
          <SliderControl label="Iluminação facial" value={beauty.faceLighting} min={-30} max={50} onChange={(v) => update({ faceLighting: v })} />
          <SliderControl label="Calor natural" value={beauty.warmthGlow} min={0} max={100} unit="%" onChange={(v) => update({ warmthGlow: v })} />
        </div>
      )}

      {tab === 'hair' && (
        <div className="space-y-3">
          <p className="text-[10px] text-[#858B94] leading-relaxed">
            Prévia ancorada acima da testa (sem segmentação neural dedicada de fios).
          </p>
          <SliderControl label="Intensidade da cor" value={beauty.hairColorIntensity ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ hairColorIntensity: v })} />
          {!landmarkDisabled && (
            <MiniSwatches label="Cabelo" shades={HAIR_SHADES} value={beauty.hairColor || '#4B362C'} onSelect={(c) => update({ hairColor: c, hairColorIntensity: beauty.hairColorIntensity || 40 })} />
          )}
          <SliderControl label="Brilho capilar" value={beauty.hairShine ?? 0} min={0} max={100} unit="%" disabled={landmarkDisabled} onChange={(v) => update({ hairShine: v })} />
          <SliderControl label="Temperatura" value={beauty.hairTone ?? 0} min={-50} max={50} disabled={landmarkDisabled} onChange={(v) => update({ hairTone: v })} />
        </div>
      )}
    </div>
  );
}
