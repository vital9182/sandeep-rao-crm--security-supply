// Looks at what happened and estimates what comes next. The method is deliberately plain (a straight-line trend through the
// last months, with a range around it) so that anyone can follow it and the numbers can be defended in a meeting.
import { Data, isoDate, monthOf, sum } from "./lib";
import { addDays, daysBetween } from "./range";


export const monthEndOf = (m: string) => { const [y, mm] = m.split("-").map(Number); return `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, "0")}`; };
export const shiftMonth = (m: string, n: number) => { const d = new Date(`${m}-01T00:00:00`); d.setMonth(d.getMonth() + n); return isoDate(d).slice(0, 7); };
export const monthsFrom = (from: string, to: string) => { const out: string[] = []; for (let m = from; m <= to; m = shiftMonth(m, 1)) out.push(m); return out; };

// ---------------------------------------------------------------- the past

export type Month = { month: string; billed: number; gross: number; collected: number; headcount: number; joined: number; left: number };

/** Headcount at the end of a month: everyone who had joined and had not yet left. */
export const headcountAt = (data: Data, date: string) => data.employees.filter((e) => String(e.doj ?? "0000") <= date && (!e.dol || String(e.dol) > date)).length;

export function monthly(data: Data, months: string[]): Month[] {
  const billed = new Map<string, { net: number; gross: number }>(), cash = new Map<string, number>();
  for (const b of data.bills) { const c = billed.get(b.month as string) ?? { net: 0, gross: 0 }; c.net += Number(b.taxable || 0); c.gross += Number(b.total || 0); billed.set(b.month as string, c); }
  for (const r of data.receipts ?? []) { const k = String(r.date).slice(0, 7); cash.set(k, (cash.get(k) ?? 0) + Number(r.amount || 0)); }
  return months.map((m) => ({
    month: m, billed: billed.get(m)?.net ?? 0, gross: billed.get(m)?.gross ?? 0, collected: cash.get(m) ?? 0, headcount: headcountAt(data, monthEndOf(m) > isoDate() ? isoDate() : monthEndOf(m)),
    joined: data.employees.filter((e) => String(e.doj ?? "").slice(0, 7) === m).length, left: data.employees.filter((e) => e.dol && String(e.dol).slice(0, 7) === m).length,
  }));
}

/** The last month in which every client site was billed. Later months are still being billed and must not be read as a fall. */
export function lastBilledMonth(data: Data): string {
  const billable = data.sites.filter((s) => s.customerId && data.employees.some((e) => e.siteId === s.id && e.status !== "Left")).map((s) => s.id);
  for (let o = -1; o >= -12; o--) {
    const m = monthOf(o), done = new Set(data.bills.filter((b) => b.month === m).flatMap((b) => (b.siteIds ?? []) as string[]));
    if (billable.length && billable.every((id) => done.has(id))) return m;
  }
  return monthOf(-2);
}

export type Day = { date: string; label: string; cover: number | null; present: number; strength: number };

/** Share of the people who should be on duty who were present, for each day that has attendance. */
export function coverByDay(data: Data, from: string, to: string): Day[] {
  const out: Day[] = [];
  const rows = new Map<string, any[]>();
  for (const a of data.attendance ?? []) { const list = rows.get(a.month as string) ?? []; list.push(a); rows.set(a.month as string, list); }
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const list = rows.get(d.slice(0, 7));
    if (!list) { out.push({ date: d, label: d.slice(8) + "/" + d.slice(5, 7), cover: null, present: 0, strength: 0 }); continue; }
    const key = String(Number(d.slice(8)));
    let present = 0, strength = 0, marked = 0;
    for (const a of list) {
      const mark = (a.days as Record<string, string>)?.[key];
      if (mark === "WO") continue;
      if (mark === undefined || mark === "") { if (String(a.month) + "-" + d.slice(8) <= isoDate()) strength++; continue; }
      marked++; strength++;
      if (mark === "P" || mark === "H") present++;
    }
    out.push({ date: d, label: d.slice(8) + "/" + d.slice(5, 7), cover: marked && strength ? Math.round((present / strength) * 1000) / 10 : null, present, strength });
  }
  return out;
}

export const average = (days: Day[]) => { const v = days.filter((d) => d.cover !== null); return v.length ? Math.round((sum(v, (d) => d.cover) / v.length) * 10) / 10 : null; };

/** Average days from raising a bill to the money arriving, and the share of older bills that has been paid. */
export function collectionHabit(data: Data, upTo: string) {
  const bill = new Map(data.bills.map((b) => [b.id, b]));
  const gaps: number[] = [];
  for (const r of data.receipts ?? []) { const b = bill.get(r.billId); if (b?.date) gaps.push(daysBetween(String(b.date).slice(0, 10), String(r.date).slice(0, 10))); }
  const old = data.bills.filter((b) => String(b.month) <= upTo);
  const billed = sum(old, (b) => b.total), paid = sum((data.receipts ?? []).filter((r) => old.some((b) => b.id === r.billId)), (r) => r.amount);
  return { days: gaps.length ? Math.round(sum(gaps, (g) => g) / gaps.length) : 30, rate: billed ? Math.min(1, paid / billed) : 0.9 };
}

// ---------------------------------------------------------------- the future

export type Fit = { slope: number; intercept: number; sd: number; n: number; at: (x: number) => number; growthPct: number };

