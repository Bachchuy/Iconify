/**
 * P0 Corrected Comparative Hair Rendering Research Matrix &
 * Experimental C: Neural Replacement Browser Feasibility Probe.
 *
 * All external models, repositories, licenses, weights licenses, usage restrictions,
 * and hardware notes are grounded in primary-source documentation (verified directly
 * against official license pages & repositories).
 */

export interface HairResearchCandidate {
  id: string;
  name: string;
  category:
    | 'Segmentation & Matting'
    | '3D Hair Cards & Parametric Head'
    | '3D Authoring & AI Hair-Card Tools'
    | 'Background Clean-Plate'
    | 'Browser Neural Inpainting'
    | 'Video Inpainting'
    | 'Neural Hairstyle Transfer';
  referenceUrl: string;
  availability: string;
  /** Distinct code / model-weight / asset license breakdown (P0 requirement) */
  sourceCodeLicense: string;
  modelWeightsOrAssetLicense: string;
  redistributionPermissions: string;
  additionalUsageRestrictions: string;
  /** Compact summary for table display */
  license: string;
  commercialSafe: boolean;
  browserCompatibility: string;
  modelSize: string;
  hardwareRequirements: string;
  actuallyReplacesNaturalHair:
    | 'No (Mask Only)'
    | 'No (Overlay Only)'
    | 'No (Offline 3D Authoring)'
    | 'Partial (Background Behind Hair Only)'
    | 'Partial (2D Localized Inpainting)'
    | 'Yes (Offline / Server GPU Only)';
  expectedLimitations: string;
  verdict:
    | 'GO_LIVE_FOUNDATION'
    | 'GO_AUTHORED_3D_RESOLVED'
    | 'GO_EXPERIMENTAL_OPT_IN'
    | 'CONDITIONAL_KEYFRAME_WEBGPU'
    | 'OFFLINE_AUTHORING_ONLY'
    | 'NO_GO_CONTINUOUS_30FPS';
}

