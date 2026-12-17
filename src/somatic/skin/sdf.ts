// Somatic skin: signed-distance anatomy. The body surface is the smooth union of anatomical primitives
// (bones, muscle bellies, fat pads, cartilage), each owned by a skeletal segment. Polygonising the field gives
// one continuous, watertight skin; the same field tells every vertex which segments and which muscles it
// belongs to (skinning weights and deformation masks) without any manual painting.

import { V3, clamp } from "../math";

export type PrimKind = "cap" | "ell";
export interface Prim {
  kind: PrimKind;
  seg: number;
  /** Capsule (round cone): a, b, ra, rb. Ellipsoid: a = centre, r = radii (axis aligned in bind space). */
  a: V3; b: V3; ra: number; rb: number; r: V3;
  /** Smooth-union blend radius with what came before. */
  k: number;
  /** Negative primitive (carved, e.g. eye sockets). */
  sub?: boolean;
  muscle?: number;
  breath?: number;
  soft?: number;
  // Precomputed bounds.
  min: V3; max: V3;
  // Round-cone precomputation.
  ba?: V3; l2?: number; rr?: number; a2?: number; il2?: number;
}

export function capsule(seg: number, a: V3, b: V3, ra: number, rb = ra, k = 0.02, extra: Partial<Prim> = {}): Prim {
  const p: Prim = { kind: "cap", seg, a: a.clone(), b: b.clone(), ra, rb, r: new V3(), k, min: new V3(), max: new V3(), ...extra };
  const m = Math.max(ra, rb) + k;
  p.min.set(Math.min(a.x, b.x) - m, Math.min(a.y, b.y) - m, Math.min(a.z, b.z) - m);
  p.max.set(Math.max(a.x, b.x) + m, Math.max(a.y, b.y) + m, Math.max(a.z, b.z) + m);
  p.ba = b.clone().sub(a); p.l2 = p.ba.dot(p.ba); p.rr = ra - rb; p.a2 = p.l2 - p.rr * p.rr; p.il2 = 1 / p.l2;
  return p;
}
export function ellipsoid(seg: number, c: V3, r: V3, k = 0.02, extra: Partial<Prim> = {}): Prim {
  const p: Prim = { kind: "ell", seg, a: c.clone(), b: c.clone(), ra: 0, rb: 0, r: r.clone(), k, min: new V3(), max: new V3(), ...extra };
  p.min.set(c.x - r.x - k, c.y - r.y - k, c.z - r.z - k);
  p.max.set(c.x + r.x + k, c.y + r.y + k, c.z + r.z + k);
  return p;
}

/** Exact round-cone distance (Quilez). */
function roundCone(p: Prim, x: number, y: number, z: number) {
  const a = p.a, ba = p.ba!, l2 = p.l2!, rr = p.rr!, a2 = p.a2!, il2 = p.il2!;
  const pax = x - a.x, pay = y - a.y, paz = z - a.z;
  const yv = pax * ba.x + pay * ba.y + paz * ba.z;
  const zv = yv - l2;
  const qx = pax * l2 - ba.x * yv, qy = pay * l2 - ba.y * yv, qz = paz * l2 - ba.z * yv;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = yv * yv * l2, z2 = zv * zv * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - p.rb;
  if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - p.ra;
  return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - p.ra;
}
/** Ellipsoid distance bound (Quilez's improved approximation). */
function ellipsoidD(p: Prim, x: number, y: number, z: number) {
  const r = p.r, dx = x - p.a.x, dy = y - p.a.y, dz = z - p.a.z;
  const k0 = Math.sqrt((dx / r.x) ** 2 + (dy / r.y) ** 2 + (dz / r.z) ** 2);
  const k1 = Math.sqrt((dx / (r.x * r.x)) ** 2 + (dy / (r.y * r.y)) ** 2 + (dz / (r.z * r.z)) ** 2);
  if (k1 < 1e-9) return -Math.min(r.x, r.y, r.z);
  return (k0 * (k0 - 1)) / k1;
}
export function primDist(p: Prim, x: number, y: number, z: number) {
  return p.kind === "cap" ? roundCone(p, x, y, z) : ellipsoidD(p, x, y, z);
}

