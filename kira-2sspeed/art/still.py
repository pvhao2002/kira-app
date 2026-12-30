"""People who come as finished models from ../glb and only ever stand as their makers left them: somebody who sings
in the street, somebody on the way to the water, somebody who waits. Made light, given one picture, put on one joint that sways with their breath. Who made which model is in
../README.md: their licence asks for the name.
Writes src/art/people/still.bin, still.webp and still.relief.webp, in the shape of walkers.py.
Usage: python still.py [name ...] [--again]     (names: only makes these ready in the cache)"""
import pickle
import sys

import bpy
import cv2
import numpy as np
from PIL import Image

import guests
from figures import thinner
from pack import pack, planes, to_game
from tools import CACHE, OUT
from walkers import lighter

SIZE, ACROSS, DOWN = 1024, 2, 2
NEAR, FAR = 8000, 1500
# The order is the one of `STILL` in the game: append, never reorder. turn: degrees until they look forward (y); sway: degrees.
WHO = {
    'singer': dict(file='38__singing_wse_girl.glb', tall=1.66, turn=180, sway=1.6),
    'bather': dict(file='35__pantai_girl_party_wse.glb', tall=1.64, turn=180, sway=0.6),
    'model': dict(file='character_people_girl_001.glb', tall=1.66, turn=180, sway=0.5),
}


def ready(name, again=False):
    path = CACHE / f'still-{name}.pkl'
    if path.exists() and not again:
        return pickle.loads(path.read_bytes())
    g = WHO[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(guests.MODELS / g['file']))
    ms = [o for o in bpy.context.scene.objects if o.type == 'MESH' and len(o.data.polygons) and o.data.uv_layers or o.type == 'MESH' and len(o.data.polygons) > 3000]
    # The first one decides what the joined one has: a layout for its pictures.
    ms.sort(key=lambda o: not o.data.uv_layers)
    guests.select(*ms)
    bpy.context.view_layer.objects.active = ms[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(ms) > 1:
        bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active
    v, f = guests.mesh_of(high)
    lo, hi = v.min(0), v.max(0)
    a = np.radians(g['turn'])
    R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    feet = v[v[:, 2] < lo[2] + (hi[2] - lo[2]) * 0.1]
    mid = (feet.min(0) + feet.max(0)) / 2
    v = (v - (mid[0], mid[1], lo[2])) @ R.T * g['tall'] / (hi[2] - lo[2])
    high.data.vertices.foreach_set('co', v.ravel())
    high.data.update()
    # The surface as it is, whatever seams its pictures have.
    _, first, same = np.unique(np.round(v / 0.0004), axis=0, return_index=True, return_inverse=True)
    t = same.ravel()[f]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]
    # Some come with every triangle twice, back to back.
    t = t[np.sort(np.unique(np.sort(t, 1), axis=0, return_index=True)[1])]
    w = v[first]
    n = np.zeros_like(w)
    e = np.cross(w[t[:, 1]] - w[t[:, 0]], w[t[:, 2]] - w[t[:, 0]])
    for k in range(3):
        np.add.at(n, t[:, k], e)
    keep, g_ = lighter(w, t, n, NEAR)
    me = bpy.data.meshes.new('low')
    me.from_pydata(w[keep].tolist(), [], g_.tolist())
    low = bpy.data.objects.new('low', me)
    bpy.context.scene.collection.objects.link(low)
    guests.select(low)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth()
    me.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(66), island_margin=0.0)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='ADD', margin=0.003)
    bpy.ops.object.mode_set(mode='OBJECT')
    colour, bumps, free = guests.baked([guests.Part('all', '', 'skin', NEAR)], {'all': high}, {'all': low}, SIZE)
    co, f, n, uv = guests.corners(low)
    used, less = thinner(co, f, n, FAR, uv)
    kept = dict(near=dict(v=co, f=f, n=n, uv=uv), far=dict(v=co[used], f=less, n=n[used], uv=uv[used]), colour=guests.srgb(colour[..., :3]), relief=np.dstack([bumps[..., 0], 1 - bumps[..., 1], free[..., 0]]))
    path.write_bytes(pickle.dumps(kept))
    print(name, len(v), '->', len(f), len(less), 'box', co.min(0).round(2), co.max(0).round(2), flush=True)
    return kept


def swaying(much, frames=40):
    """One joint on the ground between the feet: leans a little to and fro."""
    a = np.arange(frames) * 2 * np.pi / frames
    x, z = np.radians(much) * 0.35 * np.sin(2 * a), np.radians(much) * np.sin(a)
    q = np.c_[x / 2, np.zeros(frames), z / 2, np.sqrt(1 - x * x / 4 - z * z / 4)]
    return np.frombuffer(planes(np.round(np.c_[q * 32767, np.zeros((frames, 3))]), 16), np.uint8)


def main(args):
    names = [a for a in args if a in WHO]
    for q in names or WHO:
        ready(q, '--again' in args)
    if names:
        return
    colour, relief = np.zeros((SIZE * DOWN, SIZE * ACROSS, 4), np.float32), np.zeros((SIZE * DOWN, SIZE * ACROSS, 3), np.float32)
    meshes, tables, people = {}, {}, []
    for i, (q, g) in enumerate(WHO.items()):
        kept = ready(q)
        x, y = i % ACROSS, i // ACROSS
        box = np.s_[y * SIZE:(y + 1) * SIZE, x * SIZE:(x + 1) * SIZE]
        colour[box][..., :3] = kept['colour']
        relief[box] = kept['relief']
        for k in ('near', 'far'):
            m = kept[k]
            meshes[f'{i}:{k}'] = dict(v=to_game(m['v']), n=to_game(m['n']), f=m['f'], uv=(m['uv'] + (x, DOWN - 1 - y)) / (ACROSS, DOWN), data=np.tile(np.array([0, 0, 0, 0, 255, 0, 0], np.uint8), (len(m['v']), 1)))
        tables[f'{i}:stand'] = swaying(g['sway'])
        people.append(dict(name=q, male=0, tall=g['tall'], dyes=[], clips=[['stand', 40, 8, 0]]))
    (OUT / 'people/still.bin').write_bytes(pack(meshes, tables=tables, joints=1, people=people))
    byte = lambda q: np.clip(q * 255 + 0.5, 0, 255).astype(np.uint8)
    # Nothing on them may be dyed.
    Image.fromarray(byte(colour), 'RGBA').save(OUT / 'people/still.webp', quality=84, method=6, exact=True)
    Image.fromarray(byte(relief), 'RGB').save(OUT / 'people/still.relief.webp', quality=72, method=6)
    print(*(f'{p.name} {p.stat().st_size / 1024:.0f} KB' for p in sorted((OUT / 'people').glob('still.*'))), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
