/**
 * KINESIS — Analytical Physical Environment & Spatial Interaction Queries
 *
 * Shared single source of truth for:
 *  - Ground height & surface normals (flat floor, 6-step staircase, 17.5° ramp, raised decks)
 *  - Capsule/sphere collision against static architecture & dynamic physics crates
 *  - Euphoria-style hand-brace surface search (walls, barriers, crates, ledges)
 *  - Context-sensitive action detection (Vault, Climb, Cover, Enter Vehicle)
 *  - Swinging impact pendulum hazard
 */

import { Vec3, clamp, v3, v3Add, v3Dist, v3DistXZ, v3Dot, v3Len, v3Norm, v3Scale, v3Sub } from "./math";

export interface BoxObstacle {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: "platform" | "barrier" | "wall" | "ledge" | "step";
  vaultable?: boolean;
  coverable?: boolean;
  climbable?: boolean;
}

export interface RampSurface {
  id: string;
  minX: number;
  maxX: number;
  zHigh: number;
  zLow: number;
  yHigh: number;
  yLow: number;
}

export interface DynamicCrate {
  id: string;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  angVelY: number;
  halfSize: Vec3;
  mass: number;
}

export interface PendulumHazard {
  pivot: Vec3;
  length: number;
  radius: number;
  angle: number;
  angVel: number;
  active: boolean;
  bobPos: Vec3;
  bobVel: Vec3;
}

export interface VehicleStation {
  id: string;
  pos: Vec3; // Vehicle center on ground
  yaw: number;
  seatWorld: Vec3;
  wheelWorld: Vec3;
  leftPedalWorld: Vec3;
  rightPedalWorld: Vec3;
  entryPointWorld: Vec3;
}

export interface GroundSample {
  y: number;
  normal: Vec3;
  surfaceId: string;
}

export interface BraceSurfaceHit {
  point: Vec3;
  normal: Vec3;
  distance: number;
  surfaceId: string;
}

export type ContextActionKind = "vault" | "climb" | "cover" | "vehicle_enter" | "vehicle_exit" | "strike";

export interface ContextActionCandidate {
  kind: ContextActionKind;
  label: string;
  targetPos: Vec3;
  targetNormal: Vec3;
  height: number;
  obstacleId: string;
}

export class KinesisEnvironment {
  readonly arenaHalfSize = 11.5;
  readonly boxes: BoxObstacle[] = [];
  readonly ramps: RampSurface[] = [];
  readonly crates: DynamicCrate[] = [];
  readonly pendulum: PendulumHazard;
  readonly vehicle: VehicleStation;