function smin(a: number, b: number, k: number) {
  if (k <= 0) return Math.min(a, b);
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}
function smax(a: number, b: number, k: number) { return -smin(-a, -b, k); }

export class Field {
  /** Optional per-point offset (clothing thickness etc.), added after the union near the surface only. */
  offset: ((x: number, y: number, z: number) => number) | null = null;
  private bins: Prim[][] = [];
  private bmin = new V3(); private bsize = 0.06; private bn = [0, 0, 0];
  constructor(public prims: Prim[]) {
    // Spatial bins: each lists the primitives whose blended bounds overlap it (plus a margin), so a sample
    // only visits the handful of primitives that can shape it.
    const lo = new V3(Infinity, Infinity, Infinity), hi = new V3(-Infinity, -Infinity, -Infinity);
    for (const p of prims) { lo.set(Math.min(lo.x, p.min.x), Math.min(lo.y, p.min.y), Math.min(lo.z, p.min.z)); hi.set(Math.max(hi.x, p.max.x), Math.max(hi.y, p.max.y), Math.max(hi.z, p.max.z)); }
    const m = 0.12;
    this.bmin.set(lo.x - m, lo.y - m, lo.z - m);
    const bs = this.bsize;
    this.bn = [Math.ceil((hi.x - lo.x + 2 * m) / bs), Math.ceil((hi.y - lo.y + 2 * m) / bs), Math.ceil((hi.z - lo.z + 2 * m) / bs)];
    const [nx, ny, nz] = this.bn;
    this.bins = new Array(nx * ny * nz);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = this.bmin.x + i * bs, y0 = this.bmin.y + j * bs, z0 = this.bmin.z + k * bs;
      const list: Prim[] = [];
      for (const p of prims) {
        const pad = 0.05;
        if (p.max.x + pad < x0 || p.min.x - pad > x0 + bs || p.max.y + pad < y0 || p.min.y - pad > y0 + bs || p.max.z + pad < z0 || p.min.z - pad > z0 + bs) continue;
        list.push(p);
      }
      this.bins[i + nx * (j + ny * k)] = list;
    }
  }
  eval(x: number, y: number, z: number) {
    const bs = this.bsize, [nx, ny, nz] = this.bn;
    const i = Math.floor((x - this.bmin.x) / bs), j = Math.floor((y - this.bmin.y) / bs), k = Math.floor((z - this.bmin.z) / bs);
    const list = i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz ? this.bins[i + nx * (j + ny * k)] : null;
    if (!list || list.length === 0) return 0.05 + 0.1 * Math.random() * 0; // far outside: any positive
    let d = 1e9;
    for (const p of list) {
      if (p.sub) continue;
      // Bounding box lower bound: skip primitives that cannot affect the blended minimum.
      const bx = Math.max(p.min.x - x, 0, x - p.max.x), by = Math.max(p.min.y - y, 0, y - p.max.y), bz = Math.max(p.min.z - z, 0, z - p.max.z);
      const lb = Math.sqrt(bx * bx + by * by + bz * bz);
      if (lb > d + p.k) continue;
      d = smin(d, primDist(p, x, y, z), p.k);
    }
    for (const p of list) {
      if (!p.sub) continue;
      if (x < p.min.x || x > p.max.x || y < p.min.y || y > p.max.y || z < p.min.z || z > p.max.z) continue;
      d = smax(d, -primDist(p, x, y, z), p.k);
    }
    if (this.offset && d < 0.02 && d > -0.02) d -= this.offset(x, y, z);
    return d;
  }
}

export interface Polygon { positions: Float32Array; normals: Float32Array; indices: Uint32Array; }

/**
 * Narrow-band naive surface nets. A coarse pass finds blocks near the surface; only those are sampled finely.
 * Vertices are then projected onto the zero set along the field gradient, which removes grid stair-steps.
 */
