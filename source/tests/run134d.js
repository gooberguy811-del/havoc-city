// debug stills for the real people's ragdoll pieces: each detached limb close up, only the skinned meshes drawn
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'pdbg';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
  page.on('pageerror', e => errs.push(e.message));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 0, pedDensity: 0, police: 'off', time: 'day', weather: 'clear', mode: 'normal', people: 'real', gore: 'high' }); H.saveSettings(); });
  await page.reload(); await sleep(1500);
  const until = async (fn, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn)) return true; await sleep(150); } return false; };
  fs.mkdirSync(`${SP}/shots`, { recursive: true });
  // a still with only the skinned people drawn (toggled inside the same call so the game loop cannot undo it)
  const still = async (name, from, at, fov = 50) => {
    const url = await page.evaluate(([f, a, fv]) => {
      const H = window.__havoc, c = new THREE.PerspectiveCamera(fv, 1280 / 760, 0.05, 4000);
      const hid = []; for (const k in H.PED.mesh) { hid.push(H.PED.mesh[k]); H.PED.mesh[k].visible = false; }
      c.position.set(f[0], f[1], f[2]); c.lookAt(a[0], a[1], a[2]); H.renderer.render(H.scene, c); const u = H.renderer.domElement.toDataURL('image/png');
      for (const m of hid) m.visible = true; return u;
    }, [from, at, fov]);
    fs.writeFileSync(`${SP}/shots/${TAG}-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  };
  await page.click('#playBtn');
  await until(() => { const H = window.__havoc; return !!(H.G && H.G.player); }, 60000);
  await sleep(1500);
  await page.evaluate(() => {
    const H = window.__havoc; H.exitVehicle(); H.PSK.LOD_D = 1000;
    const hp = H.HERO.p, mk = (dx, mi) => { const q = H.spawnPedAt(hp.x + dx, hp.z + 25, 'civ'); H.pskFit(q, mi, 1); q.mission = true; q.state = 'idle'; q.sp = 0; q.h = Math.PI; return q.slot; };
    window.__a = mk(-3, H.PSK.adults[1]); window.__b = mk(3, H.PSK.adults[2]);
  });
  await sleep(800);
  await page.evaluate(() => { const H = window.__havoc, a = H.PED.list[window.__a]; H.toRagdoll(a, 0, 0, 0.5, null); H.killPed(a, true); H.detach(a, 'armL'); H.detach(a, 'legR'); H.detach(a, 'head'); });
  await sleep(2500);
  const pts = await page.evaluate(() => {
    const H = window.__havoc, a = H.PED.list[window.__a], R = a.rag, P = R.pos, g = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    return { body: g(8), armL: g(R.ends.uaL[0]), legR: g(R.ends.ulR[0]), head: g(R.ends.head[0]), hand: g(R.ends.laL[1]), foot: g(R.ends.llR[1]), headTop: g(0) };
  });
  console.log(JSON.stringify(pts));
  for (const [k, p] of Object.entries(pts)) if (k !== 'hand' && k !== 'foot' && k !== 'headTop') await still(k, [p[0] + 1.3, p[1] + 1.2, p[2] - 1.3], p, 45);
  await page.evaluate(() => { const H = window.__havoc, b = H.PED.list[window.__b]; H.toRagdoll(b, 0, 0, 0.5, null); H.killPed(b, true); H.splatBody(b, b.rag.pos[24], H.heightAt(b.rag.pos[24], b.rag.pos[26]), b.rag.pos[26], 32); });
  await sleep(2500);
  const sp = await page.evaluate(() => { const H = window.__havoc, b = H.PED.list[window.__b], R = b.rag, P = R.pos; return { det: Object.keys(R.det), c: [P[24], P[25], P[26]], parts: Object.keys(R.det).map(n => { const i = n === 'head' ? R.ends.head[0] : R.ends[{ armL: 'uaL', armR: 'uaR', legL: 'ulL', legR: 'ulR' }[n]][0]; return [n, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; }) }; });
  console.log(JSON.stringify(sp));
  await still('splat-top', [sp.c[0], sp.c[1] + 6, sp.c[2] - 0.5], sp.c, 50);
  for (const [n, x, y, z] of sp.parts) await still('splat-' + n, [x + 1.2, y + 1.2, z - 1.2], [x, y, z], 45);
  console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no errors');
  await browser.close();
})();
