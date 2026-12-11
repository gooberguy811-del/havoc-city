// god mode's Cash button: the money is taken back when you leave god mode (in game, on the menu, or after a reload)
// node run149.js SCRATCH DIR
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(() => { const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 10, pedDensity: 10, police: 'off', mode: 'god' }); H.saveSettings(); localStorage.setItem('havoc.cash', '500'); localStorage.removeItem('havoc.godCash'); });
  await page.reload(); await sleep(1500); await page.click('#playBtn');
  for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
  const press = () => page.evaluate(() => { const H = window.__havoc, it = H.godTabs().items.items.find(i => i.name === 'Cash'); it.go(); return H.MIS.cash; });
  const cash = () => page.evaluate(() => window.__havoc.MIS.cash);
  ok(await cash() === 500, 'starts with $500');
  ok(await press() === 10500 && await press() === 20500, 'Cash twice: $20,500');
  ok(await page.evaluate(() => window.__havoc.GOD.cash) === 20000, 'god mode remembers it gave $20,000');
  await page.evaluate(() => window.__havoc.addCash(-300));   // spend a little
  // leave god mode in game
  await page.evaluate(() => { window.__havoc.settings.mode = 'normal'; });
  await sleep(1500);
  ok(await cash() === 200, `out of god mode, the god money is gone: $${await cash()} (500 - 300 spent)`);
  ok(await page.evaluate(() => [...document.querySelectorAll('#feed > *')].some(e => /taken back/.test(e.textContent))), 'and the feed says so');
  // back to god mode, press it, then reload in normal mode: still taken back
  await page.evaluate(() => { const H = window.__havoc; H.settings.mode = 'god'; H.saveSettings(); });
  await press();
  await page.evaluate(() => { const H = window.__havoc; H.settings.mode = 'normal'; H.saveSettings(); });   // (saved before the next frame can take it back)
  await page.evaluate(() => { localStorage.setItem('havoc.cash', String(window.__havoc.MIS.cash)); });
  await page.reload(); await sleep(2000);
  ok(await cash() === 200, `left god mode by reloading: taken back too ($${await cash()})`);
  // spent more than you had of your own: you can't go below $0
  await page.evaluate(() => { const H = window.__havoc; H.settings.mode = 'god'; H.saveSettings(); });
  await page.evaluate(() => { const H = window.__havoc, it = H.godTabs().items.items.find(i => i.name === 'Cash'); it.go(); H.addCash(-10100); });
  await page.click('.modecard[data-mode="normal"]').catch(() => page.evaluate(() => { const c = document.querySelector('.modecard[data-mode="normal"]'); c && c.click(); }));
  ok(await cash() === 0 && await page.evaluate(() => window.__havoc.GOD.cash) === 0, `on the menu: spent it all, left at $${await cash()}, nothing owed`);
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})();
