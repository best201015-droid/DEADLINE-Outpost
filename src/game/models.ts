import * as THREE from 'three';
import { ARENA_OBSTACLES, groundHeightAt } from './constants.ts';
import type { ProceduralTextureSet } from './textures.ts';
import type { PickupType, WeaponId, ZombieType } from './types.ts';

export interface SurvivorRig {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  torso: THREE.Group;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
  muzzleFlash: THREE.Mesh;
  flashlight: THREE.SpotLight | null;
  flashlightTarget: THREE.Object3D | null;
}

export interface ZombieRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  head: THREE.Mesh;
  bodyMats: THREE.MeshStandardMaterial[];
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
}

export interface TurretRig {
  root: THREE.Group;
  head: THREE.Group;
  muzzleFlash: THREE.Mesh;
}

export interface BarricadeRig {
  root: THREE.Group;
  beams: THREE.Mesh[];
}

export function createWeaponGroup(weaponId: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x1e242d,
    metalness: 0.85,
    roughness: 0.25,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.1,
    roughness: 0.78,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: weaponId === 'rifle' ? 0x38bdf8 : weaponId === 'shotgun' ? 0xef4444 : weaponId === 'smg' ? 0xf59e0b : 0x94a3b8,
    metalness: 0.65,
    roughness: 0.35,
  });

  if (weaponId === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.34), gunmetal);
    slide.position.set(0, 0.04, 0.1);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.09), polymer);
    grip.position.set(0, -0.06, -0.02);
    grip.rotation.x = 0.22;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.04), accent);
    sight.position.set(0, 0.09, 0.23);
    g.add(slide, grip, sight);
  } else if (weaponId === 'smg') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.44), polymer);
    receiver.position.set(0, 0.02, 0.16);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 8), gunmetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.46);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.07), gunmetal);
    mag.position.set(0, -0.11, 0.2);
    mag.rotation.x = -0.18;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.22), accent);
    stock.position.set(0, 0.02, -0.12);
    g.add(receiver, barrel, mag, stock);
  } else if (weaponId === 'shotgun') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.48), gunmetal);
    body.position.set(0, 0.02, 0.16);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.54, 10), gunmetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, 0.48);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.22, 10), accent);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.01, 0.45);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.28), polymer);
    stock.position.set(0, -0.02, -0.16);
    g.add(body, barrel, pump, stock);
  } else {
    // Marksman Rifle
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.56), polymer);
    body.position.set(0, 0.02, 0.18);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.62, 10), gunmetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.58);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.28, 10), gunmetal);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.11, 0.22);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 10), accent);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.11, 0.36);
    g.add(body, barrel, scope, lens);
  }
  return g;
}

