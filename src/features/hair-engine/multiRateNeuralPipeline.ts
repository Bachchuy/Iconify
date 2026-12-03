/**
 * P4 — Experimental Multi-Rate Keyframe Neural AR Reconstruction Pipeline.
 *
 * STRICT SCOPE & HONESTY:
 * - Strictly EXPERIMENTAL and OUTSIDE the production live camera pipeline.
 * - Zero paid API calls, zero automatic large model downloads.
 * - Separates 6 distinct pipeline rates:
 *     1. Continuous Camera Rendering (~30–60 Hz)
 *     2. Face Tracking (~15–30 Hz via Web Worker)
 *     3. Hair Segmentation (~10–15 Hz)
 *     4. Occasional Localized ROI Neural Keyframe Reconstruction (~0.5–2 Hz)
 *     5. Cached Keyframe Reconstruction Buffer
 *     6. Per-Frame Temporal Reprojection (affine/translation warp of cached ROI)
 * - Uses a deterministic local patch-fill inpainter (`LOCAL_PATCH_INPAINT_PROXY_NOT_REAL_MIGAN_WEIGHTS`)
 *   to measure localized ROI pixel savings, temporal reprojection latency, cache hit rate,
 *   and reprojection drift on still images and controlled moving-head sequences — WITHOUT
 *   falsely claiming real MI-GAN / neural weights executed in this container.
 */

export interface MultiRateStageSchedule {
  stage:
    | 'camera_render'
    | 'face_tracking'
    | 'hair_segmentation'
    | 'localized_neural_keyframe'
    | 'cached_buffer_lookup'
    | 'temporal_reprojection';
  label: string;
  targetHz: string;
  runsEveryFrame: boolean;
  notes: string;
}

export const MULTI_RATE_PIPELINE_STAGES: MultiRateStageSchedule[] = [
  {
    stage: 'camera_render',
    label: '1. Continuous Camera Rendering',
    targetHz: '30–60 Hz',
    runsEveryFrame: true,
    notes: 'Displays live camera + cached reprojected patch + 3D hair without blocking on neural inference.',
  },
  {
    stage: 'face_tracking',
    label: '2. Face Tracking (Classic Web Worker)',
    targetHz: '15–30 Hz',
    runsEveryFrame: false,
    notes: 'Provides head translation/rotation delta (dx, dy, yaw) driving both 3D hair rig and ROI reprojection.',
  },
  {
    stage: 'hair_segmentation',
    label: '3. Hair & Skin Segmentation',
    targetHz: '10–15 Hz',
    runsEveryFrame: false,
    notes: 'Computes tight protruding-hair mask outside protected face/ears/neck so only minimal ROI is sent to inpainting.',
  },
  {
    stage: 'localized_neural_keyframe',
    label: '4. Occasional Localized ROI Neural Keyframe',
    targetHz: '0.5–2 Hz (on-demand)',
    runsEveryFrame: false,
    notes: 'Triggered ONLY when head translation > threshold, yaw delta > 8°, or mask IoU drops < 0.80. Crops tight ROI instead of full frame.',
  },
  {
    stage: 'cached_buffer_lookup',
    label: '5. Cached Keyframe Patch Buffer',
    targetHz: '30–60 Hz (0 ms copy)',
    runsEveryFrame: true,
    notes: 'Stores last reconstructed background ROI + anchor pose in RAM for instant reuse across intermediate frames.',
  },
  {
    stage: 'temporal_reprojection',
    label: '6. Temporal Reprojection / Optical Flow Warp',
    targetHz: '30–60 Hz (<2 ms)',
    runsEveryFrame: true,
    notes: 'Warps cached ROI by tracked inter-frame delta (and clips strictly to current protruding-hair mask outside protected anatomy).',
  },
];

export interface LocalizedRoiBox {
  x: number;
  y: number;
  w: number;
  h: number;
  pixelArea: number;
  frameAreaRatioPct: number;
  computeSavingsPct: number;
}

