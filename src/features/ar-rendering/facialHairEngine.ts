import type { ARAssetDefinition, FacePose2D } from '../../types/iconify';
import type { AmbientLightingEstimate } from './arEffectsEngine';

type MapPointFn = (nx: number, ny: number) => { x: number; y: number };

// Reusable offscreen caches (zero per-frame canvas GC)
let bristleTileCanvas: HTMLCanvasElement | null = null;
let beardWorkCanvas: HTMLCanvasElement | null = null;
let beardWorkCtx: CanvasRenderingContext2D | null = null;

/**
 * Deterministic PRNG so the procedural hair-follicle / bristle tile looks crisp,
 * organic, and identical across sessions without flickering.
 */
function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pre-bakes a 128x128 seamless organic short-beard bristle & hair-follicle tile texture.
 * Contains hundreds of individual tapered 1.5px-4.5px dark espresso/charcoal hairs
 * with natural pore spacing so close-cropped beards look like real facial hair, never a blurry bruise.
 */
function getBristleTileCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (bristleTileCanvas) return bristleTileCanvas;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const rand = mulberry32(42197);

  // Subtle under-follicle dark charcoal pore stippling
  for (let i = 0; i < 1100; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.65 + rand() * 1.05;
    const a = 0.22 + rand() * 0.3;
    ctx.fillStyle = `rgba(26, 20, 17, ${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Individual downward-angled crisp short beard bristles (wrapped around tile edges)
  const tones = [
    [14, 11, 10],
    [24, 19, 16],
    [36, 29, 24],
    [20, 17, 15],
    [58, 50, 45], // subtle salt-and-pepper realistic bristle
  ];

  for (let i = 0; i < 1650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 2.2 + rand() * 3.6;
    const angle = Math.PI * 0.5 + (rand() - 0.5) * 0.44; // downward natural growth grain
    const [tr, tg, tb] = tones[Math.floor(rand() * tones.length)];
    const alpha = 0.52 + rand() * 0.44;
    const lw = 0.7 + rand() * 0.75;

    ctx.strokeStyle = `rgba(${tr}, ${tg}, ${tb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';

    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;

    // Draw wrapped across tile boundaries for seamless tiling
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const sx = x + ox;
        const sy = y + oy;
        if (sx < -6 || sx > size + 6 || sy < -6 || sy > size + 6) continue;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + dx, sy + dy);
        ctx.stroke();
      }
    }
  }

  bristleTileCanvas = c;
  return c;
}

export interface AnatomicalAssetFit {
  anchorX: number;
  anchorY: number;
  widthPx: number;
  heightPx: number;
  drawLeft: number;
  drawTop: number;
}

/**
 * Pure geometry solver computing exact anatomical size & anchor placement for
 * hair, long beards (with mouth-aperture locking), mustaches, and headwear.
 */
export function computeAnatomicalAssetFit(params: {
  asset: ARAssetDefinition;
  pose: FacePose2D;
  drawW: number;
  drawH: number;
  mapPoint: MapPointFn;
  globalScale: number;
  calScale: number;
}): AnatomicalAssetFit {
  const { asset, pose, drawW, mapPoint, globalScale, calScale } = params;
  const eyeDistPx = pose.eyeDistance * drawW;
  const templePx = (pose.templeWidth ?? pose.eyeDistance * 2.15) * drawW;
  const jawPx = (pose.jawWidth ?? pose.eyeDistance * 2.05) * drawW;
  const mouthPx = (pose.mouthWidth ?? pose.eyeDistance * 0.78) * drawW;

  let refSpanPx = eyeDistPx;
  if (asset.fitMode === 'temple_width') {
    refSpanPx = templePx;
  } else if (asset.fitMode === 'jaw_width') {
    refSpanPx = jawPx;
  } else if (asset.fitMode === 'mouth_width') {
    refSpanPx = mouthPx;
  }

  const combinedScale = globalScale * calScale;
  const widthPx = refSpanPx * asset.widthRatio * combinedScale;
  // Long beards elongate softly when jaw opens
  const jawStretch = asset.jawReactive ? 1 + pose.jawOpen * 0.14 : 1;
  const heightPx = widthPx * asset.aspectRatio * jawStretch;

  // Special precision lock for full long beards with a transparent mouth aperture (e.g. Karl Marx):
  // Anchor directly to real mouthCenter so the beard's mouth hole aligns 1:1 with the user's real lips!
  if (typeof asset.mouthApertureY === 'number' && pose.mouthCenter) {
    const mcPx = mapPoint(pose.mouthCenter.x, pose.mouthCenter.y);
    const localOffsetY = asset.offsetYRatio * eyeDistPx * combinedScale;
    return {
      anchorX: mcPx.x,
      anchorY: mcPx.y,
      widthPx,
      heightPx,
      drawLeft: -widthPx * asset.pivotX,
      drawTop: -heightPx * asset.mouthApertureY + localOffsetY,
    };
  }

  const anchorNorm = pose.anchors[asset.anchor] || pose.anchors.eyes;
  const anchorPx = mapPoint(anchorNorm.x, anchorNorm.y);
  const jawDeltaY = asset.jawReactive ? pose.jawOpen * eyeDistPx * 0.2 : 0;
  const localOffsetY = asset.offsetYRatio * eyeDistPx * combinedScale + jawDeltaY;

  return {
    anchorX: anchorPx.x,
    anchorY: anchorPx.y,
    widthPx,
    heightPx,
    drawLeft: -widthPx * asset.pivotX,
    drawTop: -heightPx * asset.pivotY + localOffsetY,
  };
}