export function createSurvivorRig(
  isLocalPlayer: boolean,
  accentHex: number,
  contactShadowTex: THREE.Texture,
  enableShadow: boolean,
): SurvivorRig {
  const root = new THREE.Group();

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x263140,
    roughness: 0.82,
    metalness: 0.08,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.36,
    metalness: 0.52,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.24,
    metalness: 0.88,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.8,
    roughness: 0.12,
    metalness: 0.9,
  });

  // Ground contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  // Legs (bottom-center grounded)
  const legGeo = new THREE.BoxGeometry(0.22, 0.72, 0.24);
  const leftLeg = new THREE.Mesh(legGeo, suitMat);
  leftLeg.position.set(-0.14, 0.36, 0);
  leftLeg.castShadow = enableShadow;
  const rightLeg = new THREE.Mesh(legGeo, suitMat);
  rightLeg.position.set(0.14, 0.36, 0);
  rightLeg.castShadow = enableShadow;
  root.add(leftLeg, rightLeg);

  // Torso group
  const torso = new THREE.Group();
  torso.position.set(0, 0.72, 0);
  root.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.3), suitMat);
  chest.position.set(0, 0.32, 0);
  chest.castShadow = enableShadow;
  torso.add(chest);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.34), armorMat);
  vest.position.set(0, 0.35, 0);
  vest.castShadow = enableShadow;
  torso.add(vest);

  // Backpack + radio antenna
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.2), metalMat);
  pack.position.set(0, 0.34, -0.24);
  torso.add(pack);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.46, 6), metalMat);
  antenna.position.set(0.14, 0.74, -0.26);
  torso.add(antenna);

  // Head + tactical helmet + glowing visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), armorMat);
  helmet.position.set(0, 0.82, 0);
  helmet.castShadow = enableShadow;
  torso.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.16), visorMat);
  visor.position.set(0, 0.81, 0.16);
  torso.add(visor);

  // Left support arm
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.16), suitMat);
  leftArm.position.set(-0.34, 0.46, 0.22);
  leftArm.rotation.x = -Math.PI / 3;
  leftArm.rotation.z = 0.25;
  torso.add(leftArm);

  // Right weapon arm
  const rightArm = new THREE.Group();
  rightArm.position.set(0.32, 0.46, 0.06);
  torso.add(rightArm);

  const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.16), suitMat);
  armMesh.position.set(0, -0.1, 0.16);
  armMesh.rotation.x = -Math.PI / 2.3;
  rightArm.add(armMesh);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.08, -0.02, 0.32);
  rightArm.add(weaponMount);

  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 }),
  );
  muzzleFlash.position.set(0, 0.04, 0.72);
  muzzleFlash.visible = false;
  weaponMount.add(muzzleFlash);

  let flashlight: THREE.SpotLight | null = null;
  let flashlightTarget: THREE.Object3D | null = null;
  if (isLocalPlayer) {
    flashlight = new THREE.SpotLight(0xfff1d6, 36, 38, Math.PI / 5.2, 0.55, 1.5);
    flashlight.position.set(0, 0.82, 0.28);
    flashlightTarget = new THREE.Object3D();
    flashlightTarget.position.set(0, 0.4, 14);
    torso.add(flashlight);
    torso.add(flashlightTarget);
    flashlight.target = flashlightTarget;
  }

  return {
    root,
    leftLeg,
    rightLeg,
    torso,
    rightArm,
    weaponMount,
    muzzleFlash,
    flashlight,
    flashlightTarget,
  };
}

export function createZombieRig(
  type: ZombieType,
  contactShadowTex: THREE.Texture,
  enableShadow: boolean,
): ZombieRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const scale = type === 'brute' ? 1.45 : type === 'sprinter' ? 0.95 : 1.0;

  const skinColor =
    type === 'brute'
      ? 0x4b5563
      : type === 'sprinter'
        ? 0x7f1d1d
        : type === 'spitter'
          ? 0x365314
          : 0x4d5e4a;
  const ragColor =
    type === 'brute'
      ? 0x9a3412
      : type === 'sprinter'
        ? 0x1e293b
        : type === 'spitter'
          ? 0x14532d
          : 0x334155;
  const eyeColor =
    type === 'spitter' ? 0x84cc16 : type === 'brute' ? 0xf97316 : 0xef4444;

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.78,
    metalness: 0.05,
  });
  const ragMat = new THREE.MeshStandardMaterial({
    color: ragColor,
    roughness: 0.92,
    metalness: 0.12,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const armorMetal = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    roughness: 0.32,
    metalness: 0.8,
  });

  // Ground contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4 * scale, 1.4 * scale),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  const legGeo = new THREE.BoxGeometry(0.2 * scale, 0.7 * scale, 0.2 * scale);
  const leftLeg = new THREE.Mesh(legGeo, ragMat);
  leftLeg.position.set(-0.14 * scale, 0.35 * scale, 0);
  leftLeg.castShadow = enableShadow;
  const rightLeg = new THREE.Mesh(legGeo, ragMat);
  rightLeg.position.set(0.14 * scale, 0.35 * scale, 0);
  rightLeg.castShadow = enableShadow;
  bodyGroup.add(leftLeg, rightLeg);

  const torsoW = type === 'brute' ? 0.78 : type === 'sprinter' ? 0.44 : 0.5;
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(torsoW, 0.64 * scale, 0.3 * scale),
    ragMat,
  );
  torso.position.set(0, 1.02 * scale, 0);
  torso.castShadow = enableShadow;
  bodyGroup.add(torso);

  // Archetype secondary silhouette detail
  if (type === 'brute') {
    const padL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.44), armorMetal);
    padL.position.set(-0.48, 1.4, 0);
    const padR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.44), armorMetal);
    padR.position.set(0.48, 1.4, 0);
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.36), armorMetal);
    chestPlate.position.set(0, 1.38, 0.04);
    bodyGroup.add(padL, padR, chestPlate);
  } else if (type === 'spitter') {
    const sacMat = new THREE.MeshStandardMaterial({
      color: 0xa3e635,
      emissive: 0x65a30d,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    });
    const sac1 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), sacMat);
    sac1.position.set(-0.1, 1.15, -0.22);
    const sac2 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), sacMat);
    sac2.position.set(0.14, 0.98, -0.2);
    bodyGroup.add(sac1, sac2);
  } else if (type === 'sprinter') {
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.14), skinMat);
    spine.position.set(0, 1.02, -0.16);
    bodyGroup.add(spine);
  }

  // Head + eyes
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.34 * scale, 0.36 * scale, 0.34 * scale), skinMat);
  head.position.set(0, 1.54 * scale, 0.04 * scale);
  head.castShadow = enableShadow;
  bodyGroup.add(head);

  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07 * scale, 0.045 * scale, 0.05 * scale), eyeMat);
  eyeL.position.set(-0.08 * scale, 1.56 * scale, 0.21 * scale);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.07 * scale, 0.045 * scale, 0.05 * scale), eyeMat);
  eyeR.position.set(0.08 * scale, 1.56 * scale, 0.21 * scale);
  bodyGroup.add(eyeL, eyeR);

  // Arms
  const armGeo = new THREE.BoxGeometry(0.15 * scale, 0.56 * scale, 0.15 * scale);
  const leftArm = new THREE.Mesh(armGeo, skinMat);
  leftArm.position.set(-0.34 * scale, 1.24 * scale, 0.22 * scale);
  leftArm.rotation.x = -Math.PI / 2.2;
  const rightArm = new THREE.Mesh(armGeo, skinMat);
  rightArm.position.set(0.34 * scale, 1.24 * scale, 0.22 * scale);
  rightArm.rotation.x = -Math.PI / 2.2;
  bodyGroup.add(leftArm, rightArm);

  // Overhead HP bar (visible when damaged)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.05 * scale, 0);
  hpBarGroup.visible = false;
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9 * scale, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide }),
  );
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86 * scale, 0.07),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
  );
  hpBarFill.position.z = 0.005;
  hpBarGroup.add(bg, hpBarFill);
  root.add(hpBarGroup);

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    head,
    bodyMats: [skinMat, ragMat],
    hpBarFill,
    hpBarGroup,
  };
}

