// The wardrobe's rules, checked on every push: npm run test:wardrobe
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { BufferGeometry, BufferAttribute, HalfFloatType } from 'three'
import { ITEMS, OUTFITS, SLOTS } from '../../wardrobe/items.js'
import { PLACES, RACK, START, inPlace, pieces, put, read, tidy } from '../../wardrobe/rack.js'
import { HOODS, KIT, PEOPLE, lookOf } from '../../wardrobe/gangs.js'
import { makeChain } from '../../wardrobe/chain.js'
import { gold, ice } from '../../wardrobe/metal.js'
import { Surface } from '../../wardrobe/drape.js'
import { FIGURES, TYPES } from '../../bodies/types.js'
import { reshape } from '../../bodies/shape.js'
import { names } from '../../character/3/rig.js'

const at = p => new URL('../../' + p, import.meta.url)
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, KIND = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }

/** A GLB's skinned meshes as plain geometry (no textures, so it runs in node). */
function glb(path) {
  const b = readFileSync(at(path)), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n)
  const read = i => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = KIND[a.componentType], k = SIZE[a.type], step = v.byteStride || k * T.BYTES_PER_ELEMENT, out = new Float32Array(a.count * k), top = a.normalized ? { 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[a.componentType] : 1
    for (let e = 0; e < a.count; e++) { const o = (v.byteOffset || 0) + (a.byteOffset || 0) + e * step, part = new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + k * T.BYTES_PER_ELEMENT)); for (let c = 0; c < k; c++) out[e * k + c] = part[c] / top }
    return new BufferAttribute(out, k)
  }
  return json.nodes.filter(o => o.mesh !== undefined && o.skin !== undefined).flatMap(o => json.meshes[o.mesh].primitives.map(p => {
    const g = new BufferGeometry()
    for (const [k, s] of [['position', 'POSITION'], ['normal', 'NORMAL'], ['skinIndex', 'JOINTS_0'], ['skinWeight', 'WEIGHTS_0']]) g.setAttribute(k, read(p.attributes[s]))
    if (p.indices !== undefined) { const i = read(p.indices); g.setIndex(Array.from(i.array)) }
    return { name: json.meshes[o.mesh].name || o.name, geometry: g, joints: json.skins[o.skin].joints.map(j => json.nodes[j].name) }
  }))
}

const chainsOf = i => i.make === 'chain' ? [i.spec] : i.make === 'set' ? i.spec.filter(([m]) => m === 'chain').map(([, s]) => s) : []

test('every piece has a slot and exists, and every outfit is made of known pieces', () => {
  for (const [id, item] of Object.entries(ITEMS)) {
    assert.ok(SLOTS.includes(item.slot), `${id}: slot ${item.slot}`)
    assert.ok(item.file || item.make || item.own, `${id} has no file, maker or own meshes`)
    if (item.file) assert.ok(existsSync(at('wardrobe/' + item.file)), `${id}: ${item.file} is missing`)
    for (const { pendant } of chainsOf(item)) if (pendant) assert.ok(existsSync(at(`wardrobe/pendants/${pendant.shape}.json`)), `${id}: no pendant outline`)
  }
  for (const [who, ids] of Object.entries(OUTFITS)) {
    for (const id of ids) assert.ok(ITEMS[id], `${who} wears "${id}", which is not in ITEMS`)
    assert.equal(new Set(ids.map(id => ITEMS[id].slot)).size, ids.length, `${who} wears two pieces in one slot`)
  }
})

test('every file piece is on the 68 joints, heaviest weight first', () => {
  for (const file of new Set(Object.values(ITEMS).map(i => i.file).filter(Boolean))) for (const m of glb('wardrobe/' + file)) {
    assert.ok(m.joints.every(j => names.includes(j)), `${file} ${m.name}: unknown joints`)
    const W = m.geometry.attributes.skinWeight
    for (let i = 0; i < W.count; i++) {
      const w = [0, 1, 2, 3].map(k => W.getComponent(i, k))
      assert.ok(Math.abs(w[0] + w[1] + w[2] + w[3] - 1) < 0.01 && w[0] + 1e-3 >= Math.max(...w), `${file} ${m.name} point ${i}: weights ${w}`)
    }
  }
})

