"""Mesh and texture tools for wardrobe pieces. Everything works on Astra's A01 rest pose, in metres (Y up, +Z front).

Mesh   positions, normals, joints, weights, 13 corrective morphs, uv, triangles
read   garment parts out of a dressed GLB           clip     cut along a smooth line (a neckline, a hem)
near   copy skinning from the closest surface       unwrap   own UVs (xatlas), so nothing stretches at the sides
bake   paint by 3D position: colour and height go in, colour and normal images come out
write  one GLB that wardrobe/wear.js can load
"""
import io, json, struct
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

KIND = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Mesh:
    """Per-vertex arrays in `a` and triangles `T`: position P, normal N, joints J, weights W, UV U, and C, the
    body's 13 correctives as metres along the normal (all hero/deform.js keeps of them)."""

    def __init__(self, T, **a):
        self.T, self.a = np.asarray(T, np.int64), a

    def __getattr__(self, k):
        if k in ('a', 'T'):
            raise AttributeError(k)
        try:
            return self.a[k]
        except KeyError:
            raise AttributeError(k) from None

    def copy(self):
        return Mesh(self.T.copy(), **{k: v.copy() for k, v in self.a.items()})

    def take(self, keep):
        """Only the vertices in `keep` (mask) and the triangles wholly inside it."""
        T = self.T[keep[self.T].all(1)]
        used = np.unique(T)
        to = np.full(len(self.P), -1)
        to[used] = np.arange(len(used))
        return Mesh(to[T], **{k: v[used] for k, v in self.a.items()})

    def weld(self, tol=1e-5):
        """Join vertices at the same place (drops UVs: call before unwrap)."""
        _, first, back = np.unique(np.round(self.P / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        T = back.reshape(-1)[self.T]
        T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
        return Mesh(T, **{k: v[first] for k, v in self.a.items() if k != 'U'})

    def parts(self):
        """The separate pieces, biggest first."""
        e, _ = self.edges()
        n = len(self.P)
        _, l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False)
        return [self.take(l == c) for c in np.argsort(-np.bincount(l))]

    def face_out(self):
        """Turn triangles so they face the way the normals do."""
        f = np.cross(self.P[self.T[:, 1]] - self.P[self.T[:, 0]], self.P[self.T[:, 2]] - self.P[self.T[:, 0]])
        back = (f * self.N[self.T].sum(1)).sum(1) < 0
        self.T[back] = self.T[back][:, ::-1]
        return self

    def smooth_normals(self):
        f = np.cross(self.P[self.T[:, 1]] - self.P[self.T[:, 0]], self.P[self.T[:, 2]] - self.P[self.T[:, 0]])
        n = np.zeros_like(self.P)
        for k in range(3):
            np.add.at(n, self.T[:, k], f)
        self.a['N'] = unit(n)
        return self

    def edges(self):
        e = np.sort(np.concatenate([self.T[:, [0, 1]], self.T[:, [1, 2]], self.T[:, [2, 0]]]), 1)
        return np.unique(e, axis=0, return_counts=True)

    def rim(self):
        """Mask of vertices on an open edge."""
        e, n = self.edges()
        m = np.zeros(len(self.P), bool)
        m[e[n == 1]] = True
        return m

    def relax(self, times, amount=0.5, hold=None):
        """Laplacian smoothing of positions; `hold` (0..1 per vertex) keeps a vertex where it is."""
        e, _ = self.edges()
        deg = np.bincount(e.ravel(), minlength=len(self.P))[:, None]
        move = amount * (1 if hold is None else (1 - hold)[:, None])
        for _ in range(times):
            s = np.zeros_like(self.P)
            np.add.at(s, e[:, 0], self.P[e[:, 1]])
            np.add.at(s, e[:, 1], self.P[e[:, 0]])
            self.a['P'] = self.P + move * (s / np.maximum(deg, 1) - self.P)
        return self

    def split(self):
        """Each triangle into four."""
        e = np.sort(np.concatenate([self.T[:, [0, 1]], self.T[:, [1, 2]], self.T[:, [2, 0]]]), 1)
        u, back = np.unique(e, axis=0, return_inverse=True)
        n, m = len(self.P), len(self.T)
        ab, bc, ca = (n + back.reshape(-1)[i * m:(i + 1) * m] for i in range(3))
        a, b, c = self.T.T
        out = self._blend(u[:, 0], u[:, 1], np.full(len(u), 0.5))
        out.T = np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
        return out

    def _blend(self, i, j, t):
        """This mesh's vertices plus new ones at `t` between i and j."""
        new = {}
        for k, v in self.a.items():
            if k in ('J', 'W'):
                continue
            s = t.reshape(-1, *[1] * (v.ndim - 1))
            new[k] = np.concatenate([v, (v[i] * (1 - s) + v[j] * s).astype(v.dtype)])
        full = np.zeros((len(i), 68), np.float32)
        r = np.arange(len(i))
        for k in range(4):
            np.add.at(full, (r, self.J[i, k]), self.W[i, k] * (1 - t))
            np.add.at(full, (r, self.J[j, k]), self.W[j, k] * t)
        J, W = four(full)
        new['J'], new['W'] = np.concatenate([self.J, J]), np.concatenate([self.W, W])
        if 'N' in new:
            new['N'] = unit(new['N'])
        return Mesh(self.T, **new)


def four(full):
    """The four strongest joints, strongest first (hero/deform.js needs that order), adding up to 1."""
    J = np.argsort(-full, axis=1)[:, :4]
    W = np.take_along_axis(full, J, 1)
    return J.astype(np.uint16), (W / W.sum(1, keepdims=True)).astype(np.float32)


def bytes4(J, W):
    """Joints and weights as bytes: adding up to exactly 1, and still strongest first after rounding."""
    w = np.round(W * 255).astype(int)
    w[:, 0] += 255 - w.sum(1)
    o = np.argsort(-w, axis=1, kind='stable')
    return np.take_along_axis(J, o, 1).astype(np.uint8), np.take_along_axis(w, o, 1).astype(np.uint8)


def join(*meshes):
    keys = set.intersection(*(set(m.a) for m in meshes))
    at = np.cumsum([0] + [len(m.P) for m in meshes])
    return Mesh(np.concatenate([m.T + o for m, o in zip(meshes, at)]), **{k: np.concatenate([m.a[k] for m in meshes]) for k in keys})


class Source:
    """A dressed GLB on Astra's skeleton."""

    def __init__(self, path):
        b = open(path, 'rb').read()
        n = struct.unpack('<I', b[12:16])[0]
        self.j, self.bin = json.loads(b[20:20 + n]), b[28 + n:]

    def _rows(self, view, kind, wide, count, offset=0):
        v, dt = self.j['bufferViews'][view], np.dtype(KIND[kind])
        off, step = v.get('byteOffset', 0) + offset, v.get('byteStride') or dt.itemsize * wide
        raw = np.frombuffer(self.bin, np.uint8, count=step * (count - 1) + dt.itemsize * wide, offset=off)
        rows = np.lib.stride_tricks.as_strided(raw, (count, dt.itemsize * wide), (step, 1))
        return np.ascontiguousarray(rows).view(dt).reshape(count, wide)

    def acc(self, i):
        a = self.j['accessors'][i]
        dt, w = np.dtype(KIND[a['componentType']]), WIDE[a['type']]
        out = self._rows(a['bufferView'], a['componentType'], w, a['count'], a.get('byteOffset', 0)) if 'bufferView' in a else np.zeros((a['count'], w), dt)
        if 'sparse' in a:
            s, out = a['sparse'], out.copy()
            i, v = s['indices'], s['values']
            out[self._rows(i['bufferView'], i['componentType'], 1, s['count'], i.get('byteOffset', 0))[:, 0]] = self._rows(v['bufferView'], a['componentType'], w, s['count'], v.get('byteOffset', 0))
        if a.get('normalized'):
            out = out.astype(np.float32) / np.iinfo(dt).max
        return out

    def part(self, mesh, material=None):
        out = []
        for m in self.j['meshes']:
            if m['name'] != mesh:
                continue
            for p in m['primitives']:
                if material and self.j['materials'][p['material']]['name'] not in material.split():
                    continue
                t = p['attributes']
                n = self.j['accessors'][t['POSITION']]['count']
                N = self.acc(t['NORMAL']).astype(np.float64)
                C = np.stack([(self.acc(k['POSITION']) * N).sum(1) for k in p['targets']], 1) if p.get('targets') else np.zeros((n, 13))
                a = dict(P=self.acc(t['POSITION']).astype(np.float64), N=N, J=self.acc(t['JOINTS_0']).astype(np.uint16), W=self.acc(t['WEIGHTS_0']).astype(np.float32), C=C.astype(np.float32))
                if 'TEXCOORD_0' in t:
                    a['U'] = self.acc(t['TEXCOORD_0'])
                out.append(Mesh(self.acc(p['indices']).reshape(-1, 3), **a))
        assert out, (mesh, material)
        return join(*out) if len(out) > 1 else out[0]

    def image(self, material):
        m = next(m for m in self.j['materials'] if m['name'] == material)
        i = self.j['images'][self.j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
        v = self.j['bufferViews'][i['bufferView']]
        o = v.get('byteOffset', 0)
        return Image.open(io.BytesIO(self.bin[o:o + v['byteLength']])).convert('RGB')


def clip(m, field):
    """Keep where field(P) > 0 (or a per-vertex array), cutting triangles exactly along the line."""
    f = field(m.P) if callable(field) else field
    f = np.where(np.abs(f) < 1e-7, 1e-7, f)
    inside = f > 0
    e, _ = m.edges()
    cut = e[inside[e[:, 0]] != inside[e[:, 1]]]
    out = m._blend(cut[:, 0], cut[:, 1], f[cut[:, 0]] / (f[cut[:, 0]] - f[cut[:, 1]]))
    n = len(m.P)
    at = {tuple(c): n + i for i, c in enumerate(cut)}
    mid = lambda a, b: at[(a, b) if a < b else (b, a)]
    k = inside[m.T].sum(1)
    T = [m.T[k == 3]]
    extra = []
    for t in m.T[(k == 1) | (k == 2)]:
        t = list(map(int, t))
        lone = [i for i in range(3) if inside[t[i]] == (inside[t].sum() == 1)][0]
        a, b, c = t[lone], t[(lone + 1) % 3], t[(lone + 2) % 3]
        ab, ca = mid(a, b), mid(a, c)
        extra += [[a, ab, ca]] if inside[a] else [[ab, b, c], [ab, c, ca]]
    if extra:
        T.append(np.array(extra))
    out.T = np.concatenate(T)
    return out.take(np.ones(len(out.P), bool))


def near(P, src, k=6, N=None):
    """Joints, weights and correctives for points P from the closest vertices of src (same-facing ones when N is given)."""
    d, i = cKDTree(src.P).query(P, k=k)
    w = 1 / np.maximum(d, 1e-4) ** 2
    if N is not None:
        w = w * (0.02 + np.clip((src.N[i] * N[:, None]).sum(2), 0, 1))
    w /= w.sum(1, keepdims=True)
    full, r = np.zeros((len(P), 68), np.float32), np.arange(len(P))
    for a in range(k):
        for b in range(4):
            np.add.at(full, (r, src.J[i[:, a], b]), src.W[i[:, a], b] * w[:, a])
    J, W = four(full)
    return dict(J=J, W=W, C=np.einsum('na,nab->nb', w, src.C[i]).astype(np.float32))


def outward(P, src):
    """Signed distance of P from src's surface (+ is outside) and the outward direction there."""
    d, i = cKDTree(src.P).query(P, k=4)
    w = 1 / np.maximum(d, 1e-5)
    w /= w.sum(1, keepdims=True)
    n = unit((src.N[i] * w[..., None]).sum(1))
    return ((P - (src.P[i] * w[..., None]).sum(1)) * n).sum(1), n


def edge_band(m, depth, inward):
    """Fold every open edge in by `depth` along `inward` (n,3), so cloth has thickness at its edges."""
    e = np.concatenate([m.T[:, [0, 1]], m.T[:, [1, 2]], m.T[:, [2, 0]]])
    _, first, n = np.unique(np.sort(e, 1), axis=0, return_index=True, return_counts=True)
    e = e[first[n == 1]]
    v = np.unique(e)
    to = np.full(len(m.P), -1)
    to[v] = len(m.P) + np.arange(len(v))
    out = {k: np.concatenate([a, a[v]]) for k, a in m.a.items()}
    out['P'][len(m.P):] += depth * inward[v]
    a, b = e.T
    return Mesh(np.concatenate([m.T, np.stack([b, a, to[a]], 1), np.stack([b, to[a], to[b]], 1)]), **out)


def unwrap(m, size=1024):
    import xatlas
    at = xatlas.Atlas()
    at.add_mesh(m.P.astype(np.float32), m.T.astype(np.uint32), m.N.astype(np.float32))
    c, p = xatlas.ChartOptions(), xatlas.PackOptions()
    c.max_cost, c.normal_seam_weight, c.max_iterations = 8.0, 1.0, 2
    p.resolution, p.padding, p.bilinear = size, 6, True
    at.generate(c, p)
    v, T, U = at[0]
    out = Mesh(T, **{k: a[v] for k, a in m.a.items() if k != 'U'})
    out.a['U'] = U.astype(np.float32)
    return out


def texels(m, size):
    """Which triangle and where, for every texel: (mask, triangle, barycentric)."""
    tri = np.full((size, size), -1, np.int32)
    bar = np.zeros((size, size, 3), np.float32)
    q = m.U[m.T] * size - 0.5
    lo, hi = np.floor(q.min(1)).astype(int) - 1, np.ceil(q.max(1)).astype(int) + 1
    for t, (a, b, c) in enumerate(q):
        x0, y0 = np.maximum(lo[t], 0)
        x1, y1 = np.minimum(hi[t], size - 1)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9 or x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det
        w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det
        u = 1 - v - w
        ok = (u > -1e-4) & (v > -1e-4) & (w > -1e-4)
        tri[Y[ok], X[ok]] = t
        bar[Y[ok], X[ok]] = np.stack([u[ok], v[ok], w[ok]], 1)
    return tri >= 0, tri, bar


def bake(m, paint, size=1024, bump=1.0):
    """paint(P, N, attr) -> dict(color (n,3) sRGB 0..1, height (n,) metres[, alpha (n,)]
    [, normal (n,3): the real surface's direction there, when the mesh is a lighter copy of it]).
    Returns the colour, normal and (when alpha is given) RGBA images."""
    mask, tri, bar = texels(m, size)
    # carry the paint a few texels past each island, so mip-mapped edges do not show the gap
    dist, (iy, ix) = distance_transform_edt(~mask, return_indices=True)
    fill = dist < 7
    y, x = np.nonzero(mask)
    T, B = m.T[tri[y, x]], bar[y, x][..., None]
    attr = {k: (m.a[k][T] * (B if m.a[k].ndim == 2 else B[..., 0])).sum(1) for k in m.a if k not in ('J', 'W', 'C')}
    out = paint(attr['P'], unit(attr['N']), attr)
    color = np.zeros((size, size, 3), np.float32)
    color[y, x] = np.clip(out['color'], 0, 1)
    H = np.zeros((size, size), np.float32)
    H[y, x] = out.get('height', 0)
    H[fill] = H[iy[fill], ix[fill]]
    color = color[iy, ix]             # all the way, so no far mip or thin island picks up black
    # metres per texel, from the unwrapped area
    p, q = m.P[m.T], m.U[m.T] * size
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1).sum()
    e1, e2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    flat = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()
    step = np.sqrt(area / flat)
    gy, gx = np.gradient(H, step)
    # a mirrored island turns its bumps over
    n = np.stack([-gx * bump, gy * bump, np.ones_like(H)], 2)
    if 'normal' in out:
        # which way the image's right and up run on the mesh, per triangle
        d1, d2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
        det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
        det = np.where(np.abs(det) < 1e-9, 1e-9, det)[:, None]
        t = tri[y, x]
        right, up = ((d1 * e2[:, 1:] - d2 * e1[:, 1:]) / det)[t], ((d1 * e2[:, :1] - d2 * e1[:, :1]) / det)[t]
        low, real = unit(attr['N']), unit(out['normal'])
        right = unit(right - low * (right * low).sum(1, keepdims=True))
        up = unit(up - low * (up * low).sum(1, keepdims=True))
        z = np.maximum((real * low).sum(1), .25)
        s = np.zeros_like(n)
        s[y, x, 0], s[y, x, 1] = (real * right).sum(1) / z, (real * up).sum(1) / z
        s[fill] = s[iy[fill], ix[fill]]
        n[..., :2] += np.clip(s[..., :2], -2.5, 2.5)
    n[~mask & (dist > 6)] = (0, 0, 1)
    img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    res = dict(color=img(color), normal=img(unit(n) * 0.5 + 0.5), texel=step)
    if 'alpha' in out:
        A = np.zeros((size, size), np.float32)
        A[y, x] = out['alpha']
        A[fill] = A[iy[fill], ix[fill]]
        res['color'] = img(np.dstack([color, A]))
    return res


class Photo:
    """One of MC 03's planar garment photos, read by body position. `m` is a mesh drawn with it."""

    def __init__(self, image, m):
        self.lum = np.asarray(image.convert('L')).astype(np.float32) / 255
        q, first = np.unique(np.round(m.P[:, :2], 4), axis=0, return_index=True)
        self.line = LinearNDInterpolator(q, m.U[first])
        self.near = NearestNDInterpolator(q, m.U[first])

    def at(self, field, P):
        h, w = self.lum.shape
        u = self.line(P[:, :2])
        gap = np.isnan(u[:, 0])
        u[gap] = self.near(P[gap, :2])
        return map_coordinates(field, [u[:, 1] * h - 0.5, u[:, 0] * w - 0.5], order=1, mode='nearest')

    def folds(self, fine=1.2, wide=26):
        """The photo's folds alone: brightness without the large-scale light and the pixel noise."""
        return gaussian_filter(self.lum, fine) / np.maximum(gaussian_filter(self.lum, wide), 0.02) - 1


_lattice = np.random.default_rng(7).random((64, 64, 64)).astype(np.float32)


def noise(P, scale, octaves=3):
    """Smooth noise in -1..1; `scale` is the feature size in metres (one number or one per axis)."""
    out, amp, tot = 0, 1, 0
    q = P / np.asarray(scale)
    for _ in range(octaves):
        out = out + amp * map_coordinates(_lattice, (q % 64).T, order=1, mode='grid-wrap')
        tot += amp
        q, amp = q * 2.03 + 11.3, amp * 0.5
    return (out / tot * 2 - 1).astype(np.float32)


def write(path, parts, like):
    """parts: [(name, mesh, material dict(color/normal images, factor, rough, metal, blend, name))]."""
    src = like.j
    skin = src['skins'][0]
    names = [src['nodes'][i]['name'] for i in skin['joints']]
    j = dict(asset=dict(version='2.0', generator='BHLab tools/wardrobe'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], accessors=[], bufferViews=[], buffers=[], skins=[])
    blob = bytearray()

    def view(raw, target=None):
        while len(blob) % 4:
            blob.append(0)
        v = dict(buffer=0, byteOffset=len(blob), byteLength=len(raw))
        if target:
            v['target'] = target
        blob.extend(raw)
        j['bufferViews'].append(v)
        return len(j['bufferViews']) - 1

    def acc(a, kind, target=34962, norm=False, span=False):
        a = np.ascontiguousarray(a)
        code = {np.dtype(v): k for k, v in KIND.items()}[a.dtype]
        d = dict(bufferView=view(a.tobytes(), target), componentType=code, count=len(a), type=kind)
        if norm:
            d['normalized'] = True
        if span:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        j['accessors'].append(d)
        return len(j['accessors']) - 1

    def texture(im, quality):
        f = io.BytesIO()
        if im.mode == 'RGBA':
            im.save(f, 'PNG')
        else:
            im.save(f, 'JPEG', quality=quality, subsampling=0)
        j['images'].append(dict(bufferView=view(f.getvalue()), mimeType='image/png' if im.mode == 'RGBA' else 'image/jpeg'))
        j['textures'].append(dict(sampler=0, source=len(j['images']) - 1))
        return dict(index=len(j['textures']) - 1)

    # the skeleton, as the source has it
    at = {}
    for i in skin['joints']:
        n = src['nodes'][i]
        at[i] = len(j['nodes'])
        j['nodes'].append({k: v for k, v in n.items() if k in ('name', 'translation', 'rotation', 'scale')})
    kids = set()
    for i in skin['joints']:
        c = [at[c] for c in src['nodes'][i].get('children', []) if c in at]
        kids |= set(c)
        if c:
            j['nodes'][at[i]]['children'] = c
    roots = [at[i] for i in skin['joints'] if at[i] not in kids]
    j['skins'].append(dict(joints=[at[i] for i in skin['joints']], inverseBindMatrices=acc(like.acc(skin['inverseBindMatrices']), 'MAT4', None)))
    j['scenes'][0]['nodes'] = roots
    for name, m, mat in parts:
        g = dict(name=mat.get('name', name), doubleSided=mat.get('double', True), pbrMetallicRoughness=dict(roughnessFactor=mat.get('rough', 0.85), metallicFactor=mat.get('metal', 0)))
        if 'factor' in mat:
            g['pbrMetallicRoughness']['baseColorFactor'] = [*(np.asarray(mat['factor']) ** 2.2).tolist(), 1]
        if 'color' in mat:
            g['pbrMetallicRoughness']['baseColorTexture'] = texture(mat['color'], 88)
        if 'normal' in mat:
            g['normalTexture'] = texture(mat['normal'], 86)
        if mat.get('blend'):
            g['alphaMode'] = 'BLEND'
        j['materials'].append(g)
        J, W = bytes4(m.J, m.W)
        t = dict(POSITION=acc(m.P.astype(np.float32), 'VEC3', span=True), NORMAL=acc(m.N.astype(np.float32), 'VEC3'), JOINTS_0=acc(J, 'VEC4'), WEIGHTS_0=acc(W, 'VEC4', norm=True))
        if 'U' in m.a:
            t['TEXCOORD_0'] = acc(m.U.astype(np.float32), 'VEC2')
        if np.abs(m.C).max() > 1e-6:
            # correctives in micrometres, packed four to an attribute the way hero/deform.js draws them
            c = np.clip(np.round(np.pad(m.C, ((0, 0), (0, 3))) * 1e6), -32767, 32767).astype(np.int16)
            for k in range(4):
                t[f'_CORRECT{k}'] = acc(c[:, 4 * k:4 * k + 4], 'VEC4')
        p = dict(attributes=t, indices=acc(m.T.astype(np.uint16 if len(m.P) < 65536 else np.uint32).reshape(-1), 'SCALAR', 34963), material=len(j['materials']) - 1)
        j['meshes'].append(dict(name=name, primitives=[p]))
        j['nodes'].append(dict(name=name, mesh=len(j['meshes']) - 1, skin=0))
        j['scenes'][0]['nodes'].append(len(j['nodes']) - 1)
    assert [j['nodes'][i]['name'] for i in j['skins'][0]['joints']] == names
    while len(blob) % 4:
        blob.append(0)
    j['buffers'].append(dict(byteLength=len(blob)))
    head = json.dumps(j, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
    print(path, len(blob) // 1024, 'KB', {n: (len(m.P), len(m.T)) for n, m, _ in parts})
