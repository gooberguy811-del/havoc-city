// =====================================================================
//  PERTH'S RELIEF: the real lie of the land, exaggerated so the city feels as hilly as it is, every road on its own
//  smooth profile, bridges over what they cross and tunnels under it. The heights come with the map (PERTH_OSM v2,
//  made by source/tools/map): the ground on a 10 m grid, and the heights along every road. Heights from Terrain Tiles,
//  out of Geoscience Australia's 5 m LiDAR DEM, (c) Commonwealth of Australia (Geoscience Australia), CC BY 4.0.
//  - terH(x, z) is the ground; terAt(x, z, y) is what you'd stand on there: a road, a bridge deck if you're up at
//    it, a tunnel floor if you're down in it. heightAt (30-world.js) asks it on Perth.
//  - The ground is drawn in 640 m squares near the camera (every 10 m close by, coarser further off), coloured by
//    what's on it (parks, sand, car parks, dirt) from an 8 m picture of the map's ground, and bare earth where steep.
// =====================================================================
const TER = { on: false, CH: 64, chunks: new Map(), mat: null, hit: -1, cutX: 1e9, ents: [], G: null, bulbs: new Map(), tubes: [], mouths: [], decks: [], piers: [] };
const TER_FOOT = 8.4, TER_DECK = 0.9, TER_KC = 32, TER_KR = 8;
// tunnels: ceiling height over the road, roof thickness, walkway beyond the road's edge; bridges: deck thickness,
// parapet height, the deck's edge beyond the road's
const TER_ROOF = 6, TER_SLAB = 0.6, TER_TW = 1.2, TER_DK = 1.2, TER_PAR = 0.95, TER_DW = 0.8;

// the map's heights are in: the ground grid and what's needed to look things up quickly
function terSetup(W, D) {
  TER.on = false; TER.chunks.clear(); TER.bulbs.clear(); TER.ents = []; TER.G = null; TER.cutX = 1e9; TER.J = null; TER.jAt = null;
  if (!D.H) return;
  const T = W.osmMeta.ter;
  Object.assign(TER, { on: true, s: T.s, x0: T.x0, z0: T.z0, nx: T.nx, nz: T.nz, w: T.nx + 1, H: D.H, exag: T.exag, D, E: W.edges, N: W.nodes });
  W.ter = TER; TER.metro = W.id==="metro";
  if (W.id === "metro") metroProfiles(W,D);
}
// the ground, on the grid's own triangles (the same split the drawing uses)
function terH(x, z) {
  const T = TER; let u = (x - T.x0) / T.s, v = (z - T.z0) / T.s;
  if (!(u > 0)) u = 0; else if (u > T.nx - 1e-4) u = T.nx - 1e-4;
  if (!(v > 0)) v = 0; else if (v > T.nz - 1e-4) v = T.nz - 1e-4;
  const i = u | 0, j = v | 0, tx = u - i, tz = v - j, w = T.w, H = T.H, k = j * w + i;
  return (tx > tz ? H[k] + (H[k + 1] - H[k]) * tx + (H[k + w + 1] - H[k + 1]) * tz : H[k] + (H[k + w] - H[k]) * tz + (H[k + w + 1] - H[k + w]) * tx) * 0.1;
}
// how high road i is, s metres along it from its first node
function terEdgeY(i, s) {
  const D = TER.D, e = TER.E[i], o = D.eo[i], n = D.eo[i + 1] - o + 1, f = (s <= 0 ? 0 : s >= e.len ? 1 : s / e.len) * n;
  let j = f | 0; if (j >= n) j = n - 1;
  const a = j === 0 ? D.ny[e.a] : D.ey[o + j - 1], b = j === n - 1 ? D.ny[e.b] : D.ey[o + j];
  const y = a + (b-a)*(f-j);
  if (!e.ease) return y;
  const r=Math.min(10,e.len*.5),d=e.len-s;
  if (s>0 && s<r) return y+e.ease[0]*s*(1-s/r)**2;
  if (d>0 && d<r) return y+e.ease[1]*d*(1-d/r)**2;
  return y;
}
// the height of road i at the point on it nearest (x, z)
function terEdgeAt(i, x, z) {
  const e = TER.E[i], A = TER.N[e.a], B = TER.N[e.b];
  return terEdgeY(i, ((x - A.x) * (B.x - A.x) + (z - A.z) * (B.z - A.z)) / (e.len || 1));
}
// the road pieces near each 32 m square: every road, and the turning circles at dead ends.
// kind 0: on the ground, always what you stand on near it; 1: a bridge or a road over the water, only if you're up
// at its deck; 2: a tunnel, only if you're down in it.
function terRoads(W) {
  if (!TER.on) return;
  const D = TER.D, N = W.nodes, E = W.edges, hw = W.hw, ents = TER.ents = [];
  terTunnels(W);
  for (let i = 0; i < D.ne; i++) {
    const e = E[i], A = N[e.a], B = N[e.b]; if (e.len < 0.05) continue;
    const kind = e.tk = D.tun[i] && !e.openCut ? 2 : e.br || e.wet || e.ovp ? 1 : 0;
    ents.push({ e: i, ax: A.x, az: A.z, ux: (B.x - A.x) / e.len, uz: (B.z - A.z) / e.len, len: e.len, kind, lim: kind ? hw + TER_DECK : TER_FOOT, y: 0 });
  }
  // dead ends: a turning circle, as big as the buildings round it allow (not where the map just cuts a road off)
  const Bd = W.bounds;
  for (const nd of N) {
    if (nd.hill || nd.edges.length !== 1 || nd.id >= D.nn) continue;
    const e = E[nd.edges[0]]; if (e.tk || e.cls > 3 || e.len < 12 || e.noBulb) continue;
    if (nd.x < Bd.x0 + 40 || nd.x > W.osmMeta.bounds[1] - 40 || nd.z < Bd.z0 + 40 || nd.z > Bd.z1 - 40 || maskWater(W.wmask, nd.x, nd.z)) continue;
    const O = N[e.a === nd.id ? e.b : e.a], ux = (nd.x - O.x) / e.len, uz = (nd.z - O.z) / e.len;
    let R = hw + 3;
    for (; R > hw + 0.6; R -= 0.8) {
      let clear = true;
      for (let k = 0; k < 14 && clear; k++) { const a = k / 14 * TAU, cx = nd.x + ux * (R - hw) * 0.6, cz = nd.z + uz * (R - hw) * 0.6, x = cx + Math.cos(a) * (R + 1.2), z = cz + Math.sin(a) * (R + 1.2); if (osmInBuilding(W, x, z, 0.3)) clear = false; }
      if (clear) break;
    }
    const cx = nd.x + ux * (R - hw) * 0.6, cz = nd.z + uz * (R - hw) * 0.6;
    TER.bulbs.set(nd.id, { x: cx, z: cz, r: R, y: D.ny[nd.id], e: e.id });
    ents.push({ e: -1, ax: cx, az: cz, ux: 1, uz: 0, len: 0, kind: 0, lim: R + 2.4, y: D.ny[nd.id] });
  }
  // a packed grid of them
  const c = TER_KC, x0 = TER.x0, z0 = TER.z0, gx = Math.ceil(TER.nx * TER.s / c) + 1, gz = Math.ceil(TER.nz * TER.s / c) + 1, cnt = new Int32Array(gx * gz + 1);
  const span = (r, f) => { const m = r.lim + 1, ax = r.ax, az = r.az, bx = r.ax + r.ux * r.len, bz = r.az + r.uz * r.len;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - m - x0) / c)), i1 = Math.min(gx - 1, Math.floor((Math.max(ax, bx) + m - x0) / c));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - m - z0) / c)), j1 = Math.min(gz - 1, Math.floor((Math.max(az, bz) + m - z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // only the squares the piece actually comes near
      const qx = x0 + (i + 0.5) * c, qz = z0 + (j + 0.5) * c, px = qx - ax, pz = qz - az, t = clamp(px * r.ux + pz * r.uz, 0, r.len);
      if (Math.hypot(px - r.ux * t, pz - r.uz * t) > m + c * 0.71) continue;
      f(j * gx + i);
    } };
  ents.forEach(r => span(r, k => cnt[k + 1]++));
  for (let k = 0; k < gx * gz; k++) cnt[k + 1] += cnt[k];
  const fill = cnt.slice(0, gx * gz), list = new Int32Array(cnt[gx * gz]);
  ents.forEach((r, q) => span(r, k => { list[fill[k]++] = q; }));
  TER.G = { c, x0, z0, gx, gz, start: cnt, list };
  terJunctions(W);
  terBridges(W);
  terStructBoxes(W);
  if (W.id==="metro") W.post=(W.post||[]).concat([root=>metroCrossings(W,root)]);
}

