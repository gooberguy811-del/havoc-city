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
      const v = H.G.player, home = { x: v.x, y: v.y, z: v.z, h: v.h }; out.roof = +b.h.toFixed(2); out.ground = +H.heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).toFixed(2);
      v.x = (b.x0 + b.x1) / 2; v.z = (b.z0 + b.z1) / 2; v.y = b.h + 1.2; v.vx = v.vz = 0; v.vy = -2; v.vf = 0; v.pitch = -0.5; v.h = 0.3;
      const t0 = performance.now(); while (performance.now() - t0 < 3000) await new Promise(r => setTimeout(r, 100));
      out.y = +v.y.toFixed(2); out.pitch = +v.pitch.toFixed(3); out.bank = +(v.bank || 0).toFixed(3); out.onGround = v.onGround;
      out.objPitch = +v.obj.rotation.x.toFixed(3);
      out.surf = +H.surfAt(v.x, v.z, v.y).toFixed(2);
      Object.assign(v, home); v.vx = v.vz = v.vy = 0; v.pitch = 0;   // back down where it was, for the tests after this
      await new Promise(r => setTimeout(r, 800));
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
    // a wreck folds its gear and lies on its belly; one lying on a roof drops again when the roof goes
    {
      const RF = await page.evaluate(() => {
        const H = window.__havoc, W = H.getW(), o = window.__open(16); if (!o) return { none: true };
        const b = { x0: o.x - 12, z0: o.z - 12, x1: o.x + 12, z1: o.z + 12, h: o.g + 14, kind: 'b' }; W.boxes.push(b); W.boxGrid.insert(b, b.x0, b.z0, b.x1, b.z1);   // a plain block (a voxel one would be blown apart by the crash)
        const L = [b], x = o.x, z = o.z, pl = new H.Plane({ type: 'bizjet', x, z, yaw: 0.3, col: '#f2f2f2', trim: '#c8352b' }); H.PLANES.list.push(pl);
        pl.y = b.h; pl.ground = true; pl.sync(); H.crashPlane(pl, null, false); pl.sync();
        window.__rp = pl; window.__rb = L;
        return { roof: +b.h.toFixed(1), g: +H.heightAt(x, z).toFixed(1), y: +pl.y.toFixed(1), fall: !!pl.fall, belly: +(pl.belly || 0).toFixed(2), drop: +(pl.y - pl.m.root.position.y).toFixed(2), gear: pl.m.gear ? pl.m.gear.visible : null };
      });
      console.log('  roof wreck', JSON.stringify(RF));
      if (RF.none) ok(false, 'no roof found for the roof-wreck test');
      else {
        ok(!RF.fall && Math.abs(RF.y - RF.roof) < 0.2 && RF.gear === false && RF.belly > 0.2 && Math.abs(RF.drop - RF.belly) < 0.01, `a wreck on a roof stays on it, gear folded, lying on its belly (${RF.belly} m lower)`);
        await page.evaluate(() => { for (const q of window.__rb) q.gone = true; });
        { const g0 = await page.evaluate(() => window.__havoc.gt()), t = Date.now(); while (Date.now() - t < 30000 && await page.evaluate(() => window.__havoc.gt()) - g0 < 4) await sleep(60); }
        const RF2 = await page.evaluate(() => { const H = window.__havoc, pl = window.__rp; return { y: +pl.y.toFixed(1), g: +H.heightAt(pl.x, pl.z).toFixed(1), fall: !!pl.fall }; });
        await page.evaluate(() => { for (const q of window.__rb) q.gone = false; window.__rp.remove(); });
        ok(!RF2.fall && Math.abs(RF2.y - RF2.g) < 0.3, `when the roof under it goes, it falls to the ground (${RF.roof} m → ${RF2.y} m)`);
      }
    }
  }
  // ---------- god mode: bottomless nitro and thruster air ----------
  if (ONLY.includes('god')) {
    const R = await page.evaluate(async () => {
      const H = window.__havoc, v = H.G.player, out = {}, wait = ms => new Promise(r => { const g0 = H.gt(), t0 = performance.now(); const f = () => (H.gt() - g0) * 1000 > ms || performance.now() - t0 > ms * 20 ? r() : setTimeout(f, 30); f(); });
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
    ok(R.normal < 0.9, `out of god mode, nitro drains as you use it (1 → ${R.normal} in 1.5 s)`);
    ok(R.godOn && R.boosting && R.god === 1, `god mode with "Infinite nitro" on: it stays full while you boost (${R.god})`);
    ok(R.godOff < 0.9, `switched off, it drains again (${R.godOff})`);
    ok(R.jetOn && R.airNormal < 0.95 && R.airOff < 0.95, `thruster air drains while flying out of god mode (${R.airNormal}) and with "Infinite air" off (${R.airOff})`);
    ok(R.jetOnGod && R.airGod === 1, `god mode with "Infinite air" on: the thrusters never run dry (${R.airGod})`);
    ok(R.switches.includes('Infinite nitro:ON') && R.switches.includes('Infinite air:ON'), 'the god menu has the two switches, on by default: ' + R.switches.join(', '));
  }
  // ---------- hand to hand ----------
  if (ONLY.includes('melee')) {
    const key = async (k, ms) => { await page.keyboard.down(k); await sleep(ms || 120); await page.keyboard.up(k); await sleep(60); };
    const ready = await page.evaluate(() => { const H = window.__havoc, v = H.G.player; H.settings.mode = 'normal'; H.settings.pedDensity = 0; for (const k in H.KEYS) H.KEYS[k] = false; if (v) { v.vx = v.vz = v.vy = 0; v.vf = 0; v.y = H.heightAt(v.x, v.z); v.pitch = 0; } return !!v; });   // (the thruster test left it up in the air)
    await sleep(500);
    if (ready) await key('KeyF', 150);
    { const t = Date.now(); while (Date.now() - t < 20000 && !(await page.evaluate(() => { const H = window.__havoc; return H.G.onFoot && H.HERO.p && !H.HERO.p.rag; }))) await sleep(200); }
    await sleep(500);
    const setup = () => page.evaluate(() => {
      const H = window.__havoc, p = H.HERO.p;
      for (const q of H.PED.list) if (q.active && !q.isHero) { q.active = false; q.held = false; q.fight = null; }
      H.MELEE.held = null; H.MELEE.act = null; H.MELEE.thrown.length = 0; H.HERO.hp = H.HERO.maxHp; p.sp = 0; H.selectWeapon(0);   // fists
      return { onFoot: H.G.onFoot, x: p.x, z: p.z, h: p.h };
    });
    // someone standing d metres in front of you, facing you (or facing away)
    const put = (d, away, extra) => page.evaluate(([d, away, extra]) => {
      const H = window.__havoc, p = H.HERO.p, fx = Math.sin(p.h), fz = Math.cos(p.h);
      const q = H.spawnPedAt(p.x + fx * d, p.z + fz * d, 'civ'); if (!q) return null;
      q.y = p.y; q.state = 'idle'; q.sp = 0; q.h = away ? p.h : p.h + Math.PI; q.hp = null; q.tough = !!(extra && extra.tough); q.fight = null; q.koT = 0;
      window.__q = window.__q || []; window.__q.push(q); return window.__q.length - 1;
    }, [d, away, extra || null]);
    const Q = (i, f) => page.evaluate(([i, f]) => { const q = window.__q[i], H = window.__havoc, p = H.HERO.p; return eval(f); }, [i, f]);
    const S = await setup(); console.log('  melee setup', JSON.stringify(S));
    ok(S.onFoot, 'on foot for the fist fights');
    // a combo: jab, cross, uppercut that floors them (not dead)
    // (headless, the game can run slower than the clock: wait on the game, not on the clock)
    const idle = async () => { const t = Date.now(); while (Date.now() - t < 5000 && await page.evaluate(() => !!window.__havoc.MELEE.act)) await sleep(40); };
    const gwait = async s => { const g0 = await page.evaluate(() => window.__havoc.gt()); const t = Date.now(); while (Date.now() - t < 15000 && await page.evaluate(() => window.__havoc.gt()) - g0 < s) await sleep(50); };
    let a = await put(1.1, false);
    await key('KeyQ', 60); await idle();
    const j1 = await Q(a, '({ hp: q.hp, stag: q.stagT > H.gt() - 0.5, rag: !!q.rag, act: H.MELEE.combo })');
    await key('KeyQ', 60); await idle();
    const j2 = await Q(a, '({ hp: q.hp, rag: !!q.rag, act: H.MELEE.combo })');
    await key('KeyQ', 60); await idle();
    const j3 = await Q(a, '({ hp: q.hp, rag: !!q.rag, dead: q.dead, act: H.MELEE.combo, down: q.koT > H.gt() - 3 })');
    console.log('  combo', JSON.stringify([j1, j2, j3]));
    ok(j1.hp === 32 && j1.stag && !j1.rag, `a jab hurts (40 → ${j1.hp}) and they reel back, still standing`);
    ok(j2.hp === 22 && !j2.rag && j2.act === 1, `the cross follows it (→ ${j2.hp})`);
    ok(j3.rag && !j3.dead && j3.act === 2, `the uppercut puts them on the floor, hurt but alive (→ ${j3.hp})`);
    // a stomp on someone down
    await gwait(1.2);
    const lay = await Q(a, '(() => { const P = q.rag.pos, d = Math.hypot(P[24] - p.x, P[26] - p.z); p.h = Math.atan2(P[24] - p.x, P[26] - p.z); p.x = P[24] - Math.sin(p.h) * 0.9; p.z = P[26] - Math.cos(p.h) * 0.9; return +d.toFixed(2); })()');   // walk up to them
    await key('KeyQ', 60); await idle();
    const st = await Q(a, '({ hp: q.hp, dead: q.dead })');
    ok(st.dead, `a stomp on someone down (knocked ${lay} m back) finishes them (→ ${st.hp})`);
    // someone who fights back
    await setup(); const b = await put(1.1, false, { tough: true });
    await key('KeyQ'); await sleep(300);
    const fb0 = await Q(b, '({ fight: !!q.fight, hp0: H.HERO.hp })');
    let swings = 0; for (let k = 0; k < 30; k++) { await sleep(150); if (await Q(b, '!!(q.fight && q.fight.sw)')) swings++; }
    const fb1 = await Q(b, '({ fight: !!q.fight, hp: H.HERO.hp, d: Math.hypot(q.x - p.x, q.z - p.z) })');
    console.log('  fights back', JSON.stringify([fb0, swings, fb1]));
    ok(fb0.fight && swings > 0 && fb1.hp < fb0.hp0, `a tough one puts their fists up and swings back (you: ${fb0.hp0} → ${fb1.hp} hp), staying ${fb1.d.toFixed(1)} m away`);
    // grab, drag, knee
    await setup(); const c = await put(1.0, false);
    await key('KeyG', 100); await sleep(200);
    const g0 = await Q(c, '({ held: H.MELEE.held === q, rear: H.MELEE.rear, d: Math.hypot(q.x - p.x, q.z - p.z) })');
    await page.keyboard.down('KeyW'); await sleep(1200); await page.keyboard.up('KeyW'); await sleep(100);
    const g1 = await Q(c, '({ held: H.MELEE.held === q, d: Math.hypot(q.x - p.x, q.z - p.z), moved: 0 })');
    const hp0 = await Q(c, 'q.hp == null ? 40 : q.hp');
    await key('KeyQ'); await sleep(450);
    const g2 = await Q(c, '({ held: H.MELEE.held === q, hp: q.hp, kneed: H.gt() - q.kneeT < 1 })');
    console.log('  grab', JSON.stringify([g0, g1, hp0, g2]));
    ok(g0.held && !g0.rear && g0.d < 0.8, `G grabs the person in front of you, face to face (${g0.d.toFixed(2)} m)`);
    ok(g1.held && g1.d < 0.8, 'walking with them: they come with you');
    ok(g2.held && g2.kneed && g2.hp < hp0, `Q knees them while you hold them (${hp0} → ${g2.hp})`);
    // throw into someone
    const bys = await put(2.6, true);
    const t0 = await Q(c, '({ x: q.x, z: q.z })');
    await key('KeyG', 90); await gwait(1.3);
    const t1 = await Q(c, `({ rag: !!q.rag, held: H.MELEE.held === q, far: q.rag ? Math.hypot(q.rag.pos[24] - (${t0.x}), q.rag.pos[26] - (${t0.z})) : 0 })`);
    const by = await Q(bys, '({ rag: !!q.rag })');
    console.log('  throw', JSON.stringify([t1, by]));
    ok(t1.rag && !t1.held && t1.far > 2, `tap G throws them (${t1.far.toFixed(1)} m)`);
    ok(by.rag, 'and they bowl over the person they fly into');
    // a chokehold from behind, held until they're out cold
    await setup(); const e = await put(0.9, true);
    await page.keyboard.down('KeyG'); await gwait(0.5);
    const c0 = await Q(e, '({ held: H.MELEE.held === q, rear: H.MELEE.rear, choking: H.MELEE.choking })');
    await page.screenshot({ path: `${SP}/shots/${TAG}_choke.png` });
    const tc = Date.now(); let out = null; while (Date.now() - tc < 12000) { out = await Q(e, '({ rag: !!q.rag, held: H.MELEE.held === q, dead: q.dead, ko: q.koT - H.gt(), k: q.chokeK })'); if (out.rag) break; await sleep(200); }
    await page.keyboard.up('KeyG');
    console.log('  choke', JSON.stringify([c0, out, ((Date.now() - tc) / 1000).toFixed(1)]));
    ok(c0.held && c0.rear && c0.choking, 'grabbing someone from behind is a chokehold; holding G chokes');
    ok(out.rag && !out.dead && out.ko > 15, `held long enough, they go limp: out cold, not dead (down for another ${Math.round(out.ko)} s)`);
    // F lets go; they run
    await setup(); const f = await put(1.0, false);
    await key('KeyG', 100); await sleep(200); const f0 = await Q(f, 'H.MELEE.held === q');
    await key('KeyF', 100); await sleep(300);
    const f1 = await Q(f, '({ held: H.MELEE.held === q, flee: q.state === "flee", onFoot: H.G.onFoot })');
    ok(f0 && !f1.held && f1.flee && f1.onFoot, 'F lets them go (rather than getting into a car), and they run for it');
    // a few steps off, G lunges in and grabs them; with nobody about, it says why nothing happened
    { await setup(); const c3 = await put(3.2, false);
      await key('KeyG', 100); await gwait(0.9);
      const l0 = await Q(c3, '({ held: H.MELEE.held === q, d: Math.hypot(q.x - p.x, q.z - p.z) })');
      await key('KeyF'); await gwait(0.3);
      await page.evaluate(() => { const H = window.__havoc, p = H.HERO.p; for (const q of H.PED.list) if (q.active && !q.isHero && Math.hypot(q.x - p.x, q.z - p.z) < 6) q.x += 30; H.MELEE.hintT = -99; });
      await key('KeyG', 100); await gwait(0.2);
      const hint = await page.evaluate(() => [...document.querySelectorAll('#feed > *')].some(e => /Nobody in reach/.test(e.textContent)));
      ok(l0.held && l0.d < 0.8 && hint, `G lunges at someone 3.2 m away and grabs them (${l0.d.toFixed(2)} m); with nobody near it says so`); }
    // poses keep their bones the right length (the real-people skeletons follow the points)
    await setup(); const g = await put(1.0, false);
    await key('KeyG', 100); await sleep(150);
    const bones = await page.evaluate(() => {
      const H = window.__havoc, out = [];
      const len = (p, a, b) => Math.hypot(p.pts[a * 3] - p.pts[b * 3], p.pts[a * 3 + 1] - p.pts[b * 3 + 1], p.pts[a * 3 + 2] - p.pts[b * 3 + 2]) / p.scale;
      const chk = (p, tag) => out.push([tag, +len(p, 2, 4).toFixed(3), +len(p, 4, 6).toFixed(3), +len(p, 3, 5).toFixed(3), +len(p, 5, 7).toFixed(3), +len(p, 10, 12).toFixed(3), +len(p, 12, 14).toFixed(3)]);
      chk(H.HERO.p, 'hero hold'); chk(H.MELEE.held, 'held');
      return out;
    });
    await page.screenshot({ path: `${SP}/shots/${TAG}_grab.png` });
    await key('KeyQ'); await sleep(150); await page.screenshot({ path: `${SP}/shots/${TAG}_knee.png` });
    console.log('  bones', JSON.stringify(bones));
    ok(bones.every(b => b.slice(1).every((v, i) => Math.abs(v - [0.29, 0.28, 0.29, 0.28, 0.42, 0.45][i]) < 0.03)), 'arms and legs keep their length in the fighting poses');
    await page.evaluate(() => { const H = window.__havoc; H.meleeRelease(true); });
    // the old ones still work: robbing a shop reads the raised fist, a punch pose for crates
    ok(await page.evaluate(() => typeof window.__havoc.HERO.punchT === 'number'), 'the punch timer the shops read is still there');
  }
  await page.screenshot({ path: `${SP}/shots/${TAG}_end.png` });
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await browser.close();
})();
