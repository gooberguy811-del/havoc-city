# The steps a car meets in its own lane: another ground road's footprint (its 12 m carriageway and footpath, 8.4 m out
# from its middle) standing above the road the car is on, the way the game works out the ground (35r-relief.js: the
# highest road there wins; a road's rounded end only counts where no road runs). Checked every 4 m along both lanes
# (3 m out) of every ground road, away from junctions (they have their own surfaces).
# usage: python3 -I lanestep.py osmout [how many of the worst places to list]
#   reads osmout/built.pkl and osmout/terrain.pkl (terrain.py's)
import sys, pickle, math, collections
import numpy as np
d = pickle.load(open(sys.argv[1] + '/built.pkl', 'rb')); t = pickle.load(open(sys.argv[1] + '/terrain.pkl', 'rb'))
N, E = d['nodes'], d['edges']; EX = d.get('edge_x') or [(1 if e[4] else 0, 0) for e in E]
ny, ey = t['node_y'], t['edge_y']
FOOT, HW, LANE, STEP = 8.4, 6.0, 3.0, 4.0
deg = collections.Counter(); [deg.update([e[0], e[1]]) for e in E]
ground = [not e[4] and not EX[i][1] for i, e in enumerate(E)]
# segments: (edge, x0, z0, y0, x1, z1, y1)
S = []
for i, e in enumerate(E):
    if not ground[i]: continue
    A, B = N[e[0]], N[e[1]]; ys = [ny[e[0]]] + list(ey[i]) + [ny[e[1]]]; n = len(ys) - 1
    for k in range(n):
        S.append((k == 0, k == n - 1, i, A[0] + (B[0] - A[0]) * k / n, A[1] + (B[1] - A[1]) * k / n, ys[k], A[0] + (B[0] - A[0]) * (k + 1) / n, A[1] + (B[1] - A[1]) * (k + 1) / n, ys[k + 1]))
S = np.array(S, dtype=float); FI, LA = S[:, 0] > 0, S[:, 1] > 0; S = S[:, 2:]; se = S[:, 0].astype(int)
C = 24.0; grid = collections.defaultdict(list)
for k in range(len(S)):
    x0, x1 = sorted((S[k, 1], S[k, 4])); z0, z1 = sorted((S[k, 2], S[k, 5]))
    for a in range(int((x0 - FOOT) // C), int((x1 + FOOT) // C) + 1):
        for b in range(int((z0 - FOOT) // C), int((z1 + FOOT) // C) + 1): grid[(a, b)].append(k)
jn = np.array([[N[n][0], N[n][1]] for n in deg if deg[n] >= 3])
jgrid = collections.defaultdict(list)
for j, (x, z) in enumerate(jn): jgrid[(int(x // 40), int(z // 40))].append(j)
def nearj(x, z):
    for a in range(int(x // 40) - 1, int(x // 40) + 2):
        for b in range(int(z // 40) - 1, int(z // 40) + 2):
            for j in jgrid.get((a, b), ()):
                if math.hypot(jn[j, 0] - x, jn[j, 1] - z) < 20: return True
    return False
steps = []; tot = 0
for k in range(len(S)):
    i, x0, z0, y0, x1, z1, y1 = S[k]; i = int(i); L = math.hypot(x1 - x0, z1 - z0)
    if L < 0.5: continue
    ux, uz = (x1 - x0) / L, (z1 - z0) / L
    for s in np.arange(STEP / 2, L, STEP):
        cx, cz, cy = x0 + ux * s, z0 + uz * s, y0 + (y1 - y0) * s / L
        if nearj(cx, cz): continue
        for side in (1, -1):
            x, z = cx - uz * LANE * side, cz + ux * LANE * side; tot += 1
            ks = np.array(grid.get((int(x // C), int(z // C)), ()), int)
            if not len(ks): continue
            ks = ks[se[ks] != i]
            if not len(ks): continue
            q = S[ks]; dx, dz = q[:, 4] - q[:, 1], q[:, 5] - q[:, 2]; ll = np.maximum(np.hypot(dx, dz), 1e-6)
            tt = ((x - q[:, 1]) * dx + (z - q[:, 2]) * dz) / ll / ll; tc = np.clip(tt, 0, 1)
            dd = np.hypot(x - q[:, 1] - dx * tc, z - q[:, 2] - dz * tc)
            cap = (FI[ks] & (tt * ll < -0.3)) | (LA[ks] & ((tt - 1) * ll > 0.3))   # a road's rounded end only counts where no road runs (35r-relief.js)
            m = (dd < FOOT) & ~cap
            if not m.any(): continue
            yo = (q[:, 3] + (q[:, 6] - q[:, 3]) * tc)[m]; st = yo.max() - cy
            if st > 0.3: steps.append((st, x, z, i, int(q[m][np.argmax(yo), 0]), dd[m][np.argmax(yo)]))
steps.sort(reverse=True)
a = np.array([s[0] for s in steps]) if steps else np.zeros(0)
print('lane samples %d (every %.0f m, both lanes, away from junctions); steps over 0.3 m: %d, over 0.5 m: %d, over 1 m: %d, over 2 m: %d' % (tot, STEP, len(a), (a > 0.5).sum(), (a > 1).sum(), (a > 2).sum()))
seen = []
for st, x, z, i, o, dd in steps:
    if any(math.hypot(x - p, z - q) < 60 for p, q in seen): continue
    seen.append((x, z)); print('  %.2f m at (%.0f, %.0f) on %d %r under %d %r (%.1f m from its middle)' % (st, x, z, i, E[i][5], o, E[o][5], dd))
    if len(seen) >= int(sys.argv[2] if len(sys.argv) > 2 else 12): break
