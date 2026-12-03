import { landmarkToClipSpace, type CoverRect } from '../ar-benchmark/coordinateMath';
import type { NormalizedLandmark } from '../face-tracking/facePoseMath';

/**
 * P3 — Adaptive Scalp Geometry Estimation, Per-Character Hairline Calibration,
 * Multi-Anchor Wig Fitting, and Head-Pose-Aware Deformation Math.
 *
 * Pure deterministic TypeScript module — fully unit-tested in Node.
 */

export interface HairlineCalibrationProfile {
  profileId: string;
  displayName: string;
  /** Vertical hairline offset relative to face height above forehead landmark 10 (- = lower bangs, + = higher hairline) */
  foreheadAnchorRatio: number;
  /** Temple recession [0..1] shaping M-curve around upper temples */
  templeRecession: number;
  /** Scalp dome crown lift multiplier relative to face height */
  crownLiftRatio: number;
  /** Horizontal wig width padding relative to inter-temple skull width */
  templeWidthRatio: number;
  /** Sideburn extension length relative to face height */
  sideburnDropRatio: number;
  /** Natural forehead hairline feather band in UV [0..0.25] */
  hairlineFeatherUv: number;
  /** Asymmetric sweep direction (-1 = left, 0 = center, +1 = right sweep) */
  sweepDirection: number;
  /** Front pompadour/volume loft multiplier */
  frontVolumeLoft: number;
}

/**
 * Initial P3 single-character fitting reference: Trump-inspired swept blonde volume.
 * No other characters are added until this reference passes human live visual review.
 */
export const TRUMP_REFERENCE_HAIRLINE_PROFILE: HairlineCalibrationProfile = {
  profileId: 'trump-swept-reference',
  displayName: 'Trump-Inspired Swept Blonde (Reference)',
  foreheadAnchorRatio: -0.015,
  templeRecession: 0.22,
  crownLiftRatio: 0.46,
  templeWidthRatio: 1.32,
  sideburnDropRatio: 0.26,
  hairlineFeatherUv: 0.1,
  sweepDirection: 1.0,
  frontVolumeLoft: 1.2,
};

export interface ClipPoint3D {
  x: number;
  y: number;
  z: number;
}

export interface AdaptiveScalpRig {
  /** 6 multi-anchor control points in WebGL clip space [-1..1] */
  anchors: {
    foreheadCenter: ClipPoint3D;
    crownTop: ClipPoint3D;
    leftTemple: ClipPoint3D;
    rightTemple: ClipPoint3D;
    leftEarTop: ClipPoint3D;
    rightEarTop: ClipPoint3D;
  };
  /** Estimated 3D skull ellipsoid for depth-only head occlusion */
  occluderEllipsoid: {
    centerX: number;
    centerY: number;
    centerZ: number;
    radiusX: number;
    radiusY: number;
    radiusZ: number;
  };
  /** Local orthonormal head frame basis vectors in clip space */
  basisRight: { x: number; y: number };
  basisUp: { x: number; y: number };
  /** Estimated head pose angles in radians */
  yawRad: number;
  pitchRad: number;
  rollRad: number;
  /** Face width & height in clip-space units */
  clipFaceWidth: number;
  clipFaceHeight: number;
  /** Aspect ratio (width / height) of target render viewport */
  aspect: number;
}

function getLmClip(
  landmarks: ArrayLike<NormalizedLandmark> | Float32Array,
  idx: number,
  cover: CoverRect,
  canvasW: number,
  canvasH: number,
  mirrored: boolean
): ClipPoint3D {
  let nx = 0.5;
  let ny = 0.5;
  let nz = 0;
  if (landmarks instanceof Float32Array) {
    nx = landmarks[idx * 3];
    ny = landmarks[idx * 3 + 1];
    nz = landmarks[idx * 3 + 2];
  } else {
    const lm = landmarks[idx];
    nx = lm.x;
    ny = lm.y;
    nz = lm.z ?? 0;
  }
  const m = landmarkToClipSpace(nx, ny, nz, cover, canvasW, canvasH, mirrored);
  return { x: m.x, y: m.y, z: m.z };
}

