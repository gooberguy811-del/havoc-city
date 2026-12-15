# Perth map builder

These scripts make `source/game/35o-perth-osm-data.js` (`PERTH_OSM`), the data behind the 1:1 Perth map:
roads (with their bridges and tunnels), real building outlines, filler houses, water, parks and other ground, trees,
suburb names, points of interest and, since version 2, the lie of the land.

They need Python 3 with numpy and Pillow (tested with Python 3.13, numpy 2.5, Pillow 12.3).
Run every script with `python3 -I` so nothing is imported from the current folder, and keep downloads in their own folder.

## Inputs

Every input, with its URL, download date, licence and sha256, is pinned in [`inputs.json`](inputs.json).
Nothing downloaded is committed: the OpenStreetMap extract is 88 MB and the height tiles about 30 MB.
The height tiles' checksums are in [`terrain-tiles.sha256`](terrain-tiles.sha256): put the tiles in one folder,
named `15_<x>_<y>.png`, and check them with `sha256sum -c terrain-tiles.sha256`.

## Running it

```bash
mkdir -p out
python3 -I parse.py Perth.osm.gz out/perth.pkl
python3 -I build.py out/perth.pkl ../../game/35d-perth-data.js out
python3 -I fill.py out out/perth.pkl
python3 -I terrain.py out tiles 1.5
python3 -I encode.py out ../../game/35o-perth-osm-data.js
python3 -I landmarks.py out/perth.pkl out
```

| Step | Reads | Writes | Time |
| --- | --- | --- | --- |
| `parse.py` | the OSM XML extract | `perth.pkl`: nodes, ways and relations near Perth | about 35 s |
| `build.py` | `perth.pkl`, the traced map | `built.pkl` (roads, buildings, ground, trees, names, points of interest), `watermask.npy` | about 15 s |
| `fill.py` | `built.pkl`, `perth.pkl` | `fill.pkl`: houses along streets OpenStreetMap hasn't mapped | about 15 s |
| `terrain.py` | `built.pkl`, `watermask.npy`, the height tiles | `terrain.pkl`: the ground on a 10 m grid, every road's heights | about 2.5 min |
| `encode.py` | `built.pkl`, `fill.pkl`, `terrain.pkl` if there is one | the game file: one deflate stream of varints, base64 | a few s |
| `landmarks.py` | `perth.pkl`, `built.pkl` | a pass or fail: five landmarks within 150 m of their published coordinates | a few s |

