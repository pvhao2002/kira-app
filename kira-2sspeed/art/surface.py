"""What roads and pavements are made of: repeating pictures of asphalt, three kinds of paving, grass, and how all of it wears.
Usage: python surface.py [asphalt land wear paving-da paving-terrazzo paving-gach]"""
import sys

import cv2
import numpy as np
from PIL import Image

from tools import OUT

STREETS = OUT / 'streets'
PAVING = 2.4      # metres a picture of paving covers; asphalt 4.8, grass 4.0: the shader `ground` has the same numbers


def spectrum(size):
    f = np.fft.fftfreq(size) * size
    return np.hypot(*np.meshgrid(f, f)) + 1e-6


def field(rng, size, low, high, power=1.0):
    """Even noise that repeats, with waves of `low` to `high` to a side; mean 0, spread 1."""
    r = spectrum(size)
    a = np.fft.fft2(rng.normal(0, 1, (size, size))) * np.exp(-(r / high) ** 2) * (1 - np.exp(-(r / low) ** 2)) / r ** power
    a = np.real(np.fft.ifft2(a))
    return (a - a.mean()) / a.std()


def soft(a, s):
    """Blur that runs on over the edges."""
    return cv2.GaussianBlur(np.pad(a, [(24, 24), (24, 24)] + [(0, 0)] * (a.ndim - 2), 'wrap').astype(np.float32), (0, 0), s)[24:-24, 24:-24]


def cells(rng, size, count, jitter=0.48):
    """Stones packed side by side: for every pixel its distance to the nearest and to the edge of that stone, and the stone's number."""
    n = int(round(count ** 0.5))
    g = (np.stack(np.meshgrid(np.arange(n), np.arange(n)), -1) + 0.5 + rng.uniform(-jitter, jitter, (n, n, 2))) * size / n
    y, x = np.mgrid[0:size, 0:size] + 0.5
    ci, cj = (x * n / size).astype(int), (y * n / size).astype(int)
    d1, d2, who = np.full((size, size), 1e9), np.full((size, size), 1e9), np.zeros((size, size), int)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            i, j = (ci + a) % n, (cj + b) % n
            p = g[j, i]
            dx, dy = np.abs(x - p[..., 0]), np.abs(y - p[..., 1])
            d = np.hypot(np.minimum(dx, size - dx), np.minimum(dy, size - dy))
            near = d < d1
            d2 = np.where(near, d1, np.minimum(d2, d))
            who = np.where(near, j * n + i, who)
            d1 = np.where(near, d, d1)
    return d1, d2 - d1, who


def srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, None) ** (1 / 2.4) - 0.055)


def asphalt(size=1024):
    """Worn asphalt: blue-grey stones of 6 to 15 mm in bitumen, pits, hairline cracks. Its mean is 0.118."""
    rng = np.random.default_rng(9)
    blot, fine = field(rng, size, 3, 24, 0.8), field(rng, size, 40, 420, 0.5)
    out = np.full((size, size, 3), (0.066, 0.066, 0.068))
    for count, share, bright in ((150_000, 0.60, 0.75), (46_000, 0.42, 1.0)):      # chippings first, then the larger stones between them
        d, edge, who = cells(rng, size, count)
        n = who.max() + 1
        tone = np.clip(rng.lognormal(-1.93, 0.42, n), 0.05, 0.52) * bright
        hue = rng.normal(0, 1, (n, 1)) * np.array([[0.05, 0.005, -0.06]]) + np.array([[0.99, 1.0, 1.03]])
        shown = rng.random(n) < share
        w = np.clip(edge / 1.4, 0, 1) * shown[who]
        out = out * (1 - w[..., None]) + (tone[:, None] * hue)[who] * w[..., None]
    lum = 1 + 0.10 * blot + 0.07 * fine
    # Pits where stones have gone.
    pit = np.clip((field(rng, size, 60, 170, 0.0) - 2.35) * 1.6, 0, 1)
    lum *= 1 - 0.62 * soft(pit, 0.7)
    crack = np.abs(field(rng, size, 3, 26, 1.0) + 0.10 * fine)
    crack = np.clip(1 - crack / 0.014, 0, 1) * np.clip((blot - 0.75) * 2, 0, 1)
    lum *= 1 - 0.60 * crack
    out = soft(out * lum[..., None], 0.55)
    return out * 0.118 / out.mean()


