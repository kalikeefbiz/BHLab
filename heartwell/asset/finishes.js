import * as T from "three";

// [sRGB tint, metalness, roughness, susceptibility to edge damage]
export const finishes = {
  mill: [0x63595a, 0.77, 0.41, 0.38],
  shale: [0x48424a, 0.71, 0.47, 0.52],
  dark: [0x27232a, 0.55, 0.52, 0.24],
  black: [0x100f15, 0.27, 0.72, 0.1],
  oxide: [0x774533, 0.62, 0.56, 0.7],
  copper: [0xa36036, 0.78, 0.35, 0.38],
  nickel: [0xb8aca0, 0.88, 0.27, 0.21],
  brass: [0xd19344, 0.82, 0.32, 0.4],
  trim: [0xffbd4e, 0.74, 0.27, 0.3],
  gold: [0xef9106, 0.35, 0.4, 1],
  ochre: [0xbb6107, 0.47, 0.44, 0.92],
  ivory: [0xeac58a, 0.26, 0.52, 0.27],
  scarlet: [0x942e19, 0.41, 0.44, 0.88],
  stone: [0x756153, 0.07, 0.84, 0.6],
  mortar: [0x322c2a, 0.1, 0.88, 0.41],
  tile: [0x4b5055, 0.32, 0.52, 0.63],
};
export function randomStream(seed = 337) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}
let noiseData;
// Tileable, packed noise. Roughness clouds, machining marks, fine pitting, fluid displacement.
// Reuse the same field in the glass, iron and steam shaders. No network or audio dependency.
export function weatherMap() {
  let size = 512;
  if (!noiseData) {
    let random = randomStream(),
      data = (noiseData = new Uint8Array(size * size * 4));
    let grid = Float32Array.from({ length: size * size }, random);
    function sample(x, y, s) {
      let px = (x * s) / size,
        py = (y * s) / size,
        u = px | 0,
        v = py | 0;
      let i = u + size * v,
        j = ((u + 1) % s) + size * v,
        k = u + size * ((v + 1) % s),
        l = ((u + 1) % s) + size * ((v + 1) % s);
      let a = px - u,
        b = py - v;
      a *= a * (3 - 2 * a);
      b *= b * (3 - 2 * b);
      return (grid[i] * (1 - a) + grid[j] * a) * (1 - b) + (grid[k] * (1 - a) + grid[l] * a) * b;
    }
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let i = (y * size + x) * 4;
        data[i] =
          255 *
          (sample(x, y, 8) * 0.38 +
            sample(x, y, 32) * 0.29 +
            sample(x, y, 64) * 0.16 +
            sample(x, y, 128) * 0.12 +
            random() * 0.05);
        data[i + 1] = 255 * (sample(x, y, 128) * 0.6 + random() * 0.4);
        data[i + 2] = 255 * random();
        data[i + 3] =
          255 *
          (sample(x, y, 16) * 0.51 +
            sample(x, y, 32) * 0.28 +
            sample(x, y, 64) * 0.14 +
            sample(x, y, 128) * 0.07);
      }
    for (let j = 0; j < 540; j++) {
      let x = random() * size,
        y = random() * size,
        a = random() * 6.28,
        dx = Math.cos(a),
        dy = Math.sin(a),
        l = 5 + random() ** 4 * 96;
      for (let i = 0; i < l; i++) {
        let k = ((((y + size) | 0) % size) * size + (((x + size) | 0) % size)) * 4;
        data[k + 1] = 245 + random() * 10;
        x += dx;
        y += dy;
      }
    }
  }
  let t = new T.DataTexture(noiseData, size, size);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.magFilter = T.LinearFilter;
  t.needsUpdate = true;
  t.name = "Foundry noise";
  return t;
}
const header = `
uniform sampler2D hwMap;
varying vec3 hwLocal;
`;
function inject(shader, surface, vertex = "", fragment = "") {
  shader.uniforms.hwMap = surface.mapUniform;
  shader.vertexShader =
    "varying vec3 hwLocal;\n" +
    vertex +
    shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nhwLocal=position;");
  shader.fragmentShader = header + fragment + "\n" + shader.fragmentShader;
}
function bodyMaterial(scene, part) {
  let mat = new T.MeshStandardMaterial({ name: "Foundry", vertexColors: true });
  let energy = (mat.userData.energy = { value: 0 });
  let corrosion = (mat.userData.corrosion = { value: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.energy = energy;
    shader.uniforms.corrosion = corrosion;
    inject(
      shader,
      scene,
      "attribute vec4 finish;varying vec4 alloy;\n",
      "varying vec4 alloy;uniform float energy,corrosion;\n",
    );
    shader.vertexShader = shader.vertexShader.replace("hwLocal=position;", "hwLocal=position;alloy=finish;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <metalnessmap_fragment>",
        `
      vec2 uvSteel=vec2(hwLocal.x+.47*hwLocal.z,hwLocal.y+.73*hwLocal.z);
      vec4 stain=texture2D(hwMap,uvSteel*.39);
      vec4 pit=texture2D(hwMap,vec2(hwLocal.z+.46*hwLocal.y,hwLocal.x-.61*hwLocal.y)*1.32);
      vec4 dust=texture2D(hwMap,uvSteel*1.17+pit.r*.022);
      float paint=step(.88,alloy.z);
      float chip=smoothstep(.617,.692,.44*stain.a+.29*pit.g+.27*dust.r+.065*alloy.w)*alloy.z;
      float oxide=smoothstep(.568,.734,.55*stain.r+.45*dust.a)*alloy.z;
      float cut=smoothstep(.79,.97,stain.g)*.68;
      float edge=alloy.w*smoothstep(.3,.68,pit.r);
      float wear=clamp(chip+cut+corrosion*smoothstep(.51,.71,dust.a),0.,1.);
      float mineral=1.-step(.15,alloy.x);
      float grit=(pit.b-.5)*.21+(pit.r-.5)*.42;
      diffuseColor.rgb*=.94+grit+(stain.r-.5)*(.83+mineral);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.164,.048,.008),clamp(oxide*.64+corrosion*smoothstep(.39,.68,stain.r),0.,.89));
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.20,.089,.024),vec3(.045,.031,.023),paint),wear);
      diffuseColor.rgb*=1.-smoothstep(.718,.86,stain.g)*.62;
      diffuseColor.rgb+=edge*.046+cut*.116;
      float metalnessFactor=clamp(alloy.x+wear*.25,0.,.99);
      roughnessFactor=clamp(alloy.y+(.5-stain.r)*.39-grit*.37-.095*edge,.19,.96);
    `,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `
      normal=normalize(normal+vec3(stain.g-.5,pit.g-.5,pit.b-.5)*(.064+.32*mineral+.27*wear));
    `,
      );
    // Limit only the narrow specular lobe. Broad metal reflections should still show the
    // light tent when a viewer or a sun is at grazing incidence to a wet inspection deck.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      outgoingLight-=max(reflectedLight.directSpecular-vec3(1.57,1.45,1.3),vec3(0.))*.94;
      #include <opaque_fragment>
    `,
    );
    let spill = "";
    if (part === "runner")
      spill = `
      float falloff=exp(-pow(abs(length(hwLocal.xy)-.79)*3.41,2.));
      totalEmissiveRadiance+=vec3(.0,.174,.283)*falloff*energy*max(0.,1.-hwLocal.z*.51);
    `;
    if (part === "steam")
      spill = `
      float falloff=length(vec3(abs(hwLocal.x)-1.48,hwLocal.y-2.976,(hwLocal.z-1.43)*1.6));
      totalEmissiveRadiance+=vec3(.48,.112,.003)*energy*exp(-falloff*2.15);
    `;
    if (part === "drill")
      spill = `
      float fade=1.-smoothstep(.55,1.66,length(vec2(hwLocal.x,hwLocal.z-2.62)));
      totalEmissiveRadiance+=vec3(.0,.051,.13)*energy*fade*step(hwLocal.y,7.16);
    `;
    if (spill) shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", spill);
  };
  mat.customProgramCacheKey = () => "heartwell/forged-iron-2/" + part;
  return mat;
}

function fluid(scene, id) {
  const mat = new T.MeshStandardMaterial({ name: id, color: 0x024965, metalness: 0.35, roughness: 0.19 });
  let agitation = (mat.userData.flow = { value: 1 });
  mat.defines = {
    WETWELL: id.endsWith("Water") ? 1 : 0,
    ANNULAR: scene.solo ? 0 : 1,
    AQUIFER: id === "aquifer" ? 1 : 0,
  };
  mat.onBeforeCompile = (s) => {
    inject(s, scene, "", "uniform float tick; uniform float agitation;");
    s.uniforms.tick = scene.clock;
    s.uniforms.agitation = agitation;
    s.vertexShader =
      "uniform float tick; uniform float agitation; varying float crest;\n" +
      s.vertexShader.replace(
        "hwLocal=position;",
        `
      hwLocal=position;
      vec2 p=position.xz;
      float waves=sin(12.*p.x+tick*3.6+sin(13.*p.y-tick*2.64))*.39+
        sin(p.x*6.2+p.y*8.1+tick*2.103)*.32+cos(14.7*p.y+tick*3.6)*.24;
      #if WETWELL
        float load=clamp(agitation,0.,1.35)*(1.-smoothstep(1.22,2.43,p.y));
        crest=waves*load;
        transformed.y+=crest*.081+waves*.009+.026*load;
      #else
        crest=waves;
        transformed.y+=crest*.039;
      #endif
    `,
      );
    s.fragmentShader = "varying float crest;\n" + s.fragmentShader;
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <normal_fragment_maps>",
        `
      float t=tick*(.011+agitation*.018);
      vec2 q=hwLocal.xz*vec2(.088,.16);
      vec4 a=texture2D(hwMap,q+vec2(t,-t*.42));
      vec4 b=texture2D(hwMap,q.yx*.77+vec2(-t,t*.8)+a.a*.042);
      vec4 c=texture2D(hwMap,q*2.35+vec2(-t,-t)+b.a*.07);
      float ripples=a.a*.39+b.a*.39+.22*c.a;
      float ridge=pow(1.-abs(ripples-.54),91.);
      float shine=pow(clamp((a.a+b.a+c.a)*.411,0.,1.),16.);
      // Short ripples ride the broader swells. Advect the capillaries independently so
      // they can shear into streaks of foam as the turbine comes up to speed.
      vec4 fine=texture2D(hwMap,q*4.35+c.ga*.043+vec2(t*1.43,t*.84));
      float net=.52*c.a+.29*fine.a+.19*b.a;
      float thread=1.-smoothstep(.006,.029,abs(net-.54));
      float fleck=smoothstep(.61,.75,.5*fine.g+.35*fine.a+.15*b.r);
      float froth=0.;
      float depth=1.;
      float turbulence=1.;
      #if WETWELL
        vec2 shore=abs(hwLocal.xz-vec2(0.,1.89));
        depth=smoothstep(.0,.38,min(2.6-shore.x,.86-shore.y));
        turbulence=1.-smoothstep(1.18,2.33,hwLocal.z);
        float crestLine=smoothstep(.39,.77,.31*a.a+.35*c.a+.28*crest+.29*fine.g);
        float eddy=1.-smoothstep(.034,.254,abs(abs(hwLocal.x)-.4)+abs(hwLocal.z-1.74)*.42);
        float contact=turbulence*.83+eddy*.42;
        froth=(crestLine*(thread*.86+fleck*.74+.087)+pow(max(0.,crest),2.)*.72)*agitation*contact;
        froth+=smoothstep(.59,.74,net)*agitation*contact;
        depth=.2+.8*depth;
      #elif AQUIFER
        depth=1.-smoothstep(2.62,4.24,length(hwLocal.xz));
        turbulence=.43+.48*depth;
      #else
        float rad=length(hwLocal.xz);
        float theta=atan(hwLocal.z,hwLocal.x);
        float side=ANNULAR==1?rad-8.57:4.;
        float spokewave=cos(theta*6.)*cos(theta*6.);
        depth=smoothstep(.0,1.71,min(min(11.86-rad,rad-2.49),side));
        depth*=.48+.52*spokewave;
        turbulence=.53+.48*depth;
      #endif
      vec2 shortWaves=vec2(fine.r-c.a,fine.a-c.r);
      normal=normalize(normal+mat3(viewMatrix)*vec3(a.a-b.r+shortWaves.x*.48,0.,c.a-b.a+shortWaves.y*.48)*(.45+.53*agitation));
      float angle=pow(clamp(1.-abs(dot(normalize(vViewPosition),normal)),0.,1.),4.);
      diffuseColor.rgb=vec3(.001,.014,.033);
      float sparkle=pow(clamp(fine.a*.64+fine.g*.36,0.,1.),8.);
      totalEmissiveRadiance=(.18+.82*depth)*(vec3(.0,.235,.331)*(.36+pow(1.64*ripples,8.)*.45+ridge*.74+thread*.23)+
        vec3(.045,.673,.95)*shine*(1.+agitation)*turbulence)+vec3(.61,1.16,1.46)*froth+vec3(.006,.035,.07)*angle;
      totalEmissiveRadiance+=vec3(.58,.81,.82)*sparkle*(1.2+3.7*angle);
      #if WETWELL == 0
        totalEmissiveRadiance+=vec3(.0,.108,.16)*depth*(.56+thread*.93+fleck);
      #endif
    `,
      )
      .replace(
        "#include <opaque_fragment>",
        `
      outgoingLight=totalEmissiveRadiance+(.132+.39*depth)*(outgoingLight-totalEmissiveRadiance);
      #include <opaque_fragment>
    `,
      );
  };
  mat.customProgramCacheKey = () => "heartwell/flow-1";
  return mat;
}
function sightGlass(scene, id, isFire) {
  let mat = new T.MeshStandardMaterial({ name: id, color: 0x243840, metalness: 0.46, roughness: 0.19 });
  const drive = (mat.userData.drive = { value: 1 }),
    travel = (mat.userData.travel = { value: 0 });
  mat.onBeforeCompile = (s) => {
    inject(s, scene, "", "uniform float drive,travel;");
    s.uniforms.travel = travel;
    s.uniforms.drive = drive;
    s.fragmentShader = s.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `
      vec2 p=vec2(hwLocal.x+.7*hwLocal.z,hwLocal.y);
      vec4 m=texture2D(hwMap,p*vec2(.23,.11)-vec2(0.,travel*.1));
      vec4 n=texture2D(hwMap,p*.42-vec2(travel*.048,travel*.18)+m.r*.091);
      float f=dot(normalize(vViewPosition),normal);
      float core=pow(max(0.,f),41.);
      float bubble=smoothstep(.68,.82,n.a+.22*(m.r-.5));
      float gain=.009+min(2.,drive);
      ` +
        (isFire
          ? `
      vec4 fume=texture2D(hwMap,p*vec2(.61,.24)+vec2(.037*m.a,-travel*.28));
      float base=clamp(3.31-hwLocal.y,.0,1.);
      float a=smoothstep(.395,.695,m.a*.5+.28*n.a+.24*fume.a+.47*(2.827-hwLocal.y));
      float flame=smoothstep(.537,.682,fume.a*.86+.24*n.r+.42*(2.96-hwLocal.y));
      float coals=smoothstep(.59,.77,fume.g*.56+n.a*.48)*base;
      totalEmissiveRadiance=(vec3(1.64,.128,.002)*(.031+a)+vec3(2.87,.887,.023)*pow(a,3.)+
        vec3(3.,1.433,.103)*(flame+.42*coals)*base)*gain;
      `
          : `
      float caustic=pow(max(0.,1.-abs(m.a+n.a-.95)),22.);
      totalEmissiveRadiance=(vec3(0.,.13,.53)*(.17+.49*caustic+.52*m.r)+
        vec3(.002,.46,.99)*(core+.74*caustic)*(.34+n.a)+vec3(.46,1.,1.4)*bubble*2.4)*gain;
      `),
    );
  };
  mat.customProgramCacheKey = () => (isFire ? "heartwell/fire-1" : "heartwell/aether-1");
  return mat;
}
export function makeSurfaces(scene) {
  scene.palette = Object.fromEntries(
    Object.entries(finishes).map(([key, [c, ...params]]) => [key, [new T.Color(c), ...params]]),
  );
  scene.clock = { value: 0 };
  scene.mapUniform = { value: weatherMap() };
  scene.solid = bodyMaterial(scene, "metal");
  let materials = (scene.materials = { metal: scene.solid });
  scene.alloys = {};
  for (let id of ["drill", "turA", "turB", "silo", "steam", "pump"]) {
    const solid =
      (scene.alloys[id] =
      materials[id + "Metal"] =
        bodyMaterial(scene, id === "drill" || id === "steam" ? id : "metal"));
    if (id.startsWith("tur"))
      scene.alloys[id + "Runner"] = materials[id + "Runner"] = bodyMaterial(scene, "runner");
  }
  materials.lantern = new T.MeshBasicMaterial({ name: "Mantle", color: new T.Color(6, 2.7, 0.54) });
  for (let name of ["reserve", "turAWater", "turBWater", "aquifer"]) materials[name] = fluid(scene, name);
  materials.strataWater = new T.MeshStandardMaterial({
    name: "Subsurface water",
    color: 0x064c62,
    emissive: 0x003549,
    transparent: true,
    opacity: 0.63,
    depthWrite: false,
    metalness: 0.26,
    roughness: 0.34,
  });
  for (let name of ["drill", "silo", "pump", "turA", "turB", "steam"])
    materials[name] = sightGlass(scene, name, name === "steam");
  for (let name of ["drill", "silo", "pump", "turA", "turB"])
    materials[name + "Status"] = new T.MeshBasicMaterial({ name: name + " indicator", color: 0xfc8521 });
}
