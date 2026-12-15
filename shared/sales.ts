// Daily sales numbers: what each person of the Sales team reports at the end of the day
// (calls, CD, follow-ups, orders, order value, demos) and how they add up. Pure functions, no database.
import { z } from "zod";
import { addDays, istDate } from "./istDate";

export const SALES_PRODUCTS = [
  { id: "razorveda", label: "Razorveda" },
  { id: "agentix", label: "Agentix" },
] as const;
export type SalesProduct = (typeof SALES_PRODUCTS)[number]["id"];
export const productLabel = (id: string) => SALES_PRODUCTS.find((p) => p.id === id)?.label ?? id;
/** The product a daily report is most likely about, from the title of its story. */
export const guessProduct = (title: string | null | undefined): SalesProduct => (/agentix/i.test(title || "") ? "agentix" : "razorveda");

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
// A blank box means "not reported"; "10,348" and "₹10348" are numbers
const blank = (v: unknown) => (v === "" || v === undefined || v === null ? null : v);
const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[,\s₹]/g, "") : v);
const count = z.preprocess((v) => { const b = blank(v); return b === null ? null : Number(clean(b)); }, z.number({ invalid_type_error: "Enter a number" }).int("Use a whole number").min(0, "Cannot be below 0").max(1_000_000).nullable());
const money = z.preprocess((v) => { const b = blank(v); return b === null ? null : Number(clean(b)); }, z.number({ invalid_type_error: "Enter a number" }).min(0, "Cannot be below 0").max(1_000_000_000).nullable());

export const salesReportInputSchema = z.object({
  product: z.enum(["razorveda", "agentix"]),
  reportDate: ymd,
  calls: count.optional(),
  connected: count.optional(), // "CD"
  followUps: count.optional(),
  converted: count.optional(),
  orders: count.optional(), // orders taken (Agentix: deals closed)
  orderValue: money.optional(),
  demosBooked: count.optional(),
  demosDone: count.optional(),
  targetValue: money.optional(),
  reason: z.string().trim().max(1000).nullish(),
  notes: z.string().trim().max(2000).nullish(),
}).superRefine((v, ctx) => {
  const any = [v.calls, v.connected, v.followUps, v.converted, v.orders, v.orderValue, v.demosBooked, v.demosDone].some((n) => n !== null && n !== undefined);
  if (!any) ctx.addIssue({ code: "custom", message: "Enter at least one number", path: ["calls"] });
});
export type SalesReportInput = z.infer<typeof salesReportInputSchema>;

/** One filed report, as the dashboard receives it. */
export type SalesRow = {
  id: string; storyId: string | null; storyTitle?: string | null;
  userId: string | null; userName: string; reportDate: string; product: string;
  calls: number | null; connected: number | null; followUps: number | null; converted?: number | null; orders: number | null;
  orderValue: string | number | null; demosBooked: number | null; demosDone: number | null; targetValue: string | number | null;
  reason: string | null; notes?: string | null; source?: string;
};

export type Totals = { reports: number; calls: number; connected: number; followUps: number; converted: number; orders: number; orderValue: number; demosBooked: number; demosDone: number; targetValue: number };
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export const emptyTotals = (): Totals => ({ reports: 0, calls: 0, connected: 0, followUps: 0, converted: 0, orders: 0, orderValue: 0, demosBooked: 0, demosDone: 0, targetValue: 0 });

export function sumRows(rows: SalesRow[]): Totals {
  const t = emptyTotals();
  for (const r of rows) {
    t.reports++; t.calls += n(r.calls); t.connected += n(r.connected); t.followUps += n(r.followUps); t.converted += n(r.converted); t.orders += n(r.orders);
    t.orderValue += n(r.orderValue); t.demosBooked += n(r.demosBooked); t.demosDone += n(r.demosDone); t.targetValue += n(r.targetValue);
  }
  return t;
}

const METRICS = ["calls", "connected", "followUps", "converted", "orders", "orderValue", "demosBooked", "demosDone", "targetValue"] as const;
const has = (v: unknown) => v !== null && v !== undefined && v !== "";

export type TeamMismatch = { reportDate: string; product: string; leadValue: number; memberValue: number; diff: number };

/**
 * The Sales team lead's report for a day and product IS the team's score; the members' own reports are the breakdown
 * that has to add up to it. So the team's numbers are the lead's (a number the lead left out is the sum of the members'),
 * never the lead plus the members. `mismatches` lists the days where the members' order value does not match the lead's.
 */
export function mergeTeam(rows: SalesRow[], leadIds: string[]): { team: SalesRow[]; mismatches: TeamMismatch[] } {
  const leads = new Set(leadIds);
  const slots = new Map<string, SalesRow[]>();
  for (const r of rows) slots.set(`${r.reportDate}|${r.product}`, [...(slots.get(`${r.reportDate}|${r.product}`) ?? []), r]);
  const team: SalesRow[] = [];
  const mismatches: TeamMismatch[] = [];
  for (const [key, list] of Array.from(slots)) {
    const [reportDate, product] = key.split("|");
    const lead = list.filter((r) => r.userId && leads.has(r.userId));
    const members = list.filter((r) => !(r.userId && leads.has(r.userId)));
    const merged: any = { id: key, storyId: null, userId: null, userName: lead.length ? "Team total" : "Team", reportDate, product, reason: null };
    for (const m of METRICS) {
      const fromLead = lead.filter((r) => has((r as any)[m]));
      merged[m] = fromLead.length ? fromLead.reduce((a, r) => a + n((r as any)[m]), 0) : members.some((r) => has((r as any)[m])) ? members.reduce((a, r) => a + n((r as any)[m]), 0) : null;
    }
    team.push(merged);
    if (lead.some((r) => has(r.orderValue)) && members.some((r) => has(r.orderValue))) {
      const leadValue = lead.reduce((a, r) => a + n(r.orderValue), 0), memberValue = members.reduce((a, r) => a + n(r.orderValue), 0);
      if (Math.abs(leadValue - memberValue) >= 0.5) mismatches.push({ reportDate, product, leadValue, memberValue, diff: leadValue - memberValue });
    }
  }
  return { team, mismatches: mismatches.sort((a, b) => b.reportDate.localeCompare(a.reportDate) || a.product.localeCompare(b.product)) };
}

