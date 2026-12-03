import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { FacePose2D, FaceTrackingMetrics } from '../../types/iconify';
import {
  extractFacePoseFromLandmarks,
  FacePoseSmoother,
  isHarmlessTfliteStderr,
} from './facePoseMath';

const MODEL_PROXY_URL = '/api/mediapipe/face_landmarker.task';
const MODEL_CDN_FALLBACK =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let filterInstalled = false;

function ensureTfliteStderrFilter(): void {
  if (filterInstalled || typeof console === 'undefined' || typeof console.error !== 'function') {
    return;
  }
  filterInstalled = true;
  const nativeError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (isHarmlessTfliteStderr(args)) {
      return;
    }
    nativeError(...args);
  };
}

export function useFaceLandmarker(enabled: boolean, stream?: MediaStream | null) {
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const smootherRef = useRef<FacePoseSmoother>(new FacePoseSmoother(0.45, 8));
  const lastVideoTimeRef = useRef<number>(-1);
  const lastPoseRef = useRef<FacePose2D | null>(null);
  const fpsCounterRef = useRef<{ frames: number; lastMark: number; currentFps: number }>({
    frames: 0,
    lastMark: performance.now(),
    currentFps: 0,
  });

  const [metrics, setMetrics] = useState<FaceTrackingMetrics>({
    status: 'idle',
    delegate: 'none',
    fps: 0,
    inferenceMs: 0,
    faceDetected: false,
  });

  useEffect(() => {
    ensureTfliteStderrFilter();
    lastVideoTimeRef.current = -1;
    if (!enabled) { setMetrics({status:'idle',delegate:'none',fps:0,inferenceMs:0,faceDetected:false}); return; }
    let cancelled = false;

    async function init() {
      setMetrics((prev) => ({ ...prev, status: 'loading', errorMessage: undefined }));

      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe-wasm');

        const tryCreate = async (modelAssetPath: string, delegate: 'GPU' | 'CPU') => {
          return FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath,
              delegate,
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        };

        const isSoftwareGl = (() => {
          try {
            const c = document.createElement('canvas');
            const gl = c.getContext('webgl2') || c.getContext('webgl');
            if (!gl) return true;
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
            return /swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);
          } catch {
            return true;
          }
        })();

        const preferredDelegate: 'GPU' | 'CPU' = isSoftwareGl ? 'CPU' : 'GPU';
        const fallbackDelegate: 'GPU' | 'CPU' = preferredDelegate === 'GPU' ? 'CPU' : 'GPU';

        let instance: FaceLandmarker | null = null;
        let usedDelegate: 'GPU' | 'CPU' = preferredDelegate;

        try {
          instance = await tryCreate(MODEL_PROXY_URL, preferredDelegate);
          usedDelegate = preferredDelegate;
        } catch {
          try {
            instance = await tryCreate(MODEL_PROXY_URL, fallbackDelegate);
            usedDelegate = fallbackDelegate;
          } catch {
            try {
              instance = await tryCreate(MODEL_CDN_FALLBACK, preferredDelegate);
              usedDelegate = preferredDelegate;
            } catch {
              instance = await tryCreate(MODEL_CDN_FALLBACK, fallbackDelegate);
              usedDelegate = fallbackDelegate;
            }
          }
        }

        if (cancelled) {
          instance.close();
          return;
        }

        landmarkerRef.current = instance;
        smootherRef.current.reset();
        lastPoseRef.current = null;
        setMetrics({
          status: 'ready',
          delegate: usedDelegate,
          fps: 0,
          inferenceMs: 0,
          faceDetected: false,
        });
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Unable to initialize Face Landmarker.';
        setMetrics({
          status: 'error',
          delegate: 'none',
          fps: 0,
          inferenceMs: 0,
          faceDetected: false,
          errorMessage: msg,
        });
      }
    }

    init();

    return () => {
      cancelled = true;
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // ignore close errors
        }
        landmarkerRef.current = null;
      }
      smootherRef.current.reset();
      lastPoseRef.current = null;
    };
  }, [enabled, stream]);

  const detectVideoFrame = useCallback(
    (
      video: HTMLVideoElement,
      timestampMs: number,
      opts?: {
        includeRawLandmarks?: boolean;
        inferSource?: HTMLVideoElement | HTMLCanvasElement;
      }
    ): FacePose2D | null => {
      const lm = landmarkerRef.current;
      if (!lm || video.readyState < 2 || video.videoWidth === 0) {
        const faded = smootherRef.current.update(null);
        lastPoseRef.current = faded;
        return faded;
      }

      // On 30fps webcams running inside a 60fps rAF loop, reuse the last smoothed pose
      // instead of decaying confidence on unchanged video frames.
      if (video.currentTime === lastVideoTimeRef.current) {
        return lastPoseRef.current;
      }
      lastVideoTimeRef.current = video.currentTime;

      const t0 = performance.now();
      let rawPose: FacePose2D | null = null;
      const sourceAspect = video.videoWidth / Math.max(1, video.videoHeight);
      const inputEl = opts?.inferSource || video;

      try {
        const result = lm.detectForVideo(inputEl, timestampMs);
        const faceLandmarks = result.faceLandmarks?.[0];
        if (faceLandmarks && faceLandmarks.length > 0) {
          const matrix = result.facialTransformationMatrixes?.[0]?.data;
          const blendshapes = result.faceBlendshapes?.[0]?.categories;
          rawPose = extractFacePoseFromLandmarks(faceLandmarks, {
            matrix4x4: matrix ? Array.from(matrix) : undefined,
            blendshapes,
            sourceAspect,
            includeRawLandmarks: opts?.includeRawLandmarks,
          });
        }
      } catch {
        rawPose = null;
      }

      const elapsed = performance.now() - t0;
      const smoothed = smootherRef.current.update(rawPose);
      lastPoseRef.current = smoothed;

      const counter = fpsCounterRef.current;
      counter.frames += 1;
      const now = performance.now();
      if (now - counter.lastMark >= 600) {
        counter.currentFps = Math.round((counter.frames * 1000) / (now - counter.lastMark));
        counter.frames = 0;
        counter.lastMark = now;
        setMetrics((prev) => ({
          ...prev,
          fps: counter.currentFps,
          inferenceMs: Math.round(elapsed),
          faceDetected: Boolean(smoothed && smoothed.confidence > 0.2),
        }));
      }

      return smoothed;
    },
    []
  );

  return {
    metrics,
    detectVideoFrame,
    resetTracking: () => {
      smootherRef.current.reset();
      lastPoseRef.current = null;
    },
  };
}
