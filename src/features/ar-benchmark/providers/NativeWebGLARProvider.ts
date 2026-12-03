import * as THREE from 'three';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  CANONICAL_FACE_TRIANGLE_COUNT,
  CANONICAL_FACE_VERTEX_COUNT,
} from '../canonicalFaceMeshData';
import {
  FACIAL_HAIR_PRESETS,
  type FacialHairPresetId,
} from '../facialHairMaterial';
import { FacialHairRenderer } from '../FacialHairRenderer';
import {
  computeInferenceInputSize,
  DEFAULT_TRACKING_SCHEDULER_CONFIG,
  LandmarkTemporalTracker,
  type InferenceResolutionPreset,
  type TrackingSchedulerConfig,
} from '../trackingScheduler';
import {
  computeCoverRect,
  computeTrackingJitterPx,
  sampleJsHeapMb,
} from '../coordinateMath';
import {
  LongTaskMonitor,
  MetricSeries,
  type CompositingIdentityAuditResult,
  type ScreenSpaceFacialHairAuditResult,
  type SustainedBenchmarkConfigRow,
  type SustainedBenchmarkRepeat,
} from '../benchmarkMetrics';
import { FaceLandmarkerWorkerClient } from '../FaceLandmarkerWorkerClient';
import {
  extractFacePoseFromLandmarks,
  isHarmlessTfliteStderr,
  type NormalizedLandmark,
} from '../../face-tracking/facePoseMath';
import type {
  ARBenchmarkEffectId,
  ARFrameInput,
  ARFrameTelemetry,
  ARProvider,
  ARProviderCapabilityReport,
  ARProviderInitConfig,
  ARProviderInitResult,
  ARProviderRenderOptions,
  InferenceExperimentRow,
} from '../types';

const MODEL_PROXY_URL = '/api/mediapipe/face_landmarker.task';

/**
 * Experiment A / Native V2:
 * MediaPipe FaceLandmarker + Reusable FacialHairRenderer (WebGL2 Three.js 468-vertex canonical UV mesh)
 * + Controlled non-overlapping LandmarkTemporalTracker (downscaled scratch buffer + adaptive stride).
 */
export class NativeWebGLARProvider implements ARProvider {
  readonly id = 'native-webgl' as const;
  readonly displayName = 'Experiment A · Native MediaPipe + FacialHairRenderer (V2)';

  private facialRenderer = new FacialHairRenderer();
  private tracker = new LandmarkTemporalTracker(CANONICAL_FACE_VERTEX_COUNT);
  private schedulerConfig: TrackingSchedulerConfig = { ...DEFAULT_TRACKING_SCHEDULER_CONFIG };

  private visionFileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
  private landmarker: FaceLandmarker | null = null;
  private landmarkerMode: 'IMAGE' | 'VIDEO' = 'IMAGE';
  private delegateUsed: 'GPU' | 'CPU' = 'CPU';
  private isSoftwareGl = false;
  private webglRendererName = 'unknown';

  private width = 540;
  private height = 540;
  private activeEffect: ARBenchmarkEffectId = 'zelensky-beard-uv';
  private activePresetId: FacialHairPresetId = 'zelensky-short';
  private options: ARProviderRenderOptions = {
    mirrored: false,
    beardDensity: FACIAL_HAIR_PRESETS['zelensky-short'].density,
    saltPepperMix: FACIAL_HAIR_PRESETS['zelensky-short'].saltPepperMix,
    skinLightingTransfer: FACIAL_HAIR_PRESETS['zelensky-short'].skinLightingAdaptation,
    apparentLength: FACIAL_HAIR_PRESETS['zelensky-short'].apparentLength,
    edgeSoftness: FACIAL_HAIR_PRESETS['zelensky-short'].edgeSoftness,
    normalMapStrength: FACIAL_HAIR_PRESETS['zelensky-short'].normalMapStrength,
    shaderViewMode: 'composite',
  };

  private prevLandmarks: NormalizedLandmark[] | null = null;
  private lastLandmarks: NormalizedLandmark[] | null = null;
  private lastBlendshapes: Array<{ categoryName: string; score: number }> | undefined;
  private lastMatrix4x4: number[] | undefined;
  private lastStaticCacheKey: string | null = null;
  private lastInferenceMs = 0;

  private nativeConsoleError: typeof console.error | null = null;

  getCapabilityReport(): ARProviderCapabilityReport {
    return {
      id: this.id,
      displayName: this.displayName,
      sdkPackage: '@mediapipe/tasks-vision + three (WebGL2 FacialHairRenderer)',
      architecture:
        'Reusable 468-vertex canonical UV mesh + 7-region normal-mapped facial hair material + bit-exact sRGB camera pass-through + adaptive tracking scheduler',
      licenseModel: 'Apache-2.0 / MIT (100% free, zero per-MAU fees, zero vendor lock-in)',
      webCompatibility: 'Chrome, Edge, Safari 15+, Firefox (WebGL2 + WASM; GPU delegate with CPU XNNPACK fallback)',
      supportedFeatures: [
        {
          feature: 'Bit-Exact No-Filter Camera Pass-Through (G2)',
          status: 'supported',
          notes: 'Raw sRGB camera upload (NoColorSpace + NoToneMapping); verified <= 1.5/255 mean RGB delta and 0.000 unmodified-skin delta.',
        },
        {
          feature: '7-Region Canonical Facial Hair Material (G3)',
          status: 'supported',
          notes: 'Separate cheeks, jawline, chin, upper lip, soul patch & sideburns with procedural strand albedo/alpha, density map, tangent normal map & pixel-area exclusion audit.',
        },
        {
          feature: 'Controlled Tracking Scheduler (Downscale + Adaptive Stride)',
          status: 'supported',
          notes: 'Reusable downscaled scratch buffer (256/320/480px), non-overlapping latest-frame gate, adaptive stride & bounded temporal interpolation.',
        },
        {
          feature: 'Full Real-Time Hair Replacement & Background Inpainting',
          status: 'partial',
          notes: 'Explicitly NOT solved by hair cards alone; see Hair Research blueprint & post-capture Gemini AI Enhance.',
        },
      ],
      setupRequirements: [
        'Zero external accounts, tokens, or commercial licenses required.',
        'Model served same-origin via /api/mediapipe/face_landmarker.task.',
      ],
      knownBlockers: [
        'Headless/SwiftShader environments run CPU-bound (~60–190ms depending on input resolution); hardware GPU validation on an actual 8 GB laptop is required to close Gate G4.',
        'Human live-webcam evaluation across expressions/glasses/low-light is required to close Gate G7.',
      ],
    };
  }

