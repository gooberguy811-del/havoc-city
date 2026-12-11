import sys, pickle, re
pk = pickle.load(open(sys.argv[1], 'rb')); pat = re.compile(sys.argv[2], re.I)
nid = pk['nid']; idx = {nid[i]: i for i in range(len(nid))}
for wid, (refs, tg) in pk['ways'].items():
    s = ' '.join(f'{k}={v}' for k, v in tg.items())
    if pat.search(s) and ('building' in tg or 'aeroway' in tg or 'natural' in tg or 'leisure' in tg or 'amenity' in tg):
        i = idx.get(refs[0]); ll = (pk['nlat'][i] * 1e-7, pk['nlon'][i] * 1e-7) if i is not None else None
        print(wid, ll, {k: v for k, v in tg.items() if k in ('name', 'building', 'height', 'building:levels', 'aeroway', 'ref', 'operator', 'alt_name', 'old_name', 'amenity', 'leisure', 'natural')})
for i, (la, lo, tg) in pk['ntags'].items():
    s = ' '.join(f'{k}={v}' for k, v in tg.items())
    if pat.search(s) and len(sys.argv) > 3: print('node', i, (la, lo), {k: v for k, v in tg.items() if k in ('name', 'amenity', 'shop', 'tourism', 'cuisine', 'building')})
