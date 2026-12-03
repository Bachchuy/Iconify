/**
 * P2 — Corrected GPU / CPU / Frame Latency Benchmarking & WebGL2 Timer Query Harness.
 *
 * Explicitly diagnoses and prevents the measurement artifact where a cold occluder-only pass
 * timed with un-warmed `performance.now()` + `gl.finish()` appeared slower (0.17 ms) than a warm
 * full-hair pass (0.13 ms):
 *   1. Separates CPU command submission (`cpuSubmitMs`), real hardware GPU execution
 *      (`gpuExecMs` via `EXT_disjoint_timer_query_webgl2`), synchronous pipeline-drain raster
 *      cost (`syncRasterMs`, benchmark-only via 1x1 `readPixels`), tracking (`trackingMs`),
 *      compositing (`compositingMs`), and complete frame wall-clock time (`totalFrameMs`).
 *   2. Uses warm-up frames + interleaved ABABAB passes so JIT/driver cache state never biases
 *      occluder-only against full-hair measurements.
 *   3. Targets stable 30 FPS (<= 33.3 ms P95 complete frame latency) on ordinary 8 GB integrated-GPU
 *      laptops over sustained 300-frame runs, and NEVER certifies performance from Software GL.
 */

import { evaluateLiveEvidence, type LiveBenchmarkEvidence, type LiveBenchmarkScope } from '../ar-benchmark/liveBenchmarkEvidence';

export interface BenchmarkPercentiles {
  count: number;
  medianMs: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  worstMs: number | null;
  meanMs: number | null;
}

export function summarizeBenchmarkSamples(samples: number[]): BenchmarkPercentiles {
  const valid = samples.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (valid.length === 0) {
    return {
      count: 0,
      medianMs: null,
      p95Ms: null,
      p99Ms: null,
      worstMs: null,
      meanMs: null,
    };
  }
  const at = (q: number) => {
    const idx = Math.min(valid.length - 1, Math.max(0, Math.floor((valid.length - 1) * q)));
    return Number(valid[idx].toFixed(3));
  };
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  return {
    count: valid.length,
    medianMs: at(0.5),
    p95Ms: at(0.95),
    p99Ms: at(0.99),
    worstMs: Number(valid[valid.length - 1].toFixed(3)),
    meanMs: Number(mean.toFixed(3)),
  };
}

export interface Calibrated3DRenderBenchmark {
  warmupFrames: number;
  interleavedIterations: number;
  isSoftwareGl: boolean;
  webglRenderer: string;
  gpuTimerSupported: boolean;
  /** Interleaved occluder-only JS + WebGL command submission time */
  occluderCpuSubmit: BenchmarkPercentiles;
  /** Interleaved full-hair JS + WebGL command submission time */
  fullHairCpuSubmit: BenchmarkPercentiles;
  /** Benchmark-only synchronous 1x1 readPixels pipeline-drain raster time (proves fullHair >= occluder) */
  occluderSyncRaster: BenchmarkPercentiles;
  fullHairSyncRaster: BenchmarkPercentiles;
  /** Real hardware GPU execution via EXT_disjoint_timer_query_webgl2 (strictly null on Software GL / unsupported) */
  occluderGpuExec: BenchmarkPercentiles;
  fullHairGpuExec: BenchmarkPercentiles;
  /** True when calibrated full-hair raster work >= occluder-only raster work (no cold-cache inversion) */
  monotonicityVerified: boolean;
  /** Explains why uncalibrated 0.13ms < 0.17ms happened and how this run avoids it */
  methodologyNote: string;
}

export interface Hardware30FpsEvaluationInput {
  isSoftwareGl: boolean;
  webglRenderer: string;
  frameCount: number;
  suite?: 'B0' | 'B1' | 'B2';
  liveEvidence?: LiveBenchmarkEvidence[];
  liveScope?: LiveBenchmarkScope;
  gpuTimerAvailable: boolean;
  trackingMedianMs: number;
  cpuSubmitMedianMs: number;
  gpuExecMedianMs: number | null;
  compositingMedianMs: number;
  totalFrameMedianMs: number;
  totalFrameP95Ms: number;
  totalFrameP99Ms: number;
  totalFrameWorstMs: number;
  droppedFramesOver33Ms: number;
}

export interface Hardware30FpsVerdict {
  status: 'PASS_HARDWARE_30FPS' | 'FAIL_EXCEEDS_33MS_BUDGET' | 'PENDING_TARGET_GPU' | 'INSUFFICIENT_SAMPLES';
  targetFrameBudgetMs: 33.3;
  certifiedFor8GbIntegratedLaptop: boolean;
  achievedEffectiveFps: number;
  summary: string;
}

/**
 * Pure sustained 30 FPS hardware evaluator (unit-tested in Node).
 * NEVER returns PASS_HARDWARE_30FPS when `isSoftwareGl === true`.
 */
