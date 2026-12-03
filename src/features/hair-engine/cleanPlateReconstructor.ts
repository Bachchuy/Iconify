/**
 * Experimental A — Fixed-Webcam Background Clean-Plate Reconstruction Prototype.
 *
 * STRICT SCIENTIFIC HONESTY:
 * - Only reconstructs BACKGROUND pixels behind protruding natural hair that lie
 *   strictly OUTSIDE the estimated target head/scalp silhouette and strictly OUTSIDE
 *   protected face-skin, ear, eye, neck, and clothing regions.
 * - NEVER claims to reconstruct hidden scalp, ears, forehead skin, or neck behind hair.
 * - Detects camera movement, lighting drift, and unreliable background registration
 *   using peripheral static anchor patches and automatically DISABLES reconstruction
 *   whenever registration confidence drops below threshold.
 * - Pure RGBA buffer implementation so it is both browser-runnable in real time and
 *   unit-tested in Node with zero mocked metrics.
 */

export interface CleanPlateEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface CleanPlateRegistrationMetrics {
  /** Mean absolute RGB diff across peripheral static anchor patches [0..255] */
  backgroundDriftRgb: number;
  /** Structural edge shift score [0..1] detecting camera bump / translation */
  cameraShiftScore: number;
  /** Overall registration confidence [0..1] */
  confidence: number;
  /** Explicit status explaining whether reconstruction is safely enabled */
  status: 'reliable' | 'disabled_camera_moved' | 'disabled_scene_changed' | 'disabled_no_plate';
  reason: string;
}

export interface CleanPlateReconstructionResult {
  outputRgba: Uint8ClampedArray;
  /** Debug mask RGBA: cyan = reconstructed bg, green = protected skin/clothing, red = rejected hair inside head */
  debugMaskRgba: Uint8ClampedArray;
  registration: CleanPlateRegistrationMetrics;
  reconstructionActive: boolean;
  reconstructedPixelCount: number;
  reconstructedPct: number;
  /** Protected region pixels touched (MUST always be 0!) */
  protectedRegionLeakagePx: number;
  /** Mean RGB step across the seam between reconstructed background and untouched original background */
  boundaryErrorRgb: number;
  processingMs: number;
  /** Hard scope disclosure */
  reconstructsHiddenAnatomy: false;
}

export interface CleanPlateConfig {
  /** Minimum hair mask probability [0..1] to consider a pixel as natural hair */
  hairThreshold: number;
  /** Minimum registration confidence [0..1] required to enable reconstruction */
  minRegistrationConfidence: number;
  /** Feather radius in pixels at the outer hair-to-background seam (0..2) */
  seamFeather: number;
  /** Margin factor expanding the protected head+ear silhouette to prevent ear/skin clipping */
  headProtectionMargin: number;
}

