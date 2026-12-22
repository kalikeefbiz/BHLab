// Astra's H01 heavy man as a pure point map (the same numbers as tools/female/heavy.mjs), plus its
// lumbar reweighting. Used by the body types and by tools/mc-likeness/heavy-base.mjs.
const bell = (x, c, r) => Math.exp(-(((x - c) / r) ** 2))
export function ramp(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export function shape([x, y, z]) {
  const s = Math.sign(x), u = Math.abs(x)
  const t = (u - .201) * .5 + (1.44 - y) * .866
  const r = (u - .201) * .866 + (y - 1.44) * .5
  const arm = ramp(.15, .226, u) * ramp(-.136, -.075, r) * ramp(1.59, 1.46, y)
  const bulk = .46 * bell(t, .142, .152) + .25 * bell(t, .397, .113)
  const ax = .032 + .866 * r * bulk, ay = .5 * r * bulk, az = z * bulk
  const leg = ramp(1.005, .83, y)
  const thigh = .38 * bell(y, .768, .192) + .20 * bell(y, .342, .13)
  const dx = u - (.113 - .019 * ramp(.08, .94, y))
  const lx = .016 * ramp(0, .06, u) + dx * thigh * ramp(0, .075, u)
  const belly = bell(y, 1.079, .163), chest = bell(y, 1.338, .152)
  const neck = bell(y, 1.535, .087) * ramp(.15, .065, u)
  const front = ramp(-.039, .1, z)
  const flank = .55 * belly + .24 * chest + .23 * bell(y, .89, .119) + .48 * neck
  const depth = (.39 * belly + .19 * chest + .29 * bell(y, .904, .132) + .36 * neck) * z
  const apron = front * belly * ramp(.185, .025, u)
  const bx = leg * lx + (1 - leg) * u * flank
  const bz = leg * (z - .009) * thigh + (1 - leg) * (depth + .118 * apron + .023 * front * chest)
  return [x + s * (arm * ax + (1 - arm) * bx), y + arm * ay - (1 - arm) * .024 * apron, z + arm * az + (1 - arm) * bz]
}
export function reweight(inf, y, z) {
  const core = ramp(.88, .992, y) * ramp(1.24, 1.076, y) * ramp(.01, .11, z)
  const v = inf.map(([name, w]) => [name, w * (name === 'lumbar' ? 1 + .46 * core : name.startsWith('thigh') ? 1 - .48 * core : 1)])
  const sum = v.reduce((a, b) => a + b[1], 0) || 1
  return v.sort((a, b) => b[1] - a[1]).map(([n, w]) => [n, w / sum])
}
