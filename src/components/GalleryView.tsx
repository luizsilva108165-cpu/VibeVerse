import { useState, useMemo, useEffect } from 'react';
import {
  Heart,
  Download,
  Trash2,
  SlidersHorizontal,
  X,
  Film,
  Camera,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { MediaItem } from '../types';
import { getFilterById } from '../data/filters';
import { formatDuration } from '../services/mediaImportService';
import { buildExportFilename, triggerDownload } from '../services/exportService';
import { formatBytes } from '../services/localMediaStore';
import { ProgressiveFrost } from './ProgressiveFrost';

interface GalleryViewProps {
  items: MediaItem[];
  onToggleFavorite: (id: string) => void;
  onDelete: (id: string) => void;
  onEditInStudio: (item: MediaItem, url: string) => void;
  onOpenAIStudio?: (item: MediaItem) => void;
  onOpenCamera: () => void;
}

type GalleryFilter = 'all' | 'photos' | 'videos' | 'favorites' | 'edited' | 'projects';

const FILTER_TABS: Array<{ id: GalleryFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'photos', label: 'Fotos' },
  { id: 'videos', label: 'Vídeos' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'edited', label: 'Editados' },
  { id: 'projects', label: 'Projetos' },
];

export function GalleryView({
  items,
  onToggleFavorite,
  onDelete,
  onEditInStudio,
  onOpenAIStudio,
  onOpenCamera,
}: GalleryViewProps) {
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const next: Record<string, string> = {};
    const toRevoke: string[] = [];

    for (const item of items) {
      if (item.blob) {
        const u = URL.createObjectURL(item.blob);
        next[item.id] = u;
        toRevoke.push(u);
      } else if (item.dataUrl) {
        next[item.id] = item.dataUrl;
      }
    }
    setUrls(next);

    return () => {
      for (const u of toRevoke) URL.revokeObjectURL(u);
    };
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'photos') return item.type === 'photo';
      if (filter === 'videos') return item.type === 'video';
      if (filter === 'favorites') return item.favorite;
      if (filter === 'edited') return item.edited;
      if (filter === 'projects') return Boolean(item.isProject);
      return true;
    });
  }, [items, filter]);

  const selectedItem = items.find((i) => i.id === selectedId) || null;

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9 space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F1F3]">
            Galeria
          </h1>
          <p className="text-sm text-[#C4C8CE] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#F0F1F3] shrink-0" />
            <span>Biblioteca privada no dispositivo. Suas mídias não são enviadas para servidores externos.</span>
          </p>
        </div>

        <span className="font-mono text-xs tabular-nums text-[#858B94] whitespace-nowrap">
          {items.length} {items.length === 1 ? 'item' : 'itens'}
        </span>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
              filter === tab.id ? 'glass-button-active' : 'glass-button'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl glass-card px-6 py-16 text-center space-y-4">
          <p className="text-base font-medium text-[#F0F1F3]">
            {items.length === 0 ? 'Sua galeria pessoal está vazia' : 'Nenhuma mídia nesta aba'}
          </p>
          <p className="text-sm text-[#858B94] max-w-sm mx-auto">
            {items.length === 0
              ? 'Capture uma foto ou vídeo na Câmera, ou salve um projeto no Estúdio para começar.'
              : 'Mude para Todos ou salve novas criações.'}
          </p>
          {items.length === 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenCamera}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl glass-button-active text-sm font-medium"
              >
                <Camera className="w-4 h-4" />
                <span>Abrir Câmera</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {filtered.map((item) => {
            const url = urls[item.id] || '';
            const filterPreset = item.filterId ? getFilterById(item.filterId) : null;
            return (
              <article key={item.id} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#111317] border border-white/12 hover:border-white/35 transition-all text-left"
                >
                  {item.type === 'video' ? (
                    <video
                      src={url}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={url}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}

                  <ProgressiveFrost heightClass="h-[44%]" />

                  {item.type === 'video' && (
                    <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 glass-subtle px-2 py-0.5 rounded-lg text-[10px] font-mono tabular-nums text-[#F0F1F3]">
                      <Film className="w-3 h-3" />
                      {formatDuration(item.duration)}
                    </span>
                  )}

                  {item.favorite && (
                    <Heart className="absolute top-2.5 left-2.5 w-4 h-4 text-[#F0F1F3] fill-[#F0F1F3] drop-shadow" />
                  )}

                  <div className="absolute bottom-2.5 left-3 right-3 vv-frost-text">
                    <p className="text-xs font-medium text-[#F5F6F8] truncate">
                      {item.title}
                    </p>
                    <p className="text-[10px] text-[#E4E7EC] truncate">
                      {filterPreset ? filterPreset.name : item.source}
                      {item.isProject ? ' · Projeto' : ''}
                    </p>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-black/84 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="w-full max-w-4xl glass-strong rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_280px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#08090B] flex items-center justify-center max-h-[72vh] min-h-[300px]">
              {selectedItem.type === 'video' ? (
                <video
                  src={urls[selectedItem.id]}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[72vh] w-full object-contain"
                />
              ) : (
                <img
                  src={urls[selectedItem.id]}
                  alt={selectedItem.title}
                  className="max-h-[72vh] w-full object-contain"
                />
              )}
            </div>

            <div className="p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-[#F0F1F3] truncate">
                      {selectedItem.title}
                    </h2>
                    <p className="text-xs text-[#858B94] mt-0.5">
                      {new Date(selectedItem.createdAt).toLocaleString('pt-BR', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Fechar visualizador"
                    className="w-9 h-9 rounded-xl glass-button flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2 text-xs border-t border-white/10 pt-4">
                  <div className="flex justify-between">
                    <span className="text-[#858B94]">Tipo</span>
                    <span className="text-[#F0F1F3]">
                      {selectedItem.type === 'video' ? 'Vídeo' : 'Foto'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#858B94]">Dimensões</span>
                    <span className="text-[#F0F1F3] font-mono tabular-nums">
                      {selectedItem.width} × {selectedItem.height}
                    </span>
                  </div>
                  {selectedItem.duration && (
                    <div className="flex justify-between">
                      <span className="text-[#858B94]">Duração</span>
                      <span className="text-[#F0F1F3] font-mono tabular-nums">
                        {formatDuration(selectedItem.duration)}
                      </span>
                    </div>
                  )}
                  {selectedItem.blob && (
                    <div className="flex justify-between">
                      <span className="text-[#858B94]">Tamanho</span>
                      <span className="text-[#F0F1F3] font-mono tabular-nums">
                        {formatBytes(selectedItem.blob.size)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[#858B94]">Estilo</span>
                    <span className="text-[#F0F1F3]">
                      {getFilterById(selectedItem.filterId).name}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    onEditInStudio(selectedItem, urls[selectedItem.id]);
                    setSelectedId(null);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl glass-button-active text-sm font-medium"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Editar no Estúdio</span>
                </button>

                {selectedItem.type === 'photo' && onOpenAIStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAIStudio(selectedItem);
                      setSelectedId(null);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl glass-button text-sm font-medium text-[#F0F1F3]"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Smart Editor</span>
                  </button>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(selectedItem.id)}
                    aria-label="Favoritar"
                    className={`py-2.5 rounded-xl inline-flex items-center justify-center ${
                      selectedItem.favorite ? 'glass-button-active' : 'glass-button'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 ${selectedItem.favorite ? 'fill-[#08090B]' : ''}`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedItem.blob || urls[selectedItem.id];
                      if (target) {
                        triggerDownload(
                          target,
                          buildExportFilename(selectedItem.title, selectedItem.mimeType)
                        );
                      }
                    }}
                    aria-label="Baixar mídia"
                    className="py-2.5 rounded-xl glass-button inline-flex items-center justify-center"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(selectedItem.id);
                      setSelectedId(null);
                    }}
                    aria-label="Excluir mídia"
                    className="py-2.5 rounded-xl glass-button hover:text-rose-300 inline-flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
