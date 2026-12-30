{
// ---------- βασικά ----------
const ST = [{k:'ab',n:'ΑΒ',c:'var(--ab)'},{k:'mymarket',n:'My Market',c:'var(--mm)'},{k:'lidl',n:'Lidl',c:'var(--li)'},{k:'masoutis',n:'Μασούτης',c:'var(--ms)'},{k:'sk',n:'Σκλαβενίτης',c:'var(--sk)'}];
const ONLINE = ['ab','mymarket','lidl','masoutis'];
const PER = {kg:'€/κιλό',lt:'€/λίτρο','τεμ':'€/τεμ.',wash:'€/μεζούρα',roll:'€/ρολό'};
const QU = {kg:'κιλά',lt:'λίτρα','τεμ':'τεμ.',wash:'μεζούρες',roll:'ρολά'};
const QTY = {kg:'κιλά',lt:'λίτρα','τεμ':'τεμ.',wash:'μεζ.',roll:'ρολά'}, QTY1 = {kg:'κιλό',lt:'λίτρο'};
const STEP = {kg:.5,lt:1,'τεμ':1,wash:10,roll:4};
const DATA_URL = (window.KALATHI_DATA_URL||'').includes('__') ? '' : window.KALATHI_DATA_URL;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur = v => v.toLocaleString('el-GR',{minimumFractionDigits:2,maximumFractionDigits:v<.1?3:2})+' €';
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ς/g,'σ');
const num = s => { s = String(s).trim(); return s.includes(',') ? parseFloat(s.replace(/\./g,'').replace(',','.')) : parseFloat(s); };
const load = (k,d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch(e) { return d; } };
const save = (k,v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e) {} };
const $ = id => document.getElementById(id);
const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const Runner = isNative && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin('BackgroundRunner') : null;
const Scanner = isNative && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin('BarcodeScanner') : null;

let data = null, hist = null;
let S = {
  list: load('k-list', {}), fav: load('k-fav', []), cart: load('k-cart', {}), sk: load('k-sk', {}),
  targets: load('k-targets', {}), custom: load('k-custom', []), shop: load('k-shop', 'all'),
  shelf: load('k-shelf', []), place: load('k-place', ''),
};
let view = 'all', nav = {main: null, sub: null}, query = '', openAlert = null, openCard = null, draft = null, scan = null, live = null, liveT = null;
const persist = () => { for (const k of ['list','fav','cart','sk','targets','custom','shop','shelf','place']) save('k-'+k, S[k]); };

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------- δεδομένα ----------
async function getJSON(name) {
  if (DATA_URL) {
    try {
      const r = await fetch(DATA_URL + name + '?t=' + Date.now());
      if (r.ok) { const j = await r.json(); save('k-cache-'+name, j); return j; }
    } catch(e) {}
  }
  const c = load('k-cache-'+name, null);
  if (c) return c;
  const r = await fetch('data/' + name);
  return r.json();
}

const allItems = () => data.items.concat(S.custom);
const itemById = id => allItems().find(i => i.id === id);

function best(it, s) {
  const o = it.offers && it.offers[s];
  if (o && o.length) return o[0];
  if (s === 'sk') { const v = num(S.sk[it.id] ?? ''); return v > 0 ? {cmp:v, name:'Τιμή που έβαλες', manual:true} : null; }
  return null;
}
function winner(it, stores) {
  let w = null;
  for (const s of stores || ST.map(x => x.k)) { const b = best(it, s); if (b && (!w || b.cmp < w.cmp)) w = {s, cmp:b.cmp, o:b}; }
  return w;
}

