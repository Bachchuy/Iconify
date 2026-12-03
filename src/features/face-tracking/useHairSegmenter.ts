import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import type { ARQualityMode, FacePose2D, HairSegmentationData } from '../../types/iconify';
import { HairMaskCadence, maskFreshness } from './hairMaskCadence';
import { TemporalHairMaskFilter } from '../hair-engine/hairSegmentation';
import { isHarmlessTfliteStderr } from './facePoseMath';

const SEGMENTER_PROXY_URL = '/api/mediapipe/selfie_multiclass_256x256.tflite';
const SEGMENTER_CDN_FALLBACK =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

// MediaPipe Selfie Multiclass categories:
// 0 = background, 1 = hair, 2 = body-skin, 3 = face-skin, 4 = clothes, 5 = others
const CAT_HAIR = 1;
const CAT_FACE_SKIN = 3;

let stderrFilterInstalled = false;
function ensureStderrFilter(): void {
  if (stderrFilterInstalled || typeof console === 'undefined' || typeof console.error !== 'function') {
    return;
  }
  stderrFilterInstalled = true;
  const nativeError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (isHarmlessTfliteStderr(args)) return;
    nativeError(...args);
  };
}

/**
 * Pure helper estimating what fraction of detected natural hair pixels lie outside/below
 * the forehead crown zone (used to honestly inform the user when long/voluminous natural hair
 * may remain visible beneath a real-time AR wig and recommend Gemini AI Enhance).
 */
export function computeNaturalHairOverhang(
  maskData: Uint8Array,
  width: number,
  height: number,
  pose: FacePose2D | null
): number {
  if (!pose || width <= 0 || height <= 0 || maskData.length < width * height) {
    return 0;
  }

  const eyeY = pose.anchors.eyes.y;
  const crownY = pose.anchors.crown.y;
  const templeHalf = (pose.templeWidth ?? pose.eyeDistance * 2.15) * 0.56;
  const leftBound = Math.max(0, pose.centerX - templeHalf);
  const rightBound = Math.min(1, pose.centerX + templeHalf);

  let totalHair = 0;
  let overhangHair = 0;

  // Stride by 2 for fast O(N/4) scan on 256x256 mask
  for (let y = 0; y < height; y += 2) {
    const ny = y / height;
    for (let x = 0; x < width; x += 2) {
      if (maskData[y * width + x] === CAT_HAIR) {
        totalHair++;
        const nx = x / width;
        // Hair extending well below eye level (long hair / thick bangs) or wide beyond temples
        if (ny > eyeY + pose.eyeDistance * 0.35 || nx < leftBound - 0.04 || nx > rightBound + 0.04 || ny < crownY - pose.eyeDistance * 0.9) {
          overhangHair++;
        }
      }
    }
  }

  if (totalHair < 45) return 0;
  return Math.max(0, Math.min(1, overhangHair / totalHair));
}

export interface HairSegmenterStatus {
  status: 'idle' | 'loading' | 'ready' | 'disabled' | 'error';
  delegate: 'GPU' | 'CPU' | 'none';
}

