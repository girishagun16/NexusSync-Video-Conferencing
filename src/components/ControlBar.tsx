import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  RotateCw,
  ScreenShare,
  MessageSquare,
  Users,
  FileText,
  Hand,
  Smile,
  Settings,
  PhoneOff,
  PenTool,
  Disc,
  Subtitles,
  Vote,
  Wand2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { VirtualBgMode } from '../types';

interface ControlBarProps {
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  isHandRaised: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  isCaptionsEnabled: boolean;
  virtualBgMode: VirtualBgMode;
  activeSidebar: 'chat' | 'participants' | 'files' | 'whiteboard' | 'polls' | null;
  unreadChatCount: number;
  participantCount: number;
  waitingCount: number;
  filesCount: number;
  pollsCount: number;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleCameraFacing: () => void;
  onToggleScreenShare: () => void;
  onOpenVirtualBg: () => void;
  onToggleHandRaise: () => void;
  onToggleRecording: () => void;
  onToggleCaptions: () => void;
  onToggleSidebar: (sidebar: 'chat' | 'participants' | 'files' | 'whiteboard' | 'polls') => void;
  onOpenSettings: () => void;
  onSendReaction: (emoji: string) => void;
  onLeaveCall: () => void;
}

const REACTION_EMOJIS = ['👏', '❤️', '🎉', '👍', '🔥', '🚀'];

