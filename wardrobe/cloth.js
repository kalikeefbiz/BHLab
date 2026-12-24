// How a piece is drawn on somebody who changes clothes: which layer wins where two touch, and its colour.
import * as T from 'three'

// Two pieces that were never cut for each other cross by a few millimetres when he moves. Each layer is drawn as
// if it stood this much nearer the camera (metres; only for deciding what covers what, nothing moves), so the
// outer one covers the crossing. His throat (the head's skin below the jaw) gives way too, so a collar shows whole. It costs nothing and works in any pose and on any body.
const LIFT = { ink: -0.011, feet: -0.019, legs: -0.014, top: 0.001, waist: 0.004, outer: 0.006, neck: 0.008, throat: -0.014 }

// Under an open jacket only the strip in its opening can be seen, so the rest of the top is not drawn: nothing can
// come through the jacket, however he moves. Along the edge it tucks in behind. The opening is read off the jacket itself, in rest pose.
const ROWS = 32, LOW = 0.86, HIGH = 1.50, SEAM = 0.045, YOKE = 0.115
const TRIM = /^(Cords|Tips|thread|silver|zip)$/
/** Half-width of a jacket's opening by height, his left then his right: metres, 9 where there is no jacket.
    crop: the height of the hem of a short jacket, for the top to show whole under it. */
export function opening(meshes, crop = 0) {
  const rows = new Float32Array(2 * ROWS).fill(9), v = [0, 1, 2]
  for (const { geometry: g, material } of meshes) {
    if (TRIM.test(material.name)) continue
    const P = g.attributes.position, I = g.index, n = I ? I.count : P.count
    for (let t = 0; t < n; t += 3) {
      const at = v.map(k => I ? I.getX(t + k) : t + k), y = at.map(i => P.getY(i))
      if (at.some(i => P.getZ(i) < 0.02)) continue
      const x = at.map(i => P.getX(i)), side = x[0] + x[1] + x[2] > 0 ? 0 : 1, edge = Math.max(0, Math.min(...x.map(q => side ? -q : q)))
      const a = Math.floor((Math.min(...y) - LOW) / (HIGH - LOW) * ROWS), b = Math.floor((Math.max(...y) - LOW) / (HIGH - LOW) * ROWS)
      for (let j = Math.max(0, a); j <= Math.min(ROWS - 1, b); j++) rows[side * ROWS + j] = Math.min(rows[side * ROWS + j], edge)
    }
  }
  // a hem hangs unevenly and trousers start above it, so carry the opening straight down from just over the ribbing
  const from = Math.floor((Math.max(1.02, crop + 0.075) - LOW) / (HIGH - LOW) * ROWS)
  for (const side of [0, 1]) for (let j = from - 1; j >= 0; j--) rows[side * ROWS + j] = rows[side * ROWS + from]
  rows.crop = crop ? crop + 0.022 : 0       // from just inside the ribbing
  return rows
}

const linear = hex => new T.Color(hex)

/**
 * Prepare an adapted mesh. Adds mesh.userData.dye({ colour, on, key } or null, tone), mesh.userData.lift(metres at the waist) and
 * mesh.userData.under(opening of the jacket over it, or null; how far in behind its edge the top still shows).
 */
