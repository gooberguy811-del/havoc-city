// =====================================================================
//  REAL PEOPLE: textured, skinned characters (50d-ped-data.js) driven by the ped skeleton
// =====================================================================
// Every model is one InstancedMesh per level of detail. Each frame, every person drawn gets a row in a float texture
// holding the matrices (3x4) of its ten body parts; the vertex shader reads its row (aRow) and skins the mesh.
// The parts follow the same skeleton points as the blocky people, so walking, ragdolls, dismemberment and the splat all work.
const PSK = { W: 40, models: [], adults: [], child: -1, fams: [], ok: false, LOD_D: 30 };
const PSK_LIMB_BONES = { armL: [2, 3], armR: [4, 5], legL: [6, 7], legR: [8, 9], head: [1] };
const PSK_GLSL = `attribute float aRow;\nattribute float aBones;\nattribute float aW;\nuniform sampler2D pskTex;\nuniform vec2 pskSize;
vec4 pskTx(float c) { return texture2D(pskTex, vec2((c + 0.5) / pskSize.x, (aRow + 0.5) / pskSize.y)); }
mat4 pskBone(float b) { vec4 r0 = pskTx(b * 3.0), r1 = pskTx(b * 3.0 + 1.0), r2 = pskTx(b * 3.0 + 2.0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0); }
vec3 pskNormal(mat3 m, vec3 n) { vec3 c = mat3(cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1])) * n; return dot(c, c) > 1e-12 ? normalize(c) : n; }   // cofactor: right under squash and stretch
mat4 pskMat() { float b1 = floor(aBones / 16.0), b0 = aBones - b1 * 16.0; return pskBone(b0) * aW + pskBone(b1) * (1.0 - aW); }\n`;
// bullet holes and stumps: up to 8 per person, texels 32-39 of its row, in the model's own rest-pose space so they move with the skin.
// Each is (x, y, z, n + r): r the hole's radius (under 1 m), n the length in cm of the blood that has run down from it.
const PSK_WOUND_GLSL = `float pskWet = 0.0, pskHole = 0.0, pskRing = 0.0;
for (int i = 0; i < 8; i++) {
  vec4 w = texture2D(pskTex, vec2((32.5 + float(i)) / pskSize.x, (vPskB.w + 0.5) / pskSize.y));
  if (w.w <= 0.0) break;
  float r = fract(w.w), run = floor(w.w) * 0.01; vec3 q = vPskB.xyz - w.xyz; float d = length(q);
  float wob = 1.0 + 0.5 * sin(q.y * 41.0 + w.x * 97.0) + 0.25 * sin(q.y * 113.0 + w.z * 61.0);
  float edge = r * (2.1 + 0.55 * sin(atan(q.y, q.x + q.z) * 5.0 + w.y * 40.0) + 0.25 * sin(atan(q.y, q.x + q.z) * 11.0 + w.x * 70.0));
  float stain = 1.0 - smoothstep(edge * 0.82, edge, d);
  float trail = q.y < 0.0 ? (1.0 - smoothstep(run * 0.6, run + 0.001, -q.y)) * (1.0 - smoothstep(r * 0.28, r * 0.5, length(q.xz) / wob)) : 0.0;
  pskWet = max(pskWet, max(stain, trail));
  pskRing = max(pskRing, smoothstep(r * 0.42, r * 0.58, d) * (1.0 - smoothstep(r * 0.62, r * 0.95, d)));
  pskHole = max(pskHole, 1.0 - smoothstep(r * 0.4, r * 0.56, d));
}
`;
// potato mode: the same holes, cut potato with butter running out of them (drawn over the potato skin)
const PSK_WOUND_POT = `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.62, 0.1), pskWet * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.9, 0.62), max(pskRing, pskHole));\n`;
// the clothes (where the model's mask says) get each person's own hue and shade, rotated in YIQ so skin and faces stay put
const PSK_FRAG = `#include <map_fragment>
vec4 pm = texture2D(pskMask, vUv); vec3 pc = diffuseColor.rgb;
if (vPsk.w != 0.0) pc = mix(pc, vPsk.w < 0.0 ? pc * vec3(0.4, 0.34, 0.31) : min(pc * vec3(1.2, 1.13, 1.08), vec3(1.0)), abs(vPsk.w) * pm.g);   // skin tone (the bodies' masks say where the skin is)
float pY = dot(pc, vec3(0.299, 0.587, 0.114)), pI = dot(pc, vec3(0.596, -0.274, -0.322)), pQ = dot(pc, vec3(0.211, -0.523, 0.312));
float pcs = cos(vPsk.y), psn = sin(vPsk.y); vec2 pIQ = vec2(pI * pcs - pQ * psn, pI * psn + pQ * pcs);
vec3 ph = max(vec3(pY + 0.956 * pIQ.x + 0.621 * pIQ.y, pY - 0.272 * pIQ.x - 0.647 * pIQ.y, pY - 1.106 * pIQ.x + 1.703 * pIQ.y) * vPsk.z, 0.0);
ph = mix(ph, vPskT.rgb * clamp(pY * 4.0, 0.3, 1.6), vPskT.a);   // a uniform (police navy...): its colour, with the cloth's own folds and shading
diffuseColor.rgb = mix(mix(pc, ph, pm.r), vec3(0.32, 0.015, 0.012), vPsk.x);
` + PSK_WOUND_GLSL + `
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.012, 0.014), pskWet * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.04, 0.035), pskRing * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.0, 0.0), pskHole);`;
function pskPatch(mat, fam, kind, mask) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.pskTex = fam.uTex; sh.uniforms.pskSize = fam.uSize;
    if (kind === 'std') sh.uniforms.pskMask = { value: mask };
    let v = PSK_GLSL + (kind === 'std' ? 'varying vec4 vPsk;\nvarying vec4 vPskT;\nvarying vec4 vPskB;\n' : '') + sh.vertexShader;
    if (kind === 'depth') v = v.replace('#include <begin_vertex>', 'mat4 skM = pskMat();\nvec3 transformed = (skM * vec4(position, 1.0)).xyz;');
    else {
      v = v.replace('#include <beginnormal_vertex>', 'mat4 skM = pskMat();\nvec3 objectNormal = pskNormal(mat3(skM), normal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = (skM * vec4(position, 1.0)).xyz;' + (kind === 'std' ? '\nvPsk = pskTx(30.0); vPskT = pskTx(31.0); vPskB = vec4(position, aRow);' : ''));
    }
    sh.vertexShader = v;
    if (kind === 'std') sh.fragmentShader = 'varying vec4 vPsk;\nvarying vec4 vPskT;\nvarying vec4 vPskB;\nuniform sampler2D pskMask;\nuniform sampler2D pskTex;\nuniform vec2 pskSize;\n' + sh.fragmentShader.replace('#include <map_fragment>', PSK_FRAG)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, pskWet);');   // wet blood shines
    potPatch(sh, null, kind === 'std' ? POT_PSK_FRAG + PSK_WOUND_POT : '');   // potato mode (69p-potato.js)
  };
  mat.customProgramCacheKey = () => 'psk-' + kind + potKey();
  return mat;
}
function pskGeo(L) {
  const g = new THREE.BufferGeometry(), pb = b64u8(L.p), q = new Int16Array(pb.buffer, 0, pb.length >> 1), P = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) P[i] = q[i] * 0.001;
  const nb = b64u8(L.n), ub = b64u8(L.u), ib = b64u8(L.i);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nb.buffer, 0, nb.length), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(ub.buffer, 0, ub.length >> 1), 2, true));
  g.setAttribute('aBones', new THREE.BufferAttribute(b64u8(L.b), 1, false));
  g.setAttribute('aW', new THREE.BufferAttribute(b64u8(L.w), 1, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(ib.buffer, 0, ib.length >> 1), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}
// bind data: each part's two joints, its direction and length, and the torso's frame
function pskBind(D) {
  const b = D.bind, parts = [];
  for (let k = 0; k < 10; k++) {
    const A = [b[k * 6], b[k * 6 + 1], b[k * 6 + 2]], B = [b[k * 6 + 3], b[k * 6 + 4], b[k * 6 + 5]], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(d[0], d[1], d[2]) || 1e-4;
    parts.push({ A, d: [d[0] / l, d[1] / l, d[2] / l], len: l });
  }
  const y = parts[0].d, x = D.lat.slice(), xd = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  for (let i = 0; i < 3; i++) x[i] -= y[i] * xd;
  const xl = Math.hypot(x[0], x[1], x[2]) || 1; for (let i = 0; i < 3; i++) x[i] /= xl;
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return { parts, F: [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], shoulder: Math.abs(parts[2].A[0]) };   // F: row-major 3x3, columns x y z
}
function pskInit() {
  if (PSK.models.length || typeof PED_MODELS === 'undefined') return;
  const cap = renderer.capabilities;
  PSK.ok = !!(cap.isWebGL2 || cap.floatVertexTextures);
  if (!PSK.ok) return;
  const loader = new THREE.TextureLoader();
  for (const [name, D] of Object.entries(PED_MODELS)) {
    const map = loader.load(D.tex); map.encoding = THREE.sRGBEncoding; map.anisotropy = 4;
    const mask = D.mask ? loader.load(D.mask) : new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const M = { name, h: D.h, geo: D.lod.map(pskGeo), bind: pskBind(D), map, mask }; M.head = pskHeadBox(M.geo[0]); PSK.models.push(M);
    if (name === 'child') PSK.child = PSK.models.length - 1; else PSK.adults.push(PSK.models.length - 1);
  }
}
// the head's size and place in the model (hair and all), from the vertices that move with the head: where hats and glasses go
function pskHeadBox(g) {
  const P = g.attributes.position.array, Bn = g.attributes.aBones.array, Wt = g.attributes.aW.array, xs = [], ys = [], zs = [];
  for (let i = 0; i < Bn.length; i++) { const b0 = Bn[i] & 15, b1 = Bn[i] >> 4, w = Wt[i] / 255; if ((b0 === 1 && w > 0.6) || (b1 === 1 && w < 0.4)) { xs.push(P[i * 3]); ys.push(P[i * 3 + 1]); zs.push(P[i * 3 + 2]); } }
  const q = (a, f) => { a.sort((u, v) => u - v); return a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))]; };
  if (xs.length < 20) return { cx: 0, top: 1.7, cz: 0, w: 0.17, d: 0.21, eye: 1.6, front: 0.1 };
  const x0 = q(xs, 0.02), x1 = q(xs, 0.98), z0 = q(zs, 0.02), z1 = q(zs, 0.98), y0 = q(ys, 0.02), y1 = q(ys, 0.995);
  return { cx: (x0 + x1) / 2, top: y1, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, eye: y1 - (y1 - y0) * 0.5, front: z1, bot: y0 };
}
// a family: the people drawn together (the street, or the school kids), with its own matrix texture and meshes
function pskFamily(models, maxRows) {
  const F = { rows: Math.min(64, maxRows), maxRows, n: 0, sets: {}, list: [], uTex: { value: null }, uSize: { value: new THREE.Vector2() }, open: false };
  pskGrow(F, F.rows);
  for (const mi of models) {
    const M = PSK.models[mi]; F.sets[mi] = [];
    for (let l = 0; l < M.geo.length; l++) {
      const base = M.geo[l], g = new THREE.BufferGeometry();   // shares the model's buffers, adds this set's rows
      for (const a in base.attributes) g.setAttribute(a, base.attributes[a]);
      g.setIndex(base.index); g.boundingSphere = base.boundingSphere;
      const row = new THREE.InstancedBufferAttribute(new Float32Array(maxRows), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row);
      const mesh = new THREE.InstancedMesh(g, pskPatch(new THREE.MeshStandardMaterial({ map: M.map, roughness: 0.86, metalness: 0 }), F, 'std', M.mask), maxRows);
      mesh.customDepthMaterial = pskPatch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), F, 'depth');
      for (let i = 0; i < maxRows; i++) mesh.setMatrixAt(i, _skI);   // the skinning does the placing
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = false;
      const S = { mesh, row, n: 0, hot: null }; F.sets[mi].push(S); F.list.push(S);
    }
  }
  PSK.fams.push(F);
  return F;
}
const _skI = new THREE.Matrix4();
function pskSetGeo(S, base, map) {
  const g = new THREE.BufferGeometry(), old = S.mesh.geometry;
  for (const a in base.attributes) g.setAttribute(a, base.attributes[a]);
  g.setIndex(base.index); g.boundingSphere = base.boundingSphere; g.setAttribute('aRow', S.row);
  S.mesh.geometry = g; old.dispose();
  if (map) { S.mesh.material.map = map; S.mesh.material.needsUpdate = true; }
}
function pskAddTo(F, parent) { if (F) for (const S of F.list) parent.add(S.mesh); }
function pskGrow(F, rows) {
  const old = F.data, tex = F.tex;
  F.rows = rows; F.data = new Float32Array(PSK.W * rows * 4); if (old) F.data.set(old.subarray(0, Math.min(old.length, F.data.length)));
  F.tex = new THREE.DataTexture(F.data, PSK.W, rows, THREE.RGBAFormat, THREE.FloatType); F.tex.magFilter = F.tex.minFilter = THREE.NearestFilter; F.tex.generateMipmaps = false; F.tex.flipY = false; F.tex.needsUpdate = true;
  if (tex) tex.dispose();
  F.uTex.value = F.tex; F.uSize.value.set(PSK.W, rows);
}
function pskBegin(F) { if (!F) return; F.pass = (F.pass || 0) + 1; F.n = 0; F.open = true; for (const S of F.list) S.n = 0; if (F === PED.skin) pskGearBegin(); }
function pskEnd(F) {
  if (!F) return;
  F.open = false; if (F === PED.skin) pskGearEnd();
  for (const S of F.list) { const m = S.mesh; m.count = S.n; m.visible = S.n > 0; if (S.n) { S.row.updateRange.offset = 0; S.row.updateRange.count = S.n; S.row.needsUpdate = true; } }
  if (F.n) F.tex.needsUpdate = true;
}
function pskHideAll(F) { if (!F) return; pskBegin(F); pskEnd(F); }
// ---------- the maths: 3x3 rotations in row-major Float64Arrays ----------
const _skR = Array.from({ length: 10 }, () => new Float64Array(9)), _skS = new Float64Array(9), _skT = new Float64Array(9), _skv = new Float64Array(3), _skw = new Float64Array(3);
function pskMul(A, B, out) {   // out = A * B
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) _skT[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  out.set(_skT);
}
function pskApply(R, v, out) { const x = v[0], y = v[1], z = v[2]; out[0] = R[0] * x + R[1] * y + R[2] * z; out[1] = R[3] * x + R[4] * y + R[5] * z; out[2] = R[6] * x + R[7] * y + R[8] * z; }
function pskSwing(u, v, out) {   // the smallest rotation taking unit u onto unit v
  const c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  let kx = u[1] * v[2] - u[2] * v[1], ky = u[2] * v[0] - u[0] * v[2], kz = u[0] * v[1] - u[1] * v[0];
  if (c < -0.9999) {   // straight back: half a turn about any axis square to u
    const ax = Math.abs(u[0]) < 0.9 ? 1 : 0, ay = 1 - ax; kx = -u[2] * ay; ky = u[2] * ax; kz = u[0] * ay - u[1] * ax;
    const l = Math.hypot(kx, ky, kz) || 1; kx /= l; ky /= l; kz /= l;
    out[0] = 2 * kx * kx - 1; out[1] = 2 * kx * ky; out[2] = 2 * kx * kz; out[3] = 2 * ky * kx; out[4] = 2 * ky * ky - 1; out[5] = 2 * ky * kz; out[6] = 2 * kz * kx; out[7] = 2 * kz * ky; out[8] = 2 * kz * kz - 1;
    return;
  }
  const f = 1 / (1 + c);
  out[0] = 1 - (ky * ky + kz * kz) * f; out[1] = -kz + kx * ky * f; out[2] = ky + kx * kz * f;
  out[3] = kz + kx * ky * f; out[4] = 1 - (kx * kx + kz * kz) * f; out[5] = -kx + ky * kz * f;
  out[6] = -ky + kx * kz * f; out[7] = kx + ky * kz * f; out[8] = 1 - (kx * kx + ky * ky) * f;
}
// write part k: x -> R * S * (x - A) + a, with S stretching along the bind direction to the skeleton's length
function pskWrite(D, o, R, part, ax, ay, az, len, mu) {
  const d = part.d, sg = clamp(len / part.len, 0.6 * mu, 1.5 * mu), e = sg - mu;
  pskApply(R, d, _skv);
  for (let i = 0; i < 3; i++) {
    const r0 = mu * R[i * 3] + e * _skv[i] * d[0], r1 = mu * R[i * 3 + 1] + e * _skv[i] * d[1], r2 = mu * R[i * 3 + 2] + e * _skv[i] * d[2];
    const t = (i === 0 ? ax : i === 1 ? ay : az) - (r0 * part.A[0] + r1 * part.A[1] + r2 * part.A[2]);
    D[o + i * 4] = r0; D[o + i * 4 + 1] = r1; D[o + i * 4 + 2] = r2; D[o + i * 4 + 3] = t;
  }
}
function pskCollapse(D, o, x, y, z) { for (let i = 0; i < 12; i++) D[o + i] = 0; D[o + 3] = x; D[o + 7] = y; D[o + 11] = z; }
function pskRow(F) {
  if (F.n >= F.rows) { if (F.rows >= F.maxRows) return -1; pskGrow(F, Math.min(F.maxRows, F.rows * 2)); }
  return F.n++;
}
const _skDir = new Float64Array(3), _skPar = new Float64Array(3);
// limb part k from skeleton points a -> b, swinging from its parent's rotation
function pskLimb(D, o, M, k, par, P, a, b, mu) {
  const part = M.bind.parts[k], ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
  let dx = P[b * 3] - ax, dy = P[b * 3 + 1] - ay, dz = P[b * 3 + 2] - az; const L = Math.hypot(dx, dy, dz);
  pskApply(_skR[par], part.d, _skPar);
  if (L < 1e-5) _skDir.set(_skPar); else { _skDir[0] = dx / L; _skDir[1] = dy / L; _skDir[2] = dz / L; }
  pskSwing(_skPar, _skDir, _skS); pskMul(_skS, _skR[par], _skR[k]);
  pskWrite(D, o + k * 12, _skR[k], part, ax, ay, az, L < 1e-5 ? part.len * mu : L, mu);
}
// draw person p (model p.model) from points P (world) with limb ends (detached limbs have their own points)
function pskDraw(p, P, ends) {
  const F = p.skin, M = PSK.models[p.model], sets = F && F.sets[p.model]; if (!sets) return;
  const dc = Math.hypot(P[24] - camera.position.x, P[25] - camera.position.y, P[26] - camera.position.z), lod = dc < PSK.LOD_D || M.geo.length < 2 ? 0 : 1;
  const S = sets[lod], r = pskRow(F); if (r < 0) return;
  const D = F.data, o = r * PSK.W * 4, mu = p.mu || 1, B = M.bind;
  p.pskF = F; p.pskO = o; p.pskP = F.pass;   // where this person's parts were last written (bullet holes are placed from it)
  // torso: its frame from pelvis -> neck and the shoulder line
  const px = P[24], py = P[25], pz = P[26];
  let yx = P[3] - px, yy = P[4] - py, yz = P[5] - pz; const tl = Math.hypot(yx, yy, yz) || 1e-4; yx /= tl; yy /= tl; yz /= tl;
  let xx = P[6] - P[9], xy = P[7] - P[10], xz = P[8] - P[11]; const xd = xx * yx + xy * yy + xz * yz; xx -= yx * xd; xy -= yy * xd; xz -= yz * xd;
  let xl = Math.hypot(xx, xy, xz); if (xl < 1e-6) { xx = 1; xy = 0; xz = 0; xl = 1; } xx /= xl; xy /= xl; xz /= xl;
  const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx, Fb = B.F, R0 = _skR[0];
  // R = Fr * Fb^T
  const Fr = [xx, yx, zx, xy, yy, zy, xz, yz, zz];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R0[i * 3 + j] = Fr[i * 3] * Fb[j * 3] + Fr[i * 3 + 1] * Fb[j * 3 + 1] + Fr[i * 3 + 2] * Fb[j * 3 + 2];
  pskWrite(D, o, R0, B.parts[0], px, py, pz, tl, mu);
  pskLimb(D, o, M, 1, 0, P, ends.head[0], ends.head[1], mu);
  pskLimb(D, o, M, 2, 0, P, ends.uaL[0], ends.uaL[1], mu); pskLimb(D, o, M, 3, 2, P, ends.laL[0], ends.laL[1], mu);
  pskLimb(D, o, M, 4, 0, P, ends.uaR[0], ends.uaR[1], mu); pskLimb(D, o, M, 5, 4, P, ends.laR[0], ends.laR[1], mu);
  pskLimb(D, o, M, 6, 0, P, ends.ulL[0], ends.ulL[1], mu); pskLimb(D, o, M, 7, 6, P, ends.llL[0], ends.llL[1], mu);
  pskLimb(D, o, M, 8, 0, P, ends.ulR[0], ends.ulR[1], mu); pskLimb(D, o, M, 9, 8, P, ends.llR[0], ends.llR[1], mu);
  D[o + 120] = p.blood || 0; D[o + 121] = p.hue || 0; D[o + 122] = p.shade || 1; D[o + 123] = p.tone || 0;
  const T = p.tint; if (T) { D[o + 124] = T[0]; D[o + 125] = T[1]; D[o + 126] = T[2]; D[o + 127] = T[3]; } else D[o + 127] = 0;
  const Wd = p.wounds; for (let i = 0; i < 8; i++) { const b = o + 128 + i * 4, w = Wd && Wd[i]; if (!w) { D[b + 3] = 0; break; } D[b] = w.x; D[b + 1] = w.y; D[b + 2] = w.z; D[b + 3] = Math.floor(w.run * 100) + w.r; }
  const R = p.rag;
  if (R && R.splat) pskSquash(D, o, R.splat, B, px, pz);
  S.row.array[S.n++] = r;
  if (p.gear) pskGearDraw(p, M, D, o, R && R.det && R.det.head ? 'body' : null);
  // dismembered: the limb flies on its own instance; on the body it shrinks into the stump
  if (R && R.det) for (const name in R.det) {
    const bones = PSK_LIMB_BONES[name], j = LIMBS[name].j, ni = name === 'head' ? R.ends.head[0] : R.ends[LIMBS[name].mesh][0];
    const r2 = pskRow(F); if (r2 < 0) break;
    const o2 = r2 * PSK.W * 4;
    D.copyWithin(o2, o, o + PSK.W * 4);
    for (let k = 0; k < 10; k++) if (!bones.includes(k)) pskCollapse(D, o2 + k * 12, P[ni * 3], P[ni * 3 + 1], P[ni * 3 + 2]);
    if (name === 'head' && p.gear) pskGearDraw(p, M, D, o2, 'head');   // the hat goes with the head
    for (const k of bones) pskCollapse(D, o + k * 12, P[j * 3], P[j * 3 + 1], P[j * 3 + 2]);
    S.row.array[S.n++] = r2;
  }
}
// the splat: flatten every part onto the ground (parts still sticking up squash about themselves)
function pskSquash(D, o, Sp, B, cx, cz) {
  for (let k = 0; k < 10; k++) {
    const b = o + k * 12, A = B.parts[k].A, jy = D[b + 4] * A[0] + D[b + 5] * A[1] + D[b + 6] * A[2] + D[b + 7], py = jy > Sp.y + 0.7 ? jy : Sp.y;
    for (let c = 0; c < 4; c++) { D[b + c] *= 1.2; D[b + 8 + c] *= 1.2; D[b + 4 + c] *= Sp.f; }
    D[b + 3] -= 0.2 * cx; D[b + 11] -= 0.2 * cz; D[b + 7] += py - py * Sp.f;
  }
}
// the thermal view of the gunship: draw the people again in the marker colour (called with the scene's override cleared)
function pskHotPass(hotMat) {
  const live = [];
  for (const F of PSK.fams) for (const S of F.list) if (S.mesh.visible && S.mesh.count) live.push([F, S]);
  PSK.hotN = live.length; if (!live.length) return;
  for (const [F, S] of live) {
    if (!S.hot) S.hot = pskPatch(hotMat.clone(), F, 'flat');
    S.mat = S.mesh.material; S.mesh.material = S.hot; S.mesh.layers.enable(2);
  }
  if (!PSK.lit2) { PSK.lit2 = true; scene.traverse(o => { if (o.isLight) o.layers.enable(2); }); }
  camera.layers.set(2); renderer.render(scene, camera);
  for (const [, S] of live) { S.mesh.material = S.mat; S.mesh.layers.disable(2); }
}
// which model a new person wears (-1: the blocky look)
function pskPick(kind) {
  if (!PSK.ok || settings.people === 'simple' || !PSK.adults.length) return -1;
  if (kind === 'cop' && HUM.cops.length) return pick(HUM.cops);   // the police bodies, in uniform
  if (kind === 'cop' || kind === 'rider') { const ok = kind === 'cop' ? PSK_COP_OK : PSK_RIDER_OK, c = PSK.adults.filter(i => ok.includes(PSK.models[i].name)); return c.length ? pick(c) : -1; }   // (not the busker: his guitar is part of him)
  return kind === 'civ' ? pick(PSK.adults) : -1;
}
const PSK_COP_OK = ['fruit', 'drink'], PSK_RIDER_OK = ['fruit', 'drink', 'elderly'];
// what they wear for who they are: police navy and the cap; now and then a cap or sunglasses on anyone else
function pskDress(p, kind) {
  if (kind === 'cop') { if (!PSK.models[p.model].human) p.tint = pskTint('#1b2a4a', 1); else p.tone = rand(-0.75, 0.4); p.hue = 0; p.shade = 1; p.gear = [{ id: 'pcap' }]; return; }
  const g = []; if (Math.random() < 0.12) g.push({ id: 'cap', col: pick(['#1f3d6b', '#b3262b', '#202226', '#f2f2f2', '#3f5f45', '#d8b24a']) }); if (Math.random() < 0.14) g.push({ id: 'shades' });
  p.gear = g.length ? g : null;
}
// size the skeleton to the model: its height, its shoulder width
function pskFit(p, mi, scale) {
  const M = PSK.models[mi]; p.model = mi;
  p.scale = M.h / 1.83 * scale; p.mu = scale; p.fat = M.bind.shoulder / (0.21 * p.scale); p.blood = 0; p.tint = null; p.gear = null; p.tone = 0; pskLook(p);
}
// own clothes: a third keep the model's colours, the rest get a new hue; all get lighter or darker
function pskLook(p) { p.hue = Math.random() < 0.3 ? 0 : rand(0.5, 5.8); p.shade = rand(0.65, 1.3); }

