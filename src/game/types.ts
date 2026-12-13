export type WeaponId = 'pistol' | 'smg' | 'shotgun' | 'rifle';
export type ZombieType = 'shambler' | 'sprinter' | 'brute' | 'spitter';
export type ZombieAIState = 'stalk' | 'chase' | 'flank' | 'kite' | 'attack' | 'breach' | 'staggered' | 'dead';
export type Difficulty = 'standard' | 'nightmare';
export type GameMode = 'solo' | 'coop';
export type CameraMode = 'shoulder' | 'isometric' | 'fps';
export type PickupType = 'ammo' | 'medkit' | 'scrap' | 'overdrive';

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  slot: number;
  damage: number;
  fireRate: number; // shots per second
  magSize: number;
  reserveMax: number;
  reloadTime: number; // seconds
  pellets: number;
  spread: number; // radians
  range: number;
  knockback: number;
  pierce: number;
  automatic: boolean;
  unlockCost: number;
  color: string;
}

export interface ZombieStats {
  type: ZombieType;
  label: string;
  hp: number;
  speed: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  radius: number;
  height: number;
  scoreValue: number;
  scrapDrop: number;
  mass: number;
}

export interface ArenaObstacle {
  id: string;
  kind: 'container' | 'bunker' | 'tower' | 'silo' | 'rock';
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotationY: number;
  color: number;
}

export interface BarricadeState {
  id: string;
  label: string;
  x: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
}

export interface ZombieEntity {
  id: string;
  type: ZombieType;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: ZombieAIState;
  targetId: string | null;
  targetBarricadeId: string | null;
  attackTimer: number;
  staggerTimer: number;
  path: Array<{ x: number; z: number }>;
  pathTimer: number;
  flankSide: number; // -1 or 1
  animPhase: number;
  hitFlash: number;
}

export interface PlayerEntity {
  id: string;
  name: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  score: number;
  kills: number;
  headshots: number;
  scrap: number;
  weaponId: WeaponId;
  unlockedWeapons: WeaponId[];
  magAmmo: Record<WeaponId, number>;
  reserveAmmo: Record<WeaponId, number>;
  isReloading: boolean;
  reloadTimer: number;
  medkits: number;
  grenades: number;
  turretCharges: number;
  overdriveTimer: number;
  dashCooldown: number;
  downed: boolean;
  downedTimer: number;
  reviveProgress: number;
  alive: boolean;
  flashlightOn: boolean;
  animPhase: number;
  muzzleFlashTimer: number;
}

export interface PickupEntity {
  id: string;
  type: PickupType;
  x: number;
  z: number;
  amount: number;
  ttl: number;
}

export interface TurretEntity {
  id: string;
  ownerId: string;
  x: number;
  z: number;
  yaw: number;
  ammo: number;
  maxAmmo: number;
  fireTimer: number;
  ttl: number;
}

export interface AcidHazard {
  id: string;
  x: number;
  z: number;
  radius: number;
  ttl: number;
}

export interface ProjectileVisual {
  id: string;
  kind: 'bullet' | 'grenade' | 'acid';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ownerId: string;
  ttl: number;
  color: number;
}

export interface MissionDefinition {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardScrap: number;
  rewardXp: number;
  metric: 'kills' | 'wave' | 'brutes' | 'structures' | 'headshots' | 'coop';
}

export interface MissionProgressEntry {
  progress: number;
  claimed: boolean;
}

export interface WeaponUpgradeLevels {
  pistol: number;
  smg: number;
  shotgun: number;
  rifle: number;
  armor: number;
}

export interface PlayerProfile {
  uid: string;
  displayName: string;
  scrap: number;
  xp: number;
  gamesPlayed: number;
  totalKills: number;
  highestWave: number;
  highestScore: number;
  weaponUpgrades: WeaponUpgradeLevels;
  missionProgress: Record<string, MissionProgressEntry>;
}

export interface LeaderboardEntry {
  id: string;
  uid: string;
  displayName: string;
  score: number;
  wave: number;
  kills: number;
  mode: GameMode;
  difficulty: Difficulty;
}

export interface CoopLobby {
  id: string;
  hostUid: string;
  hostName: string;
  roomName: string;
  inviteCode: string;
  isPrivate: boolean;
  difficulty: Difficulty;
  status: 'waiting' | 'in_game' | 'finished';
  maxPlayers: number;
  playerCount: number;
}

export interface LobbyMember {
  uid: string;
  displayName: string;
  ready: boolean;
}

export interface MatchSnapshot {
  wave: number;
  wavePhase: 'combat' | 'intermission' | 'gameover';
  intermissionTimer: number;
  zombiesRemaining: number;
  players: PlayerEntity[];
  zombies: ZombieEntity[];
  pickups: PickupEntity[];
  turrets: TurretEntity[];
  barricades: BarricadeState[];
  acidHazards: AcidHazard[];
  events: GameEventMessage[];
}

export interface GameEventMessage {
  id: string;
  kind: 'shot' | 'explosion' | 'acid' | 'hit' | 'wave' | 'revive' | 'chat';
  x?: number;
  y?: number;
  z?: number;
  tx?: number;
  ty?: number;
  tz?: number;
  weaponId?: WeaponId;
  text?: string;
  sender?: string;
  isHeadshot?: boolean;
}
