# Packs the built map into source/game/35o-perth-osm-data.js: a little JSON plus one deflated, base64 binary of varints.
# usage: python3 -I encode.py osmout out.js
import sys, pickle, json, math, zlib, base64, collections, random
OUT = sys.argv[1]; dst = sys.argv[2]
d = pickle.load(open(OUT + '/built.pkl', 'rb')); fill = pickle.load(open(OUT + '/fill.pkl', 'rb'))
import os
TER = pickle.load(open(OUT + '/terrain.pkl', 'rb')) if os.path.exists(OUT + '/terrain.pkl') else None   # v2: the ground's heights
VER = 2 if TER else 1
X0, X1, Z0, Z1 = d['bounds']
buf = bytearray()
def u(v):
    v = int(v); assert v >= 0, v
    while v >= 0x80: buf.append((v & 0x7f) | 0x80); v >>= 7
    buf.append(v)
def zz(v): v = int(v); u((v << 1) if v >= 0 else ((-v << 1) - 1))
def q(v, s): return int(round(v * s))
sizes = collections.OrderedDict()
def mark(name, start): sizes[name] = len(buf) - start
# --- street names
names = ['']; nid = {'': 0}
for e in d['edges']:
    n = e[5] or ''
    if n not in nid: nid[n] = len(names); names.append(n)
st = len(buf); u(len(names))
for n in names: b = n.encode('utf-8'); u(len(b)); buf.extend(b)
mark('names', st)
# --- road nodes (0.5 m), edges
st = len(buf); N = d['nodes']; u(len(N)); px = pz = 0
for x, z in N: X, Z = q(x, 2), q(z, 2); zz(X - px); zz(Z - pz); px, pz = X, Z
E = d['edges']; u(len(E)); pa = 0
for e in E:
    a, b, c, one, br, nm, ref, lv = e
    zz(a - pa); zz(b - a); pa = a
    u(c | (one << 3) | (int(br) << 4) | ((lv + 1) << 5)); u(nid[nm or ''])
