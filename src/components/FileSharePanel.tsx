import React, { useState, useEffect, useRef } from 'react';
import { Socket } from 'socket.io-client';
import {
  UploadCloud,
  File,
  Download,
  ShieldCheck,
  Lock,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Archive,
  Code
} from 'lucide-react';
import { SharedFileItem, User } from '../types';
import { encryptBinaryFile, decryptBinaryFile } from '../utils/crypto';
import { useToast } from '../context/ToastContext';

interface FileSharePanelProps {
  socket: Socket | null;
  roomId: string;
  currentUser: User | null;
  roomCryptoKey: CryptoKey | null;
  initialFiles?: SharedFileItem[];
  onClose?: () => void;
}

export const FileSharePanel: React.FC<FileSharePanelProps> = ({
  socket,
  currentUser,
  roomCryptoKey,
  initialFiles = [],
  onClose
}) => {
  const { showToast } = useToast();
  const [files, setFiles] = useState<SharedFileItem[]>(initialFiles);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [dragActive, setDragActive] = useState(false);
  const [decryptingId, setDecryptingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Format bytes
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Icon selector based on mime type
  const getFileIcon = (mimeType: string, filename: string) => {
    if (mimeType.startsWith('image/')) return <ImageIcon className="w-5 h-5 text-emerald-400" />;
    if (mimeType.includes('zip') || mimeType.includes('tar') || mimeType.includes('rar'))
      return <Archive className="w-5 h-5 text-amber-400" />;
    if (mimeType.includes('javascript') || mimeType.includes('typescript') || filename.endsWith('.tsx') || filename.endsWith('.ts'))
      return <Code className="w-5 h-5 text-indigo-400" />;
    if (mimeType.includes('pdf') || mimeType.includes('text/'))
      return <FileText className="w-5 h-5 text-sky-400" />;
    return <File className="w-5 h-5 text-slate-400" />;
  };

  // Socket listener for shared files
  useEffect(() => {
    if (!socket) return;

    const handleFileReceived = (incomingFile: SharedFileItem) => {
      setFiles(prev => {
        if (prev.some(f => f.id === incomingFile.id)) return prev;
        return [incomingFile, ...prev];
      });
    };

    socket.on('file:received', handleFileReceived);
    return () => {
      socket.off('file:received', handleFileReceived);
    };
  }, [socket]);

  // Handle file encryption and upload
  const handleProcessFile = async (file: File) => {
    if (!roomCryptoKey || !currentUser || !socket) {
      showToast({
        title: 'Encryption Key Pending',
        description: 'Wait for the room key to initialize before uploading files.',
        variant: 'warning'
      });
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      showToast({
        title: 'File Too Large',
        description: 'Files are limited to 25MB for encrypted browser transfer.',
        variant: 'error'
      });
      return;
    }

    setIsUploading(true);
    setUploadProgress(20);

    try {
      const buffer = await file.arrayBuffer();
      setUploadProgress(50);

      // Encrypt with AES-GCM-256
      const { encryptedBase64, iv } = await encryptBinaryFile(buffer, roomCryptoKey);
      setUploadProgress(85);

      const fileItem: SharedFileItem = {
        id: 'file_' + Math.random().toString(36).substring(2, 9),
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        senderId: currentUser.id,
        senderName: currentUser.displayName,
        timestamp: Date.now(),
        encryptedData: encryptedBase64,
        iv,
        isDecrypted: true
      };

      // Emit to server
      socket.emit('file:send', fileItem);

      // Local optimistic update
      setFiles(prev => [fileItem, ...prev]);
      setUploadProgress(100);
      setTimeout(() => {
        setIsUploading(false);
        setUploadProgress(0);
      }, 500);
    } catch (err) {
      console.error('Failed to encrypt file', err);
      showToast({
        title: 'Upload Encryption Failed',
        description: 'Could not encrypt file for transfer.',
        variant: 'error'
      });
      setIsUploading(false);
    }
  };

  // Decrypt and trigger download
  const handleDownloadFile = async (item: SharedFileItem) => {
    if (!roomCryptoKey || !item.encryptedData) {
      showToast({
        title: 'Missing Encryption Key',
        description: 'Cannot decrypt file without the room key.',
        variant: 'error'
      });
      return;
    }

    setDecryptingId(item.id);
    try {
      const decryptedBuffer = await decryptBinaryFile(item.encryptedData, item.iv, roomCryptoKey);
      const blob = new Blob([decryptedBuffer], { type: item.mimeType });
      const url = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Decryption failed', err);
      showToast({
        title: 'Decryption Failed',
        description: 'Room passphrase mismatch or corrupted file payload.',
        variant: 'error'
      });
    } finally {
      setDecryptingId(null);
    }
  };

  // Drag and drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleProcessFile(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 border-l border-slate-800 text-slate-100 w-80 lg:w-96 select-text">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/60">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-indigo-500/10 rounded-lg text-indigo-400">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">Encrypted File Sharing</h3>
            <span className="text-[11px] text-emerald-400 flex items-center gap-1 font-mono">
              <Lock className="w-3 h-3" /> AES-256 GCM Shield
            </span>
          </div>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg text-sm"
          >
            ✕
          </button>
        )}
      </div>

      {/* Upload Drop Area */}
      <div className="p-4 border-b border-slate-800">
        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all ${
            dragActive
              ? 'border-indigo-500 bg-indigo-500/10 scale-[0.99]'
              : 'border-slate-700 hover:border-slate-600 bg-slate-950/40 hover:bg-slate-950/60'
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={e => e.target.files?.[0] && handleProcessFile(e.target.files[0])}
            className="hidden"
          />
          <UploadCloud className="w-8 h-8 text-indigo-400 mx-auto mb-2" />
          <p className="text-xs font-medium text-slate-200">
            Click to upload or drag &amp; drop
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Auto-encrypted before upload (up to 25MB)
          </p>
        </div>

        {isUploading && (
          <div className="mt-3">
            <div className="flex justify-between text-[11px] text-indigo-300 mb-1">
              <span>Encrypting &amp; Uploading...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-indigo-500 h-full transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* File List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {files.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500">
            <File className="w-8 h-8 mb-2 text-slate-600" />
            <p className="text-sm font-medium text-slate-400">No files shared yet</p>
            <p className="text-xs mt-1 text-slate-500">
              Files uploaded here are encrypted end-to-end for call participants only.
            </p>
          </div>
        ) : (
          files.map(item => {
            const isMe = item.senderId === currentUser?.id;
            const isDecrypting = decryptingId === item.id;
            return (
              <div
                key={item.id}
                className="p-3 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 rounded-xl transition-all shadow-sm flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <div className="p-2 bg-slate-900 rounded-lg shrink-0">
                    {getFileIcon(item.mimeType, item.name)}
                  </div>
                  <div className="overflow-hidden">
                    <p className="text-xs font-semibold text-slate-200 truncate" title={item.name}>
                      {item.name}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-400">
                      <span>{formatFileSize(item.size)}</span>
                      <span>•</span>
                      <span>{isMe ? 'You' : item.senderName}</span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handleDownloadFile(item)}
                  disabled={isDecrypting}
                  title="Decrypt & Download"
                  className="p-2 bg-indigo-600/80 hover:bg-indigo-600 text-white rounded-lg transition-colors shrink-0 disabled:opacity-50"
                >
                  {isDecrypting ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin block" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Security Footer Notice */}
      <div className="p-3 bg-slate-950/80 border-t border-slate-800 flex items-center gap-2 text-[11px] text-slate-400">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Payload encrypted using Web Crypto AES-GCM</span>
      </div>
    </div>
  );
};
