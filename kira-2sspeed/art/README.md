# Art scripts

Everything the player sees is made here and written to `../kira-2sspeed-ui/src/art`. The files are kept in the repository,
so playing, testing and deploying need none of this. Run it only to change how something looks.

## Set up

Linux x86-64, Python 3.13, Node, git. No graphics card needed.

```bash
./setup.sh                        # Python packages with Blender, the body, sign fonts, the twenty-two roads: about 2 GB in .tools
source .tools/venv/bin/activate
```

## Make something

| Command | Writes | On two cores |
|---|---|---|
| `python build_vehicles.py [sen loc ha-long thang-long cuu-long bao] [who ...]` | `vehicles/<name>.{hi,lo}.bin`; and `vehicles/<name>.<person>.{hi,lo}.bin`, one for each driver, and `people/own.json`; with a `who` only that driver and not the vehicles; run `python guests.py` before, everybody rides in what that made | 1 min each |
| `python traffic.py` | `vehicles/traffic.bin`: everybody in the rush hour, light, colours in the corners | 100 s |
| `python street.py <map id>` | `streets/<map id>.*` | 4–10 min, 1–2 min when its house fronts are known; a road of five kilometres takes about twice that |
| `python street.py <map id> quick` | the same, coarser | about half of that |
| `python street.py <map id> sky` | only `streets/<map id>.sky.webp` | 10 s |
| `python street.py kit` | `streets/kit.bin`: furniture, trees, and where to find what in `roadmarks.webp`; run it after changing `CELLS` in `roadmarks.py` | 15 s |
| `python surface.py [names]` | `streets/asphalt.webp`, `land.webp`, `wear.webp`, `paving-*.webp`: what the ground is made of | 30 s |
| `python roadmarks.py` | `streets/roadmarks.webp`: painted marks, iron, patches, stains, shadows | 20 s |
| `python cutouts.py` | `streets/cutouts.webp`: leaves, and what runs along a road for miles (crowd barrier, guard rail, school fence, hedge, wild growth, bridge railing); then `street.py kit` | 5 min |
| `python crowd.py` | `streets/crowd.webp`, `crowd.relief.webp`: the people beside the road, each from three sides | 13 min |
| `python garage.py [quick]` | `garage/room.webp`, `garage/dome.webp` | 10 min |
| `python guests.py [nam nu khoa akari nem singer bather model chair red japan]` | `people/<name>.bin`, `.webp` (colours), `.relief.webp` (folds and shade) of the drivers, out of the models in `../glb` (Git LFS) | 3–4 min each |
| `python walkers.py [name ...] [--again]` | `people/street.bin`, `.webp`, `.relief.webp`: the people of `crowd.py` in full 3D, for those who go on foot | 1 min each |
| `python gait.py [name ...]` | `people/<name>.walk.bin`: how the drivers walk, run and jump | 10 s each |
| `python still.py [name ...] [--again]` | `people/still.*`: who always stands at one place, out of the models in `../glb` | 1 min each |
| `python near.py [id ...]` | `streets/<id>.near.webp`, `.near.bin`: the ground floors of a street three times as sharp, with the shops furnished (`inside.py`); after `street.py <id>` | 2–4 min each |
| `python kit_near.py` | `streets/kit.near.bin`: stools, benches, scooters and trunks for whoever stands next to them | 10 s |
| `python guests.py <name> --again [--quick]` | the same, reading the model anew; quick for a look | 1 min quick |

After changing a road in `sim/maps.ts`: `npx tsx tracks.ts > .tools/tracks.json`, then `street.py` for that map.
House fronts are remembered in `.tools/cache`, so moving trees or landmarks does not photograph them again.

## What is where

