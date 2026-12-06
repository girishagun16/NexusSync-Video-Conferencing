import React, { useState, useEffect } from 'react';
import {
  Settings,
  Mic,
  Camera,
  RotateCw,
  Sparkles,
  Check,
  User as UserIcon,
  Sliders,
  ShieldCheck,
  Volume2,
  Subtitles,
  Palette,
  X
} from 'lucide-react';
import { User, VideoQuality, VirtualBgMode, ThemePreference } from '../types';
import { useTheme } from '../context/ThemeContext';
import { VIRTUAL_BG_PRESETS } from '../utils/virtualBackground';

interface SettingsModalProps {
  currentUser: User | null;
  localStream: MediaStream | null;
  isVirtualMedia: boolean;
  facingMode: 'user' | 'environment';
  availableCameras: MediaDeviceInfo[];
  availableMicrophones: MediaDeviceInfo[];
  availableSpeakers: MediaDeviceInfo[];
  selectedCameraId: string;
  selectedMicId: string;
  selectedSpeakerId: string;
  videoQuality: VideoQuality;
  virtualBgMode: VirtualBgMode;
  captionLanguage: string;
  isSpeechRecognitionSupported: boolean;
  onToggleFacingMode: () => void;
  onSelectCamera: (deviceId: string) => void;
  onSelectMic: (deviceId: string) => void;
  onSelectSpeaker: (deviceId: string) => void;
  onChangeVideoQuality: (q: VideoQuality) => void;
  onChangeVirtualBg: (mode: VirtualBgMode) => void;
  onChangeCaptionLanguage: (lang: string) => void;
  onSwitchCameraMode: () => void;
  onUpdateProfile: (name: string, color: string) => void;
  onClose: () => void;
}

const COLOR_OPTIONS = ['#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#10b981', '#06b6d4'];

const CAPTION_LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'ja-JP', label: 'Japanese' },
  { code: 'zh-CN', label: 'Chinese (Mandarin)' }
];