// ---------- junctions on a slope ----------
// Roads come into a junction at their own heights and grades; drawn as they are, the patch in the middle folds into a
// tent and each footpath stops at its own road's height, a step to the next. So each junction gets one surface: the
// plane that best fits its roads out to the edge of the patch, plus each road's own rise and fall off that plane
// (blended by how near the road is), and every road there eases from its own profile onto it over the last 10 m in.
// The strips, the patch, the footpaths, the crossings and the wheels all go by it (terSurf).
function terJunctions(W) {
  const N = W.nodes, E = W.edges, D = TER.D, hw = W.hw, jc = W.jc && W.jc.trim.length === E.length * 4 ? W.jc : osmCaps(W);
  const J = TER.J = [], at = TER.jAt = new Int32Array(N.length).fill(-1);
  for (const nd of N) {
    if (!jc.patch[nd.id] || nd.hill || nd.id >= D.nn) continue;
    const r = [];
    for (const id of nd.edges) { const e = E[id]; if (id >= D.ne || e.len < 0.05) continue; const O = N[e.a === nd.id ? e.b : e.a]; r.push({ e: id, ux: (O.x - nd.x) / e.len, uz: (O.z - nd.z) / e.len, len: e.len, rev: e.b === nd.id }); }
    if (r.length < 2) continue;
    const cap = jc.caps[nd.id], rin = cap + hw + 1, j = { x: nd.x, z: nd.z, y: D.ny[nd.id], rin, rout: rin + 10, r, a: 0, b: 0, c: 0 };
    // the plane: the node (twice over) and each road at half the patch's reach and at its edge
    let n = 2, sx = 0, sz = 0, sy = 2 * j.y, sxx = 0.5, szz = 0.5, sxz = 0, sxy = 0, szy = 0;
    for (const q of r) for (const f of [0.5, 1]) {
      const t = Math.min(q.len, rin * f), x = q.ux * t, z = q.uz * t, y = terEdgeY(q.e, q.rev ? q.len - t : t);
      n++; sx += x; sz += z; sy += y; sxx += x * x; szz += z * z; sxz += x * z; sxy += x * y; szy += z * y;
    }
    // least squares for y = a + b x + c z (x, z from the node), solved by Cramer's rule
    const M = [[n, sx, sz], [sx, sxx, sxz], [sz, sxz, szz]], V = [sy, sxy, szy];
    const det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const d0 = det3(M);
    if (Math.abs(d0) > 1e-6) { const col = k => M.map((row, i) => row.map((v, c) => c === k ? V[i] : v)); j.a = det3(col(0)) / d0; j.b = det3(col(1)) / d0; j.c = det3(col(2)) / d0; }
    else j.a = j.y;
    at[nd.id] = J.length; J.push(j);
  }
  // how far the surface strays from the roads' own heights round each junction: how finely it needs drawing
  for (const j of J) {
    let dev = 0;
    for (const q of j.r) for (const t of [j.rin - hw - 1, j.rin, j.rin + 5]) {
      const tc = Math.min(q.len, t), y = terEdgeY(q.e, q.rev ? q.len - tc : tc);
      for (const o of [-hw, 0, hw]) { const x = j.x + q.ux * tc - q.uz * o, z = j.z + q.uz * tc + q.ux * o; dev = Math.max(dev, Math.abs(terSurf(q.e, x, z, y) - y)); }
    }
    j.dev = dev; j.step = dev < 0.1 ? 8 : dev < 0.5 ? 4 : 2.5;
  }
  terJGround(W);
}
// the ground round each junction to just under the roads there, as the map builder leaves it along every road (to
// the back of the footpath and most of a grid square on), but under the junction's surface rather than the lowest
// road's own height: otherwise the higher roads' footpaths are left up on walls
function terJGround(W) {
  const T = TER, G = T.G, S = T.s, H = T.H, reach = TER_FOOT + S * 0.75, ents = T.ents, L = G.list;
  for (const j of T.J) {
    if (j.dev < 0.05) continue;
    const R = j.rout, i0 = Math.max(0, Math.floor((j.x - R - T.x0) / S)), i1 = Math.min(T.nx, Math.ceil((j.x + R - T.x0) / S));
    const k0 = Math.max(0, Math.floor((j.z - R - T.z0) / S)), k1 = Math.min(T.nz, Math.ceil((j.z + R - T.z0) / S));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const x = T.x0 + i * S, z = T.z0 + k * S; if (Math.hypot(x - j.x, z - j.z) > R || maskWater(W.wmask, x, z)) continue;
      const gi = Math.floor((x - G.x0) / G.c), gj = Math.floor((z - G.z0) / G.c); let lo = 1e9, mine = false;
      for (let b = gj - 1; b <= gj + 1; b++) for (let a = gi - 1; a <= gi + 1; a++) {
        if (a < 0 || b < 0 || a >= G.gx || b >= G.gz) continue;
        const c = b * G.gx + a;
        for (let q = G.start[c]; q < G.start[c + 1]; q++) {
          const r = ents[L[q]]; if (r.kind !== 0) continue;
          const px = x - r.ax, pz = z - r.az, t = r.len ? clamp(px * r.ux + pz * r.uz, 0, r.len) : 0;
          if (Math.hypot(px - r.ux * t, pz - r.uz * t) > (r.e < 0 ? r.lim : reach)) continue;
          const y = r.e < 0 ? r.y : terSurf(r.e, x, z, terEdgeY(r.e, t)); if (y < lo) lo = y;
          if (r.e >= 0 && j.r.some(o => o.e === r.e)) mine = true;
        }
      }
      if (mine && lo < 1e8) H[k * T.w + i] = Math.round((lo - 0.25) * 10);
    }
  }
}
// the junction's surface at (x, z): its plane, plus each road's height off the plane where (x, z) lies along it
function terJB(j, x, z) {
  const px = x - j.x, pz = z - j.z; let sw = 0, sy = 0;
  for (const q of j.r) {
    let t = px * q.ux + pz * q.uz; if (t < 0) t = 0; else if (t > q.len) t = q.len;
    const dx = px - q.ux * t, dz = pz - q.uz * t, w = 1 / (dx * dx + dz * dz + 1), qx = q.ux * t, qz = q.uz * t;
    sw += w; sy += w * (terEdgeY(q.e, q.rev ? q.len - t : t) - (j.a + j.b * qx + j.c * qz));
  }
  return j.a + j.b * px + j.c * pz + sy / sw;
}
// how far (x, z) is inside the junction's reach: 1 out to the edge of the patch, easing to 0 over the next 10 m
function terJw(j, x, z) {
  const d = Math.hypot(x - j.x, z - j.z); if (d <= j.rin) return 1; if (d >= j.rout) return 0;
  const f = (j.rout - d) / (j.rout - j.rin); return f * f * (3 - 2 * f);
}
// the paved surface at (x, z) on road i, whose own height there is y: the road itself, or near a junction at either
// end, eased onto that junction's surface
function terSurf(i, x, z, y) {
  if (!TER.J || i < 0 || i >= TER.D.ne) return y;
  const e = TER.E[i], ja = TER.jAt[e.a], jb = TER.jAt[e.b];
  if (ja < 0 && jb < 0) return y;
  let bm = 0, sb = 0, sy = 0;
  if (ja >= 0) { const j = TER.J[ja], b = terJw(j, x, z); if (b > 0) { sb += b; sy += b * terJB(j, x, z); bm = b; } }
  if (jb >= 0) { const j = TER.J[jb], b = terJw(j, x, z); if (b > 0) { sb += b; sy += b * terJB(j, x, z); if (b > bm) bm = b; } }
  return sb ? ((1 - bm) * y + sy) / (1 - bm + sb) : y;
}
// the same for a junction's own patch: its surface, and those of the junctions at the far ends of its roads
function terSurfJ(nid, x, z) {
  const ji = TER.J ? TER.jAt[nid] : -1; if (ji < 0) return null;
  const j = TER.J[ji]; let sb = terJw(j, x, z), sy = sb * terJB(j, x, z);
  for (const q of j.r) { const e = TER.E[q.e], o = TER.jAt[q.rev ? e.a : e.b]; if (o < 0 || o === ji) continue; const k = TER.J[o], b = terJw(k, x, z); if (b > 0) { sb += b; sy += b * terJB(k, x, z); } }
  return sb ? sy / sb : terJB(j, x, z);
}

