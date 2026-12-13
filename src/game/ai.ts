import {
  ARENA_OBSTACLES,
  ARENA_RADIUS,
  NAV_CELL_SIZE,
  NAV_GRID_SIZE,
  NAV_WORLD_EXTENT,
} from './constants.ts';
import type { ArenaObstacle, BarricadeState } from './types.ts';

interface HeapNode {
  idx: number;
  f: number;
}

class MinHeap {
  private data: HeapNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(node: HeapNode): void {
    this.data.push(node);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      const tmp = this.data[p];
      this.data[p] = this.data[i];
      this.data[i] = tmp;
      i = p;
    }
  }

  pop(): HeapNode | undefined {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last) {
      this.data[0] = last;
      let i = 0;
      const n = this.data.length;
      while (true) {
        let smallest = i;
        const l = i * 2 + 1;
        const r = i * 2 + 2;
        if (l < n && this.data[l].f < this.data[smallest].f) smallest = l;
        if (r < n && this.data[r].f < this.data[smallest].f) smallest = r;
        if (smallest === i) break;
        const tmp = this.data[i];
        this.data[i] = this.data[smallest];
        this.data[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

export function pointInRotatedBox(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  rotY: number,
  pad = 0,
): boolean {
  const dx = px - cx;
  const dz = pz - cz;
  const cos = Math.cos(-rotY);
  const sin = Math.sin(-rotY);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= halfW + pad && Math.abs(lz) <= halfD + pad;
}

export function resolveCircleObstacle(
  x: number,
  z: number,
  radius: number,
  obs: ArenaObstacle,
): { x: number; z: number } {
  const dx = x - obs.x;
  const dz = z - obs.z;
  const cos = Math.cos(-obs.rotationY);
  const sin = Math.sin(-obs.rotationY);
  let lx = dx * cos - dz * sin;
  let lz = dx * sin + dz * cos;

  const hw = obs.width * 0.5;
  const hd = obs.depth * 0.5;
  const clampedX = Math.max(-hw, Math.min(hw, lx));
  const clampedZ = Math.max(-hd, Math.min(hd, lz));

  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= radius * radius) {
    return { x, z };
  }

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    lx += (diffX / dist) * push;
    lz += (diffZ / dist) * push;
  } else {
    // Center inside box: push out shortest axis
    const penX = hw - Math.abs(lx);
    const penZ = hd - Math.abs(lz);
    if (penX < penZ) {
      lx = lx >= 0 ? hw + radius : -(hw + radius);
    } else {
      lz = lz >= 0 ? hd + radius : -(hd + radius);
    }
  }

  const cosInv = Math.cos(obs.rotationY);
  const sinInv = Math.sin(obs.rotationY);
  return {
    x: obs.x + lx * cosInv - lz * sinInv,
    z: obs.z + lx * sinInv + lz * cosInv,
  };
}

export function resolveArenaCollisions(
  x: number,
  z: number,
  radius: number,
  barricades: BarricadeState[],
  clampRadius = ARENA_RADIUS,
): { x: number; z: number } {
  let px = x;
  let pz = z;

  for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
    const res = resolveCircleObstacle(px, pz, radius, ARENA_OBSTACLES[i]);
    px = res.x;
    pz = res.z;
  }

  for (let i = 0; i < barricades.length; i++) {
    const b = barricades[i];
    if (b.hp <= 0) continue;
    const pseudo: ArenaObstacle = {
      id: b.id,
      kind: 'bunker',
      x: b.x,
      z: b.z,
      width: 5.2,
      depth: 0.9,
      height: 2,
      rotationY: b.rotationY,
      color: 0,
    };
    const res = resolveCircleObstacle(px, pz, radius, pseudo);
    px = res.x;
    pz = res.z;
  }

  const r = Math.hypot(px, pz);
  if (r > clampRadius) {
    const s = clampRadius / r;
    px *= s;
    pz *= s;
  }
  return { x: px, z: pz };
}

