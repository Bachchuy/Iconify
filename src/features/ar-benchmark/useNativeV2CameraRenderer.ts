import { useEffect, useRef, useState } from 'react';
import type { CharacterDNA, FacePose2D, HairSegmentationData, ARQualityMode } from '../../types/iconify';
import { FacialHairRenderer } from './FacialHairRenderer';
import type { FacialHairPresetId } from './facialHairMaterial';
import {
  DEFAULT_TRACKING_SCHEDULER_CONFIG,
  LandmarkTemporalTracker,
} from './trackingScheduler';
import { MetricSeries, RateCounter } from './benchmarkMetrics';
import { FaceLandmarkerWorkerClient, computeAdaptiveWorkerIntervalMs } from './FaceLandmarkerWorkerClient';
import { livePoseWeight } from '../face-tracking/livePoseHold';
import { allowsLive3d } from '../camera/liveRenderStrategy';
import { LIVE_FRAME_INTERVAL_MS, LiveFrameBudget, maskFreshness } from '../face-tracking/hairMaskCadence';
import { LiveFrameDiagnostics } from './liveFrameDiagnostics';
import { boundedRenderSize, Live3DBudget } from './liveRenderBudget';
import { extractCanonicalRotation } from './canonicalPose';
import { OneEuroFilter } from './oneEuroFilter';
import { Authored3DHairRenderer } from '../hair-engine/authored3dHairRenderer';
import {
  getBundled3DHairById,
  getBundled3DHairForCharacter,
} from '../hair-engine/authoredHairManifest';

export type StudioRendererMode = 'legacy' | 'native-v2';
export type StudioHair3DOverride = 'auto' | 'off' | 'gojo-stylized-white-v1' | 'makehuman-short02-cc0';

export interface NativeV2RuntimeStats {
  ready: boolean;
  workerActive: boolean;
  hairRecolorActive: boolean;
  hair3dFallbackReason: string | null;
  faceDetected: boolean;
  liveDiagnostics: ReturnType<LiveFrameDiagnostics['snapshot']> | null;
  cameraFps: number;
  trackingFps: number;
  renderFps: number;
  inferenceMedianMs: number | null;
  renderSubmitMedianMs: number | null;
  activePreset: FacialHairPresetId;
  active3dHairId: string | null;
  active3dHairRenderMs: number | null;
  hair3dCpuSubmitMs: number | null;
  hair3dGpuExecMs: number | null;
  totalFrameMedianMs: number | null;
  gpuTimerSupported: boolean;
  webglRenderer: string;
  isSoftwareWebGL: boolean;
}

const FULL_BEARD_CHARACTER_IDS = new Set([
  'abraham-lincoln',
  'geralt-of-rivia',
  'kratos',
  'jack-sparrow',
  'leonardo-da-vinci',
  'blackbeard',
]);

/** Maps an Iconify character ID + Character DNA into a calibrated Native V2 FacialHairRenderer preset. */
export function resolveNativeV2PresetForCharacter(
  characterId: string,
  noFilterMode: boolean,
  dna: CharacterDNA
): FacialHairPresetId {
  if (noFilterMode) return 'none';
  if (characterId === 'satoru-gojo') return 'none';
  const beardTrait = dna.traits?.beard;
  const mustacheTrait = dna.traits?.mustache;
  if (!beardTrait?.enabled) return mustacheTrait?.enabled && characterId === 'albert-einstein' ? 'einstein-mustache' : 'none';
  if (characterId === 'karl-marx') return 'marx-full-beard';
  const beardVal = (beardTrait?.value || '').toLowerCase();
  if (
    FULL_BEARD_CHARACTER_IDS.has(characterId) ||
    beardVal.includes('full') ||
    beardVal.includes('heavy') ||
    beardVal.includes('long')
  ) {
    return 'full-trimmed';
  }
  return 'zelensky-short';
}

function hexToTintMultiplier(hex: string | undefined): [number, number, number] {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return [1, 1, 1];
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [0.65 + r * 0.7, 0.65 + g * 0.7, 0.65 + b * 0.7];
}

/**
 * Estimates 3D head pose (center, temple width, yaw, pitch, roll) from 468 flat MediaPipe landmarks.
 */
