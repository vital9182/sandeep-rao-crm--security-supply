import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Download, Printer, Save, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Screen } from "@shared/erp/modules";
import { CATEGORIES } from "@shared/erp/modules";
import { attendanceFor, computePay, daysIn, Pay } from "@shared/erp/payroll";
import { api, byId, Data, done, exportExcel, isoDate, monthOf, niceDate, niceMonth, Row, rupees, showError, sum, useData } from "../lib";
import { Card, DataTable, inputClass, Letterhead, PaperTable, PrintSheet, RecordList, Select, Signature } from "../ui";
import { extraFor, monthOptions, PAY_COLLECTIONS, payData, payRows, Report, siteOptions } from "./report";

export function Employees({ screen }: { screen: Screen }) {
  const [collar, setCollar] = useState("");
  const [status, setStatus] = useState("Active");
  return (
    <RecordList screen={screen}
      filter={(r) => (!collar || r.category === collar) && (!status || r.status === status)}
      toolbar={<>
        <Select label="Collar type" className="w-40" value={collar} onChange={setCollar} placeholder="All collars" options={[...CATEGORIES]} />
        <Select label="Status" className="w-32" value={status} onChange={setStatus} placeholder="Everyone" options={["Active", "Left"]} />
      </>}
      columns={(base) => [
        { label: "Code", value: (r) => r.code, render: (r) => (
          <span className="flex items-center gap-2 whitespace-nowrap">
            {r.photo ? <img src={r.photo} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{r.name?.[0]}</span>}
            {r.code}
          </span>) },
        ...base,
      ]} />
  );
}

const MARKS = ["P", "A", "H", "WO", "L", ""];
const MARK_STYLE: Record<string, string> = {
  P: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  A: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300",
  H: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  WO: "bg-muted text-muted-foreground",
  L: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300",
};
type Draft = Record<string, { days: Record<string, string>; ot: Record<string, number> }>;

