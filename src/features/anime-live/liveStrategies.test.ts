import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolveLiveRenderStrategy, resolveStudioLiveRenderer, allowsLive3d, realPersonTraitSupported } from '../camera/liveRenderStrategy';
import { resolveNativeV2PresetForCharacter } from '../ar-benchmark/useNativeV2CameraRenderer';
import { FACIAL_HAIR_PRESETS, evaluateFacialHairField } from '../ar-benchmark/facialHairMaterial';
import { createDefaultDna } from '../character-dna/dnaLogic';
import { getCharacterById } from '../character-library/registry';
import { HairMaskCadence, LiveFrameBudget, maskFreshness, segmentationIntervalMs } from '../face-tracking/hairMaskCadence';
import { EMPTY_GOJO_STATUS, gojoModeDisabled, gojoTraitSupported, resolveGojoMode, withGojoMode } from './GojoHybridRenderer';
import { GojoModeControls } from './GojoModeControls';

test('Gojo always routes to dedicated anime hybrid, even with Native V2 preference', () => {
  assert.equal(resolveLiveRenderStrategy('satoru-gojo'), 'anime_hybrid');
  assert.equal(resolveStudioLiveRenderer('satoru-gojo','native-v2'), 'legacy');
  assert.equal(allowsLive3d('satoru-gojo'), false);
  for (const id of ['volodymyr-zelensky','albert-einstein','donald-trump','karl-marx']) {
    assert.equal(resolveLiveRenderStrategy(id),'real_person_beard_hair');
    assert.equal(resolveStudioLiveRenderer(id,'legacy'), ['albert-einstein','karl-marx'].includes(id) ? 'legacy' : 'native-v2');
    assert.equal(resolveStudioLiveRenderer(id,'native-v2',true),'legacy');
    assert.equal(allowsLive3d(id),false);
  }
  assert.equal(resolveStudioLiveRenderer('charlie-chaplin','legacy'),'legacy');
  assert.equal(resolveStudioLiveRenderer('charlie-chaplin','native-v2'),'native-v2');
});

test('Karl Marx has its own full gray beard and silver-gray natural hair recolor', () => {
  const dna=createDefaultDna(getCharacterById('karl-marx')!);
  assert.equal(resolveNativeV2PresetForCharacter('karl-marx',false,dna),'marx-full-beard');
  assert.equal(resolveNativeV2PresetForCharacter('karl-marx',true,dna),'none');
  assert.equal(dna.traits.hair_color.enabled,true);
  assert.equal(dna.traits.hair_color.colorHex,'#B8BABD');
  const material=FACIAL_HAIR_PRESETS['marx-full-beard'];
  assert.ok(Object.values(material.regions).every(x=>x>0));
  assert.ok(material.baseColorRgb.every(x=>x>=100));
  assert.ok(Math.max(...material.baseColorRgb)-Math.min(...material.baseColorRgb)<12);
  const covered=new Set<string>();
  for (let y=1;y<100;y++) for(let x=1;x<100;x++) {
    const field=evaluateFacialHairField(x/100,y/100,material);
    if(field.density>0.05&&field.region) covered.add(field.region);
  }
  for(const region of ['leftCheek','rightCheek','jawline','chin','upperLip','sideburns']) assert.ok(covered.has(region),region);
  assert.equal(realPersonTraitSupported('donald-trump','beard'),false);
});

test('time-based segmentation cadence never bursts or runs at compositor rate', () => {
  for (const [mode,min,max] of [['performance',0,4],['balanced',4,6],['high',6,8]] as const) {
    const scheduler=new HairMaskCadence(); let count=0;
    for(let t=0;t<1000;t++) if(scheduler.shouldAttempt(t,t/1000,mode)) count++;
    assert.ok(count>=min&&count<=max,`${mode}: ${count}`);
  }
  const scheduler=new HairMaskCadence();
  assert.equal(scheduler.shouldAttempt(0,0,'high'),true);
  assert.equal(scheduler.shouldAttempt(200,0,'high'),false);
  assert.equal(scheduler.shouldAttempt(200,.2,'high'),true);
  scheduler.observeCost(60,200);
  assert.equal(scheduler.shouldAttempt(400,.4,'high'),false);
  assert.equal(scheduler.shouldAttempt(500,.5,'high'),true);
  scheduler.reset();
  assert.equal(scheduler.shouldAttempt(0,0,'high'),true);
  assert.equal(segmentationIntervalMs('performance'),Infinity);
});

test('last good mask holds 500ms, fades until 750ms and then expires; budget adapts', () => {
  assert.equal(maskFreshness(undefined,1000),0);
  assert.equal(maskFreshness(100,600),1);
  assert.equal(maskFreshness(100,725),.5);
  assert.equal(maskFreshness(100,850),0);
  assert.equal(maskFreshness(100,900),0);
  const budget=new LiveFrameBudget();
  for(let t=0;t<3;t++)budget.observe(40,t*33);
  assert.equal(budget.quality('high',100),'balanced');
  assert.equal(budget.quality('balanced',100),'performance');
  assert.equal(budget.quality('balanced',3000),'balanced');
});

test('Gojo modes are mutually exclusive and unsupported controls actually render disabled', () => {
  const dna=createDefaultDna(getCharacterById('satoru-gojo')!);
  assert.equal(resolveGojoMode(dna),'blindfold');
  const eyes=withGojoMode(dna,'six_eyes');
  assert.equal(eyes.traits.glasses.enabled,false);
  assert.equal(eyes.traits.eye_color.enabled,true);
  assert.equal(resolveGojoMode(eyes),'six_eyes');
  assert.equal(resolveGojoMode(withGojoMode(eyes,'normal')),'normal');
  assert.equal(gojoTraitSupported('hair_color'),false);
  const pending=renderToStaticMarkup(React.createElement(GojoModeControls,{mode:'normal',status:EMPTY_GOJO_STATUS,lang:'en',onChange:()=>{}}));
  const button=(html:string,mode:string)=>html.match(new RegExp('<button[^>]*data-testid="gojo-mode-'+mode+'"[^>]*>'))?.[0]??'';
  assert.ok(button(pending,'blindfold').includes('disabled=""'));
  assert.ok(button(pending,'six_eyes').includes('disabled=""'));
  assert.ok(!button(pending,'normal').includes('disabled=""'));
  const tracked={...EMPTY_GOJO_STATUS,tracked:true,irisReady:false};
  assert.equal(gojoModeDisabled('blindfold',tracked),false);
  assert.equal(gojoModeDisabled('six_eyes',tracked),true);
  const ready=renderToStaticMarkup(React.createElement(GojoModeControls,{mode:'six_eyes',status:{...tracked,irisReady:true},lang:'en',onChange:()=>{}}));
  assert.ok(!button(ready,'six_eyes').includes('disabled=""'));
  assert.ok(button(ready,'six_eyes').includes('aria-pressed="true"'));
});

import { LivePoseHold, livePoseWeight } from '../face-tracking/livePoseHold';
test('last-good pose survives brief missing observations without blinking, then fades',()=>{
  const hold=new LivePoseHold<{detected:boolean;confidence:number}>();
  hold.observe({detected:true,confidence:1},0);
  hold.observe({detected:false,confidence:.9},80);
  assert.equal(hold.sample(299)?.confidence,1);
  assert.equal(hold.sample(525)?.confidence,.5);
  assert.equal(hold.sample(750),null);
  assert.equal(livePoseWeight(null,100),0);
  hold.reset();assert.equal(hold.sample(10),null);
});