export function raycastObstacleDistance(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
): number {
  let closest = maxDist;
  for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
    const obs = ARENA_OBSTACLES[i];
    const cos = Math.cos(-obs.rotationY);
    const sin = Math.sin(-obs.rotationY);
    const rOx = (ox - obs.x) * cos - (oz - obs.z) * sin;
    const rOz = (ox - obs.x) * sin + (oz - obs.z) * cos;
    const rDx = dx * cos - dz * sin;
    const rDz = dx * sin + dz * cos;

    const hw = obs.width * 0.5;
    const hd = obs.depth * 0.5;

    let tmin = 0;
    let tmax = closest;

    if (Math.abs(rDx) < 1e-6) {
      if (rOx < -hw || rOx > hw) continue;
    } else {
      const inv = 1 / rDx;
      let t1 = (-hw - rOx) * inv;
      let t2 = (hw - rOx) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(rDz) < 1e-6) {
      if (rOz < -hd || rOz > hd) continue;
    } else {
      const inv = 1 / rDz;
      let t1 = (-hd - rOz) * inv;
      let t2 = (hd - rOz) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (tmin >= 0 && tmin < closest) {
      closest = tmin;
    }
  }
  return closest;
}

export class NavGrid {
  public readonly blocked: Uint8Array;
  private readonly gScore: Float32Array;
  private readonly closed: Uint8Array;
  private readonly parent: Int32Array;

  constructor() {
    const total = NAV_GRID_SIZE * NAV_GRID_SIZE;
    this.blocked = new Uint8Array(total);
    this.gScore = new Float32Array(total);
    this.closed = new Uint8Array(total);
    this.parent = new Int32Array(total);
    this.rebuildStatic();
  }

  public worldToCell(x: number, z: number): { cx: number; cz: number } {
    const cx = Math.max(
      0,
      Math.min(NAV_GRID_SIZE - 1, Math.floor((x + NAV_WORLD_EXTENT) / NAV_CELL_SIZE)),
    );
    const cz = Math.max(
      0,
      Math.min(NAV_GRID_SIZE - 1, Math.floor((z + NAV_WORLD_EXTENT) / NAV_CELL_SIZE)),
    );
    return { cx, cz };
  }

  public cellToWorld(cx: number, cz: number): { x: number; z: number } {
    return {
      x: -NAV_WORLD_EXTENT + (cx + 0.5) * NAV_CELL_SIZE,
      z: -NAV_WORLD_EXTENT + (cz + 0.5) * NAV_CELL_SIZE,
    };
  }

