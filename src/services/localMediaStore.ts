import type { MediaItem } from '../types';

const DB_NAME = 'vibeverse_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'media_items';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('type', 'type', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Failed to open local gallery storage.'));
    });
  }
  return dbPromise;
}

export async function listMediaItems(): Promise<MediaItem[]> {
  try {
    const db = await openDB();
    return await new Promise<MediaItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as MediaItem[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error('Failed to load gallery items.'));
    });
  } catch {
    return [];
  }
}

export async function saveMediaItem(item: MediaItem): Promise<MediaItem> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(item);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('Failed to save media locally.'));
    });
  } catch (err) {
    console.warn('Local media save warning:', err);
  }
  return item;
}

export async function updateMediaItem(
  id: string,
  patch: Partial<MediaItem>
): Promise<MediaItem | null> {
  try {
    const db = await openDB();
    return await new Promise<MediaItem | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as MediaItem | undefined;
        if (!existing) {
          resolve(null);
          return;
        }
        const updated: MediaItem = { ...existing, ...patch };
        const putReq = store.put(updated);
        putReq.onsuccess = () => resolve(updated);
        putReq.onerror = () => reject(putReq.error);
      };
      getReq.onerror = () => reject(getReq.error);
    });
  } catch {
    return null;
  }
}

export async function getMediaItemById(id: string): Promise<MediaItem | null> {
  try {
    const db = await openDB();
    return await new Promise<MediaItem | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as MediaItem) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteMediaItem(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore errors during delete
  }
}

export async function clearAllMedia(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore errors during clear
  }
}

export async function estimateStorageUsage(): Promise<{ usedBytes: number; count: number }> {
  const items = await listMediaItems();
  let usedBytes = 0;
  for (const item of items) {
    if (item.blob) {
      usedBytes += item.blob.size;
    } else if (item.dataUrl) {
      usedBytes += Math.round((item.dataUrl.length * 3) / 4);
    }
  }
  return { usedBytes, count: items.length };
}

export function createMediaObjectUrl(item: MediaItem): string {
  if (item.blob) {
    return URL.createObjectURL(item.blob);
  }
  return item.dataUrl || '';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function generateMediaId(prefix: string = 'vv'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
