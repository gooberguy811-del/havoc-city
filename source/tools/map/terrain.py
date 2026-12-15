# Perth's ground: real heights on a 10 m grid, smoothed and exaggerated so the city feels as hilly as it is;
# every road's own smooth profile (grade limits, bridges over what they cross, tunnels under it); and the
# ground cut and filled so it meets the roads.
# usage: python3 -I terrain.py osmout tiledir [exaggeration]
#   reads osmout/built.pkl, osmout/watermask.npy and the zoom-15 Terrarium tiles in tiledir (z_x_y.png)
#   writes osmout/terrain.pkl, plus pictures to look at: osmout/ter_*.png
import sys, os, math, pickle, collections, itertools, time
import numpy as np
from PIL import Image

OUT, TD = sys.argv[1], sys.argv[2]
EXAG = float(sys.argv[3]) if len(sys.argv) > 3 else 1.5
t0 = time.time()
d = pickle.load(open(OUT + '/built.pkl', 'rb'))
X0, X1, Z0, Z1 = d['bounds']; LAT0, LON0, MLAT, MLON = d['origin']
NODES, EDGES = d['nodes'], d['edges']
EX = d.get('edge_x') or [(1 if e[4] else 0, 0) for e in EDGES]   # (layer, tunnel) per edge
HW = 6.0                       # half a carriageway, as the game draws it
FOOT = HW + 2.4                # out to the back of the footpath
SEP = 7.0                      # road surface to road surface where one crosses over another
S = 10                         # grid step (m)
M = 600                        # grid margin past the map's edges
EAST = 13400                   # the grid runs on east under the start of the hills (35h-hills.js) so the two blend
GX0 = int(math.floor((X0 - M) / S) * S); GZ0 = int(math.floor((Z0 - M) / S) * S)
NX = int(math.ceil((EAST - GX0) / S)); NZ = int(math.ceil((Z1 + M - GZ0) / S))
gx = GX0 + np.arange(NX + 1) * S; gz = GZ0 + np.arange(NZ + 1) * S
print('grid %d x %d vertices from (%d, %d), step %d m' % (NX + 1, NZ + 1, GX0, GZ0, S))

# ---------- the source heights: Terrarium tiles (height = R*256 + G + B/256 - 32768) ----------
Z = 15; N2 = 2 ** Z
tiles = [f for f in os.listdir(TD) if f.endswith('.png')]
def txy(f): p = f[:-4].split('_'); return int(p[1]), int(p[2])
xs = sorted({txy(f)[0] for f in tiles}); ys = sorted({txy(f)[1] for f in tiles}); tx0, ty0 = xs[0], ys[0]
MOS = np.full(((ys[-1] - ty0 + 1) * 256, (xs[-1] - tx0 + 1) * 256), np.nan, np.float32)
for f in tiles:
    x, y = txy(f); a = np.asarray(Image.open(os.path.join(TD, f)).convert('RGB'), np.float32)
    MOS[(y - ty0) * 256:(y - ty0 + 1) * 256, (x - tx0) * 256:(x - tx0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
bad = ~(MOS > -50) | ~(MOS < 400)
print('tiles', len(tiles), 'holes (no data or absurd)', int(bad.sum()))
# list the holes that get filled: joined up in 8-pixel blocks, the biggest first, with the nearest named place
def list_holes():
    B = 8; hb, wb = bad.shape[0] // B, bad.shape[1] // B
    blk = bad[:hb * B, :wb * B].reshape(hb, B, wb, B).any(axis=(1, 3)); seen = np.zeros_like(blk); out = []
    for sy, sx in zip(*np.nonzero(blk)):
        if seen[sy, sx]: continue
        q = [(sy, sx)]; seen[sy, sx] = True; cells = []
        while q:
            y, x = q.pop(); cells.append((y, x))
            for ny, nx_ in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < hb and 0 <= nx_ < wb and blk[ny, nx_] and not seen[ny, nx_]: seen[ny, nx_] = True; q.append((ny, nx_))
        ys_, xs_ = np.array(cells).T; px_n = int(sum(bad[y * B:(y + 1) * B, x * B:(x + 1) * B].sum() for y, x in cells))
        def game(py, px):
            lon = (tx0 + px / 256) / N2 * 360 - 180; lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty0 + py / 256) / N2))))
            return (lon - LON0) * MLON, -(lat - LAT0) * MLAT
        ax, az = game(ys_.min() * B, xs_.min() * B); bx_, bz = game((ys_.max() + 1) * B, (xs_.max() + 1) * B)
        cx, cz = (ax + bx_) / 2, (az + bz) / 2
        if bx_ < X0 - M or ax > EAST or bz < Z0 - M or az > Z1 + M: continue
        near = min(d['places'], key=lambda p: (p[1] - cx) ** 2 + (p[2] - cz) ** 2)
        out.append((px_n, ax, az, bx_, bz, near[0]))
    out.sort(key=lambda o: -o[0])
    for n_, ax, az, bx_, bz, nm in out[:12]: print('  filled %7d px (about %5.0f m2) x %6.0f..%6.0f z %6.0f..%6.0f near %s' % (n_, n_ * 4.0, ax, bx_, az, bz, nm))
    print('  holes inside the grid: %d areas' % len(out))
