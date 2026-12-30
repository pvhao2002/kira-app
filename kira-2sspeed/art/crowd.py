"""The people beside the road: twenty-eight of them, photographed in even light from three sides each, some in two poses that take turns.
Writes streets/crowd.webp (their colours, cut out by alpha) and streets/crowd.relief.webp (red and green: which way every spot faces, alpha:
what may be dyed). The kit says which cells are whose (`table`): after adding people or poses run `python street.py kit` too. The streets name
people by their number: append new ones, never reorder or remove.
Usage: python crowd.py [name ...]     (names: only these, large, onto a sheet in the cache)"""
import sys

import numpy as np

from folk import *
from tools import CACHE, OUT

# A cell of the picture: pixels wide and high, how many metres it is high; cells side by side.
WIDE, HIGH, TALL, ACROSS, DOWN = 128, 256, 2.2, 16, 11
# From where each pose is seen: degrees from straight ahead, positive to the person's right.
SIDES = (-36, 4, 44)
# Metres of a cell below the soles.
FOOT = 0.05

SMILE = {'expression/units/asian/mouth-corner-puller': 0.7, 'mouth/mouth-angles-up': 0.3}
CHEER = {'expression/units/asian/mouth-open': 0.75, 'expression/units/asian/mouth-corner-puller': 0.6, 'expression/units/asian/eyebrows-left-up': 0.4, 'expression/units/asian/eyebrows-right-up': 0.4}


def person(name, male, body, face, skin, wear, poses, hair='short', cut='short', **k):
    return dict(name=name, male=male, body=body, face=face, skin=skin, wear=wear, poses=poses, hair=hair, cut=cut, **k)


def pose_of(*things, **k):
    return dict(stance=k, things=things)


def tee(colour, jeans=0x3d5270, feet=0xe9e7e2, **k):
    def wear(b):
        trousers(b, denim(b, jeans))
        shoes(b, 'sneaker', feet)
        shirt(b, colour(b) if callable(colour) else colour, low=0.15, sleeve=0.45, **k)
    return wear


def ao_dai(b):
    white = 0xf2f0ea
    trousers(b, white, slack=0.016, flare=0.045, hem=-0.02, stiff=0.5)
    shoes(b, 'sandal', 0xd9c7a8, 0xcbb894)
    shirt(b, white, low=0.0, sleeve=0.97, loose=0.003, room=0.005, neck=(-0.006, 0.0, 0.06), grow=0.05, dye=1.0)
    collar(b, white, stand=True, dye=1.0)
    low = b.ankle + 0.13
    skirt(b, white, low, half=-1, top=0.03, dye=1.0)
    skirt(b, white, low, half=1, top=0.03, dye=1.0)


def shorts(b, colour, above=0.04, **k):
    """above: how far over the knee they end."""
    trousers(b, colour, hem=(b.knee - b.ankle) / b.k + above, **{**dict(slack=0.022, flare=0.018, stiff=0.9), **k})


def polo(b):
    shorts(b, 0x8a7a60)
    shoes(b, 'sandal', 0x3a2d26, 0x2a2320)
    shirt(b, 0x5b7f86, low=0.16, sleeve=0.50, loose=0.020, room=0.016, neck=(0.0, 0.020, 0.05), dye=1.0)
    collar(b, 0x4e7078, dye=1.0)


def office_man(b):
    shirt(b, seamed(b, 0xa9c0d8, placket=True, pocket=True, deep=0), tucked=True, sleeve=0.93, loose=0.014, room=0.013, neck=(0.0, 0.012, 0.05), dye=1.0)
    trousers(b, 0x2b2e36, slack=0.015, flare=0.008)
    belt(b)
    shoes(b, 'leather', 0x1d1714, 0x120e0c)
    collar(b, 0xb4cade, dye=1.0)


def dress(b):
    print_ = printed(b, 0xf0e7dc, (0xc8475a, 0xd9803a, 0xb03a6a), 0.062, 0.62)
    shoes(b, 'sandal', 0xb58a62, 0xd8c7a6)
    ground = only(print_, 0xf0e7dc)
    shirt(b, print_, low=0.04, sleeve=0.34, loose=0.006, room=0.016, neck=(0.020, 0.050, 0.080), grow=0.07, dye=ground)
    skirt(b, print_, b.knee - 0.10 * b.k, flare=0.075, top=0.02, grow=0.07, folds=0.014, dye=ground)
    belt(b, 0x8a5a3a, 0.024, 0xd8c08a)


def ba_ba(b):
    trousers(b, 0x1b1a1e, slack=0.026, flare=0.040, hem=0.02, stiff=0.4)
    shoes(b, 'sandal', 0x6b3a2a, 0x3a2a22)
    shirt(b, seamed(b, 0x7a4a72, placket=True, deep=0), low=0.17, sleeve=0.92, loose=0.020, room=0.018, wide=0.012, neck=(0.006, 0.026, 0.06), split=0.05, dye=1.0)


