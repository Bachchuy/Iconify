import type { CharacterDNA, FaceIris2D, FacePose2D } from '../../types/iconify';

export type EyeLensStyle =
  | 'gojo_six_eyes'
  | 'sharingan_3tomoe'
  | 'witcher_cat_gold'
  | 'vampire_crimson'
  | 'cyber_hud_cyan'
  | 'elf_emerald'
  | 'sage_amber';

export type ParticleTheme =
  | 'infinity_orbs'
  | 'chakra_sparks'
  | 'sakura_petals'
  | 'imperial_gold'
  | 'cyber_bokeh'
  | 'forest_stardust'
  | 'arcane_constellation'
  | 'crimson_mist';

export type DynamicMakeupStyle = 'joker_theatrical' | 'vampire_gothic' | 'cyber_neon';

export interface CharacterVisualProfile {
  eyeLens?: EyeLensStyle;
  /** If true, hide eye lens while the 'glasses' DNA trait (e.g. Gojo blindfold) is enabled */
  hideLensWhenGlassesEnabled?: boolean;
  dynamicMakeup?: DynamicMakeupStyle;
  particleTheme?: ParticleTheme;
  /** Soft translucent radial rim tint [r, g, b, maxAlpha] */
  vignetteTint?: [number, number, number, number];
  /** Optional subtle global color grade fill */
  gradeOverlay?: { color: string; blend: GlobalCompositeOperation; alpha: number };
}

export const CHARACTER_VISUAL_PROFILES: Record<string, CharacterVisualProfile> = {
  'satoru-gojo': {
    eyeLens: 'gojo_six_eyes',
    hideLensWhenGlassesEnabled: true,
    particleTheme: 'infinity_orbs',
    vignetteTint: [14, 165, 233, 0.22],
    gradeOverlay: { color: 'rgba(56, 189, 248, 0.08)', blend: 'screen', alpha: 0.5 },
  },
  'sasuke-uchiha': {
    eyeLens: 'sharingan_3tomoe',
    particleTheme: 'chakra_sparks',
    vignetteTint: [30, 58, 138, 0.24],
    gradeOverlay: { color: 'rgba(99, 102, 241, 0.06)', blend: 'screen', alpha: 0.45 },
  },
  'naruto-uzumaki': {
    eyeLens: 'sage_amber',
    particleTheme: 'chakra_sparks',
    vignetteTint: [245, 158, 11, 0.16],
  },
  'geralt-of-rivia': {
    eyeLens: 'witcher_cat_gold',
    vignetteTint: [30, 41, 59, 0.28],
  },
  'gothic-vampire': {
    eyeLens: 'vampire_crimson',
    dynamicMakeup: 'vampire_gothic',
    particleTheme: 'crimson_mist',
    vignetteTint: [136, 19, 55, 0.3],
    gradeOverlay: { color: 'rgba(30, 27, 75, 0.12)', blend: 'multiply', alpha: 0.45 },
  },
  'cyberpunk-runner': {
    eyeLens: 'cyber_hud_cyan',
    dynamicMakeup: 'cyber_neon',
    particleTheme: 'cyber_bokeh',
    vignetteTint: [6, 182, 212, 0.22],
    gradeOverlay: { color: 'rgba(236, 72, 153, 0.07)', blend: 'screen', alpha: 0.5 },
  },
  'high-elf': {
    eyeLens: 'elf_emerald',
    particleTheme: 'forest_stardust',
    vignetteTint: [16, 185, 129, 0.18],
  },
  'arcane-mage': {
    particleTheme: 'arcane_constellation',
    vignetteTint: [109, 40, 217, 0.24],
  },
  'samurai-warrior': {
    particleTheme: 'sakura_petals',
    vignetteTint: [153, 27, 27, 0.2],
    gradeOverlay: { color: 'rgba(251, 146, 60, 0.06)', blend: 'soft-light', alpha: 0.5 },
  },
  'vietnamese-imperial': {
    particleTheme: 'imperial_gold',
    vignetteTint: [180, 83, 9, 0.18],
    gradeOverlay: { color: 'rgba(251, 191, 36, 0.07)', blend: 'soft-light', alpha: 0.5 },
  },
  joker: {
    dynamicMakeup: 'joker_theatrical',
    vignetteTint: [6, 78, 59, 0.24],
  },
  'monkey-d-luffy': {
    vignetteTint: [234, 179, 8, 0.12],
    gradeOverlay: { color: 'rgba(254, 240, 138, 0.06)', blend: 'soft-light', alpha: 0.45 },
  },
  'tanjiro-kamado': {
    particleTheme: 'sakura_petals',
    vignetteTint: [127, 29, 29, 0.16],
  },
  'albert-einstein': {
    vignetteTint: [120, 113, 108, 0.16],
  },
  'charlie-chaplin': {
    vignetteTint: [24, 24, 27, 0.28],
    gradeOverlay: { color: 'rgba(120, 113, 108, 0.12)', blend: 'saturation', alpha: 0.4 },
  },
};

