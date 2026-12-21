import type {
  LocalImageAdjustments,
  ParsedCommandItem,
  ParsedLocalCommand,
} from '../../types/localImaging';

function normalizePt(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function detectIntensity(clause: string): {
  kind: 'subtle' | 'moderate' | 'strong';
  mult: number;
} {
  if (/\b(um pouco|levemente|pouco|suavemente|suave|sutil|de leve|discreto)\b/.test(clause)) {
    return { kind: 'subtle', mult: 0.6 };
  }
  if (/\b(muito|bastante|bem mais|bem |forte|intenso|fortemente|maximo)\b/.test(clause)) {
    return { kind: 'strong', mult: 1.5 };
  }
  return { kind: 'moderate', mult: 1.0 };
}

interface CommandRule {
  id: string;
  label: string;
  pattern: RegExp;
  apply: (mult: number) => Partial<LocalImageAdjustments>;
}

const GENERATIVE_UNSUPPORTED_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /\b(remov|apag|tir|delet)\w*\s+(a\s+|o\s+|as\s+|os\s+|um\s+|uma\s+)?(pessoa|pessoas|objeto|objetos|carro|carros|poste|lixo|multidao|gente|alguem|reflexo)/,
    label: 'Remover pessoas ou objetos específicos',
  },
  {
    pattern: /\b(troc|substitu|mud)\w*\s+(o\s+|a\s+)?(fundo|ceu|paisagem|cenario|roupa|cabelo)/,
    label: 'Trocar fundo, céu ou cenário',
  },
  {
    pattern: /\b(ger|cri|adicion|inser|invent|desenh)\w*\s+(um\s+|uma\s+|o\s+|a\s+)?(fundo|ceu|por do sol|praia|cidade|objeto|pessoa|arvore|nuvem|imagem|elemento)/,
    label: 'Gerar ou adicionar novos elementos na cena',
  },
  {
    pattern: /\b(reconstru|restaur)\w*\s+(rosto|pessoa|olhos|cabelo)/,
    label: 'Reconstruir rostos ou pessoas ausentes',
  },
  {
    pattern: /\b(super resolucao|ai upscale|gerar detalhes|inventar detalhes)/,
    label: 'Super-resolução generativa por IA',
  },
];