  constructor() {
    // 1. 6-step concrete staircase (x: 3.0..5.0, z: 0.4 -> -2.6, rising to y=1.20m)
    const stepCount = 6;
    const stepDepth = 0.5;
    const stepHeight = 0.2;
    for (let i = 0; i < stepCount; i++) {
      const zMax = 0.4 - i * stepDepth;
      const zMin = zMax - stepDepth;
      this.boxes.push({
        id: `stair_${i + 1}`,
        label: `Step ${i + 1}`,
        minX: 3.0,
        maxX: 5.0,
        minY: 0,
        maxY: (i + 1) * stepHeight,
        minZ: zMin,
        maxZ: zMax,
        kind: "step",
      });
    }

    // 2. Raised concrete deck at top of stairs (y = 1.20m)
    this.boxes.push({
      id: "raised_deck",
      label: "Elevated Deck",
      minX: 3.0,
      maxX: 6.8,
      minY: 0,
      maxY: 1.2,
      minZ: -5.2,
      maxZ: -2.6,
      kind: "platform",
      climbable: true,
    });

    // 3. Smooth sloped ramp descending from deck (x: 5.0..6.8, z: -2.6 -> 1.2, 17.5 deg)
    this.ramps.push({
      id: "main_ramp",
      minX: 5.0,
      maxX: 6.8,
      zHigh: -2.6,
      zLow: 1.2,
      yHigh: 1.2,
      yLow: 0.0,
    });

    // 4. Low tactical barrier / cover & vault wall (front of spawn)
    this.boxes.push({
      id: "vault_barrier",
      label: "Vault Barrier",
      minX: -1.7,
      maxX: 1.7,
      minY: 0,
      maxY: 1.0,
      minZ: 2.35,
      maxZ: 2.75,
      kind: "barrier",
      vaultable: true,
      coverable: true,
    });

    // 5. High architectural brace wall (great for Euphoria wall-brace on sideways shove)
    this.boxes.push({
      id: "brace_wall",
      label: "Brace Wall",
      minX: -3.2,
      maxX: -2.65,
      minY: 0,
      maxY: 2.5,
      minZ: 1.4,
      maxZ: 4.4,
      kind: "wall",
      coverable: true,
    });

    // 6. Climbable training ledge (1.48m tall)
    this.boxes.push({
      id: "climb_ledge",
      label: "Climb Ledge",
      minX: -5.4,
      maxX: -3.2,
      minY: 0,
      maxY: 1.48,
      minZ: -1.8,
      maxZ: 0.6,
      kind: "ledge",
      climbable: true,
    });

    // 7. Movable physics crates
    this.crates.push(
      {
        id: "crate_1",
        pos: v3(-1.55, 0.34, -2.1),
        vel: v3(),
        yaw: 0.12,
        angVelY: 0,
        halfSize: v3(0.34, 0.34, 0.34),
        mass: 24,
      },
      {
        id: "crate_2",
        pos: v3(-0.78, 0.34, -2.35),
        vel: v3(),
        yaw: -0.2,
        angVelY: 0,
        halfSize: v3(0.34, 0.34, 0.34),
        mass: 24,
      },
      {
        id: "crate_3",
        pos: v3(-1.18, 1.02, -2.22),
        vel: v3(),
        yaw: 0.05,
        angVelY: 0,
        halfSize: v3(0.3, 0.3, 0.3),
        mass: 16,
      },
    );

    // 8. Swinging Impact Pendulum (weighted heavy bag suspended above z = -3.4)
    this.pendulum = {
      pivot: v3(0.4, 3.85, -3.2),
      length: 2.65,
      radius: 0.34,
      angle: 0,
      angVel: 0,
      active: false,
      bobPos: v3(0.4, 1.2, -3.2),
      bobVel: v3(),
    };

    // 9. Open-frame Tactical Buggy / Vehicle station
    const vx = -4.6;
    const vz = -4.6;
    this.vehicle = {
      id: "tactical_buggy",
      pos: v3(vx, 0, vz),
      yaw: 0.35,
      seatWorld: v3(vx, 0.66, vz - 0.15),
      wheelWorld: v3(vx + 0.12, 1.06, vz + 0.42),
      leftPedalWorld: v3(vx + 0.25, 0.36, vz + 0.62),
      rightPedalWorld: v3(vx - 0.02, 0.36, vz + 0.62),
      entryPointWorld: v3(vx + 1.15, 0, vz + 0.1),
    };
  }

  resetDynamicObjects(): void {
    const defaults: [Vec3, number][] = [
      [v3(-1.55, 0.34, -2.1), 0.12],
      [v3(-0.78, 0.34, -2.35), -0.2],
      [v3(-1.18, 1.02, -2.22), 0.05],
    ];
    for (let i = 0; i < this.crates.length; i++) {
      this.crates[i].pos = { ...defaults[i][0] };
      this.crates[i].vel = v3();
      this.crates[i].yaw = defaults[i][1];
      this.crates[i].angVelY = 0;
    }
    this.pendulum.angle = 0;
    this.pendulum.angVel = 0;
    this.pendulum.active = false;
    this.updatePendulumTransform();
  }

  triggerPendulumSwing(): void {
    this.pendulum.active = true;
    this.pendulum.angle = -1.18; // Pull back ~68 deg
    this.pendulum.angVel = 0.65;
    this.updatePendulumTransform();
  }

  private updatePendulumTransform(): void {
    const p = this.pendulum;
    // Swings along Z axis toward the center of the arena
    const sinA = Math.sin(p.angle);
    const cosA = Math.cos(p.angle);
    p.bobPos.x = p.pivot.x;
    p.bobPos.y = p.pivot.y - p.length * cosA;
    p.bobPos.z = p.pivot.z + p.length * sinA;
    const speed = p.angVel * p.length;
    p.bobVel.x = 0;
    p.bobVel.y = speed * sinA;
    p.bobVel.z = speed * cosA;
  }

