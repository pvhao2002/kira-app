"""Close-up heads for the lobby. Local measurements are millimetres from the midpoint of the eyes."""
import numpy as np
from trimesh.creation import icosphere

from people import take, thin, tris
from shape import Piece, tube


def portrait(h, male, head):
    eyes = [h.v[h.groups[f'helper-{s}-eye']].reshape(-1, 3).mean(0) for s in 'lr']
    origin = np.mean(eyes, axis=0)
    body = tris(h.groups['body'])
    centers = h.v[body].mean(1)
    neck = h.head('neck01')[2] - 0.020
    v, f, _ = take(h.v, body[(centers[:, 2] > neck) & (abs(centers[:, 0]) < 0.13)])
    v = (v - origin) * 1000
    # Taper the jaw below the cheekbones and lift the mouth corners.
    jaw = np.clip((-v[:, 2] - 25) / 70, 0, 1) * np.clip((v[:, 1] + 75) / 65, 0, 1)
    v[:, 0] *= 1 - jaw * (.055 if male else .105)
    x, y, z = v.T
    smile = np.exp(-((abs(x) - 22) / 12)**2 - ((z + (82 if male else 71)) / 14)**2)
    v[:, 2] += (2 if male else 4) * smile * (y > 8)
    x, y, z = v[f].mean(1).T
    # Keep the lip seam and the eyelid contours when simplifying the rest of the head.
    mouth = 82 if male else 71
    lips = (x / 24)**2 + ((z + mouth - (2 if male else 3) * (x / 22)**2) / (7 if male else 8))**2 < 1
    lips &= y > (23 if male else 19) - 0.015 * x**2
    normals = Piece(v, f).n
    parts = []
    for region, mat in [(lips, 'lip'), (~lips, 'skin')]:
        points, faces, ids = take(v, f[region])
        parts.append(Piece(points, faces, normals[ids], mat, 6))

    # A swept hairline recedes at the temples and continues down the nape.
    line = 58 - 0.009 * x**2 - 0.82 * np.maximum(0, -y) - 0.42 * np.maximum(0, -y - 65)
    scalp, faces, ids = take(v, f[(z > line) & ((abs(x) < 74) | (z > 18) | (y < -98))])
    lift = 9 + 6 * np.clip(scalp[:, 2] / 90, 0, 1) + 1.4 * np.sin((scalp[:, 0] + scalp[:, 2] * .45) * .4)
    parts.append(Piece(scalp + normals[ids] * lift[:, None], faces, None, 'hair', 6))

    sphere = icosphere(subdivisions=2)
    for eye in eyes:
        side = np.sign(eye[0])
        cx = abs(eye[0]) * 1000
        depth = 18.8 if male else 16.3
        for mat, center, radii in [
            ('sclera', (side * cx, depth - 11, -1), (15, 11, 11)),
            ('iris', (side * cx, depth - 1, -0.6), (5.8, 1.6, 5.8)),
            ('inside', (side * cx, depth + .4, -0.6), (2.8, .5, 2.8)),
            ('sclera', (side * cx - 1.6, depth + .9, 1), (.85, .45, .85)),
        ]:
            parts.append(Piece(sphere.vertices * radii + center, sphere.faces, None, mat, 6))

        def lock(path, radius, mat='hair'):
            parts.append(tube(np.array(path) * [side, 1, 1], radius, mat, 6))

        brow = [(13, 27, 14), (21, 27, 16), (33, 25, 19), (44, 20, 19), (56, 10, 13)] if male else [
            (12, 22, 15), (22, 22, 18), (32, 20, 21), (41, 17, 21), (52, 8, 14)]
        lock(brow, [1, 2.9, 2.8, 2.2, .3] if male else [1, 2.5, 2.1, 1.7, .2], 'brow')
        if male:
            lock([(52, -35, 85), (66, -18, 62), (72, -25, 30), (76, -42, -12)], [17, 14, 9, 2])
        else:
            lock([(side * 19, 14, 80), (31, 24, 68), (58, 15, 47), (74, -5, 9), (80, -24, -53),
                  (78, -18, -104), (91, -32, -159), (84, -65, -220)], [10, 17, 17, 16, 15, 14, 10, .4])
            lock([(58, -30, 66), (78, -43, 32), (84, -57, -42), (94, -62, -104),
                  (83, -86, -169), (91, -104, -252)], [14, 19, 19, 20, 16, .5])
            lock([(20, 15, -1), (26, 18, 3), (32, 19, 4), (39, 16, 3), (46, 11, 0)],
                 [.3, .8, 1, 1, .25], 'brow')
    if male:
        # Uneven, overlapping locks sweeping away from a short off-centre part.
        for i, x in enumerate(range(-60, 61, 10)):
            end = 24 + (i * 7) % 13 + abs(x) * .18
            depth = 32 - .004 * x**2
            parts.append(tube([(x * .58, -28, 106), (x * .76, 12, 91 - .006*x*x),
                               (x - 4, depth, 63), (x, depth + 3, end + 13), (x + 3 * np.sin(i), depth, end)],
                              [14, 16, 12, 7, 1.8], 'hair', 6))
    result = []
    for p in parts:
        p.v = origin + p.v / 1000
        if p.mat == 'skin':
            p = thin(p, 3600)
        result.append(p.moved(head[:3, :3], head[:3, 3]))
    return result


def jacket_details(pieces, male):
    """Follow the front of the jacket with contrasting pocket welts and a zipper pull."""
    from scipy.interpolate import LinearNDInterpolator

    coat = next(p for p in pieces if p.mat == 'jacket')
    front = coat.v[(coat.n[:, 1] > .25) & (abs(coat.v[:, 0]) < .19)]
    surface = LinearNDInterpolator(front[:, [0, 2]], front[:, 1])
    top = coat.v[:, 2].max()
    for side in (-1, 1):
        t = np.linspace(0, 1, 12)
        if male:
            x, z = side * (.046 + .107 * t), top - .188 + .009 * t
        else:
            x, z = side * (.075 + .046 * t), top - .551 + .117 * t
        y = surface(x, z)
        if np.isfinite(y).all():
            pieces.append(tube(np.c_[x, y + .003, z], .005, 'zip', 5, 6))
            pieces.append(tube(np.c_[x, y + .004, z + .006], .0016, 'alloy', 5, 5))
    z = top - .113
    y = float(surface(0, z))
    if np.isfinite(y):
        pieces.append(tube([(0, y + .006, z), (0, y + .018, z - .008), (0, y + .021, z - .045)],
                           [.007, .006, .005], 'alloy', 5, 6))
