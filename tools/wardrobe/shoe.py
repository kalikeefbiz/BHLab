"""A low-top cupsole sneaker, lofted the way one is made: an upper pulled from the sole's outline to the eyelets and the
collar, with a tongue under it, laces across it and a sock inside. No brand's shape, marks or logo. Built for his left foot
(+x) and mirrored."""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from cloth import Mesh, edge_band, join, noise, ramp, unit

TAU = 2 * np.pi
line = lambda d, w: np.exp(-(d / w) ** 2)
CX = .113
# round the shoe from the heel over the outside: sole outline (x, z), and the edge of the upper (x, z, height)
KEYS = np.array([
    (0, -.082, 0, -.064, .092), (.034, -.056, .030, -.042, .080), (.0385, -.012, .0345, -.004, .073), (.0425, .038, .0255, .034, .090),
    (.0505, .098, .0185, .082, .083), (.044, .154, .0135, .122, .070), (-.006, .193, -.002, .136, .065), (-.046, .158, -.0175, .121, .070),
    (-.0465, .106, -.0225, .082, .084), (-.035, .043, -.0265, .034, .092), (-.034, -.008, -.0335, -.004, .075), (-.032, -.053, -.029, -.042, .081)])
# a high-top: the same foot, with the collar over the ankle and the eyelets running up to it
HIGH = np.c_[KEYS[:, :2], [
    (0, -.064, .150), (.034, -.044, .148), (.0395, -.010, .144), (.036, .028, .142), (.020, .068, .098), (.0135, .120, .071),
    (-.002, .136, .066), (-.0175, .119, .071), (-.0225, .068, .099), (-.035, .028, .143), (-.0385, -.010, .145), (-.033, -.044, .148)]]
cut_ = [KEYS]                                 # the one being built
RIM = .031                                    # where the upper leaves the cupsole


def outline(f, cols):
    k = np.r_[cut_[0], cut_[0][:1]][:, cols]
    return CubicSpline(np.linspace(0, 1, len(k)), k, bc_type='periodic')(np.asarray(f) % 1)


def spring(z):
    """The sole curls up off the ground at the toe."""
    return .010 * ramp(.115, .215, z) + .002 * ramp(-.05, -.10, z)


def upper(f, t, lift=0.):
    """A point on the upper: f round the shoe (0..1 from the heel), t from the sole (0) to the eyelets (1)."""
    o, i = outline(f, [0, 1]), outline(f, [2, 3, 4])
    a = np.c_[o[:, 0], RIM + spring(o[:, 1]), o[:, 1]]
    b = np.c_[i[:, 0], i[:, 2], i[:, 1]]
    d = np.linalg.norm(b - a, axis=1, keepdims=True)
    out = unit(np.c_[a[:, 0] - b[:, 0], 0 * f, a[:, 2] - b[:, 2]])
    front = ramp(.32, .46, f) * ramp(.68, .54, f)
    up = np.c_[0 * f, 1 + 0 * f, 0 * f]
    # leaves the sole nearly upright, arrives along the instep (front) or upright at the collar (back)
    s = d * (up * 1.35 + out * .22)
    e = d * (up * (.95 - .75 * front)[:, None] - out * (.25 + 1.05 * front)[:, None])
    t = t[:, None]
    h = 2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2
    return a * h[0] + s * h[1] + b * h[2] + e * h[3]


def _sheet(P, n, m, closed, part, **k):
    i = np.arange(n * m).reshape(n, m)
    if closed:
        i = np.c_[i, i[:, 0]]
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], 2).reshape(-1, 4)
    g = Mesh(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), P=P, N=0 * P, Q=np.c_[k['f'], k['t'], np.full(len(P), float(part))])
    return g.smooth_normals()


def _outward(m, centre):
    if ((m.P - centre) * m.N).sum() < 0:
        m.T = m.T[:, ::-1]
        m.a['N'] *= -1
    return m


