# kira-2sspeed: more real roads, real people beside them, three real routes

Owner's order (2026-12-25, verbatim, "Map 1–3" are the owner's names):

> improve lại đồ họa đường đua, nhân vật xung quanh đường đua cho chân thật hơn nha. Ngoài ra tao muốn có thêm các map sau:
>
> * Map 1: Xuất phát từ trường đại học UTE đi xuống suối tiên rồi vòng qua làng đại học rồi đi qua hồ đá rồi quay lại về UTE.
> * Map 2: Xuất phát từ Thủ đức đi lên phố đi bộ Nguyễn Huệ
> * Map 3: Xuất phát từ sân bay tân sơn nhất qua Quận 7.
>
> 3 map này phải thật chân thật, nếu đang làm mà chuẩn bị hết token thì phải làm sao cho next reset hiểu được và tự động thực
> hiện khi được reset token

The owner asked not to be asked back. Every choice below that they did not make is marked **Ruling** and is repeated in the
closing message.

## What is wrong today

Seen from the driver's seat on Nguyễn Huệ: the asphalt is one bare even surface with nothing but lane lines; pavements are plain
and empty; people are flat pictures that stand still, turn into thin coloured lines when seen from the side, and look like
mannequins without faces; the only vehicles beside the road are scooters.

## Goals

1. Road, kerb and pavement look used and Vietnamese on **all** maps.
2. People beside the road look like people: faces, hair, real clothes, all ages and trades; they move; no angle shows them as a line.
3. Three new maps that someone who lives there recognises street by street.
4. Work goes on after a token reset: progress log in the repo (`plans/2026-12-25-kira-2sspeed-roads-progress.md`), one commit and
   push per part.

Not goals: moving traffic one can crash into, pedestrians on the road, changing how cars drive, shops with real brands, statues
of real people.

## Approaches

- **Scale.** (a) true length, 13–15 km a run, five minutes, three times the files; (b) real bends in their real order, angle and
  direction, straights shortened. **Ruling: (b)**, about 1 : 2.5, 5–5.5 km, two minutes. Costs if wrong: longer straights in
  `maps.ts` and one more build of the map.
- **One-way routes** ("từ … lên", "từ … qua"). (a) a loop that comes back somewhere; (b) a road with two ends. **Ruling: (b)**,
  start at one end, finish at the other, always one run. Costs if wrong: little, the loop code stays as it is.
- **People.** (a) light 3D figures near the road; (b) pictures from several sides and in several poses, made from full figures.
  **Ruling: (b)**: two triangles each, so crowds can be dense, and the figures behind the pictures can be as fine as Alex and
  Elena. A person is never nearer than about 8 m for longer than half a second. Costs if wrong: figures could be made from the
  same models later.
- **Road.** Everything that lies on the asphalt (patches, manholes, arrows, stop lines, stains) as flat quads on the road from
  one picture, one draw call, placed by the browser from the track; the asphalt, gutter, kerb and slabs in the ground shader.
  No street has to be built again for that.
- **Map data.** Course, order of places, sides and tall buildings come from open map data (Overture Maps release 2026-12-16.0;
  roads and buildings © OpenStreetMap contributors, ODbL). **Ruling:** the game contains only what was drawn after them, the
  numbers below and a list of tall buildings; credit in the README files and on the settings page. This is a second exception to
  "nothing downloaded" and is written into the module rules.

## The three routes

Headings in compass degrees; L/R are the real changes of direction. Order and sides are real.

### 10 `ute` "UTE – Suối Tiên – Hồ Đá", loop, about 5.3 km (13 km real), 1 lap by default

| # | Where | Heading | Beside the road (left / right) |
| --- | --- | --- | --- |
| 1 | Start in the campus, before the central building | 276 | lawn, trees / central building 118 m long |
| 2 | L90 out of the main gate | 186 | hostel C, workshops / lawn |
| 3 | L90 Võ Văn Ngân | 95 | campus fence / town houses |
| 4 | L36 ngã tư Thủ Đức: flyover, metro overhead | 59 | |
| 5 | Xa lộ Hà Nội, 1.2 km straight | 59 | metro viaduct with stations Khu Công nghệ cao, Đại học Quốc gia / hi-tech park, factories; Suối Cái bridge after 40 % |
| 6 | Suối Tiên | 59 | metro / the park's gate with dragons, palms |
| 7 | L23 | 36 | metro / cemetery hill, trees |
| 8 | L77 under the viaduct, L20: Đại lộ Đại học | 299 | university buildings / trees, flags |
| 9 | R30 L65 R76 round Quảng trường Sáng tạo | 338 | round Nhà Văn hóa Sinh viên / ĐH Quốc tế, hostels A |
| 10 | William Shakespeare L17 R12 L47 R48 | 334 | trees, forest |
| 11 | L78 Nguyễn Du, R12, L4, R47: **between the quarry lakes** | 256–315 | Hồ Đá 05, 06 / Hồ Đá 01, 07: turquoise water, cliffs |
| 12 | L81 Mạc Đĩnh Chi, L42 R19 Trần Đại Nghĩa | 211 | stream, trees, ĐH Kinh tế – Luật / hostels B |
| 13 | L102 Quốc lộ 1 | 109 | houses, yards / same |
| 14 | R87 R13 Lê Văn Chí, R31 | 208, 239 | town houses |
| 15 | L90 round the campus, R127 through its side gate | 149, 276 | hi-tech park fence / campus |