// lower the ground along a stretch of road to just under it, flat to `flat` metres out and then up a 1:1 bank
function terCut(i, s0, s1, flat) {
  const T = TER, e = T.E[i], A = T.N[e.a], B = T.N[e.b], ux = (B.x - A.x) / e.len, uz = (B.z - A.z) / e.len, H = T.H, S = T.s, reach = flat + 40;
  const xa = A.x + ux * s0, za = A.z + uz * s0, xb = A.x + ux * s1, zb = A.z + uz * s1, L = s1 - s0;
  const i0 = Math.max(0, Math.floor((Math.min(xa, xb) - reach - T.x0) / S)), i1 = Math.min(T.nx, Math.ceil((Math.max(xa, xb) + reach - T.x0) / S));
  const j0 = Math.max(0, Math.floor((Math.min(za, zb) - reach - T.z0) / S)), j1 = Math.min(T.nz, Math.ceil((Math.max(za, zb) + reach - T.z0) / S));
  for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
    const x = T.x0 + k * S, z = T.z0 + j * S, t = clamp((x - xa) * ux + (z - za) * uz, 0, L), d = Math.hypot(x - xa - ux * t, z - za - uz * t);
    if (d > reach) continue;
    const want = Math.round((terEdgeY(i, s0 + t) - 0.25 + Math.max(0, d - flat)) * 10), o = j * T.w + k;
    if (want < H[o]) H[o] = want;
  }
}
// the tunnels: each run of tunnel road, the cutting down to each of its mouths, and the mouths themselves.
// A "tunnel" with no real ground over it (a culvert under a road, say) is just drawn as a road in a cutting.
function terTunnels(W) {
  const T = TER, D = T.D, N = W.nodes, E = W.edges, hw = W.hw;
  T.tubes = []; T.mouths = [];
  const ids = []; for (let i = 0; i < D.ne; i++) if (D.tun[i] && E[i].len > 0.05) ids.push(i);
  if (!ids.length) return;
  const roofTop = TER_ROOF + TER_SLAB, at = (i, s) => { const e = E[i], A = N[e.a], B = N[e.b], f = clamp(s / e.len, 0, 1); return [A.x + (B.x - A.x) * f, A.z + (B.z - A.z) * f]; };
  const cover = (i, s) => { const [x, z] = at(i, s); return terH(x, z) - terEdgeY(i, s) - roofTop; };
  // runs of tunnel joined end to end
  const par = new Map(), find = a => { while (par.get(a) !== a) a = par.get(a); return a; };
  for (const i of ids) for (const n of [E[i].a, E[i].b]) if (!par.has(n)) par.set(n, n);
  for (const i of ids) { const a = find(E[i].a), b = find(E[i].b); if (a !== b) par.set(a, b); }
  const runs = new Map(); for (const i of ids) { const r = find(E[i].a); if (!runs.has(r)) runs.set(r, []); runs.get(r).push(i); }
  const cuts = [];
  for (const run of runs.values()) {
    const inRun = new Set(run);
    let deep = -1e9; for (const i of run) for (let s = 0; s <= E[i].len; s += 4) deep = Math.max(deep, cover(i, s));
    const metro = W.id==="metro" && run.some(i=>D.names[E[i].nm]==="Graham Farmer Freeway");
    if (!metro && deep < 2) { for (const i of run) { E[i].openCut = 1; cuts.push([i, 0, E[i].len]); } continue; }
    // from each mouth of the run, in along the tunnel until there's ground over the roof
    const open = new Map();   // edge -> [open from a up to s, open from b back to s]
    const walk = (nd, from, gone) => {
      for (const i of N[nd].edges) {
        if (!inRun.has(i) || i === from) continue;
        const e = E[i], fwd = e.a === nd;
        let s = 0; for (; s <= e.len; s += 2) if (cover(i, fwd ? s : e.len - s) >= 0.5) break;
        const o = open.get(i) || [0, 0]; open.set(i, o);
        if (s <= e.len) { if (fwd) o[0] = Math.max(o[0], s); else o[1] = Math.max(o[1], s); continue; }
        if (fwd) o[0] = e.len; else o[1] = e.len;
        if (gone + e.len < 300) walk(fwd ? e.b : e.a, i, gone + e.len);
      }
    };
    for (const n of new Set(run.flatMap(i => [E[i].a, E[i].b]))) {
      const nd = N[n]; if (nd.edges.length > 1 && nd.edges.every(i => inRun.has(i))) continue;
      if (!metro) walk(n, -1, 0);
    }
    for (const i of run) {
      const e = E[i], o = open.get(i) || [0, 0], s0 = o[0], s1 = e.len - o[1];
      if (s0 > 0) cuts.push([i, 0, Math.min(e.len, s0)]);
      if (o[1] > 0) cuts.push([i, Math.max(0, s1), e.len]);
      if (s1 - s0 < 1) { e.openCut = 1; continue; }
      T.tubes.push({ e: i, s0, s1 });
      // a mouth wherever the covered stretch starts or ends short of a node that carries on underground
      for (const [s, dir] of [[s0, 1], [s1, -1]]) {
        const nd = N[dir > 0 ? e.a : e.b];
        if ((dir > 0 ? s0 : o[1]) <= 0 && nd.edges.every(j => inRun.has(j)) && nd.edges.length > 1) continue;
        const [x, z] = at(i, s), A = N[e.a], B = N[e.b], ux = (B.x - A.x) / e.len * dir, uz = (B.z - A.z) / e.len * dir;
        T.mouths.push({ metro, e: i, s, x, z, ux, uz, y: terEdgeY(i, s) });
      }
    }
  }
  // two pieces of road meeting right at a portal give it two mouths a step apart: one headwall is enough
  T.mouths = T.mouths.filter((m, k) => !T.mouths.some((q, j) => j < k && Math.hypot(q.x - m.x, q.z - m.z) < 6 && q.ux * m.ux + q.uz * m.uz > 0.8 && Math.abs(q.y - m.y) < 1.5));
  // the headwalls stand on the ground as it was, so find how high it is behind each before the cuttings go in
  for (const m of T.mouths) {
    if(m.metro){
      const e=E[m.e];
      if(m.s===0)terCut(m.e,0,Math.min(3,e.len),9);
      else terCut(m.e,Math.max(0,e.len-3),e.len,9)
    }
    const K = 17, half = m.metro ? 10 : TER_FOOT + 7.5 + 10; m.half = half; m.top = [];
    for (let k = 0; k <= K; k++) { const o = -half + 2 * half * k / K, x = m.x - m.uz * o + m.ux * 3, z = m.z + m.ux * o + m.uz * 3; m.top.push(Math.max(m.y + roofTop + 0.4, terH(x, z) + 0.4)); }
  }
  for (const [i, s0, s1] of cuts) if (s1 - s0 > 0.1) terCut(i, s0, s1, TER_FOOT + 7.5);
  if (!TER.metro) terOverpasses(W, cuts);   // (Perth Metro has its own crossings: metroCrossings)
}
// A street on the ground across a tunnel's open approach, well up over it (Fitzgerald and Lord Streets over the Graham
// Farmer cuttings): it becomes an overpass, a deck with parapets, so the cutting runs on under it to the mouth. As a
// street on the ground its kerbs dropped to the floor of the cutting, a wall right across the freeway.
function terOverpasses(W, cuts) {
  const T = TER, D = T.D, E = W.edges, N = W.nodes, hw = W.hw, pts = [], reach = 2 * hw + TER_TW;
  for (const [i, s0, s1] of cuts) {
    const e = E[i], A = N[e.a], B = N[e.b];
    for (let s = s0; s <= s1 + 1e-6; s += 2) { const f = s / e.len; pts.push([A.x + (B.x - A.x) * f, A.z + (B.z - A.z) * f, terEdgeY(i, s)]); }
  }
  if (!pts.length) return;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  for (let q = 0; q < D.ne; q++) {
    const e = E[q]; if (D.tun[q] || e.br || e.wet || e.hill || e.len < 0.05) continue;
    const A = N[e.a], B = N[e.b];
    if (Math.max(A.x, B.x) < x0 - reach || Math.min(A.x, B.x) > x1 + reach || Math.max(A.z, B.z) < z0 - reach || Math.min(A.z, B.z) > z1 + reach) continue;
    const ux = (B.x - A.x) / e.len, uz = (B.z - A.z) / e.len;
    for (const p of pts) {
      const px = p[0] - A.x, pz = p[1] - A.z, t = clamp(px * ux + pz * uz, 0, e.len);
      if (Math.hypot(px - ux * t, pz - uz * t) < reach && terEdgeY(q, t) - p[2] > TER_DK + 4.5) { e.ovp = 1; break; }
    }
  }
}

