import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import { isHarmlessTfliteStderr } from '../face-tracking/facePoseMath';

const SEGMENTER_PROXY_URL = '/api/mediapipe/selfie_multiclass_256x256.tflite';
const SEGMENTER_CDN_FALLBACK =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

// MediaPipe Selfie Multiclass confidence channels:
// 0 = background, 1 = hair, 2 = body-skin, 3 = face-skin, 4 = clothes, 5 = accessories
const IDX_HAIR = 1;
const IDX_FACE_SKIN = 3;

export interface TemporalMaskStats {
  width: number;
  height: number;
  hairCoveragePct: number;
  /** Mean frame-to-frame absolute mask change in [0..1] (measures temporal flicker/stability) */
  temporalDeltaMean: number;
  /** Fraction of pixels in soft boundary transition [0.08..0.92] */
  softEdgePct: number;
}

/**
 * Pure, zero-GC temporally stable soft hair mask processor.
 * Combines:
 * 1) Motion-adaptive exponential moving average (EMA) across frames so hair edges do not flicker
 *    while still tracking fast head turns without ghosting.
 * 2) Face-skin confidence subtraction so forehead/cheek skin pixels are never erroneously tinted.
 * 3) Lightweight 3x3 separable Gaussian edge softening for organic hairline alpha transitions.
 */
export class TemporalHairMaskFilter {
  private width = 0;
  private height = 0;
  private smoothedHair = new Float32Array(0);
  private tempBlur = new Float32Array(0);
  private finalMask = new Float32Array(0);
  private rgbaOut = new Uint8ClampedArray(0);
  private initialized = false;

  reset(): void {
    this.initialized = false;
    this.smoothedHair.fill(0);
    this.finalMask.fill(0);
  }

  /**
   * Processes raw float32 hair & optional face-skin confidence masks into a temporally stabilized,
   * soft-feathered RGBA texture buffer (R = stabilized soft hair alpha, G = face-skin guard, B = raw hair).
   */
  processConfidenceMasks(
    rawHair: Float32Array,
    rawFaceSkin: Float32Array | null,
    width: number,
    height: number,
    options?: {
      /** Base temporal persistence [0..0.9] when pixel is stable (higher = smoother) */
      temporalPersistence?: number;
      /** Soft feather passes (0 or 1) */
      softBlur?: boolean;
    }
  ): {
    rgba: Uint8ClampedArray;
    maskFloat: Float32Array;
    stats: TemporalMaskStats;
  } {
    const n = width * height;
    if (this.width !== width || this.height !== height || this.smoothedHair.length !== n) {
      this.width = width;
      this.height = height;
      this.smoothedHair = new Float32Array(n);
      this.tempBlur = new Float32Array(n);
      this.finalMask = new Float32Array(n);
      this.rgbaOut = new Uint8ClampedArray(n * 4);
      this.initialized = false;
    }

    const basePersistence = Math.max(0, Math.min(0.88, options?.temporalPersistence ?? 0.62));
    let deltaSum = 0;

    // 1. Skin subtraction + motion-adaptive temporal EMA
    for (let i = 0; i < n; i++) {
      const hRaw = Math.max(0, Math.min(1, rawHair[i] ?? 0));
      const skinConf = rawFaceSkin ? Math.max(0, Math.min(1, rawFaceSkin[i] ?? 0)) : 0;
      // Suppress hair confidence strongly wherever face-skin confidence dominates
      const skinProtected = Math.max(0, hRaw * (1 - Math.min(1, skinConf * 1.35)));
      // Smoothstep remap to eliminate low-level background noise (<0.12) while keeping soft edge ramp
      const clean =
        skinProtected <= 0.1
          ? 0
          : skinProtected >= 0.78
            ? 1
            : (skinProtected - 0.1) / (0.78 - 0.1);

      if (!this.initialized) {
        this.smoothedHair[i] = clean;
      } else {
        const prev = this.smoothedHair[i];
        const diff = Math.abs(clean - prev);
        deltaSum += diff;
        // Motion-adaptive persistence: large sudden movement (>0.35) reacts rapidly to avoid trailing ghosts;
        // small frame jitter (<0.12) stays heavily smoothed to kill segmentation flicker!
        const motionAdapt = Math.max(0, Math.min(1, (diff - 0.1) / 0.35));
        const persistence = basePersistence * (1 - motionAdapt * 0.78);
        this.smoothedHair[i] = prev * persistence + clean * (1 - persistence);
      }
    }
    this.initialized = true;

    // 2. Separable 3x3 [0.25, 0.5, 0.25] soft blur for organic anti-aliased hair silhouette
    if (options?.softBlur !== false && width >= 4 && height >= 4) {
      // Horizontal pass
      for (let y = 0; y < height; y++) {
        const row = y * width;
        this.tempBlur[row] = this.smoothedHair[row];
        this.tempBlur[row + width - 1] = this.smoothedHair[row + width - 1];
        for (let x = 1; x < width - 1; x++) {
          this.tempBlur[row + x] =
            this.smoothedHair[row + x - 1] * 0.25 +
            this.smoothedHair[row + x] * 0.5 +
            this.smoothedHair[row + x + 1] * 0.25;
        }
      }
      // Vertical pass
      for (let x = 0; x < width; x++) {
        this.finalMask[x] = this.tempBlur[x];
        this.finalMask[(height - 1) * width + x] = this.tempBlur[(height - 1) * width + x];
      }
      for (let y = 1; y < height - 1; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          this.finalMask[row + x] =
            this.tempBlur[row - width + x] * 0.25 +
            this.tempBlur[row + x] * 0.5 +
            this.tempBlur[row + width + x] * 0.25;
        }
      }
    } else {
      this.finalMask.set(this.smoothedHair);
    }

