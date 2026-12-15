// Payroll and billing extras: bank payment file, month close, final settlement, minimum wage check, credit / debit notes.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Lock, LockOpen, Printer, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { SKILL_OF } from "@shared/erp/extras";
import { api, byId, done, downloadText, exportExcel, isoDate, Me, monthOf, niceDate, niceMonth, Row, rupees, showError, sum, useData, useSave } from "../lib";
import { Badge, Card, DataTable, inputClass, Letterhead, PaperTable, PrintSheet, RecordList, Select, Signature, Stat } from "../ui";
import { computePay } from "@shared/erp/payroll";
import { extraFor, monthOptions, PAY_COLLECTIONS, payData, payRows, siteOptions } from "./report";
import { noteTotal } from "./billing";

const netOf = (data: Parameters<typeof payRows>[0], p: ReturnType<typeof computePay>, month: string) => {
  const x = extraFor(data, p.employee.id, month, !!p.structure?.pf, !!p.structure?.esic);
  return p.net + x.amount - x.pf - x.esic;
};

/** Net salary of everyone with their bank details, as a file for the bank. */
export function BankFile() {
  const { data } = useData([...PAY_COLLECTIONS, "monthLocks"]);
  const [month, setMonth] = useState(monthOf(-1));
  const [siteId, setSiteId] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = data.monthLocks.find((l) => l.month === month);
  const pays = payRows(data, month, siteId).map((p) => ({ p, net: netOf(data, p, month) }));
  const ready = pays.filter(({ p, net }) => net > 0 && p.employee.account && p.employee.ifsc);
  const missing = pays.filter(({ p, net }) => net > 0 && !(p.employee.account && p.employee.ifsc));
  const narration = `SALARY ${niceMonth(month).toUpperCase()}`;
  const head = ["Sr", "Beneficiary name", "Account number", "IFSC", "Amount", "Narration", "Employee code"];
  const lines = ready.map(({ p, net }, i) => [i + 1, p.employee.name, p.employee.account, p.employee.ifsc, net, narration, p.employee.code]);
  const csv = () => downloadText(`Bank salary file ${month}.csv`, [head, ...lines].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n"));
  const notify = async () => {
    setBusy(true);
    try { const r = await api<{ sent: number }>("POST", "/api/notify/slips", { month }); done(`Salary slip notice sent to ${r.sent} people (see Notifications Sent)`); } catch (e) { showError(e); }
    setBusy(false);
  };
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="People to pay" value={ready.length} note={`for ${niceMonth(month)}`} />
        <Stat label="Total to transfer" value={rupees(sum(ready, (r) => r.net))} />
        <Stat label="Cannot be paid yet" value={missing.length} note={missing.length ? "bank details missing" : "everyone has bank details"} />
      </div>
      {!lock && ready.length > 0 && <Card className="border-amber-400 p-3 text-sm">{niceMonth(month)} is not closed yet. Close the month in Payroll &gt; Month Close before paying, so the numbers cannot change after the file is made.</Card>}
      {missing.length > 0 && <Card className="border-amber-400 p-3 text-sm">No bank account or IFSC for: {missing.slice(0, 8).map(({ p }) => p.employee.name).join(", ")}{missing.length > 8 ? ` and ${missing.length - 8} more` : ""}. They are left out of the file. Add details on the employee record.</Card>}
      <DataTable name={`Bank payment ${niceMonth(month)}`} rows={ready.map(({ p, net }) => ({ id: p.employee.id, code: p.employee.code, name: p.employee.name, bank: p.employee.bankName, account: p.employee.account, ifsc: p.employee.ifsc, net })) as Row[]}
        empty="No salary for this month yet."
        toolbar={<>
          <Select label="Month" className="w-32" value={month} onChange={setMonth} options={monthOptions()} />
          <Select label="Site" className="w-56" value={siteId} onChange={setSiteId} placeholder="Whole company" options={siteOptions(data)} />
          <Button disabled={!ready.length} onClick={csv}><Download /> Bank file (.csv)</Button>
          <Button variant="outline" disabled={!ready.length} onClick={() => exportExcel(`Bank salary file ${month}`, head, lines as any).catch(showError)}><Download /> Excel</Button>
          <Button variant="outline" disabled={busy || !pays.length} onClick={notify}><Send /> Tell staff slips are ready</Button>
        </>}
        columns={[
          { label: "Code", value: (r) => r.code }, { label: "Name", value: (r) => r.name }, { label: "Bank", value: (r) => r.bank }, { label: "Account", value: (r) => r.account }, { label: "IFSC", value: (r) => r.ifsc },
          { label: "Net pay", value: (r) => r.net, render: (r) => rupees(r.net), right: true },
        ]} />
    </>
  );
}

