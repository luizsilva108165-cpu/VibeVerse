import { useEffect, useState } from 'react';
import {
  Image as ImageIcon,
  Film,
  Clock,
  FolderOpen,
  Trash2,
  ArrowRight,
  Lock,
  Layers,
} from 'lucide-react';
import type { MediaItem } from '../../types';
import { SAMPLE_STUDIO_PHOTOS } from '../../data/assets';
import { createMediaObjectUrl } from '../../services/localMediaStore';
import { formatDuration } from '../../services/mediaImportService';

interface StudioHomeProps {
  galleryItems: MediaItem[];
  onImportPhoto: () => void;
  onImportVideo: () => void;
  onOpenSample: (url: string, title: string) => void;
  onOpenItem: (item: MediaItem) => void;
  onDeleteItem: (id: string) => void;
}

function ProjectThumb({ item }: { item: MediaItem }) {
  const [url, setUrl] = useState<string>(item.thumbnailDataUrl || '');

  useEffect(() => {
    if (item.thumbnailDataUrl) {
      setUrl(item.thumbnailDataUrl);
      return;
    }
    if (!item.blob && !item.dataUrl) {
      setUrl('');
      return;
    }
    const created = createMediaObjectUrl(item);
    setUrl(created);
    return () => {
      if (item.blob && created) {
        URL.revokeObjectURL(created);
      }
    };
  }, [item]);

  if (!url) {
    return (
      <div className="w-full h-full bg-[#1B1E23] flex items-center justify-center text-[#858B94]">
        {item.type === 'video' ? (
          <Film className="w-6 h-6" strokeWidth={1.5} />
        ) : (
          <ImageIcon className="w-6 h-6" strokeWidth={1.5} />
        )}
      </div>
    );
  }

  if (item.type === 'video' && !item.thumbnailDataUrl) {
    return (
      <video
        src={url}
        muted
        playsInline
        preload="metadata"
        className="w-full h-full object-cover"
      />
    );
  }

  return (
    <img
      src={url}
      alt={item.title}
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
    />
  );
}