export function Attendance() {
  const { data } = useData(["employees", "sites", "customers", "attendance"]);
  const [month, setMonth] = useState(monthOf(0));
  const [siteId, setSiteId] = useState("");
  const [collar, setCollar] = useState("");
  const [tab, setTab] = useState<"muster" | "report">("muster");
  const [editing, setEditing] = useState<"days" | "ot">("days");
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const site = siteId || data.sites[0]?.id || "";
  useEffect(() => setDraft({}), [month, site]);

  const people = data.employees.filter((e) => e.siteId === site && e.status !== "Left" && (!collar || e.category === collar));
  const n = daysIn(month);
  const dayList = Array.from({ length: n }, (_, i) => String(i + 1));
  const lastMarkable = month === monthOf(0) ? new Date().getDate() : month < monthOf(0) ? n : 0;
  const current = (id: string) => draft[id] ?? { days: attendanceFor(data.attendance, id, month)?.days ?? {}, ot: attendanceFor(data.attendance, id, month)?.ot ?? {} };
  const dirty = Object.keys(draft).length;

  const cycle = (id: string, d: string) => {
    const c = current(id);
    if (editing === "days") {
      const next = MARKS[(MARKS.indexOf(c.days[d] ?? "") + 1) % MARKS.length];
      setDraft((s) => ({ ...s, [id]: { ...c, days: { ...c.days, [d]: next } } }));
    } else {
      const next = [2, 4, 8, 0][[0, 2, 4, 8].indexOf(c.ot[d] ?? 0)] ?? 2;
      setDraft((s) => ({ ...s, [id]: { ...c, ot: { ...c.ot, [d]: next } } }));
    }
  };

  const markAll = (mark: "P" | "A") => {
    const next: Draft = { ...draft };
    for (const e of people) {
      const c = current(e.id), days = { ...c.days };
      for (let d = 1; d <= lastMarkable; d++) {
        if (!days[d]) days[d] = new Date(`${month}-${String(d).padStart(2, "0")}T00:00:00`).getDay() === 0 ? "WO" : mark;
      }
      next[e.id] = { ...c, days };
    }
    setDraft(next);
    done(`Filled empty days: ${mark === "P" ? "Present" : "Absent"}, Sundays as weekly off. Press Save.`);
  };

  const saveAll = async () => {
    setBusy(true);
    try {
      for (const [employeeId, value] of Object.entries(draft)) {
        const id = attendanceFor(data.attendance, employeeId, month)?.id;
        await api(id ? "PUT" : "POST", `/api/data/attendance${id ? `/${id}` : ""}`, { employeeId, month, ...value });
      }
      await qc.invalidateQueries({ queryKey: ["data"] });
      setDraft({});
      done("Attendance saved");
    } catch (e) { showError(e); }
    setBusy(false);
  };

  const template = () => exportExcel(`Attendance ${month}`, ["Code", "Name", ...dayList],
    people.map((e) => [e.code, e.name, ...dayList.map((d) => current(e.id).days[d] ?? "")])).catch(showError);

  const uploadExcel = async (file: File) => {
    try {
      const { readSheet } = await import("read-excel-file/browser");
      const [head, ...rows] = (await readSheet(file)) as any[][];
      const next: Draft = { ...draft };
      let matched = 0;
      for (const r of rows) {
        const e = data.employees.find((x) => x.code === String(r[0]).trim() && x.siteId === site);
        if (!e) continue;
        const c = current(e.id), days = { ...c.days };
        head.forEach((h, i) => {
          const d = Number(h), mark = String(r[i] ?? "").trim().toUpperCase();
          if (d >= 1 && d <= n && MARKS.includes(mark)) days[d] = mark;
        });
        next[e.id] = { ...c, days };
        matched++;
      }
      if (!matched) throw new Error("No employee codes in this file match this site. Use “Download sheet” as the format.");
      setDraft(next);
      done(`Read ${matched} employees. Check and press Save.`);
    } catch (e) { showError(e); }
  };

  const count = (id: string, mark: string) => Object.values(current(id).days).filter((m) => m === mark).length;
  const otTotal = (id: string) => sum(Object.values(current(id).ot), (v) => v);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Select label="Month" className="w-36" value={month} onChange={setMonth} options={monthOptions()} />
        <Select label="Site" className="w-72" value={site} onChange={setSiteId} options={siteOptions(data)} />
        <Select label="Collar type" className="w-36" value={collar} onChange={setCollar} placeholder="All collars" options={[...CATEGORIES]} />
        <div className="ml-auto flex gap-1">
          <Button variant={tab === "muster" ? "default" : "outline"} onClick={() => setTab("muster")}>Muster roll</Button>
          <Button variant={tab === "report" ? "default" : "outline"} onClick={() => setTab("report")}>Monthly report</Button>
        </div>
      </div>

      {tab === "report" ? (
        <Report title={`Attendance report ${niceMonth(month)}`} cols={[["Code", "code"], ["Name", "name"], ["Designation", "designation"], ["Site", "site"], ["Present", "p", "num"], ["Half", "h", "num"], ["Absent", "a", "num"], ["Week off", "wo", "num"], ["Leave", "l", "num"], ["OT hours", "ot", "num"]]}
          rows={data.employees.filter((e) => e.status !== "Left" && (!collar || e.category === collar)).map((e) => ({ code: e.code, name: e.name, designation: e.designation, site: byId(data.sites, e.siteId)?.name, p: count(e.id, "P"), h: count(e.id, "H"), a: count(e.id, "A"), wo: count(e.id, "WO"), l: count(e.id, "L"), ot: otTotal(e.id) }))} />
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <Button onClick={() => markAll("P")} disabled={!people.length || !lastMarkable}><CheckCheck /> Mark all present</Button>
            <Button variant="outline" onClick={() => markAll("A")} disabled={!people.length || !lastMarkable}>Mark all absent</Button>
            <Button variant="outline" onClick={template} disabled={!people.length}><Download /> Download sheet</Button>
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted">
              <Upload className="h-4 w-4" /> Upload Excel
              <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadExcel(f); e.target.value = ""; }} />
            </label>
            <Select label="Editing" className="w-44" value={editing} onChange={(v) => setEditing(v as "days" | "ot")} options={[{ value: "days", label: "Editing: attendance" }, { value: "ot", label: "Editing: OT hours" }]} />
            <Button className="ml-auto" onClick={saveAll} disabled={!dirty || busy}><Save /> {busy ? "Saving…" : dirty ? `Save (${dirty})` : "Saved"}</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead><tr className="border-b bg-muted/50">
                <th className="sticky left-0 z-10 min-w-44 bg-muted px-3 py-2 text-left">Employee</th>
                {dayList.map((d) => <th key={d} className="w-8 px-0.5 font-medium">{d}</th>)}
                <th className="px-2">Present</th><th className="px-2">OT hrs</th>
              </tr></thead>
              <tbody>
                {people.map((e) => (
                  <tr key={e.id} className="border-b">
                    <td className="sticky left-0 z-10 bg-card px-3 py-1"><div className="font-medium">{e.name}</div><div className="text-muted-foreground">{e.code} · {e.designation}</div></td>
                    {dayList.map((d) => {
                      const c = current(e.id), mark = c.days[d] ?? "";
                      return (
                        <td key={d} className="p-0.5">
                          <button type="button" aria-label={`${e.name}, day ${d}: ${mark || "not marked"}`} disabled={Number(d) > lastMarkable} onClick={() => cycle(e.id, d)}
                            className={cn("h-8 w-8 rounded text-[11px] font-semibold disabled:opacity-30", editing === "days" ? MARK_STYLE[mark] ?? "border border-dashed" : c.ot[d] ? "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300" : "border border-dashed")}>
                            {editing === "days" ? mark : c.ot[d] || ""}
                          </button>
                        </td>
                      );
                    })}
                    <td className="px-2 text-center font-semibold">{count(e.id, "P") + count(e.id, "H") / 2}</td>
                    <td className="px-2 text-center">{otTotal(e.id)}</td>
                  </tr>
                ))}
                {!people.length && <tr><td colSpan={n + 3} className="px-3 py-8 text-center text-muted-foreground">No employees posted at this site.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="border-t p-3 text-xs text-muted-foreground">Tap a box to change it: P present → A absent → H half day → WO week off → L leave → blank.</div>
        </Card>
      )}
    </>
  );
}

