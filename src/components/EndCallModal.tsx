import React, { useEffect } from 'react';
import { PhoneOff, LogOut, X } from 'lucide-react';

interface EndCallModalProps {
  isOpen: boolean;
  isHost: boolean;
  onLeaveOnly: () => void;
  onEndForAll: () => void;
  onCancel: () => void;
}

export const EndCallModal: React.FC<EndCallModalProps> = ({
  isOpen,
  isHost,
  onLeaveOnly,
  onEndForAll,
  onCancel
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-call-title"
    >
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-rose-500/10 text-rose-500 rounded-xl">
              <PhoneOff className="w-5 h-5" />
            </div>
            <h3 id="end-call-title" className="font-bold text-sm">
              {isHost ? 'End or Leave Meeting' : 'Leave Meeting'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {isHost
              ? 'You are the host. Choose whether to leave the room or end the meeting for all participants.'
              : 'Would you like to leave this meeting? Other participants will remain connected.'}
          </p>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onLeaveOnly}
              className="w-full p-3 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl flex items-center gap-3 transition-colors text-left"
            >
              <div className="p-2 bg-slate-200 dark:bg-slate-700/60 rounded-xl shrink-0">
                <LogOut className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold">Leave Meeting</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isHost ? 'Host control transfers to the next participant.' : 'Disconnect only your session.'}
                </p>
              </div>
            </button>

            {isHost && (
              <button
                type="button"
                onClick={onEndForAll}
                className="w-full p-3 bg-rose-600/10 hover:bg-rose-600/20 text-rose-600 dark:text-rose-300 border border-rose-500/30 rounded-2xl flex items-center gap-3 transition-colors text-left"
              >
                <div className="p-2 bg-rose-500/20 text-rose-500 rounded-xl shrink-0">
                  <PhoneOff className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold">End Meeting for All</p>
                  <p className="text-[11px] text-rose-500/80">Disconnect everyone and close the room.</p>
                </div>
              </button>
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold rounded-xl transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
