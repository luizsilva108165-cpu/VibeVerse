import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  FirestoreOperationType,
  handleFirestoreError,
  isUserAdmin,
} from './firebase';
import {
  checkContentSafety,
  createSafeEffectId,
  isValidFirestoreDocId,
  validateAndSanitizeEffectDefinition,
} from './aiEffectValidator';
import type {
  AIEffectCategory,
  AIEffectDefinition,
  EffectReportPayload,
  PublicAIEffectRecord,
  PublicEffectStatus,
  SavedAIEffectRecord,
} from '../types/aiEffects';

function tsToMs(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as Timestamp).toMillis === 'function') {
    return (value as Timestamp).toMillis();
  }
  return Date.now();
}

function getSafeCreatorName(rawName: string): string {
  const cleaned = rawName.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (cleaned.length >= 2) return cleaned;
  const fallback = (auth.currentUser?.displayName || 'Creator').replace(/[<>]/g, '').trim().slice(0, 40);
  return fallback.length >= 2 ? fallback : 'Creator';
}

export async function ensureUserProfile(displayName?: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first.');
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const name = getSafeCreatorName(displayName || user.displayName || 'Creator');
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: name,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return name;
    }
    const existingData = snap.data();
    const existingName = typeof existingData.displayName === 'string' ? existingData.displayName : name;
    if (displayName && displayName.trim().length >= 2 && displayName.trim() !== existingName) {
      await updateDoc(ref, {
        displayName: name,
        updatedAt: serverTimestamp(),
      });
      return name;
    }
    return existingName;
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.WRITE, path);
  }
}

export async function listPrivateEffects(): Promise<SavedAIEffectRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = `users/${user.uid}/savedEffects`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'savedEffects'),
      where('ownerUid', '==', user.uid),
      orderBy('updatedAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    const results: SavedAIEffectRecord[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      const validated = validateAndSanitizeEffectDefinition(data.definition);
      if (!validated.ok) continue;
      results.push({
        id: d.id,
        ownerUid: String(data.ownerUid || user.uid),
        kind: validated.definition.kind,
        name: validated.definition.name,
        description: validated.definition.description,
        category: validated.definition.category,
        tags: validated.definition.tags,
        defaultIntensity: validated.definition.defaultIntensity,
        previewAssetKey: validated.definition.previewAssetKey,
        promptSummary: typeof data.promptSummary === 'string' ? data.promptSummary : '',
        definition: validated.definition,
        publishedEffectId: typeof data.publishedEffectId === 'string' ? data.publishedEffectId : null,
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      });
    }
    return results;
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.LIST, path);
  }
}

