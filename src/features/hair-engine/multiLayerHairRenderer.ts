/**
 * Browser Canvas2D Multi-Layer 2.5D Pose-Aware Hair Compositor & 8-Mode Debug Renderer.
 *
 * Implements Workstream A compositing discipline:
 * - Straight decontaminated alpha (0% green/white boundary halo).
 * - Zero outer-silhouette drop shadows (eliminates floating wig sticker halo).
 * - Asset-only exposure, white-balance & webcam optical sharpness matching (`textureSharpness`).
 * - Independent anatomical layer transforms (`left_temple`, `right_temple`, `front_crown`).
 * - 100% preservation of all unrelated webcam pixels.
 * - All 8 required developer debug views (`raw_camera`, `source_asset`, `alpha_mask`,
 *   `hair_segmentation`, `scalp_proxy`, `hairline_anchors`, `occlusion`, `final_composite`).
 */

import type { FacePose2D, HairSegmentationData } from '../../types/iconify';
import type { AmbientLightingEstimate } from '../ar-rendering/arEffectsEngine';
import {
  computeMultiLayerHairTransforms,
  DEFAULT_TRUMP_HAIR_CALIBRATION,
  TRUMP_COMBOVER_ASSET_SPEC,
  type HairAssetCalibrationProfile,
  type HairDebugViewMode,
  type MultiLayerTransformPlan,
} from './hairAssetPipeline';

const layerImageCache = new Map<string, HTMLImageElement>();
const layerLoadingSet = new Set<string>();

let layerWorkCanvas: HTMLCanvasElement | null = null;
let layerWorkCtx: CanvasRenderingContext2D | null = null;
let hairCompositeCanvas: HTMLCanvasElement | null = null;
let hairCompositeCtx: CanvasRenderingContext2D | null = null;

function getOrLoadLayerImage(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const cached = layerImageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  if (!layerLoadingSet.has(url)) {
    layerLoadingSet.add(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      layerImageCache.set(url, img);
      layerLoadingSet.delete(url);
    };
    img.onerror = () => {
      layerLoadingSet.delete(url);
    };
    img.src = url;
  }
  return null;
}

export function preloadTrumpMultiLayerAssets(): void {
  for (const layer of TRUMP_COMBOVER_ASSET_SPEC.layers) {
    getOrLoadLayerImage(layer.imageUrl);
  }
  getOrLoadLayerImage(TRUMP_COMBOVER_ASSET_SPEC.combinedFallbackUrl);
}

/**
 * Prepares a single hair layer on a reusable offscreen buffer with:
 * - Asset-only exposure, contrast, saturation & white-balance matching (`lightingAdapt`)
 * - Asset-only webcam optical sharpness matching (`textureSharpness`) — NEVER blurs webcam video!
 * - Optional inner-hairline lower edge feathering (`edgeSoftness`)
 */
