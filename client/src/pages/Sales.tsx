import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronDown, ChevronUp, IndianRupee, Loader2, PhoneCall, ShoppingBag, Users, AlertTriangle, MessageSquareWarning, CalendarCheck, Scale } from "lucide-react";
import { format } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useSalesSummary, type SalesSummary } from "@/lib/salesQueries";
import { RestrictedNotice } from "@/components/RestrictedNotice";
import { perms } from "@shared/roles";
import { addDays } from "@shared/istDate";
import {
  SALES_PERIODS, salesRange, previousRange, daysIn, changePct, sumRows, byPerson, byProduct, byDay, productLabel, mergeTeam,
  type SalesPeriod, type SalesRow,
} from "@shared/sales";

const rupees = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const num = (v: number) => v.toLocaleString("en-IN");
const nice = (ymd: string) => format(new Date(ymd + "T12:00:00"), "d MMM");
const rangeText = (r: { from: string; to: string }) => (r.from === r.to ? format(new Date(r.from + "T12:00:00"), "EEE, d MMM yyyy") : `${nice(r.from)} – ${format(new Date(r.to + "T12:00:00"), "d MMM yyyy")}`);

function Delta({ now, before, label }: { now: number; before: number; label: string }) {
  const pct = changePct(now, before);
  if (pct === null) return <span className="text-xs text-muted-foreground">{before === 0 && now === 0 ? `none ${label}` : `no figures for ${label}`}</span>;
  return (
    <span className={cn("text-xs font-medium", pct >= 0 ? "text-green-600 dark:text-green-300" : "text-red-600 dark:text-red-300")}>
      {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}% <span className="font-normal text-muted-foreground">vs {label}</span>
    </span>
  );
}

function Tile({ label, value, sub, icon: Icon, testId, tone }: { label: string; value: string; sub: React.ReactNode; icon: any; testId: string; tone?: string }) {
  return (
    <Card className="macos-card border-none" data-testid={testId}>
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Icon className="h-4 w-4 text-primary shrink-0" />{label}</div>
        <p className={cn("mt-1 text-2xl sm:text-3xl font-bold tabular-nums tracking-tight", tone)}>{value}</p>
        <div className="mt-1 min-h-[16px]">{sub}</div>
      </CardContent>
    </Card>
  );
}

