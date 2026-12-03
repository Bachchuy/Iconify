/**
 * Workstream A — Professional Hair Asset Pipeline, Alpha-Edge Decontamination,
 * Independent 11-Parameter Anatomical Fitting, Natural Hair Incompatibility Detection,
 * and Multi-Layer 2.5D Pose-Aware Compositing.
 *
 * Strictly honest classification:
 * - Rendering architecture: 'multi_layer_2_5d_pose_aware' (separate front crown + left/right temple layers).
 * - NOT volumetric 3D strand hair and NOT real-time full hairstyle replacement / inpainting.
 * - Pure deterministic algorithms live here so they are unit-tested in Node and shared with AR Lab & Live Studio.
 */

export type HairRenderClassification = 'multi_layer_2_5d_pose_aware';

export type PresetQaStatus = 'VERIFIED_STUDIO' | 'EXPERIMENTAL' | 'FAILED_HUMAN_VISUAL_QA';

export type HairDebugViewMode =
  | 'raw_camera'
  | 'source_asset'
  | 'alpha_mask'
  | 'hair_segmentation'
  | 'scalp_proxy'
  | 'hairline_anchors'
  | 'occlusion'
  | 'final_composite';

export interface HairLayerAssetSpec {
  id: 'front_crown' | 'left_temple' | 'right_temple';
  label: string;
  imageUrl: string;
  width: number;
  height: number;
  anchor: 'forehead_center' | 'left_temple' | 'right_temple';
  pivotX: number;
  pivotY: number;
  zOrder: number;
  occludableBySkull: boolean;
}

export interface HairAssetSpec {
  assetId: string;
  characterId: string;
  version: string;
  renderClassification: HairRenderClassification;
  qaStatus: PresetQaStatus;
  qaStatusNote: string;
  alphaMode: 'straight_decontaminated';
  combinedFallbackUrl: string;
  layers: readonly HairLayerAssetSpec[];
  hairlineControlPointsNorm: readonly { x: number; y: number }[];
  occlusionMeta: {
    skullInsetRatio: number;
    farTempleFadeStartYawDeg: number;
    farTempleFadeEndYawDeg: number;
  };
}

/**
 * Versioned 11+ independent anatomical fitting & compositing parameters.
 * Default public presets ship calibrated out-of-the-box; Developer Hair Asset Editor
 * can live-tune and export/import versioned JSON profiles.
 */
export interface HairAssetCalibrationProfile {
  schemaVersion: '2.0';
  characterId: string;
  assetId: string;
  /** Independent crown vertical height multiplier [0.60..1.30] */
  crownHeight: number;
  /** Independent cranial horizontal width multiplier relative to temple span [0.85..1.30] */
  cranialWidth: number;
  /** Forehead clearance above upper brow/glabella in face-height units [-0.15..0.18] */
  foreheadClearance: number;
  /** Vertical hairline position fine offset [-0.15..0.15] */
  hairlinePositionY: number;
  /** Hairline arch curvature adjustment [-0.25..0.25] */
  hairlineCurvature: number;
  /** Independent left temple horizontal offset [-0.20..0.20] */
  leftTempleOffsetX: number;
  /** Independent right temple horizontal offset [-0.20..0.20] */
  rightTempleOffsetX: number;
  /** Left/right comb-over asymmetry horizontal bias [-0.20..0.20] */
  asymmetryBias: number;
  /** Sideburn length & taper coverage [0.0..1.0] */
  sideburnCoverage: number;
  /** Rear crown depth volume [0.0..1.0] */
  rearHairVolume: number;
  /** Occlusion depth bias relative to skull surface [-0.20..0.20] */
  assetDepth: number;
  /** Additional asset orientation roll offset in degrees [-15..15] */
  headPoseOffsetDeg: number;
  /** Forehead & temple hairline alpha feather softness [0.0..1.0] */
  edgeSoftness: number;
  /** Ambient exposure & white-balance adaptation strength [0.0..1.0] */
  lightingAdapt: number;
  /** Optical sharpness matching to webcam MTF [0.0=soft webcam..1.0=crisp source] */
  textureSharpness: number;
}

