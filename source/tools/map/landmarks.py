# Checks the projection: five landmarks, found by name in the OpenStreetMap extract, must land within 150 m of where
# their published coordinates put them in game metres (x east, z south of Hay St / William St).
# usage: python3 -I landmarks.py perth.pkl osmout
import sys, pickle, re, math
pk = pickle.load(open(sys.argv[1], 'rb')); d = pickle.load(open(sys.argv[2] + '/built.pkl', 'rb'))
LAT0, LON0, MLAT, MLON = d['origin']
def proj(lat, lon): return ((lon - LON0) * MLON, -(lat - LAT0) * MLAT)
# name pattern, the tag it must have, published latitude and longitude
MARKS = [
    (r'^Perth Stadium$', 'leisure', -31.9511, 115.8889),
    (r'^The Bell Tower$|^Swan Bells', 'building', -31.9589, 115.8580),
    (r'^State War Memorial', None, -31.9606, 115.8448),
    (r'^Perth$', 'railway', -31.9514, 115.8600),
    (r'^Perth Concert Hall$', 'building', -31.9578, 115.8636),
]
nid = pk['nid']; idx = {nid[i]: i for i in range(len(nid))}
bad = 0
for pat, need, la, lo in MARKS:
    rx = re.compile(pat, re.I); best = None
    for wid, (refs, tg) in pk['ways'].items():
        if not rx.search(tg.get('name', '')) or (need and need not in tg): continue
        pts = [idx[r] for r in refs if r in idx]
        if not pts: continue
        x = sum(proj(pk['nlat'][i] * 1e-7, pk['nlon'][i] * 1e-7)[0] for i in pts) / len(pts)
        z = sum(proj(pk['nlat'][i] * 1e-7, pk['nlon'][i] * 1e-7)[1] for i in pts) / len(pts)
        best = best or (x, z, 'way %d' % wid)
    if best is None:
        for i, (nla, nlo, tg) in pk['ntags'].items():
            if rx.search(tg.get('name', '')) and (not need or need in tg): best = (*proj(nla, nlo), 'node %d' % i); break
    ex, ez = proj(la, lo)
    if best is None: print('MISSING', pat); bad += 1; continue
    off = math.hypot(best[0] - ex, best[1] - ez); ok = off < 150; bad += not ok
    print('%-4s %-28s osm (%7.0f, %6.0f)  published (%7.0f, %6.0f)  off %4.0f m  %s' % ('ok' if ok else 'FAIL', pat.strip('^$').split('$')[0], best[0], best[1], ex, ez, off, best[2]))
print('landmarks', 'PASS' if not bad else 'FAIL')
sys.exit(1 if bad else 0)
