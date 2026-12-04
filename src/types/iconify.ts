import type { ImageProviderId } from '../shared/imageProviders';

export type Language = 'vi' | 'en';
export type ThemeMode = 'light' | 'dark';

export type TransformComponent = 'hair' | 'beard' | 'mustache' | 'full_style' | 'bowler_hat';
export type TransformIntensity = 'natural' | 'iconic' | 'exaggerated';
export type TransformationLevel = 1 | 2 | 3;
export type VoteOption = 'very_similar' | 'somewhat_similar' | 'not_similar' | 'just_funny';

export type CharacterCategory =
  | 'famous_people'
  | 'anime_manga'
  | 'video_games'
  | 'cinema_fiction'
  | 'history_culture'
  | 'fantasy_original';

export type PostType =
  | 'ar_photo'
  | 'ai_cosplay'
  | 'fusion'
  | 'original'
  | 'before_after'
  | 'challenge'
  | 'preset_showcase';

export type FeedTab =
  | 'for_you'
  | 'following'
  | 'trending'
  | 'latest'
  | 'anime'
  | 'gaming'
  | 'historical'
  | 'original'
  | 'presets';

export type NavSection =
  | 'camera'
  | 'home'
  | 'explore'
  | 'create'
  | 'workshop'
  | 'arena'
  | 'leaderboard'
  | 'profile';

export type ReportReason =
  | 'impersonation'
  | 'harassment'
  | 'deceptive_political'
  | 'non_consensual'
  | 'other';

export type DnaTraitId =
  | 'hair_shape'
  | 'hair_color'
  | 'beard'
  | 'mustache'
  | 'eyebrows'
  | 'eye_color'
  | 'makeup'
  | 'facial_markings'
  | 'glasses'
  | 'headwear'
  | 'outfit'
  | 'armor'
  | 'accessories'
  | 'fantasy_equipment'
  | 'background'
  | 'lighting'
  | 'visual_effects';

export interface DnaTraitEntry {
  enabled: boolean;
  value: string;
  sourceCharacterId?: string;
  sourceCharacterName?: string;
  colorHex?: string;
  intensity?: number; // 0..100
}

export interface CharacterDNA {
  baseCharacterId: string;
  customName?: string;
  traits: Record<DnaTraitId, DnaTraitEntry>;
  arControls: {
    scale: number; // 0.75..1.35
    offsetX: number; // -0.25..0.25 (relative to face width)
    offsetY: number; // -0.25..0.25 (relative to face width)
    rotationDeg: number; // -25..25
    opacity: number; // 0.3..1
    tintHex: string; // '' for asset default
  };
  aiControls: {
    exaggeration: number; // 0..100
    realism: number; // 0..100
  };
}

export interface FusionSource {
  characterId: string;
  characterName: string;
  traits: DnaTraitId[];
}

export interface DnaConflict {
  id: string;
  traits: DnaTraitId[];
  severity: 'warning' | 'info';
  messageVi: string;
  messageEn: string;
  resolutionVi: string;
  resolutionEn: string;
}

export type ARAnchorPoint =
  | 'crown'
  | 'forehead'
  | 'eyes'
  | 'nose_bridge'
  | 'upper_lip'
  | 'chin_jaw'
  | 'cheeks'
  | 'ears'
  | 'ambient';

export type ARAssetCategory =
  | 'hair'
  | 'beards'
  | 'mustaches'
  | 'glasses'
  | 'hats'
  | 'headbands'
  | 'face-markings'
  | 'effects';

export type ARQualityMode = 'high' | 'balanced' | 'performance';

export type ARFitMode = 'eye_distance' | 'temple_width' | 'jaw_width' | 'mouth_width';

export interface ARCalibrationOverride {
  scale: number; // 0.65..1.45
  offsetX: number; // -0.35..0.35 (relative to eye distance)
  offsetY: number; // -0.35..0.35 (relative to eye distance)
  rotationDeg: number; // -20..20
  opacity: number; // 0.25..1
  lightingAdapt: number; // 0..1 strength of exposure & white-balance matching
  beardDensity: number; // 0.25..1.35 for anatomical facial hair density
  hairlineFeather: number; // 0..1 soft hairline feathering
}

export interface ARQualityLabOverlays {
  showLandmarks?: boolean;
  showHairMask?: boolean;
  showAnchors?: boolean;
}

export interface HairSegmentationData {
  capturedAtMs?: number;
  hairMask: HTMLCanvasElement | null;
  faceSkinMask: HTMLCanvasElement | null;
  /** Estimated natural hair overhang ratio (0..1) outside the inner forehead crown */
  naturalHairOverhang: number;
  width: number;
  height: number;
}

