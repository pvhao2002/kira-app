"""Everybody on their way home, for the rush hour -> src/art/vehicles/traffic.bin. The names and sizes are those of `STREAM` in src/sim/traffic.ts.
Made like the furniture of the streets: plain colours, one of them left to the game."""
import people
import scooters
import shape
from pack import pack
from palette import PALETTE
from props import mesh
from roadside import GLOW, RUBBER, STEEL, TINT, bar, bus, hatch, rod_, taxi, truck, tyre, van
from shape import *
from street import prop_mesh
from tools import OUT

LAMP = {0xe9eef2: GLOW | 0xfff3d8, 0xb01c1c: GLOW | 0xd8201c}


def scooter(name, male, jacket, helmet, trousers, tris=(900, 1100)):
    """One of the game's scooters with somebody in everyday clothes."""
    s = people.SEATS[name]
    old, shape.DETAIL = shape.DETAIL, 0.2
    (gx, gy, gz), (fx, fy, fz) = s['grip'], s['foot']
    hands = {sd: ((x * (gx + 0.012), gy - 0.082, gz + 0.030), (-x * 0.05, 1, -0.10), (0, -0.1, -1)) for sd, x in (('L', -1), ('R', 1))}
    feet = {sd: ((x * fx, fy, fz + 0.070), (x * 0.12, 1, 0), (0, 0, 1)) for sd, x in (('L', -1), ('R', 1))}
    who = people.person(male, s['hip'], s['lean'], s['chest'], s['head'], hands, feet, size=(1500, 900))
    who = tidy(who[0] if isinstance(who, tuple) else who)
    bike = [p for p in tidy(getattr(scooters, name)()) if len(p.f) > 6 or p.mat in ('head', 'tail')]
    shape.DETAIL = old
    wears = {'jacket': jacket, 'helmet': helmet, 'jeans': trousers, 'rib': jacket}
    lit = {'head': GLOW | 0xfff3d8, 'tail': GLOW | 0xd8201c}
    out = [p.copy(mat=lit.get(p.mat) or (TINT if p.mat == 'paint' else PALETTE[p.mat][0]), part=0) for p in coarse(bike, tris[0])]
    return out + [p.copy(mat=wears.get(p.mat, PALETTE[p.mat][0]), part=0) for p in coarse(who, tris[1])]


def anh():
    return scooter('loc', True, 0x5b6f86, 0x2a2e36, 0x2f3947)


def chi():
    """A flowered jacket against the sun would be too fine to see: a pink one."""
    return scooter('sen', False, 0xc98aa4, 0xe9e2d6, 0x33353c)


def ba_gac():
    """Three wheels and a bed: what does not fit on a scooter goes on this."""
    out = [p.moved(np.eye(3), (0, 0.62, 0)) for p in scooter('loc', True, 0x7a6a4a, 0x3f6b3a, 0x3a3a3c, (700, 900))]
    out += [bar(-0.66, 0.66, -1.55, -0.02, 0.52, 0.58, TINT)]
    for s in (1, -1):
        out += tyre((s * 0.57, -0.90, 0.26), 0.26, 0.05, s)
        out += [bar(s * 0.65 - 0.015, s * 0.65 + 0.015, -1.55, -0.02, z, z + 0.05, TINT) for z in (0.74, 0.92)]
        out += [bar(s * 0.65 - 0.018, s * 0.65 + 0.018, y - 0.02, y + 0.02, 0.55, 0.97, TINT) for y in (-1.53, -1.03, -0.53, -0.04)]
        out += [rod_((s * 0.30, -0.02, 0.50), (s * 0.12, 0.45, 0.42), 0.022, STEEL)]
    out += [bar(-0.66, 0.66, -1.57, -1.53, 0.74, 0.79, TINT), bar(-0.60, 0.60, -0.92, -0.88, 0.24, 0.29, STEEL)]
    # Cartons, a sack of ice, and blue barrels of water.
    out += [bar(-0.58, 0.02, -0.72, -0.10, 0.58, 1.10, 0xb98a55, 0.01), bar(0.06, 0.58, -0.68, -0.12, 0.58, 0.98, 0xc79a63, 0.01), bar(-0.52, -0.06, -0.62, -0.16, 1.10, 1.46, 0xad7e4a, 0.01)]
    out += [bar(-0.29, -0.27, -0.725, -0.095, 0.58, 1.105, 0xd9cba6), bar(0.31, 0.33, -0.685, -0.115, 0.58, 0.985, 0xd9cba6)]
    out += [lathe([(0.58, 0.02), (0.58, 0.15), (0.86, 0.15), (0.93, 0.05), (0.97, 0.05), (0.97, 0.0)], 0x5fa8d6, 0, 10, 'z', (x, y, 0), 40) for x in (-0.42, -0.08, 0.26) for y in (-1.02, -1.35)]
    return out + [bar(s * 0.50 - 0.05, s * 0.50 + 0.05, -1.575, -1.565, 0.60, 0.68, GLOW | 0xd8201c) for s in (1, -1)]


STREAM = {'anh': anh, 'chi': chi, 'ba_gac': ba_gac, 'hatch': hatch, 'taxi': taxi, 'van': van, 'truck': truck, 'bus': lambda: bus('BẾN THÀNH')}

if __name__ == '__main__':
    out = {}
    for name, f in STREAM.items():
        m = mesh([p.copy(mat=LAMP.get(p.mat, p.mat)) for p in f()], 64, 2.5)
        out[name] = prop_mesh(m)
        print(name, len(m['v']), len(m['f']), np.round(m['v'].min(0), 2), np.round(m['v'].max(0), 2), flush=True)
    data = pack(out)
    (OUT / 'vehicles/traffic.bin').write_bytes(data)
    print(f'{len(data) / 1024:.0f} KB')
