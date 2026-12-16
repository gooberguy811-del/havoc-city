// Perth Metro (Beta): the whole metro area, Fremantle to Midland and up into the hills, built from OpenStreetMap the same
// way as Perth (the map and its landmarks were made by a player). It uses the game's roads, collisions, jobs and vehicle
// physics; this file adds the nearby shopfronts, the road closures and the edge of the map, and its landmarks.
// Its data (11 MB) is a file of its own, perth-metro.js, fetched only when the map is chosen: from beside the page (the
// website, the claude.ai page, a copy in a folder) or else from the website (the single downloaded Havoc-City.html).
let PERTH_METRO = null, METRO_DATA = null, METRO_LOADING = null;
const METRO_FILE = 'perth-metro.js', METRO_WEB = 'https://gooberguy811-del.github.io/havoc-city/';
// the file's format is v: 1; a change that older copies of the game can't read goes in a new file name, as the single
// downloaded Havoc-City.html always fetches the website's copy
window.havocMapData = d => { if (d && d.id === 'metro' && d.v === 1 && d.osm && !METRO_DATA) { METRO_DATA = d; PERTH_METRO = d.osm; } };
function metroLoad(say) {
  if (METRO_DATA) return Promise.resolve(true);
  if (METRO_LOADING) return METRO_LOADING;
  const tag = () => new Promise(ok => {   // beside the page: a script tag works from a folder on disk as well as the web
    const s = document.createElement('script'); s.src = METRO_FILE; s.async = true;
    s.onload = () => { s.remove(); ok(!!METRO_DATA); }; s.onerror = () => { s.remove(); ok(false); };
    document.head.appendChild(s);
  });
  const web = async () => {   // from the website, read as data (never run): the downloaded single file has nothing beside it
    const r = await fetch(METRO_WEB + METRO_FILE, { cache: 'no-cache' }); if (!r.ok || !r.body) return false;
    const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (say) say(total ? Math.min(99, Math.round(got / total * 100)) + '%' : (got / 1e6).toFixed(1) + ' MB'); }
    const t = new TextDecoder().decode(await new Blob(parts).arrayBuffer()), a = t.indexOf('havocMapData('), b = t.lastIndexOf(')');
    if (a < 0 || b < a) return false;
    window.havocMapData(JSON.parse(t.slice(a + 13, b))); return !!METRO_DATA;
  };
  METRO_LOADING = (async () => {
    let ok = false;
    try { ok = await tag(); } catch (e) { }
    if (!ok) try { ok = await web(); } catch (e) { }
    METRO_LOADING = null; return ok;
  })();
  return METRO_LOADING;
}
// shop signs: a generic name for the kind of shop (no real shop names), the same for a shop every time
const METRO_SIGNS = {
  restaurant: ['Restaurant', 'Bistro', 'Kitchen', 'Grill House', 'Trattoria', 'Noodle House', 'Thai Kitchen', 'Dumplings', 'Curry House', 'Tapas'],
  cafe: ['Cafe', 'Espresso Bar', 'Coffee House', 'Corner Cafe', 'Brew Bar', 'Roasters', 'Coffee'], coffee: ['Coffee', 'Roasters'],
  fast_food: ['Burgers', 'Fried Chicken', 'Pizza', 'Kebabs', 'Fish & Chips', 'Tacos', 'Sushi', 'Chicken Shop', 'Hot Dogs', 'Noodle Bar'],
  clothes: ['Fashion', 'Boutique', 'Clothing', 'Apparel', 'Menswear', 'Outfitters', 'Denim'], hairdresser: ['Hair Studio', 'Barber', 'Salon', 'Cuts'],
  supermarket: ['Supermarket', 'Grocer', 'Fresh Market', 'Foodstore'], bar: ['Bar', 'Cocktail Bar', 'Wine Bar', 'Small Bar'],
  alcohol: ['Bottle Shop', 'Liquor', 'Cellars'], wine: ['Cellars'], beauty: ['Beauty', 'Nails', 'Day Spa', 'Lashes'], pub: ['Hotel', 'Tavern', 'Pub', 'Brewhouse'],
  fuel: ['Fuel', 'Service Station'], convenience: ['Convenience', 'Corner Store', 'Deli', 'Mini Mart'], bakery: ['Bakery', 'Bakehouse', 'Patisserie'],
  doctors: ['Medical Centre', 'Family Practice', 'Clinic'], pharmacy: ['Pharmacy', 'Chemist'], chemist: ['Chemist'], post_office: ['Post Office'],
  dentist: ['Dental', 'Dentist'], bank: ['Bank', 'Savings Bank', 'Credit Union'], shoes: ['Shoes', 'Footwear', 'Sneakers'], massage: ['Massage'],
  jewelry: ['Jeweller', 'Jewellery'], car: ['Car Sales', 'Motors', 'Auto Centre'], car_repair: ['Auto Repairs', 'Mechanic'], tyres: ['Tyres'],
  bicycle: ['Bike Shop', 'Cycles'], ice_cream: ['Gelato', 'Ice Cream'], mall: ['Shopping Centre', 'Arcade', 'Plaza'], charity: ['Op Shop'],
  gift: ['Gifts'], car_rental: ['Car Hire'], cosmetics: ['Cosmetics'], furniture: ['Furniture', 'Home & Living'], optician: ['Optometrist', 'Eyewear'],
  florist: ['Florist', 'Flowers'], houseware: ['Homewares'], newsagent: ['Newsagency'], books: ['Books', 'Bookshop'], butcher: ['Butcher', 'Quality Meats'],
  department_store: ['Department Store'], hardware: ['Hardware'], doityourself: ['Hardware'], yes: ['Shop'], general: ['General Store'], food: ['Food'],
  tobacco: ['Kiosk'], 'e-cigarette': ['Kiosk'], nightclub: ['Club'], veterinary: ['Vet'], deli: ['Deli'], travel_agency: ['Travel'], mobile_phone: ['Phones']
};
function metroSignName(k, id) {
  const a = METRO_SIGNS[k] || [k.split(';')[0].replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())];
  return a[(id * 7 + 3) % a.length];
}
GAS_BRAND.metro = GAS_BRAND.perth;
SCHOOL_NAMES.metro = SCHOOL_NAMES.perth;
HIDEOUTS.metro = HIDEOUTS.perth.slice();

function metroPreview(canvas) {
  const image = new Image();
  image.onload = () => canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.src = 'data:image/jpeg;base64,' + METRO_THUMB;
}