list_holes()
MOS[bad] = np.nan
# big buildings: in places the source sees roofs, not ground (SRTM where there's no LiDAR), so an airport terminal or a
# warehouse would stand up as a hill, and the exaggeration makes it a big one. Their footprints, and 15 m round them, are cut out
# and filled from the ground round them like any other hole.
from PIL import ImageDraw
def to_px(x, z):
    lon = LON0 + x / MLON; lat = LAT0 - z / MLAT
    px = ((lon + 180) / 360 * N2 - tx0) * 256
    py = ((1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * N2 - ty0) * 256
    return px, py
BIG = [b for b in d['bl'] if b[5] >= 1500]
bim = Image.new('L', (MOS.shape[1], MOS.shape[0]), 0); bdraw = ImageDraw.Draw(bim)
for b in BIG: bdraw.polygon([to_px(x, z) for x, z in b[2]], fill=255)
BM = np.asarray(bim) > 0
for _ in range(3):                         # 3 pixels, about 15 m
    G_ = BM.copy(); G_[1:] |= BM[:-1]; G_[:-1] |= BM[1:]; G_[:, 1:] |= BM[:, :-1]; G_[:, :-1] |= BM[:, 1:]; BM = G_
BEFORE = MOS.copy(); MOS[BM] = np.nan
print('big buildings cut out of the heights: %d (%.1f%% of the pixels)' % (len(BIG), BM.mean() * 100))
# fill holes from their neighbours, growing in from the edges
for _ in range(64):
    m = np.isnan(MOS)
    if not m.any(): break
    P = np.pad(MOS, 1, mode='edge'); acc = np.zeros_like(MOS); cnt = np.zeros_like(MOS)
    for dy in (0, 1, 2):
        for dx in (0, 1, 2):
            v = P[dy:dy + MOS.shape[0], dx:dx + MOS.shape[1]]; ok = ~np.isnan(v); acc[ok] += v[ok]; cnt[ok] += 1
    fill = m & (cnt > 0); MOS[fill] = acc[fill] / cnt[fill]
# how much the biggest roof-hills came down (raw metres, before the exaggeration)
drop = []
for b in BIG:
    px, py = to_px(b[3], b[4]); px, py = int(px), int(py)
    if 1 <= py < MOS.shape[0] - 1 and 1 <= px < MOS.shape[1] - 1:
        dd = np.nanmean(BEFORE[py - 1:py + 2, px - 1:px + 2] - MOS[py - 1:py + 2, px - 1:px + 2]); drop.append((float(dd), b))
drop.sort(key=lambda t: -t[0])
print('  roofs that read as ground, came down more than 3 m: %d of %d' % (sum(1 for dd, _ in drop if dd > 3), len(drop)))
for dd, b in drop[:10]:
    near = min(d['places'], key=lambda p: (p[1] - b[3]) ** 2 + (p[2] - b[4]) ** 2)
    print('    %5.1f m  %-34s %6.0f m2 at (%.0f, %.0f) near %s' % (dd, (b[7] or '(no name)')[:34], b[5], b[3], b[4], near[0]))
def sample(x, z):
    lon = LON0 + x / MLON; lat = LAT0 - z / MLAT
    px = ((lon + 180) / 360 * N2 - tx0) * 256 - 0.5
    py = ((1 - np.log(np.tan(np.radians(lat)) + 1 / np.cos(np.radians(lat))) / np.pi) / 2 * N2 - ty0) * 256 - 0.5
    x0 = np.clip(np.floor(px).astype(int), 0, MOS.shape[1] - 2); y0 = np.clip(np.floor(py).astype(int), 0, MOS.shape[0] - 2)
    fx = np.clip(px - x0, 0, 1); fy = np.clip(py - y0, 0, 1)
    return MOS[y0, x0] * (1 - fx) * (1 - fy) + MOS[y0, x0 + 1] * fx * (1 - fy) + MOS[y0 + 1, x0] * (1 - fx) * fy + MOS[y0 + 1, x0 + 1] * fx * fy
GXX, GZZ = np.meshgrid(gx.astype(np.float64), gz.astype(np.float64))
RAW = sample(GXX, GZZ).astype(np.float64)

# ---------- water, from the map's own mask (it decides where the river and the sea are) ----------
WM = np.load(OUT + '/watermask.npy'); MH, MW = WM.shape; RES = d['water'][3]
def wet_at(x, z):
    u = np.clip(((x - X0) / RES).astype(int), 0, MW - 1); v = np.clip(((z - Z0) / RES).astype(int), 0, MH - 1)
    w = WM[v, u] > 0
    outside = (x < X0) | (x > X1) | (z < Z0) | (z > Z1)
    return np.where(outside & (x >= X0 + 560), False, w)   # past the edges only the Indian Ocean goes on
WET = wet_at(GXX, GZZ)
print('wet vertices %.1f%%' % (WET.mean() * 100))

# ---------- smooth and exaggerate ----------
def box(A, r, axis):
    c = np.cumsum(np.pad(A, [(r + 1, r) if a == axis else (0, 0) for a in range(2)], mode='edge'), axis=axis)
    n = A.shape[axis]
    return (np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis) - np.take(c, np.arange(0, n), axis=axis)) / (2 * r + 1)
