import {
  ARENA_RADIUS,
  INITIAL_BARRICADES,
  WEAPON_CONFIGS,
  ZOMBIE_STATS,
} from './constants.ts';
import {
  NavGrid,
  SpatialHashGrid,
  raycastObstacleDistance,
  resolveArenaCollisions,
} from './ai.ts';
import type {
  AcidHazard,
  BarricadeState,
  Difficulty,
  GameEventMessage,
  MatchSnapshot,
  PickupEntity,
  PickupType,
  PlayerEntity,
  ProjectileVisual,
  TurretEntity,
  WeaponId,
  WeaponUpgradeLevels,
  ZombieEntity,
  ZombieType,
} from './types.ts';

export interface PlayerInputState {
  moveX: number;
  moveZ: number;
  yaw: number;
  sprint: boolean;
  firing: boolean;
}

export interface MissionMetricDelta {
  kills: number;
  brutes: number;
  headshots: number;
  structures: number;
  waveReached: number;
  coopProgress: number;
}

export class GameSimulation {
  public wave = 1;
  public wavePhase: 'combat' | 'intermission' | 'gameover' = 'combat';
  public intermissionTimer = 0;
  public difficulty: Difficulty;
  public isCoop: boolean;

  public players = new Map<string, PlayerEntity>();
  public playerInputs = new Map<string, PlayerInputState>();
  public playerFireCooldowns = new Map<string, number>();
  public playerUpgrades = new Map<string, WeaponUpgradeLevels>();

  public zombies: ZombieEntity[] = [];
  public pickups: PickupEntity[] = [];
  public turrets: TurretEntity[] = [];
  public barricades: BarricadeState[] = [];
  public acidHazards: AcidHazard[] = [];
  public projectiles: ProjectileVisual[] = [];
  public events: GameEventMessage[] = [];

  public readonly navGrid = new NavGrid();
  private readonly spatialGrid = new SpatialHashGrid<ZombieEntity>(3.4);
  private readonly neighborScratch: ZombieEntity[] = [];

  private pendingSpawns: ZombieType[] = [];
  private spawnTimer = 0;
  private idCounter = 1;
  private barricadeRefreshCounter = 0;

  public missionDelta: MissionMetricDelta = {
    kills: 0,
    brutes: 0,
    headshots: 0,
    structures: 0,
    waveReached: 1,
    coopProgress: 0,
  };

