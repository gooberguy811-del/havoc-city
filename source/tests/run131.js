// v49 real car models: every new body builds, has sane sizes and the full damage interface, looks right in the garage,
// drives, dents, sheds its bumpers and burns; traffic and police use the real models.
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'mcar', ONLY = process.argv[5] || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 30, pedDensity: 40, police: 'normal', time: 'day', weather: 'clear', mode: 'normal' }); H.saveSettings(); });
  await page.reload(); await sleep(1500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const until = async (fn, ms = 30000, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg)) return true; await sleep(150); } return false; };

  // ---- every body builds with the full interface ----
  const info = await page.evaluate(() => {
    const H = window.__havoc, out = [];
    for (const k of Object.keys(H.MESH_BODY)) {
      const cfg = Object.assign({}, H.POLICE_CFG, { body: k, paint: '#c03030', police: false });
      const t0 = performance.now(), m = H.buildMeshCarModel(cfg, {}), ms = performance.now() - t0, d = m.dims;
      let tris = 0; m.root.traverse(o => { if (o.isMesh && o.visible) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
      const need = ['paintMesh', 'glassMesh', 'trimMesh', 'headMesh', 'tailMesh', 'bumperF', 'bumperR'].filter(n => !m[n]);
      const bad = Object.entries(d).filter(([, v]) => !Number.isFinite(v)).map(([n]) => n);
      out.push({ k, name: H.BODIES[k].name, L: +d.L.toFixed(2), W: +d.W.toFixed(2), H: +d.H.toFixed(2), wb: +d.wb.toFixed(2), wr: d.wr, wheels: m.wheels.length, tris, bumpF: m.bumperF.geometry.attributes.position.count / 3, bumpR: m.bumperR.geometry.attributes.position.count / 3, head: m.headMesh.geometry.attributes.position.count / 3, need, bad, ms: Math.round(ms) });
    }
    return out;
  });
  for (const r of info) console.log('  ' + JSON.stringify(r));
  ok(info.length === 20 && info.every(r => !r.need.length && !r.bad.length && r.wheels >= 4 && r.L > 3.5 && r.L < 12 && r.W > 1.6 && r.W < 3 && r.H > 1.3 && r.H < 3.8 && r.bumpF > 0 && r.bumpR > 0 && r.head > 0),
    `all ${info.length} real-model bodies build with paint, glass, lights, bumpers, 4+ wheels and sane sizes`);
  const maxTris = Math.max(...info.map(r => r.tris)), avgTris = Math.round(info.reduce((s, r) => s + r.tris, 0) / info.length);
  ok(maxTris < 30000, `triangles per car: ${avgTris} on average, ${maxTris} at most`);

  // ---- the garage: a picture of each ----
  await page.evaluate(() => window.__havoc.openGarage());
  await sleep(800);
  for (const r of info) {
    if (ONLY && !ONLY.split(',').includes(r.k)) continue;
    await page.evaluate(k => { const H = window.__havoc; H.setCar('body', k); H.garage.yaw = 0.75; H.garage.spin = 0; }, r.k);
    await sleep(700);
    await page.screenshot({ path: `${SP}/shots/${TAG}-${r.k}.png` });
  }

  // ---- livery: picking the Police Sedan gives it its own black paint ----
  const liv = await page.evaluate(() => { const H = window.__havoc; H.setCar('body', 'm_copsedan'); const a = JSON.parse(localStorage.getItem('havoc.car') || '{}').paint; H.setCar('body', 'm_sedan'); H.setCar('paint', '#1f4fd1'); return a; });
  ok(liv === '#030000', `police sedan comes in its own livery (${liv})`);

  // ---- drive one ----
  await page.click('#garageDrive');
  ok(await until(() => { const H = window.__havoc; return H.G && H.G.player && H.G.player.cfg.body === 'm_sedan'; }, 60000), 'the Family Sedan drives out of the garage');
  await sleep(1500);
  await page.keyboard.down('KeyW'); await until(() => window.__havoc.G.player.speed > 9, 40000);
  const drv = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; return { sp: Math.round(v.speed * 3.6), spin: v.model.wheels[0].spin.rotation.x }; });
  await page.keyboard.up('KeyW');
  ok(drv.sp > 25 && Math.abs(drv.spin) > 1, `it drives: ${drv.sp} km/h, wheels turning`);
  await sleep(800);
  await page.screenshot({ path: `${SP}/shots/${TAG}-drive.png` });

  // ---- dents, bumpers, glass, burning ----
  const dmg = await page.evaluate(() => {
    const H = window.__havoc, v = H.G.player, M = v.model;
    v.vx = v.vz = 0;
    const before = M.paintMesh.geometry.attributes.position.array.slice();
    const p = { x: v.x + Math.sin(v.h) * (v.front + 0.2), z: v.z + Math.cos(v.h) * (v.front + 0.2) };
    H.deformAt(v, p.x, v.y + 0.6, p.z, 30);
    const after = M.paintMesh.geometry.attributes.position.array; let moved = 0, most = 0;
    for (let i = 0; i < after.length; i++) { const d = Math.abs(after[i] - before[i]); if (d > 0.01) moved++; most = Math.max(most, d); }
    H.damageParts(v, 0, 0.5, v.front - 0.2, 40); H.damageParts(v, 0, 0.5, v.rear + 0.2, 40);
    return { moved, most: +most.toFixed(2), bumperOff: M.bumperF.parent !== M.body && M.bumperR.parent !== M.body, reveal: M.bumperF.userData.reveal.visible && M.bumperR.userData.reveal.visible, head: M.headMesh.material === H.MAT.lightOff, hp: Math.round(v.health) };
  });
  ok(dmg.moved > 20 && dmg.most > 0.1, `a 30-energy hit dents the nose (${dmg.moved} vertex coords moved, up to ${dmg.most} m)`);
  ok(dmg.bumperOff && dmg.reveal && dmg.head, 'heavy knocks tear both bumpers off (the crash structure shows behind) and smash the headlights');
  await sleep(1200);
  await page.screenshot({ path: `${SP}/shots/${TAG}-dented.png` });
  const burnt = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; H.wreckVehicle(v, 'test'); const M = v.model; return M.paintMesh.material === H.MAT.burnt && M.fixMesh.material === H.MAT.burnt; });
  ok(burnt, 'a wreck burns the paint and the fixed-colour trim black');
  await until(() => !window.__havoc.G.down, 20000);
  await sleep(2500);

  // ---- traffic and police ----
  const tr = await page.evaluate(() => {
    const H = window.__havoc; let mesh = 0, all = 0; const kinds = {};
    for (let i = 0; i < 300; i++) { const c = H.randomTrafficCfg(); all++; if (H.BODIES[c.body].mesh) { mesh++; kinds[c.body] = (kinds[c.body] || 0) + 1; } }
    const cops = new Set(); for (let i = 0; i < 40; i++) cops.add(H.policeCfg().body);
    const live = H.VEH.list.filter(v => v.ai && H.BODIES[v.cfg.body].mesh).length;
    const pc = H.spawnAI('police', 30, 80, false);
    return { share: Math.round(mesh / all * 100), kinds: Object.keys(kinds).length, cops: [...cops].join(','), live, total: H.VEH.list.length, police: pc ? pc.cfg.body : 'none', sirens: pc ? !!pc.model.root.getObjectByProperty('material', H.MAT.sirenR) : false };
  });
  ok(tr.share > 55 && tr.kinds >= 12 && tr.live > 0, `traffic is mostly the real models (${tr.share}% of 300 picks, ${tr.kinds} kinds; ${tr.live} of ${tr.total} cars on the street now)`);
  ok(/m_cop/.test(tr.police) && tr.sirens && /m_copsuv/.test(tr.cops), `police cars use the real police models with their light bars (${tr.police}; ${tr.cops})`);
  // a look down the street
  await page.evaluate(() => { const H = window.__havoc; if (H.G.player) H.exitVehicle(); });
  await sleep(2000);
  await page.screenshot({ path: `${SP}/shots/${TAG}-street.png` });
  console.log('errors: ' + errs.length); for (const e of errs.slice(0, 5)) console.log('  ' + e);
  await browser.close();
})();
