import React, { useEffect, useRef } from 'react';
import { ShieldCheck, Mic, MicOff, Video, VideoOff, LogOut, Clock } from 'lucide-react';
import { User } from '../types';

interface WaitingRoomViewProps {
  roomId: string;
  roomName: string;
  currentUser: User | null;
  localStream: MediaStream | null;
  isMuted: boolean;
  isVideoOff: boolean;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onLeave: () => void;
}

export const WaitingRoomView: React.FC<WaitingRoomViewProps> = ({
  roomId,
  roomName,
  currentUser,
  localStream,
  isMuted,
  isVideoOff,
  onToggleAudio,
  onToggleVideo,
  onLeave
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && localStream) {
      videoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold">Waiting Room</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {roomName || roomId} • <span className="font-mono">{roomId}</span>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5" /> Protected Room
          </span>
        </div>

        <div className="p-6 space-y-5">
          {/* Self Video Check */}
          <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover scale-x-[-1] ${isVideoOff ? 'hidden' : 'block'}`}
            />
            {isVideoOff && (
              <div className="flex flex-col items-center gap-2">
                <div
                  className="w-20 h-20 rounded-full flex items-center justify-center text-2xl font-bold text-white shadow-xl"
                  style={{ backgroundColor: currentUser?.avatarColor || '#6366f1' }}
                >
                  {currentUser?.displayName.slice(0, 2).toUpperCase() || 'ME'}
                </div>
                <p className="text-xs text-slate-400">Camera is off</p>
              </div>
            )}

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 p-1.5 bg-slate-950/80 backdrop-blur-md rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`p-2 rounded-lg transition-colors ${
                  isMuted ? 'bg-rose-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                }`}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onToggleVideo}
                aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                className={`p-2 rounded-lg transition-colors ${
                  isVideoOff ? 'bg-rose-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                }`}
              >
                {isVideoOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="text-center space-y-1.5">
            <h2 className="text-sm font-bold">Please wait, the meeting host will let you in soon</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You are signed in as <strong className="text-slate-700 dark:text-slate-200">{currentUser?.displayName}</strong>. Check your audio and video while waiting.
            </p>
          </div>

          <button
            type="button"
            onClick={onLeave}
            className="w-full py-2.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" /> Leave Waiting Room
          </button>
        </div>
      </div>
    </div>
  );
};
