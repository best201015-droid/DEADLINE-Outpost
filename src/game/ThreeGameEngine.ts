import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio.ts';
import { groundHeightAt } from './constants.ts';
import {
  buildArenaEnvironment,
  createBarricadeRig,
  createPickupMesh,
  createSurvivorRig,
  createTurretRig,
  createWeaponGroup,
  createZombieRig,
  type BarricadeRig,
  type SurvivorRig,
  type TurretRig,
  type ZombieRig,
} from './models.ts';
import { isForcedLandscape, toAppCoords } from '../lib/orientation.ts';
import { createProceduralTextures, type ProceduralTextureSet } from './textures.ts';
import type {
  CameraMode,
  GameEventMessage,
  MatchSnapshot,
  PlayerEntity,
  WeaponId,
  ZombieEntity,
} from './types.ts';

interface TracerFX {
  line: THREE.Line;
  ttl: number;
}

interface BurstFX {
  mesh: THREE.Mesh;
  ttl: number;
  maxTtl: number;
  expandSpeed: number;
}

export interface EngineControlCallbacks {
  onHitMarker?: (isHeadshot: boolean) => void;
  onLocalDamage?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onContextLost?: (lost: boolean) => void;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _mouse = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);
const _raycaster = new THREE.Raycaster();

export class ThreeGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  private clock = new THREE.Clock();
  private playerRigs = new Map<string, { rig: SurvivorRig; weaponId: WeaponId; tx: number; tz: number; tyaw: number }>();
  private zombieRigs = new Map<string, { rig: ZombieRig; tx: number; tz: number; tyaw: number }>();
  private pickupMeshes = new Map<string, THREE.Group>();
  private turretRigs = new Map<string, TurretRig>();
  private barricadeRigs = new Map<string, BarricadeRig>();
  private acidMeshes = new Map<string, THREE.Mesh>();
  private tracers: TracerFX[] = [];
  private bursts: BurstFX[] = [];
  private lampLights: THREE.PointLight[] = [];

  private latestSnapshot: MatchSnapshot | null = null;
  private localPlayerId: string | null = null;
  private isMenuOrbit = true;
  private cameraMode: CameraMode = 'shoulder';
  private isAds = false;
  private yaw = 0;
  private pitch = 0.28;
  private mouseNdcX = 0;
  private mouseNdcY = 0;
  private pointerLocked = false;
  private lastLocalHp = 100;

  private callbacks: EngineControlCallbacks;
  private onBeforeRenderStep: ((dt: number, yaw: number) => void) | null = null;

  constructor(container: HTMLElement, callbacks: EngineControlCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d16);
    this.scene.fog = new THREE.FogExp2(0x090d16, 0.017);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 220);
    this.camera.position.set(0, 14, 24);

    // 3-Point Moonlit Outpost Lighting Rig
    const hemi = new THREE.HemisphereLight(0x64748b, 0x1e293b, 0.95);
    this.scene.add(hemi);

    const moonKey = new THREE.DirectionalLight(0xcbd5e1, 1.55);
    moonKey.position.set(28, 42, 20);
    moonKey.castShadow = !this.isSoftwareGl;
    moonKey.shadow.mapSize.set(1024, 1024);
    moonKey.shadow.camera.left = -38;
    moonKey.shadow.camera.right = 38;
    moonKey.shadow.camera.top = 38;
    moonKey.shadow.camera.bottom = -38;
    moonKey.shadow.camera.near = 2;
    moonKey.shadow.camera.far = 110;
    moonKey.shadow.bias = -0.0005;
    moonKey.shadow.normalBias = 0.02;
    this.scene.add(moonKey);

    const rimLight = new THREE.DirectionalLight(0xf59e0b, 0.55);
    rimLight.position.set(-28, 16, -24);
    this.scene.add(rimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    const env = buildArenaEnvironment(this.scene, this.textures, !this.isSoftwareGl);
    this.lampLights = env.lampLights;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('mousemove', this.handleMouseMove);

    this.clock.start();
    this.tick();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost?.(false);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange?.(this.pointerLocked);
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.isMenuOrbit) return;
    if (this.pointerLocked) {
      const sens = this.isAds ? 0.0014 : 0.0022;
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-0.25, Math.min(0.75, this.pitch + e.movementY * sens));
    } else {
      const canvas = this.renderer.domElement;
      if (isForcedLandscape()) {
        // App is CSS-rotated on mobile portrait; map into its local space.
        const p = toAppCoords(e.clientX, e.clientY);
        this.mouseNdcX = (p.x / (canvas.clientWidth || 1)) * 2 - 1;
        this.mouseNdcY = -(p.y / (canvas.clientHeight || 1)) * 2 + 1;
      } else {
        const rect = canvas.getBoundingClientRect();
        this.mouseNdcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouseNdcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      }
    }
  };

  public requestPointerLock(): void {
    if (this.cameraMode !== 'isometric' && this.renderer.domElement.requestPointerLock) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Fallback cursor aiming works automatically
      }
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  public setMenuOrbit(active: boolean): void {
    this.isMenuOrbit = active;
    if (active) {
      this.exitPointerLock();
      this.clearDynamicEntities();
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (mode === 'isometric') {
      this.exitPointerLock();
    }
  }

  public setAds(ads: boolean): void {
    this.isAds = ads;
  }

  public setStepHandler(fn: ((dt: number, yaw: number) => void) | null): void {
    this.onBeforeRenderStep = fn;
  }

  public getCurrentAimYaw(): number {
    if (!this.pointerLocked && this.localPlayerId) {
      const localRig = this.playerRigs.get(this.localPlayerId);
      if (localRig) {
        _mouse.set(this.mouseNdcX, this.mouseNdcY);
        _raycaster.setFromCamera(_mouse, this.camera);
        if (_raycaster.ray.intersectPlane(_groundPlane, _vec3A)) {
          const dx = _vec3A.x - localRig.rig.root.position.x;
          const dz = _vec3A.z - localRig.rig.root.position.z;
          if (dx * dx + dz * dz > 0.05) {
            this.yaw = Math.atan2(dx, dz);
          }
        }
      }
    }
    return this.yaw;
  }

  public applySnapshot(snapshot: MatchSnapshot, localPlayerId: string): void {
    this.latestSnapshot = snapshot;
    this.localPlayerId = localPlayerId;

    // 1. Sync Players
    const activePlayerIds = new Set<string>();
    const colors = [0xf59e0b, 0x38bdf8, 0x10b981, 0xa855f7];
    let colorIdx = 0;

    for (const p of snapshot.players) {
      activePlayerIds.add(p.id);
      const isLocal = p.id === localPlayerId;
      let entry = this.playerRigs.get(p.id);
      if (!entry) {
        const rig = createSurvivorRig(
          isLocal,
          colors[colorIdx % colors.length],
          this.textures.contactShadow,
          !this.isSoftwareGl,
        );
        rig.weaponMount.add(createWeaponGroup(p.weaponId));
        rig.root.position.set(p.x, groundHeightAt(p.x, p.z), p.z);
        this.scene.add(rig.root);
        entry = { rig, weaponId: p.weaponId, tx: p.x, tz: p.z, tyaw: p.yaw };
        this.playerRigs.set(p.id, entry);
      }
      colorIdx++;

      if (entry.weaponId !== p.weaponId) {
        // Swap weapon mesh cleanly
        for (let c = entry.rig.weaponMount.children.length - 1; c >= 0; c--) {
          const child = entry.rig.weaponMount.children[c];
          if (child !== entry.rig.muzzleFlash) {
            entry.rig.weaponMount.remove(child);
          }
        }
        entry.rig.weaponMount.add(createWeaponGroup(p.weaponId));
        entry.weaponId = p.weaponId;
      }

      entry.tx = p.x;
      entry.tz = p.z;
      entry.tyaw = p.yaw;
      entry.rig.root.visible = p.alive;
      entry.rig.muzzleFlash.visible = p.muzzleFlashTimer > 0;
      if (entry.rig.flashlight) {
        entry.rig.flashlight.intensity = p.flashlightOn ? 36 : 0;
      }

      if (isLocal) {
        if (p.hp < this.lastLocalHp - 1) {
          soundEngine.playDamage();
          this.callbacks.onLocalDamage?.();
        }
        this.lastLocalHp = p.hp;
      }
    }

    for (const [id, entry] of this.playerRigs) {
      if (!activePlayerIds.has(id)) {
        this.scene.remove(entry.rig.root);
        this.playerRigs.delete(id);
      }
    }

    // 2. Sync Zombies
    const activeZombieIds = new Set<string>();
    for (const z of snapshot.zombies) {
      activeZombieIds.add(z.id);
      let entry = this.zombieRigs.get(z.id);
      if (!entry) {
        const rig = createZombieRig(z.type, this.textures.contactShadow, !this.isSoftwareGl);
        rig.root.position.set(z.x, groundHeightAt(z.x, z.z), z.z);
        this.scene.add(rig.root);
        entry = { rig, tx: z.x, tz: z.z, tyaw: z.yaw };
        this.zombieRigs.set(z.id, entry);
      }
      entry.tx = z.x;
      entry.tz = z.z;
      entry.tyaw = z.yaw;

      const hpRatio = Math.max(0, Math.min(1, z.hp / z.maxHp));
      entry.rig.hpBarGroup.visible = hpRatio < 0.99;
      entry.rig.hpBarFill.scale.x = Math.max(0.01, hpRatio);
      entry.rig.hpBarGroup.quaternion.copy(this.camera.quaternion);

      for (const m of entry.rig.bodyMats) {
        if (z.hitFlash > 0) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.65;
        } else {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }
    }

    for (const [id, entry] of this.zombieRigs) {
      if (!activeZombieIds.has(id)) {
        this.scene.remove(entry.rig.root);
        this.zombieRigs.delete(id);
      }
    }

    // 3. Sync Pickups
    const activePickups = new Set<string>();
    for (const pk of snapshot.pickups) {
      activePickups.add(pk.id);
      if (!this.pickupMeshes.has(pk.id)) {
        const mesh = createPickupMesh(pk.type);
        mesh.position.set(pk.x, groundHeightAt(pk.x, pk.z), pk.z);
        this.scene.add(mesh);
        this.pickupMeshes.set(pk.id, mesh);
      }
    }
    for (const [id, mesh] of this.pickupMeshes) {
      if (!activePickups.has(id)) {
        this.scene.remove(mesh);
        this.pickupMeshes.delete(id);
      }
    }

    // 4. Sync Sentry Turrets
    const activeTurrets = new Set<string>();
    for (const t of snapshot.turrets) {
      activeTurrets.add(t.id);
      let rig = this.turretRigs.get(t.id);
      if (!rig) {
        rig = createTurretRig(this.textures.contactShadow);
        rig.root.position.set(t.x, groundHeightAt(t.x, t.z), t.z);
        this.scene.add(rig.root);
        this.turretRigs.set(t.id, rig);
      }
      rig.head.rotation.y = t.yaw;
      rig.muzzleFlash.visible = t.fireTimer > 0.14;
    }
    for (const [id, rig] of this.turretRigs) {
      if (!activeTurrets.has(id)) {
        this.scene.remove(rig.root);
        this.turretRigs.delete(id);
      }
    }

    // 5. Sync Barricades
    for (const b of snapshot.barricades) {
      let rig = this.barricadeRigs.get(b.id);
      if (!rig) {
        rig = createBarricadeRig(b.x, b.z, b.rotationY, this.textures);
        this.scene.add(rig.root);
        this.barricadeRigs.set(b.id, rig);
      }
      const ratio = b.hp / b.maxHp;
      rig.beams[0].visible = ratio > 0;
      rig.beams[1].visible = ratio > 0.34;
      rig.beams[2].visible = ratio > 0.67;
    }

    // 6. Sync Acid Hazards
    const activeAcids = new Set<string>();
    for (const h of snapshot.acidHazards) {
      activeAcids.add(h.id);
      if (!this.acidMeshes.has(h.id)) {
        const pool = new THREE.Mesh(
          new THREE.CircleGeometry(h.radius, 20),
          new THREE.MeshBasicMaterial({
            color: 0x84cc16,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
          }),
        );
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(h.x, groundHeightAt(h.x, h.z) + 0.04, h.z);
        this.scene.add(pool);
        this.acidMeshes.set(h.id, pool);
      }
    }
    for (const [id, mesh] of this.acidMeshes) {
      if (!activeAcids.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.acidMeshes.delete(id);
      }
    }

    // 7. Process Combat FX Events
    for (const ev of snapshot.events) {
      this.spawnEventFX(ev);
    }
  }

  private spawnEventFX(ev: GameEventMessage): void {
    if (ev.kind === 'shot' && ev.x !== undefined && ev.tx !== undefined) {
      soundEngine.playShot(ev.weaponId || 'pistol');
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(ev.x, ev.y ?? 1.2, ev.z ?? 0),
        new THREE.Vector3(ev.tx, ev.ty ?? 1.2, ev.tz ?? 0),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: ev.weaponId === 'rifle' ? 0x38bdf8 : 0xfef08a,
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);
      this.tracers.push({ line, ttl: 0.065 });
    } else if (ev.kind === 'explosion' && ev.x !== undefined) {
      soundEngine.playExplosion();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 12),
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.8,
          wireframe: false,
        }),
      );
      sphere.position.set(ev.x, ev.y ?? 0.5, ev.z ?? 0);
      this.scene.add(sphere);
      this.bursts.push({ mesh: sphere, ttl: 0.42, maxTtl: 0.42, expandSpeed: 15 });
    } else if (ev.kind === 'hit' && ev.x !== undefined) {
      soundEngine.playHit(Boolean(ev.isHeadshot));
      this.callbacks.onHitMarker?.(Boolean(ev.isHeadshot));
      const splat = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 6, 6),
        new THREE.MeshBasicMaterial({
          color: ev.isHeadshot ? 0xfbbf24 : 0xdc2626,
          transparent: true,
          opacity: 0.85,
        }),
      );
      splat.position.set(ev.x, ev.y ?? 1.1, ev.z ?? 0);
      this.scene.add(splat);
      this.bursts.push({ mesh: splat, ttl: 0.16, maxTtl: 0.16, expandSpeed: 3.5 });
    } else if (ev.kind === 'wave') {
      soundEngine.playWaveHorn();
    }
  }

  private clearDynamicEntities(): void {
    for (const entry of this.playerRigs.values()) this.scene.remove(entry.rig.root);
    this.playerRigs.clear();
    for (const entry of this.zombieRigs.values()) this.scene.remove(entry.rig.root);
    this.zombieRigs.clear();
    for (const m of this.pickupMeshes.values()) this.scene.remove(m);
    this.pickupMeshes.clear();
    for (const r of this.turretRigs.values()) this.scene.remove(r.root);
    this.turretRigs.clear();
    for (const m of this.acidMeshes.values()) this.scene.remove(m);
    this.acidMeshes.clear();
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    if (this.onBeforeRenderStep && !this.isMenuOrbit) {
      const aimYaw = this.getCurrentAimYaw();
      this.onBeforeRenderStep(dt, aimYaw);
    }

    // Lamp subtle atmospheric hum
    for (let i = 0; i < this.lampLights.length; i++) {
      this.lampLights[i].intensity = 22 + Math.sin(elapsed * 4.2 + i * 2.1) * 2.5;
    }

    // Animate players smoothly
    if (this.latestSnapshot) {
      for (const p of this.latestSnapshot.players) {
        const entry = this.playerRigs.get(p.id);
        if (!entry) continue;
        const rx = THREE.MathUtils.damp(entry.rig.root.position.x, entry.tx, 18, dt);
        const rz = THREE.MathUtils.damp(entry.rig.root.position.z, entry.tz, 18, dt);
        entry.rig.root.position.set(rx, groundHeightAt(rx, rz), rz);
        entry.rig.root.rotation.y = entry.tyaw;

        if (p.downed) {
          entry.rig.torso.rotation.x = Math.PI / 2.4;
        } else {
          entry.rig.torso.rotation.x = 0;
          const moving = Math.hypot(p.vx, p.vz) > 0.25;
          const swing = moving ? Math.sin(p.animPhase) * 0.55 : 0;
          entry.rig.leftLeg.rotation.x = swing;
          entry.rig.rightLeg.rotation.x = -swing;
          entry.rig.rightArm.rotation.x = p.isReloading ? 0.5 : 0;
        }
      }

      // Animate zombies smoothly
      for (const z of this.latestSnapshot.zombies) {
        const entry = this.zombieRigs.get(z.id);
        if (!entry) continue;
        const rx = THREE.MathUtils.damp(entry.rig.root.position.x, entry.tx, 14, dt);
        const rz = THREE.MathUtils.damp(entry.rig.root.position.z, entry.tz, 14, dt);
        entry.rig.root.position.set(rx, groundHeightAt(rx, rz), rz);
        entry.rig.root.rotation.y = entry.tyaw;

        const swing = Math.sin(z.animPhase) * 0.45;
        entry.rig.leftLeg.rotation.x = swing;
        entry.rig.rightLeg.rotation.x = -swing;
        entry.rig.bodyGroup.rotation.z = z.state === 'staggered' ? -0.3 : Math.sin(z.animPhase * 0.5) * 0.06;
        if (z.state === 'attack' || z.state === 'breach') {
          entry.rig.leftArm.rotation.x = -Math.PI / 2.2 + Math.sin(elapsed * 12) * 0.55;
          entry.rig.rightArm.rotation.x = -Math.PI / 2.2 + Math.sin(elapsed * 12) * 0.55;
        } else {
          entry.rig.leftArm.rotation.x = -Math.PI / 2.3 + swing * 0.3;
          entry.rig.rightArm.rotation.x = -Math.PI / 2.3 - swing * 0.3;
        }
      }
    }

    // Rotate pickups gently
    for (const mesh of this.pickupMeshes.values()) {
      mesh.rotation.y += dt * 1.8;
    }

    // Update FX
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.ttl -= dt;
      if (tr.ttl <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.ttl -= dt;
      if (b.ttl <= 0) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        this.bursts.splice(i, 1);
      } else {
        b.mesh.scale.addScalar(b.expandSpeed * dt);
        const mat = b.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, b.ttl / b.maxTtl);
      }
    }

    // Camera Choreography
    if (this.isMenuOrbit) {
      const a = elapsed * 0.12;
      _vec3A.set(Math.sin(a) * 29, 13.5, Math.cos(a) * 29);
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-4 * dt));
      this.camera.lookAt(0, 1.5, 0);
    } else if (this.localPlayerId) {
      const localEntry = this.playerRigs.get(this.localPlayerId);
      if (localEntry) {
        const px = localEntry.rig.root.position.x;
        const py = localEntry.rig.root.position.y;
        const pz = localEntry.rig.root.position.z;

        const targetFov = this.isAds ? 45 : 62;
        if (Math.abs(this.camera.fov - targetFov) > 0.2) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
          this.camera.updateProjectionMatrix();
        }

        if (this.cameraMode === 'isometric') {
          _vec3A.set(px, py + 19, pz + 14.5);
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _vec3A.x, 10, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _vec3A.y, 10, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _vec3A.z, 10, dt);
          this.camera.lookAt(px, py + 1.0, pz);
        } else if (this.cameraMode === 'fps') {
          localEntry.rig.root.visible = false;
          this.camera.position.set(px, py + 1.58, pz);
          const lookDist = 14;
          _vec3B.set(
            px + Math.sin(this.yaw) * lookDist,
            py + 1.58 - Math.sin(this.pitch) * lookDist * 0.6,
            pz + Math.cos(this.yaw) * lookDist,
          );
          this.camera.lookAt(_vec3B);
        } else {
          // Over-the-Shoulder Tactical
          const distBack = this.isAds ? 4.4 : 6.4;
          const rightOffset = 1.05;
          const sinY = Math.sin(this.yaw);
          const cosY = Math.cos(this.yaw);
          _vec3A.set(
            px - sinY * distBack + cosY * rightOffset,
            py + 2.75 + this.pitch * 3.8,
            pz - cosY * distBack - sinY * rightOffset,
          );
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _vec3A.x, 14, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _vec3A.y, 14, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _vec3A.z, 14, dt);
          _vec3B.set(
            px + sinY * 10 + cosY * 0.4,
            py + 1.35 - this.pitch * 3.5,
            pz + cosY * 10 - sinY * 0.4,
          );
          this.camera.lookAt(_vec3B);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.scheduleAfterDraw();
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private scheduleAfterDraw(): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(this.tick, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(this.tick, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.exitPointerLock();
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
