// =====================================================================
//  THE CUSTOMISABLE BODY: the MakeHuman base mesh (50h-human-data.js)
//  shaped by sliders, given hair, eyes and shoes, and dressed by painting
//  its texture on the GPU. Each look becomes one more real-people model
//  (50s-pedskin.js): the player, the police, the beachgoers.
// =====================================================================
const HUM = { ok: false, d: null, J: {}, hero: -1, cops: [], beach: [], rects: null };
const PSK_BLACK = new THREE.DataTexture(new Uint8Array(4), 1, 1);

function humInit() {
  if (HUM.d || typeof HUMAN_DATA === 'undefined' || !PSK.ok) return;
  const H = HUMAN_DATA, u16 = s => { const b = b64u8(s); return new Uint16Array(b.buffer, 0, b.length >> 1); };
  const pb = b64u8(H.p), q = new Int16Array(pb.buffer, 0, pb.length >> 1), P = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) P[i] = q[i] * 0.001;
  const M = {};
  for (const k in H.morph) { const m = H.morph[k], db = b64u8(m.d); M[k] = { s: m.s, d: new Int8Array(db.buffer, 0, db.length), rows: m.k ? u16(m.k) : null }; }
  HUM.d = { P, o: u16(H.o), u: u16(H.u), b: b64u8(H.b), w: b64u8(H.w), z: b64u8(H.z), i0: u16(H.i0), i1: u16(H.i1), ih: u16(H.ih), is: u16(H.is), M, nU: H.nU, nP: q.length / 3, nBody: H.nBody, eyeR: H.eyeR };
  HUM.d.nV = HUM.d.o.length;
  H.joints.forEach((n, i) => HUM.J[n] = H.nU + i);
  HUM.rects = H.rect; HUM.faceRect = H.faceRect;
  HUM.maskTex = new THREE.TextureLoader().load(H.mask);
  // which mesh vertices belong to the skirt
  HUM.d.skirtV = [...new Set(HUM.d.is)];
  HUM.ok = true;
}

// ---------- shape ----------
// g: 0 woman .. 1 man; mu: muscle, wt: weight (0..1, 0.5 average); chest, belly, butt: -1..1; face: a head shape and how much
const HUM_BODY = { g: 1, mu: 0.5, wt: 0.5, ht: 1, chest: 0, belly: 0, butt: 0, face: '', faceAmt: 0.6, headFat: 0 };
function humShape(S) {
  const D = HUM.d, P = D.P.slice();
  const add = (k, w) => {
    const m = D.M[k]; if (!m || Math.abs(w) < 1e-4) return; const s = m.s * w, d = m.d;
    if (m.rows) { for (let j = 0; j < m.rows.length; j++) { const r = m.rows[j] * 3; P[r] += d[j * 3] * s; P[r + 1] += d[j * 3 + 1] * s; P[r + 2] += d[j * 3 + 2] * s; } }
    else for (let i = 0; i < d.length; i++) P[i] += d[i] * s;
  };
  const tri = v => { const lo = Math.max(0, 1 - v * 2), hi = Math.max(0, v * 2 - 1); return [lo, 1 - lo - hi, hi]; };   // min / average / max, as MakeHuman blends them
  const Mu = tri(clamp(S.mu, 0, 1)), Wt = tri(clamp(S.wt, 0, 1)), K = 'lah', g = clamp(S.g, 0, 1);
  add('mR', g); add('fR', 1 - g);   // the young man or woman (MakeHuman's own base body is neither)
  for (const [gk, gw] of [['m', g], ['f', 1 - g]]) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) add(gk + K[a] + K[b], gw * Mu[a] * Wt[b]);
  add(S.chest > 0 ? 'cupH' : 'cupL', Math.abs(S.chest || 0)); add(S.belly > 0 ? 'bellyH' : 'bellyL', Math.abs(S.belly || 0)); add(S.butt > 0 ? 'buttH' : 'buttL', Math.abs(S.butt || 0));
  if (S.face) add('head_' + S.face, S.faceAmt == null ? 0.6 : S.faceAmt);
  add('headFat', S.headFat || 0);
  let y0 = 1e9; for (let i = 0; i < D.nU; i++) y0 = Math.min(y0, P[i * 3 + 1]);   // feet on the ground
  for (let i = 1; i < P.length; i += 3) P[i] -= y0;
  return P;
}
const humJ = (P, n) => { const i = HUM.J[n] * 3; return [P[i], P[i + 1], P[i + 2]]; };
// the joints of the ten parts, like the other people models (pedenc.py)
function humBind(P) {
  const j = n => humJ(P, n), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  let h = 0; for (let i = 0; i < HUM.d.nU; i++) h = Math.max(h, P[i * 3 + 1]);
  const hand = s => { const w = j(s + '-hand'), e = j(s + '-elbow'), d = [w[0] - e[0], w[1] - e[1], w[2] - e[2]], l = Math.hypot(...d) || 1, k = 0.05 * h / 1.75 / l; return [w[0] + d[0] * k, w[1] + d[1] * k, w[2] + d[2] * k]; };
  const foot = s => { const a = j(s + '-ankle'); return [a[0], 0.05 * h / 1.83, a[2]]; };
  const pts = [[j('pelvis'), j('neck')], [j('neck'), mid(j('head'), j('head-2'))],
    [j('l-shoulder'), j('l-elbow')], [j('l-elbow'), hand('l')], [j('r-shoulder'), j('r-elbow')], [j('r-elbow'), hand('r')],
    [j('l-upper-leg'), j('l-knee')], [j('l-knee'), foot('l')], [j('r-upper-leg'), j('r-knee')], [j('r-knee'), foot('r')]];
  const bind = []; for (const [a, b] of pts) bind.push(...a, ...b);
  const L = j('l-shoulder'), R = j('r-shoulder'), lat = [L[0] - R[0], L[1] - R[1], L[2] - R[2]], ll = Math.hypot(...lat);
  return { h, bind, lat: lat.map(v => v / ll) };
}
// smooth normals over the original vertices, so UV seams don't show
function humNormals(P) {
  const D = HUM.d, N = new Float32Array(P.length), o = D.o;
  const acc = I => { for (let t = 0; t < I.length; t += 3) {
    const a = o[I[t]] * 3, b = o[I[t + 1]] * 3, c = o[I[t + 2]] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
  } };
  acc(D.i0); acc(D.ih); acc(D.is);
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}