function prepareProcessedHairLayer(
  img: HTMLImageElement,
  lighting: AmbientLightingEstimate,
  cal: HairAssetCalibrationProfile,
  isFrontCrown: boolean
): HTMLCanvasElement | HTMLImageElement {
  if (typeof document === 'undefined' || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return img;
  }

  const w = Math.min(640, img.naturalWidth);
  const h = Math.round((img.naturalHeight * w) / img.naturalWidth);
  if (w < 8 || h < 8) return img;

  if (!layerWorkCanvas) {
    layerWorkCanvas = document.createElement('canvas');
  }
  if (layerWorkCanvas.width !== w || layerWorkCanvas.height !== h) {
    layerWorkCanvas.width = w;
    layerWorkCanvas.height = h;
    layerWorkCtx = layerWorkCanvas.getContext('2d');
  }
  const lctx = layerWorkCtx;
  if (!lctx) return img;

  lctx.clearRect(0, 0, w, h);

  // Conservative exposure + contrast + saturation matching (asset ONLY)
  const adapt = Math.max(0, Math.min(1, cal.lightingAdapt));
  const b = 1.03 + (lighting.brightnessFactor - 1) * adapt * 0.82;
  const c = 1.04 + (lighting.contrastFactor - 1) * adapt * 0.65;
  // Preserve warm golden-wheat blonde identity instead of washing into pale grey-beige
  const s = 1.18 + (lighting.saturationFactor - 1) * adapt * 0.45;

  // Webcam optical MTF sharpness match (0 = ~1.4px soft webcam match, 1 = crisp 0px)
  const blurPx = Math.max(0, (1 - cal.textureSharpness) * 1.4);

  lctx.save();
  const filterParts = [
    `brightness(${b.toFixed(2)})`,
    `contrast(${c.toFixed(2)})`,
    `saturate(${s.toFixed(2)})`,
  ];
  if (blurPx >= 0.08) {
    filterParts.push(`blur(${blurPx.toFixed(2)}px)`);
  }
  lctx.filter = filterParts.join(' ');
  lctx.drawImage(img, 0, 0, w, h);
  lctx.restore();

  // Gentle golden-wheat chromatic preservation + subtle ambient white-balance tint strictly clipped to hair alpha
  lctx.save();
  lctx.globalCompositeOperation = 'source-atop';
  lctx.fillStyle = 'rgba(218, 174, 96, 0.14)';
  lctx.fillRect(0, 0, w, h);
  if (adapt > 0.05) {
    const [tr, tg, tb] = lighting.tintRgb;
    lctx.fillStyle = `rgba(${tr}, ${tg}, ${tb}, ${(0.08 * adapt).toFixed(3)})`;
    lctx.fillRect(0, 0, w, h);
  }
  lctx.restore();

  // Soft forehead hairline edge feathering strictly on the lowest inner wispy fringe (asset ONLY)
  if (cal.edgeSoftness > 0.05) {
    lctx.save();
    lctx.globalCompositeOperation = 'destination-out';
    if (isFrontCrown) {
      const grad = lctx.createLinearGradient(0, h * 0.64, 0, h * 0.86);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.65, `rgba(0,0,0,${(cal.edgeSoftness * 0.16).toFixed(3)})`);
      grad.addColorStop(1, `rgba(0,0,0,${(cal.edgeSoftness * 0.48).toFixed(3)})`);
      lctx.fillStyle = grad;
      lctx.fillRect(0, h * 0.64, w, h * 0.36);
    } else {
      // Soft sideburn bottom taper feather
      const grad = lctx.createLinearGradient(0, h * 0.76, 0, h * 0.96);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(cal.edgeSoftness * 0.65).toFixed(3)})`);
      lctx.fillStyle = grad;
      lctx.fillRect(0, h * 0.76, w, h * 0.24);
    }
    lctx.restore();
  }

  return layerWorkCanvas;
}

function resolveAnatomicalAnchors(
  pose: FacePose2D,
  mapPoint: (nx: number, ny: number) => { x: number; y: number },
  drawW: number
) {
  // Forehead hairline center: prefer actual MediaPipe foreheadHairline midpoint (landmark 10)
  let foreheadAnchorPx = mapPoint(pose.anchors.crown.x, pose.anchors.crown.y);
  if (pose.foreheadHairline && pose.foreheadHairline.length >= 3) {
    const midIdx = Math.floor(pose.foreheadHairline.length / 2);
    const fhMid = pose.foreheadHairline[midIdx];
    foreheadAnchorPx = mapPoint(fhMid.x, fhMid.y);
  }

  // Map left & right temples and sort strictly by screen X so leftTemple is always viewer-left
  const rawLeft = pose.leftTemple
    ? mapPoint(pose.leftTemple.x, pose.leftTemple.y)
    : { x: foreheadAnchorPx.x - pose.eyeDistance * drawW * 0.95, y: foreheadAnchorPx.y + pose.eyeDistance * drawW * 0.3 };
  const rawRight = pose.rightTemple
    ? mapPoint(pose.rightTemple.x, pose.rightTemple.y)
    : { x: foreheadAnchorPx.x + pose.eyeDistance * drawW * 0.95, y: foreheadAnchorPx.y + pose.eyeDistance * drawW * 0.3 };

  const screenLeftTemple = rawLeft.x <= rawRight.x ? rawLeft : rawRight;
  const screenRightTemple = rawLeft.x <= rawRight.x ? rawRight : rawLeft;

  const templeWidthPx = Math.max(
    24,
    Math.hypot(
      screenRightTemple.x - screenLeftTemple.x,
      screenRightTemple.y - screenLeftTemple.y
    ) || (pose.templeWidth || pose.eyeDistance * 2.05) * drawW
  );

  const faceHeightPx = Math.max(
    30,
    (pose.faceHeight || pose.eyeDistance * 2.55) * drawW
  );

  return {
    foreheadAnchorPx,
    leftTemplePx: screenLeftTemple,
    rightTemplePx: screenRightTemple,
    templeWidthPx,
    faceHeightPx,
  };
}

function drawMultiLayerToBuffer(opts: {
  targetCtx: CanvasRenderingContext2D;
  plan: MultiLayerTransformPlan;
  lighting: AmbientLightingEstimate;
  cal: HairAssetCalibrationProfile;
  mirrored: boolean;
  globalOffsetX: number;
  globalOffsetY: number;
}): boolean {
  const { targetCtx, plan, lighting, cal, mirrored, globalOffsetX, globalOffsetY } = opts;

  const leftSpec = TRUMP_COMBOVER_ASSET_SPEC.layers.find((l) => l.id === 'left_temple')!;
  const rightSpec = TRUMP_COMBOVER_ASSET_SPEC.layers.find((l) => l.id === 'right_temple')!;
  const frontSpec = TRUMP_COMBOVER_ASSET_SPEC.layers.find((l) => l.id === 'front_crown')!;

  const leftImg = getOrLoadLayerImage(leftSpec.imageUrl);
  const rightImg = getOrLoadLayerImage(rightSpec.imageUrl);
  const frontImg = getOrLoadLayerImage(frontSpec.imageUrl);
  const fallbackImg = getOrLoadLayerImage(TRUMP_COMBOVER_ASSET_SPEC.combinedFallbackUrl);

  const hasSplitLayers = Boolean(leftImg && rightImg && frontImg);
  if (!hasSplitLayers && !fallbackImg) {
    preloadTrumpMultiLayerAssets();
    return false;
  }

  // Helper: draw one transformed layer with straight alpha and ZERO outer drop shadow
  const drawLayer = (
    img: HTMLImageElement,
    layerPlan: {
      anchorX: number;
      anchorY: number;
      widthPx: number;
      heightPx: number;
      drawLeft: number;
      drawTop: number;
      rotationRad: number;
      scaleX: number;
      opacity: number;
    },
    isFrontCrown: boolean
  ) => {
    if (layerPlan.opacity <= 0.01) return;
    const processed = prepareProcessedHairLayer(img, lighting, cal, isFrontCrown);
    targetCtx.save();
    targetCtx.globalAlpha = layerPlan.opacity;
    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.translate(layerPlan.anchorX + globalOffsetX, layerPlan.anchorY + globalOffsetY);
    targetCtx.rotate(layerPlan.rotationRad);
    // Keep natural comb-over sweep orientation consistent across mirrored preview
    targetCtx.scale(layerPlan.scaleX * (mirrored ? 1 : 1), 1);
    targetCtx.drawImage(
      processed,
      layerPlan.drawLeft,
      layerPlan.drawTop,
      layerPlan.widthPx,
      layerPlan.heightPx
    );
    targetCtx.restore();
  };

  if (hasSplitLayers && leftImg && rightImg && frontImg) {
    // Back-to-front anatomical order: left temple -> right temple -> front swept crown
    drawLayer(leftImg, plan.leftTemple, false);
    drawLayer(rightImg, plan.rightTemple, false);
    drawLayer(frontImg, plan.frontCrown, true);
  } else if (fallbackImg) {
    drawLayer(fallbackImg, plan.frontCrown, true);
  }

  return true;
}

export interface RenderMultiLayerHairOptions {
  ctx: CanvasRenderingContext2D;
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  drawW: number;
  drawH: number;
  offsetX: number;
  offsetY: number;
  mirrored: boolean;
  pose: FacePose2D;
  mapPoint: (nx: number, ny: number) => { x: number; y: number };
  effectiveRoll: number;
  lighting: AmbientLightingEstimate;
  calibration?: HairAssetCalibrationProfile;
  segmentation?: HairSegmentationData | null;
  globalOpacity: number;
  globalOffsetX?: number;
  globalOffsetY?: number;
  debugView?: HairDebugViewMode;
}

/**
 * Renders the decontaminated 3-layer 2.5D Trump comb-over or any of the 8 developer debug views.
 * Returns `true` if handled (so the legacy single-sprite path does not double-draw).
 */
export function renderMultiLayerHairAsset(opts: RenderMultiLayerHairOptions): boolean {
  const {
    ctx,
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
    segmentation,
    globalOpacity,
    globalOffsetX = 0,
    globalOffsetY = 0,
    debugView = 'final_composite',
  } = opts;

  const cal: HairAssetCalibrationProfile = opts.calibration || DEFAULT_TRUMP_HAIR_CALIBRATION;

  // Debug View 1: Raw camera (untouched base camera frame is already drawn on ctx!)
  if (debugView === 'raw_camera') {
    return true;
  }

  // Debug View 2: Source asset (checkerboard transparency backdrop + raw decontaminated asset + layer guides)
  if (debugView === 'source_asset') {
    ctx.save();
    // Neutral checkerboard to expose any halo/fringe contamination immediately
    const tile = 16;
    for (let y = 0; y < canvasHeight; y += tile) {
      for (let x = 0; x < canvasWidth; x += tile) {
        const dark = ((x / tile + y / tile) & 1) === 0;
        ctx.fillStyle = dark ? '#27272A' : '#3F3F46';
        ctx.fillRect(x, y, tile, tile);
      }
    }
    const combined = getOrLoadLayerImage(TRUMP_COMBOVER_ASSET_SPEC.combinedFallbackUrl);
    if (combined) {
      const pad = 28;
      const availW = canvasWidth - pad * 2;
      const availH = canvasHeight - pad * 2;
      const scale = Math.min(availW / combined.naturalWidth, availH / combined.naturalHeight);
      const dw = combined.naturalWidth * scale;
      const dh = combined.naturalHeight * scale;
      const dx = (canvasWidth - dw) * 0.5;
      const dy = (canvasHeight - dh) * 0.5;
      ctx.drawImage(combined, dx, dy, dw, dh);

      // Layer seam overlay annotations
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(dx, dy, dw, dh);
      ctx.beginPath();
      ctx.moveTo(dx + dw * 0.34, dy);
      ctx.lineTo(dx + dw * 0.34, dy + dh);
      ctx.moveTo(dx + dw * 0.66, dy);
      ctx.lineTo(dx + dw * 0.66, dy + dh);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(9,9,11,0.78)';
      ctx.fillRect(10, 10, canvasWidth - 20, 26);
      ctx.fillStyle = '#E4E4E7';
      ctx.font = '11px monospace';
      ctx.fillText(
        `SOURCE ASSET · ${combined.naturalWidth}x${combined.naturalHeight} · STRAIGHT DECONTAMINATED ALPHA (3 LAYERS)`,
        18,
        27
      );
    } else {
      preloadTrumpMultiLayerAssets();
    }
    ctx.restore();
    return true;
  }

  const anchors = resolveAnatomicalAnchors(pose, mapPoint, drawW);
  const plan = computeMultiLayerHairTransforms({
    foreheadAnchorPx: anchors.foreheadAnchorPx,
    leftTemplePx: anchors.leftTemplePx,
    rightTemplePx: anchors.rightTemplePx,
    templeWidthPx: anchors.templeWidthPx,
    faceHeightPx: anchors.faceHeightPx,
    rollRad: effectiveRoll,
    yawDeg: pose.yawDeg,
    pitchDeg: pose.pitchDeg,
    mirrored,
    calibration: cal,
    globalOpacity,
  });

  // Render the 3-layer hair onto a reusable transparent canvas matching canvasWidth x canvasHeight
  if (!hairCompositeCanvas) {
    hairCompositeCanvas = document.createElement('canvas');
  }
  if (hairCompositeCanvas.width !== canvasWidth || hairCompositeCanvas.height !== canvasHeight) {
    hairCompositeCanvas.width = canvasWidth;
    hairCompositeCanvas.height = canvasHeight;
    hairCompositeCtx = hairCompositeCanvas.getContext('2d', { willReadFrequently: true });
  }
  const hctx = hairCompositeCtx;
  if (!hctx) return false;

  hctx.clearRect(0, 0, canvasWidth, canvasHeight);
  const drew = drawMultiLayerToBuffer({
    targetCtx: hctx,
    plan,
    lighting,
    cal,
    mirrored,
    globalOffsetX,
    globalOffsetY,
  });

  // Debug View 3: Alpha mask (pure grayscale alpha matte on black)
  if (debugView === 'alpha_mask') {
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    try {
      const imgData = hctx.getImageData(0, 0, canvasWidth, canvasHeight);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        d[i] = a;
        d[i + 1] = a;
        d[i + 2] = a;
        d[i + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      ctx.drawImage(hairCompositeCanvas, 0, 0);
    }
    ctx.fillStyle = 'rgba(9,9,11,0.75)';
    ctx.fillRect(10, 10, 290, 24);
    ctx.fillStyle = '#A7F3D0';
    ctx.font = '11px monospace';
    ctx.fillText('ALPHA MASK · WHITE=OPAQUE · GRAY=FEATHER', 16, 26);
    ctx.restore();
    return true;
  }

  // Debug View 4: Hair segmentation mask (natural hair mask overlaid on camera)
  if (debugView === 'hair_segmentation') {
    ctx.save();
    if (segmentation?.hairMask) {
      ctx.globalAlpha = 0.55;
      if (mirrored) {
        ctx.translate(canvasWidth, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(segmentation.hairMask, offsetX, offsetY, drawW, drawH);
    }
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(9,9,11,0.78)';
    ctx.fillRect(10, 10, 340, 24);
    ctx.fillStyle = '#38BDF8';
    ctx.font = '11px monospace';
    const pct = Math.round((segmentation?.naturalHairOverhang ?? 0) * 100);
    ctx.fillText(
      segmentation?.hairMask
        ? `NATURAL HAIR SEGMENTATION · OVERHANG ${pct}%`
        : 'HAIR SEGMENTATION MASK UNAVAILABLE',
      16,
      26
    );
    ctx.restore();
    return true;
  }

  // Debug View 5: Scalp proxy (cranial ellipsoid + yaw/pitch/roll axes + layer envelopes)
  if (debugView === 'scalp_proxy') {
    ctx.save();
    ctx.globalAlpha = 0.35;
    if (drew) ctx.drawImage(hairCompositeCanvas, 0, 0);
    ctx.globalAlpha = 1;

    // Cranial ellipsoid proxy
    ctx.save();
    ctx.translate(plan.scalpEllipse.cx, plan.scalpEllipse.cy);
    ctx.rotate(plan.frontCrown.rotationRad);
    ctx.strokeStyle = '#38BDF8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, plan.scalpEllipse.rx, plan.scalpEllipse.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Temple span line
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(anchors.leftTemplePx.x, anchors.leftTemplePx.y);
    ctx.lineTo(anchors.rightTemplePx.x, anchors.rightTemplePx.y);
    ctx.stroke();

    ctx.fillStyle = 'rgba(9,9,11,0.8)';
    ctx.fillRect(10, 10, 360, 24);
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '11px monospace';
    ctx.fillText(
      `SCALP PROXY · RX=${Math.round(plan.scalpEllipse.rx)} RY=${Math.round(plan.scalpEllipse.ry)} · YAW=${Math.round(pose.yawDeg)}°`,
      16,
      26
    );
    ctx.restore();
    return true;
  }

  // Debug View 6: Hairline anchors (forehead contour + hairline control points + temple anchors)
  if (debugView === 'hairline_anchors') {
    ctx.save();
    ctx.globalAlpha = 0.55;
    if (drew) ctx.drawImage(hairCompositeCanvas, 0, 0);
    ctx.globalAlpha = 1;

    if (pose.foreheadHairline && pose.foreheadHairline.length >= 2) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const p0 = mapPoint(pose.foreheadHairline[0].x, pose.foreheadHairline[0].y);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pose.foreheadHairline.length; i++) {
        const pi = mapPoint(pose.foreheadHairline[i].x, pose.foreheadHairline[i].y);
        ctx.lineTo(pi.x, pi.y);
      }
      ctx.stroke();
    }

    const drawMarker = (x: number, y: number, color: string, label: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = '10px monospace';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, x + 7, y + 3);
    };

    const leftMarkerX = anchors.leftTemplePx.x + (plan.leftTemple.anchorX - plan.frontCrown.anchorX) + globalOffsetX;
    const rightMarkerX = anchors.rightTemplePx.x + (plan.rightTemple.anchorX - plan.frontCrown.anchorX) + globalOffsetX;
    drawMarker(anchors.foreheadAnchorPx.x, anchors.foreheadAnchorPx.y, '#FACC15', 'FH_LM10');
    drawMarker(plan.frontCrown.anchorX + globalOffsetX, plan.frontCrown.anchorY + globalOffsetY, '#A855F7', 'CROWN_PIVOT');
    drawMarker(leftMarkerX, anchors.leftTemplePx.y + globalOffsetY, '#34D399', 'L_TEMPLE');
    drawMarker(rightMarkerX, anchors.rightTemplePx.y + globalOffsetY, '#F472B6', 'R_TEMPLE');
    ctx.restore();
    return true;
  }

  // Debug View 7: Occlusion (skull depth proxy + yaw far-temple occlusion state + natural hair leak)
  if (debugView === 'occlusion') {
    ctx.save();
    if (segmentation?.hairMask) {
      ctx.save();
      ctx.globalAlpha = 0.42;
      if (mirrored) {
        ctx.translate(canvasWidth, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(segmentation.hairMask, offsetX, offsetY, drawW, drawH);
      ctx.restore();
    }
    if (drew) {
      ctx.globalAlpha = 0.8;
      ctx.drawImage(hairCompositeCanvas, 0, 0);
      ctx.globalAlpha = 1;
    }

    // Draw skull occluder silhouette
    ctx.save();
    ctx.translate(plan.scalpEllipse.cx, plan.scalpEllipse.cy);
    ctx.rotate(plan.frontCrown.rotationRad);
    ctx.strokeStyle = '#F43F5E';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, plan.scalpEllipse.rx, plan.scalpEllipse.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(9,9,11,0.82)';
    ctx.fillRect(10, 10, 405, 24);
    ctx.fillStyle = '#FDA4AF';
    ctx.font = '11px monospace';
    ctx.fillText(
      `OCCLUSION · L_TMP=${plan.leftTemple.occludedBySkull ? 'FADING' : 'VIS'} · R_TMP=${plan.rightTemple.occludedBySkull ? 'FADING' : 'VIS'} · DEPTH=${cal.assetDepth.toFixed(2)}`,
      16,
      26
    );
    ctx.restore();
    return true;
  }

  // Debug View 8 (Default Production): Final Composite
  // Subtle forehead-skin-ONLY inner contact shading along hairline arch (ZERO outer sticker shadow!)
  if (drew) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      plan.frontCrown.anchorX + globalOffsetX,
      plan.hairlineShadowArchY + globalOffsetY,
      plan.frontCrown.widthPx * 0.06,
      plan.frontCrown.anchorX + globalOffsetX,
      plan.hairlineShadowArchY + globalOffsetY,
      plan.frontCrown.widthPx * 0.34
    );
    grad.addColorStop(0, `rgba(24, 18, 14, ${(0.12 * globalOpacity).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(24, 18, 14, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(
      plan.frontCrown.anchorX + globalOffsetX,
      plan.hairlineShadowArchY + globalOffsetY + plan.frontCrown.heightPx * 0.04,
      plan.frontCrown.widthPx * 0.32,
      plan.frontCrown.heightPx * 0.075,
      plan.frontCrown.rotationRad,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    // Composite straight decontaminated multi-layer hair cleanly over untouched webcam pixels
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(hairCompositeCanvas, 0, 0);
    ctx.restore();
  }

  return drew;
}
