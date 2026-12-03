/**
 * P4 — Independent Quality Gates Registry.
 * Strictly separates each AR capability and verification domain so passing one gate
 * (e.g., unit tests or facial hair UV exclusion) NEVER falsely marks another gate
 * (hardware GPU performance, full hairstyle replacement, or human visual review) as verified.
 */

import { evaluateLiveEvidence, type LiveBenchmarkEvidence, type LiveBenchmarkScope } from './liveBenchmarkEvidence';

export type QualityGateStatus =
  | 'pass_local_validation'
  | 'partial_foundation'
  | 'pending_hardware_gpu'
  | 'pending_human_review'
  | 'unsolved_realtime'
  | 'fail';

export type QualityGateId =
  | 'facial_hair_rendering'
  | 'hair_recoloring'
  | 'adaptive_wig_fitting'
  | 'volumetric_hair_rendering'
  | 'full_hairstyle_replacement'
  | 'target_hardware_performance'
  | 'human_visual_acceptance';

export interface QualityGateRecord {
  id: QualityGateId;
  title: string;
  status: QualityGateStatus;
  statusLabel: string;
  evidence: string;
  blocker: string | null;
}

export interface QualityGateInputs {
  isSoftwareWebGL: boolean;
  compositingAuditPassed: boolean | null;
  screenSpaceLipViolations: number | null;
  sustainedSamplesCompleted: number;
  sustainedHardwareMedianFps: number | null;
  workerOffloadActive: boolean;
  hairSegmenterReady: boolean;
  hairRecolorVerified: boolean;
  trumpWigRendered: boolean;
  runtimeRegressionPassed: boolean | null;
  humanQaPassedCount: number;
  humanQaTotalCount: number;
  liveEvidence?: LiveBenchmarkEvidence[];
  liveScope?: LiveBenchmarkScope;
}

