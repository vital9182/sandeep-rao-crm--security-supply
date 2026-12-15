// The numbers behind the management dashboards: today's coverage, what each site earns, and who owes what.
import { computePay } from "@shared/erp/payroll";
import { balance } from "./views/billing";
import { payData, PAY_COLLECTIONS } from "./views/report";
import { byId, Data, isoDate, monthOf, Row, sum } from "./lib";

export const BUSINESS_COLLECTIONS = [...PAY_COLLECTIONS, "bills", "receipts", "creditNotes", "contracts", "checkins"];

// ------------------------------------------------------------------ Today's coverage

export type Mark = "P" | "H" | "A" | "L" | "WO" | "";
export type CoverageRow = {
  id: string; site: string; client: string; branch: string; posted: number; strength: number;
  present: number; absent: number; leave: number; unmarked: number; off: number; pct: number; gap: number; status: "Critical" | "Short" | "Covered";
  staff: { id: string; name: string; designation: string; phone: string; mark: Mark }[];
};

export function marksToday(data: Data): Map<string, Mark> {
  const d = new Date(), month = monthOf(0), day = String(d.getDate());
  const out = new Map<string, Mark>();
  for (const a of data.attendance ?? []) if (a.month === month) out.set(a.employeeId as string, ((a.days as Record<string, string>)?.[day] ?? "") as Mark);
  return out;
}

/** Per client site: how many of the people who should be on duty today are present. A branch narrows it to that branch's people. */
export function coverage(data: Data, branch = ""): CoverageRow[] {
  const marks = marksToday(data);
  const rows: CoverageRow[] = [];
  for (const s of data.sites) {
    if (!s.customerId) continue; // our own offices have no cover to keep
    const staff = data.employees.filter((e) => e.siteId === s.id && e.status !== "Left" && (!branch || e.branch === branch));
    if (!staff.length) continue;
    const list = staff.map((e) => ({ id: e.id, name: e.name as string, designation: e.designation as string, phone: String(e.phone ?? ""), mark: (marks.get(e.id) ?? "") as Mark }));
    const count = (f: (m: Mark) => boolean) => list.filter((p) => f(p.mark)).length;
    const off = count((m) => m === "WO");
    const present = count((m) => m === "P" || m === "H"), absent = count((m) => m === "A"), leave = count((m) => m === "L"), unmarked = count((m) => m === "");
    const strength = list.length - off;
    const pct = strength ? Math.round((present / strength) * 100) : 100;
    rows.push({
      id: s.id, site: s.name, client: byId(data.customers, s.customerId)?.name ?? "", branch: String(staff[0].branch ?? ""), posted: list.length, strength, present, absent, leave, unmarked, off, pct,
      gap: Math.max(0, strength - present), status: pct < 70 ? "Critical" : pct < 85 ? "Short" : "Covered", staff: list,
    });
  }
  return rows;
}

export const coverageTotals = (rows: CoverageRow[]) => {
  const strength = sum(rows, (r) => r.strength), present = sum(rows, (r) => r.present);
  return { strength, present, absent: sum(rows, (r) => r.absent), leave: sum(rows, (r) => r.leave), unmarked: sum(rows, (r) => r.unmarked), pct: strength ? Math.round((present / strength) * 100) : 100, short: rows.filter((r) => r.status !== "Covered").length };
};

// ------------------------------------------------------------------ What each site earns

export type Band = "Loss" | "Thin" | "Healthy" | "Not billed";
export type Economics = { id: string; site: string; customerId: string; client: string; people: number; billed: boolean; revenue: number; cost: number; margin: number; pct: number | null; band: Band };

/** Cost to the company of one person's month: gross pay plus the employer's PF, ESIC and LWF. */
const companyCost = (p: ReturnType<typeof computePay>) => p.gross + p.pf + p.esicEr + p.lwfEr;

export function economics(data: Data, month: string) {
  const attended = new Set((data.attendance ?? []).filter((a) => a.month === month).map((a) => a.employeeId));
  const cost = new Map<string, { cost: number; people: number }>();
  for (const e of data.employees) {
    if (!attended.has(e.id)) continue;
    const c = cost.get(e.siteId as string) ?? { cost: 0, people: 0 };
    c.cost += companyCost(computePay(payData(data), e, month)); c.people++;
    cost.set(e.siteId as string, c);
  }
  const bills = data.bills.filter((b) => b.month === month);
  const revenueByName = new Map<string, number>();
  for (const b of bills) for (const l of (b.lines ?? []) as Row[]) revenueByName.set(l.site as string, (revenueByName.get(l.site as string) ?? 0) + Number(l.amount || 0));
  const billedIds = new Set(bills.flatMap((b) => (b.siteIds ?? []) as string[]));
  const rows: Economics[] = [];
  let overhead = 0;
  for (const s of data.sites) {
    const c = cost.get(s.id);
    if (!s.customerId) { overhead += c?.cost ?? 0; continue; }
    if (!c) continue;
    const billed = billedIds.has(s.id), revenue = revenueByName.get(s.name) ?? 0, margin = revenue - c.cost;
    const pct = billed && revenue ? Math.round((margin / revenue) * 1000) / 10 : null;
    rows.push({ id: s.id, site: s.name, customerId: s.customerId, client: byId(data.customers, s.customerId)?.name ?? "", people: c.people, billed, revenue, cost: c.cost, margin: billed ? margin : 0, pct, band: !billed ? "Not billed" : (pct ?? 0) < 0 ? "Loss" : (pct ?? 0) < 10 ? "Thin" : "Healthy" });
  }
  return { rows, overhead, billedSites: rows.filter((r) => r.billed).length, sites: rows.length };
}