export interface ARAssetDefinition {
  id: string;
  nameVi: string;
  nameEn: string;
  category: ARAssetCategory;
  dnaTrait: DnaTraitId;
  anchor: ARAnchorPoint;
  layerOrder: number;
  pivotX: number; // 0..1
  pivotY: number; // 0..1
  widthRatio: number; // multiple of reference metric span (eyeDistance, templeWidth, jawWidth, or mouthWidth)
  aspectRatio: number; // height / width
  offsetYRatio: number; // relative to inter-ocular distance
  rotationOffsetDeg: number;
  maxYawDeg: number;
  maxPitchDeg: number;
  jawReactive?: boolean;
  assetQuality: 'photoreal_png' | 'crafted_vector' | 'stylized_placeholder';
  qualityTier?: 'reference' | 'experimental';
  qaStatus?: 'VERIFIED_STUDIO' | 'PENDING_HUMAN_QA' | 'EXPERIMENTAL' | 'FAILED_HUMAN_VISUAL_QA';
  /** Anatomical metric span used to size this asset accurately across different face proportions */
  fitMode?: ARFitMode;
  /** Enable 2.5D multi-slice perspective curvature warp on head yaw */
  sliceWarp?: boolean;
  /** Normalized Y (0..1) of transparent mouth opening inside full-beard raster textures */
  mouthApertureY?: number;
  /** Normalized Y (0..1) of center forehead arch inside hair raster textures */
  foreheadArchY?: number;
  /** Optional specialized procedural/multi-layer renderer */
  anatomicalRenderer?: 'short_beard_stubble' | 'multi_layer_combover';
  defaultTintHex?: string;
  /** Optional photorealistic transparent WebP/PNG URL (falls back to svgMarkup if loading/unavailable) */
  imageUrl?: string;
  /** Optional canvas compositing blend mode (e.g. 'multiply' for skin-conforming scars/makeup, 'screen' for glowing FX) */
  blendMode?: GlobalCompositeOperation;
  /** Cast a soft ambient contact shadow onto the user's face/forehead beneath this prop */
  castShadow?: boolean;
  /** Adapt prop brightness/white-balance dynamically to sampled webcam face lighting */
  ambientAdapt?: boolean;
  svgMarkup: string;
}

export interface FaceIris2D {
  x: number;
  y: number;
  r: number; // normalized radius relative to image width
}

export interface FacePose2D {
  detected: boolean;
  confidence: number; // 0..1 (decays smoothly on face loss)
  centerX: number; // normalized 0..1 in video space
  centerY: number;
  eyeDistance: number; // aspect-corrected metric distance between eye centers (in image-width units)
  sourceAspect?: number; // sourceWidth / sourceHeight used for aspect-corrected geometry
  templeWidth?: number; // metric span between left & right temples / ear-tops (image-width units)
  jawWidth?: number; // metric span between left & right cheek/jaw borders (image-width units)
  mouthWidth?: number; // metric span between left & right mouth corners (image-width units)
  faceHeight?: number; // metric distance from forehead top to chin (image-width units)
  rollRad: number;
  pitchDeg: number;
  yawDeg: number;
  jawOpen: number; // 0..1 blendshape
  smileScore: number; // 0..1 blendshape
  leftEyeBlink?: number; // 0..1 blendshape
  rightEyeBlink?: number; // 0..1 blendshape
  leftIris?: FaceIris2D;
  rightIris?: FaceIris2D;
  leftEyeContour?: { x: number; y: number }[];
  rightEyeContour?: { x: number; y: number }[];
  mouthOuter?: { x: number; y: number }[];
  mouthInner?: { x: number; y: number }[];
  mouthCenter?: { x: number; y: number };
  leftTemple?: { x: number; y: number };
  rightTemple?: { x: number; y: number };
  foreheadHairline?: { x: number; y: number }[];
  jawContour?: { x: number; y: number }[];
  cheekBeardLeft?: { x: number; y: number }[];
  cheekBeardRight?: { x: number; y: number }[];
  nostrils?: {
    left: { x: number; y: number };
    right: { x: number; y: number };
    base: { x: number; y: number };
  };
  /** Optional 478 normalized landmarks passed through only when Developer AR Quality Lab overlay is enabled */
  rawLandmarks?: { x: number; y: number }[];
  anchors: Record<ARAnchorPoint, { x: number; y: number }>;
}

export interface FaceTrackingMetrics {
  status: 'idle' | 'loading' | 'ready' | 'error';
  delegate: 'GPU' | 'CPU' | 'none';
  fps: number;
  inferenceMs: number;
  faceDetected: boolean;
  errorMessage?: string;
}

