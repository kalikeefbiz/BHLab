// Somatic anatomy authoring: the character's surface as anatomical volumes placed on the skeleton's landmarks.
// Proportions follow the physique (stature, girth, muscle, fat), so one description yields any body.

import { V3 } from "../math";
import { Landmarks, Physique, SEGMENTS, Seg } from "../body";
import { Prim, capsule, ellipsoid } from "./sdf";

export const MUSCLES = [
  "bicepsL", "bicepsR", "tricepsL", "tricepsR", "deltL", "deltR", "forearmL", "forearmR", "pecL", "pecR",
  "abs", "quadL", "quadR", "hamL", "hamR", "calfL", "calfR", "gluteL", "gluteR", "trap",
] as const;
export type Muscle = (typeof MUSCLES)[number];
const M = (m: Muscle) => MUSCLES.indexOf(m);
const S = (s: Seg) => SEGMENTS.indexOf(s);

export function anatomy(L: Landmarks, p: Physique): Prim[] {
  const s = L.H / 1.8; // scale
  const g = L.girth, mg = L.muscleG, f = p.fat, mu = p.muscle;
  const fatR = (r: number, amount: number) => r * (1 + f * amount);
  const v = (x: number, y: number, z: number) => new V3(x * s, y * s, z * s);
  const P: Prim[] = [];
  const lerpV = (a: V3, b: V3, t: number) => a.clone().lerp(b, t);
  const H = L.H;
  const y = (frac: number) => frac * H;

  // ── Trunk ─────────────────────────────────────────────────────────────────────────────
  const pc = L.pelvisCenter;
  P.push(ellipsoid(S("pelvis"), new V3(0, pc.y - 0.01 * s, pc.z - 0.005 * s), v(0.152 * g, 0.1, 0.105 * g), 0.04 * s, { soft: 0.3 }));
  for (const sx of [1, -1]) {
    // Gluteus: rounded, slightly low and lateral.
    P.push(ellipsoid(S("pelvis"), new V3(sx * 0.068 * s, y(0.505), -0.072 * s - f * 0.02 * s), v(0.083 * g, 0.095, fatR(0.07, 0.35) * mg), 0.035 * s, { muscle: M(sx > 0 ? "gluteL" : "gluteR"), soft: 0.6 }));
    // Iliac crest / hip.
    P.push(ellipsoid(S("pelvis"), new V3(sx * 0.12 * s * g, y(0.555), -0.005 * s), v(0.05, 0.05, 0.07 * g), 0.04 * s));
  }
  // Abdomen, waist and belly (fat makes it rounder and more forward).
  P.push(ellipsoid(S("abdomen"), new V3(0, y(0.615), 0.0), v(0.138 * g, 0.1, fatR(0.086, 0.55) * g), 0.05 * s, { breath: 0.6, soft: 0.8 }));
  P.push(ellipsoid(S("abdomen"), new V3(0, y(0.615), 0.045 * s + f * 0.035 * s), v(0.08, 0.1, 0.035 + f * 0.04), 0.04 * s, { muscle: M("abs"), breath: 1, soft: 1 }));
  // Rib cage and back.
  P.push(ellipsoid(S("chest"), new V3(0, y(0.73), -0.016 * s), v(0.162 * Math.sqrt(g) * (0.94 + 0.1 * mg), 0.15, 0.088 * Math.sqrt(g)), 0.05 * s, { breath: 0.7 }));
  for (const sx of [1, -1]) {
    P.push(ellipsoid(S("chest"), new V3(sx * 0.066 * s, y(0.758), 0.04 * s), v(0.072 * mg, 0.046, (0.03 + f * 0.02) * mg), 0.022 * s, { muscle: M(sx > 0 ? "pecL" : "pecR"), breath: 0.8, soft: 0.2 + f * 0.6 }));
    // Latissimus: the V-taper.
    P.push(ellipsoid(S("chest"), new V3(sx * 0.098 * s, y(0.71), -0.045 * s), v(0.06 * mg, 0.12, 0.06), 0.04 * s));
    // Trapezius slope from neck to shoulder.
    P.push(capsule(S("chest"), new V3(sx * 0.02 * s, y(0.836), -0.028 * s), new V3(sx * 0.13 * s, y(0.808), -0.026 * s), 0.046 * s * mg, 0.03 * s * mg, 0.035 * s, { muscle: M("trap") }));
    // Clavicle ridge.
    P.push(capsule(S("chest"), new V3(sx * 0.02 * s, y(0.808), 0.045 * s), new V3(sx * 0.14 * s, y(0.812), 0.012 * s), 0.014 * s, 0.014 * s, 0.025 * s));
  }
  // Neck.
  P.push(capsule(S("head"), new V3(0, y(0.815), -0.022 * s), new V3(0, y(0.885), -0.005 * s), 0.054 * s * Math.sqrt(mg), 0.047 * s, 0.03 * s));
  P.push(capsule(S("head"), new V3(0.035 * s, y(0.875), 0.0), new V3(0.012 * s, y(0.822), 0.045 * s), 0.016 * s, 0.014 * s, 0.025 * s)); // sternocleidomastoid
  P.push(capsule(S("head"), new V3(-0.035 * s, y(0.875), 0.0), new V3(-0.012 * s, y(0.822), 0.045 * s), 0.016 * s, 0.014 * s, 0.025 * s));

  // ── Head ──────────────────────────────────────────────────────────────────────────────
  const hy = (frac: number) => y(frac);
  P.push(ellipsoid(S("head"), new V3(0, hy(0.935), -0.012 * s), v(0.075, 0.08, 0.097), 0.02 * s)); // cranium
  P.push(ellipsoid(S("head"), new V3(0, hy(0.904), 0.028 * s), v(0.063, 0.058, 0.073), 0.035 * s)); // face mass
  P.push(ellipsoid(S("head"), new V3(0, hy(0.874), 0.066 * s), v(0.029, 0.021, 0.024), 0.02 * s)); // chin
  for (const sx of [1, -1]) {
    P.push(capsule(S("head"), new V3(sx * 0.055 * s, hy(0.9), -0.005 * s), new V3(sx * 0.022 * s, hy(0.872), 0.062 * s), 0.016 * s, 0.014 * s, 0.02 * s)); // jaw line
    P.push(ellipsoid(S("head"), new V3(sx * 0.046 * s, hy(0.915), 0.066 * s), v(0.022, 0.016, 0.018), 0.018 * s)); // cheekbone
    P.push(capsule(S("head"), new V3(sx * 0.052 * s, hy(0.94), 0.078 * s), new V3(sx * 0.012 * s, hy(0.943), 0.094 * s), 0.011 * s, 0.012 * s, 0.014 * s)); // brow
    P.push(ellipsoid(S("head"), new V3(sx * 0.077 * s, hy(0.922), -0.008 * s), v(0.011, 0.029, 0.019), 0.01 * s)); // ear
    P.push(ellipsoid(S("head"), new V3(sx * 0.032 * s, hy(0.928), 0.077 * s), v(0.02, 0.014, 0.015), 0.008 * s, { sub: true })); // eye socket
  }
  P.push(capsule(S("head"), new V3(0, hy(0.935), 0.096 * s), new V3(0, hy(0.909), 0.116 * s), 0.009 * s, 0.013 * s, 0.012 * s)); // nose bridge
  P.push(ellipsoid(S("head"), new V3(0, hy(0.906), 0.11 * s), v(0.017, 0.011, 0.012), 0.008 * s)); // nose tip / alae
  P.push(capsule(S("head"), new V3(-0.019 * s, hy(0.887), 0.088 * s), new V3(0.019 * s, hy(0.887), 0.088 * s), 0.0062 * s, 0.0062 * s, 0.01 * s)); // upper lip
  P.push(capsule(S("head"), new V3(-0.016 * s, hy(0.88), 0.085 * s), new V3(0.016 * s, hy(0.88), 0.085 * s), 0.0068 * s, 0.0068 * s, 0.01 * s)); // lower lip
  // Hair volume (short, swept): sits on the cranium, slightly thicker on top.
  P.push(ellipsoid(S("head"), new V3(0, hy(0.948), -0.016 * s), v(0.08, 0.079, 0.101), 0.012 * s));

  // ── Arms ──────────────────────────────────────────────────────────────────────────────
  for (const i of [0, 1] as const) {
    const sx = i === 0 ? 1 : -1, sd = i === 0 ? "L" : "R";
    const sh = L.shoulder[i], el = L.elbow[i], wr = L.wrist[i], ft = L.fingertip[i];
    const ua = S(`upperArm${sd}` as Seg), fa = S(`foreArm${sd}` as Seg), ha = S(`hand${sd}` as Seg);
    const ar = 0.047 * s * mg * Math.sqrt(g);
    P.push(ellipsoid(ua, new V3(sh.x - sx * 0.004 * s, sh.y - 0.04 * s, sh.z), v(0.04 * mg, 0.06, 0.046 * mg), 0.03 * s, { muscle: M(`delt${sd}` as Muscle) }));
    P.push(capsule(ua, lerpV(sh, el, 0.08), lerpV(sh, el, 0.95), ar, ar * 0.78, 0.03 * s));
    P.push(ellipsoid(ua, lerpV(sh, el, 0.55).add(new V3(0, 0, 0.022 * s)), v(0.03 * mg, 0.075, 0.032 * mg), 0.025 * s, { muscle: M(`biceps${sd}` as Muscle) }));
    P.push(ellipsoid(ua, lerpV(sh, el, 0.45).add(new V3(sx * 0.004 * s, 0, -0.026 * s)), v(0.032 * mg, 0.085, 0.032 * mg), 0.025 * s, { muscle: M(`triceps${sd}` as Muscle) }));
    P.push(ellipsoid(ua, el.clone().add(new V3(0, 0.005 * s, -0.012 * s)), v(0.03, 0.03, 0.028), 0.02 * s)); // elbow
    P.push(capsule(fa, lerpV(el, wr, 0.05), lerpV(el, wr, 0.97), ar * 0.82, ar * 0.5, 0.025 * s));
    P.push(ellipsoid(fa, lerpV(el, wr, 0.3).add(new V3(sx * 0.008 * s, 0, 0.008 * s)), v(0.032 * mg, 0.07, 0.03 * mg), 0.025 * s, { muscle: M(`forearm${sd}` as Muscle) }));
    // Hand: palm (thin across x since palms face the thighs), fingers as a slightly cupped set.
    const palmC = lerpV(wr, ft, 0.3);
    P.push(ellipsoid(ha, palmC, v(0.016, 0.045, 0.042), 0.015 * s));
    const dir = ft.clone().sub(wr).normalize();
    for (let fgr = 0; fgr < 4; fgr++) {
      const off = (fgr - 1.5) * 0.019 * s;
      const base = lerpV(wr, ft, 0.55).add(new V3(0, 0, off));
      const len = (0.075 - Math.abs(fgr - 1.3) * 0.009) * s;
      const tip = base.clone().addScaled(dir, len).add(new V3(-sx * 0.012 * s, 0, 0));
      P.push(capsule(ha, base, tip, 0.0085 * s, 0.0068 * s, 0.006 * s));
    }
    const tb = lerpV(wr, ft, 0.22).add(new V3(-sx * 0.006 * s, 0, 0.032 * s));
    P.push(capsule(ha, tb, tb.clone().addScaled(dir, 0.045 * s).add(new V3(-sx * 0.014 * s, 0, 0.022 * s)), 0.011 * s, 0.0075 * s, 0.01 * s));
  }

  // ── Legs ──────────────────────────────────────────────────────────────────────────────
  for (const i of [0, 1] as const) {
    const sx = i === 0 ? 1 : -1, sd = i === 0 ? "L" : "R";
    const hp = L.hip[i], kn = L.knee[i], an = L.ankle[i];
    const th = S(`thigh${sd}` as Seg), sh = S(`shin${sd}` as Seg), fo = S(`foot${sd}` as Seg);
    const tr = 0.078 * s * Math.sqrt(g) * (0.9 + 0.1 * mg);
    P.push(capsule(th, hp.clone().add(new V3(sx * 0.012 * s, 0.01 * s, 0)), lerpV(hp, kn, 0.95), fatR(tr, 0.15), tr * 0.62, 0.04 * s, { soft: 0.3 }));
    P.push(ellipsoid(th, lerpV(hp, kn, 0.5).add(new V3(sx * 0.008 * s, 0, 0.032 * s)), v(0.055 * mg, 0.16, 0.045 * mg), 0.035 * s, { muscle: M(`quad${sd}` as Muscle) }));
    P.push(ellipsoid(th, lerpV(hp, kn, 0.45).add(new V3(0, 0, -0.03 * s)), v(0.05 * mg, 0.15, 0.045 * mg), 0.035 * s, { muscle: M(`ham${sd}` as Muscle) }));
    P.push(ellipsoid(th, lerpV(hp, kn, 0.3).add(new V3(-sx * 0.035 * s, 0, 0)), v(0.04, 0.12, 0.045), 0.035 * s)); // adductors
    P.push(ellipsoid(th, kn.clone().add(new V3(0, 0.01 * s, 0.022 * s)), v(0.03, 0.03, 0.022), 0.02 * s)); // patella
    P.push(capsule(sh, kn.clone().add(new V3(0, -0.01 * s, -0.005 * s)), lerpV(kn, an, 0.97), 0.05 * s * Math.sqrt(g), 0.03 * s, 0.03 * s));
    P.push(ellipsoid(sh, lerpV(kn, an, 0.28).add(new V3(sx * 0.004 * s, 0, -0.028 * s)), v(0.044 * mg, 0.095, 0.04 * mg), 0.03 * s, { muscle: M(`calf${sd}` as Muscle) }));
    P.push(capsule(sh, lerpV(kn, an, 0.15).add(new V3(0, 0, 0.022 * s)), lerpV(kn, an, 0.9).add(new V3(0, 0, 0.01 * s)), 0.018 * s, 0.014 * s, 0.02 * s)); // tibia ridge
    // Shoe: heel cup, upper and toe box over a flat sole.
    const heel = L.heel[i], toe = L.toe[i], ball = L.ball[i];
    const sole = L.soleHeight;
    P.push(capsule(fo, new V3(heel.x, sole + 0.035 * s, heel.z + 0.035 * s), new V3(ball.x, sole + 0.03 * s, ball.z), 0.038 * s, 0.04 * s, 0.025 * s));
    P.push(capsule(fo, new V3(ball.x, sole + 0.026 * s, ball.z - 0.01 * s), new V3(toe.x, sole + 0.018 * s, toe.z - 0.02 * s), 0.04 * s, 0.026 * s, 0.02 * s));
    P.push(capsule(fo, new V3(an.x, an.y - 0.005 * s, an.z), new V3(an.x, sole + 0.05 * s, an.z + 0.01 * s), 0.036 * s, 0.04 * s, 0.03 * s));
    P.push(capsule(fo, new V3(heel.x, sole * 0.5 + 0.012 * s, heel.z + 0.03 * s), new V3(toe.x, sole * 0.5 + 0.012 * s, toe.z - 0.03 * s), 0.024 * s, 0.024 * s, 0.01 * s, { r: new V3(0, 0, 0) }));
  }
  void mu;
  return P;
}
