"""What stands along the roads into the mountains. Places are shares of the road. What is left and right, what comes before what, and where the ground rises or
falls away follows the real ways and the height of the real land; see docs/superpowers/specs/2026-12-30-kira-2sspeed-more-roads-design.md. plans.py explains the
entries, layout.py the kinds, hills.py the land."""
import dalat as D
import dongnai as N
import facades as F
import hagiang as G
import places as P
from plans import sun, tubes
from roadside import frame
from routes import BUSY, CALM, STUDENTS, TRADES, sign, streets

# How the land goes on behind the edge of a mountain road: (metres, metres higher).
CUT = [(0, 0), (1.2, 0.25), (3.4, 3.4), (7, 6), (18, 12), (45, 27), (120, 58), (400, 84)]          # the road is cut into the slope
UP = [(0, 0), (2, 0.4), (10, 5), (40, 21), (120, 56), (400, 80)]
DROP = [(0, 0), (1.2, -0.15), (5, -3), (14, -10), (45, -27), (130, -58), (300, -50), (600, -20)]      # and falls away on its other side
FLAT = [(0, 0), (26, 0.3), (60, 1.5), (160, 10), (400, 30)]
# Red soil of Đồng Nai: a plain that hardly rises.
PLAIN_ = [(0, 0), (3, -0.3), (60, 0.2), (200, 3), (400, 6)]
SOIL = dict(ground=(0x8c6240, 0x74803c))
PINES = dict(ground=(0x4c5a2e, 0x6e6f3a), rock=(1.0, 1.7), wood=1.0)

# The karst of Đồng Văn: grey rock with green between; terraces; fields on the floor of a valley; the gorge of the Nho Quế, here so deep that one can still see the river from the road.
ROCKY = [(0, 0), (1.3, 0.25), (3.6, 5.5), (9, 9), (20, 18), (45, 36), (110, 66), (300, 95)]
STEPS = [(0, 0), (2, 0.3), (8, 3), (30, 12), (80, 32), (160, 58), (400, 85)]
STEPS_DOWN = [(0, 0), (1.5, -0.2), (7, -2.5), (30, -11), (80, -26), (160, -36), (400, -20)]
GORGE = [(0, 0), (1.4, -0.2), (4, -4), (12, -14), (40, -36), (110, -64), (200, -84), (280, -84), (340, -62), (440, -22), (580, 28), (750, 60)]
KARST = dict(ground=(0x5a6b38, 0x77783f), rock=(0.42, 0.95), wood=0.35)
RICE = dict(ground=(0x6f8a34, 0x8f9440), rock=(1.0, 1.6), terrace=1.0)

