import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { checkContentSafety, containsUnsafeCodePattern } from '../src/services/aiEffectValidator.ts';
import type {
  AIPhotoAdjustmentPlan,
  AIPhotoAnalysisResult,
  AIPhotoCapabilities,
  AIPhotoSuggestion,
} from '../src/types/aiPhoto.ts';

export const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_PHOTO_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_PROMPT_LENGTH = 500;
const REQUEST_TIMEOUT_MS = 60_000;
const GENERATIVE_TIMEOUT_MS = 180_000;

const PHOTO_RATE_WINDOW_MS = 60_000;
const PHOTO_RATE_MAX = 15;
const photoRateBuckets = new Map<string, number[]>();

export function getPhotoAIConfig() {
  const analysisModel = (process.env.GEMINI_ANALYSIS_MODEL || 'gemini-helium').trim();
  const fastImageModel = (process.env.GEMINI_IMAGE_MODEL_FAST || 'gemini-3.1-flash-lite-image').trim();
  const proImageModel = (process.env.GEMINI_IMAGE_MODEL_PRO || 'gemini-nano-banana-3').trim();
  const generativeImageEnabled = process.env.GEMINI_ENABLE_IMAGE_MODELS === 'true';
  return {
    analysisModel,
    fastImageModel,
    proImageModel,
    generativeImageEnabled,
  };
}

function getClient(apiVersion?: 'v1beta', timeoutMs = REQUEST_TIMEOUT_MS): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getAIPhotoCapabilities(): AIPhotoCapabilities {
  const cfg = getPhotoAIConfig();
  const aiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const generativeReady = aiConfigured && cfg.generativeImageEnabled;
  return {
    aiConfigured,
    analysisModel: cfg.analysisModel,
    fastImageModel: cfg.fastImageModel,
    proImageModel: cfg.proImageModel,
    generativeImageEnabled: generativeReady,
    upscaleEnabled: generativeReady,
    maxUploadBytes: MAX_PHOTO_UPLOAD_BYTES,
    allowedMimeTypes: Array.from(ALLOWED_IMAGE_MIME_TYPES),
    authMode: 'firebase-bearer-optional',
  };
}