// the bridges: which edges of each deck get a parapet, where the piers go
function terBridges(W) {
  const T = TER, E = W.edges, N = W.nodes, hw = W.hw; T.decks = []; T.piers = [];
  // another road's surface at (x, z), near height y? (then it's a junction or a twin deck there, not an edge)
  const other = (x, z, y, self, pad) => {
    const G = T.G, i = Math.floor((x - G.x0) / G.c), j = Math.floor((z - G.z0) / G.c); if (i < 0 || j < 0 || i >= G.gx || j >= G.gz) return false;
    const k = j * G.gx + i;
    for (let q = G.start[k]; q < G.start[k + 1]; q++) {
      const r = T.ents[G.list[q]]; if (r.e === self || r.e < 0 || r.kind === 2) continue;
      const px = x - r.ax, pz = z - r.az, t = clamp(px * r.ux + pz * r.uz, 0, r.len);
      if (Math.hypot(px - r.ux * t, pz - r.uz * t) < hw + pad && Math.abs(terEdgeY(r.e, t) - y) < 3) return true;
    }
    return false;
  };
  // a road or deck below (x, z), more than 3 m under y: no pier there
  const below = (x, z, y) => {
    const G = T.G, i = Math.floor((x - G.x0) / G.c), j = Math.floor((z - G.z0) / G.c); if (i < 0 || j < 0 || i >= G.gx || j >= G.gz) return false;
    const k = j * G.gx + i;
    for (let q = G.start[k]; q < G.start[k + 1]; q++) {
      const r = T.ents[G.list[q]], px = x - r.ax, pz = z - r.az, t = r.len ? clamp(px * r.ux + pz * r.uz, 0, r.len) : 0;
      if (Math.hypot(px - r.ux * t, pz - r.uz * t) > (r.kind === 0 ? r.lim : hw + 1.5)) continue;
      if ((r.e < 0 ? r.y : terEdgeY(r.e, t)) < y - 3) return true;
    }
    return false;
  };
  for (const r of T.ents) {
    const route=W.id==="metro"?metroRoute(r,W):'';
    if(r.kind!==1 && route!=='Freeway')continue;
    const e = E[r.e], n = Math.max(1, Math.ceil(r.len / 4)), pts = [], ox = -r.uz, oz = r.ux, pe = hw + TER_DW - 0.15;
    for (let k = 0; k <= n; k++) {
      const s = r.len * k / n, x = r.ax + r.ux * s, z = r.az + r.uz * s, y = terEdgeY(r.e, s), p = { s, x, z, y, side: [0, 0] };
      for (const sd of [0, 1]) {
        const sg = sd ? -1 : 1, px = x + ox * pe * sg, pz = z + oz * pe * sg;
        // a parapet where the drop beside the deck is worth guarding and no other road joins there
        p.side[sd] = route && route!=="Overpass" ? +metroGuard(W,r,px,pz,y) : y - Math.max(terH(px + ox * sg * 2, pz + oz * sg * 2), -2.5) > 1.1 && !other(px, pz, y, r.e, 0.4) ? 1 : 0;
      }
      pts.push(p);
    }
    T.decks.push({ route, e: r.e, ux: r.ux, uz: r.uz, ox, oz, pts });
    // piers about every 28 m where the deck is up off the ground, never on a road or deck below
    if(route==='Freeway')continue;
    const np = route==='Narrows' ? 4 : Math.floor(r.len / (route==='Windan'?43:route==='Mount Henry'?51:route==='Stirling'?48:28));
    for (let k = 1; k <= np; k++) {
      let s=r.len*k/(np+1);
      if(route==='Narrows'){
        const zPier=[1105,1176,1274,1345][k-1];
        s=(zPier-r.az)/r.uz;if(s<=0||s>=r.len)continue;
      }
      const x = r.ax + r.ux * s, z = r.az + r.uz * s, y = terEdgeY(r.e, s), hl = hw * 0.72;
      let g = 1e9, bad = false;
      for (let q = -2; q <= 2; q++) { const qx = x + ox * hl * q / 2, qz = z + oz * hl * q / 2; g = Math.min(g, terH(qx, qz)); if (below(qx, qz, y)) bad = true; }
      if (bad || y - TER_DK - g < 1.5) continue;
      T.piers.push({ route, x, z, ux: r.ux, uz: r.uz, ox, oz, hl, y0: g - 1, y1: y - TER_DK });
    }
  }
}
// what you bump into: parapets, piers, tunnel walls and headwalls
function terStructBoxes(W) {
  const T = TER, hw = W.hw, bx = (x, z, h, y0, y1, kind) => { const b = W.addBox(x - h, z - h, x + h, z + h, y1, kind); b.y0 = y0; return b; };
  for (const d of T.decks) {
    for (let k = 0; k + 1 < d.pts.length; k++) {
      const p = d.pts[k], q = d.pts[k + 1];
      for (const sd of [0, 1]) {
        if (!p.side[sd] || !q.side[sd]) continue;
        const sg = sd ? -1 : 1, o = (hw + TER_DW - 0.2) * sg;
        for (let f = 0; f < 1; f += d.route ? .25 : .5) { const x = p.x + (q.x - p.x) * f + d.ox * o, z = p.z + (q.z - p.z) * f + d.oz * o, y = p.y + (q.y - p.y) * f; bx(x, z, d.route ? .51 : .35, y - 0.6, y + TER_PAR, 'rail'); }
      }
    }
  }
  for (const p of T.piers) for (let q = -p.hl; q <= p.hl + 0.01; q += 1.3) bx(p.x + p.ox * q, p.z + p.oz * q, 0.65, p.y0, p.y1, 'pier');
  const tw = hw + TER_TW + 0.4;
  for (const t of T.tubes) {
    const e = T.E[t.e], A = T.N[e.a], B = T.N[e.b], ux = (B.x - A.x) / e.len, uz = (B.z - A.z) / e.len;
    for (let s = t.s0; s <= t.s1; s += 1.5) {
      const y = terEdgeY(t.e, s);
      for (const sg of [1, -1]) {
        const x = A.x + ux * s - uz * tw * sg, z = A.z + uz * s + ux * tw * sg;
        if (!terInTube(x, z, y, t.e, hw)) bx(x, z, 0.4, y - 1, y + TER_ROOF + 0.5, 'wall');
      }
    }
  }
  for (const m of T.mouths) {
    const open = m.metro ? 9.4 : hw + TER_TW, gaps = terMouthGaps(m, hw);
    for (let o = -m.half; o <= m.half; o += 1.2) {
      const x = m.x - m.uz * o - m.ux * 0.6, z = m.z + m.ux * o - m.uz * 0.6, k = Math.round((o + m.half) / (2 * m.half) * (m.top.length - 1)), top = m.top[clamp(k, 0, m.top.length - 1)];
      let y0 = Math.abs(o) < open ? m.y + TER_ROOF : m.y - 1;
      for (const g of gaps) if (o > g[0] - 0.6 && o < g[1] + 0.6) y0 = Math.max(y0, g[2]);
      if (y0 < top - 0.3) bx(x, z, 0.6, y0, top, 'wall');
    }
  }
}
// another road running through a headwall's line within its height (a ramp beside the tunnel in a cutting of its own, the
// next bore along): the wall opens for it, right up where that road is open to the sky, up to its roof where it goes in
// too. [from, to, the wall's foot there] along the wall, worked out once the road grid is there
function terMouthGaps(m, hw) {
  if (m.gaps) return m.gaps;
  if (TER.metro) return m.gaps = [];   // Perth Metro's portals stay as its maker built them
  const T = TER, G = T.G, wid = hw + TER_TW, K = m.top.length - 1, hits = [];
  if (!G) return [];
  for (let o = -m.half; o <= m.half + 1e-6; o += 0.6) {
    if (Math.abs(o) < wid) continue;
    const x = m.x - m.uz * o, z = m.z + m.ux * o, i = Math.floor((x - G.x0) / G.c), j = Math.floor((z - G.z0) / G.c);
    if (i < 0 || j < 0 || i >= G.gx || j >= G.gz) continue;
    const f = clamp((o + m.half) / (2 * m.half) * K, 0, K), fi = Math.min(K - 1, f | 0), top = m.top[fi] + (m.top[fi + 1] - m.top[fi]) * (f - fi), c = j * G.gx + i;
    let foot = -1e9;
    for (let q = G.start[c]; q < G.start[c + 1]; q++) {
      const r = T.ents[G.list[q]]; if (r.e < 0 || r.e === m.e) continue;
      const px = x - r.ax, pz = z - r.az, t = clamp(px * r.ux + pz * r.uz, 0, r.len);
      if (Math.hypot(px - r.ux * t, pz - r.uz * t) > wid) continue;
      const y = terEdgeY(r.e, t); if (y < m.y - 3 || y > top - 1) continue;
      const under = T.tubes.some(u => u.e === r.e && t > u.s0 - 2 && t < u.s1 + 2);
      foot = Math.max(foot, under ? y + TER_ROOF : 1e9);
    }
    if (foot > -1e9) hits.push([o, foot]);
  }
  const gaps = m.gaps = [];
  for (const [o, foot] of hits) {
    const g = gaps[gaps.length - 1];
    if (g && o - g[1] < 0.7) { g[1] = o; g[2] = Math.min(g[2], foot); } else gaps.push([o, o, foot]);
  }
  for (const g of gaps) { g[0] -= 0.3; g[1] += 0.3; }
  return gaps;
}
// the top of the roof of a tunnel under (x, z) (over its roadway and walkways), or -1e9: a building over a tunnel stands
// on it, its plinth and its collider no lower (the ground beside a portal is dug out, which would take them down inside)
function terRoofAt(x, z) {
  const T = TER, G = T.G; if (!G || T.metro) return -1e9;   // (not on Perth Metro: as its maker had it)
  const i = Math.floor((x - G.x0) / G.c), j = Math.floor((z - G.z0) / G.c); if (i < 0 || j < 0 || i >= G.gx || j >= G.gz) return -1e9;
  const k = j * G.gx + i, reach = W.hw + TER_TW + 0.5; let top = -1e9;
  for (let q = G.start[k]; q < G.start[k + 1]; q++) {
    const r = T.ents[G.list[q]]; if (r.kind !== 2) continue;
    const px = x - r.ax, pz = z - r.az, t = clamp(px * r.ux + pz * r.uz, 0, r.len);
    if (Math.hypot(px - r.ux * t, pz - r.uz * t) < reach) top = Math.max(top, terEdgeY(r.e, t) + TER_ROOF + TER_SLAB);
  }
  return top;
}
// is (x, z) inside the roadway of some other stretch of tunnel at about height y? (twin bores side by side open into one)
function terInTube(x, z, y, self, hw) {
  if(TER.metro){
    for(const m of TER.mouths)if(m.metro&&Math.hypot(m.x-x,m.z-z)<18 && Math.abs(m.y-y)<4 && Math.abs((x-m.x)*m.uz-(z-m.z)*m.ux)<9.2)return true;
  }
  for (const t of TER.tubes) {
    if (t.e === self) continue;
    const e = TER.E[t.e], A = TER.N[e.a], B = TER.N[e.b], ux = (B.x - A.x) / e.len, uz = (B.z - A.z) / e.len, s = (x - A.x) * ux + (z - A.z) * uz;
    if (s < t.s0 - 1 || s > t.s1 + 1) {
      if(!TER.metro || e.cls!==5)continue;
      const c=clamp(s,t.s0,t.s1);
      if(Math.hypot(x-A.x-ux*c,z-A.z-uz*c)<hw+TER_TW && Math.abs(terEdgeY(t.e,c)-y)<4)return true;
      continue;
    }
    if (Math.hypot(x - A.x - ux * s, z - A.z - uz * s) < hw + TER_TW && Math.abs(terEdgeY(t.e, s) - y) < 4) return true;
  }
  return false;
}
// what you'd stand on at (x, z), coming from height y (leave y out for the ground itself: no decks, no tunnels).
// TER.hit says what it was: -1 the ground, 0 a road on the ground, 1 a deck, 2 a tunnel.
function terAt(x, z, y) {
  const g = terH(x, z), G = TER.G; TER.hit = -1;
  if (!G) return g;
  const i = Math.floor((x - G.x0) / G.c), j = Math.floor((z - G.z0) / G.c);
  if (i < 0 || j < 0 || i >= G.gx || j >= G.gz) return g;
  const k = j * G.gx + i, L = G.list, ents = TER.ents, up = y !== undefined;
  // a deck or a tunnel only counts past its ends (round a bend, say) where no other road does: where a bridge meets the
  // road it carries on as, that road takes over at once, without a step
  // the same goes for a road's rounded end on the ground: it's flat at the end's height, which on a slope stands above the
  // road it carries on as (an invisible step, nothing like the strip that's drawn), so it only counts where no road runs
  // (on Perth Metro a rounded end only counts where no road, deck or tunnel does, as the map's maker had it)
  // Perth Metro's stacked ramps: the running surface nearest the car wins, not the highest overlapping shoulder
  let nearY, nearKind, score = 1.45;
  let gr = -1e9, grE = -1e9, dk = -1e9, tn = -1e9, dkE = -1e9, tnE = -1e9;
  for (let q = G.start[k], q1 = G.start[k + 1]; q < q1; q++) {
    const r = ents[L[q]], px = x - r.ax, pz = z - r.az, t = r.len ? (px * r.ux + pz * r.uz) : 0, tc = t < 0 ? 0 : t > r.len ? r.len : t, dx = px - r.ux * tc, dz = pz - r.uz * tc;
    if (dx * dx + dz * dz > r.lim * r.lim) continue;
    if (TER.metro && up && r.e >= 0 && dx * dx + dz * dz <= 36 && t >= -0.35 && t <= r.len + 0.35) {
      const level = terSurf(r.e, x, z, terEdgeY(r.e, tc)), weight = Math.abs(level - y) + 0.003 * (dx * dx + dz * dz);
      if (weight < score) { nearY = level; nearKind = r.kind; score = weight; }
    }
    if (r.kind === 0) { const ys = r.e < 0 ? r.y : terSurf(r.e, x, z, terEdgeY(r.e, tc)); if ((TER.metro ? r.e >= 0 : r.len) && (t < -0.3 || t > r.len + 0.3)) { if (ys > grE) grE = ys; } else if (ys > gr) gr = ys; continue; }
    if (!up) continue;
    const ys = TER.metro ? terSurf(r.e,x,z,terEdgeY(r.e,tc)) : terEdgeY(r.e,tc), past = t < -0.3 || t > r.len + 0.3;
    if (r.kind === 1) { if (y >= ys - 2.2) { if (past) { if (ys > dkE) dkE = ys; } else if (TER.metro ? Math.abs(ys-y)<Math.abs(dk-y) : ys>dk) dk = ys; } }
    else if (y < ys + 4 && y > ys - 2.5) { if (past) { if (ys > tnE) tnE = ys; } else if (ys > tn) tn = ys; }
  }
  if (nearY !== undefined) { TER.hit = nearKind; return nearY; }
  if (!TER.metro && gr <= -1e9) gr = grE;
  if (dk > -1e9) { TER.hit = 1; return dk; }
  if (tn > -1e9) { TER.hit = 2; return tn; }
  if (TER.metro && gr <= -1e9 && dkE <= -1e9 && tnE <= -1e9) gr = grE;
  if (gr > -1e9 && gr > g - 1) { TER.hit = 0; return gr; }
  if (dkE > -1e9) { TER.hit = 1; return dkE; }
  if (tnE > -1e9) { TER.hit = 2; return tnE; }
  return g;
}

