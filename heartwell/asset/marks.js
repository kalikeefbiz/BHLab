import * as T from "three";
// Paint masks are generated at build time for interchange and once per kit in a browser.
// The same engraved drop recurs on castings, tank numbers, brass badges and woven pennants.
function emblem(c, x, y, r, color) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.fillStyle = color;
  for (let i = 0; i < 16; i++) {
    c.fillRect(-0.08, -1, 0.16, 0.18);
    c.rotate(Math.PI / 8);
  }
  c.lineWidth = 0.148;
  c.strokeStyle = color;
  c.beginPath();
  c.arc(0, 0, 0.809, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.moveTo(0, -0.624);
  c.bezierCurveTo(0.03, -0.45, 0.4, -0.14, 0.4, 0.156);
  c.bezierCurveTo(0.4, 0.719, -0.4, 0.719, -0.4, 0.156);
  c.bezierCurveTo(-0.4, -0.085, -0.12, -0.393, 0, -0.624);
  c.fill();
  c.restore();
}
function caption(c, line, x, y, font, px, width, color) {
  c.save();
  c.fillStyle = color;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "bold " + px + "px " + font;
  let scale = width / c.measureText(line).width;
  c.translate(x, y);
  c.scale(scale, 1);
  c.fillText(line, 0, 0);
  c.restore();
}
const recipes = {
  core(c) {
    emblem(c, 256, 137, 130, "#ffac1c");
    caption(c, "HEARTWELL", 256, 333, "Arial, sans-serif", 106, 478, "#ffdf9b");
    c.fillStyle = "#efb03c";
    c.fillRect(18, 405, 476, 6);
    caption(c, "EXTRACTION DRILL CORE", 256, 461, "Arial, sans-serif", 49, 470, "#ffce6a");
  },
  filters(c) {
    emblem(c, 256, 158, 130, "#22191a");
    caption(c, "HEARTWELL", 256, 341, "Arial, sans-serif", 89, 495, "#22191a");
    caption(c, "PURIFICATION", 256, 426, "Arial, sans-serif", 50, 318, "#22191a");
    caption(c, "— SILOS —", 256, 478, "Arial, sans-serif", 48, 276, "#22191a");
  },
  reservoir(c) {
    emblem(c, 117, 256, 102, "#ffb522");
    for (let [i, word] of ["RESERVE", "POOL", "MODULE"].entries())
      caption(c, word, 367, 124 + i * 134, "serif", 108, word === "POOL" ? 148 : 240, "#fff0af");
  },
  flag(c) {
    c.fillStyle = "#e68a03";
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(512, 0);
    c.lineTo(512, 361);
    c.lineTo(256, 512);
    c.lineTo(0, 361);
    c.fill();
    c.strokeStyle = "#351913";
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(21, 0);
    c.lineTo(21, 350);
    c.lineTo(256, 487);
    c.lineTo(491, 350);
    c.lineTo(491, 0);
    c.stroke();
    emblem(c, 256, 213, 156, "#241917");
  },
  seal(c) {
    emblem(c, 256, 256, 248, "#311e18");
  },
  gilt(c) {
    emblem(c, 256, 256, 248, "#f6a816");
  },
  dial(c, staticPointer) {
    c.fillStyle = "#ead3ab";
    c.beginPath();
    c.arc(256, 256, 256, 0, Math.PI * 2);
    c.fill();
    c.save();
    c.translate(256, 256);
    c.rotate(-2.36);
    for (let i = 0; i <= 40; i++) {
      c.fillStyle = i > 32 ? "#9f220d" : "#231f20";
      let l = i % 5 === 0 ? 47 : 22;
      c.fillRect(-4, -224, i % 5 === 0 ? 11 : 7, l);
      c.rotate(4.72 / 40);
    }
    c.restore();
    caption(c, "bar", 256, 338, "serif", 54, 68, "#35221c");
    if (!staticPointer) return;
    c.save();
    c.translate(256, 256);
    c.rotate(0.72);
    c.fillStyle = "#181516";
    c.beginPath();
    c.moveTo(0, -184);
    c.lineTo(16, 57);
    c.lineTo(-16, 57);
    c.fill();
    c.restore();
  },
  tread(c) {
    c.fillStyle = "#18151a";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 512; i += 32) {
      c.fillStyle = "#42383a";
      c.fillRect(0, i, 512, 9);
      c.fillStyle = "#9e8061";
      c.fillRect(0, i, 512, 4);
      c.fillStyle = "#352f30";
      c.fillRect(i, 0, 11, 512);
      c.fillStyle = "#a59480";
      c.fillRect(i, 0, 7, 512);
      c.fillStyle = "#e1ba89";
      c.fillRect(i, 0, 2, 512);
    }
  },
};
export function mark(f, name, x, y, z, w, h) {
  let scene = f.scene;
  const dynamic = name === "dial" && !scene.bake;
  let ancestor = f.body;
  while (ancestor.parent && ancestor.parent !== scene.root) ancestor = ancestor.parent;
  const component = { pool: "pump", bore: "drill" }[ancestor.name] ?? ancestor.name;
  let key = "paint/" + name + (dynamic ? "/" + component : "");
  if (!scene.materials[key]) {
    let canvas = scene.canvas?.(512, 512);
    if (!canvas) return;
    let ctx = canvas.getContext("2d");
    recipes[name](ctx, scene.bake);
    let map = new T.CanvasTexture(canvas);
    map.name = name;
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    if (name === "tread") map.wrapS = map.wrapT = T.RepeatWrapping;
    scene.materials[key] = new T.MeshStandardMaterial({
      name: key,
      map,
      roughness: 0.57,
      metalness: 0.18,
      alphaTest: 0.46,
      emissive: 0x21190d,
      emissiveMap: map,
    });
    if (dynamic) {
      const dial = scene.materials[key];
      const needle = { value: 0 };
      dial.onBeforeCompile = (s) => {
        s.uniforms.hwAngle = needle;
        s.fragmentShader =
          "uniform float hwAngle;\n" +
          s.fragmentShader.replace(
            "#include <map_fragment>",
            `
          #include <map_fragment>
          vec2 p=vMapUv-.5;
          vec2 d=vec2(sin(hwAngle),cos(hwAngle));
          float line=abs(dot(p,vec2(-d.y,d.x)));
          float t=dot(p,d);
          float mask=step(-.095,t)*step(t,.36)*(1.-smoothstep(.009,.018,line));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.021,.009),mask);
        `,
          );
      };
      dial.customProgramCacheKey = () => "heartwell/dial-1";
      scene.motion.push((dt, s, time) => {
        const reading = Math.min(1.48, s[component] ?? 0);
        needle.value = -2.21 + reading * (2.975 + 0.031 * Math.sin(time * 16));
      });
    }
  }
  if (name === "tread") {
    // Keep a 54 mm pitch over runs of different lengths, including the short stair treads.
    const sheet = f.cached("mesh floor/" + w + "/" + h, () => {
      const g = new T.PlaneGeometry(w, h);
      const { uv } = g.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 0.864, (uv.getY(i) * h) / 0.864);
      return g;
    });
    f.at(x, y, z).emit(scene.materials[key], sheet);
  } else f.face(scene.materials[key], x, y, z, w, h);
}

export function grate(f, x, y, z, w, d) {
  if (f.lod === 2) mark(f.at(x, y + 0.003, z, 0, -Math.PI / 2), "tread", 0, 0, 0, w, d);
}
