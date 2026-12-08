// The City Taxi is locked in the garage until The Accountant job is passed (old saves that already passed it keep it).
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'taxi';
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
  // an old save: the taxi was picked before it needed unlocking, and The Accountant was never passed
  await page.evaluate(() => {
    const H = window.__havoc; Object.assign(H.settings, { map: 'neon', quality: 'low', trafficDensity: 20, pedDensity: 30, police: 'normal', time: 'day', weather: 'clear', mode: 'normal' }); H.saveSettings();
    localStorage.setItem('havoc.car', JSON.stringify({ body: 'm_taxi', paint: '#f2c21b' })); localStorage.setItem('havoc.unlocked', '{}'); localStorage.setItem('havoc.done', '{}');
  });
  await page.reload(); await sleep(1500);
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const until = async (fn, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn)) return true; await sleep(150); } return false; };

  let r = await page.evaluate(() => { const H = window.__havoc; return { body: H.carCfg.body, locked: H.bodyLocked('m_taxi'), saved: JSON.parse(localStorage.getItem('havoc.car')).body }; });
  ok(r.locked, 'the City Taxi starts locked');
  ok(r.body === 'viper' && r.saved === 'viper', `a saved taxi goes back to the stock car (${r.body}, saved ${r.saved})`);

  await page.evaluate(() => window.__havoc.openGarage()); await sleep(800);
  r = await page.evaluate(() => { const H = window.__havoc; H.setCar('body', 'm_taxi'); const t = [...document.querySelectorAll('#garage button, #garage [role=option], #garage *')].map(e => e.textContent).find(s => /City Taxi/.test(s) && s.length < 160) || ''; return { body: H.carCfg.body, label: t }; });
  ok(r.body === 'viper', 'picking the locked taxi in the garage is refused');
  ok(/🔒/.test(r.label) && /Accountant/.test(r.label), `garage shows the lock and how to open it: "${r.label}"`);
  await page.screenshot({ path: `${SP}/${TAG}_garage.png` });

  await page.click('#garageDrive');
  ok(await until(() => { const H = window.__havoc; return H.G && H.G.player && H.MIS.defs.length > 0; }, 60000), 'the game starts');
  r = await page.evaluate(() => { const H = window.__havoc, d = H.MIS.defs.find(q => q.id === 'snatch'); if (!d) return { has: false }; H.startMission(d); H.passMission(); return { has: true, unl: !!H.MIS.unlocked.accountant, locked: H.bodyLocked('m_taxi') }; });
  ok(r.has && r.unl && !r.locked, `passing The Accountant unlocks the taxi (${JSON.stringify(r)})`);
  ok(await until(() => /New car unlocked/.test(document.querySelector('#mbTitle').textContent) && /City Taxi/.test(document.querySelector('#mbSub').textContent), 12000), 'a "New car unlocked: City Taxi" banner shows');
  await page.screenshot({ path: `${SP}/${TAG}_banner.png` });

  await page.reload(); await sleep(1500);
  await page.evaluate(() => window.__havoc.openGarage()); await sleep(800);
  r = await page.evaluate(() => { const H = window.__havoc; H.setCar('body', 'm_taxi'); return { body: H.carCfg.body, paint: H.carCfg.paint }; });
  ok(r.body === 'm_taxi', `after a reload the taxi can be picked in the garage (${r.body}, paint ${r.paint})`);

  // a save that passed The Accountant before this update gets the taxi straight away
  await page.evaluate(() => { localStorage.setItem('havoc.unlocked', '{}'); localStorage.setItem('havoc.done', JSON.stringify({ snatch: true })); });
  await page.reload(); await sleep(1500);
  r = await page.evaluate(() => { const H = window.__havoc; return { locked: H.bodyLocked('m_taxi'), body: H.carCfg.body, saved: JSON.parse(localStorage.getItem('havoc.unlocked')).accountant }; });
  ok(!r.locked && r.body === 'm_taxi' && r.saved === true, `an earlier Accountant pass unlocks it on load (${JSON.stringify(r)})`);

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  await browser.close();
})();
