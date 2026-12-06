import React, { useState, useEffect } from 'react';
import { ShieldCheck, Key, Copy, Check, RefreshCw, X } from 'lucide-react';

interface SecurityModalProps {
  roomId: string;
  fingerprint: {
    code: string;
    fingerprintBlocks: string[];
    emojiSeal: string;
  } | null;
  currentPassphrase: string;
  onUpdatePassphrase: (newPassphrase: string) => void;
  onClose: () => void;
}

export const SecurityModal: React.FC<SecurityModalProps> = ({
  roomId,
  fingerprint,
  currentPassphrase,
  onUpdatePassphrase,
  onClose
}) => {
  const [passphraseInput, setPassphraseInput] = useState(currentPassphrase);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyCode = () => {
    if (!fingerprint) return;
    navigator.clipboard.writeText(`${fingerprint.code} ${fingerprint.emojiSeal}`).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleSavePassphrase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphraseInput.trim()) return;
    onUpdatePassphrase(passphraseInput.trim());
    setStatusMsg('Encryption key re-derived for chat & file sharing.');
    window.setTimeout(() => setStatusMsg(''), 3000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-modal-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 id="security-modal-title" className="text-base font-bold">
                Security &amp; Encryption Architecture
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Room {roomId}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security modal"
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Safety Verification Code */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                Key Verification Fingerprint
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Code'}
              </button>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl text-center space-y-2">
              <div className="text-xl sm:text-2xl tracking-widest font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {fingerprint?.code || '•••• •••• •••• ••••'}
              </div>
              <div className="text-xl tracking-widest">{fingerprint?.emojiSeal || '🛡️ 🔒'}</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Compare this fingerprint verbally with peers to verify you share the same AES-GCM-256 key for encrypted chat and file sharing.
              </p>
            </div>
          </div>

          {/* Room Passphrase */}
          <form onSubmit={handleSavePassphrase} className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-indigo-500" /> Chat &amp; File Passphrase
              </label>
              <span className="text-[11px] text-slate-500 font-mono">PBKDF2 SHA-256</span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={passphraseInput}
                onChange={e => setPassphraseInput(e.target.value)}
                placeholder="Enter custom room passphrase..."
                className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Update
              </button>
            </div>

            {statusMsg && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> {statusMsg}
              </p>
            )}
          </form>

          {/* Honest Protocol Breakdown */}
          <div className="p-3.5 bg-slate-100 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 rounded-xl space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Audio/Video Transport:</span>
              <span className="font-mono text-right">WebRTC DTLS-SRTP (Peer-to-Peer)</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Chat &amp; File Payloads:</span>
              <span className="font-mono text-right">Client-Side AES-GCM-256</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Key Derivation:</span>
              <span className="font-mono text-right">PBKDF2-HMAC-SHA256 (100k)</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Note on Whiteboard &amp; Polls:</span>
              <span className="font-mono text-right">TLS / WSS Room State</span>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-semibold rounded-xl transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
