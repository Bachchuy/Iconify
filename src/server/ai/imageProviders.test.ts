import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyProviderError, generateCloudflareImage, jpegDimensions, outputSize } from './imageProviders';
import { DEFAULT_IMAGE_PROVIDER, IMAGE_MODELS, isImageProviderId } from '../../shared/imageProviders';
const jpeg=Buffer.from([255,216,255,192,0,11,8,1,128,1,0,1,1,17,0,255,217]);
const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
const config={accountId:'a'.repeat(32),token:'test-token'};
test('Cloudflare default and explicit provider allowlist',()=>{
 assert.equal(DEFAULT_IMAGE_PROVIDER,'cloudflare');assert.equal(isImageProviderId('gemini'),true);assert.equal(isImageProviderId('unknown'),false);
});
test('reference dimensions and aspect-preserving output size',()=>{
 assert.deepEqual(jpegDimensions(jpeg),{width:256,height:384});
 assert.deepEqual(outputSize(256,384),{width:672,height:1024});
 assert.equal(jpegDimensions(png),null);
});
test('Cloudflare multipart edit sends binary references, not text-only generation',async()=>{
 let calls=0;
 const mock:typeof fetch=async (url,init)=>{
  calls++;assert.equal(String(url),'https://api.cloudflare.com/client/v4/accounts/'+config.accountId+'/ai/run/'+IMAGE_MODELS.cloudflare);
  assert.equal(init?.method,'POST');const form=init?.body as FormData;
  assert.ok(form.get('input_image_0') instanceof Blob);assert.ok(form.get('input_image_1') instanceof Blob);
  assert.equal(form.get('width'),'672');assert.equal(form.get('height'),'1024');
  assert.match(String(form.get('prompt')),/Edit image 0/);
  return Response.json({success:true,result:{image:png.toString('base64')}});
 };
 const result=await generateCloudflareImage({original:jpeg,mimeType:'image/jpeg',guidance:jpeg,prompt:'change hair only'},config,mock);
 assert.equal(result.mimeType,'image/png');assert.equal(result.model,IMAGE_MODELS.cloudflare);assert.equal(calls,1);
});
test('provider errors do not imply billing or silently fall back',async()=>{
 assert.equal(classifyProviderError('gemini',429,'resource_exhausted').code,'PROVIDER_QUOTA');
 assert.equal(classifyProviderError('gemini',403).code,'PROVIDER_PERMISSION');
 assert.equal(classifyProviderError('gemini',400,'API_KEY_INVALID').code,'PROVIDER_AUTH');
 assert.equal(classifyProviderError('cloudflare',403,'5035').code,'PROVIDER_BILLING');
 let calls=0;
 await assert.rejects(generateCloudflareImage({original:jpeg,mimeType:'image/jpeg',prompt:'test'},config,async()=>{calls++;return Response.json({errors:[{code:3036}]},{status:429});}),{code:'PROVIDER_QUOTA'});
 assert.equal(calls,1);
 await assert.rejects(generateCloudflareImage({original:jpeg,mimeType:'image/jpeg',prompt:'test'},{accountId:'',token:''}),{code:'PROVIDER_NOT_CONFIGURED'});
});
