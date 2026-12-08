// =====================================================================
//  MESH CARS: real low-poly vehicle models (CC0, data in 20d-mesh-cars.js), built to the same
//  interface as the procedural cars so damage, crumpling, lights, sirens and the garage all just work
// =====================================================================
const MESH_BODY = {
  m_sedan: { mesh: 'sedan', name: 'Family Sedan', blurb: 'Comfortable four-door saloon. Not fast, not slow, never noticed.', stats: { top: 52, acc: 11.5, grip: 0.96, mass: 1400, hp: 105 } },
  m_hatch: { mesh: 'hatch', name: 'Hatchback', blurb: 'Small and light. Darts through gaps and parks anywhere.', stats: { top: 50, acc: 12, grip: 1.05, mass: 1100, hp: 90 } },
  m_taxi: { mesh: 'taxi', name: 'City Taxi', blurb: 'Yellow cab with a roof sign. Built to survive the night shift.', stats: { top: 52, acc: 11.5, grip: 0.96, mass: 1450, hp: 115 }, fixedPaint: true, unlock: 'accountant' },
  m_suv: { mesh: 'suv', name: 'SUV', blurb: 'Tall, heavy family wagon. Pushes small cars out of the way.', stats: { top: 50, acc: 11, grip: 0.9, mass: 1900, hp: 140 } },
  m_pickup: { mesh: 'pickup', name: 'Work Pickup', blurb: 'Tradie ute with an open tray. Tough and a bit lazy in corners.', stats: { top: 50, acc: 11, grip: 0.88, mass: 2000, hp: 150 } },
  m_van: { mesh: 'van', name: 'Delivery Van', blurb: 'Boxy panel van. Slow, roomy, and hits like a fridge.', stats: { top: 44, acc: 9, grip: 0.85, mass: 2300, hp: 165 } },
  m_muscle: { mesh: 'muscle', name: 'Muscle Classic', blurb: 'Old-school V8 with a bonnet scoop. All torque, little grip.', stats: { top: 60, acc: 14.5, grip: 0.9, mass: 1600, hp: 125 } },
  m_muscle2: { mesh: 'muscle2', name: 'Muscle Coupe', blurb: 'Two-tone racing muscle car with stripes over the roof.', stats: { top: 62, acc: 15, grip: 0.92, mass: 1580, hp: 120 } },
  m_sports: { mesh: 'sports', name: 'Sports Coupe', blurb: 'Low, light and sharp. Quick in a straight line and round bends.', stats: { top: 66, acc: 16, grip: 1.1, mass: 1250, hp: 85 } },
  m_cabrio: { mesh: 'cabrio', name: 'Convertible', blurb: 'Open-top two-seater with a tan interior. Wind in your hair.', stats: { top: 62, acc: 15, grip: 1.08, mass: 1300, hp: 85 } },
  m_limo: { mesh: 'limo', name: 'Stretch Limo', blurb: 'Eight and a half metres of black luxury. Turning is a team effort.', stats: { top: 48, acc: 9.5, grip: 0.82, mass: 3000, hp: 200 } },
  m_ambulance: { mesh: 'ambulance', name: 'Ambulance', blurb: 'Box-body ambulance with a red stripe and lights.', stats: { top: 46, acc: 10, grip: 0.85, mass: 2800, hp: 200 }, fixedPaint: true },
  m_bus: { mesh: 'bus', name: 'City Bus', blurb: 'Eleven-metre city bus. Painfully slow and almost unstoppable.', stats: { top: 34, acc: 6, grip: 0.75, mass: 12000, hp: 600 }, fixedPaint: true },
  m_firetruck: { mesh: 'firetruck', name: 'Fire Engine', blurb: 'Fire engine with a ladder on the roof. Heavy, loud, gets its way.', stats: { top: 40, acc: 7.5, grip: 0.78, mass: 9000, hp: 500 }, fixedPaint: true },
  m_truck: { mesh: 'truck', name: 'Semi Truck', blurb: 'Three-axle tractor unit without its trailer. Leaves a car-shaped hole in anything it hits.', stats: { top: 40, acc: 7.5, grip: 0.8, mass: 6000, hp: 350 } },
  m_monster: { mesh: 'monster', name: 'Monster Truck', blurb: 'Giant wheels on a pickup body. Drives over small cars.', stats: { top: 48, acc: 12, grip: 0.95, mass: 4000, hp: 400 } },
  m_copsedan: { mesh: 'copsedan', name: 'Police Sedan', blurb: 'Patrol car with a light bar. Quick and well armoured.', stats: { top: 60, acc: 14, grip: 1.0, mass: 1500, hp: 140 }, fixedPaint: true },
  m_copsuv: { mesh: 'copsuv', name: 'Police SUV', blurb: 'Heavy patrol SUV. Built for ramming.', stats: { top: 56, acc: 13, grip: 0.95, mass: 2000, hp: 170 }, fixedPaint: true },
  m_copmuscle: { mesh: 'copmuscle', name: 'Police Interceptor', blurb: 'V8 pursuit car. The one you hope is not behind you.', stats: { top: 62, acc: 15, grip: 0.95, mass: 1650, hp: 150 }, fixedPaint: true },
  m_copsports: { mesh: 'copsports', name: 'Police Supercar', blurb: 'Highway patrol sports car. Very fast, very angry.', stats: { top: 70, acc: 17, grip: 1.12, mass: 1300, hp: 120 }, fixedPaint: true }
};
// fill in the size fields the rest of the game reads from BODIES (wheelbase, track, wheel size...)
for (const [k, b] of Object.entries(MESH_BODY)) {
  const D = MESH_CARS[b.mesh], d = D.d, w = D.w, zr = w.filter(x => x[2] < w[0][2] - 0.5).reduce((s, x, i, a) => s + x[2] / a.length, 0);
  b.L = +(d.front - d.rear).toFixed(2); b.W = d.W; b.wb = +(w[0][2] - zr).toFixed(2); b.wr = w[0][3]; b.track = +(w[0][0] * 2).toFixed(2); b.base = d.base; b.paint = D.paint;
  BODIES[k] = b;
}
const MESH_COPS = ['m_copsedan', 'm_copsedan', 'm_copsuv', 'm_copmuscle'];
MAT.meshFix = null;
const meshFixMat = () => MAT.meshFix || (MAT.meshFix = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }));

