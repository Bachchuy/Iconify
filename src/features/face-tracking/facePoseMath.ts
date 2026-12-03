import type { ARAnchorPoint, FacePose2D } from '../../types/iconify';

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

// MediaPipe 478 Face Mesh canonical landmark indices
const LM_FOREHEAD_TOP = 10;
const LM_NOSE_BRIDGE = 168;
const LM_NOSE_TIP = 1;
const LM_NOSE_BASE = 2;
const LM_NOSTRIL_LEFT = 98;
const LM_NOSTRIL_RIGHT = 327;
const LM_UPPER_LIP = 13;
const LM_LOWER_LIP = 14;
const LM_PHILTRUM = 0;
const LM_CHIN = 152;
const LM_LEFT_EYE_OUTER = 33;
const LM_LEFT_EYE_INNER = 133;
const LM_RIGHT_EYE_INNER = 362;
const LM_RIGHT_EYE_OUTER = 263;
const LM_LEFT_CHEEK = 234;
const LM_RIGHT_CHEEK = 454;
const LM_LEFT_TEMPLE = 54;
const LM_RIGHT_TEMPLE = 284;
const LM_LEFT_EAR_TOP = 127;
const LM_RIGHT_EAR_TOP = 356;
const LM_LEFT_JAW_CORNER = 172;
const LM_RIGHT_JAW_CORNER = 397;
const LM_LEFT_MOUTH = 61;
const LM_RIGHT_MOUTH = 291;

// Iris centers & perimeter landmarks (present when landmarks.length >= 478)
const LM_LEFT_IRIS_CENTER = 468;
const LM_LEFT_IRIS_RING = [469, 470, 471, 472];
const LM_RIGHT_IRIS_CENTER = 473;
const LM_RIGHT_IRIS_RING = [474, 475, 476, 477];

// 16-point eye opening contours (for realistic blink-aware contact lens clipping)
const LM_LEFT_EYE_CONTOUR = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const LM_RIGHT_EYE_CONTOUR = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];

// Outer & inner lip contours (for anatomical beard mouth cutout & dynamic makeup)
const LM_MOUTH_OUTER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LM_MOUTH_INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

// Forehead hairline arc from left ear-top across temples & forehead top to right ear-top
const LM_FOREHEAD_HAIRLINE = [127, 162, 21, 54, 103, 67, 109, 10, 338, 297, 332, 284, 251, 389, 356];

// 21-point full mandibular jawline contour (left ear -> jaw corner -> chin -> jaw corner -> right ear)
const LM_JAW_CONTOUR = [
  234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152,
  377, 400, 378, 379, 365, 397, 288, 361, 323, 454,
];

// Anatomical upper-cheek beard border (sideburn -> mid-cheek curve -> mouth corner)
const LM_CHEEK_BEARD_LEFT = [234, 123, 147, 213, 192, 214, 212, 57, 61];
const LM_CHEEK_BEARD_RIGHT = [454, 352, 376, 433, 416, 434, 432, 287, 291];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function safePoint(landmarks: NormalizedLandmark[], idx: number): { x: number; y: number } {
  const p = landmarks[idx];
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : { x: 0.5, y: 0.5 };
}

function midpoint(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Aspect-ratio-corrected Euclidean distance in image-width units.
 * Because MediaPipe x is normalized by width and y by height, dy must be divided by
 * sourceAspect (= width / height) so tilted faces never distort scale or roll angles.
 */
export function metricDistance(
  a: { x: number; y: number },
  b: { x: number; y: number },
  sourceAspect = 1
): number {
  const safeAspect = Number.isFinite(sourceAspect) && sourceAspect > 0.2 ? sourceAspect : 1;
  return Math.hypot(a.x - b.x, (a.y - b.y) / safeAspect);
}

function extractContour(
  landmarks: NormalizedLandmark[],
  indices: number[]
): { x: number; y: number }[] | undefined {
  let valid = 0;
  const pts: { x: number; y: number }[] = [];
  for (const idx of indices) {
    const p = landmarks[idx];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      pts.push({ x: p.x, y: p.y });
      valid++;
    }
  }
  return valid === indices.length ? pts : undefined;
}

