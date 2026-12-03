import { CANONICAL_FACE_UVS } from './canonicalFaceMeshData';

export type CanonicalBeardStyle = 'zelensky-short' | 'full-trimmed' | 'uv-diagnostic';

// Canonical MediaPipe landmark rings used directly in UV space (zero manual pixel guessing!)
const JAW_RING_INDICES = [
  234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152,
  377, 400, 378, 379, 365, 397, 288, 361, 323, 454,
] as const;

const CHEEK_UPPER_LEFT = [234, 127, 227, 116, 123, 147, 213, 192, 214, 212, 216, 206, 203, 98] as const;
const CHEEK_UPPER_RIGHT = [327, 423, 426, 436, 432, 434, 416, 433, 376, 352, 345, 447, 356, 454] as const;

export const LIP_OUTER_INDICES = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409,
  291, 375, 321, 405, 314, 17, 84, 181, 91, 146,
] as const;

export const LIP_INNER_INDICES = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415,
  308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
] as const;

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number): number {
  return (
    valueNoise2D(x, y) * 0.55 +
    valueNoise2D(x * 2.13, y * 2.13) * 0.3 +
    valueNoise2D(x * 4.7, y * 4.7) * 0.15
  );
}

/** Reads canonical UV for a MediaPipe landmark index and converts to canvas pixel coords (flipY=true). */
export function getCanonicalUvPx(index: number, size: number): { x: number; y: number; u: number; v: number } {
  const u = CANONICAL_FACE_UVS[index * 2];
  const v = CANONICAL_FACE_UVS[index * 2 + 1];
  return {
    x: u * size,
    y: (1 - v) * size,
    u,
    v,
  };
}

/**
 * Pure point-in-polygon check used both for canonical UV beard density field evaluation
 * and for automated lip-clearance verification.
 */
export function pointInPolygon(px: number, py: number, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToPolygon(px: number, py: number, poly: Array<{ x: number; y: number }>): number {
  let minDistSq = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j].x;
    const ay = poly[j].y;
    const bx = poly[i].x;
    const by = poly[i].y;
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby + 1e-9;
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const dSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}

/**
 * Evaluates anatomical beard density in [0..1] at a canonical UV coordinate (u in [0..1], v in [0..1],
 * where v=1 is forehead and v=0 is chin). Pure & deterministic so it can be unit-tested cleanly.
 */
