/**
 * P5 — Independent 3D Hair Acceptance Gates (A0–A7).
 *
 * STRICT HONESTY RULES:
 * - Each gate A0..A7 is evaluated independently; no gate can hide another.
 * - A6 (Target hardware performance) NEVER marks PASS on Software GL (SwiftShader).
 * - A7 (Human live webcam visual acceptance) NEVER marks PASS from automated screenshots.
 */

import { evaluateLiveEvidence, type LiveBenchmarkEvidence, type LiveBenchmarkScope } from '../ar-benchmark/liveBenchmarkEvidence';

export type AcceptanceGateStatus = 'PASS' | 'FAIL' | 'PENDING_EVIDENCE' | 'PENDING_TARGET_GPU' | 'PENDING_HUMAN_QA';

export interface Hair3DAcceptanceGate {
  id: 'A0' | 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7';
  title: string;
  status: AcceptanceGateStatus;
  evidence: string;
  blockerNote: string | null;
}

export interface Hair3DAcceptanceInput {
  /** A0: Verified CC0 / CC-BY redistributable asset with manifest provenance */
  assetLicenseVerified: boolean;
  assetAttributionSummary: string;
  /** A1: Valid glTF 2.0 .glb binary with actual hair geometry, UVs, and textures */
  glbValid: boolean;
  glbTriangleCount: number;
  glbHasUVs: boolean;
  glbTextureCount: number;
  /** A2: Loaded & rendered in Three.js WebGL2 with non-zero hair triangles */
  loadedInThreeJs: boolean;
  fullHairPipelineRenderMs: number | null;
  occluderOnlyRenderMs: number | null;
  /** A3: Tracked geometric fitting validated (frontal, mirror, scale, hairline) */
  fittingValidated: boolean;
  fittingSummary: string;
  /** A4: Cranial depth occlusion + alpha-card/normal materials + ambient lighting verified */
  occlusionAndMaterialsVerified: boolean;
  materialSummary: string;
  /** A5: Automated multi-angle visual testing completed (frontal, 3/4, side, mirrored) */
  multiAngleAnglesTested: number[];
  /** A6: Target hardware GPU performance (never PASS on SwiftShader!) */
  isSoftwareGl: boolean;
  targetGpuMeasuredMedianMs: number | null;
  liveEvidence?: LiveBenchmarkEvidence[];
  liveScope?: LiveBenchmarkScope;
  /** A7: Human live physical webcam acceptance */
  humanLiveWebcamApproved: boolean;
}