function checkPhotoRateLimit(key: string): boolean {
  const now = Date.now();
  const list = (photoRateBuckets.get(key) || []).filter((ts) => now - ts < PHOTO_RATE_WINDOW_MS);
  if (list.length >= PHOTO_RATE_MAX) {
    photoRateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  photoRateBuckets.set(key, list);
  if (photoRateBuckets.size > 500) {
    for (const [k, vals] of photoRateBuckets.entries()) {
      if (vals.every((ts) => now - ts >= PHOTO_RATE_WINDOW_MS)) photoRateBuckets.delete(k);
    }
  }
  return true;
}

function clamp(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function detectImageMimeFromBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function sanitizeAdjustmentPlan(raw: unknown): AIPhotoAdjustmentPlan {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const issuesRaw = Array.isArray(obj.detectedIssues) ? obj.detectedIssues : [];
  const detectedIssues = issuesRaw
    .filter((x): x is string => typeof x === 'string')
    .map((s) => s.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 6);

  return {
    exposure: clamp(obj.exposure, -35, 35, 0),
    contrast: clamp(obj.contrast, -30, 35, 0),
    highlights: clamp(obj.highlights, -45, 25, 0),
    shadows: clamp(obj.shadows, -15, 45, 0),
    temperature: clamp(obj.temperature, -30, 30, 0),
    tint: clamp(obj.tint, -20, 20, 0),
    saturation: clamp(obj.saturation, -25, 25, 0),
    clarity: clamp(obj.clarity, 0, 45, 0),
    sharpness: clamp(obj.sharpness, 0, 60, 0),
    denoiseStrength: clamp(obj.denoiseStrength, 0, 60, 0),
    whiteBalanceNote:
      typeof obj.whiteBalanceNote === 'string'
        ? obj.whiteBalanceNote.trim().slice(0, 120)
        : 'Balanço de branco equilibrado.',
    qualityScore: clamp(obj.qualityScore, 1, 100, 72),
    detectedIssues,
  };
}

function sanitizeSuggestions(raw: unknown): AIPhotoSuggestion[] {
  if (!Array.isArray(raw)) return [];
  const allowedCats = new Set([
    'lighting',
    'color',
    'clarity',
    'noise',
    'composition',
    'background',
    'object',
  ]);
  return raw
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .slice(0, 6)
    .map((s, idx) => ({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 40) : `sug-${idx + 1}`,
      label: typeof s.label === 'string' ? s.label.trim().slice(0, 50) : 'Ajuste sugerido',
      prompt: typeof s.prompt === 'string' ? s.prompt.trim().slice(0, 240) : '',
      category:
        typeof s.category === 'string' && allowedCats.has(s.category)
          ? (s.category as AIPhotoSuggestion['category'])
          : 'lighting',
      reason: typeof s.reason === 'string' ? s.reason.trim().slice(0, 140) : '',
      requiresGenerativeModel: Boolean(s.requiresGenerativeModel),
    }))
    .filter((s) => s.prompt.length > 0);
}

export function isGenerativeEditPrompt(prompt: string): boolean {
  const lower = prompt.toLowerCase();
  const generativeTerms = [
    'remove', 'remover', 'apagar', 'apague', 'tirar', 'tire', 'delete', 'erase',
    'person', 'pessoa', 'pessoas', 'people', 'objeto', 'object', 'crowd', 'multidão',
    'background', 'fundo', 'sky', 'céu', 'sunset', 'pôr do sol', 'beach', 'praia',
    'city', 'cidade', 'replace', 'trocar', 'troque', 'substituir', 'change the background',
    'add ', 'adicionar', 'adicione', 'reflection', 'reflexo', 'reflexos', 'upscale',
    'generate', 'gerar', 'create', 'criar', 'clothes', 'roupa', 'hair', 'cabelo',
    'glasses', 'óculos', 'inpaint', 'expand', 'expandir', 'outpaint',
  ];
  return generativeTerms.some((term) => lower.includes(term));
}

function safeHeaderString(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value).trim().slice(0, maxLen);
  } catch {
    return value.trim().slice(0, maxLen);
  }
}

function extractSafeError(err: unknown): { status: number; code: string; message: string; paidKeyRequired?: boolean } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      message: 'Cota da API Gemini atingida temporariamente. Aguarde alguns instantes ou verifique o plano de faturamento.',
      paidKeyRequired: true,
    };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 503,
      code: 'API_KEY_ERROR',
      message: 'A chave Gemini configurada no servidor não tem permissão para este modelo.',
    };
  }
  if (lower.includes('timeout') || lower.includes('deadline') || lower.includes('abort')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'O processamento da imagem excedeu o tempo limite. Tente novamente com uma conexão mais estável.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Não foi possível concluir a operação com a IA agora. Sua foto original permanece intacta.',
  };
}

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    sceneType: { type: 'string' },
    isPortrait: { type: 'boolean' },
    adjustmentPlan: {
      type: 'object',
      properties: {
        exposure: { type: 'number' },
        contrast: { type: 'number' },
        highlights: { type: 'number' },
        shadows: { type: 'number' },
        temperature: { type: 'number' },
        tint: { type: 'number' },
        saturation: { type: 'number' },
        clarity: { type: 'number' },
        sharpness: { type: 'number' },
        denoiseStrength: { type: 'number' },
        whiteBalanceNote: { type: 'string' },
        qualityScore: { type: 'number' },
        detectedIssues: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'exposure', 'contrast', 'highlights', 'shadows', 'temperature', 'tint',
        'saturation', 'clarity', 'sharpness', 'denoiseStrength',
        'whiteBalanceNote', 'qualityScore', 'detectedIssues',
      ],
    },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          prompt: { type: 'string' },
          category: {
            type: 'string',
            enum: ['lighting', 'color', 'clarity', 'noise', 'composition', 'background', 'object'],
          },
          reason: { type: 'string' },
          requiresGenerativeModel: { type: 'boolean' },
        },
        required: ['id', 'label', 'prompt', 'category', 'reason', 'requiresGenerativeModel'],
      },
    },
  },
  required: ['summary', 'sceneType', 'isPortrait', 'adjustmentPlan', 'suggestions'],
};

