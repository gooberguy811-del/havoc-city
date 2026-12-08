// =====================================================================
//  LOOK SHOPS (66-stores.js builds them): the clothes store, the barber
//  and the plastic surgeon. Walk up to the counter and the dressing room
//  opens: you see yourself from the front, try things on (your body is
//  rebuilt as you go, 50h-human.js) and pay only for what you changed.
// =====================================================================
const STYLE = { open: false, cool: false, st: null, kind: '', tab: '', L0: null, L: null, h0: 0, turn: 0, face: false, wait: 0, dirty: false, el: null };
const STYLE_PAL = ['#f2f2f2', '#c9ccd2', '#8a9199', '#3a3d42', '#121316', '#2a3550', '#1b2440', '#1f4fd1', '#6fb7ff', '#0fb5c9', '#1e8a4c', '#3f5f45',
  '#a3c639', '#f5b700', '#ff6a13', '#d22f3c', '#8a1c22', '#e85a9b', '#7b2fbe', '#6b4a2b', '#c9b79c', '#e8d6a0'];
const STYLE_TABS = {
  clothes: [['top', 'Tops'], ['out', 'Jackets'], ['bot', 'Bottoms'], ['shoes', 'Shoes'], ['socks', 'Socks'], ['hat', 'Hats'], ['glasses', 'Glasses'], ['acc', 'Extras']],
  barber: [['hair', 'Haircut'], ['hairCol', 'Colour'], ['beard', 'Beard']],
  surgeon: [['body', 'Body'], ['face', 'Face'], ['skin', 'Skin'], ['eyes', 'Eyes']]
};
const HUM_HAIR_PRICE = { bald: 15, buzz: 20, crew: 30, quiff: 45, spiky: 45, mohawk: 60, curly: 70, afro: 90, bob: 55, long: 80, ponytail: 50, bun: 50, pigtails: 50, sidepart: 40, slick: 40, messy: 45, wavy: 85, dreads: 120 };
const PAT_NAMES = { plain: 'Plain', stripes: 'Stripes', check: 'Check', camo: 'Camo', floral: 'Floral', logo: 'Logo' };

// what the change from look A to look B costs: each garment you swap (or recolour) at its price, each cut, each operation
function styleCost(A, B) {
  let c = 0; const ch = (...k) => k.some(x => JSON.stringify(A[x]) !== JSON.stringify(B[x])), pr = (T, id) => (T[id] || {}).price || 0;
  if (ch('top', 'topCol', 'topCol2', 'topPat')) c += pr(HUM_TOPS, B.top);
  if (ch('out', 'outCol', 'outCol2', 'outPat')) c += pr(HUM_OUTS, B.out);
  if (ch('bot', 'botCol', 'botCol2', 'botPat')) c += pr(HUM_BOTS, B.bot);
  if (ch('shoes', 'shoeCol', 'shoeCol2')) c += pr(HUM_SHOES, B.shoes);
  if (ch('socks', 'sockCol')) c += pr(HUM_SOCKS, B.socks);
  if (ch('hat', 'hatCol')) c += pr(HUM_HATS, B.hat);
  if (ch('glasses')) c += pr(HUM_GLASSES, B.glasses);
  for (const a of B.acc || []) if (!(A.acc || []).includes(a)) c += pr(HUM_ACCS, a);
  if (A.accCol !== B.accCol && (B.acc || []).some(a => a !== 'backpack')) c += 60;
  if (A.bagCol !== B.bagCol && (B.acc || []).includes('backpack')) c += 30;
  if (ch('hair')) c += HUM_HAIR_PRICE[B.hair] || 30;
  if (ch('hairCol')) c += 45;
  if (ch('beard', 'beardCol')) c += B.beard === 'none' ? 15 : 25;
  const a = A.body, b = B.body, d = k => Math.abs((a[k] || 0) - (b[k] || 0));
  c += d('g') * 6000 + (d('mu') + d('wt')) * 2500 + d('ht') * 20000 + (d('chest') + d('belly') + d('butt')) * 1200 + d('faceAmt') * 1000 + d('headFat') * 800;
  if ((a.face || '') !== (b.face || '')) c += 1500;
  if (ch('skin')) c += 900;
  if (ch('eyes')) c += 300;
  return Math.round(c / 5) * 5;
}

