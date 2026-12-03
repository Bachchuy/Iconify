/**
 * Section 8 — Hair Rendering Research & Prototype Architecture.
 *
 * Explicitly distinguishes the 4 distinct visual tasks that are often conflated:
 *   1. Overlaying a wig (additive geometry over existing frame)
 *   2. Recoloring existing hair (segmentation-masked chroma/tone shift)
 *   3. Replacing the apparent hairstyle (occluding/suppressing natural hair + new hair geometry)
 *   4. Reconstructing hidden scalp and background (inpainting pixels occluded by long/voluminous natural hair)
 *
 * IMPORTANT: Hair cards alone do NOT solve hidden scalp/background reconstruction.
 * Full real-time hair replacement is explicitly NOT marked solved.
 */

export type HairTaskCategory =
  | 'wig_overlay'
  | 'hair_recolor'
  | 'hairstyle_replacement'
  | 'hidden_background_reconstruction';

export interface HairTaskDistinction {
  id: HairTaskCategory;
  title: string;
  whatItDoes: string;
  whatItNeeds: string;
  realtimeFeasibilityOn8GbLaptop: 'solved' | 'partial' | 'unsolved_realtime';
  honestLimitation: string;
}

export interface HairlineProfile {
  characterId: string;
  name: string;
  /** Normalized forehead-top offset relative to forehead landmark 10 (positive = higher hairline) */
  foreheadAnchorOffset: number;
  /** Temple recession factor [0..1] (0 = straight/low, 1 = deep M-shaped recession) */
  templeRecession: number;
  /** Estimated scalp crown lift multiplier relative to inter-temple skull width */
  crownHeightRatio: number;
  /** Recommended layered hair-card shell count */
  cardShellLayers: number;
  requiresNaturalHairSuppression: boolean;
}

export interface ScalpEllipsoidFit {
  centerX: number;
  centerY: number;
  centerZ: number;
  radiusX: number;
  radiusY: number;
  radiusZ: number;
}

/**
 * Prototype pure geometry helper: estimates a 3D head/scalp occluder ellipsoid from
 * MediaPipe skull landmarks (forehead 10, chin 152, left ear/temple 234, right ear/temple 454).
 * Used for depth-only occlusion so back-of-head hair cards hide cleanly behind the face/ears
 * during head yaw/pitch rotation.
 */
export function estimateScalpOccluderEllipsoid(params: {
  forehead: { x: number; y: number; z: number };
  chin: { x: number; y: number; z: number };
  leftTemple: { x: number; y: number; z: number };
  rightTemple: { x: number; y: number; z: number };
  crownHeightRatio?: number;
}): ScalpEllipsoidFit {
  const { forehead, chin, leftTemple, rightTemple, crownHeightRatio = 0.62 } = params;
  const faceWidth = Math.hypot(rightTemple.x - leftTemple.x, rightTemple.y - leftTemple.y);
  const faceHeight = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);

  const midX = (leftTemple.x + rightTemple.x) * 0.5;
  const midY = (forehead.y + chin.y) * 0.5 - faceHeight * 0.14;
  const midZ = (leftTemple.z + rightTemple.z) * 0.5 - faceWidth * 0.38;

  return {
    centerX: Number(midX.toFixed(4)),
    centerY: Number(midY.toFixed(4)),
    centerZ: Number(midZ.toFixed(4)),
    radiusX: Number((faceWidth * 0.54).toFixed(4)),
    radiusY: Number((faceHeight * crownHeightRatio).toFixed(4)),
    radiusZ: Number((faceWidth * 0.58).toFixed(4)),
  };
}

