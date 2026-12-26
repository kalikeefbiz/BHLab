"""Put a scanned bust (head, neck and shoulders in one mesh, e.g. a Meshy head with a tank top) on the dressed body.

The scan keeps its own face, hair, neck and skin down to the collarbones. Below the jaw it eases onto the body's
surface, so by the time it reaches a collar it IS the body's shape: clothes fit, and the join is under them.
The tank top's texels are repainted with the skin around them. Replaces prep_head.py + graft2.py for these scans.

    eval settings; python3 -I bust.py      (build-bust.sh does this)

Settings (environment, Blender metres, +Z up, -Y front):
  BASE, SRC         dressed body GLB; bust GLB
  S, X, Y, Z        scale and place of the scan on the body
  EASE_TOP, EASE_LOW   above EASE_TOP the scan is untouched; below EASE_LOW it lies on the body
  STRETCH           metres the scan's collarbones move down to the body's (the neck gets that much longer)
  NECK_R            beside the neck, skin further out than this is shoulder: it lies on the body too
  LOW, WIDE         the patch ends this low, and this far out to each side
  HAIR_SAT, FACE_Y, FACE_Z   hair is greyer than this, and behind / above the face
  SKIN_SAT          cloth is greyer than this
  SKIN_BLUE         and so is anything with more than this much blue for its green (1.08 for a purple tank top; skin has less)
  INK               a neck tattoo is as grey as cloth: nothing this close to the neck's middle is taken for the tank top,
                    down to INK_LOW, and no further back than INK_BACK behind the neck's middle
  NAPE_OUT          metres the nape stands off the body, for a slim neck that would sink into it
  FINE              metres: splits the scan's longer edges below the jaw. For heads whose triangles all went into curls:
                    a coarse neck shrinks when it is smoothed onto the body
  INK_FROM, INK_FIT, INK_AT    redraw tattoos the scan smudged: the front picture; "pixels per scan unit, x of the middle,
                    y of the scan's zero" in it; and the tattoos' boxes in it, "x0 y0 x1 y1; ...",
                    or an outline of three or more points "x y x y x y ..." where something sits close by (an earring)
                    INK_SIDE left: that picture is the left profile. A fourth INK_FIT number is a separate upright
                    scale (scans come out shallower than their side picture) and places the drawing as given;
                    without it the drawing slides to where it best covers the scan's own
  PART              with HAIR_OWN: a bleached parting takes this share of the skin's colour (.8)
  PAINT_TOP, PAINT_DARK  the painted-out cloth takes its colour from skin below PAINT_TOP, and lighter than PAINT_DARK of the usual:
                    raise one and lower the other when a shaded nape gets the throat's lighter tone
  HEM               metres the skin's lower edge slides down the chest at the end, when a small scan stops above a tee's collar
  OVERLAP           1: where scraps of the scan's picture overlap, hair and face win over painted-out cloth (skin-coloured chips in a beard)
  NAPE_PAINT        height below which the back of the neck is repainted from the skin above, when the scan lit it lighter
  NAPE              for a bull neck: behind the neck's middle, the ease and the cloth start this much higher
  SPECKS            1 paints out stray dark flecks on the cheeks, jaw and neck (never the middle of the face);
                    SPECK_BACK: only behind this y, to spare a beard;
                    SPECK_DARK / SPECK_PALE: how much darker / lighter than the skin around counts
  HAIR_OWN          above 0 gives dark hair a picture of its own (half size). Its scraps lie between scraps of skin, and seen
                    from a distance the skin's colour bleeds in as brown flecks. The number (.72 to .95) is how much hair must surround a
                    face for it to be cleaned: higher stays further from the ears and hairline
  GAPS              pieces of the picture thinner than about this many pixels are repaired from the head around them (flecks along seams)
  TIPS, LIPS        "r g b": multiply blond hair / pink lips by this, where the scan's colour is off its reference
"""
import bpy, os, sys, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt, gaussian_filter
from PIL import Image, ImageDraw
E = lambda k, d: float(os.environ.get(k, d))
WORK = os.environ.get('WORK', '/tmp/work')
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def arrays(o):
    me = o.data; V = np.empty(3 * len(me.vertices)); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
    M = np.array(o.matrix_world); V = V @ M[:3, :3].T + M[:3, 3]
    me.calc_loop_triangles(); T = np.empty(3 * len(me.loop_triangles), int); me.loop_triangles.foreach_get('vertices', T)
    L = np.empty(3 * len(me.loop_triangles), int); me.loop_triangles.foreach_get('loops', L)
    return V, T.reshape(-1, 3), L.reshape(-1, 3)

# ---- the scan, placed on the body
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.environ['SRC'])
o = max((x for x in bpy.data.objects if x.type == 'MESH'), key=lambda x: len(x.data.vertices))
V, T, L = arrays(o)
UV = np.empty(2 * len(o.data.loops)); o.data.uv_layers.active.data.foreach_get('uv', UV); UV = UV.reshape(-1, 2)[L]   # tri, corner, 2
nodes = [n for n in o.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE']
def linked(n, name):
    todo = [n]
    while todo:
        for out in todo.pop().outputs:
            for l in out.links:
                if l.to_socket.name == name: return True
                if l.to_node.type in ('NORMAL_MAP', 'SEPARATE_COLOR'): todo.append(l.to_node)
def pixels(img):
    w, h = img.size; a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1, :, :3].copy()  # top row first
