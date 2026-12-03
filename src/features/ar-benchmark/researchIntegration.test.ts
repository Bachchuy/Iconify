import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveFrameDiagnostics } from './liveFrameDiagnostics';
import { extractCanonicalRotation } from './canonicalPose';
import { OneEuroFilter } from './oneEuroFilter';
import { FaceLandmarkerWorkerClient } from './FaceLandmarkerWorkerClient';

test('ER-01 observed source and submission deduplication never certifies B2',()=>{
  const d=new LiveFrameDiagnostics();
  assert.equal(d.observeSource(0,0),1);
  assert.equal(d.recordSubmission(1,12,null),true);
  assert.equal(d.observeSource(0,16),1);
  assert.equal(d.recordSubmission(1,18,0),false);
  assert.equal(d.observeSource(.033,33),2);
  assert.equal(d.observeSource(.066,66),3);
  assert.equal(d.recordSubmission(2,70,0),false);
  assert.equal(d.recordSubmission(3,80,33),true);
  const snap=d.snapshot(100);
  assert.equal(snap.sourceFrames,3);
  assert.equal(snap.submittedFrames,2);
  assert.equal(snap.unsubmittedObservedFrames,1);
  assert.equal(snap.processingP95Ms,14);
  assert.equal(snap.trackingAgeP95Ms,47);
  assert.equal(snap.certifiesB2,false);
});
test('ER-03 canonical matrix rejects malformed, reflected and non-orthogonal transforms',()=>{
  const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const out=extractCanonicalRotation(identity)!;
  assert.equal(out.yawDeg,0);
  assert.equal(Math.abs(out.pitchDeg),0);
  assert.equal(out.rollDeg,0);
  const rad=Math.PI/6;
  const yaw=[Math.cos(rad),0,-Math.sin(rad),0,0,1,0,0,Math.sin(rad),0,Math.cos(rad),0,0,0,0,1];
  assert.ok(Math.abs(extractCanonicalRotation(yaw)!.yawDeg-30)<1e-8);
  for(const invalid of [identity.slice(0,15),[-1,...identity.slice(1)],[1,.6,...identity.slice(2)],[NaN,...identity.slice(1)]])assert.equal(extractCanonicalRotation(invalid),null);
});
test('ER-04 One Euro reduces stationary noise, adapts to motion and resets after gaps',()=>{
  const f=new OneEuroFilter();
  let energy=0;
  f.filter(.5,0);
  for(let i=1;i<61;i++){const x=f.filter(.5+(i%2?.02:-.02),i*33);energy+=(x-.5)**2;}
  assert.ok(energy<60*.02**2*.5);
  const before=f.filter(.5,2013);
  const next=f.filter(.9,2046);
  assert.ok(next>before && next<.9);
  assert.equal(f.filter(.1,2046),next);
  assert.equal(f.filter(.2,2500),.2);
  f.reset();assert.equal(f.filter(.7,0),.7);
});
class FakeWorker extends EventTarget {
  static last:FakeWorker;
  terminated=false;
  sent: {type:string;requestId:number;bitmap?:{close:()=>void}}[]=[];
  constructor(_url:string){super();FakeWorker.last=this;}
  postMessage(msg:FakeWorker['sent'][number]){this.sent.push(msg);}
  terminate(){this.terminated=true;}
  reply(data:object){this.dispatchEvent(new MessageEvent('message',{data}));}
}
test('ER-02 Worker client cancels initialization and ignores late handshake',async(t)=>{
  const oldWorker=globalThis.Worker, oldBitmap=globalThis.createImageBitmap;
  Object.assign(globalThis,{Worker:FakeWorker,createImageBitmap:async()=>({close(){}})});
  t.after(()=>Object.assign(globalThis,{Worker:oldWorker,createImageBitmap:oldBitmap}));
  const c=new FaceLandmarkerWorkerClient();
  const init=c.initialize({delegate:'CPU',runningMode:'VIDEO'});
  const w=FakeWorker.last;
  c.dispose();
  const result=await init;
  assert.equal(result.activeInWorker,false);assert.equal(w.terminated,true);
  w.reply({type:'init_result',requestId:w.sent[0].requestId,ok:true,executedInWorker:true,delegateActual:'CPU'});
  assert.equal(c.isReady(),false);
});
test('ER-02 one in-flight bitmap and safe disposal during bitmap acquisition',async(t)=>{
  const oldWorker=globalThis.Worker,oldBitmap=globalThis.createImageBitmap;
  let release!:(b:{close:()=>void})=>void;
  let closed=0;
  Object.assign(globalThis,{Worker:FakeWorker,createImageBitmap:()=>new Promise(resolve=>{release=resolve;})});
  t.after(()=>Object.assign(globalThis,{Worker:oldWorker,createImageBitmap:oldBitmap}));
  const c=new FaceLandmarkerWorkerClient();
  const init=c.initialize({delegate:'CPU',runningMode:'VIDEO'});
  const w=FakeWorker.last;
  w.reply({type:'init_result',requestId:w.sent[0].requestId,ok:true,executedInWorker:true,delegateActual:'CPU',initTimeMs:5});
  assert.equal((await init).activeInWorker,true);
  const source={} as HTMLCanvasElement;
  const first=c.detect(source,10,'VIDEO');
  assert.equal(await c.detect(source,11,'VIDEO'),null);
  assert.equal(c.getStaleFramesSkipped(),1);
  c.dispose();
  release({close(){closed++;}});
  assert.equal(await first,null);
  assert.equal(closed,1);
  assert.equal(w.sent.length,1);
});
test('ER-02 genuine no-face response is not a Worker failure; bad reply fails closed',async(t)=>{
  const oldWorker=globalThis.Worker,oldBitmap=globalThis.createImageBitmap;
  Object.assign(globalThis,{Worker:FakeWorker,createImageBitmap:async()=>({close(){}})});
  t.after(()=>Object.assign(globalThis,{Worker:oldWorker,createImageBitmap:oldBitmap}));
  const c=new FaceLandmarkerWorkerClient();
  t.after(()=>c.dispose());
  const init=c.initialize({delegate:'CPU',runningMode:'VIDEO'});
  const w=FakeWorker.last;
  w.reply({type:'init_result',requestId:w.sent[0].requestId,ok:true,executedInWorker:true,delegateActual:'CPU',initTimeMs:5});
  await init;
  const src={} as HTMLCanvasElement;
  const first=c.detect(src,10,'VIDEO');
  await Promise.resolve();
  w.reply({type:'detect_result',requestId:w.sent[1].requestId,ok:true,inferenceMs:7,landmarksFlat:null});
  assert.equal((await first)?.landmarks,null);assert.equal(c.isReady(),true);
  const second=c.detect(src,20,'VIDEO');await Promise.resolve();
  w.reply({type:'detect_result',requestId:w.sent[2].requestId,ok:false,error:'synthetic failure'});
  assert.equal(await second,null);assert.equal(c.isReady(),false);
  assert.equal(c.getFallbackReason(),'synthetic failure');
});

