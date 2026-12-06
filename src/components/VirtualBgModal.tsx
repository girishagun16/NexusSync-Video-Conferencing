import React, { useEffect, useRef } from 'react';
import { Sparkles, X, Check, Camera, RotateCcw } from 'lucide-react';
import { VirtualBgMode } from '../types';
import { VIRTUAL_BG_PRESETS } from '../utils/virtualBackground';

interface VirtualBgModalProps {
  stream: MediaStream | null;
  currentMode: VirtualBgMode;
  isCalibrated: boolean;
  onSelectMode: (mode: VirtualBgMode) => void;
  onCalibrate: () => void;
  onClearCalibration: () => void;
  onClose: () => void;
}

export const VirtualBgModal: React.FC<VirtualBgModalProps> = ({
  stream,
  currentMode,
  isCalibrated,
  onSelectMode,
  onCalibrate,
  onClearCalibration,
  onClose
}) => {
  const previewRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (previewRef.current && stream) {
      previewRef.current.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="virtual-bg-title"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 id="virtual-bg-title" className="text-base font-bold">
                Virtual Backgrounds &amp; Blur
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time browser camera backdrop processing
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close virtual backgrounds modal"
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Live Video Preview */}
          <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
            <video
              ref={previewRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/75 border border-slate-800 text-[11px] font-semibold text-indigo-300 backdrop-blur-md">
              {VIRTUAL_BG_PRESETS.find(p => p.id === currentMode)?.label || 'Original Camera'}
            </div>
          </div>

          {/* Preset Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {VIRTUAL_BG_PRESETS.map(preset => {
              const selected = currentMode === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectMode(preset.id)}
                  className={`group text-left p-2.5 rounded-2xl border transition-all ${
                    selected
                      ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    className="h-14 rounded-xl mb-2 relative flex items-center justify-center border border-white/10"
                    style={{ background: preset.previewGradient }}
                  >
                    {selected && (
                      <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold truncate">{preset.label}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{preset.description}</p>
                </button>
              );
            })}
          </div>

          {/* Calibration bar for precise cutout */}
          {currentMode !== 'none' && (
            <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold">Precision Background Cutout</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isCalibrated
                    ? 'Calibrated against your room backdrop.'
                    : 'Step out of frame briefly and capture an empty background for sharper separation.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isCalibrated && (
                  <button
                    type="button"
                    onClick={onClearCalibration}
                    className="px-2.5 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCalibrate}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isCalibrated ? 'Recalibrate' : 'Calibrate Frame'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
