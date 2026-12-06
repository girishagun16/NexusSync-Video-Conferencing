import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Copy,
  Check,
  Clock,
  PenTool,
  LayoutGrid,
  PhoneOff,
  Info,
  Wifi,
  Users,
  Crown,
  Lock
} from 'lucide-react';
import { User, ConnectionStats } from '../types';

interface MeetingHeaderProps {
  roomId: string;
  roomName: string;
  currentUser: User | null;
  participantCount: number;
  isHost: boolean;
  isLocked: boolean;
  waitingRoomEnabled: boolean;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  connectionStats: ConnectionStats;
  onOpenSecurity: () => void;
  isWhiteboardStage: boolean;
  onToggleWhiteboardStage: () => void;
  onEndCall: () => void;
}

export const MeetingHeader: React.FC<MeetingHeaderProps> = ({
  roomId,
  roomName,
  currentUser,
  participantCount,
  isHost,
  isLocked,
  waitingRoomEnabled,
  connectionStatus,
  connectionStats,
  onOpenSecurity,
  isWhiteboardStage,
  onToggleWhiteboardStage,
  onEndCall
}) => {
  const [copied, setCopied] = useState(false);
  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const [showInfoPopover, setShowInfoPopover] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsElapsed(s => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowInfoPopover(false);
      }
    };
    if (showInfoPopover) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showInfoPopover]);

  const formatDuration = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleCopyLink = () => {
    const url = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const qualityBadgeColor =
    connectionStatus !== 'connected'
      ? 'text-rose-500'
      : connectionStats.quality === 'excellent' || connectionStats.quality === 'good'
        ? 'text-emerald-500'
        : connectionStats.quality === 'fair'
          ? 'text-amber-500'
          : 'text-rose-500';

  return (
    <header className="relative px-3 sm:px-4 py-2.5 bg-white/90 dark:bg-slate-950/90 border-b border-slate-200 dark:border-slate-800/80 backdrop-blur-md flex items-center justify-between text-slate-900 dark:text-slate-100 select-none z-30">
      {/* Left: Room Title, Meeting ID & Info Popover */}
      <div className="flex items-center gap-2.5 min-w-0" ref={popoverRef}>
        <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-black text-white text-base shadow shrink-0">
          N
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-bold text-sm tracking-tight truncate max-w-[140px] sm:max-w-[220px]">
              {roomName || roomId}
            </h2>
            {isLocked && (
              <span title="Room Locked" className="text-amber-500 shrink-0">
                <Lock className="w-3.5 h-3.5" />
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyLink}
              title="Copy Invite Link"
              className="hidden sm:flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 font-mono bg-indigo-500/10 px-2 py-0.5 rounded-md border border-indigo-500/20 whitespace-nowrap"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{roomId}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowInfoPopover(prev => !prev)}
              aria-label="Meeting details and connection quality"
              aria-expanded={showInfoPopover}
              className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Meeting Information Popover */}
        {showInfoPopover && (
          <div className="absolute top-14 left-3 sm:left-4 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-4 z-50 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div>
                <p className="text-xs font-bold">{roomName || roomId}</p>
                <p className="text-[11px] font-mono text-slate-500">ID: {roomId}</p>
              </div>
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Invite Link'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-950/70">
                <p className="text-[10px] text-slate-500">Duration</p>
                <p className="font-mono font-bold tabular-nums">{formatDuration(secondsElapsed)}</p>
              </div>
              <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-950/70">
                <p className="text-[10px] text-slate-500">Participants</p>
                <p className="font-bold tabular-nums">{participantCount} active</p>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-950/70 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1">
                  <Wifi className={`w-3.5 h-3.5 ${qualityBadgeColor}`} /> Connection
                </span>
                <span className={`font-semibold capitalize ${qualityBadgeColor}`}>
                  {connectionStatus === 'connected' ? connectionStats.quality : connectionStatus}
                </span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Latency / Loss</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {connectionStats.rttMs !== null ? `${connectionStats.rttMs} ms` : 'Direct P2P'} •{' '}
                  {connectionStats.packetLossPct ?? 0}%
                </span>
              </div>
              {connectionStats.bitrateKbps !== null && (
                <div className="flex justify-between text-slate-500">
                  <span>Video Outbound</span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {connectionStats.bitrateKbps} kbps
                  </span>
                </div>
              )}
            </div>

            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1 text-[11px]">
              <p className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Security Status
              </p>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Media uses WebRTC DTLS-SRTP transport encryption. Chat &amp; shared files use client-side AES-GCM-256.
              </p>
              <p className="text-[10px] text-slate-500">
                Waiting Room: {waitingRoomEnabled ? 'Enabled' : 'Disabled'} • Lock: {isLocked ? 'Locked' : 'Open'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Center: Timer, Live Count & Whiteboard Stage Toggle */}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>{formatDuration(secondsElapsed)}</span>
        </div>

        <div
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs tabular-nums whitespace-nowrap"
          title="Connection Quality & Participants"
        >
          <Wifi className={`w-3.5 h-3.5 ${qualityBadgeColor}`} />
          <Users className="w-3.5 h-3.5 text-slate-400 ml-1" />
          <span>{participantCount}</span>
        </div>

        <button
          type="button"
          onClick={onToggleWhiteboardStage}
          title={isWhiteboardStage ? 'Switch to Video Grid' : 'Maximize Whiteboard to Stage'}
          className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-medium transition-all whitespace-nowrap ${
            isWhiteboardStage
              ? 'bg-indigo-600 text-white shadow'
              : 'bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
          }`}
        >
          {isWhiteboardStage ? (
            <>
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Video Grid</span>
            </>
          ) : (
            <>
              <PenTool className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Whiteboard</span>
            </>
          )}
        </button>
      </div>

      {/* Right: Security, Host Badge, Profile & End Call */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenSecurity}
          className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <ShieldCheck className="w-4 h-4" />
          <span className="hidden md:inline">Encryption</span>
        </button>

        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shadow"
            style={{ backgroundColor: currentUser?.avatarColor || '#3b82f6' }}
          >
            {currentUser?.displayName.substring(0, 2).toUpperCase() || 'U'}
          </div>
          {isHost && (
            <span title="You are the meeting host" className="inline-flex">
              <Crown className="w-3.5 h-3.5 text-amber-500" />
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onEndCall}
          title="Leave or End Call"
          className="flex items-center gap-1.5 px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs transition-colors shadow whitespace-nowrap"
        >
          <PhoneOff className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">End</span>
        </button>
      </div>
    </header>
  );
};