// ---------- looks ----------
// Everything a person can wear or have done, with what the shops charge (66s-style.js)
const HUM_TOPS = {
  none: { name: 'No top', sl: -1 }, tee: { name: 'T-shirt', sl: 0.32, price: 40 }, tank: { name: 'Singlet', sl: -1, price: 30 },
  longsleeve: { name: 'Long-sleeve top', sl: 0.97, price: 55 }, hoodie: { name: 'Hoodie', sl: 0.97, price: 90 },
  shirt: { name: 'Button-up shirt', sl: 0.97, price: 80 }, polo: { name: 'Polo', sl: 0.28, price: 60 },
  jacket: { name: 'Jacket over a tee', sl: 0.97, price: 220 }, suit: { name: 'Suit jacket and tie', sl: 0.98, price: 600 },
  crop: { name: 'Crop top', sl: 0.22, price: 45 }, bikini: { name: 'Bikini top', sl: -1, price: 50 }, swimsuit: { name: 'One-piece swimsuit', sl: -1, price: 70 },
  dress: { name: 'Dress', sl: 0.12, price: 160 }, hivis: { name: 'Hi-vis work shirt', sl: 0.34, price: 70 }, police: { name: 'Police shirt', sl: 0.36 }
};
const HUM_BOTS = {
  briefs: { name: 'Undies', pl: 0.07 }, shorts: { name: 'Shorts', pl: 0.4, price: 45 }, boardies: { name: 'Boardshorts', pl: 0.52, price: 60 },
  jeans: { name: 'Jeans', pl: 1.0, price: 90 }, trousers: { name: 'Trousers', pl: 1.0, price: 110 }, trackies: { name: 'Trackpants', pl: 1.0, price: 55 },
  cargo: { name: 'Cargo pants', pl: 1.0, price: 85 }, leggings: { name: 'Leggings', pl: 0.97, price: 50 }, skirt: { name: 'Skirt', pl: 0.05, skirt: true, price: 70 },
  bikini: { name: 'Bikini bottoms', pl: 0.03, price: 40 }, police: { name: 'Police trousers', pl: 1.0 }
};
const HUM_SHOES = { none: { name: 'Barefoot' }, sneakers: { name: 'Sneakers', price: 120 }, boots: { name: 'Boots', price: 180 }, dress: { name: 'Dress shoes', price: 200 }, thongs: { name: 'Thongs', price: 15 }, hightops: { name: 'High-tops', price: 150 } };
const HUM_SOCKS = { none: { name: 'No socks', len: 0 }, ankle: { name: 'Ankle socks', len: 0.07, price: 8 }, crew: { name: 'Crew socks', len: 0.3, price: 10 }, knee: { name: 'Knee socks', len: 0.72, price: 14 } };
const HUM_PATS = ['plain', 'stripes', 'check', 'camo', 'floral', 'logo'];
const HUM_HAIR = {
  bald: { name: 'Shaved bald' }, buzz: { name: 'Buzz cut', off: 0.0015 }, crew: { name: 'Crew cut', off: 0.006 }, quiff: { name: 'Quiff', off: 0.006 },
  spiky: { name: 'Spiky', off: 0.006 }, mohawk: { name: 'Mohawk', off: 0.0012 }, curly: { name: 'Curly', scale: 1.12 }, afro: { name: 'Afro', scale: 1.34 },
  bob: { name: 'Bob', off: 0.008 }, long: { name: 'Long', off: 0.008 }, ponytail: { name: 'Ponytail', off: 0.006 }, bun: { name: 'Bun', off: 0.006 }, pigtails: { name: 'Pigtails', off: 0.006 }
};
const HUM_HATS = { none: { name: 'No hat' }, cap: { name: 'Cap', price: 35 }, beanie: { name: 'Beanie', price: 30 }, bucket: { name: 'Bucket hat', price: 45 }, sunhat: { name: 'Sun hat', price: 50 }, cowboy: { name: 'Cowboy hat', price: 140 }, tophat: { name: 'Top hat', price: 260 } };
const HUM_GLASSES = { none: { name: 'No glasses' }, shades: { name: 'Sunglasses', price: 60 }, specs: { name: 'Glasses', price: 120 }, aviators: { name: 'Aviators', price: 180 } };
const HUM_ACCS = { chain: { name: 'Gold chain', price: 400, paint: 1 }, watch: { name: 'Watch', price: 250, paint: 2 }, earrings: { name: 'Earrings', price: 150 }, backpack: { name: 'Backpack', price: 90 } };
const HUM_ACCCOLS = ['#d8b24a', '#c9ccd2', '#b87333', '#16171a', '#d22f3c', '#1f4fd1', '#3f5f45', '#e85a9b'];
const HUM_BEARDS = { none: 'Clean shaven', stubble: 'Stubble', moustache: 'Moustache', goatee: 'Goatee', full: 'Full beard', chinstrap: 'Chinstrap' };
const HUM_FACES = { '': 'Natural', oval: 'Oval', round: 'Round', square: 'Square', triangular: 'Heart' };
const HUM_SKINS = ['#f3d4c0', '#ecc2a2', '#e0ac83', '#c68863', '#a86f4b', '#8d5a3b', '#6e4530', '#4f3124', '#3b241a'];
const HUM_HAIRCOLS = ['#0f0d0c', '#2a1d16', '#4a3121', '#6b4a2b', '#a0703f', '#d9b45a', '#e8d6a0', '#a83a2a', '#d8d8d8', '#3a5fd0', '#e04f9f', '#3fb27f'];
const HUM_EYECOLS = ['#4a2e1a', '#6b4a2b', '#3d6b8f', '#5c8a5a', '#8a7a4a', '#5a6e7a'];
// the player's look when they first play (and what "your usual look" goes back to)
const HUM_HAT_FLAT = ['quiff', 'spiky', 'mohawk', 'afro', 'curly', 'bun'];
const HUM_SHOE_RECT = [0.885, 0.86, 0.99, 0.985];   // a free corner of the texture for the shoes
const HUM_LOOK0 = {
  body: { g: 1, mu: 0.55, wt: 0.5, ht: 1.04, chest: 0, belly: 0, butt: 0, face: '', faceAmt: 0.6, headFat: 0 },
  skin: '#c68863', eyes: '#4a2e1a', hair: 'crew', hairCol: '#1b1410', beard: 'stubble', beardCol: '#1b1410', lips: '',
  top: 'tee', topCol: '#2f6f4f', topCol2: '#f2f2f2', topPat: 'plain', bot: 'jeans', botCol: '#2a3550', botCol2: '#f2f2f2', botPat: 'plain',
  socks: 'crew', sockCol: '#f2f2f2', shoes: 'sneakers', shoeCol: '#f2f2f2', shoeCol2: '#d22f3c', under: '#202226', hat: 'none', hatCol: '#202226', glasses: 'none', acc: [], accCol: '#d8b24a', bagCol: '#2a3550'
};
const humLook = L => { const C2 = JSON.parse(JSON.stringify(L || {})); return Object.assign(JSON.parse(JSON.stringify(HUM_LOOK0)), C2, { body: Object.assign({}, HUM_LOOK0.body, C2.body || {}) }); };