export function Slip({ p, month, data }: { p: Pay; month: string; data: Data }) {
  const x = extraFor(data, p.employee.id, month, !!p.structure?.pf, !!p.structure?.esic);
  const earnings: [string, number][] = [["Basic", p.basic], ["DA", p.da], ["HRA", p.hra], ["Other", p.other], [`Overtime (${p.otHours} h)`, p.otAmount], ["Bonus", x.bonus], ["Arrear / supplementary", x.other]];
  const cuts: [string, number][] = [["PF", p.pf + x.pf], ["ESIC", p.esic + x.esic], ["LWF", p.lwf], ["Advance", p.advance], ["Fine", p.fine], ["Damage / loss", p.damage]];
  return (
    <>
      <Letterhead company={p.employee.company} title={`SALARY SLIP - ${niceMonth(month).toUpperCase()}`} />
      <PaperTable head={["Employee", "Code", "Designation", "Site", "Paid days", "UAN"]} rows={[[p.employee.name, p.employee.code, p.employee.designation, p.site?.name, `${p.paidDays} / ${p.days}`, p.employee.uan || "—"]]} />
      <PaperTable head={["Earnings", "Amount", "Deductions", "Amount"]}
        rows={earnings.map(([k, v], i) => [k, rupees(v), cuts[i]?.[0] ?? "", cuts[i] ? rupees(cuts[i][1]) : ""])} />
      <p className="text-right text-base font-bold">Net pay: {rupees(p.net + x.amount - x.pf - x.esic)}</p>
      <p className="text-[11px]">Bank: {p.employee.bankName || "—"} · A/c {p.employee.account || "—"}</p>
      <Signature />
    </>
  );
}

