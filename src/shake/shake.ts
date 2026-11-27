export interface ShakeSource {
  subscribe(onShake: () => void): () => void;
}

export interface ShakeDetectorOptions {
  thresholdG?: number;
  requiredPeaks?: number;
  windowMs?: number;
  cooldownMs?: number;
  minPeakGapMs?: number;
  clock?: () => number;
}

export class ShakeDetector {
  private peaks: number[] = [];
  private lastShake = -Infinity;
  private readonly thresholdG: number;
  private readonly requiredPeaks: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly minPeakGapMs: number;
  private readonly clock: () => number;

  constructor(
    private readonly onShake: () => void,
    options: ShakeDetectorOptions = {},
  ) {
    this.thresholdG = options.thresholdG ?? 2.3;
    this.requiredPeaks = options.requiredPeaks ?? 2;
    this.windowMs = options.windowMs ?? 700;
    this.cooldownMs = options.cooldownMs ?? 2000;
    this.minPeakGapMs = options.minPeakGapMs ?? 120;
    this.clock = options.clock ?? Date.now;
  }

  handle(x: number, y: number, z: number): void {
    const g = Math.sqrt(x * x + y * y + z * z);
    if (!Number.isFinite(g) || g < this.thresholdG) return;
    const now = this.clock();
    if (now - this.lastShake < this.cooldownMs) return;
    this.peaks = this.peaks.filter((t) => now - t <= this.windowMs);
    const last = this.peaks[this.peaks.length - 1];
    if (last !== undefined && now - last < this.minPeakGapMs) return;
    this.peaks.push(now);
    if (this.peaks.length >= this.requiredPeaks) {
      this.peaks = [];
      this.lastShake = now;
      this.onShake();
    }
  }
}

export interface AccelerometerLike {
  setUpdateInterval?(ms: number): void;
  addListener(listener: (data: { x: number; y: number; z: number }) => void): { remove(): void };
}

export function accelerometerShake(accelerometer: AccelerometerLike, options: ShakeDetectorOptions & { intervalMs?: number } = {}): ShakeSource {
  return {
    subscribe(onShake) {
      const detector = new ShakeDetector(onShake, options);
      try {
        accelerometer.setUpdateInterval?.(options.intervalMs ?? 60);
        const sub = accelerometer.addListener((d) => detector.handle(d.x, d.y, d.z));
        return () => sub.remove();
      } catch {
        return () => undefined;
      }
    },
  };
}

export interface RNShakeLike {
  addListener(listener: () => void): { remove(): void } | (() => void) | undefined;
  removeAllListeners?(): void;
}

export function reactNativeShake(module: RNShakeLike | { default: RNShakeLike }): ShakeSource {
  const shake = ('default' in module && module.default ? module.default : module) as RNShakeLike;
  return {
    subscribe(onShake) {
      try {
        const sub = shake.addListener(onShake);
        return () => {
          if (typeof sub === 'function') sub();
          else if (sub && typeof sub.remove === 'function') sub.remove();
          else shake.removeAllListeners?.();
        };
      } catch {
        return () => undefined;
      }
    },
  };
}
