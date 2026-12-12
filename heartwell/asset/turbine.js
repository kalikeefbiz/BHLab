import { PlaneGeometry } from "three";
import { PI, HALF, TAU } from "./forge.js";
import {
  bolt,
  rivets,
  lamp,
  flange,
  collar,
  ladder,
  rail,
  stair,
  vent,
  valve,
  dial,
  motor,
} from "./fittings.js";
import { mark, grate } from "./marks.js";
import { plume, spray } from "./effects.js";

function race(f, id) {
  let m = f.scene.materials[id];
  const w = f.branch(id + " / runner");
  f.scene.rig[id] = w.body;
  let sign = id === "turA" ? -1 : 1;
  f.scene.motion.push((dt, s) => {
    w.body.rotation.z += dt * sign * s[id] * 1.46;
  });
  // Root and shroud stay behind the blade tips. The annular light can be seen between the vanes.
  f.can("black", 0, 0, 0.363, 2.181, 0.29, "z", 0.04);
  f.ring(m, 0, 0, 0.608, 1.016, 0.532, 0.121, "z");
  f.ring(m, 0, 0, 0.601, 1.641, 0.038, 0.05, "z");
  f.ring("shale", 0, 0, 0.546, 1.695, 0.364, 0.091, "z");
  for (let i = 0; i < 24; i++) {
    let b = w.rotate(0, 0, (i * TAU) / 24);
    const vane = b.at(0, 0, 0.842, sign * 0.302);
    vane.plate(
      i % 2 ? "shale" : "mill",
      0,
      0,
      0,
      [
        [-0.038, 0.633],
        [0.038, 0.633],
        [0.161, 1.92],
        [-0.143, 1.92],
      ],
      0.279,
      0.021,
    );
    vane.beam("nickel", [-0.049, 0.71, 0.143], [-0.131, 1.89, 0.143], 0.022, 0.024);
    if (f.lod) {
      bolt(vane, 0, 1.607, 0.148, 0.032, "z", "brass");
      b.box(m, 0, 0.874, 0.721, 0.045, 0.283, 0.036);
    }
  }
  for (let [r, z, h, mat] of [
    [0.761, 0.824, 0.398, "mill"],
    [0.711, 1.117, 0.274, "brass"],
    [0.621, 1.298, 0.214, "shale"],
    [0.501, 1.464, 0.154, "mill"],
    [0.432, 1.582, 0.114, "brass"],
    [0.381, 1.78, 0.373, "nickel"],
    [0.411, 1.995, 0.114, "shale"],
  ]) {
    w.can(mat, 0, 0, z, r, h, "z", 0.033);
  }
  w.ring("copper", 0, 0, 2.074, 0.327, 0.124, 0.084, "z", 0.019);
  w.can("black", 0, 0, 2.069, 0.28, 0.034, "z");
  w.can(m, 0, 0, 2.096, 0.162, 0.03, "z");
  w.ring("nickel", 0, 0, 2.095, 0.193, 0.049, 0.056, "z");
  w.ring("mill", 0, 0, 1.073, 0.739, 0.09, 0.151, "z", 0.021);
  for (let i = 0; i < 16; i++) {
    let a = w.rotate(0, 0, (i * TAU) / 16);
    bolt(a, 0, 0.652, 1.266, 0.039, "z", "mill");
    bolt(a, 0, 0.544, 1.421, 0.033);
  }
}
function housing(f, id) {
  f.can("dark", 0, 0, -0.633, 2.352, 1.96, "z", 0.048);
  f.ring("shale", 0, 0, 0.147, 2.129, 0.473, 2.118, "z", 0.029);
  for (let [r, z, w, h, mat] of [
    [1.898, 1.245, 0.153, 0.22, "mill"],
    [2.034, 1.222, 0.172, 0.185, "gold"],
    [2.164, 1.241, 0.165, 0.232, "mill"],
    [2.254, 1.162, 0.117, 0.23, "brass"],
    [2.349, 0.905, 0.132, 0.426, "shale"],
    [2.381, 0.434, 0.094, 0.284, "mill"],
    [2.366, 0.224, 0.127, 0.081, "brass"],
    [2.43, -0.034, 0.171, 0.147, "mill"],
    [2.367, -0.836, 0.116, 0.459, "mill"],
  ]) {
    f.ring(mat, 0, 0, z, r, w, h, "z", 0.019);
  }
  // Segmented armor and the strapped steam chest follow the casing, rather than rotating with it.
  for (let i = -9; i <= 9; i++) {
    let a = (i * PI) / 17,
      b = f.rotate(0, 0, a);
    for (let r of [1.883, 2.18]) {
      for (let s of [-1, 1]) bolt(b, s * 0.061, r, 1.36, 0.027, "z", r < 2 ? "brass" : "nickel");
    }
    if (i % 2 === 0) {
      b.box("shale", 0, 2.034, 1.354, 0.109, 0.181, 0.079, 0.009);
      bolt(b, 0, 2.041, 1.408, 0.031, "z", "brass");
    }
    b.box("mill", 0, 2.395, 0.918, 0.417, 0.067, 0.496, 0.014);
    if (f.lod === 2) rivets(b.at(0, 2.43, 0.918, 0, -HALF), 0.315, 0.383, 0, 0.021, "brass");
    b.box("shale", 0, 2.429, -0.531, 0.416, 0.116, 0.781, 0.018);
    if (i % 3 === 0) {
      b.box("mill", 0, 2.473, 0.157, 0.181, 0.149, 0.362, 0.032);
      b.box("brass", 0, 2.568, 0.157, 0.13, 0.056, 0.261, 0.014);
    }
  }
  f.torus("mill", 0, 0, 0.339, 2.51, 0.105, "z");
  f.torus("copper", 0, 0, -0.785, 2.619, 0.105, "z");
  f.ring(f.scene.materials[id], 0, 0, -0.281, 2.502, 0.055, 0.062, "z");
  for (let i = -5; i <= 5; i++) {
    let b = f.rotate(0, 0, (i * PI) / 10);
    b.box("dark", 0, 2.682, -0.461, 0.865, 0.319, 0.796, 0.049);
    b.box(Math.abs(i) === 1 ? "mill" : "gold", 0, 2.835, -0.447, 0.838, 0.199, 0.834, 0.041);
    b.box(i % 2 ? "mill" : "ochre", 0, 2.735, -0.025, 0.823, 0.328, 0.084, 0.018);
    rivets(b.at(0, 2.74, 0.019), 0.678, 0.192, 0.02, 0.034, "mill");
    if (i % 2 === 0) {
      b.pipe(
        "copper",
        0.057,
        [
          [0, 2.681, -0.192],
          [0, 2.681, 0.643],
          [0, 2.394, 0.643],
        ],
        0.149,
      );
      b.box("mill", 0, 2.62, 0.611, 0.204, 0.196, 0.187, 0.023);
    }
    if (Math.abs(i) === 4) mark(b.at(0, 2.936, -0.438, 0, -HALF), "seal", 0, 0, 0, 0.549, 0.549);
    if (f.lod === 2) {
      // Paired oil capillaries and clamps over the inspection hatches.
      for (const x of [-0.321, 0.321]) bolt(b, x, 2.936, -0.072, 0.036, "y", "mill");
      for (const x of [-0.063, 0.063])
        b.pipe(
          "mill",
          0.036,
          [
            [x, 2.363, -0.317],
            [x, 2.634, -0.317],
            [x, 2.634, 0.558],
            [x, 2.384, 0.558],
          ],
          0.092,
        );
      b.box("brass", 0, 2.626, 0.466, 0.252, 0.119, 0.073, 0.012);
      b.box("shale", 0, 2.624, 0.166, 0.249, 0.092, 0.057, 0.011);
    }
  }
  for (let s of [-1, 1]) {
    f.box("shale", s * 2.651, 0.026, -0.431, 0.544, 1.25, 0.896, 0.065);
    f.box("mill", s * 2.152, -0.213, 1.069, 0.72, 0.529, 0.769, 0.051);
    f.pipe(
      "mill",
      0.108,
      [
        [s * 2.624, 0.289, -0.264],
        [s * 2.624, 0.289, 0.724],
        [s * 2.624, -0.474, 0.724],
      ],
      0.209,
    );
    flange(f.at(s * 2.624, 0.289, 0.188, 0, HALF), 0.108);
    lamp(f, s * 2.336, 0.067, 1.152, 0.869, id);
  }
  for (let level of [2, 3]) {
    let g = f.branch("Stator " + level);
    f.scene.upgrade(g, "tur", level);
    let z = level === 2 ? 0.81 : -0.964;
    g.ring("gold", 0, 0, z, 2.528, 0.177, 0.224, "z", 0.037);
    for (let j = -6; j <= 6; j++) {
      let b = g.rotate(0, 0, (j * PI) / 12);
      b.box("mill", 0, 2.55, z, 0.246, 0.321, 0.25, 0.026);
      b.box(f.scene.materials[id], 0, 2.728, z, 0.147, 0.049, 0.133);
    }
  }
}
function wetWell(f, id, solo) {
  let m = f.scene.materials[id + "Water"];
  f.box("dark", 0, -1.535, 0.12, 6.62, 0.151, 5.738, 0.038);
  f.box("shale", 0, -0.789, -0.792, 6.492, 1.526, 3.739, 0.046);
  f.box("black", 0, -0.838, 1.929, 5.673, 1.114, 1.75);
  for (let s of [-1, 1]) {
    f.box("mill", s * 2.943, -0.603, 1.937, 0.723, 1.799, 1.868, 0.052);
    let side = f.at(s * 3.236, 0, 0, s * HALF);
    for (let j = -3; j <= 3; j++) {
      let a = side.at(j * 0.798, 0, 0);
      a.box("shale", 0, -0.718, 0, 0.783, 1.425, 0.083, 0.024);
      if (j % 2 === 0) a.box("mill", 0, -0.702, 0.058, 0.116, 1.5, 0.143, 0.026);
      rivets(a.at(0, -0.688, 0.049), 0.624, 1.19, 0, 0.029);
    }
    f.box("mill", s * 3.135, -0.128, -0.136, 0.24, 0.171, 5.523, 0.029);
    rail(f.at(s * 3.128, 0.33, 1.931, HALF), 1.66, 0.49);
    lamp(f, s * 3.112, 0.32, 2.719, 0.99);
    if (solo) {
      stair(f.at(s * 3.181, -1.594, 1.172, s * HALF), 1.899, 1.331, 0.819);
      grate(f, s * 2.968, 0.297, 1.924, 0.574, 1.711);
      side.box("mill", 0, -1.438, 0.044, 5.863, 0.216, 0.228, 0.037);
      for (let u of [-1, 1]) {
        let brace = side.at(u * 2.542, -0.703, 0.122);
        brace.box("mill", 0, 0, 0, 0.247, 1.449, 0.116, 0.037);
        brace.box("brass", 0, -0.506, 0.021, 0.262, 0.43, 0.148, 0.034);
        for (let y of [0.623, -0.413, -0.64]) bolt(brace, 0, y, 0.111, 0.034, "z", "dark");
      }
      let access = side.at(-s * 1.956, -0.429, 0.139);
      access.box("mill", 0, 0, 0, 0.318, 0.389, 0.214, 0.023);
      access.box(f.scene.materials.lantern, 0, 0, 0.109, 0.143, 0.102, 0.034);
      access.can("copper", 0, -0.522, 0, 0.044, 0.824);
      rivets(access, 0.249, 0.292, 0.11, 0.023);
    }
    lamp(f, s * 3.081, 0.061, -2.43, 0.973);
  }
  f.box("dark", 0, -0.531, 2.837, 6.494, 1.938, 0.247, 0.051);
  f.box("mill", 0, 0.396, 2.842, 6.549, 0.151, 0.289, 0.031);
  for (let i = -5; i <= 5; i++) {
    let g = f.at(i * 0.571, -0.561, 2.961);
    g.box("shale", 0, 0, 0, 0.559, 1.608, 0.099, 0.027);
    rivets(g, 0.41, 1.476, 0.055, 0.033);
    if (f.lod === 2) {
      g.box("mill", 0, -0.864, 0.024, 0.567, 0.187, 0.174, 0.023);
      g.box("mill", 0, 0.879, 0.025, 0.563, 0.182, 0.151, 0.017);
      for (const y of [-0.865, 0.873]) for (const x of [-0.191, 0.191]) bolt(g, x, y, 0.113, 0.031);
    }
    if (i % 3 === 0) {
      g.box("gold", 0, -0.014, 0.113, 0.243, 1.986, 0.169, 0.03);
      rivets(g, 0.135, 1.613, 0.213, 0.029, "mill");
      g.box("mill", 0, -0.691, 0.172, 0.343, 0.465, 0.237, 0.022);
      g.box("gold", 0, 0.812, 0.023, 0.243, 0.416, 0.476, 0.031);
      g.box("mill", 0, -0.87, 0.232, 0.461, 0.162, 0.48, 0.02);
      for (let s of [-1, 1]) {
        g.beam("mill", [s * 0.156, -0.854, 0.378], [s * 0.137, -0.31, 0.112], 0.067, 0.066);
        bolt(g, s * 0.082, 0.827, 0.268, 0.036, "z", "mill");
      }
    }
  }
  rail(f.at(0, 0.464, 2.844), 6.177, 0.449);
  const water = f.branch(id + " / coolant");
  water
    .at(0, 0.023, 1.89, 0, -HALF)
    .emit(m, new PlaneGeometry(5.188, 1.677, [10, 34, 68][f.lod], [5, 13, 24][f.lod]));
  f.scene.motion.push((dt, s) => {
    water.body.position.y = -0.255 + s.coolant * 0.603;
    water.body.visible = s.coolant > 0.003;
    m.userData.flow.value = Math.min(1.39, s[id] * 1.29);
  });
  spray(f.at(0, 0.524, 0), id, f.lod === 2 ? 364 : 156, 1.84, () => water.body.position.y - 0.524);
}
function governor(f, id, solo) {
  let m = f.scene.materials[id];
  let plant = f.at(0, 0, -1.923);
  plant.box("dark", 0, 1.239, 0, 5.56, 2.424, 1.216, 0.089);
  plant.box("mill", 0, 2.449, 0, 5.852, 0.216, 1.504, 0.047);
  rail(plant.at(0, 2.56, -0.686), 5.669, 0.486);
  rail(plant.at(-2.842, 2.56, 0, HALF), 1.324, 0.486);
  rail(plant.at(2.842, 2.56, 0, HALF), 1.324, 0.486);
  rail(plant.at(0, 2.56, 0.666), 5.645, 0.497);
  grate(plant, 0, 2.557, 0, 5.498, 1.327);
  for (let i = -2; i <= 2; i++) {
    let b = plant.at(i * 1.042, 0, -0.642, PI);
    motor(b, 0, 0.862, 0, 0.871, 1.192, 0.167);
    vent(b, 0, 1.942, 0.021, 0.759, 0.54);
    b.can("copper", 0.489, 1.21, 0.091, 0.042, 2.43);
  }
  let vessel = plant.at(-1.631, 0, 0);
  vessel.can("mill", 0, 3.102, 0, 0.557, 1.127, "y", 0.045);
  vessel.dome("shale", 0, 3.666, 0, 0.549, 0.457);
  vessel.can("dark", 0, 4.199, 0, 0.204, 0.351);
  flange(vessel.at(0, 4.351, 0), 0.204);
  for (let y of [2.748, 3.446, 3.679]) vessel.ring("brass", 0, y, 0, 0.564, 0.083, 0.079);
  lamp(vessel, 0, 3.159, 0.553, 0.725);
  plume(vessel, id, 0, 4.371, 0, 0.543);
  plant.pipe(
    "mill",
    0.267,
    [
      [-1.61, 3.78, 0],
      [-3.083, 3.78, 0],
      [-3.083, 0.024, 0],
    ],
    0.592,
  );
  for (let y of [0.385, 1.647, 2.957]) flange(plant.at(-3.083, y, 0), 0.267);
  flange(plant.at(-2.318, 3.78, 0, 0, 0, HALF), 0.267);
  for (let z of [-0.573, 0.511]) {
    plant.pipe(
      "mill",
      0.071,
      [
        [-2.782, 0.161, z],
        [-2.782, 1.679, z],
        [-3.053, 1.679, z],
        [-3.053, 1.679, 0],
      ],
      0.118,
    );
    flange(plant.at(-2.782, 0.871, z), 0.073);
  }
  if (f.lod === 2) {
    for (let z of [-0.629, 0.632]) {
      let a = plant.at(-3.094, 0, z, -HALF);
      a.box("shale", 0, 0.662, 0, 0.369, 1.231, 0.439, 0.049);
      a.box("mill", 0, 0.743, 0.21, 0.331, 0.844, 0.148, 0.033);
      a.can("mill", 0, 1.344, 0, 0.102, 0.321);
      flange(a.at(0, 1.404, 0), 0.101);
      dial(a, 0, 0.932, 0.298, 0.113);
      rivets(a.at(0, 0.498, 0.286), 0.213, 0.181, 0, 0.023);
      a.pipe(
        "brass",
        0.048,
        [
          [0, 0.476, 0.224],
          [0, 0.476, 0.399],
          [0, 0.027, 0.399],
        ],
        0.094,
      );
    }
    vessel.around(8, 0.557, (a) => {
      a.box("shale", 0, 3.122, 0, 0.041, 1.058, 0.027);
      for (let h of [2.757, 3.438, 3.683]) bolt(a, 0, h, 0.049, 0.024);
    });
  }
  for (let s of [-1, 1]) {
    let g = plant.at(s * 3.027, 0, 0.832, s * HALF);
    g.can("mill", 0, 1.104, 0, 0.159, 2.207);
    for (let y of [0.224, 0.743, 1.931]) collar(g.at(0, y, 0), 0.16);
    g.can(m, 0, 1.442, 0.118, 0.082, 0.748);
    g.pipe("copper", 0.074, [
      [0, 1.897, 0],
      [0, 1.897, -0.54],
      [0, 1.344, -0.54],
    ]);
    valve(g, 0, 2.375, 0, 0.168, "brass");
    dial(g, 0, 0.612, 0.155, 0.133);
    if (solo) ladder(f.at(s * 3.068, 0, -0.766, s * HALF), 2.588, 0.366);
    if (f.lod) {
      for (let y of [1.016, 1.826]) collar(g.at(0, y, 0.108), 0.093);
      g.pipe(
        "mill",
        0.105,
        [
          [0, 1.915, 0],
          [-s * 0.313, 1.915, 0],
          [-s * 0.313, 1.915, -0.473],
        ],
        0.119,
      );
      g.pipe("copper", 0.048, [
        [0, 0.923, 0.02],
        [-s * 0.251, 0.923, 0.02],
        [-s * 0.251, 0.923, -0.464],
      ]);
      valve(g.at(0, 0.352, 0.286, 0, HALF), 0, 0, 0, 0.129, "brass");
      g.can("mill", 0, 0.352, 0.191, 0.092, 0.184, "z");
    }
  }
  plant.can("mill", 1.362, 2.958, 0, 0.277, 0.854);
  plant.dome("mill", 1.362, 3.38, 0, 0.27, 0.221);
  valve(plant, 1.362, 3.76, 0, 0.221, "brass");
  plant.pipe("brass", 0.052, [
    [1.365, 3.322, 0],
    [0.718, 3.322, 0],
    [0.718, 2.445, 0],
  ]);
  for (let i = -1; i <= 1; i++) lamp(plant, i * 0.262, 3.371, 0.106, 0.79);
  plant.box("mill", 0, 2.967, 0.14, 0.924, 0.89, 0.531, 0.05);
  if (f.lod) {
    const relief = plant.at(-0.141, 3.435, 0.089);
    relief.can("shale", 0, 0.356, 0, 0.162, 0.654, "y", 0.031);
    relief.dome("mill", 0, 0.672, 0, 0.161, 0.158);
    for (let h of [0.099, 0.488, 0.677]) collar(relief.at(0, h, 0), 0.162);
    relief.pipe(
      "copper",
      0.039,
      [
        [0, 0.772, 0],
        [0, 0.915, 0],
        [0.487, 0.915, 0],
        [0.487, -0.156, 0],
        [0.788, -0.156, 0],
      ],
      0.113,
    );
    plant.pipe(
      "mill",
      0.076,
      [
        [1.379, 3.329, 0.155],
        [1.379, 3.329, 0.475],
        [2.29, 3.329, 0.475],
        [2.29, 2.556, 0.475],
      ],
      0.131,
    );
  }
}
export function turbine(f, solo, id) {
  wetWell(f, id, solo);
  let axis = f.at(0, 0.524, 0);
  housing(axis, id);
  race(axis, id);
  governor(id === "turB" ? f.mirrorX() : f, id, solo);
}
