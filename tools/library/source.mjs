// Opens an animation file (.fbx, .glb or .bvh) in Node and hands retarget.mjs a skeleton it can pose.
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { AnimationMixer, LoopOnce, Matrix4 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

const buffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)

/** Only the skeleton and its clips matter here, and Node cannot decode pictures: drop the materials. */
function withoutPictures(glb) {
  const length = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + length))
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete json[k]
  for (const m of json.meshes ?? []) for (const p of m.primitives) delete p.material
  const drop = (list) => list?.filter((e) => /^(EXT_meshopt_compression|KHR_mesh_quantization)$/.test(e))
  json.extensionsUsed = drop(json.extensionsUsed); json.extensionsRequired = drop(json.extensionsRequired)
  let text = Buffer.from(JSON.stringify(json))
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
  const rest = glb.subarray(20 + length), head = Buffer.from(glb.subarray(0, 20))
  head.writeUInt32LE(20 + text.length + rest.length, 8); head.writeUInt32LE(text.length, 12)
  return Buffer.concat([head, text, rest])
}

async function open(path) {
  const bytes = readFileSync(path), kind = extname(path).toLowerCase()
  if (kind === '.glb') {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer(withoutPictures(bytes)), '')
    return { root: gltf.scene, clips: gltf.animations }
  }
  if (kind === '.fbx') {
    globalThis.window ??= globalThis // FBXLoader looks here for its unzipper
    const root = new FBXLoader().parse(buffer(bytes), '')
    return { root, clips: root.animations }
  }
  if (kind === '.bvh') {
    const { skeleton, clip } = new BVHLoader().parse(bytes.toString('utf8'))
    return { root: skeleton.bones[0], clips: [clip] }
  }
  throw Error(`Can't read ${kind || path}. Use .fbx (Mixamo), .glb or .bvh.`)
}

/**
 * An FBX's joints are saved wherever the animation left them. Its true rest pose is the one the skin was bound
 * in, so put the joints there. A file saved without its skin has lost that pose, and every turn would be measured
 * from the wrong place.
 */
function bindPose(root, bones, skin) {
  if (!skin) throw Error('This FBX has no character in it, so its rest pose is unknown. On Mixamo, download with Skin set to "With Skin".')
  const bound = new Map(skin.skeleton.bones.map((b, i) => [b, skin.skeleton.boneInverses[i].clone().invert()]))
  root.updateMatrixWorld(true)
  for (const b of bones) { // parents come first
    if (bound.has(b)) new Matrix4().copy(b.parent.matrixWorld).invert().multiply(bound.get(b)).decompose(b.position, b.quaternion, b.scale)
    b.updateWorldMatrix(false, false)
  }
}

export async function readSource(path, name) {
  const { root, clips } = await open(path)
  const clip = name ? clips.find((c) => c.name === name) : clips.length === 1 ? clips[0] : null
  if (!clip) throw Error(`Say which clip with --clip. This file has: ${clips.map((c) => c.name).join(', ') || 'none'}`)
  const bones = []
  let skin = null
  root.traverse((n) => { if (n.isBone) bones.push(n); if (n.isSkinnedMesh) skin ??= n })
  if (extname(path).toLowerCase() === '.fbx') bindPose(root, bones, skin)
  const still = bones.map((b) => [b, b.position.clone(), b.quaternion.clone(), b.scale.clone()])
  const rest = () => {
    for (const [b, p, q, s] of still) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s) }
    root.updateMatrixWorld(true)
  }
  const mixer = new AnimationMixer(root), action = mixer.clipAction(clip)
  action.setLoop(LoopOnce).clampWhenFinished = true
  const pose = (t) => {
    if (!action.isRunning()) action.reset().play()
    mixer.setTime(t)
    root.updateMatrixWorld(true)
  }
  return { bones, rest, pose, duration: clip.duration }
}
