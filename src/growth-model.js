import { normalizeProduct } from './product-groups.js';

const unitPrefix = /^(?:(?:CUP|UNI|UNITS?|BOT|EA|PC|PCS|BOX|CAN|TUB|PACK|BAG|KG|G)\s*[-–—]\s*)+/i;
const summary = /^(?:(?:grand\s*|sub\s*)?total|รวมทั้งสิ้น|ยอดรวม|รวมย่อย|รวมทั้งหมด|รวม)(?:$|[\s:：])/i;

export function previousMonth(month) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
}

export function growthRate(current, prior) {
  return prior > 0 ? (current - prior) * 100 / prior : null;
}

function productPeriod() {
  return {sales:0, quantities:new Map(), daily:new Map()};
}

function storePeriod() {
  return {sales:0, receipts:new Set(), days:new Set()};
}

function zeroRuns(products, observedDays) {
  const alerts = [];
  const best = products.filter(p => p.current.sales > 0)
    .sort((a,b) => b.current.sales - a.current.sales).slice(0,10);
  for (const product of best) {
    let start = null;
    let last = null;
    let hasSold = product.prior.sales > 0;
    function finish() {
      if (start !== null && last > start) alerts.push({name:product.name, start, end:last});
      start = null;
    }
    for (const day of observedDays) {
      const amount = product.current.daily.get(day) ?? 0;
      if (day !== last + 1 || amount !== 0) finish();
      if (amount > 0) hasSold = true;
      if (hasSold && amount === 0 && start === null) start = day;
      last = day;
    }
    finish();
  }
  return alerts.sort((a,b) => b.end - a.end || a.start - b.start);
}

// Money is accumulated in satang. Quantities already use the dashboard's unit rules.
export function compareProducts(rows, month) {
  const previous = previousMonth(month);
  const current = storePeriod();
  const prior = storePeriod();
  const items = [];
  for (const row of rows) {
    const period = row.date.slice(0,7);
    if (period !== month && period !== previous) continue;
    const name = row.name.trim().replace(unitPrefix,'').trim();
    if (summary.test(name) || summary.test(row.doc) || summary.test(row.sku)) continue;
    const day = Number(row.date.slice(8));
    const store = period === month ? current : prior;
    store.days.add(day);
    items.push({row, name, day, store});
  }
  const observed = [...current.days].sort((a,b) => a-b);
  const latestCount = items.filter(item => item.store === current && item.day === observed.at(-1)).length;
  const days = observed.filter(day => prior.days.has(day));
  const shared = new Set(days);
  const products = new Map();
  for (const {row, name, day, store} of items) {
    const amount = Math.round(row.inc * 100);
    const matched = shared.has(day);
    if (matched) {
      store.sales += amount;
      if (row.status === 'N') store.receipts.add(JSON.stringify([row.store, row.doc]));
    }
    if (!amount) continue;
    const key = normalizeProduct(name);
    if (!products.has(key)) products.set(key, {name, current:productPeriod(), prior:productPeriod()});
    const product = products.get(key);
    const period = store === current ? product.current : product.prior;
    period.daily.set(day, (period.daily.get(day) ?? 0) + amount);
    if (!matched) continue;
    period.sales += amount;
    period.quantities.set(row.unit, (period.quantities.get(row.unit) ?? 0) + row.qty);
  }
  const ranked = [...products.values()];
  for (const product of ranked) product.delta = product.current.sales - product.prior.sales;
  ranked.sort((a,b) => b.delta - a.delta || a.name.localeCompare(b.name,'th'));
  const gains = ranked.filter(p => p.delta > 0).slice(0,10);
  const losses = ranked.filter(p => p.delta < 0).reverse().slice(0,10);
  const driver = gains[0];
  const delta = current.sales - prior.sales;
  const contribution = driver && delta > 0 ? driver.delta * 100 / delta : null;
  const restCurrent = current.sales - (driver?.current.sales ?? 0);
  const restPrior = prior.sales - (driver?.prior.sales ?? 0);
  return {month, previous, days, observed, latestCount, current, prior, delta, gains, losses, driver,
    contribution, restCurrent, restPrior, alerts:zeroRuns(ranked,observed)};
}
