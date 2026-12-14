// v51 boarding the big jets: walk up to the business jet, passenger jet and jumbo at the nose, the door, the wing
// root, a wingtip and the tail; F boards it from anywhere close to the plane.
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
  await sleep(2000);
  await page.evaluate(() => window.__havoc.exitVehicle()); await sleep(500);
  // stand at a spot around a jet (forward f, side s, in metres from its centre), let collisions settle, see if F boards
  const tryAt = async (type, f, s) => {
    await page.evaluate(([t, f, s]) => {
      const H = window.__havoc, pl = H.PLANES.list.find(p => p.type === t), p = H.HERO.p, fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
      p.x = pl.x + fx * f + fz * s; p.z = pl.z + fz * f - fx * s; p.y = H.heightAt(p.x, p.z); p.vx = p.vz = 0;
    }, [type, f, s]);
    await sleep(400);
    const near = await page.evaluate(() => { const H = window.__havoc, pl = H.nearPlane(); return pl ? pl.type : null; });
    await page.keyboard.press('KeyF'); await sleep(500);
    const r = await page.evaluate(() => { const H = window.__havoc, pl = H.G.plane; const t = pl ? pl.type : null; if (pl) H.leavePlane(); return t; });
    await sleep(600);
    return { near, flew: r };
  };
  for (const t of ['bizjet', 'liner', 'jumbo']) {
    const D = await page.evaluate(t => { const d = window.__havoc.PLANE_DEFS[t]; return { len: d.len, span: d.span, r: d.fusR, cock: d.cockZ }; }, t);
    const spots = { nose: [D.len / 2 + 1.5, 0], door: [D.cock - 2, D.r + 1.2], wingroot: [0, D.r + 1], wingtip: [0, D.span / 2 - 1], tail: [-D.len / 2 + 2, D.r + 1] };
    const res = {};
    for (const [k, [f, s]] of Object.entries(spots)) { const r = await tryAt(t, f, s); res[k] = (r.near ? 'near' : '-') + '/' + (r.flew ? 'FLEW' : 'no'); }
    console.log('  ' + t + ' ' + JSON.stringify(res));
    ok(res.door.endsWith('FLEW') && res.nose.endsWith('FLEW'), `${t}: F at the door and the nose boards it`);
  }
  // ---- the airliners at the gates ----
  const g0 = await page.evaluate(() => { const H = window.__havoc, W = H.getW(), g = (W.gateLiners || [])[0]; return g ? { n: W.gateLiners.length, x: g.x, z: g.z, yaw: g.yaw } : null; });
  ok(g0 && g0.n >= 2, `gate airliners can be boarded (${g0 ? g0.n : 0} on the city airport)`);
  if (g0) {
    await page.evaluate(() => { const H = window.__havoc, g = H.getW().gateLiners[0], D = g.def, p = H.HERO.p, fx = Math.sin(g.yaw), fz = Math.cos(g.yaw), f = D.cockZ - 3, s = D.fusR + 1.4;
      p.x = g.x + fx * f + fz * s; p.z = g.z + fz * f - fx * s; p.y = H.heightAt(p.x, p.z); });
    await sleep(400);
    const pr = await page.evaluate(() => { const H = window.__havoc, n = H.nearPlane(); return { gate: !!(n && n.gate), hint: (document.querySelector('#prompt') || {}).textContent || '' }; });
    await page.keyboard.press('KeyF'); await sleep(600);
    const b = await page.evaluate(() => { const H = window.__havoc, g = H.getW().gateLiners[0], pl = H.G.plane; return { flying: !!pl && pl === g.plane && pl.type === 'liner', hidden: !g.m.visible, x: pl && pl.x, z: pl && pl.z }; });
    ok(pr.gate && b.flying && b.hidden, `F next to a gate airliner's door boards it as a real Passenger Jet (prompt: "${pr.hint.trim().slice(0, 40)}")`);
    await page.keyboard.down('KeyS'); await until(([x, z]) => { const pl = window.__havoc.G.plane; return pl && Math.hypot(pl.x - x, pl.z - z) > 4; }, 40000, [b.x, b.z]); await page.keyboard.up('KeyS'); await sleep(300);
    const pb = await page.evaluate(([x, z]) => { const H = window.__havoc, pl = H.G.plane; return { moved: pl ? Math.hypot(pl.x - x, pl.z - z) : 0, hp: pl && pl.hp, max: pl && pl.def.hp, wreck: pl && pl.wreck }; }, [b.x, b.z]);
    ok(pb.moved > 3.5 && !pb.wreck && pb.hp === pb.max, `S pushes it back from the gate without a scratch (${pb.moved.toFixed(1)} m, ${pb.hp}/${pb.max})`);
    await page.keyboard.down('KeyW'); await until(() => { const pl = window.__havoc.G.plane; return !pl || pl.wreck || pl.V.length() > 7; }, 60000); await sleep(1500); await page.keyboard.up('KeyW');
    const tx = await page.evaluate(() => { const H = window.__havoc, pl = H.G.plane; return { hp: pl.hp, max: pl.def.hp, wreck: pl.wreck, sp: pl.V.length() }; });
    ok(!tx.wreck && tx.hp === tx.max, `taxiing off doesn't hit its own gate boxes (${tx.hp}/${tx.max}, ${tx.sp.toFixed(1)} m/s)`);
    await still('gate-board', [g0.x + 45, 20, g0.z + 45], [g0.x, 3, g0.z], 50);
    // flown off and left: another one is at the gate later, while you're away
    await page.evaluate(() => { const H = window.__havoc; window.__gp = H.G.plane; H.leavePlane(); });
    await until(() => { const H = window.__havoc; return H.G.onFoot && H.HERO.p && !H.HERO.p.rag; }, 30000); await sleep(500);
    await page.evaluate(() => { const H = window.__havoc, g = H.getW().gateLiners[0], pl = window.__gp; pl.x = g.x + 400; pl.z = g.z; pl.V.set(0, 0, 0); pl.gs = 0; pl.T = 0; const p = H.HERO.p; p.x = g.x + 420; p.z = g.z + 30; p.y = H.heightAt(p.x, p.z); g.emptyT = 29; });
    await until(() => { const g = window.__havoc.getW().gateLiners[0]; return g.m.visible; }, 40000);
    console.log('  gate state', JSON.stringify(await page.evaluate(() => { const H = window.__havoc, g = H.getW().gateLiners[0], pl = g.plane, p = H.HERO.p;
      return { emptyT: g.emptyT, inList: !!pl && H.PLANES.list.includes(pl), wreck: pl && pl.wreck, dGate: pl && Math.round(Math.hypot(pl.x - g.x, pl.z - g.z)), hero: p && Math.round(Math.hypot(p.x - g.x, p.z - g.z)), onFoot: H.G.onFoot, plane: !!H.G.plane,
        near: H.PLANES.list.filter(o => !o.wreck && Math.hypot(o.x - g.x, o.z - g.z) < 25).map(o => o.type) }; })));
    const back = await page.evaluate(() => { const g = window.__havoc.getW().gateLiners[0]; return { vis: g.m.visible, plane: !!g.plane }; });
    ok(back.vis && !back.plane, 'a fresh airliner is back at the gate once you have flown the old one away');
  }
  // ---- Perth: the four real terminals have gate airliners too ----
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'perth', quality: 'low', trafficDensity: 10, pedDensity: 20, police: 'off', time: 'day', weather: 'clear', mode: 'normal' }); H.saveSettings(); });
  await page.reload(); await sleep(1500);
  await page.evaluate(() => { window.__havoc.SPAWN.auto = true; });
  await page.click('.mapcard[data-map="perth"]'); await page.click('#playBtn');
  await until(() => { const H = window.__havoc; return H.G && H.G.player && H.getW().id === 'perth' && (H.getW().gateLiners || []).length > 0; }, 180000); await sleep(2000);
  await page.evaluate(() => { const H = window.__havoc; if (H.G.player) H.exitVehicle(); }); await sleep(800);
  const pg = await page.evaluate(() => { const H = window.__havoc, L = H.getW().gateLiners || [], g = L[L.length - 1]; if (!g) return { n: 0 };
    const D = g.def, p = H.HERO.p, fx = Math.sin(g.yaw), fz = Math.cos(g.yaw), f = D.cockZ - 3, s = D.fusR + 1.4;
    p.x = g.x + fx * f + fz * s; p.z = g.z + fz * f - fx * s; p.y = H.heightAt(p.x, p.z); return { n: L.length, x: g.x, z: g.z }; });
  await until(() => !!window.__havoc.nearPlane(), 5000); await sleep(200);   // the terminal streams in round you first
  await page.keyboard.press('KeyF'); await sleep(800);
  const pf = await page.evaluate(() => { const H = window.__havoc, pl = H.G.plane; return pl ? pl.type : null; });
  ok(pg.n >= 10 && pf === 'liner', `Perth: ${pg.n} gate airliners, and F boards one at a terminal (${pf})`);
  if (pf) await still('perth-gate', [pg.x + 50, 25, pg.z + 50], [pg.x, 3, pg.z], 50);
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' / ') : ''));
  await browser.close();
})();
