import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  ScreenShare,
  Hand,
  Pin,
  Crown,
  Lock,
  Unlock,
  Shield,
  UserCheck,
  UserX,
  Search,
  VolumeX
} from 'lucide-react';
import { PeerUser, User, WaitingParticipant } from '../types';

interface ParticipantsPanelProps {
  currentUser: User | null;
  peers: Map<string, PeerUser>;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  isHandRaised: boolean;
  isSpeaking: boolean;
  isHost: boolean;
  isLocked: boolean;
  waitingRoomEnabled: boolean;
  waitingQueue: WaitingParticipant[];
  pinnedSocketId: string | null;
  onPin: (socketId: string | null) => void;
  onAdmitParticipant: (socketId: string) => void;
  onAdmitAll: () => void;
  onRejectParticipant: (socketId: string) => void;
  onMutePeer: (socketId: string) => void;
  onMuteAll: () => void;
  onKickPeer: (socketId: string) => void;
  onToggleWaitingRoom: (enabled: boolean) => void;
  onToggleLock: (locked: boolean) => void;
  onTransferHost: (socketId: string) => void;
  onClose?: () => void;
}

export const ParticipantsPanel: React.FC<ParticipantsPanelProps> = ({
  currentUser,
  peers,
  isMuted,
  isVideoOff,
  isScreenSharing,
  isHandRaised,
  isSpeaking,
  isHost,
  isLocked,
  waitingRoomEnabled,
  waitingQueue,
  pinnedSocketId,
  onPin,
  onAdmitParticipant,
  onAdmitAll,
  onRejectParticipant,
  onMutePeer,
  onMuteAll,
  onKickPeer,
  onToggleWaitingRoom,
  onToggleLock,
  onTransferHost,
  onClose
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const peerList = Array.from(peers.values());
  const totalCount = 1 + peerList.length;

  const filteredPeers = peerList.filter(p =>
    p.displayName.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 w-80 lg:w-96 select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
        <div>
          <h3 className="font-semibold text-sm">Participants &amp; Controls</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalCount} participant{totalCount === 1 ? '' : 's'}
            {waitingQueue.length > 0 && isHost ? ` • ${waitingQueue.length} waiting` : ''}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close participants panel"
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg text-sm"
          >
            ✕
          </button>
        )}
      </div>

      {/* Host Security & Moderation Controls */}
      {isHost && (
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
              <Crown className="w-3.5 h-3.5 text-amber-500" /> Host Controls
            </span>
            <button
              type="button"
              onClick={onMuteAll}
              disabled={peerList.length === 0}
              className="px-2 py-1 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <VolumeX className="w-3 h-3" /> Mute All
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onToggleLock(!isLocked)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                isLocked
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{isLocked ? 'Room Locked' : 'Lock Room'}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleWaitingRoom(!waitingRoomEnabled)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                waitingRoomEnabled
                  ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-600 dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Shield className="w-3 h-3" />
              <span>{waitingRoomEnabled ? 'Waiting On' : 'Waiting Off'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="px-3 pt-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filter participants..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Waiting Room Queue (Host Only) */}
        {isHost && waitingQueue.length > 0 && (
          <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300">
                Waiting Room ({waitingQueue.length})
              </span>
              <button
                type="button"
                onClick={onAdmitAll}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Admit All
              </button>
            </div>
            <div className="space-y-1.5">
              {waitingQueue.map(w => (
                <div
                  key={w.socketId}
                  className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <div
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                      style={{ backgroundColor: w.avatarColor }}
                    >
                      {w.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="text-xs font-semibold truncate">{w.displayName}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAdmitParticipant(w.socketId)}
                      title="Admit"
                      aria-label={`Admit ${w.displayName}`}
                      className="p-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 rounded-lg"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectParticipant(w.socketId)}
                      title="Decline"
                      aria-label={`Decline ${w.displayName}`}
                      className="p-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 rounded-lg"
                    >
                      <UserX className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Self Row */}
        <div className="flex items-center justify-between p-2.5 bg-slate-100 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/50">
          <div className="flex items-center gap-3 overflow-hidden">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs text-white relative shrink-0 ${
                isSpeaking ? 'ring-2 ring-emerald-400' : ''
              }`}
              style={{ backgroundColor: currentUser?.avatarColor || '#6366f1' }}
            >
              {currentUser?.displayName.substring(0, 2).toUpperCase() || 'ME'}
              {isHandRaised && (
                <div className="absolute -top-1 -right-1 bg-amber-500 rounded-full p-0.5 shadow">
                  <Hand className="w-2.5 h-2.5 text-slate-900" />
                </div>
              )}
            </div>
            <div className="overflow-hidden">
              <p className="text-xs font-semibold truncate flex items-center gap-1.5">
                <span>{currentUser?.displayName}</span>
                <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-normal">(You)</span>
                {isHost && <Crown className="w-3 h-3 text-amber-500 shrink-0" />}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                {isHost ? 'Meeting Host' : currentUser?.isGuest ? 'Guest' : 'Authenticated'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isScreenSharing && (
              <span className="p-1 text-indigo-500 bg-indigo-500/10 rounded" title="Sharing Screen">
                <ScreenShare className="w-3.5 h-3.5" />
              </span>
            )}
            <span
              className={`p-1 rounded ${isMuted ? 'text-rose-500 bg-rose-500/10' : 'text-slate-400'}`}
              title={isMuted ? 'Microphone Muted' : 'Microphone Active'}
            >
              {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </span>
            <span
              className={`p-1 rounded ${isVideoOff ? 'text-rose-500 bg-rose-500/10' : 'text-slate-400'}`}
              title={isVideoOff ? 'Camera Off' : 'Camera On'}
            >
              {isVideoOff ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
            </span>
          </div>
        </div>

        {/* Remote Peers */}
        {filteredPeers.length === 0 && peerList.length > 0 && (
          <p className="text-xs text-center text-slate-500 py-4">No participants match "{searchQuery}"</p>
        )}

        {filteredPeers.map(peer => {
          const isPinned = pinnedSocketId === peer.socketId;
          return (
            <div
              key={peer.socketId}
              className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700/30 transition-colors gap-2"
            >
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs text-white relative shrink-0 ${
                    peer.isSpeaking ? 'ring-2 ring-emerald-400' : ''
                  }`}
                  style={{ backgroundColor: peer.avatarColor || '#3b82f6' }}
                >
                  {peer.displayName.substring(0, 2).toUpperCase()}
                  {peer.isHandRaised && (
                    <div className="absolute -top-1 -right-1 bg-amber-500 rounded-full p-0.5 shadow">
                      <Hand className="w-2.5 h-2.5 text-slate-900" />
                    </div>
                  )}
                </div>
                <div className="overflow-hidden">
                  <p className="text-xs font-semibold truncate flex items-center gap-1">
                    <span className="truncate">{peer.displayName}</span>
                    {peer.isHost && <Crown className="w-3 h-3 text-amber-500 shrink-0" />}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {peer.isHost ? 'Host' : 'Participant'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onPin(isPinned ? null : peer.socketId)}
                  title={isPinned ? 'Unpin Video' : 'Pin Video'}
                  aria-label={isPinned ? `Unpin ${peer.displayName}` : `Pin ${peer.displayName}`}
                  className={`p-1 rounded transition-colors ${
                    isPinned ? 'text-indigo-500 bg-indigo-500/20' : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>

                {isHost && (
                  <>
                    <button
                      type="button"
                      onClick={() => onMutePeer(peer.socketId)}
                      title="Mute participant"
                      aria-label={`Mute ${peer.displayName}`}
                      className="p-1 text-slate-400 hover:text-amber-500 rounded transition-colors"
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onTransferHost(peer.socketId)}
                      title="Make host"
                      aria-label={`Make ${peer.displayName} host`}
                      className="p-1 text-slate-400 hover:text-amber-500 rounded transition-colors"
                    >
                      <Crown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onKickPeer(peer.socketId)}
                      title="Remove from meeting"
                      aria-label={`Remove ${peer.displayName}`}
                      className="p-1 text-slate-400 hover:text-rose-500 rounded transition-colors"
                    >
                      <UserX className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                <span
                  className={`p-1 rounded ${peer.isMuted ? 'text-rose-500 bg-rose-500/10' : 'text-slate-400'}`}
                  title={peer.isMuted ? 'Microphone Muted' : 'Microphone Active'}
                >
                  {peer.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </span>
                <span
                  className={`p-1 rounded ${peer.isVideoOff ? 'text-rose-500 bg-rose-500/10' : 'text-slate-400'}`}
                  title={peer.isVideoOff ? 'Camera Off' : 'Camera On'}
                >
                  {peer.isVideoOff ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
