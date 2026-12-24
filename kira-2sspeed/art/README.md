# Art scripts

Everything the player sees is made here and written to `../kira-2sspeed-ui/src/art`. The files are kept in the repository,
so playing, testing and deploying need none of this. Run it only to change how something looks.

## Set up

Linux x86-64, Python 3.13, Node, git. No graphics card needed.

```bash
./setup.sh                        # Python packages with Blender, the body, sign fonts, the ten roads: about 2 GB in .tools
source .tools/venv/bin/activate
```

## Make something

| Command | Writes | On two cores |
|---|---|---|
| `python build_vehicles.py [sen loc ha-long thang-long cuu-long bao]` | `vehicles/<name>.{hi,lo}.bin` | 2–3 min each |
| `python street.py <map id>` | `streets/<map id>.*` | 4–10 min, 1–2 min when its house fronts are known |
| `python street.py <map id> quick` | the same, coarser | about half of that |
| `python street.py <map id> sky` | only `streets/<map id>.sky.webp` | 10 s |
| `python street.py kit` | `streets/kit.bin`, `streets/ground.webp` | 1 min |
| `python cutouts.py` | `streets/cutouts.webp` (leaves, people, crowd barrier) | 5 min |
| `python garage.py [quick]` | `garage/room.webp`, `garage/dome.webp` | 10 min |
| `python dancers.py` | `people/nam.bin`, `people/nu.bin` | 2 min |

After changing a road in `sim/maps.ts`: `npx tsx tracks.ts > .tools/tracks.json`, then `street.py` for that map.
House fronts are remembered in `.tools/cache`, so moving trees or landmarks does not photograph them again.

## What is where

| File | Holds |
|---|---|
| `shape.py` | the modelling kit: solids from formulas, tubes, lathes, cutting and painting along formulas, simplifying |
| `scooters.py`, `cars.py`, `palette.py` | the six vehicles and their materials |
| `people.py` | riders, drivers and bystanders: body, pose, cloth, helmet |
| `portrait.py` | detailed faces and hair for the waiting room and dance |
| `dancers.py` | the drivers on foot: one body on 20 joints, and how they stand, get ready and dance |
| `facades.py`, `signs.py`, `atlas.py` | house fronts, their shop signs, and the picture taken of them |
| `landmarks.py` | the buildings people know, as fronts |
| `relief.py` | cuts fronts out along their roofs and gives them depth |
| `props.py`, `trees.py`, `cutouts.py` | street furniture, free-standing landmarks, trees, people as flat pictures |
| `sky.py` | skies |
| `plans.py` | the ten streets: light, sky, houses, trees, furniture, where the landmarks stand |
| `street.py` | puts a street together and works out its light |
| `denoise.py` | takes the grain out of that light, with the denoiser inside Blender |
| `pack.py` | the mesh file format; `src/art/unpack.ts` is the other end |

Axes here: x right, y forwards, z up, in metres. The game uses x left, y up, z forwards; `pack.to_game` turns one into the
other.

## Rules

- Vehicles are our own designs, shops are invented, people are nobody.
- Outside sources, both only used while building: the MakeHuman base body and rig
  ([CC0](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.ASSETS.md)) and sign fonts from
  [Fontsource](https://fontsource.org) under the SIL Open Font License.
