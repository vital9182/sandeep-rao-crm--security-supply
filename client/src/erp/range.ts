// One date range for the dashboards: today, this week, last month, 3 / 6 / 12 months, or any dates up to a year.
// It is kept in one place so the home page, the forecast screen and the voice assistant all follow the same choice.
import { useSyncExternalStore } from "react";
import { isoDate } from "./lib";

export type Preset = "today" | "week" | "month" | "last_month" | "3_months" | "6_months" | "12_months" | "custom";
export type RangeState = { preset: Preset; from: string; to: string };
export const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "Today" }, { key: "week", label: "This week" }, { key: "month", label: "This month" }, { key: "last_month", label: "Last month" },
  { key: "3_months", label: "Last 3 months" }, { key: "6_months", label: "Last 6 months" }, { key: "12_months", label: "Last 12 months" }, { key: "custom", label: "Pick dates" },
];

const KEY = "erp-range";
const listeners = new Set<() => void>();
const valid = (s: unknown): s is RangeState => !!s && typeof s === "object" && PRESETS.some((p) => p.key === (s as any).preset);
const load = (): RangeState => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (valid(s)) return s; } catch { /* first visit */ } return { preset: "month", from: "", to: "" }; };
let current = load();

export function setRange(next: Partial<RangeState> & { preset: Preset }) {
  const keep = next.preset === "custom" ? { from: next.from ?? current.from, to: next.to ?? current.to } : { from: "", to: "" };
  current = { preset: next.preset, ...keep };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private window */ }
  listeners.forEach((f) => f());
}
export const useRangeState = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => current, () => current);

const at = (y: number, m: number, d: number) => isoDate(new Date(y, m, d));
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoDate(d); };
export const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86_400_000);

export type Range = { preset: Preset; from: string; to: string; days: number; label: string; months: string[]; previous: { from: string; to: string } };

/** The dates a choice stands for. A custom range is kept to a year and never reaches past today. */
export function resolve(s: RangeState): Range {
  const t = new Date(), today = isoDate(t), y = t.getFullYear(), m = t.getMonth();
  let from = today, to = today, label = PRESETS.find((p) => p.key === s.preset)!.label;
  if (s.preset === "week") from = addDays(today, -((t.getDay() + 6) % 7));
  else if (s.preset === "month") from = at(y, m, 1);
  else if (s.preset === "last_month") { from = at(y, m - 1, 1); to = at(y, m, 0); }
  else if (s.preset === "3_months") from = at(y, m - 2, 1);
  else if (s.preset === "6_months") from = at(y, m - 5, 1);
  else if (s.preset === "12_months") from = at(y, m - 11, 1);
  else if (s.preset === "custom") {
    from = s.from || at(y, m, 1); to = s.to || today;
    if (to < from) [from, to] = [to, from];
    if (to > today) to = today;
    if (daysBetween(from, to) > 366) from = addDays(to, -366);
    label = `${from} to ${to}`;
  }
  const days = daysBetween(from, to) + 1;
  const months: string[] = [];
  for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00`); isoDate(d).slice(0, 7) <= to.slice(0, 7); d.setMonth(d.getMonth() + 1)) months.push(isoDate(d).slice(0, 7));
  const prevTo = addDays(from, -1);
  return { preset: s.preset, from, to, days, label, months, previous: { from: addDays(prevTo, -(days - 1)), to: prevTo } };
}

export const useRange = () => resolve(useRangeState());
