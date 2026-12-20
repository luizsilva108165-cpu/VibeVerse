import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Bookmark,
  Camera,
  Check,
  Flag,
  Globe,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_EFFECT_CATEGORIES,
  AI_REPORT_REASONS,
  type AIARAnimation,
  type AIARExpressionTrigger,
  type AIEffectCategory,
  type AIEffectDefinition,
  type AIEffectKind,
  type AILightLeakKind,
  type EffectReportReason,
  type PublicAIEffectRecord,
  type SavedAIEffectRecord,
} from '../../types/aiEffects';
import {
  isUserAdmin,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
} from '../../services/firebase';
import {
  deletePrivateEffect,
  deletePublicEffect,
  listPrivateEffects,
  listPublicEffects,
  moderatePublicEffectStatus,
  publishEffectToLibrary,
  reportPublicEffect,
  savePrivateEffect,
} from '../../services/aiEffectsLibraryService';
import {
  aiFilterConfigToFilterPreset,
  getPreviewUrlForKey,
  PREVIEW_ASSET_OPTIONS,
  registerAIEffect,
} from '../../services/aiEffectsRegistry';
import {
  ALLOWED_AR_ANIMATIONS,
  ALLOWED_AR_TRIGGERS,
  ALLOWED_LIGHT_LEAKS,
  validateAndSanitizeEffectDefinition,
} from '../../services/aiEffectValidator';
import { buildCssFilterString, mergeFilterAndAdjustments } from '../../services/filterEngine';
import { PhotoCard } from '../PhotoCard';
import { ProgressiveFrost } from '../ProgressiveFrost';
import { SliderControl } from '../SliderControl';
import { AIEffectPreviewCanvas } from './AIEffectPreviewCanvas';

interface CreateWithAIViewProps {
  onApplyAIEffectToCamera: (selection: {
    filterId: string | null;
    lensId: string | null;
    name: string;
  }) => void;
  initialSubTab?: 'create' | 'saved' | 'library';
}

const EXAMPLE_PROMPTS: Array<{ label: string; mode: 'filter' | 'ar-lens'; prompt: string }> = [
  {
    label: 'Silver 90s Film',
    mode: 'filter',
    prompt: 'Moody silver-toned 90s 35mm film with soft halation glow, subtle grain, lifted shadows, and cool vignette',
  },
  {
    label: 'Golden Sunset Soft Focus',
    mode: 'filter',
    prompt: 'Warm golden hour portrait filter with soft outer focus blur, gentle amber light leak, creamy fade, and glowing highlights',
  },
  {
    label: 'Chrome Cyber Glasses',
    mode: 'ar-lens',
    prompt: 'Sleek metallic chrome visor sunglasses with floating silver prism particles that pulse when I smile',
  },
  {
    label: 'Starlight Cat Ears',
    mode: 'ar-lens',
    prompt: 'Minimal black and silver cat ears with tiny nose, delicate whiskers, and twinkling star particles triggered when blinking',
  },
  {
    label: 'Editorial Blush & Halo',
    mode: 'ar-lens',
    prompt: 'Soft rose editorial blush makeup with glossy lips and a floating glowing silver halo overhead',
  },
];

function getFriendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error?.toLowerCase().includes('permission')) {
        return 'Permission denied. Make sure you are signed in with a verified Google account.';
      }
      if (parsed.error?.toLowerCase().includes('index')) {
        return 'Library index is still preparing. Please try refreshing in a moment.';
      }
      return parsed.error || fallback;
    } catch {
      return fallback;
    }
  }
  return raw || fallback;
}