export const ControlBar: React.FC<ControlBarProps> = ({
  isMuted,
  isVideoOff,
  isScreenSharing,
  isHandRaised,
  isRecording,
  recordingSeconds,
  isCaptionsEnabled,
  virtualBgMode,
  activeSidebar,
  unreadChatCount,
  participantCount,
  waitingCount,
  filesCount,
  pollsCount,
  onToggleAudio,
  onToggleVideo,
  onToggleCameraFacing,
  onToggleScreenShare,
  onOpenVirtualBg,
  onToggleHandRaise,
  onToggleRecording,
  onToggleCaptions,
  onToggleSidebar,
  onOpenSettings,
  onSendReaction,
  onLeaveCall
}) => {
  const [showReactionsMenu, setShowReactionsMenu] = useState(false);

  const formatRecTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const triggerReaction = (emoji: string) => {
    onSendReaction(emoji);
    setShowReactionsMenu(false);

    if (emoji === '🎉' || emoji === '🚀') {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.85 }
      });
    }
  };

  return (
    <div className="relative px-3 sm:px-4 py-2.5 sm:py-3 bg-white/95 dark:bg-slate-950/95 border-t border-slate-200 dark:border-slate-800/80 backdrop-blur-md flex items-center justify-between text-slate-800 dark:text-slate-200 select-none z-30 overflow-x-auto gap-2">
      {/* Left: Recording & Live Captions */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleRecording}
          aria-pressed={isRecording}
          aria-label={isRecording ? 'Stop recording' : 'Start call recording'}
          title={isRecording ? 'Stop Recording' : 'Record Meeting to Video'}
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
            isRecording
              ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
              : 'bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Disc className={`w-3.5 h-3.5 ${isRecording ? 'text-rose-500' : 'text-slate-400'}`} />
          <span className="hidden sm:inline font-mono tabular-nums">
            {isRecording ? `REC ${formatRecTime(recordingSeconds)}` : 'Record'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleCaptions}
          aria-pressed={isCaptionsEnabled}
          aria-label={isCaptionsEnabled ? 'Turn off live captions' : 'Turn on live captions'}
          title={isCaptionsEnabled ? 'Turn Off Live Captions' : 'Turn On Live Captions'}
          className={`p-2 rounded-xl transition-colors flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
            isCaptionsEnabled
              ? 'bg-indigo-600 text-white shadow'
              : 'bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Subtitles className="w-4 h-4" />
          <span className="hidden lg:inline">Captions</span>
        </button>
      </div>

      {/* Center: Core Media, Screen Share, Backgrounds & End Call */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleAudio}
          aria-pressed={!isMuted}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          title={isMuted ? 'Unmute (M or Space)' : 'Mute (M)'}
          className={`p-2.5 sm:p-3 rounded-2xl transition-all shadow-sm whitespace-nowrap ${
            isMuted
              ? 'bg-rose-500 hover:bg-rose-600 text-white'
              : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700/60'
          }`}
        >
          {isMuted ? <MicOff className="w-4 sm:w-5 h-4 sm:h-5" /> : <Mic className="w-4 sm:w-5 h-4 sm:h-5" />}
        </button>

        <button
          type="button"
          onClick={onToggleVideo}
          aria-pressed={!isVideoOff}
          aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
          title={isVideoOff ? 'Start Video (V)' : 'Stop Video (V)'}
          className={`p-2.5 sm:p-3 rounded-2xl transition-all shadow-sm whitespace-nowrap ${
            isVideoOff
              ? 'bg-rose-500 hover:bg-rose-600 text-white'
              : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700/60'
          }`}
        >
          {isVideoOff ? <VideoOff className="w-4 sm:w-5 h-4 sm:h-5" /> : <Video className="w-4 sm:w-5 h-4 sm:h-5" />}
        </button>

        <button
          type="button"
          onClick={onToggleCameraFacing}
          aria-label="Switch front or rear camera"
          title="Switch Front / Rear Camera"
          className="hidden sm:inline-flex p-2.5 sm:p-3 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-200 border border-slate-300 dark:border-slate-700/60 rounded-2xl transition-all shadow-sm"
        >
          <RotateCw className="w-4 sm:w-5 h-4 sm:h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenVirtualBg}
          aria-pressed={virtualBgMode !== 'none'}
          aria-label="Virtual backgrounds and blur"
          title="Virtual Backgrounds & Blur"
          className={`p-2.5 sm:p-3 rounded-2xl transition-all shadow-sm whitespace-nowrap ${
            virtualBgMode !== 'none'
              ? 'bg-indigo-600 hover:bg-indigo-500 text-white ring-2 ring-indigo-400'
              : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700/60'
          }`}
        >
          <Wand2 className="w-4 sm:w-5 h-4 sm:h-5" />
        </button>

        <button
          type="button"
          onClick={onToggleScreenShare}
          aria-pressed={isScreenSharing}
          aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
          title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
          className={`p-2.5 sm:px-3.5 sm:py-3 rounded-2xl transition-all shadow-sm flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
            isScreenSharing
              ? 'bg-indigo-600 hover:bg-indigo-500 text-white ring-2 ring-indigo-400'
              : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700/60'
          }`}
        >
          <ScreenShare className="w-4 sm:w-5 h-4 sm:h-5" />
          <span className="hidden lg:inline">{isScreenSharing ? 'Stop Share' : 'Share'}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleSidebar('whiteboard')}
          aria-pressed={activeSidebar === 'whiteboard'}
          aria-label="Toggle whiteboard"
          title="Collaborative Whiteboard"
          className={`p-2.5 sm:p-3 rounded-2xl transition-all shadow-sm ${
            activeSidebar === 'whiteboard'
              ? 'bg-indigo-600 text-white ring-2 ring-indigo-400'
              : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700/60'
          }`}
        >
          <PenTool className="w-4 sm:w-5 h-4 sm:h-5" />
        </button>

        <button
          type="button"
          onClick={() => onToggleSidebar('chat')}
          aria-pressed={activeSidebar === 'chat'}
          aria-label="Toggle meeting chat"
          title="Meeting Chat (C)"
          className={`relative p-2.5 sm:px-3.5 sm:py-3 rounded-2xl font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-all shadow-sm whitespace-nowrap ${
            activeSidebar === 'chat'
              ? 'bg-indigo-600 text-white ring-2 ring-indigo-400'
              : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700/60'
          }`}
        >
          <MessageSquare className="w-4 sm:w-5 h-4 sm:h-5 text-indigo-500 dark:text-indigo-400" />
          <span className="hidden sm:inline">Chat</span>
          {unreadChatCount > 0 && (
            <span className="bg-rose-500 text-white text-[10px] font-bold rounded-full px-1.5 min-w-4 text-center tabular-nums">
              {unreadChatCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleHandRaise}
          aria-pressed={isHandRaised}
          aria-label={isHandRaised ? 'Lower hand' : 'Raise hand'}
          title={isHandRaised ? 'Lower Hand' : 'Raise Hand'}
          className={`p-2.5 sm:p-3 rounded-2xl transition-all shadow-sm ${
            isHandRaised
              ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold'
              : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700/60'
          }`}
        >
          <Hand className="w-4 sm:w-5 h-4 sm:h-5" />
        </button>

        {/* Reactions Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowReactionsMenu(prev => !prev)}
            aria-expanded={showReactionsMenu}
            aria-label="Send reaction"
            title="Reactions"
            className="p-2.5 sm:p-3 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700/60 rounded-2xl transition-all shadow-sm"
          >
            <Smile className="w-4 sm:w-5 h-4 sm:h-5" />
          </button>

          {showReactionsMenu && (
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-2 shadow-2xl flex items-center gap-1.5 z-50">
              {REACTION_EMOJIS.map(emoji => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => triggerReaction(emoji)}
                  className="text-xl p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl hover:scale-125 transition-transform"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onLeaveCall}
          title="Leave or End Call"
          className="px-3.5 sm:px-4 py-2.5 sm:py-3 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-2xl shadow-lg shadow-rose-600/25 flex items-center gap-2 transition-all whitespace-nowrap"
        >
          <PhoneOff className="w-4 sm:w-5 h-4 sm:h-5" />
          <span className="text-xs sm:text-sm font-bold">End Call</span>
        </button>
      </div>

      {/* Right: Secondary Collaboration Panels & Settings */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onToggleSidebar('polls')}
          aria-pressed={activeSidebar === 'polls'}
          aria-label="Meeting polls"
          title="Meeting Polls"
          className={`relative p-2 sm:p-2.5 rounded-xl transition-all ${
            activeSidebar === 'polls'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          <Vote className="w-4 h-4" />
          {pollsCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-indigo-500 text-white text-[9px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center tabular-nums">
              {pollsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onToggleSidebar('files')}
          aria-pressed={activeSidebar === 'files'}
          aria-label="Shared files"
          title="Encrypted Files"
          className={`relative p-2 sm:p-2.5 rounded-xl transition-all ${
            activeSidebar === 'files'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          <FileText className="w-4 h-4" />
          {filesCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-indigo-500 text-white text-[9px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center tabular-nums">
              {filesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onToggleSidebar('participants')}
          aria-pressed={activeSidebar === 'participants'}
          aria-label="Participants and host controls"
          title="Participants"
          className={`relative p-2 sm:p-2.5 rounded-xl transition-all ${
            activeSidebar === 'participants'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          <Users className="w-4 h-4" />
          <span className="absolute -top-1 -right-1 bg-slate-700 text-slate-100 text-[9px] font-bold rounded-full px-1 min-w-3.5 h-3.5 flex items-center justify-center tabular-nums">
            {waitingCount > 0 ? `${participantCount}+${waitingCount}` : participantCount}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Device and meeting settings"
          title="Settings"
          className="p-2 sm:p-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl transition-colors"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
