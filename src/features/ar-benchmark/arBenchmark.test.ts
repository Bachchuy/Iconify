import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  CANONICAL_FACE_INDICES,
  CANONICAL_FACE_TRIANGLE_COUNT,
  CANONICAL_FACE_UVS,
  CANONICAL_FACE_VERTEX_COUNT,
} from './canonicalFaceMeshData';
import {
  computeCoverRect,
  clipSpaceToCanvasPx,
  computeTrackingJitterPx,
  computeVertexAlignmentRmsPx,
  landmarkToClipSpace,
} from './coordinateMath';
import {
  evaluateCanonicalBeardDensity,
  LIP_INNER_INDICES,
  LIP_OUTER_INDICES,
  verifyCanonicalLipClearance,
} from './canonicalBeardAtlas';
import {
  ALL_AR_PROVIDER_IDS,
  createARProvider,
  getAllProviderCapabilityReports,
} from './providers';
import { MetricSeries, RateCounter, computeRgbaImageDelta } from './benchmarkMetrics';
import {
  DEFAULT_TRACKING_SCHEDULER_CONFIG,
  LandmarkTemporalTracker,
  computeAdaptiveStride,
  computeInferenceInputSize,
} from './trackingScheduler';
import {
  FACIAL_HAIR_PRESETS,
  auditFacialHairPixelBuffer,
  classifyAnatomicalBeardRegion,
  evaluateFacialHairField,
  getProtectedUvZones,
} from './facialHairMaterial';
import {
  CHARACTER_HAIRLINE_PROFILES,
  HAIR_TASK_DISTINCTIONS,
  estimateScalpOccluderEllipsoid,
} from './hairArchitectureDoc';
import { resolveNativeV2PresetForCharacter } from './useNativeV2CameraRenderer';
import { analyzeScreenSpaceFacialHairBuffers } from './FacialHairRenderer';
import { evaluateQualityGates } from './qualityGates';
import { TemporalHairMaskFilter } from '../hair-engine/hairSegmentation';
import {
  TRUMP_REFERENCE_HAIRLINE_PROFILE,
  estimateAdaptiveScalpRig,
  evaluateDeformedWigVertex,
} from '../hair-engine/scalpGeometry';
import { TRUMP_WIG_LAYERS, evaluateTrumpHairLayerEnvelope } from '../hair-engine/trumpHairAsset';
import {
  DEFAULT_TRUMP_HAIR_CALIBRATION,
  TRUMP_COMBOVER_ASSET_SPEC,
  auditAlphaEdgeContamination,
  computeMultiLayerHairTransforms,
  decontaminateTransparentRgbaEdges,
  evaluateNaturalHairCompatibility,
  extractWhiteBackdropAlphaAndDecontaminate,
  parseHairCalibrationProfile,
  serializeHairCalibrationProfile,
} from '../hair-engine/hairAssetPipeline';
import { computeAdaptiveWorkerIntervalMs } from './FaceLandmarkerWorkerClient';
import {
  DEFAULT_RUNTIME_CAPABILITIES,
  SMART_TRAIT_CAPABILITY_REGISTRY,
  resolveSmartFilterPlan,
} from '../smart-filter/smartFilterEngine';
import {
  evaluateHardware30FpsTarget,
  summarizeBenchmarkSamples,
} from '../hair-engine/gpuBenchmarkTimer';
import {
  evaluateMiganBenchmarkReadiness,
  MIGAN_ONNX_SPEC,
} from '../hair-engine/miganOnnxBenchmark';
import {
  buildSyntheticCleanPlateScenario,
  computeMaskTemporalIou,
  reconstructHairBackgroundFromCleanPlate,
} from '../hair-engine/cleanPlateReconstructor';
import {
  AUTHORED_3D_HAIR_ASSET_SPEC,
  evaluateGlbHairAssetMetadata,
} from '../hair-engine/authored3dHairRenderer';
import {
  HAIR_RENDERING_RESEARCH_MATRIX,
  evaluateNeuralBrowserFeasibility,
} from '../hair-engine/neuralFeasibilityProbe';
import {
  BUNDLED_3D_HAIR_ASSETS,
  getBundled3DHairForCharacter,
  inspectGlbBinary,
} from '../hair-engine/authoredHairManifest';
import { evaluateHair3DAcceptanceGates } from '../hair-engine/hairAcceptanceGates';
import {
  MULTI_RATE_PIPELINE_STAGES,
  runMultiRateKeyframeSequenceExperiment,
} from '../hair-engine/multiRateNeuralPipeline';
import { getCharacterById } from '../character-library/registry';
import { createDefaultDna } from '../character-dna/dnaLogic';
import type { NormalizedLandmark } from '../face-tracking/facePoseMath';
import type { CharacterDNA } from '../../types/iconify';

test('Canonical MediaPipe 468-vertex UV face mesh topology is complete, symmetric, and 100% CCW', () => {
  assert.equal(CANONICAL_FACE_VERTEX_COUNT, 468);
  assert.equal(CANONICAL_FACE_TRIANGLE_COUNT, 898);
  assert.equal(CANONICAL_FACE_UVS.length, 468 * 2);
  assert.equal(CANONICAL_FACE_INDICES.length, 898 * 3);

  // Every UV coordinate lies strictly inside [0, 1]
  for (let i = 0; i < CANONICAL_FACE_UVS.length; i++) {
    assert.ok(CANONICAL_FACE_UVS[i] >= 0 && CANONICAL_FACE_UVS[i] <= 1, `UV[${i}] out of range`);
  }

  // Verify symmetric midline (chin 152, nose tip 1, upper lip 0) near u = 0.5
  for (const midIdx of [0, 1, 2, 13, 14, 17, 152]) {
    const u = CANONICAL_FACE_UVS[midIdx * 2];
    assert.ok(Math.abs(u - 0.5) < 0.015, `Midline vertex ${midIdx} u=${u} not centered`);
  }

  // Verify all 898 triangles have positive (CCW) signed area in UV space
  let ccwCount = 0;
  for (let t = 0; t < CANONICAL_FACE_TRIANGLE_COUNT; t++) {
    const a = CANONICAL_FACE_INDICES[t * 3];
    const b = CANONICAL_FACE_INDICES[t * 3 + 1];
    const c = CANONICAL_FACE_INDICES[t * 3 + 2];
    const ux1 = CANONICAL_FACE_UVS[b * 2] - CANONICAL_FACE_UVS[a * 2];
    const uy1 = CANONICAL_FACE_UVS[b * 2 + 1] - CANONICAL_FACE_UVS[a * 2 + 1];
    const ux2 = CANONICAL_FACE_UVS[c * 2] - CANONICAL_FACE_UVS[a * 2];
    const uy2 = CANONICAL_FACE_UVS[c * 2 + 1] - CANONICAL_FACE_UVS[a * 2 + 1];
    if (ux1 * uy2 - uy1 * ux2 > 0) ccwCount++;
  }
  assert.equal(ccwCount, 898, 'All 898 canonical triangles must be CCW in UV space');
});