function metroLayer(scene) {
const T=THREE,C=T.Color,V=T.Vector3,data=METRO_DATA;
const closures=data.closures,closureAssets=data.assets;
for(const s of closures) s.width=Math.max(12,s.width);
const height=terH,cellKey=(x,z)=>Math.floor(x/400)+','+Math.floor(z/400);
const decode=s=>inflateRaw(Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
function inside(x,z,p){
 let yes=false;
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[u,v]=p[j];
  if((b>z)!==(v>z)&&x<a+(u-a)*(z-b)/(v-b)) yes=!yes;
 }
 return yes
}
// Road props are visual only. Collision and the continuous edge remain active
// independently of streaming, quality settings, or approach direction.
const limits=data.boundary.map(([x,z],i)=>{
 const [u,v]=data.boundary[(i+1)%data.boundary.length],dx=u-x,dz=v-z;
 return {x,z,dx,dz,len2:dx*dx+dz*dz}
});
const carRadius=2.62; // circumscribes the 4.70 m x 1.89 m car, including its wheels
const nearbyClosures=new Map(),barrierMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.83});
const closureGrid=new Map();
for(const s of closures){
 for(let i=Math.floor((s.x-18)/400);i<=Math.floor((s.x+18)/400);i++)
 for(let j=Math.floor((s.z-18)/400);j<=Math.floor((s.z+18)/400);j++){
  const k=i+','+j;if(!closureGrid.has(k))closureGrid.set(k,[]);closureGrid.get(k).push(s)
 }
}
function nearLimit(x,z,radius){
 if(!inside(x,z,data.boundary))return true;
 for(const e of limits){
  let a=x-e.x,b=z-e.z,f=clamp((a*e.dx+b*e.dz)/e.len2,0,1);
  a-=f*e.dx;b-=f*e.dz;
  if(a*a+b*b<=radius*radius)return true
 }
 return false
}
function obstruction(x,z,radius){
 const arr=closureGrid.get(cellKey(x,z));if(!arr)return null;
 for(const s of arr){
  let a=x-s.x,b=z-s.z;
  const along=Math.max(0,Math.abs(a*s.dx+b*s.dz)-s.depth/2);
  const across=Math.max(0,Math.abs(a*s.dz-b*s.dx)-s.width/2);
  if(along*along+across*across<=radius*radius)return s
 }
 return null
}
function blockedStep(from,to,drive){
 const dx=to.x-from.x,dz=to.z-from.z,L=Math.hypot(dx,dz);
 // The midpoint test covers each entire substep, even across a concave tip.
 const count=Math.max(1,Math.ceil(L/.35)),r=(drive?carRadius:.27)+L/(2*count);
 for(let i=0;i<count;i++){
  let t=(i+.5)/count,x=from.x+dx*t,z=from.z+dz*t;
  if(obstruction(x,z,r))return 'Road closed · turn back';
  if(nearLimit(x,z,r))return 'Map edge · turn back'
 }
 return ''
}
function modelGeometry(index){
 const a=closureAssets[index];if(a.geometry)return a.geometry;
 const bytes=decode(a.raw),raw=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4),L=raw.length/3;
 let g=new T.BufferGeometry();
 ['position','normal','color'].forEach((name,i)=>g.setAttribute(name,new T.BufferAttribute(raw.subarray(i*L,(i+1)*L),3)));
 a.raw=null;return a.geometry=g
}
function putClosure(s){
 let g=new T.Group();g.position.set(s.x,height(s.x,s.z),s.z);g.rotation.y=Math.atan2(s.dx,s.dz);
 function section(index,x,width){
  const asset=closureAssets[index],o=new T.Mesh(modelGeometry(index),barrierMaterial);
  o.scale.x=width/asset.width;
  o.scale.y=Math.min(1,Math.max(.82,o.scale.x));
  o.position.x=x;o.castShadow=true;o.receiveShadow=true;g.add(o)
 }
 // Wide freeway carriageways have flanking concrete barriers so that the
 // truck keeps its proportions. Keep all models aligned with the local grade.
 if(s.width>11&&s.model>=6){
  const main=closureAssets[s.model].width*1.08,wing=(s.width-main)/2;
  section(s.model,0,main);for(let side of [-1,1])section(1,side*(main+wing)/2,wing)
 }else section(s.model,0,s.width);
 g.updateMatrixWorld(true);
 for(let o of g.children){
  const geo=o.geometry.clone(),pos=geo.attributes.position;
  const pt=new V();
  for(let i=0;i<pos.count;i++){
   pt.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);
   pos.setY(i,pos.getY(i)+(height(pt.x,pt.z)-g.position.y+.025)/o.scale.y)
  }
  geo.computeVertexNormals();o.geometry=geo
 }
 scene.add(g);return g
}
function refreshClosures(x,z){
 for(const s of closures){
  const d=(s.x-x)**2+(s.z-z)**2;
  if(d<530**2&&!nearbyClosures.has(s)){nearbyClosures.set(s,putClosure(s))}
  else if(d>630**2&&nearbyClosures.has(s)){
   const g=nearbyClosures.get(s);scene.remove(g);for(let o of g.children)o.geometry.dispose();nearbyClosures.delete(s)
  }
 }
}

