import * as THREE from 'three';
import {
  CANONICAL_FACE_INDICES,
  CANONICAL_FACE_TRIANGLE_COUNT,
  CANONICAL_FACE_UVS,
  CANONICAL_FACE_VERTEX_COUNT,
} from './canonicalFaceMeshData';
import {
  buildFacialHairTextureSet,
  FACIAL_HAIR_PRESETS,
  getProtectedUvZones,
  LIP_INNER_INDICES,
  LIP_OUTER_INDICES,
  pointInUvPolygon,
  type BuiltFacialHairMaps,
  type FacialHairMaterialConfig,
  type FacialHairPixelExclusionAudit,
  type FacialHairPresetId,
} from './facialHairMaterial';
import {
  computeCoverRect,
  computeVertexAlignmentRmsPx,
  landmarkToClipSpace,
  probeWebGLInfo,
  type CoverRect,
} from './coordinateMath';
import {
  computeRgbaImageDelta,
  type CompositingIdentityAuditResult,
  type ScreenSpaceFacialHairAuditResult,
} from './benchmarkMetrics';
import type { NormalizedLandmark } from '../face-tracking/facePoseMath';

export type FacialHairViewMode =
  | 'composite'
  | 'no_filter'
  | 'mesh_overlay'
  | 'region_overlay'
  | 'mouth_exclusion'
  | 'normals';

export interface FacialHairRenderParams {
  mirrored: boolean;
  viewMode: FacialHairViewMode;
  hairRecolor?: { mask: HTMLCanvasElement; rgb: [number, number, number]; strength: number; capturedAtMs: number };
  /** Optional split-screen compare divider in [0..1]; fragments left of split are untouched */
  compareSplit?: number | null;
  /** Live material scalar overrides (no texture rebuild needed for density/lighting/normal!) */
  densityOverride?: number;
  lightingAdaptationOverride?: number;
  normalStrengthOverride?: number;
  /** Optional RGB pigment tint multiplier from Character DNA (defaults to [1,1,1]) */
  colorTintRgb?: [number, number, number];
}

const BG_VERTEX_SHADER = `
  varying vec2 vQuadUv;
  void main() {
    vQuadUv = uv;
    gl_Position = vec4(position.xy, 0.99, 1.0);
  }
`;

// Bit-exact sRGB camera pass-through: no gamma conversion, no tone-mapping, opaque alpha = 1.0
const BG_FRAGMENT_SHADER = `
  uniform sampler2D uCameraTex;
  uniform vec2 uCoverScale;
  uniform vec2 uCoverOffset;
  uniform float uMirrored;
  uniform sampler2D uHairMask;
  uniform vec3 uHairColor;
  uniform float uHairStrength;
  uniform float uHairCompare;
  varying vec2 vQuadUv;

  void main() {
    float qx = mix(vQuadUv.x, 1.0 - vQuadUv.x, uMirrored);
    vec2 camUv = vec2(qx, vQuadUv.y) * uCoverScale + uCoverOffset;
    vec3 rgb = texture2D(uCameraTex, camUv).rgb;
    if (uHairStrength > 0.0 && (uHairCompare < 0.0 || vQuadUv.x >= uHairCompare)) {
      float mask = smoothstep(0.15, 0.9, texture2D(uHairMask, camUv).a);
      float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      // Lift dark hair while preserving relative luminance and strand contrast.
      float targetLum = dot(uHairColor, vec3(0.2126, 0.7152, 0.0722));
      float lift = mix(lum * 0.65, sqrt(max(lum, 0.0)) * 0.85 + 0.10, targetLum);
      vec3 chroma = uHairColor / max(targetLum, 0.12);
      vec3 colored = clamp(chroma * lift, 0.0, 1.0);
      rgb = mix(rgb, colored, mask * uHairStrength);
    }
    gl_FragColor = vec4(rgb, 1.0);
  }
`;

