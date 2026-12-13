import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from './client.ts';
import type {
  CoopLobby,
  Difficulty,
  GameMode,
  LeaderboardEntry,
  LobbyMember,
  MissionProgressEntry,
  PlayerProfile,
  WeaponUpgradeLevels,
} from '../game/types.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizeDisplayName(raw: string | null | undefined): string {
  const cleaned = (raw || 'Survivor').trim().slice(0, 32);
  return cleaned.length >= 1 ? cleaned : 'Survivor';
}

export function createDefaultProfile(uid: string, displayName: string): PlayerProfile {
  return {
    uid,
    displayName: sanitizeDisplayName(displayName),
    scrap: 150,
    xp: 0,
    gamesPlayed: 0,
    totalKills: 0,
    highestWave: 0,
    highestScore: 0,
    weaponUpgrades: {
      pistol: 0,
      smg: 0,
      shotgun: 0,
      rifle: 0,
      armor: 0,
    },
    missionProgress: {
      first_blood: { progress: 0, claimed: false },
      wave_breaker: { progress: 0, claimed: false },
      titan_slayer: { progress: 0, claimed: false },
      engineer: { progress: 0, claimed: false },
      headhunter: { progress: 0, claimed: false },
      squad_medic: { progress: 0, claimed: false },
    },
  };
}

