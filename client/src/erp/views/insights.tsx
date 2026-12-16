// Management views: today's coverage, site profitability, collections, and the home dashboards built from them.
import { ReactNode, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { AlertTriangle, BellRing, ChevronRight, LogIn, LogOut, MapPin, Phone } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { api, byId, done, isoDate, Me, monthOf, niceDate, niceMonth, rupees, showError, useData } from "../lib";
import { Badge, Card, DataTable, Modal, Select } from "../ui";
import { monthOptions } from "./report";
import { ageing, ageingTotals, Ageing, Band, BUSINESS_COLLECTIONS, byClient, coverage, CoverageRow, coverageTotals, economics, reportMonth, risks } from "../analytics";
import { setLang, t, useLang } from "../lang";
import { PeriodStrip } from "./rangebar";
import { AiBriefing } from "./aibrief";
import { NextSteps } from "./nextsteps";

const GREEN = "#047857", AMBER = "#b45309", RED = "#b91c1c", GREY = "#9ca3af", ORANGE = "hsl(var(--primary))";
const BAND_COLOUR: Record<Band, string> = { Healthy: GREEN, Thin: AMBER, Loss: RED, "Not billed": GREY };
const BAND_TONE: Record<Band, "green" | "amber" | "red" | "grey"> = { Healthy: "green", Thin: "amber", Loss: "red", "Not billed": "grey" };
const COVER_TONE = { Covered: "green", Short: "amber", Critical: "red" } as const;

/** ₹ in lakh / crore, the way owners read them. */
export const short = (v: number) => (Math.abs(v) >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : Math.abs(v) >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : rupees(v));

/** Runs a heavy calculation after the page has painted, so the screen shows at once. */
export function useLater<T>(fn: () => T, deps: unknown[]): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => { setV(null); const id = setTimeout(() => setV(fn()), 30); return () => clearTimeout(id); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

export const Loading = ({ what = "numbers" }: { what?: string }) => <Card className="p-6 text-sm text-muted-foreground">Working out the {what}…</Card>;

export function Kpi({ label, value, note, tone, onClick, progress }: { label: string; value: ReactNode; note?: ReactNode; tone?: "red" | "amber" | "green"; onClick?: () => void; progress?: number }) {
  const colour = tone === "red" ? RED : tone === "amber" ? AMBER : tone === "green" ? GREEN : undefined;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={`rounded-xl border bg-card p-4 text-left shadow-sm ${onClick ? "transition-colors hover:border-primary" : ""}`}>
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums" style={{ color: colour }}>{value}</div>
      {progress !== undefined && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, progress))}%`, background: colour ?? ORANGE }} /></div>}
      {note && <div className="mt-1 text-xs text-muted-foreground">{note}</div>}
    </Tag>
  );
}

const CoverBar = ({ pct }: { pct: number }) => (
  <div className="flex items-center gap-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct < 70 ? RED : pct < 85 ? AMBER : GREEN }} /></div><span className="w-9 text-right text-xs tabular-nums">{pct}%</span></div>
);

export const Section = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <Card className="p-4"><div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>{action}</div>{children}</Card>
);

export const ChartTip = ({ active, payload, label, money }: any) => !active || !payload?.length ? null : (
  <div className="rounded-lg border bg-card p-2 text-xs shadow-md"><div className="mb-1 font-medium">{label}</div>{payload.map((p: any) => <div key={p.name} className="flex justify-between gap-4"><span style={{ color: p.color ?? p.fill }}>{p.name}</span><span className="tabular-nums">{money ? short(p.value) : `${p.value}%`}</span></div>)}</div>
);

// ------------------------------------------------------------------ Today's coverage

function MissingPeople({ row, onClose }: { row: CoverageRow; onClose: () => void }) {
  const gone = row.staff.filter((p) => ["A", "L", ""].includes(p.mark));
  const label = (m: string) => (m === "A" ? "Absent" : m === "L" ? "On leave" : "Not marked yet");
  return (
    <Modal title={row.site} description={`${row.client} · ${row.present} of ${row.strength} present today`} onClose={onClose}>
      {gone.length === 0 ? <p className="text-sm text-muted-foreground">Everyone is present.</p> : (
        <ul className="divide-y rounded-md border">
          {gone.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <div><div className="font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{p.designation}</div></div>
              <div className="flex items-center gap-2">
                <Badge text={label(p.mark)} tone={p.mark === "A" ? "red" : p.mark === "L" ? "grey" : "amber"} />
                {p.phone && <a href={`tel:${p.phone}`} className="inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium hover:bg-muted"><Phone className="h-3 w-3" /> Call</a>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Call the ones who are absent or not marked yet, and arrange a replacement before the shift is left uncovered.</p>
    </Modal>
  );
}

export function Coverage(_: { screen: Screen }) {
  const { data, loading } = useData(["employees", "sites", "customers", "attendance"]);
  const { data: me } = useQuery<Me>({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/api/me") });
  const leader = !!me && (me.isAdmin || me.access.includes("billing.profit"));
  const mine = byId(data.employees, me?.employeeId)?.branch as string | undefined;
  const [branch, setBranch] = useState<string | null>(null);
  const [only, setOnly] = useState("Needs attention");
  const [open, setOpen] = useState<CoverageRow | null>(null);
  const active = branch ?? (leader ? "" : mine ?? "");
  const all = useMemo(() => coverage(data, active), [data, active]);
  const total = coverageTotals(all);
  if (loading || !me) return <Loading what="coverage" />;
  const rows = all.filter((r) => (only === "All" ? true : r.status !== "Covered")).sort((a, b) => a.pct - b.pct || b.gap - a.gap);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Present today" value={`${total.present} of ${total.strength}`} progress={total.pct} tone={total.pct < 85 ? "amber" : "green"} note={`${total.pct}% of the people who should be on duty`} />
        <Kpi label="Sites short-staffed" value={total.short} tone={total.short ? "red" : "green"} note={total.short ? "below 85% cover, shown first" : "every site is covered"} />
        <Kpi label="Absent or on leave" value={total.absent + total.leave} note={`${total.absent} absent · ${total.leave} on leave`} />
        <Kpi label="Not marked yet" value={total.unmarked} tone={total.unmarked > 25 ? "amber" : undefined} note="supervisors still to mark" />
      </div>
      <DataTable name={`Cover ${niceDate(isoDate())}`} rows={rows as any} empty={only === "All" ? "No sites." : "Every site has enough people today."}
        toolbar={<>
          <Select label="Show" className="w-44" value={only} onChange={setOnly} options={["Needs attention", "All"]} />
          <Select label="Branch" className="w-40" value={active} onChange={setBranch} placeholder="All branches" options={["Gurugram", "Noida", "Bhiwadi"]} />
        </>}
        columns={[
          { label: "Site", value: (r: any) => r.site }, { label: "Client", value: (r: any) => r.client },
          { label: "Should be here", value: (r: any) => r.strength, right: true }, { label: "Present", value: (r: any) => r.present, right: true },
          { label: "Absent", value: (r: any) => r.absent, right: true }, { label: "On leave", value: (r: any) => r.leave, right: true }, { label: "Not marked", value: (r: any) => r.unmarked, right: true },
          { label: "Cover", value: (r: any) => r.pct, render: (r: any) => <CoverBar pct={r.pct} /> },
          { label: "Status", value: (r: any) => r.status, render: (r: any) => <Badge text={r.status === "Covered" ? "Covered" : `Need ${r.gap}`} tone={COVER_TONE[r.status as keyof typeof COVER_TONE]} /> },
        ]}
        actions={(r: any) => <Button size="sm" variant="outline" onClick={() => setOpen(r)}>Who is missing</Button>} />
      {open && <MissingPeople row={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ------------------------------------------------------------------ Site profitability

export function Profit(_: { screen: Screen }) {
  const { data, loading } = useData(["customers", "sites", "bills", "receipts", ...BUSINESS_COLLECTIONS]);
  const [month, setMonth] = useState("");
  const [by, setBy] = useState("By client");
  const chosen = month || (loading ? "" : reportMonth(data));
  const eco = useLater(() => (chosen && !loading ? economics(data, chosen) : null), [data, chosen, loading]);
  if (loading || !eco) return <Loading what="profit" />;
  const billed = eco.rows.filter((r) => r.billed);
  const revenue = billed.reduce((a, r) => a + r.revenue, 0), cost = billed.reduce((a, r) => a + r.cost, 0), margin = revenue - cost;
  const pct = revenue ? Math.round((margin / revenue) * 1000) / 10 : 0;
  const clients = byClient(eco.rows);
  const unbilled = eco.rows.filter((r) => !r.billed);
  const losing = eco.rows.filter((r) => r.band === "Loss").length, thin = eco.rows.filter((r) => r.band === "Thin").length;
  const chart = clients.filter((c) => c.pct !== null).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0)).map((c) => ({ name: c.client, pct: c.pct as number, band: c.band }));
  const rows = (by === "By client" ? clients.map((c) => ({ ...c, name: c.client })) : eco.rows.map((r) => ({ ...r, name: r.site }))) as any[];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={`Billed, ${niceMonth(chosen)}`} value={short(revenue)} note={`${eco.billedSites} of ${eco.sites} client sites billed`} />
        <Kpi label="Staff cost of those sites" value={short(cost)} note="pay + employer PF, ESIC, LWF" />
        <Kpi label="Margin" value={`${pct}%`} tone={pct < 0 ? "red" : pct < 10 ? "amber" : "green"} note={`${short(margin)} left after staff cost`} />
        <Kpi label="Sites needing a price review" value={losing + thin} tone={losing ? "red" : thin ? "amber" : "green"} note={`${losing} losing money · ${thin} under 10% margin`} />
      </div>
      {unbilled.length > 0 && <Card className="border-amber-400 p-3 text-sm"><AlertTriangle className="mr-1 inline h-4 w-4 text-amber-600" /> {unbilled.length} site(s) are not billed for {niceMonth(chosen)} yet, so they are left out of the margin (their staff cost of {short(unbilled.reduce((a, r) => a + r.cost, 0))} is not a loss until billing is done). Raise them in Billing &gt; Pending Bills.</Card>}
      <Section title="Margin by client">
        <div style={{ height: Math.max(220, chart.length * 30 + 40) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
              <CartesianGrid horizontal={false} strokeDasharray="3 3" />
              <XAxis type="number" unit="%" tick={{ fontSize: 12 }} />
              <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 12 }} />
              <Tooltip content={<ChartTip />} cursor={{ fill: "hsl(var(--muted))" }} />
              <Bar dataKey="pct" name="Margin" radius={[0, 4, 4, 0]}>{chart.map((c) => <Cell key={c.name} fill={BAND_COLOUR[c.band as Band]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-muted-foreground"><span style={{ color: GREEN }}>■</span> healthy (10%+) &nbsp; <span style={{ color: AMBER }}>■</span> thin (under 10%) &nbsp; <span style={{ color: RED }}>■</span> losing money</p>
      </Section>
      <DataTable name={`Profitability ${niceMonth(chosen)}`} rows={rows}
        toolbar={<>
          <Select label="Month" className="w-32" value={chosen} onChange={setMonth} options={monthOptions(4)} />
          <Select label="View" className="w-36" value={by} onChange={setBy} options={["By client", "By site"]} />
        </>}
        columns={[
          { label: by === "By client" ? "Client" : "Site", value: (r) => r.name },
          ...(by === "By site" ? [{ label: "Client", value: (r: any) => r.client }] : [{ label: "Sites", value: (r: any) => r.sites, right: true }]),
          { label: "Billed", value: (r) => r.revenue, render: (r) => (r.band === "Not billed" ? "—" : rupees(r.revenue)), right: true },
          { label: "Staff cost", value: (r) => r.cost, render: (r) => rupees(r.cost), right: true },
          { label: "Margin ₹", value: (r) => r.margin, render: (r) => (r.band === "Not billed" ? "—" : rupees(r.margin)), right: true },
          { label: "Margin %", value: (r) => r.pct ?? "", render: (r) => (r.pct === null ? "—" : `${r.pct}%`), right: true },
          { label: "Verdict", value: (r) => r.band, render: (r) => <Badge text={r.band} tone={BAND_TONE[r.band as Band]} /> },
        ]}
        footer={undefined} />
      <p className="text-xs text-muted-foreground">Head office and other own offices cost {short(eco.overhead)} this month and bring in no bills, so they are shown as overhead, not in the margin above. Rules here are simplified sample rules.</p>
    </>
  );
}

// ------------------------------------------------------------------ Collections

const BUCKETS: { key: "notDue" | "d30" | "d60" | "d60plus"; label: string; colour: string }[] = [
  { key: "notDue", label: "Not due yet", colour: GREEN }, { key: "d30", label: "1–30 days late", colour: "#ca8a04" }, { key: "d60", label: "31–60 days late", colour: "#ea580c" }, { key: "d60plus", label: "Over 60 days", colour: RED },
];

function AgeingBar({ totals }: { totals: ReturnType<typeof ageingTotals> }) {
  return (
    <div>
      <div className="flex h-5 overflow-hidden rounded-full bg-muted">
        {BUCKETS.map((b) => totals[b.key] > 0 && <div key={b.key} title={`${b.label}: ${rupees(totals[b.key])}`} style={{ width: `${(totals[b.key] / (totals.total || 1)) * 100}%`, background: b.colour }} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {BUCKETS.map((b) => <span key={b.key} className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: b.colour }} />{b.label} <b className="tabular-nums">{short(totals[b.key])}</b></span>)}
      </div>
    </div>
  );
}

export function Collections(_: { screen: Screen }) {
  const { data, loading } = useData(["customers", "bills", "receipts", "creditNotes"]);
  const qc = useQueryClient();
  const [busy, setBusy] = useState("");
  const rows = useMemo(() => ageing(data), [data]);
  if (loading) return <Loading what="dues" />;
  const totals = ageingTotals(rows);
  const late = rows.filter((r) => r.overdue > 0);
  const remind = async (r: Ageing, quiet = false) => {
    setBusy(r.id);
    try {
      const res = await api<{ sent: number; to: string[] }>("POST", "/api/notify/collection-reminder", { customerId: r.id, amount: r.overdue, oldestDays: r.oldestDays });
      if (!quiet) done(res.sent ? `Reminder sent to ${r.client} (${res.to.join(", ")})` : `No phone or email on file for ${r.client}`);
      await qc.invalidateQueries({ queryKey: ["data"] });
      return res.sent;
    } catch (e) { showError(e); return 0; } finally { setBusy(""); }
  };
  const remindAll = async () => {
    const list = late.filter((r) => r.oldestDays > 30 && r.lastReminder !== isoDate());
    if (!list.length || !window.confirm(`Send a payment reminder to ${list.length} client(s) more than 30 days late?`)) return;
    let n = 0;
    for (const r of list) n += (await remind(r, true)) ? 1 : 0;
    done(`${n} reminder(s) sent. See Notifications Sent.`);
  };
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Total to collect" value={short(totals.total)} note={`${rows.length} clients owe you`} />
        <Kpi label="Overdue" value={short(totals.overdue)} tone={totals.overdue ? "amber" : "green"} note={`${Math.round((totals.overdue / (totals.total || 1)) * 100)}% of everything due`} />
        <Kpi label="Over 60 days" value={short(totals.d60plus)} tone={totals.d60plus ? "red" : "green"} note="chase these first" />
        <Kpi label="Clients paying late" value={late.length} note="past their due date" />
      </div>
      <Section title="Money owed, by how late it is"><AgeingBar totals={totals} /></Section>
      <DataTable name="Collections" rows={rows as any} empty="Nobody owes you anything."
        toolbar={<Button variant="outline" disabled={!late.some((r) => r.oldestDays > 30)} onClick={remindAll}><BellRing /> Remind everyone over 30 days late</Button>}
        columns={[
          { label: "Client", value: (r: any) => r.client },
          { label: "Not due", value: (r: any) => r.notDue, render: (r: any) => rupees(r.notDue), right: true },
          { label: "1–30 late", value: (r: any) => r.d30, render: (r: any) => rupees(r.d30), right: true },
          { label: "31–60 late", value: (r: any) => r.d60, render: (r: any) => rupees(r.d60), right: true },
          { label: "Over 60", value: (r: any) => r.d60plus, render: (r: any) => rupees(r.d60plus), right: true },
          { label: "Total due", value: (r: any) => r.total, render: (r: any) => <b>{rupees(r.total)}</b>, right: true },
          { label: "Oldest", value: (r: any) => r.oldestDays, render: (r: any) => (r.overdue ? <Badge text={`${r.oldestDays} days late`} tone={r.oldestDays > 60 ? "red" : r.oldestDays > 30 ? "amber" : "grey"} /> : <span className="text-muted-foreground">On time</span>) },
          { label: "Last reminder", value: (r: any) => r.lastReminder, render: (r: any) => (r.lastReminder ? niceDate(r.lastReminder) : <span className="text-muted-foreground">Never</span>) },
        ]}
        actions={(r: any) => <Button size="sm" variant={r.overdue ? "default" : "outline"} disabled={busy === r.id || !r.overdue} onClick={() => remind(r)}><BellRing /> Remind</Button>} />
      <p className="text-xs text-muted-foreground">Reminders go to the client's phone (WhatsApp) and email on the Customers screen, and are listed under Control Panel &gt; Notifications Sent. Until a message provider is connected they are only recorded.</p>
    </>
  );
}

// ------------------------------------------------------------------ Home dashboards

function WeakSites({ rows, go, limit = 6 }: { rows: CoverageRow[]; go: (p: string) => void; limit?: number }) {
  const weak = rows.filter((r) => r.status !== "Covered").sort((a, b) => a.pct - b.pct).slice(0, limit);
  if (!weak.length) return <p className="text-sm text-muted-foreground">Every site has enough people today.</p>;
  return (
    <ul className="divide-y">
      {weak.map((r) => (
        <li key={r.id}><button onClick={() => go("/operations/coverage")} className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm hover:text-primary">
          <span className="min-w-0"><span className="block truncate font-medium">{r.site}</span><span className="block truncate text-xs text-muted-foreground">{r.client} · {r.present} of {r.strength} present{r.unmarked ? ` · ${r.unmarked} not marked` : ""}</span></span>
          <span className="flex shrink-0 items-center gap-2"><CoverBar pct={r.pct} /><Badge text={`Need ${r.gap}`} tone={COVER_TONE[r.status as keyof typeof COVER_TONE]} /></span>
        </button></li>
      ))}
    </ul>
  );
}

function RiskStrip({ items, go }: { items: { label: string; n: number; href: string; hot?: boolean }[]; go: (p: string) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      {items.map((i) => (
        <button key={i.label} onClick={() => go(i.href)} className={`flex items-center justify-between gap-2 rounded-lg border p-3 text-left text-sm transition-colors hover:border-primary ${i.n && i.hot ? "border-red-300 bg-red-50 dark:bg-red-950/20" : "bg-card"}`}>
          <span><span className="block text-2xl font-semibold tabular-nums" style={{ color: i.n ? (i.hot ? RED : AMBER) : GREEN }}>{i.n}</span><span className="text-xs text-muted-foreground">{i.label}</span></span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

/** For the Managing Director and Associate Director: is the business healthy today. */
export function CommandCentre({ me }: { me: Me }) {
  const [, go] = useLocation();
  const { data, loading } = useData(BUSINESS_COLLECTIONS);
  const can = (k: string) => me.access.includes(k);
  const calc = useLater(() => {
    if (loading) return null;
    const cover = coverage(data), report = reportMonth(data);
    const months = [monthOf(-2), monthOf(-1)].filter((m) => data.bills.some((b) => b.month === m));
    const eco = new Map(months.map((m) => [m, economics(data, m)]));
    if (!eco.has(report)) eco.set(report, economics(data, report));
    return { cover, report, eco, months, age: ageing(data) };
  }, [data, loading]);
  if (!calc) return <Loading what="business pulse" />;
  const { cover, report, eco, months, age } = calc;
  const ct = coverageTotals(cover);
  const at = ageingTotals(age);
  const main = eco.get(report)!;
  const billed = main.rows.filter((r) => r.billed);
  const rev = billed.reduce((a, r) => a + r.revenue, 0), cost = billed.reduce((a, r) => a + r.cost, 0), pct = rev ? Math.round(((rev - cost) / rev) * 1000) / 10 : 0;
  const clients = byClient(main.rows).filter((c) => c.pct !== null).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
  const money = months.map((m) => { const e = eco.get(m)!, b = e.rows.filter((r) => r.billed); return { name: niceMonth(m), "Billed": b.reduce((a, r) => a + r.revenue, 0), "Staff cost": b.reduce((a, r) => a + r.cost, 0) }; });
  const rk = risks(data);
  const losing = main.rows.filter((r) => r.band === "Loss").length;
  return (
    <div className="space-y-4">
      <AiBriefing />
      <PeriodStrip data={data} forecast={can("billing.forecast")} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Present today" value={`${ct.present} of ${ct.strength}`} progress={ct.pct} tone={ct.pct < 85 ? "amber" : "green"} note={`${ct.pct}% cover · ${ct.unmarked} not marked yet`} onClick={can("operations.coverage") ? () => go("/operations/coverage") : undefined} />
        <Kpi label="Sites short-staffed" value={ct.short} tone={ct.short ? "red" : "green"} note={ct.short ? `${cover.filter((r) => r.status === "Critical").length} critical · need ${cover.reduce((a, r) => a + (r.status !== "Covered" ? r.gap : 0), 0)} people` : "all covered"} onClick={can("operations.coverage") ? () => go("/operations/coverage") : undefined} />
        <Kpi label={`Margin, ${niceMonth(report)}`} value={`${pct}%`} tone={pct < 0 ? "red" : pct < 10 ? "amber" : "green"} note={`${short(rev - cost)} on ${short(rev)} billed · ${losing} site(s) losing`} onClick={can("billing.profit") ? () => go("/billing/profit") : undefined} />
        <Kpi label="Overdue collections" value={short(at.overdue)} tone={at.d60plus ? "red" : at.overdue ? "amber" : "green"} note={`of ${short(at.total)} to collect · ${short(at.d60plus)} over 60 days`} onClick={can("billing.collections") ? () => go("/billing/collections") : undefined} />
      </div>

      <NextSteps me={me} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Billed against staff cost" action={<span className="text-xs text-muted-foreground">sites billed in the month</span>}>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={money} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => (v ? short(v) : "0")} tick={{ fontSize: 12 }} width={72} />
                <Tooltip content={<ChartTip money />} cursor={{ fill: "hsl(var(--muted))" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Billed" fill={ORANGE} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Staff cost" fill="#64748b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>
        <Section title={`Margin by client, ${niceMonth(report)}`} action={can("billing.profit") && <Button variant="ghost" size="sm" onClick={() => go("/billing/profit")}>Details →</Button>}>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clients.map((c) => ({ name: c.client.length > 16 ? `${c.client.slice(0, 15)}…` : c.client, pct: c.pct as number, band: c.band }))} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" hide />
                <YAxis unit="%" tick={{ fontSize: 12 }} width={44} />
                <Tooltip content={<ChartTip />} cursor={{ fill: "hsl(var(--muted))" }} />
                <Bar dataKey="pct" name="Margin" radius={[4, 4, 0, 0]}>{clients.map((c) => <Cell key={c.id} fill={BAND_COLOUR[c.band]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-muted-foreground"><span style={{ color: GREEN }}>■</span> healthy &nbsp;<span style={{ color: AMBER }}>■</span> thin &nbsp;<span style={{ color: RED }}>■</span> losing money. Hover a bar for the client.</p>
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Short-staffed sites right now" action={can("operations.coverage") && <Button variant="ghost" size="sm" onClick={() => go("/operations/coverage")}>All sites →</Button>}><WeakSites rows={cover} go={go} /></Section>
        <Section title="Who owes you" action={can("billing.collections") && <Button variant="ghost" size="sm" onClick={() => go("/billing/collections")}>Collect →</Button>}>
          <AgeingBar totals={at} />
          <ul className="mt-3 divide-y text-sm">
            {age.filter((r) => r.overdue > 0).slice(0, 4).map((r) => <li key={r.id} className="flex items-center justify-between py-1.5"><span className="truncate">{r.client}</span><span className="flex items-center gap-2"><span className="tabular-nums">{short(r.overdue)}</span><Badge text={`${r.oldestDays}d`} tone={r.oldestDays > 60 ? "red" : "amber"} /></span></li>)}
          </ul>
        </Section>
      </div>

      <div>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="h-4 w-4 text-amber-600" /> Things that could hurt you</h2>
        <RiskStrip go={go} items={[
          { label: "police verifications expired", n: rk.policeExpired, href: "/compliance/expiry", hot: true },
          { label: "licences or verifications due in 30 days", n: rk.policeSoon + rk.licence, href: "/compliance/expiry" },
          { label: "client contracts ending within 60 days", n: rk.contracts, href: "/customers/renewals", hot: true },
          { label: "sites losing money", n: losing, href: "/billing/profit", hot: true },
          { label: "clients over 60 days late", n: age.filter((r) => r.d60plus > 0).length, href: "/billing/collections", hot: true },
        ]} />
      </div>
    </div>
  );
}

/** For branch managers: the same picture, for their own branch. */
export function BranchHome({ me }: { me: Me }) {
  const [, go] = useLocation();
  const { data, loading } = useData(["employees", "sites", "customers", "attendance", "contracts"]);
  const branch = byId(data.employees, me.employeeId)?.branch as string | undefined;
  const cover = useMemo(() => coverage(data, branch ?? ""), [data, branch]);
  if (loading) return <Loading what="branch picture" />;
  const ct = coverageTotals(cover);
  const rk = risks(data, branch ?? "");
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={`Present today${branch ? `, ${branch}` : ""}`} value={`${ct.present} of ${ct.strength}`} progress={ct.pct} tone={ct.pct < 85 ? "amber" : "green"} note={`${ct.pct}% cover`} onClick={() => go("/operations/coverage")} />
        <Kpi label="Sites short-staffed" value={ct.short} tone={ct.short ? "red" : "green"} note={ct.short ? "call the missing staff" : "all covered"} onClick={() => go("/operations/coverage")} />
        <Kpi label="Not marked yet" value={ct.unmarked} tone={ct.unmarked > 15 ? "amber" : undefined} note="attendance still to be marked" onClick={() => go("/operations/coverage")} />
        <Kpi label="Papers expired or due" value={rk.policeExpired + rk.policeSoon + rk.licence} tone={rk.policeExpired ? "red" : undefined} note={`${rk.policeExpired} police verifications already expired`} onClick={() => go("/compliance/expiry")} />
      </div>
      <Section title="Where you are short today" action={<Button variant="ghost" size="sm" onClick={() => go("/operations/coverage")}>All sites →</Button>}><WeakSites rows={cover} go={go} /></Section>
    </div>
  );
}

/** What a guard or supervisor needs first thing: am I on duty, where, and one big button. */
export function StaffHome({ me }: { me: Me }) {
  const [, go] = useLocation();
  const lang = useLang();
  const tr = (s: string) => t(s, lang);
  const { data: mine } = useQuery<{ employee: { name: string }; site: { name: string } | null; checkins: any[]; marks: Record<string, string>; today: string }>({ queryKey: ["myAttendance"], queryFn: () => api("GET", "/api/me/attendance"), refetchInterval: 60_000 });
  const today = (mine?.checkins ?? []).filter((c) => c.date === mine?.today).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const last = today.at(-1);
  const isIn = last?.type === "In";
  const marks = Object.values(mine?.marks ?? {});
  const count = (...k: string[]) => marks.filter((m) => k.includes(m)).length;
  const todayMark = mine?.marks?.[String(Number(mine.today.slice(8, 10)))];
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{tr("Hello")}, {me.name.split(" ")[0]}</h1>
          {mine?.site && <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5" /> {tr("Your site")}: {mine.site.name}</p>}
        </div>
      </div>
      <Card className={`space-y-3 p-5 ${isIn ? "border-emerald-400" : ""}`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-foreground">{tr("Today")}</div>
            <div className="text-lg font-semibold">{isIn ? `${tr("You are checked in")}` : todayMark === "P" ? tr("Present") : tr("Not checked in yet")}</div>
            {last && <div className="text-sm text-muted-foreground">{isIn ? `${tr("On duty since")} ${today.find((c) => c.type === "In")?.time}` : `${last.type} · ${last.time}`}</div>}
          </div>
          {isIn ? <Badge text="On duty" tone="green" /> : null}
        </div>
        {mine?.site && <Button size="lg" className="h-16 w-full text-lg" onClick={() => go("/services/attendance")}>{isIn ? <LogOut /> : <LogIn />} {isIn ? tr("Check Out") : tr("Check In")}</Button>}
      </Card>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[[tr("Present"), count("P", "H"), GREEN], [tr("Absent"), count("A"), RED], [tr("Leave"), count("L"), AMBER], [tr("Weekly off"), count("WO"), GREY]].map(([label, n, c]) => (
          <div key={String(label)} className="rounded-xl border bg-card p-3"><div className="text-2xl font-semibold tabular-nums" style={{ color: String(c) }}>{n as number}</div><div className="text-[11px] text-muted-foreground">{label}</div></div>
        ))}
      </div>
      <p className="-mt-2 text-center text-xs text-muted-foreground">{tr("This month")}</p>
    </div>
  );
}

export function LangToggle() {
  const lang = useLang();
  return (
    <div className="inline-flex shrink-0 overflow-hidden rounded-md border text-xs font-medium" role="group" aria-label={t("Language", lang)}>
      {(["en", "hi"] as const).map((l) => <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={`px-2.5 py-1.5 ${lang === l ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{l === "en" ? "EN" : "हिं"}</button>)}
    </div>
  );
}
