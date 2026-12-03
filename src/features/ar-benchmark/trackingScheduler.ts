import type { NormalizedLandmark } from '../face-tracking/facePoseMath';

export type InferenceResolutionPreset = 256 | 320 | 480 | 0; // 0 = native camera resolution

export interface TrackingSchedulerConfig {
  /** Maximum longest-edge dimension passed into MediaPipe (0 = native). Reusable buffer, zero GC. */
  inferenceMaxDim: InferenceResolutionPreset;
  /** Dynamically adjust inference stride (1..3) when rolling inference time exceeds frame budget */
  adaptiveStride: boolean;
  /** Target render interval in ms (16.67 for 60Hz) */
  targetRenderMs: number;
  /** Interpolate smoothly between last two landmark observations across render frames */
  temporalInterpolation: boolean;
  /** Conservative short-term linear prediction clamped strictly to avoid overshoot/deformation */
  conservativePrediction: boolean;
  /** Maximum forward extrapolation lead in milliseconds (strictly capped <= 22ms) */
  maxPredictionLeadMs: number;
  /** Maximum normalized coordinate displacement allowed from prediction per vertex */
  maxPredictionDeltaNorm: number;
}

export const DEFAULT_TRACKING_SCHEDULER_CONFIG: TrackingSchedulerConfig = {
  inferenceMaxDim: 320,
  adaptiveStride: true,
  targetRenderMs: 16.67,
  temporalInterpolation: true,
  conservativePrediction: false, // conservative off by default until validated on live camera
  maxPredictionLeadMs: 18,
  maxPredictionDeltaNorm: 0.006,
};

/**
 * Computes scaled scratch-canvas dimensions preserving exact aspect ratio.
 */
export function computeInferenceInputSize(
  srcW: number,
  srcH: number,
  maxDim: InferenceResolutionPreset
): { width: number; height: number } {
  const safeW = Math.max(16, Math.round(srcW));
  const safeH = Math.max(16, Math.round(srcH));
  if (!maxDim || Math.max(safeW, safeH) <= maxDim) {
    return { width: safeW, height: safeH };
  }
  const scale = maxDim / Math.max(safeW, safeH);
  return {
    width: Math.max(32, Math.round((safeW * scale) / 2) * 2),
    height: Math.max(32, Math.round((safeH * scale) / 2) * 2),
  };
}

/**
 * Pure adaptive inference stride calculator.
 * Prevents main-thread starvation on laptops with integrated graphics or CPU-bound inference
 * by skipping redundant synchronous tracking calls when inference > render budget.
 */
export function computeAdaptiveStride(
  rollingInferenceMs: number,
  targetRenderMs = 16.67,
  adaptiveEnabled = true
): number {
  if (!adaptiveEnabled || !Number.isFinite(rollingInferenceMs) || rollingInferenceMs <= 0) {
    return 1;
  }
  if (rollingInferenceMs <= targetRenderMs * 0.85) return 1; // <= 14ms: track every frame (60Hz)
  if (rollingInferenceMs <= targetRenderMs * 2.1) return 2; // 14..35ms: track every 2nd frame (30Hz)
  if (rollingInferenceMs <= targetRenderMs * 4.5) return 3; // 35..75ms: track every 3rd frame (20Hz)
  return 4; // >75ms (CPU fallback): track every 4th render frame so UI stays responsive
}

/**
 * Non-overlapping, latest-frame-only inference gate + reusable downscaled buffer +
 * zero-allocation 468-vertex temporal interpolator with strictly bounded conservative prediction.
 */
export class LandmarkTemporalTracker {
  private readonly vertexCount: number;
  private readonly prevBuf: Float32Array;
  private readonly currBuf: Float32Array;
  private readonly outBuf: Float32Array;
  private readonly velBuf: Float32Array;

  private hasPrev = false;
  private hasCurr = false;
  private prevTimestampMs = 0;
  private currTimestampMs = 0;
  private consecutiveMisses = 0;

