// v52 more real people: cops in navy with the police cap, real riders on the AI motorbikes (helmets), beachgoers in summer colours with hats and sunglasses
// The gear sits on each model's own head bone. People look: Simple still gives the blocky ones.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || "more";
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  page.on('console', m => { if (m.type() === 'error' || /THREE/.test(m.text())) console.log('  console:', m.text().slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 10, pedDensity: 40, police: 'off', time: 'day', weather: 'clear', mode: 'normal', people: 'real', gore: 'high' }); H.saveSettings(); });
  await page.reload(); await sleep(1500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const until = async (fn, ms = 30000, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg)) return true; await sleep(150); } return false; };
  fs.mkdirSync(`${SP}/shots`, { recursive: true });
  const still = async (name, from, at, fov = 50) => {
    const url = await page.evaluate(([f, a, fv]) => {
      const H = window.__havoc, c = new THREE.PerspectiveCamera(fv, 1280 / 760, 0.1, 4000);
      c.position.set(f[0], f[1], f[2]); c.lookAt(a[0], a[1], a[2]); H.renderer.render(H.scene, c); return H.renderer.domElement.toDataURL('image/png');
    }, [from, at, fov]);
    fs.writeFileSync(`${SP}/shots/${TAG}-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  };
  await page.click('#playBtn');
  ok(await until(() => { const H = window.__havoc; return H.G && H.G.player && H.PED.list.filter(p => p.active && p.model >= 0).length >= 6; }, 60000), 'the game starts with real people');
  // ---- a line-up: two cops, then people in a cap, sunglasses, a sun hat and a helmet ----
  const stage = await page.evaluate(() => {
    const H = window.__havoc; H.exitVehicle(); H.PSK.LOD_D = 1000;
    const hp = H.HERO.p, x0 = hp.x, z0 = hp.z, out = [], gear = [null, null, [{ id: 'cap', col: '#b3262b' }], [{ id: 'shades' }], [{ id: 'sunhat', col: '#1f8fd0' }, { id: 'shades' }], [{ id: 'helmet', col: '#d8b24a' }]];
    gear.forEach((g, i) => {
      const q = H.spawnPedAt(x0 + (i - 2.5) * 1.0, z0 + 30, i < 2 ? 'cop' : 'civ'); if (!q) return;
      if (i >= 2) { H.pskFit(q, H.PSK.adults[(i - 2) % H.PSK.adults.length], 1); q.gear = g; }
      q.mission = true; q.state = 'idle'; q.sp = 0; q.h = Math.PI; q.y = H.heightAt(q.x, q.z); out.push(q.slot);
    });
    window.__line = out; const c = out.slice(0, 2).map(s => H.PED.list[s]);
    return { n: out.length, cops: c.map(q => ({ m: q.model >= 0 ? H.PSK.models[q.model].name : 'blocky', tint: !!q.tint || !!(q.model >= 0 && H.PSK.models[q.model].human), cap: !!(q.gear && q.gear[0].id === 'pcap') })) };
  });
  console.log('line-up', JSON.stringify(stage));
  ok(stage.n === 6, 'six people line up');
  ok(stage.cops.every(c => c.m !== 'blocky' && c.m !== 'busker' && c.tint && c.cap), `cops are real people in navy with the police cap (${stage.cops.map(c => c.m).join(', ')})`);
  await sleep(1500);
  const G1 = await page.evaluate(() => { const H = window.__havoc, out = {}; for (const P of H.PSK_GEAR.list) out[P.id] = P.mesh.count; return out; });
  console.log('gear drawn', JSON.stringify(G1));
  ok(G1.pcap >= 2 && G1.cap >= 1 && G1.shades >= 2 && G1.sunhat >= 1 && G1.helmet >= 1, 'caps, sunglasses, hats and helmets are drawn');
  const L = await page.evaluate(() => { const H = window.__havoc, q = H.PED.list[window.__line[0]]; return [q.x, q.y, q.z]; });
  await still('lineup', [L[0] + 2.5, L[1] + 1.5, L[2] - 5.6], [L[0] + 2.5, L[1] + 1.0, L[2]], 42);
  await still('cops', [L[0] + 0.5, L[1] + 1.65, L[2] - 2.0], [L[0] + 0.5, L[1] + 1.45, L[2]], 40);
  await still('heads', [L[0] + 3.5, L[1] + 1.7, L[2] - 1.8], [L[0] + 3.5, L[1] + 1.55, L[2]], 50);
  await still('heads-side', [L[0] + 7.5, L[1] + 1.75, L[2] - 0.6], [L[0] + 3.5, L[1] + 1.55, L[2]], 30);
  // ---- a cop hit by a car: ragdoll, the cap stays on (or flies with the head) ----
  await page.evaluate(() => { const H = window.__havoc, q = H.PED.list[window.__line[0]]; H.toRagdoll(q, 3, 1, 5, null); H.killPed(q, true); H.detach(q, 'head'); });
  await sleep(2500);
  let r = await page.evaluate(() => { const H = window.__havoc, F = H.PED.skin; let bad = 0; for (let i = 0; i < F.n * 128; i++) if (!Number.isFinite(F.data[i])) bad++; const q = H.PED.list[window.__line[0]]; return { bad, p: [q.rag.pos[3], q.rag.pos[4], q.rag.pos[5]], pc: H.PSK_GEAR.pieces.pcap.mesh.count }; });
  ok(r.bad === 0 && r.pc >= 2, `knocked down and beheaded: matrices finite, the cap still drawn (${r.pc})`);
  await still('cop-down', [r.p[0] + 2.4, r.p[1] + 2, r.p[2] - 2.4], r.p, 50);
  // ---- motorbikes: one of each style, ridden by real people ----
  const B = await page.evaluate(() => {
    const H = window.__havoc, out = [];
    for (const body of ['bike', 'outlaw', 'mudslinger', 'zippy']) {
      let v0 = null; for (let k = 0; k < 40 && !v0; k++) v0 = H.spawnAI('traffic', 10, 45 + (k > 30 ? 20 : 0), false); if (!v0) { console.log('  no road for a bike'); continue; }
      const ai = v0.ai, x = v0.x, z = v0.z, h = v0.h; v0.remove();
      const v = new H.Vehicle(Object.assign(H.randomTrafficCfg(), { body }), 'traffic'); v.place(x, z, h, 7); v.ai = ai; H.VEH.list.push(v); out.push(v);
    }
    window.__bikes = out; return out.length;   // only the four spawned here, not passing traffic bikes that can drive out of range
  });
  ok(B === 4, 'four AI motorbikes on the road');
  ok(await until(() => window.__bikes.every(v => v.rp && v.rp.model >= 0 && !v.model.rider.visible), 40000), 'each has a real rider; the old blocky rider is hidden');
  const RB = await page.evaluate(() => window.__bikes.map(v => ({ body: v.cfg.body, m: window.__havoc.PSK.models[v.rp.model].name, helmet: v.rp.gear[0].id, hand: [...v.rp.pts.slice(18, 21)].map(n => +n.toFixed(2)), x: v.x, y: v.y, z: v.z, h: v.h })));
  console.log('riders', JSON.stringify(RB.map(b => b.body + ':' + b.m)));
  ok(RB.every(b => b.helmet === 'helmet' && Number.isFinite(b.hand[0])), 'riders wear helmets and their hands are posed on the bars');
  for (const b of RB) {
    const v = await page.evaluate(i => { const q = window.__bikes[i]; return [q.x, q.y, q.z, q.h]; }, RB.indexOf(b));
    const sx = Math.sin(v[3]), sz = Math.cos(v[3]);
    await still('bike-' + b.body, [v[0] + sz * 3.4 + sx * 1.2, v[1] + 1.6, v[2] - sx * 3.4 + sz * 1.2], [v[0], v[1] + 0.9, v[2]], 45);
  }
  // knocked off: the person on the ground is the rider, helmet and all
  r = await page.evaluate(() => { const H = window.__havoc, v = window.__bikes[0], m = v.rp.model; H.bikeThrow(v, 14); const q = H.PED.list.filter(p => p.active && p.rag && !p.dead || p.active && p.rag).sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z))[0]; return { same: q && q.model === m, helmet: !!(q && q.gear && q.gear[0].id === 'helmet') }; });
  ok(r.same && r.helmet, 'a thrown rider lands as the same person, in the helmet');
  // ---- simple people: the cops go back to blocks ----
  r = await page.evaluate(() => { const H = window.__havoc; H.settings.people = 'simple'; const q = H.spawnPedAt(H.HERO.p.x + 3, H.HERO.p.z + 3, 'cop'); const out = q ? q.model : 'none'; H.settings.people = 'real'; return out; });
  ok(r === -1, 'People look: Simple keeps blocky cops');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));

  // ---- Perth: Cottesloe beachgoers ----
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'perth', pedDensity: 20 }); H.saveSettings(); });
  await page.reload(); await sleep(1500);
  await page.evaluate(() => { window.__havoc.SPAWN.auto = true; });
  await page.click('.mapcard[data-map="perth"]'); await page.click('#playBtn');
  ok(await until(() => { const H = window.__havoc; return H.G && H.G.player && H.BEACH.main; }, 120000), 'Perth loads');
  await page.evaluate(() => { const H = window.__havoc, M = H.BEACH.main, sx = Math.sin(M.sea), sz = Math.cos(M.sea); H.G.player.place(M.cx - sx * 25, M.cz - sz * 25, M.sea + Math.PI / 2, 0); });
  ok(await until(() => window.__havoc.PED.list.filter(p => p.active && p.beach).length >= 12, 90000), 'beachgoers turn up');
  await sleep(3000);
  const BE = await page.evaluate(() => { const H = window.__havoc, A = H.PED.list.filter(p => p.active && p.beach), gear = {}; for (const p of A) for (const g of p.gear || []) gear[g.id] = (gear[g.id] || 0) + 1; return { n: A.length, real: A.filter(p => p.model >= 0).length, gear, drawn: H.PSK_GEAR.list.map(P => P.id + ':' + P.mesh.count).join(' ') }; });
  console.log('beach', JSON.stringify(BE));
  ok(BE.real === BE.n && (BE.gear.shades || 0) + (BE.gear.sunhat || 0) + (BE.gear.cap || 0) >= 3, `all ${BE.n} beachgoers are real people, with hats and sunglasses (${JSON.stringify(BE.gear)})`);
  await page.evaluate(() => { const H = window.__havoc, M = H.BEACH.main, sx = Math.sin(M.sea), sz = Math.cos(M.sea), ax = sz, az = -sx; H.CAM.free = [[M.cx - sx * 30 + ax * 16, 6, M.cz - sz * 30 + az * 16], [M.cx + sx * 5, 0, M.cz + sz * 5]]; });
  await sleep(2500); await page.screenshot({ path: `${SP}/shots/${TAG}-beach.png` });
  for (const mode of ['sit', 'lie', 'stroll']) {
    const q = await page.evaluate(m => { const H = window.__havoc, p = H.PED.list.find(p => p.active && p.beach && p.bmode === m && p.gear); return p ? [p.x, p.y, p.z] : null; }, mode);
    if (q) await still('beach-' + mode, [q[0] + 2.6, q[1] + 1.8, q[2] + 2.6], [q[0], q[1] + 0.5, q[2]], 45);
  }
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  await browser.close();
})();
