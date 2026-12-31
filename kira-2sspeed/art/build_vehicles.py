"""Vehicles -> src/art/vehicles/<name>.hi.bin (next to the camera) and .lo.bin (everyone else), and everybody who can drive them, each in a
file of their own, so that a race loads only those who are in it -> <name>.<who>.hi.bin and .lo.bin.
Usage: python build_vehicles.py [vehicle ...] [who ...]     with a who only them, on vehicles that are there already
They wear what `python guests.py` made last."""
import json
import sys

import cars
import guests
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


def build(name, whos):
    fn, two = name.replace('-', '_'), name in people.SEATS
    make = getattr(scooters if two else cars, fn)
    drive = people.rider if two else people.driver
    for level, detail in (('hi', 1.0), ('lo', 0.32)):
        shape.DETAIL = detail
        body, glass = split(make())
        meshes = {'body': model(body)}
        if glass:
            meshes['glass'] = model(glass)
        files = {}
        for who in whos:
            ps = drive(name, who)
            files[f'{name}.{who}.{level}'] = {'rider': model(ps, body)}
            if who == 'nam':
                # Drawn once more from above, black, for the shadow on the road, and by itself from far away: in the plainest of colours.
                plain = [p if isinstance(p.mat, str) else p.copy(mat='jacket' if (p.mat == 'jacket').mean() > 0.5 else 'jeans') for p in ps]
                meshes['shade'] = model(coarse(body + glass + plain, 1500))
        if 'shade' in meshes:
            files[f'{name}.{level}'] = meshes
        (OUT / 'vehicles').mkdir(parents=True, exist_ok=True)
        for file, content in files.items():
            data = pack(content)
            (OUT / f'vehicles/{file}.bin').write_bytes(data)
            print(f'{file}: {len(data) / 1024:.0f} KB,', {k: (len(m['v']), len(m['f'])) for k, m in content.items()}, flush=True)


if __name__ == '__main__':
    whos = [a for a in sys.argv[1:] if a in guests.GUESTS]
    own = OUT / 'people/own.json'
    known = json.loads(own.read_text()) if whos else {}
    own.write_text(json.dumps(known | {who: guests.ridden(who)[1] for who in whos or guests.GUESTS}) + '\n')
    for n in [a for a in sys.argv[1:] if a not in guests.GUESTS] or ['sen', 'loc', 'ha-long', 'thang-long', 'cuu-long', 'bao']:
        build(n, whos or guests.GUESTS)
