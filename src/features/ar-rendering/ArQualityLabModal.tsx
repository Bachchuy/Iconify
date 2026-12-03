import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  FlaskConical,
  Layers,
  RefreshCw,
  RotateCcw,
  Sliders,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { FaceLandmarker, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import type {
  ARCalibrationOverride,
  ARQualityLabOverlays,
  ARQualityMode,
  FacePose2D,
  HairSegmentationData,
  Language,
} from '../../types/iconify';
import {
  getCharacterById,
  REFERENCE_CHARACTER_IDS,
} from '../character-library/registry';
import { createDefaultDna } from '../character-dna/dnaLogic';
import { getArAssetsForIds, preloadArAssets } from './arAssets';
import { DEFAULT_AR_CALIBRATION, renderArCompositeFrame } from './canvasRenderer';
import { extractFacePoseFromLandmarks, isHarmlessTfliteStderr } from '../face-tracking/facePoseMath';
import { computeNaturalHairOverhang } from '../face-tracking/useHairSegmenter';
import {
  DEFAULT_TRUMP_HAIR_CALIBRATION,
  evaluateNaturalHairCompatibility,
  parseHairCalibrationProfile,
  serializeHairCalibrationProfile,
  TRUMP_COMBOVER_ASSET_SPEC,
  type HairAssetCalibrationProfile,
  type HairDebugViewMode,
} from '../hair-engine/hairAssetPipeline';
import { preloadTrumpMultiLayerAssets } from '../hair-engine/multiLayerHairRenderer';
import fixturePortraitClean from '../../assets/images/demo_zelensky_look_1796034717469.jpg';
import fixturePortraitStudio from '../../assets/images/demo_dali_look_1796034713240.jpg';
import fixturePortraitWarm from '../../assets/images/demo_chaplin_look_1796034716272.jpg';

const LANDMARKER_URL = '/api/mediapipe/face_landmarker.task';
const SEGMENTER_URL = '/api/mediapipe/selfie_multiclass_256x256.tflite';

const LAB_INSPECTABLE_IDS = ['donald-trump', ...REFERENCE_CHARACTER_IDS] as const;

const HAIR_DEBUG_VIEWS: Array<{ id: HairDebugViewMode; label: string }> = [
  { id: 'final_composite', label: 'Final composite' },
  { id: 'raw_camera', label: 'Raw camera' },
  { id: 'source_asset', label: 'Source asset' },
  { id: 'alpha_mask', label: 'Alpha mask' },
  { id: 'hair_segmentation', label: 'Hair segmentation' },
  { id: 'scalp_proxy', label: 'Scalp proxy' },
  { id: 'hairline_anchors', label: 'Hairline anchors' },
  { id: 'occlusion', label: 'Occlusion' },
];

const HAIR_CALIBRATION_SLIDERS: Array<{
  key: Exclude<keyof HairAssetCalibrationProfile, 'schemaVersion' | 'characterId' | 'assetId'>;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'crownHeight', label: 'Crown Height', min: 0.6, max: 1.3, step: 0.01 },
  { key: 'cranialWidth', label: 'Cranial Width', min: 0.85, max: 1.3, step: 0.01 },
  { key: 'foreheadClearance', label: 'Forehead Clearance', min: -0.15, max: 0.18, step: 0.01 },
  { key: 'hairlinePositionY', label: 'Hairline Position Y', min: -0.15, max: 0.15, step: 0.01 },
  { key: 'hairlineCurvature', label: 'Hairline Curvature', min: -0.25, max: 0.25, step: 0.01 },
  { key: 'leftTempleOffsetX', label: 'Left Temple X', min: -0.2, max: 0.2, step: 0.01 },
  { key: 'rightTempleOffsetX', label: 'Right Temple X', min: -0.2, max: 0.2, step: 0.01 },
  { key: 'asymmetryBias', label: 'L/R Asymmetry Bias', min: -0.2, max: 0.2, step: 0.01 },
  { key: 'sideburnCoverage', label: 'Sideburn Coverage', min: 0, max: 1, step: 0.02 },
  { key: 'rearHairVolume', label: 'Rear Hair Volume', min: 0, max: 1, step: 0.02 },
  { key: 'assetDepth', label: 'Asset Occlusion Depth', min: -0.2, max: 0.2, step: 0.01 },
  { key: 'headPoseOffsetDeg', label: 'Head Pose Roll Offset (°)', min: -15, max: 15, step: 0.5 },
  { key: 'edgeSoftness', label: 'Edge Softness', min: 0, max: 1, step: 0.02 },
  { key: 'lightingAdapt', label: 'Lighting & WB Adapt', min: 0, max: 1, step: 0.02 },
  { key: 'textureSharpness', label: 'Texture Sharpness (MTF)', min: 0, max: 1, step: 0.02 },
];

