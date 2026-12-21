import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  ALLOWED_AR_ANCHORS,
  ALLOWED_AR_ANIMATIONS,
  ALLOWED_AR_LAYER_KINDS,
  ALLOWED_AR_TRIGGERS,
  ALLOWED_AR_VARIANTS,
  ALLOWED_AR_WARPS,
  ALLOWED_CATEGORIES,
  ALLOWED_LIGHT_LEAKS,
  ALLOWED_PREVIEW_KEYS,
  checkContentSafety,
  containsUnsafeCodePattern,
  validateAndSanitizeEffectDefinition,
} from './src/services/aiEffectValidator.ts';
import type { AIEffectDefinition } from './src/types/aiEffects.ts';
import {
  MAX_PHOTO_UPLOAD_BYTES,
  getAIPhotoCapabilities,
  handlePhotoAnalyze,
  handlePhotoEdit,
  handlePhotoEnhance,
  handlePhotoUpscale,
} from './server/aiPhotoService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MODEL_NAME = 'gemini-helium';

// Simple in-memory per-IP rate limiter for AI endpoints
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) rateBuckets.delete(k);
    }
  }
  return true;
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractSafeErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
    return { status: 429, message: 'AI generation quota reached temporarily. Please wait a moment and try again.' };
  }
  if (lower.includes('403') || lower.includes('permission') || lower.includes('api key')) {
    return { status: 503, message: 'The AI effect service is not properly configured on this server.' };
  }
  if (lower.includes('timeout') || lower.includes('deadline')) {
    return { status: 504, message: 'AI generation timed out. Please try a shorter prompt.' };
  }
  return { status: 502, message: 'Could not generate an effect from that request. Please try again.' };
}

const EFFECT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['filter', 'ar-lens'] },
    name: { type: 'string' },
    description: { type: 'string' },
    category: { type: 'string', enum: Array.from(ALLOWED_CATEGORIES) },
    tags: {
      type: 'array',
      items: { type: 'string' },
    },
    defaultIntensity: { type: 'number' },
    previewAssetKey: { type: 'string', enum: Array.from(ALLOWED_PREVIEW_KEYS) },
    summary: { type: 'string' },
    filter: {
      type: 'object',
      properties: {
        exposure: { type: 'number' },
        brightness: { type: 'number' },
        contrast: { type: 'number' },
        saturation: { type: 'number' },
        temperature: { type: 'number' },
        tint: { type: 'number' },
        highlights: { type: 'number' },
        shadows: { type: 'number' },
        sepia: { type: 'number' },
        hueRotate: { type: 'number' },
        fade: { type: 'number' },
        grain: { type: 'number' },
        vignette: { type: 'number' },
        sharpness: { type: 'number' },
        bloom: { type: 'number' },
        chromatic: { type: 'number' },
        blur: { type: 'number' },
        focusBlur: { type: 'number' },
        focusRadius: { type: 'number' },
        lightLeak: { type: 'string', enum: Array.from(ALLOWED_LIGHT_LEAKS) },
        colorGradeHex: { type: 'string' },
        colorGradeStrength: { type: 'number' },
        shadowTintHex: { type: 'string' },
        highlightTintHex: { type: 'string' },
      },
      required: [
        'exposure',
        'brightness',
        'contrast',
        'saturation',
        'temperature',
        'tint',
        'highlights',
        'shadows',
        'sepia',
        'hueRotate',
        'fade',
        'grain',
        'vignette',
        'sharpness',
        'bloom',
        'chromatic',
        'blur',
        'focusBlur',
        'focusRadius',
        'lightLeak',
        'colorGradeHex',
        'colorGradeStrength',
        'shadowTintHex',
        'highlightTintHex',
      ],
    },
    ar: {
      type: 'object',
      properties: {
        requiresFaceTracking: { type: 'boolean' },
        warpMode: { type: 'string', enum: Array.from(ALLOWED_AR_WARPS) },
        warpStrength: { type: 'number' },
        layers: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: Array.from(ALLOWED_AR_LAYER_KINDS) },
              variant: { type: 'string', enum: Array.from(ALLOWED_AR_VARIANTS) },
              anchor: { type: 'string', enum: Array.from(ALLOWED_AR_ANCHORS) },
              primaryColor: { type: 'string' },
              secondaryColor: { type: 'string' },
              accentColor: { type: 'string' },
              opacity: { type: 'number' },
              scale: { type: 'number' },
              offsetX: { type: 'number' },
              offsetY: { type: 'number' },
              animation: { type: 'string', enum: Array.from(ALLOWED_AR_ANIMATIONS) },
              animationSpeed: { type: 'number' },
              trigger: { type: 'string', enum: Array.from(ALLOWED_AR_TRIGGERS) },
              particleCount: { type: 'number' },
              depth3D: { type: 'number' },
            },
            required: [
              'kind',
              'variant',
              'anchor',
              'primaryColor',
              'secondaryColor',
              'accentColor',
              'opacity',
              'scale',
              'offsetX',
              'offsetY',
              'animation',
              'animationSpeed',
              'trigger',
              'particleCount',
              'depth3D',
            ],
          },
        },
      },
      required: ['requiresFaceTracking', 'warpMode', 'warpStrength', 'layers'],
    },
  },
  required: [
    'kind',
    'name',
    'description',
    'category',
    'tags',
    'defaultIntensity',
    'previewAssetKey',
    'summary',
    'filter',
  ],
};

