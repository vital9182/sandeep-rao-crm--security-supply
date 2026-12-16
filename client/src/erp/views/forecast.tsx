// Trends & Forecast: pick any period, see what happened, see where the business is heading, and try plans before committing.
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Lightbulb, Target } from "lucide-react";
import { Area, Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Screen } from "@shared/erp/modules";
import { isoDate, niceMonth, sum, useData } from "../lib";
import { Badge, Select } from "../ui";
import { ageing, ageingTotals, BUSINESS_COLLECTIONS, coverage, coverageTotals, economics } from "../analytics";
import { addDays } from "../range";
import { average, coverByDay, lastBilledMonth, monthly, monthsFrom, NO_PLAN, outlook, Plan, priceFor, shiftMonth, simulate } from "../forecast";
import { ChartTip, Kpi, Loading, Section, short, useLater } from "./insights";
import { RangeBar } from "./rangebar";
import { ExplainForecast } from "./aibrief";
import { useRange } from "../range";

const GREEN = "#047857", AMBER = "#b45309", RED = "#b91c1c", GREY = "#64748b", ORANGE = "hsl(var(--primary))";
const pctText = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
const change = (now: number, before: number) => (before ? ((now - before) / before) * 100 : null);

function Delta({ now, before }: { now: number; before: number }) {
  const c = change(now, before);
  if (c === null || !isFinite(c)) return <span>no earlier period to compare</span>;
  const Icon = c > 0.5 ? ArrowUpRight : c < -0.5 ? ArrowDownRight : ArrowRight;
  return <span className="inline-flex items-center gap-0.5"><Icon className="h-3 w-3" /> {`${pctText(c)} against the period before`}</span>;
}

function Slider({ label, value, onChange, min, max, step = 1, unit, hint }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit: string; hint: string }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="flex items-center justify-between gap-2"><span className="font-medium">{label}</span><span className="tabular-nums text-primary">{`${value > 0 && min < 0 ? "+" : ""}${value}${unit}`}</span></span>
      <input type="range" aria-label={label} className="w-full accent-[hsl(var(--primary))]" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </label>
  );
}