export const TRUMP_COMBOVER_ASSET_SPEC: HairAssetSpec = {
  assetId: 'trump-combover-v2-multilayer',
  characterId: 'donald-trump',
  version: '2.0.0',
  renderClassification: 'multi_layer_2_5d_pose_aware',
  qaStatus: 'FAILED_HUMAN_VISUAL_QA',
  qaStatusNote:
    'Demoted from Studio Reference after physical webcam QA failure. Replacement multi-layer asymmetric comb-over awaits live human webcam sign-off.',
  alphaMode: 'straight_decontaminated',
  combinedFallbackUrl: '/ar-assets/trump-hair.webp',
  layers: [
    {
      id: 'left_temple',
      label: 'Left Tapered Temple & Side-Part Root',
      imageUrl: '/ar-assets/trump-combover-left.webp',
      width: 640,
      height: 512,
      anchor: 'left_temple',
      pivotX: 0.25,
      pivotY: 0.62,
      zOrder: 1,
      occludableBySkull: true,
    },
    {
      id: 'right_temple',
      label: 'Right Swept Temple & Taper',
      imageUrl: '/ar-assets/trump-combover-right.webp',
      width: 640,
      height: 512,
      anchor: 'right_temple',
      pivotX: 0.76,
      pivotY: 0.62,
      zOrder: 2,
      occludableBySkull: true,
    },
    {
      id: 'front_crown',
      label: 'Front Asymmetric Swept Comb-Over Crown',
      imageUrl: '/ar-assets/trump-combover-front.webp',
      width: 640,
      height: 512,
      anchor: 'forehead_center',
      pivotX: 0.5,
      pivotY: 0.63,
      zOrder: 3,
      occludableBySkull: false,
    },
  ],
  hairlineControlPointsNorm: [
    { x: 0.16, y: 0.68 },
    { x: 0.23, y: 0.57 },
    { x: 0.36, y: 0.60 },
    { x: 0.52, y: 0.59 },
    { x: 0.68, y: 0.61 },
    { x: 0.80, y: 0.70 },
  ],
  occlusionMeta: {
    skullInsetRatio: 0.92,
    farTempleFadeStartYawDeg: 14,
    farTempleFadeEndYawDeg: 38,
  },
};

