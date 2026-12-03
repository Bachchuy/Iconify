// Local browser smoke test: Native V2 video texture + static texture + mirror pixel readback.
// No camera, account login, paid AI, or physical GPU certification.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const roots=[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA].filter(Boolean);
const browser=process.env.ICONIFY_BROWSER || roots.flatMap(root=>[
  path.join(root,'Google','Chrome','Application','chrome.exe'),
  path.join(root,'Microsoft','Edge','Application','msedge.exe')
]).find(existsSync);
if(!browser||!existsSync(browser))throw new Error('Set ICONIFY_BROWSER to a local Chrome/Edge executable');
const origin='http://127.0.0.1:3000';
async function waitFor(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){try{const r=await fn();if(r)return r;}catch{}await sleep(150);}throw Error('Timeout waiting for local service');}
const profile=mkdtempSync(path.join(os.tmpdir(),'iconify-smoke-'));
let server,chrome,ws;
const getJson=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
try{
  let existing=false;
  try{await getJson(origin+'/api/health');existing=true;}catch{}
  if(existing&&!process.argv.includes('--existing'))throw Error('Port 3000 occupied. Stop local server, or pass --existing to use the running Iconify server.');
  if(!existing){
    server=spawn(process.execPath,['--import','tsx','server.ts'],{cwd:process.cwd(),env:{...process.env,NODE_ENV:'development'},stdio:'ignore',windowsHide:true});
  }
  const health=await waitFor(()=>getJson(origin+'/api/health'));
  if(!health.ok||!health.mediapipeWasmReady)throw Error('Local server or WASM unavailable');
  chrome=spawn(browser,['--headless=new','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
  const port=await waitFor(()=>Number(readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]));
  const page=await waitFor(async()=>{const targets=await getJson('http://127.0.0.1:'+port+'/json/list');return targets.find(x=>x.type==='page');});
  ws=new WebSocket(page.webSocketDebuggerUrl);
  await once(ws,'open');
  let seq=0;
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq;const timer=setTimeout(()=>{ws.removeEventListener('message',receive);reject(Error(method+' timeout'));},45000);
    function receive(e){const m=JSON.parse(e.data);if(m.id!==id)return;clearTimeout(timer);ws.removeEventListener('message',receive);if(m.error)reject(Error(m.error.message));else resolve(m.result);}
    ws.addEventListener('message',receive);ws.send(JSON.stringify({id,method,params}));
  });
  await call('Page.navigate',{url:origin+'/api/health'});
  await waitFor(async()=>{const r=await call('Runtime.evaluate',{expression:'location.origin'});return r.result.value===origin;});
  const expression=`(async()=>{
    const {FacialHairRenderer}=await import('/src/features/ar-benchmark/FacialHairRenderer.ts');
    const src=document.createElement('canvas');src.width=320;src.height=240;
    const ctx=src.getContext('2d');ctx.fillStyle='#e04030';ctx.fillRect(0,0,160,240);ctx.fillStyle='#30b0e0';ctx.fillRect(160,0,160,240);
    const stream=src.captureStream(30);
    const video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=stream;
    document.body.append(video);
    const timer=setInterval(()=>{ctx.fillRect(160,0,160,240);},33);
    const out=document.createElement('canvas');out.width=320;out.height=240;
    const renderer=new FacialHairRenderer({live:true});
    try {
      await video.play();
      await new Promise(r=>video.requestVideoFrameCallback(()=>r()));
      const init=renderer.initialize(out,320,240);
      if(!init.supported)throw Error('WebGL2 unavailable');
      if(init.timerQuerySupported||renderer.getPixelExclusionAudit()!==null)throw Error('Live path must not run GPU timer or pixel audit');
      const render=(source,mirrored=false)=>{renderer.renderFrame({source,sourceWidth:320,sourceHeight:240,params:{mirrored,viewMode:'no_filter'}});const gl=out.getContext('webgl2');const left=new Uint8Array(4),right=new Uint8Array(4);gl.readPixels(80,120,1,1,gl.RGBA,gl.UNSIGNED_BYTE,left);gl.readPixels(240,120,1,1,gl.RGBA,gl.UNSIGNED_BYTE,right);return {left:[...left],right:[...right]};};
      const videoFrame=render(video),staticFrame=render(src),videoAgain=render(video,true);
      const red=p=>p[0]>150&&p[2]<100,blue=p=>p[2]>150&&p[0]<100;
      const mask=document.createElement('canvas');mask.width=320;mask.height=240;
      const m=mask.getContext('2d');m.fillStyle='#fff';m.fillRect(0,0,160,240);
      renderer.renderFrame({source:src,sourceWidth:320,sourceHeight:240,params:{mirrored:false,viewMode:'composite',hairRecolor:{mask,rgb:[1,1,1],strength:1,capturedAtMs:1}}});
      const gl=out.getContext('webgl2');const left=new Uint8Array(4),right=new Uint8Array(4);
      gl.readPixels(80,120,1,1,gl.RGBA,gl.UNSIGNED_BYTE,left);gl.readPixels(240,120,1,1,gl.RGBA,gl.UNSIGNED_BYTE,right);
      const recolored={left:[...left],right:[...right]};
      const maskOk=Math.abs(left[0]-left[1])<=2&&Math.abs(left[1]-left[2])<=2&&left[0]>100&&blue(right);
      const ok=red(videoFrame.left)&&blue(videoFrame.right)&&red(staticFrame.left)&&blue(staticFrame.right)&&blue(videoAgain.left)&&red(videoAgain.right)&&maskOk;
      return {ok,videoFrame,staticFrame,videoAgain,recolored,maskOk,videoDimensions:[video.videoWidth,video.videoHeight],renderer:init.webglRenderer};
    }finally{clearInterval(timer);stream.getTracks().forEach(t=>t.stop());video.remove();renderer.dispose();}
  })()`;
  const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  console.log(JSON.stringify(result.result.value,null,2));
  if(!result.result.value?.ok)throw Error('Camera texture regression');
  const gojoExpression="(async function(){\n  const {GojoHybridRenderer,withGojoMode}=await import('/src/features/anime-live/GojoHybridRenderer.ts');\n  const {getCharacterById}=await import('/src/features/character-library/registry.ts');\n  const {createDefaultDna}=await import('/src/features/character-dna/dnaLogic.ts');\n  const src=document.createElement('canvas');src.width=640;src.height=480;\n  const sc=src.getContext('2d');sc.fillStyle='#506478';sc.fillRect(0,0,640,480);\n  const stream=src.captureStream(30);const video=document.createElement('video');video.srcObject=stream;video.muted=true;video.playsInline=true;\n  document.body.append(video);const timer=setInterval(()=>sc.fillRect(0,0,640,480),33);\n  try {\n    await video.play();await new Promise(r=>video.requestVideoFrameCallback(()=>r()));\n    const out=document.createElement('canvas');out.width=640;out.height=480;const ctx=out.getContext('2d');\n    const {preloadGojoTextures}=await import('/src/features/anime-live/gojoAssets.ts');\n    await preloadGojoTextures();\n    const renderer=new GojoHybridRenderer();const dna=createDefaultDna(getCharacterById('satoru-gojo'));\n    const contour=(x,y)=>Array.from({length:16},(_,i)=>({x:x+.027*Math.cos(i*Math.PI/8),y:y+.02*Math.sin(i*Math.PI/8)}));\n    const pose={detected:true,confidence:1,centerX:.5,centerY:.55,eyeDistance:.15,templeWidth:.28,rollRad:0,yawDeg:0,pitchDeg:0,jawOpen:0,smileScore:0,anchors:{eyes:{x:.5,y:.55}},\n      leftIris:{x:.425,y:.55,r:.016},rightIris:{x:.575,y:.55,r:.016},leftEyeContour:contour(.425,.55),rightEyeContour:contour(.575,.55),rawLandmarks:Array.from({length:478},()=>({x:.5,y:.5}))};\n    const mask=document.createElement('canvas');mask.width=64;mask.height=48;const mc=mask.getContext('2d');mc.fillStyle='#fff';mc.fillRect(0,0,64,48);\n    const paint=(mode,opts={})=>{const status=renderer.render(ctx,video,opts.pose===undefined?pose:opts.pose,withGojoMode(dna,mode),false,Boolean(opts.compare),Boolean(opts.noFilter),opts.mask||null,1000,false);return {status,pixels:ctx.getImageData(0,0,640,480).data};};\n    const diff=(a,b,x0=0,y0=0,x1=640,y1=480)=>{let n=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*640+x)*4;if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>15)n++;}return n;};\n    const original=paint('normal',{noFilter:true}),normal=paint('normal'),blind=paint('blindfold'),eyes=paint('six_eyes');\n    const split=paint('normal',{compare:true}),missing=paint('six_eyes',{pose:{...pose,rawLandmarks:[]}}),occluded=paint('normal',{mask:{hairMask:mask,capturedAtMs:1000}});\n    const hairPixels=diff(normal.pixels,original.pixels,0,0,640,260);\n    const blindfoldPixels=diff(normal.pixels,blind.pixels,150,230,490,300);\n    const irisPixels=diff(normal.pixels,eyes.pixels,230,240,410,290);\n    const maskPixels=diff(normal.pixels,occluded.pixels);\n    const splitLeft=diff(original.pixels,split.pixels,0,0,320,480);\n    const ok=normal.status.hair&&blind.status.blindfold&&eyes.status.sixEyes&&!missing.status.sixEyes&&hairPixels>500&&blindfoldPixels>500&&irisPixels>40&&maskPixels>0&&splitLeft===0;\n    return {ok,hairPixels,blindfoldPixels,irisPixels,maskPixels,splitLeft,normal:normal.status,blindfold:blind.status,sixEyes:eyes.status,missingIris:missing.status};\n  }finally{clearInterval(timer);stream.getTracks().forEach(t=>t.stop());video.remove();}\n})()";
  const gojoResult=await call('Runtime.evaluate',{expression:gojoExpression,awaitPromise:true,returnByValue:true});
  if(gojoResult.exceptionDetails)throw Error(gojoResult.exceptionDetails.exception?.description||gojoResult.exceptionDetails.text);
  console.log('Gojo hybrid pixel smoke:',JSON.stringify(gojoResult.result.value,null,2));
  if(!gojoResult.result.value?.ok)throw Error('Gojo hybrid pixel regression');
  const photoExpression="(async function(){\n const {getArAssetsForIds,getOrLoadArAssetImage}=await import('/src/features/ar-rendering/arAssets.ts');\n const {renderArCompositeFrame}=await import('/src/features/ar-rendering/canvasRenderer.ts');\n const {getCharacterById}=await import('/src/features/character-library/registry.ts');\n const {createDefaultDna}=await import('/src/features/character-dna/dnaLogic.ts');\n const source=document.createElement('canvas');source.width=640;source.height=480;\n const sc=source.getContext('2d');sc.fillStyle='#506478';sc.fillRect(0,0,640,480);\n const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;const ctx=canvas.getContext('2d');\n const pose={detected:true,confidence:1,centerX:.5,centerY:.44,eyeDistance:.14,templeWidth:.23,jawWidth:.22,mouthWidth:.105,rollRad:0,yawDeg:0,pitchDeg:0,jawOpen:.15,smileScore:0,anchors:{eyes:{x:.5,y:.44},crown:{x:.5,y:.28},upper_lip:{x:.5,y:.55},chin_jaw:{x:.5,y:.68}},mouthCenter:{x:.5,y:.59},mouthInner:Array.from({length:20},(_,i)=>({x:.5+.027*Math.cos(i*Math.PI/10),y:.59+.009*Math.sin(i*Math.PI/10)}))};\n const results=[];\n for(const id of ['albert-einstein','karl-marx']){\n const preset=getCharacterById(id),dna=createDefaultDna(preset),assets=getArAssetsForIds(id==='karl-marx'?['hair-marx','beard-marx']:['hair-einstein','mustache-einstein']);\n for(const a of assets)getOrLoadArAssetImage(a);\n for(let i=0;i<60&&!assets.every(a=>getOrLoadArAssetImage(a));i++)await new Promise(r=>setTimeout(r,50));\n if(!assets.every(a=>{const img=getOrLoadArAssetImage(a);return img&&!img.src.startsWith('data:')}))throw Error('Photoreal assets unavailable: '+id);\n renderArCompositeFrame({ctx,source,sourceWidth:640,sourceHeight:480,canvasWidth:640,canvasHeight:480,mirrored:false,pose,assets,dna,characterId:id,photorealLive:true});\n const pixels=ctx.getImageData(0,0,640,480).data;\n const changed=(x0,y0,x1,y1)=>{let n=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*640+x)*4;if(Math.abs(pixels[i]-80)+Math.abs(pixels[i+1]-100)+Math.abs(pixels[i+2]-120)>15)n++;}return n};\n const hair=changed(0,0,640,160),facial=changed(150,240,490,470),belowChin=changed(150,327,490,470);\n results.push({id,hair,facial,belowChin,ok:hair>5000&&facial>500&&(id!=='karl-marx'||belowChin>1000)});\n }\n return {ok:results.every(x=>x.ok),results};\n})()";
  const photoResult=await call('Runtime.evaluate',{expression:photoExpression,awaitPromise:true,returnByValue:true});
  if(photoResult.exceptionDetails)throw Error(photoResult.exceptionDetails.exception?.description||photoResult.exceptionDetails.text);
  console.log('Photoreal volume smoke:',JSON.stringify(photoResult.result.value,null,2));
  if(!photoResult.result.value?.ok)throw Error('Photoreal volume regression');
}finally{
  ws?.close();chrome?.kill();server?.kill();
  await sleep(500);
  try{rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:150});}catch{}
}
