import { X, Check, Lock, Info, Film, Image as ImageIcon } from 'lucide-react';
import type {
  ActualStreamReport,
  DetectedCameraDevice,
  PhotoCapabilityInfo,
  PhotoResolutionTier,
  VideoCapabilityMatrix,
  VideoFrameRateOption,
  VideoResolutionPresetId,
} from '../../types/hardware';
import {
  VIDEO_FPS_OPTIONS,
  androidCamera2Provider,
  androidCameraXProvider,
  getResolutionSpecById,
} from '../../services/hardware/capabilityManager';

interface VideoQualityPanelProps {
  isOpen: boolean;
  isRecording: boolean;
  activeTab?: 'video' | 'photo';
  selectedResolution: VideoResolutionPresetId;
  selectedFps: VideoFrameRateOption;
  autoQuality: boolean;
  selectedPhotoTier: PhotoResolutionTier;
  videoMatrix: VideoCapabilityMatrix;
  photoCapability: PhotoCapabilityInfo;
  activeDevice: DetectedCameraDevice | null;
  streamReport: ActualStreamReport | null;
  onClose: () => void;
  onSelectAuto: () => void;
  onSelectVideoCombo: (resId: Exclude<VideoResolutionPresetId, 'auto'>, fps: VideoFrameRateOption) => void;
  onSelectPhotoTier: (tier: PhotoResolutionTier) => void;
}

