#!/usr/bin/env python3
# Packs Perth Metro (Beta) out of the build it was made in (a whole Havoc City page with the map in it) into
#   source/data/perth-metro.js        the map's data, a file of its own that the game loads only when the map is chosen
#   source/game/35m-metro-thumb.js    the picture on its map card (small, so it stays in the page)
# The shops are kept as the map's maker made them, in the same order (a shop's number picks its colours).
# python3 -I source/tools/metro/pack.py <the page.html>
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
page = open(sys.argv[1], encoding='utf-8').read()
dec = json.JSONDecoder()
def obj_after(marker, start=0):
    i = page.index(marker, start) + len(marker)
    return dec.raw_decode(page[i:])
a = page.rindex('// Perth, 1:1, from OpenStreetMap', 0, page.index('const PERTH_METRO = '))   # the credits just above the map
osm, n = obj_after('const PERTH_METRO = ', a)
head = page[a:page.index('const PERTH_METRO = ', a)]
m = re.compile(r'PERTH_METRO\.bin = "([A-Za-z0-9+/=]+)";').search(page, a)
osm['bin'] = m.group(1)
lic = page[m.end():page.index('const METRO_DETAILS', m.end())].strip()   # the building footprints' licence
det, _ = obj_after('const METRO_DETAILS=', m.end())
b = page.index('function metroBarriers(){')
closures, _ = obj_after('const closures=', b)
assets, _ = obj_after('closureAssets=', b)
kinds = sorted({s[1] for s in det['shops']})
shops = [[kinds.index(s[1]), s[3], s[4], s[5], s[6], s[7], s[8]] for s in det['shops']]   # kind, x, z, facing, width, height, flag
names = [[s[0], s[2] or ''] for s in det['shops']]   # the sign and the brand it's painted in
for c in closures: c.pop('crossings', None); c.pop('p', None)
data = {'v': 1, 'id': 'metro', 'osm': osm, 'kinds': kinds, 'shops': shops, 'names': names, 'boundary': det['boundary'], 'closures': closures, 'assets': assets}
out = ('// Perth Metro (Beta): the map\'s data, a file of its own that the game fetches only when the map is chosen (35m-metro.js)\n'
       + head + lic + '\n' + 'havocMapData(' + json.dumps(data, separators=(',', ':')) + ');\n')
open(f'{ROOT}/source/data/perth-metro.js', 'w').write(out)
open(f'{ROOT}/source/game/35m-metro-thumb.js', 'w').write(
    '// Perth Metro (Beta): the picture on its map card, a JPEG (the map itself loads when it\'s chosen)\n'
    f'const METRO_THUMB = \'{det["thumb"]}\';\n')
print(f'perth-metro.js {len(out)} bytes ({len(osm["bin"])} of it the map), {len(shops)} shops in {len(kinds)} kinds, '
      f'{len(closures)} road closures, {len(assets)} closure models; thumb {len(det["thumb"])} bytes')