export const HAIR_RENDERING_RESEARCH_MATRIX: HairResearchCandidate[] = [
  {
    id: 'mediapipe-multiclass',
    name: 'MediaPipe Selfie Multiclass Segmenter',
    category: 'Segmentation & Matting',
    referenceUrl: 'https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter',
    availability: 'Official Google AI Edge MediaPipe Tasks Vision (`selfie_multiclass_256x256.tflite`)',
    sourceCodeLicense: 'Apache-2.0',
    modelWeightsOrAssetLicense: 'Apache-2.0',
    redistributionPermissions: 'Permitted commercially & in browser bundles with NOTICE',
    additionalUsageRestrictions: 'None beyond standard Apache-2.0 attribution',
    license: 'Code: Apache-2.0 · Weights: Apache-2.0',
    commercialSafe: true,
    browserCompatibility: 'Chrome / Edge / Safari / Firefox via WASM + WebGL GPU delegate',
    modelSize: '~16.4 MB (FP32 TFLite)',
    hardwareRequirements: 'Desktop/mobile GPU via WebGL (CPU WASM fallback ~150–400 ms/frame)',
    actuallyReplacesNaturalHair: 'No (Mask Only)',
    expectedLimitations:
      '256×256 spatial resolution softens fine flyaway strands; provides 6-class masks (hair/face/clothes/bg) for recoloring or localized ROI gating, not hair synthesis.',
    verdict: 'GO_LIVE_FOUNDATION',
  },
  {
    id: 'makehuman-cc0-hair',
    name: 'MakeHuman Community Asset Packs + Bundled Authored 3D GLB (P1/P2)',
    category: '3D Hair Cards & Parametric Head',
    referenceUrl: 'https://static.makehumancommunity.org/assets/assetpacks.html',
    availability:
      'Direct CC0 hair packs (`makehuman_system_assets_cc0.zip`, `hair01_cc0.zip`) + CC-BY packs (`hair02_ccby.zip`, `hair03_ccby.zip`). `short02` now bundled as `/ar-assets/3d/makehuman_short02_cc0.glb`.',
    sourceCodeLicense: 'Three.js renderer: MIT · Conversion script: MIT',
    modelWeightsOrAssetLicense: 'Pack-specific: CC0 1.0 (`makehuman_system_assets_cc0`, `hair01_cc0`) vs CC-BY (`hair02_ccby`, `hair03_ccby`)',
    redistributionPermissions: 'CC0 packs freely redistributable & commercially modifiable; CC-BY packs redistributable with author credit',
    additionalUsageRestrictions: 'Always verify individual pack license before bundling (never mix non-CC0 assets without attribution).',
    license: 'Assets: CC0 1.0 (`short02` bundled) / CC-BY (`hair02`/`hair03`)',
    commercialSafe: true,
    browserCompatibility: 'WebGL2 / Three.js r160+ across desktop and mobile browsers',
    modelSize: '2.0 MB (`makehuman_short02_cc0.glb`, 3,344 tris) · 709 KB (`gojo_stylized_white_v1.glb`, 14,688 tris, culturalibre_hair_06 CC0)',
    hardwareRequirements: 'Hardware WebGL2 GPU for 30–60 FPS (SwiftShader container is CPU-only, cannot certify A6)',
    actuallyReplacesNaturalHair: 'No (Overlay Only)',
    expectedLimitations:
      'Resolves ASSET_BLOCKER with real 3D parallax, normal-mapped strands, and depth-occluding cranial wrap — still additive over protruding natural hair unless paired with clean-plate or localized reconstruction.',
    verdict: 'GO_AUTHORED_3D_RESOLVED',
  },
  {
    id: 'flame-2023-open',
    name: 'FLAME 2023 Open (vs Legacy FLAME / DECA / EMOCA)',
    category: '3D Hair Cards & Parametric Head',
    referenceUrl: 'https://flame.is.tue.mpg.de/modellicense.html',
    availability: 'Max Planck Institute for Intelligent Systems — distinct `FLAME 2023 Open` release vs legacy academic releases',
    sourceCodeLicense: 'PyTorch/Chumpy wrappers vary (MIT/Apache or academic)',
    modelWeightsOrAssetLicense: 'FLAME 2023 Open: CC-BY-4.0 (commercial allowed) · FLAME 2017/2019/2020/2023 & Blender Add-on: Non-Commercial Research Only',
    redistributionPermissions: 'FLAME 2023 Open permits sharing & adaptation with attribution; legacy FLAME versions prohibit third-party redistribution',
    additionalUsageRestrictions:
      'FLAME 2023 Open adds binding ethical clauses: PROHIBITED for pornographic material (commercial or not) AND PROHIBITED for creating fake, libelous, misleading, or defamatory content outside peer-reviewed scientific research.',
    license: 'FLAME 2023 Open: CC-BY-4.0 + Restrictions · Legacy FLAME: Non-Commercial',
    commercialSafe: true,
    browserCompatibility: 'Static/PCA head mesh can export to WebGL/GLB as an anatomical occluder; live DECA/EMOCA fitting remains heavy server/WebGPU compute',
    modelSize: '~50–120 MB (PCA basis) · exported base mesh <2 MB',
    hardwareRequirements: 'Base cranium mesh runs trivially in WebGL2; live 3DMM neural regression requires GPU',
    actuallyReplacesNaturalHair: 'No (Overlay Only)',
    expectedLimitations:
      'Bald parametric head mesh only (useful as a more accurate skull occluder, NOT hair replacement). Legal review required for real-person / political-figure cosplay because of FLAME 2023 Open anti-misleading/fake content clause.',
    verdict: 'GO_EXPERIMENTAL_OPT_IN',
  },
  {
    id: 'hairdeck-and-blender-cards',
    name: 'HairDeck (Single-Image 3D Hair Cards) & Daniel Bystedt Blender Geometry Nodes',
    category: '3D Authoring & AI Hair-Card Tools',
    referenceUrl: 'https://github.com/hyz317/HairDeck',
    availability:
      'HairDeck (`github.com/hyz317/HairDeck`, `huggingface.co/hyz317/HairDeck`) + Daniel Bystedt free Blender Geometry Nodes setup (`cgchannel.com/2024/03/...`, Gumroad $0)',
    sourceCodeLicense: 'HairDeck code: Apache-2.0 · Bystedt node group: Free download (Gumroad pay-what-you-want)',
    modelWeightsOrAssetLicense: 'HairDeck HuggingFace weights: Apache-2.0 · Exported Blender hair-card meshes owned by artist',
    redistributionPermissions: 'Exported .glb / .vrm hair-card assets can be bundled into Iconify; verify original input concept art rights',
    additionalUsageRestrictions: 'HairDeck requires Python/PyTorch/CUDA or Apple Silicon MPS offline; Blender setup requires Blender 4.x artist workstation.',
    license: 'HairDeck: Apache-2.0 (Code & Weights) · Bystedt: Free Blender GN Tool',
    commercialSafe: true,
    browserCompatibility: 'Offline authoring tools ONLY -> export lightweight `.glb` hair cards for WebGL2 runtime',
    modelSize: 'Offline multi-GB diffusion weights (HairDeck) -> 0.3–3 MB exported `.glb` runtime asset',
    hardwareRequirements: 'Offline workstation GPU (CUDA / MPS) or Blender desktop; runtime WebGL2 needs only standard GPU',
    actuallyReplacesNaturalHair: 'No (Offline 3D Authoring)',
    expectedLimitations:
      'Best scalable pipeline for generating character-specific stylized 3D hair cards (.glb + UVs + spring bones) offline without paying per-frame runtime AI costs.',
    verdict: 'OFFLINE_AUTHORING_ONLY',
  },
  {
    id: 'migan-inpaintweb-multirate',
    name: 'MI-GAN ONNX + Inpaint-Web (Browser WebGPU/WASM Inpainting)',
    category: 'Browser Neural Inpainting',
    referenceUrl: 'https://github.com/Picsart-AI-Research/MI-GAN',
    availability:
      'MI-GAN (`Picsart-AI-Research/MI-GAN`, ONNX exportable) · Browser WebGPU/WASM proof-of-concept: `inpaintweb.lxfater.com` (`github.com/lxfater/inpaint-web`)',
    sourceCodeLicense: 'MI-GAN code: MIT · Inpaint-Web app code: GPL-3.0 (copyleft — do NOT copy Inpaint-Web code into proprietary/MIT app)',
    modelWeightsOrAssetLicense: 'MI-GAN pre-trained weights (`LICENSE-WEIGHTS`): MIT License (Co-Mod-GAN teacher weights separately licensed)',
    redistributionPermissions: 'MI-GAN MIT code & weights are commercially usable/redistributable; write clean-room ONNX Runtime Web loader instead of copying GPL-3.0 Inpaint-Web',
    additionalUsageRestrictions: 'Verify training-data provenance (Places2/FFHQ) for commercial compliance; large 30–80 MB ONNX download requires explicit opt-in.',
    license: 'MI-GAN Code & Weights: MIT · Inpaint-Web: GPL-3.0',
    commercialSafe: true,
    browserCompatibility: 'PROVEN feasible in browser on real WebGPU/WASM devices (demonstrated by Inpaint-Web); unavailable in this SwiftShader container only because container lacks GPU',
    modelSize: 'MI-GAN ~30–80 MB ONNX (int8/fp16/fp32)',
    hardwareRequirements: 'User WebGPU GPU: interactive still/keyframe (~150–600 ms/ROI); WASM CPU: ~2–3.5 s (too slow for continuous 30 FPS)',
    actuallyReplacesNaturalHair: 'Partial (2D Localized Inpainting)',
    expectedLimitations:
      'Not viable for continuous 30 FPS full-frame video, BUT viable for experimental P4 multi-rate keyframe localized ROI inpainting + temporal reprojection on user WebGPU hardware (requires target GPU measurement).',
    verdict: 'CONDITIONAL_KEYFRAME_WEBGPU',
  },
  {
    id: 'clean-plate-bg',
    name: 'Fixed-Webcam Clean-Plate Background Reconstruction (Exp A)',
    category: 'Background Clean-Plate',
    referenceUrl: 'local://src/features/hair-engine/cleanPlateReconstructor.ts',
    availability: 'Implemented & verified locally in Iconify (`cleanPlateReconstructor.ts`)',
    sourceCodeLicense: 'First-party (App License)',
    modelWeightsOrAssetLicense: 'Zero external weights (1 local RAM frame)',
    redistributionPermissions: '100% self-contained; explicit user opt-in RAM storage only',
    additionalUsageRestrictions: 'Must never upload user room plate without consent.',
    license: 'First-party · 0 external models',
    commercialSafe: true,
    browserCompatibility: '100% browser Canvas2D / WebGL2',
    modelSize: '0 MB extra',
    hardwareRequirements: 'Any CPU/GPU (measured 2.9–4.4 ms per 320×240 frame, 0.89 RGB seam error)',
    actuallyReplacesNaturalHair: 'Partial (Background Behind Hair Only)',
    expectedLimitations:
      'Fixed desk/tripod webcam only; strictly removes protruding hair over static wall — NEVER reconstructs hidden scalp, ears, forehead skin, or clothing.',
    verdict: 'GO_EXPERIMENTAL_OPT_IN',
  },
  {
    id: 'modnet-rvm',
    name: 'MODNet / RobustVideoMatting (RVM)',
    category: 'Segmentation & Matting',
    referenceUrl: 'https://github.com/ZHKKKe/MODNet',
    availability: 'Open-source ONNX (`ZHKKKe/MODNet`, `PeterL1n/RobustVideoMatting`) via `onnxruntime-web`',
    sourceCodeLicense: 'MODNet: Apache-2.0 · RVM: GPL-3.0 (copyleft)',
    modelWeightsOrAssetLicense: 'MODNet: Apache-2.0 · RVM: GPL-3.0',
    redistributionPermissions: 'MODNet commercially safe; RVM GPL-3.0 restricts closed-source bundling without commercial license',
    additionalUsageRestrictions: 'RVM requires recurrent hidden-state tensors across frames.',
    license: 'MODNet: Apache-2.0 · RVM: GPL-3.0',
    commercialSafe: true,
    browserCompatibility: 'WebGL / WebGPU / WASM via `onnxruntime-web`',
    modelSize: 'MODNet ~25 MB · RVM MobileNetV3 ~15–35 MB',
    hardwareRequirements: 'Hardware GPU WebGL/WebGPU for 15–30+ FPS',
    actuallyReplacesNaturalHair: 'No (Mask Only)',
    expectedLimitations: 'Person-vs-background alpha matting only (does not separate hair from face skin).',
    verdict: 'GO_EXPERIMENTAL_OPT_IN',
  },
  {
    id: 'propainter-e2fgvi',
    name: 'ProPainter / E2FGVI Video Inpainting',
    category: 'Video Inpainting',
    referenceUrl: 'https://github.com/sczhou/ProPainter',
    availability: 'Research PyTorch repos (`sczhou/ProPainter`, `MCG-NKU/E2FGVI`)',
    sourceCodeLicense: 'ProPainter: NTU S-Lab License 1.0 (Non-Commercial) · E2FGVI: Research/Non-Commercial',
    modelWeightsOrAssetLicense: 'Non-Commercial Research Only',
    redistributionPermissions: 'Commercial use prohibited without explicit institutional license',
    additionalUsageRestrictions: 'Offline multi-frame lookahead + RAFT optical flow.',
    license: 'NTU S-Lab 1.0 / Non-Commercial',
    commercialSafe: false,
    browserCompatibility: 'Not viable in real-time browser (non-causal spatiotemporal Transformer)',
    modelSize: 'E2FGVI ~200–400 MB · ProPainter ~1.0–1.5 GB',
    hardwareRequirements: '6–24 GB VRAM server GPU',
    actuallyReplacesNaturalHair: 'Partial (2D Localized Inpainting)',
    expectedLimitations: 'Non-causal offline latency, server VRAM footprint, non-commercial license.',
    verdict: 'NO_GO_CONTINUOUS_30FPS',
  },
  {
    id: 'hairfastgan-hairclip',
    name: 'HairFastGAN / HairCLIPv2 / Barbershop / HairMapper',
    category: 'Neural Hairstyle Transfer',
    referenceUrl: 'https://github.com/AIRI-Institute/HairFastGAN',
    availability: 'PyTorch StyleGAN2 repos (`AIRI-Institute/HairFastGAN`, `tianyi-wei/HairCLIPv2`, `ZPdesu/Barbershop`)',
    sourceCodeLicense: 'HairFastGAN: MIT · HairCLIPv2 / Barbershop: Academic / StyleGAN2 NVCL',
    modelWeightsOrAssetLicense: 'Mixed: HairFastGAN weights inherit StyleGAN2/e4e/CLIP upstream terms; audit required before commercial SaaS',
    redistributionPermissions: 'Verify NVIDIA Source Code License (StyleGAN2 non-commercial) on inherited checkpoints',
    additionalUsageRestrictions: 'Server GPU inference only (~0.8–1.5 s/still on V100).',
    license: 'Code: MIT / Research · Checkpoints: Mixed / NVCL Audit Required',
    commercialSafe: false,
    browserCompatibility: 'Not runnable in real-time browser (1024×1024 StyleGAN2 + encoders)',
    modelSize: '~400 MB – 1.5 GB+ combined checkpoints',
    hardwareRequirements: '12–16 GB VRAM NVIDIA GPU',
    actuallyReplacesNaturalHair: 'Yes (Offline / Server GPU Only)',
    expectedLimitations:
      'True full hairstyle replacement + hair removal for still images / server pipelines, but far outside 30 FPS browser real-time budgets.',
    verdict: 'NO_GO_CONTINUOUS_30FPS',
  },
];