COL = pixels(next(n.image for n in nodes if linked(n, 'Base Color'))); NRM = pixels(next(n.image for n in nodes if linked(n, 'Normal')))
S = COL.shape[0]
V = V * E('S', .245) + [E('X', 0), E('Y', 0), E('Z', 1.62)]

# ---- the body it goes on
for x in list(bpy.data.objects): bpy.data.objects.remove(x)
bpy.ops.import_scene.gltf(filepath=os.environ['BASE'])
arm = next(x for x in bpy.data.objects if x.type == 'ARMATURE')
H, B = bpy.data.objects['Head'], bpy.data.objects['Base']
def weights(x):
    names = [g.name for g in x.vertex_groups]; W = np.zeros((len(x.data.vertices), len(names)))
    for v in x.data.vertices:
        for g in v.groups: W[v.index, g.group] = g.weight
    return names, W
(hv, ht, _), (bv, bt, _) = arrays(H), arrays(B)
hn, hw = weights(H); bn, bw = weights(B)
joints = sorted(set(hn) | set(bn)); put = lambda n, W: (lambda O: (O.__setitem__((slice(None), [joints.index(k) for k in n]), W), O)[1])(np.zeros((len(W), len(joints))))
bodyV = np.vstack([hv, bv]); bodyT = np.vstack([ht[(hv[ht][:, :, 2] < 1.585).all(1)], bt[(bv[bt][:, :, 2] > 1.2).all(1)] + len(hv)])
bodyW = np.vstack([put(hn, hw), put(bn, bw)])
AXY = float(np.mean([f(hv[(abs(hv[:, 2] - 1.54) < .012)][:, 1]) for f in (np.min, np.max)]))

# ---- where the neck is stretched, and what is kept
top, low = E('EASE_TOP', 1.565), E('EASE_LOW', 1.51)
V[:, 2] -= E('STRETCH', .02) * ramp(top + .012, top - .055, V[:, 2])
c = V[T].mean(1)
keep = (c[:, 2] > E('LOW', 1.44)) & (abs(c[:, 0]) < E('WIDE', .13))
T, UV = T[keep], UV[keep]
# one point per place: the file splits points along texture seams
key, weld = np.unique(np.round(V / 2e-5).astype(np.int64), axis=0, return_inverse=True); weld = weld.ravel()
P = np.zeros((len(key), 3)); P[weld] = V; F = weld[T]
ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, UV = F[ok], UV[ok]
def graph(F, n):
    i = np.concatenate([F[:, a] for a in (0, 1, 2)] * 2); j = np.concatenate([F[:, a] for a in (1, 2, 0)] + [F[:, a] for a in (2, 0, 1)])
    A = coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr(); A.data[:] = 1; return A
from scipy.sparse.csgraph import connected_components
A = graph(F, len(P)); _, comp = connected_components(A); main = np.bincount(comp[F[:, 0]]).argmax()
F, UV = F[comp[F[:, 0]] == main], UV[comp[F[:, 0]] == main]
used, back = np.unique(F, return_inverse=True); P, F = P[used], back.reshape(-1, 3)
for _ in range(6 if E('FINE', 0) else 0):      # split long edges below the jaw; both faces on an edge split it, so nothing opens
    e = np.sort(F[:, [[0, 1], [1, 2], [2, 0]]], 2); long = (np.linalg.norm(P[e[..., 0]] - P[e[..., 1]], axis=2) > E('FINE', 0)) & (P[e].max(2)[..., 2] < 1.6)
    if not long.any(): break
    pairs, at = np.unique(e[long], axis=0, return_inverse=True); mid = np.full(long.shape, -1); mid[long] = at.ravel() + len(P)
    P = np.vstack([P, P[pairs].mean(1)]); f_, u_ = [F[~long.any(1)]], [UV[~long.any(1)]]
    for t in np.where(long.any(1))[0]:
        k = long[t]; turn = int(np.argmax(k & ~np.roll(k, 1))) if k.sum() == 1 else int(np.argmax(~k)) if k.sum() == 2 else 0
        o = [(turn + q) % 3 for q in range(3)]; v = [F[t, q] for q in o] + [mid[t, q] for q in o]; x = [UV[t, q] for q in o] + [(UV[t, q] + UV[t, (q + 1) % 3]) / 2 for q in o]
        # corners 0 1 2, middles 3 (0-1), 4 (1-2), 5 (2-0)
        cut = {1: [(0, 3, 2), (3, 1, 2)], 2: [(5, 4, 2), (0, 1, 4), (0, 4, 5)], 3: [(0, 3, 5), (3, 1, 4), (5, 4, 2), (3, 4, 5)]}[int(k.sum())]
        f_.append([[v[q] for q in tri] for tri in cut]); u_.append([[x[q] for q in tri] for tri in cut])
    F, UV = np.concatenate(f_), np.concatenate(u_)
