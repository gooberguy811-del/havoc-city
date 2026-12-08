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
// fit: d, how far off the body; loose, how much looser than skin-tight; slope, how straight the cloth hangs (small: straight down);
// hem, the hem's height from the waist; sl / pl, sleeve and leg length (0..1 down the arm or leg); cuff and gather pull cuffs and hems in;
// fab, the fabric (painted, 50h-human.js): 0 jersey 1 rib knit 2 denim 3 cotton 4 leather 5 nylon 6 fleece 7 wool 8 hi-vis
const HUM_TOPS = {
  none: { name: 'No top', sl: -1 },
  tee: { name: 'T-shirt', price: 40, sl: 0.3, hem: -0.08, neck: 'crew', d: 0.005, loose: 0.01, slope: 0.3, flare: 0.014, fab: 0 },
  vneck: { name: 'V-neck tee', price: 45, sl: 0.29, hem: -0.08, neck: 'v', d: 0.005, loose: 0.009, slope: 0.32, flare: 0.012, fab: 0 },
  tank: { name: 'Singlet', price: 30, sl: -1, hem: -0.07, neck: 'scoop', arm: 'tank', d: 0.004, loose: 0.005, slope: 0.6, fab: 1 },
  longsleeve: { name: 'Long-sleeve top', price: 55, sl: 0.97, hem: -0.08, neck: 'crew', d: 0.005, loose: 0.008, slope: 0.35, cuff: 0.6, fab: 0 },
  sweater: { name: 'Knit jumper', price: 95, sl: 0.97, hem: -0.07, neck: 'crew', d: 0.009, loose: 0.016, slope: 0.22, cuff: 0.85, gather: 0.75, rib: 1, fab: 1 },
  turtleneck: { name: 'Turtleneck', price: 85, sl: 0.97, hem: -0.08, neck: 'turtle', d: 0.006, loose: 0.009, slope: 0.35, cuff: 0.7, rib: 1, fab: 1 },
  hoodie: { name: 'Hoodie', price: 90, sl: 0.97, hem: -0.08, neck: 'crew', d: 0.01, loose: 0.02, slope: 0.2, cuff: 0.85, gather: 0.6, rib: 1, hood: 1, fab: 6 },
  shirt: { name: 'Button-up shirt', price: 80, sl: 0.97, hem: -0.11, neck: 'collar', collar: 'shirt', d: 0.006, loose: 0.013, slope: 0.28, cuff: 0.45, fab: 3 },
  shirttie: { name: 'Shirt and tie', price: 140, sl: 0.97, hem: -0.06, tuck: 1, neck: 'shut', collar: 'shirt', tie: 1, d: 0.005, loose: 0.009, slope: 0.45, cuff: 0.5, fab: 3 },
  polo: { name: 'Polo', price: 60, sl: 0.27, hem: -0.08, neck: 'collar', collar: 'polo', d: 0.006, loose: 0.01, slope: 0.33, flare: 0.01, fab: 0 },
  crop: { name: 'Crop top', price: 45, sl: 0.22, hem: 0.14, neck: 'crew', d: 0.004, loose: 0.004, slope: 0.6, flare: 0.008, fab: 0 },
  bikini: { name: 'Bikini top', price: 50, sl: -1 }, swimsuit: { name: 'One-piece swimsuit', price: 70, sl: -1 },
  dress: { name: 'Dress', price: 160, sl: 0.12, hem: -0.13, neck: 'scoop', d: 0.004, loose: 0.005, slope: 0.6, flare: 0.006, fab: 3 },
  hivis: { name: 'Hi-vis work shirt', price: 70, sl: 0.33, hem: -0.09, neck: 'collar', collar: 'shirt', d: 0.006, loose: 0.013, slope: 0.3, flare: 0.012, fab: 3 },
  police: { name: 'Police shirt', sl: 0.35, hem: -0.05, tuck: 1, neck: 'collar', collar: 'shirt', d: 0.006, loose: 0.01, slope: 0.45, flare: 0.01, fab: 3 }
};
const HUM_BOTS = {
  briefs: { name: 'Undies', pl: 0.07 },
  shorts: { name: 'Shorts', price: 45, pl: 0.4, rise: 0, d: 0.006, loose: 0.012, flare: 0.02, fab: 3 },
  boardies: { name: 'Boardshorts', price: 60, pl: 0.52, rise: 0.005, d: 0.007, loose: 0.016, flare: 0.026, fab: 5 },
  jeans: { name: 'Jeans', price: 90, pl: 1.0, rise: 0, d: 0.006, loose: 0.014, slope: 0.1, fab: 2 },
  trousers: { name: 'Trousers', price: 110, pl: 1.0, rise: 0.005, d: 0.007, loose: 0.016, slope: 0.06, fab: 7 },
  trackies: { name: 'Trackpants', price: 55, pl: 1.0, rise: 0.01, d: 0.008, loose: 0.018, slope: 0.12, cuff: 0.8, fab: 6 },
  cargo: { name: 'Cargo pants', price: 85, pl: 1.0, rise: 0, d: 0.008, loose: 0.016, slope: 0.14, fab: 3 },
  leggings: { name: 'Leggings', price: 50, pl: 0.97, rise: 0.01, d: 0.0025, loose: 0, fab: 0 },
  skirt: { name: 'Skirt', price: 70, pl: 0.05, skirt: true },
  bikini: { name: 'Bikini bottoms', price: 40, pl: 0.03 },
  police: { name: 'Police trousers', pl: 1.0, rise: 0.005, d: 0.007, loose: 0.015, slope: 0.08, fab: 7 }
};
// worn over the top (open at the front, so the top shows): gap, how far the fronts hang apart; vY / vS, where the V of the neck
// starts below the shoulder and how fast it widens; btn, a blazer's button (from the waist), above and below which it opens
const HUM_OUTS = {
  none: { name: 'No jacket' },
  flannel: { name: 'Open flannel shirt', price: 70, sl: 0.97, hem: -0.12, gap: 0.07, vY: 0.12, vS: 0.4, d: 0.008, loose: 0.016, slope: 0.25, cuff: 0.4, collar: 'shirt', fab: 3, pat: 'check' },
  denim: { name: 'Denim jacket', price: 160, sl: 0.97, hem: -0.03, gap: 0.052, vY: 0.12, vS: 0.45, d: 0.009, loose: 0.014, slope: 0.3, cuff: 0.6, gather: 0.5, collar: 'shirt', fab: 2 },
  leather: { name: 'Leather jacket', price: 320, sl: 0.97, hem: -0.04, gap: 0.05, vY: 0.14, vS: 0.6, d: 0.009, loose: 0.012, slope: 0.35, cuff: 0.6, collar: 'wide', fab: 4 },
  bomber: { name: 'Bomber jacket', price: 180, sl: 0.97, hem: -0.03, gap: 0.042, vY: 0.07, vS: 0.4, d: 0.012, loose: 0.022, slope: 0.2, cuff: 0.9, gather: 0.9, collar: 'rib', rib: 1, fab: 5 },
  ziphoodie: { name: 'Zip hoodie', price: 110, sl: 0.97, hem: -0.08, gap: 0.04, vY: 0.06, vS: 0.4, d: 0.011, loose: 0.02, slope: 0.2, cuff: 0.85, gather: 0.6, hood: 1, rib: 1, fab: 6 },
  puffer: { name: 'Puffer vest', price: 140, sl: -1, arm: 'vest', hem: -0.06, shut: 1, d: 0.016, loose: 0.02, slope: 0.25, puff: 0.011, collar: 'stand', fab: 5 },
  blazer: { name: 'Blazer', price: 450, sl: 0.98, hem: -0.15, btn: 0.06, vS: 0.19, d: 0.008, loose: 0.011, slope: 0.35, cuff: 0.3, collar: 'lapel', fab: 7 },
  cardigan: { name: 'Cardigan', price: 90, sl: 0.97, hem: -0.12, gap: 0.055, vY: 0.2, vS: 0.5, d: 0.008, loose: 0.013, slope: 0.3, cuff: 0.75, gather: 0.4, rib: 1, fab: 1 },
  hivest: { name: 'Hi-vis vest', price: 50, sl: -1, arm: 'vest', hem: -0.08, gap: 0.06, vY: 0.12, vS: 0.4, d: 0.008, loose: 0.015, slope: 0.3, fab: 8 }
};
const HUM_SHOES = { none: { name: 'Barefoot' }, sneakers: { name: 'Sneakers', price: 120 }, boots: { name: 'Boots', price: 180 }, dress: { name: 'Dress shoes', price: 200 }, thongs: { name: 'Thongs', price: 15 }, hightops: { name: 'High-tops', price: 150 } };
const HUM_SOCKS = { none: { name: 'No socks', len: 0 }, ankle: { name: 'Ankle socks', len: 0.07, price: 8 }, crew: { name: 'Crew socks', len: 0.3, price: 10 }, knee: { name: 'Knee socks', len: 0.72, price: 14 } };
const HUM_PATS = ['plain', 'stripes', 'check', 'camo', 'floral', 'logo'];
const HUM_HAIR = {
  bald: { name: 'Shaved bald' }, buzz: { name: 'Buzz cut', off: 0.0015 }, crew: { name: 'Crew cut', off: 0.006 }, quiff: { name: 'Quiff', off: 0.006 },
  spiky: { name: 'Spiky', off: 0.006 }, mohawk: { name: 'Mohawk', off: 0.0012 }, curly: { name: 'Curly', scale: 1.12 }, afro: { name: 'Afro', scale: 1.34 },
  bob: { name: 'Bob', off: 0.006 }, long: { name: 'Long', off: 0.006 }, ponytail: { name: 'Ponytail', off: 0.004 }, bun: { name: 'Bun', off: 0.004 }, pigtails: { name: 'Pigtails', off: 0.004 },
  sidepart: { name: 'Side parting', off: 0.005 }, slick: { name: 'Slicked back', off: 0.004 }, messy: { name: 'Messy', off: 0.006 }, wavy: { name: 'Long waves', off: 0.006 }, dreads: { name: 'Dreadlocks', off: 0.006 }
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
const HUM_HAT_FLAT = ['quiff', 'spiky', 'mohawk', 'afro', 'curly', 'bun', 'messy'];
const HUM_SHOE_RECT = [0.885, 0.86, 0.99, 0.985];   // a free corner of the texture for the shoes
const HUM_STR_RECT = [0.005, 0.195, 0.1, 0.525];   // and one for strands of hair
const HUM_LOOK0 = {
  body: { g: 1, mu: 0.55, wt: 0.5, ht: 1.04, chest: 0, belly: 0, butt: 0, face: '', faceAmt: 0.6, headFat: 0 },
  skin: '#c68863', eyes: '#4a2e1a', hair: 'crew', hairCol: '#1b1410', beard: 'stubble', beardCol: '#1b1410', lips: '',
  top: 'tee', topCol: '#2f6f4f', topCol2: '#f2f2f2', topPat: 'plain', out: 'none', outCol: '#3a3d42', outCol2: '#f2f2f2', outPat: 'plain', bot: 'jeans', botCol: '#2a3550', botCol2: '#f2f2f2', botPat: 'plain',
  socks: 'crew', sockCol: '#f2f2f2', shoes: 'sneakers', shoeCol: '#f2f2f2', shoeCol2: '#d22f3c', under: '#202226', hat: 'none', hatCol: '#202226', glasses: 'none', acc: [], accCol: '#d8b24a', bagCol: '#2a3550'
};
const humLook = L => {
  const C2 = JSON.parse(JSON.stringify(L || {}));
  // looks saved before jackets were their own layer
  if (C2.top === 'jacket') Object.assign(C2, { top: 'tee', topCol: C2.topCol2 || '#f2f2f2', topCol2: '#f2f2f2', topPat: 'plain', out: 'bomber', outCol: C2.topCol || '#3a3d42', outCol2: C2.topCol || '#3a3d42', outPat: C2.topPat || 'plain' });
  if (C2.top === 'suit') Object.assign(C2, { top: 'shirttie', topCol: '#f2f2f2', topPat: 'plain', out: 'blazer', outCol: C2.topCol || '#202226', outCol2: C2.topCol || '#202226', outPat: 'plain' });
  if (C2.top && !HUM_TOPS[C2.top]) C2.top = 'tee';
  if (C2.out && !HUM_OUTS[C2.out]) C2.out = 'none';
  if (C2.hair && !HUM_HAIR[C2.hair]) C2.hair = 'crew';
  return Object.assign(JSON.parse(JSON.stringify(HUM_LOOK0)), C2, { body: Object.assign({}, HUM_LOOK0.body, C2.body || {}) });
};

// ---------- the mesh: body, scalp cap, skirt, eyes, shoes, hair ----------
function humGeoBuild(P, N, L) {
  if (L.hat && L.hat !== 'none' && HUM_HAT_FLAT.includes(L.hair)) L = Object.assign({}, L, { hair: 'crew' });   // tall hair is squashed flat under a hat
  const D = HUM.d, R = HUM.rects, nV = D.nV, pos = [], nrm = [], uv = [], bo = [], wt = [], zn = [];
  for (let i = 0; i < nV; i++) { const r = D.o[i] * 3; pos.push(P[r], P[r + 1], P[r + 2]); nrm.push(N[r], N[r + 1], N[r + 2]); uv.push(D.u[i * 2] / 65535, D.u[i * 2 + 1] / 65535); bo.push(D.b[i]); wt.push(D.w[i]); zn.push(D.z[i]); }
  const HS = HUM_HAIR[L.hair] || HUM_HAIR.crew, J = n => humJ(P, n);
  const CL = humCloth({ pos, nrm, uv, bo, wt, zn }, P, N, L);   // the clothes, as layers (50h-cloth.js)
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
  // the hair itself: clumps of strands grown from the cap (50h-hair.js)
  const capW = cx1 - cx0, capD = cz1 - cz0, lips = J('lips');
  const HRS = L.hair === 'bald' ? [[], []] : humStrands({ A: { pos, nrm, uv, bo, wt, zn }, cap: cap0, hc, capTop, capW, capD, J, S: CL.S || P, ex: CL.ex, L, scale: HS.scale, off: HS.scale ? 0.004 : HS.off || 0.005 });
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
  const body = l => { const I = l ? D.i1 : D.i0; if (!CL.hideBody) return [...I]; const o = []; for (let t = 0; t < I.length; t += 3) if (!CL.hideBody(I[t], I[t + 1], I[t + 2])) o.push(I[t], I[t + 1], I[t + 2]); return o; };
  const lodIdx = l => { const I = body(l); if (capOn) I.push(...(l ? cap1 : cap0)); if (skirtOn) I.push(...D.is); I.push(...extra.idx, ...CL.idx[l], ...CL.ex, ...HRS[l]); if (!l) I.push(...shoeTris); return I; };
  // what the texture is painted from: the whole body (the layers share its texture) and every piece with a corner of its own
  const bakeIdx = [...D.i0]; if (capOn) bakeIdx.push(...cap0); if (skirtOn) bakeIdx.push(...D.is); bakeIdx.push(...extra.idx, ...CL.ex, ...shoeTris);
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
  const cov = new Float32Array(n * 3).fill(-1); cov.set(CL.cov);
  return { geo, zn, pos, nrm, uv, cov, idx0: bakeIdx, head, hl: [hcz, eyeY, lipY], shoeH };
}

// ---------- painting: the clothes, face and hair, drawn straight into the texture (UV space) ----------
const HUM_VS = `attribute float aZone; attribute vec3 aCov; varying vec3 vP; varying vec3 vN; varying float vZ; varying vec2 vUv; varying vec3 vC; uniform vec2 uOff;
void main() { vP = position; vN = normal; vZ = aZone; vUv = uv; vC = aCov; gl_Position = vec4(uv * 2.0 - 1.0 + uOff, 0.0, 1.0); }`;
const HUM_FS = `precision highp float;
varying vec3 vP; varying vec3 vN; varying float vZ; varying vec2 vUv; varying vec3 vC;
uniform float uMode, uTop, uTopPat, uTopK, uBot, uBotPat, uBotK, uOut, uOutPat, uOutK, uTuck, uRibT, uRibO, uHemT, uHemO, uSock, uShoe, uBeard, uBra;
uniform vec3 uSkin, uLip, uHair, uBrow, uIris, uTopC, uTopC2, uBotC, uBotC2, uOutC, uOutC2, uSockC, uShoeC, uShoeC2, uUnder, uBeardC;
uniform vec3 jPel, jNeck, jSh, jEl, jWr, jHip, jKnee, jAnk, jEye, jLips, jChest;
uniform vec4 rHair, rEye, rSkirt, rFace, rShoe, rStr, rTopX, rOutX, uOpen; uniform float uShoeH;
uniform sampler2D tMask; uniform float uHairOn, uAcc; uniform vec3 uHL, uAccC;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03) * 0.25 + noise(p * 4.01) * 0.125 + noise(p * 8.0) * 0.0625; }
bool inR(vec2 u, vec4 r) { return u.x >= r.x && u.y >= r.y && u.x <= r.z && u.y <= r.w; }
vec2 locR(vec2 u, vec4 r) { return (u - r.xy) / (r.zw - r.xy); }
float segT(vec3 p, vec3 a, vec3 b) { vec3 d = b - a; return dot(p - a, d) / dot(d, d); }
bool near(float a, float b, float w) { return abs(a - b) < w; }
float band(float d, float w) { return 1.0 - smoothstep(w * 0.4, w, abs(d)); }   // a thin line where d = 0
float crease(float x, float n) { return smoothstep(0.7, 1.0, sin(x + n)); }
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
// the weave: 0 jersey 1 rib knit 2 denim 3 cotton 4 leather 5 nylon 6 fleece 7 wool 8 hi-vis
vec3 fabric(vec3 c, float k, vec3 p) {
  float g = noise(p.xy * 420.0 + p.z * 300.0), lo = fbm(vec2(p.x + p.z, p.y) * 18.0) - 0.5;
  if (k < 0.5) return c * (0.93 + 0.08 * g + 0.07 * lo);
  if (k < 1.5) return c * (0.86 + 0.07 * g + 0.12 * smoothstep(0.2, 0.8, abs(fract((p.x + p.z * 0.7) * 170.0) - 0.5) * 2.0) + 0.05 * lo);
  if (k < 2.5) { float tw = 0.5 + 0.5 * sin((p.x * 0.7 + p.y + p.z * 0.7) * 1600.0); return c * (0.8 + 0.1 * tw + 0.18 * noise(vec2((p.x + p.y) * 900.0, (p.x - p.y) * 60.0)) + 0.08 * lo); }
  if (k < 3.5) return c * (0.94 + 0.06 * noise(p.xy * 700.0 + p.z * 500.0) + 0.05 * lo);
  if (k < 4.5) { float cr = fbm(vec2(p.x * 1.6 + p.z, p.y) * 34.0); return c * (0.78 + 0.3 * smoothstep(0.52, 0.7, cr) + 0.1 * lo) + 0.02; }
  if (k < 5.5) return c * (0.9 + 0.16 * fbm(vec2(p.x + p.z, p.y) * 5.0) + 0.03 * g);
  if (k < 6.5) return c * (0.9 + 0.12 * noise(p.xy * 260.0 + p.z * 180.0) + 0.06 * lo);
  if (k < 7.5) return c * (0.9 + 0.1 * noise(p.xy * 1100.0 + p.z * 700.0) + 0.04 * lo);
  return c * (0.95 + 0.05 * g);
}
// soft folds: pulls running down and in from the armpits, creases above the hem, long soft hanging folds
float drapeShade(vec3 p, vec3 m, float k) {
  float w = jPel.y + 0.075, n = fbm(vec2(p.x * 7.0 + p.z * 3.0, p.y * 9.0)), d = (m.x * 1.3 + (jSh.y - p.y)) * 60.0;
  float side = smoothstep(0.05, 0.13, m.x) * smoothstep(jSh.y - 0.03, jSh.y - 0.16, p.y) * smoothstep(w - 0.05, w + 0.1, p.y);
  float wc = crease(p.y * 150.0, n * 9.0 + p.x * 30.0) * smoothstep(w + 0.14, w + 0.02, p.y) * smoothstep(w - 0.08, w - 0.02, p.y);
  return 1.0 - k * (0.13 * crease(d, n * 6.0) * side + 0.09 * wc) + k * 0.05 * smoothstep(0.6, 1.0, sin(d + 1.6 + n * 6.0)) * side + k * 0.14 * (fbm(vec2(m.x * 9.0, p.y * 2.5)) - 0.5);
}
float limbShade(float t, vec3 p, float mid, float fr) {
  float n = fbm(vec2(p.x * 13.0 + p.z * 7.0, p.y * 11.0));
  return 1.0 - 0.15 * crease(t * fr, n * 7.0) * smoothstep(0.1, 0.0, abs(t - mid)) + 0.08 * (n - 0.5);
}
// a jacket's front edge: how far from it (below 0: the opening), as humCover cuts it
float openD(vec3 m) {
  float w = jPel.y + 0.075, gap;
  if (uOpen.w > 1.5) { float yb = w + uOpen.x; gap = m.y > yb ? 0.006 + (m.y - yb) * uOpen.z : 0.006 + (yb - m.y) * 0.55; }
  else gap = uOpen.x + max(0.0, m.y - (jSh.y - uOpen.y)) * uOpen.z;
  return m.x - gap;
}
float dots(vec2 q, float r) { return 1.0 - smoothstep(r * 0.7, r, length(q)); }
vec3 zipper(vec3 c, float d, vec3 p) { if (d < 0.0045) return c * 0.85; if (d < 0.0055) return c * 0.6; if (d < 0.0095) return mix(vec3(0.5, 0.51, 0.54), vec3(0.24), step(0.5, fract(p.y * 260.0))); return d < 0.012 ? c * 0.72 : c; }   // set back from the edge: the cloth's own edge stays plain
vec3 topCol(vec3 p, vec3 m, float f, float z, float front) {
  float id = uTop, w = jPel.y + 0.075, ta = segT(m, jSh, jWr); bool arm = z > 2.5 && z < 4.5, tor = z < 0.5;
  vec3 c = fabric(pat(uTopC, uTopC2, uTopPat, p), uTopK, p);
  if (uTopPat > 4.5 && front > 0.5 && tor && length(vec2(p.x, p.y - (jSh.y - 0.13))) < 0.045) c = uTopC2;   // a logo on the chest
  if (uRibT > 0.5 && f < 0.045 && (arm || !tor || p.y < w + uHemT + 0.06)) c *= 0.84 + 0.18 * step(0.5, fract((p.x * 0.8 + p.z * 0.6) * 330.0));   // ribbed cuffs, hem, neck
  else { c *= 1.0 - 0.2 * band(f - 0.011, 0.0018) - 0.12 * band(f - 0.016, 0.0016); if (f < 0.013) c *= 0.95; }   // stitched hems
  if (tor && abs(vN.z) < 0.07 && abs(vN.x) > 0.8) c *= 0.86;   // side seams
  if (arm && near(ta, 0.03, 0.0035) && uTop != 2.0) c *= 0.8;   // round the armholes
  if (tor) c *= drapeShade(p, m, uTopK > 5.5 || uTop > 7.5 && uTop < 8.5 ? 1.1 : 0.75);
  if (arm) c *= limbShade(ta, p, 0.5, 150.0) * (1.0 - 0.1 * crease(ta * 220.0, fbm(p.xy * 17.0) * 5.0) * smoothstep(0.75, 0.9, ta) * step(0.9, uHemT * 0.0 + ta + 0.15));
  if (id > 3.5 && id < 4.5 && tor) {   // hoodie: the pouch pocket and the drawstrings
    if (front > 0.5 && p.y > w + uHemT + 0.04 && p.y < w + uHemT + 0.19 && m.x < 0.105 - (p.y - (w + uHemT)) * 0.2) { c *= 0.9; if (abs(m.x - (0.105 - (p.y - (w + uHemT)) * 0.2)) < 0.004 || near(p.y, w + uHemT + 0.19, 0.003)) c *= 0.78; }
    if (front > 0.5 && near(m.x, 0.028, 0.0035) && p.y > jSh.y - 0.12) c = uTopC2 * (0.85 + 0.15 * step(0.5, fract(p.y * 200.0)));
  }
  if ((id > 4.5 && id < 5.5 || id > 13.5) && tor && front > 0.5) {   // buttons down the front, a chest pocket
    if (m.x < 0.016) { c *= 0.94; if (band(m.x - 0.015, 0.0015) > 0.5) c *= 0.82; }
    if (dots(vec2(p.x, mod(p.y - w, 0.075) - 0.037), 0.0055) > 0.3 && p.y > w + uHemT + 0.03) c = mix(c, vec3(0.92), 0.7);
    if (p.x > 0.0 && m.x > 0.04 && m.x < 0.115 && p.y < jSh.y - 0.08 && p.y > jSh.y - 0.19) { c *= 0.95; if (m.x < 0.043 || m.x > 0.112 || p.y < jSh.y - 0.186 || near(p.y, jSh.y - 0.1, 0.002)) c *= 0.75; }
  }
  if (id > 5.5 && id < 6.5 && tor && front > 0.5 && m.x < 0.014 && p.y > jSh.y - 0.09) { c *= 0.92; if (dots(vec2(p.x, mod(p.y, 0.035) - 0.0175), 0.004) > 0.3) c = vec3(0.92); }   // polo placket
  if (id > 13.5 && id < 14.5) { if (near(p.y, w + 0.1, 0.012) || near(p.y, w + 0.05, 0.012) || (near(m.x, 0.075, 0.012) && p.y > w + 0.1 && tor)) c = vec3(0.86, 0.87, 0.85) * (0.9 + 0.2 * noise(p.xy * 400.0)); }   // hi-vis tape
  if (id > 14.5 && id < 15.5) {   // police: epaulettes, pocket flaps, the badge
    if (m.x > jSh.x - 0.07 && p.y > jSh.y - 0.015) c = vec3(0.09, 0.12, 0.2);
    if (tor && front > 0.5 && near(m.x, 0.075, 0.035) && near(p.y, jSh.y - 0.11, 0.004)) c *= 0.7;
    if (tor && front > 0.5 && p.x > 0.0 && length(vec2(p.x - 0.075, p.y - (jSh.y - 0.075))) < 0.012) c = vec3(0.85, 0.7, 0.3);
    if (arm && near(ta, 0.12, 0.035) && p.z > 0.0 && z < 3.5) c = vec3(0.1, 0.13, 0.3);
  }
  return c;
}
vec3 botCol(vec3 p, vec3 m, float f, float z, float front) {
  float id = uBot, w = jPel.y + 0.075, tl = segT(m, jHip, jAnk), side = vN.x * sign(p.x); bool leg = z > 5.5, jeans = id > 2.5 && id < 3.5;
  vec3 c = fabric(pat(uBotC, uBotC2, uBotPat, p), uBotK, p), th = jeans ? vec3(0.8, 0.56, 0.24) : c * 0.62;
  if (!leg && f < 0.038) { c *= 0.93; c = mix(c, th, 0.85 * (band(f - 0.007, 0.0016) + band(f - 0.033, 0.0016))); }   // the waistband
  if (leg) c = mix(c, th, 0.8 * band(f - 0.012, 0.0016));   // the hems
  if (!leg && f < 0.038 && id > 2.5 && id < 6.5 || !leg && f < 0.038 && id > 9.5) { float a = atan(p.x, p.z - jPel.z); if (abs(fract(a * 1.1 + 0.5) - 0.5) < 0.03) c *= 0.78; }   // belt loops
  if (jeans) {
    if (leg) c = mix(c, c * 1.5 + 0.05, 0.35 * smoothstep(0.3, 0.95, vN.z) * (0.5 + 0.5 * fbm(p.xy * 14.0)) * smoothstep(0.9, 0.25, tl));   // worn pale at the front
    if (leg && front > 0.5 && tl < 0.22) c = mix(c, c * 1.35, 0.55 * crease((p.y + m.x * 0.7) * 280.0, fbm(p.xy * 30.0) * 4.0) * smoothstep(0.22, 0.04, tl) * smoothstep(0.1, 0.03, abs(m.x - jHip.x + 0.02)));   // whiskers
    if (front > 0.5 && p.y < w + 0.01 && p.y > w - 0.11) { float d = length(vec2(m.x - (jHip.x + 0.03), p.y - w)) - 0.075; c = mix(c, th, 0.85 * band(d, 0.0017)); if (d < 0.0 && m.x > 0.05) c *= 0.93; }   // front pockets
    if (!leg && front > 0.5 && p.x > 0.0 && p.y > w - 0.13 && p.y < w - 0.02) c = mix(c, th, 0.85 * band(m.x - 0.022, 0.0017));   // the fly
    if (front < 0.5 && vN.z < -0.2) {   // back pockets and the yoke
      float py = p.y - (w - 0.04 - (m.x - 0.03) * 0.25);
      if (m.x > 0.03 && m.x < 0.125 && p.y > w - 0.19 && py < -0.01) { c = mix(c, th, 0.85 * (band(m.x - 0.031, 0.0017) + band(m.x - 0.124, 0.0017) + band(py + 0.012, 0.0017))); if (abs(p.y - (w - 0.19) - abs(m.x - 0.078) * 0.6) < 0.0018) c = mix(c, th, 0.85); }
      c = mix(c, th, 0.85 * band(py, 0.0017));
    }
  }
  if ((id > 3.5 && id < 4.5 || id > 9.5) && leg && front > 0.5 && abs(vN.x) < 0.07) c *= 1.1;   // pressed creases
  if (id > 3.5 && id < 4.5 && !leg && front > 0.5) c *= 1.0 - 0.25 * band(m.x - 0.1 - (w - p.y) * 0.3, 0.0018) * step(w - 0.12, p.y);   // slant pockets
  if (id > 4.5 && id < 5.5 && side > 0.86) c = mix(uBotC2, c, band(side - 0.93, 0.012));   // track stripes
  if (id > 4.5 && id < 5.5 && leg && f < 0.05) c *= 0.85 + 0.17 * step(0.5, fract((p.x + p.z) * 330.0));   // ribbed ankles
  if (id > 5.5 && id < 6.5 && leg && side > 0.5 && tl > 0.36 && tl < 0.62) {   // cargo pockets
    c *= 0.94; if (tl < 0.375 || tl > 0.605 || side < 0.53 || near(tl, 0.43, 0.005)) c *= 0.75; if (tl < 0.43) c *= 0.96;
  }
  if (id > 0.5 && id < 2.5 && !leg && front > 0.5 && m.x < 0.012 && p.y > w - 0.07) c *= 0.85;   // the fly of shorts
  if (id > 1.5 && id < 2.5 && !leg && front > 0.5 && near(m.x, 0.012, 0.0025) && p.y > w - 0.05) c = uBotC2;   // boardies' laces
  if (leg) c *= limbShade(tl, p, 0.48, 130.0) * (1.0 - 0.13 * crease(tl * 300.0, fbm(p.xy * 15.0) * 6.0) * smoothstep(0.83, 0.96, tl) * step(0.9, f + tl));
  return c;
}
vec3 outCol(vec3 p, vec3 m, float f, float z, float front) {
  float id = uOut, w = jPel.y + 0.075, ta = segT(m, jSh, jWr), yh = w + uHemO; bool arm = z > 2.5 && z < 4.5, tor = z < 0.5;
  vec3 c = fabric(pat(uOutC, uOutC2, uOutPat, p), uOutK, p);
  float od = tor && front > 0.5 && uOpen.w > 0.5 ? openD(m) : 1.0;   // from the front edge
  bool rib = uRibO > 0.5 && f < 0.05 && (arm || p.y < yh + 0.06);
  if (rib) c = fabric(id > 3.5 && id < 4.5 ? uOutC2 : c, 1.0, p);
  else { c *= 1.0 - 0.2 * band(f - 0.012, 0.0018) - 0.1 * band(f - 0.018, 0.0016); if (f < 0.014) c *= 0.94; }
  if (tor && abs(vN.z) < 0.07 && abs(vN.x) > 0.8) c *= 0.85;
  if (arm && near(ta, 0.03, 0.0035)) c *= 0.8;
  if (tor) c *= drapeShade(p, m, uOutK > 4.5 && uOutK < 6.5 ? 1.2 : 0.85);
  if (arm) c *= limbShade(ta, p, 0.5, 130.0);
  if (id > 0.5 && id < 1.5 && tor && front > 0.5) {   // flannel: buttons, flap pockets
    if (od < 0.022) { c *= 0.95; if (p.x > 0.0 && dots(vec2(od - 0.011, mod(p.y - w, 0.08) - 0.04), 0.005) > 0.3) c = mix(c, vec3(0.9), 0.75); }
    if (m.x > 0.05 && m.x < 0.125 && p.y < jSh.y - 0.08 && p.y > jSh.y - 0.19) { if (near(p.y, jSh.y - 0.1, 0.0025) || m.x < 0.053 || m.x > 0.122 || p.y < jSh.y - 0.186) c *= 0.75; }
  }
  if (id > 1.5 && id < 2.5) {   // denim: the yoke, flap pockets, buttons, the waistband
    vec3 th = vec3(0.8, 0.56, 0.24); float yk = p.y - (jSh.y - 0.07 - m.x * 0.12);
    if (tor) c = mix(c, th, 0.85 * (band(yk, 0.0016) + band(yk + 0.006, 0.0016)));
    if (tor && front > 0.5) {
      if (m.x > 0.05 && m.x < 0.12 && yk < -0.01 && yk > -0.085) { c = mix(c, th, 0.85 * (band(m.x - 0.051, 0.0016) + band(m.x - 0.119, 0.0016) + band(yk + 0.03, 0.0016))); if (yk > -0.03) c *= 0.93; }
      if (p.y > yh + 0.05) c = mix(c, th, 0.8 * band(m.x - 0.085, 0.0016));
      if (od < 0.025) { c = mix(c, th, 0.8 * band(od - 0.02, 0.0016)); if (p.x > 0.0 && dots(vec2(od - 0.012, mod(p.y - w, 0.09) - 0.045), 0.006) > 0.3) c = vec3(0.55, 0.45, 0.3); }
    }
    if (tor && p.y < yh + 0.045) { c *= 0.95; c = mix(c, th, 0.85 * band(p.y - (yh + 0.043), 0.0016)); }
    if (arm && ta > 0.9) c = mix(c, th, 0.85 * band(ta - 0.92, 0.0035));
  }
  if (id > 2.5 && id < 3.5 && tor && front > 0.5) {   // leather: a zip down one edge, slanted zip pockets
    if (p.x > 0.0) c = zipper(c, od, p);
    float d = (m.x - 0.08) - (p.y - (w + 0.04)) * 0.35;
    if (p.y > w - 0.02 && p.y < w + 0.11 && abs(d) < 0.004) c = vec3(0.5, 0.5, 0.53);
  }
  if (id > 3.5 && id < 4.5) {   // bomber: zips, a pocket on the left sleeve
    if (tor && front > 0.5) c = zipper(c, od, p);
    if (arm && p.x > 0.0 && ta > 0.12 && ta < 0.22 && vN.z > 0.0) { c *= 0.92; if (near(ta, 0.14, 0.004)) c = vec3(0.6, 0.6, 0.62); }
  }
  if (id > 4.5 && id < 5.5 && tor && front > 0.5) {   // zip hoodie: zips, the split pouch, strings
    c = zipper(c, od, p);
    float tp = w + uHemO + 0.18;
    if (p.y > yh + 0.04 && p.y < tp && od > 0.0 && m.x < 0.13) { c *= 0.92; if (near(m.x, 0.13 - (tp - p.y) * 0.25, 0.003) || near(p.y, tp, 0.003)) c *= 0.8; }
    if (near(od, 0.02, 0.003) && p.y > jSh.y - 0.12) c = uOutC2;
  }
  if (id > 5.5 && id < 6.5) {   // puffer: quilted rows, a zip down the middle
    float q = fract((p.y - yh) / 0.075); c *= 0.7 + 0.32 * pow(sin(q * 3.14159), 0.5);
    if (tor && front > 0.5 && m.x < 0.005) c = vec3(0.55, 0.55, 0.58) * (0.8 + 0.2 * step(0.5, fract(p.y * 260.0)));
  }
  if (id > 6.5 && id < 7.5 && tor && front > 0.5) {   // blazer: lapels, buttons, pockets
    float yb = w + uOpen.x;
    if (dots(vec2(m.x - 0.012, p.y - yb), 0.008) > 0.3 || dots(vec2(m.x - 0.012, p.y - yb + 0.09), 0.008) > 0.3) c = mix(c * 0.4, vec3(0.1), 0.5);
    if (p.x > 0.0 && m.x > 0.06 && m.x < 0.12 && near(p.y, jSh.y - 0.11 + (m.x - 0.06) * 0.1, 0.004)) c *= 0.7;
    if (m.x > 0.07 && m.x < 0.16 && p.y < w - 0.01 && p.y > w - 0.045) { c *= 0.93; if (near(p.y, w - 0.012, 0.002)) c *= 0.7; }
  }
  if (id > 6.5 && id < 7.5 && arm && ta > 0.9 && vN.x * sign(p.x) > 0.3 && dots(vec2(0.0, mod(ta, 0.018) - 0.009), 0.004) > 0.3) c *= 0.5;   // sleeve buttons
  if (id > 7.5 && id < 8.5 && tor && front > 0.5 && od < 0.03) { c = fabric(c, 1.0, p); if (p.x > 0.0 && dots(vec2(od - 0.014, mod(p.y - w, 0.07) - 0.035), 0.0055) > 0.3) c = mix(c, vec3(0.85, 0.8, 0.7), 0.8); }   // cardigan
  if (id > 8.5 && tor) { if (near(p.y, w + 0.07, 0.012) || near(p.y, w + 0.14, 0.012) || (near(m.x, 0.085, 0.012) && p.y > w + 0.14)) c = vec3(0.86, 0.87, 0.85) * (0.9 + 0.2 * noise(p.xy * 400.0)); }   // hi-vis vest
  return c;
}
void main() {
  vec3 col; float isCloth = 0.0, isSkin = 0.0;
  if (vZ < -0.5) {   // the corners: hair, the iris, the skirt, shoes, collars and hoods, hair strands
    vec2 u = vUv;
    if (inR(u, rHair)) { vec2 q = locR(u, rHair); col = uHair * (0.62 + 0.55 * noise(vec2(q.x * 220.0, q.y * 7.0)) + 0.12 * noise(vec2(q.x * 30.0, q.y * 3.0))); }
    else if (inR(u, rStr)) {   // strands: four sets side by side (darker for the layers underneath), root at the bottom
      vec2 q = locR(u, rStr); float k = floor(q.x * 4.0), x = fract(q.x * 4.0), y = q.y;
      float s = noise(vec2(x * 40.0 + k * 17.0, y * 2.5)) * 0.55 + noise(vec2(x * 120.0 + k * 7.0, y * 7.0)) * 0.45;
      float base = k < 0.5 ? 0.6 : k < 2.5 ? 0.86 : 1.0;
      col = uHair * base * (0.5 + 0.65 * s) * (0.72 + 0.28 * smoothstep(0.0, 0.3, y)) * (1.0 + 0.15 * smoothstep(0.7, 1.0, y));
      col += (uHair * 0.6 + 0.07) * 0.35 * smoothstep(0.12, 0.0, abs(y - 0.4 - 0.05 * sin(x * 6.283))) * s * (k > 2.5 ? 1.0 : 0.5);
      col = min(col, vec3(1.0));
    }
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
    else if (inR(u, rTopX) || inR(u, rOutX)) {   // collars, hoods (main cloth); ribbed bands; the tie
      bool o = inR(u, rOutX); vec2 q = locR(u, o ? rOutX : rTopX); vec3 pp = vec3(q.x * 0.4, q.y * 0.25, q.x * 0.1);
      vec3 c1 = o ? uOutC : uTopC, c2 = o ? uOutC2 : uTopC2; float k = o ? uOutK : uTopK, id = o ? uOut : uTop;
      if (q.x < 0.5) { col = fabric(pat(c1, c2, o ? uOutPat : uTopPat, pp), k, pp) * (0.9 + 0.12 * fbm(q * vec2(9.0, 5.0))); if (q.y < 0.06 || q.y > 0.94) col *= 0.85; }
      else if (q.y < 0.5) col = fabric(o && id > 3.5 && id < 4.5 ? c2 : c1, 1.0, pp) * (0.84 + 0.18 * step(0.5, fract(q.x * 70.0)));
      else { col = fabric(uTopC2, 3.0, pp) * (0.9 + 0.1 * step(0.5, fract((q.x + q.y) * 16.0))); if (fract((q.x + q.y) * 5.0) < 0.12) col = mix(col, vec3(0.92), 0.35); }
      isCloth = 1.0;
    }
    else discard;
    gl_FragColor = vec4(uMode > 0.5 ? vec3(isCloth, 0.0, 0.0) : col, 1.0); return;
  }
  if (inR(vUv, rHair) || inR(vUv, rEye) || inR(vUv, rSkirt) || inR(vUv, rShoe) || inR(vUv, rStr) || inR(vUv, rTopX) || inR(vUv, rOutX)) discard;   // (painted by the corner pass)
  vec3 p = vP, m = vec3(abs(p.x), p.y, p.z);   // m: mirrored onto the left side
  float z = floor(vZ + 0.5);
  col = uSkin * (0.95 + 0.08 * noise(p.xy * 260.0 + p.z * 90.0)); isSkin = 1.0;
  float waist = jPel.y + 0.075, front = step(0.0, vN.z);
  bool cov = false; vec3 cc = uUnder;
  if (z > 9.5) { col = uHair * (0.7 + 0.5 * noise(vec2(atan(p.x, p.z) * 40.0, p.y * 30.0))); isSkin = 0.0; }
  else if (z > 8.5) { col = vec3(0.92); isSkin = 0.0; }
  else {
    // painted on, under the clothes: undies, bras, swimwear; socks and shoes on the feet
    if (z < 0.5) {
      float t = uTop;
      if (p.y < waist) {
        bool bik = uBot > 8.5 && uBot < 9.5;
        if (t > 10.5 && t < 11.5) { cov = p.y > jPel.y - 0.02 || front < 0.5 && p.y > jPel.y - 0.06; cc = cloth(pat(uTopC, uTopC2, uTopPat, p), p); }
        else if (p.y < jPel.y + (bik ? -0.02 : 0.02) || p.y < jPel.y + 0.05 && front < 0.5) { cov = true; cc = cloth(bik ? uBotC : uUnder, p); }
      } else if (t > 10.5 && t < 11.5) {   // a one-piece
        cov = !(front > 0.5 && m.x < 0.065 && p.y > jSh.y + 0.02 - 0.09 * (1.0 - (m.x / 0.065) * (m.x / 0.065))) && !(m.x > jSh.x - 0.05 && p.y > jSh.y - 0.13);
        cc = cloth(pat(uTopC, uTopC2, uTopPat, p), p);
      } else if (t > 9.5 && t < 10.5 || uBra > 0.5) {   // bikini top / bra
        vec2 d = vec2(m.x - jChest.x, p.y - jChest.y); bool cup = length(d * vec2(1.0, 1.2)) < 0.062 && p.z > jChest.z - 0.04;
        bool bnd = near(p.y, jChest.y - 0.055, 0.012) && p.z < jChest.z, strap = near(m.x, jChest.x + 0.005, 0.009) && p.y > jChest.y && p.y < jSh.y + 0.05;
        if (cup || bnd || strap) { cov = true; cc = cloth(t > 9.5 && t < 10.5 ? pat(uTopC, uTopC2, uTopPat, p) : uUnder, p); }
      }
    }
    if (z > 6.5 && vC.x < -0.003) {
      float t = segT(m, jHip, jAnk), st = uShoe; bool foot = z > 7.5, side = vN.x * sign(p.x) > 0.6;
      bool shoe = (st > 0.5 && st < 3.5 && foot) || (st > 1.5 && st < 2.5 && t > 0.82) || (st > 4.5 && (foot || t > 0.88));
      if (shoe) {
        cov = true; cc = uShoeC;
        if (p.y < 0.026) cc = st > 4.5 ? vec3(0.92) : uShoeC2 * 0.85 + 0.08;
        if (st < 1.5 && side && near(p.y, 0.045, 0.012)) cc = uShoeC2;
        if (st > 4.5 && near(t, 0.9, 0.012)) cc = uShoeC2;
        cc = cloth(cc, p);
      } else if (uSock > 0.0 && (foot || t > 1.0 - uSock) && !(st > 3.5 && st < 4.5 && foot)) { cov = true; cc = cloth(uSockC, p) * (t > 1.0 - uSock + 0.025 || foot ? 1.0 : 0.86); }
      if (st > 3.5 && st < 4.5 && foot) {   // thongs: a sole and a strap
        if (p.y < 0.012) { cov = true; cc = uShoeC2; }
        else if (near(m.x - jAnk.x, 0.0, 0.006) && p.z > jAnk.z + 0.07 && p.y < 0.045) { cov = true; cc = uShoeC; }
      }
    }
    // the layers, innermost first (as humCloth lays them): each place shows the outermost
    float e = 0.003;
    if (vC.x > -e) { cov = true; cc = botCol(p, m, vC.x, z, front); }
    if (vC.y > -e && !(uTuck > 0.5 && vC.x > -e)) { cov = true; cc = topCol(p, m, vC.y, z, front); }
    if (vC.z > -e) { cov = true; cc = outCol(p, m, vC.z, z, front); }
  }
  if (cov) { col = cc; isCloth = 1.0; isSkin = 0.0; }
  if (mod(uAcc, 2.0) > 0.5 && z < 1.5) {   // a chain round the neck, hanging low in front
    float yc = front > 0.5 ? jNeck.y - 0.085 + 14.0 * m.x * m.x : jNeck.y - 0.02, lk = step(0.5, fract((p.x + p.z) * 260.0));
    if (abs(p.y - yc) < 0.0032 && m.x < 0.085 && vC.z < 0.0) { col = uAccC * (0.75 + 0.45 * lk); isSkin = 0.0; isCloth = 0.0; }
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
  gl_FragColor = vec4(uMode > 0.5 ? vec3(isCloth, isSkin, 0.0) : clamp(col, 0.0, 1.0), 1.0);
}`;
const HUM_TOPN = { none: 0, tee: 1, tank: 2, longsleeve: 3, hoodie: 4, shirt: 5, polo: 6, vneck: 7, sweater: 8, crop: 9, bikini: 10, swimsuit: 11, dress: 12, turtleneck: 13, hivis: 14, police: 15, shirttie: 16 };
const HUM_BOTN = { briefs: 0, shorts: 1, boardies: 2, jeans: 3, trousers: 4, trackies: 5, cargo: 6, leggings: 7, skirt: 8, bikini: 9, police: 10 };
const HUM_OUTN = { none: 0, flannel: 1, denim: 2, leather: 3, bomber: 4, ziphoodie: 5, puffer: 6, blazer: 7, cardigan: 8, hivest: 9 };
const HUM_SHOEN = { none: 0, sneakers: 1, boots: 2, dress: 3, thongs: 4, hightops: 5 };
const HUM_BEARDN = { none: 0, stubble: 1, moustache: 2, goatee: 3, full: 4, chinstrap: 5 };
const _humC = new THREE.Color(), hsrgb = h => { _humC.set(h); return new THREE.Vector3(_humC.r, _humC.g, _humC.b); };
function humBake(L, P, G, size, mode) {
  const R = HUM.rects, J = n => new THREE.Vector3(...humJ(P, n)), j = (n, k) => { const v = J(n); v.x = Math.abs(v.x); return v; };
  const ch = j('l-shoulder'), chest = new THREE.Vector3(ch.x * 0.55, ch.y - 0.15, J('l-clavicle').z + 0.07);
  const swim = L.top === 'swimsuit' || L.top === 'dress', topC = L.topCol, sk = L.skin, TT = HUM_TOPS[L.top] || HUM_TOPS.none, BB = HUM_BOTS[L.bot] || HUM_BOTS.briefs, OO = HUM_OUTS[L.out] || HUM_OUTS.none;
  const lip = L.lips || ('#' + _humC.set(sk).lerp(new THREE.Color('#b0545a'), 0.45).getHexString());
  const U = {
    uMode: { value: mode }, uOff: { value: new THREE.Vector2() },
    uTop: { value: HUM_TOPN[L.top] || 0 }, uTopPat: { value: HUM_PATS.indexOf(L.topPat) }, uBot: { value: swim && L.top === 'swimsuit' ? 9 : HUM_BOTN[L.bot] || 0 }, uBotPat: { value: HUM_PATS.indexOf(L.botPat) },
    uSock: { value: (HUM_SOCKS[L.socks] || HUM_SOCKS.none).len }, uShoe: { value: HUM_SHOEN[L.shoes] || 0 }, uBeard: { value: HUM_BEARDN[L.beard] || 0 },
    uBra: { value: L.body.g < 0.5 || L.body.chest > 0.35 ? 1 : 0 },
    uTopK: { value: TT.fab || 0 }, uBotK: { value: BB.fab || 0 }, uOut: { value: HUM_OUTN[L.out] || 0 }, uOutPat: { value: Math.max(0, HUM_PATS.indexOf(L.outPat)) }, uOutK: { value: OO.fab || 0 },
    uOutC: { value: hsrgb(L.outCol || '#3a3d42') }, uOutC2: { value: hsrgb(L.outCol2 || '#f2f2f2') }, uTuck: { value: TT.tuck ? 1 : 0 }, uRibT: { value: TT.rib ? 1 : 0 }, uRibO: { value: OO.rib ? 1 : 0 },
    uHemT: { value: TT.hem || 0 }, uHemO: { value: OO.hem || 0 }, uOpen: { value: new THREE.Vector4(OO.btn != null ? OO.btn : OO.gap || 0, OO.vY || 0, OO.vS || 0, OO.shut || !OO.d ? 0 : OO.btn != null ? 2 : 1) },
    rStr: { value: new THREE.Vector4(...HUM_STR_RECT) }, rTopX: { value: new THREE.Vector4(...HUM_XR.top) }, rOutX: { value: new THREE.Vector4(...HUM_XR.out) },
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
    const I = G.idx0, n = I.length, bp = new Float32Array(n * 3), bn = new Float32Array(n * 3), bu = new Float32Array(n * 2), bz = new Float32Array(n), bc = new Float32Array(n * 3);
    for (let t = 0; t < n; t += 3) {
      const a = G.zn[I[t]], b = G.zn[I[t + 1]], c = G.zn[I[t + 2]], z = a === b || a === c ? a : b === c ? b : Math.min(a, b, c);
      for (let k = t; k < t + 3; k++) { const v = I[k]; for (let e = 0; e < 3; e++) { bp[k * 3 + e] = G.pos[v * 3 + e]; bn[k * 3 + e] = G.nrm[v * 3 + e]; bc[k * 3 + e] = G.cov[v * 3 + e]; } bu[k * 2] = G.uv[v * 2]; bu[k * 2 + 1] = G.uv[v * 2 + 1]; bz[k] = z; }
    }
    g.setAttribute('position', new THREE.BufferAttribute(bp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(bn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(bu, 2)); g.setAttribute('aZone', new THREE.BufferAttribute(bz, 1)); g.setAttribute('aCov', new THREE.BufferAttribute(bc, 3));
  }
  const q = new THREE.BufferGeometry();   // the whole texture, for the corners
  q.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
  q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); q.setAttribute('aZone', new THREE.Float32BufferAttribute([-1, -1, -1, -1], 1)); q.setAttribute('aCov', new THREE.Float32BufferAttribute(new Array(12).fill(-1), 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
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
  const L = HERO.look, T = HUM_TOPS[L.top] || {}, O = HUM_OUTS[L.out] || {};
  Object.assign(HERO_LOOK, { skin: L.skin, hair: L.hair === 'bald' ? L.skin : L.hairCol, shirt: O.d ? L.outCol : L.top === 'none' || T.sl < 0 && L.top !== 'tank' ? L.skin : L.topCol, pants: L.bot === 'briefs' ? L.under : L.botCol });
}
// a new look for the player (bought, or a disguise): rebuild the body; keep it unless it's only for now
function heroLookSet(L, keep) {
  HERO.look = humLook(L); heroLookColors();
  if (keep) store.set('havoc_look', HERO.look);
  if (HUM.hero >= 0) humReplace(HUM.hero, HERO.look);
  const p = HERO.p; if (p && p.active) { pedColors(p, HERO_LOOK); heroDress(p); }
  if (G.player && G.player.bike) { setRiderLook(G.player.model, Object.assign({ helmet: '#121316' }, HERO_LOOK)); G.player.rp = null; }
}
