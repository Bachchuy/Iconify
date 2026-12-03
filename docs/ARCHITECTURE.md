# Architecture specification — Hybrid Character Transformation Engine

Status: proposed target architecture; existing modules remain until migrated.

## 1. Current implementation map

| Responsibility | Current location |
|---|---|
| Studio / camera lifecycle | src/features/camera/LiveCameraStudio.tsx, useCamera.ts |
| Legacy compositor | src/features/ar-rendering/canvasRenderer.ts |
| Face tracking | src/features/face-tracking/useFaceLandmarker.ts |
| Worker/scheduler | public/mediapipe-face-worker.js; src/features/ar-benchmark/FaceLandmarkerWorkerClient.ts, trackingScheduler.ts |
| Native integration | src/features/ar-benchmark/useNativeV2CameraRenderer.ts |
| Facial hair | src/features/ar-benchmark/FacialHairRenderer.ts |
| 3D hair | src/features/hair-engine/authored3dHairRenderer.ts |
| Capability resolver | src/features/smart-filter/smartFilterEngine.ts |
| DNA and character registry | src/features/character-dna/, character-library/registry.ts |
| Labs | ArBenchmarkLabModal.tsx, BeyondWigsResearchPanel.tsx, HairEngineLabPanel.tsx |
| AI and backend | src/features/ai-generation/, src/lib/apiClient.ts, server.ts |
| Social/auth | src/lib/firestoreService.ts, firebase.ts, firestore.rules |

## 2. Target dependency graph

    CameraSession -> FrameScheduler -> PerceptionEngine -> FrameSnapshot
                                               |
    CharacterDNA + measured RuntimeCapabilities -> TraitPlanResolver
                                               |
    FrameSnapshot + TraitPlan -> RenderGraph -> Compositor -> Preview/Capture
                                               |
    Telemetry + EvidenceStore -> Developer Labs

    User-approved still capture -> GenerativeEngine -> existing authenticated backend

Runtime must not import React UI, labs or social code. Labs consume public telemetry interfaces; never alter production truth. Character data must not import concrete renderer classes. UI dispatches session commands and reads low-rate snapshots. Existing paths may stay in place; introduce adapters first, then move modules only where dependencies require.

## 3. Proposed shared contracts (TypeScript)

These are target contracts, not declarations that already exist; reuse compatible existing types.

```ts
type Availability = 'unknown' | 'initializing' | 'ready' | 'failed' | 'unsupported';
type Backend = 'native-webgl2' | 'legacy-canvas' | 'none';
type HardwareClass = 'hardware-verified' | 'software' | 'unknown';
interface FrameStamp {
  sessionId: string;
  frameId: number;
  mediaTimeMs: number;
  capturedAtMs: number; // performance.now() time domain
  width: number;
  height: number;
}
interface FacePose {
  stamp: FrameStamp;
  confidence: number;
  landmarks: Float32Array;
  rotationQuaternion: readonly [number, number, number, number];
  translation: readonly [number, number, number];
  tracked: boolean;
}
interface MaskSnapshot {
  stamp: FrameStamp;
  width: number; height: number;
  confidence: Float32Array;
}
interface RuntimeCapabilities {
  sessionId: string;
  backend: Backend;
  gpuClass: HardwareClass;
  webgl2: Availability;
  worker: Availability;
  segmentation: Availability;
  loadedAssetIds: readonly string[];
  lastErrorCode?: string;
}
interface EffectPlan {
  traitId: string;
  rendererId: string | null;
  status: 'ready' | 'conditional' | 'blocked' | 'inactive';
  reasonCode: string;
  assetId?: string;
}
interface FrameTelemetry {
  stamp: FrameStamp;
  trackingAgeMs: number | null;
  cpuSubmitMs: number | null;
  gpuExecutionMs: number | null;
  processingMs: number | null;
  presentationIntervalMs: number | null;
  droppedOrSkipped: boolean;
}
interface ArRenderer {
  init(): Promise<void>;
  setPlan(plan: readonly EffectPlan[]): Promise<void>;
  render(snapshot: FrameSnapshot): void;
  dispose(): void;
}
```

FrameSnapshot contains source handle, FrameStamp, most recent compatible pose/mask, lighting estimate, transform and plan version. Ownership of source handles and transferred objects MUST be documented and closed after use. GPU and presentation timing may arrive asynchronously; correlate by frame ID and represent missing samples as null, not zero.

## 4. Runtime lifecycle and scheduler

Session ID changes on source restart; effect switch increments plan generation only. Abort async init/load on session exit or stale generation. One stream, one authoritative tracking result source and one render scheduler per session. Preview and capture use the same compositor semantics. Legacy and Native adapters may coexist but must not both infer on every frame unless explicit compare/debug mode; document comparison cost.

Use rVFC where available, fallback to rAF with video timestamp deduplication. Worker latest-frame-only: at most one in-flight + one replaceable pending frame; dispose replaced transferable. Do not queue stale frames. Tag all results with session/frame/time, reject late or out-of-order results. Separate face tracking, segmentation and lighting cadence. Never force React re-render per frame.

Initial Balanced targets: camera/render 30 Hz, face tracking 25 Hz, segmentation 10 Hz, lighting 5 Hz, overhang assessment 2 Hz; dynamically tune after hardware evidence. Smooth pose using confidence-aware interpolation; normalize quaternions, reset on reacquisition and long gaps. Do not extrapolate beyond bounded horizon. Initial stale-pose cutoff 150 ms and mask cutoff 300 ms; tune based on visual QA.

## 5. Coordinate and compositing contract

Declare canonical camera coordinates: unmirrored video pixels, origin top-left. Geometry uses explicitly documented 3D axes and camera projection. Mirroring and crop are output transforms applied once. Track source size, display size, object-fit crop and device pixel ratio. Match preview, exported photo and recording. Test left/right yaw, aspect ratio and mirroring. Protect lip/mouth interior and face identity regions using masks.

RenderGraph stage order: video base → optional approved removal/recolor → facial surface → 3D hair with depth occlusion → accessories → final composite. Exact order may be adjusted per trait and tested for depth/overlap. Depth-only cranium is a virtual depth proxy, never a mechanism for removing real camera pixels.

## 6. Adaptive quality

Start Balanced if device supports it; otherwise Performance. Use rolling 2-second telemetry windows, initially downshift after three over-budget windows and upshift after five stable windows, 10-second cooldown. Prioritize responsiveness: reduce segmentation rate, resolution, then asset LOD, then disable expensive optional traits with visible reason. Never change capture source unnecessarily. Thresholds are proposed defaults.

## 7. Boundaries

React UI and existing backend remain. Lazy load labs/providers; remote AI separate from live AR. On context loss, stop submissions and attempt bounded recovery then Legacy/none fallback. Dispose WebGL resources, workers, timers, ImageBitmaps, streams, object URLs and GPU queries; make dispose idempotent. No secret in browser bundles, no raw frames in logs; preserve existing server auth and Firestore rules.
