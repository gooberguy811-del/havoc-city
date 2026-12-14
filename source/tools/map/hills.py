# The Darling Scarp east of the mapped city, from the same sources as the rest of the map: its real ground (Terrain
# Tiles), and its main roads and places (OpenStreetMap), for 35h-hills.js. It replaces the game's own made-up scarp.
# usage: python3 -I hills.py Perth.osm.gz osmout tiledir [tiledir ...]
#   reads osmout/built.pkl (the projection, and the city's roads that run into the hills) and the zoom-15 Terrarium
#   tiles (z_x_y.png, from any of the folders); writes osmout/hills.pkl, and osmout/hills.png to look at
import sys, os, math, gzip, pickle, collections, time
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw

SRC, OUT, TDS = sys.argv[1], sys.argv[2], sys.argv[3:]
t0 = time.time()
d = pickle.load(open(OUT + '/built.pkl', 'rb'))
X0, X1, Z0, Z1 = d['bounds']; LAT0, LON0, MLAT, MLON = d['origin']
HX0, HX1, HZ0, HZ1, S = 12000, 26400, -13400, 10200, 20   # the hills' grid, as 35h-hills.js lays it out on the real ground
PX1 = 23400                                              # the playable map ends here in the east (HILL.east)
PZ0, PZ1 = Z0 - 600, Z1 + 600                            # and roads past the city's north and south edges are out of reach
EXAG, KNEE, KNEE2, EXAG2 = 2.4, 40.0, 100.0, 1.2   # up to 40 m the city's 2.4x, easing to 1.2x by 100 m, so the scarp's roads stay drivable
NX, NZ = (HX1 - HX0) // S, (HZ1 - HZ0) // S
gx = HX0 + np.arange(NX + 1) * S; gz = HZ0 + np.arange(NZ + 1) * S

def game(lat, lon): return (lon - LON0) * MLON, -(lat - LAT0) * MLAT
lat_n, lat_s = LAT0 - (HZ0 - 300) / MLAT, LAT0 - (HZ1 + 300) / MLAT
lon_w, lon_e = LON0 + (HX0 - 300) / MLON, LON0 + (HX1 + 300) / MLON

# ---------- one pass over the extract: nodes in the box, the roads, big buildings, places ----------
pos = {}; places = []; ways = []
for ev, el in ET.iterparse(gzip.open(SRC), events=('end',)):
    t = el.tag
    if t == 'node':
        la, lo = float(el.get('lat')), float(el.get('lon'))
        if lat_s <= la <= lat_n and lon_w <= lo <= lon_e:
            i = int(el.get('id')); pos[i] = game(la, lo)
            if len(el):
                tg = {c.get('k'): c.get('v') for c in el.iter('tag')}
                if tg.get('place') in ('suburb', 'town', 'village', 'hamlet', 'locality') and tg.get('name'): places.append((tg['name'], tg['place'], pos[i]))
        el.clear()
    elif t == 'way':
        tg = {c.get('k'): c.get('v') for c in el.iter('tag')}
        if 'highway' in tg or 'building' in tg:
            refs = [int(n.get('ref')) for n in el.iter('nd')]
            if any(r in pos for r in refs): ways.append((int(el.get('id')), refs, tg))
        el.clear()
    elif t == 'relation': el.clear()
print('extract: %d nodes, %d ways in the box, %d places (%.0f s)' % (len(pos), len(ways), len(places), time.time() - t0))