// ---------- worn gear: police caps, motorbike helmets, sun hats, caps and sunglasses ----------
// Each piece is one instanced mesh, built around the top of a head (y up, z forward; an adult head 0.17 wide, 0.21
// deep) or around the eyes, and placed on the head bone of whoever wears it every frame.
const PSK_GEAR = { pieces: {}, list: [], ok: false };
const PSK_WEAR = {   // what each thing is made of: [piece, tinted with the wearer's colour]
  pcap: [['pcap', false]], helmet: [['helmet', true], ['visor', false]], sunhat: [['sunhat', false], ['hatband', true]],
  cap: [['cap', true]], shades: [['shades', false]],
  beanie: [['beanie', true]], bucket: [['bucket', true]], cowboy: [['cowboy', true], ['cowband', false]], tophat: [['tophat', false], ['topband', true]],
  specs: [['specs', false]], aviators: [['aviators', false]], earrings: [['earrings', true]], backpack: [['backpack', true], ['straps', false]]
};
const PSK_GEAR_AT = { shades: 'eyes', specs: 'eyes', aviators: 'eyes', earrings: 'eyes', backpack: 'back', straps: 'back' };   // where each piece sits (the rest: the crown)
function pskGearGeo(id) {
  const parts = [], col = (g, hex) => { const c = C(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g.index ? g.toNonIndexed() : g); return g; };
  const at = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz))); return g; };
  if (id === 'pcap') {   // WA-style police cap: navy crown, chequered band, black peak, a badge
    col(at(new THREE.CylinderGeometry(0.122, 0.104, 0.085, 20), 0, -0.012, -0.005), '#1a2440');
    col(at(new THREE.CylinderGeometry(0.123, 0.123, 0.008, 20), 0, 0.03, -0.005), '#141b30');
    for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; col(at(new THREE.BoxGeometry(0.034, 0.026, 0.006), Math.sin(a) * 0.106, -0.042, Math.cos(a) * 0.106 - 0.005, 0, a, 0), k % 2 ? '#f2f2f2' : '#1a2a6a'); }
    col(at(new THREE.CylinderGeometry(0.1, 0.1, 0.008, 18, 1, false, -Math.PI / 2, Math.PI), 0, -0.058, 0.07, 0.28, 0, 0, 1, 1, 0.62), '#0b0c10');
    col(at(new THREE.BoxGeometry(0.03, 0.034, 0.008), 0, -0.012, 0.118, -0.1), '#d8b54a');
  } else if (id === 'helmet') {   // shell over the top and back, a chin bar in front (the visor fills the gap)
    col(at(new THREE.SphereGeometry(0.14, 22, 14, 0, Math.PI * 2, 0, 1.9), 0, -0.1, -0.008, 0, 0, 0, 1.0, 1.04, 1.1), '#ffffff');
    col(at(new THREE.SphereGeometry(0.142, 18, 8, Math.PI / 2 - 0.95, 1.9, 1.9, 0.55), 0, -0.1, -0.008, 0, 0, 0, 1.0, 1.04, 1.1), '#ffffff');
    col(at(new THREE.SphereGeometry(0.143, 22, 4, Math.PI / 2 + 1.0, Math.PI * 2 - 2.0, 1.9, 0.5), 0, -0.1, -0.008, 0, 0, 0, 1.0, 1.04, 1.1), '#ffffff');
    col(at(new THREE.CylinderGeometry(0.132, 0.126, 0.014, 22, 1, true), 0, -0.235, -0.02, 0, 0, 0, 1, 1, 1.08), '#1a1b1e');
  } else if (id === 'visor') {
    col(at(new THREE.SphereGeometry(0.146, 16, 8, Math.PI / 2 - 0.78, 1.56, 1.02, 0.9), 0, -0.1, -0.006, 0, 0, 0, 1.02, 1.05, 1.12), '#16191e');
  } else if (id === 'sunhat') {
    col(at(new THREE.CylinderGeometry(0.098, 0.106, 0.095, 20), 0, -0.018, -0.004), '#d9c27e');
    col(at(new THREE.CylinderGeometry(0.235, 0.24, 0.01, 30), 0, -0.064, -0.004), '#cfb56e');
  } else if (id === 'hatband') {
    col(at(new THREE.CylinderGeometry(0.108, 0.108, 0.024, 20, 1, true), 0, -0.05, -0.004), '#ffffff');
  } else if (id === 'cap') {
    col(at(new THREE.SphereGeometry(0.108, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, -0.07, -0.004, 0, 0, 0, 1.02, 0.95, 1.05), '#ffffff');
    col(at(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 16, 1, false, -Math.PI / 2, Math.PI), 0, -0.068, 0.09, 0.12, 0, 0, 1, 1, 0.85), '#e6e6e6');
  } else if (id === 'shades') {   // around the eyes
    for (const s of [-1, 1]) { col(at(new THREE.BoxGeometry(0.056, 0.036, 0.008), s * 0.034, 0, 0.004), '#0e1013'); col(at(new THREE.BoxGeometry(0.006, 0.008, 0.11), s * 0.07, 0.008, -0.05), '#22252b'); }
    col(at(new THREE.BoxGeometry(0.15, 0.01, 0.01), 0, 0.014, 0.004), '#22252b');
  } else if (id === 'beanie') {   // a knitted dome pulled down over the ears, with a turned-up cuff
    col(at(new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2 + 0.25), 0, -0.07, -0.006, 0, 0, 0, 1.0, 1.05, 1.08), '#ffffff');
    col(at(new THREE.CylinderGeometry(0.112, 0.11, 0.04, 18, 1, true), 0, -0.1, -0.006, 0, 0, 0, 1.03, 1, 1.1), '#e8e8e8');
  } else if (id === 'bucket') {   // a soft crown and a brim that slopes down
    col(at(new THREE.LatheGeometry([[0.0, 0.03], [0.09, 0.03], [0.104, 0.0], [0.11, -0.06], [0.112, -0.075], [0.16, -0.105], [0.165, -0.11]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 22), 0, -0.035, -0.006, 0, 0, 0, 1, 1, 1.06), '#ffffff');
  } else if (id === 'cowboy') {   // a pinched crown, and a wide brim curled up at the sides
    col(at(new THREE.LatheGeometry([[0.0, 0.075], [0.05, 0.068], [0.085, 0.085], [0.102, 0.06], [0.11, -0.02], [0.112, -0.055]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 22), 0, -0.02, -0.006, 0, 0, 0, 0.92, 1, 1.1), '#ffffff');
    const br = new THREE.RingGeometry(0.1, 0.205, 30, 3); br.rotateX(-Math.PI / 2); const q = br.attributes.position;
    for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i), r = Math.hypot(x, z), side = Math.abs(x) / (r || 1); q.setY(i, Math.pow(Math.max(0, r - 0.12), 2) * 5.5 * side * side - Math.pow(Math.max(0, r - 0.15), 2) * 1.5 * (1 - side * side)); }
    col(at(br, 0, -0.075, -0.006, 0, 0, 0, 0.92, 1, 1.1), '#f4f4f4');
    const under = br.clone(); under.rotateX(Math.PI); under.scale(1, -1, 1); col(at(under, 0, -0.0765, -0.006, 0, 0, 0, 0.92, 1, 1.1), '#e2e2e2');
  } else if (id === 'cowband') {
    col(at(new THREE.CylinderGeometry(0.1125, 0.1128, 0.022, 22, 1, true), 0, -0.062, -0.006, 0, 0, 0, 0.93, 1, 1.11), '#2a1d16');
  } else if (id === 'tophat') {
    col(at(new THREE.CylinderGeometry(0.098, 0.092, 0.17, 20), 0, 0.02, -0.006, 0, 0, 0, 1, 1, 1.12), '#16171a');
    col(at(new THREE.CylinderGeometry(0.098, 0.098, 0.004, 20), 0, 0.106, -0.006, 0, 0, 0, 1, 1, 1.12), '#16171a');
    col(at(new THREE.CylinderGeometry(0.155, 0.155, 0.01, 24), 0, -0.068, -0.006, 0, 0, 0, 1, 1, 1.12), '#16171a');
  } else if (id === 'topband') {
    col(at(new THREE.CylinderGeometry(0.0945, 0.0945, 0.03, 20, 1, true), 0, -0.045, -0.006, 0, 0, 0, 1.01, 1, 1.13), '#ffffff');
  } else if (id === 'specs') {   // thin rectangular frames
    for (const s of [-1, 1]) {
      for (const [w, h, x, y] of [[0.05, 0.005, 0, 0.016], [0.05, 0.005, 0, -0.016], [0.005, 0.036, -0.025, 0], [0.005, 0.036, 0.025, 0]]) col(at(new THREE.BoxGeometry(w, h, 0.005), s * 0.034 + x, y, 0.004), '#1a1b1e');
      col(at(new THREE.BoxGeometry(0.018, 0.005, 0.005), s * 0.067, 0.012, 0.004), '#1a1b1e');
      col(at(new THREE.BoxGeometry(0.005, 0.005, 0.11), s * 0.076, 0.012, -0.05, 0, -s * 0.05, 0), '#1a1b1e');
    }
    col(at(new THREE.BoxGeometry(0.02, 0.004, 0.005), 0, 0.01, 0.004), '#1a1b1e');
  } else if (id === 'aviators') {   // gold wire frames and dark teardrop lenses
    for (const s of [-1, 1]) {
      const pts = [];
      for (let k = 0; k < 28; k++) { const t = k / 28 * Math.PI * 2, sn = Math.sin(t), lo = sn < 0 ? 1 : 0; pts.push(new THREE.Vector2(s * (0.036 + Math.cos(t) * 0.029 + lo * sn * 0.007), -0.002 + sn * (lo ? 0.03 : 0.021))); }
      col(at(new THREE.ShapeGeometry(new THREE.Shape(pts)), 0, 0, 0.006), '#24282e');
      col(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(v => new THREE.Vector3(v.x, v.y, 0.0065)), true), 40, 0.0019, 4, true), '#c9a23a');
      col(at(new THREE.BoxGeometry(0.012, 0.004, 0.004), s * 0.069, 0.014, 0.005), '#c9a23a');
      col(at(new THREE.BoxGeometry(0.004, 0.004, 0.11), s * 0.076, 0.014, -0.05, 0, -s * 0.05, 0), '#c9a23a');
    }
    col(at(new THREE.BoxGeometry(0.024, 0.003, 0.004), 0, 0.019, 0.006), '#c9a23a');
    col(at(new THREE.BoxGeometry(0.03, 0.003, 0.004), 0, 0.006, 0.007), '#c9a23a');
  } else if (id === 'earrings') {   // studs on both lobes (around the eyes' anchor: the ears are back and down from it)
    for (const s of [-1, 1]) { col(at(new THREE.SphereGeometry(0.0055, 8, 6), s * 0.082, -0.037, -0.122), '#ffffff'); col(at(new THREE.TorusGeometry(0.009, 0.0016, 4, 12), s * 0.083, -0.05, -0.122, 0, Math.PI / 2, 0), '#ffffff'); }
  } else if (id === 'backpack') {   // on the back of the torso (its anchor: between the shoulder blades, z out of the back)
    col(at(new THREE.BoxGeometry(0.26, 0.34, 0.12), 0, -0.07, -0.06), '#ffffff');
    col(at(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 14, 1, false, 0, Math.PI), 0, 0.1, -0.06, Math.PI / 2, 0, Math.PI / 2, 1, 1, 0.98), '#ffffff');
    col(at(new THREE.BoxGeometry(0.2, 0.13, 0.05), 0, -0.14, -0.13), '#e6e6e6');
  } else if (id === 'straps') {
    // flat bands up the back, over the top of each shoulder and down the chest (y, z from the anchor; measured on the bodies)
    const path = [[-0.1, 0.006], [0.0, 0.008], [0.09, -0.002], [0.152, 0.03], [0.172, 0.06], [0.164, 0.098], [0.128, 0.148], [0.075, 0.182], [0.04, 0.19]];
    for (const s of [-1, 1]) for (let k = 1; k < path.length; k++) {
      const [y0, z0] = path[k - 1], [y1, z1] = path[k], dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dy, dz);
      col(at(new THREE.BoxGeometry(0.034, len + 0.006, 0.008), s * 0.1, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(dz, dy)), '#1c1d20');
    }
    col(at(new THREE.BoxGeometry(0.2, 0.02, 0.13), 0, -0.21, -0.06), '#1c1d20');
  }
  const g = mergeGeos(parts); g.computeVertexNormals(); return g;
}
function pskGearInit() {
  if (PSK_GEAR.ok) return; PSK_GEAR.ok = true;
  for (const id of ['pcap', 'helmet', 'visor', 'sunhat', 'hatband', 'cap', 'shades', 'beanie', 'bucket', 'cowboy', 'cowband', 'tophat', 'topband', 'specs', 'aviators', 'earrings', 'backpack', 'straps']) {
    const glossy = id === 'helmet' || id === 'visor' || id === 'shades' || id === 'aviators' || id === 'earrings';
    const mesh = new THREE.InstancedMesh(pskGearGeo(id), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: glossy ? 0.25 : 0.8, metalness: glossy ? 0.1 : 0 }), 320);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(320 * 3).fill(1), 3);
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = false;
    const P = { id, mesh, n: 0, at: PSK_GEAR_AT[id] || 'crown' }; PSK_GEAR.pieces[id] = P; PSK_GEAR.list.push(P);
  }
}
function pskGearAddTo(parent) { pskGearInit(); for (const P of PSK_GEAR.list) parent.add(P.mesh); }
function pskGearBegin() { for (const P of PSK_GEAR.list) P.n = 0; }
function pskGearEnd() { for (const P of PSK_GEAR.list) { const m = P.mesh; m.count = P.n; m.visible = P.n > 0; if (P.n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } }
// where a piece sits on this model (its head box): the top of the head, the eyes, or the back (on the torso bone)
function pskGearAnchor(M, at) {
  const k = at + 'M'; if (M[k]) return M[k];
  const H = M.head, fix = PSK_HEADFIX[M.name] || {}, s = (H.w / 0.17) * (fix.s || 1), sz = (H.d / 0.21) * (fix.sz || 1);
  const m = new THREE.Matrix4(), eyes = at === 'eyes';
  if (at === 'back') { const B = H.back || [H.cx, H.bot - 0.2, H.cz - 0.12], k = (H.bw || 0.34) / 0.34; m.compose(new THREE.Vector3(B[0], B[1], B[2]), new THREE.Quaternion(), new THREE.Vector3(k, k, k)); }
  else if (eyes) m.compose(new THREE.Vector3(H.cx, H.eye + (fix.ey || 0), H.front + (fix.ez || 0)), new THREE.Quaternion(), new THREE.Vector3(s * (fix.es || 1), s * (fix.es || 1), s * (fix.es || 1)));
  else m.compose(new THREE.Vector3(H.cx, H.top + (fix.ty || 0), H.cz + (fix.tz || 0)), new THREE.Quaternion(), new THREE.Vector3(s, s, sz));
  return (M[k] = m);
}
const PSK_HEADFIX = {};   // per-model nudges, metres
const _skG = new THREE.Matrix4(), _skTo = new THREE.Matrix4(), _skG2 = new THREE.Matrix4(), _skGC = new THREE.Color();
function pskGearDraw(p, M, D, o, only) {   // only: 'head' (a head on its own) or 'body' (a body without its head)
  const b = o + 12, t = o;   // the head bone and the torso, rows of a 3x4
  _skG.set(D[b], D[b + 1], D[b + 2], D[b + 3], D[b + 4], D[b + 5], D[b + 6], D[b + 7], D[b + 8], D[b + 9], D[b + 10], D[b + 11], 0, 0, 0, 1);
  _skTo.set(D[t], D[t + 1], D[t + 2], D[t + 3], D[t + 4], D[t + 5], D[t + 6], D[t + 7], D[t + 8], D[t + 9], D[t + 10], D[t + 11], 0, 0, 0, 1);
  for (const w of p.gear) {
    const list = PSK_WEAR[w.id]; if (!list) continue;
    for (const [pid, tinted] of list) {
      const P = PSK_GEAR.pieces[pid]; if (!P || P.n >= 320) continue;
      const back = P.at === 'back'; if (only && (only === 'head') === back) continue;
      _skG2.multiplyMatrices(back ? _skTo : _skG, pskGearAnchor(M, P.at)); P.mesh.setMatrixAt(P.n, _skG2);
      if (tinted) _skGC.set(w.col || '#ffffff').convertSRGBToLinear(); else _skGC.setRGB(1, 1, 1);
      P.mesh.setColorAt(P.n, _skGC); P.n++;
    }
  }
}
// sRGB hex -> the linear colour the shader wants, with how much of it (a uniform's tint)
function pskTint(hex, k = 1) { const c = C(hex); return [c.r, c.g, c.b, k]; }
// ---------- bullet holes: where a shot went into (and out of) the drawn body, in the model's rest-pose space ----------
const PSK_PART_R = [0.15, 0.11, 0.06, 0.05, 0.06, 0.05, 0.08, 0.06, 0.08, 0.06];   // about how thick each part is
const PSK_PART_LIMB = { 2: 'armL', 3: 'armL', 4: 'armR', 5: 'armR', 6: 'legL', 7: 'legL', 8: 'legR', 9: 'legR' };
const PSK_LIMB_PART = { armL: 2, armR: 4, legL: 6, legR: 8, head: 1 };
const _bhI = new Float64Array(9);
function pskInv(D, b, out) {   // the inverse of the 3x3 part of a written part matrix; returns its determinant
  const a = D[b], c = D[b + 1], e = D[b + 2], f = D[b + 4], g = D[b + 5], h = D[b + 6], i = D[b + 8], j = D[b + 9], k = D[b + 10];
  const A = g * k - h * j, B = h * i - f * k, Cc = f * j - g * i, det = a * A + c * B + e * Cc; if (Math.abs(det) < 1e-9) return 0;
  const r = 1 / det;
  out[0] = A * r; out[1] = (e * j - c * k) * r; out[2] = (c * h - e * g) * r;
  out[3] = B * r; out[4] = (a * k - e * i) * r; out[5] = (e * f - a * h) * r;
  out[6] = Cc * r; out[7] = (c * i - a * j) * r; out[8] = (a * g - c * f) * r;
  return det;
}
function pskPartVerts(M, k) {   // the rest-pose vertices that follow part k (built once per model)
  if (!M.partV) M.partV = [];
  if (M.partV[k]) return M.partV[k];
  const g = M.geo[0], P = g.attributes.position.array, B = g.attributes.aBones.array, Wt = g.attributes.aW.array, out = [];
  for (let i = 0; i < B.length; i++) { const b0 = B[i] & 15, b1 = B[i] >> 4; if ((Wt[i] >= 128 ? b0 : b1) === k) out.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }
  return (M.partV[k] = new Float32Array(out));
}
// the shot (through world point h, along unit d): which part it hit, and the skin where it went in and came out
function pskBodyHit(p, hx, hy, hz, dx, dy, dz) {
  const F = p.pskF; if (!F || !(p.model >= 0) || p.pskP !== F.pass) return null;
  const M = PSK.models[p.model], D = F.data, o = p.pskO, parts = M.bind.parts;
  let bk = -1, bd = 1e9, px = 0, py = 0, pz = 0, ux = 0, uy = 0, uz = 0;
  for (let k = 0; k < 10; k++) {
    const b = o + k * 12; if (!pskInv(D, b, _bhI)) continue;   // a limb that's come off is folded away on the body
    const I = _bhI, rx = hx - D[b + 3], ry = hy - D[b + 7], rz = hz - D[b + 11];
    const x = I[0] * rx + I[1] * ry + I[2] * rz, y = I[3] * rx + I[4] * ry + I[5] * rz, z = I[6] * rx + I[7] * ry + I[8] * rz;
    const pa = parts[k], ax = x - pa.A[0], ay = y - pa.A[1], az = z - pa.A[2], u = clamp(ax * pa.d[0] + ay * pa.d[1] + az * pa.d[2], 0, pa.len);
    const dist = Math.hypot(ax - pa.d[0] * u, ay - pa.d[1] * u, az - pa.d[2] * u) - PSK_PART_R[k];
    if (dist < bd) {
      bd = dist; bk = k; px = x; py = y; pz = z;
      ux = I[0] * dx + I[1] * dy + I[2] * dz; uy = I[3] * dx + I[4] * dy + I[5] * dz; uz = I[6] * dx + I[7] * dy + I[8] * dz;
    }
  }
  if (bk < 0 || bd > 0.4) return null;
  const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  // the first and the last of that part's vertices along the line of the shot
  const V = pskPartVerts(M, bk), ox = px - ux * 0.7, oy = py - uy * 0.7, oz = pz - uz * 0.7;
  let iIn = -1, iOut = -1, tIn = 1e9, tOut = -1e9;
  for (const rad of [0.025, 0.05, 0.09]) {
    const r2 = rad * rad;
    for (let i = 0; i < V.length; i += 3) {
      const wx = V[i] - ox, wy = V[i + 1] - oy, wz = V[i + 2] - oz, t = wx * ux + wy * uy + wz * uz, q = wx * wx + wy * wy + wz * wz - t * t;
      if (q > r2) continue;
      if (t < tIn) { tIn = t; iIn = i; } if (t > tOut) { tOut = t; iOut = i; }
    }
    if (iIn >= 0) break;
  }
  if (iIn < 0) return null;
  return { k: bk, x: V[iIn], y: V[iIn + 1], z: V[iIn + 2], out: tOut - tIn > 0.06, ox: V[iOut], oy: V[iOut + 1], oz: V[iOut + 2] };
}
// add a hole (r: its radius, run: how far the blood will run down from it); one close to an earlier hole makes that one bigger
function pskAddWound(p, x, y, z, r, run, keep) {
  if (!(p.model >= 0)) return;
  const L = p.wounds || (p.wounds = []);
  for (const w of L) if ((w.x - x) ** 2 + (w.y - y) ** 2 + (w.z - z) ** 2 < (w.r * 0.9) ** 2) { w.r = Math.min(0.12, Math.max(w.r, r) * 1.12); w.max = Math.max(w.max, run); return; }
  if (L.length >= 8) { let j = -1; for (let i = 0; i < L.length; i++) if (!L[i].keep && (j < 0 || L[i].r < L[j].r)) j = i; if (j < 0) return; L.splice(j, 1); }   // full: the smallest hole goes (never a stump)
  L.push({ x, y, z, r: Math.min(0.12, r), run: 0, max: run, keep: !!keep });
}
// where a limb (or the head) joins the body, in rest-pose space: the stump
function pskStump(p, name) { if (!(p.model >= 0)) return; const A = PSK.models[p.model].bind.parts[PSK_LIMB_PART[name]].A; pskAddWound(p, A[0], A[1], A[2], 0.085, 0.3, true); }
