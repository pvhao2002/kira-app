"""What stands along the three long roads across the city. Places count pieces of the path in maps.ts (`legs`): 6.52 lies a little beyond the
middle of the seventh. What is left and right of the road, and in which order, follows the real ways; see
docs/superpowers/specs/2026-12-25-kira-2sspeed-roads-design.md. plans.py explains the entries."""
import facades as F
import hanoi as H
import japan
import places as P
from plans import sun, tubes
from roadside import frame, station
from signs import NHAT

# Trades one finds along such roads; no firm's name.
TRADES = [
    ('SỬA XE - RỬA XE', 'Vá nhanh - Thay nhớt', 0xffd21f, 0x17181a, 0xc8161d, 'block'), ('VẬT LIỆU XÂY DỰNG', 'Cát - Đá - Xi măng', 0x1c5fa8, 0xffffff, 0xffd23a, 'sans'),
    ('CƠ KHÍ', 'Cửa sắt - Inox - Mái tôn', 0xc8261c, 0xffffff, 0xffe27a, 'tall'), ('CƠM VÕNG', 'Nước mía - Cơm phần', 0x1c7d3c, 0xfff25e, 0xffffff, 'sans'),
]
STUDENTS = [
    ('PHOTOCOPY', 'In màu - Đóng sách', 0x0f5c8f, 0xffffff, 0xffc93a, 'sans'), ('CƠM SINH VIÊN', 'Sườn - Trứng - Canh thêm', 0xffcf2a, 0x9a1410, 0x9a1410, 'sans'),
    ('TRÀ SỮA', 'Mua 2 tặng 1', 0xf6b8c8, 0x7a2740, 0xffffff, 'round'), ('NHÀ SÁCH KỸ THUẬT', 'Giáo trình - Dụng cụ vẽ', 0x0c5a5a, 0xffffff, 0xffd98a, 'thin'),
    ('BÁNH TRÁNG TRỘN', 'Xoài lắc - Cá viên', 0xe85a1a, 0xffffff, 0xfff0a8, 'fun'), ('SỬA LAPTOP', 'Lấy liền - Có ship', 0x14284b, 0x7fe0ff, 0xffffff, 'cond'),
]


def streets(**sets):
    """Fronts by the name under which layout.py asks for them."""
    fronts, at = [], {}
    for name, some in sets.items():
        at[name] = [*range(len(fronts), len(fronts) + len(some))]
        fronts += some
    return dict(fronts=fronts, sets=at)


def sign(text, w, second=None):
    """A gantry with directions over a road w metres wide."""
    return lambda: frame(text, w + 2.4, 6.3, second=second)


SCHOOL = ['TRƯỜNG ĐẠI HỌC SƯ PHẠM KỸ THUẬT', 'THÀNH PHỐ HỒ CHÍ MINH']
BUSY = dict(parked=1.2, stools=0.9, umbrella=0.6, cart=0.6, cabinet=0.2, banh_mi=0.25, coconuts=0.15, planter=0.2)
CALM = dict(planter=0.7, bench=0.7, parked=0.5, umbrella=0.2)

