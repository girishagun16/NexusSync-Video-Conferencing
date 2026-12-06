export interface User {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarIcon?: string;
  isGuest?: boolean;
}

export interface RoomInfo {
  id: string;
  name: string;
  createdBy: string;
  createdAt: number;
  isPrivate: boolean;
  isLocked?: boolean;
  waitingRoomEnabled?: boolean;
  participantCount: number;
}

export interface PeerUser {
  socketId: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  isHandRaised: boolean;
  isSpeaking?: boolean;
  isHost?: boolean;
  stream?: MediaStream;
}

export interface WaitingParticipant {
  socketId: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  requestedAt: number;
}

export interface EncryptedMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  ciphertext: string; // Base64 AES-GCM
  iv: string; // Base64 IV
  timestamp: number;
  decryptedText?: string;
  isDecrypted?: boolean;
  decryptionFailed?: boolean;
}

export interface SharedFileItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  senderId: string;
  senderName: string;
  timestamp: number;
  encryptedData?: string; // Base64 AES-GCM payload
  iv: string;
  blobUrl?: string;
  isDecrypted?: boolean;
  progress?: number;
}

export type WhiteboardTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rectangle'
  | 'circle'
  | 'text'
  | 'sticky';

export interface WhiteboardElement {
  id: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  points?: { x: number; y: number }[];
  x?: number;
  y?: number;
  widthBox?: number;
  heightBox?: number;
  text?: string;
  opacity?: number;
  userId: string;
  userName: string;
}

export interface PeerCursor {
  socketId: string;
  userId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  lastActive: number;
}

export interface SignalData {
  from: string;
  to: string;
  type: 'offer' | 'answer' | 'candidate';
  payload: any;
}

export interface PollOption {
  id: string;
  text: string;
  votes: string[];
}

export interface MeetingPoll {
  id: string;
  question: string;
  options: PollOption[];
  createdBy: string;
  creatorName: string;
  createdAt: number;
  isOpen: boolean;
}

export interface LiveCaption {
  id: string;
  senderId?: string;
  senderName: string;
  senderColor: string;
  text: string;
  isFinal?: boolean;
  timestamp: number;
}

export type VideoQuality = '1080p' | '720p' | '480p' | '360p';

export type VirtualBgMode =
  | 'none'
  | 'blur'
  | 'deep-space'
  | 'executive-studio'
  | 'aurora-horizon'
  | 'frosted-minimal';

export type ThemePreference = 'midnight-navy' | 'obsidian' | 'light';

export type ConnectionQualityLevel = 'excellent' | 'good' | 'fair' | 'poor';

export interface ConnectionStats {
  quality: ConnectionQualityLevel;
  rttMs: number | null;
  packetLossPct: number | null;
  bitrateKbps: number | null;
}