const LOCAL_COMMAND_RULES: CommandRule[] = [
  {
    id: 'face-light',
    label: 'Iluminação do rosto',
    pattern: /\b(iluminacao do rosto|iluminar (o )?rosto|rosto mais claro|clarear (o )?rosto|luz no rosto)\b/,
    apply: (m) => ({
      exposure: Math.round(10 * m),
      shadows: Math.round(18 * m),
      highlights: Math.round(-6 * m),
    }),
  },
  {
    id: 'brighter',
    label: 'Mais clara / exposição',
    pattern: /\b(mais clar[ao]|clarear|aument\w* (o )?brilho|aument\w* (a )?exposicao|mais luz|menos escur[ao]|iluminar)\b/,
    apply: (m) => ({
      exposure: Math.round(14 * m),
      brightness: Math.round(8 * m),
      shadows: Math.round(14 * m),
    }),
  },
  {
    id: 'reduce-highlights',
    label: 'Reduzir brilho excessivo',
    pattern: /\b(reduz\w* (o )?brilho|menos brilho|altas[\s-]?luzes|estourad[ao]|recuper\w* (a )?luz|diminu\w* (o )?brilho)\b/,
    apply: (m) => ({
      highlights: Math.round(-28 * m),
      exposure: Math.round(-8 * m),
    }),
  },
  {
    id: 'darker',
    label: 'Mais escura',
    pattern: /\b(mais escur[ao]|escurecer|diminu\w* (a )?exposicao|reduz\w* (a )?luz|abaix\w* (a )?exposicao)\b/,
    apply: (m) => ({
      exposure: Math.round(-14 * m),
      brightness: Math.round(-8 * m),
    }),
  },
  {
    id: 'shadows-lift',
    label: 'Abrir sombras',
    pattern: /\b(clarear (as )?sombras|abrir (as )?sombras|levantar (as )?sombras|recuperar (as )?sombras|mais detalhes nas sombras|suavizar (as )?sombras)\b/,
    apply: (m) => ({
      shadows: Math.round(24 * m),
    }),
  },
  {
    id: 'sharpen',
    label: 'Melhorar nitidez',
    pattern: /\b(nitid[ao]|nitidez|mais foco|focar|realc\w* (os )?detalhes|mais detalhes|definicao)\b/,
    apply: (m) => ({
      sharpness: Math.round(24 * m),
      detailEnhancement: Math.round(14 * m),
    }),
  },
  {
    id: 'denoise',
    label: 'Reduzir ruído',
    pattern: /\b(ruido|granulacao|granulad[ao]|limpar imagem|menos ruido|suavizar ruido)\b/,
    apply: (m) => ({
      noiseReduction: Math.round(28 * m),
    }),
  },
  {
    id: 'contrast-up',
    label: 'Aumentar contraste',
    pattern: /\b(mais contraste|aument\w* (o )?contraste|melhor\w* (o )?contraste|contraste)\b/,
    apply: (m) => ({
      contrast: Math.round(14 * m),
      localContrast: Math.round(10 * m),
    }),
  },
  {
    id: 'contrast-down',
    label: 'Reduzir contraste',
    pattern: /\b(menos contraste|reduz\w* (o )?contraste|diminu\w* (o )?contraste)\b/,
    apply: (m) => ({
      contrast: Math.round(-14 * m),
    }),
  },
  {
    id: 'natural-colors',
    label: 'Cores naturais',
    pattern: /\b(cores (mais )?naturais|cor natural|equilibr\w* (as )?cores|corrig\w* (as )?cores|balanco de branco|neutro)\b/,
    apply: (m) => ({
      whiteBalance: Math.round(45 * m),
      colorCorrection: Math.round(40 * m),
      saturation: 4,
    }),
  },
  {
    id: 'warmer',
    label: 'Temperatura mais quente',
    pattern: /\b(esquent|mais quente|tom quente|dourad[ao]|mais amarel[ao])\b/,
    apply: (m) => ({
      temperature: Math.round(12 * m),
    }),
  },
  {
    id: 'cooler',
    label: 'Temperatura mais fria',
    pattern: /\b(esfri|mais fri[ao]|tom frio|mais azulad[ao])\b/,
    apply: (m) => ({
      temperature: Math.round(-12 * m),
    }),
  },
  {
    id: 'desaturate',
    label: 'Menos saturada',
    pattern: /\b(menos saturad[ao]|reduz\w* (a )?saturacao|diminu\w* (a )?saturacao|cores mais suaves|menos cor)\b/,
    apply: (m) => ({
      saturation: Math.round(-18 * m),
    }),
  },
  {
    id: 'saturate',
    label: 'Cores mais vibrantes',
    pattern: /\b(mais saturad[ao]|mais cor|cores vibrantes|cores vivas|aument\w* (a )?saturacao|vibrante)\b/,
    apply: (m) => ({
      saturation: Math.round(16 * m),
    }),
  },
  {
    id: 'vignette',
    label: 'Vinheta suave',
    pattern: /\b(vinheta|bordas escuras|escurecer bordas)\b/,
    apply: (m) => ({
      vignette: Math.round(24 * m),
    }),
  },
];

function mergePatch(
  target: Partial<LocalImageAdjustments>,
  incoming: Partial<LocalImageAdjustments>
): void {
  const numKeys: Array<keyof LocalImageAdjustments> = [
    'exposure',
    'brightness',
    'contrast',
    'highlights',
    'shadows',
    'whiteBalance',
    'colorCorrection',
    'saturation',
    'sharpness',
    'noiseReduction',
    'localContrast',
    'temperature',
    'tint',
    'vignette',
    'detailEnhancement',
  ];
  for (const key of numKeys) {
    const val = incoming[key];
    if (typeof val !== 'number') continue;
    const prev = (target[key] as number | undefined) ?? 0;
    (target as Record<string, number>)[key] = prev + val;
  }
}

