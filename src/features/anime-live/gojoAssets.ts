/** Original layered 2.5D artwork in a shared 400-unit head-local coordinate system.
 * Rasterized once per renderer lifetime, never in the per-frame drawing loop.
 * Hair silhouette is authored independently of the user's existing hair mask.
 */
export const GOJO_ASSET_SIZE = 400;
export type GojoLayer = 'backHair' | 'sideHairLeft' | 'sideHairRight' | 'frontBangs' | 'highlights' | 'blindfold' | 'sixEyes';

const hairPaths: Record<Exclude<GojoLayer, 'blindfold' | 'sixEyes'>, string[]> = {
  backHair: [
    'M78 227 Q44 198 48 151 L25 164 Q46 121 75 103 L44 92 Q77 80 101 77 L91 47 Q121 58 143 64 L146 26 Q170 40 191 56 L213 16 Q227 37 235 58 L272 29 Q272 55 281 66 L319 51 Q313 74 326 87 L365 84 Q350 102 345 123 L380 141 Q356 151 345 169 L360 195 Q332 192 320 222 Q291 170 200 162 Q109 170 78 227 Z',
  ],
  sideHairLeft: [
    'M96 115 Q70 103 48 132 Q66 133 63 151 L37 174 L61 174 Q56 203 77 239 L87 211 L96 226 Q91 191 113 166 L130 127 Z',
    'M103 122 Q73 146 72 192 Q89 171 103 155 L119 130 Z',
  ],
  sideHairRight: [
    'M296 109 Q330 104 350 137 L334 143 L368 180 L344 177 Q345 207 322 240 L315 211 L303 225 Q312 186 286 163 L273 126 Z',
    'M296 123 Q327 148 332 195 Q314 169 294 152 Z',
  ],
  frontBangs: [
    'M88 150 Q90 101 127 83 Q110 111 105 143 Q139 105 156 68 Q160 111 139 155 Q178 117 188 52 Q199 100 182 155 Q220 112 228 67 Q242 111 220 153 Q256 126 270 91 Q282 128 263 162 Q294 141 303 113 Q320 143 305 172 L287 195 L288 163 Q263 178 249 208 L247 175 Q225 185 213 213 L209 171 Q186 185 166 216 L170 171 Q144 183 127 205 L130 168 Q105 183 93 201 Q92 170 88 150 Z',
    'M109 151 Q134 117 155 104 Q145 147 127 168 Z',
    'M173 154 Q197 124 208 97 Q211 137 190 164 Z',
    'M230 154 Q255 124 262 114 Q267 143 249 169 Z',
  ],
  highlights: [
    'M105 113 Q130 88 142 76 Q130 110 111 131 Z',
    'M157 123 Q177 86 185 69 Q185 112 170 132 Z',
    'M213 116 Q230 94 231 80 Q241 107 226 132 Z',
    'M265 128 Q278 113 280 101 Q291 127 278 142 Z',
    'M76 145 Q80 127 92 119 Q87 141 79 156 Z',
    'M321 137 Q336 151 338 169 Q326 154 319 149 Z',
  ],
};
export function buildGojoAssets(): Record<GojoLayer, HTMLCanvasElement> {
  const make = (size = GOJO_ASSET_SIZE) => {
    const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size; return canvas;
  };
  const result = {} as Record<GojoLayer, HTMLCanvasElement>;
  for (const [key, paths] of Object.entries(hairPaths)) {
    const canvas = make(); const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(110, 34, 250, 228);
    const back = key === 'backHair';
    grad.addColorStop(0, back ? '#e0e8f3' : '#ffffff');
    grad.addColorStop(.43, back ? '#aab9cd' : '#edf3fb');
    grad.addColorStop(.78, back ? '#8292ae' : '#c4d0e3');
    grad.addColorStop(1, back ? '#586c8b' : '#8fa1bf');
    for (let i = 0; i < paths.length; i++) {
      const path = new Path2D(paths[i]);
      ctx.fillStyle = key === 'highlights' ? 'rgba(255,255,255,.62)' : grad;
      ctx.fill(path);
      if (key !== 'highlights') {
        ctx.strokeStyle = i === 0 ? 'rgba(71,91,126,.48)' : 'rgba(101,120,151,.25)';
        ctx.lineWidth = i === 0 ? 1.8 : 1; ctx.lineJoin = 'round'; ctx.stroke(path);
      }
    }
    result[key as GojoLayer] = canvas;
  }
  const blindfold = make(); const bc = blindfold.getContext('2d')!;
  const band = new Path2D('M84 207 Q199 190 316 207 L311 250 Q200 267 89 250 Z');
  const cloth = bc.createLinearGradient(0, 201, 0, 258);
  cloth.addColorStop(0, '#303748'); cloth.addColorStop(.3, '#0c101b'); cloth.addColorStop(.8, '#101722'); cloth.addColorStop(1, '#252c3b');
  bc.fillStyle = cloth; bc.fill(band); bc.strokeStyle = '#080c15'; bc.lineWidth = 2; bc.stroke(band);
  bc.strokeStyle = 'rgba(136,151,174,.25)'; bc.beginPath(); bc.moveTo(91,211); bc.quadraticCurveTo(200,197,309,211); bc.stroke();
  result.blindfold = blindfold;
  const eyes = make(96); const ec = eyes.getContext('2d')!;
  const iris = ec.createRadialGradient(48,48,7,48,48,46);
  iris.addColorStop(0, '#081d42'); iris.addColorStop(.25, '#102f6c'); iris.addColorStop(.4, '#27caff'); iris.addColorStop(.68, '#9fefff'); iris.addColorStop(.86, '#1679c4'); iris.addColorStop(1, '#0a386d');
  ec.fillStyle = iris; ec.beginPath(); ec.arc(48,48,46,0,Math.PI*2); ec.fill();
  for (let i=0;i<36;i++) { const a=i*Math.PI/18; ec.strokeStyle=i%3?'rgba(228,254,255,.45)':'rgba(0,57,144,.55)'; ec.beginPath(); ec.moveTo(48+Math.cos(a)*19,48+Math.sin(a)*19); ec.lineTo(48+Math.cos(a)*42,48+Math.sin(a)*42); ec.stroke(); }
  ec.fillStyle='rgba(255,255,255,.9)'; ec.beginPath(); ec.ellipse(33,29,8,5,-.5,0,Math.PI*2); ec.fill();
  result.sixEyes = eyes;
  return result;
}
