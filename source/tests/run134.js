// v50 real people: civilians wear the textured, skinned models; they walk, ragdoll, lose limbs and splat;
// the school kids use the child model; the gunship view marks them; "People look: Simple" brings back the blocky look.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'people';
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
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 10, pedDensity: 60, police: 'off', time: 'day', weather: 'clear', mode: 'normal', people: 'real', gore: 'high' }); H.saveSettings(); });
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
  const info = await page.evaluate(() => { const H = window.__havoc; return { ok: H.PSK.ok, models: H.PSK.models.map(m => m.name + ':' + m.geo.map(g => g.index.count / 3).join('/')) }; });
  ok(info.ok && info.models.length === 5, `5 people models load: ${info.models.join(', ')}`);
  await page.click('#playBtn');
  ok(await until(() => { const H = window.__havoc; return H.G && H.G.player && H.PED.list.filter(p => p.active && p.model >= 0).length >= 10; }, 60000), 'the game starts and real people fill the streets');
  await sleep(2000);
  let r = await page.evaluate(() => {
    const H = window.__havoc, A = H.PED.list.filter(p => p.active), F = H.PED.skin;
    return { act: A.length, real: A.filter(p => p.model >= 0).length, cops: A.filter(p => p.cop && p.model >= 0).length, drawn: F.list.reduce((s, S) => s + S.mesh.count, 0), rows: F.rows, kinds: [...new Set(A.filter(p => p.model >= 0).map(p => H.PSK.models[p.model].name))] };
  });
  ok(r.real >= 10 && r.cops === 0 && r.drawn > 0, `street: ${r.real} of ${r.act} people are real models (${r.kinds.join(', ')}), ${r.drawn} drawn, texture rows ${r.rows}`);

  // ---- a line-up in front of the camera, one of each model ----
  const stage = await page.evaluate(() => {
    const H = window.__havoc; H.exitVehicle();
    const hp = H.HERO.p, x0 = hp.x, z0 = hp.z, y0 = hp.y, out = [];
    H.PSK.LOD_D = 1000;
    H.PSK.adults.forEach((mi, i) => {
      const q = H.spawnPedAt(x0 + (i - 1.5) * 1.1, z0 + 30, 'civ'); if (!q) return;
      H.pskFit(q, mi, 1); q.mission = true; q.state = 'idle'; q.sp = 0; q.h = Math.PI; q.y = H.heightAt(q.x, q.z); out.push(q.slot);
    });
    window.__line = out; return { x0, z0, y0, n: out.length };
  });
  ok(stage.n === 4, 'four real people line up');
  await sleep(1500);
  const L = await page.evaluate(() => { const H = window.__havoc, q = H.PED.list[window.__line[0]]; return [q.x, q.y, q.z]; });
  await still('lineup', [L[0] + 1.65, L[1] + 1.5, L[2] - 4.6], [L[0] + 1.65, L[1] + 0.95, L[2]], 40);
  await still('lineup-side', [L[0] + 6, L[1] + 1.4, L[2] - 2.2], [L[0] + 1.65, L[1] + 0.9, L[2]], 40);
  await still('face', [L[0] + 0, L[1] + 1.55, L[2] - 1.1], [L[0], L[1] + 1.5, L[2]], 35);
  // walking: let them go
  await page.evaluate(() => { const H = window.__havoc; for (const s of window.__line) { const q = H.PED.list[s]; q.mission = false; q.state = 'walk'; } });
  await sleep(1200);
  const Wk = await page.evaluate(() => { const H = window.__havoc, q = H.PED.list[window.__line[1]]; return [q.x, q.y, q.z, q.h, q.sp]; });
  await still('walking', [Wk[0] + Math.sin(Wk[3]) * 3.5 + Math.cos(Wk[3]) * 2, Wk[1] + 1.4, Wk[2] + Math.cos(Wk[3]) * 3.5 - Math.sin(Wk[3]) * 2], [Wk[0], Wk[1] + 0.9, Wk[2]], 45);
  ok(Wk[4] > 0.3, `they walk off (speed ${Wk[4].toFixed(2)} m/s)`);

  // ---- knocked flying, then dismembered, then splatted ----
  await page.evaluate(() => {
    const H = window.__havoc, [a, b, c] = window.__line.map(s => H.PED.list[s]);
    H.toRagdoll(a, 4, 2, 8, null);
    H.toRagdoll(b, -1, 1, 3, null); H.killPed(b, true); H.detach(b, 'armL'); H.detach(b, 'head'); H.detach(b, 'legR');
    H.toRagdoll(c, 0, 0, 1, null); H.killPed(c, true); H.splatBody(c, c.rag.pos[24], H.heightAt(c.rag.pos[24], c.rag.pos[26]), c.rag.pos[26], 32);
  });
  await sleep(2200);
  r = await page.evaluate(() => {
    const H = window.__havoc, [a, b, c] = window.__line.map(s => H.PED.list[s]), F = H.PED.skin, pos = q => [q.rag.pos[24], q.rag.pos[25], q.rag.pos[26]];
    let bad = 0; for (let i = 0; i < F.n * 128; i++) if (!Number.isFinite(F.data[i])) bad++;
    return { a: pos(a), b: pos(b), c: pos(c), det: Object.keys(b.rag.det), splat: !!c.rag.splat, blood: c.blood, bad, drawn: F.n };
  });
  ok(r.bad === 0, `all skinning matrices are finite (${r.drawn} rows this frame)`);
  ok(r.det.length === 3 && r.splat && r.blood > 0.2, `dismembered (${r.det.join(', ')}) and splatted (blood ${r.blood && r.blood.toFixed(2)})`);
  await still('ragdoll', [r.a[0] + 3, r.a[1] + 2.2, r.a[2] - 3], r.a, 45);
  await still('dismembered', [r.b[0] + 2.6, r.b[1] + 2.6, r.b[2] - 2.6], r.b, 50);
  await still('splat', [r.c[0] + 1.8, r.c[1] + 2.6, r.c[2] - 1.8], r.c, 50);
  // which meshes draw what: boxes only, then the real people only
  await page.evaluate(() => { const H = window.__havoc; window.__vis = []; H.PED.skin.list.forEach(S => { window.__vis.push(S.mesh.visible); S.mesh.visible = false; }); });
  await still('dismembered-boxes', [r.b[0] + 2.6, r.b[1] + 2.6, r.b[2] - 2.6], r.b, 50);
  await page.evaluate(() => { const H = window.__havoc; H.PED.skin.list.forEach((S, i) => { S.mesh.visible = window.__vis[i]; }); for (const k in H.PED.mesh) H.PED.mesh[k].visible = false; });
  await still('dismembered-skin', [r.b[0] + 2.6, r.b[1] + 2.6, r.b[2] - 2.6], r.b, 50);
  await page.evaluate(() => { const H = window.__havoc; for (const k in H.PED.mesh) H.PED.mesh[k].visible = true; });

  // ---- far away: the low-detail mesh ----
  await page.evaluate(() => { window.__havoc.PSK.LOD_D = 0; }); await sleep(400);
  await still('lod1', [L[0] + 1.65, L[1] + 1.5, L[2] - 4.6], [L[0] + 1.65, L[1] + 0.95, L[2]], 40);
  await page.evaluate(() => { window.__havoc.PSK.LOD_D = 30; });
  // ---- a crowd from the street ----
  const C = await page.evaluate(() => { const H = window.__havoc, hp = H.HERO.p; return [hp.x, hp.y, hp.z]; });
  await still('street', [C[0], C[1] + 9, C[2] - 4], [C[0], C[1] + 1, C[2] + 22], 55);

  // ---- the gunship's thermal view ----
  const gun = await page.evaluate(() => { const H = window.__havoc; H.callGunship(); H.AC.t = H.AC.IN - 0.05; return H.AC.state; });
  ok(await until(() => window.__havoc.AC.state === 'station', 15000), `gunship on station (${gun})`);

  // ---- the school kids ----
  const sc = await page.evaluate(() => {
    const H = window.__havoc, s = (H.getW().schools || [])[0]; if (!s) return null;
    const hp = H.HERO.p; hp.x = s.cx + (s.yard.x1 - s.yard.x0) * 0.7; hp.z = s.cz; hp.y = H.heightAt(hp.x, hp.z); H.KIDS.alarmT = -999;
    return { cx: (s.yard.x0 + s.yard.x1) / 2, cz: (s.yard.z0 + s.yard.z1) / 2, y: s.h, w: s.yard.x1 - s.yard.x0 };
  });
  if (sc) {
    const kidsOn = await until(() => { const K = window.__havoc.KIDS; return K && K.shown && K.skin && K.skin.list.some(S => S.mesh.count > 0); }, 20000);
    const kr = await page.evaluate(() => { const K = window.__havoc.KIDS; return { on: K.list.filter(k => k.on).length, real: K.list.filter(k => k.on && k.model >= 0).length, drawn: K.skin ? K.skin.list.reduce((s, S) => s + S.mesh.count, 0) : 0 }; });
    ok(kidsOn && kr.real === kr.on && kr.drawn >= kr.on, `school kids use the child model (${kr.real} of ${kr.on}, ${kr.drawn} drawn)`);
    const k0 = await page.evaluate(() => { const k = window.__havoc.KIDS.list.find(q => q.on); return [k.x, k.y, k.z]; });
    await still('kids', [k0[0] + 5, k0[1] + 3, k0[2] - 5], [k0[0], k0[1] + 0.6, k0[2]], 50);
    await still('kids-close', [k0[0] + 1.6, k0[1] + 1.1, k0[2] - 1.6], [k0[0], k0[1] + 0.6, k0[2]], 45);
    await page.evaluate(([x, z]) => { const H = window.__havoc; H.acView(true); H.AC.ax = H.AC.cx = x; H.AC.az = H.AC.cz = z; H.AC.fov = 14; H.PSK.hotN = 0; }, [sc.cx, sc.cz]); await sleep(3000);
    await page.screenshot({ path: `${SP}/shots/${TAG}-gunship.png` });
    ok(await page.evaluate(() => window.__havoc.PSK.hotN > 0), 'the gunship sight marks the real people');
    await page.evaluate(() => window.__havoc.acView(false)); await sleep(500);
  } else ok(false, 'no school on this map');

  // ---- Simple look ----
  r = await page.evaluate(() => { const H = window.__havoc; H.settings.people = 'simple'; const hp = H.HERO.p, q = H.spawnPedAt(hp.x + 3, hp.z + 3, 'civ'); const m = q ? q.model : 'none'; H.settings.people = 'real'; const q2 = H.spawnPedAt(hp.x - 3, hp.z + 3, 'civ'); return [m, q2 ? q2.model : 'none']; });
  ok(r[0] === -1 && r[1] >= 0, `People look: Simple spawns the blocky look, Real the models (${r})`);
  // ---- cost: frame time with real people vs blocky ----
  const fps = await page.evaluate(async () => {
    const H = window.__havoc, measure = () => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); });
    const real = await measure(); const tri = H.renderer.info.render.triangles;
    const saved = H.PED.list.map(p => p.model); for (const p of H.PED.list) p.model = -1;
    const simple = await measure();
    H.PED.list.forEach((p, i) => { p.model = saved[i]; });
    return { real: real.toFixed(1), simple: simple.toFixed(1), tri };
  });
  console.log(`  fps (software renderer): real ${fps.real}, blocky ${fps.simple}; triangles drawn ${fps.tri}`);
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  await browser.close();
})();