def blur(A, r, passes=3):
    for _ in range(passes): A = box(box(A, r, 0), r, 1)
    return A
LAND = np.where(WET, 0.0, np.maximum(RAW, 0))   # the water's surface counts as sea level (and the sea floor isn't land)
NAT = blur(LAND, 4) * EXAG                 # three 90 m boxes: about an 80 m Gaussian, which irons out the speckle
# within reach of the water the land comes down to meet it
dist = np.where(WET, 0.0, 1e9)
step = np.array([[1.414, 1, 1.414], [1, 0, 1], [1.414, 1, 1.414]]) * S
for _ in range(30):                        # chamfer distance, good to 300 m
    P = np.pad(dist, 1, mode='edge'); nd = dist.copy()
    for dy in range(3):
        for dx in range(3):
            if dy == 1 and dx == 1: continue
            nd = np.minimum(nd, P[dy:dy + dist.shape[0], dx:dx + dist.shape[1]] + step[dy, dx])
    dist = nd
NAT = np.minimum(NAT, 0.3 + 0.5 * np.maximum(dist - 4, 0))
NAT[WET] = -2.5
# fade out past the map's edges (to the hills' own ground in the east)
fade = np.ones_like(NAT)
fade *= np.clip((GXX - (X0 - M + 60)) / 480, 0, 1); fade *= np.clip(((Z1 + M - 60) - GZZ) / 480, 0, 1); fade *= np.clip((GZZ - (Z0 - M + 60)) / 480, 0, 1)
fade *= np.clip((EAST - 100 - GXX) / 1200, 0, 1)
fade = fade * fade * (3 - 2 * fade)
NAT = np.where(WET, NAT, NAT * fade)
print('ground: %.1f .. %.1f m (x%.1f), took %.1f s' % (NAT.min(), NAT.max(), EXAG, time.time() - t0))
def hat(H, x, z):   # bilinear, on the grid's own triangles (as the game samples it)
    fx = (x - GX0) / S; fz = (z - GZ0) / S
    i = np.clip(np.floor(fx).astype(int), 0, NX - 1); j = np.clip(np.floor(fz).astype(int), 0, NZ - 1)
    tx = np.clip(fx - i, 0, 1); tz = np.clip(fz - j, 0, 1)
    a = H[j, i]; b = H[j, i + 1]; c = H[j + 1, i]; e = H[j + 1, i + 1]
    return np.where(tx > tz, a + (b - a) * tx + (e - b) * tz, a + (c - a) * tz + (e - c) * tx)

