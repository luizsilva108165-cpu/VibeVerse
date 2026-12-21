/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import type {
  AppSettings,
  BeautySettings,
  CameraMode,
  CameraSimulationId,
  MediaItem,
  NavSection,
  PendingStudioLoad,
  VibePack,
} from './types';
import { DEFAULT_BEAUTY_SETTINGS } from './data/beauty';
import { getCameraSimulationById } from './data/cameraSimulations';
import {
  applyFrostedBlurPreference,
  loadSettings,
  resetSettings,
  saveSettings,
} from './services/settingsService';
import {
  loadActivePackIds,
  loadFavoriteCameraIds,
  saveActivePackIds,
  saveFavoriteCameraIds,
} from './services/vibePacksService';
import {
  clearAllMedia,
  deleteMediaItem,
  listMediaItems,
  updateMediaItem,
} from './services/localMediaStore';
import { AppShell } from './components/AppShell';
import { CameraView } from './components/CameraView';
import { StylesView } from './components/StylesView';
import { BeautyView } from './components/BeautyView';
import { EffectsView } from './components/EffectsView';
import { StudioView } from './components/StudioView';
import { GalleryView } from './components/GalleryView';
import { SettingsView } from './components/SettingsView';
import { VibeVerseAIStudio } from './components/ai/VibeVerseAIStudio';
import { WelcomeOnboardingModal } from './components/calibration/WelcomeOnboardingModal';
import { FaceCalibrationWizard } from './components/calibration/FaceCalibrationWizard';
import { faceCalibrationStorage } from './services/effects/calibration/FaceCalibrationStorage';
import type { FaceCalibrationProfile } from './services/effects/calibration/FaceCalibrationTypes';

const FAV_LENSES_KEY = 'vibeverse_favorite_lenses_v1';