export interface MultiRateFrameMeasurement {
  frameIndex: number;
  headShiftX: number;
  headShiftY: number;
  keyframeTriggered: boolean;
  triggerReason: 'initial_keyframe' | 'pose_delta_exceeded' | 'mask_iou_drop' | 'cache_hit_reprojected';
  roiAreaRatioPct: number;
  reprojectionMs: number;
  keyframeProxyMs: number;
  boundarySeamRgb: number;
  protectedLeakagePx: number;
}

export interface MultiRateSequenceReport {
  inferenceEngine: 'LOCAL_PATCH_INPAINT_PROXY_NOT_REAL_MIGAN_WEIGHTS';
  claimsRealTimeNeuralReplacement: false;
  frameWidth: number;
  frameHeight: number;
  totalFrames: number;
  keyframesExecuted: number;
  cacheReprojectionFrames: number;
  cacheHitRatePct: number;
  meanRoiAreaRatioPct: number;
  meanPixelComputeSavingsPct: number;
  meanReprojectionMs: number;
  meanKeyframeProxyMs: number;
  meanBoundarySeamRgb: number;
  maxProtectedLeakagePx: number;
  /** Preview buffers from final frame for visual inspection */
  lastInputRgba: Uint8ClampedArray;
  lastOutputRgba: Uint8ClampedArray;
  lastRoiBox: LocalizedRoiBox;
  frames: MultiRateFrameMeasurement[];
  honestConclusion: string;
}

/**
 * Computes tight bounding box around eligible protruding-hair mask pixels (+ padding).
 */
export function computeLocalizedHairRoi(
  eligibleMask: Uint8Array,
  width: number,
  height: number,
  padPx = 10
): LocalizedRoiBox {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (eligibleMask[row + x] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, w: 0, h: 0, pixelArea: 0, frameAreaRatioPct: 0, computeSavingsPct: 100 };
  }
  const x = Math.max(0, minX - padPx);
  const y = Math.max(0, minY - padPx);
  const x2 = Math.min(width - 1, maxX + padPx);
  const y2 = Math.min(height - 1, maxY + padPx);
  const w = x2 - x + 1;
  const h = y2 - y + 1;
  const pixelArea = w * h;
  const frameArea = Math.max(1, width * height);
  const ratio = Number(((pixelArea / frameArea) * 100).toFixed(2));
  return {
    x,
    y,
    w,
    h,
    pixelArea,
    frameAreaRatioPct: ratio,
    computeSavingsPct: Number(Math.max(0, 100 - ratio).toFixed(2)),
  };
}

/**
 * Deterministic localized boundary-ring horizontal/vertical harmonic fill proxy
 * strictly on the cropped ROI (labeled honestly as NOT real MI-GAN neural weights).
 */