def fan(shorts_=False):
    def wear(b):
        if shorts_:
            shorts(b, denim(b, 0x46607e), above=0.17, slack=0.012, flare=0.010)
        else:
            trousers(b, denim(b, 0x2c3340))
        shoes(b, 'sneaker', 0xf0eeea if shorts_ else 0x2a2c30, stripe=0xb03028)
        shirt(b, starred(b), low=0.13 if shorts_ else 0.15, sleeve=0.42, loose=0.010 if shorts_ else 0.015)
    return wear


def rider(b):
    trousers(b, 0x2c2e33, slack=0.018, flare=0.012)
    shoes(b, 'sneaker', 0x24262a, 0xd9d6cf, 0x9aa0a6)
    cloth = banded(b, 0x24426a, 0xd9dde0, (0.215, 0.250), 0.018)
    shirt(b, cloth, low=0.12, sleeve=0.97, loose=0.024, room=0.020, neck=(0.0, 0.010, 0.05), stiff=0.8, grow=0.12, dye=only(cloth, 0x24426a))
    collar(b, 0x1d3658, 0.020, 0.030, 0.010, dye=1.0)


def sun_jacket(b):
    print_ = printed(b, 0xd8b7c4, (0xf2ece6, 0xb8708c), 0.050, 0.5, 5)
    trousers(b, 0x33353c, slack=0.014, flare=0.008)
    shoes(b, 'sandal', 0x5a4438, 0x4a3a30)
    shirt(b, print_, low=0.17, sleeve=1.0, loose=0.026, room=0.020, neck=(-0.006, 0.004, 0.05), stiff=0.6, grow=0.12, dye=only(print_, 0xd8b7c4))
    collar(b, 0xc9a2b2, 0.022, 0.030, 0.008)


def boy(b):
    shorts(b, 0x3a4660, above=0.03)
    shoes(b, 'sneaker', 0xb8382e, 0xf0eee8, 0xf0eee8)
    cloth = banded(b, 0xe9e4d8, 0x2f6f9a, (0.12, 0.18, 0.24, 0.30, 0.36, 0.42), 0.028)
    shirt(b, cloth, low=0.15, sleeve=0.46, loose=0.016, dye=only(cloth, 0x2f6f9a))


def school(b):
    shoes(b, 'sneaker', 0xf2f0ea, 0xf2f0ea, 0xd8d4cc)
    shirt(b, seamed(b, 0xf4f3ef, placket=True, pocket=True, deep=0), tucked=True, sleeve=0.40, loose=0.012, room=0.016, neck=(0.0, 0.014, 0.05))
    skirt(b, 0x1f2c4e, b.knee - 0.02 * b.k, flare=0.080, top=0.0, grow=0.08, folds=0.018)
    collar(b, 0xf4f3ef)
    scarf(b)


def tourist(b):
    shorts(b, 0x9a8c70, above=0.02, slack=0.026)
    shoes(b, 'sneaker', 0x6d6a62, 0x3a3a38, 0xc9a24a)
    shirt(b, 0xb7c2a8, low=0.16, sleeve=0.46, loose=0.018, dye=1.0)
    backpack(b)


def hoodless(b):
    trousers(b, denim(b, 0x4a5f7a))
    shoes(b, 'sneaker', 0x3a3d44)
    shirt(b, 0x8a4a3a, low=0.13, sleeve=0.95, loose=0.022, room=0.020, neck=(0.016, 0.034, 0.075), stiff=0.7, dye=1.0)


def pyjamas(b):
    stripes = lambda r: mix(cloth_tone(r, 0xc9d2d8, 3), np.array(rgb(0x8fa2b2)), (np.mod(np.where(np.abs(r[:, 0]) > b.side, r[:, 2] * 0.8 + r[:, 1], r[:, 0] + 0.3 * r[:, 1]), 0.034) < 0.009) * 0.8)
    trousers(b, stripes, slack=0.024, flare=0.020, hem=0.02, stiff=0.4)
    shoes(b, 'sandal', 0x4a3426, 0x33261d)
    shirt(b, stripes, low=0.17, sleeve=0.55, loose=0.024, room=0.022, wide=0.008, neck=(0.0, 0.020, 0.05))
    collar(b, 0xc4ced5)


def marshal(b):
    trousers(b, 0x23252a, slack=0.018, flare=0.010)
    shoes(b, 'sneaker', 0x1c1d20, 0x2a2b2e, 0x3a3c40)
    shirt(b, 0x3d5a80, low=0.15, sleeve=0.46, neck=(0.0, 0.016, 0.05))
    collar(b, 0x35506f)
    shirt(b, banded(b, 0xe8651f, 0xe9ede6, (0.23, 0.33), 0.034), low=0.12, sleeve=0.03, loose=0.026, neck=(0.016, 0.110, 0.080), stiff=0.8)