export function evaluateHardware30FpsTarget(input: Hardware30FpsEvaluationInput): Hardware30FpsVerdict {
  const TARGET_MS = 33.3 as const;
  const effectiveFps =
    input.totalFrameMedianMs > 0 ? Number((1000 / input.totalFrameMedianMs).toFixed(1)) : 0;

  if (input.isSoftwareGl) {
    return {
      status: 'PENDING_TARGET_GPU',
      targetFrameBudgetMs: TARGET_MS,
      certifiedFor8GbIntegratedLaptop: false,
      achievedEffectiveFps: effectiveFps,
      summary: `Blocked on Software GL (${input.webglRenderer}). Measured ${input.frameCount} frames (median ${input.totalFrameMedianMs} ms, P95 ${input.totalFrameP95Ms} ms), but SwiftShader/software rasterizers CANNOT certify hardware 30 FPS acceptance. Re-run on an actual 8 GB integrated-GPU laptop.`,
    };
  }

  if (input.frameCount < 300) {
    return {
      status: 'INSUFFICIENT_SAMPLES',
      targetFrameBudgetMs: TARGET_MS,
      certifiedFor8GbIntegratedLaptop: false,
      achievedEffectiveFps: effectiveFps,
      summary: `Only ${input.frameCount} frames measured; sustained hardware certification requires >= 300 measured frames.`,
    };
  }

  const evidence = evaluateLiveEvidence(input.liveEvidence, input.liveScope);
  if (input.suite !== 'B2' || evidence.status === 'pending') {
    return { status: 'PENDING_TARGET_GPU', targetFrameBudgetMs: TARGET_MS,
      certifiedFor8GbIntegratedLaptop: false, achievedEffectiveFps: 0,
      summary: 'B0/B1 diagnostics or incomplete B2 evidence; no live FPS certification. ' + evidence.reason };
  }
  const meets30Fps = evidence.status === 'pass' && Number.isFinite(input.totalFrameP95Ms) && Number.isFinite(input.totalFrameMedianMs) && input.totalFrameP95Ms > 0 && input.totalFrameMedianMs > 0 && input.totalFrameP95Ms <= TARGET_MS && input.totalFrameMedianMs <= TARGET_MS;
  if (meets30Fps) {
    return {
      status: 'PASS_HARDWARE_30FPS',
      targetFrameBudgetMs: TARGET_MS,
      certifiedFor8GbIntegratedLaptop: true,
      achievedEffectiveFps: effectiveFps,
      summary: `PASS on ${input.webglRenderer} (${input.frameCount} sustained frames): complete frame median ${input.totalFrameMedianMs} ms, P95 ${input.totalFrameP95Ms} ms <= 33.3 ms (track ${input.trackingMedianMs} ms, CPU submit ${input.cpuSubmitMedianMs} ms, GPU ${input.gpuExecMedianMs !== null ? `${input.gpuExecMedianMs} ms` : 'timer N/A'}, composite ${input.compositingMedianMs} ms).`,
    };
  }

  return {
    status: 'FAIL_EXCEEDS_33MS_BUDGET',
    targetFrameBudgetMs: TARGET_MS,
    certifiedFor8GbIntegratedLaptop: false,
    achievedEffectiveFps: effectiveFps,
    summary: `FAIL on ${input.webglRenderer} (${input.frameCount} sustained frames): complete frame P95 ${input.totalFrameP95Ms} ms exceeds 33.3 ms 30 FPS budget (${input.droppedFramesOver33Ms} frames > 33.3 ms).`,
  };
}

interface ExtDisjointTimerQueryWebGL2 {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/**
 * Safe wrapper around WebGL2 `EXT_disjoint_timer_query_webgl2`.
 * Automatically disables on Software GL so software emulation timings are never masqueraded as GPU time.
 */
export class WebGL2GpuTimer {
  private gl: WebGL2RenderingContext | null;
  private ext: ExtDisjointTimerQueryWebGL2 | null = null;
  private pending: Array<{ tag: string; query: WebGLQuery }> = [];
  private activeTag: string | null = null;
  public readonly supported: boolean;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext, isSoftwareGl: boolean) {
    const isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (!isWebGL2 || isSoftwareGl) {
      this.gl = null;
      this.ext = null;
      this.supported = false;
      return;
    }
    this.gl = gl;
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as ExtDisjointTimerQueryWebGL2 | null;
    this.ext = ext;
    this.supported = Boolean(ext);
  }

  public begin(tag: string): boolean {
    if (!this.supported || !this.gl || !this.ext || this.activeTag !== null) return false;
    const query = this.gl.createQuery();
    if (!query) return false;
    try {
      this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
      this.activeTag = tag;
      this.pending.push({ tag, query });
      return true;
    } catch {
      this.gl.deleteQuery(query);
      return false;
    }
  }

  public end(): void {
    if (!this.supported || !this.gl || !this.ext || this.activeTag === null) return;
    try {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    } finally {
      this.activeTag = null;
    }
  }

  public pollCompleted(): Array<{ tag: string; gpuMs: number }> {
    if (!this.supported || !this.gl || !this.ext || this.pending.length === 0) return [];
    const gl = this.gl;
    const disjoint = Boolean(gl.getParameter(this.ext.GPU_DISJOINT_EXT));
    const completed: Array<{ tag: string; gpuMs: number }> = [];
    const remaining: Array<{ tag: string; query: WebGLQuery }> = [];

    for (const item of this.pending) {
      const available = gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE);
      if (available) {
        if (!disjoint) {
          const ns = Number(gl.getQueryParameter(item.query, gl.QUERY_RESULT));
          if (Number.isFinite(ns) && ns >= 0) {
            completed.push({ tag: item.tag, gpuMs: Number((ns / 1_000_000).toFixed(3)) });
          }
        }
        gl.deleteQuery(item.query);
      } else {
        remaining.push(item);
      }
    }
    this.pending = remaining;
    return completed;
  }

  public dispose(): void {
    if (this.gl) {
      for (const item of this.pending) {
        this.gl.deleteQuery(item.query);
      }
    }
    this.pending = [];
    this.activeTag = null;
  }
}
