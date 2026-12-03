import type { NormalizedLandmark } from '../face-tracking/facePoseMath';

export interface WorkerInferenceInitStatus {
  activeInWorker: boolean;
  workerType: 'classic' | 'none';
  delegateActual: 'GPU' | 'CPU';
  initTimeMs: number;
  fallbackReason: string | null;
}

export interface WorkerDetectOutput {
  landmarks: NormalizedLandmark[] | null;
  landmarksFlat: Float32Array | null;
  workerInferenceMs: number;
  roundTripMs: number;
  submittedAtMs: number;
  completedAtMs: number;
  jawOpen: number;
  mouthSmile: number;
}

/**
 * Pure adaptive inference cadence helper (unit-tested in Node).
 * Adjusts target inference interval based on recent median inference duration
 * so the worker queue never backlogs on slower hardware.
 */
export function computeAdaptiveWorkerIntervalMs(
  recentInferenceMs: number,
  targetRenderFps = 30
): number {
  const frameBudgetMs = 1000 / Math.max(15, targetRenderFps);
  if (!Number.isFinite(recentInferenceMs) || recentInferenceMs <= 0) {
    return Math.round(frameBudgetMs);
  }
  if (recentInferenceMs <= frameBudgetMs * 0.75) {
    return Math.round(frameBudgetMs);
  }
  // Leave ~15% breathing room so worker never saturates CPU cores needed by compositor
  return Math.min(250, Math.round(recentInferenceMs * 1.15));
}

/**
 * Controlled Classic Web Worker client for MediaPipe FaceLandmarker inference.
 *
 * Why Classic Worker (not ES module worker):
 * MediaPipe Tasks Vision loads Emscripten WASM via `importScripts(wasmLoaderPath)`.
 * In an ES module worker (`{ type: 'module' }`), `importScripts` throws `TypeError`,
 * causing MediaPipe to fall back to `import()` where Emscripten's `var ModuleFactory`
 * is scoped to the module rather than `self.ModuleFactory`, throwing `ModuleFactory not set.`.
 * Using MediaPipe's official IIFE bundle (`/mediapipe-wasm/vision_bundle.js`) inside a
 * Classic Worker (`/mediapipe-face-worker.js`) executes genuine off-main-thread WASM
 * with transferable ImageBitmap inputs and transferable Float32Array landmark outputs.
 */
export class FaceLandmarkerWorkerClient {
  private worker: Worker | null = null;
  private ready = false;
  private inFlight = false;
  private nextReqId = 1;
  private delegateActual: 'GPU' | 'CPU' = 'CPU';
  private workerType: 'classic' | 'none' = 'none';
  private fallbackReason: string | null = null;
  private staleFramesSkipped = 0;

  isReady(): boolean {
    return this.ready && this.worker !== null;
  }

  isBusy(): boolean {
    return this.inFlight;
  }

  getDelegate(): 'GPU' | 'CPU' {
    return this.delegateActual;
  }

  getWorkerType(): 'classic' | 'none' {
    return this.workerType;
  }

  getFallbackReason(): string | null {
    return this.fallbackReason;
  }

  getStaleFramesSkipped(): number {
    return this.staleFramesSkipped;
  }

  resetStats(): void {
    this.staleFramesSkipped = 0;
  }

  async initialize(opts: {
    delegate: 'GPU' | 'CPU';
    runningMode: 'IMAGE' | 'VIDEO';
    timeoutMs?: number;
  }): Promise<WorkerInferenceInitStatus> {
    const t0 = performance.now();
    this.dispose();

    if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') {
      this.fallbackReason = 'Web Worker or createImageBitmap API is unavailable in this browser.';
      return {
        activeInWorker: false,
        workerType: 'none',
        delegateActual: opts.delegate,
        initTimeMs: Math.round(performance.now() - t0),
        fallbackReason: this.fallbackReason,
      };
    }