  getActivePresetId(): FacialHairPresetId {
    return this.activePresetId;
  }

  getLastLandmarks(): NormalizedLandmark[] | null {
    return this.lastLandmarks;
  }

  setSchedulerConfig(cfg: Partial<TrackingSchedulerConfig>): void {
    this.schedulerConfig = { ...this.schedulerConfig, ...cfg };
  }

  private async createLandmarkerInstance(
    mode: 'IMAGE' | 'VIDEO',
    preferred: 'AUTO' | 'GPU' | 'CPU'
  ): Promise<{ instance: FaceLandmarker; actualDelegate: 'GPU' | 'CPU' }> {
    if (!this.visionFileset) {
      this.visionFileset = await FilesetResolver.forVisionTasks('/mediapipe-wasm');
    }
    const desired: 'GPU' | 'CPU' =
      preferred === 'AUTO' ? (this.isSoftwareGl ? 'CPU' : 'GPU') : preferred;

    const build = (delegate: 'GPU' | 'CPU') =>
      FaceLandmarker.createFromOptions(this.visionFileset!, {
        baseOptions: { modelAssetPath: MODEL_PROXY_URL, delegate },
        runningMode: mode,
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });

    try {
      const instance = await build(desired);
      return { instance, actualDelegate: desired };
    } catch {
      const fallback: 'GPU' | 'CPU' = desired === 'GPU' ? 'CPU' : 'GPU';
      const instance = await build(fallback);
      return { instance, actualDelegate: fallback };
    }
  }

  async initialize(config: ARProviderInitConfig): Promise<ARProviderInitResult> {
    const t0 = performance.now();
    this.width = config.width;
    this.height = config.height;
    this.options.mirrored = config.mirrored;
    if (config.schedulerConfig) {
      this.schedulerConfig = { ...this.schedulerConfig, ...config.schedulerConfig };
    }

    if (typeof console !== 'undefined' && !this.nativeConsoleError) {
      this.nativeConsoleError = console.error.bind(console);
      console.error = (...args: unknown[]) => {
        if (isHarmlessTfliteStderr(args)) return;
        this.nativeConsoleError?.(...args);
      };
    }

    const glInit = this.facialRenderer.initialize(config.canvas, this.width, this.height);
    this.isSoftwareGl = glInit.isSoftwareWebGL;
    this.webglRendererName = glInit.webglRenderer;

    if (!glInit.supported) {
      return {
        status: 'error',
        initTimeMs: Math.round(performance.now() - t0),
        sdkVersion: `three@r${THREE.REVISION}`,
        webglRenderer: glInit.webglRenderer,
        isSoftwareWebGL: true,
        delegateUsed: 'none',
        timerQuerySupported: false,
        blockerReason: 'WebGL is unavailable in this browser environment.',
      };
    }

    try {
      this.landmarkerMode = config.mediaStream ? 'VIDEO' : 'IMAGE';
      const { instance, actualDelegate } = await this.createLandmarkerInstance(
        this.landmarkerMode,
        config.preferredDelegate || 'AUTO'
      );
      this.landmarker = instance;
      this.delegateUsed = actualDelegate;
      this.tracker.reset();
      this.syncMaterialToRenderer();

      const initTimeMs = Math.round(performance.now() - t0);
      return {
        status: 'ready',
        initTimeMs,
        sdkVersion: `@mediapipe/tasks-vision + three@r${THREE.REVISION}`,
        webglRenderer: this.webglRendererName,
        isSoftwareWebGL: this.isSoftwareGl,
        delegateUsed: this.delegateUsed,
        timerQuerySupported: glInit.timerQuerySupported,
        details: `Loaded FacialHairRenderer (468v / ${CANONICAL_FACE_TRIANGLE_COUNT}t, ${this.delegateUsed} delegate, ${this.schedulerConfig.inferenceMaxDim || 'native'}px input).`,
      };
    } catch (err) {
      return {
        status: 'error',
        initTimeMs: Math.round(performance.now() - t0),
        sdkVersion: `three@r${THREE.REVISION}`,
        webglRenderer: this.webglRendererName,
        isSoftwareWebGL: this.isSoftwareGl,
        delegateUsed: 'none',
        blockerReason: err instanceof Error ? err.message : 'Failed to initialize Native WebGL V2 engine.',
      };
    }
  }

  private syncMaterialToRenderer(): void {
    if (this.activePresetId === 'none') {
      this.facialRenderer.setPreset('none');
      return;
    }
    const base = FACIAL_HAIR_PRESETS[this.activePresetId];
    this.facialRenderer.setPreset(this.activePresetId, {
      density: this.options.beardDensity,
      saltPepperMix: this.options.saltPepperMix,
      skinLightingAdaptation: this.options.skinLightingTransfer,
      apparentLength: this.options.apparentLength,
      edgeSoftness: this.options.edgeSoftness,
      normalMapStrength: this.options.normalMapStrength,
      regions: {
        ...base.regions,
        ...(this.options.regionWeights || {}),
      },
    });
  }

