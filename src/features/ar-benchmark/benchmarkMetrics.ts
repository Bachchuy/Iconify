/**
 * Scientifically rigorous benchmark statistics & telemetry structures.
 * Separates Camera FPS, Tracking FPS, Render FPS, Inference Latency, Render Submit Time,
 * GPU Completion Time, End-to-End Latency, JS Heap, and Estimated WebGL Texture Memory.
 * Never fabricates values — unavailable metrics stay `null`.
 */

export interface PercentileStats {
  count: number;
  median: number | null;
  p95: number | null;
  p99: number | null;
  worst: number | null;
  mean: number | null;
}

export class MetricSeries {
  private readonly maxSamples: number;
  private readonly samples: number[] = [];

  constructor(maxSamples = 600) {
    this.maxSamples = Math.max(10, maxSamples);
  }

  push(value: number): void {
    if (!Number.isFinite(value) || value < 0) return;
    if (this.samples.length >= this.maxSamples) {
      this.samples.shift();
    }
    this.samples.push(value);
  }

  clear(): void {
    this.samples.length = 0;
  }

  getRawSamples(): number[] {
    return this.samples.slice();
  }

  summarize(): PercentileStats {
    const n = this.samples.length;
    if (n === 0) {
      return { count: 0, median: null, p95: null, p99: null, worst: null, mean: null };
    }
    const sorted = this.samples.slice().sort((a, b) => a - b);
    const mid = Math.floor(n / 2);
    const median = n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
    const p95Idx = Math.min(n - 1, Math.ceil(n * 0.95) - 1);
    const p99Idx = Math.min(n - 1, Math.ceil(n * 0.99) - 1);
    const p95 = sorted[p95Idx];
    const p99 = sorted[p99Idx];
    const worst = sorted[n - 1];
    const mean = sorted.reduce((acc, v) => acc + v, 0) / n;

    return {
      count: n,
      median: Number(median.toFixed(2)),
      p95: Number(p95.toFixed(2)),
      p99: Number(p99.toFixed(2)),
      worst: Number(worst.toFixed(2)),
      mean: Number(mean.toFixed(2)),
    };
  }
}

/** Sliding-window rate counter (events per second over a configurable window). */
export class RateCounter {
  private readonly windowMs: number;
  private readonly timestamps: number[] = [];

  constructor(windowMs = 1000) {
    this.windowMs = Math.max(250, windowMs);
  }

  mark(nowMs: number): void {
    this.timestamps.push(nowMs);
    this.prune(nowMs);
  }

  getRate(nowMs: number): number {
    this.prune(nowMs);
    if (this.timestamps.length < 2) return 0;
    const spanMs = Math.max(1, nowMs - this.timestamps[0]);
    // Use full window once filled, otherwise elapsed span since first mark
    const denomMs = Math.max(spanMs, Math.min(this.windowMs, spanMs));
    return Number((((this.timestamps.length - 1) * 1000) / denomMs).toFixed(1));
  }

  clear(): void {
    this.timestamps.length = 0;
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    while (this.timestamps.length > 0 && this.timestamps[0] < cutoff) {
      this.timestamps.shift();
    }
  }
}

export interface CompositingIdentityAuditResult {
  passed: boolean;
  /** Mean absolute RGB difference per channel in [0..255] between raw source & no-filter WebGL output */
  meanAbsRgbDiff: number;
  /** Worst single-pixel channel delta in [0..255] */
  maxChannelDiff: number;
  /** Minimum alpha across all pixels (must be 255 — zero global alpha leakage) */
  minAlpha: number;
  /** Mean absolute RGB difference in unmodified skin/forehead pixels when beard effect is active */
  unmodifiedSkinDiffWithBeard: number;
  /** Mean absolute RGB difference inside lip vermilion region when beard effect is active */
  lipRegionDiffWithBeard: number;
  samplePixelCount: number;
  notes: string;
}

export interface RuntimeEnvironmentReport {
  webglRenderer: string;
  webgl2Supported: boolean;
  isSoftwareWebGL: boolean;
  environmentClass: 'software_swiftshader' | 'hardware_accelerated';
  timerQuerySupported: boolean;
  requestVideoFrameCallbackSupported: boolean;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  userAgent: string;
}

