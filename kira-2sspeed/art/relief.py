"""The game's boxes for a house front: uv coordinates point into the picture that atlas.py took of it."""
import numpy as np


def skyline(f, step=0.15, trim=0.05):
    """Upper edge of a front as columns (x0, x1, height left, height right), neighbours in one line joined."""
    n = int(np.ceil(f.w / step))
    x = np.linspace(0, f.w, n + 1)
    a, b = x[:-1] + 1e-4, x[1:] - 1e-4
    top = np.zeros((2, n))
    for mat, quads in f.q.items():
        for corners, *_ in quads:
            for p, q in zip(corners, corners[1:] + corners[:1]):
                (x0, z0), (x1, z1) = sorted(((p[0], p[2]), (q[0], q[2])))
                if x1 - x0 < 1e-6:
                    continue
                for side, at in ((0, a), (1, b)):
                    on = (at >= x0) & (at <= x1)
                    top[side, on] = np.maximum(top[side, on], z0 + (z1 - z0) * (at[on] - x0) / (x1 - x0))
    top = np.maximum(top - trim, 0.05)
    out = []
    for i in range(n):
        if out:
            x0, x1, z0, z1 = out[-1]
            end = z0 + (top[1, i] - z0) * (x1 - x0) / (x[i + 1] - x0)
            if abs(end - z1) < 0.03 and abs(top[0, i] - z1) < 0.03:
                out[-1] = (x0, x[i + 1], z0, top[1, i])
                continue
        out.append((x[i], x[i + 1], top[0, i], top[1, i]))
    return out