// ---------- the mesh: body, scalp cap, skirt, eyes, shoes, hair ----------
function humGeoBuild(P, N, L) {
  if (L.hat && L.hat !== 'none' && HUM_HAT_FLAT.includes(L.hair)) L = Object.assign({}, L, { hair: 'crew' });   // tall hair is squashed flat under a hat
  const D = HUM.d, R = HUM.rects, nV = D.nV, pos = [], nrm = [], uv = [], bo = [], wt = [], zn = [];
  for (let i = 0; i < nV; i++) { const r = D.o[i] * 3; pos.push(P[r], P[r + 1], P[r + 2]); nrm.push(N[r], N[r + 1], N[r + 2]); uv.push(D.u[i * 2] / 65535, D.u[i * 2 + 1] / 65535); bo.push(D.b[i]); wt.push(D.w[i]); zn.push(D.z[i]); }
  const HS = HUM_HAIR[L.hair] || HUM_HAIR.crew, J = n => humJ(P, n);
  // the scalp cap: the head's own skin above a hairline, copied a little way out (thick hair) or blown up (an afro)
  const eyeY = J('l-eye')[1], lipY = J('lips')[1];
  let hz0 = 1e9, hz1 = -1e9;
  for (let i = 0; i < D.nBody; i++) if (zn[i] === 2 && pos[i * 3 + 1] > eyeY) { hz0 = Math.min(hz0, pos[i * 3 + 2]); hz1 = Math.max(hz1, pos[i * 3 + 2]); }
  const hcz = (hz0 + hz1) / 2, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hairline = (x, z) => {   // how low the hair comes, going round from the back of the head (0) to the forehead (pi)
    const a = Math.atan2(Math.abs(x), hcz - z);
    let y = lipY + 0.01;                           // the nape
    y += (eyeY + 0.032 - y) * sstep(0.95, 1.4, a);   // up over the ears
    y += (eyeY - 0.012 - y) * sstep(1.72, 1.92, a);  // sideburns
    y += (eyeY + 0.062 - y) * sstep(2.02, 2.4, a);   // the temples and forehead
    return y;
  };
  const capIn = new Uint8Array(nV);
  for (let i = 0; i < nV; i++) capIn[i] = zn[i] === 2 && pos[i * 3 + 1] > hairline(pos[i * 3], pos[i * 3 + 2]) ? 1 : 0;
  const capT = I => { const o = []; for (let t = 0; t < I.length; t += 3) if (capIn[I[t]] && capIn[I[t + 1]] && capIn[I[t + 2]]) o.push(I[t], I[t + 1], I[t + 2]); return o; };
  const capT0 = capT(D.i0), capT1 = capT(D.i1);
  let capTop = 0, cx0 = 1e9, cx1 = -1e9, cz0 = 1e9, cz1 = -1e9;
  for (const i of capT0) { capTop = Math.max(capTop, pos[i * 3 + 1]); cx0 = Math.min(cx0, pos[i * 3]); cx1 = Math.max(cx1, pos[i * 3]); cz0 = Math.min(cz0, pos[i * 3 + 2]); cz1 = Math.max(cz1, pos[i * 3 + 2]); }
  const hc = [(cx0 + cx1) / 2, capTop - (cx1 - cx0) * 0.62, (cz0 + cz1) / 2];
  const capMap = new Map(), capV = i => {   // one cap vertex per mesh vertex (the seams don't matter: the hair is mapped from above)
    const k = D.o[i]; if (capMap.has(k)) return capMap.get(k);
    const r = i * 3, x = pos[r], y = pos[r + 1], z = pos[r + 2], e = sstep(0, 0.03, y - hairline(x, z)), n = pos.length / 3;
    if (HS.scale) { const s = 1 + (HS.scale - 1) * e; pos.push(hc[0] + (x - hc[0]) * s, hc[1] + (y - hc[1]) * (1 + (s - 1) * 0.8), hc[2] + (z - hc[2]) * s); }
    else { const o = (HS.off || 0.005) * (0.3 + 0.7 * e); pos.push(x + nrm[r] * o, y + nrm[r + 1] * o, z + nrm[r + 2] * o); }
    nrm.push(nrm[r], nrm[r + 1], nrm[r + 2]); bo.push(bo[i]); wt.push(wt[i]); zn.push(10);
    uv.push(R.hair[0] + clamp((x - cx0) / (cx1 - cx0), 0.02, 0.98) * (R.hair[2] - R.hair[0]), R.hair[1] + clamp((z - cz0) / (cz1 - cz0), 0.02, 0.98) * (R.hair[3] - R.hair[1]));
    capMap.set(k, n); return n;
  };
  const cap0 = L.hair === 'bald' ? [] : capT0.map(capV), cap1 = L.hair === 'bald' ? [] : capT1.map(capV);
  const extra = { pos, nrm, uv, bo, wt, zn, idx: [] };
  const put = (g, bone, uvf, zone) => {   // a piece in bind space, skinned to one part
    g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
    const p = g.attributes.position.array, n = g.attributes.normal.array, base = pos.length / 3;
    for (let i = 0; i < p.length / 3; i++) {
      pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); nrm.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      const t = uvf(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); uv.push(t[0], t[1]); bo.push(bone | (bone << 4)); wt.push(255); zn.push(zone); extra.idx.push(base + i);
    }
  };
  const inRect = (r, s, t) => [r[0] + clamp(s, 0.02, 0.98) * (r[2] - r[0]), r[1] + clamp(t, 0.02, 0.98) * (r[3] - r[1])];
  // eyes: balls behind the lids, the iris painted in their own corner of the texture
  const er = D.eyeR;
  for (const s of ['l', 'r']) {
    const c = J(s + '-eye');   // the eyeball's own centre: it fills the hole between the lids
    const g = new THREE.SphereGeometry(er, 14, 10); g.translate(c[0], c[1], c[2]);
    put(g, 1, (x, y) => inRect(R.eye, 0.5 + (x - c[0]) / (2.3 * er), 0.5 + (y - c[1]) / (2.3 * er)), 9);
  }
  // hair pieces around the cap
  const capW = cx1 - cx0, capD = cz1 - cz0, hairUV = (x, y, z) => inRect(R.hair, 0.5 + Math.atan2(x - hc[0], z - hc[2]) / (2 * Math.PI), (y - (capTop - 0.45)) / 0.5);
  const lips = J('lips'), neck = J('neck'), hair = g => put(g, 1, hairUV, 10);
  const curtain = (y0, y1, a0, a1, flare) => {   // a sheet of hair hanging round the back and sides (angle 0 = the back), both faces
    const segs = 22, rows = 6, rx = capW / 2 + 0.012, rz = capD / 2 + 0.012, P2 = [], I = [];
    for (let r = 0; r <= rows; r++) for (let k = 0; k <= segs; k++) {
      const a = a0 + (a1 - a0) * k / segs, f = r / rows, y = y1 + (y0 - y1) * f, sc = 1 + flare * f * f;
      P2.push(hc[0] + Math.sin(a) * rx * sc, y, hc[2] - Math.cos(a) * rz * sc);
    }
    for (let r = 0; r < rows; r++) for (let k = 0; k < segs; k++) { const a = r * (segs + 1) + k, b = a + 1, c = a + segs + 1, d = c + 1; I.push(a, c, b, b, c, d, a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); g.setIndex(I); return g;
  };
  const top = capTop + (HS.off || 0), back = cz0, front = cz1;
  if (L.hair === 'quiff') { const g = new THREE.SphereGeometry(1, 14, 8); g.scale(capW * 0.36, 0.035, 0.05); g.translate(hc[0], top - 0.012, front - 0.045); hair(g); }
  else if (L.hair === 'spiky') { for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, rr = k ? 0.035 : 0, g = new THREE.ConeGeometry(0.016, 0.05, 5); g.rotateX(Math.cos(a) * 0.4 * (rr ? 1 : 0)); g.rotateZ(-Math.sin(a) * 0.4 * (rr ? 1 : 0)); g.translate(hc[0] + Math.sin(a) * rr, top + 0.012, hc[2] + Math.cos(a) * rr + 0.01); hair(g); } }
  else if (L.hair === 'mohawk') { for (let k = 0; k < 7; k++) { const t = k / 6, z = front - 0.03 - t * (capD - 0.03), y = top - 0.004 - Math.pow(Math.abs(t - 0.4) * 1.6, 2) * 0.05, g = new THREE.BoxGeometry(0.018, 0.075 - t * 0.02, capD / 6.2); g.translate(hc[0], y + 0.028, z); hair(g); } }
  else if (L.hair === 'bob') hair(curtain(lips[1] - 0.005, top - 0.05, -2.0, 2.0, 0.12));
  else if (L.hair === 'long') { hair(curtain(neck[1] - 0.13, top - 0.05, -1.25, 1.25, 0.25)); hair(curtain(lips[1] - 0.02, top - 0.05, -2.05, -1.2, 0.15)); hair(curtain(lips[1] - 0.02, top - 0.05, 1.2, 2.05, 0.15)); }
  else if (L.hair === 'ponytail') { const g = new THREE.CylinderGeometry(0.03, 0.012, 0.24, 8); g.rotateX(-0.35); g.translate(hc[0], top - 0.17, back - 0.05); hair(g); const b = new THREE.SphereGeometry(0.032, 8, 6); b.translate(hc[0], top - 0.05, back - 0.01); hair(b); }
  else if (L.hair === 'bun') { const g = new THREE.SphereGeometry(0.045, 10, 8); g.scale(1, 0.85, 1); g.translate(hc[0], top - 0.025, back + 0.012); hair(g); }
  else if (L.hair === 'pigtails') for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(0.026, 0.01, 0.2, 8); g.rotateZ(s * 0.25); g.translate(hc[0] + s * (capW / 2 + 0.02), top - 0.17, hc[2] - 0.02); hair(g); }
  // shoes: a lofted shape round each foot (a flat sole, a rounded toe) and a shaft up the leg for boots, painted in their own corner
  const sh = L.shoes, off = sh === 'boots' || sh === 'hightops' ? 0.007 : sh === 'sneakers' ? 0.006 : sh === 'dress' ? 0.004 : 0;
  const shoeTris = [], RS = HUM_SHOE_RECT;
  let shoeH = 0.1;
  if (off) {
    const ank = J('l-ankle')[1], longs = (HUM_BOTS[L.bot] || {}).pl > 0.9 && L.top !== 'dress' && L.top !== 'swimsuit';   // long trousers go over the boot's shaft
    const lim = longs && (sh === 'boots' || sh === 'hightops') ? ank + 0.012 : sh === 'boots' ? ank + 0.15 : sh === 'hightops' ? ank + 0.065 : sh === 'dress' ? ank - 0.022 : ank - 0.01;
    shoeH = Math.max(lim, ank) + 0.01;
    const SP = [], SI = [], SN = [], add = (x, y, z, u, near) => { SP.push([x, y, z, u, Math.min(1, y / shoeH), near]); SN.push([0, 0, 0]); return SP.length - 1; };
    const tri = (a, b, c, ctr) => {   // facing out from ctr
      const A = SP[a], B = SP[b], C = SP[c], e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const out = (A[0] + B[0] + C[0]) / 3 - ctr[0], up = (A[1] + B[1] + C[1]) / 3 - ctr[1], fw = (A[2] + B[2] + C[2]) / 3 - ctr[2];
      if (n[0] * out + n[1] * up + n[2] * fw < 0) { const t = b; b = c; c = t; n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
      SI.push(a, b, c); for (const v of [a, b, c]) for (let e = 0; e < 3; e++) SN[v][e] += n[e];
    };
    const nearest = (x, y, z, set) => { let b = set[0], bd = 1e9; for (const i of set) { const d = (pos[i * 3] - x) ** 2 + (pos[i * 3 + 1] - y) ** 2 + (pos[i * 3 + 2] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
    for (const sd of [1, -1]) {
      const F = [], Lg = [];
      for (let i = 0; i < D.nBody; i++) { if (Math.sign(pos[i * 3]) !== sd) continue; if (zn[i] === 8) F.push(i); else if (zn[i] === 7 && pos[i * 3 + 1] < lim + 0.03) Lg.push(i); }
      if (F.length < 8) continue;
      let z0 = 1e9, z1 = -1e9; for (const i of F) { z0 = Math.min(z0, pos[i * 3 + 2]); z1 = Math.max(z1, pos[i * 3 + 2]); }
      const S = 14, M = 12, prof = [], FL = F.concat(Lg), topCap = Math.min(lim, ank + 0.005);
      for (let k = 0; k <= S; k++) {
        const zc = z0 + (z1 - z0) * k / S, dz = (z1 - z0) / S; let xl = 1e9, xr = -1e9, top = 0, n = 0;
        for (const i of FL) { const r = i * 3; if (Math.abs(pos[r + 2] - zc) > dz || pos[r + 1] > topCap) continue; xl = Math.min(xl, pos[r]); xr = Math.max(xr, pos[r]); top = Math.max(top, pos[r + 1]); n++; }
        prof.push(n ? [xl, xr, top, zc] : null);
      }
      for (let k = 0; k <= S; k++) if (!prof[k]) prof[k] = (prof[k - 1] || prof.find(q => q)).slice();
      const sm = prof.map((q, k) => { const a = prof[Math.max(0, k - 1)], c = prof[Math.min(S, k + 1)]; return q.map((v, e) => e === 3 ? v : (a[e] + 2 * v + c[e]) / 4); });
      // rings from the heel to the toe; the ends taper round
      const rings = [], RC = [];
      const ringAt = (q, f, z) => { const cx = (q[0] + q[1]) / 2, hw = ((q[1] - q[0]) / 2 + off) * f, ht = (q[2] + off) * Math.sqrt(f); RC.push([cx, ht, z]);
        const ids = []; for (let j = 0; j <= M; j++) { const a = Math.PI * j / M, c = Math.cos(a), s2 = Math.sin(a), x = cx + hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / 3), y = 0.001 + (ht - 0.001) * Math.pow(s2, 2 / 3);
          ids.push(add(x, y, z, j / M * 0.5, nearest(x, y, z, F))); } rings.push(ids); };
      ringAt(sm[0], 0.55, z0 - off); ringAt(sm[0], 0.9, z0 - off * 0.4);
      for (let k = 0; k <= S; k++) ringAt(sm[k], 1, sm[k][3]);
      ringAt(sm[S], 0.8, z1 + off * 0.6); ringAt(sm[S], 0.45, z1 + off * 1.1);
      for (let r = 0; r + 1 < rings.length; r++) { const A = rings[r], B = rings[r + 1], c = RC[r]; for (let j = 0; j <= M; j++) { const j2 = (j + 1) % (M + 1); tri(A[j], B[j], A[j2], [c[0], c[1] * 0.45, c[2]]); tri(A[j2], B[j], B[j2], [c[0], c[1] * 0.45, c[2]]); } }
      for (const [ri, dzc] of [[0, 1], [rings.length - 1, -1]]) { const A = rings[ri], c = RC[ri], m = add(c[0], c[1] * 0.45, c[2], 0.25, nearest(c[0], c[1] * 0.45, c[2], F)); for (let j = 0; j <= M; j++) tri(A[j], A[(j + 1) % (M + 1)], m, [c[0], c[1] * 0.45, c[2] + dzc * 0.05]); }
      if (lim > ank + 0.02) {   // the shaft: rings round the ankle and calf, up to the top of the boot
        const M2 = 14, lv = [], cs = [], rs = [];
        for (let k = 0; k <= 4; k++) {
          const y = ank - 0.012 + (lim - ank + 0.012) * k / 4; let cx = 0, cz = 0, n = 0;
          for (const i of Lg) if (Math.abs(pos[i * 3 + 1] - y) < 0.012) { cx += pos[i * 3]; cz += pos[i * 3 + 2]; n++; }
          if (!n) continue; cx /= n; cz /= n; let rx = 0, rz = 0;
          for (const i of Lg) if (Math.abs(pos[i * 3 + 1] - y) < 0.012) { rx = Math.max(rx, Math.abs(pos[i * 3] - cx)); rz = Math.max(rz, Math.abs(pos[i * 3 + 2] - cz)); }
          rs.push([cx, y, cz, rx, rz]);
        }
        if (rs.length) rs.unshift([rs[0][0], ank - 0.04, rs[0][2] + 0.01, rs[0][3], rs[0][4] + 0.006]);   // down into the shoe, so there's no gap
        for (const [cx, y, cz, rx, rz] of rs) {
          const ids = []; for (let j = 0; j < M2; j++) { const a = j / M2 * Math.PI * 2, x = cx + Math.sin(a) * (rx + off), z = cz + Math.cos(a) * (rz + off); ids.push(add(x, y, z, 0.5 + j / M2 * 0.5, nearest(x, y, z, Lg))); }
          lv.push(ids); cs.push([cx, y, cz]);
        }
        for (let r = 0; r + 1 < lv.length; r++) for (let j = 0; j < M2; j++) { const A = lv[r], B = lv[r + 1], j2 = (j + 1) % M2, c = cs[r]; tri(A[j], B[j], A[j2], c); tri(A[j2], B[j], B[j2], c); }
      }
    }
    const base = pos.length / 3;
    for (let i = 0; i < SP.length; i++) {
      const q = SP[i], b = q[5], n = SN[i], l = Math.hypot(n[0], n[1], n[2]) || 1;
      pos.push(q[0], q[1], q[2]); nrm.push(n[0] / l, n[1] / l, n[2] / l); bo.push(bo[b]); wt.push(wt[b]); zn.push(11);
      uv.push(RS[0] + (0.02 + 0.96 * q[3]) * (RS[2] - RS[0]), RS[1] + (0.02 + 0.96 * q[4]) * (RS[3] - RS[1]));
    }
    for (const v of SI) shoeTris.push(base + v);
  }
  const capOn = L.hair !== 'bald', skirtOn = !!(HUM_BOTS[L.bot] || {}).skirt || L.top === 'dress';
  const lodIdx = l => { const I = [...(l ? D.i1 : D.i0)]; if (capOn) I.push(...(l ? cap1 : cap0)); if (skirtOn) I.push(...D.is); I.push(...extra.idx); if (!l) I.push(...shoeTris); return I; };
  const n = pos.length / 3;
  const mk = l => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aBones', new THREE.BufferAttribute(new Uint8Array(bo), 1, false));
    g.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(wt), 1, true)); g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(lodIdx(l), 1) : new THREE.Uint16BufferAttribute(lodIdx(l), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g;
  };
  const geo = [mk(0), mk(1)];
  // for hats and glasses: the crown (hair and all) and the eyes
  const el = J('l-upperlid'), hair2 = L.hair === 'afro' || L.hair === 'curly' ? capTop + (capTop - hc[1]) * ((HS.scale || 1) - 1) * 0.8 : capTop + (HS.off || 0) + (L.hair === 'bald' ? -0.004 : 0);
  let bz = 1e9; const shY = J('l-shoulder')[1] - 0.12; for (let i = 0; i < D.nBody; i++) if (zn[i] === 0 && Math.abs(pos[i * 3 + 1] - shY) < 0.01 && Math.abs(pos[i * 3]) < 0.06) bz = Math.min(bz, pos[i * 3 + 2]);
  const head = { back: [0, shY, bz < 1e8 ? bz : -0.05], bw: J('l-shoulder')[0] * 2, cx: hc[0], top: hair2, cz: hc[2], w: Math.max(0.15, capW * (HS.scale || 1) + 0.01), d: capD * (HS.scale || 1) + 0.02, eye: (el[1] + J('l-lowerlid')[1]) / 2 + 0.004, front: el[2] + 0.003, bot: lips[1] - 0.05 };
  return { geo, zn, pos, nrm, uv, idx0: lodIdx(0), head, hl: [hcz, eyeY, lipY], shoeH };
}