test('Cover-rect + clip-space landmark round-trip achieves ~0.000px transform consistency in normal and mirrored modes', () => {
  const scenarios = [
    { srcW: 1280, srcH: 720, dstW: 540, dstH: 540 }, // wide webcam -> square canvas
    { srcW: 768, srcH: 1024, dstW: 540, dstH: 540 }, // tall portrait -> square canvas
    { srcW: 640, srcH: 480, dstW: 480, dstH: 640 },  // landscape -> portrait canvas
  ];

  // Build deterministic 468 synthetic landmarks spanning canonical UVs
  const landmarks: NormalizedLandmark[] = Array.from({ length: 468 }, (_, i) => ({
    x: 0.15 + CANONICAL_FACE_UVS[i * 2] * 0.7,
    y: 0.12 + (1 - CANONICAL_FACE_UVS[i * 2 + 1]) * 0.76,
    z: -0.04 * Math.sin(i * 0.1),
  }));

  for (const s of scenarios) {
    const cover = computeCoverRect(s.srcW, s.srcH, s.dstW, s.dstH);
    for (const mirrored of [false, true]) {
      const positions = new Float32Array(468 * 3);
      for (let i = 0; i < 468; i++) {
        const mapped = landmarkToClipSpace(
          landmarks[i].x,
          landmarks[i].y,
          landmarks[i].z,
          cover,
          s.dstW,
          s.dstH,
          mirrored
        );
        positions[i * 3] = mapped.x;
        positions[i * 3 + 1] = mapped.y;
        positions[i * 3 + 2] = mapped.z;

        const inv = clipSpaceToCanvasPx(mapped.x, mapped.y, s.dstW, s.dstH);
        assert.ok(Math.abs(inv.px - mapped.px) < 1e-4);
        assert.ok(Math.abs(inv.py - mapped.py) < 1e-4);
      }

      const rmsErrorPx = computeVertexAlignmentRmsPx(
        landmarks,
        positions,
        cover,
        s.dstW,
        s.dstH,
        mirrored
      );
      assert.ok(rmsErrorPx < 1e-4, `Expected ~0px RMS error, got ${rmsErrorPx}px`);
    }
  }
});

test('Tracking jitter metric accurately measures frame-to-frame pixel displacement', () => {
  const cover = computeCoverRect(640, 640, 540, 540);
  const base: NormalizedLandmark[] = Array.from({ length: 468 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
  }));
  const shifted: NormalizedLandmark[] = base.map((p) => ({
    x: p.x + 2 / 540,
    y: p.y,
    z: 0,
  }));

  assert.equal(computeTrackingJitterPx(null, base, cover, 540, 540, false), 0);
  assert.equal(computeTrackingJitterPx(base, base, cover, 540, 540, false), 0);
  const jitter = computeTrackingJitterPx(base, shifted, cover, 540, 540, false);
  assert.ok(Math.abs(jitter - 2.0) < 0.01, `Expected 2.0px jitter, got ${jitter}px`);
});

test('Canonical Zelensky & Full beard UV density strictly preserves all 40 lip landmarks while populating chin/jaw/mustache', () => {
  for (const style of ['zelensky-short', 'full-trimmed'] as const) {
    const lipAudit = verifyCanonicalLipClearance(style);
    assert.equal(lipAudit.passed, true, `${style} failed lip clearance (max=${lipAudit.maxLipDensity})`);
    assert.equal(lipAudit.maxLipDensity, 0, `${style} must have 0.0 beard density on all lip vertices`);

    for (const idx of [...LIP_OUTER_INDICES, ...LIP_INNER_INDICES]) {
      const u = CANONICAL_FACE_UVS[idx * 2];
      const v = CANONICAL_FACE_UVS[idx * 2 + 1];
      assert.equal(
        evaluateCanonicalBeardDensity(u, v, style),
        0,
        `Lip vertex ${idx} should be clear in ${style}`
      );
    }

    const chinU = CANONICAL_FACE_UVS[199 * 2];
    const chinV = CANONICAL_FACE_UVS[199 * 2 + 1];
    const chinDensity = evaluateCanonicalBeardDensity(chinU, chinV, style);
    assert.ok(chinDensity > 0.4, `Expected strong chin density in ${style}, got ${chinDensity}`);

    const philtrumU = CANONICAL_FACE_UVS[164 * 2];
    const philtrumV = CANONICAL_FACE_UVS[164 * 2 + 1];
    const mustacheDensity = evaluateCanonicalBeardDensity(philtrumU, philtrumV, style);
    assert.ok(
      mustacheDensity > 0.25,
      `Expected positive mustache density in ${style}, got ${mustacheDensity}`
    );

    for (const clearIdx of [10, 33, 263, 1]) {
      const u = CANONICAL_FACE_UVS[clearIdx * 2];
      const v = CANONICAL_FACE_UVS[clearIdx * 2 + 1];
      assert.equal(
        evaluateCanonicalBeardDensity(u, v, style),
        0,
        `Upper face vertex ${clearIdx} must be 0 in ${style}`
      );
    }
  }
});

test('All three ARProvider engines instantiate cleanly and expose complete capability reports', () => {
  assert.deepEqual(ALL_AR_PROVIDER_IDS, ['native-webgl', 'snap-camera-kit', 'deepar-web']);
  const reports = getAllProviderCapabilityReports();
  assert.equal(reports.length, 3);

  for (const id of ALL_AR_PROVIDER_IDS) {
    const provider = createARProvider(id);
    assert.equal(provider.id, id);
    const report = provider.getCapabilityReport();
    assert.ok(report.displayName.length > 0);
    assert.ok(report.sdkPackage.length > 0);
    assert.ok(report.supportedFeatures.length >= 4);
    assert.ok(report.setupRequirements.length >= 2);
    assert.ok(report.knownBlockers.length >= 1);
  }
});

test('MetricSeries reports exact median, P95, P99, worst, mean and RateCounter measures sliding-window FPS', () => {
  const empty = new MetricSeries(20);
  assert.deepEqual(empty.summarize(), {
    count: 0,
    median: null,
    p95: null,
    p99: null,
    worst: null,
    mean: null,
  });

  const series = new MetricSeries(20);
  for (let i = 1; i <= 20; i++) {
    series.push(i * 5); // 5, 10, ..., 100
  }
  series.push(-3); // ignored
  series.push(Number.NaN); // ignored
  const stats = series.summarize();
  assert.equal(stats.count, 20);
  assert.equal(stats.median, 52.5);
  assert.equal(stats.p95, 95);
  assert.equal(stats.p99, 100);
  assert.equal(stats.worst, 100);
  assert.equal(stats.mean, 52.5);

  const counter = new RateCounter(1000);
  for (let i = 0; i <= 30; i++) {
    counter.mark(1000 + i * (1000 / 30));
  }
  const rate = counter.getRate(2000);
  assert.ok(Math.abs(rate - 30) <= 0.5, `Expected ~30 FPS, got ${rate}`);
});

test('computeRgbaImageDelta verifies exact identity pass-through and detects RGB / alpha leakage', () => {
  const src = new Uint8ClampedArray([
    120, 80, 40, 255,
    200, 150, 100, 255,
    10, 20, 30, 255,
    255, 255, 255, 255,
  ]);
  const identical = new Uint8ClampedArray(src);
  const idRes = computeRgbaImageDelta(src, identical);
  assert.equal(idRes.meanAbsRgbDiff, 0);
  assert.equal(idRes.maxChannelDiff, 0);
  assert.equal(idRes.minAlpha, 255);
  assert.equal(idRes.pixelCount, 4);

  const altered = new Uint8ClampedArray(src);
  altered[4] = 212; // +12 R on pixel 1
  altered[7] = 240; // alpha leak on pixel 1
  const diffRes = computeRgbaImageDelta(src, altered);
  assert.equal(diffRes.maxChannelDiff, 12);
  assert.equal(diffRes.minAlpha, 240);
  assert.equal(diffRes.meanAbsRgbDiff, 1);

  const maskedRes = computeRgbaImageDelta(src, altered, (idx) => idx !== 1);
  assert.equal(maskedRes.meanAbsRgbDiff, 0);
  assert.equal(maskedRes.minAlpha, 255);
  assert.equal(maskedRes.pixelCount, 3);
});

