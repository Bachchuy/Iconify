import { useCallback, useEffect, useState } from 'react';
import { FaceLandmarkerWorkerClient } from './FaceLandmarkerWorkerClient';
type WorkerState = { stream: MediaStream | null; status: 'loading'|'ready'|'fallback'; client: FaceLandmarkerWorkerClient | null; reason?: string };
/** Native-only feature path. Main-thread landmarker is enabled only on fallback or when worker is disabled. */
export function useStudioTrackingWorker(enabled: boolean, stream: MediaStream | null) {
  const [state,setState]=useState<WorkerState>({stream:null,status:'loading',client:null});
  useEffect(()=>{
    if(!enabled || !stream) return;
    let cancelled=false;
    const client=new FaceLandmarkerWorkerClient();
    setState({stream,status:'loading',client:null});
    void client.initialize({delegate:'CPU',runningMode:'VIDEO'}).then(result=>{
      if(cancelled) {client.dispose();return;}
      setState(result.activeInWorker
        ? {stream,status:'ready',client}
        : {stream,status:'fallback',client:null,reason:result.fallbackReason ?? 'Worker unavailable'});
    });
    return ()=>{cancelled=true;client.dispose();};
  },[enabled,stream]);
  const fail=useCallback((client:FaceLandmarkerWorkerClient)=>{
    const reason=client.getFallbackReason() ?? 'Worker inference unavailable';
    client.dispose();
    setState(prev=>prev.client===client?{stream:prev.stream,status:'fallback',client:null,reason}:prev);
  },[]);
  const current=enabled && stream && state.stream===stream;
  const client=current && state.status==='ready' && state.client?.isReady()?state.client:null;
  return {client,fail,loading:!!enabled && (!current || state.status==='loading'),
    fallback:!enabled || (!!current && state.status==='fallback'),
    reason:current?state.reason:undefined};
}
