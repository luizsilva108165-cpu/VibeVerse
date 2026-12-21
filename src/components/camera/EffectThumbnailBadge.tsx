import React from 'react';
import {
  Sparkles,
  Film,
  Heart,
  Glasses,
  Crown,
  Star,
  Moon,
  Tv,
  Zap,
  Aperture,
  Sliders,
  Eye,
} from 'lucide-react';
import type { UnifiedEffectItem } from '../../services/effects/EffectTypes';

interface EffectThumbnailBadgeProps {
  item: UnifiedEffectItem;
  size: 'center' | 'neighbor' | 'grid';
  isActive?: boolean;
  isVideoMode?: boolean;
  isRecording?: boolean;
}

/**
 * Pure local SVG + CSS gradient representation for every VibeVerse effect.
 * Zero external hotlinks, crisp on Retina displays, works 100% offline.
 */
export const EffectThumbnailBadge: React.FC<EffectThumbnailBadgeProps> = ({
  item,
  size,
  isVideoMode = false,
  isRecording = false,
}) => {
  const { accentHex, secondaryHex, badgeGlyph } = item.thumbnail;

  if (badgeGlyph === 'none') {
    if (isVideoMode) {
      return (
        <div
          className={`w-full h-full flex items-center justify-center transition-all duration-200 ${
            isRecording ? 'rounded-xl scale-[0.58] bg-rose-500' : 'rounded-full bg-rose-500'
          }`}
        />
      );
    }
    return (
      <div className="w-full h-full rounded-full bg-[#F0F1F3] flex items-center justify-center shadow-inner" />
    );
  }

  const iconClass =
    size === 'center'
      ? 'w-7 h-7 drop-shadow-[0_1px_4px_rgba(0,0,0,0.55)]'
      : size === 'neighbor'
        ? 'w-4.5 h-4.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]'
        : 'w-6 h-6 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]';

  const renderGlyph = () => {
    switch (badgeGlyph) {
      case 'cat':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <path d="M9 17L7 7L15 12H21L29 7L27 17" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="13.5" cy="19" r="1.8" fill="white" />
            <circle cx="22.5" cy="19" r="1.8" fill="white" />
            <path d="M16 23L18 25L20 23" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M7 22H12M24 22H29" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        );
      case 'bunny':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <ellipse cx="13" cy="12" rx="3.4" ry="8" stroke="white" strokeWidth="2.2" />
            <ellipse cx="23" cy="12" rx="3.4" ry="8" stroke="white" strokeWidth="2.2" />
            <circle cx="14" cy="24" r="1.7" fill="white" />
            <circle cx="22" cy="24" r="1.7" fill="white" />
            <ellipse cx="18" cy="27.5" rx="2.3" ry="1.6" fill="white" />
          </svg>
        );
      case 'puppy':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <ellipse cx="8.5" cy="17" rx="3.5" ry="7" transform="rotate(14 8.5 17)" fill="white" fillOpacity="0.92" />
            <ellipse cx="27.5" cy="17" rx="3.5" ry="7" transform="rotate(-14 27.5 17)" fill="white" fillOpacity="0.92" />
            <ellipse cx="18" cy="22" rx="4" ry="2.8" fill="white" />
            <path d="M15.5 26C15.5 29 20.5 29 20.5 26" stroke="#FF9AB5" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        );
      case 'bear':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <circle cx="10" cy="11" r="4.5" stroke="white" strokeWidth="2.2" />
            <circle cx="26" cy="11" r="4.5" stroke="white" strokeWidth="2.2" />
            <ellipse cx="18" cy="23" rx="6" ry="4.5" stroke="white" strokeWidth="2.2" />
            <circle cx="18" cy="21.5" r="2" fill="white" />
          </svg>
        );
      case 'fox':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <path d="M8 16L9 6L17 13H19L27 6L28 16L18 28L8 16Z" stroke="white" strokeWidth="2.2" strokeLinejoin="round" />
            <circle cx="18" cy="24" r="1.9" fill="white" />
          </svg>
        );
      case 'butterfly':
      case 'fairy':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <path d="M18 18C12 10 5 11 7 18C8 22 13 22 18 18Z" fill="white" fillOpacity="0.9" />
            <path d="M18 18C24 10 31 11 29 18C28 22 23 22 18 18Z" fill="white" fillOpacity="0.9" />
            <path d="M18 19C13 21 9 27 13 28C16 28 17 24 18 19Z" fill="white" fillOpacity="0.72" />
            <path d="M18 19C23 21 27 27 23 28C20 28 19 24 18 19Z" fill="white" fillOpacity="0.72" />
            <line x1="18" y1="12" x2="18" y2="27" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        );
      case 'halo':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <ellipse cx="18" cy="14" rx="11" ry="4" stroke="white" strokeWidth="2.8" />
            <path d="M18 22V28M15 25H21" stroke="white" strokeWidth="2" strokeLinecap="round" />
          </svg>
        );
      case 'visor':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <path d="M5 14H31L28 22L22 23L18 19L14 23L8 22L5 14Z" fill="white" fillOpacity="0.28" stroke="white" strokeWidth="2.2" strokeLinejoin="round" />
            <line x1="9" y1="17" x2="22" y2="17" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        );
      case 'blush':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <circle cx="11" cy="20" r="5" fill="#FF9EB8" fillOpacity="0.9" />
            <circle cx="25" cy="20" r="5" fill="#FF9EB8" fillOpacity="0.9" />
            <circle cx="18" cy="17" r="2.2" fill="#FFB8CB" />
          </svg>
        );
      case 'lips':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <path d="M7 19C11 13 15 15 18 16.5C21 15 25 13 29 19C25 24 21 25 18 25C15 25 11 24 7 19Z" fill="white" fillOpacity="0.92" />
            <path d="M9 19C13 20 23 20 27 19" stroke={secondaryHex} strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        );
      case 'liner':
        return <Eye className={`${iconClass} text-white`} strokeWidth={2.2} />;
      case 'mask':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <path d="M6 15C11 10 25 10 30 15L27 23C22 26 14 26 9 23L6 15Z" stroke="white" strokeWidth="2.2" />
            <circle cx="13.5" cy="18" r="2.2" fill="white" />
            <circle cx="22.5" cy="18" r="2.2" fill="white" />
          </svg>
        );
      case 'rgb':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <circle cx="14" cy="18" r="7" stroke="#FF4D7F" strokeWidth="2.5" />
            <circle cx="22" cy="18" r="7" stroke="#00E5FF" strokeWidth="2.5" />
            <circle cx="18" cy="18" r="7" stroke="white" strokeWidth="1.8" strokeOpacity="0.85" />
          </svg>
        );
      case 'glitch':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <rect x="6" y="10" width="18" height="3.5" rx="1.5" fill="white" />
            <rect x="12" y="16" width="18" height="3.5" rx="1.5" fill="#00F0FF" />
            <rect x="8" y="22" width="16" height="3.5" rx="1.5" fill="#FF4DA6" />
          </svg>
        );
      case 'mirror':
        return (
          <svg viewBox="0 0 36 36" className={iconClass} fill="none">
            <line x1="18" y1="7" x2="18" y2="29" stroke="white" strokeWidth="2.2" strokeDasharray="3 2" />
            <polygon points="8,18 14,12 14,24" fill="white" />
            <polygon points="28,18 22,12 22,24" fill="white" fillOpacity="0.7" />
          </svg>
        );
      case 'heart':
        return <Heart className={`${iconClass} text-white fill-white/85`} strokeWidth={2} />;
      case 'glasses':
        return <Glasses className={`${iconClass} text-white`} strokeWidth={2.2} />;
      case 'crown':
        return <Crown className={`${iconClass} text-white fill-white/25`} strokeWidth={2.1} />;
      case 'star':
        return <Star className={`${iconClass} text-white fill-white/80`} strokeWidth={2} />;
      case 'moon':
        return <Moon className={`${iconClass} text-white`} strokeWidth={2.1} />;
      case 'vhs':
        return <Tv className={`${iconClass} text-white`} strokeWidth={2.1} />;
      case 'neon':
        return <Zap className={`${iconClass} text-white fill-white/40`} strokeWidth={2.1} />;
      case 'film':
        return <Film className={`${iconClass} text-white`} strokeWidth={2.1} />;
      case 'prism':
        return <Aperture className={`${iconClass} text-white`} strokeWidth={2.1} />;
      case 'sparkle':
        return <Sparkles className={`${iconClass} text-white`} strokeWidth={2.1} />;
      case 'filter':
      default:
        return <Sliders className={`${iconClass} text-white`} strokeWidth={2.1} />;
    }
  };

  return (
    <div
      className="w-full h-full rounded-full relative flex items-center justify-center overflow-hidden shadow-inner"
      style={{
        background: `radial-gradient(circle at 28% 24%, ${accentHex} 0%, ${secondaryHex} 92%)`,
      }}
    >
      {/* Subtle glass specular highlight */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_18%,rgba(255,255,255,0.42),transparent_55%)]" />
      {renderGlyph()}
      {/* Video recording indicator overlays directly inside central active effect button */}
      {size === 'center' && isRecording && (
        <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
          <div className="w-6 h-6 rounded-md bg-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.8)]" />
        </div>
      )}
    </div>
  );
};