const PARAMETRIC_EDIT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    adjustmentPlan: {
      type: 'object',
      properties: {
        exposure: { type: 'number' },
        contrast: { type: 'number' },
        highlights: { type: 'number' },
        shadows: { type: 'number' },
        temperature: { type: 'number' },
        tint: { type: 'number' },
        saturation: { type: 'number' },
        clarity: { type: 'number' },
        sharpness: { type: 'number' },
        denoiseStrength: { type: 'number' },
        whiteBalanceNote: { type: 'string' },
        qualityScore: { type: 'number' },
        detectedIssues: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'exposure', 'contrast', 'highlights', 'shadows', 'temperature', 'tint',
        'saturation', 'clarity', 'sharpness', 'denoiseStrength',
        'whiteBalanceNote', 'qualityScore', 'detectedIssues',
      ],
    },
  },
  required: ['summary', 'adjustmentPlan'],
};

function readUploadedBinary(req: Request, res: Response): { buffer: Buffer; mimeType: string } | null {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    res.status(400).json({ ok: false, code: 'EMPTY_IMAGE', error: 'Nenhuma imagem foi enviada.' });
    return null;
  }
  if (req.body.length > MAX_PHOTO_UPLOAD_BYTES) {
    res.status(413).json({
      ok: false,
      code: 'IMAGE_TOO_LARGE',
      error: `A imagem excede o limite de ${Math.round(MAX_PHOTO_UPLOAD_BYTES / (1024 * 1024))} MB.`,
    });
    return null;
  }
  const detectedMime = detectImageMimeFromBytes(req.body);
  if (!detectedMime || !ALLOWED_IMAGE_MIME_TYPES.has(detectedMime)) {
    res.status(415).json({
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      error: 'Formato de imagem não suportado. Envie JPEG, PNG ou WebP.',
    });
    return null;
  }
  return { buffer: req.body, mimeType: detectedMime };
}

function getCallerKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export async function handlePhotoAnalyze(req: Request, res: Response): Promise<void> {
  if (!checkPhotoRateLimit(getCallerKey(req))) {
    res.status(429).json({ ok: false, code: 'RATE_LIMIT', error: 'Muitas solicitações. Aguarde um minuto.' });
    return;
  }
  const uploaded = readUploadedBinary(req, res);
  if (!uploaded) return;

  const ai = getClient();
  const cfg = getPhotoAIConfig();
  if (!ai) {
    res.status(503).json({
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'A chave Gemini não está configurada no servidor.',
    });
    return;
  }

  try {
    const base64Data = uploaded.buffer.toString('base64');
    const interaction = await ai.interactions.create({
      model: cfg.analysisModel,
      system_instruction:
        'You are VibeVerse Photo Quality Analyst. Inspect the actual photograph carefully and return strictly JSON in Portuguese (pt-BR). ' +
        'Recommend subtle, identity-preserving photographic enhancements (NEVER suggest altering facial identity, body proportions, or skin tone). ' +
        'Only report issues genuinely visible in this image (noise, underexposure, harsh highlights, soft focus, color cast, reflections, distracting background). ' +
        'For suggestions: set requiresGenerativeModel=false for lighting/color/contrast/clarity/noise adjustments, and true for object/person removal or background replacement.',
      input: [
        { type: 'image', mime_type: uploaded.mimeType, data: base64Data },
        {
          type: 'text',
          text: 'Analise esta foto em termos de exposição, contraste, ruído, nitidez, balanço de branco, sombras, altas-luzes e composição. Gere o plano de melhoria conservador preservando identidade e proporções, mais até 4 sugestões práticas específicas para esta imagem.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
      store: false,
    });

    const rawText = (interaction.output_text || '').trim();
    const parsed = JSON.parse(rawText) as Record<string, unknown>;

    const result: AIPhotoAnalysisResult = {
      summary:
        typeof parsed.summary === 'string'
          ? parsed.summary.trim().slice(0, 260)
          : 'Análise concluída com sugestões de melhoria.',
      sceneType:
        typeof parsed.sceneType === 'string' ? parsed.sceneType.trim().slice(0, 60) : 'Foto',
      isPortrait: Boolean(parsed.isPortrait),
      adjustmentPlan: sanitizeAdjustmentPlan(parsed.adjustmentPlan),
      suggestions: sanitizeSuggestions(parsed.suggestions),
      modelUsed: cfg.analysisModel,
      generativeAvailable: cfg.generativeImageEnabled,
    };

    res.json({ ok: true, ...result });
  } catch (err) {
    const safe = extractSafeError(err);
    res.status(safe.status).json({ ok: false, code: safe.code, error: safe.message, paidKeyRequired: safe.paidKeyRequired });
  }
}

export async function handlePhotoEnhance(req: Request, res: Response): Promise<void> {
  if (!checkPhotoRateLimit(getCallerKey(req))) {
    res.status(429).json({ ok: false, code: 'RATE_LIMIT', error: 'Muitas solicitações. Aguarde um minuto.' });
    return;
  }
  const uploaded = readUploadedBinary(req, res);
  if (!uploaded) return;

  const cfg = getPhotoAIConfig();
  const requestedMode = safeHeaderString(req.headers['x-photo-mode'], 30) || 'auto';
  const wantsGenerative = requestedMode === 'generative';

  // Use real Nano Banana image-to-image enhancement ONLY when explicitly enabled on the server
  if (cfg.generativeImageEnabled && (wantsGenerative || requestedMode === 'auto')) {
    const imageAi = getClient('v1beta', GENERATIVE_TIMEOUT_MS);
    if (!imageAi) {
      res.status(503).json({ ok: false, code: 'AI_NOT_CONFIGURED', error: 'Serviço Gemini indisponível.' });
      return;
    }
    try {
      const interaction = await imageAi.interactions.create({
        model: cfg.fastImageModel,
        input: [
          {
            type: 'image',
            mime_type: uploaded.mimeType,
            data: uploaded.buffer.toString('base64'),
          },
          {
            type: 'text',
            text:
              'Enhance this photograph with strict photographic fidelity: improve perceived sharpness, reduce sensor noise, balance exposure, shadows, highlights, white balance, and natural contrast. ' +
              'PRESERVE subject identity, facial features, proportions, skin tone, clothing, original composition, and background objects exactly. Do NOT reinterpret artistically or invent fictional elements.',
          },
        ],
        response_format: { type: 'image' },
        store: false,
      });

      const img = interaction.output_image;
      if (!img?.data) {
        res.status(502).json({
          ok: false,
          code: 'NO_IMAGE_OUTPUT',
          error: 'O modelo não retornou uma imagem aprimorada. Sua foto original permanece intacta.',
        });
        return;
      }

      res.json({
        ok: true,
        kind: 'generative-image',
        modelUsed: cfg.fastImageModel,
        summary: 'Melhoria fotográfica concluída via Gemini preservando identidade e composição.',
        mimeType: img.mime_type || 'image/png',
        imageBase64: img.data,
        isGeneratedDetails: true,
      });
      return;
    } catch (err) {
      const safe = extractSafeError(err);
      res.status(safe.status).json({
        ok: false,
        code: safe.code,
        error: safe.message,
        paidKeyRequired: safe.paidKeyRequired,
      });
      return;
    }
  }

  // If caller explicitly demanded generative pixel synthesis while disabled, report honestly
  if (wantsGenerative && !cfg.generativeImageEnabled) {
    res.status(402).json({
      ok: false,
      code: 'PAID_IMAGE_MODEL_REQUIRED',
      paidKeyRequired: true,
      error:
        'A melhoria generativa pixel-a-pixel (Nano Banana) requer uma chave Gemini com faturamento habilitado no servidor.',
    });
    return;
  }

  // Otherwise run real Gemini multimodal analysis (`gemini-helium`) and return an identity-preserving parametric enhancement plan
  const ai = getClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'A chave Gemini não está configurada no servidor.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: cfg.analysisModel,
      system_instruction:
        'You are VibeVerse Photo Quality Enhancer. Analyze the provided photo and compute conservative, strictly identity-preserving adjustment parameters (exposure, contrast, highlights, shadows, temperature, tint, saturation, clarity, sharpness, denoiseStrength) to be applied at full native resolution on-device. Return strictly JSON in Portuguese (pt-BR).',
      input: [
        { type: 'image', mime_type: uploaded.mimeType, data: uploaded.buffer.toString('base64') },
        {
          type: 'text',
          text: 'Calcule os melhores ajustes fotográficos naturais para melhorar exposição, contraste, ruído, nitidez e balanço de branco desta foto sem alterar identidade facial, tom de pele ou proporções.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PARAMETRIC_EDIT_SCHEMA,
      },
      store: false,
    });

    const parsed = JSON.parse((interaction.output_text || '').trim()) as Record<string, unknown>;
    res.json({
      ok: true,
      kind: 'parametric-plan',
      modelUsed: cfg.analysisModel,
      summary:
        typeof parsed.summary === 'string'
          ? parsed.summary.trim().slice(0, 220)
          : 'Plano de melhoria fotográfica calculado pela IA.',
      adjustmentPlan: sanitizeAdjustmentPlan(parsed.adjustmentPlan),
      isGeneratedDetails: false,
    });
  } catch (err) {
    const safe = extractSafeError(err);
    res.status(safe.status).json({
      ok: false,
      code: safe.code,
      error: safe.message,
      paidKeyRequired: safe.paidKeyRequired,
    });
  }
}