### 11 `thu-duc` "Thủ Đức – Nguyễn Huệ", one way, about 5 km (15 km real)

Võ Văn Ngân from chợ Thủ Đức (heading 113, L17 L16 R19 R21 L22, UTE gate on the left) → R112 ngã tư Thủ Đức → Võ Nguyên Giáp 210,
metro on the **right** (stations Thủ Đức, Bình Thái, Phước Long, Rạch Chiếc) → L20 cầu Rạch Chiếc → R70 → 260 past the towers of
An Phú and Thảo Điền → cầu Sài Gòn (81-storey tower ahead on the left) → L79 Nguyễn Hữu Cảnh 180, tower and park on the left →
R96 cầu Văn Thánh 2 → L74 → R18 → L84 Tôn Đức Thắng, river and cầu Ba Son on the left → R19 R40 → L15 R28 công trường Mê Linh → R105
phố đi bộ Nguyễn Huệ 313, city hall at the end.

### 12 `tan-son-nhat` "Tân Sơn Nhất – Quận 7", one way, about 5.2 km (14.5 km real)

In front of the international terminal (heading 70, terminal on the left) → R116 Trường Sơn 186 → R16 R21 Trần Quốc Hoàn, công viên
Hoàng Văn Thụ on the left → L126 Hoàng Văn Thụ → R24 Nguyễn Văn Trỗi 121 → R12 cầu Công Lý over the canal → Nam Kỳ Khởi Nghĩa 133: chùa
Vĩnh Nghiêm, Dinh Độc Lập on the right → R24 157 → R72 L87 cầu Calmette → R106 Hoàng Diệu → L91 Khánh Hội → R32 cầu Kênh Tẻ → R15
Nguyễn Hữu Thọ 190 → L17 L84 Nguyễn Văn Linh 89, Phú Mỹ Hưng → L24 bridge → R85 R60 round hồ Bán Nguyệt, cầu Ánh Sao on the right,
the Crescent on the left.

Light: 10 clear morning, 11 late afternoon towards the sun, 12 early evening, lamps on. **Ruling.**

Landmarks are drawn by code from footprints, heights and general knowledge; no photo could be opened from here. **Ruling:** simplified;
place names yes, shop names and logos no. Costs if wrong: corrections by the owner, building by building.

### Three more, asked for on the same day

> Update thêm các map sau: Đường thái văn lung quận 1 HCM · Đường trần duy hưng HN · Hồ tây HN

They come last in `MAPS` (13, 14, 15), stand in the groups Sài Gòn and Hà Nội, and are loops. Roads and buildings were measured in the same map
data as the three routes.

| Map | Road in the game | What makes the place |
|---|---|---|
| 13 `thai-van-lung`, night, 2 laps of 1.4 km, scale 1.36 | Thái Văn Lung – Nguyễn Siêu – Ngô Văn Năm – Lê Thánh Tôn – Chu Mạnh Trinh – Lý Tự Trọng, against the clock | The Japanese quarter: narrow eating houses with paper doors, short curtains, red lanterns and boards written downwards; old dầu trees and a tangle of cables; the low white theatre; the yellow hospital behind its fence on Lý Tự Trọng; towers behind the low houses |
| 14 `tran-duy-hung`, bright morning, 2 laps of 2.4 km, scale 0.6 | Both carriageways, 36 m apart, joined by a U-turn at either end | Wide avenue with a green middle; flyover over Đường Láng and the river Tô Lịch; the flyover of Nguyễn Chánh – Hoàng Minh Giám and the third ring road overhead; the convention centre with its wave roof beyond the south-west end; pairs of towers, a hypermarket |
| 15 `ho-tay`, sunset, 1 lap of 4.9 km, scale 0.3 | Trích Sài – Nguyễn Đình Thi – Thanh Niên – Nghi Tàm – Từ Hoa – Quảng An – Quảng Khánh – Quảng Bá – Nhật Chiêu – Vệ Hồ, against the clock, the lake always on the left | Cafés with open terraces; Quán Thánh gate; the dam between two lakes with Trấn Quốc and the swan boats; the ceramic mosaic on the dyke; pavilions standing in the water; the flower market; Phủ Tây Hồ on the point; lotus ponds; the big wheel; Nhật Tân bridge with its five pylons in the haze |

The U-turns of map 14 are a simplification: the real avenue ends in two large junctions. Japanese signs carry everyday words (sushi, udon, tea …),
no names of real houses; the mosaic is a pattern of our own in the manner of the real wall.

## Rules of one-way roads

- `MapDef.open: true`; a path without `*`. `Track` gets `open`, `start` and `span`: metres from its first sample to the start line and
  from there to the finish. Loops: 0 and their length. `progress = (s − start) / span` for both.
- 45 m of road behind the start line, 190 m behind the finish; both ends are walls. Everyone brakes by themselves after the
  finish and stands before the end.
- One run whatever number of laps is asked for: the client hides the number, the server counts 1. Drawn by lot, `ute` counts one
  lap, too.
- The mini map draws an open line with a start and a finish mark; texts say "một chặng, 5,0 km" in place of laps.

## Budgets

As before (150 calls, 450k triangles at the start line, 90 and 300k for the median, 2 ms). New: a street of 5 km may weigh 2.6 MB
(three times the road of the others), the ten old ones stay below 1.5 MB. The picture of the crowd is one file for all maps,
≤ 700 KB.