# ---------- heights ----------
Z = 15; N2 = 2 ** Z
def tile_xy(lat, lon): return (lon + 180) / 360 * N2, (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * N2
fx0, fy0 = tile_xy(lat_n, lon_w); fx1, fy1 = tile_xy(lat_s, lon_e)
tx0, ty0, tx1, ty1 = int(fx0), int(fy0), int(fx1), int(fy1)
MOS = np.full(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256), np.nan, np.float32); got = 0
for y in range(ty0, ty1 + 1):
    for x in range(tx0, tx1 + 1):
        f = next((os.path.join(td, '15_%d_%d.png' % (x, y)) for td in TDS if os.path.exists(os.path.join(td, '15_%d_%d.png' % (x, y)))), None)
        if not f: continue
        a = np.asarray(Image.open(f).convert('RGB'), np.float32); got += 1
        MOS[(y - ty0) * 256:(y - ty0 + 1) * 256, (x - tx0) * 256:(x - tx0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
need = (tx1 - tx0 + 1) * (ty1 - ty0 + 1)
assert got == need, 'missing tiles: have %d of %d (x %d..%d, y %d..%d)' % (got, need, tx0, tx1, ty0, ty1)
bad = ~(MOS > -50) | ~(MOS < 800)
print('tiles %d (x %d..%d, y %d..%d), holes %d px' % (got, tx0, tx1, ty0, ty1, int(bad.sum())))
MOS[bad] = np.nan
def to_px(x, z):
    lon = LON0 + x / MLON; lat = LAT0 - z / MLAT; px, py = tile_xy(lat, lon)
    return (px - tx0) * 256, (py - ty0) * 256
# big buildings read as hills where the source sees roofs: cut out (with 15 m round them) and filled, as in terrain.py
def area(P): return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1]))) / 2
bim = Image.new('L', (MOS.shape[1], MOS.shape[0]), 0); bd = ImageDraw.Draw(bim); nbig = 0
for wid, refs, tg in ways:
    if 'building' not in tg or refs[0] != refs[-1]: continue
    P = [pos[r] for r in refs if r in pos]
    if len(P) >= 4 and area(P) >= 1500: bd.polygon([to_px(x, z) for x, z in P], fill=255); nbig += 1
BM = np.asarray(bim) > 0
for _ in range(3):
    G_ = BM.copy(); G_[1:] |= BM[:-1]; G_[:-1] |= BM[1:]; G_[:, 1:] |= BM[:, :-1]; G_[:, :-1] |= BM[:, 1:]; BM = G_
MOS[BM] = np.nan
print('big buildings cut out: %d' % nbig)
for _ in range(96):
    m = np.isnan(MOS)
    if not m.any(): break
    P = np.pad(MOS, 1, mode='edge'); acc = np.zeros_like(MOS); cnt = np.zeros_like(MOS)
    for dy in (0, 1, 2):
        for dx in (0, 1, 2):
            v = P[dy:dy + MOS.shape[0], dx:dx + MOS.shape[1]]; ok = ~np.isnan(v); acc[ok] += v[ok]; cnt[ok] += 1
    fill = m & (cnt > 0); MOS[fill] = acc[fill] / cnt[fill]
def box(A, r, axis):
    c = np.cumsum(np.pad(A, [(r + 1, r) if a == axis else (0, 0) for a in range(2)], mode='edge'), axis=axis)
    n = A.shape[axis]
    return (np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis) - np.take(c, np.arange(0, n), axis=axis)) / (2 * r + 1)
def blur(A, r, passes=3):
    for _ in range(passes): A = box(box(A, r, 0), r, 1)
    return A
MOS = box(box(MOS.astype(np.float64), 2, 0), 2, 1)         # a 24 m box first, so sampling every 20 m doesn't alias
GXX, GZZ = np.meshgrid(gx.astype(np.float64), gz.astype(np.float64))
lon =LON0 + GXX / MLON; lat = LAT0 - GZZ / MLAT
px = ((lon + 180) / 360 * N2 - tx0) * 256 - 0.5
py = ((1 - np.log(np.tan(np.radians(lat)) + 1 / np.cos(np.radians(lat))) / np.pi) / 2 * N2 - ty0) * 256 - 0.5
ix = np.clip(np.floor(px).astype(int), 0, MOS.shape[1] - 2); iy = np.clip(np.floor(py).astype(int), 0, MOS.shape[0] - 2)
fx = np.clip(px - ix, 0, 1); fy = np.clip(py - iy, 0, 1)
RAW = MOS[iy, ix] * (1 - fx) * (1 - fy) + MOS[iy, ix + 1] * fx * (1 - fy) + MOS[iy + 1, ix] * (1 - fx) * fy + MOS[iy + 1, ix + 1] * fx * fy
REAL = blur(np.maximum(RAW, 0), 2)                         # three 100 m boxes, as smooth as the city's ground
def exag(h):   # the slope of the curve goes from EXAG to EXAG2 in a straight line between the knees: no kink at the foot of the scarp
    k = KNEE2 - KNEE; top = KNEE * EXAG + k * EXAG - (EXAG - EXAG2) * k / 2
    return np.where(h <= KNEE, h * EXAG, np.where(h <= KNEE2, KNEE * EXAG + (h - KNEE) * EXAG - (EXAG - EXAG2) * (h - KNEE) ** 2 / (2 * k), top + (h - KNEE2) * EXAG2))