export function VideoQualityPanel({
  isOpen,
  isRecording,
  selectedResolution,
  selectedFps,
  autoQuality,
  selectedPhotoTier,
  videoMatrix,
  photoCapability,
  activeDevice,
  streamReport,
  onClose,
  onSelectAuto,
  onSelectVideoCombo,
  onSelectPhotoTier,
}: VideoQualityPanelProps) {
  if (!isOpen) return null;

  const effectiveResId: Exclude<VideoResolutionPresetId, 'auto'> =
    selectedResolution === 'auto' ? videoMatrix.recommended.resolutionId : selectedResolution;
  const effectiveFps: VideoFrameRateOption =
    selectedResolution === 'auto' ? videoMatrix.recommended.fps : selectedFps;
  const activeSpec = getResolutionSpecById(effectiveResId);

  const cameraXStatus = androidCameraXProvider.getStatus();
  const camera2Status = androidCamera2Provider.getStatus();

  const activeCombo = videoMatrix.combinations.find(
    (c) => c.resolutionId === effectiveResId && c.fps === effectiveFps
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/58 backdrop-blur-[3px] sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Qualidade de Vídeo e Resolução Fotográfica"
        className="w-full sm:max-w-lg max-h-[82dvh] rounded-t-3xl sm:rounded-3xl glass-strong flex flex-col overflow-hidden animate-view-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#F0F1F3]">
              Qualidade e Sensor
            </h2>
            <p className="text-xs text-[#858B94] truncate mt-0.5">
              {activeDevice?.displayName || 'Câmera ativa'}
              {streamReport?.width ? ` · ${streamReport.width}×${streamReport.height}` : ''}
              {streamReport?.frameRate ? ` · ${streamReport.frameRate} FPS` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações de qualidade"
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto vibe-scroll p-5 space-y-6">
          {isRecording && (
            <div className="p-3 rounded-xl bg-white/[0.06] border border-white/14 text-xs text-[#C4C8CE] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Não é possível alterar resolução ou FPS durante uma gravação ativa.</span>
            </div>
          )}

          {/* === VIDEO SECTION === */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-[#C4C8CE]" strokeWidth={1.8} />
                <h3 className="text-sm font-semibold text-[#F0F1F3]">Vídeo</h3>
              </div>
              <span className="text-[11px] font-mono text-[#F0F1F3] bg-white/[0.08] border border-white/14 px-2.5 py-0.5 rounded-lg">
                {autoQuality ? `AUTO · ${activeSpec.shortLabel} ${effectiveFps}` : `${activeSpec.shortLabel} · ${effectiveFps} FPS`}
              </span>
            </div>

            {/* Auto mode toggle */}
            <button
              type="button"
              disabled={isRecording}
              onClick={onSelectAuto}
              className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all disabled:opacity-45 ${
                autoQuality
                  ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                  : 'bg-white/[0.04] text-[#F0F1F3] border-white/12 hover:border-white/28'
              }`}
            >
              <div>
                <span className="block text-xs font-semibold">Automático (Recomendado)</span>
                <span
                  className={`block text-[11px] mt-0.5 ${
                    autoQuality ? 'text-[#292D33]' : 'text-[#858B94]'
                  }`}
                >
                  Seleciona a melhor combinação confiável ({getResolutionSpecById(videoMatrix.recommended.resolutionId).label} · {videoMatrix.recommended.fps} FPS)
                </span>
              </div>
              {autoQuality && <Check className="w-4 h-4 shrink-0" strokeWidth={2.5} />}
            </button>

            {/* Resolutions */}
            <div className="space-y-2">
              <p className="text-[11px] text-[#858B94]">Resolução</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {videoMatrix.resolutions.map(({ spec, supported, reason, availableFps }) => {
                  const selected = !autoQuality && effectiveResId === spec.id;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      disabled={isRecording || !supported}
                      title={!supported ? reason || 'Não disponível neste dispositivo.' : `${spec.width}×${spec.height}`}
                      onClick={() => {
                        const targetFps = availableFps.includes(effectiveFps)
                          ? effectiveFps
                          : availableFps[0];
                        if (targetFps) onSelectVideoCombo(spec.id, targetFps);
                      }}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        !supported
                          ? 'bg-white/[0.02] border-white/8 text-[#858B94]/70 cursor-not-allowed'
                          : selected
                            ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                            : 'bg-white/[0.05] text-[#F0F1F3] border-white/12 hover:bg-white/[0.1]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold">{spec.label}</span>
                        {!supported && <Lock className="w-3 h-3 shrink-0 opacity-70" />}
                      </div>
                      <span
                        className={`block text-[10px] font-mono mt-0.5 ${
                          selected ? 'text-[#292D33]' : 'text-[#858B94]'
                        }`}
                      >
                        {spec.width}×{spec.height}
                      </span>
                      {!supported && (
                        <span className="block text-[9px] text-[#858B94] mt-1 leading-tight">
                          Não disponível neste dispositivo.
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Frame rates */}
            <div className="space-y-2">
              <p className="text-[11px] text-[#858B94]">Taxa de quadros</p>
              <div className="grid grid-cols-3 gap-2">
                {VIDEO_FPS_OPTIONS.map((fps) => {
                  const combo = videoMatrix.combinations.find(
                    (c) => c.resolutionId === effectiveResId && c.fps === fps
                  );
                  const supported = Boolean(combo?.supported);
                  const selected = !autoQuality && effectiveFps === fps && supported;
                  return (
                    <button
                      key={fps}
                      type="button"
                      disabled={isRecording || !supported}
                      title={!supported ? combo?.reason || 'Não disponível neste dispositivo.' : `${fps} FPS`}
                      onClick={() => onSelectVideoCombo(effectiveResId, fps)}
                      className={`py-2.5 px-2 rounded-xl border text-center transition-all ${
                        !supported
                          ? 'bg-white/[0.02] border-white/8 text-[#858B94]/70 cursor-not-allowed'
                          : selected
                            ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                            : 'bg-white/[0.05] text-[#F0F1F3] border-white/12 hover:bg-white/[0.1]'
                      }`}
                    >
                      <span className="block text-xs font-mono font-semibold">{fps} FPS</span>
                      {!supported && (
                        <span className="block text-[9px] text-[#858B94] mt-0.5 leading-tight">
                          Indisponível
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {activeCombo && activeCombo.supported && activeCombo.bitrateBps && (
                <p className="text-[10px] font-mono text-[#858B94]">
                  Codec: {activeCombo.mimeType} · Bitrate alvo: {Math.round(activeCombo.bitrateBps / 1_000_000)} Mbps
                </p>
              )}
              {videoMatrix.combinations.some((c) => c.resolutionId === effectiveResId && !c.supported && c.reason) && (
                <p className="text-[11px] text-[#858B94] leading-relaxed">
                  {videoMatrix.combinations.find((c) => c.resolutionId === effectiveResId && !c.supported && c.reason)?.reason}
                </p>
              )}
            </div>
          </section>

          {/* === PHOTO RESOLUTION SECTION === */}
          <section className="space-y-3 pt-4 border-t border-white/10">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#C4C8CE]" strokeWidth={1.8} />
              <h3 className="text-sm font-semibold text-[#F0F1F3]">Resolução de Foto</h3>
            </div>

            <div className="space-y-2">
              {photoCapability.tiers.map((tier) => {
                const selected = selectedPhotoTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    disabled={!tier.supported}
                    onClick={() => onSelectPhotoTier(tier.id)}
                    className={`w-full p-3 rounded-2xl border text-left flex items-start justify-between gap-3 transition-all ${
                      selected
                        ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                        : 'bg-white/[0.04] text-[#F0F1F3] border-white/12 hover:bg-white/[0.08]'
                    } disabled:opacity-40`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold">{tier.label}</span>
                        {tier.verifiedMegapixels !== undefined && (
                          <span
                            className={`text-[10px] font-mono ${
                              selected ? 'text-[#292D33]' : 'text-[#C4C8CE]'
                            }`}
                          >
                            {tier.verifiedMegapixels} MP
                          </span>
                        )}
                        {tier.width && tier.height && (
                          <span
                            className={`text-[10px] font-mono ${
                              selected ? 'text-[#292D33]' : 'text-[#858B94]'
                            }`}
                          >
                            {tier.width}×{tier.height}
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-[11px] leading-snug ${
                          selected ? 'text-[#292D33]' : 'text-[#858B94]'
                        }`}
                      >
                        {tier.note}
                      </p>
                    </div>
                    {selected && <Check className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>

            {photoCapability.honestWebLimitationNote && (
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-2 text-[11px] text-[#858B94] leading-relaxed">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C4C8CE]" />
                <span>{photoCapability.honestWebLimitationNote}</span>
              </div>
            )}
          </section>

          {/* === HARDWARE & NATIVE BRIDGE STATUS === */}
          <section className="pt-4 border-t border-white/10 space-y-2 text-[11px] text-[#858B94]">
            <div className="flex justify-between gap-2">
              <span>Provedor ativo</span>
              <span className="text-[#F0F1F3] font-mono">WebCameraProvider</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Array físico do sensor</span>
              <span className="text-[#F0F1F3] font-mono">
                {photoCapability.sensorPixelArray
                  ? `${photoCapability.sensorPixelArray.width}×${photoCapability.sensorPixelArray.height}`
                  : 'Não exposto na web'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>CameraX / Camera2 nativo</span>
              <span className="text-[#C4C8CE]">
                {cameraXStatus.available || camera2Status.available ? 'Conectado' : 'Apenas app Android'}
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