function formatRelativeDate(ts: number): string {
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Agora';
  if (diffMin < 60) return `${diffMin} min atrás`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} h atrás`;
  return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

export function StudioHome({
  galleryItems,
  onImportPhoto,
  onImportVideo,
  onOpenSample,
  onOpenItem,
  onDeleteItem,
}: StudioHomeProps) {
  const projects = galleryItems
    .filter((i) => i.isProject || i.edited)
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));

  const drafts = galleryItems
    .filter((i) => i.isDraft)
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));

  const continueItem = drafts[0] || projects[0] || galleryItems[0] || null;
  const recentMedia = galleryItems.slice(0, 8);

  return (
    <div className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-8 pb-24 lg:pb-12">
      {/* Workspace Hero Actions */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <button
          type="button"
          onClick={onImportPhoto}
          className="group text-left rounded-3xl glass-card p-6 sm:p-7 flex flex-col justify-between gap-6 hover:border-white/30 transition-all active:scale-[0.99]"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="w-12 h-12 rounded-2xl glass-panel flex items-center justify-center text-[#F0F1F3]">
              <ImageIcon className="w-6 h-6" strokeWidth={1.6} />
            </div>
            <ArrowRight className="w-5 h-5 text-[#858B94] group-hover:text-[#F0F1F3] group-hover:translate-x-0.5 transition-all" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold text-[#F0F1F3] tracking-tight">
              Editar Foto
            </h2>
            <p className="text-sm text-[#C4C8CE] leading-relaxed">
              Importe JPEG, PNG ou WebP para aplicar filtros, ajustes finos, beleza facial, lentes AR, texto e recorte.
            </p>
            <p className="text-xs text-[#858B94] pt-1">
              Importar Foto · Processamento local
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onImportVideo}
          className="group text-left rounded-3xl glass-card p-6 sm:p-7 flex flex-col justify-between gap-6 hover:border-white/30 transition-all active:scale-[0.99]"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="w-12 h-12 rounded-2xl glass-panel flex items-center justify-center text-[#F0F1F3]">
              <Film className="w-6 h-6" strokeWidth={1.6} />
            </div>
            <ArrowRight className="w-5 h-5 text-[#858B94] group-hover:text-[#F0F1F3] group-hover:translate-x-0.5 transition-all" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold text-[#F0F1F3] tracking-tight">
              Editar Vídeo
            </h2>
            <p className="text-sm text-[#C4C8CE] leading-relaxed">
              Importe MP4, WebM ou MOV com timeline de corte, ajustes de cor em tempo real, rastreamento AR e áudio.
            </p>
            <p className="text-xs text-[#858B94] pt-1">
              Importar Vídeo · Timeline e recorte
            </p>
          </div>
        </button>
      </section>

      {/* Continue Editing */}
      {continueItem && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-[#F0F1F3]">Continuar editando</h3>
            <span className="text-xs text-[#858B94] tabular-nums">
              {formatRelativeDate(continueItem.updatedAt || continueItem.createdAt)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenItem(continueItem)}
            className="w-full text-left rounded-2xl glass-panel p-3 sm:p-4 flex items-center gap-4 hover:border-white/25 transition-all group"
          >
            <div className="w-20 h-20 sm:w-24 sm:h-20 rounded-xl overflow-hidden bg-[#111317] shrink-0 border border-white/10">
              <ProjectThumb item={continueItem} />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm sm:text-base font-medium text-[#F0F1F3] truncate">
                {continueItem.title}
              </p>
              <p className="text-xs text-[#858B94] truncate">
                {continueItem.type === 'video' ? 'Vídeo' : 'Foto'}
                <span aria-hidden="true"> · </span>
                {continueItem.isDraft
                  ? 'Rascunho salvo'
                  : continueItem.isProject
                    ? 'Projeto'
                    : 'Galeria local'}
                {continueItem.type === 'video' && continueItem.duration ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      {formatDuration(continueItem.duration)}
                    </span>
                  </>
                ) : null}
              </p>
            </div>
            <span className="px-3.5 py-2 rounded-xl glass-button-active text-xs font-medium shrink-0">
              Abrir
            </span>
          </button>
        </section>
      )}

      {/* Saved Drafts & Projects */}
      {projects.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#C4C8CE]" />
              <h3 className="text-base font-semibold text-[#F0F1F3]">
                Projetos e rascunhos salvos
              </h3>
            </div>
            <span className="text-xs text-[#858B94] font-mono tabular-nums">
              {projects.length} {projects.length === 1 ? 'item' : 'itens'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {projects.slice(0, 8).map((item) => (
              <div key={item.id} className="group relative">
                <button
                  type="button"
                  onClick={() => onOpenItem(item)}
                  className="w-full text-left"
                >
                  <div className="aspect-[4/3] rounded-2xl overflow-hidden border border-white/12 group-hover:border-white/35 transition-colors bg-[#111317] relative">
                    <ProjectThumb item={item} />
                  </div>
                  <p className="mt-2 text-xs font-medium text-[#F0F1F3] truncate pr-7">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-[#858B94] truncate tabular-nums">
                    {item.type === 'video' ? 'Vídeo' : 'Foto'} ·{' '}
                    {formatRelativeDate(item.updatedAt || item.createdAt)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteItem(item.id);
                  }}
                  aria-label={`Remover ${item.title}`}
                  className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-[#08090B]/70 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#C4C8CE] hover:text-rose-300 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Local Media */}
      {recentMedia.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#C4C8CE]" />
            <h3 className="text-base font-semibold text-[#F0F1F3]">
              Mídias recentes da Galeria
            </h3>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {recentMedia.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenItem(item)}
                className="group text-left"
              >
                <div className="aspect-square rounded-xl overflow-hidden border border-white/10 group-hover:border-white/35 transition-colors bg-[#111317]">
                  <ProjectThumb item={item} />
                </div>
                <p className="mt-1.5 text-[11px] text-[#C4C8CE] truncate">{item.title}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Studio Sample Portraits */}
      <section className="space-y-4 pt-2 border-t border-white/8">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-[#858B94]" />
            <h3 className="text-sm font-medium text-[#C4C8CE]">
              Ou experimente em uma fotografia de estúdio
            </h3>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
          {SAMPLE_STUDIO_PHOTOS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => onOpenSample(sample.url, sample.title)}
              className="text-left group"
            >
              <div className="aspect-[4/3] rounded-2xl overflow-hidden border border-white/12 group-hover:border-white/35 transition-colors bg-[#111317]">
                <img
                  src={sample.url}
                  alt={sample.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>
              <p className="mt-2 text-xs font-medium text-[#F0F1F3] truncate">
                {sample.title}
              </p>
              <p className="text-[11px] text-[#858B94]">{sample.mood}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Local Privacy Footer */}
      <div className="flex items-center justify-center gap-2 text-[11px] text-[#858B94] pt-2">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>
          Suas fotos, vídeos e projetos ficam salvos apenas localmente neste navegador. Nenhum arquivo é enviado.
        </span>
      </div>
    </div>
  );
}