// ---------- ιστορικό ----------
function series(id, s) { return hist && hist.items[id] && hist.items[id][s] || null; }
function bestSeries(id) {
  if (!hist || !hist.items[id]) return null;
  return hist.dates.map((_, i) => { let m = null; for (const s of ONLINE) { const v = (series(id, s) || [])[i]; if (v != null && (m == null || v < m)) m = v; } return m; });
}
function change(arr, days = 7) {
  if (!arr) return null;
  const last = arr.length - 1; if (last < 1 || arr[last] == null) return null;
  let j = Math.max(0, last - days); while (j < last && arr[j] == null) j++;
  if (j >= last || !arr[j]) return null;
  return {from: arr[j], to: arr[last], pct: (arr[last] - arr[j]) / arr[j] * 100, days: last - j};
}
function spark(arr) {
  const pts = (arr || []).map((v, i) => [i, v]).filter(p => p[1] != null);
  if (pts.length < 2) return '<p class="note">Το ιστορικό γεμίζει μέρα με τη μέρα.</p>';
  const W = 300, H = 56, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys) || 1;
  const X = x => 4 + (x - x0) / ((x1 - x0) || 1) * (W - 8), Y = y => H - 6 - (y - y0) / ((y1 - y0) || 1) * (H - 16);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Πορεία φθηνότερης τιμής"><path d="${d}" fill="none" stroke="var(--top)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><p class="note">Φθηνότερη τιμή: από ${eur(ys[0])} σε ${eur(ys[ys.length-1])} (${hist.dates[x0]} → ${hist.dates[x1]})</p>`;
}

// ---------- κατηγορίες ----------
// Κατηγορία > υποκατηγορία, όπως στο posokanei. ids: τα προϊόντα από το scraper/items.py.
// Νέο προϊόν που δεν είναι εδώ μπαίνει με βάση το cat του (CAT_MAIN), οπότε δεν χάνεται.
const TREE = [
  {n:'Τρόφιμα', i:'🛒', subs:[
    {n:'Φρούτα', i:'🍎', ids:'bananas apples oranges lemons pears mandarins'},
    {n:'Λαχανικά', i:'🥕', ids:'tomatoes potatoes onions cucumber carrots peppers zucchini lettuce'},
    {n:'Γάλα, γιαούρτι & αυγά', i:'🥛', ids:'milk milk_lt milk_uht evap yog butter eggs'},
    {n:'Τυριά', i:'🧀', ids:'feta gouda kasseri graviera kefalotyri'},
    {n:'Κρέας & κοτόπουλο', i:'🥩', ids:'chicken chick_fil mince pork'},
    {n:'Αλλαντικά', i:'🥓', ids:'ham zampon parizaki bacon'},
    {n:'Ζυμαρικά, ρύζι & όσπρια', i:'🍝', ids:'spag pasta rice rice2 lentils beans'},
    {n:'Βασικά μαγειρικής', i:'🧂', ids:'flour sugar oliveoil sunoil salt'},
    {n:'Κονσέρβες', i:'🥫', ids:'tuna tomato'},
    {n:'Ψωμί, πρωινό & σνακ', i:'🍞', ids:'toast cereal honey choco biscuits'},
  ]},
  {n:'Ποτά', i:'🥤', subs:[
    {n:'Νερό, χυμοί & αναψυκτικά', i:'🥤', ids:'water juice cola'},
    {n:'Καφές', i:'☕', ids:'coffee frappe filter'},
    {n:'Μπύρες', i:'🍺', ids:'beer'},
  ]},
  {n:'Καθαριότητα', i:'🧽', subs:[
    {n:'Χαρτικά', i:'🧻', ids:'toilet kitchen'},
    {n:'Πλύσιμο ρούχων', i:'🧺', ids:'laundry softener'},
    {n:'Κουζίνα & σπίτι', i:'🧽', ids:'dish bleach trash'},
  ]},
  {n:'Προσωπική φροντίδα', i:'🧴', subs:[
    {n:'Στόμα & μαλλιά', i:'🧴', ids:'toothpaste shampoo'},
  ]},
];
const CAT_MAIN = {'Ποτά':'Ποτά', 'Σπίτι':'Καθαριότητα', 'Δικά μου':'Δικά μου'};
const PLACE = {};
for (const m of TREE) for (const s of m.subs) for (const id of s.ids.split(' ')) PLACE[id] = {main:m.n, sub:s.n};
const placeOf = it => PLACE[it.id] || {main: CAT_MAIN[it.cat] || 'Τρόφιμα', sub: it.cat};
const matches = (it, qn) => { const p = placeOf(it); return norm([it.name, it.cat, p.main, p.sub].join(' ')).includes(qn); };
const SPLIT = 10;   // κατηγορία με περισσότερα προϊόντα ανοίγει πρώτα υποκατηγορίες
// κατηγορίες που έχουν προϊόντα, με τη σειρά του TREE: [{n, i, items, subs:[{n, i, items}]}]
function catalog() {
  const mains = TREE.map(m => ({n:m.n, i:m.i, items:[], subs:m.subs.map(s => ({n:s.n, i:s.i, items:[]}))}));
  for (const it of allItems()) {
    const p = placeOf(it);
    let m = mains.find(x => x.n === p.main); if (!m) mains.push(m = {n:p.main, i:'📌', items:[], subs:[]});
    let s = m.subs.find(x => x.n === p.sub); if (!s) m.subs.push(s = {n:p.sub, i:'📦', items:[]});
    m.items.push(it); s.items.push(it);
  }
  for (const m of mains) m.subs = m.subs.filter(s => s.items.length);
  return mains.filter(m => m.items.length);
}

// ---------- σύνολα ----------
function shopStores() { return S.shop === 'all' ? ST.map(s => s.k) : [S.shop]; }
function totals() {
  const items = allItems().filter(i => S.list[i.id] > 0);
  const t = {}; for (const s of ST) t[s.k] = {sum:0, miss:0};
  let split = 0; const by = {};
  for (const it of items) {
    const q = S.list[it.id];
    for (const s of ST) { const b = best(it, s.k); if (b) t[s.k].sum += b.cmp * q; else t[s.k].miss++; }
    const w = winner(it); if (w) { split += w.cmp * q; (by[w.s] = by[w.s] || []).push(it.name); }
  }
  return {t, n: items.length, split, by};
}
function renderSum() {
  const {t, n, split, by} = totals();
  $('cnt').textContent = n; $('cnt').hidden = !n;
  $('sumwrap').classList.toggle('hide', !n || view !== 'list');
  if (!n || view !== 'list') return;
  const full = ST.filter(s => t[s.k].miss === 0), max = Math.max(...ST.map(s => t[s.k].sum), .01);
  const bk = full.length ? full.reduce((a, b) => t[a.k].sum <= t[b.k].sum ? a : b) : null;
  const one = S.shop !== 'all' && ST.find(s => s.k === S.shop), missing = k => t[k].miss ? `Δεν έχει τιμή για ${count(t[k].miss)}.` : 'Έχει τιμή για όλα.';
  if (one) { $('sumbig').innerHTML = `${one.n}: <b>${eur(t[one.k].sum)}</b>`; $('sumsub').textContent = missing(one.k); }
  else if (bk) {
    $('sumbig').innerHTML = `Φθηνότερα όλα μαζί: <b>${bk.n} ${eur(t[bk.k].sum)}</b>`;
    $('sumsub').textContent = split < t[bk.k].sum - .005 ? `Αν τα μοιράσεις σε περισσότερα καταστήματα: ${eur(split)}.` : '';
  } else {
    const none = allItems().filter(i => S.list[i.id] > 0 && !winner(i)).length;
    $('sumbig').innerHTML = `Μοιρασμένα στα φθηνότερα: <b>${eur(split)}</b>`;
    $('sumsub').textContent = 'Κανένα κατάστημα δεν έχει τιμή για όλα.' + (none ? ` Για ${count(none)} δεν υπάρχει τιμή πουθενά.` : '');
  }
  $('bars').innerHTML = ST.map(s => { const x = t[s.k], has = x.sum > 0;
    return `<div class="bar${s === bk ? ' best' : ''}"><span><span class="dot" style="background:${s.c}"></span>${s.n}</span><div class="t"><div class="f" style="width:${has ? (x.sum / max * 100).toFixed(1) : 0}%;background:${s.c};opacity:${x.miss ? .35 : 1}"></div></div><b>${has ? eur(x.sum) : '—'}${x.miss ? `<small>λείπουν ${x.miss}</small>` : ''}</b></div>`; }).join('');
  $('sumnote').textContent = ST.some(s => t[s.k].miss) ? 'Όπου λείπουν προϊόντα, το σύνολο είναι μόνο για όσα έχει.' : '';
  $('plan').innerHTML = `<h3>Πού είναι φθηνότερο το καθένα</h3><ul>${ST.filter(s => by[s.k]).map(s => `<li><b>${s.n}</b>: ${by[s.k].map(esc).join(', ')}</li>`).join('')}</ul>`;
}

// ---------- κάρτα προϊόντος ----------
const soonLine = (it, s, u) => { const o = it.soon && it.soon[s] && it.soon[s][0]; return o ? `<br><span class="sn">Από ${esc(o.from)}: <a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.name)}</a> ${eur(o.price)}${o.cmp && o.cmp !== o.price ? ' (' + eur(o.cmp) + u.slice(1) + ')' : ''}${promoTag(o)}</span>` : ''; };
const promoTag = b => b.promo ? ` <span class="pr">${b.promo.pct ? '−' + b.promo.pct + '%' : 'Προσφορά'}${b.promo.until ? ' έως ' + esc(b.promo.until) : ''}</span>` : '';
const plusLine = (b, u) => b.plus ? `<br><span class="lp">Lidl Plus: ${eur(b.plus.price)}${b.plus.cmp ? ' (' + eur(b.plus.cmp) + u.slice(1) + ')' : ''}${b.plus.limit ? ' · ' + esc(b.plus.limit.toLowerCase()) : ''}${b.plus.until ? ' · έως ' + esc(b.plus.until) : ''}</span>` : '';
function card(it) {
  const q = S.list[it.id] || 0, inList = view === 'list', stores = inList ? shopStores() : ST.map(s => s.k);
  const w = winner(it, stores), u = PER[it.per] || '€', done = inList && S.cart[it.id], open = openCard === it.id || openAlert === it.id;
  const ws = w && ST.find(s => s.k === w.s);
  const head = `<button class="n" data-open="${esc(it.id)}" aria-expanded="${open}"><span>${!inList && S.fav.includes(it.id) ? '<span class="st">★</span> ' : ''}${esc(it.name)}</span>
    <small>${w ? `<span class="dot" style="background:${ws.c}"></span>${ws.n} <span class="nw"><b>${eur(w.cmp)}</b>${u.slice(1)}</span>${w.o.promo ? ` <span class="pr">${w.o.promo.pct ? '−' + w.o.promo.pct + '%' : 'Προσφορά'}</span>` : ''}` : 'Δεν βρέθηκε τιμή'}</small></button>`;
  const top = `<div class="hd">${inList ? `<button class="chk" data-cart="${esc(it.id)}" aria-pressed="${!!done}" aria-label="Στο καλάθι: ${esc(it.name)}">✓</button>` : ''}${head}
    <div class="qty">${q ? `<button data-d="-1" data-id="${esc(it.id)}" aria-label="Λιγότερο">−</button><span>${String(q).replace('.', ',')}<small>${q === 1 && QTY1[it.per] || QTY[it.per]}</small></span>` : ''}<button data-d="1" data-id="${esc(it.id)}" class="${q ? '' : 'add'}" aria-label="Πρόσθεσε στη λίστα">+</button></div></div>`;
  const cls = `it${q && !inList ? ' on' : ''}${done ? ' done' : ''}`;
  if (!open) return `<article class="${cls}">${top}</article>`;
  const rows = ST.filter(s => stores.includes(s.k)).map(s => {
    const win = w && w.s === s.k ? ' win' : '';
    if (s.k === 'sk' && !(it.offers && it.offers.sk && it.offers.sk.length)) return `<div class="o${win}"><span class="s" style="color:${s.c}">${s.n}</span><span class="p">Γράψε την τιμή (${u})</span><span class="v"><input inputmode="decimal" data-sk="${esc(it.id)}" value="${esc(S.sk[it.id] ?? '')}" aria-label="Τιμή Σκλαβενίτη"></span></div>`;
    const b = best(it, s.k), sn = soonLine(it, s.k, u);
    if (!b) return `<div class="o"><span class="s" style="color:${s.c}">${s.n}</span><span class="p no">Δεν βρέθηκε online${sn}</span><span class="v no">—</span></div>`;
    return `<div class="o${win}"><span class="s" style="color:${s.c}">${s.n}</span><span class="p"><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.name)}</a> · ${eur(b.price)}${promoTag(b)}${b.stale ? ' · παλιά τιμή' : ''}${plusLine(b, u)}${sn}</span><span class="v">${eur(b.cmp)}</span></div>`;
  }).join('');
  const ch = change(bestSeries(it.id));
  const trend = ch && Math.abs(ch.pct) >= 1 ? `<div class="trend">Σε ${ch.days} ${ch.days === 1 ? 'μέρα' : 'μέρες'}: <span class="${ch.pct > 0 ? 'up' : 'down'}">${ch.pct > 0 ? '▲' : '▼'} ${Math.abs(ch.pct).toFixed(0)}%</span> (${eur(ch.from)} → ${eur(ch.to)})</div>` : '';
  const tg = S.targets[it.id];
  const alert = openAlert === it.id
    ? `<div class="al"><span>Ειδοποίησέ με κάτω από</span><input inputmode="decimal" id="tgt" value="${esc(tg ?? '')}" placeholder="${w ? w.cmp.toFixed(2).replace('.', ',') : ''}"> <span>${u}</span><button class="btn pri" data-tsave="${esc(it.id)}">OK</button>${tg ? `<button class="btn" data-tdel="${esc(it.id)}">Σβήσε</button>` : ''}</div>`
    : tg ? `<div class="al">🔔 Ειδοποίηση κάτω από ${esc(String(tg).replace('.', ','))} ${u}${w && w.cmp <= num(tg) ? ' · <b class="down">Τώρα είναι ' + eur(w.cmp) + '!</b>' : ''}</div>` : '';
  const alts = ONLINE.concat('sk').filter(s => it.offers && it.offers[s] && it.offers[s].length > 1).map(s => `<li><b>${ST.find(x => x.k === s).n}</b>: ${it.offers[s].slice(1).map(o => `${esc(o.name)} (${eur(o.cmp)})`).join('; ')}</li>`).join('');
  const isCustom = it.id.startsWith('c_');
  return `<article class="${cls}">${top}
    <div class="acts"><button class="btn" data-fav="${esc(it.id)}" aria-pressed="${S.fav.includes(it.id)}">${S.fav.includes(it.id) ? '★ Στα συχνά' : '☆ Βάλ’ το στα συχνά'}</button><button class="btn" data-alert="${esc(it.id)}">🔔 Ειδοποίηση τιμής</button></div>
    ${trend}${rows}${alert}
    <details class="more"><summary>Ιστορικό${alts ? ' και άλλες επιλογές' : ''}</summary>${isCustom ? '<p class="note">Για δικά σου προϊόντα δεν κρατιέται ιστορικό.</p>' : spark(bestSeries(it.id))}${alts ? `<ul>${alts}</ul>` : ''}${isCustom ? `<p><button class="btn" data-cdel="${esc(it.id)}">Διαγραφή προϊόντος</button></p>` : ''}</details></article>`;
}

// ---------- προβολές ----------
const favFirst = items => [...items].sort((a, b) => S.fav.includes(b.id) - S.fav.includes(a.id));
const count = n => n + (n === 1 ? ' προϊόν' : ' προϊόντα');
const tile = (x, attrs) => `<button class="tile" ${attrs}><span class="em" aria-hidden="true">${x.i}</span><b>${esc(x.n)}</b><small>${count(x.items.length)}</small></button>`;
const crumb = (title, up) => `<div class="crumb"><button class="btn" id="up" aria-label="Πίσω: ${esc(up)}">‹</button><h2>${esc(title)}</h2></div>`;
// αρχική (πλακίδια) > κατηγορία > υποκατηγορία
function browse() {
  const cats = catalog(), m = cats.find(x => x.n === nav.main), s = m && m.subs.find(x => x.n === nav.sub);
  if (!m) {
    const fav = allItems().filter(i => S.fav.includes(i.id));
    return `<div class="tiles">${cats.map(x => tile(x, `data-main="${esc(x.n)}"`)).join('')}</div>`
      + '<button class="btn wide" id="newitem">+ Νέο προϊόν</button>'
      + (fav.length ? '<div class="h2row"><h2>★ Συχνά</h2><button class="btn" id="favadd">Όλα στη λίστα</button></div>' + fav.map(card).join('')
        : '<p class="note">Πάτα ένα προϊόν και μετά «Βάλ’ το στα συχνά», για να το βρίσκεις εδώ.</p>');
  }
  if (s) return crumb(s.n, m.n)
    + `<div class="chips" role="group" aria-label="Υποκατηγορίες">${m.subs.map(x => `<button data-sub="${esc(x.n)}" aria-pressed="${x === s}">${x.i} ${esc(x.n)}</button>`).join('')}</div>`
    + favFirst(s.items).map(card).join('');
  if (m.items.length > SPLIT && m.subs.length > 1) return crumb(m.n, 'Κατηγορίες')
    + `<div class="tiles">${m.subs.map(x => tile(x, `data-sub="${esc(x.n)}"`)).join('')}</div>`;
  return crumb(m.n, 'Κατηγορίες') + m.subs.map(x => (m.subs.length > 1 ? `<h3 class="subh">${x.i} ${esc(x.n)}</h3>` : '') + favFirst(x.items).map(card).join('')).join('');
}
// Κάθε άνοιγμα κατηγορίας μπαίνει στο ιστορικό, ώστε το «πίσω» του κινητού να ανεβαίνει ένα επίπεδο.
const navState = (d, y = 0) => ({view, main: nav.main, sub: nav.sub, d, y});
const depth = () => (history.state && history.state.d) || 0;
function go(main, sub, replace) {
  if (!replace) history.replaceState(navState(depth(), scrollY), '');
  nav = {main, sub}; openAlert = openCard = null;
  if (replace) history.replaceState(navState(depth()), ''); else history.pushState(navState(depth() + 1), '');
  render(); scrollTo(0, 0);
  const on = document.querySelector('#out .chips [aria-pressed=true]'); if (on) on.scrollIntoView({block: 'nearest', inline: 'center'});
}
// Η φόρμα «Νέο προϊόν» ανοίγει πάνω από τα προϊόντα, ώστε το «πίσω» να γυρίζει εκεί.
function openMine() {
  history.replaceState(navState(depth(), scrollY), '');
  view = 'mine'; query = ''; live = null; openAlert = openCard = null;
  history.pushState(navState(depth() + 1), ''); render(); scrollTo(0, 0);
}
window.addEventListener('popstate', e => {
  if (camOn) closeCamera();
  const st = e.state || {};
  view = st.view || 'all'; nav = {main: st.main || null, sub: st.sub || null};
  query = ''; live = null; openAlert = openCard = null;
  if (data) { render(); scrollTo(0, st.y || 0); }
});

function group(items) {
  const fi = items.filter(i => S.fav.includes(i.id)), rest = items.filter(i => !S.fav.includes(i.id));
  const cats = catalog().flatMap(m => m.subs).map(s => ({n: s.n, items: s.items.filter(i => rest.includes(i))})).filter(s => s.items.length);
  return (fi.length ? '<h2>★ Συχνά</h2>' + fi.map(card).join('') : '') + cats.map(c => `<h2>${esc(c.n)}</h2>` + c.items.map(card).join('')).join('');
}

function render() {
  for (const b of document.querySelectorAll('.tabs button')) { if (b.dataset.v === (view === 'mine' ? 'all' : view)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  const qn = norm(query.trim());
  const tools = $('tools'), out = $('out');
  renderAlerts();
  if (view === 'all') {
    tools.innerHTML = `<input class="search" id="q" type="search" placeholder="Αναζήτηση προϊόντος…" value="${esc(query)}" aria-label="Αναζήτηση">`;
    const items = allItems().filter(i => matches(i, qn)), qt = query.trim();
    // το κουμπί/αποτελέσματα των καταστημάτων πάνω από τη λίστα, για να φαίνονται χωρίς κύλιση
    if (!qn) out.innerHTML = browse();
    else out.innerHTML = (live && live.q === qt ? liveView() : qt.length >= 3 ? `<div class="row"><button class="btn pri" id="livego">Ψάξε «${esc(qt)}» σε όλα τα καταστήματα</button></div>` : '')
      + (items.length ? (live && live.q === qt ? '<h2>Στα βασικά προϊόντα</h2>' : '') + group(items) : live ? '' : '<p class="empty">Δεν βρέθηκε προϊόν.</p>')
      + '<button class="btn wide" id="newitem">+ Νέο προϊόν</button>';
  } else if (view === 'list') {
    const items = allItems().filter(i => S.list[i.id] > 0);
    tools.innerHTML = !items.length ? '' : `<h2>Πού ψωνίζεις;</h2><div class="chips" role="group" aria-label="Πού ψωνίζεις">${[{k:'all',n:'Παντού'}].concat(ST).map(s => `<button data-shop="${s.k}" aria-pressed="${S.shop === s.k}">${s.n}</button>`).join('')}</div>`
      + `<p class="note">Πάτα ✓ όταν το βάζεις στο καλάθι: ${items.filter(i => S.cart[i.id]).length} από ${items.length}.</p>`;
    if (!items.length) { out.innerHTML = '<div class="empty"><p>Η λίστα είναι άδεια. Πάτα + σε ένα προϊόν για να μπει εδώ.</p><button class="btn pri" data-v="all">Διάλεξε προϊόντα</button></div>'; }
    else {
      const todo = items.filter(i => !S.cart[i.id]), done = items.filter(i => S.cart[i.id]);
      out.innerHTML = todo.map(card).join('') + (done.length ? '<h2>Στο καλάθι</h2>' + done.map(card).join('') : '')
        + `<div class="row"><button class="btn" id="newshop">Ξετσέκαρε όλα</button><button class="btn" id="clear">Άδειασε τη λίστα</button></div>`;
    }
  } else if (view === 'changes') {
    tools.innerHTML = ''; out.innerHTML = changesView();
  } else if (view === 'mine') {
    tools.innerHTML = ''; out.innerHTML = mineView();
  } else if (view === 'scan') {
    tools.innerHTML = ''; out.innerHTML = scanView();
  }
  renderSum();
}

function renderAlerts() {
  const hits = Object.keys(S.targets).map(id => { const it = itemById(id), w = it && winner(it, ONLINE); return it && w && w.cmp <= num(S.targets[id]) ? {it, w} : null; }).filter(Boolean);
  $('alerts').innerHTML = hits.length && view !== 'mine' ? `<div class="box hot"><h3>🔔 Έπεσαν στην τιμή που ήθελες</h3><ul>${hits.map(h => `<li><b>${esc(h.it.name)}</b>: ${ST.find(s => s.k === h.w.s).n} ${eur(h.w.cmp)}</li>`).join('')}</ul></div>` : '';
}

function changesView() {
  if (!hist || hist.dates.length < 2) return `<div class="box"><h3>Ιστορικό τιμών</h3><p>Οι τιμές καταγράφονται κάθε πρωί από ${hist ? hist.dates[0] : 'σήμερα'}. Σε λίγες μέρες θα βλέπεις εδώ τι ακρίβυνε και τι φθήνυνε.</p></div>`;
  const rows = data.items.map(it => ({it, ch: change(bestSeries(it.id), 7)})).filter(r => r.ch && Math.abs(r.ch.pct) >= 1);
  const mine = new Set([...S.fav, ...Object.keys(S.list)]);
  const line = r => `<div class="mv"><span>${esc(r.it.name)}<small>${eur(r.ch.from)} → ${eur(r.ch.to)}${PER[r.it.per].slice(1)}, σε ${r.ch.days} ${r.ch.days === 1 ? 'μέρα' : 'μέρες'}</small></span><b class="${r.ch.pct > 0 ? 'up' : 'down'}">${r.ch.pct > 0 ? '▲' : '▼'} ${Math.abs(r.ch.pct).toFixed(0)}%</b></div>`;
  const up = rows.filter(r => r.ch.pct > 0).sort((a, b) => b.ch.pct - a.ch.pct), down = rows.filter(r => r.ch.pct < 0).sort((a, b) => a.ch.pct - b.ch.pct);
  const my = rows.filter(r => mine.has(r.it.id));
  return `<p class="note">Φθηνότερη τιμή κάθε προϊόντος (ΑΒ, My Market, Lidl), τελευταίες 7 μέρες.</p>`
    + (my.length ? `<div class="box"><h3>Στα δικά σου (★ και λίστα)</h3>${my.map(line).join('')}</div>` : '')
    + `<div class="box"><h3>Φθήνυναν</h3>${down.length ? down.map(line).join('') : '<p class="note">Τίποτα.</p>'}</div>`
    + `<div class="box"><h3>Ακρίβυναν</h3>${up.length ? up.map(line).join('') : '<p class="note">Τίποτα.</p>'}</div>`;
}

// ---------- αναζήτηση σε όλα τα καταστήματα από την αρχική ----------
function liveView() {
  if (live.error) return `<p class="note">${esc(live.error)}</p>`;
  if (live.loading) return `<p class="note">Ψάχνω «${esc(live.q)}» σε ΑΒ, My Market, Lidl, Μασούτη…</p>`;
  const line = (s, p, i) => `<div class="mv"><span>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a>` : esc(p.name)}<small>${eur(p.price)}</small></span><button class="btn" data-ladd="${s}:${i}">Πρόσθεσε</button></div>`;
  const any = ONLINE.some(s => (live.out[s] || []).length);
  return `<h2>Στα καταστήματα</h2>` + (any ? ONLINE.map(s => `<div class="box"><h3 style="color:${ST.find(x => x.k === s).c}">${ST.find(x => x.k === s).n}</h3>`
    + ((live.out[s] || []).length ? live.out[s].slice(0, 5).map((p, i) => line(s, p, i)).join('') : '<p class="note">Δεν βρέθηκε.</p>') + '</div>').join('')
    : `<p class="empty">Δεν βρέθηκε «${esc(live.q)}» σε κανένα κατάστημα.</p>`);
}
const guessPer = n => /\d\s*(ml|lt|l|λιτ)\b/i.test(n) ? 'lt' : /\d\s*(kg|κιλ|gr|g|γρ)/i.test(n) ? 'kg' : 'τεμ';
function renderKeep() {
  const a = document.activeElement, keep = a && a.id === 'q', pos = keep ? a.selectionStart : 0;
  render(); if (keep) { const q = $('q'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }
}
async function runLive(q) {
  if (!q) return;
  if (!isNative) { live = {q, error: 'Η αναζήτηση στα καταστήματα δουλεύει μόνο μέσα στο app στο κινητό.'}; renderKeep(); return; }
  live = {q, loading: true}; renderKeep();
  const {out, errs} = await liveSearch(q, 'τεμ');
  if (!live || live.q !== q) return;   // άλλαξε η αναζήτηση στο μεταξύ
  // κράτα μόνο όσα έχουν κάποια λέξη της αναζήτησης (το Lidl φέρνει και άσχετα)
  const words = norm(q).split(/\s+/).filter(w => w.length >= 3).map(w => w.slice(0, Math.max(3, w.length - 2)));
  if (words.length) for (const s of ONLINE) out[s] = (out[s] || []).filter(p => { const n = norm(p.name); return words.some(w => n.includes(w)); });
  live = {q, out}; renderKeep();
  if (errs.length) toast('Δεν απάντησε: ' + errs.map(s => ST.find(x => x.k === s).n).join(', '));
}

// ---------- δικά μου προϊόντα (ζωντανή αναζήτηση στα sites) ----------
function mineView() {
  const list = S.custom.length ? S.custom.map(card).join('') : '<p class="note">Δεν έχεις προσθέσει ακόμα δικά σου προϊόντα.</p>';
  let res = '';
  if (draft && draft.loading) res = '<p class="note">Ψάχνω σε ΑΒ, My Market, Lidl, Μασούτη…</p>';
  else if (draft && draft.results) {
    res = ONLINE.map(s => { const r = draft.results[s] || [];
      return `<h3>${ST.find(x => x.k === s).n}</h3><div class="res">` + (r.length ? r.slice(0, 8).map((p, i) => `<label><input type="radio" name="pick-${s}" value="${i}" ${draft.pick[s] === i ? 'checked' : ''}><span>${esc(p.name)}<br><small>${eur(p.price)}${p.cmp ? ' · ' + eur(p.cmp) + PER[draft.per].slice(1) : ''}</small></span><span></span></label>`).join('') + `<label><input type="radio" name="pick-${s}" value="-1" ${draft.pick[s] == null ? 'checked' : ''}><span>Κανένα από αυτά</span><span></span></label>` : '<p class="note">Δεν βρέθηκε τίποτα.</p>') + '</div>'; }).join('')
      + `<button class="btn pri" id="csave">Αποθήκευση προϊόντος</button>`;
  } else if (draft && draft.error) res = `<p class="note">${esc(draft.error)}</p>`;
  return crumb('Νέο προϊόν', 'Προϊόντα') + `<div class="box form">
    <label for="cname">Ποιο προϊόν;</label><input id="cname" value="${esc(draft ? draft.name : '')}" placeholder="π.χ. Γάλα ΝΟΥΝΟΥ Family 1lt">
    <details class="alt"${draft && draft.q && draft.q !== draft.name ? ' open' : ''}><summary>Ψάξε με άλλα λόγια</summary><label for="cq">Τι να ψάξω στα καταστήματα</label><input id="cq" value="${esc(draft ? draft.q : '')}" placeholder="π.χ. νουνου family γάλα"></details>
    <label for="cper">Σύγκρινε τιμή ανά</label><select id="cper">${['kg','lt','τεμ'].map(p => `<option value="${p}" ${draft && draft.per === p ? 'selected' : ''}>${{kg:'κιλό', lt:'λίτρο', 'τεμ':'τεμάχιο'}[p]}</option>`).join('')}</select>
    <div class="row"><button class="btn pri" id="csearch">Ψάξε στα καταστήματα</button></div>${res}</div>
    <h2>Τα προϊόντα μου</h2>${list}`;
}

const UNIT_RE = /(\d+(?:[.,]\d+)?)\s*(kg|κιλ|gr|g|γρ|ml|lt|l|λιτ)\b/i, MULTI_RE = /(\d+)\s*[xχ×]\s*(\d+(?:[.,]\d+)?)\s*(kg|gr|g|γρ|ml|lt|l)\b/i;
function sizeFromName(name) {
  const n = name.toLowerCase(); let m = n.match(MULTI_RE), cnt = 1, q, u;
  if (m) { cnt = +m[1]; q = num(m[2]); u = m[3]; } else { m = n.match(UNIT_RE); if (!m) return null; q = num(m[1]); u = m[2]; }
  if (['gr','g','γρ','ml'].includes(u)) q /= 1000;
  return q > 0 ? cnt * q : null;
}
const unitLabel = t => { const m = String(t || '').match(/(\d+(?:[.,]\d+)?)\s*€/); return m ? num(m[1]) : null; };

const SEARCH = {
  async ab(q) {
    const body = JSON.stringify({operationName:'S', query:'query S($lang:String $searchQuery:String $pageSize:Int $pageNumber:Int){productSearch:productSearchV2(lang:$lang searchQuery:$searchQuery pageSize:$pageSize pageNumber:$pageNumber){products{code name manufacturerName url price{value supplementaryPriceLabel1}}}}', variables:{lang:'gr', searchQuery:q, pageSize:30, pageNumber:0}});
    const r = await fetch('https://www.ab.gr/api/v1/', {method:'POST', headers:{'content-type':'application/json','x-apollo-operation-name':'S','apollographql-client-name':'gr-ab-web-stores'}, body});
    const j = await r.json();
    return (j.data.productSearch.products || []).filter(p => p.price && p.price.value).map(p => ({name: [p.manufacturerName, p.name].filter(Boolean).join(' '), brand: p.manufacturerName || '', price: p.price.value, unit: unitLabel(p.price.supplementaryPriceLabel1), url: 'https://www.ab.gr' + (p.url || '')}));
  },
  async mymarket(q) {
    const html = await (await fetch('https://www.mymarket.gr/search?query=' + encodeURIComponent(q))).text();
    // παράθυρα προσφορών μέσα στις κάρτες έχουν τιμές άλλων προϊόντων (και παράθυρα μέσα σε παράθυρα): έξω όλα
    let dep = 0;
    const t = html.split(/(<dialog\b|<\/dialog>)/).filter(x => { if (x === '<dialog') { dep++; return false; } if (x === '</dialog>') { dep = Math.max(0, dep - 1); return false; } return !dep; }).join('');
    const found = new Map(), ta = document.createElement('textarea');
    const un = s => { ta.innerHTML = s; return ta.value; };
    const parts = t.split('data-google-analytics-item-param="');
    for (let k = 1; k < parts.length; k++) {
      const part = parts[k];
      let d; try { d = JSON.parse(un(part.split('"', 1)[0])); } catch(e) { continue; }
      const r = found.get(d.id) || {name: un(d.name), price: null, unit: null, url: ''};
      const w = part.match(/price-whole">\s*([\d.]+)\s*</), f = part.match(/price-fraction">\s*(\d+)\s*</);
      const m = part.match(/measure-label-wrapper">\s*<span[^>]*>([^<]+)<\/span>/), u = parts[k - 1].match(/<a href="(https:\/\/www\.mymarket\.gr\/[^"]+)"[^<]*$/);   // το link είναι στο ίδιο <a>, πριν από το param
      if (w && r.price == null) r.price = parseFloat(w[1].replace(/\./g, '') + '.' + (f ? f[1] : '0'));
      if (m && r.unit == null) r.unit = unitLabel(m[1]);
      if (u && !r.url) r.url = u[1];
      found.set(d.id, r);
    }
    return [...found.values()].filter(r => r.price != null).map(r => norm(r.name).includes('τιμη κιλου') ? {...r, unit: r.price, name: r.name.replace(/\s*Τιμή Κιλού/i, '') + ' (χύμα, τιμή κιλού)'} : r);
  },
  async lidl(q) {
    const j = await (await fetch('https://www.lidl-hellas.gr/q/api/search?locale=el_GR&assortment=GR&version=v2.0.0&fetchsize=30&q=' + encodeURIComponent(q))).json();
    return (j.items || []).map(it => { const g = (it.gridbox || {}).data || {}, p = g.price || {}; if (!p.price) return null;
      let bp = p.basePrice; bp = bp && bp.text ? bp.text : bp; let unit = null;
      if (bp) { const v = [...String(bp).matchAll(/(\d+(?:[.,]\d+)?)\s*€/g)]; if (v.length) { unit = num(v[v.length - 1][1]); const m = String(bp).match(/^\s*(\d+(?:[.,]\d+)?)\s*(kg|l|lt|g|ml)/i); if (m && /^(g|ml)$/i.test(m[2])) unit = unit * 1000 / num(m[1]); } }
      return {name: g.fullTitle || '', price: p.price, unit, url: 'https://www.lidl-hellas.gr' + (g.canonicalUrl || '')}; }).filter(Boolean);
  },
  async masoutis(q) {
    const API = 'https://www.masoutis.gr/api/eshop/';
    const c = await (await fetch(API + 'GetCred', {headers:{'Content-Type':'application/json'}})).json();
    const body = JSON.stringify({PassKey:'Sc@NnSh0p', Itemcode:q, ItemDescr:'0', IfWeight:'1', ServiceResponse:'', Token:'', Zip:'', BrandName:'', TeamId:'', ExtraFilter:''});
    const j = await (await fetch(API + 'SearchAllItemsWithCouponsV2', {method:'POST', headers:{'Content-Type':'application/json', Uid:String(c.Uid), Usl:String(c.Usl), Key:String(c.Key)}, body})).json();
    return (Array.isArray(j) ? j : []).map(p => { const price = num(p.PosPrice) || num(p.StartPrice); if (!price) return null;
      return {name: String(p.ItemDescr || '').replace(/\s+/g, ' ').trim().replace(/\.$/, ''), price, unit: unitLabel(p.ItemVolume), url: p.ItemDescrLink || ''}; }).filter(Boolean);
  },
  // Σκλαβενίτης: μόνο για το σκάνερ (ζωντανά από το κινητό). Ίδια ανάγνωση με το scraper/sklavenitis.py.
  async sk(q) {
    const t = await (await fetch('https://www.sklavenitis.gr/apotelesmata-anazitisis/?q=' + encodeURIComponent(q))).text();
    const ta = document.createElement('textarea'), un = s => { ta.innerHTML = s; return ta.value; }, out = [];
    for (const part of t.split('class="product__titleWrap"').slice(1)) {
      const a = part.match(/<a href="([^"]+)" class="product__title">\s*([^<]+?)\s*<\/a>/), p = part.match(/data-price="([\d.,]+)"/);
      if (!a || !p) continue;
      const u = part.match(/priceAnagogis">[\s\S]*?priceContainer__price">[\s\S]*?<\/span>\s*([\d.,]+)\s*€/);
      out.push({name: un(a[2]), price: num(p[1]), unit: u ? num(u[1]) : null, url: 'https://www.sklavenitis.gr' + a[1]});
    }
    return out;
  },
};
function withCmp(p, per) {
  let cmp = null;
  if (per === 'τεμ') cmp = p.price;
  else { let u = p.unit; if (!u) { const s = sizeFromName(p.name); if (s) u = Math.round(p.price / s * 100) / 100; } cmp = u; }
  return {...p, cmp};
}
async function liveSearch(q, per) {
  const out = {}, errs = [];
  await Promise.all(ONLINE.map(async s => { try { out[s] = (await SEARCH[s](q)).map(p => withCmp(p, per)); } catch(e) { out[s] = []; errs.push(s); } }));
  return {out, errs};
}
async function refreshCustom() {
  if (!isNative || !S.custom.length) return;
  const last = load('k-custom-at', 0); if (Date.now() - last < 6 * 3600e3) return;
  for (const c of S.custom) {
    try {
      const {out} = await liveSearch(c.q, c.per);
      for (const s of ONLINE) { const cur = c.offers[s] && c.offers[s][0]; if (!cur) continue;
        const fresh = (out[s] || []).find(p => p.url === cur.url);
        c.offers[s] = [fresh ? fresh : {...cur, stale: true}]; }
    } catch(e) {}
  }
  save('k-custom-at', Date.now()); persist(); render();
}

// ---------- σκάνερ barcode ----------
// ΑΒ και My Market βρίσκουν το προϊόν από το barcode. Lidl και Σκλαβενίτης δεν ψάχνουν με barcode,
// (ούτε ο Μασούτης) οπότε εκεί ψάχνουμε με μάρκα + μέγεθος και ο χρήστης κρίνει αν είναι το ίδιο.
const BY_EAN = ['ab', 'mymarket'], BY_NAME = ['lidl', 'masoutis', 'sk'];
function shortQuery(p) {
  if (!p) return '';
  const brand = p.brand || p.name.split(/\s+/)[0], m = p.name.match(MULTI_RE) || p.name.match(UNIT_RE);
  return (brand + (m ? ' ' + m[0].replace(/\s+/g, '') : '')).trim();
}
async function scanByName(q) {
  scan.q = q; scan.nameLoading = true; render();
  const errs = [];
  await Promise.all(BY_NAME.map(async s => {
    try {
      let r = q ? await SEARCH[s](q) : [];
      // χωρίς αποτέλεσμα με μάρκα + μέγεθος: δοκίμασε μόνο τη μάρκα
      const b = q.replace(/\s*\S*\d\S*$/, '');
      if (!r.length && b && b !== q) r = await SEARCH[s](b);
      scan.res[s] = r.slice(0, 5);
    } catch(e) { scan.res[s] = []; errs.push(s); }
  }));
  scan.nameLoading = false; scan.errs = [...new Set((scan.errs || []).concat(errs))];
  if (scan.errs.length) toast('Δεν απάντησε: ' + scan.errs.map(s => ST.find(x => x.k === s).n).join(', '));
  render();
}
async function lookupEan(raw) {
  const ean = String(raw || '').replace(/\D/g, '');
  if (ean.length < 8) { toast('Το barcode θέλει τουλάχιστον 8 ψηφία.'); return; }
  scan = {ean, loading: true, res: {}, errs: []}; render();
  if (!isNative) { scan = {...scan, loading: false, error: 'Η αναζήτηση στα sites δουλεύει μόνο μέσα στο app στο κινητό.'}; render(); return; }
  await Promise.all(BY_EAN.map(async s => { try { scan.res[s] = (await SEARCH[s](ean)).slice(0, 1); } catch(e) { scan.res[s] = []; scan.errs.push(s); } }));
  const first = scan.res.ab[0] || scan.res.mymarket[0];
  const prev = S.shelf.find(x => x.ean === ean);
  scan.name = first ? first.name : prev ? prev.name : '';
  scan.loading = false;
  await scanByName(shortQuery(first));
}
// Κάμερα μέσα στην εφαρμογή (πίσω από τη σελίδα). Αν αποτύχει, δοκιμάζει το έτοιμο σκάνερ της Google.
let camOn = false;
async function closeCamera() {
  if (!camOn) return; camOn = false;
  document.body.classList.remove('barcode-scanner-active');
  try { await Scanner.removeAllListeners(); await Scanner.stopScan(); } catch(e) {}
}
async function googleScan() {
  const {available} = await Scanner.isGoogleBarcodeScannerModuleAvailable();
  if (!available) { await Scanner.installGoogleBarcodeScannerModule(); throw new Error('κατεβαίνει το σκάνερ της Google, δοκίμασε ξανά σε λίγο'); }
  const {barcodes} = await Scanner.scan({formats: ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E']});
  return barcodes && barcodes[0] && (barcodes[0].rawValue || barcodes[0].displayValue);
}
async function openScanner() {
  if (!Scanner) { toast('Η κάμερα δουλεύει μόνο μέσα στο app στο κινητό. Γράψε το barcode με το χέρι.'); return; }
  let err1 = '';
  try {
    const {camera} = await Scanner.requestPermissions();
    if (camera !== 'granted' && camera !== 'limited') throw new Error('δεν δόθηκε άδεια για την κάμερα (Ρυθμίσεις > Εφαρμογές > Φθηνό καλάθι > Άδειες)');
    await Scanner.addListener('barcodesScanned', async ev => {
      const b = ev.barcodes && ev.barcodes[0], v = b && (b.rawValue || b.displayValue);
      if (!v || !camOn) return;
      await closeCamera(); if (navigator.vibrate) navigator.vibrate(60);
      await lookupEan(v);
    });
    camOn = true; document.body.classList.add('barcode-scanner-active');
    await Scanner.startScan({formats: ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E']});
    return;
  } catch(e) { err1 = String(e && e.message || e); await closeCamera(); }
  if (/άδεια/.test(err1)) { toast('Η κάμερα δεν άνοιξε: ' + err1); return; }
  try { const v = await googleScan(); if (v) await lookupEan(v); }
  catch(e) { const m = String(e && e.message || e); if (!/cancel/i.test(m)) toast('Η κάμερα δεν άνοιξε: ' + err1 + ' / ' + m); }
}
const fmtDate = t => new Date(t).toLocaleDateString('el-GR', {day: 'numeric', month: 'numeric'});
function shelfLine(x, i) {
  return `<div class="mv"><span>${esc(x.name || x.ean)}<small>${ST.find(s => s.k === x.store).n}${x.place ? ' · ' + esc(x.place) : ''} · ${fmtDate(x.at)}</small></span><span><b>${eur(x.price)}</b><button class="x" data-shdel="${i}" aria-label="Διαγραφή">×</button></span></div>`;
}
function scanView() {
  let res = '';
  if (scan && scan.loading) res = `<p class="note">Ψάχνω το ${esc(scan.ean)} σε ΑΒ και My Market…</p>`;
  else if (scan && scan.error) res = `<p class="note">${esc(scan.error)}</p>`;
  else if (scan) {
    const line = p => `<div class="mv"><span><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a>${p.unit ? `<small>${eur(p.unit)} το κιλό/λίτρο</small>` : ''}</span><b>${eur(p.price)}</b></div>`;
    const exact = BY_EAN.map(s => `<h3>${ST.find(x => x.k === s).n}</h3>` + ((scan.res[s] || []).length ? scan.res[s].map(line).join('') : '<p class="note">Δεν το έχει online.</p>')).join('');
    const byName = scan.nameLoading ? '<p class="note">Ψάχνω σε Lidl και Σκλαβενίτη…</p>'
      : BY_NAME.map(s => `<h3>${ST.find(x => x.k === s).n}</h3>` + ((scan.res[s] || []).length ? scan.res[s].map(line).join('') : '<p class="note">Δεν βρέθηκε.</p>')).join('');
    const mine = S.shelf.map((x, i) => x.ean === scan.ean ? shelfLine(x, i) : '').join('');
    res = `<div class="box"><h3>${scan.name ? esc(scan.name) : 'Άγνωστο προϊόν'}</h3><p class="note">Barcode ${esc(scan.ean)}${scan.name ? '' : '. Δεν το βρήκαν ΑΒ και My Market. Γράψε όνομα παρακάτω για να ψάξω σε Lidl και Σκλαβενίτη.'}</p>
      ${mine ? '<h3>Τιμές ραφιού που έγραψες</h3>' + mine : ''}
      <p class="note"><b>Ίδιο barcode</b> (σίγουρα το ίδιο προϊόν):</p>${exact}</div>
      <div class="box form"><p class="note"><b>Με όνομα</b>: Lidl και Σκλαβενίτης δεν ψάχνουν με barcode. Έλεγξε αν είναι το ίδιο προϊόν.</p>
      <label for="sq">Τι να ψάξω</label><input id="sq" value="${esc(scan.q || '')}" placeholder="π.χ. coca cola 330ml">
      <div class="row"><button class="btn" id="sqgo">Ψάξε ξανά σε Lidl και Σκλαβενίτη</button></div>${byName}</div>
      <div class="box form"><h3>Τιμή στο ράφι</h3><p class="note">Οι τιμές των sites είναι του e-shop. Γράψε την τιμή που βλέπεις στο κατάστημα.</p>
      <div class="shelf"><select id="shst" aria-label="Κατάστημα">${ST.map(s => `<option value="${s.k}" ${S.shop === s.k ? 'selected' : ''}>${s.n}</option>`).join('')}</select><input id="shpr" inputmode="decimal" placeholder="€" aria-label="Τιμή ραφιού"></div>
      <label for="shpl">Πού (προαιρετικό)</label><input id="shpl" value="${esc(S.place)}" placeholder="π.χ. Μυτιλήνη">
      <div class="row"><button class="btn pri" id="shsave">Αποθήκευση τιμής ραφιού</button></div></div>`;
  }
  const all = S.shelf.length ? S.shelf.map(shelfLine).join('') : '<p class="note">Δεν έχεις γράψει ακόμα τιμές ραφιού.</p>';
  return `<div class="box form"><button class="btn pri scanbtn" id="scango">📷 Σκάναρε barcode</button>
    <label for="ean">ή γράψε το barcode</label><input id="ean" inputmode="numeric" placeholder="π.χ. 5449000000996" value="${esc(scan ? scan.ean : '')}">
    <div class="row"><button class="btn" id="eango">Αναζήτηση</button></div></div>
    ${res}<h2>Όλες οι τιμές ραφιού</h2><div class="box">${all}</div>`;
}

// ---------- ειδοποιήσεις ----------
async function syncRunner(ask) {
  if (!Runner) return;
  try {
    if (ask) await Runner.requestPermissions({apis: ['notifications']});
    const t = {}; for (const id in S.targets) if (!id.startsWith('c_')) t[id] = num(S.targets[id]);
    await Runner.dispatchEvent({label: 'gr.fthinokalathi.app.check', event: 'saveConfig', details: {dataUrl: DATA_URL, targets: t}});
  } catch(e) { console.warn(e); }
}

// ---------- συμβάντα ----------
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.main) { go(d.main, null); return; }
  if (d.sub) { go(nav.main, d.sub, !!nav.sub); return; }
  if (b.id === 'up') { history.back(); return; }
  if (d.v) { view = d.v; nav = {main: null, sub: null}; query = ''; live = null; openAlert = openCard = null; history.replaceState(navState(depth()), ''); render(); scrollTo(0, 0); return; }
  if (d.open) { const was = openCard === d.open || openAlert === d.open; openAlert = null; openCard = was ? null : d.open; render(); return; }
  if (b.id === 'newitem') { const q = query.trim(); if (q) draft = {name: q, q, per: guessPer(q), pick: {}}; openMine(); return; }
  if (d.fav) { S.fav = S.fav.includes(d.fav) ? S.fav.filter(x => x !== d.fav) : [...S.fav, d.fav]; persist(); render(); return; }
  if (d.id) { const it = itemById(d.id), st = STEP[it.per] || 1; const v = +((S.list[d.id] || 0) + st * +d.d).toFixed(2);
    if (v <= 0) { delete S.list[d.id]; delete S.cart[d.id]; } else S.list[d.id] = v; persist(); render(); return; }
  if (d.cart) { S.cart[d.cart] = !S.cart[d.cart]; if (!S.cart[d.cart]) delete S.cart[d.cart]; persist(); render(); return; }
  if (d.shop) { S.shop = d.shop; persist(); render(); return; }
  if (d.alert) { openCard = d.alert; openAlert = openAlert === d.alert ? null : d.alert; render(); const i = $('tgt'); if (i) i.focus(); return; }
  if (d.tsave) { const v = num($('tgt').value); if (v > 0) { S.targets[d.tsave] = v; persist(); openAlert = null; render(); await syncRunner(true); toast(d.tsave.startsWith('c_') ? 'Αποθηκεύτηκε. Για δικά σου προϊόντα ο έλεγχος γίνεται όταν ανοίγεις το app.' : 'Θα σε ειδοποιήσω όταν πέσει η τιμή.'); } return; }
  if (d.tdel) { delete S.targets[d.tdel]; persist(); openAlert = null; render(); syncRunner(); return; }
  if (d.cdel) { S.custom = S.custom.filter(c => c.id !== d.cdel); delete S.list[d.cdel]; delete S.targets[d.cdel]; S.fav = S.fav.filter(x => x !== d.cdel); persist(); render(); return; }
  if (b.id === 'favadd') { for (const id of S.fav) if (!(S.list[id] > 0)) { const it = itemById(id); if (it) S.list[id] = STEP[it.per] || 1; } persist(); render(); toast('Μπήκαν στη λίστα.'); return; }
  if (b.id === 'newshop') { S.cart = {}; persist(); render(); return; }
  if (b.id === 'clear') { S.list = {}; S.cart = {}; persist(); render(); return; }
  if (b.id === 'scango') { await openScanner(); return; }
  if (b.id === 'camclose') { await closeCamera(); return; }
  if (b.id === 'eango') { await lookupEan($('ean').value); return; }
  if (b.id === 'sqgo') { await scanByName($('sq').value.trim()); return; }
  if (b.id === 'shsave') {
    const price = num($('shpr').value), store = $('shst').value, place = $('shpl').value.trim();
    if (!(price > 0)) { toast('Γράψε την τιμή του ραφιού.'); return; }
    S.shelf.unshift({ean: scan.ean, name: scan.name || ($('sq').value.trim()), store, price, place, at: Date.now()});
    S.place = place; persist(); render(); toast('Αποθηκεύτηκε η τιμή ραφιού.'); return;
  }
  if (d.shdel != null) { S.shelf.splice(+d.shdel, 1); persist(); render(); return; }
  if (b.id === 'csearch') {
    const name = $('cname').value.trim(), q = $('cq').value.trim() || name, per = $('cper').value;
    if (!name) { toast('Γράψε όνομα προϊόντος.'); return; }
    draft = {name, q, per, loading: true, pick: {}}; render();
    if (!isNative) { draft = {...draft, loading: false, error: 'Η αναζήτηση στα sites δουλεύει μόνο μέσα στο app στο κινητό.'}; render(); return; }
    const {out, errs} = await liveSearch(q, per);
    // τα 8 πιο σχετικά κάθε site, από το φτηνότερο (τιμή σύγκρισης) στο ακριβότερο· χωρίς τιμή σύγκρισης στο τέλος
    for (const s of ONLINE) out[s] = (out[s] || []).slice(0, 8).sort((a, b) => (a.cmp == null) - (b.cmp == null) || (a.cmp ?? a.price) - (b.cmp ?? b.price));
    const pick = {};
    draft = {...draft, loading: false, results: out, pick}; render();
    if (errs.length) toast('Δεν απάντησε: ' + errs.map(s => ST.find(x => x.k === s).n).join(', '));
    return;
  }
  if (b.id === 'livego') { await runLive(query.trim()); return; }
  if (d.ladd) {
    const [s, i] = d.ladd.split(':'), p = live && live.out[s] && live.out[s][+i]; if (!p) return;
    const per = guessPer(p.name), results = {}, pick = {};
    // ετοιμάζει τη φόρμα «Νέο προϊόν» με τα ίδια αποτελέσματα, για να διαλέξεις και από τα άλλα καταστήματα
    for (const k of ONLINE) results[k] = (live.out[k] || []).map(x => withCmp(x, per)).slice(0, 8).sort((a, b) => (a.cmp == null) - (b.cmp == null) || (a.cmp ?? a.price) - (b.cmp ?? b.price));
    pick[s] = results[s].findIndex(x => x.url === p.url && x.name === p.name);
    draft = {name: p.name, q: live.q, per, loading: false, results, pick};
    openMine();
    toast('Διάλεξε το ίδιο προϊόν και στα άλλα καταστήματα, αν το έχουν, και πάτα «Αποθήκευση».'); return;
  }
  if (b.id === 'csave') {
    const offers = {};
    for (const s of ONLINE) { const el = document.querySelector(`input[name="pick-${s}"]:checked`), i = el ? +el.value : -1; if (i >= 0 && draft.results[s][i] && draft.results[s][i].cmp) offers[s] = [draft.results[s][i]]; }
    const id = 'c_' + Date.now().toString(36);
    S.custom.push({id, name: draft.name, q: draft.q, per: draft.per, cat: 'Δικά μου', offers});
    S.fav.push(id); draft = null; persist(); render(); toast('Προστέθηκε και μπήκε στα ★.'); return;
  }
});
document.addEventListener('change', e => {
  const id = e.target.dataset.sk; if (!id) return;
  const v = e.target.value.trim(); if (v) S.sk[id] = v; else delete S.sk[id]; persist(); render();
});
document.addEventListener('input', e => {
  if (e.target.id === 'q') {
    query = e.target.value; const pos = e.target.selectionStart, qt = query.trim();
    if (live && live.q !== qt) live = null;
    render(); const q = $('q'); q.focus(); q.setSelectionRange(pos, pos);
    // αν δεν υπάρχει στα βασικά προϊόντα, ψάξε μόνο του στα καταστήματα όταν σταματήσεις να γράφεις
    clearTimeout(liveT);
    const qn = norm(qt);
    if (qt.length >= 3 && !allItems().some(i => matches(i, qn))) liveT = setTimeout(() => { if (query.trim() === qt) runLive(qt); }, 800);
  }
  if (draft && ['cname','cq'].includes(e.target.id)) draft[e.target.id === 'cname' ? 'name' : 'q'] = e.target.value;
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) start(true); });

// ---------- εκκίνηση ----------
async function start(quiet) {
  try {
    let sk;
    [data, hist, sk] = await Promise.all([getJSON('prices.json'), getJSON('history.json').catch(() => null), getJSON('sk.json').catch(() => null)]);
    // Τιμές Σκλαβενίτη: έρχονται χωριστά (τις ανεβάζει ο υπολογιστής κάθε πρωί)
    if (sk && sk.items) for (const it of data.items) if (sk.items[it.id]) it.offers.sk = sk.items[it.id];
    const day = s => { const m = String(s || '').match(/^\d{4}-(\d\d)-(\d\d)/); return m ? +m[2] + '/' + +m[1] : ''; }, dp = day(data.updated), ds = day(sk && sk.updated);
    $('upd').textContent = `Τιμές ${dp || data.updated}` + (ds === dp ? '' : ds ? `\nΣκλαβενίτης ${ds}` : '');
    if (!quiet) render(); else if (!draft && !openAlert && !openCard && !scan) render();
  } catch(e) {
    $('out').innerHTML = '<p class="empty">Δεν φόρτωσαν οι τιμές. Έλεγξε τη σύνδεση και ξανάνοιξε το app.</p>';
  }
  refreshCustom();
}
// Με ανοιχτό πληκτρολόγιο κρύβεται το κάτω μενού, για να μη σκεπάζει τη φόρμα.
let fullW = innerWidth, fullH = innerHeight;
window.addEventListener('resize', () => {
  if (innerWidth !== fullW) { fullW = innerWidth; fullH = innerHeight; }
  fullH = Math.max(fullH, innerHeight);
  document.body.classList.toggle('kb', innerHeight < fullH - 150);
});
history.scrollRestoration = 'manual';
history.replaceState(navState(0), '');
start(); syncRunner(false);
}
