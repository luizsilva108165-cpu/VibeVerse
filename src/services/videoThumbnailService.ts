export interface VideoThumbnailFrame {
  time: number;
  dataUrl: string;
}

/**
 * Generates evenly spaced thumbnail frames from a local video URL
 * for the scrollable editing timeline. Uses a hidden offscreen video element
 * and cancels cleanly when switching clips.
 */
export async function generateVideoThumbnails(
  videoUrl: string,
  frameCount: number = 10,
  thumbWidth: number = 96,
  signal?: AbortSignal
): Promise<VideoThumbnailFrame[]> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    const frames: VideoThumbnailFrame[] = [];
    const canvas = document.createElement('canvas');
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      video.pause();
      video.removeAttribute('src');
      video.load();
      resolve(frames);
    };

    if (signal) {
      signal.addEventListener('abort', finish, { once: true });
    }

    video.onerror = finish;

    video.onloadedmetadata = async () => {
      const duration = video.duration;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!Number.isFinite(duration) || duration <= 0 || !vw || !vh) {
        finish();
        return;
      }

      const thumbHeight = Math.max(40, Math.round((vh / vw) * thumbWidth));
      canvas.width = thumbWidth;
      canvas.height = thumbHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        finish();
        return;
      }

      const count = Math.max(3, Math.min(16, frameCount));
      for (let i = 0; i < count; i++) {
        if (signal?.aborted || settled) break;
        const targetTime = Math.min(
          Math.max(0.05, duration - 0.05),
          (duration * (i + 0.5)) / count
        );
        try {
          await new Promise<void>((res, rej) => {
            const onSeeked = () => {
              cleanup();
              res();
            };
            const onErr = () => {
              cleanup();
              rej(new Error('seek error'));
            };
            const timer = window.setTimeout(() => {
              cleanup();
              res();
            }, 1800);
            const cleanup = () => {
              window.clearTimeout(timer);
              video.removeEventListener('seeked', onSeeked);
              video.removeEventListener('error', onErr);
            };
            video.addEventListener('seeked', onSeeked);
            video.addEventListener('error', onErr);
            video.currentTime = targetTime;
          });
          ctx.drawImage(video, 0, 0, thumbWidth, thumbHeight);
          frames.push({
            time: targetTime,
            dataUrl: canvas.toDataURL('image/jpeg', 0.55),
          });
        } catch {
          // Skip unreadable frame gracefully
        }
      }
      finish();
    };

    video.src = videoUrl;
  });
}

export function captureImageThumbnail(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  maxWidth: number = 320
): string | undefined {
  try {
    const sw =
      source instanceof HTMLVideoElement
        ? source.videoWidth
        : source instanceof HTMLImageElement
          ? source.naturalWidth
          : source.width;
    const sh =
      source instanceof HTMLVideoElement
        ? source.videoHeight
        : source instanceof HTMLImageElement
          ? source.naturalHeight
          : source.height;
    if (!sw || !sh) return undefined;
    const scale = Math.min(1, maxWidth / sw);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(sw * scale));
    canvas.height = Math.max(2, Math.round(sh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}