const dummy=new T.Object3D(),cube=new T.BoxGeometry();
const mat=color=>new T.MeshStandardMaterial({color});
const canvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height}).getContext('2d');
const tex=g=>Object.assign(new T.CanvasTexture(g.canvas),{encoding:T.sRGBEncoding,anisotropy:4});
let seed=1;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const pick=a=>a[Math.floor(rand()*a.length)];
const canFurnish=(x,z)=>!maskWater(W.wmask,x,z);
let eco=false;
// Each bay has an independent, reusable sign, recessed glazing and street fixtures.
function category(k){
 return k==='alcohol'?'bottle':/cafe|coffee|bakery|ice_cream|pastry|tea$/.test(k)?'cafe':/restaurant|fast_food|food_court|pizza/.test(k)?'food':/bar$|pub|alcohol|nightclub/.test(k)?'bar':/clothes|boutique|shoes|fashion|tailor|sports|charity|department/.test(k)?'style':/pharmacy|chemist|dentist|veterinary|doctors|optician/.test(k)?'health':/hair|beauty|cosmetic|massage|tattoo/.test(k)?'salon':/supermarket|deli|convenience|fruit|grocer|butcher|seafood/.test(k)?'market':/bank|post_office|travel_agency/.test(k)?'office':/car|fuel|motorcycle|tyres|hardware|bicycle/.test(k)?'garage':/jewel|watch/.test(k)?'luxury':/florist|garden/.test(k)?'flora':/computer|phone|electronic/.test(k)?'tech':'retail'
}
const palette={cafe:['183d38','763827','3a2924','204850'],food:['82352a','153e46','a32e23'],bar:['222b33','42262c'],bottle:['562435','263f38','482833','283847'],style:['222429','efe5d6','433c47'],salon:['c89f93','373640'],health:['097168','175078'],market:['365534','843134'],office:['204260'],garage:['334658','963327'],luxury:['232725'],flora:['3b6447'],tech:['153652'],retail:['20404b','484055','8f4927','1b435f']};
function shopDesign(name,k){
 let cat=category(k),bg=pick(palette[cat]?.length ? palette[cat] : palette.retail),accent='e6bf83';
 return {cat,bg:'#'+bg,accent:'#'+accent,ink:parseInt(bg.slice(0,2),16)*.3+parseInt(bg.slice(2,4),16)*.6+parseInt(bg.slice(4),16)*.1>157?'#20232a':'#fff8ec',name,k}
}
function drawBay(g,design){
 const {cat,bg,accent,ink,name:shopName,k}=design,cafe=cat==='cafe',food=cafe||cat==='food'||cat==='bar',style=cat==='style';
 let name=shopName;const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)},oval=(x,y,w,h,c)=>{g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fillStyle=c;g.fill()};
 const label=(s,x,y,size,color,max,font='Arial',weight=700)=>{g.fillStyle=color;g.textAlign='center';g.font=weight+' '+size+'px '+font;g.fillText(s,x,y,max)};
 const grad=g.createLinearGradient(0,95,0,384);grad.addColorStop(0,'#101b22');grad.addColorStop(.55,food?'#987351':'#a99880');grad.addColorStop(1,'#292725');g.fillStyle=grad;g.fillRect(0,0,768,384);
 let edge=food?'#69462f':'#252b2c';
 for(let j=0;j<12;j++){rect(0,102+j*8,768,1,'#00000025');rect(18+j*64,119,22,4,'#fff2c8')}
 for(let x of [79,229,518,680]){
  if(food){rect(x,95,2,57,'#171512');oval(x,156,18,10,'#241c15');oval(x,161,14,4,'#ffe3a0');let light=g.createRadialGradient(x,165,2,x,165,61);light.addColorStop(0,'#ffcc7377');light.addColorStop(1,'#ffcc7300');g.fillStyle=light;g.fillRect(x-61,104,122,122)}
 }
 function shelf(x,y,n){
  rect(x,y,251,6,edge);
  for(let j=0;j<n;j++){
   let w=242/n,X=x+4+j*w,c=pick(['#b09c70','#d8d4bf','#5d785c','#c76744','#87674f','#f9ded3','#f1ab48']),h=16+rand()*18;
   if(cat==='bar'){rect(X,y-h,w*.62,h,'#293831');rect(X+w*.2,y-h-8,w*.21,8,'#372b20');rect(X,y-h/2,w*.6,h*.32,c)}
   else if(cat==='market'||cat==='flora'){oval(X+9,y-9,10,10,pick(['#778c33','#cb4529','#eba532','#55703d']));oval(X+5,y-19,8,8,c)}
   else if(cafe){oval(X+12,y-9,14,8,'#c27838');oval(X+14,y-13,9,3,'#efba70')}
   else{rect(X,y-h,w-3,h,c);rect(X,y-h+4,w-3,4,'#ffffff83')}
  }
 }
 if(style){
  for(let x of [26,456]){
   rect(x,183,285,4,'#1a1819');for(let j=0;j<12;j++){let X=x+j*22;rect(X+6,185,2,15,'#827b71');rect(X,200,21,86+rand()*14,pick(['#b7aa91','#6e635d','#344446','#393936','#994331','#ecdabe']))}
   for(let X of [x+86,x+208]){oval(X,181,14,20,'#ded2bd');rect(X-7,192,14,18,'#d7c9b3');rect(X-19,261,14,81,'#32333a');rect(X+6,261,14,81,'#32333a');let c=pick(['#ede5dc','#ae643f','#22364a','#c2aa7d']);rect(X-23,204,46,68,c);rect(X-34,205,68,26,c)}
  }
 }else if(food){
  rect(40,179,211,81,'#202827');label(cafe?'COFFEE':cat==='bar'?'ON TAP':'MENU',146,201,15,'#f7e3be',155,'Georgia');
  for(let j=0;j<5;j++){rect(57,211+8*j,80+rand()*50,2,'#ddd6b8');rect(215,211+8*j,18,2,'#ddd6b8')}
  rect(11,292,287,57,'#8b5e40');for(let i=0;i<27;i++)rect(11+i*11,293,2,55,'#553222');rect(8,285,290,8,'#e2c49b');
  rect(88,253,99,32,'#bcc4c1');rect(97,268,79,14,'#222a2c');
  for(let j=0;j<3;j++)shelf(470,238+j*47,cafe?8:15)
 }else if(cat==='salon'||cat==='luxury'||cat==='tech'||cat==='office'){
  for(let X of [86,215,528,671]){
   if(cat==='salon'){oval(X,217,45,62,'#e6c885');oval(X,217,41,58,'#87928f');rect(X-31,270,62,48,'#392c26');rect(X-4,319,8,22,'#999')}
   else{rect(X-52,262,105,60,'#e1d9cd');rect(X-42,218,84,43,cat==='tech'?'#224c66':'#453c38');oval(X,239,11,10,'#c4a779')}
  }
 }else if(cat==='garage'){
  for(let x of [94,220,548,669])for(let y of [227,306]){oval(x,y,39,39,'#17191d');oval(x,y,24,24,'#818988');oval(x,y,12,12,'#393b3d')}
 }else for(let x of [32,474])for(let j=0;j<4;j++)shelf(x,198+j*45,cat==='market'?12:17);
 rect(302,106,154,264,'#17252ccc');rect(311,121,134,12,'#eed6ae');label('OPEN',380,228,14,'#f9edd6',117);

 if(k==='books'||cat==='bottle'){
 for(let x of [35,470])for(let j=0;j<4;j++){
 rect(x,163+47*j,255,43,'#33251d');
 for(let i=0;i<26;i++){let H=21+rand()*19,C=pick(['#ba4b37','#b59973','#3d5558','#d0c59e','#6e773b','#794632']);
 rect(x+10*i,205+47*j,8,-H,C);rect(x+10*i,197+j*47,8,2,'#ebdfc1')}
 }
 }
 if(cat==='tech'){
 for(let [X,Y] of [[21,151],[165,151],[473,151],[610,151]]){
 rect(X,Y,123,79,'#111519');let screen=g.createLinearGradient(X,Y,X+100,Y+60);screen.addColorStop(0,'#472491');screen.addColorStop(.45,'#2383ce');screen.addColorStop(.68,'#e4778d');screen.addColorStop(1,'#eea147');
 g.fillStyle=screen;g.fillRect(X+4,Y+4,115,71);label('4K',X+55,Y+46,23,'white',82)
 }
 }
 for(let X of [24,191,475,682]){
  g.fillStyle='#e9f4fc13';g.beginPath();g.moveTo(X,109);g.lineTo(X+56,109);g.lineTo(X-29,358);g.lineTo(X-91,358);g.fill()
 }
 let glass=g.createLinearGradient(0,100,45,360);glass.addColorStop(0,'#9fd7ea4d');glass.addColorStop(.5,'#55809c24');glass.addColorStop(1,'#17273940');g.fillStyle=glass;g.fillRect(0,98,768,277);
 for(let x of [8,154,300,379,457,608,752]){rect(x,94,8,290,edge);rect(x+7,94,1,290,'#d0d1bf')}
 rect(392,250,4,44,'#d4c2a7');rect(367,250,4,44,'#d4c2a7');
 rect(0,0,768,101,bg);rect(0,93,768,5,accent);
 let textColor=ink;
 if(cat==='health'){rect(35,34,52,16,ink);rect(53,16,16,52,ink)}
 if(cafe){rect(39,34,43,24,ink);oval(61,59,21,8,ink);rect(32,69,58,3,ink);oval(81,44,12,10,ink);oval(83,44,6,6,bg);for(let j=0;j<3;j++)rect(47+j*11,17,3,12,ink)}
 let serif=cafe||cat==='luxury'||style;
 label(name,cafe||cat==='health'?421:384,66,59,textColor,cafe||cat==='health'?615:705,serif?'Georgia':'Arial',serif?500:800);
}
const bayGeo=new T.PlaneGeometry(1,1);
function buildShop(id){
 const s=data.shops[id],[ki,x,z,a,w,h,flag]=s,k=data.kinds[ki],name=metroSignName(k,id),dx=Math.cos(a),dz=Math.sin(a),y=height(x,z);
 seed=id+19;let design=shopDesign(name,k),{cat,bg,accent}=design;
 const group=new T.Group();group.position.set(x,y,z);group.rotation.y=Math.PI-a;
 let g=canvas(eco?384:768,eco?192:384);if(eco)g.scale(.5,.5);drawBay(g,design);
 const texture=tex(g),sign=new T.Mesh(bayGeo,new T.MeshBasicMaterial({map:texture}));sign.scale.set(w,h,1);sign.position.y=h/2-.12;group.add(sign);
 const parts=[];
 function box(X,Y,Z,W,H,D,color,ang=0){
  dummy.position.set(X,Y,Z);dummy.scale.set(W,H,D);dummy.rotation.set(ang,0,0);dummy.updateMatrix();parts.push([dummy.matrix.clone(),new C(color).convertSRGBToLinear()])
 }
 const frame=cat==='cafe'?'#69462f':'#2c3436',gold='#c1a274';
 box(0,h/2-.28,-.2,w+.04,h+.46,.36,frame);
 for(let side of [-1,1]){box(side*w*.49,h/2-.15,.05,.14,h+.16,.3,frame);box(side*w*.105,h*.36,.045,.065,h*.73,.1,frame);box(side*w*.296,.095,.05,w*.38,.4,.22,frame)}
 box(0,h-.09,.1,w+.06,.14,.42,frame);box(0,h*.73-.1,.14,w,.09,.38,accent);
 if(!eco){
  let cafe=['cafe','food','bar'].includes(cat),clear=flag!==2&&canFurnish(x+dz*1.8,z-dx*1.8);
  if(cafe||cat==='market'||cat==='flora'){
   let n=Math.ceil(w/.42);for(let i=0;i<n;i++){let color=i%2?bg:'#f6e7cf',X=-w/2+(i+.5)*w/n;box(X,h*.73-.31,.72,w/n+.004,.08,1.45,color,.26);box(X,h*.73-.59,1.41,w/n,.19,.07,color)}
  }else box(0,h*.73-.16,.47,w,.11,1.03,frame);
  for(let side of [-1,1]){
   let X=side*w*.33;
   if(clear&&cafe&&w>6){
    box(X,.76,1.16,.74,.08,.74,'#b68a59');box(X,.39,1.16,.08,.76,.08,frame);
    for(let j of [-1,1]){let J=X+j*.61;box(J,.45,1.16,.44,.08,.45,bg);box(J+j*.19,.7,1.16,.055,.49,.45,bg);for(let l of [-1,1])box(J,.2,1.16+l*.16,.29,.42,.04,frame)}
    box(X,.87,1.16,.14,.16,.14,'#f1e2ce')
   }else if(clear&&w>5){
    box(X,.27,.55,.49,.6,.49,'#786557');for(let j=0;j<7;j++)box(X+rand()*.42-.21,.6+rand()*.28,.45+rand()*.23,.22,.42+rand()*.39,.19,pick(['#608445','#355f37','#779449']),rand()-.5)
   }
  }
  if(cat==='health'){box(w*.41,h*.68,.65,.13,.54,.18,'#38d177');box(w*.41,h*.68,.65,.13,.18,.54,'#38d177')}
 }
 if(!eco){
 for(let i=-1;i<=1;i++){
 box(i*w*.32,h-.01,.41,.34,.077,.3,'#27282a');box(i*w*.32,h-.063,.41,.28,.03,.2,'#fff0cf')
 }
 for(let side of [-1,1]){
 box(side*w*.30,h*.355,.035,.055,h*.69,.12,frame);
 box(side*w*.033,h*.338,.121,.029,.49,.035,gold)
 }
 }
 const fixture=new T.InstancedMesh(cube,mat(0xffffff),parts.length);parts.forEach(([m,c],j)=>{fixture.setMatrixAt(j,m);fixture.setColorAt(j,c)});fixture.castShadow=true;fixture.receiveShadow=true;group.add(fixture);scene.add(group);
 return {group,dispose(){scene.remove(group);texture.dispose();sign.material.dispose();fixture.material.dispose();fixture.dispose?.()}}
}