export function getVisualProfileForCharacter(characterId?: string): CharacterVisualProfile | null {
  if (!characterId) return null;
  return CHARACTER_VISUAL_PROFILES[characterId] || null;
}

export interface AmbientLightingEstimate {
  /** Normalized luminance 0..1 of the user's face */
  luminance: number;
  /** Conservative brightness multiplier for ctx.filter (0.76..1.20) */
  brightnessFactor: number;
  /** Subtle local contrast adaptation (0.94..1.08) */
  contrastFactor: number;
  /** Subtle saturation balance so hair never looks neon in dim rooms (0.86..1.08) */
  saturationFactor: number;
  /** Subtle warm/cool tint shift (-1 cool .. +1 warm) */
  warmth: number;
  /** Conservative white-balance color temperature tint [r, g, b] for soft-light prop blending */
  tintRgb: [number, number, number];
}

/**
 * Pure math mapping sampled RGB face lighting to conservative exposure, saturation,
 * and white-balance color-temperature adaptation. Prevents studio-lit hair/beards
 * from looking overly bright, overly saturated, or color-mismatched on webcams.
 */
export function computeAmbientLightingFromRgb(
  avgR: number,
  avgG: number,
  avgB: number
): AmbientLightingEstimate {
  const lum = Math.max(0, Math.min(1, (0.299 * avgR + 0.587 * avgG + 0.114 * avgB) / 255));
  // Reference studio lighting luminance is ~0.58
  const rawFactor = 0.76 + (lum / 0.58) * 0.27;
  const brightnessFactor = Math.max(0.76, Math.min(1.2, rawFactor));
  const contrastFactor = Math.max(0.94, Math.min(1.08, 0.96 + (lum - 0.45) * 0.14));
  const saturationFactor = Math.max(0.86, Math.min(1.08, 0.9 + lum * 0.22));
  const warmth = Math.max(-1, Math.min(1, (avgR - avgB) / 90));

  // Normalize sampled RGB around neutral 128 so white-balance tint shifts hue gently without crushing luminance
  const avg = Math.max(1, (avgR + avgG + avgB) / 3);
  const nr = Math.max(0.85, Math.min(1.18, avgR / avg));
  const ng = Math.max(0.88, Math.min(1.12, avgG / avg));
  const nb = Math.max(0.85, Math.min(1.18, avgB / avg));
  const tintRgb: [number, number, number] = [
    Math.round(Math.max(0, Math.min(255, 128 * nr))),
    Math.round(Math.max(0, Math.min(255, 128 * ng))),
    Math.round(Math.max(0, Math.min(255, 128 * nb))),
  ];

  return {
    luminance: lum,
    brightnessFactor,
    contrastFactor,
    saturationFactor,
    warmth,
    tintRgb,
  };
}

type MapPointFn = (nx: number, ny: number) => { x: number; y: number };

/**
 * Draws subtle atmospheric vignette & color grade behind props so the entire frame feels cohesive.
 */
