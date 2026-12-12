import { connect } from "./asset/connections.js";
import { bore, boreDepth } from "./asset/bore.js";
import { pumps } from "./asset/pumps.js";
import { reservoir } from "./asset/reservoir.js";
import { boilers, purification } from "./asset/vessels.js";
import { turbine } from "./asset/turbine.js";
// Public entry point. The module owns no camera, WebGL context, input handlers or gameplay.
import * as T from "three";
import { assemble, Forge } from "./asset/forge.js";
import { makeSurfaces, randomStream } from "./asset/finishes.js";
import { operate } from "./asset/operation.js";
import { extraction } from "./asset/extraction.js";
export { fromSettlement } from "./asset/operation.js";
export { finishes } from "./asset/finishes.js";

function browserCanvas(width, height) {
  if (typeof document === "undefined") return;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
export function createHeartwell({
  part = "all",
  quality = part === "all" ? 1 : 2,
  canvas = browserCanvas,
  bake = false,
  includeBore = false,
} = {}) {
  if (![0, 1, 2].includes(quality)) throw new RangeError("Expected quality 0, 1 or 2");
  const root = new T.Group();
  root.name = "Heartwell";
  const scene = {
    canvas,
    bake,
    root,
    solo: part !== "all",
    lod: quality,
    rig: {},
    parts: {},
    motion: [],
    upgrades: [],
    cache: new Map(),
    bins: new Map(),
    random: randomStream(),
    upgrade(f, part, level) {
      this.upgrades.push({ obj: f.body, part, level });
    },
  };
  makeSurfaces(scene);
  const base = new Forge(scene, root),
    solo = part !== "all";
  function install(id, build, pos, offset = 0) {
    if (solo && part !== id) return;
    const frame = (solo ? base.at(0, offset, 0) : base.at(...pos)).branch(id);
    scene.parts[id] = frame.body;
    build(frame, solo, id);
    if (!solo) connect(frame, id);
  }
  install("pool", reservoir, [0, 0, 0]);
  install("pump", pumps, [0, 2.3, 0]);
  install("drill", extraction, [0, 2.3, 0]);
  install("turA", turbine, [-5.379, 2.3, 1.192, 0, 0, 0, 0.922], 1.61);
  install("turB", turbine, [5.379, 2.3, 1.192, 0, 0, 0, 0.922], 1.61);
  install("steam", boilers, [-4.2, 3.987, -4.18, 0.39, 0, 0, 0.83]);
  install("silo", purification, [4.2, 3.987, -4.18, -0.39, 0, 0, 0.805]);
  if (includeBore || part === "bore") install("bore", bore, [0, -boreDepth, 0]);
  if (!root.children.length) throw new Error("Unknown Heartwell part " + part);
  assemble(scene);
  function update(dt, input = {}) {
    operate(scene, dt, input);
  }
  update(0);
  function dispose() {
    root.removeFromParent();
    let owned = new Set([scene.mapUniform.value, ...Object.values(scene.materials)]);
    root.traverse((o) => {
      if (o.geometry && !o.isSprite) owned.add(o.geometry);
    });
    owned.forEach((m) => {
      if (m.map) owned.add(m.map);
      m.dispose();
    });
  }
  return { root, parts: scene.parts, rig: scene.rig, materials: scene.materials, update, dispose };
}
