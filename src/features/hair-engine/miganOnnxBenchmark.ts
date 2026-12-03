/**
 * P4 — Opt-In Localized ROI MI-GAN ONNX Feasibility Benchmark Harness.
 *
 * STRICT HONESTY & COST RULES:
 * - Preserves the existing P4 proxy experiment (`LOCAL_PATCH_INPAINT_PROXY_NOT_REAL_MIGAN_WEIGHTS`).
 * - ZERO automatic model downloads (`autoDownload: false`) and ZERO paid API calls (`paidApiCalls: 0`).
 * - NEVER claims neural hair replacement capability (`neuralReplacementVerified: false`) until
 *   real MI-GAN ONNX weights actually execute on target hardware and pass visual QA.
 * - Clean-room specification only: uses Picsart-AI-Research/MI-GAN (MIT code + MIT weights),
 *   strictly avoiding any GPL-3.0 `inpaint-web` code reuse.
 */

export interface MiganOnnxModelSpec {
  modelId: string;
  repositoryUrl: string;
  recommendedArtifactName: string;
  codeLicense: string;
  weightsLicense: string;
  inpaintWebLicenseNote: string;
  approxSizeMbFp32: string;
  approxSizeMbFp16: string;
  inputResolution: string;
  expectedInputs: string[];
  expectedOutput: string;
  autoDownload: false;
  paidApiCalls: 0;
  executionProviders: string[];
  downloadInstructions: string;
}

export const MIGAN_ONNX_SPEC: MiganOnnxModelSpec = {
  modelId: 'picsart-migan-512-places2-onnx',
  repositoryUrl: 'https://github.com/Picsart-AI-Research/MI-GAN',
  recommendedArtifactName: 'migan_pipeline_v2.onnx',
  codeLicense: 'MIT License (Picsart-AI-Research/MI-GAN)',
  weightsLicense: 'MIT License (MI-GAN pre-trained weights; LICENSE-WEIGHTS)',
  inpaintWebLicenseNote:
    'Inpaint-Web (github.com/lxfater/inpaint-web) is GPL-3.0 copyleft; Iconify uses a clean-room ONNX harness and NEVER copies GPL-3.0 code.',
  approxSizeMbFp32: '~28–30 MB (FP32 ONNX)',
  approxSizeMbFp16: '~14–16 MB (FP16 quantized ONNX)',
  inputResolution: 'Dynamic dimensions; 512×512 synthetic fixture only. ONNX pipeline crops/resizes internally.',
  expectedInputs: ['image: uint8[1,3,H,W]', 'mask: uint8[1,1,H,W] (0=hole, 255=known)'],
  expectedOutput: 'uint8[1,3,H,W], known region preserved',
  autoDownload: false,
  paidApiCalls: 0,
  executionProviders: ['webgpu', 'wasm'],
  downloadInstructions:
    'Export or download MIT-licensed migan_pipeline_v2.onnx locally from Picsart-AI-Research/MI-GAN, then select the .onnx file below to run an opt-in localized ROI inference benchmark on your device GPU.',
};

export interface MiganBenchmarkStatusReport {
  status:
    | 'AWAITING_OPT_IN_ONNX_FILE'
    | 'FILE_SELECTED_RUNTIME_OR_EVIDENCE_MISSING'
    | 'EXECUTED_ONNX_SYNTHETIC_SMOKE';
  neuralReplacementVerified: boolean;
  fileName: string | null;
  fileSizeMb: number | null;
  webgpuAvailable: boolean;
  executionProvider: 'none' | 'webgpu' | 'wasm';
  inferenceLatencyMs: number | null;
  jsHeapDeltaMb: number | null;
  note: string;
}

/**
 * Pure validator for MI-GAN ONNX opt-in benchmark readiness (unit-tested in Node).
 */
export function evaluateMiganBenchmarkReadiness(input: {
  fileName: string | null;
  fileSizeBytes: number;
  webgpuAvailable: boolean;
  onnxRuntimeAvailable: boolean;
  measuredInferenceMs: number | null;
  outputValidated?: boolean;
  requestedProvider?: 'webgpu' | 'wasm';
}): MiganBenchmarkStatusReport {
  if (!input.fileName || input.fileSizeBytes <= 0) {
    return {
      status: 'AWAITING_OPT_IN_ONNX_FILE',
      neuralReplacementVerified: false,
      fileName: null,
      fileSizeMb: null,
      webgpuAvailable: input.webgpuAvailable,
      executionProvider: 'none',
      inferenceLatencyMs: null,
      jsHeapDeltaMb: null,
      note: 'No local MI-GAN .onnx weights loaded. Proxy experiment remains active for ROI geometry & reprojection testing only (autoDownload=false, paidApiCalls=0).',
    };
  }

  const fileSizeMb = Number((input.fileSizeBytes / (1024 * 1024)).toFixed(2));
  if (!input.onnxRuntimeAvailable || input.measuredInferenceMs === null || !Number.isFinite(input.measuredInferenceMs) || input.measuredInferenceMs <= 0 || !input.outputValidated) {
    return {
      status: 'FILE_SELECTED_RUNTIME_OR_EVIDENCE_MISSING',
      neuralReplacementVerified: false,
      fileName: input.fileName,
      fileSizeMb,
      webgpuAvailable: input.webgpuAvailable,
      executionProvider: 'none',
      inferenceLatencyMs: null,
      jsHeapDeltaMb: null,
      note: 'Local file selected; model identity, runtime or output evidence not verified. No neural replacement claim.',
    };
  }

  return {
    status: 'EXECUTED_ONNX_SYNTHETIC_SMOKE',
    neuralReplacementVerified: false, // Still requires human visual QA on reconstructed seams/hairline
    fileName: input.fileName,
    fileSizeMb,
    webgpuAvailable: input.webgpuAvailable,
    executionProvider: input.requestedProvider ?? 'none',
    inferenceLatencyMs: Number(input.measuredInferenceMs.toFixed(2)),
    jsHeapDeltaMb: null,
    note: 'Synthetic nonempty-hole ONNX smoke completed; model identity, provider placement and real hair removal remain unverified.',
  };
}

