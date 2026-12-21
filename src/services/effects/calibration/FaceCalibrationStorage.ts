import type {
  CalibrationEncryptionMode,
  CalibrationStorageStatus,
  FaceCalibrationProfile,
  OnboardingState,
} from './FaceCalibrationTypes';

const ONBOARDING_KEY = 'vibeverse.face_calibration.onboarding_v1';
const PROFILES_CIPHER_KEY = 'vibeverse.face_calibration.profiles_enc_v1';
const ACTIVE_PROFILE_KEY = 'vibeverse.face_calibration.active_id_v1';
const DB_NAME = 'vibeverse_secure_calib';
const STORE_NAME = 'keys';
const KEY_ID = 'aes_gcm_key_v1';

interface EncryptedPayload {
  iv: string;
  ciphertext: string;
  version: 1;
}

interface NativeSecureStorageBridge {
  getSecureItem?: (key: string) => Promise<string | null> | string | null;
  setSecureItem?: (key: string, value: string) => Promise<void> | void;
  deleteSecureItem?: (key: string) => Promise<void> | void;
}

function getNativeBridge(): NativeSecureStorageBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    VibeVerseSecureStorage?: NativeSecureStorageBridge;
    VibeVerseHarmony?: NativeSecureStorageBridge;
  };
  if (w.VibeVerseSecureStorage?.setSecureItem && w.VibeVerseSecureStorage?.getSecureItem) {
    return w.VibeVerseSecureStorage;
  }
  if (w.VibeVerseHarmony?.setSecureItem && w.VibeVerseHarmony?.getSecureItem) {
    return w.VibeVerseHarmony;
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(binary, 'binary').toString('base64');
}

function base64ToBytes(b64: string): Uint8Array {
  const binary =
    typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function canUseLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function openKeyDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getOrCreateNonExtractableKey(): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const db = await openKeyDb();
  if (db) {
    const existing = await new Promise<CryptoKey | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(KEY_ID);
        req.onsuccess = () => resolve((req.result as CryptoKey) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (existing) {
      db.close();
      return existing;
    }
  }

  try {
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // Non-extractable key kept inside browser keystore / IndexedDB
      ['encrypt', 'decrypt']
    );
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(key, KEY_ID);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
      db.close();
    }
    return key;
  } catch {
    db?.close();
    return null;
  }
}

/**
 * Privacy-first local encrypted storage for FaceCalibrationProfile records.
 * - Never uploads or calls any external network API.
 * - Never persists raw face images or video frames.
 * - Prefers native secure storage (Android Keystore / iOS Keychain / HarmonyOS HUKS),
 *   then WebCrypto AES-GCM with a non-extractable key, and falls back strictly to
 *   in-memory session-only storage if encryption is unavailable.
 */
export class FaceCalibrationStorage {
  private memoryProfiles: FaceCalibrationProfile[] = [];
  private memoryOnboarding: OnboardingState = 'NOT_STARTED';
  private memoryActiveId: string | null = null;
  private encryptionMode: CalibrationEncryptionMode = 'session-only-fallback';

  public getOnboardingState(): OnboardingState {
    if (!canUseLocalStorage()) return this.memoryOnboarding;
    const raw = window.localStorage.getItem(ONBOARDING_KEY);
    if (
      raw === 'NOT_STARTED' ||
      raw === 'INTRO_SHOWN' ||
      raw === 'CALIBRATION_IN_PROGRESS' ||
      raw === 'CALIBRATED' ||
      raw === 'SKIPPED' ||
      raw === 'RETRY_REQUIRED'
    ) {
      return raw;
    }
    return this.memoryOnboarding;
  }

  public setOnboardingState(state: OnboardingState): void {
    this.memoryOnboarding = state;
    if (canUseLocalStorage()) {
      window.localStorage.setItem(ONBOARDING_KEY, state);
    }
  }

  public getActiveProfileId(): string | null {
    if (!canUseLocalStorage()) return this.memoryActiveId;
    return window.localStorage.getItem(ACTIVE_PROFILE_KEY) || this.memoryActiveId;
  }

  public setActiveProfileId(id: string | null): void {
    this.memoryActiveId = id;
    if (!canUseLocalStorage()) return;
    if (id) window.localStorage.setItem(ACTIVE_PROFILE_KEY, id);
    else window.localStorage.removeItem(ACTIVE_PROFILE_KEY);
  }

