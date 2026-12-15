// Employee self service: raise a request, see the route and SLA, approve, leave balance, own documents.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { AlertTriangle, Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { computePay } from "@shared/erp/payroll";
import { api, byId, isoDate, Me, monthOf, niceDate, niceMonth, rupees } from "../lib";
import { Badge, Card, DataTable, FileInput, inputClass, Modal, PrintSheet, Select, Stat } from "../ui";
import { Ask, useAct, useAsks, when } from "../work";
import { extraFor, monthOptions, payData } from "./report";
import { Slip } from "./payroll";
import { Document } from "./recruitment";

const useMe = () => useQuery<Me>({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/api/me") }).data!;
const summary = (r: Ask) => [r.leaveType, r.from && `${niceDate(r.from)}${r.to !== r.from ? ` to ${niceDate(r.to)}` : ""}`, r.days ? `${r.days} day(s)` : "", r.detail].filter(Boolean).join(" · ");

function SlaBadge({ r }: { r: Ask }) {
  if (r.status !== "Pending") return <Badge text={r.status} tone={r.status === "Approved" ? "green" : r.status === "Rejected" ? "red" : "grey"} />;
  if (r.overdueHours || r.escalatedNames.length) return <Badge text={`Late by ${r.overdueHours}h`} tone="red" />;
  return <Badge text={`Due ${when(r.dueAt)}`} tone="amber" />;
}

/** Where a request has been, where it is now and who else can see it. */
function Timeline({ r }: { r: Ask }) {
  return (
    <ol className="space-y-3 border-l-2 pl-4">
      <li className="relative text-sm"><Dot tone="bg-emerald-500" /><b>Raised</b> by {r.personName} · {when(r.createdAt)}</li>
      {r.steps.map((s, i) => {
        const now = r.status === "Pending" && i === r.current;
        return (
          <li key={i} className="relative text-sm">
            <Dot tone={s.decision === "Approved" ? "bg-emerald-500" : s.decision === "Rejected" ? "bg-red-500" : now ? "bg-amber-500" : "bg-muted-foreground/40"} />
            <b>{i + 1}. {s.label}</b> — {s.approverName} <span className="text-muted-foreground">({s.to}, SLA {s.slaHours}h)</span>
            {s.decision && <div className="text-muted-foreground">{s.decision} by {s.decidedByName || s.approverName} · {when(s.decidedAt)}{s.note ? ` — ${s.note}` : ""}</div>}
            {now && <div className={r.overdueHours ? "font-semibold text-destructive" : "text-muted-foreground"}>
              Waiting here since {when(s.startedAt)}. {r.overdueHours ? `SLA missed by ${r.overdueHours} hour(s).` : `Due by ${when(r.dueAt)}.`}
            </div>}
            {now && r.escalatedNames.length > 0 && <div className="mt-1 flex items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-red-700 dark:bg-red-500/20 dark:text-red-300"><AlertTriangle className="h-4 w-4" /> Escalated to {r.escalatedNames.join(", then ")}</div>}
          </li>
        );
      })}
    </ol>
  );
}
const Dot = ({ tone }: { tone: string }) => <span className={cn("absolute -left-[23px] top-1 h-3 w-3 rounded-full", tone)} />;

function AskDialog({ r, onClose }: { r: Ask; onClose: () => void }) {
  const me = useMe();
  const act = useAct("requests", "data");
  const [note, setNote] = useState("");
  const send = (action: string, message: string) => act.mutate({ url: `/api/requests/${r.id}`, body: { action, note }, message }, { onSuccess: onClose });
  return (
    <Modal wide title={`${r.number} · ${r.typeName}`} description={`${r.personName} (${r.personCode}) · ${r.division}`} onClose={onClose}>
      <div className="text-sm"><div>{summary(r)}</div><div className="mt-1">Reason: {r.reason}</div>{r.attachment && <a className="text-primary underline" href={r.attachment} target="_blank" rel="noreferrer">View attachment</a>}</div>
      <Timeline r={r} />
      {r.canDecide && (
        <>
          <textarea aria-label="Note" className={cn(inputClass, "h-16 py-2")} placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="destructive" disabled={act.isPending} onClick={() => send("reject", "Rejected")}><X /> Reject</Button>
            <Button disabled={act.isPending} onClick={() => send("approve", "Approved")}><Check /> Approve</Button>
          </div>
        </>
      )}
      {r.status === "Pending" && r.personId === me.employeeId && <Button variant="outline" className="justify-self-start" onClick={() => send("withdraw", "Request withdrawn")}>Withdraw request</Button>}
    </Modal>
  );
}

function AskTable({ name, rows, empty, toolbar, who }: { name: string; rows: Ask[]; empty?: string; toolbar?: React.ReactNode; who?: boolean }) {
  const [openId, setOpen] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId);
  // A link such as /services/requests?open=<id> opens that request directly
  const [location, navigate] = useLocation();
  const wanted = new URLSearchParams(useSearch()).get("open");
  useEffect(() => { if (wanted) setOpen(wanted); }, [wanted]);
  const close = () => { setOpen(null); if (wanted) navigate(location, { replace: true }); };
  return (
    <>
      <DataTable name={name} rows={rows} empty={empty} toolbar={toolbar}
        columns={[
          { label: "No.", value: (r) => r.number }, { label: "Request", value: (r) => r.typeName },
          ...(who ? [{ label: "Employee", value: (r: any) => `${r.personName} (${r.personCode})` }, { label: "Division", value: (r: any) => r.division }] : []),
          { label: "Details", value: (r) => summary(r as Ask) || r.reason }, { label: "Raised", value: (r) => niceDate(r.createdAt) },
          { label: "Now with", value: (r) => r.withName || "Closed" },
          { label: "SLA", value: (r) => (r.status === "Pending" ? (r.overdueHours ? "Late" : "On time") : r.status), render: (r) => <SlaBadge r={r as Ask} /> },
          { label: "Escalated to", value: (r) => (r as Ask).escalatedNames.join(", ") },
        ]}
        actions={(r) => <Button size="sm" variant={(r as Ask).canDecide ? "default" : "outline"} onClick={() => setOpen(r.id)}>{(r as Ask).canDecide ? "Decide" : "Track"}</Button>} />
      {open && <AskDialog r={open} onClose={close} />}
    </>
  );
}

function RaiseForm({ type, onClose }: { type: any; onClose: () => void }) {
  const act = useAct("requests");
  const { data } = useAsks();
  const [v, setV] = useState<Record<string, string>>({ leaveType: "Casual leave", from: isoDate(), to: isoDate(), reason: "", detail: "" });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const dated = ["Leave", "Overtime"].includes(type.kind);
  const detailLabel = ({ "Security dress / uniform": "Items, sizes and where to deliver", "System access": "Which system or application?", "ID card": "New card or replacement?", Overtime: "Hours worked", "Salary query": "Which month?" } as Record<string, string>)[type.kind];
  return (
    <Modal title={type.name} description={type.help} onClose={onClose}>
      <div className="rounded-lg bg-muted/60 p-2 text-sm">
        <b>This will go to:</b> {type.route.map((s: any, i: number) => <span key={i}>{i > 0 && " → "}{s.approverName} <span className="text-muted-foreground">({s.slaHours}h)</span></span>)}
      </div>
      {type.kind === "Leave" && (
        <div className="grid grid-cols-3 gap-2">
          {data?.balance.map((b) => (
            <button type="button" key={b.type} onClick={() => setV({ ...v, leaveType: b.type })} className={cn("rounded-lg border p-2 text-center", v.leaveType === b.type && "border-primary bg-primary/10")}>
              <div className="text-xs">{b.type}</div><div className="text-lg font-semibold">{b.left}</div><div className="text-xs text-muted-foreground">left of {b.total}</div>
            </button>
          ))}
        </div>
      )}
      {dated && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">{type.kind === "Overtime" ? "Date worked" : "From"}<input type="date" className={inputClass} value={v.from} onChange={(e) => setV({ ...v, from: e.target.value, to: v.to < e.target.value ? e.target.value : v.to })} /></label>
          {type.kind !== "Overtime" && <label className="text-sm font-medium">To<input type="date" className={inputClass} min={v.from} value={v.to} onChange={set("to")} /></label>}
        </div>
      )}
      {detailLabel && <label className="text-sm font-medium">{detailLabel}<input className={inputClass} value={v.detail} onChange={set("detail")} /></label>}
      <label className="text-sm font-medium">Reason<textarea className={cn(inputClass, "h-20 py-2")} value={v.reason} onChange={set("reason")} /></label>
      <div className="text-sm font-medium">Attachment (optional)<FileInput value={v.attachment} onChange={(url) => setV({ ...v, attachment: url })} /></div>
      <Button disabled={!v.reason.trim() || act.isPending} onClick={() => act.mutate(
        { url: "/api/requests", body: { ...v, typeId: type.id, to: type.kind === "Overtime" ? v.from : v.to }, message: `Sent to ${type.route[0]?.approverName ?? "approver"}` },
        { onSuccess: onClose })}>Submit request</Button>
    </Modal>
  );
}