export const DEFAULT_TRUMP_HAIR_CALIBRATION: HairAssetCalibrationProfile = {
  schemaVersion: '2.0',
  characterId: 'donald-trump',
  assetId: TRUMP_COMBOVER_ASSET_SPEC.assetId,
  crownHeight: 0.94,
  cranialWidth: 1.0,
  foreheadClearance: 0.0,
  hairlinePositionY: 0.035,
  hairlineCurvature: 0.04,
  leftTempleOffsetX: 0.0,
  rightTempleOffsetX: 0.0,
  asymmetryBias: 0.0,
  sideburnCoverage: 0.52,
  rearHairVolume: 0.12,
  assetDepth: 0.02,
  headPoseOffsetDeg: 0,
  edgeSoftness: 0.42,
  lightingAdapt: 0.72,
  textureSharpness: 0.62,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function sanitizeHairCalibrationProfile(
  raw: Partial<HairAssetCalibrationProfile> | null | undefined,
  base: HairAssetCalibrationProfile = DEFAULT_TRUMP_HAIR_CALIBRATION
): HairAssetCalibrationProfile {
  const num = (v: unknown, fallback: number, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;

  return {
    schemaVersion: '2.0',
    characterId: typeof raw?.characterId === 'string' && raw.characterId ? raw.characterId : base.characterId,
    assetId: typeof raw?.assetId === 'string' && raw.assetId ? raw.assetId : base.assetId,
    crownHeight: num(raw?.crownHeight, base.crownHeight, 0.55, 1.35),
    cranialWidth: num(raw?.cranialWidth, base.cranialWidth, 0.8, 1.35),
    foreheadClearance: num(raw?.foreheadClearance, base.foreheadClearance, -0.18, 0.22),
    hairlinePositionY: num(raw?.hairlinePositionY, base.hairlinePositionY, -0.2, 0.2),
    hairlineCurvature: num(raw?.hairlineCurvature, base.hairlineCurvature, -0.3, 0.35),
    leftTempleOffsetX: num(raw?.leftTempleOffsetX, base.leftTempleOffsetX, -0.25, 0.25),
    rightTempleOffsetX: num(raw?.rightTempleOffsetX, base.rightTempleOffsetX, -0.25, 0.25),
    asymmetryBias: num(raw?.asymmetryBias, base.asymmetryBias, -0.25, 0.25),
    sideburnCoverage: num(raw?.sideburnCoverage, base.sideburnCoverage, 0, 1),
    rearHairVolume: num(raw?.rearHairVolume, base.rearHairVolume, 0, 1),
    assetDepth: num(raw?.assetDepth, base.assetDepth, -0.2, 0.2),
    headPoseOffsetDeg: num(raw?.headPoseOffsetDeg, base.headPoseOffsetDeg, -18, 18),
    edgeSoftness: num(raw?.edgeSoftness, base.edgeSoftness, 0, 1),
    lightingAdapt: num(raw?.lightingAdapt, base.lightingAdapt, 0, 1),
    textureSharpness: num(raw?.textureSharpness, base.textureSharpness, 0, 1),
  };
}

export function serializeHairCalibrationProfile(profile: HairAssetCalibrationProfile): string {
  return JSON.stringify(sanitizeHairCalibrationProfile(profile), null, 2);
}

export function parseHairCalibrationProfile(
  jsonText: string
): { ok: true; profile: HairAssetCalibrationProfile } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Profile JSON must be an object.' };
    }
    const candidate = parsed.calibration && typeof parsed.calibration === 'object' ? parsed.calibration : parsed;
    if (candidate.schemaVersion && candidate.schemaVersion !== '2.0') {
      return { ok: false, error: `Unsupported calibration schemaVersion: ${String(candidate.schemaVersion)}` };
    }
    return {
      ok: true,
      profile: sanitizeHairCalibrationProfile(candidate),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

export interface AlphaEdgeAuditReport {
  width: number;
  height: number;
  opaquePixels: number;
  semiTransparentPixels: number;
  yellowGreenContaminatedBoundaryPixels: number;
  yellowGreenBoundaryPct: number;
  whiteHaloBoundaryPixels: number;
  whiteHaloBoundaryPct: number;
  lrSymmetryRatio: number;
  passed: boolean;
  notes: string;
}

/**
 * Pure pixel-level audit measuring alpha-boundary chroma/halo contamination
 * and left-right silhouette symmetry. Used both in Node tests and asset build verification.
 */
export function auditAlphaEdgeContamination(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): AlphaEdgeAuditReport {
  let opaquePixels = 0;
  let semiTransparentPixels = 0;
  let yellowGreenContaminatedBoundaryPixels = 0;
  let whiteHaloBoundaryPixels = 0;
  let leftMass = 0;
  let rightMass = 0;

  const midX = width * 0.5;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      const a = rgba[o + 3];

      if (a > 20) {
        if (x < midX) leftMass++;
        else rightMass++;
      }

      if (a >= 240) {
        opaquePixels++;
      } else if (a > 5) {
        semiTransparentPixels++;
        // Yellow-green chroma-key spill check (G unusually close to or exceeding R while B is low)
        if (g > r * 0.9 && g > b * 1.45 && g > 85) {
          yellowGreenContaminatedBoundaryPixels++;
        }
        // Un-decontaminated white-screen halo check (bright neutral white fringe on semi-transparent edges)
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        if (minC > 224 && maxC - minC < 22) {
          whiteHaloBoundaryPixels++;
        }
      }
    }
  }

  const yellowGreenBoundaryPct =
    semiTransparentPixels > 0
      ? Number(((yellowGreenContaminatedBoundaryPixels / semiTransparentPixels) * 100).toFixed(2))
      : 0;
  const whiteHaloBoundaryPct =
    semiTransparentPixels > 0
      ? Number(((whiteHaloBoundaryPixels / semiTransparentPixels) * 100).toFixed(2))
      : 0;
  const lrSymmetryRatio =
    Math.max(leftMass, rightMass) > 0
      ? Number((Math.min(leftMass, rightMass) / Math.max(leftMass, rightMass)).toFixed(3))
      : 1;

  const passed =
    opaquePixels > 0 &&
    yellowGreenBoundaryPct <= 1.0 &&
    whiteHaloBoundaryPct <= 2.5;

  return {
    width,
    height,
    opaquePixels,
    semiTransparentPixels,
    yellowGreenContaminatedBoundaryPixels,
    yellowGreenBoundaryPct,
    whiteHaloBoundaryPixels,
    whiteHaloBoundaryPct,
    lrSymmetryRatio,
    passed,
    notes: passed
      ? `Clean decontaminated straight-alpha boundary (${yellowGreenBoundaryPct}% green spill, ${whiteHaloBoundaryPct}% white halo).`
      : `Contaminated alpha edge detected (${yellowGreenBoundaryPct}% yellow-green spill, ${whiteHaloBoundaryPct}% white halo).`,
  };
}

