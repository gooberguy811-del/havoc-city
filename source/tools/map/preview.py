import sys, pickle, numpy as np
from PIL import Image, ImageDraw
d = pickle.load(open(sys.argv[1], 'rb')); out = sys.argv[2]; sc = float(sys.argv[3]) if len(sys.argv) > 3 else 0.25
win = [float(v) for v in sys.argv[4].split(',')] if len(sys.argv) > 4 else None
X0, X1, Z0, Z1 = d['bounds']
if win: X0, Z0, X1, Z1 = win
W, H = int((X1 - X0) * sc), int((Z1 - Z0) * sc)
img = Image.new('RGB', (W, H), (226, 222, 210)); g = ImageDraw.Draw(img)
def P(x, z): return ((x - X0) * sc, (z - Z0) * sc)
GC = {1: (170, 210, 150), 2: (120, 160, 100), 3: (240, 225, 170), 4: (150, 215, 130), 5: (190, 220, 160), 6: (200, 200, 205), 7: (185, 185, 190), 8: (150, 190, 170), 9: (200, 120, 100), 10: (210, 200, 195)}
for k, Pp in d['ground']: g.polygon([P(*p) for p in Pp], fill=GC[k])
rle, MW, MH, RES = d['water']; bX0, bX1, bZ0, bZ1 = d['bounds']
m = np.load(sys.argv[1].replace('built.pkl', 'watermask.npy'))
# draw water by resampling the mask
ys = ((np.arange(H) / sc + Z0 - bZ0) / RES).astype(int); xs = ((np.arange(W) / sc + X0 - bX0) / RES).astype(int)
ok_y = (ys >= 0) & (ys < MH); ok_x = (xs >= 0) & (xs < MW)
a = np.array(img)
sub = np.zeros((H, W), bool); sub[np.ix_(ok_y, ok_x)] = m[np.ix_(ys[ok_y], xs[ok_x])] > 0
a[sub] = (110, 160, 210); img = Image.fromarray(a); g = ImageDraw.Draw(img)
BC = {0: (200, 150, 130), 1: (170, 120, 120), 2: (140, 140, 170), 3: (110, 120, 150), 4: (150, 150, 140), 5: (180, 150, 90), 6: (170, 170, 170)}
for t, h, Pp, cx, cz, A, *_ in d['bl']:
    if win and not (X0 - 50 < cx < X1 + 50 and Z0 - 50 < cz < Z1 + 50): continue
    if len(Pp) >= 3: g.polygon([P(*p) for p in Pp], fill=BC.get(t, (0, 0, 0)))
import os, math
fp = sys.argv[1].replace('built.pkl', 'fill.pkl')
if os.path.exists(fp):
    for cx, cz, ang, w, dep in pickle.load(open(fp, 'rb')):
        if win and not (X0 - 50 < cx < X1 + 50 and Z0 - 50 < cz < Z1 + 50): continue
        ux, uz = math.cos(ang), math.sin(ang); vx, vz = -uz, ux
        pts = [(cx + ux * w / 2 * a + vx * dep / 2 * b, cz + uz * w / 2 * a + vz * dep / 2 * b) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        g.polygon([P(*q) for q in pts], fill=(150, 110, 200))
N = d['nodes']; LC = {-1: (255, 255, 255), 0: (80, 200, 80), 1: (240, 200, 40), 2: (240, 120, 30), 3: (200, 30, 30)}
for e in d['edges']:
    a_, b_, c = e[0], e[1], e[2]; lv = e[-1]
    wd = max(1, int([5, 6, 8, 10, 12, 14][c] * sc))
    col = LC[lv] if c >= 1 else (255, 255, 255)
    if e[4]: col = (60, 60, 60)
    g.line([P(*N[a_]), P(*N[b_])], fill=col, width=wd)
for nm, x, z, k in d['places']: g.text(P(x, z), nm, fill=(0, 0, 0))
img.save(out); print(W, H)