def denim_skirt(b):
    shoes(b, 'sneaker', 0xf0eee8, stripe=0xd8a0a8)
    shirt(b, 0xe7c9b8, low=0.06, sleeve=0.36, loose=0.010, room=0.016, dye=1.0)
    skirt(b, denim(b, 0x5a7896), b.fork - 0.20 * b.k, flare=0.030, top=0.0, grow=0.02, stiff=2.0, folds=0.004)


def sits(colour, legs=0x3a4454, feet='sandal', seat=0xc62a20, low=0.13, high=0.30):
    def wear(b):
        trousers(b, denim(b, legs), slack=0.018)
        shoes(b, feet, 0x4a3426 if feet == 'sandal' else 0xe6e4de, 0x33261d)
        shirt(b, colour, low=low, sleeve=0.46, loose=0.016, dye=1.0)
        stool(b, high, seat)
    return wear


def office_woman(b):
    shirt(b, seamed(b, 0xf0ede6, placket=True, deep=0), tucked=True, sleeve=0.60, loose=0.010, room=0.012, neck=(0.004, 0.040, 0.055), grow=0.08, dye=1.0)
    skirt(b, 0x2a2c36, b.knee + 0.01 * b.k, flare=0.002, top=0.055, grow=0.0, stiff=1.6, folds=0.004)
    shoes(b, 'leather', 0x1a1718, 0x120f10)
    collar(b, 0xf0ede6, open_=0.034, dye=1.0)


def student(colour, pack, jeans=0x34465f, **k):
    def wear(b):
        tee(colour, jeans, dye=1.0, **k)(b)
        backpack(b, pack)
    return wear


def volunteer(b):
    """The blue shirt of the green summer."""
    trousers(b, 0x23262e, slack=0.017, flare=0.010)
    shoes(b, 'sneaker', 0xe9e7e2)
    shirt(b, seamed(b, 0x1f62b4, placket=True, pocket=True, deep=0), low=0.15, sleeve=0.93, loose=0.016, room=0.016, neck=(0.0, 0.012, 0.05))
    collar(b, 0x1c589f)


def gown(b):
    """A graduate: black gown with wide sleeves, a hood of gold and red round the neck."""
    black = 0x1d2030
    trousers(b, 0x1a1b22, slack=0.012, flare=0.006)
    shoes(b, 'leather', 0x1a1718, 0x120f10)
    shirt(b, black, low=0.02, sleeve=0.90, loose=0.030, room=0.022, wide=0.030, neck=(0.004, 0.050, 0.075), stiff=0.4)
    low = b.ankle + 0.20
    skirt(b, black, low, flare=0.07, top=0.03, folds=0.016)
    for x in (-1, 1):
        for wide, c, gap in ((0.095, 0xb3202a, 0.012), (0.055, 0xe2b53a, 0.016)):
            strap(b, np.array([(0.055 * x, -0.12, -0.06), (0.075 * x, -0.03, 0.02), (0.075 * x, 0.07, -0.05), (0.050 * x, 0.13, -0.18), (0.022 * x, 0.14, -0.31)]) * b.k + (0, b.mid, b.neck), wide * b.k, c, gap)


def guard(b):
    """Who sits at the gate."""
    shirt(b, seamed(b, 0x9fb9d6, placket=True, pocket=True, deep=0), tucked=True, sleeve=0.46, loose=0.016, room=0.016, neck=(0.0, 0.014, 0.05))
    trousers(b, 0x1f2738, slack=0.018, flare=0.010)
    belt(b)
    shoes(b, 'leather', 0x17171a, 0x101012)
    collar(b, 0x93add0)


def cook(b):
    trousers(b, denim(b, 0x3a4250), slack=0.018)
    shoes(b, 'sandal', 0x3a2d26, 0x2a2320)
    shirt(b, 0xd9cdb4, low=0.14, sleeve=0.46, loose=0.016, dye=1.0)
    apron(b)


def cardigan(b):
    shoes(b, 'sneaker', 0xf2f0ea, stripe=0xb8a8c8)
    shirt(b, 0xb9c6a4, tucked=True, sleeve=0.96, loose=0.014, room=0.014, neck=(0.006, 0.050, 0.070), stiff=0.6, dye=1.0)
    skirt(b, 0x6d5a4a, b.knee - 0.16 * b.k, flare=0.060, top=0.02, grow=0.06, folds=0.016)


