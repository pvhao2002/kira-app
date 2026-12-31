# kira-2sspeed: bảy tay đua mới, sổ tiến độ

Nhánh: `claude/eloquent-volta-vug9h9`. Merge vào `master` chỉ khi chủ repo bảo.

## Chủ repo yêu cầu (nguyên văn)

> xài mấy cái còn lại đi, phần nào thiếu thì m suy diễn thêm để thêm vô

> Ở phần chọn map và chọn nhân vật tao nghĩ m nên thiết kế thanh scroll hay pre next để tiện lợi cho việc chọn lựa

> để tiện lợi thì có thể dùng bàn phím để lựa chọn menu rồi bấm enter ko, đỡ phải dùng chuột

## Đã chọn

- Bảy mẫu còn lại trong `glb` không có xương và chỉ có một dáng; vài mẫu bị rách, cụt chân hoặc tay dính vào tóc. Giữ thân của mẫu
  thì ngồi, đi, nhảy đều lòi vết rách. Vì vậy chỉ lấy đầu, tóc và cổ, đặt lên thân tự do sẵn có của game (`people.py`), rồi may quần
  áo theo bộ đồ gốc (`art/graft.py`).
- Dáng đứng, đi, nhảy dùng chung với Elena. Quần áo bình thường; người đi biển mặc đồ bơi một mảnh, khoác sơ mi hoa.
- Mắt của bảy mẫu vẽ liền trên da, không có mí, nên không chớp.
- `15__dancer_wse.glb` để ngoài.
- Tải trước chỉ lấy tay đua của người chơi: mười một người trên sáu xe ở bản nét là khoảng 4 MB mà một cuộc đua dùng nhiều nhất tám.

| Tên | `WHO` | Mẫu |
|---|---|---|
| Vy | `nem` | 36_ yu i nem wse |
| Mia | `singer` | 38_ singing wse girl |
| Na | `bather` | 35_ pantai girl party wse |
| Lily | `model` | Character People Girl 001 |
| Thu | `chair` | Beautiful girl sitting on a chair |
| Ruby | `red` | red sexy girl |
| Yuki | `japan` | Japan Women in swimwear |

## Làm lại một người

`python guests.py <who> --again`, `python gait.py <who>`, `python build_vehicles.py`, rồi `node e2e/portraits.mjs`.