export type ClientEconomics = { id: string; client: string; sites: number; revenue: number; cost: number; margin: number; pct: number | null; band: Band };
export function byClient(rows: Economics[]): ClientEconomics[] {
  const map = new Map<string, Economics[]>();
  for (const r of rows) map.set(r.customerId, [...(map.get(r.customerId) ?? []), r]);
  return Array.from(map, ([id, list]) => {
    const billed = list.filter((r) => r.billed);
    const revenue = sum(billed, (r) => r.revenue), cost = sum(billed, (r) => r.cost), margin = revenue - cost;
    const pct = revenue ? Math.round((margin / revenue) * 1000) / 10 : null;
    return { id, client: list[0].client, sites: list.length, revenue, cost, margin, pct, band: !billed.length ? "Not billed" : (pct ?? 0) < 0 ? "Loss" : (pct ?? 0) < 10 ? "Thin" : "Healthy" } as ClientEconomics;
  });
}

/** The latest month in which every client site was billed; failing that, the latest month with any bills. */
export function reportMonth(data: Data): string {
  const billable = data.sites.filter((s) => s.customerId && data.employees.some((e) => e.siteId === s.id && e.status !== "Left")).map((s) => s.id);
  for (let o = -1; o >= -6; o--) {
    const m = monthOf(o), billed = new Set(data.bills.filter((b) => b.month === m).flatMap((b) => (b.siteIds ?? []) as string[]));
    if (billable.length && billable.every((id) => billed.has(id))) return m;
  }
  return data.bills.map((b) => b.month as string).sort().at(-1) ?? monthOf(-1);
}

// ------------------------------------------------------------------ Who owes what

export type Ageing = {
  id: string; client: string; contact: string; phone: string; email: string; notDue: number; d30: number; d60: number; d60plus: number; older: number;
  total: number; overdue: number; oldestDays: number; lastReminder: string; bills: number;
};

const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from.slice(0, 10)}T00:00:00`).getTime()) / 86_400_000);

export function ageing(data: Data): Ageing[] {
  const today = isoDate();
  return data.customers.map((c) => {
    const a = { notDue: 0, d30: 0, d60: 0, d60plus: 0 };
    let oldest = 0, count = 0;
    for (const b of data.bills.filter((x) => x.customerId === c.id)) {
      const bal = balance(data, b);
      if (bal <= 0) continue;
      count++;
      const late = b.dueDate ? daysBetween(String(b.dueDate), today) : 0;
      oldest = Math.max(oldest, late);
      if (late <= 0) a.notDue += bal; else if (late <= 30) a.d30 += bal; else if (late <= 60) a.d60 += bal; else a.d60plus += bal;
    }
    // The opening balance and notes not tied to a bill are older than anything raised here
    const older = Math.max(0, Number(c.openingBalance || 0) + sum((data.creditNotes ?? []).filter((n) => n.customerId === c.id && !n.billId), (n) => (n.type === "Debit note" ? 1 : -1) * (Number(n.taxable || 0) + Number(n.gst || 0))));
    const total = a.notDue + a.d30 + a.d60 + a.d60plus + older;
    const overdue = a.d30 + a.d60 + a.d60plus + older;
    return { id: c.id, client: c.name as string, contact: String(c.contact ?? ""), phone: String(c.phone ?? ""), email: String(c.email ?? ""), ...a, d60plus: a.d60plus + older, older, total, overdue, oldestDays: older ? Math.max(oldest, 91) : oldest, lastReminder: String(c.lastReminderAt ?? ""), bills: count };
  }).filter((r) => r.total > 0).sort((x, y) => y.overdue - x.overdue || y.total - x.total);
}

export const ageingTotals = (rows: Ageing[]) => ({ notDue: sum(rows, (r) => r.notDue), d30: sum(rows, (r) => r.d30), d60: sum(rows, (r) => r.d60), d60plus: sum(rows, (r) => r.d60plus), total: sum(rows, (r) => r.total), overdue: sum(rows, (r) => r.overdue) });

// ------------------------------------------------------------------ Things that could hurt

const daysTo = (date: unknown) => (date ? daysBetween(isoDate(), String(date)) : null);

export function risks(data: Data, branch = "") {
  const staff = data.employees.filter((e) => e.status !== "Left" && (!branch || e.branch === branch));
  const policeExpired = staff.filter((e) => { const d = daysTo(e.policeValidTill); return d !== null && d < 0; }).length;
  const policeSoon = staff.filter((e) => { const d = daysTo(e.policeValidTill); return d !== null && d >= 0 && d <= 30; }).length;
  const licence = staff.filter((e) => { const d = daysTo(e.licenceValidTill); return d !== null && d <= 30; }).length;
  const contracts = (data.contracts ?? []).filter((c) => { const d = daysTo(c.endDate); return d !== null && d <= 60; }).length;
  return { policeExpired, policeSoon, licence, contracts };
}