  // Non-overlapping scheduling state
  private inFlight = false;
  private droppedStaleFrames = 0;
  private framesSinceLastInference = 0;
  private currentStride = 1;
  private smoothedInferenceMs = 0;

  // Reusable downscale scratch canvas (allocated lazily in browser only)
  private scratchCanvas: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;

  constructor(vertexCount = 468) {
    this.vertexCount = vertexCount;
    this.prevBuf = new Float32Array(vertexCount * 3);
    this.currBuf = new Float32Array(vertexCount * 3);
    this.outBuf = new Float32Array(vertexCount * 3);
    this.velBuf = new Float32Array(vertexCount * 3);
  }

  reset(): void {
    this.hasPrev = false;
    this.hasCurr = false;
    this.prevTimestampMs = 0;
    this.currTimestampMs = 0;
    this.consecutiveMisses = 0;
    this.inFlight = false;
    this.droppedStaleFrames = 0;
    this.framesSinceLastInference = 0;
    this.currentStride = 1;
    this.smoothedInferenceMs = 0;
    this.velBuf.fill(0);
  }

  /**
   * Decides whether a new inference should run on this render frame.
   * Strictly prevents overlapping requests and respects adaptive stride.
   */
  shouldRunInference(config: TrackingSchedulerConfig, hasNewCameraFrame: boolean): boolean {
    if (!hasNewCameraFrame) return false;
    if (this.inFlight) {
      this.droppedStaleFrames++;
      return false;
    }
    this.framesSinceLastInference++;
    this.currentStride = computeAdaptiveStride(
      this.smoothedInferenceMs,
      config.targetRenderMs,
      config.adaptiveStride
    );
    if (!this.hasCurr || this.framesSinceLastInference >= this.currentStride) {
      this.framesSinceLastInference = 0;
      return true;
    }
    return false;
  }

  markInferenceStart(): void {
    this.inFlight = true;
  }

  markInferenceEnd(durationMs: number): void {
    this.inFlight = false;
    if (Number.isFinite(durationMs) && durationMs >= 0) {
      this.smoothedInferenceMs =
        this.smoothedInferenceMs === 0
          ? durationMs
          : this.smoothedInferenceMs * 0.75 + durationMs * 0.25;
    }
  }

  getSchedulerDiagnostics(): {
    currentStride: number;
    droppedStaleFrames: number;
    smoothedInferenceMs: number;
    hasTrackingLock: boolean;
    consecutiveMisses: number;
  } {
    return {
      currentStride: this.currentStride,
      droppedStaleFrames: this.droppedStaleFrames,
      smoothedInferenceMs: Number(this.smoothedInferenceMs.toFixed(2)),
      hasTrackingLock: this.hasCurr && this.consecutiveMisses < 6,
      consecutiveMisses: this.consecutiveMisses,
    };
  }

  /**
   * Prepares a reusable downscaled canvas for MediaPipe inference so large 720p/1080p
   * webcam frames don't pay unnecessary CPU upload costs.
   */
  prepareInferenceSurface(
    source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
    srcW: number,
    srcH: number,
    maxDim: InferenceResolutionPreset
  ): HTMLVideoElement | HTMLCanvasElement | HTMLImageElement {
    const target = computeInferenceInputSize(srcW, srcH, maxDim);
    if (target.width === srcW && target.height === srcH) {
      return source;
    }
    if (typeof document === 'undefined') return source;

    if (!this.scratchCanvas) {
      this.scratchCanvas = document.createElement('canvas');
      this.scratchCtx = this.scratchCanvas.getContext('2d', { willReadFrequently: false });
    }
    if (this.scratchCanvas.width !== target.width || this.scratchCanvas.height !== target.height) {
      this.scratchCanvas.width = target.width;
      this.scratchCanvas.height = target.height;
    }
    if (this.scratchCtx) {
      this.scratchCtx.drawImage(source, 0, 0, target.width, target.height);
      return this.scratchCanvas;
    }
    return source;
  }

