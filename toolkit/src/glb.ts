// glTF 2.0 binary container: read, write and hash. No three.js here: the raw JSON is what the toolkit
// reports material, texture and extension facts from, and what calibration wraps without touching buffers.
import { createHash } from "node:crypto";

export interface GltfJson {
  asset: { version: string; generator?: string };
  scene?: number;
  scenes?: { nodes?: number[]; name?: string; extras?: Record<string, unknown> }[];
  nodes?: GltfNode[];
  meshes?: { name?: string; primitives: GltfPrimitive[] }[];
  materials?: GltfMaterial[];
  textures?: { source?: number; sampler?: number; extensions?: Record<string, { source?: number }> }[];
  images?: { uri?: string; bufferView?: number; mimeType?: string; name?: string }[];
  samplers?: unknown[];
  skins?: { joints: number[]; skeleton?: number; inverseBindMatrices?: number; name?: string }[];
  animations?: { name?: string; channels: { target: { node?: number; path: string } }[]; samplers: unknown[] }[];
  accessors?: { count: number; type: string; componentType: number; bufferView?: number; normalized?: boolean }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; extensions?: Record<string, unknown> }[];
  buffers?: { byteLength: number; uri?: string }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  extras?: Record<string, unknown>;
  [k: string]: unknown;
}
export interface GltfNode {
  name?: string; children?: number[]; mesh?: number; skin?: number;
  translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[];
  extras?: Record<string, unknown>;
}
export interface GltfPrimitive { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; targets?: unknown[] }
export interface TextureRef { index: number; texCoord?: number }
export interface GltfMaterial {
  name?: string;
  pbrMetallicRoughness?: { baseColorTexture?: TextureRef; metallicRoughnessTexture?: TextureRef; baseColorFactor?: number[]; metallicFactor?: number; roughnessFactor?: number };
  normalTexture?: TextureRef; occlusionTexture?: TextureRef; emissiveTexture?: TextureRef;
  doubleSided?: boolean; alphaMode?: string;
  extensions?: Record<string, unknown>;
}

export interface Glb { json: GltfJson; bin: Buffer | null }

const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;

export function readGlb(buf: Buffer): Glb {
  if (buf.length < 20 || buf.readUInt32LE(0) !== MAGIC) throw new Error("not a glTF binary (bad magic)");
  if (buf.readUInt32LE(4) !== 2) throw new Error(`unsupported glTF binary version ${buf.readUInt32LE(4)}`);
  let off = 12, json: GltfJson | null = null, bin: Buffer | null = null;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(body.toString("utf8"));
    else if (type === BIN_CHUNK && !bin) bin = body;
    off += 8 + len;
  }
  if (!json) throw new Error("glTF binary has no JSON chunk");
  return { json, bin };
}

export function writeGlb({ json, bin }: Glb): Buffer {
  let js = Buffer.from(JSON.stringify(json), "utf8");
  if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
  let b = bin ?? Buffer.alloc(0);
  if (b.length % 4) b = Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
  const parts: Buffer[] = [];
  const head = Buffer.alloc(12);
  head.writeUInt32LE(MAGIC, 0); head.writeUInt32LE(2, 4);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(JSON_CHUNK, 4);
  parts.push(head, jh, js);
  if (bin) { const bh = Buffer.alloc(8); bh.writeUInt32LE(b.length, 0); bh.writeUInt32LE(BIN_CHUNK, 4); parts.push(bh, b); }
  const out = Buffer.concat(parts);
  out.writeUInt32LE(out.length, 8);
  return out;
}

export const sha256 = (buf: Buffer | Uint8Array) => `sha256:${createHash("sha256").update(buf).digest("hex")}`;

/** A copy of the GLB with every texture and image removed (Node has no image decoders; motion and geometry don't need them). */
export function withoutTextures(glb: Glb): ArrayBuffer {
  const j: GltfJson = structuredClone(glb.json);
  delete j.textures; delete j.images; delete j.samplers;
  for (const m of j.materials ?? []) {
    if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
    delete m.normalTexture; delete m.emissiveTexture; delete m.occlusionTexture;
    // Texture references inside material extensions (specular, sheen …) go too.
    if (m.extensions) for (const ext of Object.values(m.extensions) as Record<string, unknown>[]) {
      for (const k of Object.keys(ext ?? {})) if (/Texture$/.test(k)) delete ext[k];
    }
  }
  j.extensionsUsed = (j.extensionsUsed ?? []).filter((e) => e !== "KHR_texture_basisu" && e !== "EXT_texture_webp");
  j.extensionsRequired = (j.extensionsRequired ?? []).filter((e) => e !== "KHR_texture_basisu" && e !== "EXT_texture_webp");
  const out = writeGlb({ json: j, bin: glb.bin });
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length) as ArrayBuffer;
}

/** Pixel size of an embedded image from its header (PNG, JPEG, KTX2, WebP). Null if unreadable. */
export function imageSize(glb: Glb, imageIndex: number): { width: number; height: number; mimeType: string } | null {
  const img = glb.json.images?.[imageIndex];
  if (!img || img.bufferView === undefined || !glb.bin) return null;
  const bv = glb.json.bufferViews?.[img.bufferView];
  if (!bv || bv.buffer !== 0) return null;
  const d = glb.bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
  const mime = img.mimeType ?? "";
  if (d.length > 24 && d.readUInt32BE(0) === 0x89504e47) return { width: d.readUInt32BE(16), height: d.readUInt32BE(20), mimeType: mime || "image/png" };
  if (d.length > 48 && d.subarray(1, 7).toString("latin1") === "KTX 20") return { width: d.readUInt32LE(20), height: d.readUInt32LE(24), mimeType: mime || "image/ktx2" };
  if (d.length > 30 && d.subarray(0, 4).toString("latin1") === "RIFF" && d.subarray(8, 12).toString("latin1") === "WEBP") {
    const kind = d.subarray(12, 16).toString("latin1");
    if (kind === "VP8X") return { width: 1 + d.readUIntLE(24, 3), height: 1 + d.readUIntLE(27, 3), mimeType: "image/webp" };
    if (kind === "VP8L") { const b = d.readUInt32LE(21); return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff), mimeType: "image/webp" }; }
    if (kind === "VP8 ") return { width: d.readUInt16LE(26) & 0x3fff, height: d.readUInt16LE(28) & 0x3fff, mimeType: "image/webp" };
  }
  if (d.length > 4 && d[0] === 0xff && d[1] === 0xd8) {
    let o = 2;
    while (o + 9 < d.length) {
      if (d[o] !== 0xff) { o++; continue; }
      const marker = d[o + 1], len = d.readUInt16BE(o + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: d.readUInt16BE(o + 7), height: d.readUInt16BE(o + 5), mimeType: mime || "image/jpeg" };
      o += 2 + len;
    }
  }
  return null;
}

/** The image a texture samples, through KHR_texture_basisu / EXT_texture_webp when present. */
export function textureImage(json: GltfJson, textureIndex: number): number | undefined {
  const t = json.textures?.[textureIndex];
  if (!t) return undefined;
  for (const ext of Object.values(t.extensions ?? {})) if (typeof ext?.source === "number") return ext.source;
  return t.source;
}
