"""Prints, patches and stones lifted off Vesper's clothing sheets as pictures with a see-through ground.

    python3 prints.py <Hood-Hero-Lab>/art/wardrobe/drop-01      -> prints/*.png  (only needed again when a sheet changes)

lay(name, u, v) reads one back: u, v are 0..1 across and down the print. Returns (colour, how much it covers).
"""
import os
import sys
from functools import lru_cache
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import binary_closing, binary_dilation, binary_fill_holes, gaussian_filter, label, map_coordinates

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'prints')
# sheet, cell (column, row), box in the 418 px cell, how its ground is told apart, and how strongly
CUTS = {
    'dog': ('men', (1, 0), (92, 106, 316, 377), 'all', None),
    'car': ('men', (2, 0), (80, 122, 312, 318), 'far', (.05, .15)),
    'luck': ('women', (1, 0), (112, 108, 302, 314), 'pink', (.02, .12)),
    'dagger': ('men', (0, 1), (119, 94, 171, 222), 'solid', .42),
    'star': ('women', (0, 1), (146, 246, 198, 336), 'stones', (.05, .13)),
    'thorn-chest': ('women', (0, 0), (232, 92, 318, 180), 'light', (.22, .45)),
    'thorn-sleeve': ('women', (0, 0), (318, 192, 374, 352), 'light', (.22, .45)),
    'varsity-y': ('men', (2, 2), (219, 98, 286, 187), 'fill', .16),
    'dice': ('women', (2, 2), (216, 116, 276, 158), 'light', (.76, .90)),
}
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def cut(folder):
    os.makedirs(HERE, exist_ok=True)
    for name, (sheet, (cx, cy), box, how, k) in CUTS.items():
        im = Image.open(f'{folder}/{sheet}.png').convert('RGB').crop([box[i] + 418 * (cx, cy)[i % 2] for i in range(4)])
        big = im.resize((im.width * 4, im.height * 4), Image.LANCZOS).filter(ImageFilter.UnsharpMask(4, 90, 2))
        c = np.asarray(big, np.float32) / 255
        lum = c.mean(2)
        ground = np.median(np.concatenate([c[:8].reshape(-1, 3), c[:, :8].reshape(-1, 3), c[:, -8:].reshape(-1, 3)]), 0)
        far = np.linalg.norm(c - ground, axis=2)
        if how == 'all':                                             # printed edge to edge: only its sides fade out
            h, w = lum.shape
            y, x = np.mgrid[:h, :w]
            edge = np.minimum(np.minimum(x, w - 1 - x), y)
            a = ramp(0, 40, edge) * np.maximum(ramp(60, 260, edge), ramp(.06, .22, gaussian_filter(far, 2)))
        elif how in ('far', 'light', 'pink'):
            a = ramp(*k, dict(far=far, light=lum, pink=c[..., 0] - c[..., 1])[how])
        elif how == 'stones':
            a = np.clip(ramp(*k, lum - gaussian_filter(lum, 14)) * 1.2, 0, 1)
        else:                                                        # one sewn-on patch, holes and all
            m = binary_closing((lum if how == 'solid' else far) > k, iterations=5)
            m = binary_fill_holes(m) if how == 'solid' else m
            n = label(m)[0]
            a = gaussian_filter((n == np.bincount(n.ravel())[1:].argmax() + 1).astype(float), 1.5)
        n, count = label(lum > .9)                                   # not the white page beside the garment
        rim = set(np.unique(np.r_[n[0], n[-1], n[:, 0], n[:, -1]])) - {0}
        page = np.isin(n, [k for k in rim if (n == k).sum() > 900])
        if how != 'all':
            a = a * ~binary_dilation(page, iterations=14)
        Image.fromarray((np.dstack([c, a]) * 255).round().astype(np.uint8), 'RGBA').save(f'{HERE}/{name}.png')


@lru_cache(None)
def _read(name):
    a = np.asarray(Image.open(f'{HERE}/{name}.png'), np.float32) / 255
    return a[..., :3], a[..., 3]


def lay(name, u, v, on=True):
    c, a = _read(name)
    h, w = a.shape
    at = [np.clip(v, 0, 1) * (h - 1), np.clip(u, 0, 1) * (w - 1)]
    pick = lambda s: map_coordinates(s, at, order=1, mode='nearest')
    inside = (u > 0) & (u < 1) & (v > 0) & (v < 1) & on
    return np.stack([pick(c[..., k]) for k in range(3)], 1), np.where(inside, pick(a), 0)


if __name__ == '__main__':
    cut(sys.argv[1])