export interface MemoryBreakdown {
  /** Chromium performance.memory.usedJSHeapSize ONLY (excludes WASM linear memory & GPU VRAM) */
  jsHeapUsedMb: number | null;
  jsHeapTotalMb: number | null;
  /** Estimated bytes of WebGL textures allocated by FacialHairRenderer (RGBA8 canvases + camera texture) */
  estimatedRendererTextureMb: number;
  wasmAndGpuNote: string;
}

export interface FullBenchmarkSnapshot {
  capturedAtIso: string;
  environment: RuntimeEnvironmentReport;
  inputDescription: string;
  schedulerConfig: {
    delegate: 'GPU' | 'CPU';
    inferenceMaxDim: number;
    adaptiveStride: boolean;
    temporalInterpolation: boolean;
    conservativePrediction: boolean;
  };
  initTimeMs: number | null;
  fps: {
    cameraFps: number | null;
    trackingFps: number | null;
    renderFps: number | null;
  };
  latenciesMs: {
    inference: PercentileStats;
    renderSubmit: PercentileStats;
    gpuCompletion: PercentileStats;
    endToEnd: PercentileStats;
  };
  /** Coordinate transform round-trip consistency ONLY (not independent anatomical accuracy) */
  transformConsistencyRmsPx: number | null;
  trackingJitterPx: number | null;
  memory: MemoryBreakdown;
  compositingAudit: CompositingIdentityAuditResult | null;
}

/**
 * Computes pixel-level RGB & alpha delta between two equal-sized RGBA buffers.
 * Pure function so it can be unit-tested cleanly in Node.
 */
export function computeRgbaImageDelta(
  sourceRgba: Uint8ClampedArray | Uint8Array,
  renderedRgba: Uint8ClampedArray | Uint8Array,
  maskPredicate?: (pixelIndex: number) => boolean
): {
  meanAbsRgbDiff: number;
  maxChannelDiff: number;
  minAlpha: number;
  pixelCount: number;
} {
  const totalPixels = Math.min(
    Math.floor(sourceRgba.length / 4),
    Math.floor(renderedRgba.length / 4)
  );
  if (totalPixels <= 0) {
    return { meanAbsRgbDiff: 0, maxChannelDiff: 0, minAlpha: 0, pixelCount: 0 };
  }

  let sumAbs = 0;
  let maxDiff = 0;
  let minAlpha = 255;
  let count = 0;

  for (let p = 0; p < totalPixels; p++) {
    if (maskPredicate && !maskPredicate(p)) continue;
    const o = p * 4;
    const dr = Math.abs(renderedRgba[o] - sourceRgba[o]);
    const dg = Math.abs(renderedRgba[o + 1] - sourceRgba[o + 1]);
    const db = Math.abs(renderedRgba[o + 2] - sourceRgba[o + 2]);
    const a = renderedRgba[o + 3];
    if (a < minAlpha) minAlpha = a;
    const localMax = Math.max(dr, dg, db);
    if (localMax > maxDiff) maxDiff = localMax;
    sumAbs += (dr + dg + db) / 3;
    count++;
  }

  return {
    meanAbsRgbDiff: count > 0 ? Number((sumAbs / count).toFixed(3)) : 0,
    maxChannelDiff: maxDiff,
    minAlpha: count > 0 ? minAlpha : 0,
    pixelCount: count,
  };
}

export interface LongTaskSummary {
  supported: boolean;
  count: number;
  totalBlockingMs: number;
  maxTaskMs: number;
}

/**
 * Measures real browser main-thread long tasks (>50ms) via PerformanceObserver('longtask').
 * Gracefully reports supported: false if the browser does not expose Long Tasks API.
 */
export class LongTaskMonitor {
  private observer: PerformanceObserver | null = null;
  private supported = false;
  private count = 0;
  private totalBlockingMs = 0;
  private maxTaskMs = 0;

  start(): void {
    this.reset();
    if (
      typeof PerformanceObserver === 'undefined' ||
      !Array.isArray(PerformanceObserver.supportedEntryTypes) ||
      !PerformanceObserver.supportedEntryTypes.includes('longtask')
    ) {
      this.supported = false;
      return;
    }
    try {
      this.supported = true;
      this.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          this.count++;
          this.totalBlockingMs += Math.max(0, entry.duration - 50);
          if (entry.duration > this.maxTaskMs) {
            this.maxTaskMs = entry.duration;
          }
        }
      });
      this.observer.observe({ entryTypes: ['longtask'] });
    } catch {
      this.supported = false;
    }
  }

  reset(): void {
    this.count = 0;
    this.totalBlockingMs = 0;
    this.maxTaskMs = 0;
  }

  snapshot(): LongTaskSummary {
    return {
      supported: this.supported,
      count: this.count,
      totalBlockingMs: Number(this.totalBlockingMs.toFixed(1)),
      maxTaskMs: Number(this.maxTaskMs.toFixed(1)),
    };
  }

  stop(): void {
    try {
      this.observer?.disconnect();
    } catch {
      // ignore
    }
    this.observer = null;
  }
}

