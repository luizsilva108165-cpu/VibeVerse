import { useState } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react';
import type {
  StickerOverlayItem,
  StudioFrameStyle,
  TextOverlayItem,
} from '../../types';
import type { SelectedLayerRef } from './StudioCanvasOverlay';
import { formatDateStamp } from '../../services/settingsService';
import { SliderControl } from '../SliderControl';

interface StudioCompositionPanelProps {
  textOverlays: TextOverlayItem[];
  stickers: StickerOverlayItem[];
  frameStyle: StudioFrameStyle;
  dateStampFormat: 'YY MM DD' | 'MMM DD YYYY' | 'DD.MM.YY';
  selectedLayer: SelectedLayerRef | null;
  onSelectLayer: (layer: SelectedLayerRef | null) => void;
  onChangeTextOverlays: (next: TextOverlayItem[]) => void;
  onChangeStickers: (next: StickerOverlayItem[]) => void;
  onChangeFrameStyle: (style: StudioFrameStyle) => void;
}

const OVERLAY_COLORS = ['#F0F1F3', '#C4C8CE', '#FFB46E', '#858B94', '#08090B'];

const EMOJI_PRESETS = ['✨', '🌙', '🤍', '🖤', '☕', '🌿', '🎞️', '⭐', '🔥', '🎧', '🌊', '🕊️'];

const STICKER_PRESETS: Array<{
  kind: StickerOverlayItem['kind'];
  label: string;
  preview: string;
}> = [
  { kind: 'date-stamp', label: formatDateStamp(new Date(), 'DD.MM.YY'), preview: 'Data' },
  { kind: 'film-mark', label: '35MM', preview: '35MM' },
  { kind: 'caption-tag', label: 'MEMÓRIA', preview: 'Tag' },
  { kind: 'frame-corner', label: 'Borda', preview: 'Canto' },
  { kind: 'star-mark', label: 'Estrela', preview: 'Estrela' },
  { kind: 'heart-line', label: 'Coração', preview: 'Coração' },
  { kind: 'moon-mark', label: 'Lua', preview: 'Lua' },
];

const FRAME_OPTIONS: Array<{ id: StudioFrameStyle; label: string }> = [
  { id: 'none', label: 'Sem' },
  { id: 'thin-silver', label: 'Prata' },
  { id: 'film-35', label: 'Filme 35' },
  { id: 'editorial-white', label: 'Editorial' },
  { id: 'matte-black', label: 'Matte' },
];

