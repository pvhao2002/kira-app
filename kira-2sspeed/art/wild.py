"""What nobody put there: rocks, and the walls of an old quarry. Metres, z up."""
import numpy as np
from scipy.spatial import ConvexHull

from shape import Piece, crisp

ROCK = [0x8d8678, 0x837c6f, 0x948a78, 0x877b6b]
WET = 0x5d584d
GRASS = [0x4d6829, 0x57722f, 0x466024]
# A quarry left alone for decades: darker, and what grows in it.
OLD = [0x6f675b, 0x665e53, 0x786e5f, 0x5f574c]
IVY = [0x36491f, 0x3f5324, 0x2f411c]


def faceted(v, f, face, colours, angle=1):
    """`face` says which of the colours a face has; edges sharper than `angle` degrees stay edges."""
    return [crisp(Piece(v, f[face == i], None, c), angle) for i, c in enumerate(colours) if (face == i).any()]


def rock(seed):
    """A block about two metres long, sunk into the ground a little."""
    rng = np.random.default_rng(seed)
    p = rng.normal(size=(22, 3))
    p *= rng.uniform(0.84, 1.0, (22, 1)) / np.linalg.norm(p, axis=1, keepdims=True) * np.array([1.0, 0.76, 0.66])
    p[:, 2] = np.maximum(p[:, 2], -0.30) + 0.16
    hull = ConvexHull(p)
    f = hull.simplices.copy()
    a, b, c = (p[f[:, i]] for i in range(3))
    f[(np.cross(b - a, c - a) * hull.equations[:, :3]).sum(1) < 0] = f[(np.cross(b - a, c - a) * hull.equations[:, :3]).sum(1) < 0][:, ::-1]
    return faceted(p, f, rng.integers(0, len(ROCK), len(f)), ROCK)


# Metres away from the water, share of the height, metres on top of that: under water, two steps of rock, grass on top, down to the land behind.
WALL = np.array([(-1.6, 0, -1.9), (-0.6, 0, -0.75), (0.2, 0.13, -0.3), (0.5, 0.27, -0.2), (0.9, 0.47, 0), (2.5, 0.51, 0), (2.7, 0.66, 0), (3.1, 0.83, 0), (3.6, 1.0, 0), (9.0, 1.03, 0), (17.0, 0, -0.7)])
STONE = 8      # rows of it, from below


def cliffs(path, away, high, seed, green=0.0):
    """Rock along a path on the ground; away: unit vectors that point from the water; high: how high it stands at every point;
    green: share of the rock that is overgrown."""
    rng = np.random.default_rng(seed)
    n, m = len(path), len(WALL)
    rough = np.array([0.3, 0.3, 0.5, 0.45, 0.4, 0.5, 0.4, 0.4, 0.4, 0.8, 1.0])
    size = np.clip(np.asarray(high) / 4, 0.25, 1)[:, None]
    o = WALL[:, 0] * np.where(WALL[:, 0] > 5, 1, size) + (rng.normal(0, 1, (n, m)) * rough + rng.normal(0, 0.55, (n, 1)) * (np.arange(m) <= STONE)) * size
    z = np.asarray(high)[:, None] * WALL[:, 1] + WALL[:, 2] + rng.normal(0, 1, (n, m)) * np.array([0, 0.12, 0.2, 0.25, 0.25, 0.15, 0.25, 0.25, 0.3, 0.4, 0]) * size
    v = np.dstack([path[:, None, :] + away[:, None, :] * o[..., None], z[..., None]]).reshape(-1, 3)
    i, j = [k.ravel() for k in np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')]
    a, b, c, d = i * m + j, i * m + j + 1, (i + 1) * m + j, (i + 1) * m + j + 1
    f = np.concatenate([np.c_[a, b, c], np.c_[b, d, c]])
    row = np.r_[j, j]
    p, q, r = (v[f[:, k]] for k in range(3))
    # It looks towards the water and up.
    out = np.c_[-away[np.r_[i, i]], np.full(len(f), 1.2)]
    turn = (np.cross(q - p, r - p) * out).sum(1) < 0
    f[turn] = f[turn][:, ::-1]
    # Layers of stone, now and then another block in them.
    stone = (row + (rng.random(len(f)) < 0.35) * rng.integers(1, 4, len(f)) + np.r_[i, i] // 7) % len(ROCK)
    face = np.where(row < 1, len(ROCK), np.where(row < STONE, stone, len(ROCK) + 1 + rng.integers(0, len(GRASS), len(f))))
    if not green:
        return faceted(v, f, face, [*ROCK, WET, *GRASS], 28)
    # Leaves hang down from above in patches as wide as a few stones.
    patch = np.interp(np.r_[i, i], np.arange(0, n + 5, 5), rng.random(len(np.arange(0, n + 5, 5))))
    face = np.where((row >= 2) & (row < STONE) & (patch + 0.25 * rng.random(len(f)) < green * (0.55 + row / STONE)), len(ROCK) + 1 + rng.integers(0, len(IVY), len(f)), face)
    return faceted(v, f, face, [*OLD, WET, *IVY], 28)


WILD = {f'da {i}': (lambda i=i: rock(700 + i)) for i in (1, 2, 3)}
