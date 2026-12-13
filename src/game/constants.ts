import type {
  ArenaObstacle,
  BarricadeState,
  MissionDefinition,
  WeaponConfig,
  WeaponId,
  ZombieStats,
  ZombieType,
} from './types.ts';

export const ARENA_RADIUS = 44;
export const NAV_GRID_SIZE = 64;
export const NAV_WORLD_EXTENT = 48; // [-48, +48] -> 96m / 64 = 1.5m per cell
export const NAV_CELL_SIZE = (NAV_WORLD_EXTENT * 2) / NAV_GRID_SIZE;

export const WEAPON_CONFIGS: Record<WeaponId, WeaponConfig> = {
  pistol: {
    id: 'pistol',
    name: 'M9 Tactical',
    slot: 1,
    damage: 34,
    fireRate: 4.5,
    magSize: 15,
    reserveMax: 999,
    reloadTime: 1.15,
    pellets: 1,
    spread: 0.014,
    range: 46,
    knockback: 2.2,
    pierce: 1,
    automatic: false,
    unlockCost: 0,
    color: '#94A3B8',
  },
  smg: {
    id: 'smg',
    name: 'MP5K Vector',
    slot: 2,
    damage: 24,
    fireRate: 11.0,
    magSize: 32,
    reserveMax: 224,
    reloadTime: 1.45,
    pellets: 1,
    spread: 0.042,
    range: 40,
    knockback: 1.4,
    pierce: 1,
    automatic: true,
    unlockCost: 80,
    color: '#F59E0B',
  },
  shotgun: {
    id: 'shotgun',
    name: 'M870 Breacher',
    slot: 3,
    damage: 22,
    fireRate: 1.45,
    magSize: 8,
    reserveMax: 64,
    reloadTime: 1.85,
    pellets: 7,
    spread: 0.14,
    range: 22,
    knockback: 6.8,
    pierce: 1,
    automatic: false,
    unlockCost: 140,
    color: '#EF4444',
  },
  rifle: {
    id: 'rifle',
    name: 'MK14 Marksman',
    slot: 4,
    damage: 95,
    fireRate: 2.6,
    magSize: 12,
    reserveMax: 96,
    reloadTime: 1.75,
    pellets: 1,
    spread: 0.006,
    range: 64,
    knockback: 5.5,
    pierce: 3,
    automatic: false,
    unlockCost: 220,
    color: '#38BDF8',
  },
};

export const ZOMBIE_STATS: Record<ZombieType, ZombieStats> = {
  shambler: {
    type: 'shambler',
    label: 'Shambler',
    hp: 85,
    speed: 3.1,
    damage: 14,
    attackRange: 1.65,
    attackCooldown: 1.1,
    radius: 0.55,
    height: 1.82,
    scoreValue: 100,
    scrapDrop: 12,
    mass: 1.0,
  },
  sprinter: {
    type: 'sprinter',
    label: 'Sprinter',
    hp: 62,
    speed: 6.1,
    damage: 12,
    attackRange: 1.55,
    attackCooldown: 0.8,
    radius: 0.48,
    height: 1.72,
    scoreValue: 140,
    scrapDrop: 16,
    mass: 0.75,
  },
  brute: {
    type: 'brute',
    label: 'Juggernaut Brute',
    hp: 420,
    speed: 2.45,
    damage: 30,
    attackRange: 2.45,
    attackCooldown: 1.65,
    radius: 0.92,
    height: 2.55,
    scoreValue: 380,
    scrapDrop: 48,
    mass: 3.5,
  },
  spitter: {
    type: 'spitter',
    label: 'Acid Spitter',
    hp: 75,
    speed: 3.7,
    damage: 16,
    attackRange: 16.5,
    attackCooldown: 2.6,
    radius: 0.52,
    height: 1.78,
    scoreValue: 180,
    scrapDrop: 22,
    mass: 0.9,
  },
};