// ---------- painting: the clothes, face and hair, drawn straight into the texture (UV space) ----------
const HUM_VS = `attribute float aZone; varying vec3 vP; varying vec3 vN; varying float vZ; varying vec2 vUv; uniform vec2 uOff;
void main() { vP = position; vN = normal; vZ = aZone; vUv = uv; gl_Position = vec4(uv * 2.0 - 1.0 + uOff, 0.0, 1.0); }`;
const HUM_FS = `precision highp float;
varying vec3 vP; varying vec3 vN; varying float vZ; varying vec2 vUv;
uniform float uMode, uTop, uTopPat, uBot, uBotPat, uSock, uShoe, uBeard, uBra, uSl, uPl;
uniform vec3 uSkin, uLip, uHair, uBrow, uIris, uTopC, uTopC2, uBotC, uBotC2, uSockC, uShoeC, uShoeC2, uUnder, uBeardC;
uniform vec3 jPel, jNeck, jSh, jEl, jWr, jHip, jKnee, jAnk, jEye, jLips, jChest;
uniform vec4 rHair, rEye, rSkirt, rFace, rShoe; uniform float uShoeH;
uniform sampler2D tMask; uniform float uHairOn, uAcc; uniform vec3 uHL, uAccC;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03) * 0.25 + noise(p * 4.01) * 0.125 + noise(p * 8.0) * 0.0625; }
bool inR(vec2 u, vec4 r) { return u.x >= r.x && u.y >= r.y && u.x <= r.z && u.y <= r.w; }
vec2 locR(vec2 u, vec4 r) { return (u - r.xy) / (r.zw - r.xy); }
float segT(vec3 p, vec3 a, vec3 b) { vec3 d = b - a; return dot(p - a, d) / dot(d, d); }
bool near(float a, float b, float w) { return abs(a - b) < w; }
// how low the hair comes on the head (as humGeoBuild cuts the scalp cap): uHL = (head centre z, eye height, lip height)
float hairline(vec3 p) { float a = atan(abs(p.x), uHL.x - p.z), y = uHL.z + 0.01; y += (uHL.y + 0.032 - y) * smoothstep(0.95, 1.4, a); y += (uHL.y - 0.012 - y) * smoothstep(1.72, 1.92, a); return y + (uHL.y + 0.062 - y) * smoothstep(2.02, 2.4, a); }
// a cloth pattern from where on the body it is
vec3 pat(vec3 c, vec3 c2, float k, vec3 p) {
  if (k < 0.5) return c;
  if (k < 1.5) return mod(floor(p.y * 30.0), 2.0) < 1.0 ? c : c2;
  if (k < 2.5) { float a = step(0.55, fract(p.y * 11.0)), b = step(0.55, fract((p.x + p.z) * 11.0)), l = step(0.93, fract(p.y * 11.0 + 0.3)) + step(0.93, fract((p.x + p.z) * 11.0 + 0.3)); return mix(mix(c, c2, (a + b) * 0.3), vec3(0.95), min(l, 1.0) * 0.25); }
  if (k < 3.5) { float n = fbm(vec2(p.x + p.z * 0.7, p.y) * 9.0); return n < 0.45 ? c : n < 0.56 ? c2 : mix(c, vec3(0.08), 0.65); }
  if (k < 4.5) { vec2 q = vec2(p.x + p.z, p.y) * 26.0; float n = noise(q), m = noise(q * 0.5 + 7.0); return n > 0.72 ? c2 : (m > 0.74 ? mix(c2, vec3(1.0), 0.6) : c); }
  return c;
}
vec3 cloth(vec3 c, vec3 p) { return c * (0.9 + 0.14 * noise(p.xy * 420.0 + p.z * 300.0) + 0.06 * (fbm(vec2(p.x + p.z, p.y) * 18.0) - 0.5)); }
void main() {
  vec3 col; float isCloth = 0.0, isSkin = 0.0;
  if (vZ < -0.5) {   // the corners: hair, the iris, the skirt
    vec2 u = vUv;
    if (inR(u, rHair)) { vec2 q = locR(u, rHair); col = uHair * (0.62 + 0.55 * noise(vec2(q.x * 220.0, q.y * 7.0)) + 0.12 * noise(vec2(q.x * 30.0, q.y * 3.0))); }
    else if (inR(u, rEye)) { vec2 q = locR(u, rEye) - 0.5; float r = length(q); col = r < 0.085 ? vec3(0.02) : r < 0.2 ? uIris * (0.7 + 0.6 * noise(vec2(atan(q.y, q.x) * 7.0, r * 30.0))) : vec3(0.9, 0.88, 0.85); if (r > 0.18 && r < 0.215) col *= 0.45; }
    else if (inR(u, rShoe)) {   // shoes: x 0..0.5 round the foot, 0.5..1 round the shaft; y up from the sole
      vec2 q = (locR(u, rShoe) - 0.02) / 0.96; float y = q.y * uShoeH, st = uShoe; bool shaft = q.x > 0.5;
      col = uShoeC;
      if (y < 0.021) col = st > 4.5 || st < 1.5 ? vec3(0.92) : uShoeC2 * 0.85 + 0.04;   // the sole: white on sneakers and high-tops
      else if (st < 1.5 && !shaft && near(y, 0.042, 0.009) && abs(q.x - 0.25) > 0.09) col = uShoeC2;   // the sneaker's stripe
      else if (st < 1.5 && !shaft && abs(q.x - 0.25) < 0.03 && y > 0.045 && fract(q.y * 26.0) < 0.5) col = mix(uShoeC, vec3(0.95), 0.7);   // laces
      else if (st > 4.5 && y > uShoeH - 0.03) col = uShoeC2;   // the high-top's collar
      else if (st > 1.5 && st < 2.5 && near(y, 0.027, 0.0025)) col *= 0.55;   // the boot's welt
      col *= 0.92 + 0.1 * noise(q * vec2(300.0, 120.0));
    }
    else if (inR(u, rSkirt)) { vec2 q = locR(u, rSkirt); col = cloth(pat(uBotC, uBotC2, uBotPat, vec3(q.x * 1.6, q.y * 0.45, 0.0)), vec3(q, 0.0)) * (0.86 + 0.14 * sin(q.x * 110.0)); isCloth = 1.0; }
    else discard;
    gl_FragColor = vec4(uMode > 0.5 ? vec3(isCloth, 0.0, 0.0) : col, 1.0); return;
  }
  if (inR(vUv, rHair) || inR(vUv, rEye) || inR(vUv, rSkirt) || inR(vUv, rShoe)) discard;   // (painted by the corner pass)
  vec3 p = vP, m = vec3(abs(p.x), p.y, p.z);   // m: mirrored onto the left side
  float z = floor(vZ + 0.5);
  col = uSkin * (0.95 + 0.08 * noise(p.xy * 260.0 + p.z * 90.0)); isSkin = 1.0;
  float waist = jPel.y + 0.075, front = step(0.0, vN.z);
  bool cov = false; vec3 cc = uTopC, cc2 = uTopC2; float cpat = uTopPat;
  if (z > 9.5) { col = uHair * (0.7 + 0.5 * noise(vec2(atan(p.x, p.z) * 40.0, p.y * 30.0))); isSkin = 0.0; }
  else if (z < 0.5 || z > 0.5 && z < 1.5) {
    if (z > 0.5) {   // neck: hoodies and suits come up it
      if ((uTop > 3.5 && uTop < 4.5 && p.z < jNeck.z + 0.01 && p.y < jNeck.y + 0.03) || (uTop > 7.5 && uTop < 8.5 && p.y < jNeck.y - 0.005)) cov = true;
    } else if (p.y < waist) {   // below the belt: the bottoms (at least undies)
      bool bik = uBot > 8.5 && uBot < 9.5, brief = uBot < 0.5 || bik;
      bool under = !brief || (p.y < jPel.y + (bik ? -0.02 : 0.02) || p.y < jPel.y + 0.05 && front < 0.5);
      if (uTop > 10.5 && uTop < 12.5) { cov = true; cc = uTopC; cc2 = uTopC2; cpat = uTopPat; }   // swimsuit / dress
      else if (under) { cov = true; cc = brief ? (bik ? uBotC : uUnder) : uBotC; cc2 = uBotC2; cpat = uBotPat; if (!brief && near(p.y, waist - 0.012, 0.012) && uBot > 2.5 && uBot < 4.5) cc = vec3(0.12, 0.09, 0.07); }
    } else {   // the top
      float t = uTop; bool bra = false;
      cov = t > 0.5;
      float scoop = t > 1.5 && t < 2.5 ? 0.11 : t > 9.5 && t < 11.5 ? 0.09 : t > 7.5 && t < 8.5 ? 0.0 : 0.045, nw = t > 1.5 && t < 2.5 ? 0.075 : 0.065;
      if (cov && front > 0.5 && m.x < nw && p.y > jSh.y + 0.02 - scoop * (1.0 - (m.x / nw) * (m.x / nw))) cov = false;
      if (t > 1.5 && t < 2.5 && m.x > jSh.x - 0.05 && p.y > jSh.y - 0.13) cov = false;   // singlet armholes
      if (t > 8.5 && t < 9.5 && p.y < waist + 0.14) cov = false;   // crop top
      if (t > 9.5 && t < 10.5 || (t < 0.5 && uBra > 0.5)) {   // bikini top / bra
        vec2 d = vec2(m.x - jChest.x, p.y - jChest.y); bool cup = length(d * vec2(1.0, 1.2)) < 0.062 && p.z > jChest.z - 0.04;
        bool band = near(p.y, jChest.y - 0.055, 0.012) && p.z < jChest.z, strap = near(m.x, jChest.x + 0.005, 0.009) && p.y > jChest.y && p.y < jSh.y + 0.05;
        cov = cup || band || strap; bra = t < 0.5;
      }
      if (cov && bra) { cc = uUnder; cpat = 0.0; }
      else if (cov) {
        cc = pat(uTopC, uTopC2, uTopPat, p); cpat = 0.0;
        if (uTopPat > 4.5 && front > 0.5 && length(vec2(p.x, p.y - (jSh.y - 0.13))) < 0.045) cc = uTopC2;   // a logo on the chest
        if (t > 3.5 && t < 4.5) { if (front > 0.5 && p.y < waist + 0.13 && p.y > waist + 0.02 && m.x < 0.1) cc *= 0.82; if (front > 0.5 && near(m.x, 0.025, 0.003) && p.y > jSh.y - 0.12) cc = uTopC2; }   // hoodie pocket, strings
        if (t > 4.5 && t < 5.5 && front > 0.5) { if (m.x < 0.006) cc *= 0.8; if (m.x < 0.004 && fract(p.y * 16.0) < 0.2) cc = vec3(0.9); }   // shirt buttons
        if (t > 5.5 && t < 6.5 && front > 0.5 && p.y > jSh.y - 0.06 && m.x < 0.06) cc *= 0.88;   // polo placket
        if (t > 6.5 && t < 7.5 && front > 0.5 && m.x < 0.05) cc = pat(uTopC2, uTopC2 * 0.8, 0.0, p);   // open jacket: the tee underneath
        if (t > 7.5 && t < 8.5 && front > 0.5) { float w = 0.012 + (jSh.y - p.y) * 0.11; if (m.x < 0.05 - (jSh.y - p.y) * 0.08 && p.y > waist + 0.12) cc = vec3(0.95); if (m.x < max(w, 0.006) && p.y > waist + 0.1) cc = uTopC2; }   // suit: shirt and tie
        if (t > 13.5 && t < 14.5) { if (near(p.y, waist + 0.1, 0.012) || near(p.y, waist + 0.06, 0.012) || (near(m.x, 0.075, 0.012) && p.y > waist + 0.1)) cc = vec3(0.86, 0.87, 0.85); }   // hi-vis tape
        if (t > 14.5) {   // police: epaulettes, pockets, the badge
          if (m.x > jSh.x - 0.07 && p.y > jSh.y - 0.015) cc = vec3(0.09, 0.12, 0.2);
          if (front > 0.5 && near(m.x, 0.075, 0.035) && near(p.y, jSh.y - 0.11, 0.004)) cc *= 0.7;
          if (front > 0.5 && p.x > 0.0 && length(vec2(p.x - 0.075, p.y - (jSh.y - 0.075))) < 0.012) cc = vec3(0.85, 0.7, 0.3);
        }
      }
    }
  } else if (z > 2.5 && z < 5.5) {   // arms: sleeves to the shirt's length
    float t = segT(m, jSh, jWr);
    if (z < 4.5 && t < uSl) { cov = true; cc = pat(uTopC, uTopC2, uTopPat, p); cpat = 0.0; if (uSl > 0.9 && t > uSl - 0.045) cc *= 0.82; if (uTop > 14.5 && z < 3.5 && near(t, 0.12, 0.035) && p.z > 0.0) cc = vec3(0.1, 0.13, 0.3); }
  } else if (z > 5.5 && z < 8.5) {   // legs: trousers, socks, shoes
    float t = segT(m, jHip, jAnk);
    if (t < uPl) { cov = true; cc = uBotC; cc2 = uBotC2; cpat = uBotPat;
      if (uBot > 2.5 && uBot < 3.5) cc = uBotC * (0.82 + 0.3 * noise(vec2((p.x + p.y) * 900.0, (p.x - p.y) * 60.0)));   // denim
      if (uBot > 4.5 && uBot < 5.5 && vN.x * sign(p.x) > 0.75 && fract(p.z * 220.0) < 0.5) cc = uBotC2;   // track stripes
      if (uBot > 5.5 && uBot < 6.5 && vN.x * sign(p.x) > 0.6 && near(t, 0.45, 0.07)) cc *= 0.8;   // cargo pockets
      if (uBot < 0.5 || uBot > 8.5 && uBot < 9.5) cc = uBot < 0.5 ? uUnder : uBotC;
    }
    if (!cov && z > 6.5) {
      float st = uShoe; bool foot = z > 7.5, side = vN.x * sign(p.x) > 0.6;
      bool shoe = (st > 0.5 && st < 3.5 && foot) || (st > 1.5 && st < 2.5 && t > 0.82) || (st > 4.5 && (foot || t > 0.88));
      if (shoe) {
        cov = true; cc = uShoeC; cpat = 0.0;
        if (p.y < 0.026) cc = st > 4.5 ? vec3(0.92) : uShoeC2 * 0.85 + 0.08;   // the sole
        if (st < 1.5 && side && near(p.y, 0.045, 0.012)) cc = uShoeC2;   // a stripe on the sneakers
        if (st > 4.5 && near(t, 0.9, 0.012)) cc = uShoeC2;
      } else if (uSock > 0.0 && (foot || t > 1.0 - uSock) && !(st > 3.5 && st < 4.5 && foot)) { cov = true; cc = uSockC; cpat = 0.0; }
      if (st > 3.5 && st < 4.5 && foot) {   // thongs: a sole and a strap
        if (p.y < 0.012) { cov = true; cc = uShoeC2; cpat = 0.0; }
        else if (near(m.x - jAnk.x, 0.0, 0.006) && p.z > jAnk.z + 0.07 && p.y < 0.045) { cov = true; cc = uShoeC; cpat = 0.0; }
      }
    }
  } else if (z > 8.5) { col = vec3(0.92); isSkin = 0.0; }
  if (cov) { col = cloth(pat(cc, cc2, cpat, p), p); isCloth = 1.0; isSkin = 0.0; }
  if (mod(uAcc, 2.0) > 0.5 && z < 1.5) {   // a chain round the neck, hanging low in front
    float yc = front > 0.5 ? jNeck.y - 0.085 + 14.0 * m.x * m.x : jNeck.y - 0.02, lk = step(0.5, fract((p.x + p.z) * 260.0));
    if (abs(p.y - yc) < 0.0032 && m.x < 0.085) { col = uAccC * (0.75 + 0.45 * lk); isSkin = 0.0; isCloth = 0.0; }
  }
  if (mod(floor(uAcc / 2.0), 2.0) > 0.5 && z > 3.5 && z < 4.5 && p.x > 0.0) {   // a watch on the left wrist
    float t = segT(m, jSh, jWr);
    if (t > 0.935 && t < 0.975) { col = vec3(0.1); if (vN.z > 0.35 && t > 0.94 && t < 0.97) col = uAccC; isSkin = 0.0; isCloth = 0.0; }
  }
  else if (z > 1.5 && z < 2.5) {   // the face: lips, lids, brows, beard
    vec4 fm = inR(vUv, rFace) ? texture2D(tMask, locR(vUv, rFace)) : vec4(0.0);
    col = mix(col, uLip, smoothstep(0.15, 0.7, fm.r) * 0.85);
    col *= 1.0 - smoothstep(0.3, 0.9, fm.g) * 0.25;
    vec3 e = m - jEye; float bx = e.x / 0.03, arc = 0.017 + 0.005 * (1.0 - bx * bx);
    float bw = 0.0034 * (1.0 - 0.5 * max(bx, 0.0)), bk = (bx > -0.9 && bx < 1.15 && p.z > jEye.z - 0.03 && vN.z > 0.3) ? 1.0 - smoothstep(bw * 0.5, bw, abs(e.y - arc)) : 0.0;
    if (bk > 0.0) { col = mix(col, uBrow, 0.8 * bk); isSkin *= 1.0 - bk; }
    vec3 l = p - jLips; float bd = 0.0;
    bool jaw = p.y < jLips.y + 0.03 && p.y > jLips.y - 0.085 && p.z > jLips.z - 0.11 + max(0.0, jLips.y - 0.03 - p.y) * 0.2 && m.x < 0.075;
    bool cheek = m.x > 0.045 && p.y < jEye.y - 0.025 && p.y > jLips.y - 0.04 && p.z > jLips.z - 0.12;
    bool mo = m.x < 0.03 && l.y > 0.004 && l.y < 0.019 && p.z > jLips.z - 0.025;
    bool gt = m.x < 0.022 && l.y < -0.008 && l.y > -0.055 && p.z > jLips.z - 0.05;
    if (uBeard > 0.5 && uBeard < 1.5 && (jaw || cheek || mo)) bd = 0.2 * (0.6 + 0.8 * noise(p.xy * 900.0));
    if (uBeard > 1.5 && uBeard < 2.5 && mo) bd = 0.92;
    if (uBeard > 2.5 && uBeard < 3.5 && (mo || gt)) bd = 0.92;
    if (uBeard > 3.5 && uBeard < 4.5 && (jaw || cheek || mo)) bd = 0.93;
    if (uBeard > 4.5 && (jaw || cheek) && !(m.x < 0.05 && p.y > jLips.y - 0.035)) bd = 0.9;
    bd *= 1.0 - smoothstep(0.2, 0.6, fm.r);
    if (bd > 0.0) { col = mix(col, uBeardC * (0.7 + 0.5 * noise(p.xy * 700.0)), bd); isSkin *= 1.0 - bd; }
    float hk = uHairOn * smoothstep(-0.005, 0.001, p.y - hairline(p));   // the hair on the scalp under the cap's ragged edge
    if (hk > 0.0) { col = mix(col, uHair * (0.62 + 0.4 * noise(vec2(atan(p.x, p.z - uHL.x) * 60.0, p.y * 40.0))), hk * 0.92); isSkin *= 1.0 - hk; }
  }
  gl_FragColor = vec4(uMode > 0.5 ? vec3(isCloth, isSkin, 0.0) : col, 1.0);
}`;
const HUM_TOPN = { none: 0, tee: 1, tank: 2, longsleeve: 3, hoodie: 4, shirt: 5, polo: 6, jacket: 7, suit: 8, crop: 9, bikini: 10, swimsuit: 11, dress: 12, hivis: 14, police: 15 };
const HUM_BOTN = { briefs: 0, shorts: 1, boardies: 2, jeans: 3, trousers: 4, trackies: 5, cargo: 6, leggings: 7, skirt: 8, bikini: 9, police: 10 };
const HUM_SHOEN = { none: 0, sneakers: 1, boots: 2, dress: 3, thongs: 4, hightops: 5 };
const HUM_BEARDN = { none: 0, stubble: 1, moustache: 2, goatee: 3, full: 4, chinstrap: 5 };
const _humC = new THREE.Color(), hsrgb = h => { _humC.set(h); return new THREE.Vector3(_humC.r, _humC.g, _humC.b); };
function humBake(L, P, G, size, mode) {
  const R = HUM.rects, J = n => new THREE.Vector3(...humJ(P, n)), j = (n, k) => { const v = J(n); v.x = Math.abs(v.x); return v; };
  const ch = j('l-shoulder'), chest = new THREE.Vector3(ch.x * 0.55, ch.y - 0.15, J('l-clavicle').z + 0.07);
  const swim = L.top === 'swimsuit' || L.top === 'dress', topC = L.topCol, sk = L.skin;
  const lip = L.lips || ('#' + _humC.set(sk).lerp(new THREE.Color('#b0545a'), 0.45).getHexString());
  const U = {
    uMode: { value: mode }, uOff: { value: new THREE.Vector2() },
    uTop: { value: HUM_TOPN[L.top] || 0 }, uTopPat: { value: HUM_PATS.indexOf(L.topPat) }, uBot: { value: swim && L.top === 'swimsuit' ? 9 : HUM_BOTN[L.bot] || 0 }, uBotPat: { value: HUM_PATS.indexOf(L.botPat) },
    uSock: { value: (HUM_SOCKS[L.socks] || HUM_SOCKS.none).len }, uShoe: { value: HUM_SHOEN[L.shoes] || 0 }, uBeard: { value: HUM_BEARDN[L.beard] || 0 },
    uBra: { value: L.body.g < 0.5 || L.body.chest > 0.35 ? 1 : 0 }, uSl: { value: (HUM_TOPS[L.top] || HUM_TOPS.none).sl }, uPl: { value: L.top === 'dress' || L.top === 'swimsuit' ? 0.02 : (HUM_BOTS[L.bot] || HUM_BOTS.briefs).pl },
    uSkin: { value: hsrgb(sk) }, uLip: { value: hsrgb(lip) }, uHair: { value: hsrgb(L.hairCol) }, uBrow: { value: hsrgb(L.hair === 'bald' && !L.browCol ? L.beardCol : L.browCol || L.hairCol).multiplyScalar(0.85) },
    uIris: { value: hsrgb(L.eyes) }, uTopC: { value: hsrgb(topC) }, uTopC2: { value: hsrgb(L.topCol2) }, uBotC: { value: hsrgb(L.top === 'dress' ? topC : L.top === 'swimsuit' ? topC : L.botCol) },
    uBotC2: { value: hsrgb(L.top === 'dress' ? L.topCol2 : L.botCol2) }, uSockC: { value: hsrgb(L.sockCol) }, uShoeC: { value: hsrgb(L.shoeCol) }, uShoeC2: { value: hsrgb(L.shoeCol2) },
    uUnder: { value: hsrgb(L.top === 'swimsuit' ? topC : L.under) }, uBeardC: { value: hsrgb(L.beardCol || L.hairCol) },
    jPel: { value: J('pelvis') }, jNeck: { value: J('neck') }, jSh: { value: j('l-shoulder') }, jEl: { value: j('l-elbow') }, jWr: { value: j('l-hand') }, jHip: { value: j('l-upper-leg') },
    jKnee: { value: j('l-knee') }, jAnk: { value: j('l-ankle') }, jEye: { value: j('l-eye') }, jLips: { value: J('lips') }, jChest: { value: chest },
    rHair: { value: new THREE.Vector4(...R.hair) }, rEye: { value: new THREE.Vector4(...R.eye) }, rSkirt: { value: new THREE.Vector4(...R.skirt) }, rFace: { value: new THREE.Vector4(...HUM.faceRect) }, rShoe: { value: new THREE.Vector4(...HUM_SHOE_RECT) }, uShoeH: { value: G.shoeH },
    tMask: { value: HUM.maskTex }, uHairOn: { value: L.hair === 'bald' ? 0 : 1 }, uAcc: { value: (L.acc || []).reduce((m, a) => m | ((HUM_ACCS[a] || {}).paint || 0), 0) }, uAccC: { value: hsrgb(L.accCol || '#d8b24a') }, uHL: { value: new THREE.Vector3(...G.hl) }
  };
  U.jEye.value.y = (humJ(P, 'l-upperlid')[1] + humJ(P, 'l-lowerlid')[1]) / 2; U.jEye.value.z = humJ(P, 'l-upperlid')[2];
  if (L.top === 'swimsuit') { U.uTop.value = 11; }
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: HUM_VS, fragmentShader: HUM_FS, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const g = new THREE.BufferGeometry();
  {   // one zone per triangle (a blend of two zones across a triangle would be some third part)
    const I = G.idx0, n = I.length, bp = new Float32Array(n * 3), bn = new Float32Array(n * 3), bu = new Float32Array(n * 2), bz = new Float32Array(n);
    for (let t = 0; t < n; t += 3) {
      const a = G.zn[I[t]], b = G.zn[I[t + 1]], c = G.zn[I[t + 2]], z = a === b || a === c ? a : b === c ? b : Math.min(a, b, c);
      for (let k = t; k < t + 3; k++) { const v = I[k]; for (let e = 0; e < 3; e++) { bp[k * 3 + e] = G.pos[v * 3 + e]; bn[k * 3 + e] = G.nrm[v * 3 + e]; } bu[k * 2] = G.uv[v * 2]; bu[k * 2 + 1] = G.uv[v * 2 + 1]; bz[k] = z; }
    }
    g.setAttribute('position', new THREE.BufferAttribute(bp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(bn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(bu, 2)); g.setAttribute('aZone', new THREE.BufferAttribute(bz, 1));
  }
  const q = new THREE.BufferGeometry();   // the whole texture, for the corners
  q.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
  q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); q.setAttribute('aZone', new THREE.Float32BufferAttribute([-1, -1, -1, -1], 1)); q.setIndex([0, 1, 2, 0, 2, 3]);
  const sc = new THREE.Scene(), mb = new THREE.Mesh(g, mat), mq = new THREE.Mesh(q, mat); mb.frustumCulled = mq.frustumCulled = false;
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, stencilBuffer: false });
  rt.texture.encoding = mode ? THREE.LinearEncoding : THREE.sRGBEncoding; rt.texture.minFilter = THREE.LinearMipmapLinearFilter; rt.texture.generateMipmaps = true; rt.texture.anisotropy = 4;
  const prev = renderer.getRenderTarget(), ac = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), cam = new THREE.Camera();
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.autoClear = false;
  sc.add(mb);
  const px = 2 / size;   // spill each triangle a few texels out, so filtering never reaches the black around it
  for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, 2], [-2, 2], [2, -2], [-1, 0], [1, 0], [0, -1], [0, 1], [0, 0]]) { U.uOff.value.set(dx * px, dy * px); renderer.render(sc, cam); }
  U.uOff.value.set(0, 0); sc.remove(mb); sc.add(mq); renderer.render(sc, cam);
  renderer.setRenderTarget(prev); renderer.autoClear = ac; renderer.setClearColor(cc, ca);
  g.dispose(); q.dispose(); mat.dispose();
  rt.texture.humRT = rt;
  return rt.texture;
}