export function Forecast(_: { screen: Screen }) {
  const { data, loading } = useData(["bills", "receipts", "creditNotes", ...BUSINESS_COLLECTIONS]);
  const range = useRange();
  const [horizon, setHorizon] = useState("6");
  const [plan, setPlan] = useState<Plan>(NO_PLAN);
  const [target, setTarget] = useState(15);

  // The heavy part (real staff cost of the latest fully billed month) runs after the page has painted
  const base = useLater(() => {
    if (loading) return null;
    const last = lastBilledMonth(data), eco = economics(data, last);
    const office = data.employees.filter((e) => e.status !== "Left" && !data.sites.find((s) => s.id === e.siteId)?.customerId).length;
    const people = sum(eco.rows, (r) => r.people) + office;
    return { last, eco, costPerHead: people ? (sum(eco.rows, (r) => r.cost) + eco.overhead) / people : 0, cover: coverageTotals(coverage(data)), age: ageingTotals(ageing(data)) };
  }, [data, loading]);

  const months = useMemo(() => {
    const first = range.months[0] < shiftMonth(isoDate().slice(0, 7), -5) ? range.months[0] : shiftMonth(isoDate().slice(0, 7), -5);
    return monthsFrom(first, isoDate().slice(0, 7));
  }, [range]);
  const money = useMemo(() => (loading ? [] : monthly(data, months).map((m) => ({ name: niceMonth(m.month), "Billed incl. GST": Math.round(m.gross), Collected: Math.round(m.collected) }))), [data, loading, months]);

  const cover = useMemo(() => {
    if (loading) return null;
    const today = isoDate(), longRange = range.days > 92;
    const from = longRange ? range.from : range.from < addDays(today, -13) ? range.from : addDays(today, -13);
    const days = coverByDay(data, from, range.to);
    const inside = days.filter((d) => d.date >= range.from && d.date <= range.to);
    if (!longRange) return { days: days.map((d) => ({ name: d.label, "People present %": d.cover })), avg: average(inside), daily: true, any: days.some((d) => d.cover !== null) };
    const byMonth = range.months.map((m) => ({ name: niceMonth(m), "People present %": average(days.filter((d) => d.date.slice(0, 7) === m)) }));
    return { days: byMonth, avg: average(inside), daily: false, any: byMonth.some((m) => m["People present %"] !== null) };
  }, [data, loading, range]);

  const kpi = useMemo(() => {
    if (loading) return null;
    const inside = (d: unknown, a: string, b: string) => String(d).slice(0, 10) >= a && String(d).slice(0, 10) <= b;
    const billed = (a: string, b: string) => sum(data.bills.filter((x) => inside(x.date, a, b)), (x) => x.taxable);
    const cash = (a: string, b: string) => sum((data.receipts ?? []).filter((x) => inside(x.date, a, b)), (x) => x.amount);
    const joined = data.employees.filter((e) => inside(e.doj, range.from, range.to)).length, left = data.employees.filter((e) => e.dol && inside(e.dol, range.from, range.to)).length;
    return {
      billed: billed(range.from, range.to), billedBefore: billed(range.previous.from, range.previous.to), cash: cash(range.from, range.to), cashBefore: cash(range.previous.from, range.previous.to),
      joined, left, heads: data.employees.filter((e) => e.status !== "Left").length,
    };
  }, [data, loading, range]);

  const out = useMemo(() => (base ? outlook(data, base.costPerHead, Number(horizon)) : null), [data, base, horizon]);
  const sim = out ? simulate(out, plan) : null;
  const need = out ? priceFor(out, plan, target) : null;

  if (loading || !base || !out || !sim || !kpi || !cover) return <Loading what="trends and forecast" />;

  const hist = out.history.map((h) => ({ name: niceMonth(h.month), Actual: Math.round(h.billed) }));
  const chart = [
    ...hist.map((h, i) => ({ ...h, ...(i === hist.length - 1 ? { Forecast: h.Actual, floor: h.Actual, spread: 0 } : {}) })),
    ...out.future.map((f) => ({ name: niceMonth(f.month), Forecast: Math.round(f.billed), floor: Math.round(f.low), spread: Math.round(f.high - f.low) })),
  ];
  const next = out.future[0], end = out.future.at(-1)!;
  const first = out.history[0], lastH = out.history.at(-1)!;
  const marginNow = lastH.billed ? ((lastH.billed - lastH.headcount * out.costPerHead) / lastH.billed) * 100 : 0;
  const nextBilled = sum(out.future.slice(0, 3), (f) => f.billed), nextCash = sum(out.future.slice(0, 3), (f) => f.cash);
  const losing = base.eco.rows.filter((r) => r.band === "Loss").length, thin = base.eco.rows.filter((r) => r.band === "Thin").length;
  const planChanged = JSON.stringify(plan) !== JSON.stringify(NO_PLAN);
  const gap = sim.margin - sim.base.margin;

  const notes: { tone: "red" | "amber" | "green"; text: string; href?: string; action?: string }[] = [
    { tone: out.billedFit.growthPct >= 0 ? "green" : "red", text: `Billing has ${out.billedFit.growthPct >= 0 ? "grown" : "fallen"} about ${Math.abs(out.billedFit.growthPct).toFixed(1)}% a month over the last ${out.basis} months (${short(first.billed)} to ${short(lastH.billed)}). If that carries on you will bill about ${short(next.billed)} in ${niceMonth(next.month)} and ${short(end.billed)} by ${niceMonth(end.month)}.` },
    { tone: end.pct < 10 ? "amber" : "green", text: `One person costs you about ${short(out.costPerHead)} a month and brings in about ${short(out.perHead)}. With headcount going from ${lastH.headcount.toLocaleString("en-IN")} to ${end.headcount.toLocaleString("en-IN")}, the margin is expected at ${end.pct.toFixed(1)}% by ${niceMonth(end.month)} (about ${marginNow.toFixed(1)}% now).` },
    { tone: base.age.overdue > 0 ? "amber" : "green", href: "/billing/collections", action: "Collect", text: `Clients pay in about ${out.collection.days} days on average and ${Math.round(out.collection.rate * 100)}% of older bills are paid. ${short(base.age.overdue)} is overdue today (${short(base.age.d60plus)} over 60 days). Collecting it is the quickest way to improve cash.` },
    ...(base.cover.short ? [{ tone: "amber" as const, href: "/operations/coverage", action: "Fill gaps", text: `${base.cover.short} site(s) are short-staffed today (${base.cover.pct}% cover). Fill these gaps before hiring more: you are paying for the shift but not delivering it.` }] : []),
    ...(losing + thin ? [{ tone: (losing ? "red" : "amber") as "red" | "amber", href: "/billing/profit", action: "See sites", text: `${losing} site(s) lose money and ${thin} earn under 10% in ${niceMonth(base.last)}. Re-pricing these at renewal improves the margin without any new clients.` }] : []),
  ];

  return (
    <div className="space-y-4">
      <RangeBar />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Billed (before GST)" value={short(kpi.billed)} note={<Delta now={kpi.billed} before={kpi.billedBefore} />} />
        <Kpi label="Money collected" value={short(kpi.cash)} note={<Delta now={kpi.cash} before={kpi.cashBefore} />} />
        <Kpi label="People present, average" value={cover.avg === null ? "No data" : `${cover.avg}%`} tone={cover.avg === null ? undefined : cover.avg < 85 ? "amber" : "green"} note="of those who should be on duty" />
        <Kpi label="People on the rolls" value={kpi.heads.toLocaleString("en-IN")} note={`${kpi.joined} joined · ${kpi.left} left in this period`} />
        <Kpi label="Overdue now" value={short(base.age.overdue)} tone={base.age.d60plus ? "red" : base.age.overdue ? "amber" : "green"} note={`${short(base.age.d60plus)} over 60 days`} />
        <Kpi label={`Expected billing, next 3 months`} value={short(nextBilled)} tone={out.billedFit.growthPct >= 0 ? "green" : "amber"} note={`about ${short(nextCash)} cash expected`} />
      </div>
      {range.days < 28 && <p className="-mt-2 text-xs text-muted-foreground">Bills are raised once a month, so money figures for a short period count the invoices dated inside it. Choose a month or longer for the full picture.</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Billed and collected, by month" action={<span className="text-xs text-muted-foreground">includes GST</span>}>
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={money} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => (v ? short(v) : "0")} tick={{ fontSize: 12 }} width={72} />
                <Tooltip content={<ChartTip money />} cursor={{ fill: "hsl(var(--muted))" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Billed incl. GST" fill={ORANGE} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Collected" fill={GREEN} radius={[4, 4, 0, 0]} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Section>
        <Section title={cover.daily ? "People present, day by day" : "People present, by month"} action={<span className="text-xs text-muted-foreground">{cover.daily && range.days < 14 ? "shown for at least 14 days" : "% of those due on duty"}</span>}>
          {cover.any ? (
            <div style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={cover.days} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                  <YAxis unit="%" domain={[60, 100]} tick={{ fontSize: 12 }} width={44} />
                  <Tooltip content={<ChartTip />} />
                  <Line type="monotone" dataKey="People present %" stroke={ORANGE} strokeWidth={2} dot={cover.days.length < 20} connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="py-10 text-center text-sm text-muted-foreground">Attendance has not been recorded for this period.</p>}
        </Section>
      </div>

      <Section title="Where the business is heading" action={<Select label="Look ahead" className="w-40" value={horizon} onChange={setHorizon} options={[{ value: "3", label: "Next 3 months" }, { value: "6", label: "Next 6 months" }, { value: "12", label: "Next 12 months" }]} />}>
        <div style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chart} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis tickFormatter={(v) => (v ? short(v) : "0")} tick={{ fontSize: 12 }} width={72} domain={["auto", "auto"]} />
              <Tooltip content={<ChartTip money />} />
              <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => (v === "floor" || v === "spread" ? "" : v)} />
              <Area dataKey="floor" stackId="band" stroke="none" fill="transparent" legendType="none" isAnimationActive={false} />
              <Area dataKey="spread" stackId="band" name="Likely range" stroke="none" fill={ORANGE} fillOpacity={0.15} isAnimationActive={false} />
              <Line type="monotone" dataKey="Actual" stroke={GREY} strokeWidth={2.5} dot={false} connectNulls />
              <Line type="monotone" dataKey="Forecast" stroke={ORANGE} strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3 }} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{`Billing before GST. Grey is what was billed in the last ${out.basis} fully billed months; the dashed line carries the same trend forward, and the shaded band is the range it is likely to fall in. ${niceMonth(out.last)} is the latest month in which every site was billed; later months are still being billed.`}</p>

        <div className="mt-3 overflow-x-auto rounded-md border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr><th className="p-2">Month</th><th className="p-2 text-right">Expected billing</th><th className="p-2 text-right">Staff cost</th><th className="p-2 text-right">Margin</th><th className="p-2 text-right">People</th><th className="p-2 text-right">Cash expected</th></tr></thead>
            <tbody className="divide-y">
              {out.future.map((f) => (
                <tr key={f.month}>
                  <td className="p-2 font-medium">{niceMonth(f.month)}{f.month < isoDate().slice(0, 7) && <span className="ml-1 text-xs font-normal text-muted-foreground">{"(still being billed)"}</span>}</td>
                  <td className="p-2 text-right tabular-nums">{short(f.billed)} <span className="text-xs text-muted-foreground">({short(f.low)}–{short(f.high)})</span></td>
                  <td className="p-2 text-right tabular-nums">{short(f.cost)}</td>
                  <td className="p-2 text-right tabular-nums"><Badge text={`${f.pct.toFixed(1)}%`} tone={f.pct < 0 ? "red" : f.pct < 10 ? "amber" : "green"} /> <span className="ml-1">{short(f.margin)}</span></td>
                  <td className="p-2 text-right tabular-nums">{f.headcount.toLocaleString("en-IN")}</td>
                  <td className="p-2 text-right tabular-nums">{short(f.cash)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{`Staff cost is people × what one person cost last month, including employer PF, ESIC and LWF (the cost for the last fully billed month, ${niceMonth(base.last)}, is worked out from real attendance and salary). Cash expected follows the way clients have paid so far. This is an estimate from past data, not a promise: new contracts, lost clients and wage changes are not in it. Try them below.`}</p>
      </Section>

      <Section title="Plan it: what if we…?" action={planChanged ? <button className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => setPlan(NO_PLAN)}>Reset</button> : undefined}>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          <Slider label="Change our rates by" value={plan.price} onChange={(price) => setPlan({ ...plan, price })} min={-10} max={15} step={0.5} unit="%" hint="Re-price clients at renewal." />
          <Slider label="Add people each month" value={plan.hires} onChange={(hires) => setPlan({ ...plan, hires })} min={-20} max={60} unit="" hint="Net new people placed at client sites each month." />
          <Slider label="Wages and costs change by" value={plan.wages} onChange={(wages) => setPlan({ ...plan, wages })} min={-5} max={15} step={0.5} unit="%" hint="A wage revision or minimum-wage change." />
          <Slider label="Clients paying on time, extra" value={plan.faster} onChange={(faster) => setPlan({ ...plan, faster })} min={0} max={10} unit=" pts" hint="More of what is billed gets collected." />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label={`Billing, next ${horizon} months`} value={short(sim.billed)} note={planChanged ? `${short(sim.billed - sim.base.billed)} against doing nothing` : "if things carry on"} />
          <Kpi label="Staff cost" value={short(sim.cost)} note={planChanged ? `${short(sim.cost - sim.base.cost)} against doing nothing` : "if things carry on"} />
          <Kpi label="Margin" value={`${sim.pct.toFixed(1)}%`} tone={sim.pct < 0 ? "red" : sim.pct < 10 ? "amber" : "green"} note={`${short(sim.margin)}${planChanged ? ` · ${gap >= 0 ? "+" : ""}${short(gap)} more than doing nothing` : ""}`} />
          <Kpi label="Cash coming in" value={short(sim.cash)} note={planChanged ? `${short(sim.cash - sim.base.cash)} against doing nothing` : "if things carry on"} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3 text-sm">
          <Target className="h-4 w-4 text-primary" aria-hidden />
          <label className="flex items-center gap-2">I want a margin of <input aria-label="Target margin" type="number" min={1} max={60} className="h-9 w-20 rounded-md border bg-card px-2 text-right" value={target} onChange={(e) => setTarget(Math.max(1, Math.min(60, Number(e.target.value) || 0)))} /> %</label>
          <span>{need === null ? "" : need <= 0 ? `Already there: with these choices the margin is above ${target}%.` : `You need to raise rates by about ${need.toFixed(1)}% (all else as chosen above).`}</span>
        </div>
      </Section>

      <Section title="What the numbers say">
        <ExplainForecast facts={{
          period: { label: range.label, from: range.from, to: range.to },
          history: out.history.map((h) => ({ month: h.month, billedBeforeGst: Math.round(h.billed), received: Math.round(h.collected), headcount: h.headcount })),
          forecast: out.future.map((f) => ({ month: f.month, billing: Math.round(f.billed), likelyLow: Math.round(f.low), likelyHigh: Math.round(f.high), staffCost: Math.round(f.cost), marginPct: Math.round(f.pct * 10) / 10, headcount: f.headcount, cashExpected: Math.round(f.cash) })),
          monthlyGrowthPct: Math.round(out.billedFit.growthPct * 10) / 10, costPerPersonPerMonth: Math.round(out.costPerHead), billingPerPersonPerMonth: Math.round(out.perHead),
          clientsPayInDays: out.collection.days, shareOfOlderBillsPaidPct: Math.round(out.collection.rate * 100),
          overdueNow: Math.round(base.age.overdue), overdueOver60Days: Math.round(base.age.d60plus), sitesShortStaffedToday: base.cover.short, coverTodayPct: base.cover.pct, sitesLosingMoney: losing, sitesUnder10PctMargin: thin,
          plan: planChanged ? { ratesChangePct: plan.price, extraPeopleEachMonth: plan.hires, wageChangePct: plan.wages, collectionImprovementPts: plan.faster, billing: Math.round(sim.billed), cost: Math.round(sim.cost), marginPct: Math.round(sim.pct * 10) / 10, marginRupees: Math.round(sim.margin), vsDoingNothingMarginRupees: Math.round(gap), cash: Math.round(sim.cash) } : null,
          targetMarginPct: target, ratesRiseNeededPct: need === null ? null : Math.round(need * 10) / 10,
        }} />
        <ul className="space-y-2">
          {notes.map((n, i) => (
            <li key={i} className="flex gap-2 text-sm">
              {n.tone === "green" ? <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: n.tone === "red" ? RED : AMBER }} aria-hidden />}
              <span>{n.text}{n.href && <> <Link href={n.href} className="whitespace-nowrap font-medium text-primary underline-offset-2 hover:underline">{n.action} →</Link></>}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{`Method: a straight-line trend through the last ${out.basis} fully billed months, with the usual ups and downs shown as a range. Collections: ${out.collection.days} days on average, ${Math.round(out.collection.rate * 100)}% paid.`}</p>
      </Section>
    </div>
  );
}

