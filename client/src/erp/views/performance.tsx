// Performance Dashboard: who is productive, who needs help and what each manager should do next.
// Scores come from verified task results, not from counting tasks (see perf.ts for the arithmetic).
import { useMemo, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { teamOf } from "@shared/erp/org";
import type { Person } from "@shared/erp/org";
import { downloadText, isoDate, niceDate } from "../lib";
import { Badge, Card, Select } from "../ui";
import { Task, useAct, useOrg, useTasks, when } from "../work";
import { addDays, useRange } from "../range";
import { ageDays, DEFAULT_WEIGHTS, daysLate, inPeriod, nextActions, PARTS, PartKey, PersonScore, QUADRANTS, scoreboard, statsOf, tone, Weights } from "../perf";
import { Loading } from "./insights";
import { RangeBar } from "./rangebar";

const TABS = [
  ["overview", "Company Overview"], ["departments", "Department Performance"], ["ranking", "Employee Ranking"], ["scorecard", "Individual Scorecard"],
  ["pending", "Pending / Overdue Tasks"], ["types", "Scheduled vs Ad-hoc"], ["trends", "Productivity Trends"], ["quadrant", "Quadrant Time View"],
  ["quality", "Quality & Rework"], ["queue", "Manager Action Queue"], ["reports", "Reports"],
] as const;
type Tab = (typeof TABS)[number][0];

const GREEN = "#1f8f6a", BLUE = "#2c6fbb", AMBER = "#d08a1f", RED = "#c0392b", GREY = "#8b95a7";
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const WEIGHTS_KEY = "erp-perf-weights";
const loadWeights = (): Weights => { try { const w = JSON.parse(localStorage.getItem(WEIGHTS_KEY) ?? "null"); if (w && PARTS.every((p) => typeof w[p.key] === "number")) return w; } catch { /* first visit */ } return DEFAULT_WEIGHTS; };

const Panel = ({ title, note, action, children, className }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <Card className={cn("p-4", className)}>
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b pb-2"><div><h2 className="text-sm font-bold uppercase tracking-wide">{title}</h2>{note && <p className="text-xs text-muted-foreground">{note}</p>}</div>{action}</div>
    {children}
  </Card>
);

const Metric = ({ label, value, note, colour, onClick }: { label: string; value: React.ReactNode; note?: string; colour?: string; onClick?: () => void }) => {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={cn("rounded-lg border border-l-4 bg-card p-3 text-left", onClick && "hover:border-primary")} style={{ borderLeftColor: colour ?? GREY }}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      {note && <div className="text-xs text-muted-foreground">{note}</div>}
    </Tag>
  );
};

const Trend = ({ t }: { t: PersonScore["trend"] }) => t === "up" ? <ArrowUp className="h-4 w-4 text-emerald-600" aria-label="Improving" /> : t === "down" ? <ArrowDown className="h-4 w-4 text-red-600" aria-label="Slipping" /> : <ArrowRight className="h-4 w-4 text-muted-foreground" aria-label="Steady" />;
const Bar100 = ({ value, colour }: { value: number; colour: string }) => <div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: colour }} /></div>;
const Score = ({ n }: { n: number | null }) => <span className="font-bold tabular-nums" style={{ color: tone(n) }}>{n ?? "—"}</span>;

const csv = (rows: (string | number)[][]) => rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");