function loadFavoriteLenses(): string[] {
  try {
    const raw = localStorage.getItem(FAV_LENSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('camera');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeFilterId, setActiveFilterId] = useState<string>('original');
  const [activeEffectId, setActiveEffectId] = useState<string>('effect-none');
  const [activeLensId, setActiveLensId] = useState<string>('ar-none');
  const [favoriteLensIds, setFavoriteLensIds] = useState<string[]>(() => loadFavoriteLenses());
  const [activeSimulationId, setActiveSimulationId] = useState<CameraSimulationId>(
    () => settings.activeSimulationId || 'standard'
  );
  const [activePackIds, setActivePackIds] = useState<string[]>(() => loadActivePackIds());
  const [favoriteCameraIds, setFavoriteCameraIds] = useState<CameraSimulationId[]>(() =>
    loadFavoriteCameraIds()
  );
  const [requestedCameraMode, setRequestedCameraMode] = useState<CameraMode | null>(null);
  const [beautySettings, setBeautySettings] = useState<BeautySettings>(() => ({
    ...DEFAULT_BEAUTY_SETTINGS,
  }));
  const [galleryItems, setGalleryItems] = useState<MediaItem[]>([]);
  const [latestThumbUrl, setLatestThumbUrl] = useState<string>('');
  const [pendingStudioLoad, setPendingStudioLoad] = useState<PendingStudioLoad | null>(null);
  const [aiStudioState, setAiStudioState] = useState<{
    sourceItem: MediaItem;
    initialEnhancedItem?: MediaItem | null;
  } | null>(null);
  const [calibrationProfiles, setCalibrationProfiles] = useState<FaceCalibrationProfile[]>([]);
  const [activeCalibrationProfile, setActiveCalibrationProfile] =
    useState<FaceCalibrationProfile | null>(null);
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(false);
  const [calibrationWizardOpen, setCalibrationWizardOpen] = useState<boolean>(false);

  useEffect(() => {
    listMediaItems().then(setGalleryItems);
    faceCalibrationStorage.loadProfiles().then((profiles) => {
      setCalibrationProfiles(profiles);
      const activeId = faceCalibrationStorage.getActiveProfileId();
      const found = profiles.find((p) => p.id === activeId) || profiles[0] || null;
      setActiveCalibrationProfile(found);
      const obState = faceCalibrationStorage.getOnboardingState();
      if (obState === 'NOT_STARTED') {
        faceCalibrationStorage.setOnboardingState('INTRO_SHOWN');
        setWelcomeOpen(true);
      }
    });
  }, []);

  useEffect(() => {
    applyFrostedBlurPreference(settings.frostedBlurEnabled !== false);
  }, [settings.frostedBlurEnabled]);

  // Lock page scrolling while the immersive single-screen Camera view is mounted
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    if (activeSection === 'camera') {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [activeSection]);

  useEffect(() => {
    const latest = galleryItems.find((i) => i.type === 'photo') || null;
    if (!latest) {
      setLatestThumbUrl('');
      return;
    }
    if (latest.blob) {
      const url = URL.createObjectURL(latest.blob);
      setLatestThumbUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setLatestThumbUrl(latest.dataUrl || '');
  }, [galleryItems]);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleToggleFavoriteLens = useCallback((lensId: string) => {
    setFavoriteLensIds((prev) => {
      const next = prev.includes(lensId)
        ? prev.filter((id) => id !== lensId)
        : [...prev, lensId];
      try {
        localStorage.setItem(FAV_LENSES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleToggleFavoriteCamera = useCallback((simId: CameraSimulationId) => {
    setFavoriteCameraIds((prev) => {
      const next = prev.includes(simId) ? prev.filter((id) => id !== simId) : [...prev, simId];
      saveFavoriteCameraIds(next);
      return next;
    });
  }, []);

  const handleTogglePack = useCallback((packId: string) => {
    setActivePackIds((prev) => {
      const next = prev.includes(packId) ? prev.filter((id) => id !== packId) : [...prev, packId];
      saveActivePackIds(next);
      return next;
    });
  }, []);

  const handleSelectSimulation = useCallback(
    (simId: CameraSimulationId) => {
      const sim = getCameraSimulationById(simId);
      setActiveSimulationId(sim.id);
      handleUpdateSettings({ activeSimulationId: sim.id });
    },
    [handleUpdateSettings]
  );

  const handleApplyPackToCamera = useCallback(
    (pack: VibePack) => {
      handleSelectSimulation(pack.defaultCameraId);
      setActiveFilterId(pack.defaultFilterId);
      if (pack.defaultEffectId) {
        setActiveEffectId(pack.defaultEffectId);
      }
      if (pack.recommendedMode) {
        setRequestedCameraMode(pack.recommendedMode);
      }
      const sim = getCameraSimulationById(pack.defaultCameraId);
      if (sim.suggestDateStamp) {
        handleUpdateSettings({ dateStampEnabled: true });
      }
      setActiveSection('camera');
    },
    [handleSelectSimulation, handleUpdateSettings]
  );

  const handleResetSettings = useCallback(() => {
    setSettings(resetSettings());
  }, []);

  const handleMediaSaved = useCallback((item: MediaItem) => {
    setGalleryItems((prev) => [item, ...prev.filter((i) => i.id !== item.id)]);
  }, []);

  const handleToggleFavorite = useCallback(
    async (id: string) => {
      const target = galleryItems.find((i) => i.id === id);
      if (!target) return;
      const updated = await updateMediaItem(id, { favorite: !target.favorite });
      if (updated) {
        setGalleryItems((prev) => prev.map((i) => (i.id === id ? updated : i)));
      }
    },
    [galleryItems]
  );

  const handleDeleteMedia = useCallback(async (id: string) => {
    await deleteMediaItem(id);
    setGalleryItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const handleClearAllMedia = useCallback(async () => {
    await clearAllMedia();
    setGalleryItems([]);
  }, []);

  const handleOpenInStudioFromStyle = useCallback((filterId: string, sampleUrl: string) => {
    setActiveFilterId(filterId);
    setPendingStudioLoad({
      srcUrl: sampleUrl,
      mediaType: 'photo',
      title: 'Prévia de Estilo',
      filterId,
    });
    setActiveSection('studio');
  }, []);

  const handleOpenInStudioFromEffect = useCallback((effectId: string, sampleUrl: string) => {
    setActiveEffectId(effectId);
    setPendingStudioLoad({
      srcUrl: sampleUrl,
      mediaType: 'photo',
      title: 'Estudo de Efeito',
      effectId,
    });
    setActiveSection('studio');
  }, []);

  const handleOpenInStudioFromLens = useCallback((lensId: string, sampleUrl: string) => {
    setActiveLensId(lensId);
    setPendingStudioLoad({
      srcUrl: sampleUrl,
      mediaType: 'photo',
      title: 'Teste de Lente AR',
      lensId,
    });
    setActiveSection('studio');
  }, []);

  const handleEditGalleryItemInStudio = useCallback((item: MediaItem, url: string) => {
    setPendingStudioLoad({
      mediaId: item.id,
      srcUrl: url,
      mediaType: item.type,
      title: item.title,
      filterId: item.filterId,
      effectId: item.effectId,
      lensId: item.lensId,
      editState: item.editState,
    });
    setActiveSection('studio');
  }, []);

  const handleOpenAIStudio = useCallback(
    (sourceItem: MediaItem, initialEnhancedItem?: MediaItem | null) => {
      setAiStudioState({ sourceItem, initialEnhancedItem: initialEnhancedItem || null });
    },
    []
  );

  const handleApplyAIEffectToCamera = useCallback(
    (selection: { filterId: string | null; lensId: string | null; name: string }) => {
      if (selection.filterId) {
        setActiveFilterId(selection.filterId);
      } else {
        setActiveFilterId('original');
      }
      if (selection.lensId) {
        setActiveLensId(selection.lensId);
      } else {
        setActiveLensId('ar-none');
      }
      setActiveSection('camera');
    },
    []
  );

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      galleryCount={galleryItems.length}
    >
      {activeSection === 'camera' && (
        <CameraView
          settings={settings}
          activeFilterId={activeFilterId}
          activeEffectId={activeEffectId}
          activeLensId={activeLensId}
          favoriteLensIds={favoriteLensIds}
          activeSimulationId={activeSimulationId}
          favoriteCameraIds={favoriteCameraIds}
          beautySettings={beautySettings}
          latestMediaItem={galleryItems[0] || null}
          latestMediaUrl={latestThumbUrl}
          requestedCameraMode={requestedCameraMode}
          onClearRequestedCameraMode={() => setRequestedCameraMode(null)}
          onSelectFilter={setActiveFilterId}
          onSelectEffect={setActiveEffectId}
          onSelectLens={setActiveLensId}
          onToggleFavoriteLens={handleToggleFavoriteLens}
          onSelectSimulation={handleSelectSimulation}
          onToggleFavoriteCamera={handleToggleFavoriteCamera}
          onUpdateSettings={handleUpdateSettings}
          onMediaSaved={handleMediaSaved}
          onCloseCamera={() => setActiveSection('styles')}
          onOpenGallery={() => setActiveSection('gallery')}
          onOpenStudio={() => setActiveSection('studio')}
          onOpenStyles={() => setActiveSection('styles')}
          onOpenBeauty={() => setActiveSection('beauty')}
          onOpenEffects={() => setActiveSection('effects')}
          onOpenSettings={() => setActiveSection('settings')}
          onOpenAIStudio={handleOpenAIStudio}
          calibrationProfiles={calibrationProfiles}
          activeCalibrationProfile={activeCalibrationProfile}
          onOpenCalibration={() => setCalibrationWizardOpen(true)}
        />
      )}

      {activeSection === 'styles' && (
        <StylesView
          activeFilterId={activeFilterId}
          activeSimulationId={activeSimulationId}
          activePackIds={activePackIds}
          favoriteCameraIds={favoriteCameraIds}
          onApplyToCamera={(id) => {
            setActiveFilterId(id);
            setActiveSection('camera');
          }}
          onApplyAIEffectToCamera={handleApplyAIEffectToCamera}
          onSelectSimulation={(simId) => {
            handleSelectSimulation(simId);
            const sim = getCameraSimulationById(simId);
            setActiveFilterId(sim.defaultFilterId);
            if (sim.isDefault) {
              setActiveEffectId('effect-none');
              handleUpdateSettings({ dateStampEnabled: false, includeBorderInExport: false });
            }
            setActiveSection('camera');
          }}
          onToggleFavoriteCamera={handleToggleFavoriteCamera}
          onTogglePack={handleTogglePack}
          onApplyPackToCamera={handleApplyPackToCamera}
          onOpenInStudio={handleOpenInStudioFromStyle}
        />
      )}

      {activeSection === 'beauty' && (
        <BeautyView
          beautySettings={beautySettings}
          onChangeBeauty={setBeautySettings}
          onApplyToCamera={() => setActiveSection('camera')}
        />
      )}

      {activeSection === 'effects' && (
        <EffectsView
          activeEffectId={activeEffectId}
          activeLensId={activeLensId}
          favoriteLensIds={favoriteLensIds}
          onApplyToCamera={(id) => {
            setActiveEffectId(id);
            setActiveSection('camera');
          }}
          onApplyLensToCamera={(id) => {
            setActiveLensId(id);
            setActiveSection('camera');
          }}
          onApplyAIEffectToCamera={handleApplyAIEffectToCamera}
          onToggleFavoriteLens={handleToggleFavoriteLens}
          onOpenInStudio={handleOpenInStudioFromEffect}
          onOpenLensInStudio={handleOpenInStudioFromLens}
        />
      )}

      {activeSection === 'studio' && (
        <StudioView
          settings={settings}
          galleryItems={galleryItems}
          defaultBeauty={beautySettings}
          pendingLoad={pendingStudioLoad}
          onClearPendingLoad={() => setPendingStudioLoad(null)}
          onMediaSaved={handleMediaSaved}
          onDeleteMedia={handleDeleteMedia}
          onOpenAIStudio={(item) => handleOpenAIStudio(item, null)}
        />
      )}

      {activeSection === 'gallery' && (
        <GalleryView
          items={galleryItems}
          onToggleFavorite={handleToggleFavorite}
          onDelete={handleDeleteMedia}
          onEditInStudio={handleEditGalleryItemInStudio}
          onOpenAIStudio={(item) => handleOpenAIStudio(item, null)}
          onOpenCamera={() => setActiveSection('camera')}
        />
      )}

      {activeSection === 'settings' && (
        <SettingsView
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onResetSettings={handleResetSettings}
          onClearAllMedia={handleClearAllMedia}
        />
      )}

      <VibeVerseAIStudio
        open={Boolean(aiStudioState)}
        sourceItem={aiStudioState?.sourceItem || null}
        initialEnhancedItem={aiStudioState?.initialEnhancedItem || null}
        onClose={() => setAiStudioState(null)}
        onMediaSaved={handleMediaSaved}
        onDeleteMedia={handleDeleteMedia}
      />

      <WelcomeOnboardingModal
        isOpen={welcomeOpen}
        onStartCalibration={() => {
          setWelcomeOpen(false);
          setCalibrationWizardOpen(true);
        }}
        onSkip={() => {
          faceCalibrationStorage.setOnboardingState('SKIPPED');
          setWelcomeOpen(false);
        }}
      />

      <FaceCalibrationWizard
        isOpen={calibrationWizardOpen}
        defaultProfileLabel={
          calibrationProfiles.length === 0
            ? 'Meu rosto'
            : `Perfil ${calibrationProfiles.length + 1}`
        }
        onComplete={(profile) => {
          setCalibrationProfiles((prev) => {
            const exists = prev.some((p) => p.id === profile.id);
            return exists ? prev.map((p) => (p.id === profile.id ? profile : p)) : [...prev, profile];
          });
          setActiveCalibrationProfile(profile);
          setCalibrationWizardOpen(false);
        }}
        onCancel={() => setCalibrationWizardOpen(false)}
      />
    </AppShell>
  );
}
