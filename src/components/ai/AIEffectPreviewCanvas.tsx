import { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Loader2, Upload, ScanFace, AlertCircle } from 'lucide-react';
import type { AIEffectDefinition } from '../../types/aiEffects';
import type { ARProvider, TrackedFace } from '../../types/ar';
import { createDefaultARProvider } from '../../services/ar/arProvider';
import { renderAILensOnCanvas, applyAIFilterExtras } from '../../services/aiLensRenderer';
import {
  buildCssFilterString,
  drawOpticalOverlays,
  mergeFilterAndAdjustments,
} from '../../services/filterEngine';
import {
  aiFilterConfigToFilterPreset,
  getPreviewUrlForKey,
} from '../../services/aiEffectsRegistry';

interface AIEffectPreviewCanvasProps {
  definition: AIEffectDefinition;
  intensityPct: number;
  className?: string;
}

type PreviewSource = 'sample' | 'upload' | 'camera';

export function AIEffectPreviewCanvas({
  definition,
  intensityPct,
  className = '',
}: AIEffectPreviewCanvasProps) {
  const [source, setSource] = useState<PreviewSource>('sample');
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [trackingState, setTrackingState] = useState<'idle' | 'loading' | 'ready' | 'no-face' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [faceCount, setFaceCount] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const providerRef = useRef<ARProvider | null>(null);
  const staticFacesRef = useRef<TrackedFace[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const defRef = useRef(definition);
  const intensityRef = useRef(intensityPct);

  useEffect(() => {
    defRef.current = definition;
  }, [definition]);

  useEffect(() => {
    intensityRef.current = intensityPct;
  }, [intensityPct]);

  // Cleanup uploaded object URL
  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  // Ensure local MediaPipe Face Landmarker is initialized when previewing an AR lens
  useEffect(() => {
    let cancelled = false;
    const isAR = definition.kind === 'ar-lens';
    if (!isAR) {
      setTrackingState('idle');
      setFaceCount(0);
      return;
    }

    const mode: 'VIDEO' | 'IMAGE' = source === 'camera' ? 'VIDEO' : 'IMAGE';
    async function initTracker() {
      setTrackingState('loading');
      try {
        let provider = providerRef.current;
        if (!provider) {
          provider = createDefaultARProvider();
          providerRef.current = provider;
          await provider.initialize(mode, 2);
        } else {
          await provider.setMode(mode);
        }
        if (!cancelled) {
          setTrackingState('ready');
          if (mode === 'IMAGE' && imgRef.current && imgRef.current.complete) {
            const faces = provider.detectForImage(imgRef.current);
            staticFacesRef.current = faces;
            setFaceCount(faces.length);
            setTrackingState(faces.length > 0 ? 'ready' : 'no-face');
          }
        }
      } catch {
        if (!cancelled) setTrackingState('error');
      }
    }
    void initTracker();
    return () => {
      cancelled = true;
    };
  }, [definition.kind, source]);

  // Cleanup provider on unmount
  useEffect(() => {
    return () => {
      providerRef.current?.dispose();
      providerRef.current = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Manage live camera stream strictly inside preview pane when requested
  useEffect(() => {
    if (source !== 'camera') {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraError(null);
      return;
    }

    let cancelled = false;
    async function startCam() {
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) {
          setCameraError('Camera access unavailable. Use the portrait or upload a photo to preview.');
          setSource('sample');
        }
      }
    }
    void startCam();
    return () => {
      cancelled = true;
    };
  }, [source]);

  // Load static reference/uploaded image and run local face detection when ready
  const activeImgUrl =
    source === 'upload' && uploadedUrl
      ? uploadedUrl
      : getPreviewUrlForKey(definition.previewAssetKey);

  useEffect(() => {
    if (source === 'camera') return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;
      if (defRef.current.kind === 'ar-lens' && providerRef.current) {
        try {
          const faces = providerRef.current.detectForImage(img);
          staticFacesRef.current = faces;
          setFaceCount(faces.length);
          setTrackingState(faces.length > 0 ? 'ready' : 'no-face');
        } catch {
          staticFacesRef.current = [];
          setFaceCount(0);
        }
      }
    };
    img.src = activeImgUrl;
    return () => {
      cancelled = true;
    };
  }, [activeImgUrl, source, definition.kind]);

  // Unified local render loop (never invokes any server or Gemini endpoint per frame)
  useEffect(() => {
    let rafId = 0;

    const render = (nowMs: number) => {
      const canvas = canvasRef.current;
      const def = defRef.current;
      const intensity = intensityRef.current;
      const timeSec = nowMs / 1000;

      if (canvas) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          const targetW = 600;
          const targetH = 800;
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          const preset = aiFilterConfigToFilterPreset('preview', def);
          const merged = mergeFilterAndAdjustments(preset, intensity);
          const cssFilter = buildCssFilterString(merged);

          let drewSource = false;
          let faces: TrackedFace[] = [];
          let mirrored = false;

          if (source === 'camera' && videoRef.current && videoRef.current.readyState >= 2) {
            const v = videoRef.current;
            const vRatio = v.videoWidth / Math.max(1, v.videoHeight);
            const cRatio = targetW / targetH;
            let sx = 0;
            let sy = 0;
            let sw = v.videoWidth;
            let sh = v.videoHeight;
            if (vRatio > cRatio) {
              sw = v.videoHeight * cRatio;
              sx = (v.videoWidth - sw) / 2;
            } else {
              sh = v.videoWidth / cRatio;
              sy = (v.videoHeight - sh) / 2;
            }

            ctx.save();
            ctx.filter = cssFilter;
            ctx.translate(targetW, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(v, sx, sy, sw, sh, 0, 0, targetW, targetH);
            ctx.restore();

            drewSource = true;
            mirrored = true;
            if (def.kind === 'ar-lens' && providerRef.current) {
              faces = providerRef.current.detectForVideo(v, nowMs);
              if (faces.length !== faceCount) setFaceCount(faces.length);
            }
          } else if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
            const img = imgRef.current;
            const iRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
            const cRatio = targetW / targetH;
            let sx = 0;
            let sy = 0;
            let sw = img.naturalWidth;
            let sh = img.naturalHeight;
            if (iRatio > cRatio) {
              sw = img.naturalHeight * cRatio;
              sx = (img.naturalWidth - sw) / 2;
            } else {
              sh = img.naturalWidth / cRatio;
              sy = (img.naturalHeight - sh) / 2;
            }

            ctx.save();
            ctx.filter = cssFilter;
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
            ctx.restore();

            drewSource = true;
            faces = staticFacesRef.current;

            // Draw AR lens using normalized image crop mapping so overlays stay pinned
            if (def.kind === 'ar-lens' && faces.length > 0) {
              renderAILensOnCanvas({
                ctx,
                width: targetW,
                height: targetH,
                faces,
                definition: def,
                intensityPct: intensity,
                mirrored: false,
                timeSeconds: timeSec,
                sourceCrop: {
                  offsetX: sx / img.naturalWidth,
                  offsetY: sy / img.naturalHeight,
                  scaleX: sw / img.naturalWidth,
                  scaleY: sh / img.naturalHeight,
                },
              });
            }
          }

          if (drewSource) {
            if (source === 'camera' && def.kind === 'ar-lens' && faces.length > 0 && videoRef.current) {
              const v = videoRef.current;
              const vRatio = v.videoWidth / Math.max(1, v.videoHeight);
              const cRatio = targetW / targetH;
              let sx = 0;
              let sy = 0;
              let sw = v.videoWidth;
              let sh = v.videoHeight;
              if (vRatio > cRatio) {
                sw = v.videoHeight * cRatio;
                sx = (v.videoWidth - sw) / 2;
              } else {
                sh = v.videoWidth / cRatio;
                sy = (v.videoHeight - sh) / 2;
              }
              renderAILensOnCanvas({
                ctx,
                width: targetW,
                height: targetH,
                faces,
                definition: def,
                intensityPct: intensity,
                mirrored,
                timeSeconds: timeSec,
                sourceCrop: {
                  offsetX: sx / v.videoWidth,
                  offsetY: sy / v.videoHeight,
                  scaleX: sw / v.videoWidth,
                  scaleY: sh / v.videoHeight,
                },
              });
            }
            applyAIFilterExtras(ctx, targetW, targetH, def.filter, intensity);
            drawOpticalOverlays(ctx, targetW, targetH, merged, undefined, 0, timeSec);
          } else {
            ctx.fillStyle = '#0B0D10';
            ctx.fillRect(0, 0, targetW, targetH);
          }
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [source, faceCount]);

  const handleUploadFile = (file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    const nextUrl = URL.createObjectURL(file);
    setUploadedUrl(nextUrl);
    setSource('upload');
  };

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="relative aspect-[3/4] w-full rounded-3xl overflow-hidden bg-[#08090B] border border-white/12">
        <video ref={videoRef} playsInline muted className="hidden" />
        <canvas ref={canvasRef} className="w-full h-full object-cover" />

        {/* Subtle status strip only when AR face tracking is active */}
        {definition.kind === 'ar-lens' && (
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
            <span className="glass-subtle px-2.5 py-1 rounded-xl text-[11px] font-medium text-[#F0F1F3] inline-flex items-center gap-1.5">
              {trackingState === 'loading' ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Loading local face tracker…</span>
                </>
              ) : trackingState === 'error' ? (
                <>
                  <AlertCircle className="w-3 h-3 text-[#C4C8CE]" />
                  <span>Face tracker unavailable</span>
                </>
              ) : faceCount > 0 ? (
                <>
                  <ScanFace className="w-3 h-3 text-[#F0F1F3]" />
                  <span>On-device tracking ({faceCount})</span>
                </>
              ) : (
                <>
                  <ScanFace className="w-3 h-3 text-[#858B94]" />
                  <span>Show a face to preview AR</span>
                </>
              )}
            </span>
          </div>
        )}
      </div>

      {cameraError && (
        <p className="text-[11px] text-[#C4C8CE] bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2">
          {cameraError}
        </p>
      )}

      {/* Source switchers */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSource('sample')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
            source === 'sample' ? 'glass-button-active' : 'glass-button'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Reference</span>
        </button>
        <button
          type="button"
          onClick={() => setSource('camera')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
            source === 'camera' ? 'glass-button-active' : 'glass-button'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Live Cam</span>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
            source === 'upload' ? 'glass-button-active' : 'glass-button'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Photo</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleUploadFile(e.target.files?.[0] || null)}
        />
      </div>
    </div>
  );
}