def tube(c, thick, sides=6):
    """A round cord along the points c."""
    along = unit(np.gradient(c, axis=0))
    a = unit(np.cross(along, [.31, .2, .93]))
    b = np.cross(along, a)
    g = np.arange(sides) / sides * TAU
    p = np.concatenate([q + thick * (np.cos(g)[:, None] * u + np.sin(g)[:, None] * v) for q, u, v in zip(c, a, b)])
    m = _sheet(p, len(c), sides, True, 6, f=np.tile(g / TAU, len(c)), t=np.repeat(np.linspace(0, 1, len(c)), sides))
    if ((m.P - np.repeat(c, sides, 0)) * m.N).sum() < 0:
        m.T, m.a['N'] = m.T[:, ::-1], -m.N
    return m


def build(nf=88, over=None, proud=.0016, sole=None, cords=(), rows=15, high=False):
    """Parts of the left shoe, joined; Q = (f, t, part): 0 upper, 1 sole, 2 tongue, 3 lace, 4 sock, 5 lining, 6 cord.

    over: the raised panels (like overlay below), standing `proud` metres off the upper. sole: (f, outline, outward) ->
    rows of points from the top edge down, instead of the cupsole. cords: round cords, each (points, thickness).
    high: a high-top."""
    cut_[0] = HIGH if high else KEYS
    mid = np.array([0, .045, .05])
    F = np.arange(nf) / nf
    T = np.r_[np.linspace(0, .9, rows), .95, 1]
    f, t = (a.ravel() for a in np.meshgrid(F, T))
    up = _outward(_sheet(upper(f, t), len(T), nf, True, 0, f=f, t=t), mid)
    # the overlays really stand off the panels under them
    P, N = up.P, up.N
    up.a['P'] = P + N * (proud * (over or overlay)(f, t, P)[0] + .0016 * ramp(.86, .95, t) * (1 - ramp(.24, .30, f) * ramp(.76, .70, f)))[:, None]
    top = up.P[-nf:]
    lin = np.concatenate([top, top - [0, .006, 0] + (np.array([0, 0, 0]) - top) * [.10, 0, .02], top - [0, .034 if high else .024, 0] + (np.array([0, 0, 0]) - top) * [.16 if high else .08, 0, .02]])
    if high:                                               # an ankle narrows, so its lining follows the wall itself
        lin = [top]
        for k, off in ((.93, .0035), (.80, .0045)):
            q = _sheet(upper(f, t), len(T), nf, True, 0, f=f, t=t)
            j = np.argmin(np.abs(T - k))
            n_ = up.N[j * nf:(j + 1) * nf]
            lin.append(q.P[j * nf:(j + 1) * nf] - n_ * off)
        lin = np.concatenate(lin)
    lf, lt = np.tile(F, 3), np.repeat([0, .5, 1], nf)
    lining = _outward(_sheet(lin, 3, nf, True, 5, f=lf, t=lt), mid)
    lining.T, lining.a['N'] = lining.T[:, ::-1], -lining.N
    # cupsole: wall with a rolled top edge, a groove, and a flat bottom
    prof = np.array([(-.004, .0345), (.0012, .0350), (.0034, .0335), (.0040, .030), (.0042, .013), (.0036, .0112), (.0044, .0095), (.0040, .003), (.0015, .0), (-.02, .0)])
    o = outline(F, [0, 1])
    tan = np.roll(o, -1, 0) - np.roll(o, 1, 0)
    nrm = unit(np.c_[-tan[:, 1], tan[:, 0]])
    nrm *= np.sign((nrm * (o - [0, .05])).sum(1).mean())
    rows = []
    for a, y in prof:
        q = o + nrm * a
        rows.append(np.c_[q[:, 0], y + spring(o[:, 1]) * (1 if y > .002 else 1), q[:, 1]])
    rows.append(np.c_[o[:, 0] * .15, spring(o[:, 1]), .05 + (o[:, 1] - .05) * .55])
    heights = np.repeat(np.r_[prof[:, 1], -.01], nf)
    if sole:
        rows = sole(F, o, nrm)
        heights = np.concatenate(rows)[:, 1] - np.tile(spring(o[:, 1]), len(rows))
    sf, st = np.tile(F, len(rows)), heights
    base = _outward(_sheet(np.concatenate(rows), len(rows), nf, True, 1, f=sf, t=st), np.array([0, .018, .05]))
    # tongue: padded, runs up under the laces and stands proud of the collar
    tz, tw = np.linspace(0, 1, 16), np.linspace(-1, 1, 9)
    mid_y = PchipInterpolator([0, .3, .65, .85, 1], [.060, .078, .104, .142, .176] if high else [.060, .077, .095, .112, .127])(tz)
    mid_z = PchipInterpolator([0, .3, .65, .85, 1], [.136, .100, .064, .047, .040] if high else [.136, .100, .050, .030, .020])(tz)
    v, u = (a.ravel() for a in np.meshgrid(tz, tw, indexing='ij'))
    wide = np.interp(tz, [0, .3, .8, .95, 1], [.012, .024, .031, .031, .026])[(v * 15 + .5).astype(int)]
    q = np.c_[u * wide, mid_y[(v * 15 + .5).astype(int)] - .009 * u ** 2 - .002, mid_z[(v * 15 + .5).astype(int)] - .006 * u ** 2]
    tongue = _outward(_sheet(q, 16, 9, False, 2, f=u * .5 + .5, t=v), mid)
    tongue = edge_band(tongue, .005, -tongue.N)
    # flat laces, straight across between facing eyelets, each dipping into the slit's edge
    laces = []
    side = lambda a: np.interp(a, [0, 1], [.250 if high else .262, .425])
    ties = 8 if high else 6
    for k in range(ties):
        a = (k + .4) / ties
        fo, fi = side(a), 1 - side(a)
        A, B = upper(np.array([fo]), np.array([.90]))[0], upper(np.array([fi]), np.array([.90]))[0]
        s = np.linspace(0, 1, 13)
        c = A + (B - A) * s[:, None]
        c[:, 1] += .0135 * np.sin(np.pi * s) ** .8 + .0012
        dips = ramp(.10, 0, np.minimum(s, 1 - s))
        c[:, 1] -= .0055 * dips
        along = unit(np.gradient(c, axis=0))
        fwd = unit(np.cross(along, np.array([0, 1., 0])))
        uprt = np.cross(fwd, along)
        g = np.arange(8) / 8 * TAU
        ring = lambda j: c[j] + np.cos(g)[:, None] * fwd[j] * .0043 + (np.sign(np.sin(g)) * np.abs(np.sin(g)) ** .7)[:, None] * uprt[j] * .0013
        p = np.concatenate([ring(j) for j in range(13)])
        laces.append(_sheet(p, 13, 8, True, 3, f=np.tile(np.arange(8) / 8, 13), t=np.repeat(s, 8)))
        m = laces[-1]
        cc = np.repeat(c, 8, 0)
        if ((m.P - cc) * m.N).sum() < 0:
            m.T, m.a['N'] = m.T[:, ::-1], -m.N
    # sock
    sy = np.linspace(.055, .178 if high else .150, 6)
    g = np.arange(24) / 24 * TAU
    p = np.concatenate([np.c_[np.cos(g) * r, 0 * g + y, z + np.sin(g) * r * 1.2] for y, r, z in zip(sy, np.interp(sy, [.055, .11, .14, .178], [.024, .025, .034, .040]) if high else np.linspace(.0335, .037, 6), np.linspace(-.004, -.006, 6))])
    if high:                                               # and its sock fits the leg inside it
        from pieces import SKIN
        leg = SKIN.P[(SKIN.P[:, 0] > 0) & (SKIN.P[:, 1] < .3)] - [CX, 0, 0]
        p = p.reshape(6, 24, 3)
        for j in np.nonzero(sy > .12)[0]:
            q = leg[np.abs(leg[:, 1] - sy[j]) < .016]
            mid_ = (q.max(0) + q.min(0)) / 2
            r = np.array([np.max((q - mid_) @ [np.cos(a), 0, np.sin(a)]) for a in g]) + .0060
            p[j] = np.c_[mid_[0] + np.cos(g) * r, 0 * g + sy[j], mid_[2] + np.sin(g) * r]
        p = p.reshape(-1, 3)
    sock = _outward(_sheet(p, 6, 24, True, 4, f=np.tile(g / TAU, 6), t=np.repeat(np.linspace(0, 1, 6), 24)), np.array([0, .1, -.005]))
    keep = [up, lining, base, tongue, *laces, sock, *(tube(*c) for c in cords)]
    m = join(*keep)
    # where a ring closes, f runs on to 1 instead of back to 0, or the whole shoe is painted into that last strip
    f = m.Q[:, 0][m.T]
    over_ = (np.ptp(f, axis=1) > .5) & np.isin(m.Q[m.T[:, 0], 2], (0, 1, 4, 5))
    low = over_[:, None] & (f < .5)
    first, back = np.unique(m.T[low], return_inverse=True)
    n = len(m.P)
    m.T = m.T.copy()
    m.T[low] = n + back.ravel()
    for k in m.a:
        m.a[k] = np.concatenate([m.a[k], m.a[k][first]])
    m.a['Q'][n:, 0] += 1
    m.a['P'] = m.P + [CX, 0, 0]
    return m