function runLocalPatchInpaintProxyOnRoi(
  frameRgba: Uint8ClampedArray,
  eligibleMask: Uint8Array,
  width: number,
  height: number,
  roi: LocalizedRoiBox
): Uint8ClampedArray {
  const patch = new Uint8ClampedArray(roi.w * roi.h * 4);
  if (roi.w <= 0 || roi.h <= 0) return patch;

  // Initialize patch from frame & locate nearest unmasked left/right/top background anchors per scanline
  for (let ly = 0; ly < roi.h; ly++) {
    const gy = roi.y + ly;
    // Collect unmasked left & right background samples on this row inside ROI
    let leftR = 200;
    let leftG = 200;
    let leftB = 200;
    let hasLeft = false;
    for (let lx = 0; lx < roi.w; lx++) {
      const gx = roi.x + lx;
      const gIdx = gy * width + gx;
      const pOff = (ly * roi.w + lx) * 4;
      const fOff = gIdx * 4;
      if (eligibleMask[gIdx] === 0) {
        patch[pOff] = frameRgba[fOff];
        patch[pOff + 1] = frameRgba[fOff + 1];
        patch[pOff + 2] = frameRgba[fOff + 2];
        patch[pOff + 3] = 255;
        if (!hasLeft) {
          leftR = frameRgba[fOff];
          leftG = frameRgba[fOff + 1];
          leftB = frameRgba[fOff + 2];
          hasLeft = true;
        }
      }
    }

    // Fill masked spans linearly between immediate left and right unmasked neighbors
    let lx = 0;
    while (lx < roi.w) {
      const gIdx = gy * width + (roi.x + lx);
      if (eligibleMask[gIdx] === 0) {
        leftR = frameRgba[gIdx * 4];
        leftG = frameRgba[gIdx * 4 + 1];
        leftB = frameRgba[gIdx * 4 + 2];
        lx++;
        continue;
      }
      const start = lx;
      while (lx < roi.w && eligibleMask[gy * width + (roi.x + lx)] > 0) lx++;
      const end = lx;
      let rightR = leftR;
      let rightG = leftG;
      let rightB = leftB;
      if (end < roi.w) {
        const rIdx = (gy * width + (roi.x + end)) * 4;
        rightR = frameRgba[rIdx];
        rightG = frameRgba[rIdx + 1];
        rightB = frameRgba[rIdx + 2];
      }
      const span = Math.max(1, end - start);
      for (let k = start; k < end; k++) {
        const t = (k - start + 0.5) / span;
        const pOff = (ly * roi.w + k) * 4;
        patch[pOff] = Math.round(leftR * (1 - t) + rightR * t);
        patch[pOff + 1] = Math.round(leftG * (1 - t) + rightG * t);
        patch[pOff + 2] = Math.round(leftB * (1 - t) + rightB * t);
        patch[pOff + 3] = 255;
      }
    }
  }
  return patch;
}

/**
 * Generates a synthetic controlled portrait frame with moving head (dx, dy) and
 * protruding dark hair over a soft textured room wall for reproducible sequence testing.
 */
function renderControlledSequenceFrame(
  width: number,
  height: number,
  headShiftX: number,
  headShiftY: number
): {
  rgba: Uint8ClampedArray;
  eligibleMask: Uint8Array;
  protectedMask: Uint8Array;
} {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const eligibleMask = new Uint8Array(width * height);
  const protectedMask = new Uint8Array(width * height);

  const cx = width * 0.5 + headShiftX;
  const cy = height * 0.47 + headShiftY;
  const faceRx = width * 0.145;
  const faceRy = height * 0.21;
  const hairRx = width * 0.25;
  const hairRy = height * 0.29;
  const safeHeadRx = width * 0.165;
  const safeHeadRy = height * 0.23;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const o = idx * 4;
      // Soft gradient wall background
      const wallR = 205 + Math.round((x / width) * 18 - (y / height) * 12);
      const wallG = 208 + Math.round((x / width) * 12 - (y / height) * 10);
      const wallB = 212 + Math.round((y / height) * 8);
      rgba[o] = wallR;
      rgba[o + 1] = wallG;
      rgba[o + 2] = wallB;
      rgba[o + 3] = 255;

      const dHair = ((x - cx) / hairRx) ** 2 + ((y - (cy - height * 0.03)) / hairRy) ** 2;
      const dFace = ((x - cx) / faceRx) ** 2 + ((y - (cy + height * 0.03)) / faceRy) ** 2;
      const dSafe = ((x - cx) / safeHeadRx) ** 2 + ((y - cy) / safeHeadRy) ** 2;
      const dShoulders = ((x - cx) / (width * 0.30)) ** 2 + ((y - (cy + height * 0.42)) / (height * 0.24)) ** 2;

      if (dHair <= 1.0 && y < cy + height * 0.26) {
        rgba[o] = 28;
        rgba[o + 1] = 26;
        rgba[o + 2] = 32;
        if (dSafe > 1.0 && dShoulders > 1.0) {
          eligibleMask[idx] = 1;
        }
      }
      if (dFace <= 1.0) {
        rgba[o] = 214;
        rgba[o + 1] = 172;
        rgba[o + 2] = 142;
        protectedMask[idx] = 1;
        eligibleMask[idx] = 0;
      } else if (dShoulders <= 1.0) {
        rgba[o] = 52;
        rgba[o + 1] = 58;
        rgba[o + 2] = 72;
        protectedMask[idx] = 1;
        eligibleMask[idx] = 0;
      }
    }
  }
  return { rgba, eligibleMask, protectedMask };
}

