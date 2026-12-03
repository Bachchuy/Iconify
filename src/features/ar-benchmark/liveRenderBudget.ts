/** Conservative live 3D budget; lab benchmarks are independent. */
export function boundedRenderSize(width:number,height:number,maxDim:number){
  const scale=Math.min(1,maxDim/Math.max(1,width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export class Live3DBudget {
  private slow=0;
  private blocked=false;
  constructor(private readonly software:boolean){}
  get reason():string|null{return this.software?'Software WebGL: 3D disabled':this.blocked?'3D exceeded live frame budget':null;}
  observe(frameMs:number,intervalMs:number){
    if(!Number.isFinite(frameMs)||!Number.isFinite(intervalMs))return;
    if(frameMs>80||intervalMs>110)this.slow++;else this.slow=Math.max(0,this.slow-1);
    if(this.slow>=3)this.blocked=true;
  }
  reset(){this.slow=0;this.blocked=false;}
}