export function createTurretRig(contactShadowTex: THREE.Texture): TurretRig {
  const root = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.65, roughness: 0.28 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.2 });

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false, opacity: 0.45 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  // Tripod legs
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.8, 8), baseMat);
    leg.position.set(Math.sin(a) * 0.26, 0.35, Math.cos(a) * 0.26);
    leg.rotation.z = Math.sin(a) * 0.45;
    leg.rotation.x = -Math.cos(a) * 0.45;
    root.add(leg);
  }

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.55, 10), baseMat);
  column.position.y = 0.72;
  root.add(column);

  const head = new THREE.Group();
  head.position.y = 1.05;
  root.add(head);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.48), headMat);
  head.add(housing);

  const barrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.56, 8), barrelMat);
  barrelL.rotation.x = Math.PI / 2;
  barrelL.position.set(-0.08, 0, 0.42);
  const barrelR = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.56, 8), barrelMat);
  barrelR.rotation.x = Math.PI / 2;
  barrelR.position.set(0.08, 0, 0.42);
  head.add(barrelL, barrelR);

  // Laser sight
  const laser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.45 }),
  );
  laser.rotation.x = Math.PI / 2;
  laser.position.set(0, 0.06, 4.4);
  head.add(laser);

  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 }),
  );
  muzzleFlash.position.set(0, 0, 0.74);
  muzzleFlash.visible = false;
  head.add(muzzleFlash);

  return { root, head, muzzleFlash };
}