const active=new Map(),failed=new Set();
let queue=[],lastX=Infinity,lastZ=Infinity,mode='',before=null;
function stream(x,z){
 const next=settings.potato==='on'?'low':settings.quality;
 if(next!==mode || Math.hypot(x-lastX,z-lastZ)>14){
  lastX=x;lastZ=z;
  refreshClosures(x,z);
  const changed=next!==mode;
  mode=next;eco=mode!=='high';
  const nearby=[],range=eco?95:150;
  if(mode!=='low') data.shops.forEach((s,id)=>{
   const d=(s[1]-x)**2+(s[2]-z)**2;
   if(d<range*range&&!failed.has(id)) nearby.push({d,id});
  });
  queue=nearby.sort((a,b)=>a.d-b.d).slice(0,eco?22:48).map(o=>o.id);
  for(const [id,shop] of active) if(changed||!queue.includes(id)){shop.dispose();active.delete(id)}
  queue=queue.filter(id=>!active.has(id));
 }
 // Never generate a whole shopping street on the same frame.
 for(let n=0;n<2&&queue.length;n++){
  const id=queue.shift();
  try{active.set(id,buildShop(id))}catch(e){failed.add(id);console.warn('Metro shop',id,e)}
 }
}
const actor=()=>G.plane?null:G.onFoot?HERO.p:G.player;
function begin(){
 const p=actor();
 before=p&&!p.rag?{p,x:p.x,z:p.z}:null;
}
function guard(){
 const p=actor();
 if(!before||p!==before.p||p.rag)return;
 const drive=!G.onFoot;
 // Respawn and admin teleport are discontinuities, not driving steps.
 if(Math.hypot(p.x-before.x,p.z-before.z)>60)return;
 if(!blockedStep(before,p,drive))return;
 // A player who spawned too close must still be able to reverse away.
 if(nearLimit(before.x,before.z,drive?carRadius:.27)||obstruction(before.x,before.z,drive?carRadius:.27)){
  if(inside(p.x,p.z,data.boundary))return;
 }
 p.x=before.x;p.z=before.z;
 if(drive){p.vx=p.vz=p.vf=0}
 else{p.sp=0;updateFocus()}
}
function tick(){
 if(G.onFoot)guard();
 const p=PF();if(p)stream(p.x,p.z);
}
function dispose(){
 for(const shop of active.values())shop.dispose();
 cube.dispose();bayGeo.dispose();barrierMaterial.dispose();
 for(const a of closureAssets)if(a.geometry)a.geometry.dispose();
}
const closed=(x,z)=>nearLimit(x,z,5)||!!obstruction(x,z,5);
return {begin,guard,tick,dispose,closed,active,nearbyClosures,blockedStep};
}
// Surveyed X/Z from the Perth extract. Architectural details are illustrative.
// Each site is one indexed colour batch plus any painted signs.
function perthSite(root,name,x,y,z,angle=0){
 const T=THREE,V=T.Vector3,group=new T.Group(),pos=[],norm=[],rgb=[],idx=[];
 group.name=name;group.position.set(x,y,z);group.rotation.y=angle;root.add(group);
 function add(g,col,X=0,Y=0,Z=0,rx=0,ry=0,rz=0){
  if(rx||ry||rz)g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')));
  const p=g.attributes.position,n=g.attributes.normal,c=C(col),k=pos.length/3;
  for(let j=0;j<p.count;j++){pos.push(X+p.getX(j),Y+p.getY(j),Z+p.getZ(j));norm.push(n.getX(j),n.getY(j),n.getZ(j));rgb.push(c.r,c.g,c.b)}
  if(g.index)for(const i of g.index.array)idx.push(k+i);else for(let i=0;i<p.count;i++)idx.push(k+i);
  g.dispose();
 }
 function box(x,y,z,w,h,d,c,a=0,rx=0,rz=0){add(new T.BoxGeometry(w,h,d),c,x,y,z,rx,a,rz)}
 function cyl(x,y,z,r,b,h,c,n=16){add(new T.CylinderGeometry(r,b,h,n),c,x,y,z)}
 function bar(a,b,r,c,n=6){
  const A=new V(...a),B=new V(...b),d=B.clone().sub(A),m=A.lerp(B,.5);
  add(new T.CylinderGeometry(r,r,d.length(),n).applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new V(0,1,0),d.normalize()))),c,m.x,m.y,m.z)
 }
 function face(c,...v){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v.flat(),3));
  const ix=[];for(let i=2;i<v.length;i++)ix.push(0,i-1,i);g.setIndex(ix);g.computeVertexNormals();add(g,c)
 }
 function sign(x,y,z,w,h,a,label,bg,fg,paint){
  const cv=document.createElement('canvas');cv.width=768;cv.height=Math.min(768,Math.max(96,Math.round(768*h/w)));
  const g=cv.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,768,cv.height);
  if(paint)paint(g);else{g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';g.font='bold '+Math.round(cv.height*.62)+'px Arial';g.fillText(label,384,cv.height*.52,724)}
  const map=new T.CanvasTexture(cv);map.encoding=T.sRGBEncoding;map.anisotropy=4;
  const o=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));o.position.set(x,y,z);o.rotation.y=a;group.add(o)
 }
 function finish(){
  const g=new T.BufferGeometry();
  for(const [key,arr] of [['position',pos],['normal',norm],['color',rgb]])g.setAttribute(key,new T.Float32BufferAttribute(arr,3));
  g.setIndex(idx);g.computeBoundingSphere();
  const obj=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:name==='Grow Your Own'?.28:.72,side:T.DoubleSide}));
  obj.receiveShadow=obj.castShadow=true;group.add(obj);group.children.forEach(o=>o.userData.perthSite=true);group.updateMatrixWorld(true);return group
 }
 return {box,cyl,bar,face,sign,add,finish}
}

function perthCactus(root){
 const T=THREE,{add,finish}=perthSite(root,'Grow Your Own',149,terH(149,-48),-48,-.37);
 // Tapered limbs turn into a perforated web. Vary cross sections along each branch.
 const limbs=[[-3.55,-.1,4.3],[-2.75,.48,5.75],[-1.55,-.45,5.2],[-.28,.68,6.5],[.55,-.67,5.65],[1.62,.12,5.15],[2.7,-.42,5.75],[3.42,.48,4.7]];
 function limb(points,radii,col){
  const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),cnt=32,steps=16;
  const g=new T.TubeGeometry(curve,cnt,1,steps,false),p=g.attributes.position;
  for(let i=0;i<=cnt;i++){
   const f=i/cnt*(radii.length-1),k=Math.min(radii.length-2,Math.floor(f)),r=radii[k]+(radii[k+1]-radii[k])*(f-k),v=curve.getPointAt(i/cnt);
   for(let j=0;j<=steps;j++){let t=i*(steps+1)+j;p.setXYZ(t,v.x+(p.getX(t)-v.x)*r,v.y+(p.getY(t)-v.y)*r,v.z+(p.getZ(t)-v.z)*r)}
  }
  g.computeVertexNormals();add(g,col)
 }
 for(let i=0;i<limbs.length;i++){
  const [x,z,h]=limbs[i],c=['#008537','#16aa3d','#008d39','#009632'][i%4];
  limb([[x,-.2,z],[x,.8,z],[x*.97,h*.7,z],[x,h-.27,z]],[.05,.225,.29,.3,.315,.32,.34,.315,.29,.275,.26],c);
  add(new T.SphereGeometry(.26,16,10),c,x,h-.27,z);
  for(let j=1;j<4;j++)add(new T.TorusGeometry([0,.266,.312,.305][j],.009,5,24), '#165733',x*(1-.028*j/3),h*j*.24,z,Math.PI/2+.1*(i%3-1));
  if(!i)continue;
  const [u,v,b]=limbs[i-1],y=Math.min(h,b)-1.1;
  limb([[u,y,v],[(u+x)/2,y-.11,(v+z)/2],[x,y,z]],[.42,.45,.36,.34,.38,.44,.42],c);
  if(i%2||i===4)limb([[u,y-1.32,v],[(u+x)/2,y-1.18,(v+z)/2],[x,y-1.39,z]],[.48,.27,.24,.28,.47],'#019933')
 }
 for(const [x,y,z,d] of [[3.4,.88,.45,.94],[-3.55,2.96,-.1,-.68],[1.6,3.5,.1,.1],[-1.55,3.98,-.45,-.1]]){
  limb([[x,y,z],[x+d*.8,y,z+.42],[x+d,y+.18,z+.7]],[.45,.3,.23,.32,.49,.4,.01],'#28ae32')
 }
 return finish()
}

function perthBoat(root){
 const {box,bar,face,finish}=perthSite(root,'Crawley Edge Boatshed',-2971,1.12,2354,.49);
 const white='#f8f8f0',blue='#507db2',wood='#80634b';
 for(let i=0;i<183;i++)box(0,-.12,-43+i*.2,1.92,.19,.192,i%3?wood:'#91745a');
 for(let s of [-1,1]){
  for(let j=-42;j<-6;j+=3)box(.88*s,-1.05,j,.16,2.5,.16,wood);
  for(let j=-6;j<=6;j+=3)box(3*s,-1.5,j,.34,3.7,.34,'#4d4139');
  box(3.5*s,1.65,0,.14,3.3,13,blue);
  for(let j=0;j<22;j++)box(s*3.58,.06+j*.15,0,.06,.026,13,'#365b85');
  for(let j of [-3.4,2.6]){
   box(s*3.63,1.87,j,.1,1.32,.9,white);box(s*3.7,1.87,j,.06,1.11,.73,'#20384b');
   for(let y of [1.66,2.08])box(s*3.75,y,j,.05,.045,.73,white)
  }
  box(s*1.9,4.04,0,4.14,.16,13.56,white,0,0,-s*.39);
  for(let z=-6.6;z<6.7;z+=.28)bar([0,4.92,z],[3.8*s,3.36,z],.025,'#b3bec6');
  box(0,1.65,s*6.5,7,3.3,.14,blue);face(blue,[-3.5,3.3,s*6.5],[3.5,3.3,s*6.5],[0,4.85,s*6.5]);
  box(s*2.05,1.85,-6.63,1,1.35,.09,white);box(s*2.05,1.85,-6.69,.8,1.15,.06,'#283e51');
  box(s*3.48,1.66,-6.57,.14,3.38,.15,white)
 }
 box(0,1.22,-6.64,1.36,2.44,.14,white);box(0,1.17,-6.73,1.1,2.34,.08,'#446792');box(0,-.06,0,7.3,.2,13.6,wood);
 return finish()
}