export function Performance() {
  const { data: people = [], isLoading: loadingPeople } = useOrg();
  const { data: tasks = [], isLoading: loadingTasks } = useTasks();
  const range = useRange();
  const [tab, setTab] = useState<Tab>("overview");
  const [dept, setDept] = useState("");
  const [manager, setManager] = useState("");
  const [role, setRole] = useState("");
  const [picked, setPicked] = useState("");
  const [ageBucket, setAgeBucket] = useState("all");
  const [weights, setWeightsRaw] = useState<Weights>(loadWeights);
  const setWeights = (w: Weights) => { setWeightsRaw(w); try { localStorage.setItem(WEIGHTS_KEY, JSON.stringify(w)); } catch { /* private window */ } };

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const scope = useMemo(() => {
    const team = manager ? teamOf(people, manager) : null;
    return (t: Task) => {
      const p = byId.get(t.assigneeId);
      return !!p && (!dept || p.division === dept) && (!team || team.has(p.id) || p.id === manager);
    };
  }, [people, byId, dept, manager]);
  const scoped = useMemo(() => tasks.filter(scope), [tasks, scope]);
  const board = useMemo(() => scoreboard(scoped, people, range, weights), [scoped, people, range, weights]);
  const inRange = useMemo(() => scoped.filter((t) => inPeriod(t, range.from, range.to)), [scoped, range.from, range.to]);
  const all = useMemo(() => statsOf(inRange, weights), [inRange, weights]);

  const depts = useMemo(() => Array.from(new Set(people.filter((p) => tasks.some((t) => t.assigneeId === p.id)).map((p) => p.division))).sort(), [people, tasks]);
  const managers = useMemo(() => {
    const ids = new Set(people.filter((p) => p.reportsTo && tasks.some((t) => t.assigneeId === p.id)).map((p) => p.reportsTo));
    return people.filter((p) => ids.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [people, tasks]);
  const roles = useMemo(() => {
    const n = new Map<string, number>();
    board.forEach((b) => n.set(b.person.designation, (n.get(b.person.designation) ?? 0) + 1));
    return Array.from(n.entries()).sort((a, b) => b[1] - a[1]);
  }, [board]);
  const compare = role || roles[0]?.[0] || "";
  const ranked = useMemo(() => board.filter((b) => b.person.designation === compare).sort((a, b) => (b.stats.score ?? 0) - (a.stats.score ?? 0)), [board, compare]);
  const selected = board.find((b) => b.person.id === picked) ?? ranked[0] ?? board[0];

  if (loadingPeople || loadingTasks) return <Loading what="performance figures" />;
  if (!tasks.length) return <Card className="p-6 text-sm text-muted-foreground">There is no task history to measure yet. Give work through the Task Board and this dashboard fills in as it is finished and verified.</Card>;

  const open = (who: string) => { setPicked(who); setTab("scorecard"); };
  const personTasks = (id: string) => tasks.filter((t) => t.assigneeId === id && inPeriod(t, range.from, range.to));
  const pending = inRange.filter((t) => t.status !== "Done");
  const aged = (t: Task) => ageDays(t);
  const bucket = (t: Task) => (aged(t) <= 2 ? "0-2" : aged(t) <= 7 ? "3-7" : "7+");
  const buckets = { "0-2": pending.filter((t) => bucket(t) === "0-2").length, "3-7": pending.filter((t) => bucket(t) === "3-7").length, "7+": pending.filter((t) => bucket(t) === "7+").length };

  // One row per department
  const deptRows = depts.map((d) => {
    const mine = inRange.filter((t) => byId.get(t.assigneeId)?.division === d);
    const s = statsOf(mine, weights);
    const people_ = new Set(mine.map((t) => t.assigneeId)).size;
    return { dept: d, people: people_, s };
  }).filter((r) => r.s.assigned > 0).sort((a, b) => (b.s.score ?? 0) - (a.s.score ?? 0));

  // Trend buckets: weeks for short periods, months for long ones
  const step = range.days > 100 ? 30 : 7;
  const trend = (() => {
    const out: { label: string; Score: number; "Closure %": number; "On time %": number }[] = [];
    for (let from = range.from; from <= range.to; from = addDays(from, step)) {
      const to = addDays(from, step - 1) > range.to ? range.to : addDays(from, step - 1);
      const s = statsOf(scoped.filter((t) => inPeriod(t, from, to)), weights);
      if (s.assigned) out.push({ label: niceDate(from).slice(0, 6), Score: s.score ?? 0, "Closure %": pct(s.closed, s.assigned), "On time %": s.closed + s.overdue ? pct(s.closed - s.late, s.closed + s.overdue) : 0 });
    }
    return out;
  })();

  const csvScore = () => downloadText(`scorecards-${range.from}-to-${range.to}.csv`, csv([["Employee", "Code", "Role", "Department", "Score", "Assigned", "Closed", "Pending", "Overdue", "Verified", "Avg quality", "Reworks"],
    ...board.map((b) => [b.person.name, b.person.code, b.person.designation, b.person.division, b.stats.score ?? "", b.stats.assigned, b.stats.closed, b.stats.pending, b.stats.overdue, b.stats.verified, b.stats.quality?.toFixed(1) ?? "", b.stats.rework])]));
  const csvOverdue = () => downloadText(`overdue-${isoDate()}.csv`, csv([["Task", "Owner", "Department", "Type", "Due", "Days late", "Status"],
    ...pending.filter((t) => new Date(t.due).getTime() < Date.now()).map((t) => [t.title, byId.get(t.assigneeId)?.name ?? "", byId.get(t.assigneeId)?.division ?? "", t.kind ?? "Ad-hoc", t.due, daysLate(t), t.status])]));
  const csvDept = () => downloadText(`departments-${range.from}-to-${range.to}.csv`, csv([["Department", "People", "Assigned", "Closed", "Overdue", "Closure %", "Score"], ...deptRows.map((r) => [r.dept, r.people, r.s.assigned, r.s.closed, r.s.overdue, pct(r.s.closed, r.s.assigned), r.s.score ?? ""])]));

  const sel = selected;
  const snapshot = sel && (
    <Panel title="Selected employee: performance snapshot" note={`${sel.person.name} | ${sel.person.designation}`} action={<Button size="sm" variant="outline" onClick={() => open(sel.person.id)}>Full scorecard</Button>}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="KPI score" value={<Score n={sel.stats.score} />} />
        <Metric label="Completed" value={sel.stats.closed} colour={GREEN} />
        <Metric label="Pending" value={sel.stats.pending} colour={AMBER} />
        <Metric label="Overdue" value={sel.stats.overdue} colour={RED} />
      </div>
      <div className="mt-3 text-sm font-semibold">Next manager actions</div>
      <ul className="list-disc space-y-0.5 pl-5 text-sm">{nextActions(sel.stats).map((a) => <li key={a}>{a}</li>)}</ul>
    </Panel>
  );

  const rankTable = (rows: PersonScore[], limit?: number) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground"><th className="py-1.5 pr-2">Rank</th><th className="pr-2">Employee / department</th><th className="pr-2 text-right">Score</th><th className="pr-2 text-right">Closed</th><th className="pr-2 text-right">Pending</th><th className="pr-2 text-right">Overdue</th><th className="text-center">Trend</th></tr></thead>
        <tbody>
          {(limit ? rows.slice(0, limit) : rows).map((b, i) => (
            <tr key={b.person.id} className={cn("cursor-pointer border-b last:border-0 hover:bg-muted/50", sel?.person.id === b.person.id && "bg-primary/5")} onClick={() => setPicked(b.person.id)}>
              <td className="py-2 pr-2 font-semibold text-primary">{String(i + 1).padStart(2, "0")}</td>
              <td className="pr-2"><button className="text-left font-medium hover:underline" onClick={(e) => { e.stopPropagation(); open(b.person.id); }}>{b.person.name}</button><div className="text-xs text-muted-foreground">{b.person.division}</div></td>
              <td className="pr-2 text-right"><Score n={b.stats.score} /></td><td className="pr-2 text-right tabular-nums">{b.stats.closed}</td><td className="pr-2 text-right tabular-nums text-amber-700">{b.stats.pending}</td>
              <td className={cn("pr-2 text-right tabular-nums", b.stats.overdue ? "font-semibold text-red-700" : "")}>{b.stats.overdue}</td><td><div className="flex justify-center"><Trend t={b.trend} /></div></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">No one had work in this period.</td></tr>}
        </tbody>
      </table>
    </div>
  );

  const roleSelect = (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">Compare within
      <Select label="Compare within" value={compare} onChange={setRole} options={roles.map(([r, n]) => ({ value: r, label: `${r} (${n})` }))} className="w-48" />
    </label>
  );

  const views: Record<Tab, React.ReactNode> = {
    overview: (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
          <Metric label="People with work" value={board.length} note="in this view" colour={BLUE} />
          <Metric label="Tasks assigned" value={all.assigned} note="due in this period" colour={BLUE} onClick={() => setTab("types")} />
          <Metric label="Completed" value={all.closed} note={`${pct(all.closed, all.assigned)}% closure`} colour={GREEN} />
          <Metric label="Pending" value={all.pending} note="not yet completed, includes overdue" colour={AMBER} onClick={() => { setAgeBucket("all"); setTab("pending"); }} />
          <Metric label="Overdue" value={all.overdue} note="action required" colour={RED} onClick={() => { setAgeBucket("late"); setTab("pending"); }} />
          <Metric label="Avg productivity" value={<><Score n={all.score} /> <span className="text-sm font-normal text-muted-foreground">/ 100</span></>} note="weighted team score" colour={GREEN} />
        </div>
        <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
          <Panel title="Employee productivity ranking" note="Ranked only within the same role, so like is compared with like." action={roleSelect}>{rankTable(ranked, 7)}</Panel>
          <div className="space-y-3">
            <Panel title="Task status: management action view">
              <div className="grid grid-cols-2 gap-2">
                <Metric label="Scheduled tasks" value={all.scheduled} colour={BLUE} onClick={() => setTab("types")} /><Metric label="Ad-hoc tasks" value={all.adhoc} colour="#7a4fb5" onClick={() => setTab("types")} />
                <Metric label="Pending" value={all.pending} colour={AMBER} /><Metric label="Overdue" value={all.overdue} colour={RED} />
              </div>
              <div className="mt-3 text-xs font-semibold text-muted-foreground">Pending task ageing (days since it was given)</div>
              <div className="mt-1 flex gap-6 text-sm">{Object.entries(buckets).map(([k, v]) => <button key={k} className="hover:underline" onClick={() => { setAgeBucket(k); setTab("pending"); }}>{k === "7+" ? "Above 7 days" : `${k} days`} <b className={cn("ml-1", k === "7+" ? "text-red-700" : k === "3-7" ? "text-amber-700" : "text-emerald-700")}>{v}</b></button>)}</div>
            </Panel>
            <Panel title="How the productivity score is calculated" note="Role-wise targets and weights are set by management.">
              {PARTS.map((p) => <div key={p.key} className="flex justify-between border-b py-1 text-sm last:border-0"><span>{p.label}</span><b className="text-primary">{weights[p.key]}%</b></div>)}
            </Panel>
          </div>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title="Department performance comparison" note="Department score is based on role-adjusted team results, not raw task counts.">
            <div className="space-y-2">{deptRows.map((r) => <div key={r.dept} className="grid grid-cols-[130px_1fr_60px] items-center gap-2 text-sm"><span className="truncate">{r.dept}</span><Bar100 value={r.s.score ?? 0} colour={tone(r.s.score)} /><b className="text-right tabular-nums">{r.s.score}/100</b></div>)}</div>
          </Panel>
          {snapshot}
        </div>
      </div>
    ),

    departments: (
      <div className="space-y-3">
        <Panel title="Department performance" note="Every figure counts only work due in the chosen period.">
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground"><th className="py-1.5">Department</th><th className="text-right">People</th><th className="text-right">Assigned</th><th className="text-right">Closed</th><th className="text-right">Overdue</th><th className="text-right">Closure</th><th className="text-right">Quality</th><th className="w-40 pl-3">Score</th></tr></thead>
            <tbody>{deptRows.map((r) => <tr key={r.dept} className="border-b last:border-0"><td className="py-2 font-medium">{r.dept}</td><td className="text-right tabular-nums">{r.people}</td><td className="text-right tabular-nums">{r.s.assigned}</td><td className="text-right tabular-nums">{r.s.closed}</td><td className={cn("text-right tabular-nums", r.s.overdue && "text-red-700")}>{r.s.overdue}</td><td className="text-right tabular-nums">{pct(r.s.closed, r.s.assigned)}%</td><td className="text-right tabular-nums">{r.s.quality ? r.s.quality.toFixed(1) : "—"}</td><td className="pl-3"><div className="flex items-center gap-2"><div className="flex-1"><Bar100 value={r.s.score ?? 0} colour={tone(r.s.score)} /></div><Score n={r.s.score} /></div></td></tr>)}</tbody>
          </table></div>
        </Panel>
        <Panel title="Score by department"><div className="h-72"><ResponsiveContainer><BarChart data={deptRows.map((r) => ({ name: r.dept, Score: r.s.score ?? 0 }))} layout="vertical" margin={{ left: window.innerWidth < 640 ? 0 : 40 }}><CartesianGrid horizontal={false} strokeDasharray="3 3" /><XAxis type="number" domain={[0, 100]} /><YAxis type="category" dataKey="name" width={window.innerWidth < 640 ? 92 : 150} tick={{ fontSize: window.innerWidth < 640 ? 10 : 12 }} /><Tooltip /><Bar dataKey="Score" fill={BLUE} radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div></Panel>
      </div>
    ),

    ranking: (
      <Panel title="Employee ranking" note="Ranked within one role at a time. Click a name for the full scorecard." action={roleSelect}>{rankTable(ranked)}</Panel>
    ),

    scorecard: (
      <div className="space-y-3">
        <Card className="p-3"><label className="flex flex-wrap items-center gap-2 text-sm font-medium">Employee
          <Select label="Employee" value={sel?.person.id ?? ""} onChange={setPicked} className="w-80" options={board.slice().sort((a, b) => a.person.name.localeCompare(b.person.name)).map((b) => ({ value: b.person.id, label: `${b.person.name} - ${b.person.designation}` }))} />
        </label></Card>
        {sel ? (() => {
          const mine = personTasks(sel.person.id).sort((a, b) => b.due.localeCompare(a.due));
          return (
            <>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
                <Metric label="Score" value={<Score n={sel.stats.score} />} note={sel.before === null ? "no earlier period" : `${sel.before} in the period before`} colour={tone(sel.stats.score)} />
                <Metric label="Assigned" value={sel.stats.assigned} colour={BLUE} /><Metric label="Closed" value={sel.stats.closed} note={`${pct(sel.stats.closed, sel.stats.assigned)}% closure`} colour={GREEN} />
                <Metric label="Pending" value={sel.stats.pending} colour={AMBER} /><Metric label="Overdue" value={sel.stats.overdue} colour={RED} /><Metric label="Avg quality" value={sel.stats.quality ? `${sel.stats.quality.toFixed(1)}/5` : "—"} note={`${sel.stats.rework} sent back`} colour={GREEN} />
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                <Panel title="Where the score comes from">
                  <div className="space-y-3">{PARTS.map((p) => <div key={p.key} title={p.help}><div className="mb-1 flex justify-between text-sm"><span>{p.label} <span className="text-xs text-muted-foreground">({weights[p.key]}%)</span></span><b className="tabular-nums">{Math.round(sel.stats.parts[p.key])}</b></div><Bar100 value={sel.stats.parts[p.key]} colour={tone(sel.stats.parts[p.key])} /></div>)}</div>
                </Panel>
                <Panel title="Next manager actions"><ul className="list-disc space-y-1 pl-5 text-sm">{nextActions(sel.stats).map((a) => <li key={a}>{a}</li>)}</ul></Panel>
              </div>
              <Panel title="Tasks in this period" note={`${mine.length} task${mine.length === 1 ? "" : "s"}`}>
                <div className="max-h-96 overflow-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground"><th className="py-1.5">Task</th><th>Type</th><th>Due</th><th>Status</th><th className="text-right">Quality</th></tr></thead>
                  <tbody>{mine.map((t) => <tr key={t.id} className="border-b last:border-0"><td className="py-1.5 pr-2">{t.title}</td><td>{t.kind ?? "Ad-hoc"}</td><td>{niceDate(t.due)}</td><td><Badge text={t.status} tone={t.status === "Done" ? "green" : new Date(t.due).getTime() < Date.now() ? "red" : "grey"} /></td><td className="text-right">{t.verified ? `${t.quality}/5` : t.status === "Done" ? "to verify" : ""}</td></tr>)}</tbody></table></div>
              </Panel>
            </>
          );
        })() : <Card className="p-6 text-sm text-muted-foreground">No one had work in this period.</Card>}
      </div>
    ),

    pending: (() => {
      const rows = pending.filter((t) => ageBucket === "all" || (ageBucket === "late" ? new Date(t.due).getTime() < Date.now() : bucket(t) === ageBucket)).sort((a, b) => a.due.localeCompare(b.due));
      return (
        <Panel title="Pending and overdue tasks" note="Click a filter to narrow it. The reason is the last note on the task."
          action={<div className="flex flex-wrap gap-1">{[["all", "All pending"], ["late", "Overdue"], ["0-2", "0-2 days"], ["3-7", "3-7 days"], ["7+", "Above 7 days"]].map(([k, l]) => <button key={k} onClick={() => setAgeBucket(k)} className={cn("rounded-full border px-2.5 py-1 text-xs", ageBucket === k ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary")}>{l}</button>)}</div>}>
          <div className="max-h-[32rem] overflow-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground"><th className="py-1.5">Task</th><th>Owner</th><th>Type</th><th>Due</th><th className="text-right">Days late</th><th>Reason / last note</th></tr></thead>
            <tbody>{rows.slice(0, 200).map((t) => <tr key={t.id} className="border-b align-top last:border-0"><td className="py-1.5 pr-2">{t.title}</td><td className="pr-2"><button className="font-medium hover:underline" onClick={() => open(t.assigneeId)}>{byId.get(t.assigneeId)?.name}</button><div className="text-xs text-muted-foreground">{byId.get(t.assigneeId)?.division}</div></td><td>{t.kind ?? "Ad-hoc"}</td><td>{when(t.due)}</td><td className={cn("text-right tabular-nums", daysLate(t) && new Date(t.due).getTime() < Date.now() ? "font-semibold text-red-700" : "")}>{new Date(t.due).getTime() < Date.now() ? daysLate(t) : ""}</td><td className="text-muted-foreground">{t.status === "Blocked" ? "Blocked. " : !t.acceptedAt ? "Not accepted yet. " : ""}{t.comments.at(-1)?.text ?? ""}</td></tr>)}
              {!rows.length && <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">Nothing pending here.</td></tr>}</tbody></table></div>
          {rows.length > 200 && <div className="mt-2 text-xs text-muted-foreground">Showing the 200 oldest of {rows.length}. Download the report for all of them.</div>}
        </Panel>
      );
    })(),

    types: (() => {
      const mk = (kind: string) => statsOf(inRange.filter((t) => (t.kind ?? "Ad-hoc") === kind), weights);
      const rows = [["Scheduled", mk("Scheduled"), "Repeating work set up once: it should almost never go late."], ["Ad-hoc", mk("Ad-hoc"), "One-off work given on the day: it shows who can absorb extra load."]] as const;
      return (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">{rows.map(([k, s, note]) => <Panel key={k} title={k} note={note}><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Metric label="Tasks" value={s.assigned} colour={BLUE} /><Metric label="Closure" value={`${pct(s.closed, s.assigned)}%`} colour={GREEN} /><Metric label="On time" value={`${s.closed + s.overdue ? pct(s.closed - s.late, s.closed + s.overdue) : 0}%`} colour={GREEN} /><Metric label="Overdue" value={s.overdue} colour={RED} /></div><div className="mt-2 text-xs text-muted-foreground">{s.hours} planned hours</div></Panel>)}</div>
          <Panel title="Scheduled and ad-hoc work by department"><div className="h-72"><ResponsiveContainer><BarChart data={deptRows.map((r) => ({ name: r.dept, Scheduled: r.s.scheduled, "Ad-hoc": r.s.adhoc }))} layout="vertical" margin={{ left: window.innerWidth < 640 ? 0 : 40 }}><CartesianGrid horizontal={false} strokeDasharray="3 3" /><XAxis type="number" /><YAxis type="category" dataKey="name" width={window.innerWidth < 640 ? 92 : 150} tick={{ fontSize: window.innerWidth < 640 ? 10 : 12 }} /><Tooltip /><Legend /><Bar dataKey="Scheduled" stackId="a" fill={BLUE} /><Bar dataKey="Ad-hoc" stackId="a" fill="#7a4fb5" /></BarChart></ResponsiveContainer></div></Panel>
        </div>
      );
    })(),

    trends: (
      <Panel title="Productivity trends" note={`${step === 7 ? "Week by week" : "Month by month"} over ${range.days} days. Each point counts the work due in that ${step === 7 ? "week" : "month"}.`}>
        {trend.length < 2 ? <p className="py-8 text-center text-sm text-muted-foreground">Pick a longer period (for example the last 3 months) to see a trend.</p> :
          <div className="h-80"><ResponsiveContainer><LineChart data={trend}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" /><YAxis domain={[0, 100]} /><Tooltip /><Legend /><Line type="monotone" dataKey="Score" stroke={BLUE} strokeWidth={2.5} /><Line type="monotone" dataKey="Closure %" stroke={GREEN} /><Line type="monotone" dataKey="On time %" stroke={AMBER} /></LineChart></ResponsiveContainer></div>}
      </Panel>
    ),

    quadrant: (() => {
      const closed = inRange.filter((t) => t.status === "Done");
      const hours = QUADRANTS.map((q) => closed.filter((t) => (t.quadrant ?? 2) === q.n).reduce((a, t) => a + (t.hours ?? 1), 0));
      const total = hours.reduce((a, b) => a + b, 0);
      return (
        <div className="space-y-3">
          <Panel title="Where the time went" note="Hours on finished work, by the Eisenhower quadrant chosen when the task was given. Good teams spend most time in the second box.">
            <div className="grid gap-2 sm:grid-cols-2">{QUADRANTS.map((q, i) => <div key={q.n} className="rounded-lg border-l-4 bg-muted/40 p-4" style={{ borderLeftColor: q.colour }}><div className="text-xs font-semibold uppercase text-muted-foreground">Q{q.n} · {q.note}</div><div className="font-semibold">{q.label}</div><div className="text-3xl font-bold tabular-nums" style={{ color: q.colour }}>{pct(hours[i], total)}%</div><div className="text-xs text-muted-foreground">{hours[i]} hours</div></div>)}</div>
          </Panel>
          <Panel title="Time use by department"><div className="h-72"><ResponsiveContainer><BarChart data={deptRows.map((r) => { const c = inRange.filter((t) => t.status === "Done" && byId.get(t.assigneeId)?.division === r.dept); return { name: r.dept, ...Object.fromEntries(QUADRANTS.map((q) => [`Q${q.n}`, c.filter((t) => (t.quadrant ?? 2) === q.n).reduce((a, t) => a + (t.hours ?? 1), 0)])) }; })} layout="vertical" margin={{ left: window.innerWidth < 640 ? 0 : 40 }}><CartesianGrid horizontal={false} strokeDasharray="3 3" /><XAxis type="number" /><YAxis type="category" dataKey="name" width={window.innerWidth < 640 ? 92 : 150} tick={{ fontSize: window.innerWidth < 640 ? 10 : 12 }} /><Tooltip /><Legend />{QUADRANTS.map((q) => <Bar key={q.n} dataKey={`Q${q.n}`} stackId="a" fill={q.colour} />)}</BarChart></ResponsiveContainer></div></Panel>
        </div>
      );
    })(),

    quality: (() => {
      const reworked = inRange.filter((t) => (t.rework ?? 0) > 0).sort((a, b) => (b.rework ?? 0) - (a.rework ?? 0));
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Metric label="Average quality" value={all.quality ? `${all.quality.toFixed(1)}/5` : "—"} note="from verified work" colour={GREEN} /><Metric label="Verified" value={`${pct(all.verified, all.closed)}%`} note={`${all.unverified} finished, not yet checked`} colour={BLUE} onClick={() => setTab("queue")} />
            <Metric label="Rework rate" value={`${pct(all.rework, all.closed)}%`} note={`${all.rework} times sent back`} colour={AMBER} /><Metric label="Late finishes" value={all.late} note="done after the due time" colour={RED} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Panel title="Average quality by department"><div className="space-y-2">{deptRows.map((r) => <div key={r.dept} className="grid grid-cols-[130px_1fr_50px] items-center gap-2 text-sm"><span className="truncate">{r.dept}</span><Bar100 value={(r.s.quality ?? 0) * 20} colour={tone((r.s.quality ?? 0) * 20)} /><b className="text-right tabular-nums">{r.s.quality ? r.s.quality.toFixed(1) : "—"}</b></div>)}</div></Panel>
            <Panel title="Work sent back for correction" note={`${reworked.length} task${reworked.length === 1 ? "" : "s"}`}>
              <div className="max-h-72 overflow-auto text-sm">{reworked.slice(0, 40).map((t) => <div key={t.id} className="flex justify-between gap-2 border-b py-1.5 last:border-0"><span>{t.title}<span className="block text-xs text-muted-foreground">{byId.get(t.assigneeId)?.name}</span></span><Badge text={`${t.rework}x`} tone="amber" /></div>)}{!reworked.length && <p className="text-muted-foreground">None in this period.</p>}</div>
            </Panel>
          </div>
        </div>
      );
    })(),

    queue: <ActionQueue tasks={scoped} byId={byId} />,

    reports: (
      <Panel title="Reports" note={`For ${niceDate(range.from)} to ${niceDate(range.to)}. They open in Excel.`}>
        <div className="grid gap-3 md:grid-cols-3">
          {[["Employee scorecards", "Score, closed, pending, overdue, quality for everyone in this view", csvScore], ["Overdue tasks", "Every late task with the owner and how many days late", csvOverdue], ["Department summary", "One line per department", csvDept]].map(([t, d, f]) => (
            <div key={t as string} className="rounded-lg border p-3"><div className="font-semibold">{t as string}</div><p className="mb-3 text-xs text-muted-foreground">{d as string}</p><Button variant="outline" size="sm" onClick={f as () => void}><Download /> Download</Button></div>
          ))}
        </div>
      </Panel>
    ),
  };

  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-3">
        <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
          <label className="text-xs font-medium text-muted-foreground">Department<Select label="Department" value={dept} onChange={setDept} placeholder="All" options={depts} className="w-full sm:w-48" /></label>
          <label className="text-xs font-medium text-muted-foreground">Manager<Select label="Manager" value={manager} onChange={setManager} placeholder="All" options={managers.map((m) => ({ value: m.id, label: m.name }))} className="w-full sm:w-48" /></label>
          <details className="col-span-2 w-full text-sm sm:ml-auto sm:w-auto"><summary className="cursor-pointer text-muted-foreground">Score weights</summary>
            <div className="z-10 mt-1 w-full space-y-2 rounded-lg border bg-card p-3 shadow-lg sm:absolute sm:right-6 sm:w-80">
              {PARTS.map((p) => <label key={p.key} className="block text-xs"><span className="flex justify-between"><span>{p.label}</span><b>{weights[p.key]}%</b></span><input type="range" min={0} max={60} step={5} className="w-full" value={weights[p.key]} onChange={(e) => setWeights({ ...weights, [p.key as PartKey]: Number(e.target.value) })} /></label>)}
              <Button variant="ghost" size="sm" onClick={() => setWeights(DEFAULT_WEIGHTS)}>Reset to standard</Button>
            </div>
          </details>
        </div>
        <RangeBar className="border-0 p-0" />
      </Card>
      <div className="grid gap-3 lg:grid-cols-[200px_1fr]">
        <label className="text-xs font-medium text-muted-foreground sm:hidden">Section<Select label="Section" value={tab} onChange={(x) => setTab(x as Tab)} options={TABS.map(([value, label]) => ({ value, label }))} /></label>
        <nav aria-label="Performance sections" className="hidden gap-1 overflow-x-auto sm:flex lg:flex-col lg:overflow-visible">
          {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} aria-current={tab === k} className={cn("whitespace-nowrap rounded-md px-3 py-2 text-left text-sm", tab === k ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{l}</button>)}
        </nav>
        <div className="min-w-0">{views[tab]}</div>
      </div>
    </div>
  );
}

/** What each manager has to do now: check finished work, chase late work, pick up work nobody accepted. */
function ActionQueue({ tasks, byId }: { tasks: Task[]; byId: Map<string, Person> }) {
  const act = useAct("tasks");
  const [why, setWhy] = useState<Record<string, string>>({});
  const { data: people = [] } = useOrg();
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const now = Date.now();
  const toVerify = tasks.filter((t) => t.status === "Done" && !t.verified && t.assignedBy !== t.assigneeId).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));
  const late = tasks.filter((t) => t.status !== "Done" && new Date(t.due).getTime() < now).sort((a, b) => a.due.localeCompare(b.due));
  const idle = tasks.filter((t) => !t.acceptedAt && now - new Date(t.assignedAt ?? now).getTime() > 86_400_000);
  const verify = (t: Task, q: number) => act.mutate({ url: `/api/tasks/${t.id}`, body: { action: "verify", value: q }, message: `Verified, ${q}/5` });
  const back = (t: Task) => act.mutate({ url: `/api/tasks/${t.id}`, body: { action: "rework", value: why[t.id] }, message: "Sent back for rework" }, { onSuccess: () => setWhy({ ...why, [t.id]: "" }) });
  const nudge = (t: Task) => act.mutate({ url: `/api/tasks/${t.id}`, body: { action: "comment", value: "Reminder: this is overdue. Please update me today." }, message: "Reminder sent" });
  return (
    <div className="space-y-3">
      <Panel title={`Finished work waiting for your check (${toVerify.length})`} note="Rate it 1 to 5 to verify it, or send it back with what to correct. Only verified work earns full output credit.">
        <div className="max-h-96 space-y-2 overflow-auto">{toVerify.slice(0, 30).map((t) => (
          <div key={t.id} className="rounded-lg border p-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><b>{t.title}</b><div className="text-xs text-muted-foreground">{name(t.assigneeId)} · finished {when(t.doneAt)}</div></div>
              <div className="flex items-center gap-1">{[1, 2, 3, 4, 5].map((q) => <Button key={q} size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={`Verify with quality ${q}`} onClick={() => verify(t, q)}>{q}</Button>)}</div></div>
            <div className="mt-2 flex gap-2"><input aria-label="What to correct" className="h-8 flex-1 rounded-md border bg-card px-2 text-xs" placeholder="Not right? Say what to correct" value={why[t.id] ?? ""} onChange={(e) => setWhy({ ...why, [t.id]: e.target.value })} /><Button size="sm" variant="outline" disabled={!(why[t.id] ?? "").trim()} onClick={() => back(t)}>Send back</Button></div>
          </div>))}
          {!toVerify.length && <p className="text-sm text-muted-foreground">Nothing is waiting for a check.</p>}</div>
      </Panel>
      <Panel title={`Overdue work to chase (${late.length})`}>
        <div className="max-h-72 overflow-auto text-sm">{late.slice(0, 30).map((t) => <div key={t.id} className="flex items-center justify-between gap-2 border-b py-1.5 last:border-0"><span>{t.title}<span className="block text-xs text-muted-foreground">{name(t.assigneeId)} · {daysLate(t)} day{daysLate(t) === 1 ? "" : "s"} late</span></span><Button size="sm" variant="outline" onClick={() => nudge(t)}>Send reminder</Button></div>)}{!late.length && <p className="text-muted-foreground">Nothing is overdue.</p>}</div>
      </Panel>
      <Panel title={`Given but not accepted for over a day (${idle.length})`}>
        <div className="max-h-56 overflow-auto text-sm">{idle.slice(0, 20).map((t) => <div key={t.id} className="border-b py-1.5 last:border-0">{t.title}<span className="block text-xs text-muted-foreground">{name(t.assigneeId)} · given {when(t.assignedAt)}</span></div>)}{!idle.length && <p className="text-muted-foreground">Everyone has picked up their work.</p>}</div>
      </Panel>
    </div>
  );
}
