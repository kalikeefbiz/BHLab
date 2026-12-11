// BlackHouse Tiling PBR + Parallax Occlusion Mapping + Functional Fluid/Firebox Shaders for Experimental Lab.
import * as THREE from "three";

export interface FluidUniforms {
  uTime: { value: number };
  uExtractRate: { value: number };
  uPurifyRate: { value: number };
  uSteamLoad: { value: number };
  uWaterLevel: { value: number };
}

export interface PbrMaterialLibrary {
  resolve(slotName: string, fallback: THREE.Material): THREE.Material;
  createWaterMaterial(): THREE.ShaderMaterial;
  uniforms: FluidUniforms;
  textureCount: number;
  dispose(): void;
}

const POM_SCALE: Record<string, number> = {
  M_Brick: 0.022,
  M_CanyonRock: 0.024,
  M_Concrete: 0.015,
  M_RivetedSteel: 0.014,
  M_HazardArmor: 0.012,
  M_BrushedBrass: 0.008,
  M_Copper: 0.008,
};

function applyParallax(mat: THREE.MeshStandardMaterial, scale: number, tag: string) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <roughnessmap_pars_fragment>",
        `#include <roughnessmap_pars_fragment>
        #ifdef USE_ROUGHNESSMAP
        vec2 bhParallaxUv(vec2 uv, vec3 vPos, vec3 nrm) {
          vec3 dpx = dFdx(vPos); vec3 dpy = dFdy(vPos);
          vec2 dtx = dFdx(uv);   vec2 dty = dFdy(uv);
          float det = dtx.x * dty.y - dtx.y * dty.x;
          if (abs(det) < 1e-6) return uv;
          vec3 T = normalize((dpx * dty.y - dpy * dtx.y) / det);
          vec3 B = normalize((-dpx * dty.x + dpy * dtx.x) / det);
          vec3 V = normalize(vPos);
          vec3 vTS = vec3(dot(V, T), dot(V, B), max(0.35, abs(dot(V, nrm))));
          vec2 pDir = (vTS.xy / vTS.z) * ${scale.toFixed(4)};
          vec2 curUv = uv;
          float layerD = 0.25;
          float curD = 0.0;
          float h = texture2D(roughnessMap, curUv).r;
          for (int i = 0; i < 4; i++) {
            if (curD >= (1.0 - h)) break;
            curUv -= pDir * layerD;
            h = texture2D(roughnessMap, curUv).r;
            curD += layerD;
          }
          return curUv;
        }
        #endif`
      )
      .replace(
        "#include <map_fragment>",
        `#if defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
          vec2 bhPuv = bhParallaxUv(vMapUv, vViewPosition, normalize(vNormal));
          vec4 sampledDiffuseColor = texture2D(map, bhPuv);
          diffuseColor *= sampledDiffuseColor;
        #else
          #include <map_fragment>
        #endif`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = roughness;
        #if defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
          vec4 texelRoughness = texture2D(roughnessMap, bhPuv);
          roughnessFactor *= texelRoughness.g;
        #endif`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `float metalnessFactor = metalness;
        #if defined(USE_MAP) && defined(USE_METALNESSMAP) && defined(USE_ROUGHNESSMAP)
          vec4 texelMetalness = texture2D(metalnessMap, bhPuv);
          metalnessFactor *= texelMetalness.b;
        #endif`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#if defined(USE_NORMALMAP_TANGENTSPACE) && defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
          vec3 mapN = texture2D(normalMap, bhPuv).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale;
          normal = normalize( tbn * mapN );
        #else
          #include <normal_fragment_maps>
        #endif`
      );
  };
  mat.customProgramCacheKey = () => `bh-exp-pom-${tag}`;
}

