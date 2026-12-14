// Multiplayer, as a release gate: real copies of the game playing together in one browser, through both ways the
// game goes online, and against the last release.
//   peer      two copies on the website's path (PeerJS, here a stand-in server: tests/mpmock-peer.js): see each other,
//             movement, chat both ways, an explosion, switching maps, the host leaving and someone else taking over
//   room      the same on claude.ai's path (the artifact `room`, with the platform's real limits: tests/mockroom-strict.js)
//   versions  a copy stamped v(N+1) and one stamped vN: the older one is told to reload, the newer one says so
//   mixed     this build against the LAST RELEASE (index.html as committed at OLD, default HEAD): they must still
//             see, draw and chat with each other, and the new one asks the old one to reload
//   release   two copies of the release build itself (no debug hooks: only what a player sees)
// node source/tests/mp.js DIR [SHOTS]   DIR is the folder build.sh's TEST_DIR wrote (index.html = the debug build)
// env: ONLY=peer,room,...   OLD=<git ref of the last release>   VER=<number stamped as "this" version, default from version.json + 1>
// When every mode passes, it writes source/out/mp-pass.json with the hash of this build: release.py won't publish
// a build without it.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const DIR = path.resolve(process.argv[2] || '.'), SHOTS = process.argv[3] || DIR;
const SRC = path.resolve(__dirname, '..'), ROOT = path.resolve(SRC, '..'), VENDOR = ROOT + '/vendor';
const ALL = ['peer', 'room', 'versions', 'mixed', 'release'];
const ONLY = (process.env.ONLY || ALL.join(',')).split(',').filter(Boolean);
const OLD = process.env.OLD || 'HEAD';
const lastVer = (() => { try { return JSON.parse(cp.execFileSync('git', ['-C', ROOT, 'show', OLD + ':version.json'], { encoding: 'utf8' })).version; } catch (e) { return 0; } })();
const VER = +(process.env.VER || lastVer + 1);
const SET = { map: 'neon', quality: 'low', trafficDensity: 10, pedDensity: 10, police: 'off', time: 'day', weather: 'clear', bloom: 'off', battery: 'off' };
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, current = '';
const failed = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + current + ': ' + m); if (!c) { fails++; failed.push(current + ': ' + m); } return c; };
const note = m => console.log('     ' + current + ': ' + m);

// ---------- the pages under test ----------
fs.mkdirSync(SHOTS, { recursive: true });
const stamp = v => { const f = `${DIR}/mp-v${v}.html`; const s = fs.readFileSync(DIR + '/index.html', 'utf8'); if (s.split("'__HAVOC_VER__'").length !== 2) throw new Error('no version placeholder in the test build'); fs.writeFileSync(f, s.replace("'__HAVOC_VER__'", `'${v}'`)); return f; };
function oldRelease() {
  const f = DIR + '/mp-old.html';
  fs.writeFileSync(f, cp.execFileSync('git', ['-C', ROOT, 'show', OLD + ':index.html'], { encoding: 'utf8', maxBuffer: 1 << 30 }));
  if (!fs.existsSync(DIR + '/vendor')) fs.symlinkSync(VENDOR, DIR + '/vendor');   // the website copy loads its libraries from vendor/
  return f;
}
function releasePage() {
  const f = DIR + '/mp-release.html', body = fs.readFileSync(SRC + '/out/havoc-city.html', 'utf8');
  fs.writeFileSync(f, '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Havoc City</title>\n</head>\n<body>\n' + body + '\n</body>\n</html>\n');
  return f;
}