H = exag(REAL).astype(np.float32)
print('real ground %.0f .. %.0f m; in the game %.0f .. %.0f m (%.1fx to %d m, %.1fx past %d m)' % (REAL.min(), REAL.max(), H.min(), H.max(), EXAG, KNEE, EXAG2, KNEE2))

# ---------- roads: the main ones, and the ones that climb the scarp ----------
CLS = {'motorway': 5, 'trunk': 4, 'primary': 3, 'secondary': 2, 'tertiary': 1, 'unclassified': 1}
ALLOW = {'Zig Zag Scenic Drive', 'Lesmurdie Road', 'Gooseberry Hill Road', 'Pickering Brook Road', 'Helena Valley Road'}
def playable(p): return p[0] <= PX1 and PZ0 <= p[1] <= PZ1
sel = []
for wid, refs, tg in ways:
    h = tg.get('highway'); c = CLS.get(h); nm = tg.get('name') or tg.get('ref') or ''
    if c is None or (c < 3 and nm not in ALLOW) or tg.get('area') == 'yes' or tg.get('access') == 'no': continue
    r = [n for n in refs if n in pos]
    if len(r) < 2: continue
    ow = tg.get('oneway'); one = ow in ('yes', '1', 'true') or h == 'motorway'
    if ow == '-1': r = r[::-1]; one = True
    sel.append({'id': wid, 'refs': r, 'cls': c, 'name': nm, 'one': one})
# a divided road is drawn once: of two one-way carriageways side by side with the same name, the one heading east or south stays
def dirv(w):
    a, b = pos[w['refs'][0]], pos[w['refs'][-1]]; L = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
    return ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
def mid(w): P = [pos[n] for n in w['refs']]; return P[len(P) // 2]
def near_line(p, w, R):
    P = [pos[n] for n in w['refs']]
    for a, b in zip(P, P[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dz * dz or 1e-9; t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2))
        if math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]) < R: return True
    return False
byname = collections.defaultdict(list)
for w in sel:
    if w['one']: byname[w['name']].append(w)
drop = set()
for nm, L in byname.items():
    for w in L:
        v = dirv(w)
        if v[0] + v[1] >= 0: continue
        if any(o is not w and (lambda u: u[0] * v[0] + u[1] * v[1] < -0.3)(dirv(o)) and near_line(mid(w), o, 70) for o in L): drop.add(w['id'])
sel = [w for w in sel if w['id'] not in drop]
print('roads: %d ways (%d one-way carriageways left out beside their pair)' % (len(sel), len(drop)))
# chains between junctions (a node two ways share, or a way's end), cut where a road leaves the playable map
use = collections.Counter()
for w in sel:
    for n in w['refs']: use[n] += 1
    use[w['refs'][0]] += 5; use[w['refs'][-1]] += 5
chains = []
for w in sel:
    cur = []
    for n in w['refs']:
        p = pos[n]
        if not playable(p):
            if len(cur) >= 2: chains.append((w, cur))
            cur = []; continue
        cur.append(n)
        if use[n] > 1 and len(cur) >= 2: chains.append((w, cur)); cur = [n]
    if len(cur) >= 2: chains.append((w, cur))
# the city's roads that run off its east edge: where a hill road picks up from them
CN, CE = d['nodes'], d['edges']
deg = collections.Counter()
for e in CE: deg[e[0]] += 1; deg[e[1]] += 1
ends = [i for i, p in enumerate(CN) if p[0] > X1 - 60 and deg[i] == 1]
print('city road ends at the east edge: %d' % len(ends))
# keep each chain's part east of the city (the city draws its own roads up to its edge), from the city road end it meets
roads = []
def dp(P, keep, eps):   # Douglas-Peucker, never dropping a point in keep
    if len(P) < 3: return P
    out = [P[0]]; stack = [(0, len(P) - 1)]; mark = [False] * len(P); mark[0] = mark[-1] = True
    while stack:
        i, j = stack.pop(); a, b = P[i], P[j]; dx, dz = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dz) or 1e-9; best, bk = -1, -1
        for k in range(i + 1, j):
            dd = 1e9 if k in keep else abs((P[k][0] - a[0]) * dz - (P[k][1] - a[1]) * dx) / L
            if dd > best: best, bk = dd, k
        if best > eps: mark[bk] = True; stack += [(i, bk), (bk, j)]
    return [p for p, m in zip(P, mark) if m]