/** Lock finished months so attendance, advances and fines cannot be changed later. */
export function MonthClose() {
  const { data } = useData([...PAY_COLLECTIONS, "monthLocks"]);
  const { data: me } = useQuery<Me>({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/api/me") });
  const qc = useQueryClient();
  const [busy, setBusy] = useState("");
  const months = monthOptions(12);
  const current = monthOf(0);
  const act = async (fn: () => Promise<unknown>, message: string, month: string) => {
    setBusy(month);
    try { await fn(); await qc.invalidateQueries({ queryKey: ["data"] }); done(message); } catch (e) { showError(e); }
    setBusy("");
  };
  const rows = months.map((m) => {
    const pays = payRows(data, m.value);
    const lock = data.monthLocks.find((l) => l.month === m.value);
    return { id: m.value, month: m.value, label: m.label, people: pays.length, net: Number(lock?.netPay) > 0 ? Number(lock?.netPay) : sum(pays, (p) => netOf(data, p, m.value)), lock };
  });
  return (
    <>
      <Card className="p-3 text-sm">Closing a month freezes its attendance, overtime, bonus, advances, fines and damage entries for everyone, so numbers on printed slips and filed challans cannot change. Only an administrator can reopen a month.</Card>
      <DataTable name="Month close" rows={rows as unknown as Row[]} empty="No months."
        columns={[
          { label: "Month", value: (r) => r.label },
          { label: "Status", value: (r) => (r.lock ? "Closed" : "Open"), render: (r) => <Badge text={r.lock ? "Closed" : r.month >= current ? "Running" : "Open"} tone={r.lock ? "green" : "amber"} /> },
          { label: "People paid", value: (r) => r.people, right: true },
          { label: "Net salary", value: (r) => r.net, render: (r) => rupees(r.net), right: true },
          { label: "Closed by", value: (r) => (r.lock ? `${r.lock.lockedBy} · ${niceDate(String(r.lock.lockedAt).slice(0, 10))}` : "") },
        ]}
        actions={(r: any) => r.lock ? (
          me?.isAdmin && <Button size="sm" variant="outline" disabled={busy === r.month} onClick={() => window.confirm(`Reopen ${r.label}? Anyone with access can then change its attendance and recoveries.`) && act(() => api("DELETE", `/api/data/monthLocks/${r.lock.id}`), `${r.label} reopened`, r.month)}><LockOpen /> Reopen</Button>
        ) : (
          <Button size="sm" disabled={busy === r.month || r.month >= current || !r.people} title={r.month >= current ? "The month is not over yet" : !r.people ? "No attendance for this month" : ""}
            onClick={() => window.confirm(`Close ${r.label}? Its attendance and recoveries will be frozen.`) && act(() => api("POST", "/api/data/monthLocks", { month: r.month, netPay: r.net, people: r.people }), `${r.label} closed`, r.month)}><Lock /> Close month</Button>
        )} />
    </>
  );
}

const financialYearStart = (d: string) => { const y = Number(d.slice(0, 4)); return `${Number(d.slice(5, 7)) >= 4 ? y : y - 1}-04-01`; };
const monthsBetween = (from: string, to: string) => Math.max(0, (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1);

/** What a leaver is owed: last salary, leave encashment, bonus, gratuity, less advances still to recover. */
export function Settlement({ screen }: { screen: Screen }) {
  const { data } = useData([...PAY_COLLECTIONS, "settlements"]);
  const save = useSave();
  const [id, setId] = useState("");
  const [leaveDays, setLeaveDays] = useState(0);
  const [adjust, setAdjust] = useState(0);
  const [note, setNote] = useState("");
  const [printing, setPrinting] = useState(false);
  const people = [...data.employees].sort((a, b) => Number(b.status === "Left") - Number(a.status === "Left"));
  const e = byId(data.employees, id) ?? people.find((x) => x.status === "Left") ?? people[0];
  if (!e) return <Card className="p-6 text-muted-foreground">No employees yet.</Card>;
  const last = String(e.dol || isoDate());
  const month = last.slice(0, 7);
  const p = computePay(payData(data), e, month);
  const hasAttendance = data.attendance.some((a) => a.employeeId === e.id && a.month === month);
  const salary = hasAttendance ? netOf(data, p, month) : 0;
  const wage = Number(p.structure?.basic || 0) + Number(p.structure?.da || 0); // monthly basic + DA
  const leavePay = Math.round((wage / 26) * Number(leaveDays || 0));
  const fyStart = financialYearStart(last);
  const bonusFrom = String(e.doj ?? fyStart) > fyStart ? String(e.doj) : fyStart;
  const bonusMonths = Math.min(12, monthsBetween(bonusFrom, last));
  const bonusDue = Math.round((Number(p.structure?.bonusPct ?? 8.33) / 100) * Math.min(wage, 7000) * bonusMonths);
  const bonusPaid = sum(data.extraPay.filter((x) => x.employeeId === e.id && x.type === "Bonus" && x.month >= fyStart.slice(0, 7) && x.month <= month), (x) => x.amount);
  const bonus = Math.max(0, bonusDue - bonusPaid);
  const serviceMonths = e.doj ? monthsBetween(String(e.doj), last) - 1 : 0;
  const years = Math.floor(serviceMonths / 12) + (serviceMonths % 12 >= 6 ? 1 : 0);
  const gratuity = serviceMonths >= 60 ? Math.round((15 * wage * years) / 26) : 0;
  const advanceLeft = sum(data.advances.filter((a) => a.employeeId === e.id), (a) => {
    const [ay, am] = String(a.date).slice(0, 7).split("-").map(Number), [y, m] = month.split("-").map(Number);
    return Math.max(0, Number(a.amount) - ((y - ay) * 12 + (m - am) + 1) * Number(a.monthlyRecovery || 0));
  });
  const total = salary + leavePay + bonus + gratuity - advanceLeft + Number(adjust || 0);
  const lines: [string, number, string][] = [
    [`Salary for ${niceMonth(month)} (after its own deductions)`, salary, hasAttendance ? "" : "No attendance for this month"],
    [`Leave encashment (${leaveDays} day(s) × basic + DA ÷ 26)`, leavePay, ""],
    [`Bonus for ${bonusMonths} month(s) this financial year, less ${rupees(bonusPaid)} already paid`, bonus, ""],
    [`Gratuity (${serviceMonths >= 60 ? `${years} years of service` : `needs 5 years; has ${Math.floor(serviceMonths / 12)}y ${serviceMonths % 12}m`})`, gratuity, ""],
    ["Advance still to be recovered", -advanceLeft, ""],
    ["Other adjustment", Number(adjust || 0), note],
  ];
  return (
    <>
      <Card className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm font-medium sm:col-span-2">Employee<Select label="Employee" value={e.id} onChange={setId} options={people.map((x) => ({ value: x.id, label: `${x.name} (${x.code})${x.status === "Left" ? " · left" : ""}` }))} /></label>
          <label className="text-sm font-medium">Earned leave days to pay<input type="number" min={0} className={inputClass} value={leaveDays} onChange={(ev) => setLeaveDays(Number(ev.target.value))} /></label>
          <label className="text-sm font-medium">Other adjustment (₹, + or −)<input type="number" className={inputClass} value={adjust} onChange={(ev) => setAdjust(Number(ev.target.value))} /></label>
        </div>
        <input aria-label="Reason for adjustment" className={inputClass} placeholder="Reason for the adjustment (optional)" value={note} onChange={(ev) => setNote(ev.target.value)} />
        <p className="text-xs text-muted-foreground">Leaving date {e.dol ? niceDate(e.dol) : "not set: today is used"} · joined {niceDate(e.doj) || "—"}. Sample rules (bonus on wages up to ₹7,000 a month, gratuity after 5 years at 15 days a year): confirm with your consultant.</p>
      </Card>
      <DataTable name={`Settlement ${e.name}`} rows={lines.map(([what, amount, remark], i) => ({ id: String(i), what, amount, remark })) as Row[]}
        columns={[{ label: "Item", value: (r) => r.what }, { label: "Amount", value: (r) => r.amount, render: (r) => rupees(r.amount), right: true }, { label: "Remark", value: (r) => r.remark }]}
        footer={["Total payable", rupees(total), ""]}
        toolbar={<>
          <Button variant="outline" onClick={() => setPrinting(true)}><Printer /> Print statement</Button>
          <Button disabled={save.isPending} onClick={() => save.mutate({ collection: "settlements", record: { company: e.company, employeeId: e.id, date: isoDate(), month, total, lines: lines.map(([what, amount]) => ({ what, amount })) } }, { onSuccess: () => done("Settlement saved") })}>Save settlement</Button>
        </>} />
      {data.settlements.filter((s) => s.employeeId === e.id).length > 0 && <p className="text-sm text-muted-foreground">Saved earlier: {data.settlements.filter((s) => s.employeeId === e.id).map((s) => `${niceDate(s.date)} ${rupees(s.total)}`).join(" · ")}</p>}
      {printing && (
        <PrintSheet title="Full and final settlement" onClose={() => setPrinting(false)}>
          <Letterhead company={e.company} title="FULL AND FINAL SETTLEMENT" />
          <PaperTable head={["Employee", "Code", "Designation", "Joined", "Last working day"]} rows={[[e.name, e.code, e.designation, niceDate(e.doj), niceDate(last)]]} />
          <PaperTable head={["Item", "Amount"]} rows={[...lines.map(([what, amount]) => [what, rupees(amount)]), [<b key="t">Total payable</b>, <b key="a">{rupees(total)}</b>]]} />
          <p className="text-[11px]">Bank: {e.bankName || "—"} · A/c {e.account || "—"} · IFSC {e.ifsc || "—"}</p>
          <Signature />
        </PrintSheet>
      )}
    </>
  );
}

/** Salary rules that pay less than the state's minimum wage. */
export function WageCheck() {
  const { data } = useData(["structures", "sites", "customers", "minWages"]);
  const [onlyBelow, setOnlyBelow] = useState(false);
  const rows = data.structures.map((s) => {
    const site = byId(data.sites, s.siteId);
    const skill = SKILL_OF[s.designation] ?? "Skilled";
    const min = data.minWages.find((m) => m.state === site?.state && m.skill === skill);
    const pay = Number(s.basic || 0) + Number(s.da || 0);
    return { id: s.id, site: site?.name ?? "", client: byId(data.customers, site?.customerId)?.name ?? "", state: site?.state ?? "", designation: s.designation, skill, pay, min: min ? Number(min.monthly) : null, short: min ? Math.max(0, Number(min.monthly) - pay) : 0 };
  });
  const below = rows.filter((r) => r.short > 0);
  const shown = onlyBelow ? below : rows;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Salary rules checked" value={rows.length} />
        <Stat label="Below minimum wage" value={below.length} note={below.length ? "fix these first" : "all comply"} />
        <Stat label="No minimum on file" value={rows.filter((r) => r.min === null).length} note="add the state under Minimum Wages" />
      </div>
      <DataTable name="Minimum wage check" rows={shown as Row[]} empty={onlyBelow ? "Every salary rule meets the minimum wage." : "No salary rules yet."}
        toolbar={<Button variant={onlyBelow ? "default" : "outline"} onClick={() => setOnlyBelow(!onlyBelow)}>Only below minimum</Button>}
        columns={[
          { label: "Site", value: (r) => r.site }, { label: "Client", value: (r) => r.client }, { label: "State", value: (r) => r.state }, { label: "Designation", value: (r) => r.designation }, { label: "Skill level", value: (r) => r.skill },
          { label: "Basic + DA", value: (r) => r.pay, render: (r) => rupees(r.pay), right: true },
          { label: "Minimum", value: (r) => r.min ?? "", render: (r) => (r.min === null ? "—" : rupees(r.min)), right: true },
          { label: "Result", value: (r) => (r.min === null ? "No minimum on file" : r.short > 0 ? `Short by ${r.short}` : "OK"), render: (r) => (r.min === null ? <Badge text="No minimum on file" tone="grey" /> : r.short > 0 ? <Badge text={`Short by ${rupees(r.short)}`} tone="red" /> : <Badge text="OK" tone="green" />) },
        ]} />
    </>
  );
}

/** Credit and debit notes against a client or one of its bills. */
export function Notes({ screen }: { screen: Screen }) {
  return (
    <RecordList screen={screen}
      columns={(base) => [...base, { label: "Total", value: (r) => noteTotal(r), render: (r) => rupees(noteTotal(r)), right: true }]}
      validate={(v, data) => {
        if (!(Number(v.taxable) > 0)) return "Enter the amount.";
        const bill = byId(data.bills, v.billId);
        if (v.billId && bill?.customerId !== v.customerId) return "That bill belongs to a different client.";
        return null;
      }} />
  );
}
