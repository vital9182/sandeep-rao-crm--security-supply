import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Pencil, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CANDIDATE_FIELDS } from "@shared/erp/modules";
import { computePay } from "@shared/erp/payroll";
import { api, byId, Data, done, isoDate, monthOf, niceDate, Row, rupees, showError, useData, useSave } from "../lib";
import { Badge, Card, inputClass, Letterhead, Modal, PrintSheet, RecordForm, Select, Signature } from "../ui";

const STATUSES = ["Pending", "Sent back", "Approved", "Rejected"];

export function Approvals() {
  const { data } = useData(["candidates", "sites", "customers", "employees"]);
  const [status, setStatus] = useState("Pending");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const save = useSave();
  const c = byId(data.candidates, openId);
  const list = data.candidates.filter((x) => (x.status ?? "Pending") === status);

  const decide = async (decision: string) => {
    if (decision !== "Approved" && !note.trim()) return showError(new Error("Write a short reason first."));
    setBusy(true);
    try {
      const r = await api("POST", `/api/candidates/${c!.id}/decide`, { decision, note });
      await Promise.all(["data", "org"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      done(decision === "Approved" ? `Approved. Employee code ${r.code} assigned and added to Payroll.` : `${decision}: ${c!.name}`);
      setOpenId(null);
    } catch (e) { showError(e); }
    setBusy(false);
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <Button key={s} variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>
            {s} ({data.candidates.filter((x) => (x.status ?? "Pending") === s).length})
          </Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((x) => (
          <Card key={x.id} className="flex items-center gap-3 p-3">
            {x.photo ? <img src={x.photo} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-muted text-lg font-semibold">{x.name?.[0]}</div>}
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{x.name}</div>
              <div className="truncate text-sm text-muted-foreground">{x.designation} · {x.phone}</div>
              {x.empCode && <Badge text={`${x.empCode} · in Payroll`} tone="green" />}
            </div>
            <Button size="sm" variant="outline" onClick={() => { setOpenId(x.id); setNote(x.note ?? ""); setEditing(false); }}>Review</Button>
          </Card>
        ))}
        {!list.length && <Card className="p-8 text-center text-muted-foreground sm:col-span-2 lg:col-span-3">No candidates in “{status}”.</Card>}
      </div>

      {c && (
        <Modal wide title={editing ? `Modify ${c.name}` : `Review ${c.name}`} onClose={() => setOpenId(null)}>
          {editing ? (
            <RecordForm fields={CANDIDATE_FIELDS} initial={c} data={data}
              onSubmit={(v) => save.mutate({ collection: "candidates", record: { ...v, status: "Pending" } }, { onSuccess: () => { setEditing(false); done("Details updated"); } })} />
          ) : (
            <>
              <div className="flex gap-4">
                {c.photo && <img src={c.photo} alt={c.name} className="h-28 w-24 rounded-lg object-cover" />}
                <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {[["Company", c.company], ["Designation", c.designation], ["Collar", c.category], ["Site", byId(data.sites, c.siteId)?.name], ["Phone", c.phone], ["Date of birth", niceDate(c.dob)],
                    ["Expected salary", c.expectedSalary ? rupees(c.expectedSalary) : ""], ["Aadhaar", c.aadhaar], ["Bank", c.bankName], ["Account", c.account], ["IFSC", c.ifsc], ["Address", c.address]].map(([k, v]) => (
                    <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v || "—"}</dd></div>
                  ))}
                </dl>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                {[["Aadhaar copy", c.aadhaarDoc], ["Resume", c.resumeDoc], ["Certificate", c.certificateDoc]].map(([k, url]) =>
                  url ? <a key={k} href={url} target="_blank" rel="noreferrer" className="rounded-md border px-3 py-1.5 text-primary underline">{k}</a>
                    : <span key={k} className="rounded-md border border-dashed px-3 py-1.5 text-muted-foreground">{k} not uploaded</span>)}
              </div>
              {c.status === "Approved" ? <p className="text-sm font-medium">Approved. Employee code {c.empCode}.</p> : (
                <>
                  <textarea aria-label="Note" className={cn(inputClass, "h-16 py-2")} placeholder="Note (needed to reject or send back)" value={note} onChange={(e) => setNote(e.target.value)} />
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Modify details</Button>
                    <Button variant="outline" disabled={busy} onClick={() => decide("Sent back")}><RotateCcw /> Send back</Button>
                    <Button variant="destructive" disabled={busy} onClick={() => decide("Rejected")}><X /> Reject</Button>
                    <Button disabled={busy} onClick={() => decide("Approved")}><Check /> Approve</Button>
                  </div>
                </>
              )}
            </>
          )}
        </Modal>
      )}
    </>
  );
}

export function MobileInfo() {
  const url = `${window.location.origin}/m`;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
      <Card className="space-y-3 p-5">
        <h3 className="font-semibold">Enrol from anywhere</h3>
        <p className="text-sm text-muted-foreground">Field staff open this address on their phone, sign in with their user ID and password, take a photo, upload documents and submit. It appears under Approvals straight away.</p>
        <code className="block rounded-md bg-muted px-3 py-2 text-sm">{url}</code>
        <Button asChild><a href="/m" target="_blank" rel="noreferrer"><ExternalLink /> Open the mobile screen</a></Button>
        <p className="text-xs text-muted-foreground">On a phone connected to the same Wi-Fi, replace “localhost” with this computer’s IP address.</p>
      </Card>
      <div className="mx-auto h-[640px] w-[320px] overflow-hidden rounded-[2.5rem] border-8 border-neutral-800 bg-background shadow-xl">
        <iframe src="/m" title="Mobile enrolment preview" className="h-full w-full" />
      </div>
    </div>
  );
}