export function renderArAtmosphereBack(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  profile: CharacterVisualProfile | null,
  dna: CharacterDNA,
  confidence: number
): void {
  if (!profile || confidence <= 0.05) return;
  const fxEnabled = dna.traits.visual_effects ? dna.traits.visual_effects.enabled : true;
  if (!fxEnabled) return;

  const strength = Math.min(1, confidence) * (dna.arControls.opacity ?? 0.95);

  if (profile.vignetteTint) {
    const [r, g, b, maxAlpha] = profile.vignetteTint;
    const cx = width * 0.5;
    const cy = height * 0.46;
    const innerR = Math.min(width, height) * 0.28;
    const outerR = Math.hypot(width, height) * 0.62;
    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
    grad.addColorStop(0.65, `rgba(${r},${g},${b},${(maxAlpha * 0.35 * strength).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},${(maxAlpha * strength).toFixed(3)})`);
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (profile.gradeOverlay) {
    ctx.save();
    ctx.globalCompositeOperation = profile.gradeOverlay.blend;
    ctx.globalAlpha = profile.gradeOverlay.alpha * strength;
    ctx.fillStyle = profile.gradeOverlay.color;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

function drawSingleEyeLens(
  ctx: CanvasRenderingContext2D,
  iris: FaceIris2D,
  contour: { x: number; y: number }[] | undefined,
  blinkScore: number,
  style: EyeLensStyle,
  mapPoint: MapPointFn,
  drawW: number,
  timeMs: number,
  alpha: number
): void {
  // Smoothly hide contact lens as eyelid closes
  const openFactor = Math.max(0, Math.min(1, 1 - (blinkScore - 0.28) / 0.34));
  if (openFactor <= 0.04) return;

  const center = mapPoint(iris.x, iris.y);
  const radius = Math.max(4, iris.r * drawW * 1.06);

  ctx.save();

  // Clip strictly to the 16-point eye opening polygon so eyelids naturally occlude the lens!
  if (contour && contour.length >= 6) {
    ctx.beginPath();
    const first = mapPoint(contour[0].x, contour[0].y);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < contour.length; i++) {
      const pt = mapPoint(contour[i].x, contour[i].y);
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    ctx.clip();
  }

  const finalAlpha = alpha * openFactor;
  ctx.translate(center.x, center.y);

  if (style === 'gojo_six_eyes') {
    // Luminous crystalline sapphire-cyan iris
    const g = ctx.createRadialGradient(0, 0, radius * 0.12, 0, 0, radius);
    g.addColorStop(0, '#0C4A6E');
    g.addColorStop(0.28, '#38BDF8');
    g.addColorStop(0.62, '#BAE6FD');
    g.addColorStop(0.84, '#0284C7');
    g.addColorStop(1, '#082F49');
    ctx.globalAlpha = finalAlpha * 0.88;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Fine crystalline starburst iris fibers
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.72)';
    ctx.lineWidth = Math.max(0.7, radius * 0.06);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + timeMs * 0.0002;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * radius * 0.34, Math.sin(ang) * radius * 0.34);
      ctx.lineTo(Math.cos(ang) * radius * 0.86, Math.sin(ang) * radius * 0.86);
      ctx.stroke();
    }

    // Bright cyan inner pupil ring
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#0369A1';
    ctx.fill();
  } else if (style === 'sharingan_3tomoe') {
    // Deep scarlet Sharingan iris
    const g = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
    g.addColorStop(0, '#7F1D1D');
    g.addColorStop(0.38, '#EF4444');
    g.addColorStop(0.78, '#DC2626');
    g.addColorStop(0.92, '#450A0A');
    g.addColorStop(1, '#09090B');
    ctx.globalAlpha = finalAlpha * 0.88;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Inner thin black tomoe ring
    ctx.strokeStyle = 'rgba(9, 9, 11, 0.82)';
    ctx.lineWidth = Math.max(0.8, radius * 0.07);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating 3-tomoe dots
    const rot = timeMs * 0.0012;
    ctx.fillStyle = '#09090B';
    for (let i = 0; i < 3; i++) {
      const ang = rot + (i * Math.PI * 2) / 3;
      const tx = Math.cos(ang) * radius * 0.62;
      const ty = Math.sin(ang) * radius * 0.62;
      ctx.beginPath();
      ctx.arc(tx, ty, radius * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center black pupil
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'witcher_cat_gold') {
    const g = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius);
    g.addColorStop(0, '#FEF08A');
    g.addColorStop(0.55, '#F59E0B');
    g.addColorStop(0.86, '#B45309');
    g.addColorStop(1, '#292524');
    ctx.globalAlpha = finalAlpha * 0.86;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Vertical cat-slit pupil
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.17, radius * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'vampire_crimson') {
    const g = ctx.createRadialGradient(0, 0, radius * 0.18, 0, 0, radius);
    g.addColorStop(0, '#09090B');
    g.addColorStop(0.32, '#FB7185');
    g.addColorStop(0.68, '#BE123C');
    g.addColorStop(0.92, '#4C0519');
    g.addColorStop(1, '#09090B');
    ctx.globalAlpha = finalAlpha * 0.84;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.25, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'cyber_hud_cyan') {
    const g = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius);
    g.addColorStop(0, '#083344');
    g.addColorStop(0.55, '#06B6D4');
    g.addColorStop(0.88, '#22D3EE');
    g.addColorStop(1, '#164E63');
    ctx.globalAlpha = finalAlpha * 0.78;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Subtle rotating HUD ring
    ctx.strokeStyle = 'rgba(207, 250, 254, 0.85)';
    ctx.lineWidth = Math.max(0.8, radius * 0.08);
    ctx.setLineDash([radius * 0.35, radius * 0.2]);
    ctx.rotate(timeMs * 0.001);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.26, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'elf_emerald') {
    const g = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
    g.addColorStop(0, '#064E3B');
    g.addColorStop(0.34, '#6EE7B7');
    g.addColorStop(0.68, '#10B981');
    g.addColorStop(0.92, '#065F46');
    g.addColorStop(1, '#022C22');
    ctx.globalAlpha = finalAlpha * 0.8;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'sage_amber') {
    const g = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
    g.addColorStop(0, '#FEF08A');
    g.addColorStop(0.55, '#F59E0B');
    g.addColorStop(0.9, '#B45309');
    g.addColorStop(1, '#451A03');
    ctx.globalAlpha = finalAlpha * 0.78;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Horizontal Sage-mode bar pupil
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.roundRect(-radius * 0.66, -radius * 0.16, radius * 1.32, radius * 0.32, radius * 0.14);
    ctx.fill();
  }

  // Soft feathered limbal ring so outer iris edge blends into sclera naturally
  const limbal = ctx.createRadialGradient(0, 0, radius * 0.72, 0, 0, radius * 1.02);
  limbal.addColorStop(0, 'rgba(9, 9, 11, 0)');
  limbal.addColorStop(0.62, `rgba(9, 9, 11, ${(0.28 * finalAlpha).toFixed(3)})`);
  limbal.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = limbal;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.02, 0, Math.PI * 2);
  ctx.fill();

  // Upper eyelid cast shadow so the contact lens sits underneath the lid
  const lidShadow = ctx.createLinearGradient(0, -radius, 0, radius * 0.15);
  lidShadow.addColorStop(0, `rgba(9, 9, 11, ${(0.52 * finalAlpha).toFixed(3)})`);
  lidShadow.addColorStop(0.45, `rgba(9, 9, 11, ${(0.18 * finalAlpha).toFixed(3)})`);
  lidShadow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = lidShadow;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Wet corneal specular catchlight (essential for photorealistic eyes!)
  ctx.globalAlpha = finalAlpha * 0.85;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-radius * 0.32, -radius * 0.3, radius * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = finalAlpha * 0.45;
  ctx.beginPath();
  ctx.arc(radius * 0.26, radius * 0.24, radius * 0.08, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Renders blink-aware, eye-contour-clipped AR contact lenses onto both irises.
 */
export function renderArEyeLenses(
  ctx: CanvasRenderingContext2D,
  pose: FacePose2D,
  profile: CharacterVisualProfile | null,
  dna: CharacterDNA,
  mapPoint: MapPointFn,
  drawW: number,
  timeMs: number
): void {
  if (!profile?.eyeLens || !pose.leftIris || !pose.rightIris) return;
  if (dna.traits.eye_color && !dna.traits.eye_color.enabled) return;
  if (profile.hideLensWhenGlassesEnabled && dna.traits.glasses?.enabled) return;
  if (Math.abs(pose.yawDeg) > 42 || Math.abs(pose.pitchDeg) > 35) return;

  const alpha = Math.min(1, pose.confidence) * (dna.arControls.opacity ?? 0.95);

  drawSingleEyeLens(
    ctx,
    pose.leftIris,
    pose.leftEyeContour,
    pose.leftEyeBlink ?? 0,
    profile.eyeLens,
    mapPoint,
    drawW,
    timeMs,
    alpha
  );
  drawSingleEyeLens(
    ctx,
    pose.rightIris,
    pose.rightEyeContour,
    pose.rightEyeBlink ?? 0,
    profile.eyeLens,
    mapPoint,
    drawW,
    timeMs,
    alpha
  );
}

/**
 * Renders skin-blended dynamic face-mesh makeup (lip contour tracking + smoky eyeshadow)
 * using multiply/soft-light compositing so natural skin pores & lighting stay visible.
 */
export function renderArDynamicMakeup(
  ctx: CanvasRenderingContext2D,
  pose: FacePose2D,
  profile: CharacterVisualProfile | null,
  dna: CharacterDNA,
  mapPoint: MapPointFn,
  eyeDistPx: number
): void {
  if (!profile?.dynamicMakeup) return;
  if (dna.traits.makeup && !dna.traits.makeup.enabled) return;

  const alpha = Math.min(1, pose.confidence) * (dna.arControls.opacity ?? 0.95);
  const mouth = pose.mouthOuter;
  const leftIris = pose.leftIris;
  const rightIris = pose.rightIris;

  if (profile.dynamicMakeup === 'joker_theatrical') {
    // 1. Softly feathered teal diamond eye accents (multiply so real skin folds show through)
    if (leftIris && rightIris) {
      for (const eye of [leftIris, rightIris]) {
        const ep = mapPoint(eye.x, eye.y);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = alpha * 0.58;
        ctx.filter = `blur(${Math.max(1.5, eyeDistPx * 0.03)}px)`;
        ctx.fillStyle = '#0369A1';
        // Upper triangle above brow
        ctx.beginPath();
        ctx.moveTo(ep.x, ep.y - eyeDistPx * 0.44);
        ctx.lineTo(ep.x - eyeDistPx * 0.16, ep.y - eyeDistPx * 0.1);
        ctx.lineTo(ep.x + eyeDistPx * 0.16, ep.y - eyeDistPx * 0.1);
        ctx.closePath();
        ctx.fill();
        // Lower tear triangle
        ctx.beginPath();
        ctx.moveTo(ep.x, ep.y + eyeDistPx * 0.38);
        ctx.lineTo(ep.x - eyeDistPx * 0.12, ep.y + eyeDistPx * 0.1);
        ctx.lineTo(ep.x + eyeDistPx * 0.12, ep.y + eyeDistPx * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Dynamic mouth-tracked crimson lip stain + upturned jester smile corners
    if (mouth && mouth.length >= 12) {
      const pts = mouth.map((p) => mapPoint(p.x, p.y));
      const leftCorner = pts[0];
      const rightCorner = pts[10];
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha * 0.72;
      ctx.filter = `blur(${Math.max(1.2, eyeDistPx * 0.025)}px)`;
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();

      // Extended theatrical smile wings curving gently upward from real mouth corners
      ctx.strokeStyle = '#991B1B';
      ctx.lineWidth = Math.max(3, eyeDistPx * 0.09);
      ctx.lineCap = 'round';
      const dir = leftCorner.x < rightCorner.x ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(leftCorner.x, leftCorner.y);
      ctx.quadraticCurveTo(
        leftCorner.x - dir * eyeDistPx * 0.14,
        leftCorner.y - eyeDistPx * 0.04,
        leftCorner.x - dir * eyeDistPx * 0.24,
        leftCorner.y - eyeDistPx * 0.18
      );
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(rightCorner.x, rightCorner.y);
      ctx.quadraticCurveTo(
        rightCorner.x + dir * eyeDistPx * 0.14,
        rightCorner.y - eyeDistPx * 0.04,
        rightCorner.x + dir * eyeDistPx * 0.24,
        rightCorner.y - eyeDistPx * 0.18
      );
      // Subtle lower-lip specular sheen for natural 3D volume
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = alpha * 0.22;
      ctx.fillStyle = '#FFE4E6';
      ctx.beginPath();
      ctx.ellipse(
        (leftCorner.x + rightCorner.x) * 0.5,
        (leftCorner.y + rightCorner.y) * 0.5 + eyeDistPx * 0.11,
        eyeDistPx * 0.14,
        eyeDistPx * 0.032,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }
  } else if (profile.dynamicMakeup === 'vampire_gothic') {
    // 1. Smoky plum/crimson gothic eyeshadow
    if (leftIris && rightIris) {
      for (const eye of [leftIris, rightIris]) {
        const ep = mapPoint(eye.x, eye.y);
        const rad = eyeDistPx * 0.28;
        const grad = ctx.createRadialGradient(ep.x, ep.y, rad * 0.25, ep.x, ep.y, rad);
        grad.addColorStop(0, 'rgba(76, 5, 25, 0.55)');
        grad.addColorStop(0.6, 'rgba(136, 19, 55, 0.28)');
        grad.addColorStop(1, 'rgba(76, 5, 25, 0)');
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(ep.x, ep.y, rad * 1.15, rad * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Deep velvet crimson lips along real lip polygon with subtle sheen
    if (mouth && mouth.length >= 12) {
      const pts = mouth.map((p) => mapPoint(p.x, p.y));
      const leftCorner = pts[0];
      const rightCorner = pts[10];
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha * 0.68;
      ctx.filter = `blur(${Math.max(1, eyeDistPx * 0.02)}px)`;
      ctx.fillStyle = '#881337';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();

      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = alpha * 0.18;
      ctx.fillStyle = '#FECDD3';
      ctx.beginPath();
      ctx.ellipse(
        (leftCorner.x + rightCorner.x) * 0.5,
        (leftCorner.y + rightCorner.y) * 0.5 + eyeDistPx * 0.1,
        eyeDistPx * 0.12,
        eyeDistPx * 0.028,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }
  } else if (profile.dynamicMakeup === 'cyber_neon') {
    // Subtle neon cyan/magenta cheekbone & under-eye glow reflection
    if (leftIris && rightIris) {
      const eyes = [
        { eye: leftIris, rgb: '34, 211, 238' },
        { eye: rightIris, rgb: '244, 114, 182' },
      ];
      for (const item of eyes) {
        const ep = mapPoint(item.eye.x, item.eye.y);
        const rad = eyeDistPx * 0.34;
        const grad = ctx.createRadialGradient(
          ep.x,
          ep.y + eyeDistPx * 0.24,
          rad * 0.1,
          ep.x,
          ep.y + eyeDistPx * 0.24,
          rad
        );
        grad.addColorStop(0, `rgba(${item.rgb}, 0.28)`);
        grad.addColorStop(1, `rgba(${item.rgb}, 0)`);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y + eyeDistPx * 0.24, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
}

/**
 * Renders lightweight 60fps animated foreground particles & light motes (zero GC allocations).
 */
export function renderArParticlesFront(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pose: FacePose2D,
  profile: CharacterVisualProfile | null,
  dna: CharacterDNA,
  mapPoint: MapPointFn,
  eyeDistPx: number,
  timeMs: number
): void {
  if (!profile?.particleTheme) return;
  if (dna.traits.visual_effects && !dna.traits.visual_effects.enabled) return;

  const alpha = Math.min(1, pose.confidence) * (dna.arControls.opacity ?? 0.95);
  const t = timeMs * 0.001;
  const center = mapPoint(pose.anchors.ambient.x, pose.anchors.ambient.y);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  if (profile.particleTheme === 'infinity_orbs') {
    // Gojo luminous azure/violet floating energy orbs orbiting gracefully around head/shoulders
    const count = 12;
    for (let i = 0; i < count; i++) {
      const seed = i * 2.39996;
      const orbitR = eyeDistPx * (1.75 + (i % 3) * 0.52);
      const angle = seed + t * (0.35 + (i % 4) * 0.09) * (i % 2 === 0 ? 1 : -1);
      const px = center.x + Math.cos(angle) * orbitR;
      const py = center.y - eyeDistPx * 0.25 + Math.sin(angle * 0.8 + seed) * orbitR * 0.72;
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.6 + seed * 3);
      const r = (4 + (i % 4) * 3.5) * (eyeDistPx / 95);
      const color = i % 3 === 0 ? '196, 181, 253' : '56, 189, 248';
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.6);
      g.addColorStop(0, `rgba(255,255,255,${(0.9 * pulse * alpha).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(${color},${(0.65 * pulse * alpha).toFixed(3)})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (profile.particleTheme === 'sakura_petals') {
    // Drifting soft pink cherry blossom petals (normal blend for natural look)
    ctx.globalCompositeOperation = 'source-over';
    const count = 11;
    for (let i = 0; i < count; i++) {
      const seed = i * 1.73;
      const progress = ((t * (0.14 + (i % 3) * 0.04) + seed) % 1 + 1) % 1;
      const px = ((i * 0.17 + Math.sin(t * 1.2 + seed) * 0.08 + progress * 0.25) % 1) * width;
      const py = progress * height;
      const rot = t * 1.4 + seed * 2;
      const sz = (6 + (i % 3) * 3) * Math.max(0.7, width / 720);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha * (0.45 + 0.35 * Math.sin(progress * Math.PI));
      ctx.fillStyle = i % 2 === 0 ? '#FDA4AF' : '#FECDD3';
      ctx.beginPath();
      ctx.ellipse(0, 0, sz, sz * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (profile.particleTheme === 'imperial_gold') {
    // Soft golden bokeh & rising warm imperial dust motes
    const count = 14;
    for (let i = 0; i < count; i++) {
      const seed = i * 3.1;
      const progress = ((t * (0.09 + (i % 4) * 0.025) + seed * 0.37) % 1 + 1) % 1;
      const px = ((0.08 + ((i * 0.618) % 0.84)) + Math.sin(t + seed) * 0.03) * width;
      const py = (1 - progress) * height;
      const r = (3 + (i % 4) * 3.2) * Math.max(0.75, width / 720);
      const fade = Math.sin(progress * Math.PI);
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.4);
      g.addColorStop(0, `rgba(254, 243, 199, ${(0.8 * fade * alpha).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(245, 158, 11, ${(0.42 * fade * alpha).toFixed(3)})`);
      g.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (profile.particleTheme === 'cyber_bokeh') {
    // Neon cyan & magenta drifting cyber bokeh + subtle scan shimmer
    const count = 10;
    for (let i = 0; i < count; i++) {
      const seed = i * 2.13;
      const px = ((0.06 + ((i * 0.53) % 0.88)) + Math.cos(t * 0.7 + seed) * 0.04) * width;
      const py = ((0.1 + ((i * 0.37) % 0.8)) + Math.sin(t * 0.9 + seed) * 0.04) * height;
      const pulse = 0.4 + 0.6 * Math.sin(t * 3 + seed);
      const r = (6 + (i % 3) * 5) * Math.max(0.75, width / 720);
      const col = i % 2 === 0 ? '34, 211, 238' : '244, 114, 182';
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2);
      g.addColorStop(0, `rgba(${col}, ${(0.48 * pulse * alpha).toFixed(3)})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (profile.particleTheme === 'chakra_sparks') {
    // Electric anime energy sparks orbiting outer silhouette
    const count = 10;
    for (let i = 0; i < count; i++) {
      const seed = i * 1.91;
      const ang = seed + t * 0.95 * (i % 2 === 0 ? 1 : -1);
      const rad = eyeDistPx * (1.85 + (i % 3) * 0.45);
      const px = center.x + Math.cos(ang) * rad;
      const py = center.y + Math.sin(ang) * rad * 0.85;
      const flicker = 0.35 + 0.65 * Math.abs(Math.sin(t * 7 + seed * 5));
      const g = ctx.createRadialGradient(px, py, 0, px, py, eyeDistPx * 0.16);
      g.addColorStop(0, `rgba(224, 242, 254, ${(0.85 * flicker * alpha).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(96, 165, 250, ${(0.55 * flicker * alpha).toFixed(3)})`);
      g.addColorStop(1, 'rgba(96, 165, 250, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, eyeDistPx * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (
    profile.particleTheme === 'forest_stardust' ||
    profile.particleTheme === 'arcane_constellation' ||
    profile.particleTheme === 'crimson_mist'
  ) {
    const rgb =
      profile.particleTheme === 'forest_stardust'
        ? '110, 231, 183'
        : profile.particleTheme === 'arcane_constellation'
        ? '253, 224, 71'
        : '244, 63, 94';
    const count = 12;
    for (let i = 0; i < count; i++) {
      const seed = i * 2.71;
      const progress = ((t * (0.1 + (i % 3) * 0.03) + seed * 0.3) % 1 + 1) % 1;
      const px = ((0.06 + ((i * 0.618) % 0.88)) + Math.sin(t * 1.1 + seed) * 0.04) * width;
      const py = (1 - progress) * height;
      const fade = Math.sin(progress * Math.PI);
      const r = (3.5 + (i % 3) * 2.8) * Math.max(0.75, width / 720);
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 2.4);
      g.addColorStop(0, `rgba(255,255,255,${(0.75 * fade * alpha).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(${rgb},${(0.45 * fade * alpha).toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
