import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './client.ts';
import {
  loadOrCreatePlayerProfile,
  savePlayerProfile,
} from './services.ts';
import type { PlayerProfile } from '../game/types.ts';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: PlayerProfile | null;
  authError: string | null;
  signIn: () => Promise<void>;
  logOut: () => Promise<void>;
  updateProfileLocalAndRemote: (updater: (prev: PlayerProfile) => PlayerProfile) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const loaded = await loadOrCreatePlayerProfile(
            nextUser.uid,
            nextUser.displayName || 'Survivor',
          );
          setProfile(loaded);
          setAuthError(null);
        } catch (err) {
          console.error(err);
          setAuthError('Failed to load survivor profile.');
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error(err);
      setAuthError('Google sign-in was cancelled or blocked.');
    }
  };

  const logOut = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const updateProfileLocalAndRemote = async (
    updater: (prev: PlayerProfile) => PlayerProfile,
  ) => {
    if (!profile) return;
    const next = updater(profile);
    setProfile(next);
    await savePlayerProfile(next);
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        authError,
        signIn,
        logOut,
        updateProfileLocalAndRemote,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
