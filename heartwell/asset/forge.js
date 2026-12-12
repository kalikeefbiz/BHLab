// Coordinates in metres, Y up. All angular dimensions are radians. +Z is the public face.
// Geometry is collected in local frames, then welded into indexed draw batches per rigid body.
import * as T from "three";

export const TAU = Math.PI * 2,
  HALF = Math.PI / 2,
  PI = Math.PI;
const v = new T.Vector3(),
  n = new T.Vector3();
const quaternion = new T.Quaternion(),
  scale = new T.Vector3(),
  euler = new T.Euler();
function matrix(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new T.Matrix4().compose(
    v.set(x, y, z),
    quaternion.setFromEuler(euler.set(rx, ry, rz, "YXZ")),
    scale.set(sx, sy, sz),
  );
}
function geometry(pos, norm, uv, indices, edge) {
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(norm, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  if (edge) g.setAttribute("edge", new T.Float32BufferAttribute(edge, 1));
  g.setIndex(indices);
  return g;
}
// A profile is ordered from the bottom outwards and then up, in radius / height pairs.
// Duplicate vertices at profile breaks keep machined facets separate from polished sides.
function turn(profile, count, arc = TAU, flat = false) {
  let pos = [],
    norm = [],
    uv = [],
    indices = [],
    edge = [],
    distance = 0;
  for (let j = 1; j < profile.length; j++) {
    let [a, y, e = 0] = profile[j - 1],
      [b, h, f = 0] = profile[j];
    let dy = h - y,
      dr = b - a,
      length = Math.hypot(dy, dr);
    if (length === 0) continue;
    let start = pos.length / 3;
    for (let i = 0; i < (flat ? count : count + 1); i++) {
      let theta = (arc * i) / count,
        s = Math.sin(theta),
        c = Math.cos(theta);
      let ns = flat ? Math.sin(theta + arc / (2 * count)) : s;
      let nc = flat ? Math.cos(theta + arc / (2 * count)) : c;
      pos.push(s * a, y, c * a, s * b, h, c * b);
      let normal = [(dy * ns) / length, -dr / length, (dy * nc) / length];
      norm.push(...normal, ...normal);
      if (flat) {
        // Attribute interpolation isn't appropriate for hex nuts. Emit the right edge too.
        let angle = (arc * (i + 1)) / count;
        pos.push(Math.sin(angle) * a, y, Math.cos(angle) * a, Math.sin(angle) * b, h, Math.cos(angle) * b);
        norm.push(...normal, ...normal);
        uv.push(
          theta * a,
          distance,
          theta * b,
          distance + length,
          angle * a,
          distance,
          angle * b,
          distance + length,
        );
        edge.push(e, f, e, f);
      } else {
        if (!a || !b) uv.push(s * a, c * a, s * b, c * b);
        else uv.push(theta * a, distance, theta * b, distance + length);
        edge.push(e, f);
      }
      if (i < count) {
        let k = start + i * (flat ? 4 : 2);
        if (a) indices.push(k, k + 2, k + 1);
        if (b) indices.push(k + 1, k + 2, k + 3);
      }
    }
    distance += length;
  }
  return geometry(pos, norm, uv, indices, edge);
}
// Convex face on XY, CCW viewed from the front. The optional inset leaves a real edge bevel.
function plate(points, d, b) {
  let pos = [],
    norm = [],
    uv = [],
    indices = [],
    edge = [];
  const count = points.length;
  const inner = points.map(([x, y], i) => {
    let [u, w] = points[(i + count - 1) % count],
      [p, q] = points[(i + 1) % count];
    let A = Math.atan2(y - w, x - u),
      B = Math.atan2(q - y, p - x);
    let m = b / Math.max(0.25, 1 + Math.cos(B - A));
    return [x - m * (Math.sin(A) + Math.sin(B)), y + m * (Math.cos(A) + Math.cos(B))];
  });
  for (let sign of [1, -1]) {
    let k = pos.length / 3;
    for (let [x, y] of inner) {
      pos.push(x, y, (sign * d) / 2);
      norm.push(0, 0, sign);
      uv.push(x, y);
      edge.push(0);
    }
    for (let i = 2; i < count; i++)
      sign > 0 ? indices.push(k, k + i - 1, k + i) : indices.push(k, k + i, k + i - 1);
  }
  function quad(a, b, c, d, e) {
    let k = pos.length / 3;
    let ab = new T.Vector3(...b).sub(v.set(...a)),
      ac = new T.Vector3(...d).sub(v.set(...a));
    let w = ab.length(),
      l = ac.length();
    ab.cross(ac).normalize();
    pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) norm.push(ab.x, ab.y, ab.z);
    uv.push(0, 0, w, 0, w, l, 0, l);
    edge.push(e, e, e, e);
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  for (let i = 0; i < count; i++) {
    let j = (i + 1) % count,
      a = points[i],
      c = points[j],
      m = inner[i],
      l = inner[j],
      h = d * 0.5 - b;
    quad([...a, -h], [...c, -h], [...c, h], [...a, h], 0);
    if (b) {
      quad([...a, h], [...c, h], [...l, h + b], [...m, h + b], 1);
      quad([...m, -h - b], [...l, -h - b], [...c, -h], [...a, -h], 1);
    }
  }
  return geometry(pos, norm, uv, indices, edge);
}
const axisMatrix = {
  x: new T.Matrix4().makeRotationZ(-HALF),
  y: new T.Matrix4(),
  z: new T.Matrix4().makeRotationX(HALF),
};
const yUp = new T.Vector3(0, 1, 0);
export function sections(radius, lod) {
  if (radius < 0.04) return lod > 1 ? 8 : 5;
  if (radius < 0.12) return [6, 8, 12][lod];
  if (radius < 0.35) return [8, 12, 20][lod];
  if (radius < 1) return [12, 20, 32][lod];
  if (radius < 4) return [20, 36, 56][lod];
  return [40, 72, 120][lod];
}
export class Forge {
  constructor(scene, body, transform = new T.Matrix4()) {
    this.scene = scene;
    this.body = body;
    this.transform = transform;
    this.lod = scene.lod;
  }
  move(m) {
    return new Forge(this.scene, this.body, this.transform.clone().multiply(m));
  }
  at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    return this.move(matrix(x, y, z, ry, rx, rz, s));
  }
  mirrorX() {
    return this.move(new T.Matrix4().makeScale(-1, 1, 1));
  }
  rotate(ry, rx = 0, rz = 0) {
    return this.at(0, 0, 0, ry, rx, rz);
  }
  around(count, r, fn, start = 0) {
    for (let i = 0; i < count; i++) {
      let a = start + (i * TAU) / count;
      fn(this.at(Math.sin(a) * r, 0, Math.cos(a) * r, a), i, a);
    }
  }
  frame(name, object = new T.Group()) {
    object.name = name;
    this.transform.decompose(object.position, object.quaternion, object.scale);
    this.body.add(object);
    return object;
  }
  branch(name) {
    return new Forge(this.scene, this.frame(name));
  }
  cached(key, create) {
    let cache = this.scene.cache;
    if (!cache.has(key)) cache.set(key, create());
    return cache.get(key);
  }
  emit(mat, g, m) {
    let bins = this.scene.bins;
    if (!bins.has(this.body)) bins.set(this.body, new Map());
    let batches = bins.get(this.body),
      type = typeof mat === "string" ? "body" : mat;
    if (!batches.has(type)) batches.set(type, []);
    batches.get(type).push({ mat, g, m: m ? this.transform.clone().multiply(m) : this.transform });
  }
  box(mat, x, y, z, w, h, d, b = 0) {
    if (!this.lod && Math.max(w, h, d) < 0.19) return;
    b = this.lod ? Math.min(b, w * 0.23, h * 0.23, d * 0.35) : 0;
    if (b <= 0) {
      this.emit(
        mat,
        this.cached("box", () => new T.BoxGeometry()),
        matrix(x, y, z, 0, 0, 0, w, h, d),
      );
      return;
    }
    let a = w / 2,
      c = h / 2,
      q = b * 1.31;
    this.emit(
      mat,
      this.cached("p" + [w, h, d, b], () =>
        plate(
          [
            [-a + q, -c],
            [a - q, -c],
            [a, -c + q],
            [a, c - q],
            [a - q, c],
            [-a + q, c],
            [-a, c - q],
            [-a, -c + q],
          ],
          d,
          b,
        ),
      ),
      matrix(x, y, z),
    );
  }
  plate(mat, x, y, z, outline, d, b = 0) {
    this.emit(mat, plate(outline, d, this.lod ? b : 0), matrix(x, y, z));
  }
  lathe(mat, x, y, z, profile, axis = "y", count = 0, arc = TAU, flat = false) {
    let r = Math.max(...profile.map((p) => p[0]));
    count = count || Math.max(3, Math.ceil((sections(r, this.lod) * arc) / TAU));
    let g = this.cached("r" + [profile, count, arc, flat], () => turn(profile, count, arc, flat));
    this.emit(mat, g, matrix(x, y, z).multiply(axisMatrix[axis]));
  }
  can(mat, x, y, z, r, h, axis = "y", b = 0, count = 0) {
    if (!this.lod && r < 0.145 && h < 0.312) return;
    if (!this.lod && r < 0.057) {
      const xOffset = axis === "x" ? h : r * 1.67,
        yOffset = axis === "y" ? h : r * 1.67,
        zOffset = axis === "z" ? h : r * 1.67;
      this.box(mat, x, y, z, xOffset, yOffset, zOffset);
      return;
    }
    b = this.lod ? Math.min(r * 0.25, h * 0.32, b) : 0;
    let l = h / 2;
    let path = b
      ? [
          [0, -l],
          [r - b, -l],
          [r, -l + b, 1],
          [r, l - b],
          [r - b, l, 1],
          [0, l],
        ]
      : [
          [0, -l],
          [r, -l],
          [r, l],
          [0, l],
        ];
    this.lathe(mat, x, y, z, path, axis, count, TAU, count === 6);
  }
  ring(mat, x, y, z, r, thickness, h, axis = "y", b = 0, arc = TAU) {
    if (!this.lod && h < 0.06 && r < 1.7) return;
    let H = h / 2,
      a = r - thickness * 0.5,
      c = r + thickness * 0.5;
    b = this.lod ? Math.min(h * 0.4, thickness * 0.42, b) : 0;
    let path = b
      ? [
          [a, -H],
          [c - b, -H],
          [c, -H + b, 1],
          [c, H - b],
          [c - b, H, 1],
          [a, H],
          [a, -H],
        ]
      : [
          [a, -H],
          [c, -H],
          [c, H],
          [a, H],
          [a, -H],
        ];
    this.lathe(mat, x, y, z, path, axis, 0, arc);
  }
  torus(mat, x, y, z, r, t, axis = "y", arc = TAU) {
    let k = Math.max(4, Math.ceil((sections(r, this.lod) * arc) / TAU));
    const g = this.cached("t" + [r, t, k, arc], () => new T.TorusGeometry(r, t, [4, 6, 8][this.lod], k, arc));
    this.emit(mat, g, matrix(x, y, z, axis === "x" ? HALF : 0, axis === "y" ? -HALF : 0));
  }
  dome(mat, x, y, z, r, h) {
    let s = sections(r, this.lod);
    let g = this.cached("dome" + s, () => new T.SphereGeometry(1, s, [4, 6, 10][this.lod], 0, TAU, 0, HALF));
    this.emit(mat, g, matrix(x, y, z, 0, 0, 0, r, h, r));
  }
  between(a, b) {
    let p = new T.Vector3(...a),
      q = new T.Vector3(...b);
    let d = q.distanceTo(p);
    const rot = new T.Quaternion().setFromUnitVectors(yUp, q.clone().sub(p).normalize());
    return [this.move(new T.Matrix4().compose(p.lerp(q, 0.5), rot, v.setScalar(1))), d];
  }
  rod(mat, a, b, r, count = 0) {
    let [f, d] = this.between(a, b);
    if (d > 0) f.can(mat, 0, 0, 0, r, d, "y", 0, count);
  }
  beam(mat, a, b, w, t = w, bevel = 0) {
    let [f, d] = this.between(a, b);
    if (d > 0) f.box(mat, 0, 0, 0, w, d, t, bevel);
  }
  // Sweep a route with short radius bends and long straight spans. Uniform curve sampling would
  // waste vertices on the straights and facet the elbows, so sample each bend explicitly.
  pipe(mat, r, points, bend = r * 1.8) {
    if (!this.lod && r < 0.09) return;
    if (points.length === 2) {
      this.rod(mat, ...points, r);
      return;
    }
    let p = points.map((a) => new T.Vector3(...a)),
      path = [p[0]];
    for (let j = 1; j < p.length - 1; j++) {
      const a = p[j - 1],
        b = p[j],
        c = p[j + 1];
      const d = Math.min(bend, a.distanceTo(b) * 0.49, c.distanceTo(b) * 0.49);
      const entry = b.clone().lerp(a, d / b.distanceTo(a)),
        exit = b.clone().lerp(c, d / b.distanceTo(c));
      let curve = new T.QuadraticBezierCurve3(entry, b, exit);
      path.push(...curve.getPoints([3, 5, 8][this.lod]));
    }
    path.push(p[p.length - 1]);
    // TubeGeometry expects uniform arc-length spacing. Index parameterization keeps the bend samples.
    class Route extends T.Curve {
      getPointAt(t, out = new T.Vector3()) {
        return out.copy(path[Math.round(t * (path.length - 1))]);
      }
      getTangentAt(t, out = new T.Vector3()) {
        const i = Math.round(t * (path.length - 1));
        let f = path[Math.min(i + 1, path.length - 1)].clone().sub(path[i]).normalize();
        let b = path[i]
          .clone()
          .sub(path[Math.max(0, i - 1)])
          .normalize();
        return out.addVectors(f, b).normalize();
      }
    }
    const g = new T.TubeGeometry(new Route(), path.length - 1, r, sections(r, this.lod), false);
    this.emit(mat, g);
  }
  face(material, x, y, z, w, h) {
    this.emit(
      material,
      this.cached("face", () => new T.PlaneGeometry()),
      matrix(x, y, z, 0, 0, 0, w, h, 1),
    );
  }
}
// Indexing by material is retained for editable interchange. In the game a single vertex palette
// covers the opaque fittings, which is much cheaper on mobile than one call per paint finish.
function pack(list, scene, isMetal) {
  let count = 0,
    length = 0;
  for (let { g } of list) {
    count += g.attributes.position.count;
    length += g.index?.count || g.attributes.position.count;
  }
  let position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    uv = new Float32Array(count * 2);
  let index = count > 65534 ? new Uint32Array(length) : new Uint16Array(length);
  let color = isMetal ? new Uint8Array(count * 3) : null;
  let finish = isMetal ? new Uint8Array(count * 4) : null;
  let inverse = new T.Matrix3(),
    bounds = [],
    a = 0,
    k = 0;
  if (isMetal) list.sort((a, b) => (a.mat < b.mat ? -1 : a.mat > b.mat ? 1 : 0));
  for (let { mat, g, m } of list) {
    let base = a,
      attrs = g.attributes,
      l = attrs.position.count;
    let sample = isMetal ? scene.palette[mat] : null;
    if (isMetal && !sample) throw Error("Unknown finish " + mat);
    if (isMetal && bounds.at(-1)?.name !== mat) bounds.push({ name: mat, start: k, vertex: a });
    inverse.getNormalMatrix(m);
    let variation = isMetal ? 0.86 + scene.random() * 0.18 : 1;
    let offset = scene.random() * 4;
    for (let j = 0; j < l; j++, a++) {
      v.fromBufferAttribute(attrs.position, j)
        .applyMatrix4(m)
        .toArray(position, 3 * a);
      n.fromBufferAttribute(attrs.normal, j)
        .applyNormalMatrix(inverse)
        .toArray(normal, 3 * a);
      uv[a * 2] = attrs.uv.getX(j) + (isMetal ? offset : 0);
      uv[a * 2 + 1] = attrs.uv.getY(j);
      if (isMetal) {
        const [albedo, metal, roughness, chips] = sample;
        color[3 * a] = Math.min(255, 255 * albedo.r * variation);
        color[3 * a + 1] = Math.min(255, 255 * albedo.g * variation);
        color[3 * a + 2] = Math.min(255, 255 * albedo.b * variation);
        finish[4 * a] = metal * 255;
        finish[4 * a + 1] = roughness * 255;
        finish[4 * a + 2] = chips * 255;
        finish[4 * a + 3] = (attrs.edge?.getX(j) || 0) * 255;
      }
    }
    const flip = m.determinant() < 0;
    for (let j = 0; j < (g.index?.count || l); j++) {
      let actual = flip ? j + 2 - (j % 3) * 2 : j;
      index[k++] = base + (g.index ? g.index.getX(actual) : actual);
    }
  }
  let g = new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(index, 1));
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("normal", new T.BufferAttribute(normal, 3));
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  if (isMetal) {
    g.setAttribute("color", new T.BufferAttribute(color, 3, true));
    g.setAttribute("finish", new T.BufferAttribute(finish, 4, true));
    g.userData.finishes = bounds;
  }
  g.computeBoundingSphere();
  return g;
}
export function assemble(scene) {
  for (let [body, batches] of scene.bins) {
    for (let [mat, list] of batches) {
      const solid = mat === "body";
      let ancestor = body;
      while (ancestor.parent && ancestor.parent !== scene.root) ancestor = ancestor.parent;
      let slot = ancestor.name + (body.name.endsWith("/ runner") ? "Runner" : "");
      if (slot === "bore") slot = "drill";
      let material = solid ? scene.alloys[slot] || scene.solid : mat;
      let mesh = new T.Mesh(pack(list, scene, solid), material);
      mesh.name = body.name + " / " + material.name;
      mesh.castShadow = solid;
      mesh.receiveShadow = solid;
      body.add(mesh);
    }
  }
  scene.bins.clear();
  scene.cache.clear();
}
