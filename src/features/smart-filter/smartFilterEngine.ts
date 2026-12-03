/**
 * Smart Filter Engine — Per-Trait Rendering Capability Registry & Resolver.
 *
 * Extends Iconify's ARProvider + CharacterDNA architecture so each trait declares:
 * - Supported rendering modes
 * - Compatibility requirements
 * - Known limitations
 * - Asset dependencies
 * - Deterministic fallback strategy
 *
 * CRITICAL DISCIPLINE:
 * - Never silently invokes paid / generative AI APIs.
 * - Explicitly separates real-time local LIVE COSPLAY from post-capture still-image AI COSPLAY.
 * - Never marks unverified or missing-asset modes as production-ready.
 */

import type { CharacterDNA, CharacterPreset } from '../../types/iconify';

export type SmartRenderingMode =
  | 'facial_surface_v2'
  | 'rigid_3d_accessory'
  | 'hair_recoloring'
  | 'adaptive_2_5d_hair'
  | 'authored_3d_hair_glb'
  | 'generative_still_ai';

export type SmartTraitId =
  | 'facial_hair'
  | 'eyewear_accessory'
  | 'hair_color'
  | 'hair_style'
  | 'outfit_scene';

export type ExperienceMode = 'live_cosplay' | 'ai_cosplay';

export interface SmartTraitCapabilitySpec {
  traitId: SmartTraitId;
  label: string;
  labelVi: string;
  supportedModes: SmartRenderingMode[];
  realtimeCapable: boolean;
  compatibilityRequirements: string[];
  knownLimitations: string[];
  assetDependencies: string[];
  fallbackStrategy: string;
}

export interface RuntimeFilterCapabilities {
  webgl2Available: boolean;
  classicWorkerActive: boolean;
  hairSegmentationReady: boolean;
  authoredGlbHairLoaded: boolean;
  cleanPlateCalibrated: boolean;
  /** True only when user explicitly triggers post-capture AI Cosplay (never auto-invoked live). */
  allowPostCaptureAi: boolean;
  /** Natural hair overhang fraction [0..1] from hair segmenter (0 = compatible short hair). */
  naturalHairOverhang: number;
}

export interface ResolvedTraitPlan {
  traitId: SmartTraitId;
  label: string;
  labelVi: string;
  activeInDna: boolean;
  selectedMode: SmartRenderingMode | 'disabled';
  status:
    | 'live_ready'
    | 'live_conditional'
    | 'blocked_qa_or_asset'
    | 'post_capture_ai_only'
    | 'inactive';
  reason: string;
  fallbackUsed: boolean;
  neverAutoInvokesPaidAi: true;
  spec: SmartTraitCapabilitySpec;
}

export interface SmartFilterPlan {
  characterId: string;
  experienceMode: ExperienceMode;
  characterQaStatus: string;
  resolvedTraits: ResolvedTraitPlan[];
  liveCompatibleCount: number;
  aiRecommendedTraits: SmartTraitId[];
  summaryNote: string;
  /** Hard invariant: live resolution never triggers generative image API calls. */
  invokesPaidAiAutomatically: false;
}