// ---------- a look becomes a real-people model ----------
function humMake(name, L, size, withMask) {
  L = humLook(L);
  const P = humShape(L.body), N = humNormals(P), G = humGeoBuild(P, N, L), B = humBind(P);
  const map = humBake(L, P, G, size, 0), mask = withMask ? humBake(L, P, G, 256, 1) : PSK_BLACK;
  return { name, h: B.h, geo: G.geo, bind: pskBind(B), map, mask, head: G.head, human: true, look: L };
}
function humAdd(name, L, size, withMask) { const M = humMake(name, L, size, withMask); PSK.models.push(M); return PSK.models.length - 1; }
// the player changed their look: new mesh and texture for the same model, in every family that draws it
function humReplace(mi, L) {
  const old = PSK.models[mi], M = humMake(old.name, L, 1024, false);
  PSK.models[mi] = M;
  for (const F of PSK.fams) { const sets = F.sets[mi]; if (!sets) continue; sets.forEach((S, l) => pskSetGeo(S, M.geo[l], M.map)); }
  for (const g of old.geo) g.dispose(); if (old.map && old.map.humRT) old.map.humRT.dispose();
  return M;
}

// ---------- the people made from it: police and beachgoers ----------
const HUM_NPC = {
  cops: [
    { body: { g: 1, mu: 0.62, wt: 0.55, face: 'square', faceAmt: 0.4 }, hair: 'crew', hairCol: '#1b1410', beard: 'none', skin: '#c68863', top: 'police', topCol: '#8fb3dc', topCol2: '#1b2440', bot: 'police', botCol: '#1b2440', socks: 'crew', sockCol: '#111', shoes: 'boots', shoeCol: '#121316', shoeCol2: '#0b0b0c' },
    { body: { g: 0, mu: 0.5, wt: 0.42, chest: -0.2 }, hair: 'bun', hairCol: '#2a1d16', beard: 'none', skin: '#e0ac83', top: 'police', topCol: '#8fb3dc', topCol2: '#1b2440', bot: 'police', botCol: '#1b2440', socks: 'crew', sockCol: '#111', shoes: 'boots', shoeCol: '#121316', shoeCol2: '#0b0b0c' }
  ],
  beach: [
    { body: { g: 1, mu: 0.6, wt: 0.42 }, hair: 'crew', hairCol: '#d9b45a', beard: 'none', skin: '#e0ac83', top: 'none', bot: 'boardies', botCol: '#ff6a13', botCol2: '#f5d76e', botPat: 'floral', socks: 'none', shoes: 'thongs', shoeCol: '#1f4fd1', shoeCol2: '#202226' },
    { body: { g: 1, mu: 0.35, wt: 0.8, belly: 0.4 }, hair: 'bald', beard: 'stubble', beardCol: '#5a4632', skin: '#ecc2a2', top: 'none', bot: 'boardies', botCol: '#1f4fd1', botCol2: '#f2f2f2', botPat: 'stripes', socks: 'none', shoes: 'thongs', shoeCol: '#202226', shoeCol2: '#3a3d42' },
    { body: { g: 0, mu: 0.45, wt: 0.4, chest: 0.2 }, hair: 'long', hairCol: '#d9b45a', beard: 'none', skin: '#e0ac83', top: 'bikini', topCol: '#e85a9b', topCol2: '#f2f2f2', bot: 'bikini', botCol: '#e85a9b', socks: 'none', shoes: 'thongs', shoeCol: '#e85a9b', shoeCol2: '#f2f2f2' },
    { body: { g: 0, mu: 0.4, wt: 0.62, chest: 0.3, butt: 0.3 }, hair: 'ponytail', hairCol: '#2a1d16', beard: 'none', skin: '#a86f4b', top: 'swimsuit', topCol: '#0fb5c9', topCol2: '#f2f2f2', topPat: 'plain', bot: 'bikini', botCol: '#0fb5c9', socks: 'none', shoes: 'none' },
    { body: { g: 1, mu: 0.5, wt: 0.5 }, hair: 'curly', hairCol: '#0f0d0c', beard: 'goatee', beardCol: '#0f0d0c', skin: '#6e4530', top: 'tank', topCol: '#f2f2f2', topCol2: '#1f4fd1', bot: 'boardies', botCol: '#1e8a4c', botCol2: '#0b0b0c', botPat: 'camo', socks: 'none', shoes: 'thongs', shoeCol: '#121316', shoeCol2: '#3a3d42' }
  ]
};
// made once at start (initPeds); each is one more model in the street family
function humNpcInit() {
  if (!HUM.ok || HUM.cops.length) return;
  for (const L of HUM_NPC.cops) HUM.cops.push(humAdd('cop', L, 512, true));
  for (const L of HUM_NPC.beach) HUM.beach.push(humAdd('beach', L, 512, true));
}