function extractHeadPose3DFromFlatLandmarks(
  flat: Float32Array,
  mirrored: boolean
): {
  centerX: number;
  centerY: number;
  templeWidthNorm: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
} {
  const lx = flat[234 * 3];
  const ly = flat[234 * 3 + 1];
  const lz = flat[234 * 3 + 2];
  const rx = flat[454 * 3];
  const ry = flat[454 * 3 + 1];
  const rz = flat[454 * 3 + 2];
  const fy = flat[10 * 3 + 1];
  const cy = flat[152 * 3 + 1];
  const nx = flat[1 * 3];
  const ny = flat[1 * 3 + 1];

  const centerX = (lx + rx) * 0.5;
  const centerY = fy * 0.58 + cy * 0.42;
  const templeWidthNorm = Math.max(0.14, Math.hypot(rx - lx, ry - ly));
  const rollDeg = (Math.atan2(ry - ly, rx - lx) * 180) / Math.PI;
  const yawFromZ = Math.atan2(rz - lz, Math.max(0.05, Math.abs(rx - lx))) * (180 / Math.PI);
  const yawFromNose = ((nx - centerX) / Math.max(0.05, templeWidthNorm)) * 55;
  const yawDeg = Math.max(-70, Math.min(70, yawFromZ * 0.55 + yawFromNose * 0.45));
  const noseRelY = (ny - fy) / Math.max(0.05, cy - fy);
  const pitchDeg = Math.max(-30, Math.min(30, (noseRelY - 0.55) * 60));

  return {
    centerX: mirrored ? 1 - centerX : centerX,
    centerY,
    templeWidthNorm: templeWidthNorm * 1.06,
    yawDeg: mirrored ? -yawDeg : yawDeg,
    pitchDeg,
    rollDeg: mirrored ? -rollDeg : rollDeg,
  };
}

interface UseNativeV2CameraRendererParams {
  active: boolean;
  onUnavailable?: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Optional transparent WebGL2 canvas layered above Native V2 canvas for real 3D GLB hair */
  hair3dCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  /** P1 direct webcam comparison override (zero camera restart) */
  hair3dOverride?: StudioHair3DOverride;
  landmarkerReady: boolean;
  segmentVideoFrame?: (video: HTMLVideoElement, timestampMs: number, pose: FacePose2D | null, mode: ARQualityMode) => HairSegmentationData | null;
  hairQuality?: ARQualityMode;
  workerClient?: FaceLandmarkerWorkerClient | null;
  onWorkerFailure?: (client: FaceLandmarkerWorkerClient) => void;
  sourceSession?: MediaStream | null;
  useMatrixPose?: boolean;
  useOneEuro?: boolean;
  detectVideoFrame: (
    video: HTMLVideoElement,
    timestampMs: number,
    opts?: {
      includeRawLandmarks?: boolean;
      inferSource?: HTMLVideoElement | HTMLCanvasElement;
    }
  ) => FacePose2D | null;
  mirrored: boolean;
  noFilterMode: boolean;
  compareOriginal: boolean;
  characterId: string;
  dna: CharacterDNA;
}

/**
 * Production Live Camera Studio hook for the opt-in Native V2 WebGL2 renderer.
 * Preserves FacialHairRenderer untouched and layers Authored3DHairRenderer transparently
 * when the active character has a bundled 3D GLB hairstyle (or explicit P1 override).
 */
