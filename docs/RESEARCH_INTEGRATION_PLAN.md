# ICONIFY — Research-to-implementation plan

2026-12-03 | Approved direction: reuse applicable algorithms and permissively licensed code; integrate incrementally, with evidence. Baseline a366171. Read EXTERNAL_RESEARCH.md first.

## Source adoption

- MediaPipe samples web (Apache-2.0): https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/LICENSE and src/workers/face-landmarker.worker.ts. Adopt bitmap ownership, worker isolation, async response patterns. Keep existing classic worker protocol because pinned runtime compatibility matters.
- XRBlocks (Apache-2.0): https://github.com/google/xrblocks/blob/main/LICENSE. Learn runtime separation, not install entire XR SDK.
- MindAR (MIT): https://github.com/hiukim/mind-ar-js/blob/master/LICENSE. Learn canonical anchors and adaptive filtering. No duplicate ML framework.
- One Euro filter: Casiez, Roussel, Vogel, CHI 2012, https://gery.casiez.net/1euro/ . Implement mathematical method independently in TypeScript, no third-party source copied. Compare with existing temporal tracker.
- Three.js already installed: use existing material API and compare controlled renders; no dependency duplication.
- MI-GAN / Inpaint-Web / ProPainter: research only; separate code, model, weights and asset rights, no GPL/noncommercial source or automatic weight acquisition. MI-GAN mask convention 255 known / 0 hole must match selected model metadata.

For actual copied source, pin commit and include license, copyright, notice and modification attribution; this checkpoint uses existing local code and original implementations only. No repository vendoring for its own sake.

## Work packages

| ID | Implementation | Exit criterion |
|---|---|---|
| ER-01 | Frame diagnostics collector: unique source/composite submissions, CPU latency, pose age, skipped frames; no certification until physical B2 evidence | unit tests and runtime integration; physical repeats pending |
| ER-02 | Harden existing Classic Worker client lifecycle and opt-in Native Studio integration; only one tracker, fallback main-thread on failure | bounded requests, disposal/timeout safe, real handshake; browser/Webcam pending |
| ER-03 | Request and transport canonical 4x4 matrix; validated rotation adapter as opt-in candidate | finite rigid rotation validation, axis tests; actual fitting review pending |
| ER-04 | One Euro adaptive filter experiment (translation/scale; angle filter avoided without wrapping) | deterministic tests for jitter/step/reset; not default until A/B |
| ER-05 | Controlled hair alpha/depth/material A/B | same asset, pose and lighting, visual/performance evidence |
| ER-06 | Segmentation mask/cadence and GPU resource soak | measured segmentation ownership/quality, 5–30 min runs |
| ER-07 | MI-GAN nonempty synthetic smoke fixture, then real ROI harness with model metadata, authorized weights, verified output | do not claim real removal from smoke fixture |
| ER-08 | Temporal ROI reprojection research | recorded motion before webcam; reject identity damage and ghosting |

ER-01/02 software work can proceed with B2 physical evidence pending. ER-03/04 remain opt-in until calibration. ER-05/06 after runtime stabilizes. ER-07/08 isolated research and not release dependencies. Preserve Legacy default and existing backend, social features and security. No unapproved paid API calls; no raw camera data in telemetry.

## Verification

Run frozen Bun install when dependencies change, npm run lint, npm test, npm run build; inspect diff and record actual output. Browser smoke checks use local assets and no real user camera unless user grants it. Never equate unit tests with webcam visual QA or final presentation FPS. Update PROGRESS.md with scoped completion and blockers. Push only normal commits, no force.