test('Tracking scheduler computes aspect-preserving inference sizes, adaptive stride, non-overlapping gate, and clamped prediction', () => {
  assert.deepEqual(computeInferenceInputSize(1280, 720, 320), { width: 320, height: 180 });
  assert.deepEqual(computeInferenceInputSize(640, 480, 256), { width: 256, height: 192 });
  assert.deepEqual(computeInferenceInputSize(640, 480, 0), { width: 640, height: 480 });

  assert.equal(computeAdaptiveStride(10, 16.67, true), 1);
  assert.equal(computeAdaptiveStride(25, 16.67, true), 2);
  assert.equal(computeAdaptiveStride(55, 16.67, true), 3);
  assert.equal(computeAdaptiveStride(120, 16.67, true), 4);
  assert.equal(computeAdaptiveStride(120, 16.67, false), 1);

  const tracker = new LandmarkTemporalTracker(468);
  const cfg = {
    ...DEFAULT_TRACKING_SCHEDULER_CONFIG,
    adaptiveStride: true,
    temporalInterpolation: true,
    conservativePrediction: true,
    maxPredictionLeadMs: 18,
    maxPredictionDeltaNorm: 0.005,
  };

  // First frame always triggers inference
  assert.equal(tracker.shouldRunInference(cfg, true), true);
  tracker.markInferenceStart();
  // Overlapping frame must be dropped cleanly
  assert.equal(tracker.shouldRunInference(cfg, true), false);
  assert.equal(tracker.getSchedulerDiagnostics().droppedStaleFrames, 1);
  tracker.markInferenceEnd(10);

  const lm1: NormalizedLandmark[] = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const lm2: NormalizedLandmark[] = Array.from({ length: 468 }, () => ({ x: 0.6, y: 0.5, z: 0 })); // fast jump
  tracker.pushObservation(lm1, 100);
  tracker.pushObservation(lm2, 120);

  // Sample 50ms later — prediction must be strictly clamped to <= maxPredictionDeltaNorm (0.005)
  const out = tracker.sampleForRender(170, cfg);
  assert.ok(out !== null);
  assert.ok(
    out[0] <= 0.6 + 0.00501 && out[0] >= 0.6,
    `Expected strictly clamped prediction <= 0.605, got ${out[0]}`
  );

  // Tracking loss after 6 consecutive null observations clears lock cleanly
  for (let i = 0; i < 6; i++) {
    tracker.pushObservation(null, 200 + i * 20);
  }
  assert.equal(tracker.getSchedulerDiagnostics().hasTrackingLock, false);
  assert.equal(tracker.sampleForRender(350, cfg), null);
});

test('FacialHairMaterial classifies all 7 anatomical regions and pixel-area audit catches lip/eye/forehead leakage', () => {
  const seenRegions = new Set<string>();
  const preset = FACIAL_HAIR_PRESETS['zelensky-short'];
  for (let gy = 0; gy < 96; gy++) {
    const v = 1 - (gy + 0.5) / 96;
    for (let gx = 0; gx < 96; gx++) {
      const u = (gx + 0.5) / 96;
      const sample = evaluateFacialHairField(u, v, preset);
      if (sample.density > 0.05 && sample.region) {
        seenRegions.add(sample.region);
      }
      const cls = classifyAnatomicalBeardRegion(u, v);
      if (sample.density > 0) assert.equal(cls, sample.region);
    }
  }
  for (const expected of [
    'leftCheek',
    'rightCheek',
    'jawline',
    'chin',
    'upperLip',
    'soulPatch',
    'sideburns',
  ]) {
    assert.ok(seenRegions.has(expected), `Region ${expected} was never populated in zelensky-short`);
  }

  // Synthesize a 128x128 RGBA buffer directly from evaluateFacialHairField and audit every protected pixel
  const size = 128;
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    const v = 1 - (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      const sample = evaluateFacialHairField(u, v, preset);
      rgba[(py * size + px) * 4 + 3] = Math.round(sample.density * 255);
    }
  }
  const cleanAudit = auditFacialHairPixelBuffer(rgba, size, 2);
  assert.equal(cleanAudit.passed, true);
  assert.equal(cleanAudit.lipPixelOverlapPct, 0);
  assert.equal(cleanAudit.mouthInteriorOverlapPct, 0);
  assert.equal(cleanAudit.nostrilOverlapPct, 0);
  assert.equal(cleanAudit.eyeOverlapPct, 0);
  assert.equal(cleanAudit.foreheadOverlapPct, 0);
  assert.ok(cleanAudit.lipTotalPixels > 10);

  // Inject a deliberate pixel right inside the lip center and prove the pixel-area audit catches it
  const lipCenter = getProtectedUvZones().lipCenter;
  const badPx = Math.floor(lipCenter.x * size);
  const badPy = Math.floor((1 - lipCenter.y) * size);
  rgba[(badPy * size + badPx) * 4 + 3] = 200;
  const dirtyAudit = auditFacialHairPixelBuffer(rgba, size, 2);
  assert.equal(dirtyAudit.passed, false);
  assert.ok(dirtyAudit.lipNonZeroPixels >= 1);
  assert.ok(dirtyAudit.lipPixelOverlapPct > 0);
});

test('Hair research prototype computes valid scalp ellipsoid & Native V2 character preset mapping respects noFilterMode', () => {
  assert.equal(HAIR_TASK_DISTINCTIONS.length, 4);
  assert.ok(CHARACTER_HAIRLINE_PROFILES.length >= 3);

  const ellipsoid = estimateScalpOccluderEllipsoid({
    forehead: { x: 0.5, y: 0.25, z: -0.02 },
    chin: { x: 0.5, y: 0.75, z: -0.01 },
    leftTemple: { x: 0.3, y: 0.45, z: 0.04 },
    rightTemple: { x: 0.7, y: 0.45, z: 0.04 },
  });
  assert.equal(ellipsoid.centerX, 0.5);
  assert.ok(ellipsoid.radiusX > 0.2 && ellipsoid.radiusY > 0.25 && ellipsoid.radiusZ > 0.2);

  const sampleDna = {
    baseCharacterId: 'volodymyr-zelensky',
    traits: {
      beard: { enabled: true, value: 'short trimmed beard', colorHex: '#221c18', intensity: 85 },
    },
    arControls: {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
      opacity: 0.92,
      tintHex: '',
    },
    aiControls: {
      exaggeration: 30,
      realism: 85,
    },
  } as unknown as CharacterDNA;
  assert.equal(resolveNativeV2PresetForCharacter('volodymyr-zelensky', true, sampleDna), 'none');
  assert.equal(
    resolveNativeV2PresetForCharacter('volodymyr-zelensky', false, sampleDna),
    'zelensky-short'
  );
  assert.equal(resolveNativeV2PresetForCharacter('karl-marx', false, sampleDna), 'marx-full-beard');
});