export function Salary() {
  const { data } = useData(PAY_COLLECTIONS);
  const [month, setMonth] = useState(monthOf(-1));
  const [siteId, setSiteId] = useState("");
  const [designation, setDesignation] = useState("");
  const [tab, setTab] = useState("Wages register");
  const [slip, setSlip] = useState<Pay | null>(null);
  const [all, setAll] = useState(false);
  const pays = payRows(data, month, siteId).filter((p) => !designation || p.employee.designation === designation);
  const rows = pays.map((p) => {
    const x = extraFor(data, p.employee.id, month, !!p.structure?.pf, !!p.structure?.esic);
    return { id: p.employee.id, p, code: p.employee.code, name: p.employee.name, designation: p.employee.designation, site: p.site?.name, days: p.paidDays, basic: p.basic, da: p.da, hra: p.hra, other: p.other, ot: p.otAmount, gross: p.gross, extra: x.amount, pf: p.pf + x.pf, esic: p.esic + x.esic, lwf: p.lwf, recover: p.advance + p.fine + p.damage, net: p.net + x.amount - x.pf - x.esic };
  });
  const money = (label: string, key: string) => ({ label, value: (r: Row) => r[key], render: (r: Row) => rupees(r[key]), right: true });
  const toolbar = <>
    <Select label="Month" className="w-32" value={month} onChange={setMonth} options={monthOptions()} />
    <Select label="Site" className="w-56" value={siteId} onChange={setSiteId} placeholder="Whole company" options={siteOptions(data)} />
    <Select label="Designation" className="w-44" value={designation} onChange={setDesignation} placeholder="All designations" options={Array.from(new Set(data.employees.map((e) => e.designation)))} />
  </>;
  const noStructure = pays.filter((p) => !p.structure);
  return (
    <>
      <div className="flex flex-wrap gap-1">
        {["Wages register", "OT sheet", "PF & ESIC data"].map((t) => <Button key={t} variant={tab === t ? "default" : "outline"} onClick={() => setTab(t)}>{t}</Button>)}
      </div>
      {noStructure.length > 0 && <Card className="border-amber-400 p-3 text-sm">No salary rule for {noStructure.map((p) => `${p.employee.designation} at ${p.site?.name ?? "no site"}`).filter((v, i, a) => a.indexOf(v) === i).join(", ")}. Add it under “Sites & Salary Rules”.</Card>}
      {tab === "Wages register" && (
        <DataTable name={`Wages register ${niceMonth(month)}`} rows={rows as unknown as Row[]} empty="No attendance for this month yet."
          toolbar={<>{toolbar}<Button variant="outline" onClick={() => (rows.length > 100 ? showError(new Error("Choose a site first: printing is limited to 100 slips at a time.")) : setAll(true))} disabled={!rows.length}><Printer /> All slips</Button></>}
          columns={[
            { label: "Code", value: (r) => r.code }, { label: "Name", value: (r) => r.name }, { label: "Designation", value: (r) => r.designation }, { label: "Site", value: (r) => r.site },
            { label: "Days", value: (r) => r.days, right: true }, money("Basic", "basic"), money("DA", "da"), money("HRA", "hra"), money("Other", "other"), money("OT", "ot"), money("Gross", "gross"),
            money("Bonus/Arrear", "extra"), money("PF", "pf"), money("ESIC", "esic"), money("LWF", "lwf"), money("Recoveries", "recover"), money("Net pay", "net"),
          ]}
          footer={["Total", "", "", "", "", ...["basic", "da", "hra", "other", "ot", "gross", "extra", "pf", "esic", "lwf", "recover", "net"].map((k) => rupees(sum(rows as any[], (r) => r[k])))]}
          actions={(r) => <Button size="sm" variant="outline" onClick={() => setSlip((r as any).p)}>Slip</Button>} />
      )}
      {tab === "OT sheet" && (
        <Report title={`OT sheet ${niceMonth(month)}`} toolbar={toolbar} cols={[["Code", "code"], ["Name", "name"], ["Designation", "designation"], ["Site", "site"], ["OT hours", "h", "num"], ["OT amount", "amt", "money"]]}
          rows={pays.filter((p) => p.otHours).map((p) => ({ code: p.employee.code, name: p.employee.name, designation: p.employee.designation, site: p.site?.name, h: p.otHours, amt: p.otAmount }))} />
      )}
      {tab === "PF & ESIC data" && (
        <Report title={`PF and ESIC data ${niceMonth(month)}`} toolbar={toolbar} cols={[["Code", "code"], ["Name", "name"], ["Type", "type"], ["PF wages", "pfw", "money"], ["PF (employee)", "pf", "money"], ["ESIC wages", "esw", "money"], ["ESIC (employee)", "esic", "money"]]}
          rows={pays.flatMap((p) => {
            const x = extraFor(data, p.employee.id, month, !!p.structure?.pf, !!p.structure?.esic);
            const base = { code: p.employee.code, name: p.employee.name };
            return [
              { ...base, type: "Salary", pfw: p.pfWage, pf: p.pf, esw: p.esic ? p.gross : 0, esic: p.esic },
              ...(x.other ? [{ ...base, type: "Supplementary", pfw: x.pf ? x.other : 0, pf: x.pf, esw: x.esic ? x.other : 0, esic: x.esic }] : []),
            ];
          })} />
      )}
      {slip && <PrintSheet title={`Salary slip - ${slip.employee.name}`} onClose={() => setSlip(null)}><Slip p={slip} month={month} data={data} /></PrintSheet>}
      {all && <PrintSheet title="All salary slips" onClose={() => setAll(false)}>{pays.map((p) => <div key={p.employee.id} className="mb-10 break-after-page"><Slip p={p} month={month} data={data} /></div>)}</PrintSheet>}
    </>
  );
}