A = graph(F, len(P))
AVG = diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
print('kept faces', len(F), 'points', len(P), 'neck axis y %.4f' % AXY)

# ---- colours: what is hair, what is the tank top
def sample(uv): return COL[np.clip(((1 - uv[..., 1]) * S).astype(int), 0, S - 1), np.clip((uv[..., 0] * S).astype(int), 0, S - 1)]
fc = np.median(np.concatenate([sample(UV), sample(UV.mean(1))[:, None]], 1), 1)
sat = 1 - fc.min(1) / np.maximum(1e-6, fc.max(1)); lum = fc @ [.3, .59, .11]; c = P[F].mean(1)
hair = ((sat < E('HAIR_SAT', .33)) | (lum < E('HAIR_LUM', .12))) & (c[:, 2] > E('HAIR_LOW', 1.6)) & ((c[:, 1] > E('FACE_Y', -.03)) | (c[:, 2] > E('FACE_Z', 1.765)))
NAPE = E('NAPE', 0)
cloth = ((sat < E('SKIN_SAT', .28)) | (fc[:, 2] > fc[:, 1] * E('SKIN_BLUE', 9))) & (c[:, 2] < E('CLOTH_TOP', 1.56) + NAPE * (c[:, 1] > AXY))
ink = (np.hypot(c[:, 0], c[:, 1] - AXY) < E('INK', 0)) & (c[:, 2] > E('INK_LOW', 1.47)) & (c[:, 1] < AXY + E('INK_BACK', 9))
def spread(m, hi, lo, n=4):       # majority of the faces around, through the points
    for _ in range(n):
        v = np.bincount(F.ravel(), np.repeat(m, 3).astype(float), len(P)) / np.maximum(1, np.bincount(F.ravel(), minlength=len(P)))
        m = v[F].mean(1) > (lo if _ else hi)
    return m
hair = spread(hair, .5, .5)
cloth = spread(cloth & ~ink, .4, .12, 8) & ~hair & ~ink      # a margin: the band next to the hem carries its shadow
if E('SPECKS', 0):                       # a few hair-coloured faces alone on skin are flecks, not hair
    h = np.where(hair)[0]; _, j = cKDTree(c).query(c[h], 260, distance_upper_bound=.011); share = np.append(hair, np.nan)
    hair[h[np.nanmean(share[j], 1) < .4]] = False
speck, calm = np.zeros(len(c), bool), None
def ink_box(text):                       # a box, or an outline: its box and itself
    v = [float(a) for a in text.split()]; pts = np.array(v).reshape(-1, 2)
    return (*pts.min(0), *pts.max(0)), pts if len(v) > 4 else None
def ink_fit():                           # which way the tattoos' picture looks, and its scale and middle
    f = [float(v) for v in os.environ['INK_FIT'].split()]; return os.environ.get('INK_SIDE') == 'left', f[0], f[1], f[2], f[3] if len(f) > 3 else f[0], len(f) > 3
inked = np.zeros(len(c), bool)           # tattoos about to be redrawn aren't flecks
if os.environ.get('INK_AT'):
    left, kx, cx, cy, ky, _ = ink_fit(); px, py = cx + (c[:, 1] - E('Y', 0) if left else c[:, 0] - E('X', 0)) / E('S', .245) * kx, cy - (c[:, 2] - E('Z', 1.62)) / E('S', .245) * ky
    for box in os.environ['INK_AT'].split(';'):
        (x0, y0, x1, y1), _ = ink_box(box); inked |= (c[:, 0] > 0 if left else c[:, 1] < AXY) & (px > x0 - 40) & (px < x1 + 40) & (py > y0 - 40) & (py < y1 + 40)
if E('SPECKS', 0):                       # their place in the picture is a scrap of its own, so look for them on the head
    look = np.where(~hair & ~cloth & ~inked & (c[:, 2] < E('SPECK_TOP', 1.68)) & (c[:, 1] > E('SPECK_BACK', -9)) & ~((abs(c[:, 0]) < .03) & (c[:, 1] < AXY - .03)))[0]
    j = cKDTree(c[look]).query(c[look], 200, distance_upper_bound=.010)[1]; calm = fc.copy()
    calm[look] = np.nanmedian(np.vstack([fc[look], [np.nan] * 3])[j], 1); low_ = np.stack([sample(UV).min(1) @ [.3, .59, .11], lum], 1).min(1)
    speck[look] = low_[look] < E('SPECK_DARK', .74) * (calm[look] @ [.3, .59, .11])
    if E('SPECK_PALE', 0):               # and pale ones, but not in blond hair
        was = calm @ [.3, .59, .11]; high = np.stack([sample(UV).max(1) @ [.3, .59, .11], lum], 1).max(1)
        speck[look] |= (high[look] > E('SPECK_PALE', 0) * was[look]) & (was[look] < .45) & (calm[look, 2] < .75 * calm[look, 0])
    grown = np.zeros(len(P), bool); grown[F[speck]] = True
    speck = grown[F].any(1) & np.isin(np.arange(len(c)), look)
    print('line speck faces', speck.sum())