function makeFluidColumnMaterial(
  uniforms: FluidUniforms,
  colA: number,
  colB: number,
  rateUniform: "uExtractRate" | "uPurifyRate",
  direction: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uRate: uniforms[rateUniform],
      uColA: { value: new THREE.Color(colA) },
      uColB: { value: new THREE.Color(colB) },
      uDir: { value: direction },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNorm;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNorm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uRate;
      uniform vec3 uColA;
      uniform vec3 uColB;
      uniform float uDir;
      varying vec3 vWorld;
      varying vec3 vNorm;
      void main() {
        float flow = vWorld.y * 2.4 - uTime * (0.6 + uRate * 4.2) * uDir;
        float bands = 0.5 + 0.5 * sin(flow * 3.14159 + sin(vWorld.x * 5.0 + vWorld.z * 5.0) * 1.4);
        float bubbles = pow(0.5 + 0.5 * sin(vWorld.y * 14.0 - uTime * (1.2 + uRate * 7.5) * uDir + vWorld.x * 9.0), 4.0);
        vec3 col = mix(uColA, uColB, bands * 0.65 + bubbles * 0.35 * uRate);
        float glow = 0.72 + 0.55 * uRate;
        gl_FragColor = vec4(col * glow, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export async function loadPbrLibrary(
  assetBase: string,
  texMap: Record<string, string>
): Promise<PbrMaterialLibrary> {
  const loader = new THREE.TextureLoader();
  const disposables: (THREE.Texture | THREE.Material)[] = [];
  const mats = new Map<string, THREE.Material>();
  let textureCount = 0;

  const uniforms: FluidUniforms = {
    uTime: { value: 0 },
    uExtractRate: { value: 0.75 },
    uPurifyRate: { value: 0.75 },
    uSteamLoad: { value: 0.75 },
    uWaterLevel: { value: 0.72 },
  };

  const loadTex = (url: string, srgb: boolean) =>
    loader.loadAsync(url).then((t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      disposables.push(t);
      textureCount++;
      return t;
    });

  await Promise.all(
    Object.entries(texMap).map(async ([slot, prefix]) => {
      const [map, normalMap, orm] = await Promise.all([
        loadTex(`${assetBase}${prefix}_albedo.png`, true),
        loadTex(`${assetBase}${prefix}_normal.png`, false),
        loadTex(`${assetBase}${prefix}_orm.png`, false),
      ]);
      const mat = new THREE.MeshStandardMaterial({
        map,
        normalMap,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughnessMap: orm,
        metalnessMap: orm,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 1.15,
      });
      applyParallax(mat, POM_SCALE[slot] ?? 0.012, slot);
      disposables.push(mat);
      mats.set(slot, mat);
    })
  );

  // Specialized functional materials (Aerth H2O extraction flow, 3-stage purification sight-glasses, ember firebox)
  const aerth = makeFluidColumnMaterial(uniforms, 0x163848, 0x3ad6eb, "uExtractRate", 1.0);
  const s1 = makeFluidColumnMaterial(uniforms, 0x263840, 0x3b6674, "uPurifyRate", -0.7); // raw dark mineral Aerth
  const s2 = makeFluidColumnMaterial(uniforms, 0x1c687e, 0x38b4cc, "uPurifyRate", -0.85); // mid filtration
  const s3 = makeFluidColumnMaterial(uniforms, 0x38d8ee, 0x9cf7ff, "uPurifyRate", -1.0); // crystal-clear spring water
  const fire = new THREE.MeshStandardMaterial({
    color: 0xff6e1a,
    emissive: 0xff5a12,
    emissiveIntensity: 1.6,
    roughness: 0.3,
    metalness: 0.0,
  });
  const cyan = new THREE.MeshStandardMaterial({
    color: 0x3adcf0,
    emissive: 0x22c8e8,
    emissiveIntensity: 1.35,
    roughness: 0.2,
    metalness: 0.1,
  });
  const amber = new THREE.MeshStandardMaterial({
    color: 0xf4b64c,
    emissive: 0xf0a028,
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.1,
  });
  const oxblood = new THREE.MeshStandardMaterial({
    color: 0x7a1a16,
    roughness: 0.82,
    metalness: 0.04,
  });
  mats.set("M_AerthFlow", aerth);
  mats.set("M_SiloStage1", s1);
  mats.set("M_SiloStage2", s2);
  mats.set("M_SiloStage3", s3);
  mats.set("M_EmissiveFire", fire);
  mats.set("M_EmissiveCyan", cyan);
  mats.set("M_EmissiveAmber", amber);
  mats.set("M_Oxblood", oxblood);
  disposables.push(aerth, s1, s2, s3, fire, cyan, amber, oxblood);

  const createWaterMaterial = () => {
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: uniforms.uTime,
        uLevel: uniforms.uWaterLevel,
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uLevel;
        varying vec3 vWorld;
        void main() {
          float r = length(vWorld.xz);
          float w1 = sin(vWorld.x * 1.9 + uTime * 1.8) * cos(vWorld.z * 1.7 - uTime * 1.4);
          float w2 = sin((vWorld.x - vWorld.z) * 3.1 + uTime * 2.5);
          float caustic = smoothstep(0.35, 0.92, 0.5 + 0.35 * w1 + 0.25 * w2);
          // Clear spring turquoise in Reserve Pools; deeper luminous mineral glow near central Aerth chasm
          vec3 deep = vec3(0.06, 0.38, 0.50);
          vec3 spring = vec3(0.18, 0.72, 0.82);
          vec3 foam = vec3(0.76, 0.96, 1.00);
          float rimFoam = smoothstep(9.5, 10.25, r) + smoothstep(4.55, 4.15, r) * 0.7;
          vec3 col = mix(deep, spring, 0.45 + 0.45 * uLevel);
          col = mix(col, foam, clamp(caustic * 0.26 + rimFoam * 0.32, 0.0, 0.8));
          float alpha = mix(0.68, 0.90, clamp(uLevel * 0.8 + 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    disposables.push(m);
    return m;
  };

  return {
    resolve(slotName, fallback) {
      return mats.get(slotName) ?? fallback;
    },
    createWaterMaterial,
    uniforms,
    textureCount,
    dispose() {
      for (const d of disposables) d.dispose();
      mats.clear();
    },
  };
}
