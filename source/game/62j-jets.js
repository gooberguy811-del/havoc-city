// =====================================================================
//  JETS: real low-poly airliners and a business jet (CC0, data in 62d-jet-data.js): parked at the gates, making
//  the low pass over the runway, and flyable from the apron or the God menu
// =====================================================================
Object.assign(PLANE_DEFS, {
  bizjet: { name: 'Business Jet', kind: 'jet', mesh: true, len: 17.1, span: 19.3, thrust: 13, vmax: 120, vstall: 38, vrot: 46, roll: 1.5, pitchRate: 0.8, turnMax: 0.95, yawAssist: 0.6, hp: 320, camD: 30, camH: 7.5, eye: 2.6, cockZ: 6.4, pitchMax: 0.85, mass: 18000, fus: [[0, 6.5], [0, 1.5], [0, -4.5]], fusR: 1.5 },
  liner: { name: 'Passenger Jet', kind: 'jet', mesh: true, len: 40.8, span: 31.8, thrust: 9, vmax: 105, vstall: 50, vrot: 62, roll: 0.9, pitchRate: 0.5, turnMax: 0.6, yawAssist: 0.5, hp: 750, camD: 62, camH: 15, eye: 4.9, cockZ: 17.8, pitchMax: 0.62, mass: 70000, fus: [[0, 16], [0, 6], [0, -4], [0, -14]], fusR: 2.4 },
  jumbo: { name: 'Jumbo Jet', kind: 'jet', mesh: true, len: 60, span: 51.2, thrust: 7.5, vmax: 100, vstall: 54, vrot: 66, roll: 0.7, pitchRate: 0.4, turnMax: 0.45, yawAssist: 0.45, hp: 1200, camD: 92, camH: 22, eye: 10.4, cockZ: 26, pitchMax: 0.55, mass: 330000, fus: [[0, 24], [0, 10], [0, -4], [0, -18]], fusR: 4.3 }
});
const JET_COL = { white: '#f3f4f6', wing: '#c9ccd1', misc: '#d7dade' };
function jetBase(key) {
  return cached('jet:' + key, () => {
    const D = MESH_JETS[key];
    const pb = b64u8(D.p), q = new Int16Array(pb.buffer, 0, pb.length >> 1), ib = b64u8(D.i), ix = new Uint16Array(ib.buffer, 0, ib.length >> 1), mt = b64u8(D.m);
    let uv = null; if (D.uv) { const ub = b64u8(D.uv); uv = new Uint16Array(ub.buffer, 0, ub.length >> 1); }
    let tex = null;
    if (D.tex) { tex = new THREE.TextureLoader().load(D.tex); tex.encoding = THREE.sRGBEncoding; tex.flipY = false; tex.anisotropy = 4; }
    return { D, q, ix, mt, uv, tex };
  });
}
// one jet in a livery: c1 on the engines, c2 on the tail; forward +z, origin on the ground under the middle.
// Landing gear goes in g.gear so it can fold away in flight.
function buildJetModel(key, c1, c2) {
  const B = jetBase(key), { D, q, ix, mt, uv, tex } = B, R = D.r, d = D.d, M = planeMats();
  const g = new THREE.Group(); g.gear = new THREE.Group(); g.add(g.gear);
  const A1 = C(c1), A2 = C(c2), W = C(JET_COL.white), WG = C(JET_COL.wing), MI = C(JET_COL.misc);
  const finY = (d.fy1 || d.H * 0.5) + 0.4, finZ = d.zr + d.len * 0.24;
  const parts = {};
  for (let t = 0; t < mt.length; t++) {
    let role = R[mt[t]]; const gear = role.startsWith('g_'); if (gear) role = role.slice(2);
    const a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2];
    const cy = (q[a * 3 + 1] + q[b * 3 + 1] + q[c * 3 + 1]) / 1500, cz = (q[a * 3 + 2] + q[b * 3 + 2] + q[c * 3 + 2]) / 1500;
    let col = null;
    if (role === 'tex' || role === 'fus' || role === 'fin' || role === 'wing') col = role === 'fin' || (role === 'tex' && cy > finY && cz < finZ) ? A2 : role === 'wing' ? WG : (role === 'tex' ? new THREE.Color(1, 1, 1) : W);
    else if (role === 'eng') col = A1;
    else if (role === 'misc') col = MI;
    const k = (gear ? 'g' : '') + (role === 'tex' ? 'tex' : col ? 'col' : role);
    const p = parts[k] || (parts[k] = { pos: [], uv: [], col: [], role });
    for (const v of [a, b, c]) {
      p.pos.push(q[v * 3] / 500, q[v * 3 + 1] / 500, q[v * 3 + 2] / 500);
      if (role === 'tex' && uv) p.uv.push(uv[v * 2] / 65535, uv[v * 2 + 1] / 65535);
      if (col) p.col.push(col.r, col.g, col.b);
    }
  }
  const mats = {
    tex: () => JET_MATS.tex[key] || (JET_MATS.tex[key] = new THREE.MeshStandardMaterial({ map: B.tex, vertexColors: true, roughness: 0.38, metalness: 0.15 })),
    col: () => JET_MATS.col || (JET_MATS.col = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 })),
    dark: () => M.dark, metal: () => M.metal, tyre: () => M.tyre
  };
  for (const [k, p] of Object.entries(parts)) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
    if (p.uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
    if (p.col.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
    creaseNormals(geo, 40); geo.computeBoundingSphere();
    const kind = k.replace(/^g/, ''), m = new THREE.Mesh(geo, (mats[kind] || mats.col)());
    m.castShadow = true; m.receiveShadow = true;
    (k[0] === 'g' && k !== 'gtex' ? g.gear : k === 'gtex' ? g.gear : g).add(m);
  }
  if (key === 'jumbo') {   // the wide-body model comes without wheels: give it a nose gear and four main bogies
    const fy = 4.8;
    const leg = (x, z, n) => {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, fy, 8), M.metal); s.position.set(x, fy / 2 + 0.5, z); g.gear.add(s);
      for (let i = 0; i < n; i++) for (const dx of [-0.55, 0.55]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.42, 14).rotateZ(Math.PI / 2), M.tyre); w.position.set(x + dx, 0.62, z + (i - (n - 1) / 2) * 1.5); w.castShadow = true; g.gear.add(w); }
    };
    leg(0, 22, 1); for (const x of [-4.6, -1.8, 1.8, 4.6]) leg(x, x * x > 10 ? -1.5 : -5, 2);
  }
  return g;
}
const JET_MATS = { tex: {}, col: null };
// gate liners, Perth terminals and the low pass all use the real passenger jet now
function buildAirliner(c1, c2, parked) {
  const g = buildJetModel('liner', c1, c2);
  if (parked) { g.gear.visible = true; }
  return g;
}