/**
 * Estimates an adaptive 3D scalp rig, 6 multi-anchor wig control points, and a 3D skull
 * occluder ellipsoid directly from live 468 MediaPipe landmarks.
 */
export function estimateAdaptiveScalpRig(params: {
  landmarks: ArrayLike<NormalizedLandmark> | Float32Array;
  cover: CoverRect;
  canvasW: number;
  canvasH: number;
  mirrored: boolean;
  profile: HairlineCalibrationProfile;
}): AdaptiveScalpRig {
  const { landmarks, cover, canvasW, canvasH, mirrored, profile } = params;
  const aspect = Math.max(0.25, canvasW / Math.max(1, canvasH));

  // Key anatomical skull landmarks from MediaPipe FaceMesh
  const forehead10 = getLmClip(landmarks, 10, cover, canvasW, canvasH, mirrored);
  const chin152 = getLmClip(landmarks, 152, cover, canvasW, canvasH, mirrored);
  const noseTip1 = getLmClip(landmarks, 1, cover, canvasW, canvasH, mirrored);
  const leftCheek234 = getLmClip(landmarks, 234, cover, canvasW, canvasH, mirrored);
  const rightCheek454 = getLmClip(landmarks, 454, cover, canvasW, canvasH, mirrored);
  const leftTemple127 = getLmClip(landmarks, 127, cover, canvasW, canvasH, mirrored);
  const rightTemple356 = getLmClip(landmarks, 356, cover, canvasW, canvasH, mirrored);
  const leftUpperForehead103 = getLmClip(landmarks, 103, cover, canvasW, canvasH, mirrored);
  const rightUpperForehead332 = getLmClip(landmarks, 332, cover, canvasW, canvasH, mirrored);

  // Order left/right cleanly in screen clip space regardless of mirroring
  const leftSide = leftCheek234.x <= rightCheek454.x ? leftCheek234 : rightCheek454;
  const rightSide = leftCheek234.x <= rightCheek454.x ? rightCheek454 : leftCheek234;
  const leftT = leftTemple127.x <= rightTemple356.x ? leftTemple127 : rightTemple356;
  const rightT = leftTemple127.x <= rightTemple356.x ? rightTemple356 : leftTemple127;
  const leftF = leftUpperForehead103.x <= rightUpperForehead332.x ? leftUpperForehead103 : rightUpperForehead332;
  const rightF = leftUpperForehead103.x <= rightUpperForehead332.x ? rightUpperForehead332 : leftUpperForehead103;

  // Orthonormal screen-space head basis (accounts for viewport aspect ratio so rotations don't shear!)
  const rx = (rightSide.x - leftSide.x) * aspect;
  const ry = rightSide.y - leftSide.y;
  const rLen = Math.max(1e-4, Math.hypot(rx, ry));
  const ux = rx / rLen; // unit right vector in isotropic space
  const uy = ry / rLen;
  const rollRad = Math.atan2(uy, ux);

  // Up vector perpendicular to right vector (+Y is up in clip space)
  const upIsoX = -uy;
  const upIsoY = ux;

  // Convert back to clip-space basis vectors
  const basisRight = { x: ux / aspect, y: uy };
  const basisUp = { x: upIsoX / aspect, y: upIsoY };

  // Face dimensions in isotropic units
  const faceWidthIso = rLen;
  const faceHeightIso = Math.max(
    faceWidthIso * 0.85,
    Math.hypot((forehead10.x - chin152.x) * aspect, forehead10.y - chin152.y)
  );

  // Estimate Yaw & Pitch from nose projection relative to skull midpoint
  const earMidX = (leftSide.x + rightSide.x) * 0.5;
  const earMidY = (leftSide.y + rightSide.y) * 0.5;
  const noseOffsetX = ((noseTip1.x - earMidX) * aspect) / Math.max(0.08, faceWidthIso * 0.5);
  const yawRad = Math.max(-0.95, Math.min(0.95, Math.asin(Math.max(-0.85, Math.min(0.85, noseOffsetX)))));

  const vertMidY = (forehead10.y + chin152.y) * 0.5;
  const noseOffsetY = (noseTip1.y - vertMidY) / Math.max(0.08, faceHeightIso * 0.5);
  const pitchRad = Math.max(-0.65, Math.min(0.65, noseOffsetY * 0.85));

  // Calibrated hairline center (shifts smoothly with pitch: tilting down exposes more crown)
  const pitchCrownBoost = Math.max(-0.08, Math.min(0.18, -pitchRad * 0.24));
  const foreheadShift = (profile.foreheadAnchorRatio + pitchCrownBoost * 0.2) * faceHeightIso;
  const foreheadCenter: ClipPoint3D = {
    x: forehead10.x + basisUp.x * foreheadShift,
    y: forehead10.y + basisUp.y * foreheadShift,
    z: forehead10.z,
  };

  const crownLift = (profile.crownLiftRatio + pitchCrownBoost) * faceHeightIso;
  const crownTop: ClipPoint3D = {
    x: foreheadCenter.x + basisUp.x * crownLift,
    y: foreheadCenter.y + basisUp.y * crownLift,
    z: (leftT.z + rightT.z) * 0.5 - faceWidthIso * 0.14,
  };

  // Multi-anchor temples & ear-tops incorporating per-character temple recession & width
  const templeLift = faceHeightIso * (0.04 + profile.templeRecession * 0.08);
  const leftTemple: ClipPoint3D = {
    x: leftF.x * 0.55 + leftT.x * 0.45 + basisUp.x * templeLift,
    y: leftF.y * 0.55 + leftT.y * 0.45 + basisUp.y * templeLift,
    z: leftT.z,
  };
  const rightTemple: ClipPoint3D = {
    x: rightF.x * 0.55 + rightT.x * 0.45 + basisUp.x * templeLift,
    y: rightF.y * 0.55 + rightT.y * 0.45 + basisUp.y * templeLift,
    z: rightT.z,
  };

  const sideburnDrop = faceHeightIso * profile.sideburnDropRatio;
  const leftEarTop: ClipPoint3D = {
    x: leftT.x - basisUp.x * sideburnDrop * 0.45,
    y: leftT.y - basisUp.y * sideburnDrop * 0.45,
    z: leftT.z - faceWidthIso * 0.08,
  };
  const rightEarTop: ClipPoint3D = {
    x: rightT.x - basisUp.x * sideburnDrop * 0.45,
    y: rightT.y - basisUp.y * sideburnDrop * 0.45,
    z: rightT.z - faceWidthIso * 0.08,
  };

  // Adaptive 3D Skull Occluder Ellipsoid (slightly inset inside skin so front hair cards never Z-fight
  // with the forehead, while rear hair shells occlude cleanly behind the skull/ears during yaw turns!)
  const occCenterX = (forehead10.x + chin152.x) * 0.5 + basisUp.x * (faceHeightIso * 0.04);
  const occCenterY = (forehead10.y + chin152.y) * 0.5 + basisUp.y * (faceHeightIso * 0.04);
  const occCenterZ = (leftSide.z + rightSide.z) * 0.5 - faceWidthIso * 0.24;

  return {
    anchors: {
      foreheadCenter,
      crownTop,
      leftTemple,
      rightTemple,
      leftEarTop,
      rightEarTop,
    },
    occluderEllipsoid: {
      centerX: occCenterX,
      centerY: occCenterY,
      centerZ: occCenterZ,
      radiusX: (faceWidthIso * 0.47) / aspect,
      radiusY: faceHeightIso * 0.52,
      radiusZ: faceWidthIso * 0.36,
    },
    basisRight,
    basisUp,
    yawRad,
    pitchRad,
    rollRad,
    clipFaceWidth: faceWidthIso / aspect,
    clipFaceHeight: faceHeightIso,
    aspect,
  };
}

