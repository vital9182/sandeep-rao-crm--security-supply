import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ChevronDown, ChevronUp, Flame, Hourglass, Loader2, PhoneCall, PhoneIncoming, Users } from "lucide-react";
import { format } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { serverNow } from "@/lib/serverTime";
import { useDeskActivity, type DeskLead } from "@/lib/deskQueries";
import { fmtWhen, relative, fmtDay, fmtTime } from "@/lib/deskFormat";
import { deskOverview, countsAsTouch, KIND_LABELS } from "@shared/leadDesk";
import { SALES_PERIODS, salesRange, daysIn, type SalesPeriod } from "@shared/sales";

const nice = (ymd: string) => format(new Date(ymd + "T12:00:00"), "d MMM");

function Tile({ label, value, sub, icon: Icon, tone, testId }: { label: string; value: number | string; sub?: string; icon: any; tone?: string; testId: string }) {
  return (
    <Card className="macos-card border-none" data-testid={testId}><CardContent className="p-3 sm:p-4">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Icon className="h-4 w-4 text-primary shrink-0" />{label}</div>
      <p className={cn("mt-1 text-2xl sm:text-3xl font-bold tabular-nums", tone)}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
    </CardContent></Card>
  );
}

function LeadList({ title, hint, items, onOpen, testId, tone, right, sub }: { title: string; hint: string; items: DeskLead[]; onOpen: (id: string) => void; testId: string; tone: string; right?: (l: DeskLead) => string; sub?: (l: DeskLead) => string }) {
  if (items.length === 0) return null;
  return (
    <Card className="macos-card border-none" data-testid={testId}>
      <CardHeader className="pb-1"><CardTitle className="text-base flex items-center gap-2"><AlertTriangle className={cn("h-4 w-4", tone)} />{title} <span className="text-sm font-normal text-muted-foreground">· {items.length}</span></CardTitle><p className="text-xs text-muted-foreground">{hint}</p></CardHeader>
      <CardContent className="p-2 sm:p-3 pt-1 divide-y">
        {items.slice(0, 8).map((l) => (
          <button key={l.id} type="button" onClick={() => onOpen(l.id)} className="w-full text-left px-2 py-2 hover:bg-black/5 dark:hover:bg-white/10 min-h-[48px] flex items-center justify-between gap-3">
            <span className="min-w-0"><span className="block text-sm font-medium truncate">{l.name}</span><span className="block text-xs text-muted-foreground">{sub ? sub(l) : `${l.ownerName || "Unassigned"} · ${l.status} · ×${l.frequency}`}</span></span>
            <span className="text-xs text-muted-foreground shrink-0 text-right">{right ? right(l) : l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() < serverNow() ? `due ${relative(l.nextFollowUpAt)}` : `touched ${relative(l.lastTouchAt)}`}</span>
          </button>
        ))}
        {items.length > 8 && <p className="px-2 pt-2 text-xs text-muted-foreground">+ {items.length - 8} more in the All leads tab</p>}
      </CardContent>
    </Card>
  );
}


