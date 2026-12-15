// v53 battery and the Perth map: the frame-rate limit (60 by default, 30, none), the menu and pause drawing at a
// trickle, Battery saver (On, and Auto following the charger: 30 FPS, one pixel per screen pixel, no shadows, no glow),
// the sound card resting while paused; the Perth big map on a 2x screen settling at every zoom with no holes
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'batt';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
async function open(browser, opts, set) {
  const page = await browser.newPage(opts);
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  // a laptop battery we can plug and unplug (Chrome's Battery Status API)
  await page.addInitScript(() => {
    const L = []; window.__batt = { charging: true, level: 0.8, chargingTime: 0, dischargingTime: Infinity, addEventListener: (t, f) => { if (t === 'chargingchange') L.push(f); } };
    window.__plug = on => { window.__batt.charging = on; for (const f of L) f(); };
    navigator.getBattery = () => Promise.resolve(window.__batt);
  });
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, set);
  await page.reload(); await sleep(1500);
  return { page, errs };
}
const rate = async (page, ms = 3000) => {   // drawn frames a second, from the renderer's own count
  const a = await page.evaluate(() => [window.__havoc.renderer.info.render.frame, performance.now()]); await sleep(ms);
  const b = await page.evaluate(() => [window.__havoc.renderer.info.render.frame, performance.now()]);
  return (b[0] - a[0]) / ((b[1] - a[1]) / 1000);
};
(async () => {
  fs.mkdirSync(`${SP}/shots`, { recursive: true });
  const browser = await launch();
  // ---------- the frame rate: a tiny window, so the software renderer keeps up with the screen ----------
  {
    const { page, errs } = await open(browser, { viewport: { width: 360, height: 240 } }, { map: 'neon', quality: 'low', trafficDensity: 0, pedDensity: 0, police: 'off', people: 'simple', time: 'day', weather: 'clear', mode: 'normal', battery: 'auto', fpsCap: '60' });
    const H0 = await page.evaluate(() => ({ cap: window.__havoc.settings.fpsCap, batt: window.__havoc.settings.battery }));
    ok(H0.cap === '60' && H0.batt === 'auto', `the defaults: a 60 FPS limit and Auto battery saver (${H0.cap}, ${H0.batt})`);
    const raw = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
    console.log(`  the screen refreshes ${raw.toFixed(1)} times a second here`);
    const menu = await rate(page);
    ok(menu > 10 && menu <= 32, `the menu draws its turning car at most 30 times a second (${menu.toFixed(1)})`);
    await page.click('#playBtn');
    const t0 = Date.now(); while (Date.now() - t0 < 60000) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
    await sleep(2500);
    await rate(page);   // settle: the first seconds compile shaders
    await page.evaluate(() => { window.__havoc.settings.fpsCap = 'max'; });
    let gmax = await rate(page);
    await page.evaluate(() => { window.__havoc.settings.fpsCap = '60'; });
    const g60 = await rate(page);
    await page.evaluate(() => { window.__havoc.settings.fpsCap = '30'; });
    const g30 = await rate(page);
    // the scene is still warming up through the first three (the rate climbs from one to the next whatever the limit):
    // no limit again at the end, and the better of the two
    await page.evaluate(() => { window.__havoc.settings.fpsCap = 'max'; });
    const gmax2 = await rate(page);
    console.log(`  game: no limit → ${gmax.toFixed(1)}, limit 60 → ${g60.toFixed(1)}, limit 30 → ${g30.toFixed(1)}, no limit again → ${gmax2.toFixed(1)} frames a second`);
    gmax = Math.max(gmax, gmax2);
    // the software renderer here may not manage 60 (or even 30): then a limit should just not get in the way
    ok(g30 <= 31.5 && g30 > Math.min(20, gmax * 0.75), 'a 30 limit draws about 30 frames a second (or as many as this machine can)');
    ok(g60 <= 61.5 && (gmax > 45 ? g60 > 40 : g60 > gmax * 0.75), 'a 60 limit draws no more than 60, and doesn\'t slow a machine that can\'t reach it');
    ok(gmax >= g60 - 3, 'no limit draws as many as the screen allows');
    await page.evaluate(() => { window.__havoc.settings.fpsCap = '60'; });
    // battery saver On
    await page.evaluate(() => { const H = window.__havoc; H.settings.battery = 'on'; H.applyQuality(); });
    const gOn = await rate(page);
    const sv = await page.evaluate(() => { const H = window.__havoc; return { saving: H.saving(), pr: H.renderer.getPixelRatio(), shadow: H.sun.castShadow, cap: H.frameCap() }; });
    ok(sv.saving && sv.cap === 30 && gOn <= 31.5, `Battery saver On: 30 frames a second (${gOn.toFixed(1)})`);
    ok(sv.pr <= 1 && !sv.shadow, `…one pixel per screen pixel and no shadows (pixel ratio ${sv.pr}, shadows ${sv.shadow})`);
    await page.evaluate(() => { const H = window.__havoc; H.settings.battery = 'off'; H.applyQuality(); });
    // Auto: follows the charger
    await page.evaluate(() => { const H = window.__havoc; H.settings.battery = 'auto'; H.applyQuality(); window.__plug(false); });
    await sleep(400);
    const un = await page.evaluate(() => ({ saving: window.__havoc.saving(), stored: localStorage.getItem('havoc.unplugged'), feed: [...document.querySelectorAll('#feed *')].map(e => e.textContent).join(' | ') }));
    ok(un.saving && un.stored === 'true', `Auto: unplugging turns the saver on and remembers it for the next load (${un.stored})`);
    ok(/battery saver on/i.test(un.feed), 'Auto: a message says so');
    await page.evaluate(() => window.__plug(true)); await sleep(400);
    const pl = await page.evaluate(() => ({ saving: window.__havoc.saving(), shadow: window.__havoc.sun.castShadow }));
    ok(!pl.saving, 'Auto: plugging back in turns it off again');
    // paused: a trickle, and the sound card rests
    await page.evaluate(() => window.__havoc.togglePause(true));
    const gp = await rate(page);
    ok(gp <= 7, `paused, the still picture is redrawn only about 6 times a second (${gp.toFixed(1)})`);
    await sleep(4500);
    const snd = await page.evaluate(() => { const S = window.__havoc.SFX; return S.ctx ? S.ctx.state : 'none'; });
    ok(snd === 'suspended' || snd === 'none', `paused, the sound card rests (${snd})`);
    await page.evaluate(() => window.__havoc.togglePause(false)); await sleep(1200);
    const snd2 = await page.evaluate(() => { const S = window.__havoc.SFX; return S.ctx ? S.ctx.state : 'none'; });
    ok(snd2 === 'running' || snd2 === 'none', `back in the game, it wakes (${snd2})`);
    // the settings menu has the two new rows
    await page.evaluate(() => window.__havoc.openSettings());
    const rows = await page.evaluate(() => [...document.querySelectorAll('#setBody .setrow span')].map(s => s.firstChild && s.firstChild.textContent));
    ok(rows.includes('Battery saver') && rows.includes('Frame rate limit'), 'Settings has Battery saver and Frame rate limit');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
    await page.close();
  }
  // ---------- Battery saver remembered: the next load picks the built-in graphics chip ----------
  {
    const { page, errs } = await open(browser, { viewport: { width: 360, height: 240 } }, { map: 'neon', quality: 'medium', battery: 'on' });
    const r = await page.evaluate(() => { const H = window.__havoc, gl = H.renderer.getContext(); return { attr: gl.getContextAttributes().powerPreference, pr: H.renderer.getPixelRatio() }; });
    ok(r.attr === 'low-power', `Battery saver On asks for the low-power graphics chip (${r.attr})`);
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
    await page.close();
  }
  // ---------- the Perth big map on a 2x laptop screen ----------
  {
    const { page, errs } = await open(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, { map: 'perth', quality: 'low', trafficDensity: 10, pedDensity: 10, police: 'off', time: 'day', weather: 'clear', mode: 'normal', battery: 'off' });
    await page.click('#playBtn');
    const t0 = Date.now(); while (Date.now() - t0 < 120000) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
    ok(await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player)), 'Perth starts');
    await sleep(3000);
    await page.locator('#minimap').screenshot({ path: `${SP}/shots/${TAG}-minimap.png` });
    let settled = 0, holes = [], maxCache = 0;
    for (const z of [1, 2.5, 5, 7, 10]) {
      const r = await page.evaluate(async z => {
        const H = window.__havoc, B = H.BM; if (!B.open) H.openBigMap(); const F = H.PF(); B.cx = F.x; B.cz = F.z; B.s = B.fit * z; H.drawBigMap();
        const M = H.OSM_MAP, cv = B.cv, g = cv.getContext('2d'); let last = -1, still = 0, f = 0, hole = 0;
        const count = () => M.cache.size + M.base.size;
        for (; f < 600 && still < 20; f++) { await new Promise(r => requestAnimationFrame(r)); const n = count(); if (n === last && !B.more) still++; else still = 0; last = n; }
        const w = cv.width, h = cv.height, d = g.getImageData(0, 0, w, h).data, Bd = H.getW().mapBounds || H.getW().bounds, s = B.s, tx = w / 2 - B.cx * s, ty = h / 2 - B.cz * s; let n = 0;
        for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) { const wx = (x - tx) / s, wz = (y - ty) / s; if (wx < Bd.x0 || wx > Bd.x1 || wz < Bd.z0 || wz > Bd.z1) continue; n++; const o = (y * w + x) * 4; if (d[o] === 26 && d[o + 1] === 33 && d[o + 2] === 25) hole++; }
        return { frames: f, settled: still >= 20, hole: hole / Math.max(1, n), cache: M.cache.size, max: M.max };
      }, z);
      console.log(`  zoom ${z}: settled after ${r.frames} frames: ${r.settled}, empty ${(r.hole * 100).toFixed(1)}%, cache ${r.cache}/${r.max}`);
      if (r.settled) settled++; holes.push(r.hole); maxCache = Math.max(maxCache, r.cache);
      await page.screenshot({ path: `${SP}/shots/${TAG}-bigmap-z${z}.png` });
    }
    ok(settled === 5, `the big map stops redrawing at every zoom (${settled} of 5)`);
    ok(holes.every(h => h < 0.002), 'no empty holes in the map once drawn');
    ok(maxCache <= 150, `the tile cache stays within its size (${maxCache})`);
    // panning around: never a hole, even while new tiles are made
    const pan = await page.evaluate(async () => {
      const H = window.__havoc, B = H.BM, cv = B.cv, g = cv.getContext('2d'); B.s = B.fit * 4; let worst = 0;
      for (let k = 0; k < 30; k++) {
        B.cx += 700; B.cz += k % 2 ? 300 : -300; H.drawBigMap(); await new Promise(r => requestAnimationFrame(r));
        const w = cv.width, h = cv.height, d = g.getImageData(w / 4, h / 4, w / 2, h / 2).data; let hole = 0, n = 0;
        for (let o = 0; o < d.length; o += 4 * 37) { n++; if (d[o] === 26 && d[o + 1] === 33 && d[o + 2] === 25) hole++; }
        worst = Math.max(worst, hole / n);
      }
      H.closeBigMap(); return worst;
    });
    ok(pan < 0.01, `panning across the map shows no holes while tiles are made (worst ${(pan * 100).toFixed(1)}%)`);
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
    await page.close();
  }
  await browser.close();
})();
