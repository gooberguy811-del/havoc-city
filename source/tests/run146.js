// #146 the map's edge, for pilots: a glowing wall where planes get turned back, fading in as you fly toward it,
// a warning before you reach it, the line on the minimap; the plane still turns back there.
// node run146.js SCRATCH DIR [MAP]   (screenshots go to SCRATCH/shots)
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', MAP = process.argv[4] || 'neon', OUT = SP + '/shots/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  let errs = [];
  page.on('pageerror', e => errs.push('PAGE ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::|ERR_/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, { envV: 1, map: MAP, quality: 'low', trafficDensity: 20, pedDensity: 20, police: 'off', mode: 'god', time: 'day', weather: 'clear', godRide: 'on', godPlaneDmg: 'off' });
  await page.reload(); await sleep(1500); await page.click('#playBtn');
  for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
  await page.addStyleTag({ content: '#help{display:none!important}' });
  const gt = () => page.evaluate(() => window.__havoc.gt());
  const gwait = async (s, cond) => { const t0 = await gt(); for (let i = 0; i < 4000; i++) { if (cond && await page.evaluate(cond)) return true; if ((await gt()) - t0 >= s) return false; await sleep(50); } return false; };
  await gwait(1);
  ok(await page.evaluate(() => !window.__havoc.EDGE.mesh || !window.__havoc.EDGE.mesh.visible), 'no wall while driving about');
  // a plane, flying east, 300 m short of the turn-back line
  const st = await page.evaluate(() => {
    const H = window.__havoc, E = H.edgeBox(), G = H.G;
    window.__feedLog = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) window.__feedLog.push(n.textContent); }).observe(document.querySelector('#feed'), { childList: true });   // feed lines last 4 real seconds: keep every one (headless frames are slow)
    const pl = new H.Plane({ type: 'sparrow', x: E.x1 - 300, z: (E.z0 + E.z1) / 2, yaw: Math.PI / 2 }); H.PLANES.list.push(pl);
    if (!G.onFoot) H.toggleVehicle(); pl.ground = false; pl.y = 140; pl.V.set(45, 0, 0); pl.T = 0.9; pl.sync(); H.enterPlane(pl); window.__pl = pl;
    return { E: E.x1, x: Math.round(pl.x) };
  });
  await gwait(1.2);
  const a = await page.evaluate(() => { const H = window.__havoc, M = H.EDGE.mesh; return { vis: !!(M && M.visible), a: M ? +M.material.uniforms.uA.value.toFixed(2) : 0, d: Math.round(H.edgeBox().x1 - window.__pl.x) }; });
  ok(a.vis && a.a > 0.4, 'flying toward the edge, the wall shows up ' + JSON.stringify(a));
  const warned = await gwait(8, () => window.__feedLog.some(t => /Edge of the map/.test(t)));
  const msg = await page.evaluate(() => window.__feedLog.find(t => /Edge of the map/.test(t)) || null);
  ok(warned, 'a warning before you get there: ' + msg);
  await page.evaluate(() => { const H = window.__havoc; H.CAM.h = Math.PI / 2; });
  await page.screenshot({ path: OUT + `edge_${MAP}_near.png` });
  // keep going: it turns back at the wall, and never gets far past it
  let maxPast = -1e9; for (let k = 0; k < 24; k++) { await gwait(0.5); const d = await page.evaluate(() => window.__pl.x - window.__havoc.edgeBox().x1); maxPast = Math.max(maxPast, d); }
  const back = await page.evaluate(() => { const pl = window.__pl; return { vx: Math.round(pl.V.x), yaw: +pl.yaw.toFixed(2) }; });
  ok(maxPast < 260 && back.vx < 10, `the plane is still turned back at the wall (went ${Math.round(maxPast)} m past it, now heading ${JSON.stringify(back)})`);
  await page.screenshot({ path: OUT + `edge_${MAP}_turn.png` });
  // back in the middle: the wall fades away
  await page.evaluate(() => { const pl = window.__pl, H = window.__havoc, E = H.edgeBox(); pl.x = (E.x0 + E.x1) / 2; pl.z = (E.z0 + E.z1) / 2; pl.sync(); });
  await gwait(2);
  ok(await page.evaluate(() => { const M = window.__havoc.EDGE.mesh; return !M || !M.visible; }), 'in the middle of the map it is out of sight (it only glows near you)');
  await page.evaluate(() => { const H = window.__havoc; H.leavePlane && H.leavePlane(); });
  await gwait(2);
  ok(await page.evaluate(() => { const M = window.__havoc.EDGE.mesh; return !M || !M.visible; }), 'out of the plane, it is gone');
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})();