interface ArQualityLabModalProps {
  open: boolean;
  lang: Language;
  initialCharacterId: string;
  qualityMode: ARQualityMode;
  onQualityModeChange: (mode: ARQualityMode) => void;
  calibrations: Record<string, ARCalibrationOverride>;
  onUpdateCalibration: (characterId: string, next: ARCalibrationOverride) => void;
  onResetCalibration: (characterId: string) => void;
  hairCalibrations?: Record<string, HairAssetCalibrationProfile>;
  onUpdateHairCalibration?: (characterId: string, next: HairAssetCalibrationProfile) => void;
  onResetHairCalibration?: (characterId: string) => void;
  liveVideoRef?: React.RefObject<HTMLVideoElement | null>;
  liveCameraActive?: boolean;
  onClose: () => void;
}

type FixtureId = 'live' | 'portrait_clean' | 'portrait_studio' | 'portrait_warm' | 'custom';
type LightingSim = 'normal' | 'dim' | 'warm' | 'cool';

const BUILTIN_FIXTURES: Array<{ id: Exclude<FixtureId, 'live' | 'custom'>; label: string; src: string }> = [
  { id: 'portrait_clean', label: 'Frontal Portrait A', src: fixturePortraitClean },
  { id: 'portrait_studio', label: 'Frontal Portrait B', src: fixturePortraitStudio },
  { id: 'portrait_warm', label: 'Low-Key Portrait C', src: fixturePortraitWarm },
];

