/** Experimental rotation extraction from column-major canonical facial transform.
 * Source: MediaPipe canonical-to-detected face transformation API.
 * No third-party implementation copied. Units/signs must be calibrated on webcam.
 */
export function extractCanonicalRotation(matrix:readonly number[]|undefined):{yawDeg:number;pitchDeg:number;rollDeg:number}|null{
  if(!matrix||matrix.length!==16||!matrix.every(Number.isFinite))return null;
  const a=[matrix[0],matrix[1],matrix[2]],b=[matrix[4],matrix[5],matrix[6]],c=[matrix[8],matrix[9],matrix[10]];
  const norm=(v:number[])=>Math.hypot(...v);
  const scales=[norm(a),norm(b),norm(c)];
  if(scales.some(n=>n<1e-6)||Math.max(...scales)/Math.min(...scales)>1.1)return null;
  const [x,y,z]=[a,b,c].map((v,i)=>v.map(n=>n/scales[i]));
  const dot=(u:number[],v:number[])=>u.reduce((s,n,i)=>s+n*v[i],0);
  const cross=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
  if(Math.abs(dot(x,y))>.03||Math.abs(dot(x,z))>.03||Math.abs(dot(y,z))>.03||dot(cross,z)<.97)return null;
  const d=180/Math.PI;
  const pitch=Math.atan2(-z[1],Math.hypot(z[0],z[2]))*d;
  if(Math.abs(pitch)>75)return null;
  return {yawDeg:Math.atan2(z[0],z[2])*d,pitchDeg:pitch,rollDeg:Math.atan2(x[1],y[1])*d};
}