const DOCS = ["Employee ID Card", "Offer Letter", "Non-Disclosure Agreement", "Letter of Deployment", "Experience Letter", "Termination Letter"] as const;

export function Document({ type, e, data, lastDay, reason }: { type: string; e: Row; data: Data; lastDay: string; reason: string }) {
  const site = byId(data.sites, e.siteId);
  const customer = byId(data.customers, site?.customerId);
  if (type === "Employee ID Card") {
    return (
      <div className="mx-auto w-64 overflow-hidden rounded-xl border-2 border-neutral-800 text-center">
        <div className="bg-neutral-900 px-2 py-3 text-sm font-bold uppercase text-white">{e.company}</div>
        {e.photo ? <img src={e.photo} alt="" className="mx-auto mt-3 h-32 w-28 rounded-md object-cover" /> : <div className="mx-auto mt-3 flex h-32 w-28 items-center justify-center rounded-md bg-neutral-200 text-4xl">{e.name?.[0]}</div>}
        <div className="mt-2 text-base font-bold">{e.name}</div>
        <div>{e.designation}</div>
        <div className="mx-4 my-2 rounded bg-neutral-100 py-1 font-mono font-bold">{e.code}</div>
        <div className="pb-3 text-[11px]">Phone {e.phone}<br />Site: {site?.name ?? "Head office"}<br />Joined {niceDate(e.doj)}</div>
        <div className="border-t border-neutral-800 py-1 text-[10px]">If found, please return to the company.</div>
      </div>
    );
  }
  const pay = computePay({ employees: [], sites: data.sites, structures: data.structures ?? [], attendance: [], advances: [], fines: [], damages: [], lwfRates: [] }, e, monthOf(0));
  const salary = Number(pay.structure?.basic || 0) + Number(pay.structure?.da || 0) + Number(pay.structure?.hra || 0) + Number(pay.structure?.other || 0);
  const body: Record<string, React.ReactNode> = {
    "Offer Letter": <>
      <p>We are pleased to offer you the position of <b>{e.designation}</b> with effect from <b>{niceDate(e.doj)}</b>.</p>
      <p className="mt-2">Your gross monthly salary will be <b>{salary ? rupees(salary) : "as per the site salary structure"}</b>, with statutory benefits (PF, ESIC) as applicable.</p>
      <p className="mt-2">Your appointment is subject to police verification and the correctness of the documents you have submitted. Either side may end it with 30 days’ notice.</p>
      <p className="mt-2">Please sign a copy of this letter to accept the offer.</p></>,
    "Non-Disclosure Agreement": <>
      <p>This agreement is made between <b>{e.company}</b> and <b>{e.name}</b> (code {e.code}).</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>You will keep confidential all information about the company and its clients, including site layouts, security procedures, visitor records and business terms.</li>
        <li>You will not copy, photograph or share such information without written permission.</li>
        <li>You will return all company and client property when your employment ends.</li>
        <li>These duties continue for two years after your employment ends.</li>
      </ol></>,
    "Letter of Deployment": <>
      <p>You are deployed to <b>{site?.name ?? "—"}</b>, {site?.city}, a unit of our client <b>{customer?.name ?? "—"}</b>, as <b>{e.designation}</b>.</p>
      <p className="mt-2">You are required to follow the site instructions and report to the site supervisor.</p></>,
    "Experience Letter": <>
      <p>This is to certify that <b>{e.name}</b> (employee code {e.code}) worked with us as <b>{e.designation}</b> from <b>{niceDate(e.doj)}</b> to <b>{e.dol ? niceDate(e.dol) : "date"}</b>.</p>
      <p className="mt-2">During this period their conduct was satisfactory. We wish them success.</p></>,
    "Termination Letter": <>
      <p>This is to inform you that your employment with us as <b>{e.designation}</b> ends on <b>{niceDate(lastDay)}</b>.</p>
      <p className="mt-2">Reason: {reason || "—"}</p>
      <p className="mt-2">Please return your ID card, uniform and other company property. Your full and final settlement will be processed as per company rules.</p></>,
  };
  return (
    <>
      <Letterhead company={e.company} title={type.toUpperCase()} meta={`Date ${niceDate(isoDate())} · Ref ${e.code}`} />
      {type !== "Experience Letter" && <p className="mb-3">To,<br /><b>{e.name}</b><br />{e.address}</p>}
      {body[type]}
      <Signature />
    </>
  );
}

