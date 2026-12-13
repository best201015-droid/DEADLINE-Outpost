import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './firebase/authContext.tsx';
import {
  leaveCoopLobby,
  setLobbyStatus,
  submitLeaderboardScore,
} from './firebase/services.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandscapeLock } from './components/LandscapeLock.tsx';
import { GameHud } from './components/GameHud.tsx';
import { MenuOverlay, type ActiveTab } from './components/MenuModals.tsx';
import { soundEngine } from './game/audio.ts';
import { MISSIONS_CATALOG } from './game/constants.ts';
import { GameSimulation, type MissionMetricDelta } from './game/simulation.ts';
import { ThreeGameEngine } from './game/ThreeGameEngine.ts';
import type {
  CameraMode,
  CoopLobby,
  Difficulty,
  GameMode,
  MatchSnapshot,
  WeaponId,
} from './game/types.ts';

interface ChatMsg {
  id: string;
  sender: string;
  text: string;
}

const CAMERA_CYCLE: CameraMode[] = ['shoulder', 'isometric', 'fps'];

function GameShell() {
  const { user, profile, updateProfileLocalAndRemote } = useAuth();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ThreeGameEngine | null>(null);

  const [inGame, setInGame] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode>('solo');
  const [difficulty, setDifficulty] = useState<Difficulty>('standard');
  const [activeTab, setActiveTab] = useState<ActiveTab>('play');
  const [activeLobby, setActiveLobby] = useState<CoopLobby | null>(null);

  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('solo_player');
  const [cameraMode, setCameraMode] = useState<CameraMode>('shoulder');
  const [muted, setMuted] = useState(false);
  const [hitMarker, setHitMarker] = useState<'none' | 'normal' | 'headshot'>('none');
  const [damageFlash, setDamageFlash] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([]);

  // Mutable refs for zero-rebind render/input loop
  const simRef = useRef<GameSimulation | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const mouseDownRef = useRef(false);
  const cameraModeRef = useRef<CameraMode>('shoulder');
  const shopOpenRef = useRef(false);
  const pausedRef = useRef(false);
  const inGameRef = useRef(false);
  const gameModeRef = useRef<GameMode>('solo');
  const localPlayerIdRef = useRef('solo_player');
  const latestMissionDeltaRef = useRef<MissionMetricDelta>({
    kills: 0,
    brutes: 0,
    headshots: 0,
    structures: 0,
    waveReached: 1,
    coopProgress: 0,
  });
  const statsSubmittedRef = useRef(false);
  const lastHudSyncRef = useRef(0);

  cameraModeRef.current = cameraMode;
  shopOpenRef.current = shopOpen;
  pausedRef.current = paused;
  inGameRef.current = inGame;
  gameModeRef.current = gameMode;
  localPlayerIdRef.current = localPlayerId;

  const persistRunProgress = useCallback(
    async (
      finalSnap: MatchSnapshot,
      mode: GameMode,
      diff: Difficulty,
      delta: MissionMetricDelta,
    ) => {
      if (statsSubmittedRef.current || !user || !profile) return;
      statsSubmittedRef.current = true;
      const lp = finalSnap.players.find((p) => p.id === localPlayerIdRef.current);
      if (!lp) return;

      const bonusScrap = Math.round(lp.score * 0.08 + finalSnap.wave * 20);
      const earnedXp = Math.round(lp.score * 0.15 + lp.kills * 5);

      const nextMissions = { ...profile.missionProgress };
      for (const m of MISSIONS_CATALOG) {
        const cur = nextMissions[m.id] || { progress: 0, claimed: false };
        let added = 0;
        if (m.metric === 'kills') added = lp.kills;
        else if (m.metric === 'brutes') added = delta.brutes;
        else if (m.metric === 'headshots') added = lp.headshots;
        else if (m.metric === 'structures') added = delta.structures;
        else if (m.metric === 'coop') added = mode === 'coop' ? delta.coopProgress : 0;

        const updatedVal =
          m.metric === 'wave'
            ? Math.max(cur.progress, finalSnap.wave)
            : cur.progress + added;

        nextMissions[m.id] = {
          progress: Math.min(m.target * 10, updatedVal),
          claimed: cur.claimed,
        };
      }

      try {
        await updateProfileLocalAndRemote((prev) => ({
          ...prev,
          scrap: prev.scrap + bonusScrap,
          xp: prev.xp + earnedXp,
          gamesPlayed: prev.gamesPlayed + 1,
          totalKills: prev.totalKills + lp.kills,
          highestWave: Math.max(prev.highestWave, finalSnap.wave),
          highestScore: Math.max(prev.highestScore, lp.score),
          missionProgress: nextMissions,
        }));

        if (lp.score > 0) {
          await submitLeaderboardScore({
            uid: user.uid,
            displayName: profile.displayName || user.displayName || 'Survivor',
            score: lp.score,
            wave: finalSnap.wave,
            kills: lp.kills,
            mode,
            difficulty: diff,
          });
        }
      } catch (err) {
        console.error('Failed to persist run stats:', err);
      }
    },
    [user, profile, updateProfileLocalAndRemote],
  );

  // Initialize Three.js Canvas Once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new ThreeGameEngine(mount, {
      onHitMarker: (isHead) => {
        setHitMarker(isHead ? 'headshot' : 'normal');
        window.setTimeout(() => setHitMarker('none'), 110);
      },
      onLocalDamage: () => {
        setDamageFlash(true);
        window.setTimeout(() => setDamageFlash(false), 180);
      },
      onPointerLockChange: (locked) => setPointerLocked(locked),
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Helper: compute movement vector from WASD keys & camera mode
  const computeMoveVector = useCallback((yaw: number) => {
    const k = keysRef.current;
    const forward = (k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0);
    const strafe = (k['KeyD'] || k['ArrowRight'] ? 1 : 0) - (k['KeyA'] || k['ArrowLeft'] ? 1 : 0);
    if (forward === 0 && strafe === 0) return { moveX: 0, moveZ: 0 };

    if (cameraModeRef.current === 'isometric') {
      return { moveX: strafe, moveZ: -forward };
    }
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    return {
      moveX: forward * sinY - strafe * cosY,
      moveZ: forward * cosY + strafe * sinY,
    };
  }, []);

  const sendCoopAction = useCallback(
    (
      action: string,
      extra?: {
        weaponId?: WeaponId;
        item?: WeaponId | 'ammo' | 'medkit' | 'grenade' | 'turret' | 'armor';
      },
    ) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'action', action, ...extra }));
      }
    },
    [],
  );

  const startSoloMatch = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    const pid = user?.uid || 'solo_player';
    const pname = profile?.displayName || user?.displayName || 'Survivor';
    const sim = new GameSimulation(difficulty, false);
    sim.addPlayer(pid, pname, profile?.weaponUpgrades);
    simRef.current = sim;
    statsSubmittedRef.current = false;

    setLocalPlayerId(pid);
    setGameMode('solo');
    setShopOpen(false);
    setPaused(false);
    setChatMessages([]);
    setInGame(true);

    const engine = engineRef.current;
    if (engine) {
      engine.setMenuOrbit(false);
      engine.setCameraMode(cameraModeRef.current);
      engine.setStepHandler((dt, yaw) => {
        if (!simRef.current) return;
        if (!pausedRef.current && !shopOpenRef.current) {
          const mv = computeMoveVector(yaw);
          simRef.current.setPlayerInput(pid, {
            moveX: mv.moveX,
            moveZ: mv.moveZ,
            yaw,
            sprint: Boolean(keysRef.current['ShiftLeft'] || keysRef.current['ShiftRight']),
            firing: mouseDownRef.current,
          });
          simRef.current.step(dt);
        }

        const snap = simRef.current.getSnapshot();
        engine.applySnapshot(snap, pid);
        latestMissionDeltaRef.current = simRef.current.missionDelta;

        const now = performance.now();
        if (now - lastHudSyncRef.current > 45 || snap.wavePhase === 'gameover') {
          lastHudSyncRef.current = now;
          setSnapshot(snap);
        }

        if (snap.wavePhase === 'gameover') {
          engine.exitPointerLock();
          persistRunProgress(snap, 'solo', difficulty, simRef.current.missionDelta);
        }
      });
      const initialSnap = sim.getSnapshot();
      setSnapshot(initialSnap);
      engine.applySnapshot(initialSnap, pid);
    }
  }, [user, profile, difficulty, computeMoveVector, persistRunProgress]);

  const startCoopMatch = useCallback(
    (lobby: CoopLobby) => {
      if (!user) return;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      simRef.current = null;
      statsSubmittedRef.current = false;

      const pid = user.uid;
      const pname = profile?.displayName || user.displayName || 'Survivor';
      setLocalPlayerId(pid);
      setActiveLobby(lobby);
      setDifficulty(lobby.difficulty);
      setGameMode('coop');
      setShopOpen(false);
      setPaused(false);
      setChatMessages([]);
      setInGame(true);

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'join',
            lobbyId: lobby.id,
            playerId: pid,
            playerName: pname,
            difficulty: lobby.difficulty,
            upgrades: profile?.weaponUpgrades,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'snapshot') {
            const snap = msg.snapshot as MatchSnapshot;
            if (msg.missionDelta) {
              latestMissionDeltaRef.current = msg.missionDelta;
            }
            for (const ev of snap.events) {
              if (ev.kind === 'chat' && ev.sender && ev.text) {
                setChatMessages((prev) => [
                  ...prev.slice(-24),
                  { id: ev.id, sender: ev.sender!, text: ev.text! },
                ]);
              }
            }
            engineRef.current?.applySnapshot(snap, pid);
            setSnapshot(snap);
            if (snap.wavePhase === 'gameover') {
              engineRef.current?.exitPointerLock();
              persistRunProgress(snap, 'coop', lobby.difficulty, latestMissionDeltaRef.current);
            }
          }
        } catch {
          // ignore
        }
      };

      const engine = engineRef.current;
      if (engine) {
        engine.setMenuOrbit(false);
        engine.setCameraMode(cameraModeRef.current);
        let netAccum = 0;
        engine.setStepHandler((dt, yaw) => {
          netAccum += dt;
          if (netAccum >= 0.05 && ws.readyState === WebSocket.OPEN) {
            netAccum = 0;
            const mv =
              pausedRef.current || shopOpenRef.current
                ? { moveX: 0, moveZ: 0 }
                : computeMoveVector(yaw);
            ws.send(
              JSON.stringify({
                type: 'input',
                moveX: mv.moveX,
                moveZ: mv.moveZ,
                yaw,
                sprint: Boolean(keysRef.current['ShiftLeft'] || keysRef.current['ShiftRight']),
                firing: !pausedRef.current && !shopOpenRef.current && mouseDownRef.current,
              }),
            );
          }
        });
      }
    },
    [user, profile, computeMoveVector, persistRunProgress],
  );

  const quitMatch = useCallback(async () => {
    if (snapshot && user && profile && !statsSubmittedRef.current) {
      await persistRunProgress(snapshot, gameModeRef.current, difficulty, latestMissionDeltaRef.current);
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (activeLobby) {
      if (user && activeLobby.hostUid === user.uid) {
        setLobbyStatus(activeLobby.id, 'finished').catch(() => {});
      }
      leaveCoopLobby(activeLobby).catch(() => {});
      setActiveLobby(null);
    }
    simRef.current = null;
    setInGame(false);
    setSnapshot(null);
    setShopOpen(false);
    setPaused(false);
    engineRef.current?.setStepHandler(null);
    engineRef.current?.setMenuOrbit(true);
  }, [snapshot, user, profile, difficulty, activeLobby, persistRunProgress]);

  // Global Keyboard & Mouse Input Bindings during active match
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (!inGameRef.current) return;

      if (e.code === 'KeyB') {
        setShopOpen((prev) => {
          const next = !prev;
          if (next) engineRef.current?.exitPointerLock();
          return next;
        });
        return;
      }
      if (e.code === 'KeyP') {
        setPaused((prev) => {
          const next = !prev;
          if (next) engineRef.current?.exitPointerLock();
          return next;
        });
        return;
      }
      if (e.code === 'KeyV') {
        setCameraMode((prev) => {
          const next = CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(prev) + 1) % CAMERA_CYCLE.length];
          engineRef.current?.setCameraMode(next);
          return next;
        });
        return;
      }

      if (pausedRef.current || shopOpenRef.current) return;

      const pid = localPlayerIdRef.current;
      const isSolo = gameModeRef.current === 'solo' && simRef.current;

      if (e.code === 'KeyR') {
        soundEngine.playReload();
        if (isSolo) simRef.current!.triggerReload(pid);
        else sendCoopAction('reload');
      } else if (e.code === 'Digit1') {
        if (isSolo) simRef.current!.switchWeapon(pid, 'pistol');
        else sendCoopAction('switchWeapon', { weaponId: 'pistol' });
      } else if (e.code === 'Digit2') {
        if (isSolo) simRef.current!.switchWeapon(pid, 'smg');
        else sendCoopAction('switchWeapon', { weaponId: 'smg' });
      } else if (e.code === 'Digit3') {
        if (isSolo) simRef.current!.switchWeapon(pid, 'shotgun');
        else sendCoopAction('switchWeapon', { weaponId: 'shotgun' });
      } else if (e.code === 'Digit4') {
        if (isSolo) simRef.current!.switchWeapon(pid, 'rifle');
        else sendCoopAction('switchWeapon', { weaponId: 'rifle' });
      } else if (e.code === 'KeyH') {
        if (isSolo) {
          if (simRef.current!.useMedkit(pid)) soundEngine.playPickup();
        } else sendCoopAction('medkit');
      } else if (e.code === 'KeyG') {
        if (isSolo) simRef.current!.throwGrenade(pid);
        else sendCoopAction('grenade');
      } else if (e.code === 'KeyF') {
        if (isSolo) {
          if (simRef.current!.deployTurret(pid)) soundEngine.playPickup();
        } else sendCoopAction('turret');
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (isSolo) simRef.current!.dashPlayer(pid);
        else sendCoopAction('dash');
      } else if (e.code === 'KeyE') {
        if (isSolo) {
          if (simRef.current!.interact(pid)) soundEngine.playPickup();
        } else sendCoopAction('interact');
      } else if (e.code === 'KeyL') {
        if (isSolo) {
          const p = simRef.current!.players.get(pid);
          if (p) p.flashlightOn = !p.flashlightOn;
        } else sendCoopAction('toggleFlashlight');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!inGameRef.current || pausedRef.current || shopOpenRef.current) return;
      // Ignore clicks on UI buttons/inputs
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, form')) return;

      if (e.button === 0) {
        mouseDownRef.current = true;
        if (cameraModeRef.current !== 'isometric') {
          engineRef.current?.requestPointerLock();
        }
      } else if (e.button === 2) {
        engineRef.current?.setAds(true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseDownRef.current = false;
      else if (e.button === 2) engineRef.current?.setAds(false);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (inGameRef.current) e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContextMenu);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, [sendCoopAction]);

  const localPlayer = snapshot?.players.find((p) => p.id === localPlayerId) || null;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0B0E14]">
      {/* Dedicated WebGL Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E14]/95 p-6">
          <div className="rounded-xl border border-white/15 bg-[#141922] p-6 text-center space-y-3">
            <h2 className="font-display text-xl font-bold text-amber-400">
              Graphics Context Restoring
            </h2>
            <p className="text-sm text-slate-300">
              WebGL context was temporarily suspended by the browser.
            </p>
          </div>
        </div>
      )}

      {!inGame && (
        <MenuOverlay
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          onStartSolo={startSoloMatch}
          onStartCoopMatch={startCoopMatch}
        />
      )}

      {inGame && snapshot && localPlayer && (
        <GameHud
          snapshot={snapshot}
          localPlayer={localPlayer}
          cameraMode={cameraMode}
          muted={muted}
          hitMarker={hitMarker}
          damageFlash={damageFlash}
          pointerLocked={pointerLocked}
          isCoop={gameMode === 'coop'}
          chatMessages={chatMessages}
          shopOpen={shopOpen}
          paused={paused}
          onToggleShop={() => {
            setShopOpen((prev) => {
              const next = !prev;
              if (next) engineRef.current?.exitPointerLock();
              return next;
            });
          }}
          onTogglePause={() => {
            setPaused((prev) => {
              const next = !prev;
              if (next) engineRef.current?.exitPointerLock();
              return next;
            });
          }}
          onCycleCamera={() => {
            setCameraMode((prev) => {
              const next = CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(prev) + 1) % CAMERA_CYCLE.length];
              engineRef.current?.setCameraMode(next);
              return next;
            });
          }}
          onToggleMute={() => {
            soundEngine.muted = !soundEngine.muted;
            setMuted(soundEngine.muted);
          }}
          onSwitchWeapon={(w) => {
            if (gameMode === 'solo' && simRef.current) {
              simRef.current.switchWeapon(localPlayerId, w);
            } else {
              sendCoopAction('switchWeapon', { weaponId: w });
            }
          }}
          onBuyItem={(item) => {
            if (gameMode === 'solo' && simRef.current) {
              if (simRef.current.purchaseArmoryItem(localPlayerId, item)) {
                soundEngine.playPickup();
              }
            } else {
              sendCoopAction('buy', { item });
            }
          }}
          onSendChat={(text) => {
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: 'chat', text }));
            }
          }}
          onLockPointer={() => engineRef.current?.requestPointerLock()}
          onQuitMatch={quitMatch}
          onRestartSolo={startSoloMatch}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <LandscapeLock>
      <ErrorBoundary>
        <AuthProvider>
          <GameShell />
        </AuthProvider>
      </ErrorBoundary>
    </LandscapeLock>
  );
}
