import { getSupportedVideoMimeType } from './exportService';
import type { TimelapseIntervalSec } from '../types';

export interface TimelapseResult {
  blob: Blob;
  mimeType: string;
  frameCount: number;
  width: number;
  height: number;
  duration: number;
}

/**
 * Genuine interval-based Time-lapse collector.
 * Captures snapshots at the configured interval (0.5s - 10s), supports pause/resume,
 * and encodes collected frames into a smooth video via Canvas + MediaRecorder.
 */
export class TimelapseCollector {
  private frames: ImageBitmap[] = [];
  private timer: number | null = null;
  private isPaused = false;
  private captureFn: (() => HTMLCanvasElement | null) | null = null;
  private onFrameCount?: (count: number) => void;
  private width = 0;
  private height = 0;
  private maxFrames = 180; // Safe memory ceiling for mobile browsers

  start(options: {
    intervalSec: TimelapseIntervalSec;
    getCanvas: () => HTMLCanvasElement | null;
    onFrameCount?: (count: number) => void;
    onLimitReached?: () => void;
  }): void {
    this.clear();
    this.captureFn = options.getCanvas;
    this.onFrameCount = options.onFrameCount;
    this.isPaused = false;

    const grab = async () => {
      if (this.isPaused || !this.captureFn) return;
      if (this.frames.length >= this.maxFrames) {
        options.onLimitReached?.();
        return;
      }
      const c = this.captureFn();
      if (!c || c.width < 2 || c.height < 2) return;
      if (!this.width) {
        const scale = Math.min(1, 1280 / Math.max(c.width, c.height));
        this.width = Math.max(2, Math.round(c.width * scale));
        this.height = Math.max(2, Math.round(c.height * scale));
      }
      try {
        const bmp = await createImageBitmap(c);
        this.frames.push(bmp);
        this.onFrameCount?.(this.frames.length);
      } catch {
        // Ignore single dropped frame
      }
    };

    void grab();
    this.timer = window.setInterval(grab, Math.max(250, options.intervalSec * 1000));
  }

  pause(): void {
    this.isPaused = true;
  }

  resume(): void {
    this.isPaused = false;
  }

  getFrameCount(): number {
    return this.frames.length;
  }

  async finishAndEncode(fps: number = 24): Promise<TimelapseResult> {
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }

    if (this.frames.length < 2) {
      this.clear();
      throw new Error('Capture ao menos 2 quadros para gerar um time-lapse.');
    }

    if (typeof MediaRecorder === 'undefined') {
      this.clear();
      throw new Error('Codificação de vídeo indisponível neste navegador.');
    }

    const framesCopy = [...this.frames];
    const w = this.width || framesCopy[0].width;
    const h = this.height || framesCopy[0].height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.clear();
      throw new Error('Não foi possível inicializar o canvas de codificação.');
    }

    const mimeType = getSupportedVideoMimeType();
    const stream = canvas.captureStream(fps);
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const done = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = () => reject(new Error('Falha ao codificar vídeo time-lapse.'));
    });

    recorder.start(150);
    const frameMs = 1000 / Math.max(6, Math.min(30, fps));

    for (const bmp of framesCopy) {
      ctx.drawImage(bmp, 0, 0, w, h);
      await new Promise((r) => window.setTimeout(r, frameMs));
    }

    recorder.stop();
    const blob = await done;
    const duration = framesCopy.length / fps;
    this.clear();

    return {
      blob,
      mimeType,
      frameCount: framesCopy.length,
      width: w,
      height: h,
      duration,
    };
  }

  clear(): void {
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    for (const bmp of this.frames) {
      try {
        bmp.close();
      } catch {
        // Ignore close errors
      }
    }
    this.frames = [];
    this.captureFn = null;
    this.width = 0;
    this.height = 0;
  }
}
