import type {
  CharacterDNA,
  CharacterPreset,
  FusionSource,
  TransformComponent,
  TransformIntensity,
  TransformationLevel,
} from '../../types/iconify';
import { ALL_DNA_TRAIT_IDS } from '../character-dna/dnaLogic';

/**
 * Backward-compatible Level 1 prompt builder preserved from Iconify 1.0.
 */
export function buildTransformationPrompt(
  character: CharacterPreset,
  components: TransformComponent[],
  intensity: TransformIntensity
): string {
  const validComponents = components.filter((c) => character.supportedComponents.includes(c));
  const effectiveComponents: TransformComponent[] =
    validComponents.length > 0 ? validComponents : character.defaultComponents;

  const edits: string[] = [];

  if (effectiveComponents.includes('full_style')) {
    edits.push(character.promptTraits.fullStyleSummary);
  } else {
    if (effectiveComponents.includes('hair') && character.promptTraits.hair) {
      edits.push(`hairstyle: ${character.promptTraits.hair}`);
    }
    if (effectiveComponents.includes('beard') && character.promptTraits.beard) {
      edits.push(`beard: ${character.promptTraits.beard}`);
    }
    if (effectiveComponents.includes('mustache') && character.promptTraits.mustache) {
      edits.push(`mustache: ${character.promptTraits.mustache}`);
    }
  }

  if (effectiveComponents.includes('bowler_hat') && character.promptTraits.bowler_hat) {
    edits.push(`accessory: ${character.promptTraits.bowler_hat}`);
  }

  const intensityGuidance: Record<TransformIntensity, string> = {
    natural:
      'Intensity: NATURAL. Apply a subtle, everyday wearable adaptation with realistic hair density and soft natural blending so it looks effortlessly real on this exact person.',
    iconic:
      'Intensity: ICONIC. Apply the unmistakable signature silhouette and texture clearly while maintaining full photographic realism and seamless hairline/skin blending.',
    exaggerated:
      'Intensity: EXAGGERATED. Make the signature hairstyle/facial hair playfully bold, oversized, and immediately recognizable for comedic entertainment while keeping photorealistic lighting and preserving the person face.',
  };

  const accessoryRule =
    effectiveComponents.includes('bowler_hat') ||
    (effectiveComponents.includes('full_style') && character.category !== 'famous_people')
      ? 'Include only the explicitly requested signature headwear/eyewear accessory naturally fitted to the head angle and scene lighting.'
      : 'Do NOT add hats, glasses, costumes, or any unrequested accessories.';

  return [
    `Edit this portrait photograph for playful AI entertainment styling inspired by ${character.name}.`,
    `APPLY ONLY THESE SELECTED FEATURES: ${edits.join('; ')}.`,
    intensityGuidance[intensity],
    'STRICT IDENTITY PRESERVATION RULES:',
    '- Preserve the exact facial identity of the person in the photo.',
    '- Keep their exact facial geometry, eyes, eyebrows, nose, mouth, teeth, expression, age, gender presentation, and natural skin tone unchanged.',
    '- Do NOT perform face swapping and do NOT replace or morph the subject into another person.',
    '- Adapt the added hair, beard, or mustache naturally to the person head tilt, camera perspective, ambient lighting, shadow direction, color temperature, and facial proportions.',
    '- Avoid visible compositing edges, pasted-on artifacts, or plastic textures.',
    `- ${accessoryRule}`,
    '- Preserve the original clothing, pose, framing, and background unchanged.',
  ].join('\n');
}

export interface MultiversePromptOptions {
  character: CharacterPreset;
  level: TransformationLevel;
  intensity: TransformIntensity;
  components?: TransformComponent[];
  dna?: CharacterDNA;
  fusionSources?: FusionSource[];
  hasArGuidance?: boolean;
}

const LEVEL_INSTRUCTIONS: Record<TransformationLevel, string[]> = {
  1: [
    'TRANSFORMATION LEVEL 1 — ICONIC FILTER:',
    '- Modify ONLY the requested hairstyle, facial hair, subtle markings, or small signature headwear/eyewear.',
    '- Keep the user original clothing, pose, camera framing, and original background 100% preserved.',
  ],
  2: [
    'TRANSFORMATION LEVEL 2 — FULL COSPLAY:',
    '- Apply the requested character hairstyle, facial hair, theatrical cosplay makeup/markings, signature accessories, and cosplay outfit/armor.',
    '- Blend fabrics, metals, wigs, and props with realistic real-world cosplay craftsmanship and natural photography lighting.',
    '- Keep the background subtle and natural unless a background trait was explicitly enabled.',
  ],
  3: [
    'TRANSFORMATION LEVEL 3 — CINEMATIC TRANSFORMATION:',
    '- Create a cinematic high-production cosplay portrait including full costume/armor, atmospheric environment, dramatic rim lighting, and subtle visual effects.',
    '- Maintain photorealistic cinema camera depth of field while keeping the user real face unmistakably their own.',
  ],
};

