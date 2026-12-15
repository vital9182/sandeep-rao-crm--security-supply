import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { computePay, daysIn } from "@shared/erp/payroll";
import { byId, Data, downloadText, exportExcel, isoDate, monthOf, niceDate, niceMonth, Row, showError, useData } from "../lib";
import { inputClass, Letterhead, PrintSheet, Select, Signature } from "../ui";
import { Col, monthOptions, PAY_COLLECTIONS, payData, payRows, Report, siteOptions } from "./report";

const tabButton = (on: boolean) => cn(inputClass, "w-auto", on && "border-primary bg-primary text-primary-foreground");
const uniq = (list: unknown[]) => Array.from(new Set(list.filter(Boolean) as string[])).sort();

export function Challans() {
  const { data } = useData(PAY_COLLECTIONS);
  const [type, setType] = useState<"PF" | "ESIC">("PF");
  const [month, setMonth] = useState(monthOf(-1));
  const [f, setF] = useState({ branch: "", customerId: "", siteId: "", group: "", zone: "", city: "", esicCode: "" });
  const set = (key: string) => (v: string) => setF((s) => ({ ...s, [key]: v }));
  const match = (p: ReturnType<typeof payRows>[number]) =>
    (["branch", "customerId", "group", "zone", "city", "esicCode"] as const).every((k) => !f[k] || p.site?.[k] === f[k]) && (!f.siteId || p.employee.siteId === f.siteId);
  const pays = payRows(data, month).filter(match).filter((p) => (type === "PF" ? p.pf > 0 : p.esic > 0));
  const pick = (label: string, key: keyof typeof f, options: (string | { value: string; label: string })[]) =>
    <Select label={label} className="w-40" value={f[key]} onChange={set(key)} placeholder={`All: ${label}`} options={options} />;

  const ncp = (p: (typeof pays)[number]) => Math.max(0, Math.floor(p.days - p.paidDays)); // EPFO takes whole days
  const ecr = () => downloadText(`ECR_${month}.txt`, pays.map((p) =>
    [p.employee.uan || "", p.employee.name.toUpperCase(), p.gross, p.pfWage, p.pfWage, p.pfWage, p.pf, p.epsEr, p.epfEr, ncp(p), 0].join("#~#")).join("\r\n"));
  const esicExcel = () => exportExcel(`ESIC_${month}`,
    ["IP Number", "IP Name", "No of Days for which wages paid/payable", "Total Monthly Wages", "Reason Code for Zero working days", "Last Working Day"],
    pays.map((p) => [p.employee.esicNo, p.employee.name, Math.ceil(p.paidDays), p.gross, p.paidDays ? "" : 1, p.employee.dol ?? ""])).catch(showError);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button className={tabButton(type === "PF")} onClick={() => setType("PF")}>PF challan</button>
        <button className={tabButton(type === "ESIC")} onClick={() => setType("ESIC")}>ESIC challan</button>
        <Select label="Month" className="w-32" value={month} onChange={setMonth} options={monthOptions()} />
        <Button className="ml-auto" disabled={!pays.length} onClick={type === "PF" ? ecr : esicExcel}>
          <Download /> {type === "PF" ? "Download ECR file (.txt)" : "Download ESIC Excel"}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {pick("Branch", "branch", uniq(data.sites.map((s) => s.branch)))}
        {pick("Client", "customerId", data.customers.map((c) => ({ value: c.id, label: c.name })))}
        {pick("Unit", "siteId", siteOptions(data))}
        {pick("Site group", "group", uniq(data.sites.map((s) => s.group)))}
        {pick("Zone", "zone", uniq(data.sites.map((s) => s.zone)))}
        {pick("Location", "city", uniq(data.sites.map((s) => s.city)))}
        {pick("ESIC code", "esicCode", uniq(data.sites.map((s) => s.esicCode)))}
      </div>
      {type === "PF" ? (
        <Report title={`PF challan ${niceMonth(month)}`} cols={[["UAN", "uan"], ["Name", "name"], ["Site", "site"], ["Gross", "gross", "money"], ["EPF wages", "w", "money"], ["EPF (employee)", "pf", "money"], ["EPS", "eps", "money"], ["EPF difference", "diff", "money"], ["NCP days", "ncp", "num"]]}
          rows={pays.map((p) => ({ uan: p.employee.uan, name: p.employee.name, site: p.site?.name, gross: p.gross, w: p.pfWage, pf: p.pf, eps: p.epsEr, diff: p.epfEr, ncp: ncp(p) }))} />
      ) : (
        <Report title={`ESIC challan ${niceMonth(month)}`} cols={[["IP number", "ip"], ["Name", "name"], ["Site", "site"], ["ESIC code", "code"], ["Days", "d", "num"], ["Wages", "w", "money"], ["Employee 0.75%", "e", "money"], ["Employer 3.25%", "er", "money"]]}
          rows={pays.map((p) => ({ ip: p.employee.esicNo, name: p.employee.name, site: p.site?.name, code: p.site?.esicCode, d: Math.ceil(p.paidDays), w: p.gross, e: p.esic, er: p.esicEr }))} />
      )}
    </>
  );
}