export function CreateWithAIView({
  onApplyAIEffectToCamera,
  initialSubTab = 'create',
}: CreateWithAIViewProps) {
  const [subTab, setSubTab] = useState<'create' | 'saved' | 'library'>(initialSubTab);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Authoring state
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'auto' | AIEffectKind>('auto');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [draft, setDraft] = useState<AIEffectDefinition | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftIntensity, setDraftIntensity] = useState(85);
  const [draftSummary, setDraftSummary] = useState('');
  const [saving, setSaving] = useState(false);
  const [showCustomize, setShowCustomize] = useState(true);

  // Private & public libraries
  const [privateEffects, setPrivateEffects] = useState<SavedAIEffectRecord[]>([]);
  const [privateLoading, setPrivateLoading] = useState(false);
  const [privateError, setPrivateError] = useState<string | null>(null);

  const [publicEffects, setPublicEffects] = useState<PublicAIEffectRecord[]>([]);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [libraryKind, setLibraryKind] = useState<'all' | AIEffectKind>('all');
  const [libraryCategory, setLibraryCategory] = useState<AIEffectCategory | 'all'>('all');
  const [showFlaggedAdmin, setShowFlaggedAdmin] = useState(false);

  // Publish confirmation modal
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishCreatorName, setPublishCreatorName] = useState('');
  const [publishCategory, setPublishCategory] = useState<AIEffectCategory>('cinematic');
  const [publishConfirmed, setPublishConfirmed] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  // Report modal
  const [reportTarget, setReportTarget] = useState<PublicAIEffectRecord | null>(null);
  const [reportReason, setReportReason] = useState<EffectReportReason>('nsfw-or-explicit');
  const [reportNote, setReportNote] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const isAdmin = isUserAdmin(user);

  const showToast = useCallback((msg: string) => {
    setStatusBanner(msg);
    window.setTimeout(() => {
      setStatusBanner((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  useEffect(() => {
    return subscribeToAuth((nextUser) => {
      setUser(nextUser);
      if (nextUser?.displayName) {
        setPublishCreatorName((prev) => prev || nextUser.displayName!.slice(0, 40));
      }
    });
  }, []);

  const loadPrivate = useCallback(async () => {
    if (!user) {
      setPrivateEffects([]);
      return;
    }
    setPrivateLoading(true);
    setPrivateError(null);
    try {
      const list = await listPrivateEffects();
      setPrivateEffects(list);
    } catch (err) {
      setPrivateError(getFriendlyError(err, 'Could not load your saved effects.'));
    } finally {
      setPrivateLoading(false);
    }
  }, [user]);

  const loadPublic = useCallback(async () => {
    setPublicLoading(true);
    setPublicError(null);
    try {
      const list = await listPublicEffects({
        includeFlaggedForAdmin: showFlaggedAdmin && isAdmin,
      });
      setPublicEffects(list);
    } catch (err) {
      setPublicError(getFriendlyError(err, 'Could not load the public effects library.'));
    } finally {
      setPublicLoading(false);
    }
  }, [showFlaggedAdmin, isAdmin]);

  useEffect(() => {
    if (subTab === 'saved') void loadPrivate();
    if (subTab === 'library') void loadPublic();
  }, [subTab, loadPrivate, loadPublic]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      showToast('Signed in with Google.');
    } catch (err) {
      showToast(getFriendlyError(err, 'Sign-in was cancelled or blocked.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
      setPrivateEffects([]);
      showToast('Signed out.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGenerate = async (refineExisting = false) => {
    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setGenError('Describe the filter or AR lens you want to create (at least 3 characters).');
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch('/api/ai/generate-effect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          mode,
          currentDefinition: refineExisting && draft ? draft : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        definition?: unknown;
        summary?: string;
        error?: string;
      };
      if (!res.ok) {
        setGenError(data.error || 'Could not generate effect. Please try again.');
        return;
      }
      const checked = validateAndSanitizeEffectDefinition(data.definition);
      if (!checked.ok) {
        setGenError(checked.error);
        return;
      }
      setDraft(checked.definition);
      setDraftId(refineExisting ? draftId : null);
      setDraftIntensity(checked.definition.defaultIntensity);
      setDraftSummary(data.summary || trimmed);
      setPublishCategory(checked.definition.category);
      showToast(`Generated "${checked.definition.name}".`);
    } catch {
      setGenError('Network error reaching the AI generator service. Please check your connection.');
    } finally {
      setGenerating(false);
    }
  };

  const handleApplyToCamera = (id: string, def: AIEffectDefinition) => {
    const checked = validateAndSanitizeEffectDefinition(def);
    if (!checked.ok) {
      setGenError(checked.error);
      return;
    }
    const registered = registerAIEffect(id, checked.definition);
    onApplyAIEffectToCamera({
      filterId: registered.filterId,
      lensId: registered.lensId,
      name: checked.definition.name,
    });
  };

  const handleSavePrivate = async () => {
    if (!draft) return;
    if (!user) {
      await handleSignIn();
      return;
    }
    setSaving(true);
    setGenError(null);
    try {
      const saved = await savePrivateEffect({
        id: draftId || undefined,
        definition: { ...draft, defaultIntensity: draftIntensity },
        promptSummary: draftSummary || prompt.trim() || draft.description,
      });
      setDraftId(saved.id);
      setPrivateEffects((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);
      showToast(`Saved "${saved.name}" to your private library.`);
    } catch (err) {
      setGenError(getFriendlyError(err, 'Could not save this effect.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSavePublicCopy = async (item: PublicAIEffectRecord) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    try {
      const saved = await savePrivateEffect({
        definition: item.definition,
        promptSummary: `Saved from public library (${item.creatorName})`,
      });
      setPrivateEffects((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);
      showToast(`Saved a private copy of "${item.name}".`);
    } catch (err) {
      setPublicError(getFriendlyError(err, 'Could not save a copy.'));
    }
  };

  const handleDeletePrivate = async (id: string) => {
    try {
      await deletePrivateEffect(id);
      setPrivateEffects((prev) => prev.filter((item) => item.id !== id));
      if (draftId === id) {
        setDraftId(null);
      }
      showToast('Deleted saved effect.');
    } catch (err) {
      setPrivateError(getFriendlyError(err, 'Could not delete effect.'));
    }
  };

  const openPublishModal = (def: AIEffectDefinition, id?: string | null) => {
    if (!user) {
      void handleSignIn();
      return;
    }
    setDraft(def);
    if (id !== undefined) setDraftId(id);
    setPublishCategory(def.category);
    setPublishCreatorName((prev) => prev || (user.displayName || 'Creator').slice(0, 40));
    setPublishConfirmed(false);
    setPublishError(null);
    setPublishOpen(true);
  };

  const handleConfirmPublish = async () => {
    if (!draft) return;
    if (!publishConfirmed) {
      setPublishError('Please confirm the safety guidelines checkbox before publishing.');
      return;
    }
    if (publishCreatorName.trim().length < 2) {
      setPublishError('Please enter a creator display name (2–40 characters).');
      return;
    }
    setPublishing(true);
    setPublishError(null);
    try {
      const published = await publishEffectToLibrary({
        privateEffectId: draftId || undefined,
        creatorName: publishCreatorName.trim(),
        definition: {
          ...draft,
          category: publishCategory,
          defaultIntensity: draftIntensity,
        },
      });
      setPublicEffects((prev) => [published, ...prev.filter((i) => i.id !== published.id)]);
      setPublishOpen(false);
      showToast(`Published "${published.name}" to the public library.`);
    } catch (err) {
      setPublishError(getFriendlyError(err, 'Publishing failed.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleDeletePublic = async (item: PublicAIEffectRecord) => {
    try {
      await deletePublicEffect(item.id);
      setPublicEffects((prev) => prev.filter((i) => i.id !== item.id));
      showToast(`Removed "${item.name}" from public library.`);
    } catch (err) {
      setPublicError(getFriendlyError(err, 'Could not remove public effect.'));
    }
  };

  const handleModerate = async (item: PublicAIEffectRecord, nextStatus: 'active' | 'flagged' | 'removed') => {
    try {
      await moderatePublicEffectStatus({
        effectId: item.id,
        status: nextStatus,
        note: `Reviewed: ${nextStatus}`,
      });
      setPublicEffects((prev) =>
        nextStatus === 'removed'
          ? prev.filter((i) => i.id !== item.id)
          : prev.map((i) => (i.id === item.id ? { ...i, status: nextStatus } : i))
      );
      showToast(`Updated status for "${item.name}" to ${nextStatus}.`);
    } catch (err) {
      setPublicError(getFriendlyError(err, 'Moderation update failed.'));
    }
  };

  const handleSubmitReport = async () => {
    if (!reportTarget) return;
    if (!user) {
      await handleSignIn();
      return;
    }
    setReporting(true);
    setReportError(null);
    try {
      const result = await reportPublicEffect({
        effectId: reportTarget.id,
        reason: reportReason,
        note: reportNote.trim(),
      });
      if (result.autoFlagged) {
        setPublicEffects((prev) => prev.filter((i) => i.id !== reportTarget.id));
      }
      setReportTarget(null);
      setReportNote('');
      showToast(
        result.autoFlagged
          ? 'Report submitted. This effect has been hidden pending review.'
          : 'Report submitted for moderation review. Thank you.'
      );
    } catch (err) {
      setReportError(getFriendlyError(err, 'Could not submit report.'));
    } finally {
      setReporting(false);
    }
  };

  const filteredPublic = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicEffects.filter((item) => {
      if (libraryKind !== 'all' && item.kind !== libraryKind) return false;
      if (libraryCategory !== 'all' && item.category !== libraryCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.creatorName.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [publicEffects, searchQuery, libraryKind, libraryCategory]);

  const updateFilterParam = (
    key: keyof AIEffectDefinition['filter'],
    value: number | string
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        filter: {
          ...prev.filter,
          [key]: value,
        },
      };
    });
  };

  const updateFirstARLayer = (
    index: number,
    patch: Partial<NonNullable<AIEffectDefinition['ar']>['layers'][number]>
  ) => {
    setDraft((prev) => {
      if (!prev || !prev.ar) return prev;
      const nextLayers = prev.ar.layers.map((layer, i) =>
        i === index ? { ...layer, ...patch } : layer
      );
      return {
        ...prev,
        ar: { ...prev.ar, layers: nextLayers },
      };
    });
  };

  const renderCardFilterCss = (def: AIEffectDefinition) => {
    const preset = aiFilterConfigToFilterPreset('card', def);
    return buildCssFilterString(mergeFilterAndAdjustments(preset, def.defaultIntensity));
  };

  return (
    <div className="space-y-6">
      {/* Top Bar: Sub-tabs + Google Account */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 glass-subtle p-1 rounded-2xl self-start">
          {([
            { id: 'create', label: 'Create', icon: Sparkles },
            { id: 'saved', label: 'My Effects', icon: Bookmark },
            { id: 'library', label: 'Public Library', icon: Globe },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[#F0F1F3] text-[#08090B]'
                    : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {user ? (
            <div className="glass-subtle rounded-xl px-3 py-1.5 flex items-center gap-2.5 text-xs">
              <span className="text-[#F0F1F3] font-medium truncate max-w-[160px]">
                {user.displayName || 'Creator'}
              </span>
              {isAdmin && (
                <ShieldCheck className="w-3.5 h-3.5 text-[#F0F1F3] shrink-0" aria-label="Moderator" />
              )}
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                aria-label="Sign out"
                className="text-[#858B94] hover:text-[#F0F1F3] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="glass-button inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium"
            >
              {authBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </div>

      {statusBanner && (
        <div className="glass-panel rounded-2xl px-4 py-2.5 text-xs text-[#F0F1F3] flex items-center justify-between gap-3">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="text-[#858B94] hover:text-[#F0F1F3]">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ---------------- CREATE TAB ---------------- */}
      {subTab === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
          {/* Prompt & Controls */}
          <div className="space-y-5">
            <div className="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#F0F1F3]">Create with AI</h2>
                  <p className="text-xs text-[#858B94] mt-0.5">
                    Describe a filter or AR lens. Generated safely as validated parameters — face tracking runs locally on-device.
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-black/35 border border-white/10 p-1 rounded-xl self-start">
                  {([
                    { id: 'auto', label: 'Auto' },
                    { id: 'filter', label: 'Filter' },
                    { id: 'ar-lens', label: 'AR Lens' },
                  ] as const).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                        mode === m.id ? 'bg-[#F0F1F3] text-[#08090B]' : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="e.g. Moody monochrome 35mm film with soft focus blur, subtle grain, and silver halation glow… or Chrome cat ears with twinkling stars when I smile"
                className="w-full rounded-2xl bg-black/45 border border-white/12 px-4 py-3 text-sm text-[#F0F1F3] placeholder:text-[#858B94] focus:outline-none focus:border-white/35 resize-none"
              />

              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setPrompt(ex.prompt);
                      setMode(ex.mode);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[11px] text-[#C4C8CE] hover:text-[#F0F1F3] transition-colors"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              {genError && (
                <div className="rounded-xl bg-white/[0.06] border border-white/18 px-3.5 py-2.5 text-xs text-[#F0F1F3] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C4C8CE]" />
                  <span>{genError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerate(false)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl glass-button-active text-sm font-medium disabled:opacity-50"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{generating ? 'Generating…' : 'Generate Effect'}</span>
                </button>
                {draft && (
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerate(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl glass-button text-xs font-medium disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refine Current</span>
                  </button>
                )}
              </div>
            </div>

            {/* Generated Effect Details & Parameter Customization */}
            {draft && (
              <div className="glass-card rounded-3xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="space-y-1 flex-1 min-w-0">
                    <input
                      type="text"
                      value={draft.name}
                      maxLength={48}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="w-full bg-transparent text-xl font-semibold text-[#F0F1F3] focus:outline-none border-b border-transparent focus:border-white/25"
                    />
                    <input
                      type="text"
                      value={draft.description}
                      maxLength={240}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      className="w-full bg-transparent text-xs text-[#C4C8CE] focus:outline-none border-b border-transparent focus:border-white/20"
                    />
                    <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[11px] text-[#858B94]">
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 uppercase tracking-wider font-mono text-[10px] text-[#F0F1F3]">
                        {draft.kind === 'ar-lens' ? 'AR Lens' : 'Filter'}
                      </span>
                      <span className="capitalize">{draft.category}</span>
                      {draft.tags.length > 0 && <span>· {draft.tags.join(', ')}</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowCustomize((v) => !v)}
                    className="glass-button inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium shrink-0"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{showCustomize ? 'Hide Controls' : 'Customize'}</span>
                  </button>
                </div>

                {/* Master Intensity */}
                <SliderControl
                  label="Master Intensity"
                  value={draftIntensity}
                  min={0}
                  max={100}
                  defaultValue={draft.defaultIntensity}
                  unit="%"
                  onChange={setDraftIntensity}
                />

                {showCustomize && (
                  <div className="space-y-5 pt-1">
                    {/* Reference Photo Selector */}
                    <div className="space-y-2">
                      <span className="text-[11px] uppercase tracking-wider text-[#858B94] font-medium">
                        Card Preview Background
                      </span>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {PREVIEW_ASSET_OPTIONS.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setDraft({ ...draft, previewAssetKey: opt.key })}
                            className={`relative rounded-xl overflow-hidden aspect-[3/4] border transition-all ${
                              draft.previewAssetKey === opt.key
                                ? 'border-[#F0F1F3] ring-1 ring-white/40'
                                : 'border-white/10 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <img src={opt.url} alt={opt.label} className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Filter & Optical Sliders */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                      <SliderControl
                        label="Exposure"
                        value={draft.filter.exposure}
                        min={-50}
                        max={50}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('exposure', v)}
                      />
                      <SliderControl
                        label="Contrast"
                        value={draft.filter.contrast}
                        min={-50}
                        max={50}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('contrast', v)}
                      />
                      <SliderControl
                        label="Saturation"
                        value={draft.filter.saturation}
                        min={-100}
                        max={100}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('saturation', v)}
                      />
                      <SliderControl
                        label="Temperature"
                        value={draft.filter.temperature}
                        min={-50}
                        max={50}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('temperature', v)}
                      />
                      <SliderControl
                        label="Film Grain"
                        value={draft.filter.grain}
                        min={0}
                        max={100}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('grain', v)}
                      />
                      <SliderControl
                        label="Vignette"
                        value={draft.filter.vignette}
                        min={0}
                        max={100}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('vignette', v)}
                      />
                      <SliderControl
                        label="Glow / Bloom"
                        value={draft.filter.bloom}
                        min={0}
                        max={100}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('bloom', v)}
                      />
                      <SliderControl
                        label="Soft Focus Blur"
                        value={draft.filter.focusBlur}
                        min={0}
                        max={100}
                        defaultValue={0}
                        onChange={(v) => updateFilterParam('focusBlur', v)}
                      />
                      <SliderControl
                        label="Global Blur"
                        value={draft.filter.blur}
                        min={0}
                        max={16}
                        step={0.5}
                        defaultValue={0}
                        unit="px"
                        onChange={(v) => updateFilterParam('blur', v)}
                      />
                      <SliderControl
                        label="Color Grade Strength"
                        value={draft.filter.colorGradeStrength}
                        min={0}
                        max={60}
                        defaultValue={0}
                        unit="%"
                        onChange={(v) => updateFilterParam('colorGradeStrength', v)}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="flex items-center gap-2 text-xs text-[#C4C8CE]">
                        <span>Light Leak</span>
                        <select
                          value={draft.filter.lightLeak}
                          onChange={(e) =>
                            updateFilterParam('lightLeak', e.target.value as AILightLeakKind)
                          }
                          className="rounded-lg bg-black/50 border border-white/15 px-2.5 py-1 text-xs text-[#F0F1F3]"
                        >
                          {Array.from(ALLOWED_LIGHT_LEAKS).map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-[#C4C8CE]">
                        <span>Grade Tint</span>
                        <input
                          type="color"
                          value={draft.filter.colorGradeHex}
                          onChange={(e) => updateFilterParam('colorGradeHex', e.target.value)}
                          className="w-7 h-7 rounded-md bg-transparent border border-white/20 cursor-pointer"
                        />
                      </label>
                    </div>

                    {/* AR Layers Customization */}
                    {draft.kind === 'ar-lens' && draft.ar && draft.ar.layers.length > 0 && (
                      <div className="space-y-3 border-t border-white/10 pt-4">
                        <span className="text-[11px] uppercase tracking-wider text-[#858B94] font-medium block">
                          AR Layers ({draft.ar.layers.length})
                        </span>
                        <div className="space-y-2.5">
                          {draft.ar.layers.map((layer, idx) => (
                            <div
                              key={`${layer.kind}-${idx}`}
                              className="rounded-2xl bg-black/35 border border-white/10 p-3 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-[#F0F1F3] capitalize">
                                  {layer.kind.replace('-', ' ')} · {layer.variant}
                                </span>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="color"
                                    value={layer.primaryColor}
                                    onChange={(e) =>
                                      updateFirstARLayer(idx, { primaryColor: e.target.value })
                                    }
                                    title="Primary color"
                                    className="w-6 h-6 rounded bg-transparent border border-white/20 cursor-pointer"
                                  />
                                  <input
                                    type="color"
                                    value={layer.accentColor}
                                    onChange={(e) =>
                                      updateFirstARLayer(idx, { accentColor: e.target.value })
                                    }
                                    title="Accent color"
                                    className="w-6 h-6 rounded bg-transparent border border-white/20 cursor-pointer"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                                <SliderControl
                                  label="Scale"
                                  value={layer.scale}
                                  min={0.4}
                                  max={2}
                                  step={0.05}
                                  defaultValue={1}
                                  onChange={(v) => updateFirstARLayer(idx, { scale: v })}
                                />
                                <label className="flex flex-col gap-1 text-[11px] text-[#858B94]">
                                  <span>Animation</span>
                                  <select
                                    value={layer.animation}
                                    onChange={(e) =>
                                      updateFirstARLayer(idx, {
                                        animation: e.target.value as AIARAnimation,
                                      })
                                    }
                                    className="rounded-lg bg-black/50 border border-white/15 px-2 py-1 text-xs text-[#F0F1F3]"
                                  >
                                    {Array.from(ALLOWED_AR_ANIMATIONS).map((a) => (
                                      <option key={a} value={a}>
                                        {a}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label className="flex flex-col gap-1 text-[11px] text-[#858B94]">
                                  <span>Trigger</span>
                                  <select
                                    value={layer.trigger}
                                    onChange={(e) =>
                                      updateFirstARLayer(idx, {
                                        trigger: e.target.value as AIARExpressionTrigger,
                                      })
                                    }
                                    className="rounded-lg bg-black/50 border border-white/15 px-2 py-1 text-xs text-[#F0F1F3]"
                                  >
                                    {Array.from(ALLOWED_AR_TRIGGERS).map((t) => (
                                      <option key={t} value={t}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => handleApplyToCamera(draftId || `draft_${Date.now()}`, { ...draft, defaultIntensity: draftIntensity })}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-button-active text-xs font-medium"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Apply to Camera</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSavePrivate()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-button text-xs font-medium disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bookmark className="w-3.5 h-3.5" />}
                    <span>{draftId ? 'Update Private Save' : 'Save Privately'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openPublishModal({ ...draft, defaultIntensity: draftIntensity }, draftId)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-button text-xs font-medium"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Publish to Library</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(null);
                      setDraftId(null);
                    }}
                    className="ml-auto inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs text-[#858B94] hover:text-[#F0F1F3] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Discard</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Live Interactive Preview */}
          <div className="lg:sticky lg:top-8 space-y-3">
            {draft ? (
              <AIEffectPreviewCanvas definition={draft} intensityPct={draftIntensity} />
            ) : (
              <div className="glass-card rounded-3xl aspect-[3/4] p-6 flex flex-col items-center justify-center text-center gap-3">
                <div className="w-12 h-12 rounded-2xl glass-subtle flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-[#F0F1F3]" />
                </div>
                <p className="text-sm font-medium text-[#F0F1F3]">Live Preview Ready</p>
                <p className="text-xs text-[#858B94] max-w-[230px] leading-relaxed">
                  Describe a photographic style or interactive AR lens and preview it on a portrait, photo, or your live camera.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- MY EFFECTS TAB ---------------- */}
      {subTab === 'saved' && (
        <div className="space-y-5">
          {!user ? (
            <div className="glass-card rounded-3xl p-10 text-center space-y-4">
              <Bookmark className="w-7 h-7 text-[#C4C8CE] mx-auto" />
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-[#F0F1F3]">Your Private Effects Library</h2>
                <p className="text-xs text-[#858B94] max-w-md mx-auto">
                  Sign in with Google to save, customize, delete, and voluntarily publish your AI-created filters and AR lenses.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl glass-button-active text-xs font-medium"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : privateLoading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-[#858B94]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading your saved effects…</span>
            </div>
          ) : privateError ? (
            <div className="glass-panel rounded-2xl p-4 text-xs text-[#F0F1F3] flex items-center justify-between gap-3">
              <span>{privateError}</span>
              <button type="button" onClick={() => void loadPrivate()} className="glass-button px-3 py-1.5 rounded-lg">
                Retry
              </button>
            </div>
          ) : privateEffects.length === 0 ? (
            <div className="glass-card rounded-3xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#F0F1F3]">No saved AI effects yet</p>
              <p className="text-xs text-[#858B94]">
                Generate an effect in the Create tab and click Save Privately to keep it here.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('create')}
                className="glass-button-active inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Create an Effect</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {privateEffects.map((item) => (
                <article key={item.id} className="glass-card rounded-2xl overflow-hidden flex flex-col">
                  <div className="relative aspect-[3/4] bg-[#08090B] overflow-hidden">
                    <PhotoCard
                      src={getPreviewUrlForKey(item.previewAssetKey)}
                      alt={item.name}
                      filterCss={renderCardFilterCss(item.definition)}
                      overlayKind={item.definition.filter.lightLeak}
                      aspectClass="aspect-[3/4]"
                    />
                    <ProgressiveFrost heightClass="h-[46%]" />
                    <div className="absolute top-2.5 left-2.5 glass-subtle px-2 py-0.5 rounded-lg text-[10px] font-mono uppercase text-[#F0F1F3]">
                      {item.kind === 'ar-lens' ? 'AR Lens' : 'Filter'}
                    </div>
                    {item.publishedEffectId && (
                      <div className="absolute top-2.5 right-2.5 glass-subtle px-2 py-0.5 rounded-lg text-[10px] text-[#F0F1F3] inline-flex items-center gap-1">
                        <Globe className="w-2.5 h-2.5" />
                        <span>Published</span>
                      </div>
                    )}
                    <div className="absolute bottom-3 left-3 right-3 vv-frost-text">
                      <h3 className="text-sm font-semibold text-[#F5F6F8] truncate">{item.name}</h3>
                      <p className="text-[11px] text-[#E0E3E8] truncate capitalize">{item.category}</p>
                    </div>
                  </div>
                  <div className="p-3 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleApplyToCamera(item.id, item.definition)}
                      className="flex-1 glass-button-active px-2.5 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1"
                    >
                      <Camera className="w-3 h-3" />
                      <span>Use</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(item.definition);
                        setDraftId(item.id);
                        setDraftIntensity(item.defaultIntensity);
                        setDraftSummary(item.promptSummary);
                        setSubTab('create');
                      }}
                      className="glass-button px-2.5 py-1.5 rounded-lg text-[11px]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openPublishModal(item.definition, item.id)}
                      aria-label="Publish to public library"
                      className="glass-button p-1.5 rounded-lg"
                    >
                      <Globe className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePrivate(item.id)}
                      aria-label="Delete effect"
                      className="glass-button p-1.5 rounded-lg text-[#C4C8CE]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- PUBLIC LIBRARY TAB ---------------- */}
      {subTab === 'library' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="w-4 h-4 text-[#858B94] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search effects, tags, or creators…"
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-black/40 border border-white/12 text-xs text-[#F0F1F3] placeholder:text-[#858B94]"
              />
            </div>

            <div className="flex items-center gap-1 glass-subtle p-1 rounded-xl self-start">
              {(['all', 'filter', 'ar-lens'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLibraryKind(k)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-medium transition-all ${
                    libraryKind === k ? 'bg-[#F0F1F3] text-[#08090B]' : 'text-[#C4C8CE] hover:text-[#F0F1F3]'
                  }`}
                >
                  {k === 'all' ? 'All' : k === 'filter' ? 'Filters' : 'AR Lenses'}
                </button>
              ))}
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowFlaggedAdmin((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium ${
                  showFlaggedAdmin ? 'glass-button-active' : 'glass-button'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{showFlaggedAdmin ? 'Showing Flagged' : 'Moderation View'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setLibraryCategory('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 ${
                libraryCategory === 'all' ? 'glass-button-active' : 'glass-button'
              }`}
            >
              All Categories
            </button>
            {AI_EFFECT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setLibraryCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 ${
                  libraryCategory === cat.id ? 'glass-button-active' : 'glass-button'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {publicLoading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-[#858B94]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading public library…</span>
            </div>
          ) : publicError ? (
            <div className="glass-panel rounded-2xl p-4 text-xs text-[#F0F1F3] flex items-center justify-between gap-3">
              <span>{publicError}</span>
              <button type="button" onClick={() => void loadPublic()} className="glass-button px-3 py-1.5 rounded-lg">
                Retry
              </button>
            </div>
          ) : filteredPublic.length === 0 ? (
            <div className="glass-card rounded-3xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#F0F1F3]">No public effects match yet</p>
              <p className="text-xs text-[#858B94]">
                Be the first to generate an effect and voluntarily publish it for everyone.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredPublic.map((item) => {
                const isOwner = Boolean(user && item.creatorUid === user.uid);
                return (
                  <article key={item.id} className="glass-card rounded-2xl overflow-hidden flex flex-col">
                    <div className="relative aspect-[3/4] bg-[#08090B] overflow-hidden">
                      <PhotoCard
                        src={getPreviewUrlForKey(item.previewAssetKey)}
                        alt={item.name}
                        filterCss={renderCardFilterCss(item.definition)}
                        overlayKind={item.definition.filter.lightLeak}
                        aspectClass="aspect-[3/4]"
                      />
                      <ProgressiveFrost heightClass="h-[48%]" />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="glass-subtle px-2 py-0.5 rounded-lg text-[10px] font-mono uppercase text-[#F0F1F3]">
                          {item.kind === 'ar-lens' ? 'AR' : 'Filter'}
                        </span>
                        {item.status === 'flagged' && (
                          <span className="glass-subtle px-2 py-0.5 rounded-lg text-[10px] text-[#F0F1F3]">
                            Flagged ({item.reportCount})
                          </span>
                        )}
                      </div>
                      <div className="absolute bottom-3 left-3 right-3 vv-frost-text">
                        <h3 className="text-sm font-semibold text-[#F5F6F8] truncate">{item.name}</h3>
                        <p className="text-[11px] text-[#E0E3E8] truncate">
                          by {item.creatorName}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                      <p className="text-[11px] text-[#C4C8CE] line-clamp-2">{item.description}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => handleApplyToCamera(item.id, item.definition)}
                          className="flex-1 glass-button-active px-2.5 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1"
                        >
                          <Camera className="w-3 h-3" />
                          <span>Try</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSavePublicCopy(item)}
                          aria-label="Save private copy"
                          className="glass-button p-1.5 rounded-lg"
                        >
                          <Bookmark className="w-3.5 h-3.5" />
                        </button>
                        {!isOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setReportTarget(item);
                              setReportError(null);
                              setReportNote('');
                            }}
                            aria-label="Report effect"
                            className="glass-button p-1.5 rounded-lg text-[#C4C8CE]"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(isOwner || isAdmin) && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePublic(item)}
                            aria-label="Delete public effect"
                            className="glass-button p-1.5 rounded-lg text-[#C4C8CE]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {isAdmin && showFlaggedAdmin && (
                        <div className="flex gap-1.5 pt-1 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => void handleModerate(item, 'active')}
                            className="flex-1 glass-button px-2 py-1 rounded-lg text-[10px]"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleModerate(item, 'removed')}
                            className="flex-1 glass-button px-2 py-1 rounded-lg text-[10px]"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- EXPLICIT PUBLISH CONFIRMATION MODAL ---------------- */}
      {publishOpen && draft && (
        <div
          className="fixed inset-0 z-50 bg-black/82 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => !publishing && setPublishOpen(false)}
        >
          <div
            className="w-full max-w-md glass-strong rounded-3xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#F0F1F3]">Publish to Public Library</h3>
                <p className="text-xs text-[#858B94] mt-0.5">
                  Publishing is voluntary. Others will be able to preview, try, and save a copy of “{draft.name}”.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="w-8 h-8 rounded-xl glass-button flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#C4C8CE]">Creator Display Name</span>
                <input
                  type="text"
                  maxLength={40}
                  value={publishCreatorName}
                  onChange={(e) => setPublishCreatorName(e.target.value)}
                  className="w-full rounded-xl bg-black/45 border border-white/15 px-3.5 py-2 text-sm text-[#F0F1F3]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C4C8CE]">Library Category</span>
                <select
                  value={publishCategory}
                  onChange={(e) => setPublishCategory(e.target.value as AIEffectCategory)}
                  className="w-full rounded-xl bg-black/45 border border-white/15 px-3.5 py-2 text-sm text-[#F0F1F3]"
                >
                  {AI_EFFECT_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-start gap-2.5 pt-1 text-xs text-[#C4C8CE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishConfirmed}
                  onChange={(e) => setPublishConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#F0F1F3]"
                />
                <span>
                  I confirm I want to share this effect publicly under my display name, and it is safe, original, and appropriate for all users.
                </span>
              </label>
            </div>

            {publishError && (
              <p className="text-xs text-[#F0F1F3] bg-white/[0.06] border border-white/15 rounded-xl px-3 py-2">
                {publishError}
              </p>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                disabled={publishing}
                className="flex-1 glass-button py-2.5 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPublish()}
                disabled={publishing || !publishConfirmed}
                className="flex-1 glass-button-active py-2.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
              >
                {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{publishing ? 'Checking & Publishing…' : 'Confirm & Publish'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- REPORT MODAL ---------------- */}
      {reportTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/82 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => !reporting && setReportTarget(null)}
        >
          <div
            className="w-full max-w-md glass-strong rounded-3xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#F0F1F3]">Report Effect</h3>
                <p className="text-xs text-[#858B94] mt-0.5">
                  Reporting “{reportTarget.name}” by {reportTarget.creatorName}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="w-8 h-8 rounded-xl glass-button flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#C4C8CE]">Reason</span>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as EffectReportReason)}
                className="w-full rounded-xl bg-black/45 border border-white/15 px-3.5 py-2 text-sm text-[#F0F1F3]"
              >
                {AI_REPORT_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#C4C8CE]">Optional Note</span>
              <textarea
                rows={2}
                maxLength={300}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="Briefly describe the issue…"
                className="w-full rounded-xl bg-black/45 border border-white/15 px-3.5 py-2 text-xs text-[#F0F1F3] resize-none"
              />
            </label>

            {reportError && (
              <p className="text-xs text-[#F0F1F3] bg-white/[0.06] border border-white/15 rounded-xl px-3 py-2">
                {reportError}
              </p>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="flex-1 glass-button py-2.5 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reporting}
                onClick={() => void handleSubmitReport()}
                className="flex-1 glass-button-active py-2.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {reporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flag className="w-3.5 h-3.5" />}
                <span>Submit Report</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
