// =====================================================================
//  HAIR AS STRANDS (50h-human.js builds the body and calls humStrands): clumps of hair grown from the scalp,
//  each a tapered tube combed the way its cut goes and falling under its own weight, lying over the head,
//  the neck, the shoulders and the clothes rather than through them. Layered: the clumps underneath sit
//  closer in and are darker; the top layer lies over them and catches the light. Ponytails, buns and pigtails
//  are gathered to a tie and hang (or coil) from it. The texture paints strands in a corner of their own.
// =====================================================================
// how each cut grows: n clumps (a third as many far away), len (metres, a range), w half-width, flat (thickness / width),
// stiff (how much a clump keeps its way), grav (how much it falls), comb (which way it's combed), lift (off the scalp at the root),
// m (how far it stands off what's under it; more for each layer up), rings along a clump, and extras: cut (where it's cut off),
// face (kept out from in front of the face), fringe (may come down to the brows), curl [radius, turns], wave [size, count],
// ties (gathered to a point) with a tail (or a bun)
const HUM_STRANDS = {
  crew: { n: 300, len: [0.013, 0.021], w: 0.0068, flat: 0.35, stiff: 0.9, grav: 0.15, comb: 'back', lift: 0.02, m: 0.0012, rings: 3, tip: 0.55 },
  quiff: { n: 280, len: [0.014, 0.022], w: 0.0068, flat: 0.35, stiff: 0.9, grav: 0.15, comb: 'back', lift: 0.06, m: 0.0012, rings: 3, tip: 0.55, top: 'quiff' },
  spiky: { n: 260, len: [0.014, 0.022], w: 0.0068, flat: 0.4, stiff: 0.9, grav: 0.15, comb: 'back', lift: 0.08, m: 0.0012, rings: 3, tip: 0.55, top: 'spikes' },
  mohawk: { n: 80, len: [0.045, 0.075], w: 0.0075, flat: 0.5, stiff: 1, grav: 0, comb: 'mohawk', lift: 0, m: 0.002, rings: 6, strip: 0.024 },
  curly: { n: 210, len: [0.05, 0.075], w: 0.0078, flat: 0.7, stiff: 0.7, grav: 0.35, comb: 'part', lift: 0.5, m: 0.006, rings: 9, curl: [0.009, 2.2] },
  afro: { n: 300, len: [0.02, 0.032], w: 0.0095, flat: 0.8, stiff: 1, grav: 0, comb: 'out', lift: 0, m: 0.002, rings: 5, curl: [0.005, 1.4] },
  bob: { n: 220, len: [0.32, 0.32], w: 0.0095, flat: 0.32, ribbon: 0.5, stiff: 0.55, grav: 0.9, comb: 'part', lift: 0.12, m: 0.0045, rings: 12, cut: 'chin', face: 1, tuck: 1 },
  long: { n: 220, len: [0.55, 0.55], w: 0.0105, flat: 0.28, ribbon: 0.7, stiff: 0.55, grav: 1, comb: 'part', lift: 0.12, m: 0.0045, rings: 14, cut: 'back', face: 1 },
  wavy: { n: 220, len: [0.5, 0.5], w: 0.0105, flat: 0.32, ribbon: 0.7, stiff: 0.55, grav: 1, comb: 'part', lift: 0.2, m: 0.0055, rings: 14, cut: 'shoulder', face: 1, wave: [0.011, 3.2] },
  ponytail: { n: 200, len: [0.3, 0.3], w: 0.0072, flat: 0.4, stiff: 0.5, grav: 0, comb: 'tie', lift: 0, m: 0.0028, rings: 9, ties: 'back', tail: { n: 80, len: [0.2, 0.27], w: 0.012, r: 0.021 } },
  bun: { n: 200, len: [0.3, 0.3], w: 0.0072, flat: 0.4, stiff: 0.5, grav: 0, comb: 'tie', lift: 0, m: 0.0028, rings: 9, ties: 'crown', bun: 0.032 },
  pigtails: { n: 200, len: [0.3, 0.3], w: 0.0072, flat: 0.4, stiff: 0.5, grav: 0, comb: 'tie', lift: 0, m: 0.0028, rings: 9, ties: 'sides', tail: { n: 50, len: [0.16, 0.21], w: 0.0115, r: 0.014 } },
  sidepart: { n: 230, len: [0.045, 0.065], w: 0.0072, flat: 0.35, stiff: 0.7, grav: 0.5, comb: 'side', lift: 0.14, m: 0.004, rings: 7, face: 1, fringe: 1 },
  slick: { n: 230, len: [0.07, 0.095], w: 0.0068, flat: 0.3, stiff: 0.6, grav: 0.35, comb: 'slick', lift: 0.03, m: 0.0022, rings: 8, tip: 0.4 },
  messy: { n: 220, len: [0.045, 0.075], w: 0.007, flat: 0.5, stiff: 0.7, grav: 0.3, comb: 'messy', lift: 0.6, m: 0.005, rings: 6, curl: [0.004, 0.8] },
  dreads: { n: 64, len: [0.26, 0.34], w: 0.0075, flat: 1, stiff: 0.55, grav: 1, comb: 'part', lift: 0.35, m: 0.006, rings: 12, face: 1, round: 1 }
};
// a small seeded random number generator: every body with the same look gets the same hair
function humRng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// H: { A: the vertex arrays (added to), cap: the scalp cap's triangles, hc: the middle of the head, capTop, capW, capD, J (joints),
//      S: the outer surface (clothes and all, per place), ex: the clothes' own pieces (collars, hoods), L: the look, scale (an afro's cap) }
// returns the hair's triangles for each level of detail
function humStrands(H) {
  const st = HUM_STRANDS[H.L.hair], out = [[], []]; if (!st || !H.cap.length) return out;
  const D = HUM.d, A = H.A, pos = A.pos, nrm = A.nrm, hc = H.hc, TAU = Math.PI * 2, rnd = humRng(0x9e37 + Object.keys(HUM_STRANDS).indexOf(H.L.hair) * 7919);
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], tan = (u, n) => sub(u, mul(n, dot(u, n)));
  const J = H.J, eye = J('l-eye'), lips = J('lips'), neck = J('neck'), up = [0, 1, 0], down = [0, -1, 0], back = [0, 0, -1];
  const rx = H.capW / 2, rz = H.capD / 2, ry = H.capTop - hc[1], hat = H.L.hat && H.L.hat !== 'none', hatY = H.capTop - 0.075, m0 = H.off || 0;   // m0: the scalp cap's own thickness

  // ---- what hair can't go through: the head (its own shape, round its middle), the face, the neck, shoulders and back ----
  const NA = 32, NE = 16, HR = new Float32Array(NA * NE);
  const hdir = v => { const d = len(v), az = Math.atan2(v[0], -v[2]), el = Math.asin(Math.max(-1, Math.min(1, v[1] / (d || 1)))); return [((az / TAU + 1) % 1) * NA, (el / Math.PI + 0.5) * (NE - 1), d]; };
  for (let i = 0; i < D.nBody; i++) if (A.zn[i] === 2) { const v = sub([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], hc), [fa, fe, d] = hdir(v), k = Math.round(fe) * NA + Math.round(fa) % NA; if (d > HR[k]) HR[k] = d; }
  { const T = HR.slice(); for (let e = 0; e < NE; e++) for (let a = 0; a < NA; a++) { let m = 0; for (let de = -1; de <= 1; de++) for (let da = -1; da <= 1; da++) { const ee = e + de; if (ee < 0 || ee >= NE) continue; m = Math.max(m, T[ee * NA + (a + da + NA) % NA]); } HR[e * NA + a] = m; } }
  const sc = H.scale || 1;
  const headR = v => { const [fa, fe] = hdir(v), a0 = Math.floor(fa) % NA, a1 = (a0 + 1) % NA, ta = fa - Math.floor(fa), e0 = Math.max(0, Math.min(NE - 2, Math.floor(fe))), te = Math.max(0, Math.min(1, fe - e0));
    const r = (HR[e0 * NA + a0] * (1 - ta) + HR[e0 * NA + a1] * ta) * (1 - te) + (HR[(e0 + 1) * NA + a0] * (1 - ta) + HR[(e0 + 1) * NA + a1] * ta) * te; return r * sc; };
  // the body below the chin as slices round its middle, with how high it reaches at each place (the tops of the shoulders)
  const S = H.S, yHi = lips[1] - 0.03, yLo = neck[1] - 0.5, NB = Math.ceil((yHi - yLo) / 0.01) + 1, NT = 32, TR = new Float32Array(NB * NT), zl = new Float32Array(NB).fill(1e9), zh = new Float32Array(NB).fill(-1e9);
  const GX = 56, GZ = 44, HM = new Float32Array(GX * GZ).fill(-1e9), gx = x => Math.round((x + 0.42) / 0.015), gz = z => Math.round((z + 0.33) / 0.015);
  const pts = [];
  for (let r = 0; r < D.nU; r++) { const z = D.zP[r]; if (z === 0 || z === 1 || z === 3) { const y = S[r * 3 + 1]; if (y > yLo && y < yHi + 0.02) pts.push([S[r * 3], y, S[r * 3 + 2], z !== 3]); } }
  for (const i of H.ex) if (pos[i * 3 + 1] > yLo && pos[i * 3 + 1] < yHi + 0.02) pts.push([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], false]);
  for (const p of pts) { if (!p[3]) continue; const b = Math.round((p[1] - yLo) / 0.01); if (b >= 0 && b < NB) { zl[b] = Math.min(zl[b], p[2]); zh[b] = Math.max(zh[b], p[2]); } }
  let lastC = hc[2]; const zc = new Float32Array(NB); for (let b = NB - 1; b >= 0; b--) { if (zh[b] > zl[b]) lastC = (zl[b] + zh[b]) / 2; zc[b] = lastC; }
  for (const p of pts) {
    const b = Math.round((p[1] - yLo) / 0.01); if (b < 0 || b >= NB) continue;
    const x = p[0], z = p[2] - zc[b], a = Math.round(((Math.atan2(x, -z) / TAU + 1) % 1) * NT) % NT, d = Math.hypot(x, z); if (d > TR[b * NT + a]) TR[b * NT + a] = d;
    const i = gx(p[0]), k = gz(p[2]); if (i >= 0 && i < GX && k >= 0 && k < GZ && p[1] > HM[k * GX + i]) HM[k * GX + i] = p[1];
  }
  { const T = TR.slice(); for (let b = 0; b < NB; b++) for (let a = 0; a < NT; a++) { let m = 0; for (let db = -1; db <= 1; db++) for (let da = -1; da <= 1; da++) { const bb = b + db; if (bb < 0 || bb >= NB) continue; m = Math.max(m, T[bb * NT + (a + da + NT) % NT]); } TR[b * NT + a] = m; } }
  { const T = HM.slice(); for (let k = 0; k < GZ; k++) for (let i = 0; i < GX; i++) { let m = -1e9; for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) { const kk = k + dk, ii = i + di; if (kk >= 0 && kk < GZ && ii >= 0 && ii < GX) m = Math.max(m, T[kk * GX + ii]); } HM[k * GX + i] = m; } }
  const topAt = p => { const i = gx(p[0]), k = gz(p[2]); return i >= 0 && i < GX && k >= 0 && k < GZ ? HM[k * GX + i] : -1e9; };   // how high the shoulders are under p
  const faceZ = hc[2] + 0.025, faceW = 0.052, browY = eye[1] + (st.fringe ? 0.012 : 0.05), chinY = lips[1] - 0.05;
  const col = (p, m, face) => {
    const v = sub(p, hc), d = len(v);
    if (d > 1e-5) { const r = headR(v); if (r > 0 && d < r + m) p = add(hc, mul(v, (r + m) / d)); }
    if (face && p[2] > faceZ && p[1] < browY && p[1] > chinY && Math.abs(p[0]) < faceW) p = [(p[0] < 0 ? -1 : 1) * faceW, p[1], p[2]];
    if (p[1] < yHi && p[1] > yLo) {
      const b = Math.max(0, Math.min(NB - 1, Math.round((p[1] - yLo) / 0.01))), x = p[0], z = p[2] - zc[b], r = Math.hypot(x, z);
      const fa = ((Math.atan2(x, -z) / TAU + 1) % 1) * NT, a0 = Math.floor(fa) % NT, ta = fa - Math.floor(fa), R = TR[b * NT + a0] * (1 - ta) + TR[b * NT + (a0 + 1) % NT] * ta + m;
      if (R > m && r < R) {
        const i = gx(p[0]), k = gz(p[2]), top = i >= 0 && i < GX && k >= 0 && k < GZ ? HM[k * GX + i] + m : -1e9, dy = top - p[1];
        if (dy > 0 && dy < R - r) p = [p[0], top, p[2]];
        else if (r > 1e-5) p = [x / r * R, p[1], zc[b] + z / r * R];
      }
    }
    return p;
  };

  // ---- where the clumps grow from: spread evenly over the scalp cap ----
  const cap = H.cap, area = [];
  let tot = 0;
  for (let t = 0; t < cap.length; t += 3) {
    const a = cap[t] * 3, b = cap[t + 1] * 3, c = cap[t + 2] * 3, e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    tot += len(cross(e1, e2)) / 2; area.push(tot);
  }
  const pick = () => {
    const r = rnd() * tot; let lo = 0, hi = area.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < r) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const [a, b, c] = [cap[lo * 3], cap[lo * 3 + 1], cap[lo * 3 + 2]], w = 1 - u - v, P = [0, 0, 0], N = [0, 0, 0];
    for (let e = 0; e < 3; e++) { P[e] = pos[a * 3 + e] * w + pos[b * 3 + e] * u + pos[c * 3 + e] * v; N[e] = nrm[a * 3 + e] * w + nrm[b * 3 + e] * u + nrm[c * 3 + e] * v; }
    return [P, unit(N)];
  };
  const roots = [], gap = Math.sqrt(tot / st.n) * 0.72, grid = new Map(), key = p => Math.floor(p[0] / gap) + ',' + Math.floor(p[1] / gap) + ',' + Math.floor(p[2] / gap);
  for (let tries = 0; tries < st.n * 30 && roots.length < st.n; tries++) {
    const [p, n] = pick();
    if (st.strip && Math.abs(p[0] - hc[0]) > st.strip) continue;
    if (hat && p[1] > hatY - 0.005 && !st.cut && !st.ties && st.comb !== 'part') continue;   // short hair under a hat: the hat covers it
    let near = false; const cx = Math.floor(p[0] / gap), cy = Math.floor(p[1] / gap), cz = Math.floor(p[2] / gap);
    for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++) for (let k = -1; k <= 1 && !near; k++) { const q = grid.get((cx + i) + ',' + (cy + j) + ',' + (cz + k)); if (q) for (const o of q) if (len(sub(o, p)) < gap) { near = true; break; } }
    if (near) continue;
    const kk = key(p); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(p);
    const lr = rnd();
    roots.push({ p, n, layer: lr < 0.3 ? 0 : lr < 0.55 ? 1 : lr < 0.8 ? 2 : 3, r: rnd(), r2: rnd() });
  }
  // the ties: points on the head the hair is gathered to
  const onHead = (az, el, out) => { const d = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]; return add(hc, mul(d, headR(d) + out)); };
  const ties = st.ties === 'back' ? [onHead(0, 0.12, 0.012)] : st.ties === 'crown' ? [onHead(0, 0.62, 0.008)] : st.ties === 'sides' ? [onHead(-0.56 * Math.PI, 0.02, 0.012), onHead(0.56 * Math.PI, 0.02, 0.012)] : [];
  const cutY = st.cut === 'chin' ? lips[1] - 0.035 : st.cut === 'shoulder' ? neck[1] - 0.16 : st.cut === 'back' ? neck[1] - 0.24 : null;

  // ---- growing a clump: a step at a time, combed, falling, and pushed out of whatever it would go into ----
  const grow = (q, n, o) => {
    const R = o.rings, seg = o.len / (R - 1), path = [add(q, mul(n, 0.0012))];
    let p = path[0], d = o.d0;
    for (let i = 1; i < R; i++) {
      const t = i / (R - 1);
      let nd = add(mul(d, o.stiff), [0, -o.grav * 0.6, 0]);
      if (o.steer) nd = add(nd, o.steer(p, t));
      d = unit(nd);
      const m = hat && p[1] > hatY ? m0 + 0.001 : m0 + o.m * Math.min(1, 0.35 + t * 3);
      let np = col(add(p, mul(d, seg)), m, o.face);
      np = col(add(p, mul(unit(sub(np, p)), seg)), m, o.face);   // the same step length after being pushed out
      d = unit(sub(np, p));
      if (cutY != null && o.cut && np[1] < cutY) { const k = (p[1] - cutY) / Math.max(1e-6, p[1] - np[1]); np = add(p, mul(sub(np, p), Math.max(0.05, k))); path.push(np); break; }
      p = np; path.push(p);
      if (o.stop && len(sub(p, o.stop)) < 0.011) break;
    }
    return path;
  };
  // frames along a path: along it, out from the head (or the body), and across
  const frames = path => {
    const F = [];
    let prevO = null;
    for (let i = 0; i < path.length; i++) {
      const p = path[i], T = unit(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      const c = p[1] > neck[1] ? hc : [0, p[1], zc[Math.max(0, Math.min(NB - 1, Math.round((p[1] - yLo) / 0.01)))]];
      let O = tan(sub(p, c), T); if (len(O) < 1e-5) O = prevO || tan(up, T); O = unit(O); prevO = O;
      F.push([T, O, unit(cross(T, O))]);
    }
    return F;
  };
  // curls and waves: offsets round and across the path, after it has been grown
  const twist = (path, o, ph) => {
    if (!o.curl && !o.wave) return path;
    const F = frames(path), n = path.length;
    return path.map((p, i) => {
      const t = i / (n - 1), [, O, B] = F[i]; let q = p;
      if (o.curl) { const a = ph + t * o.curl[1] * TAU, r = o.curl[0] * Math.min(1, t * 4); q = add(q, add(mul(B, Math.cos(a) * r), mul(O, Math.sin(a) * r * 0.6 + r * 0.4))); }
      if (o.wave) { const a = ph * 0.3 + t * o.wave[1] * TAU; q = add(q, mul(B, Math.sin(a) * o.wave[0] * Math.min(1, t * 3))); }
      return i ? col(q, m0 + o.m * 0.8, o.face) : q;
    });
  };
  // a clump as a tube: tapered, flattened, the strands' texture round it; the head carries it (the body further down)
  const RS = HUM_STR_RECT, neckY = neck[1];
  const tube = (path, w0, flat, layer, uo, lod, tipW, rib) => {
    const n = path.length; if (n < 2) return;
    const V = lod ? 3 : 5, F = frames(path), base = pos.length / 3, c0 = layer * 0.25 + 0.02 + uo * 0.06;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), [, O, B] = F[i], tp = tipW == null ? 0.2 : tipW, sm = Math.max(0, Math.min(1, (t - 0.05) / 0.35));
      const w = w0 * (t < 0.12 ? 0.75 + 0.25 * t / 0.12 : 1) * (1 + (rib || 0) * sm * sm * (3 - 2 * sm)) * (t > 0.5 ? 1 - (1 - tp) * Math.pow((t - 0.5) / 0.5, 1.3) : 1), th = Math.min(w * flat, w0 * flat * 1.2), p = path[i];
      const wh = Math.max(0, Math.min(1, (p[1] - (neckY - 0.09)) / 0.11));
      for (let j = 0; j <= V; j++) {
        const a = j / V * TAU, ca = Math.cos(a), sa = Math.sin(a);
        pos.push(p[0] + B[0] * w * ca + O[0] * th * sa, p[1] + B[1] * w * ca + O[1] * th * sa, p[2] + B[2] * w * ca + O[2] * th * sa);
        const nn = unit(add(mul(B, ca * th), mul(O, sa * w))); nrm.push(nn[0], nn[1], nn[2]);
        A.uv.push(RS[0] + (c0 + 0.15 * j / V) * (RS[2] - RS[0]), RS[1] + (0.02 + 0.96 * t) * (RS[3] - RS[1]));
        A.bo.push(1); A.wt.push(Math.round(wh * 255)); A.zn.push(10);
      }
    }
    // which way round faces out
    const v0 = base, v1 = base + 1, v2 = base + V + 1, P3 = k => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
    const fn = cross(sub(P3(v2), P3(v0)), sub(P3(v1), P3(v0))), flip = dot(fn, [nrm[v0 * 3], nrm[v0 * 3 + 1], nrm[v0 * 3 + 2]]) < 0;
    const I = out[lod];
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < V; j++) {
      const a = base + i * (V + 1) + j, b = a + 1, c = a + V + 1, d = c + 1;
      if (flip) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d);
    }
  };

  // ---- each clump: how it's combed for this cut ----
  const Lr = r => st.len[0] + (st.len[1] - st.len[0]) * r;
  const clumps = [];   // [path, width, flatness, layer, texture offset, tip width]
  for (const R of roots) {
    const q = R.p, n = R.n, v = sub(q, hc), sx = v[0] < 0 ? -1 : 1, side = [sx, 0, 0], frontness = v[2] / rz, topness = v[1] / ry;
    const o = { rings: st.rings, len: Lr(R.r), stiff: st.stiff, grav: st.grav, m: st.m + R.layer * 0.0016, face: st.face, cut: !!st.cut, d0: null, steer: null };
    let w = st.w * (0.75 + 0.5 * R.r2) * [1.35, 1.1, 1, 0.85][R.layer], flat = st.flat * (R.layer ? 1 : 0.85), tip = st.tip == null ? null : st.tip;
    const lift = (u, k) => unit(add(unit(tan(u, n)), mul(n, k == null ? st.lift : k)));
    switch (st.comb) {
      case 'back': o.d0 = lift(add(add(mul(back, 0.8), mul(down, 0.35)), mul(side, 0.25 * Math.abs(v[0]) / rx))); break;
      case 'slick': o.d0 = lift(add(back, mul(up, 0.12))); o.steer = p => { const r = unit(sub(p, hc)); return add(mul(tan(back, r), 0.4), mul(r, -0.7)); }; break;   // combed back, flat to the head
      case 'out': o.d0 = unit(add(n, [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5])); break;
      case 'mohawk': o.d0 = unit(add(add(mul(up, 0.9), mul(back, 0.3)), mul(n, 0.35))); o.len *= 1 - 0.45 * Math.abs(frontness - 0.1); w *= 1.1; tip = 0.08; break;
      case 'messy': o.d0 = lift([rnd() - 0.5, rnd() - 0.3, rnd() - 0.6]); break;
      case 'side': {
        const s = v[0] > 0.024 ? 1 : -1;
        let u = add(add([s, 0, 0], mul(back, 0.35)), mul(down, 0.15));
        if (s < 0 && frontness > 0.35) u = add(u, [0, 0, 0.55]);   // the fringe sweeps across the forehead
        o.d0 = lift(u, s > 0 ? 0.1 : st.lift); break;
      }
      case 'part': {
        const sk = 0.2 + 0.8 * Math.max(0, Math.min(1, topness * 1.3 + frontness * 0.5));   // parted on top; straight down at the back
        let u = add(add(mul(side, sk), mul(down, 0.4 + 0.6 * (1 - sk))), mul(back, 0.25 * sk));
        if (frontness > 0.4) u = add(u, mul(back, 0.7));   // from the front hairline back round the face
        o.d0 = lift(u);
        const fz = frontness > 0.2 ? (R.r2 < 0.7 ? 1 : -1) : frontness > -0.3 ? (R.r2 < 0.3 ? 1 : -1) : -1;   // in front of the shoulder or behind it
        o.steer = p => {
          let s = [0, 0, 0];
          if (p[1] < neck[1] + 0.03 && Math.abs(p[0]) > 0.075) { const h = topAt(p); if (h > -1e8 && p[1] - h < 0.035) s = [-Math.sign(p[0]) * 0.3, 0, fz * 0.45]; }   // over a shoulder: off it in front or behind
          if (st.tuck && cutY != null) { const k = Math.max(0, Math.min(1, 1 - (p[1] - cutY) / 0.05)); s = add(s, mul(unit([hc[0] - p[0], 0, hc[2] - p[2]]), 0.9 * k)); }
          return s;
        };
        break;
      }
      case 'tie': {
        const T = ties.length > 1 ? ties[v[0] < 0 ? 0 : 1] : ties[0];
        o.len = len(sub(T, q)) * 1.35 + 0.02; o.stop = T; o.d0 = lift(sub(T, q), 0.05);
        o.steer = p => mul(unit(sub(T, p)), 2.2); break;
      }
    }
    if (st.top === 'quiff' && frontness > -0.05 && topness > 0.5) {   // a quiff: long at the front, up and back over the top
      Object.assign(o, { len: 0.07 + 0.025 * R.r, rings: 8, stiff: 0.95, grav: 0.02, m: 0.006 + R.layer * 0.002, d0: unit(add(add(up, mul(back, 0.1 + 0.3 * (1 - frontness))), mul(n, 0.5))) });
      o.steer = (p, t) => mul(back, 1.1 * t); w *= 1.15;
    }
    if (st.top === 'spikes' && topness > 0.3) {   // spikes: stiff and pointing out, sharp at the tips
      Object.assign(o, { len: 0.038 + 0.02 * R.r, rings: 4, stiff: 1, grav: 0, d0: unit(add(add(n, mul(up, 0.45)), [(rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3])) });
      w *= 1.35; flat = 0.8; tip = 0.03;
    }
    if (st.round) { flat = 1; tip = 0.6; }
    const path = twist(grow(q, n, o), Object.assign({}, st, { m: o.m, face: st.face }), R.r * TAU);
    clumps.push([path, w, flat, R.layer, R.r2, tip, st.ribbon]);
  }
  // tails from the ties, a hair tie round each, and a bun coiled round its middle
  for (let ti = 0; ti < ties.length; ti++) {
    const T = ties[ti], o0 = unit(sub(T, hc));
    if (st.tail) {
      const tl = st.tail, e1 = unit(tan(up, o0)), e2 = unit(cross(o0, e1)), sx = T[0] - hc[0] < -0.01 ? -1 : T[0] - hc[0] > 0.01 ? 1 : 0;
      for (let k = 0; k < tl.n; k++) {
        const a = rnd() * TAU, r = Math.sqrt(rnd()) * (tl.r || 0.011), q = add(T, add(mul(e1, Math.cos(a) * r), mul(e2, Math.sin(a) * r))), lr = rnd();
        const d0 = unit(add(add(mul(o0, 0.9), mul(down, 0.35)), [sx * 0.3 + (rnd() - 0.5) * 0.45, 0, (rnd() - 0.5) * 0.3]));
        const o = { rings: 10, len: tl.len[0] + (tl.len[1] - tl.len[0]) * rnd(), stiff: 0.72, grav: 1, m: 0.004 + lr * 0.004, face: 0, d0 };
        clumps.push([grow(q, o0, o), tl.w * (0.75 + 0.5 * rnd()), 0.5, lr < 0.3 ? 0 : lr < 0.7 ? 2 : 3, rnd(), null]);
      }
      const ring = []; for (let k = 0; k <= 12; k++) { const a = k / 12 * TAU; ring.push(add(add(T, mul(o0, -0.004)), add(mul(e1, Math.cos(a) * 0.012), mul(e2, Math.sin(a) * 0.012)))); }
      clumps.push([ring, 0.0045, 1, 0, 0, 1]);
    }
    if (st.bun) {
      const B = add(T, mul(o0, st.bun * 0.9)), e1 = unit(tan(up, o0)), e2 = unit(cross(o0, e1)), rb = st.bun;
      for (let k = 0; k < 18; k++) {
        const ph = k / 18 * TAU, path = [];
        for (let s = 0; s <= 10; s++) { const la = -1.35 + 2.7 * s / 10, lo = ph + s / 10 * TAU * 0.85; path.push(add(B, add(mul(add(mul(e1, Math.cos(lo)), mul(e2, Math.sin(lo))), Math.cos(la) * rb), mul(o0, Math.sin(la) * rb)))); }
        clumps.push([path, 0.0115, 0.5, k % 3 ? 2 : 3, rnd(), 0.5]);
      }
    }
  }
  // near: every clump; far: a third of them, coarser
  for (let k = 0; k < clumps.length; k++) {
    const [path, w, flat, layer, uo, tip, rib] = clumps[k];
    tube(path, w, flat, layer, uo, 0, tip, rib);
    if (k % 3 === 0 || path.length > 10 && k % 3 === 1) {
      const step = path.length > 6 ? 2 : 1, p2 = path.filter((_, i) => i % step === 0 || i === path.length - 1);
      tube(p2, w * 1.5, flat, layer, uo, 1, tip, rib);
    }
  }
  return out;
}