export const HAIR_TASK_DISTINCTIONS: readonly HairTaskDistinction[] = [
  {
    id: 'wig_overlay',
    title: '1. Overlaying a Wig (Additive 3D Hair Cards)',
    whatItDoes: 'Places layered alpha-tested/alpha-to-coverage 3D hair cards over the estimated scalp using a 3D head occluder.',
    whatItNeeds: '3D head-pose solver + depth-only skull occluder + multi-layer strand-card GLB assets + directional anisotropic Kajiya-Kay shading.',
    realtimeFeasibilityOn8GbLaptop: 'partial',
    honestLimitation:
      'Works acceptably only when the target wig is larger than the user’s natural hair; exposed natural hair protrudes around ears/neck whenever natural hair is longer or wider.',
  },
  {
    id: 'hair_recolor',
    title: '2. Recoloring Existing Hair',
    whatItDoes: 'Shifts hue/luminance/highlights on the user’s own real hair strands while preserving natural silhouette and movement.',
    whatItNeeds: 'Temporal-filtered hair segmentation matte (MediaPipe Hair Segmenter / Selfie Multiclass) + luminance-preserving LAB/HSL transfer shader.',
    realtimeFeasibilityOn8GbLaptop: 'solved',
    honestLimitation:
      'Preserves user’s exact hairstyle geometry; cannot turn short hair into anime spikes or long wavy hair.',
  },
  {
    id: 'hairstyle_replacement',
    title: '3. Replacing the Apparent Hairstyle',
    whatItDoes: 'Hides the user’s natural hair silhouette and renders a fundamentally different hairstyle (e.g., long hair -> short buzz/swept cut).',
    whatItNeeds: 'Hair segmentation + background/scalp inpainting + 3D head occluder + multi-angle strand cards + hairline feathering.',
    realtimeFeasibilityOn8GbLaptop: 'unsolved_realtime',
    honestLimitation:
      'NOT solved by hair cards alone. Removing larger natural hair reveals pixels that the camera never observed behind the user’s hair.',
  },
  {
    id: 'hidden_background_reconstruction',
    title: '4. Reconstructing Hidden Scalp & Background',
    whatItDoes: 'Synthesizes plausible room background, ears, neck, and bare scalp where the user’s natural hair previously blocked the camera.',
    whatItNeeds: 'Either static background plate capture (user steps out of frame), temporal multi-frame mosaicking, or real-time neural video inpainting (too heavy for ordinary 8 GB integrated-GPU laptops).',
    realtimeFeasibilityOn8GbLaptop: 'unsolved_realtime',
    honestLimitation:
      'Real-time neural inpainting exceeds 8 GB laptop GPU budgets; Iconify uses post-capture Gemini AI Enhance for true photorealistic hairstyle replacement.',
  },
];

export const CHARACTER_HAIRLINE_PROFILES: readonly HairlineProfile[] = [
  {
    characterId: 'volodymyr-zelensky',
    name: 'Volodymyr Zelensky (Short Cropped)',
    foreheadAnchorOffset: 0.02,
    templeRecession: 0.25,
    crownHeightRatio: 0.56,
    cardShellLayers: 3,
    requiresNaturalHairSuppression: true,
  },
  {
    characterId: 'donald-trump',
    name: 'Donald Trump (Swept Volume)',
    foreheadAnchorOffset: 0.05,
    templeRecession: 0.32,
    crownHeightRatio: 0.68,
    cardShellLayers: 5,
    requiresNaturalHairSuppression: true,
  },
  {
    characterId: 'satoru-gojo',
    name: 'Satoru Gojo (Spiky White Volume)',
    foreheadAnchorOffset: -0.02,
    templeRecession: 0.1,
    crownHeightRatio: 0.74,
    cardShellLayers: 6,
    requiresNaturalHairSuppression: false,
  },
];

export const HAIR_ARCHITECTURE_BLUEPRINT = {
  status: 'RESEARCH_PROTOTYPE_ONLY — NOT SOLVED FOR REAL-TIME FULL HAIR REPLACEMENT',
  layers: [
    'Layer 1 · Estimated Scalp Geometry: Fit a 3D skull ellipsoid from MediaPipe forehead (10), temples (234/454), and chin (152) transformed by the 4x4 facialTransformationMatrix.',
    'Layer 2 · 3D Head Occluder (Depth-Only Pass): Render fitted skull + neck capsule into the depth buffer (`colorWrite: false, depthWrite: true`) so rear hair cards hide naturally behind ears/face during yaw rotation.',
    'Layer 3 · Character-Specific Hairline Profiles: Per-character temple recession, forehead offset, and baby-hair alpha fade strip along the forehead skin seam.',
    'Layer 4 · Layered Hair Cards + Multi-Angle Assets: Inner base cap + 3–6 overlapping curved anisotropic strand-card shells authored for front, 3/4, and profile silhouettes (not flat 2D PNG cutouts).',
    'Layer 5 · Natural Hair Segmentation Boundary: MediaPipe Hair Segmenter matte identifies exposed natural hair; can recolor or softly blend at edges, but CANNOT hallucinate occluded background behind long hair without neural inpainting or a captured clean background plate.',
  ],
};
