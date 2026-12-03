import { IMAGE_MODELS, type ImageProviderId } from '../../shared/imageProviders';

export class ImageProviderError extends Error {
  constructor(public readonly code:string, public readonly status:number, message:string) { super(message); }
}
export function classifyProviderError(provider:ImageProviderId,status:number,detail=''):ImageProviderError {
  const d=detail.toLowerCase();
  const name=provider==='cloudflare'?'Cloudflare':'Gemini';
  if(status===429||d.includes('resource_exhausted')||d.includes('3036')) return new ImageProviderError('PROVIDER_QUOTA',429,name+': rate limit or provider quota reached.');
  if(status===402||d.includes('billing')||d.includes('5035')||d.includes('paid plan')) return new ImageProviderError('PROVIDER_BILLING',402,name+': this operation requires a billing-enabled plan.');
  if(status===401||d.includes('api_key_invalid')||d.includes('api key not valid')) return new ImageProviderError('PROVIDER_AUTH',401,name+': invalid or expired API credential.');
  if(status===403||d.includes('permission_denied')) return new ImageProviderError('PROVIDER_PERMISSION',403,name+': API credential or account lacks permission for this model.');
  if(status===400||status===422) return new ImageProviderError('PROVIDER_INPUT',422,name+': model rejected the input. Try a different portrait or settings.');
  if(status===404) return new ImageProviderError('PROVIDER_MODEL_UNAVAILABLE',502,name+': configured model is unavailable.');
  return new ImageProviderError('PROVIDER_UNAVAILABLE',502,name+': upstream service error. Try again later.');
}
export function jpegDimensions(bytes:Uint8Array):{width:number;height:number}|null {
  if(bytes[0]!==255||bytes[1]!==216)return null;
  let i=2;
  while(i+3<bytes.length){
    if(bytes[i++]!==255)return null;
    while(bytes[i]===255)i++;
    const m=bytes[i++];if(m===217||m===218)return null;
    if(m===1||(m>=208&&m<=215))continue;
    const n=(bytes[i]<<8)|bytes[i+1];
    if(n<2||i+n>bytes.length)return null;
    if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m)){
      if(n<8)return null;
      const height=(bytes[i+3]<<8)|bytes[i+4],width=(bytes[i+5]<<8)|bytes[i+6];
      return width&&height?{width,height}:null;
    }
    i+=n;
  }
  return null;
}
export function outputSize(width:number,height:number) {
  const round=(n:number)=>Math.max(256,Math.min(1024,Math.round(n/32)*32));
  const s=1024/Math.max(width,height);return {width:round(width*s),height:round(height*s)};
}
export function detectImageMime(bytes:Uint8Array):string|null {
  if(bytes.length<12)return null;
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
  if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return 'image/png';
  if(Buffer.from(bytes.subarray(0,4)).toString()==='RIFF'&&Buffer.from(bytes.subarray(8,12)).toString()==='WEBP')return 'image/webp';
  return null;
}
export interface ProviderInput { original:Buffer; mimeType:string; guidance?:Buffer; prompt:string }
export interface ProviderOutput { base64:string; mimeType:string; model:string }
export async function generateCloudflareImage(input:ProviderInput, config:{accountId:string;token:string},fetcher:typeof fetch=fetch):Promise<ProviderOutput> {
  const {accountId,token}=config;
  if(!/^[a-f0-9]{32}$/i.test(accountId)||!token)throw new ImageProviderError('PROVIDER_NOT_CONFIGURED',503,'Cloudflare: set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in .env.');
  const size=jpegDimensions(input.original);
  if(input.mimeType!=='image/jpeg'||!size||Math.max(size.width,size.height)>511)throw new ImageProviderError('PROVIDER_INPUT',422,'Cloudflare requires JPEG reference images smaller than 512×512. Refresh and retry.');
  const form=new FormData();
  const output=outputSize(size.width,size.height);
  form.append('width',String(output.width));form.append('height',String(output.height));
  form.append('input_image_0',new Blob([new Uint8Array(input.original)],{type:'image/jpeg'}),'original.jpg');
  if(input.guidance){
    const g=jpegDimensions(input.guidance);
    if(!g||Math.max(g.width,g.height)>511)throw new ImageProviderError('PROVIDER_INPUT',422,'Cloudflare AR preview must be smaller than 512×512.');
    form.append('input_image_1',new Blob([new Uint8Array(input.guidance)],{type:'image/jpeg'}),'guidance.jpg');
  }
  form.append('prompt', 'Edit image 0, preserving the exact identity, face, expression and pose of the person. '+(input.guidance?'Image 1 is only a reference for the target cosmetic styling, not a replacement face. ':'')+input.prompt);
  let response:Response;
  try { response=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+accountId+'/ai/run/'+IMAGE_MODELS.cloudflare,{method:'POST',headers:{Authorization:'Bearer '+token},body:form,signal:AbortSignal.timeout(90000)}); }
  catch {throw new ImageProviderError('PROVIDER_UNAVAILABLE',502,'Cloudflare: network error or timeout.');}
  if(!response.ok){const detail=await response.text().catch(()=> '');throw classifyProviderError('cloudflare',response.status,detail);}
  const data=await response.json().catch(()=>null) as {success?:boolean;result?:{image?:string};image?:string;errors?:unknown}|null;
  if(!data||data.success===false)throw classifyProviderError('cloudflare',502,JSON.stringify(data?.errors??''));
  const image=data.result?.image??data.image;
  if(typeof image!=='string'||image.length>24_000_000)throw new ImageProviderError('PROVIDER_INVALID_RESPONSE',502,'Cloudflare: no valid image returned.');
  const base64=image.replace(/^data:image\/(?:png|jpeg|webp);base64,/,'');
  const mimeType=detectImageMime(Buffer.from(base64,'base64'));
  if(!mimeType)throw new ImageProviderError('PROVIDER_INVALID_RESPONSE',502,'Cloudflare: invalid image output.');
  return {base64,mimeType,model:IMAGE_MODELS.cloudflare};
}
