import { resolveApiUrl } from './platform/platformService';
import { auth } from './firebase';
import { prepareImageForUpload } from './localPhotoEnhancer';
import type {
  AIPhotoAnalysisResult,
  AIPhotoCapabilities,
  AIPhotoEditResponse,
  AIPhotoVersionRecord,
} from '../types/aiPhoto';

const CLOUD_CONSENT_KEY = 'vibeverse_ai_photo_cloud_consent_v1';
const VERSIONS_KEY = 'vibeverse_ai_photo_versions_v1';

export function hasAICloudConsent(): boolean {
  try {
    return localStorage.getItem(CLOUD_CONSENT_KEY) === 'granted';
  } catch {
    return false;
  }
}

export function setAICloudConsent(granted: boolean): void {
  try {
    if (granted) {
      localStorage.setItem(CLOUD_CONSENT_KEY, 'granted');
    } else {
      localStorage.removeItem(CLOUD_CONSENT_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPhotoVersions(rootMediaId: string): AIPhotoVersionRecord[] {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY);
    if (!raw) return [];
    const all = JSON.parse(raw) as AIPhotoVersionRecord[];
    if (!Array.isArray(all)) return [];
    return all
      .filter((v) => v && v.rootMediaId === rootMediaId)
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export function savePhotoVersionRecord(record: AIPhotoVersionRecord): void {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY);
    const existing = raw ? (JSON.parse(raw) as AIPhotoVersionRecord[]) : [];
    const safeList = Array.isArray(existing) ? existing : [];
    const next = [...safeList.filter((v) => v.id !== record.id), record].slice(-200);
    localStorage.setItem(VERSIONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function deletePhotoVersionRecord(versionId: string): void {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY);
    if (!raw) return;
    const existing = JSON.parse(raw) as AIPhotoVersionRecord[];
    if (!Array.isArray(existing)) return;
    localStorage.setItem(VERSIONS_KEY, JSON.stringify(existing.filter((v) => v.id !== versionId)));
  } catch {
    // Ignore storage errors
  }
}

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Proceed without auth header if token lookup fails
  }
  return headers;
}

async function blobToBase64NoPrefix(blob: Blob): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler imagem local.'));
    reader.readAsDataURL(blob);
  });
}

function createTimeoutController(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export async function fetchAIPhotoCapabilities(): Promise<AIPhotoCapabilities> {
  try {
    const res = await fetch(resolveApiUrl('/api/ai/photo/capabilities'));
    if (!res.ok) throw new Error('capabilities-error');
    return (await res.json()) as AIPhotoCapabilities;
  } catch {
    return {
      aiConfigured: false,
      analysisModel: 'gemini-helium',
      fastImageModel: 'gemini-3.1-flash-lite-image',
      proImageModel: 'gemini-nano-banana-3',
      generativeImageEnabled: false,
      upscaleEnabled: false,
      maxUploadBytes: 12 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      authMode: 'firebase-bearer-optional',
    };
  }
}

export async function analyzePhotoWithAI(
  sourceBlob: Blob,
  signal?: AbortSignal
): Promise<{ ok: true; data: AIPhotoAnalysisResult } | { ok: false; error: string; code?: string; paidKeyRequired?: boolean }> {
  const uploadBlob = await prepareImageForUpload(sourceBlob, 10 * 1024 * 1024, 1920);
  const authHeaders = await buildAuthHeaders();
  const { signal: combinedSignal, cleanup } = createTimeoutController(65_000, signal);

  try {
    const res = await fetch(resolveApiUrl('/api/ai/photo/analyze'), {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': uploadBlob.type || 'image/jpeg',
      },
      body: uploadBlob,
      signal: combinedSignal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : 'Falha ao analisar imagem.',
        code: typeof json.code === 'string' ? json.code : undefined,
        paidKeyRequired: Boolean(json.paidKeyRequired),
      };
    }
    return { ok: true, data: json as unknown as AIPhotoAnalysisResult };
  } catch (err) {
    const aborted = err instanceof Error && (err.name === 'AbortError' || err.message === 'timeout');
    return {
      ok: false,
      error: aborted
        ? 'A análise foi cancelada ou excedeu o tempo limite.'
        : 'Sem conexão com o servidor de IA. Sua foto original está segura.',
      code: aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  } finally {
    cleanup();
  }
}

export async function enhancePhotoWithAI(
  sourceBlob: Blob,
  mode: 'auto' | 'generative' = 'auto',
  signal?: AbortSignal
): Promise<AIPhotoEditResponse> {
  const uploadBlob = await prepareImageForUpload(sourceBlob, 10 * 1024 * 1024, 2560);
  const authHeaders = await buildAuthHeaders();
  const { signal: combinedSignal, cleanup } = createTimeoutController(120_000, signal);

  try {
    const res = await fetch(resolveApiUrl('/api/ai/photo/enhance'), {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': uploadBlob.type || 'image/jpeg',
        'X-Photo-Mode': mode,
      },
      body: uploadBlob,
      signal: combinedSignal,
    });
    const json = (await res.json().catch(() => ({}))) as Partial<AIPhotoEditResponse>;
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        kind: 'parametric-plan',
        modelUsed: '',
        summary: '',
        isGeneratedDetails: false,
        error: json.error || 'Não foi possível melhorar a foto agora.',
        code: json.code,
        paidKeyRequired: json.paidKeyRequired,
      };
    }
    return json as AIPhotoEditResponse;
  } catch (err) {
    const aborted = err instanceof Error && (err.name === 'AbortError' || err.message === 'timeout');
    return {
      ok: false,
      kind: 'parametric-plan',
      modelUsed: '',
      summary: '',
      isGeneratedDetails: false,
      error: aborted
        ? 'A melhoria excedeu o tempo limite ou foi cancelada.'
        : 'Sem conexão com o servidor de IA. Tente novamente ou use melhoria local.',
      code: aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  } finally {
    cleanup();
  }
}

