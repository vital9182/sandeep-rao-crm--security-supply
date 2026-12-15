import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { BRANCHES, ITEM_CATEGORIES } from "@shared/erp/modules";
import { api, byId, Data, done, isoDate, labelOf, niceDate, Row, rupees, showError, sum, useData, useSave } from "../lib";
import { Badge, Card, DataTable, inputClass, Letterhead, Modal, PaperTable, PrintSheet, RecordList, Select, Signature } from "../ui";

/** Stock of one item at one branch: everything that came in minus everything that went out. */
export function stockOf(movements: Row[], itemId: string, branch: string) {
  return movements.filter((m) => m.itemId === itemId).reduce((total, m) => {
    const q = Number(m.qty);
    const here = m.branch === branch, other = m.toType === "Branch" && m.toName === branch;
    if (m.type === "inward") return total + (here ? q : 0);
    if (m.type === "return_vendor") return total - (here ? q : 0);
    // Issue moves stock out of a branch (and into the receiving branch); return is the reverse
    if (m.type === "issue") return total - (here ? q : 0) + (other ? q : 0);
    return total + (here ? q : 0) - (other ? q : 0);
  }, 0);
}

export function Items({ screen }: { screen: Screen }) {
  const [category, setCategory] = useState("");
  return (
    <RecordList screen={screen} filter={(r) => !category || r.category === category}
      toolbar={<Select label="Category" className="w-52" value={category} onChange={setCategory} placeholder="All categories" options={[...ITEM_CATEGORIES]} />} />
  );
}

const orderTotal = (po: Row) => sum((po.lines ?? []) as any[], (l) => l.qty * l.price);

export function PurchaseOrders({ screen }: { screen: Screen }) {
  const [print, setPrint] = useState<{ po: Row; data: Data } | null>(null);
  return (
    <>
      <RecordList screen={screen}
        validate={(v) => (v.lines.every((l: any) => l.itemId && l.qty > 0) ? null : "Every row needs an item and a quantity.")}
        columns={(base) => [...base, { label: "Items", value: (r) => r.lines?.length ?? 0, right: true }, { label: "Value", value: orderTotal, render: (r) => rupees(orderTotal(r)), right: true }]}
        actions={(po, data) => <Button size="sm" variant="outline" onClick={() => setPrint({ po, data })}><Printer /> Print</Button>} />
      {print && (() => {
        const vendor = byId(print.data.vendors, print.po.vendorId);
        return (
          <PrintSheet title={print.po.number} onClose={() => setPrint(null)}>
            <Letterhead company="Shield Security Services" title="PURCHASE ORDER" meta={`${print.po.number} · ${niceDate(print.po.date)}`} />
            <p>To: <b>{vendor?.name}</b>, {vendor?.address} · GSTIN {vendor?.gstin}</p>
            <p>Deliver to: {print.po.branch}</p>
            <PaperTable head={["Item", "Qty", "Price", "Amount"]} rows={[...print.po.lines.map((l: any) => [labelOf("items", byId(print.data.items, l.itemId)), l.qty, rupees(l.price), rupees(l.qty * l.price)]), ["Total", "", "", rupees(orderTotal(print.po))]]} />
            <Signature />
          </PrintSheet>
        );
      })()}
    </>
  );
}

