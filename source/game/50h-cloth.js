// =====================================================================
//  CLOTHES AS CLOTH: each garment is a layer laid over the body (or over the layer under it): pushed out
//  where cloth hangs loose and bridges hollows, pulled in at ribbed cuffs and hems, cut along its hems with
//  the cloth's thickness showing at every edge, and with collars, hoods and ties as pieces of their own.
//  Every layer keeps the body's own texture coordinates: the texture (50h-human.js) paints each place in the
//  colour of the outermost layer there, and the skin hidden under the clothes isn't drawn.
// =====================================================================
const HUM_XR = { top: [0.005, 0.912, 0.092, 0.995], out: [0.1, 0.912, 0.187, 0.995] };   // free corners of the texture: collars, hoods, the tie
const HUM_HIDE = 0.012;   // skin (or an inner layer) more than this far inside a layer's edges isn't drawn

// what doesn't change with the look: which vertices touch, each place's paint zone
function humClothTopo() {
  const D = HUM.d; if (D.adj) return;
  const nU = D.nU, o = D.o, I = D.i0, nb = Array.from({ length: nU }, () => new Set());
  for (let t = 0; t < I.length; t += 3) { const a = o[I[t]], b = o[I[t + 1]], c = o[I[t + 2]]; nb[a].add(b); nb[a].add(c); nb[b].add(a); nb[b].add(c); nb[c].add(a); nb[c].add(b); }
  D.adj = nb.map(s => Int32Array.from(s));
  D.zP = new Int8Array(nU).fill(-1); for (let i = 0; i < D.nBody; i++) D.zP[o[i]] = D.z[i];
}

