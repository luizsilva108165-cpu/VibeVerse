/**
 * Adaptive One Euro Filter (Casiez, Roussel & Vogel, CHI 2012)
 * Low cutoff when stationary eliminates landmark jitter;
 * higher dynamic cutoff when moving quickly eliminates tracking lag.
 */
class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  public filter(value: number, alpha: number): number {
    if (this.s === null) {
      this.s = value;
    } else {
      this.s = alpha * value + (1 - alpha) * this.s;
    }
    this.y = value;
    return this.s;
  }

  public hasLastRawValue(): boolean {
    return this.y !== null;
  }

  public lastRawValue(): number {
    return this.y ?? 0;
  }

  public reset(): void {
    this.y = null;
    this.s = null;
  }
}

export interface OneEuroFilterParams {
  minCutoff?: number;
  beta?: number;
  dCutoff?: number;
}

export class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private x = new LowPassFilter();
  private dx = new LowPassFilter();
  private lastTimestampSec: number | null = null;

  constructor(params: OneEuroFilterParams = {}) {
    this.minCutoff = params.minCutoff ?? 1.2;
    this.beta = params.beta ?? 0.04;
    this.dCutoff = params.dCutoff ?? 1.0;
  }

  private static alpha(cutoff: number, dtSec: number): number {
    const tau = 1 / (2 * Math.PI * Math.max(0.001, cutoff));
    return 1 / (1 + tau / Math.max(0.0001, dtSec));
  }

  public filter(value: number, timestampSec: number): number {
    if (this.lastTimestampSec === null) {
      this.lastTimestampSec = timestampSec;
      this.dx.filter(0, 1);
      return this.x.filter(value, 1);
    }

    const dt = Math.max(1 / 240, Math.min(0.25, timestampSec - this.lastTimestampSec));
    this.lastTimestampSec = timestampSec;

    const dValue = this.x.hasLastRawValue() ? (value - this.x.lastRawValue()) / dt : 0;
    const edValue = this.dx.filter(dValue, OneEuroFilter.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edValue);
    return this.x.filter(value, OneEuroFilter.alpha(cutoff, dt));
  }

  public reset(): void {
    this.x.reset();
    this.dx.reset();
    this.lastTimestampSec = null;
  }
}

export class OneEuroFilter3D {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;
  private fz: OneEuroFilter;

  constructor(params: OneEuroFilterParams = {}) {
    this.fx = new OneEuroFilter(params);
    this.fy = new OneEuroFilter(params);
    this.fz = new OneEuroFilter(params);
  }

  public filter(
    x: number,
    y: number,
    z: number,
    timestampSec: number
  ): { x: number; y: number; z: number } {
    return {
      x: this.fx.filter(x, timestampSec),
      y: this.fy.filter(y, timestampSec),
      z: this.fz.filter(z, timestampSec),
    };
  }

  public reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }
}