mark('roads', st)
# --- buildings: sorted by 256 m tile
T = 256
def tkey(cx, cz): return (int((cz - Z0) // T), int((cx - X0) // T), cx)
BL = sorted(d['bl'], key=lambda b: tkey(b[3], b[4]))
LANDMARK = {1133362752: 'rio', 47027178: 'bhp', 47027341: 's32', 500193628: 'wds', 147704624: 'bell'}
marks = []; tall = []
st = len(buf); u(len(BL)); fx = fz = 0
for i, (t, h, P, cx, cz, A, wid, name) in enumerate(BL):
    if wid in LANDMARK: marks.append([i, LANDMARK[wid]])
    if h >= 90 and name: tall.append([i, name])
    while len(P) > 60: P = P[::2]   # the odd huge outline: thinned
    n = len(P); assert 3 <= n <= 66
    u(t | ((n - 3) << 3)); u(q(h, 2))
    X, Z = q(P[0][0], 4), q(P[0][1], 4); zz(X - fx); zz(Z - fz); fx, fz = X, Z; lx, lz = X, Z
    for x, z in P[1:]: X, Z = q(x, 4), q(z, 4); zz(X - lx); zz(Z - lz); lx, lz = X, Z
mark('buildings', st)
# --- the houses filled in along unmapped streets: centre, angle, size, look
F = sorted(fill, key=lambda f: tkey(f[0], f[1]))
rnd = random.Random(11)
st = len(buf); u(len(F)); px = pz = 0
for cx, cz, ang, w, dep in F:
    X, Z = q(cx, 2), q(cz, 2); zz(X - px); zz(Z - pz); px, pz = X, Z
    a = ang % math.pi; u(int(round(a / math.pi * 256)) % 256); u(q(w, 4)); u(q(dep, 4)); u(rnd.randrange(64))
mark('fill', st)
# --- water: runs per row
rle, MW, MH, RES = d['water']
st = len(buf); u(MW); u(MH); u(int(RES * 4))
for row in rle.split(';'):
    r = [int(v, 16) for v in row.split(',')] if row else []
    u(len(r) // 2); prev = 0
    for k in range(0, len(r), 2): u(r[k] - prev); u(r[k + 1]); prev = r[k] + r[k + 1]
mark('water', st)
# --- ground polygons
G = sorted(d['ground'], key=lambda g: tkey(sum(p[0] for p in g[1]) / len(g[1]), sum(p[1] for p in g[1]) / len(g[1])))
st = len(buf); u(len(G)); fx = fz = 0
for k, P in G:
    u(k); u(len(P)); X, Z = q(P[0][0], 2), q(P[0][1], 2); zz(X - fx); zz(Z - fz); fx, fz = X, Z; lx, lz = X, Z
    for x, z in P[1:]: X, Z = q(x, 2), q(z, 2); zz(X - lx); zz(Z - lz); lx, lz = X, Z
mark('ground', st)
# --- trees
TR = sorted(d['trees'], key=lambda t: tkey(t[0], t[1]))
st = len(buf); u(len(TR)); px = pz = 0
for x, z in TR: X, Z = q(x, 2), q(z, 2); zz(X - px); zz(Z - pz); px, pz = X, Z
mark('trees', st)
# --- points of interest
KINDS = sorted({p['k'] for p in d['poi']})
st = len(buf); P_ = sorted(d['poi'], key=lambda p: tkey(p['x'], p['z'])); u(len(P_)); px = pz = 0
pnames = []
for p in P_:
    u(KINDS.index(p['k'])); X, Z = q(p['x'], 2), q(p['z'], 2); zz(X - px); zz(Z - pz); px, pz = X, Z; u(min(65535, int(p.get('a', 0))))
    pnames.append(p['n'])
mark('poi', st)
if TER:
    import numpy as np
    # --- v2: each road's level (layer, tunnel), every node's height and the heights along each edge (0.1 m)
    st = len(buf)
    for layer, tun in d['edge_x']: u((layer + 5) | (int(tun) << 4))
    NY = TER['node_y']; prev = 0
    for v in NY: q_ = q(float(v), 10); zz(q_ - prev); prev = q_
    for e, ys in zip(E, TER['edge_y']):
        ya, yb = float(NY[e[0]]), float(NY[e[1]]); n = len(ys) + 1; u(len(ys))
        for k, v in enumerate(ys): zz(q(v - (ya + (yb - ya) * (k + 1) / n), 10))
    mark('levels', st)
    # --- v2: the ground, 0.1 m steps on the grid, each predicted from its left, upper and upper-left neighbours
    st = len(buf); Hq = np.round(TER['H'].astype(np.float64) * 10).astype(np.int64)
    a = np.zeros_like(Hq); a[:, 1:] = Hq[:, :-1]; b = np.zeros_like(Hq); b[1:, :] = Hq[:-1, :]; c = np.zeros_like(Hq); c[1:, 1:] = Hq[:-1, :-1]
    pred = a + b - c; pred[0, :] = a[0, :]; pred[1:, 0] = b[1:, 0]
    r = (Hq - pred).ravel(); zr = ((r << 1) ^ (r >> 63)).astype(np.uint64)
    small = zr < 128
    if small.all(): buf.extend(zr.astype(np.uint8).tobytes())
    else:
        for v in zr.tolist(): u(v)
    mark('ground heights', st)
raw = bytes(buf); comp = zlib.compress(raw, 9)[2:-4]   # raw deflate
s_, th, tx, tz = d['fit']
meta = {'v': VER, 'bounds': [X0, X1, Z0, Z1], 'origin': list(d['origin']), 'fit': [round(s_, 5), round(th, 6), round(tx, 2), round(tz, 2)], 'tile': T,
        'places': [[n, round(x), round(z), k] for n, x, z, k in d['places']], 'poiKinds': KINDS, 'poiNames': {i: n for i, n in enumerate(pnames) if n},
        'marks': marks, 'tall': tall}
if TER: meta['ter'] = {'s': TER['S'], 'x0': TER['x0'], 'z0': TER['z0'], 'nx': TER['nx'], 'nz': TER['nz'], 'exag': TER['exag'], 'sep': TER['sep']}
head = ('// Perth, 1:1, from OpenStreetMap (c) OpenStreetMap contributors, ODbL 1.0 - openstreetmap.org/copyright\n'
        '// built by source/tools/osm (see source/README.md): roads, buildings, water, parks, trees, places\n') if not TER else (
        '// Perth, 1:1, from OpenStreetMap (c) OpenStreetMap contributors, ODbL 1.0 - openstreetmap.org/copyright\n'
        '// Heights: Terrain Tiles (Mapzen / AWS Open Data), from Geoscience Australia\'s 5 m LiDAR DEM (c) Commonwealth of Australia, CC BY 4.0, and SRTM\n'
        '// built by source/tools/map (see its README): roads, bridges, tunnels, buildings, water, parks, trees, places, the lie of the land\n')
js = (head +
      'const PERTH_OSM = ' + json.dumps(meta, separators=(',', ':'), ensure_ascii=False) + ';\n'
      'PERTH_OSM.bin = "' + base64.b64encode(comp).decode() + '";\n')
open(dst, 'w').write(js)
print({k: v for k, v in sizes.items()}, 'raw', len(raw), 'deflated', len(comp), 'js', len(js), 'marks', marks, 'tall', len(tall))
