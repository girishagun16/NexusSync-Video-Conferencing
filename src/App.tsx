import React, { useState, useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { Download, Trash2, WifiOff, Subtitles } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast, ToastVariant } from './context/ToastContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastContainer } from './components/ToastContainer';
import { Lobby } from './components/Lobby';
import { MeetingHeader } from './components/MeetingHeader';
import { VideoGrid } from './components/VideoGrid';
import { ControlBar } from './components/ControlBar';
import { Whiteboard } from './components/Whiteboard';
import { ChatPanel } from './components/ChatPanel';
import { FileSharePanel } from './components/FileSharePanel';
import { ParticipantsPanel } from './components/ParticipantsPanel';
import { PollsPanel } from './components/PollsPanel';
import { SecurityModal } from './components/SecurityModal';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';
import { EndCallModal } from './components/EndCallModal';
import { WaitingRoomView } from './components/WaitingRoomView';
import { VirtualBgModal } from './components/VirtualBgModal';
import { useWebRTC } from './hooks/useWebRTC';
import { deriveRoomKey, generateSecurityFingerprint, decryptTextMessage } from './utils/crypto';
import { WhiteboardElement, EncryptedMessage, SharedFileItem, MeetingPoll, VirtualBgMode } from './types';

interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  left: number;
}