// the body's parts as tubes round their bones (the torso round a line straight up), and where each place is on its arm or leg
function humClothFrames(P) {
  humClothTopo();
  const D = HUM.d, nU = D.nU, J = n => humJ(P, n), sub = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const lx = Math.sign(J('l-shoulder')[0]) || 1, G = [];
  const mk = (kind, side, A, B, zone) => {
    const U = unit(sub(A, B)), ref = Math.abs(U[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], e1 = unit(cross(ref, U)), e2 = cross(U, e1);
    G.push({ kind, side, A, U, e1, e2, zone, idx: [] });
  };
  const pel = J('pelvis');
  mk('torso', 0, pel, [pel[0], pel[1] + 1, pel[2]], 0);
  mk('neck', 0, J('neck'), J('head'), 1);
  for (const s of ['l', 'r']) { mk('arm', s, J(s + '-shoulder'), J(s + '-elbow'), 3); mk('arm', s, J(s + '-elbow'), J(s + '-hand'), 4); mk('leg', s, J(s + '-upper-leg'), J(s + '-knee'), 6); mk('leg', s, J(s + '-knee'), J(s + '-ankle'), 7); }
  const gid = new Int8Array(nU).fill(-1), ta = new Float32Array(nU), tl = new Float32Array(nU);
  const ab = (a, b) => { const v = sub(a, b); return [v, v[0] * v[0] + v[1] * v[1] + v[2] * v[2]]; };
  const sh = J('l-shoulder'), [va, la] = ab(sh, J('l-hand')), hp = J('l-upper-leg'), [vl, ll] = ab(hp, J('l-ankle'));
  for (let r = 0; r < nU; r++) {
    const z = D.zP[r]; if (z < 0) continue;
    const x = P[r * 3], y = P[r * 3 + 1], zz = P[r * 3 + 2], mx = Math.abs(x) * lx, sd = Math.sign(x) === lx ? 'l' : 'r';
    ta[r] = ((mx - sh[0]) * va[0] + (y - sh[1]) * va[1] + (zz - sh[2]) * va[2]) / la;
    tl[r] = ((mx - hp[0]) * vl[0] + (y - hp[1]) * vl[1] + (zz - hp[2]) * vl[2]) / ll;
    const k = G.findIndex(g => g.zone === z && (g.side === 0 || g.side === sd)); if (k >= 0) { gid[r] = k; G[k].idx.push(r); }
  }
  // the middle of the torso front to back, every centimetre up: the front of a jacket is in front of it
  let y0 = 1e9, y1 = -1e9; for (const r of G[0].idx) { y0 = Math.min(y0, P[r * 3 + 1]); y1 = Math.max(y1, P[r * 3 + 1]); }
  const nb = Math.max(2, Math.ceil((y1 - y0) / 0.01) + 1), zl = new Float32Array(nb).fill(1e9), zh = new Float32Array(nb).fill(-1e9), zm = new Float32Array(nb);
  for (const r of G[0].idx) { const b = Math.round((P[r * 3 + 1] - y0) / 0.01); zl[b] = Math.min(zl[b], P[r * 3 + 2]); zh[b] = Math.max(zh[b], P[r * 3 + 2]); }
  let last = pel[2]; for (let b = 0; b < nb; b++) { if (zh[b] > zl[b]) last = (zl[b] + zh[b]) / 2; zm[b] = last; }
  const zmid = y => zm[Math.max(0, Math.min(nb - 1, Math.round((y - y0) / 0.01)))];
  const shA = [Math.abs(sh[0]), sh[1], sh[2]];
  // the base of the neck, front and back (where the neck's paint zone starts)
  let ncz = 0, nn = 0, nf = 1e9, nbk = 1e9; for (const r of G[1].idx) { ncz += P[r * 3 + 2]; nn++; } ncz /= nn || 1;
  for (const r of G[1].idx) { if (P[r * 3 + 2] > ncz) nf = Math.min(nf, P[r * 3 + 1]); else nbk = Math.min(nbk, P[r * 3 + 1]); }
  if (nf > 1e8) nf = sh[1] + 0.08; if (nbk > 1e8) nbk = nf;
  return { G, gid, ta, tl, zmid, lx, sh: shA, nf, nb: nbk, waist: pel[1] + 0.075, La: Math.sqrt(la), Ll: Math.sqrt(ll), neck: J('neck'), head: J('head'), pel };
}

// how far inside each garment a place is (metres; below 0, not covered), for every body vertex: where the cloth is cut, and what's painted
function humCover(C, P, kind, T) {
  const D = HUM.d, n = D.nBody, f = new Float32Array(n), o = D.o, sh = C.sh, w = C.waist;
  const neckF = (nk, mx, y, z) => {   // the neckline: open at the front
    if (nk === 'turtle' || nk === 'shut') return 1;
    // [half width, depth at the middle below the front of the neck, how it rises (a straight V or a curve)]
    const fb = C.zmid(y) + 0.015 - z, NK = { crew: [0.07, 0.022, 0.03], v: [0.075, 0.115, 1.45], scoop: [0.085, 0.085, 0.1], collar: [0.055, 0.055, 0.9] }[nk] || [0.07, 0.022, 0.03];
    const q = Math.min(mx, NK[0]), curve = nk === 'v' || nk === 'collar' ? C.nf - NK[1] + q * NK[2] : C.nf - NK[1] + NK[2] * (q / NK[0]) ** 2;
    return Math.max(fb, mx - NK[0], curve - y);
  };
  const openF = (mx, y, z) => {   // a jacket's open front
    if (T.shut) return 1;
    let gap;
    if (T.btn != null) { const yb = w + T.btn; gap = y > yb ? 0.006 + (y - yb) * T.vS : 0.006 + (yb - y) * 0.55; }
    else gap = T.gap + Math.max(0, y - (sh[1] - T.vY)) * T.vS;
    return Math.max((C.zmid(y) - z) * 1.5, mx - gap);
  };
  for (let i = 0; i < n; i++) {
    const r = o[i], x = P[r * 3], y = P[r * 3 + 1], z = P[r * 3 + 2], mx = Math.abs(x), zn = D.z[i];
    let v = -0.05;
    if (kind === 'bot') {
      if (zn === 0) v = w + (T.rise || 0) - y;
      else if (zn === 6 || zn === 7) v = (T.pl - C.tl[r]) * C.Ll;
    } else if (zn === 0) {
      v = y - (w + T.hem);
      if (kind === 'top') v = Math.min(v, neckF(T.neck, mx, y, z));
      else v = Math.min(v, openF(mx, y, z));
      if (T.arm === 'tank') v = Math.min(v, Math.max(sh[0] - 0.05 - mx, sh[1] - 0.13 - y));
      if (T.arm === 'vest') v = Math.min(v, Math.max(sh[0] - 0.03 - mx, sh[1] - 0.15 - y));
    } else if (zn === 1) v = kind === 'top' && T.neck === 'turtle' ? C.neck[1] + 0.06 - y : -0.02;
    else if (zn === 3 || zn === 4) v = T.sl < 0 ? -0.03 : (T.sl - C.ta[r]) * C.La;
    f[i] = v;
  }
  return f;
}

// ---------- the drape: a garment's surface from the one under it ----------
// 2D convex hull (monotone chain), counter-clockwise
function humHull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop(); return lo.concat(up);
}
// how far a ray from (ox, oy) at angle a goes before leaving the hull
function humRay(H, ox, oy, a) {
  const dx = Math.cos(a), dy = Math.sin(a); let best = 0;
  for (let i = 0; i < H.length; i++) {
    const A = H[i], B = H[(i + 1) % H.length], ex = B[0] - A[0], ey = B[1] - A[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const ax = A[0] - ox, ay = A[1] - oy, t = (ax * ey - ay * ex) / den, s = (ax * dy - ay * dx) / den;
    if (s >= -1e-6 && s <= 1 + 1e-6 && t > best) best = t;
  }
  return best;
}
const HUM_K = 32;   // directions round each slice
// S: the surface under this garment (all vertices); returns the garment's surface. sp: the fit (HUM_TOPS ... entries) and which parts
function humDrape(C, P, S, N, sp, parts) {
  const D = HUM.d, nU = D.nU, Q = S.slice(), d0 = sp.d, adj = D.adj, K = HUM_K, TAU = Math.PI * 2;
  for (let r = 0; r < nU; r++) for (let e = 0; e < 3; e++) Q[r * 3 + e] += N[r * 3 + e] * d0;
  const base = Q.slice(), sh = C.sh;
  for (const g of C.G) {
    if (!parts.includes(g.kind) || g.idx.length < 12) continue;
    const idx = g.idx, n = idx.length, A = g.A, U = g.U, e1 = g.e1, e2 = g.e2, s = new Float32Array(n), u = new Float32Array(n), v = new Float32Array(n);
    let s0 = 1e9, s1 = -1e9;
    for (let k = 0; k < n; k++) {
      const r = idx[k] * 3, dx = Q[r] - A[0], dy = Q[r + 1] - A[1], dz = Q[r + 2] - A[2];
      s[k] = dx * U[0] + dy * U[1] + dz * U[2]; u[k] = dx * e1[0] + dy * e1[1] + dz * e1[2]; v[k] = dx * e2[0] + dy * e2[1] + dz * e2[2];
      s0 = Math.min(s0, s[k]); s1 = Math.max(s1, s[k]);
    }
    const h = g.kind === 'torso' ? 0.02 : 0.015, nb = Math.max(2, Math.ceil((s1 - s0) / h) + 1), bins = Array.from({ length: nb }, () => []);
    for (let k = 0; k < n; k++) { const b = (s[k] - s0) / h; for (let j = Math.max(0, Math.floor(b - 1.2)); j <= Math.min(nb - 1, Math.ceil(b + 1.2)); j++) bins[j].push(k); }
    const hulls = [], cu = new Float32Array(nb), cv = new Float32Array(nb), has = new Uint8Array(nb);
    for (let b = 0; b < nb; b++) {
      if (bins[b].length < 6) { hulls.push(null); continue; }
      const H = humHull(bins[b].map(k => [u[k], v[k]])); hulls.push(H);
      let x = 0, y = 0; for (const q of H) { x += q[0]; y += q[1]; } cu[b] = x / H.length; cv[b] = y / H.length; has[b] = 1;
    }
    for (let b = 0; b < nb; b++) if (!has[b]) { let j = b; while (j > 0 && !has[j]) j--; if (!has[j]) { j = b; while (j < nb - 1 && !has[j]) j++; } cu[b] = cu[j]; cv[b] = cv[j]; }
    const R = new Float32Array(nb * K);
    for (let b = 0; b < nb; b++) for (let k = 0; k < K; k++) R[b * K + k] = hulls[b] ? humRay(hulls[b], cu[b], cv[b], k / K * TAU) : 0;
    // the drape: cloth falls from the widest place above (the chest, the knee) rather than going back in
    if (g.kind === 'torso' && sp.slope != null) {
      const bTop = Math.min(nb - 1, Math.floor((sh[1] - 0.1 - A[1] - s0) / h));
      for (let b = bTop - 1; b >= 0; b--) for (let k = 0; k < K; k++) R[b * K + k] = Math.max(R[b * K + k], R[(b + 1) * K + k] - sp.slope * h);
    }
    if (g.kind === 'leg' && g.zone === 7 && sp.slope) for (let b = 1; b < nb; b++) for (let k = 0; k < K; k++) R[b * K + k] = Math.max(R[b * K + k], R[(b - 1) * K + k] - sp.slope * h);
    {   // soften round and along
      const T = R.slice();
      for (let b = 0; b < nb; b++) for (let k = 0; k < K; k++) R[b * K + k] = (T[b * K + (k + K - 1) % K] + 2 * T[b * K + k] + T[b * K + (k + 1) % K]) / 4;
      T.set(R); for (let b = 1; b < nb - 1; b++) for (let k = 0; k < K; k++) R[b * K + k] = (T[(b - 1) * K + k] + 2 * T[b * K + k] + T[(b + 1) * K + k]) / 4;
    }
    const loose = (sp.loose || 0) * (g.kind === 'arm' ? 0.75 : 1);
    for (let k = 0; k < n; k++) {
      const r = idx[k], fb = Math.max(0, Math.min(nb - 1.001, (s[k] - s0) / h)), b0 = Math.floor(fb), tb = fb - b0;
      const c0 = cu[b0] + (cu[b0 + 1] - cu[b0]) * tb, c1 = cv[b0] + (cv[b0 + 1] - cv[b0]) * tb, du = u[k] - c0, dv = v[k] - c1, rho = Math.hypot(du, dv);
      if (rho < 1e-5) continue;
      const fk = ((Math.atan2(dv, du) / TAU + 1) % 1) * K, k0 = Math.floor(fk) % K, k1 = (k0 + 1) % K, tk = fk - Math.floor(fk);
      const Rb = (b) => R[b * K + k0] * (1 - tk) + R[b * K + k1] * tk;
      let Rt = Rb(b0) * (1 - tb) + Rb(b0 + 1) * tb + loose;
      const y = P[r * 3 + 1];
      let wgt = 1;
      if (g.kind === 'torso') {
        wgt = 1 - Math.min(1, Math.max(0, (y - (sh[1] - 0.08)) / 0.06));   // not over the shoulders (the slices there are rings round the neck)
        if (sp.gather) { const t = Math.min(1, Math.max(0, (sp.hemY + 0.05 - y) / 0.04)); Rt += (rho + 0.002 - Rt) * sp.gather * t * t * (3 - 2 * t); }
        if (sp.puff) Rt += sp.puff * (0.5 + 0.5 * Math.cos((y - sp.hemY) * TAU / 0.075));
      } else if (g.kind === 'arm' && sp.sl > 0) {
        const t = C.ta[r];
        if (sp.flare) Rt += sp.flare * Math.min(1, Math.max(0, (t - sp.sl + 0.12) / 0.12));
        if (sp.cuff) { const q = Math.min(1, Math.max(0, (t - sp.sl + 0.06) / 0.05)); Rt += (rho + 0.002 - Rt) * sp.cuff * q; }
      } else if (g.kind === 'leg' && sp.pl > 0) {
        const t = C.tl[r];
        if (sp.flare) Rt += sp.flare * Math.min(1, Math.max(0, (t - sp.pl + 0.2) / 0.2));
        if (sp.cuff) { const q = Math.min(1, Math.max(0, (t - sp.pl + 0.07) / 0.05)); Rt += (rho + 0.003 - Rt) * sp.cuff * q; }
      }
      // push out along the radius, but less where the surface faces along the bone (the top of the shoulders, the soles)
      const rx = (e1[0] * du + e2[0] * dv) / rho, ry = (e1[1] * du + e2[1] * dv) / rho, rz = (e1[2] * du + e2[2] * dv) / rho;
      const nd = N[r * 3] * rx + N[r * 3 + 1] * ry + N[r * 3 + 2] * rz;
      wgt *= Math.min(1, Math.max(0, (nd + 0.2) / 0.7));
      if (Rt > rho && wgt > 0) { const push = Math.min(Rt - rho, 0.06 + loose) * wgt; Q[r * 3] += rx * push; Q[r * 3 + 1] += ry * push; Q[r * 3 + 2] += rz * push; }
    }
  }
  // smooth the offsets over the surface (no steps where parts meet), then never closer than the cloth's thickness
  let Dv = new Float32Array(nU * 3), Dn = new Float32Array(nU * 3);
  for (let i = 0; i < nU * 3; i++) Dv[i] = Q[i] - S[i];
  for (let it = 0; it < 4; it++) {
    for (let r = 0; r < nU; r++) {
      const a = adj[r]; if (!a.length) { for (let e = 0; e < 3; e++) Dn[r * 3 + e] = Dv[r * 3 + e]; continue; }
      let x = 0, y = 0, z = 0; for (const q of a) { x += Dv[q * 3]; y += Dv[q * 3 + 1]; z += Dv[q * 3 + 2]; }
      const m = 1 / a.length; Dn[r * 3] = Dv[r * 3] * 0.5 + x * m * 0.5; Dn[r * 3 + 1] = Dv[r * 3 + 1] * 0.5 + y * m * 0.5; Dn[r * 3 + 2] = Dv[r * 3 + 2] * 0.5 + z * m * 0.5;
    }
    const t = Dv; Dv = Dn; Dn = t;
  }
  for (let r = 0; r < nU; r++) {
    const pr = Dv[r * 3] * N[r * 3] + Dv[r * 3 + 1] * N[r * 3 + 1] + Dv[r * 3 + 2] * N[r * 3 + 2], need = d0 * 0.85 - pr;
    if (need > 0) for (let e = 0; e < 3; e++) Dv[r * 3 + e] += N[r * 3 + e] * need;
    for (let e = 0; e < 3; e++) Q[r * 3 + e] = S[r * 3 + e] + Dv[r * 3 + e];
  }
  return Q;
}

// ---------- a layer as triangles: the body's triangles where the garment covers, cut along its edges ----------
// A: the model's vertex arrays (added to); f: the coverage; Sh/Nh: the layer's surface; Sp/Np: the surface under it (the hem's inner edge);
// hid(a, b, c): a layer over this one covers the whole triangle
function humShell(A, f, Sh, Nh, Sp, Np, hid) {
  const D = HUM.d, o = D.o, nB = D.nBody, map = new Int32Array(nB).fill(-1), out = [[], []], cache = [new Map(), new Map()];
  const { pos, nrm, uv, bo, wt, zn } = A;
  const vtx = i => {
    if (map[i] >= 0) return map[i];
    const r = o[i] * 3, n = pos.length / 3;
    pos.push(Sh[r], Sh[r + 1], Sh[r + 2]); nrm.push(Nh[r], Nh[r + 1], Nh[r + 2]); uv.push(uv[i * 2], uv[i * 2 + 1]); bo.push(bo[i]); wt.push(wt[i]); zn.push(zn[i]);
    map[i] = n; return n;
  };
  const lerp3 = (X, ra, rb, t) => [X[ra] + (X[rb] - X[ra]) * t, X[ra + 1] + (X[rb + 1] - X[ra + 1]) * t, X[ra + 2] + (X[rb + 2] - X[ra + 2]) * t];
  const cut = (l, a, b) => {   // a covered, b not: where the edge leaves the garment
    const key = a < b ? a * 65536 + b : b * 65536 + a, c = cache[l].get(key); if (c) return c;
    const t = f[a] / (f[a] - f[b]), ra = o[a] * 3, rb = o[b] * 3, p = lerp3(Sh, ra, rb, t), nn = lerp3(Nh, ra, rb, t), nl = Math.hypot(...nn) || 1, n = pos.length / 3;
    pos.push(...p); nrm.push(nn[0] / nl, nn[1] / nl, nn[2] / nl);
    const u0 = uv[a * 2] + (uv[b * 2] - uv[a * 2]) * t, v0 = uv[a * 2 + 1] + (uv[b * 2 + 1] - uv[a * 2 + 1]) * t;
    uv.push(u0, v0); bo.push(bo[a]); wt.push(bo[a] === bo[b] ? Math.round(wt[a] + (wt[b] - wt[a]) * t) : wt[a]); zn.push(zn[a]);
    const under = lerp3(Sp, ra, rb, t), un = lerp3(Np, ra, rb, t);
    const C = { v: n, p, under: [under[0] + un[0] * 0.0015, under[1] + un[1] * 0.0015, under[2] + un[2] * 0.0015], uvIn: [u0 + (uv[a * 2] - u0) * 0.35, v0 + (uv[a * 2 + 1] - v0) * 0.35], outDir: [Sh[rb] - Sh[ra], Sh[rb + 1] - Sh[ra + 1], Sh[rb + 2] - Sh[ra + 2]], a };
    cache[l].set(key, C); return C;
  };
  const hem = (c1, c2) => {   // the cloth's thickness between the cut edge and the surface under it, facing out of the garment
    const n = pos.length / 3, P4 = [c1.p, c2.p, c2.under, c1.under];
    const e = [c2.p[0] - c1.p[0], c2.p[1] - c1.p[1], c2.p[2] - c1.p[2]], dn = [c1.under[0] - c1.p[0], c1.under[1] - c1.p[1], c1.under[2] - c1.p[2]];
    let nx = e[1] * dn[2] - e[2] * dn[1], ny = e[2] * dn[0] - e[0] * dn[2], nz = e[0] * dn[1] - e[1] * dn[0];
    const flip = nx * c1.outDir[0] + ny * c1.outDir[1] + nz * c1.outDir[2] < 0, nl = Math.hypot(nx, ny, nz) || 1;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    for (const [q, c] of [[P4[0], c1], [P4[1], c2], [P4[2], c2], [P4[3], c1]]) {
      const sn = nrm.slice(c.v * 3, c.v * 3 + 3), mx = nx / nl + sn[0] * 0.35, my = ny / nl + sn[1] * 0.35, mz = nz / nl + sn[2] * 0.35, ml = Math.hypot(mx, my, mz) || 1;
      pos.push(...q); nrm.push(mx / ml, my / ml, mz / ml); uv.push(c.uvIn[0], c.uvIn[1]); bo.push(bo[c.v]); wt.push(wt[c.v]); zn.push(zn[c.v]);
    }
    if (flip) out[0].push(n, n + 2, n + 1, n, n + 3, n + 2); else out[0].push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (let l = 0; l < 2; l++) {
    const I = l ? D.i1 : D.i0;
    for (let t = 0; t < I.length; t += 3) {
      const vs = [I[t], I[t + 1], I[t + 2]]; if (vs[0] >= nB || vs[1] >= nB || vs[2] >= nB) continue;
      const inn = vs.map(i => f[i] >= 0);
      if (!inn[0] && !inn[1] && !inn[2]) continue;
      const under = hid && hid(vs[0], vs[1], vs[2], l);
      if (inn[0] && inn[1] && inn[2]) { if (!under) out[l].push(vtx(vs[0]), vtx(vs[1]), vtx(vs[2])); continue; }
      const poly = [], cuts = [];
      for (let k = 0; k < 3; k++) {
        const p = vs[k], q = vs[(k + 1) % 3];
        if (inn[k]) poly.push(vtx(p));
        if (inn[k] !== inn[(k + 1) % 3]) { const c = inn[k] ? cut(l, p, q) : cut(l, q, p); cuts.push([poly.length, c]); poly.push(c.v); }
      }
      for (let k = 1; k + 1 < poly.length; k++) out[l].push(poly[0], poly[k], poly[k + 1]);
      if (l === 0 && cuts.length === 2 && !under) {
        const [i1, c1] = cuts[0], [i2, c2] = cuts[1];
        if (i2 === i1 + 1) hem(c1, c2); else hem(c2, c1);
      }
    }
  }
  return out;
}

// ---------- pieces of their own ----------
// the widest the surface S is round (cx, cz) at height y, in the direction a (0: straight back), among the given places
function humRadAt(S, set, cx, cz, y, a, dy, da) {
  let best = 0; const sa = Math.sin(a), ca = -Math.cos(a);
  for (const r of set) {
    const py = S[r * 3 + 1]; if (Math.abs(py - y) > dy) continue;
    const x = S[r * 3] - cx, z = S[r * 3 + 2] - cz, d = Math.hypot(x, z); if (d < 1e-4) continue;
    if ((x * sa + z * ca) / d < Math.cos(da)) continue;
    best = Math.max(best, x * sa + z * ca);
  }
  return best;
}
// a sheet over (a, v) in [0,1]^2 from fn(a, v) -> [x, y, z], both faces, in a rectangle of the texture, on the torso
function humSheet(A, na, nv, fn, rect, out, both) {
  const { pos, nrm, uv, bo, wt, zn } = A, b0 = pos.length / 3, P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= na; i++) P.push(fn(i / na, j / nv));
  const N = P.map(() => [0, 0, 0]), I = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i, b = a + 1, c = a + na + 1, d = c + 1; I.push(a, c, b, b, c, d); }
  for (let t = 0; t < I.length; t += 3) {
    const a = P[I[t]], b = P[I[t + 1]], c = P[I[t + 2]], e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const k of [I[t], I[t + 1], I[t + 2]]) for (let e = 0; e < 3; e++) N[k][e] += n[e];
  }
  const add = s => {
    for (let k = 0; k < P.length; k++) {
      const n = N[k], l = Math.hypot(n[0], n[1], n[2]) || 1, i = k % (na + 1), j = Math.floor(k / (na + 1));
      pos.push(...P[k]); nrm.push(n[0] / l * s, n[1] / l * s, n[2] / l * s);
      uv.push(rect[0] + (0.03 + 0.94 * i / na) * (rect[2] - rect[0]), rect[1] + (0.03 + 0.94 * j / nv) * (rect[3] - rect[1])); bo.push(0); wt.push(255); zn.push(0);
    }
  };
  add(1); for (const k of I) out.push(b0 + k);
  if (both) { const b1 = pos.length / 3; add(-1); for (let t = 0; t < I.length; t += 3) out.push(b1 + I[t], b1 + I[t + 2], b1 + I[t + 1]); }
}
const humSub = (r, x0, y0, x1, y1) => [r[0] + (r[2] - r[0]) * x0, r[1] + (r[3] - r[1]) * y0, r[0] + (r[2] - r[0]) * x1, r[1] + (r[3] - r[1]) * y1];
// the triangles of T (into pos) that reach into a box across x and y
function humTriBox(pos, T, x0, x1, y0, y1) {
  const out = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    if (Math.max(pos[a], pos[b], pos[c]) < x0 || Math.min(pos[a], pos[b], pos[c]) > x1 || Math.max(pos[a + 1], pos[b + 1], pos[c + 1]) < y0 || Math.min(pos[a + 1], pos[b + 1], pos[c + 1]) > y1) continue;
    out.push(T[t], T[t + 1], T[t + 2]);
  }
  return out;
}
// where a line along z through (x, y) meets the triangles last (dir 1: the frontmost, -1: the backmost); null if it misses them
function humZAt(pos, T, x, y, dir) {
  let best = null;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, x0 = pos[a], y0 = pos[a + 1], x1 = pos[b], y1 = pos[b + 1], x2 = pos[c], y2 = pos[c + 1];
    const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(den) < 1e-12) continue;
    const l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / den, l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / den, l2 = 1 - l0 - l1;
    if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
    const z = l0 * pos[a + 2] + l1 * pos[b + 2] + l2 * pos[c + 2];
    if (best == null || (z - best) * dir > 0) best = z;
  }
  return best;
}
// the surface S (normals NS) near a point, smoothed over a couple of centimetres, pushed out along its normal by off
function humProj(S, NS, set) {
  const dd = new Float32Array(set.length);
  return (q, off) => {
    let dm = 1e9;
    for (let k = 0; k < set.length; k++) { const r = set[k] * 3, d = Math.hypot(S[r] - q[0], S[r + 1] - q[1], S[r + 2] - q[2]); dd[k] = d; if (d < dm) dm = d; }
    const p = [0, 0, 0], n = [0, 0, 0]; let w = 0;
    for (let k = 0; k < set.length; k++) {   // the places nearly as near as the nearest, weighted smoothly: no steps as q moves
      const e = (dd[k] - dm) / 0.006; if (e > 3) continue;
      const kk = Math.exp(-e * e), r = set[k] * 3; w += kk;
      for (let c = 0; c < 3; c++) { p[c] += S[r + c] * kk; n[c] += NS[r + c] * kk; }
    }
    if (!w) return q.slice();
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    return [p[0] / w + n[0] / nl * off, p[1] / w + n[1] / nl * off, p[2] / w + n[2] / nl * off];
  };
}
// the torso round the neck and shoulders, and the neck: where collars and hoods lie
function humUpperSet(C, P, y0) { const set = []; for (const g of [C.G[0], C.G[1]]) for (const r of g.idx) if (P[r * 3 + 1] > y0) set.push(r); return set; }
// round the base of the neck: where a collar sits (a = 0 at the back), from the surface S
function humNeckRing(C, P, S) {
  const D = HUM.d, ring = [], set = [];
  let cx = 0, cz = 0, n = 0, yb = 1e9, yf = 1e9;
  for (const r of C.G[1].idx) { cx += P[r * 3]; cz += P[r * 3 + 2]; n++; }
  cx /= n || 1; cz /= n || 1;
  for (const r of C.G[1].idx) { if (P[r * 3 + 2] < cz) yb = Math.min(yb, P[r * 3 + 1]); else yf = Math.min(yf, P[r * 3 + 1]); }
  if (yb > 1e8) yb = C.neck[1]; if (yf > 1e8) yf = yb - 0.03;
  for (const g of [C.G[0], C.G[1]]) for (const r of g.idx) if (P[r * 3 + 1] > yf - 0.06 && Math.abs(P[r * 3]) < 0.12) set.push(r);
  const y = a => yb + (yf - yb) * (1 - Math.cos(a)) / 2 + 0.004;
  return { cx, cz, yb, yf, y, set, rad: (a, yy) => humRadAt(S, set, cx, cz, yy == null ? y(a) : yy, a, 0.012, 0.3) };
}
// collars: a stand round the neck, folded over and down (longer at the front points)
const HUM_COLLARS = {
  shirt: { h1: 0.026, h2: 0.036, h2f: 0.062, out: 0.014, am: 0.9 }, polo: { h1: 0.02, h2: 0.028, h2f: 0.042, out: 0.01, am: 0.88 },
  wide: { h1: 0.022, h2: 0.055, h2f: 0.09, out: 0.034, am: 0.83 }, lapel: { h1: 0.02, h2: 0.036, h2f: 0.05, out: 0.02, am: 0.8 },
  rib: { h1: 0.032, am: 0.86, rib: 1 }, stand: { h1: 0.07, am: 1, rib: 1, thick: 0.014 }
};
function humCollar(A, C, P, S, NS, type, rect, out, extra) {
  const K = HUM_COLLARS[type]; if (!K) return;
  const R = humNeckRing(C, P, S), am = K.am * Math.PI, rad = new Float32Array(25), proj = humProj(S, NS, humUpperSet(C, P, R.yf - 0.16));
  for (let i = 0; i <= 24; i++) { const a = -am + 2 * am * i / 24; rad[i] = Math.max(R.rad(a), 0.05) + 0.004 + (extra || 0); }
  const at = (u, rr, yy) => { const a = -am + 2 * am * u, i = Math.min(23, Math.floor(u * 24)), t = u * 24 - i, r0 = rad[i] + (rad[i + 1] - rad[i]) * t + rr;
    return [R.cx + Math.sin(a) * r0, R.y(a) + yy, R.cz - Math.cos(a) * r0]; };
  const th = K.thick || 0.004, sub = K.rib ? humSub(rect, 0.5, 0, 1, 0.5) : humSub(rect, 0, 0, 0.5, 1);
  if (K.rib) {   // a ribbed band (or a puffy stand-up collar): out, up, over and back down inside
    humSheet(A, 24, 3, (u, v) => { const pr = [[0, -0.012], [th * 0.6, K.h1 * 0.55], [th, K.h1], [-th * 0.2, K.h1 + th * 0.4]][Math.round(v * 3)]; return at(u, pr[0], pr[1]); }, sub, out, true);
    return;
  }
  humSheet(A, 24, 3, (u, v) => {
    const a = Math.abs(-am + 2 * am * u), fl = K.h2 + (K.h2f - K.h2) * Math.min(1, Math.max(0, (a - 0.55 * Math.PI) / (am - 0.55 * Math.PI)));
    const pr = [[-0.002, -0.01], [0.002, K.h1], [0.006 + th, K.h1 + 0.004], [K.out + th, K.h1 - fl]][Math.round(v * 3)];
    const p = at(u, pr[0], pr[1]);
    return v > 0.9 ? proj(p, 0.004 + th + (extra || 0) * 0.5) : p;   // the folded edge lies on the chest and shoulders
  }, sub, out, true);
}
// a hood, down: a soft roll round the back of the neck, the rest lying flat down the upper back to a rounded point
function humHood(A, C, P, S, NS, rect, out, extra) {
  const R = humNeckRing(C, P, S), am = 0.62 * Math.PI, proj = humProj(S, NS, humUpperSet(C, P, R.yb - 0.34)), ss = t => t * t * (3 - 2 * t);
  humSheet(A, 20, 9, (u, v) => {
    const sd = 2 * u - 1, a = sd * am, rr = R.rad(a), side = Math.abs(sd);
    const rim = [R.cx + Math.sin(a) * rr, R.y(a) + 0.006, R.cz - Math.cos(a) * rr];
    const hang = ss(Math.min(1, Math.max(0, (1 - side) / 0.5)));   // how far down it hangs: nothing at the ends of the rim
    const bx = R.cx + Math.sin(sd * Math.PI / 2) * 0.125, by = R.yb - 0.02 - 0.18 * Math.pow(Math.cos(sd * Math.PI / 2), 1.4);
    const vv = v * hang, wide = Math.sin(Math.PI * Math.min(1, v * 0.9)) * 0.025 * Math.sign(sd) * hang;   // fuller in the middle
    const x = rim[0] + (bx - rim[0]) * vv + wide, y = rim[1] + (by - rim[1]) * vv, z = rim[2] + (C.zmid(y) - 0.2 - rim[2]) * Math.min(1, vv * 3);
    const th = 0.007 + (0.02 * Math.sin(Math.PI * Math.min(1, Math.pow(v, 0.75))) * (1 - 0.6 * side * side) + (v < 0.2 ? 0.012 * (1 - v / 0.2) : 0)) * (0.3 + 0.7 * hang);
    return proj([x, y, z], th + (extra || 0));
  }, humSub(rect, 0, 0, 0.5, 1), out, true);
}
// a tie down the shirt front, from the collar to just above the belt, lying on the shirt's own triangles (under a jacket)
function humTie(A, C, P, S, T, rect, out) {
  const R = humNeckRing(C, P, S), y0 = R.yf + 0.02, y1 = C.waist + 0.05, pos = A.pos, NV = 16;
  const tris = humTriBox(pos, T, -0.05, 0.05, y1 - 0.05, y0 + 0.02), W = v => v < 0.06 ? 0.017 : 0.019 + 0.019 * Math.min(1, v * 1.2);
  const raw = [];
  for (let j = 0; j <= NV; j++) {
    const v = j / NV, y = y0 + (y1 - y0) * v, w = W(v); let z = -1e9;
    for (const x of [-w, -w / 2, 0, w / 2, w]) { const h = humZAt(pos, tris, x, y, 1); if (h != null) z = Math.max(z, h); }
    raw.push(z > -1e8 ? z : null);
  }
  for (let j = 0; j <= NV; j++) if (raw[j] == null) raw[j] = raw[j - 1] != null ? raw[j - 1] : C.zmid(y0) + 0.12;
  const zs = raw.map((z, j) => Math.max(z, raw[Math.max(0, j - 1)], raw[Math.min(NV, j + 1)]));
  humSheet(A, 2, NV, (u, v) => {
    const j = Math.round(v * NV), y = y0 + (y1 - y0) * v, kn = v < 0.06, tip = Math.max(0, (v - 0.92) / 0.08), c = 1 - Math.abs(u - 0.5) * 2;
    return [(u - 0.5) * 2 * W(v), y - tip * 0.032 * c, zs[j] + (kn ? 0.012 : 0.0035) + 0.002 * c];
  }, humSub(rect, 0.5, 0.5, 1, 1), out, true);
}

