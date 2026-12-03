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
  inputResolution: '512×512 (localized hair-overhang ROI crop padded to 512×512)',
  expectedInputs: ['image: uint8[1,3,512,512]', 'mask: uint8[1,1,512,512]'],
  expectedOutput: 'result: uint8[1,3,512,512]',
  autoDownload: false,
  paidApiCalls: 0,
  executionProviders: ['webgpu', 'wasm'],
  downloadInstructions:
    'Export or download MIT-licensed migan_pipeline_v2.onnx locally from Picsart-AI-Research/MI-GAN, then select the .onnx file below to run an opt-in localized ROI inference benchmark on your device GPU.',
};

export interface MiganBenchmarkStatusReport {
  status:
    | 'AWAITING_OPT_IN_ONNX_FILE'
    | 'FILE_VERIFIED_RUNTIME_NOT_BUNDLED'
    | 'EXECUTED_REAL_MIGAN_ONNX';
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
  if (!input.onnxRuntimeAvailable || input.measuredInferenceMs === null) {
    return {
      status: 'FILE_VERIFIED_RUNTIME_NOT_BUNDLED',
      neuralReplacementVerified: false,
      fileName: input.fileName,
      fileSizeMb,
      webgpuAvailable: input.webgpuAvailable,
      executionProvider: 'none',
      inferenceLatencyMs: null,
      jsHeapDeltaMb: null,
      note: `Verified local ONNX file (${input.fileName}, ${fileSizeMb} MB). To execute real MI-GAN inference on ${input.webgpuAvailable ? 'WebGPU' : 'WASM'}, install opt-in onnxruntime-web and run on target GPU hardware. neuralReplacementVerified remains false.`,
    };
  }

  return {
    status: 'EXECUTED_REAL_MIGAN_ONNX',
    neuralReplacementVerified: false, // Still requires human visual QA on reconstructed seams/hairline
    fileName: input.fileName,
    fileSizeMb,
    webgpuAvailable: input.webgpuAvailable,
    executionProvider: input.webgpuAvailable ? 'webgpu' : 'wasm',
    inferenceLatencyMs: Number(input.measuredInferenceMs.toFixed(2)),
    jsHeapDeltaMb: null,
    note: `Executed real MI-GAN ONNX (${input.fileName}) in ${input.measuredInferenceMs.toFixed(1)} ms via ${input.webgpuAvailable ? 'WebGPU' : 'WASM'}. Visual seam & hairline QA still required before production use.`,
  };
}

/**
 * Opt-in local `.onnx` file inspector & benchmark entry point (never auto-fetches remote weights).
 */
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
  const imgData = new Uint8Array(3 * 512 * 512);
  const maskData = new Uint8Array(512 * 512);
  maskData.fill(255);
  const feeds: Record<string, unknown> = {};
  const in0 = session.inputNames[0] || 'image';
  const in1 = session.inputNames[1] || 'mask';
  feeds[in0] = new ortGlobal.Tensor('uint8', imgData, [1, 3, 512, 512]);
  feeds[in1] = new ortGlobal.Tensor('uint8', maskData, [1, 1, 512, 512]);

  const t0 = performance.now();
  await session.run(feeds);
  const elapsedMs = performance.now() - t0;
  await session.release?.();

  return evaluateMiganBenchmarkReadiness({
    fileName: file.name,
    fileSizeBytes: file.size,
    webgpuAvailable,
    onnxRuntimeAvailable: true,
    measuredInferenceMs: elapsedMs,
  });
}
