"""Give a scan its own neck back where a hoodie (or the scan's cut edge) hid it, so bust.py can join it low.

bust.py wants bare skin down to the collarbones. Some scans wear a hoodie, or stop just under the hairline. This cuts
the neck along the lowest skin all the way round, drops the hoodie, and grows skin from that edge down onto the body:
the edge keeps its own colour and direction, and the lower half is the body's own shape.

    eval settings; python3 -I skirt.py out.glb        (build-bust.sh does this when SKIRT is set)

  SKIRT        1 turns it on
  SKIRT_TRIM   metres cut off above the lowest skin, where the cloth's shadow is (.006)
  SKIRT_R      skin further than this from the neck's middle isn't neck (.085)
  SKIRT_LOW    the lowest the cut may come (1.5): a V of skin at the throat is grown again below it
  SKIRT_TOP    the highest it may go (1.62); SKIRT_BACK the same behind the neck
  SKIRT_SCARF  a yellow bandana round the neck belongs to him too, this far out from the neck's middle (0: none)
  SKIRT_HOOD   dark cloth below this height is a hood and comes off first (0: the cut alone frees it)
  SKIRT_WRAP   "degrees height": from this far round (0 is the throat) the scarf is cut off at this height and made again
  SKIRT_NEAR   how far above the edge its colour is taken from (.035)
  SKIRT_INK    metres the tattoos at the sides of the neck run on below the edge (0)
  S, X, Y, Z   as in bust.py
"""
import bpy, os, sys, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import gaussian_filter, gaussian_filter1d, maximum_filter1d, distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw
E = lambda k, d: float(os.environ.get(k, d))
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
ang = lambda p: np.arctan2(p[:, 0], -(p[:, 1] - AXY))
PUT = np.array([E('X', 0), E('Y', 0), E('Z', 1.62)]); SCALE = E('S', .245)

def arrays(o):
    me = o.data; V = np.empty(3 * len(me.vertices)); me.vertices.foreach_get('co', V); M = np.array(o.matrix_world); V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    me.calc_loop_triangles(); n = len(me.loop_triangles); T = np.empty(3 * n, int); L = np.empty(3 * n, int)
    me.loop_triangles.foreach_get('vertices', T); me.loop_triangles.foreach_get('loops', L); return V, T.reshape(-1, 3), L.reshape(-1, 3)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.environ['BASE'])
(hv, ht, _), (bv, bt, _) = arrays(bpy.data.objects['Head']), arrays(bpy.data.objects['Base'])
AXY = float(np.mean([f(hv[abs(hv[:, 2] - 1.54) < .012][:, 1]) for f in (np.min, np.max)]))
body = BVHTree.FromPolygons([Vector(p) for p in np.vstack([hv, bv])], [tuple(map(int, t)) for t in np.vstack([ht[(hv[ht][:, :, 2] < 1.585).all(1)], bt[(bv[bt][:, :, 2] > 1.2).all(1)] + len(hv)])])

bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.environ['SRC'])
o = max((x for x in bpy.data.objects if x.type == 'MESH'), key=lambda x: len(x.data.vertices)); V, T, L = arrays(o)
UV = np.empty(2 * len(o.data.loops)); o.data.uv_layers.active.data.foreach_get('uv', UV); UV = UV.reshape(-1, 2)[L]
def image(socket):
    if not next(n for n in o.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs[socket].links: return np.ones((S, S, 3), np.float32) * np.float32([.5, .5, 1])
    n = next(n for n in o.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs[socket].links[0].from_node
    while n.type != 'TEX_IMAGE': n = next(l.from_node for x in n.inputs for l in x.links)
    w, h = n.image.size; a = np.empty(w * h * 4, np.float32); n.image.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1, :, :3].copy()
COL = image('Base Color'); S = len(COL); NRM = image('Normal')
key, weld = np.unique(np.round(V / 2e-4).astype(np.int64), axis=0, return_inverse=True); weld = weld.ravel()
P = np.zeros((len(key), 3)); P[weld] = V * SCALE + PUT; F = weld[T]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, UV = F[ok], UV[ok]
def main(F, UV):
    i = F[:, [0, 1, 2]].ravel(); j = F[:, [1, 2, 0]].ravel(); comp = connected_components(coo_matrix((np.ones(len(i)), (i, j)), (len(P),) * 2))[1][F[:, 0]]
    k = comp == np.bincount(comp[P[F[:, 0], 2] > 1.66]).argmax(); return F[k], UV[k]
F, UV = main(F, UV)
at = lambda uv: COL[np.clip(((1 - uv[..., 1]) * S).astype(int), 0, S - 1), np.clip((uv[..., 0] * S).astype(int), 0, S - 1)]
fc = at(UV.mean(1)); c = P[F].mean(1); sat = 1 - fc.min(1) / np.maximum(1e-6, fc.max(1)); lum = fc @ [.3, .59, .11]
skin = (sat > E('SKIN_SAT', .3)) & (lum > .1) & (fc[:, 0] > fc[:, 2] * 1.25) & (np.hypot(c[:, 0], c[:, 1] - AXY) < E('SKIRT_R', .085)) & (c[:, 2] < E('SKIRT_TOP', 1.62) + .03)

yellow = (fc[:, 2] < fc[:, 0] * .3) & (fc[:, 0] > .3)
if E('SKIRT_SCARF', 0): skin |= yellow & (np.hypot(c[:, 0], c[:, 1] - AXY) < E('SKIRT_SCARF', 0)) & (c[:, 2] < 1.65)
if E('SKIRT_HOOD', 0):                   # the hood round it: dark or grey cloth, by the majority around (a print has dark spots too)
    dark = (sat < .3) | (lum < .1); lid = E('SKIRT_HOOD', 0) - .014 * ramp(1.9, 2.4, abs(ang(c))); low_ = np.where(c[:, 2] < lid)[0]; near = cKDTree(c[low_]).query(c[low_], 60)[1]
    hood = np.zeros(len(F), bool); hood[low_] = dark[low_][near].mean(1) > .5
    q = P[F].mean(1); a_ = np.degrees(np.arctan2(q[:, 0], -(q[:, 1] - AXY))); r_ = np.hypot(q[:, 0], q[:, 1] - AXY); cell = ((a_ + 180) // 5).astype(int) * 1000 + ((q[:, 2] - 1.4) // .006).astype(int)
    inner = np.full(80000, 9.); np.minimum.at(inner, cell[q[:, 2] > 1.4], r_[q[:, 2] > 1.4]); cell = np.clip(cell, 0, 79999)      # and whatever stands off the layer nearest the neck, at the sides and back
    hood |= (q[:, 2] < lid) & (abs(a_) > 60) & (r_ > inner[cell] + E('SKIRT_SNUG', .008)); F, UV = main(F[~hood], UV[~hood])
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); u_, n = np.unique(np.sort(e, 1), axis=0, return_counts=True); open_ = u_[n == 1]     # the torn edge it leaves: comb it straight, and the cloth beside it a little
    M_ = lambda e: coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(P),) * 2).tocsr()
    rim_ = M_(open_); n_ = np.asarray(rim_.sum(1)).ravel(); on = (n_ > 0) & (P[:, 2] < 1.64); all_ = M_(u_); deg = np.maximum(1, np.asarray(all_.sum(1)).ravel()); near_ = on.astype(float)
    for _ in range(5): near_ = np.maximum(near_, .8 * (all_ @ near_) / deg * 1.6).clip(0, 1) * (P[:, 2] < 1.64)
    for _ in range(40):
        P[on] += .5 * ((rim_ @ P)[on] / n_[on, None] - P[on]); k = (near_ > .05) & ~on; P[k] += (.4 * near_[k])[:, None] * ((all_ @ P)[k] / deg[k, None] - P[k])
    fc = at(UV.mean(1)); c = P[F].mean(1); sat = 1 - fc.min(1) / np.maximum(1e-6, fc.max(1)); lum = fc @ [.3, .59, .11]; r_ = np.hypot(c[:, 0], c[:, 1] - AXY)
    yellow = (fc[:, 2] < fc[:, 0] * .3) & (fc[:, 0] > .3); skin = (yellow & (r_ < E('SKIRT_SCARF', 0)) | (sat > .3) & (lum > .1) & (r_ < E('SKIRT_R', .085))) & (c[:, 2] < 1.65); print('line hood faces', hood.sum())

