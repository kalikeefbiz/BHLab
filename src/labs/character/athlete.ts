import * as T from "three";
import { Human, axis, up, clamp } from "./dynamics";
const V = T.Vector3;
type Point = T.Vector3;
const material = (color: number) =>
  new T.MeshStandardMaterial({ color, roughness: 0.78 });
const skin = material(0x80432d),
  lip = material(0x58251e),
  hair = material(0x191416),
  vest = material(0xff4700),
  black = material(0x21232a),
  trim = material(0x383b43),
  white = material(0xfff9ea);
const sphere = new T.SphereGeometry(1, 20, 14);
function part(
  parent: T.Object3D,
  g: T.BufferGeometry,
  m: T.Material,
  x = 0,
  y = 0,
  z = 0,
) {
  const o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  parent.add(o);
  o.castShadow = true;
  return o;
}
function oval(
  parent: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const o = part(parent, sphere, m, x, y, z);
  o.scale.set(w, h, d);
  return o;
}
// Elliptical sections along local Y, with anterior offsets.
type Ring = [number, number, number, number?];
function form(parent: T.Object3D, m: T.Material, rows: Ring[]) {
  const pts: number[] = [],
    idx: number[] = [];
  const n = 32;
  rows.forEach(([y, w, d, z = 0], i) => {
    for (let j = 0; j < n; j++) {
      const a = (j * Math.PI * 2) / n,
        k = i * n + j,
        l = i * n + ((j + 1) % n);
      pts.push(w * Math.sin(a), y, z + d * Math.cos(a));
      if (i) idx.push(k - n, l - n, k, l - n, l, k);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return part(parent, g, m);
}
function face(parent: T.Object3D) {
  const h = new T.Group();
  parent.add(h);
  h.position.set(0, 0.634, 0.025);
  form(h, skin, [
    [-0.05, 0.015, 0.02, 0.065],
    [-0.042, 0.042, 0.054, 0.042],
    [-0.01, 0.068, 0.081, 0.017],
    [0.039, 0.079, 0.099, 0.005],
    [0.075, 0.078, 0.099],
    [0.113, 0.08, 0.098],
    [0.157, 0.065, 0.077],
    [0.18, 0.012, 0.02],
  ]);
  oval(h, skin, 0, 0.037, 0.1, 0.012, 0.033, 0.01);
  oval(h, skin, 0, 0.017, 0.107, 0.018, 0.011, 0.013);
  oval(h, lip, 0, -0.007, 0.1, 0.026, 0.004, 0.004);
  oval(h, skin, 0, -0.014, 0.097, 0.019, 0.005, 0.006);
  const eyes: T.Group[] = [];
  for (const s of [-1, 1]) {
    oval(h, skin, s * 0.078, 0.028, 0, 0.014, 0.025, 0.014);
    oval(h, lip, s * 0.086, 0.029, 0.006, 0.007, 0.015, 0.007);
    const eye = new T.Group();
    h.add(eye);
    eyes.push(eye);
    eye.position.set(0.032 * s, 0.049, 0.094);
    eye.rotation.y = 0.45 * s;
    oval(eye, white, 0, 0, 0, 0.014, 0.004, 0.003);
    oval(eye, hair, 0, 0, 0.002, 0.005, 0.005, 0.002);
    oval(h, hair, 0.032 * s, 0.064, 0.093, 0.025, 0.005, 0.004).rotation.set(
      0,
      0.46 * s,
      -s * 0.13,
    );
    oval(h, hair, 0.073 * s, 0.082, 0, 0.009, 0.036, 0.045);
  }
  oval(h, hair, 0, 0.128, -0.009, 0.087, 0.073, 0.11);
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const curls = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), hair, 420);
  for (let i = 0; i < 420; i++) {
    const a = random() * 6.28,
      b = random() * 1.55,
      r = 0.011 + random() * 0.011;
    curls.setMatrixAt(
      i,
      new T.Matrix4()
        .makeScale(r, r, r)
        .setPosition(
          0.081 * Math.cos(a) * Math.sin(b),
          0.12 + 0.072 * Math.cos(b),
          0.098 * Math.sin(a) * Math.sin(b) - 0.01,
        ),
    );
  }
  h.add(curls);
  return (t: number, turn: number) => {
    h.rotation.set(
      0.047 + 0.033 * Math.sin(t * 1.6),
      0.16 * Math.sin(t * 0.84) + turn * 0.09,
      0.032 * Math.cos(t),
    );
    for (const e of eyes) e.scale.y = clamp(Math.abs((t % 3.73) - 2) * 15);
  };
}
function shoe(root: T.Group, s: number) {
  const o = new T.Group();
  root.add(o);
  form(o, white, [
    [0, 0, 0],
    [0.002, 0.052, 0.14, 0.054],
    [0.032, 0.059, 0.148, 0.055],
    [0.052, 0.054, 0.139, 0.054],
    [0.053, 0, 0],
  ]);
  form(o, black, [
    [0.034, 0.055, 0.14, 0.056],
    [0.06, 0.057, 0.134, 0.052],
    [0.076, 0.054, 0.12, 0.04],
    [0.103, 0.048, 0.084, 0.005],
    [0.123, 0.046, 0.064, -0.01],
    [0.13, 0, 0],
  ]);
  oval(o, vest, 0.051 * s, 0.06, 0.052, 0.008, 0.012, 0.068).rotation.x = 0.18;
  for (let i = 0; i < 4; i++)
    oval(o, trim, 0, 0.105 - i * 0.008, 0.052 + i * 0.017, 0.041, 0.004, 0.006);
  return o;
}
function segment(mesh: T.Mesh, a: Point, b: Point, width = 1) {
  const d = b.clone().sub(a);
  mesh.position.copy(a);
  mesh.scale.set(width, d.length(), width);
  // Stable frame at vertical extension (avoid antiparallel shortest-arc roll).
  d.normalize();
  const x = new V(0, 0, 1).cross(d);
  if (x.lengthSq() < 0.0001) x.set(1, 0, 0);
  mesh.quaternion.setFromRotationMatrix(
    new T.Matrix4().makeBasis(x.normalize(), d, x.clone().cross(d)),
  );
}
// Analytic two-link solution. Project pole onto the plane normal to the reach.
export function hinge(a: Point, b: Point, pole: Point, length: number) {
  const d = b.clone().sub(a);
  const height = Math.sqrt(Math.max(0, length * length - d.lengthSq() / 4));
  d.normalize();
  return a
    .clone()
    .lerp(b, 0.5)
    .addScaledVector(pole.addScaledVector(d, -pole.dot(d)).normalize(), height);
}
function limb(root: T.Group, s: number) {
  const foot = shoe(root, s);
  const thigh = form(root, skin, [
    [0, 0.079, 0.08],
    [0.4, 0.092, 0.099],
    [0.64, 0.078, 0.09],
    [0.9, 0.06, 0.066],
    [1, 0.056, 0.058],
  ]);
  const shorts = form(root, black, [
    [-0.13, 0.058, 0.083],
    [-0.091, 0.093, 0.124],
    [0.02, 0.112, 0.141],
    [0.28, 0.111, 0.139],
    [0.52, 0.105, 0.12],
    [0.61, 0.103, 0.116],
    [0.62, 0.08, 0.09],
  ]);
  const hem = form(root, trim, [
    [0.562, 0.105, 0.119],
    [0.58, 0.105, 0.119],
  ]);
  const knee = oval(root, skin, 0, 0, 0, 0.058, 0.061, 0.06);
  const calf = form(root, skin, [
    [0, 0.055, 0.056],
    [0.18, 0.061, 0.061],
    [0.32, 0.064, 0.073],
    [0.48, 0.056, 0.063],
    [0.78, 0.035, 0.041],
    [1, 0.032, 0.039],
  ]);
  const sock = form(root, white, [
    [0.61, 0.05, 0.056],
    [0.7, 0.045, 0.05],
    [0.89, 0.038, 0.043],
    [1, 0.038, 0.045],
  ]);
  const band = form(root, black, [
    [0.65, 0.049, 0.055],
    [0.68, 0.048, 0.054],
  ]);
  const arm = form(root, skin, [
    [-0.16, 0.019, 0.02],
    [0, 0.069, 0.073],
    [0.17, 0.072, 0.078],
    [0.33, 0.061, 0.064],
    [0.56, 0.058, 0.065],
    [0.84, 0.043, 0.046],
    [1, 0.039, 0.04],
  ]);
  const sleeve = form(root, vest, [
    [-0.24, 0.003, 0.005],
    [-0.19, 0.058, 0.066],
    [-0.11, 0.079, 0.084],
    [0.03, 0.087, 0.098],
    [0.16, 0.083, 0.092],
    [0.31, 0.076, 0.08],
    [0.42, 0.072, 0.076],
    [0.426, 0.05, 0.06],
  ]);
  const sleeveEdge = form(root, black, [
    [0.384, 0.074, 0.078],
    [0.417, 0.073, 0.077],
  ]);
  const elbow = oval(root, skin, 0, 0, 0, 0.041, 0.042, 0.042);
  const fore = form(root, skin, [
    [0, 0.039, 0.04],
    [0.16, 0.046, 0.049],
    [0.29, 0.045, 0.048],
    [0.63, 0.033, 0.038],
    [1, 0.024, 0.03],
  ]);
  const cuff = form(root, black, [
    [0.73, 0.034, 0.039],
    [0.92, 0.029, 0.034],
  ]);
  const palm = new T.Group();
  root.add(palm);
  oval(palm, skin, 0, -0.04, 0, 0.028, 0.061, 0.043);
  oval(palm, skin, -0.021 * s, -0.05, 0.038, 0.014, 0.044, 0.015).rotation.x =
    -0.42;
  for (let i = 0; i < 4; i++) {
    const finger = oval(
      palm,
      skin,
      -0.01 * s,
      -0.108,
      0.026 - i * 0.018,
      0.009,
      0.048 - 0.006 * Math.abs(i - 1),
      0.01,
    );
    finger.rotation.z = -s * 0.33;
  }
  return (h: Human, hip: Point, shoulder: Point, fwd: Point, right: Point) => {
    const f = h.feet[s < 0 ? 0 : 1];
    foot.position.copy(f.p);
    foot.rotation.y = f.yaw + 0.105 * s;
    const ankle = f.p.clone().addScaledVector(up, 0.097);
    const k = hinge(
      hip,
      ankle,
      fwd.clone().addScaledVector(right, s * 0.12),
      0.456,
    );
    knee.position.copy(k);
    segment(thigh, hip, k, 1 + 0.07 * h.compression);
    segment(shorts, hip, k);
    segment(hem, hip, k);
    for (const mesh of [calf, sock, band]) segment(mesh, k, ankle);
    const stride = ankle.clone().sub(h.p).dot(fwd);
    const run = clamp(h.speed / 3),
      reflex = clamp(h.shock + 0.45 * h.p.y);
    const swing =
      -stride * 1.65 +
      0.035 * Math.sin(h.time * 1.8 + s) -
      0.13 +
      h.compression * 2.8;
    const bend = 0.54 + run * 1.12 + reflex * 0.56;
    const side = 0.18 + 0.95 * reflex + 0.12 * run;
    const reach = (a: number) =>
      right
        .clone()
        .multiplyScalar(s * side)
        .addScaledVector(up, -Math.cos(a))
        .addScaledVector(fwd, Math.sin(a))
        .normalize()
        .multiplyScalar(0.321);
    const e = shoulder.clone().add(reach(swing - bend * 0.48));
    const wrist = e.clone().add(reach(swing + bend * 0.52));
    if (h.wall && shoulder.x > h.wallX - 0.72 && s * right.x > -0.1) {
      const w = clamp((shoulder.x - h.wallX + 0.72) * 4);
      wrist.lerp(
        new V(h.wallX - 0.044, 1.32 - h.compression, h.p.z + 0.19 * s),
        w,
      );
      e.lerp(
        hinge(
          shoulder,
          wrist,
          right.clone().multiplyScalar(s).addScaledVector(up, -1),
          0.321,
        ),
        w,
      );
    }
    elbow.position.copy(e);
    segment(sleeve, shoulder, e);
    segment(sleeveEdge, shoulder, e);
    segment(arm, shoulder, e, 1 + 0.055 * bend);
    segment(fore, e, wrist);
    segment(cuff, e, wrist);
    palm.position.copy(wrist);
    palm.rotation.set(-swing - bend * 0.52, h.yaw, s * 0.14, "YXZ");
    palm.scale.y = 1 - run * 0.26;
  };
}
export function athlete(root: T.Group) {
  const body = new T.Group();
  root.add(body);
  form(body, black, [
    [-0.108, 0, 0],
    [-0.08, 0.166, 0.125],
    [-0.035, 0.201, 0.149],
    [0.047, 0.196, 0.148],
    [0.115, 0.164, 0.127],
    [0.13, 0, 0],
  ]);
  form(body, skin, [
    [0.405, 0.208, 0.104],
    [0.49, 0.186, 0.086],
    [0.54, 0.076, 0.065],
    [0.66, 0.066, 0.069],
  ]);
  form(body, vest, [
    [0.035, 0.201, 0.152],
    [0.084, 0.186, 0.145],
    [0.123, 0.161, 0.126],
    [0.14, 0.172, 0.13],
    [0.24, 0.158, 0.113],
    [0.33, 0.18, 0.124],
    [0.408, 0.211, 0.141, 0.012],
    [0.46, 0.207, 0.129, 0.01],
    [0.498, 0.188, 0.102],
    [0.534, 0.093, 0.075],
    [0.54, 0.065, 0.065],
  ]);
  form(body, black, [
    [0.525, 0.119, 0.084],
    [0.541, 0.088, 0.077],
    [0.546, 0.068, 0.07],
  ]);
  for (const s of [-1, 1]) {
    oval(body, vest, s * 0.175, 0.447, 0, 0.077, 0.078, 0.104);
    oval(body, black, s * 0.157, 0.28, 0, 0.019, 0.175, 0.064).rotation.z =
      -s * 0.12;
  }
  for (let i = 0; i < 3; i++)
    part(
      body,
      new T.BoxGeometry(0.009, 0.029, 0.006),
      white,
      0.089 + i * 0.014,
      0.43,
      0.135 - i * 0.005,
    ).rotation.z = -0.36;
  const head = face(body),
    legs = [limb(root, -1), limb(root, 1)];
  return (h: Human) => {
    const t = h.time,
      fwd = axis(h.yaw),
      right = axis(h.yaw + Math.PI / 2),
      run = clamp(h.speed / 3);
    const wave = Math.sin(t * 1.57);
    const swing = h.feet[1].p.clone().sub(h.feet[0].p).dot(fwd);
    const shift =
      0.04 * Math.sin(t * 1.12) * (1 - run) +
      0.032 * (h.feet[0].p.y - h.feet[1].p.y) * 6;
    body.position
      .copy(h.p)
      .addScaledVector(right, shift)
      .addScaledVector(fwd, -0.42 * h.compression);
    body.position.y +=
      0.972 -
      h.compression +
      0.004 * wave -
      0.06 * run -
      0.084 * swing * swing +
      0.023 *
        run *
        Math.cos(
          2 *
            Math.PI *
            Math.max(...h.feet.map((f) => (f.phase < 1 ? f.phase : 0))),
        );
    body.rotation.set(
      0.078 + h.compression * 1.35 + 0.19 * run + h.lean.dot(fwd),
      h.yaw + 0.31 * swing + 0.055 * h.turn + 0.035 * Math.sin(t),
      -h.lean.dot(right) - 0.029 * h.turn + shift * 0.85,
      "YXZ",
    );
    body.scale.set(1 + 0.009 * wave, 1 + 0.006 * wave, 1 + 0.018 * wave);
    body.updateMatrixWorld();
    head(t, h.turn);
    legs.forEach((pose, i) => {
      const s = i * 2 - 1;
      pose(
        h,
        body.position.clone().addScaledVector(right, s * 0.097),
        body.localToWorld(new V(s * 0.222, 0.449, 0)),
        fwd,
        right,
      );
    });
  };
}
