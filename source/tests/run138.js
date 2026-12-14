// v52 look shops: the clothes store, the barber and the plastic surgeon (66s-style.js), the new worn gear, the player's own body on a motorbike
// Walk up to each counter, check the dressing room opens, try things on, pay or leave, and photograph the gear on a line-up of people.
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'look';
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
  const shot = async name => page.screenshot({ path: `${SP}/shots/${TAG}-${name}.png` });
  const boot = async map => {
    await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
    await page.evaluate(m => { localStorage.removeItem('havoc_look'); const H = window.__havoc; Object.assign(H.settings, { map: m, quality: 'low', trafficDensity: 0, pedDensity: 10, police: 'off', time: 'day', weather: 'clear', mode: 'normal', people: 'real', gore: 'high' }); H.saveSettings(); }, map);
    await page.reload(); await sleep(1500);
    await page.evaluate(() => { if (window.__havoc.SPAWN) window.__havoc.SPAWN.auto = true; });
    await page.click('#playBtn');
    const ok1 = await until(() => { const H = window.__havoc; return !!(H.G && H.G.player); }, 120000);
    await page.evaluate(() => { const v = window.__havoc.G.player; window.__start = [v.x, v.z, v.h]; });
    return ok1;
  };
  // step off the counter towards the middle of the shop, then back on
  const stepOff = async kind => page.evaluate(k => {
    const H = window.__havoc, st = H.SHOP.list.find(s => s.kind === k), p = H.HERO.p, dx = (st.ix0 + st.ix1) / 2 - st.mx, dz = (st.iz0 + st.iz1) / 2 - st.mz, d = Math.hypot(dx, dz) || 1;
    p.x = st.mx + dx / d * 2.6; p.z = st.mz + dz / d * 2.6;
  }, kind);
  const stepOn = async kind => page.evaluate(k => { const H = window.__havoc, st = H.SHOP.list.find(s => s.kind === k), p = H.HERO.p; p.x = st.mx; p.z = st.mz; }, kind);
  const home = async () => page.evaluate(() => { const H = window.__havoc, p = H.HERO.p, s = window.__start; if (!H.G.onFoot) H.exitVehicle(); p.x = s[0]; p.z = s[1]; p.y = H.heightAt(s[0], s[1]); p.h = s[2]; p.sp = 0; p.rag = false; });
  // stand at a shop's counter (or chair) and wait for the dressing room
  const visit = async kind => page.evaluate(k => {
    const H = window.__havoc, st = H.SHOP.list.find(s => s.kind === k); if (!st) return null;
    if (!H.G.onFoot) H.exitVehicle();
    H.selectWeapon(0); const p = H.HERO.p; p.x = st.mx; p.z = st.mz; p.sp = 0; H.STYLE.cool = false;
    return { name: st.name, x: st.mx, z: st.mz, clerk: !!st.clerk };
  }, kind);

  // ================= Neon City =================
  ok(await boot('neon'), 'the game starts (neon)');
  const sites = await page.evaluate(() => { const H = window.__havoc; return H.LOOK_SHOPS.map(k => { const s = H.SHOP.list.find(q => q.kind === k); return s ? [k, Math.round(s.cx), Math.round(s.cz)] : [k, null]; }); });
  console.log('neon look shops', JSON.stringify(sites));
  ok(sites.every(s => s[1] != null), 'neon has a clothes shop, a barber and a surgeon');
  await page.evaluate(() => { const H = window.__havoc; H.MIS.cash = 20000; });

  // ---- the clothes store: try on a whole outfit and pay ----
  console.log('clothes', JSON.stringify(await visit('clothes')));
  ok(await until(() => window.__havoc.STYLE.open && window.__havoc.STYLE.kind === 'clothes', 20000), 'the dressing room opens at the clothes counter');
  await sleep(1500); await shot('clothes-ui');
  const outfit = { top: 'hoodie', topCol: '#d22f3c', out: 'bomber', outCol: '#3f5f45', bot: 'jeans', hat: 'cowboy', hatCol: '#6b4a2b', glasses: 'aviators', acc: ['chain', 'watch', 'earrings', 'backpack'], shoes: 'boots' };
  const c1 = await page.evaluate(o => {
    const H = window.__havoc, T = H.HUM_TOPS || {}; for (const k in o) H.styleSet(L => { L[k] = Array.isArray(o[k]) ? [...o[k]] : o[k]; });
    return { cost: H.styleCost(H.STYLE.L0, H.STYLE.L), cash: H.MIS.cash, btn: document.querySelector('#stylePay').textContent, tabs: [...document.querySelectorAll('#styleTabs button')].map(b => b.textContent) };
  }, outfit);
  console.log('outfit', JSON.stringify(c1));
  ok(c1.cost > 0 && /Pay \$/.test(c1.btn), `the outfit has a price (${c1.cost})`);
  ok(c1.tabs.length === 8, 'eight clothes tabs: ' + c1.tabs.join(', '));
  await sleep(1200);
  await page.click('#styleTabs button:nth-child(2)'); await sleep(900); await shot('clothes-jackets');
  await page.click('#styleTabs button:nth-child(6)'); await sleep(900); await shot('clothes-hats');
  await page.click('#styleTabs button:nth-child(8)'); await sleep(900); await shot('clothes-extras');
  await page.click('#stylePay'); await sleep(600);
  const paid = await page.evaluate(c => { const H = window.__havoc, s = JSON.parse(localStorage.getItem('havoc_look') || 'null'); return { open: H.STYLE.open, spent: Math.round(c - H.MIS.cash), hat: H.HERO.look.hat, saved: !!s && s.hat === 'cowboy' && s.out === 'bomber' && s.acc.includes('backpack'), gear: H.HERO.p.gear.map(g => g.id) }; }, c1.cash);
  console.log('paid', JSON.stringify(paid));
  ok(!paid.open && paid.spent === c1.cost && paid.hat === 'cowboy' && paid.saved, 'paying closes the room, takes the money and saves the look');
  ok(['cowboy', 'aviators', 'earrings', 'backpack'].every(g => paid.gear.includes(g)), 'the player wears the new hat, glasses, earrings and backpack');
  await home(); await sleep(1800);
  const HP = await page.evaluate(() => { const p = window.__havoc.HERO.p; return [p.x, p.y, p.z, p.h]; });
  const fr = (d, up, side = 0) => [HP[0] + Math.sin(HP[3]) * d + Math.cos(HP[3]) * side, HP[1] + up, HP[2] + Math.cos(HP[3]) * d - Math.sin(HP[3]) * side];
  await still('outfit-front', fr(2.6, 1.2, 0.3), [HP[0], HP[1] + 0.95, HP[2]], 44);
  await still('outfit-back', fr(-2.6, 1.3, -0.3), [HP[0], HP[1] + 1.0, HP[2]], 44);
  await still('outfit-face', fr(0.8, 1.66, 0.12), [HP[0], HP[1] + 1.6, HP[2]], 34);
  // stepping off and back on opens it again
  await stepOff('clothes'); await sleep(800); await stepOn('clothes');
  ok(await until(() => window.__havoc.STYLE.open, 8000), 'stepping away and back opens the room again');
  await page.keyboard.press('Escape'); await sleep(400);
  ok(await page.evaluate(() => !window.__havoc.STYLE.open), 'Escape leaves the room');

  // ---- the barber: a new cut, then leave without paying (it reverts) ----
  console.log('barber', JSON.stringify(await visit('barber')));
  ok(await until(() => window.__havoc.STYLE.open && window.__havoc.STYLE.kind === 'barber', 20000), 'the barber chair opens the room');
  const h0 = await page.evaluate(() => window.__havoc.HERO.look.hair);
  await page.evaluate(() => { const H = window.__havoc; H.styleSet(L => { L.hair = 'mohawk'; L.hairCol = '#3fb27f'; L.beard = 'goatee'; }); });
  await sleep(2200); await shot('barber-ui');
  const cuts = await page.evaluate(() => [...document.querySelectorAll('.stOpts .stOpt b')].map(b => b.textContent));
  ok(['Side parting', 'Slicked back', 'Messy', 'Long waves', 'Dreadlocks'].every(n => cuts.some(c => c.includes(n))), `the barber has the new cuts (${cuts.length} cuts)`);
  const tryOn = await page.evaluate(() => window.__havoc.HERO.look.hair);
  await page.click('#styleLeave'); await sleep(900);
  const back = await page.evaluate(() => ({ hair: window.__havoc.HERO.look.hair, saved: JSON.parse(localStorage.getItem('havoc_look')).hair }));
  ok(tryOn === 'mohawk' && back.hair === h0 && back.saved === h0, `you see the cut while trying it, and leaving puts it back (${h0} → ${tryOn} → ${back.hair})`);

  // ---- the surgeon: a gender swap and a new shape, paid ----
  console.log('surgeon', JSON.stringify(await visit('surgeon')));
  ok(await until(() => window.__havoc.STYLE.open && window.__havoc.STYLE.kind === 'surgeon', 20000), 'reception opens the surgeon');
  const g0 = await page.evaluate(() => window.__havoc.HERO.look.body.g);
  const op = await page.evaluate(g => { const H = window.__havoc; H.styleSet(L => { L.body.g = g > 0.5 ? 0 : 1; L.body.mu = 0.7; L.body.ht = 1.06; L.body.face = 'round'; L.skin = '#8d5a3b'; }); return H.styleCost(H.STYLE.L0, H.STYLE.L); }, g0);
  await sleep(2200); await shot('surgeon-ui');
  await page.click('#stylePay'); await sleep(1500);
  const after = await page.evaluate(() => { const H = window.__havoc; return { g: H.HERO.look.body.g, face: H.HERO.look.body.face, skin: H.HERO.look.skin, open: H.STYLE.open }; });
  ok(Math.abs(after.g - g0) === 1 && after.face === 'round' && after.skin === '#8d5a3b' && !after.open, `the operation sticks (body ${g0} → ${after.g}, $${op})`);
  const HQ = await page.evaluate(() => { const p = window.__havoc.HERO.p; return [p.x, p.y, p.z, p.h]; });
  await still('swapped', [HQ[0] + Math.sin(HQ[3]) * 2.6, HQ[1] + 1.2, HQ[2] + Math.cos(HQ[3]) * 2.6], [HQ[0], HQ[1] + 0.95, HQ[2]], 44);
  // too poor: the pay button is off
  await page.evaluate(() => { window.__havoc.MIS.cash = 10; });
  await stepOff('surgeon'); await sleep(800); await stepOn('surgeon');
  ok(await until(() => window.__havoc.STYLE.open, 8000), 'the surgeon opens again after stepping away');
  const poor = await page.evaluate(() => { const H = window.__havoc; H.styleSet(L => { L.body.g = 0.5; }); return { dis: document.querySelector('#stylePay').disabled, cash: H.MIS.cash }; });
  await page.keyboard.press('Enter'); await sleep(300);
  ok(poor.dis && await page.evaluate(() => window.__havoc.STYLE.open && window.__havoc.MIS.cash === 10), 'you can\'t pay with too little cash');
  await page.keyboard.press('Escape'); await sleep(600);
  // the shop interiors, from inside by the door (you stand in the middle, so the roof is off)
  for (const k of ['clothes', 'barber', 'surgeon']) {
    const s = await page.evaluate(k => { const H = window.__havoc, st = H.SHOP.list.find(q => q.kind === k), p = H.HERO.p, x = (st.ix0 + st.ix1) / 2, z = (st.iz0 + st.iz1) / 2; p.x = x; p.z = z; return [x, st.h, z, st.mx, st.mz, st.ix0, st.iz0, st.ix1, st.iz1]; }, k);
    await sleep(900);
    const dx = s[0] - s[3], dz = s[2] - s[4], d = Math.hypot(dx, dz) || 1, cx = Math.min(s[7] - 0.4, Math.max(s[5] + 0.4, s[0] + dx / d * 3)), cz = Math.min(s[8] - 0.4, Math.max(s[6] + 0.4, s[2] + dz / d * 3));
    await still('room-' + k, [cx, s[1] + 3.2, cz], [s[3], s[1] + 0.9, s[4]], 70);
    await page.evaluate(() => { const H = window.__havoc; if (H.STYLE.open) H.styleClose(false); }); await sleep(200);
  }
  await home(); await sleep(300);

  // ---- every new piece of gear on a line-up of people ----
  await home(); await sleep(500);
  const line = await page.evaluate(() => {
    const H = window.__havoc, hp = H.HERO.p, x0 = hp.x, z0 = hp.z + 30, out = [];
    const sets = [['cap', 'shades'], ['beanie'], ['bucket', 'specs'], ['sunhat'], ['cowboy', 'aviators'], ['tophat'], ['earrings'], ['backpack']];
    H.PSK.LOD_D = 1000;
    sets.forEach((s, i) => {
      const q = H.spawnPedAt(x0 + (i - 3.5) * 0.9, z0, 'civ'); if (!q) return;
      const mi = i % 2 ? H.HUM.hero : H.HUM.beach[i % H.HUM.beach.length];
      H.pskFit(q, mi, 1); q.hue = 0; q.shade = 1; q.mission = true; q.state = 'idle'; q.sp = 0; q.h = Math.PI; q.y = H.heightAt(q.x, q.z);
      q.gear = s.map((id, j) => ({ id, col: ['#d22f3c', '#1f4fd1', '#f5b700', '#3f5f45', '#6b4a2b', '#16171a', '#d8b24a', '#2a3550'][i] }));
      out.push([q.x, q.y, q.z]);
    });
    return out;
  });
  ok(line.length === 8, 'eight people wear the new gear');
  await sleep(2000);
  const a = line[0], b = line[7], mx = (a[0] + b[0]) / 2;
  await still('gear', [mx, a[1] + 1.7, a[2] - 4.2], [mx, a[1] + 1.45, a[2]], 50);
  await still('gear-heads1', [a[0] + 1.35, a[1] + 1.7, a[2] - 1.6], [a[0] + 1.35, a[1] + 1.55, a[2]], 46);
  await still('gear-heads2', [a[0] + 4.95, a[1] + 1.7, a[2] - 1.6], [a[0] + 4.95, a[1] + 1.55, a[2]], 46);
  await still('gear-back', [mx + 0.8, a[1] + 1.6, a[2] + 3.6], [mx + 0.8, a[1] + 1.2, a[2]], 50);

  // ---- the player's own body on a motorbike ----
  await home(); await sleep(500);
  const bike = await page.evaluate(() => {
    const H = window.__havoc, hp = H.HERO.p;
    const v = new H.Vehicle(Object.assign(H.randomTrafficCfg(), { body: 'bike' }), 'parked'); v.place(hp.x + 4, hp.z, hp.h, 0); H.VEH.list.push(v);
    H.enterVehicle(v); window.__mb = v; return !!v;
  });
  ok(bike, 'a motorbike to ride');
  const rode = await until(() => { const H = window.__havoc, v = window.__mb; return v === H.G.player && v.riderReal && v.rp && v.rp.model === H.HUM.hero; }, 15000);
  ok(rode, 'the player rides it in their own body' + (rode ? '' : ' ' + await page.evaluate(() => { const H = window.__havoc, v = window.__mb; return JSON.stringify({ pl: v === H.G.player, rr: v.riderReal, rp: v.rp && v.rp.model, hero: H.HUM.hero, fp: H.CAM.fpBike, kind: v.kind, dead: H.HERO.p.dead }); })));
  const rg = await page.evaluate(() => (window.__mb.rp || { gear: [] }).gear.map(g => g.id));
  console.log('rider gear', JSON.stringify(rg));
  await sleep(1200);
  const V = await page.evaluate(() => { const v = window.__mb; return [v.x, v.y, v.z, v.h]; });
  await still('ride', [V[0] + Math.sin(V[3]) * 2.6 + Math.cos(V[3]) * 2.2, V[1] + 1.5, V[2] + Math.cos(V[3]) * 2.6 - Math.sin(V[3]) * 2.2], [V[0], V[1] + 0.9, V[2]], 45);
  await page.evaluate(() => window.__havoc.exitVehicle()); await sleep(800);
  ok(await page.evaluate(() => { const H = window.__havoc; return H.G.onFoot && H.HERO.p.model === H.HUM.hero; }), 'getting off, the player is themselves again');

  // ================= Perth =================
  ok(await boot('perth'), 'the game starts (perth)');
  const ps = await page.evaluate(() => { const H = window.__havoc; return H.LOOK_SHOPS.map(k => { const s = H.SHOP.list.find(q => q.kind === k); return s ? [k, Math.round(s.cx), Math.round(s.cz)] : [k, null]; }); });
  console.log('perth look shops', JSON.stringify(ps));
  ok(ps.every(s => s[1] != null), 'Perth has a clothes shop, a barber and a surgeon');
  await page.evaluate(() => { window.__havoc.MIS.cash = 5000; });
  for (const k of ['clothes', 'barber', 'surgeon']) {
    await visit(k);
    const o = await until(k => window.__havoc.STYLE.open && window.__havoc.STYLE.kind === k, 25000, k);
    ok(o, `Perth ${k}: the room opens`);
    if (o) { await sleep(1500); await shot('perth-' + k); }
    await page.evaluate(() => { const H = window.__havoc; if (H.STYLE.open) H.styleClose(false); }); await sleep(300);
    await home(); await sleep(300);
  }
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  await browser.close();
})();