    // 3. Pack RGBA texture bytes + compute coverage & edge stats
    let hairPixels = 0;
    let softEdgePixels = 0;
    for (let i = 0; i < n; i++) {
      const m = Math.max(0, Math.min(1, this.finalMask[i]));
      const skin = rawFaceSkin ? Math.max(0, Math.min(1, rawFaceSkin[i] ?? 0)) : 0;
      const raw = Math.max(0, Math.min(1, rawHair[i] ?? 0));
      if (m > 0.25) hairPixels++;
      if (m >= 0.08 && m <= 0.92) softEdgePixels++;
      const o = i * 4;
      this.rgbaOut[o] = Math.round(m * 255);
      this.rgbaOut[o + 1] = Math.round(skin * 255);
      this.rgbaOut[o + 2] = Math.round(raw * 255);
      this.rgbaOut[o + 3] = 255;
    }

    return {
      rgba: this.rgbaOut,
      maskFloat: this.finalMask,
      stats: {
        width,
        height,
        hairCoveragePct: Number(((hairPixels / Math.max(1, n)) * 100).toFixed(2)),
        temporalDeltaMean: Number((deltaSum / Math.max(1, n)).toFixed(4)),
        softEdgePct: Number(((softEdgePixels / Math.max(1, n)) * 100).toFixed(2)),
      },
    };
  }
}

export interface HairSegmentationFrameResult {
  maskCanvas: HTMLCanvasElement;
  stats: TemporalMaskStats;
  inferenceMs: number;
  delegateUsed: 'GPU' | 'CPU';
}

/**
 * Reusable standalone hair segmentation engine backed by MediaPipe ImageSegmenter
 * (`selfie_multiclass_256x256.tflite`) with float32 confidence masks and temporal stabilization.
 */
export class HairSegmentationEngine {
  private segmenter: ImageSegmenter | null = null;
  private runningMode: 'IMAGE' | 'VIDEO' = 'IMAGE';
  private delegateUsed: 'GPU' | 'CPU' = 'CPU';
  private filter = new TemporalHairMaskFilter();
  private maskCanvas: HTMLCanvasElement | null = null;
  private maskCtx: CanvasRenderingContext2D | null = null;
  private maskImgData: ImageData | null = null;
  private lastResult: HairSegmentationFrameResult | null = null;
  private frameCounter = 0;
  private ready = false;

  isReady(): boolean {
    return this.ready && this.segmenter !== null;
  }

  getDelegate(): 'GPU' | 'CPU' {
    return this.delegateUsed;
  }

  async initialize(opts: { mode: 'IMAGE' | 'VIDEO'; preferCpuOnSoftwareGl?: boolean }): Promise<{
    ready: boolean;
    delegate: 'GPU' | 'CPU';
    initTimeMs: number;
    error?: string;
  }> {
    const t0 = performance.now();
    this.runningMode = opts.mode;

    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      const origErr = console.error.bind(console);
      console.error = (...args: unknown[]) => {
        if (isHarmlessTfliteStderr(args)) return;
        origErr(...args);
      };
    }

