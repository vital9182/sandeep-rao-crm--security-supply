import { useState } from "react";
import { ArrowRight, Check, ExternalLink, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Screen } from "@shared/erp/modules";
import { byId, done, isoDate, labelOf, niceDate, Row, rupees, sum, useData, useSave } from "../lib";
import { Card, collectionsFor, Modal, RecordForm, RecordList, Select } from "../ui";

export function Enquiries({ screen }: { screen: Screen }) {
  const save = useSave();
  const convert = (e: Row) => save.mutate(
    { collection: "leads", record: { company: e.company, name: e.name, organisation: e.organisation, phone: e.phone, status: "New", notes: e.requirement, enquiryId: e.id } },
    { onSuccess: () => save.mutate({ collection: "enquiries", record: { id: e.id, status: "Converted" } }, { onSuccess: () => done("Converted to a lead") }) },
  );
  return (
    <RecordList screen={screen}
      toolbar={<Button variant="outline" asChild><a href="/enquiry" target="_blank" rel="noreferrer"><ExternalLink /> Website form</a></Button>}
      actions={(e) => e.status === "New" && <Button size="sm" disabled={save.isPending} onClick={() => convert(e)}>Convert to lead <ArrowRight /></Button>} />
  );
}

export function Leads({ screen }: { screen: Screen }) {
  const save = useSave();
  return (
    <RecordList screen={screen}
      actions={(l) => (
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate(
          { collection: "opportunities", record: { title: `${l.organisation || l.name} - manpower`, leadId: l.id, value: 0, stage: "Site survey" } },
          { onSuccess: () => done("Added to Opportunities") },
        )}>Make opportunity</Button>
      )} />
  );
}

export function Pipeline({ screen }: { screen: Screen }) {
  const { data } = useData(collectionsFor(screen));
  const save = useSave();
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const stages = screen.fields!.find((f) => f.key === "stage")!.options!;
  return (
    <>
      <div><Button onClick={() => setEditing({})}><Plus /> {screen.addLabel}</Button></div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {stages.map((stage) => {
          const list = data.opportunities.filter((o) => o.stage === stage);
          return (
            <div key={stage} className="w-64 shrink-0 rounded-xl bg-muted/60 p-2">
              <div className="px-1 pb-2"><div className="font-semibold">{stage} ({list.length})</div><div className="text-xs text-muted-foreground">{rupees(sum(list, (o) => o.value))} / month</div></div>
              <div className="space-y-2">
                {list.map((o) => (
                  <Card key={o.id} className="space-y-2 p-3">
                    <div className="flex items-start justify-between gap-1">
                      <div className="text-sm font-medium">{o.title}</div>
                      <Button variant="ghost" size="icon" aria-label="Edit" className="h-6 w-6" onClick={() => setEditing(o)}><Pencil /></Button>
                    </div>
                    <div className="text-xs text-muted-foreground">{labelOf("leads", byId(data.leads, o.leadId), data)}</div>
                    <div className="text-sm font-semibold">{rupees(o.value)}</div>
                    <Select label="Move to stage" className="h-8 text-xs" value={o.stage} onChange={(v) => save.mutate({ collection: "opportunities", record: { id: o.id, stage: v } })} options={[...stages]} />
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {editing && (
        <Modal title={editing.id ? "Edit opportunity" : "New opportunity"} onClose={() => setEditing(null)}>
          <RecordForm fields={screen.fields!} initial={editing} data={data} busy={save.isPending}
            onSubmit={(v) => save.mutate({ collection: "opportunities", record: v }, { onSuccess: () => { setEditing(null); done("Saved"); } })} />
        </Modal>
      )}
    </>
  );
}

export function Followups({ screen }: { screen: Screen }) {
  const save = useSave();
  const [show, setShow] = useState("Open");
  return (
    <RecordList screen={screen}
      filter={(f) => show === "All" || (show === "Open" ? !f.done : !f.done && f.date <= isoDate())}
      toolbar={<Select label="Show" className="w-44" value={show} onChange={setShow} options={["Open", "Due now", "All"]} />}
      columns={(base) => base.map((c) => (c.label === "Date" ? { ...c, render: (r: Row) => <span className={!r.done && r.date < isoDate() ? "font-semibold text-destructive" : ""}>{niceDate(r.date)}</span> } : c))}
      actions={(f) => !f.done && <Button size="sm" variant="outline" onClick={() => save.mutate({ collection: "followups", record: { id: f.id, done: true } }, { onSuccess: () => done("Marked done") })}><Check /> Done</Button>} />
  );
}
