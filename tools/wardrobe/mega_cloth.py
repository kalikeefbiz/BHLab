"""Paint Mega's cloth: python3 tools/wardrobe/mega_cloth.py  (needs numpy, scipy, pillow).
Writes tools/wardrobe/cloth/mega-*.jpg, laid out as jacket.mjs and cargos.mjs expect. The lattice print is our
own (an M in a diamond), standing in for the designer pattern in the artwork. Folds are painted as height,
which gives both the shading and the slope image."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates

OUT = os.path.join(os.path.dirname(__file__), 'cloth'); os.makedirs(OUT, exist_ok=True)
N = 1024; rng = np.random.default_rng(7)
INK, WARM, TAN, GOLD, RIB = [np.array(c, np.float32) for c in ([27, 22, 21], [66, 45, 32], [178, 132, 84], [214, 160, 74], [20, 17, 17])]


def noise(h, w, sx, sy, seed):
    r = np.random.default_rng(seed).standard_normal((h, w)).astype(np.float32); g = gaussian_filter(r, (sy, sx), mode='wrap'); return g / (g.std() + 1e-6)


def weave(h, w): return 1 + 0.035 * np.random.default_rng(3).standard_normal((h, w)).astype(np.float32)


def lattice(h, w, mmx, mmy, cell=44.0):
    """Diamond lattice with an M in every other diamond. mmx, mmy: millimetres per pixel. 0..1 ink mask."""
    S = 220; im = Image.new('L', (S, S)); d = ImageDraw.Draw(im)
    for a in (0, S):  # diamonds, drawn as pairs of thin lines, and a stud at each crossing
        for o in (-7, 7):
            d.line([(a - S / 2 + o, S / 2), (a + o, S)], fill=150, width=3); d.line([(a - S / 2 + o, S / 2), (a + o, 0)], fill=150, width=3)
            d.line([(a + S / 2 + o, S / 2), (a + o, S)], fill=150, width=3); d.line([(a + S / 2 + o, S / 2), (a + o, 0)], fill=150, width=3)
    for p in ((0, S / 2), (S, S / 2), (S / 2, 0), (S / 2, S)): d.ellipse([p[0] - 11, p[1] - 11, p[0] + 11, p[1] + 11], fill=255)
    def em(cx, cy, k):
        d.line([(cx - 24, cy + 26 * k), (cx - 24, cy - 26 * k), (cx, cy + 8 * k), (cx + 24, cy - 26 * k), (cx + 24, cy + 26 * k)], fill=255, width=10, joint='curve')
        d.line([(cx - 34, cy + 26 * k), (cx - 14, cy + 26 * k)], fill=255, width=7); d.line([(cx + 14, cy + 26 * k), (cx + 34, cy + 26 * k)], fill=255, width=7)
    em(S / 2, S / 2, 1)
    for x in (0, S):
        for y in (0, S): em(x, y, -1)
    t = gaussian_filter(np.asarray(im, np.float32) / 255, 1.2)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); u = (x * mmx / cell) % 1 * S; v = (y * mmy / cell) % 1 * S
    return map_coordinates(t, [v, u], order=1, mode='wrap')


def slope(H, strength):
    gy, gx = np.gradient(H); n = np.dstack([-gx * strength, gy * strength, np.ones_like(H)]); n /= np.linalg.norm(n, axis=2, keepdims=True); return n * 127.5 + 127.5


def lay(img, mask, col): img[:] = img * (1 - mask[..., None]) + col * mask[..., None]


def band(x, a, b, s=1.5): return np.clip((x - a) / s + .5, 0, 1) * np.clip((b - x) / s + .5, 0, 1)


def save(name, rgb, H, strength, q=86, half=True):
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.jpg', quality=q)
    n = Image.fromarray(np.clip(slope(H, strength), 0, 255).astype(np.uint8)); (n.resize((n.width // 2, n.height // 2), Image.LANCZOS) if half else n).save(f'{OUT}/{name}-n.jpg', quality=88)


def jacket():
    A = np.zeros((N, N, 3), np.float32); A[:] = INK; H = np.zeros((N, N), np.float32)
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    # body: 0..0.55 down, collar foot at the top, hem at the bottom; about 1.02 m round, 0.70 m tall
    h = int(.55 * N); w = N; mx, my = 1020 / w, 700 / h
    L = lattice(h, w, mx, my); B = A[:h]; lay(B, L * .8, WARM)
    f = .9 * noise(h, w, 26, 60, 1) + .55 * noise(h, w, 60, 12, 2) + .35 * noise(h, w, 10, 26, 3)
    v = y[:h] / h; u = x[:h] / w
    f *= .5 + .7 * np.clip((v - .15) * 2, 0, 1); H[:h] = f
    # stripe from the collar over each shoulder to the sleeve
    for c in (.19, .81):
        m = band(np.abs(u - c) * w, -99, 15 + 0 * u, 2) * (v < .34)
        lay(B, band(np.abs(u - c) * w, -99, 17.5, 2) * (v < .34), INK * .6); lay(B, m, TAN)
    # ribbed hem, and a pocket welt each side
    rib = v > .925; r = .5 + .5 * np.sin(u * w * 2 * np.pi / 7); B[rib] = (RIB * (.7 + .6 * r[..., None]))[rib]; H[:h][rib] = (r * 1.2)[rib]
    B *= (1 - .55 * np.exp(-((v - .925) * h / 3) ** 2))[..., None]
    for s in (0, 1):
        px = (.085 if s == 0 else .915) * w; t = np.clip((v - .66) / .20, 0, 1); cx = px + (1 if s == 0 else -1) * (t * 34 - 6)
        lay(B, band(np.abs(x[:h] - cx), -99, 3.2) * (v > .66) * (v < .86), GOLD * .85); lay(B, band(np.abs(x[:h] - cx), -99, 1.1) * (v > .66) * (v < .86), INK * .3)
    # sleeve: along the arm left to right (0.64 m), round it top to bottom, outside of the arm in the middle
    y0, w2 = int(.56 * N), int(.62 * N); h2 = N - y0; S = A[y0:, :w2]; u = x[y0:, :w2] / w2; v = (y[y0:, :w2] - y0) / h2
    L = lattice(w2, h2, 440 / h2, 640 / w2).T; lay(S, L * .8, WARM)
    H[y0:, :w2] = .7 * noise(h2, w2, 9, 40, 5) + .4 * noise(h2, w2, 24, 18, 6)
    wob = 3 * np.sin(u * 40) + 2 * np.sin(u * 93 + 1); d = np.abs((v - .5) * h2 + wob)
    on = (u < .55) | ((u > .575) & (u < .88)); lay(S, band(d, -99, 22, 2) * on, INK * .6); lay(S, band(d, -99, 19, 2) * on, TAN)
    cuff = u > .905; r = .5 + .5 * np.sin(v * h2 * 2 * np.pi / 7); S[cuff] = (RIB * (.7 + .6 * r[..., None]))[cuff]; H[y0:, :w2][cuff] = (r * 1.2)[cuff]
    S *= (1 - .5 * np.exp(-((u - .905) * w2 / 3) ** 2))[..., None]
    # shading from the folds, then the plain pieces
    lit = np.clip(1 + .16 * H, .62, 1.45); lit[:, w2:][y0:] = 1; A *= (lit * weave(N, N))[..., None]
    b = lambda a: [int(round(q * N)) for q in a]
    X0, Y0, X1, Y1 = b([.625, .56, 1, .68]); A[Y0:Y1, X0:X1] = INK * 1.05 * weave(Y1 - Y0, X1 - X0)[..., None]
    X0, Y0, X1, Y1 = b([.64, .68, .82, .86]); A[Y0:Y1, X0:X1] = np.array([24, 19, 18]) * weave(Y1 - Y0, X1 - X0)[..., None]
    X0, Y0, X1, Y1 = b([.625, .87, 1, .96]); z = np.zeros((Y1 - Y0, X1 - X0, 3), np.float32); z[:] = GOLD
    yy = np.arange(Y0, Y1) / N; xx = np.arange(X0, X1); t = (yy - .90) / .03
    teeth = (np.sin((xx - .64 * N) / (.35 * N) * 2 * np.pi * 7) > -.1)[None] * ((t > .08) & (t < .55))[:, None]
    z[(t < .06) | (t > .85)] = INK * .8; z[((t > .08) & (t < .55))] = GOLD * .35; z[teeth] = GOLD * 1.12; A[Y0:Y1, X0:X1] = z
    H = gaussian_filter(H, 1); H[y0:, w2:] = 0
    save('mega-jacket', A, H, 1.5)


def cargos():
    A = np.zeros((N, N, 3), np.float32); A[:] = np.array([31, 27, 27]); y, x = np.mgrid[0:N, 0:N].astype(np.float32); w = int(.62 * N)
    u, v = x / w, y / N; H = np.zeros((N, N), np.float32)
    # soft vertical drape at the thigh, stacked folds toward the shoe
    a, b = noise(N, N, 14, 70, 11), noise(N, N, 60, 9, 12); k = np.clip((v - .45) / .5, 0, 1); H[:] = .75 * a * (1 - .6 * k) + (.25 + .9 * k) * b
    side = np.abs(u - .5) * w; leg = x < w  # gold line down the outside, broken by the pocket
    show = leg & ((v < .265) | (v > .47))
    lay(A, band(side, -99, 5.5) * show, INK * .5); lay(A, band(side, -99, 3.4) * show, GOLD * .82)
    # slanted hand pocket at the front hip
    fx = (.285 + .5 * np.clip((v - .02) / .16, 0, 1) * .22) * w; m = leg & (v > .02) & (v < .18); lay(A, band(np.abs(x - fx), -99, 2.2) * m, GOLD * .8)
    for c in (.06, .94): lay(A, band(np.abs(u - c) * w, -99, 1.2) * leg, INK * .35)
    hem = leg & (v > .965); A[hem] *= .8; lay(A, band(np.abs(v - .963) * N, -99, 1.2) * leg, INK * .35)
    b = lambda a: [int(round(q * N)) for q in a]
    def cell(r, inset, lid):
        X0, Y0, X1, Y1 = b(r); yy, xx = np.mgrid[0:Y1 - Y0, 0:X1 - X0].astype(np.float32); W_, H_ = X1 - X0, Y1 - Y0
        S = A[Y0:Y1, X0:X1]; S[:] = np.array([33, 28, 28]); d = np.minimum(np.minimum(xx, W_ - 1 - xx) * 162 / W_, np.minimum(yy, H_ - 1 - yy) * (62 if lid else 175) / H_)
        lay(S, band(d, inset, inset + 5.2, 1), GOLD * .9 if lid else INK * .5)
        if not lid: lay(S, band(np.abs(xx - W_ / 2), -99, 9) * (yy > H_ * .30) * (yy < H_ * .47), GOLD * .9); lay(S, band(np.abs(xx - W_ / 2), -99, 3), TAN * .55)
        H[Y0:Y1, X0:X1] = .5 * noise(H_, W_, 14, 14, 15)
    cell([.64, .01, .99, .13], 13, True); cell([.64, .15, .99, .45], 10, False)
    X0, Y0, X1, Y1 = b([.63, .46, 1, .54]); A[Y0:Y1, X0:X1] = np.array([19, 15, 14]); H[Y0:Y1, X0:X1] = 0
    t = (np.arange(Y0, Y1) / N - .47) / .06; A[Y0:Y1, X0:X1][np.abs(np.abs(t - .5) - .36) < .025] = np.array([66, 48, 34])
    A *= (np.clip(1 + .20 * H, .55, 1.5) * weave(N, N))[..., None]
    save('mega-cargos', A, gaussian_filter(H, 1), 1.7)


def cap():
    """Laid out as makers.js cap(): crown in the top 0.6 (front in the middle), brim lower left, plain lower right."""
    S = 1024; A = np.zeros((S, S, 3), np.float32); A[:] = np.array([44, 31, 24]); y, x = np.mgrid[0:S, 0:S].astype(np.float32); u, v = x / S, y / S
    lay(A, lattice(S, S, 600 / S, 260 / S, 30) * .75, np.array([112, 76, 46], np.float32))
    crown = v < .6
    for k in range(6):  # panel seams; the two beside the front panel carry the piping
        d = np.abs((u - .5 - (k + .5) / 6 + .5) % 1 - .5) * S; wide = 3.4 if k in (0, 5) else 1
        lay(A, band(d, -99, wide + 1.6) * crown, INK * .5); lay(A, band(d, -99, wide) * crown, TAN if k in (0, 5) else INK * 1.2)
    lay(A, band(np.abs(v - .012) * S, -99, 3) * 1., INK * .6)
    b = (u < .6) & (v > .6); lay(A, b * band(v * S, .945 * S, 9e9, 2), TAN)
    for q in (.70, .76, .82, .88): lay(A, b * band(np.abs(v - q) * S, -99, 1), INK * .6)
    A[(u > .62) & (v > .6)] = np.array([26, 20, 18]); A[(u > .85) & (v > .85)] = TAN
    P = os.path.join(OUT, '../../../wardrobe/prints'); os.makedirs(P, exist_ok=True)
    Image.fromarray(np.clip(A * weave(S, S)[..., None], 0, 255).astype(np.uint8)).save(P + '/mega-cap.jpg', quality=84)


if __name__ == '__main__':
    jacket(); cargos(); cap()
