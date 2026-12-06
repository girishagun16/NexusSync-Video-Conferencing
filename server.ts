import express, { Request, Response } from 'express';
import http from 'http';
import { Server, Socket } from 'socket.io';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 50 * 1024 * 1024 // 50MB for encrypted file payloads
});

app.use(express.json({ limit: '50mb' }));

// In-Memory Database
interface DBUser {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  salt: string;
  avatarColor: string;
  createdAt: number;
}

interface ParticipantRecord {
  socketId: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  isHandRaised: boolean;
  isHost: boolean;
}

interface WaitingRecord {
  socketId: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  requestedAt: number;
  mediaState?: {
    isMuted?: boolean;
    isVideoOff?: boolean;
    isScreenSharing?: boolean;
  };
}

interface RoomRecord {
  id: string;
  name: string;
  createdBy: string;
  createdAt: number;
  isPrivate: boolean;
  isLocked: boolean;
  waitingRoomEnabled: boolean;
  passwordHash?: string;
  passwordSalt?: string;
  hostUserId: string | null;
  hostSocketId: string | null;
  admittedUserIds: Set<string>;
  accessGrants: Set<string>;
  participants: Map<string, ParticipantRecord>;
  waitingQueue: Map<string, WaitingRecord>;
}

const users = new Map<string, DBUser>(); // username -> DBUser
const sessions = new Map<string, string>(); // token -> userId
const rooms = new Map<string, RoomRecord>(); // roomId -> RoomRecord
const roomWhiteboards = new Map<string, any[]>(); // roomId -> WhiteboardElement[]
const roomMessages = new Map<string, any[]>(); // roomId -> EncryptedMessage[]
const roomFiles = new Map<string, any[]>(); // roomId -> SharedFileItem[]
const roomPolls = new Map<string, any[]>(); // roomId -> MeetingPoll[]

// Secure scrypt password hashing helpers
function hashSecret(secret: string, salt: string): string {
  return crypto.scryptSync(secret, salt, 64).toString('hex');
}

