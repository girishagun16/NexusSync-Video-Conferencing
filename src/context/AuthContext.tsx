import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, displayName: string, avatarColor?: string) => Promise<void>;
  guestLogin: (displayName?: string, avatarColor?: string) => Promise<void>;
  logout: () => void;
  updateProfile: (displayName: string, avatarColor: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const PRESET_COLORS = [
  '#3b82f6', // Blue
  '#6366f1', // Indigo
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#ef4444', // Red
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#06b6d4', // Cyan
];

function createLocalGuest(): { user: User; token: string } {
  const randomColor = PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)];
  const guestNum = Math.floor(1000 + Math.random() * 9000);
  return {
    user: {
      id: `gst_${guestNum}`,
      username: `guest_${guestNum}`,
      displayName: `Guest ${guestNum}`,
      avatarColor: randomColor,
      isGuest: true
    },
    token: `gst_token_${guestNum}`
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Keep auth tokens strictly in React memory rather than localStorage
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const initial = createLocalGuest();
    setUser(initial.user);
    setToken(initial.token);
    setLoading(false);
  }, []);

  const login = async (username: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to sign in');
    }
    setUser(data.user);
    setToken(data.token);
  };

  const register = async (username: string, password: string, displayName: string, avatarColor?: string) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, displayName, avatarColor })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to register account');
    }
    setUser(data.user);
    setToken(data.token);
  };

  const guestLogin = async (displayName?: string, avatarColor?: string) => {
    const res = await fetch('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName, avatarColor })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to create guest session');
    }
    setUser(data.user);
    setToken(data.token);
  };

  const logout = () => {
    const guest = createLocalGuest();
    setUser(guest.user);
    setToken(guest.token);
  };

  const updateProfile = (displayName: string, avatarColor: string) => {
    if (!user) return;
    setUser({ ...user, displayName, avatarColor });
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, guestLogin, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
