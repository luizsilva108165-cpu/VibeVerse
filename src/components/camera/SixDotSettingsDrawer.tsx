import { useEffect, useState } from 'react';
import {
  X,
  Zap,
  ZapOff,
  Timer,
  Grid3X3,
  SunMedium,
  Film,
  Sparkles,
  ScanFace,
  Wand2,
  Camera,
  CalendarDays,
  Frame,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Gauge,
  Activity,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Compass,
} from 'lucide-react';
import type {
  AppSettings,
  AspectRatioKey,
  CameraMode,
  FlashMode,
  PerformanceMode,
  TimerSeconds,
} from '../../types';
import type { ARTrackingDiagnostics } from '../../types/ar';
import type { PerformanceSnapshot } from '../../services/performanceManager';
import type { RecorderStats } from '../../hooks/useRecorder';
import { SliderControl } from '../SliderControl';

interface SixDotSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  mode: CameraMode;
  isVideoMode: boolean;
  flashMode: FlashMode;
  timerSeconds: TimerSeconds;
  aspectRatio: AspectRatioKey;
  exposure: number;
  qualityLabel: string;
  settings: AppSettings;
  arDiagnostics: ARTrackingDiagnostics | null;
  perfSnapshot: PerformanceSnapshot | null;
  recorderStats: RecorderStats | null;
  isRecording: boolean;
  onCycleFlash: () => void;
  onCycleTimer: () => void;
  onSelectAspect: (ratio: AspectRatioKey) => void;
  onChangeExposure: (ev: number) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenQuality: () => void;
  onOpenCameras: () => void;
  onOpenEffects: () => void;
  onOpenAR: () => void;
  onOpenBeauty: () => void;
  onRetryAR: () => void;
  defaultDiagnosticsExpanded?: boolean;
}

