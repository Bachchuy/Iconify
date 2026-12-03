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
  matrix4x4?: number[];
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
  private cancelPending: (() => void) | null = null;

  isReady() { return this.ready && this.worker !== null; }
  isBusy() { return this.inFlight; }
  getDelegate() { return this.delegateActual; }
  getWorkerType() { return this.workerType; }
  getFallbackReason() { return this.fallbackReason; }
  getStaleFramesSkipped() { return this.staleFramesSkipped; }
  resetStats() { this.staleFramesSkipped = 0; }

  // One request at a time. Cancellation settles the promise immediately and
  // removes every listener/timer, even during init or a timed-out inference.
  private request<T>(worker: Worker, type: string, requestId: number, payload: object,
    timeoutMs: number, transfer: Transferable[] = []): Promise<T> {
    return new Promise((resolve, reject) => {
      let finished = false;
      const cleanup = () => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        worker.removeEventListener('messageerror', onError);
        if (this.cancelPending === cancel) this.cancelPending = null;
      };
      const settle = (err: Error | null, result?: T) => {
        if (finished) return;
        finished = true; cleanup();
        if (err) reject(err); else resolve(result as T);
      };
      const cancel = () => settle(new Error('Worker request cancelled'));
      const onError = () => settle(new Error('Worker runtime or message error'));
      const onMessage = (event: MessageEvent) => {
        if (event.data?.type === type && event.data.requestId === requestId)
          settle(null, event.data as T);
      };
      const timer = setTimeout(() => settle(new Error(type + ' timeout')), timeoutMs);
      this.cancelPending = cancel;
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.addEventListener('messageerror', onError);
      try { worker.postMessage(payload, transfer); }
      catch (err) {
        // Transfer did not take place; sender still owns the bitmap.
        for (const item of transfer) if ('close' in item && typeof item.close === 'function') item.close();
        settle(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async initialize(opts: { delegate: 'GPU' | 'CPU'; runningMode: 'IMAGE' | 'VIDEO'; timeoutMs?: number }): Promise<WorkerInferenceInitStatus> {
    const t0 = performance.now();
    this.dispose();
    this.fallbackReason = null;
    const fail = (reason: string): WorkerInferenceInitStatus => ({
      activeInWorker:false, workerType:'none', delegateActual:opts.delegate,
      initTimeMs:Math.round(performance.now()-t0), fallbackReason:reason
    });
    if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') {
      this.fallbackReason = 'Worker or ImageBitmap unavailable'; return fail(this.fallbackReason);
    }
    let worker: Worker | null = null;
    try {
      worker = new Worker('/mediapipe-face-worker.js');
      this.worker = worker;
      const requestId = this.nextReqId++;
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const reply = await this.request<{ok:boolean;executedInWorker?:boolean;delegateActual:'GPU'|'CPU';initTimeMs:number;error?:string}>(
        worker, 'init_result', requestId, {type:'init',requestId,
          bundleUrl:origin+'/mediapipe-wasm/vision_bundle.js',modelUrl:origin+'/api/mediapipe/face_landmarker.task',
          wasmPath:origin+'/mediapipe-wasm',delegate:opts.delegate,runningMode:opts.runningMode,outputMatrix:true}, opts.timeoutMs ?? 15000);
      if (this.worker !== worker) return fail('Session replaced');
      if (!reply.ok || !reply.executedInWorker) throw new Error(reply.error || 'Worker handshake not confirmed');
      this.ready=true; this.workerType='classic'; this.delegateActual=reply.delegateActual; this.resetStats();
      return {activeInWorker:true,workerType:'classic',delegateActual:reply.delegateActual,initTimeMs:reply.initTimeMs,fallbackReason:null};
    } catch (err) {
      const reason=err instanceof Error?err.message:String(err);
      if (this.worker === worker) { this.fallbackReason=reason; this.dispose(); }
      return fail(reason);
    }
  }

  async detect(source: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
    timestampMs: number, mode: 'IMAGE' | 'VIDEO'): Promise<WorkerDetectOutput | null> {
    const worker=this.worker;
    if (!worker || !this.ready) return null;
    if (this.inFlight) { this.staleFramesSkipped++; return null; }
    this.inFlight=true;
    const submittedAtMs=performance.now();
    try {
      const bitmap=await createImageBitmap(source);
      if (this.worker !== worker || !this.ready) { bitmap.close(); return null; }
      const requestId=this.nextReqId++;
      const reply=await this.request<{ok:boolean;inferenceMs:number;landmarksFlat:Float32Array|null;matrix4x4?:number[];jawOpen?:number;mouthSmile?:number;error?:string}>(
        worker,'detect_result',requestId,{type:'detect',requestId,bitmap,timestampMs,mode}, mode==='VIDEO'?1500:12000,[bitmap]);
      if (this.worker !== worker) return null;
      if (!reply.ok) throw new Error(reply.error || 'Worker inference failed');
      const flat=reply.landmarksFlat;
      if (flat && (!(flat instanceof Float32Array) || flat.length!==468*3 || !flat.every(Number.isFinite)))
        throw new Error('Invalid worker landmark payload');
      const completedAtMs=performance.now();
      const landmarks=flat?Array.from({length:468},(_,i)=>({x:flat[i*3],y:flat[i*3+1],z:flat[i*3+2]})):null;
      return {landmarks,landmarksFlat:flat,workerInferenceMs:reply.inferenceMs,
        roundTripMs:completedAtMs-submittedAtMs,submittedAtMs,completedAtMs,
        jawOpen:reply.jawOpen??0,mouthSmile:reply.mouthSmile??0,
        matrix4x4:reply.matrix4x4?.length===16 && reply.matrix4x4.every(Number.isFinite)?reply.matrix4x4:undefined};
    } catch (err) {
      if (this.worker===worker) { this.fallbackReason=err instanceof Error?err.message:String(err); this.dispose(); }
      return null;
    } finally {
      if (this.worker===worker) this.inFlight=false;
    }
  }

  submitIfIdle(source: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
    timestampMs: number,mode:'IMAGE'|'VIDEO',onResult:(output:WorkerDetectOutput|null)=>void):boolean {
    if (!this.isReady()) return false;
    if (this.inFlight) {this.staleFramesSkipped++;return false;}
    void this.detect(source,timestampMs,mode).then(onResult);
    return true;
  }

  dispose():void {
    const worker=this.worker;
    this.worker=null; this.ready=false; this.inFlight=false; this.workerType='none';
    this.cancelPending?.(); this.cancelPending=null;
    if (worker) worker.terminate();
  }
}
