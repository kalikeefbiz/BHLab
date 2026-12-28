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
import { chain, watch, cap, peaked, set, sway } from './makers.js'
import { gold } from './metal.js'
import { cloth, opening } from './cloth.js'

/** Pieces built in code: name -> (spec, surfaces, closet) => SkinnedMesh-like list ({geometry, material, name}). */
export const MAKERS = { chain, watch, cap, peaked, set }
// A part may also have finish(mesh), called once it is adapted. The list may have tick(dt, rig) for things that
// swing, and undo() for changes it made to the wearer (a cap flattens hair).

// What a phone holds. A piece nobody wears any more keeps its pictures for a while, in case it goes back on;
// past SPARE of them the oldest is let go and is read from the browser's own cache next time.
const SPARE = 3
const wearers = new Map(), spare = []    // file -> how many wear it; files nobody wears, oldest first
function keep(file, n) {
  const now = (wearers.get(file) || 0) + n
  wearers.set(file, now)
  if (spare.includes(file)) spare.splice(spare.indexOf(file), 1)
  if (now > 0) return
  spare.push(file)
  while (spare.length > SPARE) {
    const old = spare.shift(), parts = cache.get(old)
    cache.delete(old)
    parts?.then(list => list.forEach(({ geometry, material: m }) => {
      geometry.dispose(); m.dispose()
      if (m.name !== 'jewel-gold') for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) if (t) { t.dispose(); t.source.data?.close?.() }
    }), () => {})
  }
}

const files = import.meta.glob('./*.glb', { query: '?url', import: 'default', eager: true })
const cache = new Map()
const joint = Object.fromEntries(names.map((n, i) => [n.replace('.', ''), i]))

/** The piece's meshes, with their joints renumbered to the rig's order. */
async function load(file) {
  if (!cache.has(file)) cache.set(file, new GLTFLoader().loadAsync(files['./' + file]).then(({ scene }) => {
    const parts = []
    scene.traverse(o => { if (o.isSkinnedMesh) parts.push(o) })
    for (const p of parts) if (p.material.name === 'jewel-gold') p.material = gold(); else if (p.material.name === 'jewel-steel') p.material = gold('#b4b7bd')
    for (const { name, skeleton, geometry } of parts) {
      const map = skeleton.bones.map(b => joint[b.name.replace('.', '')])
      if (map.some(i => i === undefined)) throw Error(`${file} ${name}: joints are not Astra's`)
      const J = geometry.attributes.skinIndex
      if (map.some((j, i) => j !== i)) for (let i = 0; i < J.count; i++) for (let k = 0; k < 4; k++) J.setComponent(i, k, map[J.getComponent(i, k)])
    }
    return parts
  }).catch(e => { cache.delete(file); throw e }))     // a dropped connection must not lock a piece out
  return cache.get(file)
}

// Skin pieces are painted around this grey (tools/wardrobe/pieces.py), as linear light.
const GREY = ((186 / 255 + 0.055) / 1.055) ** 2.4

const NECK = (x, y) => y > 1.47 && y < 1.53

/** Average colour (linear) a mesh shows on the vertices that pass `pick`, read from its own texture. skin: leave out what can't be skin. */
function tone(mesh, pick = () => true, skin = false) {
  const { map, color } = mesh.material, { position: P, uv } = mesh.geometry.attributes, sum = [0, 0, 0]
  if (!map?.image || !uv) return color.toArray()
  const c = document.createElement('canvas'), w = c.width = 512, h = c.height = Math.round(512 * map.image.height / map.image.width)
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(map.image, 0, 0, w, h)
  const px = ctx.getImageData(0, 0, w, h).data, seen = []
  for (let i = 0; i < P.count; i++) {
    if (!pick(P.getX(i), P.getY(i), P.getZ(i))) continue
    const x = Math.min(w - 1, Math.max(0, uv.getX(i) * w | 0)), y = Math.min(h - 1, Math.max(0, uv.getY(i) * h | 0)), k = 4 * (y * w + x)
    if (skin && px[k + 2] > px[k + 1]) continue // bluer than green is cloth that stained the scan, never skin
    seen.push([px[k], px[k + 1], px[k + 2]])
  }
  if (!seen.length) return null
  // the middle half by brightness: leaves out nails, creases, stubble and stray texels
  seen.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])
  const mid = seen.slice(seen.length >> 2, Math.max(1, seen.length - (seen.length >> 2)))
  for (const v of mid) v.forEach((n, i) => { n /= 255; sum[i] += n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4 })
  return sum.map((v, i) => v / mid.length * color.toArray()[i])
}