// ---------- the network: a PeerJS server, or the artifact room's relay ----------
// hands messages to a page in order, everything waiting in one go (one at a time, a busy page falls ever further behind)
function courier(fn) {
  const q = new Map();
  const flush = page => {
    const st = q.get(page); if (st.busy || !st.list.length) return;
    const list = st.list; st.list = []; st.busy = true;
    (page.isClosed() ? Promise.resolve() : page.evaluate(([fn, list]) => { for (const s of list) window[fn] && window[fn](s); }, [fn, list])).catch(() => { }).then(() => { st.busy = false; flush(page); });
  };
  return (page, s) => { let st = q.get(page); if (!st) q.set(page, st = { busy: false, list: [] }); st.list.push(s); flush(page); };
}
function peerServer() {
  const ids = new Map(), byLid = new Map(), conns = new Map(), post = courier('__peerIn');
  let seq = 0;
  const deliver = (page, m) => post(page, JSON.stringify(m));
  function handle(page, m) {
    if (m.op === 'reg') {
      const id = m.id || ('anon-' + (++seq) + '-' + Math.random().toString(36).slice(2, 7));
      if (ids.has(id)) return deliver(page, { op: 'error', lid: m.lid, type: 'unavailable-id' });
      ids.set(id, { page, lid: m.lid }); byLid.set(m.lid, id); deliver(page, { op: 'open', lid: m.lid, id });
    } else if (m.op === 'unreg') { const id = byLid.get(m.lid); byLid.delete(m.lid); if (id && ids.get(id) && ids.get(id).lid === m.lid) ids.delete(id); }
    else if (m.op === 'connect') {
      const t = ids.get(m.to); if (!t) return deliver(page, { op: 'connerr', cid: m.cid });
      conns.set(m.cid, { a: page, b: t.page }); deliver(t.page, { op: 'incoming', lid: t.lid, cid: m.cid, from: m.from }); deliver(page, { op: 'connected', cid: m.cid });
    } else if (m.op === 'send') { const c = conns.get(m.cid); if (c) deliver(c.a === page ? c.b : c.a, { op: 'data', cid: m.cid, data: m.data }); }
    else if (m.op === 'close') { const c = conns.get(m.cid); if (c) { conns.delete(m.cid); deliver(c.a === page ? c.b : c.a, { op: 'closed', cid: m.cid }); } }
  }
  // a tab that is closed (or crashes) says nothing: its connections just drop
  function gone(page) {
    for (const [id, e] of ids) if (e.page === page) { ids.delete(id); byLid.delete(e.lid); }
    for (const [cid, c] of conns) if (c.a === page || c.b === page) { conns.delete(cid); deliver(c.a === page ? c.b : c.a, { op: 'closed', cid }); }
  }
  return { handle, gone, ids };
}
function roomRelay() {
  const pages = new Set(), post = courier('__netIn');
  return { pages, out(from, msg) { for (const p of pages) if (p !== from && !p.isClosed()) post(p, msg); } };
}

// ---------- one copy of the game ----------
let browser, errs = [];
async function mkPage(nick, file, net) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await ctx.newPage(); page.nick = nick; page.ctx = ctx;
  page.on('pageerror', e => errs.push(nick + ' pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/net::|ERR_|Failed to load resource/.test(t)) errs.push(nick + ': ' + t.slice(0, 400)); });
  await page.route(/^https?:\/\//, r => {
    const u = r.request().url();
    if (/three(\.js\/r128)?\/?.*three\.min\.js$/.test(u)) return r.fulfill({ path: VENDOR + '/three.min.js', contentType: 'application/javascript' });
    const m = /\/examples\/js\/(.*)$/.exec(u); if (m) return r.fulfill({ path: VENDOR + '/js/' + m[1], contentType: 'application/javascript' });
    if (/peerjs/.test(u)) return r.fulfill({ body: '', contentType: 'application/javascript' });
    if (/fonts\.googleapis/.test(u)) return r.fulfill({ body: '', contentType: 'text/css' });
    return r.abort();
  });
  await ctx.addInitScript(({ nick, set }) => {
    try { localStorage.setItem('havoc.settings', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('havoc.settings') || '{}'), set))); localStorage.setItem('havoc.nick', JSON.stringify(nick)); } catch (e) { }
    // every line the feed ever shows (they fade after a few seconds)
    window.__feedLog = [];
    new MutationObserver(ms => { for (const m of ms) if (m.target && m.target.id === 'feed') for (const n of m.addedNodes) window.__feedLog.push(n.textContent); }).observe(document, { childList: true, subtree: true });
  }, { nick, set: SET });
  if (net.kind === 'peer') {
    await ctx.addInitScript({ path: __dirname + '/mpmock-peer.js' });
    await page.exposeFunction('__peerSrv', s => net.srv.handle(page, JSON.parse(s)));
    page.on('close', () => net.srv.gone(page));
  } else {
    await ctx.addInitScript({ path: __dirname + '/mockroom-strict.js' });
    await page.exposeFunction('__netOut', msg => net.relay.out(page, msg));
    net.relay.pages.add(page);
  }
  await page.goto('file://' + file + (net.kind === 'peer' ? '#room=' + net.code : ''), { waitUntil: 'domcontentloaded', timeout: 90000 });
  page.dbg = false;
  await page.waitForFunction(() => { const b = document.querySelector('#playBtn'); return b && b.offsetParent !== null; }, null, { timeout: 90000 });
  page.dbg = await page.evaluate(() => !!window.__havoc);
  await sleep(600);
  await page.click('#playBtn');
  await page.waitForFunction(() => { const h = document.querySelector('#hud'), l = document.querySelector('#loading'); return h && !h.hidden && l && l.hidden; }, null, { timeout: 120000 });
  await page.addStyleTag({ content: '#help{display:none!important}' });
  return page;
}
const waitFor = async (page, fn, ms, arg) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await page.evaluate(fn, arg)) return true; } catch (e) { } await sleep(250); } return false; };
const chip = p => p.evaluate(() => { const c = document.querySelector('#netchip'); return c && !c.hidden ? c.textContent : ''; });
const tagNames = p => p.evaluate(() => [...document.querySelectorAll('#tags .ntag')].map(t => t.textContent.trim()));
const sawFeed = (p, re, ms) => waitFor(p, r => window.__feedLog.some(t => new RegExp(r).test(t)), ms, re.source);

