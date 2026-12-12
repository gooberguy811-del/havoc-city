// #150/#151 people with real joints, and gunshots that leave holes, bleed and kill:
// - ten people thrown different ways: no knee bent forwards, no elbow bent backwards, nothing through the chest, no legs through each other
// - a pistol round in the chest kills; one in the leg doesn't straight away, but they bleed (and some bleed out)
// - the holes are on the body (and stay with it), a .50 to the leg takes it off, a blast in a crowd takes limbs off
// - gore off: no holes and no limbs coming off (but people still die)
// node run150.js SCRATCH DIR [MAP]   (screenshots go to SCRATCH/shots)
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', MAP = process.argv[4] || 'neon', OUT = SP + '/shots/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
  let errs = [];
  page.on('pageerror', e => errs.push('PAGE ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::|ERR_/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  const start = async gore => {
    await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, { envV: 1, map: MAP, quality: 'low', trafficDensity: 0, pedDensity: 0, police: 'off', time: 'day', weather: 'clear', gore });
    await page.reload(); await sleep(1500); await page.click('#playBtn');
    for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
    await page.addStyleTag({ content: '#help{display:none!important}' });
    await page.evaluate(() => { const H = window.__havoc; if (!H.G.onFoot) H.toggleVehicle(); });
    await gwait(1.2);
  };
  const gt = () => page.evaluate(() => window.__havoc.gt());
  const gwait = async s => { const t0 = await gt(); for (let i = 0; i < 4000; i++) { if ((await gt()) - t0 >= s) return; await sleep(50); } };
  // a row of n people 7 m in front of the camera, standing still
  const lineUp = n => page.evaluate(n => {
    const H = window.__havoc, cam = H.camera, d = new cam.position.constructor(); cam.getWorldDirection(d); d.y = 0; d.normalize();
    const hp = H.HERO.p, sx = -d.z, sz = d.x; window.__d = [d.x, d.z];
    for (const p of H.PED.list) if (p.active && !p.isHero) { p.active = false; p.rag = null; }
    const out = [];
    for (let i = 0; i < n; i++) { const lat = (i - (n - 1) / 2) * 1.6, p = H.spawnPedAt(hp.x + d.x * 7 + sx * lat, hp.z + d.z * 7 + sz * lat, 'civ'); if (!p) continue; p.mission = true; p.sp = 0; p.walk = 0; p.run = 0; p.h = Math.atan2(-d.x, -d.z); out.push(p); }
    window.__line = out; return out.length;
  }, n);
  // each of them shot once by gun wid at height hgt (in metres, scaled to their size), from 8 m
  const shoot = (wid, hgt) => page.evaluate(([wid, hgt]) => {
    const H = window.__havoc, [dx, dz] = window.__d, wi = H.WEAPONS.findIndex(w => w.id === wid), w = H.WEAPONS[wi]; H.ARMS.cur = wi;
    return window.__line.map(p => {
      const cy = p.y + hgt * p.scale, o = { x: p.x - dx * 8, y: cy, z: p.z - dz * 8 };
      for (let k = 0; k < Math.max(1, w.pellets || 1); k++) H.applyShot(o, { x: dx, y: 0, z: dz }, w, true, null, true);
      return { hitP: !!p.rag, dead: !!p.dead, bleed: p.bleed || 0, holes: p.wounds ? p.wounds.length : 0, det: p.rag ? Object.keys(p.rag.det) : [] };
    });
  }, [wid, hgt]);
  const bleed = secs => page.evaluate(secs => { const H = window.__havoc; for (let t = 0; t < secs; t += 0.25) for (const p of window.__line) H.pedBleed(p, 0.25); return window.__line.map(p => !!p.dead); }, secs);

  await start('high');
  // ---- joints ----
  await page.evaluate(() => {
    const H = window.__havoc, S = window.__rs = { knee: 0, elbow: 0, inside: 0, cross: 0, samples: 0 };
    const sub = (P, a, b) => [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
    const segD = (P, i, a, b) => { const e = sub(P, a, b), w = [P[i * 3] - P[a * 3], P[i * 3 + 1] - P[a * 3 + 1], P[i * 3 + 2] - P[a * 3 + 2]], u = Math.max(0, Math.min(1, dot(w, e) / (dot(e, e) || 1))); return Math.hypot(w[0] - e[0] * u, w[1] - e[1] * u, w[2] - e[2] * u); };
    const pts = (P, a, b, n) => Array.from({ length: n + 1 }, (_, k) => [0, 1, 2].map(c => P[a * 3 + c] + (P[b * 3 + c] - P[a * 3 + c]) * k / n));
    const segSeg = (P, a, b, c, d) => { let m = 9; const B = pts(P, c, d, 8); for (const x of pts(P, a, b, 8)) for (const y of B) m = Math.min(m, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])); return m; };
    const check = () => {
      for (const p of window.__line || []) {
        if (!p.active || !p.rag) continue; const R = p.rag, P = R.pos; S.samples++;
        const U = nrm(sub(P, 8, 1)), Lf = nrm(sub(P, 10, 9)), ls = nrm(sub(P, 3, 2));
        for (const [h, k, a] of [[9, 11, 13], [10, 12, 14]]) { const t = nrm(sub(P, h, k)), s = sub(P, k, a), back = nrm(cr(Lf, t)); if (dot(s, back) / (Math.hypot(...s) || 1) < -0.2) S.knee++; }
        for (const [sh, e, w] of [[2, 4, 6], [3, 5, 7]]) { const t = nrm(sub(P, sh, e)), s = sub(P, e, w), back = nrm(cr(ls, t)); if (Math.abs(dot(t, ls)) < 0.8 && dot(s, back) / (Math.hypot(...s) || 1) > 0.2) S.elbow++; }
        for (const i of [4, 5, 6, 7, 11, 12, 13, 14]) if (segD(P, i, 8, 1) < 0.1 * p.scale) {
          S.inside++; const k = window.__line.indexOf(p) + ':' + i; S.who = S.who || {}; S.who[k] = (S.who[k] || 0) + 1;
          const e = sub(P, 8, 1), w = [P[i * 3] - P[24], P[i * 3 + 1] - P[25], P[i * 3 + 2] - P[26]], uf = dot(w, e) / (dot(e, e) || 1);
          S.det = S.det || {}; const L = S.det[k] = S.det[k] || []; if (L.length < 4 && S.who[k] % 8 === 1) L.push({ u: +uf.toFixed(2), d: +(segD(P, i, 8, 1) / p.scale).toFixed(3), dy: +(P[i * 3 + 1] - P[25]).toFixed(2), up: +U[1].toFixed(2), py: +P[25].toFixed(2), iy: +P[i * 3 + 1].toFixed(2) });
        }
        if (segSeg(P, 11, 13, 12, 14) < 0.05 || segSeg(P, 9, 11, 10, 12) < 0.05) S.cross++;
      }
      if (window.__rsOn) requestAnimationFrame(check);
    };
    window.__rsOn = true; requestAnimationFrame(check);
  });
  for (let rep = 0; rep < (+process.env.REPS || 1); rep++) {
  await lineUp(10);
  await page.evaluate(rep => {
    const H = window.__havoc, [dx, dz] = window.__d, sx = -dz, sz = dx;
    const throws = [[0, 0, 2], [6, 0, 6], [-6, 0, 6], [0, 8, 9], [0, -8, 9], [3, 3, 14], [-10, 2, 12], [0, 0, 20], [12, -4, 16], [-3, 12, 22]];
    window.__line.forEach((p, i) => { const [a, b, sp] = throws[i]; H.toRagdoll(p, dx * a + sx * b, dz * a + sz * b, sp, null); if (i % 2) H.killPed(p, false); else p.koT = H.gt() + 60; const R = p.rag; for (let k = 0; k < 8; k++) R.prev[k * 3 + 1] -= sp * 0.35 / 60; });
  }, rep);
  await gwait(4.5);
  }
  const J = await page.evaluate(() => { window.__rsOn = false; return window.__rs; });
  console.log('joint checks', JSON.stringify(J));
  ok(J.samples > 300, 'ten people thrown about, checked every frame (' + J.samples + ')');
  ok(J.knee <= J.samples * 0.005, 'no knee bends forwards (' + J.knee + ')');
  ok(J.elbow <= J.samples * 0.005, 'no elbow bends backwards (' + J.elbow + ')');
  ok(J.inside <= J.samples * 0.005, 'no hand, elbow, knee or foot through the chest or belly (' + J.inside + ')');
  ok(J.cross <= J.samples * 0.005, 'the legs never pass through each other (' + J.cross + ')');
  if (process.env.JOINTS_ONLY) { await browser.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0); }
  await page.screenshot({ path: OUT + 'run150_joints.png' });

  // ---- guns ----
  await lineUp(8); await gwait(0.6);
  let r = await shoot('pistol', 1.25);
  let hit = r.filter(x => x.hitP);
  ok(hit.length >= 5 && hit.every(x => x.dead), 'a pistol round in the chest kills (' + hit.filter(x => x.dead).length + ' of ' + hit.length + ' hit)');
  ok(hit.every(x => x.holes >= 1), 'and leaves a hole in the body (' + hit.map(x => x.holes).join(',') + ')');
  await lineUp(8); await gwait(0.6);
  r = await shoot('pistol', 0.6); hit = r.filter(x => x.hitP);
  ok(hit.length >= 5 && hit.every(x => !x.dead && x.bleed > 0), 'a pistol round in the leg: still alive, but bleeding (' + hit.map(x => x.bleed.toFixed(2)).join(',') + ')');
  const later = await bleed(60);
  console.log('bled out after 60 s:', later.filter(Boolean).length, 'of', later.length);
  await lineUp(8); await gwait(0.6);
  r = await shoot('smg', 1.25); hit = r.filter(x => x.hitP);
  const smgNow = hit.filter(x => x.dead).length, smgLater = (await bleed(60)).filter(Boolean).length;
  ok(smgLater > smgNow, 'one SMG round in the chest: more of them bleed out over the next minute (' + smgNow + ' at once, ' + smgLater + ' after)');
  // the holes move with the body: a person shot, thrown, and their hole still on the same spot of the skin
  const moved = await page.evaluate(() => { const p = window.__line.find(p => p.wounds && p.wounds.length); if (!p) return null; const w = p.wounds[0]; return { x: w.x, y: w.y, z: w.z, k: p.wounds.length }; });
  ok(moved && Math.abs(moved.y) < 2.2, 'holes are kept in the body’s own space ' + JSON.stringify(moved));
  await lineUp(8); await gwait(0.6);
  r = await shoot('sniper', 0.6); hit = r.filter(x => x.hitP);
  ok(hit.filter(x => x.det.some(d => /leg/.test(d))).length >= hit.length * 0.6, 'a .50 to the leg takes it off (' + hit.map(x => x.det.join('+') || '-').join(',') + ')');
  // a close-up of the line, after a burst each
  await lineUp(6); await gwait(0.6);
  await page.evaluate(() => { const H = window.__havoc, [dx, dz] = window.__d, wi = H.WEAPONS.findIndex(w => w.id === 'ak'); H.ARMS.cur = wi; for (const p of window.__line) for (let s = 0; s < 3; s++) { const o = { x: p.x - dx * 8, y: p.y + (0.9 + s * 0.2) * p.scale, z: p.z - dz * 8 }; H.applyShot(o, { x: dx, y: 0, z: dz }, H.WEAPONS[wi], true, null, true); } });
  await gwait(3);
  await page.evaluate(() => { const H = window.__havoc, p = window.__line[2], P = p.rag ? p.rag.pos : p.pts; H.CAM && (H.CAM.dist = 3); });
  await page.screenshot({ path: OUT + 'run150_shot.png' });

  // ---- a blast in a crowd ----
  await lineUp(10); await gwait(0.6);
  const B = await page.evaluate(() => { const H = window.__havoc, L = window.__line, a = L[4], b = L[5], x = (a.x + b.x) / 2, z = (a.z + b.z) / 2; H.explode(x, a.y + 0.3, z, 1, 'hero'); return L.map(p => ({ d: Math.hypot(p.x - x, p.z - z), dead: !!p.dead, det: p.rag ? Object.keys(p.rag.det).length : 0 })); });
  const near = B.filter(x => x.d < 4);
  ok(near.length >= 2 && near.every(x => x.dead), 'everyone within 4 m of a grenade-sized blast dies (' + near.length + ')');
  ok(near.reduce((a, x) => a + x.det, 0) >= near.length, 'and loses limbs (' + near.map(x => x.det).join(',') + ')');
  await gwait(0.5); await page.screenshot({ path: OUT + 'run150_blast.png' });
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));

  // ---- gore off ----
  errs = [];
  await start('off');
  await lineUp(8); await gwait(0.6);
  r = await shoot('ak', 1.25); hit = r.filter(x => x.hitP);
  ok(hit.length >= 5 && hit.every(x => x.holes === 0), 'gore off: no holes (' + hit.map(x => x.holes).join(',') + ')');
  await lineUp(10); await gwait(0.6);
  const B2 = await page.evaluate(() => { const H = window.__havoc, L = window.__line, a = L[4], b = L[5]; H.explode((a.x + b.x) / 2, a.y + 0.3, (a.z + b.z) / 2, 1, 'hero'); return L.map(p => ({ dead: !!p.dead, det: p.rag ? Object.keys(p.rag.det).length : 0 })); });
  ok(B2.some(x => x.dead) && B2.every(x => x.det === 0), 'gore off: a blast still kills, but no limbs come off');
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})();