XB = X1   # the city draws its own roads up to its east edge; a hill road starts where it crosses that
cnear = [i for i, p in enumerate(CN) if p[0] > X1 - 120]
def snap_city(p):
    best, bd = None, 60.0
    for i in cnear:
        dd = math.hypot(CN[i][0] - p[0], CN[i][1] - p[1]) - (15 if deg[i] == 1 else 0)   # a road end that goes nowhere first
        if dd < bd: bd, best = dd, i
    return best
picked = 0
for w, ids in chains:
    P = [pos[n] for n in ids]; east = [p[0] >= XB for p in P]
    k = 0
    while k < len(P):
        if not east[k]: k += 1; continue
        s0 = k
        while k < len(P) and east[k]: k += 1
        Q = P[s0:k]; keep = {i - s0 for i in range(s0, k) if use[ids[i]] > 1}; snap = [False, False]
        for end, (i_in, i_out) in ((0, (s0, s0 - 1)), (1, (k - 1, k))):
            if 0 <= i_out < len(P):   # it comes in across the edge here: start (or end) at the city's road there
                a_, b_ = P[i_out], P[i_in]; t = (XB - a_[0]) / ((b_[0] - a_[0]) or 1e-9); c = (XB, a_[1] + (b_[1] - a_[1]) * t)
                ci = snap_city(c)
                if ci is not None: c = tuple(CN[ci]); snap[end] = True; picked += 1
                if end == 0: Q = [c] + Q; keep = {i + 1 for i in keep} | {0}
                else: Q = Q + [c]; keep |= {len(Q) - 1}
        if len(Q) >= 2:
            Q = dp(Q, keep, 4.0)
            roads.append({'name': w['name'], 'cls': w['cls'], 'pts': [(round(x, 1), round(z, 1)) for x, z in Q], 's0': snap[0], 's1': snap[1]})
    used = {tuple(r['pts'][0]) for r in roads if r['s0']} | {tuple(r['pts'][-1]) for r in roads if r['s1']}
ends = [i for i in ends if (round(CN[i][0], 1), round(CN[i][1], 1)) not in used and tuple(CN[i]) not in used]
# where two roads cross with no shared point (one over the other in real life) they meet at a crossroads, as before
def seg_x(a, b, c, e):
    d1x, d1z, d2x, d2z = b[0] - a[0], b[1] - a[1], e[0] - c[0], e[1] - c[1]; den = d1x * d2z - d1z * d2x
    if abs(den) < 1e-9: return None
    t = ((c[0] - a[0]) * d2z - (c[1] - a[1]) * d2x) / den; u = ((c[0] - a[0]) * d1z - (c[1] - a[1]) * d1x) / den
    return (t, u) if 0.02 < t < 0.98 and 0.02 < u < 0.98 else None