export function useNativeV2CameraRenderer({
  active,
  onUnavailable,
  videoRef,
  canvasRef,
  hair3dCanvasRef,
  hair3dOverride = 'auto',
  landmarkerReady,
  segmentVideoFrame,
  hairQuality = 'balanced',
  workerClient = null,
  onWorkerFailure,
  sourceSession,
  useMatrixPose = false,
  useOneEuro = false,
  detectVideoFrame,
  mirrored,
  noFilterMode,
  compareOriginal,
  characterId,
  dna,
}: UseNativeV2CameraRendererParams): NativeV2RuntimeStats {
  const live3dAllowed = allowsLive3d(characterId);
  const rendererRef = useRef<FacialHairRenderer | null>(null);
  const hair3dRef = useRef<Authored3DHairRenderer | null>(null);
  const loaded3dIdRef = useRef<string | null>(null);
  const trackerRef = useRef<LandmarkTemporalTracker>(new LandmarkTemporalTracker(468));

  const [stats, setStats] = useState<NativeV2RuntimeStats>({
    ready: false,
    workerActive: false,
    hairRecolorActive: false,
    hair3dFallbackReason: null,
    faceDetected: false,
    liveDiagnostics: null,
    cameraFps: 0,
    trackingFps: 0,
    renderFps: 0,
    inferenceMedianMs: null,
    renderSubmitMedianMs: null,
    activePreset: 'zelensky-short',
    active3dHairId: null,
    active3dHairRenderMs: null,
    hair3dCpuSubmitMs: null,
    hair3dGpuExecMs: null,
    totalFrameMedianMs: null,
    gpuTimerSupported: false,
    webglRenderer: 'uninitialized',
    isSoftwareWebGL: false,
  });

  const liveParamsRef = useRef({
    mirrored,
    noFilterMode,
    compareOriginal,
    characterId,
    hair3dOverride,
    dna,
    landmarkerReady,
    segmentVideoFrame,
    hairQuality,
    workerClient,
    onWorkerFailure,
    useMatrixPose,
    useOneEuro,
    detectVideoFrame,
  });
  liveParamsRef.current = {
    mirrored,
    noFilterMode,
    compareOriginal,
    characterId,
    hair3dOverride,
    dna,
    landmarkerReady,
    segmentVideoFrame,
    hairQuality,
    workerClient,
    onWorkerFailure,
    useMatrixPose,
    useOneEuro,
    detectVideoFrame,
  };

  useEffect(() => {
    setStats(prev => ({ ...prev, ready: false, active3dHairId: null, workerActive: false, faceDetected: false, hairRecolorActive: false, hair3dFallbackReason: null, liveDiagnostics: null }));
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new FacialHairRenderer({live: true});
    const initial = liveParamsRef.current;
    renderer.setPreset(resolveNativeV2PresetForCharacter(initial.characterId, initial.noFilterMode, initial.dna));
    let init: ReturnType<FacialHairRenderer['initialize']>;
    try { init = renderer.initialize(canvas, canvas.width || 640, canvas.height || 480); }
    catch { renderer.dispose(); onUnavailable?.(); return; }
    if (!init.supported) {
      renderer.dispose();
      onUnavailable?.();
      return;
    }
    rendererRef.current = renderer;

    const hairCanvas = hair3dCanvasRef?.current || null;
    let hair3d: Authored3DHairRenderer | null = null;
    const budget = new Live3DBudget(init.isSoftwareWebGL);
    const liveBudget = new LiveFrameBudget();
    if (hairCanvas) hairCanvas.style.visibility = 'hidden';
    loaded3dIdRef.current = null;

    // Tiny 8x8 offscreen canvas for low-cost live room ambient RGB matching
    const lightSampleCanvas = document.createElement('canvas');
    lightSampleCanvas.width = 8;
    lightSampleCanvas.height = 8;
    const lightSampleCtx = lightSampleCanvas.getContext('2d', { willReadFrequently: true });

    const tracker = trackerRef.current;
    tracker.reset();

    const camRate = new RateCounter(1200);
    const trackRate = new RateCounter(1200);
    const renderRate = new RateCounter(1200);
    const infSeries = new MetricSeries(60);
    const rndSeries = new MetricSeries(60);
    const frameSeries = new MetricSeries(60);

    let running = true;
    let rafId = 0;
    let frameCounter = 0;
    let sourceId = 0;
    let lastProcessedSourceId = 0;
    let sourceObservedAtMs = 0;
    let lastStatsEmit = 0;
    let last3dRenderMs: number | null = null;
    let lastTickMs = 0;
    let previousCharacter = '';
    let previous3dOverride = '';
    let hairInitFailed = false;
    let lastHairDrawMs = -Infinity;
    let last3dSubmitMs: number | null = null;
    let last3dGpuMs: number | null = null;
    let loading3dForId: string | null = null;
    const diagnostic = new LiveFrameDiagnostics();
    const filters = [new OneEuroFilter(), new OneEuroFilter(), new OneEuroFilter()];
    let lastObservationMs: number | null = null;
    let lastSegmentation: HairSegmentationData | null = null;
    let lastColorCharacter = '';
    let slowSegCount = 0;
    let segLatchedOff = false;
    let lastSegRunMs = -Infinity;
    let lastMatrix: number[] | undefined;
    let lastWorker: FaceLandmarkerWorkerClient | null = null;
    let lastNoFilter = false;
    let trackingGeneration = 0;
    let lastWorkerDispatch = -Infinity;
    let lastWorkerDuration = 0;

    let rvfcId: number | null = null;
    const videoEl = videoRef.current;

    const onVideoFrame: VideoFrameRequestCallback = (_now, metadata) => {
      if (!running) return;
      // Normalize timestamp against performance.now() so rVFC clock skew never breaks recordSubmission()
      const observedNow = performance.now();
      const nextId = diagnostic.observeSource(metadata.mediaTime, observedNow);
      if (nextId !== sourceId) { sourceId = nextId; sourceObservedAtMs = observedNow; camRate.mark(observedNow); }
      if (videoEl?.requestVideoFrameCallback) {
        rvfcId = videoEl.requestVideoFrameCallback(onVideoFrame);
      }
    };
    if (videoEl?.requestVideoFrameCallback) {
      rvfcId = videoEl.requestVideoFrameCallback(onVideoFrame);
    }

    const tick = (nowMs: number) => {
      if (!running) return;
      // Do not submit a full compositor frame at the display's 60–144 Hz refresh rate.
      if(lastTickMs && nowMs-lastTickMs<LIVE_FRAME_INTERVAL_MS){rafId=requestAnimationFrame(tick);return;}
      const tFrame0 = performance.now();
      const video = videoRef.current;
      const targetCanvas = canvasRef.current;

      if (video && targetCanvas && video.readyState >= 2 && video.videoWidth > 0) {
        frameCounter++;
        const size=boundedRenderSize(video.videoWidth,video.videoHeight,init.isSoftwareWebGL||!live3dAllowed?640:960);
        if(targetCanvas.width!==size.width||targetCanvas.height!==size.height) renderer.resize(size.width,size.height);
        const hairSize=boundedRenderSize(video.videoWidth,video.videoHeight,480);
        if(hairCanvas && hair3d && (hairCanvas.width!==hairSize.width||hairCanvas.height!==hairSize.height))
          hair3d.resize(hairSize.width,hairSize.height);

        const p = liveParamsRef.current;
        if (lastWorker !== p.workerClient || lastNoFilter !== p.noFilterMode) {
          trackingGeneration++; tracker.reset(); lastObservationMs = null; lastMatrix = undefined;
          filters.forEach(f => f.reset()); lastWorkerDispatch = -Infinity;
          lastWorker = p.workerClient; lastNoFilter = p.noFilterMode;
        }
        const desiredPreset = resolveNativeV2PresetForCharacter(p.characterId, p.noFilterMode, p.dna);

        if(previousCharacter!==p.characterId || previous3dOverride!==p.hair3dOverride){budget.reset();liveBudget.reset();previousCharacter=p.characterId;previous3dOverride=p.hair3dOverride;slowSegCount=0;segLatchedOff=false;lastSegRunMs=-Infinity;}
        // Resolve desired 3D GLB asset using P1 direct comparison override (zero camera restart)
        const bundled3d = !allowsLive3d(p.characterId) || p.noFilterMode || Boolean(budget.reason) || hairInitFailed || p.hairQuality==='performance'
          ? null
          : p.hair3dOverride === 'off'
            ? null
            : p.hair3dOverride === 'auto'
              ? getBundled3DHairForCharacter(p.characterId)
              : p.hair3dOverride === 'gojo-stylized-white-v1' ? null : getBundled3DHairById(p.hair3dOverride) || null;

        if(bundled3d && hairCanvas && !hair3d){
          try {
            hair3d=new Authored3DHairRenderer(hairCanvas,hairSize.width,hairSize.height,{transparentOverlay:true});
            hair3d.setShowOccluderWireframe(false);hair3dRef.current=hair3d;
          } catch {hairInitFailed=true;}
        }
        if (hair3d) {
          const desired3dId = bundled3d ? bundled3d.id : null;
          if (!loading3dForId && desired3dId !== loaded3dIdRef.current) {
            if (!desired3dId) {
              hair3d.clearLoadedHairAsset();
              loaded3dIdRef.current = null;
              loading3dForId = null;
              last3dRenderMs = null;
              last3dSubmitMs = null;
              last3dGpuMs = null;
            } else if (bundled3d) {
              loading3dForId = desired3dId;
              void hair3d
                .loadAuthoredGlbFromUrl(bundled3d.url, bundled3d)
                .then(() => {
                  if (running && loading3dForId===desired3dId) {loaded3dIdRef.current = desired3dId; loading3dForId=null;}
                })
                .catch(() => {
                  if (running) {loading3dForId = null; loaded3dIdRef.current=null; hairInitFailed=true;}
                });
            }
          }
        }

        if (!videoEl?.requestVideoFrameCallback) {
          const nextId = diagnostic.observeSource(video.currentTime, tFrame0);
          if (nextId !== sourceId) { sourceId = nextId; sourceObservedAtMs = tFrame0; camRate.mark(tFrame0); }
        }
        const hasNewCamFrame = sourceId > lastProcessedSourceId;
        if (hasNewCamFrame) lastProcessedSourceId = sourceId;
        // Drop stale frames rather than queueing them. Never timestamp a cached result as new.
        if (!p.noFilterMode && hasNewCamFrame && p.workerClient?.isReady()) {
          const worker = p.workerClient;
          if (!worker.isBusy() && nowMs-lastWorkerDispatch >= computeAdaptiveWorkerIntervalMs(lastWorkerDuration, 25)) {
            lastWorkerDispatch = nowMs;
            const stamp = sourceObservedAtMs;
            const generation = trackingGeneration;
            const inferSurf = tracker.prepareInferenceSurface(video,video.videoWidth,video.videoHeight,DEFAULT_TRACKING_SCHEDULER_CONFIG.inferenceMaxDim);
            void worker.detect(inferSurf, stamp, 'VIDEO').then(output => {
              if (!running || trackingGeneration !== generation || liveParamsRef.current.workerClient !== worker || liveParamsRef.current.noFilterMode) return;
              if (!output) { tracker.reset(); lastObservationMs=null; lastMatrix=undefined; liveParamsRef.current.onWorkerFailure?.(worker); return; }
              lastWorkerDuration=output.roundTripMs;
              infSeries.push(output.workerInferenceMs); diagnostic.recordWorkerRoundTrip(output.roundTripMs);
              trackRate.mark(output.completedAtMs);
              if (!output.landmarks || output.completedAtMs-stamp>900) return;
              tracker.pushObservation(output.landmarks,stamp); lastObservationMs=output.completedAtMs; lastMatrix=output.matrix4x4;
            });
          }
        } else if (!p.noFilterMode && !p.workerClient && p.landmarkerReady &&
          tracker.shouldRunInference(DEFAULT_TRACKING_SCHEDULER_CONFIG, hasNewCamFrame)) {
          tracker.markInferenceStart();
          const tInf0=performance.now();
          const inferSurf=tracker.prepareInferenceSurface(video,video.videoWidth,video.videoHeight,DEFAULT_TRACKING_SCHEDULER_CONFIG.inferenceMaxDim);
          const pose=p.detectVideoFrame(video,tInf0,{includeRawLandmarks:true,inferSource:inferSurf instanceof HTMLImageElement?video:inferSurf});
          const infMs=performance.now()-tInf0;
          tracker.markInferenceEnd(infMs);
          if(pose?.detected && pose.rawLandmarks && pose.confidence>0.2){tracker.pushObservation(pose.rawLandmarks,sourceObservedAtMs);lastObservationMs=sourceObservedAtMs;}
          infSeries.push(infMs);trackRate.mark(performance.now());
        }
        const poseWeight = livePoseWeight(lastObservationMs, performance.now());
        const fresh = poseWeight > 0;
        if (!fresh && lastObservationMs!==null) { tracker.reset(); lastObservationMs=null; lastMatrix=undefined; filters.forEach(f=>f.reset()); }
        const sampledFlat = p.noFilterMode || !fresh ? null : tracker.sampleForRender(performance.now(), DEFAULT_TRACKING_SCHEDULER_CONFIG);

        const opacityFactor = p.dna.arControls?.opacity ?? 0.92;
        const facialTrait = desiredPreset === 'einstein-mustache' ? p.dna.traits?.mustache : p.dna.traits?.beard;
        const traitIntensity = (facialTrait?.intensity ?? 85) / 100;
        const dnaDensity = desiredPreset === 'zelensky-short'
          ? Math.max(0.4, Math.min(0.95, 0.35 + opacityFactor * traitIntensity * 0.58))
          : Math.max(0.45, Math.min(1.2, 0.45 + opacityFactor * traitIntensity * 0.72));
        const tintHex = p.dna.arControls?.tintHex || (desiredPreset === 'einstein-mustache' || desiredPreset === 'marx-full-beard' ? undefined : facialTrait?.colorHex);
        const hairColor = p.dna.traits?.hair_color;
        const liveQuality = liveBudget.quality(p.hairQuality, nowMs);
        const recolorAllowed = p.characterId !== 'satoru-gojo' && !p.noFilterMode && Boolean(hairColor?.enabled) && !bundled3d;
        if (lastColorCharacter !== p.characterId || !recolorAllowed || p.hairQuality === 'performance') {
          lastSegmentation = null; lastColorCharacter = p.characterId;
        }
        if (!segLatchedOff && recolorAllowed && p.segmentVideoFrame && liveQuality !== 'performance' && hasNewCamFrame && nowMs - lastSegRunMs >= 260) {
          const tSeg0 = performance.now();
          const result = p.segmentVideoFrame(video, nowMs, null, liveQuality);
          const segMs = performance.now() - tSeg0;
          lastSegRunMs = nowMs;
          if (segMs > 38) {
            slowSegCount++;
            if (slowSegCount >= 2) {
              segLatchedOff = true;
              lastSegmentation = null;
            }
          } else {
            slowSegCount = Math.max(0, slowSegCount - 1);
          }
          if (!segLatchedOff && result) lastSegmentation = result;
        }
        const hex = hairColor?.colorHex;
        const freshness = maskFreshness(lastSegmentation?.capturedAtMs, nowMs);
        const recolor = recolorAllowed && lastSegmentation?.hairMask && lastSegmentation.capturedAtMs !== undefined &&
          freshness > 0 && hex && /^#[0-9a-f]{6}$/i.test(hex) && p.hairQuality !== 'performance'
          ? { mask: lastSegmentation.hairMask, capturedAtMs: lastSegmentation.capturedAtMs,
              rgb: [parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255] as [number,number,number],
              strength: .85*freshness*Math.max(0,Math.min(1,(hairColor?.intensity??100)/100)) } : undefined;
        const res = renderer.renderFrame({
          source: video,
          sourceWidth: video.videoWidth,
          sourceHeight: video.videoHeight,
          landmarksFlat: sampledFlat,
          params: {
            mirrored: p.mirrored,
            viewMode: p.noFilterMode ? 'no_filter' : 'composite',
            compareSplit: p.compareOriginal ? 0.5 : null,
            densityOverride: dnaDensity * poseWeight,
            hairRecolor: recolor,
            colorTintRgb: hexToTintMultiplier(tintHex),
          },
        });

        // Drive transparent 3D GLB hair overlay from the exact same tracked landmarks + live ambient light
        const show3d=Boolean(hair3d && !hairInitFailed && bundled3d && loaded3dIdRef.current===bundled3d.id && sampledFlat && !p.noFilterMode);
        if(hairCanvas)hairCanvas.style.visibility=show3d?'visible':'hidden';
        if (hair3d && show3d && sampledFlat && nowMs-lastHairDrawMs>=50) {
          lastHairDrawMs=nowMs;
          if (lightSampleCtx && frameCounter % 15 === 0) {
            lightSampleCtx.drawImage(video, 0, 0, 8, 8);
            const px = lightSampleCtx.getImageData(0, 0, 8, 8).data;
            let sr = 0;
            let sg = 0;
            let sb = 0;
            const n = px.length / 4;
            for (let i = 0; i < px.length; i += 4) {
              sr += px[i];
              sg += px[i + 1];
              sb += px[i + 2];
            }
            hair3d.updateAmbientLighting([sr / n, sg / n, sb / n]);
          }
          const head3d = extractHeadPose3DFromFlatLandmarks(sampledFlat, p.mirrored);
          const matrixRotation = p.useMatrixPose ? extractCanonicalRotation(lastMatrix) : null;
          if (matrixRotation) {
            head3d.yawDeg = Math.max(-70, Math.min(70, matrixRotation.yawDeg * (p.mirrored ? -1 : 1)));
            head3d.pitchDeg = Math.max(-30, Math.min(30, matrixRotation.pitchDeg));
            head3d.rollDeg = matrixRotation.rollDeg * (p.mirrored ? -1 : 1);
          }
          if (p.useOneEuro && lastObservationMs !== null) {
            head3d.centerX = filters[0].filter(head3d.centerX, lastObservationMs);
            head3d.centerY = filters[1].filter(head3d.centerY, lastObservationMs);
            head3d.templeWidthNorm = filters[2].filter(head3d.templeWidthNorm, lastObservationMs);
          }
          hair3d.updateHeadPose({
            centerX: head3d.centerX,
            centerY: head3d.centerY,
            templeWidthNorm: head3d.templeWidthNorm,
            yawDeg: head3d.yawDeg,
            pitchDeg: head3d.pitchDeg,
            rollDeg: head3d.rollDeg,
            mirrored: false,
          });
          const tel3d = hair3d.renderFrame();
          last3dRenderMs = tel3d.lastRenderMs;
          last3dSubmitMs = tel3d.lastRenderMs;
          last3dGpuMs = tel3d.lastGpuExecMs;
        }

        const totalFrameMs = performance.now() - tFrame0;
        liveBudget.observe(totalFrameMs,nowMs);
        if(bundled3d && loaded3dIdRef.current && lastTickMs>0) budget.observe(totalFrameMs,nowMs-lastTickMs);
        lastTickMs=nowMs;
        rndSeries.push(res.renderSubmitMs);
        frameSeries.push(totalFrameMs);
        renderRate.mark(nowMs);
        diagnostic.recordSubmission(sourceId, performance.now(), sampledFlat ? lastObservationMs : null);

        if (nowMs - lastStatsEmit >= 1000) {
          lastStatsEmit = nowMs;
          const hTel = hair3d?.getTelemetry();
          setStats({
            ready: true,
            workerActive: Boolean(p.workerClient?.isReady()),
            hairRecolorActive: Boolean(recolor),
            hair3dFallbackReason: !allowsLive3d(p.characterId) ? '3D hair disabled by live strategy' : getBundled3DHairForCharacter(p.characterId) ? (budget.reason ?? (hairInitFailed?'3D initialization failed':null)) : null,
            faceDetected: Boolean(sampledFlat),
            liveDiagnostics: diagnostic.snapshot(performance.now()),
            cameraFps: camRate.getRate(nowMs),
            trackingFps: trackRate.getRate(nowMs),
            renderFps: renderRate.getRate(nowMs),
            inferenceMedianMs: infSeries.summarize().median,
            renderSubmitMedianMs: rndSeries.summarize().median,
            activePreset: desiredPreset,
            active3dHairId: show3d ? loaded3dIdRef.current : null,
            active3dHairRenderMs: last3dRenderMs,
            hair3dCpuSubmitMs: last3dSubmitMs,
            hair3dGpuExecMs: last3dGpuMs,
            totalFrameMedianMs: frameSeries.summarize().median,
            gpuTimerSupported: Boolean(hTel?.gpuTimerSupported),
            webglRenderer: init.webglRenderer,
            isSoftwareWebGL: init.isSoftwareWebGL,
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      running = false;
      cancelAnimationFrame(rafId);
      if (rvfcId !== null && videoEl?.cancelVideoFrameCallback) {
        videoEl.cancelVideoFrameCallback(rvfcId);
      }
      renderer.dispose();
      rendererRef.current = null;
      if(hairCanvas)hairCanvas.style.visibility='hidden';
      hair3d?.dispose();
      hair3dRef.current = null;
      loaded3dIdRef.current = null;
      tracker.reset();
    };
  }, [active, videoRef, canvasRef, hair3dCanvasRef, sourceSession, onUnavailable, live3dAllowed]);

  // Material changes are lifecycle work, not frame-loop work. Same preset uses the cached atlas.
  const materialPreset = resolveNativeV2PresetForCharacter(characterId, noFilterMode, dna);
  useEffect(() => {
    if (active) rendererRef.current?.setPreset(materialPreset);
  }, [active, materialPreset, sourceSession, live3dAllowed]);

  return stats;
}
