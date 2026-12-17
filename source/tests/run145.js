// #145 people on rooftops: the God menu puts people on the roof you're on, or on the building you're looking at;
// they stay up there (wandering, keeping back from the edge); thrown off, pushed off or walking off, they fall and splat like you do.
// node run145.js SCRATCH DIR [MAP]   (screenshots go to SCRATCH/shots)
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', MAP = process.argv[4] || 'metro', OUT = SP + '/shots/';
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
  await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, { map: MAP, quality: 'low', trafficDensity: 20, pedDensity: 80, police: 'off', mode: 'god', time: 'day', weather: 'clear', gore: 'high', potato: 'off' });
  await page.reload(); await sleep(1500); await page.click('#playBtn');
  for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
  await page.addStyleTag({ content: '#help{display:none!important}' });
  const gt = () => page.evaluate(() => window.__havoc.gt());
  const gwait = async (s, cond) => { const t0 = await gt(); for (let i = 0; i < 4000; i++) { if (cond && await page.evaluate(cond)) return true; if ((await gt()) - t0 >= s) return false; await sleep(50); } return false; };
  await page.evaluate(() => { const v = window.__havoc.G.player; v.vx = v.vz = 0; });
  await page.keyboard.press('KeyF'); await gwait(3, () => window.__havoc.G.onFoot && window.__havoc.HERO.p && !window.__havoc.HERO.p.rag);
  // 1) people in the street don't start falling over (roof logic only for people up off the ground)
  let maxRag = 0, maxUp = 0;
  for (let k = 0; k < 16; k++) {
    await gwait(0.5);
    const s = await page.evaluate(() => { const H = window.__havoc; let rag = 0, up = 0; for (const q of H.PED.list) { if (!q.active || q.isHero || q.indoor) continue; if (q.rag && !q.dead) rag++; else if (!q.rag && q.roofY == null && q.y > H.heightAt(q.x, q.z) + 0.6) up++; } return { rag, up }; });
    maxRag = Math.max(maxRag, s.rag); maxUp = Math.max(maxUp, s.up);
  }
  ok(maxRag === 0 && maxUp === 0, `people in the street stay on their feet, at street level (fallen: ${maxRag}, floating: ${maxUp})`);
  // 2) up on a tall building
  const tb = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), p = H.HERO.p; let best = null;
    for (const b of W.boxes) {
      if (b.gone) continue;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, ht = b.h - H.heightAt(cx, cz), dist = Math.hypot(cx - p.x, cz - p.z);
      if (b.y0 != null && b.y0 > H.heightAt(cx, cz) + 1) continue;   // an upper storey (on the hills every building has a bottom, below the ground)
      if (dist > 600 || ht < 32 || (best && dist > best.dist) || !H.roofSafe(cx, cz, b.h, 5)) continue;
      let ex = cx; while (H.roofHere(ex + 0.25, cz, b.h) && ex < cx + 80) ex += 0.25;   // the east edge, along this line
      let wx = cx; while (H.roofHere(wx - 0.25, cz, b.h) && wx > cx - 80) wx -= 0.25;   // and the west edge
      if (H.roofAt(ex + 1.5, cz, b.h) > H.heightAt(ex + 1.5, cz) + 1 || H.roofAt(wx - 1.5, cz, b.h) > H.heightAt(wx - 1.5, cz) + 1) continue;   // a clear drop both sides
      best = { cx, cz, y: b.h, ex, wx, dist, ht };
    }
    if (!best) return null; window.__tb = best;
    p.x = best.cx; p.z = best.cz; p.y = best.y; H.HERO.vy = 0; p.h = 0; H.CAM.h = 0;
    return { y: +best.y.toFixed(1), ht: +best.ht.toFixed(1), across: +(best.ex - best.wx).toFixed(1), dist: Math.round(best.dist) };
  });
  ok(!!tb, 'found a tall building to stand on ' + JSON.stringify(tb));
  if (!tb) { console.log(fails + ' FAILED'); await browser.close(); return; }
  await gwait(1);
  ok(await page.evaluate(() => { const p = window.__havoc.HERO.p; return Math.abs(p.y - window.__tb.y) < 0.3; }), 'you stand on its roof');
  await page.evaluate(() => { const H = window.__havoc; H.godPeople(1, 'civ'); H.godRoofPeople(6, 'civ', window.__tb.y); });
  const feed1 = await page.evaluate(() => [...document.querySelectorAll('#feed > *')].slice(-1).map(e => e.textContent)[0]);
  const roofers = () => page.evaluate(() => { const H = window.__havoc, b = window.__tb; return H.PED.list.filter(q => q.active && !q.isHero && q.roofY === b.y).length; });
  const n0 = await roofers();
  ok(n0 >= 6, `the God menu puts people on the roof with you (${n0}) — "${feed1}"`);
  await gwait(6);
  const st = await page.evaluate(() => { const H = window.__havoc, b = window.__tb; const L = H.PED.list.filter(q => q.active && !q.isHero && q.roofY === b.y); return { n: L.length, onTop: L.filter(q => !q.rag && Math.abs(q.y - b.y) < 0.3).length, inside: L.filter(q => H.roofHere(q.x, q.z, b.y)).length, walking: L.filter(q => q.sp > 0.1).length }; });
  ok(st.n === n0 && st.onTop === st.n && st.inside === st.n, '6 s later they are all still up there, on their feet ' + JSON.stringify(st));
  await page.evaluate(() => { const H = window.__havoc; H.CAM.op = 0.05; });
  await gwait(0.5); await page.screenshot({ path: OUT + `roof_${MAP}_crowd.png` });
  // 3) grab one at the edge and throw them off
  const setup = await page.evaluate(() => {
    const H = window.__havoc, b = window.__tb, p = H.HERO.p, cz = b.cz;
    const q = H.PED.list.find(q => q.active && !q.isHero && q.roofY === b.y && !q.rag); if (!q) return null; window.__q = q;
    p.x = b.ex - 1.7; p.z = cz; p.y = b.y; p.h = Math.PI / 2; H.CAM.h = Math.PI / 2; H.HERO.vy = 0;
    q.x = b.ex - 0.75; q.z = cz; q.y = b.y; q.h = -Math.PI / 2; q.state = 'walk'; q.rwT = H.gt() + 30; q.tx = q.x; q.tz = q.z;
    return { edge: +(b.ex - q.x).toFixed(2) };
  });
  await gwait(0.15);
  await page.keyboard.press('KeyG'); const held = await gwait(1, () => window.__havoc.MELEE.held === window.__q);
  ok(held, 'G grabs someone at the edge ' + JSON.stringify(setup));
  await gwait(0.3); await page.keyboard.press('KeyG');
  await gwait(0.7); await page.evaluate(() => { window.__havoc.CAM.op = 0.9; }); await page.screenshot({ path: OUT + `roof_${MAP}_thrown.png` });
  const sp1 = await gwait(8, () => window.__q.rag && window.__q.rag.splat);
  const r1 = await page.evaluate(() => { const H = window.__havoc, q = window.__q, P = q.rag ? q.rag.pos : null; return { splat: !!(q.rag && q.rag.splat), dead: q.dead, y: P ? +(P[25] - H.heightAt(P[24], P[26])).toFixed(2) : null }; });
  ok(sp1 && r1.dead, `tap G again: thrown off the roof, they fall ${tb.ht} m and splat ` + JSON.stringify(r1));
  await gwait(1.2);
  await page.evaluate(() => { const H = window.__havoc, P = window.__q.rag.pos, x = P[24], y = P[25], z = P[26]; H.__pf = H.renderer.render.bind(H.renderer);
    H.renderer.render = (sc, cm) => { const C = cm.position.clone(), Qn = cm.quaternion.clone(); cm.position.set(x + 0.6, y + 7, z + 0.6); cm.lookAt(x, y, z); cm.updateMatrixWorld(); H.__pf(sc, cm); cm.position.copy(C); cm.quaternion.copy(Qn); cm.updateMatrixWorld(); }; });
  await gwait(0.3); await page.screenshot({ path: OUT + `roof_${MAP}_splat.png` });
  await page.evaluate(() => { const H = window.__havoc; H.renderer.render = H.__pf; });
  // 4) someone who walks off the edge (heading somewhere else, not wandering the roof) goes over and splats too
  const w = await page.evaluate(() => {
    const H = window.__havoc, b = window.__tb, cz = b.cz;
    const q = H.PED.list.find(q => q.active && !q.isHero && q.roofY === b.y && !q.rag && q !== window.__q); if (!q) return null; window.__w = q;
    q.roofY = null; q.state = 'walk'; q.x = b.wx + 2; q.z = cz; q.y = b.y; q.h = -Math.PI / 2; q.tx = b.wx - 30; q.tz = cz;
    return true;
  });
  const fell = await gwait(5, () => !!window.__w.rag);
  const sp2 = fell && await gwait(8, () => window.__w.rag && window.__w.rag.splat);
  ok(w && fell && sp2, 'someone who walks off the edge goes over and splats (walked off: ' + fell + ', splat: ' + sp2 + ')');
  // 5) pushed off a lower roof (12 to 22 m): no splat, but they don't get up either
  const low = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), p = H.HERO.p; let best = null;
    for (const b of W.boxes) {
      if (b.gone) continue;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, ht = b.h - H.heightAt(cx, cz), dist = Math.hypot(cx - p.x, cz - p.z);
      if (b.y0 != null && b.y0 > H.heightAt(cx, cz) + 1) continue;   // an upper storey (on the hills every building has a bottom, below the ground)
      if (dist > 400 || ht < 14 || ht > 20 || (best && dist > best.dist) || !H.roofSafe(cx, cz, b.h, 1.5)) continue;
      let ex = cx; while (H.roofHere(ex + 0.25, cz, b.h) && ex < cx + 60) ex += 0.25;
      if (H.roofAt(ex + 2, cz, b.h) > H.heightAt(ex + 2, cz) + 0.5) continue;
      best = { ex, cz, y: b.h, dist, ht };
    }
    if (!best) return null;
    const q = H.PED.list.find(q => q.active && !q.isHero && !q.rag && !q.dead && q !== window.__q && q !== window.__w); if (!q) return null; window.__l = q;
    q.x = best.ex - 0.3; q.z = best.cz; q.y = best.y; q.roofY = best.y; H.toRagdoll(q, 3, 0, 0, null);
    return { ht: +best.ht.toFixed(1) };
  });
  if (low) {
    await gwait(6, () => window.__havoc.HERO && window.__l.rag && window.__l.rag.still > 30);
    const r3 = await page.evaluate(() => { const q = window.__l; return { dead: q.dead, splat: !!(q.rag && q.rag.splat) }; });
    ok(r3.dead && !r3.splat, `pushed off a ${low.ht} m roof: a hard landing they don't get up from, but not a splat ` + JSON.stringify(r3));
  } else console.log('(no 14-20 m building nearby to try a shorter fall)');
  // 6) looking at a building from the street: people go on its roof
  const look = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), p = H.HERO.p, b = window.__tb, cz = b.cz;
    p.x = b.ex + 25; p.z = cz; p.y = H.heightAt(p.x, p.z); H.HERO.vy = 0; p.h = -Math.PI / 2; H.CAM.h = -Math.PI / 2; H.CAM.op = -0.35;
    return true;
  });
  await gwait(1);
  const lk = await page.evaluate(() => { const H = window.__havoc, L = H.godRoofLook(); return L ? { y: +L.y.toFixed(1), same: Math.abs(L.y - window.__tb.y) < 0.2 } : null; });
  await page.evaluate(() => window.__havoc.godRoofPeople(8, 'civ'));
  const f2 = await page.evaluate(() => [...document.querySelectorAll('#feed > *')].slice(-1).map(e => e.textContent)[0]);
  const n2 = await page.evaluate(() => { const H = window.__havoc, L = H.godRoofLook(); return L ? H.PED.list.filter(q => q.active && q.roofY === L.y && !q.rag).length : 0; });
  ok(lk && n2 >= 8, `Rooftop crowd: from the street, looking up at a building, 8 people go on its roof (${n2}) ${JSON.stringify(lk)} — "${f2}"`);
  await gwait(1); await page.screenshot({ path: OUT + `roof_${MAP}_look.png` });
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})();