  step(dt: number, gravity: number): void {
    // 1. Pendulum physics
    const p = this.pendulum;
    if (p.active) {
      const angAcc = -(gravity / p.length) * Math.sin(p.angle) - 0.18 * p.angVel;
      p.angVel += angAcc * dt;
      p.angle += p.angVel * dt;
      if (Math.abs(p.angle) < 0.025 && Math.abs(p.angVel) < 0.04) {
        p.active = false;
        p.angle = 0;
        p.angVel = 0;
      }
      this.updatePendulumTransform();
    }

    // 2. Dynamic crates (gravity, floor friction, crate-to-crate & arena bounds)
    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      c.vel.y -= gravity * dt;
      c.pos.x += c.vel.x * dt;
      c.pos.y += c.vel.y * dt;
      c.pos.z += c.vel.z * dt;
      c.yaw += c.angVelY * dt;

      // Ground contact
      const floorY = c.halfSize.y;
      if (c.pos.y < floorY) {
        c.pos.y = floorY;
        if (c.vel.y < 0) c.vel.y *= -0.15;
        const fric = Math.exp(-9.0 * dt);
        c.vel.x *= fric;
        c.vel.z *= fric;
        c.angVelY *= fric;
      }

      // Arena bounds
      const bound = this.arenaHalfSize - 0.5;
      c.pos.x = clamp(c.pos.x, -bound, bound);
      c.pos.z = clamp(c.pos.z, -bound, bound);
    }