export async function handlePhotoUpscale(req: Request, res: Response): Promise<void> {
  if (!checkPhotoRateLimit(getCallerKey(req))) {
    res.status(429).json({ ok: false, code: 'RATE_LIMIT', error: 'Muitas solicitações. Aguarde um minuto.' });
    return;
  }
  const uploaded = readUploadedBinary(req, res);
  if (!uploaded) return;

  const cfg = getPhotoAIConfig();
  const targetRaw = safeHeaderString(req.headers['x-target-size'], 10).toUpperCase();
  const targetSize: '2K' | '4K' | '8K' =
    targetRaw === '8K' ? '8K' : targetRaw === '4K' ? '4K' : '2K';

  if (!cfg.generativeImageEnabled) {
    res.status(402).json({
      ok: false,
      code: 'PAID_IMAGE_MODEL_REQUIRED',
      paidKeyRequired: true,
      error: `O upscaling real por IA (${targetSize}) via ${cfg.proImageModel} requer uma chave Gemini com faturamento habilitado e GEMINI_ENABLE_IMAGE_MODELS=true no servidor. Não aplicamos redimensionamento artificial.`,
    });
    return;
  }

  const imageAi = getClient('v1beta', GENERATIVE_TIMEOUT_MS);
  if (!imageAi) {
    res.status(503).json({ ok: false, code: 'AI_NOT_CONFIGURED', error: 'Serviço Gemini indisponível.' });
    return;
  }

  try {
    // Official Nano Banana 3 upscale pattern: image block(s) only, NO text block, NO aspect_ratio.
    const interaction = await imageAi.interactions.create({
      model: cfg.proImageModel,
      input: [
        {
          type: 'image',
          mime_type: uploaded.mimeType,
          data: uploaded.buffer.toString('base64'),
        },
      ],
      generation_config: {
        image_config: { task: 'upscale' },
      } as Record<string, unknown>,
      response_format: {
        type: 'image',
        image_size: targetSize,
      } as Record<string, unknown>,
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        ok: false,
        code: 'NO_IMAGE_OUTPUT',
        error: 'O modelo não retornou a imagem em alta resolução.',
      });
      return;
    }

    res.json({
      ok: true,
      kind: 'generative-image',
      modelUsed: cfg.proImageModel,
      summary: `Upscaling ${targetSize} concluído via ${cfg.proImageModel} (detalhes adicionais sintetizados por IA).`,
      mimeType: img.mime_type || 'image/png',
      imageBase64: img.data,
      isGeneratedDetails: true,
    });
  } catch (err) {
    const safe = extractSafeError(err);
    res.status(safe.status).json({
      ok: false,
      code: safe.code,
      error: safe.message,
      paidKeyRequired: safe.paidKeyRequired,
    });
  }
}

