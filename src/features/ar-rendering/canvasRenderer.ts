import type {
  ARAssetDefinition,
  ARCalibrationOverride,
  ARQualityLabOverlays,
  ARQualityMode,
  CharacterDNA,
  FacePose2D,
  HairSegmentationData,
} from '../../types/iconify';
import { getOrLoadArAssetImage } from './arAssets';
import {
  computeAmbientLightingFromRgb,
  getVisualProfileForCharacter,
  renderArAtmosphereBack,
  renderArDynamicMakeup,
  renderArEyeLenses,
  renderArParticlesFront,
  type AmbientLightingEstimate,
} from './arEffectsEngine';
import { computeAnatomicalAssetFit, renderAnatomicalShortBeard } from './facialHairEngine';
import { renderMultiLayerHairAsset } from '../hair-engine/multiLayerHairRenderer';
import type {
  HairAssetCalibrationProfile,
  HairDebugViewMode,
} from '../hair-engine/hairAssetPipeline';

export const DEFAULT_AR_CALIBRATION: ARCalibrationOverride = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotationDeg: 0,
  opacity: 1,
  lightingAdapt: 0.85,
  beardDensity: 0.92,
  hairlineFeather: 0.35,
};

export interface RenderArFrameOptions {
  ctx: CanvasRenderingContext2D;
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  mirrored: boolean;
  pose: FacePose2D | null;
  assets: ARAssetDefinition[];
  dna: CharacterDNA;
  /** Active character preset ID (drives real-time eye lenses, dynamic makeup & atmosphere particles) */
  characterId?: string;
  /** Monotonic timestamp in ms for smooth 60fps particle & lens animations */
  timeMs?: number;
  /** Optional split comparison divider in [0..1] (null = full filtered view) */
  compareSplit?: number | null;
  /** Adaptive quality tier controlling 2.5D slice warp, lighting tint, and segmentation cadence */
  qualityMode?: ARQualityMode;
  /** Optional live hair/skin segmentation masks from MediaPipe ImageSegmenter */
  segmentation?: HairSegmentationData | null;
  /** Optional developer-only calibration override (from AR Quality Lab) */
  calibration?: Partial<ARCalibrationOverride>;
  /** Optional multi-layer hair asset calibration profile (15 independent anatomical controls) */
  hairCalibration?: HairAssetCalibrationProfile;
  /** Optional 8-mode developer debug view for the Hair Asset Editor */
  hairDebugView?: HairDebugViewMode;
  /** Developer-only AR Quality Lab overlays (never rendered on main user stage) */
  debugOverlays?: ARQualityLabOverlays;
  /** Force immediate lighting resample (used in static portrait QA / Quality Lab) */
  forceResampleLighting?: boolean;
  /** Lightweight photo-texture path: skip atmosphere, per-frame tint buffers and shadows. */
  photorealLive?: boolean;
}

// Bounded LRU cache for lit/feathered prop canvases (avoids per-frame ctx.filter work)
let lightSampleCanvas: HTMLCanvasElement | null = null;
let lightSampleCtx: CanvasRenderingContext2D | null = null;
let foreheadRoiCanvas: HTMLCanvasElement | null = null;
let foreheadRoiCtx: CanvasRenderingContext2D | null = null;
let skinPatchCanvas: HTMLCanvasElement | null = null;
let skinPatchCtx: CanvasRenderingContext2D | null = null;
const MAX_LIT_PROP_CACHE = 14;
const litPropCache = new Map<string, HTMLCanvasElement>();
let frameCounter = 0;
let cachedLighting: AmbientLightingEstimate = {
  luminance: 0.56,
  brightnessFactor: 1,
  contrastFactor: 1,
  saturationFactor: 1,
  warmth: 0,
  tintRgb: [128, 128, 128],
};

