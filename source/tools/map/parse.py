# One pass over the OSM XML extract: keep the nodes, ways and multipolygons we need around Perth, pickled for the builder.
import sys, gzip, pickle
import xml.etree.ElementTree as ET
from array import array
src, out = sys.argv[1], sys.argv[2]
S, Wl, N, E = -31.990, 115.745, -31.870, 115.985
M = 0.03
S2, W2, N2, E2 = S - M, Wl - M, N + M, E + M
nid = array('q'); nlat = array('i'); nlon = array('i')
ntags = {}           # interesting tagged nodes
KEEP_NODE = {'place', 'natural', 'amenity', 'shop', 'tourism', 'leisure', 'historic', 'man_made', 'aeroway', 'railway', 'highway', 'name'}
ways = {}            # id -> (refs array, tags dict)
rels = []            # (tags, [(type, ref, role)])
WAY_KEYS = {'highway', 'building', 'building:part', 'natural', 'waterway', 'water', 'landuse', 'leisure', 'amenity', 'aeroway', 'railway', 'bridge', 'tourism', 'man_made', 'place'}
def tags_of(el): return {c.get('k'): c.get('v') for c in el.iter('tag')}
nset_ok = None
for ev, el in ET.iterparse(gzip.open(src), events=('end',)):
    t = el.tag
    if t == 'node':
        la, lo = float(el.get('lat')), float(el.get('lon'))
        if S2 <= la <= N2 and W2 <= lo <= E2:
            i = int(el.get('id')); nid.append(i); nlat.append(round(la * 1e7)); nlon.append(round(lo * 1e7))
            if len(el):
                tg = tags_of(el)
                if KEEP_NODE & tg.keys(): ntags[i] = (la, lo, tg)
        el.clear()
    elif t == 'way':
        refs = array('q', (int(n.get('ref')) for n in el.iter('nd')))
        tg = tags_of(el)
        # keep tagged features we use, and untagged ways (they may be multipolygon members); location filter happens later
        if not tg or (WAY_KEYS & tg.keys()):
            ways[int(el.get('id'))] = (refs, tg)
        el.clear()
    elif t == 'relation':
        tg = tags_of(el)
        if tg.get('type') in ('multipolygon',) and (('building' in tg) or ('natural' in tg) or ('water' in tg) or ('waterway' in tg) or ('landuse' in tg) or ('leisure' in tg) or ('aeroway' in tg) or ('amenity' in tg)):
            rels.append((tg, [(m.get('type'), int(m.get('ref')), m.get('role')) for m in el.iter('member')]))
        el.clear()
print('nodes', len(nid), 'tagged nodes', len(ntags), 'ways (all kept)', len(ways), 'rels', len(rels))
# drop ways with no node inside the expanded box (node ids are sorted, so test membership with bisect)
from bisect import bisect_left
def has(i):
    k = bisect_left(nid, i); return k < len(nid) and nid[k] == i
need = set(m[1] for tg, ms in rels for m in ms if m[0] == 'way')
kept = {}
for wid, (refs, tg) in ways.items():
    if not refs: continue
    if not tg and wid not in need: continue
    if has(refs[0]) or has(refs[len(refs) // 2]) or has(refs[-1]): kept[wid] = (refs, tg)
print('ways near Perth', len(kept))
pickle.dump({'nid': nid, 'nlat': nlat, 'nlon': nlon, 'ntags': ntags, 'ways': kept, 'rels': rels, 'bbox': (S, Wl, N, E)}, open(out, 'wb'), protocol=4)