// heightAt on Perth: the hills past the east edge, a deck or a tunnel if you're on one, the river bed, the sites
function terGround(x, z, y) {
  if(W.id==="metro" && metroJetty(x,z))return 1.1;
  if (W.hills && x > HILL.X0) return hillsAt(x, z);
  let h = terAt(x, z, y); if (TER.hit >= 1) return h;
  if (W.waters && waterAt(x, z, y)) return WATER_BED;
  const bg = W.blockGrid, a = bg.m.get(bg.k(Math.floor(x / bg.c), Math.floor(z / bg.c)));
  if (a) for (const b of a) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) { if (b.h > h) h = b.h; break; }
  for (const r of W.ramps) {
    if (x < r.bx0 || x > r.bx1 || z < r.bz0 || z > r.bz1) continue;
    const along = (x - r.sx) * r.dx + (z - r.sz) * r.dz, across = (x - r.x) * (-r.dz) + (z - r.z) * r.dx;
    if (along >= 0 && along <= r.len && Math.abs(across) <= r.w / 2) h = Math.max(h, r.base + r.h * along / r.len);
  }
  return h;
}

// ---------- the ground's colours: what the map says is on it, every 8 m ----------
// 0 plain ground, 1 grass (parks, bush, golf, sports, wetland), 2 dirt (tracks, yards), 3 sand, 4 paving (car parks);
// where two overlap the later in that list wins, as the old flat pieces were layered
const TER_KIND = { 1: 1, 2: 1, 3: 3, 4: 1, 5: 1, 6: 4, 8: 1, 9: 2, 10: 2 };
function terKindTex(W) {
  const [X0, X1, Z0, Z1] = W.osmMeta.bounds, r = TER_KR, w = Math.ceil((X1 - X0) / r) + 2, h = Math.ceil((Z1 - Z0) / r) + 2, a = new Uint8Array(w * h), ox = X0 - r, oz = Z0 - r;
  const xs = [];
  for (const g of W.osm.G) {
    const c = TER_KIND[g.k]; if (!c) continue;
    const P = g.pts, n = P.length / 2, j0 = Math.max(0, Math.floor((g.z0 - oz) / r)), j1 = Math.min(h - 1, Math.ceil((g.z1 - oz) / r));
    for (let j = j0; j <= j1; j++) {
      const z = oz + (j + 0.5) * r; xs.length = 0;
      for (let p = 0, q = n - 1; p < n; q = p++) { const za = P[p * 2 + 1], zb = P[q * 2 + 1]; if ((za > z) !== (zb > z)) xs.push(P[p * 2] + (z - za) / (zb - za) * (P[q * 2] - P[p * 2])); }
      xs.sort((u, v) => u - v);
      for (let m = 0; m + 1 < xs.length; m += 2) {
        const i0 = Math.max(0, Math.ceil((xs[m] - ox) / r - 0.5)), i1 = Math.min(w - 1, Math.floor((xs[m + 1] - ox) / r - 0.5)), o = j * w;
        for (let i = i0; i <= i1; i++) if (a[o + i] < c) a[o + i] = c;
      }
    }
  }
  // the sand runs down to the sea: where the map's beach and its coastline don't quite meet, the low strip between is sand, not lawn
  const shore = [];
  for (const g of W.osm.G) {
    if (g.k !== 3) continue;
    const i0 = Math.max(2, Math.floor((g.x0 - ox) / r) - 2), i1 = Math.min(w - 3, Math.ceil((g.x1 - ox) / r) + 2), j0 = Math.max(2, Math.floor((g.z0 - oz) / r) - 2), j1 = Math.min(h - 3, Math.ceil((g.z1 - oz) / r) + 2);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = j * w + i; if (a[o] >= 3) continue;
      const x = ox + (i + 0.5) * r, z = oz + (j + 0.5) * r, y = terH(x, z); if (y > 2.5 || y < -1) continue;
      let sand = false, wet = false;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { if (a[o + dj * w + di] === 3) sand = true; if (!wet && terH(x + di * r, z + dj * r) < -0.8) wet = true; }
      if (sand && wet) shore.push(o);
    }
  }
  for (const o of shore) a[o] = 3;
  const t = new THREE.DataTexture(a, w, h, THREE.LuminanceFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return { t, ox, oz, w, h };
}
const TER_FRAG = `{
  vec2 kp = (vTerW.xz - uKindO) / ${TER_KR.toFixed(1)} - 0.5, ki = floor(kp), kf = kp - ki;
  vec4 kc = floor(vec4(texture2D(uKind, (ki + vec2(0.5, 0.5)) * uKindS).r, texture2D(uKind, (ki + vec2(1.5, 0.5)) * uKindS).r,
                       texture2D(uKind, (ki + vec2(0.5, 1.5)) * uKindS).r, texture2D(uKind, (ki + vec2(1.5, 1.5)) * uKindS).r) * 255.0 + 0.5);
  vec4 kw = vec4((1.0 - kf.x) * (1.0 - kf.y), kf.x * (1.0 - kf.y), (1.0 - kf.x) * kf.y, kf.x * kf.y);
  vec4 wc = vec4(dot(kw, vec4(equal(kc, vec4(1.0)))), dot(kw, vec4(equal(kc, vec4(2.0)))), dot(kw, vec4(equal(kc, vec4(3.0)))), dot(kw, vec4(equal(kc, vec4(4.0)))));
  wc = smoothstep(0.22, 0.78, wc);
  float wb = max(0.0, 1.0 - wc.x - wc.y - wc.z - wc.w), ws = wb + wc.x + wc.y + wc.z + wc.w; wc /= ws; wb /= ws;
  vec2 q = vTerW.xz;
  vec3 col = wb * mapTexelToLinear(texture2D(map, q / 8.0)).rgb * uBaseC;
  if (wc.x > 0.002) col += wc.x * mapTexelToLinear(texture2D(map, q / 6.0)).rgb;
  if (wc.y > 0.002) col += wc.y * mapTexelToLinear(texture2D(uDirt, q / 6.0)).rgb;
  if (wc.z > 0.002) col += wc.z * mapTexelToLinear(texture2D(uSand, q / 6.0)).rgb * uSandC;
  if (wc.w > 0.002) col += wc.w * mapTexelToLinear(texture2D(uLot, q / 8.0)).rgb;
  float sl = smoothstep(0.95, 0.72, vTerN) * (1.0 - wc.w);
  if (sl > 0.0) col = mix(col, mapTexelToLinear(texture2D(uDirt, q / 7.0)).rgb * uEarthC, sl * 0.8);
  diffuseColor.rgb *= col;
}
`;
function terMat(W) {
  if (TER.mat) { TER.mat.dispose(); if (TER.kind) TER.kind.t.dispose(); }
  const K = TER.kind = terKindTex(W);
  if(TER.boreTex)TER.boreTex.dispose();
  const bore=TER.boreTex=W.id==="metro"?metroBores():null;
  const m = new THREE.MeshStandardMaterial({ map: TEX.grass, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  const U = { uKind: { value: K.t }, uKindO: { value: new THREE.Vector2(K.ox, K.oz) }, uKindS: { value: new THREE.Vector2(1 / K.w, 1 / K.h) },
    uSand: { value: TEX.sand }, uLot: { value: TEX.lot }, uDirt: { value: TEX.dirt },
    uBaseC: { value: C('#c8c48e') }, uSandC: { value: C('#c7ad86') }, uEarthC: { value: C('#d8b49a') } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTerW; varying float vTerN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTerW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTerN = normal.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTerW; varying float vTerN; uniform sampler2D uKind, uSand, uLot, uDirt; uniform vec2 uKindO, uKindS; uniform vec3 uBaseC, uSandC, uEarthC;')
      .replace('#include <map_fragment>', TER_FRAG);
    if(bore){
      sh.uniforms.uBore={value:bore};
      sh.fragmentShader='uniform sampler2D uBore;\n'+sh.fragmentShader.replace(TER_FRAG,metroCutShader+TER_FRAG);
    }
    potPatch(sh, m);
  };
  m.customProgramCacheKey = () => 'terrain' + (bore?'metro':'') + potKey();
  return TER.mat = m;
}

// ---------- the ground drawn: 640 m squares, every 10 m close by, 20 m or 40 m further off ----------
function terChunk(ci, cj, st) {
  const T = TER, CH = T.CH, n = CH / st, C1 = n + 1, i0 = ci * CH, j0 = cj * CH, w = T.w, H = T.H, S = T.s;
  if (i0 >= T.nx || j0 >= T.nz || T.x0 + i0 * S >= T.cutX) return null;
  const gi = i => Math.min(i0 + i * st, T.nx), gj = j => Math.min(j0 + j * st, T.nz), hv = (i, j) => H[clamp(j, 0, T.nz) * w + clamp(i, 0, T.nx)] * 0.1;
  const nv = C1 * C1 + 4 * C1, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  const put = (v, x, y, z, a, b) => { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; const dx = (hv(a + 1, b) - hv(a - 1, b)) / (2 * S), dz = (hv(a, b + 1) - hv(a, b - 1)) / (2 * S), L = Math.hypot(dx, 1, dz); nor[v * 3] = -dx / L; nor[v * 3 + 1] = 1 / L; nor[v * 3 + 2] = -dz / L; };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = gi(i), b = gj(j); put(j * C1 + i, T.x0 + a * S, hv(a, b), T.z0 + b * S, a, b); }
  // skirts down the four sides, so a coarser square next door leaves no crack
  const drop = 2 + 2 * st, edges = [[k => k, () => 0], [k => k, () => n], [() => 0, k => k], [() => n, k => k]], idx = [];
  edges.forEach(([fi, fj], s) => { for (let k = 0; k <= n; k++) { const i = fi(k), j = fj(k), a = gi(i), b = gj(j), v = C1 * C1 + s * C1 + k; put(v, T.x0 + a * S, hv(a, b) - drop, T.z0 + b * S, a, b); } });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (T.x0 + gi(i) * S >= T.cutX) continue;
    if (st === 1 && T.holes && T.holes.has((j0 + j) * w + i0 + i)) continue;
    const p = j * C1 + i, q = p + 1, r = p + C1, s = r + 1; idx.push(p, s, q, p, r, s);
  }
  edges.forEach(([fi, fj], s) => { for (let k = 0; k < n; k++) { const a = fj(k) * C1 + fi(k), b = fj(k + 1) * C1 + fi(k + 1), c = C1 * C1 + s * C1 + k, d = c + 1; idx.push(a, c, b, b, c, d, a, b, c, b, d, c); } });
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, TER.mat); m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
}
function terDrop(k) { const c = TER.chunks.get(k); if (!c) return; if (c.m) { W.group.remove(c.m); c.m.geometry.dispose(); } TER.chunks.delete(k); }
// the squares round the camera, each at the detail its distance wants; at most `budget` (re)built a frame
function terStream(px, pz, budget) {
  if (!TER.on || !TER.mat) return;
  const T = TER, CS = T.CH * T.s, R = Math.min(2100, camera.far + 500), keep = R + 300, NCX = Math.ceil(T.nx / T.CH), NCZ = Math.ceil(T.nz / T.CH);
  const lod = d => d < 750 ? 1 : d < 1400 ? 2 : 4;
  for (const [k, c] of T.chunks) { const d = Math.hypot(c.cx - px, c.cz - pz); if (d > keep) terDrop(k); }
  const i0 = Math.max(0, Math.floor((px - R - T.x0) / CS)), i1 = Math.min(NCX - 1, Math.floor((px + R - T.x0) / CS)), j0 = Math.max(0, Math.floor((pz - R - T.z0) / CS)), j1 = Math.min(NCZ - 1, Math.floor((pz + R - T.z0) / CS));
  const want = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const cx = T.x0 + (i + 0.5) * CS, cz = T.z0 + (j + 0.5) * CS, dx = Math.max(0, Math.abs(px - cx) - CS / 2), dz = Math.max(0, Math.abs(pz - cz) - CS / 2), d = Math.hypot(dx, dz);
    if (d > R) continue;
    const k = j * 1000 + i, c = T.chunks.get(k), st = lod(d);
    if (c && (c.st === st || (c.st < st && d < (st === 2 ? 830 : 1500)))) continue;   // a little slack before going coarser again
    want.push([d, i, j, k, cx, cz, st]);
  }
  want.sort((a, b) => a[0] - b[0]);
  let made = 0;
  for (const [, i, j, k, cx, cz, st] of want) {
    if (made++ >= (budget || 2)) break;
    terDrop(k); const m = terChunk(i, j, st); if (m) W.group.add(m); T.chunks.set(k, { m, cx, cz, st });
  }
}
// a fresh world: Perth's ground, or nothing
function terInit() {
  for (const k of [...TER.chunks.keys()]) TER.chunks.delete(k);
  if (!W || !W.ter) { TER.on = false; return; }
  TER.on = true; terMat(W);
  terStream(camera.position.x, camera.position.z, 99);
}