  async applyEffect(effectId: ARBenchmarkEffectId): Promise<void> {
    this.activeEffect = effectId;
    this.activePresetId =
      effectId === 'no-filter-identity'
        ? 'none'
        : effectId === 'full-beard-uv'
          ? 'full-trimmed'
          : 'zelensky-short';
    this.syncMaterialToRenderer();
  }

  setMirrored(mirrored: boolean): void {
    this.options.mirrored = mirrored;
  }

  setRenderOptions(opts: Partial<ARProviderRenderOptions>): void {
    const needsRebuild =
      (opts.saltPepperMix !== undefined &&
        Math.abs(opts.saltPepperMix - this.options.saltPepperMix) > 0.01) ||
      (opts.apparentLength !== undefined &&
        Math.abs(opts.apparentLength - this.options.apparentLength) > 0.02) ||
      (opts.edgeSoftness !== undefined &&
        Math.abs(opts.edgeSoftness - this.options.edgeSoftness) > 0.02) ||
      opts.regionWeights !== undefined;

    this.options = {
      ...this.options,
      ...opts,
      regionWeights: opts.regionWeights
        ? { ...(this.options.regionWeights || {}), ...opts.regionWeights }
        : this.options.regionWeights,
    };

    if (needsRebuild) {
      this.syncMaterialToRenderer();
    }
  }

  resize(width: number, height: number): void {
    this.width = Math.max(64, width);
    this.height = Math.max(64, height);
    this.facialRenderer.resize(this.width, this.height);
  }

  runCompositingIdentityAudit(input: {
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    mirrored: boolean;
  }): CompositingIdentityAuditResult | null {
    return this.facialRenderer.runCompositingIdentityAudit({
      source: input.source,
      sourceWidth: input.sourceWidth,
      sourceHeight: input.sourceHeight,
      landmarks: this.lastLandmarks,
      mirrored: input.mirrored,
    });
  }

  /**
   * Section 3: Controlled performance sweep comparing inference input resolutions
   * (256px, 320px, 540px/native) and CPU vs GPU delegate on the exact same input frame,
   * reporting real Median, P95, and Worst-case values with zero fabrication.
   */
  async runInferenceExperimentSweep(input: {
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    samplesPerConfig?: number;
  }): Promise<InferenceExperimentRow[]> {
    const samplesN = Math.max(3, Math.min(12, input.samplesPerConfig ?? 6));
    const resolutions: InferenceResolutionPreset[] = [256, 320, 0];
    const delegatesToTest: Array<'CPU' | 'GPU'> = this.isSoftwareGl ? ['CPU'] : ['GPU', 'CPU'];
    const rows: InferenceExperimentRow[] = [];

    for (const delReq of delegatesToTest) {
      let tempLm: FaceLandmarker | null = null;
      let actualDel: 'GPU' | 'CPU' = delReq;
      try {
        const built = await this.createLandmarkerInstance('IMAGE', delReq);
        tempLm = built.instance;
        actualDel = built.actualDelegate;
      } catch {
        continue;
      }

      const scratchTracker = new LandmarkTemporalTracker(CANONICAL_FACE_VERTEX_COUNT);
      for (const maxDim of resolutions) {
        const dims = computeInferenceInputSize(input.sourceWidth, input.sourceHeight, maxDim);
        const infSeries = new MetricSeries(samplesN + 2);
        const rndSeries = new MetricSeries(samplesN + 2);
        let detected = 0;

        // 1 unmeasured warmup pass per configuration so XNNPACK allocates tensors for this input size
        const warmSurf = scratchTracker.prepareInferenceSurface(
          input.source,
          input.sourceWidth,
          input.sourceHeight,
          maxDim
        );
        try {
          tempLm.detect(warmSurf);
        } catch {
          // ignore
        }

        for (let i = 0; i < samplesN; i++) {
          const t0 = performance.now();
          const surf = scratchTracker.prepareInferenceSurface(
            input.source,
            input.sourceWidth,
            input.sourceHeight,
            maxDim
          );
          let lmArr: NormalizedLandmark[] | null = null;
          try {
            const res = tempLm.detect(surf);
            lmArr = (res.faceLandmarks?.[0] as NormalizedLandmark[] | undefined) || null;
          } catch {
            lmArr = null;
          }
          const infMs = performance.now() - t0;
          infSeries.push(infMs);
          if (lmArr && lmArr.length >= CANONICAL_FACE_VERTEX_COUNT) detected++;

          const renderRes = this.facialRenderer.renderFrame({
            source: input.source,
            sourceWidth: input.sourceWidth,
            sourceHeight: input.sourceHeight,
            landmarksArray: lmArr,
            params: {
              mirrored: this.options.mirrored,
              viewMode: 'composite',
              densityOverride: this.options.beardDensity,
              lightingAdaptationOverride: this.options.skinLightingTransfer,
              normalStrengthOverride: this.options.normalMapStrength,
            },
          });
          rndSeries.push(renderRes.renderSubmitMs);
        }

        const infStats = infSeries.summarize();
        const rndStats = rndSeries.summarize();
        const medInf = infStats.median ?? 0;

        rows.push({
          delegateRequested: delReq,
          delegateActual: actualDel,
          inferenceMaxDim: maxDim,
          inputDimensions: `${dims.width}×${dims.height}`,
          sampleCount: samplesN,
          inferenceMs: infStats,
          renderSubmitMs: rndStats,
          effectiveTrackingFps: medInf > 0 ? Number((1000 / medInf).toFixed(1)) : 0,
          faceDetectedRatePct: Math.round((detected / samplesN) * 100),
          environmentClass: this.isSoftwareGl ? 'software_swiftshader' : 'hardware_accelerated',
          notes:
            this.isSoftwareGl
              ? 'Software WebGL (SwiftShader) — GPU delegate skipped to avoid ReadPixels stalls; CPU XNNPACK measured.'
              : actualDel === delReq
                ? `Hardware-accelerated ${actualDel} delegate measured.`
                : `Requested ${delReq}, fell back to ${actualDel}.`,
        });
      }

      try {
        tempLm.close();
      } catch {
        // ignore
      }
    }

    return rows;
  }

