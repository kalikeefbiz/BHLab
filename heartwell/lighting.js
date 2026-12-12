import * as T from "three";
import { weatherMap } from "./asset/finishes.js";

// Directional soft boxes in linear HDR space. Narrow cold strips catch cylinder flanks.
// Baking the light tent once keeps it independent of the number of lanterns in the kit.
export function lighting(renderer) {
  const w = 512,
    h = 256,
    data = new Uint16Array(w * h * 4);
  let lights = [
    [-0.67, 0.62, 0.41, 0.46, 0.28, 3.2, 3.72, 4.46],
    [0.67, 0.29, 0.66, 0.19, 0.42, 4.9, 3.41, 2.26],
    [0.08, 0.927, 0.18, 0.32, 0.15, 2.53, 2.36, 2.282],
    [-0.48, 0.21, -0.9, 0.082, 0.43, 9.5, 7.37, 5.2],
    [0.46, 0.74, -0.48, 0.36, 0.16, 5.9, 6.16, 7.3],
    [-1, 0.036, 0.072, 0.035, 0.39, 6.14, 5.3, 5.2],
    [-0.216, 0.13, 0.975, 0.04, 0.17, 3.4, 2.54, 1.9],
    [0.97, 0.03, -0.17, 0.04, 0.29, 8.41, 5.3, 2.63],
  ].map(([x, y, z, r, s, ...rgb]) => [Math.atan2(z, x), Math.atan2(y, Math.hypot(x, z)), r, s, rgb]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let p = (i / w) * 2 * Math.PI - Math.PI,
        t = (j / h - 0.5) * Math.PI;
      let a = 0.042 + 0.057 * Math.max(0, Math.sin(t));
      let rgb = [a * 1.03, a * 0.93, a * 1.04];
      for (let [x, y, r, s, c] of lights) {
        let angle = Math.abs(x - p);
        let u = Math.min(angle, 2 * Math.PI - angle) / r,
          v = (t - y) / s;
        let falloff = Math.max(0, Math.min(1, (1 - Math.max(Math.abs(u), Math.abs(v))) * 8));
        for (let k = 0; k < 3; k++) rgb[k] += c[k] * falloff;
      }
      let index = (i + j * w) * 4;
      for (let k = 0; k < 3; k++) data[index + k] = T.DataUtils.toHalfFloat(rgb[k]);
      data[index + 3] = T.DataUtils.toHalfFloat(1);
    }
  let map = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  map.mapping = T.EquirectangularReflectionMapping;
  map.needsUpdate = true;
  let pmrem = new T.PMREMGenerator(renderer);
  let env = pmrem.fromEquirectangular(map);
  map.dispose();
  pmrem.dispose();
  return env;
}

// Once the camera settles, capture the reflected model. A soft, noisy finish conceals changes
// in fine motion and avoids doubling the polygon cost on every frame.
export function ground(renderer) {
  const mirror = new T.PerspectiveCamera();
  const target = new T.WebGLRenderTarget(448, 448, {
    type: renderer.extensions.has("EXT_color_buffer_float") ? T.HalfFloatType : T.UnsignedByteType,
  });
  const params = {
    mineral: { value: weatherMap() },
    stageRadius: { value: 8 },
    proj: { value: new T.Matrix4() },
    reflected: { value: target.texture },
    showMirror: { value: 0 },
    size: { value: new T.Vector2(5, 5) },
  };
  let material = new T.MeshStandardMaterial({ color: 0x433939, metalness: 0.19, roughness: 0.71 });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, params);
    s.vertexShader =
      "varying vec3 groundPoint;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      groundPoint=(modelMatrix*vec4(position,1.)).xyz;
    `,
      );
    s.fragmentShader =
      `
      varying vec3 groundPoint;
      uniform sampler2D reflected,mineral;
      uniform float stageRadius,showMirror;
      uniform mat4 proj;
      uniform vec2 size;
    ` +
      s.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `
      vec2 p=groundPoint.xz;
      vec4 grain=texture2D(mineral,p*.367);
      vec4 dirt=texture2D(mineral,p*.057);
      float wet=smoothstep(.347,.73,dirt.a*.78+grain.g*.22);
      normal=normalize(normal+vec3(grain.gb-.5,dirt.g-.5)*(.086+.152*(1.-wet)));
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      vec4 clip=proj*vec4(groundPoint,1.);
      vec2 screen=clip.xy/clip.w*.5+.5;
      float radius=length(p);
      float ring=length(max(abs(p)-size,vec2(0.)));
      float shadow=.23+.77*smoothstep(.02,1.52,ring);
      float fade=1.-smoothstep(stageRadius*.72,stageRadius*2.12,radius);
      vec2 warp=vec2(grain.g-.5,grain.a-.5)*.017+(dirt.ga-.5)*.007;
      vec3 echo=texture2D(reflected,screen+warp).rgb;
      echo+=texture2D(reflected,screen+warp*.7+vec2(.001,.014)).rgb;
      echo+=texture2D(reflected,screen+warp*.35-vec2(.001,.009)).rgb;
      echo*=.333*showMirror*(.09+.16*wet);
      outgoingLight*=vec3(.66,.71,.86)*(.36+(grain.r+dirt.r-.69)*.38);
      outgoingLight+=vec3(.029,.026,.032)*(.41+grain.g);
      outgoingLight=mix(vec3(.029,.026,.032),outgoingLight*shadow+echo,fade);
      #include <opaque_fragment>
    `,
        );
  };
  const mesh = new T.Mesh(new T.PlaneGeometry(460, 460), material);
  mesh.position.y = -0.017;
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  function refresh(scene, camera) {
    mesh.visible = false;
    camera.updateMatrixWorld();
    mirror.position.copy(camera.position);
    mirror.position.y = -camera.position.y;
    const dir = camera.getWorldDirection(new T.Vector3());
    dir.y = -dir.y;
    mirror.up.set(0, -1, 0);
    mirror.lookAt(dir.add(mirror.position));
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.updateMatrixWorld();
    params.proj.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
    renderer.setRenderTarget(target);
    renderer.render(scene, mirror);
    renderer.setRenderTarget(null);
    mesh.visible = true;
    params.showMirror.value = 1;
  }
  return { mesh, params, refresh };
}