    try {
      const vision = await FilesetResolver.forVisionTasks('/mediapipe-wasm');
      const createWith = (modelAssetPath: string, delegate: 'GPU' | 'CPU') =>
        ImageSegmenter.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate },
          runningMode: opts.mode,
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });

      const order: Array<{ url: string; del: 'GPU' | 'CPU' }> = opts.preferCpuOnSoftwareGl
        ? [
            { url: SEGMENTER_PROXY_URL, del: 'CPU' },
            { url: SEGMENTER_CDN_FALLBACK, del: 'CPU' },
          ]
        : [
            { url: SEGMENTER_PROXY_URL, del: 'GPU' },
            { url: SEGMENTER_PROXY_URL, del: 'CPU' },
            { url: SEGMENTER_CDN_FALLBACK, del: 'GPU' },
            { url: SEGMENTER_CDN_FALLBACK, del: 'CPU' },
          ];

      for (const attempt of order) {
        try {
          this.segmenter = await createWith(attempt.url, attempt.del);
          this.delegateUsed = attempt.del;
          break;
        } catch {
          // try next fallback
        }
      }

      if (!this.segmenter) {
        return {
          ready: false,
          delegate: 'CPU',
          initTimeMs: Math.round(performance.now() - t0),
          error: 'Could not initialize MediaPipe Hair ImageSegmenter.',
        };
      }

      this.ready = true;
      this.filter.reset();
      return {
        ready: true,
        delegate: this.delegateUsed,
        initTimeMs: Math.round(performance.now() - t0),
      };
    } catch (err) {
      return {
        ready: false,
        delegate: 'CPU',
        initTimeMs: Math.round(performance.now() - t0),
        error: err instanceof Error ? err.message : 'Hair segmenter init failed',
      };
    }
  }

  async ensureMode(mode: 'IMAGE' | 'VIDEO'): Promise<void> {
    if (!this.segmenter || this.runningMode === mode) return;
    await this.segmenter.setOptions({ runningMode: mode });
    this.runningMode = mode;
    this.filter.reset();
  }

  segment(
    source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
    timestampMs: number,
    options?: { cadence?: number; temporalPersistence?: number; forceRun?: boolean }
  ): HairSegmentationFrameResult | null {
    if (!this.segmenter || !this.ready) return null;

    const cadence = Math.max(1, options?.cadence ?? 2);
    this.frameCounter++;
    if (!options?.forceRun && this.lastResult && this.frameCounter % cadence !== 1) {
      return this.lastResult;
    }

    const t0 = performance.now();
    try {
      const res =
        this.runningMode === 'VIDEO' && source instanceof HTMLVideoElement
          ? this.segmenter.segmentForVideo(source, timestampMs)
          : this.segmenter.segment(source);

      const masks = res.confidenceMasks;
      if (!masks || masks.length <= IDX_HAIR) {
        return this.lastResult;
      }

      const hairMaskObj = masks[IDX_HAIR];
      const skinMaskObj = masks.length > IDX_FACE_SKIN ? masks[IDX_FACE_SKIN] : null;
      const w = hairMaskObj.width;
      const h = hairMaskObj.height;
      const rawHair = hairMaskObj.getAsFloat32Array();
      const rawSkin = skinMaskObj ? skinMaskObj.getAsFloat32Array() : null;

      const processed = this.filter.processConfidenceMasks(rawHair, rawSkin, w, h, {
        temporalPersistence: options?.temporalPersistence ?? (this.runningMode === 'VIDEO' ? 0.64 : 0),
        softBlur: true,
      });

      // Cleanly close WASM mask memory
      masks.forEach((m) => m.close());

      if (!this.maskCanvas) {
        this.maskCanvas = document.createElement('canvas');
        this.maskCtx = this.maskCanvas.getContext('2d');
      }
      if (this.maskCanvas.width !== w || this.maskCanvas.height !== h) {
        this.maskCanvas.width = w;
        this.maskCanvas.height = h;
        this.maskImgData = this.maskCtx ? this.maskCtx.createImageData(w, h) : null;
      }
      if (this.maskCtx && this.maskImgData) {
        this.maskImgData.data.set(processed.rgba);
        this.maskCtx.putImageData(this.maskImgData, 0, 0);
      }

      const inferenceMs = Number((performance.now() - t0).toFixed(2));
      this.lastResult = {
        maskCanvas: this.maskCanvas,
        stats: processed.stats,
        inferenceMs,
        delegateUsed: this.delegateUsed,
      };
      return this.lastResult;
    } catch {
      return this.lastResult;
    }
  }

  resetTemporalState(): void {
    this.filter.reset();
    this.lastResult = null;
  }

  dispose(): void {
    if (this.segmenter) {
      try {
        this.segmenter.close();
      } catch {
        // ignore
      }
      this.segmenter = null;
    }
    this.ready = false;
    this.lastResult = null;
    this.filter.reset();
  }
}
