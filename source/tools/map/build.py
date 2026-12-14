# Builds the 1:1 Perth game data from the parsed OpenStreetMap extract.
# usage: python3 -I build.py perth.pkl ../../game/35d-perth-data.js (traced, for traffic colours) outdir
import sys, pickle, math, re, json, collections, struct, zlib, base64
from array import array

pk = pickle.load(open(sys.argv[1], 'rb'))
TRACED = open(sys.argv[2]).read()
OUT = sys.argv[3]
S, Wl, N, E = pk['bbox']
S = -32.005   # far enough south for Cottesloe Beach
LAT0, LON0 = -31.9523, 115.8580          # origin: Hay St and William St, in the middle of the city
phi = math.radians(LAT0)
MLAT = 111132.92 - 559.82 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
MLON = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi)
def proj(lat, lon): return ((lon - LON0) * MLON, -(lat - LAT0) * MLAT)
X0, Z1 = proj(S, Wl); X1, Z0 = proj(N, E)
X0, X1, Z0, Z1 = math.ceil(X0), math.floor(X1), math.ceil(Z0), math.floor(Z1)
print('bounds x', X0, X1, 'z', Z0, Z1, 'size km', (X1 - X0) / 1000, (Z1 - Z0) / 1000)

nid, nlat, nlon = pk['nid'], pk['nlat'], pk['nlon']
NODE = {}
for i in range(len(nid)): NODE[nid[i]] = proj(nlat[i] * 1e-7, nlon[i] * 1e-7)
ways, rels, ntags = pk['ways'], pk['rels'], pk['ntags']
def pts_of(refs): return [NODE[r] for r in refs if r in NODE]
def inb(x, z, m=0): return X0 - m <= x <= X1 + m and Z0 - m <= z <= Z1 + m

# ---------- geometry helpers ----------
def area(p):
    a = 0
    for i in range(len(p)):
        x1, z1 = p[i]; x2, z2 = p[(i + 1) % len(p)]; a += x1 * z2 - x2 * z1
    return a / 2
def dp(p, eps):
    if len(p) < 3: return p[:]
    keep = [False] * len(p); keep[0] = keep[-1] = True; st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop(); ax, az = p[a]; bx, bz = p[b]; dx, dz = bx - ax, bz - az; L = math.hypot(dx, dz) or 1e-9; bi, bd = -1, eps
        for i in range(a + 1, b):
            x, z = p[i]; d = abs((x - ax) * dz - (z - az) * dx) / L
            if d > bd: bd, bi = d, i
        if bi >= 0: keep[bi] = True; st.append((a, bi)); st.append((bi, b))
    return [q for q, k in zip(p, keep) if k]
def dp_ring(p, eps):
    if len(p) < 4: return p
    # split at the vertex farthest from the first, simplify both halves
    fx, fz = p[0]; k = max(range(len(p)), key=lambda i: (p[i][0] - fx) ** 2 + (p[i][1] - fz) ** 2)
    a = dp(p[:k + 1], eps); b = dp(p[k:] + [p[0]], eps)
    return a[:-1] + b[:-1]
def centroid(p):
    A = area(p)
    if abs(A) < 1e-6: return (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p))
    cx = cz = 0
    for i in range(len(p)):
        x1, z1 = p[i]; x2, z2 = p[(i + 1) % len(p)]; c = x1 * z2 - x2 * z1; cx += (x1 + x2) * c; cz += (z1 + z2) * c
    return (cx / (6 * A), cz / (6 * A))
def join_rings(segs):
    # segs: lists of points (node ids) -> closed rings
    segs = [list(s) for s in segs if len(s) >= 2]; rings = []
    while segs:
        cur = segs.pop()
        while cur[0] != cur[-1]:
            for i, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]; segs.pop(i); break
                if s[-1] == cur[-1]: cur += s[-2::-1]; segs.pop(i); break
                if s[-1] == cur[0]: cur = s[:-1] + cur; segs.pop(i); break
                if s[0] == cur[0]: cur = s[:0:-1] + cur; segs.pop(i); break
            else: break
        if cur[0] == cur[-1] and len(cur) >= 4: rings.append(cur)
    return rings
