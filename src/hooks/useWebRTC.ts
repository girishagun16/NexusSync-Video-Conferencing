import { useState, useEffect, useRef, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import {
  PeerUser,
  User,
  LiveCaption,
  VideoQuality,
  VirtualBgMode,
  WaitingParticipant,
  ConnectionStats,
  ConnectionQualityLevel
} from '../types';
import { VirtualBackgroundProcessor, supportsNativeBackgroundBlur } from '../utils/virtualBackground';
import { ToastVariant } from '../context/ToastContext';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

const QUALITY_MAP: Record<VideoQuality, { width: number; height: number; frameRate: number; maxBitrate: number }> = {
  '1080p': { width: 1920, height: 1080, frameRate: 30, maxBitrate: 2_500_000 },
  '720p': { width: 1280, height: 720, frameRate: 30, maxBitrate: 1_400_000 },
  '480p': { width: 854, height: 480, frameRate: 24, maxBitrate: 750_000 },
  '360p': { width: 640, height: 360, frameRate: 20, maxBitrate: 400_000 }
};

export function createSyntheticStream(displayName: string, color: string): MediaStream {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d')!;

  let frame = 0;
  const render = () => {
    frame++;
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const pulse = Math.sin(frame * 0.05) * 6;
    ctx.beginPath();
    ctx.arc(cx, cy - 12, 70 + pulse, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const initials = displayName
      .split(' ')
      .map(n => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
    ctx.fillText(initials || 'ME', cx, cy - 12);

    ctx.font = '600 18px sans-serif';
    ctx.fillText(displayName, cx, cy + 95);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (let i = 0; i < 5; i++) {
      const h = Math.abs(Math.sin((frame + i * 10) * 0.1)) * 20 + 5;
      ctx.fillRect(cx - 38 + i * 18, cy + 125 - h / 2, 8, h);
    }
  };

  const intervalId = window.setInterval(render, 33);
  render();

  const canvasStream = canvas.captureStream(30);

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  gain.gain.value = 0.0001;
  osc.connect(gain);
  const dest = audioCtx.createMediaStreamDestination();
  gain.connect(dest);
  osc.start();

  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks()
  ]);

  (combinedStream as MediaStream & { _syntheticCleanup?: () => void })._syntheticCleanup = () => {
    window.clearInterval(intervalId);
    try {
      osc.stop();
    } catch {}
    audioCtx.close().catch(() => {});
  };

  return combinedStream;
}

interface UseWebRTCProps {
  socket: Socket | null;
  roomId: string;
  currentUser: User | null;
  initialMuted?: boolean;
  initialVideoOff?: boolean;
  initialFacingMode?: 'user' | 'environment';
  initialVirtualBgMode?: VirtualBgMode;
  accessGrant?: string | null;
  roomPassword?: string | null;
  onNotify?: (title: string, description: string, variant?: ToastVariant) => void;
  onRoomExit?: (reason: string, type: 'kicked' | 'rejected' | 'error') => void;
}

export function useWebRTC({
  socket,
  roomId,
  currentUser,
  initialMuted = false,
  initialVideoOff = false,
  initialFacingMode = 'user',
  initialVirtualBgMode = 'none',
  accessGrant = null,
  roomPassword = null,
  onNotify,
  onRoomExit
}: UseWebRTCProps) {
  const [rawLocalStream, setRawLocalStream] = useState<MediaStream | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<Map<string, PeerUser>>(new Map());

  const [isMuted, setIsMuted] = useState<boolean>(initialMuted);
  const [isVideoOff, setIsVideoOff] = useState<boolean>(initialVideoOff);
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const [isHandRaised, setIsHandRaised] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isVirtualMedia, setIsVirtualMedia] = useState<boolean>(false);

  // Room & Host state
  const [isHost, setIsHost] = useState<boolean>(false);
  const [hostSocketId, setHostSocketId] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState<boolean>(false);
  const [isWaitingRoom, setIsWaitingRoom] = useState<boolean>(false);
  const [waitingQueue, setWaitingQueue] = useState<WaitingParticipant[]>([]);

  // Device, quality, virtual background, speaker state
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>(initialFacingMode);
  const [availableCameras, setAvailableCameras] = useState<MediaDeviceInfo[]>([]);
  const [availableMicrophones, setAvailableMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [availableSpeakers, setAvailableSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>('');
  const [videoQuality, setVideoQuality] = useState<VideoQuality>('720p');
  const [virtualBgMode, setVirtualBgMode] = useState<VirtualBgMode>(initialVirtualBgMode);
  const [isBgCalibrated, setIsBgCalibrated] = useState<boolean>(false);

  // Network & WebRTC stats
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('connected');
  const [connectionStats, setConnectionStats] = useState<ConnectionStats>({
    quality: 'excellent',
    rttMs: null,
    packetLossPct: null,
    bitrateKbps: null
  });

  // Recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordIntervalRef = useRef<number | null>(null);

  // Live Captions state
  const [isCaptionsEnabled, setIsCaptionsEnabled] = useState<boolean>(false);
  const [captionLanguage, setCaptionLanguage] = useState<string>('en-US');
  const [currentCaptions, setCurrentCaptions] = useState<LiveCaption[]>([]);
  const [captionHistory, setCaptionHistory] = useState<LiveCaption[]>([]);
  const speechRecognitionRef = useRef<any>(null);
  const isSpeechRecognitionSupported = Boolean(
    typeof window !== 'undefined' &&
      ((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition)
  );

  // Refs to prevent stale closures & avoid tearing down peer connections on mute/camera toggles
  const isMutedRef = useRef<boolean>(initialMuted);
  const isVideoOffRef = useRef<boolean>(initialVideoOff);
  const isScreenSharingRef = useRef<boolean>(false);
  const facingModeRef = useRef<'user' | 'environment'>(initialFacingMode);
  const videoQualityRef = useRef<VideoQuality>('720p');
  const virtualBgModeRef = useRef<VirtualBgMode>(initialVirtualBgMode);
  const accessGrantRef = useRef<string | null>(accessGrant);
  const roomPasswordRef = useRef<string | null>(roomPassword);
  const currentUserRef = useRef<User | null>(currentUser);
  const isCaptionsEnabledRef = useRef<boolean>(false);
  const captionLangRef = useRef<string>('en-US');
  const isSpacePressedRef = useRef<boolean>(false);
  const onNotifyRef = useRef(onNotify);
  const onRoomExitRef = useRef(onRoomExit);

  isMutedRef.current = isMuted;
  isVideoOffRef.current = isVideoOff;
  isScreenSharingRef.current = isScreenSharing;
  facingModeRef.current = facingMode;
  videoQualityRef.current = videoQuality;
  virtualBgModeRef.current = virtualBgMode;
  accessGrantRef.current = accessGrant;
  roomPasswordRef.current = roomPassword;
  currentUserRef.current = currentUser;
  isCaptionsEnabledRef.current = isCaptionsEnabled;
  captionLangRef.current = captionLanguage;
  onNotifyRef.current = onNotify;
  onRoomExitRef.current = onRoomExit;

  // Sync initial media states when entering a room
  useEffect(() => {
    setIsMuted(initialMuted);
    isMutedRef.current = initialMuted;
  }, [initialMuted]);

  useEffect(() => {
    setIsVideoOff(initialVideoOff);
    isVideoOffRef.current = initialVideoOff;
  }, [initialVideoOff]);

  useEffect(() => {
    setVirtualBgMode(initialVirtualBgMode);
    virtualBgModeRef.current = initialVirtualBgMode;
  }, [initialVirtualBgMode]);

  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const rawLocalStreamRef = useRef<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const bgProcessorRef = useRef<VirtualBackgroundProcessor | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCheckIntervalRef = useRef<number | null>(null);
  const prevBytesSentRef = useRef<{ bytes: number; ts: number } | null>(null);

  // Enumerate cameras, microphones, and speakers
  const refreshDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAvailableCameras(devices.filter(d => d.kind === 'videoinput'));
      setAvailableMicrophones(devices.filter(d => d.kind === 'audioinput'));
      setAvailableSpeakers(devices.filter(d => d.kind === 'audiooutput'));
    } catch (e) {
      console.warn('Failed to enumerate media devices', e);
    }
  }, []);

  // Helper to push the active outgoing video track to all peers (when not screen sharing)
  const syncOutgoingTracks = useCallback((stream: MediaStream) => {
    const videoTrack = stream.getVideoTracks()[0];
    const audioTrack = stream.getAudioTracks()[0];

    peerConnectionsRef.current.forEach(pc => {
      pc.getSenders().forEach(sender => {
        if (sender.track?.kind === 'video' && videoTrack && !isScreenSharingRef.current) {
          sender.replaceTrack(videoTrack).catch(() => {});
        } else if (sender.track?.kind === 'audio' && audioTrack) {
          sender.replaceTrack(audioTrack).catch(() => {});
        }
      });
    });
  }, []);

  // Build effective outgoing stream (raw vs VirtualBackgroundProcessor)
  const applyVirtualBackgroundPipeline = useCallback(
    async (rawStream: MediaStream, mode: VirtualBgMode) => {
      const rawVideoTrack = rawStream.getVideoTracks()[0];

      // Attempt native blur if available and blur mode chosen
      if (mode === 'blur' && supportsNativeBackgroundBlur(rawVideoTrack)) {
        try {
          await rawVideoTrack.applyConstraints({
            advanced: [{ backgroundBlur: true } as MediaTrackConstraints]
          });
        } catch {}
      } else if (mode === 'none' && supportsNativeBackgroundBlur(rawVideoTrack)) {
        try {
          await rawVideoTrack.applyConstraints({
            advanced: [{ backgroundBlur: false } as MediaTrackConstraints]
          });
        } catch {}
      }

      if (mode === 'none') {
        if (bgProcessorRef.current) {
          bgProcessorRef.current.destroy();
          bgProcessorRef.current = null;
          setIsBgCalibrated(false);
        }
        rawStream.getAudioTracks().forEach(t => (t.enabled = !isMutedRef.current));
        rawStream.getVideoTracks().forEach(t => (t.enabled = !isVideoOffRef.current));
        localStreamRef.current = rawStream;
        setLocalStream(rawStream);
        syncOutgoingTracks(rawStream);
        return rawStream;
      }

      if (!bgProcessorRef.current) {
        bgProcessorRef.current = new VirtualBackgroundProcessor(rawStream, mode);
      } else {
        bgProcessorRef.current.setMode(mode);
      }

      const processedVideoStream = bgProcessorRef.current.start();
      const processedTrack = processedVideoStream.getVideoTracks()[0];
      if (processedTrack) {
        processedTrack.enabled = !isVideoOffRef.current;
      }

      const combined = new MediaStream([
        ...(processedTrack ? [processedTrack] : rawStream.getVideoTracks()),
        ...rawStream.getAudioTracks()
      ]);
      combined.getAudioTracks().forEach(t => (t.enabled = !isMutedRef.current));

      localStreamRef.current = combined;
      setLocalStream(combined);
      syncOutgoingTracks(combined);
      return combined;
    },
    [syncOutgoingTracks]
  );

  // Initialize Local Stream
  const initLocalStream = useCallback(
    async (
      targetFacingMode: 'user' | 'environment' = facingModeRef.current,
      targetCameraId?: string,
      targetMicId?: string,
      targetQuality: VideoQuality = videoQualityRef.current
    ) => {
      const preset = QUALITY_MAP[targetQuality] || QUALITY_MAP['720p'];
      try {
        const constraints: MediaStreamConstraints = {
          video: targetCameraId
            ? {
                deviceId: { exact: targetCameraId },
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.frameRate }
              }
            : {
                facingMode: targetFacingMode,
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.frameRate }
              },
          audio: targetMicId
            ? {
                deviceId: { exact: targetMicId },
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
              }
            : {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
              }
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);

        if (bgProcessorRef.current) {
          bgProcessorRef.current.destroy();
          bgProcessorRef.current = null;
          setIsBgCalibrated(false);
        }

        if (rawLocalStreamRef.current) {
          const old = rawLocalStreamRef.current as MediaStream & { _syntheticCleanup?: () => void };
          old._syntheticCleanup?.();
          old.getTracks().forEach(t => t.stop());
        }

        rawLocalStreamRef.current = stream;
        setRawLocalStream(stream);
        setIsVirtualMedia(false);
        setFacingMode(targetFacingMode);

        stream.getAudioTracks().forEach(t => (t.enabled = !isMutedRef.current));
        stream.getVideoTracks().forEach(t => (t.enabled = !isVideoOffRef.current));

        const effective = await applyVirtualBackgroundPipeline(stream, virtualBgModeRef.current);
        refreshDevices();
        return effective;
      } catch (err) {
        console.warn('Real camera/mic unavailable; activating virtual media fallback.', err);
        const name = currentUserRef.current?.displayName || 'User';
        const color = currentUserRef.current?.avatarColor || '#3b82f6';
        const synthetic = createSyntheticStream(name, color);

        if (bgProcessorRef.current) {
          bgProcessorRef.current.destroy();
          bgProcessorRef.current = null;
        }
        if (rawLocalStreamRef.current) {
          const old = rawLocalStreamRef.current as MediaStream & { _syntheticCleanup?: () => void };
          old._syntheticCleanup?.();
          old.getTracks().forEach(t => t.stop());
        }

        rawLocalStreamRef.current = synthetic;
        setRawLocalStream(synthetic);
        setIsVirtualMedia(true);

        synthetic.getAudioTracks().forEach(t => (t.enabled = !isMutedRef.current));
        synthetic.getVideoTracks().forEach(t => (t.enabled = !isVideoOffRef.current));

        localStreamRef.current = synthetic;
        setLocalStream(synthetic);
        syncOutgoingTracks(synthetic);
        refreshDevices();
        return synthetic;
      }
    },
    [applyVirtualBackgroundPipeline, refreshDevices, syncOutgoingTracks]
  );

  // Switch between Front Camera and Back Camera
  const toggleCameraFacing = useCallback(async () => {
    const nextFacing = facingModeRef.current === 'user' ? 'environment' : 'user';
    setSelectedCameraId('');
    await initLocalStream(nextFacing, undefined, selectedMicId || undefined);
    onNotifyRef.current?.(
      'Camera Switched',
      nextFacing === 'user' ? 'Using Front Camera' : 'Using Rear Camera',
      'info'
    );
  }, [initLocalStream, selectedMicId]);

  const switchCameraDevice = useCallback(
    async (deviceId: string) => {
      setSelectedCameraId(deviceId);
      await initLocalStream(facingModeRef.current, deviceId || undefined, selectedMicId || undefined);
    },
    [initLocalStream, selectedMicId]
  );

  const switchMicrophoneDevice = useCallback(
    async (deviceId: string) => {
      setSelectedMicId(deviceId);
      await initLocalStream(facingModeRef.current, selectedCameraId || undefined, deviceId || undefined);
    },
    [initLocalStream, selectedCameraId]
  );

  const switchSpeakerDevice = useCallback((deviceId: string) => {
    setSelectedSpeakerId(deviceId);
  }, []);

  const changeVideoQuality = useCallback(
    async (nextQuality: VideoQuality) => {
      setVideoQuality(nextQuality);
      videoQualityRef.current = nextQuality;
      const preset = QUALITY_MAP[nextQuality];

      // Update constraints on active track if physical camera
      const track = rawLocalStreamRef.current?.getVideoTracks()[0];
      if (track && !isVirtualMedia) {
        try {
          await track.applyConstraints({
            width: { ideal: preset.width },
            height: { ideal: preset.height },
            frameRate: { ideal: preset.frameRate }
          });
        } catch {}
      }

      // Apply sender encoding maxBitrate
      peerConnectionsRef.current.forEach(pc => {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video');
        if (sender && sender.getParameters) {
          try {
            const params = sender.getParameters();
            if (params.encodings && params.encodings.length > 0) {
              params.encodings[0].maxBitrate = preset.maxBitrate;
              sender.setParameters(params).catch(() => {});
            }
          } catch {}
        }
      });

      onNotifyRef.current?.('Video Quality Updated', `Target resolution set to ${nextQuality}`, 'info');
    },
    [isVirtualMedia]
  );

  const changeVirtualBackground = useCallback(
    async (mode: VirtualBgMode) => {
      setVirtualBgMode(mode);
      virtualBgModeRef.current = mode;
      if (rawLocalStreamRef.current) {
        await applyVirtualBackgroundPipeline(rawLocalStreamRef.current, mode);
      }
    },
    [applyVirtualBackgroundPipeline]
  );

  const calibrateVirtualBackground = useCallback(() => {
    if (!bgProcessorRef.current) {
      onNotifyRef.current?.(
        'Select a Background First',
        'Choose Blur or a Virtual Background before calibrating.',
        'warning'
      );
      return false;
    }
    const ok = bgProcessorRef.current.calibrateEmptyBackground();
    setIsBgCalibrated(ok);
    if (ok) {
      onNotifyRef.current?.('Background Calibrated', 'Empty room frame captured for clean cutout.', 'success');
    }
    return ok;
  }, []);

  const clearVirtualBgCalibration = useCallback(() => {
    bgProcessorRef.current?.clearCalibration();
    setIsBgCalibrated(false);
  }, []);

  // Local speaking detection
  useEffect(() => {
    if (!rawLocalStream) return;
    const audioTrack = rawLocalStream.getAudioTracks()[0];
    if (!audioTrack || isMuted) {
      setIsSpeaking(false);
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(rawLocalStream);
      source.connect(analyser);

      audioContextRef.current = audioCtx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      let wasSpeaking = false;

      audioCheckIntervalRef.current = window.setInterval(() => {
        if (!analyserRef.current || isMutedRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        const average = sum / dataArray.length;

        const speakingNow = average > 18;
        if (speakingNow !== wasSpeaking) {
          wasSpeaking = speakingNow;
          setIsSpeaking(speakingNow);
          if (socket?.connected) {
            socket.emit('peer:speaking', { isSpeaking: speakingNow });
          }
        }
      }, 160);
    } catch {
      // Analyser unavailable
    }

    return () => {
      if (audioCheckIntervalRef.current) window.clearInterval(audioCheckIntervalRef.current);
      if (audioContextRef.current) audioContextRef.current.close().catch(() => {});
    };
  }, [rawLocalStream, isMuted, socket]);

  // Create PeerConnection
  const createPeerConnection = useCallback(
    (remoteSocketId: string) => {
      if (peerConnectionsRef.current.has(remoteSocketId)) {
        return peerConnectionsRef.current.get(remoteSocketId)!;
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);

      const videoStream = screenStreamRef.current || localStreamRef.current;
      const audioStream = localStreamRef.current;

      const addedTrackIds = new Set<string>();
      if (videoStream) {
        videoStream.getVideoTracks().forEach(track => {
          pc.addTrack(track, videoStream);
          addedTrackIds.add(track.id);
        });
      }
      if (audioStream) {
        audioStream.getAudioTracks().forEach(track => {
          if (!addedTrackIds.has(track.id)) {
            pc.addTrack(track, audioStream);
            addedTrackIds.add(track.id);
          }
        });
      }

      pc.onicecandidate = event => {
        if (event.candidate && socket) {
          socket.emit('signal:relay', {
            to: remoteSocketId,
            signal: { type: 'candidate', candidate: event.candidate }
          });
        }
      };

      pc.ontrack = event => {
        const remoteStream = event.streams[0] || new MediaStream([event.track]);
        setPeers(prev => {
          const next = new Map(prev);
          const existing = next.get(remoteSocketId);
          if (existing) {
            next.set(remoteSocketId, {
              ...existing,
              stream: remoteStream
            });
          }
          return next;
        });
      };

      peerConnectionsRef.current.set(remoteSocketId, pc);
      return pc;
    },
    [socket]
  );

  // Poll WebRTC getStats every 3s for real ConnectionStats
  useEffect(() => {
    if (!socket) return;

    const timer = window.setInterval(async () => {
      const pcs = Array.from(peerConnectionsRef.current.values());
      if (pcs.length === 0) {
        setConnectionStats({
          quality: socket.connected ? 'excellent' : 'poor',
          rttMs: null,
          packetLossPct: 0,
          bitrateKbps: null
        });
        return;
      }

      let rttSum = 0;
      let rttCount = 0;
      let packetsLost = 0;
      let packetsTotal = 0;
      let bytesSent = 0;

      for (const pc of pcs) {
        try {
          const stats = await pc.getStats();
          stats.forEach(report => {
            if (report.type === 'candidate-pair' && report.state === 'succeeded' && typeof report.currentRoundTripTime === 'number') {
              rttSum += report.currentRoundTripTime * 1000;
              rttCount++;
            }
            if (report.type === 'outbound-rtp' && report.kind === 'video') {
              if (typeof report.bytesSent === 'number') bytesSent += report.bytesSent;
            }
            if (report.type === 'remote-inbound-rtp' || report.type === 'inbound-rtp') {
              if (typeof report.packetsLost === 'number') packetsLost += Math.max(0, report.packetsLost);
              if (typeof report.packetsReceived === 'number') packetsTotal += report.packetsReceived;
            }
          });
        } catch {}
      }

      const rttMs = rttCount > 0 ? Math.round(rttSum / rttCount) : null;
      const denom = packetsTotal + packetsLost;
      const packetLossPct = denom > 0 ? Number(((packetsLost / denom) * 100).toFixed(1)) : 0;

      const now = Date.now();
      let bitrateKbps: number | null = null;
      if (prevBytesSentRef.current && bytesSent >= prevBytesSentRef.current.bytes) {
        const dt = (now - prevBytesSentRef.current.ts) / 1000;
        if (dt > 0.2) {
          bitrateKbps = Math.round(((bytesSent - prevBytesSentRef.current.bytes) * 8) / dt / 1000);
        }
      }
      prevBytesSentRef.current = { bytes: bytesSent, ts: now };

      let quality: ConnectionQualityLevel = 'excellent';
      if ((rttMs !== null && rttMs > 320) || packetLossPct > 5) quality = 'poor';
      else if ((rttMs !== null && rttMs > 180) || packetLossPct > 2) quality = 'fair';
      else if (rttMs !== null && rttMs > 90) quality = 'good';

      setConnectionStats({ quality, rttMs, packetLossPct, bitrateKbps });
    }, 3000);

    return () => window.clearInterval(timer);
  }, [socket]);

  // Main Socket & WebRTC Room Lifecycle (strictly scoped to socket, roomId, currentUser.id)
  useEffect(() => {
    const userId = currentUserRef.current?.id;
    if (!socket || !roomId || !userId) return;

    let unmounted = false;

    initLocalStream(facingModeRef.current).then(() => {
      if (unmounted) return;
      socket.emit('room:join', {
        roomId,
        user: currentUserRef.current,
        mediaState: {
          isMuted: isMutedRef.current,
          isVideoOff: isVideoOffRef.current,
          isScreenSharing: false
        },
        accessGrant: accessGrantRef.current,
        roomPassword: roomPasswordRef.current
      });
    });

    const handleConnect = () => setConnectionStatus('connected');
    const handleReconnectAttempt = () => setConnectionStatus('reconnecting');
    const handleDisconnect = () => setConnectionStatus('disconnected');

    const handleRoomWaiting = () => {
      setIsWaitingRoom(true);
    };

    const handleRoomAdmitted = () => {
      setIsWaitingRoom(false);
      onNotifyRef.current?.('Admitted to Meeting', 'The host admitted you to the room.', 'success');
    };

    const handleRoomRejected = ({ message }: { message?: string }) => {
      setIsWaitingRoom(false);
      onRoomExitRef.current?.(message || 'Your request to join was declined.', 'rejected');
    };

    const handleRoomKicked = ({ by }: { by?: string }) => {
      onRoomExitRef.current?.(`You were removed from the meeting by ${by || 'the host'}.`, 'kicked');
    };

    const handleRoomError = ({ code, message }: { code?: string; message?: string }) => {
      if (code === 'UNAUTHORIZED') {
        onNotifyRef.current?.('Host Required', message || 'Only the host can perform that action.', 'warning');
      } else {
        onRoomExitRef.current?.(message || 'Could not enter the meeting.', 'error');
      }
    };

    const handleRoomInit = async (payload: {
      participants: PeerUser[];
      isHost?: boolean;
      hostSocketId?: string | null;
      isLocked?: boolean;
      waitingRoomEnabled?: boolean;
      waitingQueue?: WaitingParticipant[];
    }) => {
      setIsWaitingRoom(false);
      setIsHost(Boolean(payload.isHost));
      setHostSocketId(payload.hostSocketId || null);
      setIsLocked(Boolean(payload.isLocked));
      setWaitingRoomEnabled(Boolean(payload.waitingRoomEnabled));
      setWaitingQueue(payload.waitingQueue || []);

      const newMap = new Map<string, PeerUser>();
      for (const p of payload.participants) {
        newMap.set(p.socketId, p);
        const pc = createPeerConnection(p.socketId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit('signal:relay', {
            to: p.socketId,
            signal: { type: 'offer', sdp: pc.localDescription }
          });
        } catch (err) {
          console.error('Failed to create offer for peer', p.socketId, err);
        }
      }
      setPeers(newMap);
    };

    const handlePeerJoined = (peer: PeerUser) => {
      setPeers(prev => {
        const next = new Map(prev);
        next.set(peer.socketId, peer);
        return next;
      });
      createPeerConnection(peer.socketId);
      onNotifyRef.current?.('Participant Joined', `${peer.displayName} joined the meeting.`, 'info');
    };

    const handleSignalReceived = async ({ from, signal }: { from: string; signal: any }) => {
      const pc = createPeerConnection(from);
      try {
        if (signal.type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('signal:relay', {
            to: from,
            signal: { type: 'answer', sdp: pc.localDescription }
          });
        } else if (signal.type === 'answer') {
          if (pc.signalingState !== 'stable') {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          }
        } else if (signal.type === 'candidate' && signal.candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } catch (e) {
            console.warn('Error adding ICE candidate', e);
          }
        }
      } catch (err) {
        console.error('Error handling WebRTC signal', err);
      }
    };

    const handleMediaUpdated = (data: {
      socketId: string;
      isMuted?: boolean;
      isVideoOff?: boolean;
      isScreenSharing?: boolean;
    }) => {
      setPeers(prev => {
        const next = new Map(prev);
        const p = next.get(data.socketId);
        if (p) {
          next.set(data.socketId, { ...p, ...data });
        }
        return next;
      });
    };

    const handleHandUpdated = (data: { socketId: string; isHandRaised: boolean }) => {
      setPeers(prev => {
        const next = new Map(prev);
        const p = next.get(data.socketId);
        if (p) {
          next.set(data.socketId, { ...p, isHandRaised: data.isHandRaised });
        }
        return next;
      });
    };

    const handleSpeakingUpdated = (data: { socketId: string; isSpeaking: boolean }) => {
      setPeers(prev => {
        const next = new Map(prev);
        const p = next.get(data.socketId);
        if (p) {
          next.set(data.socketId, { ...p, isSpeaking: data.isSpeaking });
        }
        return next;
      });
    };

    const handlePeerLeft = ({ socketId }: { socketId: string }) => {
      const pc = peerConnectionsRef.current.get(socketId);
      if (pc) {
        pc.close();
        peerConnectionsRef.current.delete(socketId);
      }
      setPeers(prev => {
        const next = new Map(prev);
        next.delete(socketId);
        return next;
      });
    };

    const handleWaitingUpdated = (list: WaitingParticipant[]) => {
      setWaitingQueue(list);
      if (list.length > 0) {
        onNotifyRef.current?.(
          'Waiting Room Request',
          `${list[list.length - 1].displayName} is waiting to be admitted.`,
          'info'
        );
      }
    };

    const handleRoomSettingsUpdated = (data: { waitingRoomEnabled: boolean; isLocked: boolean }) => {
      setWaitingRoomEnabled(Boolean(data.waitingRoomEnabled));
      setIsLocked(Boolean(data.isLocked));
    };

    const handleHostChanged = ({
      newHostSocketId,
      newHostName
    }: {
      newHostSocketId: string;
      newHostName: string;
    }) => {
      setHostSocketId(newHostSocketId);
      const amHost = socket.id === newHostSocketId;
      setIsHost(amHost);
      setPeers(prev => {
        const next = new Map(prev);
        next.forEach((p, sid) => {
          next.set(sid, { ...p, isHost: sid === newHostSocketId });
        });
        return next;
      });
      onNotifyRef.current?.(
        amHost ? 'You Are Now Host' : 'Host Updated',
        amHost ? 'You now have host moderation controls.' : `${newHostName} is now the meeting host.`,
        'info'
      );
    };

    const handleForceMute = ({ by }: { by?: string }) => {
      isMutedRef.current = true;
      setIsMuted(true);
      if (rawLocalStreamRef.current) {
        rawLocalStreamRef.current.getAudioTracks().forEach(t => (t.enabled = false));
      }
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach(t => (t.enabled = false));
      }
      onNotifyRef.current?.('Microphone Muted', `${by || 'The host'} muted your microphone.`, 'warning');
    };

    const handleCaptionReceived = (caption: LiveCaption) => {
      setCurrentCaptions(prev => {
        const filtered = prev.filter(c => c.id !== caption.id);
        return [caption, ...filtered].slice(0, 4);
      });
      if (caption.isFinal !== false) {
        setCaptionHistory(prev => [...prev.slice(-149), caption]);
      }
      window.setTimeout(() => {
        setCurrentCaptions(prev => prev.filter(c => c.id !== caption.id));
      }, 7000);
    };

    socket.on('connect', handleConnect);
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:waiting', handleRoomWaiting);
    socket.on('room:admitted', handleRoomAdmitted);
    socket.on('room:rejected', handleRoomRejected);
    socket.on('room:kicked', handleRoomKicked);
    socket.on('room:error', handleRoomError);
    socket.on('room:init', handleRoomInit);
    socket.on('room:peer-joined', handlePeerJoined);
    socket.on('signal:received', handleSignalReceived);
    socket.on('peer:media-updated', handleMediaUpdated);
    socket.on('peer:hand-updated', handleHandUpdated);
    socket.on('peer:speaking-updated', handleSpeakingUpdated);
    socket.on('room:peer-left', handlePeerLeft);
    socket.on('host:waiting-updated', handleWaitingUpdated);
    socket.on('room:settings-updated', handleRoomSettingsUpdated);
    socket.on('room:host-changed', handleHostChanged);
    socket.on('peer:force-mute', handleForceMute);
    socket.on('caption:received', handleCaptionReceived);

    return () => {
      unmounted = true;
      socket.off('connect', handleConnect);
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:waiting', handleRoomWaiting);
      socket.off('room:admitted', handleRoomAdmitted);
      socket.off('room:rejected', handleRoomRejected);
      socket.off('room:kicked', handleRoomKicked);
      socket.off('room:error', handleRoomError);
      socket.off('room:init', handleRoomInit);
      socket.off('room:peer-joined', handlePeerJoined);
      socket.off('signal:received', handleSignalReceived);
      socket.off('peer:media-updated', handleMediaUpdated);
      socket.off('peer:hand-updated', handleHandUpdated);
      socket.off('peer:speaking-updated', handleSpeakingUpdated);
      socket.off('room:peer-left', handlePeerLeft);
      socket.off('host:waiting-updated', handleWaitingUpdated);
      socket.off('room:settings-updated', handleRoomSettingsUpdated);
      socket.off('room:host-changed', handleHostChanged);
      socket.off('peer:force-mute', handleForceMute);
      socket.off('caption:received', handleCaptionReceived);

      peerConnectionsRef.current.forEach(pc => pc.close());
      peerConnectionsRef.current.clear();

      if (bgProcessorRef.current) {
        bgProcessorRef.current.destroy();
        bgProcessorRef.current = null;
      }

      if (rawLocalStreamRef.current) {
        const old = rawLocalStreamRef.current as MediaStream & { _syntheticCleanup?: () => void };
        old._syntheticCleanup?.();
        old.getTracks().forEach(t => t.stop());
        rawLocalStreamRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach(t => t.stop());
        screenStreamRef.current = null;
      }
      if (speechRecognitionRef.current) {
        isCaptionsEnabledRef.current = false;
        try {
          speechRecognitionRef.current.stop();
        } catch {}
      }
    };
  }, [socket, roomId, currentUser?.id, initLocalStream, createPeerConnection]);

  // Toggle Mute Audio (no socket.emit inside setState updater)
  const toggleAudio = useCallback(() => {
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);

    rawLocalStreamRef.current?.getAudioTracks().forEach(t => {
      t.enabled = !next;
    });
    localStreamRef.current?.getAudioTracks().forEach(t => {
      t.enabled = !next;
    });
    if (socket?.connected) {
      socket.emit('media:state-update', { isMuted: next });
    }
  }, [socket]);

  // Toggle Video Camera
  const toggleVideo = useCallback(() => {
    const next = !isVideoOffRef.current;
    isVideoOffRef.current = next;
    setIsVideoOff(next);

    rawLocalStreamRef.current?.getVideoTracks().forEach(t => {
      t.enabled = !next;
    });
    localStreamRef.current?.getVideoTracks().forEach(t => {
      t.enabled = !next;
    });
    if (socket?.connected) {
      socket.emit('media:state-update', { isVideoOff: next });
    }
  }, [socket]);

  // Toggle Hand Raise
  const toggleHandRaise = useCallback(() => {
    setIsHandRaised(prev => {
      const next = !prev;
      if (socket?.connected) {
        socket.emit('peer:hand-toggle', { isHandRaised: next });
      }
      return next;
    });
  }, [socket]);

  // Stop Screen Sharing
  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach(t => t.stop());
      screenStreamRef.current = null;
    }
    isScreenSharingRef.current = false;
    setScreenStream(null);
    setIsScreenSharing(false);

    const localVideoTrack = localStreamRef.current?.getVideoTracks()[0];
    if (localVideoTrack) {
      peerConnectionsRef.current.forEach(pc => {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(localVideoTrack).catch(() => {});
        }
      });
    }

    if (socket?.connected) {
      socket.emit('media:state-update', { isScreenSharing: false });
    }
  }, [socket]);

  // Start Screen Sharing
  const startScreenShare = useCallback(async (): Promise<{
    success: boolean;
    reason?: 'denied' | 'cancelled' | 'unsupported';
    message?: string;
  }> => {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return {
        success: false,
        reason: 'unsupported',
        message: 'Screen sharing is not supported on this browser or device.'
      };
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' } as MediaTrackConstraints,
        audio: true
      });

      const screenVideoTrack = displayStream.getVideoTracks()[0];
      screenStreamRef.current = displayStream;
      isScreenSharingRef.current = true;
      setScreenStream(displayStream);
      setIsScreenSharing(true);

      peerConnectionsRef.current.forEach(pc => {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video');
        if (sender && screenVideoTrack) {
          sender.replaceTrack(screenVideoTrack).catch(() => {});
        }
      });

      if (socket?.connected) {
        socket.emit('media:state-update', { isScreenSharing: true });
      }

      screenVideoTrack.onended = () => {
        stopScreenShare();
      };

      onNotifyRef.current?.('Screen Sharing Active', 'Your screen is now visible to participants.', 'success');
      return { success: true };
    } catch (err: any) {
      const name = err?.name || '';
      if (name === 'NotAllowedError') {
        return {
          success: false,
          reason: 'denied',
          message: 'Screen capture permission was denied or dismissed.'
        };
      }
      if (name === 'AbortError') {
        return {
          success: false,
          reason: 'cancelled',
          message: 'Screen selection was cancelled.'
        };
      }
      return {
        success: false,
        reason: 'unsupported',
        message: err?.message || 'Unable to capture screen in this environment.'
      };
    }
  }, [socket, stopScreenShare]);

  // Call Recording
  const startRecording = useCallback(() => {
    const streamToRecord = screenStreamRef.current || localStreamRef.current;
    if (!streamToRecord) {
      onNotifyRef.current?.('Recording Unavailable', 'No active media stream to record.', 'warning');
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      onNotifyRef.current?.('Recording Unsupported', 'MediaRecorder API is not supported in this browser.', 'error');
      return;
    }

    try {
      recordedChunksRef.current = [];
      const options = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? { mimeType: 'video/webm;codecs=vp9' }
        : { mimeType: 'video/webm' };

      const recorder = new MediaRecorder(streamToRecord, options);
      recorder.ondataavailable = event => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `NexusSync-Recording-${roomId}-${Date.now()}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        onNotifyRef.current?.('Recording Saved', 'Downloaded local WebM call recording.', 'success');
      };

      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingSeconds(0);

      recordIntervalRef.current = window.setInterval(() => {
        setRecordingSeconds(s => s + 1);
      }, 1000);
    } catch {
      onNotifyRef.current?.('Recording Failed', 'Call recording could not start on this browser.', 'error');
    }
  }, [roomId]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (recordIntervalRef.current) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
  }, []);

  // Live Captions / Speech Recognition
  const startRecognitionInstance = useCallback(
    (lang: string) => {
      const SpeechRecognition =
        (window as unknown as { SpeechRecognition?: any }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        onNotifyRef.current?.(
          'Live Captions Unsupported',
          'Your browser does not support Web Speech recognition (try Chrome or Edge).',
          'warning'
        );
        setIsCaptionsEnabled(false);
        isCaptionsEnabledRef.current = false;
        return;
      }

      try {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = lang;

        recognition.onresult = (event: any) => {
          const idx = event.resultIndex;
          const result = event.results[idx];
          const transcript = result?.[0]?.transcript?.trim();
          const isFinal = Boolean(result?.isFinal);
          if (!transcript || !currentUserRef.current) return;

          const captionData: LiveCaption = {
            id: `${currentUserRef.current.id}-${idx}`,
            senderId: currentUserRef.current.id,
            senderName: currentUserRef.current.displayName,
            senderColor: currentUserRef.current.avatarColor,
            text: transcript,
            isFinal,
            timestamp: Date.now()
          };

          if (socket?.connected) {
            socket.emit('caption:send', captionData);
          }

          setCurrentCaptions(prev => {
            const filtered = prev.filter(c => c.id !== captionData.id);
            return [captionData, ...filtered].slice(0, 4);
          });

          if (isFinal) {
            setCaptionHistory(prev => [...prev.slice(-149), captionData]);
          }
        };

        recognition.onerror = (e: any) => {
          if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
            isCaptionsEnabledRef.current = false;
            setIsCaptionsEnabled(false);
            onNotifyRef.current?.(
              'Microphone Permission Needed',
              'Allow microphone permission to generate live speech captions.',
              'error'
            );
          }
        };

        recognition.onend = () => {
          // Keep captions continuous while enabled
          if (isCaptionsEnabledRef.current) {
            window.setTimeout(() => {
              if (isCaptionsEnabledRef.current) {
                try {
                  recognition.start();
                } catch {}
              }
            }, 250);
          }
        };

        recognition.start();
        speechRecognitionRef.current = recognition;
        isCaptionsEnabledRef.current = true;
        setIsCaptionsEnabled(true);
      } catch {
        isCaptionsEnabledRef.current = false;
        setIsCaptionsEnabled(false);
        onNotifyRef.current?.('Captions Error', 'Could not initialize speech recognition.', 'error');
      }
    },
    [socket]
  );

  const toggleCaptions = useCallback(() => {
    if (isCaptionsEnabledRef.current) {
      isCaptionsEnabledRef.current = false;
      setIsCaptionsEnabled(false);
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop();
        } catch {}
        speechRecognitionRef.current = null;
      }
    } else {
      startRecognitionInstance(captionLangRef.current);
    }
  }, [startRecognitionInstance]);

  const changeCaptionLanguage = useCallback(
    (lang: string) => {
      setCaptionLanguage(lang);
      captionLangRef.current = lang;
      if (isCaptionsEnabledRef.current) {
        if (speechRecognitionRef.current) {
          isCaptionsEnabledRef.current = false;
          try {
            speechRecognitionRef.current.stop();
          } catch {}
        }
        window.setTimeout(() => startRecognitionInstance(lang), 200);
      }
    },
    [startRecognitionInstance]
  );

  const clearCaptions = useCallback(() => {
    setCurrentCaptions([]);
    setCaptionHistory([]);
  }, []);

  const downloadCaptions = useCallback(() => {
    if (captionHistory.length === 0) return;
    const text = captionHistory
      .map(
        c =>
          `[${new Date(c.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}] ${c.senderName}: ${c.text}`
      )
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NexusSync-Transcript-${roomId}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [captionHistory, roomId]);

  // Host actions
  const admitParticipant = useCallback(
    (targetSocketId: string) => {
      socket?.emit('host:admit', { targetSocketId });
    },
    [socket]
  );

  const admitAllParticipants = useCallback(() => {
    socket?.emit('host:admit-all');
  }, [socket]);

  const rejectParticipant = useCallback(
    (targetSocketId: string) => {
      socket?.emit('host:reject', { targetSocketId });
    },
    [socket]
  );

  const mutePeer = useCallback(
    (targetSocketId: string) => {
      socket?.emit('host:mute-peer', { targetSocketId });
    },
    [socket]
  );

  const muteAllPeers = useCallback(() => {
    socket?.emit('host:mute-all');
    onNotifyRef.current?.('Muted All Participants', 'All remote participants were muted.', 'info');
  }, [socket]);

  const kickPeer = useCallback(
    (targetSocketId: string) => {
      socket?.emit('host:kick-peer', { targetSocketId });
    },
    [socket]
  );

  const toggleWaitingRoom = useCallback(
    (enabled: boolean) => {
      socket?.emit('host:toggle-waiting-room', { enabled });
    },
    [socket]
  );

  const toggleRoomLock = useCallback(
    (locked: boolean) => {
      socket?.emit('host:toggle-lock', { locked });
    },
    [socket]
  );

  const transferHost = useCallback(
    (targetSocketId: string) => {
      socket?.emit('host:transfer-host', { targetSocketId });
    },
    [socket]
  );

  // Push-to-talk (Spacebar) & M / V hotkeys
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.code === 'Space' && !e.repeat && !isSpacePressedRef.current) {
        if (isMutedRef.current) {
          isSpacePressedRef.current = true;
          toggleAudio();
        }
      }
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) {
        toggleAudio();
      }
      if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey) {
        toggleVideo();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && isSpacePressedRef.current) {
        isSpacePressedRef.current = false;
        toggleAudio();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [toggleAudio, toggleVideo]);

  // Switch between hardware camera and virtual simulator stream
  const switchCameraMode = useCallback(async () => {
    if (isVirtualMedia) {
      await initLocalStream(facingModeRef.current, selectedCameraId || undefined, selectedMicId || undefined);
    } else {
      const synthetic = createSyntheticStream(
        currentUserRef.current?.displayName || 'User',
        currentUserRef.current?.avatarColor || '#3b82f6'
      );
      if (bgProcessorRef.current) {
        bgProcessorRef.current.destroy();
        bgProcessorRef.current = null;
      }
      if (rawLocalStreamRef.current) {
        const old = rawLocalStreamRef.current as MediaStream & { _syntheticCleanup?: () => void };
        old._syntheticCleanup?.();
        old.getTracks().forEach(t => t.stop());
      }
      rawLocalStreamRef.current = synthetic;
      setRawLocalStream(synthetic);
      setIsVirtualMedia(true);
      localStreamRef.current = synthetic;
      setLocalStream(synthetic);
      syncOutgoingTracks(synthetic);
    }
  }, [isVirtualMedia, initLocalStream, selectedCameraId, selectedMicId, syncOutgoingTracks]);

  return {
    localStream,
    screenStream,
    peers,
    isMuted,
    isVideoOff,
    isScreenSharing,
    isHandRaised,
    isSpeaking,
    isVirtualMedia,
    isHost,
    hostSocketId,
    isLocked,
    waitingRoomEnabled,
    isWaitingRoom,
    waitingQueue,
    facingMode,
    availableCameras,
    availableMicrophones,
    availableSpeakers,
    selectedCameraId,
    selectedMicId,
    selectedSpeakerId,
    videoQuality,
    virtualBgMode,
    isBgCalibrated,
    connectionStatus,
    connectionStats,
    isRecording,
    recordingSeconds,
    isCaptionsEnabled,
    isSpeechRecognitionSupported,
    captionLanguage,
    currentCaptions,
    captionHistory,
    toggleAudio,
    toggleVideo,
    toggleHandRaise,
    startScreenShare,
    stopScreenShare,
    switchCameraMode,
    toggleCameraFacing,
    switchCameraDevice,
    switchMicrophoneDevice,
    switchSpeakerDevice,
    changeVideoQuality,
    changeVirtualBackground,
    calibrateVirtualBackground,
    clearVirtualBgCalibration,
    startRecording,
    stopRecording,
    toggleCaptions,
    changeCaptionLanguage,
    clearCaptions,
    downloadCaptions,
    admitParticipant,
    admitAllParticipants,
    rejectParticipant,
    mutePeer,
    muteAllPeers,
    kickPeer,
    toggleWaitingRoom,
    toggleRoomLock,
    transferHost
  };
}