function styleOpen(st) {
  const p = HERO.p; if (!p || !p.active || !G.onFoot || APP.mode !== 'game') return;
  const el = STYLE.el || (STYLE.el = $('#style')); if (!el) return;
  closeMenu(); HUD.helpT = 0; const hp = $('#help'); if (hp) { hp.style.opacity = '0'; hp.classList.remove('force'); }
  STYLE.open = true; STYLE.st = st; STYLE.kind = st.kind; STYLE.L0 = humLook(HERO.look); STYLE.L = humLook(HERO.look);
  STYLE.tab = STYLE_TABS[st.kind][0][0]; STYLE.turn = 0; STYLE.face = st.kind === 'barber'; STYLE.dirty = false; STYLE.wait = 0;
  STYLE.h0 = Math.atan2(st.cx - p.x, st.cz - p.z); p.h = STYLE.h0; p.sp = 0;
  $('#styleTitle').textContent = (STORE_LOOK[st.kind] || {}).name || st.name || 'Shop';
  $('#styleNote').textContent = heroReal() ? '' : 'People look is set to Simple: switch it to Real in Settings to see yourself properly';
  if (st.kind === 'barber' && STYLE.L.hat !== 'none') { STYLE.dirty = true; STYLE.wait = 0; }
  el.hidden = false; styleRender();
}
// pay: keep the new look (and the police lose you); otherwise: back the way you came in
function styleClose(pay) {
  if (!STYLE.open) return;
  const cost = styleCost(STYLE.L0, STYLE.L);
  if (pay && cost > 0) {
    if (MIS.cash < cost) { feed(`You need $${cost.toLocaleString()}`, 'red'); return; }
    addCash(-cost, STYLE.kind === 'surgeon' ? 'surgery' : STYLE.kind === 'barber' ? 'at the barber' : 'new clothes');
    heroLookSet(STYLE.L, true); SFX.ding();
    if (!loseWanted()) feed(STYLE.kind === 'surgeon' ? 'All healed up. You look like someone new' : STYLE.kind === 'barber' ? 'Fresh cut' : 'Looking sharp', 'green');
  } else if (JSON.stringify(STYLE.L) !== JSON.stringify(STYLE.L0) || JSON.stringify(HERO.look) !== JSON.stringify(STYLE.L0)) heroLookSet(STYLE.L0, false);
  STYLE.open = false; STYLE.cool = true; CAM.free = null; if (STYLE.el) STYLE.el.hidden = true;
}
// at the barber your hat comes off, so you can see the cut
const styleShown = () => STYLE.kind === 'barber' && STYLE.L.hat !== 'none' ? Object.assign(humLook(STYLE.L), { hat: 'none' }) : STYLE.L;
function styleSet(fn) { fn(STYLE.L); STYLE.dirty = true; styleRender(); }
function styleUpdate(dt) {
  if (!STYLE.open) return;
  const p = HERO.p;
  if (!p || !p.active || p.rag || p.dead || !G.onFoot || SHOP.inside !== STYLE.st || APP.mode !== 'game') { styleClose(false); return; }
  p.h = STYLE.h0 + STYLE.turn; p.sp = 0;
  STYLE.wait -= dt;
  if (STYLE.dirty && STYLE.wait <= 0) { STYLE.dirty = false; STYLE.wait = 0.25; heroLookSet(styleShown(), false); }
  // the camera: in front, a little to the side so the panel doesn't hide you
  const tall = (p.scale || 1) * 1.83, f = STYLE.face, s = Math.sin(STYLE.h0), c = Math.cos(STYLE.h0), side = APP.touch ? 0 : f ? 0.16 : 0.55;
  const d = f ? 0.95 : 2.8, cy = f ? tall * 0.93 : tall * 0.7, ly = f ? tall * 0.91 : tall * 0.52 - (APP.touch ? 0.45 : 0);
  const rx = c, rz = -s;   // the camera's right
  CAM.free = [[p.x + s * d + rx * side, p.y + cy, p.z + c * d + rz * side], [p.x + rx * side, p.y + ly, p.z + rz * side]];
}