test('every chain fits every body: on the chest, not in it, and round the neck', () => {
  const base = glb('bodies/base.glb').filter(m => /Crewneck|Head/.test(m.name))
  for (const type of TYPES) {
    const meshes = base.map(({ name, geometry: g }) => {
      const J = g.attributes.skinIndex, W = g.attributes.skinWeight, r = reshape(type, g.attributes.position.array, g.attributes.normal.array, i => [0, 1, 2, 3].map(k => [names[J.getComponent(i, k)], W.getComponent(i, k)]), /Head/.test(name) ? 'body' : 'tee')
      const o = g.clone(); o.setAttribute('position', new BufferAttribute(r.position, 3)); o.setAttribute('normal', new BufferAttribute(r.normal, 3))
      return { geometry: o, top: /Head/.test(name) ? 1.55 : undefined }
    }), surface = new Surface(meshes)
    for (const [id, item] of Object.entries(ITEMS)) { let triangles = 0; for (const one of chainsOf(item)) {
      const spec = structuredClone(one); if (spec.pendant) spec.pendant.shape = JSON.parse(readFileSync(at(`wardrobe/pendants/${spec.pendant.shape}.json`)))
      const made = makeChain(spec, surface), what = `${id} on ${type.id}`
      assert.ok(made.length > 0.4 && made.length < 1.2, `${what}: ${made.length.toFixed(2)} m long`)
      assert.ok(Math.abs(made.pivot[1] - (1.475 - spec.drop)) < 0.012, `${what}: hangs at ${made.pivot[1].toFixed(3)}`)
      let sunk = 0, count = 0, back = 9
      for (const g of Object.values(made.parts)) {
        const P = g.attributes.position; count += P.count
        for (let i = 0; i < P.count; i++) { const p = [P.getX(i), P.getY(i), P.getZ(i)]; assert.ok(p.every(Number.isFinite), what); if (surface.test(p).gap < -0.004) sunk++; back = Math.min(back, p[2]) }
      }
      assert.ok(sunk / count < 0.03, `${what}: ${(sunk / count * 100).toFixed(1)}% is inside the body`)
      assert.ok(back < -0.03, `${what} does not reach round the neck`)
      triangles += made.triangles
      assert.ok(triangles < 24000, `${what}: ${triangles} triangles`)
    } }
  }
})

test('metal reflects its studio on an iPhone, which cannot blend full-float textures', () => {
  for (const m of [gold(), ice()]) assert.equal(m.envMap.type, HalfFloatType)
})

/** Every choice for a slot: each piece in each colour, and nothing where that is allowed. */
const choices = place => [...(PLACES[place].must ? [] : [null]), ...inPlace(place).flatMap(id => [id, ...Object.keys(RACK[id].colours || {}).map(c => `${id}:${c}`)])]

test('everything on the rack exists, has a picture, and can be dyed the colours it offers', () => {
  for (const [id, r] of Object.entries(RACK)) {
    assert.ok(ITEMS[id], `${id} is on the rack but not in ITEMS`)
    assert.ok(PLACES[ITEMS[id].slot], `${id}: players have no ${ITEMS[id].slot} slot`)
    assert.ok(r.name && r.colour, `${id} needs a name and its own colour`)
    assert.ok(existsSync(at(`closet/thumbs/${id}.webp`)), `${id} has no picture: node tools/wardrobe/thumbs.mjs ${id}`)
    assert.ok(!r.colours || r.dye, `${id} offers colours but does not say what takes them (dye)`)
    for (const skin of [r.bare, r.covered]) assert.ok(!skin || ITEMS[skin]?.slot === 'ink', `${id}: ${skin} is not a skin piece`)
    if (ITEMS[id].slot === 'top') assert.ok(r.bare, `${id}: say which skin shows with it (bare)`)
  }
})