test('P1 analyzeScreenSpaceFacialHairBuffers verifies clean screen-space lip exclusion and catches injected lip pixel bleed', () => {
  const w = 100;
  const h = 100;
  const noFilter = new Uint8ClampedArray(w * h * 4);
  const composite = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    noFilter[o] = 180;
    noFilter[o + 1] = 140;
    noFilter[o + 2] = 120;
    noFilter[o + 3] = 255;
    composite[o] = 180;
    composite[o + 1] = 140;
    composite[o + 2] = 120;
    composite[o + 3] = 255;
  }

  // Paint textured beard strands around chin (50, 80) — alternating dark/mid strands so luma stdDev >= 6
  for (let py = 66; py <= 94; py++) {
    for (let px = 36; px <= 64; px++) {
      const o = (py * w + px) * 4;
      const strand = (px + py) % 2 === 0 ? 48 : 110;
      composite[o] = strand;
      composite[o + 1] = strand - 8;
      composite[o + 2] = strand - 12;
    }
  }

  const outerLipPoly = [
    { x: 35, y: 45 },
    { x: 65, y: 45 },
    { x: 65, y: 58 },
    { x: 35, y: 58 },
  ];
  const innerMouthPoly = [
    { x: 42, y: 49 },
    { x: 58, y: 49 },
    { x: 58, y: 54 },
    { x: 42, y: 54 },
  ];

  const clean = analyzeScreenSpaceFacialHairBuffers({
    scenarioId: 'unit-clean',
    scenarioLabel: 'Unit Clean Screen-Space',
    mirrored: false,
    rollDeg: 0,
    width: w,
    height: h,
    noFilterRgba: noFilter,
    compositeRgba: composite,
    outerLipPoly,
    innerMouthPoly,
    foreheadPt: { x: 50, y: 15 },
    beardSampleCenters: [{ x: 50, y: 80 }],
  });
  assert.equal(clean.passed, true);
  assert.equal(clean.lipScreenSpaceAlteredPixels, 0);
  assert.equal(clean.mouthInteriorAlteredPixels, 0);
  assert.equal(clean.foreheadSkinRgbDiff, 0);
  assert.ok(clean.beardZoneRgbDelta > 40);
  assert.ok(clean.beardStrandTextureStdDev > 20);

  // Inject lip bleed right inside inner mouth (50, 51) and prove screen-space audit fails
  const badO = (51 * w + 50) * 4;
  composite[badO] = 30;
  composite[badO + 1] = 20;
  composite[badO + 2] = 20;
  const dirty = analyzeScreenSpaceFacialHairBuffers({
    scenarioId: 'unit-dirty',
    scenarioLabel: 'Unit Dirty Screen-Space',
    mirrored: false,
    rollDeg: 0,
    width: w,
    height: h,
    noFilterRgba: noFilter,
    compositeRgba: composite,
    outerLipPoly,
    innerMouthPoly,
    foreheadPt: { x: 50, y: 15 },
    beardSampleCenters: [{ x: 50, y: 80 }],
  });
  assert.equal(dirty.passed, false);
  assert.ok(dirty.lipScreenSpaceAlteredPixels >= 1);
  assert.ok(dirty.mouthInteriorAlteredPixels >= 1);
});

test('P3 TemporalHairMaskFilter protects face-skin pixels, stabilizes jitter, and generates soft edges', () => {
  const filter = new TemporalHairMaskFilter();
  const w = 16;
  const h = 16;
  const n = w * h;
  const hair1 = new Float32Array(n);
  const skin = new Float32Array(n);

  // Top half hair (rows 0..6), bottom half face-skin (rows 7..15)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (y <= 6) hair1[idx] = 0.92;
      if (y >= 7) {
        hair1[idx] = 0.45; // noisy false-positive hair on forehead skin
        skin[idx] = 0.9;   // high face-skin confidence must suppress it!
      }
    }
  }

  const r1 = filter.processConfidenceMasks(hair1, skin, w, h, {
    temporalPersistence: 0.7,
    softBlur: true,
  });
  assert.ok(r1.stats.hairCoveragePct > 25 && r1.stats.hairCoveragePct < 60);
  assert.ok(r1.stats.softEdgePct > 0, 'Soft blur must produce anti-aliased boundary pixels');
  // Deep forehead pixel (y=12, x=8) must be 0 hair alpha due to face-skin guard
  assert.equal(r1.rgba[(12 * w + 8) * 4], 0);
  // Deep crown hair pixel (y=2, x=8) must stay strong
  assert.ok(r1.rgba[(2 * w + 8) * 4] > 230);

  // Frame 2 with small +0.06 jitter on hair should be heavily dampened by temporal EMA
  const hair2 = new Float32Array(hair1);
  hair2[2 * w + 8] = 0.84;
  const r2 = filter.processConfidenceMasks(hair2, skin, w, h, {
    temporalPersistence: 0.7,
    softBlur: false,
  });
  assert.ok(r2.maskFloat[2 * w + 8] > 0.95, 'Temporal EMA should dampen small frame-to-frame flicker');
});

test('P3 Adaptive scalp rig, Trump wig deformation, and 4-layer feathered envelope math are valid', () => {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 468 }, (_, i) => ({
    x: 0.25 + CANONICAL_FACE_UVS[i * 2] * 0.5,
    y: 0.2 + (1 - CANONICAL_FACE_UVS[i * 2 + 1]) * 0.6,
    z: -0.02,
  }));
  const cover = computeCoverRect(540, 540, 540, 540);
  const rig = estimateAdaptiveScalpRig({
    landmarks,
    cover,
    canvasW: 540,
    canvasH: 540,
    mirrored: false,
    profile: TRUMP_REFERENCE_HAIRLINE_PROFILE,
  });

  // Crown top must be strictly above forehead center in clip space (+Y up)
  assert.ok(rig.anchors.crownTop.y > rig.anchors.foreheadCenter.y);
  // Left temple strictly left of right temple
  assert.ok(rig.anchors.leftTemple.x < rig.anchors.rightTemple.x);
  // Occluder ellipsoid sits behind forehead surface
  assert.ok(rig.occluderEllipsoid.centerZ < rig.anchors.foreheadCenter.z);
  assert.ok(rig.occluderEllipsoid.radiusX > 0.1 && rig.occluderEllipsoid.radiusY > 0.1);

  // Evaluate deformed vertices across all 4 Trump wig layers
  assert.equal(TRUMP_WIG_LAYERS.length, 4);
  for (let li = 0; li < TRUMP_WIG_LAYERS.length; li++) {
    const spec = TRUMP_WIG_LAYERS[li];
    const centerFront = evaluateDeformedWigVertex(0.5, 0.5, rig, TRUMP_REFERENCE_HAIRLINE_PROFILE, spec, false);
    const leftEdge = evaluateDeformedWigVertex(0.0, 0.5, rig, TRUMP_REFERENCE_HAIRLINE_PROFILE, spec, false);
    const rightEdge = evaluateDeformedWigVertex(1.0, 0.5, rig, TRUMP_REFERENCE_HAIRLINE_PROFILE, spec, false);
    assert.ok(leftEdge.x < centerFront.x && centerFront.x < rightEdge.x);
    // Curved scalp wraps backward in Z at outer temples
    assert.ok(leftEdge.z < centerFront.z && rightEdge.z < centerFront.z);

    // Hair envelope must be 0 at hard borders (anti-helmet feathering) and positive in crown body
    assert.equal(evaluateTrumpHairLayerEnvelope(0.5, 0.0, li).alphaEnvelope, 0);
    assert.equal(evaluateTrumpHairLayerEnvelope(0.5, 1.0, li).alphaEnvelope, 0);
    assert.ok(evaluateTrumpHairLayerEnvelope(0.5, 0.52, li).alphaEnvelope > 0.4);
  }
});

test('P4 evaluateQualityGates keeps all 7 gates independent and never marks SwiftShader or Full Replacement solved', () => {
  const gates = evaluateQualityGates({
    isSoftwareWebGL: true,
    compositingAuditPassed: true,
    screenSpaceLipViolations: 0,
    sustainedSamplesCompleted: 900,
    sustainedHardwareMedianFps: null,
    workerOffloadActive: true,
    hairSegmenterReady: true,
    hairRecolorVerified: true,
    trumpWigRendered: true,
    runtimeRegressionPassed: true,
    humanQaPassedCount: 0,
    humanQaTotalCount: 10,
  });

  assert.equal(gates.length, 7);
  const byId = Object.fromEntries(gates.map((g) => [g.id, g]));
  assert.equal(byId.facial_hair_rendering.status, 'pass_local_validation');
  assert.equal(byId.hair_recoloring.status, 'pass_local_validation');
  assert.equal(byId.adaptive_wig_fitting.status, 'fail');
  assert.equal(byId.adaptive_wig_fitting.statusLabel, 'FAILED_HUMAN_VISUAL_QA');
  assert.equal(byId.volumetric_hair_rendering.status, 'partial_foundation');
  assert.equal(byId.full_hairstyle_replacement.status, 'unsolved_realtime');
  assert.equal(byId.target_hardware_performance.status, 'pending_hardware_gpu');
  assert.equal(byId.human_visual_acceptance.status, 'pending_human_review');
});