function perthMill(root){
 const {box,cyl,sign,finish}=perthSite(root,'Dingo Flour',-9903,terH(-9903,8376),8376,.15);
 const ivory='#edece3',teal='#256274';
 box(1,5,0,31,17,95,ivory);
 for(let z=-40;z<=35;z+=8){
  cyl(-11,9,z,4.4,4.4,23,ivory,22);box(3,18,z,19,9,8,ivory);
  for(let y of [10,15,20])box(-15.36,y,z,.22,2.65,3.5,'#48606a');
  box(-15.7,12,z+3.6,.42,24,.5,teal)
 }
 box(-4,23,0,26,2,89,teal);box(-8,26,0,9,5,90,ivory);box(-8,28.7,0,10,.6,92,teal);
 box(-22,13,27,21,32,28,ivory);box(-22,29,27,22,.65,29,teal);
 box(-12,16,15,10,37,8,ivory);box(-12,34.7,15,11,.65,9,teal);
 for(let i=0;i<27;i++)box(-32.56,12,14+i,.12,28,.12,'#d6d4ce');
 sign(-32.68,15.6,27,22,22,-Math.PI/2,'',ivory,'',g=>{
  g.strokeStyle=g.fillStyle='#92241b';g.lineWidth=12;g.beginPath();g.roundRect(13,13,742,742,65);g.stroke();
  g.font='bold 78px Georgia';g.fillText('DINGO',60,101);g.fillText('FLOUR',60,182);
  g.fill(new Path2D('M72 605 Q129 539 155 448 Q171 356 269 351 L414 301 Q471 277 503 187 L529 93 L560 159 L603 107 L596 184 L625 205 L698 234 L690 262 L602 262 Q533 313 529 424 L507 473 L523 622 L562 645 L560 665 L489 661 L459 499 L437 639 L472 664 L401 661 L389 495 Q311 480 266 517 L222 590 L245 649 L276 671 L211 668 L161 593 L194 481 Q153 616 72 605'));
  g.fillStyle=ivory;g.fillRect(590,206,11,9)
 });
 return finish()
}

function perthPort(root){
 const {box,cyl,bar,face,sign,finish}=perthSite(root,'Patrick North Quay',-10672,0,10142,.868);
 const red='#b62e22',amber='#ec9c26',white='#e6e9df',black='#263544',cols=['#ba4c32','#245b82','#9d372d','#418676','#b0ac91','#335568'];
 box(0,1,-16,427,4,34,'#756f63');
 for(let x=-201;x<210;x+=12)box(x,1,1.2,2,4,.8,black);
 for(let x of [-151,-61,29,119]){
  for(let s of [-1,1]){
   const a=x+s*10;
   for(let z of [-34,-5]){
    box(a,4,z,8,2,3,black);box(a,6,z,8,2.3,3.4,amber);
    bar([a,6,z],[a,48,-19+(z+19)*.48],1.45,red);
    bar([a,8,z],[a,37,-39-z],.49,amber)
   }
   bar([a,20,-31],[a,20,-8],1.2,amber);
   bar([a,46,-14],[a,77,-15],1,red);bar([a,46,-28],[a,77,-15],1,red);
   for(let z of [-62,-44,18,49])bar([a,77,-15],[a,50,z],.21,'#533c36');
   box(a,46,-6,1.4,2,116,red);box(a,50,-6,.8,.8,116,red);
   for(let j=-63;j<50;j+=5)bar([a,46,j],[a,50,j+4.8],.28,red);
   box(a,49,-41,3,4,10,white);box(a,50,50,2.5,3,4,amber)
  }
  box(x,77,-15,22,2,2,red);box(x,50,-51,21,9,17,amber);
  box(x,45,15,22,2,7,amber);
  for(let s of [-1,1])bar([x+6*s,45,15],[x+6*s,33,15],.11,black);
  box(x,33,15,13,1,3,amber);box(x,24,-19,20,2,2,amber);
  sign(x,51,-42.4,18,4,0,'PATRICK',white,red)
 }
 // Hull with flared bow, waterline stripe and a stepped accommodation block aft.
 const rings=[[-143,13],[-124,20],[95,20],[129,13],[152,.4]];
 for(let j=1;j<rings.length;j++){
  const [x,w]=rings[j-1],[u,v]=rings[j];
  for(let s of [-1,1]){
   for(let [lo,hi,c] of [[-3,1.4,red],[1.4,13,black],[13,13.6,white]])
    face(c,[x,lo,26+s*w],[u,lo,26+s*v],[u,hi,26+s*v],[x,hi,26+s*w]);
  }
  face('#67433c',[x,13.5,26+w],[u,13.5,26+v],[u,13.5,26-v],[x,13.5,26-w])
 }
 box(-143,5,26,.4,17,26,black);box(-109,24,26,19,23,34,white);
 for(let j=0;j<6;j++)box(-109,17+j*3.2,26,19.4,1,34.4,'#355262');
 box(-108,36,26,22,3.6,42,white);box(-108,36.5,26,22.3,1.5,42.3,'#34516a');
 cyl(-108,41,26,.45,.67,9,white);box(-129,25,26,7,25,8,red);box(-129,37,26,7.1,3,8.1,black);
 for(let i=0;i<16;i++)for(let j=0;j<11;j++)for(let k=0;k<4+((i*3+j)%3);k++)
  box(-90+i*12.3,14.88+2.65*k,12+j*2.75,12.06,2.56,2.55,cols[(i*7+j*11+k*5)%6]);
 for(let s of [-1,1])sign(-26,7,26+s*20.1,61,8,s<0?Math.PI:0,'INDIAN OCEAN',black,white);
 return finish()
}

function perthArena(root){
 const {box,bar,face,sign,finish}=perthSite(root,'RAC Arena',-562,terH(-562,-439),-439,-.18);
 const white='#f0f1ed',ink='#172239',blue='#094cb3';
 box(0,2,0,112,12,105,'#2b4053');box(0,20,0,98,28,95,ink);
 for(let j=0;j<4;j++)box(-1,34+j*1.46,-1,92-j*11,1.6,85-j*11,'#404752');
 for(let i=0;i<4;i++){
  const a=i*Math.PI/2,co=Math.cos(a),si=Math.sin(a),pt=(x,y,z=58)=>[co*x+si*z,y,co*z-si*x];
  for(let x=-51;x<54;x+=3){
   face(x%2?'#283d53':'#415465',pt(x,0,52),pt(x+3,0,52),pt(x+3,11,52),pt(x,11,52));
   bar(pt(x,0,52),pt(x,12,52),.13,'#acbec5');
   for(const y of [3,6,9])bar(pt(x,y,52),pt(x+3,y,52),.075,'#8997a5')
  }
  for(let k=0;k<5;k++){
   let x=-55+22*k,top=[26,39,31,41,32,36],low=[7,11,5,15,6,10],isBlue=i===1||i===0&&k<2||i===2&&k>2;
   const a=pt(x,low[k],56),b=pt(x+22,low[k+1],56),c=pt(x+22,top[k+1],53),d=pt(x,top[k],53),m=pt(x+(k%2?7:15),18+k%3*4,64);
   face(isBlue?'#103f98':'#dde2e4',a,b,m);face(isBlue?blue:white,b,c,m);face(isBlue?'#133980':'#b7c4ce',c,d,m);face(isBlue?'#1363be':'#edf1ed',d,a,m);
   face(ink,d,c,pt(x+22,31,39),pt(x,31,39));
   for(const [p,q] of [[a,b],[b,c],[c,d],[a,m],[m,c]])bar(p,q,.19,ink);
   const mix=(p,q,t)=>p.map((v,j)=>v+(q[j]-v)*t);
   let v=[mix(d,m,.36),mix(c,m,.38),mix(c,m,.76),mix(d,m,.73)].map(p=>[p[0]+si*.3,p[1],p[2]+co*.3]);
   face('#121d29',...v);for(let l=1;l<6;l++)bar(mix(v[0],v[1],l/6),mix(v[3],v[2],l/6),.08,'#697984');
   bar(pt(x,0,56),m,.49,ink);bar(pt(x+21,0,56),m,.38,ink);
  }
 }
 for(let i=-5;i<=5;i++){let x=i*4-26;bar([x,8,54],[x,6.5,74],.21,blue);bar([x,6.5,74],[x+4,8,54],.14,blue)}
 box(-26,7.34,64,44,.16,20,'#5589ac',0,.075);box(-26,6.45,74,44,.45,.45,blue);
 for(let x of [-46,-26,-6])bar([x,0,71],[x,7,71],.28,blue);
 sign(-33,18,64.3,24,4.8,0,'RAC ARENA','#0c429c','#ffc329');
 return finish()
}

