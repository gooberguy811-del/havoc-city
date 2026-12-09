// =====================================================================
//  POTATO MODE (Settings, under Graphics): everything is a potato.
//  Every surface gets potato skin (brown, mottled, speckled, with the odd eye) and goes a little lumpy,
//  a big potato hangs in the sky where the sun is, the gory bits are chunks of potato, and the blood is butter.
//  It works by giving every built-in material one extra shader step (THREE.Material.prototype.onBeforeCompile):
//  turning it on or off just recompiles what's on screen. The people (50s-pedskin.js) and the broken-building
//  blocks (61v-voxels.js) have their own shader steps and call potPatch themselves.
// =====================================================================
const POT = { on: false, gen: 0, chunks: [], mesh: null, max: 160, sun: null, cols: null };
const POT_GLSL = `varying vec3 vPotW;
float potH(vec3 c) { c = mod(c, 289.0); return fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float potN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(potH(i), potH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(potH(i + vec3(0.0, 1.0, 0.0)), potH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(potH(i + vec3(0.0, 0.0, 1.0)), potH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(potH(i + vec3(0.0, 1.0, 1.0)), potH(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
`;
// where a point ends up: the same place, pushed sideways a little by a slow wobble (lumpy, but nothing sinks into the road)
const POT_VERT = `vec4 potW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
potW = instanceMatrix * potW;
#endif
potW = modelMatrix * potW;
potW.xz += (vec2(potN(potW.xyz * 0.45), potN(potW.xyz * 0.45 + 31.7)) - 0.5) * 0.4;
vPotW = potW.xyz;
vec4 mvPosition = viewMatrix * potW;
gl_Position = projectionMatrix * mvPosition;
`;
// potato skin, keeping how light or dark the thing was (and a hint of its colour) so roads, walls and cars still read
const POT_FRAG = `{
  vec3 w = vPotW, potO = diffuseColor.rgb;
  float n = potN(w * 0.9) * 0.5 + potN(w * 3.1) * 0.3 + potN(w * 9.7) * 0.2;
  vec3 c = mix(vec3(0.24, 0.12, 0.045), vec3(0.55, 0.34, 0.13), n);
  c *= 1.0 - smoothstep(0.72, 0.84, potN(w * 21.0 + 7.0)) * 0.45;
  vec3 q = w * 0.8, ci = floor(q), cf = fract(q) - 0.5, o = vec3(potH(ci + 1.7), potH(ci + 5.3), potH(ci + 9.1)) - 0.5;
  float eye = step(0.55, potH(ci)) * (1.0 - smoothstep(0.05, 0.11, length(cf - o * 0.6)));
  c = mix(c, vec3(0.05, 0.025, 0.01), eye * 0.9);
  float l = dot(potO, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(c * (0.62 + 0.75 * sqrt(l)), potO, 0.1);
}
`;
// lumps in the light: the surface leans this way and that, like a potato's
const POT_BUMP = 'normal = normalize(normal + (vec3(potN(vPotW * 1.7), potN(vPotW * 1.7 + 13.1), potN(vPotW * 1.7 + 27.4)) - 0.5) * 0.7);\n';
// a shader about to be compiled: put the potato in (only the three.js materials: our own shaders are left alone)
function potPatch(sh, mat, extra) {
  if (!POT.on || (mat && (mat.isShaderMaterial || mat.isRawShaderMaterial))) return;
  if (!sh.vertexShader.includes('#include <project_vertex>')) return;
  sh.vertexShader = POT_GLSL + sh.vertexShader.replace('#include <project_vertex>', POT_VERT);
  if (!sh.fragmentShader.includes('#include <color_fragment>')) return;
  sh.fragmentShader = POT_GLSL + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + POT_FRAG + (extra || ''))
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + POT_BUMP)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(roughnessFactor, 0.72);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 0.12;');   // potatoes aren't shiny
}
const POT_PSK_FRAG = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.47, 0.03), clamp(vPsk.x * 1.6, 0.0, 1.0));\n';   // a person soaked in it: buttery
const potKey = () => POT.on ? '|potato' : '';
const POT_BASE_OBC = THREE.Material.prototype.onBeforeCompile;
function potOBC(sh) { potPatch(sh, this); }
// anything drawn after a switch gets its shader rebuilt once (also the materials that weren't on screen at the time)
function potOBR(r, s, c, g, m) { if (m && m._potGen !== POT.gen) { m._potGen = POT.gen; m.needsUpdate = true; } }
// blood goes butter, the meat goes potato (the same colour objects everything already uses, changed in place)
const POT_SWAP = [['blood', '#f2c94c'], ['blood2', '#e0ad2e']], POT_SPLAT = { meat: '#e9d79a', gut: '#9c6b3c', bone: '#f6ecc4', mist: '#f5d66b' };
function potColours(on) {
  if (!COL.blood) return;
  if (!POT.cols) { POT.cols = {}; for (const [k] of POT_SWAP) POT.cols[k] = COL[k].clone(); for (const k in POT_SPLAT) POT.cols['s_' + k] = SPLAT_COL[k].clone(); }
  for (const [k, c] of POT_SWAP) COL[k].copy(on ? C(c) : POT.cols[k]);
  for (const k in POT_SPLAT) SPLAT_COL[k].copy(on ? C(POT_SPLAT[k]) : POT.cols['s_' + k]);
}
function potApply() {   // at boot (after initColors) and whenever the setting changes
  const on = settings.potato === 'on'; potColours(on);
  if (on === POT.on) return;
  POT.on = on; POT.gen++; THREE.Material.prototype.onBeforeCompile = on ? potOBC : POT_BASE_OBC; THREE.Object3D.prototype.onBeforeRender = potOBR;
  if (POT.sun) POT.sun.visible = on;
  if (DECALS.mesh) DECALS.mesh.material.roughness = on ? 0.6 : 0.25;   // butter is less glossy than blood
  if (!on) potClear();
}
// the sun is a potato
function potSunMake() {
  const g = potLumpGeo(1, 2, 7.3); g.scale(1, 0.72, 0.82);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: C('#ffe2a8'), fog: false, depthWrite: false }));
  m.renderOrder = -9; m.frustumCulled = false; return m;
}
function potSunUpdate() {
  if (!POT.on || typeof sun === 'undefined' || !sun) { if (POT.sun) POT.sun.visible = false; return; }
  if (!POT.sun) POT.sun = potSunMake();
  if (POT.sun.parent !== scene) scene.add(POT.sun);
  const d = _potV.copy(sun.position).sub(sun.target.position); if (d.lengthSq() < 1e-6) return; d.normalize();
  POT.sun.visible = d.y > -0.05; POT.sun.position.copy(camera.position).addScaledVector(d, 900); POT.sun.scale.setScalar(70); POT.sun.rotation.set(0.4, GT * 0.02, 0.3);
}
const _potV = new THREE.Vector3(), _potQ = new THREE.Quaternion(), _potS = new THREE.Vector3(), _potA = new THREE.Vector3(), _potM = new THREE.Matrix4();
// a lumpy potato shape (the same lump for a corner shared by several faces, so it stays closed)
function potLumpGeo(r, detail, seed) {
  const g = new THREE.IcosahedronGeometry(r, detail), a = g.attributes.position.array;
  const h = (x, y, z) => { const s = Math.sin(x * 12.99 + y * 78.23 + z * 37.72 + seed) * 43758.55; return s - Math.floor(s); };
  for (let i = 0; i < a.length; i += 3) {
    const x = Math.round(a[i] * 1000) / 1000, y = Math.round(a[i + 1] * 1000) / 1000, z = Math.round(a[i + 2] * 1000) / 1000, k = 0.86 + h(x, y, z) * 0.28;
    a[i] = x * k * 1.25; a[i + 1] = y * k * 0.9; a[i + 2] = z * k;
  }
  g.computeVertexNormals(); return g;
}
// ---------- the gory bits: chunks of potato, cut faces pale, skin brown ----------
function potChunkGeo() {
  const g = potLumpGeo(0.5, 0, 3.1), a = g.attributes.position.array, n = a.length / 3, col = new Float32Array(n * 3);
  for (let i = 0; i < a.length; i += 3) if (a[i + 1] < -0.12) a[i + 1] = -0.12;   // sliced flat on one side
  g.computeVertexNormals();
  const skin = C('#8e5f33'), skin2 = C('#a8763f'), flesh = C('#ecd27e');
  for (let f = 0; f < n; f += 3) {   // a face lying on the cut is flesh, the rest is skin
    const cut = a[f * 3 + 1] <= -0.119 && a[f * 3 + 4] <= -0.119 && a[f * 3 + 7] <= -0.119, c = cut ? flesh : (f / 3) % 2 ? skin : skin2;
    for (let v = 0; v < 3; v++) { col[(f + v) * 3] = c.r; col[(f + v) * 3 + 1] = c.g; col[(f + v) * 3 + 2] = c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
function potChunkMesh() {
  if (POT.mesh) return POT.mesh;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  mat.onBeforeCompile = () => {}; mat.customProgramCacheKey = () => 'potchunk';   // already a potato: no skin on top
  const m = new THREE.InstancedMesh(potChunkGeo(), mat, POT.max); m.castShadow = true; m.frustumCulled = false; m.count = 0;
  return (POT.mesh = m);
}
function potChunk(x, y, z, vx, vy, vz, s) {
  if (!POT.on || settings.gore === 'off') return;
  const m = potChunkMesh(); if (m.parent !== scene) scene.add(m);
  if (POT.chunks.length >= POT.max) POT.chunks.shift();
  _potA.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  POT.chunks.push({ x, y, z, vx, vy, vz, s: s || rand(0.24, 0.46), ax: _potA.x, ay: _potA.y, az: _potA.z, ang: Math.random() * TAU, spin: rand(4, 14), t: 0, rest: false });
}
function potChunks(x, y, z, n, k) { for (let i = 0; i < n; i++) { const b = Math.random() * TAU, sp = rand(2, 8) * (k || 1); potChunk(x + rand(-0.3, 0.3), y + 0.2, z + rand(-0.3, 0.3), Math.cos(b) * sp, rand(2, 6) * (k || 1), Math.sin(b) * sp); } }
function potUpdate(dt) {
  potSunUpdate();
  const L = POT.chunks, m = POT.mesh; if (!m) return;
  for (let i = L.length - 1; i >= 0; i--) {
    const c = L[i]; c.t += dt;
    if (c.t > 45) { L.splice(i, 1); continue; }
    if (!c.rest) {
      c.vy -= GRAV * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.ang += c.spin * dt;
      const g = Math.max(heightAt(c.x, c.z), roofAt(c.x, c.z, c.y + 0.3)) + c.s * 0.3;
      if (c.y < g) {
        c.y = g; c.vy *= -0.3; c.vx *= 0.55; c.vz *= 0.55; c.spin *= 0.5;
        if (Math.abs(c.vy) < 0.8 && Math.hypot(c.vx, c.vz) < 0.4) c.rest = true;
      }
    }
  }
  m.count = L.length;
  for (let i = 0; i < L.length; i++) {
    const c = L[i], sh = c.t > 42 ? (45 - c.t) / 3 : 1;
    _potQ.setFromAxisAngle(_potA.set(c.ax, c.ay, c.az), c.ang); _potS.setScalar(c.s * sh); _potV.set(c.x, c.y, c.z);
    m.setMatrixAt(i, _potM.compose(_potV, _potQ, _potS));
  }
  m.instanceMatrix.needsUpdate = true;
}
function potClear() { POT.chunks.length = 0; if (POT.mesh) { POT.mesh.count = 0; POT.mesh.instanceMatrix.needsUpdate = true; } }