import { buildMiganSmokeFixture, validateMiganSmokeOutput, evaluateMiganBenchmarkReadiness } from '../hair-engine/miganOnnxBenchmark';
test('ER-07 MI-GAN fixture has a real hole with correct polarity; reject no-op and known-region damage',()=>{
  const f=buildMiganSmokeFixture(32);
  assert.ok(f.holePixels>0 && f.holePixels<f.mask.length);
  assert.equal(f.mask[0],255);assert.equal(f.mask[16*32+16],0);
  const dims=[1,3,32,32];
  assert.equal(validateMiganSmokeOutput(f,{dims,data:f.image}),false);
  const result=f.image.slice();result[16*32+16]=150;
  assert.equal(validateMiganSmokeOutput(f,{dims,data:result}),true);
  result[0]=0;
  assert.equal(validateMiganSmokeOutput(f,{dims,data:result}),false);
  assert.equal(evaluateMiganBenchmarkReadiness({fileName:'test.onnx',fileSizeBytes:100,webgpuAvailable:true,onnxRuntimeAvailable:true,measuredInferenceMs:2}).status,'FILE_SELECTED_RUNTIME_OR_EVIDENCE_MISSING');
});

import { boundedRenderSize, Live3DBudget } from './liveRenderBudget';
test('live 3D budget bounds resolution and disables severe repeated slow frames',()=>{
  assert.deepEqual(boundedRenderSize(1920,1080,480),{width:480,height:270});
  assert.deepEqual(boundedRenderSize(240,320,480),{width:240,height:320});
  assert.ok(new Live3DBudget(true).reason);
  const b=new Live3DBudget(false);
  b.observe(500,500);b.observe(500,500);assert.equal(b.reason,null);
  b.observe(500,500);assert.ok(b.reason);
  b.observe(10,33);assert.ok(b.reason);
  b.reset();assert.equal(b.reason,null);
});
