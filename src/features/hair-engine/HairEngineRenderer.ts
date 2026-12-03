import * as THREE from 'three';
import { computeCoverRect, probeWebGLInfo, type CoverRect } from '../ar-benchmark/coordinateMath';
import type { NormalizedLandmark } from '../face-tracking/facePoseMath';
import {
  estimateAdaptiveScalpRig,
  evaluateDeformedWigVertex,
  TRUMP_REFERENCE_HAIRLINE_PROFILE,
  type AdaptiveScalpRig,
  type HairlineCalibrationProfile,
} from './scalpGeometry';
import { buildTrumpHairTextureSet, TRUMP_WIG_LAYERS } from './trumpHairAsset';

export type HairEngineMode =
  | 'off'
  | 'soft_mask'
  | 'recolor'
  | 'wig_trump_ref'
  | 'recolor_and_wig'
  | 'occluder_debug';

export interface HairRecolorConfig {
  /** Target hair color in linear-friendly sRGB [0..1] */
  targetRgb: [number, number, number];
  /** Recolor blend strength [0..1] */
  strength: number;
  /** Specular strand sheen boost [0..0.5] */
  sheenBoost: number;
}

export const HAIR_RECOLOR_PRESETS: Record<string, { label: string; rgb: [number, number, number] }> = {
  'golden-blonde': { label: 'Golden Blonde', rgb: [0.84, 0.68, 0.36] },
  'platinum-silver': { label: 'Platinum Silver', rgb: [0.82, 0.84, 0.88] },
  'auburn-copper': { label: 'Auburn Copper', rgb: [0.66, 0.28, 0.16] },
  'midnight-blue': { label: 'Midnight Indigo', rgb: [0.18, 0.28, 0.56] },
};

const BG_VERT = `
  varying vec2 vQuadUv;
  void main() {
    vQuadUv = uv;
    gl_Position = vec4(position.xy, 0.99, 1.0);
  }
`;

/**
 * Pass 1: Exact sRGB camera pass-through + optional luminance-preserving hair recoloring
 * driven by the temporally stabilized soft confidence mask (zero skin/background tinting).
 */
const BG_HAIR_RECOLOR_FRAG = `
  uniform sampler2D uCameraTex;
  uniform sampler2D uHairMaskTex;
  uniform vec2 uCoverScale;
  uniform vec2 uCoverOffset;
  uniform float uMirrored;
  uniform int uMode; // 0=off/passthrough, 1=soft_mask, 2=recolor
  uniform vec3 uTargetColor;
  uniform float uRecolorStrength;
  uniform float uSheenBoost;

  varying vec2 vQuadUv;

  vec3 srgbToLinear(vec3 c) {
    return pow(max(c, vec3(0.0)), vec3(2.2));
  }
  vec3 linearToSrgb(vec3 c) {
    return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  }

  void main() {
    float qx = mix(vQuadUv.x, 1.0 - vQuadUv.x, uMirrored);
    vec2 camUv = vec2(qx, vQuadUv.y) * uCoverScale + uCoverOffset;
    vec3 srcSrgb = texture2D(uCameraTex, camUv).rgb;

    if (uMode == 0) {
      gl_FragColor = vec4(srcSrgb, 1.0);
      return;
    }

    // MediaPipe mask matches un-flipped source coordinates (flipY true in Three.js aligns v)
    vec4 maskSample = texture2D(uHairMaskTex, camUv);
    float hairAlpha = maskSample.r;
    float skinGuard = maskSample.g;

    if (uMode == 1) {
      // Soft mask visualization: cyan = soft hair alpha, rose = protected face-skin
      vec3 vis = mix(srcSrgb, vec3(0.14, 0.78, 0.96), hairAlpha * 0.68);
      vis = mix(vis, vec3(0.95, 0.32, 0.52), skinGuard * 0.25);
      gl_FragColor = vec4(vis, 1.0);
      return;
    }

    if (hairAlpha < 0.01 || uRecolorStrength < 0.01) {
      gl_FragColor = vec4(srcSrgb, 1.0);
      return;
    }

    // Perceptual luminance-preserving hair recoloring:
    // Preserves natural high-frequency strand shading, shadows, and highlights
    // while lifting shadowed dark hair gently so blonde/copper pigments read cleanly.
    vec3 srcLin = srgbToLinear(srcSrgb);
    float srcLuma = dot(srcLin, vec3(0.2126, 0.7152, 0.0722));
    float liftedLuma = pow(clamp(srcLuma + 0.015, 0.005, 1.0), 0.62);
    vec3 targetLin = srgbToLinear(uTargetColor);
    float targetLuma = max(0.08, dot(targetLin, vec3(0.2126, 0.7152, 0.0722)));
    vec3 targetChroma = targetLin / targetLuma;

    // Combine original strand luminance modulation with target pigment
    vec3 recoloredLin = targetChroma * mix(srcLuma, liftedLuma * targetLuma * 1.38, 0.76);
    // Preserve high-frequency specular glints along real strands
    float specHighlight = smoothstep(0.28, 0.85, srcLuma) * uSheenBoost;
    recoloredLin += mix(vec3(1.0), targetChroma, 0.45) * specHighlight;

    float effBlend = clamp(hairAlpha * uRecolorStrength * (1.0 - skinGuard * 0.85), 0.0, 0.94);
    vec3 outLin = mix(srcLin, recoloredLin, effBlend);
    gl_FragColor = vec4(linearToSrgb(clamp(outLin, 0.0, 1.0)), 1.0);
  }
`;

