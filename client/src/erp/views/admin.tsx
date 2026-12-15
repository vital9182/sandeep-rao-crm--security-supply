// Control and compliance extras: audit trail, notifications sent, expiry alerts.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Download, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { api, done, exportExcel, niceDate, Row, showError, useData } from "../lib";
import { Badge, DataTable, Select, Stat } from "../ui";

const when = (iso: unknown) => (iso ? `${niceDate(String(iso).slice(0, 10))} ${new Date(String(iso)).toTimeString().slice(0, 5)}` : "");

/** Who changed what, and when. Written by the server on every create, change and delete. */
export function AuditLog(_: { screen: Screen }) {
  const { data } = useData(["auditLog"]);
  const [what, setWhat] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rows = [...data.auditLog].sort((a, b) => String(b.at).localeCompare(String(a.at))).filter((r) => !what || r.collection === what);
  const kinds = Array.from(new Set(data.auditLog.map((r) => String(r.collection)))).sort();
  return (
    <DataTable name="Audit trail" rows={rows.slice(0, 2000)} empty="Nothing recorded yet."
      toolbar={<Select label="Record type" className="w-48" value={what} onChange={setWhat} placeholder="Everything" options={kinds} />}
      columns={[
        { label: "When", value: (r) => r.at, render: (r) => when(r.at) },
        { label: "Who", value: (r) => r.who },
        { label: "Action", value: (r) => r.action },
        { label: "Record", value: (r) => r.collection },
        { label: "Details", value: (r) => r.summary, render: (r) => (
          <div>
            <span>{r.summary}</span>
            {Array.isArray(r.changes) && r.changes.length > 0 && (
              <button className="ml-2 text-xs text-primary underline" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? "hide" : `${r.changes.length} change(s)`}</button>
            )}
            {open === r.id && <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{r.changes.map((c: any, i: number) => <li key={i}><b>{c.field}</b>: {String(c.from ?? "—")} → {String(c.to ?? "—")}</li>)}</ul>}
          </div>
        ) },
      ]} />
  );
}

/** Every message the system tried to send, and whether it reached a provider. */
export function Outbox(_: { screen: Screen }) {
  const { data } = useData(["outbox"]);
  const qc = useQueryClient();
  const { data: provider } = useQuery<{ email: boolean; phone: boolean; channel: string }>({ queryKey: ["notifyStatus"], queryFn: () => api("GET", "/api/notify/status") });
  const [busy, setBusy] = useState("");
  const retry = async (id: string) => {
    setBusy(id);
    try { await api("POST", `/api/outbox/${id}/retry`); await qc.invalidateQueries({ queryKey: ["data"] }); done("Tried again"); } catch (e) { showError(e); }
    setBusy("");
  };
  const rows = [...data.outbox].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const tone = (s: string) => (s === "Sent" ? "green" : s === "Failed" ? "red" : "amber");
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Email" value={provider?.email ? "Connected" : "Not set up"} note={provider?.email ? "sent through your mail server" : "messages are only recorded"} />
        <Stat label={provider?.channel ?? "WhatsApp / SMS"} value={provider?.phone ? "Connected" : "Not set up"} note={provider?.phone ? "sent through your provider" : "messages are only recorded"} />
        <Stat label="Waiting or failed" value={rows.filter((r) => r.status !== "Sent").length} note="shown as Simulated until a provider is connected" />
      </div>
      <DataTable name="Notifications sent" rows={rows.slice(0, 1000)} empty="No messages yet."
        columns={[
          { label: "When", value: (r) => r.at, render: (r) => when(r.at) },
          { label: "To", value: (r) => r.personName ?? r.to }, { label: "Via", value: (r) => r.channel }, { label: "Number / address", value: (r) => r.to },
          { label: "Type", value: (r) => r.kind }, { label: "Message", value: (r) => r.subject, render: (r) => <span title={r.body}>{r.subject}</span> },
          { label: "Status", value: (r) => r.status, render: (r) => <span title={r.error ?? ""}><Badge text={r.status} tone={tone(r.status)} /></span> },
        ]}
        actions={(r) => r.status !== "Sent" && provider && (r.channel === "Email" ? provider.email : provider.phone) ? <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => retry(r.id)}><RotateCw /> Retry</Button> : null} />
    </>
  );
}

type Expiry = { kind: string; who: string; what: string; date: string; days: number };

/** Contracts, police verification and licences that have run out or will soon. */
export function ExpiryAlerts(_: { screen: Screen }) {
  const { data: list = [], isLoading } = useQuery<Expiry[]>({ queryKey: ["expiries"], queryFn: () => api("GET", "/api/expiries") });
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = list.filter((e) => !kind || e.kind === kind);
  const send = async (toStaff: boolean) => {
    if (toStaff && !window.confirm("Message every employee whose document expires within 30 days, or has expired?")) return;
    setBusy(true);
    try { const r = await api<{ sent: number; items: number }>("POST", "/api/notify/expiry-digest", { toStaff }); done(`${r.sent} message group(s) sent for ${r.items} item(s). See Notifications Sent.`); } catch (e) { showError(e); }
    setBusy(false);
  };
  const status = (d: number) => (d < 0 ? ["Expired", "red"] : d <= 30 ? [`In ${d} days`, "amber"] : [`In ${d} days`, "grey"]) as [string, "red" | "amber" | "grey"];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Already expired" value={list.filter((e) => e.days < 0).length} />
        <Stat label="Within 30 days" value={list.filter((e) => e.days >= 0 && e.days <= 30).length} />
        <Stat label="Within 60 days" value={list.filter((e) => e.days > 30).length} />
      </div>
      <DataTable name="Expiry alerts" rows={shown.map((e, i) => ({ ...e, id: `${e.kind}|${e.who}|${e.what}|${e.date}|${i}` })) as unknown as Row[]} empty={isLoading ? "Loading…" : "Nothing is expiring in the next 60 days."}
        toolbar={<>
          <Select label="Type" className="w-52" value={kind} onChange={setKind} placeholder="All types" options={["Contract", "Police verification", "Licence"]} />
          <Button variant="outline" disabled={!shown.length} onClick={() => exportExcel("Expiry alerts", ["Type", "Who", "What", "Date", "Days left"], shown.map((e) => [e.kind, e.who, e.what, e.date, e.days])).catch(showError)}><Download /> Excel</Button>
          <Button variant="outline" disabled={busy || !list.length} onClick={() => send(false)}><Bell /> Send me this list</Button>
          <Button variant="outline" disabled={busy || !list.length} onClick={() => send(true)}><Bell /> Also remind the staff</Button>
        </>}
        columns={[
          { label: "Type", value: (r) => r.kind }, { label: "Who", value: (r) => r.who }, { label: "Document", value: (r) => r.what },
          { label: "Valid till", value: (r) => r.date, render: (r) => niceDate(r.date) },
          { label: "Status", value: (r) => r.days, render: (r) => { const [t, tone] = status(r.days); return <Badge text={t} tone={tone} />; } },
        ]} />
    </>
  );
}
