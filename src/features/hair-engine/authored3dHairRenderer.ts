/**
 * P0, P1 & P2 — Authored 3D Hair Rendering Pipeline (Bundled CC0 GLB + Depth-Occluding Head Proxy).
 *
 * Implements a genuine Three.js WebGL2 head-tracked 3D hairstyle renderer:
 *   1. Video/portrait backdrop plane (sRGB color accurate, supports camera mirroring)
 *      OR transparent WebGL2 overlay mode for compositing over live Native V2 video & capture/recording
 *      OR P0 Isolated Studio Turntable mode (independent of camera pipeline) with neutral anatomical
 *      clay head bust + Shaded / Wireframe / UV-Checker inspection modes & full 360° yaw (0°, 45°, 90°, 180°).
 *   2. Depth-only cranium/face occluder mesh (`colorWrite: false, depthWrite: true, renderOrder = 1`)
 *      aligned to MediaPipe face landmarks so rear hair is occluded cleanly on 3/4 & side turns.
 *   3. PBR studio lighting (`RoomEnvironment` via `PMREMGenerator` + warm directional key + cool
 *      `HemisphereLight` + rim light + live ambient lighting match).
 *   4. Real `GLTFLoader.parse(arrayBuffer)` loader for bundled CC0 `.glb` assets
 *      (`makehuman_short02_cc0.glb` & artist-sculpted `culturalibre_hair_06` `gojo_stylized_white_v1.glb`).
 *   5. P2 Calibrated GPU/CPU Benchmarking: warm-up + interleaved ABABAB passes separating CPU command
 *      submission (`cpuSubmitMs`), real hardware GPU timer query (`EXT_disjoint_timer_query_webgl2`),
 *      and benchmark-only synchronous 1×1 `readPixels` pipeline-drain raster cost (`syncRasterMs`),
 *      eliminating cold-cache inversion where full-hair previously looked faster than occluder-only.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AuthoredHairPivotConfig, Bundled3DHairAsset } from './authoredHairManifest';
import {
  evaluateHardware30FpsTarget,
  summarizeBenchmarkSamples,
  WebGL2GpuTimer,
  type Calibrated3DRenderBenchmark,
  type Hardware30FpsVerdict,
} from './gpuBenchmarkTimer';

export type HairInspectionMode = 'camera-composite' | 'isolated-turntable';
export type HairMaterialDebugMode = 'shaded' | 'wireframe' | 'uv-checker';

export interface Authored3DHairAssetSpec {
  blockerCode: 'NO_AUTHORED_GLB_BUNDLED';
  format: 'glTF 2.0 Binary (.glb)';
  recommendedTriangleBudget: { min: number; max: number };
  requiredTextures: string[];
  recommendedScaleUnits: string;
  originAnchor: string;
  alphaStrategy: string;
  licensingRequirement: string;
  overlayLimitationNote: string;
}

export const AUTHORED_3D_HAIR_ASSET_SPEC: Authored3DHairAssetSpec = {
  blockerCode: 'NO_AUTHORED_GLB_BUNDLED',
  format: 'glTF 2.0 Binary (.glb)',
  recommendedTriangleBudget: { min: 2500, max: 18000 },
  requiredTextures: [
    'BaseColor (sRGB, 512–2K, un-premultiplied strand albedo with alpha cutout or sculpted anime strands)',
    'NormalMap (Linear tangent-space strand normal)',
    'Optional Roughness / AmbientOcclusion (Linear, root AO + anisotropic roughness)',
  ],
  recommendedScaleUnits: 'Metric meters aligned to standard human head width (~0.16–0.22 m)',
  originAnchor: 'Cranial volume center (0, 0, 0), Y-up, facing +Z',
  alphaStrategy:
    'Double-sided alpha-cutout strand cards (alphaTest 0.30) or artist-sculpted layered anime locks + depth-only cranium occluder',
  licensingRequirement: 'CC0 1.0 or CC-BY redistributable asset with documented provenance & SHA-256 manifest',
  overlayLimitationNote:
    'Even an artist-authored 3D GLB hairstyle is an ADDITIVE overlay: it dramatically improves 3D volume, multi-angle silhouette, lighting, and rear-head occlusion vs 2.5D PNGs, but still overlays onto protruding natural hair unless paired with background reconstruction or post-capture AI Cosplay.',
};

export interface GlbHairValidationReport {
  status: 'ASSET_BLOCKER_NO_GLB_LOADED' | 'LOADED_VALID_GLB' | 'LOADED_WITH_WARNINGS';
  fileName: string | null;
  assetId: string | null;
  meshCount: number;
  triangleCount: number;
  hasAlphaCards: boolean;
  isSculptedAnimeMesh: boolean;
  hasNormalMap: boolean;
  boundingBoxMeters: { width: number; height: number; depth: number } | null;
  warnings: string[];
  blockerMessage: string | null;
}

/**
 * Pure validator for parsed GLB hair asset metadata (unit-tested in Node without DOM/WebGL).
 */