export function polygonise(field: Field, min: V3, max: V3, cell: number, onProgress?: (f: number) => void): Polygon {
  const nx = Math.ceil((max.x - min.x) / cell) + 1, ny = Math.ceil((max.y - min.y) / cell) + 1, nz = Math.ceil((max.z - min.z) / cell) + 1;
  const B = 4; // block size in cells
  const FAR = 1;
  const grid = new Float32Array(nx * ny * nz).fill(FAR);
  const idx = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const bnx = Math.ceil(nx / B), bny = Math.ceil(ny / B), bnz = Math.ceil(nz / B);
  const half = (B * cell * Math.sqrt(3)) / 2 + cell;
  const sampled = new Uint8Array(bnx * bny * bnz);
  for (let bk = 0; bk < bnz; bk++) {
    for (let bj = 0; bj < bny; bj++) {
      for (let bi = 0; bi < bnx; bi++) {
        const cx = min.x + (bi * B + B / 2) * cell, cy = min.y + (bj * B + B / 2) * cell, cz = min.z + (bk * B + B / 2) * cell;
        const dc = field.eval(cx, cy, cz);
        if (Math.abs(dc) <= half) {
          // Neighbouring blocks share boundary cells: mark this block and its lower neighbours active.
          for (let dk = -1; dk <= 0; dk++) for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) {
            const a = bi + di, b = bj + dj, c = bk + dk;
            if (a >= 0 && b >= 0 && c >= 0) sampled[a + bnx * (b + bny * c)] = 1;
          }
        }
        if (Math.abs(dc) > half) { if (dc < 0) { for (let k = bk * B; k <= Math.min(nz - 1, bk * B + B); k++) for (let j = bj * B; j <= Math.min(ny - 1, bj * B + B); j++) for (let i = bi * B; i <= Math.min(nx - 1, bi * B + B); i++) grid[idx(i, j, k)] = -FAR; } continue; }
        for (let k = bk * B; k <= Math.min(nz - 1, bk * B + B); k++)
          for (let j = bj * B; j <= Math.min(ny - 1, bj * B + B); j++)
            for (let i = bi * B; i <= Math.min(nx - 1, bi * B + B); i++) {
              const g = idx(i, j, k);
              if (grid[g] !== FAR && grid[g] !== -FAR) continue;
              grid[g] = field.eval(min.x + i * cell, min.y + j * cell, min.z + k * cell);
            }
      }
    }
    onProgress?.((bk + 1) / bnz * 0.8);
  }
  // Surface nets.
  const vmap = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const active = sampled;
  const cidx = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos: number[] = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let bk = 0; bk < bnz; bk++) for (let bj = 0; bj < bny; bj++) for (let bi = 0; bi < bnx; bi++) {
  if (!active[bi + bnx * (bj + bny * bk)]) continue;
  for (let k = bk * B; k < Math.min(nz - 1, bk * B + B); k++) for (let j = bj * B; j < Math.min(ny - 1, bj * B + B); j++) for (let i = bi * B; i < Math.min(nx - 1, bi * B + B); i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { const o = corners[c]; v[c] = grid[idx(i + o[0], j + o[1], k + o[2])]; if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [e0, e1] of edges) {
      const a = v[e0], b = v[e1];
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b);
      const o0 = corners[e0], o1 = corners[e1];
      sx += o0[0] + (o1[0] - o0[0]) * t; sy += o0[1] + (o1[1] - o0[1]) * t; sz += o0[2] + (o1[2] - o0[2]) * t; n++;
    }
    vmap[cidx(i, j, k)] = pos.length / 3;
    pos.push(min.x + (i + sx / n) * cell, min.y + (j + sy / n) * cell, min.z + (k + sz / n) * cell);
  }
  }
  const tris: number[] = [];
  for (let bk = 0; bk < bnz; bk++) for (let bj = 0; bj < bny; bj++) for (let bi = 0; bi < bnx; bi++) {
  if (!active[bi + bnx * (bj + bny * bk)]) continue;
  for (let k = Math.max(1, bk * B); k < Math.min(nz - 1, bk * B + B); k++) for (let j = Math.max(1, bj * B); j < Math.min(ny - 1, bj * B + B); j++) for (let i = Math.max(1, bi * B); i < Math.min(nx - 1, bi * B + B); i++) {
    const a = grid[idx(i, j, k)];
    const inside = a < 0;
    // Edges along +x, +y, +z from this grid point.
    const bx = grid[idx(i + 1, j, k)], by = grid[idx(i, j + 1, k)], bz = grid[idx(i, j, k + 1)];
    if (i < nx - 1 && inside !== (bx < 0)) quad(cidx(i, j - 1, k - 1), cidx(i, j, k - 1), cidx(i, j, k), cidx(i, j - 1, k), inside);
    if (j < ny - 1 && inside !== (by < 0)) quad(cidx(i - 1, j, k - 1), cidx(i - 1, j, k), cidx(i, j, k), cidx(i, j, k - 1), inside);
    if (k < nz - 1 && inside !== (bz < 0)) quad(cidx(i - 1, j - 1, k), cidx(i, j - 1, k), cidx(i, j, k), cidx(i - 1, j, k), inside);
  }
  }
  function quad(c0: number, c1: number, c2: number, c3: number, flip: boolean) {
    const a = vmap[c0], b = vmap[c1], c = vmap[c2], d = vmap[c3];
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) tris.push(a, b, c, a, c, d); else tris.push(a, c, b, a, d, c);
  }
  onProgress?.(0.9);
  // Project onto the surface and take normals from the field gradient.
  const P = new Float32Array(pos), N = new Float32Array(pos.length);
  const e = cell * 0.25;
  for (let q = 0; q < P.length; q += 3) {
    let x = P[q], y = P[q + 1], z = P[q + 2];
    let gx = 0, gy = 0, gz = 0;
    for (let it = 0; it < 2; it++) {
      const d = field.eval(x, y, z);
      gx = field.eval(x + e, y, z) - field.eval(x - e, y, z);
      gy = field.eval(x, y + e, z) - field.eval(x, y - e, z);
      gz = field.eval(x, y, z + e) - field.eval(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl; gy /= gl; gz /= gl;
      if (it === 1) break;
      const step = clamp(d, -cell * 0.6, cell * 0.6);
      x -= gx * step; y -= gy * step; z -= gz * step;
    }
    P[q] = x; P[q + 1] = y; P[q + 2] = z;
    N[q] = gx; N[q + 1] = gy; N[q + 2] = gz;
  }
  onProgress?.(1);
  return { positions: P, normals: N, indices: new Uint32Array(tris) };
}

