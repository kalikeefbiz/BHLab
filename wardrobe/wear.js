// Puts pieces from items.js on a character and takes them off, before or while the character is moving.
//
//   const closet = new Closet(model, skin => adapt(...))   // model: the loaded character, already adapted
//   await closet.outfit(OUTFITS.joker)
//   closet.remove('mega-chain'); await closet.wear('mega-chain')
//
// `adapt` turns a loaded SkinnedMesh into a mesh drawn by the character's rig (hero/deform.js).
// `closet.meshes` is every mesh being worn; the page updates their weights each frame with its own.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { names } from '../character/3/rig.js'
import { ITEMS, SLOTS } from './items.js'
import { chain, watch, cap } from './makers.js'
import { gold } from './metal.js'

/** Pieces built in code: name -> (spec, surfaces, closet) => SkinnedMesh-like list ({geometry, material, name}). */
export const MAKERS = { chain, watch, cap }
// A part may also have finish(mesh), called once it is adapted. The list may have tick(dt, rig) for things that
// swing, and undo() for changes it made to the wearer (a cap flattens hair).

const files = import.meta.glob('./*.glb', { query: '?url', import: 'default', eager: true })
const cache = new Map()
const joint = Object.fromEntries(names.map((n, i) => [n.replace('.', ''), i]))

/** The piece's meshes, with their joints renumbered to the rig's order. */
async function load(file) {
  if (!cache.has(file)) cache.set(file, new GLTFLoader().loadAsync(files['./' + file]).then(({ scene }) => {
    const parts = []
    scene.traverse(o => { if (o.isSkinnedMesh) parts.push(o) })
    for (const p of parts) if (p.material.name === 'jewel-gold') p.material = gold()
    for (const { name, skeleton, geometry } of parts) {
      const map = skeleton.bones.map(b => joint[b.name.replace('.', '')])
      if (map.some(i => i === undefined)) throw Error(`${file} ${name}: joints are not Astra's`)
      const J = geometry.attributes.skinIndex
      if (map.some((j, i) => j !== i)) for (let i = 0; i < J.count; i++) for (let k = 0; k < 4; k++) J.setComponent(i, k, map[J.getComponent(i, k)])
    }
    return parts
  }))
  return cache.get(file)
}

export class Closet {
  constructor(model, adapt, { fit = parts => parts } = {}) {
    this.model = model; this.adapt = adapt
    this.fit = fit            // (parts, item) => parts reshaped to this wearer's body (wardrobe/fit.js)
    this.worn = new Map()     // id -> meshes
    this.live = new Map()     // id -> a made piece's own tick() and undo()
    this.off = new Set()      // worn, but opened or lowered for now (show())
    this.busy = Promise.resolve()
    this.base = []            // the character's own meshes, as 'Hoodie' and 'Hoodie/front'
    model.traverse(o => {
      if (!o.isMesh || !o.userData.palette) return
      // a mesh with several materials loads as a group of that name; one with a single material is itself
      const owners = [o.name, o.parent?.name].filter(Boolean)
      this.base.push({ mesh: o, keys: owners.flatMap(n => [n, `${n}/${o.material.name}`]) })
    })
  }
  get meshes() { return [...this.worn.values()].flat() }
  /** Once a frame, after the pose: lets pendants swing. rig: whatever draws this wearer (Motion's rig or a BodyRig). */
  tick(dt, rig) { for (const p of this.live.values()) p.tick?.(dt, rig) }
  inSlot(slot) { return [...this.worn.keys()].find(id => ITEMS[id].slot === slot) }

  /** Put on a list, in slot order. */
  async outfit(ids = []) {
    await Promise.all(ids.map(id => ITEMS[id]?.file && load(ITEMS[id].file))) // download together
    for (const id of [...ids].sort((a, b) => SLOTS.indexOf(ITEMS[a].slot) - SLOTS.indexOf(ITEMS[b].slot))) await this.wear(id)
  }
  /** Put one piece on; whatever was in its slot comes off. Calls run one after another. */
  wear(id) { return this.busy = this.busy.catch(() => {}).then(() => this.#put(id)) }
  async #put(id) {
    const item = ITEMS[id]
    if (!item) throw Error(`No wardrobe piece "${id}"`)
    const parts = item.file ? await load(item.file) : null
    const old = this.inSlot(item.slot)
    if (old) this.#drop(old)
    this.#add(id, parts)
    this.#settle(item.slot)
  }
  remove(id) { return this.busy = this.busy.catch(() => {}).then(() => { if (this.worn.has(id)) { this.#drop(id); this.#settle(ITEMS[id].slot) } }) }
  /** Hide or show a worn piece (jacket off, for a look at the tee) without unloading it. */
  show(id, on) { on ? this.off.delete(id) : this.off.add(id); this.#settle(ITEMS[id].slot) }

  #add(id, parts) {
    const item = ITEMS[id]
    if (item.make) {
      if (!MAKERS[item.make]) throw Error(`${id}: no maker "${item.make}"`)
      parts = MAKERS[item.make](item.spec, this.surfaces(), this)
    } else parts = this.fit(parts, item)
    if (parts.tick || parts.undo) this.live.set(id, parts)
    this.worn.set(id, parts.map(part => {
      // the geometry is shared by everyone wearing the piece, so each wearer adapts a copy
      const geometry = part.geometry.clone()
      const mesh = this.adapt({ geometry, material: part.material, name: part.name })
      mesh.name = part.name; mesh.userData.piece = id
      part.finish?.(mesh)
      mesh.renderOrder = part.material.transparent ? 1 : 0
      this.model.add(mesh)
      return mesh
    }))
  }
  #drop(id) {
    for (const m of this.worn.get(id)) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial?.dispose() }
    this.live.get(id)?.undo?.(); this.live.delete(id)
    this.worn.delete(id); this.off.delete(id)
  }
  /** Visible cloth and skin a made piece can lie on. */
  surfaces() { return [...this.base.map(b => b.mesh), ...this.meshes].filter(m => m.visible) }
  #settle(slot) {
    // a jacket that is off for now still replaces the base hoodie
    const hidden = new Set([...this.worn.keys()].flatMap(id => [...(ITEMS[id].hides || []), ...(ITEMS[id].slot === 'neck' ? ['Chain'] : [])]))
    for (const { mesh, keys } of this.base) mesh.visible = !keys.some(k => hidden.has(k))
    for (const [id, meshes] of this.worn) for (const m of meshes) m.visible = !this.off.has(id)
    // a chain lies on the clothes, so it is made again when they change
    const neck = this.inSlot('neck')
    if (neck && ITEMS[neck].make && (slot === 'top' || slot === 'outer')) {
      const off = this.off.has(neck)
      this.#drop(neck); this.#add(neck)
      if (off) { this.off.add(neck); for (const m of this.worn.get(neck)) m.visible = false }
    }
  }
}