export function Letters() {
  const { data } = useData(["employees", "sites", "customers", "structures"]);
  const save = useSave();
  const [id, setId] = useState("");
  const [doc, setDoc] = useState<string | null>(null);
  const [lastDay, setLastDay] = useState(isoDate());
  const [reason, setReason] = useState("");
  const e = byId(data.employees, id);
  return (
    <>
      <Card className="space-y-4 p-5">
        <div className="max-w-md">
          <div className="mb-1 text-sm font-medium">1. Choose the employee</div>
          <Select label="Employee" value={id} onChange={setId} placeholder="Choose…" options={data.employees.map((x) => ({ value: x.id, label: `${x.name} (${x.code})` }))} />
        </div>
        <div>
          <div className="mb-2 text-sm font-medium">2. Choose the document</div>
          <div className="grid gap-2 sm:grid-cols-3">
            {DOCS.map((d) => <Button key={d} variant="outline" className="h-14 justify-start" disabled={!e} onClick={() => setDoc(d)}>{d}</Button>)}
          </div>
        </div>
        <div className="grid max-w-xl gap-3 sm:grid-cols-2">
          <label className="text-sm">Termination: last working day<input type="date" className={inputClass} value={lastDay} onChange={(ev) => setLastDay(ev.target.value)} /></label>
          <label className="text-sm">Termination: reason<input className={inputClass} value={reason} onChange={(ev) => setReason(ev.target.value)} /></label>
        </div>
        {e && e.status !== "Left" && (
          <Button variant="ghost" className="text-destructive" onClick={() => window.confirm(`Mark ${e.name} as left on ${niceDate(lastDay)}?`) &&
            save.mutate({ collection: "employees", record: { id: e.id, status: "Left", dol: lastDay, leftReason: reason } }, { onSuccess: () => done("Marked as left") })}>
            Mark this employee as left
          </Button>
        )}
        {e?.status === "Left" && <Badge text={`Left on ${niceDate(e.dol)}`} tone="red" />}
      </Card>
      {doc && e && <PrintSheet title={doc} onClose={() => setDoc(null)}><Document type={doc} e={e} data={data} lastDay={lastDay} reason={reason} /></PrintSheet>}
    </>
  );
}