export async function savePrivateEffect(options: {
  id?: string;
  definition: AIEffectDefinition;
  promptSummary: string;
}): Promise<SavedAIEffectRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to save effects to your private library.');
  const validated = validateAndSanitizeEffectDefinition(options.definition);
  if (!validated.ok) throw new Error(validated.error);

  const def = validated.definition;
  const effectId = options.id && isValidFirestoreDocId(options.id) ? options.id : createSafeEffectId('fx');
  const path = `users/${user.uid}/savedEffects/${effectId}`;
  const ref = doc(db, 'users', user.uid, 'savedEffects', effectId);
  const safePrompt = (options.promptSummary || def.description).replace(/[<>]/g, '').trim().slice(0, 280);

  try {
    const existing = options.id ? await getDoc(ref) : null;
    if (existing && existing.exists()) {
      await updateDoc(ref, {
        kind: def.kind,
        name: def.name,
        description: def.description,
        category: def.category,
        tags: def.tags,
        defaultIntensity: def.defaultIntensity,
        previewAssetKey: def.previewAssetKey,
        promptSummary: safePrompt,
        definition: def,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerUid: user.uid,
        kind: def.kind,
        name: def.name,
        description: def.description,
        category: def.category,
        tags: def.tags,
        defaultIntensity: def.defaultIntensity,
        previewAssetKey: def.previewAssetKey,
        promptSummary: safePrompt,
        definition: def,
        publishedEffectId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const now = Date.now();
    return {
      id: effectId,
      ownerUid: user.uid,
      kind: def.kind,
      name: def.name,
      description: def.description,
      category: def.category,
      tags: def.tags,
      defaultIntensity: def.defaultIntensity,
      previewAssetKey: def.previewAssetKey,
      promptSummary: safePrompt,
      definition: def,
      publishedEffectId: existing?.exists() ? (existing.data().publishedEffectId ?? null) : null,
      createdAtMs: existing?.exists() ? tsToMs(existing.data().createdAt) : now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.WRITE, path);
  }
}

export async function deletePrivateEffect(effectId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  if (!isValidFirestoreDocId(effectId)) throw new Error('Invalid effect ID.');
  const path = `users/${user.uid}/savedEffects/${effectId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'savedEffects', effectId));
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.DELETE, path);
  }
}

export async function publishEffectToLibrary(options: {
  privateEffectId?: string;
  creatorName: string;
  definition: AIEffectDefinition;
}): Promise<PublicAIEffectRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google before publishing.');

  const validated = validateAndSanitizeEffectDefinition(options.definition);
  if (!validated.ok) throw new Error(validated.error);

  const safeCreatorName = getSafeCreatorName(options.creatorName);
  const safety = checkContentSafety(`${safeCreatorName} ${validated.definition.name} ${validated.definition.description}`);
  if (!safety.safe) throw new Error(safety.reason || 'Content failed safety checks.');

  // Pre-publish server-side moderation check
  const modRes = await fetch('/api/ai/moderate-effect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      creatorName: safeCreatorName,
      definition: validated.definition,
    }),
  });
  const modPayload = (await modRes.json().catch(() => ({}))) as {
    approved?: boolean;
    reason?: string;
    definition?: AIEffectDefinition;
  };
  if (!modRes.ok || modPayload.approved === false) {
    throw new Error(modPayload.reason || 'Effect did not pass pre-publish moderation checks.');
  }

  const finalCheck = validateAndSanitizeEffectDefinition(modPayload.definition || validated.definition);
  if (!finalCheck.ok) throw new Error(finalCheck.error);
  const def = finalCheck.definition;

  await ensureUserProfile(safeCreatorName);

  const publicId = createSafeEffectId('pub');
  const path = `publicEffects/${publicId}`;
  const batch = writeBatch(db);
  batch.set(doc(db, 'publicEffects', publicId), {
    creatorUid: user.uid,
    creatorName: safeCreatorName,
    kind: def.kind,
    name: def.name,
    description: def.description,
    category: def.category,
    tags: def.tags,
    defaultIntensity: def.defaultIntensity,
    previewAssetKey: def.previewAssetKey,
    definition: def,
    status: 'active',
    reportCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (options.privateEffectId && isValidFirestoreDocId(options.privateEffectId)) {
    batch.update(doc(db, 'users', user.uid, 'savedEffects', options.privateEffectId), {
      publishedEffectId: publicId,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    const now = Date.now();
    return {
      id: publicId,
      creatorUid: user.uid,
      creatorName: safeCreatorName,
      kind: def.kind,
      name: def.name,
      description: def.description,
      category: def.category,
      tags: def.tags,
      defaultIntensity: def.defaultIntensity,
      previewAssetKey: def.previewAssetKey,
      definition: def,
      status: 'active',
      reportCount: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.WRITE, path);
  }
}

export async function listPublicEffects(options?: {
  category?: AIEffectCategory | 'all';
  kind?: 'all' | 'filter' | 'ar-lens';
  includeFlaggedForAdmin?: boolean;
}): Promise<PublicAIEffectRecord[]> {
  const path = 'publicEffects';
  try {
    const canSeeModeration = Boolean(options?.includeFlaggedForAdmin && isUserAdmin(auth.currentUser));
    const q = canSeeModeration
      ? query(
          collection(db, path),
          where('status', 'in', ['active', 'flagged']),
          orderBy('createdAt', 'desc'),
          limit(60)
        )
      : query(
          collection(db, path),
          where('status', '==', 'active'),
          orderBy('createdAt', 'desc'),
          limit(60)
        );
    const snap = await getDocs(q);
    const results: PublicAIEffectRecord[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      const validated = validateAndSanitizeEffectDefinition(data.definition);
      if (!validated.ok) continue;
      if (options?.category && options.category !== 'all' && validated.definition.category !== options.category) {
        continue;
      }
      if (options?.kind && options.kind !== 'all' && validated.definition.kind !== options.kind) {
        continue;
      }
      results.push({
        id: d.id,
        creatorUid: String(data.creatorUid || ''),
        creatorName: String(data.creatorName || 'Creator'),
        kind: validated.definition.kind,
        name: validated.definition.name,
        description: validated.definition.description,
        category: validated.definition.category,
        tags: validated.definition.tags,
        defaultIntensity: validated.definition.defaultIntensity,
        previewAssetKey: validated.definition.previewAssetKey,
        definition: validated.definition,
        status: (data.status as PublicEffectStatus) || 'active',
        reportCount: typeof data.reportCount === 'number' ? data.reportCount : 0,
        moderationNote: typeof data.moderationNote === 'string' ? data.moderationNote : undefined,
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      });
    }
    return results;
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.LIST, path);
  }
}

export async function deletePublicEffect(effectId: string): Promise<void> {
  if (!auth.currentUser) throw new Error('Sign in required.');
  if (!isValidFirestoreDocId(effectId)) throw new Error('Invalid effect ID.');
  const path = `publicEffects/${effectId}`;
  try {
    await deleteDoc(doc(db, 'publicEffects', effectId));
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.DELETE, path);
  }
}

export async function moderatePublicEffectStatus(options: {
  effectId: string;
  status: PublicEffectStatus;
  note: string;
}): Promise<void> {
  if (!auth.currentUser || !isUserAdmin(auth.currentUser)) {
    throw new Error('Admin privileges required.');
  }
  if (!isValidFirestoreDocId(options.effectId)) throw new Error('Invalid effect ID.');
  const path = `publicEffects/${options.effectId}`;
  try {
    await updateDoc(doc(db, 'publicEffects', options.effectId), {
      status: options.status,
      moderationNote: options.note.replace(/[<>]/g, '').trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, FirestoreOperationType.UPDATE, path);
  }
}

export async function reportPublicEffect(payload: EffectReportPayload): Promise<{ autoFlagged: boolean }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google to submit a report.');
  if (!isValidFirestoreDocId(payload.effectId)) throw new Error('Invalid effect ID.');

  const reportId = `${payload.effectId}_${user.uid}`;
  const reportRef = doc(db, 'effectReports', reportId);
  const effectRef = doc(db, 'publicEffects', payload.effectId);
  const path = `effectReports/${reportId}`;

  try {
    const existingReport = await getDoc(reportRef);
    if (existingReport.exists()) {
      throw new Error('You have already reported this effect.');
    }
    const effectSnap = await getDoc(effectRef);
    if (!effectSnap.exists()) {
      throw new Error('This effect is no longer available.');
    }
    const currentData = effectSnap.data();
    const currentCount = typeof currentData.reportCount === 'number' ? currentData.reportCount : 0;
    const nextCount = currentCount + 1;
    const nextStatus: PublicEffectStatus = nextCount >= 5 ? 'flagged' : 'active';

    const batch = writeBatch(db);
    batch.set(reportRef, {
      reporterUid: user.uid,
      effectId: payload.effectId,
      reason: payload.reason,
      note: (payload.note || '').replace(/[<>]/g, '').trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
    batch.update(effectRef, {
      reportCount: nextCount,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { autoFlagged: nextStatus === 'flagged' };
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('already reported') ||
      error.message.includes('no longer available') ||
      error.message.includes('Please sign in')
    )) {
      throw error;
    }
    handleFirestoreError(error, FirestoreOperationType.WRITE, path);
  }
}