// ---------- bridges and tunnels, drawn ----------
function terDeckMats() {
  return {
    deck: new THREE.MeshStandardMaterial({ map: TEX.side, color: C('#c4bfb4'), roughness: 0.88 }),
    tube: new THREE.MeshStandardMaterial({ map: TEX.side, color: C('#a8a39a'), roughness: 0.9 }),
    lamp: new THREE.MeshBasicMaterial({ color: C('#fff0c4') })
  };
}
function terStructMeshes(W, A) {
  const T = TER, hw = W.hw, t3 = A.t3;
  // a quad facing the way `f` points (corners [x, y, z, u, v], in order round it)
  const Q = (B, a, b, c, d, f) => {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (nx * f[0] + ny * f[1] + nz * f[2] < 0) { t3(B, a, d, c, true); t3(B, a, c, b, true); } else { t3(B, a, b, c, true); t3(B, a, c, d, true); }
  };
  const UP = [0, 1, 0], DN = [0, -1, 0], W2 = hw + TER_DW, roofTop = TER_ROOF + TER_SLAB;
  // ---- bridge decks: the slab, its edges, the parapets ----
  for (const d of T.decks) {
    if(d.route==="Freeway")continue;
    const P = (p, o, y, v) => [p.x + d.ox * o, y, p.z + d.oz * o, p.s / 4, v];
    for (let k = 0; k + 1 < d.pts.length; k++) {
      const p = d.pts[k], q = d.pts[k + 1], B = A.get('deck', p.x, p.z), yb = y => y - TER_DK;
      Q(B, P(p, -W2, yb(p.y), -W2 / 4), P(p, W2, yb(p.y), W2 / 4), P(q, W2, yb(q.y), W2 / 4), P(q, -W2, yb(q.y), -W2 / 4), DN);
      for (const sd of [0, 1]) {
        const sg = sd ? -1 : 1, on = p.side[sd] && q.side[sd], out = [d.ox * sg, 0, d.oz * sg], inn = [-d.ox * sg, 0, -d.oz * sg];
        const top = on ? TER_PAR : 0.02;
        Q(B, P(p, W2 * sg, yb(p.y), 0), P(q, W2 * sg, yb(q.y), 0), P(q, W2 * sg, q.y + top, (TER_DK + top) / 4), P(p, W2 * sg, p.y + top, (TER_DK + top) / 4), out);
        if (on) {
          const ip = W2 - 0.3;
          Q(B, P(p, hw * sg, p.y + 0.15, 0.3), P(q, hw * sg, q.y + 0.15, 0.3), P(q, ip * sg, q.y + 0.15, 0.5), P(p, ip * sg, p.y + 0.15, 0.5), UP);
          Q(B, P(p, hw * sg, p.y - 0.05, 0.25), P(q, hw * sg, q.y - 0.05, 0.25), P(q, hw * sg, q.y + 0.15, 0.3), P(p, hw * sg, p.y + 0.15, 0.3), inn);
          Q(B, P(p, ip * sg, p.y + 0.15, 0), P(q, ip * sg, q.y + 0.15, 0), P(q, ip * sg, q.y + TER_PAR, 0.2), P(p, ip * sg, p.y + TER_PAR, 0.2), inn);
          Q(B, P(p, ip * sg, p.y + TER_PAR, 0.2), P(q, ip * sg, q.y + TER_PAR, 0.2), P(q, W2 * sg, q.y + TER_PAR, 0.28), P(p, W2 * sg, p.y + TER_PAR, 0.28), UP);
        } else Q(B, P(p, hw * sg, p.y + 0.004, 0.3), P(q, hw * sg, q.y + 0.004, 0.3), P(q, W2 * sg, q.y + 0.004, 0.5), P(p, W2 * sg, p.y + 0.004, 0.5), UP);
      }
    }
  }
  // ---- piers ----
  for (const p of T.piers) {
    const B = A.get('deck', p.x, p.z), t = 0.7, c = [[-p.hl, -t], [p.hl, -t], [p.hl, t], [-p.hl, t]].map(([a, b]) => [p.x + p.ox * a + p.ux * b, p.z + p.oz * a + p.uz * b]);
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], mx = (a[0] + b[0]) / 2 - p.x, mz = (a[1] + b[1]) / 2 - p.z, L = Math.hypot(b[0] - a[0], b[1] - a[1]) / 4, H = (p.y1 - p.y0) / 4;
      Q(B, [a[0], p.y0, a[1], 0, 0], [b[0], p.y0, b[1], L, 0], [b[0], p.y1, b[1], L, H], [a[0], p.y1, a[1], 0, H], [mx, 0, mz]);
    }
  }
  // ---- tunnels: walls, ceiling and lights inside, a plain box outside where the ground doesn't hide it ----
  const tw = hw + TER_TW;
  for (const t of T.tubes) {
    const e = T.E[t.e], A0 = T.N[e.a], B0 = T.N[e.b], ux = (B0.x - A0.x) / e.len, uz = (B0.z - A0.z) / e.len, ox = -uz, oz = ux, n = Math.max(1, Math.ceil((t.s1 - t.s0) / 6));
    const pt = s => ({ s, x: A0.x + ux * s, z: A0.z + uz * s, y: terEdgeY(t.e, s) }), P = (p, o, y, v) => [p.x + ox * o, y, p.z + oz * o, p.s / 4, v];
    const twin = (p, o) => terInTube(p.x + ox * o, p.z + oz * o, p.y, t.e, hw);
    let p = pt(t.s0);
    for (let k = 1; k <= n; k++) {
      const q = pt(t.s0 + (t.s1 - t.s0) * k / n), B = A.get('tube', p.x, p.z);
      Q(B, P(p, -tw, p.y + TER_ROOF, -tw / 4), P(p, tw, p.y + TER_ROOF, tw / 4), P(q, tw, q.y + TER_ROOF, tw / 4), P(q, -tw, q.y + TER_ROOF, -tw / 4), DN);
      Q(B, P(p, -tw - 0.4, p.y + roofTop, 0), P(p, tw + 0.4, p.y + roofTop, 2), P(q, tw + 0.4, q.y + roofTop, 2), P(q, -tw - 0.4, q.y + roofTop, 0), UP);
      for (const sg of [1, -1]) {
        const out = [ox * sg, 0, oz * sg], inn = [-ox * sg, 0, -oz * sg];
        if (!twin(p, tw * sg) && !twin(q, tw * sg)) {
          Q(B, P(p, tw * sg, p.y - 0.3, 0), P(q, tw * sg, q.y - 0.3, 0), P(q, tw * sg, q.y + TER_ROOF, 1.6), P(p, tw * sg, p.y + TER_ROOF, 1.6), inn);
          Q(B, P(p, (tw + 0.4) * sg, p.y - 0.3, 0), P(q, (tw + 0.4) * sg, q.y - 0.3, 0), P(q, (tw + 0.4) * sg, q.y + roofTop, 1.7), P(p, (tw + 0.4) * sg, p.y + roofTop, 1.7), out);
        }
        if (!twin(p, (hw + tw) / 2 * sg) && !twin(q, (hw + tw) / 2 * sg)) {
          Q(B, P(p, hw * sg, p.y + 0.25, 0), P(q, hw * sg, q.y + 0.25, 0), P(q, tw * sg, q.y + 0.25, 0.3), P(p, tw * sg, p.y + 0.25, 0.3), UP);
          Q(B, P(p, hw * sg, p.y - 0.05, 0), P(q, hw * sg, q.y - 0.05, 0), P(q, hw * sg, q.y + 0.25, 0.07), P(p, hw * sg, p.y + 0.25, 0.07), inn);
        }
      }
      p = q;
    }
    for (let s = t.s0 + 5; s < t.s1 - 2; s += 10) {
      const a = pt(s - 1.5), b = pt(s + 1.5), L = A.get('lamp', a.x, a.z), y = (a.y + b.y) / 2 + TER_ROOF - 0.04;
      Q(L, P(a, -0.3, y, 0), P(a, 0.3, y, 0), P(b, 0.3, y, 0), P(b, -0.3, y, 0), DN);
    }
  }
  // ---- the headwall over each mouth, up to the ground behind it ----
  for (const m of T.mouths) {
    const B = A.get('tube', m.x, m.z), K = m.top.length - 1, open = m.metro ? 9.4 : hw + TER_TW, out = [-m.ux, 0, -m.uz];
    const topAt = o => { const f = clamp((o + m.half) / (2 * m.half) * K, 0, K), i = Math.min(K - 1, f | 0); return m.top[i] + (m.top[i + 1] - m.top[i]) * (f - i); };
    const gaps = terMouthGaps(m, hw), os = []; for (let k = 0; k <= K; k++) os.push(-m.half + 2 * m.half * k / K); os.push(-open, open);
    for (const g of gaps) os.push(g[0], g[1]);
    os.sort((a, b) => a - b);
    const P = (o, y, back) => [m.x - m.uz * o + m.ux * back, y, m.z + m.ux * o + m.uz * back, o / 4, y / 4];
    for (let k = 0; k + 1 < os.length; k++) {
      const a = os[k], b = os[k + 1]; if (b - a < 0.01) continue;
      const mid = (a + b) / 2; let y0 = Math.abs(mid) < open ? m.y + TER_ROOF : m.y - 0.5;
      for (const g of gaps) if (mid > g[0] && mid < g[1]) y0 = Math.max(y0, g[2]);
      if (y0 > Math.max(topAt(a), topAt(b)) - 0.05) continue;   // a road goes through here
      Q(B, P(a, y0, 0), P(b, y0, 0), P(b, topAt(b), 0), P(a, topAt(a), 0), out);
      Q(B, P(a, topAt(a), 0), P(b, topAt(b), 0), P(b, topAt(b), 1.2), P(a, topAt(a), 1.2), UP);
    }
    // the opening's sides, so you can't see past the edge of the bore into the earth
    for (const sg of [1, -1]) Q(B, P(open * sg, m.y - 0.3, 0), P(open * sg, m.y - 0.3, 1.2), P(open * sg, m.y + TER_ROOF, 1.2), P(open * sg, m.y + TER_ROOF, 0), [m.uz * sg, 0, -m.ux * sg]);
  }
}
// the height of road e at (x, z), when it has its own (otherwise undefined: just use the ground)
function laneY(e, x, z) { const id = typeof e === 'number' ? e : e ? e.id : -1; return W && W.ter && id >= 0 && id < TER.D.ne ? terSurf(id, x, z, terEdgeAt(id, x, z)) : undefined; }

