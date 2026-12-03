/** Photographic transparent source textures already bundled with Iconify.
 * No procedural silhouette or vector fallback: an undecoded texture stays unavailable.
 */
export const GOJO_ASSET_SIZE = 400;
export type GojoLayer = 'backHair' | 'sideHairLeft' | 'sideHairRight' | 'frontBangs' | 'highlights' | 'blindfold' | 'sixEyes';
let hair: HTMLImageElement | undefined;
let blindfold: HTMLImageElement | undefined;
let iris: HTMLCanvasElement | undefined;
function load(url: string) {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
}
export function getGojoTextures() {
  hair ??= load('/ar-assets/gojo-hair.webp');
  blindfold ??= load('/ar-assets/gojo-blindfold.webp');
  if (!iris) {
    iris = document.createElement('canvas');
    iris.width = iris.height = 96;
    const ec = iris.getContext('2d')!;
    const grad = ec.createRadialGradient(48,48,7,48,48,46);
    grad.addColorStop(0,'#101a27'); grad.addColorStop(.23,'#132337');
    grad.addColorStop(.37,'#4582a2'); grad.addColorStop(.62,'#a3d9ec');
    grad.addColorStop(.84,'#4b93b2'); grad.addColorStop(1,'#173a57');
    ec.fillStyle=grad;ec.beginPath();ec.arc(48,48,46,0,Math.PI*2);ec.fill();
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36, r=19+(i%7);
      ec.strokeStyle=i%3?'rgba(221,245,255,.24)':'rgba(15,49,79,.38)';
      ec.beginPath();ec.moveTo(48+Math.cos(a)*r,48+Math.sin(a)*r);
      ec.lineTo(48+Math.cos(a+.025)*(39+i%5),48+Math.sin(a+.025)*(39+i%5));ec.stroke();
    }
  }
  return {hair,blindfold,iris};
}
export function textureReady(img: HTMLImageElement): boolean { return img.complete && img.naturalWidth > 0; }
export async function preloadGojoTextures() {
  const t=getGojoTextures();
  await Promise.all([t.hair.decode(),t.blindfold.decode()]);
}
/** Non-overlapping source crops preserve photographed hair and avoid translucent
 * double-drawing. All regions share one head pose to avoid visible seams. */
export const GOJO_HAIR_REGIONS = {
  backHair: [0,0,1,.49],
  sideHairLeft: [0,.49,.27,.51],
  sideHairRight: [.73,.49,.27,.51],
  frontBangs: [.27,.49,.46,.51],
} as const;
