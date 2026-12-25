"""What stands along each of the ten streets, the light, and where the landmarks are. The long roads across the city are in routes.py."""
import numpy as np

import facades as F
from signs import SHOPS


def sun(az, el):
    a, e = np.radians(az), np.radians(el)
    return [float(np.sin(a) * np.cos(e)), float(np.cos(a) * np.cos(e)), float(np.sin(e))]


def tubes(n, seed, old, night=False, floors=(3, 6), lo=3.8, hi=5.2, shops=SHOPS):
    """Narrow town houses with a shop below."""
    r = np.random.default_rng(seed)
    pick = r.permutation(len(shops))
    return [(lambda i=i, w=float(r.uniform(lo, hi)), f=int(r.integers(*floors)), s=int(r.integers(1e6)): F.tube(w, f, s, shops[pick[i % len(shops)]], night, old)) for i in range(n)]


def olds(n, seed, night=False):
    r = np.random.default_rng(seed)
    pick = r.permutation(len(SHOPS))
    return [(lambda i=i, w=float(r.uniform(3.3, 4.8)), f=2 if i % 4 else 3, s=int(r.integers(1e6)): F.old_house(w, s, SHOPS[pick[i % len(SHOPS)]], f, night)) for i in range(n)]


def rampart():
    """The citadel's brick wall with grass on top."""
    s = F.Front(20.0, 77)
    s.dirt = 1.2
    s.wall(0, 20, 0, 5.2, 0, [], 'plaster', 0x96705a)
    for z in np.arange(0.4, 5.0, 0.40):
        s.box(0, 20, 0, 0.016, z, z + 0.045, 'plaster', 0xbba996)
    s.box(0, 20, 0, 0.4, 0, 0.9, 'plaster', 0x8f8878, low=True)
    s.box(0, 20, 0, 0.45, 5.0, 5.45, 'plaster', 0xa39a86, low=True)
    s.h = 5.45
    return s


S = lambda q: SHOPS[q]
COLUMN = dict(
    colonial=lambda w, seed, fl, shop=None, wall=None, **k: (lambda: F.colonial(w, seed, fl, shop, wall, **k)),
    modern=lambda w, seed, fl, shop=None: (lambda: F.modern(w, seed, fl, shop)),
)
C, M = COLUMN['colonial'], COLUMN['modern']
side, tower = (lambda: F.side(9)), (lambda: F.tower(4))

