import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Download,
  FlipHorizontal2,
  Gauge,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { Language } from '../../types/iconify';
import type {
  ARBenchmarkEffectId,
  ARBenchmarkSummaryRow,
  ARFrameTelemetry,
  ARProvider,
  ARProviderId,
  ARProviderInitResult,
  InferenceExperimentRow,
  NativeShaderViewMode,
} from './types';
import {
  ALL_AR_PROVIDER_IDS,
  createARProvider,
  getAllProviderCapabilityReports,
} from './providers';
import {
  MetricSeries,
  RateCounter,
  type CompositingIdentityAuditResult,
  type FullBenchmarkSnapshot,
  type PercentileStats,
  type RuntimeRegressionReport,
  type ScreenSpaceFacialHairAuditResult,
  type SustainedBenchmarkConfigRow,
} from './benchmarkMetrics';
import {
  evaluateQualityGates,
  type QualityGateRecord,
} from './qualityGates';
import { runEndToEndRuntimeRegressionSuite } from './runtimeRegressionSuite';
import {
  HairEngineLabPanel,
  type HairEngineStatusSnapshot,
} from '../hair-engine/HairEngineLabPanel';
import { BeyondWigsResearchPanel } from '../hair-engine/BeyondWigsResearchPanel';
import {
  DEFAULT_TRACKING_SCHEDULER_CONFIG,
  type InferenceResolutionPreset,
  type TrackingSchedulerConfig,
} from './trackingScheduler';
import {
  FACIAL_HAIR_PRESETS,
  type BeardRegionWeights,
} from './facialHairMaterial';
import {
  CHARACTER_HAIRLINE_PROFILES,
  HAIR_ARCHITECTURE_BLUEPRINT,
  HAIR_TASK_DISTINCTIONS,
} from './hairArchitectureDoc';
import { computeCoverRect } from './coordinateMath';
import portraitCleanImg from '../../assets/images/demo_dali_look_1796034713240.jpg';
import portraitZelenskyImg from '../../assets/images/demo_zelensky_look_1796034717469.jpg';
import portraitLowKeyImg from '../../assets/images/demo_chaplin_look_1796034716272.jpg';

interface ArBenchmarkLabModalProps {
  open: boolean;
  lang: Language;
  liveVideoRef: React.RefObject<HTMLVideoElement | null>;
  liveStream: MediaStream | null;
  liveCameraActive: boolean;
  onClose: () => void;
}

type FixtureId = 'portrait-clean' | 'portrait-ref' | 'portrait-lowkey' | 'live-webcam';
type LightingPreset = 'normal' | 'dim' | 'warm' | 'cool';
type LabTab = 'benchmark' | 'beyond-wigs' | 'hair-engine' | 'quality-gates' | 'webcam-qa' | 'sdk-scope' | 'hair-research';
type ViewportLayout = 'side-by-side' | 'filtered-only' | 'raw-only';
type QaCheckStatus = 'pending' | 'pass' | 'fail';

const PORTRAIT_FIXTURES: Array<{
  id: Exclude<FixtureId, 'live-webcam'>;
  label: string;
  src: string;
}> = [
  { id: 'portrait-clean', label: 'Portrait B (Clean Jaw)', src: portraitCleanImg },
  { id: 'portrait-ref', label: 'Portrait A (Frontal)', src: portraitZelenskyImg },
  { id: 'portrait-lowkey', label: 'Portrait C (Low-Key)', src: portraitLowKeyImg },
];

const BENCHMARK_CANVAS_SIZE = 540;

const EFFECTS: Array<{ id: ARBenchmarkEffectId; label: string; desc: string }> = [
  {
    id: 'zelensky-beard-uv',
    label: 'Zelensky Short Beard (Ref)',
    desc: '7-region canonical UV strand albedo + density + tangent normal map',
  },
  {
    id: 'full-beard-uv',
    label: 'Full Trimmed UV Beard',
    desc: 'Fuller jaw & cheek coverage with strict pixel-area lip exclusion',
  },
  {
    id: 'no-filter-identity',
    label: 'No Filter (Identity G2)',
    desc: 'Strict sRGB pass-through for compositing fidelity audit',
  },
];

const VIEW_MODES: Array<{ id: NativeShaderViewMode; label: string }> = [
  { id: 'composite', label: 'Composite' },
  { id: 'no_filter', label: 'No Filter' },
  { id: 'mesh_overlay', label: 'Face Mesh' },
  { id: 'region_overlay', label: '7 Regions' },
  { id: 'mouth_exclusion', label: 'Exclusion' },
  { id: 'normals', label: '3D Normals' },
];

const LIGHTING_PRESETS: Array<{ id: LightingPreset; label: string; cssFilter: string }> = [
  { id: 'normal', label: 'Normal', cssFilter: 'none' },
  { id: 'dim', label: 'Dim', cssFilter: 'brightness(0.65) contrast(1.06)' },
  { id: 'warm', label: 'Warm', cssFilter: 'brightness(0.92) sepia(0.32) saturate(1.22)' },
  { id: 'cool', label: 'Cool', cssFilter: 'brightness(0.98) hue-rotate(-14deg) saturate(0.88)' },
];

const ENGINE_TABS: Array<{ id: ARProviderId; badge: string; shortName: string }> = [
  { id: 'native-webgl', badge: 'EXP A · V2', shortName: 'Native FacialHairRenderer' },
  { id: 'snap-camera-kit', badge: 'EXP B', shortName: 'Snap Camera Kit Web' },
  { id: 'deepar-web', badge: 'EXP C', shortName: 'DeepAR Web SDK' },
];

const INFER_RES_OPTIONS: Array<{ value: InferenceResolutionPreset; label: string }> = [
  { value: 256, label: '256px' },
  { value: 320, label: '320px' },
  { value: 480, label: '480px' },
  { value: 0, label: 'Native' },
];

const WEBCAM_QA_SCENARIOS: Array<{ id: string; label: string; criteria: string }> = [
  { id: 'neutral', label: '1. Neutral expression', criteria: 'Natural cheek fade, zero chin blob, crisp vermilion lips.' },
  { id: 'smiling', label: '2. Smiling', criteria: 'Beard stretches smoothly with cheeks; zero lip or teeth bleed.' },
  { id: 'speaking', label: '3. Speaking continuously', criteria: 'Jaw/mustache follow speech with low latency and no jitter flicker.' },
  { id: 'mouth-open', label: '4. Opening mouth wide', criteria: 'Mouth interior and teeth stay 100% unobstructed.' },
  { id: 'head-rotation', label: '5. Head yaw rotation (±35°)', criteria: '3D backface occlusion hugs jaw contour cleanly without detachment.' },
  { id: 'head-tilt', label: '6. Head roll tilt (±20°)', criteria: 'Orientation stays locked to jaw and philtrum.' },
  { id: 'distance', label: '7. Near & far camera distances', criteria: 'Strand scale and density remain natural without aliasing or dropout.' },
  { id: 'glasses', label: '8. Wearing glasses', criteria: 'Tracking stays locked without false lip/cheek occlusion jitter.' },
  { id: 'low-light', label: '9. Low-light room', criteria: 'Skin-lighting transfer adapts brightness without muddy gray patches.' },
  { id: 'reacquire', label: '10. Tracking loss & reacquisition', criteria: 'Overlay clears cleanly when occluded by hand and reacquires smoothly.' },
];

function fmtStats(s: PercentileStats): string {
  if (s.count === 0 || s.median === null) return '—';
  return `${s.median} / ${s.p95 ?? s.median} / ${s.p99 ?? s.p95 ?? s.median} / ${s.worst ?? s.median} ms (n=${s.count})`;
}