const MODERATION_SCHEMA = {
  type: 'object',
  properties: {
    approved: { type: 'boolean' },
    reason: { type: 'string' },
  },
  required: ['approved', 'reason'],
};

const GENERATOR_SYSTEM_INSTRUCTION = `You are VibeVerse Effect Architect. You convert a user's natural-language creative request into a strictly validated parametric JSON effect definition for the VibeVerse safe effects runtime.

Rules:
- NEVER output executable code, scripts, HTML, SVG, URLs, or Markdown. Output strictly valid JSON matching the schema.
- Refuse unsafe, hateful, explicit/NSFW, harassing, self-harm, violent, or culturally derogatory requests by keeping all fields safe or describing a neutral aesthetic.
- Choose kind="filter" for photographic color grading, film looks, lighting, grain, vignette, blur, focus, glow, and mood requests.
- Choose kind="ar-lens" for glasses, sunglasses, animal ears, noses, whiskers, hats, crowns, halos, makeup overlays, masks, 3D decorations, particles, animations, or expression-reactive lenses. You may ALSO include subtle matching filter color grading on AR lenses.
- Numeric ranges:
  - exposure, brightness, contrast, temperature, tint, highlights, shadows: -50 to 50
  - saturation: -100 to 100
  - sepia, grain, vignette, sharpness, bloom, chromatic, focusBlur, defaultIntensity, warpStrength: 0 to 100
  - hueRotate: -180 to 180
  - fade: 0 to 50
  - blur: 0 to 12 (keep subtle for sharp previews)
  - focusRadius: 20 to 80
  - colorGradeStrength: 0 to 50
  - All hex colors MUST be valid 6-digit hex strings like #C4C8CE, #E8B89A, #1B1E23.
- For ar.layers: include 1 to 6 expressive layers using approved kind, variant, anchor, animation, and trigger enums. Use expression triggers (smile, mouthOpen, blink, eyebrowsRaised, kiss) when the user asks for interactive or reactive behavior.
- Use clear, creative names (2-4 words) and concise descriptions (1-2 sentences).
- Pick the best previewAssetKey: "golden" (warm portrait), "night" (urban night/flash), "pastel" (soft daylight), "rooftop" (moody dusk), "coast" (blue-hour landscape), "beauty" (close-up studio portrait for AR lenses/makeup).
- For VibeVerse styling, avoid garish purple/violet themes unless explicitly asked by the user; prefer cinematic, monochrome, silver, amber, teal, emerald, rose, or tasteful color palettes.`;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean(getGenAIClient()) });
  });

  // VibeVerse AI Photo Intelligence routes (binary image transfers + optional masked JSON edit)
  const rawImageParser = express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
    limit: MAX_PHOTO_UPLOAD_BYTES,
  });
  const editJsonParser = express.json({ limit: '16mb' });

  app.get('/api/ai/photo/capabilities', (_req: Request, res: Response) => {
    res.json(getAIPhotoCapabilities());
  });
  app.post('/api/ai/photo/analyze', rawImageParser, (req: Request, res: Response) => {
    void handlePhotoAnalyze(req, res);
  });
  app.post('/api/ai/photo/enhance', rawImageParser, (req: Request, res: Response) => {
    void handlePhotoEnhance(req, res);
  });
  app.post('/api/ai/photo/upscale', rawImageParser, (req: Request, res: Response) => {
    void handlePhotoUpscale(req, res);
  });
  app.post(
    '/api/ai/photo/edit',
    (req: Request, res: Response, next: NextFunction) => {
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (ct.includes('application/json')) {
        editJsonParser(req, res, next);
      } else {
        rawImageParser(req, res, next);
      }
    },
    (req: Request, res: Response) => {
      void handlePhotoEdit(req, res);
    }
  );

  app.get('/VibeVerse.apk', (_req: Request, res: Response) => {
    const candidates = [
      path.resolve(__dirname, 'public', 'VibeVerse.apk'),
      path.resolve(__dirname, 'dist', 'VibeVerse.apk'),
      path.resolve(__dirname, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    ];
    const apkPath = candidates.find((p) => fs.existsSync(p));
    if (!apkPath) {
      res.status(404).json({ error: 'APK file not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="VibeVerse.apk"');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(apkPath);
  });

  app.post('/api/ai/generate-effect', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute before generating again.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const rawMode = body.mode === 'filter' || body.mode === 'ar-lens' ? body.mode : 'auto';
    const currentDefRaw = body.currentDefinition;

    if (rawPrompt.length < 3 || rawPrompt.length > 500) {
      res.status(400).json({ error: 'Please enter a description between 3 and 500 characters.' });
      return;
    }

    if (containsUnsafeCodePattern(rawPrompt)) {
      res.status(400).json({ error: 'Executable code or scripts are not permitted in effect descriptions.' });
      return;
    }

    const safety = checkContentSafety(rawPrompt);
    if (!safety.safe) {
      res.status(422).json({ error: safety.reason || 'Request rejected by content safety filter.' });
      return;
    }

    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI is not configured on this server yet. Please add GEMINI_API_KEY in AI Studio Secrets.',
      });
      return;
    }

    let safeRefinementContext = '';
    if (currentDefRaw) {
      const checked = validateAndSanitizeEffectDefinition(currentDefRaw);
      if (checked.ok) {
        safeRefinementContext = `\nCurrent effect to refine (preserve identity unless asked to change):\n${JSON.stringify(checked.definition)}`;
      }
    }

    const modeInstruction =
      rawMode === 'filter'
        ? 'Required kind: "filter" (do NOT include ar layers).'
        : rawMode === 'ar-lens'
          ? 'Required kind: "ar-lens" (MUST include 1-6 valid parametric ar.layers with local face tracking).'
          : 'Choose kind="filter" or kind="ar-lens" automatically based on the request.';

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: GENERATOR_SYSTEM_INSTRUCTION,
        input: `${modeInstruction}\nUser request: "${rawPrompt}"${safeRefinementContext}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EFFECT_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'The AI returned an empty response. Please try rephrasing your idea.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'The AI output was not valid JSON. Please try again.' });
        return;
      }

      // Enforce requested mode if user explicitly picked one
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && rawMode !== 'auto') {
        (parsed as Record<string, unknown>).kind = rawMode;
      }

      const validated = validateAndSanitizeEffectDefinition(parsed);
      if (!validated.ok) {
        res.status(422).json({ error: validated.error });
        return;
      }

      const summaryRaw =
        parsed && typeof parsed === 'object' && typeof (parsed as Record<string, unknown>).summary === 'string'
          ? String((parsed as Record<string, unknown>).summary).slice(0, 200)
          : `Created ${validated.definition.kind === 'ar-lens' ? 'AR lens' : 'filter'} "${validated.definition.name}".`;

      const summarySafety = checkContentSafety(summaryRaw);
      const summary = summarySafety.safe
        ? summaryRaw
        : `Created ${validated.definition.kind === 'ar-lens' ? 'AR lens' : 'filter'} "${validated.definition.name}".`;

      res.json({
        definition: validated.definition,
        summary,
        moderationStatus: 'approved',
      });
    } catch (err) {
      const { status, message } = extractSafeErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/moderate-effect', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const creatorName = typeof body.creatorName === 'string' ? body.creatorName.trim() : '';
    const validated = validateAndSanitizeEffectDefinition(body.definition);
    if (!validated.ok) {
      res.status(422).json({ approved: false, reason: validated.error });
      return;
    }

    const def: AIEffectDefinition = validated.definition;
    if (creatorName.length < 2 || creatorName.length > 40) {
      res.status(400).json({ approved: false, reason: 'Creator display name must be 2–40 characters.' });
      return;
    }

    const deterministicCheck = checkContentSafety(
      `${creatorName} ${def.name} ${def.description} ${def.tags.join(' ')}`
    );
    if (!deterministicCheck.safe) {
      res.status(422).json({ approved: false, reason: deterministicCheck.reason });
      return;
    }

    const ai = getGenAIClient();
    if (!ai) {
      // Deterministic safety checks already passed; note AI review unavailable
      res.json({
        approved: true,
        reason: 'Passed automated validation checks.',
        definition: def,
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are a strict community safety moderator for a camera effects library. Approve only benign, family-friendly creative effect titles, descriptions, tags, and creator display names. Reject hate speech, harassment, sexual/NSFW content, violence, self-harm, scams, or impersonation.',
        input: JSON.stringify({
          creatorName,
          name: def.name,
          description: def.description,
          category: def.category,
          tags: def.tags,
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MODERATION_SCHEMA,
        },
        store: false,
      });

      const modText = (interaction.output_text || '').trim();
      const modJson = JSON.parse(modText) as { approved?: boolean; reason?: string };
      if (modJson.approved === false) {
        res.status(422).json({
          approved: false,
          reason: String(modJson.reason || 'Content did not meet community guidelines.').slice(0, 200),
        });
        return;
      }

      res.json({
        approved: true,
        reason: 'Approved for public library.',
        definition: def,
      });
    } catch {
      // Fallback strictly to deterministic checks if moderation call fails transiently
      res.json({
        approved: true,
        reason: 'Passed automated validation checks.',
        definition: def,
      });
    }
  });

  // Return clean 404 for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Global error handler for malformed JSON bodies
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.use((_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`VibeVerse server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VibeVerse server:', err);
  process.exit(1);
});