# ---------- the roads: points every 20 m or less along each edge ----------
NN = len(NODES)
ncls = np.zeros(NN, int); nground = np.zeros(NN, bool); ntun = np.zeros(NN, bool)
px = [p[0] for p in NODES]; pz = [p[1] for p in NODES]
pcls = [0] * NN; pkind = [0] * NN   # 0 ground, 1 bridge, 2 tunnel
seg_i, seg_j, seg_e = [], [], []
edge_pts = []                       # per edge: the interior point ids
for ei, e in enumerate(EDGES):
    a, b, c = e[0], e[1], e[2]; layer, tun = EX[ei]; br = bool(e[4])
    kind = 2 if tun else 1 if br else 0
    ncls[a] = max(ncls[a], c); ncls[b] = max(ncls[b], c)
    if kind == 0: nground[a] = nground[b] = True
    if kind == 2: ntun[a] = ntun[b] = True
    A, B = NODES[a], NODES[b]; L = math.hypot(B[0] - A[0], B[1] - A[1]); n = max(1, int(math.ceil(L / 20)))
    ids = []
    for k in range(1, n):
        t = k / n; ids.append(len(px)); px.append(A[0] + (B[0] - A[0]) * t); pz.append(A[1] + (B[1] - A[1]) * t); pcls.append(c); pkind.append(kind)
    edge_pts.append(ids)
    ch = [a] + ids + [b]
    for u, v in zip(ch, ch[1:]): seg_i.append(u); seg_j.append(v); seg_e.append(ei)
for i in range(NN):
    pcls[i] = ncls[i]; pkind[i] = 0 if nground[i] else 2 if ntun[i] else 1   # a node joins the ground if any ground road meets it
px = np.array(px); pz = np.array(pz); pcls = np.array(pcls); pkind = np.array(pkind)
si = np.array(seg_i); sj = np.array(seg_j); se = np.array(seg_e)
sd = np.hypot(px[sj] - px[si], pz[sj] - pz[si]) + 1e-6
scls = np.array([EDGES[e][2] for e in se]); skind = np.array([2 if EX[e][1] else 1 if EDGES[e][4] else 0 for e in se])
slayer = np.array([EX[e][0] for e in se])
NP = len(px); print('road points', NP, 'segments', len(si))
T = hat(NAT, px, pz)
pwet = wet_at(px, pz)
# how much each class holds to the ground, how smooth it runs, how steep it may get
WT = np.array([1.0, 0.6, 0.5, 0.4, 0.22, 0.1]); WS = np.array([1.0, 1.5, 2.0, 2.5, 5.0, 9.0]); GR = np.array([0.18, 0.16, 0.13, 0.11, 0.08, 0.06])
wt = WT[pcls] * (pkind == 0); ws = WS[pcls]
wt = np.where(pwet & (pkind == 0), 0.05, wt)   # roads over the water (causeways) float on their neighbours
sgr = GR[scls]

