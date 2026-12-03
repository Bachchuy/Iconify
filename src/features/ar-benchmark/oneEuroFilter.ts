/** Original implementation of Casiez, Roussel & Vogel (CHI 2012), 1 Euro filter.
 * https://gery.casiez.net/1euro/ . Scalar normalized coordinates, timestamps in ms.
 * Not suitable for wrapped Euler angles without a separate angle policy.
 */
export class OneEuroFilter {
  private lastTime:number|null=null;
  private raw=0;
  private filtered=0;
  private derivative=0;
  constructor(private readonly minCutoff=1.2,private readonly beta=0.8,private readonly derivativeCutoff=1){
    if(![minCutoff,beta,derivativeCutoff].every(Number.isFinite)||minCutoff<=0||beta<0||derivativeCutoff<=0)throw new Error('Invalid One Euro parameters');
  }
  reset(){this.lastTime=null;this.derivative=0;}
  filter(value:number,timeMs:number):number{
    if(!Number.isFinite(value)||!Number.isFinite(timeMs))return this.filtered;
    if(this.lastTime!==null && timeMs<=this.lastTime)return this.filtered;
    if(this.lastTime===null||timeMs-this.lastTime>250){this.lastTime=timeMs;this.raw=value;this.filtered=value;this.derivative=0;return value;}
    const dt=(timeMs-this.lastTime)/1000;
    const alpha=(cutoff:number)=>1/(1+1/(2*Math.PI*cutoff*dt));
    const ad=alpha(this.derivativeCutoff);
    this.derivative+=ad*((value-this.raw)/dt-this.derivative);
    this.filtered+=alpha(this.minCutoff+this.beta*Math.abs(this.derivative))*(value-this.filtered);
    this.raw=value;this.lastTime=timeMs;return this.filtered;
  }
}
