import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  ShieldCheck,
  RotateCw,
  Plus,
  LogIn,
  Users,
  Key,
  Sparkles,
  ArrowRight,
  Zap,
  Copy,
  Check,
  RefreshCw,
  Lock,
  Wand2,
  X
} from 'lucide-react';
import { User, RoomInfo, VirtualBgMode } from '../types';
import { createSyntheticStream } from '../hooks/useWebRTC';
import { VirtualBackgroundProcessor, VIRTUAL_BG_PRESETS } from '../utils/virtualBackground';
import { useToast } from '../context/ToastContext';

interface LobbyProps {
  currentUser: User | null;
  onJoinRoom: (
    roomId: string,
    initialMuted: boolean,
    initialVideoOff: boolean,
    customPassphrase: string,
    targetFacingMode?: 'user' | 'environment',
    options?: {
      accessGrant?: string | null;
      roomPassword?: string | null;
      virtualBgMode?: VirtualBgMode;
    }
  ) => void;
  onOpenAuth: () => void;
  onOpenSettings: () => void;
}

export const Lobby: React.FC<LobbyProps> = ({
  currentUser,
  onJoinRoom,
  onOpenAuth,
  onOpenSettings
}) => {
  const { showToast } = useToast();
  const [roomIdInput, setRoomIdInput] = useState('nexus-general');
  const [passphraseInput, setPassphraseInput] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');

  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [virtualBgMode, setVirtualBgMode] = useState<VirtualBgMode>('none');
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [availableRooms, setAvailableRooms] = useState<RoomInfo[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [generatingId, setGeneratingId] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [tab, setTab] = useState<'join' | 'create'>('join');

  // Private room password prompt modal state
  const [passwordModalRoom, setPasswordModalRoom] = useState<{ id: string; name: string } | null>(null);
  const [joinPasswordInput, setJoinPasswordInput] = useState('');
  const [verifyingPassword, setVerifyingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const rawStreamRef = useRef<MediaStream | null>(null);
  const bgProcessorRef = useRef<VirtualBackgroundProcessor | null>(null);

  const attachPreviewStream = useCallback((stream: MediaStream, mode: VirtualBgMode) => {
    if (bgProcessorRef.current) {
      bgProcessorRef.current.destroy();
      bgProcessorRef.current = null;
    }

    if (mode === 'none') {
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
      }
      return;
    }

    const processor = new VirtualBackgroundProcessor(stream, mode);
    bgProcessorRef.current = processor;
    const processed = processor.start();
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = processed;
    }
  }, []);

  const initPreview = useCallback(
    (mode: 'user' | 'environment' = 'user') => {
      if (bgProcessorRef.current) {
        bgProcessorRef.current.destroy();
        bgProcessorRef.current = null;
      }
      if (rawStreamRef.current) {
        const old = rawStreamRef.current as MediaStream & { _syntheticCleanup?: () => void };
        old._syntheticCleanup?.();
        old.getTracks().forEach(t => t.stop());
      }

      navigator.mediaDevices
        ?.getUserMedia({
          video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true }
        })
        .then(stream => {
          rawStreamRef.current = stream;
          setFacingMode(mode);
          attachPreviewStream(stream, virtualBgMode);
        })
        .catch(() => {
          const name = currentUser?.displayName || 'User';
          const color = currentUser?.avatarColor || '#3b82f6';
          const localStream = createSyntheticStream(name, color);
          rawStreamRef.current = localStream;
          if (videoPreviewRef.current) {
            videoPreviewRef.current.srcObject = localStream;
          }
        });
    },
    [attachPreviewStream, currentUser, virtualBgMode]
  );

  const fetchRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms/list');
      const data = await res.json();
      if (data.rooms) setAvailableRooms(data.rooms);
    } catch {
      showToast({
        title: 'Unable to Load Rooms',
        description: 'Could not refresh the active rooms directory.',
        variant: 'warning'
      });
    } finally {
      setLoadingRooms(false);
    }
  }, [showToast]);

  useEffect(() => {
    initPreview('user');
    fetchRooms();

    return () => {
      if (bgProcessorRef.current) {
        bgProcessorRef.current.destroy();
        bgProcessorRef.current = null;
      }
      if (rawStreamRef.current) {
        const old = rawStreamRef.current as MediaStream & { _syntheticCleanup?: () => void };
        old._syntheticCleanup?.();
        old.getTracks().forEach(t => t.stop());
      }
    };
  }, [currentUser?.id]);

  const handleSelectVirtualBg = (mode: VirtualBgMode) => {
    setVirtualBgMode(mode);
    if (rawStreamRef.current) {
      attachPreviewStream(rawStreamRef.current, mode);
    }
  };

  const handleToggleFacingMode = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    initPreview(next);
  };

  const handleToggleAudio = () => {
    setIsMuted(prev => {
      const next = !prev;
      if (rawStreamRef.current) {
        rawStreamRef.current.getAudioTracks().forEach(t => (t.enabled = !next));
      }
      return next;
    });
  };

  const handleToggleVideo = () => {
    setIsVideoOff(prev => {
      const next = !prev;
      if (rawStreamRef.current) {
        rawStreamRef.current.getVideoTracks().forEach(t => (t.enabled = !next));
      }
      return next;
    });
  };

  const handleGenerateMeetingId = async () => {
    setGeneratingId(true);
    try {
      const res = await fetch('/api/rooms/generate-id', { method: 'POST' });
      const data = await res.json();
      if (data.roomId) {
        setRoomIdInput(data.roomId);
        showToast({
          title: 'Meeting ID Generated',
          description: `Ready to host or share ${data.roomId}.`,
          variant: 'success'
        });
      }
    } catch {
      const fallback = `nx-${Math.random().toString(36).slice(2, 6)}-${Math.random().toString(36).slice(2, 6)}`;
      setRoomIdInput(fallback);
    } finally {
      setGeneratingId(false);
    }
  };

  const handleCopyInviteLink = () => {
    const targetId = roomIdInput.trim() || 'nexus-general';
    const url = `${window.location.origin}/?room=${encodeURIComponent(targetId)}`;
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopiedInvite(true);
        showToast({
          title: 'Invitation Link Copied',
          description: `Share ${url} with participants.`,
          variant: 'success'
        });
        window.setTimeout(() => setCopiedInvite(false), 2000);
      })
      .catch(() => {
        showToast({ title: 'Copy Failed', description: 'Clipboard permission denied.', variant: 'error' });
      });
  };

  const attemptJoinRoom = async (targetId: string) => {
    const cleanTarget = targetId.trim();
    if (!cleanTarget) return;
    setJoiningRoom(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleanTarget)}/info`);
      const info = await res.json();

      if (info.exists && info.isLocked) {
        showToast({
          title: 'Meeting Locked',
          description: 'The host has locked this room to new participants.',
          variant: 'warning'
        });
        return;
      }

      if (info.exists && info.isPrivate) {
        setPasswordModalRoom({ id: info.id, name: info.name || info.id });
        setJoinPasswordInput('');
        setPasswordError('');
        return;
      }

      onJoinRoom(cleanTarget, isMuted, isVideoOff, passphraseInput.trim(), facingMode, {
        virtualBgMode
      });
    } catch {
      onJoinRoom(cleanTarget, isMuted, isVideoOff, passphraseInput.trim(), facingMode, {
        virtualBgMode
      });
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleVerifyPrivatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalRoom) return;
    setVerifyingPassword(true);
    setPasswordError('');

    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(passwordModalRoom.id)}/verify-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: joinPasswordInput })
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setPasswordError(data.error || 'Incorrect meeting password.');
        return;
      }
      const roomTarget = passwordModalRoom.id;
      setPasswordModalRoom(null);
      onJoinRoom(
        roomTarget,
        isMuted,
        isVideoOff,
        passphraseInput.trim() || joinPasswordInput,
        facingMode,
        {
          accessGrant: data.accessGrant,
          roomPassword: joinPasswordInput,
          virtualBgMode
        }
      );
    } catch {
      setPasswordError('Unable to verify password right now.');
    } finally {
      setVerifyingPassword(false);
    }
  };

  const handleJoinExisting = (e: React.FormEvent) => {
    e.preventDefault();
    attemptJoinRoom(roomIdInput);
  };

  const handleQuickInstantEnter = () => {
    attemptJoinRoom(roomIdInput.trim() || 'nexus-general');
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRoom(true);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newRoomName.trim() || `Meeting ${Math.floor(100 + Math.random() * 900)}`,
          roomId: roomIdInput.trim(),
          isPrivate,
          waitingRoomEnabled,
          password: roomPassword,
          createdBy: currentUser?.displayName || 'Host',
          hostUserId: currentUser?.id
        })
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          title: 'Could Not Create Room',
          description: data.error || 'Please verify your meeting title and password.',
          variant: 'error'
        });
        return;
      }
      onJoinRoom(
        data.room.id,
        isMuted,
        isVideoOff,
        passphraseInput.trim() || roomPassword,
        facingMode,
        {
          accessGrant: data.accessGrant,
          roomPassword: isPrivate ? roomPassword : null,
          virtualBgMode
        }
      );
    } catch {
      showToast({
        title: 'Network Error',
        description: 'Could not reach the NexusSync signaling server.',
        variant: 'error'
      });
    } finally {
      setCreatingRoom(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between select-none relative overflow-x-hidden">
      {/* Subtle futuristic ambient glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/5 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl" />
      </div>

      {/* Top Navbar */}
      <header className="relative z-10 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/70 backdrop-blur-md flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/20 text-white font-black text-xl">
            N
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-black text-base sm:text-lg tracking-tight text-slate-900 dark:text-white">
                NexusSync
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-full flex items-center gap-1 whitespace-nowrap">
                <ShieldCheck className="w-3 h-3" /> Encrypted Hub
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
              DTLS-SRTP Video, AES-GCM Collaboration &amp; Live Whiteboard
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
          >
            Preferences
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <div
              className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] text-white font-bold"
              style={{ backgroundColor: currentUser?.avatarColor || '#3b82f6' }}
            >
              {currentUser?.displayName.substring(0, 2).toUpperCase() || 'U'}
            </div>
            <span className="max-w-[100px] truncate hidden sm:inline">{currentUser?.displayName}</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              ({currentUser?.isGuest ? 'Guest' : 'Account'})
            </span>
          </button>
        </div>
      </header>

      {/* Main Lobby Stage */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col lg:flex-row items-center justify-center gap-6 lg:gap-12">
        {/* Left: Camera Preview & Quick Device Controls */}
        <div className="w-full lg:w-1/2 flex flex-col items-center">
          <div className="relative w-full aspect-video rounded-3xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex items-center justify-center">
            <video
              ref={videoPreviewRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${
                isVideoOff ? 'hidden' : 'block'
              }`}
            />

            {isVideoOff && (
              <div className="flex flex-col items-center justify-center">
                <div
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center font-bold text-2xl sm:text-3xl text-white shadow-2xl"
                  style={{ backgroundColor: currentUser?.avatarColor || '#3b82f6' }}
                >
                  {currentUser?.displayName.substring(0, 2).toUpperCase() || 'ME'}
                </div>
                <span className="mt-3 text-xs sm:text-sm font-semibold text-slate-300">
                  Camera is turned off
                </span>
              </div>
            )}

            <div className="absolute top-3 left-3 bg-slate-950/75 border border-slate-800 rounded-full px-2.5 py-0.5 text-[10px] text-indigo-300 backdrop-blur-md">
              {facingMode === 'user' ? 'Front Camera' : 'Rear Camera'}
              {virtualBgMode !== 'none' ? ` • ${VIRTUAL_BG_PRESETS.find(p => p.id === virtualBgMode)?.label}` : ''}
            </div>

            {/* Preview Toolbar */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 sm:gap-2.5 p-1.5 sm:p-2 bg-slate-950/85 backdrop-blur-md rounded-2xl border border-slate-800/80 shadow-xl">
              <button
                type="button"
                onClick={handleToggleAudio}
                title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={isMuted}
                className={`p-2.5 sm:p-3 rounded-xl transition-all ${
                  isMuted ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {isMuted ? <MicOff className="w-4 sm:w-5 h-4 sm:h-5" /> : <Mic className="w-4 sm:w-5 h-4 sm:h-5" />}
              </button>
              <button
                type="button"
                onClick={handleToggleVideo}
                title={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                aria-pressed={isVideoOff}
                className={`p-2.5 sm:p-3 rounded-xl transition-all ${
                  isVideoOff ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {isVideoOff ? <VideoOff className="w-4 sm:w-5 h-4 sm:h-5" /> : <Video className="w-4 sm:w-5 h-4 sm:h-5" />}
              </button>
              <button
                type="button"
                onClick={handleToggleFacingMode}
                title="Switch Front / Rear Camera"
                aria-label="Switch Front or Rear Camera"
                className="p-2.5 sm:p-3 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded-xl transition-all"
              >
                <RotateCw className="w-4 sm:w-5 h-4 sm:h-5" />
              </button>
              <button
                type="button"
                onClick={() => setShowBgPicker(prev => !prev)}
                title="Virtual Background Effects"
                aria-label="Virtual Background Effects"
                aria-pressed={virtualBgMode !== 'none'}
                className={`p-2.5 sm:p-3 rounded-xl transition-all ${
                  virtualBgMode !== 'none'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-indigo-300'
                }`}
              >
                <Wand2 className="w-4 sm:w-5 h-4 sm:h-5" />
              </button>
            </div>
          </div>

          {/* Inline Lobby Virtual Background Picker */}
          {showBgPicker && (
            <div className="w-full mt-3 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" /> Virtual Background
                </span>
                <button
                  type="button"
                  onClick={() => setShowBgPicker(false)}
                  className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {VIRTUAL_BG_PRESETS.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectVirtualBg(p.id)}
                    className={`p-1.5 rounded-xl border text-center transition-all ${
                      virtualBgMode === p.id
                        ? 'border-indigo-500 ring-1 ring-indigo-500 bg-indigo-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <div className="h-7 rounded-lg mb-1" style={{ background: p.previewGradient }} />
                    <span className="block text-[10px] font-semibold truncate">{p.label.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Media Preview Ready
            </span>
            <span>•</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
            >
              Audio, Video &amp; Theme Settings
            </button>
          </div>
        </div>

        {/* Right: Meeting Join / Create Card */}
        <div className="w-full lg:w-1/2 max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xl">
          <button
            type="button"
            disabled={joiningRoom}
            onClick={handleQuickInstantEnter}
            className="w-full mb-4 py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-60 text-white font-bold rounded-2xl shadow-lg shadow-emerald-500/20 text-xs sm:text-sm flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] whitespace-nowrap"
          >
            <Zap className="w-4 h-4 fill-white" />
            <span>{joiningRoom ? 'Checking Room...' : 'Instant Auto-Join Call'}</span>
          </button>

          {/* Join / Create Tab Switcher */}
          <div className="flex bg-slate-100 dark:bg-slate-950/60 p-1 rounded-xl mb-5 border border-slate-200 dark:border-slate-800/80 gap-1">
            <button
              type="button"
              onClick={() => setTab('join')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'join'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" /> Join Room
            </button>
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'create'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5" /> New Meeting
            </button>
          </div>

          {tab === 'join' ? (
            <form onSubmit={handleJoinExisting} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Meeting ID or Room Code
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium"
                  >
                    {copiedInvite ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    {copiedInvite ? 'Copied Link' : 'Copy Invite Link'}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={roomIdInput}
                  onChange={e => setRoomIdInput(e.target.value.toLowerCase().trim())}
                  placeholder="e.g. nexus-general"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-indigo-500" /> Shared Chat/File Encryption Key
                  </label>
                  <span className="text-[10px] text-slate-500">(Optional)</span>
                </div>
                <input
                  type="password"
                  value={passphraseInput}
                  onChange={e => setPassphraseInput(e.target.value)}
                  placeholder="Leave blank for room default key"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={joiningRoom}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold rounded-xl text-sm shadow-lg shadow-indigo-600/25 transition-all flex items-center justify-center gap-2"
              >
                <span>{joiningRoom ? 'Joining...' : 'Enter Room'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {/* Active Public Rooms */}
              <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> Active Rooms
                  </p>
                  <button
                    type="button"
                    onClick={fetchRooms}
                    aria-label="Refresh rooms list"
                    className="text-[11px] text-slate-500 hover:text-indigo-500 flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingRooms ? 'animate-spin' : ''}`} /> Refresh
                  </button>
                </div>

                {availableRooms.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2 text-center bg-slate-100 dark:bg-slate-950/50 rounded-xl">
                    No active rooms found. Create a new meeting to start.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {availableRooms.map(r => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setRoomIdInput(r.id);
                          attemptJoinRoom(r.id);
                        }}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-950/70 hover:bg-slate-100 dark:hover:bg-slate-950 border border-slate-200 dark:border-slate-800/80 rounded-xl flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 transition-colors"
                      >
                        <span className="font-semibold text-indigo-600 dark:text-indigo-300 flex items-center gap-1.5 truncate">
                          {r.isPrivate && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                          <span className="truncate">{r.name}</span>
                        </span>
                        <span className="text-[10px] text-slate-500 tabular-nums shrink-0 ml-2">
                          {r.participantCount} online
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </form>
          ) : (
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Meeting Title
                </label>
                <input
                  type="text"
                  required
                  value={newRoomName}
                  onChange={e => setNewRoomName(e.target.value)}
                  placeholder="e.g. Architecture Review"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Meeting ID
                  </label>
                  <button
                    type="button"
                    disabled={generatingId}
                    onClick={handleGenerateMeetingId}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-semibold flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" /> {generatingId ? 'Generating...' : 'Generate ID'}
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={roomIdInput}
                    onChange={e => setRoomIdInput(e.target.value.toLowerCase().trim())}
                    placeholder="e.g. nx-84ab-21cd"
                    className="flex-1 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    title="Copy Invite Link"
                    aria-label="Copy invite link"
                    className="px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    {copiedInvite ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={waitingRoomEnabled}
                    onChange={e => setWaitingRoomEnabled(e.target.checked)}
                    className="rounded bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Enable Waiting Room (Host approves guests)</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrivate}
                    onChange={e => setIsPrivate(e.target.checked)}
                    className="rounded bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Require Meeting Password</span>
                </label>
              </div>

              {isPrivate && (
                <div>
                  <input
                    type="password"
                    required
                    minLength={2}
                    value={roomPassword}
                    onChange={e => setRoomPassword(e.target.value)}
                    placeholder="Enter meeting password (min 2 chars)"
                    className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={creatingRoom}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold rounded-xl text-sm shadow-lg shadow-indigo-600/25 transition-all flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{creatingRoom ? 'Creating Room...' : 'Create & Enter Meeting'}</span>
              </button>
            </form>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800/60 bg-white/60 dark:bg-slate-950/40 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-center gap-4 sm:gap-8">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <RotateCw className="w-3.5 h-3.5 text-indigo-500" /> Front &amp; Rear Camera
          </span>
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Virtual Backgrounds &amp; Whiteboard
          </span>
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> DTLS-SRTP + AES-GCM-256
          </span>
        </div>
      </footer>

      {/* Private Room Password Prompt Modal */}
      {passwordModalRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold">Password Required</h3>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalRoom(null)}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleVerifyPrivatePassword} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Enter the password for <strong>{passwordModalRoom.name}</strong> to join.
              </p>
              <input
                type="password"
                autoFocus
                required
                value={joinPasswordInput}
                onChange={e => setJoinPasswordInput(e.target.value)}
                placeholder="Meeting password"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {passwordError && <p className="text-xs text-rose-500">{passwordError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalRoom(null)}
                  className="px-4 py-2 bg-slate-200 dark:bg-slate-800 text-xs font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifyingPassword}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl"
                >
                  {verifyingPassword ? 'Verifying...' : 'Unlock & Join'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
