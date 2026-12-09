// v54: planes flying over cars don't touch them (one level with a car still blocks it); a car on a roof sits level;
// a plane that crashes in the air falls, folds up where it hit and again where it lands, and is then cleared away;
// god mode can keep nitro and air topped up; hand-to-hand fighting: combos, grabbing, throwing, choking, stomping.
const { chromium } = require('playwright');
const SP = process.argv[2], DIR = process.argv[3] || 'test', TAG = process.argv[4] || 'run141';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function open(browser, set) {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.route('**/three.min.js', r => r.fulfill({ path: SP + '/vendor/package/build/three.min.js', contentType: 'application/javascript' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('**/fonts.gstatic.com/**', r => r.abort());
  await page.goto(`file://${SP}/${DIR}/index.html`); await sleep(1200);
  await page.evaluate(s => { const H = window.__havoc; Object.assign(H.settings, s); H.saveSettings(); }, set);
  await page.reload(); await sleep(1500);
  await page.click('#playBtn');
  const t0 = Date.now(); while (Date.now() - t0 < 150000) { if (await page.evaluate(() => !!(window.__havoc.G && window.__havoc.G.player))) break; await sleep(300); }
  return { page, errs };
}
const ONLY = (process.env.ONLY || 'plane,roof,wreck,god,melee').split(',');
(async () => {
  const browser = await launch();
  const { page, errs } = await open(browser, { map: 'neon', quality: 'low', trafficDensity: 0, pedDensity: 30, police: 'off', people: 'real', time: 'day', weather: 'clear', mode: 'normal' });
  await sleep(3000);
  // an open patch of ground near the start: nothing built within r metres
  await page.evaluate(() => {
    const H = window.__havoc, F = H.PF(), out = [];
    window.__open = r => {
      for (let k = 0; k < 400; k++) {
        const a = k * 2.4, d = 30 + k * 4, x = F.x + Math.cos(a) * d, z = F.z + Math.sin(a) * d; out.length = 0;
        H.getW().boxGrid.query(x - r, z - r, x + r, z + r, out);
        if (!out.some(b => !b.gone && b.h > 0.3) && !(H.getW().waters && H.waterAt && H.waterAt(x, z))) return { x, z, g: H.heightAt(x, z) };
      }
      return null;
    };
  });
  // ---------- planes and cars ----------
  if (ONLY.includes('plane')) {
    await page.evaluate(() => window.__havoc.togglePause(true));
    const R = await page.evaluate(() => {
      const H = window.__havoc, Y = 400, F = H.PF(), out = {};
      const car = new H.Vehicle(Object.assign(H.randomTrafficCfg(), { body: 'm_sedan' }), 'parked'); car.place(F.x, F.z, 0, 0); car.y = Y; H.VEH.list.push(car);
      const pl = new H.Plane({ type: 'bizjet', x: F.x, z: F.z, yaw: 0, col: '#f2f2f2', trim: '#c8352b' }); H.PLANES.list.push(pl);
      pl.V.set(0, 0, 40); pl.ground = false;
      const at = (dy, hp0) => { car.x = F.x + 0.3; car.z = F.z + 0.2; car.vx = car.vz = 0; car.hp = 1000; pl.hp = hp0 || 400; pl.x = F.x; pl.z = F.z; pl.y = Y + dy; H.planeObstacles(pl); return { moved: +Math.hypot(car.x - F.x - 0.3, car.z - F.z - 0.2).toFixed(2), carHp: car.hp, plHp: pl.hp }; };
      out.over6 = at(6); out.over3 = at(3); out.level = at(0); out.under = at(-6);
      pl.remove(); const i = H.VEH.list.indexOf(car); if (i >= 0) H.VEH.list.splice(i, 1); car.obj.parent && car.obj.parent.remove(car.obj);
      return out;
    });
    console.log('  plane/car', JSON.stringify(R));
    ok(R.over6.moved === 0 && R.over6.carHp === 1000 && R.over6.plHp === 400 && R.over3.moved === 0 && R.over3.plHp === 400, 'a plane flying 3 m or 6 m over a car does not touch it (car not pushed or damaged, plane not damaged)');
    ok(R.level.moved > 0.5, `a plane level with a car still pushes it away (${R.level.moved} m)`);
    ok(R.under.moved === 0, 'a plane 6 m under a car (car on a bridge or a roof) does not touch it');
    await page.evaluate(() => window.__havoc.togglePause(false));
  }
  // ---------- a car on a roof sits level ----------
  if (ONLY.includes('roof')) {
    const R = await page.evaluate(async () => {
      const H = window.__havoc, F = H.PF(), list = [], out = {};
      H.getW().boxGrid.query(F.x - 400, F.z - 400, F.x + 400, F.z + 400, list);
      const b = list.filter(b => !b.gone && b.h > 5 && b.h < 40 && b.x1 - b.x0 > 14 && b.z1 - b.z0 > 14 && (b.kind === 'b' || !b.kind)).sort((a, c) => Math.hypot((a.x0 + a.x1) / 2 - F.x, (a.z0 + a.z1) / 2 - F.z) - Math.hypot((c.x0 + c.x1) / 2 - F.x, (c.z0 + c.z1) / 2 - F.z))[0];
      if (!b) return { none: true };
      const v = H.G.player; out.roof = +b.h.toFixed(2); out.ground = +H.heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).toFixed(2);
      v.x = (b.x0 + b.x1) / 2; v.z = (b.z0 + b.z1) / 2; v.y = b.h + 1.2; v.vx = v.vz = 0; v.vy = -2; v.vf = 0; v.pitch = -0.5; v.h = 0.3;
      const t0 = performance.now(); while (performance.now() - t0 < 3000) await new Promise(r => setTimeout(r, 100));
      out.y = +v.y.toFixed(2); out.pitch = +v.pitch.toFixed(3); out.bank = +(v.bank || 0).toFixed(3); out.onGround = v.onGround;
      out.objPitch = +v.obj.rotation.x.toFixed(3);
      out.surf = +H.surfAt(v.x, v.z, v.y).toFixed(2);
      return out;
    });
    console.log('  roof', JSON.stringify(R));
    if (R.none) ok(false, 'no flat roof found near the start');
    else {
      ok(Math.abs(R.y - R.roof) < 0.4, `a car dropped on a roof (${R.roof} m up) lands on it (at ${R.y} m)`);
      ok(Math.abs(R.pitch) < 0.03 && Math.abs(R.bank) < 0.03, `and sits level on it, not nose-down (pitch ${R.pitch}, side tilt ${R.bank})`);
    }
  }
  // ---------- a plane that comes apart in the air ----------
  if (ONLY.includes('wreck')) {
    await page.evaluate(() => window.__havoc.togglePause(true));
    const R = await page.evaluate(() => {
      const H = window.__havoc, o = window.__open(45), out = {};
      if (!o) return { none: true };
      const pl = new H.Plane({ type: 'bizjet', x: o.x, z: o.z, yaw: 0.4, col: '#f2f2f2', trim: '#c8352b' }); H.PLANES.list.push(pl);
      pl.y = o.g + 45; pl.ground = false; pl.V.set(Math.sin(0.4) * 60, -3, Math.cos(0.4) * 60); pl.sync(); pl.m.root.updateMatrixWorld(true);
      const snap = () => { const a = []; pl.m.root.traverse(m => { if (m.isMesh && m.geometry && m.geometry.attributes.position) a.push(m.geometry.attributes.position.array.slice()); }); return a; };
      const moved = (A, B) => { let n = 0, mx = 0; for (let i = 0; i < A.length; i++) for (let j = 0; j < A[i].length; j++) { const d = Math.abs(A[i][j] - B[i][j]); if (d > 0.01) n++; if (d > mx) mx = d; } return { n, mx: +mx.toFixed(2) }; };
      const s0 = snap();
      H.crashPlane(pl, null, false);
      const s1 = snap(); out.dentAir = moved(s0, s1); out.own = 0; pl.m.root.traverse(m => { if (m.userData.ownGeo) out.own++; }); out.nMesh = s0.length + '/' + s1.length;
      out.fall = !!pl.fall; out.y0 = +(pl.y - o.g).toFixed(1); out.vh = +Math.hypot(pl.V.x, pl.V.z).toFixed(1);
      const xs = pl.x, zs = pl.z; let t = 0, minY = 1e9;
      for (; t < 8 && pl.fall; t += 1 / 60) { H.updatePlanes(1 / 60); minY = Math.min(minY, pl.y); }
      out.tFall = +t.toFixed(2); out.landed = !pl.fall; out.yLand = +(pl.y - H.heightAt(pl.x, pl.z)).toFixed(2); out.drift = +Math.hypot(pl.x - xs, pl.z - zs).toFixed(1);
      out.roll = +pl.roll.toFixed(2); out.pitch = +pl.pitch.toFixed(2);
      const s2 = snap(); out.dentLand = moved(s1, s2);
      // a bullet still hits what's left of it
      const B = H.planeHitParts(pl); out.parts = B.length;
      // cleared away: stays while on screen for the first 25 s, goes at once when not seen after that, and after a minute anyway
      const GT = H.gt();
      pl.wreckT = GT - 10; H.updatePlanes(1 / 60); out.at10 = H.PLANES.list.includes(pl);
      out.seen = H.planeSeen(pl);
      pl.wreckT = GT - 61; let k = 0; for (; k < 400 && H.PLANES.list.includes(pl); k++) H.updatePlanes(1 / 60);
      out.goneAfter = +(k / 60).toFixed(2); out.gone = !H.PLANES.list.includes(pl);
      // and one behind the camera goes as soon as it's 25 s old
      const C = H.camera, back = new THREE.Vector3(); C.getWorldDirection(back);
      const p2 = new H.Plane({ type: 'sparrow', x: C.position.x - back.x * 120, z: C.position.z - back.z * 120, yaw: 0, col: '#f2f2f2', trim: '#c8352b' }); H.PLANES.list.push(p2);
      p2.y = H.heightAt(p2.x, p2.z); p2.V.set(0, -20, 0); H.crashPlane(p2, null, false); out.p2fall = !!p2.fall; out.p2seen = H.planeSeen(p2);
      p2.wreckT = H.gt() - 26; H.updatePlanes(1 / 60); out.p2gone = !H.PLANES.list.includes(p2);
      return out;
    });
    console.log('  wreck', JSON.stringify(R));
    if (R.none) ok(false, 'no open ground found for the wreck test');
    else {
      ok(R.dentAir.n > 30 && R.dentAir.mx > 0.3, `a plane coming apart at 60 m/s folds up where it hit (${R.dentAir.n} points moved, up to ${R.dentAir.mx} m)`);
      ok(R.fall && R.landed && R.tFall > 1 && R.tFall < 6 && Math.abs(R.yLand) < 0.3, `it falls ${R.y0} m instead of hanging in the air, landing after ${R.tFall} s (${R.yLand} m off the ground, ${R.drift} m on)`);
      ok(R.dentLand.n > 30, `and folds again where it lands (${R.dentLand.n} points moved, up to ${R.dentLand.mx} m), ending up on its belly (roll ${R.roll}, pitch ${R.pitch})`);
      ok(R.at10, 'the wreck stays while it burns (10 s)');
      ok(R.gone && R.goneAfter < 4, `after a minute it is cleared away (${R.seen ? 'on screen: sinks out of sight in ' + R.goneAfter + ' s' : 'off screen: at once'})`);
      ok(!R.p2fall && !R.p2seen && R.p2gone, 'a wreck behind the camera is cleared as soon as it is 25 s old');
    }
    await page.evaluate(() => window.__havoc.togglePause(false));
  }
  // ---------- god mode: bottomless nitro and thruster air ----------
  if (ONLY.includes('god')) {
    const R = await page.evaluate(async () => {
      const H = window.__havoc, v = H.G.player, out = {}, wait = ms => new Promise(r => { const t0 = performance.now(); const f = () => performance.now() - t0 > ms ? r() : setTimeout(f, 50); f(); });
      const boost = async (on) => { H.KEYS.ShiftLeft = on; H.KEYS.Shift = on; H.KEYS.shift = on; };
      // normal mode: holding nitro drains it
      v.nitro = 1; H.KEYS.KeyW = true; H.KEYS.w = true; await boost(true); await wait(1500); out.normal = +v.nitro.toFixed(2); await boost(false);
      // god mode, switch on
      H.settings.mode = 'god'; H.settings.godNitro = 'on'; H.settings.godAir = 'on'; out.godOn = H.godOn();
      v.nitro = 0.2; await boost(true); await wait(1500); out.god = +v.nitro.toFixed(2); out.boosting = !!v.boosting; await boost(false);
      // switch off: drains again
      H.settings.godNitro = 'off'; v.nitro = 1; await boost(true); await wait(1500); out.godOff = +v.nitro.toFixed(2); await boost(false);
      H.KEYS.KeyW = false; H.KEYS.w = false;
      // thruster air: the player's car flies as a Roadster for this
      H.settings.godNitro = 'on'; const body = v.cfg.body; v.cfg.body = 'roadster';
      H.settings.mode = 'normal'; v.air = 1; H.KEYS.KeyJ = true; await wait(1500); out.airNormal = +v.air.toFixed(2); out.jetOn = !!v.jetOn; H.KEYS.KeyJ = false; await wait(400);
      H.settings.mode = 'god'; v.air = 0.3; H.KEYS.KeyJ = true; await wait(1500); out.airGod = +v.air.toFixed(2); out.jetOnGod = !!v.jetOn; H.KEYS.KeyJ = false; await wait(400);
      H.settings.godAir = 'off'; v.air = 1; H.KEYS.KeyJ = true; await wait(1500); out.airOff = +v.air.toFixed(2); H.KEYS.KeyJ = false; H.settings.godAir = 'on';
      v.cfg.body = body; await wait(1500);
      out.switches = [...document.querySelectorAll('#godToggles .godSw')].map(b => b.dataset.k);
      H.openGod && H.openGod(); await wait(300); out.switches = [...document.querySelectorAll('#godToggles .godSw')].map(b => b.querySelector('b').textContent + ':' + b.querySelector('i').textContent); H.godClose && H.godClose();
      H.settings.mode = 'normal';
      return out;
    });
    console.log('  god', JSON.stringify(R));
    ok(R.normal < 0.85, `out of god mode, nitro drains as you use it (1 → ${R.normal} in 1.5 s)`);
    ok(R.godOn && R.boosting && R.god === 1, `god mode with "Infinite nitro" on: it stays full while you boost (${R.god})`);
    ok(R.godOff < 0.85, `switched off, it drains again (${R.godOff})`);
    ok(R.jetOn && R.airNormal < 0.95 && R.airOff < 0.95, `thruster air drains while flying out of god mode (${R.airNormal}) and with "Infinite air" off (${R.airOff})`);
    ok(R.jetOnGod && R.airGod === 1, `god mode with "Infinite air" on: the thrusters never run dry (${R.airGod})`);
    ok(R.switches.includes('Infinite nitro:ON') && R.switches.includes('Infinite air:ON'), 'the god menu has the two switches, on by default: ' + R.switches.join(', '));
  }
  await page.screenshot({ path: `${SP}/shots/${TAG}_end.png` });
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await browser.close();
})();
