"""Make a nameplate pendant's outline from a script font.

  pip install fonttools shapely
  python3 tools/wardrobe/name_pendant.py <font.woff|ttf> "Mega" wardrobe/pendants/mega.json [--bold 30] [--tall 1.1] [--slant 10] [--tilt 11] [--no-swoosh]

Writes two sets of outlines, in units where the pendant is 1 wide and centred: `plate` (the gold edge)
and `face` (the stones, set just inside it). wardrobe/chain.js gives them depth. Mega's uses Lobster
(SIL Open Font License, npm @fontsource/lobster). Keep to fonts whose licence allows this.
"""
import argparse, json
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from shapely import affinity
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

ap = argparse.ArgumentParser()
ap.add_argument('font'); ap.add_argument('text'); ap.add_argument('out')
ap.add_argument('--bold', type=float, default=30, help='thicken the strokes, in 1/1000 em')
ap.add_argument('--tall', type=float, default=1.1, help='stretch the letters upward')
ap.add_argument('--slant', type=float, default=10, help='degrees the letters lean forward')
ap.add_argument('--space', type=float, default=.35, help='room between letters, as a share of the added boldness: low values make them overlap')
ap.add_argument('--rim', type=float, default=.013, help='gold edge round the stones, as a share of the width')
ap.add_argument('--tilt', type=float, default=11, help='degrees the name climbs to the right')
ap.add_argument('--no-swoosh', action='store_true')
a = ap.parse_args()

font = TTFont(a.font); em = font['head'].unitsPerEm; cmap = font.getBestCmap(); glyphs = font.getGlyphSet()


def rings(name):
    """A glyph's contours as point lists, curves flattened."""
    pen = DecomposingRecordingPen(glyphs); glyphs[name].draw(pen)
    out, cur, t = [], [], np.linspace(0, 1, 9)[1:, None]
    for op, pts in pen.value:
        if op == 'moveTo': cur = [np.array(pts[0], float)]
        elif op == 'lineTo': cur.append(np.array(pts[0], float))
        elif op == 'curveTo':
            p0, (p1, p2, p3) = cur[-1], [np.array(p, float) for p in pts]
            cur += list((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3)
        elif op == 'qCurveTo':
            q = [np.array(p, float) for p in pts]
            for i in range(len(q) - 1):
                end = q[i + 1] if i == len(q) - 2 else (q[i] + q[i + 1]) / 2
                p0 = cur[-1]; cur += list((1 - t) ** 2 * p0 + 2 * (1 - t) * t * q[i] + t * t * end)
        elif op in ('closePath', 'endPath'): out.append(cur)
    return out


layers, x = [], 0  # bottom layer first; each one keeps its own gold edge where it crosses another
for ch in a.text:
    g = cmap[ord(ch)]; glyph = None
    for r in rings(g):  # holes run the other way round, so symmetric difference cuts them out
        p = Polygon(r).buffer(0); glyph = p if glyph is None else glyph.symmetric_difference(p)
    if glyph is not None:
        glyph = affinity.translate(affinity.skew(affinity.scale(glyph, 1, a.tall, origin=(0, 0)), a.slant, origin=(0, 0)).buffer(a.bold * em / 1000), x)
        layers.append(glyph)
    x += glyphs[g].width + a.bold * em / 1000 * 2 * a.space

shape = unary_union(layers)
if not a.no_swoosh:  # the last letter's tail curls down and runs back under the name
    x0, _, x1, _ = shape.bounds; w = x1 - x0; b = -.02 * em
    P = np.array([[x1 - .03 * w, b + .10 * w], [x1 + .05 * w, b + .075 * w], [x1 + .055 * w, b - .055 * w], [x1 - .12 * w, b - .08 * w],
                  [x1 - .34 * w, b - .11 * w], [x1 - .50 * w, b - .085 * w], [x1 - .74 * w, b - .19 * w]])
    def bez(p, n=24):
        t = np.linspace(0, 1, n)[:, None]; return (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t * t * p[2] + t ** 3 * p[3]
    line = np.vstack([bez(P[:4]), bez(P[3:])[1:]]); n = len(line)
    k = np.linspace(0, 1, n); width = (.034 + .024 * k) * w
    dots = [LineString([line[i], line[i + 1]]).buffer(width[i]) for i in range(n - 1)]
    layers.insert(0, unary_union(dots))

layers = [affinity.rotate(g, a.tilt, origin=(0, 0)) for g in layers]
shape = unary_union(layers)
x0, y0, x1, y1 = shape.bounds; s = 1 / (x1 - x0)
place = lambda g: affinity.scale(affinity.translate(g, -(x0 + x1) / 2, -(y0 + y1) / 2), s, s, origin=(0, 0))
soft = lambda g: g.buffer(-.004).buffer(.008).buffer(-.004)
layers = [place(g) for g in layers]
plate = soft(unary_union(layers))
face = [g.buffer(-a.rim).difference(unary_union(layers[i + 1:])) if i + 1 < len(layers) else g.buffer(-a.rim) for i, g in enumerate(layers)]
face = unary_union([g.buffer(-.003).buffer(.003) for g in face])


def out(g):
    g = g.simplify(.0011)
    parts = g.geoms if hasattr(g, 'geoms') else [g]
    ring = lambda r: [[round(px, 4), round(py, 4)] for px, py in list(r.coords)[:-1]]
    return [{'outline': ring(p.exterior), 'holes': [ring(h) for h in p.interiors if Polygon(h).area > 2e-5]} for p in parts if p.area > 2e-4]


data = {'text': a.text, 'height': round((y1 - y0) * s, 4), 'plate': out(plate), 'face': out(face)}
json.dump(data, open(a.out, 'w'), separators=(',', ':'))
print(a.out, len(data['plate']), 'plate', len(data['face']), 'face pieces,', sum(len(r['outline']) + sum(map(len, r['holes'])) for k in ('plate', 'face') for r in data[k]), 'points')
