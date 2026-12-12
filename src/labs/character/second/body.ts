import * as T from "three";
import { Human, axis, sat as clamp, sides } from "./human";
const V = T.Vector3;
type Point = T.Vector3;
const material = (color: number) =>
  new T.MeshStandardMaterial({ color, roughness: 0.78 });
const skin = material(0x80432d),
  lip = material(0x58251e),
  hair = material(0x191416),
  vest = material(0xff4b0a),
  black = material(0x152032),
  trim = material(0x30415c),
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
  h.position.set(0, -0.058, 0.0);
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
      -0.105 + 0.033 * Math.sin(t * 1.6),
      0.085 * Math.sin(t * 0.84) +
        0.068 * Math.tanh(5 * Math.sin(t * 0.67)) +
        turn * 0.09,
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
// Continuous dynamic cross sections. Rotation is transported through the joint
// to avoid a seam and the radius increases with shortening on the flexor side.
function tube(root: T.Group, m: T.Material, rows: Ring[]) {
  const mesh = form(root, m, rows),
    g = mesh.geometry,
    pos = g.getAttribute("position");
  mesh.frustumCulled = false;
  const x = new V(),
    z = new V(),
    u = new V(),
    v = new V(),
    n = new V(),
    p = new V();
  const sine = Array.from({ length: 32 }, (_, i) =>
    Math.sin((Math.PI * i) / 16),
  );
  return (a: Point, b: Point, c: Point, lateral: Point, bulge = 0) => {
    u.subVectors(b, a).normalize();
    v.subVectors(c, b).normalize();
    const flex = 1 - u.dot(v);
    rows.forEach(([t, w, d, offset = 0], j) => {
      p.copy(t <= 1 ? a : b).lerp(t <= 1 ? b : c, t <= 1 ? t : t - 1);
      n.copy(u)
        .lerp(v, clamp((t - 0.79) / 0.42))
        .normalize();
      z.crossVectors(lateral, n).normalize();
      x.crossVectors(n, z).normalize();
      const muscle =
        1 + bulge + flex * 0.105 * Math.exp(-((t - 0.58) ** 2) * 17);
      for (let i = 0; i < 32; i++) {
        const dx = w * sine[i] * muscle,
          dz = d * sine[(i + 8) % 32] * muscle + offset;
        pos.setXYZ(
          j * 32 + i,
          p.x + x.x * dx + z.x * dz,
          p.y + x.y * dx + z.y * dz,
          p.z + x.z * dx + z.z * dz,
        );
      }
    });
    pos.needsUpdate = true;
    g.computeVertexNormals();
  };
}
function orient(o: T.Object3D, y: Point, x: Point) {
  const z = x.clone().cross(y).normalize();
  o.quaternion.setFromRotationMatrix(
    new T.Matrix4().makeBasis(y.clone().cross(z), y, z),
  );
}
function limb(root: T.Group, s: number) {
  const foot = shoe(root, s);
  const leg = tube(root, skin, [
    [0.32, 0.079, 0.087],
    [0.54, 0.086, 0.096],
    [0.72, 0.078, 0.087],
    [0.88, 0.062, 0.069],
    [0.97, 0.058, 0.062],
    [1, 0.056, 0.062, -0.003],
    [1.06, 0.056, 0.058],
    [1.18, 0.061, 0.063, 0.005],
    [1.31, 0.063, 0.071, 0.011],
    [1.46, 0.056, 0.064, 0.011],
    [1.61, 0.046, 0.053],
    [1.87, 0.032, 0.041],
    [2, 0.032, 0.038],
  ]);
  const shorts = tube(root, black, [
    [-0.19, 0.02, 0.045],
    [-0.1, 0.087, 0.113],
    [0, 0.104, 0.14],
    [0.16, 0.111, 0.139],
    [0.29, 0.11, 0.132],
    [0.4, 0.106, 0.119],
    [0.47, 0.105, 0.118],
    [0.485, 0.106, 0.12],
    [0.49, 0.08, 0.091],
  ]);
  const hem = tube(root, trim, [
    [0.437, 0.108, 0.122],
    [0.459, 0.108, 0.122],
  ]);
  const sock = tube(root, white, [
    [1.59, 0.053, 0.061],
    [1.63, 0.052, 0.06],
    [1.74, 0.046, 0.053],
    [1.94, 0.038, 0.045],
    [2, 0.038, 0.044],
  ]);
  const band = tube(root, black, [
    [1.637, 0.053, 0.061],
    [1.674, 0.052, 0.06],
  ]);
  const arm = tube(root, skin, [
    [0.21, 0.058, 0.06],
    [0.41, 0.062, 0.067],
    [0.61, 0.056, 0.063],
    [0.82, 0.046, 0.05],
    [0.93, 0.039, 0.043],
    [1, 0.04, 0.043],
    [1.1, 0.045, 0.048],
    [1.22, 0.046, 0.049],
    [1.46, 0.038, 0.043],
    [1.75, 0.03, 0.035],
    [2, 0.025, 0.03],
  ]);
  const sleeve = tube(root, vest, [
    [-0.255, 0.001, 0.001],
    [-0.212, 0.047, 0.062],
    [-0.14, 0.069, 0.085],
    [0, 0.081, 0.093],
    [0.16, 0.082, 0.09],
    [0.295, 0.074, 0.079],
    [0.38, 0.072, 0.077],
    [0.39, 0.057, 0.059],
  ]);
  const edge = tube(root, black, [
    [0.326, 0.075, 0.08],
    [0.379, 0.074, 0.079],
  ]);
  const bandArm = tube(root, black, [
    [1.73, 0.034, 0.04],
    [1.92, 0.031, 0.036],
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
  return (h: Human, j: number, right: Point) => {
    const i = sides[j],
      f = h.feet[j];
    const [hip, k, a, sh, e, w] = h.joints.slice(i, i + 6);
    const r = axis(f.yaw + Math.PI / 2);
    leg(hip, k, a, r, 0.024 * f.load);
    shorts(hip, k, a, r);
    hem(hip, k, a, r);
    sock(hip, k, a, r);
    band(hip, k, a, r);
    arm(sh, e, w, right);
    sleeve(sh, e, w, right);
    edge(sh, e, w, right);
    bandArm(sh, e, w, right);
    foot.position.copy(a);
    foot.position.y -= 0.096;
    foot.rotation.set(f.roll, f.yaw + 0.085 * s, 0, "YXZ");
    if (h.fall)
      foot.quaternion.slerp(
        new T.Quaternion().setFromUnitVectors(
          new V(0, 1, 0),
          k.clone().sub(a).normalize(),
        ),
        0.85 * clamp((2 - h.fall) * 2),
      );
    palm.position.copy(w);
    orient(palm, e.clone().sub(w).normalize(), right);
    if (h.hand === i + 5) palm.rotation.set(0, 0, -0.38);
    palm.scale.y = 0.98 - 0.23 * clamp(h.speed / 3);
  };
}
export function athlete(root: T.Group) {
  const body = new T.Group(),
    head = new T.Group();
  root.add(body, head);
  const look = face(head);
  const neck = tube(root, skin, [
    [0, 0.085, 0.079],
    [0.8, 0.073, 0.072],
    [1.3, 0.064, 0.063],
    [2, 0.061, 0.061],
  ]);
  const bib = document.createElement("canvas");
  bib.width = 512;
  bib.height = 512;
  const ctx = bib.getContext("2d")!;
  ctx.fillStyle = "#fffcf3";
  ctx.font = "italic 900 338px Arial";
  ctx.textAlign = "center";
  ctx.fillText("02", 247, 365);
  ctx.font = "bold 49px Arial";
  ctx.fillText("B H    L A B", 256, 437);
  const label = new T.CanvasTexture(bib);
  const print = new T.Mesh(
    new T.CylinderGeometry(0.163, 0.163, 0.166, 32, 1, true, -0.64, 1.28),
    new T.MeshBasicMaterial({
      map: label,
      transparent: true,
      depthWrite: false,
    }),
  );
  print.position.set(0, 0.391, 0.004);
  body.add(print);
  form(body, black, [
    [-0.108, 0, 0],
    [-0.08, 0.166, 0.125],
    [-0.035, 0.201, 0.149],
    [0.047, 0.196, 0.148],
    [0.115, 0.164, 0.127],
    [0.13, 0, 0],
  ]);
  const shirt = form(body, vest, [
    [0.035, 0.201, 0.152],
    [0.084, 0.186, 0.145],
    [0.123, 0.161, 0.126],
    [0.14, 0.172, 0.13],
    [0.158, 0.164, 0.123],
    [0.177, 0.166, 0.119],
    [0.2, 0.161, 0.117],
    [0.215, 0.16, 0.115],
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
  // Drive folds with the relative movement of the waist and rib cage.
  const cloth = shirt.geometry.getAttribute("position");
  const rest = cloth.array.slice();
  const limbs = [limb(root, -1), limb(root, 1)];
  return (h: Human) => {
    const [pelvis, , chest, skull] = h.joints;
    const right = h.joints[13].clone().sub(h.joints[7]).normalize();
    const y = chest.clone().sub(pelvis).normalize();
    body.position.copy(pelvis);
    orient(body, y, right);
    const breath = Math.sin(h.breath);
    const twist =
      h.joints[13].z - h.joints[7].z - h.joints[10].z + h.joints[4].z;
    for (let i = 0; i < 32 * 9; i++) {
      const x = rest[i * 3],
        y = rest[i * 3 + 1],
        z = rest[i * 3 + 2];
      const wave = Math.sin(
        ((i % 32) * Math.PI) / 4 -
          y * 28 +
          twist * 4 +
          0.36 * Math.sin(h.breath),
      );
      const fold = (0.003 + 0.015 * h.compression) * wave;
      cloth.setXYZ(
        i,
        x * (1 + fold * 3),
        y + fold + x * twist * 0.09,
        z * (1 + fold * 5),
      );
    }
    cloth.needsUpdate = true;
    shirt.geometry.computeVertexNormals();
    body.scale.set(1 + 0.009 * breath, 1, 1 + 0.026 * breath);
    neck(chest, chest.clone().lerp(skull, 0.5), skull, right);
    head.position.copy(skull);
    orient(
      head,
      skull
        .clone()
        .sub(chest)
        .normalize()
        .lerp(new V(0, 1, 0), h.fall ? 0 : 0.36)
        .normalize(),
      right,
    );
    look(h.time, h.turn + (h.hand >= 0 ? -3 : 0));
    limbs.forEach((pose, i) => pose(h, i, right));
  };
}
