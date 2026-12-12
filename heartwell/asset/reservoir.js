import * as T from "three";
import { TAU, HALF, PI } from "./forge.js";
import { bolt, rivets, lamp, flange, rail, balustrade, dial, valve, header } from "./fittings.js";
import { mark } from "./marks.js";

function wall(f, h, R, solo) {
  const r = R - 0.32;
  f.can("mortar", 0, 0.109, 0, R, 0.218, "y", 0.039);
  f.ring("mortar", 0, h / 2, 0, r, 0.468, h);
  if (f.lod) {
    const rows = solo ? 7 : 3,
      count = 64;
    for (let j = 0; j < rows; j++) {
      let height = (h - 0.749) / rows;
      f.around(
        count,
        R - 0.042,
        (a, i) => {
          let w = (TAU * (R - 0.055)) / count;
          a.box(
            "stone",
            0,
            0.372 + height * (j + 0.5),
            0,
            w - 0.011,
            height - 0.011,
            0.139,
            f.lod === 2 ? 0.029 : 0,
          );
        },
        (PI * (j % 2)) / count,
      );
    }
  }
  f.ring("shale", 0, h * 0.5, 0, R - 0.593, 0.143, h - 0.09);
  f.ring("mill", 0, h - 0.237, 0, r, 0.766, 0.438, "y", 0.046);
  f.ring("shale", 0, 0.286, 0, r, 0.884, 0.39, "y", 0.066);
  f.ring("brass", 0, h - 0.39, 0, R + 0.057, 0.057, 0.053);
  f.ring("mill", 0, 0.679, 0, R, 0.137, 0.143);
  f.ring("mill", 0, h - 0.641, 0, R, 0.142, 0.104);
  f.around(
    48,
    R + 0.093,
    (a, i) => {
      a.box("mill", 0, h - 0.236, 0, (TAU * R) / 48 - 0.019, 0.319, 0.115, 0.028);
      rivets(a.at(0, h - 0.24, 0.054), 1.172, 0.182, 0.006, 0.033, "brass");
      if (i % 2 === 0) {
        a.box("dark", 0, h / 2, 0, 0.486, h, 0.372, 0.034);
        a.box(i % 4 === 0 ? "gold" : "mill", 0, h / 2, 0.177, 0.353, h - 0.288, 0.16, 0.031);
        a.box("mill", 0, 0.364, 0.221, 0.544, 0.706, 0.52, 0.057);
        a.box("mill", 0, h - 0.414, 0.181, 0.465, 0.571, 0.296, 0.063);
        bolt(a, 0, h - 0.384, 0.369, 0.093);
        bolt(a, 0, 0.383, 0.487, 0.089);
        a.beam("shale", [0, 0.24, 0.609], [0, 1.03, 0.138], 0.258, 0.225, 0.029);
        a.box("stone", 0, 0.267, 0.333, 0.962, 0.529, 1.088, 0.061);
        if (i % 4 === 2)
          mark(a, "flag", 0, h - (solo ? 1.049 : 0.682), 0.366, solo ? 1.071 : 0.717, solo ? 2.147 : 1.279);
        if (i % 4 === 0) {
          a.box("shale", 0, h + 0.119, -0.37, 0.589, 0.238, 0.879, 0.063);
          lamp(a, 0, h + 0.23, -0.37, solo ? 1.515 : 1.145);
        }
      } else if (i % 4 === 1) {
        let p = a.at(0, 0.451, 0.081);
        p.box("dark", 0, 0, 0, 0.932, 0.424, 0.243, 0.044);
        p.box(f.scene.materials.lantern, 0, 0, 0.131, 0.678, 0.237, 0.044);
        for (let s of [-1, 1]) p.box("mill", s * 0.126, 0, 0.169, 0.048, 0.271, 0.041);
        p.box("brass", 0, 0, 0.169, 0.709, 0.021, 0.031);
      }
    },
    solo ? -0.262 : 0,
  );
  balustrade(f.at(0, h, 0), R - 0.328, 0.591, 84);
  if (solo) f.ring("dark", 0, 0.041, 0, R + 0.386, 1.536, 0.08);
}
function bridges(f, h, inner, outer, solo) {
  let span = outer - inner;
  f.around(
    solo ? 6 : 12,
    inner + span * 0.5,
    (g) => {
      let a = g.at(0, h, 0);
      a.box("dark", 0, -0.216, 0, 0.629, 0.427, span + 0.164, 0.021);
      a.box("mill", 0, -0.066, 0, 0.692, 0.139, span + 0.15, 0.021);
      if (f.lod) mark(a.at(0, 0.006, 0, 0, -HALF), "tread", 0, 0, 0, 0.524, span);
      else a.box("shale", 0, 0.003, 0, 0.542, 0.026, span);
      for (let s of [-1, 1]) {
        a.box("brass", 0.319 * s, 0.014, 0, 0.046, 0.054, span);
        if (f.lod || solo) rail(a.at(0.31 * s, 0.014, 0, HALF), span, 0.419, 1.21);
      }
      a.box("shale", 0, -h / 2, 0, 0.56, h - 0.148, span + 0.164);
      for (let i = 1; i <= Math.floor(span / 1.17); i++) {
        let z = i * 1.17 - span / 2;
        a.box("mill", 0, -h / 2, z, 0.66, h - 0.149, 0.147, 0.021);
      }
    },
    solo ? PI / 6 : 0,
  );
}
function distribution(f, h, r) {
  let g = f.at(0, h, 0);
  f.can("shale", 0, h / 2, 0, r, h);
  g.can("mill", 0, -0.162, 0, r + 0.147, 0.312, "y", 0.051);
  g.can("dark", 0, 0.704, 0, 1.696, 1.343, "y", 0.079);
  g.can("shale", 0, 2.26, 0, 1.292, 2.822);
  g.dome("mill", 0, 3.584, 0, 1.21, 0.867);
  for (let [y, R] of [
    [0.123, 1.673],
    [1.204, 1.776],
    [1.432, 1.311],
    [3.447, 1.419],
    [3.629, 1.324],
  ]) {
    g.ring("brass", 0, y, 0, R, 0.178, 0.112, "y", 0.018);
    g.around(18, R + 0.101, (b) => bolt(b, 0, y, 0, 0.032));
  }
  g.around(
    6,
    1.262,
    (b) => {
      b.can(f.scene.materials.pump, 0, 2.449, 0, 0.193, 1.865);
      for (let h of [1.576, 3.329]) flange(b.at(0, h, 0), 0.194);
      b.can("brass", 0.244, 2.434, 0.037, 0.038, 1.851);
      b.can("brass", -0.244, 2.434, 0.037, 0.038, 1.851);
    },
    PI / 6,
  );
  balustrade(g.at(0, 3.691, 0), 1.155, 0.511);
  g.can("shale", 0, 4.484, 0, 0.281, 0.703);
  flange(g.at(0, 4.734, 0), 0.301);
  lamp(g, 0, 4.814, 0, 1.53);
  valve(g, 0.85, 4.887, -0.183, 0.414, "brass");
  g.can("mill", 0.85, 4.328, -0.183, 0.066, 0.612);
  g.around(6, 0, (b) => {
    b.pipe(
      "mill",
      0.236,
      [
        [0, 0.713, 1.481],
        [0, 0.713, 4.486],
        [0, -0.18, 4.486],
      ],
      0.497,
    );
    for (let z of [1.786, 2.343, 3.678]) flange(b.at(0, 0.713, z, 0, HALF), 0.239);
    flange(b.at(0, 0.013, 4.486), 0.238);
  });
  g.around(6, 10.531, (b) => {
    b.pipe(
      "mill",
      0.178,
      [
        [0, 0.023, 0.968],
        [0, 0.023, 0],
        [0, -0.229, 0],
      ],
      0.222,
    );
    flange(b.at(0, 0.023, 0.462, 0, HALF), 0.18);
  });
}
function intake(f, h, R) {
  let q = f.at(0, 0, R + 0.314);
  q.box("stone", 0, 0.32, 0.465, 3.748, 0.636, 1.629, 0.076);
  header(q, -1.466, 1.466, 2.766, 0.417, 0.193, 2.156);
  q.pipe(
    "mill",
    0.231,
    [
      [0, 1.688, 0.457],
      [0, h + 0.269, 0.457],
      [0, h + 0.269, -1.523],
      [0, h - 0.237, -1.523],
    ],
    0.487,
  );
  for (let y of [0.871, 1.733, 2.096]) for (let x of [-1.462, 1.462]) flange(q.at(x, y, 0.417), 0.198);
  for (let y of [2.953, 3.886, h + 0.008]) flange(q.at(0, y, 0.457), 0.234);
  dial(q, 0.775, 2.068, 0.69, 0.164);
  valve(q, 1.858, 2.033, 0.464, 0.294, "brass");
  q.can("mill", 1.852, 1.243, 0.462, 0.135, 1.588);
  q.box("mill", 0, 1.339, 0.649, 2.366, 1.45, 0.695, 0.067);
  q.box("dark", 0, 1.34, 1.015, 2.069, 1.145, 0.134, 0.044);
  rivets(q.at(0, 1.34, 1.112), 1.88, 0.94, 0, 0.055, "brass");
  mark(q, "reservoir", 0, 1.34, 1.087, 1.815, 0.892);
}
function fill(f, h, inner, outer, solo) {
  const g = f.branch("Treated water");
  const m = f.scene.materials.reserve;
  g.rotate(0, -HALF).emit(
    m,
    new T.RingGeometry(
      inner - 0.069,
      outer + 0.072,
      [72, 160, 240][f.lod],
      [4, solo ? 36 : 12, solo ? 58 : 22][f.lod],
    ),
  );
  f.scene.rig.water = g.body;
  const stream = f.branch("Return jets");
  const ripple = g.branch("Impact crowns");
  const white = (f.scene.materials.foam = new T.MeshBasicMaterial({
    name: "Foam",
    color: new T.Color(0.37, 1, 1.22),
  }));
  const locations = solo
    ? [
        [4.486, 0.139, 6, 0],
        [10.531, 0.098, 6, 0],
      ]
    : [[9.063, 0.084, 6, PI / 12]];
  const lip = solo ? h - 0.163 : h + 0.193;
  if (!solo) {
    f.around(
      6,
      9.063,
      (a) => {
        a.pipe(
          "mill",
          0.145,
          [
            [0, h - 0.139, -0.862],
            [0, h + 0.579, -0.862],
            [0, h + 0.579, 0],
            [0, lip, 0],
          ],
          0.239,
        );
        flange(a.at(0, h + 0.579, -0.44, 0, HALF), 0.145);
        flange(a.at(0, lip + 0.023, 0), 0.146);
      },
      PI / 12,
    );
  }
  for (let [r, t, count, start] of locations) {
    stream.around(count, r, (a) => a.can(f.scene.materials.pump, 0, -0.5, 0, t, 1), start);
    ripple.around(
      count,
      r,
      (a) => {
        a.torus(white, 0, 0.024, 0, 0.225, 0.023);
        a.torus(white, 0, 0.021, 0, 0.358, 0.011);
        if (f.lod)
          a.around(13, 0.289, (b, i) =>
            b.box(white, 0, 0.022 + (i % 4) * 0.008, Math.cos(i) * 0.117, 0.056, 0.021, 0.028),
          );
      },
      start,
    );
  }
  stream.body.position.y = lip;
  f.scene.motion.push((dt, s, time) => {
    let y = 0.252 + (h - 0.471) * s.reserve;
    g.body.visible = s.reserve > 0.003;
    g.body.position.y = y;
    m.userData.flow.value = 0.38 + 0.34 * s.pump;
    stream.body.visible = s.pump > 0.03 && s.reserve < 0.999 && s.reserve > 0.003;
    stream.body.scale.y = lip + 0.025 - y;
    ripple.body.visible = stream.body.visible;
    ripple.body.position.y = 0.018 * Math.sin(time * 6);
  });
}
export function reservoir(f, solo) {
  const h = solo ? 4.743 : 2.3,
    R = 12.46,
    inner = solo ? 2.531 : 8.581,
    outer = R - 0.623;
  wall(f, h, R, solo);
  bridges(f, h, inner, outer, solo);
  if (solo) {
    distribution(f, h, inner);
    intake(f, h, R);
  } else {
    f.can("shale", 0, h / 2, 0, inner, h);
    f.ring("mill", 0, h - 0.078, 0, inner, 0.279, 0.191);
    balustrade(f.at(0, h, 0), inner - 0.074, 0.43, 60);
  }
  fill(f, h, inner, outer, solo);
  for (let level of [2, 3]) {
    let levelKit = f.at(0, h - 0.532 - (level - 2) * 0.725, 0).branch("Pressure jacket " + level);
    f.scene.upgrade(levelKit, "pool", level);
    levelKit.ring("brass", 0, 0, 0, R + 0.241, 0.242, 0.156, "y", 0.024);
    levelKit.around(
      12,
      R + 0.237,
      (a) => {
        a.box("mill", 0, 0, 0, 0.696, 0.434, 0.344, 0.064);
        a.box("gold", 0, 0, 0.182, 0.301, 0.473, 0.119, 0.028);
        bolt(a, 0, 0, 0.253, 0.072);
      },
      PI / 12,
    );
  }
}