# ---------- crossings: where one road passes over another without meeting it ----------
cell = 40.0; grid = collections.defaultdict(list)
for k in range(len(si)):
    x0_, x1_ = sorted((px[si[k]], px[sj[k]])); z0_, z1_ = sorted((pz[si[k]], pz[sj[k]]))
    for a in range(int(x0_ // cell), int(x1_ // cell) + 1):
        for b in range(int(z0_ // cell), int(z1_ // cell) + 1): grid[(a, b)].append(k)
cross = set()
for lst in grid.values():
    for ii in range(len(lst)):
        p = lst[ii]
        for q in lst[ii + 1:]:
            if p > q: p_, q_ = q, p
            else: p_, q_ = p, q
            if (p_, q_) in cross: continue
            a, b, c, e = si[p_], sj[p_], si[q_], sj[q_]
            if len({a, b, c, e}) < 4: continue
            if se[p_] == se[q_]: continue
            ax, az, bx, bz = px[a], pz[a], px[b], pz[b]; cx, cz, ex, ez = px[c], pz[c], px[e], pz[e]
            den = (bx - ax) * (ez - cz) - (bz - az) * (ex - cx)
            if abs(den) < 1e-9: continue
            t = ((cx - ax) * (ez - cz) - (cz - az) * (ex - cx)) / den; u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den
            if 0 < t < 1 and 0 < u < 1: cross.add((p_, q_))
CR = []
for p, q in cross:
    a, b, c, e = si[p], sj[p], si[q], sj[q]
    ax, az, bx, bz = px[a], pz[a], px[b], pz[b]; cx, cz, ex, ez = px[c], pz[c], px[e], pz[e]
    den = (bx - ax) * (ez - cz) - (bz - az) * (ex - cx)
    t = ((cx - ax) * (ez - cz) - (cz - az) * (ex - cx)) / den; u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den
    lp, lq = slayer[p], slayer[q]; kp, kq = skind[p], skind[q]
    if lp == lq:
        if kp == kq: continue                  # same level, no bridge or tunnel: the map draws them as meeting
        up = p if kp == 1 or kq == 2 else q
    else: up = p if lp > lq else q
    lo = q if up == p else p; tu = t if up == p else u; tl = u if up == p else t
    # who moves: a bridge rises, a tunnel sinks; otherwise a road below ground level sinks and the rest rise
    ku, kl = skind[up], skind[lo]
    f = 1.0 if ku == 1 and kl != 2 else 0.0 if kl == 2 and ku != 1 else 0.5 if ku == 1 and kl == 2 else (0.0 if slayer[lo] < 0 else 1.0 if slayer[up] > 0 else 0.5)
    CR.append((up, tu, lo, tl, f))
CR = np.array(CR, dtype=np.float64).reshape(-1, 5)
print('crossings to separate', len(CR), 'took %.1f s' % (time.time() - t0))

# ---------- neighbours: separate ground roads side by side keep within reach of each other's height ----------
# (otherwise a weakly tied road can drift up a slope and leave the ground between it and its neighbour as a pit)
NBR, NGC = 24.0, 0.3            # how near, and how far apart in height: 0.3 m per metre between them, plus 0.3 m
inc = [[] for _ in range(NP)]
for ei, ids in enumerate(edge_pts):
    for p in ids: inc[p].append(ei)
for ei, e in enumerate(EDGES): inc[e[0]].append(ei); inc[e[1]].append(ei)
nok = [pkind[p] == 0 and not pwet[p] and all(not EX[e][1] and not EDGES[e][4] and EX[e][0] == 0 for e in inc[p]) for p in range(NP)]
cells = collections.defaultdict(list)
for p in range(NP):
    if nok[p]: cells[(int(px[p] // NBR), int(pz[p] // NBR))].append(p)
PA, PB, PD = [], [], []
for (cx, cz), lst in cells.items():
    for ox, oz in ((0, 0), (1, 0), (0, 1), (1, 1), (1, -1)):
        oth = cells.get((cx + ox, cz + oz))
        if not oth: continue
        for ii, p in enumerate(lst):
            sp = inc[p]
            for q in (lst[ii + 1:] if (ox, oz) == (0, 0) else oth):
                dd_ = math.hypot(px[p] - px[q], pz[p] - pz[q])
                if dd_ < NBR and not any(e in sp for e in inc[q]): PA.append(p); PB.append(q); PD.append(dd_)
PA = np.array(PA, int); PB = np.array(PB, int); PD = np.array(PD); PLIM = NGC * PD + 0.3
# the two halves of a divided road (same name, side by side, running the same way) are held much closer: 0.06 m per metre
# between them, plus 0.25 m, so the median is a kerb rather than a retaining wall
NSC = 0.06
pdir = {}
for ei, ids in enumerate(edge_pts):
    e = EDGES[ei]; A, B = NODES[e[0]], NODES[e[1]]; L = math.hypot(B[0] - A[0], B[1] - A[1]) or 1.0
    for p in ids: pdir[p] = ((B[0] - A[0]) / L, (B[1] - A[1]) / L, e[5])
# a node where a road just bends (or ends) runs the way the road does there; junctions have their own surfaces
for n in range(NN):
    es = inc[n]
    if not 1 <= len(es) <= 2: continue
    vx = vz = 0.0
    for k, ei in enumerate(es):
        e = EDGES[ei]; A, B = NODES[e[0]], NODES[e[1]]; L = math.hypot(B[0] - A[0], B[1] - A[1]) or 1.0
        ox, oz = ((B[0] - A[0]) / L, (B[1] - A[1]) / L) if e[0] == n else ((A[0] - B[0]) / L, (A[1] - B[1]) / L)
        s = -1 if k == 0 else 1; vx += s * ox; vz += s * oz
    L = math.hypot(vx, vz)
    if L < 0.5: continue
    nm = EDGES[es[0]][5] if all(EDGES[ei][5] == EDGES[es[0]][5] for ei in es) else ''
    pdir[n] = (vx / L, vz / L, nm)
SPL =np.array([bool(a in pdir and b in pdir and pdir[a][2] and pdir[a][2] == pdir[b][2] and abs(pdir[a][0] * pdir[b][0] + pdir[a][1] * pdir[b][1]) > 0.94)
                for a, b in zip(PA.tolist(), PB.tolist())], bool) if len(PA) else np.zeros(0, bool)
if len(PA): PLIM = np.where(SPL, NSC * PD + 0.25, PLIM)
# so are any two roads running side by side close enough that one's carriageway and footpath (8.4 m out from the middle)
# reach over the other's (6 m): a service road beside a main road, a slip road. Otherwise the higher one's retaining wall
# stands in the lower one's lane
CLOSE_D, NCL = 14.4, 0.03
CLS = np.array([bool(a in pdir and b in pdir and abs(pdir[a][0] * pdir[b][0] + pdir[a][1] * pdir[b][1]) > 0.9)
                for a, b in zip(PA.tolist(), PB.tolist())], bool) & (PD < CLOSE_D) & ~SPL if len(PA) else np.zeros(0, bool)
# where one's footpath reaches into the other's lanes, a car crosses the difference as a step: keep it to a kerb's
# height (0.03 m per metre between them, plus 0.2 m), for the two halves of a divided road as much as anything else
if len(PA): PLIM = np.where(CLS | (SPL & (PD < CLOSE_D)), NCL * PD + 0.2, PLIM)
print('neighbouring road points held together: %d pairs (%d of them the two halves of a divided road, %d of other roads side by side), took %.1f s' % (len(PA), int(SPL.sum()), int(CLS.sum()), time.time() - t0))

# ---------- solve the heights ----------
y = T.copy()
y[(pkind == 2)] = T[pkind == 2] - 9
y[(pkind == 1)] = T[pkind == 1] + 4
deg = np.bincount(np.concatenate([si, sj]), minlength=NP).astype(np.float64)
def project(y, strict):
    # neighbours (soft: the grade limits below have the last word)
    if len(PA):
        dy = y[PB] - y[PA]; ex = np.abs(dy) - PLIM; m = ex > 0
        if m.any():
            corr = np.sign(dy[m]) * ex[m] / 2; acc = np.zeros(NP); cnt = np.zeros(NP)
            np.add.at(acc, PA[m], corr); np.add.at(acc, PB[m], -corr); np.add.at(cnt, PA[m], 1); np.add.at(cnt, PB[m], 1)
            y += np.where(cnt > 0, acc / np.maximum(cnt, 1), 0)
    # grade limits
    for _ in range(4 if not strict else 12):
        dy = y[sj] - y[si]; lim = sgr * sd; ex = np.abs(dy) - lim
        m = ex > 0
        if not m.any(): break
        corr = np.where(m, np.sign(dy) * ex / 2, 0)
        acc = np.zeros(NP); cnt = np.zeros(NP)
        np.add.at(acc, si[m], corr[m]); np.add.at(acc, sj[m], -corr[m]); np.add.at(cnt, si[m], 1); np.add.at(cnt, sj[m], 1)
        y += np.where(cnt > 0, acc / np.maximum(cnt, 1), 0)
    # one over another
    if len(CR):
        up = CR[:, 0].astype(int); tu = CR[:, 1]; lo = CR[:, 2].astype(int); tl = CR[:, 3]; f = CR[:, 4]
        yu = y[si[up]] * (1 - tu) + y[sj[up]] * tu; yl = y[si[lo]] * (1 - tl) + y[sj[lo]] * tl
        gap = SEP - (yu - yl); m = gap > 0
        if m.any():
            acc = np.zeros(NP); cnt = np.zeros(NP); g = gap[m]
            for ids, sgn, w in ((si[up[m]], 1, f[m]), (sj[up[m]], 1, f[m]), (si[lo[m]], -1, 1 - f[m]), (sj[lo[m]], -1, 1 - f[m])):
                np.add.at(acc, ids, sgn * w * g * 1.05); np.add.at(cnt, ids, 1)
            y += np.where(cnt > 0, acc / np.maximum(cnt, 1), 0)
    # decks above the ground and the water, tunnels under it
    b = pkind == 1; y[b] = np.maximum(y[b], T[b] + 0.5); y[b & pwet] = np.maximum(y[b & pwet], 4.5)
    w = (pkind == 0) & pwet; y[w] = np.maximum(y[w], 0.8)
    t = pkind == 2; y[t] = np.minimum(y[t], T[t] - 8.5)
    return y
for it in range(700):
    nb = np.zeros(NP); np.add.at(nb, si, y[sj]); np.add.at(nb, sj, y[si])
    avg = nb / np.maximum(deg, 1)
    y = (wt * T + ws * avg) / (wt + ws)
    y = project(y, False)
for it in range(60): y = project(y, True)
dy = y[sj] - y[si]; over = np.abs(dy) - sgr * sd
yu = y[si[CR[:, 0].astype(int)]] * (1 - CR[:, 1]) + y[sj[CR[:, 0].astype(int)]] * CR[:, 1] if len(CR) else np.zeros(0)
yl = y[si[CR[:, 2].astype(int)]] * (1 - CR[:, 3]) + y[sj[CR[:, 2].astype(int)]] * CR[:, 3] if len(CR) else np.zeros(0)
print('solved in %.1f s: grade over the limit on %d segments (worst %.2f m), crossings short of %.0f m: %d (worst %.2f m)' % (
    time.time() - t0, int((over > 0.05).sum()), max(0, over.max()), SEP, int(((yu - yl) < SEP - 0.1).sum()), max(0, (SEP - (yu - yl)).max()) if len(CR) else 0))
if len(PA):
    nx_ = np.abs(y[PB] - y[PA]) - PLIM
    print('neighbours further apart in height than allowed: %d of %d pairs (worst %.2f m over); divided roads: %d of %d (worst %.2f m over); side by side: %d of %d (worst %.2f m over)' % (
        int((nx_ > 0.1).sum()), len(PA), max(0.0, nx_.max()), int((nx_[SPL] > 0.1).sum()), int(SPL.sum()), max(0.0, nx_[SPL].max()) if SPL.any() else 0.0,
        int((nx_[CLS] > 0.1).sum()), int(CLS.sum()), max(0.0, nx_[CLS].max()) if CLS.any() else 0.0))
g0 = pkind == 0
dev = (y - T)[g0 & ~pwet]
print('ground roads vs the ground: fill p99 %.1f m, cut p99 %.1f m, |dev| p50 %.2f m' % (np.percentile(dev, 99), -np.percentile(dev, 1), np.percentile(np.abs(dev), 50)))
gr = np.abs(dy) / sd
for c in range(6): print('  class %d grade p50 %.1f%% p95 %.1f%% max %.1f%%' % (c, np.percentile(gr[scls == c], 50) * 100, np.percentile(gr[scls == c], 95) * 100, gr[scls == c].max() * 100))
for k in np.argsort(-over)[:8]: print('    over the limit: (%.0f, %.0f) class %d kind %d len %.1f m, rise %.2f m, %s' % (px[si[k]], pz[si[k]], scls[k], skind[k], sd[k], dy[k], EDGES[se[k]][5]))

# ---------- cut and fill the ground to meet the roads ----------
H = NAT.copy(); HARD = np.full_like(H, 1e9)
# Each ground road as a whole: a vertex beside it takes the road's height at the nearest point (not the lowest point
# within reach, which on a steep street is the road 16 m further down, and leaves the footpath standing on a wall).
# Between different roads the lower one wins, so the ground never comes up through it.
RH = FOOT + S * 0.75
BD = np.full_like(H, 1e9); BY = np.zeros_like(H)
gs = np.nonzero(skind == 0)[0]
for e_, run in itertools.groupby(gs, key=lambda k: se[k]):
    subs = []
    for k in run:
        a, b = si[k], sj[k]; ax, az, bx, bz = px[a], pz[a], px[b], pz[b]; ya, yb = y[a], y[b]
        i0 = max(0, int((min(ax, bx) - RH - S - GX0) // S)); i1 = min(NX, int((max(ax, bx) + RH + S - GX0) // S) + 1)
        j0 = max(0, int((min(az, bz) - RH - S - GZ0) // S)); j1 = min(NZ, int((max(az, bz) + RH + S - GZ0) // S) + 1)
        if i0 > i1 or j0 > j1: continue
        X = GXX[j0:j1 + 1, i0:i1 + 1]; Zg = GZZ[j0:j1 + 1, i0:i1 + 1]
        dx, dz = bx - ax, bz - az; L2 = dx * dx + dz * dz
        t = np.clip(((X - ax) * dx + (Zg - az) * dz) / L2, 0, 1); dd = np.hypot(ax + dx * t - X, az + dz * t - Zg)
        sub = (slice(j0, j1 + 1), slice(i0, i1 + 1)); subs.append(sub)
        m = dd < BD[sub]; BD[sub] = np.where(m, dd, BD[sub]); BY[sub] = np.where(m, ya + (yb - ya) * t - 0.25, BY[sub])
    for sub in subs:   # this road done: into HARD, and clear the scratch for the next
        if BD[sub].min() >= 1e8: continue
        hard = (BD[sub] <= RH) & ~WET[sub]
        HARD[sub] = np.where(hard, np.minimum(HARD[sub], BY[sub]), HARD[sub]); BD[sub] = 1e9
# the corrections spread into the blocks between the roads (a screened Laplace), so a block sits with its streets
FIX = (HARD < 1e8) | WET
D = np.where(HARD < 1e8, HARD - NAT, 0.0).astype(np.float32)
Dfix = D.copy()
for it in range(500):
    P = np.pad(D, 1, mode='edge')
    D = (P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) * (0.25 * 0.996)
    D = np.where(FIX, Dfix, D)
H = NAT + D
H = np.where(HARD < 1e8, HARD, H)
H[WET] = np.minimum(H[WET], -1.6)
print('ground cut and filled to the roads, took %.1f s; ground %.1f .. %.1f m' % (time.time() - t0, H.min(), H.max()))

# ---------- save ----------
NODE_Y = y[:NN]
EDGE_Y = [[float(y[i]) for i in ids] for ids in edge_pts]
pickle.dump({'S': S, 'x0': GX0, 'z0': GZ0, 'nx': NX, 'nz': NZ, 'H': H.astype(np.float32), 'node_y': NODE_Y.astype(np.float32), 'edge_y': EDGE_Y,
             'exag': EXAG, 'sep': SEP}, open(OUT + '/terrain.pkl', 'wb'), protocol=4)
# pictures: hillshade with the roads, coloured by how far they leave the ground
def shade(A):
    gy_, gx_ = np.gradient(A, S); sh = np.clip(0.6 + (-gx_ * 0.6 - gy_ * 0.6) * 1.6, 0, 1)
    c = np.clip(A / 200, 0, 1)
    rgb = np.stack([0.30 + 0.62 * c, 0.48 + 0.4 * c, 0.28 + 0.1 * c], -1) * sh[..., None]
    rgb[WET] = [0.16, 0.32, 0.55]
    return (np.clip(rgb, 0, 1) * 255).astype(np.uint8)
Image.fromarray(shade(H)).save(OUT + '/ter_shade.png')
img = Image.fromarray(shade(H)); from PIL import ImageDraw; g = ImageDraw.Draw(img)
for k in range(len(si)):
    a, b = si[k], sj[k]; dev_ = ((y[a] - T[a]) + (y[b] - T[b])) / 2
    col = (255, 60, 200) if skind[k] == 2 else (255, 255, 255) if skind[k] == 1 else (255, 140, 0) if dev_ > 2 else (80, 160, 255) if dev_ < -2 else (40, 40, 40)
    g.line([((px[a] - GX0) / S, (pz[a] - GZ0) / S), ((px[b] - GX0) / S, (pz[b] - GZ0) / S)], fill=col, width=1)
img.save(OUT + '/ter_roads.png')
print('done in %.1f s' % (time.time() - t0))
