import { useState } from "react";
import { FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { attendanceFor, daysIn } from "@shared/erp/payroll";
import { byId, Data, done, downloadText, isoDate, monthOf, niceDate, niceMonth, Row, rupees, showError, sum, useData, useSave } from "../lib";
import { Badge, DataTable, Letterhead, moneyColumn, PaperTable, PrintSheet, RecordList, Select } from "../ui";
import { monthOptions, Report } from "./report";
import { eInvoice } from "../einvoice";

/** Money received plus tax the client deducted at source (TDS): both clear the bill. */
const paidOn = (data: Data, billId: string) => sum(data.receipts.filter((r) => r.billId === billId), (r) => Number(r.amount) + Number(r.tds || 0));
export const noteTotal = (n: Row) => Number(n.taxable || 0) + Number(n.gst || 0);
const noteEffect = (data: Data, billId: string) => sum((data.creditNotes ?? []).filter((n) => n.billId === billId), (n) => (n.type === "Debit note" ? noteTotal(n) : -noteTotal(n)));
export const balance = (data: Data, b: Row) => Number(b.total) + noteEffect(data, b.id) - paidOn(data, b.id);
const billState = (data: Data, b: Row) => (balance(data, b) <= 0 ? "Paid" : paidOn(data, b.id) ? "Part paid" : "Unpaid");

/** What has not been billed yet for the month: one line per site, or one per client for "combined" sites. */
export function pendingBills(data: Data, month: string) {
  const groups = new Map<string, Row[]>();
  for (const s of data.sites) {
    if (!s.customerId) continue; // our own offices are never billed
    if (!data.employees.some((e) => e.siteId === s.id && e.status !== "Left")) continue;
    if (data.bills.some((b) => b.month === month && b.siteIds?.includes(s.id))) continue;
    const key = String(s.invoiceBatch).startsWith("Combined") ? `c-${s.customerId}` : s.id;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return Array.from(groups).map(([key, sites]) => {
    const setup = data.billingSetups.find((x) => x.customerId === sites[0].customerId);
    const lines = sites.flatMap((site) => {
      const staff = data.employees.filter((e) => e.siteId === site.id && e.status !== "Left");
      return Array.from(new Set(staff.map((e) => e.designation as string))).map((designation) => {
        const people = staff.filter((e) => e.designation === designation);
        const rate = Number(setup?.rates?.find((r: any) => r.designation === designation)?.rate || 0);
        const duties = sum(people, (e) => Object.values((attendanceFor(data.attendance ?? [], e.id, month)?.days ?? {}) as Record<string, string>)
          .reduce((a, m) => a + (m === "P" ? 1 : m === "H" ? 0.5 : 0), 0));
        // Bill by duties done (26 duties = one person-month); without attendance, bill the posted strength
        const units = duties ? Math.round((duties / Math.round(daysIn(month) * 6 / 7)) * 100) / 100 : people.length;
        return { site: site.name, designation, people: people.length, duties, units, rate, amount: Math.round(units * rate) };
      });
    });
    const taxable = sum(lines, (l) => l.amount);
    const tax = Math.round((taxable * Number(setup?.gstRate ?? 18)) / 100);
    const igst = setup?.gstType === "IGST" ? tax : 0;
    const cgst = igst ? 0 : Math.round(tax / 2), sgst = igst ? 0 : tax - cgst;
    return { id: key, sites, setup, lines, customerId: sites[0].customerId as string, taxable, cgst, sgst, igst, total: taxable + tax };
  });
}

export function PendingBills() {
  const { data } = useData(["customers", "sites", "employees", "attendance", "billingSetups", "bills"]);
  const [month, setMonth] = useState(monthOf(-1));
  const save = useSave();
  const rows = pendingBills(data, month);
  const make = (p: (typeof rows)[number]) => {
    const due = new Date();
    due.setDate(due.getDate() + Number(p.setup?.creditDays ?? 15));
    save.mutate({
      collection: "bills",
      record: { customerId: p.customerId, siteIds: p.sites.map((s) => s.id), month, date: isoDate(), dueDate: isoDate(due), lines: p.lines, taxable: p.taxable, cgst: p.cgst, sgst: p.sgst, igst: p.igst, total: p.total, templateId: p.setup?.templateId, enclosureIds: p.setup?.enclosureIds ?? [] },
    }, { onSuccess: (b: any) => done(`Bill ${b.number} created`) });
  };
  return (
    <DataTable name={`Pending bills ${niceMonth(month)}`} rows={rows as unknown as Row[]} empty={`Every site is billed for ${niceMonth(month)}.`}
      toolbar={<Select label="Month" className="w-32" value={month} onChange={setMonth} options={monthOptions()} />}
      columns={[
        { label: "Client", value: (r) => byId(data.customers, r.customerId)?.name },
        { label: "Sites", value: (r) => r.sites.map((s: Row) => s.name).join(", ") },
        { label: "Staff", value: (r) => sum(r.lines as any[], (l) => l.people), right: true },
        moneyColumn("Taxable", "taxable"), moneyColumn("Total with GST", "total"),
        { label: "Setup", value: (r) => (r.setup && r.taxable ? "Ready" : "Rates missing"), render: (r) => (r.setup && r.taxable ? <Badge text="Ready" tone="green" /> : <Badge text="Add rates in Billing Setup" tone="red" />) },
      ]}
      actions={(r) => <Button size="sm" disabled={!r.taxable || save.isPending} onClick={() => make(r as any)}><FileText /> Generate bill</Button>} />
  );
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
/** Indian numbering: crore, lakh, thousand. */
function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim();
  for (const [size, name] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const) {
    if (n >= size) return `${words(Math.floor(n / size))} ${name} ${words(n % size)}`.trim();
  }
  return "";
}

function BillPaper({ bill, data }: { bill: Row; data: Data }) {
  const customer = byId(data.customers, bill.customerId);
  const template = byId(data.billTemplates, bill.templateId);
  const enclosures = (bill.enclosureIds ?? []).map((id: string) => byId(data.enclosures, id)).filter(Boolean) as Row[];
  return (
    <>
      <Letterhead company={bill.company ?? customer?.company ?? ""} title={template?.heading ?? "TAX INVOICE"} />
      <div className="mb-2 flex justify-between gap-4">
        <div>Bill to<br /><b>{customer?.name}</b><br />{customer?.address}<br />GSTIN {customer?.gstin || "—"}</div>
        <div className="text-right">Bill no. <b>{bill.number}</b><br />Date {niceDate(bill.date)}<br />Period {niceMonth(bill.month)}<br />Due {niceDate(bill.dueDate)}</div>
      </div>
      <PaperTable head={["Site", "Service", "Staff", "Duties", "Person-months", "Rate", "Amount"]}
        rows={(bill.lines ?? []).map((l: any) => [l.site, l.designation, l.people, l.duties || "—", l.units, rupees(l.rate), rupees(l.amount)])} />
      <div className="ml-auto w-64">
        {([["Taxable amount", bill.taxable], ["CGST", bill.cgst], ["SGST", bill.sgst], ["IGST", bill.igst]] as const).map(([k, v]) => <div key={k} className="flex justify-between"><span>{k}</span><span>{rupees(v)}</span></div>)}
        <div className="flex justify-between border-t border-black text-base font-bold"><span>Total</span><span>{rupees(bill.total)}</span></div>
      </div>
      <p className="mt-2">Rupees {words(Math.round(bill.total))} only.</p>
      {template?.terms && <p className="mt-3 whitespace-pre-line text-[11px]"><b>Terms:</b> {template.terms}</p>}
      {enclosures.length > 0 && <div className="mt-3 border-t border-neutral-400 pt-2"><b>Enclosures:</b><ol className="list-decimal pl-5">{enclosures.map((e) => <li key={e.id}>{e.name}</li>)}</ol></div>}
      <div className="mt-10 text-right">For {bill.company ?? customer?.company}<br /><br />Authorised Signatory</div>
      {template?.footer && <p className="mt-4 text-center text-[11px] text-neutral-600">{template.footer}</p>}
    </>
  );
}

export function Bills() {
  const { data } = useData(["bills", "customers", "billTemplates", "enclosures", "receipts", "creditNotes"]);
  const [month, setMonth] = useState("");
  const [tab, setTab] = useState("Billing done");
  const [open, setOpen] = useState<Row | null>(null);
  const bills = [...data.bills].reverse().filter((b) => !month || b.month === month);
  const toolbar = <Select label="Month" className="w-36" value={month} onChange={setMonth} placeholder="All months" options={monthOptions(12)} />;
  return (
    <>
      <div className="flex gap-1">{["Billing done", "Billing report"].map((t) => <Button key={t} variant={tab === t ? "default" : "outline"} onClick={() => setTab(t)}>{t}</Button>)}</div>
      {tab === "Billing done" ? (
        <DataTable name="Billing done" rows={bills} toolbar={toolbar} empty="No bills yet. Create one from Pending Bills."
          columns={[
            { label: "Bill no.", value: (b) => b.number }, { label: "Date", value: (b) => niceDate(b.date) }, { label: "Client", value: (b) => byId(data.customers, b.customerId)?.name }, { label: "Month", value: (b) => niceMonth(b.month) },
            moneyColumn("Taxable", "taxable"), moneyColumn("IGST", "igst"), moneyColumn("CGST", "cgst"), moneyColumn("SGST", "sgst"), moneyColumn("Total", "total"),
            { label: "Status", value: (b) => billState(data, b), render: (b) => <Badge text={billState(data, b)} /> },
          ]}
          footer={["Total", "", "", "", ...["taxable", "igst", "cgst", "sgst", "total"].map((k) => rupees(sum(bills, (b) => b[k])))]}
          actions={(b) => <>
            <Button size="sm" variant="outline" onClick={() => setOpen(b)}><Printer /> View</Button>
            <Button size="sm" variant="outline" title="File to upload on the e-invoice portal" onClick={() => {
              const { json, problems } = eInvoice(b, byId(data.customers, b.customerId));
              if (problems.some((p) => p.includes("GSTIN"))) return showError(new Error(problems.join(" ")));
              downloadText(`${String(b.number).replace(/[^\w-]/g, "_")}_einvoice.json`, JSON.stringify(json, null, 2));
              done(problems.length ? `e-invoice file downloaded. Note: ${problems.join(" ")}` : "e-invoice file downloaded");
            }}>e-Invoice</Button>
          </>} />
      ) : (
        <Report title={`Billing report ${month ? niceMonth(month) : "(all months)"}`} toolbar={toolbar}
          cols={[["Client", "client"], ["Bills", "n", "num"], ["Taxable", "taxable", "money"], ["GST", "gst", "money"], ["Total", "total", "money"], ["Received", "paid", "money"], ["Balance", "bal", "money"]]}
          rows={data.customers.map((c) => {
            const list = bills.filter((b) => b.customerId === c.id);
            return { client: c.name, n: list.length, taxable: sum(list, (b) => b.taxable), gst: sum(list, (b) => b.total - b.taxable), total: sum(list, (b) => b.total), paid: sum(list, (b) => paidOn(data, b.id)), bal: sum(list, (b) => balance(data, b)) };
          }).filter((r) => r.n)} />
      )}
      {open && <PrintSheet title={open.number} onClose={() => setOpen(null)}><BillPaper bill={open} data={data} /></PrintSheet>}
    </>
  );
}

export function Receipts({ screen }: { screen: Screen }) {
  return (
    <RecordList screen={screen}
      validate={(v, data) => {
        const bill = byId(data.bills, v.billId);
        if (!bill) return "Choose a bill.";
        const already = sum(data.receipts.filter((r) => r.billId === v.billId && r.id !== v.id), (r) => Number(r.amount) + Number(r.tds || 0));
        const left = Number(bill.total) + noteEffect(data, bill.id) - already;
        if (!(v.amount > 0)) return "Enter the amount received.";
        return Number(v.amount) + Number(v.tds || 0) > left ? `Only ${rupees(left)} is due on this bill (after notes and TDS).` : null;
      }} />
  );
}

export function Outstanding() {
  const { data } = useData(["customers", "bills", "receipts", "creditNotes"]);
  const months = monthOptions(12).reverse();
  const first = months[0].value;
  const rows = data.customers.map((c) => {
    const bills = data.bills.filter((b) => b.customerId === c.id);
    // Payments against the old opening balance are not tied to a bill, so it stays until entered as a bill
    // Notes that are not tied to one bill move the opening figure
    const loose = sum((data.creditNotes ?? []).filter((n) => n.customerId === c.id && !n.billId), (n) => (n.type === "Debit note" ? noteTotal(n) : -noteTotal(n)));
    const opening = Number(c.openingBalance || 0) + loose + sum(bills.filter((b) => b.month < first), (b) => balance(data, b));
    const byMonth = Object.fromEntries(months.map((m) => [m.value, sum(bills.filter((b) => b.month === m.value), (b) => balance(data, b))]));
    return { client: c.name, opening, ...byMonth, total: opening + sum(Object.values(byMonth), (v) => v) };
  }).filter((r) => r.total > 0);
  return <Report title="Client outstanding - 12 month view"
    cols={[["Client", "client"], ["Earlier / opening", "opening", "money"], ...months.map((m) => [m.label, m.value, "money"] as [string, string, "money"]), ["Total due", "total", "money"]]} rows={rows} />;
}

export function Ledger() {
  const { data } = useData(["customers", "bills", "receipts", "creditNotes"]);
  const [id, setId] = useState("");
  const customer = byId(data.customers, id) ?? data.customers[0];
  const bills = data.bills.filter((b) => b.customerId === customer?.id);
  const entries = [
    ...bills.map((b) => ({ raw: b.date, what: `Bill ${b.number} (${niceMonth(b.month)})`, debit: Number(b.total), credit: 0 })),
    ...data.receipts.filter((r) => bills.some((b) => b.id === r.billId)).map((r) => ({ raw: r.date, what: `Receipt ${r.number} - ${r.mode}`, debit: 0, credit: Number(r.amount) })),
    ...data.receipts.filter((r) => Number(r.tds) > 0 && bills.some((b) => b.id === r.billId)).map((r) => ({ raw: r.date, what: `TDS deducted on receipt ${r.number}`, debit: 0, credit: Number(r.tds) })),
    ...(data.creditNotes ?? []).filter((n) => n.customerId === customer?.id).map((n) => ({ raw: n.date, what: `${n.type} ${n.number}${n.reason ? ` - ${n.reason}` : ""}`, debit: n.type === "Debit note" ? noteTotal(n) : 0, credit: n.type === "Debit note" ? 0 : noteTotal(n) })),
  ].sort((a, b) => a.raw.localeCompare(b.raw));
  let running = Number(customer?.openingBalance || 0);
  const rows = [
    { date: "", what: "Opening balance from previous year", debit: running, credit: 0, bal: running },
    ...entries.map((e) => ({ date: niceDate(e.raw), what: e.what, debit: e.debit, credit: e.credit, bal: (running += e.debit - e.credit) })),
  ];
  return (
    <>
      <Report title={`Ledger - ${customer?.name ?? ""}`} company={customer?.company} subtitle={`Closing balance ${rupees(running)}`} total={false}
        toolbar={<Select label="Client" className="w-64" value={customer?.id ?? ""} onChange={setId} options={data.customers.map((c) => ({ value: c.id, label: c.name }))} />}
        cols={[["Date", "date"], ["Particulars", "what"], ["Billed", "debit", "money"], ["Received", "credit", "money"], ["Balance", "bal", "money"]]} rows={rows} />
      <div className="text-right text-lg font-semibold">Closing balance: {rupees(running)}</div>
    </>
  );
}
