import type { CharacterDNA, FacePose2D, HairSegmentationData } from '../../types/iconify';
import { maskFreshness } from '../face-tracking/hairMaskCadence';
import { getGojoTextures, textureReady, GOJO_HAIR_REGIONS } from './gojoAssets';

export type GojoVisualMode = 'normal' | 'blindfold' | 'six_eyes';
export const GOJO_MODES: readonly GojoVisualMode[] = ['normal','blindfold','six_eyes'];
export function resolveGojoMode(dna: CharacterDNA): GojoVisualMode {
  return dna.traits.glasses?.enabled ? 'blindfold' : dna.traits.eye_color?.enabled ? 'six_eyes' : 'normal';
}
export function withGojoMode(dna: CharacterDNA, mode: GojoVisualMode): CharacterDNA {
  return {...dna,traits:{...dna.traits,glasses:{...dna.traits.glasses,enabled:mode==='blindfold'},eye_color:{...dna.traits.eye_color,enabled:mode==='six_eyes'}}};
}
export interface GojoRenderStatus { hair:boolean; blindfold:boolean; sixEyes:boolean; tracked:boolean; irisReady:boolean; blindfoldReady?:boolean }
export const EMPTY_GOJO_STATUS: GojoRenderStatus={hair:false,blindfold:false,sixEyes:false,tracked:false,irisReady:false};
export function gojoModeDisabled(mode:GojoVisualMode,status:GojoRenderStatus):boolean {
  return mode==='blindfold'?(!status.tracked||status.blindfoldReady===false):mode==='six_eyes'?!status.irisReady:false;
}
export function gojoTraitSupported(trait:string):boolean {return ['hair_shape','glasses','eye_color'].includes(trait);}

export class GojoHybridRenderer {
  private readonly assets=getGojoTextures();
  private readonly front=document.createElement('canvas');
  render(ctx:CanvasRenderingContext2D,source:HTMLVideoElement,pose:FacePose2D|null,dna:CharacterDNA,mirrored:boolean,compare:boolean,noFilter:boolean,mask:HairSegmentationData|null,now:number,reduced:boolean):GojoRenderStatus {
    const w=ctx.canvas.width,h=ctx.canvas.height;
    ctx.save();if(mirrored){ctx.translate(w,0);ctx.scale(-1,1);}ctx.drawImage(source,0,0,w,h);ctx.restore();
    if(noFilter||!pose||pose.confidence<=.01)return EMPTY_GOJO_STATUS;
    const irisReady=Boolean(pose.leftIris&&pose.rightIris&&pose.leftEyeContour?.length&&pose.rightEyeContour?.length&&pose.rawLandmarks&&pose.rawLandmarks.length>=478);
    const hairReady=textureReady(this.assets.hair),blindfoldReady=textureReady(this.assets.blindfold);
    const status:GojoRenderStatus={...EMPTY_GOJO_STATUS,tracked:true,irisReady,blindfoldReady};
    const mode=resolveGojoMode(dna);
    const x=(nx:number)=>(mirrored?1-nx:nx)*w;
    const eye=pose.anchors.eyes;
    const yaw=(mirrored?-1:1)*Math.max(-55,Math.min(55,pose.yawDeg));
    const roll=(mirrored?-1:1)*pose.rollRad+(dna.arControls.rotationDeg||0)*Math.PI/180;
    const temple=(pose.templeWidth||pose.eyeDistance*2.15)*w;
    const size=Math.max(1,temple*2.08*(dna.arControls.scale||1));
    const height=size*(511/600);
    const centerX=x(eye.x)+(dna.arControls.offsetX||0)*size;
    const centerY=eye.y*h+(dna.arControls.offsetY||0)*size;
    const opacity=dna.arControls.opacity??1;
    const alpha=Math.max(0,Math.min(1,pose.confidence*(opacity>=.9?1:opacity)));
    const place=(target:CanvasRenderingContext2D)=>{
      target.translate(centerX-yaw*size*.0011,centerY);
      target.rotate(roll);target.scale(1-Math.abs(yaw)*.003,1);
    };
    const drawHair=(target:CanvasRenderingContext2D,region:readonly[number,number,number,number])=>{
      const [rx,ry,rw,rh]=region;
      const img=this.assets.hair;
      target.save();place(target);
      target.drawImage(img,rx*img.naturalWidth,ry*img.naturalHeight,rw*img.naturalWidth,rh*img.naturalHeight,-size/2+rx*size,-height*.88+ry*height,rw*size,rh*height);
      target.restore();
    };
    ctx.save();if(compare){ctx.beginPath();ctx.rect(w/2,0,w/2,h);ctx.clip();}ctx.globalAlpha=alpha;
    if(mode==='six_eyes'&&irisReady){
      const paint=(iris:NonNullable<FacePose2D['leftIris']>,contour:NonNullable<FacePose2D['leftEyeContour']>,blink:number)=>{
        if(blink>.7||!Number.isFinite(iris.r)||iris.r<=0)return;
        ctx.save();ctx.beginPath();contour.forEach((p,i)=>i?ctx.lineTo(x(p.x),p.y*h):ctx.moveTo(x(p.x),p.y*h));ctx.closePath();ctx.clip();
        const r=iris.r*w;ctx.globalAlpha=alpha*.83;ctx.drawImage(this.assets.iris,x(iris.x)-r,iris.y*h-r,r*2,r*2);ctx.restore();
      };
      paint(pose.leftIris!,pose.leftEyeContour!,pose.leftEyeBlink??0);
      paint(pose.rightIris!,pose.rightEyeContour!,pose.rightEyeBlink??0);status.sixEyes=true;
    }
    if(mode==='blindfold'&&blindfoldReady){
      const bw=temple*1.26*(dna.arControls.scale||1),bh=bw*(244/640);
      ctx.save();ctx.translate(centerX,centerY);ctx.rotate(roll);ctx.scale(1-Math.abs(yaw)*.003,1);
      ctx.drawImage(this.assets.blindfold,-bw/2,-bh*.48,bw,bh);ctx.restore();status.blindfold=true;
    }
    if(dna.traits.hair_shape?.enabled&&hairReady){
      // The original photograph's highlights and strand detail are part of its texture.
      // Render all crops onto one reusable surface before applying a single opacity.
      if(this.front.width!==w||this.front.height!==h){this.front.width=w;this.front.height=h;}
      const fc=this.front.getContext('2d')!;
      fc.clearRect(0,0,w,h);drawHair(fc,GOJO_HAIR_REGIONS.frontBangs);
      const freshness=maskFreshness(mask?.capturedAtMs,now);
      if(!reduced&&mask?.hairMask&&freshness>0){
        fc.save();fc.globalCompositeOperation='destination-out';fc.globalAlpha=.08*freshness;
        if(mirrored){fc.translate(w,0);fc.scale(-1,1);}fc.drawImage(mask.hairMask,0,0,w,h);fc.restore();
      }
      drawHair(fc,GOJO_HAIR_REGIONS.backHair);drawHair(fc,GOJO_HAIR_REGIONS.sideHairLeft);drawHair(fc,GOJO_HAIR_REGIONS.sideHairRight);
      ctx.drawImage(this.front,0,0);status.hair=true;
    }
    ctx.restore();return status;
  }
}
