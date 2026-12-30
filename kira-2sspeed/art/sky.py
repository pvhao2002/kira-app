"""Skies: colour by height and by distance from the sun, and a layer of clouds seen in perspective."""
import numpy as np


def noise(x, y, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((256, 256)).astype(np.float32)
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - xi, y - yi
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a, b = g[yi & 255, xi & 255], g[yi & 255, (xi + 1) & 255]
    c, d = g[(yi + 1) & 255, xi & 255], g[(yi + 1) & 255, (xi + 1) & 255]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v


def fbm(x, y, seed, octaves=6):
    s, a = 0, 0.5
    for i in range(octaves):
        s = s + a * noise(x, y, seed + i)
        x, y, a = x * 2.03 + 17.3, y * 2.03 + 9.1, a * 0.5
    return s


def srgb(rgb):
    rgb = np.clip(rgb, 0, None)
    return np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-6) ** (1 / 2.4) - 0.055)


def lin3(c):
    v = np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255]) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def dirs(w, h):
    """Rows from the zenith (top) to a little below the horizon; more rows near the horizon. Column 0 looks along +y, then turns right (+x)."""
    v = 1 - (np.arange(h) + 0.5) / h
    el = np.pi / 2 * np.sign(v - 0.06) * (np.abs(v - 0.06) / 0.94) ** 1.5
    az = 2 * np.pi * (np.arange(w) + 0.5) / w
    a, e = np.meshgrid(az, el)
    return np.stack([np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)], -1).astype(np.float32)


