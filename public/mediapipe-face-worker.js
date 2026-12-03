/* eslint-disable no-restricted-globals */
/**
 * Workstream B — Official Classic Web Worker for off-main-thread MediaPipe FaceLandmarker inference.
 *
 * Why Classic Worker (NOT ES Module Worker):
 * `@mediapipe/tasks-vision` loads `vision_wasm_internal.js` via `importScripts()` expecting global
 * `self.ModuleFactory`. In ES Module Workers, `importScripts()` throws TypeError and dynamic `import()`
 * evaluates `vision_wasm_internal.js` in module scope so `self.ModuleFactory` stays undefined
 * (`Error: ModuleFactory not set.`).
 *
 * In a Classic DedicatedWorkerGlobalScope, `importScripts('/mediapipe-wasm/vision_bundle.js')` loads
 * MediaPipe's official IIFE bundle (`self.Vision`), and `Vision.FilesetResolver.forVisionTasks(wasmPath)`
 * loads `vision_wasm_internal.js` cleanly via standard `importScripts()` with zero hacks.
 */

let landmarker = null;
let visionLoadedFrom = null;
let currentMode = 'IMAGE';
let activeDelegate = 'CPU';
let lastVideoTs = -1;

// Filter harmless TFLite XNNPACK info logs emitted on stderr inside worker
const nativeConsoleError = console.error.bind(console);
console.error = function (...args) {
  const joined = args.map((a) => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
  if (
    joined.includes('INFO: Created TensorFlow Lite XNNPACK delegate') ||
    joined.includes('TensorFlow Lite XNNPACK delegate for CPU') ||
    joined.includes('W0000')
  ) {
    return;
  }
  nativeConsoleError(...args);
};

self.onmessage = async function (event) {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init') {
    const t0 = performance.now();
    const isRealWorker =
      typeof WorkerGlobalScope !== 'undefined' &&
      self instanceof WorkerGlobalScope &&
      typeof importScripts === 'function';

    try {
      if (landmarker) {
        try {
          landmarker.close();
        } catch (_) {
          // ignore
        }
        landmarker = null;
      }

      const bundleUrl = msg.bundleUrl || `${msg.wasmPath}/vision_bundle.js`;
      if (!self.Vision || visionLoadedFrom !== bundleUrl) {
        importScripts(bundleUrl);
        visionLoadedFrom = bundleUrl;
      }

      if (!self.Vision || !self.Vision.FilesetResolver || !self.Vision.FaceLandmarker) {
        throw new Error('MediaPipe Vision IIFE bundle did not expose FilesetResolver/FaceLandmarker.');
      }

      const vision = await self.Vision.FilesetResolver.forVisionTasks(msg.wasmPath);

      const createInstance = (delegate) =>
        self.Vision.FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: msg.modelUrl,
            delegate,
          },
          runningMode: msg.runningMode || 'IMAGE',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: Boolean(msg.outputMatrix),
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });

      const requested = msg.delegate === 'GPU' ? 'GPU' : 'CPU';
      try {
        landmarker = await createInstance(requested);
        activeDelegate = requested;
      } catch (_) {
        const fallback = requested === 'GPU' ? 'CPU' : 'GPU';
        landmarker = await createInstance(fallback);
        activeDelegate = fallback;
      }

      currentMode = msg.runningMode || 'IMAGE';
      lastVideoTs = -1;

      self.postMessage({
        type: 'init_result',
        requestId: msg.requestId,
        ok: true,
        delegateActual: activeDelegate,
        initTimeMs: Math.round(performance.now() - t0),
        executedInWorker: isRealWorker,
        workerType: 'classic',
      });
    } catch (err) {
      self.postMessage({
        type: 'init_result',
        requestId: msg.requestId,
        ok: false,
        delegateActual: 'CPU',
        initTimeMs: Math.round(performance.now() - t0),
        executedInWorker: isRealWorker,
        workerType: 'classic',
        error: err && err.message ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'detect') {
    const t0 = performance.now();
    try {
      if (!landmarker) {
        if (msg.bitmap && typeof msg.bitmap.close === 'function') msg.bitmap.close();
        self.postMessage({
          type: 'detect_result',
          requestId: msg.requestId,
          ok: false,
          inferenceMs: 0,
          landmarksFlat: null,
          error: 'Worker FaceLandmarker not initialized.',
        });
        return;
      }

      const desiredMode = msg.mode === 'VIDEO' ? 'VIDEO' : 'IMAGE';
      if (desiredMode !== currentMode) {
        await landmarker.setOptions({ runningMode: desiredMode });
        currentMode = desiredMode;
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

      if (msg.bitmap && typeof msg.bitmap.close === 'function') {
        msg.bitmap.close();
      }

      const inferenceMs = Number((performance.now() - t0).toFixed(2));
      const face = res && res.faceLandmarks && res.faceLandmarks[0];
      if (!face || face.length < 468) {
        self.postMessage({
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
        flat[i * 3 + 2] = face[i].z || 0;
      }

      let jawOpen = 0;
      let mouthSmile = 0;
      const cats = res && res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories;
      if (cats && Array.isArray(cats)) {
        for (let i = 0; i < cats.length; i++) {
          const c = cats[i];
          if (c.categoryName === 'jawOpen') jawOpen = c.score || 0;
          else if (c.categoryName === 'mouthSmileLeft') mouthSmile += (c.score || 0) * 0.5;
          else if (c.categoryName === 'mouthSmileRight') mouthSmile += (c.score || 0) * 0.5;
        }
      }

      self.postMessage(
        {
          type: 'detect_result',
          requestId: msg.requestId,
          ok: true,
          inferenceMs,
          landmarksFlat: flat,
          matrix4x4: res.facialTransformationMatrixes?.[0]?.data ? Array.from(res.facialTransformationMatrixes[0].data) : undefined,
          jawOpen,
          mouthSmile,
        },
        [flat.buffer]
      );
    } catch (err) {
      if (msg.bitmap && typeof msg.bitmap.close === 'function') {
        try {
          msg.bitmap.close();
        } catch (_) {
          // ignore
        }
      }
      self.postMessage({
        type: 'detect_result',
        requestId: msg.requestId,
        ok: false,
        inferenceMs: Number((performance.now() - t0).toFixed(2)),
        landmarksFlat: null,
        error: err && err.message ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'dispose') {
    if (landmarker) {
      try {
        landmarker.close();
      } catch (_) {
        // ignore
      }
      landmarker = null;
    }
    self.postMessage({ type: 'dispose_result', requestId: msg.requestId, ok: true });
  }
};
