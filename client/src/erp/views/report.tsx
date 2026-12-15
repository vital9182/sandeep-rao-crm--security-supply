import { ReactNode, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PayData, Row } from "@shared/erp/payroll";
import { computePay } from "@shared/erp/payroll";
import { byId, Data, niceMonth, rupees, sum } from "../lib";
import { DataTable, Letterhead, PaperTable, PrintSheet } from "../ui";

export type Col = [label: string, key: string, kind?: "money" | "num"];

/** A report table that can be searched, exported to Excel and printed. */
export function Report({ title, cols, rows, toolbar, total = true, subtitle, company }: {
  title: string; cols: Col[]; rows: Record<string, any>[]; toolbar?: ReactNode; total?: boolean; subtitle?: string; company?: string;
}) {
  const [printing, setPrinting] = useState(false);
  const data = rows.map((r, i) => ({ id: String(i), ...r })) as Row[];
  const totals = cols.map(([, key, kind], i) => (i === 0 ? "Total" : kind ? (kind === "money" ? rupees(sum(data, (r) => r[key])) : Math.round(sum(data, (r) => r[key]) * 100) / 100) : ""));
  const show = (r: Row, [, key, kind]: Col) => (kind === "money" ? rupees(r[key]) : r[key]);
  return (
    <>
      <DataTable name={title} rows={data} empty="No data for this selection."
        columns={cols.map((c) => ({ label: c[0], value: (r: Row) => r[c[1]], render: (r: Row) => show(r, c), right: !!c[2] }))}
        footer={total && cols.some((c) => c[2]) ? totals : undefined}
        toolbar={<>{toolbar}<Button variant="outline" onClick={() => setPrinting(true)} disabled={!data.length}><Printer /> Print</Button></>} />
      {printing && (
        <PrintSheet title={title} onClose={() => setPrinting(false)}>
          <Letterhead company={company ?? "Workforce Suite"} title={title.toUpperCase()} meta={subtitle} />
          <PaperTable head={cols.map((c) => c[0])} rows={[...data.map((r) => cols.map((c) => show(r, c))), ...(total && cols.some((c) => c[2]) ? [totals] : [])]} />
        </PrintSheet>
      )}
    </>
  );
}

export const PAY_COLLECTIONS = ["employees", "sites", "customers", "attendance", "structures", "advances", "fines", "damages", "lwfRates", "extraPay"];

export const payData = (d: Data) => d as unknown as PayData;

/** Salary for everyone who had attendance in the month. */
export function payRows(data: Data, month: string, siteId = "") {
  return data.employees
    .filter((e) => (!siteId || e.siteId === siteId) && data.attendance.some((a) => a.employeeId === e.id && a.month === month))
    .map((e) => computePay(payData(data), e, month));
}

/** Bonus, arrear and supplementary salary paid on top of the month's salary. PF/ESIC apply to all but bonus. */
export function extraFor(data: Data, employeeId: string, month: string, pfOn: boolean, esicOn: boolean) {
  const mine = (data.extraPay ?? []).filter((x) => x.employeeId === employeeId && x.month === month);
  const bonus = sum(mine.filter((x) => x.type === "Bonus"), (x) => x.amount);
  const other = sum(mine.filter((x) => x.type !== "Bonus"), (x) => x.amount);
  return { amount: bonus + other, bonus, other, pf: pfOn ? Math.round(other * 0.12) : 0, esic: esicOn ? Math.ceil(other * 0.0075) : 0 };
}

export const monthOptions = (count = 6) => {
  const d = new Date();
  d.setDate(1);
  return Array.from({ length: count }, (_, i) => {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const value = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
    return { value, label: niceMonth(value) };
  });
};

export const siteOptions = (data: Data) => data.sites.map((s) => ({ value: s.id, label: `${s.name} - ${byId(data.customers, s.customerId)?.name ?? ""}` }));