/**
 * Opt-in local `.onnx` file inspector & benchmark entry point (never auto-fetches remote weights).
 */
/** Synthetic nonempty ROI; upstream convention 255=known, 0=hole. */
export function buildMiganSmokeFixture(size=512) {
  if(!Number.isInteger(size)||size<16||size>1024)throw new Error('Invalid fixture size');
  const n=size*size,image=new Uint8Array(n*3),mask=new Uint8Array(n);
  mask.fill(255);
  let holePixels=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x;
    const hole=x>=Math.floor(size*.4)&&x<Math.floor(size*.6)&&y>=Math.floor(size*.35)&&y<Math.floor(size*.65);
    if(hole){mask[i]=0;holePixels++;}
    image[i]=hole?15:Math.round(90+x*110/(size-1));
    image[n+i]=hole?20:Math.round(100+y*100/(size-1));
    image[2*n+i]=hole?25:170;
  }
  return {size,image,mask,holePixels};
}
export function validateMiganSmokeOutput(fixture:ReturnType<typeof buildMiganSmokeFixture>,output:unknown):boolean{
  const tensor=output as {data?:unknown;dims?:readonly number[]}|null;
  if(!tensor||!(tensor.data instanceof Uint8Array)||tensor.dims?.join(',')!==[1,3,fixture.size,fixture.size].join(',')||tensor.data.length!==fixture.image.length)return false;
  let changedHole=false;const n=fixture.mask.length;
  for(let i=0;i<tensor.data.length;i++){
    if(tensor.data[i]!==fixture.image[i]){
      if(fixture.mask[i%n]===255)return false;
      changedHole=true;
    }
  }
  return changedHole;
}

export async function inspectOptInLocalMiganOnnxFile(
  file: File,
  webgpuAvailable: boolean
): Promise<MiganBenchmarkStatusReport> {
  // Inspect first bytes to confirm non-empty binary payload without uploading anywhere
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (head.byteLength < 8) {
    return evaluateMiganBenchmarkReadiness({
      fileName: null,
      fileSizeBytes: 0,
      webgpuAvailable,
      onnxRuntimeAvailable: false,
      measuredInferenceMs: null,
    });
  }

  // Check if global `ort` (onnxruntime-web) was explicitly loaded by developer
  const ortGlobal = (
    globalThis as unknown as {
      ort?: {
        InferenceSession?: {
          create: (
            buf: ArrayBuffer,
            opts: { executionProviders: string[] }
          ) => Promise<{
            inputNames: string[];
            run: (feeds: Record<string, unknown>) => Promise<Record<string, unknown>>;
            release?: () => Promise<void>;
          }>;
        };
        Tensor?: new (type: string, data: Uint8Array, dims: number[]) => unknown;
      };
    }
  ).ort;

  if (!ortGlobal?.InferenceSession || !ortGlobal?.Tensor) {
    return evaluateMiganBenchmarkReadiness({
      fileName: file.name,
      fileSizeBytes: file.size,
      webgpuAvailable,
      onnxRuntimeAvailable: false,
      measuredInferenceMs: null,
    });
  }

  const provider = webgpuAvailable ? 'webgpu' : 'wasm';
  const buf = await file.arrayBuffer();
  const session = await ortGlobal.InferenceSession.create(buf, {
    executionProviders: [provider],
  });
  try {
    if(session.inputNames.length!==2||!session.inputNames.includes('image')||!session.inputNames.includes('mask'))
      throw new Error('Unexpected ONNX input names; expected image and mask');
    const fixture=buildMiganSmokeFixture();
    const feeds:Record<string,unknown>={
      image:new ortGlobal.Tensor('uint8',fixture.image,[1,3,fixture.size,fixture.size]),
      mask:new ortGlobal.Tensor('uint8',fixture.mask,[1,1,fixture.size,fixture.size]),
    };
    let outputs:Record<string,unknown>={};
    try {
      const t0=performance.now();
      outputs=await session.run(feeds);
      const elapsedMs=performance.now()-t0;
      const tensors=Object.values(outputs);
      return evaluateMiganBenchmarkReadiness({fileName:file.name,fileSizeBytes:file.size,webgpuAvailable,onnxRuntimeAvailable:true,
        measuredInferenceMs:elapsedMs,outputValidated:tensors.length===1&&validateMiganSmokeOutput(fixture,tensors[0]),requestedProvider:provider});
    } finally {
      for(const tensor of [...Object.values(outputs),...Object.values(feeds)]) (tensor as {dispose?:()=>void})?.dispose?.();
    }
  } finally {await session.release?.();}
}
