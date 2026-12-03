import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { AlertTriangle, Cpu, Layers, RefreshCw, Sliders, Sparkles } from 'lucide-react';
import { computeCoverRect } from '../ar-benchmark/coordinateMath';
import { isHarmlessTfliteStderr, type NormalizedLandmark } from '../face-tracking/facePoseMath';
import {
  HairEngineRenderer,
  HAIR_RECOLOR_PRESETS,
  type HairEngineMode,
} from './HairEngineRenderer';
import {
  HairSegmentationEngine,
  type TemporalMaskStats,
} from './hairSegmentation';
import {
  TRUMP_REFERENCE_HAIRLINE_PROFILE,
  type AdaptiveScalpRig,
  type HairlineCalibrationProfile,
} from './scalpGeometry';

const FACE_MODEL_URL = '/api/mediapipe/face_landmarker.task';
const CANVAS_SIZE = 540;

export interface HairLabFixture {
  id: string;
  label: string;
  src: string;
}

export interface HairEngineStatusSnapshot {
  segmenterReady: boolean;
  hairRecolorVerified: boolean;
  trumpWigRendered: boolean;
  segInferenceMs: number | null;
  renderSubmitMs: number | null;
  maskStats: TemporalMaskStats | null;
  activeMode: HairEngineMode;
}

interface HairEngineLabPanelProps {
  fixtures: readonly HairLabFixture[];
  initialFixtureId: string;
  isSoftwareWebGL: boolean;
  onStatusUpdate?: (snapshot: HairEngineStatusSnapshot) => void;
}

const MODE_BUTTONS: Array<{ id: HairEngineMode; label: string; desc: string }> = [
  { id: 'off', label: 'Off (Raw)', desc: 'Bit-exact sRGB camera pass-through' },
  { id: 'soft_mask', label: 'Soft Mask', desc: 'Temporally smoothed hair alpha + skin guard' },
  { id: 'recolor', label: 'Hair Recolor', desc: 'Luminance-preserving strand tinting' },
  { id: 'wig_trump_ref', label: 'Trump Wig Ref', desc: '4-layer deformable swept blonde shells' },
  { id: 'recolor_and_wig', label: 'Recolor + Wig', desc: 'Blended natural hair recolor + wig fitting' },
  { id: 'occluder_debug', label: 'Occluder & 6 Anchors', desc: '3D skull depth occluder + scalp anchors' },
];

