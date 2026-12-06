import React, { useRef, useEffect, useState } from 'react';
import {
  Mic,
  MicOff,
  ScreenShare,
  Maximize2,
  Pin,
  PinOff,
  Hand,
  Crown,
  Copy,
  Check,
  Users
} from 'lucide-react';
import { PeerUser, User } from '../types';

interface VideoTileProps {
  stream: MediaStream | null;
  displayName: string;
  avatarColor: string;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing?: boolean;
  isSpeaking?: boolean;
  isHandRaised?: boolean;
  isHost?: boolean;
  isLocal?: boolean;
  isPinned?: boolean;
  speakerId?: string;
  onTogglePin?: () => void;
  isStageView?: boolean;
}

const VideoTile: React.FC<VideoTileProps> = ({
  stream,
  displayName,
  avatarColor,
  isMuted,
  isVideoOff,
  isScreenSharing = false,
  isSpeaking = false,
  isHandRaised = false,
  isHost = false,
  isLocal = false,
  isPinned = false,
  speakerId = '',
  onTogglePin,
  isStageView = false
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  // Apply selected audio output sink on remote peer video tiles where supported
  useEffect(() => {
    if (isLocal || !speakerId || !videoRef.current) return;
    const el = videoRef.current as HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof el.setSinkId === 'function') {
      el.setSinkId(speakerId).catch(() => {});
    }
  }, [speakerId, isLocal, stream]);

  const toggleFullScreen = () => {
    if (videoRef.current) {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        videoRef.current.requestFullscreen().catch(() => {});
      }
    }
  };

  return (
    <div
      className={`relative rounded-2xl overflow-hidden bg-slate-900 border transition-all duration-300 shadow-lg flex items-center justify-center group ${
        isSpeaking
          ? 'border-emerald-400 ring-2 ring-emerald-400/50 shadow-emerald-500/15'
          : 'border-slate-200 dark:border-slate-800/80 hover:border-slate-400 dark:hover:border-slate-700'
      } ${isStageView ? 'w-full h-full' : 'aspect-video'}`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`w-full h-full object-cover ${isVideoOff ? 'hidden' : 'block'} ${
          isLocal && !isScreenSharing ? 'scale-x-[-1]' : ''
        }`}
      />

      {isVideoOff && (
        <div className="flex flex-col items-center justify-center p-4">
          <div
            className={`w-20 h-20 rounded-full flex items-center justify-center font-bold text-2xl text-white shadow-xl transition-transform ${
              isSpeaking ? 'scale-105 ring-4 ring-emerald-400' : ''
            }`}
            style={{ backgroundColor: avatarColor }}
          >
            {displayName.substring(0, 2).toUpperCase()}
          </div>
          <span className="mt-3 text-sm font-medium text-slate-300">{displayName}</span>
        </div>
      )}

      {isHandRaised && (
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 px-2.5 py-1 bg-amber-500 text-slate-950 font-bold text-xs rounded-full shadow-lg">
          <Hand className="w-3.5 h-3.5" />
          <span>Hand Raised</span>
        </div>
      )}

      {isScreenSharing && (
        <div className="absolute top-3 right-16 z-10 flex items-center gap-1 px-2.5 py-1 bg-indigo-600/90 text-white font-medium text-xs rounded-full shadow-lg backdrop-blur-sm">
          <ScreenShare className="w-3.5 h-3.5" />
          <span>Sharing Screen</span>
        </div>
      )}

      {/* Hover / Focus Actions */}
      <div className="absolute top-3 right-3 z-10 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex items-center gap-1 bg-slate-950/75 p-1 rounded-xl backdrop-blur-md">
        {onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            title={isPinned ? 'Unpin' : 'Pin to Stage'}
            aria-label={isPinned ? `Unpin ${displayName}` : `Pin ${displayName} to stage`}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={toggleFullScreen}
          title="Fullscreen"
          aria-label={`Fullscreen ${displayName}`}
          className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bottom Nameplate & Mic State */}
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 px-2.5 py-1 bg-slate-950/80 backdrop-blur-md rounded-lg text-xs text-white border border-slate-800/70 shadow">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: avatarColor }} />
        {isHost && <Crown className="w-3 h-3 text-amber-400 shrink-0" aria-label="Host" />}
        <span className="font-medium max-w-[120px] sm:max-w-[160px] truncate">
          {displayName} {isLocal && '(You)'}
        </span>
        <div className="h-3 w-px bg-slate-700" />
        {isMuted ? (
          <MicOff className="w-3 h-3 text-rose-400 shrink-0" aria-label="Muted" />
        ) : (
          <Mic
            className={`w-3 h-3 ${isSpeaking ? 'text-emerald-400' : 'text-slate-300'} shrink-0`}
            aria-label={isSpeaking ? 'Speaking' : 'Microphone on'}
          />
        )}
      </div>
    </div>
  );
};