const REPORTS = ["PF & ESIC inspection", "Site duties & OT", "Deduction history", "Joiners & leavers", "Bonus - Form C & D", "Salary summary"];

export function MisReports() {
  const { data } = useData(PAY_COLLECTIONS);
  const [report, setReport] = useState(REPORTS[0]);
  const [month, setMonth] = useState(monthOf(-1));
  const months = monthOptions().map((m) => m.value);
  const pays = payRows(data, month);
  const bySite = data.sites.map((s) => ({ s, list: pays.filter((p) => p.employee.siteId === s.id) })).filter((x) => x.list.length);
  const monthPick = <Select label="Month" className="w-32" value={month} onChange={setMonth} options={monthOptions()} />;
  const title = `${report} - ${niceMonth(month)}`;

  let body: React.ReactNode;
  if (report === "PF & ESIC inspection") {
    body = <Report title={title} toolbar={monthPick} cols={[["Code", "code"], ["Name", "name"], ["UAN", "uan"], ["ESIC IP", "ip"], ["PF wages", "pfw", "money"], ["PF employee", "pf", "money"], ["EPS", "eps", "money"], ["EPF employer", "epf", "money"], ["ESIC employee", "e", "money"], ["ESIC employer", "er", "money"]]}
      rows={pays.map((p) => ({ code: p.employee.code, name: p.employee.name, uan: p.employee.uan, ip: p.employee.esicNo, pfw: p.pfWage, pf: p.pf, eps: p.epsEr, epf: p.epfEr, e: p.esic, er: p.esicEr }))} />;
  } else if (report === "Site duties & OT") {
    body = <Report title={title} toolbar={monthPick} cols={[["Site", "site"], ["Client", "client"], ["Employees", "n", "num"], ["Duties", "d", "num"], ["OT hours", "h", "num"], ["OT amount", "amt", "money"]]}
      rows={bySite.map(({ s, list }) => ({ site: s.name, client: byId(data.customers, s.customerId)?.name, n: list.length, d: sum(list, (p) => p.present), h: sum(list, (p) => p.otHours), amt: sum(list, (p) => p.otAmount) }))} />;
  } else if (report === "Deduction history") {
    body = <Report title="Deduction history (last 6 months)" cols={[["Month", "m"], ["Code", "code"], ["Name", "name"], ["PF", "pf", "money"], ["ESIC", "esic", "money"], ["LWF", "lwf", "money"], ["Advance", "adv", "money"], ["Fine", "fine", "money"], ["Damage", "dmg", "money"], ["Total", "t", "money"]]}
      rows={months.flatMap((m) => payRows(data, m).map((p) => ({ m: niceMonth(m), code: p.employee.code, name: p.employee.name, pf: p.pf, esic: p.esic, lwf: p.lwf, adv: p.advance, fine: p.fine, dmg: p.damage, t: p.deductions })))} />;
  } else if (report === "Joiners & leavers") {
    const since = `${Number(isoDate().slice(0, 4)) - 1}${isoDate().slice(4)}`;
    body = <Report title="Joiners and leavers (last 12 months)" cols={[["Date", "date"], ["What", "what"], ["Code", "code"], ["Name", "name"], ["Designation", "designation"], ["Site", "site"], ["Reason", "reason"]]}
      rows={data.employees.flatMap((e) => [
        ...(e.doj >= since ? [{ raw: e.doj, what: "Joined", e, reason: "" }] : []),
        ...(e.dol >= since ? [{ raw: e.dol, what: "Left", e, reason: e.leftReason }] : []),
      ]).sort((a, b) => b.raw.localeCompare(a.raw)).map(({ raw, what, e, reason }) => ({ date: niceDate(raw), what, code: e.code, name: e.name, designation: e.designation, site: byId(data.sites, e.siteId)?.name, reason }))} />;
  } else if (report === "Bonus - Form C & D") {
    const startYear = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const fy = Array.from({ length: 12 }, (_, i) => { const d = new Date(startYear, 3 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
    const rows = data.employees.map((e) => {
      const list = fy.filter((m) => attendanceFor(data.attendance, e.id, m)).map((m) => computePay(payData(data), e, m));
      const wages = sum(list, (p) => p.basic + p.da), pct = Number(list[0]?.structure?.bonusPct ?? 8.33);
      const paid = data.extraPay.filter((x) => x.employeeId === e.id && x.type === "Bonus" && fy.includes(x.month));
      return { code: e.code, name: e.name, designation: e.designation, days: sum(list, (p) => p.paidDays), wages, pct, due: Math.round((wages * pct) / 100), paid: sum(paid, (x) => x.amount) };
    }).filter((r) => r.days);
    const year = `Accounting year ${startYear}-${String(startYear + 1).slice(2)}`;
    body = <>
      <Report title="Form C - Bonus register" subtitle={year} cols={[["Code", "code"], ["Name", "name"], ["Designation", "designation"], ["Days worked", "days", "num"], ["Bonus wages", "wages", "money"], ["Bonus %", "pct"], ["Bonus payable", "due", "money"], ["Bonus paid", "paid", "money"]]} rows={rows} />
      <Report title="Form D - Annual bonus return (summary)" subtitle={year} total={false} cols={[["Particulars", "k"], ["Value", "v"]]}
        rows={[{ k: "Accounting year", v: `${startYear}-${startYear + 1}` }, { k: "Employees eligible", v: rows.length }, { k: "Total bonus wages", v: rupees(sum(rows, (r) => r.wages)) }, { k: "Total bonus payable", v: rupees(sum(rows, (r) => r.due)) }, { k: "Total bonus paid", v: rupees(sum(rows, (r) => r.paid)) }]} />
    </>;
  } else {
    body = <Report title={title} toolbar={monthPick} cols={[["Site", "site"], ["Employees", "n", "num"], ["Gross", "g", "money"], ["Deductions", "d", "money"], ["Net pay", "net", "money"], ["Employer PF", "pf", "money"], ["Employer ESIC", "es", "money"]]}
      rows={bySite.map(({ s, list }) => ({ site: s.name, n: list.length, g: sum(list, (p) => p.gross), d: sum(list, (p) => p.deductions), net: sum(list, (p) => p.net), pf: sum(list, (p) => p.pf), es: sum(list, (p) => p.esicEr) }))} />;
  }
  return (
    <>
      <div className={cn("flex flex-wrap gap-1")}>
        {REPORTS.map((r) => <button key={r} onClick={() => setReport(r)} className={cn(inputClass, "w-auto", report === r && "border-primary bg-primary text-primary-foreground")}>{r}</button>)}
      </div>
      {body}
    </>
  );
}
