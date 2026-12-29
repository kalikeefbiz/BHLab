"""One scanned head, several people: bust.py calls remix() last, on a head that already sits on the body.

    "REMIX": { "face": {...}, "shape": {...}, "tone": [r, g, b], "beard": {...}, "hair": {...}, "wrap": {...}, "marks": n }

  face    where things are on this head, in body metres: eye, nose, mouth, chin (heights), eyeX, front (y of the nose tip).
          Measured once per scan; every remix of that scan repeats it.
  shape   1 leaves a part alone, 1.1 makes it a tenth bigger: jaw, cheeks, nose, bridge, lips, eyes, skull (widths), ears.
          In metres: long (chin down), chinOut, noseOut, noseDown, browOut, eyesApart, browUp, browTilt (outer ends up), sag (jowls, for age)
  tone    multiplies the skin's colour. Whites of the eyes and hair keep theirs
  beard   cut: full | goatee | stubble | moustache; length in metres; colour; grey 0 to 1
  hair    cut: bald, or colour [r, g, b] and grey 0 to 1 for the cut the scan came with
          cut: grown puts hair on a scan that came bald: hair.py has its settings
  brows   [r, g, b]: another colour for the eyebrows;  iris: another colour for the eyes
  wrap    kind: durag | beanie; colour. Covers the hair, which is what a head is recognised by first
  marks   freckles and moles: how many
  erase   [side of the face -1 | 1, y, z, radius]: a tattoo or scar the new person doesn't share
  age     0 to 1: forehead lines, the folds beside the mouth, crow's feet
All of it is geometry and picture work on the one scan. The hairline, eyelids and ears stay the scan's own.
"""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
bump = lambda x, m, s: np.exp(-((x - m) / s) ** 2)

def warp(P, f, s):
    g = lambda k, d=1: s.get(k, d)
    x, y, z = P.T; side = np.sign(x); ax = abs(x); eye, nose, mouth, chin, front, ex = (f[k] for k in ('eye', 'nose', 'mouth', 'chin', 'front', 'eyeX'))
    fore = ramp(front + .085, front + .045, y); head = ramp(chin - .02, chin + .012, z); D = np.zeros_like(P)
    D[:, 0] += x * (g('jaw') - 1) * bump(z, chin + .024, .03) * ramp(chin - .025, chin + .005, z) * ramp(.06, .02, y)
    D[:, 0] += x * (g('cheeks') - 1) * bump(z, (nose + mouth) / 2 + .006, .026) * ramp(.05, .0, y)
    D[:, 0] += x * (g('skull') - 1) * ramp(mouth, eye + .02, z)
    mid = ramp(.034, .012, ax) * ramp(front + .05, front + .025, y)
    D[:, 0] += x * (g('nose') - 1) * mid * bump(z, nose - .002, .015)
    D[:, 0] += x * (g('bridge') - 1) * mid * bump(z, (eye + nose) / 2 + .004, .014)
    tip = bump(x, 0, .015) * bump(z, nose, .013) * fore
    D[:, 1] -= g('noseOut', 0) * tip; D[:, 2] -= g('noseDown', 0) * tip
    lip = bump(z, mouth, .013) * ramp(.042, .026, ax) * fore
    D[:, 2] += (z - mouth) * (g('lips') - 1) * lip; D[:, 1] -= .012 * (g('lips') - 1) * lip * ramp(.03, .0, ax)
    for q in (-1, 1):
        w = np.exp(-(((x - q * ex) / .021) ** 2 + ((z - eye) / .015) ** 2)) * fore
        D[:, 0] += (x - q * ex) * (g('eyes') - 1) * w; D[:, 2] += (z - eye) * (g('eyes') - 1) * w
        D[:, 0] += q * g('eyesApart', 0) * np.exp(-(((x - q * ex) / .026) ** 2 + ((z - eye - .006) / .024) ** 2)) * fore
    D[:, 2] += (g('browUp', 0) + g('browTilt', 0) * (ax - ex) / .02) * bump(z, eye + .019, .011) * ramp(.07, .055, ax) * fore
    D[:, 1] -= g('browOut', 0) * bump(z, eye + .019, .012) * ramp(.06, .03, ax) * fore
    D[:, 1] -= g('chinOut', 0) * bump(z, chin + .012, .016) * bump(x, 0, .026) * fore
    D[:, 2] -= g('long', 0) * ramp(eye - .012, chin + .008, z) * ramp(chin - .05, chin - .004, z) * ramp(.05, -.01, y)
    jowl = bump(ax, .05, .016) * bump(z, chin + .02, .017) * fore
    D[:, 2] -= g('sag', 0) * jowl; D[:, 0] += side * g('sag', 0) * .6 * jowl
    ear = ramp(.074, .088, ax) * bump(z, (eye + nose) / 2 - .004, .034) * ramp(-.03, -.005, y)
    D[:, 0] += side * (ax - .074) * (g('ears') - 1) * 1.5 * ear; D[:, 2] += (z - (eye + nose) / 2) * (g('ears') - 1) * ear
    return P + D * head[:, None]

