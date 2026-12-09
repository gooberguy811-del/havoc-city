// =====================================================================
//  HAND TO HAND (on foot, fists out: no gun, no dynamite, no pug)
//  Q / click   punch: a jab, a cross, then an uppercut that puts them on the floor. Running, it's a flying punch.
//              Someone already down gets a stomp.
//  G           grab whoever's in front of you (a few steps off, you lunge at them; from behind, it's straight into a
//              chokehold). Holding them:
//              Q knees them · tap G throws them (running throws harder) · hold G chokes them out · F / E lets go.
//  Hit people stagger; some of them put their fists up and fight back, and cops always do. Someone thrown
//  knocks over whoever they land on. Kids at the schools are never in reach: they're not in the people list.
// =====================================================================
const MELEE = { held: null, rear: false, holdT: 0, act: null, t: 0, hit: false, combo: 0, endT: -9, queue: false, gT: 0, gWas: false, gGrab: false, skipG: false, choking: false, choke: 0, guardT: -9, thrown: [], tipped: false, lunge: null, hintT: -9 };
const ML_MOVES = {
  jab: { dur: 0.26, at: 0.45, dmg: 8, push: 0.2, reach: 1.7 },   // the three of them floor someone; it takes the boot (or a second go) to finish them
  cross: { dur: 0.32, at: 0.5, dmg: 10, push: 0.3, reach: 1.75 },
  upper: { dur: 0.46, at: 0.55, dmg: 14, kd: 4.5, reach: 1.7 },
  fly: { dur: 0.5, at: 0.4, dmg: 22, kd: 9, reach: 1.9 },
  stomp: { dur: 0.44, at: 0.62, dmg: 26, reach: 1.6 },
  knee: { dur: 0.36, at: 0.5, dmg: 14 },
  throw: { dur: 0.38, at: 0.5 }
};
const ML_CHOKE = 3.2;   // seconds of choking to put someone out cold (a cop takes longer)
const mlHp = q => q.hp == null ? (q.hp = q.cop ? 75 : 40) : q.hp;
function mlFists() { return G.onFoot && HERO.p && !HERO.p.rag && !G.down && !HERO.chute && !HERO.fly && !HERO.swim && !PUG.held && !INV.tool && !(ARMS.cur && gunsOn()); }
// who could be grabbed: an adult walking about, not someone the game is using for something else
function mlGrabbable(q) { return q.active && !q.isHero && !q.rag && !q.dead && !q.remote && !q.clerk && !q.customer && !q.mission && !q.indoor && !q.thief && !q.prone && !q.held; }
// the nearest person in front of you within reach: standing ones, or (down) ones lying on the floor
function mlTarget(reach, down, cone) {
  const p = HERO.p, fx = Math.sin(p.h), fz = Math.cos(p.h); let best = null, bd = reach;
  for (const q of PED.list) {
    if (!q.active || q === p || q.isHero || q.held) continue;
    if (down ? !q.rag : (q.rag || (q.remote && q.dead))) continue;
    const qx = q.rag ? q.rag.pos[24] : q.x, qz = q.rag ? q.rag.pos[26] : q.z, qy = q.rag ? q.rag.pos[25] : q.y, dx = qx - p.x, dz = qz - p.z, d = Math.hypot(dx, dz);
    if (d > bd || Math.abs(qy - p.y) > (down ? 1.2 : 1.6) || (dx * fx + dz * fz) / (d || 1) < (cone == null ? 0.35 : cone)) continue;
    best = q; bd = d;
  }
  return best;
}
// ---------- the fists ----------
function meleeStart(kind, q) {
  MELEE.act = kind; MELEE.t = 0; MELEE.hit = false; MELEE.queue = false; MELEE.tgt = q || null; MELEE.guardT = GT + 1.6;
  HERO.punchT = ML_MOVES[kind].dur;   // (the shops read this: a raised fist is a threat)
  const p = HERO.p;
  if (q) { const qx = q.rag ? q.rag.pos[24] : q.x, qz = q.rag ? q.rag.pos[26] : q.z; p.h = Math.atan2(qx - p.x, qz - p.z); }   // you turn to who you're hitting
  if (kind !== 'knee' && kind !== 'throw') SFX.whoosh();
}
function meleePunch() {
  const p = HERO.p;
  if (MELEE.held) { meleeStart('knee', MELEE.held); MELEE.rear = false; return; }
  const up = mlTarget(p.sp > 4.5 ? 3 : 1.7, false), down = up ? null : mlTarget(1.7, true, 0.2);
  if (down) { meleeStart('stomp', down); return; }
  if (p.sp > 4.5 && up && Math.hypot(up.x - p.x, up.z - p.z) > 1.2) { meleeStart('fly', up); return; }
  MELEE.combo = GT - MELEE.endT < 0.6 && MELEE.combo < 2 ? MELEE.combo + 1 : 0;
  meleeStart(['jab', 'cross', 'upper'][MELEE.combo], up);
}
function meleeStrike() {
  const p = HERO.p, k = MELEE.act, M = ML_MOVES[k], fx = Math.sin(p.h), fz = Math.cos(p.h);
  if (k === 'throw') { meleeThrow(); return; }
  if (k === 'knee') { const q = MELEE.held; if (q) { meleeHurt(q, M.dmg, fx, fz, 0, 'knee'); q.kneeT = GT; G.shake = Math.max(G.shake, 0.12); } return; }
  storePunch(p, fx, fz);   // jewellery cases
  const q = k === 'stomp' ? mlTarget(M.reach, true, 0.2) : mlTarget(M.reach, false, 0.3);
  if (!q) return;
  if (q.remote) { netHit(q.remote, Math.round(M.dmg * 1.1)); SFX.punch(); if (settings.gore !== 'off') bloodBurst(q.x, q.y + 1.5, q.z, fx * 2, fz * 2, 4, 0.5); return; }
  meleeHurt(q, M.dmg, fx, fz, M.kd || 0, k, M.push);
  if (k === 'upper' || k === 'fly' || k === 'stomp') G.shake = Math.max(G.shake, 0.22);
}
// a blow lands: it hurts, staggers or floors them, and they decide whether to run or fight
function meleeHurt(q, dmg, fx, fz, kd, kind, push) {
  SFX.punch(); q.hits = (q.hits || 0) + 1;
  const hp = mlHp(q) - dmg; q.hp = hp;
  if (q.rag) {   // on the floor: a stomp shoves them along it
    const R = q.rag; R.asleep = false; R.still = 0;
    for (let i = 0; i < R.n; i++) { R.prev[i * 3] -= fx * 1.5 * RSTEP; R.prev[i * 3 + 1] += 2.5 * RSTEP; R.prev[i * 3 + 2] -= fz * 1.5 * RSTEP; }
  } else if (hp <= 0 || kd) { if (q.held) meleeRelease(true); toRagdoll(q, fx * (kd || 5), fz * (kd || 5), (kd || 5) * 0.55, 'hero'); q.koT = GT + (kind === 'knee' ? 3 : 2); q.fight = null; }
  else { q.stagT = GT + 0.6;   // rocked: they can't go anywhere until it wears off, so a combo can land
    if (push && !q.held) { q.x += fx * push; q.z += fz * push; } if (!q.held) q.h = Math.atan2(HERO.p.x - q.x, HERO.p.z - q.z); }
  if (settings.gore !== 'off') { const P = q.rag ? q.rag.pos : q.pts, i = kind === 'stomp' ? 24 : 0; bloodBurst(P[i], P[i + 1], P[i + 2], fx * 2, fz * 2, kind === 'stomp' || kind === 'upper' ? 6 : 3, 0.5); }
  if (hp <= 0 && !q.dead) killPed(q, true);
  if (q.cop) addHeat(0.9, 1, true); else addHeat(0.2, 0, false);
  if (!q.dead && !q.rag && !q.held) meleeReact(q);
  const p = HERO.p;
  for (const o of PED.list) if (o.active && !o.rag && o !== q && !o.isHero && !o.fight && !o.held && (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 400) panic(o, p.x, p.z);
}
// fight or flight: about one in three put their fists up (a big guy more often), cops always; the rest run
function meleeReact(q) {
  if (q.cop) return;   // the heat brings the police down on you (copAI)
  if (q.tough == null) q.tough = Math.random() < (q.scale > 1.02 ? 0.55 : 0.3);
  const free = !q.clerk && !q.customer && !q.mission && !q.indoor && !q.beach && !q.thief;   // shop staff, customers, beachgoers and the like stay put
  if (q.tough && q.hp > 12 && free) { if (!q.fight) { q.fight = { t: GT, cd: 0.7, sw: null }; q.state = 'fight'; } }
  else { q.fight = null; panic(q, HERO.p.x, HERO.p.z, rand(5, 8)); }
}
// ---------- grabbing ----------
function meleeGrab() {
  const q = mlTarget(1.6, false, 0.35);
  if (q && mlGrabbable(q)) return meleeGrabQ(q);
  const far = q || mlTarget(4.2, false, 0.5);   // a few steps off: you lunge at them, hands out
  if (far && !q && mlGrabbable(far)) { MELEE.lunge = { q: far, t: 0 }; HERO.p.h = Math.atan2(far.x - HERO.p.x, far.z - HERO.p.z); return true; }
  if (far && far.remote) feed("You can't grab another player", 'blue');
  else if (GT - MELEE.hintT > 4) { MELEE.hintT = GT; feed(far ? "You can't grab them" : `Nobody in reach: get up close to someone, then ${APP.touch ? 'GRAB' : 'G'}`, 'blue'); }
  return false;
}
function meleeGrabQ(q) {
  const p = HERO.p; MELEE.lunge = null;
  if (ARMS.cur) selectWeapon(0);
  const behind = Math.cos(wrapA(q.h - p.h)) > 0.45;   // they had their back to you: straight into a chokehold
  MELEE.held = q; MELEE.rear = behind; MELEE.holdT = 0; MELEE.choke = 0; MELEE.choking = false; MELEE.act = null;
  q.held = true; q.fight = null; q.beach = null; q.state = 'held'; q.sp = 0; q.pend = null; q.breakT = q.tough || q.cop ? rand(3.5, 6) : rand(7, 11);
  p.h = Math.atan2(q.x - p.x, q.z - p.z); SFX.punch(); SFX.scream(q.x, q.z);
  if (q.cop) addHeat(0.9, 1, true); else addHeat(0.25, 0, false);
  if (!MELEE.tipped) { MELEE.tipped = true; feed(APP.touch ? 'Got them! PUNCH knees them, tap GRAB to throw, hold GRAB to choke, CAR lets go' : 'Got them! Q knees them, tap G to throw, hold G to choke, F lets go', 'blue'); }
  return true;
}
function meleeRelease(quiet) {
  const q = MELEE.held; MELEE.held = null; MELEE.choking = false; MELEE.choke = 0; if (MELEE.act === 'knee' || MELEE.act === 'throw') MELEE.act = null;
  if (!q) return;
  q.held = false; q.state = 'walk';
  if (!quiet && q.active && !q.rag && !q.dead && !q.cop) { q.fight = null; panic(q, HERO.p.x, HERO.p.z, rand(5, 8)); }
}
function meleeHoldOk(q) {
  const p = HERO.p;
  return G.onFoot && p && !p.rag && !G.down && !HERO.chute && !HERO.fly && !HERO.swim && q.active && !q.rag && !q.dead && Math.hypot(q.x - p.x, q.z - p.z) < 2.2;
}
function meleeThrow() {
  const q = MELEE.held, p = HERO.p; if (!q) return;
  const fx = Math.sin(p.h), fz = Math.cos(p.h), f = MELEE.hard ? 14 : 10;
  MELEE.held = null; MELEE.choking = false; q.held = false;
  q.x = p.x + fx * 0.8; q.z = p.z + fz * 0.8;
  toRagdoll(q, fx * f, fz * f, f, 'hero'); q.koT = GT + 3; q.fight = null;
  q.hp = mlHp(q) - 12; if (q.hp <= 0) killPed(q, true);
  MELEE.thrown.push({ q, t: GT, hit: new Set([q]) });
  SFX.whoosh(); G.shake = Math.max(G.shake, 0.15);
  if (q.cop) addHeat(0.9, 1, true); else addHeat(0.3, 0, false);
  for (const o of PED.list) if (o.active && !o.rag && !o.isHero && !o.fight && (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 400) panic(o, p.x, p.z);
}
// someone thrown bowls over whoever they fly into
function meleeThrown() {
  for (let k = MELEE.thrown.length - 1; k >= 0; k--) {
    const T = MELEE.thrown[k], q = T.q, R = q.rag;
    if (!R || !q.active || GT - T.t > 1.4) { MELEE.thrown.splice(k, 1); continue; }
    const P = R.pos, V = R.prev, vx = (P[24] - V[24]) / RSTEP, vz = (P[26] - V[26]) / RSTEP, s = Math.hypot(vx, vz);
    if (s < 2.5) continue;
    for (const o of PED.list) {
      if (!o.active || o.rag || o.isHero || T.hit.has(o) || o.remote) continue;
      if ((o.x - P[24]) ** 2 + (o.z - P[26]) ** 2 > 0.75 * 0.75 || Math.abs(o.y + 0.9 - P[25]) > 1.2) continue;
      T.hit.add(o); if (o.held) meleeRelease(true);
      toRagdoll(o, vx * 0.7, vz * 0.7, s * 0.6, 'hero'); o.koT = GT + 2; o.hp = mlHp(o) - 10; if (o.hp <= 0) killPed(o, true);
      SFX.thud(s, o.x, o.z); addHeat(o.cop ? 0.9 : 0.2, o.cop ? 1 : 0, !!o.cop);
    }
  }
}
// ---------- every frame (from heroUpdate) ----------
function meleeUpdate(dt) {
  const p = HERO.p, I = HERO.in, q = MELEE.held;
  meleeThrown();
  if (q && !meleeHoldOk(q)) meleeRelease(false);
  if (I.grab && !MELEE.gWas && ARMS.cur && gunsOn() && !PUG.held && !INV.tool) selectWeapon(0);   // reaching for someone puts the gun away
  if (!mlFists()) { if (MELEE.held) meleeRelease(false); MELEE.act = null; MELEE.gWas = false; MELEE.choking = false; MELEE.lunge = null; return; }
  // the grab key: a tap grabs (or, holding someone, throws them); held, it chokes them
  const g = !!I.grab;
  if (g && !MELEE.gWas) { MELEE.gT = 0; MELEE.gGrab = false; if (!MELEE.held && !MELEE.act) MELEE.gGrab = meleeGrab(); }
  if (g) MELEE.gT += dt;
  if (MELEE.lunge) {   // the lunge: on at them until they're in your hands (or it's missed)
    const Lg = MELEE.lunge, t = Lg.q; Lg.t += dt;
    if (MELEE.held || MELEE.act || !mlGrabbable(t) || Lg.t > 0.7) MELEE.lunge = null;
    else { const d = Math.hypot(t.x - p.x, t.z - p.z); p.h = Math.atan2(t.x - p.x, t.z - p.z); if (d < 1.35) meleeGrabQ(t); }   // (the speed is in heroUpdate)
  }
  if (MELEE.held) {
    MELEE.holdT += dt;
    if (g && MELEE.gT > 0.28 && !MELEE.act) { if (!MELEE.choking) { MELEE.choking = true; MELEE.rear = true; } }
    if (!g && MELEE.gWas && !MELEE.choking && !MELEE.gGrab && MELEE.gT <= 0.28 && !MELEE.act) { MELEE.hard = Math.abs(p.sp) > 1.2 || I.sprint; meleeStart('throw', MELEE.held); }
    if (!g) MELEE.choking = false;
  }
  MELEE.gWas = g;
  if (MELEE.choking && MELEE.held) {
    const h = MELEE.held, lim = h.cop ? ML_CHOKE * 1.3 : ML_CHOKE;
    MELEE.choke += dt; h.chokeK = MELEE.choke / lim;
    if (Math.random() < dt * 3) SFX.scream(h.x, h.z);
    if (MELEE.choke >= lim) {   // out cold: they slump to the floor and stay there a while
      MELEE.held = null; MELEE.choking = false; h.held = false; h.chokeK = 0;
      toRagdoll(h, Math.sin(p.h) * 0.6, Math.cos(p.h) * 0.6, 0.2, 'hero'); h.koT = GT + rand(25, 35); h.hp = Math.min(mlHp(h), 8); h.fight = null;
      if (h.cop) addHeat(1, 2, true); else addHeat(0.5, 1, false);
      feed('Out cold', 'green'); G.shake = Math.max(G.shake, 0.1);
    }
  } else if (MELEE.held) { MELEE.held.chokeK = Math.max(0, (MELEE.held.chokeK || 0) - dt * 0.3); MELEE.choke = Math.max(0, MELEE.choke - dt * 0.5); }
  // they try to wriggle free (not while being choked)
  if (MELEE.held && !MELEE.choking && MELEE.holdT > MELEE.held.breakT) {
    const h = MELEE.held; meleeRelease(true); h.stagT = GT + 0.3;
    const fx = Math.sin(p.h), fz = Math.cos(p.h); p.x -= fx * 0.5; p.z -= fz * 0.5; p.sp = -2;
    if (h.tough && !h.cop) h.fight = { t: GT, cd: 0.4, sw: null }; else if (!h.cop) panic(h, p.x, p.z, rand(6, 9));
    feed('They broke free', 'red'); SFX.punch();
  }
  // punches: one press, one blow; a press late in a punch lines up the next in the combo
  if (I.punch) { if (!MELEE.act) meleePunch(); else if (MELEE.t > ML_MOVES[MELEE.act].dur * 0.45) MELEE.queue = true; }
  if (MELEE.act) {
    const M = ML_MOVES[MELEE.act]; MELEE.t += dt;
    if (MELEE.act === 'fly' && MELEE.t < M.dur * 0.45) p.sp = Math.max(p.sp, 7);   // the lunge
    if (!MELEE.hit && MELEE.t >= M.dur * M.at) { MELEE.hit = true; meleeStrike(); }
    if (MELEE.t >= M.dur) { const k = MELEE.act; MELEE.act = null; MELEE.endT = GT; if (k === 'upper' || k === 'fly' || k === 'stomp') MELEE.combo = 2; if (MELEE.queue) { MELEE.queue = false; meleePunch(); } }
  }
  if (MELEE.held) meleePlaceHeld(MELEE.held);
}
// the one you hold stays at arm's length in front of you (tight against you in a chokehold), facing you or facing away
function meleePlaceHeld(q) {
  const p = HERO.p, fx = Math.sin(p.h), fz = Math.cos(p.h), off = MELEE.rear ? 0.36 : 0.6;
  const tx = p.x + fx * off, tz = p.z + fz * off;
  q.x = tx; q.z = tz; q.y = p.y; q.h = MELEE.rear ? p.h : p.h + Math.PI; q.sp = 0;
  if (pedPushOut(q)) { p.x += q.x - tx; p.z += q.z - tz; }   // against a wall: you're held back with them
}
// held people don't walk anywhere: their legs shuffle and kick
function meleeHeldAI(q, dt) { q.phase += dt * (MELEE.choking ? 9 : 3); }
// someone squaring up to you: close in, wind up, swing
function meleeFightAI(q, dt) {
  const F = q.fight, H = HERO.p;
  if (!G.onFoot || !H || H.rag || G.down || q.hp <= 12 || GT - F.t > 30) { q.fight = null; if (H && q.hp <= 12) panic(q, H.x, H.z, 8); else mlWalkOn(q); return false; }
  const dx = H.x - q.x, dz = H.z - q.z, d = Math.hypot(dx, dz), face = Math.atan2(dx, dz);
  if (d > 22) { q.fight = null; mlWalkOn(q); return false; }
  q.state = 'fight';
  const sp = q.stagT > GT || F.sw ? 0 : d > 1.15 ? q.run * 0.75 : d < 0.7 ? -1 : 0;
  pedMove(q, face, sp, dt, sp > 3);
  F.cd -= dt;
  if (F.sw) {
    F.sw.t += dt;
    if (!F.sw.hit && F.sw.t > 0.24) {
      F.sw.hit = true;
      if (d < 1.4 && Math.abs(H.y - q.y) < 1.4 && !(MELEE.held === q)) { heroDamage(rand(6, 10), 'fists'); SFX.punch(); H.sp *= 0.3; G.shake = Math.max(G.shake, 0.18); if (MELEE.held && Math.random() < 0.35) meleeRelease(false); }
      else SFX.whoosh();
    }
    if (F.sw.t > 0.42) F.sw = null;
  } else if (F.cd <= 0 && d < 1.35 && !(q.stagT > GT)) { F.sw = { t: 0, hit: false, side: Math.random() < 0.6 ? -1 : 1 }; F.cd = rand(0.7, 1.3); }
  return true;
}
// done fighting: back to the pavement loop they were walking
function mlWalkOn(q) { const n = nearestLoopCorner(q.x, q.z); q.loop = n.loop; q.corner = n.corner; q.tx = W.loops[n.loop].pts[n.corner][0]; q.tz = W.loops[n.loop].pts[n.corner][1]; q.state = 'walk'; }
function meleePrompt() {
  if (MELEE.choking) return `Choking them out: ${Math.round(clamp(MELEE.choke / (MELEE.held && MELEE.held.cop ? ML_CHOKE * 1.3 : ML_CHOKE), 0, 1) * 100)}% · keep holding ${APP.touch ? 'GRAB' : 'G'}`;
  return APP.touch ? 'PUNCH knee · tap GRAB throw · hold GRAB choke · CAR let go' : `<kbd>Q</kbd> Knee <kbd>G</kbd> Throw (hold: choke) <kbd>F</kbd> Let go`;
}
// ---------- poses ----------
// a pose in someone's own frame (x to their left, y up, z ahead; unscaled metres), read from and written to their joints
const _mlL = Array.from({ length: 15 }, () => [0, 0, 0]);
function mlLocal(p) {
  const s = p.scale, c = Math.cos(p.h), sn = Math.sin(p.h), P = p.pts;
  for (let i = 0; i < 15; i++) { const x = P[i * 3] - p.x, z = P[i * 3 + 2] - p.z, l = _mlL[i]; l[0] = (x * c - z * sn) / s; l[1] = (P[i * 3 + 1] - p.y) / s; l[2] = (x * sn + z * c) / s; }
  return _mlL;
}
function mlWrite(p, L) {
  const s = p.scale, c = Math.cos(p.h), sn = Math.sin(p.h), P = p.pts;
  for (let i = 0; i < 15; i++) { const l = L[i], lx = l[0] * s, lz = l[2] * s; P[i * 3] = p.x + lx * c + lz * sn; P[i * 3 + 1] = p.y + l[1] * s; P[i * 3 + 2] = p.z - lx * sn + lz * c; }
}
// two bones from joint a reaching for T (lengths la, lb), the middle joint bent towards the pole; T is pulled in if out of reach
function mlIK(L, a, m, e, T, la, lb, pole) {
  const A = L[a]; let dx = T[0] - A[0], dy = T[1] - A[1], dz = T[2] - A[2], d = Math.hypot(dx, dy, dz) || 1e-4;
  const dm = clamp(d, Math.abs(la - lb) + 0.02, (la + lb) * 0.995), k = dm / d; dx *= k; dy *= k; dz *= k; d = dm;
  const ux = dx / d, uy = dy / d, uz = dz / d, x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
  let px = pole[0], py = pole[1], pz = pole[2]; const pd = px * ux + py * uy + pz * uz; px -= ux * pd; py -= uy * pd; pz -= uz * pd; const pl = Math.hypot(px, py, pz) || 1;
  const M = L[m]; M[0] = A[0] + ux * x + px / pl * h; M[1] = A[1] + uy * x + py / pl * h; M[2] = A[2] + uz * x + pz / pl * h;
  const E = L[e]; E[0] = A[0] + dx; E[1] = A[1] + dy; E[2] = A[2] + dz;
}
const mlMix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const bell = f => Math.sin(clamp(f, 0, 1) * Math.PI);
const UA = 0.29, FA = 0.28, TH = 0.42, SH = 0.45;
const POLE_L = [0.7, -1, -0.2], POLE_R = [-0.7, -1, -0.2], KNEE_F = [0, 0.2, 1];
const G_L = [0.13, 1.4, 0.28], G_R = [-0.11, 1.42, 0.24];   // fists up
function mlArm(L, side, T, pole) { if (side > 0) mlIK(L, 2, 4, 6, T, UA, FA, pole || POLE_L); else mlIK(L, 3, 5, 7, T, UA, FA, pole || POLE_R); }
function mlLeg(L, side, T, pole) { if (side > 0) mlIK(L, 9, 11, 13, T, TH, SH, pole || KNEE_F); else mlIK(L, 10, 12, 14, T, TH, SH, pole || KNEE_F); }
// lean the upper body (forward +, back -) about the pelvis, and twist the shoulders (right one forward +)
function mlLean(L, f, tw) {
  const P = L[8];
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) { const l = L[i], dy = l[1] - P[1]; l[2] += dy * f; l[1] -= Math.abs(dy * f) * Math.abs(f) * 0.5; }
  if (tw) { L[3][2] += tw * 0.12; L[2][2] -= tw * 0.08; L[5][2] += tw * 0.1; L[4][2] -= tw * 0.06; }
}
function meleeHeroPose(p) {
  const act = MELEE.act, held = MELEE.held;
  if (!act && !held && !MELEE.lunge && GT > MELEE.guardT) return false;
  const L = mlLocal(p), M = act ? ML_MOVES[act] : null, f = act ? MELEE.t / M.dur : 0;
  if (held && MELEE.rear) {   // chokehold: right forearm across their throat, left hand pushing their head into it
    const k = MELEE.choking ? 1 : 0.6; mlLean(L, -0.06 * k, 0);
    mlArm(L, -1, [0.1, 1.47, 0.36], [-0.3, -0.2, 1]); mlArm(L, 1, [0.06, 1.6, 0.27], [1, 0.2, -0.3]);
  } else if (held) {   // collar grip: both hands on their shoulders, pulled down into a knee
    const kn = act === 'knee' ? bell(f) : 0, th = act === 'throw' ? f : 0, y = 1.36 - 0.18 * kn;
    if (th) { const w = th < 0.5 ? th / 0.5 : 1, r = th < 0.5 ? 0 : (th - 0.5) / 0.5; mlLean(L, 0.1 * w - 0.25 * r, 0.6 * w); mlArm(L, 1, mlMix([0.17, y, 0.42], [0.14, 1.6, 0.62], r)); mlArm(L, -1, mlMix([-0.17, y, 0.42], [-0.12, 1.6, 0.66], r)); }
    else { mlLean(L, 0.05 + 0.12 * kn, 0); mlArm(L, 1, [0.17, y, 0.44]); mlArm(L, -1, [-0.17, y, 0.44]); }
    if (kn) { const T = [-0.1, 0.62 + 0.34 * kn, 0.12 + 0.32 * kn]; mlLeg(L, -1, T); }
  } else if (MELEE.lunge && !act) {   // lunging in, both hands out for them
    const e = clamp(MELEE.lunge.t / 0.15, 0, 1); mlLean(L, 0.18 * e, e); mlArm(L, 1, mlMix(G_L, [0.2, 1.32, 0.64], e)); mlArm(L, -1, mlMix(G_R, [-0.2, 1.32, 0.64], e));
  } else if (act === 'stomp') {   // knee up, then the heel comes down
    const up = f < 0.45 ? f / 0.45 : 0, dn = f < 0.45 ? 0 : f < 0.7 ? (f - 0.45) / 0.25 : 1, back = f > 0.75 ? (f - 0.75) / 0.25 : 0;
    const T = f < 0.45 ? mlMix(L[14], [-0.12, 0.55, 0.36], up) : mlMix(mlMix([-0.12, 0.55, 0.36], [-0.12, 0.06, 0.46], dn), L[14], back);
    mlLean(L, 0.12 * (1 - back), 0); mlLeg(L, -1, T); mlArm(L, 1, [0.32, 1.12, 0.12]); mlArm(L, -1, [-0.3, 1.1, 0.05]);
  } else {
    // fists up between punches, and the punch itself
    mlArm(L, 1, G_L); mlArm(L, -1, G_R);
    if (act === 'jab') { const e = bell(f); mlLean(L, 0.04 * e, -0.3 * e); mlArm(L, 1, mlMix(G_L, [0.05, 1.46, 0.62], e), [0.8, -1, -0.4]); }
    else if (act === 'cross') { const e = bell(f); mlLean(L, 0.06 * e, e); mlArm(L, -1, mlMix(G_R, [0.0, 1.46, 0.64], e), [-0.8, -1, -0.4]); }
    else if (act === 'upper') {
      const lo = [-0.1, 1.08, 0.24], top = [-0.03, 1.66, 0.4];
      const T = f < 0.35 ? mlMix(G_R, lo, f / 0.35) : f < 0.62 ? mlMix(lo, top, (f - 0.35) / 0.27) : mlMix(top, G_R, (f - 0.62) / 0.38);
      const dip = f < 0.35 ? f / 0.35 : f < 0.62 ? 1 - (f - 0.35) / 0.27 : 0; for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8]) L[i][1] -= 0.08 * dip;
      mlLean(L, 0.1 * dip - 0.05 * bell((f - 0.35) / 0.5), 0.7 * bell(f)); mlArm(L, -1, T, [-0.6, -1, 0.2]);
    } else if (act === 'throw') {   // let go: arms follow through, then come back
      const r = clamp((f - 0.5) / 0.5, 0, 1); mlLean(L, -0.2 * (1 - r), 0); mlArm(L, 1, mlMix([0.14, 1.6, 0.62], G_L, r)); mlArm(L, -1, mlMix([-0.12, 1.6, 0.66], G_R, r));
    } else if (act === 'fly') { const e = bell(f * 0.9); mlLean(L, 0.22 * e, e); mlArm(L, -1, mlMix(G_R, [-0.02, 1.48, 0.72], e)); mlArm(L, 1, mlMix(G_L, [0.3, 1.25, -0.22], e)); }
  }
  mlWrite(p, L);
  return true;
}
// the other side: held, kneed, choked, reeling from a punch, or squaring up and swinging back
function meleePedPose(p) {
  const L = mlLocal(p);
  if (p.held) {
    if (MELEE.rear) {   // in a chokehold: hands clawing at the arm round their neck, legs kicking, weaker as they go
      const c = clamp(p.chokeK || 0, 0, 1), k = 1 - c * 0.8, ph = p.phase;
      mlLean(L, -0.08, 0); L[0][2] -= 0.06; L[0][1] -= 0.02;
      mlArm(L, 1, mlMix([0.09, 1.43, 0.12], [0.2, 1.0, 0.1], c * c), [0.7, -0.5, 0.6]); mlArm(L, -1, mlMix([-0.09, 1.45, 0.1], [-0.2, 1.0, 0.1], c * c), [-0.7, -0.5, 0.6]);
      mlLeg(L, 1, [0.1, 0.12 + 0.18 * k * Math.max(0, Math.sin(ph)), 0.22 * k * Math.sin(ph)]); mlLeg(L, -1, [-0.1, 0.12 + 0.18 * k * Math.max(0, -Math.sin(ph)), -0.22 * k * Math.sin(ph)]);
    } else {   // held by the collar: hands on your wrists, leaning away; doubled over when kneed
      const kn = GT - (p.kneeT || -9) < 0.45 ? bell((GT - p.kneeT) / 0.45) : 0;
      mlLean(L, -0.08 + 0.45 * kn, 0); L[0][2] += 0.1 * kn;
      mlArm(L, 1, mlMix([0.13, 1.3, 0.32], [0.08, 1.0, 0.2], kn)); mlArm(L, -1, mlMix([-0.13, 1.3, 0.32], [-0.08, 1.0, 0.2], kn));
    }
  } else if (p.fight || (p.cop && GT - (p.mlSwing || -9) < 0.42)) {
    const F = p.fight, sw = F ? F.sw : { t: GT - p.mlSwing, side: -1 };
    mlArm(L, 1, G_L); mlArm(L, -1, G_R);
    if (sw) { const e = bell(sw.t / 0.42), side = sw.side; mlLean(L, 0.06 * e, side < 0 ? e : -0.5 * e); mlArm(L, side, mlMix(side > 0 ? G_L : G_R, [0.02 * side, 1.46, 0.62], e), side > 0 ? [0.8, -1, -0.4] : [-0.8, -1, -0.4]); }
  }
  if (p.stagT > GT) { const e = Math.min(1, (p.stagT - GT) / 0.38); mlLean(L, -0.16 * e, 0); L[0][2] -= 0.08 * e; }
  mlWrite(p, L);
}
