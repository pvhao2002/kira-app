"""What stands along the roads into the mountains. Places are shares of the road. What is left and right, what comes before what, and where the ground rises or
falls away follows the real ways and the height of the real land; see docs/superpowers/specs/2026-12-30-kira-2sspeed-more-roads-design.md. plans.py explains the
entries, layout.py the kinds, hills.py the land."""
import dalat as D
import facades as F
from plans import sun, tubes
from roadside import frame
from routes import streets

# How the land goes on behind the edge of a mountain road: (metres, metres higher).
CUT = [(0, 0), (1.2, 0.25), (3.4, 3.4), (7, 6), (18, 12), (45, 27), (120, 58), (400, 84)]          # the road is cut into the slope
UP = [(0, 0), (2, 0.4), (10, 5), (40, 21), (120, 56), (400, 80)]
DROP = [(0, 0), (1.2, -0.15), (5, -3), (14, -10), (45, -27), (130, -58), (300, -50), (600, -20)]      # and falls away on its other side
FLAT = [(0, 0), (26, 0.3), (60, 1.5), (160, 10), (400, 30)]
PINES = dict(ground=(0x4c5a2e, 0x6e6f3a), rock=(1.0, 1.7), wood=1.0)

ROUTES = {
    # From the waterfall in the valley up through the pines to the first houses of Đà Lạt.
    'prenn': dict(
        light=dict(sun=sun(118, 33), sunCol=[3.5, 2.95, 2.2], sky=[0.66, 0.78, 0.98], fog=0xcddbe4, fogK=0.0009, exposure=0.90),
        dome=dict(zenith=0x3f7fce, horizon=0xd4e2ea, glow=0xffeccb, cover=0.52, shade=0xa3b1c2, seed=171, ranges=[(7.0, 34, 0x5f7f9a, 0.45, 31), (4.6, 22, 0x4a6b62, 0.62, 47)]),
        **streets(houses=[lambda: D.nha_vuon(8.0, 501), lambda: D.nha_vuon(7.2, 502), lambda: D.nha_vuon(9.0, 503), lambda: F.villa(15, 504)] + tubes(3, 505, 0.35, floors=(3, 4))),
        trees=[('thong', 1.0)], woods=[('thong', 1.0)], gap=15, paving='da', water=None, pave=3.0, tint=0x8f8c84, lamps=None, props={}, people=0.55, cars=0, flags=0.1, fence='guard', lanes=0, signals=False,
        hills=dict(high=52, scale=330, rock=0x8a644a, skin=PINES, far=950, bridges=[(0.043, 0.0735, 13), (0.445, 0.4695, 24)],
                   flats=[(0.026, -1, 66, 19, 11.4, 46), (0.026, -1, 20, 16, 0.0, 40), (0.544, -1, 66, 20, 18.0, 30), (0.544, -1, 18, 12, -2.0, 26), (0.93, -1, 22, 21, 0.4), (0.985, 1, 14, 12, 0.3)],
                   peaks=[(0.30, 1, 420, 95, 260), (0.52, 1, 480, 90, 240), (0.80, 1, 460, 90, 280), (0.03, -1, 420, 80, 260)]),
        kinds=dict(
            nui=dict(verge=1, near=1.6, deep=(2.5, 84, 66), shrubs=26, rocks=3, street=0.0, busy=0.10, rise=CUT, skin=PINES, rail='coc'),
            doi=dict(verge=1, near=1.6, deep=(2.0, 84, 66), shrubs=20, rocks=2, street=0.3, busy=0.10, rise=UP, skin=PINES, rail='coc'),
            vuc=dict(verge=1, near=1.8, deep=(3.0, 90, 62), shrubs=22, street=0.0, busy=0.10, rise=DROP, skin=PINES),
            bai=dict(deep=(30, 90, 40), shrubs=5, street=0.5, busy=1.0, rise=FLAT, skin=dict(ground=(0x6d8a3c, 0x84964a))),
            houses=dict(fronts='houses', deep=(18, 70, 26), street=0.7, rise=FLAT, skin=dict(ground=(0x6d8a3c, 0x84964a), wood=0.7))),
        left=[(0, 0.040, 'bai'), (0.040, 0.078, 'vuc'), (0.078, 0.215, 'nui'), (0.215, 0.278, 'vuc'), (0.278, 0.312, 'nui'), (0.312, 0.440, 'vuc'), (0.440, 0.475, 'vuc'), (0.475, 0.532, 'vuc'), (0.532, 0.556, 'bai'),
              (0.556, 0.600, 'vuc'), (0.600, 0.668, 'doi'), (0.668, 0.785, 'nui'), (0.785, 0.835, 'vuc'), (0.835, 0.905, 'doi'), (0.905, 0.955, 'bai'), (0.955, 1, 'houses')],
        right=[(0, 0.040, 'doi'), (0.040, 0.225, 'vuc'), (0.225, 0.285, 'nui'), (0.285, 0.312, 'vuc'), (0.312, 0.440, 'nui'), (0.440, 0.475, 'vuc'), (0.475, 0.600, 'nui'), (0.600, 0.668, 'doi'), (0.668, 0.785, 'vuc'),
               (0.785, 0.835, 'nui'), (0.835, 0.925, 'vuc'), (0.925, 1, 'houses')],
        parts=[(0, 0.040, dict(people=1.0, lamps='lamp_modern')), (0.532, 0.556, dict(people=1.0)), (0.79, 1, dict(woods=[('thong', 0.75), ('da-quy', 0.25)])), (0.90, 1, dict(lamps='lamp_classic', people=1.0, gap=12))],
        free=[('thac prenn', 'left', 0.026, 34, 0, 20), ('cong prenn', 'left', 0.012, 6, 0, 9), ('bien deo', 'right', 0.0365, 1.6, 70, 2), ('mang truot', 'left', 0.505, 15, 4, 0), ('thac datanla', 'left', 0.544, 30, 0, 14),
              ('cong datanla', 'left', 0.553, 5, 0, 9), ('cap treo', 'left', 0.80, 95, 62, 0), ('ga cap treo', 'left', 0.93, 22, 0, 21), ('chao mung', 'right', 0.915, 5, 40, 11), ('km 3', 'right', 0.60, 1.2, 90, 0), ('km 7', 'right', 0.25, 1.2, 90, 0)]
        + [(f'biet thu {i % 4}', side, x, d, turn, 9) for i, (side, x, d, turn) in enumerate((('left', 0.655, 34, 10), ('right', 0.645, 30, -8), ('left', 0.862, 32, 12), ('left', 0.888, 40, -10), ('left', 0.70, 56, 0), ('right', 0.985, 40, 5), ('left', 0.985, 42, 0)))],
        pools=[(0.026, -1, 21.5, 34, 16, -0.75, 0x6f7f5a), (0.544, -1, 21, 22, 14, -2.6, 0x5f7f6c)],
        gantries=[('bien nga ba', 0.8975)],
        own={'thac prenn': D.thac_prenn, 'thac datanla': D.thac_datanla, 'cong prenn': lambda: D.cong('THÁC PRENN', 'KHU DU LỊCH - ĐÀ LẠT'), 'cong datanla': lambda: D.cong('THÁC DATANLA', 'MÁNG TRƯỢT XUYÊN RỪNG', 14.0),
             'mang truot': D.mang_truot, 'cap treo': D.cap_treo, 'ga cap treo': D.ga_cap_treo, 'chao mung': D.chao_mung, 'bien deo': lambda: D.bien('ĐÈO PRENN\nDỐC DÀI - CUA GẤP\nĐI CHẬM', 3.6, 2.0, 0xc9a516),
             'km 3': lambda: D.cot_km('ĐÀ LẠT', '3 km'), 'km 7': lambda: D.cot_km('ĐÀ LẠT', '7 km'), **{f'biet thu {i}': (lambda i=i: D.biet_thu(520 + i)) for i in range(4)},
             'bien nga ba': lambda: frame('TRUNG TÂM\nHỒ XUÂN HƯƠNG', 20.0, 6.3, second='CÁP TREO\nBẾN XE')}),
}