def shore(c, d, veil, sun, colour, towers=0, seed=1, clear=0.5):
    """The far bank of a river or lake: trees and low houses, now and then a group of towers. `clear`: how much shows through the haze."""
    rng = np.random.default_rng(seed)
    az, el = np.degrees(np.arctan2(d[..., 0], d[..., 1])) % 360, np.degrees(np.arcsin(np.clip(d[..., 2], -1, 1)))
    ground = lin3(colour)
    groups = rng.uniform(0, 360, max(1, towers // 9))
    for _ in range(towers):
        at, wide, high = rng.choice(groups) + rng.normal(0, 9), rng.uniform(0.45, 1.2), rng.uniform(1.3, 3.0) * rng.choice([1, 1, 1, 1.7])
        x = (az - at + 180) % 360 - 180
        a = np.clip((wide / 2 - np.abs(x)) / 0.10, 0, 1) * np.clip((high - el) / 0.08, 0, 1) * (el > 0)
        bright = np.dot([np.sin(np.radians(at - 90)), np.cos(np.radians(at - 90))], sun[:2])      # which flank the sun is on
        face = np.where(x < wide * rng.uniform(-0.25, 0.25), 1 + 0.35 * bright, 1 - 0.35 * bright) * (0.94 + 0.12 * (np.floor(el / 0.16) % 2))
        body = lin3(0x9aa3ad) * rng.uniform(0.5, 1.1) * face[..., None]
        c = c * (1 - a[..., None]) + (body * clear + veil * (1 - clear)) * a[..., None]
    # Trees and low houses stand in front.
    top = 0.35 + 0.55 * fbm(az * 0.35, 0 * az + 3.3, seed, 3) + 0.45 * noise(az * 2.2, 0 * az + 7.7, seed + 9)
    a = np.clip((top - el) / 0.10, 0, 1)[..., None] * (el > -1)[..., None]
    c = c * (1 - a) + (ground * clear + veil * (1 - clear)) * a
    return c


def ridges(c, d, veil, sun, rows):
    """Mountains one behind the other, the farthest first: (degrees high, degrees from one top to the next, colour, how much shows through the haze, seed)."""
    az, el = np.degrees(np.arctan2(d[..., 0], d[..., 1])) % 360, np.degrees(np.arcsin(np.clip(d[..., 2], -1, 1)))
    toward = np.cos(np.radians(az) - np.arctan2(sun[0], sun[1]))
    for high, wide, colour, clear, seed in rows:
        # Once round, it has to close: two copies, faded into each other.
        def line(a):
            n = 1 - np.abs(2 * fbm(a / wide, 0 * a + 5.5, seed, 5) / 0.97 - 1)
            return high * (0.25 + 0.75 * n ** 1.6 * (0.5 + noise(a / wide / 3, 0 * a + 1.5, seed + 7)))
        f = np.clip((az - 330) / 30, 0, 1)
        top = line(az) * (1 - f) + line(az - 360) * f
        a = np.clip((top - el) / 0.10, 0, 1)[..., None] * (el > -1.5)[..., None]
        # Haze lies thicker in the valleys; ribs catch the light.
        deep = np.clip(1 - el / np.maximum(top, 0.1), 0, 1)
        rib = 0.80 + 0.40 * fbm(az / wide * 6, el / high * 2.2 + 3, seed + 3, 3) - 0.12 * toward
        k = (clear * (1 - 0.65 * deep))[..., None]
        c = c * (1 - a) + (lin3(colour) * rib[..., None] * k + veil * (1 - k)) * a
    return c


def paint(d, sun, zenith, horizon, glow, cover=0.45, cloud=0xffffff, shade=0x8a93a0, seed=1, stars=False, haze=1.0, scale=1.0, bank=None, ranges=None):
    """Linear colours for directions d. `cover`: 0 clear .. 1 overcast. `bank`: see `shore`, `ranges`: see `ridges`."""
    z, h, g = lin3(zenith), lin3(horizon), lin3(glow)
    up = np.clip(d[..., 2], 0, 1)
    t = 1 - (1 - up) ** 3.2
    c = h * (1 - t[..., None]) + z * t[..., None]
    mu = np.clip(d @ np.asarray(sun, np.float32), -1, 1)
    near = np.exp(-(1 - mu) * 5.5) * 0.75 + np.exp(-(1 - mu) * 60) * 0.9
    c = c + g * near[..., None] * (0.35 + 0.65 * (1 - up)[..., None])
    if cover > 0:
        k = 1 / (up + 0.10)
        px, py = d[..., 0] * k * 1.6 * scale + 40, d[..., 1] * k * 1.6 * scale + 60
        wx, wy = fbm(px * 0.7, py * 0.7, seed + 50, 3), fbm(px * 0.7 + 5, py * 0.7 + 8, seed + 60, 3)
        def dens(ox, oy):
            return fbm(px + ox + 1.1 * wx, py * 1.25 + oy + 1.1 * wy, seed)
        n = dens(0, 0)
        lo = 0.66 - 0.40 * cover
        a = np.clip((n - lo) / 0.17, 0, 1)
        a = a * a * (3 - 2 * a) * np.clip(up / 0.05, 0, 1)
        # Lit from the sun's side: less cloud towards the sun means more light.
        s = np.asarray(sun[:2]) / (np.linalg.norm(sun[:2]) + 1e-6)
        light = np.clip(0.62 + 2.6 * (n - dens(0.28 * s[0], 0.28 * s[1])), 0, 1.35)
        body = lin3(shade) * (1 - np.clip(light, 0, 1)[..., None]) + lin3(cloud) * np.clip(light, 0, 1.35)[..., None]
        body = body + g * (np.exp(-(1 - mu) * 9) * 0.8)[..., None]
        fade = np.exp(-0.10 * haze * k)[..., None]
        c = c * (1 - a[..., None] * fade) + body * a[..., None] * fade
    if stars:
        rng = np.random.default_rng(3)
        s = (rng.random(d.shape[:2]) > 0.9994) * rng.random(d.shape[:2]) * np.clip(up * 2, 0, 1)
        c = c + s[..., None] * 0.7
    if ranges:
        c = ridges(c, d, h, np.asarray(sun), ranges)
    if bank:
        c = shore(c, d, h, np.asarray(sun), **bank)
    # Below the horizon: the haze goes on.
    b = np.clip(-d[..., 2] * 12, 0, 1)[..., None]
    return c * (1 - b) + h * b


def image(params, w=2048, h=512):
    return paint(dirs(w, h), **params)