test('Workstream A alpha-edge decontamination eliminates yellow-green and white-halo boundary spill while preserving interior hair RGB', () => {
  const w = 16;
  const h = 16;
  // Build a synthetic RGBA sprite with warm golden-brown interior hair and deliberate olive-green + bright-white boundary contamination
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 3; y <= 12; y++) {
    for (let x = 3; x <= 12; x++) {
      const o = (y * w + x) * 4;
      const isBorder = x === 3 || x === 12 || y === 3 || y === 12;
      if (isBorder) {
        // Alternate yellow-green chroma spill and bright white halo on semi-transparent fringe
        if ((x + y) % 2 === 0) {
          rgba[o] = 148;
          rgba[o + 1] = 142;
          rgba[o + 2] = 60;
          rgba[o + 3] = 110;
        } else {
          rgba[o] = 248;
          rgba[o + 1] = 248;
          rgba[o + 2] = 246;
          rgba[o + 3] = 95;
        }
      } else {
        rgba[o] = 168;
        rgba[o + 1] = 128;
        rgba[o + 2] = 82;
        rgba[o + 3] = 255;
      }
    }
  }

  const beforeAudit = auditAlphaEdgeContamination(rgba, w, h);
  assert.equal(beforeAudit.passed, false);
  assert.ok(beforeAudit.yellowGreenContaminatedBoundaryPixels > 0);
  assert.ok(beforeAudit.whiteHaloBoundaryPixels > 0);

  const cleaned = decontaminateTransparentRgbaEdges(rgba, w, h);
  const afterAudit = auditAlphaEdgeContamination(cleaned, w, h);
  assert.equal(afterAudit.passed, true);
  assert.equal(afterAudit.yellowGreenContaminatedBoundaryPixels, 0);
  assert.equal(afterAudit.whiteHaloBoundaryPixels, 0);
  // Interior opaque pixel (8,8) must remain completely untouched
  const mid = (8 * w + 8) * 4;
  assert.equal(cleaned[mid], 168);
  assert.equal(cleaned[mid + 1], 128);
  assert.equal(cleaned[mid + 2], 82);
  assert.equal(cleaned[mid + 3], 255);

  // Also test white-backdrop extraction + decontamination on a 12x12 image
  const whiteBg = new Uint8ClampedArray(12 * 12 * 4);
  for (let i = 0; i < 12 * 12; i++) {
    whiteBg[i * 4] = 255;
    whiteBg[i * 4 + 1] = 255;
    whiteBg[i * 4 + 2] = 255;
    whiteBg[i * 4 + 3] = 255;
  }
  for (let y = 3; y <= 8; y++) {
    for (let x = 3; x <= 8; x++) {
      const o = (y * 12 + x) * 4;
      whiteBg[o] = 160;
      whiteBg[o + 1] = 122;
      whiteBg[o + 2] = 78;
    }
  }
  const extracted = extractWhiteBackdropAlphaAndDecontaminate(whiteBg, 12, 12);
  assert.equal(extracted[3], 0, 'Corner white background must become fully transparent');
  assert.equal(extracted[(6 * 12 + 6) * 4 + 3], 255, 'Interior hair must stay opaque');
  assert.equal(auditAlphaEdgeContamination(extracted, 12, 12).passed, true);
});

test('Workstream A hair calibration profile JSON round-trip, natural hair incompatibility detection, and independent multi-layer transforms', () => {
  assert.equal(TRUMP_COMBOVER_ASSET_SPEC.renderClassification, 'multi_layer_2_5d_pose_aware');
  assert.equal(TRUMP_COMBOVER_ASSET_SPEC.qaStatus, 'FAILED_HUMAN_VISUAL_QA');
  assert.equal(TRUMP_COMBOVER_ASSET_SPEC.layers.length, 3);

  const custom = {
    ...DEFAULT_TRUMP_HAIR_CALIBRATION,
    crownHeight: 0.78,
    cranialWidth: 1.05,
    leftTempleOffsetX: -0.06,
    rightTempleOffsetX: 0.05,
    textureSharpness: 0.52,
  };
  const json = serializeHairCalibrationProfile(custom);
  const parsed = parseHairCalibrationProfile(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.profile.crownHeight, 0.78);
    assert.equal(parsed.profile.cranialWidth, 1.05);
    assert.equal(parsed.profile.leftTempleOffsetX, -0.06);
    assert.equal(parsed.profile.rightTempleOffsetX, 0.05);
    assert.equal(parsed.profile.textureSharpness, 0.52);
  }
  const invalid = parseHairCalibrationProfile('{"schemaVersion":"1.0"}');
  assert.equal(invalid.ok, false);

  // Natural hair volume incompatibility detection (never masks failure by scaling hair up)
  assert.equal(
    evaluateNaturalHairCompatibility({ naturalHairOverhang: 0.08, targetStyleVolume: 'short_combover' }).status,
    'compatible'
  );
  assert.equal(
    evaluateNaturalHairCompatibility({
      naturalHairOverhang: 0.12,
      meanNaturalHairLuma: 0.18,
      targetStyleVolume: 'short_combover',
    }).status,
    'borderline'
  );
  assert.equal(
    evaluateNaturalHairCompatibility({ naturalHairOverhang: 0.36, targetStyleVolume: 'short_combover' }).status,
    'incompatible_volume'
  );

  // Independent anatomical dimensions: changing crownHeight must NOT change frontCrown.widthPx!
  const basePlan = computeMultiLayerHairTransforms({
    foreheadAnchorPx: { x: 270, y: 150 },
    leftTemplePx: { x: 180, y: 200 },
    rightTemplePx: { x: 360, y: 200 },
    templeWidthPx: 180,
    faceHeightPx: 240,
    rollRad: 0,
    yawDeg: 0,
    pitchDeg: 0,
    mirrored: false,
    calibration: DEFAULT_TRUMP_HAIR_CALIBRATION,
    globalOpacity: 1,
  });
  const tallPlan = computeMultiLayerHairTransforms({
    foreheadAnchorPx: { x: 270, y: 150 },
    leftTemplePx: { x: 180, y: 200 },
    rightTemplePx: { x: 360, y: 200 },
    templeWidthPx: 180,
    faceHeightPx: 240,
    rollRad: 0,
    yawDeg: 0,
    pitchDeg: 0,
    mirrored: false,
    calibration: { ...DEFAULT_TRUMP_HAIR_CALIBRATION, crownHeight: 1.2 },
    globalOpacity: 1,
  });
  assert.equal(basePlan.frontCrown.widthPx, tallPlan.frontCrown.widthPx);
  assert.ok(tallPlan.frontCrown.heightPx > basePlan.frontCrown.heightPx);

  // Yaw turn away must fade & mark far-side temple occluded by skull
  const yawPlan = computeMultiLayerHairTransforms({
    foreheadAnchorPx: { x: 270, y: 150 },
    leftTemplePx: { x: 180, y: 200 },
    rightTemplePx: { x: 360, y: 200 },
    templeWidthPx: 180,
    faceHeightPx: 240,
    rollRad: 0,
    yawDeg: 28,
    pitchDeg: 0,
    mirrored: false,
    calibration: DEFAULT_TRUMP_HAIR_CALIBRATION,
    globalOpacity: 1,
  });
  assert.equal(yawPlan.rightTemple.occludedBySkull, true);
  assert.ok(yawPlan.rightTemple.opacity < yawPlan.leftTemple.opacity);
});

test('Workstream B Classic Worker adaptive cadence scales cleanly without saturating render budget', () => {
  assert.equal(computeAdaptiveWorkerIntervalMs(12, 30), 33);
  assert.ok(computeAdaptiveWorkerIntervalMs(60, 30) >= 65);
  assert.equal(computeAdaptiveWorkerIntervalMs(400, 30), 250);
});