/**
 * Pure white-backdrop studio hair matting + mathematical RGB alpha-edge decontamination.
 *
 * 1. Estimates soft foreground alpha from a clean white studio backdrop while preserving wispy strands.
 * 2. Unmultiplies white background color out of semi-transparent edge pixels.
 * 3. Propagates nearest interior opaque hair RGB outward across all semi-transparent and 4px exterior
 *    mipmap-guard pixels so Canvas2D/WebGL bilinear filtering NEVER produces white or green halos.
 */
export function extractWhiteBackdropAlphaAndDecontaminate(
  srcRgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  opts?: {
    whiteThreshold?: number;
    opaqueThreshold?: number;
    propagationPasses?: number;
  }
): Uint8ClampedArray {
  const whiteThresh = opts?.whiteThreshold ?? 246;
  const opaqueThresh = opts?.opaqueThreshold ?? 206;
  const passes = Math.max(3, Math.min(14, opts?.propagationPasses ?? 8));
  const total = width * height;
  const out = new Uint8ClampedArray(total * 4);

  // Step 1: Soft alpha estimation from pure white studio background
  const alphaF = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const r = srcRgba[o];
    const g = srcRgba[o + 1];
    const b = srcRgba[o + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);

    // Distance from pure white (255,255,255) combines darkness + warm blonde chroma
    const distFromWhite = (255 - luma) + chroma * 0.85;
    const lowCut = 255 - whiteThresh;
    const highCut = 255 - opaqueThresh;

    let a = 0;
    if (distFromWhite <= lowCut) {
      a = 0;
    } else if (distFromWhite >= highCut) {
      a = 1;
    } else {
      const t = (distFromWhite - lowCut) / Math.max(1, highCut - lowCut);
      a = t * t * (3 - 2 * t);
    }

    alphaF[i] = a;
    out[o + 3] = Math.round(a * 255);

    if (a >= 0.94) {
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
    } else if (a > 0.02) {
      // Unmultiply white (255) background from semi-transparent strand pixels
      const invA = 1 / Math.max(0.22, a);
      const ur = clamp((r - (1 - a) * 255) * invA, 0, 235);
      const ug = clamp((g - (1 - a) * 255) * invA, 0, 220);
      const ub = clamp((b - (1 - a) * 255) * invA, 0, 195);
      out[o] = Math.round(ur);
      out[o + 1] = Math.round(ug);
      out[o + 2] = Math.round(ub);
    }
  }

  // Step 2: Nearest-interior-opaque RGB propagation outward into semi-transparent edges & mipmap border
  const valid = new Uint8Array(total);
  const propR = new Float32Array(total);
  const propG = new Float32Array(total);
  const propB = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    if (alphaF[i] >= 0.92) {
      const o = i * 4;
      valid[i] = 1;
      propR[i] = out[o];
      propG[i] = out[o + 1];
      propB[i] = out[o + 2];
    }
  }

  const nextValid = new Uint8Array(total);
  const nextR = new Float32Array(total);
  const nextG = new Float32Array(total);
  const nextB = new Float32Array(total);

  for (let p = 0; p < passes; p++) {
    nextValid.set(valid);
    nextR.set(propR);
    nextG.set(propG);
    nextB.set(propB);

    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = row + x;
        if (valid[idx]) continue;

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;

        for (let dy = -1; dy <= 1; dy++) {
          const nRow = (y + dy) * width;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nIdx = nRow + x + dx;
            if (valid[nIdx]) {
              sr += propR[nIdx];
              sg += propG[nIdx];
              sb += propB[nIdx];
              cnt++;
            }
          }
        }

        if (cnt > 0) {
          nextValid[idx] = 1;
          nextR[idx] = sr / cnt;
          nextG[idx] = sg / cnt;
          nextB[idx] = sb / cnt;
        }
      }
    }

    valid.set(nextValid);
    propR.set(nextR);
    propG.set(nextG);
    propB.set(nextB);
  }

  // Step 3: Blend propagated interior hair RGB cleanly into semi-transparent boundary pixels
  // and guard against any residual white or yellow-green chroma spill
  for (let i = 0; i < total; i++) {
    const a = alphaF[i];
    const o = i * 4;
    if (a >= 0.94) continue;

    if (valid[i]) {
      const interiorWeight = a <= 0.02 ? 1.0 : clamp(1 - a * 0.72, 0.35, 1.0);
      let fr = out[o] * (1 - interiorWeight) + propR[i] * interiorWeight;
      let fg = out[o + 1] * (1 - interiorWeight) + propG[i] * interiorWeight;
      let fb = out[o + 2] * (1 - interiorWeight) + propB[i] * interiorWeight;

      // Strip any accidental yellow-green channel excess on boundary pixels
      if (fg > fr * 0.87 && fg > fb * 1.38) {
        fg = fr * 0.82;
      }

      out[o] = Math.round(clamp(fr, 0, 232));
      out[o + 1] = Math.round(clamp(fg, 0, 212));
      out[o + 2] = Math.round(clamp(fb, 0, 185));
    } else if (a <= 0.02) {
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = 0;
      out[o + 3] = 0;
    }
  }

  return out;
}

