import type {
  BeautyPreset,
  BeautySettings,
  BlushStyle,
  BrowStyle,
  EyelinerStyle,
  EyeshadowStyle,
  LipFinish,
} from '../types';

export const DEFAULT_BEAUTY_SETTINGS: BeautySettings = {
  // Core
  skinSmoothing: 0,
  skinEvenness: 0,
  faceLighting: 0,
  warmthGlow: 0,
  blushIntensity: 0,
  blushColor: '#D47B8B',
  lipIntensity: 0,
  lipColor: '#C66E7C',
  eyeMakeup: 0,
  eyeColor: '#7D6560',
  eyelashes: 0,
  eyebrows: 0,
  presetId: 'none',

  // Retouch
  textureRefinement: 0,
  blemishReduction: 0,
  acneReduction: 0,
  rednessReduction: 0,
  darkCircleCorrection: 0,
  shineControl: 0,

  // Face
  faceContour: 0,
  cheekDefinition: 0,
  jawlineSlim: 0,
  noseRefine: 0,
  eyeEnlarge: 0,
  lipFullness: 0,

  // Makeup — Face
  foundationIntensity: 0,
  foundationColor: '#DFBFA5',
  bronzerIntensity: 0,
  bronzerColor: '#A97C5D',
  contourIntensity: 0,
  highlighterIntensity: 0,
  blushStyle: 'natural',

  // Makeup — Eyes & Brows
  eyeshadowStyle: 'soft',
  eyelinerIntensity: 0,
  eyelinerColor: '#1B181A',
  eyelinerStyle: 'thin',
  mascaraIntensity: 0,
  browColor: '#3A2E2A',
  browStyle: 'natural',

  // Makeup — Lips
  lipFinish: 'satin',
  lipGloss: 0,

  // Eyes
  eyeBrightening: 0,
  irisEnhance: 0,
  irisColor: '#5B6A74',
  underEyeBrighten: 0,

  // Skin
  skinToneAdjust: 0,
  skinBrightness: 0,
  skinGlow: 0,
  skinMatte: 0,

  // Hair
  hairColorIntensity: 0,
  hairColor: '#4B362C',
  hairShine: 0,
  hairTone: 0,

  // Body
  bodyRefine: 0,
  shoulderBalance: 0,
  waistSubtle: 0,

  // Integrated Beauty Filter & Effect
  beautyFilterId: 'original',
  beautyFilterIntensity: 80,
  beautyEffectId: 'effect-none',
  beautyEffectIntensity: 60,
};

export const FOUNDATION_SHADES = [
  { id: 'porcelain', label: 'Porcelana', color: '#EBD3BF' },
  { id: 'ivory', label: 'Marfim', color: '#E4C3A8' },
  { id: 'sand', label: 'Areia', color: '#D8B190' },
  { id: 'honey', label: 'Mel', color: '#C1926C' },
  { id: 'caramel', label: 'Caramelo', color: '#9D6C4A' },
  { id: 'espresso', label: 'Ébano Suave', color: '#6E4630' },
];

export const BRONZER_SHADES = [
  { id: 'soft-tan', label: 'Bronze Leve', color: '#B48868' },
  { id: 'warm-cocoa', label: 'Cacau Quente', color: '#92674A' },
  { id: 'terracotta', label: 'Terracota', color: '#A66F52' },
  { id: 'deep-umber', label: 'Umber Profundo', color: '#6E4B38' },
];

export const BLUSH_SHADES = [
  { id: 'petal', label: 'Pétala Suave', color: '#E39AA8' },
  { id: 'rose', label: 'Rosa Queimado', color: '#D47B8B' },
  { id: 'peach', label: 'Pêssego Natural', color: '#E39A7E' },
  { id: 'coral', label: 'Coral Discreto', color: '#D87E73' },
  { id: 'berry', label: 'Framboesa', color: '#B5637A' },
  { id: 'plum', label: 'Ameixa Fria', color: '#8F5A6A' },
];

