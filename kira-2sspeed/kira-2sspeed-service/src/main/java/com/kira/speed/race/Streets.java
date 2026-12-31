package com.kira.speed.race;

import java.util.List;

/**
 * What the service has to know about the maps of {@code src/sim/maps.ts} in the client, in the same order. The client's
 * {@code maps.test.ts} compares the two.
 */
public final class Streets {
    /**
     * @param laps   usual number of laps
     * @param metres from the start to the finish, or once round
     * @param oneWay has a start and a finish of its own and is driven once
     */
    public record Street(String id, String name, int laps, int metres, boolean oneWay) {
        /** A loop as long as a whole race. */
        boolean loop() {
            return laps == 1 && !oneWay;
        }
    }

    public static final List<Street> ALL = List.of(
            new Street("nguyen-hue", "Nguyễn Huệ", 2, 1332, false),
            new Street("dong-khoi", "Đồng Khởi", 2, 1697, false),
            new Street("ben-thanh", "Lê Lợi", 2, 1369, false),
            new Street("bui-vien", "Bùi Viện", 2, 1288, false),
            new Street("bach-dang", "Bến Bạch Đằng", 2, 1846, false),
            new Street("ho-guom", "Hồ Gươm", 2, 1667, false),
            new Street("pho-co", "Hàng Đào", 2, 1548, false),
            new Street("trang-tien", "Tràng Tiền", 2, 1583, false),
            new Street("thanh-nien", "Thanh Niên", 2, 2314, false),
            new Street("phan-dinh-phung", "Phan Đình Phùng", 2, 1482, false),
            new Street("ute", "UTE – Hồ Đá", 1, 5394, false),
            new Street("thu-duc", "Thủ Đức – Nguyễn Huệ", 1, 4767, true),
            new Street("tan-son-nhat", "Tân Sơn Nhất – Quận 7", 1, 5174, true),
            new Street("thai-van-lung", "Thái Văn Lung", 2, 1434, false),
            new Street("tran-duy-hung", "Trần Duy Hưng", 2, 2394, false),
            new Street("ho-tay", "Hồ Tây", 1, 4854, false),
            new Street("ha-giang", "Vòng Hà Giang", 1, 5141, false),
            new Street("chua-chan", "Xuân Lộc – Chứa Chan", 1, 4636, true),
            new Street("uit", "UIT – KTX B – KTX A", 1, 4713, true),
            new Street("prenn", "Đèo Prenn", 1, 5006, true),
            new Street("lang-dai-hoc", "Làng Đại học", 1, 5262, false),
            new Street("ben-thanh-ba-son", "Bến Thành – Ba Son", 1, 3005, true));

    private Streets() {
    }

    public static boolean has(int map) {
        return map >= 0 && map < ALL.size();
    }
}