export function evaluateQualityGates(inputs: QualityGateInputs): QualityGateRecord[] {
  const beardPassed =
    inputs.compositingAuditPassed === true &&
    inputs.screenSpaceLipViolations === 0;

  const hwPass =
    !inputs.isSoftwareWebGL && evaluateLiveEvidence(inputs.liveEvidence, inputs.liveScope).status === 'pass';

  const humanPass =
    inputs.humanQaTotalCount > 0 && inputs.humanQaPassedCount >= inputs.humanQaTotalCount;

  return [
    {
      id: 'facial_hair_rendering',
      title: '1. Facial Hair Rendering (Native V2)',
      status: beardPassed ? 'pass_local_validation' : 'partial_foundation',
      statusLabel: beardPassed ? 'LOCAL PASS (NEEDS HUMAN QA)' : 'IN VALIDATION',
      evidence:
        inputs.compositingAuditPassed === true
          ? `G2 Identity PASS; screen-space lip violations: ${inputs.screenSpaceLipViolations ?? 'not run yet'}.`
          : 'Run G2 Identity & Screen-Space Lip Audit to record evidence.',
      blocker: humanPass
        ? null
        : 'Requires live human visual verification across speaking, smiling, yaw/pitch/roll (Gate 7).',
    },
    {
      id: 'hair_recoloring',
      title: '2. Hair Recoloring (Soft Mask + Luminance Preservation)',
      status:
        inputs.hairSegmenterReady && inputs.hairRecolorVerified
          ? 'pass_local_validation'
          : 'partial_foundation',
      statusLabel:
        inputs.hairSegmenterReady && inputs.hairRecolorVerified
          ? 'FOUNDATION PASS (NEEDS HUMAN QA)'
          : 'FOUNDATION READY',
      evidence: inputs.hairSegmenterReady
        ? 'MediaPipe Selfie Multiclass confidence mask + temporal EMA smoothing + luminance-preserving WebGL recolor shader active.'
        : 'Hair segmenter initialized on demand when Hair Engine Lab is opened.',
      blocker: 'Requires live human review across dark/light/curly hair & backlit rooms.',
    },
    {
      id: 'adaptive_wig_fitting',
      title: '3. Adaptive Wig Fitting (Trump Comb-Over Recovery)',
      status: 'fail',
      statusLabel: 'FAILED_HUMAN_VISUAL_QA',
      evidence:
        'Demoted from Studio Reference after physical webcam failure. Replaced with decontaminated 3-layer 2.5D asymmetric comb-over (0% green/white fringe) + 15 independent anatomical fitting sliders in AR Lab.',
      blocker:
        'Awaiting live physical webcam human sign-off. Multi-layer 2.5D overlays cannot erase protruding natural dark hair without real-time scalp/background inpainting.',
    },
    {
      id: 'volumetric_hair_rendering',
      title: '4. Volumetric Hair Rendering',
      status: 'partial_foundation',
      statusLabel: 'MULTI-LAYER SHELLS ONLY (NOT FULL VOLUMETRIC)',
      evidence:
        '4-layer procedural strand shells with tangent micro-normals and anisotropic highlight modulation.',
      blocker:
        'True per-strand 3D hair physics, self-shadowing deep opacity maps, and multi-view volumetric strand geometry exceed 8 GB integrated-GPU WebGL budgets.',
    },
    {
      id: 'full_hairstyle_replacement',
      title: '5. Full Hairstyle Replacement',
      status: 'unsolved_realtime',
      statusLabel: 'UNSOLVED IN REAL-TIME',
      evidence:
        'Hair segmentation + wig cards can recolor or overlay larger silhouettes, NOT erase long natural hair and reconstruct hidden ears/scalp/background.',
      blocker:
        'Requires real-time neural video inpainting or clean background plate capture; Iconify uses Gemini AI Enhance for post-capture photoreal hairstyle replacement.',
    },
    {
      id: 'target_hardware_performance',
      title: '6. Target Hardware Performance (>=300 frames × 3 repeats)',
      status: hwPass ? 'pass_local_validation' : 'pending_hardware_gpu',
      statusLabel: inputs.isSoftwareWebGL
        ? 'BLOCKED — SWIFTSHADER ONLY'
        : hwPass
          ? 'HARDWARE BENCHMARK PASS'
          : 'PENDING 300×3 HARDWARE RUN',
      evidence: inputs.isSoftwareWebGL
        ? `Running on Software WebGL (SwiftShader). Samples: ${inputs.sustainedSamplesCompleted}. Worker offload: ${inputs.workerOffloadActive ? 'active' : 'main-thread'}.`
        : `Diagnostic samples: ${inputs.sustainedSamplesCompleted}; ${evaluateLiveEvidence(inputs.liveEvidence, inputs.liveScope).reason}. Diagnostic FPS cannot certify live performance.`,
      blocker: inputs.isSoftwareWebGL
        ? 'SwiftShader software rendering cannot certify target hardware (8 GB RAM / integrated GPU). Run 300×3 sustained suite on physical hardware.'
        : hwPass
          ? null
          : 'Requires three matching physical-camera B2 repeats and a five-minute stability run; lab fixture results do not qualify.',
    },
    {
      id: 'human_visual_acceptance',
      title: '7. Human Visual Acceptance (G7)',
      status: humanPass ? 'pass_local_validation' : 'pending_human_review',
      statusLabel: humanPass
        ? `SIGNED OFF (${inputs.humanQaPassedCount}/${inputs.humanQaTotalCount})`
        : `PENDING HUMAN REVIEW (${inputs.humanQaPassedCount}/${inputs.humanQaTotalCount})`,
      evidence: `${inputs.humanQaPassedCount} of ${inputs.humanQaTotalCount} live webcam scenarios signed off by human reviewer.`,
      blocker: humanPass
        ? null
        : 'Cannot be automated. Must be visually evaluated on real webcam across speech, smile, mouth open, yaw/pitch/roll, glasses, and varying lighting.',
    },
  ];
}