export function ArBenchmarkLabModal({
  open,
  lang,
  liveVideoRef,
  liveStream,
  liveCameraActive,
  onClose,
}: ArBenchmarkLabModalProps) {
  const [activeTab, setActiveTab] = useState<LabTab>('benchmark');
  const [activeEngineId, setActiveEngineId] = useState<ARProviderId>('native-webgl');
  const [activeEffect, setActiveEffect] = useState<ARBenchmarkEffectId>('zelensky-beard-uv');
  const [fixtureId, setFixtureId] = useState<FixtureId>('portrait-clean');
  const [viewportLayout, setViewportLayout] = useState<ViewportLayout>('side-by-side');
  const [lighting, setLighting] = useState<LightingPreset>('normal');
  const [simulatedRollDeg, setSimulatedRollDeg] = useState<number>(0);
  const [mirrored, setMirrored] = useState<boolean>(false);
  const [selfieCrop, setSelfieCrop] = useState<boolean>(true);
  const [shaderViewMode, setShaderViewMode] = useState<NativeShaderViewMode>('composite');

  // Self-contained webcam inside the Lab (when studio webcam isn't running)
  const labVideoRef = useRef<HTMLVideoElement | null>(null);
  const [labStream, setLabStream] = useState<MediaStream | null>(null);
  const [labCamError, setLabCamError] = useState<string | null>(null);

  // Material controls (Section 4)
  const zRef = FACIAL_HAIR_PRESETS['zelensky-short'];
  const [beardDensity, setBeardDensity] = useState<number>(zRef.density);
  const [saltPepperMix, setSaltPepperMix] = useState<number>(zRef.saltPepperMix);
  const [apparentLength, setApparentLength] = useState<number>(zRef.apparentLength);
  const [edgeSoftness, setEdgeSoftness] = useState<number>(zRef.edgeSoftness);
  const [normalMapStrength, setNormalMapStrength] = useState<number>(zRef.normalMapStrength);
  const [skinLightingTransfer, setSkinLightingTransfer] = useState<number>(zRef.skinLightingAdaptation);
  const [regionWeights, setRegionWeights] = useState<BeardRegionWeights>({ ...zRef.regions });
  const [showRegionSliders, setShowRegionSliders] = useState<boolean>(false);

  // Scheduler controls (Section 3)
  const [schedulerConfig, setSchedulerConfig] = useState<TrackingSchedulerConfig>({
    ...DEFAULT_TRACKING_SCHEDULER_CONFIG,
  });

  // Runtime & benchmark results
  const [initResult, setInitResult] = useState<ARProviderInitResult | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [telemetry, setTelemetry] = useState<ARFrameTelemetry | null>(null);
  const [fpsCounters, setFpsCounters] = useState<{
    cameraFps: number | null;
    trackingFps: number | null;
    renderFps: number | null;
  }>({ cameraFps: null, trackingFps: null, renderFps: null });

  const [latencyStats, setLatencyStats] = useState<{
    inference: PercentileStats;
    renderSubmit: PercentileStats;
    gpuCompletion: PercentileStats;
    endToEnd: PercentileStats;
  }>({
    inference: { count: 0, median: null, p95: null, p99: null, worst: null, mean: null },
    renderSubmit: { count: 0, median: null, p95: null, p99: null, worst: null, mean: null },
    gpuCompletion: { count: 0, median: null, p95: null, p99: null, worst: null, mean: null },
    endToEnd: { count: 0, median: null, p95: null, p99: null, worst: null, mean: null },
  });

  const [compositingAudit, setCompositingAudit] = useState<CompositingIdentityAuditResult | null>(null);
  const [sweepRows, setSweepRows] = useState<InferenceExperimentRow[]>([]);
  const [runningSweep, setRunningSweep] = useState(false);

  // P0 Sustained Benchmark (300x3 / 30s + Web Worker offload)
  const [sustainedRows, setSustainedRows] = useState<SustainedBenchmarkConfigRow[]>([]);
  const [runningSustained, setRunningSustained] = useState(false);
  const [sustainedProgress, setSustainedProgress] = useState<string>('');
  const [sustainedDurationMode, setSustainedDurationMode] = useState<'300x3' | '30s-x3'>('300x3');
  const sustainedAbortRef = useRef<AbortController | null>(null);

  // P1 Screen-Space Facial Hair Audit
  const [screenSpaceAudits, setScreenSpaceAudits] = useState<ScreenSpaceFacialHairAuditResult[]>([]);
  const [runningScreenSpaceAudit, setRunningScreenSpaceAudit] = useState(false);

  // P2 End-to-End Runtime Regression Suite
  const [runtimeRegression, setRuntimeRegression] = useState<RuntimeRegressionReport | null>(null);
  const [runningRegression, setRunningRegression] = useState(false);

  // P3 Hair Engine Foundation live status (fed into P4 Quality Gates)
  const [hairStatus, setHairStatus] = useState<HairEngineStatusSnapshot>({
    segmenterReady: false,
    hairRecolorVerified: false,
    trumpWigRendered: false,
    segInferenceMs: null,
    renderSubmitMs: null,
    maskStats: null,
    activeMode: 'wig_trump_ref',
  });

  // Human Live Webcam QA Checklist (Gate G7 — explicitly starts as Pending!)
  const [qaStatus, setQaStatus] = useState<Record<string, QaCheckStatus>>(() =>
    Object.fromEntries(WEBCAM_QA_SCENARIOS.map((s) => [s.id, 'pending']))
  );

  const [summaryRows, setSummaryRows] = useState<Record<ARProviderId, ARBenchmarkSummaryRow>>(() => ({
    'native-webgl': {
      providerId: 'native-webgl',
      status: 'uninitialized',
      initTimeMs: null,
      measuredFps: null,
      avgTrackingMs: null,
      avgRenderMs: null,
      avgTotalLatencyMs: null,
      cpuBudgetPct: null,
      alignmentErrorPx: null,
      trackingJitterPx: null,
      memoryUsedMb: null,
      webglRenderer: 'pending',
    },
    'snap-camera-kit': {
      providerId: 'snap-camera-kit',
      status: 'uninitialized',
      initTimeMs: null,
      measuredFps: null,
      avgTrackingMs: null,
      avgRenderMs: null,
      avgTotalLatencyMs: null,
      cpuBudgetPct: null,
      alignmentErrorPx: null,
      trackingJitterPx: null,
      memoryUsedMb: null,
      webglRenderer: 'pending',
    },
    'deepar-web': {
      providerId: 'deepar-web',
      status: 'uninitialized',
      initTimeMs: null,
      measuredFps: null,
      avgTrackingMs: null,
      avgRenderMs: null,
      avgTotalLatencyMs: null,
      cpuBudgetPct: null,
      alignmentErrorPx: null,
      trackingJitterPx: null,
      memoryUsedMb: null,
      webglRenderer: 'pending',
    },
  }));

  const capabilityReports = useMemo(() => getAllProviderCapabilityReports(), []);
  const activeReport = useMemo(
    () => capabilityReports.find((r) => r.id === activeEngineId) || capabilityReports[0],
    [capabilityReports, activeEngineId]
  );

  // DOM & metric series refs
  const rawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const preparedInputCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const providerRef = useRef<ARProvider | null>(null);
  const readyProviderIdRef = useRef<ARProviderId | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [loadedImageTick, setLoadedImageTick] = useState(0);
  const renderSeqRef = useRef(0);

  const infSeriesRef = useRef(new MetricSeries(120));
  const rndSeriesRef = useRef(new MetricSeries(120));
  const gpuSeriesRef = useRef(new MetricSeries(120));
  const e2eSeriesRef = useRef(new MetricSeries(120));
  const camRateRef = useRef(new RateCounter(1200));
  const trkRateRef = useRef(new RateCounter(1200));
  const rndRateRef = useRef(new RateCounter(1200));

  const effectiveWebcamActive = liveCameraActive || Boolean(labStream);
  const activeVideoEl = liveCameraActive ? liveVideoRef.current : labVideoRef.current;

  const stopLabWebcam = useCallback(() => {
    setLabStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
    if (labVideoRef.current) {
      labVideoRef.current.srcObject = null;
    }
  }, []);

  const startLabWebcam = useCallback(async () => {
    setLabCamError(null);
    if (liveCameraActive) {
      setFixtureId('live-webcam');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setLabCamError('navigator.mediaDevices.getUserMedia is unavailable in this browser context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      setLabStream(stream);
      if (labVideoRef.current) {
        labVideoRef.current.srcObject = stream;
        await labVideoRef.current.play().catch(() => {});
      }
      setFixtureId('live-webcam');
    } catch (err) {
      setLabCamError(
        err instanceof Error
          ? `Physical webcam unavailable: ${err.message}`
          : 'Physical webcam unavailable in this environment.'
      );
    }
  }, [liveCameraActive]);

  useEffect(() => {
    if (!open) {
      stopLabWebcam();
    }
  }, [open, stopLabWebcam]);

  useEffect(() => {
    return () => {
      stopLabWebcam();
    };
  }, [stopLabWebcam]);

  // Load portrait fixture images once when modal opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    PORTRAIT_FIXTURES.forEach((f) => {
      if (loadedImagesRef.current.has(f.id)) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        loadedImagesRef.current.set(f.id, img);
        setLoadedImageTick((n) => n + 1);
      };
      img.src = f.src;
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const prepareInputFrame = useCallback((): {
    canvas: HTMLCanvasElement;
    width: number;
    height: number;
    cacheKey: string;
    isStatic: boolean;
    videoElement: HTMLVideoElement | null;
  } | null => {
    const isWebcam = fixtureId === 'live-webcam' && effectiveWebcamActive;
    let srcEl: HTMLImageElement | HTMLVideoElement | null = null;
    let srcW = 0;
    let srcH = 0;

    if (isWebcam && activeVideoEl && activeVideoEl.readyState >= 2 && activeVideoEl.videoWidth > 0) {
      srcEl = activeVideoEl;
      srcW = activeVideoEl.videoWidth;
      srcH = activeVideoEl.videoHeight;
    } else {
      const fId = fixtureId === 'live-webcam' ? 'portrait-clean' : fixtureId;
      const img = loadedImagesRef.current.get(fId);
      if (img && img.naturalWidth > 0) {
        srcEl = img;
        srcW = img.naturalWidth;
        srcH = img.naturalHeight;
      }
    }
    if (!srcEl || srcW <= 0 || srcH <= 0) return null;

    if (!preparedInputCanvasRef.current) {
      preparedInputCanvasRef.current = document.createElement('canvas');
    }
    const prep = preparedInputCanvasRef.current;
    if (prep.width !== BENCHMARK_CANVAS_SIZE || prep.height !== BENCHMARK_CANVAS_SIZE) {
      prep.width = BENCHMARK_CANVAS_SIZE;
      prep.height = BENCHMARK_CANVAS_SIZE;
    }
    const ctx = prep.getContext('2d');
    if (!ctx) return null;

    const cover = computeCoverRect(srcW, srcH, BENCHMARK_CANVAS_SIZE, BENCHMARK_CANVAS_SIZE);
    const lightingDef = LIGHTING_PRESETS.find((l) => l.id === lighting) || LIGHTING_PRESETS[0];

    ctx.save();
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, BENCHMARK_CANVAS_SIZE, BENCHMARK_CANVAS_SIZE);
    ctx.filter = lightingDef.cssFilter;
    const cx = BENCHMARK_CANVAS_SIZE / 2;
    const cy = BENCHMARK_CANVAS_SIZE / 2;
    if (simulatedRollDeg !== 0) {
      ctx.translate(cx, cy);
      ctx.rotate((simulatedRollDeg * Math.PI) / 180);
      ctx.scale(1.14, 1.14);
      ctx.translate(-cx, -cy);
    }
    if (selfieCrop && !isWebcam) {
      const zoom = 1.65;
      const focusY = BENCHMARK_CANVAS_SIZE * 0.3;
      ctx.translate(cx, cy * 0.92);
      ctx.scale(zoom, zoom);
      ctx.translate(-cx, -focusY);
    }
    ctx.drawImage(srcEl, cover.offsetX, cover.offsetY, cover.drawW, cover.drawH);
    ctx.restore();

    const rawCanvas = rawCanvasRef.current;
    if (rawCanvas) {
      if (rawCanvas.width !== BENCHMARK_CANVAS_SIZE || rawCanvas.height !== BENCHMARK_CANVAS_SIZE) {
        rawCanvas.width = BENCHMARK_CANVAS_SIZE;
        rawCanvas.height = BENCHMARK_CANVAS_SIZE;
      }
      const rCtx = rawCanvas.getContext('2d');
      if (rCtx) {
        rCtx.save();
        rCtx.clearRect(0, 0, BENCHMARK_CANVAS_SIZE, BENCHMARK_CANVAS_SIZE);
        if (mirrored) {
          rCtx.translate(BENCHMARK_CANVAS_SIZE, 0);
          rCtx.scale(-1, 1);
        }
        rCtx.drawImage(prep, 0, 0);
        rCtx.restore();
      }
    }

    return {
      canvas: prep,
      width: BENCHMARK_CANVAS_SIZE,
      height: BENCHMARK_CANVAS_SIZE,
      cacheKey: isWebcam
        ? ''
        : `${fixtureId}|${lighting}|${simulatedRollDeg}|${selfieCrop ? 'crop' : 'full'}`,
      isStatic: !isWebcam,
      videoElement: isWebcam ? activeVideoEl : null,
    };
  }, [fixtureId, lighting, simulatedRollDeg, mirrored, selfieCrop, effectiveWebcamActive, activeVideoEl]);

  // Initialize active ARProvider cleanly on engine switch
  useEffect(() => {
    if (!open || activeTab !== 'benchmark') return;
    const canvas = engineCanvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    readyProviderIdRef.current = null;
    setInitializing(true);
    setInitResult(null);
    setTelemetry(null);
    setCompositingAudit(null);
    infSeriesRef.current.clear();
    rndSeriesRef.current.clear();
    gpuSeriesRef.current.clear();
    e2eSeriesRef.current.clear();
    camRateRef.current.clear();
    trkRateRef.current.clear();
    rndRateRef.current.clear();
    setFpsCounters({ cameraFps: null, trackingFps: null, renderFps: null });

    const provider = createARProvider(activeEngineId);
    providerRef.current = provider;

    (async () => {
      const res = await provider.initialize({
        canvas,
        width: BENCHMARK_CANVAS_SIZE,
        height: BENCHMARK_CANVAS_SIZE,
        mirrored,
        mediaStream: fixtureId === 'live-webcam' ? (liveStream || labStream) : null,
        schedulerConfig,
      });

      if (cancelled) {
        await provider.dispose();
        return;
      }

      setInitResult(res);
      setInitializing(false);
      setSummaryRows((prev) => ({
        ...prev,
        [activeEngineId]: {
          ...prev[activeEngineId],
          status: res.status,
          initTimeMs: res.initTimeMs,
          webglRenderer: res.webglRenderer,
          blockerReason: res.blockerReason,
        },
      }));

      if (res.status === 'ready') {
        readyProviderIdRef.current = activeEngineId;
        await provider.applyEffect(activeEffect);
        provider.setRenderOptions({
          mirrored,
          beardDensity,
          saltPepperMix,
          skinLightingTransfer,
          apparentLength,
          edgeSoftness,
          normalMapStrength,
          shaderViewMode,
          regionWeights,
        });
      }
    })();

    return () => {
      cancelled = true;
      readyProviderIdRef.current = null;
      const toDispose = providerRef.current;
      providerRef.current = null;
      if (toDispose) {
        void toDispose.dispose();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTab, activeEngineId]);

  useEffect(() => {
    const provider = providerRef.current;
    if (!provider || readyProviderIdRef.current !== activeEngineId) return;
    void provider.applyEffect(activeEffect);
  }, [activeEngineId, activeEffect, initResult?.status]);

  useEffect(() => {
    const provider = providerRef.current;
    if (!provider || readyProviderIdRef.current !== activeEngineId) return;
    provider.setSchedulerConfig?.(schedulerConfig);
  }, [activeEngineId, schedulerConfig, initResult?.status]);

  useEffect(() => {
    const provider = providerRef.current;
    if (!provider || readyProviderIdRef.current !== activeEngineId) return;
    provider.setRenderOptions({
      mirrored,
      beardDensity,
      saltPepperMix,
      skinLightingTransfer,
      apparentLength,
      edgeSoftness,
      normalMapStrength,
      shaderViewMode,
      regionWeights,
    });
  }, [
    activeEngineId,
    mirrored,
    beardDensity,
    saltPepperMix,
    skinLightingTransfer,
    apparentLength,
    edgeSoftness,
    normalMapStrength,
    shaderViewMode,
    regionWeights,
    initResult?.status,
  ]);

  // Main render loop (on-demand for static fixtures; requestVideoFrameCallback + rAF for live webcam)
  useEffect(() => {
    if (!open || activeTab !== 'benchmark') return;
    const prepared = prepareInputFrame();
    if (!prepared) return;

    const provider = providerRef.current;
    if (!provider || readyProviderIdRef.current !== activeEngineId) return;

    if (prepared.isStatic) {
      const seq = ++renderSeqRef.current;
      let active = true;
      (async () => {
        const t = await provider.renderSourceFrame({
          source: prepared.canvas,
          sourceWidth: prepared.width,
          sourceHeight: prepared.height,
          timestampMs: performance.now(),
          isStaticFixture: true,
          staticCacheKey: prepared.cacheKey,
        });
        if (!active || seq !== renderSeqRef.current) return;
        setTelemetry(t);

        if (t.inferenceExecuted) infSeriesRef.current.push(t.trackingLatencyMs);
        rndSeriesRef.current.push(t.renderLatencyMs);
        if (typeof t.gpuCompletionMs === 'number') gpuSeriesRef.current.push(t.gpuCompletionMs);
        e2eSeriesRef.current.push(t.totalFrameLatencyMs);

        const infStats = infSeriesRef.current.summarize();
        const rndStats = rndSeriesRef.current.summarize();
        const gpuStats = gpuSeriesRef.current.summarize();
        const e2eStats = e2eSeriesRef.current.summarize();
        setLatencyStats({
          inference: infStats,
          renderSubmit: rndStats,
          gpuCompletion: gpuStats,
          endToEnd: e2eStats,
        });

        setSummaryRows((prev) => ({
          ...prev,
          [activeEngineId]: {
            ...prev[activeEngineId],
            status: 'ready',
            avgTrackingMs: infStats.median,
            avgRenderMs: rndStats.median,
            avgTotalLatencyMs: e2eStats.median,
            measuredFps:
              infStats.median && infStats.median > 0
                ? Number(Math.min(60, 1000 / infStats.median).toFixed(1))
                : null,
            alignmentErrorPx: t.alignmentErrorPx,
            trackingJitterPx: t.trackingJitterPx,
            memoryUsedMb: t.memoryUsedMb,
          },
        }));
      })();
      return () => {
        active = false;
      };
    }

    // Live Webcam Mode with separate Camera FPS (requestVideoFrameCallback), Tracking FPS, Render FPS
    let cancelled = false;
    let rafId = 0;
    let lastVideoTime = -1;
    let lastUiFlush = 0;
    let rvfcId: number | null = null;
    const vid = prepared.videoElement as (HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    }) | null;

    const onVideoFrame = () => {
      if (cancelled) return;
      camRateRef.current.mark(performance.now());
      if (vid?.requestVideoFrameCallback) {
        rvfcId = vid.requestVideoFrameCallback(onVideoFrame);
      }
    };
    if (vid?.requestVideoFrameCallback) {
      rvfcId = vid.requestVideoFrameCallback(onVideoFrame);
    }

    const tick = async () => {
      if (cancelled) return;
      const frame = prepareInputFrame();
      if (frame && providerRef.current && readyProviderIdRef.current === activeEngineId) {
        const now = performance.now();
        const hasNewCam = frame.videoElement
          ? frame.videoElement.currentTime !== lastVideoTime
          : true;
        if (hasNewCam && frame.videoElement) {
          lastVideoTime = frame.videoElement.currentTime;
          if (!vid?.requestVideoFrameCallback) camRateRef.current.mark(now);
        }

        const t = await providerRef.current.renderSourceFrame({
          source: frame.canvas,
          sourceWidth: frame.width,
          sourceHeight: frame.height,
          timestampMs: now,
          hasNewCameraFrame: hasNewCam,
          isStaticFixture: false,
        });
        if (cancelled) return;

        rndRateRef.current.mark(now);
        if (t.inferenceExecuted) {
          trkRateRef.current.mark(now);
          infSeriesRef.current.push(t.trackingLatencyMs);
        }
        rndSeriesRef.current.push(t.renderLatencyMs);
        if (typeof t.gpuCompletionMs === 'number') gpuSeriesRef.current.push(t.gpuCompletionMs);
        e2eSeriesRef.current.push(t.totalFrameLatencyMs);

        if (now - lastUiFlush >= 350) {
          lastUiFlush = now;
          setTelemetry(t);
          const camFps = camRateRef.current.getRate(now);
          const trkFps = trkRateRef.current.getRate(now);
          const rndFps = rndRateRef.current.getRate(now);
          setFpsCounters({ cameraFps: camFps, trackingFps: trkFps, renderFps: rndFps });
          const infStats = infSeriesRef.current.summarize();
          const rndStats = rndSeriesRef.current.summarize();
          const gpuStats = gpuSeriesRef.current.summarize();
          const e2eStats = e2eSeriesRef.current.summarize();
          setLatencyStats({
            inference: infStats,
            renderSubmit: rndStats,
            gpuCompletion: gpuStats,
            endToEnd: e2eStats,
          });
          setSummaryRows((prev) => ({
            ...prev,
            [activeEngineId]: {
              ...prev[activeEngineId],
              status: 'ready',
              measuredFps: rndFps,
              avgTrackingMs: infStats.median,
              avgRenderMs: rndStats.median,
              avgTotalLatencyMs: e2eStats.median,
              alignmentErrorPx: t.alignmentErrorPx,
              trackingJitterPx: t.trackingJitterPx,
              memoryUsedMb: t.memoryUsedMb,
            },
          }));
        }
      }
      if (!cancelled) {
        rafId = requestAnimationFrame(() => {
          void tick();
        });
      }
    };

    rafId = requestAnimationFrame(() => {
      void tick();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (rvfcId !== null && vid?.cancelVideoFrameCallback) {
        vid.cancelVideoFrameCallback(rvfcId);
      }
    };
  }, [
    open,
    activeTab,
    activeEngineId,
    activeEffect,
    fixtureId,
    lighting,
    simulatedRollDeg,
    mirrored,
    selfieCrop,
    shaderViewMode,
    beardDensity,
    saltPepperMix,
    apparentLength,
    edgeSoftness,
    normalMapStrength,
    skinLightingTransfer,
    regionWeights,
    schedulerConfig,
    initResult?.status,
    loadedImageTick,
    prepareInputFrame,
  ]);

  const handleRunCompositingAudit = useCallback(() => {
    const provider = providerRef.current;
    const prepared = prepareInputFrame();
    if (!provider?.runCompositingIdentityAudit || !prepared) return;
    const res = provider.runCompositingIdentityAudit({
      source: prepared.canvas,
      sourceWidth: prepared.width,
      sourceHeight: prepared.height,
      mirrored,
    });
    if (res) setCompositingAudit(res);
  }, [prepareInputFrame, mirrored]);

  const handleRunInferenceSweep = useCallback(async () => {
    const provider = providerRef.current;
    const prepared = prepareInputFrame();
    if (!provider?.runInferenceExperimentSweep || !prepared || runningSweep) return;
    setRunningSweep(true);
    try {
      const rows = await provider.runInferenceExperimentSweep({
        source: prepared.canvas,
        sourceWidth: prepared.width,
        sourceHeight: prepared.height,
        samplesPerConfig: 6,
      });
      setSweepRows(rows);
    } finally {
      setRunningSweep(false);
    }
  }, [prepareInputFrame, runningSweep]);

  const handleRunSustainedBenchmark = useCallback(async () => {
    const provider = providerRef.current;
    const prepared = prepareInputFrame();
    if (!provider?.runSustainedBenchmarkSuite || !prepared || runningSustained) return;
    const ctrl = new AbortController();
    sustainedAbortRef.current = ctrl;
    setRunningSustained(true);
    setSustainedProgress('Starting 300×3 sustained benchmark…');
    try {
      const rows = await provider.runSustainedBenchmarkSuite({
        source: prepared.canvas,
        sourceWidth: prepared.width,
        sourceHeight: prepared.height,
        framesPerRepeat: 300,
        repeats: 3,
        minDurationMs: sustainedDurationMode === '30s-x3' ? 30000 : 0,
        testWorkerOffload: true,
        onProgress: setSustainedProgress,
        signal: ctrl.signal,
      });
      setSustainedRows(rows);
    } finally {
      sustainedAbortRef.current = null;
      setRunningSustained(false);
      setSustainedProgress('');
    }
  }, [prepareInputFrame, runningSustained, sustainedDurationMode]);

  const handleAbortSustainedBenchmark = useCallback(() => {
    sustainedAbortRef.current?.abort();
  }, []);

  const handleRunScreenSpaceAudit = useCallback(async () => {
    const provider = providerRef.current;
    if (!provider?.runScreenSpaceFacialHairAudit || runningScreenSpaceAudit) return;
    setRunningScreenSpaceAudit(true);
    try {
      const scenarios: Array<{
        id: string;
        label: string;
        fixture: Exclude<FixtureId, 'live-webcam'>;
        mirrored: boolean;
        rollDeg: number;
      }> = [
        { id: 'clean-normal', label: 'Portrait B (Clean Jaw, Normal)', fixture: 'portrait-clean', mirrored: false, rollDeg: 0 },
        { id: 'clean-mirrored', label: 'Portrait B (Mirrored)', fixture: 'portrait-clean', mirrored: true, rollDeg: 0 },
        { id: 'clean-roll-12', label: 'Portrait B (Roll +12°)', fixture: 'portrait-clean', mirrored: false, rollDeg: 12 },
        { id: 'frontal-ref', label: 'Portrait A (Frontal Smile)', fixture: 'portrait-ref', mirrored: false, rollDeg: 0 },
        { id: 'lowkey-roll-neg10', label: 'Portrait C (Low-Key, Roll -10°)', fixture: 'portrait-lowkey', mirrored: false, rollDeg: -10 },
      ];

      const results: ScreenSpaceFacialHairAuditResult[] = [];
      const tmp = document.createElement('canvas');
      tmp.width = BENCHMARK_CANVAS_SIZE;
      tmp.height = BENCHMARK_CANVAS_SIZE;
      const ctx = tmp.getContext('2d');
      if (!ctx) return;

      for (const sc of scenarios) {
        const img = loadedImagesRef.current.get(sc.fixture);
        if (!img || img.naturalWidth <= 0) continue;
        const cover = computeCoverRect(
          img.naturalWidth,
          img.naturalHeight,
          BENCHMARK_CANVAS_SIZE,
          BENCHMARK_CANVAS_SIZE
        );
        const cx = BENCHMARK_CANVAS_SIZE / 2;
        const cy = BENCHMARK_CANVAS_SIZE / 2;
        ctx.save();
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, BENCHMARK_CANVAS_SIZE, BENCHMARK_CANVAS_SIZE);
        if (sc.rollDeg !== 0) {
          ctx.translate(cx, cy);
          ctx.rotate((sc.rollDeg * Math.PI) / 180);
          ctx.scale(1.14, 1.14);
          ctx.translate(-cx, -cy);
        }
        ctx.translate(cx, cy * 0.92);
        ctx.scale(1.65, 1.65);
        ctx.translate(-cx, -BENCHMARK_CANVAS_SIZE * 0.3);
        ctx.drawImage(img, cover.offsetX, cover.offsetY, cover.drawW, cover.drawH);
        ctx.restore();

        const res = await provider.runScreenSpaceFacialHairAudit({
          scenarioId: sc.id,
          scenarioLabel: sc.label,
          source: tmp,
          sourceWidth: BENCHMARK_CANVAS_SIZE,
          sourceHeight: BENCHMARK_CANVAS_SIZE,
          mirrored: sc.mirrored,
          rollDeg: sc.rollDeg,
        });
        results.push(res);
      }
      setScreenSpaceAudits(results);
    } finally {
      setRunningScreenSpaceAudit(false);
    }
  }, [runningScreenSpaceAudit]);

  const handleRunRuntimeRegression = useCallback(async () => {
    const provider = providerRef.current;
    const canvas = engineCanvasRef.current;
    const prepared = prepareInputFrame();
    if (!provider || !canvas || !prepared || runningRegression) return;
    setRunningRegression(true);
    try {
      const report = await runEndToEndRuntimeRegressionSuite({
        provider,
        canvas,
        source: prepared.canvas,
        sourceWidth: prepared.width,
        sourceHeight: prepared.height,
        isSoftwareWebGL: Boolean(initResult?.isSoftwareWebGL),
      });
      setRuntimeRegression(report);
    } finally {
      setRunningRegression(false);
    }
  }, [prepareInputFrame, runningRegression, initResult?.isSoftwareWebGL]);

  const qualityGates: QualityGateRecord[] = useMemo(() => {
    const qaPass = Object.values(qaStatus).filter((v) => v === 'pass').length;
    const totalSustainedSamples = sustainedRows.reduce((s, r) => s + r.totalSamples, 0);
    const workerRow = sustainedRows.find((r) => r.inferenceThread === 'worker' && r.totalSamples > 0);
    const hwRows = sustainedRows.filter(
      (r) => r.environmentClass === 'hardware_accelerated' && r.totalSamples >= 300
    );
    const bestHwFps = hwRows.length > 0 ? Math.min(...hwRows.map((r) => r.medianEffectiveFps)) : null; // Diagnostic only; never B2.
    const totalScreenLipViolations =
      screenSpaceAudits.length > 0
        ? screenSpaceAudits.reduce(
            (s, a) => s + a.lipScreenSpaceAlteredPixels + a.mouthInteriorAlteredPixels,
            0
          )
        : null;

    return evaluateQualityGates({
      isSoftwareWebGL: Boolean(initResult?.isSoftwareWebGL ?? true),
      compositingAuditPassed: compositingAudit ? compositingAudit.passed : null,
      screenSpaceLipViolations: totalScreenLipViolations,
      sustainedSamplesCompleted: totalSustainedSamples,
      sustainedHardwareMedianFps: bestHwFps,
      workerOffloadActive: Boolean(workerRow),
      hairSegmenterReady: hairStatus.segmenterReady,
      hairRecolorVerified: hairStatus.hairRecolorVerified,
      trumpWigRendered: hairStatus.trumpWigRendered,
      runtimeRegressionPassed: runtimeRegression ? runtimeRegression.passedAll : null,
      humanQaPassedCount: qaPass,
      humanQaTotalCount: WEBCAM_QA_SCENARIOS.length,
    });
  }, [
    qaStatus,
    sustainedRows,
    screenSpaceAudits,
    initResult?.isSoftwareWebGL,
    compositingAudit,
    hairStatus,
    runtimeRegression,
  ]);

  const handleExportJson = useCallback(() => {
    const memPerf = (
      performance as Performance & {
        memory?: { usedJSHeapSize?: number; totalJSHeapSize?: number };
      }
    ).memory;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const snapshot: FullBenchmarkSnapshot & {
      inferenceExperimentSweep: InferenceExperimentRow[];
      sustainedBenchmarkP0: SustainedBenchmarkConfigRow[];
      screenSpaceFacialHairAuditP1: ScreenSpaceFacialHairAuditResult[];
      endToEndRuntimeRegressionP2: RuntimeRegressionReport | null;
      hairEngineFoundationP3: HairEngineStatusSnapshot;
      independentQualityGatesP4: QualityGateRecord[];
      pixelExclusionAudit: ARFrameTelemetry['pixelAudit'];
      liveWebcamHumanQaChecklist: Record<string, QaCheckStatus>;
    } = {
      capturedAtIso: new Date().toISOString(),
      environment: {
        webglRenderer: initResult?.webglRenderer || 'unknown',
        webgl2Supported: true,
        isSoftwareWebGL: Boolean(initResult?.isSoftwareWebGL),
        environmentClass: initResult?.isSoftwareWebGL
          ? 'software_swiftshader'
          : 'hardware_accelerated',
        timerQuerySupported: Boolean(initResult?.timerQuerySupported),
        requestVideoFrameCallbackSupported:
          typeof HTMLVideoElement !== 'undefined' &&
          'requestVideoFrameCallback' in HTMLVideoElement.prototype,
        hardwareConcurrency: navigator.hardwareConcurrency || null,
        deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
        userAgent: navigator.userAgent,
      },
      inputDescription:
        fixtureId === 'live-webcam'
          ? 'Live physical webcam MediaStream'
          : `Static portrait fixture (${fixtureId}, ${selfieCrop ? '1.65x selfie crop' : '1.0x full'}, ${lighting}, ${simulatedRollDeg}deg)`,
      schedulerConfig: {
        delegate: telemetry?.schedulerInfo?.delegate || 'CPU',
        inferenceMaxDim: schedulerConfig.inferenceMaxDim,
        adaptiveStride: schedulerConfig.adaptiveStride,
        temporalInterpolation: schedulerConfig.temporalInterpolation,
        conservativePrediction: schedulerConfig.conservativePrediction,
      },
      initTimeMs: initResult?.initTimeMs ?? null,
      fps: fpsCounters,
      latenciesMs: latencyStats,
      transformConsistencyRmsPx: telemetry?.alignmentErrorPx ?? null,
      trackingJitterPx: telemetry?.trackingJitterPx ?? null,
      memory: {
        jsHeapUsedMb:
          memPerf?.usedJSHeapSize !== undefined
            ? Number((memPerf.usedJSHeapSize / (1024 * 1024)).toFixed(1))
            : null,
        jsHeapTotalMb:
          memPerf?.totalJSHeapSize !== undefined
            ? Number((memPerf.totalJSHeapSize / (1024 * 1024)).toFixed(1))
            : null,
        estimatedRendererTextureMb: telemetry?.estimatedTextureGpuMb ?? 0,
        wasmAndGpuNote:
          'JS Heap excludes opaque MediaPipe WASM linear memory and driver GPU VRAM.',
      },
      compositingAudit,
      inferenceExperimentSweep: sweepRows,
      sustainedBenchmarkP0: sustainedRows,
      screenSpaceFacialHairAuditP1: screenSpaceAudits,
      endToEndRuntimeRegressionP2: runtimeRegression,
      hairEngineFoundationP3: hairStatus,
      independentQualityGatesP4: qualityGates,
      pixelExclusionAudit: telemetry?.pixelAudit ?? null,
      liveWebcamHumanQaChecklist: qaStatus,
    };

    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iconify-native-ar-validation-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [
    initResult,
    fixtureId,
    selfieCrop,
    lighting,
    simulatedRollDeg,
    telemetry,
    schedulerConfig,
    fpsCounters,
    latencyStats,
    compositingAudit,
    sweepRows,
    sustainedRows,
    screenSpaceAudits,
    runtimeRegression,
    hairStatus,
    qualityGates,
    qaStatus,
  ]);

  if (!open) return null;

  const isBlocked =
    initResult?.status === 'blocked_credentials' ||
    initResult?.status === 'blocked_license' ||
    initResult?.status === 'error';

  const qaPassedCount = Object.values(qaStatus).filter((v) => v === 'pass').length;
  const qaFailedCount = Object.values(qaStatus).filter((v) => v === 'fail').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/95 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Native AR Validation & Benchmark Laboratory"
      data-testid="ar-benchmark-lab-modal"
    >
      {/* Hidden self-contained lab webcam video */}
      <video ref={labVideoRef} playsInline muted className="hidden" />

      <div className="w-full max-w-[1400px] rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Header Bar */}
        <header className="px-4 sm:px-5 py-3 border-b border-zinc-800 bg-zinc-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-violet-600/20 border border-violet-500/40 flex items-center justify-center shrink-0">
              <Gauge className="w-4 h-4 text-violet-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                  {lang === 'vi'
                    ? 'Native AR Validation & Benchmark Lab'
                    : 'Native AR Validation & Benchmark Lab'}
                </h2>
                {initResult && (
                  <span
                    data-testid="env-class-badge"
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                      initResult.isSoftwareWebGL
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    {initResult.isSoftwareWebGL
                      ? 'SOFTWARE GL (SWIFTSHADER) · NOT TARGET GPU'
                      : 'HARDWARE ACCELERATED GPU'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 truncate">
                Separate Camera/Track/Render FPS · Median/P95/Worst Latency · Pixel-Area Exclusion · No-Filter Identity Audit (G2)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center rounded-lg bg-zinc-950 p-1 border border-zinc-800 flex-wrap">
              {(
                [
                  { id: 'benchmark', label: 'Engine & Bench' },
                  { id: 'beyond-wigs', label: 'Beyond Wigs (Exp A/B/C)' },
                  { id: 'hair-engine', label: 'Hair Engine (P3)' },
                  { id: 'quality-gates', label: 'Quality Gates (P4)' },
                  { id: 'webcam-qa', label: `Human QA (${qaPassedCount}/10)` },
                  { id: 'sdk-scope', label: 'External SDKs' },
                  { id: 'hair-research', label: 'Hair Blueprint' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    activeTab === tab.id
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="export-benchmark-json"
              onClick={handleExportJson}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Benchmark Lab"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'benchmark' && (
            <>
              {/* Engine Selector */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {ENGINE_TABS.map((eng) => {
                  const row = summaryRows[eng.id];
                  const selected = activeEngineId === eng.id;
                  const statusTone =
                    row.status === 'ready'
                      ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30'
                      : row.status === 'blocked_credentials' || row.status === 'blocked_license'
                        ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                        : 'text-zinc-400 bg-zinc-800 border-zinc-700';

                  return (
                    <button
                      key={eng.id}
                      type="button"
                      data-testid={`engine-btn-${eng.id}`}
                      onClick={() => setActiveEngineId(eng.id)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-zinc-900 border-violet-500 ring-1 ring-violet-500/40'
                          : 'bg-zinc-900/50 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold text-violet-400">
                          {eng.badge}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${statusTone}`}>
                          {row.status === 'ready'
                            ? `READY · ${row.initTimeMs ?? 0}ms`
                            : row.status === 'blocked_credentials'
                              ? 'BLOCKED · TOKEN'
                              : row.status === 'blocked_license'
                                ? 'BLOCKED · LICENSE'
                                : row.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-white mt-1">
                        {eng.shortName}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Workspace Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left 8 cols: Viewports + Corrected Telemetry + Audit Results */}
                <div className="lg:col-span-8 space-y-3">
                  {/* Viewport Mode Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center rounded-lg bg-zinc-900 border border-zinc-800 p-0.5 text-[11px]">
                      {(
                        [
                          { id: 'side-by-side', label: 'Side-by-Side' },
                          { id: 'filtered-only', label: 'Filtered Only' },
                          { id: 'raw-only', label: 'Raw Only' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setViewportLayout(m.id)}
                          className={`px-2.5 py-1 rounded-md font-semibold ${
                            viewportLayout === m.id
                              ? 'bg-zinc-800 text-white'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        data-testid="run-compositing-audit-btn"
                        disabled={activeEngineId !== 'native-webgl' || initResult?.status !== 'ready'}
                        onClick={handleRunCompositingAudit}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 text-emerald-200 text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Identity Audit (G2)
                      </button>
                      <button
                        type="button"
                        data-testid="run-screenspace-audit-btn"
                        disabled={
                          activeEngineId !== 'native-webgl' ||
                          initResult?.status !== 'ready' ||
                          runningScreenSpaceAudit
                        }
                        onClick={() => void handleRunScreenSpaceAudit()}
                        className="px-2.5 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 text-sky-200 text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        {runningScreenSpaceAudit ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ClipboardCheck className="w-3.5 h-3.5" />
                        )}
                        {runningScreenSpaceAudit ? 'Auditing…' : 'Screen-Space Lip Audit (P1)'}
                      </button>
                      <button
                        type="button"
                        data-testid="run-runtime-regression-btn"
                        disabled={
                          activeEngineId !== 'native-webgl' ||
                          initResult?.status !== 'ready' ||
                          runningRegression
                        }
                        onClick={() => void handleRunRuntimeRegression()}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 text-amber-200 text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        {runningRegression ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {runningRegression ? 'Testing…' : 'E2E Runtime Regression (P2)'}
                      </button>
                      <button
                        type="button"
                        data-testid="run-inference-sweep-btn"
                        disabled={
                          activeEngineId !== 'native-webgl' ||
                          initResult?.status !== 'ready' ||
                          runningSweep
                        }
                        onClick={() => void handleRunInferenceSweep()}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-200 text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        {runningSweep ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        {runningSweep ? 'Sweeping…' : 'Quick Sweep'}
                      </button>
                      <div className="flex items-center rounded-lg border border-violet-500/40 bg-violet-500/10 overflow-hidden">
                        <select
                          aria-label="Sustained benchmark mode"
                          value={sustainedDurationMode}
                          onChange={(e) => setSustainedDurationMode(e.target.value as '300x3' | '30s-x3')}
                          disabled={runningSustained}
                          className="bg-transparent text-violet-200 text-[10px] font-mono px-1.5 py-1.5 outline-none border-r border-violet-500/30"
                        >
                          <option value="300x3" className="bg-zinc-950">300×3</option>
                          <option value="30s-x3" className="bg-zinc-950">30s×3</option>
                        </select>
                        <button
                          type="button"
                          data-testid="run-sustained-bench-btn"
                          disabled={
                            activeEngineId !== 'native-webgl' ||
                            initResult?.status !== 'ready' ||
                            runningSustained
                          }
                          onClick={() => void handleRunSustainedBenchmark()}
                          className="px-2.5 py-1.5 hover:bg-violet-500/25 disabled:opacity-40 text-violet-200 text-[11px] font-semibold flex items-center gap-1.5"
                        >
                          {runningSustained ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Gauge className="w-3.5 h-3.5" />
                          )}
                          {runningSustained ? 'Running P0…' : 'Sustained P0 + Worker'}
                        </button>
                        {runningSustained && (
                          <button
                            type="button"
                            onClick={handleAbortSustainedBenchmark}
                            className="px-2 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[10px] font-mono font-bold border-l border-violet-500/30"
                          >
                            Stop
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Side-by-Side / Single Viewports */}
                  <div
                    className={`grid gap-3 ${
                      viewportLayout === 'side-by-side' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 max-w-[540px]'
                    }`}
                  >
                    <div
                      className={`rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden ${
                        viewportLayout === 'filtered-only' ? 'hidden' : ''
                      }`}
                    >
                      <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-zinc-200">
                          Raw Source ({fixtureId === 'live-webcam' ? 'Live Webcam' : 'Fixture'})
                        </span>
                        <span className="font-mono text-zinc-400">
                          {BENCHMARK_CANVAS_SIZE}×{BENCHMARK_CANVAS_SIZE} · {lighting} · {simulatedRollDeg}°
                        </span>
                      </div>
                      <div className="relative aspect-square bg-black">
                        <canvas
                          ref={rawCanvasRef}
                          width={BENCHMARK_CANVAS_SIZE}
                          height={BENCHMARK_CANVAS_SIZE}
                          data-testid="benchmark-raw-canvas"
                          className="w-full h-full object-contain block"
                        />
                      </div>
                    </div>

                    <div
                      className={`rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden ${
                        viewportLayout === 'raw-only' ? 'hidden' : ''
                      }`}
                    >
                      <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-violet-300 truncate">
                          {activeReport.displayName}
                        </span>
                        <span className="font-mono text-zinc-400 shrink-0">
                          {shaderViewMode.toUpperCase()}
                        </span>
                      </div>
                      <div className="relative aspect-square bg-black">
                        <canvas
                          key={activeEngineId}
                          ref={engineCanvasRef}
                          width={BENCHMARK_CANVAS_SIZE}
                          height={BENCHMARK_CANVAS_SIZE}
                          data-testid="benchmark-engine-canvas"
                          className={`w-full h-full object-contain block ${isBlocked ? 'opacity-15' : ''}`}
                        />

                        {initializing && (
                          <div className="absolute inset-0 bg-zinc-950/90 flex flex-col items-center justify-center gap-2 p-4 text-center">
                            <RefreshCw className="w-6 h-6 text-violet-400 animate-spin" />
                            <div className="text-xs font-semibold text-white">
                              Initializing {activeReport.sdkPackage}…
                            </div>
                          </div>
                        )}

                        {!initializing && isBlocked && initResult && (
                          <div
                            data-testid="sdk-blocker-panel"
                            className="absolute inset-0 bg-zinc-950/95 p-4 flex flex-col justify-center overflow-y-auto space-y-2.5"
                          >
                            <div className="flex items-center gap-2 text-amber-300">
                              <ShieldAlert className="w-5 h-5 shrink-0" />
                              <span className="text-xs font-mono font-bold uppercase">
                                {initResult.status === 'blocked_credentials'
                                  ? 'External Credentials Required'
                                  : 'Domain-Bound License Key Required'}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-200 leading-relaxed">
                              {initResult.blockerReason}
                            </p>
                            {initResult.details && (
                              <div className="text-[11px] font-mono text-emerald-300 bg-emerald-950/50 border border-emerald-800/60 rounded-lg px-2.5 py-1.5">
                                {initResult.details}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Corrected Scientific Telemetry Strip */}
                  <div
                    data-testid="telemetry-strip"
                    data-status={initResult?.status || 'uninitialized'}
                    data-init-ms={initResult?.initTimeMs ?? ''}
                    data-tracking-ms={telemetry?.trackingLatencyMs ?? ''}
                    data-render-ms={telemetry?.renderLatencyMs ?? ''}
                    data-align-px={telemetry?.alignmentErrorPx ?? ''}
                    data-lip-pixel-pct={telemetry?.pixelAudit?.lipPixelOverlapPct ?? ''}
                    className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2"
                  >
                    <MetricTile
                      label="Video Deliv / Trk / rAF"
                      value={
                        fixtureId === 'live-webcam'
                          ? `${fpsCounters.cameraFps ?? 0}/${fpsCounters.trackingFps ?? 0}/${fpsCounters.renderFps ?? 0}`
                          : 'N/A (Static)'
                      }
                      sub={
                        fixtureId === 'live-webcam' && telemetry?.schedulerInfo
                          ? `${telemetry.schedulerInfo.delegate} · stride ${telemetry.schedulerInfo.currentStride}x`
                          : 'Video FPS N/A on static fixture'
                      }
                    />
                    <MetricTile
                      label="Inference (ms)"
                      value={
                        latencyStats.inference.median !== null
                          ? `${latencyStats.inference.median} ms`
                          : '—'
                      }
                      sub={
                        latencyStats.inference.p95 !== null
                          ? `P95 ${latencyStats.inference.p95} · Max ${latencyStats.inference.worst}`
                          : 'Median / P95 / Max'
                      }
                    />
                    <MetricTile
                      label="Render Submit"
                      value={
                        latencyStats.renderSubmit.median !== null
                          ? `${latencyStats.renderSubmit.median} ms`
                          : '—'
                      }
                      sub={
                        latencyStats.gpuCompletion.median !== null
                          ? `GPU ${latencyStats.gpuCompletion.median}ms`
                          : 'GPU timer: N/A'
                      }
                    />
                    <MetricTile
                      label="Transform Consist."
                      value={telemetry ? `${telemetry.alignmentErrorPx.toFixed(3)} px` : '—'}
                      sub="Not anatomical GT"
                    />
                    <MetricTile
                      label="Lip Pixel Overlap"
                      value={
                        telemetry?.pixelAudit
                          ? `${telemetry.pixelAudit.lipPixelOverlapPct.toFixed(3)}%`
                          : '—'
                      }
                      sub={
                        telemetry?.pixelAudit
                          ? `${telemetry.pixelAudit.lipNonZeroPixels}/${telemetry.pixelAudit.lipTotalPixels} px`
                          : '1024px raster scan'
                      }
                      highlight={Boolean(telemetry?.pixelAudit?.passed)}
                    />
                    <MetricTile
                      label="JS Heap (Excl. WASM)"
                      value={
                        telemetry?.memoryUsedMb !== null && telemetry?.memoryUsedMb !== undefined
                          ? `${telemetry.memoryUsedMb} MB`
                          : 'N/A'
                      }
                      sub={
                        telemetry?.estimatedTextureGpuMb !== undefined
                          ? `Tex ~${telemetry.estimatedTextureGpuMb} MB`
                          : 'Not total RAM'
                      }
                    />
                  </div>

                  {/* G2 Compositing Identity Audit Card */}
                  {compositingAudit && (
                    <div
                      data-testid="compositing-audit-result"
                      data-passed={String(compositingAudit.passed)}
                      data-mean-diff={compositingAudit.meanAbsRgbDiff}
                      data-skin-diff={compositingAudit.unmodifiedSkinDiffWithBeard}
                      data-lip-diff={compositingAudit.lipRegionDiffWithBeard}
                      className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                        compositingAudit.passed
                          ? 'border-emerald-500/40 bg-emerald-950/25'
                          : 'border-rose-500/40 bg-rose-950/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400" />
                          Gate G2 · No-Filter Compositing Identity Audit
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                            compositingAudit.passed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {compositingAudit.passed ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px] text-zinc-200">
                        <div>No-Filter RGB Δ: {compositingAudit.meanAbsRgbDiff}/255</div>
                        <div>Max Δ: {compositingAudit.maxChannelDiff}/255</div>
                        <div>Min Alpha: {compositingAudit.minAlpha}/255</div>
                        <div>Forehead Δ: {compositingAudit.unmodifiedSkinDiffWithBeard}/255</div>
                        <div>Lip Interior Δ: {compositingAudit.lipRegionDiffWithBeard}/255</div>
                      </div>
                      <p className="text-[11px] text-zinc-400">{compositingAudit.notes}</p>
                    </div>
                  )}

                  {/* Section 3 Controlled Inference Sweep Table */}
                  {sweepRows.length > 0 && (
                    <div
                      data-testid="inference-sweep-table"
                      className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 border-b border-zinc-800 flex items-center justify-between text-xs">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-violet-400" />
                          Controlled Inference Resolution &amp; Delegate Sweep
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {sweepRows[0].environmentClass}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11px] font-mono">
                          <thead>
                            <tr className="border-b border-zinc-800 bg-zinc-950 text-zinc-400">
                              <th className="py-2 px-3">Delegate</th>
                              <th className="py-2 px-3">Input</th>
                              <th className="py-2 px-3">Inference Med / P95 / Max</th>
                              <th className="py-2 px-3">Render Submit Med</th>
                              <th className="py-2 px-3">Seq. Track FPS</th>
                              <th className="py-2 px-3">Detect %</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/70">
                            {sweepRows.map((r, idx) => (
                              <tr key={idx}>
                                <td className="py-2 px-3 text-white font-bold">{r.delegateActual}</td>
                                <td className="py-2 px-3">{r.inputDimensions}</td>
                                <td className="py-2 px-3 text-violet-300">
                                  {fmtStats(r.inferenceMs)}
                                </td>
                                <td className="py-2 px-3">{r.renderSubmitMs.median ?? '—'} ms</td>
                                <td className="py-2 px-3 text-emerald-300">
                                  {r.effectiveTrackingFps} FPS
                                </td>
                                <td className="py-2 px-3">{r.faceDetectedRatePct}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* P0 Sustained Benchmark Progress & Results (300x3 + Worker + P99 + Long Tasks) */}
                  {runningSustained && sustainedProgress && (
                    <div
                      data-testid="sustained-bench-progress"
                      className="rounded-xl border border-violet-500/40 bg-violet-950/30 px-3.5 py-2.5 text-xs font-mono text-violet-200 flex items-center gap-2"
                    >
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>{sustainedProgress}</span>
                    </div>
                  )}

                  {sustainedRows.length > 0 && (
                    <div
                      data-testid="sustained-benchmark-table"
                      className="rounded-xl border border-violet-500/40 bg-zinc-900 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <Gauge className="w-3.5 h-3.5 text-violet-400" />
                          P0 Sustained Benchmark (300×3 / Worker Verification / P99 / Long Tasks)
                        </span>
                        <span className="font-mono text-[10px] text-amber-300">
                          {sustainedRows[0].hardwareAcceptanceClaimed
                            ? 'HARDWARE ACCEPTED'
                            : 'HW ACCEPTANCE NOT CLAIMED (SWIFTSHADER / PENDING TARGET GPU)'}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[10px] font-mono">
                          <thead>
                            <tr className="border-b border-zinc-800 bg-zinc-950 text-zinc-400">
                              <th className="py-2 px-2.5">Delegate / Thread</th>
                              <th className="py-2 px-2.5">rAF / Inf Samples</th>
                              <th className="py-2 px-2.5">Inference Med / P95 / P99 / Max</th>
                              <th className="py-2 px-2.5">
                                {fixtureId === 'live-webcam' ? 'Live Motion→Paint' : 'Fixture Dispatch→Paint'}
                              </th>
                              <th className="py-2 px-2.5">Render Stalls / Inf Miss</th>
                              <th className="py-2 px-2.5">Long Tasks</th>
                              <th className="py-2 px-2.5">Track Hz / rAF Cadence</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/70">
                            {sustainedRows.map((r, idx) => (
                              <tr key={idx}>
                                <td className="py-2 px-2.5">
                                  <div className="text-white font-bold">
                                    {r.delegateActual} · {r.inferenceThread}
                                    {r.workerType === 'classic' ? ' (Classic)' : ''}
                                  </div>
                                  {r.workerFallbackReason && (
                                    <div className="text-[9px] text-amber-300">
                                      Fallback: {r.workerFallbackReason}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-2.5">
                                  {r.totalSamples} / {r.totalInferences} ({r.repeats.length}×)
                                </td>
                                <td className="py-2 px-2.5 text-violet-300">
                                  {fmtStats(r.aggregatedInferenceMs)}
                                </td>
                                <td className="py-2 px-2.5 text-sky-300">
                                  {r.aggregatedMotionToEffectMs.median !== null
                                    ? `${r.aggregatedMotionToEffectMs.median} / ${r.aggregatedMotionToEffectMs.p95} / ${r.aggregatedMotionToEffectMs.p99} ms`
                                    : '—'}
                                </td>
                                <td className="py-2 px-2.5 text-amber-300">
                                  {r.totalCameraFrameDrops} stalls / {r.totalInferenceDeadlineMisses} inf miss
                                </td>
                                <td className="py-2 px-2.5">
                                  {r.totalLongTasks} (max {r.maxLongTaskMs}ms)
                                </td>
                                <td className="py-2 px-2.5 text-emerald-300">
                                  {r.medianTrackingUpdateHz} Hz / {r.medianRenderFps} rAF
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* P1 Screen-Space Facial Hair Audit Table */}
                  {screenSpaceAudits.length > 0 && (
                    <div
                      data-testid="screenspace-audit-table"
                      className="rounded-xl border border-sky-500/40 bg-zinc-900 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 border-b border-zinc-800 flex items-center justify-between text-xs">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <ClipboardCheck className="w-3.5 h-3.5 text-sky-400" />
                          P1 Final Screen-Space Frame Facial Hair Audit (Lips, Mouth, Skin &amp; Strands)
                        </span>
                        <span className="font-mono text-[10px] text-emerald-300">
                          {screenSpaceAudits.filter((a) => a.passed).length}/{screenSpaceAudits.length} SCENARIOS PASS
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[10px] font-mono">
                          <thead>
                            <tr className="border-b border-zinc-800 bg-zinc-950 text-zinc-400">
                              <th className="py-2 px-2.5">Scenario</th>
                              <th className="py-2 px-2.5">Lip Altered Px</th>
                              <th className="py-2 px-2.5">Mouth Int. Px</th>
                              <th className="py-2 px-2.5">Forehead Δ</th>
                              <th className="py-2 px-2.5">Beard Δ / Strand σ</th>
                              <th className="py-2 px-2.5">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/70">
                            {screenSpaceAudits.map((a) => (
                              <tr key={a.scenarioId}>
                                <td className="py-2 px-2.5 text-white">{a.scenarioLabel}</td>
                                <td className="py-2 px-2.5 text-emerald-300">
                                  {a.lipScreenSpaceAlteredPixels}/{a.lipScreenSpaceTotalPixels} ({a.lipScreenSpaceOverlapPct}%)
                                </td>
                                <td className="py-2 px-2.5 text-emerald-300">
                                  {a.mouthInteriorAlteredPixels}/{a.mouthInteriorTotalPixels} ({a.mouthInteriorOverlapPct}%)
                                </td>
                                <td className="py-2 px-2.5">{a.foreheadSkinRgbDiff}/255</td>
                                <td className="py-2 px-2.5 text-sky-300">
                                  Δ{a.beardZoneRgbDelta} · σ{a.beardStrandTextureStdDev}
                                </td>
                                <td className="py-2 px-2.5">
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-bold ${
                                      a.passed
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : 'bg-rose-500/20 text-rose-300'
                                    }`}
                                  >
                                    {a.passed ? 'PASS' : 'FAIL'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* P2 End-to-End Browser Runtime Regression Results */}
                  {runtimeRegression && (
                    <div
                      data-testid="runtime-regression-report"
                      data-passed={String(runtimeRegression.passedAll)}
                      className="rounded-xl border border-amber-500/40 bg-zinc-900 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 border-b border-zinc-800 flex items-center justify-between text-xs">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                          P2 End-to-End Browser Runtime Regression (Distinct from Node Unit Tests)
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                            runtimeRegression.passedAll
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {runtimeRegression.passedAll
                            ? `ALL ${runtimeRegression.checks.length} RUNTIME CHECKS PASS`
                            : 'RUNTIME FAILURE DETECTED'}
                        </span>
                      </div>
                      <div className="divide-y divide-zinc-800/70 text-[11px]">
                        {runtimeRegression.checks.map((ck) => (
                          <div key={ck.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-white">{ck.name}</div>
                              <div className="text-[10px] font-mono text-zinc-400">{ck.details}</div>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                                ck.passed
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {ck.passed ? 'PASS' : 'FAIL'} · {ck.durationMs}ms
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* GPU & Pose Bar */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-300">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span>
                        POSE Y:{telemetry?.headPose.yawDeg ?? 0}° P:{telemetry?.headPose.pitchDeg ?? 0}° R:{telemetry?.headPose.rollDeg ?? 0}°
                      </span>
                      <span className="text-zinc-700">|</span>
                      <span>
                        EXPR Jaw:{telemetry?.expressions.jawOpen ?? 0} Smile:{telemetry?.expressions.mouthSmile ?? 0}
                      </span>
                      {telemetry?.pixelAudit && (
                        <>
                          <span className="text-zinc-700">|</span>
                          <span className="text-emerald-300">
                            Excl: Lip {telemetry.pixelAudit.lipPixelOverlapPct}% · Mouth {telemetry.pixelAudit.mouthInteriorOverlapPct}% · Nostril {telemetry.pixelAudit.nostrilOverlapPct}% · Eyes {telemetry.pixelAudit.eyeOverlapPct}%
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-zinc-400 truncate max-w-full">
                      <Cpu className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                      <span className="truncate">{initResult?.webglRenderer || 'Probing…'}</span>
                    </div>
                  </div>
                </div>

                {/* Right 4 cols: Input, Scheduler & 7-Region Material Controls */}
                <div className="lg:col-span-4 space-y-3">
                  {/* Live Webcam & Fixtures */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-violet-400" />
                        Input Source
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          data-testid="toggle-selfie-crop-btn"
                          onClick={() => setSelfieCrop((s) => !s)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                            selfieCrop
                              ? 'bg-sky-600/20 border-sky-500 text-sky-300'
                              : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                          }`}
                        >
                          {selfieCrop ? '1.65× Selfie' : '1.0× Full'}
                        </button>
                        <button
                          type="button"
                          data-testid="toggle-mirror-btn"
                          onClick={() => setMirrored((m) => !m)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-semibold border flex items-center gap-1 ${
                            mirrored
                              ? 'bg-violet-600/20 border-violet-500 text-violet-300'
                              : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                          }`}
                        >
                          <FlipHorizontal2 className="w-3 h-3" />
                          {mirrored ? 'Mirrored' : 'Normal'}
                        </button>
                      </div>
                    </div>

                    {/* Direct Real Webcam Launcher */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="start-lab-webcam-btn"
                        onClick={() =>
                          fixtureId === 'live-webcam' && labStream
                            ? (stopLabWebcam(), setFixtureId('portrait-clean'))
                            : void startLabWebcam()
                        }
                        className={`flex-1 py-2 px-3 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1.5 ${
                          fixtureId === 'live-webcam' && effectiveWebcamActive
                            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-200'
                            : 'bg-violet-600/20 border-violet-500/60 text-violet-200 hover:bg-violet-600/30'
                        }`}
                      >
                        {fixtureId === 'live-webcam' && effectiveWebcamActive ? (
                          <>
                            <VideoOff className="w-3.5 h-3.5" />
                            Live Webcam Active (Stop)
                          </>
                        ) : (
                          <>
                            <Video className="w-3.5 h-3.5" />
                            Start Real Webcam Test
                          </>
                        )}
                      </button>
                    </div>
                    {labCamError && (
                      <div className="text-[10px] text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg p-2">
                        {labCamError} (Static fixtures remain available for deterministic diagnostics; Gate G7 requires human webcam test.)
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1">
                      {PORTRAIT_FIXTURES.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          data-testid={`fixture-${f.id}`}
                          onClick={() => setFixtureId(f.id)}
                          className={`px-2 py-1.5 rounded-lg text-[10px] border truncate ${
                            fixtureId === f.id
                              ? 'bg-violet-600/20 border-violet-500 text-white font-semibold'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {LIGHTING_PRESETS.map((lp) => (
                        <button
                          key={lp.id}
                          type="button"
                          data-testid={`lighting-${lp.id}`}
                          onClick={() => setLighting(lp.id)}
                          className={`py-1 rounded-lg text-[10px] font-semibold border ${
                            lighting === lp.id
                              ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {lp.label}
                        </button>
                      ))}
                    </div>

                    <SliderRow
                      label="Simulated Head Roll"
                      value={simulatedRollDeg}
                      min={-18}
                      max={18}
                      step={2}
                      display={`${simulatedRollDeg}°`}
                      testId="slider-head-roll"
                      onChange={setSimulatedRollDeg}
                    />
                  </div>

                  {/* Section 3 Tracking Scheduler Controls */}
                  {activeEngineId === 'native-webgl' && (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2.5">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-violet-400" />
                        Tracking Scheduler (Sec 3)
                      </div>
                      <div className="space-y-1">
                        <div className="text-[10px] text-zinc-400">Inference Input Max Dim</div>
                        <div className="grid grid-cols-4 gap-1">
                          {INFER_RES_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setSchedulerConfig((prev) => ({
                                  ...prev,
                                  inferenceMaxDim: opt.value,
                                }))
                              }
                              className={`py-1 rounded-lg text-[10px] font-mono border ${
                                schedulerConfig.inferenceMaxDim === opt.value
                                  ? 'bg-violet-600/20 border-violet-500 text-white font-bold'
                                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                        <label className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={schedulerConfig.adaptiveStride}
                            onChange={(e) =>
                              setSchedulerConfig((p) => ({ ...p, adaptiveStride: e.target.checked }))
                            }
                            className="accent-violet-500"
                          />
                          <span>Adaptive</span>
                        </label>
                        <label className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={schedulerConfig.temporalInterpolation}
                            onChange={(e) =>
                              setSchedulerConfig((p) => ({
                                ...p,
                                temporalInterpolation: e.target.checked,
                              }))
                            }
                            className="accent-violet-500"
                          />
                          <span>Interp</span>
                        </label>
                        <label className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={schedulerConfig.conservativePrediction}
                            onChange={(e) =>
                              setSchedulerConfig((p) => ({
                                ...p,
                                conservativePrediction: e.target.checked,
                              }))
                            }
                            className="accent-violet-500"
                          />
                          <span>Predict</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Section 4 FacialHairRenderer Material & Diagnostic Views */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-violet-400" />
                      FacialHairRenderer Material (G3)
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {EFFECTS.map((ef) => (
                        <button
                          key={ef.id}
                          type="button"
                          data-testid={`effect-${ef.id}`}
                          onClick={() => setActiveEffect(ef.id)}
                          className={`px-2 py-1.5 rounded-lg text-[10px] font-semibold border truncate ${
                            activeEffect === ef.id
                              ? 'bg-violet-600/20 border-violet-500 text-white'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {ef.label.split(' ')[0]} {ef.label.split(' ')[1]}
                        </button>
                      ))}
                    </div>

                    {activeEngineId === 'native-webgl' && (
                      <>
                        <div className="grid grid-cols-3 gap-1">
                          {VIEW_MODES.map((vm) => (
                            <button
                              key={vm.id}
                              type="button"
                              data-testid={`viewmode-${vm.id}`}
                              onClick={() => setShaderViewMode(vm.id)}
                              className={`py-1 rounded-lg text-[10px] font-semibold border ${
                                shaderViewMode === vm.id
                                  ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                              }`}
                            >
                              {vm.label}
                            </button>
                          ))}
                        </div>

                        <div className="space-y-1.5 pt-1 border-t border-zinc-800">
                          <SliderRow
                            label="Density"
                            value={beardDensity}
                            min={0.4}
                            max={1.3}
                            step={0.05}
                            display={`${Math.round(beardDensity * 100)}%`}
                            onChange={setBeardDensity}
                          />
                          <SliderRow
                            label="Salt & Pepper"
                            value={saltPepperMix}
                            min={0}
                            max={0.4}
                            step={0.04}
                            display={`${Math.round(saltPepperMix * 100)}%`}
                            onChange={setSaltPepperMix}
                          />
                          <SliderRow
                            label="Hair Length"
                            value={apparentLength}
                            min={0.6}
                            max={1.5}
                            step={0.05}
                            display={`${apparentLength.toFixed(2)}×`}
                            onChange={setApparentLength}
                          />
                          <SliderRow
                            label="Edge Softness"
                            value={edgeSoftness}
                            min={0.7}
                            max={1.5}
                            step={0.05}
                            display={`${edgeSoftness.toFixed(2)}×`}
                            onChange={setEdgeSoftness}
                          />
                          <SliderRow
                            label="Normal Map"
                            value={normalMapStrength}
                            min={0}
                            max={1}
                            step={0.05}
                            display={`${Math.round(normalMapStrength * 100)}%`}
                            onChange={setNormalMapStrength}
                          />
                          <SliderRow
                            label="Skin Light Adapt"
                            value={skinLightingTransfer}
                            min={0}
                            max={1}
                            step={0.05}
                            display={`${Math.round(skinLightingTransfer * 100)}%`}
                            onChange={setSkinLightingTransfer}
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowRegionSliders((v) => !v)}
                          className="w-full py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-[10px] font-semibold text-zinc-300 hover:text-white flex items-center justify-center gap-1"
                        >
                          <Sliders className="w-3 h-3" />
                          {showRegionSliders ? 'Hide 7 Anatomical Region Weights' : 'Edit 7 Anatomical Region Weights'}
                        </button>

                        {showRegionSliders && (
                          <div className="space-y-1.5 pt-1 border-t border-zinc-800">
                            {(
                              [
                                ['leftCheek', 'Left Cheek'],
                                ['rightCheek', 'Right Cheek'],
                                ['jawline', 'Jawline'],
                                ['chin', 'Chin'],
                                ['upperLip', 'Upper Lip'],
                                ['soulPatch', 'Soul Patch'],
                                ['sideburns', 'Sideburns'],
                              ] as const
                            ).map(([k, lbl]) => (
                              <SliderRow
                                key={k}
                                label={lbl}
                                value={regionWeights[k]}
                                min={0}
                                max={1.2}
                                step={0.05}
                                display={`${Math.round(regionWeights[k] * 100)}%`}
                                onChange={(val) =>
                                  setRegionWeights((prev) => ({ ...prev, [k]: val }))
                                }
                              />
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ================= TAB 2: P3 HAIR ENGINE FOUNDATION ================= */}
          {activeTab === 'hair-engine' && (
            <HairEngineLabPanel
              fixtures={PORTRAIT_FIXTURES}
              initialFixtureId={fixtureId === 'live-webcam' ? 'portrait-clean' : fixtureId}
              isSoftwareWebGL={Boolean(initResult?.isSoftwareWebGL ?? true)}
              onStatusUpdate={setHairStatus}
            />
          )}

          {/* ================= TAB 3: P4 INDEPENDENT QUALITY GATES ================= */}
          {activeTab === 'quality-gates' && (
            <div className="space-y-4" data-testid="quality-gates-tab">
              <div className="rounded-xl border border-violet-500/40 bg-violet-950/20 p-4 space-y-1">
                <div className="text-xs font-mono font-bold text-violet-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  P4 INDEPENDENT QUALITY GATES REGISTRY (7 NON-CONTAMINATING GATES)
                </div>
                <p className="text-xs text-zinc-300">
                  Each capability and verification layer is tracked separately. Passing facial hair pixel exclusion or Node unit tests never promotes Hardware GPU Performance, Full Hairstyle Replacement, or Human Visual Acceptance (G7).
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {qualityGates.map((gate) => {
                  const tone =
                    gate.status === 'pass_local_validation'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : gate.status === 'unsolved_realtime'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : gate.status === 'pending_hardware_gpu' || gate.status === 'pending_human_review'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-sky-500/20 text-sky-300 border-sky-500/40';
                  return (
                    <div
                      key={gate.id}
                      data-testid={`gate-${gate.id}`}
                      data-status={gate.status}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-bold text-white">{gate.title}</h4>
                        <span className={`px-2 py-0.5 rounded border text-[9px] font-mono font-bold shrink-0 ${tone}`}>
                          {gate.statusLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-300 leading-relaxed">{gate.evidence}</p>
                      {gate.blocker && (
                        <p className="text-[10px] text-amber-300/90 leading-relaxed">
                          <strong>Blocker:</strong> {gate.blocker}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= TAB 4: HUMAN LIVE WEBCAM VALIDATION (GATE G7) ================= */}
          {activeTab === 'webcam-qa' && (
            <div className="space-y-4" data-testid="webcam-qa-tab">
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-mono font-bold text-amber-300 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4" />
                    GATE G7 STATUS:{' '}
                    {qaPassedCount === WEBCAM_QA_SCENARIOS.length && qaFailedCount === 0
                      ? 'HUMAN VERIFIED'
                      : 'AWAITING HUMAN VERIFICATION ON PHYSICAL WEBCAM'}
                  </div>
                  <p className="text-xs text-zinc-300">
                    Static portrait fixtures cannot substitute for live webcam acceptance. Run the 10 scenarios on a real webcam, mark Pass/Fail honestly, and export the JSON report.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('benchmark');
                    void startLabWebcam();
                  }}
                  className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Video className="w-3.5 h-3.5" />
                  Launch Live Webcam Lab
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {WEBCAM_QA_SCENARIOS.map((sc) => {
                  const st = qaStatus[sc.id];
                  return (
                    <div
                      key={sc.id}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{sc.label}</div>
                        <div className="text-[11px] text-zinc-400">{sc.criteria}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(['pending', 'pass', 'fail'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setQaStatus((p) => ({ ...p, [sc.id]: opt }))}
                            className={`px-2 py-1 rounded text-[10px] font-mono uppercase border ${
                              st === opt
                                ? opt === 'pass'
                                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                                  : opt === 'fail'
                                    ? 'bg-rose-500/20 border-rose-500 text-rose-300 font-bold'
                                    : 'bg-zinc-800 border-zinc-600 text-zinc-200'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= TAB 3: EXTERNAL SDK SCOPE (SEC 9) ================= */}
          {activeTab === 'sdk-scope' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4" data-testid="sdk-scope-tab">
              {capabilityReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3 flex flex-col"
                >
                  <div>
                    <div className="text-xs font-mono text-violet-400">{rep.sdkPackage}</div>
                    <h4 className="text-sm font-bold text-white mt-0.5">{rep.displayName}</h4>
                    <p className="text-[11px] text-zinc-400 mt-1">{rep.architecture}</p>
                  </div>
                  <div className="text-[11px] bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 space-y-1">
                    <div>
                      <span className="text-zinc-500 font-semibold">License: </span>
                      <span className="text-zinc-200">{rep.licenseModel}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 font-semibold">Compat: </span>
                      <span className="text-zinc-200">{rep.webCompatibility}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-zinc-800 space-y-1 flex-1">
                    <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Blockers &amp; Scope
                    </div>
                    <ul className="text-[10px] text-zinc-400 space-y-1 list-disc pl-4">
                      {rep.knownBlockers.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ================= TAB 4: HAIR RENDERING RESEARCH (SEC 8) ================= */}
          {activeTab === 'hair-research' && (
            <div className="space-y-4" data-testid="hair-research-tab">
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-1.5">
                <div className="text-xs font-mono font-bold text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  {HAIR_ARCHITECTURE_BLUEPRINT.status}
                </div>
                <p className="text-xs text-zinc-300">
                  Hair cards alone cannot reconstruct scalp or room background pixels occluded by voluminous natural hair. Full real-time hair replacement is intentionally separated from facial hair and is NOT claimed solved.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {HAIR_TASK_DISTINCTIONS.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-white">{task.title}</h4>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase shrink-0 ${
                          task.realtimeFeasibilityOn8GbLaptop === 'solved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : task.realtimeFeasibilityOn8GbLaptop === 'partial'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {task.realtimeFeasibilityOn8GbLaptop.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-300">{task.whatItDoes}</p>
                    <p className="text-[10px] text-zinc-400">
                      <strong className="text-zinc-200">Requires:</strong> {task.whatItNeeds}
                    </p>
                    <p className="text-[10px] text-amber-300/90">
                      <strong>Limitation:</strong> {task.honestLimitation}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" />
                    5-Layer Hair Rendering Architecture Blueprint
                  </h4>
                  <ul className="space-y-1.5 text-[11px] text-zinc-300 list-disc pl-4">
                    {HAIR_ARCHITECTURE_BLUEPRINT.layers.map((layer, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {layer}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-white">Prototype Character Hairline Profiles</h4>
                  <div className="space-y-2 text-[11px]">
                    {CHARACTER_HAIRLINE_PROFILES.map((hp) => (
                      <div
                        key={hp.characterId}
                        className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-white">{hp.name}</div>
                          <div className="text-[10px] font-mono text-zinc-400">
                            Crown {hp.crownHeightRatio} · Recession {hp.templeRecession} · {hp.cardShellLayers} card shells
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-amber-300 shrink-0">
                          {hp.requiresNaturalHairSuppression ? 'Needs Suppression' : 'Additive OK'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
          {/* ================= TAB: BEYOND WIG OVERLAYS (EXP A / B / C & SMART FILTER) ================= */}
          {activeTab === 'beyond-wigs' && (
            <BeyondWigsResearchPanel
              liveVideoRef={liveVideoRef}
              liveCameraActive={effectiveWebcamActive}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function MetricTile({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
      <div className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wide truncate">
        {label}
      </div>
      <div
        className={`text-sm font-mono font-bold mt-0.5 truncate ${
          highlight ? 'text-emerald-400' : 'text-white'
        }`}
      >
        {value}
      </div>
      <div className="text-[10px] font-mono text-zinc-500 truncate">{sub}</div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  testId,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  testId?: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono text-zinc-200">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-violet-500"
      />
    </div>
  );
}