print('hair', hair.sum(), 'cloth', cloth.sum())

# ---- ease the neck onto the body
tree = BVHTree.FromPolygons([Vector(p) for p in bodyV], [tuple(map(int, t)) for t in bodyT])
# how much each point belongs to the body: all of it below the ease, and all of the shoulders beside the neck
top = top + NAPE * ramp(AXY - .03, AXY + .01, P[:, 1]); low = low + .5 * NAPE * ramp(AXY - .03, AXY + .01, P[:, 1])
r = np.hypot(P[:, 0], P[:, 1] - AXY); side = ramp(E('NECK_R', .066), E('NECK_R', .066) + .03, r) * ramp(top + .02, top - .012, P[:, 2])
w = np.maximum(ramp(top, low, P[:, 2]), side); idx = np.where(P[:, 2] < top + .02)[0]
near = P.copy(); src = np.zeros((len(P), len(joints)))
for i in idx:
    q, n, f, d = tree.find_nearest(Vector(P[i])); q = np.array(q)
    out = q - [0, AXY, 1.42]
    n = np.array(n); n = n if n @ out > 0 else -n
    near[i] = q + n * .0008
    if side[i] > 0:                         # shoulders come straight down: the nearest skin is the neck, and they would bunch there
        hit = tree.ray_cast(Vector(P[i]), Vector((0, 0, -1)), .12)[0]
        if hit is not None and hit.z > 1.40: near[i] += side[i] * (np.array(hit) + [0, 0, .0008] - near[i])
move = (near - P) * w[:, None]
for _ in range(int(E('SMOOTH', 160))):      # the scan's hem and the body's layers leave steps: smooth the move, not the face
    m = AVG @ move; move[idx] = (.5 * move + .5 * m)[idx]
Q = P + move
# below the ease the surface is the body's: relax what is left of the tank's ribbing, then lay it down again
flat = ramp(.05, .5, w)[:, None]
for _ in range(int(E('RELAX', 160))): Q = Q + .5 * flat * (AVG @ Q - Q)
lay = np.maximum(ramp(low + .03, low + .005, Q[:, 2]), ramp(.6, .95, w))
# bare at the throat, so just over the body there; a touch under it on the shoulders, so thin cloth clears
lift = .0008 - .0048 * ramp(.045, .065, abs(Q[:, 0])) - .002 * ramp(AXY, AXY + .03, Q[:, 1]) * ramp(.065, .045, abs(Q[:, 0]))
lift = lift + E('NAPE_OUT', 0) * ramp(AXY + .02, AXY + .05, Q[:, 1]) * ramp(.07, .03, abs(Q[:, 0]))
down = np.zeros_like(Q)
for i in np.where(lay > 0)[0]:
    q, n, f, d = tree.find_nearest(Vector(Q[i])); q, n = np.array(q), np.array(n)
    n = n if n @ (q - [0, AXY, 1.42]) > 0 else -n
    down[i] = lay[i] * (q + n * lift[i] - Q[i])
Q = Q + down
round_ = ramp(0, .4, lay)[:, None]           # the body's own layers end in a step there: round it off
for _ in range(int(E('ROUND', 90))): Q = Q + .5 * round_ * (AVG @ Q - Q)
if E('HEM', 0):                          # the smoothing draws a small scan's lower edge up out of the collar: slide it back down the chest
    front = ramp(AXY + .01, AXY - .02, Q[:, 1]) * ramp(.1, .07, abs(Q[:, 0])); hem = Q[(front > .9) & (abs(Q[:, 0]) < .03)][:, 2].min()
    slide = front * ramp(hem + .07, hem + .005, Q[:, 2]); was = Q[:, 2].copy()
    for i in np.where(slide > 0)[0]:
        q, n, f, d = tree.find_nearest(Vector(Q[i] - [0, 0, E('HEM', 0) * slide[i]])); q, n = np.array(q), np.array(n)
        n = n if n @ (q - [0, AXY, 1.42]) > 0 else -n
        goal = q + n * lift[i]; Q[i] = goal if lay[i] >= 1 else Q[i] + max(lay[i], slide[i]) * (goal - Q[i])
    ease = (ramp(hem + .1, hem + .06, was) * ramp(hem + .004, hem + .012, was) * ramp(.12, .09, abs(Q[:, 0])))[:, None]
    for _ in range(60): Q = Q + .5 * ease * (AVG @ Q - Q)      # no crease where the slide begins; the edge itself stays down
P = Q

