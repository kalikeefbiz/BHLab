import { heavy } from './profile.js'
import '@fontsource-variable/inter/wght.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './ui.css'
import { declareMode } from '../../src/platform/mode'
import { Stage } from './stage.js'
import { Motion, speeds, modes } from './motion.js'
import { V, rot, clamp, digits } from './rig.js'
import { props } from './grip.js'
import { areas } from './world.js'
import { Replay } from './replay.js'
import { deviceTest, saveJSON } from './device.js'
import { svg } from './icons.js'

declareMode('studio')
const $ = (id) => document.getElementById(id)
if (heavy) $('identity').querySelector('p').textContent = 'H01 · Heavy male'
const canvas = $('view'),
  sheet = $('sheet'),
  zones = $('zones'),
  dialog = $('modal')
const on = (id, fn) => ($(id).onclick = fn)
const pressed = (id, v) => $(id).setAttribute('aria-pressed', v)
const compact = () => matchMedia('(max-width:920px),(max-height:645px)').matches
const coarse = matchMedia('(pointer:coarse)').matches
const keys = new Set(),
  stick = V(),
  points = new Map()
let stage,
  profile,
  m,
  area = 0,
  path,
  rate = 1,
  pace = 0,
  paused = false,
  replaying = false,
  telemetry = [],
  strafe = false
let aimTurn = 0,
  accumulator = 0,
  gesture = null,
  toastTimer,
  tracker = false,
  focusYaw = 0,
  focusPitch = 0
