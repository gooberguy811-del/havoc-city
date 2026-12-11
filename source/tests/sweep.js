// A look round every map, for bugs and for how it looks: in a car, on foot, from a plane, by day and by night,
// on a desktop screen and a phone. Prints every error and warning (counted once each), anything with a broken
// position, and saves screenshots to SCRATCH/sweep/.
// node sweep.js SCRATCH DIR [maps]   e.g. node sweep.js /work test2 neon,perth
const { chromium, devices } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test';
const MAPS = (process.argv[4] || 'neon,perth,nyc,base,sand,test,perthlegacy').split(',');
const OUT = SP + '/sweep/'; fs.mkdirSync(OUT, { recursive: true });
const VENDOR = '/home/user/havoc-city/vendor';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const all = {};
  async function open(map, time, ctxOpts) {
    const ctx = await browser.newContext(ctxOpts || { viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage(); const log = { err: new Map(), warn: new Map() };
    const add = (m, t) => m.set(t, (m.get(t) || 0) + 1);
    page.on('pageerror', e => add(log.err, 'pageerror: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' | ').trim()));
    page.on('console', m => { const t = m.text().replace(/0x[0-9a-f]+/g, '#').slice(0, 300); if (/GPU stall|GL Driver/.test(t)) return; if (m.type() === 'error') add(log.err, t); else if (m.type() === 'warning') add(log.warn, t); });
    await page.route(/^https?:\/\//, r => {
      const u = r.request().url();
      if (/three\.min\.js$/.test(u)) return r.fulfill({ path: VENDOR + '/three.min.js', contentType: 'application/javascript' });
      const m = /\/examples\/js\/(.*)$/.exec(u); if (m) return r.fulfill({ path: VENDOR + '/js/' + m[1], contentType: 'application/javascript' });
      if (/fonts\.googleapis/.test(u)) return r.fulfill({ body: '', contentType: 'text/css' });
      return r.abort();
    });
    await ctx.addInitScript(([map, time]) => { try { const s = JSON.parse(localStorage.getItem('havoc.settings') || '{}'); Object.assign(s, { envV: 1, map, time, weather: 'clear', quality: 'medium', trafficDensity: 45, pedDensity: 45, police: 'normal', battery: 'off' }); localStorage.setItem('havoc.settings', JSON.stringify(s)); } catch (e) { } }, [map, time]);
    await page.goto(`file://${SP}/${DIR}/index.html`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => { const b = document.querySelector('#playBtn'); return b && b.offsetParent !== null; }, null, { timeout: 90000 });
    await sleep(800);
    return { ctx, page, log };
  }
  const gwait = async (page, s) => { const g0 = await page.evaluate(() => window.__havoc.gt()); const t = Date.now(); while (Date.now() - t < 30000 && await page.evaluate(() => window.__havoc.gt()) - g0 < s) await sleep(60); };
  const play = async page => {
    await page.click('#playBtn');
    await page.waitForFunction(() => { const h = document.querySelector('#hud'), l = document.querySelector('#loading'); return h && !h.hidden && l && l.hidden; }, null, { timeout: 120000 });
    // Perth opens the spawn chooser: take the first spot
    await sleep(500); await page.evaluate(() => { const g = document.querySelector('#spawn:not([hidden]) #spGo'); if (g) g.click(); });
    await page.addStyleTag({ content: '#help{display:none!important}' });
    await gwait(page, 2);
  };
  const broken = page => page.evaluate(() => {
    const H = window.__havoc, bad = [];
    for (const v of H.VEH.list) if (![v.x, v.y, v.z, v.h].every(Number.isFinite)) bad.push('vehicle ' + (v.cfg && v.cfg.body));
    for (const p of H.PED.list) if (p.active && ![p.x, p.y, p.z].every(Number.isFinite)) bad.push('person');
    for (const pl of H.PLANES.list) if (![pl.x, pl.y, pl.z].every(Number.isFinite)) bad.push('plane ' + pl.type);
    const c = H.camera ? H.camera.position : null; if (c && ![c.x, c.y, c.z].every(Number.isFinite)) bad.push('camera');
    return bad;
  });
  const shot = (page, name) => page.screenshot({ path: OUT + name + '.png' });
  for (const map of MAPS) {
    // day: driving, on foot, from a plane
    const { ctx, page, log } = await open(map, 'day');
    await play(page);
    await page.keyboard.down('KeyW'); await gwait(page, 2.5); await page.keyboard.up('KeyW'); await gwait(page, 0.5);
    await shot(page, `${map}_1car`);
    await page.evaluate(() => { const H = window.__havoc; if (!H.G.onFoot) H.toggleVehicle(); });
    await gwait(page, 1.5); await page.keyboard.down('KeyW'); await gwait(page, 1.5); await page.keyboard.up('KeyW');
    await shot(page, `${map}_2foot`);
    await page.evaluate(() => {
      const H = window.__havoc, F = H.HERO.focus, pl = new H.Plane({ type: 'sparrow', x: F.x, z: F.z, yaw: H.HERO.p.h || 0 }); H.PLANES.list.push(pl);
      pl.ground = false; pl.y = 150; pl.V.set(Math.sin(pl.yaw) * 45, 0, Math.cos(pl.yaw) * 45); pl.T = 0.8; pl.sync(); H.enterPlane(pl);
    });
    await gwait(page, 3); await shot(page, `${map}_3plane`);
    const bad = await broken(page);
    await ctx.close();
    // night, driving
    const n = await open(map, 'night'); await play(n.page);
    await n.page.keyboard.down('KeyW'); await gwait(n.page, 2); await n.page.keyboard.up('KeyW'); await gwait(n.page, 0.5);
    await shot(n.page, `${map}_4night`);
    for (const [k, v] of n.log.err) log.err.set(k, (log.err.get(k) || 0) + v);
    for (const [k, v] of n.log.warn) log.warn.set(k, (log.warn.get(k) || 0) + v);
    await n.ctx.close();
    console.log(`=== ${map}: ${log.err.size} errors, ${log.warn.size} kinds of warning${bad.length ? ', BROKEN: ' + bad.join(', ') : ''}`);
    for (const [k, v] of log.err) console.log('  ERR  ' + (v > 1 ? v + 'x ' : '') + k);
    for (const [k, v] of log.warn) console.log('  warn ' + (v > 1 ? v + 'x ' : '') + k);
    all[map] = { err: log.err.size, warn: log.warn.size, bad };
  }
  // the menu and the HUD on a phone
  if (MAPS.includes('neon')) {
    const ph = await open('neon', 'day', { ...devices['iPhone 13 landscape'] });
    await shot(ph.page, 'phone_0menu'); await play(ph.page); await shot(ph.page, 'phone_1hud');
    await ph.page.evaluate(() => { const H = window.__havoc; if (!H.G.onFoot) H.toggleVehicle(); }); await gwait(ph.page, 1); await shot(ph.page, 'phone_2foot');
    for (const [k, v] of ph.log.err) console.log('  phone ERR  ' + (v > 1 ? v + 'x ' : '') + k);
    await ph.ctx.close();
    const d = await open('neon', 'day'); await shot(d.page, 'desk_0menu'); await d.ctx.close();
  }
  console.log(JSON.stringify(all));
  await browser.close();
})();
