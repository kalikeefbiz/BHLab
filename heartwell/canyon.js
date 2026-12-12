// Optional inspection backdrop. Kept out of the machine and its interchange exports.
import * as T from "three";
import { Forge, assemble, PI, HALF, TAU } from "./asset/forge.js";
import { randomStream, finishes, weatherMap } from "./asset/finishes.js";

function firmament(noise) {
  const sky = new T.Mesh(
    new T.SphereGeometry(270, 42, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      depthTest: true,
      uniforms: { field: { value: noise } },
      vertexShader: `
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }
    `,
      fragmentShader: `
      varying vec3 dir;
      uniform sampler2D field;
      float fieldAt(vec2 p){
        vec4 a=texture2D(field,p*.82);
        return a.r*.63+texture2D(field,p*1.9+a.a*.061).a*.29+texture2D(field,p*5.6).r*.08;
      }
      vec3 sun(float d,float r,vec3 color){
        float m=d/r;
        float bloom=.45/(1.+m*m*.72)+.06/(.05+m*m*.06);
        return color*(bloom+3.6*(1.-smoothstep(.955,1.036,m)));
      }
      void main(){
        vec3 d=normalize(dir);
        float h=max(0.,d.y);
        float a=length(d-normalize(vec3(.249,.017,-.963)));
        float b=length(d-normalize(vec3(.191,.038,-.978)));
        float dawn=exp(-2.72*a);
        vec3 horizon=mix(vec3(.337,.115,.089),vec3(.987,.252,.054),dawn);
        vec3 sky=mix(horizon,vec3(.063,.038,.104),1.-exp(-h*18.));
        sky=mix(sky,vec3(.045,.076,.17),smoothstep(.16,.78,h));
        vec2 p=d.xz/(.51+h)*1.63;
        float vapour=fieldAt(p);
        float lump=fieldAt(p+vec2(0.,.017));
        float cloud=smoothstep(.421,.58,vapour)*smoothstep(.001,.05,h);
        vec3 shadow=mix(vec3(.055,.034,.081),vec3(.157,.036,.054),dawn);
        vec3 rim=vec3(2.17,.68,.197)*pow(clamp(.27+6.*(vapour-lump),0.,1.),2.)*dawn;
        sky=mix(sky,shadow+rim,cloud);
        vec4 corona=texture2D(field,d.xy*4.3);
        sky+=sun(a,.0165,vec3(1.83,.366,.019))*(.47+corona.a);
        sky+=vec3(1.27,.624,.143)*exp(-abs(a-.0165)*1830.);
        sky+=sun(b,.0126,vec3(.116,.279,.96))*(.27+corona.r*.97);
        sky+=vec3(.72,.91,1.41)*exp(-abs(b-.0126)*2210.);
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  sky.frustumCulled = false;
  sky.name = "Double Noon";
  return sky;
}

// Irregular radial sections stack eroded overhangs above talus fans. Vertex colors carry
// iron-rich strata. A directional wash keeps the horizon cheap to render on touch devices.
function mesas(noise, random) {
  const xyz = [],
    rgb = [],
    indices = [];
  function rock(x, z, w, h, depth, count) {
    let spokes = Array.from({ length: count }, () => 0.81 + 0.32 * random());
    let color = 0.81 + 0.46 * random(),
      b = xyz.length / 3;
    let taper = 0.67 + random() * 0.22;
    const layers = [
      [0, 1.82],
      [0.29, 1.156],
      [0.47, 1.053],
      [0.51, 0.921],
      [0.711, 0.87],
      [0.74, 0.92],
      [0.78, 0.872],
      [0.883, 0.89],
      [0.922, taper],
      [0.985, taper * 0.962],
      [1, taper * 0.874],
    ];
    let peak = spokes.map(() => random() * 0.158);
    layers.forEach(([t, R], j) => {
      let band = color * (0.84 + 0.31 * random());
      for (let i = 0; i < count; i++) {
        const phi = (TAU * i) / count,
          k = b + j * count + i,
          l = b + j * count + ((i + 1) % count);
        let r = R * spokes[i] * (0.915 + random() * 0.139);
        xyz.push(x + w * r * Math.sin(phi), -15 + (t + peak[i] * 0.53) * h, z + depth * r * Math.cos(phi));
        rgb.push(0.331 * band, 0.116 * band, 0.055 * band);
        if (j) indices.push(k - count, l - count, k, l - count, l, k);
      }
    });
    const top = b + (layers.length - 1) * count;
    for (let j = 1; j < count - 1; j++) indices.push(top, top + j, top + j + 1);
  }
  for (let i = 0; i < 35; i++) {
    const a = ((i + 0.29 * random()) * TAU) / 35,
      dist = 117 + random() * 37;
    const x = Math.sin(a) * dist,
      z = Math.cos(a) * dist;
    const pass = z < 0 && x > 3 && x < 64;
    let width = 11 + random() * 15,
      height = pass ? 17 + random() * 8 : 35 + random() * 32;
    rock(x, z, width, height, width * 0.77, 14);
    if (i % 2 === 0 && !pass) rock(x * 0.831, z * 0.854, 4.46, height * 1.026, 6.51, 11);
  }
  for (let i = 0; i < 37; i++) {
    let a = ((i + 0.18) * TAU) / 37,
      x = Math.sin(a) * 83,
      z = Math.cos(a) * 83;
    let pass = z < 0 && x > -5 && x < 39;
    let height = pass ? 15 + random() * 7 : 23 + 29 * random();
    rock(x, z, 8.5 + random() * 9, height, 10 + random() * 8, 15);
    if (!pass)
      for (let j = 0; j < 4; j++)
        rock(
          x * 0.82 + j * 2.39 - 4,
          z * 0.817,
          2.33 + random() * 3,
          height * (0.37 + 0.59 * random()),
          4.7,
          9,
        );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  geo.setIndex(indices);
  const mat = new T.ShaderMaterial({
    vertexColors: true,
    uniforms: { field: { value: noise } },
    vertexShader: `
      varying vec3 p,tint;
      void main(){p=position;tint=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying vec3 p,tint;
      uniform sampler2D field;
      void main(){
        vec3 n=normalize(cross(dFdx(p),dFdy(p)));
        vec2 uv=vec2(p.x-p.z*.806,p.y);
        vec4 layers=texture2D(field,uv*vec2(.037,.269));
        vec4 plates=texture2D(field,uv*vec2(.004,.061));
        vec4 pockets=texture2D(field,uv*vec2(.353,.153));
        float seam=smoothstep(.21,.4,fract(p.y*.85+.048*p.x+.187*plates.r));
        vec4 cuts=texture2D(field,uv*vec2(.087,.007)+plates.r*.013);
        vec4 grain=texture2D(field,uv*.097);
        float faults=smoothstep(.241,.58,cuts.a)*(.064+layers.r*1.61);
        float ledge=smoothstep(.361,.56,plates.r)*(.6+.45*seam);
        n=normalize(n+vec3(cuts.a-.53,1.45*layers.a-.66,grain.a-.51)*1.48);
        float light=max(0.,dot(n,normalize(vec3(.61,.24,-.48)))+grain.a*.34-.17);
        vec3 c=tint*(.019+.78*faults+grain.r*.21)*(.194+light*1.58)*(.42+.71*ledge);
        c*=smoothstep(.135,.61,pockets.r)*.48+.52;
        c+=vec3(.026,.014,.029);
        float haze=clamp(.246-.012*p.y+.007*(distance(p,cameraPosition)-129.),.017,.81);
        c=mix(c,vec3(.411,.124,.054)*(.524+.51*max(0.,-normalize(p).z)),haze);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return new T.Mesh(geo, mat);
}

function colony(root, random) {
  const solid = new T.MeshBasicMaterial({ vertexColors: true });
  const lamps = new T.MeshBasicMaterial({ color: new T.Color(2.67, 0.816, 0.091) });
  const palette = Object.fromEntries(
    Object.entries(finishes).map(([key, [c, ...rest]]) => [key, [new T.Color(c), ...rest]]),
  );
  solid.onBeforeCompile = (s) => {
    s.uniforms.canyonGrain = { value: root.userData.map };
    s.vertexShader =
      "varying vec3 world; varying vec3 n;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      world=position;
      n=normal;
    `,
      );
    s.fragmentShader =
      "uniform sampler2D canyonGrain;varying vec3 world; varying vec3 n;\n" +
      s.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      vec2 q=vec2(world.x-world.z*.73,world.y+.253*world.z);
      vec4 grime=texture2D(canyonGrain,q*.121);
      float flank=abs(dot(n,vec3(.73,0.,.28)));
      float side=.16+.71*max(0.,dot(n,vec3(.76,.315,-.432)))+.26*flank;
      side*=.27+1.26*grime.a;
      side+=smoothstep(.8,.92,grime.g)*.39;
      float d=length(world.xz);
      outgoingLight=outgoingLight*side*vec3(1.09,.67,.52)+vec3(.013,.009,.019);
      outgoingLight=mix(outgoingLight,vec3(.53,.169,.081),clamp(.0028*(d-18.)-.003*world.y,0.,.38));
      #include <opaque_fragment>
    `,
      );
  };
  const build = { root, random, palette, solid, lod: 0, alloys: {}, cache: new Map(), bins: new Map() };
  const f = new Forge(build, root);
  function mill(g, h, width) {
    g.box("oxide", 0, h / 2, 0, width, h, width);
    g.box("shale", 0, h, 0, width + 0.176, 0.239, width + 0.176);
    g.can("mill", 0.121, h + 0.716, 0, 0.716, 1.453);
    g.dome("copper", 0.121, h + 1.409, 0, 0.716, 0.463);
    for (let x of [-0.859, 0.881]) g.can("dark", x, h + 1.092, 0.316, 0.107, 2.183);
    for (let level = 2; level < h; level += 2.521) {
      g.box("dark", 0, level - 0.872, 0, width + 0.069, 0.256, width + 0.067);
      for (let i = -1; i <= 1; i++) g.box("black", i * 0.824, level, 1.552, 0.538, 0.853, 0.122);
      for (let i = -1; i <= 1; i++)
        g.box(random() > 0.44 ? lamps : "dark", i * 0.824, level, 1.623, 0.278, 0.403, 0.043);
    }
    for (let s of [-1, 1]) {
      g.box("mill", s * 1.451, h * 0.5, 1.605, 0.128, h, 0.157);
      if (h > 7) g.box("brass", s * 1.458, h - 0.143, 1.715, 0.357, 0.268, 0.191);
    }
    if (h > 4.3) {
      g.box("dark", 0, h - 0.626, 1.571, 3.379, 0.154, 0.893);
      g.can("mill", -0.883, h + 0.728, 1.146, 0.192, 2.204);
      g.can("copper", -0.883, h + 1.788, 1.146, 0.234, 0.16);
      g.box("dark", 0.862, h + 0.457, 1.294, 0.818, 0.817, 0.491);
    }
    if (random() > 0.61)
      g.pipe("mill", 0.118, [
        [-0.914, 0, 1.711],
        [-0.914, h * 0.82, 1.711],
        [0, h * 0.82, 0.067],
      ]);
  }
  function tower(g, h) {
    for (let s of [-1, 1]) {
      g.beam("shale", [s * 1.22, 0, 0], [s * 0.409, h, 0], 0.24, 0.213);
      g.beam("shale", [s * 1.181, 0, 0.618], [-s * 0.409, h, 0.168], 0.153, 0.151);
    }
    for (let y = 2; y < h; y += 1.523) g.box("copper", 0, y, 0, 2.48, 0.132, 0.336);
    g.box("mill", 0, h - 0.314, 0, 2.84, 0.154, 1.219);
    g.can("shale", 0, h + 0.673, 0, 0.903, 2.302);
    g.dome("oxide", 0, h + 1.76, 0, 0.922, 0.574);
    for (let y of [0.12, 1.684]) g.can("copper", 0, h + y, 0, 0.962, 0.096);
    g.box("mill", 0, h + 0.116, 1.129, 2.789, 0.143, 0.186);
    for (let x of [-1.28, 0, 1.28]) g.can("mill", x, h - 0.107, 1.13, 0.055, 0.54);
    g.can("dark", 0, h + 2.833, 0, 0.113, 1.246);
    g.box(lamps, 0, h + 3.456, 0, 0.204, 0.244, 0.224);
  }
  for (let j = 0; j < 2; j++) {
    let count = j ? 61 : 43;
    f.around(
      count,
      0,
      (a, i) => {
        let r = j ? 58 : 36;
        let g = a.at(0, -8.56, r + random() * 3.65, PI);
        let h = 3.4 + random() * (j ? 10.781 : 4.45);
        mill(g, h, 3.081);
        if (j === 0 && i % 2 === 0) {
          const x = r * Math.sin(TAU / count),
            y = i % 4 === 0 ? -0.4 : 1.67;
          g.can("dark", 0, h + 0.839, -0.956, 0.071, 2.038);
          g.pipe("dark", 0.034, [
            [0, h + 1.778, -0.956],
            [x * 0.5, h + 0.98, -0.956],
            [x, h + 1.222, -0.956],
          ]);
        }
        if (i % 3 === 0) tower(g.at(2.23, 0, 2.67), h + 1.44);
        else g.box("shale", 2.687, 1.321, 0, 1.89, 6.107, 2.309);
      },
      j ? 0.043 : 0.009,
    );
  }
  // Elevated freight line crossing the east side of the gorge.
  const trestle = f.at(30, 10.24, -73, -0.232);
  trestle.box("dark", 0, 0, 0, 57.5, 0.555, 2.517);
  trestle.box("copper", 0, 0.27, 1.108, 57.7, 0.221, 0.155);
  for (let i = -3; i <= 3; i++) {
    const b = trestle.at(i * 8, 0, 0);
    for (let j = -3; j <= 3; j++) {
      b.box("dark", j * 1.136, -0.566, 1.117, 0.086, 1.127, 0.131);
      b.beam("mill", [j * 1.136, -1.217, 1.117], [j * 1.136 + 0.931, 0, 1.117], 0.106, 0.119);
    }
    b.box("dark", 0, -1.204, 1.117, 8.005, 0.118, 0.161);
    for (let s of [-1, 1]) {
      b.beam("dark", [s * 0.548, 0.01, 0], [s * 1.783, -23, 0], 0.461, 0.513);
      b.beam("dark", [0, -5.82, 0], [s * 3.875, 0, 0], 0.407, 0.431);
      b.beam("copper", [s * 0.721, -6, 0], [-s * 0.872, -13, 0], 0.196, 0.284);
    }
    b.box("mill", 0, -0.587, 0, 2.34, 0.479, 3.026);
    b.box(lamps, 0, 0.682, 1.174, 0.156, 0.29, 0.158);
    if (i >= -1) {
      b.box("oxide", 0, 1.284, 0.143, 7.554, 1.983, 1.656);
      b.box("shale", 0, 2.23, 0.143, 7.888, 0.284, 1.883);
      for (let k = -4; k <= 4; k++) b.box(lamps, k * 0.801, 1.542, 1.037, 0.499, 0.564, 0.062);
    }
  }
  f.around(12, 14.561, (a, i) => {
    let w = i % 2 ? 0.297 : 0.221;
    a.pipe("mill", w, [
      [0, -0.529, -1.99],
      [0, -0.529, 2.68],
      [0, -4.63, 3.814],
    ]);
    for (let z of [-1.014, 0.937, 2.298]) a.can("brass", 0, -0.529, z, w * 1.27, 0.143, "z");
    a.box("shale", 0, -0.835, 0.246, 1.411, 0.893, 3.791);
    a.box("mill", 0, -0.586, 1.671, 1.657, 0.251, 0.428);
    for (let s of [-1, 1]) {
      a.can("dark", s * 0.61, -0.284, 1.684, 0.091, 1.122);
      a.can(lamps, s * 0.61, 0.348, 1.684, 0.112, 0.202);
      a.can("brass", s * 0.61, 0.499, 1.684, 0.143, 0.102);
    }
  });
  f.can("tile", 0, -0.248, 0, 14.037, 0.428, "y", 0, 96);
  f.ring("brass", 0, -0.032, 0, 13.725, 0.026, 0.019);
  f.can("mortar", 0, -4.012, 0, 13.816, 7.71, "y", 0, 96);
  f.can("oxide", 0, -9.057, 0, 193, 1.009);
  assemble(build);
  root.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
}

export function makeCanyon() {
  const root = new T.Group();
  root.name = "Almond Valley";
  const noise = weatherMap(),
    random = randomStream(733);
  let sky = firmament(noise);
  root.add(sky, mesas(noise, random));
  root.userData.map = noise;
  colony(root, random);
  return root;
}