function verifySecret(secret: string, salt: string, expectedHash: string): boolean {
  const actualBuf = Buffer.from(hashSecret(secret, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function generateMeetingId(): string {
  const bytes = crypto.randomBytes(4).toString('hex');
  return `nx-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}`;
}

// Seed default public conference hub
rooms.set('nexus-general', {
  id: 'nexus-general',
  name: 'Nexus Main Hub',
  createdBy: 'NexusSync',
  createdAt: Date.now(),
  isPrivate: false,
  isLocked: false,
  waitingRoomEnabled: false,
  hostUserId: null,
  hostSocketId: null,
  admittedUserIds: new Set(),
  accessGrants: new Set(),
  participants: new Map(),
  waitingQueue: new Map()
});
roomWhiteboards.set('nexus-general', []);
roomMessages.set('nexus-general', []);
roomFiles.set('nexus-general', []);
roomPolls.set('nexus-general', []);

function getUserFromToken(req: Request): DBUser | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.substring(7).trim();
  const userId = sessions.get(token);
  if (!userId) return null;
  for (const u of users.values()) {
    if (u.id === userId) return u;
  }
  return null;
}

// Auth API Routes
app.post('/api/auth/register', (req: Request, res: Response) => {
  const { username, password, displayName, avatarColor } = req.body ?? {};
  if (
    typeof username !== 'string' ||
    typeof password !== 'string' ||
    typeof displayName !== 'string' ||
    !username.trim() ||
    password.length < 6 ||
    !displayName.trim()
  ) {
    return res.status(400).json({
      error: 'Valid username, display name, and password (min 6 chars) are required'
    });
  }

  const cleanUsername = username.trim().toLowerCase().slice(0, 32);
  if (users.has(cleanUsername)) {
    return res.status(400).json({ error: 'Username is already taken' });
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashSecret(password, salt);
  const userId = 'usr_' + crypto.randomUUID().slice(0, 8);

  const newUser: DBUser = {
    id: userId,
    username: cleanUsername,
    displayName: displayName.trim().slice(0, 40),
    passwordHash,
    salt,
    avatarColor: typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor) ? avatarColor : '#6366f1',
    createdAt: Date.now()
  };

  users.set(cleanUsername, newUser);
  const token = crypto.randomUUID();
  sessions.set(token, userId);

  return res.json({
    token,
    user: {
      id: newUser.id,
      username: newUser.username,
      displayName: newUser.displayName,
      avatarColor: newUser.avatarColor,
      isGuest: false
    }
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  const cleanUsername = username.trim().toLowerCase();
  const user = users.get(cleanUsername);
  if (!user || !verifySecret(password, user.salt, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const token = crypto.randomUUID();
  sessions.set(token, user.id);

  return res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      isGuest: false
    }
  });
});

app.post('/api/auth/guest', (req: Request, res: Response) => {
  const { displayName, avatarColor } = req.body ?? {};
  const rawName = typeof displayName === 'string' && displayName.trim()
    ? displayName.trim().slice(0, 40)
    : 'Guest-' + Math.floor(1000 + Math.random() * 9000);
  const guestId = 'gst_' + crypto.randomUUID().slice(0, 8);
  const token = 'guest_token_' + crypto.randomUUID();

  return res.json({
    token,
    user: {
      id: guestId,
      username: 'guest_' + guestId.slice(4),
      displayName: rawName,
      avatarColor: typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor) ? avatarColor : '#10b981',
      isGuest: true
    }
  });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const user = getUserFromToken(req);
  if (!user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  return res.json({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      isGuest: false
    }
  });
});

// Room Management API Routes
app.get('/api/rooms/list', (_req: Request, res: Response) => {
  const list = Array.from(rooms.values()).map(r => ({
    id: r.id,
    name: r.name,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
    isPrivate: r.isPrivate,
    isLocked: r.isLocked,
    waitingRoomEnabled: r.waitingRoomEnabled,
    participantCount: r.participants.size
  }));
  return res.json({ rooms: list });
});

app.get('/api/rooms/:id/info', (req: Request, res: Response) => {
  const cleanId = sanitizeRoomId(req.params.id);
  const room = rooms.get(cleanId);
  if (!room) {
    return res.json({ exists: false, id: cleanId });
  }
  return res.json({
    exists: true,
    id: room.id,
    name: room.name,
    isPrivate: room.isPrivate,
    isLocked: room.isLocked,
    waitingRoomEnabled: room.waitingRoomEnabled,
    participantCount: room.participants.size
  });
});

app.post('/api/rooms/generate-id', (_req: Request, res: Response) => {
  let candidate = generateMeetingId();
  while (rooms.has(candidate)) {
    candidate = generateMeetingId();
  }
  return res.json({ roomId: candidate });
});

app.post('/api/rooms/create', (req: Request, res: Response) => {
  const { name, roomId, isPrivate, password, waitingRoomEnabled, createdBy, hostUserId } = req.body ?? {};
  const cleanId = sanitizeRoomId(roomId) || generateMeetingId();

  if (rooms.has(cleanId)) {
    return res.status(400).json({ error: 'Room ID already exists. Try joining or choose another.' });
  }

  let passwordHash: string | undefined;
  let passwordSalt: string | undefined;
  if (isPrivate) {
    if (typeof password !== 'string' || password.trim().length < 2) {
      return res.status(400).json({ error: 'Private rooms require a meeting password (min 2 chars).' });
    }
    passwordSalt = crypto.randomBytes(16).toString('hex');
    passwordHash = hashSecret(password.trim(), passwordSalt);
  }

  const accessGrant = crypto.randomUUID();
  const newRoom: RoomRecord = {
    id: cleanId,
    name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : `Meeting ${cleanId}`,
    createdBy: typeof createdBy === 'string' && createdBy.trim() ? createdBy.trim().slice(0, 40) : 'Host',
    createdAt: Date.now(),
    isPrivate: Boolean(isPrivate),
    isLocked: false,
    waitingRoomEnabled: Boolean(waitingRoomEnabled),
    passwordHash,
    passwordSalt,
    hostUserId: typeof hostUserId === 'string' ? hostUserId : null,
    hostSocketId: null,
    admittedUserIds: new Set(typeof hostUserId === 'string' ? [hostUserId] : []),
    accessGrants: new Set([accessGrant]),
    participants: new Map(),
    waitingQueue: new Map()
  };

  rooms.set(cleanId, newRoom);
  roomWhiteboards.set(cleanId, []);
  roomMessages.set(cleanId, []);
  roomFiles.set(cleanId, []);
  roomPolls.set(cleanId, []);

  return res.json({
    accessGrant,
    room: {
      id: newRoom.id,
      name: newRoom.name,
      createdBy: newRoom.createdBy,
      createdAt: newRoom.createdAt,
      isPrivate: newRoom.isPrivate,
      isLocked: newRoom.isLocked,
      waitingRoomEnabled: newRoom.waitingRoomEnabled,
      participantCount: 0
    }
  });
});

app.post('/api/rooms/:id/verify-password', (req: Request, res: Response) => {
  const cleanId = sanitizeRoomId(req.params.id);
  const { password } = req.body ?? {};
  const room = rooms.get(cleanId);

  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }

  if (!room.isPrivate || !room.passwordHash || !room.passwordSalt) {
    const grant = crypto.randomUUID();
    room.accessGrants.add(grant);
    return res.json({ valid: true, accessGrant: grant });
  }

  if (typeof password === 'string' && verifySecret(password.trim(), room.passwordSalt, room.passwordHash)) {
    const grant = crypto.randomUUID();
    room.accessGrants.add(grant);
    return res.json({ valid: true, accessGrant: grant });
  }

  return res.status(403).json({ valid: false, error: 'Incorrect room password' });
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: Date.now(), activeRooms: rooms.size });
});