export function evaluateCanonicalBeardDensity(
  u: number,
  v: number,
  style: Exclude<CanonicalBeardStyle, 'uv-diagnostic'>
): number {
  const isFull = style === 'full-trimmed';

  // Quick reject above mid-cheek / nose base (v > 0.49) or outside ear-to-ear span
  if (v > 0.50 || v < 0.02 || u < 0.015 || u > 0.985) return 0;

  // Build exact canonical UV polygons (cached lazily below)
  const { beardPoly, lipPoly, lipCenter, noseBaseUv } = getCachedUvPolygons(isFull);

  // 1. Strictly exclude lip vermilion + tight natural margin around outer lip border
  if (pointInPolygon(u, v, lipPoly)) return 0;
  const lipDist = distToPolygon(u, v, lipPoly);
  const lipClearMargin = isFull ? 0.0045 : 0.0055;
  if (lipDist < lipClearMargin) {
    return 0;
  }
  const lipEdgeRamp = Math.min(1, (lipDist - lipClearMargin) / 0.009);

  // 2. Must lie inside anatomical cheek-to-jaw-to-chin-to-philtrum UV region
  if (!pointInPolygon(u, v, beardPoly)) return 0;

  // 3. Soft organic edge distance from beard outer boundary (tighter under nostrils, softer on cheeks)
  const edgeDist = distToPolygon(u, v, beardPoly);
  const organicNoise = fbm2D(u * 34 + 7.1, v * 34 + 3.7);
  const distFromCenterX = Math.abs(u - 0.5);
  const inMustacheBand = distFromCenterX < 0.145 && v >= lipCenter.v + 0.032 && v <= noseBaseUv.v + 0.015;
  const edgeFeatherWidth = inMustacheBand ? 0.013 : isFull ? 0.034 : 0.042;
  const noiseAmp = inMustacheBand ? 0.006 : 0.022;
  let edgeRamp = Math.min(1, (edgeDist + (organicNoise - 0.5) * noiseAmp) / edgeFeatherWidth);
  edgeRamp = Math.max(0, Math.min(1, edgeRamp));
  // Smoothstep for natural follicle fade
  edgeRamp = edgeRamp * edgeRamp * (3 - 2 * edgeRamp);

  // 4. Anatomical sub-region density sculpting (Google Meet / real Zelensky beard anatomy):
  //    - Cheek hollows fade softer upward (higher v on outer cheeks)
  //    - Mustache philtrum strip sits cleanly below nostrils (v ~ 0.355..0.396)
  //    - Chin & jawbone are densest
  //    - Subtle bare-skin hollows just left/right of the central soul patch below lower lip
  let regionWeight = 0.88;

  // Upper cheek gradual density taper (natural beard fades smoothly near cheekbone!)
  if (distFromCenterX > 0.14 && v > 0.24) {
    const cheekFade = Math.max(0, Math.min(1, (0.43 - v) / 0.18));
    regionWeight *= 0.35 + 0.65 * cheekFade;
  }

  // Mustache zone (above mouth, below nose base): crisp & well-defined
  if (inMustacheBand) {
    const noseClear = Math.max(0, Math.min(1, (noseBaseUv.v - v + 0.004) / 0.016));
    regionWeight = Math.max(regionWeight, 0.96) * noseClear;
  }

  // Lower-lip side hollows (real beards thin out just beside the central soul patch)
  const sideHollowL = Math.hypot((u - 0.432) / 0.045, (v - 0.232) / 0.032);
  const sideHollowR = Math.hypot((u - 0.568) / 0.045, (v - 0.232) / 0.032);
  const hollowMin = Math.min(sideHollowL, sideHollowR);
  if (hollowMin < 1.0) {
    const hollowCut = isFull ? 0.48 : 0.72;
    regionWeight *= 1 - (1 - hollowMin * hollowMin) * hollowCut;
  }

  // Central soul patch boost right under lower lip center (u ~ 0.50, v ~ 0.21..0.255)
  const soulDist = Math.hypot((u - 0.5) / 0.042, (v - 0.228) / 0.034);
  if (soulDist < 1.0) {
    regionWeight = Math.min(1, regionWeight + (1 - soulDist) * 0.25);
  }

  // Chin & lower jawline richness
  if (v < 0.20) {
    regionWeight = Math.min(1, regionWeight * 1.12);
  }

  const microVar = 0.86 + 0.24 * fbm2D(u * 55 + 11.3, v * 55 + 19.1);
  return Math.max(0, Math.min(1, edgeRamp * lipEdgeRamp * regionWeight * microVar));
}

interface CachedPolys {
  beardPoly: Array<{ x: number; y: number }>;
  lipPoly: Array<{ x: number; y: number }>;
  lipCenter: { u: number; v: number };
  noseBaseUv: { u: number; v: number };
}

const cachedPolyMap = new Map<boolean, CachedPolys>();