export const LIP_SHADES = [
  { id: 'nude-rose', label: 'Nude Rosado', color: '#C68C8A' },
  { id: 'balm', label: 'Bálsamo Rosado', color: '#C66E7C' },
  { id: 'mauve', label: 'Malva Suave', color: '#A35E73' },
  { id: 'terracotta', label: 'Terracota Quente', color: '#B66353' },
  { id: 'cherry', label: 'Cereja', color: '#A8424F' },
  { id: 'classic-red', label: 'Vermelho Clássico', color: '#9F2F38' },
  { id: 'berry', label: 'Vinho Leve', color: '#7D3B50' },
];

export const EYE_SHADES = [
  { id: 'taupe', label: 'Cinza Quente', color: '#7D6560' },
  { id: 'champagne', label: 'Champanhe', color: '#C7A994' },
  { id: 'bronze', label: 'Bronze Suave', color: '#8B624C' },
  { id: 'rosewood', label: 'Pau-Rosa', color: '#9B6F6E' },
  { id: 'slate', label: 'Grafite Frio', color: '#5A5F66' },
  { id: 'espresso', label: 'Expresso', color: '#4A3835' },
];

export const EYELINER_SHADES = [
  { id: 'black', label: 'Preto Intenso', color: '#141214' },
  { id: 'brown', label: 'Marrom Escuro', color: '#3F2B24' },
  { id: 'charcoal', label: 'Carvão', color: '#2E3136' },
  { id: 'burgundy', label: 'Vinho', color: '#582834' },
];

export const BROW_SHADES = [
  { id: 'soft-brown', label: 'Castanho Claro', color: '#6E5545' },
  { id: 'medium-brown', label: 'Castanho Médio', color: '#4E3C32' },
  { id: 'dark-brown', label: 'Castanho Escuro', color: '#362A24' },
  { id: 'ash-black', label: 'Preto Cinza', color: '#232428' },
];

export const IRIS_SHADES = [
  { id: 'hazel', label: 'Avelã', color: '#8A7550' },
  { id: 'amber', label: 'Âmbar', color: '#9E7342' },
  { id: 'green', label: 'Verde Oliva', color: '#5A7562' },
  { id: 'blue-gray', label: 'Azul Acinzentado', color: '#5B6F82' },
  { id: 'espresso', label: 'Castanho Intenso', color: '#4B362C' },
];

export const HAIR_SHADES = [
  { id: 'natural-black', label: 'Preto Natural', color: '#1F1E20' },
  { id: 'espresso', label: 'Castanho Escuro', color: '#3B2820' },
  { id: 'chestnut', label: 'Castanho Dourado', color: '#6B4935' },
  { id: 'copper', label: 'Acobreado', color: '#8E4B32' },
  { id: 'ash-blonde', label: 'Loiro Acinzentado', color: '#A3927C' },
  { id: 'silver-ash', label: 'Cinza Prata', color: '#888E96' },
];

export const BLUSH_STYLES: Array<{ id: BlushStyle; label: string }> = [
  { id: 'natural', label: 'Natural' },
  { id: 'apple', label: 'Maçãs' },
  { id: 'draped', label: 'Elevado' },
  { id: 'sun-kissed', label: 'Sol' },
];

export const EYESHADOW_STYLES: Array<{ id: EyeshadowStyle; label: string }> = [
  { id: 'soft', label: 'Suave' },
  { id: 'smoky', label: 'Esfumado' },
  { id: 'cut-crease', label: 'Cut Crease' },
  { id: 'halo', label: 'Halo' },
];

export const EYELINER_STYLES: Array<{ id: EyelinerStyle; label: string }> = [
  { id: 'thin', label: 'Fino' },
  { id: 'classic', label: 'Clássico' },
  { id: 'winged', label: 'Gatinho' },
  { id: 'cat-eye', label: 'Alongado' },
];

export const BROW_STYLES: Array<{ id: BrowStyle; label: string }> = [
  { id: 'natural', label: 'Natural' },
  { id: 'arched', label: 'Arqueado' },
  { id: 'feathered', label: 'Penteado' },
];

export const LIP_FINISHES: Array<{ id: LipFinish; label: string }> = [
  { id: 'satin', label: 'Acet.' },
  { id: 'matte', label: 'Matte' },
  { id: 'gloss', label: 'Gloss' },
  { id: 'tint', label: 'Tint' },
];

const ZERO = DEFAULT_BEAUTY_SETTINGS;