if os.environ.get('INK_FROM'):           # tattoos the scan smudged, taken again from the front picture it was made from
    pic = np.asarray(Image.open(os.path.expandvars(os.environ['INK_FROM'])).convert('RGB'), np.float32) / 255; left, kx, cx, cy, ky, placed = ink_fit()
    if left:                             # the grey wall behind a profile would shade the back of the neck: carry the skin on over it
        wall = (1 - pic.min(2) / np.maximum(1e-6, pic.max(2)) < .1) & (pic.mean(2) > .5); wall = gaussian_filter(wall.astype(np.float32), 5) > .15
        pic = pic[tuple(distance_transform_edt(wall, return_distances=False, return_indices=True))]
    at = (P - [E('X', 0), E('Y', 0), E('Z', 1.62)]) / E('S', .245)      # where the skin ended up, so the lines run straight on the finished neck
    nrm = np.cross(at[F[:, 1]] - at[F[:, 0]], at[F[:, 2]] - at[F[:, 0]]); nrm /= np.maximum(1e-12, np.linalg.norm(nrm, axis=1))[:, None]
    grey = lambda a: a @ np.array([.3, .59, .11], np.float32); detail = lambda a, r=9.: a - gaussian_filter(a, r)
    for box in os.environ['INK_AT'].split(';'):
        (x0, y0, x1, y1), outline = ink_box(box); m_ = 40
        q = np.stack([cx + at[:, 1 if left else 0] * kx, cy - at[:, 2] * ky], 1); mid = q[F].mean(1)
        on = np.where((nrm[:, 0] > .1 if left else nrm[:, 1] < -.25) & (mid[:, 0] > x0 - m_) & (mid[:, 0] < x1 + m_) & (mid[:, 1] > y0 - m_) & (mid[:, 1] < y1 + m_) & (at[F].mean(1)[:, 0] > 0 if left else at[F].mean(1)[:, 1] < .1))[0]
        texel, spot, deep = [], [], []
        for t in on:
            p = np.stack([UV[t][:, 0] * S, (1 - UV[t][:, 1]) * S], 1) - .5; a0, b0 = np.floor(p.min(0) - 1).astype(int); a1, b1 = np.ceil(p.max(0) + 1).astype(int) + 1
            X, Y = np.meshgrid(np.arange(max(0, a0), min(S, a1)), np.arange(max(0, b0), min(S, b1))); a, b, d_ = p
            D = (b[1] - d_[1]) * (a[0] - d_[0]) + (d_[0] - b[0]) * (a[1] - d_[1])
            if abs(D) < 1e-9: continue
            l0 = ((b[1] - d_[1]) * (X - d_[0]) + (d_[0] - b[0]) * (Y - d_[1])) / D; l1 = ((d_[1] - a[1]) * (X - d_[0]) + (a[0] - d_[0]) * (Y - d_[1])) / D; l2 = 1 - l0 - l1
            m = (l0 > -.15) & (l1 > -.15) & (l2 > -.15); texel.append(np.stack([Y[m], X[m]], 1)); spot.append(np.stack([l0[m], l1[m], l2[m]], 1) @ q[F[t]]); deep.append(np.minimum(np.minimum(l0, l1), l2)[m])
        last = np.argsort(np.concatenate(deep), kind='stable')      # margins overlap: a triangle's own pixels are written over its neighbours' margins
        texel, spot = np.concatenate(texel)[last], np.concatenate(spot)[last]
        print('line tattoo pixels', len(np.unique(texel, axis=0)), 'of a picture', S)
        # where the scan's own smudge lies over the picture's drawing: try sizes and shifts, keep the best match
        h, w = pic.shape[:2]; g = np.zeros((h, w)); n = np.zeros((h, w)); iy, ix = np.clip(spot[:, 1].astype(int), 0, h - 1), np.clip(spot[:, 0].astype(int), 0, w - 1)
        np.add.at(g, (iy, ix), grey(COL[texel[:, 0], texel[:, 1]])); np.add.at(n, (iy, ix), 1); have = n > 0
        fill = distance_transform_edt(~have, return_distances=False, return_indices=True); old = detail((g / np.maximum(1, n))[fill[0], fill[1]]); want = detail(grey(pic))
        c_ = np.array([(x0 + x1) / 2, (y0 + y1) / 2]); gy, gx = np.mgrid[y0:y1:2, x0:x1:2]; b_ = want[gy.astype(int), gx.astype(int)]; b_ = b_ - b_.mean(); best = (0, 1, 0, 0) if placed else (-9,)
        for z in [] if placed else np.arange(.88, 1.13, .02):
            for sx in range(-36, 37, 3):
                for sy in range(-36, 37, 3):
                    a_ = old[np.clip((c_[1] + (gy - c_[1]) * z + sy).astype(int), 0, h - 1), np.clip((c_[0] + (gx - c_[0]) * z + sx).astype(int), 0, w - 1)]; a_ = a_ - a_.mean()
                    r = (a_ * b_).sum() / np.sqrt((a_ ** 2).sum() * (b_ ** 2).sum() + 1e-12)
                    if r > best[0]: best = (r, z, sx, sy)
        r, z, sx, sy = best; print('line tattoo', box, 'match %.2f size %.2f shift %d %d' % best)
        u = c_ + (spot - c_ - [sx, sy]) / z; edge = np.minimum.reduce([u[:, 0] - x0, x1 - u[:, 0], u[:, 1] - y0, y1 - u[:, 1]]); soft = np.clip(edge / 14, 0, 1)[:, None]
        from scipy.ndimage import map_coordinates
        if outline is not None:
            mask = Image.new('L', (pic.shape[1], pic.shape[0]), 0); ImageDraw.Draw(mask).polygon([tuple(a) for a in outline], fill=255)
            soft = map_coordinates(gaussian_filter(np.asarray(mask, np.float32) / 255, 5), [u[:, 1], u[:, 0]], order=1, mode='nearest')[:, None]
        new = np.stack([map_coordinates(pic[..., q_], [u[:, 1], u[:, 0]], order=1, mode='nearest') for q_ in range(3)], 1); was = COL[texel[:, 0], texel[:, 1]]
        # keep the scan's own light and skin tone: only what is finer than about 30 pixels comes from the picture
        wide = np.zeros((h, w, 3)); np.add.at(wide, (iy, ix), was); wide = (wide / np.maximum(1, n)[..., None])[fill[0], fill[1]]; blur = lambda a: np.stack([gaussian_filter(a[..., q_], 30) for q_ in range(3)], 2)
        at_ = lambda a, u: np.stack([map_coordinates(a[..., q_], [u[:, 1], u[:, 0]], order=1, mode='nearest') for q_ in range(3)], 1)
        gain = at_(blur(wide), spot) / np.maximum(.02, at_(blur(pic), u))
        COL[texel[:, 0], texel[:, 1]] = (was * (1 - soft) + np.clip(new * gain, 0, 1) * soft).astype(np.float32)