export function cloth(mesh, item) {
  if (mesh.userData.dye) return
  const m = mesh.material, usual = item.depth ?? LIFT[item.slot] ?? 0, u = { lift: { value: usual }, waist: { value: usual }, throat: { value: +(item.slot === 'throat') }, seam: { value: SEAM }, dye: { value: new T.Color(1, 1, 1) }, dyeOn: { value: 0 }, dyeKey: { value: new T.Color() }, dyeKeyed: { value: 0 }, dyeBase: { value: 1 }, dyeSoft: { value: 1 }, dyeReach: { value: 0.2 }, under: { value: 0 }, crop: { value: 0 }, open: { value: new Float32Array(2 * ROWS) } }
  const skinned = m.onBeforeCompile
  m.onBeforeCompile = (shader, renderer) => {
    skinned(shader, renderer)
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
uniform float lift, waist, throat, under, crop, seam, open[${2 * ROWS}];`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
if (under > 0. && under < 2. && position.y < ${HIGH.toFixed(2)}) {
  // go in behind the jacket's edge and hem instead of lying level with them: straight in, or a wrinkled top crumples
  int row = clamp(int(floor((position.y - ${LOW.toFixed(2)}) / ${(HIGH - LOW).toFixed(2)} * ${ROWS}.)), 0, ${ROWS - 1});
  float edge = open[row + (position.x > 0. ? 0 : ${ROWS})];
  bool made = seam > .05;                    // cut for this jacket; anything else goes in sooner and deeper
  float tuck = made ? seam : .028;
  if (edge < 8.) transformed -= normalize(vec3(position.x, 0., position.z + .01)) * (made ? .022 : .036) * smoothstep(1.45, 1.41, position.y) * (crop > 0. ? smoothstep(crop, crop + .05, position.y) : 1.) * (position.z < 0. ? 1. : smoothstep(edge + tuck - .042, edge + tuck - .022, abs(position.x)));
}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 near = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + mix(lift, waist, smoothstep(1.12, 1.04, position.y)) * (throat > 0. ? smoothstep(1.55, 1.51, position.y) : 1.), 1.); gl_Position.z = near.z / near.w * gl_Position.w; }`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 dye, dyeKey; uniform float dyeOn, dyeKeyed, dyeBase, dyeSoft, dyeReach, under, crop, seam, open[${2 * ROWS}]; varying vec3 restPoint;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (under > 0. && restPoint.y > crop && restPoint.y < ${HIGH.toFixed(2)}) {
  // a little inside the jacket's edge, so its own thickness hides where this stops
  int row = int(floor((restPoint.y - ${LOW.toFixed(2)}) / ${(HIGH - LOW).toFixed(2)} * ${ROWS}.));
  if (row < ${ROWS}) {
    float edge = open[max(row, 0) + (restPoint.x > 0. ? 0 : ${ROWS})];
    if (edge < 8. && (restPoint.z < 0. || abs(restPoint.x) > edge + seam)) discard;
  }
}
if (under > 0. && restPoint.y >= ${HIGH.toFixed(2)} && abs(restPoint.x) > ${YOKE.toFixed(3)}) discard;   // the tops of the shoulders`)
      // the new colour takes the old cloth's light and dark (folds, fade, weave) and leaves its own hue
      .replace('#include <color_fragment>', `#include <color_fragment>
if (dyeOn > 0.) {
  const vec3 eye = vec3(.2126, .7152, .0722);
  vec3 was = diffuseColor.rgb;
  float light = dot(was, eye) / dyeBase;
  float take = 1.;
  if (dyeKeyed > 0.) {
    vec3 a = was / (was.r + was.g + was.b + .003), b = dyeKey / (dyeKey.r + dyeKey.g + dyeKey.b);
    take = smoothstep(dyeReach, dyeReach - .11, distance(a, b));
  }
  diffuseColor.rgb = mix(was, dye * min(pow(light, dyeSoft), max(1.7, .16 / dot(dye, eye))), take);   // dark dyes keep the whole of a fade
}`)
  }
  m.customProgramCacheKey = () => 'cloth'
  m.needsUpdate = true
  mesh.userData.lift = (metres = usual) => { u.waist.value = metres }
  // hide: only leave out what the jacket covers, and don't move the rest (a chain)
  mesh.userData.under = (rows, seam = SEAM, hide = false) => { u.under.value = rows ? hide ? 2 : 1 : 0; u.seam.value = seam; if (rows) { u.open.value.set(rows); u.crop.value = rows.crop || 0 } }
  // on: the materials that take the colour (all, if left out). key: only cloth of about this colour takes it, reach: how far off it may be (0.2)
  mesh.userData.dye = (dye, tone) => {
    const takes = dye && (!dye.on || dye.on.includes(m.name))
    u.dyeOn.value = takes ? 1 : 0
    if (!takes) return
    if (!u.ready) {
      const key = dye.key && linear(dye.key), base = key || new T.Color(...(tone(mesh) || [0.5, 0.5, 0.5]))
      if (key) { u.dyeKey.value.copy(key); u.dyeKeyed.value = 1; u.dyeReach.value = dye.reach ?? 0.2 }
      const l = 0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b
      u.dyeBase.value = Math.max(l, 0.002)
      // dark cloth has steep steps between its few dark tones: ease them, or a pale dye turns to noise
      u.dyeSoft.value = l < 0.05 ? 0.45 : 1
      u.ready = true
    }
    u.dye.value.copy(linear(dye.colour))
  }
}