export function buildMultiversePrompt(opts: MultiversePromptOptions): string {
  const { character, level, intensity, components, dna, fusionSources, hasArGuidance } = opts;

  // If Level 1 without custom DNA overrides, reuse crisp Level 1 prompt
  if (level === 1 && !dna && (!fusionSources || fusionSources.length <= 1)) {
    return buildTransformationPrompt(
      character,
      components && components.length > 0 ? components : character.defaultComponents,
      intensity
    );
  }

  const activeTraitLines: string[] = [];
  if (dna) {
    for (const traitId of ALL_DNA_TRAIT_IDS) {
      const entry = dna.traits[traitId];
      if (!entry?.enabled || !entry.value) continue;
      // Respect level scope
      if (
        level === 1 &&
        (traitId === 'outfit' ||
          traitId === 'armor' ||
          traitId === 'fantasy_equipment' ||
          traitId === 'background' ||
          traitId === 'lighting')
      ) {
        continue;
      }
      const colorNote = entry.colorHex ? ` (color tone ${entry.colorHex})` : '';
      const fromNote =
        entry.sourceCharacterName && entry.sourceCharacterId !== character.id
          ? ` [fused from ${entry.sourceCharacterName}]`
          : '';
      activeTraitLines.push(`- ${traitId.replace(/_/g, ' ')}: ${entry.value}${colorNote}${fromNote}`);
    }
  }

  if (activeTraitLines.length === 0) {
    activeTraitLines.push(`- Core look: ${character.promptTraits.fullStyleSummary}`);
  }

  if (level >= 2 && character.promptTraits.cosplayOutfit && !dna?.traits.outfit?.enabled && !dna?.traits.armor?.enabled) {
    activeTraitLines.push(`- cosplay outfit: ${character.promptTraits.cosplayOutfit}`);
  }

  if (level === 3 && character.promptTraits.cinematicScene && !dna?.traits.background?.enabled) {
    activeTraitLines.push(`- cinematic environment: ${character.promptTraits.cinematicScene}`);
  }

  const fusionBanner =
    fusionSources && fusionSources.length > 1
      ? `MULTIVERSE FUSION: Seamlessly combine traits from ${fusionSources.map((f) => f.characterName).join(' + ')} into one coherent, realistic portrait.`
      : `CHARACTER INSPIRATION: ${character.name}${dna?.customName ? ` ("${dna.customName}")` : ''}.`;

  const arGuidanceNote = hasArGuidance
    ? 'VISUAL GUIDANCE: Image 1 is the user original real portrait (preserve this exact person). Image 2 is a rough local AR layout preview showing desired placement/scale of headwear, hair, or markings — upgrade it into seamless photographic realism without flat sticker edges.'
    : '';

  const realismLevel = dna?.aiControls.realism ?? 85;
  const exagLevel = dna?.aiControls.exaggeration ?? (intensity === 'exaggerated' ? 85 : intensity === 'natural' ? 25 : 55);

  return [
    `Create a playful AI cosplay entertainment photograph based on the person in Image 1.`,
    fusionBanner,
    ...LEVEL_INSTRUCTIONS[level],
    'SELECTED VISUAL TRAITS (CHARACTER DNA 2.0):',
    ...activeTraitLines,
    `STYLING PARAMETERS: Intensity=${intensity.toUpperCase()}, Realism=${realismLevel}/100, Stylization/Exaggeration=${exagLevel}/100.`,
    arGuidanceNote,
    'NON-NEGOTIABLE IDENTITY PRESERVATION RULES:',
    '- Preserve the EXACT facial identity of the user in Image 1.',
    '- Maintain their exact bone structure, eyes, nose, lips, expression, age, ethnicity, and natural skin tone.',
    '- NEVER face-swap and NEVER replace the subject with an actor, celebrity, or cartoon face.',
    '- Adapt all hair, facial hair, hats, visors, armor, and lighting naturally to head pose, camera lens perspective, and proportions.',
    '- Keep all content safe, respectful, and clearly stylized as creative cosplay entertainment.',
  ]
    .filter(Boolean)
    .join('\n');
}
