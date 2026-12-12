import { HALF, PI } from "./forge.js";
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
  header,
  sill,
} from "./fittings.js";
import { mark, grate } from "./marks.js";
import { plume } from "./effects.js";

// Ribbed pressure shell with hemispherical head, seam bands, anchor ring and inspection bolts.
function vessel(g, r, h, cap, mat = "mill") {
  g.can(mat, 0, h / 2, 0, r, h, "y", 0.035);
  g.dome(mat, 0, h, 0, r, cap);
  for (let [y, m] of [
    [0.087, "brass"],
    [h * 0.36, "shale"],
    [h * 0.667, "shale"],
    [h - 0.104, "brass"],
    [h + 0.036, "brass"],
  ]) {
    g.ring(m, 0, y, 0, r + 0.018, 0.084, 0.086, "y", 0.014);
    if (g.lod) g.around(16, r + 0.063, (b) => bolt(b, 0, y, 0, 0.023, "z", m === "brass" ? "mill" : "brass"));
  }
  if (g.lod)
    g.around(
      8,
      r,
      (a) => {
        a.box("shale", 0, h / 2, 0, 0.077, h, 0.044);
        let arch = [];
        for (let i = 0; i <= 7; i++) {
          let angle = (i * HALF) / 7;
          arch.push([0, h + Math.sin(angle) * cap, r * (Math.cos(angle) - 1)]);
        }
        a.pipe("brass", 0.016, arch, 0.028);
        if (g.lod === 2) {
          for (let i = 1; i <= 4; i++) {
            const theta = (HALF * i) / 5;
            bolt(
              a.at(0, h + Math.sin(theta) * cap, r * (Math.cos(theta) - 1), 0, -theta),
              0,
              0,
              0.014,
              0.019,
              "z",
              "nickel",
            );
          }
          for (let t of [0.123, 0.227, 0.481, 0.591, 0.72, 0.916])
            bolt(a, 0, h * t, 0.021, 0.019, "z", "brass");
        }
        if (g.lod === 2) for (let y of [0.38 * h, 0.81 * h]) bolt(a, 0, y, 0.022, 0.026, "z", "brass");
      },
      0.231,
    );
  g.can("dark", 0, h + cap - 0.047, 0, r * 0.33, 0.165, "y", 0.031);
  flange(g.at(0, h + cap + 0.062, 0), r * 0.304);
}
function platform(f, w, d, y, solo) {
  sill(f, w, 0.296, d);
  f.box("dark", 0, y - 0.124, 0, w, 0.239, d, 0.066);
  for (let j = -2; j <= 2; j++)
    for (let s of [-1, 1]) {
      let x = (j * (w - 0.284)) / 5,
        z = s * (d / 2 - 0.399);
      grate(f, x, y, z, (w - 0.322) / 5 - 0.053, 0.492);
      grate(f, x, 0.297, z, (w - 0.322) / 5 - 0.053, 0.478);
    }
  for (let s of [-1, 1]) {
    f.box("mill", 0, y - 0.111, (s * d) / 2, w + 0.029, 0.173, 0.085, 0.021);
    f.box("brass", 0, y - 0.026, (s * d) / 2, w + 0.033, 0.032, 0.087);
    for (let i = -3; i <= 3; i++) {
      let a = f.at((i * (w - 0.4)) / 6, 0.286, s * (d / 2 - 0.256));
      a.box("shale", 0, (y - 0.476) * 0.5, 0, 0.211, y - 0.444, 0.218, 0.039);
      a.box("mill", 0, 0.127, 0, 0.301, 0.267, 0.3, 0.031);
      a.box("mill", 0, y - 0.581, 0, 0.311, 0.29, 0.306, 0.039);
      for (let side of [-1, 1]) bolt(a, 0, 0.144, side * 0.158, 0.038, "z", "brass");
      if (i < 3 && solo) {
        a.beam("mill", [0, 0.164, 0], [(w - 0.4) / 6, y - 0.653, 0], 0.113, 0.108, 0.012);
        if (i === -3 || i === 2)
          a.beam("shale", [0, y - 0.653, 0.058], [(w - 0.4) / 6, 0.164, 0.058], 0.129, 0.107, 0.017);
      }
      if (f.lod === 2) {
        a.box("gold", 0, 0.183, 0.013, 0.261, 0.248, 0.304, 0.029);
        a.box("brass", 0, y - 0.433, 0.08, 0.259, 0.093, 0.207, 0.022);
      }
    }
    rail(f.at(s * (w / 2 - 0.048), y, 0, HALF), d - 0.131, 0.513);
    for (let i = -6; i <= 6; i++) bolt(f, (i * w) / 13, y - 0.113, s * (0.5 * d + 0.05), 0.026);
  }
}
function firebox(g) {
  let p = g.at(0, 1.026, 1.243);
  p.box("dark", 0, 0, 0, 1.692, 1.298, 0.381, 0.097);
  p.box("mill", 0, 0, 0.204, 1.639, 1.213, 0.133, 0.058);
  p.box("black", 0, 0, 0.269, 1.44, 1.046, 0.079, 0.047);
  p.box(g.scene.materials.steam, 0, 0.027, 0.312, 1.292, 0.907, 0.053, 0.027);
  for (let j = -4; j <= 4; j++) {
    p.box("dark", j * 0.141, 0, 0.354, 0.021, 0.968, 0.026);
    if (Math.abs(j) < 4) p.box("shale", j * 0.107, -0.776, 0.281, 0.051, 0.201, 0.057);
  }
  for (let y of [-0.347, -0.158, 0.116, 0.349]) p.box("dark", 0, y, 0.351, 1.337, 0.029, 0.038);
  p.box("brass", 0, -0.476, 0.337, 1.485, 0.042, 0.083);
  rivets(p, 1.51, 1.047, 0.277, 0.041, "brass");
  p.box("mill", 0, 0.756, 0.124, 1.03, 0.149, 0.169, 0.026);
  p.can("copper", 0, 0.77, 0.27, 0.044, 1.17, "x");
  for (let s of [-1, 1]) {
    p.box("brass", s * 0.787, 0, 0.276, 0.119, 0.118, 0.053, 0.012);
    p.pipe("copper", 0.058, [
      [s * 0.89, -0.974, -0.056],
      [s * 0.89, 0.946, -0.056],
      [s * 0.392, 0.946, -0.056],
      [s * 0.392, 1.481, -0.184],
    ]);
    for (let y of [-0.724, 0.551, 0.864]) collar(p.at(s * 0.89, y, -0.056), 0.066);
  }
  dial(p, 0, 1.518, 0.046, 0.173);
  p.can("brass", 0, 1.339, -0.042, 0.042, 0.233);
  p.can("copper", 0, 1.196, -0.094, 0.048, 1.858, "x");
  p.box("shale", 0, -0.764, 0.227, 0.996, 0.352, 0.108, 0.036);
  p.box("black", 0, -0.77, 0.283, 0.892, 0.227, 0.029);
  for (let j = -5; j <= 5; j++) p.box("brass", j * 0.077, -0.772, 0.306, 0.024, 0.209, 0.022);
  if (g.lod === 2) {
    for (let s of [-1, 1]) {
      for (let i = -4; i <= 4; i++) {
        bolt(p, i * 0.149, s * 0.547, 0.279, 0.022, "z", "nickel");
        bolt(p, s * 0.755, i * 0.119, 0.279, 0.022, "z", "nickel");
      }
      p.can("mill", s * 0.757, 0, 0.317, 0.036, 0.89);
      for (let y of [-0.383, 0.388]) {
        p.can("brass", s * 0.757, y, 0.312, 0.055, 0.152);
        p.box("mill", s * 0.68, y, 0.321, 0.172, 0.071, 0.087, 0.011);
      }
      p.pipe("copper", 0.034, [
        [s * 0.868, 0.601, -0.013],
        [s * 0.972, 0.601, -0.013],
        [s * 0.972, -0.821, -0.013],
        [s * 0.972, -0.821, -0.462],
      ]);
    }
  }
}
function stack(g) {
  let a = g.at(0, 3.468, 0);
  a.can("shale", 0, 0.948, 0, 0.321, 2.064, "y", 0.038);
  a.can("mill", 0, 1.019, 0, 0.335, 1.067);
  a.can("black", 0, 1.993, 0, 0.298, 0.046);
  a.ring("mill", 0, 2.018, 0, 0.317, 0.061, 0.141, "y", 0.012);
  for (let y of [0.126, 0.38, 1.01, 1.736, 1.951]) {
    let b = a.at(0, y, 0);
    b.ring("brass", 0, 0, 0, 0.347, 0.074, 0.084, "y", 0.017);
    if (g.lod) b.around(10, 0.381, (c) => bolt(c, 0, 0, 0, 0.03, "z", "mill"));
  }
  if (a.lod) {
    a.pipe(
      "copper",
      0.043,
      [
        [0, 0.537, 0.193],
        [0, 0.537, 0.56],
        [0, -0.123, 0.56],
        [0, -0.123, 0.91],
        [0, -0.652, 0.91],
      ],
      0.086,
    );
    for (let h of [0.034, 0.391]) collar(a.at(0, h, 0.56), 0.05);
    dial(a, 0, -0.054, 0.653, 0.092);
    a.pipe("mill", 0.06, [
      [-0.25, 1.64, 0],
      [-0.451, 1.64, 0],
      [-0.451, 0.367, 0],
      [-0.25, 0.367, 0],
    ]);
  }
  plume(a, "steam", 0, 2.096, 0, 1.031);
}
function condenser(f, id) {
  let a = f.at(0, 0.13, 0);
  a.can("dark", 0, 0.674, 0, 0.241, 1.425, "y", 0.046);
  a.dome("mill", 0, 1.337, 0, 0.241, 0.238);
  a.can(f.scene.materials[id], 0, 0.683, 0.188, 0.123, 0.919);
  for (let y of [0.161, 1.159, 1.339]) flange(a.at(0, y, 0), 0.251);
  a.around(5, 0.261, (g) => g.can("brass", 0, 0.688, 0, 0.018, 1.016), 0.5);
}
export function boilers(f, solo) {
  const deckY = 1.944;
  platform(f, 8.08, 3.896, deckY, solo);
  let cat = f.at(0, deckY, 0);
  rail(cat.at(0, 0, -1.869, PI), 7.904);
  rail(cat.at(0, 0, 1.898), 4.065, 0.461);
  for (let s of [-1, 1]) {
    let g = cat.at(s * 1.475, 0, -0.162);
    vessel(g, 1.27, 2.444, 1.004);
    stack(g);
    firebox(g);
    g.pipe("copper", 0.084, [
      [0, 3.486, 0],
      [s * 0.831, 3.486, 0],
      [s * 0.831, 2.608, 0.13],
    ]);
    g.pipe("mill", 0.124, [
      [s * 0.406, 2.236, -0.911],
      [s * 0.406, 2.236, -1.373],
      [s * 0.406, -0.827, -1.373],
      [0, -0.827, -1.373],
    ]);
    for (let y of [-0.363, 0.593, 1.841]) flange(g.at(s * 0.406, y, -1.373), 0.124);
    lamp(g, s * 0.834, 2.041, 1.039, 0.81);
    lamp(g, -s * 0.757, 0.749, 1.185, 0.684);
    if (f.lod) {
      // Condensate return from each steam chest to the stoker deck.
      let x = s * 1.097;
      g.pipe(
        "mill",
        0.092,
        [
          [x, 0.019, 0.889],
          [x, 1.906, 0.889],
          [x, 1.906, 0.396],
        ],
        0.172,
      );
      for (let y of [0.205, 1.075, 1.719]) flange(g.at(x, y, 0.889), 0.093);
      g.pipe(
        "copper",
        0.051,
        [
          [0, 2.209, 1.161],
          [0, 2.209, 1.363],
          [x, 2.209, 1.363],
          [x, 1.586, 1.363],
          [x, 1.586, 0.824],
        ],
        0.089,
      );
      valve(g.at(x, 1.305, 1.106, 0, HALF), 0, 0, 0, 0.142, "brass");
      g.can("shale", x, 1.305, 1.007, 0.091, 0.224, "z");
      lamp(g, s * 0.416, 3.104, 0.634, 0.783);
      g.pipe("mill", 0.09, [
        [s * 0.362, 3.033, 0.441],
        [s * 0.362, 3.578, 0.441],
        [s * 0.362, 3.578, -0.057],
      ]);
      for (let j = 0; j < 2; j++) {
        let x = s * (0.751 + 0.209 * j);
        f.can("mill", x, 1.04, 0.832, 0.193, 1.532, "y", 0.018);
        collar(f.at(x, 1.418, 0.832), 0.195);
      }
    }
    let ctl = cat.at(s * 3.34, 0, 0.902);
    ctl.box("dark", 0, 0.702, 0, 0.773, 1.403, 0.62, 0.066);
    ctl.box("mill", 0, 0.721, 0.303, 0.712, 1.19, 0.119, 0.047);
    for (let j of [-1, 0, 1]) {
      dial(ctl, j * 0.219, 1.057, 0.375, 0.081);
      ctl.can("brass", j * 0.201, 0.504, 0.388, 0.046, 0.519);
      ctl.can("nickel", j * 0.201, 0.56, 0.413, 0.047, 0.276);
    }
    lamp(ctl, 0, 1.411, 0, 0.92);
    let x = s * 2.603;
    if (solo) stair(f.at(x, 0.26, 1.971), deckY - 0.263, 1.312, 0.993);
    else ladder(f.at(x, 0.299, 2.021), deckY - 0.233);
    rail(cat.at(s * 3.577, 0, 1.891), 0.771, 0.463);
    lamp(f, s * 1.821, 1.247, 1.829, 0.891);
    motor(f, s * 3.379, 0.97, -0.664, 1.101, 1.073, 1.155);
    let brace = cat.at(s * 3.314, 0, -0.673);
    for (let d of [-1, 1]) {
      brace.box("mill", d * 0.387, 1.453, 0, 0.143, 2.894, 0.21, 0.031);
      brace.beam("gold", [d * 0.365, 1.619, 0.13], [-d * 0.365, 2.763, 0.13], 0.102, 0.111);
    }
    brace.box("mill", 0, 2.913, 0, 1.218, 0.17, 1.393, 0.037);
    rail(brace.at(0, 3, 0.655), 1.136, 0.415);
    rail(brace.at(s * 0.535, 3, 0, HALF), 1.307, 0.415);
    brace.pipe(
      "mill",
      0.163,
      [
        [s * 0.166, 1.16, 0.217],
        [s * 0.166, 3.913, 0.217],
        [-s * 0.498, 3.913, 0.217],
        [-s * 0.498, 3.106, 0.217],
      ],
      0.261,
    );
    for (let y of [1.621, 2.673, 3.418]) flange(brace.at(s * 0.166, y, 0.217), 0.163);
    condenser(brace.at(0, 0, 0.731), "steam");
    lamp(brace, -s * 0.328, 3.017, 0.468, 0.852);
  }
  header(cat, -0.882, 0.882, 4.111, 0.223, 0.183, 1.012);
  valve(cat, 0, 4.475, 0.223, 0.219, "brass");
  cat.can("brass", 0, 4.273, 0.223, 0.086, 0.244);
  valve(cat.at(0, 0.953, 1.493, 0, HALF), 0, 0, 0, 0.191, "brass");
  cat.can("mill", 0, 0.953, 1.318, 0.131, 0.261, "z");
  header(f, -1.723, 1.723, 1.017, 1.808, 0.231, 0.75);
  for (let s of [-1, 1]) {
    let a = f.at(s * 0.582, 0.282, 1.83);
    a.box("gold", 0, 0.549, 0, 0.163, 1.087, 0.722, 0.052);
    a.box("mill", 0, 0.071, 0, 0.241, 0.158, 0.81, 0.019);
    rivets(a.at(0, 0.526, 0.372), 0.091, 0.813, 0, 0.026, "mill");
    a.can("brass", s * 0.389, 0.271, 0, 0.087, 0.676, "x");
    a.box("mill", s * 0.683, 0.166, 0, 0.206, 0.333, 0.221, 0.043);
    flange(a.at(s * 0.493, 0.271, 0, 0, 0, HALF), 0.09);
    a.pipe("mill", 0.108, [
      [s * 0.689, 0.242, 0],
      [s * 0.689, 0.242, -0.516],
      [s * 0.689, 1.623, -0.516],
    ]);
    for (let x of [0.204, 0.877]) collar(a.at(s * x, 0.733, 0, 0, 0, HALF), 0.233);
    a.can("mill", s * 1.938, 0.833, -0.756, 0.235, 1.481);
  }
  f.box("shale", 0, 1.04, 1.821, 1.104, 0.859, 0.611, 0.081);
  f.box("dark", 0, 1.04, 2.13, 0.971, 0.746, 0.091, 0.054);
  mark(f, "gilt", 0, 1.04, 2.179, 0.687, 0.687);
  rivets(f.at(0, 1.04, 2.193), 0.833, 0.598, 0, 0.037, "brass");
  for (let s of [-1, 1]) {
    let g = f.at(0, 0, 0, s * HALF);
    header(g, -1.346, 1.389, 1.199, 3.844, 0.131, 0.942);
    g.pipe("copper", 0.071, [
      [-1.118, 0.42, 3.92],
      [-1.118, 2.844, 3.92],
      [-1.118, 2.844, 3.078],
    ]);
  }
  header(f, -2.41, 2.41, 1.239, -1.684, 0.19, 0.942);
}