def slabs(size, nx, ny, shift=0.0):
    """A regular bond: metres to the nearest joint, column and row of the slab, place in the slab."""
    y, x = (np.mgrid[0:size, 0:size] + 0.5) / size
    row = np.floor(y * ny).astype(int)
    u = x * nx + shift * (row % 2)
    col = np.floor(u).astype(int) % nx
    gap = np.minimum(np.abs(u - np.round(u)) * PAVING / nx, np.abs(y * ny - np.round(y * ny)) * PAVING / ny)
    return gap, col, row, (u % 1, y * ny % 1)


def da(size=512):
    """Flamed granite, 60 x 30 cm, light grey, as on the boulevards."""
    rng = np.random.default_rng(21)
    gap, col, row, _ = slabs(size, 4, 8, 0.5)
    grain = field(rng, size, 60, 260, 0.0)
    dark = np.clip(field(rng, size, 80, 240, 0.0) - 1.2, 0, 1)
    c = np.full((size, size, 3), (0.345, 0.335, 0.318)) * ((1 + 0.10 * grain + 0.05 * field(rng, size, 4, 40, 0.8)) * (1 - 0.38 * dark) * rng.normal(1, 0.045, (8, 4))[row, col])[..., None]
    joint = np.clip(1 - gap / (0.005 + 0.003 * np.clip(field(rng, size, 20, 90, 0.4), 0, 2)), 0, 1)[..., None]
    c *= (1 - np.clip(1 - gap / 0.022, 0, 1) * 0.16)[..., None]
    return soft(c * (1 - joint) + np.array([0.085, 0.078, 0.066]) * joint, 0.45)


def terrazzo(size=512):
    """Terrazzo tiles of 40 cm with a pattern of raised squares: grey cement, white and black chips. The browser makes single tiles red."""
    rng = np.random.default_rng(22)
    n = 6
    gap, col, row, (fx, fy) = slabs(size, n, n)
    c = np.full((size, size, 3), (0.255, 0.250, 0.238)) * (1 + 0.05 * field(rng, size, 40, 260, 0.2) + 0.06 * field(rng, size, 4, 30, 0.8))[..., None]
    d, edge, who = cells(rng, size, 9000)
    m = who.max() + 1
    big = (rng.random(m) < 0.40) * rng.uniform(0.5, 1.0, m)
    w = (np.clip(edge / 1.6, 0, 1) * np.clip(big[who] * 2.2 - d / 3.2, 0, 1) * 0.65)[..., None]
    c = c * (1 - w) + np.array([(0.50, 0.49, 0.46), (0.42, 0.40, 0.36), (0.10, 0.10, 0.10), (0.36, 0.31, 0.26)])[rng.integers(4, size=m)][who] * w
    k = 4      # raised squares a side
    groove = np.minimum(np.abs(fx * k - np.round(fx * k)), np.abs(fy * k - np.round(fy * k))) / k * PAVING / n
    c *= ((1 - 0.40 * np.clip(1 - groove / 0.0065, 0, 1)) * rng.normal(1, 0.05, (n, n))[row, col] * (1 - 0.12 * np.clip(1 - gap / 0.03, 0, 1)))[..., None]
    joint = np.clip(1 - gap / 0.005, 0, 1)[..., None]
    return soft(c * (1 - joint) + np.array([0.070, 0.062, 0.050]) * joint, 0.4)


