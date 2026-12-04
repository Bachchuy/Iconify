import { ImageProviderPicker } from '../../components/ImageProviderPicker';
import type { ImageProviderId, ImageProviderStatus } from '../../shared/imageProviders';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Check,
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  FlipHorizontal2,
  Gauge,
  Lock,
  MicOff,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  SplitSquareHorizontal,
  Timer,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  ARCalibrationOverride,
  ARQualityMode,
  CharacterCategory,
  CharacterDNA,
  CommunityPreset,
  Language,
  PostItem,
  PrivateGeneration,
  QuotaStatus,
  TransformationLevel,
  UserProfile,
} from '../../types/iconify';
import {
  CHARACTER_CATEGORIES,
  CHARACTER_PRESETS,
  getCharacterById,
  isReferenceCharacterId,
  REFERENCE_CHARACTER_IDS,
} from '../character-library/registry';
import { createDefaultDna } from '../character-dna/dnaLogic';
import { CharacterDnaPanel } from '../character-dna/CharacterDnaPanel';
import { getArAssetsForIds, preloadArAssets } from '../ar-rendering/arAssets';
import { DEFAULT_AR_CALIBRATION, renderArCompositeFrame } from '../ar-rendering/canvasRenderer';
import {
  DEFAULT_TRUMP_HAIR_CALIBRATION,
  type HairAssetCalibrationProfile,
} from '../hair-engine/hairAssetPipeline';
import { preloadTrumpMultiLayerAssets } from '../hair-engine/multiLayerHairRenderer';
import {
  useNativeV2CameraRenderer,
  type StudioHair3DOverride,
  type StudioRendererMode,
} from '../ar-benchmark/useNativeV2CameraRenderer';

const ArQualityLabModal = lazy(() =>
  import('../ar-rendering/ArQualityLabModal').then((m) => ({ default: m.ArQualityLabModal }))
);
const ArBenchmarkLabModal = lazy(() =>
  import('../ar-benchmark/ArBenchmarkLabModal').then((m) => ({ default: m.ArBenchmarkLabModal }))
);
import {
  DEFAULT_RUNTIME_CAPABILITIES,
  resolveSmartFilterPlan,
  type ExperienceMode,
} from '../smart-filter/smartFilterEngine';
import { useFaceLandmarker } from '../face-tracking/useFaceLandmarker';
import { useStudioTrackingWorker } from '../ar-benchmark/useStudioTrackingWorker';
import { useHairSegmenter } from '../face-tracking/useHairSegmenter';
import { useCamera } from './useCamera';
import { allowsLive3d, resolveLiveRenderStrategy, resolveStudioLiveRenderer, realPersonTraitSupported, usesPhotorealVolume } from './liveRenderStrategy';
import { LIVE_FRAME_INTERVAL_MS, LiveFrameBudget } from '../face-tracking/hairMaskCadence';
import { LivePoseHold } from '../face-tracking/livePoseHold';
import { preloadGojoTextures } from '../anime-live/gojoAssets';
import { boundedRenderSize } from '../ar-benchmark/liveRenderBudget';
import { GojoModeControls } from '../anime-live/GojoModeControls';
import { GojoHybridRenderer, EMPTY_GOJO_STATUS, resolveGojoMode, withGojoMode, gojoModeDisabled, gojoTraitSupported, type GojoRenderStatus } from '../anime-live/GojoHybridRenderer';
import { CharacterEmblem } from '../../components/CharacterAvatar';
import { BeforeAfterSlider } from '../../components/BeforeAfterSlider';
import {
  ApiTransformError,
  requestAiTransformation,
  uploadPrivateMedia,
  uploadPublicMedia,
} from '../../lib/apiClient';
import { publishTransformationPost, savePrivateGenerationRecord } from '../../lib/firestoreService';
import { sanitizeDataUrlToJpeg, triggerImageDownload } from '../../utils/imageProcessing';
import { getT } from '../../utils/i18n';

interface LiveCameraStudioProps {
  lang: Language;
  initialCharacterId: string;
  initialCommunityPreset?: CommunityPreset | null;
  currentUser: UserProfile | null;
  localGuestGeneration?: boolean;
  imageProvider: ImageProviderId;
  imageProviders: ImageProviderStatus[];
  onImageProviderChange: (id:ImageProviderId)=>void;
  quota: QuotaStatus | null;
  onQuotaChange: (q: QuotaStatus) => void;
  onRequireSignIn: () => void;
  onPostPublished: (post: PostItem) => void;
  onPrivateSaved: (gen: PrivateGeneration) => void;
  onSendToAiStudio: (photoDataUrl: string, characterId: string, dna: CharacterDNA) => void;
  onOpenAiStudio: () => void;
  onNotify: (msg: string) => void;
}

interface CapturedPhotoState {
  originalDataUrl: string;
  filteredDataUrl: string;
  aiEnhancedDataUrl: string | null;
  aiLevelUsed?: TransformationLevel;
}

