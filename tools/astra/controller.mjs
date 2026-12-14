// Single-process timing of a 60 Hz evaluator and pose recorder. No rendering.
// This is a CPU benchmark. It cannot be converted into a displayed frame rate.
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { cpus } from 'node:os'
import { Trial, lapTicks } from '../../character/3/trial.js'
function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b)
  const at = (p) => +sorted[Math.floor(p * sorted.length)].toFixed(4)
  return {
    count: samples.length,
    meanMs: +(sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(4),
    medianMs: at(0.5),
    p95Ms: at(0.95),
    p99Ms: at(0.99),
    maxMs: +sorted.at(-1).toFixed(4),
  }
}
const run = (num, laps) => {
  const cast = Array.from({ length: num }, () => new Trial(laps + 1))
  let checksum = 0
  const samples = []
  const perArea = Array.from({ length: 7 }, () => [])
  while (cast[0].tick < cast[0].total) {
    const start = performance.now()
    for (const t of cast) {
      t.advance()
      const palette = t.actor.rig.skin()
      checksum += palette[4] + palette[6]
    }
    const elapsed = performance.now() - start
    if (cast[0].tick > lapTicks) {
      samples.push(elapsed)
      perArea[cast[0].id].push(elapsed)
    }
  }
  if (!Number.isFinite(checksum)) throw Error('Non-finite controller output')
  return { actors: num, laps, stats: stats(samples), perArea: perArea.map(stats) }
}
const result = {
  node: process.version,
  cpu: cpus()[0]?.model,
  quota: existsSync('/sys/fs/cgroup/cpu.max') ? readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim() : null,
  scope:
    'Synchronous headless ticks including pose ring, scenario changes and palette. One full lap discarded for JIT warm-up. No GPU, DOM or pacing.',
  one: run(1, 3),
  four: run(4, 2),
}
writeFileSync(
  new URL('./controller-validation.json', import.meta.url),
  JSON.stringify(result, null, 2) + '\n',
)
console.log(result.one.stats, result.four.stats)
