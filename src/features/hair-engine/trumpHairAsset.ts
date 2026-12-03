import type { WigLayerSpec } from './scalpGeometry';

/**
 * P3 — Single Credible Reference Hair Asset: Trump-Inspired Swept Blonde Volume.
 *
 * Anti-helmet architecture:
 * - Zero solid opaque yellow blob!
 * - Built across 4 physically layered curved hair-card shells:
 *   0) Rear Crown Shell (behind the 3D head occluder — visible around temples & upper crown silhouette)
 *   1) Mid-Side Swept Shell (tapered golden-ash side volume hugging temples)
 *   2) Primary Swept Pompadour Deck (characteristic left-to-right sweeping layered strands with root depth)
 *   3) Translucent Top Flyaways & Baby-Hair Hairline Feathering (breaks up hard forehead seam!)
 * - Synthesizes synchronized 1024x1024 Albedo+Strand-Alpha + 512x512 Tangent Normal/Specular-Shift maps.
 */

export const TRUMP_WIG_LAYERS: readonly WigLayerSpec[] = [
  {
    id: 'rear_crown_shell',
    zBias: -0.14, // sits behind 3D skull occluder on the sides/back!
    widthScale: 1.08,
    heightScale: 1.12,
    yStartOffset: -0.06,
    sweepShiftX: 0.05,
    domeArch: 0.44,
    wrapDepth: 0.32,
  },
  {
    id: 'mid_swept_shell',
    zBias: 0.03,
    widthScale: 1.02,
    heightScale: 1.0,
    yStartOffset: -0.03,
    sweepShiftX: 0.08,
    domeArch: 0.36,
    wrapDepth: 0.24,
  },
  {
    id: 'front_pompadour_deck',
    zBias: 0.085,
    widthScale: 0.96,
    heightScale: 0.92,
    yStartOffset: -0.015,
    sweepShiftX: 0.13,
    domeArch: 0.42,
    wrapDepth: 0.2,
  },
  {
    id: 'top_flyaway_highlights',
    zBias: 0.12,
    widthScale: 0.94,
    heightScale: 0.98,
    yStartOffset: 0.01,
    sweepShiftX: 0.16,
    domeArch: 0.46,
    wrapDepth: 0.18,
  },
];

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure silhouette & strand density envelope for a hair-card layer at UV (u in [0..1], v in [0..1]).
 * v = 0 is the lower forehead/temple hairline; v = 1 is the upper swept crown tip.
 * Enforces organic tapered edges & feathered baby-hair hairline root strip (zero sharp helmet cut!).
 */
export function evaluateTrumpHairLayerEnvelope(
  u: number,
  v: number,
  layerIndex: number
): { alphaEnvelope: number; flowAngleRad: number } {
  const s = u * 2 - 1; // [-1..1]
  const absS = Math.abs(s);

  // Sculpted asymmetric silhouette: fuller swept crest on the upper-left-to-right arc,
  // tapered gracefully into the temples along the sides
  const upperContour =
    0.88 -
    Math.pow(absS, 1.85) * (layerIndex === 0 ? 0.34 : 0.42) +
    Math.sin((u - 0.15) * Math.PI) * 0.12;

  // Lower hairline rises slightly in center-right sweep wave & drops around sideburns
  const lowerContour =
    layerIndex === 3
      ? 0.14 + Math.max(0, 0.18 - absS * 0.22)
      : 0.06 +
        Math.exp(-Math.pow((u - 0.38) / 0.26, 2)) * 0.09 -
        Math.pow(Math.max(0, absS - 0.68) / 0.32, 1.3) * 0.06;

  if (v < lowerContour || v > upperContour) {
    return { alphaEnvelope: 0, flowAngleRad: -0.22 };
  }

  // Soft feathered hairline root entry (breaks up harsh forehead boundary)
  const bottomFeather = Math.min(1, (v - lowerContour) / (layerIndex === 3 ? 0.22 : 0.15));
  // Soft tapered crown tips
  const topFeather = Math.min(1, (upperContour - v) / 0.18);
  // Side temple feather
  const sideFeather = Math.min(1, Math.max(0, (0.98 - absS) / 0.16));

  const smooth = (x: number) => x * x * (3 - 2 * x);
  const env = smooth(bottomFeather) * smooth(topFeather) * smooth(sideFeather);

  // Characteristic directional sweep flow: rises from left temple, arches across front crown, sweeps right & back
  const sweepCurve =
    -0.28 * Math.cos(u * Math.PI * 0.9) -
    0.34 * (1 - v) * (u < 0.5 ? 1 : -0.6) +
    (layerIndex === 0 ? 0.22 : 0);

  return {
    alphaEnvelope: env,
    flowAngleRad: sweepCurve,
  };
}

export interface BuiltTrumpHairTextureSet {
  layerAlphas: HTMLCanvasElement[];
  normalShiftCanvas: HTMLCanvasElement;
  estimatedGpuMb: number;
}