  /**
   * Ingests a fresh 468-landmark observation (or null on tracking loss) into reusable buffers.
   */
  pushObservation(landmarks: NormalizedLandmark[] | null, timestampMs: number): void {
    if (!landmarks || landmarks.length < this.vertexCount) {
      this.consecutiveMisses++;
      // Decay velocity immediately on tracking loss so prediction never drifts away
      this.velBuf.fill(0);
      if (this.consecutiveMisses >= 6) {
        this.hasPrev = false;
        this.hasCurr = false;
      }
      return;
    }

    this.consecutiveMisses = 0;

    if (this.hasCurr) {
      this.prevBuf.set(this.currBuf);
      this.prevTimestampMs = this.currTimestampMs;
      this.hasPrev = true;
    }

    for (let i = 0; i < this.vertexCount; i++) {
      const lm = landmarks[i];
      this.currBuf[i * 3] = lm.x;
      this.currBuf[i * 3 + 1] = lm.y;
      this.currBuf[i * 3 + 2] = lm.z ?? 0;
    }
    this.currTimestampMs = timestampMs;
    this.hasCurr = true;

    // Update damped per-vertex velocity (units/ms)
    if (this.hasPrev) {
      const dtMs = this.currTimestampMs - this.prevTimestampMs;
      if (dtMs > 4 && dtMs < 250) {
        const invDt = 1 / dtMs;
        for (let i = 0; i < this.vertexCount * 3; i++) {
          const rawV = (this.currBuf[i] - this.prevBuf[i]) * invDt;
          const prevV = this.velBuf[i];
          // If velocity reverses sign (jitter), damp aggressively to zero to prevent oscillation
          this.velBuf[i] =
            rawV * prevV < 0 ? rawV * 0.25 : prevV * 0.45 + rawV * 0.55;
        }
      } else {
        this.velBuf.fill(0);
      }
    }
  }

  /**
   * Returns a reusable Float32Array(vertexCount * 3) containing temporally smoothed /
   * conservatively predicted normalized landmarks for the current render timestamp.
   * Returns null if tracking lock is lost.
   */
  sampleForRender(nowMs: number, config: TrackingSchedulerConfig): Float32Array | null {
    if (!this.hasCurr || this.consecutiveMisses >= 6) {
      return null;
    }

    if (!this.hasPrev || (!config.temporalInterpolation && !config.conservativePrediction)) {
      this.outBuf.set(this.currBuf);
      return this.outBuf;
    }

    const obsDt = Math.max(8, this.currTimestampMs - this.prevTimestampMs);
    const elapsedSinceCurr = Math.max(0, nowMs - this.currTimestampMs);

    // 1. Temporal smoothing blend toward latest observation (smooths out 20-30Hz updates at 60Hz)
    const interpAlpha = config.temporalInterpolation
      ? Math.max(0.35, Math.min(1, 0.55 + (elapsedSinceCurr / obsDt) * 0.45))
      : 1;

    // 2. Optional strictly-clamped conservative prediction (max <= 22ms, max delta <= 0.008)
    const leadMs = config.conservativePrediction
      ? Math.min(Math.min(22, config.maxPredictionLeadMs), elapsedSinceCurr)
      : 0;
    const maxDelta = Math.min(0.008, Math.max(0.001, config.maxPredictionDeltaNorm));

    for (let i = 0; i < this.vertexCount * 3; i++) {
      const base = this.prevBuf[i] + (this.currBuf[i] - this.prevBuf[i]) * interpAlpha;
      if (leadMs > 0) {
        const predDelta = Math.max(-maxDelta, Math.min(maxDelta, this.velBuf[i] * leadMs));
        this.outBuf[i] = base + predDelta;
      } else {
        this.outBuf[i] = base;
      }
    }

    return this.outBuf;
  }
}
