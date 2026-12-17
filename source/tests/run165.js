// #165 Perth Metro (Beta), the map a player made: its data is a file of its own (perth-metro.js) that the game fetches
// only when the map is chosen, from beside the page or else from the website. Checks the map card, the download, the
// world, its spawn spots, its freeway decks and tunnel, the shop signs as the map's maker made them, the edge of the map,
// switching to another map and back, and what happens when the file can't be had.
// node run165.js SCRATCH DIR   (screenshots go to SCRATCH/shots)
const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2], DIR = process.argv[3] || 'test', OUT = SP + '/shots/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const WEB = 'https://gooberguy811-del.github.io/havoc-city/perth-metro.js';
fs.mkdirSync(OUT, { recursive: true });
async function open(browser, dir, web) {
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  const errs = [], asked = [];
  page.on('pageerror', e => errs.push('PAGE ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.route(WEB, r => { asked.push(r.request().url()); return web ? r.fulfill({ path: `${SP}/${DIR}/perth-metro.js`, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.abort(); });
  await page.goto(`file://${dir}/index.html`); await sleep(1200);
  return { page, errs, asked };
}
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // ---- 1) the page on its own (the downloaded single file): nothing beside it, and no connection ----
  const lone = SP + '/run165-lone'; fs.mkdirSync(lone, { recursive: true });
  fs.copyFileSync(`${SP}/${DIR}/index.html`, lone + '/index.html');
  {
    const { page, errs, asked } = await open(browser, lone, false);
    // someone who last played the 1:1 Perth map (gone now) comes back to Perth Metro
    await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, { map: 'perth', quality: 'low', police: 'off', time: 'day', weather: 'clear' });
    await page.reload(); await sleep(1500);
    const menu = await page.evaluate(() => ({ map: window.__havoc.settings.map, cards: [...document.querySelectorAll('.mapcard')].map(c => c.dataset.map), on: document.querySelector('.mapcard[aria-checked="true"]')?.dataset.map }));
    ok(menu.map === 'metro' && menu.on === 'metro' && !menu.cards.includes('perth') && menu.cards.includes('perthlegacy'), 'the 1:1 Perth map is off the menu, and a saved Perth game comes back as Perth Metro ' + JSON.stringify(menu));
    const card = await page.evaluate(() => { const c = document.querySelector('.mapcard[data-map="metro"]'); if (!c) return null; const cv = c.querySelector('canvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return { title: c.querySelector('b').textContent, painted: n / (d.length / 4) }; });
    ok(card && card.title === 'Perth Metro (Beta)' && card.painted > 0.95, 'the menu has a Perth Metro (Beta) card with its picture ' + JSON.stringify(card));
    await page.click('#playBtn');
    let said = '', t = Date.now(); while (Date.now() - t < 20000) { said = await page.evaluate(() => document.querySelector('#loading').textContent).catch(() => ''); if (/Couldn/.test(said)) break; await sleep(200); }
    ok(/Couldn’t download Perth Metro/.test(said), `with no copy beside it and no connection it says so ("${said}")`);
    ok(asked.length === 1, `it tried the website once (${asked.length})`);
    await sleep(4200);
    const back = await page.evaluate(() => ({ load: document.querySelector('#loading').hidden, menu: !document.querySelector('#menu').hidden, map: window.__havoc.settings.map, mode: window.__havoc.APP ? window.__havoc.APP.mode : '' }));
    ok(back.load && back.menu && back.map === 'neon', 'then it goes back to the menu with the first map picked ' + JSON.stringify(back));
    ok(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 3)));
    await page.close();
  }
  // ---- 2) the page on its own, online: the data comes from the website, read as data ----
  {
    const { page, errs, asked } = await open(browser, lone, true);
    const r = await page.evaluate(async () => { const H = window.__havoc, said = []; const ok = await H.metroLoad(p => said.push(p)); const d = H.metroData(); return { ok, said: said.slice(-1)[0], shops: d && d.shops.length, bin: d && d.osm.bin.length }; });
    ok(r.ok && r.shops > 5000 && r.bin > 1e7 && asked.length === 1, 'on its own but online, it fetches the map from the website ' + JSON.stringify(r));
    ok(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 3)));
    await page.close();
  }
  // ---- 3) the website / a folder: the data beside the page ----
  const { page, errs, asked } = await open(browser, `${SP}/${DIR}`, false);
  await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, { map: 'metro', quality: 'medium', trafficDensity: 30, pedDensity: 60, police: 'off', mode: 'god', time: 'day', weather: 'clear', potato: 'off' });
  await page.reload(); await sleep(1500);
  // every message the loading screen shows (read from beside the page, the file comes in faster than a poll would see)
  await page.evaluate(() => { const l = document.querySelector('#loading'); window.__said = []; new MutationObserver(() => { if (!l.hidden && window.__said[window.__said.length - 1] !== l.textContent) window.__said.push(l.textContent); }).observe(l, { childList: true, characterData: true, subtree: true, attributes: true }); });
  const t0 = Date.now(); await page.click('#playBtn');
  for (let i = 0; i < 1200; i++) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player) && document.querySelector('#loading').hidden)) break; await sleep(250); }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const said = await page.evaluate(() => window.__said);
  ok([...said].some(s => /Downloading Perth Metro/.test(s)), 'Drive on Perth Metro shows it downloading ' + JSON.stringify([...said]));
  ok(asked.length === 0, 'the data came from beside the page, not the website');
  await page.addStyleTag({ content: '#help{display:none!important}' });
  const gt = () => page.evaluate(() => window.__havoc.gt());
  const gwait = async s => { const t1 = await gt(); for (let i = 0; i < 4000; i++) { if ((await gt()) - t1 >= s) return; await sleep(50); } };
  await page.evaluate(() => { const g = document.querySelector('#spawn:not([hidden]) #spGo'); if (g) g.click(); });
  const w = await page.evaluate(() => { const H = window.__havoc, W = H.getW(); return { id: W.id, name: W.name, edges: W.edges.length, metro: !!W.metro, label: document.querySelector('#mapLabel').textContent, mouths: H.TER.mouths.filter(m => m.metro).length, decks: H.TER.decks.filter(d => d.route && d.route !== 'Overpass' && d.route !== 'Freeway').map(d => d.route) }; });
  ok(w.id === 'metro' && w.metro && w.edges > 70000 && w.label === 'Perth Metro (Beta)', `the whole metro area is built in ${secs} s ` + JSON.stringify({ ...w, decks: undefined }));
  ok(w.mouths >= 2, `the Northbridge Tunnel has its own portals (${w.mouths})`);
  const routes = [...new Set(w.decks)];
  ok(['Narrows', 'Mount Henry', 'Windan', 'Causeway'].every(r => routes.includes(r)), 'the big bridges are dressed: ' + routes.join(', '));
  const spots = await page.evaluate(() => window.__havoc.spawnSpots().map(s => s.area + '/' + s.name));
  ok(['Freeway drives/Narrows southbound', 'Landmarks/Optus Stadium', 'Landmarks/Dingo Flour', 'Greater Perth/Fremantle', 'Greater Perth/Midland'].every(s => spots.includes(s)), `${spots.length} places to start, with the freeway drives, landmarks and the rest of Greater Perth`);
  // shop signs: the names they were made with, beside the shops (which keep the layout that v58 copies of the game read)
  const signs = await page.evaluate(() => { const d = window.__havoc.metroData(); return { n: d.shops.length, names: d.names.length, raw: d.shops.every(s => s.length === 7 && typeof s[0] === 'number' && d.kinds[s[0]]), named: d.names.filter(a => a[0]).length, branded: d.names.filter(a => a[1]).length, e: d.names.slice(0, 400).filter(a => a[1]).slice(0, 4).map(a => a[0]) }; });
  ok(signs.raw && signs.n === 5583 && signs.names === signs.n && signs.named === signs.n && signs.branded > 1000, `the ${signs.n} shopfronts keep their own names, ${signs.branded} in their brand's colours ` + JSON.stringify(signs.e))
  // the freeway: on the Narrows deck
  const spot = async n => { await page.evaluate(n => { const H = window.__havoc, s = H.spawnSpots().find(q => q.name === n); H.spawnGo(s); }, n); await gwait(3); };
  await spot('Narrows southbound');
  // the spot is where the deck leaves the north shore; the river is under it a little way on
  const nar = await page.evaluate(() => {
    const H = window.__havoc, P = H.G.player, y = H.heightAt(P.x, P.z, P.y), hit = H.TER.hit; let over = 0, gap = 0;
    for (let r = 40; r <= 240; r += 40) for (let k = 0; k < 48; k++) { const x = P.x + Math.sin(k * Math.PI / 24) * r, z = P.z + Math.cos(k * Math.PI / 24) * r, d = H.heightAt(x, z, P.y + 3); if (H.TER.hit === 1 && H.waterAt(x, z, 0) && d - H.terH(x, z) > 6) { over++; gap = Math.max(gap, d - H.terH(x, z)); } }
    return { y: +P.y.toFixed(2), deck: +y.toFixed(2), hit, over, gap: +gap.toFixed(1) };
  });
  ok(nar.hit === 1 && Math.abs(nar.y - nar.deck) < 0.3 && nar.over > 3, 'at the Narrows you start on the bridge deck, and it carries on over the river ' + JSON.stringify(nar));
  await page.screenshot({ path: OUT + 'r165-narrows.jpg', quality: 80 });
  // the shopfronts stream in around you in the city
  await spot('Forrest Place');
  await gwait(4);
  const shops = await page.evaluate(() => window.__havoc.getW().metro.active.size);
  ok(shops > 5, `shopfronts are built around you in the city (${shops})`);
  await page.screenshot({ path: OUT + 'r165-city.jpg', quality: 80 });
  // the edge of the map: driving out stops at it
  const edge = await page.evaluate(() => {
    const H = window.__havoc, W = H.getW(), M = W.metro, d = H.metroData(), B = d.boundary;
    let best = null; for (let i = 0; i < B.length; i++) { const [x, z] = B[i], pt = H.spawnSnap(x, z); if (!pt) continue; const dd = Math.hypot(pt.x - x, pt.z - z); if (dd < 60 && M.closed(pt.x, pt.z) === false && (!best || dd < best.dd)) best = { pt, dd, x, z }; }
    if (!best) return null;
    H.spawnGo({ name: 'edge', pt: best.pt, x: best.pt.x, z: best.pt.z }); return { x: best.x, z: best.z, from: [best.pt.x, best.pt.z] };
  });
  if (edge) {
    await gwait(1);
    await page.evaluate(e => { const P = window.__havoc.G.player, dx = e.x - P.x, dz = e.z - P.z, L = Math.hypot(dx, dz) || 1; P.h = Math.atan2(dx, dz); P.vx = dx / L * 25; P.vz = dz / L * 25; }, edge);
    await page.keyboard.down('KeyW'); await gwait(5); await page.keyboard.up('KeyW');
    const out = await page.evaluate(() => { const H = window.__havoc, P = H.G.player, M = H.getW().metro, d = H.metroData(); let inside = false; const B = d.boundary; for (let i = 0, j = B.length - 1; i < B.length; j = i++) { const [a, b] = B[i], [u, v] = B[j]; if ((b > P.z) !== (v > P.z) && P.x < a + (u - a) * (P.z - b) / (v - b)) inside = !inside; } return { inside, x: Math.round(P.x), z: Math.round(P.z) }; });
    ok(out.inside, 'driving at the edge of the map, the car stays on the map ' + JSON.stringify(out));
  } else ok(false, 'found a road out to the edge of the map');
  // over to Perth (Legacy) and back: it builds as it always has, and Metro comes back without downloading again
  await page.evaluate(() => { const H = window.__havoc; H.settings.map = 'perthlegacy'; H.startGame(); });
  for (let i = 0; i < 600; i++) { if (await page.evaluate(() => window.__havoc.getW().id === 'perthlegacy' && document.querySelector('#loading').hidden)) break; await sleep(250); }
  const pw = await page.evaluate(() => { const H = window.__havoc, W = H.getW(); return { id: W.id, name: W.name, metro: !!W.metro, osm: !!W.osm, edges: W.edges.length, label: document.querySelector('#mapLabel').textContent }; });
  ok(pw.id === 'perthlegacy' && pw.name === 'Perth (Legacy)' && !pw.metro && !pw.osm && pw.edges > 100 && pw.label === 'Perth (Legacy)', 'then Perth (Legacy) builds just as before ' + JSON.stringify(pw));
  const scripts0 = await page.evaluate(() => performance.getEntriesByType('resource').filter(e => /perth-metro\.js/.test(e.name)).length);
  await page.evaluate(() => { const H = window.__havoc; H.settings.map = 'metro'; H.startGame(); });
  for (let i = 0; i < 1200; i++) { if (await page.evaluate(() => window.__havoc.getW().id === 'metro' && document.querySelector('#loading').hidden)) break; await sleep(250); }
  const scripts1 = await page.evaluate(() => performance.getEntriesByType('resource').filter(e => /perth-metro\.js/.test(e.name)).length);
  const mw = await page.evaluate(() => { const H = window.__havoc, W = H.getW(); return { id: W.id, metro: !!W.metro, edges: W.edges.length }; });
  ok(mw.id === 'metro' && mw.metro && mw.edges === w.edges && scripts1 === scripts0, 'and back to Perth Metro, without downloading it again ' + JSON.stringify({ ...mw, loads: scripts1 }));
  await page.evaluate(() => { const g = document.querySelector('#spawn:not([hidden]) #spGo'); if (g) g.click(); });
  await gwait(2);
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs.slice(0, 4)));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})().catch(e => { console.log('FAIL crashed: ' + e.message.slice(0, 400)); process.exit(1); });