G = collections.defaultdict(list)
for ri, r in enumerate(roads):
    for k, (a, b) in enumerate(zip(r['pts'], r['pts'][1:])):
        for i in range(int(min(a[0], b[0]) // 200), int(max(a[0], b[0]) // 200) + 1):
            for j in range(int(min(a[1], b[1]) // 200), int(max(a[1], b[1]) // 200) + 1): G[(i, j)].append((ri, k))
ins = collections.defaultdict(list); seen = set()
for cell in G.values():
    for x in range(len(cell)):
        for y in range(x + 1, len(cell)):
            (ra, ka), (rb, kb) = cell[x], cell[y]
            if ra == rb or (ra, ka, rb, kb) in seen: continue
            seen.add((ra, ka, rb, kb))
            A, B = roads[ra]['pts'], roads[rb]['pts']; tu = seg_x(A[ka], A[ka + 1], B[kb], B[kb + 1])
            if not tu: continue
            p = (round(A[ka][0] + (A[ka + 1][0] - A[ka][0]) * tu[0], 1), round(A[ka][1] + (A[ka + 1][1] - A[ka][1]) * tu[0], 1))
            ins[ra].append((ka, tu[0], p)); ins[rb].append((kb, tu[1], p))
for ri, L in ins.items():
    P = roads[ri]['pts']
    for k, t, p in sorted(L, key=lambda o: (-o[0], -o[1])): P.insert(k + 1, p)
print('crossings made into junctions: %d' % (sum(len(L) for L in ins.values()) // 2))
# city road ends left over (the other carriageway of a divided road): a short link to the nearest hill road
links = 0
for i in list(ends):
    c = CN[i]; best = None
    for ri, r in enumerate(roads):
        for k, (a, b) in enumerate(zip(r['pts'], r['pts'][1:])):
            dx, dz = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dz * dz or 1e-9; t = max(0, min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dz) / L2))
            q = (a[0] + dx * t, a[1] + dz * t); dd = math.hypot(q[0] - c[0], q[1] - c[1])
            if best is None or dd < best[0]: best = (dd, ri, k, t, q)
    if not best or best[0] > 80 or best[0] < 3: continue
    dd, ri, k, t, q = best; P = roads[ri]['pts']
    if t <= 0.05: q = P[k]
    elif t >= 0.95: q = P[k + 1]
    else: q = (round(q[0], 1), round(q[1], 1)); P.insert(k + 1, q)
    roads.append({'name': roads[ri]['name'], 'cls': roads[ri]['cls'], 'pts': [tuple(c), q], 's0': True, 's1': False}); links += 1
km = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for r in roads for a, b in zip(r['pts'], r['pts'][1:])) / 1000
print('hill roads: %d pieces, %.0f km, %d picked up from the city, %d links from the city ends left over' % (len(roads), km, picked, links))
for nm, L in sorted(collections.Counter(r['name'] for r in roads).items()): pass
# how steep: each road's grade on the game's ground (2-node steps of about 30 m)
def at(x, z):
    i = min(max((x - HX0) / S, 0), NX - 1e-6); j = min(max((z - HZ0) / S, 0), NZ - 1e-6); i0, j0 = int(i), int(j); u, v = i - i0, j - j0
    return H[j0, i0] * (1 - u) * (1 - v) + H[j0, i0 + 1] * u * (1 - v) + H[j0 + 1, i0] * (1 - u) * v + H[j0 + 1, i0 + 1] * u * v
gr = []
for r in roads:
    P = r['pts']
    for a, b in zip(P, P[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(1, int(L / 30))
        for k in range(n):
            p = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); q = (a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n)
            gr.append(abs(at(*q) - at(*p)) / (L / n))
gr = np.array(gr); print('road grades on the ground: median %.1f%%, 90%% under %.1f%%, 99%% under %.1f%%, max %.0f%%' % (np.median(gr) * 100, np.percentile(gr, 90) * 100, np.percentile(gr, 99) * 100, gr.max() * 100))
# places out in the hills (the city's own come from build.py)
pl = [(n, round(p[0]), round(p[1])) for n, k, p in places if p[0] > X1 + 150 and playable(p) and k in ('suburb', 'town', 'village', 'locality')]
pl.sort(key=lambda t: (t[2], t[1]))
print('places: ' + ', '.join(n for n, _, _ in pl))
pickle.dump({'H': H, 'S': S, 'x0': HX0, 'z0': HZ0, 'nx': NX, 'nz': NZ, 'exag': [EXAG, KNEE, KNEE2, EXAG2], 'roads': roads, 'places': pl}, open(OUT + '/hills.pkl', 'wb'), protocol=4)
# a picture: the ground shaded, the roads in white
img = np.clip((H - H.min()) / (H.max() - H.min() + 1e-9) * 200 + 30, 0, 255)
sh = np.clip(128 + (np.roll(H, 1, 1) - H) * 6 + (np.roll(H, 1, 0) - H) * 6, 0, 255)
im = Image.fromarray(np.stack([img * 0.6 + sh * 0.4, img * 0.7 + sh * 0.3, img * 0.5 + sh * 0.3], -1).astype(np.uint8)); dr = ImageDraw.Draw(im)
for r in roads: dr.line([((x - HX0) / S, (z - HZ0) / S) for x, z in r['pts']], fill=(255, 255, 255) if r['cls'] >= 3 else (255, 220, 120), width=2 if r['cls'] >= 3 else 1)
for n, x, z in pl: dr.text(((x - HX0) / S + 3, (z - HZ0) / S - 5), n, fill=(255, 255, 0))
im.save(OUT + '/hills.png')
print('done in %.0f s' % (time.time() - t0))
