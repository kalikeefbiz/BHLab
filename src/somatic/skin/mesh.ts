// Somatic skin assembly for three.js: polygonise the anatomy, derive skinning weights, muscle and tissue masks
// and garment zones from the same field, and shade it with a material that deforms (muscle bulge, breathing,
// soft-tissue inertia) and renders skin, hair and fabric differently.

import * as THREE from "three";
import { V3 } from "../math";
import { Landmarks, Physique, SEGMENTS, Skeleton as SomaticSkeleton } from "../body";
import { anatomy, MUSCLES } from "./anatomy";
import { Field, ownership, polygonise } from "./sdf";

export const ZONE = { skin: 0, hair: 1, shirt: 2, trousers: 3, shoe: 4, sole: 5, lips: 6, brow: 7 } as const;

export interface BodyMeshData {
  positions: Float32Array; normals: Float32Array; indices: Uint32Array;
  skinIndex: Uint16Array; skinWeight: Float32Array; color: Float32Array;
  muscle: Float32Array; tissue: Float32Array; zone: Float32Array;
}

export interface Palette { skin: [number, number, number]; hair: [number, number, number]; shirt: [number, number, number]; trousers: [number, number, number]; shoe: [number, number, number]; sole: [number, number, number]; lips: [number, number, number]; }
export const PALETTE: Palette = {
  skin: [0.74, 0.53, 0.41], hair: [0.07, 0.055, 0.045], shirt: [0.6, 0.27, 0.17], trousers: [0.16, 0.18, 0.22],
  shoe: [0.86, 0.85, 0.81], sole: [0.12, 0.12, 0.13], lips: [0.64, 0.42, 0.38],
};

const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Continuous garment coverage (0..1) at a bind-space point. Hems are smooth functions of position, so the
 * thickness they add to the field and the colour boundary are both clean curves instead of voxel staircases.
 */
function garmentCover(L: Landmarks, x: number, y: number, z: number) {
  const H = L.H, s = H / 1.8, ax = Math.abs(x), w = 0.0035 * s;
  const i = x > 0 ? 0 : 1;
  const sh = L.shoulder[i], el = L.elbow[i];
  // Position along the upper arm (0 shoulder → 1 elbow) and distance from its axis.
  const bx = el.x - sh.x, by = el.y - sh.y, bz = el.z - sh.z, bl = Math.hypot(bx, by, bz);
  const t = ((x - sh.x) * bx + (y - sh.y) * by + (z - sh.z) * bz) / (bl * bl);
  const belowHem = sstep(0.42 - w / bl, 0.42 + w / bl, t);
  const waist = 0.586 * H + 0.008 * s * sstep(-0.02 * s, 0.02 * s, -z);
  const neckline = 0.834 * H - 0.026 * s * sstep(0.0, 0.05 * s, z) * (1 - sstep(0.04 * s, 0.09 * s, ax));
  const torso = sstep(waist - 0.006 * s - w, waist - 0.006 * s + w, y) * (1 - sstep(neckline - w, neckline + w, y));
  const armDist = armDistance(L, x, y, z);
  const onArm = 1 - sstep(0.058 * s, 0.07 * s, armDist);
  const shirt = Math.max(torso * (1 - onArm * belowHem), y > 0.7 * H ? onArm * (1 - belowHem) : 0);
  const legs = (1 - sstep(waist - w, waist + w, y)) * sstep(L.ankle[0].y + 0.07 * s, L.ankle[0].y + 0.075 * s + w, y);
  const legDist = segDist(x, y, z, L.hip[i], L.knee[i]);
  const trousers = armDist < legDist ? 0 : legs * (1 - shirt);
  return { shirt, trousers };
}