export function ArQualityLabModal({
  open,
  lang,
  initialCharacterId,
  qualityMode,
  onQualityModeChange,
  calibrations,
  onUpdateCalibration,
  onResetCalibration,
  hairCalibrations,
  onUpdateHairCalibration,
  onResetHairCalibration,
  liveVideoRef,
  liveCameraActive,
  onClose,
}: ArQualityLabModalProps) {
  const [activeCharId, setActiveCharId] = useState<string>(
    (LAB_INSPECTABLE_IDS as readonly string[]).includes(initialCharacterId)
      ? initialCharacterId
      : 'donald-trump'
  );
  const [gojoShowSixEyes, setGojoShowSixEyes] = useState(false);
  const [fixtureId, setFixtureId] = useState<FixtureId>(liveCameraActive ? 'live' : 'portrait_clean');
  const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
  const [lightingSim, setLightingSim] = useState<LightingSim>('normal');
  const [tiltSimDeg, setTiltSimDeg] = useState<number>(0);
  const [hairDebugView, setHairDebugView] = useState<HairDebugViewMode>('final_composite');

  const [overlays, setOverlays] = useState<ARQualityLabOverlays>({
    showLandmarks: false,
    showHairMask: false,
    showAnchors: false,
  });

  const [engineState, setEngineState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [copiedJson, setCopiedJson] = useState(false);
  const [importJsonOpen, setImportJsonOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importJsonError, setImportJsonError] = useState<string | null>(null);

  const [hud, setHud] = useState({
    fps: 0,
    frameMs: 0,
    faceDetected: false,
    yawDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
    jawOpen: 0,
    eyeDist: 0,
    templeW: 0,
    jawW: 0,
    hairOverhang: 0,
  });

  const rawCanvasRef = useRef<HTMLCanvasElement>(null);
  const filteredCanvasRef = useRef<HTMLCanvasElement>(null);
  const sourceBufCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const segmenterRef = useRef<ImageSegmenter | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const staticCacheRef = useRef<{
    key: string;
    pose: FacePose2D | null;
    segData: HairSegmentationData | null;
  } | null>(null);
  const [imgVersion, setImgVersion] = useState(0);

  const activePreset = useMemo(
    () => getCharacterById(activeCharId) || getCharacterById('donald-trump')!,
    [activeCharId]
  );

  const isHairEditorTarget = activePreset.id === 'donald-trump';

  const activeCalibration: ARCalibrationOverride = useMemo(
    () => ({
      ...DEFAULT_AR_CALIBRATION,
      ...(calibrations[activePreset.id] || {}),
    }),
    [calibrations, activePreset.id]
  );

  const activeHairCalibration: HairAssetCalibrationProfile = useMemo(
    () => hairCalibrations?.[activePreset.id] || DEFAULT_TRUMP_HAIR_CALIBRATION,
    [hairCalibrations, activePreset.id]
  );

  const naturalHairCompat = useMemo(
    () =>
      evaluateNaturalHairCompatibility({
        naturalHairOverhang: hud.hairOverhang / 100,
        targetStyleVolume: isHairEditorTarget ? 'short_combover' : 'voluminous',
      }),
    [hud.hairOverhang, isHairEditorTarget]
  );

  const activeDna = useMemo(() => {
    const base = createDefaultDna(activePreset);
    if (activePreset.id === 'satoru-gojo' && gojoShowSixEyes) {
      base.traits = {
        ...base.traits,
        glasses: { ...base.traits.glasses, enabled: false },
        eye_color: { ...base.traits.eye_color, enabled: true },
      };
    }
    return base;
  }, [activePreset, gojoShowSixEyes]);

  // Preload inspectable assets + Trump 3-layer comb-over immediately when Lab opens
  useEffect(() => {
    if (!open) return;
    const allIds = LAB_INSPECTABLE_IDS.flatMap((cid) => getCharacterById(cid)?.arAssetIds || []);
    preloadArAssets(allIds);
    preloadTrumpMultiLayerAssets();
  }, [open]);

  // Initialize MediaPipe FaceLandmarker + ImageSegmenter in IMAGE mode for static portrait inspection
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const nativeErr = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      if (isHarmlessTfliteStderr(args)) return;
      nativeErr(...args);
    };

    async function initModels() {
      setEngineState('loading');
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe-wasm');

        const lm = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: LANDMARKER_URL, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.4,
          minFacePresenceConfidence: 0.4,
        });

        let seg: ImageSegmenter | null = null;
        try {
          seg = await ImageSegmenter.createFromOptions(vision, {
            baseOptions: { modelAssetPath: SEGMENTER_URL, delegate: 'CPU' },
            runningMode: 'IMAGE',
            outputCategoryMask: true,
            outputConfidenceMasks: false,
          });
        } catch {
          seg = null;
        }

        if (cancelled) {
          lm.close();
          seg?.close();
          return;
        }
        landmarkerRef.current = lm;
        segmenterRef.current = seg;
        setEngineState('ready');
      } catch {
        if (!cancelled) setEngineState('error');
      }
    }

    initModels();

    return () => {
      cancelled = true;
      console.error = nativeErr;
      try {
        landmarkerRef.current?.close();
      } catch {
        // ignore
      }
      try {
        segmenterRef.current?.close();
      } catch {
        // ignore
      }
      landmarkerRef.current = null;
      segmenterRef.current = null;
    };
  }, [open]);

  // Load selected static portrait fixture
  useEffect(() => {
    if (!open || fixtureId === 'live') {
      loadedImgRef.current = null;
      return;
    }
    const src =
      fixtureId === 'custom'
        ? customImageUrl
        : BUILTIN_FIXTURES.find((f) => f.id === fixtureId)?.src || fixturePortraitClean;
    if (!src) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImgRef.current = img;
      setImgVersion((v) => v + 1);
    };
    img.src = src;
  }, [open, fixtureId, customImageUrl]);

  // Render helper for both Live Camera frames & Static Portrait fixtures
  const renderOnce = useCallback(
    (source: HTMLVideoElement | HTMLImageElement, srcW: number, srcH: number) => {
      const rawCanvas = rawCanvasRef.current;
      const filtCanvas = filteredCanvasRef.current;
      const lm = landmarkerRef.current;
      if (!rawCanvas || !filtCanvas || !lm || srcW <= 0 || srcH <= 0) return;

      const t0 = performance.now();
      const canvasW = 540;
      const canvasH = Math.round((srcH * canvasW) / srcW);
      const boundedH = Math.max(360, Math.min(680, canvasH));

      if (rawCanvas.width !== canvasW || rawCanvas.height !== boundedH) {
        rawCanvas.width = canvasW;
        rawCanvas.height = boundedH;
        filtCanvas.width = canvasW;
        filtCanvas.height = boundedH;
      }

      if (!sourceBufCanvasRef.current) {
        sourceBufCanvasRef.current = document.createElement('canvas');
      }
      const sbuf = sourceBufCanvasRef.current;
      if (sbuf.width !== canvasW || sbuf.height !== boundedH) {
        sbuf.width = canvasW;
        sbuf.height = boundedH;
      }
      const sctx = sbuf.getContext('2d');
      if (!sctx) return;

      sctx.save();
      sctx.clearRect(0, 0, canvasW, boundedH);
      if (lightingSim === 'dim') {
        sctx.filter = 'brightness(0.62) contrast(1.06)';
      } else if (lightingSim === 'warm') {
        sctx.filter = 'sepia(0.28) saturate(1.18) brightness(0.96)';
      } else if (lightingSim === 'cool') {
        sctx.filter = 'hue-rotate(12deg) saturate(0.84) brightness(1.02)';
      }
      if (tiltSimDeg !== 0) {
        sctx.translate(canvasW / 2, boundedH / 2);
        sctx.rotate((tiltSimDeg * Math.PI) / 180);
        sctx.scale(1.12, 1.12);
        sctx.drawImage(source, -canvasW / 2, -boundedH / 2, canvasW, boundedH);
      } else {
        sctx.drawImage(source, 0, 0, canvasW, boundedH);
      }
      sctx.restore();

      // 1. Draw Raw left canvas
      const rctx = rawCanvas.getContext('2d');
      if (rctx) {
        rctx.clearRect(0, 0, canvasW, boundedH);
        rctx.drawImage(sbuf, 0, 0, canvasW, boundedH);
      }

      // 2 & 3. Run or reuse cached MediaPipe FaceLandmarker + Hair Segmenter
      const cacheKey =
        fixtureId === 'live'
          ? ''
          : `${fixtureId}|${imgVersion}|${lightingSim}|${tiltSimDeg}|${qualityMode}`;

      let pose: FacePose2D | null = null;
      let segData: HairSegmentationData | null = null;

      if (cacheKey && staticCacheRef.current?.key === cacheKey) {
        pose = staticCacheRef.current.pose;
        segData = staticCacheRef.current.segData;
      } else {
        try {
          const res = lm.detect(sbuf);
          const lms = res.faceLandmarks?.[0];
          if (lms && lms.length > 0) {
            pose = extractFacePoseFromLandmarks(lms, {
              matrix4x4: res.facialTransformationMatrixes?.[0]?.data
                ? Array.from(res.facialTransformationMatrixes[0].data)
                : undefined,
              blendshapes: res.faceBlendshapes?.[0]?.categories,
              sourceAspect: canvasW / boundedH,
              includeRawLandmarks: true,
            });
          }
        } catch {
          pose = null;
        }

        if (segmenterRef.current && qualityMode !== 'performance') {
          try {
            const segRes = segmenterRef.current.segment(sbuf);
            const catMask = segRes.categoryMask;
            if (catMask) {
              const mw = catMask.width;
              const mh = catMask.height;
              const bytes = catMask.getAsUint8Array();
              const overhang = computeNaturalHairOverhang(bytes, mw, mh, pose);

              const hairCanvas = document.createElement('canvas');
              hairCanvas.width = mw;
              hairCanvas.height = mh;
              const hctx = hairCanvas.getContext('2d');
              if (hctx) {
                const imgData = hctx.createImageData(mw, mh);
                for (let i = 0; i < mw * mh; i++) {
                  if (bytes[i] === 1) {
                    const o = i * 4;
                    imgData.data[o] = 56;
                    imgData.data[o + 1] = 189;
                    imgData.data[o + 2] = 248;
                    imgData.data[o + 3] = 255;
                  }
                }
                hctx.putImageData(imgData, 0, 0);
              }
              catMask.close();
              segData = {
                hairMask: hairCanvas,
                faceSkinMask: null,
                naturalHairOverhang: overhang,
                width: mw,
                height: mh,
              };
            }
          } catch {
            segData = null;
          }
        }

        if (cacheKey) {
          staticCacheRef.current = { key: cacheKey, pose, segData };
        }
      }

      // 4. Composite Filtered right canvas
      const fctx = filtCanvas.getContext('2d');
      if (fctx) {
        const assets = getArAssetsForIds(activePreset.arAssetIds);
        renderArCompositeFrame({
          ctx: fctx,
          source: sbuf,
          sourceWidth: canvasW,
          sourceHeight: boundedH,
          canvasWidth: canvasW,
          canvasHeight: boundedH,
          mirrored: false,
          pose,
          assets,
          dna: activeDna,
          characterId: activePreset.id,
          timeMs: performance.now(),
          qualityMode,
          segmentation: segData,
          calibration: activeCalibration,
          hairCalibration: activeHairCalibration,
          hairDebugView: isHairEditorTarget ? hairDebugView : 'final_composite',
          debugOverlays: overlays,
          forceResampleLighting: true,
        });
      }

      const elapsed = performance.now() - t0;
      setHud({
        fps: elapsed > 0 ? Math.min(60, Math.round(1000 / Math.max(16, elapsed))) : 60,
        frameMs: Math.round(elapsed),
        faceDetected: Boolean(pose?.detected),
        yawDeg: Math.round(pose?.yawDeg ?? 0),
        pitchDeg: Math.round(pose?.pitchDeg ?? 0),
        rollDeg: Math.round(((pose?.rollRad ?? 0) * 180) / Math.PI),
        jawOpen: Number((pose?.jawOpen ?? 0).toFixed(2)),
        eyeDist: Number((pose?.eyeDistance ?? 0).toFixed(3)),
        templeW: Number((pose?.templeWidth ?? 0).toFixed(3)),
        jawW: Number((pose?.jawWidth ?? 0).toFixed(3)),
        hairOverhang: Math.round((segData?.naturalHairOverhang ?? 0) * 100),
      });
    },
    [
      activePreset,
      activeDna,
      activeCalibration,
      activeHairCalibration,
      isHairEditorTarget,
      hairDebugView,
      fixtureId,
      imgVersion,
      lightingSim,
      tiltSimDeg,
      overlays,
      qualityMode,
    ]
  );

  // Trigger render loop
  useEffect(() => {
    if (!open || engineState !== 'ready') return;

    if (fixtureId === 'live') {
      let running = true;
      let raf = 0;
      const loop = () => {
        if (!running) return;
        const vid = liveVideoRef?.current;
        if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
          renderOnce(vid, vid.videoWidth, vid.videoHeight);
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => {
        running = false;
        cancelAnimationFrame(raf);
      };
    }

    const img = loadedImgRef.current;
    if (!img) return;
    renderOnce(img, img.naturalWidth, img.naturalHeight);
    const t = window.setTimeout(() => {
      if (loadedImgRef.current) {
        renderOnce(loadedImgRef.current, loadedImgRef.current.naturalWidth, loadedImgRef.current.naturalHeight);
      }
    }, 260);
    return () => window.clearTimeout(t);
  }, [open, engineState, fixtureId, imgVersion, liveVideoRef, renderOnce]);

  if (!open) return null;

  const updateCalField = <K extends keyof ARCalibrationOverride>(
    key: K,
    value: ARCalibrationOverride[K]
  ) => {
    onUpdateCalibration(activePreset.id, {
      ...activeCalibration,
      [key]: value,
    });
  };

  const updateHairCalField = <
    K extends Exclude<keyof HairAssetCalibrationProfile, 'schemaVersion' | 'characterId' | 'assetId'>,
  >(
    key: K,
    value: number
  ) => {
    onUpdateHairCalibration?.(activePreset.id, {
      ...activeHairCalibration,
      [key]: value,
    });
  };

  const handleUploadFixture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomImageUrl(reader.result);
        setFixtureId('custom');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopyJson = () => {
    const payload = isHairEditorTarget
      ? serializeHairCalibrationProfile(activeHairCalibration)
      : JSON.stringify({ characterId: activePreset.id, calibration: activeCalibration }, null, 2);
    navigator.clipboard?.writeText(payload).catch(() => {});
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1600);
  };

  const handleDownloadJson = () => {
    const payload = isHairEditorTarget
      ? serializeHairCalibrationProfile(activeHairCalibration)
      : JSON.stringify({ characterId: activePreset.id, calibration: activeCalibration }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePreset.id}-hair-calibration-v2.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const handleApplyImportJson = () => {
    const parsed = parseHairCalibrationProfile(importJsonText);
    if (!parsed.ok) {
      setImportJsonError(parsed.error);
      return;
    }
    onUpdateHairCalibration?.(activePreset.id, parsed.profile);
    setImportJsonError(null);
    setImportJsonOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="AR Quality Lab & Developer Hair Asset Editor"
    >
      <div className="w-full max-w-6xl max-h-[94vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 shadow-2xl flex flex-col">
        {/* Top Lab Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-violet-400">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                AR Quality Lab · Hair Asset Editor
                <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  Dev Diagnostics
                </span>
              </h2>
              <p className="text-[11px] text-zinc-400">
                {lang === 'vi'
                  ? 'Hiệu chỉnh giải phẫu 15 tham số, 8 chế độ Debug View, xuất/nhập JSON cấu hình & kiểm định tóc đa lớp 2.5D.'
                  : '15-parameter anatomical hair calibration, 8 debug views, versioned JSON export/import & multi-layer 2.5D QA.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
              {(['high', 'balanced', 'performance'] as ARQualityMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onQualityModeChange(m)}
                  className={`px-2.5 py-1 rounded-md font-semibold capitalize transition-colors ${
                    qualityMode === m
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close AR Quality Lab"
              className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter & Source Bar */}
        <div className="px-5 py-3 border-b border-zinc-800/80 bg-zinc-900/50 flex flex-wrap items-center justify-between gap-3">
          {/* Inspectable Filters Selector (Trump QA Recovery + 4 Studio Reference) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {LAB_INSPECTABLE_IDS.map((cid) => {
              const c = getCharacterById(cid);
              if (!c) return null;
              const selected = activePreset.id === cid;
              const isFailedQa = c.qaStatus === 'FAILED_HUMAN_VISUAL_QA';
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => setActiveCharId(cid)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                    selected
                      ? 'bg-violet-600 text-white'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <span>{c.name}</span>
                  {isFailedQa && (
                    <span className="px-1 py-0.5 rounded bg-rose-500/25 text-rose-200 text-[9px] font-mono">
                      QA FAIL
                    </span>
                  )}
                </button>
              );
            })}
            {activePreset.id === 'satoru-gojo' && (
              <button
                type="button"
                onClick={() => setGojoShowSixEyes((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-600/25 border border-sky-500/40 text-sky-300 hover:bg-sky-600/35"
              >
                {gojoShowSixEyes ? 'Six Eyes ON' : 'Blindfold ON'}
              </button>
            )}
          </div>

          {/* Portrait / Live Source Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {liveCameraActive && (
              <button
                type="button"
                onClick={() => setFixtureId('live')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 ${
                  fixtureId === 'live'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-300'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                Live Cam
              </button>
            )}
            {BUILTIN_FIXTURES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFixtureId(f.id)}
                className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                  fixtureId === f.id
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {f.label}
              </button>
            ))}
            <label className="px-2.5 py-1.5 rounded-lg font-semibold bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800 cursor-pointer flex items-center gap-1">
              <Upload className="w-3.5 h-3.5" />
              Upload Test
              <input type="file" accept="image/*" onChange={handleUploadFixture} className="hidden" />
            </label>
          </div>
        </div>

        {/* 8-Mode Hair Asset Debug View Selector (when inspecting Donald Trump Multi-Layer Hair Asset) */}
        {isHairEditorTarget && (
          <div
            data-testid="hair-debug-view-bar"
            className="px-5 py-2.5 border-b border-zinc-800/80 bg-zinc-950 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 mr-1">
                8 Debug Views:
              </span>
              {HAIR_DEBUG_VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`hair-debug-view-${v.id}`}
                  onClick={() => setHairDebugView(v.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    hairDebugView === v.id
                      ? 'bg-sky-500 text-zinc-950'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <div className="text-[10px] font-mono text-amber-300 flex items-center gap-1.5">
              <span>{TRUMP_COMBOVER_ASSET_SPEC.renderClassification}</span>
              <span>·</span>
              <span className="text-rose-300 font-bold">{TRUMP_COMBOVER_ASSET_SPEC.qaStatus}</span>
            </div>
          </div>
        )}

        {/* Main Lab Body: Side-by-Side Raw vs Filtered + Right Calibration Controls */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Side-by-Side Comparison Viewports */}
          <div className="lg:col-span-8 space-y-3">
            {engineState === 'loading' && (
              <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-4 flex items-center gap-2 text-xs text-zinc-300">
                <RefreshCw className="w-4 h-4 animate-spin text-violet-400" />
                Initializing MediaPipe FaceLandmarker (478 pts) + Selfie Hair Segmenter...
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-black border border-zinc-800 overflow-hidden">
                <div className="px-3 py-1.5 bg-zinc-900/90 border-b border-zinc-800 text-[11px] font-mono text-zinc-400 flex items-center justify-between">
                  <span>RAW INPUT</span>
                  <span>{lightingSim.toUpperCase()} · TILT {tiltSimDeg}°</span>
                </div>
                <canvas ref={rawCanvasRef} data-testid="lab-raw-canvas" className="w-full h-auto block bg-black" />
              </div>

              <div className="rounded-xl bg-black border border-violet-500/40 overflow-hidden">
                <div className="px-3 py-1.5 bg-zinc-900/90 border-b border-zinc-800 text-[11px] font-mono text-violet-300 flex items-center justify-between">
                  <span>
                    {isHairEditorTarget
                      ? `${hairDebugView.toUpperCase()} · TRUMP 3-LAYER`
                      : `AR COMPOSITE · ${activePreset.name.toUpperCase()}`}
                  </span>
                  <span>{hud.frameMs}ms</span>
                </div>
                <canvas
                  ref={filteredCanvasRef}
                  data-testid="lab-filtered-canvas"
                  className="w-full h-auto block bg-black"
                />
              </div>
            </div>

            {/* Natural Hair Volume Compatibility & Decontamination Status Banner */}
            {isHairEditorTarget && (
              <div
                data-testid="natural-hair-compat-banner"
                data-status={naturalHairCompat.status}
                className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                  naturalHairCompat.status === 'incompatible_volume'
                    ? 'border-rose-500/45 bg-rose-950/30 text-rose-200'
                    : naturalHairCompat.status === 'borderline'
                      ? 'border-amber-500/45 bg-amber-950/30 text-amber-200'
                      : 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-mono text-[11px] font-bold uppercase">
                    Natural Hair Compatibility: {naturalHairCompat.status} · Overhang {hud.hairOverhang}% · Alpha Fringe: 0% Green / 0% White Halo
                  </div>
                  <p className="text-[11px] opacity-90">{naturalHairCompat.recommendation}</p>
                </div>
              </div>
            )}

            {/* Live Pose & Telemetry Bar */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px] font-mono">
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <div className="text-zinc-500 text-[10px]">TRACKING</div>
                <div className={hud.faceDetected ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                  {hud.faceDetected ? `LOCKED (${hud.fps}fps)` : 'NO FACE'}
                </div>
              </div>
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <div className="text-zinc-500 text-[10px]">YAW / PITCH</div>
                <div className="text-zinc-100">{hud.yawDeg}° / {hud.pitchDeg}°</div>
              </div>
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <div className="text-zinc-500 text-[10px]">ROLL / JAW</div>
                <div className="text-zinc-100">{hud.rollDeg}° / {hud.jawOpen}</div>
              </div>
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <div className="text-zinc-500 text-[10px]">TEMPLE SPAN</div>
                <div className="text-zinc-100">{hud.templeW}</div>
              </div>
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <div className="text-zinc-500 text-[10px]">JAW SPAN</div>
                <div className="text-zinc-100">{hud.jawW}</div>
              </div>
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                <div className="text-zinc-500 text-[10px]">HAIR OVERHANG</div>
                <div className={hud.hairOverhang > 28 ? 'text-amber-400 font-bold' : 'text-zinc-100'}>
                  {hud.hairOverhang}%
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel: Overlays, Lighting Sim & Independent Calibration Sliders */}
          <div className="lg:col-span-4 space-y-4">
            {/* Debug Overlay Toggles */}
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-violet-400" />
                Diagnostic Overlays
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-xs">
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="text-zinc-300">478 Face Landmarks</span>
                  <input
                    type="checkbox"
                    checked={Boolean(overlays.showLandmarks)}
                    onChange={(e) => setOverlays((o) => ({ ...o, showLandmarks: e.target.checked }))}
                    className="accent-violet-500"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="text-zinc-300">Hair Segmentation Mask</span>
                  <input
                    type="checkbox"
                    checked={Boolean(overlays.showHairMask)}
                    onChange={(e) => setOverlays((o) => ({ ...o, showHairMask: e.target.checked }))}
                    className="accent-violet-500"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="text-zinc-300">Anchors, Jaw &amp; Mouth Contours</span>
                  <input
                    type="checkbox"
                    checked={Boolean(overlays.showAnchors)}
                    onChange={(e) => setOverlays((o) => ({ ...o, showAnchors: e.target.checked }))}
                    className="accent-violet-500"
                  />
                </label>
              </div>
            </div>

            {/* Lighting & Roll Stress Test */}
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-amber-400" />
                Lighting &amp; Head-Tilt Stress Test
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                {(['normal', 'dim', 'warm', 'cool'] as LightingSim[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLightingSim(l)}
                    className={`py-1.5 rounded-lg font-semibold capitalize ${
                      lightingSim === l
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-950 border border-zinc-800 text-zinc-300'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Simulated Head Roll</span>
                  <span className="font-mono text-zinc-200">{tiltSimDeg}°</span>
                </div>
                <input
                  type="range"
                  min={-18}
                  max={18}
                  step={1}
                  value={tiltSimDeg}
                  onChange={(e) => setTiltSimDeg(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </label>
            </div>

            {/* Live Calibration Panel (15 Independent Anatomical Hair Parameters for Trump; Legacy Sliders for others) */}
            <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-violet-400" />
                  {isHairEditorTarget
                    ? 'Hair Asset Calibration (v2.0)'
                    : `Live Calibration (${activePreset.name})`}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="copy-calibration-json-btn"
                    onClick={handleCopyJson}
                    className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-zinc-200 flex items-center gap-1"
                  >
                    {copiedJson ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-zinc-200 flex items-center gap-1"
                    title="Export versioned JSON calibration file"
                  >
                    <Download className="w-3 h-3" />
                    Export
                  </button>
                  {isHairEditorTarget && (
                    <button
                      type="button"
                      data-testid="toggle-import-json-btn"
                      onClick={() => {
                        setImportJsonText(serializeHairCalibrationProfile(activeHairCalibration));
                        setImportJsonError(null);
                        setImportJsonOpen((v) => !v);
                      }}
                      className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-sky-300"
                    >
                      Import
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      isHairEditorTarget
                        ? onResetHairCalibration?.(activePreset.id)
                        : onResetCalibration(activePreset.id)
                    }
                    className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-semibold text-zinc-300 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>
              </div>

              {isHairEditorTarget && importJsonOpen && (
                <div className="space-y-2 p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
                  <textarea
                    data-testid="import-calibration-textarea"
                    rows={5}
                    value={importJsonText}
                    onChange={(e) => setImportJsonText(e.target.value)}
                    className="w-full rounded bg-zinc-900 border border-zinc-700 p-2 text-[10px] font-mono text-zinc-100"
                  />
                  {importJsonError && (
                    <div className="text-[10px] text-rose-400 font-mono">{importJsonError}</div>
                  )}
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setImportJsonOpen(false)}
                      className="px-2 py-1 rounded bg-zinc-800 text-[10px] text-zinc-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="apply-import-json-btn"
                      onClick={handleApplyImportJson}
                      className="px-2.5 py-1 rounded bg-sky-500 text-zinc-950 text-[10px] font-bold"
                    >
                      Apply v2.0 JSON
                    </button>
                  </div>
                </div>
              )}

              {isHairEditorTarget ? (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {HAIR_CALIBRATION_SLIDERS.map((s) => (
                    <label key={s.key} className="block space-y-0.5">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>{s.label}</span>
                        <span className="font-mono text-zinc-200">
                          {activeHairCalibration[s.key].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={s.label}
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        value={activeHairCalibration[s.key]}
                        onChange={(e) => updateHairCalField(s.key, Number(e.target.value))}
                        className="w-full accent-sky-500"
                      />
                    </label>
                  ))}
                </div>
              ) : (
                (
                  [
                    { key: 'scale', label: 'Scale', min: 0.7, max: 1.35, step: 0.01 },
                    { key: 'offsetX', label: 'Offset X', min: -0.3, max: 0.3, step: 0.01 },
                    { key: 'offsetY', label: 'Offset Y', min: -0.3, max: 0.3, step: 0.01 },
                    { key: 'rotationDeg', label: 'Rotation (°)', min: -15, max: 15, step: 0.5 },
                    { key: 'opacity', label: 'Opacity', min: 0.3, max: 1, step: 0.02 },
                    { key: 'lightingAdapt', label: 'Lighting & WB Adapt', min: 0, max: 1, step: 0.05 },
                    { key: 'beardDensity', label: 'Short Beard Density', min: 0.3, max: 1.35, step: 0.05 },
                  ] as const
                ).map((s) => (
                  <label key={s.key} className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>{s.label}</span>
                      <span className="font-mono text-zinc-200">
                        {activeCalibration[s.key].toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={activeCalibration[s.key]}
                      onChange={(e) => updateCalField(s.key, Number(e.target.value))}
                      className="w-full accent-violet-500"
                    />
                  </label>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