export function createPickupMesh(type: PickupType): THREE.Group {
  const g = new THREE.Group();
  const color =
    type === 'ammo'
      ? 0xf59e0b
      : type === 'medkit'
        ? 0x10b981
        : type === 'scrap'
          ? 0x38bdf8
          : 0xa855f7;

  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.6,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.4,
    metalness: 0.2,
  });

  if (type === 'medkit') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.36, 0.42), trimMat);
    box.position.y = 0.45;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.44), mat);
    crossH.position.y = 0.45;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.44), mat);
    crossV.position.y = 0.45;
    g.add(box, crossH, crossV);
  } else if (type === 'ammo') {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.38, 0.36), mat);
    crate.position.y = 0.45;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.4), trimMat);
    lid.position.y = 0.65;
    g.add(crate, lid);
  } else if (type === 'scrap') {
    const gear = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.08, 8, 12), mat);
    gear.position.y = 0.5;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), trimMat);
    core.position.y = 0.5;
    g.add(gear, core);
  } else {
    // Overdrive core
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mat);
    crystal.position.y = 0.55;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 6, 18), trimMat);
    ring.position.y = 0.55;
    ring.rotation.x = Math.PI / 2;
    g.add(crystal, ring);
  }

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.48, 24),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.05;
  g.add(halo);

  return g;
}

export function createBarricadeRig(x: number, z: number, rotY: number, textures: ProceduralTextureSet): BarricadeRig {
  const root = new THREE.Group();
  root.position.set(x, groundHeightAt(x, z), z);
  root.rotation.y = rotY;

  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.4 });
  const beamMat = new THREE.MeshStandardMaterial({
    map: textures.concreteAlbedo,
    roughness: 0.85,
    metalness: 0.15,
  });

  // Left & right steel stanchions
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.2, 0.45), postMat);
  postL.position.set(-2.6, 1.1, 0);
  const postR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.2, 0.45), postMat);
  postR.position.set(2.6, 1.1, 0);
  root.add(postL, postR);

  const beams: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.34, 0.28), beamMat);
    beam.position.set(0, 0.48 + i * 0.58, 0);
    root.add(beam);
    beams.push(beam);
  }

  return { root, beams };
}

