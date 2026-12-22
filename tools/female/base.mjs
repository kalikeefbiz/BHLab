// Build bodies/base.glb: Astra's A01 man in MC 03's clothes with a plain head. The bodies page reshapes
// this one file into every type, so it is the only model the page downloads. Rerun if the base body changes.
// Usage (repo root, after npm install in tools/female): node tools/female/base.mjs
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {prune} from '@gltf-transform/functions'
import {addBlankHead} from './head.mjs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const here = p => new URL(p, import.meta.url).pathname
const A = await io.read(here('../../public/astra/field.glb'))
const D = await io.read(here('../../hero/MC-03-original.glb'))
for (const n of D.getRoot().listNodes()) if (/^(Head|Curls|Studs)$/.test(n.getMesh()?.getName() || '')) { n.getMesh().dispose(); n.dispose() }
const head = addBlankHead(D, A, [0.33, 0.16, 0.085, 1])
await D.transform(prune())
await io.write(here('../../bodies/base.glb'), D)
console.log('wrote bodies/base.glb, head', head)