/** Garment and hair zones as a function of bind-space position. */
function zoneAt(L: Landmarks, x: number, y: number, z: number) {
  const H = L.H, s = H / 1.8;
  const ax = Math.abs(x);
  if (y < L.ankle[0].y + 0.035 * s) return y < L.soleHeight + 0.006 * s ? ZONE.sole : ZONE.shoe;
  const c = garmentCover(L, x, y, z);
  if (c.shirt > 0.5) return ZONE.shirt;
  if (c.trousers > 0.5) return ZONE.trousers;
  if (y > 0.87 * H) {
    // Head: hair cap with a natural hairline, sideburns, brows, lips.
    const ear = ax > 0.066 * s && y < 0.945 * H && y > 0.895 * H && z > -0.035 * s && z < 0.02 * s;
    const hairline = 0.064 * s + Math.max(0, y - 0.955 * H) * 0.5 - Math.max(0, 0.955 * H - y) * 2.2;
    if (!ear && y > 0.93 * H && z < hairline) return ZONE.hair;
    if (!ear && y > 0.895 * H && z < -0.03 * s) return ZONE.hair;
    if (y > 0.912 * H && y < 0.95 * H && ax > 0.064 * s && z < 0.035 * s && z > 0.012 * s) return ZONE.hair; // sideburns
    if (y > 0.9395 * H && y < 0.9475 * H && z > 0.08 * s && ax > 0.012 * s && ax < 0.052 * s) return ZONE.brow;
    if (y > 0.8785 * H && y < 0.8895 * H && z > 0.08 * s && ax < 0.021 * s) return ZONE.lips;
  }
  return ZONE.skin;
}

function segDist(px: number, py: number, pz: number, a: V3, b: V3) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((px - a.x) * bx + (py - a.y) * by + (pz - a.z) * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - a.x - bx * t, py - a.y - by * t, pz - a.z - bz * t);
}
function armDistance(L: Landmarks, x: number, y: number, z: number) {
  const i = x > 0 ? 0 : 1;
  return Math.min(segDist(x, y, z, L.shoulder[i], L.elbow[i]), segDist(x, y, z, L.elbow[i], L.wrist[i]), segDist(x, y, z, L.wrist[i], L.fingertip[i]));
}

export function buildBodyData(L: Landmarks, physique: Physique, cell = 0.0075, onProgress?: (f: number) => void): BodyMeshData {
  const prims = anatomy(L, physique);
  const field = new Field(prims);
  const s = L.H / 1.8;
  // Garments add thickness, so hems and cuffs read as cloth edges over skin.
  field.offset = (x, y, z) => {
    const c = garmentCover(L, x, y, z);
    let o = c.shirt * 0.0045 * s + c.trousers * 0.006 * s;
    if (y > 0.9 * L.H && zoneAt(L, x, y, z) === ZONE.hair) o += 0.003 * s;
    return o;
  };
  const min = new V3(-0.5 * L.H, -0.01, -0.2 * L.H), max = new V3(0.5 * L.H, L.H + 0.03, 0.2 * L.H);
  const poly = polygonise(field, min, max, cell * s, onProgress);
  const n = poly.positions.length / 3;
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4), color = new Float32Array(n * 3);
  const muscle = new Float32Array(n * 2), tissue = new Float32Array(n * 2), zone = new Float32Array(n);
  const nSeg = SEGMENTS.length;
  const P = poly.positions;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const o = ownership(prims, x, y, z, nSeg, 0.011 * s);
    // Top four segments.
    const order = Array.from(o.segW.keys()).sort((a, b) => o.segW[b] - o.segW[a]).slice(0, 4);
    let tot = 0; for (const k of order) tot += o.segW[k];
    order.forEach((k, j) => { skinIndex[i * 4 + j] = k; skinWeight[i * 4 + j] = o.segW[k] / (tot || 1); });
    muscle[i * 2] = o.muscleId; muscle[i * 2 + 1] = o.muscleId >= 0 ? o.muscleW : 0;
    tissue[i * 2] = o.breath; tissue[i * 2 + 1] = o.soft;
    const zn = zoneAt(L, x, y, z);
    zone[i] = zn;
    const c = [PALETTE.skin, PALETTE.hair, PALETTE.shirt, PALETTE.trousers, PALETTE.shoe, PALETTE.sole, PALETTE.lips, PALETTE.hair][zn];
    // Subtle skin variation: redder at knuckles, elbows, knees, nose, ears; slightly darker on the back.
    let r = c[0], g = c[1], b = c[2];
    if (zn === ZONE.skin) {
      // Blood flush where skin is thin or exposed: face centre, ears, knuckles, elbows.
      let flush = 0;
      if (y > 0.88 * L.H && z > 0.06 * s) flush += 0.035;
      if (y > 0.9 * L.H && Math.abs(x) > 0.07 * s) flush += 0.03;
      if (o.segW[SEGMENTS.indexOf("handL")] + o.segW[SEGMENTS.indexOf("handR")] > 0.5) flush += 0.025;
      r += flush; g -= flush * 0.35; b -= flush * 0.3;
    }
    if (zn === ZONE.shirt || zn === ZONE.trousers) {
      // Fabric shading variation (dye unevenness, wear at seams).
      const w = 0.97 + 0.06 * Math.sin(x * 37 + y * 23) * Math.sin(z * 41 - y * 13);
      r *= w; g *= w; b *= w;
    }
    // Palette is authored in sRGB; vertex colours are linear.
    color[i * 3] = Math.pow(r, 2.2); color[i * 3 + 1] = Math.pow(g, 2.2); color[i * 3 + 2] = Math.pow(b, 2.2);
  }
  // Orient triangles consistently with the field gradient.
  const I = poly.indices, N = poly.normals;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const nx = N[a] + N[b] + N[c], ny = N[a + 1] + N[b + 1] + N[c + 1], nz = N[a + 2] + N[b + 2] + N[c + 2];
    if (cx * nx + cy * ny + cz * nz < 0) { const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp; }
  }
  return { positions: P, normals: N, indices: I, skinIndex, skinWeight, color, muscle, tissue, zone };
}