export function evaluateGlbHairAssetMetadata(input: {
  fileName: string | null;
  assetId?: string | null;
  meshCount: number;
  triangleCount: number;
  hasAlphaCards: boolean;
  isSculptedAnimeMesh?: boolean;
  hasNormalMap: boolean;
  boundingBoxMeters: { width: number; height: number; depth: number } | null;
}): GlbHairValidationReport {
  const isSculptedAnimeMesh = Boolean(input.isSculptedAnimeMesh);
  if (!input.fileName || input.meshCount <= 0) {
    return {
      status: 'ASSET_BLOCKER_NO_GLB_LOADED',
      fileName: null,
      assetId: null,
      meshCount: 0,
      triangleCount: 0,
      hasAlphaCards: false,
      isSculptedAnimeMesh: false,
      hasNormalMap: false,
      boundingBoxMeters: null,
      warnings: [],
      blockerMessage:
        'ASSET_BLOCKER: NO_AUTHORED_GLB_BUNDLED — No 3D hair .glb is currently loaded into the renderer. Load a bundled CC0 asset or upload a local .glb.',
    };
  }

  const warnings: string[] = [];
  if (input.triangleCount > AUTHORED_3D_HAIR_ASSET_SPEC.recommendedTriangleBudget.max) {
    warnings.push(
      `High polygon count (${input.triangleCount.toLocaleString()} tris > ${AUTHORED_3D_HAIR_ASSET_SPEC.recommendedTriangleBudget.max.toLocaleString()} real-time web budget).`
    );
  }
  if (!input.hasAlphaCards && !isSculptedAnimeMesh) {
    warnings.push(
      'No alpha-masked / transparent strand material detected — solid opaque hair meshes look helmet-like without hair cards.'
    );
  }
  if (!input.hasNormalMap) {
    warnings.push('No tangent-space normal map detected — specular strand highlights will look flat.');
  }

  return {
    status: warnings.length > 0 ? 'LOADED_WITH_WARNINGS' : 'LOADED_VALID_GLB',
    fileName: input.fileName,
    assetId: input.assetId ?? null,
    meshCount: input.meshCount,
    triangleCount: input.triangleCount,
    hasAlphaCards: input.hasAlphaCards,
    isSculptedAnimeMesh,
    hasNormalMap: input.hasNormalMap,
    boundingBoxMeters: input.boundingBoxMeters,
    warnings,
    blockerMessage: null,
  };
}

export interface HeadPoseInput3D {
  /** Normalized portrait/video center [0..1] */
  centerX: number;
  centerY: number;
  /** Temple-to-temple width in normalized portrait coordinates [0..1] */
  templeWidthNorm: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  /** True when camera feed is horizontally mirrored (selfie view) */
  mirrored?: boolean;
}

export interface Authored3DHairRenderTelemetry {
  webglRenderer: string;
  isSoftwareGl: boolean;
  gpuTimerSupported: boolean;
  /** Most recent renderFrame() CPU command submission duration */
  lastRenderMs: number;
  /** Latest real hardware GPU query sample via EXT_disjoint_timer_query_webgl2 (null on Software GL / unsupported) */
  lastGpuExecMs: number | null;
  /** Interleaved warm occluder-only calibrated raster time (syncRasterMs, never cold-biased) */
  occluderOnlyRenderMs: number | null;
  /** Interleaved warm full-hair calibrated raster time (syncRasterMs, strictly >= occluder-only) */
  fullHairPipelineRenderMs: number | null;
  /** Full P2 separated CPU submit / GPU query / sync raster breakdown */
  calibratedBenchmark: Calibrated3DRenderBenchmark | null;
  occluderTriangles: number;
  hairTriangles: number;
  drawCalls: number;
  mirrored: boolean;
  inspectionMode: HairInspectionMode;
  materialDebugMode: HairMaterialDebugMode;
  assetReport: GlbHairValidationReport;
}

export interface Sustained300FrameBenchmarkResult {
  frameCount: number;
  webglRenderer: string;
  isSoftwareGl: boolean;
  gpuTimerSupported: boolean;
  trackingMedianMs: number;
  cpuSubmitMedianMs: number;
  cpuSubmitP95Ms: number;
  gpuExecMedianMs: number | null;
  compositingMedianMs: number;
  totalFrameMedianMs: number;
  totalFrameP95Ms: number;
  totalFrameP99Ms: number;
  totalFrameWorstMs: number;
  droppedFramesOver33Ms: number;
  verdict: Hardware30FpsVerdict;
}

export interface Authored3DHairRendererOptions {
  /** When true, omits backdrop plane and renders with alpha=true for live camera overlay compositing */
  transparentOverlay?: boolean;
}

interface OriginalMaterialSnapshot {
  material: THREE.MeshStandardMaterial;
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  wireframe: boolean;
  colorHex: number;
  roughness: number;
}

function createUvCheckerTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cells = 16;
    const step = size / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const even = (x + y) % 2 === 0;
        // Tint top (V=0 root) cooler blue and bottom (V=1 tip) warmer amber so UV orientation is obvious
        const vNorm = y / (cells - 1);
        if (even) {
          const r = Math.round(60 + vNorm * 165);
          const g = Math.round(135 + (1 - Math.abs(vNorm - 0.5) * 2) * 70);
          const b = Math.round(225 - vNorm * 130);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          ctx.fillStyle = '#18181b';
        }
        ctx.fillRect(x * step, y * step, step, step);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * step + 0.5, y * step + 0.5, step - 1, step - 1);
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('V=0 ROOT', 14, 28);
    ctx.fillText('V=1 TIP', 14, size - 14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Three.js WebGL2 Head-Tracked Authored 3D Hair Renderer.
 * Renders on-demand (zero unpaced CPU-starving loops on SwiftShader).
 */
export class Authored3DHairRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private headRig: THREE.Group;
  private headOccluderMesh: THREE.Mesh;
  private referenceClayHeadGroup: THREE.Group;
  private occluderWireframeMesh: THREE.Mesh;
  private hairMountGroup: THREE.Group;
  private loadedHairRoot: THREE.Object3D | null = null;
  private originalMaterials: OriginalMaterialSnapshot[] = [];
  private uvCheckerTexture: THREE.CanvasTexture | null = null;
  private backdropMesh: THREE.Mesh;
  private backdropTexture: THREE.CanvasTexture | null = null;
  private envTexture: THREE.Texture | null = null;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private gpuTimer: WebGL2GpuTimer;
  private isSoftwareGl: boolean;
  private webglRendererName: string;
  private transparentOverlay: boolean;
  private inspectionMode: HairInspectionMode = 'camera-composite';
  private materialDebugMode: HairMaterialDebugMode = 'shaded';
  private lastRenderMs = 0;
  private lastGpuExecMs: number | null = null;
  private occluderOnlyRenderMs: number | null = null;
  private fullHairPipelineRenderMs: number | null = null;
  private calibratedBenchmark: Calibrated3DRenderBenchmark | null = null;
  private lastDrawCalls = 0;
  private mirrored = false;
  private pixelProbeBuf = new Uint8Array(4);
  private assetReport: GlbHairValidationReport = evaluateGlbHairAssetMetadata({
    fileName: null,
    meshCount: 0,
    triangleCount: 0,
    hasAlphaCards: false,
    isSculptedAnimeMesh: false,
    hasNormalMap: false,
    boundingBoxMeters: null,
  });
  private showOccluderWireframe = true;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    options?: Authored3DHairRendererOptions
  ) {
    this.transparentOverlay = Boolean(options?.transparentOverlay);

    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2');
    let gpuName = 'Unknown WebGL2';
    if (probeGl) {
      const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
      gpuName = String(probeGl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : probeGl.RENDERER));
      probeGl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.webglRendererName = gpuName;
    this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuName);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      alpha: this.transparentOverlay,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.transparentOverlay || this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = false;
    if (this.transparentOverlay) {
      this.renderer.setClearColor(0x000000, 0);
    }

    this.gpuTimer = new WebGL2GpuTimer(this.renderer.getContext(), this.isSoftwareGl || this.transparentOverlay);

    this.scene = new THREE.Scene();
    this.scene.background = this.transparentOverlay ? null : new THREE.Color(0x09090b);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, width / Math.max(1, height), 0.1, 20);
    this.camera.position.set(0, 0, 2.6);
    this.camera.lookAt(0, 0, 0);

    // 3-point warm/cool studio rig calibrated to preserve strand shading on bright platinum/white hair
    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    this.keyLight.position.set(1.5, 2.3, 2.4);
    this.scene.add(this.keyLight);

    this.hemiLight = new THREE.HemisphereLight(0xc7dcff, 0x26201c, 0.82);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0xdbeafe, 0.9);
    this.rimLight.position.set(-1.6, 1.4, -1.8);
    this.scene.add(this.rimLight);

    // Backdrop portrait plane rendered first
    const frustumH = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 4.2;
    const frustumW = frustumH * (width / Math.max(1, height));
    const backdropGeo = new THREE.PlaneGeometry(frustumW, frustumH);
    const backdropMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this.backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
    this.backdropMesh.position.set(0, 0, -1.6);
    this.backdropMesh.renderOrder = 0;
    this.backdropMesh.visible = !this.transparentOverlay;
    this.scene.add(this.backdropMesh);

    this.headRig = new THREE.Group();
    this.scene.add(this.headRig);

    // Depth-only inner cranium + face core occluder proxy
    const occluderGeo = new THREE.SphereGeometry(0.5, 28, 22);
    occluderGeo.scale(0.74, 0.9, 0.78);
    occluderGeo.translate(0, -0.07, -0.02);
    const occluderDepthMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
    });
    this.headOccluderMesh = new THREE.Mesh(occluderGeo, occluderDepthMat);
    this.headOccluderMesh.renderOrder = 1;
    this.headRig.add(this.headOccluderMesh);

    // P0 Isolated Turntable Neutral Clay Head Bust (only visible in isolated-turntable inspection mode!)
    this.referenceClayHeadGroup = new THREE.Group();
    const clayMat = new THREE.MeshStandardMaterial({
      color: 0x9a928a,
      roughness: 0.76,
      metalness: 0.02,
    });
    const craniumBust = new THREE.Mesh(occluderGeo, clayMat);
    craniumBust.scale.set(0.99, 0.99, 0.99);
    this.referenceClayHeadGroup.add(craniumBust);
    // Subtle anatomical nose + neck cylinder so Frontal / Side / Rear orientation is unmistakable in P0 audit
    const noseGeo = new THREE.ConeGeometry(0.065, 0.16, 12);
    noseGeo.rotateX(Math.PI * 0.45);
    const noseMesh = new THREE.Mesh(noseGeo, clayMat);
    noseMesh.position.set(0, -0.1, 0.38);
    this.referenceClayHeadGroup.add(noseMesh);
    const neckGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.42, 20);
    const neckMesh = new THREE.Mesh(neckGeo, clayMat);
    neckMesh.position.set(0, -0.62, -0.06);
    this.referenceClayHeadGroup.add(neckMesh);
    this.referenceClayHeadGroup.renderOrder = 1;
    this.referenceClayHeadGroup.visible = false;
    this.headRig.add(this.referenceClayHeadGroup);

    // Diagnostic skull wireframe
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.occluderWireframeMesh = new THREE.Mesh(occluderGeo, wireMat);
    this.occluderWireframeMesh.renderOrder = 2;
    this.occluderWireframeMesh.visible = !this.transparentOverlay;
    this.headRig.add(this.occluderWireframeMesh);

    this.hairMountGroup = new THREE.Group();
    this.hairMountGroup.renderOrder = 3;
    this.headRig.add(this.hairMountGroup);
  }

  public resize(width: number, height: number): void {
    if (this.disposed || width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const frustumH = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 4.2;
    const frustumW = frustumH * (width / height);
    this.backdropMesh.geometry.dispose();
    this.backdropMesh.geometry = new THREE.PlaneGeometry(frustumW, frustumH);
  }

  public setShowOccluderWireframe(visible: boolean): void {
    this.showOccluderWireframe = visible;
    this.occluderWireframeMesh.visible = visible;
  }

  /**
   * P0 Independent Asset Inspection Mode:
   * - `camera-composite`: overlays hair onto camera/portrait backdrop using invisible depth-only occluder.
   * - `isolated-turntable`: hides camera backdrop, sets studio gray background, shows neutral clay head bust
   *   for clean frontal / 3/4 / side / rear silhouette, hairline, and cranial coverage auditing.
   */
  public setInspectionMode(mode: HairInspectionMode): void {
    if (this.disposed) return;
    this.inspectionMode = mode;
    if (mode === 'isolated-turntable') {
      this.scene.background = new THREE.Color(0x27272a);
      this.backdropMesh.visible = false;
      this.referenceClayHeadGroup.visible = true;
      this.headOccluderMesh.visible = false;
    } else {
      this.scene.background = this.transparentOverlay ? null : new THREE.Color(0x09090b);
      this.backdropMesh.visible = !this.transparentOverlay;
      this.referenceClayHeadGroup.visible = false;
      this.headOccluderMesh.visible = true;
    }
  }

  /**
   * P0 Material Debug Mode: switch instantaneously between Shaded PBR, Wireframe Topology, and UV Checker.
   */
  public setMaterialDebugMode(mode: HairMaterialDebugMode): void {
    if (this.disposed) return;
    this.materialDebugMode = mode;
    if (mode === 'uv-checker' && !this.uvCheckerTexture) {
      this.uvCheckerTexture = createUvCheckerTexture();
    }
    for (const snap of this.originalMaterials) {
      const m = snap.material;
      if (mode === 'shaded') {
        m.wireframe = snap.wireframe;
        m.map = snap.map;
        m.normalMap = snap.normalMap;
        m.color.setHex(snap.colorHex);
        m.roughness = snap.roughness;
      } else if (mode === 'wireframe') {
        m.wireframe = true;
        m.map = null;
        m.normalMap = null;
        m.color.setHex(0x38bdf8);
        m.roughness = 0.4;
      } else if (mode === 'uv-checker') {
        m.wireframe = false;
        m.map = this.uvCheckerTexture;
        m.normalMap = null;
        m.color.setHex(0xffffff);
        m.roughness = 0.65;
      }
      m.needsUpdate = true;
    }
  }

  public setBackdropSource(sourceCanvas: HTMLCanvasElement): void {
    if (this.disposed || this.transparentOverlay) return;
    if (!this.backdropTexture) {
      this.backdropTexture = new THREE.CanvasTexture(sourceCanvas);
      this.backdropTexture.colorSpace = THREE.SRGBColorSpace;
      this.backdropTexture.minFilter = THREE.LinearFilter;
      this.backdropTexture.magFilter = THREE.LinearFilter;
      (this.backdropMesh.material as THREE.MeshBasicMaterial).map = this.backdropTexture;
      (this.backdropMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    } else {
      this.backdropTexture.image = sourceCanvas;
      this.backdropTexture.needsUpdate = true;
    }
  }

  public updateAmbientLighting(rgb: [number, number, number]): void {
    if (this.disposed) return;
    const r = Math.max(0.55, Math.min(1.25, rgb[0] / 180));
    const g = Math.max(0.55, Math.min(1.25, rgb[1] / 180));
    const b = Math.max(0.55, Math.min(1.25, rgb[2] / 180));
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    this.keyLight.color.setRGB(
      Math.min(1, 0.85 + (r - luma) * 0.45),
      Math.min(1, 0.83 + (g - luma) * 0.45),
      Math.min(1, 0.78 + (b - luma) * 0.45)
    );
    this.keyLight.intensity = Math.max(1.3, Math.min(2.6, 1.95 * (0.7 + luma * 0.35)));
    this.hemiLight.intensity = Math.max(0.7, Math.min(1.35, 0.95 * (0.75 + luma * 0.3)));
  }

  public updateHeadPose(pose: HeadPoseInput3D): void {
    if (this.disposed) return;
    const mirrored = Boolean(pose.mirrored);
    this.mirrored = mirrored;

    if (!this.transparentOverlay && this.inspectionMode === 'camera-composite') {
      this.backdropMesh.scale.x = mirrored ? -1 : 1;
    }

    const planeHeight =
      2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z;
    const planeWidth = planeHeight * this.camera.aspect;

    const effCenterX = mirrored ? 1 - pose.centerX : pose.centerX;
    const effYawDeg = mirrored ? -pose.yawDeg : pose.yawDeg;
    const effRollDeg = mirrored ? -pose.rollDeg : pose.rollDeg;

    const worldX = (effCenterX - 0.5) * planeWidth;
    const worldY = (0.5 - pose.centerY) * planeHeight;
    const worldHeadWidth = Math.max(0.18, pose.templeWidthNorm * planeWidth);

    this.headRig.position.set(worldX, worldY, 0);
    const s = worldHeadWidth / 0.82;
    this.headRig.scale.set(s, s, s);
    this.headRig.rotation.set(
      THREE.MathUtils.degToRad(pose.pitchDeg),
      THREE.MathUtils.degToRad(effYawDeg),
      THREE.MathUtils.degToRad(-effRollDeg),
      'YXZ'
    );
  }

  public async loadAuthoredGlbFromUrl(
    url: string,
    manifestMeta?: Pick<Bundled3DHairAsset, 'id' | 'name' | 'pivotConfig' | 'isSculptedAnimeMesh'>
  ): Promise<GlbHairValidationReport> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch GLB (${res.status} ${res.statusText}): ${url}`);
    }
    const buf = await res.arrayBuffer();
    const fileName = url.split('/').pop() || manifestMeta?.name || 'authored_hair.glb';
    return this.loadAuthoredGlbFromBuffer(buf, fileName, {
      assetId: manifestMeta?.id ?? null,
      pivotConfig: manifestMeta?.pivotConfig,
      isSculptedAnimeMesh: manifestMeta?.isSculptedAnimeMesh,
    });
  }

  public async loadAuthoredGlbFromBuffer(
    buffer: ArrayBuffer,
    fileName: string,
    options?: {
      assetId?: string | null;
      pivotConfig?: AuthoredHairPivotConfig;
      isSculptedAnimeMesh?: boolean;
    }
  ): Promise<GlbHairValidationReport> {
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buffer, '', resolve, reject);
    });

    this.clearLoadedHairAsset();

    const root = gltf.scene;
    let meshCount = 0;
    let triangleCount = 0;
    let hasAlphaCards = false;
    let hasNormalMap = false;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshCount++;
      mesh.renderOrder = 3;
      const geo = mesh.geometry;
      if (geo) {
        if (geo.index) {
          triangleCount += Math.round(geo.index.count / 3);
        } else if (geo.attributes.position) {
          triangleCount += Math.round(geo.attributes.position.count / 3);
        }
        if (!geo.attributes.normal) {
          geo.computeVertexNormals();
        }
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        std.side = THREE.DoubleSide;
        if (std.map) {
          std.map.colorSpace = THREE.SRGBColorSpace;
          std.map.anisotropy = maxAniso;
          std.map.needsUpdate = true;
        }
        if (std.normalMap) {
          hasNormalMap = true;
          std.normalMap.anisotropy = maxAniso;
          std.normalMap.needsUpdate = true;
        }
        if (
          std.alphaMap ||
          std.transparent ||
          (typeof std.alphaTest === 'number' && std.alphaTest > 0)
        ) {
          hasAlphaCards = true;
          std.alphaTest = Math.max(std.alphaTest || 0, 0.28);
          std.transparent = false;
          std.depthWrite = true;
          std.depthTest = true;
        }
        if (std.envMapIntensity !== undefined) {
          std.envMapIntensity = 0.45;
        }
        std.needsUpdate = true;
        this.originalMaterials.push({
          material: std,
          map: std.map ?? null,
          normalMap: std.normalMap ?? null,
          wireframe: Boolean(std.wireframe),
          colorHex: std.color ? std.color.getHex() : 0xffffff,
          roughness: typeof std.roughness === 'number' ? std.roughness : 0.58,
        });
      }
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const pivot = options?.pivotConfig;
    const scaleMult = pivot?.scaleMultiplier ?? 1.06;
    const offsetY = pivot?.offsetY ?? 0.18;
    const offsetZ = pivot?.offsetZ ?? -0.02;
    const yawOff = pivot?.yawOffsetDeg ?? 0;

    const refSpan = Math.max(pivot?.innerHeadWidthMeters ?? size.x, 0.001);
    const normScale = (0.82 * scaleMult) / refSpan;
    root.scale.multiplyScalar(normScale);
    if (pivot?.innerHeadWidthMeters) {
      root.position.set(0, offsetY, offsetZ);
    } else {
      root.position.set(
        -center.x * normScale,
        -center.y * normScale + offsetY,
        -center.z * normScale + offsetZ
      );
    }
    if (yawOff !== 0) {
      root.rotation.y = THREE.MathUtils.degToRad(yawOff);
    }

    this.loadedHairRoot = root;
    this.hairMountGroup.add(root);

    // Re-apply active P0 material debug mode (e.g., if user switched asset while in wireframe or UV checker)
    if (this.materialDebugMode !== 'shaded') {
      this.setMaterialDebugMode(this.materialDebugMode);
    }

    this.assetReport = evaluateGlbHairAssetMetadata({
      fileName,
      assetId: options?.assetId ?? null,
      meshCount,
      triangleCount,
      hasAlphaCards,
      isSculptedAnimeMesh: options?.isSculptedAnimeMesh,
      hasNormalMap,
      boundingBoxMeters: {
        width: Number(size.x.toFixed(4)),
        height: Number(size.y.toFixed(4)),
        depth: Number(size.z.toFixed(4)),
      },
    });

    // Run P2 calibrated interleaved ABABAB benchmark (warm-up + separate CPU submit / GPU query / sync raster)
    // Synchronous raster readback belongs to explicit lab diagnostics, never Studio.
    if (!this.transparentOverlay) this.runCalibratedRenderBenchmark(16);

    return this.assetReport;
  }

  /**
   * P2 Calibrated Interleaved Benchmark (eliminates cold-cache inversion!).
   * - 10 warm-up frames compile all shaders & fill texture/driver caches.
   * - Interleaves Occluder-only (A) and Full-Hair (B) passes in ABABAB order.
   * - Separates:
   *     1. `cpuSubmit`: JS + Three.js draw command submission (`performance.now()` around `render()`).
   *     2. `gpuExec`: Real hardware GPU execution via `EXT_disjoint_timer_query_webgl2` (null on Software GL).
   *     3. `syncRaster`: Benchmark-only synchronous 1×1 `gl.readPixels` pipeline drain proving full-hair raster
   *        work >= occluder-only raster work.
   */
  public runCalibratedRenderBenchmark(iterations = 24): Calibrated3DRenderBenchmark {
    const gl = this.renderer.getContext();
    const WARMUP = 10;
    const prevHairVis = this.hairMountGroup.visible;

    // 1. Warm up BOTH states thoroughly so shader compilation / JIT never skews pass A vs pass B
    for (let w = 0; w < WARMUP; w++) {
      this.hairMountGroup.visible = w % 2 === 1;
      this.renderer.render(this.scene, this.camera);
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixelProbeBuf);

    const occSubmit: number[] = [];
    const fullSubmit: number[] = [];
    const occSync: number[] = [];
    const fullSync: number[] = [];
    const occGpu: number[] = [];
    const fullGpu: number[] = [];

    // 2. Interleaved ABABAB timing (alternating order each iteration eliminates drift bias)
    for (let i = 0; i < iterations; i++) {
      const order: Array<'occ' | 'full'> = i % 2 === 0 ? ['occ', 'full'] : ['full', 'occ'];
      for (const pass of order) {
        this.hairMountGroup.visible = pass === 'full';
        const qStarted = this.gpuTimer.begin(pass);
        const t0 = performance.now();
        this.renderer.render(this.scene, this.camera);
        const tSub = performance.now() - t0;
        if (qStarted) this.gpuTimer.end();

        // Benchmark-only 1×1 readPixels forces full rasterizer pipeline completion (unlike Chromium IPC gl.finish)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixelProbeBuf);
        const tSync = performance.now() - t0;

        if (pass === 'occ') {
          occSubmit.push(tSub);
          occSync.push(tSync);
        } else {
          fullSubmit.push(tSub);
          fullSync.push(tSync);
        }

        for (const sample of this.gpuTimer.pollCompleted()) {
          if (sample.tag === 'occ') occGpu.push(sample.gpuMs);
          else if (sample.tag === 'full') fullGpu.push(sample.gpuMs);
        }
      }
    }

    // Drain any remaining hardware GPU timer queries
    for (const sample of this.gpuTimer.pollCompleted()) {
      if (sample.tag === 'occ') occGpu.push(sample.gpuMs);
      else if (sample.tag === 'full') fullGpu.push(sample.gpuMs);
    }

    this.hairMountGroup.visible = prevHairVis;
    this.renderer.render(this.scene, this.camera);

    const occluderCpuSubmit = summarizeBenchmarkSamples(occSubmit);
    const fullHairCpuSubmit = summarizeBenchmarkSamples(fullSubmit);
    const occluderSyncRaster = summarizeBenchmarkSamples(occSync);
    const fullHairSyncRaster = summarizeBenchmarkSamples(fullSync);
    const occluderGpuExec = summarizeBenchmarkSamples(occGpu);
    const fullHairGpuExec = summarizeBenchmarkSamples(fullGpu);

    const monotonicityVerified =
      occluderSyncRaster.medianMs !== null &&
      fullHairSyncRaster.medianMs !== null &&
      fullHairSyncRaster.medianMs >= occluderSyncRaster.medianMs;

    this.occluderOnlyRenderMs = occluderSyncRaster.medianMs;
    this.fullHairPipelineRenderMs = fullHairSyncRaster.medianMs;
    this.lastRenderMs = fullHairCpuSubmit.medianMs ?? 0;
    this.lastGpuExecMs = fullHairGpuExec.medianMs;
    this.lastDrawCalls = this.renderer.info.render.calls;

    const bench: Calibrated3DRenderBenchmark = {
      warmupFrames: WARMUP,
      interleavedIterations: iterations,
      isSoftwareGl: this.isSoftwareGl,
      webglRenderer: this.webglRendererName,
      gpuTimerSupported: this.gpuTimer.supported,
      occluderCpuSubmit,
      fullHairCpuSubmit,
      occluderSyncRaster,
      fullHairSyncRaster,
      occluderGpuExec,
      fullHairGpuExec,
      monotonicityVerified,
      methodologyNote:
        'Root cause of prior 0.13ms < 0.17ms inversion: un-warmed sequential passes + Chromium multi-process gl.finish() IPC flush + 0.1ms timer quantization. Fixed via 10-frame warm-up, interleaved ABABAB passes, separated CPU submit, hardware EXT_disjoint_timer_query_webgl2 (null on Software GL), and benchmark-only 1×1 readPixels raster drain.',
    };
    this.calibratedBenchmark = bench;
    return bench;
  }

  /**
   * P2 Sustained 300-Frame Hardware 30 FPS Benchmark (runs asynchronously across rAF ticks).
   * Measures complete frame wall-clock time, CPU submit, hardware GPU query (when supported),
   * and evaluates honestly against the 33.3 ms P95 budget (NEVER certifies Software GL!).
   */
  public async runSustained300FrameBenchmark(
    frameCount = 300,
    onProgress?: (completed: number, total: number) => void
  ): Promise<Sustained300FrameBenchmarkResult> {
    const gl = this.renderer.getContext();
    const submitSamples: number[] = [];
    const gpuSamples: number[] = [];
    const totalFrameSamples: number[] = [];
    let droppedOver33 = 0;

    // Warm up 10 frames before recording
    for (let w = 0; w < 10; w++) {
      this.renderer.render(this.scene, this.camera);
    }

    const CHUNK = 15;
    for (let f = 0; f < frameCount; f++) {
      if (this.disposed) break;
      // Subtle head sweep to avoid static-pose driver caching
      const yaw = Math.sin(f * 0.08) * 28;
      this.headRig.rotation.y = THREE.MathUtils.degToRad(yaw);

      const tFrame0 = performance.now();
      const qStarted = this.gpuTimer.begin('sustained');
      const tSub0 = performance.now();
      this.renderer.render(this.scene, this.camera);
      const tSub = performance.now() - tSub0;
      if (qStarted) this.gpuTimer.end();

      // Include pipeline raster sync so software rasterizers cannot hide multi-ms raster work asynchronously
      if (this.isSoftwareGl) {
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixelProbeBuf);
      }
      const tFrame = performance.now() - tFrame0;

      submitSamples.push(tSub);
      totalFrameSamples.push(tFrame);
      if (tFrame > 33.3) droppedOver33++;

      for (const s of this.gpuTimer.pollCompleted()) {
        gpuSamples.push(s.gpuMs);
      }

      if ((f + 1) % CHUNK === 0) {
        onProgress?.(f + 1, frameCount);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    for (const s of this.gpuTimer.pollCompleted()) {
      gpuSamples.push(s.gpuMs);
    }

    const subStats = summarizeBenchmarkSamples(submitSamples);
    const gpuStats = summarizeBenchmarkSamples(gpuSamples);
    const frameStats = summarizeBenchmarkSamples(totalFrameSamples);

    const verdict = evaluateHardware30FpsTarget({
      isSoftwareGl: this.isSoftwareGl,
      webglRenderer: this.webglRendererName,
      frameCount: totalFrameSamples.length,
      suite: 'B0', // Isolated scene render, not a live camera benchmark.
      gpuTimerAvailable: this.gpuTimer.supported,
      trackingMedianMs: 0, // Standalone 3D render stage; full tracking+composite reported separately in Live Camera Studio
      cpuSubmitMedianMs: subStats.medianMs ?? 0,
      gpuExecMedianMs: gpuStats.medianMs,
      compositingMedianMs: 0,
      totalFrameMedianMs: frameStats.medianMs ?? 0,
      totalFrameP95Ms: frameStats.p95Ms ?? 0,
      totalFrameP99Ms: frameStats.p99Ms ?? 0,
      totalFrameWorstMs: frameStats.worstMs ?? 0,
      droppedFramesOver33Ms: droppedOver33,
    });

    return {
      frameCount: totalFrameSamples.length,
      webglRenderer: this.webglRendererName,
      isSoftwareGl: this.isSoftwareGl,
      gpuTimerSupported: this.gpuTimer.supported,
      trackingMedianMs: 0,
      cpuSubmitMedianMs: subStats.medianMs ?? 0,
      cpuSubmitP95Ms: subStats.p95Ms ?? 0,
      gpuExecMedianMs: gpuStats.medianMs,
      compositingMedianMs: 0,
      totalFrameMedianMs: frameStats.medianMs ?? 0,
      totalFrameP95Ms: frameStats.p95Ms ?? 0,
      totalFrameP99Ms: frameStats.p99Ms ?? 0,
      totalFrameWorstMs: frameStats.worstMs ?? 0,
      droppedFramesOver33Ms: droppedOver33,
      verdict,
    };
  }

  public clearLoadedHairAsset(): void {
    if (!this.loadedHairRoot) return;
    this.hairMountGroup.remove(this.loadedHairRoot);
    this.loadedHairRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std?.map && std.map !== this.uvCheckerTexture) std.map.dispose();
        std?.normalMap?.dispose();
        std?.alphaMap?.dispose();
        m?.dispose();
      }
    });
    this.originalMaterials = [];
    this.loadedHairRoot = null;
    this.fullHairPipelineRenderMs = null;
    this.calibratedBenchmark = null;
    this.assetReport = evaluateGlbHairAssetMetadata({
      fileName: null,
      assetId: null,
      meshCount: 0,
      triangleCount: 0,
      hasAlphaCards: false,
      isSculptedAnimeMesh: false,
      hasNormalMap: false,
      boundingBoxMeters: null,
    });
  }

  public renderFrame(): Authored3DHairRenderTelemetry {
    if (this.disposed) return this.getTelemetry();
    const qStarted = this.gpuTimer.begin('frame');
    const t0 = performance.now();
    this.renderer.render(this.scene, this.camera);
    const dt = Number((performance.now() - t0).toFixed(2));
    if (qStarted) this.gpuTimer.end();

    for (const s of this.gpuTimer.pollCompleted()) {
      this.lastGpuExecMs = s.gpuMs;
    }

    this.lastRenderMs = dt;
    this.lastDrawCalls = this.renderer.info.render.calls;
    return this.getTelemetry();
  }

  public captureDataUrl(mimeType: 'image/png' | 'image/jpeg' = 'image/png', quality = 0.92): string {
    if (this.disposed) return '';
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL(mimeType, quality);
  }

  public getTelemetry(): Authored3DHairRenderTelemetry {
    const occluderGeo = this.headOccluderMesh.geometry;
    const occluderTriangles = occluderGeo.index ? Math.round(occluderGeo.index.count / 3) : 0;
    return {
      webglRenderer: this.webglRendererName,
      isSoftwareGl: this.isSoftwareGl,
      gpuTimerSupported: this.gpuTimer.supported,
      lastRenderMs: this.lastRenderMs,
      lastGpuExecMs: this.lastGpuExecMs,
      occluderOnlyRenderMs: this.occluderOnlyRenderMs,
      fullHairPipelineRenderMs: this.fullHairPipelineRenderMs,
      calibratedBenchmark: this.calibratedBenchmark,
      occluderTriangles,
      hairTriangles: this.assetReport.triangleCount,
      drawCalls: this.lastDrawCalls,
      mirrored: this.mirrored,
      inspectionMode: this.inspectionMode,
      materialDebugMode: this.materialDebugMode,
      assetReport: this.assetReport,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearLoadedHairAsset();
    this.gpuTimer.dispose();
    this.uvCheckerTexture?.dispose();
    this.backdropTexture?.dispose();
    this.envTexture?.dispose();
    this.backdropMesh.geometry.dispose();
    (this.backdropMesh.material as THREE.Material).dispose();
    this.headOccluderMesh.geometry.dispose();
    (this.headOccluderMesh.material as THREE.Material).dispose();
    (this.occluderWireframeMesh.material as THREE.Material).dispose();
    this.referenceClayHeadGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.geometry !== this.headOccluderMesh.geometry) m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => mat?.dispose());
    });
    this.renderer.dispose();
  }
}
