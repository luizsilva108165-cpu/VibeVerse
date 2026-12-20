import type { CameraSimulation } from '../types';

export type CameraSoundKind =
  | 'shutter-digital'
  | 'shutter-mechanical'
  | 'shutter-instant'
  | 'shutter-cinema'
  | 'record-start'
  | 'record-stop'
  | 'timer-tick'
  | 'timer-final';

type RingerMode = 'normal' | 'vibrate' | 'silent';

interface NativeRingerPlugin {
  getRingerMode?: () => Promise<{ ringerMode?: string }>;
}

function getNativeRingerPlugin(): NativeRingerPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { VibeVerseDevice?: NativeRingerPlugin } };
  }).Capacitor;
  return cap?.Plugins?.VibeVerseDevice ?? null;
}

/**
 * Original pre-rendered Web Audio sound manager modeled after realistic native
 * smartphone camera acoustics (short, crisp, subtle, zero clipping).
 * Never extracts or redistributes proprietary Apple/Samsung recordings.
 */
class CameraSoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<CameraSoundKind, AudioBuffer>();
  private enabled = true;
  private volume = 0.72; // 0..1
  private ringerMode: RingerMode = 'normal';
  private lastRingerCheckTs = 0;
  private lastPlayedAt = new Map<string, number>();
  private isPreloaded = false;

  public configure(opts: { enabled?: boolean; volume?: number }): void {
    if (typeof opts.enabled === 'boolean') this.enabled = opts.enabled;
    if (typeof opts.volume === 'number' && Number.isFinite(opts.volume)) {
      this.volume = Math.max(0, Math.min(1, opts.volume));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
      }
    }
  }

  public getEnabled(): boolean {
    return this.enabled;
  }

  public getVolume(): number {
    return this.volume;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(this.volume, ctx.currentTime);
      gain.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = gain;
      return ctx;
    } catch {
      return null;
    }
  }

  public async refreshRingerMode(force = false): Promise<RingerMode> {
    const now = Date.now();
    if (!force && now - this.lastRingerCheckTs < 2500) {
      return this.ringerMode;
    }
    this.lastRingerCheckTs = now;
    const plugin = getNativeRingerPlugin();
    if (plugin?.getRingerMode) {
      try {
        const res = await plugin.getRingerMode();
        if (res.ringerMode === 'silent' || res.ringerMode === 'vibrate' || res.ringerMode === 'normal') {
          this.ringerMode = res.ringerMode;
        }
      } catch {
        // Keep last known mode safely
      }
    }
    return this.ringerMode;
  }

  private createBuffer(ctx: AudioContext, durationSec: number, render: (t: number, sr: number) => number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * durationSec));
    const buffer = ctx.createBuffer(1, len, sr);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const sample = render(i / sr, sr);
      // Soft limiter to guarantee zero clipping/distortion
      data[i] = Math.tanh(sample * 1.15) * 0.92;
    }
    return buffer;
  }

  private buildAllBuffers(ctx: AudioContext): void {
    if (this.isPreloaded && this.buffers.size > 0) return;

    // Deterministic micro-noise helper for crisp acoustic shutter blade texture
    const noise = (seed: number) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
      return (x - Math.floor(x)) * 2 - 1;
    };

    // 1. Digital smartphone shutter (crisp dual micro-transient, ~70ms)
    this.buffers.set(
      'shutter-digital',
      this.createBuffer(ctx, 0.085, (t, sr) => {
        const env1 = Math.exp(-t * 155) * (t < 0.002 ? t / 0.002 : 1);
        const snap1 = noise(t * sr) * env1 * 0.34;
        const body1 = Math.sin(2 * Math.PI * (1650 - t * 9000) * t) * Math.exp(-t * 140) * 0.22;

        const t2 = t - 0.028;
        let click2 = 0;
        if (t2 >= 0) {
          const env2 = Math.exp(-t2 * 130) * (t2 < 0.002 ? t2 / 0.002 : 1);
          click2 =
            noise(t2 * sr + 91) * env2 * 0.22 +
            Math.sin(2 * Math.PI * 1020 * t2) * Math.exp(-t2 * 120) * 0.14;
        }
        return snap1 + body1 + click2;
      })
    );

    // 2. Mechanical film shutter (~100ms, damped dual-curtain thump)
    this.buffers.set(
      'shutter-mechanical',
      this.createBuffer(ctx, 0.115, (t, sr) => {
        const c1 =
          noise(t * sr) * Math.exp(-t * 110) * 0.35 +
          Math.sin(2 * Math.PI * (420 - t * 1800) * t) * Math.exp(-t * 75) * 0.26;
        const t2 = t - 0.046;
        const c2 =
          t2 >= 0
            ? noise(t2 * sr + 43) * Math.exp(-t2 * 135) * 0.28 +
              Math.sin(2 * Math.PI * 260 * t2) * Math.exp(-t2 * 85) * 0.2
            : 0;
        return c1 + c2;
      })
    );

    // 3. Instant camera shutter (~140ms, soft snap + tiny dampened latch)
    this.buffers.set(
      'shutter-instant',
      this.createBuffer(ctx, 0.145, (t, sr) => {
        const snap =
          noise(t * sr) * Math.exp(-t * 95) * 0.3 +
          Math.sin(2 * Math.PI * 760 * t) * Math.exp(-t * 85) * 0.2;
        const t2 = t - 0.075;
        const latch =
          t2 >= 0
            ? Math.sin(2 * Math.PI * (190 + t2 * 900) * t2) * Math.exp(-t2 * 48) * 0.16
            : 0;
        return snap + latch;
      })
    );

    // 4. Cinema shutter (~75ms, warm muted click)
    this.buffers.set(
      'shutter-cinema',
      this.createBuffer(ctx, 0.08, (t, sr) => {
        return (
          noise(t * sr) * Math.exp(-t * 130) * 0.22 +
          Math.sin(2 * Math.PI * 360 * t) * Math.exp(-t * 90) * 0.24
        );
      })
    );

    // 5. Video record START confirmation (subtle crisp ascending dual-tone, ~115ms)
    this.buffers.set(
      'record-start',
      this.createBuffer(ctx, 0.13, (t) => {
        const fade = (u: number, d: number) =>
          u < 0 || u > d ? 0 : Math.min(1, u / 0.006) * Math.exp(-(u / d) * 4.2);
        const tone1 = Math.sin(2 * Math.PI * 880 * t) * fade(t, 0.055) * 0.22;
        const tone2 = Math.sin(2 * Math.PI * 1174.66 * (t - 0.048)) * fade(t - 0.048, 0.072) * 0.24;
        return tone1 + tone2;
      })
    );

    // 6. Video record STOP confirmation (subtle calm descending dual-tone, ~125ms)
    this.buffers.set(
      'record-stop',
      this.createBuffer(ctx, 0.14, (t) => {
        const fade = (u: number, d: number) =>
          u < 0 || u > d ? 0 : Math.min(1, u / 0.006) * Math.exp(-(u / d) * 4.0);
        const tone1 = Math.sin(2 * Math.PI * 1046.5 * t) * fade(t, 0.052) * 0.2;
        const tone2 = Math.sin(2 * Math.PI * 739.99 * (t - 0.05)) * fade(t - 0.05, 0.08) * 0.22;
        return tone1 + tone2;
      })
    );

    // 7. Timer countdown tick (soft gentle wood/sine pulse, ~45ms)
    this.buffers.set(
      'timer-tick',
      this.createBuffer(ctx, 0.05, (t) => {
        const env = Math.min(1, t / 0.004) * Math.exp(-t * 95);
        return Math.sin(2 * Math.PI * 980 * t) * env * 0.16;
      })
    );

    // 8. Timer final second tick (slightly brighter cue before shutter, ~65ms)
    this.buffers.set(
      'timer-final',
      this.createBuffer(ctx, 0.07, (t) => {
        const env = Math.min(1, t / 0.004) * Math.exp(-t * 72);
        return Math.sin(2 * Math.PI * 1318.5 * t) * env * 0.19;
      })
    );

    this.isPreloaded = true;
  }

  public preload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.buildAllBuffers(ctx);
    void this.refreshRingerMode(true);
  }

  private playBuffer(kind: CameraSoundKind, cooldownMs: number): boolean {
    if (!this.enabled || this.volume <= 0.001) return false;
    // Respect Android silent / vibrate modes strictly
    if (this.ringerMode === 'silent' || this.ringerMode === 'vibrate') return false;

    const nowMs = Date.now();
    const prev = this.lastPlayedAt.get(kind) ?? 0;
    if (nowMs - prev < cooldownMs) return false;
    this.lastPlayedAt.set(kind, nowMs);

    // Non-blocking refresh for next trigger
    void this.refreshRingerMode(false);

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;
    this.buildAllBuffers(ctx);

    const buffer = this.buffers.get(kind);
    if (!buffer) return false;

    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.masterGain);
      source.start(ctx.currentTime);
      return true;
    } catch {
      return false;
    }
  }

  public playShutter(profile: CameraSimulation['shutterProfile'] = 'digital'): boolean {
    const map: Record<CameraSimulation['shutterProfile'], CameraSoundKind> = {
      digital: 'shutter-digital',
      mechanical: 'shutter-mechanical',
      instant: 'shutter-instant',
      cinema: 'shutter-cinema',
    };
    return this.playBuffer(map[profile] || 'shutter-digital', 140);
  }

  public playRecordStart(): boolean {
    return this.playBuffer('record-start', 350);
  }

  public playRecordStop(): boolean {
    return this.playBuffer('record-stop', 350);
  }

  public playTimerTick(isFinalSecond = false): boolean {
    return this.playBuffer(isFinalSecond ? 'timer-final' : 'timer-tick', 250);
  }

  public dispose(): void {
    this.buffers.clear();
    this.isPreloaded = false;
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export const cameraSoundManager = new CameraSoundManager();
