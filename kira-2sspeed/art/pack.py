"""The game's own mesh file: a gzip stream of `u32 header length, JSON header, byte planes`. src/art/unpack.ts reads it.
Values are delta coded and split into low and high bytes, which gzip squeezes to about a third."""
import ctypes as C
import gzip
import json
import struct

import numpy as np
from meshoptimizer._loader import lib

for name, args in (('meshopt_optimizeVertexCache', [C.c_void_p, C.c_void_p, C.c_size_t, C.c_size_t]),
                   ('meshopt_optimizeVertexFetchRemap', [C.c_void_p, C.c_void_p, C.c_size_t, C.c_size_t])):
    fn = getattr(lib, name)
    fn.argtypes, fn.restype = args, C.c_size_t


def order(f, nv):
    """Triangles in an order the GPU cache likes, vertices in the order they are used."""
    f = np.ascontiguousarray(f, np.uint32)
    a = np.empty(f.size, np.uint32)
    lib.meshopt_optimizeVertexCache(a.ctypes.data, f.ctypes.data, f.size, nv)
    r = np.empty(nv, np.uint32)
    used = lib.meshopt_optimizeVertexFetchRemap(r.ctypes.data, a.ctypes.data, a.size, nv)
    keep = np.empty(used, np.int64)
    ok = r != 0xffffffff
    keep[r[ok]] = np.flatnonzero(ok)
    return r[a].reshape(-1, 3), keep


def unit_normals(v, f, n):
    """Normals of length one; where two sides of a thin sheet cancelled each other out, the triangle's own."""
    n = np.asarray(n, float).copy()
    k = np.linalg.norm(n, axis=1)
    if (k < 0.3).any():
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        own = np.zeros_like(n)
        own[f.ravel()] = np.repeat(g, 3, 0)
        n[k < 0.3] = own[k < 0.3]
        k = np.linalg.norm(n, axis=1)
    n[k < 1e-12] = (0, 1, 0)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]


def zig(d):
    return np.where(d >= 0, d * 2, -d * 2 - 1)


def planes(a, bits):
    """Column by column: differences, zigzag, bytes split."""
    a = np.asarray(a, np.int64).reshape(len(a), -1)
    out = b''
    for c in a.T:
        d = np.diff(c, prepend=0)
        m = 1 << bits
        d = (d + m // 2) % m - m // 2
        z = zig(d) % m
        out += (z & 255).astype(np.uint8).tobytes()
        if bits == 16:
            out += (z >> 8).astype(np.uint8).tobytes()
    return out


def pack(meshes, tables=None, **extra):
    """meshes: {name: dict(v, f, n=, data=(u8 columns), uv=, uv2=)}; tables: {name: u8 array}."""
    head, blob = {'meshes': [], **extra}, b''
    for name, m in meshes.items():
        f, keep = order(m['f'], len(m['v']))
        v = np.asarray(m['v'], float)[keep]
        lo, size = v.min(0), np.ptp(v, axis=0).max() or 1.0
        h = {'name': name, 'nv': len(v), 'nt': len(f), 'lo': [round(float(q), 5) for q in lo], 'size': round(float(size), 5), 'has': []}
        blob += planes(np.round((v - lo) / size * 65535), 16)
        if m.get('n') is not None:
            h['has'].append('n')
            blob += planes(np.round(unit_normals(v, f, np.asarray(m['n'])[keep]) * 127), 8)
        if m.get('data') is not None:
            d = np.asarray(m['data'])[keep].reshape(len(v), -1)
            h['has'].append('data')
            h['cols'] = d.shape[1]
            blob += planes(d, 8)
        for k in ('uv', 'uv2'):
            if m.get(k) is not None:
                u = np.asarray(m[k], float)[keep]
                a, s = u.min(0), np.maximum(np.ptp(u, axis=0), 1e-6)
                h['has'].append(k)
                h[k] = [round(float(q), 6) for q in (*a, *s)]
                blob += planes(np.round((u - a) / s * 65535), 16)
        # Index: distance to the next new vertex, small for a well ordered mesh.
        g, codes = 0, np.empty(f.size, np.int64)
        for i, q in enumerate(f.ravel().tolist()):
            codes[i] = g - q
            if q == g:
                g += 1
        wide = codes.max() > 65535
        h['wide'] = bool(wide)
        for s in range(0, 24 if wide else 16, 8):
            blob += ((codes >> s) & 255).astype(np.uint8).tobytes()
        head['meshes'].append(h)
    if tables:
        head['tables'] = {k: int(np.size(t)) for k, t in tables.items()}
        blob += b''.join(np.asarray(t, np.uint8).tobytes() for t in tables.values())
    j = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode()
    return gzip.compress(struct.pack('<I', len(j)) + j + blob, 9, mtime=0)


def to_game(p):
    """Our axes (x right, y forward, z up) to three.js (y up, z forward)."""
    p = np.asarray(p, float)
    return np.c_[-p[:, 0], p[:, 2], p[:, 1]]
