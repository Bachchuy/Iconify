import { MetricSeries } from './benchmarkMetrics';
/** Submission proxy only. Never represents actual display or certified B2 evidence.
 * Tracks observed source frames, not hidden frames the browser never exposes.
 * Bounded sample windows; counters cover this session only.
 */
export class LiveFrameDiagnostics {
  private sourceId=0;
  private lastMediaTime=-Infinity;
  private submittedId=0;
  private submittedFrames=0;
  private startMs:number|null=null;
  private lastSourceObservedMs=0;
  private readonly processing=new MetricSeries(600);
  private readonly poseAge=new MetricSeries(600);
  private readonly roundTrip=new MetricSeries(600);
  observeSource(mediaTime:number, nowMs:number):number {
    if(!Number.isFinite(mediaTime)||!Number.isFinite(nowMs)||mediaTime<=this.lastMediaTime) return this.sourceId;
    this.lastMediaTime=mediaTime;this.lastSourceObservedMs=nowMs;
    if(this.startMs===null)this.startMs=nowMs;
    return ++this.sourceId;
  }
  recordSubmission(sourceId:number,finishedMs:number,poseStampMs:number|null):boolean{
    if(sourceId!==this.sourceId||sourceId<=this.submittedId||sourceId<=0||!Number.isFinite(finishedMs)||finishedMs<this.lastSourceObservedMs)return false;
    this.submittedId=sourceId;this.submittedFrames++;
    this.processing.push(finishedMs-this.lastSourceObservedMs);
    if(poseStampMs!==null && Number.isFinite(poseStampMs)&&poseStampMs<=finishedMs)this.poseAge.push(finishedMs-poseStampMs);
    return true;
  }
  recordWorkerRoundTrip(ms:number){this.roundTrip.push(ms);}
  snapshot(nowMs:number){
    const durationMs=this.startMs===null?0:Math.max(0,nowMs-this.startMs);
    const sourceFrames=this.sourceId;
    return {kind:'observed-source-and-cpu-submission-proxy' as const,durationMs,sourceFrames,submittedFrames:this.submittedFrames,
      observedSourceFps:durationMs>0?sourceFrames*1000/durationMs:null,
      uniqueSubmissionFps:durationMs>0?this.submittedFrames*1000/durationMs:null,
      unsubmittedObservedFrames:sourceFrames-this.submittedFrames,
      processingP95Ms:this.processing.summarize().p95,trackingAgeP95Ms:this.poseAge.summarize().p95,
      trackingAgeSampleCount:this.poseAge.summarize().count,workerRoundTripP95Ms:this.roundTrip.summarize().p95,
      certifiesB2:false as const};
  }
}