ROUTES = {
    # The loop of the north in one lap: hairpins of Bắc Sum, the gate of heaven, pines of Yên Minh, Thẩm Mã and the nine bends, houses of earth under the flag of
    # Lũng Cú, Đồng Văn, the gorge below Mã Pí Lèng, Mèo Vạc, and home through the valley of Du Già.
    'ha-giang': dict(
        light=dict(sun=sun(232, 36), sunCol=[3.55, 3.0, 2.2], sky=[0.66, 0.78, 0.98], fog=0xd3dee4, fogK=0.0009, exposure=0.90),
        dome=dict(zenith=0x3a78c8, horizon=0xd9e4ea, glow=0xffeecb, cover=0.50, shade=0xa3b0c0, seed=172, ranges=[(9.0, 26, 0x6d86a0, 0.42, 61), (6.0, 15, 0x5b7480, 0.60, 77)]),
        **streets(houses=tubes(7, 511, 0.45, floors=(2, 5)), co=[lambda: G.nha_co(7.4, 521), lambda: G.nha_co(8.6, 522), lambda: G.nha_co(6.6, 523, ('CÀ PHÊ PHỐ CỔ', '', 0x4a2c1c, 0xf4d9a0, 0xf4d9a0, 'thin')), lambda: G.nha_co(9.4, 524), lambda: G.nha_co(7.0, 525)],
                  ban=tubes(4, 512, 0.7, floors=(1, 3)) + [lambda: G.nha_co(8.0, 526)]),
        trees=[('sau', 0.5), ('me', 0.5)], woods=[('sa-moc', 0.55), ('me', 0.45)], gap=15, paving='da', water=None, pave=3.0, tint=0x8f8c84, lamps=None, props={}, people=0.55, cars=0, flags=0.35, fence='guard', lanes=0, signals=False,
        hills=dict(high=74, scale=230, rock=0x85847c, sharp=1.8, rough=3.0, far=950, skin=KARST, bridges=[(0.300, 0.318, 12), (0.944, 0.966, 7)],
                   rivers=[(0.622, 0.768, -1, 235, 46, 14, 0x1d7468), (0.927, 0.990, -1, 95, 22, -2.0, 0x4f8f78)],
                   flats=[(0.0245, -1, 9, 7, 0.1), (0.244, -1, 20, 15, 0.2), (0.517, -1, 100, 9, 50), (0.517, 1, 26, 22, 0.3, 90), (0.602, 1, 19, 15, 0.1, 40), (0.700, -1, 7, 7, 0.0, 26)],
                   peaks=[(0.517, -1, 100, 56, 70, 'dome'), (0.232, -1, 165, 44, 34, 'dome'), (0.245, -1, 178, 47, 36, 'dome')],
                   cones=[(0.18, 0.30, 1, 7, (60, 120), (110, 330)), (0.19, 0.30, -1, 7, (70, 130), (260, 520)), (0.32, 0.50, -1, 10, (55, 115), (90, 380)), (0.32, 0.50, 1, 8, (50, 100), (80, 330)), (0.50, 0.63, -1, 8, (60, 120), (190, 480)),
                          (0.50, 0.63, 1, 5, (50, 100), (90, 300)), (0.63, 0.76, -1, 11, (90, 170), (460, 760)), (0.76, 0.90, -1, 8, (60, 120), (110, 420)), (0.76, 0.90, 1, 5, (50, 90), (90, 300)), (0.92, 0.99, -1, 4, (60, 100), (230, 420))]),
        kinds=dict(
            da=dict(verge=1, near=1.6, deep=(3.0, 60, 16), shrubs=26, rocks=30, street=0.0, busy=0.10, rise=ROCKY, skin=KARST, rail='coc'),
            vuc=dict(verge=1, near=1.8, deep=(3.0, 70, 20), shrubs=24, rocks=16, street=0.0, busy=0.10, rise=DROP, skin=KARST),
            thong=dict(verge=1, near=1.6, deep=(2.0, 84, 62), shrubs=18, rocks=2, street=0.3, busy=0.10, rise=UP, skin=PINES, rail='coc'),
            thong_vuc=dict(verge=1, near=1.8, deep=(3.0, 84, 56), shrubs=18, street=0.0, busy=0.10, rise=DROP, skin=PINES),
            ruong=dict(verge=1, near=1.6, deep=(5, 70, 7), shrubs=6, rocks=2, street=0.2, busy=0.10, rise=STEPS, skin=RICE, rail='coc'),
            ruong_vuc=dict(verge=1, near=1.8, deep=(5, 70, 7), shrubs=8, street=0.0, busy=0.10, rise=STEPS_DOWN, skin=RICE),
            hoa=dict(verge=1, near=1.6, edge='da xep', deep=(1.6, 26, 95), rocks=14, street=0.0, busy=0.3, rise=[(0, 0), (3, 0.2), (25, 1.8), (60, 9), (130, 34), (400, 70)], skin=KARST, rail='coc'),
            hem=dict(verge=1, near=1.8, deep=(3, 95, 13), shrubs=10, rocks=10, street=0.0, busy=0.35, rise=GORGE, skin=dict(ground=(0x5f6f3c, 0x7a7c46), rock=(0.75, 1.45), wood=0.3), rail='lan can', even=1),
            vach=dict(verge=1, near=1.4, deep=(6, 60, 8), shrubs=14, rocks=16, street=0.0, busy=0.10, rise=[(0, 0), (1.1, 0.3), (3.0, 8), (8, 15), (18, 26), (40, 46), (110, 90), (300, 130)], skin=KARST, rail='coc'),
            dong=dict(verge=1, near=1.6, deep=(20, 80, 6), shrubs=3, street=0.2, busy=0.3, rise=[(0, 0), (2, -0.5), (70, -0.8), (130, 10), (300, 60)], skin=dict(ground=(0x7c8c36, 0x9c9044), terrace=0.0), rail='coc'),
            ban=dict(edge='da xep', deep=(30, 80, 18), shrubs=6, street=0.4, busy=1.0, rise=FLAT, skin=dict(ground=(0x7a7440, 0x8f7f50)), rail='coc'),
            houses=dict(fronts='houses', deep=(20, 60, 12), street=0.6, rise=FLAT, skin=KARST)),
        left=[(0, 0.018, 'houses'), (0.018, 0.031, 'ban'), (0.031, 0.049, 'houses'), (0.049, 0.075, 'ruong'), (0.075, 0.105, 'ruong_vuc'), (0.105, 0.135, 'da'), (0.135, 0.165, 'ruong_vuc'), (0.165, 0.190, 'da'), (0.190, 0.262, 'ruong_vuc'),
              (0.262, 0.300, 'vuc'), (0.300, 0.318, 'vuc'), (0.318, 0.346, 'thong'), (0.346, 0.375, 'vuc'), (0.375, 0.405, 'da'), (0.405, 0.430, 'hoa'), (0.430, 0.465, 'vuc'), (0.465, 0.500, 'da'), (0.500, 0.533, 'ban'), (0.533, 0.569, 'hoa'),
              (0.569, 0.634, 'houses'), (0.634, 0.756, 'hem'), (0.756, 0.787, 'houses'), (0.787, 0.830, 'vuc'), (0.830, 0.877, 'ruong_vuc'), (0.877, 0.921, 'vuc'), (0.921, 0.974, 'dong'), (0.974, 1, 'houses')],
        right=[(0, 0.049, 'houses'), (0.049, 0.075, 'ruong_vuc'), (0.075, 0.105, 'da'), (0.105, 0.135, 'ruong_vuc'), (0.135, 0.165, 'da'), (0.165, 0.190, 'ruong_vuc'), (0.190, 0.300, 'da'), (0.300, 0.318, 'vuc'), (0.318, 0.346, 'thong_vuc'),
               (0.346, 0.375, 'da'), (0.375, 0.405, 'vuc'), (0.405, 0.430, 'da'), (0.430, 0.465, 'hoa'), (0.465, 0.500, 'vuc'), (0.500, 0.533, 'ban'), (0.533, 0.569, 'da'), (0.569, 0.595, 'houses'), (0.595, 0.609, 'ban'), (0.609, 0.634, 'houses'),
               (0.634, 0.756, 'vach'), (0.756, 0.787, 'houses'), (0.787, 0.830, 'da'), (0.830, 0.877, 'ruong'), (0.877, 0.921, 'da'), (0.921, 0.974, 'dong'), (0.974, 1, 'houses')],
        parts=[(0, 0.049, dict(lamps='lamp_modern', people=1.0)), (0.318, 0.346, dict(woods=[('thong', 1.0)])), (0.405, 0.465, dict(woods=[('tam-giac-mach', 0.97), ('sa-moc', 0.03)], people=0.9)),
               (0.533, 0.569, dict(woods=[('tam-giac-mach', 0.97), ('sa-moc', 0.03)], people=0.9)), (0.500, 0.533, dict(people=1.1)), (0.569, 0.634, dict(houses='co', people=1.2, lamps='lamp_classic')),
               (0.756, 0.787, dict(houses='ban', people=1.0, lamps='pole')), (0.690, 0.712, dict(people=1.2)), (0.974, 1, dict(lamps='lamp_modern', people=1.0))],
        free=[('km 0', 'left', 0.0245, 6, -25, 6), ('bia quan ba', 'left', 0.249, 5, -40, 5), ('bia yen minh', 'left', 0.322, 5, -55, 5), ('bia tham ma', 'left', 0.349, 3.6, -60, 4), ('bia lo lo', 'left', 0.5045, 5, -45, 5), ('cot co', 'left', 0.517, 100, 0, 12),
              ('bia dong van', 'left', 0.566, 5, -50, 5), ('cho dong van', 'right', 0.602, 14, 0, 17), ('bia ma pi leng', 'left', 0.700, 3.5, -30, 5), ('bia hanh phuc', 'right', 0.6385, 4.0, 60, 4), ('bia meo vac', 'left', 0.759, 5, -45, 5),
              ('bia du gia', 'left', 0.925, 5, -45, 5), ('km dv', 'right', 0.47, 1.2, 90, 0), ('km mv', 'right', 0.62, 1.2, 90, 0), ('bien doc', 'right', 0.052, 1.4, 75, 2)]
        + [(f'nha dat {i % 4}', side, x, d, turn, 9) for i, (side, x, d, turn) in enumerate((('right', 0.5055, 15, 6), ('right', 0.5095, 19, -8), ('right', 0.5135, 14, 4), ('right', 0.5175, 20, 10), ('right', 0.5215, 15, -6), ('right', 0.5255, 18, 5), ('right', 0.5295, 15, -4),
           ('left', 0.5085, 15, -8), ('left', 0.5125, 20, 6), ('left', 0.5225, 15, 8), ('left', 0.5275, 18, -5), ('right', 0.5115, 38, 15), ('right', 0.5195, 40, -12)))]
        + [(f'nha san {i % 3}', side, x, d, turn, 9) for i, (side, x, d, turn) in enumerate((('right', 0.926, 18, 8), ('right', 0.931, 24, -10), ('right', 0.9365, 17, 5), ('left', 0.934, 20, -6), ('left', 0.939, 26, 10), ('right', 0.970, 20, -8), ('left', 0.971, 22, 6), ('right', 0.9415, 32, 12)))]
        + [(f'nha dat {i % 4}', side, x, d, turn, 0) for i, (side, x, d, turn) in enumerate((('left', 0.09, 32, 10), ('left', 0.15, 36, -10), ('left', 0.215, 44, 8), ('right', 0.115, 30, 0), ('left', 0.85, 38, 10), ('right', 0.86, 34, -12)))],
        gantries=[('cong troi', 0.205), ('bien yen minh', 0.040), ('bien meo vac', 0.774)],
        own={'km 0': G.km0, 'cong troi': G.cong_troi, 'cot co': G.cot_co, 'cho dong van': G.cho_dong_van, **{f'nha dat {i}': (lambda i=i: G.nha_dat(530 + i)) for i in range(4)}, **{f'nha san {i}': (lambda i=i: G.nha_san(540 + i)) for i in range(3)},
             'bia quan ba': lambda: G.bia('NÚI ĐÔI QUẢN BẠ', 'CAO NGUYÊN ĐÁ ĐỒNG VĂN', 8, 1), 'bia yen minh': lambda: G.bia('RỪNG THÔNG YÊN MINH', 'HÀ GIANG', 8.4, 2), 'bia tham ma': lambda: G.bia('DỐC THẨM MÃ', 'CHÍN KHOANH', 6.4, 3),
             'bia lo lo': lambda: G.bia('LÔ LÔ CHẢI', 'LÀNG DƯỚI CỘT CỜ LŨNG CÚ', 7.4, 4), 'bia dong van': lambda: G.bia('ĐỒNG VĂN', 'PHỐ CỔ - CAO NGUYÊN ĐÁ', 6.6, 5), 'bia ma pi leng': lambda: G.bia('ĐÈO MÃ PÍ LÈNG', 'SÔNG NHO QUẾ', 7.4, 6),
             'bia hanh phuc': lambda: G.bia('ĐƯỜNG HẠNH PHÚC', 'HÀ GIANG - ĐỒNG VĂN - MÈO VẠC', 7.4, 7), 'bia meo vac': lambda: G.bia('MÈO VẠC', 'HÀ GIANG', 6.0, 8), 'bia du gia': lambda: G.bia('DU GIÀ', 'BẢN LÀNG - THÁC - RUỘNG', 5.8, 9),
             'km dv': lambda: D.cot_km('ĐỒNG VĂN', '12 km'), 'km mv': lambda: D.cot_km('MÈO VẠC', '21 km'), 'bien doc': lambda: D.bien('DỐC BẮC SUM\nCUA GẤP - ĐI CHẬM', 3.6, 1.6, 0xc9a516),
             'bien yen minh': lambda: frame('QUẢN BẠ\nYÊN MINH', 20.0, 6.3, second='ĐỒNG VĂN\nLŨNG CÚ'), 'bien meo vac': lambda: frame('MẬU DUỆ\nDU GIÀ', 20.0, 6.3, second='HÀ GIANG')}),
    # From the waterfall in the valley up through the pines to the first houses of Đà Lạt.
    # From the high school of Xuân Lộc through Gia Ray and over the railway, then round the foot of the mountain, which stays on the left, to its cable car.
    'chua-chan': dict(
        light=dict(sun=sun(212, 41), sunCol=[3.6, 3.15, 2.45], sky=[0.68, 0.80, 1.00], fog=0xd4e2ec, fogK=0.00048, exposure=0.87),
        dome=dict(zenith=0x3577cd, horizon=0xd6e5ee, glow=0xfff0d2, cover=0.46, shade=0xa8b6c6, seed=173, ranges=[(2.2, 30, 0x7f98ae, 0.40, 91)]),
        **streets(houses=tubes(9, 561, 0.6, floors=(1, 4)), roadside=[lambda: P.garage(8.0, 321, TRADES[0]), lambda: P.garage(10.0, 322, TRADES[1]), lambda: P.garage(7.0, 323, TRADES[2]), lambda: P.garage(9.0, 324, TRADES[3])] + tubes(4, 562, 0.9, floors=(1, 3))),
        trees=[('dau', 0.4), ('phuong', 0.35), ('me', 0.25)], woods=[('dau', 1.0)], gap=14, paving='terrazzo', water=None, pave=5.0, tint=0x98938a, lamps='pole', props=dict(parked=0.8, stools=0.6, umbrella=0.5, cart=0.5, coconuts=0.35), people=0.6, cars=0.2, flags=0.25,
        fence='guard', lanes=0,
        hills=dict(high=9, scale=420, rock=0x7d776a, rough=1.2, far=1050, skin=dict(ground=(0x46602c, 0x6a7338), rock=(0.72, 1.25), wood=1.0),
                   flats=[(0.400, -1, 48, 9, 0.02, 116), (0.400, 1, 40, 9, 0.02, 96), (0.976, -1, 21, 18, 0.2, 48), (0.935, -1, 82, 17, 66)],
                   peaks=[(0.66, -1, 720, 390, 640, 'mountain'), (0.82, -1, 520, 130, 360, 'mountain'), (0.50, -1, 620, 120, 340, 'mountain'), (0.30, -1, 900, 40, 260, 'dome')]),
        kinds=dict(
            houses=dict(fronts='houses', deep=(20, 60, 14), street=1.0, rise=FLAT, skin=SOIL),
            truong=dict(edge='railing', deep=(4, 50, 10), street=1.0, busy=1.3, rise=FLAT, skin=SOIL),
            cao_su=dict(verge=1, near=2.0, edge='wild', deep=(3, 75, 58), rows=(6.0, 5.0), shrubs=3, street=0.3, busy=0.10, rise=PLAIN_, skin=dict(ground=(0x8a5c3a, 0x7a6a38), rock=(1.0, 1.6), wood=0.9)),
            vuon=dict(verge=1, near=2.0, deep=(4, 80, 26), shrubs=8, street=0.4, busy=0.25, rise=PLAIN_, skin=SOIL),
            ruong=dict(verge=1, near=2.0, deep=(26, 90, 6), shrubs=4, street=0.4, busy=0.2, rise=[(0, 0), (3, -0.6), (90, -0.4), (400, 2)], skin=dict(ground=(0x7f9a38, 0xa2a04a))),
            chan_nui=dict(verge=1, near=2.0, deep=(4, 110, 13), shrubs=16, rocks=8, street=0.3, busy=0.12, rise=[(0, 0), (4, 0.3), (40, 4), (120, 16), (400, 40)], skin=dict(ground=(0x5a6f34, 0x7a7a40), rock=(0.9, 1.5), wood=0.6)),
            doc=dict(verge=1, near=1.8, deep=(2.5, 90, 46), shrubs=20, rocks=16, street=0.0, busy=0.15, rise=CUT, skin=dict(ground=(0x55682f, 0x76713c), rock=(0.9, 1.5), wood=1.0), rail='coc'),
            vuc=dict(verge=1, near=1.8, deep=(3, 90, 40), shrubs=20, rocks=6, street=0.0, busy=0.15, rise=[(0, 0), (1.4, -0.2), (6, -3), (20, -9), (70, -16), (400, -18)], skin=dict(ground=(0x55682f, 0x76713c), wood=1.0)),
            ga=dict(deep=(40, 130, 40), shrubs=5, street=1.0, busy=1.6, rise=FLAT, skin=dict(ground=(0x7a5c3a, 0x66733a), wood=1.0, rock=(0.9, 1.5)))),
        left=[(0, 0.060, 'truong'), (0.060, 0.235, 'houses'), (0.235, 0.315, 'cao_su'), (0.315, 0.386, 'houses'), (0.386, 0.414, 'vuon'), (0.414, 0.452, 'houses'), (0.452, 0.545, 'chan_nui'), (0.545, 0.625, 'cao_su'), (0.625, 0.66, 'houses'),
              (0.66, 0.755, 'chan_nui'), (0.755, 0.83, 'vuon'), (0.83, 0.887, 'chan_nui'), (0.887, 0.957, 'doc'), (0.957, 1, 'ga')],
        right=[(0, 0.235, 'houses'), (0.235, 0.315, 'cao_su'), (0.315, 0.386, 'houses'), (0.386, 0.414, 'vuon'), (0.414, 0.47, 'houses'), (0.47, 0.56, 'ruong'), (0.56, 0.635, 'vuon'), (0.635, 0.66, 'houses'), (0.66, 0.735, 'cao_su'),
               (0.735, 0.80, 'ruong'), (0.80, 0.887, 'vuon'), (0.887, 0.957, 'vuc'), (0.957, 1, 'ga')],
        parts=[(0, 0.235, dict(name='Hùng Vương', lamps='lamp_modern', people=0.9)), (0.315, 0.386, dict(name='Gia Ray', people=1.1)), (0.414, 0.47, dict(houses='roadside')), (0.625, 0.66, dict(houses='roadside')),
               (0.235, 0.315, dict(props={}, cars=0.03, people=0.3, lamps=None)), (0.47, 0.625, dict(props={}, cars=0.03, people=0.35, lamps=None)), (0.56, 0.635, dict(woods=[('me', 0.6), ('cau', 0.4)])), (0.66, 0.957, dict(props={}, cars=0.02, people=0.35, lamps=None)),
               (0.755, 0.887, dict(woods=[('me', 0.65), ('phuong', 0.15), ('cau', 0.2)])), (0.887, 0.957, dict(woods=[('sau', 0.5), ('xa-cu', 0.5)])), (0.957, 1, dict(lamps='lamp_modern', people=1.4, trees=[('cau', 0.6), ('phuong', 0.4)]))],
        marks=[('thpt_xuan_loc', 'left', 0.034, 34), ('cho_gia_ray', 'right', 0.352, 9)],
        free=[('cong truong', 'left', 0.034, 3.5, 0, 16), ('tau', 'left', 0.400, 34, 0, 0), ('ga gia ray', 'right', 0.408, 22, 0, 12), ('ray phai', 'right', 0.400, 36, 0, 0), ('ga nui', 'left', 0.976, 21, 0, 24), ('cap treo nui', 'left', 0.976, 31, 0, 0),
              ('chua', 'left', 0.935, 82, 0, 22), ('bien nui', 'right', 0.895, 2.0, 70, 3), ('da chong 0', 'left', 0.70, 14, 0, 6), ('da chong 1', 'left', 0.52, 18, 40, 6), ('da chong 2', 'left', 0.875, 12, 90, 5), ('da chong 0', 'left', 0.735, 26, 120, 0), ('da chong 1', 'left', 0.862, 24, 200, 0)],
        gantries=[('duong ngang', 0.400), ('bien gia ray', 0.262), ('bien nui xa', 0.462), ('bien cap treo', 0.828)],
        own={'cong truong': N.cong_truong, 'tau': N.tau, 'ray phai': lambda: N.rails(-2, 2), 'ga gia ray': N.ga_gia_ray, 'ga nui': N.ga_nui, 'cap treo nui': N.cap_treo_nui, 'chua': N.chua_gia_lao, 'duong ngang': N.duong_ngang,
             **{f'da chong {i}': (lambda i=i: N.da_chong(570 + i)) for i in range(3)}, 'bien nui': lambda: D.bien('NÚI CHỨA CHAN\nCAO 837 M', 3.6, 1.7, 0x7a4a1c),
             'bien gia ray': lambda: frame('GIA RAY\nGA GIA RAY', 24.0, 6.3, second='LONG KHÁNH'), 'bien nui xa': lambda: frame('NÚI CHỨA CHAN\nCÁP TREO', 22.0, 6.3, second='XUÂN TRƯỜNG'),
             'bien cap treo': lambda: frame('CÁP TREO\nCHÙA GIA LÀO', 22.0, 6.3)}),
    # From the University of Information Technology past the student culture house and between the two old quarries to the halls of residence of zone B, then round by
    # the International University to those of zone A.
    'uit': dict(
        light=dict(sun=sun(140, 36), sunCol=[3.5, 3.1, 2.5], sky=[0.68, 0.82, 1.06], fog=0xcfe0ec, fogK=0.0014, exposure=0.86),
        dome=dict(zenith=0x3576cf, horizon=0xd3e4f0, glow=0xfff4dc, cover=0.38, shade=0xabb8c8, seed=174, bank=dict(colour=0x5d7a44, towers=26, seed=19, clear=0.5)),
        **streets(houses=tubes(6, 581, 0.5, floors=(2, 5), shops=STUDENTS) + tubes(4, 582, 0.6), campus=[lambda: P.school(26, 4, 301), lambda: P.school(21, 3, 302, 0xf2ead6, 0x2f6d9c, False), lambda: P.workshop_block(22, 303)]),
        faces=[P.flats, lambda: P.flats(243, 0xf0ead8, 0xd9803a)], towers=0,
        trees=[('dau', 0.4), ('phuong', 0.35), ('me', 0.25)], woods=[('dau', 0.4), ('xa-cu', 0.35), ('phuong', 0.25)], shore=[('phuong', 0.6), ('xa-cu', 0.4)],
        climbs=True, kinds={k: dict(slope=0) for k in ('park', 'campus', 'forest')},      # no bridges: the land rises with the road
        gap=12, paving='terrazzo', water='strips', pave=6.0, tint=0x98938a, lamps='lamp_modern', props=CALM, people=0.7, cars=0.3, flags=0.25,
        left=[(0, 0.055, 'park'), (0.055, 0.135, 'campus'), (0.135, 0.262, 'forest'), (0.262, 0.300, 'forest'), (0.300, 0.492, 'quarry'), (0.492, 0.530, 'forest'), (0.530, 0.560, 'houses'), (0.560, 0.640, 'park'), (0.640, 0.700, 'houses'),
              (0.700, 0.800, 'campus'), (0.800, 0.860, 'houses'), (0.860, 0.918, 'forest'), (0.918, 0.950, 'houses'), (0.950, 1, 'park')],
        right=[(0, 0.055, 'park'), (0.055, 0.145, 'forest'), (0.145, 0.250, 'park'), (0.250, 0.292, 'forest'), (0.292, 0.482, 'quarry'), (0.482, 0.520, 'forest'), (0.520, 0.650, 'park'), (0.650, 0.690, 'houses'),
               (0.690, 0.811, 'forest'), (0.811, 0.900, 'campus'), (0.900, 0.948, 'houses'), (0.948, 1, 'park')],
        parts=[(0, 0.055, dict(people=1.2, banners=True, trees=[('cau', 0.5), ('phuong', 0.5)], gap=9)), (0.145, 0.250, dict(people=0.9, trees=[('phuong', 0.7), ('me', 0.3)])), (0.262, 0.508, dict(name='Nguyễn Du', props={}, fence='guard', lamps='pole', people=0.35, cars=0.05, gap=15)),
               (0.508, 0.644, dict(name='Mạc Đĩnh Chi', people=1.1, cars=0.4, props=BUSY)), (0.644, 0.811, dict(name='Hải Thượng Lãn Ông', cars=0.2)), (0.811, 0.918, dict(name='Lê Quý Đôn', people=0.8)), (0.918, 1, dict(name='Tạ Quang Bửu', people=1.2, cars=0.4, props=BUSY))],
        marks=[('uit', 'left', 0.027, 16), ('dorm', 'right', 0.548, 13), ('dorm', 'right', 0.573, 13), ('dorm', 'right', 0.598, 13), ('dorm', 'right', 0.623, 13), ('quoc_te', 'right', 0.856, 11), ('ktx_a', 'right', 0.968, 12), ('ktx_a', 'left', 0.974, 14)],
        free=[('nha_van_hoa', 'right', 0.198, 32, 0, 25), ('cong khu b', 'right', 0.527, 4, 0, 16), ('cong khu a', 'right', 0.953, 4, 0, 14)],
        gantries=[('cong uit', 0.0135), ('bien ho da', 0.272), ('bien khu b', 0.500), ('bien khu a', 0.905)],
        own={'nha_van_hoa': P.nha_van_hoa, 'cong uit': lambda: P.gate_over_road(['TRƯỜNG ĐẠI HỌC CÔNG NGHỆ THÔNG TIN', 'ĐHQG TP. HỒ CHÍ MINH'], 24.0), 'cong khu b': lambda: P.sign_wall('KÝ TÚC XÁ KHU B', 24.0), 'cong khu a': lambda: P.sign_wall('KÝ TÚC XÁ KHU A', 22.0),
             'bien ho da': sign('HỒ ĐÁ\nKTX KHU B', 21.0, 'LÀNG ĐẠI HỌC'), 'bien khu b': sign('KTX KHU B\nMẠC ĐĨNH CHI', 21.0), 'bien khu a': sign('KTX KHU A\nTẠ QUANG BỬU', 23.0, 'LINH TRUNG')},
        skyline=[(0.03, 0.13, -1, 4, (40, 60), (60, 110), 0), (0.52, 0.66, 1, 6, (38, 52), (70, 130), 1), (0.64, 0.80, -1, 5, (40, 66), (60, 120), 0), (0.93, 1, 1, 4, (36, 50), (60, 110), 1)]),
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