# ---- paint: the tank's texels take the skin around them
def draw(faces, vc, flat=None):
    """Triangles drawn into their place in the picture with their corners' colours (or one flat colour each), a margin past the seam."""
    im = np.zeros((S, S, 3), np.float32); hit = np.zeros((S, S), bool)
    for t in faces:
        p = np.stack([UV[t][:, 0] * S, (1 - UV[t][:, 1]) * S], 1) - .5
        x0, y0 = np.floor(p.min(0)).astype(int); x1, y1 = np.ceil(p.max(0)).astype(int) + 1
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(S, x1), min(S, y1)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); a, b, d_ = p
        D = (b[1] - d_[1]) * (a[0] - d_[0]) + (d_[0] - b[0]) * (a[1] - d_[1])
        if abs(D) < 1e-9: continue
        l0 = ((b[1] - d_[1]) * (X - d_[0]) + (d_[0] - b[0]) * (Y - d_[1])) / D; l1 = ((d_[1] - a[1]) * (X - d_[0]) + (a[0] - d_[0]) * (Y - d_[1])) / D; l2 = 1 - l0 - l1
        m = (l0 > -.05) & (l1 > -.05) & (l2 > -.05)
        im[y0:y1, x0:x1][m] = flat[t] if flat is not None else (l0[..., None] * vc[F[t, 0]] + l1[..., None] * vc[F[t, 1]] + l2[..., None] * vc[F[t, 2]])[m]; hit[y0:y1, x0:x1] |= m
    return im, hit
cloth |= (c[:, 2] < E('NAPE_PAINT', 0)) & (c[:, 1] > AXY + .03 * abs(c[:, 0]) / .06) & ~hair & ~ink   # skin the scan lit differently is painted over like cloth
if cloth.any() or speck.any():
    vc = np.zeros((len(P), 3)); good = ~cloth & ~hair & (c[:, 2] < E('PAINT_TOP', 1.575)) & (sat > .3)
    lg = fc @ [.3, .59, .11]; good &= lg > np.median(lg[good]) * E('PAINT_DARK', .8)
    kd = cKDTree(P[F[good]].mean(1)); d, j = kd.query(P, 60); g = 1 / (d + .004) ** 2; vc = (fc[good][j] * g[..., None]).sum(1) / g.sum(1)[:, None]
    for _ in range(40): vc = AVG @ vc
    if speck.any():                      # a fleck takes the usual colour of the skin just around it
        n_ = np.maximum(1, np.bincount(F[speck].ravel(), minlength=len(P)))[:, None]; at = np.unique(F[speck])
        vc[at] = (np.stack([np.bincount(F[speck].ravel(), np.repeat(calm[speck][:, q], 3), len(P)) for q in range(3)], 1) / n_)[at]
    im, hit = draw(np.where(cloth | speck)[0], vc)
    other = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(other)
    for u in UV[~cloth & ~speck]: dr.polygon([(a * S, (1 - b) * S) for a, b in u], fill=1)
    d, (iy, ix) = distance_transform_edt(~hit, return_indices=True); pad = (d < 7) & (hit | (np.array(other) == 0))
    if E('OVERLAP', 0):                  # two scraps of this scan's picture share a place: what still shows keeps it, not the cloth
        shared = pad & (distance_transform_edt(np.array(other) > 0) > 2.5); pad &= ~shared; print('line shared pixels kept', shared.sum())
    rng = np.random.default_rng(1); grain = gaussian_filter(rng.normal(0, 1, (S, S)), 1.1); grain *= .018 / grain.std()
    COL[pad] = np.clip(im[iy, ix] * (1 + grain[..., None]), 0, 1)[pad]; NRM[pad] = (.5, .5, 1)
