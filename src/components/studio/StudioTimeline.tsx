import { useRef } from 'react';
import { Play, Pause, Volume2, VolumeX, Scissors } from 'lucide-react';
import type { VideoThumbnailFrame } from '../../services/videoThumbnailService';
import { formatDurationPrecise } from '../../services/mediaImportService';

interface StudioTimelineProps {
  duration: number;
  currentTime: number;
  trimStart: number;
  trimEnd: number;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  thumbnails: VideoThumbnailFrame[];
  isLoadingThumbnails: boolean;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onChangeTrim: (start: number, end: number) => void;
}

export function StudioTimeline({
  duration,
  currentTime,
  trimStart,
  trimEnd,
  isPlaying,
  isMuted,
  volume,
  thumbnails,
  isLoadingThumbnails,
  onSeek,
  onTogglePlay,
  onToggleMute,
  onChangeVolume,
  onChangeTrim,
}: StudioTimelineProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingHandleRef = useRef<'start' | 'end' | 'playhead' | null>(null);

  const safeDuration = Math.max(0.1, duration || 1);
  const safeTrimStart = Math.max(0, Math.min(safeDuration - 0.1, trimStart));
  const safeTrimEnd = Math.max(safeTrimStart + 0.1, Math.min(safeDuration, trimEnd || safeDuration));
  const trimmedLength = Math.max(0, safeTrimEnd - safeTrimStart);

  const pct = (t: number) => `${Math.max(0, Math.min(100, (t / safeDuration) * 100))}%`;

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * safeDuration;
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    kind: 'start' | 'end' | 'playhead'
  ) => {
    e.stopPropagation();
    draggingHandleRef.current = kind;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const t = clientXToTime(e.clientX);
    if (kind === 'playhead') {
      onSeek(Math.max(safeTrimStart, Math.min(safeTrimEnd, t)));
    } else if (kind === 'start') {
      const next = Math.max(0, Math.min(safeTrimEnd - 0.2, t));
      onChangeTrim(next, safeTrimEnd);
      onSeek(next);
    } else {
      const next = Math.min(safeDuration, Math.max(safeTrimStart + 0.2, t));
      onChangeTrim(safeTrimStart, next);
      onSeek(next);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const kind = draggingHandleRef.current;
    if (!kind) return;
    const t = clientXToTime(e.clientX);
    if (kind === 'playhead') {
      onSeek(Math.max(safeTrimStart, Math.min(safeTrimEnd, t)));
    } else if (kind === 'start') {
      const next = Math.max(0, Math.min(safeTrimEnd - 0.2, t));
      onChangeTrim(next, safeTrimEnd);
      onSeek(next);
    } else {
      const next = Math.min(safeDuration, Math.max(safeTrimStart + 0.2, t));
      onChangeTrim(safeTrimStart, next);
      onSeek(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!draggingHandleRef.current) return;
    draggingHandleRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  return (
    <div className="w-full glass-panel rounded-2xl p-3 sm:p-3.5 space-y-3">
      {/* Transport + Trim readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
            className="w-10 h-10 rounded-xl glass-button-active flex items-center justify-center shrink-0"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <div className="font-mono text-xs tabular-nums">
            <span className="text-[#F0F1F3]">{formatDurationPrecise(currentTime)}</span>
            <span className="text-[#858B94]"> / {formatDurationPrecise(safeDuration)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#858B94] mr-2">
            <Scissors className="w-3.5 h-3.5" />
            <span>
              {formatDurationPrecise(safeTrimStart)} – {formatDurationPrecise(safeTrimEnd)} ({formatDurationPrecise(trimmedLength)})
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Ativar som' : 'Silenciar vídeo'}
            className="w-9 h-9 rounded-xl glass-button flex items-center justify-center shrink-0"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            className="vibe-slider w-16 sm:w-20"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            aria-label="Volume do vídeo"
            onChange={(e) => onChangeVolume(Number(e.target.value))}
          />
        </div>
      </div>

      {/* Scrollable visual timeline strip */}
      <div className="overflow-x-auto no-scrollbar pb-0.5">
        <div
          ref={trackRef}
          onPointerDown={(e) => handlePointerDown(e, 'playhead')}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="relative min-w-full sm:min-w-[420px] h-14 rounded-xl bg-[#111317] border border-white/12 overflow-hidden select-none touch-none cursor-pointer"
        >
          {/* Frame thumbnails */}
          <div className="absolute inset-0 flex">
            {thumbnails.length > 0 ? (
              thumbnails.map((frame, i) => (
                <img
                  key={`${frame.time}_${i}`}
                  src={frame.dataUrl}
                  alt=""
                  draggable={false}
                  className="h-full flex-1 object-cover pointer-events-none opacity-85"
                />
              ))
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[11px] text-[#858B94]">
                {isLoadingThumbnails ? 'Gerando miniaturas da timeline…' : 'Clipe principal'}
              </div>
            )}
          </div>

          {/* Trimmed-out dim masks */}
          <div
            className="absolute inset-y-0 left-0 bg-[#08090B]/70 pointer-events-none"
            style={{ width: pct(safeTrimStart) }}
          />
          <div
            className="absolute inset-y-0 right-0 bg-[#08090B]/70 pointer-events-none"
            style={{ width: `calc(100% - ${pct(safeTrimEnd)})` }}
          />

          {/* Active trim window border */}
          <div
            className="absolute inset-y-0 border-y-2 border-[#F0F1F3]/90 pointer-events-none"
            style={{
              left: pct(safeTrimStart),
              width: `calc(${pct(safeTrimEnd)} - ${pct(safeTrimStart)})`,
            }}
          />

          {/* Start Trim Handle */}
          <div
            role="slider"
            aria-label="Início do corte"
            aria-valuemin={0}
            aria-valuemax={safeDuration}
            aria-valuenow={safeTrimStart}
            tabIndex={0}
            onPointerDown={(e) => handlePointerDown(e, 'start')}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{ left: pct(safeTrimStart) }}
            className="absolute inset-y-0 w-3.5 -translate-x-1/2 bg-[#F0F1F3] rounded-l-md flex items-center justify-center cursor-ew-resize z-20 shadow-md"
          >
            <div className="w-0.5 h-5 rounded-full bg-[#08090B]/60" />
          </div>

          {/* End Trim Handle */}
          <div
            role="slider"
            aria-label="Fim do corte"
            aria-valuemin={0}
            aria-valuemax={safeDuration}
            aria-valuenow={safeTrimEnd}
            tabIndex={0}
            onPointerDown={(e) => handlePointerDown(e, 'end')}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{ left: pct(safeTrimEnd) }}
            className="absolute inset-y-0 w-3.5 -translate-x-1/2 bg-[#F0F1F3] rounded-r-md flex items-center justify-center cursor-ew-resize z-20 shadow-md"
          >
            <div className="w-0.5 h-5 rounded-full bg-[#08090B]/60" />
          </div>

          {/* Playhead Cursor */}
          <div
            style={{ left: pct(currentTime) }}
            className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)] pointer-events-none z-30"
          >
            <div className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white" />
          </div>
        </div>
      </div>

      {/* Numeric trim summary for narrow mobile */}
      <div className="flex sm:hidden items-center justify-between text-[11px] font-mono tabular-nums text-[#858B94]">
        <span>Início {formatDurationPrecise(safeTrimStart)}</span>
        <span>Duração {formatDurationPrecise(trimmedLength)}</span>
        <span>Fim {formatDurationPrecise(safeTrimEnd)}</span>
      </div>
    </div>
  );
}