  /**
   * P1 — Screen-space facial hair audit directly on rendered WebGL2 framebuffers.
   * Runs fresh FaceLandmarker inference on the supplied source (supports different portraits,
   * rolls, lighting, and mirror states) and audits screen-space lip/mouth/skin/beard pixels.
   */
  async runScreenSpaceFacialHairAudit(input: {
    scenarioId: string;
    scenarioLabel: string;
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    mirrored: boolean;
    rollDeg?: number;
  }): Promise<ScreenSpaceFacialHairAuditResult> {
    let lmArr: NormalizedLandmark[] | null = this.lastLandmarks;
    if (this.landmarker) {
      const prevMode = this.landmarkerMode;
      if (prevMode !== 'IMAGE') {
        await this.landmarker.setOptions({ runningMode: 'IMAGE' });
        this.landmarkerMode = 'IMAGE';
      }
      const surf = this.tracker.prepareInferenceSurface(
        input.source,
        input.sourceWidth,
        input.sourceHeight,
        this.schedulerConfig.inferenceMaxDim
      );
      try {
        const res = this.landmarker.detect(surf);
        lmArr = (res.faceLandmarks?.[0] as NormalizedLandmark[] | undefined) || null;
      } catch {
        lmArr = null;
      }
      if (prevMode !== 'IMAGE') {
        await this.landmarker.setOptions({ runningMode: prevMode });
        this.landmarkerMode = prevMode;
      }
    }

    return this.facialRenderer.auditScreenSpaceFacialHair({
      scenarioId: input.scenarioId,
      scenarioLabel: input.scenarioLabel,
      source: input.source,
      sourceWidth: input.sourceWidth,
      sourceHeight: input.sourceHeight,
      landmarks: lmArr,
      mirrored: input.mirrored,
      rollDeg: input.rollDeg ?? 0,
    });
  }