function clampAdjustmentPatch(patch: Partial<LocalImageAdjustments>): void {
  const bounds: Record<string, [number, number]> = {
    exposure: [-50, 50],
    brightness: [-40, 40],
    contrast: [-40, 50],
    highlights: [-60, 40],
    shadows: [-40, 60],
    whiteBalance: [0, 100],
    colorCorrection: [0, 100],
    saturation: [-60, 50],
    sharpness: [0, 80],
    noiseReduction: [0, 80],
    localContrast: [0, 60],
    temperature: [-40, 40],
    tint: [-35, 35],
    vignette: [0, 70],
    detailEnhancement: [0, 60],
  };
  for (const [key, [min, max]] of Object.entries(bounds)) {
    const v = (patch as Record<string, unknown>)[key];
    if (typeof v === 'number') {
      (patch as Record<string, number>)[key] = clamp(Math.round(v), min, max);
    }
  }
}

/**
 * Deterministic offline Portuguese command parser.
 * Maps supported photographic instructions to real local image-processing parameters.
 * Clearly flags unsupported generative requests instead of pretending to be an LLM or routing to cloud APIs.
 */
export function parseLocalEditingCommand(rawInput: string): ParsedLocalCommand {
  const cleaned = rawInput.trim();
  if (!cleaned) {
    return {
      ok: false,
      adjustmentsPatch: {},
      matchedCommands: [],
      unsupportedGenerativeRequests: [],
      unmatchedSegments: [],
      summary: 'Digite um comando simples em português (ex.: "Deixe a foto mais clara e nítida").',
      requiresRephrase: true,
    };
  }

  const normalizedFull = normalizePt(cleaned);
  const segments = normalizedFull
    .split(/\s*(?:,|;|\be\b|\bmas\b|\btambem\b)\s*/g)
    .map((s) => s.trim())
    .filter(Boolean);

  const adjustmentsPatch: Partial<LocalImageAdjustments> = {};
  const matchedCommands: ParsedCommandItem[] = [];
  const unsupportedGenerativeRequests: string[] = [];
  const unmatchedSegments: string[] = [];

  for (const seg of segments) {
    let segMatchedUnsupported = false;
    for (const gen of GENERATIVE_UNSUPPORTED_PATTERNS) {
      if (gen.pattern.test(seg)) {
        if (!unsupportedGenerativeRequests.includes(gen.label)) {
          unsupportedGenerativeRequests.push(gen.label);
        }
        segMatchedUnsupported = true;
      }
    }
    if (segMatchedUnsupported) continue;

    const { kind, mult } = detectIntensity(seg);
    let segMatchedRule = false;
    for (const rule of LOCAL_COMMAND_RULES) {
      if (rule.pattern.test(seg)) {
        const patch = rule.apply(mult);
        mergePatch(adjustmentsPatch, patch);
        matchedCommands.push({
          phrase: seg,
          label: rule.label,
          intensity: kind,
          patch,
        });
        segMatchedRule = true;
      }
    }

    if (!segMatchedRule) {
      unmatchedSegments.push(seg);
    }
  }

  clampAdjustmentPatch(adjustmentsPatch);

  if (matchedCommands.length === 0) {
    const summary =
      unsupportedGenerativeRequests.length > 0
        ? `Esta operação requer IA generativa não disponível localmente (${unsupportedGenerativeRequests.join(', ')}). Nenhum dado foi enviado para a nuvem.`
        : 'Não entendi este comando localmente. Tente frases como "mais clara", "melhore a nitidez", "reduza o ruído", "cores naturais" ou "mais quente".';
    return {
      ok: false,
      adjustmentsPatch: {},
      matchedCommands: [],
      unsupportedGenerativeRequests,
      unmatchedSegments,
      summary,
      requiresRephrase: true,
    };
  }

  const labels = matchedCommands.map((c) => c.label).join(', ');
  const extraWarning =
    unsupportedGenerativeRequests.length > 0
      ? ` Ignorado (requer IA generativa ausente localmente): ${unsupportedGenerativeRequests.join(', ')}.`
      : '';

  return {
    ok: true,
    adjustmentsPatch,
    matchedCommands,
    unsupportedGenerativeRequests,
    unmatchedSegments,
    summary: `Aplicado localmente: ${labels}.${extraWarning}`,
    requiresRephrase: false,
  };
}