function getCachedUvPolygons(isFull: boolean): CachedPolys {
  const existing = cachedPolyMap.get(isFull);
  if (existing) return existing;

  const uvOf = (idx: number) => ({
    x: CANONICAL_FACE_UVS[idx * 2],
    y: CANONICAL_FACE_UVS[idx * 2 + 1],
  });

  // Lip outer ring + centroid
  const rawLip = LIP_OUTER_INDICES.map(uvOf);
  const lipCenterU = rawLip.reduce((s, p) => s + p.x, 0) / rawLip.length;
  const lipCenterV = rawLip.reduce((s, p) => s + p.y, 0) / rawLip.length;
  // Slightly expand outer lip polygon in UV space so vermilion border stays 100% untouched
  const lipPoly = rawLip.map((p) => ({
    x: lipCenterU + (p.x - lipCenterU) * 1.02,
    y: lipCenterV + (p.y - lipCenterV) * 1.03,
  }));

  const noseBase = uvOf(2);
  const nostrilL = uvOf(97);
  const nostrilR = uvOf(326);
  const cheekLift = isFull ? 0.025 : 0.0;

  // Upper cheek-to-philtrum-to-cheek contour
  const upper: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < CHEEK_UPPER_LEFT.length; i++) {
    const p = uvOf(CHEEK_UPPER_LEFT[i]);
    const t = i / (CHEEK_UPPER_LEFT.length - 1);
    // Natural curved cheek trim line dipping gently across mid-cheek
    const curveDip = Math.sin(t * Math.PI) * (isFull ? 0.022 : 0.036);
    upper.push({ x: p.x, y: p.y - curveDip + cheekLift });
  }
  // Philtrum bridge cleanly beneath nostrils (97 -> 2 -> 326)
  upper.push({ x: nostrilL.x, y: nostrilL.y - 0.002 });
  upper.push({ x: noseBase.x, y: noseBase.y - 0.001 });
  upper.push({ x: nostrilR.x, y: nostrilR.y - 0.002 });
  for (let i = 0; i < CHEEK_UPPER_RIGHT.length; i++) {
    const p = uvOf(CHEEK_UPPER_RIGHT[i]);
    const t = 1 - i / (CHEEK_UPPER_RIGHT.length - 1);
    const curveDip = Math.sin(t * Math.PI) * (isFull ? 0.022 : 0.036);
    upper.push({ x: p.x, y: p.y - curveDip + cheekLift });
  }

  // Lower jawline contour hugging cleanly inside the 3D jawbone (reverse order to close loop)
  const lower = [...JAW_RING_INDICES].reverse().map((idx) => {
    const p = uvOf(idx);
    return { x: p.x, y: p.y + (isFull ? -0.004 : 0.004) };
  });

  const built: CachedPolys = {
    beardPoly: [...upper, ...lower],
    lipPoly,
    lipCenter: { u: lipCenterU, v: lipCenterV },
    noseBaseUv: { u: noseBase.x, v: noseBase.y },
  };
  cachedPolyMap.set(isFull, built);
  return built;
}

/**
 * Computes anatomical facial hair growth direction angle (in canvas 2D radians where +Y is down)
 * at canonical UV (u, v).
 */
function getAnatomicalHairFlowAngle(u: number, v: number): number {
  const dx = u - 0.5;
  // Mustache fans gently outward & downward from philtrum
  if (v > 0.305 && Math.abs(dx) < 0.16) {
    return Math.PI * 0.5 - Math.sign(dx) * Math.min(0.62, Math.abs(dx) * 3.8);
  }
  // Sideburns & cheeks grow downward and slightly forward toward the jaw/chin
  if (Math.abs(dx) > 0.14) {
    return Math.PI * 0.5 + Math.sign(dx) * 0.24;
  }
  // Chin & soul patch grow straight down with slight outward fan near jaw corners
  return Math.PI * 0.5 - dx * 0.55;
}

/**
 * Generates a high-resolution 1024x1024 canonical UV-mapped facial hair texture canvas
 * (albedo RGB + individual hair-strand alpha) aligned 1:1 to MediaPipe's 468-vertex canonical UVs.
 */