function perthChurch(root,name,x,z,a,L,w,h,style){
 const {box,bar,cyl,face,add,finish}=perthSite(root,name,x,terH(x,z),z,a);
 const mary=style===0,stone=mary?'#e6d7ba':style===1?'#a45038':'#984332',trim=mary?'#fff2d6':'#e8c995',roof=mary?'#8c9390':'#46505c',glass='#23374b';
 const end=L/2,r=w/2;
 function lancet(X,Y,Z,b,H,ang){
  const p=(dx,dy,d=0)=>[X+dx*Math.cos(ang)+d*Math.sin(ang),Y+dy,Z-dx*Math.sin(ang)+d*Math.cos(ang)];
  const pts=[p(-b/2,0),p(-b/2,H*.69),p(-b*.35,H*.86),p(0,H),p(b*.35,H*.86),p(b/2,H*.69),p(b/2,0)];
  face(glass,...pts);
  for(let j=0;j<7;j++)bar(pts[j],pts[(j+1)%7],.13,trim);
  for(let i of [-1,0,1]){
   const u=i*b*.23;bar(p(u,0,.04),p(u,H*.78,.04),.056,trim);
   for(let j of [1,2,3])bar(p(u+.1,H*j*.16,.05),p(u+.1,H*(j*.16+.1),.05),.08,['#387fa1','#db9d47','#982f39'][j-1])
  }
  bar(p(-b/2,H*.64,.04),p(b/2,H*.64,.04),.07,trim)
 }
 box(0,h/2-2,0,L,h+4,w,stone);
 for(let j=1;j<h;j+=.48){
  for(let side of [-1,1])box(0,j,side*(r+.012),L,.023,.02,mary?"#b4aa94":"#bb7962")
 }
 for(let s of [-1,1]){box(0,.12,s*(r+1),L+1,.28,2,trim);box(s*end,.11,0,3,.26,w+2,trim)}box(0,.22,0,L+.9,1.1,w+.9,trim);
 for(const s of [-1,1]){
  const slope=r*.76;
  face(stone,[s*end,h,-r],[s*end,h,r],[s*end,h+slope,0]);
  box(0,h+slope/2,s*r/2,L+1,.54,r*1.31,roof,0,s*.65);
  bar([-end-.22,h,r*s],[-end-.22,h+slope,0],.22,trim);
  box(0,h-.35,s*r,L,.55,.7,trim);
  const count=Math.floor(L/6);
  for(let i=0;i<count;i++){
   const X=(i+.5)*L/count-end;
   box(X-L/count/2,h*.42-1,s*(r+.38),.84,h*.88+2,1.45,stone);
   box(X-L/count/2,h*.85,s*(r+.38),1,.4,1.55,trim);
   cyl(X-L/count/2,h*.92,s*(r+.38),0,.62,2.2,trim,4);
   lancet(X,h*.21,s*(r+.08),3,h*.65,s>0?0:Math.PI)
  }
 }
 for(let j=0;j<4;j++)box(-end-1.2-j*.38,.15-j*.08,0,2.6,.32,11,trim);
 const X=-end-.12;
 for(let i=-1;i<=1;i++)lancet(X,.1,i*3.3,2.65,5.2,-Math.PI/2);
 const rose=h*.72,rad=Math.min(w*.225,rose-5.5);
 if(rad>1){
  add(new THREE.CircleGeometry(rad,32),glass,X,rose,0,0,-Math.PI/2);
  for(let j=0;j<16;j++){
   const p=t=>[X-.16,rose+Math.sin(t*Math.PI/8)*rad,Math.cos(t*Math.PI/8)*rad];
   bar(p(j),p(j+1),.18,trim);bar([X-.18,rose,0],p(j),.064,trim)
  }
 }
 function tower(tx,tz,R,H,spire){
  box(tx,H/2-2,tz,2*R,H+4,2*R,stone);
  for(let y of [h*.48,h,H-6,H-.5])box(tx,y,tz,2*R+.65,.55,2*R+.65,trim);
  for(let j=0;j<4;j++){
   let a=j*Math.PI/2;
   const offset=R+.11;
   for(const side of [-1,1]){
    const wx=tx+Math.sin(a)*offset+side*R*.37*Math.cos(a),wz=tz+Math.cos(a)*offset-side*R*.37*Math.sin(a);
    lancet(wx,8,wz,1.15,4.4,a);
    if(H>25)lancet(wx,H-12.7,wz,1.07,4.5,a);
    box(tx+Math.sin(a)*R*.98+side*R*.82*Math.cos(a),2.6,tz+Math.cos(a)*R*.98-side*R*.82*Math.sin(a),.78,6.5,1.3,trim,a)
   }
   if(j===0||j===3){
    const px=tx+Math.sin(a)*offset,pz=tz+Math.cos(a)*offset;
    lancet(px,.05,pz,3.2,5.6,a);
    box(px,.05+1.74,pz,2.64,3.48,.2,'#57351f',a);
    box(px+Math.sin(a)*.13,1.77,pz+Math.cos(a)*.13,.1,3.54,.07,trim,a)
   }
   for(let f=-2;f<=2;f++){
    const X=tx+Math.sin(a)*R+f*R*.36*Math.cos(a),Z=tz+Math.cos(a)*R-f*R*.36*Math.sin(a);
    box(X,H+.37,Z,.63,.95,.56,trim,a)
   }
   lancet(tx+Math.sin(a)*(R+.1),H-5.4,tz+Math.cos(a)*(R+.1),R,4.2,a);
   let X=tx+(j%2?R:-R),Z=tz+(j<2?R:-R);
   box(X,H/2,Z,.71,H+2,.71,trim);cyl(X,H+2.5,Z,0,.56,3.4,trim,5)
  }
  if(spire)cyl(tx,H+spire/2,tz,.05,R*1.24,spire,roof,8);
  bar([tx,H+spire,tz],[tx,H+spire+2.3,tz],.1,trim);bar([tx-.7,H+spire+1.55,tz],[tx+.7,H+spire+1.55,tz],.09,trim)
 }
 if(mary){
  tower(-end+4,-r,4.1,30,17);tower(-end+4,r,4.1,26,8);
  for(let s of [-1,1]){
   box(4,7,s*(r+3),20,17,6,glass);
   for(let i=-6;i<=14;i+=2)box(i,8,s*(r+6),.36,17,.5,trim);
   box(4,16.5,s*(r+3),21,.5,7,roof)
  }
  cyl(end,7,0,r*.94,r*.94,18,stone);cyl(end,18,0,0,r,5,roof)
 }else if(style===1){
  tower(-end+6,r,4.4,29,0);
  box(8,6,0,10,15,w+11,stone);box(8,14,0,11,.7,w+12,roof);
  for(let s of [-1,1])lancet(8,3,s*(r+5.57),5,9,s>0?0:Math.PI)
 }else tower(end-3,r-1,3.25,21,16);
 return finish()
}

function perthOval(root,S,y){
 const {bar,box,face,sign,finish}=perthSite(root,'Optus Stadium',S.cx,y,S.cz);
 const point=(i,r,h)=>[Math.cos(i*Math.PI/72)*(S.ox+r),h,Math.sin(i*Math.PI/72)*(S.oz+r)];
 for(let j=0;j<144;j++){
  const a=point(j,5,32),b=point(j+1,5,32),c=point(j+1,-39,37),d=point(j,-39,37);
  face(j%3?'#ecebe5':'#cad1d6',a,b,c,d);
  face('#414449',a,b,point(j+1,5,30),point(j,5,30));
  bar(a,d,.22,'#9da4a4');bar(d,c,.4,'#f7f8f7');
  bar(point(j,2,25),point(j+1,2,25),.65,'#ef9b57');
  for(let k=0;k<4;k++){
   let t=j+k/4;
   const bottom=t%36<1.3||t%36>34.7?8:1;
   bar(point(t,3,bottom),point(t+.46,5,31),.35,['#bb7643','#ab5931','#dd9b5e','#87512d'][k],5)
  }
  if(j%3===0){
   bar(point(j,3,25),point(j,-12,36),.48,'#e0e1dc');
   bar(point(j,-12,36),point(j,-37,36),.4,'#dddeda');
   bar(point(j,4,31),point(j+3,3,25),.28,'#b0adb1')
  }
 }
 for(let j=0;j<4;j++){
  const [x,h,z]=point(j*36,6,17);
  sign(x,h,z,34,6,Math.PI/2-j*Math.PI/2,'OPTUS STADIUM','#163849','#44e1df')
 }
 return finish()
}

