import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyzeImagePixels } from '../services/imaging/ImageAnalysisService.ts';
import { applyEdgePreservingNoiseReduction } from '../services/imaging/ImageNoiseReduction.ts';
import { applyColorAndToneCorrections } from '../services/imaging/ImageColorCorrection.ts';
import { applyNaturalSharpeningAndDetail } from '../services/imaging/ImageSharpening.ts';
import { getUpscaleMethodLabel, resampleImagePixels } from '../services/imaging/ImageUpscaling.ts';
import { parseLocalEditingCommand } from '../services/imaging/LocalEditingCommandParser.ts';
import { processImagePixelsCPU } from '../services/imaging/ImageAdjustmentPipeline.ts';
import {
  getImagingProfileBudget,
  mapAdaptiveProfileToImagingProfile,
} from '../services/imaging/ImageProcessingCapabilities.ts';
import { NEUTRAL_LOCAL_ADJUSTMENTS } from '../types/localImaging.ts';

function makeSolidImage(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = 255;
  }
  return buf;
}

function makeEdgeImage(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = x < w / 2 ? 40 : 210;
      const i = (y * w + x) * 4;
      buf[i] = v;
      buf[i + 1] = v;
      buf[i + 2] = v;
      buf[i + 3] = 255;
    }
  }
  return buf;
}

function makeNoisyFlatImage(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Deterministic checkerboard grain around mid-gray
      const n = ((x * 7 + y * 13) % 21) - 10;
      const v = Math.max(0, Math.min(255, 128 + n * 2));
      const i = (y * w + x) * 4;
      buf[i] = v;
      buf[i + 1] = v;
      buf[i + 2] = v;
      buf[i + 3] = 255;
    }
  }
  return buf;
}

function computeVariance(data: Uint8ClampedArray): number {
  let sum = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) sum += data[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < data.length; i += 4) {
    const d = data[i] - mean;
    sq += d * d;
  }
  return sq / n;
}