export function StudioCompositionPanel({
  textOverlays,
  stickers,
  frameStyle,
  dateStampFormat,
  selectedLayer,
  onSelectLayer,
  onChangeTextOverlays,
  onChangeStickers,
  onChangeFrameStyle,
}: StudioCompositionPanelProps) {
  const [newText, setNewText] = useState('Luz noturna');
  const [newStyle, setNewStyle] = useState<TextOverlayItem['fontStyle']>('display');
  const [newColor, setNewColor] = useState('#F0F1F3');
  const [asCaption, setAsCaption] = useState(false);

  const nextZ = () => {
    const all = [
      ...textOverlays.map((t) => t.zIndex ?? 0),
      ...stickers.map((s) => s.zIndex ?? 0),
    ];
    return all.length > 0 ? Math.max(...all) + 1 : 1;
  };

  const addText = () => {
    const value = newText.trim();
    if (!value) return;
    const item: TextOverlayItem = {
      id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      text: value,
      x: 50,
      y: asCaption ? 84 : 24 + (textOverlays.length % 4) * 14,
      color: newColor,
      fontSize: asCaption ? 22 : 28,
      fontStyle: newStyle,
      rotation: 0,
      align: 'center',
      opacity: 1,
      zIndex: nextZ(),
      isCaption: asCaption,
    };
    onChangeTextOverlays([...textOverlays, item]);
    onSelectLayer({ kind: 'text', id: item.id });
  };

  const addSticker = (preset: (typeof STICKER_PRESETS)[number]) => {
    const label =
      preset.kind === 'date-stamp'
        ? formatDateStamp(new Date(), dateStampFormat)
        : preset.label;
    const item: StickerOverlayItem = {
      id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      kind: preset.kind,
      label,
      x: preset.kind === 'date-stamp' ? 80 : 50,
      y: preset.kind === 'date-stamp' ? 88 : 50,
      color: preset.kind === 'date-stamp' ? '#FFB46E' : '#F0F1F3',
      scale: 1,
      rotation: 0,
      opacity: 1,
      zIndex: nextZ(),
    };
    onChangeStickers([...stickers, item]);
    onSelectLayer({ kind: 'sticker', id: item.id });
  };

  const addEmoji = (emoji: string) => {
    const item: StickerOverlayItem = {
      id: `emj_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      kind: 'emoji',
      label: emoji,
      x: 50,
      y: 44 + (stickers.length % 3) * 10,
      color: '#F0F1F3',
      scale: 1.2,
      rotation: 0,
      opacity: 1,
      zIndex: nextZ(),
    };
    onChangeStickers([...stickers, item]);
    onSelectLayer({ kind: 'sticker', id: item.id });
  };

  const bumpLayerOrder = (kind: 'text' | 'sticker', id: string, delta: number) => {
    if (kind === 'text') {
      onChangeTextOverlays(
        textOverlays.map((t) => (t.id === id ? { ...t, zIndex: (t.zIndex ?? 0) + delta } : t))
      );
    } else {
      onChangeStickers(
        stickers.map((s) => (s.id === id ? { ...s, zIndex: (s.zIndex ?? 0) + delta } : s))
      );
    }
  };

  const selectedText =
    selectedLayer?.kind === 'text'
      ? textOverlays.find((t) => t.id === selectedLayer.id) || null
      : null;
  const selectedSticker =
    selectedLayer?.kind === 'sticker'
      ? stickers.find((s) => s.id === selectedLayer.id) || null
      : null;

  return (
    <div className="space-y-5">
      {/* Photo Frames */}
      <div className="space-y-2">
        <span className="text-xs font-medium text-[#C4C8CE]">Molduras</span>
        <div className="grid grid-cols-5 gap-1.5">
          {FRAME_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeFrameStyle(opt.id)}
              className={`py-2 px-1 rounded-xl text-[10px] font-medium truncate transition-all ${
                frameStyle === opt.id ? 'glass-button-active' : 'glass-button'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Text / Caption */}
      <div className="space-y-3 pt-3 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#C4C8CE]">Texto e legenda</span>
          <button
            type="button"
            onClick={() => setAsCaption((v) => !v)}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-medium ${
              asCaption ? 'glass-button-active' : 'glass-button'
            }`}
          >
            {asCaption ? 'Faixa legenda' : 'Texto livre'}
          </button>
        </div>
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Escreva texto ou legenda…"
          className="w-full px-3.5 py-2.5 rounded-xl bg-black/45 border border-white/15 text-sm text-[#F0F1F3] placeholder:text-[#858B94]"
        />
        <div className="flex gap-1.5">
          {([
            { id: 'display', label: 'Moderna' },
            { id: 'mono', label: 'Mono' },
            { id: 'editorial', label: 'Editorial' },
          ] as const).map((style) => (
            <button
              key={style.id}
              type="button"
              onClick={() => setNewStyle(style.id)}
              className={`flex-1 py-2 rounded-lg text-xs font-medium ${
                newStyle === style.id ? 'glass-button-active' : 'glass-button'
              }`}
            >
              {style.label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {OVERLAY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Cor ${c}`}
                onClick={() => setNewColor(c)}
                className={`w-6 h-6 rounded-full border-2 ${
                  newColor === c ? 'border-white scale-110' : 'border-white/20'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={addText}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-button-active text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar</span>
          </button>
        </div>
      </div>

      {/* Stickers & Date Stamps */}
      <div className="space-y-2.5 pt-3 border-t border-white/10">
        <span className="text-xs font-medium text-[#C4C8CE]">Selos e datas</span>
        <div className="grid grid-cols-4 gap-1.5">
          {STICKER_PRESETS.map((preset) => (
            <button
              key={preset.kind}
              type="button"
              onClick={() => addSticker(preset)}
              className="py-2.5 px-1 rounded-xl glass-button text-[11px] font-medium truncate"
            >
              {preset.preview}
            </button>
          ))}
        </div>
      </div>

      {/* Emojis */}
      <div className="space-y-2 pt-2">
        <span className="text-xs font-medium text-[#C4C8CE]">Emojis</span>
        <div className="grid grid-cols-6 gap-1.5">
          {EMOJI_PRESETS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => addEmoji(emoji)}
              className="h-10 rounded-xl glass-button text-lg flex items-center justify-center"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Layer Inspector */}
      {selectedText && (
        <div className="p-3.5 rounded-2xl bg-black/40 border border-white/15 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#F0F1F3] truncate">
              Camada: {selectedText.text}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Trazer para frente"
                onClick={() => bumpLayerOrder('text', selectedText.id, 2)}
                className="p-1.5 rounded-lg glass-button"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Enviar para trás"
                onClick={() => bumpLayerOrder('text', selectedText.id, -2)}
                className="p-1.5 rounded-lg glass-button"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Duplicar texto"
                onClick={() => {
                  const copy: TextOverlayItem = {
                    ...selectedText,
                    id: `txt_${Date.now()}`,
                    x: Math.min(90, selectedText.x + 4),
                    y: Math.min(90, selectedText.y + 4),
                    zIndex: nextZ(),
                  };
                  onChangeTextOverlays([...textOverlays, copy]);
                  onSelectLayer({ kind: 'text', id: copy.id });
                }}
                className="p-1.5 rounded-lg glass-button"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Excluir texto"
                onClick={() => {
                  onChangeTextOverlays(textOverlays.filter((t) => t.id !== selectedText.id));
                  onSelectLayer(null);
                }}
                className="p-1.5 rounded-lg glass-button hover:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <input
            type="text"
            value={selectedText.text}
            onChange={(e) =>
              onChangeTextOverlays(
                textOverlays.map((t) =>
                  t.id === selectedText.id ? { ...t, text: e.target.value } : t
                )
              )
            }
            className="w-full px-3 py-2 rounded-lg bg-black/45 border border-white/15 text-xs text-[#F0F1F3]"
          />

          <div className="flex items-center gap-1.5">
            {([
              { id: 'left', icon: AlignLeft, label: 'Alinhar à esquerda' },
              { id: 'center', icon: AlignCenter, label: 'Centralizar' },
              { id: 'right', icon: AlignRight, label: 'Alinhar à direita' },
            ] as const).map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                onClick={() =>
                  onChangeTextOverlays(
                    textOverlays.map((t) => (t.id === selectedText.id ? { ...t, align: id } : t))
                  )
                }
                className={`flex-1 py-1.5 rounded-lg flex items-center justify-center ${
                  (selectedText.align || 'center') === id ? 'glass-button-active' : 'glass-button'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>

          <SliderControl
            label="Tamanho"
            value={selectedText.fontSize}
            min={12}
            max={72}
            defaultValue={28}
            unit="px"
            onChange={(v) =>
              onChangeTextOverlays(
                textOverlays.map((t) => (t.id === selectedText.id ? { ...t, fontSize: v } : t))
              )
            }
          />
          <SliderControl
            label="Rotação"
            value={selectedText.rotation || 0}
            min={-45}
            max={45}
            unit="°"
            onChange={(v) =>
              onChangeTextOverlays(
                textOverlays.map((t) => (t.id === selectedText.id ? { ...t, rotation: v } : t))
              )
            }
          />
          <SliderControl
            label="Opacidade"
            value={Math.round((selectedText.opacity ?? 1) * 100)}
            min={10}
            max={100}
            defaultValue={100}
            unit="%"
            onChange={(v) =>
              onChangeTextOverlays(
                textOverlays.map((t) =>
                  t.id === selectedText.id ? { ...t, opacity: v / 100 } : t
                )
              )
            }
          />
        </div>
      )}

      {selectedSticker && (
        <div className="p-3.5 rounded-2xl bg-black/40 border border-white/15 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#F0F1F3] truncate">
              Elemento: {selectedSticker.label}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Trazer para frente"
                onClick={() => bumpLayerOrder('sticker', selectedSticker.id, 2)}
                className="p-1.5 rounded-lg glass-button"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Enviar para trás"
                onClick={() => bumpLayerOrder('sticker', selectedSticker.id, -2)}
                className="p-1.5 rounded-lg glass-button"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Duplicar elemento"
                onClick={() => {
                  const copy: StickerOverlayItem = {
                    ...selectedSticker,
                    id: `stk_${Date.now()}`,
                    x: Math.min(90, selectedSticker.x + 5),
                    y: Math.min(90, selectedSticker.y + 5),
                    zIndex: nextZ(),
                  };
                  onChangeStickers([...stickers, copy]);
                  onSelectLayer({ kind: 'sticker', id: copy.id });
                }}
                className="p-1.5 rounded-lg glass-button"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Excluir elemento"
                onClick={() => {
                  onChangeStickers(stickers.filter((s) => s.id !== selectedSticker.id));
                  onSelectLayer(null);
                }}
                className="p-1.5 rounded-lg glass-button hover:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <SliderControl
            label="Escala"
            value={Math.round(selectedSticker.scale * 100)}
            min={40}
            max={260}
            defaultValue={100}
            unit="%"
            onChange={(v) =>
              onChangeStickers(
                stickers.map((s) =>
                  s.id === selectedSticker.id ? { ...s, scale: v / 100 } : s
                )
              )
            }
          />
          <SliderControl
            label="Rotação"
            value={selectedSticker.rotation || 0}
            min={-45}
            max={45}
            unit="°"
            onChange={(v) =>
              onChangeStickers(
                stickers.map((s) =>
                  s.id === selectedSticker.id ? { ...s, rotation: v } : s
                )
              )
            }
          />
          <SliderControl
            label="Opacidade"
            value={Math.round((selectedSticker.opacity ?? 1) * 100)}
            min={10}
            max={100}
            defaultValue={100}
            unit="%"
            onChange={(v) =>
              onChangeStickers(
                stickers.map((s) =>
                  s.id === selectedSticker.id ? { ...s, opacity: v / 100 } : s
                )
              )
            }
          />
        </div>
      )}

      {/* Layer list */}
      {(textOverlays.length > 0 || stickers.length > 0) && (
        <div className="space-y-2 pt-2 border-t border-white/10">
          <span className="text-[11px] text-[#858B94]">
            Camadas (arraste direto na foto para posicionar)
          </span>
          <div className="space-y-1.5">
            {[
              ...textOverlays.map((t) => ({ kind: 'text' as const, id: t.id, label: t.text, z: t.zIndex ?? 0 })),
              ...stickers.map((s) => ({ kind: 'sticker' as const, id: s.id, label: s.label, z: s.zIndex ?? 0 })),
            ]
              .sort((a, b) => b.z - a.z)
              .map((layer) => {
                const isSel = selectedLayer?.kind === layer.kind && selectedLayer.id === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => onSelectLayer({ kind: layer.kind, id: layer.id })}
                    className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between ${
                      isSel ? 'glass-button-active' : 'glass-button'
                    }`}
                  >
                    <span className="truncate">{layer.label}</span>
                    <span className="text-[10px] opacity-65 ml-2 shrink-0">
                      {layer.kind === 'text' ? 'Texto' : 'Selo'}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