/**
 * Runs a reproducible controlled still-image (totalFrames=1) or multi-frame moving-head
 * sequence experiment evaluating keyframe cadence, localized ROI savings, cache hit rate,
 * and temporal reprojection cost.
 */
export function runMultiRateKeyframeSequenceExperiment(options?: {
  width?: number;
  height?: number;
  totalFrames?: number;
  keyframePoseThresholdPx?: number;
}): MultiRateSequenceReport {
  const width = options?.width ?? 240;
  const height = options?.height ?? 180;
  const totalFrames = Math.max(1, options?.totalFrames ?? 24);
  const keyframePoseThresholdPx = options?.keyframePoseThresholdPx ?? 6.5;

  let cachedPatch: Uint8ClampedArray | null = null;
  let cachedRoi: LocalizedRoiBox | null = null;
  let cachedAnchorX = 0;
  let cachedAnchorY = 0;

  let keyframesExecuted = 0;
  let roiRatioSum = 0;
  let reprojectionMsSum = 0;
  let keyframeMsSum = 0;
  let seamSum = 0;
  let maxProtectedLeakagePx = 0;
  const frames: MultiRateFrameMeasurement[] = [];

  let lastInputRgba: Uint8ClampedArray = new Uint8ClampedArray(width * height * 4);
  let lastOutputRgba: Uint8ClampedArray = new Uint8ClampedArray(width * height * 4);
  let lastRoiBox: LocalizedRoiBox = { x: 0, y: 0, w: 0, h: 0, pixelArea: 0, frameAreaRatioPct: 0, computeSavingsPct: 100 };

  for (let f = 0; f < totalFrames; f++) {
    // Smooth sinusoidal head sway across sequence (±11 px horizontal, ±4 px vertical)
    const phase = totalFrames === 1 ? 0 : (f / (totalFrames - 1)) * Math.PI * 2;
    const shiftX = totalFrames === 1 ? 0 : Math.round(Math.sin(phase) * 11);
    const shiftY = totalFrames === 1 ? 0 : Math.round(Math.cos(phase * 0.5) * 3);

    const { rgba, eligibleMask, protectedMask } = renderControlledSequenceFrame(
      width,
      height,
      shiftX,
      shiftY
    );
    const roi = computeLocalizedHairRoi(eligibleMask, width, height, 8);
    const poseDelta = Math.hypot(shiftX - cachedAnchorX, shiftY - cachedAnchorY);

    let keyframeTriggered = false;
    let triggerReason: MultiRateFrameMeasurement['triggerReason'] = 'cache_hit_reprojected';
    let keyframeProxyMs = 0;

    if (!cachedPatch || !cachedRoi) {
      keyframeTriggered = true;
      triggerReason = 'initial_keyframe';
    } else if (poseDelta >= keyframePoseThresholdPx) {
      keyframeTriggered = true;
      triggerReason = 'pose_delta_exceeded';
    }

    if (keyframeTriggered) {
      const tk0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      cachedPatch = runLocalPatchInpaintProxyOnRoi(rgba, eligibleMask, width, height, roi);
      cachedRoi = roi;
      cachedAnchorX = shiftX;
      cachedAnchorY = shiftY;
      keyframeProxyMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - tk0).toFixed(2));
      keyframesExecuted++;
      keyframeMsSum += keyframeProxyMs;
    }

    // Per-frame temporal reprojection of cached ROI into current frame (strictly clipped to eligibleMask)
    const tr0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const out = new Uint8ClampedArray(rgba);
    let leakage = 0;
    let seamDiffSum = 0;
    let seamCount = 0;

    if (cachedPatch && cachedRoi && cachedRoi.w > 0 && cachedRoi.h > 0) {
      // Static background stays locked to world coordinates, so we read directly at (x, y) inside cachedRoi!
      for (let y = roi.y; y < roi.y + roi.h; y++) {
        const row = y * width;
        for (let x = roi.x; x < roi.x + roi.w; x++) {
          const idx = row + x;
          if (eligibleMask[idx] === 0) continue;
          if (protectedMask[idx] > 0) {
            leakage++;
            continue;
          }
          // Sample from cached ROI clamped to cached bounds
          const cx = Math.max(0, Math.min(cachedRoi.w - 1, x - cachedRoi.x));
          const cy = Math.max(0, Math.min(cachedRoi.h - 1, y - cachedRoi.y));
          const pOff = (cy * cachedRoi.w + cx) * 4;
          const oOff = idx * 4;
          out[oOff] = cachedPatch[pOff];
          out[oOff + 1] = cachedPatch[pOff + 1];
          out[oOff + 2] = cachedPatch[pOff + 2];

          // Boundary seam check against immediate unmasked background neighbor
          if (x > 0 && eligibleMask[idx - 1] === 0 && protectedMask[idx - 1] === 0) {
            const nOff = (idx - 1) * 4;
            const d =
              (Math.abs(out[oOff] - rgba[nOff]) +
                Math.abs(out[oOff + 1] - rgba[nOff + 1]) +
                Math.abs(out[oOff + 2] - rgba[nOff + 2])) /
              3;
            seamDiffSum += d;
            seamCount++;
          }
        }
      }
    }

    const reprojectionMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - tr0).toFixed(2));
    const boundarySeamRgb = seamCount > 0 ? Number((seamDiffSum / seamCount).toFixed(2)) : 0;

    if (leakage > maxProtectedLeakagePx) maxProtectedLeakagePx = leakage;
    roiRatioSum += roi.frameAreaRatioPct;
    reprojectionMsSum += reprojectionMs;
    seamSum += boundarySeamRgb;

    frames.push({
      frameIndex: f,
      headShiftX: shiftX,
      headShiftY: shiftY,
      keyframeTriggered,
      triggerReason,
      roiAreaRatioPct: roi.frameAreaRatioPct,
      reprojectionMs,
      keyframeProxyMs,
      boundarySeamRgb,
      protectedLeakagePx: leakage,
    });

    lastInputRgba = rgba;
    lastOutputRgba = out;
    lastRoiBox = roi;
  }

  const cacheReprojectionFrames = totalFrames - keyframesExecuted;
  const meanRoiAreaRatioPct = Number((roiRatioSum / totalFrames).toFixed(2));
  const meanPixelComputeSavingsPct = Number(Math.max(0, 100 - meanRoiAreaRatioPct).toFixed(2));

  return {
    inferenceEngine: 'LOCAL_PATCH_INPAINT_PROXY_NOT_REAL_MIGAN_WEIGHTS',
    claimsRealTimeNeuralReplacement: false,
    frameWidth: width,
    frameHeight: height,
    totalFrames,
    keyframesExecuted,
    cacheReprojectionFrames,
    cacheHitRatePct: Number(((cacheReprojectionFrames / totalFrames) * 100).toFixed(1)),
    meanRoiAreaRatioPct,
    meanPixelComputeSavingsPct,
    meanReprojectionMs: Number((reprojectionMsSum / totalFrames).toFixed(2)),
    meanKeyframeProxyMs: Number((keyframeMsSum / Math.max(1, keyframesExecuted)).toFixed(2)),
    meanBoundarySeamRgb: Number((seamSum / totalFrames).toFixed(2)),
    maxProtectedLeakagePx,
    lastInputRgba,
    lastOutputRgba,
    lastRoiBox,
    frames,
    honestConclusion:
      `Localized ROI cropping cuts inpainted area to ~${meanRoiAreaRatioPct}% of the frame (${meanPixelComputeSavingsPct}% pixel reduction) and keyframe caching avoids re-running inference on ${cacheReprojectionFrames}/${totalFrames} frames. However, this harness uses a deterministic local patch proxy (NOT real MI-GAN ONNX weights); real-time neural hair replacement remains UNCLAIMED until actual WebGPU model execution + live temporal stability are measured on target GPUs.`,
  };
}