export const SMART_TRAIT_CAPABILITY_REGISTRY: Record<SmartTraitId, SmartTraitCapabilitySpec> = {
  facial_hair: {
    traitId: 'facial_hair',
    label: 'Facial Hair Surface',
    labelVi: 'Bề mặt râu (UV Mesh)',
    supportedModes: ['facial_surface_v2', 'adaptive_2_5d_hair', 'generative_still_ai'],
    realtimeCapable: true,
    compatibilityRequirements: [
      'MediaPipe 468+ face landmarks',
      'WebGL2 context for Native V2 FacialHairRenderer (fallback: Canvas2D anatomical stubble)',
    ],
    knownLimitations: [
      'Cannot remove thick existing dark natural beard without generative inpainting.',
      'Requires human visual QA across speech, smiling, and yaw turns (Gate 7).',
    ],
    assetDependencies: ['Canonical MediaPipe UV LUT', 'Procedural 7-region strand/normal textures'],
    fallbackStrategy: 'Degrade from Native V2 WebGL2 FacialHairRenderer to Legacy Canvas2D anatomical stubble; never invoke paid AI silently.',
  },
  eyewear_accessory: {
    traitId: 'eyewear_accessory',
    label: 'Rigid 3D/2.5D Accessories',
    labelVi: 'Phụ kiện cứng (Kính / Băng mắt / Mũ)',
    supportedModes: ['rigid_3d_accessory', 'generative_still_ai'],
    realtimeCapable: true,
    compatibilityRequirements: [
      'MediaPipe eye/bridge/temple landmarks + 3D head yaw/pitch/roll estimate',
    ],
    knownLimitations: [
      'Extreme yaw (>38°) can clip temple arms without full ear depth mesh.',
      'Physical eyeglasses worn by user may overlap virtual eyewear.',
    ],
    assetDependencies: ['Decontaminated transparent WebP/SVG accessory sprite or rigid GLB mesh'],
    fallbackStrategy: 'Lock to eye-bridge & temple anchors with yaw foreshortening; hide cleanly on tracking loss.',
  },
  hair_color: {
    traitId: 'hair_color',
    label: 'Natural Hair Recoloring',
    labelVi: 'Nhuộm màu tóc thật (Soft Mask)',
    supportedModes: ['hair_recoloring', 'generative_still_ai'],
    realtimeCapable: true,
    compatibilityRequirements: [
      'MediaPipe Selfie Multiclass hair segmentation mask (16.4 MB TFLite)',
      'Temporal mask smoothing + face-skin protection',
    ],
    knownLimitations: [
      'Preserves user natural hair shape only — does NOT change hairstyle silhouette.',
      'Jet-black hair shifted to platinum blonde can lose contrast in dim rooms.',
    ],
    assetDependencies: ['selfie_multiclass_256x256.tflite (Apache 2.0)'],
    fallbackStrategy: 'If hair segmenter is unavailable, skip live recoloring cleanly rather than tinting background/face.',
  },
  hair_style: {
    traitId: 'hair_style',
    label: 'Hairstyle Silhouette',
    labelVi: 'Kiểu dáng mái tóc',
    supportedModes: [
      'authored_3d_hair_glb',
      'adaptive_2_5d_hair',
      'hair_recoloring',
      'generative_still_ai',
    ],
    realtimeCapable: true,
    compatibilityRequirements: [
      'Short/compatible natural hair (overhang < 30%) for 2.5D/3D overlay without protrusion',
      'Optional authored .glb hair-card asset for 3D mode (not bundled by default)',
      'Fixed-webcam clean plate (Experimental A) only removes outer background-overhanging hair',
    ],
    knownLimitations: [
      'Overlaying a 2.5D or 3D wig CANNOT erase thick/long natural hair covering forehead, ears, or shoulders.',
      'Donald Trump comb-over remains FAILED_HUMAN_VISUAL_QA pending physical webcam acceptance.',
      'Full photoreal hairstyle replacement requires post-capture AI Cosplay (Gemini still image).',
    ],
    assetDependencies: [
      'Decontaminated multi-layer WebP (0% halo) OR user-supplied authored GLB hair cards',
    ],
    fallbackStrategy:
      'Use authored 3D GLB if explicitly loaded; else multi-layer 2.5D overlay with honest overhang compatibility warning; suggest explicit post-capture AI Cosplay when natural hair overhang >= 30%.',
  },
  outfit_scene: {
    traitId: 'outfit_scene',
    label: 'Costume, Lighting & Background',
    labelVi: 'Trang phục & Bối cảnh điện ảnh',
    supportedModes: ['generative_still_ai'],
    realtimeCapable: false,
    compatibilityRequirements: [
      'Explicit user capture + user-initiated AI Cosplay request (still image only)',
    ],
    knownLimitations: [
      'Not a real-time camera AR effect; operates exclusively on captured still photos.',
    ],
    assetDependencies: ['User captured frame + CharacterDNA prompt traits + server-side Gemini API'],
    fallbackStrategy: 'Disabled during Live Cosplay; transitions seamlessly to AI Cosplay post-capture using the same CharacterDNA.',
  },
};

export const DEFAULT_RUNTIME_CAPABILITIES: RuntimeFilterCapabilities = {
  webgl2Available: false,
  classicWorkerActive: false,
  hairSegmentationReady: false, // Unknown is not ready.
  authoredGlbHairLoaded: false,
  cleanPlateCalibrated: false,
  allowPostCaptureAi: false,
  naturalHairOverhang: 0,
};

/**
 * Pure deterministic per-trait rendering resolver.
 * Never triggers paid AI generation automatically.
 */
