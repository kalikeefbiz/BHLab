"""The hands, sculpted round Astra's own finger joints: python3 hand.py in.glb out.glb, or hand.py --all file.glb ...
(replaces the mesh "Hands"; needs the old hand to be there, so it runs once per file)

The hand is one smooth volume in the wrist's frame: x along the hand, y out of its back, z towards the thumb, metres.
Joints stay where they are and the skin that touches things keeps the distances character/3/grip.js counts on
(PAD: 8.5 mm under a finger bone, 7.9 the little finger's, 11 the thumb's; 18.5 mm from the bones to the palm), so every
grip and aim works as before. The left hand is made and painted, the right one is its mirror and shares its picture.
It is painted in the wearer's own neck colour (TONE); wardrobe/wear.js evens out what little is left.
"""
import io, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, HERE + '/../wardrobe']
from cloth import Mesh, bake, noise, ramp, unit, unwrap
from nape import Glb, cast

FRAME = np.array([[.5, -.8660254, 0], [.8660254, .5, 0], [0, 0, 1.]])    # rows: along, back, thumb, on the left hand
WRIST = np.array([.49, .9394, 0])
TRIS, TONE = 4600, np.array([149, 107, 85]) / 255
FINGERS = ['index', 'middle', 'ring', 'little']
JOINT = {  # each joint, and the fingertip's end, in the wrist's frame (character/3/rig.js bind)
    'index': [(.0840, 0, .0310), (.1230, -.0004, .0338), (.1479, -.0012, .0356), (.1670, -.0020, .0370)],
    'middle': [(.0880, 0, .0100), (.1308, -.0004, .0105), (.1581, -.0012, .0108), (.1790, -.0020, .0110)],
    'ring': [(.0850, 0, -.0110), (.1245, -.0004, -.0129), (.1497, -.0012, -.0141), (.1690, -.0020, -.0150)],
    'little': [(.0770, 0, -.0310), (.1094, -.0004, -.0357), (.1301, -.0012, -.0387), (.1460, -.0020, -.0410)],
    'thumb': [(.0170, -.0110, .0240), (.0460, -.0280, .0450), (.0680, -.0360, .0590), (.0860, -.0390, .0700)]}
JOINT = {k: np.array(v) for k, v in JOINT.items()}
UP = {**{f: np.array([0, 1., 0]) for f in FINGERS}, 'thumb': unit(np.array([[-.25, -.25, .93]]))[0]}   # where the nail faces
SIZE = dict(index=1., middle=1.03, ring=.98, little=.88, thumb=1.)
# radius along a digit, in joints: 0 the knuckle, 1 and 2 the finger's joints, 3 the end
ROUND = {'finger': ([-.3, 0, .5, 1, 1.5, 2, 2.5, 2.85, 3], [.0098, .0096, .0084, .0088, .0077, .0079, .0076, .0067, .0058]),
         'thumb': ([0, .5, 1, 1.5, 2, 2.35, 2.7, 3], [.0140, .0150, .0128, .0104, .0110, .0111, .0100, .0076])}
smin = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
bell = lambda x, w: np.exp(-(x / w) ** 2)


def ball(P, c, r):
    """Roughly the distance to an ellipsoid."""
    q = (P - np.array(c)) / np.array(r); n = np.linalg.norm(q, axis=1)
    return (n - 1) * np.linalg.norm(q, axis=1) / np.maximum(np.linalg.norm(q / np.array(r), axis=1), 1e-6)