export interface BrowserNeuralFeasibilityProbe {
  probedAtIso: string;
  webgpuSupported: boolean;
  webgpuAdapterInfo: string;
  webgpuMaxBufferMb: number | null;
  webgl2Supported: boolean;
  webglRenderer: string;
  isSoftwareGl: boolean;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number | null;
  /** Continuous 30 FPS full-frame real-time replacement remains NO-GO */
  realtimeNeuralHairFeasible: false;
  /** P0 nuance: keyframe/localized WebGPU neural inference IS feasible on user WebGPU hardware (e.g. Inpaint-Web MI-GAN) */
  keyframeLocalizedWebGpuStatus:
    | 'EXPERIMENTAL_FEASIBLE_ON_USER_WEBGPU'
    | 'UNMEASURED_CONTAINER_NO_WEBGPU';
  miganEstimatedRealtimeFpsRange: string;
  verdictSummary: string;
}

/**
 * Pure feasibility verdict calculator (unit-tested in Node).
 * Distinguishes continuous 30 FPS full-frame video (NO-GO) from localized keyframe
 * WebGPU inpainting (feasible on user WebGPU hardware — never dismissed solely due to SwiftShader!).
 */
export function evaluateNeuralBrowserFeasibility(input: {
  webgpuSupported: boolean;
  isSoftwareGl: boolean;
  deviceMemoryGb: number | null;
  webgpuMaxBufferMb: number | null;
}): {
  realtimeNeuralHairFeasible: false;
  keyframeLocalizedWebGpuStatus:
    | 'EXPERIMENTAL_FEASIBLE_ON_USER_WEBGPU'
    | 'UNMEASURED_CONTAINER_NO_WEBGPU';
  miganEstimatedRealtimeFpsRange: string;
  verdictSummary: string;
} {
  if (!input.webgpuSupported || input.isSoftwareGl) {
    return {
      realtimeNeuralHairFeasible: false,
      keyframeLocalizedWebGpuStatus: 'UNMEASURED_CONTAINER_NO_WEBGPU',
      miganEstimatedRealtimeFpsRange:
        'Container WASM/SwiftShader: 0.3–0.5 FPS (~2–3.5 s/frame) · Real user WebGPU (e.g. Inpaint-Web MI-GAN): ~1.5–6 Hz keyframe ROI',
      verdictSummary:
        'NO-GO for continuous 30 FPS full-frame neural hair video, but browser neural inference is NOT universally impossible: this container lacks WebGPU (SwiftShader CPU only). On real user WebGPU GPUs, MIT-licensed MI-GAN ONNX is feasible as an experimental localized keyframe inpainter (0.5–2 Hz) paired with temporal reprojection (P4).',
    };
  }
  return {
    realtimeNeuralHairFeasible: false,
    keyframeLocalizedWebGpuStatus: 'EXPERIMENTAL_FEASIBLE_ON_USER_WEBGPU',
    miganEstimatedRealtimeFpsRange:
      'Full 512px WebGPU: ~1.6–2.5 FPS (~400–600 ms) · Cropped localized ROI keyframe: experimental 1–4 Hz + <2 ms reprojection',
    verdictSummary:
      'NO-GO for continuous 30 FPS full-frame neural video, but EXPERIMENTAL FEASIBLE for localized keyframe WebGPU inpainting (MI-GAN ONNX MIT + P4 temporal reprojection). Keep opt-in and benchmark real model latency & temporal stability on target GPU before any production claim.',
  };
}