export function buildCanonicalBeardAtlasCanvas(
  style: CanonicalBeardStyle,
  options?: { size?: number; saltPepperMix?: number }
): HTMLCanvasElement {
  const size = options?.size ?? 1024;
  const saltPepperMix = options?.saltPepperMix ?? 0.16;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (style === 'uv-diagnostic') {
    // High-precision UV calibration checkerboard + anatomical lip/jaw contours
    const step = size / 16;
    for (let gy = 0; gy < 16; gy++) {
      for (let gx = 0; gx < 16; gx++) {
        const even = (gx + gy) % 2 === 0;
        ctx.fillStyle = even ? 'rgba(99, 102, 241, 0.34)' : 'rgba(15, 23, 42, 0.22)';
        ctx.fillRect(gx * step, gy * step, step, step);
      }
    }
    // Draw canonical jawline (emerald) & outer lip ring (rose) directly from CANONICAL_FACE_UVS
    const strokeRing = (indices: readonly number[], color: string, lw: number, close = true) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      indices.forEach((idx, i) => {
        const p = getCanonicalUvPx(idx, size);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      if (close) ctx.closePath();
      ctx.stroke();
    };
    strokeRing(JAW_RING_INDICES, '#34d399', 5, false);
    strokeRing(LIP_OUTER_INDICES, '#fb7185', 5, true);
    strokeRing(LIP_INNER_INDICES, '#fde047', 3, true);
    return canvas;
  }

  const isFull = style === 'full-trimmed';
  const rand = mulberry32(isFull ? 90421 : 51729);

  // 1. Bake a subtle follicle pore/root undertone map (256x256 upscaled smoothly)
  //    Keeps underlying skin alive on cheeks while grounding dense roots on chin & mustache.
  const gridN = 256;
  const densityGrid = new Float32Array(gridN * gridN);
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = gridN;
  baseCanvas.height = gridN;
  const bctx = baseCanvas.getContext('2d');
  if (bctx) {
    const img = bctx.createImageData(gridN, gridN);
    for (let gy = 0; gy < gridN; gy++) {
      const v = 1 - (gy + 0.5) / gridN;
      for (let gx = 0; gx < gridN; gx++) {
        const u = (gx + 0.5) / gridN;
        const d = evaluateCanonicalBeardDensity(u, v, style);
        densityGrid[gy * gridN + gx] = d;
        if (d > 0.02) {
          const o = (gy * gridN + gx) * 4;
          // Subtle warm dark-charcoal follicle bed — kept light (max ~0.34 alpha)
          // so the individual strands below carry the real visual read!
          const poreNoise = 0.72 + 0.28 * hash2D(gx * 3, gy * 3);
          img.data[o] = 28;
          img.data[o + 1] = 22;
          img.data[o + 2] = 19;
          img.data[o + 3] = Math.round(Math.min(1, d * d * (isFull ? 0.44 : 0.30) * poreNoise) * 255);
        }
      }
    }
    bctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(baseCanvas, 0, 0, size, size);
  }

  const sampleDensity = (u: number, v: number): number => {
    const gx = Math.max(0, Math.min(gridN - 1, Math.floor(u * gridN)));
    const gy = Math.max(0, Math.min(gridN - 1, Math.floor((1 - v) * gridN)));
    return densityGrid[gy * gridN + gx];
  };

  // 2. Render 30,000+ curved, tapered individual facial hair strands in 3 physical depth layers:
  //    Pass A: Fine short undercoat stubble pores (dark charcoal roots)
  //    Pass B: Primary 3-5mm close-cropped curved beard hairs (espresso/dark brown)
  //    Pass C: Top specular & realistic salt-and-pepper highlight strands
  const darkPalette: Array<[number, number, number]> = [
    [18, 14, 12],
    [28, 22, 18],
    [38, 30, 25],
    [48, 38, 31],
    [22, 18, 16],
  ];
  const saltPalette: Array<[number, number, number]> = [
    [88, 82, 76],
    [110, 102, 95],
    [72, 66, 61],
  ];

  // Helper to ensure strand tip never crosses into the canonical lip cutout
  const { lipPoly } = getCachedUvPolygons(isFull);
  const drawStrandPass = (
    attempts: number,
    lenMinPx: number,
    lenMaxPx: number,
    widthMinPx: number,
    widthMaxPx: number,
    alphaBase: number,
    saltProb: number
  ) => {
    ctx.lineCap = 'round';
    for (let i = 0; i < attempts; i++) {
      // Sample strictly within the lower-face beard bounding UV box for high efficiency
      const u = 0.02 + rand() * 0.96;
      const v = 0.03 + rand() * 0.46;
      const d = sampleDensity(u, v);
      if (d < 0.04) continue;
      // Rejection-sample by density so sparse cheek edges dissolve into genuine stray hairs!
      if (rand() > Math.pow(d, 0.72)) continue;

      const x0 = u * size;
      const y0 = (1 - v) * size;
      const baseAngle = getAnatomicalHairFlowAngle(u, v);
      const angle = baseAngle + (rand() - 0.5) * 0.48;
      // Slightly shorter hairs on upper cheeks & mustache, fuller on chin/jaw
      const regionScale = v > 0.31 ? 0.72 : v < 0.2 ? 1.15 : 0.95;
      const len = (lenMinPx + rand() * (lenMaxPx - lenMinPx)) * regionScale * (0.65 + 0.35 * d);

      const x1 = x0 + Math.cos(angle) * len;
      const y1 = y0 + Math.sin(angle) * len;

      // Reject any strand whose tip would poke onto the lip vermilion
      const u1 = x1 / size;
      const v1 = 1 - y1 / size;
      if (pointInPolygon(u1, v1, lipPoly)) continue;

      const curl = (rand() - 0.5) * len * 0.36;
      const cx = (x0 + x1) * 0.5 - Math.sin(angle) * curl;
      const cy = (y0 + y1) * 0.5 + Math.cos(angle) * curl;

      const isSalt = rand() < saltProb;
      const palette = isSalt ? saltPalette : darkPalette;
      const [r, g, b] = palette[Math.floor(rand() * palette.length)];
      const alpha = Math.min(0.95, alphaBase * (0.55 + 0.45 * d) * (0.7 + 0.3 * rand()));

      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = (widthMinPx + rand() * (widthMaxPx - widthMinPx)) * (size / 1024);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();
    }
  };

  // Pass A: Root stubble follicles (dense micro-hairs)
  drawStrandPass(isFull ? 36000 : 26000, 3.2, 6.2, 1.0, 1.7, 0.58, saltPepperMix * 0.35);
  // Pass B: Primary curved close-cropped hairs (the signature Zelensky 4-5mm texture)
  drawStrandPass(isFull ? 44000 : 30000, isFull ? 7.5 : 5.2, isFull ? 14.5 : 10.2, 1.15, 2.05, 0.84, saltPepperMix * 0.75);
  // Pass C: Fine top-layer natural flyaways & salt-and-pepper sheen strands
  drawStrandPass(isFull ? 16000 : 11000, isFull ? 9.0 : 6.0, isFull ? 16.0 : 11.2, 0.85, 1.45, 0.74, Math.min(0.55, saltPepperMix * 1.45));

  // 3. Final safety punch-out over the inner/outer lip vermilion ring with soft 4px feather
  //    guaranteeing zero stray pixels ever bleed across the lips!
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.filter = 'blur(3.5px)';
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  lipPoly.forEach((p, idx) => {
    const px = p.x * size;
    const py = (1 - p.y) * size;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return canvas;
}

/**
 * Pure verification helper checking that canonical beard density is identically 0
 * across all 20 outer & 20 inner MediaPipe lip landmarks.
 */
export function verifyCanonicalLipClearance(
  style: Exclude<CanonicalBeardStyle, 'uv-diagnostic'>
): { passed: boolean; maxLipDensity: number } {
  let maxLipDensity = 0;
  for (const idx of [...LIP_OUTER_INDICES, ...LIP_INNER_INDICES]) {
    const u = CANONICAL_FACE_UVS[idx * 2];
    const v = CANONICAL_FACE_UVS[idx * 2 + 1];
    const d = evaluateCanonicalBeardDensity(u, v, style);
    if (d > maxLipDensity) maxLipDensity = d;
  }
  return {
    passed: maxLipDensity < 0.001,
    maxLipDensity,
  };
}
