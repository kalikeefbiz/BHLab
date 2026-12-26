"""The MC's neck, where it meets bare shoulders: python3 nape.py in.glb out.glb   (hero/MC-scan.glb; run once)

The grown neck (graft2.py) was a tube under a collar. In a tank it needs to run into the shoulders, and its strip of
the head's picture is only 280 pixels round, so painted grain turns to blotches there with a hard line under the jaw.
1. The nape slopes out to the shoulders and the throat runs down to the notch, both ending just under the skin of
   wardrobe/bare-arms.glb, whose collar (NECK in tools/wardrobe/bare.py) is drawn in to meet them.
2. The strip takes the colour of the skin right above it at every angle and eases into one tone, without grain.
"""
import io, json, struct, sys
import numpy as np
from PIL import Image

C = .015                                                        # the neck's axis, in z
TOP = 1.5505                                                    # the grown rings are below this
NAPE = [1.4625, 1.472, 1.482, 1.492, 1.502, 1.512, 1.521, 1.531, 1.541, 1.5505], [.103, .092, .0815, .073, .0655, .0595, .0550, .0510, .0475, .0452]
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


class Glb:
    def __init__(s, path):
        b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
        s.j, s.b = json.loads(b[20:20 + n]), bytearray(b[28 + n:])

    def array(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]
        t = np.dtype({5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[a['componentType']]); c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        return np.ndarray((a['count'], c), t, s.b, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride') or t.itemsize * c, t.itemsize))

    def part(s, name):
        return next(q for m in s.j['meshes'] for q in m['primitives'] if name in (m['name'], s.j['materials'][q['material']].get('name')))

    def picture(s, prim):
        t = s.j['materials'][prim['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
        i = s.j['textures'][t]['source']; v = s.j['bufferViews'][s.j['images'][i]['bufferView']]; o = v.get('byteOffset', 0)
        return i, Image.open(io.BytesIO(bytes(s.b[o:o + v['byteLength']])))

    def view(s, raw):
        s.b += b'\0' * (-len(s.b) % 4); s.j['bufferViews'].append(dict(buffer=0, byteOffset=len(s.b), byteLength=len(raw))); s.b += raw
        return len(s.j['bufferViews']) - 1

    def add(s, a, index=False):
        kind = {'<f4': 5126, '<u4': 5125, '<u2': 5123}[a.dtype.str]
        d = dict(bufferView=s.view(a.tobytes()), componentType=kind, count=len(a), type='SCALAR' if a.ndim == 1 else 'VEC%d' % a.shape[1])
        if not index and a.ndim > 1 and a.shape[1] == 3: d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        s.j['bufferViews'][-1]['target'] = 34963 if index else 34962; s.j['accessors'].append(d)
        return len(s.j['accessors']) - 1

    def texture(s, jpeg):
        s.j['images'].append(dict(mimeType='image/jpeg', bufferView=s.view(jpeg))); s.j['textures'].append(dict(source=len(s.j['images']) - 1, sampler=0))
        return len(s.j['textures']) - 1

    def prune(s):
        """Leave out whatever nothing points at any more."""
        def sift(key, holders):                                 # holders: (dict, field) pairs that point into the list `key`
            used = sorted({d[f] for d, f in holders}); new = {o: i for i, o in enumerate(used)}
            for d, f in holders: d[f] = new[d[f]]
            s.j[key] = [s.j[key][o] for o in used]
        prims = [q for m in s.j['meshes'] for q in m['primitives']]
        sift('materials', [(q, 'material') for q in prims])
        sift('textures', [(t, 'index') for m in s.j['materials'] for t in [*m.values(), *m['pbrMetallicRoughness'].values()] if isinstance(t, dict) and 'index' in t])
        sift('images', [(t, 'source') for t in s.j['textures']])
        sift('accessors', [(q['attributes'], k) for q in prims for k in q['attributes']] + [(q, 'indices') for q in prims] + [(t, k) for q in prims for t in q.get('targets', []) for k in t]
             + [(k, 'inverseBindMatrices') for k in s.j.get('skins', [])] + [(c, k) for a in s.j.get('animations', []) for c in a['samplers'] for k in ('input', 'output')])
        sift('bufferViews', [(d, 'bufferView') for a in s.j['accessors'] for d in (a, *(a.get('sparse', {}).get(k, {}) for k in ('indices', 'values'))) if 'bufferView' in d] + [(i, 'bufferView') for i in s.j['images']])

    def save(s, path, pictures):
        out, swap = bytearray(), {s.j['images'][i]['bufferView']: b for i, b in pictures.items()}
        for k, v in enumerate(s.j['bufferViews']):
            o = v.get('byteOffset', 0); d = swap.get(k) or s.b[o:o + v['byteLength']]
            out += b'\0' * (-len(out) % 4); v['byteOffset'], v['byteLength'] = len(out), len(d); out += d
        out += b'\0' * (-len(out) % 4); s.j['buffers'][0]['byteLength'] = len(out)
        t = json.dumps(s.j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
        open(path, 'wb').write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(t) + len(out), len(t), b'JSON') + t + struct.pack('<I4s', len(out), b'BIN\0') + out)


def cast(P, I, a, y):
    """How far out the surface is from the neck's axis, in direction a at height y."""
    d, s = np.array([np.sin(a), 0, np.cos(a)]), np.array([0, y, C]) - P[I[:, 0]]
    e, f = P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]
    h = np.cross(d, f); t = (e * h).sum(1); t[abs(t) < 1e-12] = 1e-12
    q = np.cross(s, e); u, v, r = (s * h).sum(1) / t, (d * q).sum(1) / t, (f * q).sum(1) / t
    k = (u >= -1e-4) & (v >= -1e-4) & (u + v <= 1.0001) & (r > .005)
    return r[k].max() if k.any() else np.nan


def shape(P, skin):
    """Neck points below TOP -> where they go."""
    x, y, z = P.T; r, a = np.hypot(x, z - C), np.arctan2(x, z - C); deg = np.degrees(abs(a))
    back, front = ramp(95, 150, deg), ramp(62, 25, deg)
    r = r + back * np.maximum(np.interp(y, *NAPE) - r, 0)
    end = ramp(1.505, 1.4625, y)
    y = y - .020 * front * end
    if skin is not None:                                        # the throat: over the skin, and under it at the very end
        S, I = skin[:2]
        for i in np.flatnonzero(front * end > 0):
            b = cast(S, I, a[i], y[i])
            if b == b: r[i] += front[i] * end[i] * (max(r[i], b + .0012) - r[i])
        r -= .003 * front * ramp(1.470, 1.4625, P[:, 1])
    r -= .004 * back * ramp(1.470, 1.4625, P[:, 1])
    return np.c_[r * np.sin(a), y, C + r * np.cos(a)]


def normals(P, I, N, k):
    """New normals for the points k, welded where points share a place."""
    _, w = np.unique(P.round(5), axis=0, return_inverse=True); w = w.ravel(); F = np.zeros((w.max() + 1, 3))
    n = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    for c in range(3): np.add.at(F, w[I[:, c]], n)
    F /= np.maximum(np.linalg.norm(F, axis=1, keepdims=True), 1e-12)
    N[k] = F[w[k]]


def relax(P, I, hold, turns=30):
    """Even out the join between the scan and the grown neck: hold is 1 where a point must stay."""
    _, one, w = np.unique(P.round(5), axis=0, return_index=True, return_inverse=True); w = w.ravel(); T = w[I]
    E = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0); E = E[E[:, 0] != E[:, 1]]
    X, free = P[one].copy(), 1 - hold[one]; n = np.bincount(E.ravel(), minlength=len(X)).clip(1)
    for _ in range(turns):
        for k in (.5, -.52):                                    # in and out again, so the neck gets no thinner
            S = np.zeros_like(X); np.add.at(S, E[:, 0], X[E[:, 1]]); np.add.at(S, E[:, 1], X[E[:, 0]])
            X += (S / n[:, None] - X) * k * free[:, None]
    return X[w]


def repaint(im, P, U, I):
    px = np.asarray(im.convert('RGB')).astype(np.float32); size = im.width; old = px.copy()
    strip = lambda uv: (uv[..., 1] * size > 1946) & (uv[..., 0] * size > 750) & (uv[..., 0] * size < 1036)
    inside = strip(U); ang = np.arctan2(P[:, 0], P[:, 2] - C)
    # the skin right above the strip, at every angle; at the back that is hair, so the sides are carried round
    k = ~inside & (P[:, 1] > 1.5505) & (P[:, 1] < 1.562) & (np.hypot(P[:, 0], P[:, 2] - C) < .085)
    see = old[(U[k, 1] * size).astype(int).clip(0, size - 1), (U[k, 0] * size).astype(int).clip(0, size - 1)]
    lum = see.mean(1); ok = abs(lum - np.median(lum)) < 22; see, at = see[ok], ang[k][ok]
    grid = np.radians(np.arange(-180, 180, 3)); d = (grid[:, None] - at[None] + np.pi) % (2 * np.pi) - np.pi
    w = np.exp(-(d / .11) ** 2) + 1e-5 * np.exp(-(d / .8) ** 2); above = (w @ see) / w.sum(1, keepdims=True); one = above.mean(0)
    tri = I[inside[I].all(1)]
    Q = np.full((size, size, 3), np.nan, np.float32)
    for t in tri:                                               # which place on the neck each pixel is
        uv = U[t] * size; lo, hi = np.floor(uv.min(0)).astype(int) - 2, np.ceil(uv.max(0)).astype(int) + 3
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); a, b, c = uv
        D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(D) < 1e-9: continue
        l0 = ((b[1] - c[1]) * (X + .5 - c[0]) + (c[0] - b[0]) * (Y + .5 - c[1])) / D; l1 = ((c[1] - a[1]) * (X + .5 - c[0]) + (a[0] - c[0]) * (Y + .5 - c[1])) / D; l2 = 1 - l0 - l1
        near = np.minimum(np.minimum(l0, l1), l2); m = near > -.6
        m &= (Y < size) & (X < size); y, x = Y[m], X[m]
        p = l0[m][:, None] * P[t[0]] + l1[m][:, None] * P[t[1]] + l2[m][:, None] * P[t[2]]
        new = np.isnan(Q[y, x, 0]) | (near[m] >= 0); Q[y[new], x[new]] = p[new]
    y, x = np.nonzero(~np.isnan(Q[..., 0])); p = Q[y, x]; a = np.degrees(np.arctan2(p[:, 0], p[:, 2] - C))
    top = np.stack([np.interp(a, np.r_[np.degrees(grid), 180], np.r_[above[:, c], above[0, c]]) for c in range(3)], 1)
    w = ramp(1.540, 1.475, p[:, 1])[:, None]
    px[y, x] = top * (1 - w) + one * w
    print('tone', one.round(), 'above, from', above.min(0).round(), 'to', above.max(0).round())
    return Image.fromarray(px.round().clip(0, 255).astype(np.uint8))