export function SixDotSettingsDrawer({
  open,
  onClose,
  mode,
  isVideoMode,
  flashMode,
  timerSeconds,
  aspectRatio,
  exposure,
  qualityLabel,
  settings,
  arDiagnostics,
  perfSnapshot,
  recorderStats,
  isRecording,
  onCycleFlash,
  onCycleTimer,
  onSelectAspect,
  onChangeExposure,
  onUpdateSettings,
  onOpenQuality,
  onOpenCameras,
  onOpenEffects,
  onOpenAR,
  onOpenBeauty,
  onRetryAR,
  defaultDiagnosticsExpanded = false,
}: SixDotSettingsDrawerProps) {
  const [diagOpen, setDiagOpen] = useState(defaultDiagnosticsExpanded);

  useEffect(() => {
    if (open) {
      setDiagOpen(defaultDiagnosticsExpanded);
    }
  }, [open, defaultDiagnosticsExpanded]);

  if (!open) return null;

  const tileBase =
    'flex flex-col items-center justify-center gap-1.5 rounded-2xl py-3 px-2 border transition-colors text-center';
  const tileIdle = 'bg-white/[0.05] text-[#E6E8EC] border-white/10 hover:bg-white/[0.1]';
  const tileActive = 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]';

  const modeLabel =
    mode === 'video'
      ? 'Vídeo'
      : mode === 'timelapse'
        ? 'Time-lapse'
        : mode === 'slowmo'
          ? 'Câmera lenta'
          : mode === 'portrait'
            ? 'Retrato'
            : mode === 'food'
              ? 'Comida'
              : mode === 'night'
                ? 'Noturno'
                : 'Foto';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[82vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#111317]/95 border border-white/15 p-4 sm:p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-[#F0F1F3]">Controles da Câmera</p>
            <p className="text-[11px] text-[#858B94]">
              Modo atual: {modeLabel} · {qualityLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar controles"
            className="w-8 h-8 rounded-full bg-white/[0.08] border border-white/12 flex items-center justify-center text-[#F0F1F3] hover:bg-white/15"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick grid tiles adapting to Photo vs Video */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onCycleFlash}
            className={`${tileBase} ${flashMode !== 'off' ? tileActive : tileIdle}`}
          >
            {flashMode === 'off' ? <ZapOff className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
            <span className="text-[10px] font-medium capitalize">
              {flashMode === 'off' ? 'Flash Off' : flashMode === 'auto' ? 'Auto' : 'On'}
            </span>
          </button>

          {isVideoMode ? (
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ includeAudioInVideo: !settings.includeAudioInVideo })
              }
              className={`${tileBase} ${settings.includeAudioInVideo ? tileActive : tileIdle}`}
            >
              {settings.includeAudioInVideo ? (
                <Mic className="w-4 h-4" />
              ) : (
                <MicOff className="w-4 h-4" />
              )}
              <span className="text-[10px] font-medium">
                {settings.includeAudioInVideo ? 'Áudio On' : 'Mudo'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onCycleTimer}
              className={`${tileBase} ${timerSeconds > 0 ? tileActive : tileIdle}`}
            >
              <Timer className="w-4 h-4" />
              <span className="text-[10px] font-medium">
                {timerSeconds === 0 ? 'Timer' : `${timerSeconds}s`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdateSettings({ showGrid: !settings.showGrid })}
            className={`${tileBase} ${settings.showGrid ? tileActive : tileIdle}`}
          >
            <Grid3X3 className="w-4 h-4" />
            <span className="text-[10px] font-medium">Grade</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ showLevelIndicator: !settings.showLevelIndicator })
            }
            className={`${tileBase} ${settings.showLevelIndicator ? tileActive : tileIdle}`}
          >
            <Compass className="w-4 h-4" />
            <span className="text-[10px] font-medium">Nível</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenQuality();
            }}
            className={`${tileBase} ${tileIdle}`}
          >
            <Film className="w-4 h-4" />
            <span className="text-[10px] font-medium truncate max-w-full">
              {isVideoMode ? 'Res./FPS' : 'Resolução'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ dateStampEnabled: !settings.dateStampEnabled })
            }
            className={`${tileBase} ${settings.dateStampEnabled ? tileActive : tileIdle}`}
          >
            <CalendarDays className="w-4 h-4" />
            <span className="text-[10px] font-medium">Data</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                includeBorderInExport: !settings.includeBorderInExport,
              })
            }
            className={`${tileBase} ${settings.includeBorderInExport ? tileActive : tileIdle}`}
          >
            <Frame className="w-4 h-4" />
            <span className="text-[10px] font-medium">Borda</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ shutterSoundEnabled: !settings.shutterSoundEnabled })
            }
            className={`${tileBase} ${settings.shutterSoundEnabled ? tileActive : tileIdle}`}
          >
            {settings.shutterSoundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span className="text-[10px] font-medium">Som</span>
          </button>
        </div>

        {/* Aspect Ratio */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#C4C8CE]">Proporção</p>
          <div className="flex gap-1.5">
            {(['3:4', '4:3', '1:1', '9:16', '16:9'] as AspectRatioKey[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onSelectAspect(r)}
                className={`flex-1 py-1.5 rounded-xl text-[11px] font-mono border transition-colors ${
                  aspectRatio === r
                    ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3] font-semibold'
                    : 'bg-white/[0.04] text-[#C4C8CE] border-white/10 hover:bg-white/[0.09]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {/* Exposure EV slider */}
        <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5">
          <div className="flex items-center gap-1.5 mb-1">
            <SunMedium className="w-3.5 h-3.5 text-[#C4C8CE]" />
            <span className="text-[11px] font-medium text-[#C4C8CE]">Exposição (EV)</span>
          </div>
          <SliderControl
            label="EV"
            value={exposure}
            min={-30}
            max={30}
            defaultValue={0}
            onChange={onChangeExposure}
          />
        </div>

        {/* VibeVerse Creative Tools Shortcuts */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#C4C8CE]">Ferramentas VibeVerse</p>
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCameras();
              }}
              className={`${tileBase} ${tileIdle}`}
            >
              <Camera className="w-4 h-4" />
              <span className="text-[10px] font-medium">Câmeras</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenEffects();
              }}
              className={`${tileBase} ${tileIdle}`}
            >
              <Sparkles className="w-4 h-4" />
              <span className="text-[10px] font-medium">Filtros</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAR();
              }}
              className={`${tileBase} ${tileIdle}`}
            >
              <ScanFace className="w-4 h-4" />
              <span className="text-[10px] font-medium">AR</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBeauty();
              }}
              className={`${tileBase} ${tileIdle}`}
            >
              <Wand2 className="w-4 h-4" />
              <span className="text-[10px] font-medium">Beleza</span>
            </button>
          </div>
        </div>

        {/* Performance Mode Quick Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#C4C8CE]" />
            <p className="text-[11px] font-medium text-[#C4C8CE]">Modo de Desempenho</p>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'performance', label: 'Eco' },
                { id: 'balanced', label: 'Equil.' },
                { id: 'quality', label: 'Máx.' },
              ] as Array<{ id: PerformanceMode; label: string }>
            ).map((opt) => {
              const active = (settings.performanceMode || 'auto') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ performanceMode: opt.id })}
                  className={`py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
                    active
                      ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                      : 'bg-white/[0.04] text-[#C4C8CE] border-white/10 hover:bg-white/[0.09]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Expandable Real Live Diagnostics */}
        <div className="rounded-2xl bg-black/40 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setDiagOpen((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-[#F0F1F3]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#C4C8CE]" />
              Diagnóstico ao vivo
            </span>
            {diagOpen ? (
              <ChevronUp className="w-4 h-4 text-[#858B94]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#858B94]" />
            )}
          </button>

          {diagOpen && (
            <div className="px-3.5 pb-3.5 pt-1 border-t border-white/10 space-y-2.5 text-[11px]">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <div>
                  <p className="text-[#858B94]">FPS do visor</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {perfSnapshot ? `${perfSnapshot.previewFps} fps (${perfSnapshot.avgFrameMs} ms)` : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">FPS gravação</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {isRecording && recorderStats
                      ? `${recorderStats.estimatedFps} fps`
                      : 'Inativo'}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">Quadros perdidos</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {perfSnapshot ? perfSnapshot.droppedFrames : 0}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">Perfil ativo</p>
                  <p className="font-mono text-[#F0F1F3] uppercase">
                    {perfSnapshot ? perfSnapshot.profile : 'balanced'}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">P95 / GPU submit</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {perfSnapshot
                      ? `${perfSnapshot.p95FrameMs} ms / ${perfSnapshot.lastGpuSubmitMs} ms`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">Abertura câmera</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {perfSnapshot?.cameraStartupMs !== null &&
                    perfSnapshot?.cameraStartupMs !== undefined
                      ? `${perfSnapshot.cameraStartupMs} ms`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">Memória JS / Total</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {perfSnapshot?.memoryUsedMb !== null && perfSnapshot?.memoryUsedMb !== undefined
                      ? `${perfSnapshot.memoryUsedMb} MB`
                      : 'N/D'}
                    {perfSnapshot?.totalMemoryMb
                      ? ` / ${(perfSnapshot.totalMemoryMb / 1024).toFixed(1)} GB`
                      : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">Térmico</p>
                  <p className="font-mono text-[#F0F1F3] capitalize">
                    {perfSnapshot?.thermalStatus && perfSnapshot.thermalStatus !== 'unknown'
                      ? perfSnapshot.thermalStatus
                      : 'N/D'}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">Rastreamento AR</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {arDiagnostics
                      ? `${arDiagnostics.status} · ${arDiagnostics.delegate}`
                      : 'Sob demanda'}
                  </p>
                </div>
                <div>
                  <p className="text-[#858B94]">Origem do modelo</p>
                  <p className="font-mono text-[#F0F1F3]">
                    {arDiagnostics
                      ? `${arDiagnostics.modelSource} / wasm:${arDiagnostics.wasmSource}`
                      : 'local'}
                  </p>
                </div>
              </div>

              <div className="pt-1.5 border-t border-white/10 flex items-center justify-between gap-2">
                <p className="text-[10px] text-[#858B94]">
                  ToF: opcional (não exigido para lentes faciais).
                </p>
                <button
                  type="button"
                  onClick={onRetryAR}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/15 text-[10px] text-[#F0F1F3]"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reiniciar AR</span>
                </button>
              </div>

              {arDiagnostics?.lastError && (
                <p className="text-[10px] text-rose-300 bg-rose-950/50 border border-rose-500/25 rounded-lg p-2 break-words">
                  {arDiagnostics.lastError}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
