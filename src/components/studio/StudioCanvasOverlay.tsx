import { useRef } from 'react';
import type { StickerOverlayItem, TextOverlayItem } from '../../types';

export interface SelectedLayerRef {
  kind: 'text' | 'sticker';
  id: string;
}

interface StudioCanvasOverlayProps {
  textOverlays: TextOverlayItem[];
  stickers: StickerOverlayItem[];
  selected: SelectedLayerRef | null;
  onSelect: (layer: SelectedLayerRef | null) => void;
  onMoveText: (id: string, x: number, y: number) => void;
  onMoveSticker: (id: string, x: number, y: number) => void;
  onCommitHistory: () => void;
}

/**
 * Transparent interactive layer sitting above the photo canvas so users can
 * directly drag text and sticker overlays to reposition them. Never baked into exports.
 */
export function StudioCanvasOverlay({
  textOverlays,
  stickers,
  selected,
  onSelect,
  onMoveText,
  onMoveSticker,
  onCommitHistory,
}: StudioCanvasOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<SelectedLayerRef | null>(null);

  const clientToPct = (clientX: number, clientY: number) => {
    const el = hostRef.current;
    if (!el) return { x: 50, y: 50 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const y = Math.max(5, Math.min(95, ((clientY - rect.top) / Math.max(1, rect.height)) * 100));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };

  if (textOverlays.length === 0 && stickers.length === 0) return null;

  return (
    <div
      ref={hostRef}
      onPointerDown={() => onSelect(null)}
      className="absolute inset-0 touch-none select-none z-10"
    >
      {textOverlays.map((item) => {
        const isSel = selected?.kind === 'text' && selected.id === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-label={`Arrastar texto: ${item.text}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              draggingRef.current = { kind: 'text', id: item.id };
              onSelect({ kind: 'text', id: item.id });
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (draggingRef.current?.kind !== 'text' || draggingRef.current.id !== item.id) return;
              const pos = clientToPct(e.clientX, e.clientY);
              onMoveText(item.id, pos.x, pos.y);
            }}
            onPointerUp={(e) => {
              if (draggingRef.current?.id === item.id) {
                draggingRef.current = null;
                onCommitHistory();
                try {
                  (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore release error
                }
              }
            }}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              transform: `translate(-50%, -50%) rotate(${item.rotation || 0}deg)`,
            }}
            className={`absolute min-w-[44px] min-h-[32px] px-2 py-1 rounded-lg cursor-grab active:cursor-grabbing transition-colors ${
              isSel
                ? 'border border-dashed border-[#F0F1F3]/90 bg-white/[0.08]'
                : 'border border-transparent hover:border-white/30'
            }`}
          >
            <span className="sr-only">{item.text}</span>
          </button>
        );
      })}

      {stickers.map((stk) => {
        const isSel = selected?.kind === 'sticker' && selected.id === stk.id;
        return (
          <button
            key={stk.id}
            type="button"
            aria-label={`Arrastar elemento: ${stk.label}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              draggingRef.current = { kind: 'sticker', id: stk.id };
              onSelect({ kind: 'sticker', id: stk.id });
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (draggingRef.current?.kind !== 'sticker' || draggingRef.current.id !== stk.id) return;
              const pos = clientToPct(e.clientX, e.clientY);
              onMoveSticker(stk.id, pos.x, pos.y);
            }}
            onPointerUp={(e) => {
              if (draggingRef.current?.id === stk.id) {
                draggingRef.current = null;
                onCommitHistory();
                try {
                  (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore release error
                }
              }
            }}
            style={{
              left: `${stk.x}%`,
              top: `${stk.y}%`,
              transform: `translate(-50%, -50%) rotate(${stk.rotation || 0}deg)`,
            }}
            className={`absolute min-w-[40px] min-h-[40px] rounded-xl cursor-grab active:cursor-grabbing transition-colors ${
              isSel
                ? 'border border-dashed border-[#F0F1F3]/90 bg-white/[0.08]'
                : 'border border-transparent hover:border-white/30'
            }`}
          >
            <span className="sr-only">{stk.label}</span>
          </button>
        );
      })}
    </div>
  );
}
