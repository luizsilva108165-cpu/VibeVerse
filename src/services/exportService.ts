export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string = 'image/jpeg',
  quality: number = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode image from canvas.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

export function getSupportedVideoMimeType(preferHardwareH264?: boolean): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const isLikelyMobile =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const useH264First = preferHardwareH264 ?? isLikelyMobile;

  const candidates = useH264First
    ? [
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4;codecs=avc1',
        'video/webm;codecs=h264,opus',
        'video/webm;codecs=h264',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/mp4',
        'video/webm',
      ]
    : [
        'video/webm;codecs=vp9,opus',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/webm;codecs=h264,opus',
        'video/webm;codecs=vp8,opus',
        'video/mp4',
        'video/webm',
      ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    } catch {
      // Continue checking next candidate
    }
  }
  return 'video/webm';
}

export function getVideoExportLabel(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'MP4';
  if (mimeType.includes('vp9')) return 'WebM (VP9)';
  if (mimeType.includes('vp8')) return 'WebM (VP8)';
  return 'WebM';
}

export function getSupportedImageFormat(preferred: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  if (preferred === 'image/png' || preferred === 'image/jpeg') return preferred;
  if (preferred === 'image/webp') {
    const test = document.createElement('canvas');
    test.width = 2;
    test.height = 2;
    const data = test.toDataURL('image/webp');
    if (data.startsWith('data:image/webp')) return 'image/webp';
  }
  return 'image/jpeg';
}

export function triggerDownload(blobOrUrl: Blob | string, filename: string): void {
  const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof blobOrUrl !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export function buildExportFilename(
  title: string,
  mimeType: string,
  prefix: string = 'vibeverse'
): string {
  const safe = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'studio';

  let ext = 'jpg';
  if (mimeType.includes('png')) ext = 'png';
  else if (mimeType.includes('webp')) ext = 'webp';
  else if (mimeType.includes('mp4')) ext = 'mp4';
  else if (mimeType.includes('webm')) ext = 'webm';

  return `${prefix}-${safe}-${Date.now().toString().slice(-4)}.${ext}`;
}
