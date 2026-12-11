# quick census of an OSM XML extract inside a bbox
import sys, gzip, collections
import xml.etree.ElementTree as ET
from array import array
from bisect import bisect_left
src, S, Wl, N, E = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
ids = array('q'); lat = array('i'); lon = array('i')
cnt = collections.Counter(); hw = collections.Counter(); bt = collections.Counter(); places = []
base = None; nn = 0
def inb(i):
    k = bisect_left(ids, i)
    return k < len(ids) and ids[k] == i
for ev, el in ET.iterparse(gzip.open(src), events=('end',)):
    t = el.tag
    if t == 'node':
        nn += 1
        la, lo = float(el.get('lat')), float(el.get('lon'))
        if S <= la <= N and Wl <= lo <= E:
            ids.append(int(el.get('id'))); lat.append(int(la * 1e7)); lon.append(int(lo * 1e7))
            tg = {c.get('k'): c.get('v') for c in el.findall('tag')}
            if tg.get('place') in ('suburb', 'neighbourhood', 'quarter', 'locality', 'town', 'city') and 'name' in tg: places.append((tg['place'], tg['name'], round(la, 4), round(lo, 4)))
            if tg.get('natural') == 'tree': cnt['tree nodes'] += 1
            if tg.get('amenity') == 'fuel': cnt['fuel nodes'] += 1
            if 'shop' in tg: cnt['shop nodes'] += 1
        el.clear()
    elif t == 'way':
        refs = [int(n.get('ref')) for n in el.findall('nd')]
        if refs and inb(refs[0]):
            tg = {c.get('k'): c.get('v') for c in el.findall('tag')}
            if 'building' in tg: cnt['buildings'] += 1; bt[tg['building']] += 1; cnt['bld levels'] += 'building:levels' in tg; cnt['bld height'] += 'height' in tg
            if 'highway' in tg: hw[tg['highway']] += 1
            if tg.get('natural') == 'water' or tg.get('waterway') == 'riverbank': cnt['water ways'] += 1
            if tg.get('natural') == 'coastline': cnt['coastline ways'] += 1
            if 'landuse' in tg: cnt['landuse ' + tg['landuse']] += 1
            if 'leisure' in tg: cnt['leisure ' + tg['leisure']] += 1
            if tg.get('amenity') == 'fuel': cnt['fuel ways'] += 1
            if 'railway' in tg: cnt['railway ' + tg['railway']] += 1
            if 'aeroway' in tg: cnt['aeroway ' + tg['aeroway']] += 1
        el.clear()
    elif t == 'relation':
        tg = {c.get('k'): c.get('v') for c in el.findall('tag')}
        if tg.get('type') == 'multipolygon': cnt['mp ' + (('building' in tg and 'building') or tg.get('natural') or tg.get('landuse') or tg.get('leisure') or tg.get('water') or 'other')] += 1
        el.clear()
    elif t == 'osm':
        pass
print('nodes total', nn, 'in box', len(ids))
for k, v in sorted(cnt.items(), key=lambda x: -x[1])[:45]: print(k, v)
print('highways', sum(hw.values()), hw.most_common(25))
print('building types', bt.most_common(20))
print('places', len(places)); print(sorted(places))