function perthSites(W){
 const sites=[
  ['Grow Your Own',149,-48,2,1,7,perthCactus],
  ['Crawley Edge Boatshed',-2971,2354,4,6,6,perthBoat],
  ['Dingo Flour',-9903,8376,16,40,31,perthMill],
  ['RAC Arena',-562,-439,51,50,36,perthArena],
  ["St Mary's Cathedral",810,346,29,10,23,null,-.32,59,22,17,0],
  ["St George's Cathedral",304,377,19,7,21,null,-.38,42,15,14,1],
  ['Wesley Church',-119,103,15,6,19,null,-.38,32,13,12,2]
 ];
 for(const [name,x,z,w,d,h,fn,a,L,B,H,k] of sites){
  const ys=terH(x,z);
  if(fn!==perthCactus)W.osmHide.push({x0:x-w,x1:x+w,z0:z-d,z1:z+d});
  if(fn===perthBoat)W.addBox(x-3,z-5,x+3,z+5,6,"b");
  if(!fn){
   for(let u=-w+2;u<=w-2;u+=3){
    const v=z-Math.sin(a)*u,X=x+Math.cos(a)*u;
    W.addBox(X-1.6,v-d,X+1.6,v+d,ys+h,'b')
   }
  }else if(fn!==perthBoat)W.addBox(x-w,z-d,x+w,z+d,ys+h,'b');
 }
 W.post=(W.post||[]).concat([root=>{
  metroPaving(root,145,-41,-.37,20,25,1.25);
  metroPaving(root,-571,-382,-.18,45,10,2.2);
  W.landmarks=sites.map(([n,x,z,w,d,h,fn,...args])=>fn?fn(root):perthChurch(root,n,x,z,...args));
  W.landmarks.push(perthPort(root));
  if(W.stadium)W.landmarks.push(perthOval(root,W.stadium,W.blocks.find(b=>b.type==='stadium').h));
 }])
}

// Stone forecourts conform to the hill, including the slope towards Wellington St.
function metroPaving(root,x,z,angle,w,d,step){
 const {face,finish}=perthSite(root,'Forecourt',x,0,z,angle);
 const tile=(u,v)=>{
  const X=x+Math.cos(angle)*u+Math.sin(angle)*v,Z=z-Math.sin(angle)*u+Math.cos(angle)*v;
  return [u,terH(X,Z)+.068,v]
 };
 const cols=['#aaa69f','#b9b8af','#c1beb5','#aaa9a2','#a8a8a9','#b3b4af'];
 for(let i=0;i<w;i++)for(let j=0;j<d;j++){
  const u=(i-w/2)*step,v=(j-d/2)*step;
  face(cols[(i*17+j*7+(i*j)%11)%6],tile(u,v),tile(u,v+step),tile(u+step,v+step),tile(u+step,v))
 }
 finish()
}

// The railway occupies its own narrower structure between the two road decks.
function narrowsRailway(root){
 const {box,bar,face,finish}=perthSite(root,'Narrows rail span',-1017,0,1045,-.155);
 const h=s=>10.3+.007*s+2.25*Math.sin(Math.PI*s/360);
 for(let s=0;s<360;s+=6){
  const p=(x,y,a=s)=>[x,h(a)+y,a];
  face('#8a8278',p(-4,0),p(4,0),p(4,0,s+6),p(-4,0,s+6));
  for(let side of [-1,1]){
   face('#cdc7be',p(4*side,.45),p(4*side,-1.8),p(4*side,-1.8,s+6),p(4*side,.45,s+6));
   for(let r of [1.3,2.55])bar(p(r*side,.14),p(r*side,.14,s+6),.085,'#434748');
   for(let j=0;j<6;j++)box(side*1.93,h(s+j)+.03,s+j,2.35,.1,.21,'#635c54')
  }
  if(s%36===0){
   bar(p(0,0),p(0,6.8),.1,'#666f70');
   bar(p(-2.4,6.3),p(2.4,6.3),.073,'#5e6364');
   for(let dir of [-1,1])bar(p(dir*2,6.3),p(dir*2,6.3,s+36),.028,'#454544')
  }
 }
 for(let s of [61,133,232,304]){
  box(0,h(s)/2-1,s,5,h(s)-1,2.3,'#c7c8c7');box(0,.5,s,7.4,1.3,4,'#ded9d2')
 }
 finish()
}
// Preserve surveyed node elevations. Blend the incoming and outgoing slopes
// of two-edge joins rather than putting a kink at a bridge bearing.
function metroProfiles(W,D){
 const E=W.edges, N=W.nodes;
 // Survey-specific corrections. The two halves of Queen Victoria St share
 // a narrow abutment. Match their levels before easing the south ramps.
 if(E[65151]?.b===56958 && D.names[E[65151].nm]==='Queen Victoria Street'){
  D.ny[56958]=D.ny[42200]=12.1;D.ny[42195]=11.7;
  D.ey[D.eo[65151]]=D.ey[D.eo[42459]]=13;
 }
 if(E[16245]?.a===17370 && D.names[E[16245].nm]==='Memorial Drive'){
  D.ny[17370]=9.7;D.ny[17371]=8.15;D.ey[D.eo[16244]+1]=11.8
 }
 for(const e of E){
  if(!(e.br||e.cls===5||D.tun[e.id]))continue;
  for(const id of [e.a,e.b]){
   const n=N[id];if(n.edges.length!==2)continue;
   const [p,q]=n.edges.map(i=>E[i]);
   if(Math.min(p.len,q.len)<.5)continue;
   const grade=r=>{
    const d=Math.min(10,r.len);
    return (terEdgeY(r.id,r.a===id?d:r.len-d)-D.ny[id])/d
   };
   const a=grade(p),b=grade(q),s=a*b>=0?0:2*a*b/(b-a);
   for(const [r,k,g] of [[p,s,a],[q,-s,b]]){
    r.ease=r.ease||[0,0];r.ease[r.a===id?0:1]=k-g
   }
  }
 }
}
function metroRoute(r,W){
 if(r.e<0)return "";
 const x=r.ax+r.ux*r.len/2,z=r.az+r.uz*r.len/2,e=W.edges[r.e],n=W.osm.names[e.nm]||'';
 if(r.kind===1){
  if(/Kwinana/.test(n)&&Math.abs(x+1040)<110&&z>1030&&z<1410)return 'Narrows';
  if(/Kwinana/.test(n)&&z>8700&&z<9410)return 'Mount Henry';
  if(/Farmer/.test(n)&&x>2110&&x<2600)return 'Windan';
  if(/Causeway/.test(n)&&x>2150&&x<2780)return 'Causeway';
  if(/Canning Highway/.test(n)&&Math.abs(x+441)<95)return 'Canning';
  if(/Queen Victoria Street/.test(n)&&Math.abs(x+9770)<110)return 'Fremantle Traffic';
  if(/Stirling Highway/.test(n)&&Math.abs(x+9310)<200)return 'Stirling';
  if(/Leach Highway/.test(n)&&Math.abs(x-4130)<160)return 'Shelley';
  if(/Tonkin/.test(n)&&Math.abs(z+2500)<160)return 'Redcliffe';
  return e.wet?'River':'Overpass'
 }
 return e.cls===5&&r.kind===0&&x>-2120&&x<2690&&z>-1850&&z<1810?'Freeway':''
}
// Centreline neighbours at the same elevation suppress rails at merges.
// A continuing tangent is not an intersecting road.
function metroGuard(W,r,px,pz,y){
 const G=TER.G,i=Math.floor((px-G.x0)/G.c),j=Math.floor((pz-G.z0)/G.c),k=j*G.gx+i;
 for(let q=G.start[k];q<G.start[k+1];q++){
  const t=TER.ents[G.list[q]];if(t.e===r.e||t.e<0)continue;
  const x=px-t.ax,z=pz-t.az,d=clamp(x*t.ux+z*t.uz,0,t.len);
  if((x-t.ux*d)**2+(z-t.uz*d)**2>6.47**2)continue;
  const a=W.edges[r.e],b=W.edges[t.e];
  if(Math.abs(r.ux*t.ux+r.uz*t.uz)>.88&&[a.a,a.b].some(n=>W.nodes[n].edges.length===2&&(n===b.a||n===b.b)))continue;
  if(Math.abs(terEdgeY(t.e,d)-y)<3.3)return false
 }
 return true
}