STAND = dict(apart=0.095)
# What they wear in other colours. The first is the one they are photographed in.
DYES = {
    'phone': (0xeceae4, 0x2f3b4c, 0x8a9a8c, 0xb9c4cf, 0x2a2c30, 0xc8a24a), 'ao dai': (0xf2f0ea, 0xf2f0ea, 0xe7a9b4, 0x9fc4dc, 0xb8303c, 0xe8cf7a), 'office man': (0xa9c0d8, 0xf0efec, 0xd9c7cf, 0x6f86a6),
    'dress': (0xf0e7dc, 0xbfd6e0, 0x2c3f5e, 0xf2d4cf), 'uncle': (0x5b7f86, 0x7c3a3a, 0x2c3a52, 0x9a8a5a, 0xd8d4c8), 'vendor': (0x7a4a72, 0x2f5f5a, 0x8a5a3a, 0x3b4a78, 0xa8757a),
    'rider': (0x24426a, 0x2f6a4a, 0x8a2f2a, 0x3a3a40, 0xb8842a), 'sun jacket': (0xd8b7c4, 0xb9cbd8, 0xc8d4b0, 0xe0cba8), 'boy': (0x2f6f9a, 0xb8382e, 0x3a7a4a, 0xd8a030),
    'tourist': (0xb7c2a8, 0x9fb6c8, 0xd8c8a8, 0xc98a6a, 0xe8e4da), 'sign': (0x8a4a3a, 0x2f4a6a, 0x4a5a3a, 0x3a3a3f, 0xc9a24a), 'denim skirt': (0xe7c9b8, 0xf0eee8, 0x9fb8a8, 0x2a2c32, 0xc86a6a, 0xc9b8e0),
    'sitting': (0x6d7a5a, 0xd8d2c4, 0x3a4a62, 0x9a5a3a, 0x5a5a60), 'sitting lady': (0xb86a72, 0x5a7a9a, 0xd8b86a, 0x6a8a6a, 0xe0d8cc), 'office woman': (0xf0ede6, 0xe8c8cc, 0xbcd0de, 0x3a3f52),
    'student': (0xd9dfe4, 0x2f4a6a, 0x3a3a3f, 0xb84a3a, 0x7a9a84, 0xe0c26a), 'student girl': (0xf2ccd2, 0xf4f1ea, 0xbfd3e2, 0xd8d0ea, 0xe8d8a8), 'cook': (0xd9cdb4, 0x4a6a8a, 0x3a3a3f, 0xb8c4a8),
    'books': (0xb9c6a4, 0xd8b0a4, 0xa9bcd0, 0xe6dcc6), 'guitar': (0x8a3a34, 0x3a4a62, 0xd8d2c4, 0x4a5a3a),
}
PEOPLE = [
    person('phone', True, dict(tall=0.13, slim=0.35), {'head/head-oval': 0.4, 'nose/nose-width3-decr': 0.2, **SMILE}, 0xc99670, tee(0xeceae4, dye=1.0), [
        pose_of((phone, 'R'), R='film', L='hip', look=6, sway=0.016),
        pose_of((phone, 'R'), R='film', L='fist up', look=-4, sway=-0.012)], calm=True),
    person('ao dai', False, dict(tall=0.18, slim=0.3), {'head/head-oval': 0.5, 'chin/chin-width-decr': 0.4, **SMILE}, 0xe0b391, ao_dai, [
        pose_of(R='down', L='down', look=8, sway=0.012, apart=0.080),
        pose_of(R='wave out', L='down', look=4, sway=0.014, apart=0.080),
        pose_of(R='wave in', L='down', look=4, sway=0.014, apart=0.080)], hair='long', hat='non'),
    person('office man', True, dict(tall=0.16, fit=0.15), {'head/head-rectangular': 0.4, 'chin/chin-bones-incr': 0.4, **SMILE}, 0xcf9d78, office_man, [
        pose_of(R='crossed over', L='crossed under', look=-8, sway=0.014),
        pose_of(R='clap in', L='clap in', look=-3),
        pose_of(R='clap out', L='clap out', look=-3)], glasses=True),
    person('dress', False, dict(tall=0.13, heavy=0.10), {'head/head-round': 0.4, 'cheek/*-cheek-volume-incr': 0.4, **SMILE}, 0xd9a883, dress, [
        pose_of(R='clap in', L='clap in', look=5, sway=0.010, **STAND),
        pose_of(R='clap out', L='clap out', look=5, sway=0.010, **STAND)], hair='bob', cut='full', dyed=0x2a1a12),
    person('uncle', True, dict(age=0.36, heavy=0.45, tall=0.06), {'head/head-square': 0.4, 'nose/nose-width3-incr': 0.4, 'stomach/stomach-tone-decr': 0.6, **SMILE}, 0xb27d58, polo, [
        pose_of(R='hip', L='hip', look=-5, lean=(-3, 0, -2), apart=0.15),
        pose_of(R='high out', L='hip', look=3, apart=0.15),
        pose_of(R='high in', L='hip', look=3, apart=0.15)], cut='crop', hat='cap', hat_colour=0x2c4468),
    person('vendor', False, dict(age=0.45, heavy=0.25, tall=0.07), {'head/head-square': 0.3, 'cheek/*-cheek-bones-incr': 0.4, **SMILE}, 0xa9744f, ba_ba, [
        pose_of(R='hip', L='down', look=4, sway=-0.014, **STAND),
        pose_of(R='high out', L='down', look=2, **STAND)], hair='bun', cut='close', hat='non', ribbon=0x7a3a4a, calm=True),
    person('fan', True, dict(tall=0.16, fit=0.25), {'head/head-diamond': 0.3, 'nose/nose-width2-incr': 0.2, **CHEER}, 0xc08d66, fan(), [
        pose_of(R='fist up', L='fist up', nod=8, lean=(-3, 0, -3), apart=0.15),
        pose_of(R='fist half', L='fist half', nod=2, bend=0.04, apart=0.15)], cut='crop', hat='band', hat_colour=0xcf2027),
    person('flag girl', False, dict(tall=0.16, slim=0.25), {'head/head-oval': 0.3, 'eyes/*-eye-scale-incr': 0.4, **CHEER}, 0xdcab88, fan(True), [
        pose_of((flag, 'R', 0.38, (0.36, 0.24), -1.0), R='flag left', L='fist half', look=4, sway=0.012),
        pose_of((flag, 'R', 0.38, (0.36, 0.24), -0.5), R='flag right', L='fist half', look=4, sway=-0.006)], hair='high tail', cut='close', hat='band', hat_colour=0xcf2027),
    person('rider', True, dict(tall=0.1, slim=0.10), {'head/head-triangular': 0.2, 'nose/nose-width3-incr': 0.3, **SMILE}, 0xb68460, rider, [
        pose_of((phone, 'R'), R='phone low', L='down', look=-3, nod=10, sway=0.014),
        pose_of((phone, 'R'), R='film', L='down', look=-6)], cut='crop', hat='helmet', hat_colour=0xe0a030, stripe=0x24262a, calm=True),
    person('sun jacket', False, dict(tall=0.1, heavy=0.10), {}, 0xd2a07c, sun_jacket, [
        pose_of(R='down', L='hold arm', look=6, sway=-0.012, **STAND),
        pose_of((phone, 'R'), R='film', L='down', look=3, **STAND)], hair='half', cut='close', hat='boonie', hat_colour=0xe8dcc8, brim=0xe8dcc8, mask=0xb9c6d8, calm=True),
    person('boy', True, dict(age=-1.0), {'head/head-round': 0.4, **CHEER}, 0xc79470, boy, [
        pose_of(R='fist half', L='fist half', bend=0.10, nod=6, lean=(6, 0, 0)),
        pose_of(R='high out', L='high out', up=0.13, nod=10, lean=(-4, 0, -3))]),
    person('girl', False, dict(age=-0.80, slim=0.2), {'head/head-oval': 0.3, **CHEER}, 0xdaaa86, school, [
        pose_of(R='high out', L='down', look=4, sway=0.008, **STAND),
        pose_of(R='high in', L='down', look=4, sway=0.008, **STAND)], hair='tail', cut='close'),
    person('tourist', True, dict(tall=0.17, west=1.0, fit=0.1), {'head/head-rectangular': 0.4, 'nose/nose-greek-incr': 0.4, **SMILE}, 0xe3b598, tourist, [
        pose_of((phone, 'R', True), R='film wide', L='film wide', look=4),
        pose_of(R='strap', L='strap', look=-8, sway=0.012)], dyed=0x7a5532, brow=0x5a4028, cut='full', hat='boonie', hat_colour=0xa89a78, brim=0xa89a78, calm=True),
    person('sign', True, dict(tall=0.1, slim=0.20), {'head/head-square': 0.2, **CHEER}, 0xc69470, hoodless, [
        pose_of((board, 'CỐ LÊN!'), R='hold', L='hold', look=3),
        pose_of((board, 'CỐ LÊN!', (0.62, 0.36), 0.075), R='hold high', L='hold high', look=0, nod=8)], cut='full', straight=True),
    person('grandfather', True, dict(age=0.85, slim=0.45, tall=-0.01), {'head/head-oval': 0.3, **SMILE}, 0xb88562, pyjamas, [
        pose_of(R='behind', L='behind', look=-6, lean=(6, 2, 3), nod=-2)], cut='thin', dyed=0xc9c6c0, calm=True),
    person('marshal', True, dict(tall=0.17, fit=0.20, age=0.15), {'head/head-square': 0.4, 'chin/chin-width-incr': 0.3}, 0xb98863, marshal, [
        pose_of((flag, 'R', 0.42, (0.36, 0.30), 0.3, 0xf2c522), R='down', L='hip', look=-10, sway=0.012),
        pose_of((flag, 'R', 0.38, (0.36, 0.30), -1.0, 0xf2c522), R='flag left', L='down', look=0)], cut='crop', hat='cap', hat_colour=0xe8651f, calm=True),
    person('denim skirt', False, dict(tall=0.18, slim=0.25), {'head/head-oval': 0.5, 'eyes/*-eye-scale-incr': 0.4, **SMILE}, 0xe2b594, denim_skirt, [
        pose_of((phone, 'R'), R='film', L='hold arm', look=4, sway=0.014, **STAND),
        pose_of(R='wave out', L='down', look=6, sway=0.014, **STAND),
        pose_of(R='wave in', L='down', look=6, sway=0.014, **STAND)], hair='long', cut='full', dyed=0x3a2418),
    person('sitting', True, dict(tall=0.09, age=0.25, heavy=0.2), {'head/head-square': 0.3, **SMILE}, 0xb8855f, sits(0x6d7a5a), [
        pose_of((cup, 'R'), R='phone low', L='knee', look=-6, lean=(14, 4, 4), sit=0.30, apart=0.16)], cut='short', calm=True),
    person('sitting lady', False, dict(tall=0.1, age=0.3, heavy=0.15), {'head/head-round': 0.3, **SMILE}, 0xc99470, sits(0xb86a72, 0x2c2e36, 'sandal', 0x1f5fb0), [
        pose_of(R='knee', L='knee', look=8, lean=(12, 4, 4), sit=0.30, apart=0.12)], hair='bun', cut='close', calm=True),
    person('office woman', False, dict(tall=0.17, slim=0.15), {'head/head-oval': 0.4, **SMILE}, 0xdeb08d, office_woman, [
        pose_of(R='crossed over', L='crossed under', look=6, sway=-0.012, **STAND),
        pose_of(R='clap in', L='clap in', look=3, **STAND),
        pose_of(R='clap out', L='clap out', look=3, **STAND)], hair='half', cut='full'),
    # The university village.
    person('student', True, dict(tall=0.13, slim=0.30), {'head/head-oval': 0.3, 'nose/nose-width3-decr': 0.1, **SMILE}, 0xc89570, student(0xd9dfe4, 0x2a2f3a), [
        pose_of(R='strap', L='down', look=8, sway=0.014, step=0.07),
        pose_of((phone, 'R'), R='phone low', L='strap', look=-3, nod=12, sway=-0.010)], glasses=True, cut='full', calm=True),
    person('student girl', False, dict(tall=0.13, slim=0.25), {'head/head-oval': 0.4, 'eyes/*-eye-scale-incr': 0.4, **SMILE}, 0xdcad8a, student(0xf2ccd2, 0xd9a24a, 0x6f8dab), [
        pose_of((tea, 'R'), R='phone low', L='strap', look=6, sway=0.014, **STAND),
        pose_of((tea, 'R'), R='hold', L='down', look=-6, sway=-0.010, step=0.06, **STAND)], hair='tail', cut='close', calm=True),
    person('volunteer', True, dict(tall=0.15, fit=0.10), {'head/head-diamond': 0.2, **CHEER}, 0xb98460, volunteer, [
        pose_of(R='wave out', L='hip', look=5, sway=0.012),
        pose_of(R='wave in', L='hip', look=5, sway=0.012)], cut='crop', hat='boonie', hat_colour=0x1f62b4, brim=0x1f62b4),
    person('graduate', False, dict(tall=0.16, slim=0.2), {'head/head-oval': 0.4, 'eyes/*-eye-scale-incr': 0.3, **CHEER}, 0xe0b08e, gown, [
        pose_of((bouquet, 'L'), R='high out', L='hold', look=4, sway=0.010, **STAND),
        pose_of((bouquet, 'L'), R='down', L='hold', look=-5, sway=-0.010, **STAND)], hair='long', cut='close', hat='mortar', hat_colour=0x1d2030, calm=True),
    person('guard', True, dict(tall=0.12, heavy=0.2, age=0.3), {'head/head-square': 0.4, 'nose/nose-width3-incr': 0.3}, 0xa9744f, guard, [
        pose_of(R='behind', L='behind', look=-12),
        pose_of(R='crossed over', L='crossed under', look=10)], cut='crop', hat='cap', hat_colour=0x1f2738, calm=True),
    person('cook', True, dict(tall=0.09, age=0.12, slim=0.1), {'head/head-round': 0.3, **SMILE}, 0xb07a55, cook, [
        pose_of((skewers, 'R'), R='phone low', L='hip', look=4, nod=8),
        pose_of((skewers, 'R'), R='hold', L='down', look=-4)], cut='short', calm=True),
    person('books', False, dict(tall=0.12, slim=0.3), {'head/head-round': 0.3, 'eyes/*-eye-scale-incr': 0.3, **SMILE}, 0xe0b594, cardigan, [
        pose_of((books,), R='crossed over', L='crossed under', look=6, sway=0.012, **STAND),
        pose_of((books,), R='crossed over', L='crossed under', look=-14, sway=-0.012, step=0.06, **STAND)], hair='bob', cut='full', glasses=True, calm=True),
    person('guitar', True, dict(tall=0.13, slim=0.25), {'head/head-oval': 0.2, **CHEER}, 0xc48e68, sits(0x8a3a34, 0x2e3a4e, 'sneaker', 0x2f6fc0, 0.03, 0.40), [
        pose_of((guitar,), R='strum', L='fret', look=8, nod=6, lean=(8, 0, 0), sit=0.40, apart=0.17),
        pose_of((guitar,), R='strum', L='fret', look=-10, nod=2, lean=(6, 0, 0), sit=0.40, apart=0.17)], cut='full', dyed=0x3a2418, calm=True, straight=True),
]