// ---------- level ground for the game's own sites (shops, servos, the stadium, the airport) ----------
// The ground inside the rectangle (and one grid square round it, so no slope pokes up through the paving) goes to
// just under y; past that it eases back to the real lie of the land over `bank` metres, except right by a road,
// which keeps its own. Returns the lowest the ground was under it (for the side of the pad).
// levels a rect at height y (and blends out over `bank` metres); the ground by the roads then meets them again, unless
// opt.keepRoads (the airfield: the roads there keep their own ground and the field goes round them). opt.avoid: a rect
// another pad has levelled, left as it is
function terPad(x0, z0, x1, z1, y, bank, opt) {
  if (!TER.on) return y;
  const keepRoads = opt && opt.keepRoads, av = opt && opt.avoid, inAv = (x, z) => av && x > av.x0 - 12 && x < av.x1 + 12 && z > av.z0 - 12 && z < av.z1 + 12;
  const T = TER, S = T.s, H = T.H, m = S + 0.5, R = m + bank, want = Math.round((y - 0.1) * 10);
  const i0 = Math.max(0, Math.floor((x0 - R - T.x0) / S)), i1 = Math.min(T.nx, Math.ceil((x1 + R - T.x0) / S));
  const j0 = Math.max(0, Math.floor((z0 - R - T.z0) / S)), j1 = Math.min(T.nz, Math.ceil((z1 + R - T.z0) / S));
  let lo = 1e9;
  for (let x = x0; x <= x1 + 0.01; x += Math.max(2, (x1 - x0) / 12)) for (let z = z0; z <= z1 + 0.01; z += Math.max(2, (z1 - z0) / 12)) lo = Math.min(lo, terH(x, z));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = T.x0 + i * S, z = T.z0 + j * S, dx = Math.max(0, x0 - x, x - x1), dz = Math.max(0, z0 - z, z - z1), d = Math.hypot(dx, dz), o = j * T.w + i;
    if (inAv(x, z)) continue;
    if (d <= m) { H[o] = want; continue; }
    if (d >= R) continue;
    if (keepRoads) { terAt(x, z); if (T.hit === 0) continue; }   // a road's own ground stays put
    const f = (d - m) / bank, k = 1 - f * f * (3 - 2 * f);
    H[o] = Math.round(H[o] + (want - H[o]) * k);
  }
  if (!keepRoads) terMeet(x0 - R, z0 - R, x1 + R, z1 + R, inAv);
  return lo;
}
// the ground in a box cut and filled to meet the roads on the ground again: just under the road out to the back of the
// footpath, then a 1:1 bank (as the map builder leaves it), so a road through a pad isn't left on a wall or in a trench
function terMeet(x0, z0, x1, z1, skip) {
  const T = TER, G = T.G, S = T.s, H = T.H, far = 30; if (!G) return;
  const seen = new Set(), rs = [], L = G.list;
  const gi0 = Math.max(0, Math.floor((x0 - far - G.x0) / G.c)), gi1 = Math.min(G.gx - 1, Math.floor((x1 + far - G.x0) / G.c));
  const gj0 = Math.max(0, Math.floor((z0 - far - G.z0) / G.c)), gj1 = Math.min(G.gz - 1, Math.floor((z1 + far - G.z0) / G.c));
  for (let j = gj0; j <= gj1; j++) for (let i = gi0; i <= gi1; i++) { const k = j * G.gx + i; for (let q = G.start[k]; q < G.start[k + 1]; q++) { const r = T.ents[L[q]]; if (r.kind === 0 && !seen.has(L[q])) { seen.add(L[q]); rs.push(r); } } }
  if (!rs.length) return;
  const i0 = Math.max(0, Math.floor((x0 - T.x0) / S)), i1 = Math.min(T.nx, Math.ceil((x1 - T.x0) / S));
  const j0 = Math.max(0, Math.floor((z0 - T.z0) / S)), j1 = Math.min(T.nz, Math.ceil((z1 - T.z0) / S));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = T.x0 + i * S, z = T.z0 + j * S; let bf = far, by = 0;
    if (skip && skip(x, z)) continue;
    for (const r of rs) {
      const px = x - r.ax, pz = z - r.az, t = r.len ? clamp(px * r.ux + pz * r.uz, 0, r.len) : 0, f = Math.max(0, Math.hypot(px - r.ux * t, pz - r.uz * t) - r.lim);
      if (f < bf) { bf = f; by = r.e < 0 ? r.y : terSurf(r.e, x, z, terEdgeY(r.e, t)); }
    }
    if (bf >= far) continue;
    const o = j * T.w + i, lo = Math.round((by - 0.25 - bf) * 10), hi = Math.round((by - 0.25 + bf) * 10);
    if (H[o] < lo) H[o] = lo; else if (H[o] > hi) H[o] = hi;
  }
}
// ---------- the beaches ----------
// Sand by the water rises gently from the waterline: at 2.4x, Cottesloe's sand and the lawns behind it were one 50%
// slope, too steep to lie on or drive along. The sea bed shelves under the water's edge instead of dropping a couple of
// metres in one grid square (the water still lies where the map says it does), and a grid square behind the sand the
// ground climbs back to the real lie of the land as a steeper bank (a dune face); the roads there keep their own ground.
// Returns how many beaches it shaped.
const TER_SAND = 0.07, TER_BANK = 0.75, TER_SHELF = -12;
function terBeaches(W) {
  if (!TER.on || !TER.G || !W.osm || !W.osm.G) return 0;
  const T = TER, S = T.s, H = T.H, WET = -20, M = 60;
  let n = 0; const shelf = [];
  for (const g of W.osm.G) {
    if (g.k !== 3) continue;
    const i0 = Math.max(0, Math.floor((g.x0 - M - T.x0) / S)), i1 = Math.min(T.nx, Math.ceil((g.x1 + M - T.x0) / S));
    const j0 = Math.max(0, Math.floor((g.z0 - M - T.z0) / S)), j1 = Math.min(T.nz, Math.ceil((g.z1 + M - T.z0) / S));
    const w = i1 - i0 + 1, h = j1 - j0 + 1; if (w < 2 || h < 2) continue;
    const dw = new Float32Array(w * h).fill(1e9), dp = new Float32Array(w * h).fill(1e9), inP = new Uint8Array(w * h), P = g.pts, np = P.length / 2;
    let wet = false, any = false;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (H[(j0 + j) * T.w + i0 + i] <= WET) { dw[j * w + i] = 0; wet = true; }
    if (!wet) continue;
    // the sand, a row at a time (the same even-odd rule as beachIn)
    for (let j = 0; j < h; j++) {
      const z = T.z0 + (j0 + j) * S, xs = [];
      for (let a = 0, b = np - 1; a < np; b = a++) { const za = P[a * 2 + 1], zb = P[b * 2 + 1]; if ((za > z) !== (zb > z)) xs.push(P[a * 2] + (P[b * 2] - P[a * 2]) * (z - za) / (zb - za)); }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const ia = Math.max(0, Math.ceil((xs[q] - T.x0) / S) - i0), ib = Math.min(w - 1, Math.floor((xs[q + 1] - T.x0) / S) - i0);
        for (let i = ia; i <= ib; i++) { inP[j * w + i] = 1; dp[j * w + i] = 0; any = true; }
      }
    }
    if (!any) continue;
    terChamfer(dw, w, h, S); terChamfer(dp, w, h, S);
    let near = false; for (let k = 0; k < w * h; k++) if (inP[k] && dw[k] <= 25) { near = true; break; }
    if (!near) continue;   // sand that isn't by the water (a bunker, a sandpit) keeps its ground
    let ci0 = 1e9, ci1 = -1, cj0 = 1e9, cj1 = -1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, o = (j0 + j) * T.w + i0 + i;
      if (H[o] <= WET) { if (dp[k] <= S * 1.5) shelf.push(o); continue; }
      if (dp[k] > M) continue;
      const sand = 0.15 + TER_SAND * Math.max(0, dw[k] - dp[k] - S), y = inP[k] ? sand : sand + TER_SAND * Math.min(dp[k], S) + TER_BANK * Math.max(0, dp[k] - S), v = Math.round(y * 10);
      if (H[o] > v) { H[o] = v; ci0 = Math.min(ci0, i); ci1 = Math.max(ci1, i); cj0 = Math.min(cj0, j); cj1 = Math.max(cj1, j); }
    }
    if (ci1 < 0) continue;
    n++; terMeet(T.x0 + (i0 + ci0) * S - 30, T.z0 + (j0 + cj0) * S - 30, T.x0 + (i0 + ci1) * S + 30, T.z0 + (j0 + cj1) * S + 30);
  }
  for (const o of shelf) if (H[o] < TER_SHELF) H[o] = TER_SHELF;
  return n;
}
// distances over a grid (two passes, straight and diagonal steps): d starts at 0 at the sources and huge elsewhere
function terChamfer(d, w, h, S) {
  const D = S * Math.SQRT2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i; let v = d[k];
    if (i > 0) v = Math.min(v, d[k - 1] + S);
    if (j > 0) { v = Math.min(v, d[k - w] + S); if (i > 0) v = Math.min(v, d[k - w - 1] + D); if (i < w - 1) v = Math.min(v, d[k - w + 1] + D); }
    d[k] = v;
  }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
    const k = j * w + i; let v = d[k];
    if (i < w - 1) v = Math.min(v, d[k + 1] + S);
    if (j < h - 1) { v = Math.min(v, d[k + w] + S); if (i < w - 1) v = Math.min(v, d[k + w + 1] + D); if (i > 0) v = Math.min(v, d[k + w - 1] + D); }
    d[k] = v;
  }
}
// a site made at gen time on the flat (the airport): lift what it added to the world's lists by dy
function terLiftSince(W, snap, dy) {
  if (!dy) return;
  const L = (k, f) => { const a = W[k]; if (a) for (let i = snap[k] || 0; i < a.length; i++) f(a[i]); };
  L('details', d => { d[4] += dy; }); L('marks', m => { m[4] += dy; }); L('bldgs', b => { b.y = (b.y || 0) + dy; }); L('roofs', r => { r.y += dy; });
  L('neons', n => { n.y += dy; }); L('bills', b => { b.y += dy; }); L('flats', f => { f.y = (f.y || 0) + dy; });
  L('boxes', b => { b.h += dy; if (b.y0 != null) b.y0 += dy; });
  // meshes made later, in the world's post step: build them a little higher up
  const P = W.post || [];
  for (let i = snap.post || 0; i < P.length; i++) { const fn = P[i]; P[i] = root => { const g = new THREE.Group(); g.position.y = dy; g.updateMatrixWorld(); root.add(g); fn(g); }; }
}
function terSnap(W) { const s = {}; for (const k of ['details', 'marks', 'bldgs', 'roofs', 'neons', 'bills', 'flats', 'boxes', 'post']) s[k] = W[k] ? W[k].length : 0; return s; }