test('Operation Beyond Wigs: Smart Filter Engine resolves per-trait modes, enforces fallbacks, and NEVER silently invokes paid AI', () => {
  assert.equal(Object.keys(SMART_TRAIT_CAPABILITY_REGISTRY).length, 5);
  const trump = getCharacterById('donald-trump')!;
  const trumpDna = createDefaultDna(trump);

  const livePlan = resolveSmartFilterPlan({
    preset: trump,
    dna: trumpDna,
    experienceMode: 'live_cosplay',
    capabilities: { ...DEFAULT_RUNTIME_CAPABILITIES, naturalHairOverhang: 0.42 },
  });
  assert.equal(livePlan.invokesPaidAiAutomatically, false);
  assert.equal(livePlan.characterQaStatus, 'FAILED_HUMAN_VISUAL_QA');
  assert.ok(livePlan.aiRecommendedTraits.includes('hair_style'));
  const hairTrait = livePlan.resolvedTraits.find((t) => t.traitId === 'hair_style')!;
  assert.equal(hairTrait.selectedMode, 'adaptive_2_5d_hair');
  assert.equal(hairTrait.status, 'blocked_qa_or_asset');

  // Requesting authored_3d_hair_glb when no GLB is loaded must fall back deterministically
  const fallbackPlan = resolveSmartFilterPlan({
    preset: trump,
    dna: trumpDna,
    experienceMode: 'live_cosplay',
    capabilities: { ...DEFAULT_RUNTIME_CAPABILITIES, authoredGlbHairLoaded: false },
    manualOverrides: { hair_style: 'authored_3d_hair_glb' },
  });
  const fbHair = fallbackPlan.resolvedTraits.find((t) => t.traitId === 'hair_style')!;
  assert.equal(fbHair.fallbackUsed, true);
  assert.equal(fbHair.selectedMode, 'adaptive_2_5d_hair');

  // Switching to explicit AI COSPLAY queues active traits for post-capture still synthesis
  const aiPlan = resolveSmartFilterPlan({
    preset: trump,
    dna: trumpDna,
    experienceMode: 'ai_cosplay',
    capabilities: DEFAULT_RUNTIME_CAPABILITIES,
  });
  assert.equal(aiPlan.invokesPaidAiAutomatically, false);
  const aiHair = aiPlan.resolvedTraits.find((t) => t.traitId === 'hair_style')!;
  assert.equal(aiHair.selectedMode, 'generative_still_ai');
  assert.equal(aiHair.status, 'post_capture_ai_only');
});

test('Experimental A Clean-Plate Reconstructor removes protruding hair with 0 protected leakage and auto-disables on camera bump or lighting drift', () => {
  // 1. Reliable fixed webcam reconstructs protruding background hair cleanly with 0 protected leakage
  const normal = buildSyntheticCleanPlateScenario({ width: 160, height: 120 });
  const rNormal = reconstructHairBackgroundFromCleanPlate({
    liveRgba: normal.liveRgba,
    cleanPlateRgba: normal.cleanPlateRgba,
    width: 160,
    height: 120,
    hairMask: normal.hairMask,
    protectedMask: normal.protectedMask,
    targetHeadEllipse: normal.targetHeadEllipse,
  });
  assert.equal(rNormal.registration.status, 'reliable');
  assert.equal(rNormal.reconstructionActive, true);
  assert.ok(rNormal.reconstructedPixelCount > 200);
  assert.equal(rNormal.protectedRegionLeakagePx, 0);
  assert.equal(rNormal.reconstructsHiddenAnatomy, false);

  // 2. Camera bump (+8px) must automatically disable reconstruction to prevent ghosting
  const bumped = buildSyntheticCleanPlateScenario({ width: 160, height: 120, cameraShiftPx: 8 });
  const rBump = reconstructHairBackgroundFromCleanPlate({
    liveRgba: bumped.liveRgba,
    cleanPlateRgba: bumped.cleanPlateRgba,
    width: 160,
    height: 120,
    hairMask: bumped.hairMask,
    protectedMask: bumped.protectedMask,
    targetHeadEllipse: bumped.targetHeadEllipse,
  });
  assert.equal(rBump.registration.status, 'disabled_camera_moved');
  assert.equal(rBump.reconstructionActive, false);
  assert.equal(rBump.reconstructedPixelCount, 0);

  // 3. Lighting drift (+28 RGB) must automatically disable reconstruction
  const drifted = buildSyntheticCleanPlateScenario({ width: 160, height: 120, lightingDriftRgb: 28 });
  const rDrift = reconstructHairBackgroundFromCleanPlate({
    liveRgba: drifted.liveRgba,
    cleanPlateRgba: drifted.cleanPlateRgba,
    width: 160,
    height: 120,
    hairMask: drifted.hairMask,
    protectedMask: drifted.protectedMask,
    targetHeadEllipse: drifted.targetHeadEllipse,
  });
  assert.equal(rDrift.registration.status, 'disabled_scene_changed');
  assert.equal(rDrift.reconstructionActive, false);

  // 4. Temporal mask IoU across subtle 1px hair jitter stays high (>0.85)
  const jittered = buildSyntheticCleanPlateScenario({ width: 160, height: 120, hairJitterPx: 1 });
  const rJitter = reconstructHairBackgroundFromCleanPlate({
    liveRgba: jittered.liveRgba,
    cleanPlateRgba: jittered.cleanPlateRgba,
    width: 160,
    height: 120,
    hairMask: jittered.hairMask,
    protectedMask: jittered.protectedMask,
    targetHeadEllipse: jittered.targetHeadEllipse,
  });
  const iou = computeMaskTemporalIou(rNormal.debugMaskRgba, rJitter.debugMaskRgba);
  assert.ok(iou > 0.85, `Expected temporal mask IoU > 0.85, got ${iou}`);
});

test('Experimental B Authored 3D GLB spec reports NO_AUTHORED_GLB_BUNDLED honestly and validates uploaded asset metadata', () => {
  assert.equal(AUTHORED_3D_HAIR_ASSET_SPEC.blockerCode, 'NO_AUTHORED_GLB_BUNDLED');
  const blocked = evaluateGlbHairAssetMetadata({
    fileName: null,
    meshCount: 0,
    triangleCount: 0,
    hasAlphaCards: false,
    hasNormalMap: false,
    boundingBoxMeters: null,
  });
  assert.equal(blocked.status, 'ASSET_BLOCKER_NO_GLB_LOADED');
  assert.ok(blocked.blockerMessage?.includes('NO_AUTHORED_GLB_BUNDLED'));

  const valid = evaluateGlbHairAssetMetadata({
    fileName: 'combover_cards.glb',
    meshCount: 3,
    triangleCount: 9200,
    hasAlphaCards: true,
    hasNormalMap: true,
    boundingBoxMeters: { width: 0.18, height: 0.14, depth: 0.2 },
  });
  assert.equal(valid.status, 'LOADED_VALID_GLB');
  assert.equal(valid.warnings.length, 0);

  const helmetWarn = evaluateGlbHairAssetMetadata({
    fileName: 'solid_mesh.glb',
    meshCount: 1,
    triangleCount: 45000,
    hasAlphaCards: false,
    hasNormalMap: false,
    boundingBoxMeters: { width: 0.2, height: 0.18, depth: 0.2 },
  });
  assert.equal(helmetWarn.status, 'LOADED_WITH_WARNINGS');
  assert.equal(helmetWarn.warnings.length, 3);
});