const tips = [
  '',
  'Take the stairs ahead or try the side lanes.',
  'Face an obstacle within 2.6 m to cross it.',
  'Stand near the wall to test a brace.',
  'Select a prop, grip, then move.',
  'Drag in Aim to track. Use two fingers to orbit.',
  'Inspect a joint from the camera menu.',
]
function note(msg) {
  $('note').textContent = msg
  $('note').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('note').hidden = true), 2300)
}
function close() {
  sheet.hidden = true
  sheet.dataset.key = ''
  zones.classList.remove('open')
  $('choose').setAttribute('aria-expanded', false)
}
function panel(key, title, items, style = '') {
  const was = sheet.dataset.key
  close()
  if (was === key) return
  sheet.dataset.key = key
  sheet.className = style
  sheet.innerHTML = '<h2>' + title + '</h2>'
  for (const [label, fn, selected, meta] of items) {
    const btn = document.createElement('button')
    btn.innerHTML = label + (meta ? '<span>' + meta + '</span>' : '')
    if (selected != null) btn.setAttribute('aria-pressed', selected)
    btn.onclick = () => {
      close()
      fn()
    }
    sheet.append(btn)
  }
  const dismiss = document.createElement('button')
  dismiss.className = 'dismiss'
  dismiss.setAttribute('aria-label', 'Close panel')
  dismiss.innerHTML = svg('close')
  dismiss.onclick = close
  sheet.append(dismiss)
  sheet.hidden = false
}
function fingersPanel() {
  panel('hands', 'Finger flexion', [])
  if (sheet.hidden) return
  m.flexed = false
  controls()
  let active = 'Both'
  const tabs = document.createElement('div')
  tabs.className = 'pills'
  tabs.setAttribute('aria-label', 'Hand')
  sheet.append(tabs)
  const sliders = []
  const sides = () => (active === 'Both' ? ['R', 'L'] : [active[0]])
  const repaint = () => {
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', tab.textContent === active)
    sliders.forEach((input, i) => (input.value = m.fingers[sides()[0]][i] * 100))
  }
  for (const side of ['Both', 'Left', 'Right']) {
    const tab = document.createElement('button')
    tab.textContent = side
    tab.onclick = () => {
      active = side
      repaint()
    }
    tabs.append(tab)
  }
  ;[...digits, 'thumb'].forEach((name, i) => {
    const row = document.createElement('label')
    row.textContent = name[0].toUpperCase() + name.slice(1)
    const input = document.createElement('input')
    input.type = 'range'
    input.min = '0'
    input.max = '100'
    input.oninput = () => {
      for (const side of sides()) m.fingers[side][i] = +input.value / 100
      live()
    }
    sliders.push(input)
    row.append(input)
    sheet.append(row)
  })
  const presets = document.createElement('div')
  presets.className = 'pills'
  for (const [title, value] of [
    ['Open', 0],
    ['Close', 0.92],
  ]) {
    const btn = document.createElement('button')
    btn.textContent = title
    btn.onclick = () => {
      for (const side of sides()) m.fingers[side].fill(value)
      live()
      repaint()
    }
    presets.append(btn)
  }
  sheet.append(presets)
  repaint()
}
function updatePace() {
  $('pace').innerHTML = svg('move') + modes[pace] + svg('up')
}
function controls() {
  $('choose').innerHTML = svg(areas[area][1]) + areas[area][0] + svg('down')
  zones.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', i === area))
  $('zoneTip').hidden = !tips[area]
  $('zoneTip').textContent = tips[area]
  $('discipline').hidden = area !== 5
  if (area === 5) {
    $('discipline').innerHTML =
      '<button aria-pressed="' +
      !tracker +
      '">Melee</button><button aria-pressed="' +
      tracker +
      '">Tracker</button>'
    $('discipline')
      .querySelectorAll('button')
      .forEach(
        (btn, i) =>
          (btn.onclick = () => {
            tracker = !!i
            live()
            m.attack = null
            m.style = tracker ? 'ready' : 'relaxed'
            controls()
          }),
      )
  }
  const actions = $('actions')
  actions.replaceChildren()
  const button = (name, id, active, primary = false) => {
    const b = document.createElement('button')
    b.textContent = name
    b.dataset.action = id
    if (primary) b.className = 'primary'
    if (active != null) b.setAttribute('aria-pressed', active)
    b.onclick = () => act(id)
    actions.append(b)
  }
  switch (area) {
    case 0:
    case 1:
      button('Strafe', 'strafe', strafe)
      break
    case 2:
      button('Vault / climb', 'traverse', null, true)
      break
    case 3:
      button('Push', 'push')
      button('Fall forward', 'fall')
      button('Fall back', 'back')
      button('Get up', 'recover')
      break
    case 4:
      button(props[m.prop].name + ' ↻', 'next')
      button(m.holding ? 'Release' : m.object.free ? 'Return' : 'Grip', 'grasp', m.holding)
      if (m.holding) button('Tilt', 'tilt', m.tiltProp)
      break
    case 5:
      if (tracker) {
        button('Ready', 'ready', m.style === 'ready')
        button('Aim', 'aim', m.style === 'aim')
        button('Pulse', 'pulse')
        button('Impact', 'hit')
      } else {
        button('Guard', 'guard', m.style === 'guard')
        button('Punch', 'punch')
        button('Kick', 'kick')
        button('Block', 'block')
      }
      break
    case 6:
      button('Flex', 'flex', m.flexed)
      button('Reach', 'raise', m.raised)
      button('Squat', 'squat', m.low)
      button('Fingers', 'fingers')
      break
  }
  updatePace()
}
function select(id) {
  close()
  area = id
  tracker = false
  aimTurn = 0
  focusYaw = focusPitch = 0
  m = new Motion(area)
  stage.enter(m.world)
  accumulator = 0
  path = new Replay(m.world)
  path.record(m)
  strafe = false
  live()
  controls()
}
function sync() {
  $('pause').innerHTML = svg(paused ? 'play' : 'pause')
  $('pause').title = paused ? 'Play' : 'Pause'
  $('pause').setAttribute('aria-label', $('pause').title)
  $('live').textContent = replaying ? 'Go live' : paused ? 'Paused' : 'Live'
  $('live').classList.toggle('past', paused || replaying)
  pressed('replay', replaying)
}
function live() {
  paused = replaying = false
  sync()
}
// Keep a one-tick display buffer. Smooth slow motion and high-refresh
// screens never change the fixed controller step or the recorded poses.
function displayedTick() {
  return Math.max(0, path.last - 1 + accumulator * path.hz)
}
function stepTick(direction) {
  if (!replaying) path.cursor = displayedTick()
  path.step(direction)
  paused = replaying = true
  sync()
}
function act(id) {
  if (id === 'fingers') {
    live()
    fingersPanel()
    return
  }
  close()
  live()
  if (id === 'strafe') strafe = !strafe
  else {
    const message = m.do(id)
    if (message) note(message)
    if (id === 'traverse' && !m.action) note('No obstacle in reach · jumping')
    if (id === 'recover' && m.busy !== 'fall') note('Get up is available during a fall')
  }
  controls()
}
function camera() {
  const preset = (name, az, el, d, focus = 'body') => [
    name,
    () => {
      stage.reset(area)
      stage.az = az + m.yaw
      stage.el = el
      stage.distance = d
      stage.focus = focus
    },
  ]
  panel('views', 'Camera views', [
    ['Reset view', () => stage.reset(area)],
    preset('Front', 0, 0.05, 4.92),
    preset('Profile', Math.PI / 2, 0.06, 4.95),
    preset('Follow', Math.PI, 0.25, 5.7),
    preset('Overhead', Math.PI, 1.53, 6.3),
    preset('Right hand', -1.29, 0.25, 0.91, 'hand.R'),
    preset('Shoulder', -0.54, 0.11, 1.63, 'upperArm.R'),
    preset('Footwork', -0.61, 0.42, 2.15, 'shin.R'),
  ])
}
function settings() {
  const count = stage.body?.geometry.index.count / 3
  const quality = (k, label, meta) => [
    label,
    async () => {
      try {
        await stage.quality(k, m.rig)
        note('Loaded ' + label)
      } catch (e) {
        note('Could not load geometry')
        console.error(e)
      }
    },
    stage.level === k,
    meta,
  ]
  panel('quality', 'Geometry & display', [
    [heavy ? 'H01 · Heavy male' : 'A01 · Original male', () => {
      const url = new URL(location.href)
      if (heavy) url.searchParams.delete('body')
      else url.searchParams.set('body', 'H01')
      location.assign(url)
    }, null, heavy ? 'Switch to A01' : 'Switch to H01'],
    quality('field', 'Mobile', '25k tris'),
    quality('study', 'Studio', '60k tris'),
    [
      'Adaptive resolution',
      () => {
        stage.budget.change(!stage.budget.enabled)
        stage.resize()
      },
      stage.budget.enabled,
    ],
    [
      'Cast shadows',
      () => (stage.renderer.shadowMap.enabled = !stage.renderer.shadowMap.enabled),
      stage.renderer.shadowMap.enabled,
    ],
    [
      'Hide obstacles',
      () => {
        stage.course.visible = !stage.course.visible
      },
      !stage.course.visible,
    ],
    ['Apply disturbance', () => act('hit')],
    [
      'Wireframe',
      () => (stage.body.material.wireframe = !stage.body.material.wireframe),
      stage.body?.material.wireframe,
    ],
    ['Device test', profile.configure, null, '1 or 15 laps'],
    ['Export timings', exportData, null, telemetry.length + ' frames'],
    ['Controls & source', help, null, count ? Math.round(count / 1000) + 'k' : ''],
  ])
}
function exportData() {
  saveJSON(
    {
      agent: navigator.userAgent,
      viewport: [innerWidth, innerHeight],
      buffer: [canvas.width, canvas.height],
      samples: telemetry,
    },
    'astra-timings.json',
  )
}
function help() {
  close()
  dialog.innerHTML =
    '<button aria-label="Close">' +
    svg('close') +
    '</button><h2>Lab controls</h2>' +
    '<h3>Move</h3><p>Use the thumbstick, WASD or arrow keys. Select a gait or hold Shift to sprint. Space jumps, E crosses an obstacle and R resets the area. Hold Alt to strafe. F applies a disturbance in any area. H hides the controls.</p>' +
    '<h3>Inspect</h3><p>Drag to orbit. Pinch or scroll to zoom. Pan with two fingers or the right mouse button. Use the camera menu to follow a hand or inspect footwork. In Aim, drag to steer the tracker. Orbit with two fingers or Shift-drag.</p>' +
    '<h3>Review</h3><p>Press P to pause, scrub the last ten seconds or use Replay. Use the speed menu or the comma and period keys to step by 1/60 second. The paused counter shows the frame in this recording. Go live resumes the original pose. </p><h3>Contact diagnostics</h3><p>The orange dot estimates body mass center. Its line projects to the floor. Green outlines the sole support area. Rings mark the lowest sample on each foot. Red indicates over 5 mm penetration, green indicates contact and grey indicates clearance. R and L show signed gaps in millimetres. Edge is the projection’s distance inside (+) or outside (−) the contact perimeter. A negative value is common during motion. Hands and props are excluded. Timings can be exported from Settings.</p>' +
    '<h3>Character files</h3><a download href="' +
    import.meta.env.BASE_URL +
    (heavy ? 'astra/H01/field.glb">' : 'astra/field.glb">') +
    svg('download') +
    (heavy ? 'H01 · Mobile rig · GLB</a><h3>A01 original files</h3>' : 'Mobile rig · GLB</a>') +
    '<a download href="' +
    import.meta.env.BASE_URL +
    'astra/Astra.glb">' +
    svg('download') +
    'Animated character · GLB</a>' +
    '<a download href="' +
    import.meta.env.BASE_URL +
    'astra/Astra.blend">' +
    svg('download') +
    'Blender source</a>' +
    '<a download href="' +
    import.meta.env.BASE_URL +
    'astra/Astra.zip">' +
    svg('download') +
    'Source, clips and documentation · ZIP</a>' +
    '<a href="' +
    import.meta.env.BASE_URL +
    'astra/guide.html">Integration guide</a>' +
    '<a href="' +
    import.meta.env.BASE_URL +
    'astra/report.html">Validation report</a>' +
    '<a href="' +
    import.meta.env.BASE_URL +
    'astra/index.html">Milestone archive</a>' +
    '<a href="../../">Black House Lab home</a>'
  dialog.querySelector('button').onclick = () => dialog.close()
  dialog.showModal()
}
function init() {
  $('mark').innerHTML = svg('mark')
  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.insertAdjacentHTML('afterbegin', svg(el.dataset.icon))
    if (el.title) el.setAttribute('aria-label', el.title)
  })
  zones.innerHTML =
    '<h2>Test areas</h2>' + areas.map(([name, icon]) => '<button>' + svg(icon) + name + '</button>').join('')
  zones.querySelectorAll('button').forEach((b, i) => (b.onclick = () => select(i)))
  on('choose', () => {
    const opened = zones.classList.contains('open')
    close()
    if (!opened) {
      zones.classList.add('open')
      $('choose').setAttribute('aria-expanded', 'true')
    }
  })
  on('reset', () => {
    select(area)
    note('Area reset')
  })
  on('settings', settings)
  on('performance', settings)
  on('help', help)
  on('camera', camera)
  on('expand', async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
      else await document.exitFullscreen()
    } catch {
      note('Full screen is unavailable in this browser')
    }
  })
  on('hide', () => {
    stage.clean = !stage.clean
    document.body.classList.toggle('clean', stage.clean)
    $('hide').title = stage.clean ? 'Show controls' : 'Clean view'
    pressed('hide', stage.clean)
    close()
  })
  on('skeleton', () => pressed('skeleton', (stage.guide.visible = !stage.guide.visible)))
  on('material', () => pressed('material', (stage.plain = !stage.plain)))
  on('physics', () => {
    pressed('physics', (stage.diagnostic = !stage.diagnostic))
    $('readout').hidden = !stage.diagnostic
  })
  on('jump', () => act('jump'))
  on('pace', () =>
    panel(
      'pace',
      'Movement',
      modes.map((v, i) => [
        v,
        () => {
          pace = i
          updatePace()
        },
        pace === i,
        speeds[i] + ' m/s',
      ]),
      'low',
    ),
  )
  on('rate', () => {
    panel(
      'rate',
      'Playback speed',
      [0.1, 0.25, 0.5, 1].map((n) => [
        n + '×',
        () => {
          rate = n
          $('rate').textContent = n + '×'
        },
        n === rate,
      ]),
      'rate',
    )
    if (sheet.hidden) return
    const steps = document.createElement('div')
    steps.className = 'pills'
    steps.setAttribute('aria-label', 'Step through recorded ticks')
    for (const sign of [-1, 1]) {
      const button = document.createElement('button')
      button.textContent = sign < 0 ? '−1 frame' : '+1 frame'
      button.id = sign < 0 ? 'prevTick' : 'nextTick'
      button.onclick = () => stepTick(sign)
      steps.append(button)
    }
    sheet.append(steps)
  })
  on('pause', () => {
    if (paused && replaying && path.cursor >= path.last) path.seek(0)
    paused = !paused
    sync()
  })
  on('live', live)
  on('replay', () => {
    if (replaying) {
      live()
      return
    }
    path.seek(0)
    replaying = true
    paused = false
    sync()
  })
  $('timeline').oninput = (e) => {
    path.seek(path.last * (+e.target.value / 1000))
    replaying = paused = true
    sync()
  }
  addEventListener('keydown', (e) => {
    if (profile.active) {
      if (e.code === 'Escape') profile.stop('Stopped by operator.')
      return
    }
    if (dialog.open || e.metaKey || e.ctrlKey || (e.target.tagName === 'INPUT' && e.code.startsWith('Arrow')))
      return
    if (
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) &&
      e.target.tagName !== 'INPUT'
    )
      e.preventDefault()
    if (e.code === 'Comma' || e.code === 'Period') {
      e.preventDefault()
      stepTick(e.code === 'Comma' ? -1 : 1)
      return
    }
    if (e.repeat) return
    keys.add(e.code)
    if (e.code === 'Escape') {
      if (stage.clean) $('hide').click()
      close()
    }
    if (e.code === 'KeyH') $('hide').click()
    if (e.code === 'KeyF') act('hit')
    if (e.code === 'KeyP') $('pause').click()
    if (e.code === 'KeyR') $('reset').click()
    if (e.code === 'Space') act('jump')
    if (e.code === 'KeyE' && area === 2) act('traverse')
    if (e.code === 'KeyG' && area === 4) act('grasp')
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
      live()
    if (/^Digit[1-7]$/.test(e.code)) select(+e.code.slice(-1) - 1)
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  addEventListener('blur', () => {
    keys.clear()
    releaseStick()
    points.clear()
  })
  addEventListener('resize', () => stage.resize())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) profile.stop('Page was hidden during measurement.')
    before = 0
    frames = 0
    total = 0
    accumulator = 0
  })
  const pad = $('stick')
  let padId
  function moveStick(e) {
    if (padId !== e.pointerId) return
    const box = pad.getBoundingClientRect()
    stick
      .set(e.clientX - box.left - box.width * 0.5, 0, e.clientY - box.top - box.height * 0.5)
      .divideScalar(box.width * 0.34)
      .clampLength(0, 1)
    pad.firstElementChild.style.transform =
      'translate(' + stick.x * box.width * 0.29 + 'px,' + stick.z * box.height * 0.29 + 'px)'
  }
  function releaseStick() {
    stick.set(0, 0, 0)
    pad.firstElementChild.style.transform = ''
    padId = null
  }
  pad.onpointerdown = (e) => {
    padId = e.pointerId
    pad.setPointerCapture(padId)
    live()
    close()
    moveStick(e)
  }
  pad.onpointermove = moveStick
  pad.onlostpointercapture = releaseStick
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onwheel = (e) => {
    e.preventDefault()
    stage.distance = clamp(stage.distance * Math.exp(e.deltaY * 0.0011), 0.23, 12)
  }
  canvas.onpointerdown = (e) => {
    close()
    canvas.setPointerCapture(e.pointerId)
    points.set(e.pointerId, [e.clientX, e.clientY])
    gesture = null
  }
  canvas.onlostpointercapture = (e) => {
    points.delete(e.pointerId)
    gesture = null
  }
  const pan = (x, y) => {
    const factor = stage.distance * 0.00062
    stage.pan.add(V(-x * factor, y * factor, 0).applyQuaternion(stage.camera.quaternion)).clampLength(0, 5)
  }
  canvas.onpointermove = (e) => {
    const old = points.get(e.pointerId)
    if (!old) return
    const dx = e.clientX - old[0],
      dy = e.clientY - old[1]
    points.set(e.pointerId, [e.clientX, e.clientY])
    if (points.size >= 2) {
      const [a, b] = points.values()
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (gesture) stage.distance = clamp((stage.distance * gesture) / maxOne(dist), 0.23, 12)
      gesture = dist
      if (m.style !== 'aim') {
        pan(dx * 0.5, dy * 0.5)
        return
      }
    } else if (e.buttons === 2) {
      pan(dx, dy)
      return
    } else if (m.style === 'aim' && !e.shiftKey && !replaying) {
      const shift = focusYaw - dx * 0.006
      focusYaw = clamp(shift, -0.96, 0.96)
      aimTurn += shift - focusYaw
      focusPitch = clamp(focusPitch - dy * 0.005, -0.54, 0.54)
      return
    }
    stage.az -= dx * 0.006
    stage.el = clamp(stage.el + dy * 0.005, -1.52, 1.55)
  }
}
const maxOne = (n) => Math.max(1, n)
function readInput() {
  const key = (a, b) => +(keys.has(a) || keys.has(b))
  const movement = V(
    key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft'),
    0,
    key('KeyS', 'ArrowDown') - key('KeyW', 'ArrowUp'),
  ).add(stick)

  const combat = ['guard', 'aim', 'ready'].includes(m.style)
  const heading =
    combat || strafe || key('AltLeft', 'AltRight')
      ? m.yaw + aimTurn + 0.052 * (key('KeyQ', 'KeyQ') - key('KeyE', 'KeyE'))
      : stage.az + Math.PI
  aimTurn *= 0.84
  return {
    move: movement.applyQuaternion(rot(0, stage.az)),
    speed: speeds[key('ShiftLeft', 'ShiftRight') ? 3 : pace],
    strafe: strafe || !!key('AltLeft', 'AltRight'),
    heading,
    look: focusYaw,
    elevation: focusPitch,
  }
}
let before = 0,
  lastReport = 0,
  frames = 0,
  graph = [],
  total = 0