function extractIris(
  landmarks: NormalizedLandmark[],
  centerIdx: number,
  ringIndices: number[],
  fallbackCenter: { x: number; y: number },
  eyeDistance: number,
  sourceAspect: number
): { x: number; y: number; r: number } {
  const c = landmarks[centerIdx];
  if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) {
    return { x: fallbackCenter.x, y: fallbackCenter.y, r: eyeDistance * 0.115 };
  }
  let rSum = 0;
  let rCount = 0;
  for (const idx of ringIndices) {
    const p = landmarks[idx];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      rSum += metricDistance(p, c, sourceAspect);
      rCount++;
    }
  }
  const avgR = rCount > 0 ? rSum / rCount : eyeDistance * 0.115;
  return {
    x: c.x,
    y: c.y,
    r: clamp(avgR, eyeDistance * 0.06, eyeDistance * 0.19),
  };
}

/**
 * Extracts aspect-corrected 2D facial anchors, anatomical spans (eyeDistance, templeWidth,
 * jawWidth, mouthWidth, faceHeight), roll/pitch/yaw orientation, iris/eye/jaw/cheek/mouth
 * contours, and jaw/smile/blink blendshapes from MediaPipe FaceLandmarker output.
 */
export function extractFacePoseFromLandmarks(
  landmarks: NormalizedLandmark[],
  opts?: {
    matrix4x4?: number[];
    blendshapes?: BlendshapeCategory[];
    sourceAspect?: number;
    includeRawLandmarks?: boolean;
  }
): FacePose2D | null {
  if (!landmarks || landmarks.length < 460) {
    return null;
  }

  const sourceAspect =
    typeof opts?.sourceAspect === 'number' && Number.isFinite(opts.sourceAspect) && opts.sourceAspect > 0.25
      ? opts.sourceAspect
      : 1;

  const leftEye = midpoint(
    safePoint(landmarks, LM_LEFT_EYE_OUTER),
    safePoint(landmarks, LM_LEFT_EYE_INNER)
  );
  const rightEye = midpoint(
    safePoint(landmarks, LM_RIGHT_EYE_INNER),
    safePoint(landmarks, LM_RIGHT_EYE_OUTER)
  );
  const eyesCenter = midpoint(leftEye, rightEye);

  const dx = rightEye.x - leftEye.x;
  const dyMetric = (rightEye.y - leftEye.y) / sourceAspect;
  const eyeDistance = Math.hypot(dx, dyMetric);
  if (!Number.isFinite(eyeDistance) || eyeDistance < 0.025) {
    return null;
  }

  // True pixel-space roll angle (corrected for non-square video frames like 16:9 / 4:3)
  const rollRad = Math.atan2(dyMetric, dx);

  const foreheadTop = safePoint(landmarks, LM_FOREHEAD_TOP);
  const noseBridge = safePoint(landmarks, LM_NOSE_BRIDGE);
  const noseTip = safePoint(landmarks, LM_NOSE_TIP);
  const noseBase = safePoint(landmarks, LM_NOSE_BASE);
  const nostrilLeft = safePoint(landmarks, LM_NOSTRIL_LEFT);
  const nostrilRight = safePoint(landmarks, LM_NOSTRIL_RIGHT);
  const philtrum = safePoint(landmarks, LM_PHILTRUM);
  const upperLip = safePoint(landmarks, LM_UPPER_LIP);
  const lowerLip = safePoint(landmarks, LM_LOWER_LIP);
  const chin = safePoint(landmarks, LM_CHIN);
  const leftCheek = safePoint(landmarks, LM_LEFT_CHEEK);
  const rightCheek = safePoint(landmarks, LM_RIGHT_CHEEK);
  const leftTemple = safePoint(landmarks, LM_LEFT_TEMPLE);
  const rightTemple = safePoint(landmarks, LM_RIGHT_TEMPLE);
  const leftEarTop = safePoint(landmarks, LM_LEFT_EAR_TOP);
  const rightEarTop = safePoint(landmarks, LM_RIGHT_EAR_TOP);
  const leftJawCorner = safePoint(landmarks, LM_LEFT_JAW_CORNER);
  const rightJawCorner = safePoint(landmarks, LM_RIGHT_JAW_CORNER);
  const leftMouth = safePoint(landmarks, LM_LEFT_MOUTH);
  const rightMouth = safePoint(landmarks, LM_RIGHT_MOUTH);

  // Anatomical metric spans (all in image-width units, aspect-corrected)
  const earSpan = metricDistance(leftEarTop, rightEarTop, sourceAspect);
  const templeSpan = metricDistance(leftTemple, rightTemple, sourceAspect);
  const cheekSpan = metricDistance(leftCheek, rightCheek, sourceAspect);
  const jawCornerSpan = metricDistance(leftJawCorner, rightJawCorner, sourceAspect);
  const rawMouthSpan = metricDistance(leftMouth, rightMouth, sourceAspect);
  const rawFaceHeight = metricDistance(foreheadTop, chin, sourceAspect);

  // Guard against synthetic/minimal test fixtures where secondary landmarks are at (0.5, 0.5)
  const templeWidth =
    earSpan > eyeDistance * 1.15
      ? earSpan
      : templeSpan > eyeDistance * 1.05
      ? templeSpan * 1.18
      : cheekSpan > eyeDistance * 1.15
      ? cheekSpan
      : eyeDistance * 2.15;

  const jawWidth =
    cheekSpan > eyeDistance * 1.15
      ? jawCornerSpan > eyeDistance * 0.9
        ? cheekSpan * 0.55 + jawCornerSpan * 0.52
        : cheekSpan
      : eyeDistance * 2.05;

  const mouthWidth = rawMouthSpan > eyeDistance * 0.35 ? rawMouthSpan : eyeDistance * 0.78;
  const faceHeight = rawFaceHeight > eyeDistance * 1.0 ? rawFaceHeight : eyeDistance * 2.85;

  // Estimate yaw & pitch from 4x4 transformation matrix if available, otherwise geometry
  let yawDeg = 0;
  let pitchDeg = 0;

  if (opts?.matrix4x4 && opts.matrix4x4.length === 16) {
    const m = opts.matrix4x4;
    const r02 = m[8];
    const r12 = m[9];
    const r22 = m[10] || 1;
    yawDeg = clamp((Math.atan2(r02, r22) * 180) / Math.PI, -65, 65);
    pitchDeg = clamp((Math.atan2(-r12, Math.hypot(r02, r22)) * 180) / Math.PI, -50, 50);
  } else {
    const cheekMidX = (leftCheek.x + rightCheek.x) / 2;
    const faceSpanX = Math.max(0.05, Math.abs(rightCheek.x - leftCheek.x));
    yawDeg = clamp(((noseTip.x - cheekMidX) / (faceSpanX * 0.5)) * 45, -60, 60);

    const faceSpanY = Math.max(0.05, Math.abs(chin.y - foreheadTop.y));
    const expectedNoseY = foreheadTop.y + faceSpanY * 0.55;
    pitchDeg = clamp(((noseTip.y - expectedNoseY) / (faceSpanY * 0.4)) * 35, -45, 45);
  }

  let jawOpen = 0;
  let smileScore = 0;
  let leftEyeBlink = 0;
  let rightEyeBlink = 0;
  if (opts?.blendshapes) {
    for (const bs of opts.blendshapes) {
      if (bs.categoryName === 'jawOpen') jawOpen = clamp(bs.score, 0, 1);
      if (bs.categoryName === 'mouthSmileLeft' || bs.categoryName === 'mouthSmileRight') {
        smileScore = Math.max(smileScore, clamp(bs.score, 0, 1));
      }
      if (bs.categoryName === 'eyeBlinkLeft') leftEyeBlink = clamp(bs.score, 0, 1);
      if (bs.categoryName === 'eyeBlinkRight') rightEyeBlink = clamp(bs.score, 0, 1);
    }
  }

  // Upward unit vector perpendicular to eye axis in normalized video space
  const upX = Math.sin(rollRad);
  const upY = -Math.cos(rollRad) * sourceAspect;

  // Crown anchor sits gently above forehead top (landmark 10)
  const crown = {
    x: foreheadTop.x + upX * (eyeDistance * 0.14),
    y: foreheadTop.y + upY * (eyeDistance * 0.14),
  };

  const forehead = midpoint(foreheadTop, noseBridge);
  const upperLipAnchor = midpoint(noseBase.y > noseTip.y ? noseBase : noseTip, philtrum);
  const cheeks = midpoint(
    midpoint(leftCheek, rightCheek),
    midpoint(noseTip, upperLip)
  );
  const ears = midpoint(leftCheek, rightCheek);
  const ambient = midpoint(eyesCenter, chin);

  const mouthOuter = extractContour(landmarks, LM_MOUTH_OUTER);
  const mouthInner = extractContour(landmarks, LM_MOUTH_INNER);

  // Accurate real-time mouth centroid (used to lock long-beard mouth aperture cleanly to user's lips)
  const mouthCenter =
    upperLip.x !== 0.5 || lowerLip.y !== 0.5
      ? midpoint(upperLip, lowerLip)
      : midpoint(leftMouth, rightMouth);

  const anchors: Record<ARAnchorPoint, { x: number; y: number }> = {
    crown,
    forehead,
    eyes: eyesCenter,
    nose_bridge: noseBridge,
    upper_lip: upperLipAnchor,
    chin_jaw: chin,
    cheeks,
    ears,
    ambient,
  };

  const leftIris = extractIris(
    landmarks,
    LM_LEFT_IRIS_CENTER,
    LM_LEFT_IRIS_RING,
    leftEye,
    eyeDistance,
    sourceAspect
  );
  const rightIris = extractIris(
    landmarks,
    LM_RIGHT_IRIS_CENTER,
    LM_RIGHT_IRIS_RING,
    rightEye,
    eyeDistance,
    sourceAspect
  );
  const leftEyeContour = extractContour(landmarks, LM_LEFT_EYE_CONTOUR);
  const rightEyeContour = extractContour(landmarks, LM_RIGHT_EYE_CONTOUR);
  const foreheadHairline = extractContour(landmarks, LM_FOREHEAD_HAIRLINE);
  const jawContour = extractContour(landmarks, LM_JAW_CONTOUR);
  const cheekBeardLeft = extractContour(landmarks, LM_CHEEK_BEARD_LEFT);
  const cheekBeardRight = extractContour(landmarks, LM_CHEEK_BEARD_RIGHT);

  return {
    detected: true,
    confidence: 1,
    centerX: eyesCenter.x,
    centerY: eyesCenter.y,
    eyeDistance,
    sourceAspect,
    templeWidth,
    jawWidth,
    mouthWidth,
    faceHeight,
    rollRad,
    pitchDeg,
    yawDeg,
    jawOpen,
    smileScore,
    leftEyeBlink,
    rightEyeBlink,
    leftIris,
    rightIris,
    leftEyeContour,
    rightEyeContour,
    mouthOuter,
    mouthInner,
    mouthCenter,
    leftTemple,
    rightTemple,
    foreheadHairline,
    jawContour,
    cheekBeardLeft,
    cheekBeardRight,
    nostrils: {
      left: nostrilLeft,
      right: nostrilRight,
      base: noseBase,
    },
    rawLandmarks: opts?.includeRawLandmarks
      ? landmarks.map((p) => ({ x: p.x, y: p.y }))
      : undefined,
    anchors,
  };
}

