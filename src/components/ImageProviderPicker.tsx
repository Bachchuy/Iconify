import React from 'react';
import { IMAGE_MODELS, type ImageProviderId, type ImageProviderStatus } from '../shared/imageProviders';
import type { Language } from '../types/iconify';
export function ImageProviderPicker({lang,value,providers,onChange,disabled}:{lang:Language;value:ImageProviderId;providers:ImageProviderStatus[];onChange:(v:ImageProviderId)=>void;disabled?:boolean}){
 const selected=providers.find(p=>p.id===value);
 return <label className="block space-y-1 text-xs">
  <span className="font-semibold">{lang==='vi'?'Model tạo ảnh AI':'AI image model'}</span>
  <select aria-label="AI image provider" data-testid="image-provider" value={value} disabled={disabled} onChange={e=>onChange(e.target.value as ImageProviderId)} className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2.5 text-xs">
   <option value="cloudflare">Cloudflare · FLUX.2 Klein 4B</option>
   <option value="gemini">Gemini · Nano Banana (Billing may apply)</option>
  </select>
  <span className="block text-[11px] text-zinc-500">{selected?.configured? (lang==='vi'?'Đã cấu hình key; quota theo nhà cung cấp.':'Credentials configured; provider quota applies.'): (lang==='vi'?'Chưa cấu hình hoặc chưa xác minh key.':'Credentials not configured or not verified.')}</span>
  <span className="block text-[10px] text-zinc-500">{lang==='vi'?'Ảnh sẽ được gửi đến nhà cung cấp đã chọn. Không tự chuyển sang API trả phí.':'Images are sent to the selected provider. No automatic paid fallback.'}</span>
 </label>;
}
