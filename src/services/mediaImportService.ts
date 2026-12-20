export interface ImportedMediaResult {
  file: File;
  type: 'photo' | 'video';
  url: string;
  title: string;
  width: number;
  height: number;
  duration?: number;
  mimeType: string;
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg|3gp)$/i;

export async function inspectImportedFile(file: File): Promise<ImportedMediaResult> {
  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';
  const isVideo = mime.startsWith('video/') || (!mime && VIDEO_EXT_RE.test(name));
  const isImage = mime.startsWith('image/') || (!mime && IMAGE_EXT_RE.test(name));

  if (!isVideo && !isImage) {
    throw new Error(
      'Formato não suportado. Selecione uma imagem (JPEG, PNG, WebP) ou vídeo (MP4, WebM, MOV).'
    );
  }

  const url = URL.createObjectURL(file);
  const title =
    name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() ||
    (isVideo ? 'Vídeo importado' : 'Foto importada');

  try {
    if (isVideo) {
      const meta = await new Promise<{ width: number; height: number; duration: number }>(
        (resolve, reject) => {
          const video = document.createElement('video');
          video.preload = 'metadata';
          video.muted = true;
          video.playsInline = true;
          const timer = window.setTimeout(
            () => reject(new Error('Tempo esgotado ao ler os metadados do vídeo.')),
            10000
          );
          video.onloadedmetadata = () => {
            window.clearTimeout(timer);
            if (!video.videoWidth || !video.videoHeight) {
              reject(new Error('Este arquivo de vídeo não pôde ser decodificado pelo navegador.'));
              return;
            }
            resolve({
              width: video.videoWidth,
              height: video.videoHeight,
              duration: Number.isFinite(video.duration) ? video.duration : 0,
            });
          };
          video.onerror = () => {
            window.clearTimeout(timer);
            reject(
              new Error(
                'Não foi possível abrir este vídeo. O arquivo pode estar corrompido ou usar um codec não suportado.'
              )
            );
          };
          video.src = url;
        }
      );
      return {
        file,
        type: 'video',
        url,
        title,
        width: meta.width,
        height: meta.height,
        duration: meta.duration,
        mimeType: mime || 'video/mp4',
      };
    }

    const meta = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (!img.naturalWidth || !img.naturalHeight) {
          reject(new Error('A imagem selecionada parece vazia ou corrompida.'));
          return;
        }
        resolve({
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.onerror = () =>
        reject(
          new Error(
            'Não foi possível carregar esta imagem. Verifique se o formato é suportado pelo navegador.'
          )
        );
      img.src = url;
    });

    return {
      file,
      type: 'photo',
      url,
      title,
      width: meta.width,
      height: meta.height,
      mimeType: mime || 'image/jpeg',
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export function formatDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationPrecise(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds - Math.floor(seconds)) * 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}
