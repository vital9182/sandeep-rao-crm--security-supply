import { useRef, useState } from "react";
import { CheckCircle2, ClipboardPaste, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useCreateDeskLead, useDeskImports, useImportDeskLeads, type ImportResult } from "@/lib/deskQueries";
import { fmtWhen } from "@/lib/deskFormat";
import { DESK_SOURCES, DESK_TEMPS, parseDelimited, sheetToLeads, type ParsedLead } from "@shared/leadDesk";
import { perms } from "@shared/roles";

function AddOne({ users, onAdded }: { users: any[]; onAdded: (id: string) => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const create = useCreateDeskLead();
  const blank = { name: "", phone: "", company: "", email: "", source: "Meta", temperature: "", ownerId: user?.id || "" };
  const [f, setF] = useState(blank);
  const [error, setError] = useState("");
  const [dupId, setDupId] = useState<string | null>(null);
  const set = (k: string) => (e: any) => setF((p) => ({ ...p, [k]: e.target.value }));
  const owners = users.filter((u) => perms.leadDeskAccess(u) || u.team === "Sales" || u.team === "MIS");
  const submit = () => {
    setError(""); setDupId(null);
    create.mutate({ ...f, temperature: f.temperature || null }, {
      onSuccess: (lead) => { toast({ title: "Lead added", description: lead.name }); setF({ ...blank, source: f.source }); onAdded(lead.id); },
      onError: (e: any) => { setError(e.message); setDupId(e.existingId ?? null); },
    });
  };
  return (
    <Card className="macos-card border-none" data-testid="add-one"><CardContent className="p-4 space-y-3">
      <h3 className="font-semibold">Add one lead</h3>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label htmlFor="a-name">Name</Label><Input id="a-name" value={f.name} onChange={set("name")} className="h-10" data-testid="add-name" /></div>
        <div className="space-y-1.5"><Label htmlFor="a-phone">Phone</Label><Input id="a-phone" value={f.phone} onChange={set("phone")} inputMode="tel" className="h-10" data-testid="add-phone" /></div>
        <div className="space-y-1.5"><Label htmlFor="a-company">Business / company</Label><Input id="a-company" value={f.company} onChange={set("company")} className="h-10" /></div>
        <div className="space-y-1.5"><Label htmlFor="a-email">Email</Label><Input id="a-email" value={f.email} onChange={set("email")} className="h-10" /></div>
        <div className="space-y-1.5"><Label htmlFor="a-source">Source</Label><select id="a-source" value={f.source} onChange={set("source")} className="w-full h-10 rounded-md border border-input bg-transparent px-3 text-sm">{DESK_SOURCES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor="a-temp">Temperature</Label><select id="a-temp" value={f.temperature} onChange={set("temperature")} className="w-full h-10 rounded-md border border-input bg-transparent px-3 text-sm"><option value="">Not sure</option>{DESK_TEMPS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="a-owner">Who calls</Label><select id="a-owner" value={f.ownerId} onChange={set("ownerId")} className="w-full h-10 rounded-md border border-input bg-transparent px-3 text-sm">{owners.map((u) => <option key={u.id} value={u.id}>{`${u.firstName || ""} ${u.lastName || ""}`.trim()}</option>)}</select></div>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-300" data-testid="add-error">{error} {dupId && <button type="button" className="underline text-primary" onClick={() => onAdded(dupId)}>Open it</button>}</p>}
      <Button onClick={submit} disabled={create.isPending} className="min-h-[44px]" data-testid="add-submit">{create.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Add lead</Button>
    </CardContent></Card>
  );
}

function Import({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const imp = useImportDeskLeads();
  const { data: history = [] } = useDeskImports();
  const fileRef = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState("");
  const [parsed, setParsed] = useState<{ leads: ParsedLead[]; unknown: string[]; blank: number } | null>(null);
  const [meta, setMeta] = useState<{ fileName?: string; mode: "file" | "paste" }>({ mode: "file" });
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");

  const preview = (table: string[][], m: { fileName?: string; mode: "file" | "paste" }) => {
    setError(""); setCheck(null); setDone(null);
    const r = sheetToLeads(table);
    if (r.leads.length === 0) { setParsed(null); return setError("I could not find any leads. Make sure the first row has headings such as Name, Phone, Status."); }
    setParsed({ leads: r.leads, unknown: r.unknownColumns, blank: r.blank }); setMeta(m);
    imp.mutate({ leads: r.leads, fileName: m.fileName, mode: m.mode, dryRun: true }, { onSuccess: setCheck, onError: (e: Error) => setError(e.message) });
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        const rows = await readSheet(file); // the first sheet
        preview((rows as any[][]).map((r) => r.map((c) => (c instanceof Date ? c : c == null ? "" : String(c)))) as any, { fileName: file.name, mode: "file" });
      } else preview(parseDelimited(await file.text()), { fileName: file.name, mode: "file" });
    } catch { setError("I could not read that file. Save it as .xlsx or .csv and try again."); }
  };
  const commit = () => {
    if (!parsed) return;
    imp.mutate({ leads: parsed.leads, fileName: meta.fileName, mode: meta.mode, dryRun: false }, {
      onSuccess: (r) => { setDone(r); setParsed(null); setCheck(null); setPaste(""); toast({ title: `${r.added} leads added` }); },
      onError: (e: Error) => setError(e.message),
    });
  };

  const sample = parsed?.leads.slice(0, 6) ?? [];
  return (
    <Card className="macos-card border-none" data-testid="import"><CardContent className="p-4 space-y-4">
      <div><h3 className="font-semibold">Import many leads</h3><p className="text-sm text-muted-foreground">From Excel, CSV, or copy cells from Google Sheets and paste. The first row must be the headings (Name, Phone, Status, Remarks…). Numbers already in the desk are never added twice.</p></div>
      <div className="grid sm:grid-cols-2 gap-3">
        <button type="button" onClick={() => fileRef.current?.click()} className="rounded-xl border-2 border-dashed p-5 text-center hover:bg-muted/40 min-h-[96px]" data-testid="pick-file">
          <FileSpreadsheet className="h-6 w-6 mx-auto text-primary mb-1" /><span className="block text-sm font-medium">Choose an Excel or CSV file</span><span className="text-xs text-muted-foreground">.xlsx · .csv</span>
        </button>
        <input ref={fileRef} type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} data-testid="file-input" />
        <div className="space-y-2">
          <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={3} placeholder="…or paste the rows here (with the heading row)" data-testid="paste-box" className="text-xs" />
          <Button variant="outline" className="gap-2 min-h-[40px]" disabled={!paste.trim()} onClick={() => preview(parseDelimited(paste), { mode: "paste" })} data-testid="read-paste"><ClipboardPaste className="h-4 w-4" />Read pasted rows</Button>
        </div>
      </div>
      {imp.isPending && !done && <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Working…</p>}
      {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-300" data-testid="import-error">{error}</p>}

      {parsed && check && (
        <div className="space-y-3 rounded-xl border p-3" data-testid="import-preview">
          <p className="font-medium">I read {check.rows} leads{parsed.blank ? ` (${parsed.blank} empty rows ignored)` : ""}:</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-green-100 dark:bg-green-500/20 py-2"><p className="text-xl font-bold" data-testid="pv-new">{check.added}</p><p className="text-xs">new</p></div>
            <div className="rounded-lg bg-amber-100 dark:bg-amber-500/20 py-2"><p className="text-xl font-bold" data-testid="pv-dup">{check.duplicates}</p><p className="text-xs">already there</p></div>
            <div className="rounded-lg bg-muted py-2"><p className="text-xl font-bold" data-testid="pv-skip">{check.skipped}</p><p className="text-xs">no usable phone</p></div>
          </div>
          {parsed.unknown.length > 0 && <p className="text-xs text-muted-foreground">Columns I did not use: {parsed.unknown.join(", ")}</p>}
          <div className="overflow-x-auto"><table className="w-full text-xs min-w-[420px]"><thead className="text-muted-foreground"><tr><th className="text-left py-1">Name</th><th className="text-left">Phone</th><th className="text-left">Status</th><th className="text-left">Owner</th><th className="text-right">History</th></tr></thead>
            <tbody>{sample.map((l) => <tr key={l.rowNo} className="border-t"><td className="py-1 truncate max-w-[150px]">{l.name}</td><td>{l.phone}</td><td>{l.status}</td><td>{l.ownerName ?? "—"}</td><td className="text-right">{l.history.length}</td></tr>)}</tbody></table></div>
          <p className="text-xs text-muted-foreground">Long remarks are split into dated history entries. Calls made in your sheet become each lead's starting frequency.</p>
          <Button onClick={commit} disabled={imp.isPending || check.added === 0} className="min-h-[44px] gap-2" data-testid="import-commit"><Upload className="h-4 w-4" />Import {check.added} new lead{check.added === 1 ? "" : "s"}</Button>
        </div>
      )}
      {done && (
        <div className="rounded-xl border border-green-300 dark:border-green-500/40 bg-green-50 dark:bg-green-500/10 p-3 space-y-2" data-testid="import-done">
          <p className="font-medium flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green-600" />{done.added} leads added · {done.duplicates} were already there · {done.skipped} skipped</p>
          <Button onClick={onDone} className="min-h-[44px]">Start calling</Button>
        </div>
      )}
      {history.length > 0 && (
        <div className="space-y-1"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Earlier imports</p>
          {history.slice(0, 5).map((h: any) => <p key={h.id} className="text-xs text-muted-foreground">{fmtWhen(h.createdAt)} · {h.userName} · {h.fileName || "pasted rows"} · {h.added} added, {h.duplicates} repeated, {h.skipped} skipped</p>)}</div>
      )}
    </CardContent></Card>
  );
}

export function DeskAdd({ users, onOpen, onStart }: { users: any[]; onOpen: (id: string) => void; onStart: () => void }) {
  return <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0" data-testid="desk-add"><AddOne users={users} onAdded={onOpen} /><Import onDone={onStart} /></div>;
}