export function Lwf() {
  const { data } = useData(["employees", "sites", "customers", "lwfRates"]);
  const [view, setView] = useState("Monthly");
  const [month, setMonth] = useState(12);
  const year = new Date().getFullYear();
  const people = data.employees.filter((e) => e.status !== "Left").map((e) => {
    const state = byId(data.sites, e.siteId)?.state ?? "Haryana";
    return { e, state, rate: data.lwfRates.find((r) => r.state === state) };
  }).filter((x) => x.rate);
  const due = view === "Monthly" ? people.filter((x) => Number(x.rate!.month) === month) : people;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {["Monthly", "Yearly", "KYC details"].map((v) => <button key={v} className={tabButton(view === v)} onClick={() => setView(v)}>{v}</button>)}
        {view === "Monthly" && <Select label="Month" className="w-40" value={String(month)} onChange={(v) => setMonth(Number(v))}
          options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: new Date(year, i, 1).toLocaleString("en-GB", { month: "long" }) }))} />}
      </div>
      {view === "KYC details" ? (
        <Report title="LWF KYC details" total={false} cols={[["Code", "code"], ["Name", "name"], ["Date of birth", "dob"], ["Gender", "gender"], ["Aadhaar", "aadhaar"], ["Bank", "bank"], ["Account", "account"], ["IFSC", "ifsc"], ["State", "state"]]}
          rows={people.map(({ e, state }) => ({ code: e.code, name: e.name, dob: niceDate(e.dob), gender: e.gender, aadhaar: e.aadhaar, bank: e.bankName, account: e.account, ifsc: e.ifsc, state }))} />
      ) : (
        <Report title={`LWF ${view.toLowerCase()} report ${year}`} cols={[["State", "state"], ["Code", "code"], ["Name", "name"], ["Employee share", "ee", "money"], ["Employer share", "er", "money"], ["Total", "t", "money"]]}
          rows={due.map(({ e, state, rate }) => ({ state, code: e.code, name: e.name, ee: Number(rate!.employee), er: Number(rate!.employer), t: Number(rate!.employee) + Number(rate!.employer) }))} />
      )}
    </>
  );
}

const REGISTERS = ["PF Form 3A", "PF Form 5 (joiners)", "PF Form 10 (leavers)", "Employee register", "Service certificate", "Workmen compensation register", "Advance register", "Damage & loss register", "Fine register", "OT register"];

function ServiceCertificate({ e, data }: { e: Row; data: Data }) {
  return (
    <>
      <Letterhead company={e.company} title="SERVICE CERTIFICATE" meta={`Date ${niceDate(isoDate())}`} />
      <p>Certified that <b>{e.name}</b>, employee code <b>{e.code}</b>, has been employed with us as <b>{e.designation}</b>{e.siteId ? <> at <b>{byId(data.sites, e.siteId)?.name}</b></> : null}.</p>
      <p className="mt-2">Period of service: <b>{niceDate(e.doj)}</b> to <b>{e.dol ? niceDate(e.dol) : "date"}</b>.</p>
      <p className="mt-2">This certificate is issued on the employee’s request.</p>
      <Signature />
    </>
  );
}

