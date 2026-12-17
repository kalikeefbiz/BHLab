// Somatic: minimal allocation-aware vector and quaternion maths. Renderer-agnostic, so the simulation core can
// run headless (tests, servers, tools) and inside any engine. Metres, kilograms, seconds. Y up.

export class V3 {
  constructor(public x = 0, public y = 0, public z = 0) {}
  set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
  setY(y: number) { this.y = y; return this; }
  copy(v: V3) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new V3(this.x, this.y, this.z); }
  add(v: V3) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v: V3) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  scale(s: number) { this.x *= s; this.y *= s; this.z *= s; return this; }
  addScaled(v: V3, s: number) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  subVectors(a: V3, b: V3) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  addVectors(a: V3, b: V3) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
  dot(v: V3) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  crossVectors(a: V3, b: V3) {
    const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
    this.x = x; this.y = y; this.z = z; return this;
  }
  len() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  lenSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  normalize() { const l = this.len(); if (l > 1e-12) this.scale(1 / l); return this; }
  lerp(v: V3, t: number) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  dist(v: V3) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
  applyQ(q: Q) {
    // v' = q v q*, expanded.
    const x = this.x, y = this.y, z = this.z, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    this.x = x + qw * tx + qy * tz - qz * ty;
    this.y = y + qw * ty + qz * tx - qx * tz;
    this.z = z + qw * tz + qx * ty - qy * tx;
    return this;
  }
  applyQInv(q: Q) {
    const x = this.x, y = this.y, z = this.z, qx = -q.x, qy = -q.y, qz = -q.z, qw = q.w;
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    this.x = x + qw * tx + qy * tz - qz * ty;
    this.y = y + qw * ty + qz * tx - qx * tz;
    this.z = z + qw * tz + qx * ty - qy * tx;
    return this;
  }
}

export class Q {
  constructor(public x = 0, public y = 0, public z = 0, public w = 1) {}
  set(x: number, y: number, z: number, w: number) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(q: Q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  clone() { return new Q(this.x, this.y, this.z, this.w); }
  identity() { return this.set(0, 0, 0, 1); }
  normalize() {
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l; return this;
  }
  conj() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  /** this = a * b */
  mulQ(a: Q, b: Q) {
    const ax = a.x, ay = a.y, az = a.z, aw = a.w, bx = b.x, by = b.y, bz = b.z, bw = b.w;
    this.x = aw * bx + ax * bw + ay * bz - az * by;
    this.y = aw * by - ax * bz + ay * bw + az * bx;
    this.z = aw * bz + ax * by - ay * bx + az * bw;
    this.w = aw * bw - ax * bx - ay * by - az * bz;
    return this;
  }
  mul(b: Q) { return this.mulQ(this, b); }
  premul(a: Q) { return this.mulQ(a, this); }
  setAxisAngle(ax: number, ay: number, az: number, angle: number) {
    const s = Math.sin(angle / 2);
    return this.set(ax * s, ay * s, az * s, Math.cos(angle / 2));
  }
  /** From a rotation vector (axis * angle). */
  setRotVec(rx: number, ry: number, rz: number) {
    const a = Math.hypot(rx, ry, rz);
    if (a < 1e-9) return this.set(rx / 2, ry / 2, rz / 2, 1).normalize();
    const s = Math.sin(a / 2) / a;
    return this.set(rx * s, ry * s, rz * s, Math.cos(a / 2));
  }
  /** Rotation vector of this quaternion (shortest arc). */
  toRotVec(out: V3) {
    let { x, y, z, w } = this;
    if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
    const s = Math.hypot(x, y, z);
    if (s < 1e-9) return out.set(2 * x, 2 * y, 2 * z);
    const a = 2 * Math.atan2(s, w);
    return out.set((x / s) * a, (y / s) * a, (z / s) * a);
  }
  /** Euler in YXZ order (yaw, then pitch, then roll), the natural order for a body facing +Z. */
  setEulerYXZ(pitch: number, yaw: number, roll: number) {
    const c1 = Math.cos(pitch / 2), c2 = Math.cos(yaw / 2), c3 = Math.cos(roll / 2);
    const s1 = Math.sin(pitch / 2), s2 = Math.sin(yaw / 2), s3 = Math.sin(roll / 2);
    this.x = s1 * c2 * c3 + c1 * s2 * s3;
    this.y = c1 * s2 * c3 - s1 * c2 * s3;
    this.z = c1 * c2 * s3 - s1 * s2 * c3;
    this.w = c1 * c2 * c3 + s1 * s2 * s3;
    return this;
  }
  slerp(b: Q, t: number) {
    let bx = b.x, by = b.y, bz = b.z, bw = b.w;
    let cos = this.x * bx + this.y * by + this.z * bz + this.w * bw;
    if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    if (cos > 0.9995) {
      this.x += (bx - this.x) * t; this.y += (by - this.y) * t; this.z += (bz - this.z) * t; this.w += (bw - this.w) * t;
      return this.normalize();
    }
    const th = Math.acos(cos), s = Math.sin(th), a = Math.sin((1 - t) * th) / s, c = Math.sin(t * th) / s;
    this.x = this.x * a + bx * c; this.y = this.y * a + by * c; this.z = this.z * a + bz * c; this.w = this.w * a + bw * c;
    return this;
  }
  /** Rotation taking unit vector a onto unit vector b. */
  setFromUnitVectors(a: V3, b: V3) {
    let r = a.dot(b) + 1;
    if (r < 1e-6) {
      r = 0;
      if (Math.abs(a.x) > Math.abs(a.z)) this.set(-a.y, a.x, 0, r); else this.set(0, -a.z, a.y, r);
    } else {
      this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x, r);
    }
    return this.normalize();
  }
  /** From orthonormal basis columns (x, y, z axes of the rotated frame). */
  setFromBasis(xa: V3, ya: V3, za: V3) {
    const m00 = xa.x, m01 = ya.x, m02 = za.x, m10 = xa.y, m11 = ya.y, m12 = za.y, m20 = xa.z, m21 = ya.z, m22 = za.z;
    const tr = m00 + m11 + m22;
    if (tr > 0) {
      const s = 0.5 / Math.sqrt(tr + 1);
      this.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
    } else if (m00 > m11 && m00 > m22) {
      const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
      this.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
    } else if (m11 > m22) {
      const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
      this.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
    } else {
      const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
      this.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
    }
    return this.normalize();
  }
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** Frame-rate independent exponential approach factor. */
export const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrapAngle = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** Deterministic value noise for organic idle motion (smooth, band-limited). */
export class Noise1 {
  private seed: number;
  constructor(seed = 1) { this.seed = seed * 9301 + 49297; }
  private h(i: number) { const s = Math.sin(i * 127.1 + this.seed * 311.7) * 43758.5453; return s - Math.floor(s); }
  at(t: number) {
    const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
    return (this.h(i) * (1 - u) + this.h(i + 1) * u) * 2 - 1;
  }
  /** Two octaves, roughly 1/f. */
  fbm(t: number) { return this.at(t) * 0.7 + this.at(t * 2.3 + 17) * 0.3; }
}

/** Small seeded PRNG so reactions vary without being irreproducible. */
export class Rng {
  constructor(private s = 0x9e3779b9) {}
  next() { let t = (this.s += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
}