/** Sales numbers added up: revenue (order value), orders, calls, per person, per day and per product. */
export default function Sales() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const allowed = perms.viewSales(user as any);
  const [period, setPeriod] = useState<SalesPeriod>("today");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [open, setOpen] = useState<string | null>(null);

  const range = useMemo(() => salesRange(period, custom), [period, custom.from, custom.to]);
  const tooLong = daysIn(range) > 366;
  const prev = useMemo(() => previousRange(range), [range]);
  const now = useSalesSummary(range.from, range.to, allowed && !tooLong);
  const before = useSalesSummary(prev.from, prev.to, allowed && !tooLong);

  if (!allowed) return <RestrictedNotice message="The Sales dashboard is for founders, the Chief of Staff, accountants and the Sales team lead." />;

  const rows: SalesRow[] = now.data?.reports ?? [];
  // The lead's report is the team's score; members' reports are the breakdown (never added on top of it)
  const leadIds = now.data?.leadIds ?? [];
  const merged = mergeTeam(rows, leadIds);
  const totals = { ...sumRows(merged.team), reports: rows.length };
  const prevTotals = sumRows(mergeTeam(before.data?.reports ?? [], before.data?.leadIds ?? leadIds).team);
  // Team lead first (their line is the team total), then the members, best first
  const people = byPerson(rows).sort((a, b) => Number(leadIds.includes(b.userId ?? "")) - Number(leadIds.includes(a.userId ?? "")));
  const reported = new Set(people.map((p) => p.userId));
  const silent = (now.data?.people ?? []).filter((p) => !reported.has(p.id));
  const products = byProduct(merged.team).filter((p) => p.totals.reports > 0);
  const len = daysIn(range);
  const vsLabel = period === "today" ? "yesterday" : period === "yesterday" ? "the day before" : period === "week" ? "the 7 days before" : `the ${len} days before`;

  // Chart: one bar per day; for very long ranges one bar per week
  const days = byDay(merged.team, range.from, range.to);
  const chart = len <= 62 ? days.map((d) => ({ label: nice(d.date), value: d.totals.orderValue }))
    : Object.values(days.reduce<Record<string, { label: string; value: number }>>((acc, d) => {
      const dow = new Date(d.date + "T00:00:00Z").getUTCDay();
      const wk = addDays(d.date, -((dow + 6) % 7));
      acc[wk] = { label: `Wk ${nice(wk)}`, value: (acc[wk]?.value ?? 0) + d.totals.orderValue };
      return acc;
    }, {}));

  const pendingByPerson = Object.entries((now.data?.pending ?? []).reduce<Record<string, SalesSummary["pending"]>>((acc, p) => {
    (acc[p.userName || "Someone"] ??= []).push(p);
    return acc;
  }, {}));
  const reasons = rows.filter((r) => r.reason).slice(0, 8);
  const loading = now.isLoading || before.isLoading;

  return (
    <div className="space-y-5 animate-in fade-in duration-500" data-testid="sales-page">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Sales</h1>
        <p className="text-muted-foreground">Revenue and activity the Sales team reported in their daily numbers.</p>
      </div>

      <div className="space-y-2">
        <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1 w-full sm:w-fit" role="tablist" aria-label="Period" data-testid="sales-periods">
          {SALES_PERIODS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)} data-testid={`period-${p.id}`}
              className={cn("shrink-0 rounded-lg px-3 h-9 text-sm transition-colors", period === p.id ? "bg-background shadow text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}>
              {p.label}
            </button>
          ))}
        </div>
        {period === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="sales-custom">
            <Input type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-9 w-[150px]" aria-label="From" data-testid="custom-from" />
            <span className="text-muted-foreground">to</span>
            <Input type="date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-9 w-[150px]" aria-label="To" data-testid="custom-to" />
          </div>
        )}
        <p className="text-sm text-muted-foreground" data-testid="sales-range">{rangeText(range)}{len > 1 ? ` · ${len} days` : ""}</p>
        {tooLong && <p className="text-sm text-red-600 dark:text-red-300">Pick a range of up to a year.</p>}
      </div>

      {loading && !tooLong ? (
        <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>
      ) : now.error ? (
        <p className="text-sm text-red-600 dark:text-red-300">{(now.error as Error).message}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 [&>*]:min-w-0">
            <Tile testId="tile-revenue" label="Revenue" icon={IndianRupee} value={rupees(totals.orderValue)} tone="text-green-600 dark:text-green-300"
              sub={<Delta now={totals.orderValue} before={prevTotals.orderValue} label={vsLabel} />} />
            <Tile testId="tile-orders" label="Orders" icon={ShoppingBag} value={num(totals.orders)}
              sub={totals.orders ? <span className="text-xs text-muted-foreground">{rupees(totals.orderValue / totals.orders)} per order</span> : <Delta now={totals.orders} before={prevTotals.orders} label={vsLabel} />} />
            <Tile testId="tile-calls" label="Calls" icon={PhoneCall} value={num(totals.calls)}
              sub={<span className="text-xs text-muted-foreground">{num(totals.connected)} CD · {num(totals.followUps)} follow-ups</span>} />
            <Tile testId="tile-reports" label="Reports filed" icon={Users} value={num(totals.reports)}
              sub={<span className="text-xs text-muted-foreground">{people.length} {people.length === 1 ? "person" : "people"}{silent.length ? ` · ${silent.length} not filed` : ""}</span>} />
          </div>

          {merged.mismatches.length > 0 && (
            <Card className="macos-card border-none" data-testid="sales-mismatch"><CardContent className="p-4 flex items-start gap-3">
              <Scale className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="text-sm space-y-1">
                <p className="font-medium">Team report and members' reports do not match</p>
                {merged.mismatches.map((m) => (
                  <p key={m.reportDate + m.product} className="text-muted-foreground">
                    {productLabel(m.product)} · {nice(m.reportDate)}: team report <b className="text-foreground">{rupees(m.leadValue)}</b>, members add up to <b className="text-foreground">{rupees(m.memberValue)}</b> ({rupees(Math.abs(m.diff))} {m.diff > 0 ? "more in the team report" : "more in the members' reports"})
                  </p>
                ))}
              </div>
            </CardContent></Card>
          )}

          {(totals.demosBooked > 0 || totals.demosDone > 0) && (
            <p className="text-sm text-muted-foreground flex items-center gap-2" data-testid="sales-demos"><CalendarCheck className="h-4 w-4 text-primary shrink-0" /><span>Demos: <b className="text-foreground">{num(totals.demosBooked)}</b> booked, <b className="text-foreground">{num(totals.demosDone)}</b> done</span></p>
          )}

          {rows.length === 0 && (
            <Card className="macos-card border-none"><CardContent className="p-6 text-center text-muted-foreground" data-testid="sales-empty">No numbers have been filed for {rangeText(range)} yet.</CardContent></Card>
          )}

          {rows.length > 0 && len > 1 && (
            <Card className="macos-card border-none" data-testid="sales-chart">
              <CardHeader className="pb-2"><CardTitle className="text-base">Revenue by {len <= 62 ? "day" : "week"}</CardTitle></CardHeader>
              <CardContent className="h-[220px] p-2 sm:p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.3} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 11 }} width={52} tickFormatter={(v) => (v >= 100000 ? `${(v / 100000).toFixed(1)}L` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                    <Tooltip formatter={(v: number) => [rupees(v), "Revenue"]} />
                    <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          {products.length > 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="sales-products">
              {products.map((p) => (
                <Card key={p.product} className="macos-card border-none"><CardContent className="p-4 flex items-center justify-between gap-3">
                  <div><p className="font-semibold">{productLabel(p.product)}</p><p className="text-xs text-muted-foreground">{num(p.totals.calls)} calls · {num(p.totals.orders)} orders · {rows.filter((r) => r.product === p.product).length} {rows.filter((r) => r.product === p.product).length === 1 ? "report" : "reports"}</p></div>
                  <p className="text-xl font-bold tabular-nums text-green-600 dark:text-green-300">{rupees(p.totals.orderValue)}</p>
                </CardContent></Card>
              ))}
            </div>
          )}

          {people.length > 0 && (
            <section className="space-y-2" data-testid="sales-people">
              <h2 className="text-lg font-semibold">By person</h2>
              {people.map((p) => {
                const isOpen = open === p.key;
                return (
                  <Card key={p.key} className="macos-card border-none" data-testid={`person-${p.userName}`}>
                    <CardContent className="p-3 sm:p-4">
                      <button type="button" onClick={() => setOpen(isOpen ? null : p.key)} className="w-full text-left" aria-expanded={isOpen}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{p.userName || "Someone"}{leadIds.includes(p.userId ?? "") && <Badge variant="outline" className="ml-2 text-[10px] align-middle" data-testid="team-total-badge">Team total</Badge>}</p>
                            <p className="text-xs text-muted-foreground">{p.days} {p.days === 1 ? "day" : "days"} reported · last {nice(p.lastDate)}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <p className="text-lg sm:text-xl font-bold tabular-nums text-green-600 dark:text-green-300">{rupees(p.orderValue)}</p>
                            {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                          </div>
                        </div>
                        <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                          {[["Calls", p.calls], ["CD", p.connected], ["Follow-ups", p.followUps], ["Orders", p.orders]].map(([l, v]) => (
                            <div key={l as string} className="rounded-lg bg-muted/40 py-1.5"><p className="text-base font-semibold tabular-nums">{num(v as number)}</p><p className="text-[11px] text-muted-foreground">{l}</p></div>
                          ))}
                        </div>
                      </button>
                      {isOpen && (
                        <div className="mt-3 divide-y divide-border rounded-lg border" data-testid={`daily-${p.userName}`}>
                          {p.rows.map((r) => (
                            <button key={r.id} type="button" disabled={!r.storyId} onClick={() => r.storyId && setLocation(`/global-kanban?story=${r.storyId}`)}
                              className="w-full text-left px-3 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10 min-h-[44px] disabled:hover:bg-transparent">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium">{nice(r.reportDate)} <Badge variant="outline" className="ml-1 text-[10px]">{productLabel(r.product)}</Badge></span>
                                <span className="font-semibold tabular-nums">{rupees(Number(r.orderValue || 0))}</span>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {num(Number(r.calls || 0))} calls · {num(Number(r.connected || 0))} CD · {num(Number(r.followUps || 0))} follow-ups · {num(Number(r.orders || 0))} orders
                                {r.demosBooked != null || r.demosDone != null ? ` · demos ${r.demosBooked ?? 0} booked, ${r.demosDone ?? 0} done` : ""}
                                {r.targetValue ? ` · target ${rupees(Number(r.targetValue))}` : ""}
                              </p>
                              {r.reason && <p className="text-xs mt-0.5 break-words">Reason: {r.reason}</p>}
                            </button>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </section>
          )}

          {silent.length > 0 && (
            <Card className="macos-card border-none" data-testid="sales-silent"><CardContent className="p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-sm"><b>No numbers filed in this period:</b> {silent.map((s) => s.name).join(", ")}</p>
            </CardContent></Card>
          )}

          {pendingByPerson.length > 0 && (
            <Card className="macos-card border-none" data-testid="sales-pending">
              <CardHeader className="pb-1"><CardTitle className="text-base">Daily reports without numbers</CardTitle></CardHeader>
              <CardContent className="p-2 sm:p-3 pt-0 space-y-1">
                {pendingByPerson.map(([name, list]) => (
                  <div key={name} className="px-2 py-1.5">
                    <p className="text-sm font-medium">{name} <span className="text-muted-foreground font-normal">· {list.length}</span></p>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {list.slice(0, 12).map((p) => (
                        <button key={p.storyId} type="button" onClick={() => setLocation(`/global-kanban?story=${p.storyId}`)}
                          className="rounded-full border px-2.5 min-h-[32px] text-xs hover:bg-black/5 dark:hover:bg-white/10">
                          {p.occurrenceDate ? nice(p.occurrenceDate) : "—"} · {p.title.slice(0, 22)}{p.status === "Done" ? " · marked Done" : ""}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {reasons.length > 0 && (
            <Card className="macos-card border-none" data-testid="sales-reasons">
              <CardHeader className="pb-1"><CardTitle className="text-base flex items-center gap-2"><MessageSquareWarning className="h-4 w-4 text-primary" />Why targets were missed</CardTitle></CardHeader>
              <CardContent className="p-2 sm:p-3 pt-0 divide-y">
                {reasons.map((r) => (
                  <div key={r.id} className="px-2 py-2 text-sm"><b>{r.userName}</b> <span className="text-muted-foreground">· {nice(r.reportDate)} · {productLabel(r.product)}</span><p className="break-words">{r.reason}</p></div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