// a blazer's lapels: folded back along the opening from the top button to below the collar, lying on the jacket's own front
function humLapels(A, C, P, T, O, rect, out) {
  const pos = A.pos, yb = C.waist + O.btn, yt = C.nf - 0.035, gap = y => 0.006 + (y - yb) * O.vS, NV = 12;
  const tris = humTriBox(pos, T, -0.25, 0.25, yb - 0.02, yt + 0.03), ss = t => t * t * (3 - 2 * t);
  for (const sg of [1, -1]) {
    const zr = [];
    for (let j = 0; j <= NV; j++) {
      const v = j / NV, y = yb + (yt - yb) * v, row = [];
      for (let i = 0; i <= 3; i++) {
        const wd = 0.074 * ss(Math.min(1, v / 0.78)) - 0.016 * ss(Math.max(0, (v - 0.86) / 0.14)), x = gap(y) + 0.003 + wd * i / 3;
        const yy = y - 0.03 * ss(Math.max(0, (v - 0.8) / 0.2)) * i / 3, h = humZAt(pos, tris, sg * x, yy, 1);
        row.push([sg * x, yy, h]);
      }
      zr.push(row);
    }
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= 3; i++) if (zr[j][i][2] == null) zr[j][i][2] = (i ? zr[j][i - 1][2] : j ? zr[j - 1][i][2] : null) ?? C.zmid(zr[j][i][1]) + 0.1;
    humSheet(A, 3, NV, (u, v) => {
      const i = Math.round(u * 3), j = Math.round(v * NV), q = zr[j][i], roll = i === 0 ? 0.004 : 0.0028;
      return [q[0], q[1], q[2] + roll];
    }, humSub(rect, 0, 0, 0.5, 1), out, true);
  }
}