  public async loadProfiles(): Promise<FaceCalibrationProfile[]> {
    const native = getNativeBridge();
    if (native?.getSecureItem) {
      try {
        const raw = await native.getSecureItem(PROFILES_CIPHER_KEY);
        this.encryptionMode = 'native-secure-storage';
        if (!raw) return this.memoryProfiles;
        const parsed = JSON.parse(raw) as FaceCalibrationProfile[];
        this.memoryProfiles = Array.isArray(parsed) ? parsed : [];
        return [...this.memoryProfiles];
      } catch {
        // Fall through to WebCrypto
      }
    }

    if (canUseLocalStorage() && typeof crypto !== 'undefined' && crypto.subtle) {
      try {
        const key = await getOrCreateNonExtractableKey();
        if (key) {
          this.encryptionMode = 'webcrypto-aes-gcm';
          const encRaw = window.localStorage.getItem(PROFILES_CIPHER_KEY);
          if (!encRaw) return [...this.memoryProfiles];
          const payload = JSON.parse(encRaw) as EncryptedPayload;
          const iv = base64ToBytes(payload.iv);
          const ciphertext = base64ToBytes(payload.ciphertext);
          const decrypted = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: iv as BufferSource },
            key,
            ciphertext as BufferSource
          );
          const json = new TextDecoder().decode(decrypted);
          const parsed = JSON.parse(json) as FaceCalibrationProfile[];
          this.memoryProfiles = Array.isArray(parsed) ? parsed : [];
          return [...this.memoryProfiles];
        }
      } catch {
        this.encryptionMode = 'session-only-fallback';
      }
    }

    return [...this.memoryProfiles];
  }

  private async persistProfiles(profiles: FaceCalibrationProfile[]): Promise<void> {
    // Guarantee zero raw image leakage before encryption
    const sanitized: FaceCalibrationProfile[] = profiles.map((p) => ({
      id: p.id,
      label: p.label,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      qualityGrade: p.qualityGrade,
      qualityScore: p.qualityScore,
      descriptor: {
        ratios: [...p.descriptor.ratios],
        sampleCount: p.descriptor.sampleCount,
        poseCoverageCount: p.descriptor.poseCoverageCount,
        limitationNote: p.descriptor.limitationNote,
      },
      anchorOffsets: { ...p.anchorOffsets },
      containsRawImages: false,
      storedLocallyOnly: true,
    }));

    this.memoryProfiles = sanitized;
    const serialized = JSON.stringify(sanitized);

    const native = getNativeBridge();
    if (native?.setSecureItem) {
      try {
        await native.setSecureItem(PROFILES_CIPHER_KEY, serialized);
        this.encryptionMode = 'native-secure-storage';
        return;
      } catch {
        // Fall through to WebCrypto
      }
    }

    if (canUseLocalStorage() && typeof crypto !== 'undefined' && crypto.subtle) {
      try {
        const key = await getOrCreateNonExtractableKey();
        if (key) {
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const cipherBuf = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            new TextEncoder().encode(serialized)
          );
          const payload: EncryptedPayload = {
            iv: bytesToBase64(iv),
            ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
            version: 1,
          };
          window.localStorage.setItem(PROFILES_CIPHER_KEY, JSON.stringify(payload));
          this.encryptionMode = 'webcrypto-aes-gcm';
          return;
        }
      } catch {
        // Fall through to session-only memory storage (never store unencrypted!)
      }
    }

    this.encryptionMode = 'session-only-fallback';
  }

  public async saveProfile(profile: FaceCalibrationProfile): Promise<FaceCalibrationProfile[]> {
    const existing = await this.loadProfiles();
    const idx = existing.findIndex((p) => p.id === profile.id);
    if (idx >= 0) existing[idx] = profile;
    else existing.push(profile);
    await this.persistProfiles(existing);
    this.setActiveProfileId(profile.id);
    this.setOnboardingState('CALIBRATED');
    return existing;
  }

  public async deleteProfile(id: string): Promise<FaceCalibrationProfile[]> {
    const existing = await this.loadProfiles();
    const next = existing.filter((p) => p.id !== id);
    await this.persistProfiles(next);
    if (this.getActiveProfileId() === id) {
      this.setActiveProfileId(next[0]?.id ?? null);
    }
    return next;
  }

  public async clearAll(): Promise<void> {
    this.memoryProfiles = [];
    this.setActiveProfileId(null);
    const native = getNativeBridge();
    if (native?.deleteSecureItem) {
      try {
        await native.deleteSecureItem(PROFILES_CIPHER_KEY);
      } catch {
        // Ignore
      }
    }
    if (canUseLocalStorage()) {
      window.localStorage.removeItem(PROFILES_CIPHER_KEY);
      window.localStorage.removeItem(ACTIVE_PROFILE_KEY);
    }
    this.setOnboardingState('NOT_STARTED');
  }

  public getStatus(): CalibrationStorageStatus {
    return {
      encryptionMode: this.encryptionMode,
      persistentEncrypted: this.encryptionMode !== 'session-only-fallback',
      profileCount: this.memoryProfiles.length,
      activeProfileId: this.getActiveProfileId(),
      onboardingState: this.getOnboardingState(),
    };
  }
}

export const faceCalibrationStorage = new FaceCalibrationStorage();