    // Simple crate-crate stacking & horizontal separation
    for (let i = 0; i < this.crates.length; i++) {
      for (let j = i + 1; j < this.crates.length; j++) {
        const a = this.crates[i];
        const b = this.crates[j];
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const dz = b.pos.z - a.pos.z;
        const ox = a.halfSize.x + b.halfSize.x - Math.abs(dx);
        const oy = a.halfSize.y + b.halfSize.y - Math.abs(dy);
        const oz = a.halfSize.z + b.halfSize.z - Math.abs(dz);
        if (ox > 0 && oy > 0 && oz > 0) {
          if (oy <= ox && oy <= oz) {
            const sign = dy >= 0 ? 1 : -1;
            if (sign > 0) {
              b.pos.y = a.pos.y + a.halfSize.y + b.halfSize.y;
              if (b.vel.y < 0) b.vel.y = 0;
              b.vel.x *= 0.9;
              b.vel.z *= 0.9;
            } else {
              a.pos.y = b.pos.y + a.halfSize.y + b.halfSize.y;
              if (a.vel.y < 0) a.vel.y = 0;
            }
          } else if (ox < oz) {
            const sign = dx >= 0 ? 1 : -1;
            a.pos.x -= sign * ox * 0.5;
            b.pos.x += sign * ox * 0.5;
            const avgVx = (a.vel.x + b.vel.x) * 0.5;
            a.vel.x = avgVx;
            b.vel.x = avgVx;
          } else {
            const sign = dz >= 0 ? 1 : -1;
            a.pos.z -= sign * oz * 0.5;
            b.pos.z += sign * oz * 0.5;
            const avgVz = (a.vel.z + b.vel.z) * 0.5;
            a.vel.z = avgVz;
            b.vel.z = avgVz;
          }
        }
      }
    }
  }

  /**
   * Sample walk-able ground height & surface normal at (x, z), respecting max step-up height.
   */
  sampleGround(x: number, z: number, refY = 0.5, maxStepUp = 0.42): GroundSample {
    let bestY = 0;
    let bestNormal = v3(0, 1, 0);
    let surfaceId = "arena_floor";

    // Ramps
    for (const r of this.ramps) {
      if (x >= r.minX && x <= r.maxX && z >= r.zHigh && z <= r.zLow) {
        const t = (z - r.zHigh) / (r.zLow - r.zHigh);
        const ry = r.yHigh + (r.yLow - r.yHigh) * t;
        if (ry <= refY + maxStepUp && ry > bestY) {
          bestY = ry;
          const dz = r.zLow - r.zHigh;
          const dy = r.yLow - r.yHigh;
          bestNormal = v3Norm(v3(0, dz, -dy));
          surfaceId = r.id;
        }
      }
    }

    // Static boxes (steps, decks, ledges, barriers if character is above them)
    for (const b of this.boxes) {
      if (x >= b.minX - 0.04 && x <= b.maxX + 0.04 && z >= b.minZ - 0.04 && z <= b.maxZ + 0.04) {
        if (b.maxY <= refY + maxStepUp && b.maxY > bestY) {
          bestY = b.maxY;
          bestNormal = v3(0, 1, 0);
          surfaceId = b.id;
        }
      }
    }

    return { y: bestY, normal: bestNormal, surfaceId };
  }

  /**
   * Push a 3D sphere (character body part or pelvis) out of static obstacles & dynamic crates.
   * Returns total pushout vector and optional crate impulse feedback.
   */
  resolveSphereCollision(
    pos: Vec3,
    vel: Vec3,
    radius: number,
    allowStepUp = false,
  ): { hit: boolean; normal: Vec3; penetration: number; surfaceId: string } {
    let hit = false;
    let hitNormal = v3(0, 1, 0);
    let maxPen = 0;
    let surfaceId = "";

    // Floor
    if (pos.y < radius) {
      const pen = radius - pos.y;
      pos.y = radius;
      hit = true;
      hitNormal = v3(0, 1, 0);
      maxPen = pen;
      surfaceId = "arena_floor";
    }

    // Arena walls
    const lim = this.arenaHalfSize - radius;
    if (pos.x > lim) {
      pos.x = lim;
      hit = true;
      hitNormal = v3(-1, 0, 0);
      surfaceId = "arena_bound";
    } else if (pos.x < -lim) {
      pos.x = -lim;
      hit = true;
      hitNormal = v3(1, 0, 0);
      surfaceId = "arena_bound";
    }
    if (pos.z > lim) {
      pos.z = lim;
      hit = true;
      hitNormal = v3(0, 0, -1);
      surfaceId = "arena_bound";
    } else if (pos.z < -lim) {
      pos.z = -lim;
      hit = true;
      hitNormal = v3(0, 0, 1);
      surfaceId = "arena_bound";
    }

    // Static AABBs
    for (const b of this.boxes) {
      if (allowStepUp && b.kind === "step") continue;
      const cx = clamp(pos.x, b.minX, b.maxX);
      const cy = clamp(pos.y, b.minY, b.maxY);
      const cz = clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const dz = pos.z - cz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < radius * radius) {
        const d = Math.sqrt(dSq);
        let nx = 0;
        let ny = 1;
        let nz = 0;
        let pen = radius - d;
        if (d > 1e-5) {
          nx = dx / d;
          ny = dy / d;
          nz = dz / d;
        } else {
          // Inside AABB: eject along shallowest axis
          const px1 = pos.x - b.minX;
          const px2 = b.maxX - pos.x;
          const py2 = b.maxY - pos.y;
          const pz1 = pos.z - b.minZ;
          const pz2 = b.maxZ - pos.z;
          const m = Math.min(px1, px2, py2, pz1, pz2);
          if (m === py2) {
            ny = 1;
            pen = py2 + radius;
          } else if (m === px1) {
            nx = -1;
            pen = px1 + radius;
          } else if (m === px2) {
            nx = 1;
            pen = px2 + radius;
          } else if (m === pz1) {
            nz = -1;
            pen = pz1 + radius;
          } else {
            nz = 1;
            pen = pz2 + radius;
          }
        }
        pos.x += nx * pen;
        pos.y += ny * pen;
        pos.z += nz * pen;
        if (pen > maxPen) {
          hit = true;
          hitNormal = v3(nx, ny, nz);
          maxPen = pen;
          surfaceId = b.id;
        }
      }
    }

    // Dynamic crates: two-way momentum exchange!
    for (const c of this.crates) {
      const minX = c.pos.x - c.halfSize.x;
      const maxX = c.pos.x + c.halfSize.x;
      const minY = c.pos.y - c.halfSize.y;
      const maxY = c.pos.y + c.halfSize.y;
      const minZ = c.pos.z - c.halfSize.z;
      const maxZ = c.pos.z + c.halfSize.z;
      const cx = clamp(pos.x, minX, maxX);
      const cy = clamp(pos.y, minY, maxY);
      const cz = clamp(pos.z, minZ, maxZ);
      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const dz = pos.z - cz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < radius * radius && dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const ny = dy / d;
        const nz = dz / d;
        const pen = radius - d;
        // Split separation between character & crate
        pos.x += nx * pen * 0.65;
        pos.y += ny * pen * 0.65;
        pos.z += nz * pen * 0.65;
        c.pos.x -= nx * pen * 0.35;
        c.pos.z -= nz * pen * 0.35;
        const relVn = v3Dot(v3Sub(vel, c.vel), v3(nx, ny, nz));
        if (relVn < 0) {
          const push = -relVn * 0.55;
          c.vel.x -= nx * push;
          c.vel.z -= nz * push;
          c.angVelY += (nx * (cz - c.pos.z) - nz * (cx - c.pos.x)) * push * 1.4;
        }
        if (pen > maxPen) {
          hit = true;
          hitNormal = v3(nx, ny, nz);
          maxPen = pen;
          surfaceId = c.id;
        }
      }
    }

    return { hit, normal: hitNormal, penetration: maxPen, surfaceId };
  }

  /**
   * Euphoria Reflex Query: find the best nearby vertical wall, barrier top, crate, or ground point
   * for an instinctive hand-brace / grab when stumbling or falling!
   */
  findNearestBraceSurface(origin: Vec3, fallDir: Vec3, maxDist = 1.05): BraceSurfaceHit | null {
    let best: BraceSurfaceHit | null = null;
    const dir = v3Len(fallDir) > 1e-4 ? v3Norm(fallDir) : v3(0, 0, 1);

    // Check static boxes (walls, barriers, ledges)
    for (const b of this.boxes) {
      if (b.kind === "step") continue;
      const cx = clamp(origin.x, b.minX, b.maxX);
      const cy = clamp(origin.y, Math.max(0.45, b.minY), b.maxY);
      const cz = clamp(origin.z, b.minZ, b.maxZ);
      const pt = v3(cx, cy, cz);
      const dist = v3Dist(origin, pt);
      if (dist <= maxDist && dist > 0.05) {
        const toPt = v3Norm(v3Sub(pt, origin));
        // Prefer surfaces in the direction of fall/stumble
        const align = v3Dot(toPt, dir);
        if (align > -0.25) {
          const score = dist - align * 0.22;
          if (!best || score < best.distance) {
            best = {
              point: pt,
              normal: v3Scale(toPt, -1),
              distance: score,
              surfaceId: b.id,
            };
          }
        }
      }
    }

    // Check crates
    for (const c of this.crates) {
      const topPt = v3(
        clamp(origin.x, c.pos.x - c.halfSize.x, c.pos.x + c.halfSize.x),
        c.pos.y + c.halfSize.y,
        clamp(origin.z, c.pos.z - c.halfSize.z, c.pos.z + c.halfSize.z),
      );
      const dist = v3Dist(origin, topPt);
      if (dist <= maxDist) {
        if (!best || dist < best.distance) {
          best = { point: topPt, normal: v3(0, 1, 0), distance: dist, surfaceId: c.id };
        }
      }
    }

    return best;
  }

  /**
   * Detect the highest-priority context-sensitive action available near the character.
   */
  detectContextAction(
    charPos: Vec3,
    charForward: Vec3,
    inVehicle: boolean,
  ): ContextActionCandidate {
    if (inVehicle) {
      return {
        kind: "vehicle_exit",
        label: "EXIT BUGGY",
        targetPos: { ...this.vehicle.entryPointWorld },
        targetNormal: v3(1, 0, 0),
        height: 0,
        obstacleId: this.vehicle.id,
      };
    }

    // 1. Vehicle entry
    const distVeh = v3DistXZ(charPos, this.vehicle.pos);
    if (distVeh < 2.15) {
      return {
        kind: "vehicle_enter",
        label: "ENTER BUGGY",
        targetPos: { ...this.vehicle.seatWorld },
        targetNormal: v3(0, 0, 1),
        height: this.vehicle.seatWorld.y,
        obstacleId: this.vehicle.id,
      };
    }

    // 2. Vault barrier or Take Cover
    for (const b of this.boxes) {
      const cx = clamp(charPos.x, b.minX, b.maxX);
      const cz = clamp(charPos.z, b.minZ, b.maxZ);
      const dx = cx - charPos.x;
      const dz = cz - charPos.z;
      const d = Math.hypot(dx, dz);

      if (b.vaultable && d < 1.35 && charPos.y < 0.35) {
        const toBox = d > 1e-4 ? v3(dx / d, 0, dz / d) : charForward;
        const facing = v3Dot(charForward, toBox);
        if (facing > 0.35) {
          return {
            kind: "vault",
            label: "VAULT",
            targetPos: v3(cx, b.maxY, cz),
            targetNormal: v3Scale(toBox, -1),
            height: b.maxY,
            obstacleId: b.id,
          };
        }
      }

      if (b.climbable && d < 1.25 && charPos.y < b.maxY - 0.5) {
        const toBox = d > 1e-4 ? v3(dx / d, 0, dz / d) : charForward;
        const facing = v3Dot(charForward, toBox);
        if (facing > 0.3) {
          return {
            kind: "climb",
            label: "CLIMB",
            targetPos: v3(cx, b.maxY, cz),
            targetNormal: v3Scale(toBox, -1),
            height: b.maxY,
            obstacleId: b.id,
          };
        }
      }

      if (b.coverable && d < 1.2 && charPos.y < 0.35) {
        const toBox = d > 1e-4 ? v3(dx / d, 0, dz / d) : charForward;
        return {
          kind: "cover",
          label: "COVER",
          targetPos: v3(cx, b.maxY, cz),
          targetNormal: v3Scale(toBox, -1),
          height: b.maxY,
          obstacleId: b.id,
        };
      }
    }

    return {
      kind: "strike",
      label: "STRIKE",
      targetPos: v3Add(charPos, v3Scale(charForward, 1.0)),
      targetNormal: v3Scale(charForward, -1),
      height: 1.2,
      obstacleId: "",
    };
  }
}