// Helper to admit a socket into a room
function admitSocketToRoom(
  targetSocket: Socket,
  room: RoomRecord,
  participant: ParticipantRecord
) {
  targetSocket.join(room.id);
  const existingParticipants = Array.from(room.participants.values());
  room.participants.set(targetSocket.id, participant);
  room.admittedUserIds.add(participant.userId);

  targetSocket.emit('room:init', {
    roomId: room.id,
    roomName: room.name,
    selfSocketId: targetSocket.id,
    isHost: participant.isHost,
    hostSocketId: room.hostSocketId,
    isLocked: room.isLocked,
    waitingRoomEnabled: room.waitingRoomEnabled,
    waitingQueue: participant.isHost ? Array.from(room.waitingQueue.values()) : [],
    participants: existingParticipants,
    whiteboard: roomWhiteboards.get(room.id) || [],
    messages: (roomMessages.get(room.id) || []).slice(-100),
    files: (roomFiles.get(room.id) || []).slice(-50),
    polls: roomPolls.get(room.id) || []
  });

  targetSocket.to(room.id).emit('room:peer-joined', participant);
}

// Socket.IO Real-Time Engine
io.on('connection', (socket: Socket) => {
  let currentRoomId: string | null = null;
  let currentUserData: any = null;

  // Join Room
  socket.on('room:join', ({ roomId, user, mediaState, accessGrant, roomPassword }) => {
    const cleanId = sanitizeRoomId(roomId);
    if (!cleanId || !user || typeof user.id !== 'string' || typeof user.displayName !== 'string') {
      socket.emit('room:error', { code: 'INVALID_REQUEST', message: 'Invalid room or user information.' });
      return;
    }

    currentRoomId = cleanId;
    currentUserData = user;

    // Ensure room exists (create ad-hoc public room if direct URL join)
    if (!rooms.has(cleanId)) {
      rooms.set(cleanId, {
        id: cleanId,
        name: `Room ${cleanId}`,
        createdBy: user.displayName,
        createdAt: Date.now(),
        isPrivate: false,
        isLocked: false,
        waitingRoomEnabled: false,
        hostUserId: user.id,
        hostSocketId: socket.id,
        admittedUserIds: new Set([user.id]),
        accessGrants: new Set(),
        participants: new Map(),
        waitingQueue: new Map()
      });
      roomWhiteboards.set(cleanId, []);
      roomMessages.set(cleanId, []);
      roomFiles.set(cleanId, []);
      roomPolls.set(cleanId, []);
    }

    const room = rooms.get(cleanId)!;

    // Check private room password / access grant
    if (room.isPrivate && room.passwordHash && room.passwordSalt && user.id !== room.hostUserId) {
      const hasGrant = typeof accessGrant === 'string' && room.accessGrants.has(accessGrant);
      const validPass = typeof roomPassword === 'string' && verifySecret(roomPassword.trim(), room.passwordSalt, room.passwordHash);
      if (!hasGrant && !validPass) {
        socket.emit('room:error', { code: 'PASSWORD_REQUIRED', message: 'This private meeting requires a valid password.' });
        currentRoomId = null;
        return;
      }
    }

    // Assign host if room has no active host
    if (!room.hostSocketId || !room.participants.has(room.hostSocketId)) {
      if (!room.hostUserId || room.participants.size === 0) {
        room.hostUserId = user.id;
        room.hostSocketId = socket.id;
      } else if (user.id === room.hostUserId) {
        room.hostSocketId = socket.id;
      }
    }

    const isHost = user.id === room.hostUserId || socket.id === room.hostSocketId;
    if (isHost) {
      room.hostSocketId = socket.id;
    }

    // Check room lock for non-hosts
    if (room.isLocked && !isHost) {
      socket.emit('room:error', { code: 'ROOM_LOCKED', message: 'This meeting is locked by the host.' });
      currentRoomId = null;
      return;
    }

    // Check waiting room for non-hosts
    if (room.waitingRoomEnabled && !isHost && !room.admittedUserIds.has(user.id)) {
      const waitingEntry: WaitingRecord = {
        socketId: socket.id,
        userId: user.id,
        displayName: user.displayName,
        avatarColor: user.avatarColor || '#3b82f6',
        requestedAt: Date.now(),
        mediaState
      };
      room.waitingQueue.set(socket.id, waitingEntry);

      socket.emit('room:waiting', {
        roomId: room.id,
        roomName: room.name
      });

      if (room.hostSocketId) {
        io.to(room.hostSocketId).emit('host:waiting-updated', Array.from(room.waitingQueue.values()));
      }
      return;
    }

    const participant: ParticipantRecord = {
      socketId: socket.id,
      userId: user.id,
      displayName: user.displayName,
      avatarColor: user.avatarColor || '#3b82f6',
      isMuted: Boolean(mediaState?.isMuted),
      isVideoOff: Boolean(mediaState?.isVideoOff),
      isScreenSharing: Boolean(mediaState?.isScreenSharing),
      isHandRaised: false,
      isHost
    };

    admitSocketToRoom(socket, room, participant);
  });

  // Host Controls: Admit Waiting User
  socket.on('host:admit', ({ targetSocketId }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    const waiting = room.waitingQueue.get(targetSocketId);
    if (!waiting) return;
    room.waitingQueue.delete(targetSocketId);

    const targetSocket = io.sockets.sockets.get(targetSocketId);
    if (targetSocket) {
      const participant: ParticipantRecord = {
        socketId: targetSocketId,
        userId: waiting.userId,
        displayName: waiting.displayName,
        avatarColor: waiting.avatarColor,
        isMuted: Boolean(waiting.mediaState?.isMuted),
        isVideoOff: Boolean(waiting.mediaState?.isVideoOff),
        isScreenSharing: Boolean(waiting.mediaState?.isScreenSharing),
        isHandRaised: false,
        isHost: false
      };
      targetSocket.emit('room:admitted');
      admitSocketToRoom(targetSocket, room, participant);
    }

    io.to(room.hostSocketId).emit('host:waiting-updated', Array.from(room.waitingQueue.values()));
  });

  // Host Controls: Admit All
  socket.on('host:admit-all', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    for (const [targetSocketId, waiting] of room.waitingQueue.entries()) {
      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        const participant: ParticipantRecord = {
          socketId: targetSocketId,
          userId: waiting.userId,
          displayName: waiting.displayName,
          avatarColor: waiting.avatarColor,
          isMuted: Boolean(waiting.mediaState?.isMuted),
          isVideoOff: Boolean(waiting.mediaState?.isVideoOff),
          isScreenSharing: Boolean(waiting.mediaState?.isScreenSharing),
          isHandRaised: false,
          isHost: false
        };
        targetSocket.emit('room:admitted');
        admitSocketToRoom(targetSocket, room, participant);
      }
    }
    room.waitingQueue.clear();
    io.to(room.hostSocketId).emit('host:waiting-updated', []);
  });

  // Host Controls: Reject Waiting User
  socket.on('host:reject', ({ targetSocketId }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    if (room.waitingQueue.has(targetSocketId)) {
      room.waitingQueue.delete(targetSocketId);
      io.to(targetSocketId).emit('room:rejected', {
        message: 'The host declined your request to join this meeting.'
      });
      io.to(room.hostSocketId).emit('host:waiting-updated', Array.from(room.waitingQueue.values()));
    }
  });

  // Host Controls: Mute Specific Peer
  socket.on('host:mute-peer', ({ targetSocketId }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    const target = room.participants.get(targetSocketId);
    if (target) {
      target.isMuted = true;
      io.to(targetSocketId).emit('peer:force-mute', { by: currentUserData?.displayName || 'Host' });
      io.to(currentRoomId).emit('peer:media-updated', { socketId: targetSocketId, isMuted: true });
    }
  });

  // Host Controls: Mute All Peers
  socket.on('host:mute-all', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    for (const [sid, p] of room.participants.entries()) {
      if (sid !== socket.id) {
        p.isMuted = true;
        io.to(sid).emit('peer:force-mute', { by: currentUserData?.displayName || 'Host' });
        io.to(currentRoomId).emit('peer:media-updated', { socketId: sid, isMuted: true });
      }
    }
  });

  // Host Controls: Remove / Kick Peer
  socket.on('host:kick-peer', ({ targetSocketId }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id || targetSocketId === socket.id) return;

    if (room.participants.has(targetSocketId)) {
      room.participants.delete(targetSocketId);
      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(currentRoomId);
        targetSocket.emit('room:kicked', { by: currentUserData?.displayName || 'Host' });
      }
      io.to(currentRoomId).emit('room:peer-left', { socketId: targetSocketId });
    }
  });

  // Host Controls: Toggle Waiting Room
  socket.on('host:toggle-waiting-room', ({ enabled }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    room.waitingRoomEnabled = Boolean(enabled);
    io.to(currentRoomId).emit('room:settings-updated', {
      waitingRoomEnabled: room.waitingRoomEnabled,
      isLocked: room.isLocked
    });
  });

  // Host Controls: Lock / Unlock Room
  socket.on('host:toggle-lock', ({ locked }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    room.isLocked = Boolean(locked);
    io.to(currentRoomId).emit('room:settings-updated', {
      waitingRoomEnabled: room.waitingRoomEnabled,
      isLocked: room.isLocked
    });
  });

  // Host Controls: Transfer Host
  socket.on('host:transfer-host', ({ targetSocketId }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostSocketId !== socket.id) return;

    const target = room.participants.get(targetSocketId);
    const currentHost = room.participants.get(socket.id);
    if (target && currentHost) {
      currentHost.isHost = false;
      target.isHost = true;
      room.hostSocketId = targetSocketId;
      room.hostUserId = target.userId;

      io.to(currentRoomId).emit('room:host-changed', {
        newHostSocketId: targetSocketId,
        newHostName: target.displayName
      });
      io.to(targetSocketId).emit('host:waiting-updated', Array.from(room.waitingQueue.values()));
    }
  });

  // WebRTC Mesh Signaling Relay
  socket.on('signal:relay', ({ to, signal }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    io.to(to).emit('signal:received', {
      from: socket.id,
      signal
    });
  });

  // Meeting Poll Creation
  socket.on('poll:create', (poll) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    const currentList = roomPolls.get(currentRoomId) || [];
    currentList.push(poll);
    roomPolls.set(currentRoomId, currentList);
    io.to(currentRoomId).emit('poll:created', poll);
  });

  // Meeting Poll Vote
  socket.on('poll:vote', ({ pollId, optionId, userId }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    const currentList = roomPolls.get(currentRoomId) || [];
    const poll = currentList.find(p => p.id === pollId);
    if (poll) {
      poll.options.forEach((opt: any) => {
        opt.votes = opt.votes.filter((uid: string) => uid !== userId);
        if (opt.id === optionId) {
          opt.votes.push(userId);
        }
      });
      io.to(currentRoomId).emit('poll:updated', poll);
    }
  });

  // Live Speech Subtitles / Captions Relay
  socket.on('caption:send', (captionData) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    socket.to(currentRoomId).emit('caption:received', captionData);
  });

  // Media state update (audio/video/screen)
  socket.on('media:state-update', (updatedState) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (room && room.participants.has(socket.id)) {
      const p = room.participants.get(socket.id)!;
      if (typeof updatedState.isMuted === 'boolean') p.isMuted = updatedState.isMuted;
      if (typeof updatedState.isVideoOff === 'boolean') p.isVideoOff = updatedState.isVideoOff;
      if (typeof updatedState.isScreenSharing === 'boolean') p.isScreenSharing = updatedState.isScreenSharing;
      socket.to(currentRoomId).emit('peer:media-updated', {
        socketId: socket.id,
        isMuted: p.isMuted,
        isVideoOff: p.isVideoOff,
        isScreenSharing: p.isScreenSharing
      });
    }
  });

  // Encrypted Chat Relay
  socket.on('chat:send', (encryptedMessage) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    const history = roomMessages.get(currentRoomId) || [];
    history.push(encryptedMessage);
    if (history.length > 200) history.shift();
    roomMessages.set(currentRoomId, history);

    io.to(currentRoomId).emit('chat:received', encryptedMessage);
  });

  // Encrypted File Share Relay
  socket.on('file:send', (fileItem) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    const files = roomFiles.get(currentRoomId) || [];
    files.push(fileItem);
    if (files.length > 100) files.shift();
    roomFiles.set(currentRoomId, files);

    io.to(currentRoomId).emit('file:received', fileItem);
  });

  // Whiteboard Actions (Server-authoritative state)
  socket.on('whiteboard:action', (payload: { type: 'add' | 'update' | 'clear' | 'batch'; element?: any; elements?: any[] }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    const currentElements = roomWhiteboards.get(currentRoomId) || [];

    if (payload.type === 'clear') {
      roomWhiteboards.set(currentRoomId, []);
      socket.to(currentRoomId).emit('whiteboard:synced', { type: 'clear' });
    } else if (payload.type === 'add' && payload.element) {
      const exists = currentElements.some(el => el.id === payload.element.id);
      if (!exists) {
        currentElements.push(payload.element);
        roomWhiteboards.set(currentRoomId, currentElements);
      }
      socket.to(currentRoomId).emit('whiteboard:synced', {
        type: 'add',
        element: payload.element
      });
    } else if (payload.type === 'update' && payload.element) {
      const idx = currentElements.findIndex(el => el.id === payload.element.id);
      if (idx !== -1) {
        currentElements[idx] = payload.element;
      } else {
        currentElements.push(payload.element);
      }
      roomWhiteboards.set(currentRoomId, currentElements);
      socket.to(currentRoomId).emit('whiteboard:synced', {
        type: 'update',
        element: payload.element
      });
    } else if (payload.type === 'batch' && payload.elements) {
      roomWhiteboards.set(currentRoomId, payload.elements);
      socket.to(currentRoomId).emit('whiteboard:synced', {
        type: 'batch',
        elements: payload.elements
      });
    }
  });

  // Whiteboard live cursor relay
  socket.on('whiteboard:cursor', (cursorPos) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit('whiteboard:peer-cursor', {
      socketId: socket.id,
      ...cursorPos
    });
  });

  // Raise Hand
  socket.on('peer:hand-toggle', ({ isHandRaised }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (room && room.participants.has(socket.id)) {
      room.participants.get(socket.id)!.isHandRaised = Boolean(isHandRaised);
      io.to(currentRoomId).emit('peer:hand-updated', {
        socketId: socket.id,
        isHandRaised: Boolean(isHandRaised)
      });
    }
  });

  // Reaction Emoji
  socket.on('peer:reaction', ({ emoji }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || !room.participants.has(socket.id)) return;
    io.to(currentRoomId).emit('peer:reaction-broadcast', {
      socketId: socket.id,
      emoji,
      senderName: currentUserData?.displayName || 'User'
    });
  });

  // Speaking indicator
  socket.on('peer:speaking', ({ isSpeaking }) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit('peer:speaking-updated', {
      socketId: socket.id,
      isSpeaking: Boolean(isSpeaking)
    });
  });

  // End Meeting for All (Host verified)
  socket.on('room:end', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;
    if (room.hostSocketId && room.hostSocketId !== socket.id) {
      socket.emit('room:error', { code: 'UNAUTHORIZED', message: 'Only the meeting host can end the meeting for everyone.' });
      return;
    }

    io.to(currentRoomId).emit('room:ended', {
      endedBy: currentUserData?.displayName || 'Host'
    });
    rooms.delete(currentRoomId);
    roomWhiteboards.delete(currentRoomId);
    roomMessages.delete(currentRoomId);
    roomFiles.delete(currentRoomId);
    roomPolls.delete(currentRoomId);
  });

  // Cleanup on disconnect
  socket.on('disconnect', () => {
    if (currentRoomId) {
      const room = rooms.get(currentRoomId);
      if (room) {
        // Remove from waiting queue if waiting
        if (room.waitingQueue.has(socket.id)) {
          room.waitingQueue.delete(socket.id);
          if (room.hostSocketId) {
            io.to(room.hostSocketId).emit('host:waiting-updated', Array.from(room.waitingQueue.values()));
          }
        }

        // Remove from participants
        if (room.participants.has(socket.id)) {
          room.participants.delete(socket.id);
          socket.to(currentRoomId).emit('room:peer-left', { socketId: socket.id });

          // Reassign host if host disconnected and others remain
          if (room.hostSocketId === socket.id) {
            const nextHost = room.participants.values().next().value;
            if (nextHost) {
              nextHost.isHost = true;
              room.hostSocketId = nextHost.socketId;
              room.hostUserId = nextHost.userId;
              io.to(currentRoomId).emit('room:host-changed', {
                newHostSocketId: nextHost.socketId,
                newHostName: nextHost.displayName
              });
              io.to(nextHost.socketId).emit('host:waiting-updated', Array.from(room.waitingQueue.values()));
            } else {
              room.hostSocketId = null;
            }
          }
        }
      }
    }
  });
});

// Vite Middleware Integration
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';
  const PORT = process.env.PORT || 3000;

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  server.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`NexusSync server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