const dayKey = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);
function Count({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return <div className="rounded-lg bg-muted/40 py-1.5 text-center"><p className={cn("text-base font-semibold tabular-nums", value ? tone : "")}>{value}</p><p className="text-[10px] leading-tight text-muted-foreground">{label}</p></div>;
}

/** One salesperson: every number, a day-by-day strip, and the full list of what they did, newest first. */
function PersonWork({ p, items, onOpen, multiDay }: { p: any; items: any[]; onOpen: (id: string) => void; multiDay: boolean }) {
  const [open, setOpen] = useState(false);
  const maxDay = Math.max(1, ...p.perDay.map((d: any) => d.touches));
  const groups: { day: string; rows: any[] }[] = [];
  for (const a of items) { const d = dayKey(a.at); const g = groups[groups.length - 1]; if (g && g.day === d) g.rows.push(a); else groups.push({ day: d, rows: [a] }); }
  const connectRate = p.calls ? Math.round((p.connected / p.calls) * 100) : null;
  return (
    <Card className="macos-card border-none" data-testid={`person-${p.userName}`}><CardContent className="p-3 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="font-semibold truncate">{p.userName}</p>
          <p className="text-xs text-muted-foreground" data-testid={`person-times-${p.userName}`}>{p.firstAt ? `first ${fmtDay(p.firstAt)}, ${fmtTime(p.firstAt)} · last ${fmtDay(p.lastAt)}, ${fmtTime(p.lastAt)}` : "did nothing in this period"}</p></div>
        <p className="text-2xl font-bold tabular-nums">{p.touches}<span className="text-xs font-normal text-muted-foreground"> touches</span></p>
      </div>
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
        <Count label="Calls" value={p.calls} /><Count label="Connected" value={p.connected} tone="text-green-600 dark:text-green-300" /><Count label="Not reached" value={p.notReached} tone="text-amber-600 dark:text-amber-300" /><Count label="WhatsApp" value={p.whatsapp} />
        <Count label="Notes" value={p.notes} /><Count label="Stage changes" value={p.statusMoves} /><Count label="Demos booked" value={p.demosBooked} tone="text-orange-600 dark:text-orange-300" /><Count label="Won" value={p.wonCount} tone="text-green-600 dark:text-green-300" />
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Count label="Leads worked" value={p.leadsWorked} /><Count label="Open leads" value={p.leads} /><Count label="Not touched yet" value={p.untouched} tone="text-amber-600 dark:text-amber-300" /><Count label="Overdue" value={p.overdue} tone="text-red-600 dark:text-red-300" />
      </div>
      <p className="text-xs text-muted-foreground" data-testid={`person-line-${p.userName}`}>{p.followUpsSet} follow-ups set{connectRate !== null ? ` · ${connectRate}% of calls connected` : ""}{p.untouched && p.leads ? ` · ${p.untouched} of ${p.leads} open leads got no touch in this period` : ""}</p>
      {multiDay && p.touches > 0 && (
        <div className="flex items-end gap-0.5 h-10" aria-label="Touches per day" data-testid={`person-days-${p.userName}`}>
          {p.perDay.map((d: any) => <div key={d.date} title={`${nice(d.date)}: ${d.touches}`} className="flex-1 min-w-[3px] rounded-t bg-primary/70" style={{ height: `${Math.max(d.touches ? 12 : 3, (d.touches / maxDay) * 100)}%`, opacity: d.touches ? 1 : 0.2 }} />)}
        </div>
      )}
      {items.length > 0 && (
        <button type="button" onClick={() => setOpen((v) => !v)} className="w-full min-h-[44px] rounded-lg border text-sm font-medium flex items-center justify-center gap-2 hover:bg-muted/40" data-testid={`person-toggle-${p.userName}`}>
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}{open ? "Hide" : "See"} everything {p.userName} did ({items.length})
        </button>
      )}
      {open && (
        <div className="space-y-3" data-testid={`person-log-${p.userName}`}>
          {groups.map((g) => (
            <div key={g.day}>
              <p className="text-xs font-semibold text-muted-foreground mb-1">{fmtDay(`${g.day}T12:00:00+05:30`)} · {g.rows.length}</p>
              <div className="divide-y rounded-lg border">
                {g.rows.map((a) => (
                  <button key={a.id} type="button" onClick={() => onOpen(a.leadId)} className="w-full text-left px-3 py-2 min-h-[48px] hover:bg-muted/40 space-y-0.5" data-testid={`log-${a.id}`}>
                    <span className="flex items-baseline justify-between gap-2"><span className="text-sm font-medium truncate">{a.leadName}</span><span className="text-xs text-muted-foreground shrink-0">{fmtTime(a.at)}</span></span>
                    <span className="block text-xs text-muted-foreground">{KIND_LABELS[a.kind] ?? a.kind}{a.outcome ? ` · ${a.outcome}` : ""}{a.statusAfter ? ` · now ${a.statusAfter}` : ""}{a.nextFollowUpAt ? ` · next ${fmtDay(a.nextFollowUpAt)}, ${fmtTime(a.nextFollowUpAt)}` : ""}</span>
                    {a.note && <span className="block text-xs break-words line-clamp-3">{a.note}</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </CardContent></Card>
  );
}

/** The bird's-eye view: where every lead stands, who is working and how much, and what is slipping. */
export function DeskOverview({ leads, onOpen }: { leads: DeskLead[]; onOpen: (id: string) => void }) {
  const [period, setPeriod] = useState<SalesPeriod>("today");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const range = useMemo(() => salesRange(period, custom), [period, custom.from, custom.to]);
  const tooLong = daysIn(range) > 366;
  const { data: acts, isLoading } = useDeskActivity(range.from, range.to, !tooLong);
  const ov = useMemo(() => deskOverview(leads, acts ?? [], range, serverNow()), [leads, acts, range]);
  const len = daysIn(range);
  const maxFunnel = Math.max(1, ...ov.funnel.map((f) => f.count));
  const byId = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const toLeads = (rows: any[]) => rows.map((r) => byId.get(r.id) ?? r) as DeskLead[];

  return (
    <div className="space-y-5" data-testid="desk-overview">
      <div className="space-y-2">
        <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1 w-full sm:w-fit" role="tablist" aria-label="Period" data-testid="ov-periods">
          {SALES_PERIODS.filter((p) => p.id !== "lastMonth").map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)} data-testid={`ov-${p.id}`}
              className={cn("shrink-0 rounded-lg px-3 h-9 text-sm transition-colors", period === p.id ? "bg-background shadow font-medium" : "text-muted-foreground hover:text-foreground")}>{p.label}</button>
          ))}
        </div>
        {period === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Input type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-9 w-[150px]" aria-label="From" />
            <span className="text-muted-foreground">to</span>
            <Input type="date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-9 w-[150px]" aria-label="To" />
          </div>
        )}
        <p className="text-sm text-muted-foreground">Work done: {range.from === range.to ? nice(range.from) : `${nice(range.from)} – ${nice(range.to)} · ${len} days`}. Pipeline numbers below are as of now.</p>
      </div>

      {/* Right now */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 [&>*]:min-w-0">
        <Tile testId="ov-open" label="Open leads" icon={Users} value={ov.open} sub={`${ov.temps.find((t) => t.temp === "Hot")?.count ?? 0} hot · ${ov.temps.find((t) => t.temp === "Warm")?.count ?? 0} warm`} />
        <Tile testId="ov-overdue" label="Overdue follow-ups" icon={Hourglass} value={ov.overdue} tone={ov.overdue ? "text-red-600 dark:text-red-300" : undefined} sub={`${ov.dueToday} more due today`} />
        <Tile testId="ov-never" label="Never contacted" icon={PhoneIncoming} value={ov.neverContacted} tone={ov.neverContacted ? "text-amber-600 dark:text-amber-300" : undefined} sub="waiting for a first call" />
        <Tile testId="ov-touches" label="Touches in period" icon={PhoneCall} value={ov.totals.touches} sub={`${ov.totals.connected} connected · ${ov.totals.demosBooked} demos booked`} />
      </div>

      {/* Where every lead stands */}
      <Card className="macos-card border-none" data-testid="ov-funnel">
        <CardHeader className="pb-2"><CardTitle className="text-base">Where the leads stand</CardTitle></CardHeader>
        <CardContent className="space-y-2 p-3 sm:p-6 pt-0 sm:pt-0">
          {ov.funnel.map((f) => (
            <div key={f.status} className="flex items-center gap-3" data-testid={`funnel-${f.status}`}>
              <span className="w-32 sm:w-40 text-sm shrink-0"><span className="block">{f.status}</span>{ov.stageNotes[f.status] && <span className="block text-[11px] leading-tight text-muted-foreground" data-testid={`note-${f.status}`}>{ov.stageNotes[f.status]}</span>}</span>
              <div className="flex-1 h-5 rounded bg-muted/50 overflow-hidden"><div className={cn("h-full rounded", f.status === "Won" ? "bg-green-500" : f.status === "Not Interested" ? "bg-muted-foreground/40" : "bg-primary")} style={{ width: `${(f.count / maxFunnel) * 100}%` }} /></div>
              <span className="w-10 text-right text-sm font-semibold tabular-nums">{f.count}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Who is working, and how much */}
      <section className="space-y-2" data-testid="ov-people">
        <h2 className="text-lg font-semibold">Who is working</h2>
        <p className="text-sm text-muted-foreground -mt-1">Every call, WhatsApp, note and stage change each person logged in this period. Open a card to see each one.</p>
        {isLoading ? <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : ov.perPerson.map((p) => (
          <PersonWork key={p.userId ?? p.userName} p={p} multiDay={len > 1} onOpen={onOpen} items={(acts ?? []).filter((a) => countsAsTouch(a.kind) && (a.userId ?? `n:${a.userName || "Someone"}`) === (p.userId ?? `n:${p.userName}`) && dayKey(a.at) >= range.from && dayKey(a.at) <= range.to).sort((x, y) => (x.at < y.at ? 1 : -1))} />
        ))}
      </section>

      {len > 1 && ov.totals.touches > 0 && (
        <Card className="macos-card border-none" data-testid="ov-chart">
          <CardHeader className="pb-2"><CardTitle className="text-base">Touches per day</CardTitle></CardHeader>
          <CardContent className="h-[200px] p-2 sm:p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ov.byDay.map((d) => ({ label: nice(d.date), touches: d.touches, connected: d.connected }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.3} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" /><YAxis tick={{ fontSize: 11 }} allowDecimals={false} /><Tooltip />
                <Bar dataKey="touches" name="Touches" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} /><Bar dataKey="connected" name="Connected" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Demos: when exactly, who gives them, and which results are missing */}
      {(() => { const demoSub = (l: DeskLead) => `${l.ownerName || "Unassigned"} · demo by ${l.demoByName || "nobody set"}`; const demoRight = (l: DeskLead) => (l.demoAt ? `${fmtDay(l.demoAt)}, ${fmtTime(l.demoAt)}` : "no time set"); return (<>
        <LeadList testId="ov-list-demo-result" title="Demo happened: result missing" hint="The demo time has passed. Log how it went and what happens next." items={toLeads(ov.demos.resultPending)} onOpen={onOpen} tone="text-red-500" right={demoRight} sub={demoSub} />
        <LeadList testId="ov-list-demo-today" title="Demos today" hint="Confirm each one with the lead before it starts." items={toLeads(ov.demos.today)} onOpen={onOpen} tone="text-orange-500" right={demoRight} sub={demoSub} />
        <LeadList testId="ov-list-demo-tomorrow" title="Demos tomorrow" hint="Coming up." items={toLeads(ov.demos.tomorrow)} onOpen={onOpen} tone="text-primary" right={demoRight} sub={demoSub} />
        <LeadList testId="ov-list-demo-notime" title="Demo booked, time missing" hint="Open each one and set the exact date, time and who gives it." items={toLeads(ov.demos.noTime)} onOpen={onOpen} tone="text-red-500" right={() => "set the time"} />
        <LeadList testId="ov-list-notlifting" title="Not lifting" hint="Called several times in a row without getting through. Try WhatsApp, or a different time of day." items={toLeads(ov.notLifting)} onOpen={onOpen} tone="text-red-500" right={(l) => `${l.attemptsSinceConnect} tries`} sub={(l) => `${l.ownerName || "Unassigned"} · ${l.status}`} />
      </>); })()}

      {/* What is slipping */}
      <LeadList testId="ov-list-overdue" title="Follow-up overdue" hint="The promised follow-up time has passed. Oldest first." items={toLeads(ov.overdueList)} onOpen={onOpen} tone="text-red-500" />
      <LeadList testId="ov-list-hot" title="Hot leads going cold" hint="Hot, but not touched for 2 days or more (or never)." items={toLeads(ov.hotUntouched)} onOpen={onOpen} tone="text-orange-500" />
      <LeadList testId="ov-list-stale" title="No touch for 3+ days" hint="Open leads nobody has worked on lately." items={toLeads(ov.stale)} onOpen={onOpen} tone="text-amber-500" />

      <Card className="macos-card border-none" data-testid="ov-sources">
        <CardHeader className="pb-1"><CardTitle className="text-base flex items-center gap-2"><Flame className="h-4 w-4 text-primary" />By source</CardTitle></CardHeader>
        <CardContent className="p-2 sm:p-4 pt-1 overflow-x-auto">
          <table className="w-full text-sm min-w-[360px]"><thead className="text-xs text-muted-foreground"><tr><th className="text-left py-1.5">Source</th><th className="text-right">Leads</th><th className="text-right">Contacted</th><th className="text-right">Demos</th><th className="text-right">Won</th></tr></thead>
            <tbody>{ov.bySource.map((s) => <tr key={s.source} className="border-t"><td className="py-1.5">{s.source}</td><td className="text-right tabular-nums">{s.leads}</td><td className="text-right tabular-nums">{s.contacted}</td><td className="text-right tabular-nums">{s.demos}</td><td className="text-right tabular-nums font-semibold">{s.won}</td></tr>)}</tbody></table>
        </CardContent>
      </Card>
    </div>
  );
}
