import type {
  CompositingIdentityAuditResult,
  PercentileStats,
} from './benchmarkMetrics';
import type {
  BeardRegionWeights,
  FacialHairPixelExclusionAudit,
  FacialHairPresetId,
} from './facialHairMaterial';
import type { FacialHairViewMode } from './FacialHairRenderer';
import type { InferenceResolutionPreset, TrackingSchedulerConfig } from './trackingScheduler';

/**
 * Common ARProvider abstraction decoupling Iconify's social network & Character DNA
 * from the underlying real-time AR engine (Native MediaPipe+Three.js, Snap Camera Kit, DeepAR).
 */

export type ARProviderId = 'native-webgl' | 'snap-camera-kit' | 'deepar-web';

export type ARBenchmarkEffectId =
  | 'zelensky-beard-uv'
  | 'full-beard-uv'
  | 'no-filter-identity';

export type NativeShaderViewMode = FacialHairViewMode;

export type ARProviderStatus =
  | 'uninitialized'
  | 'initializing'
  | 'ready'
  | 'blocked_credentials'
  | 'blocked_license'
  | 'error';

export interface ARProviderRenderOptions {
  mirrored: boolean;
  beardDensity: number; // 0.35 .. 1.35
  saltPepperMix: number; // 0.0 .. 0.45
  skinLightingTransfer: number; // 0.0 .. 1.0
  apparentLength: number; // 0.5 .. 1.6
  edgeSoftness: number; // 0.6 .. 1.6
  normalMapStrength: number; // 0.0 .. 1.0
  shaderViewMode: NativeShaderViewMode;
  regionWeights?: Partial<BeardRegionWeights>;
}

export interface ARProviderInitConfig {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  mirrored: boolean;
  /** Optional live MediaStream for SDKs that ingest webcam streams directly */
  mediaStream?: MediaStream | null;
  /** Optional explicit MediaPipe delegate override for controlled CPU vs GPU experiments */
  preferredDelegate?: 'AUTO' | 'GPU' | 'CPU';
  /** Optional tracking scheduler configuration */
  schedulerConfig?: Partial<TrackingSchedulerConfig>;
}

export interface ARProviderInitResult {
  status: ARProviderStatus;
  initTimeMs: number;
  sdkVersion: string;
  webglRenderer: string;
  isSoftwareWebGL: boolean;
  delegateUsed?: 'GPU' | 'CPU' | 'none';
  timerQuerySupported?: boolean;
  blockerReason?: string;
  blockerChecklist?: string[];
  details?: string;
}

export interface ARFrameInput {
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  timestampMs: number;
  /** Whether a new camera media frame arrived since last render tick */
  hasNewCameraFrame?: boolean;
  isStaticFixture?: boolean;
  /** Cache key for static portrait fixtures so slider/debug tweaks re-render WebGL without re-running inference */
  staticCacheKey?: string;
  /** Force running fresh inference even on static fixtures (used by controlled latency sweeps) */
  forceInference?: boolean;
}

export interface ARFrameTelemetry {
  providerId: ARProviderId;
  frameTimestampMs: number;
  faceDetected: boolean;
  /** True if inference executed on this render tick (vs. temporally interpolated/cached) */
  inferenceExecuted?: boolean;
  /** Per-inference latency in ms (null when frame reused cached/interpolated landmarks) */
  trackingLatencyMs: number;
  /** CPU-side WebGL draw submission time in ms (NOT GPU completion time) */
  renderLatencyMs: number;
  /** Actual GPU execution time via EXT_disjoint_timer_query_webgl2, or null when unsupported */
  gpuCompletionMs?: number | null;
  /** End-to-end camera frame -> render submit latency in ms */
  totalFrameLatencyMs: number;
  /**
   * Coordinate transformation round-trip consistency error (px).
   * NOTE: Verifies clip-space mapping consistency against MediaPipe input landmarks ONLY —
   * NOT independent anatomical alignment accuracy against ground-truth human anatomy.
   */
  alignmentErrorPx: number;
  /** Frame-to-frame RMS landmark jitter in pixels (0 on static frames) */
  trackingJitterPx: number;
  /** True only when pixel-area raster audit confirms 0.000% overlap across lips, mouth, nostrils, eyes & forehead */
  lipClearanceVerified: boolean;
  /** Independent pixel-area exclusion audit of the actual 1024x1024 rasterized beard texture */
  pixelAudit?: FacialHairPixelExclusionAudit | null;
  headPose: {
    yawDeg: number;
    pitchDeg: number;
    rollDeg: number;
  };
  expressions: {
    jawOpen: number;
    mouthSmile: number;
    mouthPucker: number;
  };
  /** Chromium JS heap ONLY (excludes WASM linear heap & GPU VRAM); null on unsupported browsers */
  memoryUsedMb: number | null;
  /** Estimated RGBA8 texture memory allocated by FacialHairRenderer (MB) */
  estimatedTextureGpuMb?: number;
  schedulerInfo?: {
    delegate: 'GPU' | 'CPU';
    inferenceMaxDim: InferenceResolutionPreset;
    currentStride: number;
    droppedStaleFrames: number;
  };
  activeVertexCount: number;
  activeTriangleCount: number;
}

