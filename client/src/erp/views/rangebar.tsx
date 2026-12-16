// The date picker for the dashboards: quick choices, or any two dates up to a year apart.
import { ArrowRight, CalendarRange } from "lucide-react";
import { cn } from "@/lib/utils";
import { Link } from "wouter";
import { Data, isoDate, niceDate, sum } from "../lib";
import { average, coverByDay } from "../forecast";
import { addDays, PRESETS, setRange, useRange, useRangeState } from "../range";
import { inputClass } from "../ui";

export function RangeBar({ className }: { className?: string }) {
  const state = useRangeState(), range = useRange();
  const today = isoDate();
  return (
    <div className={cn("space-y-2 rounded-xl border bg-card p-3", className)} role="group" aria-label="Date range">
      <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] sm:flex-wrap">
        <CalendarRange className="mr-1 h-4 w-4 text-muted-foreground" aria-hidden />
        {PRESETS.map((p) => (
          <button key={p.key} aria-pressed={state.preset === p.key} onClick={() => setRange({ preset: p.key, ...(p.key === "custom" ? { from: range.from, to: range.to } : {}) })}
            className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", state.preset === p.key ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary")}>{p.label}</button>
        ))}
      </div>
      {state.preset === "custom" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">From <input aria-label="From date" type="date" className={cn(inputClass, "w-40")} max={today} min={addDays(range.to, -366)} value={range.from} onChange={(e) => setRange({ preset: "custom", from: e.target.value, to: range.to })} /></label>
          <label className="flex items-center gap-2">To <input aria-label="To date" type="date" className={cn(inputClass, "w-40")} max={today} value={range.to} onChange={(e) => setRange({ preset: "custom", from: range.from, to: e.target.value })} /></label>
          <span className="text-xs text-muted-foreground">Up to one year.</span>
        </div>
      )}
      <div className="text-xs text-muted-foreground">{`Showing ${range.days === 1 ? niceDate(range.from) : `${niceDate(range.from)} to ${niceDate(range.to)}`} · ${range.days} day${range.days === 1 ? "" : "s"}`}</div>
    </div>
  );
}

const money = (v: number) => (Math.abs(v) >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : Math.abs(v) >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${Math.round(v).toLocaleString("en-IN")}`);

/** A one-line summary of the chosen period for the home page, with a way into the full trends and forecast. */
export function PeriodStrip({ data, forecast }: { data: Data; forecast: boolean }) {
  const range = useRange();
  const inside = (d: unknown) => String(d).slice(0, 10) >= range.from && String(d).slice(0, 10) <= range.to;
  const billed = sum(data.bills.filter((b) => inside(b.date)), (b) => b.taxable), cash = sum((data.receipts ?? []).filter((r) => inside(r.date)), (r) => r.amount);
  const cover = average(coverByDay(data, range.from, range.to));
  const joined = data.employees.filter((e) => inside(e.doj)).length, left = data.employees.filter((e) => e.dol && inside(e.dol)).length;
  const cells: [string, string, string][] = [["Billed", money(billed), "before GST"], ["Collected", money(cash), "money received"], ["People present", cover === null ? "No data" : `${cover}%`, "average cover"], ["Headcount change", `${joined - left >= 0 ? "+" : ""}${joined - left}`, `${joined} joined · ${left} left`]];
  return (
    <div className="space-y-2">
      <RangeBar />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {cells.map(([label, value, note]) => <div key={label} className="rounded-xl border bg-card p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="text-xl font-semibold tabular-nums">{value}</div><div className="text-xs text-muted-foreground">{note}</div></div>)}
        {forecast && <Link href="/billing/forecast" className="flex items-center justify-between gap-2 rounded-xl border border-primary bg-primary/5 p-3 text-sm font-medium text-primary hover:bg-primary/10">See the forecast and plan <ArrowRight className="h-4 w-4" /></Link>}
      </div>
    </div>
  );
}
