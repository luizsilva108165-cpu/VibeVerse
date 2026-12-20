import { useState, useRef, useCallback, useEffect } from 'react';
import { requestMicrophoneTrack } from '../services/cameraService';
import { getSupportedVideoMimeType } from '../services/exportService';

export interface RecordedClip {
  blob: Blob;
  mimeType: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  requestedFps?: number;
  bitrateBps?: number;
  estimatedFps?: number;
}

export interface RecorderStats {
  encodedBytes: number;
  chunkCount: number;
  estimatedFps: number;
  elapsedSec: number;
  mimeType: string;
}

export function useRecorder() {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const micTrackRef = useRef<MediaStreamTrack | null>(null);
  const captureStreamRef = useRef<MediaStream | null>(null);
  const activeElapsedMsRef = useRef(0);
  const lastResumeTsRef = useRef(0);
  const encodedBytesRef = useRef(0);
  const recordedFrameCountRef = useRef(0);
  const pausedRef = useRef(false);
  const activeMimeRef = useRef('');

  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<RecorderStats>({
    encodedBytes: 0,
    chunkCount: 0,
    estimatedFps: 0,
    elapsedSec: 0,
    mimeType: '',
  });

  const cleanupStreams = () => {
    if (micTrackRef.current) {
      micTrackRef.current.stop();
      micTrackRef.current = null;
    }
    if (captureStreamRef.current) {
      captureStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      captureStreamRef.current = null;
    }
  };

  const clearTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimer();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      cleanupStreams();
    };
  }, []);

  const notifyFrame = useCallback(() => {
    if (recorderRef.current?.state === 'recording' && !pausedRef.current) {
      recordedFrameCountRef.current += 1;
    }
  }, []);

  const pauseRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    if (typeof rec.pause === 'function') {
      try {
        rec.pause();
        activeElapsedMsRef.current += Date.now() - lastResumeTsRef.current;
        pausedRef.current = true;
        setIsPaused(true);
      } catch {
        // Some WebViews do not support MediaRecorder.pause()
      }
    }
  }, []);

  const resumeRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'paused') return;
    if (typeof rec.resume === 'function') {
      try {
        rec.resume();
        lastResumeTsRef.current = Date.now();
        pausedRef.current = false;
        setIsPaused(false);
      } catch {
        // Ignore resume failure
      }
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearTimer();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (!pausedRef.current && lastResumeTsRef.current > 0) {
        activeElapsedMsRef.current += Date.now() - lastResumeTsRef.current;
      }
      try {
        rec.stop();
      } catch {
        cleanupStreams();
      }
    } else {
      cleanupStreams();
    }
    pausedRef.current = false;
    setIsPaused(false);
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(
    async (options: {
      canvas: HTMLCanvasElement;
      includeAudio: boolean;
      targetFps?: number;
      preferredMimeType?: string;
      preferHardwareH264?: boolean;
      videoBitsPerSecond?: number;
      timesliceMs?: number;
      maxBufferedBytes?: number;
      onComplete: (clip: RecordedClip) => void;
    }): Promise<boolean> => {
      const {
        canvas,
        includeAudio,
        targetFps = 30,
        preferredMimeType,
        preferHardwareH264,
        videoBitsPerSecond,
        timesliceMs = 1000,
        maxBufferedBytes = 160 * 1024 * 1024,
        onComplete,
      } = options;
      setError(null);

      if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
        setError('Gravação de vídeo não é suportada neste navegador.');
        return false;
      }

      try {
        const safeFps = Math.max(15, Math.min(60, Math.round(targetFps)));
        const stream = canvas.captureStream(safeFps);
        captureStreamRef.current = stream;
        let hasAudio = false;

        if (includeAudio) {
          const micTrack = await requestMicrophoneTrack();
          if (micTrack) {
            micTrackRef.current = micTrack;
            stream.addTrack(micTrack);
            hasAudio = true;
          }
        }

        const candidateMime =
          preferredMimeType && MediaRecorder.isTypeSupported?.(preferredMimeType)
            ? preferredMimeType
            : getSupportedVideoMimeType(preferHardwareH264);

        const recorderOptions: MediaRecorderOptions = candidateMime
          ? { mimeType: candidateMime }
          : {};
        if (videoBitsPerSecond && videoBitsPerSecond > 0) {
          recorderOptions.videoBitsPerSecond = videoBitsPerSecond;
        }

        let recorder: MediaRecorder;
        try {
          recorder = new MediaRecorder(stream, recorderOptions);
        } catch {
          try {
            recorder = candidateMime
              ? new MediaRecorder(stream, { mimeType: candidateMime })
              : new MediaRecorder(stream);
          } catch {
            recorder = new MediaRecorder(stream);
          }
        }

        const effectiveMime = recorder.mimeType || candidateMime || 'video/webm';
        activeMimeRef.current = effectiveMime;
        chunksRef.current = [];
        encodedBytesRef.current = 0;
        recordedFrameCountRef.current = 0;
        activeElapsedMsRef.current = 0;
        lastResumeTsRef.current = Date.now();
        pausedRef.current = false;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
            encodedBytesRef.current += ev.data.size;
            // Memory-safety backpressure guard for low-RAM Android WebViews
            if (encodedBytesRef.current >= maxBufferedBytes && recorder.state !== 'inactive') {
              try {
                recorder.stop();
                setError('Limite seguro de memória atingido — gravação finalizada para evitar travamento.');
              } catch {
                // Ignore stop race
              }
            }
          }
        };

        recorder.onstop = () => {
          clearTimer();
          cleanupStreams();
          const finalElapsedMs = Math.max(
            activeElapsedMsRef.current,
            Date.now() - lastResumeTsRef.current
          );
          const duration = Math.max(1, Math.round(finalElapsedMs / 1000));
          const estimatedFps =
            finalElapsedMs > 250
              ? Math.round((recordedFrameCountRef.current * 1000) / finalElapsedMs)
              : 0;
          const blob = new Blob(chunksRef.current, { type: effectiveMime });
          chunksRef.current = [];
          setDurationSec(0);
          setIsPaused(false);
          setIsRecording(false);
          pausedRef.current = false;

          if (blob.size > 0) {
            onComplete({
              blob,
              mimeType: effectiveMime,
              duration,
              width: canvas.width,
              height: canvas.height,
              hasAudio,
              requestedFps: safeFps,
              bitrateBps: videoBitsPerSecond,
              estimatedFps,
            });
          } else {
            setError('A gravação ficou vazia e foi descartada.');
          }
        };

        recorder.onerror = () => {
          clearTimer();
          cleanupStreams();
          chunksRef.current = [];
          pausedRef.current = false;
          setIsPaused(false);
          setIsRecording(false);
          setError('Falha durante a gravação de vídeo.');
        };

        recorderRef.current = recorder;
        const safeTimeslice = Math.max(500, Math.min(2000, Math.round(timesliceMs)));
        recorder.start(safeTimeslice);
        setIsRecording(true);
        setIsPaused(false);
        setDurationSec(0);
        setStats({
          encodedBytes: 0,
          chunkCount: 0,
          estimatedFps: 0,
          elapsedSec: 0,
          mimeType: effectiveMime,
        });

        timerRef.current = window.setInterval(() => {
          const totalMs =
            activeElapsedMsRef.current +
            (pausedRef.current ? 0 : Date.now() - lastResumeTsRef.current);
          const elapsedSec = Math.floor(totalMs / 1000);
          const estFps =
            totalMs > 400 ? Math.round((recordedFrameCountRef.current * 1000) / totalMs) : 0;
          setDurationSec(elapsedSec);
          setStats({
            encodedBytes: encodedBytesRef.current,
            chunkCount: chunksRef.current.length,
            estimatedFps: estFps,
            elapsedSec,
            mimeType: activeMimeRef.current,
          });
        }, 500);
        return true;
      } catch {
        clearTimer();
        cleanupStreams();
        setError('Não foi possível iniciar a gravação neste dispositivo.');
        return false;
      }
    },
    []
  );

  return {
    isRecording,
    isPaused,
    durationSec,
    stats,
    error,
    clearError: () => setError(null),
    notifyFrame,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
  };
}
