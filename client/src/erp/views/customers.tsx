import { useState } from "react";
import { Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { byId, daysUntil, done, isoDate, niceDate, Row, useData, useSave } from "../lib";
import { Badge, DataTable, inputClass, Letterhead, Modal, moneyColumn, PrintSheet, RecordList, Select, Signature } from "../ui";

export const expiryState = (end: string) => {
  const d = daysUntil(end);
  return d < 0 ? "Expired" : d <= 60 ? "Expiring soon" : "Active";
};

export function Renewals() {
  const { data } = useData(["contracts", "customers"]);
  const save = useSave();
  const [show, setShow] = useState("Needs action");
  const [renew, setRenew] = useState<Row | null>(null);
  const [end, setEnd] = useState("");
  const [value, setValue] = useState(0);
  const rows = [...data.contracts]
    .filter((c) => show === "All" || expiryState(c.endDate) !== "Active")
    .sort((a, b) => String(a.endDate).localeCompare(String(b.endDate)));
  return (
    <>
      <DataTable name="Contract renewals" rows={rows} empty="No contracts need attention."
        toolbar={<Select label="Show" className="w-44" value={show} onChange={setShow} options={["Needs action", "All"]} />}
        columns={[
          { label: "Client", value: (r) => byId(data.customers, r.customerId)?.name },
          { label: "Contract", value: (r) => r.title },
          { label: "Ends on", value: (r) => niceDate(r.endDate) },
          { label: "Days left", value: (r) => daysUntil(r.endDate), right: true },
          moneyColumn("Monthly value", "value"),
          { label: "State", value: (r) => expiryState(r.endDate), render: (r) => <Badge text={expiryState(r.endDate)} tone={daysUntil(r.endDate) < 0 ? "red" : daysUntil(r.endDate) <= 60 ? "amber" : "green"} /> },
          { label: "Times renewed", value: (r) => r.history?.length ?? 0, right: true },
        ]}
        actions={(r) => (
          <Button size="sm" onClick={() => {
            const next = new Date(`${r.endDate}T00:00:00`);
            next.setFullYear(next.getFullYear() + 1);
            setEnd(isoDate(next)); setValue(Number(r.value || 0)); setRenew(r);
          }}><RefreshCw /> Renew</Button>
        )} />
      {renew && (
        <Modal title={`Renew ${renew.title}`} description={`Current end date: ${niceDate(renew.endDate)}`} onClose={() => setRenew(null)}>
          <label className="text-sm font-medium">New end date<input type="date" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <label className="text-sm font-medium">Monthly value (₹)<input type="number" className={inputClass} value={value} onChange={(e) => setValue(Number(e.target.value))} /></label>
          <Button disabled={!end || end <= renew.endDate} onClick={() => save.mutate(
            { collection: "contracts", record: { id: renew.id, endDate: end, value, history: [...(renew.history ?? []), { endDate: renew.endDate, value: renew.value, renewedOn: isoDate() }] } },
            { onSuccess: () => { setRenew(null); done("Contract renewed"); } },
          )}>Renew contract</Button>
        </Modal>
      )}
    </>
  );
}

export function PostingOrders({ screen }: { screen: Screen }) {
  const save = useSave();
  const [print, setPrint] = useState<{ order: Row; employee?: Row; site?: Row; customer?: Row } | null>(null);
  return (
    <>
      <RecordList screen={screen}
        onSaved={(o) => o.employeeId && save.mutate({ collection: "employees", record: { id: o.employeeId, siteId: o.siteId } })}
        actions={(o, data) => (
          <Button variant="outline" size="sm" onClick={() => {
            const site = byId(data.sites, o.siteId);
            setPrint({ order: o, site, employee: byId(data.employees, o.employeeId), customer: byId(data.customers, site?.customerId) });
          }}><Printer /> Print</Button>
        )} />
      {print && (
        <PrintSheet title={`Posting order ${print.order.number}`} onClose={() => setPrint(null)}>
          <Letterhead company={print.employee?.company ?? ""} title="POSTING ORDER" meta={`No. ${print.order.number} · Date ${niceDate(isoDate())}`} />
          <p>Mr./Ms. <b>{print.employee?.name}</b> (Employee code <b>{print.employee?.code}</b>, {print.employee?.designation}) is posted as follows:</p>
          <p className="my-3">
            Client: <b>{print.customer?.name}</b><br />Site / Unit: <b>{print.site?.name}</b>, {print.site?.city}<br />
            Shift: <b>{print.order.shift}</b><br />Report from: <b>{niceDate(print.order.fromDate)}</b>
          </p>
          {print.order.instructions && <p>Instructions: {print.order.instructions}</p>}
          <p className="mt-3">Please report to the site supervisor in uniform, carrying your company ID card.</p>
          <Signature />
        </PrintSheet>
      )}
    </>
  );
}
