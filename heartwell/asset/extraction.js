import { HALF, PI, TAU } from "./forge.js";
import { bolt, rivets, lamp, flange, motor, deck, ladder, rail, balustrade, vent, collar } from "./fittings.js";
import { mark } from "./marks.js";

// Bearing steps are fixed to the derrick. Only the internal helix, crown and spindle turn.
function lift(f) {
  const g = f.at(0, 0, 2.62);
  g.can("dark", 0, 0.51, 0, 1.32, 0.66, "y", 0.079);
  g.can("mill", 0, 0.93, 0, 1.1, 0.27, "y", 0.052);
  g.can("brass", 0, 1.09, 0, 1.035, 0.079);
  g.can("mill", 0, 7.12, 0, 1.12, 0.41, "y", 0.047);
  g.can("dark", 0, 7.38, 0, 1.26, 0.21);
  const rotor = g.at(0, 1.1, 0).branch("Lift / auger");
  f.scene.rig.auger = rotor.body;
  rotor.can(f.scene.materials.drill, 0, 2.96, 0, 0.855, 5.94);
  for (let a of [0, PI]) {
    const side = rotor.rotate(a);
    let path = [];
    for (let j = 0; j <= 36; j++) {
      let t = j / 36,
        phi = t * TAU;
      path.push([Math.sin(phi) * 0.864, 5.93 * t, Math.cos(phi) * 0.864]);
    }
    side.pipe("nickel", 0.045, path, 0.05);
    side.can("trim", 0, 2.97, 0.857, 0.049, 5.95);
  }
  for (let i = 0; i <= 5; i++) {
    const y = 1.17 + i * 1.14,
      b = g.at(0, y, 0);
    b.ring("mill", 0, 0, 0, 0.956, 0.205, 0.153, "y", 0.022);
    b.ring("brass", 0, 0.079, 0, 0.972, 0.152, 0.038);
    b.around(f.lod === 2 ? 24 : 12, 1.063, (c) => bolt(c, 0, 0, 0, 0.032, "z", "trim"), 0.139);
  }
  g.around(
    8,
    0.972,
    (a) => {
      a.can("shale", 0, 4.02, 0, 0.034, 5.87);
      if (f.lod) for (let y of [1.35, 2.46, 3.61, 4.74, 5.91, 6.71]) a.can("brass", 0, y, 0, 0.068, 0.087);
    },
    PI / 8,
  );
  g.around(12, 1.124, (a) => bolt(a, 0, 0.903, 0, 0.052, "y", "brass"));
  for (let s of [-1, 1]) {
    let h = f.at(s * 1.51, 0, 2.46);
    h.can("dark", 0, 4.08, 0, 0.245, 6.53, "y", 0.035);
    h.can("shale", 0, 5.71, 0, 0.31, 3.17, "y", 0.04);
    h.can("brass", 0, 4.06, 0, 0.353, 0.23);
    h.box("gold", 0, 3.48, 0.298, 0.226, 1.67, 0.094, 0.027);
    h.can("mill", 0, 4.22, 0.28, 0.191, 0.154, "z", 0.024);
    bolt(h, 0, 4.22, 0.397, 0.099);
    h.pipe(
      "mill",
      0.252,
      [
        [0, 2.68, 0],
        [0, 2.68, 1.28],
        [0, 0.62, 1.28],
      ],
      0.58,
    );
    for (let y of [0.89, 1.83]) flange(h.at(0, y, 1.28), 0.252);
    flange(h.at(0, 2.68, 0.52, 0, HALF), 0.252);
    h.can("dark", 0, 0.71, 1.28, 0.421, 0.34, "y", 0.044, 8);
    h.can("mill", 0, 0.33, 1.28, 0.557, 0.66, "y", 0.056, 8);
    h.can("brass", 0, 0.607, 1.28, 0.522, 0.063, "y", 0, 8);
    lamp(h, -s * 0.224, 0.71, 0.91, 0.76);
  }
  rail(f.at(0, 0.632, 4.04), 1.95, 0.39);
  ladder(f.at(0.61, 0.031, 4.29), 0.67, 0.345);
}
function escutcheon(f) {
  let p = f.at(0, 7.38, 3.04);
  const panel = [
    [-1.57, 0],
    [1.57, 0],
    [1.57, 1.42],
    [0.786, 2.839],
    [-0.786, 2.839],
    [-1.57, 1.42],
  ];
  p.plate("shale", 0, 0, 0, panel, 0.88, 0.066);
  p.plate(
    "dark",
    0,
    0.072,
    0.455,
    panel.map(([x, y]) => [x * 0.963, y * 0.946]),
    0.18,
    0.023,
  );
  mark(p, "core", 0, 1.39, 0.551, 2.655, 2.41);
  for (let s of [-1, 1]) {
    for (let [x, y] of [
      [1.39, 0.2],
      [1.39, 1.35],
      [0.65, 2.628],
    ])
      bolt(p, s * x, y, 0.566, 0.051, "z", "brass");
    let side = p.at(0, 0, -0.27);
    const segments = [
      [[1.68, -0.74], [2.26, 0.28], 0.41],
      [[2.26, 0.28], [1.89, 1.19], 0.5],
      [[1.75, 1.25], [0.889, 2.95], 0.38],
      [[0.88, 2.95], [0.653, 4.45], 0.39],
    ];
    for (let [j, [[x, y], [u, v], w]] of segments.entries()) {
      let [b, l] = side.between([s * x, y, 0], [s * u, v, 0]);
      b.box("shale", 0, 0, -0.341, w + 0.1, l + 0.155, 1.63, 0.045);
      b.box(j === 3 ? "mill" : "gold", 0, 0, 0.426, w, l + 0.046, 0.289, 0.042);
      rivets(b.at(0, 0, 0.571), w * 0.59, l - 0.184, 0, 0.041, "mill");
    }
    side.can("mill", s * 1.68, -0.74, 0.521, 0.179, 0.22, "z", 0.024);
    bolt(side, s * 1.68, -0.74, 0.671, 0.114);
  }
  p.plate(
    "gold",
    0,
    2.89,
    0.046,
    [
      [-1.003, 0],
      [1.003, 0],
      [0.676, 0.78],
      [-0.676, 0.78],
    ],
    0.742,
    0.037,
  );
  p.box("dark", 0, 4.235, -0.071, 1.31, 1.179, 0.797, 0.061);
  p.box("gold", 0, 4.425, 0.352, 0.834, 0.764, 0.135, 0.031);
  rivets(p.at(0, 4.425, 0.432), 0.668, 0.574, 0, 0.052, "mill");
  mark(p, "gilt", 0, 4.425, 0.431, 0.49, 0.49);
  p.beam("nickel", [0, 3.46, 0.52], [0.16, 3.049, 0.531], 0.068, 0.085);
  bolt(p, 0.16, 3.06, 0.526, 0.092, "z", "mill");
}
function crown(f) {
  const g = f.at(0, 9.94, 0);
  g.lathe("shale", 0, 0, 0, [
    [0, 0],
    [2.67, 0],
    [2.43, 1.24],
    [2.09, 1.47],
    [2.08, 2.08],
    [0, 2.08],
  ]);
  for (let [y, r] of [
    [0.11, 2.62],
    [1.33, 2.31],
    [2.01, 2.1],
  ])
    g.ring("mill", 0, y, 0, r, 0.198, 0.174, "y", 0.025);
  g.around(
    10,
    2.15,
    (a) => {
      a.can("mill", 0, 1.09, 0, 0.19, 1.95);
      flange(a.at(0, 1.62, 0), 0.19);
      if (f.lod) a.box("brass", 0, 0.674, 0.302, 0.076, 1.18, 0.078);
    },
    PI / 10,
  );
  deck(g, 3.23, 0.307);
  const upper = g.at(0, 2.063, 0);
  deck(upper, 2.093, 0.284);
  upper.can("dark", 0, 1.119, 0, 1.051, 2.43);
  const chuck = upper.at(0, 2.369, 0).branch("Lift / crown");
  f.scene.rig.chuck = chuck.body;
  chuck.can("mill", 0, 0.056, 0, 1.119, 0.264, "y", 0.032);
  chuck.dome("mill", 0, 0.161, 0, 1.048, 0.621);
  chuck.can("brass", 0, 0.728, 0, 0.528, 0.19);
  chuck.can("shale", 0, 1.081, 0, 0.317, 0.659, "y", 0.024);
  chuck.around(10, 1.1, (a) => a.box("brass", 0, 0.08, 0, 0.135, 0.258, 0.177, 0.024));
  upper.around(10, 1.015, (a, i) => {
    a.can(i % 2 ? "mill" : "shale", 0, 1.17, 0, 0.241, 2.33, "y", 0.046);
    for (let y of [0.28, 1.361, 2.119]) a.can("brass", 0, y, 0, 0.25, 0.061);
    if (i % 2 === 0) {
      a.can("gold", 0, 1.15, 0.296, 0.113, 2.44);
      for (let y of [0.24, 2.142]) collar(a.at(0, y, 0.296), 0.123, "mill");
    }
  });
  for (let [y, r] of [
    [0.23, 1.22],
    [1.26, 1.24],
    [2.224, 1.238],
  ])
    upper.ring(y === 2.224 ? "mill" : "brass", 0, y, 0, r, 0.168, y === 2.224 ? 0.239 : 0.055, "y", 0.019);
  upper.around(
    4,
    1.894,
    (a, i) => {
      let h = i % 2 ? 2.04 : 1.37;
      a.can("mill", 0, h / 2, 0, 0.064, h);
      lamp(a, 0, h, 0, 0.76);
      a.can("shale", 0, 0.569, -0.239, 0.104, 1.138);
    },
    PI / 4,
  );
  upper.around(
    4,
    1.096,
    (a) => {
      a.can("brass", 0, 2.87, 0, 0.038, 1.36);
      a.can("dark", 0, 2.35, 0, 0.096, 0.359);
    },
    0.38,
  );
}
function buttresses(f, solo) {
  const r = solo ? 5.81 : 2.31;
  if (!solo) {
    f.box("shale", 0, 0.287, 2.478, 3.986, 0.571, 3.34, 0.124);
    f.box("mill", 0, 0.538, 2.478, 4.055, 0.19, 3.399, 0.052);
    f.box("brass", 0, 0.444, 4.148, 3.87, 0.058, 0.089);
    vent(f, -0.641, 0.224, 4.102, 0.889, 0.35);
    vent(f, 0.641, 0.224, 4.102, 0.889, 0.35);
  }
  const foot = f.at(0, 0.64, 0);
  deck(foot, r, 0.637, false);
  for (let s of [-1, 1]) {
    let a = f.at(s * 1.946, 0, 0);
    a.can("shale", 0, 4.79, 0.32, 0.527, 8.37, "y", 0.034);
    a.can("mill", 0, 5.021, 0.32, 0.562, 2.254);
    a.pipe(
      "mill",
      0.227,
      [
        [0, 4, 0.53],
        [s * 0.91, 4, 0.53],
        [s * 0.91, 10.9, 0.53],
        [0, 10.9, 0.53],
      ],
      0.446,
    );
    for (let y of [4.69, 6.19, 9.46, 10.286]) flange(a.at(s * 0.91, y, 0.53), 0.227);
  }
  let n = solo ? 10 : 6;
  f.around(n, r - 0.42, (g, i) => {
    // The centre front bay stays clear for the two delivery elbows.
    if (i === 0 || !solo) return;
    g.box("shale", 0, 0.438, 0, 1.139, 0.846, 1.471, 0.121);
    g.box("mill", 0, 0.153, 0, 1.227, 0.264, 1.617, 0.048);
    g.box("dark", 0, 0.877, -0.089, 1.052, 0.23, 1.151, 0.04);
    let top = solo ? 2.93 : 2.39;
    let [a, h] = g.between([0, 0.881, 0.09], [0, top, -1.327]);
    a.box("shale", 0, 0, 0, 0.949, h, 0.71, 0.097);
    a.box("gold", 0, 0, 0.319, 0.542, h + 0.043, 0.198, 0.046);
    rivets(a, 0.405, h - 0.233, 0.423, 0.046, "mill");
    vent(g, 0, 0.482, 0.729, 0.671, 0.406);
  });
  if (!solo) return;
  for (let y of [3.09, 5.14, 6.44]) {
    let R = y === 3.09 ? 5.594 : y === 5.14 ? 4.627 : 3.832;
    let gap = Math.asin(2.05 / R);
    let g = f.at(0, y, 0, gap);
    g.ring("dark", 0, -0.177, 0, (R + 2.24) / 2, R - 2.24, 0.339, "y", 0.032, TAU - 2 * gap);
    g.ring("mill", 0, -0.157, 0, R, 0.099, 0.241, "y", 0.028, TAU - 2 * gap);
    balustrade(g, R - 0.053, 0.475, Math.ceil(R * 5), TAU - 2 * gap);
  }
  f.around(12, 3.294, (a, i) => {
    if (i === 0 || i === 1 || i === 11) return;
    a.can("dark", 0, 3.521, 0, 0.321, 5.794);
    a.can("mill", 0, 2.121, 0.249, 0.184, 3.44);
    for (let y of [0.93, 2.58, 3.46, 4.794, 5.711]) flange(a.at(0, y, 0), 0.321);
    motor(a, 0, 1.33, 0.902, 0.857, 1.326, 0.89);
    a.pipe(
      "mill",
      0.261,
      [
        [0, 6.34, 0],
        [0, 7.88, 0],
        [0, 7.88, -1.252],
      ],
      0.504,
    );
    if (i % 2 === 0) lamp(a, 0, 3.14, 1.83, 0.833);
  });
  for (let s of [-1, 1]) {
    let a = f.at(s * 2.476, 0, 0);
    a.pipe(
      "mill",
      0.384,
      [
        [s * 2.07, 3.05, 1.485],
        [s * 2.07, 6.887, 1.485],
        [0, 6.887, 1.485],
      ],
      0.884,
    );
    for (let y of [3.279, 4.722, 5.781]) flange(a.at(s * 2.07, y, 1.485), 0.384);
    motor(a, s * 0.697, 3.619, 2.702, 0.952, 1.063, 0.912);
    ladder(f.rotate(s * 0.485).at(0, 0.633, 5.617), 2.58);
  }
}
export function extraction(f, solo) {
  buttresses(f, solo);
  f.can("dark", 0, 5.313, 0, 2.126, 9.413);
  f.around(16, 2.152, (a, i) => {
    if (i === 0 || i === 1 || i === 15) return;
    a.can(i % 2 ? "mill" : "shale", 0, 5.26, 0, 0.279, 9.47);
    a.can(i % 3 ? "copper" : "brass", 0, 5.26, 0.274, 0.049, 9.47);
    for (let h of [1.52, 4.352, 6.73, 9.181]) a.can("mill", 0, h, 0, 0.312, 0.137);
    if (i % 2 === 0) lamp(a, 0, 8.614, 0.327, 0.81);
  });
  for (let h of [2.81, 5.18, 6.38, 8.123])
    f.rotate(PI * 0.218).ring("mill", 0, h, 0, 2.492, 0.478, 0.227, "y", 0.024, TAU - PI * 0.436);
  lift(f);
  crown(f);
  escutcheon(f);
  lamp(f, 0, 7.01, 3.455, 0.711, "drill");
  for (let level of [2, 3]) {
    let a = f.at(0, level === 2 ? 6.69 : 8.58, 0).branch("Booster race " + level);
    f.scene.upgrade(a, "ext", level);
    a.rotate(0.638).ring("gold", 0, 0, 0, 2.574, 0.326, 0.329, "y", 0.031, TAU - 1.276);
    a.around(12, 2.614, (b, i) => {
      if (i < 2 || i > 10) return;
      b.box("shale", 0, 0, 0, 0.465, 0.836, 0.44, 0.075);
      b.can(f.scene.materials.drill, 0, 0, 0.229, 0.1, 0.556);
      for (let y of [-0.292, 0.292]) b.can("brass", 0, y, 0.229, 0.135, 0.111);
    });
  }
}
