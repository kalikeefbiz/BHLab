import * as T from "three";
// One dynamic point buffer per wet well. Keep trajectories deterministic across frame rates.
export function spray(f, id, count, radius, waterline) {
  if (!f.lod) return;
  let geo = new T.BufferGeometry(),
    points = new T.BufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute("position", points);
  let mat = new T.PointsMaterial({
    color: 0xc9faff,
    size: 0.041,
    transparent: true,
    opacity: 0.83,
    depthWrite: false,
  });
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      diffuseColor.a*=1.-smoothstep(.12,.5,length(gl_PointCoord-.5));
      #include <opaque_fragment>
    `,
    );
  };
  mat.name = id + " spray";
  f.scene.materials[id + "Spray"] = mat;
  let o = f.frame(id + " / spray", new T.Points(geo, mat));
  o.frustumCulled = false;
  let random = f.scene.random;
  let paths = Array.from({ length: count }, () => [random(), random(), random(), random()]);
  let phase = 0;
  f.scene.motion.push((dt, state) => {
    let speed = state[id],
      y = waterline(),
      rise = radius * radius - y * y;
    o.visible = state.coolant > 0 && speed > 0.02 && rise > 0;
    if (!o.visible) return;
    phase += dt * (1 + Math.min(speed, 2)) * 0.93;
    let edge = Math.sqrt(rise),
      dir = id === "turA" ? -1 : 1;
    let force = Math.min(1.58, speed) * Math.min(1, edge * 1.6);
    paths.forEach(([start, depth, velocity, side], i) => {
      let u = (start + phase) % 1,
        x = side < 0.53 ? edge * (0.75 + side * 0.316) * dir : ((side - 0.53) * 4.25 - 1) * edge;
      points.setXYZ(
        i,
        x + dir * (velocity - 0.58) * u * 0.44,
        y + 0.028 + u * (1 - u) * force * velocity * 1.74,
        1.294 + depth * 0.256 + u * velocity * 0.43,
      );
    });
    points.needsUpdate = true;
  });
}
// A stack shares one billboard buffer and material across all its expanding wisps.
// Work in view space to avoid sorting individual sprites or rebuilding geometry every frame.
export function plume(f, id, x, y, z, r = 1) {
  if (!f.lod) return;
  const scene = f.scene,
    count = f.lod === 2 ? 18 : 12;
  const geo = new T.BufferGeometry(),
    positions = [],
    uv = [],
    attributes = [],
    indices = [];
  for (let i = 0; i < count; i++) {
    const offset = i / count,
      a = scene.random(),
      b = scene.random();
    for (let j = 0; j < 4; j++) {
      positions.push(0, 0, 0);
      uv.push(j % 2, j > 1 ? 1 : 0);
      attributes.push(offset, a, b);
    }
    const k = i * 4;
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("wisp", new T.Float32BufferAttribute(attributes, 3));
  geo.setIndex(indices);
  const uniforms = {
    age: { value: scene.random() },
    pressure: { value: 1 },
    scale: { value: r },
    noise: { value: scene.mapUniform.value },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 wisp;
      varying vec2 st;
      varying float alpha;
      uniform float age,pressure,scale;
      void main(){
        float t=fract(age+wisp.x),a=wisp.y*6.+(wisp.z-.5)*t*4.;
        float radius=.51+2.22*t+.29*wisp.z;
        float drift=sin(t*14.+wisp.z*2.)*t*.17;
        vec3 center=vec3(-1.6*t*t+(wisp.y-.5)*t+drift,3.6*t+.08,t*(wisp.z-.5));
        vec4 vp=modelViewMatrix*vec4(center*scale,1.);
        st=uv-.5;
        vp.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*st*radius*scale*length(modelMatrix[0].xyz);
        alpha=min(1.,pressure)*.71*(1.-smoothstep(.21,1.,t));
        gl_Position=projectionMatrix*vp;
      }
    `,
    fragmentShader: `
      varying vec2 st;
      varying float alpha;
      uniform sampler2D noise;
      void main(){
        vec4 n=texture2D(noise,st*.236+.51);
        float density=1.-smoothstep(.015,.46,length(st)+.36*(n.a-.5));
        gl_FragColor=vec4(mix(vec3(.37,.292,.26),vec3(1.22,1.04,.91),n.r),alpha*density*(n.a+.25));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  material.name = id + " steam";
  scene.materials[material.uuid] = material;
  const stack = f.at(x, y, z).frame(id + " / steam", new T.Mesh(geo, material));
  stack.frustumCulled = false;
  scene.motion.push((dt, s) => {
    const drive = s[id];
    stack.visible = drive > 0.005;
    uniforms.age.value = (uniforms.age.value + (dt * (0.224 + 0.083 * drive + 0.05 * s.heat)) / r) % 1;
    uniforms.pressure.value = drive;
  });
}