| File | Holds |
|---|---|
| `shape.py` | the modelling kit: solids from formulas, tubes, lathes, cutting and painting along formulas, simplifying |
| `scooters.py`, `cars.py`, `palette.py` | the six vehicles and their materials |
| `people.py` | riders, drivers and bystanders: body, pose, helmet, seats and steering wheels |
| `guests.py` | the drivers: takes a model with bones of its own, puts it on our 20 joints, makes the light one and its pictures, lets it stand, get ready and dance, bends it into the seat of a vehicle; `GUESTS` says who is made of what |
| `whole.py`, `rig.py` | the seven drivers whose models had no bones and only one pose: what each needs so that it can stand, drive and walk in its own clothes (limbs cut loose, bags and hats taken away, what they hid made up); a skeleton for such a model. `RECIPES` of `whole.py` says how |
| `graft.py` | cuts and joins those models and makes the light ones. Their eyes are painted on the skin, so they do not blink |
| `dancers.py` | the 20 joints of a person on foot, how they stand, get ready and dance |
| `figures.py` | puts such a person together in full detail and makes the light model of up to 13,000 triangles, for the vehicles with the panels of her suit cut out |
| `face.py` | two builds and two invented faces, his like a real one, hers half way to a drawing: the free body bent into shape, skin, lips, brows, eyes and make-up painted |
| `hair.py` | strips of hair combed over the skull or hung along lines, and the picture of strands on them |
| `outfit.py` | his shirt with rolled sleeves, load vest, belt with pouches, cargo trousers, knee pads, gloves and laced boots, her racing suit, black top, belt, gloves and boots: cut, then left to fall in Blender's cloth simulation |
| `paint.py` | what is painted on them: weave, webbing, seams and dirt, the panels, cord and badges of her suit; alpha says what takes the colours of the shop |
| `bake.py` | takes the picture of the detailed person for the light one: colour, folds, how open each spot is |
| `facades.py`, `signs.py`, `atlas.py` | house fronts, their shop signs, and the picture taken of them |
| `landmarks.py` | the buildings people know, as fronts |
| `relief.py` | cuts fronts out along their roofs and gives them depth |
| `places.py` | the landmarks of the three long roads: university, theme park gate, market, airport, palace, pagoda, towers, bridges, metro stations |
| `japan.py`, `hanoi.py` | the eating houses and lanterns round Thái Văn Lung; what stands along Trần Duy Hưng and round Hồ Tây: convention centre, ring road, mosaic wall, temple gates, cafés, big wheel, lotus |
| `hagiang.py`, `dongnai.py`, `dalat.py` | what stands along the Hà Giang loop, between Xuân Lộc and the mountain of Chứa Chan, and on the pass of Prenn; UIT and the dormitories are in `places.py` |
| `ba_son.py` | from Bến Thành market over Nguyễn Huệ to the Ba Son bridge: its houses, lotus lamps, fountains, the pier, the bridge and the plan |
| `langdaihoc.py`, `vendors.py` | the university village: its schools, gates, playing fields and plan; food carts, tents of the night market, benches, bicycles |
| `wild.py` | rocks, quarry walls and banks |
| `hills.py` | the shape of the land of a road through mountains: slopes, terraces, cliffs, valleys, single peaks, rivers; `src/view/hills.ts` paints it |
| `props.py`, `roadside.py` | street furniture and free-standing landmarks; vehicles at the kerb, traffic lights, road signs, bus stops, flags, the elevated metro, arches over the road |
| `trees.py`, `cutouts.py` | trees; leaves and long strips as flat pictures |
| `folk.py`, `crowd.py` | people beside the road: how a body gets its clothes; who they are, what they do, and the pictures taken of them |
| `surface.py`, `roadmarks.py` | the ground: repeating pictures of asphalt, grass and three pavings, and one picture of all that lies on it; `src/view/roadmarks.ts` decides what lies where |
| `sky.py` | skies |
| `plans.py`, `routes.py`, `mountains.py` | the first ten streets, the six real roads after them and the four after those (the last two roads are in `langdaihoc.py` and `ba_son.py`): light, sky, houses, trees, furniture, where the landmarks stand |
| `layout.py` | where everything stands along a road: houses, side streets at the crossings, trees, furniture, people, the metro |
| `street.py` | photographs the fronts, works out the light and writes the files of a street |
| `denoise.py` | takes the grain out of that light, with the denoiser inside Blender |
| `pack.py` | the mesh file format; `src/art/unpack.ts` is the other end |
| `studio.py`, `fonts.py`, `tools.py` | Blender materials and lights for looking at models; joins the letters of sign fonts for `setup.sh`; where all scripts read and write |

Axes here: x right, y forwards, z up, in metres. The game uses x left, y up, z forwards; `pack.to_game` turns one into the
other.

## Rules

- Vehicles are our own designs, shops are invented, people are nobody.
- The drivers and the three regulars of the streets are models by others, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed by us; the owner chose them and put them into `../glb`.
  Their authors are named in `../README.md` and on the settings page: keep that.
- Other outside sources, all only used while building: the course of the roads and the heights of buildings along the last twelve maps were measured in
  [Overture Maps](https://overturemaps.org) data of December 2026, roads and buildings © OpenStreetMap contributors
  ([ODbL](https://opendatacommons.org/licenses/odbl/)); how high the last four climb was read off the
  [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS; the MakeHuman base body and rig
  ([CC0](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.ASSETS.md)) and sign fonts from
  [Fontsource](https://fontsource.org) under the SIL Open Font License.
