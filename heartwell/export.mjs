// Build-time interchange. No Canvas shim, filesystem APIs or exporter code enter the game bundle.
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { zipSync, unzlibSync } from "three/addons/libs/fflate.module.js";
import { createCanvas as nativeCanvas, Canvas, ImageData } from "@napi-rs/canvas";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createHeartwell, finishes } from "./machine.js";
import { weatherMap } from "./asset/finishes.js";

// The Three r170 exporter reads browser Blobs through FileReader even in binary mode.
globalThis.HTMLCanvasElement = Canvas;
globalThis.OffscreenCanvas = class {
  constructor(w, h) {
    const canvas = nativeCanvas(w, h);
    canvas.toBlob = (cb) => cb(new Blob([canvas.toBuffer("image/png")], { type: "image/png" }));
    return canvas;
  }
};
globalThis.ImageData = ImageData;
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

function createCanvas(w, h) {
  const canvas = nativeCanvas(w, h);
  // Native Canvas.data() is a method. r170 treats any defined .data as raw DataTexture bytes.
  Object.defineProperty(canvas, "data", { value: undefined });
  return canvas;
}
async function verifyTextures(binary) {
  const length = new DataView(binary).getUint32(12, true);
  const gltf = JSON.parse(Buffer.from(binary, 20, length).toString());

  for (const { bufferView } of gltf.images ?? []) {
    const { byteOffset, byteLength } = gltf.bufferViews[bufferView];
    const png = Buffer.from(binary, 28 + length + byteOffset, byteLength);
    const chunks = [];
    for (let i = 8; i + 12 <= png.length;) {
      let n = png.readUInt32BE(i);
      if (png.toString("ascii", i + 4, i + 8) === "IDAT") chunks.push(png.subarray(i + 8, i + 8 + n));
      i += n + 12;
    }
    const scanlines = unzlibSync(Buffer.concat(chunks));
    if (!scanlines.some((v) => v > 4)) throw Error("Empty embedded texture");
  }
}
const source = fileURLToPath(new URL(".", import.meta.url));
const output = resolve(process.argv[2] || "dist/heartwell/kit");
mkdirSync(output, { recursive: true });
const kit = { name: "Heartwell", version: 1, units: "metres", up: "+Y", front: "+Z", models: {} };
const archive = {};
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
function store(path, bytes) {
  writeFileSync(resolve(output, path), bytes);
  archive[path] = bytes;
}
function texture(name, pixel, srgb = false) {
  const canvas = createCanvas(512, 512),
    ctx = canvas.getContext("2d");
  let map = weatherMap(),
    noise = map.image.data,
    image = ctx.createImageData(512, 512);
  for (let i = 0; i < noise.length; i += 4) {
    let c = pixel(noise[i] / 255, noise[i + 1] / 255, noise[i + 2] / 255, noise[i + 3] / 255);
    image.data.set([...c, 255], i);
  }
  ctx.putImageData(image, 0, 0);
  const tex = new T.CanvasTexture(canvas);
  tex.name = name;
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  map.dispose();
  store(name + ".png", canvas.toBuffer("image/png"));
  return tex;
}
let weather = texture(
  "Patina",
  (r, g, b, a) => {
    const grit = 201 + 49 * r + 21 * (g - 0.5) + 17 * b;
    const rust = a * 0.6 + g * 0.4 > 0.76;
    return rust ? [grit * 0.66, grit * 0.39, grit * 0.19] : [grit, grit, grit];
  },
  true,
);
let surface = texture("RoughnessMetallic", (r, g, b) => [255, 164 + 67 * r + 38 * g, 212 + 43 * b]);
let palette = Object.fromEntries(
  Object.entries(finishes).map(([name, [color, metalness, roughness]]) => [
    name,
    new T.MeshStandardMaterial({
      name,
      color,
      metalness,
      roughness: Math.min(1, roughness * 1.18),
      map: weather,
      roughnessMap: surface,
      metalnessMap: surface,
    }),
  ]),
);
function interchange(mesh) {
  const g = mesh.geometry;
  const list = g.userData.finishes;
  if (list) {
    mesh.material = list.map(({ name, start }, index) => {
      g.addGroup(start, (list[index + 1]?.start ?? g.index.count) - start, index);
      return palette[name];
    });
    delete g.userData.finishes;
    g.deleteAttribute("finish");
    g.deleteAttribute("color");
    // Metric, repeating projections. Painted masks have their own unique face coordinates.
    let { uv, position: p, normal: n } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      let horizontal = Math.abs(n.getY(i)) > 0.72;
      uv.setXY(i, (horizontal ? x : x + z * 0.61) * 0.57, (horizontal ? z : y + 0.52 * z) * 0.57);
    }
  } else {
    let m = mesh.material;
    if (!m.map) g.deleteAttribute("uv");
    if (m.userData.drive || m.userData.flow) {
      const flame = m.name === "steam";
      const pool = Boolean(m.userData.flow);
      m.color.set(flame ? 0xe65700 : pool ? 0x02506a : 0x019cdb);
      m.emissive.set(flame ? 0xff7803 : pool ? 0x006782 : 0x00bbff);
      m.emissiveIntensity = pool ? 0.49 : 1.58;
      m.userData = {};
      mesh.castShadow = false;
    } else if (m.isMeshBasicMaterial) {
      const intensity = Math.max(1, m.color.r, m.color.g, m.color.b);
      mesh.material = new T.MeshStandardMaterial({
        name: m.name,
        color: 0x261d14,
        emissive: m.color.clone().multiplyScalar(1 / intensity),
        emissiveIntensity: intensity,
      });
    }
  }
}
function spin(node, axis, rate) {
  const times = [],
    values = [];
  for (let i = 0; i <= 8; i++) {
    times.push((Math.PI * 2 * i) / (8 * Math.abs(rate)));
    let q = new T.Quaternion().setFromAxisAngle(axis, ((i * Math.PI) / 4) * Math.sign(rate));
    values.push(...q.toArray());
  }
  return new T.AnimationClip(node.name, -1, [
    new T.QuaternionKeyframeTrack(node.uuid + ".quaternion", times, values),
  ]);
}
function tracks(rig) {
  let animations = [];
  let y = new T.Vector3(0, 1, 0),
    z = new T.Vector3(0, 0, 1);
  for (let [node, axis, rate] of [
    [rig.auger, y, 2.2],
    [rig.chuck, y, -0.82],
    [rig.shaft, y, -2.2],
    [rig.turA, z, -1.46],
    [rig.turB, z, 1.46],
  ]) {
    if (node) animations.push(spin(node, axis, rate));
  }
  if (rig.pistons) {
    const curves = rig.pistons.map((p) => {
      const { centre, throwRadius, phase } = p.userData.cam;
      let times = [],
        values = [];
      for (let i = 0; i <= 24; i++) {
        let a = (i * Math.PI) / 12;
        times.push(a / 4.6);
        values.push(p.position.x, centre + throwRadius * Math.cos(phase + a), p.position.z);
      }
      return new T.VectorKeyframeTrack(p.uuid + ".position", times, values);
    });
    animations.push(new T.AnimationClip("Reciprocating pumps", -1, curves));
  }
  return animations;
}
async function build(part, quality) {
  let machine = createHeartwell({ part, quality, bake: true, canvas: createCanvas });
  let root = machine.root;
  const omit = [];
  let tris = 0;
  root.traverse((o) => {
    if (o.isSprite || o.isPoints || !o.visible || o.name.endsWith("/ steam")) omit.push(o);
    if (o.isMesh) interchange(o);
  });
  for (let o of omit) o.removeFromParent();
  root.traverse((o) => {
    if (o.isMesh) tris += o.geometry.index.count / 3;
  });
  root.userData = { unit: "m", module: part, level: 1 };
  const animations = tracks(machine.rig);
  const binary = await new GLTFExporter().parseAsync(root, { binary: true, animations, trs: true });
  await verifyTextures(binary);
  const name = part === "all" ? "Heartwell" : part;
  let bytes = new Uint8Array(binary);
  store(name + ".glb", bytes);
  let box = new T.Box3().setFromObject(root, true);
  kit.models[part] = {
    file: name + ".glb",
    quality,
    triangles: tris,
    bytes: bytes.length,
    sha256: digest(bytes),
    clips: animations.map((a) => a.name),
    bounds: [box.min.toArray(), box.max.toArray()],
  };
  console.log(name, tris, "triangles", Math.round(bytes.length / 1024), "KiB");
  machine.dispose();
}
for (let part of ["all", "drill", "bore", "turA", "turB", "steam", "silo", "pump", "pool"])
  await build(part, 2);
store("manifest.json", Buffer.from(JSON.stringify(kit, null, 2)));
for (let file of [
  "machine.js",
  "machine.d.ts",
  "README.md",
  "blender.py",
  "export.mjs",
  ...readdirSync(resolve(source, "asset"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => "asset/" + f),
]) {
  archive[file] = readFileSync(resolve(source, file));
}
archive["package.json"] = Buffer.from(
  JSON.stringify(
    {
      name: "heartwell-kit",
      private: true,
      type: "module",
      scripts: { build: "node export.mjs dist" },
      dependencies: { three: "0.170.0" },
      devDependencies: { "@napi-rs/canvas": "0.1.80", "@types/three": "0.170.0" },
    },
    null,
    2,
  ),
);
writeFileSync(resolve(output, "Heartwell-kit.zip"), zipSync(archive, { level: 3 }));