function sampleFaceAmbientLighting(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  pose: FacePose2D,
  forceResample = false
): AmbientLightingEstimate {
  if (typeof document === 'undefined' || sourceWidth <= 0 || sourceHeight <= 0) {
    return cachedLighting;
  }
  frameCounter = (frameCounter + 1) % 12;
  if (!forceResample && frameCounter !== 1) {
    return cachedLighting;
  }

  try {
    if (!lightSampleCanvas) {
      lightSampleCanvas = document.createElement('canvas');
      lightSampleCanvas.width = 24;
      lightSampleCanvas.height = 24;
      lightSampleCtx = lightSampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!lightSampleCtx) return cachedLighting;

    // Sample inner face skin box centered around eyes/cheeks/nose bridge
    const spanX = Math.max(0.08, pose.eyeDistance * 1.9);
    const spanY = spanX * (sourceWidth / Math.max(1, sourceHeight));
    const sx = Math.max(0, (pose.centerX - spanX * 0.5) * sourceWidth);
    const sy = Math.max(0, (pose.centerY - spanY * 0.25) * sourceHeight);
    const sw = Math.min(sourceWidth - sx, spanX * sourceWidth);
    const sh = Math.min(sourceHeight - sy, spanY * sourceHeight);
    if (sw < 4 || sh < 4) return cachedLighting;

    lightSampleCtx.drawImage(source, sx, sy, sw, sh, 0, 0, 24, 24);
    const pixels = lightSampleCtx.getImageData(0, 0, 24, 24).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    const count = pixels.length / 4;
    for (let i = 0; i < pixels.length; i += 4) {
      rSum += pixels[i];
      gSum += pixels[i + 1];
      bSum += pixels[i + 2];
    }
    const next = computeAmbientLightingFromRgb(rSum / count, gSum / count, bSum / count);
    if (forceResample) {
      cachedLighting = next;
    } else {
      cachedLighting = {
        luminance: cachedLighting.luminance * 0.72 + next.luminance * 0.28,
        brightnessFactor: cachedLighting.brightnessFactor * 0.72 + next.brightnessFactor * 0.28,
        contrastFactor: cachedLighting.contrastFactor * 0.72 + next.contrastFactor * 0.28,
        saturationFactor: cachedLighting.saturationFactor * 0.72 + next.saturationFactor * 0.28,
        warmth: cachedLighting.warmth * 0.72 + next.warmth * 0.28,
        tintRgb: [
          Math.round(cachedLighting.tintRgb[0] * 0.72 + next.tintRgb[0] * 0.28),
          Math.round(cachedLighting.tintRgb[1] * 0.72 + next.tintRgb[1] * 0.28),
          Math.round(cachedLighting.tintRgb[2] * 0.72 + next.tintRgb[2] * 0.28),
        ],
      };
    }
  } catch {
    // Keep previous estimate on unreadable frame
  }
  return cachedLighting;
}

/**
 * Pure math computing 2.5D cylindrical/perspective horizontal strip geometry for yaw rotation.
 * As the head turns left/right, the far side of hair/beard compresses naturally while the near
 * side wraps slightly forward, eliminating the flat "cardboard cutout" artifact.
 */
export function compute25DSliceRects(
  srcW: number,
  srcH: number,
  dstLeft: number,
  dstTop: number,
  dstW: number,
  dstH: number,
  yawDeg: number,
  slices = 8
): Array<{
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}> {
  const n = Math.max(2, Math.min(16, slices));
  const yawNorm = Math.max(-1, Math.min(1, yawDeg / 45));
  const weights: number[] = [];
  let weightSum = 0;

  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n - 0.5; // -0.5 .. +0.5
    // Cylindrical depth foreshortening: edge turned away from camera narrows smoothly
    const sideCompress = 1 + u * yawNorm * 0.42;
    const curve = Math.cos(u * Math.PI * 0.35 * Math.abs(yawNorm));
    const w = Math.max(0.45, sideCompress * curve);
    weights.push(w);
    weightSum += w;
  }

  const rects = [];
  let accX = dstLeft;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n - 0.5;
    const sx = (i / n) * srcW;
    const sw = srcW / n;
    const dw = (weights[i] / weightSum) * dstW;
    // Slight cylindrical vertical arch shift near turned far edge
    const depthScaleY = 1 - Math.abs(u) * Math.abs(yawNorm) * 0.055;
    const dh = dstH * depthScaleY;
    const dy = dstTop + (dstH - dh) * 0.4;

    rects.push({
      sx,
      sy: 0,
      sw,
      sh: srcH,
      dx: accX,
      dy,
      dw: dw + 0.65, // 0.65px subpixel seam overlap
      dh,
    });
    accX += dw;
  }
  return rects;
}

/**
 * Computes conservative, luminance-aware contact shadow parameters so props sit naturally
 * on the face/forehead instead of looking like flat stickers.
 */
export function computeContactShadowSpec(opts: {
  eyeDistPx: number;
  yawDeg: number;
  luminance: number;
  category: ARAssetDefinition['category'];
  photorealLive?: boolean;
}): { color: string; blur: number; offsetX: number; offsetY: number } {
  const { eyeDistPx, yawDeg, luminance, category, photorealLive } = opts;
  const baseAlpha = photorealLive ? 0.2 : category === 'glasses' ? 0.24 : 0.3;
  const lumScale = 0.78 + Math.max(0, Math.min(1, luminance)) * 0.36;
  const alpha = Math.max(0.12, Math.min(0.38, baseAlpha * lumScale));
  const blurScale = category === 'glasses' ? 0.09 : 0.14;
  return {
    color: `rgba(14, 10, 20, ${alpha.toFixed(3)})`,
    blur: Math.max(4, eyeDistPx * blurScale),
    offsetX: -(yawDeg / 45) * eyeDistPx * 0.045,
    offsetY: Math.max(2, eyeDistPx * (category === 'glasses' ? 0.035 : 0.05)),
  };
}

