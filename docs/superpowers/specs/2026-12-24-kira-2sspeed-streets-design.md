# kira-2sspeed — ten real streets, six vehicles, a man or a woman at the wheel

Date: 2026-12-24 · Status: approved by the owner in chat ("Duyệt, làm tới xong", "Bỏ, chỉ để 10 phố thật",
"Merge và deploy luôn"). Builds on `2026-12-24-kira-2sspeed-design.md` and replaces its maps, cars, looks and budgets.

## Intent

The first version drove well and looked like a toy. The owner wants to race through streets he knows, on the vehicles
people really dream of there, and wants it to look as real as a phone or laptop can draw it without stuttering.

## What the owner asked for

1. All vehicles start **side by side on one line**.
2. Vehicles of these kinds: two everyday scooters, a big premium scooter, a sports saloon, a grand limousine, a
   supercar. He named them after existing brands. **The designs here are our own** (Sen 110, Lốc 155, Hạ Long 160, Thăng
   Long, Cửu Long, Bão 12): the real designs and badges belong to their makers and this site is public.
3. Ten famous streets, five in Saigon and five in Hanoi. The five invented maps go.
4. Better people, vehicles and maps, as real as possible.
5. The player chooses **Nam or Nữ**.
6. Added on the way: a **steering wheel** and a **mini map** on the race screen.
7. Added on the way, a new **way through the game**: "chọn đua | shopping -> vô room, đợi các thành viên sẵn sàng -> chọn
   map hoặc map ngẫu nhiên, rồi bắt đầu -> màn hình đợi load (các nhân vật nhảy dance với nhau tầm 5s) -> rồi mới màn hình
   map để đua".

## Goals and limits

- Reads as "a good 3D mobile game", not as a photograph. The street must be recognisable to someone who knows it: its
  trees, its kind of houses, its landmark at the end of the view, its time of day.
- A race loads in a few seconds: a street is at most 1 MB, plus 1 MB that all streets share, plus the vehicles.
- 60 FPS stays the aim. Everything expensive is worked out beforehand and stored in pictures.
- Not a map: the streets are closed into a loop of 1.3–2.3 km that never existed, shop names are invented.
- No brands, no logos, no real shops, no models or photos of unclear origin.

## Approaches

- **A. Art as code, worked out offline in Blender** — chosen. `kira-2sspeed/art/` holds Python that shapes vehicles,
  people, house fronts, trees and landmarks, photographs the fronts into one picture per street, and stores the light
  that falls on the road. The game only shows the result. Everything is ours, small, and can be rebuilt.
- **B. Light and shadows computed in the game** (shadow maps, screen-space effects): no baking step, but costs most of the
  frame on a phone and still looks worse than baked light.
- **C. Bought or downloaded models and photo textures**: fastest to good looks, but 20–100 MB, licences to track, and
  nobody sells these ten streets.

## Design

### The way through the game

| Screen | What happens |
|---|---|
| Menu | Two choices on a road gantry: **Đua** and **Shopping**. Settings behind a gear. |
| Room | The eight stand in the workshop with name tags. Alone, seven computer drivers get ready within about two seconds. "Mời bạn" opens an online room and shares its link; "Phòng khác" takes a code or finds strangers. As soon as a second person is there, the computer drivers leave. |
| Map | The host goes on when everyone is ready (or after 20 s, so nobody can block a room). Five streets per city and **Ngẫu nhiên**, which is what starts selected; laps; how good the computer drivers are. Guests see the choice in the room. |
| Dance | All drivers dance together for at least five seconds while the street loads; the sign says which street it is. A tap ends the dance once everything is loaded. |
| Race | As before. "Về phòng" leads back to the same room. |

- One room for both cases: `Party` (`src/party.ts`) turns the own profile, the online room if there is one, and the clock
  into what the room page shows. Racing alone needs no server.
- A random map is `-1` on the wire. The server draws the street when the race starts, never the same one twice in a row,
  so all players load the same one.
- The server waits up to 25 s for slow loaders (12 s before): streets are bigger now and the dance hides the wait.
- Dancers: `art/dancers.py` writes one skinned body per sex with 20 joints and four acts (standing, standing coolly,
  ready, dancing at 120 beats a minute). The dance tune is synthesised in `sound.ts` like every other sound.

### Rules of the race

- `gridSpot`: one row, 2.7 m apart, front wheels behind the line. The player stands in the middle; every kind of
  vehicle takes part in a solo race. Road at the line at least 20.4 m wide.
- A map has a city and a road whose width changes along the lap (`widths`), so narrow old streets and boulevards are
  both possible.
- Bumping and brushing along walls follow the size of the vehicle: a scooter is not a car.
- A look has seven numbers now: `[xe, sơn, khói, lửa, đèn gầm, áo mũ, người lái]`. The save key is `kira-2sspeed:v2`, because
  cars and maps are new; coins and names of the first day are not carried over.

### Streets

Saigon: Nguyễn Huệ (late afternoon), Đồng Khởi (morning, under tall trees), Lê Lợi with Bến Thành market (noon), Bùi Viện
(night), Bến Bạch Đằng with the bridge (sunset). Hanoi: Hồ Gươm (soft grey light), Phố cổ (dusk, lanterns), Tràng Tiền
(autumn afternoon), đường Thanh Niên between the two lakes (sunrise), Phan Đình Phùng (falling leaves).

### How a street is stored

| File | What |
|---|---|
| `<id>.bin` | house shapes, where everything stands, how much sun and sky reaches it |
| `<id>.fronts.webp` | all house fronts, rendered straight on; alpha says what is glass, what glows |
| `<id>.marks.webp` | the landmarks, same idea |
| `<id>.light.webp` | light on road and pavement, the lap cut into six rows |
| `<id>.sky.webp`, `<id>.walls.webp` | what paint and wet road mirror |
| `kit.bin`, `cutouts.webp`, `ground.webp` | shared: street furniture, leaves and people, asphalt and paving |

The game joins them into 60 m pieces per material, so a street takes a few dozen draw calls. Shadows of the vehicles are
drawn from above into one small picture that the road reads.

### Vehicles and people

Two levels of detail per vehicle. Material and moving part are stored per corner, so paint, clothes and helmet change
without new files, and wheels, handlebars, steering wheel, rider and head move. Scooters lean into bends. Riders sit in a
real pose with simulated cloth (body from MakeHuman, CC0), always with a helmet.

### Race screen

Steering wheel bottom left (a handlebar on scooters). It turns with the front wheels. On touch it is the control: the
further the thumb is from its middle, the more it turns. The mini map is a small guide sign top right with the road, the
start line, the others as dots and the player as an arrow.

## Budgets

See `kira-2sspeed/AGENTS.override.md`; measured values are in the pull request.

## Testing

- Rules: every street closes, never touches itself, can be lapped by the test driver, starts on a straight wide enough
  for the row; steering by wheel equals steering by key at full lock.
- Room: who is host, when everyone is ready, computer drivers coming and going, a random map that never repeats.
- Files: every `.bin` unpacks, has unit normals, the vehicles have both riders and stand on the road.
- In a real browser: alone from the name to the result and back to the room; two players from the link to the same result.
- Looks: screenshots of every street and vehicle, looked at by eye; frame cost measured on every street.