def low(f, at, size, ppm):
    """The game's mesh: a flat wall, boxes for whatever sticks out, the flanks and the roof. UV of flanks and roof is set to
    negative values: -1 for a flank (metres follow in the other axis), the composer maps them."""
    px, py, pw, ph = at
    V, N, U, T, K = [], [], [], [], []

    def uv(x, z, ix=0.0, iz=0.0):
        x, z = min(max(x, 0.02), f.w - 0.02) + ix, min(max(z, 0.02), f.h - 0.02) + iz
        return (px + (f.w - x) * ppm) / size, 1 - (py + ph - z * ppm) / size

    def quad(a, b, c, d, uvs, kind=0):
        n = np.cross(np.subtract(b, a), np.subtract(d, a))
        n = n / (np.linalg.norm(n) + 1e-12)
        k = len(V)
        V.extend((a, b, c, d)); N.extend((n,) * 4); U.extend(uvs); K.extend((kind,) * 4)
        T.extend(((k, k + 1, k + 2), (k, k + 2, k + 3)))

    def flat(a, b, c, d, dz=0.0):
        quad(a, b, c, d, [uv(p[0], p[2] + dz) for p in (a, b, c, d)])

    e = 1.5 / ppm

    def block(x0, x1, y0, y1, z0, z1):
        flat((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1))
        lo, hi = uv(x0 + e, z0), uv(x0 + e, z1)
        quad((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), [lo, lo, hi, hi])
        lo, hi = uv(x1 - e, z0), uv(x1 - e, z1)
        quad((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), [lo, lo, hi, hi])
        a, b = uv(x0, z1 - e), uv(x1, z1 - e)
        quad((x1, y1, z1), (x0, y1, z1), (x0, y0, z1), (x1, y0, z1), [b, a, a, b])
        a, b = uv(x0, z0 + e), uv(x1, z0 + e)
        quad((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0), [a, b, b, a])

    deep, top, roof = 12.0, f.h, True
    front = 0.0
    for q in f.low:
        if q[0] == 'roof':
            _, x0, x1, out, back, z0, z1 = q
            flat((x1, out, z0), (x0, out, z0), (x0, back, z1), (x1, back, z1))
            top, roof = z0, False
            quad((x0, back, z1), (x0, out, z0), (x0, 2 * back - out, z0), (x0, back, z1), [(-1, 0)] * 4, 1)
            quad((x1, out, z0), (x1, back, z1), (x1, back, z1), (x1, 2 * back - out, z0), [(-1, 0)] * 4, 1)
            quad((x0, back, z1), (x0, 2 * back - out, z0), (x1, 2 * back - out, z0), (x1, back, z1), [uv(x0 + e, z1 - 0.3)] * 4)
            deep = out - 2 * back
        elif q[0] == 'villa':
            _, w, y, z0, z1 = q
            top, roof, front, deep = z0, False, y, 11.0
            flat((w - 0.2, y + 0.7, z0), (0.2, y + 0.7, z0), (0.2 + w * 0.158, y - 3.3, z1), (w * 0.842 - 0.2, y - 3.3, z1))
            quad((0.2, y + 0.7, z0), (0.2, y - 7.3, z0), (0.2 + w * 0.158, y - 3.3, z1), (0.2 + w * 0.158, y - 3.3, z1), [uv(w / 2, z1 - 0.5)] * 4)
            quad((w - 0.2, y - 7.3, z0), (w - 0.2, y + 0.7, z0), (w * 0.842 - 0.2, y - 3.3, z1), (w * 0.842 - 0.2, y - 3.3, z1), [uv(w / 2, z1 - 0.5)] * 4)
            flat((w, 0.0, 0), (0, 0.0, 0), (0, 0.0, 2.4), (w, 0.0, 2.4))
        elif q[0] == 'slope':
            _, x0, x1, y0, y1, z0, z1 = q
            flat((x1, y0, z0), (x0, y0, z0), (x0, y1, z1), (x1, y1, z1))
            flat((x1, y1, z1), (x0, y1, z1), (x0, y1, f.h), (x1, y1, f.h))
            top = z0
        elif q[0] == 'gable':
            _, x0, x1, y, z0, z1 = q
            m = (x0 + x1) / 2
            flat((x1, y, z0), (x0, y, z0), (m - (x1 - x0) * 0.25, y, z1), (m + (x1 - x0) * 0.25, y, z1))
        elif q[0] == 'hip':
            _, x0, x1, y0, y1, z0, z1, k = q
            flat((x1, y0, z0), (x0, y0, z0), (x0 + k, y1, z1), (x1 - k, y1, z1))
            if k:      # the hipped ends
                a, b = uv(x0 + k + e, z0 + 0.2), uv(x0 + k + e, z1 - 0.2)
                quad((x0, y0, z0), (x0, 2 * y1 - y0, z0), (x0 + k, y1, z1), (x0 + k, y1, z1), [a, a, b, b])
                quad((x1, 2 * y1 - y0, z0), (x1, y0, z0), (x1 - k, y1, z1), (x1 - k, y1, z1), [a, a, b, b])
        elif q[0] in ('spire', 'dome'):
            _, m, r, y, z0, z1, bulge, sides = q
            rings = [(r, z0), (0.02, z1)] if not bulge else [(r * np.sqrt(1 - t * t) ** bulge, z0 + (z1 - z0) * t) for t in (0, 0.35, 0.65, 0.88, 1)]
            k = sides if not bulge else 10
            t = np.linspace(0, 2 * np.pi, k + 1) + np.pi / sides
            for (r0, p0), (r1, p1) in zip(rings, rings[1:]):
                for u, v in zip(t, t[1:]):
                    flat(*[(m + rr * np.cos(w), y + rr * np.sin(w), p) for rr, w, p in ((r0, u, p0), (r0, v, p0), (r1, v, p1), (r1, u, p1))])
        elif q[0] == 'awning':
            _, x0, x1, out, z, drop = q
            flat((x1, out, z - drop), (x0, out, z - drop), (x0, 0, z), (x1, 0, z))
            flat((x1, out, z - drop - 0.18), (x0, out, z - drop - 0.18), (x0, out, z - drop), (x1, out, z - drop))
            for x in (x0, x1):
                p = [(x, out, z - drop), (x, 0, z - drop), (x, 0, z), (x, out, z - drop)]
                flat(*(p if x == x0 else p[::-1]))
        else:
            block(*q)
    back = front - deep
    if f.skyline:
        # A building with towers: the wall ends where the building does, and nothing closes it above.
        cols = skyline(f)
        for x0, x1, z0, z1 in cols:
            flat((x1, front, 0), (x0, front, 0), (x0, front, z0), (x1, front, z1))
        for x, z, s in ((0, cols[0][2], 1), (f.w, cols[-1][3], -1)):
            p = [(x, front, 0), (x, back, 0), (x, back, z), (x, front, z)]
            # The flank goes on like the wall a little way in from the corner.
            foot, head = (uv(0.9 if x == 0 else f.w - 0.9, k) for k in (0, z - 0.1))
            quad(*p[::s], [foot, foot, head, head][::s])
        return dict(v=np.array(V, float), n=np.array(N), uv=np.array(U, float), f=np.array(T), kind=np.array(K), w=f.w, h=f.h, back=-back, front=front)
    flat((f.w, front, 0), (0, front, 0), (0, front, top), (f.w, front, top))
    # Flanks: uv holds metres, to be mapped onto the flank picture.
    quad((0, front, 0), (0, back, 0), (0, back, top), (0, front, top), [(0, 0), (deep, 0), (deep, top), (0, top)], 1)
    quad((f.w, back, 0), (f.w, front, 0), (f.w, front, top), (f.w, back, top), [(deep, 0), (0, 0), (0, top), (deep, top)], 1)
    if roof:
        z = top - 0.9
        quad((f.w, front, z), (0, front, z), (0, back, z), (f.w, back, z), [(0, 0), (1, 0), (1, 1), (0, 1)], 2)
        quad((0, back, 0), (f.w, back, 0), (f.w, back, top), (0, back, top), [(0, 0), (f.w, 0), (f.w, top), (0, top)], 1)
    return dict(v=np.array(V, float), n=np.array(N), uv=np.array(U, float), f=np.array(T), kind=np.array(K), w=f.w, h=f.h, back=-back, front=front)