export async function loadOrCreatePlayerProfile(
  uid: string,
  displayName: string,
): Promise<PlayerProfile> {
  const path = `players/${uid}`;
  const ref = doc(db, 'players', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as PlayerProfile;
      return data;
    }
    const initial = createDefaultProfile(uid, displayName);
    await setDoc(ref, {
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initial;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePlayerProfile(profile: PlayerProfile): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== profile.uid) return;
  const path = `players/${uid}`;
  const ref = doc(db, 'players', uid);
  const clampedUpgrades: WeaponUpgradeLevels = {
    pistol: Math.max(0, Math.min(10, Math.floor(profile.weaponUpgrades.pistol))),
    smg: Math.max(0, Math.min(10, Math.floor(profile.weaponUpgrades.smg))),
    shotgun: Math.max(0, Math.min(10, Math.floor(profile.weaponUpgrades.shotgun))),
    rifle: Math.max(0, Math.min(10, Math.floor(profile.weaponUpgrades.rifle))),
    armor: Math.max(0, Math.min(10, Math.floor(profile.weaponUpgrades.armor))),
  };
  const missionEntries: Record<string, MissionProgressEntry> = {};
  Object.entries(profile.missionProgress).slice(0, 20).forEach(([k, v]) => {
    missionEntries[k] = {
      progress: Math.max(0, Math.floor(v.progress)),
      claimed: Boolean(v.claimed),
    };
  });

  try {
    await updateDoc(ref, {
      displayName: sanitizeDisplayName(profile.displayName),
      scrap: Math.max(0, Math.min(10000000, Math.floor(profile.scrap))),
      xp: Math.max(0, Math.min(100000000, Math.floor(profile.xp))),
      gamesPlayed: Math.max(0, Math.min(1000000, Math.floor(profile.gamesPlayed))),
      totalKills: Math.max(0, Math.min(10000000, Math.floor(profile.totalKills))),
      highestWave: Math.max(0, Math.min(10000, Math.floor(profile.highestWave))),
      highestScore: Math.max(0, Math.min(100000000, Math.floor(profile.highestScore))),
      weaponUpgrades: clampedUpgrades,
      missionProgress: missionEntries,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitLeaderboardScore(params: {
  uid: string;
  displayName: string;
  score: number;
  wave: number;
  kills: number;
  mode: GameMode;
  difficulty: Difficulty;
}): Promise<void> {
  const entryId = `${params.uid}_${params.mode}`;
  const path = `leaderboard/${entryId}`;
  const ref = doc(db, 'leaderboard', entryId);

  try {
    const existingSnap = await getDoc(ref);
    const cleanScore = Math.max(0, Math.min(100000000, Math.floor(params.score)));
    const cleanWave = Math.max(1, Math.min(10000, Math.floor(params.wave)));
    const cleanKills = Math.max(0, Math.min(1000000, Math.floor(params.kills)));
    const cleanName = sanitizeDisplayName(params.displayName);

    if (existingSnap.exists()) {
      const prev = existingSnap.data();
      if (cleanScore < (prev.score || 0)) {
        return; // Keep personal best
      }
      await updateDoc(ref, {
        displayName: cleanName,
        score: cleanScore,
        wave: Math.max(prev.wave || 1, cleanWave),
        kills: Math.max(prev.kills || 0, cleanKills),
        difficulty: params.difficulty,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.uid,
        displayName: cleanName,
        score: cleanScore,
        wave: cleanWave,
        kills: cleanKills,
        mode: params.mode,
        difficulty: params.difficulty,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchLeaderboard(modeFilter: GameMode | 'all'): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('score', '>=', 0),
      orderBy('score', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    const list: LeaderboardEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (modeFilter === 'all' || d.mode === modeFilter) {
        list.push({
          id: docSnap.id,
          uid: d.uid,
          displayName: d.displayName,
          score: d.score,
          wave: d.wave,
          kills: d.kills,
          mode: d.mode,
          difficulty: d.difficulty,
        });
      }
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createCoopLobby(params: {
  roomName: string;
  difficulty: Difficulty;
  isPrivate: boolean;
  maxPlayers: number;
  hostName: string;
}): Promise<CoopLobby> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Must be signed in to create a lobby.');
  const lobbyId = `room_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `lobbies/${lobbyId}`;
  const cleanRoom = params.roomName.trim().slice(0, 40);
  const roomName = cleanRoom.length >= 2 ? cleanRoom : 'Outpost Squad';
  const hostName = sanitizeDisplayName(params.hostName);
  const inviteCode = generateInviteCode();
  const maxPlayers = Math.max(2, Math.min(4, params.maxPlayers));

  try {
    await setDoc(doc(db, 'lobbies', lobbyId), {
      hostUid: uid,
      hostName,
      roomName,
      inviteCode,
      isPrivate: Boolean(params.isPrivate),
      difficulty: params.difficulty,
      status: 'waiting',
      maxPlayers,
      playerCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'lobbies', lobbyId, 'members', uid), {
      uid,
      displayName: hostName,
      ready: true,
      joinedAt: serverTimestamp(),
    });

    return {
      id: lobbyId,
      hostUid: uid,
      hostName,
      roomName,
      inviteCode,
      isPrivate: Boolean(params.isPrivate),
      difficulty: params.difficulty,
      status: 'waiting',
      maxPlayers,
      playerCount: 1,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listActiveLobbies(): Promise<CoopLobby[]> {
  const path = 'lobbies';
  try {
    const q = query(
      collection(db, path),
      where('status', 'in', ['waiting', 'in_game']),
      limit(20),
    );
    const snap = await getDocs(q);
    const lobbies: CoopLobby[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (!data.isPrivate) {
        lobbies.push({
          id: d.id,
          hostUid: data.hostUid,
          hostName: data.hostName,
          roomName: data.roomName,
          inviteCode: data.inviteCode,
          isPrivate: Boolean(data.isPrivate),
          difficulty: data.difficulty,
          status: data.status,
          maxPlayers: data.maxPlayers,
          playerCount: data.playerCount,
        });
      }
    });
    return lobbies;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function joinLobbyByCode(code: string, displayName: string): Promise<CoopLobby | null> {
  const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (cleanCode.length !== 6) return null;
  const path = 'lobbies';
  try {
    const q = query(
      collection(db, path),
      where('status', '==', 'waiting'),
      where('inviteCode', '==', cleanCode),
      limit(1),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    const data = d.data();
    const lobby: CoopLobby = {
      id: d.id,
      hostUid: data.hostUid,
      hostName: data.hostName,
      roomName: data.roomName,
      inviteCode: data.inviteCode,
      isPrivate: Boolean(data.isPrivate),
      difficulty: data.difficulty,
      status: data.status,
      maxPlayers: data.maxPlayers,
      playerCount: data.playerCount,
    };
    await joinCoopLobby(lobby, displayName);
    return lobby;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function joinCoopLobby(lobby: CoopLobby, displayName: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');
  const memberPath = `lobbies/${lobby.id}/members/${uid}`;
  try {
    const existingMember = await getDoc(doc(db, 'lobbies', lobby.id, 'members', uid));
    if (!existingMember.exists()) {
      await setDoc(doc(db, 'lobbies', lobby.id, 'members', uid), {
        uid,
        displayName: sanitizeDisplayName(displayName),
        ready: false,
        joinedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'lobbies', lobby.id), {
        playerCount: Math.min(lobby.maxPlayers, lobby.playerCount + 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, memberPath);
  }
}

export async function leaveCoopLobby(lobby: CoopLobby): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'lobbies', lobby.id, 'members', uid));
    if (lobby.hostUid === uid) {
      await deleteDoc(doc(db, 'lobbies', lobby.id));
    } else if (lobby.status !== 'finished') {
      await updateDoc(doc(db, 'lobbies', lobby.id), {
        playerCount: Math.max(1, lobby.playerCount - 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `lobbies/${lobby.id}`);
  }
}

export async function toggleMemberReady(lobbyId: string, ready: boolean): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `lobbies/${lobbyId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'lobbies', lobbyId, 'members', uid), { ready });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setLobbyStatus(
  lobbyId: string,
  status: 'waiting' | 'in_game' | 'finished',
): Promise<void> {
  const path = `lobbies/${lobbyId}`;
  try {
    await updateDoc(doc(db, 'lobbies', lobbyId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeLobby(
  lobbyId: string,
  onLobby: (lobby: CoopLobby | null) => void,
  onMembers: (members: LobbyMember[]) => void,
): Unsubscribe {
  const unsubLobby = onSnapshot(
    doc(db, 'lobbies', lobbyId),
    (snap) => {
      if (!snap.exists()) {
        onLobby(null);
        return;
      }
      const d = snap.data();
      onLobby({
        id: snap.id,
        hostUid: d.hostUid,
        hostName: d.hostName,
        roomName: d.roomName,
        inviteCode: d.inviteCode,
        isPrivate: Boolean(d.isPrivate),
        difficulty: d.difficulty,
        status: d.status,
        maxPlayers: d.maxPlayers,
        playerCount: d.playerCount,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `lobbies/${lobbyId}`);
    },
  );

  const unsubMembers = onSnapshot(
    query(collection(db, 'lobbies', lobbyId, 'members'), limit(8)),
    (snap) => {
      const members: LobbyMember[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        members.push({
          uid: d.uid,
          displayName: d.displayName,
          ready: Boolean(d.ready),
        });
      });
      onMembers(members);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `lobbies/${lobbyId}/members`);
    },
  );

  return () => {
    unsubLobby();
    unsubMembers();
  };
}
