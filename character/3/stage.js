import { heavy, tissue } from './profile.js'
import * as T from 'three'
import { PixelBudget } from './budget.js'
import { SoleProbe } from './balance.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { V, sides, suffix, damp, clamp, names, parent, rot } from './rig.js'
import { loadBody } from './skin.js'
import { props } from './grip.js'

function mesh(g, m, p = V(), group) {
  const obj = new T.Mesh(g, m)
  obj.position.copy(p)
  group?.add(obj)
  return obj
}
const basic = (color, o) => new T.MeshBasicMaterial({ color, ...o })
const matte = (color, o) => new T.MeshStandardMaterial({ color, roughness: 0.57, metalness: 0.18, ...o })
function texture(draw, size = 1024, h = size) {
  const c = document.createElement('canvas')
  c.width = size
  c.height = h
  draw(c.getContext('2d'), size, h)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
function ground(scene) {
  const m = new T.MeshLambertMaterial({ color: 0xffffff })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 wp;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n wp=(modelMatrix*vec4(position,1.)).xyz;',
      )
    shader.fragmentShader =
      'varying vec3 wp;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      vec2 p=wp.xz;
      vec2 cell=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.00001));
      float grid=1.-smoothstep(.14,.89,min(cell.x,cell.y));
      float crosshair=(1.-step(.032,max(abs(fract(p.x-.5)-.5),abs(fract(p.y-.5)-.5))));
      float dist=length(p);
      float grain=fract(sin(dot(floor(p*580.),vec2(47.1,91.7)))*15653.53);
      vec3 tile=mix(vec3(.052,.068,.087),vec3(.007,.012,.017),smoothstep(.4,7.,dist));
      tile+=grid*(.014+.056*crosshair)+.005*(grain-.5);
      tile+=.016*exp(-abs(p.x-3.8)*2.)+.018*exp(-abs(p.x+3.8)*2.);
      diffuseColor.rgb=tile;
    `,
      )
  }
  const floor = mesh(new T.CircleGeometry(13, 128), m, V(), scene)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const survey = texture(
    (c, n) => {
      c.translate(n / 2, n / 2)
      c.scale(n / 2048, n / 2048)
      c.strokeStyle = '#eef2f3'
      c.lineWidth = 3.5
      function arc(r, a = 0, b = Math.PI * 2) {
        c.beginPath()
        c.arc(0, 0, r, a, b)
        c.stroke()
      }
      c.globalAlpha = 0.68
      arc(829)
      c.globalAlpha = 0.39
      arc(917)
      for (let i = 0; i < 144; i++) {
        c.rotate(Math.PI / 72)
        const major = i % 12 === 0
        c.globalAlpha = major ? 0.9 : 0.44
        c.fillStyle = major ? '#ffbf60' : '#c9d1d7'
        c.fillRect(-1.5, 844, major ? 7 : 3, major ? 55 : i % 3 ? 14 : 27)
      }
      c.lineWidth = 6
      c.globalAlpha = 0.76
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI * 0.5)
        arc(829, -0.082, 0.082)
        c.fillStyle = '#ffbd64'
        c.beginPath()
        c.moveTo(-13, 944)
        c.lineTo(0, 923)
        c.lineTo(13, 944)
        c.fill()
      }
    },
    matchMedia('(pointer: coarse)').matches || innerWidth < 920 ? 1024 : 2048,
  )
  const decal = mesh(
    new T.PlaneGeometry(2.61, 2.61),
    basic(0xffffff, { map: survey, transparent: true, opacity: 0.92, depthWrite: false }),
    V(0, 0.002, 0),
    scene,
  )
  decal.rotation.x = -Math.PI / 2
  return { floor, decal }
}
function walls(scene) {
  // One seamless repeat per bay. Luminous vertical strips feather out at the floor.
  const panels = texture(
    (c, w, h) => {
      let grad = c.createLinearGradient(0, 0, 0, h)
      for (const [k, color] of [
        [0, '#101419'],
        [0.37, '#171e25'],
        [0.78, '#313e49'],
        [0.94, '#202a34'],
        [1, '#141b23'],
      ])
        grad.addColorStop(k, color)
      c.fillStyle = grad
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 8; i++) {
        c.fillStyle = '#0b141c77'
        c.fillRect((i * w) / 8, 0, 2, h)
        c.fillStyle = '#deecff15'
        c.fillRect((i * w) / 8 + 2, 0, 2, h)
      }
      for (const y of [h * 0.48, h * 0.93, h * 0.965]) {
        c.fillStyle = '#0b101766'
        c.fillRect(0, y, w, 3)
        c.fillStyle = '#dcefff20'
        c.fillRect(0, y + 3, w, 2)
      }
      c.fillStyle = '#151e27'
      c.fillRect(0, 0, 63, h)
      c.fillStyle = '#0c1117'
      c.fillRect(9, 0, 27, h)
      c.shadowBlur = 52
      c.shadowColor = '#d3e6ff'
      c.fillStyle = '#cfdfeb'
      c.fillRect(26, h * 0.12, 9, h * 0.77)
      c.fillRect(26, h * 0.12, 9, h * 0.77)
      c.shadowBlur = 0
      c.fillStyle = '#657682'
      c.fillRect(62, 0, 3, h)
      c.fillStyle = '#111922'
      c.fillRect(0, h * 0.981, w, h * 0.019)
      c.fillStyle = '#b6c9d7'
      c.fillRect(87, h * 0.974, w - 103, 3)
    },
    1024,
    1024,
  )
  panels.wrapS = T.RepeatWrapping
  panels.repeat.x = 10
  const wall = mesh(
    new T.CylinderGeometry(11, 11, 7, 160, 1, true),
    basic(0xffffff, { side: T.BackSide, map: panels }),
    V(0, 3.49, 0),
    scene,
  )
  wall.rotation.y = 0.415
  return wall
}
function objectGroup(shape) {
  const g = new T.Group()
  const amber = matte(0xf5a43c),
    rubber = matte(0x222b32),
    silver = matte(0xc1cbd0)
  for (const s of shape.span ? sides : [0]) {
    const x = (s * shape.span) / 2
    mesh(new T.CylinderGeometry(shape.radius, shape.radius, shape.height, 28), amber, V(x, 0, 0), g)
    for (const k of sides) {
      mesh(
        new T.CylinderGeometry(shape.radius + 0.003, shape.radius + 0.003, 0.018, 28),
        rubber,
        V(x, k * (shape.height * 0.5 - 0.009), 0),
        g,
      )
      if (shape.span)
        mesh(
          new RoundedBoxGeometry(0.094, 0.025, 0.034, 2, 0.005),
          silver,
          V(x - s * 0.044, k * (shape.height * 0.5 - 0.012), 0),
          g,
        )
    }
  }
  if (shape.span) {
    const w = shape.span - 0.158
    mesh(new RoundedBoxGeometry(w, shape.height + 0.016, 0.132, 3, 0.012), rubber, V(), g)
    mesh(new RoundedBoxGeometry(w + 0.003, 0.042, 0.136, 2, 0.006), amber, V(), g)
    if (shape.name === 'Tracker') mesh(new T.SphereGeometry(0.047, 24, 16), silver, V(0, 0, 0.064), g)
  }
  // All rigid parts share a surface finish. Use vertex colours for one
  // primary draw and one shadow draw, irrespective of handle count.
  const parts = g.children.map((part) => {
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry
    geometry.translate(part.position.x, part.position.y, part.position.z)
    const rgb = new Float32Array(geometry.attributes.position.count * 3)
    for (let k = 0; k < rgb.length; k += 3) part.material.color.toArray(rgb, k)
    geometry.setAttribute('color', new T.BufferAttribute(rgb, 3))
    return geometry
  })
  const result = mesh(mergeGeometries(parts), matte(0xffffff, { vertexColors: true }))
  result.castShadow = true
  return result
}
function buildCourse(world) {
  const group = new T.Group(),
    blocks = [],
    stripes = [],
    lines = []
  for (const b of world.blocks) {
    const length = Math.hypot(b.d, b.rise)
    const thickness = b.type === 'stand' ? 0.055 : b.h
    if (b.type === 'stand') {
      blocks.push(new RoundedBoxGeometry(0.102, b.h, 0.155, 2, 0.016).translate(b.x, b.h * 0.5, b.z))
      blocks.push(new RoundedBoxGeometry(0.41, 0.049, 0.226, 2, 0.016).translate(b.x, 0.024, b.z))
    }
    const box = new RoundedBoxGeometry(b.w, thickness, length, 1, 0.012)
    const angle = -Math.atan2(b.rise, b.d)
    box
      .translate(0, -thickness / 2, 0)
      .rotateX(angle)
      .translate(b.x, b.h + b.rise / 2, b.z)
    blocks.push(box)
    for (const s of sides) {
      stripes.push(
        new T.BoxGeometry(0.043, 0.004, length - 0.048)
          .translate(s * (b.w / 2 - 0.052), 0.001, 0)
          .rotateX(angle)
          .translate(b.x, b.h + b.rise / 2, b.z),
      )
    }
    lines.push(
      new T.BoxGeometry(b.w - 0.225, 0.007, 0.023)
        .translate(0, 0, -length * 0.5 + 0.027)
        .rotateX(angle)
        .translate(b.x, b.h + b.rise / 2, b.z),
    )
  }
  if (blocks.length) {
    const body = mesh(mergeGeometries(blocks), matte(0x515f69), V(), group)
    body.castShadow = true
    body.receiveShadow = true
    mesh(mergeGeometries(stripes), matte(0xe59b43), V(), group)
    mesh(mergeGeometries(lines), matte(0xc1cbd2), V(), group)
  }
  return group
}

export class Stage {
  constructor(canvas) {
    this.budget = new PixelBudget()
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    }))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    const scene = (this.scene = new T.Scene())
    scene.background = new T.Color(0x202931)
    this.camera = new T.PerspectiveCamera(30, 1, 0.018, 58)
    this.aim = V(0, 0.933, 0)
    this.pan = V()
    Object.assign(this, ground(scene))
    this.wall = walls(scene)
    const key = (this.key = new T.DirectionalLight(0xfff1da, 2.37))
    key.castShadow = true
    key.shadow.mapSize.set(768, 768)
    Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, bottom: -2.4, top: 2.4, near: 0.25, far: 12 })
    key.shadow.normalBias = 0.012
    key.shadow.bias = -0.00024
    scene.add(key, key.target)
    scene.add(new T.HemisphereLight(0xd4e4ff, 0xbcbbbc, 0.75))
    const rim = new T.DirectionalLight(0xd6ebff, 3.12)
    rim.position.set(-2, 2, -4)
    scene.add(rim)
    const fill = new T.DirectionalLight(0xbbd7ff, 0.44)
    fill.position.set(-3, 1, 2)
    scene.add(fill)
    const ao = texture((c, w) => {
      const r = w / 2,
        grad = c.createRadialGradient(r, r, 0, r, r, r)
      grad.addColorStop(0, '#000f')
      grad.addColorStop(0.41, '#0008')
      grad.addColorStop(1, '#0000')
      c.fillStyle = grad
      c.fillRect(0, 0, w, w)
    }, 128)
    this.shadows = [1, 0.25, 0.25].map((w, i) => {
      const plane = mesh(
        new T.PlaneGeometry(w, i ? 0.42 : 0.83),
        basic(0x000000, { map: ao, transparent: true, depthWrite: false }),
        V(),
        scene,
      )
      plane.rotation.x = -Math.PI / 2
      return plane
    })
    this.props = props.map(objectGroup)
    for (const p of this.props) p.visible = false
    scene.add(...this.props)
    this.guide = new T.Group()
    scene.add(this.guide)
    this.lines = new T.LineSegments(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: 0xffb752, transparent: true, depthTest: false }),
    )
    this.lines.geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array((names.length - 1) * 6), 3),
    )
    this.lines.frustumCulled = false
    this.lines.renderOrder = 10
    this.joints = new T.Points(
      new T.BufferGeometry(),
      new T.PointsMaterial({ color: 0xfff9dc, transparent: true, depthTest: false, size: 0.013 }),
    )
    this.joints.geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(names.length * 3), 3),
    )
    this.joints.frustumCulled = false
    this.joints.renderOrder = 11
    this.guide.add(this.lines, this.joints)
    this.guide.visible = false
    this.markers = [0, 1, 2].map((i) =>
      mesh(
        new T.RingGeometry(0.061, 0.072, 32),
        basic(i === 2 ? 0xffb452 : 0x70f8c2, { side: T.DoubleSide, transparent: true, depthTest: false }),
        V(),
        scene,
      ),
    )
    this.contactGuide = new T.Group()
    this.contactGuide.visible = false
    scene.add(this.contactGuide)
    for (const mark of this.markers) {
      mark.rotation.x = -Math.PI / 2
      mark.renderOrder = 15
      mark.material.depthWrite = false
      this.contactGuide.add(mark)
    }
    const line = (ctor, color, size, opacity) => {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute(
        'position',
        new T.BufferAttribute(new Float32Array(size * 3), 3).setUsage(T.DynamicDrawUsage),
      )
      const item = new ctor(
        geometry,
        new T.LineBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false }),
      )
      item.frustumCulled = false
      item.renderOrder = 14
      this.contactGuide.add(item)
      return item
    }
    this.outline = line(T.LineLoop, 0x70f8c2, 256, 0.9)
    this.gravity = line(T.Line, 0xffb452, 2, 0.85)
    const mass = (this.mass = mesh(
      new T.SphereGeometry(0.016, 12, 8),
      basic(0xffb452, { transparent: true, depthTest: false, depthWrite: false }),
      V(),
      this.contactGuide,
    ))
    mass.renderOrder = 16
    this.focus = 'body'
    this.clean = false
    this.diagnostic = false
    this.plain = false
    this.reset(0)
  }
  async quality(level, rig) {
    const token = (this.loading = Symbol())
    const next = await loadBody(level, rig)
    if (this.loading !== token) {
      next.geometry.dispose()
      next.material.dispose()
      next.customDepthMaterial.dispose()
      next.userData.palette.value.dispose()
      return
    }
    if (this.body) {
      this.scene.remove(this.body)
      this.body.geometry.dispose()
      this.body.userData.palette.value.dispose()
      this.body.material.dispose()
      this.body.customDepthMaterial.dispose()
    }
    this.level = level
    const map = level === 'field' ? 512 : 1024
    const shadow = this.key.shadow
    if (shadow.mapSize.x !== map) {
      shadow.map?.dispose()
      shadow.map = null
      shadow.mapSize.set(map, map)
    }
    this.probe = null
    this.body = next
    this.scene.add(next)
    this.resize()
  }
  resize() {
    const r = this.renderer,
      w = innerWidth,
      h = innerHeight
    const cap = this.level === 'field' ? 1.1e6 : 2.8e6
    r.setPixelRatio(this.budget.ratio(devicePixelRatio, w, h, cap))
    r.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  reset(id) {
    this.az = id === 1 || id === 2 ? Math.PI : id === 3 ? -0.52 : -0.51
    this.el = id === 1 || id === 2 ? 0.33 : 0.155
    this.distance = id === 1 || id === 2 ? 5.92 : id === 6 ? 5.44 : 4.98
    this.pan.set(0, 0, 0)
    this.focus = 'body'
    this.snap = true
  }
  enter(world) {
    this.reset(world.id)
    const size = ((world.radius ?? 10) + 1) / 11
    this.floor.scale.set(size, size, 1)
    this.wall.scale.setScalar(size)
    if (this.course) {
      this.scene.remove(this.course)
      this.course.children.forEach((c) => {
        c.geometry.dispose()
        c.material.dispose()
      })
    }
    this.course = buildCourse(world)
    this.decal.visible = world.id !== 1 && world.id !== 2
    this.scene.add(this.course)
  }

  drawContacts(source) {
    const probe = (this.probe ??= new SoleProbe(this.body.geometry))
    const { feet, com, hull } = probe.sample(source)
    this.mass.position.copy(com)
    const vertical = this.gravity.geometry.attributes.position
    const base = this.markers[2].position.copy(com)
    base.y = source.world.height(com.x, com.z) + 0.008
    com.toArray(vertical.array, 0)
    base.toArray(vertical.array, 3)
    vertical.needsUpdate = true
    feet.forEach((foot, i) => {
      const ring = this.markers[i]
      ring.position.copy(foot.low)
      ring.position.y += 0.008
      ring.material.color.set(foot.gap < -0.005 ? 0xff6448 : foot.contacts ? 0x70f8c2 : 0x94a3be)
    })
    const geometry = this.outline.geometry
    const curve = geometry.attributes.position
    const count = Math.min(curve.count, hull.length)
    this.outline.visible = count >= 3
    geometry.setDrawRange(0, count)
    for (let i = 0; i < count; i++) {
      const p = hull[Math.floor((i * hull.length) / count)]
      curve.setXYZ(i, p.x, p.y + 0.01, p.z)
    }
    curve.needsUpdate = true
  }
  render(m, dt) {
    const { rig: b, object: o } = m
    if (!this.body) return
    this.body.userData.palette.value.image.data = b.skin()
    this.body.userData.palette.value.needsUpdate = true
    this.body.userData.plain.value = this.plain
    this.body.userData.weights.value.set(b.morph)
    if (heavy) tissue(this.body.userData.weights.value)
    this.props.forEach((p, i) => {
      p.visible = i === m.prop && o.visible
      if (p.visible) {
        p.position.copy(o.p)
        p.quaternion.copy(o.q)
      }
    })
    const centre = b.b.pelvis.p
    this.key.position.copy(centre).add(V(3.9, 5.8, 2.8))
    this.key.target.position.copy(centre)
    if (this.guide.visible) {
      const lines = this.lines.geometry.attributes.position,
        joints = this.joints.geometry.attributes.position
      let i = 0
      for (const joint of b.list) {
        joint.p.toArray(joints.array, i * 3)
        if (joint.par) {
          joint.p.toArray(lines.array, (i - 1) * 6)
          joint.par.p.toArray(lines.array, (i - 1) * 6 + 3)
        }
        i++
      }
      lines.needsUpdate = joints.needsUpdate = true
    }
    for (let i = 0; i < 3; i++) {
      const p = i ? b.b['foot' + suffix(sides[i - 1])] : b.b.pelvis
      const shadow = this.shadows[i],
        floor = m.world.height(p.p.x, p.p.z)
      shadow.position.copy(p.p)
      shadow.position.y = floor + 0.004
      if (i) {
        shadow.position.add(V(0, 0, 0.054).applyQuaternion(p.q))
        shadow.position.y = floor + 0.004
        shadow.rotation.order = 'YXZ'
        shadow.rotation.y = new T.Euler().setFromQuaternion(p.q, 'YXZ').y
      }
      shadow.material.opacity = i ? clamp(0.85 - (p.p.y - floor - 0.084) * 5, 0, 0.85) : 0.38
    }
    this.contactGuide.visible = this.diagnostic
    if (this.diagnostic) this.drawContacts(m)
    const point =
      this.focus === 'body'
        ? V(centre.x, Math.max(0.49, centre.y * 0.7 + 0.3 * m.floor + 0.28), centre.z)
        : b.b[this.focus].p
    this.aim.lerp(point, this.snap ? 1 : damp(this.focus === 'body' ? 10 : 23, dt))
    this.snap = false
    const look = this.aim.clone().add(this.pan)
    const mobile = innerWidth <= 740 && innerHeight > 540
    const compact = mobile && m.world.id >= 3 && !this.clean
    const d =
      this.distance *
      (compact
        ? clamp(1.31 + 0.00113 * (844 - innerHeight), 1.24, 1.72)
        : mobile
          ? 1.12
          : innerHeight < 550
            ? 1.21
            : 1)
    if (compact && this.focus === 'body') look.y -= clamp(0.13 + (844 - innerHeight) * 0.0012, 0.13, 0.46)
    // Reserve the band occupied by the gait and playback controls in
    // short portrait viewports. Close-ups and a clean view stay centered.
    if (mobile && m.world.id === 0 && !this.clean && this.focus === 'body')
      look.y -= clamp((780 - innerHeight) * 0.00074, 0, 0.125)
    const cam = this.camera
    cam.position.copy(look).add(V(0, 0, d).applyQuaternion(rot(-this.el, this.az)))
    cam.lookAt(look)
    this.renderer.render(this.scene, cam)
  }
}
