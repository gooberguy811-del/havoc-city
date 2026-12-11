// =====================================================================
//  THE EDGE OF THE MAP, FOR PILOTS. A plane that flies 120 m past the edge of the map is turned back toward the
//  middle (62-air.js). In the air that line is something you can see: a red grid wall that fades in over the last
//  400 m before it (only near where you are), a warning before you get there, and a dashed red line on the minimap.
// =====================================================================
const EDGE_OUT = 120;   // how far past the map's edge a plane is turned back
const EDGE = { mesh: null, world: null, warnT: -9, H: 900 };
function edgeBox() { const B = W.bounds; return { x0: B.x0 - EDGE_OUT, x1: B.x1 + EDGE_OUT, z0: B.z0 - EDGE_OUT, z1: B.z1 + EDGE_OUT }; }
const EDGE_VS = `varying vec3 vW; varying vec2 vU;
void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// a thin red grid every 40 m over faint sliding stripes, strongest right where you are and gone a few hundred metres
// away along the wall (on a small map the whole wall is never far off, so it must not fill the sky)
const EDGE_FS = `uniform vec3 uP; uniform float uT, uA, uH; varying vec3 vW; varying vec2 vU;
void main() {
  float near = 1.0 - smoothstep(60.0, 420.0, distance(vW, uP));
  float stripe = step(0.5, fract((vU.x + vU.y) / 26.0 - uT * 0.25));
  vec2 gl = abs(fract(vU / 40.0 + 0.5) - 0.5) * 40.0;
  float grid = 1.0 - smoothstep(0.35, 0.9, min(gl.x, gl.y));
  vec3 c = mix(vec3(0.95, 0.16, 0.08), vec3(1.0, 0.42, 0.1), stripe * (1.0 - grid));
  float a = uA * near * (0.035 + 0.05 * stripe + 0.5 * grid) * (1.0 - smoothstep(uH * 0.5, uH, vU.y));
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, a);
}`;
function edgeMake() {
  const E = edgeBox(), H = EDGE.H, pos = [], uv = [];
  const wall = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); pos.push(ax, 0, az, bx, 0, bz, bx, H, bz, ax, 0, az, bx, H, bz, ax, H, az); uv.push(0, 0, L, 0, L, H, 0, 0, L, H, 0, H); };
  wall(E.x0, E.z0, E.x1, E.z0); wall(E.x1, E.z0, E.x1, E.z1); wall(E.x1, E.z1, E.x0, E.z1); wall(E.x0, E.z1, E.x0, E.z0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mat = new THREE.ShaderMaterial({ uniforms: { uP: { value: new THREE.Vector3() }, uT: { value: 0 }, uA: { value: 0 }, uH: { value: H } }, vertexShader: EDGE_VS, fragmentShader: EDGE_FS,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; m.visible = false; return m;
}
// how far the plane is from the turn-back line (negative: past it), and which way is out
function edgeDist(x, z) {
  const E = edgeBox(), d = [[x - E.x0, -1, 0], [E.x1 - x, 1, 0], [z - E.z0, 0, -1], [E.z1 - z, 0, 1]];
  let best = d[0]; for (const e of d) if (e[0] < best[0]) best = e; return best;
}
function edgeUpdate(dt) {
  const pl = G.plane, fly = !!pl && !pl.ground && !pl.wreck && !!W && !!W.bounds && APP.mode === 'game';
  if (EDGE.world !== W) { if (EDGE.mesh) { scene.remove(EDGE.mesh); EDGE.mesh.geometry.dispose(); EDGE.mesh.material.dispose(); } EDGE.mesh = null; EDGE.world = W; }
  if (!fly) { if (EDGE.mesh) { const u = EDGE.mesh.material.uniforms.uA; u.value = Math.max(0, u.value - dt * 2); EDGE.mesh.visible = u.value > 0; } return; }
  const [d, ox, oz] = edgeDist(pl.x, pl.z);
  if (d > 900 && !(EDGE.mesh && EDGE.mesh.visible)) return;   // nowhere near it
  if (!EDGE.mesh) { EDGE.mesh = edgeMake(); scene.add(EDGE.mesh); }
  const U = EDGE.mesh.material.uniforms;
  // it comes up over the last 400 m before the line (and stays while you're past it)
  const want = clamp((400 - d) / 260, 0, 1);
  U.uP.value.set(pl.x, pl.y, pl.z); U.uT.value = GT; U.uA.value += clamp(want - U.uA.value, -dt * 2, dt * 2); EDGE.mesh.visible = U.uA.value > 0.01;
  // heading for it: say so before the plane gets turned round
  const toward = (pl.V.x * ox + pl.V.z * oz) > 5;
  if (pl === G.plane && toward && d < 320 && d > 0 && GT - EDGE.warnT > 6) { EDGE.warnT = GT; feed(`Edge of the map ${Math.round(d)} m ahead: the red grid is as far as you can fly`, 'red'); }
}
// the turn-back line on the minimap, while flying (drawn in map coordinates; s is pixels per metre)
function edgeMinimap(g, s) {
  if (!G.plane || !W.bounds) return;
  const E = edgeBox(); g.save(); g.strokeStyle = '#ff5a3a'; g.lineWidth = 3 / s; g.setLineDash([12 / s, 7 / s]);
  g.strokeRect(E.x0, E.z0, E.x1 - E.x0, E.z1 - E.z0); g.restore();
}