export async function upscalePhotoWithAI(
  sourceBlob: Blob,
  targetSize: '2K' | '4K' | '8K' = '2K',
  signal?: AbortSignal
): Promise<AIPhotoEditResponse> {
  const uploadBlob = await prepareImageForUpload(sourceBlob, 10 * 1024 * 1024, 2560);
  const authHeaders = await buildAuthHeaders();
  const { signal: combinedSignal, cleanup } = createTimeoutController(180_000, signal);

  try {
    const res = await fetch(resolveApiUrl('/api/ai/photo/upscale'), {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': uploadBlob.type || 'image/jpeg',
        'X-Target-Size': targetSize,
      },
      body: uploadBlob,
      signal: combinedSignal,
    });
    const json = (await res.json().catch(() => ({}))) as Partial<AIPhotoEditResponse>;
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        kind: 'generative-image',
        modelUsed: '',
        summary: '',
        isGeneratedDetails: false,
        error: json.error || 'Upscaling indisponível neste ambiente.',
        code: json.code,
        paidKeyRequired: json.paidKeyRequired,
      };
    }
    return json as AIPhotoEditResponse;
  } catch (err) {
    const aborted = err instanceof Error && (err.name === 'AbortError' || err.message === 'timeout');
    return {
      ok: false,
      kind: 'generative-image',
      modelUsed: '',
      summary: '',
      isGeneratedDetails: false,
      error: aborted ? 'Upscaling cancelado ou expirou.' : 'Falha de rede durante upscaling.',
      code: aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  } finally {
    cleanup();
  }
}

export async function editPhotoWithAI(params: {
  sourceBlob: Blob;
  prompt: string;
  maskBlob?: Blob | null;
  history?: string[];
  modelTier?: 'fast' | 'pro';
  signal?: AbortSignal;
}): Promise<AIPhotoEditResponse> {
  const uploadBlob = await prepareImageForUpload(params.sourceBlob, 10 * 1024 * 1024, 2048);
  const authHeaders = await buildAuthHeaders();
  const { signal: combinedSignal, cleanup } = createTimeoutController(180_000, params.signal);

  try {
    let res: Response;
    if (params.maskBlob) {
      const [imageBase64, maskBase64] = await Promise.all([
        blobToBase64NoPrefix(uploadBlob),
        blobToBase64NoPrefix(params.maskBlob),
      ]);
      res = await fetch(resolveApiUrl('/api/ai/photo/edit'), {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          imageBase64,
          maskBase64,
          prompt: params.prompt,
          history: params.history || [],
          modelTier: params.modelTier || 'pro',
        }),
        signal: combinedSignal,
      });
    } else {
      res = await fetch(resolveApiUrl('/api/ai/photo/edit'), {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': uploadBlob.type || 'image/jpeg',
          'X-Photo-Prompt': encodeURIComponent(params.prompt),
          'X-Model-Tier': params.modelTier || 'fast',
        },
        body: uploadBlob,
        signal: combinedSignal,
      });
    }

    const json = (await res.json().catch(() => ({}))) as Partial<AIPhotoEditResponse>;
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        kind: 'generative-image',
        modelUsed: '',
        summary: '',
        isGeneratedDetails: false,
        error: json.error || 'Não foi possível aplicar a edição solicitada.',
        code: json.code,
        paidKeyRequired: json.paidKeyRequired,
      };
    }
    return json as AIPhotoEditResponse;
  } catch (err) {
    const aborted = err instanceof Error && (err.name === 'AbortError' || err.message === 'timeout');
    return {
      ok: false,
      kind: 'generative-image',
      modelUsed: '',
      summary: '',
      isGeneratedDetails: false,
      error: aborted
        ? 'A edição excedeu o tempo limite ou foi cancelada.'
        : 'Falha de conexão com o servidor de IA. Sua foto original permanece intacta.',
      code: aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  } finally {
    cleanup();
  }
}