/**
 * Generates 4 synchronized procedural hair-card layer textures + tangent normal/specular-shift map
 * for the Trump-inspired swept blonde reference hairstyle.
 */
export function buildTrumpHairTextureSet(size = 512): BuiltTrumpHairTextureSet {
  const layerAlphas: HTMLCanvasElement[] = [];

  // Natural blonde / warm honey / golden-ash palette (desaturated realistically — never neon yellow!)
  const palettes: Array<Array<[number, number, number]>> = [
    // Layer 0 (rear shadow/volume): deeper warm golden-brown roots
    [
      [118, 92, 56],
      [138, 108, 66],
      [158, 126, 78],
      [104, 80, 48],
    ],
    // Layer 1 (mid swept body): rich honey-blonde + muted wheat
    [
      [148, 118, 72],
      [172, 138, 84],
      [186, 152, 96],
      [132, 104, 64],
    ],
    // Layer 2 (front pompadour deck): layered sunlit blonde + golden-wheat + subtle ash
    [
      [168, 136, 84],
      [194, 160, 102],
      [212, 180, 120],
      [154, 126, 82],
      [224, 196, 142],
    ],
    // Layer 3 (top translucent flyaway highlights): fine bright champagne & wheat strands
    [
      [218, 192, 138],
      [232, 210, 160],
      [198, 170, 114],
      [240, 224, 182],
    ],
  ];

  const strandCounts = [5800, 7200, 8800, 3800];

  for (let layerIdx = 0; layerIdx < TRUMP_WIG_LAYERS.length; layerIdx++) {
    const rand = mulberry32(41009 + layerIdx * 7919);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      const palette = palettes[layerIdx];
      // Cohesive root volume under-layer with dark-golden depth crevices so core crown never looks cotton-transparent
      if (layerIdx <= 2) {
        const gridN = 128;
        const tmp = document.createElement('canvas');
        tmp.width = gridN;
        tmp.height = gridN;
        const tCtx = tmp.getContext('2d');
        if (tCtx) {
          const img = tCtx.createImageData(gridN, gridN);
          const baseCol = palette[0];
          const maxBaseAlpha = layerIdx === 0 ? 225 : layerIdx === 1 ? 185 : 120;
          for (let gy = 0; gy < gridN; gy++) {
            const v = 1 - (gy + 0.5) / gridN;
            for (let gx = 0; gx < gridN; gx++) {
              const u = (gx + 0.5) / gridN;
              const { alphaEnvelope } = evaluateTrumpHairLayerEnvelope(u, v, layerIdx);
              if (alphaEnvelope > 0.02) {
                const o = (gy * gridN + gx) * 4;
                // Sculpted directional lock grooves (creates visible comb-over wave shadows!)
                const lockGroove = 0.8 + 0.22 * Math.sin(v * 34 + Math.sin(u * 6.5) * 2.2);
                const rootDarken = 0.72 + Math.pow(v, 0.7) * 0.34;
                const shade = lockGroove * rootDarken;
                img.data[o] = Math.min(255, Math.round(baseCol[0] * shade));
                img.data[o + 1] = Math.min(255, Math.round(baseCol[1] * shade));
                img.data[o + 2] = Math.min(255, Math.round(baseCol[2] * shade));
                img.data[o + 3] = Math.round(Math.pow(alphaEnvelope, 0.78) * maxBaseAlpha);
              }
            }
          }
          tCtx.putImageData(img, 0, 0);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(tmp, 0, 0, size, size);
        }
      }

      // Pass A: Cohesive sweeping lock ribbons (gives recognizable sculpted swept-blonde structure, not hazy fuzz!)
      ctx.lineCap = 'round';
      const ribbonCount = layerIdx === 2 ? 260 : layerIdx === 1 ? 210 : layerIdx === 0 ? 180 : 95;
      for (let rIdx = 0; rIdx < ribbonCount; rIdx++) {
        const u = 0.06 + rand() * 0.86;
        const v = 0.1 + rand() * 0.8;
        const { alphaEnvelope, flowAngleRad } = evaluateTrumpHairLayerEnvelope(u, v, layerIdx);
        if (alphaEnvelope < 0.18) continue;

        const x0 = u * size;
        const y0 = (1 - v) * size;
        const len = (52 + rand() * 68) * (size / 512) * (0.7 + 0.3 * alphaEnvelope);
        const angle = flowAngleRad + (rand() - 0.5) * 0.12;
        const x1 = x0 + Math.cos(angle) * len;
        const y1 = y0 + Math.sin(angle) * len;
        const arch = (rand() - 0.3) * len * 0.22;
        const cx = (x0 + x1) * 0.5 - Math.sin(angle) * arch;
        const cy = (y0 + y1) * 0.5 + Math.cos(angle) * arch;

        const [r, g, b] = palette[Math.floor(rand() * palette.length)];
        const isShadowCrevice = rand() < 0.34;
        const tone = isShadowCrevice ? 0.66 : 1.04;
        ctx.strokeStyle = `rgba(${Math.min(255, Math.round(r * tone))}, ${Math.min(
          255,
          Math.round(g * tone)
        )}, ${Math.min(255, Math.round(b * tone))}, ${(0.42 * alphaEnvelope).toFixed(3)})`;
        ctx.lineWidth = (4.0 + rand() * 4.5) * (size / 512);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
      }

      // Pass B: Thousands of crisp individual curved blonde strands following the coiffure flow field
      const count = strandCounts[layerIdx];
      for (let i = 0; i < count; i++) {
        const u = 0.03 + rand() * 0.94;
        const v = 0.04 + rand() * 0.92;
        const { alphaEnvelope, flowAngleRad } = evaluateTrumpHairLayerEnvelope(u, v, layerIdx);
        if (alphaEnvelope < 0.04) continue;
        if (rand() > Math.pow(alphaEnvelope, 0.58)) continue;

        const x0 = u * size;
        const y0 = (1 - v) * size;
        const baseLen = (layerIdx >= 2 ? 32 : 24) + rand() * (layerIdx >= 2 ? 46 : 30);
        const len = baseLen * (size / 512) * (0.65 + 0.35 * alphaEnvelope);
        const angle = flowAngleRad + (rand() - 0.5) * 0.22;

        const x1 = x0 + Math.cos(angle) * len;
        const y1 = y0 + Math.sin(angle) * len;
        const arch = (rand() - 0.35) * len * 0.24;
        const cx = (x0 + x1) * 0.5 - Math.sin(angle) * arch;
        const cy = (y0 + y1) * 0.5 + Math.cos(angle) * arch;

        const [r, g, b] = palette[Math.floor(rand() * palette.length)];
        const clumpFactor = 0.8 + 0.34 * Math.sin(u * 42 + v * 22);
        const cr = Math.min(255, Math.round(r * clumpFactor));
        const cg = Math.min(255, Math.round(g * clumpFactor));
        const cb = Math.min(255, Math.round(b * clumpFactor));

        const alpha = Math.min(
          0.95,
          (layerIdx === 3 ? 0.65 : 0.84) * alphaEnvelope * (0.58 + 0.42 * rand())
        );

        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = (layerIdx === 3 ? 0.75 + rand() * 1.05 : 1.0 + rand() * 1.55) * (size / 512);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
      }

      // Soft translucent forehead hairline alpha taper to eliminate hard geometric edges
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      const grad = ctx.createLinearGradient(0, size, 0, size * 0.78);
      grad.addColorStop(0.0, 'rgba(0,0,0,0.0)');
      grad.addColorStop(0.35, 'rgba(0,0,0,0.72)');
      grad.addColorStop(1.0, 'rgba(0,0,0,1.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
    }

    layerAlphas.push(canvas);
  }

  // Procedural tangent-space normal & Kajiya-Kay specular-shift map (256x256)
  const nSize = 256;
  const normalShiftCanvas = document.createElement('canvas');
  normalShiftCanvas.width = nSize;
  normalShiftCanvas.height = nSize;
  const nCtx = normalShiftCanvas.getContext('2d');
  if (nCtx) {
    const nImg = nCtx.createImageData(nSize, nSize);
    for (let py = 0; py < nSize; py++) {
      const v = 1 - (py + 0.5) / nSize;
      for (let px = 0; px < nSize; px++) {
        const u = (px + 0.5) / nSize;
        const { flowAngleRad } = evaluateTrumpHairLayerEnvelope(u, v, 2);
        // High-frequency anisotropic fiber grooves perpendicular to sweep flow
        const wave = Math.sin((u * Math.sin(flowAngleRad) + v * Math.cos(flowAngleRad)) * 220 + Math.sin(u * 28) * 3.5);
        const nx = -Math.sin(flowAngleRad) * wave * 0.48;
        const ny = Math.cos(flowAngleRad) * wave * 0.48;
        const nz = Math.sqrt(Math.max(0.25, 1 - nx * nx - ny * ny));
        const shift = 0.5 + 0.45 * Math.sin(u * 85 + v * 22);
        const o = (py * nSize + px) * 4;
        nImg.data[o] = Math.round((nx * 0.5 + 0.5) * 255);
        nImg.data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        nImg.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        nImg.data[o + 3] = Math.round(shift * 255);
      }
    }
    nCtx.putImageData(nImg, 0, 0);
  }

  const estimatedGpuMb = Number(
    ((size * size * 4 * layerAlphas.length + nSize * nSize * 4) / (1024 * 1024)).toFixed(2)
  );

  return {
    layerAlphas,
    normalShiftCanvas,
    estimatedGpuMb,
  };
}