export function LiveCameraStudio({
  lang,
  initialCharacterId,
  initialCommunityPreset,
  currentUser,
  localGuestGeneration = false,
  imageProvider,imageProviders,onImageProviderChange,
  quota,
  onQuotaChange,
  onRequireSignIn,
  onPostPublished,
  onPrivateSaved,
  onSendToAiStudio,
  onOpenAiStudio,
  onNotify,
}: LiveCameraStudioProps) {
  const t = getT(lang);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nativeCanvasRef = useRef<HTMLCanvasElement>(null);
  const nativeHair3dCanvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const recordingCompositeRafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Explicit AR Engine Feature Flag (Section 7): Legacy remains default until user reviews Native V2 live!
  const [rendererPreference, setRendererMode] = useState<StudioRendererMode>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('renderer');
      if (p === 'v2') return 'native-v2';
    }
    return 'legacy';
  });
  const [nativeUnavailable, setNativeUnavailable] = useState(false);
  const handleNativeUnavailable = useCallback(() => setNativeUnavailable(true), []);
  const [gojoStatus, setGojoStatus] = useState<GojoRenderStatus>(EMPTY_GOJO_STATUS);
  const [hair3dOverride, setHair3dOverride] = useState<StudioHair3DOverride>('auto');

  // Active character & DNA state (switching never restarts camera)
  const [selectedCharId, setSelectedCharId] = useState<string>(
    initialCommunityPreset?.baseCharacterId ||
      getCharacterById(initialCharacterId)?.id ||
      'satoru-gojo'
  );
  const [noFilterMode, setNoFilterMode] = useState(false);

  const activePreset = useMemo(
    () => getCharacterById(selectedCharId) || CHARACTER_PRESETS[0],
    [selectedCharId]
  );

  const strategy = resolveLiveRenderStrategy(activePreset.id);
  const isGojo = strategy === 'anime_hybrid';
  const photoVolume = usesPhotorealVolume(activePreset.id);
  useEffect(() => { if(isGojo) void preloadGojoTextures().catch(()=>{}); }, [isGojo]);
  const rendererMode = resolveStudioLiveRenderer(activePreset.id, rendererPreference, nativeUnavailable);
  const canUse3d = allowsLive3d(activePreset.id);
  const [dna, setDna] = useState<CharacterDNA>(() =>
    initialCommunityPreset?.dnaConfig || createDefaultDna(activePreset)
  );
  const [activeArAssetIds, setActiveArAssetIds] = useState<string[]>(() =>
    initialCommunityPreset?.arAssetIds || activePreset.arAssetIds
  );

  // Sync if user navigates here from Explore / Workshop with a specific character or preset
  useEffect(() => {
    if (initialCommunityPreset) {
      setSelectedCharId(initialCommunityPreset.baseCharacterId);
      setDna(initialCommunityPreset.dnaConfig);
      setActiveArAssetIds(initialCommunityPreset.arAssetIds);
      setNoFilterMode(false);
      return;
    }
    const found = getCharacterById(initialCharacterId);
    if (found) {
      setSelectedCharId(found.id);
      setDna(createDefaultDna(found));
      setActiveArAssetIds(found.arAssetIds);
      setNoFilterMode(false);
    }
  }, [initialCharacterId, initialCommunityPreset]);

  // Preload active AR assets for instant 0-frame switch
  useEffect(() => {
    preloadArAssets(activeArAssetIds);
  }, [activeArAssetIds]);

  // Camera, Face Landmarker & Hair Segmenter hooks
  const [qualityMode, setQualityMode] = useState<ARQualityMode>('balanced');
  const camera = useCamera(true);
  useEffect(() => setNativeUnavailable(false), [camera.stream]);
  const nativeWorkerEnabled = rendererMode === 'native-v2' && camera.status === 'active' &&
    (typeof window === 'undefined' || new URLSearchParams(window.location.search).get('tracking') !== 'main');
  const studioWorker = useStudioTrackingWorker(nativeWorkerEnabled, camera.stream);
  const landmarker = useFaceLandmarker(camera.status === 'active' && studioWorker.fallback, camera.stream);
  const hairSegmenter = useHairSegmenter(camera.status === 'active' && !photoVolume && (!isGojo || qualityMode === 'high'), qualityMode, rendererMode === 'native-v2', camera.stream);

  // Developer-only AR Quality Lab & per-character calibration overrides
  const [qualityLabOpen, setQualityLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('lab') === '1';
  });
  const [benchmarkLabOpen, setBenchmarkLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('benchmark') === '1';
  });
  const [calibrations, setCalibrations] = useState<Record<string, ARCalibrationOverride>>({});
  const [hairCalibrations, setHairCalibrations] = useState<Record<string, HairAssetCalibrationProfile>>({
    'donald-trump': DEFAULT_TRUMP_HAIR_CALIBRATION,
  });
  const [naturalHairOverhang, setNaturalHairOverhang] = useState(0);
  const overhangUpdateRef = useRef(0);

  // Studio UI controls & Hybrid Mode Separation (LIVE COSPLAY vs AI COSPLAY)
  const [experienceMode, setExperienceMode] = useState<ExperienceMode>('live_cosplay');
  const [mirrored, setMirrored] = useState(true);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [dnaDrawerOpen, setDnaDrawerOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'reference' | 'all' | CharacterCategory>('reference');
  const [searchQuery, setSearchQuery] = useState('');

  // Recording & Capture state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<CapturedPhotoState | null>(null);

  // AI Enhance state (optional post-capture Gemini Nano Banana)
  const [aiLevel, setAiLevel] = useState<TransformationLevel>(2);
  const [enhancingAi, setEnhancingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Save Private & Publish modal state
  const [savingPrivate, setSavingPrivate] = useState(false);
  const [savedPrivateDone, setSavedPrivateDone] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [includeOriginal, setIncludeOriginal] = useState(false);
  const [arenaOptIn, setArenaOptIn] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Keep refs of live settings so rAF loop reads latest values with zero camera restart
  const renderParamsRef = useRef({
    mirrored,
    compareOriginal,
    noFilterMode,
    dna,
    activeArAssetIds,
    characterId: activePreset.id,
    qualityMode,
    calibration: calibrations[activePreset.id] || DEFAULT_AR_CALIBRATION,
    hairCalibration: hairCalibrations[activePreset.id],
  });
  renderParamsRef.current = {
    mirrored,
    compareOriginal,
    noFilterMode,
    dna,
    activeArAssetIds,
    characterId: activePreset.id,
    qualityMode,
    calibration: calibrations[activePreset.id] || DEFAULT_AR_CALIBRATION,
    hairCalibration: hairCalibrations[activePreset.id],
  };

  // Attach MediaStream to hidden <video> element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (camera.stream) {
      video.srcObject = camera.stream;
      video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [camera.stream]);

  // Production Native V2 WebGL2 FacialHairRenderer (opt-in behind feature flag, shares same camera & landmarker)
  const nativeV2Stats = useNativeV2CameraRenderer({
    onUnavailable: handleNativeUnavailable,
    active:
      rendererMode === 'native-v2' &&
      camera.status === 'active' &&
      !capturedPhoto &&
      !recordedVideoUrl,
    videoRef,
    canvasRef: nativeCanvasRef,
    hair3dCanvasRef: nativeHair3dCanvasRef,
    hair3dOverride: canUse3d ? hair3dOverride : 'off',
    landmarkerReady: studioWorker.fallback && landmarker.metrics.status === 'ready',
    segmentVideoFrame: hairSegmenter.segmentVideoFrame,
    hairQuality: qualityMode,
    workerClient: studioWorker.client,
    onWorkerFailure: studioWorker.fail,
    sourceSession: camera.stream,
    useMatrixPose: typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('pose') === 'matrix',
    useOneEuro: typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('smooth') === 'euro',
    detectVideoFrame: landmarker.detectVideoFrame,
    mirrored,
    noFilterMode,
    compareOriginal,
    characterId: activePreset.id,
    dna,
  });

  const trackingStatus = nativeWorkerEnabled && !studioWorker.fallback ? (studioWorker.loading ? 'loading' : studioWorker.client ? 'ready' : 'idle') : landmarker.metrics.status;
  const trackingFaceDetected = rendererMode === 'native-v2' ? nativeV2Stats.faceDetected : landmarker.metrics.faceDetected;
  const smartFilterPlan = useMemo(
    () =>
      resolveSmartFilterPlan({
        preset: activePreset,
        dna,
        experienceMode,
        capabilities: {
          ...DEFAULT_RUNTIME_CAPABILITIES,
          webgl2Available: rendererMode === 'native-v2' && nativeV2Stats.ready,
          classicWorkerActive: nativeV2Stats.workerActive && Boolean(studioWorker.client?.isReady()),
          hairSegmentationReady: rendererMode === 'native-v2' ? nativeV2Stats.hairRecolorActive : hairSegmenter.status.status === 'ready',
          authoredGlbHairLoaded: canUse3d && rendererMode === 'native-v2' && Boolean(nativeV2Stats.active3dHairId),
          naturalHairOverhang,
        },
      }),
    [activePreset, dna, experienceMode, rendererMode, canUse3d, nativeV2Stats.ready, nativeV2Stats.active3dHairId, nativeV2Stats.workerActive, nativeV2Stats.hairRecolorActive, studioWorker.client, hair3dOverride, hairSegmenter.status.status, naturalHairOverhang]
  );

  // Shared Canvas2D camera surface: dedicated Gojo hybrid or preserved legacy fallback.
  useEffect(() => {
    if (
      rendererMode !== 'legacy' ||
      camera.status !== 'active' ||
      capturedPhoto ||
      recordedVideoUrl
    ) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    let running = true;
    let lastTick = -Infinity;
    let lastInference = -Infinity;
    let lastPose: ReturnType<typeof landmarker.detectVideoFrame> = null;
    let previousCharacter = '';
    const budget = new LiveFrameBudget();
    const hybrid = isGojo ? new GojoHybridRenderer() : null;
    const stablePhotoPath = isGojo || photoVolume;
    const poseHold = new LivePoseHold<NonNullable<ReturnType<typeof landmarker.detectVideoFrame>>>();
    let lastVideoTime = -1;
    const inferCanvas = document.createElement('canvas');
    const inferCtx = inferCanvas.getContext('2d');
    let previousStatus = EMPTY_GOJO_STATUS;
    setGojoStatus(EMPTY_GOJO_STATUS);

    const tick = (nowMs: number) => {
      if (!running) return;
      if (nowMs - lastTick < LIVE_FRAME_INTERVAL_MS) { rafRef.current = requestAnimationFrame(tick); return; }
      lastTick = nowMs;
      const frameStart = performance.now();
      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        const size = boundedRenderSize(video.videoWidth, video.videoHeight, stablePhotoPath ? 640 : 720);
        const targetW = size.width;
        const targetH = size.height;
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const params = renderParamsRef.current;
          if (previousCharacter !== params.characterId) { previousCharacter = params.characterId; budget.reset(); poseHold.reset(); lastPose = null; lastInference = -Infinity; lastVideoTime = -1; }
          if (params.noFilterMode || landmarker.metrics.status !== 'ready') { lastPose = null; poseHold.reset(); lastInference = -Infinity; lastVideoTime = -1; }
          else if (video.currentTime !== lastVideoTime && nowMs - lastInference >= (budget.reduced(nowMs) ? 75 : 33)) {
            lastInference = nowMs;
            lastVideoTime = video.currentTime;
            if (inferCtx) {
              const input = boundedRenderSize(video.videoWidth, video.videoHeight, 480);
              if (inferCanvas.width !== input.width || inferCanvas.height !== input.height) { inferCanvas.width = input.width; inferCanvas.height = input.height; }
              inferCtx.drawImage(video, 0, 0, input.width, input.height);
              lastPose = landmarker.detectVideoFrame(video, nowMs, { includeRawLandmarks: isGojo, inferSource: inferCanvas });
            } else {
              lastPose = landmarker.detectVideoFrame(video, nowMs, { includeRawLandmarks: isGojo });
            }
            poseHold.observe(lastPose, nowMs);
          }
          const pose = params.noFilterMode ? null : poseHold.sample(nowMs);
          const liveQuality = budget.quality(params.qualityMode, nowMs);
          const needsMask = !photoVolume && (Boolean(hybrid && params.qualityMode === 'high' && params.dna.traits.hair_shape?.enabled) || params.characterId === 'donald-trump');
          const segmentation = !params.noFilterMode && pose && needsMask && hairSegmenter.status.status === 'ready' && liveQuality !== 'performance'
              ? hairSegmenter.segmentVideoFrame(video, nowMs, pose, liveQuality) : null;

          if (segmentation && nowMs - overhangUpdateRef.current > 1200) {
            overhangUpdateRef.current = nowMs;
            setNaturalHairOverhang(segmentation.naturalHairOverhang);
          }

          if (hybrid) {
            const next = hybrid.render(ctx, video, pose, params.dna, params.mirrored, params.compareOriginal, params.noFilterMode, segmentation, nowMs, budget.reduced(nowMs));
            if (Object.keys(next).some(k => next[k as keyof GojoRenderStatus] !== previousStatus[k as keyof GojoRenderStatus])) { previousStatus = next; setGojoStatus(next); }
          } else {
          const assets = params.noFilterMode
            ? []
            : getArAssetsForIds(photoVolume ? (params.characterId === 'karl-marx' ? ['hair-marx','beard-marx'] : ['hair-einstein','mustache-einstein']) : params.activeArAssetIds);

          renderArCompositeFrame({
            ctx,
            source: video,
            sourceWidth: video.videoWidth,
            sourceHeight: video.videoHeight,
            canvasWidth: canvas.width,
            canvasHeight: canvas.height,
            mirrored: params.mirrored,
            pose,
            assets,
            dna: params.dna,
            characterId: params.noFilterMode ? undefined : params.characterId,
            timeMs: nowMs,
            compareSplit: params.compareOriginal ? 0.5 : null,
            qualityMode: liveQuality,
            segmentation,
            calibration: params.calibration,
            hairCalibration: params.hairCalibration,
            photorealLive: photoVolume,
          });
          }
        }
      }
      budget.observe(performance.now() - frameStart, nowMs);

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      running = false;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    rendererMode,
    isGojo,
    photoVolume,
    camera.status,
    capturedPhoto,
    recordedVideoUrl,
    landmarker.metrics.status,
    landmarker.detectVideoFrame,
    hairSegmenter.status.status,
    hairSegmenter.segmentVideoFrame,
  ]);

  // Recording timer
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => {
        if (s >= 14) {
          stopVideoRecording();
          return 15;
        }
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Cleanup recorded video blob URL on unmount
  useEffect(() => {
    return () => {
      if (recordingCompositeRafRef.current) {
        cancelAnimationFrame(recordingCompositeRafRef.current);
        recordingCompositeRafRef.current = null;
      }
      if (recordedVideoUrl) URL.revokeObjectURL(recordedVideoUrl);
    };
  }, [recordedVideoUrl]);

  const handleSelectPreset = (charId: string) => {
    const preset = getCharacterById(charId);
    if (!preset) return;
    setSelectedCharId(preset.id);
    setDna(createDefaultDna(preset));
    setActiveArAssetIds(preset.arAssetIds);
    setNoFilterMode(false);
    preloadArAssets(preset.arAssetIds);
    if (preset.id === 'donald-trump' && nativeUnavailable) {
      preloadTrumpMultiLayerAssets();
    }
  };

  const executePhotoCapture = useCallback(() => {
    const video = videoRef.current;
    const activeCanvas = rendererMode === 'native-v2' ? nativeCanvasRef.current : canvasRef.current;
    if (!video || !activeCanvas || video.videoWidth === 0) return;

    // 1. Capture composited AR frame directly from active renderer canvas (compositing 3D GLB hair overlay when in Native V2)
    let filteredDataUrl = activeCanvas.toDataURL('image/jpeg', 0.92);
    const hair3dCanvas = rendererMode === 'native-v2' && canUse3d ? nativeHair3dCanvasRef.current : null;
    if (hair3dCanvas && hair3dCanvas.style.visibility !== 'hidden' && hair3dCanvas.width > 0 && hair3dCanvas.height > 0) {
      const comp = document.createElement('canvas');
      comp.width = activeCanvas.width;
      comp.height = activeCanvas.height;
      const compCtx = comp.getContext('2d');
      if (compCtx) {
        compCtx.drawImage(activeCanvas, 0, 0, comp.width, comp.height);
        compCtx.drawImage(hair3dCanvas, 0, 0, comp.width, comp.height);
        filteredDataUrl = comp.toDataURL('image/jpeg', 0.92);
      }
    }

    // 2. Capture clean original frame (matching mirror orientation) for Before/After & AI Enhance
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = activeCanvas.width;
    rawCanvas.height = activeCanvas.height;
    const rawCtx = rawCanvas.getContext('2d');
    let originalDataUrl = filteredDataUrl;
    if (rawCtx) {
      rawCtx.save();
      if (mirrored) {
        rawCtx.translate(rawCanvas.width, 0);
        rawCtx.scale(-1, 1);
      }
      rawCtx.drawImage(video, 0, 0, rawCanvas.width, rawCanvas.height);
      rawCtx.restore();
      originalDataUrl = rawCanvas.toDataURL('image/jpeg', 0.92);
    }

    setCapturedPhoto({
      originalDataUrl,
      filteredDataUrl,
      aiEnhancedDataUrl: null,
    });
    setAiError(null);
    setSavedPrivateDone(false);
  }, [mirrored, rendererMode, canUse3d]);

  const handleCaptureClick = () => {
    if (camera.status !== 'active') return;
    if (!timerEnabled) {
      executePhotoCapture();
      return;
    }
    setCountdown(3);
    let step = 3;
    const iv = window.setInterval(() => {
      step -= 1;
      if (step <= 0) {
        window.clearInterval(iv);
        setCountdown(null);
        executePhotoCapture();
      } else {
        setCountdown(step);
      }
    }, 1000);
  };

  const startVideoRecording = () => {
    const activeCanvas = rendererMode === 'native-v2' ? nativeCanvasRef.current : canvasRef.current;
    if (!activeCanvas || typeof MediaRecorder === 'undefined') {
      onNotify(
        lang === 'vi'
          ? 'Trình duyệt này không hỗ trợ quay video Canvas.'
          : 'This browser does not support Canvas video recording.'
      );
      return;
    }

    try {
      const hair3dCanvas = rendererMode === 'native-v2' && canUse3d ? nativeHair3dCanvasRef.current : null;
      let stream: MediaStream;
      if (hair3dCanvas && activeCanvas.width > 0 && activeCanvas.height > 0) {
        const compCanvas = document.createElement('canvas');
        compCanvas.width = activeCanvas.width;
        compCanvas.height = activeCanvas.height;
        const compCtx = compCanvas.getContext('2d');
        let lastComposite = -Infinity;
        const drawComposite = (now = performance.now()) => {
          if (compCtx && now - lastComposite >= LIVE_FRAME_INTERVAL_MS) {
            lastComposite = now;
            compCtx.clearRect(0, 0, compCanvas.width, compCanvas.height);
            compCtx.drawImage(activeCanvas, 0, 0, compCanvas.width, compCanvas.height);
            if (hair3dCanvas.style.visibility !== 'hidden' && hair3dCanvas.width > 0 && hair3dCanvas.height > 0) {
              compCtx.drawImage(hair3dCanvas, 0, 0, compCanvas.width, compCanvas.height);
            }
          }
          recordingCompositeRafRef.current = requestAnimationFrame(drawComposite);
        };
        drawComposite();
        stream = compCanvas.captureStream(30);
      } else {
        stream = activeCanvas.captureStream(30);
      }

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        if (recordingCompositeRafRef.current) {
          cancelAnimationFrame(recordingCompositeRafRef.current);
          recordingCompositeRafRef.current = null;
        }
        const blob = new Blob(recordedChunksRef.current, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedVideoUrl(url);
        setIsRecording(false);
      };

      recorderRef.current = recorder;
      recorder.start(200);
      setIsRecording(true);
    } catch {
      if (recordingCompositeRafRef.current) {
        cancelAnimationFrame(recordingCompositeRafRef.current);
        recordingCompositeRafRef.current = null;
      }
      onNotify(
        lang === 'vi' ? 'Không thể bắt đầu quay video lúc này.' : 'Could not start video recording.'
      );
    }
  };

  const stopVideoRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleAiEnhanceCapture = async () => {
    if (!currentUser && !localGuestGeneration) {
      onRequireSignIn();
      return;
    }
    if (!capturedPhoto || enhancingAi) return;

    setEnhancingAi(true);
    setAiError(null);

    try {
      const cleanOrig = await sanitizeDataUrlToJpeg(capturedPhoto.originalDataUrl, 1024, 0.88);
      const origBase64 = cleanOrig.split(',')[1] || '';

      const cleanAr = await sanitizeDataUrlToJpeg(capturedPhoto.filteredDataUrl, 768, 0.8);
      const arBase64 = !noFilterMode ? cleanAr.split(',')[1] || undefined : undefined;

      const result = await requestAiTransformation({
        provider:imageProvider,
        imageBase64: origBase64,
        mimeType: 'image/jpeg',
        characterId: activePreset.id,
        components: activePreset.defaultComponents,
        intensity: 'iconic',
        transformationLevel: aiLevel,
        dnaConfig: dna,
        arPreviewBase64: arBase64,
      }, localGuestGeneration);

      setCapturedPhoto((prev) =>
        prev
          ? {
              ...prev,
              aiEnhancedDataUrl: result.imageDataUrl,
              aiLevelUsed: aiLevel,
            }
          : null
      );
      if (result.quota) onQuotaChange(result.quota);
      onNotify(
        lang === 'vi'
          ? 'Đã nâng cấp ảnh Cosplay bằng '+result.modelUsed+'!'
          : 'Enhanced portrait with '+result.modelUsed+'!'
      );
    } catch (err) {
      if (err instanceof ApiTransformError) {
        const translated = err.errorCode.startsWith('PROVIDER_') ? err.message : t.errors[err.errorCode as keyof typeof t.errors] || err.message;
        setAiError(translated);
        if (err.quota) onQuotaChange(err.quota);
      } else {
        setAiError(t.errors.GENERATION_FAILED);
      }
    } finally {
      setEnhancingAi(false);
    }
  };

  const activeCaptureImageUrl = capturedPhoto?.aiEnhancedDataUrl || capturedPhoto?.filteredDataUrl || null;

  const handleSavePrivate = async () => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (!activeCaptureImageUrl || savingPrivate) return;

    setSavingPrivate(true);
    try {
      const cleanJpeg = await sanitizeDataUrlToJpeg(activeCaptureImageUrl, 1024, 0.86);
      const privateUrl = await uploadPrivateMedia(cleanJpeg);
      const gen = await savePrivateGenerationRecord({
        userId: currentUser.uid,
        characterId: activePreset.id,
        characterName: dna.customName || activePreset.name,
        components: activePreset.defaultComponents,
        intensity: 'iconic',
        imageUrl: privateUrl,
      });
      setSavedPrivateDone(true);
      onPrivateSaved(gen);
      onNotify(t.actions.savedPrivate);
    } catch {
      onNotify(lang === 'vi' ? 'Không thể lưu riêng tư lúc này.' : 'Unable to save privately.');
    } finally {
      setSavingPrivate(false);
    }
  };

  const handleConfirmPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !activeCaptureImageUrl || !capturedPhoto || !consentChecked || publishing) return;

    setPublishing(true);
    try {
      const cleanAfter = await sanitizeDataUrlToJpeg(activeCaptureImageUrl, 1024, 0.86);
      const publicAfterUrl = await uploadPublicMedia(cleanAfter);

      let publicOriginalUrl: string | undefined;
      if (includeOriginal) {
        const cleanOrig = await sanitizeDataUrlToJpeg(capturedPhoto.originalDataUrl, 1024, 0.86);
        publicOriginalUrl = await uploadPublicMedia(cleanOrig);
      }

      const isAi = Boolean(capturedPhoto.aiEnhancedDataUrl);
      const post = await publishTransformationPost({
        author: currentUser,
        characterId: activePreset.id,
        characterName: dna.customName || activePreset.name,
        postType: isAi ? 'ai_cosplay' : 'ar_photo',
        category: activePreset.category,
        transformationLevel: capturedPhoto.aiLevelUsed || 1,
        fandomId: activePreset.fandomId,
        presetId: initialCommunityPreset?.id,
        arenaOptIn,
        components: activePreset.defaultComponents,
        intensity: 'iconic',
        caption,
        imageUrl: publicAfterUrl,
        originalImageUrl: publicOriginalUrl,
        includeOriginal,
        isAiGenerated: isAi,
      });

      setPublishOpen(false);
      setCaption('');
      setConsentChecked(false);
      setArenaOptIn(false);
      onPostPublished(post);
    } catch {
      onNotify(lang === 'vi' ? 'Không thể đăng bài lúc này.' : 'Failed to publish post.');
    } finally {
      setPublishing(false);
    }
  };

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = CHARACTER_PRESETS.filter((p) => {
      if (categoryFilter === 'reference' && !isReferenceCharacterId(p.id)) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'reference' && p.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${p.name} ${p.shortTagVi} ${p.shortTagEn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (!q && (categoryFilter === 'all' || categoryFilter === 'reference')) {
      const idx = list.findIndex((p) => p.id === activePreset.id);
      if (idx > 0) {
        return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
      }
    }
    return list;
  }, [categoryFilter, searchQuery, activePreset.id]);

  const handleCopyStandaloneUrl = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
      onNotify(lang === 'vi' ? 'Đã sao chép liên kết xem trực tiếp!' : 'Copied standalone URL!');
    }
  };

  return (
    <section className="space-y-4" aria-labelledby="live-camera-heading">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1
            id="live-camera-heading"
            className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50"
          >
            {lang === 'vi' ? 'Live Camera Studio' : 'Live Camera Studio'}
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
            {lang === 'vi'
              ? 'Thử filter cosplay thời gian thực ngay trên trình duyệt — riêng tư cục bộ, không tốn lượt AI.'
              : 'Real-time local AR cosplay camera — processed on-device, zero AI quota used.'}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="flex items-center gap-1 whitespace-nowrap">
            <MicOff className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {lang === 'vi' ? 'Micro tắt' : 'Mic off'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            {lang === 'vi' ? '100% cục bộ' : 'Local only'}
          </span>
          <span aria-hidden="true">·</span>
          {canUse3d ? <div
            className="flex items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 p-0.5 shrink-0"
            role="group"
            aria-label="AR Renderer Engine"
            data-testid="studio-renderer-toggle"
          >
            <button
              type="button"
              data-testid="renderer-flag-legacy"
              onClick={() => setRendererMode('legacy')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                rendererMode === 'legacy'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Legacy 2.5D
            </button>
            <button
              type="button"
              data-testid="renderer-flag-native-v2"
              onClick={() => setRendererMode('native-v2')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                rendererMode === 'native-v2'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Native V2
            </button>
          </div> : <span data-testid="studio-live-strategy">{isGojo ? 'Anime Hybrid · Photoreal 2.5D' : photoVolume ? 'Photoreal hair & beard · 2.5D' : rendererMode === 'native-v2' ? 'Native V2 · Real Person' : 'Legacy fallback · WebGL unavailable'}</span>}
          {canUse3d && rendererMode === 'native-v2' && (
            <select
              aria-label="3D Hair Comparison Mode"
              data-testid="studio-hair3d-override"
              value={hair3dOverride}
              onChange={(e) => setHair3dOverride(e.target.value as StudioHair3DOverride)}
              className="px-2 py-0.5 rounded-lg border border-violet-300 dark:border-violet-700 bg-violet-50 dark:bg-violet-950/50 text-[11px] font-semibold text-violet-900 dark:text-violet-200 focus:outline-none whitespace-nowrap"
            >
              <option value="auto">3D Hair: Auto</option>
              <option value="makehuman-short02-cc0">3D: Short02 (CC0)</option>
              <option value="off">3D Hair: Off (V2 Base)</option>
            </select>
          )}
          <button
            type="button"
            onClick={() => setQualityLabOpen(true)}
            title="Developer AR Quality Lab"
            className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <FlaskConical className="w-3 h-3 text-violet-600 dark:text-violet-400 shrink-0" />
            AR Lab
          </button>
          <button
            type="button"
            onClick={() => setBenchmarkLabOpen(true)}
            title="Developer AR Technology Benchmark (Native WebGL vs Snap vs DeepAR)"
            data-testid="open-ar-benchmark-btn"
            className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <Gauge className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
            Benchmark
          </button>
        </div>
      </div>

      {/* Explicit Hybrid Experience Switcher: LIVE COSPLAY (Local Real-Time AR) vs AI COSPLAY (Post-Capture Still) */}
      <div
        data-testid="hybrid-mode-bar"
        data-active-mode={experienceMode}
        className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
      >
        <div
          className="inline-flex items-center rounded-lg bg-zinc-100 dark:bg-zinc-950 p-0.5 border border-zinc-200 dark:border-zinc-800"
          role="tablist"
          aria-label={lang === 'vi' ? 'Chế độ trải nghiệm Cosplay' : 'Cosplay experience mode'}
        >
          <button
            type="button"
            role="tab"
            aria-selected={experienceMode === 'live_cosplay'}
            data-testid="experience-mode-live"
            onClick={() => setExperienceMode('live_cosplay')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
              experienceMode === 'live_cosplay'
                ? 'bg-violet-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            LIVE COSPLAY
            <span className="text-[10px] font-normal opacity-85 hidden sm:inline">
              · {lang === 'vi' ? 'AR cục bộ' : 'Real-Time Local'}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={experienceMode === 'ai_cosplay'}
            data-testid="experience-mode-ai"
            onClick={() => setExperienceMode('ai_cosplay')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
              experienceMode === 'ai_cosplay'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI COSPLAY
            <span className="text-[10px] font-normal opacity-85 hidden sm:inline">
              · {lang === 'vi' ? 'Ảnh tĩnh thay tóc hoàn toàn' : 'Post-Capture Still'}
            </span>
          </button>
        </div>

        {/* Compact Smart Filter Engine Active Trait Readout (Zero silent paid AI calls) */}
        <div className="flex items-center gap-1.5 flex-wrap text-[11px]" data-testid="smart-filter-strip">
          {isGojo && experienceMode === 'live_cosplay' ? <>
            <span data-testid="gojo-hair-status">Anime hybrid hair: {!noFilterMode && gojoStatus.hair && camera.status === 'active' ? 'active' : 'unavailable'}</span>
            <span>Blindfold: {!noFilterMode && gojoStatus.blindfold && camera.status === 'active' ? 'active' : !gojoStatus.tracked || camera.status !== 'active' || noFilterMode ? 'unavailable' : 'off'}</span>
            <span>Six Eyes: {!noFilterMode && gojoStatus.sixEyes && camera.status === 'active' ? 'active' : !gojoStatus.irisReady || camera.status !== 'active' || noFilterMode ? 'unavailable' : 'off'}</span>
            <span>3D hair: disabled</span><span>Hair recolor: disabled</span>
          </> : photoVolume && experienceMode === 'live_cosplay' ? <>
            <span>Photoreal hair volume: {noFilterMode || !dna.traits.hair_shape?.enabled ? 'off' : 'enabled'}</span>
            <span>Photoreal facial hair: {noFilterMode || !(activePreset.id === 'karl-marx' ? dna.traits.beard?.enabled : dna.traits.mustache?.enabled) ? 'off' : 'enabled'}</span>
          </> : smartFilterPlan.resolvedTraits
            .filter((tr) => tr.activeInDna)
            .slice(0, 3)
            .map((tr) => {
              const nativeUnsupported = rendererMode === 'native-v2' && experienceMode === 'live_cosplay' &&
                ((tr.traitId === 'hair_style' && !nativeV2Stats.active3dHairId) || tr.traitId === 'eyewear_accessory' ||
                (tr.traitId === 'facial_hair' && nativeV2Stats.activePreset === 'none'));
              return (
              <span
                key={tr.traitId}
                title={nativeUnsupported ? 'Not implemented in Native V2 for this trait' : tr.reason}
                className={`px-2 py-0.5 rounded-md font-medium border ${
                  nativeUnsupported ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300' : tr.status === 'live_ready'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : tr.status === 'post_capture_ai_only'
                      ? 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300'
                      : tr.status === 'blocked_qa_or_asset'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                        : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {lang === 'vi' ? tr.labelVi : tr.label}: {nativeUnsupported ? (lang === 'vi' ? 'Chưa hỗ trợ trong V2' : 'Not supported in V2') : tr.selectedMode.replace(/_/g, ' ')}
              </span>
            );})}
          {!isGojo && !canUse3d && experienceMode === 'live_cosplay' && <>
            <span>3D hair: disabled</span>
            <span data-testid="live-hair-recolor-status">Hair recolor: {photoVolume ? 'disabled (fixed photo texture)' : noFilterMode || !dna.traits.hair_color?.enabled || qualityMode === 'performance' ? 'disabled' : rendererMode === 'native-v2' && nativeV2Stats.hairRecolorActive ? 'throttled' : 'unavailable'}</span>
          </>}
          {experienceMode === 'live_cosplay' && smartFilterPlan.aiRecommendedTraits.length > 0 && (
            <button
              type="button"
              data-testid="switch-to-ai-cosplay-cta"
              onClick={() => setExperienceMode('ai_cosplay')}
              className="px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors"
            >
              {lang === 'vi' ? 'Thay tóc hoàn toàn bằng AI →' : 'Full Hair via AI Cosplay →'}
            </button>
          )}
        </div>
      </div>

      {/* Main Responsive Workspace: Desktop 12-col (Camera 8 + Library 4), Mobile Camera-First */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Camera / Capture Viewport */}
        <div className="xl:col-span-8 space-y-3">
          {/* Hidden source video element */}
          <video ref={videoRef} playsInline muted className="hidden" />

          {/* Explicit Post-Capture AI COSPLAY Mode Card (Above-the-fold when AI COSPLAY selected, Shared Character DNA, Never Real-Time Video) */}
          {experienceMode === 'ai_cosplay' && !capturedPhoto && !recordedVideoUrl && (
            <div
              data-testid="ai-cosplay-mode-card"
              className="rounded-2xl border border-blue-500/40 bg-blue-50/75 dark:bg-blue-950/30 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    {lang === 'vi'
                      ? `AI COSPLAY (Ảnh tĩnh sau khi chụp) · ${dna.customName || activePreset.name}`
                      : `AI COSPLAY (Post-Capture Still Image) · ${dna.customName || activePreset.name}`}
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {lang === 'vi'
                      ? 'Không phải AR video thời gian thực. AI Cosplay chạy trên ảnh tĩnh sau khi bạn bấm chụp hoặc tải ảnh lên — xóa tóc thật gọn gàng, thay kiểu tóc, trang phục và ánh sáng mà vẫn giữ nguyên gương mặt và Character DNA hiện tại.'
                      : 'Not real-time video AR. AI Cosplay runs explicitly on a captured or uploaded still photo — cleanly replacing natural hair, costume, and studio lighting while preserving your exact face and active Character DNA.'}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-blue-600/15 text-blue-700 dark:text-blue-300 text-[10px] font-mono font-semibold shrink-0">
                  0 AUTO API CALLS
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-zinc-500 dark:text-zinc-400 font-semibold">
                  {lang === 'vi' ? 'Character DNA mang theo:' : 'Carried Character DNA:'}
                </span>
                {Object.entries(dna.traits)
                  .filter(([, entry]) => entry?.enabled && entry.value)
                  .slice(0, 5)
                  .map(([traitKey, entry]) => (
                    <span
                      key={traitKey}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-blue-200 dark:border-blue-800 text-zinc-800 dark:text-zinc-200"
                    >
                      {traitKey.replace(/_/g, ' ')}: {entry.value.slice(0, 28)}
                      {entry.value.length > 28 ? '…' : ''}
                    </span>
                  ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="ai-cosplay-capture-btn"
                  disabled={camera.status !== 'active'}
                  onClick={handleCaptureClick}
                  className="min-h-[38px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  {lang === 'vi' ? 'Chụp ảnh cho AI Cosplay' : 'Capture Still for AI Cosplay'}
                </button>
                <button
                  type="button"
                  data-testid="ai-cosplay-open-studio-btn"
                  onClick={onOpenAiStudio}
                  className="min-h-[38px] px-4 rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-zinc-900 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-800 dark:text-blue-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  {lang === 'vi' ? 'Tải ảnh trong AI Studio' : 'Upload Photo in AI Studio'}
                </button>
              </div>
            </div>
          )}

          {capturedPhoto ? (
            /* ================= POST-CAPTURE PHOTO REVIEW ================= */
            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {capturedPhoto.aiEnhancedDataUrl
                    ? lang === 'vi'
                      ? `Kết quả AI Cosplay (Cấp ${capturedPhoto.aiLevelUsed}) · ${activePreset.name}`
                      : `AI Cosplay Result (Level ${capturedPhoto.aiLevelUsed}) · ${activePreset.name}`
                    : `${lang === 'vi' ? 'Ảnh chụp Live AR' : 'Live AR Snapshot'} · ${
                        noFilterMode ? (lang === 'vi' ? 'Ảnh gốc' : 'Original') : activePreset.name
                      }`}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCapturedPhoto(null);
                    setAiError(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {lang === 'vi' ? 'Chụp lại' : 'Retake'}
                </button>
              </div>

              <BeforeAfterSlider
                beforeUrl={capturedPhoto.originalDataUrl}
                afterUrl={activeCaptureImageUrl || capturedPhoto.filteredDataUrl}
                beforeLabel={lang === 'vi' ? 'Ảnh gốc' : 'Original'}
                afterLabel={
                  capturedPhoto.aiEnhancedDataUrl
                    ? lang === 'vi'
                      ? 'AI Cosplay'
                      : 'AI Cosplay'
                    : 'Live AR'
                }
                alt={`${activePreset.name} capture`}
              />

              {/* Optional AI Enhance Bar */}
              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-zinc-950 dark:text-zinc-50">
                      {lang === 'vi'
                        ? 'Nâng cấp ảnh thực tế bằng AI (Tùy chọn)'
                        : 'Upgrade to Photorealistic AI Cosplay (Optional)'}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {lang === 'vi'
                        ? 'Giữ nguyên gương mặt thật của bạn, hòa trộn tóc/trang phục/ánh sáng chân thực.'
                        : 'Preserves your real facial identity while blending photorealistic hair, outfit & lighting.'}
                    </p>
                  </div>
                  {!currentUser && localGuestGeneration && <span className="text-[11px] text-amber-600">Local test · guest</span>}
                  {(currentUser || localGuestGeneration) && quota && (
                    <span className="text-[11px] font-mono-tabular font-semibold text-violet-700 dark:text-violet-300">
                      {t.studio.quotaLabel}: {quota.remaining}/{quota.limit}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 3] as TransformationLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setAiLevel(lvl)}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-colors ${
                        aiLevel === lvl
                          ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-900 dark:text-violet-100'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <div className="text-xs font-bold">
                        {lang === 'vi' ? `Cấp ${lvl}` : `Level ${lvl}`}
                      </div>
                      <div className="text-[10px] opacity-80 truncate">
                        {lvl === 1
                          ? lang === 'vi'
                            ? 'Tóc & Râu'
                            : 'Iconic Filter'
                          : lvl === 2
                          ? lang === 'vi'
                            ? 'Full Cosplay'
                            : 'Full Cosplay'
                          : lang === 'vi'
                          ? 'Điện ảnh'
                          : 'Cinematic'}
                      </div>
                    </button>
                  ))}
                </div>

                <ImageProviderPicker lang={lang} value={imageProvider} providers={imageProviders} onChange={onImageProviderChange} disabled={enhancingAi}/>
                {aiError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-2.5 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{aiError}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleAiEnhanceCapture}
                    disabled={enhancingAi}
                    className="flex-1 min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                  >
                    {enhancingAi ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        {t.studio.generating}
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        {lang === 'vi' ? 'Nâng cấp AI ngay' : 'AI Enhance Now'}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSendToAiStudio(capturedPhoto.originalDataUrl, activePreset.id, dna)
                    }
                    className="min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {lang === 'vi' ? 'Mở trong AI Studio' : 'Open in AI Studio'}
                  </button>
                </div>
              </div>

              {/* Action Row: Download, Save Private, Optional Publish */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    activeCaptureImageUrl &&
                    triggerImageDownload(activeCaptureImageUrl, `iconify-ar-${activePreset.id}-${Date.now()}.jpg`)
                  }
                  className="min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  {t.actions.download}
                </button>
                <button
                  type="button"
                  onClick={handleSavePrivate}
                  disabled={savingPrivate || savedPrivateDone}
                  className="min-h-[42px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-60 text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-1.5"
                >
                  <Lock className="w-4 h-4" />
                  {savedPrivateDone ? t.actions.savedPrivate : t.actions.savePrivate}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      onRequireSignIn();
                      return;
                    }
                    setPublishOpen(true);
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  {t.actions.publish}
                </button>
              </div>
            </div>
          ) : recordedVideoUrl ? (
            /* ================= RECORDED VIDEO REVIEW ================= */
            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {lang === 'vi' ? 'Video AR đã quay' : 'Recorded AR Clip'} · {activePreset.name}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(recordedVideoUrl);
                    setRecordedVideoUrl(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {lang === 'vi' ? 'Quay lại' : 'Retake'}
                </button>
              </div>
              <video
                src={recordedVideoUrl}
                controls
                playsInline
                className="w-full aspect-[4/3] rounded-2xl bg-black object-contain"
              />
              <a
                href={recordedVideoUrl}
                download={`iconify-ar-${activePreset.id}-${Date.now()}.webm`}
                className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                {lang === 'vi' ? 'Tải video (.webm)' : 'Download Video (.webm)'}
              </a>
            </div>
          ) : (
            /* ================= LIVE CAMERA STAGE (GOOGLE MEET + SNAPCHAT) ================= */
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden relative shadow-sm">
              <div className="relative aspect-[3/4] sm:aspect-[4/3] w-full bg-zinc-950 flex items-center justify-center overflow-hidden">
                {camera.status === 'active' ? (
                  <>
                    {rendererMode === 'native-v2' ? (
                      <div className="relative w-full h-full">
                        <canvas
                          key="native-v2-webgl-canvas"
                          ref={nativeCanvasRef}
                          data-testid="studio-native-v2-canvas"
                          className="w-full h-full object-cover block"
                          aria-label={
                            lang === 'vi'
                              ? 'Khung hình xem trước Native V2 WebGL2 AR'
                              : 'Live Native V2 WebGL2 AR preview'
                          }
                        />
                        {canUse3d && <canvas
                          key="native-v2-hair3d-canvas"
                          ref={nativeHair3dCanvasRef}
                          data-testid="studio-native-v2-hair3d-canvas"
                          className={`absolute inset-0 w-full h-full object-cover block pointer-events-none ${
                            compareOriginal ? '[clip-path:inset(0_0_0_50%)]' : ''
                          }`}
                          aria-hidden="true"
                        />}
                      </div>
                    ) : (
                      <canvas
                        key="legacy-2d-canvas"
                        ref={canvasRef}
                        data-testid="studio-legacy-canvas"
                        className="w-full h-full object-cover block"
                        aria-label={
                          lang === 'vi'
                            ? 'Khung hình xem trước Live Camera AR'
                            : 'Live AR camera preview'
                        }
                      />
                    )}

                    {/* Subtle top overlay: active preset name + quick Gojo Six Eyes toggle */}
                    <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 pointer-events-none">
                      <div className="flex items-center gap-2 pointer-events-auto">
                        <div
                          className={`px-3 py-1.5 rounded-xl text-white text-xs font-semibold flex items-center gap-2 ${
                            rendererMode === 'native-v2' ? 'bg-zinc-950/85 border border-violet-500/40' : 'bg-black/55 backdrop-blur-md'
                          }`}
                        >
                          <span>
                            {noFilterMode
                              ? lang === 'vi'
                                ? 'Ảnh gốc (Không filter)'
                                : 'Original (No filter)'
                              : dna.customName || activePreset.name}
                          </span>
                          {rendererMode === 'native-v2' && (
                            <span className="text-[10px] font-mono text-violet-300">
                              · V2 ({Math.round(nativeV2Stats.liveDiagnostics?.uniqueSubmissionFps ?? 0)} submit FPS
                              {nativeV2Stats.workerActive ? ' · Worker' : ' · Main'}
                              {studioWorker.reason ? <span title={studioWorker.reason}> · fallback</span> : null}
                              {nativeV2Stats.active3dHairId ? ' · 3D GLB' : ''}
                              {nativeV2Stats.hair3dFallbackReason && <span title={nativeV2Stats.hair3dFallbackReason}> · 3D disabled</span>}
                              {nativeV2Stats.totalFrameMedianMs !== null
                                ? ` · ${nativeV2Stats.totalFrameMedianMs}ms`
                                : ''}
                              )
                            </span>
                          )}
                          {!noFilterMode && activePreset.isFanMade && (
                            <span className="text-[10px] text-zinc-300 font-normal">
                              · Fan-made
                            </span>
                          )}
                        </div>
                        {!noFilterMode && isGojo && (
                          <GojoModeControls mode={resolveGojoMode(dna)} status={gojoStatus} lang={lang} onChange={mode => setDna(prev => withGojoMode(prev, mode))} />
                        )}
                      </div>

                      {!noFilterMode && trackingStatus === 'loading' && (
                        <div className="px-2.5 py-1 rounded-xl bg-black/55 backdrop-blur-md text-[11px] text-zinc-200 flex items-center gap-1.5">
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          {lang === 'vi' ? 'Đang tải theo dõi khuôn mặt...' : 'Loading face tracking...'}
                        </div>
                      )}

                      {isRecording && (
                        <div className="px-3 py-1 rounded-xl bg-rose-600 text-white text-xs font-mono-tabular font-bold flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                          REC 00:{String(recordingSeconds).padStart(2, '0')}
                        </div>
                      )}
                    </div>

                    {/* Split compare divider indicator */}
                    {compareOriginal && (
                      <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/90 pointer-events-none">
                        <span className="absolute top-12 right-2 px-2 py-0.5 rounded bg-black/65 text-[10px] text-white font-semibold whitespace-nowrap">
                          {lang === 'vi' ? 'Gốc' : 'Original'}
                        </span>
                        <span className="absolute top-12 left-2 px-2 py-0.5 rounded bg-violet-600/90 text-[10px] text-white font-semibold whitespace-nowrap">
                          AR
                        </span>
                      </div>
                    )}

                    {/* Countdown overlay */}
                    {countdown !== null && (
                      <div className="absolute inset-0 bg-black/30 flex items-center justify-center pointer-events-none">
                        <span className="text-7xl font-bold text-white drop-shadow-lg font-mono-tabular">
                          {countdown}
                        </span>
                      </div>
                    )}

                    {/* Helpful non-intrusive guidance when face is not in frame */}
                    {!noFilterMode &&
                      trackingStatus === 'ready' &&
                      !trackingFaceDetected && (
                        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-xl bg-black/60 backdrop-blur-md text-xs text-zinc-100 pointer-events-none whitespace-nowrap">
                          {lang === 'vi'
                            ? 'Đưa gương mặt vào khung hình đủ sáng để khớp filter'
                            : 'Center your face in good light to lock AR filter'}
                        </div>
                      )}

                    {/* Honest subtle notice when prominent natural hair overhangs AR overlay */}
                    {!noFilterMode &&
                      trackingFaceDetected &&
                      naturalHairOverhang > 0.3 && (
                        <div className="absolute bottom-3 left-3 right-3 sm:right-auto max-w-md px-3 py-1.5 rounded-xl bg-black/60 backdrop-blur-md text-[11px] text-zinc-200 pointer-events-none">
                          {lang === 'vi'
                            ? 'AR trực tiếp giữ nguyên tóc thật ở viền. Chụp ảnh rồi bấm AI Enhance để thay tóc hoàn toàn.'
                            : 'Live AR overlays over natural hair. Capture & use AI Enhance for full hair replacement.'}
                        </div>
                      )}
                  </>
                ) : (
                  /* ================= CLEAN CAMERA PERMISSION / OFF / ERROR STATES ================= */
                  <div className="p-6 sm:p-8 max-w-md mx-auto text-center space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800 text-violet-400 mx-auto flex items-center justify-center">
                      {camera.status === 'camera_off' ? (
                        <CameraOff className="w-7 h-7 text-zinc-400" />
                      ) : camera.status === 'requesting' ? (
                        <RefreshCw className="w-7 h-7 animate-spin" />
                      ) : (
                        <Camera className="w-7 h-7" />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <h2 className="text-base sm:text-lg font-bold text-white">
                        {camera.status === 'requesting'
                          ? lang === 'vi'
                            ? 'Đang kết nối camera...'
                            : 'Connecting to camera...'
                          : camera.status === 'camera_off'
                          ? lang === 'vi'
                            ? 'Camera đang tắt'
                            : 'Camera is off'
                          : camera.status === 'permission_denied'
                          ? lang === 'vi'
                            ? 'Quyền camera đang bị từ chối'
                            : 'Camera permission denied'
                          : camera.status === 'iframe_blocked'
                          ? lang === 'vi'
                            ? 'Khung xem trước nhúng đang chặn camera'
                            : 'Embedded frame blocked camera access'
                          : camera.status === 'no_camera'
                          ? lang === 'vi'
                            ? 'Không tìm thấy thiết bị camera'
                            : 'No camera device detected'
                          : camera.status === 'camera_in_use'
                          ? lang === 'vi'
                            ? 'Camera đang được ứng dụng khác sử dụng'
                            : 'Camera is currently in use'
                          : lang === 'vi'
                          ? 'Bật Live Camera AR'
                          : 'Start Live AR Camera'}
                      </h2>

                      <p className="text-xs text-zinc-400 leading-relaxed">
                        {camera.status === 'camera_off'
                          ? lang === 'vi'
                            ? 'Toàn bộ luồng camera đã được dừng hoàn toàn. Nhấn bên dưới để bật lại bất cứ lúc nào.'
                            : 'Camera tracks have been cleanly stopped. Turn back on anytime.'
                          : camera.status === 'permission_denied'
                          ? lang === 'vi'
                            ? 'Hãy cấp quyền Camera trong thanh địa chỉ trình duyệt rồi thử lại, hoặc dùng AI Studio tải ảnh từ thiết bị.'
                            : 'Allow camera permissions in your browser address bar and retry, or upload a photo in AI Studio.'
                          : camera.status === 'iframe_blocked'
                          ? lang === 'vi'
                            ? 'Mở liên kết trực tiếp trong tab mới để trình duyệt cho phép bật camera HTTPS.'
                            : 'Open the standalone HTTPS preview URL in a new tab to grant camera permission.'
                          : camera.status === 'no_camera'
                          ? lang === 'vi'
                            ? 'Thiết bị hiện không có webcam khả dụng. Bạn vẫn có thể chọn nhân vật và tạo ảnh trong AI Studio.'
                            : 'No webcam was found on this device. You can still upload a portrait in AI Studio.'
                          : lang === 'vi'
                          ? 'Thử trực tiếp hơn 25+ nhân vật Anime, Điện ảnh, Lịch sử & Đa vũ trụ ngay trên gương mặt bạn. Video xử lý cục bộ, micro tắt mặc định.'
                          : 'Try 25+ Anime, Cinema, Historical & Multiverse looks in real time. Video stays local and microphone is disabled.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => camera.startCamera()}
                        disabled={camera.status === 'requesting'}
                        className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2 transition-colors"
                      >
                        <Camera className="w-4 h-4" />
                        {camera.status === 'camera_off'
                          ? lang === 'vi'
                            ? 'Bật lại Camera'
                            : 'Turn Camera On'
                          : camera.status === 'idle'
                          ? lang === 'vi'
                            ? 'Bật Camera AR'
                            : 'Enable Live Camera'
                          : lang === 'vi'
                          ? 'Thử kết nối lại'
                          : 'Retry Camera'}
                      </button>

                      <button
                        type="button"
                        onClick={onOpenAiStudio}
                        className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Upload className="w-4 h-4" />
                        {lang === 'vi' ? 'Tải ảnh vào AI Studio' : 'Upload Photo in AI Studio'}
                      </button>
                    </div>

                    {(camera.status === 'iframe_blocked' || camera.status === 'permission_denied') && (
                      <div className="flex items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={handleCopyStandaloneUrl}
                          className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {lang === 'vi' ? 'Sao chép link HTTPS' : 'Copy HTTPS link'}
                        </button>
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {lang === 'vi' ? 'Mở tab riêng' : 'Open standalone'}
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Google Meet-inspired Clean Bottom Control Bar */}
              <div className="bg-zinc-900/95 border-t border-zinc-800 px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                {/* Left: Camera On/Off + Device Switch + Mirror */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      camera.status === 'active' ? camera.turnOffCamera() : camera.startCamera()
                    }
                    aria-label={camera.status === 'active' ? 'Turn off camera' : 'Turn on camera'}
                    className={`min-w-[42px] min-h-[42px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors ${
                      camera.status === 'active'
                        ? 'bg-zinc-800 hover:bg-zinc-700 text-white'
                        : 'bg-rose-600 hover:bg-rose-700 text-white'
                    }`}
                  >
                    {camera.status === 'active' ? (
                      <Camera className="w-4 h-4" />
                    ) : (
                      <CameraOff className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">
                      {camera.status === 'active'
                        ? lang === 'vi'
                          ? 'Tắt cam'
                          : 'Cam Off'
                        : lang === 'vi'
                        ? 'Bật cam'
                        : 'Cam On'}
                    </span>
                  </button>

                  {camera.devices.length > 1 ? (
                    <select
                      aria-label={lang === 'vi' ? 'Chọn camera' : 'Select camera'}
                      value={camera.activeDeviceId}
                      onChange={(e) => camera.switchDevice(e.target.value)}
                      className="max-w-[140px] min-h-[42px] px-2.5 rounded-xl bg-zinc-800 text-zinc-100 text-xs border border-zinc-700 focus:outline-none"
                    >
                      {camera.devices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => camera.flipFrontRear()}
                      disabled={camera.status !== 'active'}
                      aria-label={lang === 'vi' ? 'Đổi camera trước/sau' : 'Flip front/rear camera'}
                      className="min-w-[42px] min-h-[42px] rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 flex items-center justify-center transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setMirrored((m) => !m)}
                    aria-pressed={mirrored}
                    aria-label={lang === 'vi' ? 'Lật gương' : 'Mirror preview'}
                    className={`min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center transition-colors ${
                      mirrored
                        ? 'bg-violet-600/25 text-violet-300 border border-violet-500/40'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    <FlipHorizontal2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Center: Circular Shutter + Short Video Record */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCaptureClick}
                    disabled={camera.status !== 'active' || countdown !== null}
                    aria-label={lang === 'vi' ? 'Chụp ảnh AR' : 'Capture AR photo'}
                    className="w-12 h-12 rounded-full bg-white hover:bg-zinc-100 disabled:opacity-35 p-1 flex items-center justify-center transition-transform active:scale-95"
                  >
                    <span className="w-full h-full rounded-full border-2 border-zinc-900 bg-white block" />
                  </button>

                  <button
                    type="button"
                    onClick={() => (isRecording ? stopVideoRecording() : startVideoRecording())}
                    disabled={camera.status !== 'active'}
                    aria-label={isRecording ? 'Stop recording' : 'Record short AR video'}
                    className={`min-w-[42px] min-h-[42px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors disabled:opacity-35 ${
                      isRecording
                        ? 'bg-rose-600 text-white'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                    }`}
                  >
                    <Video className="w-4 h-4" />
                    <span className="hidden sm:inline">
                      {isRecording
                        ? lang === 'vi'
                          ? 'Dừng'
                          : 'Stop'
                        : lang === 'vi'
                        ? 'Quay'
                        : 'Rec'}
                    </span>
                  </button>
                </div>

                {/* Right: Timer, Compare Split, DNA Toggle */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTimerEnabled((v) => !v)}
                    aria-pressed={timerEnabled}
                    aria-label="3s countdown timer"
                    className={`min-w-[42px] min-h-[42px] px-2.5 rounded-xl flex items-center justify-center gap-1 text-xs font-semibold transition-colors ${
                      timerEnabled
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    <Timer className="w-4 h-4" />
                    <span>3s</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCompareOriginal((v) => !v)}
                    aria-pressed={compareOriginal}
                    aria-label={lang === 'vi' ? 'So sánh gốc & AR' : 'Compare Original vs AR'}
                    className={`min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center transition-colors ${
                      compareOriginal
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    <SplitSquareHorizontal className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDnaDrawerOpen((v) => !v)}
                    aria-pressed={dnaDrawerOpen}
                    className={`min-h-[42px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors ${
                      dnaDrawerOpen
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                    }`}
                  >
                    <Sliders className="w-4 h-4" />
                    <span className="hidden sm:inline">DNA</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Mobile Quick Horizontal Preset Carousel (always visible below camera on mobile/tablet) */}
          <div className="xl:hidden space-y-2">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setNoFilterMode(true)}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  noFilterMode
                    ? 'border-violet-600 bg-violet-600 text-white'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200'
                }`}
              >
                {lang === 'vi' ? 'Gốc' : 'None'}
              </button>
              {CHARACTER_PRESETS.map((preset) => {
                const active = !noFilterMode && preset.id === activePreset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/50 text-violet-900 dark:text-violet-100'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    <CharacterEmblem characterId={preset.id} size="sm" className="w-7 h-7" />
                    <span className="text-xs font-semibold">{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Character DNA 2.0 & Adaptive AR Quality Drawer */}
          {dnaDrawerOpen && (
            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200/80 dark:border-zinc-800">
                <div>
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {lang === 'vi' ? 'Chế độ chất lượng AR (Adaptive Quality)' : 'Adaptive AR Quality Mode'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {lang === 'vi'
                      ? 'High: 2.5D warp + cân bằng trắng + tách tóc. Performance: ưu tiên 60fps trên máy yếu.'
                      : 'High: 2.5D perspective warp + white-balance + hair segmentation. Performance: max FPS.'}
                  </div>
                </div>
                <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-950 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  {(['high', 'balanced', 'performance'] as ARQualityMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setQualityMode(m)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors ${
                        qualityMode === m
                          ? 'bg-violet-600 text-white'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <CharacterDnaPanel
                lang={lang}
                basePreset={activePreset}
                dna={dna}
                mode={experienceMode === 'ai_cosplay' ? 'ai_studio' : 'live_ar'}
                liveTraitDisabled={isGojo ? trait => !gojoTraitSupported(trait) || (trait === 'glasses' && !gojoStatus.tracked) || (trait === 'eye_color' && !gojoStatus.irisReady) : !canUse3d && (rendererMode === 'native-v2' || photoVolume) ? trait => !realPersonTraitSupported(activePreset.id, trait) : undefined}
                disableLiveFusion={!canUse3d}
                disableLiveTraitText={!canUse3d}
                onChange={(nextDna, addedAssets) => {
                  if (isGojo && experienceMode === 'live_cosplay') {
                    const mode = nextDna.traits.eye_color?.enabled && !dna.traits.eye_color?.enabled ? 'six_eyes' : nextDna.traits.glasses?.enabled && !dna.traits.glasses?.enabled ? 'blindfold' : resolveGojoMode(nextDna);
                    setDna(withGojoMode(nextDna, gojoModeDisabled(mode, gojoStatus) ? 'normal' : mode));
                  } else setDna(nextDna);
                  if (addedAssets && addedAssets.length > 0) {
                    setActiveArAssetIds((prev) => Array.from(new Set([...prev, ...addedAssets])));
                    preloadArAssets(addedAssets);
                  }
                }}
                onReset={() => setActiveArAssetIds(activePreset.arAssetIds)}
              />
            </div>
          )}
        </div>

        {/* Right Panel: Multiverse Live Filter Library (Desktop) */}
        <aside className="xl:col-span-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {lang === 'vi' ? 'Thư viện Filter AR' : 'Live AR Multiverse'}
            </h2>
            <button
              type="button"
              onClick={() => setNoFilterMode((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                noFilterMode
                  ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              {noFilterMode
                ? lang === 'vi'
                  ? 'Đang tắt filter'
                  : 'Filter Off'
                : lang === 'vi'
                ? 'Xem mặt gốc'
                : 'No Filter'}
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'vi' ? 'Tìm Gojo, Luffy, Einstein, Samurai...' : 'Search Gojo, Luffy, Einstein...'}
              className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          {/* Category Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="filter-live-candidates"
              onClick={() => setCategoryFilter('reference')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                categoryFilter === 'reference'
                  ? 'bg-violet-600 text-white'
                  : 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300'
              }`}
            >
              {lang === 'vi'
                ? `${REFERENCE_CHARACTER_IDS.length} Ứng viên Live`
                : `${REFERENCE_CHARACTER_IDS.length} Live Candidates`}
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                categoryFilter === 'all'
                  ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
              }`}
            >
              {t.explore.allCategories}
            </button>
            {CHARACTER_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  categoryFilter === cat.id
                    ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {lang === 'vi' ? cat.labelVi : cat.labelEn}
              </button>
            ))}
          </div>

          {/* Preset List */}
          <div className="space-y-1.5 max-h-[440px] overflow-y-auto pr-1">
            {filteredPresets.map((preset) => {
              const active = !noFilterMode && preset.id === activePreset.id;
              const isRef = isReferenceCharacterId(preset.id);
              const isFailedQa = preset.qaStatus === 'FAILED_HUMAN_VISUAL_QA';
              const isPendingQa = preset.qaStatus === 'PENDING_HUMAN_QA' || (isRef && preset.qaStatus !== 'VERIFIED_STUDIO');
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  aria-pressed={active}
                  className={`w-full p-2.5 rounded-xl border flex items-center gap-2.5 text-left transition-colors ${
                    active
                      ? 'border-violet-600 dark:border-violet-400 bg-violet-50/75 dark:bg-violet-950/35'
                      : 'border-zinc-200/80 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <CharacterEmblem characterId={preset.id} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-zinc-950 dark:text-zinc-50 truncate flex items-center gap-1.5">
                      <span className="truncate">{preset.name}</span>
                      {isFailedQa ? (
                        <span
                          data-testid={`qa-failed-badge-${preset.id}`}
                          className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[9px] font-semibold shrink-0"
                        >
                          {lang === 'vi' ? 'Đang phục hồi QA' : 'QA Failed'}
                        </span>
                      ) : isPendingQa ? (
                        <span
                          data-testid={`qa-pending-badge-${preset.id}`}
                          className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-semibold shrink-0"
                        >
                          {lang === 'vi' ? 'Chờ QA' : 'Pending QA'}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 text-[9px] font-medium shrink-0">
                          {lang === 'vi' ? 'Thử nghiệm' : 'Experimental'}
                        </span>
                      )}
                      {active && <Check className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {lang === 'vi' ? preset.shortTagVi : preset.shortTagEn}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Developer-only AR Quality Lab Modal */}
      {qualityLabOpen && (
        <Suspense fallback={null}>
          <ArQualityLabModal
            open={qualityLabOpen}
            lang={lang}
            initialCharacterId={activePreset.id}
            qualityMode={qualityMode}
            onQualityModeChange={setQualityMode}
            calibrations={calibrations}
            onUpdateCalibration={(cid, next) =>
              setCalibrations((prev) => ({ ...prev, [cid]: next }))
            }
            onResetCalibration={(cid) =>
              setCalibrations((prev) => {
                const copy = { ...prev };
                delete copy[cid];
                return copy;
              })
            }
            hairCalibrations={hairCalibrations}
            onUpdateHairCalibration={(cid, next) =>
              setHairCalibrations((prev) => ({ ...prev, [cid]: next }))
            }
            onResetHairCalibration={(cid) =>
              setHairCalibrations((prev) => ({
                ...prev,
                [cid]: DEFAULT_TRUMP_HAIR_CALIBRATION,
              }))
            }
            liveVideoRef={videoRef}
            liveCameraActive={camera.status === 'active'}
            onClose={() => setQualityLabOpen(false)}
          />
        </Suspense>
      )}

      {/* Developer-only AR Technology Benchmark Laboratory Modal */}
      {benchmarkLabOpen && (
        <Suspense fallback={null}>
          <ArBenchmarkLabModal
            open={benchmarkLabOpen}
            lang={lang}
            liveVideoRef={videoRef}
            liveStream={camera.stream}
            liveCameraActive={camera.status === 'active'}
            onClose={() => setBenchmarkLabOpen(false)}
          />
        </Suspense>
      )}

      {/* Explicit Publish Confirmation Modal */}
      {publishOpen && activeCaptureImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-zinc-950 dark:text-zinc-50">
                {t.studio.publishModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPublish} className="space-y-4">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <img
                  src={activeCaptureImageUrl}
                  alt={activePreset.name}
                  className="w-16 h-20 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    {dna.customName || activePreset.name}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {capturedPhoto?.aiEnhancedDataUrl ? 'AI Cosplay' : 'Live AR Camera'}
                  </div>
                </div>
              </div>

              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder={t.studio.captionPlaceholder}
                className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100"
              />

              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeOriginal}
                  onChange={(e) => setIncludeOriginal(e.target.checked)}
                  className="mt-0.5 accent-violet-600"
                />
                <span className="text-zinc-700 dark:text-zinc-300">
                  {t.studio.includeOriginalLabel}
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={arenaOptIn}
                  onChange={(e) => setArenaOptIn(e.target.checked)}
                  className="mt-0.5 accent-violet-600"
                />
                <span className="text-zinc-700 dark:text-zinc-300">
                  {lang === 'vi'
                    ? 'Cho phép bài đăng này tham gia Đấu trường Cosplay (Cosplay Arena)'
                    : 'Allow this post to enter Cosplay Arena blind-voting battles'}
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/25 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  required
                  className="mt-0.5 accent-violet-600"
                />
                <span className="text-zinc-800 dark:text-zinc-200">{t.studio.consentCheckbox}</span>
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={!consentChecked || publishing}
                  className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-45 text-white text-sm font-bold"
                >
                  {publishing ? t.studio.publishing : t.studio.confirmPublish}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
