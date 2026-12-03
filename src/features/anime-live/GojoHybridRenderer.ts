import type { CharacterDNA, FacePose2D, HairSegmentationData } from '../../types/iconify';
import { maskFreshness } from '../face-tracking/hairMaskCadence';
import { buildGojoAssets, GOJO_ASSET_SIZE } from './gojoAssets';

export type GojoVisualMode = 'normal' | 'blindfold' | 'six_eyes';
export const GOJO_MODES: readonly GojoVisualMode[] = ['normal', 'blindfold', 'six_eyes'];
export function resolveGojoMode(dna: CharacterDNA): GojoVisualMode {
  return dna.traits.glasses?.enabled ? 'blindfold' : dna.traits.eye_color?.enabled ? 'six_eyes' : 'normal';
}
export function withGojoMode(dna: CharacterDNA, mode: GojoVisualMode): CharacterDNA {
  return { ...dna, traits: {
    ...dna.traits,
    glasses: { ...dna.traits.glasses, enabled: mode === 'blindfold' },
    eye_color: { ...dna.traits.eye_color, enabled: mode === 'six_eyes' },
  }};
}
export interface GojoRenderStatus { hair: boolean; blindfold: boolean; sixEyes: boolean; tracked: boolean; irisReady: boolean }
export const EMPTY_GOJO_STATUS: GojoRenderStatus = { hair:false, blindfold:false, sixEyes:false, tracked:false, irisReady:false };
export function gojoModeDisabled(mode: GojoVisualMode, status: GojoRenderStatus): boolean {
  return mode === 'blindfold' ? !status.tracked : mode === 'six_eyes' ? !status.irisReady : false;
}
export function gojoTraitSupported(trait: string): boolean {
  return trait === 'hair_shape' || trait === 'glasses' || trait === 'eye_color';
}

export class GojoHybridRenderer {
  private readonly assets = buildGojoAssets();
  private readonly front = document.createElement('canvas');

  render(ctx: CanvasRenderingContext2D, source: HTMLVideoElement, pose: FacePose2D | null,
    dna: CharacterDNA, mirrored: boolean, compare: boolean, noFilter: boolean,
    mask: HairSegmentationData | null, now: number, reduced: boolean): GojoRenderStatus {
    const w=ctx.canvas.width, h=ctx.canvas.height;
    ctx.save();
    if (mirrored) {ctx.translate(w,0);ctx.scale(-1,1);}
    ctx.drawImage(source,0,0,w,h);
    ctx.restore();
    if (noFilter || !pose || !pose.detected || pose.confidence < .2) return EMPTY_GOJO_STATUS;
    const irisReady = Boolean(pose.leftIris && pose.rightIris && pose.leftEyeContour?.length &&
      pose.rightEyeContour?.length && pose.rawLandmarks && pose.rawLandmarks.length >= 478);
    const status: GojoRenderStatus={...EMPTY_GOJO_STATUS,tracked:true,irisReady};
    const mode=resolveGojoMode(dna);
    const x=(nx:number)=> (mirrored?1-nx:nx)*w;
    const eye=pose.anchors.eyes;
    const yaw=(mirrored?-1:1)*Math.max(-55,Math.min(55,pose.yawDeg));
    const roll=(mirrored?-1:1)*pose.rollRad+(dna.arControls.rotationDeg||0)*Math.PI/180;
    const size=Math.max(1,(pose.templeWidth||pose.eyeDistance*2.15)*w*1.7*(dna.arControls.scale||1));
    const height=size*1.04;
    const centerX=x(eye.x)+(dna.arControls.offsetX||0)*size;
    const centerY=eye.y*h+(dna.arControls.offsetY||0)*size;
    const alpha=Math.max(0,Math.min(1,pose.confidence*(dna.arControls.opacity??1)));
    const place=(target:CanvasRenderingContext2D,shift=0)=>{
      target.translate(centerX+shift*size,centerY);
      target.rotate(roll);
      target.scale(1-Math.abs(yaw)*.003,1);
    };
    const layer=(target:CanvasRenderingContext2D,key:keyof typeof this.assets,shift=0)=>{
      target.save();place(target,shift);target.drawImage(this.assets[key],-size/2,-height*228/GOJO_ASSET_SIZE,size,height);target.restore();
    };
    ctx.save();
    if(compare){ctx.beginPath();ctx.rect(w/2,0,w/2,h);ctx.clip();}
    ctx.globalAlpha=alpha;
    if(dna.traits.hair_shape?.enabled){
      layer(ctx,'backHair',yaw*.0018);
      layer(ctx,'sideHairLeft',yaw*.0012);
      layer(ctx,'sideHairRight',yaw*.0012);
      status.hair=true;
    }
    if(mode==='blindfold'){layer(ctx,'blindfold');status.blindfold=true;}
    if(mode==='six_eyes'&&irisReady){
      const paint=(iris:NonNullable<FacePose2D['leftIris']>, contour:NonNullable<FacePose2D['leftEyeContour']>, blink:number)=>{
        if(blink>.7||!Number.isFinite(iris.r)||iris.r<=0)return;
        ctx.save();ctx.beginPath();
        contour.forEach((p,i)=>i?ctx.lineTo(x(p.x),p.y*h):ctx.moveTo(x(p.x),p.y*h));
        ctx.closePath();ctx.clip();const r=iris.r*w;
        ctx.drawImage(this.assets.sixEyes,x(iris.x)-r,iris.y*h-r,r*2,r*2);
        ctx.restore();
      };
      paint(pose.leftIris!,pose.leftEyeContour!,pose.leftEyeBlink??0);
      paint(pose.rightIris!,pose.rightEyeContour!,pose.rightEyeBlink??0);
      status.sixEyes=true;
    }
    if(status.hair){
      const freshness=maskFreshness(mask?.capturedAtMs,now);
      // Occlusion is restricted to the front hair layer, not the whole composite.
      // Preserve the authored silhouette; gently reveal natural hair where it overlaps.
      if(!reduced&&mask?.hairMask&&freshness>0){
        if(this.front.width!==w||this.front.height!==h){this.front.width=w;this.front.height=h;}
        const fc=this.front.getContext('2d')!;
        fc.clearRect(0,0,w,h);layer(fc,'frontBangs',-yaw*.001);layer(fc,'highlights',-yaw*.001);
        fc.save();fc.globalCompositeOperation='destination-out';fc.globalAlpha=.28*freshness;
        if(mirrored){fc.translate(w,0);fc.scale(-1,1);}
        fc.drawImage(mask.hairMask,0,0,w,h);fc.restore();
        ctx.drawImage(this.front,0,0);
      }else{layer(ctx,'frontBangs',-yaw*.001);if(!reduced)layer(ctx,'highlights',-yaw*.001);}
    }
    ctx.restore();
    return status;
  }
}