export interface WigLayerSpec {
  id: string;
  /** Depth offset relative to forehead (+ = in front of skull, - = behind skull occluder) */
  zBias: number;
  /** Width multiplier relative to calibrated temple width */
  widthScale: number;
  /** Height multiplier relative to crown lift */
  heightScale: number;
  /** Vertical start offset relative to foreheadCenter */
  yStartOffset: number;
  /** Asymmetric top sweep shift in faceWidth units */
  sweepShiftX: number;
  /** Arch dome bulge strength */
  domeArch: number;
  /** Depth curvature (wraps backward around temples as |u - 0.5| grows) */
  wrapDepth: number;
}

/**
 * Evaluates a single pose-aware, multi-anchor deformed vertex on a curved scalp wig shell.
 * u in [0..1] runs left-temple -> right-temple; v in [0..1] runs hairline-bottom -> crown-top.
 * Pure math so vertex deformation, yaw perspective compression, and Z wrapping are unit-testable!
 */
export function evaluateDeformedWigVertex(
  u: number,
  v: number,
  rig: AdaptiveScalpRig,
  profile: HairlineCalibrationProfile,
  layer: WigLayerSpec,
  mirrored: boolean
): ClipPoint3D {
  const s = u * 2 - 1; // [-1..1] across head width
  const absS = Math.abs(s);

  // 1. Multi-anchor horizontal span interpolating between left/right ear-top (v=0) & temples (v=1)
  const faceW = rig.clipFaceWidth * rig.aspect; // isotropic face width
  const faceH = rig.clipFaceHeight;
  const halfWidthIso = faceW * 0.5 * profile.templeWidthRatio * layer.widthScale;

  // Pose-aware yaw foreshortening: when turning head, the far side wraps behind the skull
  // while the near side stays anchored cleanly to the visible temple
  const yawSign = Math.sin(rig.yawRad);
  const foreshorten = 1 - Math.abs(yawSign) * 0.12 * Math.max(0, s * Math.sign(yawSign));
  const sweepDir = mirrored ? -profile.sweepDirection : profile.sweepDirection;

  // Iconic asymmetric swept pompadour profile (higher & swept toward sweepDir at crown)
  const pompadourCurve =
    Math.pow(v, 0.72) *
    (1 - absS * absS * 0.42) *
    profile.frontVolumeLoft *
    (1 + 0.18 * sweepDir * s * v);

  // Per-character M-shaped temple recession along lower hairline (v near 0)
  const templeNotch =
    Math.exp(-Math.pow((absS - 0.56) / 0.24, 2)) *
    profile.templeRecession *
    0.16 *
    faceH *
    (1 - v);

  // Sideburn skirt drops down gently along outer temples (|s| > 0.72, v near 0)
  const sideSkirtDrop =
    Math.pow(Math.max(0, (absS - 0.66) / 0.34), 1.4) *
    (1 - v) *
    faceH *
    profile.sideburnDropRatio;

  const localXIso =
    s * halfWidthIso * foreshorten +
    sweepDir * layer.sweepShiftX * faceW * Math.pow(v, 1.15) -
    yawSign * faceW * 0.1 * (1 - absS * 0.4) * Math.max(0, layer.zBias > 0 ? 1 : -1);

  const archLiftIso = Math.cos(s * Math.PI * 0.46) * layer.domeArch * faceH * (0.35 + 0.65 * v);
  const crownHeightIso = faceH * profile.crownLiftRatio * layer.heightScale * (0.45 + 0.55 * pompadourCurve);

  const localYIso =
    layer.yStartOffset * faceH +
    v * crownHeightIso +
    archLiftIso * 0.35 +
    templeNotch -
    sideSkirtDrop;

  // 3D scalp curvature depth wrapping around temples (so back edges pass behind the skull occluder!)
  const wrapZ =
    -absS * absS * faceW * layer.wrapDepth -
    Math.sin(rig.yawRad) * s * faceW * 0.22 +
    layer.zBias * faceW;

  // Transform from local head frame into clip space anchored to foreheadCenter
  const cx = rig.anchors.foreheadCenter.x + rig.basisRight.x * localXIso + rig.basisUp.x * localYIso;
  const cy = rig.anchors.foreheadCenter.y + rig.basisRight.y * localXIso + rig.basisUp.y * localYIso;
  const cz = rig.anchors.foreheadCenter.z + wrapZ;

  return { x: cx, y: cy, z: cz };
}
