/** Live only: retain the last valid observation through a short inference gap,
 * then fade out rather than toggling on/off for every missed detection. */
export const LIVE_POSE_HOLD_MS=300;
export const LIVE_POSE_EXPIRE_MS=750;
export function livePoseWeight(stamp:number|null,now:number):number {
  if(stamp===null||!Number.isFinite(stamp)||!Number.isFinite(now))return 0;
  return Math.max(0,Math.min(1,(LIVE_POSE_EXPIRE_MS-Math.max(0,now-stamp))/(LIVE_POSE_EXPIRE_MS-LIVE_POSE_HOLD_MS)));
}
export class LivePoseHold<T extends {detected:boolean;confidence:number}> {
  private last:T|null=null;
  private stamp:number|null=null;
  reset(){this.last=null;this.stamp=null;}
  observe(pose:T|null,now:number){
    if(pose?.detected&&pose.confidence>.2){this.last=pose;this.stamp=now;}
  }
  sample(now:number):T|null{
    const weight=livePoseWeight(this.stamp,now);
    if(!this.last||weight<=0)return null;
    return weight===1?this.last:{...this.last,confidence:this.last.confidence*weight};
  }
}
