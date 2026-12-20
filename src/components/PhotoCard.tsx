import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';

interface PhotoCardProps {
  src: string;
  alt: string;
  filterCss?: string;
  overlayKind?: 'none' | 'warm-edge' | 'silver-haze' | 'sunset-streak' | 'cool-prism';
  aspectClass?: string;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
}

export function PhotoCard({
  src,
  alt,
  filterCss,
  overlayKind = 'none',
  aspectClass = 'aspect-[3/4]',
  className = '',
  imgClassName = '',
  loading = 'lazy',
}: PhotoCardProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={`relative overflow-hidden bg-[#111317] ${aspectClass} ${className}`}>
      {failed || !src ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1B1E23] via-[#111317] to-[#08090B] text-[#858B94] p-4 text-center">
          <ImageIcon className="w-6 h-6 opacity-60" strokeWidth={1.6} />
          <span className="text-xs leading-snug line-clamp-2">{alt}</span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading={loading}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={filterCss ? { filter: filterCss } : undefined}
          className={`w-full h-full object-cover transition-transform duration-300 ease-out ${imgClassName}`}
        />
      )}

      {/* Subtle optical leak overlay matching filter preset (never blurs the photo itself) */}
      {overlayKind !== 'none' && !failed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 mix-blend-screen"
          style={
            overlayKind === 'warm-edge'
              ? {
                  background:
                    'radial-gradient(circle at 6% 42%, rgba(255,148,72,0.38), rgba(255,98,62,0.12) 45%, transparent 72%)',
                }
              : overlayKind === 'sunset-streak'
                ? {
                    background:
                      'radial-gradient(circle at 92% 24%, rgba(255,160,92,0.38), rgba(240,120,88,0.12) 48%, transparent 75%)',
                  }
                : overlayKind === 'silver-haze'
                  ? {
                      background:
                        'radial-gradient(circle at 86% 18%, rgba(228,232,238,0.3), rgba(160,168,180,0.1) 46%, transparent 74%)',
                    }
                  : {
                      background:
                        'linear-gradient(135deg, rgba(190,215,235,0.22), transparent 48%, rgba(235,225,215,0.22))',
                    }
          }
        />
      )}
    </div>
  );
}