# fronts: wide ones may only stand where the street is straight. trees: (species, share). left, right: what lies behind the pavement, as
# (from, to, kind); layout.py knows the kinds. Places are shares of the road, or, with `legs`, pieces of its path in maps.ts: 8.5 is the
# middle of the ninth. parts: what differs on a stretch, as (from, to, {...}). kinds: what is special here about a kind of ground. water:
# whether everything below the road is water (all) or only what lies along the wet sides (strips).
PLANS = {
    'nguyen-hue': dict(
        light=dict(sun=sun(212, 27), sunCol=[3.3, 2.55, 1.75], sky=[0.62, 0.72, 0.92], fog=0xdcc9ae, fogK=0.0021, exposure=0.92),
        dome=dict(zenith=0x4b83c4, horizon=0xf0d9b4, glow=0xffc67a, cover=0.42, shade=0xa9a4ae, seed=3, bank=dict(colour=0x5f7a4a, towers=46, seed=2, clear=0.42)),
        fronts=[lambda: F.cafes(21.7, 5, 9), M(24, 4, 6, S(17)), M(18, 21, 8), C(20, 6, 4, S(10), 0xefe6cf), C(17, 8, 4, None, 0xf0e9da, green=0x5a6d72)] + tubes(7, 21, 0.35, floors=(4, 7)),
        towers=26, trees=[('cau', 0.5), ('me', 0.5)], gap=11, paving='da', water='all', pave=8.5, tint=0x9a958c, lamps='lamp_classic', left=[(0, 1, 'houses')],
        right=[(0, 0.70, 'houses'), (0.70, 0.885, 'river'), (0.885, 1, 'houses')], marks=[('city_hall', 'corner', 0, 14)], props=dict(planter=1.0, bench=0.8, parked=0.5, umbrella=0.3), people=1.0),
    'dong-khoi': dict(
        light=dict(sun=sun(205, 44), sunCol=[3.4, 3.1, 2.6], sky=[0.66, 0.80, 1.05], fog=0xc9d9e6, fogK=0.0018, exposure=0.88),
        dome=dict(zenith=0x3f7fd0, horizon=0xcfe0ee, glow=0xfff0d0, cover=0.38, shade=0xa8b4c4, seed=8),
        fronts=[C(17, 31, 4, S(10), 0xf2ead8), C(14, 32, 3, None, 0xe9cf8c), C(20, 33, 4, None, 0xf3eee2, green=0x6b7f8a, mansard=True), M(20, 34, 5, S(19)), M(16, 35, 6)] + tubes(7, 36, 0.25, floors=(4, 6)),
        towers=20, trees=[('dau', 0.7), ('me', 0.3)], gap=11, paving='da', pave=7.0, tint=0x8f8b86, lamps='lamp_classic', left=[(0, 1, 'houses')], right=[(0, 1, 'houses')],
        marks=[('opera_sg', 'corner', 0, 12), ('cathedral', 'corner', 1, 16), ('post_office', 'beside', 0.955, 7)], props=dict(planter=0.7, bench=0.5, parked=0.7, umbrella=0.2), people=0.8),
    'ben-thanh': dict(
        light=dict(sun=sun(190, 62), sunCol=[3.7, 3.5, 3.1], sky=[0.70, 0.84, 1.08], fog=0xd3dee6, fogK=0.0017, exposure=0.84),
        dome=dict(zenith=0x3a7bd2, horizon=0xd6e4ee, glow=0xffffff, cover=0.46, shade=0xb0bac6, seed=15),
        fronts=[M(24, 41, 7, S(7)), C(15, 42, 3, S(6)), M(17, 43, 5)] + tubes(12, 44, 0.55, floors=(3, 7)),
        towers=18, trees=[('me', 1.0)], gap=15, paving='terrazzo', pave=7.0, tint=0x98938a, lamps='lamp_modern', left=[(0, 1, 'houses')], right=[(0, 1, 'houses')],
        marks=[('ben_thanh', 'corner', 0, 13, 150)], props=dict(parked=1.4, umbrella=0.8, cart=0.9, stools=0.8, cabinet=0.3), people=1.1),
    'bui-vien': dict(
        night=True,
        light=dict(sun=sun(160, 50), sunCol=[0.0, 0.0, 0.0], sky=[0.055, 0.060, 0.11], fog=0x1c1430, fogK=0.0040, exposure=1.15),
        dome=dict(zenith=0x05070f, horizon=0x2a1b38, glow=0x000000, cover=0.35, cloud=0x3a2a48, shade=0x120e1c, seed=5, stars=True),
        fronts=[(lambda w=w, n=n, s=s: F.bar(w, n, s)) for w, n, s in ((5.0, 4, 1), (6.0, 5, 2), (4.6, 4, 3), (5.5, 4, 4), (5.2, 5, 7), (6.4, 4, 8), (4.8, 4, 9), (5.6, 3, 10), (5.0, 5, 12), (6.0, 4, 14))] + tubes(3, 55, 0.5, True, (4, 6)),
        towers=10, trees=[], gap=0, paving='terrazzo', pave=5.0, tint=0x6a6664, lamps='pole', left=[(0, 1, 'houses')], right=[(0, 1, 'houses')], marks=[],
        props=dict(stools=3.0, parked=0.9, umbrella=0.5, cart=0.8), people=1.8, strings='bulbs'),
    'bach-dang': dict(
        light=dict(sun=sun(-38, 10), sunCol=[3.4, 1.85, 0.85], sky=[0.60, 0.52, 0.66], fog=0xf0a870, fogK=0.0017, exposure=0.95),
        dome=dict(zenith=0x4a5f96, horizon=0xf6a868, glow=0xff9a4a, cover=0.5, cloud=0xffd9b0, shade=0x7d6a86, seed=12, bank=dict(colour=0x3c3a34, towers=60, seed=5, clear=0.5)),
        fronts=[M(26, 61, 7), M(20, 62, 8, S(10)), C(18, 63, 4, None, 0xf0e6d2, mansard=True), C(15, 64, 3, S(18))] + tubes(7, 65, 0.35, floors=(4, 7)),
        towers=30, trees=[('cau', 0.45), ('phuong', 0.55)], gap=12, paving='da', water='all', pave=8.0, tint=0x8d8a86, lamps='lamp_modern', left=[(0, 0.34, 'houses'), (0.34, 0.62, 'river'), (0.62, 1, 'houses')],
        right=[(0, 0.62, 'river'), (0.62, 0.80, 'houses'), (0.80, 1, 'river')], marks=[('nha_rong', 'beside', 0.70, 9)], props=dict(planter=0.7, bench=1.0, parked=0.4, umbrella=0.2), people=0.8,
        free=[('pylon', 'on', 0.455), ('pylon', 'on', 0.53), ('river_bus', 'off', 0.10, 46), ('river_bus', 'off', 0.24, 74), ('sampan', 'off', 0.05, 32), ('sampan', 'off', 0.18, 36), ('river_bus', 'off', 0.93, 52)]),
    'ho-guom': dict(
        light=dict(sun=sun(222, 30), sunCol=[2.35, 2.05, 1.65], sky=[0.80, 0.86, 0.94], fog=0xd3dcdc, fogK=0.0029, exposure=0.95),
        dome=dict(zenith=0xa9bccb, horizon=0xe0e6e6, glow=0xfff2dc, cover=0.70, cloud=0xf4f5f4, shade=0xc0c9cf, seed=20),
        fronts=[C(16, 71, 3, S(16)), C(13, 72, 3, None, 0xe4bf62), M(15, 73, 5, S(11))] + tubes(7, 74, 0.75, floors=(3, 6)) + olds(4, 75),
        towers=0, trees=[('sau', 0.6), ('xa-cu', 0.4)], shore=[('lieu', 0.7), ('phuong', 0.3)], gap=11, paving='da', kinds={'lake': dict(tone=0x2c4a30)}, water='all', pave=7.0, tint=0x8b8882, lamps='lamp_classic', left=[(0, 1, 'lake')], right=[(0, 1, 'houses')],
        marks=[], props=dict(planter=0.4, bench=1.0, parked=0.9, cart=0.3, umbrella=0.2), people=1.0,
        free=[('turtle_tower', 'in', 0.075, 36), ('the_huc', 'shore', 0.63, 0), ('but_tower', 'in', 0.66, 14)], clear=[(-1, 0.012, 0.075), (-1, 0.585, 0.655)]),
    'pho-co': dict(
        night=True,
        light=dict(sun=sun(290, 6), sunCol=[0.0, 0.0, 0.0], sky=[0.20, 0.17, 0.24], fog=0x5a3f48, fogK=0.0042, exposure=1.10),
        dome=dict(zenith=0x1c2748, horizon=0xb0604a, glow=0xff8a4a, cover=0.55, cloud=0xc27a66, shade=0x2f2c48, seed=31),
        fronts=olds(12, 81, True) + tubes(6, 82, 1.0, True, (3, 5), 3.4, 4.4), towers=0, trees=[('me', 1.0)], gap=26, paving='gach', pave=4.6, tint=0x7a736a, lamps='pole',
        left=[(0, 1, 'houses')], right=[(0, 1, 'houses')], marks=[('quan_chuong', 'corner', 9, 6)], props=dict(stools=2.4, parked=1.5, cart=0.9, umbrella=0.5), people=1.5, strings='lanterns'),
    'trang-tien': dict(
        light=dict(sun=sun(218, 32), sunCol=[3.3, 2.7, 1.95], sky=[0.64, 0.74, 0.92], fog=0xd9cfbe, fogK=0.0019, exposure=0.90),
        dome=dict(zenith=0x5a8fc8, horizon=0xead9be, glow=0xffd08a, cover=0.40, shade=0xaeaab2, seed=41),
        fronts=[C(18, 91, 3, S(4), 0xe4bf62, mansard=True), C(15, 92, 3, S(17), 0xe9cf8c), C(20, 93, 4, None, 0xf3ecd9, green=0x3f6b58, mansard=True), C(13, 94, 3, S(14), 0xdcae52), M(17, 95, 5)] + tubes(5, 96, 0.7, floors=(3, 5)) + olds(3, 97),
        towers=0, trees=[('sau', 0.8), ('xa-cu', 0.2)], gap=12, paving='da', pave=7.0, tint=0x928d84, lamps='lamp_classic', left=[(0, 1, 'houses')], right=[(0, 1, 'houses')],
        marks=[('opera_hn', 'corner', 0, 14)], props=dict(planter=0.6, bench=0.6, parked=0.8, umbrella=0.2), people=0.9),
    'thanh-nien': dict(
        light=dict(sun=sun(36, 9), sunCol=[3.4, 1.75, 0.90], sky=[0.62, 0.52, 0.64], fog=0xf0a37c, fogK=0.0021, exposure=0.96),
        dome=dict(zenith=0x53619a, horizon=0xf7a673, glow=0xff8f50, cover=0.55, cloud=0xffcfa8, shade=0x86708c, seed=52, bank=dict(colour=0x4a4a3a, towers=26, seed=7, clear=0.45)),
        fronts=[(lambda: F.villa(15, 101)), (lambda: F.villa(17, 102)), C(14, 103, 3, None, 0xe4bf62)] + tubes(7, 104, 0.6, floors=(3, 6)) + olds(3, 105),
        towers=0, trees=[('phuong', 0.6), ('sau', 0.4)], shore=[('phuong', 0.55), ('lieu', 0.45)], gap=11, paving='gach', water='all', pave=6.0, tint=0x8b8780, lamps='lamp_classic',
        left=[(0, 1, 'lake')], right=[(0, 0.33, 'lake'), (0.33, 0.93, 'houses'), (0.93, 1, 'lake')], marks=[], props=dict(planter=0.3, bench=1.1, parked=0.7, cart=0.5, umbrella=0.4), people=0.8,
        clear=[(1, 0.035, 0.112)], free=[('tran_quoc', 'off', 0.118, 42), ('swan', 'off', 0.05, 26), ('swan', 'off', 0.075, 34), ('swan', 'off', 0.20, 28), ('swan', 'in', 0.10, 30), ('swan', 'in', 0.17, 38), ('swan', 'in', 0.24, 26)]),
    'phan-dinh-phung': dict(
        light=dict(sun=sun(210, 38), sunCol=[3.2, 2.65, 1.95], sky=[0.66, 0.74, 0.88], fog=0xd8d2c4, fogK=0.0022, exposure=0.90),
        dome=dict(zenith=0x6f9ccb, horizon=0xe6dcc8, glow=0xffdca0, cover=0.45, shade=0xb0b0b8, seed=61),
        fronts=[(lambda: F.villa(16, 111)), (lambda: F.villa(14, 112)), (lambda: F.villa(18, 113)), C(16, 114, 3, None, 0xe4bf62), C(14, 115, 3, None, 0xe9cf8c, mansard=True), rampart] + tubes(4, 116, 0.7, floors=(3, 5)),
        towers=0, trees=[('sau', 0.55), ('xa-cu', 0.45)], gap=8.5, rows=2, leaf=[(0xd9a32e, 0.45), (0xc97f2a, 0.2), (0x9aa63a, 0.35)], paving='gach', pave=8.0, tint=0x8f8a80, lamps='lamp_classic',
        left=[(0, 1, 'houses')], right=[(0, 0.17, 'wall'), (0.17, 1, 'houses')], marks=[('north_gate', 'beside', 0.085, 8), ('north_church', 'beside', 0.45, 6)], props=dict(planter=0.4, bench=0.8, parked=0.6, cart=0.3), people=0.7,
        free=[('water_tower', 'centre', 1)], litter=True),
}
