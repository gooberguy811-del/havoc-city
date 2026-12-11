# Perth map builder

These scripts make `source/game/35o-perth-osm-data.js` (`PERTH_OSM`), the data behind the 1:1 Perth map:
roads, real building outlines, filler houses, water, parks and other ground, trees, suburb names and points of interest.

They need Python 3 with numpy and Pillow (tested with Python 3.13, numpy 2.5, Pillow 12.3).
Run every script with `python3 -I` so nothing is imported from the current folder, and keep downloads in their own folder.

## Inputs

Every input, with its URL, download date, licence and sha256, is pinned in [`inputs.json`](inputs.json).
Nothing downloaded is committed: the OpenStreetMap extract is 88 MB.

## Running it

```bash
mkdir -p out
python3 -I parse.py Perth.osm.gz out/perth.pkl
python3 -I build.py out/perth.pkl ../../game/35d-perth-data.js out
python3 -I fill.py out out/perth.pkl
python3 -I encode.py out ../../game/35o-perth-osm-data.js
python3 -I landmarks.py out/perth.pkl out
```

| Step | Reads | Writes | Time |
| --- | --- | --- | --- |
| `parse.py` | the OSM XML extract | `perth.pkl`: nodes, ways and relations near Perth | about 35 s |
| `build.py` | `perth.pkl`, the traced map | `built.pkl` (roads, buildings, ground, trees, names, points of interest), `watermask.npy` | about 15 s |
| `fill.py` | `built.pkl`, `perth.pkl` | `fill.pkl`: houses along streets OpenStreetMap hasn't mapped | about 15 s |
| `encode.py` | `built.pkl`, `fill.pkl` | the game file: one deflate stream of varints, base64 | a few s |
| `landmarks.py` | `perth.pkl`, `built.pkl` | a pass or fail: five landmarks within 150 m of their published coordinates | a few s |

Helpers: `preview.py built.pkl out.png [scale] [x0,z0,x1,z1]` draws a picture of the map, `find.py perth.pkl regex` lists
named features, and `stats.py extract.osm.gz S W N E` counts what an extract holds inside a box.

## Projection

Game metres, x east and z south, from Hay St and William St (`LAT0, LON0 = -31.9523, 115.8580`), with metres per degree
from the WGS84 series at that latitude (`PERTH_OSM.origin`). `PERTH_OSM.fit` is the similarity transform that lays the traced
traffic map onto the real roads. The map covers x -10683..12006 and z -9125..5843.

## Checked

With the inputs in `inputs.json`, these scripts rebuild today's `35o-perth-osm-data.js` byte for byte
(3,122,928 bytes, md5 `2bca8be51c573a1d606c218d5e1a8685`), and `landmarks.py` passes:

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