export interface InferenceExperimentRow {
  delegateRequested: 'GPU' | 'CPU';
  delegateActual: 'GPU' | 'CPU';
  inferenceMaxDim: InferenceResolutionPreset;
  inputDimensions: string;
  sampleCount: number;
  inferenceMs: PercentileStats;
  renderSubmitMs: PercentileStats;
  effectiveTrackingFps: number;
  faceDetectedRatePct: number;
  environmentClass: 'software_swiftshader' | 'hardware_accelerated';
  notes: string;
}

export interface ARProviderCapabilityReport {
  id: ARProviderId;
  displayName: string;
  sdkPackage: string;
  architecture: string;
  licenseModel: string;
  webCompatibility: string;
  supportedFeatures: Array<{
    feature: string;
    status: 'supported' | 'partial' | 'unsupported' | 'external_studio';
    notes: string;
  }>;
  setupRequirements: string[];
  knownBlockers: string[];
}

export interface ARProvider {
  readonly id: ARProviderId;
  readonly displayName: string;
  getCapabilityReport(): ARProviderCapabilityReport;
  initialize(config: ARProviderInitConfig): Promise<ARProviderInitResult>;
  applyEffect(effectId: ARBenchmarkEffectId): Promise<void>;
  setMirrored(mirrored: boolean): void;
  setRenderOptions(opts: Partial<ARProviderRenderOptions>): void;
  renderSourceFrame(input: ARFrameInput): Promise<ARFrameTelemetry>;
  resize(width: number, height: number): void;
  dispose(): Promise<void>;
  /** Optional Native V2 capability hooks */
  setSchedulerConfig?(cfg: Partial<TrackingSchedulerConfig>): void;
  runCompositingIdentityAudit?(input: {
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    mirrored: boolean;
  }): CompositingIdentityAuditResult | null;
  runInferenceExperimentSweep?(input: {
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    samplesPerConfig?: number;
  }): Promise<InferenceExperimentRow[]>;
  runSustainedBenchmarkSuite?(input: {
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    framesPerRepeat: number;
    repeats: number;
    minDurationMs?: number;
    testWorkerOffload?: boolean;
    onProgress?: (msg: string) => void;
    signal?: AbortSignal;
  }): Promise<import('./benchmarkMetrics').SustainedBenchmarkConfigRow[]>;
  runScreenSpaceFacialHairAudit?(input: {
    scenarioId: string;
    scenarioLabel: string;
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    mirrored: boolean;
    rollDeg?: number;
  }): Promise<import('./benchmarkMetrics').ScreenSpaceFacialHairAuditResult>;
  getLastLandmarks?(): import('../face-tracking/facePoseMath').NormalizedLandmark[] | null;
  getActivePresetId?(): FacialHairPresetId;
}

export interface ARBenchmarkSummaryRow {
  providerId: ARProviderId;
  status: ARProviderStatus;
  initTimeMs: number | null;
  measuredFps: number | null;
  avgTrackingMs: number | null;
  avgRenderMs: number | null;
  avgTotalLatencyMs: number | null;
  cpuBudgetPct: number | null;
  alignmentErrorPx: number | null;
  trackingJitterPx: number | null;
  memoryUsedMb: number | null;
  webglRenderer: string;
  blockerReason?: string;
}