export class Closet {
  /**
   * swap: this wearer changes clothes (the player). The clothes in their model are left out, a piece
   * can be some of its meshes (`own` in items.js), pieces can be dyed, and layers are kept in order, so any mix the rules allow can be worn.
   */
  constructor(model, adapt, { fit = parts => parts, swap = false } = {}) {
    this.model = model; this.adapt = adapt; this.swap = swap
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
    this.dyes = new Map()     // id -> how it is dyed, or null
    if (swap) for (const [id, item] of Object.entries(ITEMS)) if (item.own) for (const mesh of this.#own(id)) cloth(mesh, item)
    if (swap) this.#oneSkin()
  }
  /** Hands, arms and neck come from three sources. With bare arms they are seen together, so match them to the neck. */
  #oneSkin() {
    const find = re => this.base.find(b => b.keys.some(k => re.test(k)))?.mesh
    const neck = find(/Head.*\/.*skin/i), want = neck && tone(neck, NECK, true)
    if (neck) cloth(neck, { slot: 'throat' })
    if (want) for (const re of [/^Hands.*\/skin$/i, /^Base\/tee$/]) {
      // hands are judged by the wrist: palms are paler, knuckles darker
      const mesh = find(re), is = mesh && tone(mesh, re.source.includes('Hands') ? (x, y) => y > 0.925 : undefined)
      if (!is) continue
      want.forEach((w, k) => { mesh.material.color[['r', 'g', 'b'][k]] *= Math.min(1.5, Math.max(0.5, w / is[k])) })
    }
  }
  /** How far a platform sole lifts them off the ground, in metres on A01. */
  get raised() { return ITEMS[this.inSlot('feet')]?.raise || 0 }
  get meshes() { return [...this.worn.values()].flat() }
  /** Once a frame, after the pose: lets pendants swing. rig: whatever draws this wearer (Motion's rig or a BodyRig). */
  tick(dt, rig) { for (const p of this.live.values()) p.tick?.(dt, rig) }
  inSlot(slot) { return [...this.worn.keys()].find(id => ITEMS[id].slot === slot) }

