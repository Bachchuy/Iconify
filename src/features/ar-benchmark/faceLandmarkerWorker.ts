/// <reference lib="webworker" />
import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

/**
 * P0 — Dedicated Web Worker for off-main-thread MediaPipe FaceLandmarker inference.
 *
 * Receives transferred ImageBitmaps from the main thread, executes inference inside the
 * worker thread, and returns compact transferable Float32Array(468*3) landmark buffers
 * alongside real worker-measured inference latency and exact delegate/thread verification.
 */

interface WorkerInitMessage {
  type: 'init';
  requestId: number;
  modelUrl: string;
  wasmPath: string;
  delegate: 'GPU' | 'CPU';
  runningMode: 'IMAGE' | 'VIDEO';
}

interface WorkerDetectMessage {
  type: 'detect';
  requestId: number;
  bitmap: ImageBitmap;
  timestampMs: number;
  mode: 'IMAGE' | 'VIDEO';
}

interface WorkerDisposeMessage {
  type: 'dispose';
  requestId: number;
}

type WorkerInboundMessage = WorkerInitMessage | WorkerDetectMessage | WorkerDisposeMessage;

let landmarker: FaceLandmarker | null = null;
let currentMode: 'IMAGE' | 'VIDEO' = 'IMAGE';
let activeDelegate: 'GPU' | 'CPU' = 'CPU';
let lastVideoTs = -1;

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;

  if (msg.type === 'init') {
    const t0 = performance.now();
    try {
      if (landmarker) {
        try {
          landmarker.close();
        } catch {
          // ignore
        }
        landmarker = null;
      }

      const vision = await FilesetResolver.forVisionTasks(msg.wasmPath);
      const create = (del: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: msg.modelUrl,
            delegate: del,
          },
          runningMode: msg.runningMode,
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: false,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });

      try {
        landmarker = await create(msg.delegate);
        activeDelegate = msg.delegate;
      } catch {
        const fallback: 'GPU' | 'CPU' = msg.delegate === 'GPU' ? 'CPU' : 'GPU';
        landmarker = await create(fallback);
        activeDelegate = fallback;
      }
      currentMode = msg.runningMode;
      lastVideoTs = -1;

      ctx.postMessage({
        type: 'init_result',
        requestId: msg.requestId,
        ok: true,
        delegateActual: activeDelegate,
        initTimeMs: Math.round(performance.now() - t0),
        executedInWorker: typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope,
      });
    } catch (err) {
      ctx.postMessage({
        type: 'init_result',
        requestId: msg.requestId,
        ok: false,
        delegateActual: 'CPU',
        initTimeMs: Math.round(performance.now() - t0),
        executedInWorker: typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'detect') {
    const t0 = performance.now();
    try {
      if (!landmarker) {
        msg.bitmap.close();
        ctx.postMessage({
          type: 'detect_result',
          requestId: msg.requestId,
          ok: false,
          inferenceMs: 0,
          landmarksFlat: null,
          error: 'Worker landmarker not initialized',
        });
        return;
      }

      if (msg.mode !== currentMode) {
        await landmarker.setOptions({ runningMode: msg.mode });
        currentMode = msg.mode;
        lastVideoTs = -1;
      }

      let res;
      if (currentMode === 'VIDEO') {
        const ts = msg.timestampMs > lastVideoTs ? msg.timestampMs : lastVideoTs + 1;
        lastVideoTs = ts;
        res = landmarker.detectForVideo(msg.bitmap, ts);
      } else {
        res = landmarker.detect(msg.bitmap);
      }
      msg.bitmap.close();

      const inferenceMs = Number((performance.now() - t0).toFixed(2));
      const face = res.faceLandmarks?.[0];
      if (!face || face.length < 468) {
        ctx.postMessage({
          type: 'detect_result',
          requestId: msg.requestId,
          ok: true,
          inferenceMs,
          landmarksFlat: null,
          jawOpen: 0,
          mouthSmile: 0,
        });
        return;
      }

      const flat = new Float32Array(468 * 3);
      for (let i = 0; i < 468; i++) {
        flat[i * 3] = face[i].x;
        flat[i * 3 + 1] = face[i].y;
        flat[i * 3 + 2] = face[i].z ?? 0;
      }

      let jawOpen = 0;
      let mouthSmile = 0;
      const cats = res.faceBlendshapes?.[0]?.categories;
      if (cats) {
        const get = (name: string) => cats.find((c) => c.categoryName === name)?.score ?? 0;
        jawOpen = get('jawOpen');
        mouthSmile = (get('mouthSmileLeft') + get('mouthSmileRight')) * 0.5;
      }

      ctx.postMessage(
        {
          type: 'detect_result',
          requestId: msg.requestId,
          ok: true,
          inferenceMs,
          landmarksFlat: flat,
          jawOpen,
          mouthSmile,
        },
        [flat.buffer]
      );
    } catch (err) {
      try {
        msg.bitmap.close();
      } catch {
        // ignore
      }
      ctx.postMessage({
        type: 'detect_result',
        requestId: msg.requestId,
        ok: false,
        inferenceMs: Number((performance.now() - t0).toFixed(2)),
        landmarksFlat: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'dispose') {
    if (landmarker) {
      try {
        landmarker.close();
      } catch {
        // ignore
      }
      landmarker = null;
    }
    ctx.postMessage({ type: 'dispose_result', requestId: msg.requestId, ok: true });
  }
};