const b64u8 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
// Decode a model and refine its big flat panels so a crash has vertices to dent. Edges longer than `thr` are split at
// their midpoints; the split only depends on the edge itself, so the two triangles either side always agree and no
// cracks open up when the panels are bent later.
function meshCarBase(key) {
  return cached('mcar:' + key, () => {
    const D = MESH_CARS[key], Lm = D.d.front - D.d.rear;
    const pb = b64u8(D.p), q = new Int16Array(pb.buffer, 0, pb.length >> 1), P = [];
    for (let i = 0; i < q.length; i++) P.push(q[i] / 1000);
    const ib = b64u8(D.i), ix = new Uint16Array(ib.buffer, 0, ib.length >> 1), mt = b64u8(D.m);
    let T = []; for (let t = 0; t < mt.length; t++) T.push([ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2], mt[t]]);
    const thr = 0.55 * Math.max(1, Lm / 5.5), thr2 = thr * thr;   // long vehicles get a coarser grid so a bus doesn't cost as much as five cars
    const len2 = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
    for (let it = 0; it < 6; it++) {
      const mid = new Map(); let any = false; const out = [];
      const M = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; let m = mid.get(k); if (m === undefined) { m = P.length / 3; P.push((P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2); mid.set(k, m); } return m; };
      for (const t of T) {
        const v = [t[0], t[1], t[2]], m = t[3], L = [len2(v[0], v[1]) > thr2, len2(v[1], v[2]) > thr2, len2(v[2], v[0]) > thr2], n = L[0] + L[1] + L[2];
        if (!n) { out.push(t); continue; }
        any = true;
        if (n === 3) { const a = M(v[0], v[1]), b = M(v[1], v[2]), c = M(v[2], v[0]); out.push([v[0], a, c, m], [a, v[1], b, m], [c, b, v[2], m], [a, b, c, m]); continue; }
        // rotate so the pattern starts at edge 0
        let r = 0; if (n === 1) r = L.indexOf(true); else r = L.indexOf(false) === 0 ? 1 : L.indexOf(false) === 1 ? 2 : 0;
        const A = v[r], B = v[(r + 1) % 3], Cc = v[(r + 2) % 3];
        if (n === 1) { const a = M(A, B); out.push([A, a, Cc, m], [a, B, Cc, m]); }
        else { const a = M(A, B), b = M(B, Cc); out.push([a, B, b, m], [A, a, b, m], [A, b, Cc, m]); }   // edges AB and BC split
      }
      T = out; if (!any) break;
    }
    return { P, T, D };
  });
}
// one model's geometry for a given ride height, split into the parts the game handles separately
function meshCarGeometry(cfg, key, police) {
  const hOff = { low: -0.05, stock: 0, lifted: 0.16 }[cfg.height] || 0;
  return cached('mcarG:' + [key, hOff, cfg.wheel, cfg.rim, cfg.spoiler, police ? 1 : 0].join('|'), () => {
    const { P, T, D } = meshCarBase(key), d = D.d, R = D.r;
    const front = d.front, rear = d.rear, BD = Math.min(0.42, (front - rear) * 0.09);
    let cutF = Math.min(d.hlo - 0.03, d.base + 0.62) + hOff, cutR = Math.min(d.tlo - 0.03, d.base + 0.62) + hOff;
    const parts = {}, put = (role, t, col) => {
      const p = parts[role] || (parts[role] = { pos: [], col: [] });
      for (let k = 0; k < 3; k++) { const i = t[k] * 3; p.pos.push(P[i], P[i + 1] + hOff, P[i + 2]); if (col) p.col.push(col.r, col.g, col.b); }
    };
    const cols = R.map(r => r[0] === '#' ? C(r) : null);
    const inF = t => [0, 1, 2].every(k => P[t[k] * 3 + 2] > front - BD && P[t[k] * 3 + 1] + hOff < cutF);
    const inR = t => [0, 1, 2].every(k => P[t[k] * 3 + 2] < rear + BD && P[t[k] * 3 + 1] + hOff < cutR);
    // bumpers: the painted skin across the nose and tail below the lights comes off in a crash (fixed-colour skin if there's no paint there)
    let nF = 0, nR = 0, xF = 0, xR = 0;
    for (let k = 0; k < 4; k++) {   // nothing there (a monster truck's body sits high up): look a little higher
      nF = nR = xF = xR = 0;
      for (const t of T) { const p = R[t[3]] === 'paint', x = R[t[3]][0] === '#'; if (inF(t)) { if (p) nF++; else if (x) xF++; } else if (inR(t)) { if (p) nR++; else if (x) xR++; } }
      if ((nF >= 6 || xF >= 6) && (nR >= 6 || xR >= 6)) break;
      if (nF < 6 && xF < 6) cutF += 0.3; if (nR < 6 && xR < 6) cutR += 0.3;
    }
    const bF = nF >= 6 ? 'paint' : 'fix', bR = nR >= 6 ? 'paint' : 'fix';
    for (const t of T) {
      const r = R[t[3]], fix = r[0] === '#', grp = fix ? 'fix' : r;
      if ((grp === 'paint' || grp === 'fix') && grp === bF && inF(t)) { put('bumperF', t, fix ? cols[t[3]] : null); continue; }
      if ((grp === 'paint' || grp === 'fix') && grp === bR && inR(t)) { put('bumperR', t, fix ? cols[t[3]] : null); continue; }
      put(grp, t, fix ? cols[t[3]] : null);
    }
    const geo = role => {
      const p = parts[role], g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p ? p.pos : []), 3));
      if (p && p.col.length) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.col), 3));
      creaseNormals(g); g.computeBoundingSphere(); return g;
    };
    const W = d.W, base = d.base + hOff;
    const back = (z0, z1, top) => boxG(Math.max(0.4, W - 0.24), Math.max(0.1, top - base - 0.05), Math.abs(z1 - z0), 0, (base + 0.03 + top) / 2, (z0 + z1) / 2);
    const paint = [], trim = [];
    const deckY = d.deckY + hOff, deckZ = d.deckZ;
    if (cfg.spoiler === 'lip') paint.push(boxG(W - 0.4, 0.05, 0.26, 0, deckY + 0.03, deckZ));
    if (cfg.spoiler === 'wing') {
      for (const s of [1, -1]) { trim.push(boxG(0.06, 0.36, 0.14, s * 0.52, deckY + 0.18, deckZ)); trim.push(boxG(0.03, 0.2, 0.48, s * (W / 2 - 0.05), deckY + 0.38, deckZ - 0.04)); }
      const plank = new THREE.BoxGeometry(W - 0.1, 0.05, 0.44); plank.rotateX(-0.12); plank.translate(0, deckY + 0.38, deckZ - 0.04); paint.push(plank);
    }
    let roofY = d.roofY + hOff, roofZ = d.roofZ, sirenR = null, sirenB = null, H = d.H + hOff;
    const hasSiren = R.includes('sirenR') || R.includes('sirenB');
    if (police && !hasSiren) {   // a police car built from a civilian model: put a light bar on the roof
      trim.push(boxG(1.15, 0.07, 0.3, 0, roofY + 0.035, roofZ));
      sirenR = boxG(0.5, 0.11, 0.26, 0.28, roofY + 0.12, roofZ); sirenB = boxG(0.5, 0.11, 0.26, -0.28, roofY + 0.12, roofZ); H = Math.max(H, roofY + 0.18);
    }
    const plate = new THREE.PlaneGeometry(0.5, 0.125); plate.rotateY(Math.PI); plate.translate(0, d.py + hOff, d.pz - 0.012);
    const ws = { s: 0.93, m: 1, l: 1.1 }[cfg.wheel] || 1, w0 = D.w[0], wr = w0[3] * ws, tw = w0[4];
    const wheelPos = [];   // front axle first, then the rear axle(s); the procedural order is FL, FR, RL, RR
    for (const w of D.w) wheelPos.push([w[0], w[1] - w0[3] + wr, w[2]], [-w[0], w[1] - w0[3] + wr, w[2]]);
    const zr = D.w.filter(x => x[2] < w0[2] - 0.5);
    const plane = (w, l) => { const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); g.translate(0, 0, (front + rear) / 2); return g; };
    return {
      paint: geo('paint'), paintX: paint.length ? creaseNormals(mergeGeos(paint)) : null, fix: geo('fix'), glass: geo('glass'), head: geo('head'), tail: geo('tail'),
      sirenR: hasSiren ? geo('sirenR') : sirenR, sirenB: hasSiren ? geo('sirenB') : sirenB, trim: trim.length ? mergeGeos(trim) : null, plate,
      bumperF: geo('bumperF'), bumperR: geo('bumperR'), bF, bR,
      backF: back(front - BD - 0.04, front - 0.16, cutF), backR: back(rear + 0.16, rear + BD + 0.04, cutR),
      tire: tireGeo(wr, tw), rim: rimGeo(cfg.rim, wr, tw), wheelPos,
      neon: plane(W + 0.9, front - rear + 0.7), shadow: plane(W + 0.6, front - rear + 0.5),
      dims: { front, rear, L: front - rear, W, H, wb: w0[2] - zr.reduce((s, x) => s + x[2], 0) / zr.length, wr, track: w0[0] * 2, tw, hy: d.hy + hOff, hz: d.hz, ty: d.ty + hOff, tz: d.tz, roofY, roofZ, base }
    };
  });
}
function buildMeshCarModel(cfg, opts = {}) {
  const B = BODIES[cfg.body], police = !!opts.police, G = meshCarGeometry(cfg, B.mesh, police), d = G.dims;
  const root = new THREE.Group(), hc = d.H * 0.5;
  const pivot = new THREE.Group(); pivot.position.y = hc; pivot.rotation.order = 'YXZ'; root.add(pivot);
  const inner = new THREE.Group(); inner.position.y = -hc; pivot.add(inner);
  const body = new THREE.Group(); inner.add(body);
  const mk = (geo, mat, cast, parent = body) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !!cast; parent.add(m); return m; };
  const paintMat = getPaint(cfg.paint, cfg.finish), fixMat = meshFixMat();
  const paintMesh = mk(G.paint, paintMat, true);
  if (G.paintX) mk(G.paintX, paintMat, true);
  const fixMesh = mk(G.fix, fixMat, true);
  const glassMesh = mk(G.glass, MAT.glass[clamp(cfg.tint | 0, 0, 2)], !!opts.detail);
  const trimMesh = G.trim ? mk(G.trim, MAT.trim, !!opts.detail) : fixMesh;
  const headMesh = mk(G.head, MAT.head);
  const tailMat = opts.ownTail ? MAT.tail.clone() : MAT.tail;
  const tailMesh = mk(G.tail, tailMat);
  mk(G.plate, plateMat((cfg.plate || '').slice(0, 7) || ' '));
  const bumperF = mk(G.bumperF, G.bF === 'paint' ? paintMat : fixMat, true), bumperR = mk(G.bumperR, G.bR === 'paint' ? paintMat : fixMat, true);
  // the crash structure behind each bumper only shows once the bumper has been knocked off
  for (const [bm, bg] of [[bumperF, G.backF], [bumperR, G.backR]]) { const bk = new THREE.Mesh(bg, MAT.trim); bk.visible = false; inner.add(bk); bm.userData.reveal = bk; }
  for (const m of [paintMesh, fixMesh, glassMesh, bumperF, bumperR]) m.userData.crease = true;
  if (G.sirenR) mk(G.sirenR, MAT.sirenR); if (G.sirenB) mk(G.sirenB, MAT.sirenB);
  if (!shadowMat) shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: TEX.shadow, transparent: true, opacity: 0.55, depthWrite: false });
  if (opts.blob) { const sm = mk(G.shadow, shadowMat, false, root); sm.position.y = 0.025; sm.renderOrder = 1; }
  const wheels = [], rm = rimMat(cfg.rimColor || '#c9ccd2');
  G.wheelPos.forEach(([x, y, z], i) => {
    const wp = new THREE.Group(); wp.position.set(x, y, z);
    if (x < 0) wp.scale.x = -1;
    const spin = new THREE.Group(); wp.add(spin);
    const t = new THREE.Mesh(G.tire, MAT.tire); t.castShadow = !!opts.detail; spin.add(t);
    spin.add(new THREE.Mesh(G.rim, rm));
    inner.add(wp); wheels.push({ pivot: wp, spin, front: i < 2, bent: 0 });
  });
  let neon = null;
  if (cfg.neon && cfg.neon !== 'off') { neon = new THREE.Mesh(G.neon, neonMat(cfg.neon)); neon.position.y = 0.035; neon.renderOrder = 3; root.add(neon); }
  return { root, pivot, inner, body, paintMesh, stripeMesh: null, glassMesh, trimMesh, fixMesh, headMesh, tailMesh, bumperF, bumperR, wheels, tailMat, dims: d, hc, police, neon, ownTail: !!opts.ownTail, deformables: body.children.slice(), mesh: true };
}