function loop(now) {
  const raw = before ? now - before : 0,
    dt = Math.min(raw / 1000, 0.1)
  before = now
  if (profile.active) {
    profile.render(dt, raw)
    requestAnimationFrame(loop)
    return
  }
  const start = performance.now()
  let ticks = 0
  if (!paused) {
    if (replaying) {
      path.seek(path.cursor + dt * rate * path.hz)
      if (path.cursor >= path.last) {
        paused = true
        sync()
      }
    } else {
      accumulator += dt * rate
      const input = readInput()
      while (accumulator >= 1 / path.hz) {
        m.tick(1 / path.hz, input)
        ticks++
        path.record(m)
        accumulator -= 1 / path.hz
      }
    }
  }
  const poseMs = performance.now() - start
  const source = replaying ? path.frame : path.sample(displayedTick())
  if (!paused && stage.budget.observe(raw)) stage.resize()
  stage.render(source, dt)
  if (raw > 0) {
    telemetry.push({
      ms: +raw.toFixed(2),
      poseMs: +poseMs.toFixed(3),
      ticks,
      width: canvas.width,
      height: canvas.height,
      shadows: stage.renderer.shadowMap.enabled,
      area,
      action: source.status,
      level: stage.level,
      rate,
      paused,
      replaying,
    })
    if (telemetry.length > 3600) telemetry.splice(0, 600)
    frames++
    total += raw
  }
  if (now - lastReport > 500 && frames > 1) {
    const fps = (1000 * frames) / total
    $('fps').textContent = Math.round(fps) + ' FPS'
    graph.push(fps)
    if (graph.length > 28) graph.shift()
    $('graph').setAttribute(
      'd',
      graph.map((n, i) => (i ? 'L' : 'M') + i * 2 + ' ' + (18 - clamp(n / 74) * 16).toFixed(1)).join(' '),
    )
    frames = total = 0
    lastReport = now
  }
  const ix = replaying ? path.cursor : path.last
  const currentTime = paused
    ? 'f ' + (replaying ? ix : displayedTick()).toFixed(1)
    : (ix / path.hz).toFixed(1) + ' s'
  if ($('clock').textContent !== currentTime) $('clock').textContent = currentTime
  const progress = Math.round((1000 * ix) / maxOne(path.last))
  if (+$('timeline').value !== progress) {
    $('timeline').value = progress
    $('timeline').style.setProperty('--progress', progress / 10 + '%')
  }
  if (stage.diagnostic && (Math.floor(now / 66) !== Math.floor((now - raw) / 66) || raw <= 0)) {
    const { feet, margin, com } = stage.probe
    const signed = (value) =>
      value === null
        ? '—'
        : Math.abs(value) < 0.00005
          ? '0.0'
          : (value > 0 ? '+' : '') + (value * 1000).toFixed(1)
    $('readout').innerHTML =
      '<b>' +
      source.status +
      '</b><br>' +
      source.speed.toFixed(2) +
      ' m/s' +
      '<br>CoM ' +
      com.y.toFixed(3) +
      ' m' +
      '<br>R ' +
      signed(feet[0].gap) +
      ' mm' +
      '<br>L ' +
      signed(feet[1].gap) +
      ' mm' +
      '<br>Edge ' +
      signed(margin) +
      (margin === null ? '' : ' mm') +
      '<br>' +
      stage.renderer.info.render.calls +
      ' draws'
  }
  requestAnimationFrame(loop)
}
async function boot() {
  stage = new Stage(canvas)
  stage.resize()
  profile = deviceTest(stage, dialog, () => {
    stage.enter(m.world)
    frames = total = before = 0
    lastReport = 0
  })
  init()
  select(0)
  await stage.quality(coarse || compact() ? 'field' : 'study', m.rig)
  stage.render(m, 0.016)
  $('loading').hidden = true
  requestAnimationFrame(loop)
  if (import.meta.env.DEV)
    window.app = {
      get m() {
        return m
      },
      s: stage,
      select,
      act,
      get path() {
        return path
      },
    }
}
boot().catch((e) => {
  console.error(e)
  $('loading').textContent = 'Could not start Motion Lab III. Check WebGL 2 support and reload.'
})