test('P0 Corrected Research Matrix distinguishes code/weights/asset licenses, FLAME 2023 Open CC-BY-4.0 restrictions, and nuanced WebGPU keyframe feasibility', () => {
  assert.equal(HAIR_RENDERING_RESEARCH_MATRIX.length, 9);

  const flame = HAIR_RENDERING_RESEARCH_MATRIX.find((r) => r.id === 'flame-2023-open');
  assert.ok(flame, 'Expected flame-2023-open entry in P0 matrix');
  assert.equal(flame.commercialSafe, true);
  assert.match(flame.modelWeightsOrAssetLicense, /CC-BY-4\.0/i);
  assert.match(flame.additionalUsageRestrictions, /pornographic/i);
  assert.match(flame.additionalUsageRestrictions, /fake|defamatory|misleading/i);

  const migan = HAIR_RENDERING_RESEARCH_MATRIX.find((r) => r.id === 'migan-inpaintweb-multirate');
  assert.ok(migan, 'Expected migan-inpaintweb-multirate entry in P0 matrix');
  assert.match(migan.sourceCodeLicense, /MI-GAN code: MIT/i);
  assert.match(migan.sourceCodeLicense, /GPL-3\.0/i);
  assert.match(migan.modelWeightsOrAssetLicense, /MI-GAN.*MIT/i);
  assert.equal(migan.verdict, 'CONDITIONAL_KEYFRAME_WEBGPU');

  const mh = HAIR_RENDERING_RESEARCH_MATRIX.find((r) => r.id === 'makehuman-cc0-hair');
  assert.ok(mh, 'Expected makehuman-cc0-hair entry in P0 matrix');
  assert.match(mh.modelWeightsOrAssetLicense, /CC0 1\.0/i);
  assert.match(mh.modelWeightsOrAssetLicense, /CC-BY/i);
  assert.equal(mh.verdict, 'GO_AUTHORED_3D_RESOLVED');

  const hairdeck = HAIR_RENDERING_RESEARCH_MATRIX.find((r) => r.id === 'hairdeck-and-blender-cards');
  assert.ok(hairdeck, 'Expected hairdeck-and-blender-cards entry in P0 matrix');
  assert.match(hairdeck.sourceCodeLicense, /Apache-2\.0/i);
  assert.match(hairdeck.modelWeightsOrAssetLicense, /Apache-2\.0/i);

  const sw = evaluateNeuralBrowserFeasibility({
    webgpuSupported: false,
    isSoftwareGl: true,
    deviceMemoryGb: 8,
    webgpuMaxBufferMb: null,
  });
  assert.equal(sw.realtimeNeuralHairFeasible, false);
  assert.equal(sw.keyframeLocalizedWebGpuStatus, 'UNMEASURED_CONTAINER_NO_WEBGPU');
  assert.match(sw.verdictSummary, /NO-GO/i);

  const hw = evaluateNeuralBrowserFeasibility({
    webgpuSupported: true,
    isSoftwareGl: false,
    deviceMemoryGb: 16,
    webgpuMaxBufferMb: 256,
  });
  assert.equal(hw.realtimeNeuralHairFeasible, false);
  assert.equal(hw.keyframeLocalizedWebGpuStatus, 'EXPERIMENTAL_FEASIBLE_ON_USER_WEBGPU');
  assert.match(hw.verdictSummary, /NO-GO/i);
});