def rod(P, a, b, ra, rb):
    a, b = np.array(a), np.array(b); t = np.clip((P - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * (b - a), axis=1) - (ra + (rb - ra) * t)


def along(P, name):
    """(place along a digit in joints, sideways, towards the nail) of each point."""
    J, best = JOINT[name], np.full(len(P), 1e9); s, u, v = (np.zeros(len(P)) for _ in range(3))
    for i in range(3):
        a, d = J[i], J[i + 1] - J[i]; L = np.linalg.norm(d); d = d / L
        end = 1 - (.0055 / L if i == 2 else 0)                  # the last ball sits inside the fingertip
        t = np.clip((P - a) @ d / L, -9 if i == 0 else 0, end); t0 = np.maximum(t, 0)
        q = P - a - (t0 * L)[:, None] * d; r = np.linalg.norm(q, axis=1)
        up = UP[name] - (UP[name] @ d) * d; up /= np.linalg.norm(up); side = np.cross(d, up)
        k = r < best; best[k] = r[k]; s[k], u[k], v[k] = i + t[k], (q @ side)[k], (q @ up)[k]
        if i == 2: tip = k & (t >= end - 1e-9); s[tip] = np.minimum(3, 2 + end + np.maximum((P - a) @ d / L - end, 0)[tip])
    return s, u, v, best


def digit(P, name):
    s, u, v, r = along(P, name); thumb = name == 'thumb'
    R = np.interp(s, *ROUND['thumb' if thumb else 'finger']) * SIZE[name]
    last = ramp(2.05, 2.45, s)
    flat = 1 + (.17 if thumb else .07) * last                   # fingertips are wider than deep
    under = np.maximum(-v, 0) / np.maximum(r, 1e-6); over = np.maximum(v, 0) / np.maximum(r, 1e-6)
    pads = -.0004 + .0005 * (bell(s - .5, .3) + bell(s - 1.5, .28) + 1.5 * bell(s - 2.45, .3)) - .0004 * (bell(s - 1, .1) + bell(s - 2, .1))
    knob = .0006 * bell(s - 1, .16) + .0002 * bell(s - 2, .14) - .0009 * last
    if thumb: knob = .0010 * bell(s - 1, .2) + .0009 * bell(s - 2, .16) - .0012 * last
    return np.sqrt((u / flat) ** 2 + v ** 2 + np.maximum(r * r - u * u - v * v, 0)) - R - pads * under ** 2 - knob * over ** 2


def volume(P, arm=None):
    x, y, z = P.T
    box = np.abs(P - np.array([.046, -.0015, .0005])) - np.array([.040, .0045 - .0, .0275]) + 0
    wide = np.linalg.norm(np.maximum(box, 0), axis=1) + np.minimum(box.max(1), 0) - .0115
    palm = wide
    for f in FINGERS:                                           # the long bones of the hand, and the knuckles over them
        k = JOINT[f][0]; palm = smin(palm, rod(P, (.004, .003, k[2] * .55), k + [-.004, .0012, 0], .0135, .0108 * SIZE[f]), .010)
        palm = smin(palm, ball(P, k + [-.001, .0035, 0], (.0095, .0100, .0088)), .006)
    palm = smin(palm, ball(P, (.034, -.0095, -.0225), (.036, .0125, .0135)), .012)      # heel, little finger's side
    palm = smin(palm, rod(P, (.014, -.0075, .0150), (.044, -.0230, .0400), .0145, .0115), .014)     # ball of the thumb
    palm = smin(palm, rod(P, (.040, -.0170, .0330), (.070, -.0035, .0290), .0070, .0062), .016)     # web to the first finger
    palm = -smin(-palm, ball(P, (.056, -.0330, -.0020), (.030, .0180, .0170)), .012)     # the hollow
    if arm is not None:                                         # the wrist takes the forearm's own outline
        th = np.arctan2(z, y); out = np.interp(th, arm[0], arm[1], period=2 * np.pi); r = np.hypot(y, z)
        w = ramp(.036, -.006, x); palm = palm * (1 - w) + (r - out) * w
    d = np.full(len(P), 1e9)
    for i, f in enumerate(FINGERS): d = np.minimum(d, smin(palm, digit(P, f), .007))
    for a, b in zip(FINGERS, FINGERS[1:]):                      # skin between the fingers
        A, B = JOINT[a], JOINT[b]; g = [.42, -.05, 0]
        d = smin(d, rod(P, A[0] + (A[1] - A[0]) * .33, B[0] + (B[1] - B[0]) * .33, .0062, .0062), .004)
    return smin(d, digit(P, 'thumb'), .009)


def gradient(P, arm, h=.0004):
    return unit(np.stack([volume(P + e, arm) - volume(P - e, arm) for e in np.eye(3) * h], 1))


def surface(arm, h=.0011, lo=(-.0135, -.062, -.062), hi=(.196, .032, .088)):
    """Dual grid of the volume, open at the wrist."""
    ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; n = [len(a) for a in ax]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    V = np.concatenate([volume(g, arm) for g in np.array_split(G, 40)]).reshape(n); S = V < 0
    c = sum(S[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k].astype(int) for i in (0, 1) for j in (0, 1) for k in (0, 1))
    cell = (c > 0) & (c < 8); idx = np.full(cell.shape, -1); idx[cell] = np.arange(cell.sum())
    P = np.argwhere(cell) * h + np.array(lo) + h / 2; T = []
    for a in range(3):
        b, e = (a + 1) % 3, (a + 2) % 3; A = np.moveaxis(S, (a, b, e), (0, 1, 2)); I = np.moveaxis(idx, (a, b, e), (0, 1, 2))
        i, j, k = np.nonzero(A[:-1, 1:-1, 1:-1] != A[1:, 1:-1, 1:-1]); s = A[i, j + 1, k + 1]
        q = np.stack([I[i, j, k], I[i, j + 1, k], I[i, j + 1, k + 1], I[i, j, k + 1]], 1); q[~s] = q[~s][:, ::-1]
        T += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    return P, np.concatenate(T)


def settle(P, arm, turns=4):
    for _ in range(turns):
        d = volume(P, arm); g = gradient(P, arm); step = np.clip(d, -.002, .002)[:, None] * g
        step[P[:, 0] < -.0118, 0] = 0; P = P - step
    return P


def lighter(P, T, tris):
    import bpy
    me = bpy.data.meshes.new('h'); me.from_pydata(P.tolist(), [], T.tolist()); me.update()
    o = bpy.data.objects.new('h', me); bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(T)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    return np.array([v.co[:] for v in e.vertices]), np.array([t.vertices[:] for t in e.loop_triangles])


def weights(P):
    """Joint names and their share of each point."""
    N = ['hand'] + [d + str(i) for d in ['thumb', *FINGERS] for i in (1, 2, 3)]; W = np.zeros((len(P), len(N)))
    near = np.stack([np.sqrt(sum(c * c for c in along(P, f)[1:3])) - .0095 * SIZE[f] for f in FINGERS], 1)
    share = np.exp(-near / .0016); share /= share.sum(1, keepdims=True)
    thumb = ramp(.007, -.006, digit(P, 'thumb') - np.minimum(rod(P, (.0, .001, .004), (.080, .001, .010), .019, .019), rod(P, (.05, 0, .026), JOINT['index'][1], .0115, .0095)))
    for i, f in enumerate(['thumb', *FINGERS]):
        J = JOINT[f]; s = along(P, f)[0]; k = 3 * i + 1; L = np.linalg.norm(np.diff(J, axis=0), axis=1)
        if f == 'thumb': on = thumb
        else: on = (1 - thumb) * share[:, i - 1] * ramp(-.011, .010, (P - J[0]) @ unit((J[1] - J[0])[None])[0])
        two, three = ramp(1 - .0065 / L[0], 1 + .0065 / L[1], s), ramp(2 - .0055 / L[1], 2 + .0055 / L[2], s)
        W[:, k], W[:, k + 1], W[:, k + 2] = on * (1 - two), on * two * (1 - three), on * two * three
    W[:, 0] = np.maximum(1 - W.sum(1), 0)
    return N, W


def nail(name, arm):
    """A curved plate just proud of the fingertip, with a free edge."""
    J = JOINT[name]; d = unit((J[3] - J[2])[None])[0]; L = np.linalg.norm(J[3] - J[2]); up = UP[name] - (UP[name] @ d) * d; up /= np.linalg.norm(up); side = np.cross(d, up)
    big = name == 'thumb'; half, back, front = (.0064, .0122, -.0016) if big else (.0048 * SIZE[name], .0096 * SIZE[name], -.0012)
    nu, nv = 9, 8; P = []
    for v in np.linspace(0, 1, nv):
        for u in np.linspace(-1, 1, nu):
            x = L - back + (back + front) * v; x += (-.0016 if v > .5 else .0014) * u * u * abs(2 * v - 1)      # round at both ends
            w = half * (.90 + .10 * np.sin(np.pi * min(1, v + .25)))
            P.append(J[2] + d * x + side * w * u + up * .012)
    P = np.array(P); keep = P.copy()
    for _ in range(40): P -= up * np.clip(volume(P, arm), -.002, .002)[:, None] * .7
    P = P.reshape(nv, nu, 3); h = (P - J[2]) @ up
    u = np.linspace(-1, 1, nu); ridge = h[: nv - 2, nu // 2].mean(); arch = ridge - (.0021 if big else .0017) * u ** 2     # its own curve, not the flesh's
    lift = np.maximum(h, arch[None] - .0002) + .00035 - .0009 * (np.linspace(0, 1, nv)[:, None] < .01) - .0006 * (abs(u) > .99)[None]
    lift[-2:] = np.minimum(lift[-2:], h[-2:] + [[.0006], [.0004]]); P += up * (lift - h)[..., None]; P = P.reshape(-1, 3)
    i = np.arange((nv - 1) * nu).reshape(nv - 1, nu)[:, :-1].ravel(); T = np.concatenate([np.c_[i, i + 1, i + nu], np.c_[i + 1, i + nu + 1, i + nu]])
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return P, T if (n @ up).mean() > 0 else T[:, ::-1]


def skin(arm):
    def paint(P, N, _):
        x, y, z = P.T; dark, h, red = (np.zeros(len(P)) for _ in range(3))
        back = ramp(-.35, .45, N[:, 1])                         # 1 on the back of the hand, 0 in the palm
        for f in FINGERS:
            s, u, v, r = along(P, f); on = (r < .0135) * ramp(.1, .3, s); top, low = ramp(.1, .7, v / np.maximum(r, 1e-6)), ramp(.1, .7, -v / np.maximum(r, 1e-6))
            for j, wide in ((1, .17), (2, .13)):
                w = s - j + .02 * np.sin(u * 900)
                folds = sum(bell(w - o, .016) * a for o, a in ((-.095, .6), (-.045, 1), (.005, .8), (.055, 1), (.10, .5)))
                h -= .00022 * folds * on * top; dark += (.12 * bell(w, wide) + .03 * folds) * on * top
                c = bell(w, .022) + .5 * bell(w + .06, .016); h -= .0003 * c * on * low; dark += .10 * c * on * low
            c = bell(s - .36, .02) * on * low; h -= .0003 * c; dark += .10 * c
            red += .5 * ramp(2.1, 2.6, s) * on * low
            k = JOINT[f][0]; dark += .09 * bell(np.hypot(x - k[0], z - k[2]), .008) * back
            t = np.clip(x / k[0], 0, 1); h += .00020 * bell(z - k[2] * (.35 + .65 * t), .0021) * ramp(.012, .04, x) * ramp(k[0] + .002, k[0] - .012, x) * back
        s, u, v, r = along(P, 'thumb'); on = (r < .0165) * ramp(1.3, 1.6, s); q = v / np.maximum(r, 1e-6); top, low = ramp(.1, .7, q), ramp(.1, .7, -q)
        folds = sum(bell(s - 2 + o, .018) * a for o, a in ((-.11, .6), (-.05, 1), (.01, .8), (.07, 1), (.12, .5)))
        h -= .00024 * folds * on * top; dark += (.12 * bell(s - 2, .16) + .03 * folds) * on * top
        c = bell(s - 2, .024) * on * low; h -= .0003 * c; dark += .1 * c; red += .5 * ramp(2.1, 2.5, s) * on * low
        for f in JOINT:                                         # the fold of skin round each nail
            J = JOINT[f]; d = unit((J[3] - J[2])[None])[0]; up = UP[f] - (UP[f] @ d) * d; up /= np.linalg.norm(up); q = P - J[2]
            half, long = (.0066, .0128) if f == 'thumb' else (.0049 * SIZE[f], .0098 * SIZE[f]); L = np.linalg.norm(J[3] - J[2])
            a, b = (q @ d - (L - long / 2)) / (long / 2 + .0006), (q @ np.cross(d, up)) / (half + .0005); e = (np.abs(a) ** 3 + np.abs(b) ** 3) ** (1 / 3)
            m = (q @ up > .001) * (np.abs(a) < 2.2) * (np.abs(b) < 1.8); h += .00030 * bell(e - 1.16, .12) * m; dark += .10 * bell(e - 1.04, .06) * m
        palm = (1 - back) * ramp(.0, .012, x) * (r > .010)
        for pts in ([(.074, .034), (.066, .020), (.050, .010), (.030, .009), (.014, .012)], [(.071, .034), (.064, .015), (.054, -.008), (.046, -.030)], [(.082, .012), (.071, .000), (.067, -.015), (.067, -.036)]):
            c = np.array(pts); t = np.linspace(0, 1, 60); k = np.linspace(0, 1, len(c)); line = np.c_[np.interp(t, k, c[:, 0]), np.interp(t, k, c[:, 1])]
            for _ in range(60): line[1:-1] = (line[:-2] + line[2:] + 2 * line[1:-1]) / 4
            m = np.min(np.hypot(x[:, None] - line[None, :, 0], z[:, None] - line[None, :, 1]), 1); w = bell(m, .0007) * palm; h -= .00035 * w; dark += .12 * w
        grain, pores = noise(P, .012), noise(P, .0011, 2)
        pale = (1 - back) * ramp(-.002, .02, x)
        c = TONE[None] * (1 - np.clip(dark, 0, .38))[:, None] * (1 + .035 * grain + .02 * pores)[:, None]
        c = c * (1 + pale[:, None] * np.array([.20, .20, .19])) + red[:, None] * np.array([.030, .002, .000])
        c = c * (1 + np.clip(h / .00030, -1, 1) * .05)[:, None]                               # raised catches light, sunk is shaded
        return dict(color=c)
    return paint


def outline(g):
    """The bare forearm just above the wrist, as (angle, distance from the bone) pairs."""
    q = g.part('Skin'); P = g.array(q['attributes']['POSITION']).astype(float); I = g.array(q['indices'])[:, 0].reshape(-1, 3).astype(int)
    L = (P - WRIST) @ FRAME.T; th = np.radians(np.arange(-180, 180, 6)); R = []
    for x0 in (-.0165, -.019):
        k = (P[I, 0].min(1) > .3) & (L[I, 0].min(1) <= x0) & (L[I, 0].max(1) >= x0); r = []
        for t in th:                                            # where a ray from the bone leaves the skin
            d, o = np.array([0, np.cos(t), np.sin(t)]), np.array([x0, 0, 0]); A, B, C = (L[I[k][:, i]] for i in range(3))
            e, f = B - A, C - A; H = np.cross(d, f); D = (e * H).sum(1); D[abs(D) < 1e-14] = 1e-14; s = o - A; u = (s * H).sum(1) / D; Q = np.cross(s, e); v = (Q @ d) / D; w = (f * Q).sum(1) / D
            m = (u > -1e-3) & (v > -1e-3) & (u + v < 1.001) & (w > 0); r.append(w[m].max() if m.any() else np.nan)
        R.append(r)
    r = np.nanmean(R, 0); ok = ~np.isnan(r); r = np.interp(th, th[ok], r[ok], period=2 * np.pi)
    return th, (np.roll(r, 1) + 2 * r + np.roll(r, -1)) / 4 - .0003


def both(g, m, names, W, uv=True):
    """The left hand and its mirror, ready to store."""
    joints = [g.j['nodes'][i]['name'] for i in g.j['skins'][0]['joints']]; o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True)
    P, N = m.P @ FRAME + WRIST, m.N @ FRAME; out = {'POSITION': [], 'NORMAL': [], 'JOINTS_0': [], 'WEIGHTS_0': [], 'TEXCOORD_0': []}; T = []
    for s, side in ((1, '.L'), (-1, '.R')):
        ix = np.array([joints.index(n + side) if n + side in joints else joints.index((n + side).replace('.', '')) for n in names])
        out['POSITION'].append(P * [s, 1, 1]); out['NORMAL'].append(N * [s, 1, 1]); out['JOINTS_0'].append(np.where(w > 0, ix[o], 0)); out['WEIGHTS_0'].append(w)
        if uv: out['TEXCOORD_0'].append(m.U)
        T.append(m.T[:, ::s] + (0 if s > 0 else len(P)))
    kinds = {'JOINTS_0': '<u2'}
    return {k: np.concatenate(v).astype(kinds.get(k, '<f4')) for k, v in out.items() if v}, np.concatenate(T).ravel().astype('<u2')


def ease_in(P, names, W):
    """The rim turns and thickens with the forearm, as the bare arm it meets does (wardrobe/bare-arms.glb), or slim and heavy arms leave a step."""
    from scipy.spatial import cKDTree
    g = Glb(HERE + '/../../wardrobe/bare-arms.glb'); a = g.j['meshes'][0]['primitives'][0]['attributes']; Q = g.array(a['POSITION']).astype(float)
    joints = [g.j['nodes'][i]['name'].replace('.', '') for i in g.j['skins'][0]['joints']]; J, V = g.array(a['JOINTS_0']), g.array(a['WEIGHTS_0']).astype(float); V /= V.sum(1, keepdims=True)
    near = (Q[:, 0] > .4) & (Q[:, 1] < 1); more = ['twist', 'forearm']; names = [*names, *more]
    A = np.zeros((near.sum(), len(names)))
    for n in ('hand', *more): A[:, names.index(n)] = (V[near] * (J[near] == joints.index(n + 'L'))).sum(1)
    A /= A.sum(1, keepdims=True); at = P @ FRAME + WRIST; d, i = cKDTree(Q[near]).query(at, 6); w = 1 / (d + .002) ** 2; w /= w.sum(1, keepdims=True)
    t = ramp(.928, .950, at[:, 1])[:, None]
    return names, np.pad(W, ((0, 0), (0, len(more)))) * (1 - t) + (A[i] * w[..., None]).sum(1) * t


def build(size=1024):
    arm = outline(Glb(HERE + '/../../wardrobe/bare-arms.glb'))
    P, T = surface(arm); P = settle(P, arm, 2); P, T = lighter(P, T, TRIS); P = settle(P, arm)
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); G = gradient(P, arm)
    if (n * G[T[:, 0]]).sum() < 0: T = T[:, ::-1]
    m = unwrap(Mesh(T, P=P, N=G), size); pic = bake(m, skin(arm), size)
    nails, k = [], 0
    for f in ['thumb', *FINGERS]: p, t = nail(f, arm); nails.append((p, t + k)); k += len(p)
    q = Mesh(np.concatenate([t for _, t in nails]), P=np.concatenate([p for p, _ in nails]), N=np.zeros((k, 3))); q.smooth_normals()
    names, W = ease_in(m.P, *weights(m.P)); NW = np.zeros((k, len(names)))
    for i, f in enumerate(['thumb', *FINGERS]): NW[i * k // 5:(i + 1) * k // 5, names.index(f + '3')] = 1
    print('hand', len(m.P), 'points', len(m.T), 'triangles; nails', len(q.T))
    return m, q, names, W, NW, pic


OLD = HERE + '/../../hero/MC-03-original.glb'                    # keeps Astra's hand: everyone's was a copy of it, moved to their body
light = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
screen = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


def tone(im, U):
    """The skin's colour as wardrobe/wear.js reads it: the middle half by brightness, as linear light."""
    a = np.asarray(im.convert('RGB').resize((512, round(512 * im.height / im.width)), 2)) / 255
    c = a[(U[:, 1] * a.shape[0]).astype(int).clip(0, a.shape[0] - 1), (U[:, 0] * 512).astype(int).clip(0, 511)]
    c = c[np.argsort(c.sum(1))]; return light(c[len(c) // 4:len(c) - len(c) // 4]).mean(0)


def carry(P, old, new):
    """Move points the way the old hand was moved to fit another body."""
    from scipy.spatial import cKDTree
    d, i = cKDTree(old).query(P, 16); w = 1 / (d + .004) ** 2; w /= w.sum(1, keepdims=True)
    return P + ((new - old)[i] * w[..., None]).sum(1)


tee = lambda g, M, p: 'basetee' in (M['name'] + g.j['materials'][p['material']]['name']).replace(' ', '').lower()


def tuck(g, ref, was):
    """The plain tee has a forearm of its own that runs on into the hand. Bring its wrist to the outline the hand was made for
    (wardrobe/bare-arms.glb) and drop what is inside the hand, or it leaves a ledge or shows through."""
    b = Glb(HERE + '/../../wardrobe/bare-arms.glb'); Q = b.array(b.j['meshes'][0]['primitives'][0]['attributes']['POSITION']).astype(float)
    Q = Q[(Q[:, 0] > .4) & (Q[:, 1] < 1.16)]
    if np.abs(was - ref).max() > 1e-4: Q = carry(Q, ref, was)
    for M in g.j['meshes']:
        for p in M['primitives']:
            if not tee(g, M, p): continue
            P = g.array(p['attributes']['POSITION']).astype(float); I = g.array(p['indices']).reshape(-1, 3).astype(int)
            arm = (abs(P[:, 0]) > .4) & (P[:, 1] < 1.13)
            if not arm.any(): continue
            for i in np.flatnonzero(arm):
                s, y = np.sign(P[i, 0]), P[i, 1]; h = max(y, .964); R = Q[abs(Q[:, 1] - h) < .02]
                # everything slid along the arm's own line to this height (below .964 the piece is cut on a slant, so carry on from there)
                R = R + (R[:, 1:2] - y) * [.64, 0, 0]; near = np.exp(-((R[:, 1] - h) / .008) ** 2); tight = R[near > .4]; c = (tight.max(0) + tight.min(0))[[0, 2]] / 2
                v = P[i, [0, 2]] * [s, 1] - c; t = np.arctan2(v[1], v[0]); a = np.arctan2(R[:, 2] - c[1], R[:, 0] - c[0]); d = np.abs(np.angle(np.exp(1j * (a - t))))
                w = near * np.exp(-(d / .3) ** 2) + 1e-9; r = (w * np.hypot(R[:, 0] - c[0], R[:, 2] - c[1])).sum() / w.sum()
                r *= 1 - 2.2 * (h - y) - .08 * np.clip((.9575 - y) / .012, 0, 1)
                k = np.clip((1.125 - y) / .145, 0, 1); k = k * k * (3 - 2 * k); P[i, [0, 2]] += ((c + r * v / np.hypot(*v)) * [s, 1] - P[i, [0, 2]]) * k
            p['attributes']['POSITION'] = g.add(P.astype('<f4')); p['indices'] = g.add(I[~(P[I][:, :, 1] < .943).all(1) | ~arm[I].all(1)].ravel().astype('<u4'), True)


def fit(path, out, hand):
    m, q, names, W, NW, pic = hand
    g = Glb(path); part = lambda n: next(p for M in g.j['meshes'] if M['name'] == 'Hands' for p in M['primitives'] if g.j['materials'][p['material']]['name'] == n)
    skin_, nails = part('skin'), part('Nails'); A, N = both(g, m, names, W), both(g, q, names, NW, False)
    was = g.array(skin_['attributes']['POSITION']).astype(float); same = Glb(OLD); ref = same.array(same.part('skin')['attributes']['POSITION']).astype(float)
    if len(was) != len(ref): raise SystemExit(path + ' does not have the old hand')
    tuck(g, ref, was)
    if np.abs(was - ref).max() > 1e-4:
        for at, T in (A, N):
            P = carry(at['POSITION'].astype(float), ref, was); I = T.reshape(-1, 3).astype(int); at['POSITION'] = P.astype('<f4')
            n = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); S = np.zeros_like(P); _, w = np.unique(P.round(6), axis=0, return_inverse=True); w = w.ravel()
            for c in range(3): np.add.at(S, w[I[:, c]], n)
            at['NORMAL'] = unit(S[w]).astype('<f4')
    # painted for the MC's neck; anyone else keeps the tone their hands had, so their arms still match
    mat = g.j['materials'][skin_['material']]; k = np.ones(3); im = pic['color']; mine = os.path.basename(path).startswith('MC')
    want = tone(g.picture(skin_)[1], g.array(skin_['attributes']['TEXCOORD_0'])) * np.array(mat['pbrMetallicRoughness'].get('baseColorFactor', [1, 1, 1, 1])[:3])
    if os.path.basename(path) in ('base.glb', 'F01.glb'):           # bare forearms, and nothing tints them to the hand
        arms = next(p for M in g.j['meshes'] for p in M['primitives'] if tee(g, M, p)); P = g.array(arms['attributes']['POSITION'])
        k_ = (abs(P[:, 0]) > .4) & (P[:, 1] > .95) & (P[:, 1] < 1.02); want = tone(g.picture(arms)[1], g.array(arms['attributes']['TEXCOORD_0'])[k_]) * np.array(g.j['materials'][arms['material']]['pbrMetallicRoughness'].get('baseColorFactor', [1, 1, 1, 1])[:3])
    wrist = (m.P @ FRAME + WRIST)[:, 1] > .925
    if not mine: k = want / tone(im, m.U[wrist])
    else: want = light(TONE)
    from PIL import Image
    im = Image.fromarray((screen(np.clip(light(np.asarray(im) / 255) * k, 0, 1)) * 255 + .5).astype(np.uint8))
    for prim, (at, T) in ((skin_, A), (nails, N)): prim['attributes'] = {k_: g.add(v) for k_, v in at.items()}; prim['indices'] = g.add(T, True); prim.pop('targets', None)
    f = io.BytesIO(); im.save(f, 'JPEG', quality=88)
    # no relief picture: with one more, a phone trying on the whole closet goes over its limit (tests/e2e/closet.spec.ts). Folds are painted as shade instead.
    # materials of their own: "skin" may be shared
    g.j['materials'] += [dict(name='skin', doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=g.texture(f.getvalue())), roughnessFactor=.62, metallicFactor=0)),
                         dict(name='Nails', doubleSided=True, pbrMetallicRoughness=dict(baseColorFactor=[*np.minimum(want * 1.35 + [.09, .07, .065], [.85, .62, .52]).tolist(), 1], roughnessFactor=.38, metallicFactor=0))]
    skin_['material'], nails['material'] = len(g.j['materials']) - 2, len(g.j['materials']) - 1
    g.prune(); g.save(out, {})


if __name__ == '__main__':
    # in.glb out.glb, or --all file.glb ...  to give several people the hand in place
    hand = build()
    if sys.argv[1] == '--all':
        for p in sys.argv[2:]: fit(p, p, hand); print(p)
    else: fit(sys.argv[1], sys.argv[2], hand)
