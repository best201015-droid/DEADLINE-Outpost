import React, { useState } from 'react';
import {
  Camera,
  Crosshair,
  Heart,
  Pause,
  Shield,
  ShoppingBag,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { WEAPON_CONFIGS } from '../game/constants.ts';
import type {
  CameraMode,
  MatchSnapshot,
  PlayerEntity,
  WeaponId,
} from '../game/types.ts';
import { MiniRadar } from './MiniRadar.tsx';

interface ChatMsg {
  id: string;
  sender: string;
  text: string;
}

interface Props {
  snapshot: MatchSnapshot;
  localPlayer: PlayerEntity;
  cameraMode: CameraMode;
  muted: boolean;
  hitMarker: 'none' | 'normal' | 'headshot';
  damageFlash: boolean;
  pointerLocked: boolean;
  isCoop: boolean;
  chatMessages: ChatMsg[];
  shopOpen: boolean;
  paused: boolean;
  onToggleShop: () => void;
  onTogglePause: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onSwitchWeapon: (w: WeaponId) => void;
  onBuyItem: (item: WeaponId | 'ammo' | 'medkit' | 'grenade' | 'turret' | 'armor') => void;
  onSendChat: (text: string) => void;
  onLockPointer: () => void;
  onQuitMatch: () => void;
  onRestartSolo: () => void;
}

export const GameHud: React.FC<Props> = ({
  snapshot,
  localPlayer,
  cameraMode,
  muted,
  hitMarker,
  damageFlash,
  pointerLocked,
  isCoop,
  chatMessages,
  shopOpen,
  paused,
  onToggleShop,
  onTogglePause,
  onCycleCamera,
  onToggleMute,
  onSwitchWeapon,
  onBuyItem,
  onSendChat,
  onLockPointer,
  onQuitMatch,
  onRestartSolo,
}) => {
  const [chatInput, setChatInput] = useState('');
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const weaponCfg = WEAPON_CONFIGS[localPlayer.weaponId];
  const currentMag = localPlayer.magAmmo[localPlayer.weaponId];
  const currentReserve =
    localPlayer.weaponId === 'pistol' ? 'INF' : localPlayer.reserveAmmo[localPlayer.weaponId];

  // Contextual prompt check (nearby damaged barricade or downed teammate)
  let interactPrompt: string | null = null;
  for (const mate of snapshot.players) {
    if (mate.id !== localPlayer.id && mate.alive && mate.downed) {
      if (Math.hypot(mate.x - localPlayer.x, mate.z - localPlayer.z) < 3.0) {
        interactPrompt = `Press E to revive ${mate.name}`;
        break;
      }
    }
  }
  if (!interactPrompt) {
    for (const b of snapshot.barricades) {
      if (b.hp < b.maxHp && Math.hypot(b.x - localPlayer.x, b.z - localPlayer.z) < 4.2) {
        interactPrompt = `Press E to repair ${b.label} (25 Scrap)`;
        break;
      }
    }
  }

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Damage Vignette */}
      {damageFlash && (
        <div className="fixed inset-0 border-[18px] border-red-600/45 pointer-events-none transition-opacity duration-150" />
      )}

      {/* Center Crosshair & Hitmarker */}
      {snapshot.wavePhase !== 'gameover' && !shopOpen && !paused && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative flex items-center justify-center">
            <Crosshair
              className={`w-6 h-6 transition-transform duration-75 ${
                localPlayer.overdriveTimer > 0 ? 'text-purple-400' : 'text-amber-400/85'
              }`}
              strokeWidth={1.75}
            />
            {hitMarker !== 'none' && (
              <div
                className={`absolute w-8 h-8 border-2 rotate-45 ${
                  hitMarker === 'headshot' ? 'border-amber-400' : 'border-red-500'
                }`}
              />
            )}
          </div>
        </div>
      )}

      {/* Top Bar: Left (Wave & Score), Center (Phase Banner), Right (Squad & Quick Controls) */}
      <div className="flex items-start justify-between gap-4 p-4">
        {/* Top-Left Wave & Score */}
        <div className="pointer-events-auto rounded-lg border border-white/10 bg-[#0B0E14]/88 px-4 py-2.5 flex items-center gap-5">
          <div>
            <div className="text-xs text-slate-400">Wave</div>
            <div className="font-display text-2xl font-bold text-amber-400 font-mono-tabular">
              {snapshot.wave}
            </div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-xs text-slate-400">Hostiles</div>
            <div className="font-mono-tabular text-lg font-semibold text-slate-100">
              {snapshot.zombiesRemaining}
            </div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-xs text-slate-400">Score</div>
            <div className="font-mono-tabular text-lg font-semibold text-slate-100">
              {localPlayer.score.toLocaleString()}
            </div>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div>
            <div className="text-xs text-slate-400">Scrap</div>
            <div className="font-mono-tabular text-lg font-semibold text-sky-400">
              {localPlayer.scrap}
            </div>
          </div>
        </div>

        {/* Top-Center Intermission / Aim Mode Prompt */}
        <div className="flex flex-col items-center gap-2">
          {snapshot.wavePhase === 'intermission' && (
            <div className="rounded-lg border border-amber-500/40 bg-[#0B0E14]/92 px-5 py-2 text-center">
              <div className="font-display text-sm font-semibold text-amber-400">
                Wave Cleared · Next Wave in {snapshot.intermissionTimer.toFixed(0)}s
              </div>
              <div className="text-xs text-slate-300">
                Press B to open Armory or E near gates to repair barricades
              </div>
            </div>
          )}
          {!pointerLocked && cameraMode !== 'isometric' && !shopOpen && !paused && snapshot.wavePhase !== 'gameover' && (
            <button
              onClick={onLockPointer}
              className="pointer-events-auto px-3.5 py-1.5 rounded-lg border border-white/15 bg-[#0B0E14]/88 text-xs font-medium text-slate-200 hover:border-amber-400/60 transition-colors cursor-pointer"
            >
              Click arena to lock camera · Press V for Isometric cursor aim
            </button>
          )}
        </div>

        {/* Top-Right Squad & Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          {isCoop && (
            <div className="rounded-lg border border-white/10 bg-[#0B0E14]/88 px-3 py-2 space-y-1.5 mr-1 min-w-[160px]">
              {snapshot.players
                .filter((p) => p.id !== localPlayer.id)
                .map((mate) => (
                  <div key={mate.id} className="text-xs">
                    <div className="flex justify-between gap-3 text-slate-200">
                      <span className="truncate max-w-[90px]">{mate.name}</span>
                      <span className="font-mono-tabular text-slate-400">
                        {mate.downed ? 'DOWN' : `${Math.ceil(mate.hp)} HP`}
                      </span>
                    </div>
                    <div className="h-1 w-full bg-slate-800 rounded overflow-hidden mt-0.5">
                      <div
                        className={`h-full ${mate.downed ? 'bg-red-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.max(0, (mate.hp / mate.maxHp) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
            </div>
          )}

          <button
            onClick={onToggleShop}
            title="Armory (B)"
            className="px-3 py-2 rounded-lg border border-white/10 bg-[#0B0E14]/88 text-xs font-medium text-amber-400 hover:bg-[#141922] transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Armory (B)</span>
          </button>
          <button
            onClick={onCycleCamera}
            title="Switch Camera (V)"
            className="px-3 py-2 rounded-lg border border-white/10 bg-[#0B0E14]/88 text-xs font-medium text-slate-200 hover:bg-[#141922] transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>
              {cameraMode === 'shoulder' ? 'Shoulder' : cameraMode === 'isometric' ? 'Tactical' : 'FPS'}
            </span>
          </button>
          <button
            onClick={onToggleMute}
            title="Toggle Audio"
            className="p-2 rounded-lg border border-white/10 bg-[#0B0E14]/88 text-slate-200 hover:bg-[#141922] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={onTogglePause}
            title="Pause (P)"
            className="p-2 rounded-lg border border-white/10 bg-[#0B0E14]/88 text-slate-200 hover:bg-[#141922] transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Contextual Interact Banner */}
      {interactPrompt && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 rounded-lg border border-amber-500/40 bg-[#0B0E14]/92 px-4 py-2 text-xs font-semibold text-amber-300">
          <span className="inline-flex items-center gap-2">
            <Wrench className="w-3.5 h-3.5" />
            {interactPrompt}
          </span>
        </div>
      )}

      {/* Downed Alert */}
      {localPlayer.downed && localPlayer.alive && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center pointer-events-none">
          <div className="rounded-lg border border-red-500/50 bg-[#0B0E14]/92 px-6 py-3 text-center">
            <div className="font-display text-xl font-bold text-red-400">
              CRITICAL · SURVIVOR DOWNED
            </div>
            <div className="text-xs text-slate-300 font-mono-tabular mt-1">
              Bleedout in {localPlayer.downedTimer.toFixed(0)}s — Teammate can revive with E
            </div>
          </div>
        </div>
      )}

      {/* Co-op Chat Feed (Left Mid-Bottom) */}
      {isCoop && (
        <div className="fixed left-4 bottom-40 w-72 pointer-events-auto space-y-1.5">
          <div className="space-y-1 max-h-28 overflow-y-auto">
            {chatMessages.slice(-4).map((m) => (
              <div
                key={m.id}
                className="rounded bg-[#0B0E14]/80 border border-white/10 px-2.5 py-1 text-xs text-slate-200"
              >
                <span className="font-semibold text-amber-400">{m.sender}: </span>
                <span>{m.text}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleChatSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Squad chat..."
              maxLength={120}
              className="flex-1 rounded border border-white/10 bg-[#0B0E14]/88 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 cursor-pointer"
            >
              Send
            </button>
          </form>
        </div>
      )}

      {/* Bottom HUD Row */}
      <div className="fixed inset-x-0 bottom-0 p-4 flex items-end justify-between gap-4">
        {/* Bottom-Left Vitals & Tactical Gear */}
        <div className="pointer-events-auto rounded-lg border border-white/10 bg-[#0B0E14]/90 p-3.5 w-64 space-y-2.5">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                <Heart className="w-3.5 h-3.5" /> Health
              </span>
              <span className="font-mono-tabular text-slate-200">
                {Math.ceil(localPlayer.hp)} / {localPlayer.maxHp}
              </span>
            </div>
            <div className="h-2 rounded bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-150"
                style={{ width: `${Math.max(0, (localPlayer.hp / localPlayer.maxHp) * 100)}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="flex items-center gap-1.5 text-sky-400 font-medium">
                <Shield className="w-3.5 h-3.5" /> Armor
              </span>
              <span className="font-mono-tabular text-slate-200">
                {Math.ceil(localPlayer.armor)} / {localPlayer.maxArmor}
              </span>
            </div>
            <div className="h-1.5 rounded bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${Math.max(0, (localPlayer.armor / localPlayer.maxArmor) * 100)}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-white/10 text-xs text-slate-300 font-mono-tabular">
            <span>[H] Medkit: {localPlayer.medkits}</span>
            <span>[G] Frag: {localPlayer.grenades}</span>
            <span>[F] Turret: {localPlayer.turretCharges}</span>
          </div>
        </div>

        {/* Bottom-Center Collapsible Weapon Dock */}
        <div className="pointer-events-auto flex flex-col items-center">
          <button
            onClick={() => setDockCollapsed((c) => !c)}
            className="mb-1 px-3 py-0.5 rounded-t border border-b-0 border-white/10 bg-[#0B0E14]/88 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            {dockCollapsed ? 'Show Weapons' : 'Hide Weapons'}
          </button>
          {!dockCollapsed && (
            <div className="rounded-lg border border-white/10 bg-[#0B0E14]/90 p-1.5 flex items-center gap-1.5">
              {(['pistol', 'smg', 'shotgun', 'rifle'] as WeaponId[]).map((wId) => {
                const cfg = WEAPON_CONFIGS[wId];
                const unlocked = localPlayer.unlockedWeapons.includes(wId);
                const active = localPlayer.weaponId === wId;
                return (
                  <button
                    key={wId}
                    onClick={() => (unlocked ? onSwitchWeapon(wId) : onToggleShop())}
                    className={`px-3 py-2 rounded text-left transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : unlocked
                          ? 'bg-[#141922] text-slate-200 hover:bg-slate-800'
                          : 'bg-[#141922]/50 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <div className="text-[11px] font-mono-tabular opacity-80">
                      [{cfg.slot}] {unlocked ? '' : `${cfg.unlockCost} Scrap`}
                    </div>
                    <div className="text-xs font-display font-semibold">{cfg.name}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom-Right Ammo & Mini Radar */}
        <div className="pointer-events-auto flex items-end gap-3">
          <div className="rounded-lg border border-white/10 bg-[#0B0E14]/90 px-4 py-3 text-right min-w-[140px]">
            <div className="text-xs text-slate-400">{weaponCfg.name}</div>
            {localPlayer.isReloading ? (
              <div className="font-display text-lg font-bold text-amber-400 mt-0.5">
                Reloading...
              </div>
            ) : (
              <div className="font-mono-tabular text-2xl font-bold text-slate-100 mt-0.5">
                {currentMag}{' '}
                <span className="text-sm font-normal text-slate-400">/ {currentReserve}</span>
              </div>
            )}
            <div className="text-[11px] text-slate-400 mt-1">
              R Reload · Space Dash · L Light
            </div>
          </div>

          <MiniRadar snapshot={snapshot} localPlayer={localPlayer} />
        </div>
      </div>

      {/* In-Match Field Armory Modal (B) */}
      {shopOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0B0E14]/82 pointer-events-auto p-6">
          <div className="max-w-2xl w-full rounded-xl border border-white/15 bg-[#141922] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-100">
                  Field Armory & Supplies
                </h2>
                <p className="text-sm text-slate-400">
                  Spend combat scrap to unlock weapons and replenish gear.
                </p>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono-tabular text-lg font-bold text-sky-400">
                  {localPlayer.scrap} Scrap
                </span>
                <button
                  onClick={onToggleShop}
                  className="p-2 rounded-lg border border-white/10 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['smg', 'shotgun', 'rifle'] as WeaponId[]).map((wId) => {
                const cfg = WEAPON_CONFIGS[wId];
                const unlocked = localPlayer.unlockedWeapons.includes(wId);
                return (
                  <button
                    key={wId}
                    onClick={() => onBuyItem(wId)}
                    disabled={!unlocked && localPlayer.scrap < cfg.unlockCost}
                    className="rounded-lg border border-white/10 bg-[#0B0E14] p-4 text-left hover:border-amber-400/60 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-slate-100">{cfg.name}</span>
                      <span className="font-mono-tabular text-xs font-semibold text-amber-400">
                        {unlocked ? 'Equip' : `${cfg.unlockCost} Scrap`}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      DMG {cfg.damage} · MAG {cfg.magSize} · {cfg.automatic ? 'Auto' : 'Semi'}
                    </div>
                  </button>
                );
              })}

              <button
                onClick={() => onBuyItem('ammo')}
                disabled={localPlayer.scrap < 35}
                className="rounded-lg border border-white/10 bg-[#0B0E14] p-4 text-left hover:border-amber-400/60 disabled:opacity-45 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-slate-100">Ammo Resupply</span>
                  <span className="font-mono-tabular text-xs font-semibold text-sky-400">35 Scrap</span>
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Restock SMG, Shotgun, and Rifle magazines
                </div>
              </button>

              <button
                onClick={() => onBuyItem('medkit')}
                disabled={localPlayer.scrap < 45 || localPlayer.medkits >= 4}
                className="rounded-lg border border-white/10 bg-[#0B0E14] p-4 text-left hover:border-amber-400/60 disabled:opacity-45 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-slate-100">Field Medkit</span>
                  <span className="font-mono-tabular text-xs font-semibold text-emerald-400">45 Scrap</span>
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Owned: {localPlayer.medkits} / 4 · Restores 55 HP on [H]
                </div>
              </button>

              <button
                onClick={() => onBuyItem('grenade')}
                disabled={localPlayer.scrap < 40 || localPlayer.grenades >= 5}
                className="rounded-lg border border-white/10 bg-[#0B0E14] p-4 text-left hover:border-amber-400/60 disabled:opacity-45 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-slate-100">Frag Grenade</span>
                  <span className="font-mono-tabular text-xs font-semibold text-amber-400">40 Scrap</span>
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Owned: {localPlayer.grenades} / 5 · High-explosive blast on [G]
                </div>
              </button>

              <button
                onClick={() => onBuyItem('turret')}
                disabled={localPlayer.scrap < 90 || localPlayer.turretCharges >= 3}
                className="rounded-lg border border-white/10 bg-[#0B0E14] p-4 text-left hover:border-amber-400/60 disabled:opacity-45 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-slate-100">Sentry Turret</span>
                  <span className="font-mono-tabular text-xs font-semibold text-amber-400">90 Scrap</span>
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Owned: {localPlayer.turretCharges} / 3 · Autonomous targeting [F]
                </div>
              </button>

              <button
                onClick={() => onBuyItem('armor')}
                disabled={localPlayer.scrap < 50 || localPlayer.armor >= localPlayer.maxArmor}
                className="rounded-lg border border-white/10 bg-[#0B0E14] p-4 text-left hover:border-amber-400/60 disabled:opacity-45 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-slate-100">Armor Plates</span>
                  <span className="font-mono-tabular text-xs font-semibold text-sky-400">50 Scrap</span>
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Restore armor to {localPlayer.maxArmor}
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && snapshot.wavePhase !== 'gameover' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0B0E14]/82 pointer-events-auto p-6">
          <div className="max-w-sm w-full rounded-xl border border-white/15 bg-[#141922] p-6 space-y-4 text-center">
            <h2 className="font-display text-2xl font-bold text-slate-100">Deployment Paused</h2>
            <p className="text-sm text-slate-400">
              Wave {snapshot.wave} · {localPlayer.kills} Eliminations
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                onClick={onTogglePause}
                className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer"
              >
                Resume Match
              </button>
              <button
                onClick={onQuitMatch}
                className="w-full py-2.5 rounded-lg border border-white/15 text-slate-200 font-semibold text-sm hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Summary */}
      {snapshot.wavePhase === 'gameover' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0B0E14]/88 pointer-events-auto p-6">
          <div className="max-w-md w-full rounded-xl border border-red-500/35 bg-[#141922] p-7 space-y-5 text-center">
            <div>
              <div className="text-xs font-semibold text-red-400">Outpost Overrun</div>
              <h2 className="font-display text-3xl font-bold text-slate-100 mt-1">
                Deployment Ended
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-lg border border-white/10 bg-[#0B0E14] p-4">
              <div>
                <div className="text-xs text-slate-400">Wave</div>
                <div className="font-mono-tabular text-xl font-bold text-amber-400">
                  {snapshot.wave}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Kills</div>
                <div className="font-mono-tabular text-xl font-bold text-slate-100">
                  {localPlayer.kills}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Score</div>
                <div className="font-mono-tabular text-xl font-bold text-emerald-400">
                  {localPlayer.score.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {!isCoop && (
                <button
                  onClick={onRestartSolo}
                  className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer"
                >
                  Deploy Again
                </button>
              )}
              <button
                onClick={onQuitMatch}
                className="w-full py-2.5 rounded-lg border border-white/15 text-slate-200 font-semibold text-sm hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