export function HairEngineLabPanel({
  fixtures,
  initialFixtureId,
  isSoftwareWebGL,
  onStatusUpdate,
}: HairEngineLabPanelProps) {
  const [selectedFixtureId, setSelectedFixtureId] = useState(
    fixtures.some((f) => f.id === initialFixtureId) ? initialFixtureId : fixtures[0]?.id || ''
  );
  const [mode, setMode] = useState<HairEngineMode>('wig_trump_ref');
  const [recolorKey, setRecolorKey] = useState<string>('golden-blonde');
  const [recolorStrength, setRecolorStrength] = useState<number>(0.76);
  const [wigOpacity, setWigOpacity] = useState<number>(0.94);
  const [hairlineOffset, setHairlineOffset] = useState<number>(
    TRUMP_REFERENCE_HAIRLINE_PROFILE.foreheadAnchorRatio
  );
  const [crownLift, setCrownLift] = useState<number>(
    TRUMP_REFERENCE_HAIRLINE_PROFILE.crownLiftRatio
  );
  const [mirrored, setMirrored] = useState<boolean>(false);
  const [selfieCrop, setSelfieCrop] = useState<boolean>(true);
  const [simulatedRollDeg, setSimulatedRollDeg] = useState<number>(0);

  const [initializing, setInitializing] = useState<boolean>(true);
  const [ready, setReady] = useState<boolean>(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [segDelegate, setSegDelegate] = useState<'GPU' | 'CPU'>('CPU');
  const [segMs, setSegMs] = useState<number | null>(null);
  const [renderMs, setRenderMs] = useState<number | null>(null);
  const [maskStats, setMaskStats] = useState<TemporalMaskStats | null>(null);
  const [rigPose, setRigPose] = useState<{ yaw: number; pitch: number; roll: number } | null>(null);
  const [imageTick, setImageTick] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prepCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<HairEngineRenderer | null>(null);
  const segmenterRef = useRef<HairSegmentationEngine | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const loadedImgsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const cachedKeyRef = useRef<string | null>(null);
  const cachedLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const cachedMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onStatusRef = useRef(onStatusUpdate);
  onStatusRef.current = onStatusUpdate;

  const calibratedProfile: HairlineCalibrationProfile = useMemo(
    () => ({
      ...TRUMP_REFERENCE_HAIRLINE_PROFILE,
      foreheadAnchorRatio: hairlineOffset,
      crownLiftRatio: crownLift,
    }),
    [hairlineOffset, crownLift]
  );

  // Load portrait images
  useEffect(() => {
    let cancelled = false;
    fixtures.forEach((f) => {
      if (loadedImgsRef.current.has(f.id)) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        loadedImgsRef.current.set(f.id, img);
        setImageTick((n) => n + 1);
      };
      img.src = f.src;
    });
    return () => {
      cancelled = true;
    };
  }, [fixtures]);

  // Mount HairEngineRenderer + HairSegmentationEngine + FaceLandmarker once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    const renderer = new HairEngineRenderer();
    rendererRef.current = renderer;
    const segmenter = new HairSegmentationEngine();
    segmenterRef.current = segmenter;

    const nativeErr = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      if (isHarmlessTfliteStderr(args)) return;
      nativeErr(...args);
    };

    (async () => {
      setInitializing(true);
      setInitError(null);
      const glRes = renderer.initialize(canvas, CANVAS_SIZE, CANVAS_SIZE);
      if (!glRes.supported) {
        if (!cancelled) {
          setInitError('WebGL2 unavailable for HairEngineRenderer.');
          setInitializing(false);
        }
        return;
      }

      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe-wasm');
        const desiredDel: 'GPU' | 'CPU' = isSoftwareWebGL || glRes.isSoftwareWebGL ? 'CPU' : 'GPU';

        let lm: FaceLandmarker | null = null;
        try {
          lm = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: desiredDel },
            runningMode: 'IMAGE',
            numFaces: 1,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          });
        } catch {
          lm = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
            runningMode: 'IMAGE',
            numFaces: 1,
          });
        }

        const segInit = await segmenter.initialize({
          mode: 'IMAGE',
          preferCpuOnSoftwareGl: isSoftwareWebGL || glRes.isSoftwareWebGL,
        });

        if (cancelled) {
          lm?.close();
          segmenter.dispose();
          renderer.dispose();
          return;
        }

        landmarkerRef.current = lm;
        setSegDelegate(segInit.delegate);
        setReady(segInit.ready && Boolean(lm));
        if (!segInit.ready) {
          setInitError(segInit.error || 'Hair segmenter failed to initialize.');
        }
        setInitializing(false);
      } catch (err) {
        if (!cancelled) {
          setInitError(err instanceof Error ? err.message : 'Hair Engine initialization failed');
          setInitializing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      console.error = nativeErr;
      try {
        landmarkerRef.current?.close();
      } catch {
        // ignore
      }
      landmarkerRef.current = null;
      segmenterRef.current?.dispose();
      segmenterRef.current = null;
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [isSoftwareWebGL]);

  // Render on-demand whenever fixture, mode, or calibration parameters change
  useEffect(() => {
    if (!ready) return;
    const renderer = rendererRef.current;
    const segmenter = segmenterRef.current;
    const landmarker = landmarkerRef.current;
    if (!renderer || !segmenter || !landmarker) return;

    const img = loadedImgsRef.current.get(selectedFixtureId);
    if (!img || img.naturalWidth <= 0) return;

    if (!prepCanvasRef.current) {
      prepCanvasRef.current = document.createElement('canvas');
    }
    const prep = prepCanvasRef.current;
    if (prep.width !== CANVAS_SIZE || prep.height !== CANVAS_SIZE) {
      prep.width = CANVAS_SIZE;
      prep.height = CANVAS_SIZE;
    }
    const ctx = prep.getContext('2d');
    if (!ctx) return;

    const cover = computeCoverRect(img.naturalWidth, img.naturalHeight, CANVAS_SIZE, CANVAS_SIZE);
    const cx = CANVAS_SIZE / 2;
    const cy = CANVAS_SIZE / 2;
    ctx.save();
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    if (simulatedRollDeg !== 0) {
      ctx.translate(cx, cy);
      ctx.rotate((simulatedRollDeg * Math.PI) / 180);
      ctx.scale(1.12, 1.12);
      ctx.translate(-cx, -cy);
    }
    if (selfieCrop) {
      ctx.translate(cx, cy * 0.96);
      ctx.scale(1.48, 1.48);
      ctx.translate(-cx, -CANVAS_SIZE * 0.34);
    }
    ctx.drawImage(img, cover.offsetX, cover.offsetY, cover.drawW, cover.drawH);
    ctx.restore();

    const cacheKey = `${selectedFixtureId}|${selfieCrop ? 'crop' : 'full'}|${simulatedRollDeg}`;
    let curSegMs = segMs;
    let curMaskStats = maskStats;

    if (cachedKeyRef.current !== cacheKey) {
      try {
        const res = landmarker.detect(prep);
        cachedLandmarksRef.current =
          (res.faceLandmarks?.[0] as NormalizedLandmark[] | undefined) || null;
      } catch {
        cachedLandmarksRef.current = null;
      }

      segmenter.resetTemporalState();
      const segRes = segmenter.segment(prep, performance.now(), {
        cadence: 1,
        temporalPersistence: 0,
        forceRun: true,
      });
      if (segRes) {
        cachedMaskCanvasRef.current = segRes.maskCanvas;
        curSegMs = segRes.inferenceMs;
        curMaskStats = segRes.stats;
        setSegMs(segRes.inferenceMs);
        setMaskStats(segRes.stats);
      }
      cachedKeyRef.current = cacheKey;
    }

    const recolorPreset = HAIR_RECOLOR_PRESETS[recolorKey] || HAIR_RECOLOR_PRESETS['golden-blonde'];
    const out = renderer.renderFrame({
      source: prep,
      sourceWidth: CANVAS_SIZE,
      sourceHeight: CANVAS_SIZE,
      hairMaskCanvas: cachedMaskCanvasRef.current,
      landmarks: cachedLandmarksRef.current,
      mirrored,
      mode,
      recolor: {
        targetRgb: recolorPreset.rgb,
        strength: recolorStrength,
        sheenBoost: 0.14,
      },
      hairlineProfile: calibratedProfile,
      wigOpacity,
      lightAdapt: 0.78,
    });

    setRenderMs(out.renderSubmitMs);
    const rig: AdaptiveScalpRig | null = out.rig;
    if (rig) {
      setRigPose({
        yaw: Math.round((rig.yawRad * 180) / Math.PI),
        pitch: Math.round((rig.pitchRad * 180) / Math.PI),
        roll: Math.round((rig.rollRad * 180) / Math.PI),
      });
    }

    onStatusRef.current?.({
      segmenterReady: segmenter.isReady(),
      hairRecolorVerified: Boolean(
        cachedMaskCanvasRef.current && (curMaskStats?.hairCoveragePct ?? 0) > 1
      ),
      trumpWigRendered:
        Boolean(cachedLandmarksRef.current) &&
        (mode === 'wig_trump_ref' || mode === 'recolor_and_wig'),
      segInferenceMs: curSegMs,
      renderSubmitMs: out.renderSubmitMs,
      maskStats: curMaskStats,
      activeMode: mode,
    });
  }, [
    ready,
    imageTick,
    selectedFixtureId,
    mode,
    recolorKey,
    recolorStrength,
    wigOpacity,
    calibratedProfile,
    mirrored,
    selfieCrop,
    simulatedRollDeg,
  ]);

  return (
    <div className="space-y-4" data-testid="hair-engine-lab-panel">
      {/* Honesty Notice */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-mono font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            P3 HAIR ENGINE FOUNDATION · SINGLE TRUMP REFERENCE · FULL HAIRSTYLE REPLACEMENT REMAINS UNSOLVED IN REAL-TIME
          </div>
          <p className="text-[11px] text-zinc-300">
            Decoupled from FacialHairRenderer (zero beard regression). Combines temporally stabilized MediaPipe soft hair masks, luminance-preserving recoloring, adaptive 3D scalp geometry, 6-anchor deformation, and a 3D depth-only skull occluder.
          </p>
        </div>
        <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-mono text-zinc-300">
          Asset: {TRUMP_REFERENCE_HAIRLINE_PROFILE.profileId}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 7 cols: WebGL2 Hair Engine Viewport + Live Metrics */}
        <div className="lg:col-span-7 space-y-3">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-zinc-800 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-violet-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                HairEngineRenderer (WebGL2 · 4-Layer Swept Shells + Soft Mask)
              </span>
              <span className="font-mono text-zinc-400">
                {mode.toUpperCase()} · {segDelegate}
              </span>
            </div>
            <div className="relative aspect-square max-w-[540px] mx-auto bg-black">
              <canvas
                ref={canvasRef}
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                data-testid="hair-engine-canvas"
                className="w-full h-full object-contain block"
              />
              {initializing && (
                <div className="absolute inset-0 bg-zinc-950/90 flex flex-col items-center justify-center gap-2 text-center p-4">
                  <RefreshCw className="w-6 h-6 text-violet-400 animate-spin" />
                  <div className="text-xs font-semibold text-white">
                    Loading MediaPipe Selfie Multiclass Hair Segmenter &amp; Scalp Rig…
                  </div>
                </div>
              )}
              {initError && !initializing && (
                <div className="absolute inset-0 bg-zinc-950/95 flex items-center justify-center p-4 text-xs text-rose-300">
                  {initError}
                </div>
              )}
            </div>
          </div>

          {/* Hair Engine Telemetry */}
          <div
            data-testid="hair-engine-metrics"
            data-ready={String(ready)}
            data-seg-ms={segMs ?? ''}
            data-render-ms={renderMs ?? ''}
            data-hair-pct={maskStats?.hairCoveragePct ?? ''}
            data-soft-edge-pct={maskStats?.softEdgePct ?? ''}
            data-yaw={rigPose?.yaw ?? ''}
            data-pitch={rigPose?.pitch ?? ''}
            data-roll={rigPose?.roll ?? ''}
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono"
          >
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
              <div className="text-[10px] text-zinc-400 uppercase">Hair Seg Latency</div>
              <div className="text-sm font-bold text-white mt-0.5">
                {segMs !== null ? `${segMs} ms` : '—'}
              </div>
              <div className="text-[10px] text-zinc-500">256×256 multiclass ({segDelegate})</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
              <div className="text-[10px] text-zinc-400 uppercase">Hair Render Submit</div>
              <div className="text-sm font-bold text-white mt-0.5">
                {renderMs !== null ? `${renderMs} ms` : '—'}
              </div>
              <div className="text-[10px] text-zinc-500">4 curved shells + occluder</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
              <div className="text-[10px] text-zinc-400 uppercase">Soft Hair Mask</div>
              <div className="text-sm font-bold text-sky-300 mt-0.5">
                {maskStats ? `${maskStats.hairCoveragePct}%` : '—'}
              </div>
              <div className="text-[10px] text-zinc-500">
                Edge band: {maskStats ? `${maskStats.softEdgePct}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
              <div className="text-[10px] text-zinc-400 uppercase">Scalp Pose (Y/P/R)</div>
              <div className="text-sm font-bold text-emerald-300 mt-0.5">
                {rigPose ? `${rigPose.yaw}°/${rigPose.pitch}°/${rigPose.roll}°` : '—'}
              </div>
              <div className="text-[10px] text-zinc-500 flex items-center gap-1">
                <Cpu className="w-3 h-3" /> 6 multi-anchors
              </div>
            </div>
          </div>
        </div>

        {/* Right 5 cols: Controls */}
        <div className="lg:col-span-5 space-y-3">
          {/* Portrait & Pose */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">Portrait Source &amp; Pose</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelfieCrop((v) => !v)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold border ${
                    selfieCrop
                      ? 'bg-sky-600/20 border-sky-500 text-sky-300'
                      : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                  }`}
                >
                  {selfieCrop ? '1.48× Portrait' : '1.0× Full'}
                </button>
                <button
                  type="button"
                  onClick={() => setMirrored((m) => !m)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold border ${
                    mirrored
                      ? 'bg-violet-600/20 border-violet-500 text-violet-300'
                      : 'bg-zinc-950 border-zinc-700 text-zinc-300'
                  }`}
                >
                  {mirrored ? 'Mirrored' : 'Normal'}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {fixtures.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`hair-fixture-${f.id}`}
                  onClick={() => setSelectedFixtureId(f.id)}
                  className={`px-2 py-1.5 rounded-lg text-[10px] border truncate ${
                    selectedFixtureId === f.id
                      ? 'bg-violet-600/20 border-violet-500 text-white font-semibold'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <label className="block space-y-1 text-[10px]">
              <div className="flex justify-between text-zinc-400">
                <span>Simulated Head Roll</span>
                <span className="font-mono text-zinc-200">{simulatedRollDeg}°</span>
              </div>
              <input
                type="range"
                min={-16}
                max={16}
                step={2}
                value={simulatedRollDeg}
                onChange={(e) => setSimulatedRollDeg(Number(e.target.value))}
                className="w-full accent-violet-500"
              />
            </label>
          </div>

          {/* Hair Engine Modes */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-violet-400" />
              Hair Pipeline Stage
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {MODE_BUTTONS.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  data-testid={`hair-mode-${btn.id}`}
                  onClick={() => setMode(btn.id)}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    mode === btn.id
                      ? 'bg-violet-600/20 border-violet-500 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-[11px] font-bold">{btn.label}</div>
                  <div className="text-[9px] text-zinc-400 leading-tight mt-0.5">{btn.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Recolor & Trump Hairline Calibration */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-violet-400" />
              Recoloring &amp; Trump Hairline Calibration
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries(HAIR_RECOLOR_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  data-testid={`hair-recolor-${key}`}
                  onClick={() => setRecolorKey(key)}
                  className={`px-2 py-1.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1.5 ${
                    recolorKey === key
                      ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                    style={{
                      backgroundColor: `rgb(${Math.round(preset.rgb[0] * 255)}, ${Math.round(
                        preset.rgb[1] * 255
                      )}, ${Math.round(preset.rgb[2] * 255)})`,
                    }}
                  />
                  <span className="truncate">{preset.label}</span>
                </button>
              ))}
            </div>

            <div className="space-y-2 pt-1 border-t border-zinc-800 text-[10px]">
              <label className="block space-y-0.5">
                <div className="flex justify-between text-zinc-400">
                  <span>Recolor Blend Strength</span>
                  <span className="font-mono text-zinc-200">{Math.round(recolorStrength * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={recolorStrength}
                  onChange={(e) => setRecolorStrength(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-zinc-400">
                  <span>Trump Wig Layer Opacity</span>
                  <span className="font-mono text-zinc-200">{Math.round(wigOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={1}
                  step={0.02}
                  value={wigOpacity}
                  onChange={(e) => setWigOpacity(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-zinc-400">
                  <span>Forehead Hairline Anchor</span>
                  <span className="font-mono text-zinc-200">{hairlineOffset.toFixed(3)}</span>
                </div>
                <input
                  type="range"
                  min={-0.08}
                  max={0.12}
                  step={0.005}
                  value={hairlineOffset}
                  onChange={(e) => setHairlineOffset(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-zinc-400">
                  <span>Swept Crown Volume Lift</span>
                  <span className="font-mono text-zinc-200">{crownLift.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.28}
                  max={0.62}
                  step={0.02}
                  value={crownLift}
                  onChange={(e) => setCrownLift(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