  /** Put on a list, in slot order. */
  async outfit(ids = []) {
    await Promise.all(ids.map(id => ITEMS[id]?.file && load(ITEMS[id].file))) // download together
    for (const id of [...ids].sort((a, b) => SLOTS.indexOf(ITEMS[a].slot) - SLOTS.indexOf(ITEMS[b].slot))) await this.wear(id)
  }
  /**
   * Change into exactly these pieces: [{ id, dye, lift }], one per slot (rack.js works the list out). Everything is
   * loaded first and then changed in one go, so nobody is ever seen half dressed. If something cannot be
   * loaded, the clothes stay as they were and this rejects. A newer call replaces one still loading: that one
   * resolves false.
   */
  async change(list) {
    const turn = this.turn = (this.turn || 0) + 1
    // hold on to what is coming, or taking something off could let it go again
    const files = list.filter(({ id }) => ITEMS[id].file && !this.worn.has(id)).map(({ id }) => ITEMS[id].file)
    for (const f of files) keep(f, 1)
    try {
      const got = new Map(await Promise.all(files.map(async f => [f, await load(f)])))
      const done = await (this.busy = this.busy.catch(() => {}).then(() => {
        if (turn !== this.turn) return false
        const want = new Set(list.map(p => p.id)), touched = new Set()
        const add = list.map(p => p.id).filter(id => !this.worn.has(id)).sort((a, b) => SLOTS.indexOf(ITEMS[a].slot) - SLOTS.indexOf(ITEMS[b].slot))
        for (const id of add) if (ITEMS[id].file && !got.has(ITEMS[id].file)) return null   // came off while we waited
        for (const id of [...this.worn.keys()]) if (!want.has(id)) { touched.add(ITEMS[id].slot); this.#drop(id) }
        this.off.clear()
        for (const id of add) {
          touched.add(ITEMS[id].slot)
          if (ITEMS[id].make) this.#show()              // it is laid on what is really there
          this.#add(id, got.get(ITEMS[id].file))
        }
        for (const { id, dye = null, lift } of list) {
          this.dye(id, dye)
          for (const mesh of this.#drawn(id)) mesh.userData.lift(lift)
        }
        this.#settle([...touched].find(s => s === 'top' || s === 'outer'), add.some(id => ITEMS[id].slot === 'neck'))
        return true
      }))
      return done === null ? this.change(list) : done
    } finally { for (const f of files) keep(f, -1) }
  }
  /** Colour a worn piece: { colour, on, key } (rack.js), or null for the colour it was made in. */
  dye(id, dye) {
    this.dyes.set(id, dye)
    for (const mesh of this.#drawn(id)) mesh.userData.dye?.(dye, tone)
  }
  #drawn(id) { return ITEMS[id].own ? this.#own(id) : this.worn.get(id) || [] }
  /** The wearer's own meshes that a piece stands for. */
  #own(id) { return this.base.filter(b => b.keys.some(k => ITEMS[id].own.includes(k))).map(b => b.mesh) }

  /** Put one piece on; whatever was in its slot comes off. Calls run one after another. */
  wear(id) { return this.busy = this.busy.catch(() => {}).then(() => this.#put(id)) }
  async #put(id) {
    const item = ITEMS[id]
    if (!item) throw Error(`No wardrobe piece "${id}"`)
    if (item.file) keep(item.file, 1)
    try {
      const parts = item.file ? await load(item.file) : null, old = this.inSlot(item.slot)
      if (old) this.#drop(old)
      this.#add(id, parts)
    } finally { if (item.file) keep(item.file, -1) }
    this.#settle(item.slot)
  }
  remove(id) { return this.busy = this.busy.catch(() => {}).then(() => { if (this.worn.has(id)) { this.#drop(id); this.#settle(ITEMS[id].slot) } }) }
  /** Hide or show a worn piece (jacket off, for a look at the tee) without unloading it. */
  show(id, on) { on ? this.off.delete(id) : this.off.add(id); this.#settle(ITEMS[id].slot) }

  #add(id, parts) {
    const item = ITEMS[id]
    if (item.file) keep(item.file, 1)
    if (item.own) parts = []
    else if (item.make) {
      if (!MAKERS[item.make]) throw Error(`${id}: no maker "${item.make}"`)
      parts = MAKERS[item.make](item.spec, this.surfaces(), this)
    } else parts = this.fit(parts, item)
    if (item.swing) parts = sway(parts, item.swing)
    if (parts.tick || parts.undo) this.live.set(id, parts)
    this.worn.set(id, parts.map(part => {
      // the geometry is shared by everyone wearing the piece, so each wearer adapts a copy
      const geometry = part.geometry.clone()
      const mesh = this.adapt({ geometry, material: part.material, name: part.name })
      // tools/wardrobe packs the correctives the way deform.js draws them, a fifth of the size of morph targets
      for (let k = 0; k < 4; k++) if (geometry.attributes['_correct' + k]) {
        geometry.setAttribute('correct' + k, geometry.attributes['_correct' + k]); geometry.deleteAttribute('_correct' + k)
      }
      if (this.swap || item.slot === 'top' || item.slot === 'outer') cloth(mesh, item)
      if (item.skin || part.name === 'Skin') this.#complexion(mesh)
      mesh.name = part.name; mesh.userData.piece = id
      part.finish?.(mesh)
      mesh.renderOrder = part.material.transparent ? 1 : 0
      this.model.add(mesh)
      return mesh
    }))
  }
  /** Tint a skin piece: the hands' tone along the arms, easing into the neck's at the collar. */
  #complexion(mesh) {
    const find = re => this.base.find(b => b.keys.some(k => re.test(k)))?.mesh
    // someone who changes clothes shows these arms one minute and their own the next: match those
    const hands = (this.swap && find(/^Base\/tee$/)) || find(/^Hands.*\/skin$/i), head = find(/Head.*\/.*skin/i)
    // the hand is judged at the wrist, where the two meet: palms and knuckles are other colours
    const h = (hands && ((!this.swap && tone(hands, (x, y) => y > 0.925)) || tone(hands))) || [0.2, 0.1, 0.06]
    const n = (head && tone(head, NECK, true)) || h
    const P = mesh.geometry.attributes.position, C = new Float32Array(3 * P.count)
    for (let i = 0; i < P.count; i++) {
      const u = P.getY(i) < 1 ? 1 : Math.min(1, Math.max(0, (Math.abs(P.getX(i)) - 0.07) / 0.13)), w = u * u * (3 - 2 * u)
      for (let k = 0; k < 3; k++) C[3 * i + k] = (n[k] * (1 - w) + h[k] * w) / GREY
    }
    mesh.geometry.setAttribute('color', new T.BufferAttribute(C, 3))
    mesh.material.vertexColors = true
  }
  /** Loose trousers are worn with no legs of the base suit inside them, or its shins come through when a knee bends. */
  #legless(mesh, on) {
    const g = mesh.geometry, all = g.userData.whole ||= g.index
    if (on && !g.userData.upper) {
      const P = g.attributes.position, keep = []
      for (let i = 0; i < all.count; i += 3) { const t = [0, 1, 2].map(k => all.getX(i + k)); if (Math.max(...t.map(v => P.getY(v))) > 0.9) keep.push(...t) }
      g.userData.upper = new T.BufferAttribute(new all.array.constructor(keep), 1)
    }
    g.setIndex(on ? g.userData.upper : all)
  }
  #drop(id) {
    for (const m of this.worn.get(id)) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial?.dispose() }
    this.live.get(id)?.undo?.(); this.live.delete(id)
    this.worn.delete(id); this.off.delete(id)
    if (ITEMS[id].own) this.dye(id, null)
    this.dyes.delete(id)
    if (ITEMS[id].file) keep(ITEMS[id].file, -1)
  }
  /** Visible cloth and skin a made piece can lie on. */
  surfaces() { return [...this.base.map(b => b.mesh), ...this.meshes].filter(m => m.visible) }
  /** Show what is worn and hide what it covers or replaces. */
  #show() {
    // a jacket that is off for now still replaces the base hoodie
    const hidden = new Set([...this.worn.keys()].flatMap(id => [...(ITEMS[id].hides || []), ...(ITEMS[id].slot === 'neck' ? ['Chain'] : [])]))
    // someone who changes clothes never shows the ones baked into the model, or their lining
    if (this.swap) for (const k of ['Hoodie', 'Crewneck', 'Denim', 'LowTops', 'Chain', 'Base/thread']) hidden.add(k)
    // someone who changes clothes wears their own only when they are chosen too
    const own = new Set()
    if (this.swap) for (const [id, item] of Object.entries(ITEMS)) if (item.own) for (const k of item.own) { hidden.add(k); if (this.worn.has(id) && !this.off.has(id)) own.add(k) }
    const legs = this.inSlot('legs'), draped = legs && ITEMS[legs].file
    for (const { mesh, keys } of this.base) {
      mesh.visible = keys.some(k => own.has(k)) || !keys.some(k => hidden.has(k))
      if (keys.includes('Base/thread')) this.#legless(mesh, draped)
    }
    for (const [id, meshes] of this.worn) for (const m of meshes) m.visible = !this.off.has(id)
  }
  #settle(slot, fresh = false) {
    this.#show()
    const outer = this.inSlot('outer'), rows = outer && !this.off.has(outer) && !ITEMS[outer].vest ? opening(this.#drawn(outer), ITEMS[outer].crop) : null
    // the tee under a jacket: a piece, or for somebody in fixed clothes the one that came with the model
    if (!this.swap) {
      const tee = this.base.filter(b => b.keys.includes('Crewneck')).map(b => b.mesh)
      if (outer) for (const mesh of tee) cloth(mesh, { slot: 'top' })
      for (const mesh of [...tee, ...(this.worn.get(this.inSlot('top')) || [])]) mesh.userData.under?.(rows, 0.06)   // cut for each other, so it can go in deeper
    } else {
      for (const id of this.worn.keys()) if (ITEMS[id].slot === 'top' || (ITEMS[id].slot === 'ink' && ITEMS[id].file)) for (const mesh of this.#drawn(id)) mesh.userData.under(rows)
    }
    // a chain lies on the clothes, so it is made again when they change
    const neck = this.inSlot('neck'), dye = this.dyes.get(neck)
    if (neck && !fresh && ITEMS[neck].make && (slot === 'top' || slot === 'outer')) {
      const off = this.off.has(neck)
      this.#drop(neck); this.#add(neck)
      if (dye) this.dye(neck, dye)
      if (off) { this.off.add(neck); for (const m of this.worn.get(neck)) m.visible = false }
    }
    // the parts of it a jacket covers would come through where the jacket sits tight
    if (neck && this.swap) for (const m of this.worn.get(neck)) m.userData.under(outer && !ITEMS[outer].closed ? rows : null, 0, true)
  }
}