function makePreset(
  id: string,
  name: string,
  note: string,
  category: BeautyPreset['category'],
  patch: Partial<Omit<BeautySettings, 'presetId'>>
): BeautyPreset {
  const { presetId: _unused, ...base } = ZERO;
  void _unused;
  return {
    id,
    name,
    note,
    category,
    settings: { ...base, ...patch },
  };
}

export const BEAUTY_PRESETS: BeautyPreset[] = [
  makePreset('none', 'Original', 'Sem ajustes', 'natural', {}),
  makePreset('natural-glow', 'Natural Glow', 'Luminosidade limpa', 'natural', {
    skinSmoothing: 24,
    textureRefinement: 22,
    skinEvenness: 20,
    faceLighting: 12,
    skinGlow: 28,
    warmthGlow: 16,
    blemishReduction: 20,
    darkCircleCorrection: 18,
    eyeBrightening: 18,
    blushIntensity: 16,
    blushColor: '#E39A7E',
    blushStyle: 'natural',
    lipIntensity: 20,
    lipColor: '#C66E7C',
    lipFinish: 'gloss',
    lipGloss: 26,
    eyebrows: 16,
    mascaraIntensity: 18,
  }),
  makePreset('clean-makeup', 'Clean Makeup', 'Frescor minimalista', 'natural', {
    skinSmoothing: 26,
    skinEvenness: 28,
    blemishReduction: 26,
    rednessReduction: 24,
    darkCircleCorrection: 22,
    shineControl: 18,
    foundationIntensity: 18,
    highlighterIntensity: 26,
    blushIntensity: 22,
    blushColor: '#E39AA8',
    blushStyle: 'draped',
    lipIntensity: 26,
    lipColor: '#C68C8A',
    lipFinish: 'gloss',
    lipGloss: 34,
    eyebrows: 26,
    browStyle: 'feathered',
    mascaraIntensity: 24,
    eyeBrightening: 22,
  }),
  makePreset('soft-glam', 'Soft Glam', 'Esfumado elegante', 'glam', {
    skinSmoothing: 30,
    skinEvenness: 26,
    blemishReduction: 28,
    darkCircleCorrection: 26,
    faceLighting: 14,
    foundationIntensity: 26,
    contourIntensity: 28,
    bronzerIntensity: 22,
    highlighterIntensity: 30,
    blushIntensity: 24,
    blushColor: '#D47B8B',
    blushStyle: 'draped',
    eyeMakeup: 34,
    eyeColor: '#8B624C',
    eyeshadowStyle: 'soft',
    eyelinerIntensity: 32,
    eyelinerStyle: 'winged',
    mascaraIntensity: 34,
    eyelashes: 28,
    eyebrows: 30,
    browStyle: 'arched',
    lipIntensity: 36,
    lipColor: '#C68C8A',
    lipFinish: 'satin',
    lipGloss: 20,
    jawlineSlim: 12,
  }),
  makePreset('korean-beauty', 'Korean Beauty', 'Pele orvalhada suave', 'korean', {
    skinSmoothing: 32,
    textureRefinement: 24,
    skinEvenness: 30,
    skinBrightness: 14,
    skinGlow: 36,
    rednessReduction: 28,
    darkCircleCorrection: 28,
    underEyeBrighten: 24,
    eyeBrightening: 26,
    eyeEnlarge: 10,
    blushIntensity: 28,
    blushColor: '#E39AA8',
    blushStyle: 'apple',
    eyeMakeup: 18,
    eyeColor: '#C7A994',
    eyeshadowStyle: 'halo',
    eyelinerIntensity: 18,
    eyelinerStyle: 'thin',
    mascaraIntensity: 22,
    eyebrows: 16,
    browStyle: 'natural',
    lipIntensity: 34,
    lipColor: '#C66E7C',
    lipFinish: 'tint',
    lipGloss: 38,
    jawlineSlim: 10,
  }),
  makePreset('glass-skin', 'Glass Skin', 'Brilho espelhado', 'korean', {
    skinSmoothing: 36,
    textureRefinement: 30,
    skinEvenness: 34,
    skinBrightness: 16,
    skinGlow: 48,
    faceLighting: 16,
    blemishReduction: 32,
    acneReduction: 24,
    rednessReduction: 30,
    darkCircleCorrection: 26,
    highlighterIntensity: 42,
    eyeBrightening: 22,
    blushIntensity: 14,
    blushColor: '#E39AA8',
    lipIntensity: 18,
    lipColor: '#C66E7C',
    lipFinish: 'gloss',
    lipGloss: 48,
  }),
  makePreset('everyday-makeup', 'Everyday Makeup', 'Equilíbrio diário', 'natural', {
    skinSmoothing: 20,
    skinEvenness: 20,
    blemishReduction: 22,
    darkCircleCorrection: 20,
    shineControl: 16,
    faceLighting: 8,
    blushIntensity: 18,
    blushColor: '#E39A7E',
    blushStyle: 'natural',
    eyeMakeup: 14,
    eyeColor: '#7D6560',
    eyelinerIntensity: 16,
    eyelinerStyle: 'thin',
    mascaraIntensity: 24,
    eyebrows: 22,
    lipIntensity: 24,
    lipColor: '#B66353',
    lipFinish: 'satin',
  }),
  makePreset('pink-makeup', 'Pink Makeup', 'Monocromático rosa', 'korean', {
    skinSmoothing: 28,
    skinEvenness: 24,
    skinGlow: 26,
    darkCircleCorrection: 22,
    underEyeBrighten: 18,
    blushIntensity: 36,
    blushColor: '#E39AA8',
    blushStyle: 'sun-kissed',
    eyeMakeup: 26,
    eyeColor: '#9B6F6E',
    eyeshadowStyle: 'soft',
    eyelinerIntensity: 16,
    eyelinerStyle: 'thin',
    mascaraIntensity: 26,
    eyebrows: 18,
    lipIntensity: 34,
    lipColor: '#D47B8B',
    lipFinish: 'gloss',
    lipGloss: 36,
    highlighterIntensity: 22,
  }),
  makePreset('classic-glam', 'Classic Glam', 'Delineado e lábios', 'glam', {
    skinSmoothing: 28,
    skinEvenness: 28,
    foundationIntensity: 28,
    shineControl: 22,
    skinMatte: 20,
    contourIntensity: 26,
    faceContour: 22,
    darkCircleCorrection: 26,
    eyeBrightening: 24,
    eyeMakeup: 22,
    eyeColor: '#7D6560',
    eyelinerIntensity: 48,
    eyelinerColor: '#141214',
    eyelinerStyle: 'classic',
    mascaraIntensity: 42,
    eyelashes: 34,
    eyebrows: 32,
    browStyle: 'arched',
    lipIntensity: 52,
    lipColor: '#9F2F38',
    lipFinish: 'matte',
  }),
  makePreset('editorial-beauty', 'Editorial Beauty', 'Contorno de estúdio', 'editorial', {
    skinSmoothing: 18,
    textureRefinement: 16,
    skinEvenness: 26,
    faceLighting: 16,
    shineControl: 18,
    contourIntensity: 38,
    bronzerIntensity: 26,
    cheekDefinition: 30,
    highlighterIntensity: 32,
    noseRefine: 12,
    blushIntensity: 20,
    blushColor: '#8F5A6A',
    blushStyle: 'draped',
    eyeMakeup: 36,
    eyeColor: '#5A5F66',
    eyeshadowStyle: 'smoky',
    eyelinerIntensity: 28,
    eyelinerStyle: 'cat-eye',
    mascaraIntensity: 36,
    eyebrows: 34,
    browStyle: 'feathered',
    lipIntensity: 38,
    lipColor: '#7D3B50',
    lipFinish: 'satin',
  }),
  makePreset('no-makeup', 'No Makeup Makeup', 'Pele real refinada', 'natural', {
    skinSmoothing: 14,
    textureRefinement: 16,
    skinEvenness: 16,
    blemishReduction: 24,
    rednessReduction: 20,
    darkCircleCorrection: 18,
    shineControl: 12,
    eyeBrightening: 14,
    blushIntensity: 10,
    blushColor: '#E39A7E',
    lipIntensity: 12,
    lipColor: '#C68C8A',
    lipFinish: 'tint',
    eyebrows: 12,
  }),
];

export function normalizeBeautySettings(input?: Partial<BeautySettings> | null): BeautySettings {
  return {
    ...DEFAULT_BEAUTY_SETTINGS,
    ...(input || {}),
  };
}