if E('SPECKS', 0):                       # cheeks are few, large faces: flecks also lie between their corners
    mix = np.random.default_rng(0).dirichlet([1, 1, 1], 90); uv = np.einsum('sk,tkd->tsd', mix, UV[look])
    was = calm[look] @ [.3, .59, .11]; l_ = sample(uv) @ [.3, .59, .11]; pale = E('SPECK_PALE', 0) or 9
    stray = lambda l, was: (l < E('SPECK_DARK', .74) * was) | (l > pale * was)
    share = stray(l_, was[:, None]).mean(1); some = look[(share > 0) & (share < .35) & (was < .6)]
    im, hit = draw(some, None, calm); l_ = COL @ np.array([.3, .59, .11], np.float32)
    spot = hit & stray(l_, im @ [.3, .59, .11]); d = distance_transform_edt(~spot); soft = np.where(hit, np.clip((3.5 - d) / 1.5, 0, 1), 0)[..., None]
    COL = (COL * (1 - soft) + im * soft).astype(np.float32); NRM[(d < 3) & hit] = (.5, .5, 1); print('line faces with flecks', len(some), 'pixels', spot.sum())
for k, on in (('TIPS', lambda r, g, b: ramp(.72, .8, g / r) * ramp(.22, .4, r) * ramp(.8, .7, b / g)), ('LIPS', lambda r, g, b: ramp(.86, .98, b / g) * ramp(1.35, 1.6, r / g) * ramp(.2, .3, r))):
    if os.environ.get(k):
        m = gaussian_filter(on(*np.maximum(1e-3, COL.transpose(2, 0, 1))), 1)[..., None]; COL = COL * (1 + m * (np.array([float(v) for v in os.environ[k].split()]) - 1)); COL = COL.astype(np.float32)
if E('GAPS', 0):                         # thin scraps of the picture catch stray colour from beside them: repair from the head around them
    piece = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(piece)
    for u in UV: dr.polygon([(a * S - .5, (1 - b) * S - .5) for a, b in u], fill=1)
    depth = distance_transform_edt(np.array(piece) > 0); g = E('GAPS', 0)
    at = lambda uv: (np.clip(((1 - uv[..., 1]) * S).astype(int), 0, S - 1), np.clip((uv[..., 0] * S).astype(int), 0, S - 1))
    mid = UV.mean(1); clean = depth[at(mid)] > g + .5; fm = COL[at(mid)]
    around = np.median(fm[clean][cKDTree(c[clean]).query(c, 7)[1]], 1)
    off = np.maximum(abs(fm - around).max(1), abs(sample(UV) - around[:, None]).max((1, 2)))
    fix = ~clean & (off > E('GAP_OFF', .12)); n_ = np.maximum(1, np.bincount(F.ravel(), minlength=len(P)))[:, None]
    im, hit = draw(np.where(fix)[0], np.stack([np.bincount(F.ravel(), np.repeat(around[:, q], 3), len(P)) for q in range(3)], 1) / n_)
    keepers = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(keepers)
    for u in UV[~fix]: dr.polygon([(a * S - .5, (1 - b) * S - .5) for a, b in u], fill=1)
    hit &= ~((np.array(keepers) > 0) & (depth > g)); COL[hit] = im[hit]; inside = hit | (depth > g) | ((np.array(keepers) > 0) & (depth > 0))
    iy, ix = distance_transform_edt(~inside, return_distances=False, return_indices=True); COL, NRM = COL[iy, ix], NRM[iy, ix]
    print('line thin faces repaired %d of %d' % (fix.sum(), len(F)))
if os.environ.get('REMIX'):              # somebody else out of the same scan: remix.py
    import json; sys.path.insert(0, os.environ['HERE']); from remix import remix
    P, COL, NRM = remix(P, F, UV, COL, NRM, hair, cloth, draw, AVG, json.loads(os.environ['REMIX'])); print('line remixed')