export interface SustainedBenchmarkRepeat {
  repeatIndex: number;
  framesMeasured: number;
  /** Number of completed face tracking inferences during this repeat */
  inferencesCompleted: number;
  durationMs: number;
  /** Render/compositor frames whose main-thread frame interval exceeded 33.33ms (camera/display frame drops) */
  cameraFrameDrops: number;
  /** Tracking inferences whose duration exceeded 33.33ms budget (separated from display drops!) */
  inferenceDeadlineMisses: number;
  /** Legacy alias kept equal to cameraFrameDrops for backwards compatibility */
  droppedFrames: number;
  /** Stale camera frames skipped by latest-frame-only non-overlapping worker scheduler */
  staleFramesSkipped: number;
  inferenceMs: PercentileStats;
  renderSubmitMs: PercentileStats;
  motionToEffectMs: PercentileStats;
  longTasks: LongTaskSummary;
  /** Actual tracking landmark update rate (Hz = inferencesCompleted / durationSec) */
  trackingUpdateHz: number;
  /** Actual main-thread render compositor rate (FPS = framesMeasured / durationSec) */
  renderFps: number;
  effectiveFps: number;
  faceDetectPct: number;
}

export interface SustainedBenchmarkConfigRow {
  delegateRequested: 'GPU' | 'CPU';
  delegateActual: 'GPU' | 'CPU';
  inferenceThread: 'worker' | 'main-thread';
  workerType: 'classic' | 'none';
  workerFallbackReason: string | null;
  inputDimensions: string;
  environmentClass: 'software_swiftshader' | 'hardware_accelerated';
  repeats: SustainedBenchmarkRepeat[];
  totalSamples: number;
  totalInferences: number;
  aggregatedInferenceMs: PercentileStats;
  aggregatedRenderSubmitMs: PercentileStats;
  aggregatedMotionToEffectMs: PercentileStats;
  totalCameraFrameDrops: number;
  totalInferenceDeadlineMisses: number;
  totalDroppedFrames: number;
  totalStaleFramesSkipped: number;
  totalLongTasks: number;
  maxLongTaskMs: number;
  medianTrackingUpdateHz: number;
  medianRenderFps: number;
  medianEffectiveFps: number;
  hardwareAcceptanceClaimed: false | boolean;
  notes: string;
}

export interface ScreenSpaceFacialHairAuditResult {
  scenarioId: string;
  scenarioLabel: string;
  mirrored: boolean;
  rollDeg: number;
  canvasSize: string;
  faceDetected: boolean;
  /** Number of screen-space pixels inside outer lip vermilion altered by > threshold vs no-filter frame */
  lipScreenSpaceAlteredPixels: number;
  lipScreenSpaceTotalPixels: number;
  lipScreenSpaceOverlapPct: number;
  lipMeanRgbDiff: number;
  /** Number of screen-space pixels inside inner mouth/teeth altered by > threshold */
  mouthInteriorAlteredPixels: number;
  mouthInteriorTotalPixels: number;
  mouthInteriorOverlapPct: number;
  /** Forehead unmodified skin mean RGB diff (must be ~0) */
  foreheadSkinRgbDiff: number;
  /** Active beard chin/jaw region mean RGB delta (proves beard actually rendered!) */
  beardZoneRgbDelta: number;
  /** Standard deviation of luminance inside beard zone (proves strand texture variation, not flat matte) */
  beardStrandTextureStdDev: number;
  passed: boolean;
  notes: string;
}

export interface RuntimeRegressionCheck {
  id: string;
  name: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

export interface RuntimeRegressionReport {
  executedAtIso: string;
  scope: 'end_to_end_browser_runtime';
  environmentClass: 'software_swiftshader' | 'hardware_accelerated';
  passedAll: boolean;
  checks: RuntimeRegressionCheck[];
}