# ---- the cut: the lowest skin at every angle round the neck, evened out
N = 120; bin_ = lambda p: np.floor((ang(p) + np.pi) / (2 * np.pi) * N).astype(int) % N    # 0 is the throat
low = np.full(N, np.nan); b = bin_(c[skin]); z = c[skin][:, 2]
for q in range(N):
    m = b == q
    if m.sum() > min(8, len(F) // 15000): low[q] = np.percentile(z[m], 1.5)
know = np.where(~np.isnan(low))[0]; low = np.interp(np.arange(N), know, low[know], period=N)
print('lowest skin, throat round to nape and back', np.roll(low, N // 2)[::10].round(3).tolist())
mid = (np.arange(N) + .5) / N * 2 * np.pi - np.pi; back = ramp(1.6, 2.4, abs(mid))
cut = np.clip(low + E('SKIRT_TRIM', .006), E('SKIRT_LOW', 1.5), E('SKIRT_TOP', 1.62) * (1 - back) + E('SKIRT_BACK', E('SKIRT_TOP', 1.62)) * back)
cut = gaussian_filter1d(maximum_filter1d(cut, 5, mode='wrap'), 3, mode='wrap')
WRAP = [float(v) for v in os.environ.get('SKIRT_WRAP', '').split()]      # behind this angle the scarf is made again: cut above it
if WRAP: behind = ramp(np.radians(WRAP[0]), np.radians(WRAP[0] + 22), abs(mid)); cut = cut * (1 - behind) + WRAP[1] * behind
height = lambda p: np.interp((ang(p) + np.pi) / (2 * np.pi) * N - .5, np.arange(N), cut, period=N)

# ---- cut the triangles along it
d = P[:, 2] - height(P); d[abs(d) < 2e-4] = 2e-4; new, made, f_, u_ = [], {}, [], []
def edge(a, b):
    k = (min(a, b), max(a, b))
    if k not in made: t = d[k[0]] / (d[k[0]] - d[k[1]]); made[k] = len(P) + len(new); new.append(P[k[0]] + t * (P[k[1]] - P[k[0]]))
    t = d[a] / (d[a] - d[b]); return made[k], t
up = (d[F] > 0).sum(1); whole = up == 3
for t in np.where((up > 0) & (up < 3))[0]:
    k = d[F[t]] > 0; one = up[t] == 1; q0 = int(np.argmax(k if one else ~k)); q = [(q0 + s) % 3 for s in range(3)]; v = F[t][q]; x = UV[t][q]
    (a, ta), (b_, tb) = edge(v[0], v[1]), edge(v[0], v[2]); xa = x[0] + ta * (x[1] - x[0]); xb = x[0] + tb * (x[2] - x[0])
    if one: f_.append([v[0], a, b_]); u_.append([x[0], xa, xb])
    else: f_ += [[a, v[1], v[2]], [a, v[2], b_]]; u_ += [[xa, x[1], x[2]], [xa, x[2], xb]]
P = np.vstack([P, new]); F, UV = main(np.vstack([F[whole], f_]), np.concatenate([UV[whole], u_])); born = np.arange(len(P)) >= len(d)
# the edge of the neck: open edges whose both ends were made by the cut; the longest ring of them
e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); s_ = np.sort(e, 1); _, first, n = np.unique(s_, axis=0, return_index=True, return_counts=True)
rim = e[first[n == 1]]; rim = rim[born[rim].all(1)]; nxt = {int(a): int(b) for a, b in rim}; rings = []
while nxt:
    a = next(iter(nxt)); r = [a]
    while r[-1] in nxt:
        a = nxt.pop(r[-1])
        if a == r[0]: break
        r.append(a)
    rings.append(r)
ring = np.array(max(rings, key=lambda r: np.linalg.norm(np.diff(P[r], axis=0), axis=1).sum())); print('rings', [len(r) for r in rings][:8], 'rim', len(ring))

# ---- the new skin: from the edge, down and onto the body
COLS, ROWS = len(ring), 22
R0 = P[ring]; turn = np.unwrap(ang(R0)); print('turn %.2f' % ((turn[-1] - turn[0]) / 2 / np.pi))
u = np.array([np.sin(turn), -np.cos(turn)]).T; rad0 = np.hypot(R0[:, 0], R0[:, 1] - AXY)
def out(q, z):
    h = body.ray_cast(Vector((u[q, 0] * .5, AXY + u[q, 1] * .5, z)), Vector((-u[q, 0], -u[q, 1], 0)))[0]
    return np.hypot(h.x, h.y - AXY) if h else np.nan
floor = 1.425; G = np.zeros((ROWS + 1, COLS, 3)); G[0] = R0
for r_ in range(1, ROWS + 1):
    t = r_ / ROWS; z = R0[:, 2] + (floor - R0[:, 2]) * t; b_ = np.array([out(q, z[q]) for q in range(COLS)]); b_ = np.where(np.isnan(b_), .06, b_)
    own = rad0; k = ramp(0, .045, R0[:, 2] - z)                                   # over the first 4.5 cm it leaves the scan's own width for the body's
    rad = np.minimum(own * (1 - k) + b_ * k, .16); G[r_] = np.stack([u[:, 0] * rad, AXY + u[:, 1] * rad, z], 1)
for _ in range(30):
    G[1:-1] = .5 * G[1:-1] + .125 * (np.roll(G, 1, 1) + np.roll(G, -1, 1))[1:-1] + .125 * (G[:-2] + G[2:])
wrapped = ramp(np.radians(WRAP[0] - 4), np.radians(WRAP[0] + 14), abs(np.arctan2(np.sin(turn), np.cos(turn)))) if WRAP else np.zeros(COLS)
if WRAP:                                 # cloth stands off the neck and lies in soft folds
    drop = G[:1, :, 2] - G[..., 2]; puff = wrapped * ramp(0, .004, drop) * (.0055 + .0035 * np.sin(drop / .011 + 2.2 * np.sin(turn * 1.5)) * ramp(.002, .012, drop)) * ramp(.085, .06, drop)
    G[..., 0] += u[:, 0] * puff; G[..., 1] += u[:, 1] * puff
base = len(P); idx = np.vstack([ring, base + np.arange(ROWS * COLS).reshape(ROWS, COLS)]); P = np.vstack([P, G[1:].reshape(-1, 3)])

# ---- a place for it in the picture: the largest free block of the right shape
full = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(full)
for x in UV: dr.polygon([(a * S, (1 - b) * S) for a, b in x], fill=1)
q = 8; m = S // q; busy = (distance_transform_edt(np.array(full) == 0) < 6).reshape(m, q, m, q).any((1, 3)); I = np.pad(busy.astype(int).cumsum(0).cumsum(1), ((1, 0), (1, 0))); best = (0,)
for h in range(4, m, 2):
    for w in range(max(8, h), min(m, h * 8), 2):
        if h * w <= best[0]: continue
        free = np.argwhere(I[h:, w:] - I[:-h, w:] - I[h:, :-w] + I[:-h, :-w] == 0)
        if len(free): best = (h * w, *(free[0] * q), h * q, w * q)
        else: break
_, y0, x0, h, w = best; print('free block %d x %d' % (w, h)); x0, y0, w, h = x0 + 4, y0 + 4, w - 8, h - 8
gu = (x0 + np.linspace(0, 1, COLS + 1) * w) / S; gv = 1 - (y0 + np.linspace(0, 1, ROWS + 1) * h) / S
f_, u_ = [], []
for r_ in range(ROWS):
    for k in range(COLS):
        j = (k + 1) % COLS; A, B, C, D = idx[r_, k], idx[r_, j], idx[r_ + 1, j], idx[r_ + 1, k]; xa, xb, ya, yb = gu[k], gu[k + 1], gv[r_], gv[r_ + 1]
        f_ += [[B, A, D], [B, D, C]]; u_ += [[(xb, ya), (xa, ya), (xa, yb)], [(xb, ya), (xa, yb), (xb, yb)]]      # the rim ran with the scan's faces, so the new ones run against it
# its colour: the skin just above the edge, evening out to the neck's usual tone further down
fc = at(UV.mean(1)); c = P[F].mean(1); sat = 1 - fc.min(1) / np.maximum(1e-6, fc.max(1)); lum = fc @ [.3, .59, .11]
yellow = (fc[:, 2] < fc[:, 0] * .3) & (fc[:, 0] > .3)
face = ~yellow & (sat > .3) & (c[:, 2] > 1.61) & (c[:, 2] < 1.69) & (c[:, 1] < AXY - .03) & (fc[:, 0] > fc[:, 2] * 1.25); cheek = np.median(lum[face & (lum > np.median(lum[face]) * .75)])
near = ~yellow & (sat > .3) & (c[:, 2] < height(c) + E('SKIRT_NEAR', .035)) & (lum > cheek * .72) & (lum < cheek * 1.25); usual = np.median(fc[near], 0); print('line neck tone', (usual * 255).round().tolist(), 'cheek %.2f' % cheek, near.sum())
j = cKDTree(c[near]).query(R0, 24)[1]; first = np.median(fc[near][j], 1); first = gaussian_filter1d(first, 6, axis=0, mode='wrap')
rows = np.linspace(0, 1, h)[:, None, None]; cols = np.linspace(0, COLS, w); line = np.stack([np.interp(cols, np.arange(COLS + 1), np.append(first[:, i], first[0, i])) for i in range(3)], 1)
patch = line[None] * (1 - ramp(0, .5, rows)) + usual * ramp(0, .5, rows)
if WRAP:                                 # plain cloth in the scarf's own colour, darker in the folds; the picture has too little room for a print
    dye = np.median(fc[yellow & (c[:, 2] < 1.66)], 0); t_ = np.interp(cols, np.arange(COLS + 1), np.append(turn, turn[0] + np.sign(turn[-1] - turn[0]) * 2 * np.pi))[None]
    deep_ = np.linspace(0, 1, h)[:, None] * (np.interp(cols, np.arange(COLS + 1), np.append(R0[:, 2], R0[0, 2])) - floor)[None]
    fold = np.sin(deep_ / .011 + 2.2 * np.sin(t_ * 1.5)); light = .86 + .17 * fold - .3 * ramp(.0035, .001, deep_) - .12 * np.exp(-((deep_ - .007) / .0011) ** 2)
    share = np.interp(cols, np.arange(COLS + 1), np.append(wrapped, wrapped[0]))[None, :, None] > .3; patch = np.where(share, dye * light[..., None], patch)
if E('SKIRT_INK', 0):                    # neck tattoos run on past the edge: the scan's own, turned over, fading out this far down
    area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) * (c[:, 2] < height(c) + E('SKIRT_INK', 0) + .02); rng = np.random.default_rng(0)
    k = rng.choice(len(F), 900000, p=area / area.sum()); g = rng.dirichlet([1, 1, 1], len(k))[..., None]; spot, tint = (P[F[k]] * g).sum(1), at((UV[k] * g).sum(1))
    rr = np.linspace(0, ROWS, h); lo = np.minimum(rr.astype(int), ROWS - 1); cc = cols.astype(int) % COLS; c2 = (cc + 1) % COLS; fr, fc_ = (rr - lo)[:, None, None], (cols - cols.astype(int))[None, :, None]
    grid = lambda A: (A[lo][:, cc] * (1 - fc_) + A[lo][:, c2] * fc_) * (1 - fr) + (A[lo + 1][:, cc] * (1 - fc_) + A[lo + 1][:, c2] * fc_) * fr
    here = grid(G); rim_ = here[:1]; deep = rim_[..., 2] - here[..., 2]; over = rim_ + (rim_ - here) * [.2, .2, 1]; side_ = abs(ang(here.reshape(-1, 3))).reshape(h, w)
    ink = tint[cKDTree(spot).query(over.reshape(-1, 3))[1]].reshape(h, w, 3); share = ramp(E('SKIRT_INK', 0), E('SKIRT_INK', 0) * .3, deep) * ramp(.45, .75, side_) * ramp(1.75, 1.45, side_)
    patch = patch * (1 - share[..., None]) + ink * share[..., None]
grain = gaussian_filter(np.random.default_rng(1).normal(0, 1, (h, w)), 1.1); patch = np.clip(patch * (1 + .018 * (grain / grain.std())[..., None]), 0, 1)
pad = lambda a: np.pad(a, ((4, 4), (4, 4), (0, 0)), 'edge'); COL[y0 - 4:y0 + h + 4, x0 - 4:x0 + w + 4] = pad(patch); NRM[y0 - 4:y0 + h + 4, x0 - 4:x0 + w + 4] = (.5, .5, 1)
F = np.vstack([F, f_]); UV = np.concatenate([UV, u_]); used, inv = np.unique(F, return_inverse=True); P = (P[used] - PUT) / SCALE; F = inv.reshape(-1, 3)

for x in list(bpy.data.objects): bpy.data.objects.remove(x)
def pic(name, a, space):
    im = bpy.data.images.new(name, S, S, alpha=False); im.colorspace_settings.name = space; im.pixels.foreach_set(np.concatenate([a[::-1], np.ones((S, S, 1), np.float32)], 2).astype(np.float32).ravel()); im.update(); im.pack(); return im
m = bpy.data.materials.new('Scan'); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']
a = nt.nodes.new('ShaderNodeTexImage'); a.image = pic('col', COL, 'sRGB'); nt.links.new(a.outputs[0], bs.inputs['Base Color'])
a = nt.nodes.new('ShaderNodeTexImage'); a.image = pic('nrm', NRM, 'Non-Color'); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(a.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal'])
me = bpy.data.meshes.new('Scan'); me.from_pydata(P.tolist(), [], F.tolist()); me.materials.append(m); me.uv_layers.new(name='UVMap').data.foreach_set('uv', UV.astype(np.float32).ravel())
me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.update(); x = bpy.data.objects.new('Scan', me); bpy.context.scene.collection.objects.link(x)
bpy.ops.export_scene.gltf(filepath=sys.argv[-1], export_format='GLB', export_image_format='AUTO'); print('skirt saved', len(F))
