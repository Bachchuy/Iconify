# Benchmark and telemetry protocol

Normative: never conflate CPU submit, GPU execution, raster sync, frame processing, presentation cadence and sensor-to-display latency.

## 1. Three distinct suites

| Suite | Input | Measures | Can certify production? |
|---|---|---|---|
| B0 microbench | Fixed/sweeping 3D scene | CPU submit, timer query GPU, optional sync readPixels | No |
| B1 deterministic replay | Recorded consented frames or synthetic fixtures | Tracking, compositing, regression, reproducible latency | No physical webcam certification |
| B2 live end-to-end | Physical camera and target device, production settings | Actual source rate, processed/display cadence, tracking age, processing, drops and stability | Yes, only with valid hardware and QA |

B0 warmup ≥30 iterations (initial target), interleave paired modes, keep resolution/pose constant; GPU timer query optional and asynchronous, discard disjoint samples, drain or mark pending; never substitute CPU time for GPU. readPixels sync only isolated debug measure. Unknown GPU class remains unknown. Document actual renderer, OS, browser, acceleration, resolution, profile, power mode, asset ID/hash.

## 2. B2 procedure

1. Start real camera; verify stream track settings and unique source frame timestamps. Record browser/GPU evidence without fingerprinting beyond necessary device metadata.
2. Warm up 5 seconds; no lab overlays that distort production measurements unless documented.
3. For each approved effect/profile, run at least three independent repeats of >=300 unique source frames with corresponding presentation observations. Never pool unrelated repeats; retain every result. Include a fixed 5-minute stability session for MVP.
4. Script pose sequence: neutral, yaw, pitch, speaking, smile, temporary tracking loss; review with consented human subject. Record camera FPS, presentation FPS, unique processed FPS, inference throughput, processing latency, tracking age, skip/drop rate, GPU timings where available, resource growth.
5. Export structured JSON summary and evidence reference. Missing metrics are null; no raw video/landmarks exported by default.
6. If source <30 FPS, evaluate as lower-rate profile, not 30 FPS pass. If GPU is software or unconfirmed, report results but no target hardware certificate.

## 3. Metrics

Source FPS = unique video frames / elapsed seconds; present FPS = unique composed frames observed at the chosen presentation proxy / elapsed seconds; inference FPS = completed usable inference results / elapsed seconds. CPU processing latency measured from frame acquisition to composite submission, explicitly excludes true sensor/display delay. If actual display instrumentation unavailable, label presentation proxy (rAF or callback); do not claim motion-to-photon latency. Record frame interval and tracking result age. Use sorted finite nonnegative values, documented percentile convention and sample counts; p95 by nearest rank. Invalid/missing data is a failed evidence check, not zero.

Proposed Balanced gate: each repeat camera source >=29 FPS (30 nominal), presentation >=29 FPS with <=5% missed source frames, processing P95 <=33.3 ms, tracking age P95 <=100 ms, no sustained freezes, visual acceptance. Frame cadence tolerance accommodates nominal 29.97 FPS. Report P50/P95/P99/max and skipped/dropped reason separately. GPU stage budget 16.6 ms is a distinct optimization target, not a release proxy. Revise targets only through ADR and recorded evidence.

## 4. Evidence schema

```ts
interface BenchmarkEvidence {
  schemaVersion: '1';
  suite: 'B0' | 'B1' | 'B2';
  runId: string; timestampUtc: string;
  commit: string; assetHashes: Record<string,string>;
  device: { os: string; browser: string; gpuClass: 'hardware-verified'|'software'|'unknown'; renderer: string; ramGb?: number };
  profile: string; resolution: [number,number]; characterId: string;
  repeatIndex: number; durationMs: number;
  sourceFrames: number; presentedFrames: number;
  sourceFps: number; presentationFps: number;
  processingP95Ms: number | null; trackingAgeP95Ms: number | null;
  gpuP95Ms: number | null; missedSourceFraction: number | null;
  verdict: 'pass'|'fail'|'pending';
  evidenceRefs: string[];
}
```

Add raw summary distributions and metric provenance in implementation. Gate rejects stale commit/asset, missing provenance, mixed profile/device, insufficient frames, invalid numbers, unknown GPU and unsupported measurement modes.

## 5. Regression cases

Synthetic pass with tracking=0 must not certify B2; high FPS but stale pose must fail; software and masked unknown GPU pending; one fast repeat cannot hide slow repeats; absent timer query does not falsify GPU time; duplicate frames do not inflate FPS; disjoint GPU queries discarded; source rate < target cannot certify target; out-of-order results and context loss recorded. Unit tests validate decision logic, not actual physical performance.
