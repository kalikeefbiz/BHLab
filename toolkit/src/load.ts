// Loads a glTF binary into three.js headlessly (no renderer, no textures) and gathers the clips an asset
// declares. three.js is the reference math library here: skinning and animation sampling are three.js's own.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { readGlb, sha256, withoutTextures, type Glb } from "./glb.ts";

export interface LoadedFile { path: string; hash: string; glb: Glb; gltf: GLTF }

// GLTFLoader normalises every skinned mesh's weights on load, which would hide unweighted vertices and bad
// sums. Keep the raw weights beside the normalised ones so the audit reads what the file actually says.
const proto = THREE.SkinnedMesh.prototype as THREE.SkinnedMesh & { __bhRawWeights?: boolean };
if (!proto.__bhRawWeights) {
  const original = proto.normalizeSkinWeights;
  proto.normalizeSkinWeights = function (this: THREE.SkinnedMesh) {
    const sw = this.geometry.attributes.skinWeight;
    if (sw && !this.geometry.userData.rawSkinWeight) {
      const raw = new Float32Array(sw.count * 4);
      for (let i = 0; i < sw.count; i++) for (let k = 0; k < 4; k++) raw[i * 4 + k] = sw.getComponent(i, k);
      this.geometry.userData.rawSkinWeight = raw;
    }
    return original.call(this);
  };
  proto.__bhRawWeights = true;
}

let ready: Promise<void> | null = null;
const cache = new Map<string, Promise<LoadedFile>>();

/** Parses one GLB from disk. Each call returns a fresh scene (clips may be shared). */
export async function loadFile(path: string): Promise<LoadedFile> {
  ready ??= MeshoptDecoder.ready;
  await ready;
  const buf = readFileSync(path);
  const glb = readGlb(buf);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise<GLTF>((res, rej) => loader.parse(withoutTextures(glb), "", res, rej));
  return { path, hash: sha256(buf), glb, gltf };
}

/** Same as loadFile, but parsed once per process (for clip libraries shared by many assets). */
export function loadShared(path: string): Promise<LoadedFile> {
  if (!cache.has(path)) cache.set(path, loadFile(path));
  return cache.get(path)!;
}