/** A straight line through the points, and how far the points usually sit from it. */
export function fit(values: number[]): Fit {
  const n = values.length;
  if (n < 2) { const v = values[0] ?? 0; return { slope: 0, intercept: v, sd: 0, n, at: () => v, growthPct: 0 }; }
  const mx = (n - 1) / 2, my = sum(values, (v) => v) / n;
  let sxy = 0, sxx = 0;
  values.forEach((v, i) => { sxy += (i - mx) * (v - my); sxx += (i - mx) ** 2; });
  const slope = sxy / sxx, intercept = my - slope * mx;
  const sd = n > 2 ? Math.sqrt(values.reduce((a, v, i) => a + (v - (intercept + slope * i)) ** 2, 0) / (n - 2)) : 0;
  return { slope, intercept, sd, n, at: (x) => intercept + slope * x, growthPct: my ? (slope / my) * 100 : 0 };
}

export type Future = { month: string; billed: number; low: number; high: number; cost: number; margin: number; pct: number; headcount: number; cash: number; gross: number };

export type Outlook = {
  history: Month[]; last: string; costPerHead: number; collection: { days: number; rate: number }; billedFit: Fit; headFit: Fit;
  future: Future[]; perHead: number; basis: number;
};

/** What the next `horizon` months look like if things carry on as they have. `costPerHead` is the latest real monthly cost of one person. */
export function outlook(data: Data, costPerHead: number, horizon: number): Outlook {
  const last = lastBilledMonth(data);
  const months = monthsFrom(shiftMonth(last, -11), last);
  // Months in which only a few clients were billed would read as a fall, so only fully billed months are used
  const sitesBilled = (m: string) => new Set(data.bills.filter((b) => b.month === m).flatMap((b) => (b.siteIds ?? []) as string[])).size;
  const billable = data.sites.filter((s) => s.customerId).length;
  const history = monthly(data, months).filter((m) => m.billed > 0 && sitesBilled(m.month) >= 0.9 * billable);
  const basis = history.length;
  const billedFit = fit(history.map((h) => h.billed)), headFit = fit(history.map((h) => h.headcount));
  const collection = collectionHabit(data, shiftMonth(last, -1));
  const grossRatio = sum(history, (h) => h.gross) / (sum(history, (h) => h.billed) || 1);
  const future: Future[] = [];
  for (let h = 1; h <= horizon; h++) {
    const month = shiftMonth(last, h), x = basis - 1 + h;
    const billed = Math.max(0, billedFit.at(x)), headcount = Math.max(0, Math.round(headFit.at(x)));
    const spread = 1.28 * billedFit.sd * (1 + 0.08 * h), cost = headcount * costPerHead;
    future.push({ month, billed, low: Math.max(0, billed - spread), high: billed + spread, cost, margin: billed - cost, pct: billed ? ((billed - cost) / billed) * 100 : 0, headcount, gross: billed * grossRatio, cash: 0 });
  }
  // Cash: what was billed a month (about) earlier arrives, in the share that usually gets paid
  const lag = Math.max(1, Math.round(collection.days / 30));
  future.forEach((f, i) => { const src = i - lag >= 0 ? future[i - lag].gross : history.at(-lag + i)?.gross ?? 0; f.cash = src * collection.rate; });
  const perHead = history.length ? sum(history.slice(-3), (h) => h.billed) / (sum(history.slice(-3), (h) => h.headcount) || 1) : 0;
  return { history, last, costPerHead, collection, billedFit, headFit, future, perHead, basis };
}

// ---------------------------------------------------------------- what if

export type Plan = { price: number; hires: number; wages: number; faster: number };
export const NO_PLAN: Plan = { price: 0, hires: 0, wages: 0, faster: 0 };

export function simulate(o: Outlook, plan: Plan) {
  let billed = 0, cost = 0, cash = 0, baseBilled = 0, baseCost = 0, baseCash = 0, extraHeads = 0;
  const rate = Math.min(1, o.collection.rate + plan.faster / 100);
  o.future.forEach((f) => {
    const before = extraHeads; // people hired earlier have been billed already, so their money can arrive
    extraHeads += plan.hires;
    billed += (f.billed + extraHeads * o.perHead) * (1 + plan.price / 100);
    cost += (f.cost + extraHeads * o.costPerHead) * (1 + plan.wages / 100);
    cash += (f.cash * (rate / (o.collection.rate || 1)) + before * o.perHead * 1.18 * rate) * (1 + plan.price / 100);
    baseBilled += f.billed; baseCost += f.cost; baseCash += f.cash;
  });
  const pct = billed ? ((billed - cost) / billed) * 100 : 0, basePct = baseBilled ? ((baseBilled - baseCost) / baseBilled) * 100 : 0;
  return { billed, cost, margin: billed - cost, pct, cash, base: { billed: baseBilled, cost: baseCost, margin: baseBilled - baseCost, pct: basePct, cash: baseCash } };
}

/** How much the rates must rise (with the other choices kept) for the margin over the period to reach a target. */
export function priceFor(o: Outlook, plan: Plan, target: number) {
  const flat = simulate(o, { ...plan, price: 0 });
  if (!flat.billed || target >= 95) return null;
  const needed = flat.cost / (1 - target / 100);
  return (needed / flat.billed - 1) * 100;
}