export const ARENA_OBSTACLES: ArenaObstacle[] = [
  // Shipping containers forming tactical lanes around the central helipad
  { id: 'cont_nw', kind: 'container', x: -15, z: -13, width: 6.2, depth: 2.6, height: 2.7, rotationY: 0.22, color: 0x7c2d12 },
  { id: 'cont_ne', kind: 'container', x: 16, z: -12, width: 6.2, depth: 2.6, height: 2.7, rotationY: -0.35, color: 0x1e3a5f },
  { id: 'cont_sw', kind: 'container', x: -16, z: 15, width: 6.2, depth: 2.6, height: 2.7, rotationY: -0.25, color: 0x365314 },
  { id: 'cont_se', kind: 'container', x: 14, z: 16, width: 6.2, depth: 2.6, height: 2.7, rotationY: 0.18, color: 0x78350f },
  // Concrete bunkers near outer lanes
  { id: 'bunker_w', kind: 'bunker', x: -24, z: 1, width: 4.0, depth: 5.5, height: 2.4, rotationY: 0.0, color: 0x475569 },
  { id: 'bunker_e', kind: 'bunker', x: 25, z: 2, width: 4.0, depth: 5.5, height: 2.4, rotationY: 0.12, color: 0x475569 },
  // Watchtowers at corners
  { id: 'tower_nw', kind: 'tower', x: -25, z: -24, width: 3.2, depth: 3.2, height: 6.2, rotationY: 0, color: 0x334155 },
  { id: 'tower_se', kind: 'tower', x: 26, z: 25, width: 3.2, depth: 3.2, height: 6.2, rotationY: 0, color: 0x334155 },
  // Fuel silos
  { id: 'silo_n', kind: 'silo', x: -2, z: -22, width: 3.2, depth: 3.2, height: 4.5, rotationY: 0, color: 0x64748b },
  { id: 'silo_s', kind: 'silo', x: 3, z: 23, width: 3.2, depth: 3.2, height: 4.5, rotationY: 0, color: 0x64748b },
  // Natural granite boulder outcrops near perimeter
  { id: 'rock_1', kind: 'rock', x: -32, z: -11, width: 3.6, depth: 3.2, height: 2.2, rotationY: 0.7, color: 0x3f4654 },
  { id: 'rock_2', kind: 'rock', x: 31, z: -15, width: 3.8, depth: 3.4, height: 2.4, rotationY: 1.1, color: 0x3f4654 },
  { id: 'rock_3', kind: 'rock', x: 10, z: -31, width: 3.5, depth: 3.0, height: 2.1, rotationY: 0.3, color: 0x3f4654 },
  { id: 'rock_4', kind: 'rock', x: -12, z: 32, width: 3.8, depth: 3.2, height: 2.3, rotationY: 1.8, color: 0x3f4654 },
];

export const INITIAL_BARRICADES: BarricadeState[] = [
  { id: 'gate_n', label: 'North Gate', x: 0, z: -32, rotationY: 0, hp: 300, maxHp: 300 },
  { id: 'gate_s', label: 'South Gate', x: 0, z: 32, rotationY: 0, hp: 300, maxHp: 300 },
  { id: 'gate_w', label: 'West Gate', x: -32, z: 0, rotationY: Math.PI / 2, hp: 300, maxHp: 300 },
  { id: 'gate_e', label: 'East Gate', x: 32, z: 0, rotationY: Math.PI / 2, hp: 300, maxHp: 300 },
];

export const MISSIONS_CATALOG: MissionDefinition[] = [
  {
    id: 'first_blood',
    title: 'Perimeter Sweep',
    description: 'Eliminate 40 infected across any survival deployment.',
    target: 40,
    rewardScrap: 150,
    rewardXp: 250,
    metric: 'kills',
  },
  {
    id: 'wave_breaker',
    title: 'Hold the Line',
    description: 'Survive up to Wave 5 in Solo or Co-op.',
    target: 5,
    rewardScrap: 250,
    rewardXp: 400,
    metric: 'wave',
  },
  {
    id: 'titan_slayer',
    title: 'Heavy Ordnance',
    description: 'Neutralize 4 Juggernaut Brutes.',
    target: 4,
    rewardScrap: 300,
    rewardXp: 500,
    metric: 'brutes',
  },
  {
    id: 'engineer',
    title: 'Fortress Protocol',
    description: 'Repair barricades or deploy auto-turrets 5 times.',
    target: 5,
    rewardScrap: 200,
    rewardXp: 350,
    metric: 'structures',
  },
  {
    id: 'headhunter',
    title: 'Precision Marksman',
    description: 'Score 30 critical headshots.',
    target: 30,
    rewardScrap: 220,
    rewardXp: 350,
    metric: 'headshots',
  },
  {
    id: 'squad_medic',
    title: 'Squad Solidarity',
    description: 'Clear 3 waves or revive teammates in Online Co-op.',
    target: 3,
    rewardScrap: 350,
    rewardXp: 600,
    metric: 'coop',
  },
];

/**
 * Deterministic terrain elevation function shared identically between
 * Three.js vertex displacement, prop grounding, projectiles, and AI movement.
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  // Flat central helipad/compound up to 24m, gentle tactical micro-terrain 24..44m, rising perimeter cliffs beyond 44m
  const compoundMask = Math.max(0, Math.min(1, (r - 18) / 16));
  const ripple =
    Math.sin(x * 0.09) * Math.cos(z * 0.09) * 0.35 +
    Math.sin(x * 0.045 + z * 0.05) * 0.25;
  const ridgeMask = Math.max(0, r - 45);
  const ridgeHeight =
    ridgeMask > 0
      ? Math.pow(ridgeMask, 1.25) * 0.48 +
        Math.sin(x * 0.16) * Math.cos(z * 0.14) * Math.min(2.8, ridgeMask * 0.22)
      : 0;
  return ripple * compoundMask + ridgeHeight;
}