/**
 * Decontaminates an existing transparent RGBA buffer (e.g. from green-screen or white-screen matting)
 * by replacing contaminated semi-transparent edge pixels with nearest opaque interior hair RGB.
 */
export function decontaminateTransparentRgbaEdges(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  passes = 6
): Uint8ClampedArray {
  const total = width * height;
  const out = new Uint8ClampedArray(rgba);
  const valid = new Uint8Array(total);
  const propR = new Float32Array(total);
  const propG = new Float32Array(total);
  const propB = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const o = i * 4;
    if (out[o + 3] >= 240) {
      valid[i] = 1;
      propR[i] = out[o];
      propG[i] = out[o + 1];
      propB[i] = out[o + 2];
    }
  }

  const nextValid = new Uint8Array(total);
  const nextR = new Float32Array(total);
  const nextG = new Float32Array(total);
  const nextB = new Float32Array(total);

  for (let p = 0; p < passes; p++) {
    nextValid.set(valid);
    nextR.set(propR);
    nextG.set(propG);
    nextB.set(propB);

    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = row + x;
        if (valid[idx]) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const nRow = (y + dy) * width;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nIdx = nRow + x + dx;
            if (valid[nIdx]) {
              sr += propR[nIdx];
              sg += propG[nIdx];
              sb += propB[nIdx];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          nextValid[idx] = 1;
          nextR[idx] = sr / cnt;
          nextG[idx] = sg / cnt;
          nextB[idx] = sb / cnt;
        }
      }
    }

    valid.set(nextValid);
    propR.set(nextR);
    propG.set(nextG);
    propB.set(nextB);
  }

  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const a = out[o + 3];
    if (a > 0 && a < 240 && valid[i]) {
      let r = propR[i];
      let g = propG[i];
      let b = propB[i];
      if (g > r * 0.87 && g > b * 1.38) {
        g = r * 0.82;
      }
      out[o] = Math.round(clamp(r, 0, 232));
      out[o + 1] = Math.round(clamp(g, 0, 212));
      out[o + 2] = Math.round(clamp(b, 0, 185));
    }
  }

  return out;
}