export function buildArenaEnvironment(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  enableShadows: boolean,
): { lampLights: THREE.PointLight[] } {
  const lampLights: THREE.PointLight[] = [];

  // 1. Extended Displaced Terrain (320m x 320m so no void edges exist)
  const terrainGeo = new THREE.PlaneGeometry(320, 320, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    pos.setY(i, groundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainAlbedo,
    roughnessMap: textures.terrainRoughness,
    roughness: 0.92,
    metalness: 0.08,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = enableShadows;
  scene.add(terrain);

  // 2. Central Helipad Pad (offset +0.03m to prevent Z-fighting)
  const helipad = new THREE.Mesh(
    new THREE.CircleGeometry(7.2, 36),
    new THREE.MeshStandardMaterial({
      map: textures.helipadAlbedo,
      roughness: 0.78,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  helipad.rotation.x = -Math.PI / 2;
  helipad.position.y = 0.03;
  helipad.receiveShadow = enableShadows;
  scene.add(helipad);

  // Central Beacon Ring Glow
  const beaconPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.28, 1.1, 10),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.3 }),
  );
  beaconPost.position.set(0, 0.55, 0);
  // Keep helipad center clear; place Armory Supply Terminal at (-5.5, -5.5)
  beaconPost.position.set(-5.8, groundHeightAt(-5.8, -5.8) + 0.55, -5.8);
  scene.add(beaconPost);

  const terminalScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.55, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );
  terminalScreen.position.set(-5.8, groundHeightAt(-5.8, -5.8) + 1.35, -5.8);
  terminalScreen.rotation.y = Math.PI / 4;
  scene.add(terminalScreen);

  // 3. Perimeter Obstacles (Shipping Containers, Bunkers, Watchtowers, Silos, Rocks)
  for (const obs of ARENA_OBSTACLES) {
    const gy = groundHeightAt(obs.x, obs.z);
    const group = new THREE.Group();
    group.position.set(obs.x, gy, obs.z);
    group.rotation.y = obs.rotationY;

    if (obs.kind === 'container') {
      const mat = new THREE.MeshStandardMaterial({
        color: obs.color,
        map: textures.containerAlbedo,
        roughness: 0.62,
        metalness: 0.55,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), mat);
      body.position.y = obs.height / 2;
      body.castShadow = enableShadows;
      body.receiveShadow = enableShadows;
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width + 0.1, 0.14, obs.depth + 0.1),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.3 }),
      );
      trim.position.y = obs.height - 0.07;
      group.add(body, trim);
    } else if (obs.kind === 'bunker') {
      const mat = new THREE.MeshStandardMaterial({
        map: textures.concreteAlbedo,
        roughness: 0.88,
        metalness: 0.1,
      });
      const base = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), mat);
      base.position.y = obs.height / 2;
      base.castShadow = enableShadows;
      base.receiveShadow = enableShadows;
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width + 0.4, 0.25, obs.depth + 0.4),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.35 }),
      );
      roof.position.y = obs.height + 0.1;
      group.add(base, roof);
    } else if (obs.kind === 'tower') {
      const steel = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.35 });
      const cabinMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.3 });
      for (const sx of [-1.1, 1.1]) {
        for (const sz of [-1.1, 1.1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.2, 8), steel);
          leg.position.set(sx, 2.1, sz);
          leg.castShadow = enableShadows;
          group.add(leg);
        }
      }
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 1.8, obs.depth), cabinMat);
      cabin.position.y = 5.0;
      cabin.castShadow = enableShadows;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 0.9, 4), steel);
      roof.position.y = 6.35;
      roof.rotation.y = Math.PI / 4;
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
      );
      beacon.position.y = 6.9;
      group.add(cabin, roof, beacon);
    } else if (obs.kind === 'silo') {
      const tankMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.75, roughness: 0.3 });
      const bandMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.4, roughness: 0.55 });
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, obs.height, 16), tankMat);
      tank.position.y = obs.height / 2;
      tank.castShadow = enableShadows;
      tank.receiveShadow = enableShadows;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.54, 1.54, 0.45, 16), bandMat);
      band.position.y = obs.height * 0.7;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
      dome.position.y = obs.height;
      group.add(tank, band, dome);
    } else {
      const rockMat = new THREE.MeshStandardMaterial({ color: obs.color, roughness: 0.95, metalness: 0.05 });
      const mainRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 1), rockMat);
      mainRock.scale.set(1.1, 0.75, 0.95);
      mainRock.position.y = 0.9;
      mainRock.castShadow = enableShadows;
      const subRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), rockMat);
      subRock.position.set(1.1, 0.55, 0.6);
      group.add(mainRock, subRock);
    }

    scene.add(group);
  }

  // 4. Perimeter Chainlink/Concrete Posts & 4 Floodlight Poles
  const lampCoords: Array<[number, number, number]> = [
    [-14, -14, 0xf59e0b],
    [14, -14, 0x38bdf8],
    [-14, 14, 0x38bdf8],
    [14, 14, 0xf59e0b],
  ];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.3 });
  for (const [lx, lz, lcol] of lampCoords) {
    const gy = groundHeightAt(lx, lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 6.4, 8), poleMat);
    pole.position.set(lx, gy + 3.2, lz);
    scene.add(pole);

    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.18, 0.35),
      new THREE.MeshBasicMaterial({ color: lcol }),
    );
    bulb.position.set(lx, gy + 6.4, lz);
    scene.add(bulb);

    const pLight = new THREE.PointLight(lcol, 24, 34, 1.5);
    pLight.position.set(lx, gy + 6.0, lz);
    scene.add(pLight);
    lampLights.push(pLight);
  }

  // 5. InstancedMesh Pine Forest Surrounding the Outpost (180 trees, natural perimeter!)
  const treeCount = 180;
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 3.2, 7);
  trunkGeo.translate(0, 1.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.95, metalness: 0.02 });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);

  const canopyGeo = new THREE.ConeGeometry(2.1, 6.2, 7);
  canopyGeo.translate(0, 5.2, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1b3b28, roughness: 0.88, metalness: 0.02 });
  const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + Math.sin(i * 1.7) * 0.18;
    const dist = 48 + ((i * 37) % 48);
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    const ty = groundHeightAt(tx, tz);
    const sc = 0.85 + ((i * 19) % 30) / 100; // ±15% natural scale variation

    dummy.position.set(tx, ty - 0.15, tz);
    dummy.rotation.set(0, (i * 0.9) % (Math.PI * 2), 0);
    dummy.scale.set(sc, sc * (0.9 + ((i * 7) % 25) / 100), sc);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);
    canopyMesh.setMatrixAt(i, dummy.matrix);

    tint.setHSL(0.36 + ((i % 7) - 3) * 0.012, 0.35, 0.16 + (i % 5) * 0.025);
    canopyMesh.setColorAt(i, tint);
  }
  trunkMesh.instanceMatrix.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;
  if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  trunkMesh.computeBoundingSphere();
  canopyMesh.computeBoundingSphere();
  scene.add(trunkMesh, canopyMesh);

  return { lampLights };
}
