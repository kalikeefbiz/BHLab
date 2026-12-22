// Build the female base (F01) from Astra's body and MC 03's garments.
//   female/F01-body.glb  Astra's A01 body (field density), female shaping, muscle lines softened
//   female/F01.glb       MC 03's garments, hands and shoes on the same shaping, with the F01 head and neck
//                        (a blank head: each female character grafts her likeness head onto it, as MC did)
// Usage (from this folder, after npm install): node build.mjs
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {prune} from '@gltf-transform/functions'
import {warpDoc} from './warp.mjs'
import {addBlankHead} from './head.mjs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const here = p => new URL(p, import.meta.url).pathname
const SKIN = [0.33, 0.16, 0.085, 1]   // matches the MC 03 arm and hand texture at the wrist; recolour per character

// 1. the bare body
const A = await io.read(here('../../public/astra/field.glb'))
await warpDoc(A, {smooth: true})
const body = A.getRoot().listMeshes()[0].listPrimitives()[0]
body.getMaterial().setName('Skin').setBaseColorFactor(SKIN).setRoughnessFactor(0.62).setMetallicFactor(0)
await io.write(here('../../female/F01-body.glb'), A)

// 2. the graft base for female characters: MC 03 as delivered (hero/MC-03-original.glb) on the same shaping, old head kept, as
//    build.sh expects (graft2.py takes weights and the neck line from the old head, then deletes it)
const G = await io.read(here('../../hero/MC-03-original.glb'))
await warpDoc(G)
await io.write(here('base/F01-dressed.glb'), G)

// 3. the dressed review body
const D = await io.read(here('../../hero/MC-03-original.glb'))
for (const n of D.getRoot().listNodes()) if (/^(Head|Curls)$/.test(n.getMesh()?.getName() || '')) { n.getMesh().dispose(); n.dispose() }
await warpDoc(D)
const count = addBlankHead(D, A, SKIN)
await D.transform(prune())
await io.write(here('../../female/F01.glb'), D)
console.log('head', count)