export function Receive() {
  const { data } = useData(["purchaseOrders", "vendors", "items", "movements"]);
  const qc = useQueryClient();
  const [po, setPo] = useState<Row | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const received = (poId: string, itemId: string) => sum(data.movements.filter((m) => m.type === "inward" && m.poId === poId && m.itemId === itemId), (m) => m.qty);
  const ordered = (p: Row) => sum(p.lines as any[], (l) => l.qty);
  const got = (p: Row) => sum(data.movements.filter((m) => m.type === "inward" && m.poId === p.id), (m) => m.qty);
  const state = (p: Row) => (got(p) >= ordered(p) ? "Received" : got(p) ? "Part received" : "Pending");
  // One row per item, so a PO that lists an item twice is still counted correctly
  const linesOf = (p: Row) => Array.from(new Set(p.lines.map((l: any) => l.itemId as string))).map((itemId) => ({
    itemId: itemId as string, qty: sum((p.lines as any[]).filter((l) => l.itemId === itemId), (l) => l.qty),
  }));

  const take = async () => {
    setBusy(true);
    try {
      for (const l of linesOf(po!)) {
        const q = qty[l.itemId] ?? 0;
        if (q > 0) await api("POST", "/api/data/movements", { type: "inward", itemId: l.itemId, qty: q, branch: po!.branch, poId: po!.id, vendorId: po!.vendorId, date: isoDate() });
      }
      await qc.invalidateQueries({ queryKey: ["data"] });
      done("Stock received");
      setPo(null);
    } catch (e) { showError(e); }
    setBusy(false);
  };

  return (
    <>
      <DataTable name="Goods receiving" rows={[...data.purchaseOrders].reverse()}
        columns={[
          { label: "PO no.", value: (r) => r.number }, { label: "Date", value: (r) => niceDate(r.date) }, { label: "Vendor", value: (r) => byId(data.vendors, r.vendorId)?.name },
          { label: "Branch", value: (r) => r.branch }, { label: "Ordered", value: ordered, right: true }, { label: "Received", value: got, right: true },
          { label: "Status", value: state, render: (r) => <Badge text={state(r)} tone={state(r) === "Received" ? "green" : "amber"} /> },
        ]}
        actions={(r) => state(r) !== "Received" && <Button size="sm" onClick={() => { setPo(r); setQty(Object.fromEntries(linesOf(r).map((l) => [l.itemId, Math.max(0, l.qty - received(r.id, l.itemId))]))); }}>Receive</Button>} />
      {po && (
        <Modal title={`Receive against ${po.number}`} description="Change a quantity if less has arrived." onClose={() => setPo(null)}>
          {linesOf(po).map((l) => {
            const left = l.qty - received(po.id, l.itemId);
            return (
              <label key={l.itemId} className="flex items-center gap-3 text-sm">
                <span className="flex-1">{labelOf("items", byId(data.items, l.itemId))}<span className="block text-xs text-muted-foreground">Ordered {l.qty} · still due {left}</span></span>
                <input type="number" min={0} max={left} className={`${inputClass} w-24`} value={qty[l.itemId] ?? 0} onChange={(e) => setQty((s) => ({ ...s, [l.itemId]: Math.min(left, Math.max(0, Number(e.target.value))) }))} />
              </label>
            );
          })}
          <Button disabled={busy || !Object.values(qty).some((q) => q > 0)} onClick={take}>{busy ? "Saving…" : "Take into stock"}</Button>
        </Modal>
      )}
    </>
  );
}

export function Stock() {
  const { data } = useData(["items", "vendors", "movements"]);
  const [category, setCategory] = useState("");
  const rows = data.items.filter((i) => !category || i.category === category);
  const total = (i: Row) => sum([...BRANCHES], (b) => stockOf(data.movements, i.id, b));
  return (
    <DataTable name="Branch stock" rows={rows}
      toolbar={<Select label="Category" className="w-52" value={category} onChange={setCategory} placeholder="All categories" options={[...ITEM_CATEGORIES]} />}
      columns={[
        { label: "Item", value: (r) => r.name }, { label: "Category", value: (r) => r.category }, { label: "Size", value: (r) => r.size }, { label: "Colour", value: (r) => r.colour },
        { label: "Vendor", value: (r) => byId(data.vendors, r.vendorId)?.name },
        ...BRANCHES.map((b) => ({ label: b, value: (r: Row) => stockOf(data.movements, r.id, b), right: true })),
        { label: "Total", value: total, right: true },
        { label: "Level", value: (r) => (total(r) < Number(r.reorderLevel) ? "Low" : "OK"), render: (r) => <Badge text={total(r) < Number(r.reorderLevel) ? "Order more" : "OK"} tone={total(r) < Number(r.reorderLevel) ? "red" : "green"} /> },
      ]} />
  );
}

const ACTIONS = [
  { type: "issue", label: "Issue to site / staff", to: ["Site", "Branch", "Field Officer", "Supervisor", "Employee"] },
  { type: "return", label: "Take return", to: ["Employee", "Branch", "Field Officer", "Supervisor"] },
  { type: "return_vendor", label: "Return to vendor", to: [] as string[] },
] as const;
const TYPE_LABEL: Record<string, string> = { inward: "Received", issue: "Issued", return: "Returned", return_vendor: "Returned to vendor" };