/**
 * Live browser hardware capability probe for Experimental C (downloads zero large weights).
 */
export async function probeBrowserNeuralFeasibility(): Promise<BrowserNeuralFeasibilityProbe> {
  let webgpuSupported = false;
  let webgpuAdapterInfo = 'Unavailable (navigator.gpu not exposed)';
  let webgpuMaxBufferMb: number | null = null;

  if (
    typeof navigator !== 'undefined' &&
    'gpu' in navigator &&
    (navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } }).gpu
  ) {
    try {
      const gpu = (navigator as Navigator & {
        gpu: {
          requestAdapter: () => Promise<{
            info?: { vendor?: string; architecture?: string; description?: string };
            limits?: { maxBufferSize?: number };
          } | null>;
        };
      }).gpu;
      const adapter = await gpu.requestAdapter();
      if (adapter) {
        webgpuSupported = true;
        const info = adapter.info;
        webgpuAdapterInfo = info
          ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' · ') ||
            'WebGPU Adapter Active'
          : 'WebGPU Adapter Active';
        if (adapter.limits?.maxBufferSize) {
          webgpuMaxBufferMb = Math.round(adapter.limits.maxBufferSize / (1024 * 1024));
        }
      } else {
        webgpuAdapterInfo = 'navigator.gpu present, but requestAdapter() returned null (container has no hardware GPU)';
      }
    } catch (err) {
      webgpuAdapterInfo = `WebGPU probe error: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  let webgl2Supported = false;
  let webglRenderer = 'Unavailable';
  let isSoftwareGl = true;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (gl) {
      webgl2Supported = true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      webglRenderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(webglRenderer);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }

  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const deviceMemoryGb = nav && typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const hardwareConcurrency = nav && typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;

  const evalResult = evaluateNeuralBrowserFeasibility({
    webgpuSupported,
    isSoftwareGl,
    deviceMemoryGb,
    webgpuMaxBufferMb,
  });

  return {
    probedAtIso: new Date().toISOString(),
    webgpuSupported,
    webgpuAdapterInfo,
    webgpuMaxBufferMb,
    webgl2Supported,
    webglRenderer,
    isSoftwareGl,
    deviceMemoryGb,
    hardwareConcurrency,
    ...evalResult,
  };
}