function filterWindow(f, r, height) {
  const b = f.at(0, height / 2, r);
  b.box("dark", 0, 0, 0, 0.492, height * 0.754, 0.211, 0.074);
  b.box("brass", 0, 0, 0.103, 0.462, height * 0.742, 0.164, 0.061);
  b.box("shale", 0, 0, 0.166, 0.363, height * 0.706, 0.128, 0.058);
  b.can(f.scene.materials.silo, 0, 0, 0.219, 0.133, height * 0.668);
  for (let y of [-0.339, 0.339]) {
    b.can("brass", 0, height * y, 0.206, 0.154, 0.091, "y", 0.019);
    for (let s of [-1, 1]) bolt(b, s * 0.189, height * y, 0.181, 0.019, "z", "mill");
  }
  if (f.lod)
    for (let i = 0; i < 11; i++)
      b.box("nickel", 0.159, (i - 5) * height * 0.055, 0.244, i % 5 ? 0.043 : 0.067, 0.012, 0.011);
}
function processLine(f, y, z, clear = false) {
  const r = clear ? 0.146 : 0.202;
  header(f, -2.03, 3.481, y, z, r, y - 0.269);
  for (let i = 0; i < 3; i++) {
    let g = f.at(-1.341 + i * 1.743, y, z);
    if (clear) {
      g.can("shale", 0, 0, 0, 0.192, 0.968, "x", 0.023);
      g.can(f.scene.materials.silo, 0, 0, 0.109, 0.108, 0.77, "x");
      for (let s of [-1, 1]) flange(g.at(0.414 * s, 0, 0, 0, 0, HALF), 0.187);
    } else {
      g.can("mill", 0, 0.173, 0, 0.102, 0.246);
      valve(g, 0, 0.486, 0, 0.163, "brass");
      dial(g, 0.25, 0.219, 0.161, 0.104);
    }
  }
}
export function purification(f, solo) {
  const y = 2.728;
  platform(f, 8.859, 3.517, y, solo);
  let cat = f.at(0, y, 0);
  for (let s of [-1, 1]) {
    rail(cat.at(0.222, 0, s * 1.725), 8.319, 0.591);
    f.box("dark", 0, 1.478, s * 0.836, 8.369, 2.416, 0.703, 0.081);
  }
  for (let i = 0; i < 4; i++) {
    let x = -2.096 + i * 1.809,
      g = cat.at(x, 0, 0);
    vessel(g, 0.82, 3.409, 0.616, "shale");
    filterWindow(g, 0.82, 3.409);
    filterWindow(g.rotate(PI), 0.82, 3.409);
    g.can("mill", 0, 4.357, 0, 0.164, 0.515);
    flange(g.at(0, 4.312, 0), 0.173);
    for (let s of [-1, 1]) {
      g.pipe("copper", 0.049, [
        [0, 4.325, 0],
        [s * 0.589, 4.325, 0],
        [s * 0.589, 3.781, 0],
      ]);
      g.pipe("mill", 0.066, [
        [s * 0.619, 0.844, 0.345],
        [s * 0.812, 0.844, 0.721],
        [s * 0.812, 2.814, 0.721],
        [s * 0.553, 2.814, 0.38],
      ]);
      if (g.lod) {
        for (let y of [1.011, 1.641, 2.537]) collar(g.at(s * 0.812, y, 0.721), 0.073);
        g.box("mill", s * 0.812, 1.59, 0.723, 0.177, 0.232, 0.182, 0.027);
        bolt(g, s * 0.812, 1.59, 0.824, 0.034, "z", "brass");
        g.can("brass", s * 0.388, 0.432, 0.688, 0.051, 0.859);
        g.can("mill", s * 0.388, 0.794, 0.698, 0.076, 0.117);
      }
    }
    g.box("mill", 0, 4.365, 0.092, 0.333, 0.32, 0.316, 0.048);
    g.box("brass", 0, 4.373, 0.272, 0.218, 0.204, 0.051, 0.017);
    bolt(g, 0, 4.37, 0.31, 0.057, "z", "shale");
    if (g.lod === 2) {
      for (let h of [0.481, 1.454, 2.436, 3.109]) {
        rivets(g.at(0, h, 1.011), 0.393, 0.163, 0, 0.023, "mill");
        g.box("brass", 0, h, 1.164, 0.237, 0.026, 0.021);
      }
    }
    for (let h of [1.262, 2.713]) lamp(g, -0.741, h, 0.765, 0.674);
    let p = f.at(x, 0, -1.247, PI);
    motor(p, 0, 1.418, 0, 1.307, 1.897, 0.561);
    p.can("mill", 0.752, 1.381, 0.174, 0.095, 2.274);
    lamp(p, 0.53, 2.008, 0.347, 0.641);
  }
  header(cat, -3.31, 3.89, 4.838, 0, 0.232, 1.887);
  let rack = cat.at(-3.706, 0, 0);
  rack.box("shale", 0, 1.869, 0, 0.729, 3.762, 1.683, 0.083);
  for (let h of [1.273, 3.347]) {
    rack.box("mill", 0, h, 0, 1.269, 0.166, 2.768, 0.031);
    rail(rack.at(0, h + 0.089, 1.321), 1.242, 0.428);
    rail(rack.at(-0.581, h + 0.089, 0, HALF), 2.598, 0.428);
    lamp(rack, -0.401, h + 0.104, 1.074, 0.786);
  }
  rack.pipe("mill", 0.205, [
    [0, -1.747, 0.827],
    [0, 3.377, 0.827],
    [0.753, 3.377, 0.827],
    [0.753, 3.377, 0],
  ]);
  for (let h of [0.13, 2.913]) flange(rack.at(0, h, 0.827), 0.209);
  rack.pipe("mill", 0.173, [
    [0, 2.614, 0],
    [0, 4.846, 0],
    [1.158, 4.846, 0],
  ]);
  ladder(rack.at(-0.033, 0.096, 1.485), 3.392);
  ladder(rack.at(-0.689, 3.445, -0.222, -HALF), 1.347, 0.389);
  const cage = rack.at(-0.688, 3.476, -0.222, -HALF);
  for (let h of [0, 0.49, 0.999, 1.382]) cage.at(0, h, 0).torus("gold", 0, 0, 0, 0.331, 0.022);
  cage.around(5, 0.331, (g) => g.can("gold", 0, 0.703, 0, 0.018, 1.392));
  for (let s of [-1, 1]) {
    rack.can("mill", s * 0.412, 1.691, -0.417, 0.171, 3.398);
    for (let y of [0.291, 1.799, 2.618]) flange(rack.at(s * 0.412, y, -0.417), 0.175);
  }
  let side = rack.at(-0.419, 0, 0, -HALF);
  for (let h of [0.666, 1.926, 2.759]) {
    vent(side, 0, h, 0, 0.88, 0.615);
    lamp(side, 0.582, h - 0.22, 0.076, 0.768);
  }
  let sign = f.at(-2.928, 1.478, 1.581);
  sign.box("shale", 0, 0, 0, 1.503, 2.379, 0.346, 0.094);
  sign.box("gold", 0, 0, 0.172, 1.354, 2.226, 0.139, 0.059);
  rivets(sign, 1.179, 2.067, 0.244, 0.035, "mill");
  mark(sign, "filters", 0, 0.093, 0.245, 1.119, 1.542);
  for (let i = -2; i <= 2; i++)
    sign.at(i * 0.229, -0.909, 0.251, 0, 0, -0.581).box("dark", 0, 0, 0, 0.105, 0.279, 0.016);
  processLine(f, 1.783, 1.548, true);
  processLine(f, 0.769, 1.654);
  for (let x of [-1.774, 0.372, 2.683]) {
    f.can("copper", x, 1.476, 1.219, 0.083, 2.333);
    lamp(f, x, 2.017, 1.339, 0.721, "silo");
  }
  for (let s of [-1, 1]) {
    let panel = f.at(s * 4.243, 0, 0, s * HALF);
    condenser(panel.at(0.452, 0.397, 0.115), "silo");
    condenser(panel.at(-0.231, 0.397, 0.115), "silo");
    header(panel, -0.794, 0.873, 2.286, 0.131, 0.096, 0.553);
    dial(panel, 0, 2.291, 0.282, 0.094);
    panel.box("gold", -1.053, 1.341, 0, 0.561, 2.051, 0.432, 0.061);
    vent(panel, -1.051, 1.148, 0.212, 0.489, 0.694);
    lamp(panel, -1.055, 2.368, 0.029, 0.816);
    ladder(panel.at(1.293, 0.319, 0.154), 2.461, 0.323);
  }
  for (let level of [2, 3]) {
    let b = cat.at(-0.59, 0, level === 2 ? -1.315 : 1.339).branch("Filter manifold " + level);
    f.scene.upgrade(b, "pur", level);
    header(b, -1.598, 3.636, 3.77, 0, 0.104, 3.745);
    for (let j = 0; j < 4; j++) {
      let a = b.at(-1.356 + j * 1.49, 0, 0);
      a.can("mill", 0, 3.262, 0, 0.149, 0.875);
      a.can(f.scene.materials.silo, 0, 3.198, 0, 0.153, 0.486);
      for (let h of [2.908, 3.466]) flange(a.at(0, h, 0), 0.155);
    }
  }
}
