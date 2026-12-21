import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import {
  MAX_PHOTO_UPLOAD_BYTES,
  detectImageMimeFromBytes,
  getAIPhotoCapabilities,
  handlePhotoAnalyze,
  handlePhotoEdit,
  handlePhotoEnhance,
  handlePhotoUpscale,
  isGenerativeEditPrompt,
  sanitizeAdjustmentPlan,
} from '../../server/aiPhotoService.ts';
import { DEFAULT_LOCAL_ENHANCE_PLAN } from '../services/localPhotoEnhancer.ts';
import {
  deletePhotoVersionRecord,
  hasAICloudConsent,
  loadPhotoVersions,
  savePhotoVersionRecord,
  setAICloudConsent,
} from '../services/aiPhotoService.ts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeJpegSample(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
  ]);
}

function makePngSample(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
}

function makeWebpSample(): Buffer {
  return Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
  ]);
}

function mockRes() {
  let statusCode = 200;
  let body: Record<string, unknown> = {};
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: Record<string, unknown>) {
      body = payload;
      return res;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

function mockReq(options: {
  body?: unknown;
  headers?: Record<string, string>;
  ip?: string;
}): Request {
  return {
    body: options.body,
    headers: options.headers || {},
    ip: options.ip || `10.0.0.${Math.floor(Math.random() * 200) + 1}`,
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as Request;
}

describe('VibeVerse AI Photo Enhancement & Editing (Addendum A)', () => {
  beforeEach(() => {
    delete process.env.GEMINI_ENABLE_IMAGE_MODELS;
    delete process.env.GEMINI_API_KEY;
    const mem = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mem,
      configurable: true,
      writable: true,
    });
  });

  it('1. detects JPEG magic bytes accurately', () => {
    assert.equal(detectImageMimeFromBytes(makeJpegSample()), 'image/jpeg');
  });

  it('2. detects PNG magic bytes accurately', () => {
    assert.equal(detectImageMimeFromBytes(makePngSample()), 'image/png');
  });

  it('3. detects WebP magic bytes accurately', () => {
    assert.equal(detectImageMimeFromBytes(makeWebpSample()), 'image/webp');
  });

  it('4. rejects SVG, GIF, text, and short buffers', () => {
    assert.equal(detectImageMimeFromBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
    assert.equal(detectImageMimeFromBytes(Buffer.from('GIF89a......')), null);
    assert.equal(detectImageMimeFromBytes(Buffer.from('abc')), null);
  });

  it('5. clamps out-of-range adjustment plan values and handles NaN', () => {
    const plan = sanitizeAdjustmentPlan({
      exposure: 999,
      contrast: -500,
      highlights: Number.NaN,
      shadows: 200,
      temperature: -999,
      tint: 80,
      saturation: 90,
      clarity: -20,
      sharpness: 500,
      denoiseStrength: 120,
      qualityScore: 0,
      detectedIssues: ['ruído', '', 42, 'subexposição'],
    });
    assert.equal(plan.exposure, 35);
    assert.equal(plan.contrast, -30);
    assert.equal(plan.highlights, 0);
    assert.equal(plan.shadows, 45);
    assert.equal(plan.temperature, -30);
    assert.equal(plan.tint, 20);
    assert.equal(plan.saturation, 25);
    assert.equal(plan.clarity, 0);
    assert.equal(plan.sharpness, 60);
    assert.equal(plan.denoiseStrength, 60);
    assert.equal(plan.qualityScore, 1);
    assert.deepEqual(plan.detectedIssues, ['ruído', 'subexposição']);
  });

  it('6. distinguishes generative edit prompts from tonal adjustments', () => {
    assert.equal(isGenerativeEditPrompt('Remover pessoa no fundo'), true);
    assert.equal(isGenerativeEditPrompt('Trocar o fundo por pôr do sol na praia'), true);
    assert.equal(isGenerativeEditPrompt('Apagar reflexos no vidro'), true);
    assert.equal(isGenerativeEditPrompt('Deixar a foto um pouco mais quente e nítida'), false);
    assert.equal(isGenerativeEditPrompt('Suavizar sombras e aumentar contraste'), false);
  });

  it('7. reports capabilities accurately without exposing any secret keys', () => {
    process.env.GEMINI_API_KEY = 'secret-test-value';
    const caps = getAIPhotoCapabilities();
    assert.equal(caps.aiConfigured, true);
    assert.equal(caps.generativeImageEnabled, false);
    assert.equal(caps.upscaleEnabled, false);
    assert.equal(caps.analysisModel, 'gemini-helium');
    assert.equal(caps.maxUploadBytes, MAX_PHOTO_UPLOAD_BYTES);
    assert.equal(JSON.stringify(caps).includes('secret-test-value'), false);
  });

  it('8. returns honest HTTP 402 for upscale when paid image models are disabled', async () => {
    const req = mockReq({ body: makeJpegSample(), headers: { 'x-target-size': '4K' } });
    const out = mockRes();
    await handlePhotoUpscale(req, out.res);
    assert.equal(out.getStatus(), 402);
    assert.equal(out.getBody().code, 'PAID_IMAGE_MODEL_REQUIRED');
    assert.equal(out.getBody().paidKeyRequired, true);
  });

  it('9. returns honest HTTP 402 for explicit generative enhancement when disabled', async () => {
    const req = mockReq({ body: makeJpegSample(), headers: { 'x-photo-mode': 'generative' } });
    const out = mockRes();
    await handlePhotoEnhance(req, out.res);
    assert.equal(out.getStatus(), 402);
    assert.equal(out.getBody().code, 'PAID_IMAGE_MODEL_REQUIRED');
  });

  it('10. returns honest HTTP 402 for object removal / background replacement edits when disabled', async () => {
    const req = mockReq({
      body: makeJpegSample(),
      headers: { 'x-photo-prompt': encodeURIComponent('Remover pessoa atrás de mim') },
    });
    const out = mockRes();
    await handlePhotoEdit(req, out.res);
    assert.equal(out.getStatus(), 402);
    assert.equal(out.getBody().code, 'PAID_IMAGE_MODEL_REQUIRED');
  });

  it('11. blocks unsafe script/code patterns in edit prompts', async () => {
    const req = mockReq({
      body: makeJpegSample(),
      headers: { 'x-photo-prompt': encodeURIComponent('<script>alert(1)</script> melhorar luz') },
    });
    const out = mockRes();
    await handlePhotoEdit(req, out.res);
    assert.equal(out.getStatus(), 400);
    assert.equal(out.getBody().code, 'UNSAFE_INPUT');
  });

  it('12. blocks empty image payloads with HTTP 400', async () => {
    const req = mockReq({ body: Buffer.alloc(0) });
    const out = mockRes();
    await handlePhotoAnalyze(req, out.res);
    assert.equal(out.getStatus(), 400);
    assert.equal(out.getBody().code, 'EMPTY_IMAGE');
  });

  it('13. blocks oversized payloads (>12 MB) with HTTP 413', async () => {
    const big = Buffer.alloc(MAX_PHOTO_UPLOAD_BYTES + 16);
    big[0] = 0xff;
    big[1] = 0xd8;
    big[2] = 0xff;
    const req = mockReq({ body: big });
    const out = mockRes();
    await handlePhotoEnhance(req, out.res);
    assert.equal(out.getStatus(), 413);
    assert.equal(out.getBody().code, 'IMAGE_TOO_LARGE');
  });

  it('14. blocks unsupported binary payloads with HTTP 415', async () => {
    const req = mockReq({ body: Buffer.from('not-an-image-payload-at-all') });
    const out = mockRes();
    await handlePhotoAnalyze(req, out.res);
    assert.equal(out.getStatus(), 415);
    assert.equal(out.getBody().code, 'UNSUPPORTED_FORMAT');
  });

  it('15. enforces per-IP rate limiting with HTTP 429', async () => {
    const fixedIp = '192.0.2.250';
    let hit429 = false;
    for (let i = 0; i < 18; i++) {
      const req = mockReq({ body: Buffer.alloc(0), ip: fixedIp });
      const out = mockRes();
      await handlePhotoAnalyze(req, out.res);
      if (out.getStatus() === 429) {
        hit429 = true;
        assert.equal(out.getBody().code, 'RATE_LIMIT');
        break;
      }
    }
    assert.equal(hit429, true);
  });

  it('16. returns explicit 503 when Gemini API key is absent for tonal analysis', async () => {
    const req = mockReq({ body: makePngSample() });
    const out = mockRes();
    await handlePhotoAnalyze(req, out.res);
    assert.equal(out.getStatus(), 503);
    assert.equal(out.getBody().code, 'AI_NOT_CONFIGURED');
  });

  it('17. persists explicit cloud privacy consent accurately', () => {
    assert.equal(hasAICloudConsent(), false);
    setAICloudConsent(true);
    assert.equal(hasAICloudConsent(), true);
    setAICloudConsent(false);
    assert.equal(hasAICloudConsent(), false);
  });

  it('18. manages non-destructive photo version records linked to rootMediaId', () => {
    savePhotoVersionRecord({
      id: 'v1',
      rootMediaId: 'orig-101',
      parentVersionId: null,
      mediaId: 'enh-101',
      kind: 'enhanced-ai',
      label: 'Melhorada',
      modelUsed: 'gemini-helium',
      width: 1920,
      height: 2560,
      mimeType: 'image/jpeg',
      sizeBytes: 245000,
      createdAt: 1000,
      isGeneratedDetails: false,
    });
    savePhotoVersionRecord({
      id: 'v2',
      rootMediaId: 'orig-101',
      parentVersionId: 'v1',
      mediaId: 'enh-102',
      kind: 'enhanced-local',
      label: 'Local',
      width: 1920,
      height: 2560,
      mimeType: 'image/jpeg',
      sizeBytes: 250000,
      createdAt: 2000,
      isGeneratedDetails: false,
    });
    assert.equal(loadPhotoVersions('orig-101').length, 2);
    assert.equal(loadPhotoVersions('other').length, 0);
    deletePhotoVersionRecord('v1');
    const remaining = loadPhotoVersions('orig-101');
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, 'v2');
  });

  it('19. keeps DEFAULT_LOCAL_ENHANCE_PLAN within conservative safe bounds', () => {
    assert.ok(DEFAULT_LOCAL_ENHANCE_PLAN.exposure >= -35 && DEFAULT_LOCAL_ENHANCE_PLAN.exposure <= 35);
    assert.ok(DEFAULT_LOCAL_ENHANCE_PLAN.sharpness >= 0 && DEFAULT_LOCAL_ENHANCE_PLAN.sharpness <= 60);
    assert.ok(DEFAULT_LOCAL_ENHANCE_PLAN.denoiseStrength >= 0 && DEFAULT_LOCAL_ENHANCE_PLAN.denoiseStrength <= 60);
  });

  it('20. ensures exact post-capture copy, AI Studio mounting, and zero client secrets', () => {
    const pillSrc = fs.readFileSync(
      path.resolve('src/components/camera/PostCaptureEnhancePill.tsx'),
      'utf8'
    );
    assert.ok(pillSrc.includes('Melhorar qualidade?'));
    assert.ok(pillSrc.includes('>Sim<') || pillSrc.includes('Sim'));

    const cameraSrc = fs.readFileSync(path.resolve('src/components/CameraView.tsx'), 'utf8');
    assert.ok(cameraSrc.includes('<PostCaptureEnhancePill'));
    assert.ok(cameraSrc.includes('<LensSwitcherBar'));
    assert.ok(cameraSrc.indexOf('<PostCaptureEnhancePill') < cameraSrc.indexOf('<LensSwitcherBar'));

    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('<VibeVerseAIStudio'));

    const clientServiceSrc = fs.readFileSync(path.resolve('src/services/aiPhotoService.ts'), 'utf8');
    assert.equal(clientServiceSrc.includes('GEMINI_API_KEY'), false);
    assert.equal(clientServiceSrc.includes('VITE_GEMINI'), false);
  });
});
