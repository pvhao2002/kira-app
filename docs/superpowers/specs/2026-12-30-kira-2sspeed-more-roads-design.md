# kira-2sspeed: four more roads, and the hills they need

The owner asked for four more roads after the sixteen: the Hà Giang loop (Yên Minh, Lô Lô Chải, Đồng Văn, Mèo Vạc, Du Già), THPT Xuân Lộc to núi
Chứa Chan, UIT to KTX B to KTX A, and the climb of đèo Prenn. They must feel like the real places: order and direction of the bends, what lies on
which side, water, bridges, heights.

## The roads

| id | name | kind | real | in the game | scale |
| --- | --- | --- | --- | --- | --- |
| 16 `ha-giang` | Vòng Hà Giang | loop, `laps: 1` | 321 km | 5.3 km | a digest, see below |
| 17 `chua-chan` | Xuân Lộc – Chứa Chan | open | 10.4 km | 4.9 km | bends 0.62, long straights squeezed; heights 0.5 |
| 18 `uit` | UIT – KTX B – KTX A | open | 6.7 km | 5.0 km | about 0.75 |
| 19 `prenn` | Đèo Prenn | open | 8.0 km | 5.3 km | 0.68 in every direction, so slopes are the real ones (5 %) |

Measured on Overture Maps (OpenStreetMap) and open terrain data. The game gets only paths and heights typed into `sim/maps.ts`; hills are shaped by
our own code. Three roads are the measured line made of arcs; 321 km cannot be scaled to five, so the Hà Giang loop keeps the order of the places and one typical
group of bends of each: city and Km 0, the four hairpins of Bắc Sum, Cổng Trời Quản Bạ and the twin hills, Cán Tỷ bridge, the pines of Yên Minh, Thẩm Mã and
Chín Khoanh, Lũng Cú's flag hill with Lô Lô Chải, the old quarter of Đồng Văn, Mã Pí Lèng with the Nho Quế far below on the left, Mèo Vạc, Mậu Duệ, Du Già with
its terraces, and back over the Lô river.

## The hills

So far land is flat. A map whose plan has `hills` gets its land from `art/hills.py`:

- Every kind of roadside has a `rise`: how the land goes up or down with the distance from the pavement. Between parts of the road (hairpins) heights are
  blended by distance, so every leg lies on its own bench. Beyond that: noise for ridges, and named peaks (Chứa Chan, núi đôi, the flag hill, karst cones).
- Two meshes: strips beside the road (four metres long, out to about 32 m) and a net of triangles for the rest, finer near the road, a little lower under the strips.
- Per corner: colour, rock, terrace, sunlight, skylight. The game draws them with one new material: grass and soil, rock where it is steep, terraces as steps along
  lines of equal height, haze.
- `Street.level` returns that surface, so that houses, trees and rocks stand on it. The rest of the game (sim, camera, crowd) does not change.
- Water lies where a plan puts a `pool`: a level sheet with its own height and colour.
- Mountains beyond the net are painted on the sky.

New things to stand there: pines, karst rocks, guard rails with yellow and black posts, stone fences, earthen houses, stilt houses, the flag tower, Km 0, a waterfall, a cable car, the two schools.

## Rulings

- Ruling: one lap of the Hà Giang loop is the race (`laps: 1`), as on Hồ Tây; the other three are driven once. Cost if wrong: one number each side.
- Ruling: all four go to the group "Đường dài". Its title says long roads, not cities. Cost: a new group in the picker.
- Ruling: UIT goes home by Hải Thượng Lãn Ông and Lê Quý Đôn instead of turning round on Nguyễn Du. It is a real way from KTX B to KTX A, and no road runs over itself. Cost: one path.
- Ruling: the road to Chứa Chan ends at the cable car's valley station, where the measured road ends. Cost: a longer path.
- Ruling: terrain data is not shipped (rule of the module: nothing downloaded goes into the game).
- Ruling: signs of schools, passes and places are real names; shops stay invented.
- The budgets of `AGENTS.override.md` hold for these maps too: 150 calls and 450k triangles at the start line, 90 and 300k in the middle of a lap, 2.6 MB a road.
- No approval stop: the owner's standing order for this module is not to stop for questions.
