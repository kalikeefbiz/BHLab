import { HALF, TAU, PI } from "./forge.js";
import { mark, grate } from "./marks.js";

export function bolt(f, x, y, z, r = 0.036, axis = "z", mat = "nickel") {
  if (!f.lod) return;
  f.can(mat, x, y, z, r, r * 1.13, axis, 0, 6);
}
export function rivets(f, w, h, z, r = 0.036, mat = "nickel") {
  if (!f.lod) return;
  for (let i of [-1, 1]) for (let j of [-1, 1]) bolt(f, i * w * 0.5, j * h * 0.5, z, r, "z", mat);
}
// All flange frames point along Y. Rotate the frame to place it on a horizontal line.
export function flange(f, r, finish = "brass", bolts = 8) {
  let h = Math.max(0.045, r * 0.39),
    R = r * 1.27;
  if (!f.lod) {
    f.can(finish, 0, 0, 0, R, h);
    return;
  }
  f.can("dark", 0, 0, 0, R * 0.975, h * 1.14);
  f.can(finish, 0, 0, 0, R, h, "y", 0.018);
  if (r > 0.12 && f.lod === 2) f.ring("mill", 0, 0, 0, R, 0.018, 0.019);
  if (f.lod === 2 || r > 0.24)
    f.around(bolts, r * 1.139, (a) => bolt(a, 0, h * 0.61, 0, r * 0.107, "y", "mill"), 0.2);
}
export function collar(f, r, mat = "brass") {
  f.can(mat, 0, 0, 0, r * 1.11, r * 0.32, "y", 0.01);
}
export function lamp(f, x = 0, y = 0, z = 0, size = 1, status) {
  if (!f.lod) {
    f.box(
      f.scene.materials[status ? status + "Status" : "lantern"],
      x,
      y + 0.22 * size,
      z,
      0.145,
      0.292,
      0.145,
    );
    return;
  }
  let l = f.at(x, y, z, 0, 0, 0, size);
  l.can("dark", 0, 0.076, 0, 0.126, 0.152, "y", 0.012);
  l.can("brass", 0, 0.167, 0, 0.119, 0.044);
  l.can(f.scene.materials[status ? status + "Status" : "lantern"], 0, 0.307, 0, 0.078, 0.237);
  l.can("brass", 0, 0.441, 0, 0.113, 0.034);
  if (f.lod) {
    l.lathe("mill", 0, 0.45, 0, [
      [0.115, 0],
      [0.05, 0.056],
      [0, 0.056],
    ]);
    bolt(l, 0, 0.51, 0, 0.035, "y", "trim");
    l.around(4, 0.09, (b) => b.can("copper", 0, 0.304, 0, 0.011, 0.269, "y", 0, 5), PI * 0.25);
  }
}
export function dial(f, x, y, z, r = 0.145) {
  if (!f.lod) return;
  let l = f.at(x, y, z);
  l.can("dark", 0, 0, 0, r * 1.18, r * 0.66, "z", 0.012);
  l.can("brass", 0, 0, r * 0.396, r * 1.073, r * 0.18, "z");
  l.can("ivory", 0, 0, r * 0.51, r * 0.92, r * 0.08, "z");
  if (f.lod) mark(l, "dial", 0, 0, r * 0.562, r * 1.83, r * 1.83);
  bolt(l, 0, 0, r * 0.563, r * 0.115, "z", "dark");
}
export function valve(f, x, y, z, r = 0.21, mat = "scarlet") {
  let l = f.at(x, y, z);
  l.can("nickel", 0, -r * 0.54, 0, r * 0.126, r * 1.19);
  l.can("brass", 0, 0, 0, r * 0.26, r * 0.25, "y", 0.013);
  l.torus(mat, 0, 0, 0, r, r * 0.088);
  l.around(3, r * 0.53, (a) => a.box(mat, 0, 0, 0, r * 0.105, r * 0.099, r * 0.94));
  bolt(l, 0, r * 0.18, 0, r * 0.138, "y");
}
export function rail(f, len, h = 0.58, spacing = 0.88) {
  let count = Math.max(1, Math.ceil(len / (f.lod ? spacing : spacing * 2)));
  for (let j = 0; j <= count; j++) {
    let x = len * (j / count - 0.5);
    f.can("mill", x, h * 0.5, 0, 0.025, h, "y", 0, 6);
    f.can("brass", x, 0.047, 0, 0.048, 0.094);
    if (f.lod) f.can("dark", x, h, 0, 0.04, 0.078);
  }
  for (let y of [0.49, 1]) f.can(y === 1 ? "trim" : "brass", 0, h * y, 0, 0.021, len, "x");
  f.box("brass", 0, 0.043, 0, len, 0.086, 0.03);
}
export function balustrade(f, r, h = 0.58, count = Math.ceil((TAU * r) / 0.93), arc = TAU) {
  for (let y of [0.49, 1]) f.ring(y === 1 ? "trim" : "brass", 0, y * h, 0, r, 0.038, 0.045, "y", 0, arc);
  if (!f.lod) count = Math.ceil(count * 0.5);
  let end = arc < TAU ? count + 1 : count;
  for (let i = 0; i < end; i++) {
    let a = f.rotate((i * arc) / count).at(0, 0, r);
    a.can("mill", 0, h * 0.5, 0, 0.027, h, "y", 0, 6);
    if (f.lod) {
      a.can("brass", 0, 0.048, 0, 0.055, 0.097);
      a.can("mill", 0, h, 0, 0.043, 0.073);
    }
  }
}
export function deck(f, r, h = 0.26, rails = true) {
  f.can("dark", 0, -h / 2, 0, r, h, "y", 0.023);
  f.ring("mill", 0, -h * 0.52, 0, r, 0.085, h * 0.69, "y", 0.013);
  f.ring("brass", 0, -0.031, 0, r, 0.092, 0.044);
  if (f.lod) f.around(Math.ceil((TAU * r) / 0.73), r + 0.049, (a) => bolt(a, 0, -h * 0.55, 0, 0.029));
  if (rails) balustrade(f, r - 0.09);
}
export function ladder(f, h, w = 0.47) {
  let n = Math.ceil(h / 0.237);
  for (let s of [-1, 1]) {
    f.can("gold", (s * w) / 2, h * 0.51, 0, 0.036, h * 1.04);
    for (let y of [0.15, h - 0.16]) f.box("mill", (s * w) / 2, y, -0.089, 0.079, 0.066, 0.23);
  }
  for (let j = 0; j < n; j++) f.can("brass", 0, ((j + 0.5) * h) / n, 0, 0.023, w, "x", 0, 6);
}
export function stair(f, h, len, w = 0.92) {
  let count = Math.ceil(h / 0.19);
  for (let j = 0; j < count; j++) {
    let z = len * (1 - (j + 0.5) / count),
      y = (h * (j + 1)) / count;
    f.box("mill", 0, y - 0.043, z, w, 0.086, len / count + 0.04, 0.015);
    grate(f, 0, y, z, w - 0.091, len / count - 0.018);
    f.box("brass", 0, y - 0.031, z + len / count / 2 + 0.019, w, 0.028, 0.015);
  }
  for (let s of [-1, 1]) {
    let x = (s * w) / 2;
    f.beam("shale", [x, 0.02, len], [x, h - 0.04, 0], 0.078, 0.15, 0.013);
    for (let t of [0, 0.5, 1]) f.can("brass", x, h * t + 0.297, len * (1 - t), 0.023, 0.74);
    for (let y of [0.33, 0.66]) f.rod("trim", [x, y, len], [x, h + y, 0], 0.029);
  }
}
export function vent(f, x, y, z, w, h) {
  if (!f.lod) return;
  f.box("mill", x, y, z, w, h, 0.16, 0.029);
  f.box("black", x, y, z + 0.082, w * 0.85, h * 0.8, 0.03);
  if (f.lod)
    for (let i = -3; i <= 3; i++) {
      f.at(x, y + h * i * 0.104, z + 0.104, 0, 0.29).box("shale", 0, 0, 0, w * 0.83, h * 0.047, 0.071);
    }
}
export function motor(f, x, y, z, w, h, d) {
  let m = f.at(x, y, z);
  m.box("dark", 0, 0, 0, w, h, d, 0.07);
  m.box("mill", 0, 0, d * 0.51, w * 0.9, h * 0.87, 0.097, 0.034);
  m.box("gold", 0, 0.33 * h, d * 0.535, w * 0.86, 0.079, 0.095);
  vent(m, 0, -0.079, d * 0.54, w * 0.76, h * 0.55);
  rivets(m, w * 0.78, h * 0.73, d * 0.56);
  for (let s of [-1, 1]) m.box("ochre", s * w * 0.47, 0, 0, w * 0.063, h * 1.034, d * 1.05, 0.022);
}
export function header(f, x1, x2, y, z, r, down, mat = "mill") {
  f.pipe(
    mat,
    r,
    [
      [x1, y - down, z],
      [x1, y, z],
      [x2, y, z],
      [x2, y - down, z],
    ],
    r * 2.29,
  );
  for (let x of [x1, x2]) flange(f.at(x, y - r * 2.46, z), r);
  let count = Math.max(1, Math.floor((x2 - x1) / 1.39));
  for (let j = 0; j < count; j++)
    flange(f.at(x1 + ((x2 - x1) * (j + 0.5)) / count, y, z, 0, 0, HALF), r, j % 2 ? "copper" : "brass");
}
export function sill(f, w, h, depth) {
  f.box("dark", 0, h / 2, 0, w, h, depth, 0.065);
  for (let y of [0.057, h - 0.064]) f.box("mill", 0, y, 0, w + 0.077, 0.116, depth + 0.077, 0.026);
  for (let a of [0, PI]) {
    let side = f.rotate(a);
    for (let i = -2; i <= 2; i++) {
      let b = side.at((i * w) / 5, h * 0.5, depth * 0.5);
      b.box("shale", 0, 0, 0.006, w * 0.195, h * 0.74, 0.074, 0.014);
      b.box(i % 2 ? "ochre" : "mill", w * 0.081, 0, 0.037, 0.097, h, 0.111, 0.015);
      if (f.lod) for (let y of [-0.32, 0.32]) bolt(b, w * 0.081, y * h, 0.098, 0.025);
    }
  }
}