test('P1 & P3 Bundled CC0 3D GLB assets and manifest.json exist on disk, match SHA-256 hashes, record source OBJ SHA-256 + IP distinction, and contain valid artist-authored geometry', () => {
  const rootDir = process.cwd();
  const manifestPath = path.join(rootDir, 'public', 'ar-assets', '3d', 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'Expected public/ar-assets/3d/manifest.json on disk');

  const manifestJson = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
    rejectedPrototypes?: Array<{ id: string; reason: string }>;
    assets: Array<{
      id: string;
      sha256: string;
      sourceObjSha256: string;
      fileSizeBytes: number;
      triangleCount: number;
      meshLicense: string;
      characterIpNotice: string;
    }>;
  };
  assert.equal(manifestJson.assets.length, BUNDLED_3D_HAIR_ASSETS.length);
  assert.ok(BUNDLED_3D_HAIR_ASSETS.length >= 2);
  assert.ok(
    manifestJson.rejectedPrototypes?.some((p) => p.id === 'gojo-procedural-bezier-spikes-v0'),
    'Expected rejected procedural Bezier prototype to be explicitly documented in manifest.json'
  );

  // Verify character lookup maps Satoru Gojo to the artist-authored culturalibre_hair_06 CC0 mesh
  const gojoAsset = getBundled3DHairForCharacter('satoru-gojo');
  assert.ok(gojoAsset, 'Expected satoru-gojo to resolve to a bundled 3D GLB');
  assert.equal(gojoAsset.id, 'gojo-stylized-white-v1');
  assert.equal(gojoAsset.assetOriginType, 'artist_authored_cc0_mesh');
  assert.equal(gojoAsset.isSculptedAnimeMesh, true);
  assert.match(gojoAsset.meshLicense, /CC0 1\.0/i);
  assert.match(gojoAsset.characterIpNotice, /NOT third-party fictional character/i);

  for (const asset of BUNDLED_3D_HAIR_ASSETS) {
    const filePath = path.join(rootDir, 'public', asset.url.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing bundled GLB file: ${filePath}`);
    const bytes = fs.readFileSync(filePath);
    const actualSha = crypto.createHash('sha256').update(bytes).digest('hex');

    assert.equal(bytes.byteLength, asset.fileSizeBytes, `Byte length mismatch for ${asset.id}`);
    assert.equal(actualSha, asset.sha256, `SHA-256 mismatch for ${asset.id}`);
    assert.match(asset.sourceObjSha256, /^[0-9a-f]{64}$/, `Expected full 64-char source OBJ SHA-256 for ${asset.id}`);

    const manifestEntry = manifestJson.assets.find((m) => m.id === asset.id);
    assert.ok(manifestEntry, `Missing manifest entry for ${asset.id}`);
    assert.equal(manifestEntry.sha256, actualSha);
    assert.equal(manifestEntry.sourceObjSha256, asset.sourceObjSha256);

    const parsed = inspectGlbBinary(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    assert.equal(parsed.valid, true, `Invalid GLB binary for ${asset.id}: ${parsed.error}`);
    assert.equal(parsed.magic, 'glTF');
    assert.equal(parsed.version, 2);
    assert.equal(parsed.hasPosition, true);
    assert.equal(parsed.hasNormal, true);
    assert.equal(parsed.hasUV, true);
    assert.equal(parsed.imageCount, 2, `Expected albedo + normal textures in ${asset.id}`);
    assert.equal(parsed.materialDoubleSided, true);
    assert.equal(parsed.alphaMode, asset.isSculptedAnimeMesh ? 'OPAQUE' : 'MASK');
    assert.equal(parsed.triangleCount, asset.triangleCount);
  }
});

test('P4 Experimental Multi-Rate Keyframe Neural Pipeline measures localized ROI savings & cache hits honestly without claiming real-time neural execution', () => {
  assert.equal(MULTI_RATE_PIPELINE_STAGES.length, 6);

  const still = runMultiRateKeyframeSequenceExperiment({
    width: 200,
    height: 150,
    totalFrames: 1,
  });
  assert.equal(still.totalFrames, 1);
  assert.equal(still.keyframesExecuted, 1);
  assert.equal(still.maxProtectedLeakagePx, 0);
  assert.ok(still.meanPixelComputeSavingsPct > 40, `Expected ROI pixel savings > 40%, got ${still.meanPixelComputeSavingsPct}%`);
  assert.equal(still.inferenceEngine, 'LOCAL_PATCH_INPAINT_PROXY_NOT_REAL_MIGAN_WEIGHTS');
  assert.equal(still.claimsRealTimeNeuralReplacement, false);

  const moving = runMultiRateKeyframeSequenceExperiment({
    width: 200,
    height: 150,
    totalFrames: 24,
    keyframePoseThresholdPx: 6.5,
  });
  assert.equal(moving.totalFrames, 24);
  assert.ok(moving.keyframesExecuted < 10, `Expected <10 keyframes out of 24 frames, got ${moving.keyframesExecuted}`);
  assert.ok(moving.cacheHitRatePct >= 65, `Expected cache hit rate >= 65%, got ${moving.cacheHitRatePct}%`);
  assert.equal(moving.maxProtectedLeakagePx, 0);
  assert.equal(moving.claimsRealTimeNeuralReplacement, false);
});

test('P5 Independent Acceptance Gates A0-A7 never pass A6 on Software GL or A7 without human live webcam approval', () => {
  const containerGates = evaluateHair3DAcceptanceGates({
    assetLicenseVerified: true,
    assetAttributionSummary: 'CC0 1.0 Universal',
    glbValid: true,
    glbTriangleCount: 6856,
    glbHasUVs: true,
    glbTextureCount: 2,
    loadedInThreeJs: true,
    fullHairPipelineRenderMs: 14.2,
    occluderOnlyRenderMs: 4.1,
    fittingValidated: true,
    fittingSummary: 'Frontal + mirrored + pivot aligned',
    occlusionAndMaterialsVerified: true,
    materialSummary: 'Depth-only cranium + DoubleSide alphaTest + normalMap',
    multiAngleAnglesTested: [0, 32, 65],
    isSoftwareGl: true,
    targetGpuMeasuredMedianMs: null,
    humanLiveWebcamApproved: false,
  });

  const byId = Object.fromEntries(containerGates.map((g) => [g.id, g.status]));
  assert.equal(byId.A0, 'PASS');
  assert.equal(byId.A1, 'PASS');
  assert.equal(byId.A2, 'PASS');
  assert.equal(byId.A3, 'PASS');
  assert.equal(byId.A4, 'PASS');
  assert.equal(byId.A5, 'PASS');
  assert.equal(byId.A6, 'PENDING_TARGET_GPU');
  assert.equal(byId.A7, 'PENDING_HUMAN_QA');

  // Even if targetGpuMeasuredMedianMs is fast, isSoftwareGl=true MUST keep A6 PENDING_TARGET_GPU
  const cheatCheck = evaluateHair3DAcceptanceGates({
    assetLicenseVerified: true,
    assetAttributionSummary: 'CC0',
    glbValid: true,
    glbTriangleCount: 3344,
    glbHasUVs: true,
    glbTextureCount: 2,
    loadedInThreeJs: true,
    fullHairPipelineRenderMs: 2.0,
    occluderOnlyRenderMs: 0.8,
    fittingValidated: true,
    fittingSummary: 'ok',
    occlusionAndMaterialsVerified: true,
    materialSummary: 'ok',
    multiAngleAnglesTested: [0, 32, 65],
    isSoftwareGl: true,
    targetGpuMeasuredMedianMs: 2.0,
    humanLiveWebcamApproved: false,
  });
  assert.equal(cheatCheck.find((g) => g.id === 'A6')?.status, 'PENDING_TARGET_GPU');
});

test('P2 gpuBenchmarkTimer summarizes percentiles accurately and never certifies Software GL for 30 FPS hardware target', () => {
  const stats = summarizeBenchmarkSamples([10, 12, 14, 16, 18, 20, 22, 24, 26, 40]);
  assert.equal(stats.count, 10);
  assert.equal(stats.medianMs, 18);
  assert.equal(stats.worstMs, 40);

  // Software GL (SwiftShader) MUST NEVER certify 30 FPS even if latency looks low
  const swVerdict = evaluateHardware30FpsTarget({
    isSoftwareGl: true,
    webglRenderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))',
    frameCount: 300,
    gpuTimerAvailable: false,
    trackingMedianMs: 12,
    cpuSubmitMedianMs: 0.4,
    gpuExecMedianMs: null,
    compositingMedianMs: 1.2,
    totalFrameMedianMs: 14.5,
    totalFrameP95Ms: 19.8,
    totalFrameP99Ms: 22.1,
    totalFrameWorstMs: 25.0,
    droppedFramesOver33Ms: 0,
  });
  assert.equal(swVerdict.status, 'PENDING_TARGET_GPU');
  assert.equal(swVerdict.certifiedFor8GbIntegratedLaptop, false);

  // Fast isolated hardware timings are not sufficient for live certification
  const hwPass = evaluateHardware30FpsTarget({
    isSoftwareGl: false,
    webglRenderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)',
    frameCount: 300,
    gpuTimerAvailable: true,
    trackingMedianMs: 11.2,
    cpuSubmitMedianMs: 0.6,
    gpuExecMedianMs: 4.1,
    compositingMedianMs: 1.1,
    totalFrameMedianMs: 17.5,
    totalFrameP95Ms: 26.4,
    totalFrameP99Ms: 29.8,
    totalFrameWorstMs: 32.1,
    droppedFramesOver33Ms: 0,
  });
  assert.equal(hwPass.status, 'PENDING_TARGET_GPU');
  assert.equal(hwPass.certifiedFor8GbIntegratedLaptop, false);

  // Slow isolated timings also remain diagnostic, not a B2 verdict
  const hwFail = evaluateHardware30FpsTarget({
    isSoftwareGl: false,
    webglRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics 620)',
    frameCount: 300,
    gpuTimerAvailable: false,
    trackingMedianMs: 22,
    cpuSubmitMedianMs: 1.2,
    gpuExecMedianMs: null,
    compositingMedianMs: 2.0,
    totalFrameMedianMs: 31.0,
    totalFrameP95Ms: 41.2,
    totalFrameP99Ms: 48.0,
    totalFrameWorstMs: 55.0,
    droppedFramesOver33Ms: 74,
  });
  assert.equal(hwFail.status, 'PENDING_TARGET_GPU');
  assert.equal(hwFail.certifiedFor8GbIntegratedLaptop, false);
});

test('P4 Opt-In MI-GAN ONNX harness enforces zero auto-downloads, MIT vs GPL-3.0 separation, and never claims neural replacement without verified execution', () => {
  assert.equal(MIGAN_ONNX_SPEC.autoDownload, false);
  assert.equal(MIGAN_ONNX_SPEC.paidApiCalls, 0);
  assert.match(MIGAN_ONNX_SPEC.codeLicense, /MIT/i);
  assert.match(MIGAN_ONNX_SPEC.weightsLicense, /MIT/i);
  assert.match(MIGAN_ONNX_SPEC.inpaintWebLicenseNote, /GPL-3\.0/i);

  const idle = evaluateMiganBenchmarkReadiness({
    fileName: null,
    fileSizeBytes: 0,
    webgpuAvailable: false,
    onnxRuntimeAvailable: false,
    measuredInferenceMs: null,
  });
  assert.equal(idle.status, 'AWAITING_OPT_IN_ONNX_FILE');
  assert.equal(idle.neuralReplacementVerified, false);

  const fileOnly = evaluateMiganBenchmarkReadiness({
    fileName: 'migan_pipeline_v2.onnx',
    fileSizeBytes: 29 * 1024 * 1024,
    webgpuAvailable: true,
    onnxRuntimeAvailable: false,
    measuredInferenceMs: null,
  });
  assert.equal(fileOnly.status, 'FILE_SELECTED_RUNTIME_OR_EVIDENCE_MISSING');
  assert.equal(fileOnly.neuralReplacementVerified, false);
});







test('Einstein Native V2 maps only enabled mustache trait and keeps chin hair absent',()=>{
  const einstein=getCharacterById('albert-einstein')!;
  const dna=createDefaultDna(einstein);
  assert.equal(resolveNativeV2PresetForCharacter(einstein.id,false,dna),'einstein-mustache');
  assert.equal(resolveNativeV2PresetForCharacter(einstein.id,true,dna),'none');
  const config=FACIAL_HAIR_PRESETS['einstein-mustache'];
  assert.equal(config.regions.chin,0);assert.equal(config.regions.jawline,0);
  assert.ok(config.baseColorRgb[0]>150);
  let count=0;
  for(let y=0;y<96;y++)for(let x=0;x<96;x++){
    const field=evaluateFacialHairField((x+.5)/96,(y+.5)/96,config);
    if(field.density>0){assert.equal(field.region,'upperLip');count++;}
  }
  assert.ok(count>0);
});
