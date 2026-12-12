// Field connections only. Bench modules have room for their own stairs and supports.
// The two elevated plant rooms leave the lower level clear for the pressure main.
import { PI, HALF } from "./forge.js";
import { bolt, flange, lamp, rail, ladder, vent, motor, dial } from "./fittings.js";
import { mark } from "./marks.js";

function gantry(g, w, depth, offset) {
  g.box("shale", 0, -0.117, 0, w, 0.247, depth, 0.056);
  for (let s of [-1, 1]) {
    let a = g.rotate(s === 1 ? 0 : PI).at(0, 0, depth / 2 - 0.132);
    for (let j = -3; j <= 3; j++) {
      let b = a.at(((j * w) / 6) * 0.941, 0, 0);
      b.box("mill", 0, -offset * 0.5, 0, 0.195, offset, 0.211, 0.036);
      b.box("shale", 0, -offset + 0.161, 0, 0.352, 0.321, 0.385, 0.051);
      b.box("ochre", 0, -0.289, 0, 0.263, 0.388, 0.251, 0.025);
      if (j < 3) b.beam("shale", [0, -offset + 0.271, 0], [(w / 6) * 0.941, -0.282, 0], 0.168, 0.163, 0.023);
      bolt(b, 0, -0.29, 0.139, 0.039);
    }
    a.can("mill", 0, -offset * 0.62, 0.062, 0.166, w, "x");
    for (let j of [-1, 0, 1]) flange(a.at(j * 2.287, -offset * 0.62, 0.074, 0, 0, HALF), 0.17);
    lamp(a, -w * 0.431, -0.793, 0.15, 0.773);
    ladder(a.at(w * 0.308, -offset, 0.261), offset);
  }
  for (let x of [-2.657, -0.969, 0.969, 2.657])
    motor(g, x, -offset * 0.526, 0.097, 1.541, offset * 0.808, 2.169);
}
export function connect(f, id) {
  if (id === "steam") gantry(f, 8.159, 3.909, 1.687 / 0.83);
  if (id === "silo") gantry(f, 8.906, 3.58, 1.687 / 0.805);
  if (id !== "drill") return;
  for (let s of [-1, 1]) {
    const a = s === 1 ? f : f.mirrorX();
    // Overhead steam trunk crossing the turbine gallery, and its smaller condensate return.
    a.pipe(
      "mill",
      0.281,
      [
        [1.829, 5.216, 0.097],
        [4.847, 5.216, 0.097],
        [4.847, 2.735, 0.097],
      ],
      0.679,
    );
    for (let x of [2.561, 3.94]) flange(a.at(x, 5.216, 0.097, 0, 0, HALF), 0.285);
    for (let y of [3.301, 4.343]) flange(a.at(4.847, y, 0.097), 0.285);
    a.pipe("brass", 0.087, [
      [2.186, 4.849, 0.356],
      [4.455, 4.849, 0.356],
      [4.455, 2.536, 0.356],
    ]);
    a.pipe(
      "mill",
      0.254,
      [
        [4.854, 4.437, 0.114],
        [4.854, 4.437, -2.294],
        [4.854, 3.323, -2.902],
      ],
      0.571,
    );
    flange(a.at(4.854, 4.437, -0.984, 0, HALF), 0.256);
    a.pipe(
      "mill",
      0.294,
      [
        [1.528, 3.034, -0.906],
        [1.528, 3.034, -4.435],
        [3.487, 3.034, -4.435],
      ],
      0.633,
    );
    for (let z of [-2.294, -3.531]) flange(a.at(1.528, 3.034, z, 0, HALF), 0.302);
    a.pipe("copper", 0.092, [
      [1.83, 1.616, -1.102],
      [1.83, 1.616, -3.198],
      [4.932, 1.616, -3.198],
    ]);
    a.can("shale", 1.011, 2.523, -3.15, 0.234, 4.873, "y", 0.046);
    for (let y of [1.044, 2.611, 4.097]) flange(a.at(1.011, y, -3.15), 0.245);
    a.pipe(
      "shale",
      0.184,
      [
        [1.011, 4.659, -3.15],
        [1.011, 6.836, -3.15],
        [1.011, 6.836, -1.35],
      ],
      0.401,
    );
    ladder(a.at(2.281, 0.611, 1.689, 0.263), 5.344, 0.44);
    dial(a, 2.366, 3.428, 1.572, 0.107);
  }
  let rear = f.at(0, 0, -3.72, PI);
  rear.box("mill", 0, 1.696, 0, 2.753, 0.151, 1.973, 0.024);
  rail(rear.at(0, 1.776, 0.941), 2.62, 0.482);
  for (let s of [-1, 1]) {
    rear.box("shale", s * 1.156, 0.81, 0.75, 0.177, 1.667, 0.221);
    rear.box("shale", s * 0.491, 1.929, 0, 0.814, 3.838, 0.631, 0.091);
    vent(rear, s * 0.491, 2.583, 0.339, 0.681, 0.967);
    lamp(rear, s * 0.527, 3.858, 0, 1.072);
  }
  ladder(rear.at(-0.817, 0, 1.078), 1.841);
  // Access plates over the raw-water duct.
  for (let i = 0; i < 6; i++) {
    let g = f.at(0, 0.058, 4.38 + i * 0.378);
    g.box("mill", 0, 0, 0, 1.599, 0.111, 0.36, 0.023);
    if (f.lod) mark(g.rotate(0, -HALF), "tread", 0, 0, 0.059, 1.47, 0.294);
  }
}