const WIG_VERT = `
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

/**
 * Pass 3: Anisotropic strand-lit hair card shader with live camera ambient exposure/white-balance matching.
 */
const WIG_FRAG = `
  uniform sampler2D uHairTex;
  uniform sampler2D uNormalShiftTex;
  uniform sampler2D uCameraTex;
  uniform vec2 uCoverScale;
  uniform vec2 uCoverOffset;
  uniform float uMirrored;
  uniform float uOpacity;
  uniform float uLightAdapt;
  uniform float uLayerShade;
  uniform vec3 uColorTint;

  varying vec2 vUv;
  varying vec2 vScreenUv;
  varying vec3 vNormalView;

  vec3 srgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
  vec3 linearToSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

  void main() {
    vec4 tex = texture2D(uHairTex, vUv);
    float alpha = clamp(tex.a * uOpacity, 0.0, 0.96);
    if (alpha < 0.02) discard;

    // Sample local ambient camera lighting from upper-forehead/face region
    float qx = mix(clamp(vScreenUv.x, 0.05, 0.95), 1.0 - clamp(vScreenUv.x, 0.05, 0.95), uMirrored);
    vec2 camUv = vec2(qx, clamp(vScreenUv.y - 0.14, 0.05, 0.95)) * uCoverScale + uCoverOffset;
    vec3 envSrgb = texture2D(uCameraTex, camUv).rgb;
    vec3 envLin = srgbToLinear(envSrgb);
    float envLuma = dot(envLin, vec3(0.2126, 0.7152, 0.0722));
    float illumScale = clamp(envLuma / 0.24, 0.42, 1.42);
    vec3 envChroma = envLin / max(0.04, envLuma);
    vec3 ambientMod = mix(vec3(1.0), mix(vec3(1.0), envChroma, 0.42) * illumScale, uLightAdapt);

    // Kajiya-Kay-inspired anisotropic strand sheen + 3D dome curvature shading
    vec4 ns = texture2D(uNormalShiftTex, vUv);
    vec3 microN = ns.rgb * 2.0 - 1.0;
    vec3 N = normalize(vNormalView * 0.72 + microN * 0.28);
    vec3 keyDir = normalize(vec3(0.26, 0.58, 0.77));
    float diff = mix(0.62, 1.08, clamp(dot(N, keyDir) * 0.5 + 0.5, 0.0, 1.0));
    // Shifted hair band specular highlight across crown curve
    float bandPos = abs(vUv.y - (0.58 + (ns.a - 0.5) * 0.12));
    float anisoSpec = exp(-bandPos * bandPos * 28.0) * 0.16 * illumScale * uLayerShade;

    vec3 hairLin = srgbToLinear(tex.rgb * uColorTint);
    vec3 litLin = hairLin * ambientMod * diff * uLayerShade + vec3(1.0, 0.94, 0.84) * anisoSpec;
    gl_FragColor = vec4(linearToSrgb(clamp(litLin, 0.0, 1.0)), alpha);
  }