/**
 * Renders a hyper-natural, 468-landmark anatomical close-cropped beard & mustache
 * (e.g. Volodymyr Zelensky) that hugs the real cheeks, jawline, chin, and upper lip,
 * cleanly cuts out the user's real moving lips & nostrils, and uses a pre-baked organic
 * hair-follicle bristle texture instead of a flat shadow or rigid shield.
 */
export function renderAnatomicalShortBeard(opts: {
  ctx: CanvasRenderingContext2D;
  pose: FacePose2D;
  mapPoint: MapPointFn;
  drawW: number;
  canvasWidth: number;
  canvasHeight: number;
  effectiveRoll: number;
  lighting: AmbientLightingEstimate;
  opacity: number;
  density: number; // 0.25..1.35
  tintHex?: string;
}): boolean {
  const {
    ctx,
    pose,
    mapPoint,
    drawW,
    canvasWidth,
    canvasHeight,
    effectiveRoll,
    lighting,
    opacity,
    density,
  } = opts;

  const jaw = pose.jawContour;
  const cheekL = pose.cheekBeardLeft;
  const cheekR = pose.cheekBeardRight;
  const mouth = pose.mouthOuter;
  const nostrils = pose.nostrils;

  if (!jaw || jaw.length < 15 || !mouth || mouth.length < 12) {
    return false;
  }

  const tile = getBristleTileCanvas();
  if (!tile) return false;

  const jawPx = jaw.map((p) => mapPoint(p.x, p.y));
  const mouthPx = mouth.map((p) => mapPoint(p.x, p.y));
  const eyeDistPx = pose.eyeDistance * drawW;

  // Compute tight bounding box around the jawline so offscreen work canvas stays compact & super fast
  let minX = canvasWidth;
  let minY = canvasHeight;
  let maxX = 0;
  let maxY = 0;
  for (const p of jawPx) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.ceil(eyeDistPx * 0.45);
  minX = Math.max(0, Math.floor(minX - pad));
  minY = Math.max(0, Math.floor(minY - pad * 1.4));
  maxX = Math.min(canvasWidth, Math.ceil(maxX + pad));
  maxY = Math.min(canvasHeight, Math.ceil(maxY + pad * 0.6));

  const bw = maxX - minX;
  const bh = maxY - minY;
  if (bw < 16 || bh < 16) return false;

  if (!beardWorkCanvas) {
    beardWorkCanvas = document.createElement('canvas');
  }
  if (beardWorkCanvas.width !== bw || beardWorkCanvas.height !== bh) {
    beardWorkCanvas.width = bw;
    beardWorkCanvas.height = bh;
    beardWorkCtx = beardWorkCanvas.getContext('2d');
  }
  const wctx = beardWorkCtx;
  if (!wctx) return false;

  wctx.clearRect(0, 0, bw, bh);

  // Mouth centroid & chin/nose anchors in local work-canvas coords
  const chinLocal = { x: jawPx[10].x - minX, y: jawPx[10].y - minY };
  const noseBasePx = nostrils ? mapPoint(nostrils.base.x, nostrils.base.y) : mapPoint(pose.anchors.upper_lip.x, pose.anchors.upper_lip.y);
  const noseLocal = { x: noseBasePx.x - minX, y: noseBasePx.y - minY };

  let mcx = 0;
  let mcy = 0;
  for (const p of mouthPx) {
    mcx += p.x;
    mcy += p.y;
  }
  mcx = mcx / mouthPx.length - minX;
  mcy = mcy / mouthPx.length - minY;

  // Build anatomical upper cheek + philtrum contour connecting jaw[0] (left ear) -> left cheek -> philtrum -> right cheek -> jaw[20] (right ear)
  const upperLine: { x: number; y: number }[] = [];
  if (cheekL && cheekL.length >= 6 && cheekR && cheekR.length >= 6) {
    const clPx = cheekL.map((p) => mapPoint(p.x, p.y));
    const crPx = cheekR.map((p) => mapPoint(p.x, p.y));

    // Blend cheek points slightly lower along upper cheeks for a realistic trimmed Zelensky beard line
    for (let i = 0; i < clPx.length - 1; i++) {
      const t = i / (clPx.length - 1);
      const drop = Math.sin(t * Math.PI) * eyeDistPx * 0.14;
      upperLine.push({ x: clPx[i].x - minX, y: clPx[i].y - minY + drop });
    }
    // Bridge across upper lip philtrum (cleanly below nose base!)
    const upperLipTopY = mouthPx[5].y - minY; // landmark 0 (philtrum / cupid's bow)
    const mustacheTopY = noseLocal.y * 0.58 + upperLipTopY * 0.42;
    const leftWingX = nostrils ? mapPoint(nostrils.left.x, nostrils.left.y).x - minX : mcx - eyeDistPx * 0.22;
    const rightWingX = nostrils ? mapPoint(nostrils.right.x, nostrils.right.y).x - minX : mcx + eyeDistPx * 0.22;

    upperLine.push({ x: mouthPx[0].x - minX, y: (mouthPx[0].y - minY + mustacheTopY) * 0.5 });
    upperLine.push({ x: leftWingX, y: mustacheTopY });
    upperLine.push({ x: noseLocal.x, y: mustacheTopY + eyeDistPx * 0.02 });
    upperLine.push({ x: rightWingX, y: mustacheTopY });
    upperLine.push({ x: mouthPx[10].x - minX, y: (mouthPx[10].y - minY + mustacheTopY) * 0.5 });

    for (let i = crPx.length - 2; i >= 0; i--) {
      const t = i / (crPx.length - 1);
      const drop = Math.sin(t * Math.PI) * eyeDistPx * 0.14;
      upperLine.push({ x: crPx[i].x - minX, y: crPx[i].y - minY + drop });
    }
  } else {
    upperLine.push({ x: jawPx[0].x - minX, y: jawPx[0].y - minY });
    upperLine.push({ x: mcx, y: noseLocal.y + eyeDistPx * 0.04 });
    upperLine.push({ x: jawPx[jawPx.length - 1].x - minX, y: jawPx[jawPx.length - 1].y - minY });
  }

  // Lower jawline contour hugging just inside the jawbone (never leaking onto the neck!)
  const lowerLine = jawPx.map((p, idx) => {
    const distFromCenter = Math.abs(idx - 10) / 10;
    // Slight inward lift at jaw underside (1%..3%) so beard terminates cleanly on the chin rim
    const liftY = (1 - distFromCenter * 0.5) * eyeDistPx * 0.015;
    return { x: p.x - minX, y: p.y - minY - liftY };
  });

  // 1. Draw soft feathered anatomical beard silhouette mask on work canvas
  const featherPx = Math.max(2.2, eyeDistPx * 0.055);
  wctx.save();
  wctx.filter = `blur(${featherPx.toFixed(1)}px)`;

  // Vertical & radial density falloff: crisp on chin/jaw/mustache, soft faded edge on upper cheeks
  const densityGrad = wctx.createLinearGradient(mcx, noseLocal.y - eyeDistPx * 0.2, mcx, chinLocal.y + eyeDistPx * 0.1);
  densityGrad.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
  densityGrad.addColorStop(0.28, 'rgba(0, 0, 0, 0.62)');
  densityGrad.addColorStop(0.68, 'rgba(0, 0, 0, 0.86)');
  densityGrad.addColorStop(1, 'rgba(0, 0, 0, 0.92)');

  wctx.fillStyle = densityGrad;
  wctx.beginPath();
  wctx.moveTo(upperLine[0].x, upperLine[0].y);
  for (let i = 1; i < upperLine.length; i++) {
    wctx.lineTo(upperLine[i].x, upperLine[i].y);
  }
  for (let i = lowerLine.length - 1; i >= 0; i--) {
    wctx.lineTo(lowerLine[i].x, lowerLine[i].y);
  }
  wctx.closePath();
  wctx.fill();
  wctx.restore();

  // 2. Cut out real mouth/lips + subtle under-lip skin clearance so speech/smiles are 100% natural!
  wctx.save();
  wctx.globalCompositeOperation = 'destination-out';
  wctx.filter = `blur(${Math.max(1.6, eyeDistPx * 0.032).toFixed(1)}px)`;
  wctx.fillStyle = '#000000';
  wctx.beginPath();
  for (let i = 0; i < mouthPx.length; i++) {
    // Expand mouth polygon slightly (7% outward from mouth centroid) so lip vermilion is 100% clean
    const lx = mouthPx[i].x - minX;
    const ly = mouthPx[i].y - minY;
    const ex = mcx + (lx - mcx) * 1.08;
    const ey = mcy + (ly - mcy) * 1.14;
    if (i === 0) wctx.moveTo(ex, ey);
    else wctx.lineTo(ex, ey);
  }
  wctx.closePath();
  wctx.fill();

  // Subtle side-of-lower-lip skin dip (real beards thin out just beside the soul patch!)
  const dipRadius = eyeDistPx * 0.13;
  wctx.globalAlpha = 0.62;
  wctx.beginPath();
  wctx.ellipse(
    mcx - eyeDistPx * 0.17,
    mcy + eyeDistPx * 0.19,
    dipRadius * 1.15,
    dipRadius * 0.68,
    effectiveRoll,
    0,
    Math.PI * 2
  );
  wctx.fill();
  wctx.beginPath();
  wctx.ellipse(
    mcx + eyeDistPx * 0.17,
    mcy + eyeDistPx * 0.19,
    dipRadius * 1.15,
    dipRadius * 0.68,
    effectiveRoll,
    0,
    Math.PI * 2
  );
  wctx.fill();
  wctx.restore();

  // 3. Fill strictly inside the masked beard area with organic rotated hair-follicle bristle texture
  //    First lock alpha silhouette via source-in with ambient-matched charcoal follicle base,
  //    then layer dense directional bristles with source-atop so pixels are never erased!
  wctx.save();
  wctx.globalCompositeOperation = 'source-in';
  const shadeLuma = Math.round(28 * lighting.brightnessFactor);
  wctx.fillStyle = `rgba(${shadeLuma + 8}, ${shadeLuma + 3}, ${shadeLuma}, 0.72)`;
  wctx.fillRect(0, 0, bw, bh);

  const pattern = wctx.createPattern(tile, 'repeat');
  if (pattern) {
    const tileScale = Math.max(0.45, Math.min(1.45, eyeDistPx / 96));
    wctx.globalCompositeOperation = 'source-atop';
    wctx.save();
    wctx.translate(mcx, mcy);
    wctx.rotate(effectiveRoll);
    wctx.scale(tileScale, tileScale);
    wctx.globalAlpha = Math.min(1, 0.96 * density);
    wctx.fillStyle = pattern;
    wctx.fillRect(-bw / tileScale, -bh / tileScale, (bw * 2) / tileScale, (bh * 2) / tileScale);
    wctx.restore();
  }
  wctx.restore();

  // 4. Composite onto main frame in two natural optical passes:
  //    Pass A (multiply): blends dark stubble seamlessly into skin shadows & warm/cool lighting
  //    Pass B (source-over): adds crisp fine micro-bristle edge definition on top
  const clampedDensity = Math.max(0.25, Math.min(1.35, density));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = Math.min(0.95, opacity * 0.82 * clampedDensity);
  ctx.drawImage(beardWorkCanvas, minX, minY);

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.min(0.88, opacity * 0.64 * clampedDensity);
  ctx.drawImage(beardWorkCanvas, minX, minY);
  ctx.restore();

  return true;
}