export function Moves() {
  const { data } = useData(["items", "vendors", "sites", "employees", "movements"]);
  const save = useSave();
  const [type, setType] = useState("issue");
  const blank = { itemId: "", qty: 1, branch: BRANCHES[0] as string, toType: "Site", toName: "", note: "" };
  const [f, setF] = useState(blank);
  const action = ACTIONS.find((a) => a.type === type)!;
  const names: string[] = f.toType === "Site" ? data.sites.map((s) => s.name)
    : f.toType === "Branch" ? BRANCHES.filter((b) => b !== f.branch)
    : data.employees.filter((e) => e.status !== "Left" && (f.toType === "Employee" || e.designation === f.toType)).map((e) => `${e.name} (${e.code})`);
  const item = byId(data.items, f.itemId);
  const available = item ? stockOf(data.movements, item.id, f.branch) : 0;
  const held = sum(data.movements.filter((m) => m.itemId === f.itemId && m.toType === f.toType && m.toName === f.toName), (m) => (m.type === "issue" ? m.qty : m.type === "return" ? -m.qty : 0));
  const limit = type === "return" ? held : available;
  const ready = f.itemId && f.qty > 0 && f.qty <= limit && (type === "return_vendor" || f.toName);

  return (
    <>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap gap-2">{ACTIONS.map((a) => <Button key={a.type} variant={type === a.type ? "default" : "outline"} onClick={() => { setType(a.type); setF({ ...blank, toType: a.to[0] ?? "" }); }}>{a.label}</Button>)}</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-medium">Item<Select label="Item" value={f.itemId} onChange={(v) => setF({ ...f, itemId: v })} placeholder="Choose…" options={data.items.map((i) => ({ value: i.id, label: labelOf("items", i) }))} /></label>
          <label className="text-sm font-medium">Branch store<Select label="Branch" value={f.branch} onChange={(v) => setF({ ...f, branch: v, toName: "" })} options={[...BRANCHES]} /></label>
          <label className="text-sm font-medium">Quantity<input type="number" min={1} className={inputClass} value={f.qty} onChange={(e) => setF({ ...f, qty: Number(e.target.value) })} /></label>
          {action.to.length > 0 && <>
            <label className="text-sm font-medium">{type === "issue" ? "Issue to" : "Return from"}<Select label="Recipient type" value={f.toType} onChange={(v) => setF({ ...f, toType: v, toName: "" })} options={[...action.to]} /></label>
            <label className="text-sm font-medium">Name<Select label="Name" value={f.toName} onChange={(v) => setF({ ...f, toName: v })} placeholder="Choose…" options={names} /></label>
          </>}
          <label className="text-sm font-medium">Note<input className={inputClass} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!ready || save.isPending} onClick={() => save.mutate(
            { collection: "movements", record: { ...f, type, toType: type === "return_vendor" ? "Vendor" : f.toType, toName: type === "return_vendor" ? byId(data.vendors, item!.vendorId)?.name : f.toName, vendorId: item!.vendorId, date: isoDate() } },
            { onSuccess: () => { done("Recorded"); setF({ ...blank, toType: action.to[0] ?? "" }); } },
          )}>Record</Button>
          {f.itemId && <span className="text-sm text-muted-foreground">{type === "return" ? `Currently with them: ${held}` : `In stock at ${f.branch}: ${available}`}</span>}
        </div>
      </Card>
      <DataTable name="Stock movements" rows={[...data.movements].reverse()}
        columns={[
          { label: "Date", value: (r) => niceDate(r.date) }, { label: "What", value: (r) => TYPE_LABEL[r.type] }, { label: "Item", value: (r) => labelOf("items", byId(data.items, r.itemId)) },
          { label: "Qty", value: (r) => r.qty, right: true }, { label: "Branch", value: (r) => r.branch },
          { label: "To / From", value: (r) => (r.type === "inward" ? byId(data.vendors, r.vendorId)?.name : `${r.toType}: ${r.toName}`) }, { label: "Note", value: (r) => r.note },
        ]} />
    </>
  );
}
