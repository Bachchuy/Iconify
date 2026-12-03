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
    const renderer=new FacialHairRenderer();
    try {
      await video.play();
      await new Promise(r=>video.requestVideoFrameCallback(()=>r()));
      const init=renderer.initialize(out,320,240);
      if(!init.supported)throw Error('WebGL2 unavailable');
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
}finally{
  ws?.close();chrome?.kill();server?.kill();
  await sleep(500);
  try{rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:150});}catch{}
}
