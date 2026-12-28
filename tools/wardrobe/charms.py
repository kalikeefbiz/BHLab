"""Draws the small pendants that are not names, in the same file format as name_pendant.py.

  python3 tools/wardrobe/charms.py wardrobe/pendants
"""
import json, math, sys
from shapely.geometry import MultiPolygon, Point, Polygon
from shapely.ops import unary_union


def mirrored(right):
    """A symmetrical outline from its right-hand side, top to bottom."""
    return Polygon(right + [(-x, y) for x, y in reversed(right) if x > 1e-6])


def soft(shape, r):
    return shape.buffer(-r).buffer(2 * r).buffer(-r)


def rings(shape):
    out = []
    for p in (shape.geoms if isinstance(shape, MultiPolygon) else [shape]):
        p = p.simplify(0.004)
        out.append({'outline': [[round(x, 4), round(y, 4)] for x, y in list(p.exterior.coords)[:-1]],
                    'holes': [[[round(x, 4), round(y, 4)] for x, y in list(h.coords)[:-1]] for h in p.interiors]})
    return out


def save(folder, name, plate, face, case=None):
    """case: a black holder behind the plate, for a badge."""
    x0, y0, x1, y1 = (case or plate).bounds
    from shapely.affinity import scale, translate
    k = 1 / (x1 - x0)
    fit = lambda s: scale(translate(s, -(x0 + x1) / 2, -(y0 + y1) / 2), k, k, origin=(0, 0))
    data = {'text': name, 'height': round((y1 - y0) * k, 4), 'plate': rings(fit(plate)), 'face': rings(fit(face)) if face else []}
    if case:
        data['case'] = rings(fit(case))
    with open(f'{folder}/{name}.json', 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    print(name, data['height'])


folder = sys.argv[1]

# Joker: a crest with a notched top that runs down into a drop
crest = soft(mirrored([(0, .74), (.20, .84), (.34, .80), (.50, .92), (.49, .55), (.38, .22), (.20, -.06), (.10, -.24),
                       (.17, -.40), (.13, -.62), (0, -.84)]), .03)
save(folder, 'crest', crest, crest.buffer(-.085).intersection(mirrored([(0, 2), (2, 2), (2, -.02), (0, -.02)])))

# Dizzy: a round medal
disc = Point(0, 0).buffer(.5, 24)
save(folder, 'medal', disc, unary_union([disc.buffer(-.07).difference(disc.buffer(-.18)), Polygon([(0, .22), (.17, 0), (0, -.22), (-.17, 0)])]))

# Stixx City Police: the crossed shield, on a leather holder
crest = Polygon([(-.88, 1), (0, .93), (.88, 1), (1, .90), (.97, -.24), (.84, -.44), (0, -1.0), (-.84, -.44), (-.97, -.24), (-1, .90)])
ray = lambda x, y: Polygon([(-y * .07, x * .07), (x * 1.6 - y * .17, y * 1.6 + x * .17), (x * 1.6 + y * .17, y * 1.6 - x * .17), (y * .07, -x * .07)])
bars = unary_union([ray(-.72, .69), ray(.72, .69), ray(-.72, -.55), ray(.72, -.55), Polygon([(-.11, -.30), (.11, -.30), (.11, -1), (-.11, -1)])])
save(folder, 'badge', unary_union([crest.difference(crest.buffer(-.17)), bars.intersection(crest)]), None,
     Polygon([(-1.05, 1.42), (1.05, 1.42), (1.30, 1.17), (1.30, -.60), (.52, -1.36), (-.52, -1.36), (-1.30, -.60), (-1.30, 1.17)]))