def overlay(f, t, P, which=False):
    """(coverage, seam distance in metres-ish) of the raised yellow panels: toe guard, eyestay, heel."""
    a = np.abs(f - .5)                                       # 0 at the toe, .5 at the heel
    toe = (.46 - 1.9 * np.clip(a - .06, 0, 1) ** 1.25 * 1.6 + .02) - t     # low guard round the toe, running back along the sole
    toe = np.where(a < .27, toe, -1)
    eye = np.minimum(t - (.66 + .10 * ramp(.10, .02, a)), .262 - a)          # round the eyelets
    leg = np.minimum(.030 - np.abs(a - .235 - .05 * (t - .7)), .72 - t)      # strap from the eyelets down to the sole
    heel = np.where(a > .33, np.minimum(a - .385 - .055 * np.sin(t * 2.6), .90 - t), -1)
    parts = np.stack([toe, eye, leg * 3.2, heel * 3])
    d = parts.max(0)
    return (ramp(-.004, .012, d), d, parts.argmax(0)) if which else (ramp(-.004, .012, d), d)


def paint(tones, blocks=None, warm=(.58, .40, .24), over=None, wall_art=None, art=None, cord=None, holes=(.163, 6), sewn=(.034, .062, .0065), edge=.42):
    """tones: overlays, panels, sole, lace, lining. blocks: a colour each for toe guard, eyestay, strap, heel and the toe
    box between them, where the overlays are not all one colour. warm: what the overlays turn to in shadow.
    over: the raised panels, as in build. wall_art, art: (P, f, t, colour, height) -> (colour, height) for the sole and the
    upper. cord: the cords' colour. holes: how far round the eyelets run, and how many. sewn: two rows of stitches, how far in
    from a panel's edge, and how thick. edge: how dark the shadow a panel throws is."""
    body, panel, sole, lace, lining = tones

    def f_(P, N, a):
        from pieces import mix, tint
        f, t, part = a['Q'].T
        K = np.round(part)
        x, y, z = P.T
        one = np.ones(len(P))
        lift = a['A']
        cov, d, which = (over or overlay)(f, t, P, True)
        ab = np.abs(f - .5)
        grain = noise(P, (.0016, .0016, .0016), 2)
        crease = np.clip(1 - 4 * np.abs(noise(P, (.030, .02, .006), 2)), 0, 1) * line(ab - .10, .05) * line(t - .62, .2)
        raised, under = tint(body, 1 + .04 * grain), tint(panel, 1 + .03 * grain)
        if blocks is not None:
            raised = np.asarray(blocks)[which] * (1 + .04 * grain)[:, None]
            under = mix(under, tint(blocks[4], 1 + .03 * grain), ramp(.215, .205, ab))
        c = mix(under, raised, cov)
        gap = line(d + .004, .010)                            # the shadow a panel's cut edge throws
        st = line(d - sewn[0], sewn[2]) + line(d - sewn[1], sewn[2])
        dash = ramp(-.3, .1, np.sin((x * .6 + z + y * .6) * TAU / .0036))
        stitch = np.clip(st, 0, 1) * dash * cov
        c = c * (1 - edge * gap[:, None])
        c = mix(c, np.clip(raised * 1.35 + .08, 0, 1), stitch * .8)
        # breathing holes on the toe panel
        gx, gz = (x - CX) % .0085 - .00425, z % .0085 - .00425
        hole = ramp(.0019, .0013, np.hypot(gx, gz)) * (cov < .1) * (ab < .075) * (t > .50) * (t < .70)
        c = c * (1 - .55 * hole[:, None])
        eyelet_a = (ab - .075) / holes[0] * holes[1] - .4
        ey = np.hypot((eyelet_a - np.round(eyelet_a)) * .017, (t - .885) * .055)
        hole2 = ramp(.0032, .0026, ey) * (ab > .07) * (ab < .072 + holes[0]) * (t > .8)
        c = mix(c, tint(np.array([.10, .08, .06]), one), hole2)
        h = .0010 * cov - .0007 * hole - .0012 * hole2 + .00006 * grain - .0005 * crease * (cov < .5) + .0004 * stitch - .0004 * np.clip(st, 0, 1) * cov
        if art:
            c, h = art(P, f, t, c, h)
        up = K == 0
        # the sole: stitched rim, a line round it, texture at the toe and heel, coloured tread
        wall = K == 1
        rib = (np.sin(f * TAU * 150) * .5 + .5) * ramp(.0145, .016, t) * ramp(.0275, .026, t) * ((ab < .13) | (ab > .43))
        cs = tint(sole, 1 - .10 * (1 - rib) * ((ab < .13) | (ab > .43)) * ramp(.0145, .016, t) * ramp(.0275, .026, t) - .30 * line(t - .0118, .0009))
        cs = mix(cs, tint(np.clip(sole * .80, 0, 1), one), line(t - .0315, .0007) * (np.sin(f * TAU * 190) > -.2))
        cs = mix(cs, tint(body, one), ramp(.0112, .0102, t))
        hs = .0006 * rib - .0008 * line(t - .0118, .0010) + .0003 * line(t - .0315, .0008)
        if wall_art:
            cs, hs = wall_art(P, f, t, tint(sole, one), 0 * f)
        ton = tint(lining, 1 + .02 * noise(P, .0015, 2) - .25 * line(np.abs(f - .5) - .42, .012))
        label = (np.abs(f - .5) < .30) & (t > .84) & (t < .965)
        ton = np.where(label[:, None], tint(body, one), ton)
        lc = tint(lace, .93 + .07 * np.sin((x + z * .5) * TAU / .0016) * np.sin(f * TAU * 6))
        so = tint(lining, .95 - .10 * (np.sin(f * TAU * 48) * .5 + .5))
        col = np.select([up[:, None], wall[:, None], (K == 2)[:, None], (K == 3)[:, None], (K == 4)[:, None], (K == 6)[:, None]], [c, cs, ton, lc, so, tint(body if cord is None else cord, .9 + .1 * np.sin((f + t * 24) * TAU * 2))], tint(lining, .85 * one))
        hh = np.select([up, wall, K == 2, K == 4], [h, hs, .0008 * label, .0005 * np.sin(f * TAU * 48)], 0)
        s = (ramp(1.0, .15, lift) ** .8)[:, None]
        deep = np.where((up & (cov > .5))[:, None], warm, [.48, .43, .42])
        return dict(color=col * (1 - s + s * deep), height=hh)
    return f_