// ---------- the player ----------
function heroModelInit() {
  HERO.look = humLook(store.get('havoc_look', null)); heroLookColors();
  if (HUM.ok && HUM.hero < 0) HUM.hero = humAdd('hero', HERO.look, 1024, false);
}
const heroReal = () => HUM.hero >= 0 && settings.people !== 'simple';
// hats, glasses and the rest, as worn gear (50s-pedskin.js)
function humGear(L) {
  const g = [];
  if (L.hat && L.hat !== 'none') g.push({ id: L.hat, col: L.hatCol });
  if (L.glasses && L.glasses !== 'none') g.push({ id: L.glasses });
  for (const a of L.acc || []) if (!(HUM_ACCS[a] || {}).paint) g.push({ id: a, col: a === 'backpack' ? L.bagCol || '#2a3550' : L.accCol || '#d8b24a' });   // (the chain and watch are painted on)
  return g.length ? g : null;
}
function heroDress(p) {
  if (!p || !heroReal()) return;
  const L = HERO.look; pskFit(p, HUM.hero, L.body.ht || 1); p.skin = PED.skin; hidePed(p);
  p.hue = 0; p.shade = 1; p.tone = 0; p.gear = humGear(L);
}
// the blocky look and the bike rider follow the real one
function heroLookColors() {
  const L = HERO.look, T = HUM_TOPS[L.top] || {};
  Object.assign(HERO_LOOK, { skin: L.skin, hair: L.hair === 'bald' ? L.skin : L.hairCol, shirt: L.top === 'none' || T.sl < 0 && L.top !== 'tank' ? L.skin : L.topCol, pants: L.bot === 'briefs' ? L.under : L.botCol });
}
// a new look for the player (bought, or a disguise): rebuild the body; keep it unless it's only for now
function heroLookSet(L, keep) {
  HERO.look = humLook(L); heroLookColors();
  if (keep) store.set('havoc_look', HERO.look);
  if (HUM.hero >= 0) humReplace(HUM.hero, HERO.look);
  const p = HERO.p; if (p && p.active) { pedColors(p, HERO_LOOK); heroDress(p); }
  if (G.player && G.player.bike) { setRiderLook(G.player.model, Object.assign({ helmet: '#121316' }, HERO_LOOK)); G.player.rp = null; }
}