  public rebuildStatic(barricades?: BarricadeState[]): void {
    this.blocked.fill(0);
    for (let cz = 0; cz < NAV_GRID_SIZE; cz++) {
      for (let cx = 0; cx < NAV_GRID_SIZE; cx++) {
        const { x, z } = this.cellToWorld(cx, cz);
        let isBlocked = false;
        for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
          const obs = ARENA_OBSTACLES[i];
          if (pointInRotatedBox(x, z, obs.x, obs.z, obs.width * 0.5, obs.depth * 0.5, obs.rotationY, 0.55)) {
            isBlocked = true;
            break;
          }
        }
        if (!isBlocked && barricades) {
          for (let i = 0; i < barricades.length; i++) {
            const b = barricades[i];
            if (b.hp > 0 && pointInRotatedBox(x, z, b.x, b.z, 2.6, 0.45, b.rotationY, 0.45)) {
              isBlocked = true;
              break;
            }
          }
        }
        this.blocked[cz * NAV_GRID_SIZE + cx] = isBlocked ? 1 : 0;
      }
    }
  }

  public hasLineOfSight(x1: number, z1: number, x2: number, z2: number): boolean {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) return true;
    const hitDist = raycastObstacleDistance(x1, z1, dx / dist, dz / dist, dist);
    return hitDist >= dist - 0.1;
  }

  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
  ): Array<{ x: number; z: number }> {
    // Fast-path straight line if clear
    if (this.hasLineOfSight(startX, startZ, goalX, goalZ)) {
      return [{ x: goalX, z: goalZ }];
    }

    const start = this.worldToCell(startX, startZ);
    const goal = this.worldToCell(goalX, goalZ);
    const startIdx = start.cz * NAV_GRID_SIZE + start.cx;
    let goalIdx = goal.cz * NAV_GRID_SIZE + goal.cx;

    // If goal cell is blocked, find nearest free neighbor
    if (this.blocked[goalIdx]) {
      outer: for (let r = 1; r <= 3; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = goal.cx + dx;
            const nz = goal.cz + dz;
            if (nx >= 0 && nx < NAV_GRID_SIZE && nz >= 0 && nz < NAV_GRID_SIZE) {
              const ni = nz * NAV_GRID_SIZE + nx;
              if (!this.blocked[ni]) {
                goalIdx = ni;
                break outer;
              }
            }
          }
        }
      }
    }

    const total = NAV_GRID_SIZE * NAV_GRID_SIZE;
    this.gScore.fill(1e9);
    this.closed.fill(0);
    this.parent.fill(-1);

    const open = new MinHeap();
    this.gScore[startIdx] = 0;
    const gCx = goalIdx % NAV_GRID_SIZE;
    const gCz = (goalIdx / NAV_GRID_SIZE) | 0;

    open.push({
      idx: startIdx,
      f: Math.hypot(gCx - start.cx, gCz - start.cz),
    });

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.4142],
      [-1, 1, 1.4142],
      [1, -1, 1.4142],
      [-1, -1, 1.4142],
    ];

    let iterations = 0;
    let found = false;

    while (open.size > 0 && iterations < 900) {
      iterations++;
      const cur = open.pop()!;
      if (cur.idx === goalIdx) {
        found = true;
        break;
      }
      if (this.closed[cur.idx]) continue;
      this.closed[cur.idx] = 1;

      const cx = cur.idx % NAV_GRID_SIZE;
      const cz = (cur.idx / NAV_GRID_SIZE) | 0;
      const curG = this.gScore[cur.idx];

      for (let d = 0; d < 8; d++) {
        const dx = dirs[d][0];
        const dz = dirs[d][1];
        const cost = dirs[d][2];
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= NAV_GRID_SIZE || nz < 0 || nz >= NAV_GRID_SIZE) continue;
        const nIdx = nz * NAV_GRID_SIZE + nx;
        if (this.closed[nIdx] || this.blocked[nIdx]) continue;

        // Prevent diagonal corner cutting
        if (dx !== 0 && dz !== 0) {
          if (
            this.blocked[cz * NAV_GRID_SIZE + nx] ||
            this.blocked[nz * NAV_GRID_SIZE + cx]
          ) {
            continue;
          }
        }

        const tentativeG = curG + cost;
        if (tentativeG < this.gScore[nIdx]) {
          this.gScore[nIdx] = tentativeG;
          this.parent[nIdx] = cur.idx;
          const octileDx = Math.abs(gCx - nx);
          const octileDz = Math.abs(gCz - nz);
          const h =
            Math.max(octileDx, octileDz) + 0.4142 * Math.min(octileDx, octileDz);
          open.push({ idx: nIdx, f: tentativeG + h * 1.1 });
        }
      }
    }

    if (!found) {
      return [{ x: goalX, z: goalZ }];
    }

    const rawPath: Array<{ x: number; z: number }> = [];
    let trace = goalIdx;
    while (trace !== -1 && trace !== startIdx) {
      const tx = trace % NAV_GRID_SIZE;
      const tz = (trace / NAV_GRID_SIZE) | 0;
      rawPath.push(this.cellToWorld(tx, tz));
      trace = this.parent[trace];
    }
    rawPath.reverse();

    // String-pulling path smoothing
    if (rawPath.length <= 2) {
      return rawPath.length > 0 ? rawPath : [{ x: goalX, z: goalZ }];
    }
    const smoothed: Array<{ x: number; z: number }> = [];
    let anchorX = startX;
    let anchorZ = startZ;
    let i = 0;
    while (i < rawPath.length) {
      let furthest = i;
      for (let j = Math.min(rawPath.length - 1, i + 6); j > i; j--) {
        if (this.hasLineOfSight(anchorX, anchorZ, rawPath[j].x, rawPath[j].z)) {
          furthest = j;
          break;
        }
      }
      smoothed.push(rawPath[furthest]);
      anchorX = rawPath[furthest].x;
      anchorZ = rawPath[furthest].z;
      i = furthest + 1;
    }
    if (smoothed.length > 0) {
      smoothed[smoothed.length - 1] = { x: goalX, z: goalZ };
    }
    return smoothed;
  }
}

export class SpatialHashGrid<T extends { x: number; z: number }> {
  private readonly cellSize: number;
  private readonly buckets = new Map<number, T[]>();

  constructor(cellSize = 3.2) {
    this.cellSize = cellSize;
  }

  private key(cx: number, cz: number): number {
    return ((cx + 512) << 12) | (cz + 512);
  }

  public clear(): void {
    this.buckets.clear();
  }

  public insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cz = Math.floor(item.z / this.cellSize);
    const k = this.key(cx, cz);
    let arr = this.buckets.get(k);
    if (!arr) {
      arr = [];
      this.buckets.set(k, arr);
    }
    arr.push(item);
  }

  public queryNeighbors(x: number, z: number, out: T[]): T[] {
    out.length = 0;
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const arr = this.buckets.get(this.key(cx + dx, cz + dz));
        if (arr) {
          for (let i = 0; i < arr.length; i++) {
            out.push(arr[i]);
          }
        }
      }
    }
    return out;
  }
}