/** Uniforms shared by the skin material and the character runtime. */
export interface SkinUniforms {
  uMuscle: { value: Float32Array };
  uBreath: { value: number };
  uJiggle: { value: THREE.Vector3 };
  uFat: { value: number };
  uTime: { value: number };
  uXray: { value: number };
}

export function skinMaterial(fat: number): { material: THREE.MeshStandardMaterial; uniforms: SkinUniforms } {
  const uniforms: SkinUniforms = {
    uMuscle: { value: new Float32Array(MUSCLES.length) },
    uBreath: { value: 0 },
    uJiggle: { value: new THREE.Vector3() },
    uFat: { value: fat },
    uTime: { value: 0 },
    uXray: { value: 0 },
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec2 aMuscle; attribute vec2 aTissue; attribute float aZone;
        uniform float uMuscle[${MUSCLES.length}]; uniform float uBreath; uniform vec3 uJiggle; uniform float uFat;
        varying float vZone; varying vec3 vBind; varying float vFlex;
        float muscleAct(float id) { int i = int(id + 0.5); float a = 0.0;
          for (int k = 0; k < ${MUSCLES.length}; k++) { if (k == i) a = uMuscle[k]; } return a; }`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vZone = aZone; vBind = position;
        float act = aMuscle.y > 0.0 && aMuscle.x >= 0.0 ? muscleAct(aMuscle.x) * aMuscle.y : 0.0;
        vFlex = act;
        // Contracted muscle shortens and bulges; garments soften the bulge.
        float cloth = (aZone > 1.5 && aZone < 3.5) ? 0.55 : 1.0;
        transformed += objectNormal * act * 0.009 * cloth;
        // Breathing: chest and belly expand along the normal, more forward than sideways.
        transformed += objectNormal * aTissue.x * uBreath * (0.0045 + 0.004 * max(objectNormal.z, 0.0));
        // Soft tissue lags the skeleton (jiggle), proportional to fat.
        transformed += uJiggle * aTissue.y * (0.35 + uFat * 1.3);`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying float vZone; varying vec3 vBind; varying float vFlex; uniform float uTime; uniform float uXray;
        float hsh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float vnoise(vec3 p) { vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hsh(i), hsh(i + vec3(1,0,0)), f.x), mix(hsh(i + vec3(0,1,0)), hsh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hsh(i + vec3(0,0,1)), hsh(i + vec3(1,0,1)), f.x), mix(hsh(i + vec3(0,1,1)), hsh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        float z = vZone;
        if (z < 0.5) roughnessFactor = 0.5 + 0.12 * vnoise(vBind * 900.0);
        else if (z < 1.5 || z > 6.5) roughnessFactor = 0.62;
        else if (z < 3.5) roughnessFactor = 0.86;
        else if (z < 4.5) roughnessFactor = 0.55;
        else if (z < 5.5) roughnessFactor = 0.9;
        else roughnessFactor = 0.38;`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        // Procedural micro-structure: knit for the shirt, twill for the trousers, strands for hair, pores for skin.
        {
          vec3 q = vBind;
          float amp = 0.0; vec3 g = vec3(0.0);
          if (vZone > 1.5 && vZone < 2.5) { amp = 0.09; g = vec3(vnoise(q * 160.0) - 0.5, vnoise(q * 160.0 + 7.0) - 0.5, 0.0) + 0.5 * vec3(vnoise(q * 34.0) - 0.5, vnoise(q * 34.0 + 3.0) - 0.5, 0.0); }
          else if (vZone > 2.5 && vZone < 3.5) { amp = 0.1; g = vec3(vnoise(q * 140.0 + 2.0) - 0.5, vnoise(q * 140.0 + 9.0) - 0.5, 0.0) + 0.7 * vec3(vnoise(q * 26.0) - 0.5, vnoise(q * 26.0 + 5.0) - 0.5, 0.0); }
          else if (vZone > 0.5 && vZone < 1.5) { amp = 0.3; g = vec3(vnoise(vec3(q.x * 900.0, q.y * 90.0, q.z * 900.0)) - 0.5, 0.0, vnoise(vec3(q.x * 900.0 + 4.0, q.y * 90.0, q.z * 900.0)) - 0.5); }
          else if (vZone < 0.5) { amp = 0.05; g = vec3(vnoise(q * 700.0) - 0.5, vnoise(q * 700.0 + 11.0) - 0.5, 0.0); }
          normal = normalize(normal + amp * (g.x * normalize(cross(normal, vec3(0.0, 1.0, 0.0001))) + g.y * normalize(cross(normal, vec3(1.0, 0.0001, 0.0)))));
        }`)
      .replace("#include <dithering_fragment>", `#include <dithering_fragment>
        // Skin: cheap subsurface approximation, warm light bleeding at grazing angles and in shadowed regions.
        if (vZone < 0.5 || vZone > 5.5 && vZone < 6.5) {
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          gl_FragColor.rgb += vec3(0.11, 0.035, 0.02) * pow(1.0 - ndv, 2.5) * 0.9;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(1.04, 0.98, 0.96), 0.5);
        }
        gl_FragColor.rgb += vec3(0.25, 0.06, 0.03) * vFlex * 0.12 * step(vZone, 0.5);
        if (uXray > 0.5) gl_FragColor.a = 0.22;`);
  };
  return { material, uniforms };
}

export function bodyGeometry(d: BodyMeshData) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(d.positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(d.normals, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(d.color, 3));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(d.skinIndex, 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(d.skinWeight, 4));
  geo.setAttribute("aMuscle", new THREE.BufferAttribute(d.muscle, 2));
  geo.setAttribute("aTissue", new THREE.BufferAttribute(d.tissue, 2));
  geo.setAttribute("aZone", new THREE.BufferAttribute(d.zone, 1));
  geo.setIndex(new THREE.BufferAttribute(d.indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Bones mirror the physical segments one to one; bind pose = the skeleton's bind COM positions. */
export function makeBones(sk: SomaticSkeleton) {
  const root = new THREE.Object3D();
  const bones = SEGMENTS.map((seg) => {
    const b = new THREE.Bone(); b.name = seg;
    const p = sk.bindPos[seg]; b.position.set(p.x, p.y, p.z);
    root.add(b);
    return b;
  });
  const skeleton = new THREE.Skeleton(bones);
  return { root, bones, skeleton };
}
