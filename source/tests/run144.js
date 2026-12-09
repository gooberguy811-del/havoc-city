// #144 potato mode: the Settings switch, the potato look on and off, potato chunks and butter from a splat, no shader errors
// node run144.js SCRATCH DIR [MAP]   (screenshots go to SCRATCH/shots)
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3], MAP = process.argv[4] || 'neon', OUT = SP + '/shots/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  let errs = [];
  page.on('pageerror', e => errs.push('PAGE ' + e.message));
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || /shader|WebGLProgram|THREE\./i.test(t)) errs.push(m.type() + ' ' + t.slice(0, 300)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, { map: MAP, quality: 'medium', trafficDensity: 40, pedDensity: 80, police: 'off', mode: 'normal', time: 'day', weather: 'clear', potato: 'off', gore: 'high' });
  await page.reload(); await sleep(1500); await page.click('#playBtn');
  for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
  const gt = () => page.evaluate(() => window.__havoc.gt());
  const gwait = async (s, cond) => { const t0 = await gt(); for (let i = 0; i < 3000; i++) { if (cond && await page.evaluate(cond)) return true; if ((await gt()) - t0 >= s) return false; await sleep(50); } return false; };
  await gwait(2);
  await page.evaluate(() => { const v = window.__havoc.G.player; v.vx = v.vz = 0; });
  await page.keyboard.press('KeyF'); await gwait(3, () => window.__havoc.G.onFoot);
  await gwait(1.5);
  await page.addStyleTag({ content: '#help{display:none!important}' });
  errs = errs.filter(e => !/ERR_TUNNEL|ERR_PROXY|net::/.test(e) && !/^warning/.test(e)); ok(!errs.length, 'boots with no errors ' + errs.slice(0, 2).join(' | ')); errs = [];
  await page.screenshot({ path: OUT + `pot_${MAP}_0off.png` });
  // the Settings switch
  await page.keyboard.press('Escape'); await sleep(400);
  const opened = await page.evaluate(() => { window.__havoc.openSettings(); return !document.querySelector('#settings').hidden; });
  await sleep(400);
  const row = await page.evaluate(() => { const l = document.querySelector('#lbl-potato'); return l ? l.textContent : null; });
  ok(opened && /Potato mode/.test(row || ''), 'Settings has a Potato mode switch');
  const clicked = await page.evaluate(() => { const b = [...document.querySelectorAll('#setBody .seg button')].find(b => b.closest('.setrow').querySelector('#lbl-potato') && /On/.test(b.textContent)); if (b) b.click(); return !!b; });
  ok(clicked && await page.evaluate(() => window.__havoc.POT.on), 'clicking On turns potato mode on');
  if (!clicked) await page.evaluate(() => { const H = window.__havoc; H.settings.potato = 'on'; H.potApply(); });
  await page.evaluate(() => { document.querySelector('#settings').hidden = true; }); await sleep(200);
  await page.evaluate(() => { const H = window.__havoc; if (H.G.paused) H.togglePause(); });
  await page.keyboard.press('Escape').catch(() => {}); await sleep(300);
  await page.evaluate(() => { const H = window.__havoc; if (H.G.paused) H.togglePause(); });
  await gwait(1.2);
  await page.screenshot({ path: OUT + `pot_${MAP}_1on.png` });
  // look at the sky: the sun is a potato
  const sunInfo = await page.evaluate(() => { const H = window.__havoc, s = H.POT.sun; return s ? { vis: s.visible, y: +s.position.y.toFixed(0) } : null; });
  ok(sunInfo && sunInfo.vis && sunInfo.y > 100, 'the sun is a potato, up in the sky ' + JSON.stringify(sunInfo));
  const cam0 = await page.evaluate(() => { const H = window.__havoc, s = H.POT.sun; if (!s) return null; const c = H.camera.position, sav = { h: H.CAM.h, p: H.CAM.p }; H.__lookSun = true; return sav; });
  if (cam0) {
    await page.evaluate(() => { const H = window.__havoc; H.__pf = H.renderer.render.bind(H.renderer); H.renderer.render = (sc, cm) => { if (H.POT.sun && H.POT.sun.visible) { const y0 = cm.position.y; cm.position.y += 160; cm.lookAt(H.POT.sun.position.x, H.POT.sun.position.y - 260, H.POT.sun.position.z); cm.updateMatrixWorld(); H.__pf(sc, cm); cm.position.y = y0; cm.updateMatrixWorld(); } else H.__pf(sc, cm); }; });
    await gwait(0.4); await page.screenshot({ path: OUT + `pot_${MAP}_sky.png` });
    await page.evaluate(() => { const H = window.__havoc; H.renderer.render = H.__pf; });
  }
  // splat a walker near the hero
  const sp = await page.evaluate(() => {
    const H = window.__havoc, p = H.HERO.p;
    const q = H.PED.list.filter(q => q.active && !q.rag && !q.dead && !q.isHero && !q.mission && !q.indoor).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!q) return null;
    const d = H.camera.getWorldDirection(H.camera.position.clone()); const fx = d.x / Math.hypot(d.x, d.z), fz = d.z / Math.hypot(d.x, d.z); q.x = p.x + fx * 6; q.z = p.z + fz * 6; q.y = H.heightAt(q.x, q.z);
    H.toRagdoll(q, 0, 0, 0, null); H.killPed(q, false); const R = q.rag;
    H.splatBody(q, R.pos[24], H.heightAt(R.pos[24], R.pos[26]), R.pos[26], 40);
    return { splat: !!q.rag.splat, chunks: H.POT.chunks.length };
  });
  ok(sp && sp.splat && sp.chunks >= 9, 'a splat throws out chunks of potato ' + JSON.stringify(sp));
  await gwait(0.25); await page.screenshot({ path: OUT + `pot_${MAP}_2splat_air.png` });
  await gwait(2.5);
  const st = await page.evaluate(() => { const H = window.__havoc, L = H.POT.chunks; return { n: L.length, rest: L.filter(c => c.rest).length, meshCount: H.POT.mesh && H.POT.mesh.count, blood: '#' + H.COL.blood.getHexString() }; });
  ok(st.rest === st.n && st.meshCount === st.n, 'the chunks land and lie still ' + JSON.stringify(st));
  const yel = await page.evaluate(() => { const c = window.__havoc.COL.blood; return c.r > 0.5 && c.g > 0.2 && c.b < 0.2; }); ok(yel, 'the blood is butter (yellow) ' + st.blood);
  await page.screenshot({ path: OUT + `pot_${MAP}_3splat_rest.png` });
  await page.evaluate(() => { const H = window.__havoc, L = H.POT.chunks; let x = 0, z = 0; for (const c of L) { x += c.x / L.length; z += c.z / L.length; } H.__pf = H.renderer.render.bind(H.renderer);
    H.renderer.render = (sc, cm) => { const P = cm.position.clone(); cm.position.set(x + 2.2, H.heightAt(x, z) + 2.4, z + 2.2); cm.lookAt(x, H.heightAt(x, z), z); cm.updateMatrixWorld(); H.__pf(sc, cm); cm.position.copy(P); cm.updateMatrixWorld(); }; });
  await gwait(0.3); await page.screenshot({ path: OUT + `pot_${MAP}_3close.png` });
  await page.evaluate(() => { const H = window.__havoc; H.renderer.render = H.__pf; });
  // turn it off again at once
  await page.evaluate(() => { const H = window.__havoc; H.settings.potato = 'off'; H.potApply(); });
  await gwait(1);
  const offSt = await page.evaluate(() => { const H = window.__havoc; return { on: H.POT.on, chunks: H.POT.chunks.length, blood: '#' + H.COL.blood.getHexString(), sun: H.POT.sun && H.POT.sun.visible }; });
  ok(!offSt.on && !offSt.chunks && offSt.blood === '#400001' && !offSt.sun, 'turning it off puts the blood, sun and bits back ' + JSON.stringify(offSt));
  await page.screenshot({ path: OUT + `pot_${MAP}_4off_again.png` });
  // and on again (programs come back from the cache)
  await page.evaluate(() => { const H = window.__havoc; H.settings.potato = 'on'; H.potApply(); }); await gwait(0.6);
  const progs = await page.evaluate(() => window.__havoc.renderer.info.programs.length);
  errs = errs.filter(e => !/ERR_TUNNEL|ERR_PROXY|net::/.test(e) && !/^warning/.test(e)); ok(!errs.length, 'no shader or page errors ' + errs.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})();