export type PersonTotals = Totals & { key: string; userId: string | null; userName: string; days: number; lastDate: string; rows: SalesRow[] };
/** One line per person, best order value first. `days` = how many different days they reported. */
export function byPerson(rows: SalesRow[]): PersonTotals[] {
  const groups = new Map<string, SalesRow[]>();
  for (const r of rows) {
    const key = r.userId || `name:${r.userName}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return Array.from(groups, ([key, list]) => ({
    ...sumRows(list), key, userId: list[0].userId, userName: list[0].userName,
    days: new Set(list.map((r) => r.reportDate)).size,
    lastDate: list.reduce((a, r) => (r.reportDate > a ? r.reportDate : a), ""),
    rows: [...list].sort((a, b) => b.reportDate.localeCompare(a.reportDate) || a.product.localeCompare(b.product)),
  })).sort((a, b) => b.orderValue - a.orderValue || a.userName.localeCompare(b.userName));
}

export function byProduct(rows: SalesRow[]): { product: string; totals: Totals }[] {
  return SALES_PRODUCTS.map((p) => ({ product: p.id as string, totals: sumRows(rows.filter((r) => r.product === p.id)) }))
    .concat(rows.some((r) => !SALES_PRODUCTS.some((p) => p.id === r.product)) ? [{ product: "other", totals: sumRows(rows.filter((r) => !SALES_PRODUCTS.some((p) => p.id === r.product))) }] : []);
}

/** Every day of the range (zero-filled) with that day's totals, for the chart. */
export function byDay(rows: SalesRow[], from: string, to: string): { date: string; totals: Totals }[] {
  const out: { date: string; totals: Totals }[] = [];
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) out.push({ date: d, totals: sumRows(rows.filter((r) => r.reportDate === d)) });
  return out;
}

export type SalesPeriod = "today" | "yesterday" | "week" | "month" | "lastMonth" | "custom";
export const SALES_PERIODS: { id: SalesPeriod; label: string }[] = [
  { id: "today", label: "Today" }, { id: "yesterday", label: "Yesterday" }, { id: "week", label: "This week" },
  { id: "month", label: "This month" }, { id: "lastMonth", label: "Last month" }, { id: "custom", label: "Pick dates" },
];

/** India dates, both ends included. Weeks start on Monday. */
export function salesRange(period: SalesPeriod, custom?: { from: string; to: string }, now: Date | number = Date.now()): { from: string; to: string } {
  const today = istDate(now);
  if (period === "today") return { from: today, to: today };
  if (period === "yesterday") { const y = addDays(today, -1); return { from: y, to: y }; }
  if (period === "week") { const dow = new Date(today + "T00:00:00Z").getUTCDay(); return { from: addDays(today, -((dow + 6) % 7)), to: today }; }
  if (period === "month") return { from: today.slice(0, 8) + "01", to: today };
  if (period === "lastMonth") {
    const first = new Date(today.slice(0, 8) + "01T00:00:00Z");
    first.setUTCMonth(first.getUTCMonth() - 1);
    const from = first.toISOString().slice(0, 10);
    const next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1);
    return { from, to: addDays(next.toISOString().slice(0, 10), -1) };
  }
  const a = custom?.from || today, b = custom?.to || today;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

export const daysIn = (r: { from: string; to: string }) => Math.round((Date.parse(r.to + "T00:00:00Z") - Date.parse(r.from + "T00:00:00Z")) / 86_400_000) + 1;
/** The stretch of the same length right before this one (for "vs before"). */
export function previousRange(r: { from: string; to: string }): { from: string; to: string } {
  const len = daysIn(r);
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}
/** Percent change, or null when there is nothing to compare with. */
export const changePct = (now: number, before: number): number | null => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** One thing a person did in the Lead Desk, as needed to count a day's numbers. `repeat` = the lead had been contacted before. */
export type DeskDayAct = { leadId: string; kind: string; outcome: string | null; statusAfter: string | null; repeat: boolean };
export type DeskDayNumbers = { calls: number; connected: number; followUps: number; demosBooked: number; demosDone: number; orders: number };

/**
 * A day's report numbers, counted from what the person did in the Lead Desk:
 * calls = calls made; CD = calls where the person was reached; follow-ups = calls and WhatsApp messages to leads already contacted
 * before; demos booked / done / deals closed = leads the person moved to that stage that day (each lead once).
 * Deal value and target cannot be known from the Desk, so people still type those.
 */
export function deskDayNumbers(acts: DeskDayAct[]): DeskDayNumbers {
  const moved = (s: string) => new Set(acts.filter((a) => a.statusAfter === s).map((a) => a.leadId)).size;
  const calls = acts.filter((a) => a.kind === "call");
  return {
    calls: calls.length,
    connected: calls.filter((a) => a.outcome === "Connected").length,
    followUps: acts.filter((a) => (a.kind === "call" || a.kind === "whatsapp") && a.repeat).length,
    demosBooked: moved("Demo Booked"), demosDone: moved("Demo Done"), orders: moved("Won"),
  };
}