ROUTES = {
    # From the university down the highway to Suối Tiên, through the university town, between the quarry lakes and home again.
    'ute': dict(
        legs=True,
        light=dict(sun=sun(309, 38), sunCol=[3.5, 3.15, 2.6], sky=[0.68, 0.82, 1.06], fog=0xcfe0ec, fogK=0.0015, exposure=0.86),
        dome=dict(zenith=0x3576cf, horizon=0xd3e4f0, glow=0xfff4dc, cover=0.42, shade=0xabb8c8, seed=71, bank=dict(colour=0x5d7a44, towers=22, seed=9, clear=0.5)),
        **streets(
            houses=tubes(7, 401, 0.45), student=tubes(6, 402, 0.55, floors=(2, 5), shops=STUDENTS) + tubes(2, 403, 0.6),
            roadside=[lambda: P.garage(8.0, 321, TRADES[0]), lambda: P.garage(10.0, 322, TRADES[1]), lambda: P.garage(7.0, 323, TRADES[2]), lambda: P.garage(9.0, 324, TRADES[3])] + tubes(3, 404, 0.9, floors=(1, 4)),
            campus=[lambda: P.school(26, 4, 301), lambda: P.school(21, 3, 302, 0xf2ead6, 0x2f6d9c, False), lambda: P.workshop_block(22, 303)],
            works=[lambda: P.factory(34, 311), lambda: P.factory(28, 312, 1, 0x3f8a5a, 'B2')]),
        faces=[P.flats, lambda: P.flats(243, 0xf0ead8, 0xd9803a)], towers=0,
        trees=[('dau', 0.5), ('me', 0.3), ('phuong', 0.2)], woods=[('dau', 0.45), ('xa-cu', 0.3), ('phuong', 0.25)], shore=[('phuong', 0.6), ('xa-cu', 0.4)],
        gap=12, paving='terrazzo', water='strips', pave=7.0, tint=0x98938a, lamps='lamp_modern', props=BUSY, people=0.7, cars=0.3, flags=0.2,
        left=[(0, 1.6, 'park'), (1.6, 4.9, 'campus'), (4.9, 6.355, 'avenue'), (6.355, 6.45, 'river'), (6.45, 9, 'avenue'), (9, 10.4, 'yard'), (10.4, 12.2, 'campus'), (12.2, 14.2, 'park'), (14.2, 24.6, 'forest'),
              (24.6, 27.2, 'quarry'), (27.2, 28.4, 'forest'), (28.4, 30.62, 'quarry'), (30.62, 34, 'forest'), (34, 36, 'campus'), (36, 42.4, 'houses'), (42.4, 44.8, 'works'), (44.8, 47, 'park')],
        right=[(0, 1.0, 'park'), (1.0, 2.96, 'park'), (2.96, 5.6, 'houses'), (5.6, 6.355, 'works'), (6.355, 6.45, 'river'), (6.45, 6.80, 'works'), (6.80, 7.1, 'yard'), (7.1, 9.6, 'forest'), (9.6, 15, 'campus'),
               (15, 25.3, 'forest'), (25.3, 27.8, 'quarry'), (27.8, 29.2, 'forest'), (29.2, 30.75, 'quarry'), (30.75, 34.4, 'forest'), (34.4, 35.95, 'yard'), (35.95, 43.2, 'houses'), (43.2, 47, 'campus')],
        parts=[(0, 2.96, dict(props=CALM, people=1.0, banners=True)), (2.96, 5.1, dict(name='Võ Văn Ngân', people=0.9)), (5.1, 9, dict(name='Võ Nguyên Giáp', fence='guard', cars=0.05, props={})),
               (6.78, 7.12, dict(trees=[('cau', 1.0)], gap=7, people=0.9)), (9, 15, dict(name='Đại lộ Đại học', props=CALM, banners=True, cars=0.35)), (15, 34.4, dict(props={}, fence='guard', lamps='pole', people=0.35, cars=0.05, gap=15)),
               (24, 25.8, dict(name='Nguyễn Du')), (34.4, 36, dict(name='Trần Đại Nghĩa', people=0.9, cars=0.45)), (36, 38, dict(name='Quốc lộ 1', houses='roadside', fence='guard', gap=22)),
               (38, 42.4, dict(name='Lê Văn Chí', houses='student', people=1.1, cars=0.35)), (43.2, 47, dict(props=CALM))],
        metro=[(6.03, 9.0, -1, 10.5, [('ga cong nghe cao', 6.53), ('ga dai hoc quoc gia', 7.35)], 0, 260)],
        marks=[('ute_main', 'right', 0.52, 13), ('suoi_tien', 'right', 6.955, 9), ('nhan_van', 'left', 11.2, 11), ('quoc_te', 'right', 13.5, 9), ('dorm', 'right', 35.17, 13), ('dorm', 'right', 35.43, 13), ('dorm', 'right', 35.69, 13),
               ('kinh_te_luat', 'left', 35.42, 14)],
        free=[('dragon', 'right', 6.927, 5.5, 0, 11), ('dragon_right', 'right', 6.983, 5.5, 0, 11), ('nha_van_hoa', 'left', 13.55, 33, 0, 25), ('cong dai hoc quoc gia', 'right', 10.4, 4, 0, 20)],
        gantries=[('cong truoc', 2.84), ('cau vuot', 5.75, 90), ('bien suoi tien', 6.20), ('bien lang dai hoc', 7.9), ('bien cong sau', 44.65)],
        own={
            'ga cong nghe cao': lambda: P.ga('KHU CÔNG NGHỆ CAO'), 'ga dai hoc quoc gia': lambda: P.ga('ĐẠI HỌC QUỐC GIA'), 'dragon': P.dragon, 'dragon_right': P.dragon_right, 'nha_van_hoa': P.nha_van_hoa,
            'cong dai hoc quoc gia': lambda: P.sign_wall('ĐẠI HỌC QUỐC GIA TP. HỒ CHÍ MINH'), 'cong truoc': lambda: P.gate_over_road(SCHOOL, 21.0), 'bien cong sau': lambda: P.gate_over_road(SCHOOL[:1], 21.0),
            'cau vuot': lambda: P.overpass(28.0), 'bien suoi tien': sign('SUỐI TIÊN\nBIÊN HÒA', 27.0, 'KHU CÔNG NGHỆ CAO\nLỐI RA 200 M'), 'bien lang dai hoc': sign('BIÊN HÒA\nĐỒNG NAI', 26.0, 'LÀNG ĐẠI HỌC\nHỒ ĐÁ'),
        },
        kinds=dict(river=dict(land=[(170, 3.0)], thicket=22)),
        skyline=[(5.2, 6.3, 1, 4, (44, 70), (70, 120), 0), (11.0, 14.0, 1, 4, (38, 52), (55, 90), 1), (34.4, 36, 1, 5, (40, 54), (75, 130), 1), (37, 42, -1, 6, (44, 78), (50, 110), 0)]),
    # From chợ Thủ Đức to the highway, along the metro, over two bridges, past the tallest tower and up the walking street.
    'thu-duc': dict(
        legs=True,
        light=dict(sun=sun(2, 15), sunCol=[3.6, 2.50, 1.50], sky=[0.60, 0.66, 0.84], fog=0xe6cfb4, fogK=0.0011, exposure=0.92),
        dome=dict(zenith=0x3f77c2, horizon=0xf1d9b6, glow=0xffb768, cover=0.45, cloud=0xffeed8, shade=0x9a9cae, seed=83, bank=dict(colour=0x565c50, towers=70, seed=4, clear=0.35)),
        **streets(
            houses=tubes(9, 411, 0.5), campus=[lambda: P.school(26, 4, 301), lambda: P.workshop_block(22, 303)],
            works=[lambda: P.factory(34, 311), lambda: P.factory(28, 312, 1, 0xc2542c, 'C5')],
            offices=[lambda: P.riverside(331, 20, 8), lambda: P.riverside(332, 16, 6)] + tubes(4, 412, 0.25, floors=(4, 7)),
            centre=[lambda: F.cafes(21.7, 5, 9), lambda: F.modern(18, 21, 7), lambda: F.colonial(17, 8, 4, None, 0xf0e9da, green=0x5a6d72)] + tubes(4, 413, 0.3, floors=(4, 7))),
        faces=[P.flats, P.slender, lambda: P.flats(244, 0xdfe4e6, 0x5a7f94)], towers=0,
        trees=[('me', 0.5), ('dau', 0.5)], woods=[('dau', 0.4), ('phuong', 0.3), ('xa-cu', 0.3)], shore=[('phuong', 0.35), ('cau', 0.35), ('me', 0.3)], quays=[(19.6, 21.4)],
        gap=13, paving='terrazzo', water='strips', pave=7.0, tint=0x98938a, lamps='lamp_modern', props=BUSY, people=0.8, cars=0.3, flags=0.2,
        left=[(0, 7.0, 'houses'), (7.0, 10.3, 'campus'), (10.3, 11.7, 'houses'), (11.7, 13.6, 'works'), (13.6, 14.75, 'river'), (14.75, 16.08, 'avenue'), (16.08, 16.95, 'river'), (16.95, 19.4, 'park'), (19.4, 20.1, 'houses'),
              (20.1, 20.9, 'river'), (20.9, 25.4, 'houses'), (25.4, 34.6, 'river'), (34.6, 37, 'houses')],
        right=[(0, 11.6, 'houses'), (11.6, 13.6, 'avenue'), (13.6, 14.75, 'river'), (14.75, 16.08, 'avenue'), (16.08, 16.95, 'river'), (16.95, 20.1, 'houses'), (20.1, 20.9, 'river'), (20.9, 37, 'houses')],
        parts=[(0, 11.3, dict(name='Võ Văn Ngân')), (11.3, 16.95, dict(name='Võ Nguyên Giáp', fence='guard', cars=0.05, people=0.5)), (16.95, 21, dict(name='Nguyễn Hữu Cảnh', houses='offices', props=CALM)),
               (21, 25, dict(houses='offices')), (25, 34.6, dict(name='Tôn Đức Thắng', houses='offices', props=CALM, trees=[('cau', 0.4), ('phuong', 0.6)])),
               (34.6, 37, dict(name='Nguyễn Huệ', houses='centre', lamps='lamp_classic', trees=[('cau', 0.6), ('me', 0.4)], gap=10, props=dict(planter=1.0, bench=0.8, parked=0.4, umbrella=0.3), people=1.3, banners=True))],
        metro=[(11.95, 16.96, 1, 10.5, [('ga thu duc', 12.17), ('ga phuoc long', 12.88), ('ga rach chiec', 14.93), ('ga thao dien', 15.80)], 150, 120)],
        marks=[('cho_thu_duc', 'left', 0.78, 8), ('mall', 'right', 4.4, 10), ('ute_main', 'left', 9.0, 52), ('city_hall', 'end', 20)],
        free=[('cong ute', 'left', 9.0, 3.0, 0, 18), ('cau ba son', 'shore', 29.3, 0)],
        giants=[('toa-81', -1, 18.35, 62, 20), ('toa-68', -1, 36.12, 92, 15)],
        gantries=[('cau vuot', 10.55, 90), ('bien sai gon', 12.55), ('bien cau', 15.45), ('bien trung tam', 18.75)],
        own={
            'ga thu duc': lambda: P.ga('THỦ ĐỨC'), 'ga phuoc long': lambda: station('PHƯỚC LONG'), 'ga rach chiec': lambda: station('RẠCH CHIẾC'), 'ga thao dien': lambda: P.ga('THẢO ĐIỀN'), 'cong ute': lambda: P.gate_over_road(SCHOOL, 21.0),
            'cau ba son': P.cau_ba_son, 'cau vuot': lambda: P.overpass(28.0), 'bien sai gon': sign('CẦU SÀI GÒN\nQUẬN 1', 28.0, 'THẢO ĐIỀN\nAN PHÚ'), 'bien cau': sign('CẦU SÀI GÒN', 28.0, 'AN PHÚ\nCÁT LÁI'),
            'bien trung tam': sign('NGUYỄN HUỆ\nBẾN BẠCH ĐẰNG', 24.0, 'THỊ NGHÈ'),
        },
        skyline=[(11.9, 13.3, -1, 5, (52, 96), (75, 130), 2), (14.6, 16.0, -1, 9, (80, 150), (36, 110), 0), (14.6, 16.0, 1, 7, (80, 140), (45, 120), 2), (17.6, 19.3, -1, 8, (110, 165), (40, 120), 0), (17.5, 19.8, 1, 6, (55, 110), (36, 90), 2),
                 (21.2, 25, 1, 5, (70, 130), (40, 100), 2), (26, 34, 1, 9, (70, 140), (34, 110), 1), (35.6, 36.6, 1, 3, (80, 130), (50, 100), 1)]),
    # From the airport through the old centre and over three canals to the starlight bridge, while the lamps go on.
    'tan-son-nhat': dict(
        legs=True, night=True,
        light=dict(sun=sun(185, 5), sunCol=[0.0, 0.0, 0.0], sky=[0.25, 0.23, 0.33], fog=0x5f5a72, fogK=0.0019, exposure=1.12),
        dome=dict(zenith=0x1c3866, horizon=0xc99a7c, glow=0xffa55c, cover=0.46, cloud=0xc9988a, shade=0x3a4260, seed=95, bank=dict(colour=0x23283a, towers=80, seed=6, clear=0.3)),
        **streets(
            houses=tubes(8, 421, 0.4, night=True), offices=[lambda: P.riverside(331, 20, 8, True), lambda: P.riverside(332, 16, 6, True)] + tubes(4, 422, 0.25, night=True, floors=(4, 7)),
            old=[lambda: F.colonial(16, 424, 3, None, 0xe9cf8c, night=True), lambda: F.villa(15, 425, True)] + tubes(3, 426, 0.6, night=True),
            crescent=[lambda: P.crescent_row(30, 234, True), lambda: P.crescent_row(24, 235, True)]),
        faces=[lambda: P.flats(night=True), lambda: P.slender(night=True), lambda: P.flats(245, 0xdfe4e6, 0x5a7f94, True)], towers=0,
        trees=[('me', 0.4), ('dau', 0.6)], woods=[('dau', 0.5), ('phuong', 0.2), ('xa-cu', 0.3)], shore=[('phuong', 0.2), ('cau', 0.4), ('me', 0.4)], quays=[(10.4, 12.5), (16.4, 19.7), (24.0, 26.4)],
        gap=13, paving='terrazzo', water='strips', pave=7.0, tint=0x8a8580, lamps='lamp_modern', props=BUSY, people=0.9, cars=0.3, flags=0.2,
        left=[(0, 1.6, 'yard'), (1.6, 3.4, 'houses'), (3.4, 8.7, 'park'), (8.7, 10.80, 'houses'), (10.80, 12.09, 'river'), (12.09, 16.80, 'houses'), (16.80, 19.28, 'river'), (19.28, 24.45, 'houses'), (24.45, 25.96, 'river'),
              (25.96, 31.84, 'avenue'), (31.84, 33.4, 'river'), (33.4, 38, 'houses')],
        right=[(0, 0.85, 'yard'), (0.85, 2.05, 'park'), (2.05, 10.80, 'houses'), (10.80, 12.09, 'river'), (12.09, 12.66, 'houses'), (12.66, 13.3, 'park'), (13.3, 16.80, 'houses'), (16.80, 19.28, 'river'), (19.28, 24.45, 'houses'),
               (24.45, 25.96, 'river'), (25.96, 31.84, 'avenue'), (31.84, 33.4, 'river'), (33.4, 34.9, 'park'), (34.9, 38, 'lake')],
        parts=[(0, 1.6, dict(props=CALM, cars=0.6, banners=True, trees=[('cau', 1.0)], gap=9)), (1.6, 3.4, dict(name='Trường Sơn', houses='offices', trees=[('cau', 0.4), ('dau', 0.6)])), (3.4, 6.4, dict(name='Trần Quốc Hoàn')),
               (6.4, 9, dict(name='Hoàng Văn Thụ')), (9, 11, dict(name='Nguyễn Văn Trỗi', houses='offices')), (11, 15.6, dict(name='Nam Kỳ Khởi Nghĩa', houses='old', gap=10)), (15.6, 19.3, dict(name='Calmette')),
               (20, 22.5, dict(name='Hoàng Diệu')), (22.5, 24.5, dict(name='Khánh Hội')), (25.9, 29.6, dict(name='Nguyễn Hữu Thọ', fence='guard', cars=0.05)),
               (29.6, 33.4, dict(name='Nguyễn Văn Linh', fence='guard', cars=0.05, trees=[('cau', 1.0)], gap=9)), (33.4, 38, dict(name='Tôn Dật Tiên', houses='crescent', lamps='lamp_classic', props=CALM, trees=[('cau', 0.7), ('phuong', 0.3)], people=1.4, banners=True))],
        marks=[('terminal', 'left', 0.56, 10), ('chua_vinh_nghiem', 'right', 12.18, 9), ('dinh_doc_lap', 'right', 12.93, 42)],
        free=[('dai kiem soat', 'right', 0.93, 58, 0, 16), ('thap vinh nghiem', 'right', 12.30, 14, 0, 9), ('cau anh sao', 'right', 37.02, 40, 0, 0)],
        gantries=[('bien ra', 0.86), ('bien quan 1', 2.7), ('bien quan 7', 24.1), ('bien phu my hung', 27.6)],
        own={
            'dai kiem soat': P.dai_kiem_soat, 'thap vinh nghiem': P.thap_vinh_nghiem, 'cau anh sao': P.cau_anh_sao, 'bien ra': sign('LỐI RA\nTRƯỜNG SƠN', 24.0, 'GA QUỐC NỘI'), 'bien quan 1': sign('TRUNG TÂM\nQUẬN 1', 25.0, 'TÂN BÌNH\nGÒ VẤP'),
            'bien quan 7': sign('CẦU KÊNH TẺ\nQUẬN 7', 22.0), 'bien phu my hung': sign('NGUYỄN VĂN LINH\nPHÚ MỸ HƯNG', 28.0, 'NHÀ BÈ\nCẦN GIỜ'),
        },
        skyline=[(1.8, 2.9, -1, 3, (40, 70), (45, 90), 2), (9.2, 10.7, 1, 4, (50, 90), (40, 90), 1), (12.3, 14.9, -1, 6, (60, 120), (45, 110), 1), (20, 24, 1, 5, (50, 90), (40, 90), 0), (26.0, 29.6, -1, 10, (70, 120), (34, 100), 0), (26.0, 29.6, 1, 8, (60, 110), (36, 110), 2),
                 (30.3, 31.7, -1, 6, (60, 110), (36, 90), 0), (30.9, 31.7, 1, 3, (60, 110), (40, 90), 2), (34, 37.5, -1, 6, (60, 95), (45, 100), 0)]),
    # The block of the Japanese quarter after dark: lanterns, paper doors, old trees, towers behind the low houses.
    'thai-van-lung': dict(
        legs=True, night=True,
        light=dict(sun=sun(160, 40), sunCol=[0.0, 0.0, 0.0], sky=[0.13, 0.14, 0.23], fog=0x2c2e48, fogK=0.0034, exposure=1.12),
        dome=dict(zenith=0x0c1734, horizon=0x434868, glow=0x9a6c5c, cover=0.42, cloud=0x545678, shade=0x1a2138, seed=131),
        **streets(
            houses=[(lambda w=w, n=n, i=i: japan.quan(w, n, 440 + i, NHAT[i])) for i, (w, n) in enumerate(
                ((4.4, 5), (5.2, 4), (4.0, 6), (5.6, 5), (4.8, 4), (6.2, 5), (4.4, 3), (5.0, 6), (4.6, 5), (5.4, 4), (4.2, 4), (5.8, 6)))] + tubes(5, 431, 0.45, night=True, floors=(4, 7)),
            campus=[lambda: F.colonial(17, 432, 2, None, 0xe3bd6a, night=True), lambda: F.colonial(14, 433, 3, None, 0xdcb25a, night=True)]),
        faces=[lambda: P.flats(night=True), lambda: P.slender(night=True, lit=0.26, dim=0.6), lambda: P.flats(246, 0xb9c4cc, 0x46606e, True)], towers=0,
        trees=[('dau', 0.6), ('me', 0.4)], woods=[('dau', 0.6), ('me', 0.4)], gap=17, paving='gach', pave=6.0, tint=0x77716a, lamps='pole',
        props=dict(parked=1.7, planter=0.9, stools=0.5, umbrella=0.2, bench=0.2, cabinet=0.25, cart=0.35), people=1.3, cars=0.35, flags=0.15,
        left=[(0, 19, 'houses')], right=[(0, 15.3, 'houses'), (15.3, 16.9, 'campus'), (16.9, 19, 'houses')],
        parts=[(0, 1.5, dict(name='Thái Văn Lung', strings='chochin')), (1.5, 3.5, dict(name='Nguyễn Siêu')), (3.5, 11.3, dict(name='Ngô Văn Năm', strings='chochin', gap=26)), (11.3, 13.5, dict(name='Lê Thánh Tôn')),
               (13.5, 15.4, dict(name='Chu Mạnh Trinh')), (15.4, 17.5, dict(name='Lý Tự Trọng')), (17.5, 19, dict(name='Thái Văn Lung', strings='chochin'))],
        marks=[('stage', 'right', 0.30, 7)], own={'chochin': japan.chochin},
        skyline=[(1.2, 3.4, 1, 6, (70, 137), (30, 90), 1), (3.6, 10.5, 1, 5, (60, 120), (36, 90), 0), (15.2, 17, 1, 5, (60, 110), (60, 110), 1), (0.4, 2.8, -1, 3, (50, 80), (40, 90), 2)]),
    # A wide avenue in the west of Hanoi on a bright morning: up one side and back down the other, over the river twice, the ring road high above.
    'tran-duy-hung': dict(
        legs=True,
        light=dict(sun=sun(48, 34), sunCol=[3.5, 2.95, 2.2], sky=[0.66, 0.76, 0.92], fog=0xd3dce2, fogK=0.0015, exposure=0.90),
        dome=dict(zenith=0x5b95d4, horizon=0xdde8ee, glow=0xfff0cc, cover=0.45, shade=0xb2b8c2, seed=141, bank=dict(colour=0x6c7674, towers=80, seed=9, clear=0.3)),
        **streets(
            houses=tubes(9, 441, 0.4, floors=(4, 7), lo=4.0, hi=5.6), campus=[lambda: P.school(26, 4, 304), lambda: P.school(22, 5, 305)],
            offices=[lambda: P.riverside(333, 20, 8), lambda: F.modern(18, 334, 6), lambda: F.modern(22, 335, 8)] + tubes(5, 442, 0.25, floors=(5, 8))),
        faces=[P.flats, P.slender, lambda: P.flats(247, 0xdfe4e6, 0x5a7f94)], towers=0,
        trees=[('sau', 0.6), ('me', 0.4)], woods=[('xa-cu', 0.5), ('sau', 0.5)], gap=12, paving='terrazzo', water='strips', pave=6.0, tint=0x98938a, lamps='lamp_modern',
        props=dict(parked=1.2, planter=0.5, stools=0.5, umbrella=0.4, cart=0.3, cabinet=0.3, bench=0.2), people=0.8, cars=0.35, flags=0.3,
        kinds=dict(
            middle=dict(verge=1, edge='hedge', land=[(40, 3.9)], busy=0.0), island=dict(verge=1, land=[(30, 3.9)], street=0.0, busy=0.0),
            flyover=dict(fronts='houses', back=15.0, below=1, edge='parapet', land=[(90, 4)], slope=1, street=0.0, busy=0.0), gap=dict(edge='parapet', land=[(40, 4)], slope=1, street=0.0, busy=0.0),
            lawn=dict(edge='hedge', deep=(4, 60, 30), land=[(90, 3.9)], slope=1, street=0.8, busy=0.5), trees=dict(edge='hedge', deep=(3, 70, 38), shrubs=12, thicket=14, land=[(110, 3.9)], slope=1, street=1.2, busy=0.6)),
        left=[(0, 2.353, 'middle'), (2.353, 2.970, 'gap'), (2.970, 3.6, 'middle'), (3.6, 5.4, 'island'), (5.4, 6.032, 'middle'), (6.032, 6.649, 'gap'), (6.649, 11.6, 'middle'), (11.6, 13.4, 'island'), (13.4, 17, 'middle')],
        right=[(0, 2.03, 'houses'), (2.03, 2.29, 'campus'), (2.29, 2.353, 'houses'), (2.353, 2.683, 'flyover'), (2.683, 2.747, 'river'), (2.747, 2.970, 'flyover'), (2.970, 6.032, 'trees'), (6.032, 6.255, 'flyover'), (6.255, 6.319, 'river'),
               (6.319, 6.649, 'flyover'), (6.649, 10.4, 'houses'), (10.4, 13.8, 'lawn'), (13.8, 17, 'houses')],
        parts=[(0, 1.0, dict(name='Trần Duy Hưng', houses='offices', banners=True)), (1.0, 2.3, dict(name='Trần Duy Hưng')), (2.3, 3.0, dict(name='Đường Láng')), (3.0, 6.0, dict(name='Nguyễn Chí Thanh', props=CALM, people=0.6)),
               (6.0, 6.7, dict(name='Đường Láng')), (6.7, 8.4, dict(name='Trần Duy Hưng')), (8.4, 10.4, dict(name='Trần Duy Hưng', houses='offices')), (10.4, 13.8, dict(name='Đại lộ Thăng Long', props=CALM, people=0.6)),
               (13.8, 17, dict(name='Trần Duy Hưng', houses='offices', banners=True))],
        marks=[('hoi_nghi', 'corner', 1, 55, 2000), ('sieu_thi', 'right', 8.78, 11)], free=[('dao hoa', 'centre', 0), ('dao hoa', 'centre', 1)],
        gantries=[('vanh dai', 14.25, 530, 17), ('cau vuot', 0.38, 100), ('bien lang', 2.12), ('bien vanh dai', 8.2)],
        own={'dao hoa': H.dao_hoa, 'vanh dai': H.vanh_dai, 'cau vuot': H.cau_vuot, 'bien lang': sign('NGUYỄN CHÍ THANH\nKIM MÃ', 23.0, 'ĐƯỜNG LÁNG\nCẦU GIẤY'), 'bien vanh dai': sign('ĐẠI LỘ THĂNG LONG\nHÒA LẠC', 23.0, 'VÀNH ĐAI 3\nNỘI BÀI')},
        skyline=[(0.05, 0.8, 1, 4, (142, 165), (45, 90), 1), (14.6, 16.9, 1, 2, (110, 150), (45, 90), 0), (0.95, 2.3, 1, 5, (60, 110), (45, 110), 0), (2.4, 2.95, 1, 3, (70, 110), (60, 120), 2), (3.0, 5.9, 1, 8, (60, 120), (75, 160), 0),
                 (6.45, 7.0, 1, 2, (92, 93), (45, 75), 1), (7.05, 10.3, 1, 8, (60, 125), (45, 120), 2), (10.6, 13.6, 1, 8, (80, 140), (150, 230), 0)]),
    # Round the great lake of Hanoi against the clock, the sun low over the water: cafés, the old dam and its pagoda, the dyke with its mosaic, the temple on the point.
    'ho-tay': dict(
        legs=True,
        light=dict(sun=sun(107, 9), sunCol=[3.4, 1.80, 0.95], sky=[0.60, 0.53, 0.66], fog=0xefab86, fogK=0.0013, exposure=0.96),
        dome=dict(zenith=0x53619a, horizon=0xf7a978, glow=0xff8f50, cover=0.5, cloud=0xffcfa8, shade=0x86708c, seed=152, bank=dict(colour=0x5a5248, towers=60, seed=11, clear=0.4)),
        **streets(
            houses=[(lambda w=w, n=n, i=i: H.ca_phe(w, n, 460 + i, H.LAKE[i])) for i, (w, n) in enumerate(((7.0, 4), (6.0, 3), (8.0, 4), (5.4, 3), (6.4, 4), (7.4, 5)))] + tubes(6, 451, 0.5, floors=(3, 6)) + [lambda: F.villa(15, 101)],
            offices=[lambda: P.riverside(336, 24, 8), lambda: F.modern(18, 338, 6), lambda: H.ca_phe(8.0, 5, 470, H.LAKE[5])] + tubes(4, 452, 0.3, floors=(4, 7)),
            campus=[lambda: F.colonial(17, 453, 2, None, 0xe4bf62), lambda: F.colonial(14, 454, 2, None, 0xe9cf8c, mansard=True)], wall=[(lambda k=k: H.gom_su(k)) for k in range(4)]),
        faces=[P.flats, P.slender, lambda: P.flats(248, 0xd9c9b4, 0x8a6a50)], towers=0,
        trees=[('phuong', 0.35), ('sau', 0.35), ('xa-cu', 0.3)], woods=[('xa-cu', 0.5), ('sau', 0.3), ('phuong', 0.2)], shore=[('phuong', 0.45), ('lieu', 0.45), ('cau', 0.1)],
        gap=13, paving='gach', water='all', pave=6.0, tint=0x8f8a80, lamps='lamp_classic', props=dict(bench=1.0, parked=0.8, cart=0.5, umbrella=0.5, stools=0.4, planter=0.4), people=0.9, cars=0.25, flags=0.15,
        kinds=dict(
            houses=dict(land=[(34, 3.0), (240, 3.85)]), park=dict(land=[(260, 3.9)]), campus=dict(land=[(260, 3.85)]),
            dyke=dict(fronts='wall', deep=(6, 40, 14), thicket=9, land=[(260, 3.8)], busy=0.5), pond=dict(edge='balustrade', wet=1, land=[(420, 3.0)], tone=0x3a4f3a)),
        left=[(0, 57, 'lake')],
        right=[(0, 6.9, 'houses'), (6.9, 8.3, 'campus'), (8.3, 10.0, 'houses'), (10.0, 13.0, 'lake'), (13.0, 14.1, 'houses'), (14.1, 16.0, 'dyke'), (16.0, 22.2, 'houses'), (22.2, 25.9, 'pond'), (25.9, 31.0, 'houses'), (31.0, 36.0, 'park'),
               (36.0, 38.0, 'houses'), (38.0, 42.0, 'park'), (42.0, 57, 'houses')],
        parts=[(0, 4.0, dict(name='Trích Sài')), (4.0, 9.0, dict(name='Nguyễn Đình Thi')), (9.0, 13.4, dict(name='Thanh Niên', trees=[('phuong', 0.6), ('sau', 0.4)], gap=10)), (13.4, 16.0, dict(name='Nghi Tàm')),
               (16.0, 20.0, dict(name='Từ Hoa', houses='offices')), (20.0, 25.9, dict(name='Quảng An')), (25.9, 30.0, dict(name='Quảng Khánh')), (30.0, 37.5, dict(name='Quảng Bá')), (37.5, 43.5, dict(name='Nhật Chiêu')),
               (43.5, 51.5, dict(name='Vệ Hồ')), (51.5, 57, dict(name='Trích Sài'))],
        marks=[('quan_thanh', 'corner', 1, 9), ('phu_tay_ho', 'right', 20.70, 5), ('cho_hoa', 'right', 18.35, 6)],
        free=[('tran_quoc', 'in', 12.35, 44), ('vong quay', 'right', 39.5, 34, 0, 28), ('cau nhat tan', 'right', 34.6, 470, 12, 0)]
        + [('nha noi', 'in', x, 47, 0) for x in (14.42, 14.60, 14.78, 14.96)] + [('sen', 'off', 22.28 + 0.165 * i, 7 + 9.0 * (i * 3 % 5), 37 * i) for i in range(22)] + [('sen', 'off', 24.0 + 0.4 * i, 26 + 11.0 * (i * 2 % 3), 53 * i) for i in range(5)] + [('sen', 'in', 20.1 + 0.09 * i, 7 + 9 * (i % 2), 50 * i) for i in range(9)]
        + [('swan', 'in', 11.0 + 0.17 * i, 9 + 5 * (i * 7 % 5)) for i in range(6)] + [('swan', 'off', 10.3 + 0.35 * i, 14 + 9 * (i * 3 % 4)) for i in range(7)] + [('swan', 'in', 38.2 + 0.3 * i, 12 + 8 * (i * 3 % 4)) for i in range(6)],
        giants=[('toa-65', 1, 5.0, 240, 12)], gantries=[],
        own={'vong quay': H.vong_quay, 'nha noi': H.nha_noi, 'cau nhat tan': H.nhat_tan, 'sen': H.sen},
        skyline=[(0.2, 4, 1, 4, (50, 90), (60, 130), 0), (13.2, 14.2, 1, 2, (45, 70), (50, 90), 2), (16.0, 19.6, 1, 5, (45, 75), (40, 90), 2), (30, 37, 1, 5, (60, 100), (110, 200), 0), (42.5, 56.8, 1, 15, (55, 115), (55, 140), 0)]),
}