/**
 * Resolves an optional safe hex tint color from Character DNA controls or hair_color trait.
 */
export function computeHairTintColor(dna: CharacterDNA, asset: ARAssetDefinition): string | null {
  const candidates = [
    dna.arControls.tintHex,
    asset.category === 'hair' && dna.traits.hair_color?.enabled ? dna.traits.hair_color.colorHex : undefined,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.trim())) {
      return c.trim();
    }
  }
  return null;
}

/**
 * Prepares a conservatively lit, white-balance-tinted, optionally hair-tinted and
 * edge-feathered copy of a prop on a reusable offscreen buffer.
 */
function prepareLitPropSource(
  img: HTMLImageElement,
  lighting: AmbientLightingEstimate,
  adaptStrength: number,
  qualityMode: ARQualityMode,
  asset: ARAssetDefinition,
  featherStrength: number,
  tintHex: string | null
): HTMLImageElement | HTMLCanvasElement {
  const needsLighting = adaptStrength > 0.05 && asset.ambientAdapt;
  const needsFeather =
    featherStrength > 0.05 &&
    (asset.category === 'hair' || asset.category === 'beards' || asset.category === 'mustaches');
  if (
    typeof document === 'undefined' ||
    qualityMode === 'performance' ||
    (!needsLighting && !needsFeather && !tintHex) ||
    img.naturalWidth <= 0 ||
    img.naturalHeight <= 0
  ) {
    return img;
  }

  const w = Math.min(640, img.naturalWidth);
  const h = Math.round((img.naturalHeight * w) / img.naturalWidth);
  if (w < 8 || h < 8) return img;

  // Conservative quantized parameters for high cache-hit rate across webcam frames
  const b = needsLighting ? Math.round((1 + (lighting.brightnessFactor - 1) * adaptStrength) * 20) / 20 : 1;
  const c = needsLighting ? Math.round((1 + (lighting.contrastFactor - 1) * adaptStrength) * 20) / 20 : 1;
  const s = needsLighting ? Math.round((1 + (lighting.saturationFactor - 1) * adaptStrength) * 20) / 20 : 1;
  const qFeather = needsFeather ? Math.round(Math.max(0, Math.min(1, featherStrength)) * 20) / 20 : 0;
  const qTint = needsLighting && qualityMode === 'high'
    ? lighting.tintRgb.map((v) => Math.round(v / 10) * 10).join(',')
    : 'none';
  const cacheKey = `${asset.id}|${img.src}|${qualityMode}|${b.toFixed(2)}|${c.toFixed(2)}|${s.toFixed(2)}|${qTint}|${tintHex ?? ''}|${qFeather.toFixed(2)}`;

  const hit = litPropCache.get(cacheKey);
  if (hit) {
    litPropCache.delete(cacheKey);
    litPropCache.set(cacheKey, hit);
    return hit;
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const pctx = outCanvas.getContext('2d');
  if (!pctx) return img;

  pctx.save();
  pctx.filter = `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)})`;
  pctx.drawImage(img, 0, 0, w, h);
  pctx.restore();

  // Optional DNA hair/beard color tinting while preserving strand texture
  if (tintHex) {
    pctx.save();
    pctx.globalCompositeOperation = 'source-atop';
    pctx.globalAlpha = 0.24;
    pctx.fillStyle = tintHex;
    pctx.fillRect(0, 0, w, h);
    pctx.restore();
  }

  // Subtle white-balance color temperature integration clipped strictly to prop alpha
  if (needsLighting && qualityMode === 'high') {
    const [tr, tg, tb] = lighting.tintRgb;
    pctx.save();
    pctx.globalCompositeOperation = 'source-atop';
    pctx.fillStyle = `rgba(${tr}, ${tg}, ${tb}, ${(0.14 * adaptStrength).toFixed(3)})`;
    pctx.fillRect(0, 0, w, h);
    pctx.restore();
  }

  // Soft anatomical edge feathering where hair/beard meets skin
  if (needsFeather && qFeather > 0.05) {
    pctx.save();
    pctx.globalCompositeOperation = 'destination-in';
    if (asset.category === 'hair') {
      const grad = pctx.createLinearGradient(0, 0, 0, h);
      const fadeStart = Math.max(0.68, 0.9 - qFeather * 0.18);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(fadeStart, 'rgba(0,0,0,1)');
      grad.addColorStop(1, `rgba(0,0,0,${(1 - qFeather * 0.68).toFixed(2)})`);
      pctx.fillStyle = grad;
    } else {
      const grad = pctx.createLinearGradient(0, 0, 0, h);
      const topFade = Math.min(0.28, 0.08 + qFeather * 0.16);
      const botFade = Math.max(0.75, 0.94 - qFeather * 0.14);
      grad.addColorStop(0, `rgba(0,0,0,${(1 - qFeather * 0.58).toFixed(2)})`);
      grad.addColorStop(topFade, 'rgba(0,0,0,1)');
      grad.addColorStop(botFade, 'rgba(0,0,0,1)');
      grad.addColorStop(1, `rgba(0,0,0,${(1 - qFeather * 0.48).toFixed(2)})`);
      pctx.fillStyle = grad;
    }
    pctx.fillRect(0, 0, w, h);
    pctx.restore();
  }

  if (litPropCache.size >= MAX_LIT_PROP_CACHE) {
    const oldestKey = litPropCache.keys().next().value;
    if (oldestKey) litPropCache.delete(oldestKey);
  }
  litPropCache.set(cacheKey, outCanvas);
  return outCanvas;
}

/**
 * Draws the source video/image with aspect-fill cropping (object-cover) and returns
 * the coordinate transform from normalized [0..1] source space to canvas pixels.
 */
function computeCoverTransform(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
) {
  const srcRatio = srcW / Math.max(1, srcH);
  const dstRatio = dstW / Math.max(1, dstH);

  let drawW = dstW;
  let drawH = dstH;
  let offsetX = 0;
  let offsetY = 0;

  if (srcRatio > dstRatio) {
    drawH = dstH;
    drawW = dstH * srcRatio;
    offsetX = (dstW - drawW) / 2;
  } else {
    drawW = dstW;
    drawH = dstW / srcRatio;
    offsetY = (dstH - drawH) / 2;
  }

  return { drawW, drawH, offsetX, offsetY };
}

function renderQualityLabDebugOverlays(opts: {
  ctx: CanvasRenderingContext2D;
  pose: FacePose2D;
  mapPoint: (nx: number, ny: number) => { x: number; y: number };
  segmentation?: HairSegmentationData | null;
  overlays: ARQualityLabOverlays;
  drawW: number;
  drawH: number;
  offsetX: number;
  offsetY: number;
  canvasWidth: number;
  mirrored: boolean;
}) {
  const { ctx, pose, mapPoint, segmentation, overlays, drawW, drawH, offsetX, offsetY, canvasWidth, mirrored } = opts;

  // 1. Hair segmentation mask overlay (translucent cyan tint)
  if (overlays.showHairMask && segmentation?.hairMask) {
    ctx.save();
    ctx.globalAlpha = 0.36;
    if (mirrored) {
      ctx.translate(canvasWidth, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(segmentation.hairMask, offsetX, offsetY, drawW, drawH);
    ctx.restore();
  }

  // 2. 478 Face Landmarks mesh dots
  if (overlays.showLandmarks && pose.rawLandmarks && pose.rawLandmarks.length > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
    for (let i = 0; i < pose.rawLandmarks.length; i += 2) {
      const p = mapPoint(pose.rawLandmarks[i].x, pose.rawLandmarks[i].y);
      ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
    ctx.restore();
  }

  // 3. Anatomical control contours (forehead hairline, jawline, mouth outer, anchor points)
  if (overlays.showAnchors) {
    ctx.save();
    const drawPoly = (pts: { x: number; y: number }[] | undefined, stroke: string, closed = false) => {
      if (!pts || pts.length < 2) return;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const first = mapPoint(pts[0].x, pts[0].y);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length; i++) {
        const pt = mapPoint(pts[i].x, pts[i].y);
        ctx.lineTo(pt.x, pt.y);
      }
      if (closed) ctx.closePath();
      ctx.stroke();
    };

    drawPoly(pose.foreheadHairline, 'rgba(250, 204, 21, 0.92)');
    drawPoly(pose.jawContour, 'rgba(52, 211, 153, 0.92)');
    drawPoly(pose.mouthOuter, 'rgba(244, 63, 94, 0.92)', true);

    const anchorKeys: Array<keyof FacePose2D['anchors']> = ['crown', 'eyes', 'upper_lip', 'chin_jaw'];
    for (const k of anchorKeys) {
      const ap = mapPoint(pose.anchors[k].x, pose.anchors[k].y);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7C3AED';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (pose.mouthCenter) {
      const mc = mapPoint(pose.mouthCenter.x, pose.mouthCenter.y);
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.arc(mc.x, mc.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Conceals excess dark bangs peeking inside the wig's forehead arch without touching
 * eyebrows, eyes, or background by blending only dark pixels toward clean forehead skin tone.
 */
function suppressForeheadHairUnderWig(opts: {
  ctx: CanvasRenderingContext2D;
  pose: FacePose2D;
  drawW: number;
  mapPoint: (nx: number, ny: number) => { x: number; y: number };
  effectiveRoll: number;
  globalOffsetX: number;
  globalOffsetY: number;
  opacity: number;
}): void {
  const { ctx, pose, drawW, mapPoint, effectiveRoll, globalOffsetX, globalOffsetY, opacity } = opts;
  if (typeof document === 'undefined' || opacity <= 0.05) return;

  const eyeDistPx = pose.eyeDistance * drawW;
  const templePx = (pose.templeWidth ?? pose.eyeDistance * 2.15) * drawW;
  if (eyeDistPx < 12 || templePx < 24) return;

  const eyesPx = mapPoint(pose.anchors.eyes.x, pose.anchors.eyes.y);
  const cx = eyesPx.x + globalOffsetX;
  const cy = eyesPx.y + globalOffsetY;

  try {
    if (!skinPatchCanvas) {
      skinPatchCanvas = document.createElement('canvas');
      skinPatchCanvas.width = 16;
      skinPatchCanvas.height = 8;
      skinPatchCtx = skinPatchCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!foreheadRoiCanvas) {
      foreheadRoiCanvas = document.createElement('canvas');
      foreheadRoiCanvas.width = 96;
      foreheadRoiCanvas.height = 48;
      foreheadRoiCtx = foreheadRoiCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!skinPatchCtx || !foreheadRoiCtx || !skinPatchCanvas || !foreheadRoiCanvas) return;

    // 1. Sample clean glabella/mid-forehead skin strictly between and just above the eyes
    const patchW = 0.60 * eyeDistPx;
    const patchH = 0.14 * eyeDistPx;
    skinPatchCtx.clearRect(0, 0, 16, 8);
    skinPatchCtx.save();
    skinPatchCtx.scale(16 / patchW, 8 / patchH);
    skinPatchCtx.translate(0.30 * eyeDistPx, 0.24 * eyeDistPx);
    skinPatchCtx.rotate(-effectiveRoll);
    skinPatchCtx.translate(-cx, -cy);
    skinPatchCtx.drawImage(ctx.canvas, 0, 0);
    skinPatchCtx.restore();

    const patchData = skinPatchCtx.getImageData(0, 0, 16, 8).data;
    const warmSamples: Array<{ r: number; g: number; b: number; luma: number }> = [];
    const opaqueSamples: Array<{ r: number; g: number; b: number; luma: number }> = [];
    for (let i = 0; i < patchData.length; i += 4) {
      if (patchData[i + 3] < 200) continue;
      const r = patchData[i];
      const g = patchData[i + 1];
      const b = patchData[i + 2];
      const sample = { r, g, b, luma: 0.299 * r + 0.587 * g + 0.114 * b };
      opaqueSamples.push(sample);
      if (r >= g - 12 && r >= b - 12) {
        warmSamples.push(sample);
      }
    }
    const chosenSamples = warmSamples.length >= 8 ? warmSamples : opaqueSamples;
    if (chosenSamples.length < 8) return;

    chosenSamples.sort((a, b) => b.luma - a.luma);
    const takeCount = Math.max(4, Math.floor(chosenSamples.length * 0.4));
    let srSum = 0;
    let sgSum = 0;
    let sbSum = 0;
    for (let i = 0; i < takeCount; i++) {
      srSum += chosenSamples[i].r;
      sgSum += chosenSamples[i].g;
      sbSum += chosenSamples[i].b;
    }
    const sr = srSum / takeCount;
    const sg = sgSum / takeCount;
    const sb = sbSum / takeCount;
    const skinLuma = 0.299 * sr + 0.587 * sg + 0.114 * sb;
    if (skinLuma < 45) return;

    // 2. Capture upper-forehead arch ROI strictly above the eyebrows (-1.45 .. -0.33 * eyeDistPx)
    const roiW = templePx * 0.96;
    const roiH = eyeDistPx * 1.12;
    const localTop = -eyeDistPx * 1.45;
    foreheadRoiCtx.clearRect(0, 0, 96, 48);
    foreheadRoiCtx.save();
    foreheadRoiCtx.scale(96 / roiW, 48 / roiH);
    foreheadRoiCtx.translate(roiW * 0.5, -localTop);
    foreheadRoiCtx.rotate(-effectiveRoll);
    foreheadRoiCtx.translate(-cx, -cy);
    foreheadRoiCtx.drawImage(ctx.canvas, 0, 0);
    foreheadRoiCtx.restore();

    const roiImg = foreheadRoiCtx.getImageData(0, 0, 96, 48);
    const data = roiImg.data;
    for (let py = 0; py < 48; py++) {
      const ny = (py + 0.5) / 48;
      const edgeBottom = 1 - smoothstep(0.76, 1.0, ny);
      const edgeTop = smoothstep(0.0, 0.14, ny);
      for (let px = 0; px < 96; px++) {
        const idx = (py * 96 + px) * 4;
        const nx = ((px + 0.5) / 96) * 2 - 1;
        const edgeX = 1 - smoothstep(0.76, 1.0, Math.abs(nx));
        const m = edgeX * edgeBottom * edgeTop;

        const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        const darkRatio = luma / Math.max(1, skinLuma);
        if (m <= 0.01 || darkRatio >= 0.84 || data[idx + 3] < 32) {
          data[idx + 3] = 0;
          continue;
        }

        const hairStrength = 1 - smoothstep(0.42, 0.84, darkRatio);
        const shade = 0.94 + 0.08 * (1 - Math.abs(nx));
        const grain = (((px * 73 + py * 139) % 11) - 5) * 0.5;
        data[idx] = Math.max(0, Math.min(255, Math.round(sr * shade + grain)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(sg * shade + grain)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round(sb * shade + grain)));
        data[idx + 3] = Math.round(hairStrength * m * 0.96 * opacity * 255);
      }
    }
    foreheadRoiCtx.putImageData(roiImg, 0, 0);

    // 3. Softly composite concealed skin patch back onto the frame before drawing the wig
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(effectiveRoll);
    ctx.drawImage(foreheadRoiCanvas, -roiW * 0.5, localTop, roiW, roiH);
    ctx.restore();
  } catch {
    // Ignore tainted canvas readback failures safely
  }
}

export function renderArCompositeFrame(opts: RenderArFrameOptions): void {
  const {
    ctx,
    source,
    sourceWidth,
    sourceHeight,
    canvasWidth,
    canvasHeight,
    mirrored,
    pose,
    assets,
    dna,
    characterId,
    timeMs = 0,
    compareSplit,
    qualityMode = 'high',
    segmentation,
    calibration,
    hairCalibration,
    hairDebugView,
    debugOverlays,
    forceResampleLighting = false,
    photorealLive = false,
  } = opts;

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  const { drawW, drawH, offsetX, offsetY } = computeCoverTransform(
    sourceWidth,
    sourceHeight,
    canvasWidth,
    canvasHeight
  );

  // 1. Draw base camera video/image
  ctx.save();
  if (mirrored) {
    ctx.translate(canvasWidth, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
  ctx.restore();

  const resolvedCharId = characterId || dna.baseCharacterId;
  const visualProfile = photorealLive ? null : getVisualProfileForCharacter(resolvedCharId);

  const mapPoint = (nx: number, ny: number) => {
    const rawX = offsetX + nx * drawW;
    const rawY = offsetY + ny * drawH;
    return {
      x: mirrored ? canvasWidth - rawX : rawX,
      y: rawY,
    };
  };

  if (!pose || pose.confidence <= 0.05) {
    return;
  }

  const cal: ARCalibrationOverride = {
    ...DEFAULT_AR_CALIBRATION,
    ...calibration,
  };

  const eyeDistPx = pose.eyeDistance * drawW;
  const globalScale = dna.arControls.scale || 1;
  const globalOffsetX = ((dna.arControls.offsetX || 0) * 2.4 + cal.offsetX) * eyeDistPx;
  const globalOffsetY = ((dna.arControls.offsetY || 0) * 2.4 + cal.offsetY) * eyeDistPx;
  const globalRotRad = (((dna.arControls.rotationDeg || 0) + cal.rotationDeg) * Math.PI) / 180;
  const globalOpacity = Math.max(0.1, Math.min(1, (dna.arControls.opacity ?? 0.96) * cal.opacity));

  // Mirror flips horizontal roll angle
  const effectiveRoll = (mirrored ? -pose.rollRad : pose.rollRad) + globalRotRad;
  const lighting = sampleFaceAmbientLighting(
    source,
    sourceWidth,
    sourceHeight,
    pose,
    forceResampleLighting
  );

  // Clip AR overlays to right side when split-comparing Original vs Filtered
  ctx.save();
  if (typeof compareSplit === 'number') {
    const splitX = Math.max(0, Math.min(canvasWidth, compareSplit * canvasWidth));
    ctx.beginPath();
    ctx.rect(splitX, 0, canvasWidth - splitX, canvasHeight);
    ctx.clip();
  }

  if (assets.length > 0 || visualProfile) {
    // 2. Subtle atmospheric vignette & back lighting grade (skip in performance mode)
    if (!photorealLive && qualityMode !== 'performance') {
      renderArAtmosphereBack(ctx, canvasWidth, canvasHeight, visualProfile, dna, pose.confidence);
    }

    // 3. Real-time blink-aware AR Eye Contact Lenses (clipped to 16-pt eye contours)
    if (!photorealLive) renderArEyeLenses(ctx, pose, visualProfile, dna, mapPoint, drawW, timeMs);

    // 4. Skin-blended dynamic face-mesh makeup (mouth-tracked lips & feathered eyeshadow)
    const hasDynamicMakeup = Boolean(
      visualProfile?.dynamicMakeup && pose.mouthOuter && pose.mouthOuter.length >= 12
    );
    if (hasDynamicMakeup) {
      renderArDynamicMakeup(ctx, pose, visualProfile, dna, mapPoint, eyeDistPx);
    }

    // 5. Render each enabled AR layer in z-order
    for (const asset of assets) {
      const traitState = dna.traits[asset.dnaTrait];
      if (traitState && !traitState.enabled) {
        continue;
      }

      if (
        hasDynamicMakeup &&
        (asset.id === 'markings-joker-makeup' || asset.id === 'markings-vampire-gothic')
      ) {
        continue;
      }

      const absYaw = Math.abs(pose.yawDeg);
      const absPitch = Math.abs(pose.pitchDeg);
      if (absYaw > asset.maxYawDeg + 12 || absPitch > asset.maxPitchDeg + 12) {
        continue;
      }

      const yawFade =
        absYaw > asset.maxYawDeg ? Math.max(0, 1 - (absYaw - asset.maxYawDeg) / 12) : 1;
      const pitchFade =
        absPitch > asset.maxPitchDeg ? Math.max(0, 1 - (absPitch - asset.maxPitchDeg) / 12) : 1;
      const isSolidPhotoreal =
        asset.assetQuality === 'photoreal_png' &&
        asset.category !== 'effects' &&
        !asset.anatomicalRenderer;
      const traitIntensityFactor =
        typeof traitState?.intensity === 'number'
          ? isSolidPhotoreal
            ? Math.max(0.45, Math.min(1, traitState.intensity / 75))
            : Math.max(0.25, Math.min(1, traitState.intensity / 100))
          : 1;
      const effectiveGlobalOpacity =
        isSolidPhotoreal && globalOpacity >= 0.92 ? 1 : globalOpacity;
      const layerOpacity =
        pose.confidence * (photorealLive && globalOpacity >= .9 ? 1 : effectiveGlobalOpacity) * yawFade * pitchFade * (photorealLive ? 1 : traitIntensityFactor);

      // Specialized 468-landmark anatomical short-beard/stubble engine (e.g. Volodymyr Zelensky)
      if (asset.anatomicalRenderer === 'short_beard_stubble') {
        const rendered = renderAnatomicalShortBeard({
          ctx,
          pose,
          mapPoint,
          drawW,
          canvasWidth,
          canvasHeight,
          effectiveRoll,
          lighting,
          opacity: layerOpacity,
          density: cal.beardDensity,
          tintHex: dna.arControls.tintHex || asset.defaultTintHex,
        });
        if (rendered) continue;
      }

      // Specialized multi-layer 2.5D decontaminated comb-over engine (Trump recovery)
      if (asset.anatomicalRenderer === 'multi_layer_combover') {
        const handled = renderMultiLayerHairAsset({
          ctx,
          source,
          sourceWidth,
          sourceHeight,
          canvasWidth,
          canvasHeight,
          drawW,
          drawH,
          offsetX,
          offsetY,
          mirrored,
          pose,
          mapPoint,
          effectiveRoll,
          lighting,
          calibration: hairCalibration,
          segmentation,
          globalOpacity: layerOpacity,
          globalOffsetX,
          globalOffsetY,
          debugView: hairDebugView || 'final_composite',
        });
        if (handled) continue;
      }

      const img = getOrLoadArAssetImage(asset);
      // Never silently show vector fallback in the photoreal live route.
      if (!img || (photorealLive && img.src.startsWith('data:'))) continue;

      const fit = computeAnatomicalAssetFit({
        asset,
        pose,
        drawW,
        drawH,
        mapPoint,
        globalScale,
        calScale: cal.scale,
      });

      const mirrorSign = mirrored ? -1 : 1;
      const effectiveYaw = pose.yawDeg * mirrorSign;
      const yawRad = (pose.yawDeg * Math.PI) / 180;
      const foreshortenX = Math.max(0.68, Math.cos(yawRad * 0.65));
      const yawParallaxX =
        asset.anchor === 'crown' || asset.anchor === 'forehead'
          ? -(pose.yawDeg / 45) * eyeDistPx * 0.14 * mirrorSign
          : 0;

      // Conservative exposure, white-balance, optional tint & hairline feathering for all AR props
      const tintHex = computeHairTintColor(dna, asset);
      const drawSource = prepareLitPropSource(
        img,
        lighting,
        cal.lightingAdapt,
        qualityMode,
        asset,
        cal.hairlineFeather,
        tintHex
      );

      if (asset.id === 'hair-marx' || asset.id === 'hair-einstein') {
        suppressForeheadHairUnderWig({
          ctx,
          pose,
          drawW,
          mapPoint,
          effectiveRoll,
          globalOffsetX,
          globalOffsetY,
          opacity: layerOpacity,
        });
      }

      ctx.save();
      ctx.globalAlpha = layerOpacity;

      if (asset.blendMode && asset.blendMode !== 'source-over') {
        ctx.globalCompositeOperation = asset.blendMode;
      }

      if (asset.ambientAdapt && drawSource === img) {
        const b = 1 + (lighting.brightnessFactor - 1) * cal.lightingAdapt;
        ctx.filter = `brightness(${b.toFixed(2)})`;
      }

      // Soft directional ambient contact shadow beneath hair, hats, glasses, blindfold & long beards
      if ((asset.castShadow || asset.category === 'glasses') && qualityMode !== 'performance') {
        const shadow = computeContactShadowSpec({
          eyeDistPx,
          yawDeg: effectiveYaw,
          luminance: lighting.luminance,
          category: asset.category,
          photorealLive,
        });
        ctx.shadowColor = shadow.color;
        ctx.shadowBlur = shadow.blur;
        ctx.shadowOffsetX = shadow.offsetX;
        ctx.shadowOffsetY = shadow.offsetY;
      }

      ctx.translate(fit.anchorX + globalOffsetX + yawParallaxX, fit.anchorY + globalOffsetY);
      ctx.rotate(effectiveRoll + (asset.rotationOffsetDeg * Math.PI) / 180);

      const useSliceWarp =
        Boolean(asset.sliceWarp) &&
        qualityMode !== 'performance' &&
        Math.abs(effectiveYaw) > 3.5;

      if (useSliceWarp) {
        const srcW = drawSource instanceof HTMLImageElement ? drawSource.naturalWidth : drawSource.width;
        const srcH = drawSource instanceof HTMLImageElement ? drawSource.naturalHeight : drawSource.height;
        const sliceCount = qualityMode === 'high' ? 8 : 5;
        const warpedW = fit.widthPx * foreshortenX;
        const warpedLeft = -warpedW * asset.pivotX;
        const rects = compute25DSliceRects(
          srcW,
          srcH,
          warpedLeft,
          fit.drawTop,
          warpedW,
          fit.heightPx,
          effectiveYaw,
          sliceCount
        );
        for (const r of rects) {
          ctx.drawImage(drawSource, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
        }
      } else {
        ctx.scale(foreshortenX, 1);
        ctx.drawImage(drawSource, fit.drawLeft, fit.drawTop, fit.widthPx, fit.heightPx);
      }

      ctx.restore();
      // Long-beard/mustache overlays must preserve the user's moving lips.
      if (photorealLive && (asset.category === 'beards' || asset.category === 'mustaches') && pose.mouthInner && pose.mouthInner.length >= 12) {
        ctx.save(); ctx.beginPath();
        pose.mouthInner.forEach((p,i) => { const q=mapPoint(p.x,p.y); if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y); });
        ctx.closePath();ctx.clip();
        if(mirrored){ctx.translate(canvasWidth,0);ctx.scale(-1,1);}
        ctx.drawImage(source,offsetX,offsetY,drawW,drawH);ctx.restore();
      }
    }

    // 6. Live 60fps foreground atmosphere particles (skip in performance mode)
    if (!photorealLive && qualityMode !== 'performance') {
      renderArParticlesFront(
        ctx,
        canvasWidth,
        canvasHeight,
        pose,
        visualProfile,
        dna,
        mapPoint,
        eyeDistPx,
        timeMs
      );
    }
  }

  ctx.restore();

  // 7. Developer-only AR Quality Lab overlays (NEVER active on main stage)
  if (debugOverlays && (debugOverlays.showLandmarks || debugOverlays.showHairMask || debugOverlays.showAnchors)) {
    renderQualityLabDebugOverlays({
      ctx,
      pose,
      mapPoint,
      segmentation,
      overlays: debugOverlays,
      drawW,
      drawH,
      offsetX,
      offsetY,
      canvasWidth,
      mirrored,
    });
  }
}