// ---------- the checks ----------
async function together(A, B, profiles = false) {
  const here = async p => waitFor(p, () => /1 here/.test((document.querySelector('#netchip') || {}).textContent || ''), 45000);
  const a = await here(A), b = await here(B);
  ok(a && b, `each sees the other on the map (chips: "${await chip(A)}" / "${await chip(B)}")`);
  // on claude.ai a player goes by their profile name (the mock room calls everyone "Friend ..."), elsewhere by the name they typed
  const named = (P, n) => waitFor(P, ([n, prof]) => [...document.querySelectorAll('#tags .ntag')].some(t => prof ? /^Friend \w+$/.test(t.textContent.trim()) : t.textContent.includes(n)), 15000, [n, profiles]);
  const ta = await named(A, B.nick), tb = await named(B, A.nick);
  ok(ta && tb, `name tags carry the ${profiles ? 'profile ' : ''}names (${JSON.stringify(await tagNames(A))} / ${JSON.stringify(await tagNames(B))})`);
  for (const [P, Q] of [[A, B], [B, A]]) {
    if (P.dbg) ok(await waitFor(P, () => [...window.__havoc.NET.players.values()].some(N => N.av), 15000), `${P.nick} draws ${Q.nick}`);
    else note(`${P.nick} (no debug hooks): name tag shown on screen: ${await waitFor(P, () => [...document.querySelectorAll('#tags .ntag')].some(t => !t.hidden), 8000)}`);
  }
}
// hold W for at least 3 s, and (where it can be measured) until the car has really gone 5 m: a slow test machine runs the game at a few frames a second
async function drive(P, gone) {
  await P.bringToFront(); await P.keyboard.down('KeyW'); const t0 = Date.now();
  while (Date.now() - t0 < 12000) { await sleep(500); const t = Date.now() - t0; if (t < 3000) continue; if (gone ? (await gone()) > 5 : t >= 6000) break; }
  await P.keyboard.up('KeyW');
}
async function movement(A, B) {
  // A drives off; B's copy of A follows it there (measured from whichever side has the debug hooks)
  const copy = () => B.evaluate(n => { const N = [...window.__havoc.NET.players.values()].find(N => N.name === n) || [...window.__havoc.NET.players.values()][0]; return N ? { x: N.x, z: N.z, av: !!N.av } : null; }, A.nick);
  const real = () => A.evaluate(() => { const s = window.__havoc.netState(); return { x: s.x, z: s.z }; });
  const before = B.dbg ? await copy() : null, r0 = A.dbg ? await real() : null;
  if (before && r0) note(`before: ${B.nick}'s copy of ${A.nick} is ${Math.hypot(before.x - r0.x, before.z - r0.z).toFixed(1)} m from the real one`);
  await drive(A, A.dbg && r0 ? async () => { const r = await real(); return Math.hypot(r.x - r0.x, r.z - r0.z); } : null);
  if (!B.dbg || !before) { await sleep(3000); return note(`${B.nick} has no debug hooks: movement not measured from its side`); }
  // the car coasts to a stop; the copy has to end up where A really is
  let now = null, off = null, t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    now = await copy(); if (A.dbg) { const r = await real(); off = Math.hypot(r.x - now.x, r.z - now.z); }
    if (now && Math.hypot(now.x - before.x, now.z - before.z) > 3 && (off == null || off < 2.5)) break;
    await sleep(400);
  }
  const moved = now ? Math.hypot(now.x - before.x, now.z - before.z) : 0, went = r0 && A.dbg ? Math.hypot((await real()).x - r0.x, (await real()).z - r0.z) : null;
  ok(moved > 3 && (off == null || off < 2.5), `${B.nick} sees ${A.nick} drive off and stop in the same place (copy moved ${moved.toFixed(1)} m${went != null ? ' of ' + went.toFixed(1) : ''}${off != null ? ', ends ' + off.toFixed(1) + ' m from the real spot' : ''})`);
}
async function chat(P, Q, text) {
  await P.bringToFront(); await P.keyboard.press('KeyT');
  const open = await waitFor(P, () => document.activeElement && document.activeElement.id === 'chatIn', 4000);
  if (open) { await P.keyboard.type(text); await P.keyboard.press('Enter'); }
  ok(open && await waitFor(Q, t => (document.querySelector('#chatLog') || {}).textContent.includes(t), 10000, text), `chat from ${P.nick} reaches ${Q.nick}: "${text}"`);
}
async function explosion(A, B) {
  if (!A.dbg || !B.dbg) return note('explosion check needs debug hooks on both sides');
  const seq0 = await B.evaluate(() => { const N = [...window.__havoc.NET.players.values()][0]; return N ? N.lastFx : -1; });
  await A.evaluate(() => { const H = window.__havoc, P = H.G.player || H.G.plane; const x = (P ? P.x : 0) + 12, z = (P ? P.z : 0) + 12; H.explode(x, 1, z, 1.2, 'hero', null, false); });
  ok(await waitFor(B, s0 => { const N = [...window.__havoc.NET.players.values()][0]; return N && N.lastFx > s0; }, 8000, seq0), `${A.nick}'s explosion reaches ${B.nick}`);
}
async function switchMap(P, Q, map, away = true) {
  await P.bringToFront(); await P.keyboard.press('Escape');
  await P.waitForSelector('#pQuit', { state: 'visible', timeout: 8000 }); await P.click('#pQuit');
  await P.waitForSelector(`.mapcard[data-map="${map}"]`, { state: 'visible', timeout: 8000 });
  const listed = await waitFor(P, n => { const c = document.querySelector('.mapcard[data-map="neon"] .mcount'); return c && !c.hidden && c.textContent.includes(n); }, 8000, Q.nick);
  if (away) ok(listed, `${P.nick}'s menu shows ${Q.nick} playing on the map they left`);
  await P.click(`.mapcard[data-map="${map}"]`); await P.click('#playBtn');
  await P.waitForFunction(() => { const h = document.querySelector('#hud'), l = document.querySelector('#loading'); return h && !h.hidden && l && l.hidden; }, null, { timeout: 120000 });
  if (!away) return;
  ok(await waitFor(Q, () => /elsewhere/.test((document.querySelector('#netchip') || {}).textContent || ''), 20000), `${P.nick} moved to ${map}: ${Q.nick} sees them as elsewhere ("${await chip(Q)}")`);
  ok(await waitFor(Q, n => ![...document.querySelectorAll('#tags .ntag')].some(t => !t.hidden && t.textContent.includes(n)), 8000, P.nick), `${P.nick} no longer drawn on ${Q.nick}'s map`);
}
async function noErrors() { ok(!errs.length, 'no page or console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' || ') : '')); errs = []; }
async function shot(P, name) { try { await P.screenshot({ path: `${SHOTS}/mp_${name}.png` }); } catch (e) { } }
async function closeAll(...ps) { for (const p of ps) { try { await p.ctx.close(); } catch (e) { } } }

// ---------- the modes ----------
const MODES = {
  async peer() {
    const net = { kind: 'peer', srv: peerServer(), code: 'TESTA' }, f = DIR + '/index.html';
    const A = await mkPage('Alpha', f, net); await sleep(1500);
    const B = await mkPage('Bravo', f, net);
    await together(A, B); await movement(A, B); await movement(B, A);
    await chat(A, B, 'hello from Alpha'); await chat(B, A, 'hi back from Bravo');
    await explosion(A, B);
    await shot(B, 'peer_bravo');
    await switchMap(B, A, 'test');
    await switchMap(B, A, 'neon', false);
    ok(await waitFor(A, () => /1 here/.test((document.querySelector('#netchip') || {}).textContent || ''), 30000) && await waitFor(B, () => /1 here/.test((document.querySelector('#netchip') || {}).textContent || ''), 30000), 'back on the same map, together again');
    // the host (Alpha, first in) leaves without a word: Bravo takes over the room and Charlie can still join
    await A.ctx.close();
    ok(await waitFor(B, () => /just you/.test((document.querySelector('#netchip') || {}).textContent || ''), 30000), `the host left: Bravo is alone ("${await chip(B)}")`);
    const C = await mkPage('Charlie', f, net);
    await together(B, C);
    await chat(C, B, 'Charlie here');
    await noErrors();
    await closeAll(B, C);
  },
  async room() {
    const net = { kind: 'room', relay: roomRelay() }, f = DIR + '/index.html';
    const A = await mkPage('Alpha', f, net); await sleep(1000);
    const B = await mkPage('Bravo', f, net);
    await together(A, B, true); await movement(A, B);
    await chat(A, B, 'room hello'); await chat(B, A, 'room reply');
    await explosion(A, B);
    for (const P of [A, B]) { const st = await P.evaluate(() => window.__roomStats); ok(st && !st.rejects && st.maxSize < 4096, `${P.nick}: every update fits the room's limits (${JSON.stringify(st)})`); }
    await noErrors();
    await closeAll(A, B);
  },
  async versions() {
    const net = { kind: 'peer', srv: peerServer(), code: 'TESTV' };
    const A = await mkPage('Alpha', stamp(VER + 1), net); await sleep(1500);
    const B = await mkPage('Bravo', stamp(VER), net);
    await together(A, B);
    ok(await waitFor(B, v => { const b = document.querySelector('#updbar'); return b && !b.hidden && b.textContent.includes('v' + v + ' is out'); }, 15000, VER + 1), `the older copy (v${VER}) is told v${VER + 1} is out, with a Reload button`);
    ok(await sawFeed(A, new RegExp(`Bravo is on an older version of the game \\(v${VER}\\)`), 15000), 'the newer copy says who is on the older version');
    ok(await A.evaluate(() => !document.querySelector('#updbar') || document.querySelector('#updbar').hidden), 'the newer copy shows no update banner');
    await shot(B, 'versions_banner');
    await chat(A, B, 'versions still talk');
    await noErrors();
    await closeAll(A, B);
  },
  async mixed() {
    if (!lastVer) return ok(false, `no release at ${OLD} to test against`);
    const net = { kind: 'peer', srv: peerServer(), code: 'TESTM' };
    const O = await mkPage('Oldie', oldRelease(), net); await sleep(1500);   // the old copy hosts: it relays the new one's updates
    const N = await mkPage('Newbie', stamp(VER), net);
    note(`v${VER} (this build) against v${lastVer} (${OLD})`);
    await together(N, O);
    await movement(O, N);
    await chat(N, O, 'new to old'); await chat(O, N, 'old to new');
    ok(await sawFeed(N, /Oldie is on an older version of the game/, 15000), 'the new copy asks the old one to reload');
    await shot(O, 'mixed_old');
    await noErrors();
    await closeAll(O, N);
  },
  async release() {
    const net = { kind: 'peer', srv: peerServer(), code: 'TESTR' }, f = releasePage();
    const A = await mkPage('Alpha', f, net); await sleep(1500);
    const B = await mkPage('Bravo', f, net);
    ok(!A.dbg && !B.dbg, 'this is the release build (no debug hooks)');
    await together(A, B);
    await chat(A, B, 'release hello'); await chat(B, A, 'release reply');
    await noErrors();
    await closeAll(A, B);
  }
};

(async () => {
  const outHash = sha(SRC + '/out/havoc-city.html'), dbgSame = fs.existsSync(DIR + '/dbg.html') && sha(DIR + '/dbg.html') === sha(SRC + '/out/dbg.html');
  // several windows at once: none may be paused for being in the background, or it stops sending
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
  for (const m of ONLY) {
    current = m; console.log(`--- ${m}`);
    const t0 = Date.now();
    try { await MODES[m](); } catch (e) { ok(false, 'crashed: ' + (e && e.message ? e.message.split('\n')[0] : e)); errs = []; for (const c of browser.contexts()) await c.close().catch(() => { }); }
    console.log(`    (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  await browser.close();
  current = 'gate';
  const all = ALL.every(m => ONLY.includes(m));
  if (!fails && all) {
    if (!dbgSame) { ok(false, `${DIR} was not built with this source/out (run build.sh with TEST_DIR=${DIR})`); }
    else if (sha(SRC + '/out/havoc-city.html') !== outHash) ok(false, 'the build changed while the tests ran');
    else { fs.writeFileSync(SRC + '/out/mp-pass.json', JSON.stringify({ sha: outHash, against: OLD + ' v' + lastVer, at: new Date().toISOString() }) + '\n'); console.log('wrote source/out/mp-pass.json: release.py may publish this build'); }
  } else if (!fails) console.log('(only some modes ran: no release pass written)');
  console.log(fails ? `${fails} FAILED\n  ` + failed.join('\n  ') : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
