// v53 hitboxes: what you see is what you hit. Long vehicles (a bus) bump along their whole length, get hit by bullets
// at their ends and knock people over at their corners; people lying or sitting are hit where their body is, not where
// a standing person would be, and shots from above land on heads; planes can be shot (their own shape, not a box), and
// shooting one enough brings it down; a motorbike rider can be shot off; Perth's walls and their colliders line up.
// Everything but the Perth walls is set up 400 m up in the sky, clear of buildings, with the game paused.
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function open(browser, set) {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, set);
  await page.reload(); await sleep(1500);
  await page.click('#playBtn');
  const t0 = Date.now(); while (Date.now() - t0 < 150000) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
  return { page, errs };
}
(async () => {
  const browser = await launch();
  {
    const { page, errs } = await open(browser, { map: 'neon', quality: 'low', trafficDensity: 0, pedDensity: 30, police: 'off', people: 'real', time: 'day', weather: 'clear', mode: 'normal' });
    await sleep(3000);
    await page.evaluate(() => window.__havoc.togglePause(true));
    await sleep(300);
    // ---------- a bus ----------
    const B = await page.evaluate(() => {
      const H = window.__havoc, F = H.PF(), Y = 400, X = F.x, Z = F.z, out = {};
      const mk = (body, x, z, h) => { const v = new H.Vehicle(Object.assign(H.randomTrafficCfg(), { body }), 'parked'); v.place(x, z, h, 0); v.y = Y; H.VEH.list.push(v); return v; };
      const drop = v => { const i = H.VEH.list.indexOf(v); if (i >= 0) H.VEH.list.splice(i, 1); v.obj.parent && v.obj.parent.remove(v.obj); };
      const bus = mk('m_bus', X, Z, 0);
      out.len = +(bus.front - bus.rear).toFixed(2); out.n = bus.co.length; out.cr = bus.cr;
      out.gap = Math.max(...bus.co.slice(1).map((c, i) => Math.abs(bus.co[i] - c)));
      // a car nosed 0.4 m into the side of the bus, between where its old three circles were
      const old = [bus.front - bus.cr, (bus.front + bus.rear) / 2, bus.rear + bus.cr], gz = (old[0] + old[1]) / 2;
      const push = co => {
        const keep = bus.co; bus.co = co;
        const car = mk('m_sedan', 0, 0, -Math.PI / 2); car.x = X + bus.halfW + car.front - 0.4; car.z = Z + gz; car.y = Y; car.h = -Math.PI / 2; car.vx = -2; car.vz = 0;
        const x0 = car.x; for (let k = 0; k < 6; k++) H.collideVehicles();
        const moved = car.x - x0; drop(car); bus.co = keep; bus.x = X; bus.z = Z; bus.vx = 0; bus.vz = 0; bus.av = 0; return +moved.toFixed(2);
      };
      out.pushOld = push(old); out.pushNew = push(bus.co);
      // bullets at the nose and the tail, from the side
      const shot = lz => { const h = H.rayCast(X + 8, Y + 1.2, Z + lz, -1, 0, 0, 20, null, true); return h.type === 'car' && h.obj === bus; };
      out.nose = shot(bus.front - 0.5); out.tail = shot(bus.rear + 0.5); out.past = shot(bus.front + 0.6);
      // driving forward into someone standing at its front corner
      const q = H.spawnPedAt(X + bus.halfW - 0.2, Z + bus.front + 0.15, 'civ'); out.ped = !!q;
      if (q) { q.y = Y; q.rag = null; bus.vx = 0; bus.vz = 9; H.vehiclePedHits(); out.knocked = !!q.rag; bus.vz = 0; }
      drop(bus);
      return out;
    });
    console.log('  bus', JSON.stringify(B));
    ok(B.n >= 5 && B.gap <= 1.5 * B.cr + 0.01, `a ${B.len} m bus bumps as ${B.n} circles, at most ${B.gap.toFixed(2)} m apart (a car is still 3)`);
    ok(B.pushOld < 0.05 && B.pushNew > 0.15, `a car nosed into the side of the bus is pushed out (before: ${B.pushOld} m, now: ${B.pushNew} m)`);
    ok(B.nose && B.tail && !B.past, 'shots hit the bus at its nose and its tail, and miss just past its nose');
    ok(B.ped && B.knocked, 'a bus driving into someone at its front corner knocks them over');
    // ---------- people: standing, lying, from above ----------
    const P = await page.evaluate(() => {
      const H = window.__havoc, F = H.PF(), Y = 400, X = F.x + 30, Z = F.z, out = {};
      const q = H.spawnPedAt(X, Z, 'civ'); if (!q) return null;
      q.y = Y; q.scale = 1; q.rag = null; q.x = X; q.z = Z;
      const S = [[0, 1.8, 0], [0, 1.5, 0], [0.2, 1.45, 0], [-0.2, 1.45, 0], [0.25, 1.15, 0], [-0.25, 1.15, 0], [0.27, 0.85, 0], [-0.27, 0.85, 0], [0, 0.95, 0], [0.1, 0.92, 0], [-0.1, 0.92, 0], [0.1, 0.5, 0], [-0.1, 0.5, 0], [0.1, 0.05, 0], [-0.1, 0.05, 0]];
      const stand = () => S.forEach((j, i) => { q.pts[i * 3] = X + j[0]; q.pts[i * 3 + 1] = Y + j[1]; q.pts[i * 3 + 2] = Z + j[2]; });
      const lie = () => S.forEach((j, i) => { q.pts[i * 3] = X + j[1] - 0.9; q.pts[i * 3 + 1] = Y + 0.13; q.pts[i * 3 + 2] = Z + j[0]; });   // flat on their back, head towards +x
      const ray = (x, y, z, dx, dy, dz) => { const L = Math.hypot(dx, dy, dz), h = H.rayCast(x, y, z, dx / L, dy / L, dz / L, 30, null, true); return h.type === 'ped' && h.obj === q ? h.part : null; };
      q.posT = H.gt();   // the pose was drawn this frame
      stand();
      out.chest = ray(X, Y + 1.2, Z + 6, 0, 0, -1); out.head = ray(X, Y + 1.7, Z + 6, 0, 0, -1); out.beside = ray(X + 0.6, Y + 1.0, Z + 6, 0, 0, -1);
      out.above = ray(X + 3, Y + 7, Z, -2.9, -5.25, 0);   // steeply down onto the top of their head, from a helicopter
      lie();
      out.legs = ray(X - 0.5, Y + 0.15, Z + 6, 0, 0, -1); out.lieHead = ray(X + 0.8, Y + 0.14, Z + 6, 0, 0, -1); out.overThem = ray(X, Y + 1.6, Z + 6, 0, 0, -1); out.overChest = ray(X, Y + 1.0, Z + 6, 0, 0, -1);
      out.downOnto = ray(X + 0.3, Y + 6, Z, 0, -1, 0);   // straight down onto the chest of someone lying there
      q.posT = -1e9;   // not drawn lately (far away): the standing cylinder still works
      out.stale = ray(X, Y + 1.2, Z + 6, 0, 0, -1);
      // timing: a ray through a crowd
      const t0 = performance.now(); for (let k = 0; k < 400; k++) H.rayCast(F.x, F.y + 1.4, F.z, Math.sin(k), 0, Math.cos(k), 120, null, true); out.ms = +((performance.now() - t0) / 400).toFixed(3);
      out.n = H.PED.list.filter(p => p.active).length;
      q.active = false;
      return out;
    });
    console.log('  people', JSON.stringify(P));
    ok(P && P.chest === 'body' && P.head === 'head' && !P.beside, 'standing: a chest shot is a body hit, a head shot a head hit, a shot beside them misses');
    ok(P && P.above === 'head', 'a steep shot from above lands on top of their head');
    ok(P && P.legs === 'body' && P.lieHead === 'head' && P.downOnto === 'body', 'lying down: their legs and head are hit where they are drawn, and so is a shot straight down onto them');
    ok(P && !P.overThem && !P.overChest, 'lying down: shots over them, where a standing body would be, miss');
    ok(P && P.stale === 'body', 'someone not posed lately (far off) is still hit as a standing body');
    ok(P && P.ms < 1, `a bullet ray costs ${P && P.ms} ms with ${P && P.n} people about`);
    // ---------- planes ----------
    const A = await page.evaluate(() => {
      const H = window.__havoc, F = H.PF(), Y = 400, out = [];
      const types = ['sparrow', 'stinger', 'bizjet', 'liner'];
      types.forEach((type, k) => {
        const pl = new H.Plane({ type, x: F.x + 90 + k * 90, z: F.z, yaw: 0, col: '#f2f2f2', trim: '#c8352b' }); pl.y = Y; pl.sync(); H.PLANES.list.push(pl); pl.m.root.updateMatrixWorld(true);
        const D = pl.def, r = { type, hp0: pl.hp };
        // straight down on a 1 m grid over it: the game's ray against the drawn model's own triangles
        const meshes = []; pl.m.root.traverse(o => { if (o.isMesh) { let v = true; for (let q = o; q && v; q = q.parent) v = q.visible; if (v) meshes.push(o); } });
        const rc = new THREE.Raycaster(); let both = 0, gameOnly = 0, seenOnly = 0, n = 0;
        const half = Math.ceil(Math.max(D.len, D.span) / 2) + 2;
        for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) {
          const x = pl.x + i + 0.37, z = pl.z + j + 0.21, h = H.rayCast(x, Y + 40, z, 0, -1, 0, 60, null, true);
          rc.set(new THREE.Vector3(x, Y + 40, z), new THREE.Vector3(0, -1, 0)); rc.far = 60; const v = rc.intersectObjects(meshes, false)[0];
          const g = h.type === 'plane' && h.obj === pl; n++;
          if (g && v) both++; else if (g) gameOnly++; else if (v && !(v.object.material && v.object.material.transparent)) seenOnly++;
        }
        Object.assign(r, { rays: n, both, gameOnly, seenOnly });
        // past the wingtip: nothing
        const tip = H.rayCast(pl.x + D.span / 2 + 2, Y + 40, pl.z, 0, -1, 0, 60, null, true); r.pastTip = tip.type === 'plane';
        // from the side, level: something along its length is hit
        let side = 0; for (let y = 0.5; y < 8; y += 0.5) for (let z = -D.len / 2; z < D.len / 2; z += 1) { const h = H.rayCast(pl.x + 40, Y + y, pl.z + z, -1, 0, 0, 80, null, true); if (h.type === 'plane' && h.obj === pl) side++; }
        r.side = side;
        // cost of a ray that passes through it
        const t0 = performance.now(); for (let q = 0; q < 100; q++) H.rayCast(pl.x - 30, Y + 2, pl.z + (q % 10) - 5, 1, 0, 0, 80, null, true); r.ms = +((performance.now() - t0) / 100).toFixed(3);
        // your own plane's guns don't hit it
        H.G.plane = pl; const own = H.rayCast(pl.x, Y + 40, pl.z, 0, -1, 0, 60, null, true); H.G.plane = null; r.ownIgnored = !(own.type === 'plane' && own.obj === pl);
        // shooting it: damage, then down it goes
        const w = { id: 'pistol', range: 120, dmg: 30, force: 4 }; let shots = 0;
        H.applyShot({ x: pl.x + 0.37, y: Y + 40, z: pl.z + 0.21 }, { x: 0, y: -1, z: 0 }, w, true, null, true); r.hp1 = pl.hp;
        while (!pl.wreck && shots < 400) { H.applyShot({ x: pl.x + 0.37, y: Y + 40, z: pl.z + 0.21 }, { x: 0, y: -1, z: 0 }, w, true, null, true); shots++; }
        r.wreck = pl.wreck; r.shots = shots;
        out.push(r);
      });
      return out;
    });
    for (const r of A) console.log('  plane', JSON.stringify(r));
    ok(A.every(r => r.both > 10 && r.gameOnly === 0 && r.seenOnly <= Math.max(2, r.both * 0.03)), 'planes: bullets hit their drawn shape (rays from above: game hits vs model hits ' + A.map(r => `${r.type} ${r.both}/${r.both + r.seenOnly}`).join(', ') + ')');
    ok(A.every(r => !r.pastTip && r.side > 3), 'planes: from the side they are hit along their length, and nothing is hit past the wingtip');
    ok(A.every(r => r.hp1 < r.hp0 && r.wreck), 'planes: shots damage them and enough bring them down (' + A.map(r => `${r.type} ${r.hp0} hp, ${r.shots + 1} shots`).join(', ') + ')');
    ok(A.every(r => r.ownIgnored), "planes: your own plane's guns don't hit your own plane");
    ok(A.every(r => r.ms < 2), 'planes: a ray through one costs ' + A.map(r => `${r.type} ${r.ms} ms`).join(', '));
    // ---------- a motorbike rider ----------
    const K = await page.evaluate(() => {
      const H = window.__havoc, F = H.PF(), Y = 400, X = F.x - 40, Z = F.z, out = {};
      const v = new H.Vehicle(Object.assign(H.randomTrafficCfg(), { body: 'bike' }), 'parked'); v.place(X, Z, 0, 0); v.y = Y; H.VEH.list.push(v);
      v.ai = { fake: true };
      const h = H.rayCast(X + 6, Y + 1.6, Z, -1, 0, 0, 20, null, true); out.hitHigh = h.type === 'car' && h.obj === v;
      const before = new Set(H.PED.list.filter(p => p.active).map(p => p.slot));
      H.shotHitCar(v, X, Y + 1.3, Z, -1, 0, 30, true);
      out.off = !v.ai;
      const q = H.PED.list.find(p => p.active && !before.has(p.slot)); out.rider = !!q; out.rag = !!(q && q.rag);
      v.ai = null; const h2 = H.rayCast(X + 6, Y + 1.6, Z, -1, 0, 0, 20, null, true); out.emptyHigh = h2.type === 'car' && h2.obj === v;
      const i = H.VEH.list.indexOf(v); H.VEH.list.splice(i, 1); v.obj.parent && v.obj.parent.remove(v.obj);
      return out;
    });
    console.log('  bike', JSON.stringify(K));
    ok(K.hitHigh && !K.emptyHigh, "a motorbike's hitbox is as tall as its rider while ridden, and bike-high when empty");
    ok(K.off && K.rider && K.rag, 'shooting the rider knocks them off the bike');
    ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 2).join(' / ') : ''));
    await page.close();
  }
  // ---------- Perth: the walls you see against the walls you hit ----------
  {
    const { page, errs } = await open(browser, { map: 'perth', quality: 'low', trafficDensity: 0, pedDensity: 0, police: 'off', people: 'simple', time: 'day', weather: 'clear', mode: 'normal' });
    await sleep(9000);
    const A = await page.evaluate(() => {
      const H = window.__havoc, W = H.getW(), F = H.PF(), meshes = [];
      if (H.OSMB && H.OSMB.on) { for (const T of H.OSMB.tiles.values()) if (T.state === 2) for (const m of T.meshes) if (m.visible !== false) meshes.push(m); }
      for (const m of meshes) m.updateMatrixWorld(true);
      const rc = new THREE.Raycaster(); rc.far = 30;
      const nodes = W.nodes.filter(n => Math.hypot(n.x - F.x, n.z - F.z) < 140);
      const d = []; let rays = 0, seeOnly = 0, hitOnly = 0;
      for (const n of nodes.slice(0, 90)) for (let k = 0; k < 12; k++) {
        const a = k / 12 * Math.PI * 2 + 0.13, dx = Math.sin(a), dz = Math.cos(a), y = H.heightAt(n.x, n.z) + 1.2;
        const g = H.rayCast(n.x, y, n.z, dx, 0, dz, 30, null, true);
        if (g.type !== 'world' && g.type !== 'none' && g.type !== 'ground') continue;
        rc.set(new THREE.Vector3(n.x, y, n.z), new THREE.Vector3(dx, 0, dz)); const v = rc.intersectObjects(meshes, false)[0];
        rays++;
        const dg = g.type === 'world' ? g.t : null, dv = v ? v.distance : null;
        if (dv != null && dg != null) { const nn = v.face.normal.clone().transformDirection(v.object.matrixWorld); d.push((dg - dv) * Math.abs(nn.x * dx + nn.z * dz)); }   // measured square to the wall: a glancing ray stretches any gap else if (dv != null && dv < 28) seeOnly++; else if (dg != null && dg < 28 && g.obj && g.obj.osm) hitOnly++;
      }
      d.sort((p, q) => p - q); const q = f => d.length ? +d[Math.floor(f * (d.length - 1))].toFixed(2) : null;
      return { meshes: meshes.length, rays, both: d.length, seeOnly, hitOnly, p5: q(0.05), p50: q(0.5), p95: q(0.95), over05: d.filter(x => Math.abs(x) > 0.5).length, cols: W.boxes.filter(b => b.osm).length };
    });
    console.log('  perth walls', JSON.stringify(A));
    ok(A.both > 30 && A.p5 >= -0.5 && A.p95 <= 0.5 && A.over05 <= Math.max(2, A.both * 0.04), `Perth: bullets stop within half a metre of the wall you see, measured square to it (5-95%: ${A.p5} to ${A.p95} m, ${A.over05} of ${A.both} further)`);
    ok(A.seeOnly <= 2 && A.hitOnly <= 2, `Perth: no walls you can see but shoot through, or invisible walls (${A.seeOnly}, ${A.hitOnly})`);
    ok(!errs.length, 'Perth: no page errors' + (errs.length ? ': ' + errs.slice(0, 2).join(' / ') : ''));
    await page.close();
  }
  await browser.close();
})();
