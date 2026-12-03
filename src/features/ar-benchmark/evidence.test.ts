import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLiveEvidence, type LiveBenchmarkEvidence, type LiveBenchmarkScope } from './liveBenchmarkEvidence';
import { evaluateQualityGates } from './qualityGates';
const scope: LiveBenchmarkScope = {commit:'baseline',assetHash:'hash',deviceId:'device',profile:'balanced',characterId:'gojo'};
function fixtures(): LiveBenchmarkEvidence[] {
  return [1,2,3].map(i => ({...scope,suite:'B2',gpuClass:'hardware-verified',physicalCamera:true,runId:'run'+i,repeatIndex:i,durationMs:i===3?300000:10000,sourceFrames:i===3?9000:300,presentedFrames:i===3?9000:300,sourceFps:30,presentationFps:30,processingP95Ms:20,trackingAgeP95Ms:40,missedSourceFraction:0,stabilityPassed:true}));
}
test('B2 requires all scoped independent repeats plus stability evidence',()=>{
  assert.equal(evaluateLiveEvidence(fixtures(),scope).status,'pass');
  assert.equal(evaluateLiveEvidence(fixtures().slice(0,2),scope).status,'pending');
  assert.equal(evaluateLiveEvidence(fixtures(),{...scope,commit:'new'}).status,'pending');
  const rows=fixtures(); rows[1].processingP95Ms=45;
  assert.equal(evaluateLiveEvidence(rows,scope).status,'fail');
});
test('B0, unknown GPU, duplicate runs and invalid measurements cannot certify B2',()=>{
  for(const change of [{suite:'B0'},{gpuClass:'unknown'},{gpuClass:'software'},{physicalCamera:false},{runId:'run2'},{processingP95Ms:0},{processingP95Ms:NaN},{sourceFps:999}]){
    const rows=fixtures(); Object.assign(rows[0],change);
    assert.equal(evaluateLiveEvidence(rows,scope).status,'pending');
  }
});
test('G2 requires screen-space audit and G6 ignores pooled diagnostic counts',()=>{
  const gates=evaluateQualityGates({isSoftwareWebGL:false,compositingAuditPassed:true,screenSpaceLipViolations:null,sustainedSamplesCompleted:9000,sustainedHardwareMedianFps:120,workerOffloadActive:true,hairSegmenterReady:true,hairRecolorVerified:false,trumpWigRendered:false,runtimeRegressionPassed:true,humanQaPassedCount:0,humanQaTotalCount:10});
  assert.equal(gates.find(g=>g.id==='facial_hair_rendering')?.status,'partial_foundation');
  assert.equal(gates.find(g=>g.id==='target_hardware_performance')?.status,'pending_hardware_gpu');
});