export function resolveSmartFilterPlan(params: {
  preset: CharacterPreset;
  dna: CharacterDNA;
  experienceMode: ExperienceMode;
  capabilities: RuntimeFilterCapabilities;
  manualOverrides?: Partial<Record<SmartTraitId, SmartRenderingMode>>;
}): SmartFilterPlan {
  const { preset, dna, experienceMode, capabilities, manualOverrides } = params;
  const traits = dna.traits;

  const hasFacialHair = Boolean(traits.beard?.enabled || traits.mustache?.enabled);
  const hasAccessory = Boolean(
    traits.glasses?.enabled ||
      traits.headwear?.enabled ||
      traits.accessories?.enabled ||
      traits.facial_markings?.enabled
  );
  const hasHairColor = Boolean(traits.hair_color?.enabled);
  const hasHairStyle = Boolean(traits.hair_shape?.enabled);
  const hasOutfitOrScene = Boolean(
    traits.outfit?.enabled || traits.background?.enabled || traits.lighting?.enabled
  );

  const resolvedTraits: ResolvedTraitPlan[] = [];
  const aiRecommendedTraits: SmartTraitId[] = [];

  // 1. Facial Hair
  {
    const spec = SMART_TRAIT_CAPABILITY_REGISTRY.facial_hair;
    if (!hasFacialHair) {
      resolvedTraits.push({
        traitId: 'facial_hair',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: false,
        selectedMode: 'disabled',
        status: 'inactive',
        reason: 'Facial hair trait disabled in Character DNA.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else if (experienceMode === 'ai_cosplay') {
      resolvedTraits.push({
        traitId: 'facial_hair',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'generative_still_ai',
        status: 'post_capture_ai_only',
        reason: 'Queued for user-initiated post-capture AI Cosplay still generation.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else {
      const requested = manualOverrides?.facial_hair;
      const useV2 =
        capabilities.webgl2Available &&
        (requested === undefined || requested === 'facial_surface_v2');
      resolvedTraits.push({
        traitId: 'facial_hair',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: useV2 ? 'facial_surface_v2' : 'adaptive_2_5d_hair',
        status: useV2 ? 'live_ready' : 'live_conditional',
        reason: useV2
          ? 'Native V2 WebGL2 canonical UV FacialHairRenderer active locally.'
          : 'WebGL2 unavailable or Legacy override selected; falling back to Canvas2D anatomical stubble.',
        fallbackUsed: !useV2,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    }
  }

  // 2. Rigid Accessories
  {
    const spec = SMART_TRAIT_CAPABILITY_REGISTRY.eyewear_accessory;
    if (!hasAccessory) {
      resolvedTraits.push({
        traitId: 'eyewear_accessory',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: false,
        selectedMode: 'disabled',
        status: 'inactive',
        reason: 'No eyewear/headgear accessory enabled in Character DNA.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else if (experienceMode === 'ai_cosplay') {
      resolvedTraits.push({
        traitId: 'eyewear_accessory',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'generative_still_ai',
        status: 'post_capture_ai_only',
        reason: 'Will be synthesized with matched reflections in post-capture AI Cosplay.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else {
      resolvedTraits.push({
        traitId: 'eyewear_accessory',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'rigid_3d_accessory',
        status: 'live_ready',
        reason: 'Head-pose-tracked rigid accessory anchor active locally.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    }
  }

  // 3. Hair Color
  {
    const spec = SMART_TRAIT_CAPABILITY_REGISTRY.hair_color;
    if (!hasHairColor) {
      resolvedTraits.push({
        traitId: 'hair_color',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: false,
        selectedMode: 'disabled',
        status: 'inactive',
        reason: 'Hair color trait disabled in Character DNA.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else if (experienceMode === 'ai_cosplay') {
      resolvedTraits.push({
        traitId: 'hair_color',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'generative_still_ai',
        status: 'post_capture_ai_only',
        reason: 'Applied during explicit post-capture AI Cosplay still generation.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else if (capabilities.hairSegmentationReady) {
      resolvedTraits.push({
        traitId: 'hair_color',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'hair_recoloring',
        status: 'live_ready',
        reason: 'Luminance-preserving soft hair-mask recoloring ready locally.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else {
      resolvedTraits.push({
        traitId: 'hair_color',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'disabled',
        status: 'blocked_qa_or_asset',
        reason: 'Hair segmenter not active; skipping live recoloring to avoid face/background tinting.',
        fallbackUsed: true,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    }
  }

  // 4. Hairstyle Silhouette
  {
    const spec = SMART_TRAIT_CAPABILITY_REGISTRY.hair_style;
    const isFailedQa = preset.qaStatus === 'FAILED_HUMAN_VISUAL_QA';
    const highOverhang = capabilities.naturalHairOverhang >= 0.3;

    if (!hasHairStyle) {
      resolvedTraits.push({
        traitId: 'hair_style',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: false,
        selectedMode: 'disabled',
        status: 'inactive',
        reason: 'Hairstyle silhouette trait disabled in Character DNA.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else if (experienceMode === 'ai_cosplay') {
      resolvedTraits.push({
        traitId: 'hair_style',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'generative_still_ai',
        status: 'post_capture_ai_only',
        reason: 'Full photoreal hairstyle replacement (erases original hair cleanly on captured still).',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else {
      const requested = manualOverrides?.hair_style;
      if (requested === 'authored_3d_hair_glb' && !capabilities.authoredGlbHairLoaded) {
        aiRecommendedTraits.push('hair_style');
        resolvedTraits.push({
          traitId: 'hair_style',
          label: spec.label,
          labelVi: spec.labelVi,
          activeInDna: true,
          selectedMode: 'adaptive_2_5d_hair',
          status: 'blocked_qa_or_asset',
          reason:
            'Authored 3D GLB hair asset not loaded; falling back to multi-layer 2.5D overlay (cannot erase protruding natural hair).',
          fallbackUsed: true,
          neverAutoInvokesPaidAi: true,
          spec,
        });
      } else if (capabilities.authoredGlbHairLoaded && requested !== 'adaptive_2_5d_hair') {
        if (highOverhang) aiRecommendedTraits.push('hair_style');
        resolvedTraits.push({
          traitId: 'hair_style',
          label: spec.label,
          labelVi: spec.labelVi,
          activeInDna: true,
          selectedMode: 'authored_3d_hair_glb',
          status: highOverhang ? 'live_conditional' : 'live_ready',
          reason: highOverhang
            ? 'Authored 3D GLB hair cards active, but natural hair overhang >= 30% will still protrude; AI Cosplay recommended for full replacement.'
            : 'Authored 3D GLB hair cards + depth-occluding scalp proxy active locally.',
          fallbackUsed: false,
          neverAutoInvokesPaidAi: true,
          spec,
        });
      } else {
        if (highOverhang || isFailedQa) {
          aiRecommendedTraits.push('hair_style');
        }
        resolvedTraits.push({
          traitId: 'hair_style',
          label: spec.label,
          labelVi: spec.labelVi,
          activeInDna: true,
          selectedMode: 'adaptive_2_5d_hair',
          status: isFailedQa
            ? 'blocked_qa_or_asset'
            : highOverhang
              ? 'live_conditional'
              : 'live_conditional',
          reason: isFailedQa
            ? 'Multi-layer 2.5D hair overlay is currently FAILED_HUMAN_VISUAL_QA; use post-capture AI Cosplay for seamless hairstyle replacement.'
            : highOverhang
              ? `Natural hair overhang (${Math.round(capabilities.naturalHairOverhang * 100)}%) exceeds 2.5D overlay envelope; do not scale wig upward — use post-capture AI Cosplay.`
              : 'Adaptive 2.5D hair overlay active locally (overlay only — does not erase original hair; pending individual webcam QA).',
          fallbackUsed: false,
          neverAutoInvokesPaidAi: true,
          spec,
        });
      }
    }
  }

  // 5. Outfit & Scene (strictly post-capture AI Cosplay)
  {
    const spec = SMART_TRAIT_CAPABILITY_REGISTRY.outfit_scene;
    if (!hasOutfitOrScene) {
      resolvedTraits.push({
        traitId: 'outfit_scene',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: false,
        selectedMode: 'disabled',
        status: 'inactive',
        reason: 'Outfit & scene traits disabled in Character DNA.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    } else {
      aiRecommendedTraits.push('outfit_scene');
      resolvedTraits.push({
        traitId: 'outfit_scene',
        label: spec.label,
        labelVi: spec.labelVi,
        activeInDna: true,
        selectedMode: 'generative_still_ai',
        status: 'post_capture_ai_only',
        reason:
          experienceMode === 'live_cosplay'
            ? 'Not supported in real-time AR; preserved in Character DNA for explicit post-capture AI Cosplay.'
            : 'Ready for user-initiated post-capture AI Cosplay still generation.',
        fallbackUsed: false,
        neverAutoInvokesPaidAi: true,
        spec,
      });
    }
  }

  const liveCompatibleCount = resolvedTraits.filter(
    (t) => t.activeInDna && t.selectedMode !== 'generative_still_ai' && t.selectedMode !== 'disabled'
  ).length;

  const qaStatus = preset.qaStatus || 'PENDING_HUMAN_QA';
  const summaryNote =
    experienceMode === 'ai_cosplay'
      ? 'AI COSPLAY mode: full hairstyle, outfit, and scene synthesis runs strictly on captured still photos after explicit user action.'
      : aiRecommendedTraits.length > 0
        ? `LIVE COSPLAY active locally (${liveCompatibleCount} real-time traits). Full hairstyle/costume replacement requires explicit post-capture AI Cosplay.`
        : `LIVE COSPLAY active locally (${liveCompatibleCount} real-time traits, 0 AI calls).`;

  return {
    characterId: preset.id,
    experienceMode,
    characterQaStatus: qaStatus,
    resolvedTraits,
    liveCompatibleCount,
    aiRecommendedTraits,
    summaryNote,
    invokesPaidAiAutomatically: false,
  };
}
