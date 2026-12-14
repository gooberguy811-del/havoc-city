// v52 the customisable body (MakeHuman): the player, police and beach bodies; shapes, clothes, hair, the painted texture
// Probe: a line-up of every body, close-ups of faces, and the painted texture saved as a picture.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || "body";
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
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 0, pedDensity: 10, police: 'off', time: 'day', weather: 'clear', mode: 'normal', people: 'real', gore: 'high' }); H.saveSettings(); });
  await page.reload(); await sleep(1500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const until = async (fn, ms = 30000, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg)) return true; await sleep(150); } return false; };
  fs.mkdirSync(`${SP}/shots`, { recursive: true });
  const still = async (name, from, at, fov = 50) => {
    const url = await page.evaluate(([f, a, fv]) => {
      const H = window.__havoc, c = new THREE.PerspectiveCamera(fv, 1280 / 760, 0.05, 4000);
      c.position.set(f[0], f[1], f[2]); c.lookAt(a[0], a[1], a[2]); H.renderer.render(H.scene, c); return H.renderer.domElement.toDataURL('image/png');
    }, [from, at, fov]);
    fs.writeFileSync(`${SP}/shots/${TAG}-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  };
  const info = await page.evaluate(() => { const H = window.__havoc; return { ok: H.HUM.ok, cops: H.HUM.cops.length, beach: H.HUM.beach.length, hero: H.HUM.hero, models: H.PSK.models.length }; });
  console.log('bodies', JSON.stringify(info));
  ok(info.ok && info.cops === 2 && info.beach === 5 && info.hero >= 0, 'the bodies are made at start');
  await page.click('#playBtn');
  ok(await until(() => { const H = window.__havoc; return !!(H.G && H.G.player); }, 60000), 'the game starts');
  // the texture of the player, as a picture
  const tex = await page.evaluate(() => {
    const H = window.__havoc, M = H.PSK.models[H.HUM.hero], rt = M.map.humRT, w = rt.width, px = new Uint8Array(w * w * 4);
    H.renderer.readRenderTargetPixels(rt, 0, 0, w, w, px);
    const c = document.createElement('canvas'); c.width = c.height = w; const x = c.getContext('2d'), im = x.createImageData(w, w);
    for (let y = 0; y < w; y++) im.data.set(px.subarray((w - 1 - y) * w * 4, (w - y) * w * 4), y * w * 4);
    x.putImageData(im, 0, 0); return c.toDataURL('image/png');
  });
  fs.writeFileSync(`${SP}/shots/${TAG}-texture.png`, Buffer.from(tex.split(',')[1], 'base64'));
  const stage = await page.evaluate(() => {
    const H = window.__havoc; H.exitVehicle(); H.PSK.LOD_D = 1000;
    const hp = H.HERO.p, x0 = hp.x, z0 = hp.z, out = [], ms = [...H.HUM.cops, ...H.HUM.beach];
    hp.h = Math.PI; hp.x = x0 - 3.5; hp.z = z0 + 30; hp.sp = 0;
    ms.forEach((mi, i) => {
      const q = H.spawnPedAt(x0 + (i - 2.5) * 1.0, z0 + 30, 'civ'); if (!q) return;
      H.pskFit(q, mi, 1); q.hue = 0; q.shade = 1; q.mission = true; q.state = 'idle'; q.sp = 0; q.h = Math.PI; q.y = H.heightAt(q.x, q.z); out.push(q.slot);
    });
    window.__line = out; return { n: out.length, hero: hp.model };
  });
  ok(stage.n === 7 && stage.hero === info.hero, `seven bodies line up, the player wears theirs (${JSON.stringify(stage)})`);
  await sleep(2500);
  const L = await page.evaluate(() => { const H = window.__havoc, q = H.PED.list[window.__line[0]]; return [q.x, q.y, q.z]; });
  await still('lineup', [L[0] + 2.0, L[1] + 1.2, L[2] - 7.2], [L[0] + 2.0, L[1] + 0.9, L[2]], 46);
  await still('lineup-back', [L[0] + 2.0, L[1] + 1.4, L[2] + 6.5], [L[0] + 2.0, L[1] + 0.9, L[2]], 46);
  await still('cops', [L[0] + 0.5, L[1] + 1.2, L[2] - 3.2], [L[0] + 0.5, L[1] + 0.95, L[2]], 40);
  await still('face-cop', [L[0], L[1] + 1.62, L[2] - 0.75], [L[0], L[1] + 1.55, L[2]], 32);
  const HP = await page.evaluate(() => { const p = window.__havoc.HERO.p; return [p.x, p.y, p.z]; });
  await still('face-hero', [HP[0], HP[1] + 1.66, HP[2] - 0.75], [HP[0], HP[1] + 1.6, HP[2]], 32);
  await still('feet', [L[0] + 0.5, L[1] + 0.45, L[2] - 1.4], [L[0] + 0.5, L[1] + 0.1, L[2]], 40);
  await still('beach', [L[0] + 4.0, L[1] + 1.1, L[2] - 3.6], [L[0] + 4.0, L[1] + 0.9, L[2]], 44);
  await still('side', [L[0] + 9.5, L[1] + 1.2, L[2] - 0.4], [L[0] + 2.0, L[1] + 0.9, L[2]], 40);
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  await browser.close();
})();
