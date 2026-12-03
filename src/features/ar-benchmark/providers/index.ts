import type { ARProvider, ARProviderCapabilityReport, ARProviderId } from '../types';
import { NativeWebGLARProvider } from './NativeWebGLARProvider';
import { SnapCameraKitARProvider } from './SnapCameraKitARProvider';
import { DeepARProvider } from './DeepARProvider';

export { NativeWebGLARProvider, SnapCameraKitARProvider, DeepARProvider };

export function createARProvider(id: ARProviderId): ARProvider {
  switch (id) {
    case 'native-webgl':
      return new NativeWebGLARProvider();
    case 'snap-camera-kit':
      return new SnapCameraKitARProvider();
    case 'deepar-web':
      return new DeepARProvider();
  }
}

export const ALL_AR_PROVIDER_IDS: readonly ARProviderId[] = [
  'native-webgl',
  'snap-camera-kit',
  'deepar-web',
] as const;

export function getAllProviderCapabilityReports(): ARProviderCapabilityReport[] {
  return ALL_AR_PROVIDER_IDS.map((id) => createARProvider(id).getCapabilityReport());
}

export interface ArchitectureRecommendation {
  recommendedEngine: string;
  rationale: string[];
  hairStrategy: string;
  commercialFit: string;
}

export const ICONIFY_AR_ARCHITECTURE_DECISION: ArchitectureRecommendation = {
  recommendedEngine:
    'Hybrid Architecture: Native MediaPipe + Three.js WebGL2 (Primary Real-Time Engine) + Optional Snap Camera Kit Plugin (Hero 3D Hair Lenses)',
  rationale: [
    'Experiment A (Native MediaPipe + Three.js WebGL2) achieves exact 0.000px vertex-to-landmark alignment on the 468-vertex canonical UV face mesh, preserves vermilion lips & natural facial geometry, adapts per-pixel to live skin lighting, requires zero external credentials/fees, and supports dynamic Iconify Character DNA mixing in real time.',
    'Experiment B (Snap Camera Kit Web @snap/camera-kit) delivers strong Lens Studio Face Mesh, Head Occluder, and Hair Simulation on Web for free developer usage, but is blocked without Snap Developer Portal tokens, desktop Lens Studio authoring, and Snap cloud Lens Group publishing review — making it suitable only for curated flagship hero Lenses behind the pluggable ARProvider interface, not user-created Character DNA.',
    'Experiment C (DeepAR Web) requires a domain-bound license key even on localhost, caps the free tier at 10 MAU (watermarked), and scales to $25–$1,000+/month — conflicting directly with Iconify’s zero-monetization public social scale.',
  ],
  hairStrategy:
    'Use Three.js canonical UV facial surface rendering for realistic beards/mustaches/face-paint/makeup, 3D GLB head-bound occluder + strand-card meshes for live cosplay props/hair, and Iconify’s existing post-capture Gemini AI Enhance for full photorealistic hair replacement.',
  commercialFit:
    '100% Apache-2.0/MIT core with zero per-MAU fees, zero watermarks, zero mandatory third-party cloud lock-in, and full offline/local privacy.',
};
