import React, { useEffect, useRef, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, RotateCcw, Shield } from 'lucide-react';
import { MediaPipeFaceLandmarkerProvider } from '../../services/ar/mediaPipeProvider';
import { estimateLightingFromCanvas } from '../../services/ar/three/sceneLighting';
import { FaceCalibrationController, type WizardTickState } from '../../services/effects/calibration/FaceCalibrationController';
import {
  CALIBRATION_STAGES,
  type FaceCalibrationProfile,
} from '../../services/effects/calibration/FaceCalibrationTypes';
import { faceCalibrationStorage } from '../../services/effects/calibration/FaceCalibrationStorage';

interface FaceCalibrationWizardProps {
  isOpen: boolean;
  onComplete: (profile: FaceCalibrationProfile) => void;
  onCancel: () => void;
  defaultProfileLabel?: string;
}

export const FaceCalibrationWizard: React.FC<FaceCalibrationWizardProps> = ({
  isOpen,
  onComplete,
  onCancel,
  defaultProfileLabel = 'Meu rosto',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<FaceCalibrationController>(new FaceCalibrationController());
  const providerRef = useRef<MediaPipeFaceLandmarkerProvider | null>(null);

  const [tick, setTick] = useState<WizardTickState>({
    stage: CALIBRATION_STAGES[0],
    stageIndex: 0,
    totalStages: CALIBRATION_STAGES.length,
    stageProgress: 0,
    overallProgress: 0,
    feedbackPt: 'Iniciando câmera frontal...',
    completed: false,
    poseAligned: false,
  });
  const [failed, setFailed] = useState(false);
  const [pendingProfile, setPendingProfile] = useState<FaceCalibrationProfile | null>(null);
  const [profileLabel, setProfileLabel] = useState(defaultProfileLabel);
  const [saving, setSaving] = useState(false);

  const stopResources = () => {
    const v = videoRef.current;
    if (v?.srcObject) {
      const stream = v.srcObject as MediaStream;
      stream.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    }
    providerRef.current?.dispose();
    providerRef.current = null;
  };

  const startSession = () => {
    setFailed(false);
    setPendingProfile(null);
    controllerRef.current.reset();
    setTick({
      stage: CALIBRATION_STAGES[0],
      stageIndex: 0,
      totalStages: CALIBRATION_STAGES.length,
      stageProgress: 0,
      overallProgress: 0,
      feedbackPt: CALIBRATION_STAGES[0].instructionPt,
      completed: false,
      poseAligned: false,
    });
  };

  useEffect(() => {
    if (!isOpen) {
      stopResources();
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let startedAt = Date.now();
    faceCalibrationStorage.setOnboardingState('CALIBRATION_IN_PROGRESS');
    startSession();

    const boot = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const provider = new MediaPipeFaceLandmarkerProvider();
        providerRef.current = provider;
        await provider.initialize('VIDEO', 2);
        if (cancelled) return;

        startedAt = Date.now();
        const loop = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const ov = overlayCanvasRef.current;
          if (v && ov && v.readyState >= 2) {
            const w = v.videoWidth || 640;
            const h = v.videoHeight || 480;
            if (ov.width !== w || ov.height !== h) {
              ov.width = w;
              ov.height = h;
            }
            const octx = ov.getContext('2d');
            const faces = provider.detectForVideo(v, performance.now());

            // Sample ambient brightness cheaply at low resolution
            let brightness = 0.6;
            if (!sampleCanvasRef.current) {
              sampleCanvasRef.current = document.createElement('canvas');
              sampleCanvasRef.current.width = 64;
              sampleCanvasRef.current.height = 48;
            }
            const sctx = sampleCanvasRef.current.getContext('2d');
            if (sctx) {
              sctx.drawImage(v, 0, 0, 64, 48);
              brightness = estimateLightingFromCanvas(sctx, 64, 48).brightness;
            }

            const nextTick = controllerRef.current.processFrame(faces, brightness, Date.now());
            setTick(nextTick);

            // Draw live subtle facial mesh outline for user confidence
            if (octx) {
              octx.clearRect(0, 0, w, h);
              if (faces[0]?.landmarks) {
                octx.fillStyle = nextTick.poseAligned ? 'rgba(52, 211, 153, 0.85)' : 'rgba(240, 241, 243, 0.55)';
                const lms = faces[0].landmarks;
                const keyPts = [10, 33, 133, 152, 168, 234, 263, 291, 362, 454, 61, 1, 13, 14];
                for (const idx of keyPts) {
                  const pt = lms[idx];
                  if (!pt) continue;
                  const px = (1 - pt.x) * w;
                  const py = pt.y * h;
                  octx.beginPath();
                  octx.arc(px, py, 3, 0, Math.PI * 2);
                  octx.fill();
                }
              }
            }

            if (nextTick.completed) {
              const built = controllerRef.current.finalizeProfile(profileLabel);
              setPendingProfile(built);
              return;
            }

            // Fail gracefully if user cannot finish after 90s with zero progress
            if (Date.now() - startedAt > 90_000 && nextTick.overallProgress < 0.25) {
              setFailed(true);
              faceCalibrationStorage.setOnboardingState('RETRY_REQUIRED');
              return;
            }
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch {
        if (!cancelled) {
          setFailed(true);
          faceCalibrationStorage.setOnboardingState('RETRY_REQUIRED');
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stopResources();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConfirmSave = async () => {
    if (!pendingProfile) return;
    setSaving(true);
    try {
      const updated = { ...pendingProfile, label: profileLabel.trim() || 'Meu rosto' };
      await faceCalibrationStorage.saveProfile(updated);
      stopResources();
      onComplete(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleSkipWithoutSaving = () => {
    faceCalibrationStorage.setOnboardingState('SKIPPED');
    stopResources();
    onCancel();
  };

  const ringRadius = 118;
  const ringCirc = 2 * Math.PI * ringRadius;
  const dashOffset = ringCirc * (1 - tick.overallProgress);

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#08090B] flex flex-col items-center justify-between px-5 py-6 text-[#F0F1F3]"
      role="dialog"
      aria-modal="true"
      aria-label="Calibração facial VibeVerse"
    >
      {/* Top Bar */}
      <div className="w-full max-w-[440px] flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-[#A8B0BC]">
          <Shield className="w-3.5 h-3.5 text-emerald-400" />
          <span>Processamento 100% local</span>
        </div>
        <button
          type="button"
          onClick={handleSkipWithoutSaving}
          aria-label="Cancelar calibração"
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
        >
          <X className="w-4.5 h-4.5" />
        </button>
      </div>

      {/* Live Preview Ring */}
      <div className="relative flex flex-col items-center justify-center w-full max-w-[440px] my-2">
        <div className="relative w-[264px] h-[310px] flex items-center justify-center">
          <div className="w-[232px] h-[278px] rounded-[50%] overflow-hidden bg-black border border-white/15 relative">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            <canvas
              ref={overlayCanvasRef}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
          </div>

          <svg
            className="absolute inset-0 w-full h-full pointer-events-none -rotate-90"
            viewBox="0 0 264 264"
          >
            <circle
              cx="132"
              cy="132"
              r={ringRadius}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="4"
            />
            <circle
              cx="132"
              cy="132"
              r={ringRadius}
              fill="none"
              stroke={tick.poseAligned || pendingProfile ? '#34D399' : '#F0F1F3'}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={ringCirc}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 180ms ease' }}
            />
          </svg>
        </div>

        {/* Status / Instruction area */}
        {failed ? (
          <div className="mt-5 text-center max-w-[340px]">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-2" />
            <h2 className="text-lg font-semibold">
              Não conseguimos concluir o mapeamento facial.
            </h2>
            <p className="text-xs text-[#9AA0A9] mt-1.5">
              Verifique a iluminação, mantenha apenas um rosto no quadro e tente novamente.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={startSession}
                className="w-full py-2.5 rounded-2xl bg-[#F0F1F3] text-[#08090B] text-sm font-semibold flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Tentar novamente
              </button>
              <button
                type="button"
                onClick={handleSkipWithoutSaving}
                className="w-full py-2.5 rounded-2xl bg-white/10 text-[#C8CDD6] text-sm font-medium"
              >
                Continuar sem calibração
              </button>
            </div>
          </div>
        ) : pendingProfile ? (
          <div className="mt-4 w-full max-w-[340px] text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-1.5" />
            <h2 className="text-lg font-semibold">Calibração concluída!</h2>
            <p className="text-xs text-[#9AA0A9] mt-1">
              Qualidade: <strong className="text-[#F0F1F3]">{pendingProfile.qualityGrade}</strong> ({pendingProfile.qualityScore}%).
              Nenhuma foto ou vídeo foi armazenado.
            </p>
            <div className="mt-3 text-left">
              <label className="text-[11px] text-[#9AA0A9] block mb-1">
                Nome deste perfil local
              </label>
              <input
                type="text"
                value={profileLabel}
                onChange={(e) => setProfileLabel(e.target.value)}
                maxLength={24}
                className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-sm text-[#F0F1F3] outline-none"
              />
            </div>
            <p className="mt-2.5 text-[10px] text-[#7D8490] leading-normal">
              Ao confirmar, apenas um vetor proporcional criptografado será salvo neste dispositivo para ajustar seus efeitos AR.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmSave}
                className="w-full py-2.5 rounded-2xl bg-[#F0F1F3] text-[#08090B] text-sm font-semibold disabled:opacity-60"
              >
                {saving ? 'Salvando...' : 'Salvar perfil neste aparelho'}
              </button>
              <button
                type="button"
                onClick={handleSkipWithoutSaving}
                className="w-full py-2 rounded-2xl bg-white/10 text-[#C8CDD6] text-xs font-medium"
              >
                Descartar e continuar sem salvar
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 text-center max-w-[340px]">
            <p className="text-[11px] uppercase tracking-wider text-[#9AA0A9]">
              Etapa {tick.stageIndex + 1} de {tick.totalStages} · {tick.stage.title}
            </p>
            <h2 className="text-lg font-semibold mt-1 leading-snug">
              {tick.stage.instructionPt}
            </h2>
            <p className="text-xs text-emerald-300/90 mt-2 min-h-[18px]">
              {tick.feedbackPt}
            </p>
          </div>
        )}
      </div>

      {/* Stage dots footer */}
      <div className="flex items-center gap-2">
        {CALIBRATION_STAGES.map((st, idx) => (
          <div
            key={st.id}
            className={`h-1.5 rounded-full transition-all ${
              idx < tick.stageIndex || pendingProfile
                ? 'w-6 bg-emerald-400'
                : idx === tick.stageIndex
                  ? 'w-6 bg-[#F0F1F3]'
                  : 'w-2 bg-white/20'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