def mp_rings(rel_members):
    outer = [ways[r][0] for t, r, role in rel_members if t == 'way' and r in ways and role in ('outer', '')]
    inner = [ways[r][0] for t, r, role in rel_members if t == 'way' and r in ways and role == 'inner']
    return join_rings(outer), join_rings(inner)

# ---------- roads ----------
CLS = {'motorway': 5, 'motorway_link': 5, 'trunk': 4, 'trunk_link': 4, 'primary': 3, 'primary_link': 3, 'secondary': 2, 'secondary_link': 2,
       'tertiary': 1, 'tertiary_link': 1, 'residential': 0, 'unclassified': 0, 'living_street': 0}
rw = []
for wid, (refs, tg) in ways.items():
    c = CLS.get(tg.get('highway'))
    if c is None or tg.get('area') == 'yes' or tg.get('tunnel') == 'building_passage' or tg.get('covered') == 'yes': continue
    if tg.get('access') in ('no',) or tg.get('motor_vehicle') == 'no': continue
    ow = tg.get('oneway'); one = 1 if ow in ('yes', '1', 'true') else -1 if ow == '-1' else 0
    if one == 0 and (tg.get('highway') in ('motorway',) or tg.get('junction') in ('roundabout', 'circular')): one = 1
    if tg.get('highway') == 'motorway_link' and ow is None: one = 1
    r = [n for n in refs if n in NODE]
    if len(r) < 2: continue
    if one == -1: r = r[::-1]; one = 1
    br, tun = tg.get('bridge') not in (None, 'no'), tg.get('tunnel') == 'yes'
    try: layer = max(-5, min(5, int(float(tg.get('layer', '')))))
    except ValueError: layer = 1 if br else -1 if tun else 0
    rw.append({'id': wid, 'refs': r, 'cls': c, 'one': one, 'bridge': br, 'name': tg.get('name') or tg.get('ref') or '', 'ref': tg.get('ref', ''), 'layer': layer, 'tun': tun})
use = collections.Counter()
for w in rw:
    for n in set(w['refs']): use[n] += 1
    use[w['refs'][0]] += 1; use[w['refs'][-1]] += 1
# split each way at junctions; simplify the pieces between
gnodes = {}       # osm id or synthetic -> index
GN = []
def gnode(key, p):
    i = gnodes.get(key)
    if i is None: i = gnodes[key] = len(GN); GN.append(list(p))
    return i
GE = []
syn = 0
for w in rw:
    refs = w['refs']; cut = [0] + [i for i in range(1, len(refs) - 1) if use[refs[i]] >= 2] + [len(refs) - 1]
    for a, b in zip(cut, cut[1:]):
        seg = refs[a:b + 1]; P = [NODE[n] for n in seg]
        if not any(inb(x, z, 50) for x, z in P): continue
        keep = dp(P, 1.6)
        # thin points closer than 7 m (bends stay within the tolerance above)
        out = [keep[0]]
        for q in keep[1:-1]:
            if math.hypot(q[0] - out[-1][0], q[1] - out[-1][1]) >= 7: out.append(q)
        out.append(keep[-1])
        ids = [gnode(seg[0], out[0])]
        for q in out[1:-1]: syn += 1; ids.append(gnode(('s', syn), q))
        ids.append(gnode(seg[-1], out[-1]))
        for u, v in zip(ids, ids[1:]):
            if u != v: GE.append([u, v, w['cls'], w['one'], w['bridge'], w['name'], w['ref'], (w['layer'], w['tun'])])