Helpers: `preview.py built.pkl out.png [scale] [x0,z0,x1,z1]` draws a picture of the map, `find.py perth.pkl regex` lists
named features, `stats.py extract.osm.gz S W N E` counts what an extract holds inside a box, and `lanestep.py out [n]`
counts the steps a car would meet in its own lane (another road's footprint standing above it) and lists the worst n places.

Without `terrain.pkl`, `encode.py` writes version 1 (a flat map), as before.

## Terrain (version 2)

`terrain.py` turns the heights into ground the game can drive on:

- **Heights.** Zoom-15 Terrain Tiles (about 4.8 m a pixel here), which around Perth come from Geoscience Australia's 5 m
  LiDAR DEM. They are sampled onto a 10 m grid, smoothed, and multiplied by 1.5 (the last argument) so the city's real
  hills (Kings Park, Mt Lawley, the coastal dunes) read as hills from a car. (Version 55 used 2.4, which players found
  too much: steep streets stood on tall retaining walls, and the two halves of divided roads metres apart.) Water stays exactly where the water mask
  puts it, at -2.5 m. The grid runs east under the start of the hand-made Darling Scarp (`35h-hills.js`) so the two
  blend; the scarp itself is not replaced.
- **Holes.** Pixels with no data, or absurd values, are filled from their neighbours. On the 2026-12-08 tiles that was
  1,187 pixels; the larger areas are listed below (8-pixel blocks, the nearest named place):

  | Pixels | Area | x | z | Near |
  | --- | --- | --- | --- | --- |
  | 58 | about 232 m² | -2788..-2723 | 5991..6120 | Dalkeith |
  | 57 | about 228 m² | -840..-678 | 792..1018 | Perth City |
  | 48 | about 192 m² | 6333..6431 | -2244..-2180 | Ascot |
  | 21 | about 84 m² | -10058..-9993 | -8288..-8256 | Trigg |
  | 12 | about 48 m² | -3826..-3794 | 4086..4119 | Nedlands |
  | 3–6 | under 25 m² each | | | West Perth, East Perth, Perth City, Crawley, Dalkeith, Scarborough |

  The rest (519 areas in all) are one or two pixels. South Perth and Como had none on these tiles.
- **Roofs.** In places the tiles see roofs rather than the ground (SRTM, where there's no LiDAR), and exaggerating them would turn
  an airport terminal or a CBD tower block into a hill. Every building of 1,500 m² or more is cut out of the heights
  (with 15 m round it) and filled from the ground round it, like a hole. Of 2,477 such buildings, 174 came down more
  than 3 m (real metres, before the exaggeration); the biggest were in the CBD (up to 21 m, Central Park 15 m), QEII Medical
  Centre (15 m), Crown (12 m) and Perth Airport's terminals.
- **Roads.** Every road gets its own smooth height profile: it follows the ground, keeps to a grade limit for its class,
  and where OpenStreetMap says one road is a bridge (`bridge=*`, with `layer`) or a tunnel (`tunnel=yes`) it stays at
  least 7 m (surface to surface) above or below whatever it crosses. Separate ground roads within 24 m of each other
  (not sharing a junction) are held to within 0.3 m of height per metre between them, plus 0.3 m, so a weakly tied road
  can't drift up a slope and leave a pit beside its neighbour. The two halves of a divided road (the same name, side by
  side, running the same way: 45,661 of the 109,390 pairs) are held much closer, 0.06 m per metre plus 0.25 m, so the
  median is a kerb, not a retaining wall. Every road is drawn 12 m wide with a 2.4 m footpath, so any two roads running
  side by side with their middles under 14.4 m apart (the halves of a divided road, a slip road beside a main road)
  reach into each other's lanes; those are held to a kerb's height, 0.03 m per metre plus 0.2 m (3,902 pairs of
  different roads besides the divided ones). A node where a road only bends or ends counts as running the road's way, so
  the corner of a slip road that comes closest is held too. The grade limits still have the last word: 664 pairs end up
  further apart than allowed, the worst by 2.36 m. What a driver feels, checked every 4 m in both lanes of every ground road away
  from junctions (`lanestep.py`: another road's footprint standing above the one you're on): 3,556 steps over
  0.5 m, 65 over 1 m and 10 over 2 m (at 1.5x before this rule, 10,460, 1,058 and 192), the worst at motorway ramps
  that climb beside the road they leave. Roads on different layers only join where OpenStreetMap joins them, so traffic and
  the GPS never jump between a bridge and the road under it.
- **Ground under the roads.** Each ground vertex within the footpath plus 7.5 m of a road is pinned 0.25 m below the
  road's height at its nearest point (not the lowest point within reach, which on a steep street is the road 16 m
  further down and leaves the footpath standing on a wall). Where two different roads reach the same vertex, the lower
  one wins, so the ground never comes up through a road. The pinned corrections spread into the blocks between.
- **Output.** The ground in 0.1 m steps (each predicted from its neighbours) and every road node's and edge's heights.
  Version 2 is 3,624,488 bytes deflated (a 4,846,849-byte JS file).

## Projection

Game metres, x east and z south, from Hay St and William St (`LAT0, LON0 = -31.9523, 115.8580`), with metres per degree
from the WGS84 series at that latitude (`PERTH_OSM.origin`). `PERTH_OSM.fit` is the similarity transform that lays the traced
traffic map onto the real roads. The map covers x -10683..12006 and z -9125..5843.

## Checked

Version 1 (no heights, no tunnels) was rebuilt byte for byte from the inputs in `inputs.json` when the builder was
added (3,122,928 bytes, md5 `2bca8be51c573a1d606c218d5e1a8685`). Version 2 now rebuilds byte for byte too
(4,846,849 bytes, md5 `0c480d88c450d60e3e07737669ff3157`, hills at 1.5x), and `landmarks.py` passes:

| Landmark | From OSM (x, z) | Published (x, z) | Off by |
| --- | --- | --- | --- |
| Perth Stadium | 2961, -136 | 2921, -133 | 39 m |
| The Bell Tower | 22, 737 | 0, 732 | 23 m |
| State War Memorial, Kings Park | -1263, 945 | -1248, 920 | 29 m |
| Perth railway station | 279, -70 | 189, -100 | 95 m |
| Perth Concert Hall | 539, 649 | 529, 610 | 40 m |

The OSM side is the middle of the feature's outline (or the station's node), so tens of metres is expected.

## Open question

`35d-perth-data.js` was traced from a live-traffic picture the player supplied, and it only sets how busy each road is.
If that picture came from Google Maps, it should go: the plan for the map says nothing traced from Google Maps may be used.
`build.py` would then give every road its level from its OSM class instead.

## Credits

Map data (c) OpenStreetMap contributors, available under the Open Database Licence (ODbL 1.0).
Heights: Terrain Tiles (Mapzen, on AWS Open Data), from Geoscience Australia's 5 m LiDAR DEM,
(c) Commonwealth of Australia (Geoscience Australia), CC BY 4.0; and SRTM (USGS/NASA).