function metroCrossings(W,root){
 metroSigns(W,root);
 narrowsRailway(root);
 for(const d of TER.decks){
  if(!d.route||d.route==='Overpass'||(d.route==='Freeway'&&!d.pts.some(p=>p.side[0]||p.side[1])))continue;
  const pts=d.pts,first=pts[0],end=pts[pts.length-1],L=end.s;
  if(L<4)continue;
  const {bar,face,box,cyl,finish}=perthSite(root,d.route,first.x,0,first.z,Math.atan2(d.ux,d.uz));
  const road=d.route==='Freeway',nar=d.route==='Narrows',classic=['Causeway','Canning'].includes(d.route);
  const concrete=classic?'#d4c5ad':'#c5cacf',steel='#657379';
  const P=(p,x,h)=>[x,p.y+h,p.s];
  for(let j=1;j<pts.length;j++){
   const p=pts[j-1],q=pts[j];
   for(let side=0;side<2;side++){
    // Local +X points to the right of travel, opposite the deck normal.
    const s=side?1:-1,x=s*6.61;
    if(!road){
     let drop=nar?1.95:d.route==='Windan'?1.72:classic?1.32:1.53;
     face(steel,P(p,s*5.8,-1),P(q,s*5.8,-1),P(q,s*5,-drop),P(p,s*5,-drop));
     face(concrete,P(p,s*5,-drop),P(q,s*5,-drop),P(q,0,-drop),P(p,0,-drop))
    }
    if(!(p.side[side]&&q.side[side]))continue;
    if(road){
     for(const [u,v,h,t] of [[5.94,6.08,-.24,.34],[6.08,6.39,.34,.64],[6.39,6.43,.64,1.06],[6.43,6.83,1.06,1.06],[6.83,6.9,1.06,-.28]])
      face(concrete,P(p,u*s,h),P(q,u*s,h),P(q,v*s,t),P(p,v*s,t))
    }else{
     bar(P(p,x,1.18),P(q,x,1.18),.078,classic?'#456460':steel);
     bar(P(p,x,.91),P(p,x,1.2),.057,steel);
     if(classic){
      bar(P(p,x,1.41),P(q,x,1.41),.05,steel);
      box(x,p.y+1,p.s,.26,1,.26,concrete)
     }
     if(d.route==='Fremantle Traffic')bar(P(p,x,1.53),P(q,x,1.53),.115,'#705945');
     if(d.route==='Windan'||d.route==='Mount Henry')bar(P(p,x,-.44),P(q,x,-.44),.23,'#dfd8cd')
    }
    if(j%4===0)box(x-s*.23,p.y+.8,p.s,.14,.13,.17,side?'#ffb543':'#f3ede0');
    if(!road&&side===0&&j%11===5){
     bar(P(p,x,.95),P(p,x,9.7),.087,steel);bar(P(p,x,9.7),P(p,x+2,10.4),.076,steel);
     box(x+2,p.y+10.35,p.s,1.1,.19,.46,'#efecdd')
    }
   }
  }
  finish()
 }
 for(const p of TER.piers){
  if(!p.route||p.route==='Overpass')continue;
  const {box,cyl,finish}=perthSite(root,p.route+' bearing',p.x,p.y1,p.z,Math.atan2(p.ux,p.uz));
  box(0,-.54,0,11.6,1.12,2.65,'#b4b7b6');
  if(p.route==='Narrows'){
   box(0,.43-p.y1,0,11.4,1.4,4.4,'#d9d9cf');
   for(let x of [-4,4])cyl(x,-p.y1/2,0,1.6,.86,p.y1,'#bfc2c2',8)
  }else for(let x of [-3.8,3.8])cyl(x,(p.y0-p.y1)/2,0,1.13,.83,p.y1-p.y0,'#b4b7b6',10);
  finish()
 }
 for(const m of TER.mouths){
  if(!m.metro)continue;
  const {sign,box,face,bar,finish}=perthSite(root,'Northbridge Tunnel',m.x,m.y,m.z,Math.atan2(-m.ux,-m.uz));
  // Funnel the portal into its bore. Several ramp centrelines share this
  // opening, so use the through route for the centre of the lining.
  const first=W.edges[m.e],dir=m.s<.1?1:-1,node=dir>0?first.b:first.a;
  const second=W.nodes[node].edges.map(i=>W.edges[i]).find(e=>e!==first&&W.osm.names[e.nm]==='Graham Farmer Freeway'&&W.osm.tun[e.id]);
  function station(t){
   const use=second&&t>first.len,e=use?second:first;
   const len=use?t-first.len:t,forward=use?e.a===node:dir>0,s=forward?len:e.len-len;
   const a=W.nodes[e.a],b=W.nodes[e.b],x=a.x+(b.x-a.x)*s/e.len-m.x,z=a.z+(b.z-a.z)*s/e.len-m.z;
   const y=terEdgeY(e.id,s)-m.y,u=z*m.ux-x*m.uz,v=-x*m.ux-z*m.uz;
   const half=9.4-2.25*Math.min(1,t/24);
   return (side,h)=>[u+side*half,y+h,v]
  }
  for(let k=0;k<32;k+=2){
   const a=station(k),b=station(k+2);
   face('#53585b',a(-1,6.03),a(1,6.03),b(1,6.03),b(-1,6.03));
   face('#414247',a(-1,-.09),b(-1,-.09),b(1,-.09),a(1,-.09));
   for(const s of [-1,1]){
    face(k%4?'#bdbeba':'#c3c3bd',a(s,-.64),a(s,6.2),b(s,6.2),b(s,-.64));
    bar(a(s,.9),b(s,.9),.065,'#327968')
   }
  }
  box(0,6.89,0,19.2,1.73,1.1,'#ccc4ab');
  sign(0,6.94,.6,10.6,1.42,0,'NORTHBRIDGE TUNNEL','#175f50','#ffffff');
  for(let s of [-1,1])box(9.4*s,3,.12,.4,6,.92,'#e3d9c1');
  finish()
 }
}


// Carve only terrain fragments which would penetrate the bores. A top
// surface above the roof is retained for the streets of Northbridge.
function metroBores(){
 const w=1700,h=900,data=new Uint8Array(w*h);
 for(const t of TER.tubes){
  const e=TER.E[t.e],a=TER.N[e.a],b=TER.N[e.b];
  if(e.cls!==5||a.x< -470||a.x>1150||a.z< -1020||a.z> -210)continue;
  const ux=(b.x-a.x)/e.len,uz=(b.z-a.z)/e.len;
  for(let s=t.s0-1;s<t.s1+1;s+=.5){
   const y=terEdgeY(t.e,s);
   for(let d=-9.65;d<=9.65;d+=.5){
    const x=Math.floor(500+a.x+ux*s-uz*d),z=Math.floor(1050+a.z+uz*s+ux*d);
    if(x>=0&&x<w&&z>=0&&z<h)data[z*w+x]=Math.round((y+16)*5)
   }
  }
 }
 const tex=new THREE.DataTexture(data,w,h,THREE.LuminanceFormat);
 tex.minFilter=tex.magFilter=THREE.NearestFilter;tex.needsUpdate=true;return tex
}
const metroCutShader=`{
 vec2 uvBore=(vTerW.xz+vec2(500.,1050.))/vec2(1700.,900.);
 if(all(greaterThanEqual(uvBore,vec2(0.)))&&all(lessThan(uvBore,vec2(1.)))){
  float bed=texture2D(uBore,uvBore).r*51.-16.;
  if(bed> -15. && vTerW.y<bed+6.56 && vTerW.y>bed-.14) discard;
 }
}`;

// Follow the on-ramps back to their sign positions using mapped lane direction.
function metroSigns(W,root){
 for(const i of [34496,65181,47877,28687]){
  const e=W.edges[i];if(!e||e.cls!==5)continue;
  const a=W.nodes[e.a],b=W.nodes[e.b],u=(b.x-a.x)/e.len,v=(b.z-a.z)/e.len;
  const s=e.len*.28,x=a.x+u*s,z=a.z+v*s;
  const {box,sign,finish}=perthSite(root,'Route 8',x,terEdgeY(i,s),z,Math.atan2(-u,-v));
  box(-6.6,3.95,0,.25,8,.25,'#848888');box(0,7.7,0,13.6,.29,.4,'#848888');
  box(0,7.5,.23,11.5,2.35,.18,'#d4ddd9');
  sign(0,7.96,.35,11.24,1.17,0,'8    Graham Farmer Fwy','#086244','#ffffff');
  sign(0,6.97,.35,11.24,.85,0,x<0?'Northbridge Tunnel     ↑     East Perth':'Northbridge Tunnel     ↑     West Perth','#086244','#ffffff');finish()
 }
}
function metroJetty(x,z){
 const u=x+2971,v=z-2354,s=u*.47063+v*.88233;
 return s>=-43&&s<=-6&&Math.abs(u*.88233-v*.47063)<.99
}
