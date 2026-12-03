import type { NormalizedLandmark } from '../face-tracking/facePoseMath';

export interface CoverRect {
  drawW: number;
  drawH: number;
  offsetX: number;
  offsetY: number;
  /** UV scale/offset for sampling a full-frame camera texture with exact object-fit: cover */
  uvScaleX: number;
  uvScaleY: number;
  uvOffsetX: number;
  uvOffsetY: number;
}

/**
 * Computes exact CSS `object-fit: cover` layout geometry in both canvas pixel space
 * and OpenGL UV space so camera background & 3D face mesh align to 0.00px.
 */
export function computeCoverRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): CoverRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const srcAspect = safeSrcW / safeSrcH;
  const dstAspect = safeDstW / safeDstH;

  let drawW = safeDstW;
  let drawH = safeDstH;
  let offsetX = 0;
  let offsetY = 0;

  if (srcAspect > dstAspect) {
    // Source is wider than viewport: match height, crop left/right symmetrically
    drawH = safeDstH;
    drawW = safeDstH * srcAspect;
    offsetX = (safeDstW - drawW) * 0.5;
  } else {
    // Source is taller than viewport: match width, crop top/bottom symmetrically
    drawW = safeDstW;
    drawH = safeDstW / srcAspect;
    offsetY = (safeDstH - drawH) * 0.5;
  }

  // Exact camera UV transform for a full-screen quad where quadUv in [0..1]:
  // camUv = quadUv * uvScale + uvOffset
  const uvScaleX = safeDstW / drawW;
  const uvScaleY = safeDstH / drawH;
  const uvOffsetX = (1 - uvScaleX) * 0.5;
  const uvOffsetY = (1 - uvScaleY) * 0.5;

  return {
    drawW,
    drawH,
    offsetX,
    offsetY,
    uvScaleX,
    uvScaleY,
    uvOffsetX,
    uvOffsetY,
  };
}

/**
 * Maps a MediaPipe normalized landmark (nx, ny in [0..1] top-left origin, nz relative depth)
 * directly into Three.js Orthographic NDC clip space ([-1..+1], +Y up, +Z toward camera).
 */
export function landmarkToClipSpace(
  nx: number,
  ny: number,
  nz: number | undefined,
  cover: CoverRect,
  dstW: number,
  dstH: number,
  mirrored: boolean
): { x: number; y: number; z: number; px: number; py: number } {
  const rawPx = cover.offsetX + nx * cover.drawW;
  const px = mirrored ? dstW - rawPx : rawPx;
  const py = cover.offsetY + ny * cover.drawH;

  const clipX = (px / Math.max(1, dstW)) * 2 - 1;
  const clipY = 1 - (py / Math.max(1, dstH)) * 2;
  // MediaPipe z is negative toward camera, scaled roughly like x; map into [-0.45..+0.45]
  // so depth-testing & 3D surface normals have true facial curvature without clipping near/far planes.
  const safeZ = nz ?? 0;
  const clipZ = Math.max(-0.5, Math.min(0.5, -safeZ * (cover.drawW / Math.max(1, dstW)) * 1.45));

  return { x: clipX, y: clipY, z: clipZ, px, py };
}

/**
 * Inverse projection from Three.js orthographic NDC clip coordinates back to canvas CSS pixels.
 */
export function clipSpaceToCanvasPx(
  clipX: number,
  clipY: number,
  dstW: number,
  dstH: number
): { px: number; py: number } {
  return {
    px: ((clipX + 1) * 0.5) * dstW,
    py: ((1 - clipY) * 0.5) * dstH,
  };
}

/**
 * Measures real RMS alignment error in pixels between ground-truth MediaPipe landmark
 * positions (mapped via cover + mirror) and the actual uploaded WebGL vertex position buffer.
 */
export function computeVertexAlignmentRmsPx(
  landmarks: NormalizedLandmark[],
  vertexPositions: Float32Array,
  cover: CoverRect,
  dstW: number,
  dstH: number,
  mirrored: boolean,
  sampleIndices?: readonly number[]
): number {
  const count = Math.min(468, landmarks.length, Math.floor(vertexPositions.length / 3));
  if (count <= 0) return 0;

  const indices = sampleIndices || Array.from({ length: count }, (_, i) => i);
  let sumSq = 0;
  let used = 0;

  for (const idx of indices) {
    if (idx < 0 || idx >= count) continue;
    const lm = landmarks[idx];
    const expected = landmarkToClipSpace(lm.x, lm.y, lm.z, cover, dstW, dstH, mirrored);
    const actualPx = clipSpaceToCanvasPx(
      vertexPositions[idx * 3],
      vertexPositions[idx * 3 + 1],
      dstW,
      dstH
    );
    const dx = actualPx.px - expected.px;
    const dy = actualPx.py - expected.py;
    sumSq += dx * dx + dy * dy;
    used++;
  }

  return used > 0 ? Math.sqrt(sumSq / used) : 0;
}

/**
 * Computes frame-to-frame RMS landmark jitter in canvas pixels across anchor stability landmarks.
 */
export function computeTrackingJitterPx(
  prevLandmarks: NormalizedLandmark[] | null,
  currLandmarks: NormalizedLandmark[],
  cover: CoverRect,
  dstW: number,
  dstH: number,
  mirrored: boolean
): number {
  if (!prevLandmarks || prevLandmarks.length < 468 || currLandmarks.length < 468) {
    return 0;
  }
  // Key facial bone & beard anchor landmarks (nose bridge, chin, jaw corners, mouth corners, cheekbones)
  const anchors = [1, 2, 10, 152, 172, 397, 61, 291, 234, 454, 205, 425];
  let sumSq = 0;
  for (const idx of anchors) {
    const a = landmarkToClipSpace(prevLandmarks[idx].x, prevLandmarks[idx].y, prevLandmarks[idx].z, cover, dstW, dstH, mirrored);
    const b = landmarkToClipSpace(currLandmarks[idx].x, currLandmarks[idx].y, currLandmarks[idx].z, cover, dstW, dstH, mirrored);
    const dx = b.px - a.px;
    const dy = b.py - a.py;
    sumSq += dx * dx + dy * dy;
  }
  return Math.sqrt(sumSq / anchors.length);
}

/**
 * Probes WebGL2 renderer string cleanly (disposing the probe context) to detect
 * software WebGL (SwiftShader / llvmpipe / WARP) accurately without user-agent sniffing.
 */
export function probeWebGLInfo(): {
  supported: boolean;
  webgl2: boolean;
  renderer: string;
  isSoftwareGl: boolean;
} {
  if (typeof document === 'undefined') {
    return { supported: false, webgl2: false, renderer: 'none (SSR)', isSoftwareGl: true };
  }
  try {
    const c = document.createElement('canvas');
    const gl2 = c.getContext('webgl2');
    const gl = gl2 || c.getContext('webgl');
    if (!gl) {
      return { supported: false, webgl2: false, renderer: 'unavailable', isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const renderer = String(gl.getParameter(param) || 'WebGL');
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa OffScreen/i.test(
      renderer
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, webgl2: Boolean(gl2), renderer, isSoftwareGl };
  } catch {
    return { supported: false, webgl2: false, renderer: 'probe_failed', isSoftwareGl: true };
  }
}

/**
 * Safely reads Chromium JS Heap MB when available (returns null on Safari/Firefox).
 */
export function sampleJsHeapMb(): number | null {
  if (typeof performance === 'undefined') return null;
  const mem = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
  return Number((mem.usedJSHeapSize / (1024 * 1024)).toFixed(1));
}