export function MyRequests() {
  const me = useMe();
  const { data, isLoading } = useAsks();
  const [type, setType] = useState<any>(null);
  return (
    <>
      {!me.employeeId && <Card className="p-3 text-sm text-muted-foreground">This login is not linked to an employee, so it cannot raise requests. Sign in as an employee (for example “guard” or “hr”).</Card>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {data?.types.map((t: any) => (
          <button key={t.id} disabled={!me.employeeId} onClick={() => setType(t)} className="rounded-xl border bg-card p-3 text-left shadow-sm hover:border-primary disabled:opacity-60">
            <div className="flex items-center justify-between gap-2"><span className="font-semibold">{t.name}</span><Plus className="h-4 w-4 text-primary" /></div>
            <div className="text-xs text-muted-foreground">{t.help}</div>
          </button>
        ))}
      </div>
      <AskTable name="My requests" rows={(data?.requests ?? []).filter((r) => r.personId === me.employeeId)} empty={isLoading ? "Loading…" : "You have not raised any request yet."} />
      {type && <RaiseForm type={type} onClose={() => setType(null)} />}
    </>
  );
}

export function RequestApprovals() {
  const me = useMe();
  const { data, isLoading } = useAsks();
  const [show, setShow] = useState("Waiting for me");
  const rows = (data?.requests ?? []).filter((r) => r.personId !== me.employeeId && (show === "Waiting for me" ? r.forMe : show === "Open" ? r.status === "Pending" : true));
  return <AskTable who name="Approvals" rows={rows} empty={isLoading ? "Loading…" : "Nothing is waiting for you."}
    toolbar={<Select label="Show" className="w-48" value={show} onChange={setShow} options={["Waiting for me", "Open", "All I can see"]} />} />;
}

export function LeaveBalance() {
  const me = useMe();
  const { data } = useAsks();
  const mine = (data?.requests ?? []).filter((r) => r.personId === me.employeeId && r.kind === "Leave");
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        {data?.balance.map((b) => (
          <Card key={b.type} className="p-4">
            <div className="text-sm text-muted-foreground">{b.type}</div>
            <div className="text-3xl font-semibold">{b.left} <span className="text-base font-normal text-muted-foreground">of {b.total} left</span></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.max(0, (b.left / b.total) * 100)}%` }} /></div>
            <div className="mt-1 text-xs text-muted-foreground">{b.used} used · {b.pending} waiting for approval</div>
          </Card>
        ))}
      </div>
      {!data?.balance.length && <Card className="p-4 text-sm text-muted-foreground">Sign in as an employee to see a leave balance.</Card>}
      <AskTable name="My leave" rows={mine} empty="No leave taken or requested this year." />
    </>
  );
}

export function SlaBoard() {
  const { data } = useAsks();
  const all = data?.requests ?? [];
  const open = all.filter((r) => r.status === "Pending");
  const late = open.filter((r) => r.overdueHours > 0 || r.escalatedNames.length);
  const closed = all.filter((r) => r.closedAt);
  const hours = closed.length ? Math.round(closed.reduce((a, r) => a + (Date.parse(r.closedAt) - Date.parse(r.createdAt)) / 3_600_000, 0) / closed.length) : 0;
  const [show, setShow] = useState("Late");
  const types = Array.from(new Set(all.map((r) => r.typeName)));
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Open requests" value={open.length} onClick={() => setShow("Open")} />
        <Stat label="Past SLA" value={late.length} onClick={() => setShow("Late")} />
        <Stat label="On time" value={open.length - late.length} />
        <Stat label="Average time to close" value={`${hours}h`} />
      </div>
      <Card className="p-4">
        <h3 className="mb-2 text-sm font-semibold">By request type</h3>
        {types.map((t) => {
          const o = open.filter((r) => r.typeName === t), l = o.filter((r) => late.includes(r));
          return (
            <div key={t} className="flex items-center gap-3 py-1 text-sm">
              <span className="w-44 shrink-0">{t}</span>
              <div className="flex h-3 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="bg-red-500" style={{ width: `${open.length ? (l.length / open.length) * 100 : 0}%` }} />
                <div className="bg-emerald-500" style={{ width: `${open.length ? ((o.length - l.length) / open.length) * 100 : 0}%` }} />
              </div>
              <span className="w-28 shrink-0 text-right text-muted-foreground">{l.length} late / {o.length} open</span>
            </div>
          );
        })}
      </Card>
      <AskTable who name="SLA tracker" rows={show === "Late" ? late : show === "Open" ? open : all} empty="Nothing is past its SLA."
        toolbar={<Select label="Show" className="w-32" value={show} onChange={setShow} options={["Late", "Open", "All"]} />} />
    </>
  );
}

/** The signed-in employee's own pay slips and letters. */
export function MyDocuments() {
  const { data: mine } = useQuery<any>({ queryKey: ["mine"], queryFn: () => api("GET", "/api/me/pay") });
  const [month, setMonth] = useState(monthOf(-1));
  const [show, setShow] = useState<string | null>(null);
  if (!mine) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!mine.employee) return <Card className="p-4 text-sm text-muted-foreground">Sign in as an employee to see salary slips and letters.</Card>;
  const data = mine.data;
  const e = byId(data.employees, mine.employee)!;
  const worked = data.attendance.some((a: any) => a.month === month);
  const pay = computePay(payData(data), e, month);
  const extra = extraFor(data, e.id, month, !!pay.structure?.pf, !!pay.structure?.esic);
  return (
    <>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">Salary slip for<Select label="Month" className="w-36" value={month} onChange={setMonth} options={monthOptions()} /></label>
          <Button disabled={!worked} onClick={() => setShow("slip")}>Open salary slip</Button>
          {worked && <span className="text-sm text-muted-foreground">Net pay {niceMonth(month)}: <b className="text-foreground">{rupees(pay.net + extra.amount - extra.pf - extra.esic)}</b></span>}
        </div>
      </Card>
      <Card className="p-4">
        <h3 className="mb-2 text-sm font-semibold">My documents</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {["Employee ID Card", "Offer Letter", "Letter of Deployment"].map((d) => <Button key={d} variant="outline" className="h-12 justify-start" onClick={() => setShow(d)}>{d}</Button>)}
        </div>
      </Card>
      {show === "slip" && <PrintSheet title="Salary slip" onClose={() => setShow(null)}><Slip p={pay} month={month} data={data} /></PrintSheet>}
      {show && show !== "slip" && <PrintSheet title={show} onClose={() => setShow(null)}><Document type={show} e={e} data={data} lastDay="" reason="" /></PrintSheet>}
    </>
  );
}
