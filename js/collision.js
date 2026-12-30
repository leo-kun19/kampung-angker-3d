// Spatial Hash Grid 2D + Circle-vs-AABB sliding collision resolution
import { HALF_WORLD, ROAD_CENTERS, ROAD_WIDTH } from './config.js';

export class SpatialCollision {
  constructor(cellSize = 16) {
    this.cellSize = cellSize;
    this.cells = new Map();
    this.aabbs = [];
    this.circles = [];
  }

  clear() {
    this.cells.clear();
    this.aabbs.length = 0;
    this.circles.length = 0;
  }

  _key(cx, cz) {
    return `${cx},${cz}`;
  }

  _insert(entry, minX, minZ, maxX, maxZ) {
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const z0 = Math.floor(minZ / this.cellSize);
    const z1 = Math.floor(maxZ / this.cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = this._key(cx, cz);
        let arr = this.cells.get(k);
        if (!arr) {
          arr = [];
          this.cells.set(k, arr);
        }
        arr.push(entry);
      }
    }
  }

  addAABB(x, z, w, d, tag = 'solid') {
    const entry = {
      type: 'aabb',
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      tag,
    };
    this.aabbs.push(entry);
    this._insert(entry, entry.minX, entry.minZ, entry.maxX, entry.maxZ);
  }

  addCircle(x, z, r, tag = 'tree') {
    const entry = { type: 'circle', x, z, r, tag };
    this.circles.push(entry);
    this._insert(entry, x - r, z - r, x + r, z + r);
  }

  _query(x, z, r) {
    const x0 = Math.floor((x - r) / this.cellSize);
    const x1 = Math.floor((x + r) / this.cellSize);
    const z0 = Math.floor((z - r) / this.cellSize);
    const z1 = Math.floor((z + r) / this.cellSize);
    const seen = new Set();
    const out = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = this.cells.get(this._key(cx, cz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i];
          if (!seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  isBlocked(x, z, r = 0.6) {
    const limit = HALF_WORLD - 2 - r;
    if (x < -limit || x > limit || z < -limit || z > limit) return true;
    const nearby = this._query(x, z, r);
    for (let i = 0; i < nearby.length; i++) {
      const o = nearby[i];
      if (o.type === 'aabb') {
        const cx = Math.max(o.minX, Math.min(x, o.maxX));
        const cz = Math.max(o.minZ, Math.min(z, o.maxZ));
        const dx = x - cx;
        const dz = z - cz;
        if (dx * dx + dz * dz < r * r) return true;
      } else {
        const dx = x - o.x;
        const dz = z - o.z;
        const rr = r + o.r;
        if (dx * dx + dz * dz < rr * rr) return true;
      }
    }
    return false;
  }

  // Circle vs AABB/Circle push-out for smooth wall sliding
  resolve(pos, r) {
    let hit = false;
    const limit = HALF_WORLD - 2 - r;
    if (pos.x < -limit) { pos.x = -limit; hit = true; }
    if (pos.x > limit) { pos.x = limit; hit = true; }
    if (pos.z < -limit) { pos.z = -limit; hit = true; }
    if (pos.z > limit) { pos.z = limit; hit = true; }

    for (let pass = 0; pass < 2; pass++) {
      const nearby = this._query(pos.x, pos.z, r + 0.5);
      for (let i = 0; i < nearby.length; i++) {
        const o = nearby[i];
        if (o.type === 'aabb') {
          const cx = Math.max(o.minX, Math.min(pos.x, o.maxX));
          const cz = Math.max(o.minZ, Math.min(pos.z, o.maxZ));
          const dx = pos.x - cx;
          const dz = pos.z - cz;
          const distSq = dx * dx + dz * dz;
          if (distSq < r * r) {
            hit = true;
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              const push = r - dist;
              pos.x += (dx / dist) * push;
              pos.z += (dz / dist) * push;
            } else {
              // Inside box fallback: push to closest edge
              const dL = Math.abs(pos.x - o.minX);
              const dR = Math.abs(o.maxX - pos.x);
              const dT = Math.abs(pos.z - o.minZ);
              const dB = Math.abs(o.maxZ - pos.z);
              const m = Math.min(dL, dR, dT, dB);
              if (m === dL) pos.x = o.minX - r;
              else if (m === dR) pos.x = o.maxX + r;
              else if (m === dT) pos.z = o.minZ - r;
              else pos.z = o.maxZ + r;
            }
          }
        } else {
          const dx = pos.x - o.x;
          const dz = pos.z - o.z;
          const rr = r + o.r;
          const distSq = dx * dx + dz * dz;
          if (distSq < rr * rr) {
            hit = true;
            const dist = Math.sqrt(distSq) || 0.001;
            const push = rr - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          }
        }
      }
    }
    return hit;
  }

  // 8-direction safe dismount finder for motor
  findSafeSpot(ox, oz, dist = 2.0, r = 0.7) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const tx = ox + Math.cos(a) * dist;
      const tz = oz + Math.sin(a) * dist;
      if (!this.isBlocked(tx, tz, r)) return { x: tx, z: tz };
    }
    // fallback: slightly wider search
    for (let rad = dist + 1.5; rad <= dist + 6; rad += 1.5) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tx = ox + Math.cos(a) * rad;
        const tz = oz + Math.sin(a) * rad;
        if (!this.isBlocked(tx, tz, r)) return { x: tx, z: tz };
      }
    }
    return this.nearestRoadPoint(ox, oz);
  }

  nearestRoadPoint(x, z) {
    let bestX = ROAD_CENTERS[1];
    let bestZ = ROAD_CENTERS[1];
    let bestD = Infinity;
    for (const rc of ROAD_CENTERS) {
      const d1 = Math.abs(x - rc);
      if (d1 < bestD) { bestD = d1; bestX = rc; bestZ = z; }
      const d2 = Math.abs(z - rc);
      if (d2 < bestD) { bestD = d2; bestX = x; bestZ = rc; }
    }
    return {
      x: Math.max(-HALF_WORLD + 8, Math.min(HALF_WORLD - 8, bestX)),
      z: Math.max(-HALF_WORLD + 8, Math.min(HALF_WORLD - 8, bestZ)),
    };
  }

  isOnRoad(x, z, margin = 0) {
    const hw = ROAD_WIDTH / 2 + margin;
    return ROAD_CENTERS.some((rc) => Math.abs(x - rc) < hw || Math.abs(z - rc) < hw);
  }
}