export function evaluateHair3DAcceptanceGates(
  input: Hair3DAcceptanceInput
): Hair3DAcceptanceGate[] {
  const a0Pass = input.assetLicenseVerified;
  const a1Pass =
    input.glbValid && input.glbTriangleCount >= 500 && input.glbHasUVs && input.glbTextureCount >= 1;
  const a2Pass =
    input.loadedInThreeJs &&
    input.fullHairPipelineRenderMs !== null &&
    input.fullHairPipelineRenderMs > 0;
  const a3Pass = a2Pass && input.fittingValidated;
  const a4Pass = a2Pass && input.occlusionAndMaterialsVerified;
  const a5Pass =
    a2Pass &&
    input.multiAngleAnglesTested.length >= 3 &&
    input.multiAngleAnglesTested.some((a) => Math.abs(a) <= 5) &&
    input.multiAngleAnglesTested.some((a) => Math.abs(a) >= 25 && Math.abs(a) <= 45) &&
    input.multiAngleAnglesTested.some((a) => Math.abs(a) >= 55);

  const liveVerdict = evaluateLiveEvidence(input.liveEvidence, input.liveScope);
  const a6Status: AcceptanceGateStatus = input.isSoftwareGl ? 'PENDING_TARGET_GPU'
    : liveVerdict.status === 'pass' ? 'PASS'
    : liveVerdict.status === 'fail' ? 'FAIL' : 'PENDING_TARGET_GPU';

  const a7Status: AcceptanceGateStatus = input.humanLiveWebcamApproved
    ? 'PASS'
    : 'PENDING_HUMAN_QA';

  return [
    {
      id: 'A0',
      title: 'Legally Usable Asset Acquired',
      status: a0Pass ? 'PASS' : 'FAIL',
      evidence: a0Pass
        ? input.assetAttributionSummary
        : 'No verified CC0/CC-BY asset manifest present.',
      blockerNote: a0Pass ? null : 'Acquire a redistributable CC0/CC-BY 3D hairstyle.',
    },
    {
      id: 'A1',
      title: 'Valid GLB with Actual Hairstyle Geometry',
      status: a1Pass ? 'PASS' : 'FAIL',
      evidence: a1Pass
        ? `Valid glTF 2.0 binary (${input.glbTriangleCount.toLocaleString()} tris, UVs=true, ${input.glbTextureCount} embedded textures).`
        : 'GLB failed header/UV/triangle/texture validation.',
      blockerNote: a1Pass ? null : 'Convert valid hair mesh/cards with UVs & textures to .glb.',
    },
    {
      id: 'A2',
      title: 'Hair Loaded & Rendered in Three.js WebGL2',
      status: a2Pass ? 'PASS' : 'FAIL',
      evidence: a2Pass
        ? `Full hair pipeline rendered (${input.fullHairPipelineRenderMs} ms vs occluder-only ${input.occluderOnlyRenderMs ?? 'N/A'} ms).`
        : 'No 3D hairstyle mesh rendered yet.',
      blockerNote: a2Pass ? null : 'Load bundled .glb into Authored3DHairRenderer.',
    },
    {
      id: 'A3',
      title: 'Tracked Geometric Fitting & Mirroring',
      status: a3Pass ? 'PASS' : 'PENDING_EVIDENCE',
      evidence: a3Pass ? input.fittingSummary : 'Head-bound scale/pivot/mirror alignment unverified.',
      blockerNote: a3Pass ? null : 'Verify head-bound transform, perspective, hairline, and mirror parity.',
    },
    {
      id: 'A4',
      title: 'Cranial Occlusion & Hair Material Quality',
      status: a4Pass ? 'PASS' : 'PENDING_EVIDENCE',
      evidence: a4Pass
        ? input.materialSummary
        : 'Depth-only cranial occlusion or alpha-card shading unverified.',
      blockerNote: a4Pass ? null : 'Enable depthWrite cranium proxy, alphaTest/DoubleSide cards, normal map, and ambient lighting.',
    },
    {
      id: 'A5',
      title: 'Multi-Angle Capture Coverage (not visual approval)',
      status: a5Pass ? 'PASS' : 'FAIL',
      evidence: a5Pass
        ? `Captured angles: ${input.multiAngleAnglesTested.map((a) => `${a}°`).join(', ')}. Coverage only; visual correctness unverified.`
        : `Incomplete angle coverage (${input.multiAngleAnglesTested.join(', ') || 'none'}).`,
      blockerNote: a5Pass ? null : 'Render frontal (0°), three-quarter (±32°), and side (±65°) views.',
    },
    {
      id: 'A6',
      title: 'Target Hardware Live AR Performance (B2)',
      status: a6Status,
      evidence: input.isSoftwareGl
        ? `Container runs Software GL (SwiftShader: ${input.fullHairPipelineRenderMs ?? 'N/A'} ms). Software GL cannot validate target GPU FPS.`
        : input.targetGpuMeasuredMedianMs !== null
          ? `Hardware GPU median full-hair render: ${input.targetGpuMeasuredMedianMs} ms.`
          : liveVerdict.reason,
      blockerNote:
        a6Status === 'PASS'
          ? null
          : 'Requires matching physical-camera B2 evidence; 16.6 ms render budget is a separate diagnostic.',
    },
    {
      id: 'A7',
      title: 'Human Live Webcam Visual Acceptance',
      status: a7Status,
      evidence: input.humanLiveWebcamApproved
        ? 'Approved by human reviewer on physical webcam.'
        : 'Pending human visual review on a physical webcam under real lighting & head turns.',
      blockerNote:
        a7Status === 'PASS'
          ? null
          : 'Requires manual human acceptance on live physical webcam (never auto-passed).',
    },
  ];
}
