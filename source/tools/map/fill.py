# Houses for the streets OpenStreetMap hasn't mapped yet: lots along residential streets wherever nothing is there.
# usage: python3 -I fill.py osmout perth.pkl
import sys, pickle, math, random, numpy as np
from PIL import Image, ImageDraw
OUT = sys.argv[1]
d = pickle.load(open(OUT + '/built.pkl', 'rb'))
X0, X1, Z0, Z1 = d['bounds']; R = 2.0
W2, H2 = int((X1 - X0) / R) + 1, int((Z1 - Z0) / R) + 1
img = Image.new('L', (W2, H2), 0); g = ImageDraw.Draw(img)
def P(x, z): return ((x - X0) / R, (z - Z0) / R)
N = d['nodes']; HW = 6
for ei, e in enumerate(d['edges']):
    if 'edge_x' in d and d['edge_x'][ei][1]: continue   # tunnels are under the houses, not in their way
    a, b, c = e[0], e[1], e[2]
    w = (HW + 2.5) * 2 / R if c < 4 else (HW + 6) * 2 / R
    g.line([P(*N[a]), P(*N[b])], fill=255, width=int(round(w)))
for (x, z) in N: r = (HW + 3) / R; px, pz = P(x, z); g.ellipse([px - r, pz - r, px + r, pz + r], fill=255)
for k, Pp in d['ground']:
    if k in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10): g.polygon([P(*p) for p in Pp], fill=255)
for t, h, Pp, cx, cz, A, *_ in d['bl']:
    g.polygon([P(*p) for p in Pp], fill=255, outline=255)
    g.line([P(*p) for p in Pp] + [P(*Pp[0])], fill=255, width=3)   # 3 m clear round every mapped building
for (x, z) in d['trees']: pass
O = np.array(img)
wm = np.load(OUT + '/watermask.npy'); rle, MW, MH, RES = d['water']
ys = ((np.arange(H2) + 0.5) * R / RES).astype(int).clip(0, MH - 1); xs = ((np.arange(W2) + 0.5) * R / RES).astype(int).clip(0, MW - 1)
O[wm[np.ix_(ys, xs)] > 0] = 255
# keep fill out of non-residential land the map does know about (schools, commerce, industry, farms, railways...)
import pickle as _p
src = _p.load(open(sys.argv[2], 'rb'))
NODE = None
print('occupancy ready', O.shape, (O > 0).mean())
rng = random.Random(7)
houses = []
def rect(cx, cz, ux, uz, hw_, hd):
    vx, vz = -uz, ux
    return [(cx + ux * hw_ + vx * hd, cz + uz * hw_ + vz * hd), (cx - ux * hw_ + vx * hd, cz - uz * hw_ + vz * hd), (cx - ux * hw_ - vx * hd, cz - uz * hw_ - vz * hd), (cx + ux * hw_ - vx * hd, cz + uz * hw_ - vz * hd)]
def cells(poly, pad):
    xs = [p[0] for p in poly]; zs = [p[1] for p in poly]
    i0 = int((min(xs) - pad - X0) / R); i1 = int((max(xs) + pad - X0) / R) + 1; j0 = int((min(zs) - pad - Z0) / R); j1 = int((max(zs) + pad - Z0) / R) + 1
    if i0 < 0 or j0 < 0 or i1 >= W2 or j1 >= H2: return None
    gx, gz = np.meshgrid(X0 + (np.arange(i0, i1) + 0.5) * R, Z0 + (np.arange(j0, j1) + 0.5) * R)
    inside = np.ones(gx.shape, bool)
    n = len(poly)
    for k in range(n):
        ax, az = poly[k]; bx, bz = poly[(k + 1) % n]; ex, ez = bx - ax, bz - az; L = math.hypot(ex, ez)
        inside &= ((gx - ax) * ez - (gz - az) * ex) / L <= pad   # clockwise in screen space: inside is the non-positive side
    return j0, j1, i0, i1, inside
cnt = 0
order = list(range(len(d['edges']))); rng.shuffle(order)
for ei in order:
    e = d['edges'][ei]
    if e[2] != 0 or e[4]: continue
    A, B = N[e[0]], N[e[1]]; L = math.hypot(B[0] - A[0], B[1] - A[1])
    if L < 24: continue
    ux, uz = (B[0] - A[0]) / L, (B[1] - A[1]) / L
    for side in (1, -1):
        nx, nz = -uz * side, ux * side
        s = HW + 4 + rng.random() * 4
        while s < L - HW - 4:
            fw = rng.uniform(15, 20)   # lot frontage
            w = min(fw - 3.5, rng.uniform(11, 15.5)); dep = rng.uniform(12, 17); setb = rng.uniform(5.5, 9)
            sc = s + fw / 2
            if sc + w / 2 > L - HW - 3: break
            off = HW + 2 + setb + dep / 2
            cx, cz = A[0] + ux * sc + nx * off, A[1] + uz * sc + nz * off
            poly = rect(cx, cz, ux, uz, w / 2, dep / 2)
            if area_sign := ((poly[1][0] - poly[0][0]) * (poly[2][1] - poly[0][1]) - (poly[1][1] - poly[0][1]) * (poly[2][0] - poly[0][0])) < 0: poly = poly[::-1]
            c = cells(poly, 1.0)
            if c is not None:
                j0, j1, i0, i1, m = c
                if not O[j0:j1, i0:i1][m].any():
                    c2 = cells(poly, 2.5)
                    if c2 is not None: j0, j1, i0, i1, m2 = c2; O[j0:j1, i0:i1][m2] = 200
                    ang = math.atan2(uz, ux)
                    houses.append((cx, cz, ang, w, dep))
            s += fw
    cnt += 1
print('fill houses', len(houses))
pickle.dump(houses, open(OUT + '/fill.pkl', 'wb'))
