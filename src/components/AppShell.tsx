import type { ReactNode } from 'react';
import {
  Camera,
  Palette,
  Sparkles,
  Wand2,
  SlidersHorizontal,
  Images,
  Settings,
} from 'lucide-react';
import type { NavSection } from '../types';

interface AppShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  galleryCount: number;
  children: ReactNode;
}

const PRIMARY_NAV: Array<{
  id: NavSection;
  label: string;
  icon: typeof Camera;
}> = [
  { id: 'camera', label: 'Câmera', icon: Camera },
  { id: 'styles', label: 'Estilos', icon: Palette },
  { id: 'beauty', label: 'Beleza', icon: Sparkles },
  { id: 'effects', label: 'Efeitos', icon: Wand2 },
  { id: 'studio', label: 'Estúdio', icon: SlidersHorizontal },
  { id: 'gallery', label: 'Galeria', icon: Images },
];

export function AppShell({
  activeSection,
  onSelectSection,
  galleryCount,
  children,
}: AppShellProps) {
  const isCamera = activeSection === 'camera';

  return (
    <div
      className={`w-full max-w-full min-w-0 text-[#F0F1F3] box-border ${
        isCamera
          ? 'h-[100dvh] min-h-0 overflow-hidden grid grid-rows-[minmax(0,1fr)_auto] lg:flex lg:flex-row relative bg-[#08090B]'
          : 'min-h-screen vv-app-backdrop flex flex-col lg:flex-row'
      }`}
    >
      {/* Rail Lateral Desktop em Dark Glassmorphism (sempre visível) */}
      <aside
        data-camera-preserved={isCamera ? 'true' : undefined}
        className={`hidden lg:flex lg:flex-col lg:w-[228px] lg:shrink-0 border-r border-white/10 select-none z-30 ${
          isCamera
            ? 'h-[100dvh] bg-[#08090B]/88 backdrop-blur-2xl'
            : 'glass-chrome sticky top-0 h-screen'
        }`}
      >
        <div className="px-6 pt-7 pb-6">
          <button
            type="button"
            onClick={() => onSelectSection('camera')}
            className="text-left focus-visible:outline-none flex flex-col gap-1.5"
          >
            <span className="flex items-center gap-2.5">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_0aa2ee479241190b_bb7fd6e4.jpeg"
                alt="VibeVerse"
                className="w-9 h-9 object-contain shrink-0"
              />
              <span className="font-display text-[22px] font-semibold tracking-tight text-[#F0F1F3] whitespace-nowrap">
                VibeVerse
              </span>
            </span>
            <span className="block text-[12px] text-[#858B94] tracking-wide">
              Uma câmera. Toda estética.
            </span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-2 flex flex-col gap-1" aria-label="Navegação principal">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white/12 text-[#F0F1F3] border border-white/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/[0.06] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      active ? 'text-[#F0F1F3]' : 'text-[#858B94]'
                    }`}
                    strokeWidth={active ? 2.1 : 1.7}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'gallery' && galleryCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[#858B94]">
                    {galleryCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-3 pt-4 pb-6 border-t border-white/10 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => onSelectSection('settings')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
              activeSection === 'settings'
                ? 'bg-white/12 text-[#F0F1F3] border border-white/18'
                : 'text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/[0.06] border border-transparent'
            }`}
          >
            <Settings
              className={`w-[18px] h-[18px] shrink-0 ${
                activeSection === 'settings' ? 'text-[#F0F1F3]' : 'text-[#858B94]'
              }`}
              strokeWidth={1.7}
            />
            <span>Ajustes</span>
          </button>
          <p className="px-3.5 text-[11px] text-[#858B94]">
            Capture cada vibe.
          </p>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      {isCamera ? (
        <main className="w-full max-w-full min-w-0 h-full min-h-0 flex-1 overflow-hidden relative box-border">
          {children}
        </main>
      ) : (
        <div className="flex-1 flex flex-col min-w-0 min-h-screen w-full max-w-full">
          {/* Topo Compacto Mobile nas demais seções */}
          <header className="lg:hidden sticky top-0 z-30 h-12 px-4 flex items-center justify-between glass-chrome border-b border-white/10">
            <button
              type="button"
              onClick={() => onSelectSection('camera')}
              className="inline-flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight text-[#F0F1F3] whitespace-nowrap shrink-0"
            >
              <img
                src="/assets/aistudio/Gemini_Generated_Image_0aa2ee479241190b_bb7fd6e4.jpeg"
                alt="VibeVerse"
                className="w-7 h-7 object-contain shrink-0"
              />
              <span>VibeVerse</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onSelectSection(activeSection === 'settings' ? 'camera' : 'settings')
              }
              aria-label={activeSection === 'settings' ? 'Fechar ajustes' : 'Abrir ajustes'}
              className={`min-h-[38px] min-w-[38px] -mr-1 flex items-center justify-center rounded-xl transition-colors ${
                activeSection === 'settings'
                  ? 'text-[#08090B] bg-[#F0F1F3]'
                  : 'text-[#C4C8CE] hover:text-[#F0F1F3] hover:bg-white/10'
              }`}
            >
              <Settings className="w-[18px] h-[18px]" strokeWidth={1.8} />
            </button>
          </header>

          <main className="flex-1 min-w-0 pb-20 lg:pb-0">
            <div key={activeSection} className="animate-view-enter h-full">
              {children}
            </div>
          </main>
        </div>
      )}

      {/* Barra Inferior Global Mobile — SEMPRE visível nas 6 seções incluindo Câmera */}
      <nav
        aria-label="Navegação móvel"
        data-camera-preserved={isCamera ? 'true' : undefined}
        className={`lg:hidden border-t border-white/12 pb-safe z-40 w-full max-w-full box-border ${
          isCamera
            ? 'relative bg-[#08090B]/44 backdrop-blur-2xl backdrop-saturate-150'
            : 'fixed bottom-0 left-0 right-0 glass-chrome'
        }`}
      >
        <div className="grid grid-cols-6 h-16 items-center px-1">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center min-h-[48px] min-w-0 rounded-xl transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#F0F1F3]'
                    : isCamera
                      ? 'text-[#C4C8CE]/78 hover:text-[#F0F1F3]'
                      : 'text-[#858B94] hover:text-[#C4C8CE]'
                }`}
              >
                <Icon
                  className="w-[19px] h-[19px] shrink-0"
                  strokeWidth={active ? 2.2 : 1.7}
                />
                <span className="text-[10px] font-medium tracking-tight mt-1 truncate max-w-full px-0.5">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
