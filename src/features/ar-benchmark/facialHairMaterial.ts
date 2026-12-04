import { CANONICAL_FACE_UVS } from './canonicalFaceMeshData';

export type FacialHairPresetId = 'none' | 'zelensky-short' | 'full-trimmed' | 'einstein-mustache' | 'marx-full-beard';

export type AnatomicalBeardRegionId =
  | 'leftCheek'
  | 'rightCheek'
  | 'jawline'
  | 'chin'
  | 'upperLip'
  | 'soulPatch'
  | 'sideburns';

export interface BeardRegionWeights {
  leftCheek: number;
  rightCheek: number;
  jawline: number;
  chin: number;
  upperLip: number;
  soulPatch: number;
  sideburns: number;
}

export interface FacialHairMaterialConfig {
  presetId: Exclude<FacialHairPresetId, 'none'>;
  displayName: string;
  /** Primary hair pigment RGB in [0..255] */
  baseColorRgb: [number, number, number];
  /** Secondary warmer/lighter strand RGB in [0..255] */
  highlightColorRgb: [number, number, number];
  /** Salt-and-pepper ash strand RGB in [0..255] */
  saltColorRgb: [number, number, number];
  saltPepperMix: number; // 0..0.45
  /** Global density multiplier (0.35..1.35) */
  density: number;
  /** Apparent hair length scale (0.5..1.6) */
  apparentLength: number;
  /** Organic cheek/boundary feather width scale (0.6..1.6) */
  edgeSoftness: number;
  /** Strength of tangent-space hair normal map lighting (0..1) */
  normalMapStrength: number;
  /** Strength of per-pixel live skin illumination & color-temp adaptation (0..1) */
  skinLightingAdaptation: number;
  /** Per-region anatomical weights */
  regions: BeardRegionWeights;
}

export const FACIAL_HAIR_PRESETS: Record<
  Exclude<FacialHairPresetId, 'none'>,
  FacialHairMaterialConfig
> = {
  'zelensky-short': {
    presetId: 'zelensky-short',
    displayName: 'Zelensky Short Beard (Reference)',
    baseColorRgb: [56, 38, 25],
    highlightColorRgb: [108, 76, 50],
    saltColorRgb: [132, 102, 76],
    saltPepperMix: 0.08,
    density: 0.92,
    apparentLength: 1.05,
    edgeSoftness: 1.45,
    normalMapStrength: 0.52,
    skinLightingAdaptation: 0.90,
    regions: {
      leftCheek: 0.36,
      rightCheek: 0.36,
      jawline: 0.92,
      chin: 0.98,
      upperLip: 0.96,
      soulPatch: 0.86,
      sideburns: 0.62,
    },
  },
  'einstein-mustache': {
    presetId: 'einstein-mustache',
    displayName: 'Einstein Silver Mustache',
    baseColorRgb: [170, 166, 158],
    highlightColorRgb: [239, 236, 229],
    saltColorRgb: [210, 207, 201],
    saltPepperMix: 0.32,
    density: 1.2,
    apparentLength: 1.5,
    edgeSoftness: 0.85,
    normalMapStrength: 0.35,
    skinLightingAdaptation: 0.35,
    regions: { leftCheek: 0, rightCheek: 0, jawline: 0, chin: 0, upperLip: 1, soulPatch: 0, sideburns: 0 },
  },
  'marx-full-beard': {
    presetId: 'marx-full-beard',
    displayName: 'Karl Marx Full Silver-Gray Beard',
    baseColorRgb: [120, 119, 116],
    highlightColorRgb: [218, 217, 211],
    saltColorRgb: [190, 191, 190],
    saltPepperMix: 0.4,
    density: 1.3,
    apparentLength: 1.6,
    edgeSoftness: 0.82,
    normalMapStrength: 0.45,
    skinLightingAdaptation: 0.35,
    regions: { leftCheek: 1, rightCheek: 1, jawline: 1, chin: 1, upperLip: 1, soulPatch: 1, sideburns: 1 },
  },
  'full-trimmed': {
    presetId: 'full-trimmed',
    displayName: 'Full Trimmed Beard',
    baseColorRgb: [24, 19, 16],
    highlightColorRgb: [46, 36, 29],
    saltColorRgb: [86, 80, 74],
    saltPepperMix: 0.08,
    density: 1.05,
    apparentLength: 1.25,
    edgeSoftness: 1.0,
    normalMapStrength: 0.65,
    skinLightingAdaptation: 0.88,
    regions: {
      leftCheek: 0.92,
      rightCheek: 0.92,
      jawline: 1.0,
      chin: 1.0,
      upperLip: 0.96,
      soulPatch: 0.94,
      sideburns: 0.92,
    },
  },
};