// ---------- the panel ----------
function styleRender() {
  const L = STYLE.L, tabs = $('#styleTabs'), body = $('#styleBody');
  tabs.innerHTML = '';
  for (const [k, name] of STYLE_TABS[STYLE.kind]) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.className = k === STYLE.tab ? 'on' : '';
    b.onclick = () => { STYLE.tab = k; if (STYLE.kind !== 'barber') STYLE.face = k === 'face' || k === 'eyes' || k === 'hat' || k === 'glasses'; styleRender(); }; tabs.appendChild(b);
  }
  body.innerHTML = '';
  const head = t => { const h = document.createElement('h4'); h.textContent = t; body.appendChild(h); };
  const opts = (T, key, price, skip) => {   // one choice from a list
    const box = document.createElement('div'); box.className = 'stOpts';
    for (const id in T) {
      if (skip && skip.includes(id)) continue;
      const it = T[id], b = document.createElement('button'); b.type = 'button'; b.className = 'stOpt' + (L[key] === id ? ' on' : '');
      const pz = price ? price(id) : (it.price || 0);
      b.innerHTML = '<b></b><em></em>'; b.querySelector('b').textContent = typeof it === 'string' ? it : it.name; b.querySelector('em').textContent = pz ? '$' + pz : '';
      b.onclick = () => styleSet(M => { M[key] = id; }); box.appendChild(b);
    }
    body.appendChild(box);
  };
  const sw = (title, key, pal, obj) => {   // a row of colours
    head(title); const box = document.createElement('div'); box.className = 'stSw'; const O = obj || L;
    for (const col of pal || STYLE_PAL) {
      const b = document.createElement('button'); b.type = 'button'; b.style.background = col; b.title = col; b.className = (O[key] || '').toLowerCase() === col.toLowerCase() ? 'on' : '';
      b.setAttribute('aria-label', 'Colour ' + col); b.onclick = () => styleSet(M => { (obj ? M.body : M)[key] = col; }); box.appendChild(b);
    }
    body.appendChild(box);
  };
  const pats = key => {
    head('Pattern'); const box = document.createElement('div'); box.className = 'stOpts stPats';
    for (const id of HUM_PATS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'stOpt' + (L[key] === id ? ' on' : ''); b.innerHTML = '<b></b>'; b.querySelector('b').textContent = PAT_NAMES[id] || id; b.onclick = () => styleSet(M => { M[key] = id; }); box.appendChild(b); }
    body.appendChild(box);
  };
  const slider = (title, key, lo, hi, ends) => {   // a body slider
    const row = document.createElement('label'); row.className = 'stSl';
    row.innerHTML = '<span></span><input type="range" step="0.01"><small></small>';
    row.querySelector('span').textContent = title; row.querySelector('small').textContent = ends || '';
    const r = row.querySelector('input'); r.min = lo; r.max = hi; r.value = L.body[key] == null ? 0 : L.body[key];
    r.oninput = () => { STYLE.L.body[key] = +r.value; STYLE.dirty = true; styleFoot(); };
    body.appendChild(row);
  };
  switch (STYLE.tab) {
    case 'top': opts(HUM_TOPS, 'top', null, ['police']); sw('Colour', 'topCol'); sw('Second colour', 'topCol2'); pats('topPat'); break;
    case 'out': opts(HUM_OUTS, 'out'); sw('Colour', 'outCol'); sw('Second colour (cuffs, lining)', 'outCol2'); pats('outPat'); break;
    case 'bot': opts(HUM_BOTS, 'bot', null, ['police']); sw('Colour', 'botCol'); sw('Second colour', 'botCol2'); pats('botPat'); break;
    case 'shoes': opts(HUM_SHOES, 'shoes'); sw('Colour', 'shoeCol'); sw('Sole and stripe', 'shoeCol2'); break;
    case 'socks': opts(HUM_SOCKS, 'socks'); sw('Colour', 'sockCol'); break;
    case 'hat': opts(HUM_HATS, 'hat'); sw('Colour', 'hatCol'); break;
    case 'glasses': opts(HUM_GLASSES, 'glasses'); break;
    case 'acc': {
      const box = document.createElement('div'); box.className = 'stOpts';
      for (const id in HUM_ACCS) {
        const on = (L.acc || []).includes(id), b = document.createElement('button'); b.type = 'button'; b.className = 'stOpt' + (on ? ' on' : '');
        b.innerHTML = '<b></b><em></em>'; b.querySelector('b').textContent = (on ? '✓ ' : '') + HUM_ACCS[id].name; b.querySelector('em').textContent = '$' + HUM_ACCS[id].price;
        b.onclick = () => styleSet(M => { M.acc = on ? M.acc.filter(a => a !== id) : [...(M.acc || []), id]; }); box.appendChild(b);
      }
      body.appendChild(box); sw('Chain, watch and earrings', 'accCol', HUM_ACCCOLS); sw('Backpack', 'bagCol'); break;
    }
    case 'hair': opts(HUM_HAIR, 'hair', id => HUM_HAIR_PRICE[id] || 30); break;
    case 'hairCol': sw('Hair colour', 'hairCol', HUM_HAIRCOLS); break;
    case 'beard': opts(HUM_BEARDS, 'beard', id => id === 'none' ? 15 : 25); sw('Beard colour', 'beardCol', HUM_HAIRCOLS); break;
    case 'body': {
      const box = document.createElement('div'); box.className = 'stOpts stTwo';
      for (const [g, name] of [[0, 'Woman'], [1, 'Man']]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'stOpt' + (Math.round(L.body.g) === g ? ' on' : ''); b.innerHTML = '<b></b>'; b.querySelector('b').textContent = name; b.onclick = () => styleSet(M => { M.body.g = g; if (!g) M.beard = 'none'; }); box.appendChild(b); }   // a new woman comes out clean-shaven
      body.appendChild(box);
      slider('In between', 'g', 0, 1, 'woman · man'); slider('Height', 'ht', 0.9, 1.1, 'short · tall'); slider('Muscle', 'mu', 0, 1, 'soft · ripped'); slider('Weight', 'wt', 0, 1, 'thin · heavy');
      slider('Chest', 'chest', -1, 1, 'flat · full'); slider('Belly', 'belly', -1, 1, 'flat · round'); slider('Bum', 'butt', -1, 1, 'flat · round'); break;
    }
    case 'face': opts(HUM_FACES, 'face', id => id ? 1500 : 0); slider('How much', 'faceAmt', 0, 1, 'a little · a lot'); slider('Fuller face', 'headFat', -1, 1, 'gaunt · chubby'); break;
    case 'skin': sw('Skin tone', 'skin', HUM_SKINS); break;
    case 'eyes': sw('Eye colour', 'eyes', HUM_EYECOLS); break;
  }
  // a face shape lives in body.face, not the look itself
  if (STYLE.tab === 'face') for (const b of body.querySelectorAll('.stOpts .stOpt')) { const id = Object.keys(HUM_FACES)[[...b.parentNode.children].indexOf(b)]; b.className = 'stOpt' + ((L.body.face || '') === id ? ' on' : ''); b.onclick = () => styleSet(M => { M.body.face = id; }); }
  styleFoot();
}
function styleFoot() {
  const cost = styleCost(STYLE.L0, STYLE.L), pay = $('#stylePay');
  $('#styleCost').textContent = cost ? `$${cost.toLocaleString()}` : 'No changes yet';
  $('#styleCash').textContent = `You have $${Math.floor(MIS.cash).toLocaleString()}`;
  pay.textContent = cost ? `Pay $${cost.toLocaleString()}` : 'Done'; pay.disabled = cost > MIS.cash;
  $('#styleView').textContent = STYLE.face ? 'Whole body' : 'Close-up';
}
function styleInit() {
  const el = $('#style'); if (!el) return;
  $('#stylePay').onclick = () => styleClose(true);
  $('#styleLeave').onclick = () => styleClose(false);
  $('#styleUndo').onclick = () => { STYLE.L = humLook(STYLE.L0); STYLE.dirty = true; styleRender(); };
  $('#styleView').onclick = () => { STYLE.face = !STYLE.face; styleFoot(); };
  $('#styleL').onclick = () => { STYLE.turn -= Math.PI / 4; };
  $('#styleR').onclick = () => { STYLE.turn += Math.PI / 4; };
}