  constructor(difficulty: Difficulty, isCoop: boolean) {
    this.difficulty = difficulty;
    this.isCoop = isCoop;
    this.barricades = INITIAL_BARRICADES.map((b) => ({ ...b }));
    this.navGrid.rebuildStatic(this.barricades);
    this.startWave(1);
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}_${this.idCounter}`;
  }

  public addPlayer(
    id: string,
    name: string,
    upgrades?: WeaponUpgradeLevels,
  ): PlayerEntity {
    const upg: WeaponUpgradeLevels = upgrades || {
      pistol: 0,
      smg: 0,
      shotgun: 0,
      rifle: 0,
      armor: 0,
    };
    this.playerUpgrades.set(id, upg);
    const maxArmor = 50 + upg.armor * 15;
    const angle = (this.players.size * Math.PI) / 2;
    const spawnR = this.players.size === 0 ? 0 : 3.2;

    const p: PlayerEntity = {
      id,
      name,
      x: Math.cos(angle) * spawnR,
      z: Math.sin(angle) * spawnR,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 100,
      maxHp: 100,
      armor: maxArmor,
      maxArmor,
      score: 0,
      kills: 0,
      headshots: 0,
      scrap: 120,
      weaponId: 'pistol',
      unlockedWeapons: ['pistol', 'smg'],
      magAmmo: {
        pistol: WEAPON_CONFIGS.pistol.magSize,
        smg: WEAPON_CONFIGS.smg.magSize,
        shotgun: WEAPON_CONFIGS.shotgun.magSize,
        rifle: WEAPON_CONFIGS.rifle.magSize,
      },
      reserveAmmo: {
        pistol: 999,
        smg: 128,
        shotgun: 24,
        rifle: 36,
      },
      isReloading: false,
      reloadTimer: 0,
      medkits: 1,
      grenades: 2,
      turretCharges: 1,
      overdriveTimer: 0,
      dashCooldown: 0,
      downed: false,
      downedTimer: 0,
      reviveProgress: 0,
      alive: true,
      flashlightOn: true,
      animPhase: 0,
      muzzleFlashTimer: 0,
    };
    this.players.set(id, p);
    this.playerInputs.set(id, {
      moveX: 0,
      moveZ: 0,
      yaw: 0,
      sprint: false,
      firing: false,
    });
    this.playerFireCooldowns.set(id, 0);
    return p;
  }

  public removePlayer(id: string): void {
    this.players.delete(id);
    this.playerInputs.delete(id);
    this.playerFireCooldowns.delete(id);
    this.playerUpgrades.delete(id);
  }

  public setPlayerInput(id: string, input: PlayerInputState): void {
    this.playerInputs.set(id, input);
  }

  public startWave(waveNum: number): void {
    this.wave = waveNum;
    this.wavePhase = 'combat';
    this.missionDelta.waveReached = Math.max(this.missionDelta.waveReached, waveNum);
    const playerScale = Math.max(1, this.players.size);
    const totalCount =
      7 + waveNum * 4 + (playerScale - 1) * 4 + (this.difficulty === 'nightmare' ? 4 : 0);

    const queue: ZombieType[] = [];
    for (let i = 0; i < totalCount; i++) {
      const r = Math.random();
      if (waveNum >= 3 && i === totalCount - 1 && waveNum % 2 === 1) {
        queue.push('brute');
      } else if (waveNum >= 5 && i % 9 === 0) {
        queue.push('brute');
      } else if (waveNum >= 2 && r < Math.min(0.28, 0.08 + waveNum * 0.03)) {
        queue.push('spitter');
      } else if (r < Math.min(0.55, 0.16 + waveNum * 0.05)) {
        queue.push('sprinter');
      } else {
        queue.push('shambler');
      }
    }
    this.pendingSpawns = queue;
    this.spawnTimer = 0.6;
    this.events.push({
      id: this.nextId('ev'),
      kind: 'wave',
      text: `Wave ${waveNum} Incoming`,
    });
  }

  public triggerReload(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || p.isReloading) return;
    const cfg = WEAPON_CONFIGS[p.weaponId];
    if (p.magAmmo[p.weaponId] >= cfg.magSize) return;
    if (p.weaponId !== 'pistol' && p.reserveAmmo[p.weaponId] <= 0) return;
    p.isReloading = true;
    p.reloadTimer = cfg.reloadTime;
  }

  public switchWeapon(playerId: string, weaponId: WeaponId): void {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed) return;
    if (!p.unlockedWeapons.includes(weaponId)) return;
    if (p.weaponId === weaponId) return;
    p.weaponId = weaponId;
    p.isReloading = false;
    p.reloadTimer = 0;
  }

  public useMedkit(playerId: string): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || p.medkits <= 0 || p.hp >= p.maxHp) return false;
    p.medkits -= 1;
    p.hp = Math.min(p.maxHp, p.hp + 55);
    return true;
  }

  public throwGrenade(playerId: string): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || p.grenades <= 0) return false;
    p.grenades -= 1;
    const speed = 15.5;
    const dx = Math.sin(p.yaw);
    const dz = Math.cos(p.yaw);
    this.projectiles.push({
      id: this.nextId('nade'),
      kind: 'grenade',
      x: p.x + dx * 0.6,
      y: 1.4,
      z: p.z + dz * 0.6,
      vx: dx * speed,
      vy: 6.2,
      vz: dz * speed,
      ownerId: p.id,
      ttl: 1.45,
      color: 0x22c55e,
    });
    return true;
  }

  public deployTurret(playerId: string): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed || p.turretCharges <= 0) return false;
    p.turretCharges -= 1;
    const tx = p.x + Math.sin(p.yaw) * 1.8;
    const tz = p.z + Math.cos(p.yaw) * 1.8;
    const pos = resolveArenaCollisions(tx, tz, 0.6, this.barricades, ARENA_RADIUS - 2);
    this.turrets.push({
      id: this.nextId('turret'),
      ownerId: p.id,
      x: pos.x,
      z: pos.z,
      yaw: p.yaw,
      ammo: 90,
      maxAmmo: 90,
      fireTimer: 0,
      ttl: 55,
    });
    this.missionDelta.structures += 1;
    return true;
  }

  public dashPlayer(playerId: string): boolean {
    const p = this.players.get(playerId);
    const inp = this.playerInputs.get(playerId);
    if (!p || !p.alive || p.downed || p.dashCooldown > 0) return false;
    let dx = inp ? inp.moveX : 0;
    let dz = inp ? inp.moveZ : 0;
    const len = Math.hypot(dx, dz);
    if (len < 0.1) {
      dx = Math.sin(p.yaw);
      dz = Math.cos(p.yaw);
    } else {
      dx /= len;
      dz /= len;
    }
    const res = resolveArenaCollisions(p.x + dx * 3.6, p.z + dz * 3.6, 0.5, this.barricades);
    p.x = res.x;
    p.z = res.z;
    p.dashCooldown = 2.4;
    return true;
  }

  public interact(playerId: string): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.alive || p.downed) return false;

    // 1. Revive downed teammate nearby
    for (const mate of this.players.values()) {
      if (mate.id === p.id || !mate.alive || !mate.downed) continue;
      if (Math.hypot(mate.x - p.x, mate.z - p.z) < 2.8) {
        mate.downed = false;
        mate.hp = 55;
        mate.downedTimer = 0;
        this.missionDelta.coopProgress += 1;
        this.events.push({
          id: this.nextId('ev'),
          kind: 'revive',
          text: `${p.name} revived ${mate.name}`,
        });
        return true;
      }
    }

    // 2. Repair nearby damaged barricade (costs 25 scrap)
    for (const b of this.barricades) {
      if (b.hp < b.maxHp && Math.hypot(b.x - p.x, b.z - p.z) < 4.0) {
        if (p.scrap >= 25) {
          p.scrap -= 25;
          b.hp = Math.min(b.maxHp, b.hp + 150);
          this.navGrid.rebuildStatic(this.barricades);
          this.missionDelta.structures += 1;
          return true;
        }
      }
    }
    return false;
  }

  public purchaseArmoryItem(
    playerId: string,
    item: WeaponId | 'ammo' | 'medkit' | 'grenade' | 'turret' | 'armor',
  ): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.alive) return false;

    if (item === 'ammo') {
      if (p.scrap < 35) return false;
      p.scrap -= 35;
      p.reserveAmmo.smg = Math.min(WEAPON_CONFIGS.smg.reserveMax, p.reserveAmmo.smg + 96);
      p.reserveAmmo.shotgun = Math.min(WEAPON_CONFIGS.shotgun.reserveMax, p.reserveAmmo.shotgun + 18);
      p.reserveAmmo.rifle = Math.min(WEAPON_CONFIGS.rifle.reserveMax, p.reserveAmmo.rifle + 24);
      return true;
    }
    if (item === 'medkit') {
      if (p.scrap < 45 || p.medkits >= 4) return false;
      p.scrap -= 45;
      p.medkits += 1;
      return true;
    }
    if (item === 'grenade') {
      if (p.scrap < 40 || p.grenades >= 5) return false;
      p.scrap -= 40;
      p.grenades += 1;
      return true;
    }
    if (item === 'turret') {
      if (p.scrap < 90 || p.turretCharges >= 3) return false;
      p.scrap -= 90;
      p.turretCharges += 1;
      return true;
    }
    if (item === 'armor') {
      if (p.scrap < 50 || p.armor >= p.maxArmor) return false;
      p.scrap -= 50;
      p.armor = p.maxArmor;
      return true;
    }

    // Unlock weapon
    const cfg = WEAPON_CONFIGS[item];
    if (p.unlockedWeapons.includes(item)) {
      this.switchWeapon(playerId, item);
      return true;
    }
    if (p.scrap < cfg.unlockCost) return false;
    p.scrap -= cfg.unlockCost;
    p.unlockedWeapons.push(item);
    p.weaponId = item;
    p.magAmmo[item] = cfg.magSize;
    p.reserveAmmo[item] = Math.min(cfg.reserveMax, cfg.magSize * 3);
    return true;
  }

  public step(dt: number): void {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    if (this.wavePhase === 'gameover') return;

    this.barricadeRefreshCounter += clampedDt;

    // 1. Update Players
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      if (p.muzzleFlashTimer > 0) p.muzzleFlashTimer = Math.max(0, p.muzzleFlashTimer - clampedDt);
      if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - clampedDt);
      if (p.overdriveTimer > 0) p.overdriveTimer = Math.max(0, p.overdriveTimer - clampedDt);

      if (p.downed) {
        p.downedTimer -= clampedDt;
        if (p.downedTimer <= 0) {
          p.alive = false;
        }
        continue;
      }

      const inp = this.playerInputs.get(p.id);
      if (inp) {
        p.yaw = inp.yaw;
        let mx = inp.moveX;
        let mz = inp.moveZ;
        const mLen = Math.hypot(mx, mz);
        if (mLen > 1) {
          mx /= mLen;
          mz /= mLen;
        }
        const speed = (inp.sprint ? 8.2 : 5.6) * (p.overdriveTimer > 0 ? 1.2 : 1.0);
        p.vx = mx * speed;
        p.vz = mz * speed;

        if (mLen > 0.05) {
          const nextPos = resolveArenaCollisions(
            p.x + p.vx * clampedDt,
            p.z + p.vz * clampedDt,
            0.48,
            this.barricades,
          );
          p.x = nextPos.x;
          p.z = nextPos.z;
          p.animPhase += clampedDt * speed * 1.9;
        }
      }

      // Reload timer
      if (p.isReloading) {
        p.reloadTimer -= clampedDt;
        if (p.reloadTimer <= 0) {
          const cfg = WEAPON_CONFIGS[p.weaponId];
          if (p.weaponId === 'pistol') {
            p.magAmmo.pistol = cfg.magSize;
          } else {
            const needed = cfg.magSize - p.magAmmo[p.weaponId];
            const take = Math.min(needed, p.reserveAmmo[p.weaponId]);
            p.magAmmo[p.weaponId] += take;
            p.reserveAmmo[p.weaponId] -= take;
          }
          p.isReloading = false;
          p.reloadTimer = 0;
        }
      }

      // Firing
      const cd = Math.max(0, (this.playerFireCooldowns.get(p.id) || 0) - clampedDt);
      this.playerFireCooldowns.set(p.id, cd);
      if (inp && inp.firing && cd <= 0 && !p.isReloading) {
        this.firePlayerWeapon(p);
      }
    }

    // Check game over
    let anyAlive = false;
    for (const p of this.players.values()) {
      if (p.alive && !p.downed) {
        anyAlive = true;
        break;
      }
    }
    if (!anyAlive && this.players.size > 0) {
      this.wavePhase = 'gameover';
      return;
    }

    // 2. Spawning & Wave Progression
    if (this.wavePhase === 'combat') {
      if (this.pendingSpawns.length > 0) {
        this.spawnTimer -= clampedDt;
        if (this.spawnTimer <= 0 && this.zombies.length < 44) {
          const nextType = this.pendingSpawns.pop()!;
          this.spawnZombie(nextType);
          this.spawnTimer = Math.max(0.32, 1.35 - this.wave * 0.08);
        }
      } else if (this.zombies.length === 0) {
        this.wavePhase = 'intermission';
        this.intermissionTimer = 8.0;
        for (const p of this.players.values()) {
          if (p.alive) {
            p.scrap += 40 + this.wave * 10;
            if (p.downed) {
              p.downed = false;
              p.hp = 65;
            } else {
              p.hp = Math.min(p.maxHp, p.hp + 20);
            }
          }
        }
        if (this.isCoop) {
          this.missionDelta.coopProgress += 1;
        }
      }
    } else if (this.wavePhase === 'intermission') {
      this.intermissionTimer -= clampedDt;
      if (this.intermissionTimer <= 0) {
        this.startWave(this.wave + 1);
      }
    }

    // 3. Spatial Hash & Zombie Algorithmic AI
    this.spatialGrid.clear();
    for (let i = 0; i < this.zombies.length; i++) {
      this.spatialGrid.insert(this.zombies[i]);
    }
    this.updateZombiesAI(clampedDt);

    // 4. Sentry Turrets
    this.updateTurrets(clampedDt);

    // 5. Projectiles (Grenades & Spitter Acid)
    this.updateProjectiles(clampedDt);

    // 6. Acid Hazards
    for (let i = this.acidHazards.length - 1; i >= 0; i--) {
      const h = this.acidHazards[i];
      h.ttl -= clampedDt;
      if (h.ttl <= 0) {
        this.acidHazards.splice(i, 1);
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.alive || p.downed) continue;
        if (Math.hypot(p.x - h.x, p.z - h.z) < h.radius) {
          this.damagePlayer(p, 11 * clampedDt);
        }
      }
    }

    // 7. Pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.ttl -= clampedDt;
      if (pk.ttl <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.alive || p.downed) continue;
        if (Math.hypot(p.x - pk.x, p.z - pk.z) < 1.65) {
          this.collectPickup(p, pk);
          this.pickups.splice(i, 1);
          break;
        }
      }
    }
  }

  private spawnZombie(type: ZombieType): void {
    const base = ZOMBIE_STATS[type];
    const diffMult = this.difficulty === 'nightmare' ? 1.35 : 1.0;
    const waveMult = 1 + (this.wave - 1) * 0.14;
    const hp = Math.round(base.hp * diffMult * waveMult);

    // Spawn outside the 4 perimeter approach sectors
    const gateAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const baseAngle = gateAngles[Math.floor(Math.random() * gateAngles.length)];
    const angle = baseAngle + (Math.random() - 0.5) * 0.55;
    const dist = 40 + Math.random() * 4;

    this.zombies.push({
      id: this.nextId('z'),
      type,
      x: Math.cos(angle) * dist,
      z: Math.sin(angle) * dist,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp,
      maxHp: hp,
      state: 'chase',
      targetId: null,
      targetBarricadeId: null,
      attackTimer: 0,
      staggerTimer: 0,
      path: [],
      pathTimer: Math.random() * 0.35,
      flankSide: Math.random() < 0.5 ? -1 : 1,
      animPhase: Math.random() * Math.PI * 2,
      hitFlash: 0,
    });
  }

  private firePlayerWeapon(p: PlayerEntity): void {
    const cfg = WEAPON_CONFIGS[p.weaponId];
    if (p.magAmmo[p.weaponId] <= 0) {
      this.triggerReload(p.id);
      return;
    }

    p.magAmmo[p.weaponId] -= 1;
    p.muzzleFlashTimer = 0.06;
    const rateMult = p.overdriveTimer > 0 ? 1.35 : 1.0;
    this.playerFireCooldowns.set(p.id, 1 / (cfg.fireRate * rateMult));

    const upgLevel = (this.playerUpgrades.get(p.id)?.[p.weaponId] || 0);
    const dmgBonus = 1 + upgLevel * 0.14;
    const overdriveBonus = p.overdriveTimer > 0 ? 1.45 : 1.0;

    const muzzleX = p.x + Math.sin(p.yaw) * 0.7;
    const muzzleZ = p.z + Math.cos(p.yaw) * 0.7;

    for (let pellet = 0; pellet < cfg.pellets; pellet++) {
      const spreadOffset = (Math.random() - 0.5) * cfg.spread;
      const angle = p.yaw + spreadOffset;
      const dx = Math.sin(angle);
      const dz = Math.cos(angle);
      const maxWallDist = raycastObstacleDistance(muzzleX, muzzleZ, dx, dz, cfg.range);

      // Find intersected zombies along ray sorted by distance
      const hits: Array<{ zombie: ZombieEntity; dist: number; perpDist: number }> = [];
      for (let i = 0; i < this.zombies.length; i++) {
        const z = this.zombies[i];
        const stats = ZOMBIE_STATS[z.type];
        const vx = z.x - muzzleX;
        const vz = z.z - muzzleZ;
        const proj = vx * dx + vz * dz;
        if (proj < 0 || proj > maxWallDist) continue;
        const perp = Math.abs(vx * -dz + vz * dx);
        if (perp <= stats.radius + 0.18) {
          hits.push({ zombie: z, dist: proj, perpDist: perp });
        }
      }
      hits.sort((a, b) => a.dist - b.dist);

      let endDist = maxWallDist;
      const hitLimit = Math.min(cfg.pierce, hits.length);
      for (let h = 0; h < hitLimit; h++) {
        const hit = hits[h];
        const z = hit.zombie;
        const stats = ZOMBIE_STATS[z.type];
        const isCrit = hit.perpDist < stats.radius * 0.38 && Math.random() < 0.55;
        const dmg = cfg.damage * dmgBonus * overdriveBonus * (isCrit ? 1.65 : 1.0);
        this.damageZombie(z, dmg, dx, dz, cfg.knockback, p, isCrit);
        if (h === hitLimit - 1) {
          endDist = hit.dist;
        }
      }

      if (pellet === 0) {
        this.events.push({
          id: this.nextId('shot'),
          kind: 'shot',
          weaponId: p.weaponId,
          x: muzzleX,
          y: 1.25,
          z: muzzleZ,
          tx: muzzleX + dx * endDist,
          ty: 1.25,
          tz: muzzleZ + dz * endDist,
        });
      }
    }

    if (p.magAmmo[p.weaponId] === 0) {
      this.triggerReload(p.id);
    }
  }

  private damageZombie(
    z: ZombieEntity,
    dmg: number,
    dirX: number,
    dirZ: number,
    knockback: number,
    attacker: PlayerEntity | null,
    isHeadshot = false,
  ): void {
    const stats = ZOMBIE_STATS[z.type];
    z.hp -= dmg;
    z.hitFlash = 0.12;

    const kb = knockback / stats.mass;
    const pushed = resolveArenaCollisions(
      z.x + dirX * kb * 0.22,
      z.z + dirZ * kb * 0.22,
      stats.radius,
      this.barricades,
    );
    z.x = pushed.x;
    z.z = pushed.z;

    if (kb > 2.4 && z.type !== 'brute') {
      z.state = 'staggered';
      z.staggerTimer = 0.22;
    }

    if (attacker) {
      this.events.push({
        id: this.nextId('hit'),
        kind: 'hit',
        x: z.x,
        y: stats.height * 0.72,
        z: z.z,
        isHeadshot,
      });
    }

    if (z.hp <= 0) {
      const idx = this.zombies.indexOf(z);
      if (idx !== -1) this.zombies.splice(idx, 1);

      if (attacker) {
        attacker.kills += 1;
        if (isHeadshot) {
          attacker.headshots += 1;
          this.missionDelta.headshots += 1;
        }
        attacker.score += stats.scoreValue + (isHeadshot ? 35 : 0);
        attacker.scrap += stats.scrapDrop;
        this.missionDelta.kills += 1;
        if (z.type === 'brute') {
          this.missionDelta.brutes += 1;
        }
      }

      // Chance to drop field pickup
      const roll = Math.random();
      if (roll < 0.26) {
        let pkType: PickupType = 'ammo';
        if (roll < 0.06) pkType = 'medkit';
        else if (roll < 0.1) pkType = 'overdrive';
        else if (roll < 0.17) pkType = 'scrap';
        this.pickups.push({
          id: this.nextId('pk'),
          type: pkType,
          x: z.x,
          z: z.z,
          amount: pkType === 'scrap' ? 30 : 1,
          ttl: 28,
        });
      }
    }
  }

  private damagePlayer(p: PlayerEntity, rawDmg: number): void {
    if (!p.alive || p.downed) return;
    let remaining = rawDmg;
    if (p.armor > 0) {
      const absorbed = Math.min(p.armor, remaining * 0.65);
      p.armor -= absorbed;
      remaining -= absorbed;
    }
    p.hp -= remaining;
    if (p.hp <= 0) {
      p.hp = 0;
      if (this.isCoop && this.players.size > 1) {
        p.downed = true;
        p.downedTimer = 25;
      } else {
        p.alive = false;
      }
    }
  }

  private collectPickup(p: PlayerEntity, pk: PickupEntity): void {
    if (pk.type === 'ammo') {
      p.reserveAmmo.smg = Math.min(WEAPON_CONFIGS.smg.reserveMax, p.reserveAmmo.smg + 48);
      p.reserveAmmo.shotgun = Math.min(WEAPON_CONFIGS.shotgun.reserveMax, p.reserveAmmo.shotgun + 10);
      p.reserveAmmo.rifle = Math.min(WEAPON_CONFIGS.rifle.reserveMax, p.reserveAmmo.rifle + 14);
    } else if (pk.type === 'medkit') {
      if (p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + 35);
      } else {
        p.medkits = Math.min(4, p.medkits + 1);
      }
    } else if (pk.type === 'scrap') {
      p.scrap += 35;
    } else if (pk.type === 'overdrive') {
      p.overdriveTimer = 10;
    }
  }

  private updateZombiesAI(dt: number): void {
    const activePlayers: PlayerEntity[] = [];
    for (const p of this.players.values()) {
      if (p.alive && !p.downed) activePlayers.push(p);
    }
    if (activePlayers.length === 0) return;

    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      const stats = ZOMBIE_STATS[z.type];
      if (z.hitFlash > 0) z.hitFlash = Math.max(0, z.hitFlash - dt);
      if (z.attackTimer > 0) z.attackTimer = Math.max(0, z.attackTimer - dt);

      if (z.state === 'staggered') {
        z.staggerTimer -= dt;
        if (z.staggerTimer <= 0) z.state = 'chase';
        continue;
      }

      // 1. Target Acquisition (nearest active survivor)
      let target = activePlayers[0];
      let minDist = Math.hypot(target.x - z.x, target.z - z.z);
      for (let j = 1; j < activePlayers.length; j++) {
        const d = Math.hypot(activePlayers[j].x - z.x, activePlayers[j].z - z.z);
        if (d < minDist) {
          minDist = d;
          target = activePlayers[j];
        }
      }
      z.targetId = target.id;

      // 2. Check blocking intact barricade in front of zombie
      let blockingBarricade: BarricadeState | null = null;
      for (let b = 0; b < this.barricades.length; b++) {
        const bar = this.barricades[b];
        if (bar.hp <= 0) continue;
        const db = Math.hypot(bar.x - z.x, bar.z - z.z);
        if (db < 3.2 && minDist > 4.0) {
          blockingBarricade = bar;
          break;
        }
      }

      // 3. FSM Transition Logic
      if (blockingBarricade) {
        z.state = 'breach';
        z.targetBarricadeId = blockingBarricade.id;
      } else if (z.type === 'spitter') {
        if (minDist < 8.0) z.state = 'kite';
        else if (minDist <= stats.attackRange && this.navGrid.hasLineOfSight(z.x, z.z, target.x, target.z)) {
          z.state = 'attack';
        } else {
          z.state = 'chase';
        }
      } else {
        if (minDist <= stats.attackRange) {
          z.state = 'attack';
        } else if (z.type === 'sprinter' && minDist > 5.0 && minDist < 17.0) {
          z.state = 'flank';
        } else {
          z.state = 'chase';
        }
      }

      // 4. Execute FSM State Behavior
      let steerX = 0;
      let steerZ = 0;
      let speedScale = 1.0;

      if (z.state === 'breach' && blockingBarricade) {
        const dx = blockingBarricade.x - z.x;
        const dz = blockingBarricade.z - z.z;
        const d = Math.hypot(dx, dz) || 1;
        z.yaw = Math.atan2(dx, dz);
        if (d > 2.2) {
          steerX = dx / d;
          steerZ = dz / d;
        } else if (z.attackTimer <= 0) {
          z.attackTimer = stats.attackCooldown;
          blockingBarricade.hp = Math.max(0, blockingBarricade.hp - stats.damage * 1.4);
          if (blockingBarricade.hp === 0) {
            this.navGrid.rebuildStatic(this.barricades);
          }
        }
      } else if (z.state === 'attack') {
        const dx = target.x - z.x;
        const dz = target.z - z.z;
        z.yaw = Math.atan2(dx, dz);
        speedScale = 0.15;
        if (z.attackTimer <= 0) {
          z.attackTimer = stats.attackCooldown;
          if (z.type === 'spitter') {
            const d = Math.hypot(dx, dz) || 1;
            const speed = 13.5;
            this.projectiles.push({
              id: this.nextId('acid'),
              kind: 'acid',
              x: z.x,
              y: 1.35,
              z: z.z,
              vx: (dx / d) * speed,
              vy: 2.2,
              vz: (dz / d) * speed,
              ownerId: z.id,
              ttl: 1.6,
              color: 0x84cc16,
            });
          } else {
            this.damagePlayer(target, stats.damage);
          }
        }
      } else if (z.state === 'kite') {
        // Spitter backs away & strafes to maintain optimal firing distance
        const dx = z.x - target.x;
        const dz = z.z - target.z;
        const d = Math.hypot(dx, dz) || 1;
        const perpX = -dz / d;
        const perpZ = dx / d;
        steerX = (dx / d) * 0.75 + perpX * z.flankSide * 0.65;
        steerZ = (dz / d) * 0.75 + perpZ * z.flankSide * 0.65;
        z.yaw = Math.atan2(-dx, -dz);
      } else {
        // A* Pathfinding + Flank Offset
        let goalX = target.x;
        let goalZ = target.z;
        if (z.state === 'flank') {
          const toPlayerX = target.x - z.x;
          const toPlayerZ = target.z - z.z;
          const d = Math.hypot(toPlayerX, toPlayerZ) || 1;
          goalX += (-toPlayerZ / d) * 4.2 * z.flankSide;
          goalZ += (toPlayerX / d) * 4.2 * z.flankSide;
        }

        z.pathTimer -= dt;
        if (z.pathTimer <= 0 || z.path.length === 0) {
          z.pathTimer = 0.35 + Math.random() * 0.25;
          z.path = this.navGrid.findPath(z.x, z.z, goalX, goalZ);
        }

        const wp = z.path[0] || { x: goalX, z: goalZ };
        const dx = wp.x - z.x;
        const dz = wp.z - z.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.1 && z.path.length > 1) {
          z.path.shift();
        }
        if (d > 0.05) {
          steerX = dx / d;
          steerZ = dz / d;
        }
      }

      // 5. Reynolds Separation Force via Spatial Hash
      const neighbors = this.spatialGrid.queryNeighbors(z.x, z.z, this.neighborScratch);
      let sepX = 0;
      let sepZ = 0;
      for (let n = 0; n < neighbors.length; n++) {
        const other = neighbors[n];
        if (other === z) continue;
        const dx = z.x - other.x;
        const dz = z.z - other.z;
        const minSep = stats.radius + ZOMBIE_STATS[other.type].radius + 0.15;
        const distSq = dx * dx + dz * dz;
        if (distSq > 0.0001 && distSq < minSep * minSep) {
          const dist = Math.sqrt(distSq);
          const push = (minSep - dist) / minSep;
          sepX += (dx / dist) * push * 1.4;
          sepZ += (dz / dist) * push * 1.4;
        }
      }

      const combX = steerX + sepX;
      const combZ = steerZ + sepZ;
      const combLen = Math.hypot(combX, combZ);
      if (combLen > 0.01 && z.state !== 'attack') {
        const nx = combX / combLen;
        const nz = combZ / combLen;
        const speed = stats.speed * speedScale * (this.difficulty === 'nightmare' ? 1.12 : 1.0);
        z.vx = nx * speed;
        z.vz = nz * speed;
        const nextPos = resolveArenaCollisions(
          z.x + z.vx * dt,
          z.z + z.vz * dt,
          stats.radius,
          this.barricades,
          ARENA_RADIUS + 4,
        );
        z.x = nextPos.x;
        z.z = nextPos.z;
        z.yaw = Math.atan2(nx, nz);
        z.animPhase += dt * speed * 2.2;
      }
    }
  }

  private updateTurrets(dt: number): void {
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      t.ttl -= dt;
      if (t.ttl <= 0 || t.ammo <= 0) {
        this.turrets.splice(i, 1);
        continue;
      }
      t.fireTimer = Math.max(0, t.fireTimer - dt);

      let nearest: ZombieEntity | null = null;
      let bestDist = 20;
      for (let j = 0; j < this.zombies.length; j++) {
        const z = this.zombies[j];
        const d = Math.hypot(z.x - t.x, z.z - t.z);
        if (d < bestDist && this.navGrid.hasLineOfSight(t.x, t.z, z.x, z.z)) {
          bestDist = d;
          nearest = z;
        }
      }
      if (nearest) {
        const dx = nearest.x - t.x;
        const dz = nearest.z - t.z;
        t.yaw = Math.atan2(dx, dz);
        if (t.fireTimer <= 0) {
          t.fireTimer = 0.22;
          t.ammo -= 1;
          const owner = this.players.get(t.ownerId) || null;
          this.damageZombie(nearest, 18, dx / (bestDist || 1), dz / (bestDist || 1), 1.2, owner, false);
          this.events.push({
            id: this.nextId('tshot'),
            kind: 'shot',
            weaponId: 'smg',
            x: t.x,
            y: 1.05,
            z: t.z,
            tx: nearest.x,
            ty: 1.1,
            tz: nearest.z,
          });
        }
      } else {
        t.yaw += dt * 0.85;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.ttl -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      pr.vy -= 14.5 * dt;

      if (pr.kind === 'grenade') {
        if (pr.y <= 0.15) {
          pr.y = 0.15;
          pr.vx *= 0.45;
          pr.vz *= 0.45;
          pr.vy = Math.abs(pr.vy) * 0.35;
        }
        if (pr.ttl <= 0) {
          const owner = this.players.get(pr.ownerId) || null;
          for (let j = this.zombies.length - 1; j >= 0; j--) {
            const z = this.zombies[j];
            const dist = Math.hypot(z.x - pr.x, z.z - pr.z);
            if (dist <= 6.5) {
              const falloff = 1 - dist / 7.2;
              const dx = (z.x - pr.x) / (dist || 1);
              const dz = (z.z - pr.z) / (dist || 1);
              this.damageZombie(z, 260 * falloff, dx, dz, 10 * falloff, owner, false);
            }
          }
          this.events.push({
            id: this.nextId('exp'),
            kind: 'explosion',
            x: pr.x,
            y: 0.4,
            z: pr.z,
          });
          this.projectiles.splice(i, 1);
        }
      } else if (pr.kind === 'acid') {
        let hit = pr.y <= 0.1 || pr.ttl <= 0;
        if (!hit) {
          for (const p of this.players.values()) {
            if (p.alive && !p.downed && Math.hypot(p.x - pr.x, p.z - pr.z) < 0.85) {
              this.damagePlayer(p, 16);
              hit = true;
              break;
            }
          }
        }
        if (hit) {
          this.acidHazards.push({
            id: this.nextId('pool'),
            x: pr.x,
            z: pr.z,
            radius: 2.3,
            ttl: 5.5,
          });
          this.events.push({
            id: this.nextId('acid'),
            kind: 'acid',
            x: pr.x,
            y: 0.1,
            z: pr.z,
          });
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  public getSnapshot(): MatchSnapshot {
    const out: MatchSnapshot = {
      wave: this.wave,
      wavePhase: this.wavePhase,
      intermissionTimer: Number(this.intermissionTimer.toFixed(1)),
      zombiesRemaining: this.zombies.length + this.pendingSpawns.length,
      players: Array.from(this.players.values()),
      zombies: this.zombies,
      pickups: this.pickups,
      turrets: this.turrets,
      barricades: this.barricades,
      acidHazards: this.acidHazards,
      events: this.events.splice(0, this.events.length),
    };
    return out;
  }
}