export function Registers() {
  const { data } = useData([...PAY_COLLECTIONS, "compensation"]);
  const [register, setRegister] = useState(REGISTERS[0]);
  const [month, setMonth] = useState(monthOf(-1));
  const [id, setId] = useState("");
  const [printing, setPrinting] = useState(false);
  const e = byId(data.employees, id) ?? data.employees[0];
  const who = <Select label="Employee" className="w-64" value={e?.id ?? ""} onChange={setId} options={data.employees.map((x) => ({ value: x.id, label: `${x.name} (${x.code})` }))} />;
  const monthPick = <Select label="Month" className="w-32" value={month} onChange={setMonth} options={monthOptions()} />;
  const name = (employeeId: string) => { const x = byId(data.employees, employeeId); return { code: x?.code, name: x?.name }; };
  const charges = (list: Row[], title: string, extra: Col[] = []) => (
    <Report title={title} cols={[["Date", "date"], ["Code", "code"], ["Name", "name"], ...extra, ["Amount", "amount", "money"], ["Reason", "reason"]]}
      rows={list.map((r) => ({ ...r, ...name(r.employeeId), date: niceDate(r.date), amount: Number(r.amount) }))} />
  );

  let body: React.ReactNode;
  if (register === "PF Form 3A") {
    const months = monthOptions(12).map((m) => m.value).reverse().filter((m) => data.attendance.some((a) => a.employeeId === e?.id && a.month === m));
    body = <Report title={`Form 3A - ${e?.name ?? ""}`} subtitle={`UAN ${e?.uan || "—"} · Code ${e?.code ?? ""}`} company={e?.company} toolbar={who}
      cols={[["Month", "m"], ["Wages", "w", "money"], ["Worker share EPF", "pf", "money"], ["Employer EPF", "epf", "money"], ["Pension (EPS)", "eps", "money"], ["NCP days", "ncp", "num"]]}
      rows={months.map((m) => { const p = computePay(payData(data), e!, m); return { m: niceMonth(m), w: p.pfWage, pf: p.pf, epf: p.epfEr, eps: p.epsEr, ncp: daysIn(m) - p.paidDays }; })} />;
  } else if (register === "PF Form 5 (joiners)" || register === "PF Form 10 (leavers)") {
    const joiners = register.includes("5");
    body = <Report title={`${register} - ${niceMonth(month)}`} toolbar={monthPick} total={false}
      cols={[["UAN", "uan"], ["Name", "name"], ["Date of birth", "dob"], ["Gender", "gender"], [joiners ? "Date of joining" : "Date of leaving", "d"], ...(joiners ? [] : [["Reason", "reason"] as Col])]}
      rows={data.employees.filter((x) => String((joiners ? x.doj : x.dol) ?? "").startsWith(month)).map((x) => ({ uan: x.uan, name: x.name, dob: niceDate(x.dob), gender: x.gender, d: niceDate(joiners ? x.doj : x.dol), reason: x.leftReason }))} />;
  } else if (register === "Employee register") {
    body = <Report title="Employee register" total={false} cols={[["Code", "code"], ["Name", "name"], ["Gender", "gender"], ["Date of birth", "dob"], ["Designation", "designation"], ["Site", "site"], ["Joined", "doj"], ["Left", "dol"], ["Phone", "phone"], ["Address", "address"], ["Status", "status"]]}
      rows={data.employees.map((x) => ({ ...x, site: byId(data.sites, x.siteId)?.name, dob: niceDate(x.dob), doj: niceDate(x.doj), dol: niceDate(x.dol) }))} />;
  } else if (register === "Service certificate") {
    body = (
      <div className="flex flex-wrap gap-2">
        {who}<Button disabled={!e} onClick={() => setPrinting(true)}>Open certificate</Button>
        {printing && e && <PrintSheet title="Service certificate" onClose={() => setPrinting(false)}><ServiceCertificate e={e} data={data} /></PrintSheet>}
      </div>
    );
  } else if (register === "Workmen compensation register") body = charges(data.compensation, register, [["Injury", "injury"]]);
  else if (register === "Advance register") body = charges(data.advances, register, [["Recover per month", "monthlyRecovery"]]);
  else if (register === "Damage & loss register") body = charges(data.damages, register);
  else if (register === "Fine register") body = charges(data.fines, register);
  else {
    body = <Report title={`OT register ${niceMonth(month)}`} toolbar={monthPick} cols={[["Code", "code"], ["Name", "name"], ["Site", "site"], ["OT hours", "h", "num"], ["OT amount", "amt", "money"]]}
      rows={payRows(data, month).filter((p) => p.otHours).map((p) => ({ code: p.employee.code, name: p.employee.name, site: p.site?.name, h: p.otHours, amt: p.otAmount }))} />;
  }
  return (
    <>
      <div className="flex flex-wrap gap-1">{REGISTERS.map((r) => <button key={r} className={tabButton(register === r)} onClick={() => setRegister(r)}>{r}</button>)}</div>
      {body}
    </>
  );
}