export const DEFAULT_CLEAN_PLATE_CONFIG: CleanPlateConfig = {
  hairThreshold: 0.42,
  minRegistrationConfidence: 0.72,
  seamFeather: 1,
  headProtectionMargin: 1.08,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Evaluates fixed-webcam background registration by comparing static peripheral border patches
 * (top-left, top-right, mid-left, mid-right away from the central person torso/head)
 * between the live frame and the user-captured empty clean plate.
 */
export function evaluateCleanPlateRegistration(params: {
  liveRgba: Uint8ClampedArray | Uint8Array;
  cleanPlateRgba: Uint8ClampedArray | Uint8Array | null;
  width: number;
  height: number;
  /** Optional exclusion mask (hair + face + clothing > 0.25) so foreground never pollutes anchor check */
  foregroundMask?: Float32Array | null;
}): CleanPlateRegistrationMetrics {
  const { liveRgba, cleanPlateRgba, width, height, foregroundMask } = params;
  if (!cleanPlateRgba || cleanPlateRgba.length !== liveRgba.length || width < 16 || height < 16) {
    return {
      backgroundDriftRgb: 255,
      cameraShiftScore: 1,
      confidence: 0,
      status: 'disabled_no_plate',
      reason: 'No clean-plate background captured. Explicit user capture is required.',
    };
  }

  // Sample 4 peripheral anchor zones (upper-left, upper-right, mid-left, mid-right edges)
  const zones = [
    { x0: 2, y0: 2, x1: Math.floor(width * 0.2), y1: Math.floor(height * 0.28) },
    { x0: Math.floor(width * 0.8), y0: 2, x1: width - 2, y1: Math.floor(height * 0.28) },
    { x0: 2, y0: Math.floor(height * 0.3), x1: Math.floor(width * 0.14), y1: Math.floor(height * 0.62) },
    { x0: Math.floor(width * 0.86), y0: Math.floor(height * 0.3), x1: width - 2, y1: Math.floor(height * 0.62) },
  ];

  let diffSum = 0;
  let liveLumaSum = 0;
  let plateLumaSum = 0;
  const liveLumas: number[] = [];
  const plateLumas: number[] = [];
  let samples = 0;

  for (const z of zones) {
    for (let y = z.y0; y < z.y1; y += 2) {
      for (let x = z.x0; x < z.x1; x += 2) {
        const idx = y * width + x;
        if (foregroundMask && foregroundMask[idx] > 0.25) continue;
        const o = idx * 4;
        const dr = Math.abs(liveRgba[o] - cleanPlateRgba[o]);
        const dg = Math.abs(liveRgba[o + 1] - cleanPlateRgba[o + 1]);
        const db = Math.abs(liveRgba[o + 2] - cleanPlateRgba[o + 2]);
        diffSum += (dr + dg + db) / 3;

        const liveLuma = 0.299 * liveRgba[o] + 0.587 * liveRgba[o + 1] + 0.114 * liveRgba[o + 2];
        const plateLuma =
          0.299 * cleanPlateRgba[o] + 0.587 * cleanPlateRgba[o + 1] + 0.114 * cleanPlateRgba[o + 2];
        liveLumaSum += liveLuma;
        plateLumaSum += plateLuma;
        liveLumas.push(liveLuma);
        plateLumas.push(plateLuma);
        samples++;
      }
    }
  }

  if (samples < 24) {
    return {
      backgroundDriftRgb: 255,
      cameraShiftScore: 1,
      confidence: 0,
      status: 'disabled_scene_changed',
      reason: 'Insufficient visible background anchor pixels to verify camera stability.',
    };
  }

  const meanLiveLuma = liveLumaSum / samples;
  const meanPlateLuma = plateLumaSum / samples;
  let zeroMeanStructDiffSum = 0;
  for (let i = 0; i < samples; i++) {
    zeroMeanStructDiffSum += Math.abs(
      (liveLumas[i] - meanLiveLuma) - (plateLumas[i] - meanPlateLuma)
    );
  }
  const zeroMeanStructDiff = zeroMeanStructDiffSum / samples;

  const backgroundDriftRgb = Number((diffSum / samples).toFixed(2));
  // Zero-mean structural difference is ~0 under pure global lighting drift, and spikes on camera translation/bump
  const cameraShiftScore = Number(clamp(zeroMeanStructDiff / 16, 0, 1).toFixed(3));

  const driftPenalty = clamp((backgroundDriftRgb - 3) / 26, 0, 1);
  const shiftPenalty = clamp((cameraShiftScore - 0.08) / 0.32, 0, 1);
  const confidence = Number(clamp(1 - Math.max(driftPenalty, shiftPenalty * 1.15), 0, 1).toFixed(3));

  if (cameraShiftScore > 0.22) {
    return {
      backgroundDriftRgb,
      cameraShiftScore,
      confidence,
      status: 'disabled_camera_moved',
      reason: `Camera movement / structural misalignment detected (shift=${cameraShiftScore}). Reconstruction disabled to prevent ghosting.`,
    };
  }

  if (backgroundDriftRgb > 16 || confidence < 0.72) {
    return {
      backgroundDriftRgb,
      cameraShiftScore,
      confidence,
      status: 'disabled_scene_changed',
      reason: `Scene lighting or background changed (drift=${backgroundDriftRgb} RGB). Recapture empty clean plate to re-enable.`,
    };
  }

  return {
    backgroundDriftRgb,
    cameraShiftScore,
    confidence,
    status: 'reliable',
    reason: `Fixed-webcam clean plate aligned (drift=${backgroundDriftRgb} RGB, shift=${cameraShiftScore}).`,
  };
}

/**
 * Performs isolated background-only clean-plate reconstruction for protruding natural hair.
 *
 * Eligibility rule for every pixel (x, y):
 *   1. Registration confidence >= minRegistrationConfidence
 *   2. hairProb[idx] >= hairThreshold
 *   3. protectedMask[idx] < 0.08 (face skin, ears, eyes, neck, clothing are 100% protected!)
 *   4. (x, y) lies STRICTLY OUTSIDE targetHeadEllipse (scaled by headProtectionMargin)
 *
 * Pixels failing ANY rule are copied verbatim from `liveRgba`.
 */
export function reconstructHairBackgroundFromCleanPlate(params: {
  liveRgba: Uint8ClampedArray | Uint8Array;
  cleanPlateRgba: Uint8ClampedArray | Uint8Array | null;
  width: number;
  height: number;
  /** Natural hair segmentation probability [0..1] per pixel */
  hairMask: Float32Array;
  /** Protected pixels mask [0..1] covering face-skin, ears, eyes, neck & clothing */
  protectedMask: Float32Array;
  /** Estimated target cranium + ear-safe silhouette (reconstruction strictly forbidden inside!) */
  targetHeadEllipse: CleanPlateEllipse;
  config?: Partial<CleanPlateConfig>;
}): CleanPlateReconstructionResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const {
    liveRgba,
    cleanPlateRgba,
    width,
    height,
    hairMask,
    protectedMask,
    targetHeadEllipse,
  } = params;
  const cfg: CleanPlateConfig = { ...DEFAULT_CLEAN_PLATE_CONFIG, ...(params.config || {}) };
  const totalPixels = width * height;

  // Build foreground mask for registration check so user silhouette doesn't pollute background anchor diff
  const fgMask = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    fgMask[i] = Math.max(hairMask[i] || 0, protectedMask[i] || 0);
  }

  const registration = evaluateCleanPlateRegistration({
    liveRgba,
    cleanPlateRgba,
    width,
    height,
    foregroundMask: fgMask,
  });

  const outputRgba = new Uint8ClampedArray(liveRgba);
  const debugMaskRgba = new Uint8ClampedArray(totalPixels * 4);

  const canReconstruct =
    Boolean(cleanPlateRgba) &&
    registration.status === 'reliable' &&
    registration.confidence >= cfg.minRegistrationConfidence;

  const rxSafe = Math.max(4, targetHeadEllipse.rx * cfg.headProtectionMargin);
  const rySafe = Math.max(4, targetHeadEllipse.ry * cfg.headProtectionMargin);

  // Pass 1: binary eligibility map
  const eligible = new Float32Array(totalPixels);
  for (let y = 0; y < height; y++) {
    const dyNorm = (y - targetHeadEllipse.cy) / rySafe;
    const dy2 = dyNorm * dyNorm;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const prot = protectedMask[idx] || 0;
      const hair = hairMask[idx] || 0;
      const dxNorm = (x - targetHeadEllipse.cx) / rxSafe;
      const insideTargetHead = dxNorm * dxNorm + dy2 <= 1.0;

      const dOff = idx * 4;
      if (prot >= 0.08) {
        // Green = strictly protected face/ear/eye/clothing pixel
        debugMaskRgba[dOff] = 16;
        debugMaskRgba[dOff + 1] = 185;
        debugMaskRgba[dOff + 2] = 129;
        debugMaskRgba[dOff + 3] = 180;
        continue;
      }

      if (hair >= cfg.hairThreshold) {
        if (insideTargetHead) {
          // Red = hair inside target head/scalp (NEVER replaced — would require scalp/ear inpainting!)
          debugMaskRgba[dOff] = 244;
          debugMaskRgba[dOff + 1] = 63;
          debugMaskRgba[dOff + 2] = 94;
          debugMaskRgba[dOff + 3] = 200;
        } else {
          // Eligible background-only protruding hair pixel:
          // High-confidence outer hair gets clean 1.0 background replacement to prevent dark halo seams;
          // partial-alpha fringe (hairThreshold..0.65) ramps smoothly.
          eligible[idx] =
            hair >= 0.65
              ? 1.0
              : clamp((hair - cfg.hairThreshold) / (0.65 - cfg.hairThreshold + 0.001), 0.35, 1.0);
          debugMaskRgba[dOff] = 56;
          debugMaskRgba[dOff + 1] = 189;
          debugMaskRgba[dOff + 2] = 248;
          debugMaskRgba[dOff + 3] = canReconstruct ? 225 : 90;
        }
      } else {
        debugMaskRgba[dOff] = 15;
        debugMaskRgba[dOff + 1] = 23;
        debugMaskRgba[dOff + 2] = 42;
        debugMaskRgba[dOff + 3] = 140;
      }
    }
  }

  let reconstructedPixelCount = 0;
  let protectedRegionLeakagePx = 0;
  let boundaryDeltaSum = 0;
  let boundarySamples = 0;

  if (canReconstruct && cleanPlateRgba) {
    // Optional 1px seam feathering ONLY on semi-transparent outer fringe (never erode solid hair interior or touch protected pixels)
    const blendWeights = new Float32Array(eligible);
    if (cfg.seamFeather >= 1) {
      for (let y = 1; y < height - 1; y++) {
        const dyNorm = (y - targetHeadEllipse.cy) / rySafe;
        const dy2 = dyNorm * dyNorm;
        for (let x = 1; x < width - 1; x++) {
          const idx = y * width + x;
          if ((protectedMask[idx] || 0) >= 0.08) continue;
          const dxNorm = (x - targetHeadEllipse.cx) / rxSafe;
          if (dxNorm * dxNorm + dy2 <= 1.0) continue;
          const e = eligible[idx];
          if (e > 0 && e < 0.99) {
            const avg =
              (e * 4 +
                eligible[idx - 1] +
                eligible[idx + 1] +
                eligible[idx - width] +
                eligible[idx + width]) /
              8;
            blendWeights[idx] = avg;
          }
        }
      }
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const w = blendWeights[idx];
        if (w <= 0.01) continue;

        // Hard safety assertion: never touch any protected pixel
        if ((protectedMask[idx] || 0) >= 0.08) {
          protectedRegionLeakagePx++;
          continue;
        }

        const o = idx * 4;
        outputRgba[o] = Math.round(liveRgba[o] * (1 - w) + cleanPlateRgba[o] * w);
        outputRgba[o + 1] = Math.round(liveRgba[o + 1] * (1 - w) + cleanPlateRgba[o + 1] * w);
        outputRgba[o + 2] = Math.round(liveRgba[o + 2] * (1 - w) + cleanPlateRgba[o + 2] * w);
        outputRgba[o + 3] = 255;
        reconstructedPixelCount++;

        // Measure boundary seam delta against adjacent untouched non-hair background pixels
        if (x > 0 && x < width - 1 && y > 0 && y < height - 1) {
          const neighbors = [idx - 1, idx + 1, idx - width, idx + width];
          for (const nIdx of neighbors) {
            if (blendWeights[nIdx] <= 0.01 && (protectedMask[nIdx] || 0) < 0.08 && (hairMask[nIdx] || 0) < cfg.hairThreshold) {
              const no = nIdx * 4;
              const seamErr =
                (Math.abs(outputRgba[o] - outputRgba[no]) +
                  Math.abs(outputRgba[o + 1] - outputRgba[no + 1]) +
                  Math.abs(outputRgba[o + 2] - outputRgba[no + 2])) /
                3;
              boundaryDeltaSum += seamErr;
              boundarySamples++;
              break;
            }
          }
        }
      }
    }
  }

  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  return {
    outputRgba,
    debugMaskRgba,
    registration,
    reconstructionActive: canReconstruct && reconstructedPixelCount > 0,
    reconstructedPixelCount,
    reconstructedPct: Number(((reconstructedPixelCount / Math.max(1, totalPixels)) * 100).toFixed(2)),
    protectedRegionLeakagePx,
    boundaryErrorRgb: boundarySamples > 0 ? Number((boundaryDeltaSum / boundarySamples).toFixed(2)) : 0,
    processingMs: Number(elapsed.toFixed(2)),
    reconstructsHiddenAnatomy: false,
  };
}

