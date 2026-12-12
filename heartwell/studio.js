import * as T from "three";
import { makeCanyon } from "./canyon.js";
import { optics } from "./optics.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { lighting, ground } from "./lighting.js";

export function createStudio(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.09;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  let scene = new T.Scene(),
    camera = new T.PerspectiveCamera(26, 1, 0.074, 350);
  const post = optics(renderer, camera);
  let controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.11;
  controls.maxPolarAngle = Math.PI * 0.499;
  controls.maxDistance = 220;
  controls.minDistance = 1;
  renderer.info.autoReset = false;
  scene.environment = lighting(renderer).texture;
  scene.environmentIntensity = 1.23;
  scene.background = new T.Color().setRGB(0.029, 0.026, 0.032);
  const floor = ground(renderer);
  scene.add(floor.mesh);
  let settled = 0;
  controls.addEventListener("change", () => {
    floor.params.showMirror.value = 0;
    settled = performance.now() + 161;
  });
  const key = new T.DirectionalLight(0xffdfba, 2.11);
  key.position.set(9, 19, 11);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.00019;
  key.shadow.normalBias = 0.021;
  const rim = new T.DirectionalLight(0xffb761, 3.44);
  rim.position.set(-4, 7, -11);
  const fill = new T.DirectionalLight(0xc6d9ff, 1.14);
  fill.position.set(-6, 3, 2);
  scene.add(key, key.target, rim, fill);
  let canyon,
    outside = false;
  function environment(active) {
    outside = active;
    if (active && !canyon) {
      canyon = makeCanyon();
      scene.add(canyon);
    }
    if (canyon) canyon.visible = active;
    floor.mesh.visible = !active;
    key.color.set(active ? 0xffd4aa : 0xffdfba);
    rim.intensity = active ? 4.87 : 3.44;
    rim.position.set(active ? 5 : -4, active ? 3 : 7, -11);
  }
  function reset(pose, frame, top = false, keep = false) {
    let [x, y, z, yaw, pitch, width, height, r] = pose;
    const W = canvas.clientWidth,
      H = canvas.clientHeight;
    if (outside && r === 16) {
      pitch = 0.098;
      y = 6.867;
      yaw = -0.103;
      height = 26.62;
    }
    camera.setViewOffset(W, H, (W - frame.width) / 2 - frame.left, (H - frame.height) / 2 - frame.top, W, H);
    let size = Math.max((width * H) / frame.width, (height * H) / frame.height);
    if (top) {
      size = (Math.max(width, 2 * r) * H) / Math.min(frame.width, frame.height);
      yaw = 0;
      pitch = Math.PI * 0.499;
    }
    camera.fov = outside ? (2 * Math.atan((Math.tan(0.227) * size) / height) * 180) / Math.PI : 26;
    // A change to fov only reaches the first rendered frame after a projection rebuild.
    camera.updateProjectionMatrix();
    controls.maxDistance = outside ? 69 : 220;
    const radius = (size * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
    if (!keep) {
      controls.target.set(x, y, z);
      camera.position.setFromSphericalCoords(radius, Math.PI * 0.5 - pitch, yaw).add(controls.target);
    }
    controls.update();
    key.target.position.set(0, y, 0);
    key.position.set(9, 19 + y, 11);
    Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.2, far: 51 });
    key.shadow.camera.updateProjectionMatrix();
    post?.resize();
    floor.params.stageRadius.value = r;
    floor.params.size.value.set(Math.min(r * 0.74, width * 0.343), r * 0.4);
    floor.params.showMirror.value = 0;
    settled = 0;
    renderer.shadowMap.needsUpdate = true;
  }
  function resize(w, h, dpr) {
    if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    post?.resize();
  }
  function draw(dt) {
    controls.update(dt);
    if (!outside && performance.now() >= settled && floor.params.showMirror.value === 0)
      floor.refresh(scene, camera);
    renderer.info.reset();
    if (post) post.draw(scene);
    else renderer.render(scene, camera);
  }
  return { draw, environment, camera, controls, scene, renderer, reset, resize };
}