/**
 * Ownership of a point by each primitive: softmax over negative distance. Returns per-segment weights (top 4)
 * plus the dominant muscle and the breathing/soft-tissue masks.
 */
export function ownership(prims: Prim[], x: number, y: number, z: number, nSeg: number, sigma: number) {
  const segW = new Float32Array(nSeg);
  let dmin = Infinity;
  const ds = new Float32Array(prims.length);
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    if (p.sub) { ds[i] = Infinity; continue; }
    ds[i] = primDist(p, x, y, z);
    if (ds[i] < dmin) dmin = ds[i];
  }
  let total = 0, muscleW = 0, muscleId = -1, breath = 0, soft = 0, bestM = 0;
  const mW = new Map<number, number>();
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    if (p.sub || ds[i] - dmin > sigma * 8) continue;
    const w = Math.exp(-(ds[i] - dmin) / sigma);
    segW[p.seg] += w; total += w;
    if (p.muscle !== undefined) mW.set(p.muscle, (mW.get(p.muscle) ?? 0) + w);
    breath += (p.breath ?? 0) * w; soft += (p.soft ?? 0) * w;
  }
  for (const [m, w] of mW) if (w > bestM) { bestM = w; muscleId = m; }
  muscleW = total > 0 ? bestM / total : 0;
  for (let s = 0; s < nSeg; s++) segW[s] /= total || 1;
  return { segW, muscleId, muscleW, breath: breath / (total || 1), soft: soft / (total || 1), dmin };
}
