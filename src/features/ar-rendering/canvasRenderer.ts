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

// Reusable offscreen buffers (zero per-frame canvas allocations)
let lightSampleCanvas: HTMLCanvasElement | null = null;
let lightSampleCtx: CanvasRenderingContext2D | null = null;
let propWorkCanvas: HTMLCanvasElement | null = null;
let propWorkCtx: CanvasRenderingContext2D | null = null;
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
  frameCounter = (frameCounter + 1) % 6;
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
 * Prepares a conservatively lit & white-balance-tinted copy of a photoreal raster prop
 * on a reusable offscreen buffer so color temperature matches the live camera face.
 */
function prepareLitPropSource(
  img: HTMLImageElement,
  lighting: AmbientLightingEstimate,
  adaptStrength: number,
  qualityMode: ARQualityMode
): HTMLImageElement | HTMLCanvasElement {
  if (
    typeof document === 'undefined' ||
    adaptStrength <= 0.05 ||
    qualityMode === 'performance' ||
    img.naturalWidth <= 0 ||
    img.naturalHeight <= 0
  ) {
    return img;
  }

  const w = Math.min(640, img.naturalWidth);
  const h = Math.round((img.naturalHeight * w) / img.naturalWidth);
  if (w < 8 || h < 8) return img;

  if (!propWorkCanvas) {
    propWorkCanvas = document.createElement('canvas');
  }
  if (propWorkCanvas.width !== w || propWorkCanvas.height !== h) {
    propWorkCanvas.width = w;
    propWorkCanvas.height = h;
    propWorkCtx = propWorkCanvas.getContext('2d');
  }
  const pctx = propWorkCtx;
  if (!pctx) return img;

  pctx.clearRect(0, 0, w, h);

  // Conservative exposure + contrast + saturation match
  const b = 1 + (lighting.brightnessFactor - 1) * adaptStrength;
  const c = 1 + (lighting.contrastFactor - 1) * adaptStrength;
  const s = 1 + (lighting.saturationFactor - 1) * adaptStrength;

  pctx.save();
  pctx.filter = `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)})`;
  pctx.drawImage(img, 0, 0, w, h);
  pctx.restore();

  // Subtle white-balance color temperature integration clipped strictly to prop alpha
  if (qualityMode === 'high') {
    const [tr, tg, tb] = lighting.tintRgb;
    pctx.save();
    pctx.globalCompositeOperation = 'source-atop';
    pctx.fillStyle = `rgba(${tr}, ${tg}, ${tb}, ${(0.12 * adaptStrength).toFixed(3)})`;
    pctx.fillRect(0, 0, w, h);
    pctx.restore();
  }

  return propWorkCanvas;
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
  const lighting = photorealLive ? cachedLighting : sampleFaceAmbientLighting(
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

      // Conservative exposure + white-balance color temperature matching for photoreal assets
      const drawSource =
        !photorealLive && asset.ambientAdapt && asset.assetQuality === 'photoreal_png'
          ? prepareLitPropSource(img, lighting, cal.lightingAdapt, qualityMode)
          : img;

      ctx.save();
      ctx.globalAlpha = layerOpacity;

      if (asset.blendMode && asset.blendMode !== 'source-over') {
        ctx.globalCompositeOperation = asset.blendMode;
      }

      if (!photorealLive && asset.ambientAdapt && drawSource === img) {
        const b = 1 + (lighting.brightnessFactor - 1) * cal.lightingAdapt;
        ctx.filter = `brightness(${b.toFixed(2)})`;
      }

      // Soft directional ambient contact shadow beneath hair, hats, blindfold & long beards
      if (!photorealLive && asset.castShadow && qualityMode !== 'performance') {
        ctx.shadowColor = 'rgba(12, 10, 18, 0.32)';
        ctx.shadowBlur = Math.max(5, eyeDistPx * 0.14);
        ctx.shadowOffsetX = -(effectiveYaw / 45) * eyeDistPx * 0.04;
        ctx.shadowOffsetY = Math.max(2, eyeDistPx * 0.05);
      }

      ctx.translate(fit.anchorX + globalOffsetX + yawParallaxX, fit.anchorY + globalOffsetY);
      ctx.rotate(effectiveRoll + (asset.rotationOffsetDeg * Math.PI) / 180);

      const useSliceWarp =
        !photorealLive && Boolean(asset.sliceWarp) &&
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