def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); v = np.stack([np.bincount(F.ravel(), np.repeat(n[:, q], 3), len(P)) for q in range(3)], 1)
    return v / np.maximum(1e-12, np.linalg.norm(v, axis=1))[:, None]

def remix(P, F, UV, COL, NRM, hair, cloth, draw, AVG, cfg):
    grow = cfg.get('hair', {}).get('cut') == 'grown'
    if grow: hair[:] = False                 # what looked like hair was the shadow of a shaved scalp
    f, rng, S = cfg['face'], np.random.default_rng(cfg.get('seed', 1)), COL.shape[0]; eye, nose, mouth, chin, front, ex = (f[k] for k in ('eye', 'nose', 'mouth', 'chin', 'front', 'eyeX'))
    top = np.where(P[F][:, :, 2].max(1) > chin - .05)[0]; at, hit = draw(top, P)      # where on the head each texel lies
    d, (iy, ix) = distance_transform_edt(~hit, return_indices=True); on = d < 5; at = at[iy, ix]; x, y, z = at[..., 0], at[..., 1], at[..., 2]; ax = abs(x)
    vh = np.bincount(F.ravel(), np.repeat(hair, 3).astype(float), len(P)) / np.maximum(1, np.bincount(F.ravel(), minlength=len(P)))
    for _ in range(3): vh = AVG @ vh
    hm, _ = draw(top, np.repeat(vh[:, None], 3, 1)); hm = hm[iy, ix][..., 0] * on
    fine = gaussian_filter(rng.normal(0, 1, (S, S)), 1.0); fine /= fine.std(); lumps = gaussian_filter(rng.normal(0, 1, (S, S)), 5); lumps /= lumps.std()
    lum = COL @ np.array([.3, .59, .11], np.float32); sat = 1 - COL.min(2) / np.maximum(1e-3, COL.max(2)); out = np.zeros(len(P)); Q = P.copy()
    corner = np.maximum(ramp(eye + .026, eye + .032, z) * ramp(.036, .044, ax), ramp(eye + .002, eye + .010, z) * ramp(.058, .064, ax)) * ramp(.005, -.012, y) * on   # the hairline's corners, which bust.py counts as face
    hm = np.maximum(hm, corner * ramp(.26, .15, gaussian_filter(lum, 2)))
    hm = np.maximum(hm, ramp(eye + .048, eye + .056, z) * ramp(.23, .12, gaussian_filter(lum, 3)) * on)      # and dark hair pulled back off the forehead
    mix = lambda a, b, w: a * (1 - w[..., None]) + b * w[..., None]
    skin = np.clip((sat - .12) / .16, 0, 1) * ramp(.05, .2, lum)
    lids = np.exp(-(((ax - ex) / .017) ** 2 + ((z - eye) / .009) ** 2)) * ramp(front + .06, front + .045, y)
    skin = np.maximum(skin, ramp(.45, .8, gaussian_filter(skin, 8)) * ramp(.05, .2, lum) * (1 - ramp(.3, .5, lids)))      # pale shine on skin is skin too, the whites of the eyes are not
    usual = np.median(COL[on & (hm < .05) & (z > nose) & (z < eye + .05) & (lum > .15) & (ax < .06)], 0)

    h = cfg.get('hair', {}); crown = ramp(.25, .6, hm)
    if h.get('cut') == 'bald' or cfg.get('wrap'):        # the scan's hair is taken down to a skull
        wide = np.maximum(vh, ramp(eye + .024, eye + .034, P[:, 2]) * ramp(.036, .046, abs(P[:, 0])))
        for _ in range(16): wide = np.maximum(wide, AVG @ wide)
        soft = ramp(.03, .5, wide)[:, None]
        for _ in range(140): Q = Q + soft * (AVG @ Q - Q) * .9
        out -= .0015 * ramp(.3, .9, vh)
    if h.get('cut') == 'bald':
        fade = np.maximum(ramp(.02, .3, hm), ramp(eye - .02, eye + .012, z) * ramp(-.065, -.045, y) * ramp(.03, .06, ax)); fade = np.maximum(fade, gaussian_filter(np.maximum(fade, corner), 5))   # and the shaved sides round it
        shade = usual * (.93 + .012 * fine + .02 * lumps)[..., None] * np.array([.97, .99, 1.02]); COL = mix(COL, np.clip(shade, 0, 1), fade * on); NRM = mix(NRM, np.array([.5, .5, 1.]), fade * on)
        skin = np.maximum(skin, fade)
    elif 'colour' in h or 'grey' in h:
        w = np.clip(ramp(.05, .35, hm) * ramp(.30, .12, lum) , 0, 1) * on
        if 'colour' in h: COL = mix(COL, np.array(h['colour']) * np.clip(.62 + 3.2 * lum + .09 * fine, .3, 1.5)[..., None], w * .92)
        if 'grey' in h:
            streak = np.clip(.5 + .5 * fine + (h['grey'] - .5) * 1.6, 0, 1); COL = mix(COL, np.array([.50, .49, .48]) * np.clip(.7 + 2.2 * lum, 0, 1.3)[..., None], w * streak * .8)
    t = np.array(cfg.get('tone', [1, 1, 1])); COL = COL * (1 + skin[..., None] * (t - 1))
    if cfg.get('brows'):
        w = ramp(.034, .026, abs(ax - ex)) * bump(z, eye + .019, .012) * ramp(.80, .55, lum / (usual @ [.3, .59, .11])) * on; COL = mix(COL, np.array(cfg['brows']) * np.clip(.7 + 1.4 * lum, .5, 1.5)[..., None], w)
    if cfg.get('iris'):
        r_ = np.hypot(ax - f.get('irisX', ex), z - f.get('irisZ', eye)); w = ramp(.0068, .0056, r_) * ramp(.42, .30, lum) * ramp(front + .06, front + .045, y); COL = mix(COL, np.array(cfg['iris']) * np.clip(4 * lum, .15, 1.6)[..., None], w * on)
    if grow:
        from hair import grown, bun
        stands, paint, inside = grown(f, h, cfg.get('seed', 1)); cover, shade, lie = paint(x, y, z, fine); cover = cover * on
        c0 = np.array(h.get('colour', [.06, .05, .045])) * shade[..., None]
        if h.get('grey'): c0 = mix(c0, np.array([.50, .49, .48]) * shade[..., None], np.clip(h['grey'] + (.05 if h.get('style') == 'buzz' else .18) * lie + .07 * fine, 0, 1))
        COL = mix(COL, np.clip(c0, 0, 1), cover); gy, gx = np.gradient(shade); NRM = mix(NRM, np.stack([np.clip(.5 + 1.2 * gx, .2, .8), np.clip(.5 + 1.2 * gy, .2, .8), np.full_like(gx, .93)], 2), cover)
        out += stands(*P.T); skin = np.minimum(skin, 1 - cover)
        solid = paint(*P[F].mean(1).T, 0)[0] > .6; hair[solid] = True

    b = cfg.get('beard')
    if b:
        q = dict(full=0, goatee=1, stubble=2, moustache=3)[b['cut']]
        k = (1.8, 1, 3, 1)[q]
        def zone(x, y, z):                    # cheeks: a line from the ear's front down to the corner of the mouth
            ax = abs(x); back = np.clip((y - front) / .10, 0, 1); line = mouth + .002 + .055 * back ** 1.6; low = chin - .012 + .012 * back
            m = ramp(line + .006 * k, line - .006 * k, z) * ramp(low - .008 * k, low + .004 * k, z)
            m = m * ramp(-.014, -.024, y - .024 * ramp(mouth + .012, mouth - .012, z))                                       # clear of the ear
            tash = ramp(.034, .025, ax) * bump(z, mouth + .0148 - (.10 if q < 3 else .35) * np.maximum(0, ax - .012), .0046 if q < 3 else .0058) * ramp(front + .05, front + .035, y)
            if q == 1: m = m * ramp(1.06, .90, np.hypot(ax / .035, (z - mouth + .018) / .038)) * ramp(front + .055, front + .04, y)
            if q == 3: m = m * 0
            lips = ramp(1.25, .95, np.hypot(ax / .029, (z - mouth) / .0118)) * ramp(front + .05, front + .035, y)
            return m * (1 - lips), tash * (1 - lips)
        m, tash = zone(x, y, z); m = np.maximum(m, .9 * tash) * on; edge = np.clip(4 * m * (1 - m), 0, 1); dens = np.clip(m + (.22 + .25 * edge) * fine * ramp(.03, .2, m), 0, 1) * (.34 if q == 2 else np.clip(.84 + .10 * fine + .05 * lumps, .5, .96))
        c0 = np.array(b.get('colour', [.045, .038, .034])) * np.clip(1.12 + .55 * fine + .18 * lumps, .3, 2.6)[..., None]
        if b.get('grey'): c0 = mix(c0, np.array([.55, .54, .52]) * np.clip(1 + .2 * fine, .5, 1.4)[..., None], np.clip(b['grey'] + .16 * fine, 0, 1))
        COL = mix(COL, c0, dens); gy, gx = np.gradient(fine); rough = np.stack([.5 + .16 * gx, .5 + .16 * gy, np.full_like(gx, .95)], 2); NRM = mix(NRM, rough, dens * .8)
        mv = zone(*P.T); mv = np.maximum(mv[0], (.3 if q < 3 else 1) * mv[1]); clump = np.sin(P[:, 0] * 900) * np.sin(P[:, 2] * 760 + P[:, 1] * 500); out += b.get('length', 0) * ramp(.25, .9, mv) * (1 + .16 * clump)

    for sx, ey, ez, er in cfg.get('erase', []):       # a mark that belongs to the scan's own person: skin from just around it
        r_ = np.where(x * sx > .02, np.hypot(y - ey, z - ez), 9) / er; ring = on & (r_ > 1.15) & (r_ < 1.9); w = ramp(1.12, .95, r_) * on
        COL = mix(COL, np.median(COL[ring & (lum > np.median(lum[ring]) * .8)], 0) * (1 + .02 * fine + .015 * lumps)[..., None], w); NRM = mix(NRM, np.array([.5, .5, 1.]), w)
        soft = (ramp(1.5, 1, np.where(P[:, 0] * sx > .02, np.hypot(P[:, 1] - ey, P[:, 2] - ez), 9) / er))[:, None]
        for _ in range(60): Q = Q + soft * (AVG @ Q - Q) * .9

    if cfg.get('age'):                       # forehead lines, the fold from nose to mouth, crow's feet: a crease and its shadow
        def lines(x, y, z, w):
            ax = abs(x); fr = ramp(front + .075, front + .05, y); m = 0
            for n, h_ in enumerate((.036, .0435, .051)): m = np.maximum(m, (.9 - .12 * n) * bump(z, eye + h_ + .0016 * np.sin(x * 95 + n * 2) - 1.6 * x * x, w) * ramp(.044, .026, ax) * fr)
            t = np.clip((nose + .002 - z) / (nose - mouth + .008), 0, 1); m = np.maximum(m, bump(ax, .0185 + .0135 * t ** .8, w * 1.3) * ramp(nose + .008, nose, z) * ramp(mouth - .012, mouth - .004, z) * fr)
            for q_ in (-.5, 0, .5): m = np.maximum(m, .6 * bump(z, eye + .001 + q_ * (ax - ex - .014) , w * .8) * ramp(ex + .017, ex + .021, ax) * ramp(ex + .034, ex + .026, ax))
            return m
        crease = lines(x, y, z, .0011) * on; COL = COL * (1 - .34 * cfg['age'] * crease[..., None] * np.array([.8, 1, 1.05])); out -= .0009 * cfg['age'] * lines(*P.T, .0016)

    if cfg.get('marks'):
        spots = np.zeros((S, S)); yy, xx = np.where(on & (hm < .02) & (z > mouth) & (z < eye + .004) & (ax > .006) & (ax < .06) & (y < front + .06) & ~((abs(z - eye) < .012) & (abs(ax - ex) < .022)))
        for k in rng.integers(0, len(yy), cfg['marks']): spots[yy[k], xx[k]] += rng.uniform(.5, 1.4)
        spots = np.clip(gaussian_filter(spots, 1.7) * 18, 0, .55); COL = COL * (1 - spots[..., None] * np.array([.55, .75, .85]))

    w = cfg.get('wrap')
    if w:
        col = np.array(w['colour']); kind = w['kind']
        def over(x, y, z):                    # height above the edge: low on the nape, across the forehead, clear of the ears
            back = ramp(-.09, .085, y); edge = (eye + .044) * (1 - back) + (eye - .050 if kind == 'durag' else eye - .040) * back
            return z - edge - .016 * bump(y, .004, .035) * ramp(.05, .07, abs(x))
        u = over(x, y, z); inside = ramp(-.0006, .0006, u) * on; ang = np.arctan2(x, -(y - .0))
        if kind == 'durag':
            fold = .5 + .5 * np.sin(ang * 9 + z * 60); hem = bump(u, .006, .0015); seam = bump(x, 0, .0012) * (z > eye + .05)
            cloth_ = col * (.86 + .14 * fold + .02 * fine - .3 * hem - .35 * seam)[..., None]; nx = .5 + .10 * np.cos(ang * 9 + z * 60)
        else:
            rib = np.sin(ang * 62); cuff = ramp(.0385, .0375, u); cloth_ = col * (.84 + .17 * rib * (.6 + .4 * cuff) + .05 * fine - .35 * bump(u, .039, .0016))[..., None]; nx = .5 + .2 * np.cos(ang * 62)
        COL = mix(COL, np.clip(cloth_, 0, 1), inside); NRM = mix(NRM, np.stack([nx, np.full_like(nx, .5), np.full_like(nx, .95)], 2), inside)
        hair[over(*P[F].mean(1).T) > .003] = True      # cloth over the forehead is as matt as the rest of it
        uv_ = over(*P.T); on_ = ramp(-.001, .0025, uv_)
        out = np.where(uv_ > -.001, on_ * (.0035 if kind == 'durag' else .0095 + .0035 * ramp(.040, .037, uv_) + .003 * ramp(eye + .075, eye + .125, P[:, 2])), out)
        if kind == 'beanie': Q[:, 2] += .004 * ramp(eye + .08, eye + .13, P[:, 2]) * on_
    Q = Q + normals(Q, F) * out[:, None]
    if grow and h.get('bun'): Q = bun(Q, f, h)
    # the gaps between the picture's pieces still hold the old colours, and from far away they blend in: fill them from the nearest piece
    _, below = draw(np.setdiff1d(np.arange(len(F)), top), P); on = hit | below
    core = on & (distance_transform_edt(on) > 1.5); core |= on & (distance_transform_edt(~core) > 2.5)
    iy, ix = distance_transform_edt(~core, return_distances=False, return_indices=True); COL, NRM = COL[iy, ix], NRM[iy, ix]
    return warp(Q, f, cfg.get('shape', {})).astype(P.dtype), np.clip(COL, 0, 1).astype(np.float32), np.clip(NRM, 0, 1).astype(np.float32)