export interface NaturalHairCompatibilityReport {
  status: 'compatible' | 'borderline' | 'incompatible_volume';
  naturalHairOverhangPct: number;
  lowerHairLeakPct: number;
  darkHairContrastRisk: boolean;
  recommendation: string;
}

/**
 * Detects when the user's natural hair volume/length or dark hairline conflicts with a
 * short executive comb-over. Explicitly forbids uniformly scaling up the virtual hairstyle
 * to hide protruding natural hair.
 */
export function evaluateNaturalHairCompatibility(params: {
  naturalHairOverhang: number; // 0..1
  lowerHairLeakRatio?: number; // 0..1 fraction of hair mask extending below ear-top/cheek level
  meanNaturalHairLuma?: number; // 0..1 (optional)
  targetStyleVolume: 'short_combover' | 'medium' | 'voluminous';
}): NaturalHairCompatibilityReport {
  const overhangPct = Math.round(clamp(params.naturalHairOverhang, 0, 1) * 100);
  const lowerLeakPct = Math.round(clamp(params.lowerHairLeakRatio ?? 0, 0, 1) * 100);
  const darkHairContrastRisk =
    params.targetStyleVolume === 'short_combover' &&
    typeof params.meanNaturalHairLuma === 'number' &&
    params.meanNaturalHairLuma < 0.28;

  if (params.targetStyleVolume === 'short_combover') {
    if (overhangPct >= 30 || lowerLeakPct >= 22) {
      return {
        status: 'incompatible_volume',
        naturalHairOverhangPct: overhangPct,
        lowerHairLeakPct: lowerLeakPct,
        darkHairContrastRisk,
        recommendation:
          'Natural hair volume/length protrudes beyond a short comb-over silhouette. Do not scale the hairstyle upward; real-time full hair removal requires scalp/background inpainting. Use Gemini AI Enhance for photoreal full hairstyle replacement.',
      };
    }
    if (overhangPct >= 16 || lowerLeakPct >= 10 || darkHairContrastRisk) {
      return {
        status: 'borderline',
        naturalHairOverhangPct: overhangPct,
        lowerHairLeakPct: lowerLeakPct,
        darkHairContrastRisk,
        recommendation:
          'Dark or medium-volume natural hair fringes near the forehead/temples may remain partially visible underneath a blonde comb-over overlay.',
      };
    }
  }

  return {
    status: 'compatible',
    naturalHairOverhangPct: overhangPct,
    lowerHairLeakPct: lowerLeakPct,
    darkHairContrastRisk,
    recommendation: 'Natural hair silhouette is within the compatible envelope for multi-layer 2.5D fitting.',
  };
}

export interface MultiLayerTransformPlan {
  frontCrown: {
    anchorX: number;
    anchorY: number;
    widthPx: number;
    heightPx: number;
    drawLeft: number;
    drawTop: number;
    rotationRad: number;
    scaleX: number;
    opacity: number;
  };
  leftTemple: {
    anchorX: number;
    anchorY: number;
    widthPx: number;
    heightPx: number;
    drawLeft: number;
    drawTop: number;
    rotationRad: number;
    scaleX: number;
    opacity: number;
    occludedBySkull: boolean;
  };
  rightTemple: {
    anchorX: number;
    anchorY: number;
    widthPx: number;
    heightPx: number;
    drawLeft: number;
    drawTop: number;
    rotationRad: number;
    scaleX: number;
    opacity: number;
    occludedBySkull: boolean;
  };
  hairlineShadowArchY: number;
  scalpEllipse: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
  };
}