def gach(size=512):
    """Concrete bricks of 20 x 10 cm in herringbone, red and grey, worn, moss in the joints."""
    rng = np.random.default_rng(23)
    unit = 0.10
    n = int(round(PAVING / unit))      # squares of 10 cm a side
    y, x = (np.mgrid[0:size, 0:size] + 0.5) / size * n
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    q = (i - j) % 4      # the four squares of the pattern along a diagonal: two of a lying brick, two of a standing one
    flat = q < 2
    a, b = np.where(flat, i - (q == 1), i), np.where(flat, j, j - (q == 2))      # the first square of the brick a pixel lies in
    u, v = x - a, y - b
    gap = np.minimum(np.minimum(u, np.where(flat, 2.0, 1.0) - u), np.minimum(v, np.where(flat, 1.0, 2.0) - v)) * unit
    who = (a % n) * n + b % n
    base = np.where(rng.random(n * n)[:, None] < 0.62, (0.265, 0.128, 0.088), (0.235, 0.222, 0.200)) * rng.normal(1, 0.11, (n * n, 1))
    c = base[who] * ((1 + 0.13 * field(rng, size, 50, 256, 0.1) + 0.10 * field(rng, size, 3, 24, 0.8)) * (0.80 + 0.20 * np.clip(gap / 0.012, 0, 1)))[..., None]
    joint = np.clip(1 - gap / 0.0045, 0, 1)[..., None]
    moss = np.clip(field(rng, size, 2, 9, 0.8) * 0.5 + 0.2, 0, 1)[..., None]
    return soft(c * (1 - joint) + (np.array([0.066, 0.060, 0.050]) * (1 - moss) + np.array([0.050, 0.066, 0.028]) * moss) * joint, 0.45)


def land(size=512):
    """Grass from above, green and dry. The browser lets the earth show between it."""
    rng = np.random.default_rng(24)
    tuft, blade = field(rng, size, 5, 34, 0.8), field(rng, size, 50, 190, 0.1)
    c = np.full((size, size, 3), (0.080, 0.112, 0.030)) * (1 + 0.30 * blade + 0.20 * tuft)[..., None]
    dry = np.clip(0.30 + 0.35 * field(rng, size, 3, 20, 0.7) + 0.30 * field(rng, size, 60, 190, 0.0), 0, 1)[..., None] * 0.55
    return np.clip(c * (1 - dry) + np.array([0.200, 0.170, 0.075]) * (1 + 0.2 * blade[..., None]) * dry, 0.008, 1)


def wear(size=256):
    """Smooth noise for everything that is uneven over metres: broad blotches, middling ones, streaks along the road. As numbers, not colours."""
    rng = np.random.default_rng(25)
    streak = np.fft.fft2(rng.normal(0, 1, (size, size)))
    f = np.fft.fftfreq(size) * size
    streak = np.real(np.fft.ifft2(streak * np.exp(-(np.abs(f)[None] / 26) ** 2 - (np.abs(f)[:, None] / 3) ** 2)))
    return np.stack([0.5 + 0.17 * field(rng, size, 1, 5, 0.8), 0.5 + 0.17 * field(rng, size, 6, 26, 0.7), 0.5 + 0.17 * (streak - streak.mean()) / streak.std()], -1)


# Picture, quality, whether it holds colours.
MADE = {'asphalt': (asphalt, 72, True), 'land': (land, 62, True), 'wear': (wear, 86, False), 'paving-da': (da, 78, True), 'paving-terrazzo': (terrazzo, 76, True), 'paving-gach': (gach, 78, True)}


def write(name, folder=STREETS):
    make, q, colours = MADE[name]
    c = make()
    path = folder / f'{name}.webp'
    Image.fromarray(np.round(np.clip(srgb(c) if colours else c, 0, 1) * 255).astype(np.uint8)).save(path, quality=q, method=6)
    print(name, c.shape, path.stat().st_size // 1024, 'KB, mean', c.mean((0, 1)).round(3))


if __name__ == '__main__':
    STREETS.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or MADE:
        write(name)
