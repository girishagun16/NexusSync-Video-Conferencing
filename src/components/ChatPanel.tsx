import React, { useState, useEffect, useRef } from 'react';
import { Socket } from 'socket.io-client';
import { Send, Lock, ShieldCheck, Eye, EyeOff, Maximize2, Minimize2, Smile, Sparkles } from 'lucide-react';
import { EncryptedMessage, User } from '../types';
import { encryptTextMessage, decryptTextMessage } from '../utils/crypto';

interface ChatPanelProps {
  socket: Socket | null;
  roomId: string;
  currentUser: User | null;
  roomCryptoKey: CryptoKey | null;
  initialMessages?: EncryptedMessage[];
  onClose?: () => void;
  isFloating?: boolean;
  onToggleFloat?: () => void;
}

const EMOJI_PALETTE = ['👍', '❤️', '👏', '😂', '🔥', '🚀', '🙌', '🎉', '💡', '✅', '👀', '🤔'];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  socket,
  currentUser,
  roomCryptoKey,
  initialMessages = [],
  onClose,
  isFloating = false,
  onToggleFloat
}) => {
  const [messages, setMessages] = useState<EncryptedMessage[]>(initialMessages);
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showRawCipherId, setShowRawCipherId] = useState<string | null>(null);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const decryptMessageItem = async (msg: EncryptedMessage, key: CryptoKey | null): Promise<EncryptedMessage> => {
    if (!key) {
      return { ...msg, decryptedText: '[Encryption Key Pending]', isDecrypted: false };
    }
    try {
      const plaintext = await decryptTextMessage(msg.ciphertext, msg.iv, key);
      return { ...msg, decryptedText: plaintext, isDecrypted: true };
    } catch {
      return { ...msg, decryptedText: 'Decryption failed (Passphrase mismatch)', decryptionFailed: true };
    }
  };

  useEffect(() => {
    if (!roomCryptoKey) return;
    const decryptAll = async () => {
      const updated = await Promise.all(
        messages.map(m => (!m.isDecrypted ? decryptMessageItem(m, roomCryptoKey) : m))
      );
      setMessages(updated);
    };
    decryptAll();
  }, [roomCryptoKey]);

  useEffect(() => {
    if (!socket) return;

    const handleMessageReceived = async (incoming: EncryptedMessage) => {
      const decrypted = await decryptMessageItem(incoming, roomCryptoKey);
      setMessages(prev => {
        if (prev.some(m => m.id === decrypted.id)) return prev;
        return [...prev, decrypted];
      });
    };

    socket.on('chat:received', handleMessageReceived);
    return () => {
      socket.off('chat:received', handleMessageReceived);
    };
  }, [socket, roomCryptoKey]);

  useEffect(() => {
    scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendEncryptedText = async (textToSend: string) => {
    if (!textToSend.trim() || !socket || !currentUser || !roomCryptoKey) return;

    try {
      const { ciphertext, iv } = await encryptTextMessage(textToSend, roomCryptoKey);
      const newMsg: EncryptedMessage = {
        id: 'msg_' + Math.random().toString(36).substring(2, 10),
        senderId: currentUser.id,
        senderName: currentUser.displayName,
        senderColor: currentUser.avatarColor,
        ciphertext,
        iv,
        timestamp: Date.now(),
        decryptedText: textToSend,
        isDecrypted: true
      };

      setMessages(prev => [...prev, newMsg]);
      socket.emit('chat:send', newMsg);
    } catch (err) {
      console.error('Failed to encrypt and send message', err);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const text = inputText.trim();
    setInputText('');
    setShowEmojiPicker(false);
    sendEncryptedText(text);
  };

  const handleInsertEmoji = (emoji: string) => {
    setInputText(prev => prev + emoji);
    setShowEmojiPicker(false);
    inputRef.current?.focus();
  };

  return (
    <div
      className={`flex flex-col bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 select-text ${
        isFloating
          ? 'w-80 sm:w-96 h-[480px] rounded-3xl border shadow-2xl overflow-hidden'
          : 'w-80 lg:w-96 h-full border-l'
      }`}
    >
      {/* Chat Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 shrink-0">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-emerald-500/10 rounded-lg text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">Meeting Chat</h3>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-mono">
              <Lock className="w-3 h-3" /> AES-GCM-256 Encrypted
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {onToggleFloat && (
            <button
              type="button"
              onClick={onToggleFloat}
              title={isFloating ? 'Dock to Sidebar' : 'Pop-out Floating Box'}
              aria-label={isFloating ? 'Dock chat to sidebar' : 'Pop out floating chat'}
              className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg text-xs"
            >
              {isFloating ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat panel"
              className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg text-sm"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-sm">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500">
            <div className="p-3 rounded-2xl bg-indigo-500/10 text-indigo-500 mb-3">
              <Lock className="w-7 h-7" />
            </div>
            <p className="font-semibold text-slate-700 dark:text-slate-300 text-sm">Room Chat is Encrypted</p>
            <p className="text-xs mt-1 text-slate-500 dark:text-slate-400 max-w-xs">
              Messages are encrypted in your browser with the room passphrase before transmission.
            </p>
            <button
              type="button"
              onClick={() => sendEncryptedText('Hello everyone! 👋')}
              className="mt-4 px-3 py-1.5 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" /> Say Hello to the Room
            </button>
          </div>
        ) : (
          messages.map(msg => {
            const isMe = msg.senderId === currentUser?.id;
            return (
              <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group`}>
                <div className="flex items-center gap-1.5 mb-1 px-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: msg.senderColor }} />
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {isMe ? 'You' : msg.senderName}
                  </span>
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                <div
                  className={`relative max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-sm transition-all ${
                    isMe
                      ? 'bg-indigo-600 text-white rounded-tr-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-tl-xs border border-slate-200 dark:border-slate-700/50'
                  }`}
                >
                  <p className="break-words whitespace-pre-wrap select-text leading-relaxed">
                    {msg.decryptedText || '...'}
                  </p>

                  <button
                    type="button"
                    onClick={() => setShowRawCipherId(showRawCipherId === msg.id ? null : msg.id)}
                    title="Inspect AES-GCM Ciphertext & IV"
                    className="absolute -bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 text-[9px] text-slate-500 dark:text-slate-400 flex items-center gap-0.5 hover:text-slate-900 dark:hover:text-white shadow"
                  >
                    {showRawCipherId === msg.id ? <EyeOff className="w-2.5 h-2.5" /> : <Eye className="w-2.5 h-2.5" />}
                    Cipher
                  </button>
                </div>

                {showRawCipherId === msg.id && (
                  <div className="mt-2 p-2 bg-slate-950 border border-slate-700 rounded-lg text-[10px] font-mono text-emerald-400 max-w-[90%] break-all">
                    <p className="text-slate-400 font-semibold mb-0.5">Wire Ciphertext (AES-GCM-256):</p>
                    <p className="text-slate-300">{msg.ciphertext}</p>
                    <p className="text-slate-500 mt-1">IV: {msg.iv}</p>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={scrollBottomRef} />
      </div>

      {/* Emoji Popover */}
      {showEmojiPicker && (
        <div className="mx-3 mb-2 p-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-6 gap-1 shadow-lg">
          {EMOJI_PALETTE.map(em => (
            <button
              key={em}
              type="button"
              onClick={() => handleInsertEmoji(em)}
              className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg text-base transition-transform hover:scale-110"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Input Form */}
      <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 shrink-0">
        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowEmojiPicker(prev => !prev)}
            aria-label="Toggle emoji picker"
            className="p-2 text-slate-400 hover:text-indigo-500 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-colors shrink-0"
          >
            <Smile className="w-4 h-4" />
          </button>
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            placeholder="Type encrypted message..."
            className="flex-1 pl-3 pr-10 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            aria-label="Send message"
            className="p-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
};