function MeetingRoom() {
  const { user, updateProfile } = useAuth();
  const { showToast } = useToast();

  // Meeting states
  const [inMeeting, setInMeeting] = useState(false);
  const [roomId, setRoomId] = useState('nexus-general');
  const [roomName, setRoomName] = useState('Nexus Main Hub');
  const [passphrase, setPassphrase] = useState('nexus-secure-passphrase');
  const [accessGrant, setAccessGrant] = useState<string | null>(null);
  const [roomPassword, setRoomPassword] = useState<string | null>(null);

  // Encryption state
  const [roomCryptoKey, setRoomCryptoKey] = useState<CryptoKey | null>(null);
  const [fingerprint, setFingerprint] = useState<{
    code: string;
    fingerprintBlocks: string[];
    emojiSeal: string;
  } | null>(null);

  // Layout, floating chat & sidebar state
  const [activeSidebar, setActiveSidebar] = useState<'chat' | 'participants' | 'files' | 'whiteboard' | 'polls' | null>(
    null
  );
  const [isChatFloating, setIsChatFloating] = useState(false);
  const [isWhiteboardStage, setIsWhiteboardStage] = useState(false);
  const [pinnedSocketId, setPinnedSocketId] = useState<string | null>(null);

  // Cached state received from room initialization
  const [initialWhiteboard, setInitialWhiteboard] = useState<WhiteboardElement[]>([]);
  const [initialMessages, setInitialMessages] = useState<EncryptedMessage[]>([]);
  const [initialFiles, setInitialFiles] = useState<SharedFileItem[]>([]);
  const [polls, setPolls] = useState<MeetingPoll[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [filesCount, setFilesCount] = useState(0);

  // Floating reactions
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);

  // Modals state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showVirtualBgModal, setShowVirtualBgModal] = useState(false);
  const [showEndCallModal, setShowEndCallModal] = useState(false);

  // Initial preferences from lobby
  const [initMuted, setInitMuted] = useState(false);
  const [initVideoOff, setInitVideoOff] = useState(false);
  const [initFacingMode, setInitFacingMode] = useState<'user' | 'environment'>('user');
  const [initVirtualBgMode, setInitVirtualBgMode] = useState<VirtualBgMode>('none');

  // Socket & state refs for stale-closure safety
  const socketRef = useRef<Socket | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const roomCryptoKeyRef = useRef<CryptoKey | null>(null);
  const activeSidebarRef = useRef(activeSidebar);
  const userRef = useRef(user);
  roomCryptoKeyRef.current = roomCryptoKey;
  activeSidebarRef.current = activeSidebar;
  userRef.current = user;

  const notifyFromHook = useCallback(
    (title: string, description: string, variant: ToastVariant = 'info') => {
      showToast({ title, description, variant });
    },
    [showToast]
  );

  // Perform clean leave
  const performLeaveCleanup = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
      setSocket(null);
    }
    setInMeeting(false);
    setIsWhiteboardStage(false);
    setActiveSidebar(null);
    setIsChatFloating(false);
    setUnreadChatCount(0);
    setShowEndCallModal(false);
    setShowVirtualBgModal(false);
    setAccessGrant(null);
    setRoomPassword(null);
    setPinnedSocketId(null);
    setInitialWhiteboard([]);
    setInitialMessages([]);
    setInitialFiles([]);
    setPolls([]);
    setFilesCount(0);
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const handleRoomExit = useCallback(
    (reason: string, type: 'kicked' | 'rejected' | 'error') => {
      performLeaveCleanup();
      showToast({
        title: type === 'kicked' ? 'Removed from Meeting' : type === 'rejected' ? 'Entry Declined' : 'Room Notice',
        description: reason,
        variant: type === 'error' ? 'warning' : 'error'
      });
    },
    [performLeaveCleanup, showToast]
  );

  // WebRTC Real-Time Media Hook
  const {
    localStream,
    screenStream,
    peers,
    isMuted,
    isVideoOff,
    isScreenSharing,
    isHandRaised,
    isSpeaking,
    isVirtualMedia,
    isHost,
    isLocked,
    waitingRoomEnabled,
    isWaitingRoom,
    waitingQueue,
    facingMode,
    availableCameras,
    availableMicrophones,
    availableSpeakers,
    selectedCameraId,
    selectedMicId,
    selectedSpeakerId,
    videoQuality,
    virtualBgMode,
    isBgCalibrated,
    connectionStatus,
    connectionStats,
    isRecording,
    recordingSeconds,
    isCaptionsEnabled,
    isSpeechRecognitionSupported,
    captionLanguage,
    currentCaptions,
    captionHistory,
    toggleAudio,
    toggleVideo,
    toggleHandRaise,
    startScreenShare,
    stopScreenShare,
    switchCameraMode,
    toggleCameraFacing,
    switchCameraDevice,
    switchMicrophoneDevice,
    switchSpeakerDevice,
    changeVideoQuality,
    changeVirtualBackground,
    calibrateVirtualBackground,
    clearVirtualBgCalibration,
    startRecording,
    stopRecording,
    toggleCaptions,
    changeCaptionLanguage,
    clearCaptions,
    downloadCaptions,
    admitParticipant,
    admitAllParticipants,
    rejectParticipant,
    mutePeer,
    muteAllPeers,
    kickPeer,
    toggleWaitingRoom,
    toggleRoomLock,
    transferHost
  } = useWebRTC({
    socket: inMeeting ? socket : null,
    roomId,
    currentUser: user,
    initialMuted: initMuted,
    initialVideoOff: initVideoOff,
    initialFacingMode: initFacingMode,
    initialVirtualBgMode: initVirtualBgMode,
    accessGrant,
    roomPassword,
    onNotify: notifyFromHook,
    onRoomExit: handleRoomExit
  });

  // Derive encryption key
  const initializeCrypto = useCallback(async (currentRoom: string, currentSecret: string) => {
    try {
      const derived = await deriveRoomKey(currentSecret, currentRoom);
      setRoomCryptoKey(derived);
      const fp = await generateSecurityFingerprint(derived, currentRoom);
      setFingerprint(fp);
    } catch (err) {
      console.error('Failed to derive encryption key', err);
    }
  }, []);

  // Join Room handler
  const handleJoinRoom = useCallback(
    async (
      targetRoomId: string,
      muted: boolean,
      videoOff: boolean,
      customPassphrase: string,
      targetFacingMode: 'user' | 'environment' = 'user',
      options?: {
        accessGrant?: string | null;
        roomPassword?: string | null;
        virtualBgMode?: VirtualBgMode;
      }
    ) => {
      const activePass = customPassphrase || `secret-${targetRoomId}`;
      setRoomId(targetRoomId);
      setRoomName(`Room ${targetRoomId}`);
      setInitMuted(muted);
      setInitVideoOff(videoOff);
      setInitFacingMode(targetFacingMode);
      setInitVirtualBgMode(options?.virtualBgMode || 'none');
      setAccessGrant(options?.accessGrant || null);
      setRoomPassword(options?.roomPassword || null);
      setPassphrase(activePass);

      await initializeCrypto(targetRoomId, activePass);

      const newSocket = io(window.location.origin, {
        transports: ['websocket', 'polling']
      });
      socketRef.current = newSocket;
      setSocket(newSocket);

      newSocket.on('room:init', data => {
        if (data.roomName) setRoomName(data.roomName);
        if (data.whiteboard) setInitialWhiteboard(data.whiteboard);
        if (data.messages) setInitialMessages(data.messages);
        if (data.files) {
          setInitialFiles(data.files);
          setFilesCount(data.files.length);
        }
        if (data.polls) {
          setPolls(data.polls);
        }
      });

      newSocket.on('chat:received', async (incoming: EncryptedMessage) => {
        const isOwnMessage = incoming.senderId === userRef.current?.id;
        if (!isOwnMessage && activeSidebarRef.current !== 'chat') {
          setUnreadChatCount(prev => prev + 1);
          let snippet = 'New encrypted message';
          if (roomCryptoKeyRef.current) {
            try {
              snippet = await decryptTextMessage(incoming.ciphertext, incoming.iv, roomCryptoKeyRef.current);
            } catch {}
          }
          showToast({
            title: incoming.senderName,
            description: snippet.length > 70 ? snippet.slice(0, 70) + '...' : snippet,
            variant: 'info',
            actionLabel: 'Open Chat',
            onAction: () => {
              setActiveSidebar('chat');
              setUnreadChatCount(0);
            }
          });
        }
      });

      newSocket.on('file:received', (fileItem: SharedFileItem) => {
        setFilesCount(prev => prev + 1);
        if (fileItem?.senderId !== userRef.current?.id && activeSidebarRef.current !== 'files') {
          showToast({
            title: 'Encrypted File Shared',
            description: `${fileItem.senderName} shared ${fileItem.name}`,
            variant: 'info',
            actionLabel: 'View Files',
            onAction: () => setActiveSidebar('files')
          });
        }
      });

      newSocket.on('poll:created', (poll: MeetingPoll) => {
        setPolls(prev => [poll, ...prev]);
        if (poll.createdBy !== userRef.current?.id) {
          showToast({
            title: 'New Meeting Poll',
            description: poll.question,
            variant: 'info',
            actionLabel: 'Vote',
            onAction: () => setActiveSidebar('polls')
          });
        }
      });

      newSocket.on('poll:updated', (updated: MeetingPoll) => {
        setPolls(prev => prev.map(p => (p.id === updated.id ? updated : p)));
      });

      newSocket.on('room:ended', (data: { endedBy: string }) => {
        performLeaveCleanup();
        showToast({
          title: 'Meeting Ended',
          description: `The meeting was ended by ${data?.endedBy || 'the host'}.`,
          variant: 'info'
        });
      });

      newSocket.on('peer:reaction-broadcast', (data: { emoji: string; senderName: string }) => {
        const reactionItem: FloatingReaction = {
          id: Math.random().toString(),
          emoji: data.emoji,
          senderName: data.senderName,
          left: 20 + Math.random() * 60
        };
        setFloatingReactions(prev => [...prev, reactionItem]);
        window.setTimeout(() => {
          setFloatingReactions(prev => prev.filter(r => r.id !== reactionItem.id));
        }, 3000);
      });

      window.location.hash = targetRoomId;
      setInMeeting(true);
    },
    [initializeCrypto, performLeaveCleanup, showToast]
  );

  // Check URL hash or query for direct room link or auto-join
  useEffect(() => {
    const hash = window.location.hash.replace('#', '').trim();
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room') || hash;

    if (urlRoom) {
      setRoomId(urlRoom);
      setRoomName(`Room ${urlRoom}`);

      if (params.get('autojoin') === 'true' || params.get('autojoin') === '1') {
        handleJoinRoom(urlRoom, false, false, '');
      }
    }
  }, [handleJoinRoom]);

  // Global meeting shortcuts for Chat (C) and Whiteboard (W)
  useEffect(() => {
    if (!inMeeting || isWaitingRoom) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey) {
        setActiveSidebar(prev => {
          const next = prev === 'chat' ? null : 'chat';
          if (next === 'chat') setUnreadChatCount(0);
          return next;
        });
      } else if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey) {
        setActiveSidebar(prev => (prev === 'whiteboard' ? null : 'whiteboard'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inMeeting, isWaitingRoom]);

  const handleLeaveMeetingOnly = () => {
    if (isRecording) stopRecording();
    performLeaveCleanup();
    showToast({ title: 'Left Meeting', description: 'You have left the meeting.', variant: 'info' });
  };

  const handleEndMeetingForAll = () => {
    if (isRecording) stopRecording();
    if (socketRef.current) {
      socketRef.current.emit('room:end');
    }
    performLeaveCleanup();
    showToast({ title: 'Meeting Closed', description: 'You ended the meeting for all participants.', variant: 'info' });
  };

  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShare();
    } else {
      const res = await startScreenShare();
      if (!res.success && res.reason !== 'cancelled') {
        showToast({
          title: 'Screen Sharing Unavailable',
          description: res.message || 'Could not start screen sharing.',
          variant: 'warning',
          actionLabel: 'Open Whiteboard',
          onAction: () => setIsWhiteboardStage(true)
        });
      }
    }
  };

  const handleToggleSidebar = (sidebar: 'chat' | 'participants' | 'files' | 'whiteboard' | 'polls') => {
    if (activeSidebar === sidebar) {
      setActiveSidebar(null);
    } else {
      setActiveSidebar(sidebar);
      if (sidebar === 'chat') {
        setUnreadChatCount(0);
      }
    }
  };

  const handleToggleRecording = () => {
    if (isRecording) stopRecording();
    else startRecording();
  };

  const handleSendReaction = (emoji: string) => {
    if (socket) {
      socket.emit('peer:reaction', { emoji });
    }
    const reactionItem: FloatingReaction = {
      id: Math.random().toString(),
      emoji,
      senderName: 'You',
      left: 30 + Math.random() * 40
    };
    setFloatingReactions(prev => [...prev, reactionItem]);
    window.setTimeout(() => {
      setFloatingReactions(prev => prev.filter(r => r.id !== reactionItem.id));
    }, 3000);
  };

  const handleUpdatePassphrase = async (newPassphrase: string) => {
    setPassphrase(newPassphrase);
    await initializeCrypto(roomId, newPassphrase);
  };

  // Pre-Meeting Lobby View
  if (!inMeeting) {
    return (
      <>
        <Lobby
          currentUser={user}
          onJoinRoom={handleJoinRoom}
          onOpenAuth={() => setShowAuthModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
        />

        {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
        {showSettingsModal && (
          <SettingsModal
            currentUser={user}
            localStream={localStream}
            isVirtualMedia={isVirtualMedia}
            facingMode={facingMode}
            availableCameras={availableCameras}
            availableMicrophones={availableMicrophones}
            availableSpeakers={availableSpeakers}
            selectedCameraId={selectedCameraId}
            selectedMicId={selectedMicId}
            selectedSpeakerId={selectedSpeakerId}
            videoQuality={videoQuality}
            virtualBgMode={virtualBgMode}
            captionLanguage={captionLanguage}
            isSpeechRecognitionSupported={isSpeechRecognitionSupported}
            onToggleFacingMode={toggleCameraFacing}
            onSelectCamera={switchCameraDevice}
            onSelectMic={switchMicrophoneDevice}
            onSelectSpeaker={switchSpeakerDevice}
            onChangeVideoQuality={changeVideoQuality}
            onChangeVirtualBg={changeVirtualBackground}
            onChangeCaptionLanguage={changeCaptionLanguage}
            onSwitchCameraMode={switchCameraMode}
            onUpdateProfile={updateProfile}
            onClose={() => setShowSettingsModal(false)}
          />
        )}
      </>
    );
  }

  // Waiting Room View
  if (isWaitingRoom) {
    return (
      <WaitingRoomView
        roomId={roomId}
        roomName={roomName}
        currentUser={user}
        localStream={localStream}
        isMuted={isMuted}
        isVideoOff={isVideoOff}
        onToggleAudio={toggleAudio}
        onToggleVideo={toggleVideo}
        onLeave={handleLeaveMeetingOnly}
      />
    );
  }

  // Active Meeting View
  return (
    <div className="flex flex-col h-screen w-screen bg-slate-50 dark:bg-slate-950 overflow-hidden text-slate-900 dark:text-slate-100 select-none">
      {/* Top Header */}
      <MeetingHeader
        roomId={roomId}
        roomName={roomName}
        currentUser={user}
        participantCount={1 + peers.size}
        isHost={isHost}
        isLocked={isLocked}
        waitingRoomEnabled={waitingRoomEnabled}
        connectionStatus={connectionStatus}
        connectionStats={connectionStats}
        onOpenSecurity={() => setShowSecurityModal(true)}
        isWhiteboardStage={isWhiteboardStage}
        onToggleWhiteboardStage={() => setIsWhiteboardStage(prev => !prev)}
        onEndCall={() => setShowEndCallModal(true)}
      />

      {/* Reconnection Banner */}
      {connectionStatus !== 'connected' && (
        <div className="px-4 py-1.5 bg-amber-500/15 border-b border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5" />
          <span>
            {connectionStatus === 'reconnecting'
              ? 'Connection interrupted — attempting to reconnect...'
              : 'Disconnected from signaling server.'}
          </span>
        </div>
      )}

      {/* Main Workspace Stage */}
      <div className="flex-1 flex overflow-hidden relative">
        <div className="flex-1 flex flex-col overflow-hidden relative h-full">
          {isWhiteboardStage ? (
            <div className="flex-1 flex flex-col lg:flex-row h-full p-2 sm:p-3 gap-2 sm:gap-3">
              <div className="flex-1 h-full min-h-[360px]">
                <Whiteboard
                  socket={socket}
                  roomId={roomId}
                  currentUser={user}
                  initialElements={initialWhiteboard}
                  isStageMode={true}
                  onClose={() => setIsWhiteboardStage(false)}
                />
              </div>

              <div className="lg:w-64 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto shrink-0 p-1">
                <VideoGrid
                  localStream={localStream}
                  screenStream={screenStream}
                  currentUser={user}
                  roomId={roomId}
                  peers={peers}
                  isMuted={isMuted}
                  isVideoOff={isVideoOff}
                  isScreenSharing={isScreenSharing}
                  isHandRaised={isHandRaised}
                  isSpeaking={isSpeaking}
                  isHost={isHost}
                  speakerId={selectedSpeakerId}
                  pinnedSocketId={pinnedSocketId}
                  onTogglePin={setPinnedSocketId}
                />
              </div>
            </div>
          ) : (
            <VideoGrid
              localStream={localStream}
              screenStream={screenStream}
              currentUser={user}
              roomId={roomId}
              peers={peers}
              isMuted={isMuted}
              isVideoOff={isVideoOff}
              isScreenSharing={isScreenSharing}
              isHandRaised={isHandRaised}
              isSpeaking={isSpeaking}
              isHost={isHost}
              speakerId={selectedSpeakerId}
              pinnedSocketId={pinnedSocketId}
              onTogglePin={setPinnedSocketId}
            />
          )}

          {/* Live Captions / Speech Subtitles Bar */}
          {(isCaptionsEnabled || currentCaptions.length > 0) && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-2xl w-full px-4">
              <div className="bg-slate-950/90 backdrop-blur-md border border-slate-700/70 px-3.5 py-2.5 rounded-2xl shadow-2xl space-y-1.5 text-white">
                <div className="flex items-center justify-between text-[10px] text-slate-400 border-b border-slate-800 pb-1">
                  <span className="flex items-center gap-1.5 font-semibold text-indigo-300">
                    <Subtitles className="w-3 h-3" /> Live Captions ({captionLanguage})
                  </span>
                  <div className="flex items-center gap-2">
                    {captionHistory.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={downloadCaptions}
                          className="hover:text-white flex items-center gap-1"
                          title="Download Transcript"
                        >
                          <Download className="w-3 h-3" /> Save
                        </button>
                        <button
                          type="button"
                          onClick={clearCaptions}
                          className="hover:text-rose-400 flex items-center gap-1"
                          title="Clear Captions"
                        >
                          <Trash2 className="w-3 h-3" /> Clear
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {currentCaptions.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-0.5">
                    Listening for speech... Speak clearly into your microphone.
                  </p>
                ) : (
                  currentCaptions.slice(0, 2).map(c => (
                    <p key={c.id} className="text-xs sm:text-sm text-slate-100 font-medium text-center">
                      <span className="font-bold mr-1.5" style={{ color: c.senderColor }}>
                        {c.senderName}:
                      </span>
                      {c.text}
                    </p>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Floating Reactions Overlay */}
          <div className="absolute inset-0 pointer-events-none z-40 overflow-hidden">
            {floatingReactions.map(reaction => (
              <div
                key={reaction.id}
                className="absolute bottom-16 animate-float-up flex flex-col items-center"
                style={{ left: `${reaction.left}%` }}
              >
                <span className="text-3xl sm:text-4xl filter drop-shadow-lg">{reaction.emoji}</span>
                <span className="text-[10px] bg-slate-900/80 text-white px-1.5 py-0.5 rounded shadow mt-1">
                  {reaction.senderName}
                </span>
              </div>
            ))}
          </div>

          {/* Floating Chat Pop-Out */}
          {isChatFloating && activeSidebar === 'chat' && (
            <div className="absolute bottom-4 right-4 z-40">
              <ChatPanel
                socket={socket}
                roomId={roomId}
                currentUser={user}
                roomCryptoKey={roomCryptoKey}
                initialMessages={initialMessages}
                isFloating={true}
                onToggleFloat={() => setIsChatFloating(false)}
                onClose={() => setActiveSidebar(null)}
              />
            </div>
          )}
        </div>

        {/* Right Collapsible Collaboration Sidebars */}
        {activeSidebar === 'whiteboard' && (
          <div className="w-80 lg:w-96 h-full p-2 bg-slate-100 dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 shrink-0">
            <Whiteboard
              socket={socket}
              roomId={roomId}
              currentUser={user}
              initialElements={initialWhiteboard}
              onClose={() => setActiveSidebar(null)}
            />
          </div>
        )}

        {activeSidebar === 'chat' && !isChatFloating && (
          <div className="shrink-0 h-full">
            <ChatPanel
              socket={socket}
              roomId={roomId}
              currentUser={user}
              roomCryptoKey={roomCryptoKey}
              initialMessages={initialMessages}
              isFloating={false}
              onToggleFloat={() => setIsChatFloating(true)}
              onClose={() => setActiveSidebar(null)}
            />
          </div>
        )}

        {activeSidebar === 'files' && (
          <div className="shrink-0 h-full">
            <FileSharePanel
              socket={socket}
              roomId={roomId}
              currentUser={user}
              roomCryptoKey={roomCryptoKey}
              initialFiles={initialFiles}
              onClose={() => setActiveSidebar(null)}
            />
          </div>
        )}

        {activeSidebar === 'polls' && (
          <div className="shrink-0 h-full">
            <PollsPanel
              socket={socket}
              currentUser={user}
              polls={polls}
              onClose={() => setActiveSidebar(null)}
            />
          </div>
        )}

        {activeSidebar === 'participants' && (
          <div className="shrink-0 h-full">
            <ParticipantsPanel
              currentUser={user}
              peers={peers}
              isMuted={isMuted}
              isVideoOff={isVideoOff}
              isScreenSharing={isScreenSharing}
              isHandRaised={isHandRaised}
              isSpeaking={isSpeaking}
              isHost={isHost}
              isLocked={isLocked}
              waitingRoomEnabled={waitingRoomEnabled}
              waitingQueue={waitingQueue}
              pinnedSocketId={pinnedSocketId}
              onPin={setPinnedSocketId}
              onAdmitParticipant={admitParticipant}
              onAdmitAll={admitAllParticipants}
              onRejectParticipant={rejectParticipant}
              onMutePeer={mutePeer}
              onMuteAll={muteAllPeers}
              onKickPeer={kickPeer}
              onToggleWaitingRoom={toggleWaitingRoom}
              onToggleLock={toggleRoomLock}
              onTransferHost={transferHost}
              onClose={() => setActiveSidebar(null)}
            />
          </div>
        )}
      </div>

      {/* Bottom Meeting Controls */}
      <ControlBar
        isMuted={isMuted}
        isVideoOff={isVideoOff}
        isScreenSharing={isScreenSharing}
        isHandRaised={isHandRaised}
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        isCaptionsEnabled={isCaptionsEnabled}
        virtualBgMode={virtualBgMode}
        activeSidebar={activeSidebar}
        unreadChatCount={unreadChatCount}
        participantCount={1 + peers.size}
        waitingCount={isHost ? waitingQueue.length : 0}
        filesCount={filesCount}
        pollsCount={polls.length}
        onToggleAudio={toggleAudio}
        onToggleVideo={toggleVideo}
        onToggleCameraFacing={toggleCameraFacing}
        onToggleScreenShare={handleToggleScreenShare}
        onOpenVirtualBg={() => setShowVirtualBgModal(true)}
        onToggleHandRaise={toggleHandRaise}
        onToggleRecording={handleToggleRecording}
        onToggleCaptions={toggleCaptions}
        onToggleSidebar={handleToggleSidebar}
        onOpenSettings={() => setShowSettingsModal(true)}
        onSendReaction={handleSendReaction}
        onLeaveCall={() => setShowEndCallModal(true)}
      />

      {/* Modals */}
      <EndCallModal
        isOpen={showEndCallModal}
        isHost={isHost}
        onLeaveOnly={handleLeaveMeetingOnly}
        onEndForAll={handleEndMeetingForAll}
        onCancel={() => setShowEndCallModal(false)}
      />

      {showVirtualBgModal && (
        <VirtualBgModal
          stream={localStream}
          currentMode={virtualBgMode}
          isCalibrated={isBgCalibrated}
          onSelectMode={changeVirtualBackground}
          onCalibrate={calibrateVirtualBackground}
          onClearCalibration={clearVirtualBgCalibration}
          onClose={() => setShowVirtualBgModal(false)}
        />
      )}

      {showSecurityModal && (
        <SecurityModal
          roomId={roomId}
          fingerprint={fingerprint}
          currentPassphrase={passphrase}
          onUpdatePassphrase={handleUpdatePassphrase}
          onClose={() => setShowSecurityModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          currentUser={user}
          localStream={localStream}
          isVirtualMedia={isVirtualMedia}
          facingMode={facingMode}
          availableCameras={availableCameras}
          availableMicrophones={availableMicrophones}
          availableSpeakers={availableSpeakers}
          selectedCameraId={selectedCameraId}
          selectedMicId={selectedMicId}
          selectedSpeakerId={selectedSpeakerId}
          videoQuality={videoQuality}
          virtualBgMode={virtualBgMode}
          captionLanguage={captionLanguage}
          isSpeechRecognitionSupported={isSpeechRecognitionSupported}
          onToggleFacingMode={toggleCameraFacing}
          onSelectCamera={switchCameraDevice}
          onSelectMic={switchMicrophoneDevice}
          onSelectSpeaker={switchSpeakerDevice}
          onChangeVideoQuality={changeVideoQuality}
          onChangeVirtualBg={changeVirtualBackground}
          onChangeCaptionLanguage={changeCaptionLanguage}
          onSwitchCameraMode={switchCameraMode}
          onUpdateProfile={updateProfile}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MeetingRoom />
          <ToastContainer />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
