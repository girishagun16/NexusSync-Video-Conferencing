import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { useToast, ToastVariant } from '../context/ToastContext';

const VARIANT_STYLES: Record<ToastVariant, { border: string; iconBg: string; Icon: React.ComponentType<{ className?: string }> }> = {
  info: {
    border: 'border-indigo-500/40',
    iconBg: 'bg-indigo-500/15 text-indigo-400',
    Icon: Info
  },
  success: {
    border: 'border-emerald-500/40',
    iconBg: 'bg-emerald-500/15 text-emerald-400',
    Icon: CheckCircle2
  },
  warning: {
    border: 'border-amber-500/40',
    iconBg: 'bg-amber-500/15 text-amber-400',
    Icon: AlertTriangle
  },
  error: {
    border: 'border-rose-500/40',
    iconBg: 'bg-rose-500/15 text-rose-400',
    Icon: XCircle
  }
};

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-4 right-4 z-[80] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map(toast => {
        const style = VARIANT_STYLES[toast.variant];
        const Icon = style.Icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border ${style.border} shadow-2xl text-slate-900 dark:text-slate-100 transition-all duration-200`}
          >
            <div className={`p-1.5 rounded-xl shrink-0 ${style.iconBg}`}>
              <Icon className="w-4 h-4" />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {toast.description}
                </p>
              )}
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast(toast.id);
                  }}
                  className="mt-2 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold rounded-lg transition-colors"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