`;

interface WigLayerMeshEntry {
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
  cols: number;
  rows: number;
}

/**
 * Modular WebGL2/Three.js Hair Engine Foundation Renderer (P3).
 * Completely decoupled from FacialHairRenderer so beard rendering stays zero-regression.
 */
export class HairEngineRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private bgMaterial: THREE.ShaderMaterial | null = null;
  private bgMesh: THREE.Mesh | null = null;
  private cameraTex: THREE.Texture | null = null;
  private hairMaskTex: THREE.Texture | null = null;
  private occluderMesh: THREE.Mesh | null = null;
  private occluderDepthMat: THREE.MeshBasicMaterial | null = null;
  private occluderDebugMat: THREE.MeshBasicMaterial | null = null;
  private anchorPointsMesh: THREE.Points | null = null;
  private wigLayers: WigLayerMeshEntry[] = [];
  private wigTextures: THREE.CanvasTexture[] = [];
  private normalShiftTex: THREE.CanvasTexture | null = null;

  private width = 540;
  private height = 540;
  private isSoftwareGl = false;
  private estimatedGpuMb = 0;

  initialize(canvas: HTMLCanvasElement, width: number, height: number): {
    supported: boolean;
    webglRenderer: string;
    isSoftwareWebGL: boolean;
  } {
    this.width = Math.max(64, width);
    this.height = Math.max(64, height);

    const probe = probeWebGLInfo();
    this.isSoftwareGl = probe.isSoftwareGl;
    if (!probe.supported) {
      return { supported: false, webglRenderer: probe.renderer, isSoftwareWebGL: true };
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      alpha: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.setClearColor(0x000000, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -3, 3);
    this.camera.position.set(0, 0, 1.5);

    const placeholder = document.createElement('canvas');
    placeholder.width = 2;
    placeholder.height = 2;

    this.cameraTex = new THREE.CanvasTexture(placeholder);
    this.cameraTex.colorSpace = THREE.NoColorSpace;
    this.cameraTex.minFilter = THREE.LinearFilter;
    this.cameraTex.magFilter = THREE.LinearFilter;
    this.cameraTex.generateMipmaps = false;

    const emptyMask = document.createElement('canvas');
    emptyMask.width = 2;
    emptyMask.height = 2;
    this.hairMaskTex = new THREE.CanvasTexture(emptyMask);
    this.hairMaskTex.colorSpace = THREE.NoColorSpace;
    this.hairMaskTex.minFilter = THREE.LinearFilter;
    this.hairMaskTex.magFilter = THREE.LinearFilter;
    this.hairMaskTex.generateMipmaps = false;

    // Pass 1: Camera + Soft-Mask Luminance-Preserving Hair Recoloring Quad
    this.bgMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uCameraTex: { value: this.cameraTex },
        uHairMaskTex: { value: this.hairMaskTex },
        uCoverScale: { value: new THREE.Vector2(1, 1) },
        uCoverOffset: { value: new THREE.Vector2(0, 0) },
        uMirrored: { value: 0.0 },
        uMode: { value: 0 },
        uTargetColor: { value: new THREE.Vector3(0.84, 0.68, 0.36) },
        uRecolorStrength: { value: 0.72 },
        uSheenBoost: { value: 0.14 },
      },
      vertexShader: BG_VERT,
      fragmentShader: BG_HAIR_RECOLOR_FRAG,
      transparent: false,
      blending: THREE.NoBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMaterial);
    this.bgMesh.renderOrder = 0;
    this.bgMesh.frustumCulled = false;
    this.scene.add(this.bgMesh);

    // Pass 2: Adaptive 3D Skull Occluder Ellipsoid (depth-only in normal mode; wireframe in debug mode)
    const occGeo = new THREE.SphereGeometry(1, 24, 18);
    this.occluderDepthMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
    });
    this.occluderDebugMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
      depthTest: false,
    });
    this.occluderMesh = new THREE.Mesh(occGeo, this.occluderDepthMat);
    this.occluderMesh.renderOrder = 5;
    this.occluderMesh.visible = false;
    this.occluderMesh.frustumCulled = false;
    this.scene.add(this.occluderMesh);

    // 6-Anchor Debug Points
    const anchorGeo = new THREE.BufferGeometry();
    anchorGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3));
    const anchorMat = new THREE.PointsMaterial({
      color: 0xfacc15,
      size: 11,
      sizeAttenuation: false,
      depthTest: false,
    });
    this.anchorPointsMesh = new THREE.Points(anchorGeo, anchorMat);
    this.anchorPointsMesh.renderOrder = 30;
    this.anchorPointsMesh.visible = false;
    this.anchorPointsMesh.frustumCulled = false;
    this.scene.add(this.anchorPointsMesh);

    // Pass 3: 4-Layer Deformable Trump Reference Hair-Card Shells
    const builtAssets = buildTrumpHairTextureSet(512);
    this.estimatedGpuMb = builtAssets.estimatedGpuMb;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.normalShiftTex = new THREE.CanvasTexture(builtAssets.normalShiftCanvas);
    this.normalShiftTex.colorSpace = THREE.NoColorSpace;
    this.normalShiftTex.flipY = true;
    this.normalShiftTex.needsUpdate = true;

    const cols = 18;
    const rows = 10;
    const layerShades = [0.76, 0.9, 1.0, 1.08];

    builtAssets.layerAlphas.forEach((layerCanvas, idx) => {
      const tex = new THREE.CanvasTexture(layerCanvas);
      tex.colorSpace = THREE.NoColorSpace;
      tex.flipY = true;
      tex.anisotropy = maxAniso;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      this.wigTextures.push(tex);

      const geo = new THREE.BufferGeometry();
      const vCount = (cols + 1) * (rows + 1);
      const positions = new Float32Array(vCount * 3);
      const normals = new Float32Array(vCount * 3);
      const uvs = new Float32Array(vCount * 2);
      const indices: number[] = [];

      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        for (let c = 0; c <= cols; c++) {
          const u = c / cols;
          const vi = r * (cols + 1) + c;
          uvs[vi * 2] = u;
          uvs[vi * 2 + 1] = v;
          normals[vi * 3 + 2] = 1;
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const a = r * (cols + 1) + c;
          const b = a + 1;
          const d = (r + 1) * (cols + 1) + c;
          const e = d + 1;
          indices.push(a, b, d, b, e, d);
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uHairTex: { value: tex },
          uNormalShiftTex: { value: this.normalShiftTex },
          uCameraTex: { value: this.cameraTex },
          uCoverScale: { value: new THREE.Vector2(1, 1) },
          uCoverOffset: { value: new THREE.Vector2(0, 0) },
          uMirrored: { value: 0.0 },
          uOpacity: { value: 0.95 },
          uLightAdapt: { value: 0.78 },
          uLayerShade: { value: layerShades[idx] ?? 1.0 },
          uColorTint: { value: new THREE.Vector3(1, 1, 1) },
        },
        vertexShader: WIG_VERT,
        fragmentShader: WIG_FRAG,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 10 + idx;
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene!.add(mesh);

      this.wigLayers.push({ geometry: geo, material: mat, mesh, cols, rows });
    });

    return { supported: true, webglRenderer: probe.renderer, isSoftwareWebGL: probe.isSoftwareGl };
  }

  resize(width: number, height: number): void {
    const w = Math.max(64, Math.round(width));
    const h = Math.max(64, Math.round(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer?.setSize(w, h, false);
  }

  getEstimatedGpuMb(): number {
    return this.estimatedGpuMb;
  }

  renderFrame(input: {
    source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;
    sourceWidth: number;
    sourceHeight: number;
    hairMaskCanvas: HTMLCanvasElement | null;
    landmarks: NormalizedLandmark[] | Float32Array | null;
    mirrored: boolean;
    mode: HairEngineMode;
    recolor: HairRecolorConfig;
    hairlineProfile?: HairlineCalibrationProfile;
    wigOpacity?: number;
    lightAdapt?: number;
  }): {
    renderSubmitMs: number;
    rig: AdaptiveScalpRig | null;
    cover: CoverRect;
  } {
    const cover = computeCoverRect(input.sourceWidth, input.sourceHeight, this.width, this.height);
    if (!this.renderer || !this.scene || !this.camera || !this.bgMaterial) {
      return { renderSubmitMs: 0, rig: null, cover };
    }

    const t0 = performance.now();
    const mirFloat = input.mirrored ? 1.0 : 0.0;

    if (this.cameraTex) {
      this.cameraTex.image = input.source;
      this.cameraTex.needsUpdate = true;
    }
    if (this.hairMaskTex && input.hairMaskCanvas) {
      this.hairMaskTex.image = input.hairMaskCanvas;
      this.hairMaskTex.needsUpdate = true;
    }

    // Configure Pass 1 (Camera + Soft Mask / Luminance-Preserving Recolor)
    this.bgMaterial.uniforms.uCoverScale.value.set(cover.uvScaleX, cover.uvScaleY);
    this.bgMaterial.uniforms.uCoverOffset.value.set(cover.uvOffsetX, cover.uvOffsetY);
    this.bgMaterial.uniforms.uMirrored.value = mirFloat;
    const bgMode =
      input.mode === 'soft_mask'
        ? 1
        : input.mode === 'recolor' || input.mode === 'recolor_and_wig'
          ? 2
          : 0;
    this.bgMaterial.uniforms.uMode.value = input.hairMaskCanvas ? bgMode : 0;
    this.bgMaterial.uniforms.uTargetColor.value.set(
      input.recolor.targetRgb[0],
      input.recolor.targetRgb[1],
      input.recolor.targetRgb[2]
    );
    this.bgMaterial.uniforms.uRecolorStrength.value = input.recolor.strength;
    this.bgMaterial.uniforms.uSheenBoost.value = input.recolor.sheenBoost;

    // Configure Pass 2 (Head Occluder) & Pass 3 (Multi-Anchor Deformable Trump Reference Wig)
    const showWig = input.mode === 'wig_trump_ref' || input.mode === 'recolor_and_wig';
    const showDebug = input.mode === 'occluder_debug';

    let rig: AdaptiveScalpRig | null = null;
    const hasLm =
      input.landmarks &&
      (input.landmarks instanceof Float32Array
        ? input.landmarks.length >= 468 * 3
        : input.landmarks.length >= 468);

    if (hasLm && (showWig || showDebug)) {
      const profile = input.hairlineProfile || TRUMP_REFERENCE_HAIRLINE_PROFILE;
      rig = estimateAdaptiveScalpRig({
        landmarks: input.landmarks!,
        cover,
        canvasW: this.width,
        canvasH: this.height,
        mirrored: input.mirrored,
        profile,
      });

      // Position adaptive 3D skull occluder
      if (this.occluderMesh && this.occluderDepthMat && this.occluderDebugMat) {
        const occ = rig.occluderEllipsoid;
        this.occluderMesh.position.set(occ.centerX, occ.centerY, occ.centerZ);
        this.occluderMesh.scale.set(occ.radiusX, occ.radiusY, occ.radiusZ);
        this.occluderMesh.rotation.set(rig.pitchRad * 0.4, rig.yawRad * 0.65, rig.rollRad);
        this.occluderMesh.material = showDebug ? this.occluderDebugMat : this.occluderDepthMat;
        this.occluderMesh.visible = true;
      }

      // Position 6 multi-anchor debug points
      if (this.anchorPointsMesh) {
        this.anchorPointsMesh.visible = showDebug;
        if (showDebug) {
          const pts = [
            rig.anchors.foreheadCenter,
            rig.anchors.crownTop,
            rig.anchors.leftTemple,
            rig.anchors.rightTemple,
            rig.anchors.leftEarTop,
            rig.anchors.rightEarTop,
          ];
          const posAttr = this.anchorPointsMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;
          pts.forEach((p, idx) => {
            arr[idx * 3] = p.x;
            arr[idx * 3 + 1] = p.y;
            arr[idx * 3 + 2] = p.z + 0.2;
          });
          posAttr.needsUpdate = true;
        }
      }

      // Deform each curved scalp wig layer via pose-aware multi-anchor math
      for (let li = 0; li < this.wigLayers.length; li++) {
        const entry = this.wigLayers[li];
        const spec = TRUMP_WIG_LAYERS[li];
        entry.mesh.visible = showWig || showDebug;
        if (entry.mesh.visible) {
          const posAttr = entry.geometry.getAttribute('position') as THREE.BufferAttribute;
          const posArr = posAttr.array as Float32Array;
          for (let r = 0; r <= entry.rows; r++) {
            const v = r / entry.rows;
            for (let c = 0; c <= entry.cols; c++) {
              const u = c / entry.cols;
              const p = evaluateDeformedWigVertex(u, v, rig, profile, spec, input.mirrored);
              const vi = r * (entry.cols + 1) + c;
              posArr[vi * 3] = p.x;
              posArr[vi * 3 + 1] = p.y;
              posArr[vi * 3 + 2] = p.z;
            }
          }
          posAttr.needsUpdate = true;
          entry.geometry.computeVertexNormals();

          entry.material.uniforms.uCoverScale.value.set(cover.uvScaleX, cover.uvScaleY);
          entry.material.uniforms.uCoverOffset.value.set(cover.uvOffsetX, cover.uvOffsetY);
          entry.material.uniforms.uMirrored.value = mirFloat;
          entry.material.uniforms.uOpacity.value = showDebug ? 0.42 : input.wigOpacity ?? 0.94;
          entry.material.uniforms.uLightAdapt.value = input.lightAdapt ?? 0.78;
        }
      }
    } else {
      if (this.occluderMesh) this.occluderMesh.visible = false;
      if (this.anchorPointsMesh) this.anchorPointsMesh.visible = false;
      this.wigLayers.forEach((l) => {
        l.mesh.visible = false;
      });
    }

    this.renderer.render(this.scene, this.camera);
    return {
      renderSubmitMs: Number((performance.now() - t0).toFixed(3)),
      rig,
      cover,
    };
  }

  dispose(): void {
    this.bgMesh?.geometry.dispose();
    this.bgMaterial?.dispose();
    this.occluderMesh?.geometry.dispose();
    this.occluderDepthMat?.dispose();
    this.occluderDebugMat?.dispose();
    this.anchorPointsMesh?.geometry.dispose();
    if (this.anchorPointsMesh?.material) {
      (this.anchorPointsMesh.material as THREE.Material).dispose();
    }
    this.wigLayers.forEach((l) => {
      l.geometry.dispose();
      l.material.dispose();
    });
    this.wigLayers = [];
    this.wigTextures.forEach((t) => t.dispose());
    this.wigTextures = [];
    this.normalShiftTex?.dispose();
    this.cameraTex?.dispose();
    this.hairMaskTex?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}
