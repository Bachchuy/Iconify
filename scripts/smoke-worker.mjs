// Local browser smoke test: actual classic Worker + same-origin MediaPipe WASM/model.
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
    server=spawn(process.execPath,['--import','tsx','server.ts'],{cwd:process.cwd(),env:{...process.env,NODE_ENV:'production'},stdio:'ignore',windowsHide:true});
  }
  const health=await waitFor(()=>getJson(origin+'/api/health'));
  if(!health.ok||!health.mediapipeWasmReady)throw Error('Local server or WASM unavailable');
  chrome=spawn(browser,['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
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
    const worker=new Worker('/mediapipe-face-worker.js');
    let id=0;
    function ask(payload,transfer=[]){return new Promise((resolve,reject)=>{
      const requestId=++id;
      const timer=setTimeout(()=>{cleanup();reject(Error(payload.type+' timeout'));},20000);
      function cleanup(){clearTimeout(timer);worker.removeEventListener('message',receive);worker.removeEventListener('error',error);}
      function error(e){cleanup();reject(Error(e.message));}
      function receive(e){if(e.data.requestId!==requestId)return;cleanup();resolve(e.data);}
      worker.addEventListener('message',receive);worker.addEventListener('error',error);
      worker.postMessage({...payload,requestId},transfer);
    });}
    try{
      const init=await ask({type:'init',bundleUrl:location.origin+'/mediapipe-wasm/vision_bundle.js',modelUrl:location.origin+'/api/mediapipe/face_landmarker.task',wasmPath:location.origin+'/mediapipe-wasm',delegate:'CPU',runningMode:'VIDEO',outputMatrix:true});
      if(!init.ok||!init.executedInWorker)throw Error(init.error||'Worker handshake failed');
      const c=document.createElement('canvas');c.width=320;c.height=240;
      const ctx=c.getContext('2d');ctx.fillStyle='#808080';ctx.fillRect(0,0,c.width,c.height);
      const bitmap=await createImageBitmap(c);
      const blank=await ask({type:'detect',mode:'VIDEO',timestampMs:100,bitmap},[bitmap]);
      if(!blank.ok||blank.landmarksFlat!==null)throw Error(blank.error||'Blank frame should return no face');
      const image=new Image();image.src='/src/assets/images/demo_zelensky_look_1796034717469.jpg';await image.decode();
      const portrait=await createImageBitmap(image,{resizeWidth:320,resizeHeight:320});
      const face=await ask({type:'detect',mode:'VIDEO',timestampMs:200,bitmap:portrait},[portrait]);
      if(!face.ok||!face.landmarksFlat||face.landmarksFlat.length!==1404||face.matrix4x4?.length!==16)throw Error(face.error||'Portrait landmarks/matrix unavailable');
      return {ok:true,classicWorker:init.executedInWorker,delegate:init.delegateActual,blankNoFace:true,portraitLandmarks:face.landmarksFlat.length/3,matrixElements:face.matrix4x4.length,initTimeMs:init.initTimeMs,portraitInferenceMs:face.inferenceMs,certifiesPhysicalWebcam:false};
    }finally{worker.terminate();}
  })()`;
  const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  if(!result.result.value?.ok)throw Error('Unexpected smoke output');
  console.log(JSON.stringify(result.result.value,null,2));
}finally{
  ws?.close();chrome?.kill();server?.kill();
  await sleep(500);
  try{rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:150});}catch{}
}