/**
 * Pure anatomical transform solver for the 3-layer 2.5D Trump comb-over asset.
 * Every calibration slider drives an independent physical dimension rather than uniform scaling.
 */
export function computeMultiLayerHairTransforms(params: {
  foreheadAnchorPx: { x: number; y: number };
  leftTemplePx: { x: number; y: number };
  rightTemplePx: { x: number; y: number };
  templeWidthPx: number;
  faceHeightPx: number;
  rollRad: number;
  yawDeg: number;
  pitchDeg: number;
  mirrored: boolean;
  calibration: HairAssetCalibrationProfile;
  globalOpacity: number;
}): MultiLayerTransformPlan {
  const {
    foreheadAnchorPx,
    leftTemplePx,
    rightTemplePx,
    templeWidthPx,
    faceHeightPx,
    rollRad,
    yawDeg,
    pitchDeg,
    mirrored,
    calibration: cal,
    globalOpacity,
  } = params;

  const mirrorSign = mirrored ? -1 : 1;
  const effectiveYaw = yawDeg * mirrorSign;
  const yawRad = (effectiveYaw * Math.PI) / 180;
  const poseRotRad = rollRad + (cal.headPoseOffsetDeg * Math.PI) / 180;

  // Measured occupied hair span inside the 640x512 decontaminated sprite canvases:
  // x: [0.150..0.911] (spanX = 0.761, optical center = 0.530), y: [0.096..0.777], hairline arch ≈ 0.64.
  // Dividing target cranial width by 0.761 maps cranialWidth=1.0 to true 1.12x outer-temple fit
  // without ever inflating into an oversized wig.
  const OCCUPIED_SPAN_X = 0.761;
  const SPRITE_CENTER_X = 0.53;
  const SPRITE_ASPECT = 512 / 640;
  const HAIRLINE_PIVOT_Y = 0.64;

  const targetCranialHairWidthPx = templeWidthPx * 1.14 * cal.cranialWidth;
  const baseWidthPx = targetCranialHairWidthPx / OCCUPIED_SPAN_X;
  const baseHeightPx = baseWidthPx * SPRITE_ASPECT * cal.crownHeight;

  // Pitch adjustment: tilting head down shows slightly more crown; tilting up raises hairline slightly
  const pitchShiftPx = clamp(-pitchDeg / 40, -0.14, 0.14) * faceHeightPx * 0.22;
  const foreheadYShiftPx =
    (-cal.foreheadClearance + cal.hairlinePositionY) * faceHeightPx + pitchShiftPx;
  const asymShiftPx = cal.asymmetryBias * templeWidthPx * 0.45 * mirrorSign;
  const yawParallaxPx = -(effectiveYaw / 45) * templeWidthPx * 0.07 * (1 + cal.assetDepth);
  const foreshortenX = clamp(Math.cos(yawRad * 0.58), 0.74, 1.0);

  // Far-side temple occlusion fade during head yaw turns
  const { farTempleFadeStartYawDeg, farTempleFadeEndYawDeg } = TRUMP_COMBOVER_ASSET_SPEC.occlusionMeta;
  const fadeSpan = Math.max(1, farTempleFadeEndYawDeg - farTempleFadeStartYawDeg);
  const leftTurnAway = Math.max(0, -effectiveYaw);
  const rightTurnAway = Math.max(0, effectiveYaw);

  const leftTempleFade =
    leftTurnAway > farTempleFadeStartYawDeg
      ? clamp(1 - (leftTurnAway - farTempleFadeStartYawDeg) / fadeSpan, 0.08, 1)
      : 1;
  const rightTempleFade =
    rightTurnAway > farTempleFadeStartYawDeg
      ? clamp(1 - (rightTurnAway - farTempleFadeStartYawDeg) / fadeSpan, 0.08, 1)
      : 1;

  // Unified cranial centerline blends temple midpoint with forehead landmark so yaw keeps hair centered on cranium
  const templeMidX = (leftTemplePx.x + rightTemplePx.x) * 0.5;
  const cranialCenterX = templeMidX * 0.62 + foreheadAnchorPx.x * 0.38;

  // Rear volume subtly expands full silhouette breadth without inflating crown height
  const rearVolumeScale = 1 + cal.rearHairVolume * 0.08;
  const drawWidthPx = baseWidthPx * rearVolumeScale;

  // Independent sideburn drop anchored cleanly around upper temple seam (y = 0.44) so temples NEVER detach from crown
  const sideburnScaleY = 0.86 + cal.sideburnCoverage * 0.28;
  const templeHeightPx = baseHeightPx * sideburnScaleY;
  // Preserve seam continuity at y=0.44: seamY = anchorY + drawTop + 0.44 * height
  // Setting templeDrawTop so seamY matches frontCrown's seamY (-0.64 + 0.44 = -0.20 * baseHeightPx):
  const templeDrawTop = -baseHeightPx * 0.2 - templeHeightPx * 0.44;

  const frontAnchorX = cranialCenterX + asymShiftPx + yawParallaxPx;
  const frontAnchorY = foreheadAnchorPx.y + foreheadYShiftPx;

  const leftOffX = cal.leftTempleOffsetX * templeWidthPx * 0.34;
  const rightOffX = cal.rightTempleOffsetX * templeWidthPx * 0.34;

  // Curvature gently raises/lowers temple attachments relative to central hairline arch
  const templeCurveShiftY = -cal.hairlineCurvature * faceHeightPx * 0.1;

  return {
    frontCrown: {
      anchorX: frontAnchorX,
      anchorY: frontAnchorY,
      widthPx: drawWidthPx,
      heightPx: baseHeightPx,
      drawLeft: -drawWidthPx * SPRITE_CENTER_X,
      drawTop: -baseHeightPx * HAIRLINE_PIVOT_Y,
      rotationRad: poseRotRad,
      scaleX: foreshortenX,
      opacity: clamp(globalOpacity, 0, 1),
    },
    leftTemple: {
      anchorX: frontAnchorX + leftOffX,
      anchorY: frontAnchorY + templeCurveShiftY,
      widthPx: drawWidthPx,
      heightPx: templeHeightPx,
      drawLeft: -drawWidthPx * SPRITE_CENTER_X,
      drawTop: templeDrawTop,
      rotationRad: poseRotRad,
      scaleX: foreshortenX * clamp(1 - leftTurnAway / 110, 0.72, 1),
      opacity: clamp(globalOpacity * leftTempleFade * (0.65 + cal.sideburnCoverage * 0.35), 0, 1),
      occludedBySkull: leftTurnAway > farTempleFadeStartYawDeg,
    },
    rightTemple: {
      anchorX: frontAnchorX + rightOffX,
      anchorY: frontAnchorY + templeCurveShiftY,
      widthPx: drawWidthPx,
      heightPx: templeHeightPx,
      drawLeft: -drawWidthPx * SPRITE_CENTER_X,
      drawTop: templeDrawTop,
      rotationRad: poseRotRad,
      scaleX: foreshortenX * clamp(1 - rightTurnAway / 110, 0.72, 1),
      opacity: clamp(globalOpacity * rightTempleFade * (0.65 + cal.sideburnCoverage * 0.35), 0, 1),
      occludedBySkull: rightTurnAway > farTempleFadeStartYawDeg,
    },
    hairlineShadowArchY: frontAnchorY + baseHeightPx * 0.015,
    scalpEllipse: {
      cx: templeMidX,
      cy: foreheadAnchorPx.y + faceHeightPx * 0.28,
      rx: templeWidthPx * 0.52 * TRUMP_COMBOVER_ASSET_SPEC.occlusionMeta.skullInsetRatio,
      ry: faceHeightPx * 0.54 * TRUMP_COMBOVER_ASSET_SPEC.occlusionMeta.skullInsetRatio,
    },
  };
}