export interface CharacterPreset {
  id: string;
  name: string;
  era: string;
  category: CharacterCategory;
  fandomId?: string;
  isFanMade: boolean;
  isOriginal?: boolean;
  /** 'reference' = Primary photorealistic candidate set (pending individual webcam QA); 'experimental' = secondary/vector or under recovery */
  qualityTier?: 'reference' | 'experimental';
  qaStatus?: 'VERIFIED_STUDIO' | 'PENDING_HUMAN_QA' | 'EXPERIMENTAL' | 'FAILED_HUMAN_VISUAL_QA';
  shortTagVi: string;
  shortTagEn: string;
  descriptionVi: string;
  descriptionEn: string;
  defaultComponents: TransformComponent[];
  supportedComponents: TransformComponent[];
  supportedLevels: TransformationLevel[];
  arAssetIds: string[];
  hasFullArLook: boolean;
  optionalAccessory?: {
    id: TransformComponent;
    labelVi: string;
    labelEn: string;
  };
  accentHex: string;
  dnaDefaults: Partial<Record<DnaTraitId, { value: string; colorHex?: string; enabled?: boolean }>>;
  promptTraits: {
    hair?: string;
    beard?: string;
    mustache?: string;
    bowler_hat?: string;
    fullStyleSummary: string;
    cosplayOutfit?: string;
    cinematicScene?: string;
  };
  cluesVi?: string[];
  cluesEn?: string[];
  previewImageUrl?: string;
}

export interface FandomHub {
  id: string;
  nameVi: string;
  nameEn: string;
  taglineVi: string;
  taglineEn: string;
  accentFrom: string;
  accentTo: string;
  categoryFilter: CharacterCategory;
  featuredCharacterIds: string[];
  isUnofficialFanHub: boolean;
}

export interface VoteCounts {
  very_similar: number;
  somewhat_similar: number;
  not_similar: number;
  just_funny: number;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  characterId: string;
  characterName: string;
  postType?: PostType;
  category?: CharacterCategory;
  transformationLevel?: TransformationLevel;
  fandomId?: string;
  presetId?: string;
  arenaOptIn?: boolean;
  components: TransformComponent[];
  intensity: TransformIntensity;
  caption: string;
  imageUrl: string;
  originalImageUrl?: string;
  includeOriginal: boolean;
  isAiGenerated: boolean;
  isDemo?: boolean;
  status: 'active' | 'hidden';
  reactionsCount: number;
  commentsCount: number;
  votesTotal: number;
  voteCounts: VoteCounts;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CommentItem {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  text: string;
  createdAtMs: number;
  isDemo?: boolean;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  totalReactions: number;
  totalVotes: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PrivateGeneration {
  id: string;
  userId: string;
  characterId: string;
  characterName: string;
  components: TransformComponent[];
  intensity: TransformIntensity;
  imageUrl: string;
  isPrivate: boolean;
  isAiGenerated: boolean;
  createdAtMs: number;
}

export interface CommunityPreset {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  name: string;
  description: string;
  category: CharacterCategory;
  baseCharacterId: string;
  parentPresetId?: string | null;
  rootPresetId?: string | null;
  version: number;
  dnaConfig: CharacterDNA;
  arAssetIds: string[];
  fusionSources: FusionSource[];
  tags: string[];
  isOfficial: false;
  usageCount: number;
  remixCount: number;
  status: 'active' | 'hidden';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RemixTreeNode {
  preset: CommunityPreset;
  depth: number;
  children: RemixTreeNode[];
}

export type BattleMode =
  | 'same_character'
  | 'creative_fusion'
  | 'anime'
  | 'historical'
  | 'original';

export interface BattleEntrySummary {
  postId: string;
  authorId: string;
  authorDisplayName: string;
  authorUsername: string;
  characterName: string;
  imageUrl: string;
  caption?: string;
}

export interface Battle {
  id: string;
  mode: BattleMode;
  title: string;
  characterId?: string;
  creatorId: string;
  entryA: BattleEntrySummary;
  entryB: BattleEntrySummary;
  votesA: number;
  votesB: number;
  totalVotes: number;
  status: 'active' | 'closed';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface BattleVote {
  id: string;
  battleId: string;
  voterId: string;
  choice: 'A' | 'B';
  createdAtMs: number;
}

export interface QuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  resetDate: string;
}

export interface TransformApiResult {
  imageDataUrl: string;
  mimeType: string;
  modelUsed: string;
  provider?: ImageProviderId;
  transformationLevel: TransformationLevel;
  isAiGenerated: true;
  disclaimer: string;
  quota: QuotaStatus;
}