// ---------- all of it: called by humGeoBuild with its vertex arrays ----------
// returns the layers' triangles (both levels of detail), which body triangles are hidden, and each body vertex's coverage (bottoms, top, jacket)
function humCloth(A, P, N, L) {
  const D = HUM.d, C = humClothFrames(P), nB = D.nBody;
  const T = HUM_TOPS[L.top] || HUM_TOPS.none, B = HUM_BOTS[L.bot] || HUM_BOTS.briefs, O = HUM_OUTS[L.out || 'none'] || HUM_OUTS.none;
  const swim = L.top === 'swimsuit';
  const layers = [];
  if (T.d && !swim) layers.push({ key: 'top', T, f: humCover(C, P, 'top', T), parts: T.neck === 'turtle' ? ['torso', 'arm', 'neck'] : ['torso', 'arm'] });
  if (B.d && !swim && L.top !== 'dress') { const l = { key: 'bot', T: B, f: humCover(C, P, 'bot', B), parts: ['torso', 'leg'] }; if (T.tuck) layers.push(l); else layers.unshift(l); }
  if (O.d) layers.push({ key: 'out', T: O, f: humCover(C, P, 'out', O), parts: ['torso', 'arm'] });
  const res = { idx: [[], []], ex: [], hideBody: null, cov: null };
  // the coverage each body vertex gets painted with
  const cov = new Float32Array(nB * 3).fill(-1);
  for (const l of layers) { const k = l.key === 'bot' ? 0 : l.key === 'top' ? 1 : 2; for (let i = 0; i < nB; i++) cov[i * 3 + k] = l.f[i]; }
  res.cov = cov;
  if (!layers.length) return res;
  const m = HUM_HIDE, over = j => (a, b, c, l) => { const mm = l ? 0.002 : m; for (let k = j + 1; k < layers.length; k++) { const f = layers[k].f; if (f[a] > mm && f[b] > mm && f[c] > mm) return true; } return false; };   // far away (coarser), hide more of what's underneath
  res.hideBody = (a, b, c) => { if (a >= nB || b >= nB || c >= nB) return false; for (const l of layers) { const f = l.f; if (f[a] > m && f[b] > m && f[c] > m) return true; } return false; };
  let S = P.slice(), NS = N;
  for (let j = 0; j < layers.length; j++) {
    const l = layers[j], T2 = l.T, sp = Object.assign({}, T2, { hemY: C.waist + (T2.hem || 0) });
    const Sh = humDrape(C, P, S, NS, sp, l.parts), Nh = humNormals(Sh);
    const o = humShell(A, l.f, Sh, Nh, S, NS, over(j));
    res.idx[0].push(...o[0]); res.idx[1].push(...o[1]); l.tris = o[0];
    // what the next layer goes over
    const fP = new Float32Array(D.nU).fill(-1); for (let i = 0; i < nB; i++) fP[D.o[i]] = Math.max(fP[D.o[i]], l.f[i]);
    const S2 = S.slice(); for (let r = 0; r < D.nU; r++) if (fP[r] > -0.01) for (let e = 0; e < 3; e++) S2[r * 3 + e] = Sh[r * 3 + e];
    S = S2; NS = humNormals(S); l.S = S; l.NS = NS;
  }
  // collars, hoods, the tie (on the outermost surface, in their layer's corner of the texture)
  const ex = [];
  const has = k => layers.some(l => l.key === k);
  if (has('top') && T.tie) humTie(A, C, P, S, layers.find(l => l.key === 'top').tris, HUM_XR.top, ex);
  if (has('top') && T.collar) { const l = layers.find(l => l.key === 'top'); humCollar(A, C, P, l.S, l.NS, T.collar, HUM_XR.top, ex, 0); }   // under a jacket's collar
  if (has('out') && O.btn != null) humLapels(A, C, P, layers.find(l => l.key === 'out').tris, O, HUM_XR.out, ex);
  if (has('out') && O.collar) humCollar(A, C, P, S, NS, O.collar, HUM_XR.out, ex, has('top') && T.collar ? 0.012 : 0.002);
  if (has('out') && O.hood) humHood(A, C, P, S, NS, HUM_XR.out, ex, 0);
  else if (has('top') && T.hood) humHood(A, C, P, S, NS, HUM_XR.top, ex, has('out') ? 0.01 : 0);
  res.ex = ex; res.S = S;
  return res;
}