if __name__ == '__main__':
    src, dst = sys.argv[1:3]
    g = Glb(src); q = g.part('MC_HeadSkin'); at = q['attributes']
    P, N, U, I = g.array(at['POSITION']), g.array(at['NORMAL']), g.array(at['TEXCOORD_0']).copy(), g.array(q['indices'])[:, 0].reshape(-1, 3).astype(int)
    old = P.astype(float).copy(); k = np.flatnonzero(old[:, 1] < TOP)
    s = Glb(sys.path[0] + '/../../wardrobe/bare-arms.glb'); b = s.part('Skin')
    skin = s.array(b['attributes']['POSITION']).astype(float), s.array(b['indices'])[:, 0].reshape(-1, 3).astype(int), s.array(b['attributes']['NORMAL']).astype(float)
    i, im = g.picture(q); tables = im.quantization; im = repaint(im, old, U, I)
    P[k] = shape(old[k], skin)
    X = P.astype(float); r, deg = np.hypot(X[:, 0], X[:, 2] - C), np.degrees(abs(np.arctan2(X[:, 0], X[:, 2] - C)))
    P[:] = relax(X, I, 1 - ramp(1.500, 1.520, X[:, 1]) * ramp(1.600, 1.575, X[:, 1]) * ramp(60, 85, deg) * ramp(.090, .075, r))
    X = P.astype(float); normals(X, I, N, np.flatnonzero((X[:, 1] < 1.562) | (X[:, 1] < 1.60) & (deg > 85) & (r < .08)))
    for j in k:                                                 # the end is lit like the skin it goes under
        t = ramp(1.482, 1.4625, old[j, 1])
        if t > 0:
            d = ((skin[0] - X[j]) ** 2).sum(1); m = d.argmin()
            if d[m] < .012 ** 2: v = N[j] * (1 - t) + skin[2][m] * t; N[j] = v / np.linalg.norm(v)
    a = g.j['accessors'][at['POSITION']]; a['min'], a['max'] = P.min(0).tolist(), P.max(0).tolist()
    f = io.BytesIO(); im.save(f, 'JPEG', qtables=tables, subsampling=2); g.save(dst, {i: f.getvalue()})