/**
 * Deterministic synthetic fixed-webcam fixture (structured studio background + person with long
 * protruding dark hair + optional camera shift or lighting drift) for reproducible Lab testing
 * and Node unit tests.
 */
export function buildSyntheticCleanPlateScenario(opts: {
  width: number;
  height: number;
  cameraShiftPx?: number;
  lightingDriftRgb?: number;
  hairJitterPx?: number;
}): {
  cleanPlateRgba: Uint8ClampedArray;
  liveRgba: Uint8ClampedArray;
  hairMask: Float32Array;
  protectedMask: Float32Array;
  targetHeadEllipse: CleanPlateEllipse;
} {
  const { width, height, cameraShiftPx = 0, lightingDriftRgb = 0, hairJitterPx = 0 } = opts;
  const cleanPlateRgba = new Uint8ClampedArray(width * height * 4);
  const liveRgba = new Uint8ClampedArray(width * height * 4);
  const hairMask = new Float32Array(width * height);
  const protectedMask = new Float32Array(width * height);

  const bgColorAt = (x: number, y: number): [number, number, number] => {
    // Architectural bookshelf / studio wall vertical stripes & subtle gradient
    const stripe = Math.floor(x / 24) % 2 === 0 ? 10 : -8;
    const shelf = y % 48 < 4 ? -28 : 0;
    const r = clamp(214 + stripe + shelf - Math.round((y / height) * 24), 40, 245);
    const g = clamp(210 + stripe + shelf - Math.round((y / height) * 20), 40, 245);
    const b = clamp(202 + stripe + shelf - Math.round((y / height) * 14), 40, 245);
    return [r, g, b];
  };

  const cx = width * 0.5;
  const headCy = height * 0.42;
  const headRx = width * 0.16;
  const headRy = height * 0.21;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const o = idx * 4;
      const [pr, pg, pb] = bgColorAt(x, y);
      cleanPlateRgba[o] = pr;
      cleanPlateRgba[o + 1] = pg;
      cleanPlateRgba[o + 2] = pb;
      cleanPlateRgba[o + 3] = 255;

      // Live background (with optional simulated camera shift or lighting drift)
      const [lr0, lg0, lb0] = bgColorAt(x + cameraShiftPx, y);
      let r = clamp(lr0 + lightingDriftRgb, 0, 255);
      let g = clamp(lg0 + lightingDriftRgb, 0, 255);
      let b = clamp(lb0 + lightingDriftRgb, 0, 255);

      const dxHead = (x - cx) / headRx;
      const dyHead = (y - headCy) / headRy;
      const inFace = dxHead * dxHead + dyHead * dyHead <= 1.0;

      // Ears (protected!)
      const inLeftEar =
        Math.hypot((x - (cx - headRx * 0.98)) / (headRx * 0.16), (y - headCy) / (headRy * 0.24)) <= 1;
      const inRightEar =
        Math.hypot((x - (cx + headRx * 0.98)) / (headRx * 0.16), (y - headCy) / (headRy * 0.24)) <= 1;

      // Neck & shoulders clothing (protected!)
      const inNeck = Math.abs(x - cx) <= headRx * 0.38 && y >= headCy + headRy * 0.85 && y <= height * 0.72;
      const inShoulders =
        Math.hypot((x - cx) / (width * 0.34), (y - height * 0.96) / (height * 0.27)) <= 1.0;

      // Voluminous long dark hair extending well beyond target short-hair cranium onto background
      const dxHair = (x - (cx + hairJitterPx)) / (headRx * 1.62);
      const dyHair = (y - (headCy + headRy * 0.18)) / (headRy * 1.48);
      const inLongHair =
        dxHair * dxHair + dyHair * dyHair <= 1.0 &&
        y >= headCy - headRy * 1.32 &&
        y <= headCy + headRy * 1.55;

      if (inShoulders) {
        r = 44;
        g = 52;
        b = 64;
        protectedMask[idx] = 1;
      } else if (inLongHair && !inFace && !inLeftEar && !inRightEar && !inNeck) {
        r = 26;
        g = 24;
        b = 28;
        hairMask[idx] = 0.95;
      }

      if (inNeck) {
        r = 205;
        g = 166;
        b = 142;
        protectedMask[idx] = 1;
      }
      if (inLeftEar || inRightEar || inFace) {
        r = 216;
        g = 176;
        b = 150;
        protectedMask[idx] = 1;
        // Upper forehead hair cap inside face/head ellipse
        if (y < headCy - headRy * 0.58) {
          r = 28;
          g = 25;
          b = 29;
          hairMask[idx] = 0.92;
          protectedMask[idx] = 0; // inside targetHeadEllipse so still protected by geometry rule!
        }
      }

      liveRgba[o] = r;
      liveRgba[o + 1] = g;
      liveRgba[o + 2] = b;
      liveRgba[o + 3] = 255;
    }
  }

  return {
    cleanPlateRgba,
    liveRgba,
    hairMask,
    protectedMask,
    targetHeadEllipse: {
      cx,
      cy: headCy - headRy * 0.04,
      rx: headRx * 1.04,
      ry: headRy * 1.04,
    },
  };
}

/**
 * Computes temporal mask IoU stability across a sequence of jittered hair frames.
 */
export function computeMaskTemporalIou(maskA: Uint8ClampedArray, maskB: Uint8ClampedArray): number {
  let intersection = 0;
  let union = 0;
  const total = Math.min(maskA.length, maskB.length) / 4;
  for (let i = 0; i < total; i++) {
    // Cyan channel (B > 200 && R < 80) indicates reconstructed pixels in debugMaskRgba
    const aOn = maskA[i * 4 + 2] > 200 && maskA[i * 4] < 80;
    const bOn = maskB[i * 4 + 2] > 200 && maskB[i * 4] < 80;
    if (aOn && bOn) intersection++;
    if (aOn || bOn) union++;
  }
  return union > 0 ? Number((intersection / union).toFixed(3)) : 1;
}
