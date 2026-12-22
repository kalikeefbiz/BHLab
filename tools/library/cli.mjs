// The library's front door for agents. See docs/LIBRARY.md.
//   npm run library -- list
//   npm run library -- add-move <file.fbx|glb|bvh> --id lean-wall --name "Lean on a wall" --source "..." [--clip Name] [--loop] [--in-place] [--facing 180]
//   npm run library -- check [move id]
//   npm run library -- approve <id> --by Keith --date 2026-12-22 --note "what he said"
//   npm run library -- review <id>                      (back in review, for example after the file changed)
//   npm run library -- needs-changes <id> --note "what is wrong"
import { mkdirSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { encode } from '../../library/clip.js'
import { load, save, find, hash, problems, KINDS, ROOT } from './registry.mjs'
import { readSource } from './source.mjs'
import { retarget } from './retarget.mjs'
import { check, report } from './check.mjs'

const { values: o, positionals: [command, target] } = parseArgs({
  allowPositionals: true,
  options: { id: { type: 'string' }, name: { type: 'string' }, source: { type: 'string' }, credit: { type: 'string' }, clip: { type: 'string' },
    note: { type: 'string' }, by: { type: 'string' }, date: { type: 'string' }, facing: { type: 'string', default: '0' },
    loop: { type: 'boolean', default: false }, 'in-place': { type: 'boolean', default: false } },
})
const need = (...keys) => { for (const k of keys) if (!o[k]) throw Error(`${command} needs --${k}`) }

const commands = {
  list() {
    const lib = load()
    for (const kind of KINDS) for (const a of lib[kind]) console.log(`${a.status.padEnd(14)} ${kind.padEnd(11)} ${a.id.padEnd(22)} ${a.name}`)
  },
  async 'add-move'() {
    need('id', 'name', 'source')
    const lib = load(), old = lib.moves.find((m) => m.id === o.id)
    const source = await readSource(target, o.clip)
    const { frames, fps, alias, missing } = retarget(source, { inPlace: o['in-place'], facing: (+o.facing * Math.PI) / 180 })
    const file = `public/library/moves/${o.id}.json`
    const clip = encode({ id: o.id, fps, loop: o.loop, frames })
    const measured = check(clip)
    if (report(measured)) throw Error(`${o.id} breaks a hard limit, so nothing was saved. If it came from an FBX, export it again with keyframe reduction off.`)
    mkdirSync(new URL('public/library/moves/', ROOT), { recursive: true })
    writeFileSync(new URL(file, ROOT), JSON.stringify(clip) + '\n')
    const row = { id: o.id, name: o.name, status: 'in-review', file, source: o.source, ...(measured.speed && { speed: +measured.speed.toFixed(2) }), ...(o.credit && { credit: o.credit }) }
    if (old) lib.moves[lib.moves.indexOf(old)] = row
    else lib.moves.push(row)
    save(lib)
    console.log(`${o.id}: ${frames.length} frames from a ${alias} skeleton, in review.${missing.length ? ` Not in the source, left at rest: ${missing.join(', ')}.` : ''}`)
  },
  check() {
    const bad = load().moves.filter((m) => m.file && (!target || m.id === target)).filter((m) => report(check(m)))
    if (bad.length) process.exitCode = 1
  },
  approve() {
    need('by', 'date', 'note')
    const lib = load(), { kind, asset } = find(lib, target)
    if (kind === 'moves' && asset.file && report(check(asset))) throw Error(`${target} breaks a hard limit. Fix it before it is approved.`)
    asset.status = 'approved'
    delete asset.note
    asset.approval = { by: o.by, date: o.date, note: o.note, ...(asset.file && { hash: hash(asset.file) }) }
    save(lib)
  },
  review() {
    const lib = load(), { asset } = find(lib, target)
    asset.status = 'in-review'
    delete asset.approval
    if (o.note) asset.note = o.note
    save(lib)
  },
  'needs-changes'() {
    need('note')
    const lib = load(), { asset } = find(lib, target)
    asset.status = 'needs-changes'
    asset.note = o.note
    delete asset.approval
    save(lib)
  },
}
if (!commands[command]) throw Error(`Commands: ${Object.keys(commands).join(', ')}`)
await commands[command]()
const wrong = problems(load())
if (wrong.length) { console.error(wrong.join('\n')); process.exitCode = 1 }
