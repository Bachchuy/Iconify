import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'camera_off'
  | 'permission_denied'
  | 'no_camera'
  | 'camera_in_use'
  | 'iframe_blocked'
  | 'unsupported'
  | 'error';

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
}

export function useCamera(autoInitIfGranted = true) {
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [devices, setDevices] = useState<CameraDeviceOption[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [stream, setStream] = useState<MediaStream | null>(null);

  const stopAllTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    setStream(null);
  }, []);

  const refreshDeviceList = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setDevices(cams);
    } catch {
      // ignore enumeration errors
    }
  }, []);

  const startCamera = useCallback(
    async (opts?: { deviceId?: string; facing?: 'user' | 'environment' }) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStatus('unsupported');
        setErrorDetail('Browser does not support live camera capture (getUserMedia).');
        return;
      }

      stopAllTracks();
      setStatus('requesting');
      setErrorDetail('');

      const targetFacing = opts?.facing ?? facingMode;
      const targetDevice = opts?.deviceId;

      const videoConstraints: MediaTrackConstraints = targetDevice
        ? {
            deviceId: { exact: targetDevice },
            width: { ideal: 1280 },
            height: { ideal: 960 },
            frameRate: { ideal: 30 },
          }
        : {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 960 },
            frameRate: { ideal: 30 },
          };

      try {
        // Microphone is STRICTLY disabled by default (audio: false)
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        streamRef.current = mediaStream;
        setStream(mediaStream);
        setStatus('active');

        const activeTrack = mediaStream.getVideoTracks()[0];
        const settings = activeTrack?.getSettings?.();
        if (settings?.deviceId) {
          setActiveDeviceId(settings.deviceId);
        }
        if (opts?.facing) {
          setFacingMode(opts.facing);
        }

        await refreshDeviceList();
      } catch (err: unknown) {
        const name = err instanceof DOMException ? err.name : '';
        const message = err instanceof Error ? err.message : String(err);
        setErrorDetail(message);

        const isInsideIframe = typeof window !== 'undefined' && window.self !== window.top;

        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          if (isInsideIframe && message.toLowerCase().includes('feature policy')) {
            setStatus('iframe_blocked');
          } else {
            setStatus('permission_denied');
          }
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setStatus('no_camera');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setStatus('camera_in_use');
        } else if (name === 'SecurityError') {
          setStatus(isInsideIframe ? 'iframe_blocked' : 'permission_denied');
        } else {
          setStatus('error');
        }
      }
    },
    [facingMode, refreshDeviceList, stopAllTracks]
  );

  const turnOffCamera = useCallback(() => {
    stopAllTracks();
    setStatus('camera_off');
  }, [stopAllTracks]);

  const switchDevice = useCallback(
    async (deviceId: string) => {
      setActiveDeviceId(deviceId);
      await startCamera({ deviceId });
    },
    [startCamera]
  );

  const flipFrontRear = useCallback(async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    await startCamera({ facing: nextFacing });
  }, [facingMode, startCamera]);

  // Auto-initialize camera ONLY if browser permission is already granted
  useEffect(() => {
    if (!autoInitIfGranted) return;
    let active = true;

    async function checkPermissionAndInit() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (active) setStatus('unsupported');
        return;
      }

      try {
        const perms = navigator.permissions;
        if (perms && typeof perms.query === 'function') {
          const res = await perms.query({ name: 'camera' as PermissionName });
          if (!active) return;
          if (res.state === 'granted') {
            await startCamera();
            return;
          }
          if (res.state === 'denied') {
            setStatus('permission_denied');
            return;
          }
        }
      } catch {
        // Safari/Firefox may reject permissions.query({ name: 'camera' }) — leave in prompt state
      }
    }

    checkPermissionAndInit();
    return () => {
      active = false;
    };
  }, [autoInitIfGranted]);

  // Guaranteed cleanup when leaving Live Camera Studio
  useEffect(() => {
    return () => {
      stopAllTracks();
    };
  }, [stopAllTracks]);

  return {
    stream,
    status,
    devices,
    activeDeviceId,
    facingMode,
    errorDetail,
    startCamera,
    turnOffCamera,
    switchDevice,
    flipFrontRear,
  };
}
