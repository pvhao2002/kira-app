"""Vehicles with their drivers -> src/art/vehicles/<name>.hi.bin (next to the camera) and .lo.bin (everyone else).
The woman wears what `python dancers.py nu` made last."""
import sys

import cars
import people
import scooters
import shape
from pack import pack, to_game
from palette import NAMES
from shape import *
from tools import OUT

GLASS = ('window',)


def model(pieces, near=None):
    """Attributes per vertex: material, part, ambient occlusion. `near` only casts occlusion."""
    pieces = tidy(pieces)
    v, f, n, mat, part = merge(pieces)
    if near:
        w, g, *_ = merge(tidy(near))
        ao = occlusion_with(v, n, f, w, g)
    else:
        ao = occlusion(v, n, f)
    hair = mat == 'hair'
    if hair.any():
        # Her tips are dyed, some locks further up than others.
        mat[hair & (v[:, 2] < v[hair, 2].max() - 0.18 + 0.045 * np.cos(v[:, 0] * 160))] = 'tips'
    num = np.array([NAMES.index(m) for m in mat])
    return dict(v=to_game(v), f=f, n=to_game(n), data=np.c_[num, part, np.round(ao * 255)].astype(np.uint8))


def occlusion_with(v, n, f, w, g):
    ao = occlusion(np.r_[v, w], np.r_[n, np.tile([0, 0, 1.0], (len(w), 1))], np.r_[f, g + len(v)])
    return ao[:len(v)]


def split(pieces):
    solid_ = [p for p in tidy(pieces) if p.mat not in GLASS]
    glass = [p for p in tidy(pieces) if p.mat in GLASS]
    return solid_, glass


def build(name):
    fn, two = name.replace('-', '_'), name in people.SEATS
    make = getattr(scooters if two else cars, fn)
    drive = people.rider if two else people.driver
    shape.DETAIL = 1.0
    who = {'nam': drive(name, True), 'nu': drive(name, False)}
    for level, detail in (('hi', 1.0), ('lo', 0.32)):
        shape.DETAIL = detail
        body, glass = split(make())
        meshes = {'body': model(body)}
        if glass:
            meshes['glass'] = model(glass)
        for k, ps in who.items():
            if level == 'lo':
                ps = [people.thin(p.copy(), max(24, len(p.f) * 0.30 / people.DETAIL_OF())) if len(p.f) > 60 else p for p in ps if p.mat not in ('zip',)]
            meshes[k] = model(ps, body)
        # Drawn once more from above, black, for the shadow on the road.
        meshes['shade'] = model(coarse(body + glass + who['nam'], 1500))
        data = pack(meshes)
        (OUT / 'vehicles').mkdir(parents=True, exist_ok=True)
        (OUT / f'vehicles/{name}.{level}.bin').write_bytes(data)
        print(f'{name}.{level}: {len(data) / 1024:.0f} KB,', {k: (len(m['v']), len(m['f'])) for k, m in meshes.items()}, flush=True)


if __name__ == '__main__':
    for n in sys.argv[1:] or ['sen', 'loc', 'ha-long', 'thang-long', 'cuu-long', 'bao']:
        build(n)