// Canonical MediaPipe landmark polygons in UV space (derived strictly from canonical_face_model.obj)
export const JAW_RING_INDICES = [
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

export const LEFT_EYE_INDICES = [
  33, 246, 161, 160, 159, 158, 157, 173,
  133, 155, 154, 153, 145, 144, 163, 7,
] as const;

export const RIGHT_EYE_INDICES = [
  263, 466, 388, 387, 386, 385, 384, 398,
  362, 382, 381, 380, 374, 373, 390, 249,
] as const;

export const NOSTRIL_RING_INDICES = [
  98, 97, 2, 326, 327, 294, 278, 344, 440, 275, 4, 45, 220, 115, 48, 64,
] as const;

export interface UvPoint {
  x: number;
  y: number;
}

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

export function pointInUvPolygon(px: number, py: number, poly: readonly UvPoint[]): boolean {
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

function distToUvPolygon(px: number, py: number, poly: readonly UvPoint[]): number {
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

function uvOf(idx: number): UvPoint {
  return {
    x: CANONICAL_FACE_UVS[idx * 2],
    y: CANONICAL_FACE_UVS[idx * 2 + 1],
  };
}

export interface ProtectedUvZones {
  lipOuter: UvPoint[];
  lipExpanded: UvPoint[];
  mouthInterior: UvPoint[];
  leftEye: UvPoint[];
  rightEye: UvPoint[];
  nostrils: UvPoint[];
  lipCenter: UvPoint;
  noseBase: UvPoint;
}

let cachedProtectedZones: ProtectedUvZones | null = null;

export function getProtectedUvZones(): ProtectedUvZones {
  if (cachedProtectedZones) return cachedProtectedZones;

  const lipOuter = LIP_OUTER_INDICES.map(uvOf);
  const lipCenter = {
    x: lipOuter.reduce((s, p) => s + p.x, 0) / lipOuter.length,
    y: lipOuter.reduce((s, p) => s + p.y, 0) / lipOuter.length,
  };
  const lipExpanded = lipOuter.map((p) => ({
    x: lipCenter.x + (p.x - lipCenter.x) * 1.03,
    y: lipCenter.y + (p.y - lipCenter.y) * 1.05,
  }));

  cachedProtectedZones = {
    lipOuter,
    lipExpanded,
    mouthInterior: LIP_INNER_INDICES.map(uvOf),
    leftEye: LEFT_EYE_INDICES.map(uvOf),
    rightEye: RIGHT_EYE_INDICES.map(uvOf),
    nostrils: NOSTRIL_RING_INDICES.map(uvOf),
    lipCenter,
    noseBase: uvOf(2),
  };
  return cachedProtectedZones;
}

function buildBeardBoundaryPoly(isFull: boolean): UvPoint[] {
  const noseBase = uvOf(2);
  const nostrilL = uvOf(97);
  const nostrilR = uvOf(326);
  const cheekLift = isFull ? 0.024 : 0.0;

  const upper: UvPoint[] = [];
  for (let i = 0; i < CHEEK_UPPER_LEFT.length; i++) {
    const p = uvOf(CHEEK_UPPER_LEFT[i]);
    const t = i / (CHEEK_UPPER_LEFT.length - 1);
    const curveDip = Math.sin(t * Math.PI) * (isFull ? 0.022 : 0.020);
    upper.push({ x: p.x, y: p.y - curveDip + cheekLift });
  }
  upper.push({ x: nostrilL.x, y: nostrilL.y - 0.004 });
  upper.push({ x: noseBase.x, y: noseBase.y - 0.003 });
  upper.push({ x: nostrilR.x, y: nostrilR.y - 0.004 });
  for (let i = 0; i < CHEEK_UPPER_RIGHT.length; i++) {
    const p = uvOf(CHEEK_UPPER_RIGHT[i]);
    const t = 1 - i / (CHEEK_UPPER_RIGHT.length - 1);
    const curveDip = Math.sin(t * Math.PI) * (isFull ? 0.022 : 0.020);
    upper.push({ x: p.x, y: p.y - curveDip + cheekLift });
  }

  // Hug cleanly INSIDE the jawbone so zero artificial dark shadow hangs under the chin
  const lower = [...JAW_RING_INDICES].reverse().map((idx) => {
    const p = uvOf(idx);
    return { x: p.x, y: p.y + (isFull ? 0.002 : 0.009) };
  });

  return [...upper, ...lower];
}

const beardPolyCache = new Map<boolean, UvPoint[]>();

function getBeardBoundaryPoly(isFull: boolean): UvPoint[] {
  const cached = beardPolyCache.get(isFull);
  if (cached) return cached;
  const poly = buildBeardBoundaryPoly(isFull);
  beardPolyCache.set(isFull, poly);
  return poly;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Natural downward-curving mustache arch along the upper lip (calibrated to CANONICAL_FACE_UVS).
 * Center philtrum sits at v=0.366 (between lipTop 0.347 and noseBase 0.398), curving toward
 * mouth corners (absDx=0.118, v=0.320) and tapering cleanly past the corners.
 */
function mustacheArchCenterV(absDx: number): number {
  return 0.366 - Math.pow(absDx / 0.145, 1.85) * 0.068;
}

/**
 * Natural anatomical cheek-line / jawline upper boundary curve:
 * - Center chin (absDx=0): v=0.175 (full 0.195) -> keeps lower lip & chin crease clean
 * - Below mouth corners (absDx=0.12): v=0.185 (full 0.220) -> bare labiomental skin patches!
 * - Mid-jaw / lower cheek (absDx=0.25): v=0.245 (full 0.295)
 * - Outer cheek / sideburn transition (absDx=0.38..0.48): rises smoothly to 0.39..0.46
 */
function cheekLineUpperV(absDx: number, isFull: boolean): number {
  const anchors: ReadonlyArray<[number, number]> = isFull
    ? [
        [0.0, 0.195],
        [0.12, 0.220],
        [0.25, 0.295],
        [0.38, 0.405],
        [0.48, 0.465],
      ]
    : [
        [0.0, 0.168],
        [0.12, 0.175],
        [0.25, 0.245],
        [0.38, 0.375],
        [0.48, 0.445],
      ];
  if (absDx <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i];
    if (absDx <= x1) {
      const [x0, y0] = anchors[i - 1];
      const t = smoothstep01((absDx - x0) / Math.max(1e-6, x1 - x0));
      return y0 + (y1 - y0) * t;
    }
  }
  return anchors[anchors.length - 1][1];
}

function evaluateMustacheComponent(
  u: number,
  v: number,
  isFull: boolean,
  softness: number,
  zones: ProtectedUvZones
): number {
  const absDx = Math.abs(u - 0.5);
  const maxSpan = isFull ? 0.168 : 0.162;
  if (absDx >= maxSpan) return 0;

  const centerV = mustacheArchCenterV(absDx);
  const halfThick = (isFull ? 0.028 : 0.024) * (1 - 0.32 * Math.pow(absDx / 0.162, 1.8));
  const distV = Math.abs(v - centerV);
  const organicNoise = (fbm2D(u * 42 + 5.3, v * 42 + 2.1) - 0.5) * 0.007;
  const bandMargin = (isFull ? 0.011 : 0.009) * softness;
  if (distV + organicNoise > halfThick + bandMargin) return 0;

  const bandFade = 1 - smoothstep01((distV + organicNoise - halfThick * 0.55) / (halfThick * 0.45 + bandMargin));
  const tipFade = 1 - smoothstep01((absDx - maxSpan * 0.70) / (maxSpan * 0.30));
  const philtrumDip = absDx < 0.018 && v > zones.lipCenter.y + 0.036 ? 0.52 : 1.0;
  const noseClear = smoothstep01((zones.noseBase.y + 0.004 - v) / 0.018);
  return Math.max(0, Math.min(1, bandFade * tipFade * philtrumDip * noseClear));
}

function evaluateSoulPatchComponent(u: number, v: number, isFull: boolean): number {
  const taper = isFull ? 1.0 : 0.62 + 0.56 * smoothstep01((v - 0.205) / 0.048);
  const rx = (isFull ? 0.046 : 0.038) * taper;
  const ry = isFull ? 0.034 : 0.027;
  const dist = Math.hypot((u - 0.5) / rx, (v - 0.232) / ry);
  if (dist >= 1.0) return 0;
  const noise = 0.88 + 0.18 * fbm2D(u * 50 + 3.2, v * 50 + 8.4);
  return Math.max(0, Math.min(1, (1 - smoothstep01(dist)) * noise));
}

function evaluateJawCheekSideburnComponent(
  u: number,
  v: number,
  isFull: boolean,
  softness: number,
  beardPoly: readonly UvPoint[]
): number {
  if (!pointInUvPolygon(u, v, beardPoly)) return 0;
  const absDx = Math.abs(u - 0.5);
  const upperBoundV = cheekLineUpperV(absDx, isFull);
  const organicNoise = (fbm2D(u * 36 + 7.1, v * 36 + 3.7) - 0.5) * 0.022;
  const upperBand = (isFull ? 0.038 : 0.046) * softness;
  const depthBelowUpper = upperBoundV - (v + organicNoise);
  if (depthBelowUpper <= 0) return 0;

  const upperFade = smoothstep01(depthBelowUpper / upperBand);
  const outerDist = distToUvPolygon(u, v, beardPoly);
  const outerBand = (isFull ? 0.034 : 0.042) * softness;
  const outerFade = smoothstep01((outerDist + organicNoise * 0.7) / outerBand);

  // Soften bottom jaw edge & taper upper sideburns organically
  const bottomFade = v < 0.105 ? 0.25 + 0.75 * smoothstep01((v - 0.035) / 0.07) : 1.0;
  const cheekTaper = absDx > 0.14 && v > 0.24 ? 0.45 + 0.55 * smoothstep01((0.44 - v) / 0.2) : 1.0;
  return Math.max(0, Math.min(1, upperFade * outerFade * bottomFade * cheekTaper));
}

/**
 * Classifies a canonical UV point into one of the 7 anatomical facial hair regions.
 * Pure & deterministic — powers both per-region weighting and the live Region Overlay view.
 */
export function classifyAnatomicalBeardRegion(
  u: number,
  v: number
): AnatomicalBeardRegionId | null {
  const zones = getProtectedUvZones();
  if (v > 0.49 || v < 0.03 || u < 0.015 || u > 0.985) return null;
  if (pointInUvPolygon(u, v, zones.lipExpanded)) return null;
  if (pointInUvPolygon(u, v, zones.nostrils)) return null;

  const dx = u - 0.5;
  const absDx = Math.abs(dx);

  // 1. Arched upper-lip mustache band following upper lip bow
  if (absDx < 0.165 && Math.abs(v - mustacheArchCenterV(absDx)) <= 0.032) {
    return 'upperLip';
  }
  // 2. Compact soul patch directly beneath lower lip center
  if (absDx < 0.048 && v >= 0.195 && v <= 0.262) {
    return 'soulPatch';
  }
  // 3. Sideburns (outermost upper-ear vertical strips)
  if (absDx > 0.345 && v >= 0.25) {
    return 'sideburns';
  }
  // 4. Chin (central lower projection)
  if (absDx < 0.145 && v < 0.195) {
    return 'chin';
  }
  // 5. Jawline (lower perimeter arch flanking chin toward ears)
  if (v < 0.235) {
    return 'jawline';
  }
  // 6 & 7. Left and Right Cheeks
  return dx < 0 ? 'leftCheek' : 'rightCheek';
}

export interface AnatomicalDensitySample {
  density: number;
  region: AnatomicalBeardRegionId | null;
  regionCode: number; // 0 = none, 1..7 = regions
  flowAngleRad: number;
}

export const REGION_CODE_MAP: Record<AnatomicalBeardRegionId, number> = {
  leftCheek: 1,
  rightCheek: 2,
  jawline: 3,
  chin: 4,
  upperLip: 5,
  soulPatch: 6,
  sideburns: 7,
};

/**
 * Computes anatomical hair growth flow angle (2D canvas radians, +Y downward) at canonical UV.
 */
export function getAnatomicalFlowAngleRad(u: number, v: number): number {
  const dx = u - 0.5;
  const absDx = Math.abs(dx);
  // Mustache hairs sweep gently outward and downward along the arch tangent
  if (absDx < 0.165 && Math.abs(v - mustacheArchCenterV(absDx)) <= 0.035) {
    return Math.PI * 0.5 - Math.sign(dx) * Math.min(0.72, absDx * 4.4);
  }
  // Sideburns & cheeks flow downward & slightly forward along the cheekbone
  if (absDx > 0.14) {
    return Math.PI * 0.5 + Math.sign(dx) * 0.26;
  }
  // Chin & soul patch grow downward with subtle radial flare
  return Math.PI * 0.5 - dx * 0.52;
}

/**
 * Evaluates full multi-region anatomical beard density in [0..1] at canonical UV (u, v).
 * Uses 4 anatomically detached facial hair components (arched mustache, cheek/jaw/chin beard,
 * bare labiomental skin patches under mouth corners, and compact soul patch).
 */
export function evaluateFacialHairField(
  u: number,
  v: number,
  config: FacialHairMaterialConfig
): AnatomicalDensitySample {
  const zero: AnatomicalDensitySample = {
    density: 0,
    region: null,
    regionCode: 0,
    flowAngleRad: Math.PI * 0.5,
  };

  if (v > 0.50 || v < 0.025 || u < 0.015 || u > 0.985) return zero;

  const zones = getProtectedUvZones();
  // Strict anatomical exclusion zones
  if (
    pointInUvPolygon(u, v, zones.lipExpanded) ||
    pointInUvPolygon(u, v, zones.mouthInterior) ||
    pointInUvPolygon(u, v, zones.nostrils) ||
    pointInUvPolygon(u, v, zones.leftEye) ||
    pointInUvPolygon(u, v, zones.rightEye)
  ) {
    return zero;
  }

  const region = classifyAnatomicalBeardRegion(u, v);
  if (!region) return zero;

  const regionWeight = config.regions[region];
  if (regionWeight <= 0.01) return zero;

  const isFull = config.presetId === 'full-trimmed' || config.presetId === 'marx-full-beard';

  // Lip margin ramp (strict clearance outside expanded vermilion border)
  const lipDist = distToUvPolygon(u, v, zones.lipExpanded);
  const lipClearMargin = isFull ? 0.0045 : 0.0055;
  if (lipDist < lipClearMargin) return zero;
  const lipRamp = Math.min(1, (lipDist - lipClearMargin) / 0.011);

  // Nostril clearance ramp
  const nostrilDist = distToUvPolygon(u, v, zones.nostrils);
  if (nostrilDist < 0.004) return zero;
  const nostrilRamp = Math.min(1, (nostrilDist - 0.004) / 0.012);

  const softness = Math.max(0.6, Math.min(1.6, config.edgeSoftness));
  const beardPoly = getBeardBoundaryPoly(isFull);

  let componentDensity = 0;
  if (region === 'upperLip') {
    componentDensity = evaluateMustacheComponent(u, v, isFull, softness, zones);
  } else if (region === 'soulPatch') {
    componentDensity = evaluateSoulPatchComponent(u, v, isFull);
  } else {
    componentDensity = evaluateJawCheekSideburnComponent(u, v, isFull, softness, beardPoly);
  }

  if (componentDensity <= 0) return zero;

  const microVar = 0.84 + 0.24 * fbm2D(u * 58 + 11.3, v * 58 + 19.1);
  const density = Math.max(
    0,
    Math.min(1, componentDensity * lipRamp * nostrilRamp * regionWeight * microVar)
  );

  return {
    density,
    region,
    regionCode: REGION_CODE_MAP[region],
    flowAngleRad: getAnatomicalFlowAngleRad(u, v),
  };
}

export interface FacialHairPixelExclusionAudit {
  atlasSize: number;
  lipPixelOverlapPct: number;
  lipNonZeroPixels: number;
  lipTotalPixels: number;
  mouthInteriorOverlapPct: number;
  nostrilOverlapPct: number;
  eyeOverlapPct: number;
  foreheadOverlapPct: number;
  /** True iff EVERY protected pixel zone has literally 0.000% non-zero alpha pixels */
  passed: boolean;
}

/**
 * Independently audits an actual rasterized RGBA pixel buffer (e.g., 1024x1024 beard texture)
 * across all protected anatomical pixel areas — NOT just 40 discrete vertices!
 * Pure function runnable in both browser and Node unit tests.
 */
export function auditFacialHairPixelBuffer(
  rgba: Uint8ClampedArray | Uint8Array,
  size: number,
  alphaThreshold = 2
): FacialHairPixelExclusionAudit {
  const zones = getProtectedUvZones();

  let lipTotal = 0;
  let lipHit = 0;
  let mouthTotal = 0;
  let mouthHit = 0;
  let nostrilTotal = 0;
  let nostrilHit = 0;
  let eyeTotal = 0;
  let eyeHit = 0;
  let foreheadTotal = 0;
  let foreheadHit = 0;

  // Inspect every pixel on the lower-face & eye/forehead bands
  for (let py = 0; py < size; py++) {
    const v = 1 - (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const alpha = rgba[(py * size + px) * 4 + 3];
      const hasHair = alpha > alphaThreshold;

      if (v > 0.72 && v < 0.92 && u > 0.25 && u < 0.75) {
        foreheadTotal++;
        if (hasHair) foreheadHit++;
        continue;
      }
      if (v > 0.45 && v < 0.72) {
        if (pointInUvPolygon(u, v, zones.leftEye) || pointInUvPolygon(u, v, zones.rightEye)) {
          eyeTotal++;
          if (hasHair) eyeHit++;
        }
        continue;
      }
      if (v >= 0.24 && v <= 0.46 && u >= 0.32 && u <= 0.68) {
        if (pointInUvPolygon(u, v, zones.mouthInterior)) {
          mouthTotal++;
          if (hasHair) mouthHit++;
        }
        if (pointInUvPolygon(u, v, zones.lipOuter)) {
          lipTotal++;
          if (hasHair) lipHit++;
        }
        if (pointInUvPolygon(u, v, zones.nostrils)) {
          nostrilTotal++;
          if (hasHair) nostrilHit++;
        }
      }
    }
  }

  const pct = (hits: number, total: number) =>
    total > 0 ? Number(((hits / total) * 100).toFixed(4)) : 0;

  const lipPct = pct(lipHit, lipTotal);
  const mouthPct = pct(mouthHit, mouthTotal);
  const nostrilPct = pct(nostrilHit, nostrilTotal);
  const eyePct = pct(eyeHit, eyeTotal);
  const foreheadPct = pct(foreheadHit, foreheadTotal);

  return {
    atlasSize: size,
    lipPixelOverlapPct: lipPct,
    lipNonZeroPixels: lipHit,
    lipTotalPixels: lipTotal,
    mouthInteriorOverlapPct: mouthPct,
    nostrilOverlapPct: nostrilPct,
    eyeOverlapPct: eyePct,
    foreheadOverlapPct: foreheadPct,
    passed: lipHit === 0 && mouthHit === 0 && nostrilHit === 0 && eyeHit === 0 && foreheadHit === 0,
  };
}

export interface BuiltFacialHairMaps {
  albedoAlphaCanvas: HTMLCanvasElement;
  regionDensityCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  pixelAudit: FacialHairPixelExclusionAudit | null;
  estimatedGpuMb: number;
}

/**
 * Synthesizes 3 synchronized canonical UV maps for FacialHairRenderer:
 * 1) 1024x1024 Albedo + Individual Strand Alpha (no solid flat patches!)
 * 2) 512x512 Region ID + Density Map (for shader weighting & live Region Overlay)
 * 3) 512x512 Tangent-Space Hair Normal Map (encodes directional strand micro-normals)
 * Then performs a hard raster punch-out over all protected anatomical zones and runs
 * the independent pixel-area exclusion audit on the final RGBA pixels.
 */
export function buildFacialHairTextureSet(
  config: FacialHairMaterialConfig,
  size = 1024,
  audit = true
): BuiltFacialHairMaps {
  const isFull = (config.presetId === 'full-trimmed' || config.presetId === 'marx-full-beard');
  const rand = mulberry32(isFull ? 90421 : 51729);
  const zones = getProtectedUvZones();

  // 1. Build 256x256 canonical density + region + flow field grid
  const gridN = audit ? 256 : 128;
  const densityGrid = new Float32Array(gridN * gridN);
  const regionGrid = new Uint8Array(gridN * gridN);
  const flowGrid = new Float32Array(gridN * gridN);

  const regionDensityCanvas = document.createElement('canvas');
  regionDensityCanvas.width = gridN;
  regionDensityCanvas.height = gridN;
  const rdCtx = regionDensityCanvas.getContext('2d');

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = gridN;
  normalCanvas.height = gridN;
  const nCtx = normalCanvas.getContext('2d');

  if (rdCtx && nCtx) {
    const rdImg = rdCtx.createImageData(gridN, gridN);
    const nImg = nCtx.createImageData(gridN, gridN);
    for (let gy = 0; gy < gridN; gy++) {
      const v = 1 - (gy + 0.5) / gridN;
      for (let gx = 0; gx < gridN; gx++) {
        const u = (gx + 0.5) / gridN;
        const sample = evaluateFacialHairField(u, v, config);
        const idx = gy * gridN + gx;
        densityGrid[idx] = sample.density;
        regionGrid[idx] = sample.regionCode;
        flowGrid[idx] = sample.flowAngleRad;

        const o = idx * 4;
        // R = density, G = regionCode/7 (for live region overlay), B = hair length factor
        rdImg.data[o] = Math.round(sample.density * 255);
        rdImg.data[o + 1] = Math.round((sample.regionCode / 7) * 255);
        rdImg.data[o + 2] = Math.round(Math.min(1, config.apparentLength * 0.65) * 255);
        rdImg.data[o + 3] = 255;

        // Procedural tangent-space micro-normal tilted perpendicular to hair strand flow
        const strandRipple = (fbm2D(u * 140, v * 140) - 0.5) * 2.0 * sample.density;
        const perpX = -Math.sin(sample.flowAngleRad) * strandRipple * 0.65;
        const perpY = Math.cos(sample.flowAngleRad) * strandRipple * 0.65;
        const nz = Math.sqrt(Math.max(0.2, 1 - perpX * perpX - perpY * perpY));
        nImg.data[o] = Math.round((perpX * 0.5 + 0.5) * 255);
        nImg.data[o + 1] = Math.round((perpY * 0.5 + 0.5) * 255);
        nImg.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        nImg.data[o + 3] = 255;
      }
    }
    rdCtx.putImageData(rdImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
  }

  // 2. Build 1024x1024 Albedo + Individual Strand Alpha Canvas
  const albedoAlphaCanvas = document.createElement('canvas');
  albedoAlphaCanvas.width = size;
  albedoAlphaCanvas.height = size;
  const ctx = albedoAlphaCanvas.getContext('2d', { willReadFrequently: true });

  if (ctx) {
    // Very light follicle pore bed (max alpha ~0.22 on short beard so skin pores breathe through!)
    const poreCanvas = document.createElement('canvas');
    poreCanvas.width = gridN;
    poreCanvas.height = gridN;
    const pCtx = poreCanvas.getContext('2d');
    if (pCtx) {
      const pImg = pCtx.createImageData(gridN, gridN);
      const [br, bg, bb] = config.baseColorRgb;
      for (let i = 0; i < gridN * gridN; i++) {
        const d = densityGrid[i];
        if (d > 0.03) {
          const gx = i % gridN;
          const gy = Math.floor(i / gridN);
          const poreNoise = 0.65 + 0.35 * hash2D(gx * 3, gy * 3);
          const o = i * 4;
          pImg.data[o] = br;
          pImg.data[o + 1] = bg;
          pImg.data[o + 2] = bb;
          // Keep undertone subtle so there are ZERO solid dark patches or artificial chin shadows
          const poreWeight = config.presetId === 'zelensky-short' ? 0.30 : isFull ? 0.34 : 0.18;
          pImg.data[o + 3] = Math.round(
            Math.min(1, d * d * poreWeight * poreNoise) * 255
          );
        }
      }
      pCtx.putImageData(pImg, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(poreCanvas, 0, 0, size, size);
    }

    const sampleDensity = (u: number, v: number): number => {
      const gx = Math.max(0, Math.min(gridN - 1, Math.floor(u * gridN)));
      const gy = Math.max(0, Math.min(gridN - 1, Math.floor((1 - v) * gridN)));
      return densityGrid[gy * gridN + gx];
    };

    const [br, bg, bb] = config.baseColorRgb;
    const [hr, hg, hb] = config.highlightColorRgb;
    const [sr, sg, sb] = config.saltColorRgb;
    const darkPalette: Array<[number, number, number]> = [
      [Math.max(8, br - 10), Math.max(6, bg - 8), Math.max(5, bb - 7)],
      [br, bg, bb],
      [Math.round((br + hr) * 0.5), Math.round((bg + hg) * 0.5), Math.round((bb + hb) * 0.5)],
      [hr, hg, hb],
    ];
    const saltPalette: Array<[number, number, number]> = [
      [sr, sg, sb],
      [Math.min(165, sr + 18), Math.min(160, sg + 17), Math.min(155, sb + 15)],
      [Math.max(45, sr - 16), Math.max(40, sg - 15), Math.max(38, sb - 14)],
    ];

    const lenScale = Math.max(0.5, Math.min(1.6, config.apparentLength));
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
        const u = 0.02 + rand() * 0.96;
        const v = 0.03 + rand() * 0.46;
        const d = sampleDensity(u, v);
        if (d < 0.04) continue;
        if (rand() > Math.pow(d, 0.78)) continue;

        const x0 = u * size;
        const y0 = (1 - v) * size;
        const baseAngle = getAnatomicalFlowAngleRad(u, v);
        const angleSpread = config.presetId === 'zelensky-short' ? 0.26 : 0.52;
        const angle = baseAngle + (rand() - 0.5) * angleSpread;
        const regionScale = v > 0.31 ? 0.68 : v < 0.2 ? 1.12 : 0.94;
        const len =
          (lenMinPx + rand() * (lenMaxPx - lenMinPx)) * lenScale * regionScale * (0.62 + 0.38 * d);

        const x1 = x0 + Math.cos(angle) * len;
        const y1 = y0 + Math.sin(angle) * len;
        const u1 = x1 / size;
        const v1 = 1 - y1 / size;
        if (pointInUvPolygon(u1, v1, zones.lipExpanded) || pointInUvPolygon(u1, v1, zones.nostrils)) {
          continue;
        }

        const curlFactor = config.presetId === 'zelensky-short' ? 0.20 : 0.38;
        const curl = (rand() - 0.5) * len * curlFactor;
        const cx = (x0 + x1) * 0.5 - Math.sin(angle) * curl;
        const cy = (y0 + y1) * 0.5 + Math.cos(angle) * curl;

        const isSalt = rand() < saltProb;
        const palette = isSalt ? saltPalette : darkPalette;
        const [r, g, b] = palette[Math.floor(rand() * palette.length)];
        // Cap individual strand alpha so hair never collapses into an opaque uniform matte
        const alpha = Math.min(0.88, alphaBase * (0.5 + 0.5 * d) * (0.68 + 0.32 * rand()));

        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = (widthMinPx + rand() * (widthMaxPx - widthMinPx)) * (size / 1024);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
      }
    };

    if (config.presetId === 'zelensky-short') {
      // Combed silky dark-chestnut beard strands matching groomed short-beard look
      drawStrandPass(22000, 4.0, 8.0, 1.00, 1.65, 0.46, config.saltPepperMix * 0.35);
      drawStrandPass(28000, 5.5, 11.0, 0.85, 1.40, 0.64, config.saltPepperMix * 0.75);
      drawStrandPass(12000, 6.5, 12.0, 0.70, 1.15, 0.52, Math.min(0.28, config.saltPepperMix * 1.4));
    } else {
      // Pass A: Fine root stubble follicles
      drawStrandPass(isFull ? 32000 : 24000, 3.0, 5.8, 0.95, 1.55, 0.54, config.saltPepperMix * 0.35);
      // Pass B: Primary curved close-cropped beard hairs
      drawStrandPass(isFull ? 40000 : 28000, isFull ? 7.2 : 4.8, isFull ? 13.5 : 9.6, 1.05, 1.85, 0.78, config.saltPepperMix * 0.8);
      // Pass C: Top natural flyaways & ash-salt texture strands
      drawStrandPass(isFull ? 14000 : 10000, isFull ? 8.5 : 5.6, isFull ? 14.5 : 10.6, 0.8, 1.35, 0.68, Math.min(0.5, config.saltPepperMix * 1.4));
    }

    // 3. Hard anatomical punch-out on lip vermilion, mouth interior, nostrils & eyes
    //    (Zero stray stroke tips or blur leakage into protected pixel zones!)
    const punchOutPolygon = (poly: readonly UvPoint[], featherPx = 0) => {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      if (featherPx > 0) ctx.filter = `blur(${featherPx}px)`;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      poly.forEach((p, idx) => {
        const px = p.x * size;
        const py = (1 - p.y) * size;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // First soft feather slightly outside lip border, then crisp exact punch-out on lip vermilion & nostrils
    punchOutPolygon(zones.lipExpanded, 2.5);
    punchOutPolygon(zones.lipOuter, 0);
    punchOutPolygon(zones.mouthInterior, 0);
    punchOutPolygon(zones.nostrils, 0);
    punchOutPolygon(zones.leftEye, 0);
    punchOutPolygon(zones.rightEye, 0);
  }

  // 4. Independently audit the ACTUAL rasterized 1024x1024 RGBA buffer
  const pixelAudit = audit && ctx ? auditFacialHairPixelBuffer(ctx.getImageData(0, 0, size, size).data, size, 2) : null;

  // RGBA8 texture bytes: albedo(size^2*4) + region(gridN^2*4) + normal(gridN^2*4)
  const estimatedGpuMb = Number(
    ((size * size * 4 + gridN * gridN * 4 * 2) / (1024 * 1024)).toFixed(2)
  );

  return {
    albedoAlphaCanvas,
    regionDensityCanvas,
    normalCanvas,
    pixelAudit,
    estimatedGpuMb,
  };
}
