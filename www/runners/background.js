// Τρέχει στο παρασκήνιο (περίπου κάθε 6 ώρες): ελέγχει αν κάποιο προϊόν
// με ειδοποίηση έπεσε στην τιμή που όρισες και στέλνει ειδοποίηση.

function kv(key, def) {
  try {
    const r = CapacitorKV.get(key);
    return r && r.value ? JSON.parse(r.value) : def;
  } catch (e) {
    return def;
  }
}

const STORES = { ab: 'ΑΒ', mymarket: 'My Market', lidl: 'Lidl', masoutis: 'Μασούτης' };
const UNIT = { kg: '€/κιλό', lt: '€/λίτρο', 'τεμ': '€/τεμ.', wash: '€/μεζούρα', roll: '€/ρολό' };

async function check() {
  const url = kv('dataUrl', '');
  const targets = kv('targets', {});
  if (!url || !Object.keys(targets).length) return 0;
  const res = await fetch(url + 'prices.json?t=' + Date.now());
  const data = await res.json();
  const sent = kv('sent', {});
  const out = [];
  for (const it of data.items) {
    const t = targets[it.id];
    if (!t) continue;
    let best = null;
    for (const s in it.offers) {
      const o = it.offers[s] && it.offers[s][0];
      if (o && (!best || o.cmp < best.cmp)) best = { s, cmp: o.cmp, name: o.name };
    }
    if (best && best.cmp <= t) {
      const key = data.updated.slice(0, 10) + '|' + best.cmp;
      if (sent[it.id] === key) continue;          // μία φορά για την ίδια τιμή
      sent[it.id] = key;
      out.push({
        id: Math.abs(hash(it.id)) % 100000 + 1,
        title: 'Προσφορά: ' + it.name,
        body: STORES[best.s] + ' ' + best.cmp.toFixed(2).replace('.', ',') + ' ' + (UNIT[it.per] || '€') + ' (στόχος ' + String(t).replace('.', ',') + ')',
        largeBody: best.name,
        autoCancel: true,
      });
    }
  }
  if (out.length) CapacitorNotifications.schedule(out);
  CapacitorKV.set('sent', JSON.stringify(sent));
  return out.length;
}

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

addEventListener('checkPrices', async (resolve, reject) => {
  try {
    await check();
    resolve();
  } catch (e) {
    console.error('checkPrices', String(e));
    reject(e);
  }
});

// Η εφαρμογή στέλνει εδώ τις ρυθμίσεις (πού είναι οι τιμές, στόχοι ειδοποιήσεων).
addEventListener('saveConfig', (resolve, reject, args) => {
  try {
    if (args.dataUrl) CapacitorKV.set('dataUrl', JSON.stringify(args.dataUrl));
    if (args.targets) CapacitorKV.set('targets', JSON.stringify(args.targets));
    resolve();
  } catch (e) {
    reject(e);
  }
});

addEventListener('checkNow', async (resolve, reject) => {
  try {
    const n = await check();
    resolve({ sent: n });
  } catch (e) {
    reject(e);
  }
});
