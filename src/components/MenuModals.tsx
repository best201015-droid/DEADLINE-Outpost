import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Crosshair,
  LogIn,
  LogOut,
  RefreshCw,
  Shield,
  Target,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../firebase/authContext.tsx';
import {
  createCoopLobby,
  fetchLeaderboard,
  joinCoopLobby,
  joinLobbyByCode,
  leaveCoopLobby,
  listActiveLobbies,
  setLobbyStatus,
  subscribeLobby,
  toggleMemberReady,
} from '../firebase/services.ts';
import { MISSIONS_CATALOG, WEAPON_CONFIGS } from '../game/constants.ts';
import type {
  CoopLobby,
  Difficulty,
  GameMode,
  LeaderboardEntry,
  LobbyMember,
  WeaponUpgradeLevels,
} from '../game/types.ts';

export type ActiveTab = 'play' | 'coop' | 'armory' | 'missions' | 'leaderboard';

interface Props {
  activeTab: ActiveTab;
  setActiveTab: (t: ActiveTab) => void;
  difficulty: Difficulty;
  setDifficulty: (d: Difficulty) => void;
  onStartSolo: () => void;
  onStartCoopMatch: (lobby: CoopLobby) => void;
}

export const MenuOverlay: React.FC<Props> = ({
  activeTab,
  setActiveTab,
  difficulty,
  setDifficulty,
  onStartSolo,
  onStartCoopMatch,
}) => {
  const { authReady, user, profile, authError, signIn, logOut, updateProfileLocalAndRemote } =
    useAuth();

  // Leaderboard state
  const [lbFilter, setLbFilter] = useState<GameMode | 'all'>('all');
  const [lbEntries, setLbEntries] = useState<LeaderboardEntry[]>([]);
  const [lbLoading, setLbLoading] = useState(false);

  // Co-op lobby state
  const [lobbies, setLobbies] = useState<CoopLobby[]>([]);
  const [lobbiesLoading, setLobbiesLoading] = useState(false);
  const [roomName, setRoomName] = useState('Outpost Defense Squad');
  const [roomPrivate, setRoomPrivate] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [activeLobby, setActiveLobby] = useState<CoopLobby | null>(null);
  const [lobbyMembers, setLobbyMembers] = useState<LobbyMember[]>([]);
  const [lobbyErr, setLobbyErr] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Load leaderboard when tab opens
  useEffect(() => {
    if (activeTab !== 'leaderboard') return;
    let cancelled = false;
    setLbLoading(true);
    fetchLeaderboard(lbFilter)
      .then((rows) => {
        if (!cancelled) setLbEntries(rows);
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (!cancelled) setLbLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, lbFilter]);

  // Load lobbies when co-op tab opens
  const refreshLobbies = async () => {
    if (!user) return;
    setLobbiesLoading(true);
    setLobbyErr(null);
    try {
      const list = await listActiveLobbies();
      setLobbies(list);
    } catch {
      setLobbyErr('Could not load active rooms.');
    } finally {
      setLobbiesLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'coop' && user && !activeLobby) {
      refreshLobbies();
    }
  }, [activeTab, user, activeLobby]);

  // Subscribe to active lobby & launch match when host sets status === 'in_game'
  useEffect(() => {
    if (!activeLobby) return;
    const unsub = subscribeLobby(
      activeLobby.id,
      (updated) => {
        if (!updated) {
          setActiveLobby(null);
          setLobbyMembers([]);
          return;
        }
        setActiveLobby(updated);
        if (updated.status === 'in_game') {
          onStartCoopMatch(updated);
        }
      },
      (members) => setLobbyMembers(members),
    );
    return unsub;
  }, [activeLobby?.id]);

  const handleCreateLobby = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLobbyErr(null);
    try {
      const created = await createCoopLobby({
        roomName,
        difficulty,
        isPrivate: roomPrivate,
        maxPlayers: 4,
        hostName: profile?.displayName || user.displayName || 'Survivor',
      });
      setActiveLobby(created);
    } catch {
      setLobbyErr('Failed to create room.');
    }
  };

  const handleJoinLobby = async (lobby: CoopLobby) => {
    if (!user) return;
    setLobbyErr(null);
    try {
      await joinCoopLobby(lobby, profile?.displayName || user.displayName || 'Survivor');
      if (lobby.status === 'in_game') {
        onStartCoopMatch(lobby);
      } else {
        setActiveLobby(lobby);
      }
    } catch {
      setLobbyErr('Failed to join room.');
    }
  };

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !joinCodeInput.trim()) return;
    setLobbyErr(null);
    try {
      const found = await joinLobbyByCode(
        joinCodeInput,
        profile?.displayName || user.displayName || 'Survivor',
      );
      if (!found) {
        setLobbyErr('No waiting room found with that invite code.');
        return;
      }
      setActiveLobby(found);
    } catch {
      setLobbyErr('Failed to join by invite code.');
    }
  };

  const handleLeaveLobby = async () => {
    if (!activeLobby) return;
    await leaveCoopLobby(activeLobby);
    setActiveLobby(null);
    setLobbyMembers([]);
  };

  const handleHostLaunch = async () => {
    if (!activeLobby || !user || activeLobby.hostUid !== user.uid) return;
    await setLobbyStatus(activeLobby.id, 'in_game');
  };

  const handleUpgrade = async (key: keyof WeaponUpgradeLevels) => {
    if (!profile) return;
    const currentLvl = profile.weaponUpgrades[key];
    const cost = 75 + currentLvl * 60;
    if (currentLvl >= 10 || profile.scrap < cost) return;
    await updateProfileLocalAndRemote((prev) => ({
      ...prev,
      scrap: prev.scrap - cost,
      weaponUpgrades: {
        ...prev.weaponUpgrades,
        [key]: prev.weaponUpgrades[key] + 1,
      },
    }));
  };

  const handleClaimMission = async (missionId: string, rewardScrap: number, rewardXp: number) => {
    if (!profile) return;
    const entry = profile.missionProgress[missionId];
    if (!entry || entry.claimed) return;
    await updateProfileLocalAndRemote((prev) => ({
      ...prev,
      scrap: prev.scrap + rewardScrap,
      xp: prev.xp + rewardXp,
      missionProgress: {
        ...prev.missionProgress,
        [missionId]: {
          ...prev.missionProgress[missionId],
          claimed: true,
        },
      },
    }));
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'play', label: 'Deploy' },
    { id: 'coop', label: 'Online Co-op' },
    { id: 'armory', label: 'Armory' },
    { id: 'missions', label: 'Missions' },
    { id: 'leaderboard', label: 'Leaderboard' },
  ];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
      {/* Top 3-Zone Navigation Bar */}
      <header className="pointer-events-auto flex items-center justify-between gap-8 rounded-xl border border-white/10 bg-[#0B0E14]/90 px-6 py-3.5">
        <div className="font-display text-xl font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          DEADLINE <span className="text-amber-400">OUTPOST ZERO</span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === item.id
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {!authReady ? (
            <span className="text-xs text-slate-400 whitespace-nowrap">Connecting...</span>
          ) : user ? (
            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block">
                <div className="text-xs font-semibold text-slate-100 truncate max-w-[140px]">
                  {profile?.displayName || user.displayName || 'Survivor'}
                </div>
                <div className="text-[11px] font-mono-tabular text-sky-400">
                  {profile?.scrap ?? 0} Scrap · {profile?.xp ?? 0} XP
                </div>
              </div>
              <button
                onClick={logOut}
                className="px-3.5 py-2 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              onClick={signIn}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Nav Bar */}
      <div className="md:hidden pointer-events-auto flex items-center gap-1 overflow-x-auto rounded-lg border border-white/10 bg-[#0B0E14]/90 p-1 mt-2">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer ${
              activeTab === item.id ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex items-center justify-start mt-6">
        {activeTab === 'play' && (
          <div className="pointer-events-auto max-w-lg w-full rounded-xl border border-white/12 bg-[#0B0E14]/90 p-7 space-y-6">
            <div className="space-y-2">
              <div className="text-xs font-medium text-amber-400">
                3D Tactical Horde Survival · Single-Player & Online Co-op
              </div>
              <h1 className="font-display text-4xl font-bold text-slate-100 leading-tight text-balance">
                Hold the Outpost Perimeter
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Survive escalating infected waves guided by real-time A* pathfinding and tactical
                flanking AI. Scavenge scrap, fortify perimeter gates, deploy automated turrets,
                and climb the global survival rankings.
              </p>
            </div>

            {/* Difficulty Selector */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-400">Threat Level</div>
              <div className="grid grid-cols-2 gap-2">
                {(['standard', 'nightmare'] as Difficulty[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDifficulty(d)}
                    className={`px-4 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      difficulty === d
                        ? 'border-amber-400 bg-amber-500/15 text-slate-100'
                        : 'border-white/10 bg-[#141922] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="font-display text-sm font-bold capitalize">{d}</div>
                    <div className="text-xs opacity-80">
                      {d === 'standard' ? 'Balanced waves & drops' : '+35% Zombie HP · Faster hordes'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {authError && <div className="text-xs text-red-400">{authError}</div>}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={onStartSolo}
                className="px-6 py-3 rounded-lg bg-amber-500 text-slate-950 font-display font-bold text-sm hover:bg-amber-400 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Crosshair className="w-4 h-4" />
                <span>Play Solo</span>
              </button>
              <button
                onClick={() => setActiveTab('coop')}
                className="px-5 py-3 rounded-lg border border-white/15 bg-[#141922] text-slate-100 font-display font-semibold text-sm hover:border-amber-400/50 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Users className="w-4 h-4 text-amber-400" />
                <span>Online Co-op</span>
              </button>
            </div>

            <div className="pt-3 border-t border-white/10 text-xs text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
              <span>WASD Move</span>
              <span>Mouse Aim & Fire</span>
              <span>Right-Click ADS</span>
              <span>R Reload</span>
              <span>G Grenade</span>
              <span>F Turret</span>
              <span>B Armory</span>
              <span>V Camera</span>
            </div>
          </div>
        )}

        {activeTab === 'coop' && (
          <div className="pointer-events-auto max-w-4xl w-full rounded-xl border border-white/12 bg-[#0B0E14]/94 p-6 space-y-5 max-h-[calc(var(--app-h,100vh)*0.78)] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-100">
                  Online Co-op Squads
                </h2>
                <p className="text-xs text-slate-400">
                  Team up with up to 4 survivors in synchronized real-time waves.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('play')}
                className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user ? (
              <div className="rounded-lg border border-white/10 bg-[#141922] p-6 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  Sign in with your Google account to create or join online multiplayer squads.
                </p>
                <button
                  onClick={signIn}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign in with Google</span>
                </button>
              </div>
            ) : activeLobby ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-500/30 bg-[#141922] p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="font-display text-xl font-bold text-slate-100">
                      {activeLobby.roomName}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Host: {activeLobby.hostName} · Difficulty: {activeLobby.difficulty} ·{' '}
                      {activeLobby.isPrivate ? 'Private' : 'Public'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="rounded border border-white/15 bg-[#0B0E14] px-3 py-1.5 font-mono-tabular text-sm text-amber-400">
                      Code: {activeLobby.inviteCode}
                    </div>
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(activeLobby.inviteCode);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1500);
                      }}
                      className="p-2 rounded border border-white/15 bg-[#0B0E14] text-slate-300 hover:text-white cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-400">
                    Squad Roster ({lobbyMembers.length} / {activeLobby.maxPlayers})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {lobbyMembers.map((m) => (
                      <div
                        key={m.uid}
                        className="rounded-lg border border-white/10 bg-[#141922] px-4 py-3 flex items-center justify-between"
                      >
                        <span className="text-sm font-medium text-slate-100">{m.displayName}</span>
                        <span
                          className={`text-xs font-semibold ${
                            m.ready ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {m.ready ? 'Ready' : 'Preparing'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    onClick={handleLeaveLobby}
                    className="px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Leave Squad
                  </button>

                  <div className="flex items-center gap-2">
                    {lobbyMembers.find((m) => m.uid === user.uid) && (
                      <button
                        onClick={() => {
                          const me = lobbyMembers.find((m) => m.uid === user.uid);
                          toggleMemberReady(activeLobby.id, !me?.ready);
                        }}
                        className="px-4 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer"
                      >
                        {lobbyMembers.find((m) => m.uid === user.uid)?.ready
                          ? 'Cancel Ready'
                          : 'Ready Up'}
                      </button>
                    )}

                    {activeLobby.hostUid === user.uid && (
                      <button
                        onClick={handleHostLaunch}
                        className="px-5 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 cursor-pointer"
                      >
                        Launch Co-op Mission
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Create Lobby */}
                <form
                  onSubmit={handleCreateLobby}
                  className="rounded-lg border border-white/10 bg-[#141922] p-4 space-y-3"
                >
                  <div className="font-display text-base font-bold text-slate-100">
                    Create Squad Room
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Room Name</label>
                    <input
                      type="text"
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      minLength={2}
                      maxLength={40}
                      required
                      className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={roomPrivate}
                        onChange={(e) => setRoomPrivate(e.target.checked)}
                      />
                      <span>Private (Invite Code Only)</span>
                    </label>
                    <span className="capitalize text-amber-400">{difficulty}</span>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer"
                  >
                    Create Room
                  </button>
                </form>

                {/* Join by Code & Public List */}
                <div className="space-y-3">
                  <form onSubmit={handleJoinCode} className="flex gap-2">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="Enter 6-char invite code"
                      maxLength={6}
                      className="flex-1 rounded-lg border border-white/10 bg-[#141922] px-3 py-2 text-sm font-mono-tabular text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg border border-white/15 bg-[#141922] text-sm font-semibold text-slate-100 hover:border-amber-400/60 cursor-pointer"
                    >
                      Join
                    </button>
                  </form>

                  <div className="rounded-lg border border-white/10 bg-[#141922] p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-300">Public Rooms</span>
                      <button
                        onClick={refreshLobbies}
                        className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                      </button>
                    </div>
                    {lobbiesLoading ? (
                      <div className="text-xs text-slate-400 py-4 text-center">Loading rooms...</div>
                    ) : lobbies.length === 0 ? (
                      <div className="text-xs text-slate-400 py-4 text-center">
                        No open public squads right now. Create one to begin!
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {lobbies.map((l) => (
                          <div
                            key={l.id}
                            className="rounded border border-white/10 bg-[#0B0E14] px-3 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="text-sm font-semibold text-slate-100">{l.roomName}</div>
                              <div className="text-[11px] text-slate-400">
                                {l.hostName} · {l.difficulty} · {l.playerCount}/{l.maxPlayers} ·{' '}
                                {l.status === 'waiting' ? 'Waiting' : 'In Progress'}
                              </div>
                            </div>
                            <button
                              onClick={() => handleJoinLobby(l)}
                              disabled={l.playerCount >= l.maxPlayers}
                              className="px-3 py-1.5 rounded bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
                            >
                              Join
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {lobbyErr && <div className="text-xs text-red-400">{lobbyErr}</div>}
          </div>
        )}

        {activeTab === 'armory' && (
          <div className="pointer-events-auto max-w-3xl w-full rounded-xl border border-white/12 bg-[#0B0E14]/94 p-6 space-y-5 max-h-[calc(var(--app-h,100vh)*0.78)] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-100">
                  Persistent Armory Upgrades
                </h2>
                <p className="text-xs text-slate-400">
                  Invest earned Scrap into permanent weapon damage and armor plating.
                </p>
              </div>
              <div className="flex items-center gap-3">
                {profile && (
                  <span className="font-mono-tabular text-sm font-bold text-sky-400">
                    {profile.scrap} Scrap
                  </span>
                )}
                <button
                  onClick={() => setActiveTab('play')}
                  className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!user || !profile ? (
              <div className="rounded-lg border border-white/10 bg-[#141922] p-6 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  Sign in with Google to save permanent weapon and armor upgrades across sessions.
                </p>
                <button
                  onClick={signIn}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 cursor-pointer"
                >
                  Sign in with Google
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['pistol', 'smg', 'shotgun', 'rifle'] as const).map((wId) => {
                  const cfg = WEAPON_CONFIGS[wId];
                  const lvl = profile.weaponUpgrades[wId];
                  const cost = 75 + lvl * 60;
                  return (
                    <div
                      key={wId}
                      className="rounded-lg border border-white/10 bg-[#141922] p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-display font-bold text-slate-100">{cfg.name}</span>
                          <span className="font-mono-tabular text-xs text-amber-400">
                            Tier {lvl} / 10
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          Damage Bonus: +{lvl * 14}%
                        </div>
                      </div>
                      <button
                        onClick={() => handleUpgrade(wId)}
                        disabled={lvl >= 10 || profile.scrap < cost}
                        className="w-full py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
                      >
                        {lvl >= 10 ? 'Max Level' : `Upgrade (${cost} Scrap)`}
                      </button>
                    </div>
                  );
                })}

                <div className="sm:col-span-2 rounded-lg border border-white/10 bg-[#141922] p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Shield className="w-5 h-5 text-sky-400" />
                    <div>
                      <div className="font-display font-bold text-slate-100">
                        Tactical Armor Plating (Tier {profile.weaponUpgrades.armor} / 10)
                      </div>
                      <div className="text-xs text-slate-400">
                        Starting Max Armor: {50 + profile.weaponUpgrades.armor * 15}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => handleUpgrade('armor')}
                    disabled={
                      profile.weaponUpgrades.armor >= 10 ||
                      profile.scrap < 75 + profile.weaponUpgrades.armor * 60
                    }
                    className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    {profile.weaponUpgrades.armor >= 10
                      ? 'Max Level'
                      : `Upgrade (${75 + profile.weaponUpgrades.armor * 60} Scrap)`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'missions' && (
          <div className="pointer-events-auto max-w-3xl w-full rounded-xl border border-white/12 bg-[#0B0E14]/94 p-6 space-y-5 max-h-[calc(var(--app-h,100vh)*0.78)] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-100">
                  Tactical Field Missions
                </h2>
                <p className="text-xs text-slate-400">
                  Complete combat objectives to earn bonus Scrap and Survivor XP.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('play')}
                className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user || !profile ? (
              <div className="rounded-lg border border-white/10 bg-[#141922] p-6 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  Sign in with Google to track mission progress and claim Scrap rewards.
                </p>
                <button
                  onClick={signIn}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 cursor-pointer"
                >
                  Sign in with Google
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {MISSIONS_CATALOG.map((m) => {
                  const prog = profile.missionProgress[m.id] || { progress: 0, claimed: false };
                  const clamped = Math.min(m.target, prog.progress);
                  const complete = clamped >= m.target;
                  return (
                    <div
                      key={m.id}
                      className="rounded-lg border border-white/10 bg-[#141922] p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="space-y-1 flex-1 min-w-[220px]">
                        <div className="flex items-center gap-2">
                          <Target className="w-4 h-4 text-amber-400" />
                          <span className="font-display font-bold text-slate-100">{m.title}</span>
                        </div>
                        <p className="text-xs text-slate-400">{m.description}</p>
                        <div className="flex items-center gap-3 pt-1">
                          <div className="flex-1 h-1.5 bg-slate-800 rounded overflow-hidden">
                            <div
                              className="h-full bg-amber-400"
                              style={{ width: `${(clamped / m.target) * 100}%` }}
                            />
                          </div>
                          <span className="font-mono-tabular text-xs text-slate-300">
                            {clamped} / {m.target}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right text-xs font-mono-tabular">
                          <div className="text-sky-400">+{m.rewardScrap} Scrap</div>
                          <div className="text-slate-400">+{m.rewardXp} XP</div>
                        </div>
                        {prog.claimed ? (
                          <span className="px-3 py-1.5 rounded bg-emerald-500/15 text-emerald-400 text-xs font-semibold flex items-center gap-1">
                            <Award className="w-3.5 h-3.5" /> Claimed
                          </span>
                        ) : (
                          <button
                            onClick={() => handleClaimMission(m.id, m.rewardScrap, m.rewardXp)}
                            disabled={!complete}
                            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-35 cursor-pointer"
                          >
                            Claim
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="pointer-events-auto max-w-3xl w-full rounded-xl border border-white/12 bg-[#0B0E14]/94 p-6 space-y-5 max-h-[calc(var(--app-h,100vh)*0.78)] overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-amber-400" />
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-100">
                    Global Leaderboard
                  </h2>
                  <p className="text-xs text-slate-400">
                    Top verified survival records across Solo and Co-op deployments.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#141922] border border-white/10">
                  {(['all', 'solo', 'coop'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setLbFilter(f)}
                      className={`px-3 py-1 rounded text-xs font-medium capitalize cursor-pointer ${
                        lbFilter === f ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-300'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setActiveTab('play')}
                  className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {lbLoading ? (
              <div className="py-10 text-center text-sm text-slate-400">
                Loading global rankings...
              </div>
            ) : lbEntries.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                No scores recorded yet. Sign in and complete a deployment to claim rank #1!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-slate-400">
                      <th className="py-2 pr-3">Rank</th>
                      <th className="py-2 pr-3">Survivor</th>
                      <th className="py-2 pr-3">Mode</th>
                      <th className="py-2 pr-3">Wave</th>
                      <th className="py-2 pr-3">Kills</th>
                      <th className="py-2 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {lbEntries.map((row, idx) => (
                      <tr
                        key={row.id}
                        className={row.uid === user?.uid ? 'bg-amber-500/10' : undefined}
                      >
                        <td className="py-2.5 pr-3 font-mono-tabular font-bold text-amber-400">
                          #{idx + 1}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-100">
                          {row.displayName}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-300 capitalize">
                          {row.mode} · {row.difficulty}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular text-slate-200">{row.wave}</td>
                        <td className="py-2.5 pr-3 font-mono-tabular text-slate-200">
                          {row.kills}
                        </td>
                        <td className="py-2.5 text-right font-mono-tabular font-bold text-emerald-400">
                          {row.score.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="pointer-events-auto text-xs text-slate-500 flex items-center justify-between">
        <span>DEADLINE: Outpost Zero</span>
        {profile && (
          <span className="font-mono-tabular">
            Career: {profile.totalKills} Kills · Best Wave {profile.highestWave} · Best Score{' '}
            {profile.highestScore.toLocaleString()}
          </span>
        )}
      </footer>
    </div>
  );
};