export function useHairSegmenter(enabled: boolean, qualityMode: ARQualityMode, nativeMode = false, sourceSession?: MediaStream | null) {
  const segmenterRef = useRef<ImageSegmenter | null>(null);
  const hairCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const skinCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastGoodHairMask = useRef<HairSegmentationData | null>(null);
  const temporalFilter = useRef(new TemporalHairMaskFilter());
  const cadence = useRef(new HairMaskCadence());
  const hairPixels = useRef<ImageData | null>(null);
  const skinPixels = useRef<ImageData | null>(null);

  const shouldRun = enabled && qualityMode !== 'performance';

  const [status, setStatus] = useState<HairSegmenterStatus>({
    status: shouldRun ? 'loading' : 'disabled',
    delegate: 'none',
  });

  useEffect(() => {
    ensureStderrFilter();
    temporalFilter.current.reset();
    cadence.current.reset();
    lastGoodHairMask.current = null;
    if (!shouldRun) {
      setStatus({ status: 'disabled', delegate: 'none' });
      lastGoodHairMask.current = null;
      return;
    }

    let cancelled = false;

    async function init() {
      setStatus({ status: 'loading', delegate: 'none' });
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe-wasm');
        const tryCreate = async (modelAssetPath: string, delegate: 'GPU' | 'CPU') =>
          ImageSegmenter.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate },
            runningMode: 'VIDEO',
            outputCategoryMask: true,
            outputConfidenceMasks: nativeMode,
          });

        let instance: ImageSegmenter | null = null;
        let usedDelegate: 'GPU' | 'CPU' = 'GPU';
        try {
          instance = await tryCreate(SEGMENTER_PROXY_URL, nativeMode ? 'CPU' : 'GPU');
          usedDelegate = nativeMode ? 'CPU' : 'GPU';
        } catch {
          try {
            instance = await tryCreate(SEGMENTER_PROXY_URL, 'CPU');
            usedDelegate = 'CPU';
          } catch {
            try {
              instance = await tryCreate(SEGMENTER_CDN_FALLBACK, nativeMode ? 'CPU' : 'GPU');
              usedDelegate = nativeMode ? 'CPU' : 'GPU';
            } catch {
              instance = await tryCreate(SEGMENTER_CDN_FALLBACK, 'CPU');
              usedDelegate = 'CPU';
            }
          }
        }

        if (cancelled) {
          instance.close();
          return;
        }

        segmenterRef.current = instance;
        setStatus({ status: 'ready', delegate: usedDelegate });
      } catch {
        if (!cancelled) {
          setStatus({ status: 'error', delegate: 'none' });
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      if (segmenterRef.current) {
        try {
          segmenterRef.current.close();
        } catch {
          // ignore
        }
        segmenterRef.current = null;
      }
      lastGoodHairMask.current = null;
    };
  }, [shouldRun, nativeMode, sourceSession]);

  const segmentVideoFrame = useCallback(
    (
      video: HTMLVideoElement,
      timestampMs: number,
      pose: FacePose2D | null,
      mode: ARQualityMode
    ): HairSegmentationData | null => {
      const seg = segmenterRef.current;
      if (!seg || mode === 'performance' || video.readyState < 2 || video.videoWidth === 0) return null;
      const cached = () => maskFreshness(lastGoodHairMask.current?.capturedAtMs, timestampMs) > 0 ? lastGoodHairMask.current : null;
      if (!cadence.current.shouldAttempt(timestampMs, video.currentTime, mode)) return cached();
      const started = performance.now();

      let result: ReturnType<ImageSegmenter['segmentForVideo']> | undefined;
      try {
        result = seg.segmentForVideo(video, timestampMs);
        const catMask = result.categoryMask;
        if (!catMask) return cached();

        const w = catMask.width;
        const h = catMask.height;
        const maskBytes = catMask.getAsUint8Array();
        if (w <= 0 || h <= 0 || maskBytes.length < w * h) return cached();
        // Do not replace a last-good mask with a transient empty detection.
        let hairCount = 0;
        for (let i = 0; i < maskBytes.length; i += 4) if (maskBytes[i] === CAT_HAIR) hairCount++;
        if (hairCount < 8) return cached();

        if (!hairCanvasRef.current) {
          hairCanvasRef.current = document.createElement('canvas');
        }
        if (!skinCanvasRef.current) {
          skinCanvasRef.current = document.createElement('canvas');
        }
        const hairCanvas = hairCanvasRef.current;
        const skinCanvas = skinCanvasRef.current;
        if (hairCanvas.width !== w || hairCanvas.height !== h) {
          hairCanvas.width = w;
          hairCanvas.height = h;
          skinCanvas.width = w;
          skinCanvas.height = h;
        }

        const hairCtx = hairCanvas.getContext('2d');
        const skinCtx = skinCanvas.getContext('2d');
        if (hairCtx && skinCtx) {
          if (!hairPixels.current || hairPixels.current.width !== w || hairPixels.current.height !== h) {
            hairPixels.current = hairCtx.createImageData(w, h);
            skinPixels.current = skinCtx.createImageData(w, h);
          }
          const hairImg = hairPixels.current;
          const skinImg = skinPixels.current!;
          hairImg.data.fill(0); skinImg.data.fill(0);
          const hd = hairImg.data;
          const sd = skinImg.data;

          const confidence = result.confidenceMasks;
          const filtered = nativeMode && confidence?.[CAT_HAIR] && confidence?.[CAT_FACE_SKIN]
            ? temporalFilter.current.processConfidenceMasks(confidence[CAT_HAIR].getAsFloat32Array(), confidence[CAT_FACE_SKIN].getAsFloat32Array(), w, h).maskFloat : null;
          for (let i = 0; i < w * h; i++) {
            const cat = maskBytes[i];
            const o = i * 4;
            if (cat === CAT_HAIR || (filtered && filtered[i] > 0)) {
              hd[o] = 56;
              hd[o + 1] = 189;
              hd[o + 2] = 248;
              hd[o + 3] = filtered ? Math.round(Math.min(filtered[i], cat === CAT_FACE_SKIN ? 0 : 1) * 255) : 255;
            } else if (cat === CAT_FACE_SKIN) {
              sd[o] = 255;
              sd[o + 1] = 255;
              sd[o + 2] = 255;
              sd[o + 3] = 255;
            }
          }
          hairCtx.putImageData(hairImg, 0, 0);
          skinCtx.putImageData(skinImg, 0, 0);
        }

        const naturalHairOverhang = computeNaturalHairOverhang(maskBytes, w, h, pose);

        lastGoodHairMask.current = {
          capturedAtMs: timestampMs,
          hairMask: hairCanvas,
          faceSkinMask: skinCanvas,
          naturalHairOverhang,
          width: w,
          height: h,
        };
      } catch {
        // Keep last valid mask if transient segmentation error occurs
      } finally {
        result?.close();
        cadence.current.observeCost(performance.now() - started, timestampMs);
      }

      return cached();
    },
    [nativeMode]
  );

  return {
    status,
    segmentVideoFrame,
  };
}