test('any choice from any slot gives a look that can be worn, saved and read back', () => {
  const looks = [START, { ...START, outer: null, top: 'canon-hoodie' }, { ...START, legs: 'joker-cargos', waist: 'joker-bandana' }]
  for (const from of looks) for (const place in PLACES) for (const ref of choices(place)) {
    const { look, notes } = put(from, place, ref), what = `${ref} in ${place}`
    assert.equal(look[place], ref, `${what}: what he picked is what he gets`)
    assert.deepEqual(tidy(JSON.parse(JSON.stringify(look))), look, `${what}: saves and loads`)
    for (const other in PLACES) if (other !== place && look[other] !== from[other]) assert.ok(notes.length, `${what} changed ${other} without telling the player`)
    const worn = pieces(look), slots = worn.map(p => ITEMS[p.id].slot)
    assert.equal(new Set(slots).size, slots.length, `${what}: two pieces in one slot`)
    for (const must of ['top', 'legs', 'feet', 'ink']) assert.ok(slots.includes(must), `${what}: no ${must}`)
    assert.ok(!(look.outer && RACK[read(look.top).id].thick), `${what}: a thick top under a jacket`)
  }
  assert.throws(() => put(START, 'legs', null)); assert.throws(() => put(START, 'legs', 'mc-tee')); assert.throws(() => put(START, 'top', 'mc-tee:plaid'))
})

test('a broken save, or clothes he does not own, never leave him undressed', () => {
  for (const bad of [null, {}, { legs: null }, { top: 'gone', legs: 7, feet: 'mega-shoes:plaid', outer: 'constructor' }]) assert.ok(pieces(tidy(bad)).length >= 4)
  const owned = ['mc-tee', 'mc-jeans', 'mega-shoes']
  assert.deepEqual(tidy({ ...START, top: 'joker-tank', neck: 'cuban-iced' }, owned), { ...START, top: 'mc-tee', outer: null, neck: null })
})

test('pieces stay light enough for a phone', () => {
  const size = b => { // width and height of a PNG or JPEG
    if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)]
    for (let i = 2; i < b.length;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2) }
  }
  for (const file of new Set(Object.values(ITEMS).map(i => i.file).filter(Boolean))) {
    const b = readFileSync(at('wardrobe/' + file)), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n)
    assert.ok(b.length < 2.2e6, `${file}: ${(b.length / 1e6).toFixed(1)} MB`)
    const triangles = json.meshes.flatMap(m => m.primitives).reduce((s, p) => s + json.accessors[p.indices].count / 3, 0)
    assert.ok(triangles <= 24000, `${file}: ${triangles} triangles`)
    for (const m of json.materials || []) for (const [t, max] of [[m.pbrMetallicRoughness?.baseColorTexture, 2048], [m.normalTexture, 1024]]) if (t) {
      const v = json.bufferViews[json.images[json.textures[t.index].source].bufferView], o = v.byteOffset || 0, [w, h] = size(bin.subarray(o, o + v.byteLength))
      assert.ok(Math.max(w, h) <= max, `${file} ${m.name}: a ${w} x ${h} picture, at most ${max}`)
    }
  }
})

test('every gang member can wear his look in every hood', () => {
  for (const id in PEOPLE) {
    assert.ok(FIGURES[id], `${id} has no figure in bodies/types.js`)
    if (PEOPLE[id].gang === null) { // not in a gang: no hood colours, and the page says who it is
      assert.ok(PEOPLE[id].who && !Object.values(PEOPLE[id].look).some(r => r?.endsWith(':hood')), `${id} is in no gang`)
      assert.ok(pieces(lookOf(id)).length && existsSync(at(`gang/people/${PEOPLE[id].model || id}.glb`)), `${id} has no clothes or no model`)
      continue
    }
    assert.ok(HOODS[PEOPLE[id].gang], `${id}: no such hood`)
    assert.ok(Object.values(PEOPLE[id].look).some(r => r?.endsWith(':hood')), `${id} wears nothing in his hood's colour`)
    assert.ok(existsSync(at(`gang/people/${id}.glb`)), `${id} has no model`)
    for (const hood in HOODS) {
      const worn = Object.values(lookOf(id, hood)).filter(Boolean), made = pieces(lookOf(id, hood))
      assert.equal(made.filter(p => ITEMS[p.id].slot !== 'ink').length, worn.length, `${id} loses a piece in ${hood}`)
      worn.forEach(ref => { if (ref.endsWith(':' + hood)) assert.ok(made.some(p => p.dye?.colour === HOODS[hood].cloth), `${ref} is not dyed`) })
    }
  }
  for (const id of Object.values(KIT).flat()) assert.ok(ITEMS[id], `${id} is not in the wardrobe`)
})
