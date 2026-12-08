// v49 real jets: a business jet, a passenger jet and a jumbo parked at the airport and flyable; the gate airliners
// and the low pass use the real passenger jet; the God menu spawns all three in the air.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'jets';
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
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 20, pedDensity: 30, police: 'off', time: 'day', weather: 'clear', mode: 'normal' }); H.saveSettings(); });
  await page.reload(); await sleep(1500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const until = async (fn, ms = 30000, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg)) return true; await sleep(150); } return false; };
  // a still from any camera, straight from the renderer
  const still = async (name, from, at, fov = 50) => {
    const url = await page.evaluate(([f, a, fv]) => {
      const H = window.__havoc, c = new THREE.PerspectiveCamera(fv, 1280 / 760, 0.5, 4000);
      c.position.set(f[0], f[1], f[2]); c.lookAt(a[0], a[1], a[2]); H.renderer.render(H.scene, c); return H.renderer.domElement.toDataURL('image/png');
    }, [from, at, fov]);
    fs.writeFileSync(`${SP}/shots/${TAG}-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  };
  await page.click('#playBtn');
  ok(await until(() => { const H = window.__havoc; return H.G && H.G.player && H.PLANES.list.length > 0; }, 60000), 'game starts on the city map');
  await sleep(2500);

  const jets = await page.evaluate(() => {
    const H = window.__havoc, out = {};
    for (const pl of H.PLANES.list) if (H.PLANE_DEFS[pl.type].mesh) {
      let tris = 0, tex = 0; pl.m.root.traverse(o => { if (o.isMesh) { tris += o.geometry.attributes.position.count / 3; if (o.material.map) tex++; } });
      out[pl.type] = { x: Math.round(pl.x), z: Math.round(pl.z), yaw: +pl.yaw.toFixed(2), tris, tex, gear: !!pl.m.gear && pl.m.gear.visible && pl.m.gear.children.length > 0, y: +pl.y.toFixed(2) };
    }
    return out;
  });
  console.log('  ' + JSON.stringify(jets));
  ok(jets.bizjet && jets.liner && jets.jumbo && jets.liner.tex > 0 && jets.bizjet.tex > 0 && jets.jumbo.gear && jets.liner.gear, 'a business jet, a passenger jet and a jumbo are parked at the airport, gear down, textured');
  const L = jets.liner, J = jets.jumbo, B = jets.bizjet;
  if (L && J && B) {
    const cx = (L.x + J.x + B.x) / 3, cz = (L.z + J.z + B.z) / 3;
    await still('overhead', [cx - 1, 420, cz + 1], [cx, 0, cz], 60);
    await still('liner', [L.x + 38, 9, L.z + 34], [L.x, 4, L.z], 45);
    await still('jumbo', [J.x - 60, 14, J.z + 55], [J.x, 7, J.z], 45);
    await still('bizjet', [B.x + 16, 4, B.z + 18], [B.x, 2, B.z], 45);
  }
  // the gate airliners (static, real model)
  const gate = await page.evaluate(() => { const H = window.__havoc; let found = null; H.scene.traverse(o => { if (!found && o.gear && o.parent && o.parent !== H.scene && !H.PLANES.list.some(p => p.m.body === o)) { const v = new THREE.Vector3(); o.getWorldPosition(v); found = [v.x, v.y, v.z]; } }); return found; });
  ok(!!gate, 'the airliners at the gates are the real passenger jet');
  if (gate) await still('gate', [gate[0] - 40, 14, gate[2] - 30], [gate[0], 4, gate[2]], 45);

  // ---- take off in the passenger jet ----
  const tk = await page.evaluate(() => {
    const H = window.__havoc, pl = H.PLANES.list.find(p => p.type === 'liner');
    if (H.G.player) H.exitVehicle();
    H.enterPlane(pl); pl.T = 1; return { ok: H.G.plane === pl };
  });
  ok(tk.ok, 'you can climb into the passenger jet');
  await page.keyboard.down('KeyW');
  await until(() => { const p = window.__havoc.G.plane; return p && p.speed > 50; }, 120000);
  await page.screenshot({ path: `${SP}/shots/${TAG}-takeoff-roll.png` });
  await page.keyboard.down('Space');
  const air = await until(() => { const p = window.__havoc.G.plane; return p && !p.ground && p.y - window.__havoc.heightAt(p.x, p.z) > 40; }, 150000);
  await page.keyboard.up('Space');
  const st = await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; return p ? { alt: Math.round(p.y - H.heightAt(p.x, p.z)), kmh: Math.round(p.speed * 3.6), gear: p.m.gear.visible, hp: p.hp, wreck: p.wreck } : null; });
  ok(air && st && !st.wreck && !st.gear, `the passenger jet takes off and folds its gear away (${JSON.stringify(st)})`);
  await sleep(1500);
  await page.screenshot({ path: `${SP}/shots/${TAG}-climb.png` });
  await page.keyboard.up('KeyW');

  // ---- God menu: each jet spawned in the air ----
  await page.evaluate(() => { const H = window.__havoc; H.settings.mode = 'god'; H.saveSettings(); });
  for (const k of ['jumbo', 'bizjet']) {
    const r = await page.evaluate(k => { const H = window.__havoc; H.godPlane(k); const p = H.G.plane; return p ? { type: p.type, alt: Math.round(p.y - H.heightAt(p.x, p.z)), kmh: Math.round(p.speed * 3.6) } : null; }, k);
    await sleep(2500);
    const r2 = await page.evaluate(() => { const H = window.__havoc, p = H.G.plane; return p ? { alt: Math.round(p.y - H.heightAt(p.x, p.z)), wreck: p.wreck } : null; });
    ok(r && r.type === k && r2 && !r2.wreck && r2.alt > 60, `God menu: the ${k} spawns flying (${JSON.stringify(r)} -> ${JSON.stringify(r2)})`);
    await page.screenshot({ path: `${SP}/shots/${TAG}-fly-${k}.png` });
  }
  const tabs = await page.evaluate(() => window.__havoc.godTabs().air.items.map(i => i.name).join(', '));
  ok(/Passenger Jet/.test(tabs) && /Jumbo Jet/.test(tabs) && /Business Jet/.test(tabs), `the God menu lists the jets (${tabs})`);
  ok(errs.length === 0, 'no page errors'); for (const e of errs.slice(0, 5)) console.log('  ' + e);
  await browser.close();
})();