print('road graph', len(GN), 'nodes', len(GE), 'edges (raw)')
# merge nodes closer than 3 m along an edge (tiny stubs make messy junctions)
par = list(range(len(GN)))
def f(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
for e in GE:
    a, b = e[0], e[1]
    if math.hypot(GN[a][0] - GN[b][0], GN[a][1] - GN[b][1]) < 3.0: par[f(a)] = f(b)
groups = collections.defaultdict(list)
for i in range(len(GN)): groups[f(i)].append(i)
pos = {r: (sum(GN[i][0] for i in g) / len(g), sum(GN[i][1] for i in g) / len(g)) for r, g in groups.items()}
E2 = {}
EX2 = {}   # (layer, tunnel) of each edge, kept beside it so the edge records stay as they were
for a, b, c, one, br, nm, ref, lt in GE:
    a, b = f(a), f(b)
    if a == b: continue
    k = (min(a, b), max(a, b))
    if k in E2:
        o = E2[k]
        if c > o[2]: o[2] = c; o[5] = nm or o[5]
        if o[3] and (o[0], o[1]) != (a, b): o[3] = 0   # one-way both ways = two-way
        continue
    E2[k] = [a, b, c, one, br, nm, ref]; EX2[k] = lt
# keep the network you can drive around: the biggest connected part
adj = collections.defaultdict(list)
for k, e in E2.items(): adj[e[0]].append(e[1]); adj[e[1]].append(e[0])
seen, best = set(), []
for s in adj:
    if s in seen: continue
    comp, st = [], [s]; seen.add(s)
    while st:
        u = st.pop(); comp.append(u)
        for v in adj[u]:
            if v not in seen: seen.add(v); st.append(v)
    if len(comp) > len(best): best = comp
keepn = set(best)
# only what's inside the map (plus a little)
keepn = {n for n in keepn if inb(*pos[n], 30)}
edges = [e for e in E2.values() if e[0] in keepn and e[1] in keepn]
edge_x = [EX2[(min(e[0], e[1]), max(e[0], e[1]))] for e in edges]
# strongly connected for one-ways? drop dead-end one-way stubs that can't be left (traffic would get stuck)
deg = collections.Counter()
for e in edges: deg[e[0]] += 1; deg[e[1]] += 1
nodes_list = sorted({e[0] for e in edges} | {e[1] for e in edges}, key=lambda n: (int(pos[n][1] // 256), int(pos[n][0] // 256), pos[n][1], pos[n][0]))
NI = {n: i for i, n in enumerate(nodes_list)}
NODES = [pos[n] for n in nodes_list]
EDGES = [[NI[e[0]], NI[e[1]]] + e[2:] for e in edges]
print('road graph kept', len(NODES), 'nodes', len(EDGES), 'edges', 'km', round(sum(math.hypot(NODES[a][0] - NODES[b][0], NODES[a][1] - NODES[b][1]) for a, b, *_ in EDGES) / 1000))

# ---------- traffic colours from the traced live-traffic map: fit the picture onto the real roads ----------
m = re.search(r'const PERTH_ROADS = (\[.*?\]);', TRACED, re.S); TR = json.loads(m.group(1))
tl = []   # traced segments in picture px
for r in TR:
    P = [(r[i] / 10, r[i + 1] / 10) for i in range(0, len(r), 3)]; L = [r[i + 2] for i in range(0, len(r) - 2, 3)]
    for (a, b, lv) in zip(P, P[1:], L): tl.append((a, b, lv))
tp = []
for a, b, lv in tl:
    n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 2))
    for k in range(n): t = k / n; tp.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
mp = []
for a, b, c, *_ in EDGES:
    if c < 2: continue
    A, B = NODES[a], NODES[b]; n = max(1, int(math.hypot(B[0] - A[0], B[1] - A[1]) / 15))
    for k in range(n + 1): t = k / n; mp.append((A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t))
G = collections.defaultdict(list)
for i, (x, z) in enumerate(mp): G[(int(x // 100), int(z // 100))].append(i)
def nearest(x, z, R):
    best, bd = None, R * R; ci, cj = int(x // 100), int(z // 100); r = int(R // 100) + 1
    for i in range(ci - r, ci + r + 1):
        for j in range(cj - r, cj + r + 1):
            for k in G.get((i, j), ()):
                d = (mp[k][0] - x) ** 2 + (mp[k][1] - z) ** 2
                if d < bd: bd, best = d, k
    return best
# similarity transform T(p) = s R p + t, starting from the scale the traced map was drawn at
s, th, tx, tz = 14.29, 0.0, -(740 - 0) * 14.29 + 0, -(590) * 14.29
def T(p): c, sn = math.cos(th), math.sin(th); return (s * (c * p[0] - sn * p[1]) + tx, s * (sn * p[0] + c * p[1]) + tz)
for it, R in enumerate([600, 400, 250, 150, 100, 70, 50, 40, 35, 30, 30, 30]):
    pa, pb = [], []
    for p in tp[::3]:
        q = T(p); k = nearest(q[0], q[1], R)
        if k is not None: pa.append(p); pb.append(mp[k])
    n = len(pa); ax = sum(p[0] for p in pa) / n; az = sum(p[1] for p in pa) / n; bx = sum(p[0] for p in pb) / n; bz = sum(p[1] for p in pb) / n
    sxx = sxy = syx = syy = va = 0
    for (p, q) in zip(pa, pb):
        u, v = p[0] - ax, p[1] - az; U, V = q[0] - bx, q[1] - bz
        sxx += u * U; sxy += u * V; syx += v * U; syy += v * V; va += u * u + v * v
    th = math.atan2(sxy - syx, sxx + syy); s = math.hypot(sxy - syx, sxx + syy) / va
    c, sn = math.cos(th), math.sin(th); tx = bx - s * (c * ax - sn * az); tz = bz - s * (sn * ax + c * az)
    err = sum(math.hypot(T(p)[0] - q[0], T(p)[1] - q[1]) for p, q in zip(pa, pb)) / n
    print('fit', it, 'pairs', n, 'scale', round(s, 3), 'rot deg', round(math.degrees(th), 2), 'mean err m', round(err, 1))
TS = [(T(a), T(b), lv) for a, b, lv in tl]
SG = collections.defaultdict(list)
for i, (a, b, lv) in enumerate(TS):
    for gx in range(int(min(a[0], b[0]) // 100) - 1, int(max(a[0], b[0]) // 100) + 2):
        for gz in range(int(min(a[1], b[1]) // 100) - 1, int(max(a[1], b[1]) // 100) + 2): SG[(gx, gz)].append(i)
def seg_d(px, pz, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dz * dz or 1e-9; t = max(0, min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L2))
    return math.hypot(a[0] + dx * t - px, a[1] + dz * t - pz)
nlv = collections.Counter()
for e in EDGES:
    a, b, c = e[0], e[1], e[2]; A, B = NODES[a], NODES[b]; L = math.hypot(B[0] - A[0], B[1] - A[1]) or 1e-9
    ux, uz = (B[0] - A[0]) / L, (B[1] - A[1]) / L; mx, mz = (A[0] + B[0]) / 2, (A[1] + B[1]) / 2
    best, bd = None, 32 if c >= 1 else 14
    for i in SG.get((int(mx // 100), int(mz // 100)), ()):
        p, q, lv = TS[i]; sl = math.hypot(q[0] - p[0], q[1] - p[1]) or 1e-9
        if abs(ux * (q[0] - p[0]) / sl + uz * (q[1] - p[1]) / sl) < 0.8: continue
        d = seg_d(mx, mz, p, q)
        if d < bd: bd, best = d, lv
    lv = best if best is not None else (0 if c >= 1 else -1)
    e.append(lv); nlv[lv] += 1
print('traffic levels', dict(nlv))

# ---------- buildings ----------
def btype(tg, A):
    b = tg.get('building', 'yes'); a = tg.get('amenity', ''); sh = tg.get('shop', '')
    if b in ('house', 'detached', 'semidetached_house', 'bungalow', 'terrace', 'farm', 'cabin', 'residential' if A < 380 else '_'): return 0
    if b in ('garage', 'garages', 'shed', 'carport', 'roof', 'hut', 'kiosk', 'toilets', 'service', 'storage_tank', 'greenhouse'): return 6
    if b in ('apartments', 'residential', 'dormitory', 'hotel'): return 1
    if b in ('retail', 'supermarket', 'commercial') or sh: return 2
    if b in ('office',) or tg.get('office'): return 3
    if b in ('industrial', 'warehouse', 'factory', 'manufacture', 'hangar'): return 4
    if b in ('school', 'university', 'college', 'hospital', 'public', 'civic', 'government', 'church', 'cathedral', 'chapel', 'train_station', 'transportation', 'stadium', 'grandstand', 'sports_hall', 'pavilion') or a in ('school', 'hospital', 'place_of_worship', 'library', 'townhall'): return 5
    return 7   # 'yes': decided by size and area below
def num(v):
    try: return float(re.match(r'[\d.]+', v.replace(',', '.')).group(0))
    except Exception: return None
LU = []   # landuse polygons for typing 'yes' buildings: (bbox, poly, kind)
for wid, (refs, tg) in ways.items():
    k = tg.get('landuse')
    if k in ('residential', 'commercial', 'retail', 'industrial') and refs[0] == refs[-1]:
        P = pts_of(refs)
        if len(P) >= 4: LU.append(((min(p[0] for p in P), min(p[1] for p in P), max(p[0] for p in P), max(p[1] for p in P)), P, k))
LUG = collections.defaultdict(list)
for i, (bb, P, k) in enumerate(LU):
    for gx in range(int(bb[0] // 500), int(bb[2] // 500) + 1):
        for gz in range(int(bb[1] // 500), int(bb[3] // 500) + 1): LUG[(gx, gz)].append(i)
def inpoly(P, x, z):
    c = False; j = len(P) - 1
    for i in range(len(P)):
        xi, zi = P[i]; xj, zj = P[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: c = not c
        j = i
    return c
def landuse_at(x, z):
    for i in LUG.get((int(x // 500), int(z // 500)), ()):
        bb, P, k = LU[i]
        if bb[0] <= x <= bb[2] and bb[1] <= z <= bb[3] and inpoly(P, x, z): return k
    return None
BL = []
def add_bld(P, tg, wid=0):
    if len(P) < 4: return
    if P[0] == P[-1]: P = P[:-1]
    A = area(P)
    if abs(A) < 9 or abs(A) > 250000: return
    if A < 0: P = P[::-1]; A = -A
    cx, cz = centroid(P)
    if not inb(cx, cz): return
    P = dp_ring(P, 0.35)
    if len(P) < 3: return
    if len(P) > 48: P = dp_ring(P, 1.2)
    t = btype(tg, A)
    h = num(tg.get('height', '')) if tg.get('height') else None
    lv = num(tg.get('building:levels', '')) if tg.get('building:levels') else None
    if t == 7:
        lu = landuse_at(cx, cz)
        if lu in ('commercial', 'retail'): t = 2 if A < 2500 else 3
        elif lu == 'industrial': t = 4
        elif A < 420: t = 0
        elif A < 1500: t = 1
        else: t = 2
    if h is None:
        if lv is not None: h = lv * 3.3 + (1.2 if t in (0, 1) else 0.8)
        else: h = {0: 4.6, 1: 9.5, 2: 6.5, 3: 14.0, 4: 8.5, 5: 9.0, 6: 2.8}.get(t, 6)
    h = max(2.4, min(h, 260))
    BL.append((t, round(h, 1), P, cx, cz, A, wid, tg.get('name', '')))
for wid, (refs, tg) in ways.items():
    if 'building' in tg and tg['building'] not in ('no', 'construction', 'proposed', 'demolished') and refs[0] == refs[-1]: add_bld(pts_of(refs), tg, wid)
for tg, ms in rels:
    if 'building' in tg:
        outs, _ = mp_rings(ms)
        for r in outs: add_bld(pts_of(r), tg)
print('buildings', len(BL), collections.Counter(b[0] for b in BL))

# ---------- water ----------
WP = []
def is_water(tg):
    return tg.get('natural') == 'water' or tg.get('waterway') == 'riverbank' or tg.get('landuse') in ('reservoir', 'basin') or ('water' in tg and tg.get('natural') in (None, 'water'))
for wid, (refs, tg) in ways.items():
    if is_water(tg) and refs[0] == refs[-1] and tg.get('intermittent') != 'yes' and tg.get('leisure') != 'swimming_pool': WP.append((pts_of(refs), False))
for tg, ms in rels:
    if is_water(tg):
        outs, ins = mp_rings(ms)
        for r in outs: WP.append((pts_of(r), False))
        for r in ins: WP.append((pts_of(r), True))
# the sea: the coastline (land on its left), closed round past the west edge of the map
cw = [ways[w][0] for w in ways if ways[w][1].get('natural') == 'coastline']
chains = join_rings([]) or []
segs = [list(s) for s in cw]
merged = []
while segs:
    cur = segs.pop(); changed = True
    while changed:
        changed = False
        for i, s2 in enumerate(segs):
            if s2[0] == cur[-1]: cur += s2[1:]; segs.pop(i); changed = True; break
            if s2[-1] == cur[0]: cur = s2[:-1] + cur; segs.pop(i); changed = True; break
    merged.append(cur)
merged.sort(key=len, reverse=True)
sea = None
for ch in merged[:3]:
    P = pts_of(ch)
    if len(P) < 10: continue
    zs = [p[1] for p in P]
    if min(zs) < Z0 - 100 and max(zs) > Z1 + 100:
        # keep the stretch that spans the map from north to south, close it out to the west
        P = [p for p in P]
        far = X0 - 6000
        ring = P + [(far, P[-1][1]), (far, P[0][1])]
        sea = ring; break
if sea: WP.append((sea, False)); print('sea from coastline', len(sea), 'pts')
else: print('NO SEA FOUND')
# rasterise at 4 m: a texel is water if inside an odd number of outer rings, minus inner rings
RES = 4.0
MW, MH = int((X1 - X0) / RES) + 1, int((Z1 - Z0) / RES) + 1
import numpy as np
mask = np.zeros((MH, MW), dtype=np.uint8)
def fill(P, val):
    n = len(P)
    if n < 3: return
    xs = np.array([p[0] for p in P]); zs = np.array([p[1] for p in P])
    r0 = max(0, int((zs.min() - Z0) / RES)); r1 = min(MH - 1, int((zs.max() - Z0) / RES) + 1)
    x1a, z1a = xs, zs; x2a, z2a = np.roll(xs, -1), np.roll(zs, -1)
    for r in range(r0, r1 + 1):
        zc = Z0 + (r + 0.5) * RES
        cond = (z1a > zc) != (z2a > zc)
        if not cond.any(): continue
        xc = x1a[cond] + (zc - z1a[cond]) * (x2a[cond] - x1a[cond]) / (z2a[cond] - z1a[cond])
        xc.sort()
        for a, b in zip(xc[0::2], xc[1::2]):
            c0 = max(0, int(math.ceil((a - X0) / RES - 0.5))); c1 = min(MW - 1, int(math.floor((b - X0) / RES - 0.5)))
            if c1 >= c0: mask[r, c0:c1 + 1] = val
for P, inner in WP:
    if not inner: fill(P, 1)
for P, inner in WP:
    if inner: fill(P, 0)
# small ponds go (they read as puddles); a component must be at least 2500 m2
from collections import deque
lab = np.zeros(mask.shape, dtype=np.int32); comp = 0; removed = 0
H_, W_ = mask.shape
for r in range(H_):
    row = mask[r]
    for c in np.nonzero(row & (lab[r] == 0))[0] if row.any() else []:
        if lab[r, c]: continue
        comp += 1; q = deque([(r, c)]); lab[r, c] = comp; cells = []
        while q:
            y, x = q.popleft(); cells.append((y, x))
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H_ and 0 <= xx < W_ and mask[yy, xx] and not lab[yy, xx]: lab[yy, xx] = comp; q.append((yy, xx))
        if len(cells) * RES * RES < 2500:
            for y, x in cells: mask[y, x] = 0
            removed += 1
print('water mask', MW, 'x', MH, 'water %', round(mask.mean() * 100, 1), 'ponds removed', removed, 'kept', comp - removed)
rle = []
for r in range(MH):
    row = mask[r]; d = np.diff(np.concatenate(([0], row, [0])).astype(np.int8)); st = np.nonzero(d == 1)[0]; en = np.nonzero(d == -1)[0]
    rle.append(','.join(f'{a:x},{b - a:x}' for a, b in zip(st, en)))
WATER_RLE = ';'.join(rle)
print('water rle bytes', len(WATER_RLE))

# ---------- ground: parks, bush, beaches, golf, sports, car parks, airport paving ----------
GK = {}
def gkind(tg):
    l, le, n, a, ae = tg.get('landuse'), tg.get('leisure'), tg.get('natural'), tg.get('amenity'), tg.get('aeroway')
    if n in ('wood', 'scrub', 'heath') or l in ('forest',) or le == 'nature_reserve': return 2
    if n in ('beach', 'sand') : return 3
    if le == 'golf_course' or tg.get('golf') in ('fairway', 'green', 'tee'): return 4
    if le in ('pitch', 'track') and tg.get('surface') in ('tartan', 'synthetic') : return 9
    if le in ('pitch', 'sports_centre', 'stadium') : return 5
    if le in ('park', 'garden', 'playground', 'recreation_ground', 'common', 'dog_park') or l in ('grass', 'recreation_ground', 'village_green', 'meadow', 'cemetery', 'greenfield') or n in ('grassland',): return 1
    if n == 'wetland': return 8
    if a in ('parking',) and tg.get('parking') not in ('underground', 'multi-storey', 'rooftop'): return 6
    if ae in ('apron', 'runway', 'taxiway') : return 7
    if l in ('industrial', 'railway', 'construction', 'brownfield'): return 10
    return None
GP = []
for wid, (refs, tg) in ways.items():
    k = gkind(tg)
    if k is None or refs[0] != refs[-1]: continue
    P = pts_of(refs)
    if len(P) >= 4: GP.append((k, P))
for tg, ms in rels:
    k = gkind(tg)
    if k is None: continue
    outs, _ = mp_rings(ms)
    for r in outs: GP.append((k, pts_of(r)))
# runways and taxiways are lines with a width
for wid, (refs, tg) in ways.items():
    ae = tg.get('aeroway')
    if ae in ('runway', 'taxiway') and refs[0] != refs[-1]:
        P = pts_of(refs); wdt = num(tg.get('width', '')) or (45 if ae == 'runway' else 23)
        for a, b in zip(P, P[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1]) or 1e-9; px, pz = -(b[1] - a[1]) / L * wdt / 2, (b[0] - a[0]) / L * wdt / 2
            GP.append((7, [(a[0] + px, a[1] + pz), (b[0] + px, b[1] + pz), (b[0] - px, b[1] - pz), (a[0] - px, a[1] - pz)]))
G2 = []
for k, P in GP:
    if P and P[0] == P[-1]: P = P[:-1]
    if len(P) < 3: continue
    A = area(P)
    if abs(A) < 60 and k != 7: continue
    xs = [p[0] for p in P]; zs = [p[1] for p in P]
    if max(xs) < X0 or min(xs) > X1 or max(zs) < Z0 or min(zs) > Z1: continue
    P = dp_ring(P if A > 0 else P[::-1], 1.5 if k != 7 else 0.5)
    if len(P) >= 3: G2.append((k, P))
print('ground polygons', len(G2), collections.Counter(k for k, P in G2))

# ---------- trees, places, points of interest ----------
TREES = []
for i, (la, lo, tg) in ntags.items():
    if tg.get('natural') == 'tree':
        x, z = proj(la, lo)
        if inb(x, z): TREES.append((x, z))
PLACES = []
for i, (la, lo, tg) in ntags.items():
    if tg.get('place') in ('suburb', 'neighbourhood', 'quarter', 'city', 'town') and tg.get('name'):
        x, z = proj(la, lo)
        if inb(x, z, 800): PLACES.append((tg['name'] if tg.get('place') != 'city' else 'Perth City', x, z, tg.get('place')))
POI = []
def poi(kind, name, x, z, extra=None):
    if inb(x, z): POI.append({'k': kind, 'n': name or '', 'x': round(x, 1), 'z': round(z, 1), **(extra or {})})
def pkind(tg):
    a = tg.get('amenity'); sh = tg.get('shop'); tu = tg.get('tourism'); cu = (tg.get('cuisine') or '').lower(); le = tg.get('leisure'); ae = tg.get('aeroway')
    if a == 'fuel': return 'fuel'
    if a == 'fast_food' or a == 'restaurant':
        if 'fish' in cu or 'seafood' in cu: return 'fish'
        if 'pizza' in cu: return 'pizza'
        if 'burger' in cu: return 'burger'
        return 'takeaway' if a == 'fast_food' else 'restaurant'
    if a == 'cafe': return 'cafe'
    if a == 'ice_cream' or sh == 'ice_cream': return 'icecream'
    if a in ('pub', 'bar', 'biergarten'): return 'pub'
    if a == 'bank': return 'bank'
    if a == 'pharmacy' or sh == 'chemist': return 'pharmacy'
    if a == 'hospital': return 'hospital'
    if a == 'police': return 'police'
    if a == 'fire_station': return 'firestation'
    if a == 'cinema': return 'cinema'
    if a == 'school': return 'school'
    if a == 'car_repair' or sh == 'car_repair': return 'mech'
    if sh == 'bakery': return 'bakery'
    if sh == 'supermarket': return 'supermarket'
    if sh in ('convenience', 'deli', 'kiosk', 'newsagent'): return 'deli'
    if sh == 'car': return 'cardealer'
    if sh == 'jewelry': return 'jewel'
    if sh in ('clothes', 'costume', 'fashion', 'shoes'): return 'clothes'
    if sh in ('hardware', 'outdoor', 'weapons', 'hunting', 'doityourself'): return 'hunt'
    if sh in ('electronics', 'mobile_phone', 'computer'): return 'electronics'
    if sh in ('bicycle',): return 'bikes'
    if le == 'fitness_centre': return 'gym'
    if tu == 'hotel': return 'hotel'
    if tu in ('museum', 'gallery'): return 'museum'
    if tu in ('attraction', 'viewpoint', 'zoo', 'aquarium') or tg.get('historic') in ('monument', 'memorial') or tg.get('man_made') in ('tower', 'lighthouse'): return 'sight'
    if le == 'stadium': return 'stadium'
    if ae == 'terminal': return 'terminal'
    if ae == 'parking_position': return 'stand'
    if ae == 'gate': return 'gate'
    if tg.get('railway') == 'station' or tg.get('public_transport') == 'station': return 'station'
    if a == 'lifeguard' or tg.get('emergency') == 'lifeguard_tower' or tg.get('emergency') == 'lifeguard': return 'lifeguard'
    return None
NAMED = {'sight', 'museum', 'stadium', 'terminal', 'station', 'gate', 'stand', 'hospital'}
for i, (la, lo, tg) in ntags.items():
    k = pkind(tg)
    if k is None: continue
    if k in ('sight',) and not tg.get('name'): continue
    x, z = proj(la, lo); poi(k, (tg.get('name') or tg.get('ref') or '') if k in NAMED else '', x, z)
for wid, (refs, tg) in ways.items():
    if refs[0] != refs[-1]: continue
    k = pkind(tg)
    if k is None or k in ('stand', 'gate'): continue
    P = pts_of(refs)
    if len(P) < 4: continue
    cx, cz = centroid(P[:-1]); A = abs(area(P[:-1]))
    poi(k, (tg.get('name') or tg.get('ref') or '') if k in NAMED else '', cx, cz, {'a': round(A)})
print('trees', len(TREES), 'places', len(PLACES), 'poi', collections.Counter(p['k'] for p in POI))
pickle.dump({'fit': (s, th, tx, tz), 'bounds': (X0, X1, Z0, Z1), 'origin': (LAT0, LON0, MLAT, MLON), 'nodes': NODES, 'edges': EDGES, 'bl': BL, 'edge_x': edge_x, 'water': (WATER_RLE, MW, MH, RES), 'ground': G2, 'trees': TREES, 'places': PLACES, 'poi': POI}, open(OUT + '/built.pkl', 'wb'), protocol=4)
np.save(OUT + '/watermask.npy', mask)
print('saved')