def table():
    """For the head of the kit: how the picture is cut up, and for everyone their first cell, how many poses they have and what else they wear.
    calm: they change their pose now and then; the others move all the time, between their last two poses. straight: never mirrored."""
    people, at = [], 0
    for p in PEOPLE:
        people.append({'name': p['name'], 'cell': at, 'poses': len(p['poses']), 'calm': int(p.get('calm', False)), 'straight': int(p.get('straight', False)), 'dyes': list(DYES.get(p['name'], ()))})
        at += len(p['poses']) * len(SIDES)
    assert at <= ACROSS * DOWN
    return {'across': ACROSS, 'down': DOWN, 'wide': TALL * WIDE / HIGH, 'high': TALL, 'foot': FOOT, 'sides': list(SIDES), 'people': people}


# --- photographs -----------------------------------------------------------------------------------------------------------------------------

def set_up(size, samples):
    """An empty scene with even light: a white sky, a grey ground that throws some of it back."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device, s.cycles.samples, s.cycles.max_bounces = 'CPU', samples, 3
    s.cycles.use_denoising = False
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y = size
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format, s.render.image_settings.color_mode = 'OPEN_EXR', 'RGBA'
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    way, split, ramp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value, ramp.inputs['From Max'].default_value = -0.15, 0.45
    ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 0.42, 1.15
    l.new(way.outputs['Generated'], split.inputs[0])
    l.new(split.outputs['Z'], ramp.inputs['Value'])
    l.new(ramp.outputs[0], n['Background'].inputs['Strength'])
    n['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', TALL, 100
    s.camera = bpy.data.objects.new('cam', cam)
    s.collection.objects.link(s.camera)
    # Their own colours; and which way they face, seen from the camera, with what may be dyed.
    look = bpy.data.materials.new('look')
    look.use_nodes = True
    n, l = look.node_tree.nodes, look.node_tree.links
    n.clear()
    a, d, o = n.new('ShaderNodeAttribute'), n.new('ShaderNodeBsdfDiffuse'), n.new('ShaderNodeOutputMaterial')
    a.attribute_name = 'tone'
    l.new(a.outputs['Color'], d.inputs['Color'])
    l.new(d.outputs[0], o.inputs[0])
    facing = bpy.data.materials.new('facing')
    facing.use_nodes = True
    n, l = facing.node_tree.nodes, facing.node_tree.links
    n.clear()
    g, t, split, join, e, o, a = (n.new(f'ShaderNode{k}') for k in ('NewGeometry', 'VectorTransform', 'SeparateXYZ', 'CombineXYZ', 'Emission', 'OutputMaterial', 'Attribute'))
    t.vector_type, t.convert_from, t.convert_to = 'NORMAL', 'WORLD', 'CAMERA'
    a.attribute_name = 'dye'
    l.new(g.outputs['Normal'], t.inputs[0])
    l.new(t.outputs[0], split.inputs[0])
    for k in 'XY':
        m = n.new('ShaderNodeMapRange')
        m.inputs['From Min'].default_value, m.inputs['From Max'].default_value = -1, 1
        l.new(split.outputs[k], m.inputs['Value'])
        l.new(m.outputs[0], join.inputs[k])
    l.new(a.outputs['Fac'], join.inputs['Z'])
    l.new(join.outputs[0], e.inputs['Color'])
    l.new(e.outputs[0], o.inputs[0])
    return s, look, facing


def shots(parts, size=(WIDE * 2, HIGH * 2), samples=64):
    """Two pictures from each side: colours with alpha, and directions."""
    import bpy
    s, look, facing = set_up(size, samples)
    for i, p in enumerate(parts):
        me = bpy.data.meshes.new(f'p{i}')
        me.from_pydata(p.v.tolist(), [], p.f.tolist())
        me.polygons.foreach_set('use_smooth', np.ones(len(p.f), bool))
        c = np.clip(p.c, 0, 1)
        c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
        for name, kind, data in (('tone', 'FLOAT_COLOR', np.c_[c, np.ones(len(c))]), ('dye', 'FLOAT', p.dye)):
            me.attributes.new(name, kind, 'POINT').data.foreach_set('color' if kind == 'FLOAT_COLOR' else 'value', np.asarray(data, np.float32).ravel())
        me.materials.append(look)
        s.collection.objects.link(bpy.data.objects.new(f'p{i}', me))
    out = []
    path = str(CACHE / f'shot-{id(parts)}.exr')
    s.render.filepath = path
    # The camera looks down a little, as the one behind the vehicles does.
    down = np.radians(5)
    for side in SIDES:
        a = np.radians(side)
        mid = np.array((0, 0, TALL / 2 - FOOT))
        s.camera.location = mid + 20 * np.array((np.sin(a) * np.cos(down), np.cos(a) * np.cos(down), np.sin(down)))
        s.camera.rotation_euler = (np.pi / 2 - down, 0, np.pi - a)
        for m, n in ((None, samples), (facing, 24)):
            bpy.context.view_layer.material_override = m
            s.cycles.samples = n
            bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(path)
            px = np.empty(size[0] * size[1] * 4, np.float32)
            im.pixels.foreach_get(px)
            bpy.data.images.remove(im)
            out.append(px.reshape(size[1], size[0], 4)[::-1].copy())
    return out


def straight(px):
    """Straight alpha, colours grown past the edges, display values."""
    from cutouts import finish
    return finish(px)


def work(job):
    who, how, size, samples = job
    import time
    t = time.time()
    who = PEOPLE[who]
    parts = figure(who, who['poses'][how])
    a = time.time()
    out = shots(parts, size, samples)
    print(f'{who["name"]} {how}: {sum(len(p.f) for p in parts)} triangles, {a - t:.0f} s to dress, {time.time() - a:.0f} s to photograph', flush=True)
    return out


def photographed(jobs):
    """{(person, pose): six pictures}, two people at a time."""
    import multiprocessing as mp
    done = {}
    with mp.get_context('spawn').Pool(2) as pool:
        for j, t in [(j, pool.apply_async(work, (j,))) for j in jobs]:
            try:
                done[j[:2]] = t.get()
            except Exception as e:
                print(PEOPLE[j[0]]['name'], j[1], 'failed:', repr(e), flush=True)
    return done


def main(names):
    from PIL import Image
    jobs = [(i, k, (WIDE * 2, HIGH * 2), 24 if names else 48) for i, p in enumerate(PEOPLE) if not names or p['name'] in names for k in range(len(p['poses']))]
    done = photographed(jobs)
    if names:
        cells = [a[..., :3] * a[..., 3:] + (1 - a[..., 3:]) * 0.62 for px in done.values() for a in (straight(px[2 * k]) / 255.0 for k in range(3))]
        across = min(len(cells), 12)
        cells += [np.full_like(cells[0], 0.62)] * (-len(cells) % across)
        Image.fromarray(np.uint8(np.vstack([np.hstack(cells[i:i + across]) for i in range(0, len(cells), across)]) * 255)).save(CACHE / 'crowd.png')
        print(CACHE / 'crowd.png')
        return
    if len(done) < len(jobs):
        sys.exit('not everyone was photographed')
    colour, relief = np.zeros((HIGH * DOWN, WIDE * ACROSS, 4), np.uint8), np.full((HIGH * DOWN // 2, WIDE * ACROSS // 2, 4), 128, np.uint8)
    relief[..., 3] = 0
    small = lambda a, k: a.reshape(a.shape[0] // k, k, a.shape[1] // k, k, -1).mean((1, 3))
    for (i, k), px in done.items():
        for side in range(len(SIDES)):
            n = table()['people'][i]['cell'] + k * len(SIDES) + side
            y, x = n // ACROSS * HIGH, n % ACROSS * WIDE
            colour[y:y + HIGH, x:x + WIDE] = straight(small(px[2 * side], 2))
            # Directions are averaged over what is there, and grown over the edge.
            d = small(px[2 * side + 1], 4)
            full, wt = np.ascontiguousarray(d[..., :3]), np.ascontiguousarray(d[..., 3])
            import cv2
            grown, near = cv2.GaussianBlur(full, (0, 0), 3), cv2.GaussianBlur(wt, (0, 0), 3)
            d = np.where(wt[..., None] > 0.3, full / np.maximum(wt, 1e-3)[..., None], np.where(near[..., None] > 1e-3, grown / np.maximum(near, 1e-3)[..., None], (0.5, 0.5, 0)))
            y, x = y // 2, x // 2
            relief[y:y + HIGH // 2, x:x + WIDE // 2] = np.round(np.clip(np.dstack([d[..., :2], np.full(d.shape[:2], 0.5), d[..., 2]]), 0, 1) * 255)
    Image.fromarray(colour).save(OUT / 'streets/crowd.webp', quality=72, alpha_quality=72, method=6, exact=True)
    Image.fromarray(relief).save(OUT / 'streets/crowd.relief.webp', quality=74, alpha_quality=60, method=6, exact=True)
    print(*(f'{f}: {(OUT / "streets" / f).stat().st_size // 1024} KB' for f in ('crowd.webp', 'crowd.relief.webp')), sep='\n')


if __name__ == '__main__':
    main(sys.argv[1:])
