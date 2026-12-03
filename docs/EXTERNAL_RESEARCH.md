# ICONIFY — External engineering research and applied lessons

Date: 2026-12-03 | Status: research recommendations, not implemented
Baseline: P0 foundation/evidence hardening (a366171). Scope: existing Iconify WebAR architecture. Sources are upstream docs, public source and community reports; reports are not proof of local performance. No external code copied, packages installed, model downloaded or paid API invoked.

## 1. Reference register

| ID | Source | Evidence and use |
|---|---|---|
| S01 | [MediaPipe official face worker](https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/src/workers/face-landmarker.worker.ts) | Source initializes task in worker, consumes bitmap/timestamp, closes bitmap on result/error; reference for ownership |
| S02 | [MediaPipe issue 5527](https://github.com/google-ai-edge/mediapipe/issues/5527) | Historical importScripts/module-worker conflict; reproduce on pinned version, not universal claim |
| S03 | [Stack Overflow worker question](https://stackoverflow.com/questions/76222648/how-to-use-a-web-worker-with-mediapipe-vision) | DOM video not transferable; bitmap transfer alternative; old ModuleFactory workaround is fragile |
| S04 | [XRBlocks releases](https://github.com/google/xrblocks/releases), [performance issue 373](https://github.com/google/xrblocks/issues/373) | Off-main-thread face inference and subsequent profiling; PR 366 not directly retrieved |
| S05 | [MDN rVFC](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback), [ImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/ImageBitmap) | Frame cadence metadata and ownership |
| S06 | [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker), [options](https://developers.google.com/edge/api/mediapipe/js/tasks-vision.facelandmarkeroptions) | Canonical-to-detected 4x4 transform |
| S07 | [MindAR](https://github.com/hiukim/mind-ar-js), [face anchors guide](https://github.com/hiukim/mind-ar-js-doc/blob/master/docs/face-tracking-quick-start/webpage.md), [Jeeliz](https://github.com/jeeliz/jeelizFaceFilter) | Data-driven face anchors, alternative reference demos, no tracker replacement planned |
| S08 | [One Euro filter](https://github.com/casiez/OneEuroFilter), [MindAR releases](https://github.com/hiukim/mind-ar-js/releases) | Speed-adaptive smoothing; compare jitter and lag |
| S09 | [Three.js Material](https://github.com/mrdoob/three.js/blob/dev/docs/pages/Material.html), [transparency manual](https://github.com/mrdoob/three.js/blob/dev/manual/pages/transparency.html) | Material/depth semantics; check installed version |
| S10 | [Three.js forum hair cards](https://discourse.threejs.org/t/hair-cards-look-off-but-look-fine-in-blender-why/87278) (2025-10) | Author identified depth-write problem; alpha hash helped but noisy |
| S11 | [Stack Overflow hair blending](https://stackoverflow.com/questions/35844526/blending-artifacts-when-rendering-polygon-hair-with-three-js) (2016) | Two-sided separate rendering helped one asset; not universal |
| S12 | [MediaPipe Image Segmenter](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter), [official segmenter worker](https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/src/workers/image-segmenter.worker.ts) | Float confidence masks, multiple model options, mask ownership |
| S13 | [MediaPipe issue 6352](https://github.com/google-ai-edge/mediapipe/issues/6352) | Report of long-session GPU handle growth; not confirmed in Iconify |
| S14 | [MDN disjoint timer queries](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query) | Async GPU timing, discard disjoint results |
| S15 | [MI-GAN official repository](https://github.com/Picsart-AI-Research/MI-GAN) | ONNX pipeline, real binary mask convention, preprocessing/postprocessing costs; separate code/weights licenses |
| S16 | [Inpaint-Web](https://github.com/lxfater/inpaint-web) | Browser inpainting feasibility only; do not reuse GPL code in current clean-room strategy |
| S17 | [ORT WebGPU](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html), [performance diagnosis](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html) | Provider profiling, GPU-resident data where useful; validate actual provider |
| S18 | [ProPainter](https://github.com/sczhou/ProPainter), [license](https://github.com/sczhou/ProPainter/blob/main/LICENSE) | Temporal propagation ideas; memory intensive; noncommercial license, no production dependency |

## 2. P0/P1 — Worker integration and frame ownership

Current: Studio calls useFaceLandmarker and synchronous detectVideoFrame in useNativeV2CameraRenderer; classic worker client exists in ar-benchmark. Do not introduce a parallel tracker or new framework. Adapt the existing client into a session-scoped provider. Use the exact installed MediaPipe/WASM loader version, same-origin static assets and explicit init handshake. A historical ModuleFactory workaround is not a default fix; isolate loader errors and compare official sample with pinned runtime. Feature-test Worker/OffscreenCanvas/GPU support; preserve main-thread CPU/GPU fallback.

Input: frameId, sessionId, generation, media timestamp, capture timestamp, transferable bitmap, dimensions. At most one in-flight + one replaceable pending; cap asynchronous bitmap creation too. Worker owns transferred bitmap, closes it in finally; producer closes obsolete untransferred bitmaps. Return packed landmarks and matrix with explicit convention; transfer buffer only if ownership is surrendered. Reject wrong generation/session and out-of-order results; handle no-face, timeout, init error and disposal. Avoid duplicate main-thread inference during Worker operation. Separate camera/worker/render frequency, do not equate rAF count to new source frames. rVFC presentedFrames refers to source video compositor, not final AR canvas; use an explicit final-composite presentation proxy, deduplicate output IDs and label limitations. Measure capture-to-inference result age, bitmap creation/copy cost, CPU submit, frame intervals, source/output counts, main thread long tasks. Test rapid switches, background tab, permission denial, no face, camera change and unmount. Benchmark CPU and GPU delegates independently because render and inference compete for integrated GPU.

## 3. P1/P3 — Pose, projection and fitting

Current native 3D hook estimates Euler angles from temple/nose landmarks although useFaceLandmarker and native provider already retrieve transformation matrix. A/B matrix-driven canonical anchor transform vs existing heuristic. Explicit coordinate convention: source unmirrored, documented canonical axes/units, matrix memory layout and handedness, camera projection/crop. Transform once and mirror only at output. Never assume matrix gives actual back-of-head scan. Estimate skull depth/shape with calibrated bounded rig, support manual profile calibration. Use speed-adaptive smoothing (One Euro on translation/scale; quaternion-aware rotation), reset on tracking loss; compare raw, existing EMA/prediction and candidate for jitter AND lag. Use landmark anchors for accessories, estimated crown/hairline for hair. Check yaw both sides, pitch, roll, mirror, aspect and FOV. Record per-anchor error relative to reference face width, not only a frontal screenshot. Reject stale pose rather than render floating overlay.

## 4. P2/P3 — Hair and facial surface material

Use neutral Short02 and Gojo as controlled material comparison, same asset/camera/light. Inspect actual glTF alpha mode/cutoff, UV orientation (do not globally flip imported GLB textures), normal map convention, base color sRGB vs linear data maps, roughness, metalness, exposure and environment. Test MASK cutout baseline with depth test/write, compare blend and alpha hash on hair cards, optional two-pass rendering only if actual improvement offsets extra draw calls. Alpha hash may introduce temporal grain; do not promise it fixes all assets. Depth proxy hides virtual geometry, cannot erase camera pixels. Compare 3/4/side and moving camera composite, not just isolated bust. Record GPU cost, edge artifact, silhouette, clipping, skin spill, jitter, user approval. Keep facial hair UV protection plus screen-space speech/smile/occlusion tests; use image-derived textures only with documented rights. Calibrate strand density, lighting and color, not geometry alone.

## 5. P1/P4 — Segmentation and resource management

Compare dedicated hair model against existing multiclass model on same consented fixtures; choose multiclass for protected skin/background if measured cost acceptable. Float confidence masks enable feathered transitions; model confidence is not a precise alpha matte. Preserve skin/eyes/lips; use edge-aware upsampling, bounded temporal smoothing and motion compensation, reject stale masks. Only process when active trait requires it. Transfer/close copied masks and bitmaps per API ownership; release WebGL materials, geometries, textures, queries, media tracks and URLs. Issue 6352 motivates 5-minute and extended 15–30 minute memory/GL-handle soak tests; do not assume bug reproduced. If GPU leaks or contention appear, evaluate CPU delegate and cadence before changing model. Record memory trends not just single heap snapshot.

## 6. P0/P1 — Honest profiling

Use B0 scene-only, B1 deterministic replay, B2 physical webcam as defined in BENCHMARK_PROTOCOL.md. Source video rVFC is not output FPS. Use unique frame IDs, label callback/presentation proxy, do not call CPU submit GPU execution, do not include forced readPixels in production loop. Query availability and GPU_DISJOINT_EXT; invalidate affected pending timings, bound pending query ring and dispose on context loss. Report p50/p95/p99, count, drops, tracking age, capture overhead and main-thread stalls; compare same hardware/resolution/assets/profile. GPU renderer string alone cannot verify hardware. B2 collector and human QA remain pending; current validator unit tests are synthetic decision-logic tests.

## 7. P4 — Important correction: MI-GAN mask semantics

Upstream MI-GAN ONNX pipeline uses uint8 RGB and binary grayscale mask: 255 = known pixels, 0 = hole. Its README describes internal crop/resize/blend and arbitrary image resolution for the exported pipeline. Inspect actual ONNX input metadata for the selected artifact; do not assume fixed dimensions or input ordering. Current Iconify miganOnnxBenchmark.ts:173 fills mask with 255 and uses zero-valued image, so even if external ORT is loaded it is not a meaningful removal experiment and may exercise a no-hole path. Replace ONLY in P4 approved research with actual nonempty ROI mask and consented fixture. Verify known region unchanged, output shape and visible removal; repeat with correct mask polarity, partial/empty/full edge cases. Upstream model latency numbers exclude full ONNX pipeline overhead. Measure session creation, preprocessing, inference, transfer/readback, postprocessing and compositing separately; record actual EP and compare WASM/WebGPU. Avoid double crop if model pipeline already crops. No automatic model acquisition or paid call. Use frame-specific segmentation, protect face, split background vs uncertain anatomy, cache/reproject with confidence and scene-change invalidation. MI-GAN is still-image inpainting, not video temporal guarantee. ProPainter is useful conceptual reference but has noncommercial license and substantial memory requirements; do not embed it. Inpaint-Web demonstrates browser execution, not live 30 FPS or accurate reconstruction of hidden scalp.

## 8. Execution backlog and evidence

| ID | Priority | Deliverable | Evidence / stop |
|---|---|---|---|
| ER-01 | P0/P1 | B2 real source/composite measurement collector; scope/QA records | Replay test rejects duplicate frames; physical 3 repeats + 5-min soak pending actual device |
| ER-02 | P1 | Existing classic worker in Studio, bounded mailbox and fallback | no simultaneous default trackers, stale results dropped, all transfers disposed; A/B latency |
| ER-03 | P1 | canonical matrix pose adapter, coordinate tests | mirror/crop/axis fixtures and visual calibration |
| ER-04 | P1 | temporal stability experiment | same recorded motion, jitter vs latency curve; choose only measured win |
| ER-05 | P2/P3 | material test matrix for Short02 and Gojo; beard UV audit | multi-angle frame sequence, draw cost, visual review; no premature PASS |
| ER-06 | P1/P4 | segmentation model/cadence comparison and resource soak | edge leakage and CPU/GPU costs, known limitations |
| ER-07 | P4 | true MI-GAN ROI test, corrected mask polarity | actual weights/version/hash/license and valid inference on nonempty ROI; no release dependency |
| ER-08 | P4 | temporal reprojection feasibility | recorded video before live; reject flicker, ghosting, identity degradation |

Proposed order: ER-01 and ER-02 first, ER-03/04 next, ER-05/06 after stable runtime, ER-07/08 optional R&D. Do not rewrite engine, replace MediaPipe blindly, clone GPL code, import heavy models automatically, or treat forum fixes as guaranteed. For any reused source pin revision and review code, model, texture and character IP rights independently; cite provenance. These are recommendations, not measured results. No physical webcam, hardware benchmark, new dependency or production change performed during research.