describe('VibeVerse Local Photo Intelligence (100% On-Device)', () => {
  it('1. analyzes dark underexposed image and recommends positive exposure/shadows', () => {
    const dark = makeSolidImage(48, 48, 35, 35, 35);
    const report = analyzeImagePixels(dark, 48, 48);
    assert.equal(report.isUnderexposed, true);
    assert.ok(report.recommendedAdjustments.exposure > 0);
    assert.ok(report.recommendedAdjustments.shadows > 0);
    assert.equal(report.histogram.length, 256);
  });

  it('2. analyzes overexposed clipped image and reports honest limitation', () => {
    const bright = makeSolidImage(48, 48, 253, 253, 253);
    const report = analyzeImagePixels(bright, 48, 48);
    assert.equal(report.isOverexposed, true);
    assert.ok(report.highlightClipPct > 90);
    assert.ok(report.recommendedAdjustments.highlights < 0);
    assert.ok(report.limitations.length > 0);
  });

  it('3. detects low-contrast flat image and recommends contrast boost', () => {
    const flat = makeSolidImage(48, 48, 125, 125, 125);
    const report = analyzeImagePixels(flat, 48, 48);
    assert.equal(report.isLowContrast, true);
    assert.ok(report.recommendedAdjustments.contrast > 0);
  });

  it('4. detects noisy image and keeps sharpening conservative', () => {
    const noisy = makeNoisyFlatImage(64, 64);
    const report = analyzeImagePixels(noisy, 64, 64);
    assert.equal(report.isNoisy, true);
    assert.ok(report.recommendedAdjustments.noiseReduction >= 14);
    assert.ok(report.recommendedAdjustments.sharpness <= 12);
  });

  it('5. detects warm and cool color casts accurately', () => {
    const warm = makeSolidImage(48, 48, 180, 120, 90);
    const cool = makeSolidImage(48, 48, 90, 120, 180);
    const rWarm = analyzeImagePixels(warm, 48, 48);
    const rCool = analyzeImagePixels(cool, 48, 48);
    assert.equal(rWarm.colorCast, 'warm');
    assert.ok(rWarm.recommendedAdjustments.temperature < 0);
    assert.equal(rCool.colorCast, 'cool');
    assert.ok(rCool.recommendedAdjustments.temperature > 0);
  });

  it('6. exposure and brightness adjustments lighten pixels measurably', () => {
    const px = makeSolidImage(32, 32, 80, 80, 80);
    applyColorAndToneCorrections(px, 32, 32, {
      ...NEUTRAL_LOCAL_ADJUSTMENTS,
      exposure: 20,
      brightness: 10,
    });
    assert.ok(px[0] > 110);
  });

  it('7. highlight recovery lowers bright pixels without crushing midtones', () => {
    const px = makeSolidImage(16, 16, 235, 235, 235);
    applyColorAndToneCorrections(px, 16, 16, {
      ...NEUTRAL_LOCAL_ADJUSTMENTS,
      highlights: -40,
    });
    assert.ok(px[0] < 230 && px[0] > 180);
  });

  it('8. gray-world white balance reduces strong color cast', () => {
    const px = makeSolidImage(32, 32, 160, 120, 95);
    const beforeSpread = Math.abs(px[0] - px[2]);
    applyColorAndToneCorrections(px, 32, 32, {
      ...NEUTRAL_LOCAL_ADJUSTMENTS,
      whiteBalance: 80,
    });
    const afterSpread = Math.abs(px[0] - px[2]);
    assert.ok(afterSpread < beforeSpread);
  });

  it('9. edge-preserving noise reduction lowers flat variance while preserving sharp edges', () => {
    const noisy = makeNoisyFlatImage(40, 40);
    const varBefore = computeVariance(noisy);
    applyEdgePreservingNoiseReduction(noisy, 40, 40, 60, { radius: 1 });
    const varAfter = computeVariance(noisy);
    assert.ok(varAfter < varBefore);

    const edge = makeEdgeImage(40, 40);
    const leftBefore = edge[(20 * 40 + 19) * 4];
    const rightBefore = edge[(20 * 40 + 20) * 4];
    applyEdgePreservingNoiseReduction(edge, 40, 40, 50, { radius: 1 });
    const leftAfter = edge[(20 * 40 + 19) * 4];
    const rightAfter = edge[(20 * 40 + 20) * 4];
    assert.ok(Math.abs(rightAfter - leftAfter) >= Math.abs(rightBefore - leftBefore) - 5);
  });

  it('10. luminance-only sharpening enhances edge transition without chroma shift', () => {
    const edge = makeEdgeImage(24, 24);
    const rightEdgeIdx = (12 * 24 + 12) * 4;
    const before = edge[rightEdgeIdx];
    applyNaturalSharpeningAndDetail(edge, 24, 24, 60, 20);
    assert.ok(edge[rightEdgeIdx] > before);
    assert.equal(edge[rightEdgeIdx], edge[rightEdgeIdx + 1]);
    assert.equal(edge[rightEdgeIdx + 1], edge[rightEdgeIdx + 2]);
  });

  it('11. Lanczos-3 upscaling preserves aspect ratio and outputs exact target size', () => {
    const src = makeEdgeImage(20, 10);
    const out = resampleImagePixels(src, 20, 10, 40, 20, 'lanczos3', { postSharpen: 8 });
    assert.equal(out.length, 40 * 20 * 4);
    assert.ok(getUpscaleMethodLabel('lanczos3').includes('tradicional'));
  });

  it('12. Bicubic and Bilinear resamplers succeed cleanly', () => {
    const src = makeSolidImage(12, 12, 110, 140, 170);
    const bicubic = resampleImagePixels(src, 12, 12, 24, 24, 'bicubic');
    const bilinear = resampleImagePixels(src, 12, 12, 18, 18, 'bilinear');
    assert.equal(bicubic.length, 24 * 24 * 4);
    assert.equal(bilinear.length, 18 * 18 * 4);
    assert.ok(Math.abs(bicubic[0] - 110) <= 2);
  });

  it('13. local Portuguese parser maps single lighting/color/sharpness commands', () => {
    const c1 = parseLocalEditingCommand('Deixe a fotografia mais clara.');
    assert.equal(c1.ok, true);
    assert.ok((c1.adjustmentsPatch.exposure ?? 0) > 0);

    const c2 = parseLocalEditingCommand('Melhore a nitidez');
    assert.equal(c2.ok, true);
    assert.ok((c2.adjustmentsPatch.sharpness ?? 0) > 0);

    const c3 = parseLocalEditingCommand('Reduza o ruído');
    assert.equal(c3.ok, true);
    assert.ok((c3.adjustmentsPatch.noiseReduction ?? 0) > 0);

    const c4 = parseLocalEditingCommand('Iluminação do rosto');
    assert.equal(c4.ok, true);
    assert.ok((c4.adjustmentsPatch.shadows ?? 0) > 0);
  });

  it('14. local Portuguese parser supports intensity modifiers and multi-clause commands', () => {
    const subtle = parseLocalEditingCommand('Um pouco mais quente');
    const strong = parseLocalEditingCommand('Muito mais quente');
    assert.ok((strong.adjustmentsPatch.temperature ?? 0) > (subtle.adjustmentsPatch.temperature ?? 0));

    const multi = parseLocalEditingCommand('Deixe mais clara, aumente o contraste e reduza o ruído');
    assert.equal(multi.ok, true);
    assert.equal(multi.matchedCommands.length, 3);
  });

  it('15. local Portuguese parser rejects unsupported generative requests honestly', () => {
    const gen = parseLocalEditingCommand('Remover pessoa do fundo');
    assert.equal(gen.ok, false);
    assert.ok(gen.unsupportedGenerativeRequests.length > 0);
    assert.ok(gen.summary.includes('não disponível localmente'));

    const unknown = parseLocalEditingCommand('fazer mágica aleatória xyz');
    assert.equal(unknown.ok, false);
    assert.equal(unknown.requiresRephrase, true);
  });

  it('16. localized mask blending protects unmasked pixels untouched', () => {
    const img = makeSolidImage(16, 16, 100, 100, 100);
    const mask = new Uint8ClampedArray(16 * 16 * 4);
    // Only top-left pixel is masked (alpha=255)
    mask[3] = 255;
    processImagePixelsCPU(
      img,
      16,
      16,
      { ...NEUTRAL_LOCAL_ADJUSTMENTS, exposure: 35 },
      { mask: { data: mask, width: 16, height: 16 } }
    );
    assert.ok(img[0] > 140);
    assert.equal(img[4], 100); // Neighbor unmasked pixel strictly unchanged
  });

  it('17. adaptive profile mapping matches LOW/BALANCED/HIGH/FLAGSHIP budgets', () => {
    assert.equal(mapAdaptiveProfileToImagingProfile('entry'), 'low');
    assert.equal(mapAdaptiveProfileToImagingProfile('balanced'), 'balanced');
    assert.equal(mapAdaptiveProfileToImagingProfile('high'), 'high');
    assert.equal(mapAdaptiveProfileToImagingProfile('flagship'), 'flagship');

    const low = getImagingProfileBudget('low');
    const flagship = getImagingProfileBudget('flagship');
    assert.ok(low.maxProcessingMegapixels < flagship.maxProcessingMegapixels);
    assert.equal(low.allowLocalContrast, false);
    assert.equal(flagship.allowLocalContrast, true);
  });

  it('18. AbortSignal cancels pixel processing cleanly', () => {
    const ac = new AbortController();
    ac.abort();
    const img = makeSolidImage(16, 16, 90, 90, 90);
    assert.throws(() => {
      applyColorAndToneCorrections(img, 16, 16, { ...NEUTRAL_LOCAL_ADJUSTMENTS, exposure: 10 }, {
        signal: ac.signal,
      });
    }, /cancelado/i);
  });

  it('19. guarantees ZERO network requests and ZERO Gemini imports inside src/services/imaging/', () => {
    const dir = path.resolve('src/services/imaging');
    const files = fs.readdirSync(dir);
    assert.ok(files.length >= 9);
    for (const f of files) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      assert.equal(/\bfetch\s*\(/.test(src), false, `${f} must not call fetch()`);
      assert.equal(/\/api\//.test(src), false, `${f} must not reference /api/`);
      assert.equal(/GEMINI_API_KEY/i.test(src), false, `${f} must not reference GEMINI_API_KEY`);
    }
  });

  it('20. confirms CameraView and Smart Editor use 100% local processing with exact prompt copy', () => {
    const pillSrc = fs.readFileSync(
      path.resolve('src/components/camera/PostCaptureEnhancePill.tsx'),
      'utf8'
    );
    assert.ok(pillSrc.includes('Melhorar qualidade?'));
    assert.ok(pillSrc.includes('Sim'));

    const cameraSrc = fs.readFileSync(path.resolve('src/components/CameraView.tsx'), 'utf8');
    assert.ok(cameraSrc.includes('enhancePhotoLocally'));
    assert.equal(cameraSrc.includes('enhancePhotoWithAI'), false);
    assert.equal(cameraSrc.includes('CloudPrivacyConsentModal'), false);

    const editorSrc = fs.readFileSync(path.resolve('src/components/ai/VibeVerseAIStudio.tsx'), 'utf8');
    assert.ok(editorSrc.includes('enhancePhotoLocally'));
    assert.ok(editorSrc.includes('parseLocalEditingCommand'));
    assert.equal(editorSrc.includes('enhancePhotoWithAI'), false);
    assert.equal(editorSrc.includes('CloudPrivacyConsentModal'), false);
  });
});