function lerpPoints(
  prev: { x: number; y: number }[] | undefined,
  next: { x: number; y: number }[] | undefined,
  a: number
): { x: number; y: number }[] | undefined {
  if (!next) return undefined;
  if (!prev || prev.length !== next.length) return next;
  return next.map((p, i) => ({
    x: prev[i].x + (p.x - prev[i].x) * a,
    y: prev[i].y + (p.y - prev[i].y) * a,
  }));
}

function lerpPoint(
  prev: { x: number; y: number } | undefined,
  next: { x: number; y: number } | undefined,
  a: number
): { x: number; y: number } | undefined {
  if (!next) return undefined;
  if (!prev) return next;
  return {
    x: prev.x + (next.x - prev.x) * a,
    y: prev.y + (next.y - prev.y) * a,
  };
}

/**
 * Exponential Moving Average (EMA) smoother that eliminates jitter while keeping tracking crisp,
 * and smoothly fades confidence to 0 when the face exits the frame.
 */
export class FacePoseSmoother {
  private current: FacePose2D | null = null;
  private missedFrames = 0;

  constructor(
    private readonly alpha = 0.42,
    private readonly maxGraceFrames = 8
  ) {}

  reset(): void {
    this.current = null;
    this.missedFrames = 0;
  }

  update(raw: FacePose2D | null): FacePose2D | null {
    if (!raw || !raw.detected) {
      if (!this.current) return null;
      this.missedFrames += 1;
      if (this.missedFrames > this.maxGraceFrames) {
        this.current = null;
        return null;
      }
      const decayedConfidence = Math.max(0, 1 - this.missedFrames / this.maxGraceFrames);
      this.current = {
        ...this.current,
        detected: false,
        confidence: decayedConfidence,
      };
      return this.current;
    }

    this.missedFrames = 0;

    if (!this.current) {
      this.current = raw;
      return raw;
    }

    const a = this.alpha;
    const fastA = Math.min(0.74, a * 1.55);
    const lerp = (prev: number, next: number) => prev + (next - prev) * a;
    const fastLerp = (prev: number, next: number) => prev + (next - prev) * fastA;

    let deltaRoll = raw.rollRad - this.current.rollRad;
    while (deltaRoll > Math.PI) deltaRoll -= Math.PI * 2;
    while (deltaRoll < -Math.PI) deltaRoll += Math.PI * 2;

    const smoothedAnchors = {} as Record<ARAnchorPoint, { x: number; y: number }>;
    for (const key of Object.keys(raw.anchors) as ARAnchorPoint[]) {
      smoothedAnchors[key] = {
        x: lerp(this.current.anchors[key].x, raw.anchors[key].x),
        y: lerp(this.current.anchors[key].y, raw.anchors[key].y),
      };
    }

    const smoothIris = (
      prev: { x: number; y: number; r: number } | undefined,
      next: { x: number; y: number; r: number } | undefined
    ) => {
      if (!next) return undefined;
      if (!prev) return next;
      return {
        x: fastLerp(prev.x, next.x),
        y: fastLerp(prev.y, next.y),
        r: lerp(prev.r, next.r),
      };
    };

    this.current = {
      detected: true,
      confidence: Math.min(1, lerp(this.current.confidence, 1) + 0.15),
      centerX: lerp(this.current.centerX, raw.centerX),
      centerY: lerp(this.current.centerY, raw.centerY),
      eyeDistance: lerp(this.current.eyeDistance, raw.eyeDistance),
      sourceAspect: raw.sourceAspect,
      templeWidth:
        raw.templeWidth !== undefined
          ? lerp(this.current.templeWidth ?? raw.templeWidth, raw.templeWidth)
          : undefined,
      jawWidth:
        raw.jawWidth !== undefined
          ? lerp(this.current.jawWidth ?? raw.jawWidth, raw.jawWidth)
          : undefined,
      mouthWidth:
        raw.mouthWidth !== undefined
          ? lerp(this.current.mouthWidth ?? raw.mouthWidth, raw.mouthWidth)
          : undefined,
      faceHeight:
        raw.faceHeight !== undefined
          ? lerp(this.current.faceHeight ?? raw.faceHeight, raw.faceHeight)
          : undefined,
      rollRad: this.current.rollRad + deltaRoll * a,
      pitchDeg: lerp(this.current.pitchDeg, raw.pitchDeg),
      yawDeg: lerp(this.current.yawDeg, raw.yawDeg),
      jawOpen: fastLerp(this.current.jawOpen, raw.jawOpen),
      smileScore: fastLerp(this.current.smileScore, raw.smileScore),
      leftEyeBlink: fastLerp(this.current.leftEyeBlink ?? 0, raw.leftEyeBlink ?? 0),
      rightEyeBlink: fastLerp(this.current.rightEyeBlink ?? 0, raw.rightEyeBlink ?? 0),
      leftIris: smoothIris(this.current.leftIris, raw.leftIris),
      rightIris: smoothIris(this.current.rightIris, raw.rightIris),
      leftEyeContour: lerpPoints(this.current.leftEyeContour, raw.leftEyeContour, fastA),
      rightEyeContour: lerpPoints(this.current.rightEyeContour, raw.rightEyeContour, fastA),
      mouthOuter: lerpPoints(this.current.mouthOuter, raw.mouthOuter, fastA),
      mouthInner: lerpPoints(this.current.mouthInner, raw.mouthInner, fastA),
      mouthCenter: lerpPoint(this.current.mouthCenter, raw.mouthCenter, fastA),
      leftTemple: lerpPoint(this.current.leftTemple, raw.leftTemple, a),
      rightTemple: lerpPoint(this.current.rightTemple, raw.rightTemple, a),
      foreheadHairline: lerpPoints(this.current.foreheadHairline, raw.foreheadHairline, a),
      jawContour: lerpPoints(this.current.jawContour, raw.jawContour, fastA),
      cheekBeardLeft: lerpPoints(this.current.cheekBeardLeft, raw.cheekBeardLeft, a),
      cheekBeardRight: lerpPoints(this.current.cheekBeardRight, raw.cheekBeardRight, a),
      nostrils: raw.nostrils
        ? {
            left: lerpPoint(this.current.nostrils?.left, raw.nostrils.left, a)!,
            right: lerpPoint(this.current.nostrils?.right, raw.nostrils.right, a)!,
            base: lerpPoint(this.current.nostrils?.base, raw.nostrils.base, a)!,
          }
        : undefined,
      rawLandmarks: raw.rawLandmarks,
      anchors: smoothedAnchors,
    };

    return this.current;
  }
}

const TFLITE_HARMLESS_STDERR_PATTERN =
  /^(INFO:|I\d{4}\s|Created TensorFlow Lite XNNPACK delegate|Graph successfully started running|W\d{4}\s.*(?:gl_context|landmark_projection_calculator|feedback_manager))/i;

/**
 * Emscripten-compiled MediaPipe/TFLite WASM writes C++ INFO diagnostics to stderr,
 * which browsers surface as `console.error`. Identify those harmless informational
 * lines so real errors are always preserved while informational WASM chatter is not
 * misreported as an application error.
 */
export function isHarmlessTfliteStderr(args: unknown[]): boolean {
  if (args.length === 0) return false;
  const text = args
    .map((a) => (typeof a === 'string' ? a : ''))
    .join(' ')
    .trim();
  return text.length > 0 && TFLITE_HARMLESS_STDERR_PATTERN.test(text);
}