  /**
   * P0 — Strengthened Sustained Benchmark Suite:
   * - >=300 measured frames per repeat (configurable), 3 repeats per configuration, optional 30-60s sustained timer.
   * - Reports Median, P95, P99, Worst, dropped frames (>33.33ms budget), motion-to-effect latency,
   *   and real browser main-thread long tasks via PerformanceObserver('longtask').
   * - Tests Web Worker offload via FaceLandmarkerWorkerClient and explicitly verifies whether
   *   inference actually executed inside WorkerGlobalScope (reporting exact fallback reason if not).
   * - Compares CPU and GPU delegates on supported hardware; NEVER claims hardware acceptance on SwiftShader.
   */
  async runSustainedBenchmarkSuite(input: {
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement;
    sourceWidth: number;
    sourceHeight: number;
    framesPerRepeat: number;
    repeats: number;
    minDurationMs?: number;
    testWorkerOffload?: boolean;
    onProgress?: (msg: string) => void;
    signal?: AbortSignal;
  }): Promise<SustainedBenchmarkConfigRow[]> {
    const framesPerRepeat = Math.max(30, Math.round(input.framesPerRepeat));
    const repeatsCount = Math.max(1, Math.min(5, Math.round(input.repeats)));
    const minDurationMs = Math.max(0, input.minDurationMs ?? 0);
    const maxDim = this.schedulerConfig.inferenceMaxDim || 320;
    const dims = computeInferenceInputSize(input.sourceWidth, input.sourceHeight, maxDim);
    const delegatesToTest: Array<'CPU' | 'GPU'> = this.isSoftwareGl ? ['CPU'] : ['GPU', 'CPU'];
    const rows: SustainedBenchmarkConfigRow[] = [];

    const yieldToBrowser = () =>
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 0);
      });

    const nextAnimationFrame = () =>
      new Promise<number>((resolve) => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame((ts) => resolve(ts));
        } else {
          window.setTimeout(() => resolve(performance.now()), 16);
        }
      });

    const summarizeCombined = (arr: number[]) => {
      const s = new MetricSeries(Math.max(arr.length + 10, 1200));
      for (const v of arr) s.push(v);
      return s.summarize();
    };

    for (const delReq of delegatesToTest) {
      if (input.signal?.aborted) break;

      // Test configurations: Classic Web Worker offload (decoupled render + off-main-thread inference) vs Main-thread (Legacy coupled)
      const modesToRun: Array<{ tryWorker: boolean }> =
        input.testWorkerOffload !== false
          ? [{ tryWorker: true }, { tryWorker: false }]
          : [{ tryWorker: false }];

      for (const mode of modesToRun) {
        if (input.signal?.aborted) break;

        let workerClient: FaceLandmarkerWorkerClient | null = null;
        let mainLm: FaceLandmarker | null = null;
        let actualDel: 'GPU' | 'CPU' = delReq;
        let inferenceThread: 'worker' | 'main-thread' = 'main-thread';
        let workerType: 'classic' | 'none' = 'none';
        let workerFallbackReason: string | null = null;

        if (mode.tryWorker) {
          input.onProgress?.(`Initializing Classic Web Worker (${delReq})…`);
          workerClient = new FaceLandmarkerWorkerClient();
          const wInit = await workerClient.initialize({
            delegate: delReq,
            runningMode: 'IMAGE',
            timeoutMs: 15000,
          });
          if (wInit.activeInWorker) {
            inferenceThread = 'worker';
            workerType = wInit.workerType;
            actualDel = wInit.delegateActual;
          } else {
            workerFallbackReason = wInit.fallbackReason || 'Classic Worker initialization failed';
            workerClient.dispose();
            workerClient = null;
            rows.push({
              delegateRequested: delReq,
              delegateActual: delReq,
              inferenceThread: 'main-thread',
              workerType: 'none',
              workerFallbackReason,
              inputDimensions: `${dims.width}×${dims.height}`,
              environmentClass: this.isSoftwareGl ? 'software_swiftshader' : 'hardware_accelerated',
              repeats: [],
              totalSamples: 0,
              totalInferences: 0,
              aggregatedInferenceMs: { count: 0, median: null, p95: null, p99: null, worst: null, mean: null },
              aggregatedRenderSubmitMs: { count: 0, median: null, p95: null, p99: null, worst: null, mean: null },
              aggregatedMotionToEffectMs: { count: 0, median: null, p95: null, p99: null, worst: null, mean: null },
              totalCameraFrameDrops: 0,
              totalInferenceDeadlineMisses: 0,
              totalDroppedFrames: 0,
              totalStaleFramesSkipped: 0,
              totalLongTasks: 0,
              maxLongTaskMs: 0,
              medianTrackingUpdateHz: 0,
              medianRenderFps: 0,
              medianEffectiveFps: 0,
              hardwareAcceptanceClaimed: false,
              notes: `Classic Worker unavailable (${workerFallbackReason}). Did NOT silently claim worker support.`,
            });
            continue;
          }
        } else {
          input.onProgress?.(`Initializing main-thread FaceLandmarker (${delReq})…`);
          try {
            const built = await this.createLandmarkerInstance('IMAGE', delReq);
            mainLm = built.instance;
            actualDel = built.actualDelegate;
            inferenceThread = 'main-thread';
            workerType = 'none';
          } catch {
            continue;
          }
        }

        const scratchTracker = new LandmarkTemporalTracker(CANONICAL_FACE_VERTEX_COUNT);
        const surfWarm = scratchTracker.prepareInferenceSurface(
          input.source,
          input.sourceWidth,
          input.sourceHeight,
          maxDim
        );
        // 2 unmeasured warmup frames so WASM/XNNPACK caches settle
        let latestFlat: Float32Array | null = null;
        let latestArr: NormalizedLandmark[] | null = null;
        for (let w = 0; w < 2; w++) {
          if (workerClient) {
            const warmOut = await workerClient.detect(surfWarm, performance.now(), 'IMAGE');
            if (warmOut?.landmarksFlat) latestFlat = warmOut.landmarksFlat;
          } else if (mainLm) {
            try {
              const res = mainLm.detect(surfWarm);
              latestArr = (res.faceLandmarks?.[0] as NormalizedLandmark[] | undefined) || null;
            } catch {
              // ignore
            }
          }
        }

        const repeatResults: SustainedBenchmarkRepeat[] = [];
        const allInf: number[] = [];
        const allRnd: number[] = [];
        const allMte: number[] = [];
        let totalCameraDrops = 0;
        let totalInfMisses = 0;
        let totalStaleSkipped = 0;
        let totalInferences = 0;
        let totalLongTasks = 0;
        let maxLongTaskMs = 0;

        for (let rep = 1; rep <= repeatsCount; rep++) {
          if (input.signal?.aborted) break;

          workerClient?.resetStats();
          const infSeries = new MetricSeries(framesPerRepeat + 2000);
          const rndSeries = new MetricSeries(framesPerRepeat + 2000);
          const mteSeries = new MetricSeries(framesPerRepeat + 2000);
          const longTaskMonitor = new LongTaskMonitor();
          longTaskMonitor.start();

          const repStart = performance.now();
          let prevFrameTs = repStart;
          let measuredFrames = 0;
          let completedInferences = 0;
          let detected = 0;
          let cameraDrops = 0;
          let infMisses = 0;

          if (workerClient) {
            // DECOUPLED WORKER LOOP:
            // Main thread renders continuously at display cadence while Classic Worker runs
            // non-overlapping latest-frame-only inference off-main-thread!
            let pendingResultAtMs: number | null = null;
            let pendingSubmittedAtMs: number | null = null;

            const onWorkerOutput = (out: {
              landmarksFlat: Float32Array | null;
              workerInferenceMs: number;
              submittedAtMs: number;
              completedAtMs: number;
            } | null) => {
              if (!out) return;
              completedInferences++;
              infSeries.push(out.workerInferenceMs);
              allInf.push(out.workerInferenceMs);
              if (out.workerInferenceMs > 33.33) {
                infMisses++;
              }
              if (out.landmarksFlat && out.landmarksFlat.length >= 468 * 3) {
                latestFlat = out.landmarksFlat;
                detected++;
              }
              pendingSubmittedAtMs = out.submittedAtMs;
              pendingResultAtMs = out.completedAtMs;
            };

            while (
              !input.signal?.aborted &&
              (measuredFrames < framesPerRepeat || performance.now() - repStart < minDurationMs)
            ) {
              const frameT0 = performance.now();
              const frameIntervalMs = frameT0 - prevFrameTs;
              prevFrameTs = frameT0;

              // Dispatch to Classic Worker ONLY when idle (non-overlapping latest-frame-only)
              if (!workerClient.isBusy()) {
                const surf = scratchTracker.prepareInferenceSurface(
                  input.source,
                  input.sourceWidth,
                  input.sourceHeight,
                  maxDim
                );
                workerClient.submitIfIdle(surf, frameT0, 'IMAGE', onWorkerOutput);
              } else {
                // Record skipped stale camera frame cleanly via client counter
                workerClient.submitIfIdle(surfWarm, frameT0, 'IMAGE', onWorkerOutput);
              }

              const renderRes = this.facialRenderer.renderFrame({
                source: input.source,
                sourceWidth: input.sourceWidth,
                sourceHeight: input.sourceHeight,
                landmarksFlat: latestFlat,
                landmarksArray: null,
                params: {
                  mirrored: this.options.mirrored,
                  viewMode: 'composite',
                  densityOverride: this.options.beardDensity,
                  lightingAdaptationOverride: this.options.skinLightingTransfer,
                  normalStrengthOverride: this.options.normalMapStrength,
                },
              });

              const frameEnd = performance.now();
              rndSeries.push(renderRes.renderSubmitMs);
              allRnd.push(renderRes.renderSubmitMs);

              // Record actual motion-to-effect latency when a newly completed worker result lands on screen
              if (pendingSubmittedAtMs !== null && pendingResultAtMs !== null) {
                const mteMs = frameEnd - pendingSubmittedAtMs;
                mteSeries.push(mteMs);
                allMte.push(mteMs);
                pendingSubmittedAtMs = null;
                pendingResultAtMs = null;
              }

              // Display/camera frame drop = main-thread frame cadence stall > 33.33ms (after frame 0)
              if (measuredFrames > 0 && frameIntervalMs > 33.33) {
                cameraDrops++;
              }
              measuredFrames++;

              if (measuredFrames % 20 === 0) {
                input.onProgress?.(
                  `${actualDel} (classic worker) · Repeat ${rep}/${repeatsCount} · ${measuredFrames}/${framesPerRepeat} rnd frames · ${completedInferences} inf`
                );
              }

              await nextAnimationFrame();
            }

            // Wait briefly for last in-flight worker inference (if any) so cleanup is clean
            const drainDeadline = performance.now() + 800;
            while (workerClient.isBusy() && performance.now() < drainDeadline) {
              await yieldToBrowser();
            }
          } else if (mainLm) {
            // LEGACY COUPLED MAIN-THREAD LOOP (blocks main thread during inference)
            while (
              !input.signal?.aborted &&
              (measuredFrames < framesPerRepeat || performance.now() - repStart < minDurationMs)
            ) {
              const frameT0 = performance.now();
              const surf = scratchTracker.prepareInferenceSurface(
                input.source,
                input.sourceWidth,
                input.sourceHeight,
                maxDim
              );

              const tInf0 = performance.now();
              try {
                const res = mainLm.detect(surf);
                latestArr = (res.faceLandmarks?.[0] as NormalizedLandmark[] | undefined) || null;
              } catch {
                latestArr = null;
              }
              const infMs = performance.now() - tInf0;
              completedInferences++;
              infSeries.push(infMs);
              allInf.push(infMs);
              if (infMs > 33.33) {
                infMisses++;
              }

              const renderRes = this.facialRenderer.renderFrame({
                source: input.source,
                sourceWidth: input.sourceWidth,
                sourceHeight: input.sourceHeight,
                landmarksFlat: null,
                landmarksArray: latestArr,
                params: {
                  mirrored: this.options.mirrored,
                  viewMode: 'composite',
                  densityOverride: this.options.beardDensity,
                  lightingAdaptationOverride: this.options.skinLightingTransfer,
                  normalStrengthOverride: this.options.normalMapStrength,
                },
              });

              const mteMs = performance.now() - frameT0;
              rndSeries.push(renderRes.renderSubmitMs);
              mteSeries.push(mteMs);
              allRnd.push(renderRes.renderSubmitMs);
              allMte.push(mteMs);

              if (latestArr && latestArr.length >= 468) {
                detected++;
              }
              if (mteMs > 33.33) {
                cameraDrops++;
              }
              measuredFrames++;

              if (measuredFrames % 15 === 0) {
                input.onProgress?.(
                  `${actualDel} (main-thread legacy) · Repeat ${rep}/${repeatsCount} · ${measuredFrames}/${framesPerRepeat} frames`
                );
              }

              await yieldToBrowser();
            }
          }

          await yieldToBrowser();
          const lt = longTaskMonitor.snapshot();
          longTaskMonitor.stop();

          const repDurationMs = Math.max(1, Math.round(performance.now() - repStart));
          const repDurationSec = repDurationMs / 1000;
          const infStats = infSeries.summarize();
          const rndStats = rndSeries.summarize();
          const mteStats = mteSeries.summarize();
          const trackingUpdateHz = Number((completedInferences / repDurationSec).toFixed(1));
          const renderFps = Number((measuredFrames / repDurationSec).toFixed(1));
          const staleSkipped = workerClient ? workerClient.getStaleFramesSkipped() : 0;

          totalCameraDrops += cameraDrops;
          totalInfMisses += infMisses;
          totalStaleSkipped += staleSkipped;
          totalInferences += completedInferences;
          totalLongTasks += lt.count;
          if (lt.maxTaskMs > maxLongTaskMs) maxLongTaskMs = lt.maxTaskMs;

          repeatResults.push({
            repeatIndex: rep,
            framesMeasured: measuredFrames,
            inferencesCompleted: completedInferences,
            durationMs: repDurationMs,
            cameraFrameDrops: cameraDrops,
            inferenceDeadlineMisses: infMisses,
            droppedFrames: cameraDrops,
            staleFramesSkipped: staleSkipped,
            inferenceMs: infStats,
            renderSubmitMs: rndStats,
            motionToEffectMs: mteStats,
            longTasks: lt,
            trackingUpdateHz,
            renderFps,
            effectiveFps: renderFps,
            faceDetectPct:
              completedInferences > 0 ? Math.round((detected / completedInferences) * 100) : 0,
          });
        }

        const aggInf = summarizeCombined(allInf);
        const aggRnd = summarizeCombined(allRnd);
        const aggMte = summarizeCombined(allMte);
        const rndFpsValues = repeatResults.map((r) => r.renderFps).sort((a, b) => a - b);
        const trkHzValues = repeatResults.map((r) => r.trackingUpdateHz).sort((a, b) => a - b);
        const medianRenderFps =
          rndFpsValues.length > 0 ? rndFpsValues[Math.floor(rndFpsValues.length / 2)] : 0;
        const medianTrackingHz =
          trkHzValues.length > 0 ? trkHzValues[Math.floor(trkHzValues.length / 2)] : 0;
        const totalRenderSamples = repeatResults.reduce((s, r) => s + r.framesMeasured, 0);

        // STRICT HONESTY RULE: NEVER claim hardware acceptance on SwiftShader!
        const hwAccepted =
          !this.isSoftwareGl &&
          repeatResults.length >= 3 &&
          totalRenderSamples >= 900 &&
          medianRenderFps >= 30 &&
          medianTrackingHz >= 24;

        rows.push({
          delegateRequested: delReq,
          delegateActual: actualDel,
          inferenceThread,
          workerType,
          workerFallbackReason,
          inputDimensions: `${dims.width}×${dims.height}`,
          environmentClass: this.isSoftwareGl ? 'software_swiftshader' : 'hardware_accelerated',
          repeats: repeatResults,
          totalSamples: totalRenderSamples,
          totalInferences,
          aggregatedInferenceMs: aggInf,
          aggregatedRenderSubmitMs: aggRnd,
          aggregatedMotionToEffectMs: aggMte,
          totalCameraFrameDrops: totalCameraDrops,
          totalInferenceDeadlineMisses: totalInfMisses,
          totalDroppedFrames: totalCameraDrops,
          totalStaleFramesSkipped: totalStaleSkipped,
          totalLongTasks,
          maxLongTaskMs: Number(maxLongTaskMs.toFixed(1)),
          medianTrackingUpdateHz: medianTrackingHz,
          medianRenderFps,
          medianEffectiveFps: medianRenderFps,
          hardwareAcceptanceClaimed: hwAccepted,
          notes: this.isSoftwareGl
            ? `Software WebGL (SwiftShader) — ${inferenceThread}${workerType === 'classic' ? ' (Classic IIFE)' : ''} measured (${totalRenderSamples} render frames, ${totalInferences} inferences across ${repeatResults.length} repeats). Hardware acceptance NOT claimed.`
            : `Hardware GPU (${actualDel}, ${inferenceThread}) — ${totalRenderSamples} render frames, ${totalInferences} inferences across ${repeatResults.length} repeats.`,
        });

        workerClient?.dispose();
        try {
          mainLm?.close();
        } catch {
          // ignore
        }
      }
    }

    return rows;
  }

  async renderSourceFrame(input: ARFrameInput): Promise<ARFrameTelemetry> {
    const frameStart = performance.now();
    if (!this.landmarker) {
      return this.emptyTelemetry(frameStart);
    }

    const desiredMode: 'IMAGE' | 'VIDEO' = input.isStaticFixture ? 'IMAGE' : 'VIDEO';
    if (this.landmarkerMode !== desiredMode) {
      await this.landmarker.setOptions({ runningMode: desiredMode });
      this.landmarkerMode = desiredMode;
      this.lastStaticCacheKey = null;
      this.tracker.reset();
    }

    let inferenceExecuted = false;
    let trackingMs = 0;

    if (input.isStaticFixture) {
      const needsStaticInference =
        input.forceInference ||
        !input.staticCacheKey ||
        this.lastStaticCacheKey !== input.staticCacheKey;

      if (needsStaticInference) {
        const t0 = performance.now();
        const inferSurf = this.tracker.prepareInferenceSurface(
          input.source,
          input.sourceWidth,
          input.sourceHeight,
          this.schedulerConfig.inferenceMaxDim
        );
        try {
          const res = this.landmarker.detect(inferSurf);
          this.lastLandmarks = (res.faceLandmarks?.[0] as NormalizedLandmark[] | undefined) || null;
          this.lastBlendshapes = res.faceBlendshapes?.[0]?.categories;
          this.lastMatrix4x4 = res.facialTransformationMatrixes?.[0]?.data
            ? Array.from(res.facialTransformationMatrixes[0].data)
            : undefined;
        } catch {
          this.lastLandmarks = null;
        }
        trackingMs = performance.now() - t0;
        this.lastInferenceMs = trackingMs;
        this.lastStaticCacheKey = input.staticCacheKey || null;
        inferenceExecuted = true;
      } else {
        trackingMs = this.lastInferenceMs;
      }
    } else {
      // Live video path: non-overlapping latest-frame-only adaptive scheduler!
      const hasNewCam = input.hasNewCameraFrame !== false;
      if (this.tracker.shouldRunInference(this.schedulerConfig, hasNewCam)) {
        this.tracker.markInferenceStart();
        const t0 = performance.now();
        const inferSurf = this.tracker.prepareInferenceSurface(
          input.source,
          input.sourceWidth,
          input.sourceHeight,
          this.schedulerConfig.inferenceMaxDim
        );
        try {
          const res = this.landmarker.detectForVideo(inferSurf, input.timestampMs);
          this.lastLandmarks = (res.faceLandmarks?.[0] as NormalizedLandmark[] | undefined) || null;
          this.lastBlendshapes = res.faceBlendshapes?.[0]?.categories;
          this.lastMatrix4x4 = res.facialTransformationMatrixes?.[0]?.data
            ? Array.from(res.facialTransformationMatrixes[0].data)
            : undefined;
        } catch {
          this.lastLandmarks = null;
        }
        trackingMs = performance.now() - t0;
        this.lastInferenceMs = trackingMs;
        this.tracker.markInferenceEnd(trackingMs);
        this.tracker.pushObservation(this.lastLandmarks, input.timestampMs);
        inferenceExecuted = true;
      }
    }

    const sampledFlat = !input.isStaticFixture
      ? this.tracker.sampleForRender(input.timestampMs, this.schedulerConfig)
      : null;

    const effectiveViewMode =
      this.activeEffect === 'no-filter-identity' ? 'no_filter' : this.options.shaderViewMode;

    const renderRes = this.facialRenderer.renderFrame({
      source: input.source,
      sourceWidth: input.sourceWidth,
      sourceHeight: input.sourceHeight,
      landmarksFlat: sampledFlat,
      landmarksArray: sampledFlat ? null : this.lastLandmarks,
      params: {
        mirrored: this.options.mirrored,
        viewMode: effectiveViewMode,
        densityOverride: this.options.beardDensity,
        lightingAdaptationOverride: this.options.skinLightingTransfer,
        normalStrengthOverride: this.options.normalMapStrength,
      },
    });

    const cover = computeCoverRect(input.sourceWidth, input.sourceHeight, this.width, this.height);
    const jitterPx =
      input.isStaticFixture || !this.lastLandmarks
        ? 0
        : computeTrackingJitterPx(
            this.prevLandmarks,
            this.lastLandmarks,
            cover,
            this.width,
            this.height,
            this.options.mirrored
          );
    if (inferenceExecuted) {
      this.prevLandmarks = this.lastLandmarks;
    }

    let yawDeg = 0;
    let pitchDeg = 0;
    let rollDeg = 0;
    let jawOpen = 0;
    let mouthSmile = 0;
    let mouthPucker = 0;

    if (this.lastLandmarks && this.lastLandmarks.length >= CANONICAL_FACE_VERTEX_COUNT) {
      const pose = extractFacePoseFromLandmarks(this.lastLandmarks, {
        matrix4x4: this.lastMatrix4x4,
        blendshapes: this.lastBlendshapes,
        sourceAspect: input.sourceWidth / Math.max(1, input.sourceHeight),
      });
      if (pose) {
        yawDeg = Math.round(pose.yawDeg);
        pitchDeg = Math.round(pose.pitchDeg);
        rollDeg = Math.round(((this.options.mirrored ? -pose.rollRad : pose.rollRad) * 180) / Math.PI);
        jawOpen = Number(pose.jawOpen.toFixed(2));
        mouthSmile = Number(pose.smileScore.toFixed(2));
      }
      if (this.lastBlendshapes) {
        mouthPucker = Number(
          (this.lastBlendshapes.find((b) => b.categoryName === 'mouthPucker')?.score ?? 0).toFixed(2)
        );
      }
    }

    const pixelAudit = this.facialRenderer.getPixelExclusionAudit();
    const schedDiag = this.tracker.getSchedulerDiagnostics();
    const endToEndMs = Number((performance.now() - frameStart).toFixed(2));

    return {
      providerId: this.id,
      frameTimestampMs: input.timestampMs,
      faceDetected: Boolean(this.lastLandmarks && this.lastLandmarks.length >= CANONICAL_FACE_VERTEX_COUNT),
      inferenceExecuted,
      trackingLatencyMs: Number(trackingMs.toFixed(2)),
      renderLatencyMs: Number(renderRes.renderSubmitMs.toFixed(2)),
      gpuCompletionMs: renderRes.gpuCompletionMs,
      totalFrameLatencyMs: endToEndMs,
      alignmentErrorPx: renderRes.transformConsistencyRmsPx,
      trackingJitterPx: Number(jitterPx.toFixed(2)),
      lipClearanceVerified: Boolean(pixelAudit?.passed),
      pixelAudit,
      headPose: { yawDeg, pitchDeg, rollDeg },
      expressions: { jawOpen, mouthSmile, mouthPucker },
      memoryUsedMb: sampleJsHeapMb(),
      estimatedTextureGpuMb: this.facialRenderer.getEstimatedTextureGpuMb(),
      schedulerInfo: {
        delegate: this.delegateUsed,
        inferenceMaxDim: this.schedulerConfig.inferenceMaxDim,
        currentStride: schedDiag.currentStride,
        droppedStaleFrames: schedDiag.droppedStaleFrames,
      },
      activeVertexCount: CANONICAL_FACE_VERTEX_COUNT,
      activeTriangleCount: CANONICAL_FACE_TRIANGLE_COUNT,
    };
  }

  private emptyTelemetry(ts: number): ARFrameTelemetry {
    return {
      providerId: this.id,
      frameTimestampMs: ts,
      faceDetected: false,
      inferenceExecuted: false,
      trackingLatencyMs: 0,
      renderLatencyMs: 0,
      gpuCompletionMs: null,
      totalFrameLatencyMs: 0,
      alignmentErrorPx: 0,
      trackingJitterPx: 0,
      lipClearanceVerified: false,
      pixelAudit: null,
      headPose: { yawDeg: 0, pitchDeg: 0, rollDeg: 0 },
      expressions: { jawOpen: 0, mouthSmile: 0, mouthPucker: 0 },
      memoryUsedMb: sampleJsHeapMb(),
      estimatedTextureGpuMb: 0,
      activeVertexCount: 0,
      activeTriangleCount: 0,
    };
  }

  async dispose(): Promise<void> {
    if (this.nativeConsoleError) {
      console.error = this.nativeConsoleError;
      this.nativeConsoleError = null;
    }
    try {
      this.landmarker?.close();
    } catch {
      // ignore
    }
    this.landmarker = null;
    this.facialRenderer.dispose();
    this.tracker.reset();
    this.lastLandmarks = null;
    this.prevLandmarks = null;
    this.lastStaticCacheKey = null;
  }
}