    try {
      // Official Classic Worker (NO { type: 'module' }) so MediaPipe importScripts() works natively
      const worker = new Worker('/mediapipe-face-worker.js');
      this.worker = worker;

      const reqId = this.nextReqId++;
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const result = await new Promise<{
        ok: boolean;
        delegateActual: 'GPU' | 'CPU';
        initTimeMs: number;
        executedInWorker?: boolean;
        workerType?: 'classic';
        error?: string;
      }>((resolve) => {
        const timer = window.setTimeout(() => {
          worker.removeEventListener('message', onMsg);
          worker.removeEventListener('error', onError);
          resolve({
            ok: false,
            delegateActual: opts.delegate,
            initTimeMs: Math.round(performance.now() - t0),
            error: `Classic Worker init timed out after ${opts.timeoutMs ?? 15000}ms`,
          });
        }, opts.timeoutMs ?? 15000);

        const onError = (err: ErrorEvent) => {
          window.clearTimeout(timer);
          worker.removeEventListener('message', onMsg);
          resolve({
            ok: false,
            delegateActual: opts.delegate,
            initTimeMs: Math.round(performance.now() - t0),
            error: err.message || 'Classic Worker runtime error',
          });
        };

        const onMsg = (ev: MessageEvent) => {
          if (ev.data?.type === 'init_result' && ev.data.requestId === reqId) {
            window.clearTimeout(timer);
            worker.removeEventListener('message', onMsg);
            worker.removeEventListener('error', onError);
            resolve(ev.data);
          }
        };

        worker.addEventListener('message', onMsg);
        worker.addEventListener('error', onError, { once: true });
        worker.postMessage({
          type: 'init',
          requestId: reqId,
          bundleUrl: `${origin}/mediapipe-wasm/vision_bundle.js`,
          modelUrl: `${origin}/api/mediapipe/face_landmarker.task`,
          wasmPath: `${origin}/mediapipe-wasm`,
          delegate: opts.delegate,
          runningMode: opts.runningMode,
        });
      });

      if (!result.ok || !result.executedInWorker) {
        this.fallbackReason = result.error || 'Worker did not confirm Classic WorkerGlobalScope execution.';
        this.dispose();
        return {
          activeInWorker: false,
          workerType: 'none',
          delegateActual: result.delegateActual,
          initTimeMs: result.initTimeMs,
          fallbackReason: this.fallbackReason,
        };
      }

      this.ready = true;
      this.workerType = 'classic';
      this.delegateActual = result.delegateActual;
      this.fallbackReason = null;
      this.staleFramesSkipped = 0;
      return {
        activeInWorker: true,
        workerType: 'classic',
        delegateActual: this.delegateActual,
        initTimeMs: result.initTimeMs,
        fallbackReason: null,
      };
    } catch (err) {
      this.fallbackReason = err instanceof Error ? err.message : 'Failed to spawn Classic Worker.';
      this.dispose();
      return {
        activeInWorker: false,
        workerType: 'none',
        delegateActual: opts.delegate,
        initTimeMs: Math.round(performance.now() - t0),
        fallbackReason: this.fallbackReason,
      };
    }
  }

  /**
   * Strictly non-overlapping latest-frame-only detection.
   * If a request is already in flight, increments `staleFramesSkipped` and returns `null` immediately
   * without queueing stale frames.
   */
  async detect(
    source: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
    timestampMs: number,
    mode: 'IMAGE' | 'VIDEO'
  ): Promise<WorkerDetectOutput | null> {
    if (!this.worker || !this.ready) return null;
    if (this.inFlight) {
      this.staleFramesSkipped++;
      return null;
    }
    this.inFlight = true;
    const submittedAtMs = performance.now();

    try {
      const bitmap = await createImageBitmap(source);
      const reqId = this.nextReqId++;
      const worker = this.worker;

      const reply = await new Promise<{
        ok: boolean;
        inferenceMs: number;
        landmarksFlat: Float32Array | null;
        jawOpen?: number;
        mouthSmile?: number;
        error?: string;
      }>((resolve) => {
        const timer = window.setTimeout(() => {
          worker.removeEventListener('message', onMsg);
          resolve({
            ok: false,
            inferenceMs: Math.round(performance.now() - submittedAtMs),
            landmarksFlat: null,
            error: 'Worker detect timeout',
          });
        }, 12000);

        const onMsg = (ev: MessageEvent) => {
          if (ev.data?.type === 'detect_result' && ev.data.requestId === reqId) {
            window.clearTimeout(timer);
            worker.removeEventListener('message', onMsg);
            resolve(ev.data);
          }
        };

        worker.addEventListener('message', onMsg);
        worker.postMessage(
          {
            type: 'detect',
            requestId: reqId,
            bitmap,
            timestampMs,
            mode,
          },
          [bitmap]
        );
      });

      const completedAtMs = performance.now();
      const roundTripMs = Number((completedAtMs - submittedAtMs).toFixed(2));
      this.inFlight = false;

      if (!reply.ok || !reply.landmarksFlat) {
        return {
          landmarks: null,
          landmarksFlat: null,
          workerInferenceMs: reply.inferenceMs,
          roundTripMs,
          submittedAtMs,
          completedAtMs,
          jawOpen: 0,
          mouthSmile: 0,
        };
      }

      const flat = reply.landmarksFlat;
      const landmarks: NormalizedLandmark[] = new Array(468);
      for (let i = 0; i < 468; i++) {
        landmarks[i] = {
          x: flat[i * 3],
          y: flat[i * 3 + 1],
          z: flat[i * 3 + 2],
        };
      }

      return {
        landmarks,
        landmarksFlat: flat,
        workerInferenceMs: reply.inferenceMs,
        roundTripMs,
        submittedAtMs,
        completedAtMs,
        jawOpen: reply.jawOpen ?? 0,
        mouthSmile: reply.mouthSmile ?? 0,
      };
    } catch {
      this.inFlight = false;
      return null;
    }
  }

  /**
   * Non-blocking fire-and-observe dispatch for decoupled main-thread rendering loops.
   * Returns `true` if a new job was dispatched, or `false` if worker was busy (stale frame skipped).
   */
  submitIfIdle(
    source: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
    timestampMs: number,
    mode: 'IMAGE' | 'VIDEO',
    onResult: (output: WorkerDetectOutput | null) => void
  ): boolean {
    if (!this.worker || !this.ready) return false;
    if (this.inFlight) {
      this.staleFramesSkipped++;
      return false;
    }
    void this.detect(source, timestampMs, mode).then(onResult);
    return true;
  }

  dispose(): void {
    this.ready = false;
    this.inFlight = false;
    this.workerType = 'none';
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'dispose', requestId: this.nextReqId++ });
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
  }
}
