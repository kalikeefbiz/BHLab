import { TAU, HALF, PI } from "./forge.js";
import {
  bolt,
  rivets,
  rail,
  lamp,
  flange,
  collar,
  balustrade,
  stair,
  vent,
  valve,
  dial,
  header,
} from "./fittings.js";
import { mark, grate } from "./marks.js";

function plinth(f, R, y) {
  f.ring("dark", 0, y * 0.491, 0, (R + 2.535) * 0.5, R - 2.535, y * 0.954, "y", 0.034);
  f.ring("mill", 0, 0.134, 0, R, 0.252, 0.249, "y", 0.047);
  f.ring("shale", 0, y - 0.086, 0, (R + 2.527) * 0.5, R - 2.527, 0.172);
  f.around(60, R - 0.523, (g, i) => {
    grate(g, 0, y, 0, 0.711, 0.789);
    g.box("mill", 0.361, y + 0.006, 0, 0.046, 0.049, 0.838);
    if (i % 2 === 0) bolt(g, 0.365, y + 0.041, -0.26, 0.032, "y", "brass");
  });
  f.around(36, 3.087, (a) => grate(a, 0, y, 0, 0.46, 0.518));
  for (let r of [R, 2.574]) {
    f.ring("mill", 0, y - 0.183, 0, r, 0.267, 0.366, "y", 0.046);
    f.ring("brass", 0, y - 0.046, 0, r, 0.277, 0.048);
  }
  f.around(36, R, (a, i) => {
    a.box("shale", 0, y * 0.468, 0, (TAU * R) / 36 - 0.026, y * 0.769, 0.142, 0.043);
    rivets(a.at(0, y * 0.48, 0.071), 1.133, 1.338, 0, 0.043, "brass");
    if (i % 2 === 0) {
      a.box("mill", 0, y * 0.481, 0.076, 0.473, 1.934, 0.213, 0.037);
      a.box(i % 4 === 0 ? "gold" : "mill", 0, 1.354, 0.197, 0.366, 1.465, 0.163, 0.038);
      a.box("mill", 0, 0.196, 0.361, 0.716, 0.311, 0.946, 0.046);
      a.beam("shale", [0, 0.29, 0.566], [0, 0.883, 0.198], 0.49, 0.268, 0.056);
      rivets(a.at(0, 1.362, 0.287), 0.223, 1.243, 0, 0.037, "mill");
    } else {
      vent(a, 0, 1.353, 0.106, 0.527, 0.369);
      a.box("brass", 0, 0.686, 0.101, 0.643, 0.289, 0.16, 0.04);
      a.box(f.scene.materials.lantern, 0, 0.69, 0.189, 0.45, 0.148, 0.04);
    }
    if (i % 3 === 0) lamp(a, 0, y, -0.327, 0.977);
    if (i === 0 || i === 18) {
      let g = a.at(0, 1.184, 0.348);
      g.box("shale", 0, 0, 0, 1.387, 1.965, 0.256, 0.068);
      g.box("gold", 0, 0.218, 0.133, 1.194, 1.116, 0.184, 0.068);
      mark(g, "seal", 0, 0.224, 0.231, 0.796, 0.796);
      rivets(g, 1.193, 1.736, 0.138, 0.046);
    }
  });
  balustrade(f.at(0, y, 0, 0.765), R - 0.163, 0.518, 65, TAU - 0.208);
  balustrade(f.at(0, y, 0), 2.752, 0.446, 24);
  f.around(24, 2.583, (a) => a.box("mill", 0, y * 0.5, 0, 0.179, y, 0.149, 0.032));
  stair(f.rotate(0.661).at(0, 0.034, R + 0.095), y - 0.034, 1.946, 1.259);
  const controls = f.rotate(0.327).at(0, 0, R + 0.291);
  controls.box("shale", 0, 1.414, 0, 1.882, 1.428, 0.474, 0.079);
  controls.box("mill", 0, 1.847, 0.265, 1.761, 0.534, 0.194, 0.051);
  rivets(controls.at(0, 1.447, 0.251), 1.695, 1.231, 0, 0.042);
  for (let i = -1; i <= 1; i++) {
    let x = 0.484 * i;
    dial(controls, x, 1.844, 0.374, 0.163);
    controls.can("brass", x, 1.134, 0.27, 0.103, 0.717);
    controls.can(f.scene.materials.pump, x, 1.154, 0.288, 0.114, 0.45);
    for (let y of [0.898, 1.418]) collar(controls.at(x, y, 0.268), 0.129);
    controls.pipe("copper", 0.054, [
      [x, 0.896, 0.31],
      [x, 0.572 + 0.108 * i, 0.31],
      [-1.518, 0.572 + 0.108 * i, 0.31],
      [-1.518, 0.572 + 0.108 * i, -0.478],
    ]);
  }
  lamp(controls, -0.719, 2.129, 0.021, 0.77, "pump");
  for (let s of [-1, 1]) {
    const belt = f.rotate(s * 0.376).at(0, 0, R + 0.299);
    belt.pipe(
      "mill",
      0.092,
      [
        [-1.43, 1.286, -0.281],
        [-1.43, 1.286, 0.056],
        [-1.43, 0.658, 0.056],
        [0.956, 0.658, 0.056],
        [0.956, 0.147, 0.056],
      ],
      0.197,
    );
    for (let x of [-1.17, -0.489, 0.693]) flange(belt.at(x, 0.658, 0.056, 0, 0, HALF), 0.094);
    belt.box("mill", 0.956, 0.131, 0.051, 0.316, 0.25, 0.363, 0.036);
  }
}
function ram(g, i, solo) {
  // The drive housing straddles the line. Two glands conceal the ends of each translating stem.
  g.box("dark", 0, 0.264, 0, 1.951, 0.469, 1.463, 0.078);
  g.box("mill", 0, 0.447, 0, 1.756, 0.278, 1.564, 0.044);
  g.can("mill", 0, 1.064, 0, 0.635, 1.426, "x", 0.07);
  for (let s of [-1, 1]) {
    let a = g.at(s * 0.671, 1.064, 0, 0, 0, -s * HALF);
    flange(a, 0.552, "mill", 12);
    a.can("shale", 0, 0.273, 0, 0.423, 0.436, "y", 0.034);
    flange(a.at(0, 0.461, 0), 0.414, "brass", 10);
    g.beam("gold", [s * 0.457, 0.398, 0.798], [s * 0.319, 1.822, 0.684], 0.136, 0.166, 0.025);
    for (let h of [0.493, 1.689])
      bolt(g, s * (h < 1 ? 0.444 : 0.331), h, h < 1 ? 0.881 : 0.779, 0.052, "z", "mill");
    g.pipe(
      "mill",
      0.118,
      [
        [s * 0.469, 1.493, 0.184],
        [s * 0.469, 1.653, 0.898],
        [s * 0.55, 0.47, 1.104],
        [s * 0.55, 0.083, 1.104],
      ],
      0.227,
    );
    for (let y of [0.186, 0.416]) flange(g.at(s * 0.55, y, 1.104), 0.121);
  }
  g.box("gold", 0, 1.812, 0, 0.857, 0.153, 1.553, 0.041);
  if (solo) {
    mark(g.at(0, 1.893, 0, 0, -HALF), "seal", 0, 0, 0, 0.495, 0.495);
    for (const s of [-1, 1]) {
      const k = g.at(s * 0.604, 0, 0.017);
      k.box("ochre", 0, 1.737, 0.024, 0.396, 0.178, 0.616, 0.031);
      k.pipe(
        "mill",
        0.121,
        [
          [0, 1.738, -0.388],
          [0, 1.738, 1.021],
          [0, 1.239, 1.169],
          [0, 0.204, 1.169],
        ],
        0.262,
      );
      for (let y of [0.288, 0.97]) flange(k.at(0, y, 1.169), 0.117);
      k.box("shale", 0, 0.206, 1.163, 0.439, 0.412, 0.422, 0.055);
      rivets(k.at(0, 0.187, 1.386), 0.313, 0.256, 0, 0.027);
      collar(k.at(0, 1.739, 0.556, 0, HALF), 0.123);
      k.pipe(
        "copper",
        0.05,
        [
          [s * 0.171, 0.461, 0.532],
          [s * 0.171, 0.461, 1.306],
          [s * 0.171, 0.161, 1.306],
        ],
        0.117,
      );
    }
    g.can("mill", 0, 0.588, -0.826, 0.338, 0.582);
    g.pipe(
      "mill",
      0.164,
      [
        [0, 1.23, -0.597],
        [0, 1.23, -1.049],
        [0, 0.121, -1.049],
      ],
      0.227,
    );
    flange(g.at(0, 0.687, -1.049), 0.164);
  }
  g.box("dark", 0, 1.101, 0.607, 0.687, 1.189, 0.189, 0.052);
  mark(g, "gilt", 0, 1.124, 0.706, 0.561, 0.561);
  rivets(g.at(0, 1.871, 0, 0, -HALF), 0.667, 1.271, 0.024, 0.041, "mill");
  let a = g.at(-1.418, 0, 0.377);
  a.can("mill", 0, 0.856, 0, 0.204, 1.567);
  collar(a.at(0, 1.533, 0), 0.225);
  a.can("nickel", 0, 1.738, 0, 0.064, 0.381);
  valve(a, 0, 1.986, 0, 0.26);
  a.can("brass", 0, 0.712, 0.219, 0.098, 0.956);
  a.can(g.scene.materials.pump, 0, 0.841, 0.222, 0.102, 0.491);
  let d = g.at(1.379, 0, 0.212);
  d.can("mill", 0, 1.029, 0, 0.139, 1.898);
  dial(d, 0, 1.898, 0.124, 0.181);
  lamp(d, 0, 0.671, 0.321, 0.764, "pump");
  const p = g.at(0.909, 0, 0.689);
  for (let y of [0.431, 1.446]) {
    p.can("shale", 0, y, 0, 0.144, 0.497, "y", 0.036);
    collar(p.at(0, y + 0.171, 0), 0.151);
  }
  let rod = p.at(0, 0.957, 0).branch("Plunger " + i);
  rod.can("nickel", 0, 0, 0, 0.079, 1.101);
  rod.can("brass", 0, 0, 0, 0.141, 0.137, "y", 0.021);
  g.scene.rig.pistons.push(rod.body);
  // The field and standalone skids use different heights and scales. Keep a local cam centre
  // so the spindle stays inside both glands in either installation, including in exported clips.
  const centre = rod.body.position.y,
    throwRadius = 0.171 * rod.body.scale.y;
  let theta = i * HALF;
  rod.body.userData.cam = { centre, throwRadius, phase: theta };
  g.scene.motion.push((dt, s) => {
    if (!s.broken.pump) theta += dt * s.pump * 4.6;
    rod.body.position.y = centre + throwRadius * Math.cos(theta);
  });
  if (solo)
    g.pipe("copper", 0.089, [
      [0, 0.447, -0.491],
      [0, 0.447, -1.624],
      [0, 0.02, -1.624],
    ]);
}
function pressureVessel(f) {
  f.can("mill", 0, 1.67, 0, 0.741, 2.947, "y", 0.078);
  f.dome("shale", 0, 3.134, 0, 0.744, 0.436);
  f.can("mill", 0, 3.683, 0, 0.166, 0.297);
  flange(f.at(0, 3.78, 0), 0.167);
  for (let y of [0.279, 0.788, 2.592, 3.089]) f.ring("brass", 0, y, 0, 0.742, 0.091, 0.081);
  f.around(
    8,
    0.746,
    (g) => {
      g.box("shale", 0, 1.735, 0, 0.051, 2.708, 0.041);
      for (let y of [0.293, 0.805, 2.597, 3.109]) bolt(g, 0, y, 0.043, 0.026);
      if (g.lod === 2) {
        const arch = [];
        for (let i = 0; i <= 5; i++)
          arch.push([0, 3.15 + 0.425 * Math.sin(i * PI * 0.1), 0.745 * (Math.cos(i * PI * 0.1) - 1)]);
        g.pipe("brass", 0.023, arch, 0.032);
      }
    },
    PI / 8,
  );
  f.can(f.scene.materials.pump, 0, 1.713, 0.739, 0.108, 1.933);
  for (let y of [0.814, 1.686, 2.589]) collar(f.at(0, y, 0.743), 0.126);
  for (let s of [-1, 1]) {
    f.pipe("copper", 0.057, [
      [0, 3.756, 0],
      [s * 0.449, 3.756, 0],
      [s * 0.449, 3.226, 0],
    ]);
    collar(f.at(s * 0.289, 3.756, 0, 0, 0, HALF), 0.061);
    f.pipe("mill", 0.076, [
      [s * 0.47, 2.276, 0.437],
      [s * 0.808, 2.276, 0.437],
      [s * 0.808, -0.179, 0.437],
      [s * 0.458, -0.179, 0.437],
    ]);
    for (let y of [0.309, 1.696]) collar(f.at(s * 0.808, y, 0.437), 0.083);
  }
  f.can("mill", 0, 3.934, 0, 0.088, 0.329);
  valve(f, 0, 4.14, 0, 0.146, "brass");
  balustrade(f.at(0, 3.057, 0), 0.761, 0.304, 9);
}
export function pumps(f, solo) {
  const R = solo ? 5.287 : 7.473;
  const deckY = solo ? 2.123 : 0;
  if (solo) plinth(f, 7.718, deckY);
  let base = f.at(0, deckY, 0);
  let scale = solo ? 1.113 : 0.563;
  let radius = 0.234 * scale;
  const segments = solo ? 24 : 36;
  const half = PI / segments,
    chord = 2 * R * Math.sin(half);
  // Each pair of tangent lines meets at a machined coupling on the pitch circle.
  base.around(
    segments,
    R * Math.cos(half),
    (a, i) => {
      if (!solo && ((i >= 5 && i < 14) || (i >= 22 && i < 31))) {
        a.can("mill", 0, -1.812, 0, radius, chord, "x");
        return;
      }
      let p = a.at(0, 1.064 * scale, 0);
      if (i % 3 === 1) {
        const span = chord * 0.706;
        p.can(f.scene.materials.pump, 0, 0, 0, radius, span, "x");
        for (let s of [-1, 1]) {
          p.can("mill", s * (span + chord) * 0.25, 0, 0, radius, (chord - span) * 0.5, "x");
          flange(p.at(s * span * 0.5, 0, 0, 0, 0, HALF), radius);
          p.can("brass", 0, s * radius * 0.93, 0, radius * 0.065, span, "x");
        }
      } else p.can("mill", 0, 0, 0, radius, chord, "x");
    },
    half,
  );
  if (solo) base.torus("copper", 0, 0.269 * scale, 0, R - 0.39, 0.101 * scale);
  base.around(solo ? 24 : 36, R, (a, i) => {
    if (!solo && ((i > 5 && i < 14) || (i > 22 && i < 31))) return;
    if (!solo && [5, 14, 22, 31].includes(i)) {
      a.can("mill", 0, -0.6, 0, radius, 2.44);
      collar(a.at(0, 0.032, 0), 0.188);
      flange(a.at(0, 0.411, 0), 0.139);
    }
    let m = a.at(0, 1.064 * scale, 0, 0, 0, 0, scale);
    flange(m.rotate(0, 0, HALF), 0.238, i % 2 ? "brass" : "mill");
    a.box("shale", 0, 0.495 * scale, 0, 0.18 * scale, scale, 0.328 * scale, 0.029);
    if (solo) {
      a.box("mill", 0, 0.116, 0, 0.426, 0.232, 0.634, 0.036);
      rivets(a.at(0, 0.24, 0, 0, -HALF), 0.309, 0.436, 0, 0.035, "brass");
    }
  });
  f.scene.rig.pistons = [];
  const stations = solo ? [0, 0.896, -0.896, 1.844, -1.844] : [0, 0.472, -0.472, PI];
  stations.forEach((theta, i) => ram(base.rotate(theta).at(0, 0, R, 0, 0, 0, scale), i, solo));
  if (solo) {
    base.torus("mill", 0, 0.389, 0, R + 1.191, 0.101);
    base.around(
      12,
      R + 1.19,
      (g, i) => {
        flange(g.at(0, 0.389, 0, 0, 0, HALF), 0.115);
        g.pipe("copper", 0.05, [
          [0, 0.374, 0],
          [0, 0.374, 0.479],
          [0, 0.013, 0.479],
        ]);
        if (i % 2) lamp(g, 0, 0.399, 0.17, 0.774);
      },
      0.202,
    );
    for (let i of [-1, 0, 1]) {
      let tank = base.rotate(i * 0.344).at(0, 0, -5.27);
      tank.box("dark", 0, 0.624, 0, 1.717, 1.139, 2.112, 0.071);
      pressureVessel(tank.at(0, 1.098, 0));
      rail(tank.at(0, 1.223, 1.056), 1.612, 0.494);
      dial(tank, 0, 1.121, 1.101, 0.167);
    }
    for (let s of [-1, 1]) {
      let branch = base.rotate(s * 2.291).at(0, 0, R);
      header(branch, -0.978, 0.966, 3.32, 0.21, 0.291, 3.241);
      for (let x of [-0.978, 0.966]) {
        for (let y of [0.406, 1.707, 2.576]) flange(branch.at(x, y, 0.21), 0.293);
        branch.can("shale", x, 0.518, 0.209, 0.367, 0.693, "y", 0.022);
      }
      branch.pipe("copper", 0.085, [
        [0, 0.121, -0.476],
        [0, 2.651, -0.476],
        [s * 1.291, 2.651, -0.476],
        [s * 1.291, 1.091, 0.188],
      ]);
      for (let x of [-0.439, 0.398]) collar(branch.at(x, 3.32, 0.21, 0, 0, HALF), 0.292, "mill");
      const bypass = base.rotate(s * 1.332).at(0, 0, R);
      bypass.can("mill", 0, 1.168, 0, 0.376, 0.609, "x", 0.054);
      for (let x of [-0.289, 0.289]) flange(bypass.at(x, 1.168, 0, 0, 0, HALF), 0.319);
      bypass.pipe(
        "mill",
        0.18,
        [
          [0, 1.177, 0],
          [0, 1.177, 0.947],
          [0, 0.178, 0.947],
        ],
        0.361,
      );
      bypass.can("shale", 0, 1.602, 0, 0.147, 0.479);
      valve(bypass, 0, 1.959, 0, 0.282);
      dial(bypass, 0, 1.214, 0.542, 0.17);
      flange(bypass.at(0, 0.514, 0.949), 0.183);
      bypass.box("mill", 0, 0.187, 0.95, 0.512, 0.372, 0.438, 0.065);
      bypass.pipe("copper", 0.063, [
        [0, 0.48, 0.939],
        [s * 0.433, 0.48, 0.939],
        [s * 0.433, 0.97, 0.939],
        [s * 0.433, 0.97, 0.094],
      ]);
    }
    let cluster = base.rotate(PI).at(0, 0, R - 1.201, PI);
    cluster.box("mill", 0, 0.892, 0, 2.238, 0.588, 0.617, 0.079);
    for (let i = -1; i <= 1; i++) {
      let a = cluster.at(i * 0.765, 0, 0);
      a.can("brass", 0, 1.441, 0, 0.076, 0.583);
      dial(a, 0, 1.821, 0.052, 0.182);
      a.pipe("copper", 0.065, [
        [0, 0.863, 0],
        [0, 0.863, -0.65],
        [0, 1.173, -0.873],
      ]);
    }
    lamp(cluster, 0, 0.996, 0.251, 0.885);
  } else {
    for (let s of [-1, 1]) {
      let a = base.at(s * 1.52, 0, 0);
      a.pipe("mill", 0.179, [
        [0, 0.536, 3.76],
        [0, 0.536, 7.328],
      ]);
      for (let z of [4.514, 5.246, 6.768]) flange(a.at(0, 0.536, z, 0, HALF), 0.183);
      a.can("brass", 0, 0.632, 5.923, 0.157, 0.305);
      valve(a, 0, 0.961, 5.923, 0.171);
    }
    for (let x of [-1, 1]) {
      base.pipe("copper", 0.078, [
        [x * 1.798, 0.206, 3.822],
        [x * 1.798, 0.206, 6.737],
        [x * 1.872, 0.206, 7.167],
        [x * 1.872, 0.56, 7.167],
      ]);
      base.box("mill", x * 1.527, 0.159, 5.244, 0.39, 0.309, 0.263, 0.034);
      lamp(base, x * 1.289, 0.012, 4.531, 0.881);
    }
  }
}