const THEME_OPTIONS: { id: ThemePreference; label: string; swatch: string; desc: string }[] = [
  { id: 'midnight-navy', label: 'Midnight Navy', swatch: '#020617', desc: 'Default futuristic navy' },
  { id: 'obsidian', label: 'Obsidian Dark', swatch: '#050507', desc: 'High-contrast OLED dark' },
  { id: 'light', label: 'Clean Light', swatch: '#f8fafc', desc: 'Daylight studio canvas' }
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  currentUser,
  localStream,
  isVirtualMedia,
  facingMode,
  availableCameras,
  availableMicrophones,
  availableSpeakers,
  selectedCameraId,
  selectedMicId,
  selectedSpeakerId,
  videoQuality,
  virtualBgMode,
  captionLanguage,
  isSpeechRecognitionSupported,
  onToggleFacingMode,
  onSelectCamera,
  onSelectMic,
  onSelectSpeaker,
  onChangeVideoQuality,
  onChangeVirtualBg,
  onChangeCaptionLanguage,
  onSwitchCameraMode,
  onUpdateProfile,
  onClose
}) => {
  const { theme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<'devices' | 'video' | 'audio' | 'appearance'>('devices');
  const [name, setName] = useState(currentUser?.displayName || '');
  const [selectedColor, setSelectedColor] = useState(currentUser?.avatarColor || '#3b82f6');
  const [micTestLevel, setMicTestLevel] = useState(0);
  const [speakerTesting, setSpeakerTesting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Real Web Audio AnalyserNode microphone sensitivity meter
  useEffect(() => {
    if (!localStream || localStream.getAudioTracks().length === 0) {
      setMicTestLevel(0);
      return;
    }

    let audioCtx: AudioContext | null = null;
    let intervalId: number | null = null;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(localStream);
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      intervalId = window.setInterval(() => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        const avg = sum / dataArray.length;
        const normalized = Math.min(100, Math.round((avg / 90) * 100));
        setMicTestLevel(normalized);
      }, 90);
    } catch {
      setMicTestLevel(0);
    }

    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      if (audioCtx) audioCtx.close().catch(() => {});
    };
  }, [localStream]);

  // Play Web Audio test tone to verify speaker output
  const handleTestSpeaker = async () => {
    setSpeakerTesting(true);
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (selectedSpeakerId && typeof (ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> }).setSinkId === 'function') {
        await (ctx as AudioContext & { setSinkId: (id: string) => Promise<void> }).setSinkId(selectedSpeakerId).catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      window.setTimeout(() => {
        ctx.close().catch(() => {});
        setSpeakerTesting(false);
      }, 420);
    } catch {
      setSpeakerTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) {
      onUpdateProfile(name.trim(), selectedColor);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 id="settings-modal-title" className="text-base font-bold">
                Meeting &amp; Device Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Devices, video quality, backgrounds, captions, and theme
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 p-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950/50 shrink-0 overflow-x-auto">
          {[
            { id: 'devices', label: 'Devices' },
            { id: 'video', label: 'Video & Effects' },
            { id: 'audio', label: 'Audio & Captions' },
            { id: 'appearance', label: 'Theme & Profile' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`flex-1 py-2 px-3 text-xs font-semibold rounded-xl transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'devices' && (
            <>
              {/* Camera Device & Orientation */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Camera className="w-4 h-4 text-indigo-500" />
                    <span>Camera Device</span>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleFacingMode}
                    className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow whitespace-nowrap"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Switch to {facingMode === 'user' ? 'Rear' : 'Front'}</span>
                  </button>
                </div>

                <select
                  value={selectedCameraId}
                  onChange={e => onSelectCamera(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Default System Camera</option>
                  {availableCameras.map((cam, idx) => (
                    <option key={cam.deviceId || idx} value={cam.deviceId}>
                      {cam.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Microphone & Live Analyser Meter */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold flex items-center gap-2">
                    <Mic className="w-4 h-4 text-emerald-500" /> Microphone Input
                  </span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> Noise Filter Active
                  </span>
                </div>

                <select
                  value={selectedMicId}
                  onChange={e => onSelectMic(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Default Microphone</option>
                  {availableMicrophones.map((mic, idx) => (
                    <option key={mic.deviceId || idx} value={mic.deviceId}>
                      {mic.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    <span>Live Input Level</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">{micTestLevel}%</span>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-900 h-2.5 rounded-full overflow-hidden border border-slate-300 dark:border-slate-800">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-75"
                      style={{ width: `${micTestLevel}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Speaker Output Selection + Chime Test */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-sky-500" /> Speaker Output
                  </span>
                  <button
                    type="button"
                    onClick={handleTestSpeaker}
                    disabled={speakerTesting}
                    className="px-3 py-1 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    {speakerTesting ? 'Playing Chime...' : 'Test Sound'}
                  </button>
                </div>

                <select
                  value={selectedSpeakerId}
                  onChange={e => onSelectSpeaker(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Default System Speaker</option>
                  {availableSpeakers.map((spk, idx) => (
                    <option key={spk.deviceId || idx} value={spk.deviceId}>
                      {spk.label || `Speaker ${idx + 1}`}
                    </option>
                  ))}
                </select>
                {availableSpeakers.length === 0 && (
                  <p className="text-[11px] text-slate-500">
                    Browser audio output selection uses your system default device when enumeration is restricted.
                  </p>
                )}
              </div>
            </>
          )}

          {activeTab === 'video' && (
            <>
              {/* Video Resolution Quality */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                <p className="text-sm font-semibold">Send Video Quality</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['1080p', '720p', '480p', '360p'] as VideoQuality[]).map(q => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onChangeVideoQuality(q)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                        videoQuality === q
                          ? 'border-indigo-500 bg-indigo-600 text-white shadow'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Lower quality reduces bandwidth usage on slower connections.
                </p>
              </div>

              {/* Virtual Background Presets */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                <p className="text-sm font-semibold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-500" /> Virtual Background
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {VIRTUAL_BG_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onChangeVirtualBg(p.id)}
                      className={`p-2 rounded-xl border text-left transition-all ${
                        virtualBgMode === p.id
                          ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="h-8 rounded-lg mb-1.5" style={{ background: p.previewGradient }} />
                      <p className="text-[11px] font-bold truncate">{p.label}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Virtual Camera Simulator Toggle */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Virtual Camera Simulator</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Useful for testing when no physical camera is connected.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSwitchCameraMode}
                  className="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  {isVirtualMedia ? 'Use Hardware Camera' : 'Use Virtual Stream'}
                </button>
              </div>
            </>
          )}

          {activeTab === 'audio' && (
            <>
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold flex items-center gap-2">
                    <Subtitles className="w-4 h-4 text-indigo-500" /> Live Captions Language
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      isSpeechRecognitionSupported ? 'text-emerald-500' : 'text-amber-500'
                    }`}
                  >
                    {isSpeechRecognitionSupported ? 'Speech API Ready' : 'Not Supported in Browser'}
                  </span>
                </div>

                <select
                  value={captionLanguage}
                  onChange={e => onChangeCaptionLanguage(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {CAPTION_LANGUAGES.map(l => (
                    <option key={l.code} value={l.code}>
                      {l.label} ({l.code})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Live captions use the browser Web Speech API and broadcast your spoken text to other participants when enabled.
                </p>
              </div>

              <div className="p-4 bg-slate-100 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" /> Meeting Keyboard Shortcuts
                </p>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <span><kbd className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded font-mono border border-slate-300 dark:border-slate-700">Space</kbd> Push-to-talk</span>
                  <span><kbd className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded font-mono border border-slate-300 dark:border-slate-700">M</kbd> Toggle mic</span>
                  <span><kbd className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded font-mono border border-slate-300 dark:border-slate-700">V</kbd> Toggle camera</span>
                  <span><kbd className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded font-mono border border-slate-300 dark:border-slate-700">C</kbd> Toggle chat</span>
                  <span><kbd className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded font-mono border border-slate-300 dark:border-slate-700">W</kbd> Toggle whiteboard</span>
                  <span><kbd className="bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded font-mono border border-slate-300 dark:border-slate-700">Esc</kbd> Close modal</span>
                </div>
              </div>
            </>
          )}

          {activeTab === 'appearance' && (
            <>
              {/* Theme Preferences */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                <p className="text-sm font-semibold flex items-center gap-2">
                  <Palette className="w-4 h-4 text-indigo-500" /> Theme Preference
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {THEME_OPTIONS.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTheme(opt.id)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        theme === opt.id
                          ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className="w-4 h-4 rounded-full border border-slate-400"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        <span className="text-xs font-bold">{opt.label}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Profile Name & Avatar Color */}
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold flex items-center gap-1.5 mb-1.5">
                    <UserIcon className="w-3.5 h-3.5 text-indigo-500" /> Display Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold block mb-1.5">Avatar Accent Color</label>
                  <div className="flex items-center gap-2">
                    {COLOR_OPTIONS.map(c => (
                      <button
                        type="button"
                        key={c}
                        onClick={() => setSelectedColor(c)}
                        className={`w-7 h-7 rounded-full border border-slate-500 flex items-center justify-center transition-transform ${
                          selectedColor === c ? 'scale-110 ring-2 ring-indigo-500' : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: c }}
                      >
                        {selectedColor === c && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow transition-colors"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