interface VideoGridProps {
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  currentUser: User | null;
  roomId: string;
  peers: Map<string, PeerUser>;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  isHandRaised: boolean;
  isSpeaking: boolean;
  isHost: boolean;
  speakerId?: string;
  pinnedSocketId: string | null;
  onTogglePin: (socketId: string | null) => void;
}

export const VideoGrid: React.FC<VideoGridProps> = ({
  localStream,
  screenStream,
  currentUser,
  roomId,
  peers,
  isMuted,
  isVideoOff,
  isScreenSharing,
  isHandRaised,
  isSpeaking,
  isHost,
  speakerId = '',
  pinnedSocketId,
  onTogglePin
}) => {
  const [copiedSoloInvite, setCopiedSoloInvite] = useState(false);
  const peerList = Array.from(peers.values());
  const anyScreenSharing = isScreenSharing || peerList.some(p => p.isScreenSharing);
  const pinnedPeer = pinnedSocketId ? peers.get(pinnedSocketId) : null;

  const isStageMode = Boolean(anyScreenSharing || pinnedPeer || pinnedSocketId === 'local');

  const copyInvite = () => {
    const url = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedSoloInvite(true);
    window.setTimeout(() => setCopiedSoloInvite(false), 2000);
  };

  if (isStageMode) {
    let stageProps: VideoTileProps | null = null;

    if (isScreenSharing && screenStream) {
      stageProps = {
        stream: screenStream,
        displayName: `${currentUser?.displayName || 'You'} (Screen)`,
        avatarColor: '#6366f1',
        isMuted: false,
        isVideoOff: false,
        isScreenSharing: true,
        isHost,
        isLocal: true,
        isStageView: true
      };
    } else {
      const screenPeer = peerList.find(p => p.isScreenSharing);
      if (screenPeer) {
        stageProps = {
          stream: screenPeer.stream || null,
          displayName: `${screenPeer.displayName} (Screen)`,
          avatarColor: screenPeer.avatarColor,
          isMuted: screenPeer.isMuted,
          isVideoOff: false,
          isScreenSharing: true,
          isHost: screenPeer.isHost,
          speakerId,
          isStageView: true,
          isPinned: true,
          onTogglePin: () => onTogglePin(null)
        };
      } else if (pinnedPeer) {
        stageProps = {
          stream: pinnedPeer.stream || null,
          displayName: pinnedPeer.displayName,
          avatarColor: pinnedPeer.avatarColor,
          isMuted: pinnedPeer.isMuted,
          isVideoOff: pinnedPeer.isVideoOff,
          isSpeaking: pinnedPeer.isSpeaking,
          isHandRaised: pinnedPeer.isHandRaised,
          isHost: pinnedPeer.isHost,
          speakerId,
          isStageView: true,
          isPinned: true,
          onTogglePin: () => onTogglePin(null)
        };
      } else if (pinnedSocketId === 'local') {
        stageProps = {
          stream: localStream,
          displayName: currentUser?.displayName || 'You',
          avatarColor: currentUser?.avatarColor || '#3b82f6',
          isMuted,
          isVideoOff,
          isSpeaking,
          isHandRaised,
          isHost,
          isLocal: true,
          isStageView: true,
          isPinned: true,
          onTogglePin: () => onTogglePin(null)
        };
      }
    }

    return (
      <div className="flex-1 flex flex-col lg:flex-row gap-3 p-3 sm:p-4 overflow-hidden h-full">
        <div className="flex-1 min-h-[300px] h-full flex items-center justify-center">
          {stageProps && <VideoTile {...stageProps} />}
        </div>

        <div className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto lg:w-72 shrink-0 p-1">
          {(!isScreenSharing || pinnedSocketId !== 'local') && (
            <div className="w-52 lg:w-full shrink-0">
              <VideoTile
                stream={localStream}
                displayName={currentUser?.displayName || 'You'}
                avatarColor={currentUser?.avatarColor || '#3b82f6'}
                isMuted={isMuted}
                isVideoOff={isVideoOff}
                isSpeaking={isSpeaking}
                isHandRaised={isHandRaised}
                isHost={isHost}
                isLocal={true}
                isPinned={pinnedSocketId === 'local'}
                onTogglePin={() => onTogglePin(pinnedSocketId === 'local' ? null : 'local')}
              />
            </div>
          )}

          {peerList
            .filter(p => p.socketId !== pinnedSocketId && !p.isScreenSharing)
            .map(peer => (
              <div key={peer.socketId} className="w-52 lg:w-full shrink-0">
                <VideoTile
                  stream={peer.stream || null}
                  displayName={peer.displayName}
                  avatarColor={peer.avatarColor}
                  isMuted={peer.isMuted}
                  isVideoOff={peer.isVideoOff}
                  isScreenSharing={peer.isScreenSharing}
                  isSpeaking={peer.isSpeaking}
                  isHandRaised={peer.isHandRaised}
                  isHost={peer.isHost}
                  speakerId={speakerId}
                  isPinned={pinnedSocketId === peer.socketId}
                  onTogglePin={() => onTogglePin(peer.socketId)}
                />
              </div>
            ))}
        </div>
      </div>
    );
  }

  const totalTiles = 1 + peerList.length;
  let gridClass = 'grid-cols-1 max-w-4xl';
  if (totalTiles === 2) gridClass = 'grid-cols-1 sm:grid-cols-2 max-w-6xl';
  else if (totalTiles <= 4) gridClass = 'grid-cols-1 sm:grid-cols-2 max-w-6xl';
  else if (totalTiles <= 6) gridClass = 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 max-w-7xl';
  else gridClass = 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 max-w-7xl';

  return (
    <div className="flex-1 p-3 sm:p-4 overflow-y-auto flex flex-col items-center justify-center relative">
      <div className={`grid ${gridClass} gap-3 sm:gap-4 w-full items-center justify-center`}>
        <VideoTile
          stream={localStream}
          displayName={currentUser?.displayName || 'You'}
          avatarColor={currentUser?.avatarColor || '#3b82f6'}
          isMuted={isMuted}
          isVideoOff={isVideoOff}
          isScreenSharing={isScreenSharing}
          isSpeaking={isSpeaking}
          isHandRaised={isHandRaised}
          isHost={isHost}
          isLocal={true}
          isPinned={pinnedSocketId === 'local'}
          onTogglePin={() => onTogglePin(pinnedSocketId === 'local' ? null : 'local')}
        />

        {peerList.map(peer => (
          <VideoTile
            key={peer.socketId}
            stream={peer.stream || null}
            displayName={peer.displayName}
            avatarColor={peer.avatarColor}
            isMuted={peer.isMuted}
            isVideoOff={peer.isVideoOff}
            isScreenSharing={peer.isScreenSharing}
            isSpeaking={peer.isSpeaking}
            isHandRaised={peer.isHandRaised}
            isHost={peer.isHost}
            speakerId={speakerId}
            isPinned={pinnedSocketId === peer.socketId}
            onTogglePin={() => onTogglePin(peer.socketId)}
          />
        ))}
      </div>

      {/* Helpful invite bar when alone in meeting */}
      {peerList.length === 0 && (
        <div className="mt-4 px-4 py-2.5 rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-800 backdrop-blur-md flex flex-wrap items-center justify-center gap-3 text-xs shadow-lg">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Users className="w-3.5 h-3.5 text-indigo-500" />
            Waiting for others to join <span className="font-mono text-indigo-600 dark:text-indigo-400">{roomId}</span>
          </span>
          <button
            type="button"
            onClick={copyInvite}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-semibold transition-colors whitespace-nowrap"
          >
            {copiedSoloInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSoloInvite ? 'Link Copied' : 'Copy Invite Link'}
          </button>
        </div>
      )}
    </div>
  );
};
