/**
 * KINESIS — Verlet Secondary Physics (Clothing Straps, Jacket Hem & Hair Strands)
 *
 * Lightweight, unconditionally stable Verlet chains pinned to anatomical bones
 * with body-capsule collision and aerodynamic drag so turns, jumps, wind, and
 * impacts produce authentic secondary motion.
 */

import { Vec3, v3, v3Add, v3Dist, v3Scale, v3Sub } from "./math";

export interface VerletNode {
  pos: Vec3;
  prevPos: Vec3;
  pinned: boolean;
}

export interface VerletChain {
  id: string;
  nodes: VerletNode[];
  segmentLen: number;
  damping: number;
  gravityScale: number;
}

export function createVerletChain(
  id: string,
  startPos: Vec3,
  dir: Vec3,
  nodeCount: number,
  segmentLen: number,
  damping = 0.96,
  gravityScale = 1.0,
): VerletChain {
  const nodes: VerletNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const p = v3(
      startPos.x + dir.x * segmentLen * i,
      startPos.y + dir.y * segmentLen * i,
      startPos.z + dir.z * segmentLen * i,
    );
    nodes.push({ pos: { ...p }, prevPos: { ...p }, pinned: i === 0 });
  }
  return { id, nodes, segmentLen, damping, gravityScale };
}

export function stepVerletChain(
  chain: VerletChain,
  anchorPos: Vec3,
  wind: Vec3,
  gravity: number,
  bodyRepulsors: readonly { center: Vec3; radius: number }[],
  dt: number,
): void {
  const dtSq = dt * dt;
  const n0 = chain.nodes[0];
  n0.pos.x = anchorPos.x;
  n0.pos.y = anchorPos.y;
  n0.pos.z = anchorPos.z;
  n0.prevPos.x = anchorPos.x;
  n0.prevPos.y = anchorPos.y;
  n0.prevPos.z = anchorPos.z;

  // Verlet integration
  for (let i = 1; i < chain.nodes.length; i++) {
    const n = chain.nodes[i];
    const vx = (n.pos.x - n.prevPos.x) * chain.damping;
    const vy = (n.pos.y - n.prevPos.y) * chain.damping;
    const vz = (n.pos.z - n.prevPos.z) * chain.damping;

    n.prevPos.x = n.pos.x;
    n.prevPos.y = n.pos.y;
    n.prevPos.z = n.pos.z;

    n.pos.x += vx + wind.x * dtSq;
    n.pos.y += vy - gravity * chain.gravityScale * dtSq + wind.y * dtSq;
    n.pos.z += vz + wind.z * dtSq;
  }

  // Distance & body-capsule constraints (4 iterations for crisp stiffness)
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < chain.nodes.length - 1; i++) {
      const a = chain.nodes[i];
      const b = chain.nodes[i + 1];
      const d = v3Dist(a.pos, b.pos);
      if (d < 1e-6) continue;
      const diff = (d - chain.segmentLen) / d;
      const delta = v3Scale(v3Sub(b.pos, a.pos), diff);
      if (a.pinned) {
        b.pos = v3Sub(b.pos, delta);
      } else {
        a.pos = v3Add(a.pos, v3Scale(delta, 0.5));
        b.pos = v3Sub(b.pos, v3Scale(delta, 0.5));
      }
    }

    // Keep out of torso/head spheres and floor
    for (let i = 1; i < chain.nodes.length; i++) {
      const n = chain.nodes[i];
      if (n.pos.y < 0.03) n.pos.y = 0.03;
      for (const rep of bodyRepulsors) {
        const dx = n.pos.x - rep.center.x;
        const dy = n.pos.y - rep.center.y;
        const dz = n.pos.z - rep.center.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < rep.radius * rep.radius && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = rep.radius - dist;
          n.pos.x += (dx / dist) * push;
          n.pos.y += (dy / dist) * push;
          n.pos.z += (dz / dist) * push;
        }
      }
    }
  }
}