export async function handlePhotoEdit(req: Request, res: Response): Promise<void> {
  if (!checkPhotoRateLimit(getCallerKey(req))) {
    res.status(429).json({ ok: false, code: 'RATE_LIMIT', error: 'Muitas solicitações. Aguarde um minuto.' });
    return;
  }

  const cfg = getPhotoAIConfig();
  let imageBuffer: Buffer | null = null;
  let imageMime = '';
  let maskBuffer: Buffer | null = null;
  let prompt = '';
  let modelTier: 'fast' | 'pro' = 'fast';
  let history: string[] = [];

  if (Buffer.isBuffer(req.body)) {
    const uploaded = readUploadedBinary(req, res);
    if (!uploaded) return;
    imageBuffer = uploaded.buffer;
    imageMime = uploaded.mimeType;
    prompt = safeHeaderString(req.headers['x-photo-prompt'], MAX_PROMPT_LENGTH);
    modelTier = safeHeaderString(req.headers['x-model-tier'], 10) === 'pro' ? 'pro' : 'fast';
  } else if (req.body && typeof req.body === 'object') {
    const body = req.body as Record<string, unknown>;
    prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_PROMPT_LENGTH) : '';
    modelTier = body.modelTier === 'pro' ? 'pro' : 'fast';
    if (Array.isArray(body.history)) {
      history = body.history
        .filter((h): h is string => typeof h === 'string')
        .map((h) => h.trim().slice(0, 200))
        .slice(-5);
    }
    if (typeof body.imageBase64 === 'string' && body.imageBase64.length > 0) {
      const clean = body.imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, '');
      const buf = Buffer.from(clean, 'base64');
      if (buf.length > MAX_PHOTO_UPLOAD_BYTES) {
        res.status(413).json({ ok: false, code: 'IMAGE_TOO_LARGE', error: 'Imagem excede o limite de 12 MB.' });
        return;
      }
      const detected = detectImageMimeFromBytes(buf);
      if (!detected || !ALLOWED_IMAGE_MIME_TYPES.has(detected)) {
        res.status(415).json({ ok: false, code: 'UNSUPPORTED_FORMAT', error: 'Formato inválido. Use JPEG, PNG ou WebP.' });
        return;
      }
      imageBuffer = buf;
      imageMime = detected;
    }
    if (typeof body.maskBase64 === 'string' && body.maskBase64.length > 0) {
      const cleanMask = body.maskBase64.replace(/^data:image\/[a-z+]+;base64,/i, '');
      const mBuf = Buffer.from(cleanMask, 'base64');
      if (mBuf.length <= MAX_PHOTO_UPLOAD_BYTES && detectImageMimeFromBytes(mBuf) === 'image/png') {
        maskBuffer = mBuf;
      }
    }
  }

  if (!imageBuffer || !imageMime) {
    res.status(400).json({ ok: false, code: 'EMPTY_IMAGE', error: 'Envie uma foto válida para editar.' });
    return;
  }
  if (prompt.length < 3) {
    res.status(400).json({ ok: false, code: 'INVALID_PROMPT', error: 'Descreva a edição desejada (mínimo 3 caracteres).' });
    return;
  }
  if (containsUnsafeCodePattern(prompt)) {
    res.status(400).json({ ok: false, code: 'UNSAFE_INPUT', error: 'Comandos ou códigos não são permitidos na descrição.' });
    return;
  }
  const safety = checkContentSafety(prompt);
  if (!safety.safe) {
    res.status(422).json({ ok: false, code: 'SAFETY_BLOCKED', error: safety.reason || 'Instrução bloqueada pela moderação.' });
    return;
  }

  const requiresGenerative = Boolean(maskBuffer) || isGenerativeEditPrompt(prompt);

  // Full generative pixel editing with Nano Banana when enabled
  if (cfg.generativeImageEnabled) {
    const selectedModel = maskBuffer || modelTier === 'pro' ? cfg.proImageModel : cfg.fastImageModel;
    const imageAi = getClient('v1beta', GENERATIVE_TIMEOUT_MS);
    if (!imageAi) {
      res.status(503).json({ ok: false, code: 'AI_NOT_CONFIGURED', error: 'Serviço Gemini indisponível.' });
      return;
    }
    try {
      const historyPrefix =
        history.length > 0 ? `Previous edits applied in order: ${history.join(' -> ')}.\n` : '';
      const inputBlocks: Array<Record<string, unknown>> = [
        {
          type: 'image',
          mime_type: imageMime,
          data: imageBuffer.toString('base64'),
          ...(maskBuffer
            ? { annotations: [{ type: 'image_metadata', reference_type: 'base_image' }] }
            : {}),
        },
      ];
      if (maskBuffer) {
        inputBlocks.push({
          type: 'image',
          mime_type: 'image/png',
          data: maskBuffer.toString('base64'),
          annotations: [{ type: 'image_metadata', reference_type: 'mask' }],
        });
      }
      inputBlocks.push({
        type: 'text',
        text: `${historyPrefix}User instruction: ${prompt}\nPreserve subject identity, proportions, and unrequested areas faithfully. Return the edited photograph.`,
      });

      const interaction = await imageAi.interactions.create({
        model: selectedModel,
        input: inputBlocks as never,
        response_format: { type: 'image' },
        store: false,
      });

      const img = interaction.output_image;
      if (!img?.data) {
        res.status(502).json({
          ok: false,
          code: 'NO_IMAGE_OUTPUT',
          error: 'O modelo não retornou uma imagem editada. Tente reformular a instrução.',
        });
        return;
      }

      res.json({
        ok: true,
        kind: 'generative-image',
        modelUsed: selectedModel,
        summary: `Edição aplicada com ${selectedModel}.`,
        mimeType: img.mime_type || 'image/png',
        imageBase64: img.data,
        interactionId: interaction.id,
        isGeneratedDetails: true,
      });
      return;
    } catch (err) {
      const safe = extractSafeError(err);
      res.status(safe.status).json({
        ok: false,
        code: safe.code,
        error: safe.message,
        paidKeyRequired: safe.paidKeyRequired,
      });
      return;
    }
  }

  // If the request requires pixel synthesis (object/person removal, background replacement, mask edit), fail honestly
  if (requiresGenerative) {
    res.status(402).json({
      ok: false,
      code: 'PAID_IMAGE_MODEL_REQUIRED',
      paidKeyRequired: true,
      error:
        'Edições generativas (remover objetos/pessoas, trocar fundo, máscara localizada ou adicionar elementos) exigem uma chave Gemini com faturamento habilitado e GEMINI_ENABLE_IMAGE_MODELS=true no servidor.',
    });
    return;
  }

  // For tonal/lighting/color/sharpness prompts, translate via `gemini-helium` to a validated parametric adjustment plan applied at native resolution
  const ai = getClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'A chave Gemini não está configurada no servidor.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: cfg.analysisModel,
      system_instruction:
        'You convert natural-language photo lighting/color/contrast/sharpness edit requests into validated parametric adjustments to be applied on-device at full original resolution. Preserve identity and composition. Return strictly JSON in Portuguese (pt-BR).',
      input: [
        { type: 'image', mime_type: imageMime, data: imageBuffer.toString('base64') },
        {
          type: 'text',
          text: `Instrução de ajuste tonal/cor do usuário: "${prompt}". Calcule apenas parâmetros de luz, contraste, sombras, altas-luzes, temperatura, matiz, saturação, claridade, nitidez e redução de ruído.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PARAMETRIC_EDIT_SCHEMA,
      },
      store: false,
    });

    const parsed = JSON.parse((interaction.output_text || '').trim()) as Record<string, unknown>;
    res.json({
      ok: true,
      kind: 'parametric-plan',
      modelUsed: cfg.analysisModel,
      summary:
        typeof parsed.summary === 'string'
          ? parsed.summary.trim().slice(0, 220)
          : 'Ajuste tonal aplicado em resolução original.',
      adjustmentPlan: sanitizeAdjustmentPlan(parsed.adjustmentPlan),
      isGeneratedDetails: false,
    });
  } catch (err) {
    const safe = extractSafeError(err);
    res.status(safe.status).json({
      ok: false,
      code: safe.code,
      error: safe.message,
      paidKeyRequired: safe.paidKeyRequired,
    });
  }
}