const FACE_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec2 vScreenUv;
  varying vec3 vNormalView;

  void main() {
    vUv = uv;
    vScreenUv = position.xy * 0.5 + 0.5;
    vNormalView = normalize(normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FACE_FRAGMENT_SHADER = `
  uniform sampler2D uAlbedoAlphaTex;
  uniform sampler2D uRegionDensityTex;
  uniform sampler2D uNormalMapTex;
  uniform sampler2D uExclusionMaskTex;
  uniform sampler2D uCameraTex;
  uniform vec2 uCoverScale;
  uniform vec2 uCoverOffset;
  uniform float uMirrored;
  uniform float uDensity;
  uniform float uLightingAdaptation;
  uniform float uNormalStrength;
  uniform float uCompareSplit;
  uniform vec3 uColorTint;
  uniform int uViewMode; // 0=composite, 1=mesh_overlay, 2=region_overlay, 3=mouth_exclusion, 4=normals

  varying vec2 vUv;
  varying vec2 vScreenUv;
  varying vec3 vNormalView;

  vec2 toCamUv(vec2 screenUv) {
    float qx = mix(screenUv.x, 1.0 - screenUv.x, uMirrored);
    return vec2(qx, screenUv.y) * uCoverScale + uCoverOffset;
  }

  vec3 srgbToLinear(vec3 c) {
    return pow(max(c, vec3(0.0)), vec3(2.2));
  }

  vec3 linearToSrgb(vec3 c) {
    return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  }

  vec3 regionPalette(int code) {
    if (code == 1) return vec3(0.22, 0.74, 0.97); // leftCheek (sky)
    if (code == 2) return vec3(0.38, 0.65, 0.98); // rightCheek (blue)
    if (code == 3) return vec3(0.20, 0.83, 0.60); // jawline (emerald)
    if (code == 4) return vec3(0.98, 0.75, 0.14); // chin (amber)
    if (code == 5) return vec3(0.75, 0.52, 0.99); // upperLip (violet)
    if (code == 6) return vec3(0.96, 0.45, 0.71); // soulPatch (pink)
    if (code == 7) return vec3(0.98, 0.57, 0.24); // sideburns (orange)
    return vec3(0.0);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise21(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    // Before/After split-screen support: leave left side 100% unmodified
    if (uCompareSplit > 0.0 && vScreenUv.x < uCompareSplit) {
      discard;
    }

    // Re-orient vertex normal consistently when horizontal mirroring flips clip-space winding
    vec3 geomN = normalize(vNormalView) * mix(1.0, -1.0, uMirrored);
    vec3 mapN = texture2D(uNormalMapTex, vUv).rgb * 2.0 - 1.0;
    vec3 blendedN = normalize(mix(geomN, normalize(geomN + vec3(mapN.x, mapN.y, 0.0) * 0.65), uNormalStrength));

    if (uViewMode == 4) {
      gl_FragColor = vec4(blendedN * 0.5 + 0.5, 0.86);
      return;
    }

    if (uViewMode == 2) {
      // 7-region anatomical beard overlay
      vec4 rd = texture2D(uRegionDensityTex, vUv);
      int rCode = int(floor(rd.g * 7.0 + 0.5));
      if (rCode <= 0 || rd.r < 0.03) discard;
      vec3 col = regionPalette(rCode);
      gl_FragColor = vec4(col, clamp(0.22 + rd.r * 0.58, 0.0, 0.78));
      return;
    }

    if (uViewMode == 3) {
      // Mouth / lip / nostril / eye exclusion diagnostic + subtle beard footprint
      vec4 excl = texture2D(uExclusionMaskTex, vUv);
      if (excl.a > 0.08) {
        gl_FragColor = vec4(excl.rgb, excl.a * 0.78);
        return;
      }
      vec4 rd = texture2D(uRegionDensityTex, vUv);
      if (rd.r < 0.04) discard;
      gl_FragColor = vec4(0.16, 0.84, 0.58, rd.r * 0.36);
      return;
    }

    vec4 beardTex = texture2D(uAlbedoAlphaTex, vUv);
    float regionDensity = texture2D(uRegionDensityTex, vUv).r;
    if (beardTex.a < 0.015 || regionDensity < 0.015) discard;

    vec3 tintedHairRgb = beardTex.rgb * uColorTint;

    // Region-aware combed flow: mustache fans smoothly outward/down; jaw/chin/sideburns comb down/outward
    float isMustacheArea = step(0.305, vUv.y) * (1.0 - step(0.175, abs(vUv.x - 0.5)));
    float sideSign = vUv.x < 0.5 ? -1.0 : 1.0;
    vec2 mustacheFlow = normalize(vec2(sideSign * 0.82, -0.57));
    vec2 beardFlow = normalize(vec2((vUv.x - 0.5) * 0.36, -1.0));
    vec2 flowDir = normalize(mix(beardFlow, mustacheFlow, isMustacheArea));
    vec2 perpDir = vec2(-flowDir.y, flowDir.x);

    vec2 centeredUv = vUv - vec2(0.5, 0.25);
    float across = dot(centeredUv, perpDir) + (vnoise21(vUv * 24.0) - 0.5) * 0.005;
    float along = dot(centeredUv, flowDir);

    // Smooth stretched longitudinal strand micro-shading (combed streaks, zero pixelated dots or static)
    float fiber1 = vnoise21(vec2(across * 175.0, along * 16.0));
    float fiber2 = vnoise21(vec2(across * 290.0 + 7.3, along * 24.0 + 4.1));
    float combedFiber = clamp(fiber1 * 0.62 + fiber2 * 0.38, 0.0, 1.0);

    float alpha = clamp(beardTex.a * uDensity * mix(0.86, 1.08, combedFiber), 0.0, 0.90);
    if (alpha < 0.015) discard;

    // Sample underlying camera skin (in sRGB, converted cleanly to linear ONLY for hair fragments)
    vec2 camUv = toCamUv(vScreenUv);
    vec2 pxStep = vec2(0.0042, 0.0042);
    vec3 skinSrgbC = texture2D(uCameraTex, camUv).rgb;
    vec3 skinSrgbAvg = (
      skinSrgbC * 2.0 +
      texture2D(uCameraTex, camUv + vec2(pxStep.x, 0.0)).rgb +
      texture2D(uCameraTex, camUv - vec2(pxStep.x, 0.0)).rgb +
      texture2D(uCameraTex, camUv + vec2(0.0, pxStep.y)).rgb +
      texture2D(uCameraTex, camUv - vec2(0.0, pxStep.y)).rgb
    ) / 6.0;

    vec3 skinLinC = srgbToLinear(skinSrgbC);
    vec3 skinLinAvg = srgbToLinear(skinSrgbAvg);
    float skinLumaLin = dot(skinLinAvg, vec3(0.2126, 0.7152, 0.0722));
    // Normalize illumination gently around mid-exposure linear skin (~0.24)
    float illumScale = clamp(skinLumaLin / 0.24, 0.35, 1.55);
    vec3 chromaTint = skinLinAvg / max(0.04, skinLumaLin);
    // Keep chroma transfer subtle so hair color stays authentic while matching room light warmth
    vec3 localLight = mix(vec3(1.0), mix(vec3(1.0), chromaTint, 0.55) * illumScale, uLightingAdaptation * 0.85);

    // 3D curvature + combed hair-strand micro-normal directional shading
    float facing = clamp(abs(blendedN.z), 0.2, 1.0);
    float curvatureShade = mix(0.68, 1.05, pow(facing, 0.55));
    vec3 keyLightDir = normalize(vec3(0.24, 0.44, 0.86));
    float specSheen = pow(max(0.0, dot(blendedN, keyLightDir)), 16.0) * 0.032 * illumScale * (0.65 + 0.70 * combedFiber);

    vec3 hairLin = srgbToLinear(tintedHairRgb) * mix(0.84, 1.18, combedFiber);
    vec3 strandLitLin = hairLin * localLight * curvatureShade + vec3(0.95, 0.88, 0.80) * specSheen;
    vec3 skinShadedLin = skinLinC * mix(vec3(1.0), clamp(hairLin * 1.30 + vec3(0.16), 0.16, 0.84), alpha * 0.68);
    float strandMix = clamp(alpha * mix(0.82, 0.95, combedFiber), 0.0, 0.94);
    vec3 finalLin = mix(skinShadedLin, strandLitLin, strandMix);

    gl_FragColor = vec4(linearToSrgb(finalLin), alpha);
  }
`;

function buildExclusionOverlayCanvas(size = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const zones = getProtectedUvZones();

  const fillZone = (poly: ReadonlyArray<{ x: number; y: number }>, fill: string, stroke: string) => {
    ctx.beginPath();
    poly.forEach((p, idx) => {
      const px = p.x * size;
      const py = (1 - p.y) * size;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  };

  fillZone(zones.lipOuter, 'rgba(244, 63, 94, 0.65)', '#fb7185');
  fillZone(zones.mouthInterior, 'rgba(251, 191, 36, 0.82)', '#fde047');
  fillZone(zones.nostrils, 'rgba(56, 189, 248, 0.6)', '#38bdf8');
  fillZone(zones.leftEye, 'rgba(168, 85, 247, 0.5)', '#c084fc');
  fillZone(zones.rightEye, 'rgba(168, 85, 247, 0.5)', '#c084fc');
  return c;
}

interface CachedMaterialTextures {
  albedoTex: THREE.CanvasTexture;
  regionTex: THREE.CanvasTexture;
  normalTex: THREE.CanvasTexture;
  pixelAudit: FacialHairPixelExclusionAudit | null;
  estimatedGpuMb: number;
}

/**
 * Reusable WebGL2/Three.js canonical 468-vertex facial hair renderer.
 * Shared identically by the AR Benchmark Laboratory and Live Camera Studio (Native V2).
 */
// Bounded CPU atlas cache survives character/surface switches; GPU textures remain renderer-owned.
const liveMaterialMaps = new Map<string, BuiltFacialHairMaps>();
export class FacialHairRenderer {
  constructor(private readonly options: { live?: boolean } = {}) {}
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private bgMesh: THREE.Mesh | null = null;
  private bgMaterial: THREE.ShaderMaterial | null = null;
  private faceGeometry: THREE.BufferGeometry | null = null;
  private faceMaterial: THREE.ShaderMaterial | null = null;
  private faceMesh: THREE.Mesh | null = null;
  private wireframeLines: THREE.LineSegments | null = null;
  private cameraTexture: THREE.Texture | null = null;
  private cameraSource: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null = null;
  private hairMaskTexture: THREE.CanvasTexture | null = null;
  private hairMaskStamp = -1;
  private cameraSourceWidth = 0;
  private cameraSourceHeight = 0;
  private exclusionTexture: THREE.CanvasTexture | null = null;
  private materialCache = new Map<string, CachedMaterialTextures>();

  private width = 540;
  private height = 540;
  private isSoftwareGl = false;
  private webglRendererName = 'unknown';
  private activePresetId: FacialHairPresetId = 'zelensky-short';
  private activeMaterialConfig: FacialHairMaterialConfig = FACIAL_HAIR_PRESETS['zelensky-short'];
  private activePixelAudit: FacialHairPixelExclusionAudit | null = null;
  private activeTextureGpuMb = 0;

  // Optional non-blocking WebGL2 GPU timer query extension
  private gl2: WebGL2RenderingContext | null = null;
  private timerQueryExt: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  private pendingGpuQueries: WebGLQuery[] = [];
  private lastGpuCompletionMs: number | null = null;

  initialize(canvas: HTMLCanvasElement, width: number, height: number): {
    supported: boolean;
    webglRenderer: string;
    isSoftwareWebGL: boolean;
    timerQuerySupported: boolean;
  } {
    this.width = Math.max(64, width);
    this.height = Math.max(64, height);

    const probe = probeWebGLInfo();
    this.isSoftwareGl = probe.isSoftwareGl;
    this.webglRendererName = probe.renderer;

    if (!probe.supported) {
      return {
        supported: false,
        webglRenderer: probe.renderer,
        isSoftwareWebGL: true,
        timerQuerySupported: false,
      };
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      alpha: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // required for captureStream, toDataURL, and compositing identity audit
    });
    // Strict no-tone-mapping & exact sRGB output pass-through
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(1); // Match logical canvas pixel dimensions 1:1 for capture & compositing accuracy
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.setClearColor(0x000000, 1);

    const rawGl = this.renderer.getContext();
    if (!this.options.live && typeof WebGL2RenderingContext !== 'undefined' && rawGl instanceof WebGL2RenderingContext) {
      this.gl2 = rawGl;
      this.timerQueryExt = rawGl.getExtension('EXT_disjoint_timer_query_webgl2') as {
        TIME_ELAPSED_EXT: number;
        GPU_DISJOINT_EXT: number;
      } | null;
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2, 2);
    this.camera.position.set(0, 0, 1);

    const placeholder = document.createElement('canvas');
    placeholder.width = 2;
    placeholder.height = 2;
    this.cameraTexture = new THREE.CanvasTexture(placeholder);
    // CRITICAL G2 FIX: NoColorSpace preserves raw sRGB camera bytes without double-gamma darkening!
    this.cameraTexture.colorSpace = THREE.NoColorSpace;
    this.cameraTexture.minFilter = THREE.LinearFilter;
    this.cameraTexture.magFilter = THREE.LinearFilter;
    this.cameraTexture.generateMipmaps = false;

    this.bgMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uCameraTex: { value: this.cameraTexture },
        uHairMask: { value: this.cameraTexture },
        uHairColor: { value: new THREE.Vector3(0.9,0.9,0.9) },
        uHairStrength: { value: 0 },
        uHairCompare: { value: -1 },
        uCoverScale: { value: new THREE.Vector2(1, 1) },
        uCoverOffset: { value: new THREE.Vector2(0, 0) },
        uMirrored: { value: 0.0 },
      },
      vertexShader: BG_VERTEX_SHADER,
      fragmentShader: BG_FRAGMENT_SHADER,
      transparent: false,
      blending: THREE.NoBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMaterial);
    this.bgMesh.renderOrder = 0;
    this.bgMesh.frustumCulled = false;
    this.scene.add(this.bgMesh);

    this.exclusionTexture = new THREE.CanvasTexture(buildExclusionOverlayCanvas(512));
    this.exclusionTexture.colorSpace = THREE.NoColorSpace;
    this.exclusionTexture.flipY = true;
    this.exclusionTexture.needsUpdate = true;

    this.faceGeometry = new THREE.BufferGeometry();
    const pos = new Float32Array(CANONICAL_FACE_VERTEX_COUNT * 3);
    const norm = new Float32Array(CANONICAL_FACE_VERTEX_COUNT * 3);
    for (let i = 0; i < CANONICAL_FACE_VERTEX_COUNT; i++) norm[i * 3 + 2] = 1;
    this.faceGeometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.faceGeometry.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    this.faceGeometry.setAttribute('uv', new THREE.BufferAttribute(CANONICAL_FACE_UVS.slice(), 2));
    this.faceGeometry.setIndex(new THREE.BufferAttribute(CANONICAL_FACE_INDICES.slice(), 1));

    const initialMats = this.getOrBuildMaterialTextures(this.activeMaterialConfig);
    this.faceMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uAlbedoAlphaTex: { value: initialMats.albedoTex },
        uRegionDensityTex: { value: initialMats.regionTex },
        uNormalMapTex: { value: initialMats.normalTex },
        uExclusionMaskTex: { value: this.exclusionTexture },
        uCameraTex: { value: this.cameraTexture },
        uCoverScale: { value: new THREE.Vector2(1, 1) },
        uCoverOffset: { value: new THREE.Vector2(0, 0) },
        uMirrored: { value: 0.0 },
        uDensity: { value: this.activeMaterialConfig.density },
        uLightingAdaptation: { value: this.activeMaterialConfig.skinLightingAdaptation },
        uNormalStrength: { value: this.activeMaterialConfig.normalMapStrength },
        uCompareSplit: { value: -1.0 },
        uColorTint: { value: new THREE.Vector3(1, 1, 1) },
        uViewMode: { value: 0 },
      },
      vertexShader: FACE_VERTEX_SHADER,
      fragmentShader: FACE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    this.faceMesh = new THREE.Mesh(this.faceGeometry, this.faceMaterial);
    this.faceMesh.visible = false;
    this.faceMesh.renderOrder = 10;
    this.faceMesh.frustumCulled = false;
    this.scene.add(this.faceMesh);

    const wireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      depthTest: false,
    });
    this.wireframeLines = new THREE.LineSegments(
      new THREE.WireframeGeometry(this.faceGeometry),
      wireMat
    );
    this.wireframeLines.visible = false;
    this.wireframeLines.renderOrder = 20;
    this.wireframeLines.frustumCulled = false;
    this.scene.add(this.wireframeLines);

    return {
      supported: true,
      webglRenderer: probe.renderer,
      isSoftwareWebGL: probe.isSoftwareGl,
      timerQuerySupported: Boolean(this.timerQueryExt),
    };
  }

  private getOrBuildMaterialTextures(config: FacialHairMaterialConfig): CachedMaterialTextures {
    const key = [
      config.presetId,
      config.saltPepperMix.toFixed(2),
      config.apparentLength.toFixed(2),
      config.edgeSoftness.toFixed(2),
      config.regions.leftCheek.toFixed(2),
      config.regions.rightCheek.toFixed(2),
      config.regions.jawline.toFixed(2),
      config.regions.chin.toFixed(2),
      config.regions.upperLip.toFixed(2),
      config.regions.soulPatch.toFixed(2),
      config.regions.sideburns.toFixed(2),
    ].join('|');

    const cached = this.materialCache.get(key);
    if (cached) {
      this.activePixelAudit = cached.pixelAudit;
      this.activeTextureGpuMb = cached.estimatedGpuMb;
      return cached;
    }

    let built = this.options.live ? liveMaterialMaps.get(key) : undefined;
    if (!built) {
      built = buildFacialHairTextureSet(config, this.options.live ? 768 : 1024, !this.options.live);
      if (this.options.live) {
        if (liveMaterialMaps.size >= 4) liveMaterialMaps.delete(liveMaterialMaps.keys().next().value!);
        liveMaterialMaps.set(key, built);
      }
    }
    const makeTex = (canvas: HTMLCanvasElement, nearest = false) => {
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = true;
      t.minFilter = nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
      t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
      if (!nearest && this.renderer) {
        t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      }
      t.needsUpdate = true;
      return t;
    };

    const entry: CachedMaterialTextures = {
      albedoTex: makeTex(built.albedoAlphaCanvas, false),
      regionTex: makeTex(built.regionDensityCanvas, true),
      normalTex: makeTex(built.normalCanvas, false),
      pixelAudit: built.pixelAudit,
      estimatedGpuMb: built.estimatedGpuMb,
    };

    // Evict oldest cache entries if user drags sliders repeatedly (keep memory bounded!)
    if (this.materialCache.size >= 4) {
      const oldestKey = this.materialCache.keys().next().value;
      if (oldestKey) {
        const old = this.materialCache.get(oldestKey);
        old?.albedoTex.dispose();
        old?.regionTex.dispose();
        old?.normalTex.dispose();
        this.materialCache.delete(oldestKey);
      }
    }

    this.materialCache.set(key, entry);
    this.activePixelAudit = entry.pixelAudit;
    this.activeTextureGpuMb = entry.estimatedGpuMb;
    return entry;
  }

  setPreset(presetId: FacialHairPresetId, overrides?: Partial<FacialHairMaterialConfig>): void {
    this.activePresetId = presetId;
    if (presetId === 'none') return;
    const base = FACIAL_HAIR_PRESETS[presetId];
    this.activeMaterialConfig = {
      ...base,
      ...overrides,
      regions: {
        ...base.regions,
        ...(overrides?.regions || {}),
      },
    };
    if (this.faceMaterial) {
      const mats = this.getOrBuildMaterialTextures(this.activeMaterialConfig);
      this.faceMaterial.uniforms.uAlbedoAlphaTex.value = mats.albedoTex;
      this.faceMaterial.uniforms.uRegionDensityTex.value = mats.regionTex;
      this.faceMaterial.uniforms.uNormalMapTex.value = mats.normalTex;
      this.faceMaterial.uniforms.uDensity.value = this.activeMaterialConfig.density;
      this.faceMaterial.uniforms.uLightingAdaptation.value =
        this.activeMaterialConfig.skinLightingAdaptation;
      this.faceMaterial.uniforms.uNormalStrength.value =
        this.activeMaterialConfig.normalMapStrength;
    }
  }

  getPixelExclusionAudit(): FacialHairPixelExclusionAudit | null {
    return this.activePixelAudit;
  }

  getEstimatedTextureGpuMb(): number {
    // Active facial hair textures + camera texture + exclusion texture
    const camMb = (this.width * this.height * 4) / (1024 * 1024);
    const exclMb = (512 * 512 * 4) / (1024 * 1024);
    return Number((this.activeTextureGpuMb + camMb + exclMb).toFixed(2));
  }

  resize(width: number, height: number): void {
    const w = Math.max(64, Math.round(width));
    const h = Math.max(64, Math.round(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer?.setSize(w, h, false);
  }

  private pollGpuTimerQueries(): void {
    if (!this.gl2 || !this.timerQueryExt || this.pendingGpuQueries.length === 0) return;
    const gl = this.gl2;
    const disjoint = gl.getParameter(this.timerQueryExt.GPU_DISJOINT_EXT);
    while (this.pendingGpuQueries.length > 0) {
      const q = this.pendingGpuQueries[0];
      const available = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
      if (!available) break;
      this.pendingGpuQueries.shift();
      if (!disjoint) {
        const ns = Number(gl.getQueryParameter(q, gl.QUERY_RESULT));
        if (Number.isFinite(ns) && ns > 0) {
          this.lastGpuCompletionMs = Number((ns / 1e6).toFixed(3));
        }
      }
      gl.deleteQuery(q);
    }
  }

  renderFrame(input: {
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
    sourceWidth: number;
    sourceHeight: number;
    /** Either a reusable Float32Array(468*3) from LandmarkTemporalTracker or NormalizedLandmark[] */
    landmarksFlat?: Float32Array | null;
    landmarksArray?: NormalizedLandmark[] | null;
    params: FacialHairRenderParams;
  }): {
    renderSubmitMs: number;
    gpuCompletionMs: number | null;
    transformConsistencyRmsPx: number;
    cover: CoverRect;
  } {
    const cover = computeCoverRect(input.sourceWidth, input.sourceHeight, this.width, this.height);
    if (!this.renderer || !this.scene || !this.camera || !this.bgMaterial || !this.faceMaterial || !this.faceGeometry || !this.faceMesh) {
      return { renderSubmitMs: 0, gpuCompletionMs: null, transformConsistencyRmsPx: 0, cover };
    }

    this.pollGpuTimerQueries();
    const t0 = performance.now();

    // Video requires VideoTexture: generic textures allocate immutable storage
    // using image.width/height (zero for an unsized HTMLVideoElement).
    // Recreate only when source identity or intrinsic dimensions change.
    if (this.cameraSource !== input.source ||
        this.cameraSourceWidth !== input.sourceWidth ||
        this.cameraSourceHeight !== input.sourceHeight) {
      const next = input.source instanceof HTMLVideoElement
        ? new THREE.VideoTexture(input.source)
        : new THREE.Texture(input.source);
      next.colorSpace = THREE.NoColorSpace; // raw sRGB pass-through shader
      next.minFilter = THREE.LinearFilter;
      next.magFilter = THREE.LinearFilter;
      next.generateMipmaps = false;
      next.needsUpdate = true;
      const previous = this.cameraTexture;
      this.cameraTexture = next;
      this.cameraSource = input.source;
      this.cameraSourceWidth = input.sourceWidth;
      this.cameraSourceHeight = input.sourceHeight;
      this.bgMaterial.uniforms.uCameraTex.value = next;
      this.faceMaterial.uniforms.uCameraTex.value = next;
      previous?.dispose();
    } else if (this.cameraTexture && !(this.cameraTexture instanceof THREE.VideoTexture)) {
      // Canvas fixtures may change pixels without changing object identity.
      this.cameraTexture.needsUpdate = true;
    }

    const mirFloat = input.params.mirrored ? 1.0 : 0.0;
    this.bgMaterial.uniforms.uCoverScale.value.set(cover.uvScaleX, cover.uvScaleY);
    this.bgMaterial.uniforms.uCoverOffset.value.set(cover.uvOffsetX, cover.uvOffsetY);
    this.bgMaterial.uniforms.uMirrored.value = mirFloat;
    const recolor = input.params.viewMode !== 'no_filter' ? input.params.hairRecolor : undefined;
    if (recolor) {
      if (!this.hairMaskTexture || this.hairMaskTexture.image !== recolor.mask) {
        this.hairMaskTexture?.dispose();
        this.hairMaskTexture = new THREE.CanvasTexture(recolor.mask);
        this.hairMaskTexture.colorSpace = THREE.NoColorSpace;
        this.hairMaskTexture.generateMipmaps = false;
        this.hairMaskTexture.minFilter = THREE.LinearFilter;
        this.hairMaskStamp = -1;
      }
      if (this.hairMaskStamp !== recolor.capturedAtMs) {
        this.hairMaskTexture.needsUpdate = true;
        this.hairMaskStamp = recolor.capturedAtMs;
      }
      this.bgMaterial.uniforms.uHairMask.value = this.hairMaskTexture;
      this.bgMaterial.uniforms.uHairColor.value.set(...recolor.rgb);
    } else { this.bgMaterial.uniforms.uHairMask.value = this.cameraTexture; }
    this.bgMaterial.uniforms.uHairStrength.value = recolor?.strength ?? 0;
    this.bgMaterial.uniforms.uHairCompare.value = input.params.compareSplit ?? -1;

    const effectDisabled =
      this.activePresetId === 'none' || input.params.viewMode === 'no_filter';

    let consistencyRmsPx = 0;
    const hasFlat = Boolean(input.landmarksFlat && input.landmarksFlat.length >= CANONICAL_FACE_VERTEX_COUNT * 3);
    const hasArr = Boolean(input.landmarksArray && input.landmarksArray.length >= CANONICAL_FACE_VERTEX_COUNT);

    if (!effectDisabled && (hasFlat || hasArr)) {
      const posAttr = this.faceGeometry.getAttribute('position') as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;

      if (hasFlat && input.landmarksFlat) {
        const flat = input.landmarksFlat;
        for (let i = 0; i < CANONICAL_FACE_VERTEX_COUNT; i++) {
          const mapped = landmarkToClipSpace(
            flat[i * 3],
            flat[i * 3 + 1],
            flat[i * 3 + 2],
            cover,
            this.width,
            this.height,
            input.params.mirrored
          );
          posArr[i * 3] = mapped.x;
          posArr[i * 3 + 1] = mapped.y;
          posArr[i * 3 + 2] = mapped.z;
        }
      } else if (hasArr && input.landmarksArray) {
        const arr = input.landmarksArray;
        for (let i = 0; i < CANONICAL_FACE_VERTEX_COUNT; i++) {
          const lm = arr[i];
          const mapped = landmarkToClipSpace(
            lm.x,
            lm.y,
            lm.z,
            cover,
            this.width,
            this.height,
            input.params.mirrored
          );
          posArr[i * 3] = mapped.x;
          posArr[i * 3 + 1] = mapped.y;
          posArr[i * 3 + 2] = mapped.z;
        }
        consistencyRmsPx = computeVertexAlignmentRmsPx(
          arr,
          posArr,
          cover,
          this.width,
          this.height,
          input.params.mirrored
        );
      }

      posAttr.needsUpdate = true;
      this.faceGeometry.computeVertexNormals();

      this.faceMaterial.uniforms.uCoverScale.value.set(cover.uvScaleX, cover.uvScaleY);
      this.faceMaterial.uniforms.uCoverOffset.value.set(cover.uvOffsetX, cover.uvOffsetY);
      this.faceMaterial.uniforms.uMirrored.value = mirFloat;
      this.faceMaterial.side = input.params.mirrored ? THREE.BackSide : THREE.FrontSide;
      this.faceMaterial.uniforms.uDensity.value =
        input.params.densityOverride ?? this.activeMaterialConfig.density;
      this.faceMaterial.uniforms.uLightingAdaptation.value =
        input.params.lightingAdaptationOverride ?? this.activeMaterialConfig.skinLightingAdaptation;
      this.faceMaterial.uniforms.uNormalStrength.value =
        input.params.normalStrengthOverride ?? this.activeMaterialConfig.normalMapStrength;
      this.faceMaterial.uniforms.uCompareSplit.value =
        typeof input.params.compareSplit === 'number' ? input.params.compareSplit : -1.0;

      const tint = input.params.colorTintRgb || [1, 1, 1];
      this.faceMaterial.uniforms.uColorTint.value.set(tint[0], tint[1], tint[2]);

      const modeMap: Record<FacialHairViewMode, number> = {
        composite: 0,
        no_filter: 0,
        mesh_overlay: 1,
        region_overlay: 2,
        mouth_exclusion: 3,
        normals: 4,
      };
      this.faceMaterial.uniforms.uViewMode.value = modeMap[input.params.viewMode];
      this.faceMesh.visible = true;

      const showWire = input.params.viewMode === 'mesh_overlay';
      if (this.wireframeLines) {
        this.wireframeLines.visible = showWire;
        if (showWire) {
          this.wireframeLines.geometry.dispose();
          this.wireframeLines.geometry = new THREE.WireframeGeometry(this.faceGeometry);
        }
      }
    } else {
      this.faceMesh.visible = false;
      if (this.wireframeLines) this.wireframeLines.visible = false;
    }

    // Wrap WebGL draw submission in non-blocking EXT_disjoint_timer_query_webgl2 when available
    let activeQuery: WebGLQuery | null = null;
    if (this.gl2 && this.timerQueryExt && this.pendingGpuQueries.length < 4) {
      activeQuery = this.gl2.createQuery();
      if (activeQuery) {
        this.gl2.beginQuery(this.timerQueryExt.TIME_ELAPSED_EXT, activeQuery);
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (activeQuery && this.gl2 && this.timerQueryExt) {
      this.gl2.endQuery(this.timerQueryExt.TIME_ELAPSED_EXT);
      this.pendingGpuQueries.push(activeQuery);
    }

    const renderSubmitMs = Number((performance.now() - t0).toFixed(3));
    return {
      renderSubmitMs,
      gpuCompletionMs: this.lastGpuCompletionMs,
      transformConsistencyRmsPx: Number(consistencyRmsPx.toFixed(3)),
      cover,
    };
  }

  /**
   * Section 6 (G2): Independent No-Filter Compositing Identity Audit.
   * Renders the exact source frame with `no_filter` and with `composite` beard active,
   * reads back real WebGL canvas RGBA pixels, and compares pixel-by-pixel against
   * a reference 2D canvas draw of the source frame (same cover crop & mirror).
   */
  runCompositingIdentityAudit(input: {
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    landmarks: NormalizedLandmark[] | null;
    mirrored: boolean;
  }): CompositingIdentityAuditResult {
    if (!this.renderer) {
      return {
        passed: false,
        meanAbsRgbDiff: 255,
        maxChannelDiff: 255,
        minAlpha: 0,
        unmodifiedSkinDiffWithBeard: 255,
        lipRegionDiffWithBeard: 255,
        samplePixelCount: 0,
        notes: 'Renderer not initialized.',
      };
    }

    const w = this.width;
    const h = this.height;
    const cover = computeCoverRect(input.sourceWidth, input.sourceHeight, w, h);

    // 1. Reference direct 2D canvas draw (ground-truth camera pixels)
    const refCanvas = document.createElement('canvas');
    refCanvas.width = w;
    refCanvas.height = h;
    const refCtx = refCanvas.getContext('2d', { willReadFrequently: true });
    if (!refCtx) {
      return {
        passed: false,
        meanAbsRgbDiff: 255,
        maxChannelDiff: 255,
        minAlpha: 0,
        unmodifiedSkinDiffWithBeard: 255,
        lipRegionDiffWithBeard: 255,
        samplePixelCount: 0,
        notes: 'Unable to acquire 2D reference context.',
      };
    }
    refCtx.save();
    if (input.mirrored) {
      refCtx.translate(w, 0);
      refCtx.scale(-1, 1);
    }
    refCtx.drawImage(input.source, cover.offsetX, cover.offsetY, cover.drawW, cover.drawH);
    refCtx.restore();
    const refRgba = refCtx.getImageData(0, 0, w, h).data;

    // 2. Render WebGL with `no_filter` pass-through & read back RGBA pixels
    this.renderFrame({
      source: input.source,
      sourceWidth: input.sourceWidth,
      sourceHeight: input.sourceHeight,
      landmarksArray: input.landmarks,
      params: { mirrored: input.mirrored, viewMode: 'no_filter' },
    });

    const readCanvas = document.createElement('canvas');
    readCanvas.width = w;
    readCanvas.height = h;
    const readCtx = readCanvas.getContext('2d', { willReadFrequently: true })!;
    readCtx.drawImage(this.renderer.domElement, 0, 0, w, h);
    const noFilterRgba = readCtx.getImageData(0, 0, w, h).data;

    const fullDelta = computeRgbaImageDelta(refRgba, noFilterRgba);

    // 3. Render WebGL with active beard (`composite`) & verify unmodified forehead/background & lip pixels
    let unmodifiedSkinDiff = 0;
    let lipDiff = 0;
    if (input.landmarks && input.landmarks.length >= CANONICAL_FACE_VERTEX_COUNT) {
      this.renderFrame({
        source: input.source,
        sourceWidth: input.sourceWidth,
        sourceHeight: input.sourceHeight,
        landmarksArray: input.landmarks,
        params: { mirrored: input.mirrored, viewMode: 'composite' },
      });
      readCtx.drawImage(this.renderer.domElement, 0, 0, w, h);
      const withBeardRgba = readCtx.getImageData(0, 0, w, h).data;

      // Forehead landmark 10 sample box (must remain 0.000 diff!)
      const fh = landmarkToClipSpace(
        input.landmarks[10].x,
        input.landmarks[10].y,
        input.landmarks[10].z,
        cover,
        w,
        h,
        input.mirrored
      );
      const fhX = Math.round(fh.px);
      const fhY = Math.round(fh.py);
      const skinRes = computeRgbaImageDelta(noFilterRgba, withBeardRgba, (pIdx) => {
        const px = pIdx % w;
        const py = Math.floor(pIdx / w);
        return Math.abs(px - fhX) <= 18 && Math.abs(py - fhY) <= 14;
      });
      unmodifiedSkinDiff = skinRes.meanAbsRgbDiff;

      // Center of inner lip mouth landmarks (13 upper inner, 14 lower inner, 78/308 corners)
      const lipPts = [61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91].map((idx) => {
        const lm = input.landmarks![idx];
        const m = landmarkToClipSpace(lm.x, lm.y, lm.z, cover, w, h, input.mirrored);
        return { x: m.px, y: m.py };
      });
      // Shrink slightly inward (0.82) to test pure interior vermilion/teeth pixels
      const lcx = lipPts.reduce((s, p) => s + p.x, 0) / lipPts.length;
      const lcy = lipPts.reduce((s, p) => s + p.y, 0) / lipPts.length;
      const innerLipPoly = lipPts.map((p) => ({
        x: lcx + (p.x - lcx) * 0.82,
        y: lcy + (p.y - lcy) * 0.82,
      }));
      const minX = Math.max(0, Math.floor(Math.min(...innerLipPoly.map((p) => p.x))));
      const maxX = Math.min(w - 1, Math.ceil(Math.max(...innerLipPoly.map((p) => p.x))));
      const minY = Math.max(0, Math.floor(Math.min(...innerLipPoly.map((p) => p.y))));
      const maxY = Math.min(h - 1, Math.ceil(Math.max(...innerLipPoly.map((p) => p.y))));

      const lipRes = computeRgbaImageDelta(noFilterRgba, withBeardRgba, (pIdx) => {
        const px = pIdx % w;
        const py = Math.floor(pIdx / w);
        if (px < minX || px > maxX || py < minY || py > maxY) return false;
        return pointInUvPolygon(px, py, innerLipPoly);
      });
      lipDiff = lipRes.meanAbsRgbDiff;
    }

    // Tolerance: <= 1.5/255 mean RGB diff allows bilinear resampling rounding; 0.0 diff on unmodified skin & lips!
    const passed =
      fullDelta.meanAbsRgbDiff <= 1.5 &&
      fullDelta.minAlpha === 255 &&
      unmodifiedSkinDiff <= 0.05 &&
      lipDiff <= 0.1;

    return {
      passed,
      meanAbsRgbDiff: fullDelta.meanAbsRgbDiff,
      maxChannelDiff: fullDelta.maxChannelDiff,
      minAlpha: fullDelta.minAlpha,
      unmodifiedSkinDiffWithBeard: unmodifiedSkinDiff,
      lipRegionDiffWithBeard: lipDiff,
      samplePixelCount: fullDelta.pixelCount,
      notes: passed
        ? 'No-filter WebGL2 pass-through matches raw camera frame (zero gamma shift, zero alpha leakage, zero unmodified-skin or lip bleed).'
        : 'Detected RGB/gamma or mask discrepancy outside tolerances.',
    };
  }

  /**
   * P1 — Screen-Space Facial Hair Audit.
   * Reads back the ACTUAL rendered WebGL screen-space RGBA buffers (`no_filter` vs `composite`)
   * and audits EVERY pixel inside the projected outer-lip polygon, inner-mouth polygon,
   * forehead skin region, and active chin/jaw beard zone (including strand luminance std-dev).
   */
  auditScreenSpaceFacialHair(input: {
    scenarioId: string;
    scenarioLabel: string;
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    landmarks: NormalizedLandmark[] | null;
    mirrored: boolean;
    rollDeg?: number;
  }): ScreenSpaceFacialHairAuditResult {
    const w = this.width;
    const h = this.height;
    if (
      !this.renderer ||
      !input.landmarks ||
      input.landmarks.length < CANONICAL_FACE_VERTEX_COUNT
    ) {
      return {
        scenarioId: input.scenarioId,
        scenarioLabel: input.scenarioLabel,
        mirrored: input.mirrored,
        rollDeg: input.rollDeg ?? 0,
        canvasSize: `${w}×${h}`,
        faceDetected: false,
        lipScreenSpaceAlteredPixels: 0,
        lipScreenSpaceTotalPixels: 0,
        lipScreenSpaceOverlapPct: 0,
        lipMeanRgbDiff: 0,
        mouthInteriorAlteredPixels: 0,
        mouthInteriorTotalPixels: 0,
        mouthInteriorOverlapPct: 0,
        foreheadSkinRgbDiff: 0,
        beardZoneRgbDelta: 0,
        beardStrandTextureStdDev: 0,
        passed: false,
        notes: 'Face landmarks unavailable for screen-space audit.',
      };
    }

    const cover = computeCoverRect(input.sourceWidth, input.sourceHeight, w, h);
    const readCanvas = document.createElement('canvas');
    readCanvas.width = w;
    readCanvas.height = h;
    const readCtx = readCanvas.getContext('2d', { willReadFrequently: true });
    if (!readCtx) {
      return {
        scenarioId: input.scenarioId,
        scenarioLabel: input.scenarioLabel,
        mirrored: input.mirrored,
        rollDeg: input.rollDeg ?? 0,
        canvasSize: `${w}×${h}`,
        faceDetected: true,
        lipScreenSpaceAlteredPixels: 0,
        lipScreenSpaceTotalPixels: 0,
        lipScreenSpaceOverlapPct: 0,
        lipMeanRgbDiff: 0,
        mouthInteriorAlteredPixels: 0,
        mouthInteriorTotalPixels: 0,
        mouthInteriorOverlapPct: 0,
        foreheadSkinRgbDiff: 0,
        beardZoneRgbDelta: 0,
        beardStrandTextureStdDev: 0,
        passed: false,
        notes: 'Unable to acquire 2D readback context.',
      };
    }

    // 1. Render No-Filter screen-space framebuffer
    this.renderFrame({
      source: input.source,
      sourceWidth: input.sourceWidth,
      sourceHeight: input.sourceHeight,
      landmarksArray: input.landmarks,
      params: { mirrored: input.mirrored, viewMode: 'no_filter' },
    });
    readCtx.drawImage(this.renderer.domElement, 0, 0, w, h);
    const noFilterRgba = readCtx.getImageData(0, 0, w, h).data;

    // 2. Render Composite beard screen-space framebuffer
    this.renderFrame({
      source: input.source,
      sourceWidth: input.sourceWidth,
      sourceHeight: input.sourceHeight,
      landmarksArray: input.landmarks,
      params: { mirrored: input.mirrored, viewMode: 'composite' },
    });
    readCtx.drawImage(this.renderer.domElement, 0, 0, w, h);
    const compositeRgba = readCtx.getImageData(0, 0, w, h).data;

    const projectIndices = (indices: readonly number[]) =>
      indices.map((idx) => {
        const lm = input.landmarks![idx];
        const m = landmarkToClipSpace(lm.x, lm.y, lm.z, cover, w, h, input.mirrored);
        return { x: m.px, y: m.py };
      });

    const outerLipPoly = projectIndices(LIP_OUTER_INDICES);
    const innerMouthPoly = projectIndices(LIP_INNER_INDICES);
    const foreheadPt = projectIndices([10])[0];
    const chinPt = projectIndices([199])[0];
    const leftJawPt = projectIndices([172])[0];
    const rightJawPt = projectIndices([397])[0];

    return analyzeScreenSpaceFacialHairBuffers({
      scenarioId: input.scenarioId,
      scenarioLabel: input.scenarioLabel,
      mirrored: input.mirrored,
      rollDeg: input.rollDeg ?? 0,
      width: w,
      height: h,
      noFilterRgba,
      compositeRgba,
      outerLipPoly,
      innerMouthPoly,
      foreheadPt,
      beardSampleCenters: [chinPt, leftJawPt, rightJawPt],
    });
  }

  dispose(): void {
    if (this.gl2) {
      this.pendingGpuQueries.forEach((q) => this.gl2?.deleteQuery(q));
      this.pendingGpuQueries = [];
    }
    this.faceGeometry?.dispose();
    this.faceMaterial?.dispose();
    this.bgMesh?.geometry.dispose();
    this.bgMaterial?.dispose();
    this.wireframeLines?.geometry.dispose();
    if (this.wireframeLines?.material) {
      (this.wireframeLines.material as THREE.Material).dispose();
    }
    this.cameraTexture?.dispose();
    this.cameraTexture = null;
    this.cameraSource = null;
    this.cameraSourceWidth = 0;
    this.cameraSourceHeight = 0;
    this.hairMaskTexture?.dispose();
    this.hairMaskTexture = null;
    this.hairMaskStamp = -1;
    this.exclusionTexture?.dispose();
    this.materialCache.forEach((entry) => {
      entry.albedoTex.dispose();
      entry.regionTex.dispose();
      entry.normalTex.dispose();
    });
    this.materialCache.clear();
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.gl2 = null;
  }
}

/**
 * Pure P1 screen-space pixel analyzer comparing `no_filter` vs `composite` RGBA buffers
 * across projected outer-lip polygon, inner-mouth polygon, forehead skin, and chin/jaw beard zone.
 */
export function analyzeScreenSpaceFacialHairBuffers(params: {
  scenarioId: string;
  scenarioLabel: string;
  mirrored: boolean;
  rollDeg: number;
  width: number;
  height: number;
  noFilterRgba: Uint8ClampedArray | Uint8Array;
  compositeRgba: Uint8ClampedArray | Uint8Array;
  outerLipPoly: ReadonlyArray<{ x: number; y: number }>;
  innerMouthPoly: ReadonlyArray<{ x: number; y: number }>;
  foreheadPt: { x: number; y: number };
  beardSampleCenters: ReadonlyArray<{ x: number; y: number }>;
  rgbAlterThreshold?: number;
}): ScreenSpaceFacialHairAuditResult {
  const {
    scenarioId,
    scenarioLabel,
    mirrored,
    rollDeg,
    width: w,
    height: h,
    noFilterRgba,
    compositeRgba,
    outerLipPoly,
    innerMouthPoly,
    foreheadPt,
    beardSampleCenters,
    rgbAlterThreshold = 4,
  } = params;

  const scanPoly = (poly: ReadonlyArray<{ x: number; y: number }>) => {
    if (poly.length < 3) return { total: 0, altered: 0, meanDiff: 0 };
    const minX = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.x))));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(...poly.map((p) => p.x))));
    const minY = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.y))));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(...poly.map((p) => p.y))));
    let total = 0;
    let altered = 0;
    let sumDiff = 0;
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        if (!pointInUvPolygon(px, py, poly)) continue;
        const o = (py * w + px) * 4;
        const dr = Math.abs(compositeRgba[o] - noFilterRgba[o]);
        const dg = Math.abs(compositeRgba[o + 1] - noFilterRgba[o + 1]);
        const db = Math.abs(compositeRgba[o + 2] - noFilterRgba[o + 2]);
        const avgD = (dr + dg + db) / 3;
        total++;
        sumDiff += avgD;
        if (Math.max(dr, dg, db) > rgbAlterThreshold) {
          altered++;
        }
      }
    }
    return {
      total,
      altered,
      meanDiff: total > 0 ? Number((sumDiff / total).toFixed(3)) : 0,
    };
  };

  // Shrink outer lip polygon by 6% only to avoid 1-px raster boundary AA ambiguity while still auditing 94% of vermilion
  const shrinkPoly = (poly: ReadonlyArray<{ x: number; y: number }>, factor: number) => {
    const cx = poly.reduce((s, p) => s + p.x, 0) / Math.max(1, poly.length);
    const cy = poly.reduce((s, p) => s + p.y, 0) / Math.max(1, poly.length);
    return poly.map((p) => ({ x: cx + (p.x - cx) * factor, y: cy + (p.y - cy) * factor }));
  };

  const lipScan = scanPoly(shrinkPoly(outerLipPoly, 0.94));
  const mouthScan = scanPoly(innerMouthPoly);

  // Unmodified forehead skin box
  const fhRes = computeRgbaImageDelta(noFilterRgba, compositeRgba, (pIdx) => {
    const px = pIdx % w;
    const py = Math.floor(pIdx / w);
    return Math.abs(px - foreheadPt.x) <= 16 && Math.abs(py - foreheadPt.y) <= 12;
  });

  // Active beard zone RGB delta + luminance standard deviation (proves visible textured strands!)
  let beardDeltaSum = 0;
  let beardPixCount = 0;
  const beardLumas: number[] = [];
  for (const center of beardSampleCenters) {
    const cx = Math.round(center.x);
    const cy = Math.round(center.y);
    for (let dy = -12; dy <= 12; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= h) continue;
      for (let dx = -12; dx <= 12; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= w) continue;
        const o = (py * w + px) * 4;
        const dr = Math.abs(compositeRgba[o] - noFilterRgba[o]);
        const dg = Math.abs(compositeRgba[o + 1] - noFilterRgba[o + 1]);
        const db = Math.abs(compositeRgba[o + 2] - noFilterRgba[o + 2]);
        beardDeltaSum += (dr + dg + db) / 3;
        const luma = 0.2126 * compositeRgba[o] + 0.7152 * compositeRgba[o + 1] + 0.0722 * compositeRgba[o + 2];
        beardLumas.push(luma);
        beardPixCount++;
      }
    }
  }

  const beardZoneRgbDelta =
    beardPixCount > 0 ? Number((beardDeltaSum / beardPixCount).toFixed(2)) : 0;
  let lumaStdDev = 0;
  if (beardLumas.length > 4) {
    const mean = beardLumas.reduce((s, v) => s + v, 0) / beardLumas.length;
    const variance =
      beardLumas.reduce((s, v) => s + (v - mean) * (v - mean), 0) / beardLumas.length;
    lumaStdDev = Number(Math.sqrt(variance).toFixed(2));
  }

  const lipPct =
    lipScan.total > 0 ? Number(((lipScan.altered / lipScan.total) * 100).toFixed(3)) : 0;
  const mouthPct =
    mouthScan.total > 0 ? Number(((mouthScan.altered / mouthScan.total) * 100).toFixed(3)) : 0;

  const passed =
    lipScan.altered === 0 &&
    mouthScan.altered === 0 &&
    fhRes.meanAbsRgbDiff <= 0.1 &&
    beardZoneRgbDelta >= 4.0 &&
    lumaStdDev >= 6.0;

  return {
    scenarioId,
    scenarioLabel,
    mirrored,
    rollDeg,
    canvasSize: `${w}×${h}`,
    faceDetected: true,
    lipScreenSpaceAlteredPixels: lipScan.altered,
    lipScreenSpaceTotalPixels: lipScan.total,
    lipScreenSpaceOverlapPct: lipPct,
    lipMeanRgbDiff: lipScan.meanDiff,
    mouthInteriorAlteredPixels: mouthScan.altered,
    mouthInteriorTotalPixels: mouthScan.total,
    mouthInteriorOverlapPct: mouthPct,
    foreheadSkinRgbDiff: fhRes.meanAbsRgbDiff,
    beardZoneRgbDelta,
    beardStrandTextureStdDev: lumaStdDev,
    passed,
    notes: passed
      ? `Screen-space PASS: 0/${lipScan.total} lip px altered, 0/${mouthScan.total} mouth px altered, forehead Δ ${fhRes.meanAbsRgbDiff}, beard Δ ${beardZoneRgbDelta} (strand σ=${lumaStdDev}).`
      : `Screen-space check flagged: lip=${lipScan.altered}/${lipScan.total}, mouth=${mouthScan.altered}/${mouthScan.total}, forehead Δ=${fhRes.meanAbsRgbDiff}, beard Δ=${beardZoneRgbDelta}.`,
  };
}