HAIR = None
if E('HAIR_OWN', 0):
    at = np.where(c[:, 2] > 1.6)[0]; j = cKDTree(c[at]).query(c[at], 240, distance_upper_bound=.012)[1]
    deep = at[np.nanmean(np.append(hair[at].astype(float), np.nan)[j], 1) > E('HAIR_OWN', 0)]; dark = deep[hair[deep]]; hair[deep] = True; edge = hair.copy(); edge[deep] = False
    usual = fc.copy(); usual[deep] = np.median(fc[dark][cKDTree(c[dark]).query(c[deep], 60)[1]], 1)
    im, hit = draw(deep, None, usual); warm = (COL[..., 0] - COL[..., 2]) / np.maximum(.02, COL[..., 0])
    own = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(own)
    for u in UV[hair]: dr.polygon([(a * S - .5, (1 - b) * S - .5) for a, b in u], fill=1)
    if os.environ.get('REMIX'): warm[:] = 0    # repainted hair and headwear may be any colour, and has no skin left in it
    own = (np.array(own) > 0) & ~(hit & (warm > .28) & (COL @ [.3, .59, .11] > im @ [.3, .59, .11] + .035))
    rim = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(rim)
    for u in UV[edge]: dr.polygon([(a * S - .5, (1 - b) * S - .5) for a, b in u], fill=1)
    own &= (distance_transform_edt(own) > 1.5) | (np.array(rim) > 0)   # a scrap's rim is already mixed with its neighbour; the hairline keeps its fade
    iy, ix = distance_transform_edt(~own, return_distances=False, return_indices=True); HAIR = COL[iy, ix]
    if E('PART', 0):                     # a scan's bleached parting goes back to scalp: this share of the skin's colour
        scalp = np.median(fc[~cloth & ~hair & (sat > .3)], 0) * E('PART', 0); pale = np.clip((HAIR @ [.3, .59, .11] - .22) / .2, 0, 1)[..., None]
        HAIR = HAIR * (1 - pale) + scalp * pale
    HAIR = HAIR.reshape(S // 2, 2, S // 2, 2, 3).mean((1, 3)); print('line hair has its own picture, faces', len(deep))
# the tone the body's hands and arms should have
sk = ~cloth & ~hair & (c[:, 2] < 1.56) & (sat > .3); tone = np.median(fc[sk], 0)
print('skin tone', (tone * 255).round().astype(int).tolist())

# ---- weights: from the body's own surface, smoothed where its two meshes meet
def carry(P, V, T, W, shift=0):
    t = BVHTree.FromPolygons([Vector(p) for p in V], [tuple(map(int, x)) for x in T]); out = np.zeros((len(P), W.shape[1]))
    for i, p in enumerate(P):
        q, n, f, d = t.find_nearest(Vector((p[0], p[1], p[2] + shift))); tri = T[f]
        g = 1 / np.maximum(1e-6, np.linalg.norm(V[tri] - np.array(q), axis=1)); out[i] = (W[tri] * g[:, None]).sum(0) / g.sum()
    return out
W = carry(P, bodyV, bodyT, bodyW); hi = P[:, 2] > 1.56
W[hi] = 0; W[hi] = carry(P[hi], hv, ht, put(hn, hw))
hp = np.unique(F[hair]); W[hp] = 0; W[hp, joints.index('head')] = 1
band = ramp(1.60, 1.57, P[:, 2])[:, None]
for _ in range(40): W = W + .5 * band * (AVG @ W - W)
order = np.argsort(-W, 1)[:, :4]; Wn = np.take_along_axis(W, order, 1); Wn /= Wn.sum(1, keepdims=True)

# ---- write it for transplant.mjs
def image(name, a, space):
    n = len(a); im = bpy.data.images.new(name, n, n, alpha=False); im.colorspace_settings.name = space
    im.pixels.foreach_set(np.concatenate([a[::-1], np.ones((n, n, 1), np.float32)], 2).astype(np.float32).ravel()); im.update(); im.pack(); return im
ib, inn = image('Head_BaseColor', COL, 'sRGB'), image('Head_Normal', NRM, 'Non-Color')
ih = ib if HAIR is None else image('Hair_BaseColor', HAIR, 'sRGB')
def material(name, rough, ib=ib):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = rough
    a = nt.nodes.new('ShaderNodeTexImage'); a.image = ib; nt.links.new(a.outputs[0], bs.inputs['Base Color'])
    b = nt.nodes.new('ShaderNodeTexImage'); b.image = inn; nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = E('NORMAL', 1)
    nt.links.new(b.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal']); return m
me = bpy.data.meshes.new('Bust_Head'); me.from_pydata(P.tolist(), [], F.tolist())
me.materials.append(material('Likeness_Skin', E('ROUGH', .74))); me.materials.append(material('Likeness_Hair', .9, ih))
me.uv_layers.new(name='UVMap').data.foreach_set('uv', UV.astype(np.float32).ravel())
me.polygons.foreach_set('material_index', hair.astype(np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.update()
nh = bpy.data.objects.new('NewHead', me); bpy.context.scene.collection.objects.link(nh)
gs = [nh.vertex_groups.new(name=n) for n in joints]
for i in range(len(P)):
    for j, x in zip(order[i], Wn[i]):
        if x > 1e-4: gs[j].add([i], float(x), 'REPLACE')
nh.parent = arm; nh.modifiers.new('Armature', 'ARMATURE').object = arm
for x in bpy.data.objects: x.select_set(x in (nh, arm))
bpy.ops.export_scene.gltf(filepath=WORK + '/newhead.glb', export_format='GLB', use_selection=True, export_morph=False, export_animations=False, export_image_format='JPEG', export_jpeg_quality=88)
print('saved', len(P), 'points')
