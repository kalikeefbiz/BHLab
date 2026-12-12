// Optional underground assembly. Its upper bearing seats against the underside of the pool.
// The cored rock sample, base and visible water table belong only to the inspection module.
import * as T from "three";
import { HALF, PI, TAU } from "./forge.js";
import { bolt, collar, flange, balustrade, lamp, dial, valve, rivets } from "./fittings.js";
import { mark } from "./marks.js";
import { randomStream } from "./finishes.js";

export const boreDepth = 13.6;

// Sweep a shallow wedge around the stem. Separate vertices on the four faces leave a crisp
// cutting edge. A left-handed drive lifts the flight upwards through each fixed window.
function flight(turns, steps, span) {
  const points = [],
    uv = [],
    indices = [];
  const section = [
    [0.229, -0.064],
    [0.591, -0.021],
    [0.591, 0.021],
    [0.229, 0.064],
  ];
  for (let j = 0; j < 4; j++) {
    let base = points.length / 3;
    for (let i = 0; i <= steps; i++) {
      const phi = (turns * TAU * i) / steps;
      for (let k = 0; k < 2; k++) {
        const [r, dy] = section[(j + k) % 4];
        points.push(Math.sin(phi) * r, (i / steps) * span + dy, Math.cos(phi) * r);
        uv.push(k, i / steps);
      }
      let a = base + 2 * i;
      if (i) indices.push(a - 2, a, a - 1, a - 1, a, a + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function stratum(random, y, height, width, depth, count) {
  // A half core with an open segment facing the observer. Rip the inside edge
  // inwards to leave a larger solution cavity along the saturated strata.
  const samples = [];
  const gap = 0.25;
  for (let i = 0; i <= count; i++) {
    let a = HALF - gap + ((PI + gap * 2) * i) / count;
    let outer = width * (0.963 + random() * 0.054);
    let inner = depth * (0.902 + random() * 0.18);
    samples.push([a, inner, outer, (random() - 0.5) * height * 0.243]);
  }
  const positions = [],
    uv = [],
    indices = [];
  function face(a, b, c, d) {
    let k = positions.length / 3;
    for (let p of [a, b, c, d]) {
      positions.push(...p);
      uv.push(p[0] + p[2] * 0.611, p[1]);
    }
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  function wedge([a, r, R, s]) {
    function p(r, h) {
      return [r * Math.sin(a), y + h + s, r * Math.cos(a)];
    }
    return [
      p(r + 0.034, 0.03),
      p(R - 0.053, 0.03),
      p(R, height * 0.44),
      p(R - 0.034, height - 0.036),
      p(r + 0.111, height - 0.007),
      p(r, height * 0.62),
    ];
  }
  let previous = wedge(samples[0]);
  for (let i = 1; i <= count; i++) {
    const row = wedge(samples[i]);
    for (let j = 0; j < 6; j++) face(previous[j], row[j], row[(j + 1) % 6], previous[(j + 1) % 6]);
    previous = row;
  }
  for (const end of [0, count]) {
    let v = wedge(samples[end]);
    if (end === count) v.reverse();
    face(v[0], v[1], v[2], v[3]);
    face(v[0], v[3], v[4], v[5]);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function bedrock(f) {
  const random = randomStream(50497);
  f.can("shale", 0, 0.149, 0, 4.528, 0.298, "y", 0.061);
  f.ring("brass", 0, 0.243, 0, 4.529, 0.031, 0.051);
  f.ring("mill", 0, 0.413, 0, 4.379, 0.251, 0.265, "y", 0.046);
  f.around(40, 4.526, (a) => bolt(a, 0, 0.157, 0, 0.038));
  for (let i = 0, y = 0.282; y < 12.866; i++) {
    let h = Math.min(12.995 - y, 0.23 + 0.61 * random());
    const stone = ["stone", "tile", "stone", "mortar", "oxide", "stone", "mortar"][i % 7];
    let inner = y > 4.734 ? 1.809 + random() * 0.47 : 3.52;
    f.emit(stone, stratum(random, y - 0.116, h + 0.193, 4.396, inner, 36));
    y += h;
  }
  // Cap the rock with a bearing slab, leaving the operators' side open.
  const rim = f.rotate(HALF - 0.249);
  rim.ring("shale", 0, 13.159, 0, 2.819, 3.207, 0.421, "y", 0.054, PI + 0.498);
  rim.ring("brass", 0, 13.239, 0, 4.416, 0.053, 0.087, "y", 0.017, PI + 0.498);
  balustrade(rim.at(0, 13.384, 0), 4.312, 0.527, 17, PI + 0.498);
  for (let s of [-1, 1]) {
    const a = f.at(s * 4.196, 0, 1.132);
    a.box("mill", 0, 6.858, 0, 0.183, 12.803, 0.19, 0.041);
    for (let i = 0; i <= 12; i++) {
      let k = a.at(0, 0.608 + i * 1.031, 0.013);
      k.box("brass", 0, 0, 0, 0.258, 0.137, 0.244, 0.026);
      bolt(k, 0, 0, 0.127, 0.041, "z", "shale");
      if (i % 3 === 0) lamp(k, 0, 0.108, 0.063, 0.842);
    }
    a.box("dark", -s * 0.342, 2.731, 0.028, 0.389, 4.243, 0.092);
    for (let i = 0; i <= 32; i++) {
      a.box(
        i % 4 ? "brass" : "ivory",
        -s * 0.369,
        0.729 + i * 0.124,
        0.091,
        i % 4 ? 0.124 : 0.279,
        0.022,
        0.053,
      );
    }
    let knee = f.at(s * 3.056, 4.819, 0.74);
    knee.box("mill", 0, 0, 0, 2.11, 0.248, 0.43, 0.042);
    knee.box("ochre", 0, 0.17, 0.008, 2.181, 0.122, 0.451, 0.016);
    rivets(knee, 1.939, 0.153, 0.221, 0.039);
    knee.beam("shale", [s * 0.328, -0.024, 0.08], [s * 1.133, -1.014, 0.224], 0.229, 0.201, 0.033);
    lamp(knee, -s * 0.879, 0.243, 0.097, 0.88);
    f.pipe(
      "mill",
      0.166,
      [
        [s * 1.84, 12.882, 0.174],
        [s * 1.84, 5.226, 0.174],
        [s * 1.187, 5.226, 0.174],
      ],
      0.297,
    );
    for (let y of [5.871, 8.043, 10.518, 12.48]) flange(f.at(s * 1.84, y, 0.174), 0.168);
    for (let y of [6.913, 9.345, 11.677]) {
      f.box("shale", s * 1.592, y, 0.092, 1.146, 0.213, 0.289, 0.053);
      collar(f.at(s * 1.84, y, 0.174), 0.187);
    }
  }
  const aquifer = f.at(0, 0.42, 0).branch("Water table");
  const water = f.scene.materials.aquifer;
  aquifer.rotate(0, -HALF).emit(water, new T.RingGeometry(0.371, 4.235, 104, 22));
  const volume = f.at(0, 0.37, 0).branch("Saturated layer");
  volume.can(f.scene.materials.strataWater, 0, 0.5, 0, 4.233, 1);
  f.scene.rig.table = aquifer.body;
  f.scene.motion.push((dt, s) => {
    const depth = 4.104 * s.aquifer;
    aquifer.body.visible = volume.body.visible = s.aquifer > 0.001;
    aquifer.body.position.y = 0.423 + depth;
    volume.body.scale.y = depth + 0.04;
    water.userData.flow.value = 0.186 + s.drill * 0.54;
  });
}

export function bore(f, solo) {
  if (solo) bedrock(f);
  const head = f.at(0, 13.124, 0);
  head.can("shale", 0, 0, 0, 1.909, 0.602, "y", 0.058);
  head.can("mill", 0, 0.339, 0, 1.629, 0.238, "y", 0.047);
  head.ring("brass", 0, 0.156, 0, 1.934, 0.091, 0.121);
  head.around(20, 1.819, (a) => bolt(a, 0, 0.332, 0, 0.068, "y", "brass"));
  head.around(12, 1.943, (a) => bolt(a, 0, 0.149, 0, 0.05));
  const rotor = f.at(0, 0.653, 0).branch("Downhole / screw");
  f.scene.rig.shaft = rotor.body;
  rotor.can("shale", 0, 6.036, 0, 0.237, 12.072);
  const screw = flight(7, f.lod === 2 ? 276 : 140, 11.211);
  for (const a of [0, PI]) rotor.at(0, 0.513, 0, a).emit("brass", screw);
  rotor.lathe("mill", 0, 0, 0, [
    [0, -0.132],
    [0.21, -0.071],
    [0.458, 0.123],
    [0.556, 0.422],
    [0.52, 0.553],
    [0, 0.553],
  ]);
  rotor.around(7, 0.41, (a) => {
    a.beam("gold", [0, 0.032, -0.181], [0.164, 0.481, 0.179], 0.141, 0.14, 0.028);
    bolt(a, 0.095, 0.277, 0.092, 0.052, "z", "mill");
  });
  for (let y of [2.168, 4.725, 7.281, 9.838, 12.406]) {
    const brace = f.at(0, y, 0);
    brace.ring("shale", 0, 0, 0, 0.868, 0.432, 0.309, "y", 0.039);
    brace.ring("brass", 0, 0, 0, 1.064, 0.087, 0.093);
    brace.around(18, 1.111, (a) => bolt(a, 0, 0, 0, 0.034));
    brace.around(
      4,
      0.884,
      (a) => {
        a.box("mill", 0, 0, 0, 0.251, 0.451, 0.483, 0.036);
        a.box("gold", 0, 0, 0.151, 0.188, 0.373, 0.256, 0.027);
        bolt(a, 0, 0, 0.297, 0.047, "z", "mill");
      },
      PI * 0.25,
    );
  }
  f.around(
    4,
    0.933,
    (a) => {
      a.can("shale", 0, 7.093, 0, 0.148, 11.494);
      a.can("copper", 0, 7.092, 0.148, 0.031, 11.402);
      for (let y of [1.59, 2.583, 5.108, 7.668, 10.245, 11.966, 12.582]) flange(a.at(0, y, 0), 0.153);
    },
    PI * 0.25,
  );
  const back = f.rotate(0.902);
  back.ring("mill", 0, 7.118, 0, 0.777, 0.124, 11.483, "y", 0.018, TAU - 1.804);
  back.ring(f.scene.materials.drill, 0, 7.125, 0, 0.698, 0.029, 11.466, "y", 0, TAU - 1.804);
  for (let s of [-1, 1]) {
    let pipe = f.at(s * 1.257, 0, 0.159);
    pipe.pipe(
      "mill",
      0.139,
      [
        [0, 12.963, 0],
        [0, 1.472, 0],
        [-s * 0.651, 1.472, 0],
      ],
      0.344,
    );
    for (let y of [2.432, 4.199, 6.093, 8.131, 10.692, 12.402]) flange(pipe.at(0, y, 0), 0.141);
    for (let y of [3.251, 5.153, 7.565, 9.142, 11.581]) {
      pipe.can("brass", 0, y, 0.133, 0.115, 1.029, "y", 0.022);
      pipe.can(f.scene.materials.drill, 0, y, 0.19, 0.093, 0.828);
    }
    pipe.can("shale", 0, 12.071, 0.093, 0.203, 0.434);
    dial(pipe, 0, 12.103, 0.269, 0.148);
    valve(pipe.at(0, 11.872, 0.439, 0, HALF), 0, 0, 0, 0.128);
  }
  f.ring("shale", 0, 1.514, 0, 0.884, 0.407, 0.353, "y", 0.036);
  f.ring("brass", 0, 1.392, 0, 1.088, 0.091, 0.085);
  const badge = f.at(0, 12.973, 1.928);
  badge.box("mill", 0, 0, 0, 0.817, 0.842, 0.103, 0.044);
  badge.box("gold", 0, 0, 0.069, 0.697, 0.713, 0.089, 0.03);
  mark(badge, "seal", 0, 0, 0.117, 0.507, 0.507);
  rivets(badge, 0.581, 0.569, 0.117, 0.024, "mill");
  lamp(badge, 0, -0.872, 0, 0.855, "drill");
  for (let level of [2, 3]) {
    let collar = f.at(0, level === 2 ? 3.54 : 6.024, 0).branch("Deep intake " + level);
    f.scene.upgrade(collar, "ext", level);
    collar.ring("gold", 0, 0, 0, 1.099, 0.212, 0.272, "y", 0.056);
    collar.around(12, 1.184, (a) => {
      a.box("mill", 0, 0, 0, 0.244, 0.51, 0.172, 0.035);
      bolt(a, 0, 0, 0.097, 0.039, "z", "brass");
    });
  }
}
