import { Trial } from './trial.js'
import { svg } from './icons.js'

export function saveJSON(data, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

// This uses the same evaluator, mesh, camera, recording and adaptive pixel
// budget as the showroom. It never changes the live character or its history.
export function deviceTest(stage, dialog, restore) {
  const bar = document.getElementById('testBar')
  const label = bar.querySelector('strong')
  const elapsed = bar.querySelector('output')
  const progress = bar.querySelector('progress')
  let session = null,
    lastTest = null,
    budget = 0,
    camera,
    startState
  function configure() {
    dialog.innerHTML =
      '<button aria-label="Close">' +
      svg('close') +
      '</button><h2>Device test</h2>' +
      '<p>Run all seven areas in sequence. Each lap covers 60 seconds of motion after a three-second warm-up. Slow devices can take longer.</p>' +
      '<h3>Current settings</h3><p>' +
      (stage.level === 'field' ? 'Mobile' : 'Studio') +
      ' geometry · ' +
      (stage.budget.enabled ? 'Adaptive' : 'Fixed') +
      ' resolution · Shadows ' +
      (stage.renderer.shadowMap.enabled ? 'on' : 'off') +
      '</p>' +
      '<p>Keep this page visible. Results stay in this tab until you download them. Your current pose and replay will be restored.</p>' +
      '<button class="testChoice" id="trialShort">Run one lap</button><button class="testChoice" id="trialLong">Run 15 laps</button>' +
      (lastTest ? '<button class="testChoice" id="trialLast">Last results</button>' : '')
    dialog.querySelector('button').onclick = () => dialog.close()
    dialog.querySelector('#trialShort').onclick = () => start(1)
    dialog.querySelector('#trialLong').onclick = () => start(15)
    if (lastTest) dialog.querySelector('#trialLast').onclick = show
    dialog.showModal()
  }
  function start(laps) {
    dialog.close()
    session = new Trial(laps)
    budget = 0
    startState = {
      agent: navigator.userAgent,
      viewport: [innerWidth, innerHeight],
      devicePixelRatio,
      level: stage.level,
      shadows: stage.renderer.shadowMap.enabled,
      wireframe: stage.body.material.wireframe,
      plain: stage.plain,
      skeleton: stage.guide.visible,
      contacts: stage.diagnostic,
      adaptive: stage.budget.enabled,
      utc: new Date().toISOString(),
    }
    camera = {
      az: stage.az,
      el: stage.el,
      distance: stage.distance,
      pan: stage.pan.clone(),
      focus: stage.focus,
      visible: stage.course.visible,
    }
    stage.budget.change(stage.budget.enabled)
    stage.resize()
    stage.enter(session.actor.world)
    bar.hidden = false
    progress.max = session.total
    progress.value = 0
    label.textContent = session.label
    elapsed.textContent = ''
    document.body.classList.add('testing')
  }
  function stop(reason) {
    if (!session) return
    lastTest = { ...startState, ...session.result(), reason }
    session = null
    document.body.classList.remove('testing')
    bar.hidden = true
    restore()
    stage.az = camera.az
    stage.el = camera.el
    stage.distance = camera.distance
    stage.focus = camera.focus
    stage.pan.copy(camera.pan)
    stage.course.visible = camera.visible
    show()
  }
  function show() {
    const r = lastTest
    const s = r.overall
    const heading = r.complete ? 'Device results' : 'Test stopped'
    const line = (title, value) => '<tr><td>' + title + '</td><td>' + value + '</td></tr>'
    dialog.innerHTML =
      '<button aria-label="Close">' +
      svg('close') +
      '</button><h2>' +
      heading +
      '</h2>' +
      (r.complete ? '' : '<p>' + r.reason + '</p>') +
      (s.count
        ? '<p>' +
          s.count +
          ' frames · ' +
          (s.elapsedMs / 1000).toFixed(1) +
          ' seconds · ' +
          (r.level === 'field' ? 'Mobile' : 'Studio') +
          '</p>' +
          '<table class="trialTable">' +
          line('Average frame rate', s.effectiveFps + ' FPS') +
          line('Median interval', s.medianMs + ' ms') +
          line('95th percentile', s.p95Ms + ' ms') +
          line('99th percentile', s.p99Ms + ' ms') +
          line('Frames over 34 ms', s.over34ms) +
          line('Median pose batch', s.medianPoseMs + ' ms') +
          '</table>' +
          '<h3>By area</h3><table class="trialTable">' +
          r.areas
            .filter((a) => a.count)
            .map((a) => line(a.name, a.effectiveFps + ' FPS'))
            .join('') +
          '</table>' +
          '<p>Browser intervals include rendering and scheduling. Pose time measures the CPU simulation and replay writes. The device model is unverified.</p>' +
          '<button class="testChoice" id="trialSave">' +
          svg('download') +
          'Download results · JSON</button>'
        : '<p>No frames recorded after warm-up.</p>') +
      '<button class="testChoice" id="trialAgain">New test</button>'
    if (s.count) dialog.querySelector('#trialSave').onclick = () => saveJSON(r, 'astra-device-test.json')
    dialog.querySelector('#trialAgain').onclick = () => {
      dialog.close()
      configure()
    }
    dialog.querySelector('button').onclick = () => dialog.close()
    if (!dialog.open) dialog.showModal()
  }
  function render(dt, raw) {
    const t = session
    const current = t.actor
    budget += dt
    const start = performance.now()
    let n = 0
    while (budget >= 1 / 60 && t.tick < t.total) {
      t.advance()
      budget -= 1 / 60
      n++
    }
    const ms = performance.now() - start
    if (t.actor !== current) stage.enter(t.actor.world)
    if (stage.budget.observe(raw)) stage.resize()
    stage.render(t.actor, dt)
    const r = stage.renderer,
      canvas = r.domElement
    t.record(raw, ms, n, canvas.width, canvas.height, r.info.render.calls)
    const sec = Math.floor(Math.max(0, t.tick) / 60)
    const status =
      String(Math.floor(sec / 60)) +
      ':' +
      String(sec % 60).padStart(2, '0') +
      ' / ' +
      Math.round(t.total / 3600) +
      ':00'
    if (elapsed.textContent !== status) elapsed.textContent = status
    if (label.textContent !== t.label) label.textContent = t.label
    progress.value = Math.max(0, t.tick)
    if (t.tick === t.total) stop('Completed')
  }
  bar.querySelector('button').onclick = () => stop('Stopped by operator.')
  return {
    configure,
    render,
    stop,
    get active() {
      return !!session
    },
  }
}
