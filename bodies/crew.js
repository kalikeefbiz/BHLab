// Dressed bodies from the one shared file (base.glb): reshapes it for a type and draws it on a BodyRig.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { adapt } from '../hero/deform.js'
import { Pose, STOUT, TRIM } from '../hero/pose.js'
import { names } from '../character/3/rig.js'
import { BodyRig } from './fit.js'
import { reshape, reweight, clothOf } from './shape.js'
import { Closet } from '../wardrobe/wear.js'
import { fitTo } from '../wardrobe/fit.js'

const still = new T.Vector2()

export async function loadBase(url) {
  const scene = (await new GLTFLoader().loadAsync(url)).scene
  const parts = []
  scene.traverse(o => { if (o.isSkinnedMesh) parts.push(o) })
  return parts.map(skin => {
    const joints = skin.skeleton.bones.map(b => b.userData.name || b.name)
    const J = skin.geometry.attributes.skinIndex, W = skin.geometry.attributes.skinWeight
    // three's loader strips dots from node names; joints are listed in the rig's own order
    const strip = Object.fromEntries(names.map(n => [n.replace('.', ''), n]))
    const named = joints.map(j => names.includes(j) ? j : strip[j])
    if (named.some((n, i) => n !== names[i])) throw Error('base.glb joints are not in rig order')
    const group = skin.parent?.isGroup && skin.parent.name ? skin.parent.name : skin.name
    return { skin, garment: group, J, W, correct: null }
  })
}

/** One person: `root` goes in the scene, `follow(rig)` every frame. */
export class Body {
  constructor(type, base) {
    this.type = type
    this.rig = new BodyRig(type)
    this.pose = new Pose(type.stout ? STOUT : TRIM)
    this.root = new T.Group()
    this.root.scale.setScalar(type.scale)
    this.model = new T.Group()
    this.model.add(this.pose.gun)
    this.root.add(this.model)
    this.palette = new T.DataTexture(this.rig.palette, 2 * names.length, 1, T.RGBAFormat, T.FloatType)
    this.meshes = base.map(part => this.wear(part))
    // pieces from wardrobe/items.js, on and off at any time: body.closet.wear('mega-chain')
    this.closet = new Closet(this.model, part => adapt(part, this.rig, this.palette, still), { fit: fitTo(type) })
  }
  wear(part) {
    const { skin, J, W } = part, src = skin.geometry, geo = new T.BufferGeometry()
    for (const k in src.attributes) geo.setAttribute(k, src.attributes[k])
    geo.setIndex(src.index)
    const read = i => [0, 1, 2, 3].map(k => [names[J.getComponent(i, k)], W.getComponent(i, k)])
    let influences = read
    if (this.type.base === 'H01') { // H01 also shares its stomach's weight between the bones differently
      const P = src.attributes.position, ji = new Uint16Array(4 * J.count), wi = new Float32Array(4 * J.count)
      const list = Array.from({ length: J.count }, (_, i) => reweight(read(i), P.getY(i), P.getZ(i)))
      list.forEach((inf, i) => inf.forEach(([n, w], k) => { ji[4 * i + k] = names.indexOf(n); wi[4 * i + k] = w }))
      geo.setAttribute('skinIndex', new T.BufferAttribute(ji, 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(wi, 4))
      influences = i => list[i]
    }
    const flat = a => a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) ? Float32Array.from({ length: a.count * 3 }, (_, i) => a.getComponent(i / 3 | 0, i % 3)) : a.array
    const out = reshape(this.type, flat(src.attributes.position), flat(src.attributes.normal), influences, clothOf(part.garment))
    // the correctives are measured once, on the shared base, and reused by every body
    if (!part.correct) geo.morphAttributes = src.morphAttributes
    const mesh = adapt({ geometry: geo, material: skin.material }, this.rig, this.palette, still)
    if (!part.correct) part.correct = [0, 1, 2, 3].map(i => geo.attributes['correct' + i])
    else part.correct.forEach((a, i) => geo.setAttribute('correct' + i, a))
    geo.setAttribute('position', new T.BufferAttribute(out.position, 3))
    geo.setAttribute('normal', new T.BufferAttribute(out.normal, 3))
    mesh.name = part.garment
    const [outer, tee, jeans] = this.type.wear
    const tint = /Hoodie/.test(part.garment) && !/silver/.test(skin.material.name) ? outer : /Crewneck/.test(part.garment) ? tee : /Denim/.test(part.garment) ? jeans : null
    if (tint) mesh.material.color.multiply(new T.Color(tint)).multiplyScalar(tint === jeans ? 1.8 : 1.1)
    this.model.add(mesh)
    return mesh
  }
  jacket(on) { for (const m of this.meshes) if (/Hoodie/.test(m.name)) m.visible = on }
  follow(rig, centre, dt, time, idle) {
    const aiming = this.pose.kind === 'one' || this.pose.kind === 'two'
    this.rig.upright += Math.max(-3 * dt, Math.min(3 * dt, +aiming - this.rig.upright))
    this.rig.follow(rig)
    this.pose.apply(this.rig, dt, time, idle)
    this.pose.saved = null // the rig is copied fresh every frame, so there is nothing to put back
    this.model.position.copy(centre).negate()
    this.palette.image.data = this.rig.skin()
    this.palette.needsUpdate = true
    this.closet.tick(dt, this.rig)
    for (const m of [...this.meshes, ...this.closet.meshes]) m.userData.weights.value.set(this.rig.morph)
  }
  dispose() {
    for (const m of [...this.meshes, ...this.closet.meshes]) { m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial.dispose() }
    this.palette.dispose()
  }
}
